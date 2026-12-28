// Perceptual distance in OKLab, with sRGB channels linearised once.
const linear = Array.from({length:256}, (_,i) => {
  const v=i/255;
  return v<=0.04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
});
function lab([R,G,B]){
  const r=linear[R], g=linear[G], b=linear[B];
  const l=Math.cbrt(.412221*r+.536333*g+.051446*b);
  const m=Math.cbrt(.211903*r+.680700*g+.107397*b);
  const s=Math.cbrt(.088302*r+.281719*g+.629979*b);
  return [.210454*l+.793618*m-.004072*s,1.977998*l-2.428592*m+.450594*s,.025904*l+.782772*m-.808676*s];
}
const distance=(a,b)=>Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
export const hex=rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();

// Require matching neutral borders and a clear transition into artwork.
// A short caption on a page margin should not count as the start of the art.
function pageBounds(data,w,h){
  if(Math.min(w,h)<32)return null;
  const tone=i=>{
    const p=i*4;
    if(data[p+3]<245)return 0;
    if(Math.min(data[p],data[p+1],data[p+2])>=242)return 1;
    return Math.max(data[p],data[p+1],data[p+2])<=13?-1:0;
  };
  const paper=tone(0);
  if(!paper)return null;
  function edge(start,step,stride,length,depth){
    for(let d=0;d<depth*.27;d++){
      let count=0;
      for(let j=0,i=start+d*step;j<length;j++,i+=stride)if(tone(i)!==paper)count++;
      if(count>length*.2)return d>=2 && count>=length*.4?d:0;
    }
    return 0;
  }
  const left=edge(0,1,w,h,w),right=edge(w-1,-1,w,h,w);
  const top=edge(0,w,1,w,h),bottom=edge((h-1)*w,-w,1,w,h);
  if(!left||!right||!top||!bottom)return null;
  const width=w-left-right,height=h-top-bottom;
  let filled=0;
  for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++)if(tone(y*w+x)!==paper)filled++;
  if(filled<width*height*.65)return null;
  return {left,top,width,height};
}

export const defaults=Object.freeze({flash:23,coverage:12,glow:16,band:23,contrast:11,colour:15});
const keys=Object.keys(defaults);
export function normalise(weights){
  const values=keys.map(k=>Number.isFinite(weights?.[k])?Math.max(0,Math.min(100,weights[k])):defaults[k]);
  const total=values.reduce((a,b)=>a+b,0);
  return Object.fromEntries(keys.map((k,i)=>[k,total?100*values[i]/total:defaults[k]]));
}

// Average colour and chroma independently so opposing hues do not
// masquerade as a grey background. Ignore transparent and cropped pixels.
function level(map,data,w,h,size,radius){
  const width=Math.ceil(w/size),height=Math.ceil(h/size);
  const grid=new Float32Array(width*height*5);
  map.forEach((b,i)=>{
    const j=5*(Math.floor(i%w/size)+width*Math.floor(i/w/size)),a=data[i*4+3]/255;
    grid[j]+=a*b.v[0];grid[j+1]+=a*b.v[1];grid[j+2]+=a*b.v[2];
    grid[j+3]+=a*b.chroma;grid[j+4]+=a;
  });
  for(let j=0;j<grid.length;j+=5){
    if(grid[j+4])for(let k=0;k<4;k++)grid[j+k]/=grid[j+4];
  }
  return {grid,width,height,size,d:Math.max(1,Math.round(radius/size))};
}

// Iterative four-connected flood fill. Reuse the queue across components.
function components(map,w,data){
  const seen=new Uint8Array(map.length),queue=new Int32Array(map.length);
  map.forEach((b,i)=>{
    if(seen[i])return;
    let tail=1,mass=0;
    queue[0]=i;seen[i]=1;
    for(let head=0;head<tail;head++){
      const p=queue[head];
      mass+=data[p*4+3]/255;
      for(let k=0;k<4;k++){
        if((k===0&&p%w===0)||(k===1&&p%w===w-1))continue;
        const j=p+(k===0?-1:k===1?1:k===2?-w:w);
        if(map[j]!==b||seen[j])continue;
        seen[j]=1;queue[tail++]=j;
      }
    }
    b.largest=Math.max(b.largest||0,mass);
  });
}

// Measure structure independently of the user's sliders. Multiple cues can
// coexist (for example a sunset band and a small luminous core).
function composition(groups,area){
  const cues={band:0,accent:0,glow:0,muted:0,fields:0};
  let chroma=0;
  for(const b of groups){
    const share=b.n/area, s=b.signals;
    chroma+=share*b.chroma;
    cues.band=Math.max(cues.band,s.band);
    cues.accent=Math.max(cues.accent,Math.max(s.flash,s.colour*b.metrics.rarity)*Math.max(0,1-share/.12));
    cues.glow=Math.max(cues.glow,s.glow*Math.max(0,1-share/.20));
    if(b.chroma>.045)cues.fields+=share*b.metrics.cluster;
  }
  if(groups.length===1)return {profile:'uniform',cues,multipliers:keys.map(()=>1)};
  cues.muted=Math.max(0,1-chroma/.05)*(1-Math.max(cues.accent,cues.glow,cues.band));
  cues.fields=Math.max(0,(cues.fields-.4)/.6)*(1-Math.max(cues.accent,cues.band,cues.glow));
  const [primary,strength]=Object.entries(cues).sort((a,b)=>b[1]-a[1])[0];
  // Each row follows the six slider keys. Bound the shift for mixed scenes.
  const adjustments={
    band:  [-.15, .10, .05, .65, .10, .00],
    accent:[ .65,-.30, .15,-.20, .10, .25],
    glow:  [ .10,-.15, .70, .00, .10, .00],
    muted: [-.25, .15, .10,-.20, .70,-.25],
    fields:[-.10, .65,-.20,-.10, .10, .30]
  };
  const multipliers=keys.map((_,i)=>{
    let delta=0;
    for(const [cue,value] of Object.entries(cues)){
      delta+=adjustments[cue][i]*Math.max(0,(value-.18)/.82);
    }
    return 1+Math.max(-.4,Math.min(.8,delta));
  });
  return {profile:strength>.18?primary:'balanced',cues,multipliers};
}

function adjust(base,multipliers){
  const values=keys.map((k,i)=>base[k]*multipliers[i]);
  const total=values.reduce((a,b)=>a+b);
  return Object.fromEntries(keys.map((k,i)=>[k,100*values[i]/total]));
}

export function analyse(data,w,h,{ignoreMargins=true,focus=null,weights=defaults,adaptive=true,preference=null}={}){
  const margins=pageBounds(data,w,h);
  const rect=ignoreMargins&&margins?margins:{left:0,top:0,width:w,height:h};
  const bins=new Map(), map=new Array(w*h), mean=[0,0,0], hist=new Uint32Array(32);
  let area=0;
  for(let i=0;i<map.length;i++){
    const x=i%w,y=Math.floor(i/w);
    if(x<rect.left||y<rect.top||x>=rect.left+rect.width||y>=rect.top+rect.height)continue;
    const p=i*4, alpha=data[p+3]/255;
    if(alpha<.15)continue;
    const rgb=[data[p],data[p+1],data[p+2]], v=lab(rgb);
    const key=(Math.floor(v[0]*20)*64+Math.round(v[1]*25)+20)*64+Math.round(v[2]*25);
    if(!bins.has(key))bins.set(key,{v:[0,0,0],n:0,local:0,glow:0,support:0,x:0,y:0,best:Infinity});
    const b=bins.get(key);
    map[i]=b;
    b.n+=alpha; area+=alpha;
    b.x+=alpha*(i%w); b.y+=alpha*Math.floor(i/w);
    for(let j=0;j<3;j++){b.v[j]+=v[j]*alpha;mean[j]+=v[j]*alpha}
    hist[Math.min(31,Math.floor(v[0]*32))]++;
  }
  if(!area)throw Error('This image has no visible pixels.');
  const groups=[];
  for(let j=0;j<3;j++)mean[j]/=area;
  // Join nearby bins across quantisation boundaries, starting with frequent shades.
  for(const b of [...bins.values()].sort((a,b)=>b.n-a.n)){
    b.v=b.v.map(t=>t/b.n);
    const match=groups.find(g=>distance(b.v,g.v)<.055);
    if(!match){ groups.push(b); continue }
    const sum=b.n+match.n;
    match.v=match.v.map((t,j)=>(t*match.n+b.v[j]*b.n)/sum);
    match.n=sum;
    match.x+=b.x;
    match.y+=b.y;
    b.parent=match;
  }
  map.forEach((b,i)=>{if(b.parent)map[i]=b.parent});
  for(const b of groups){
    b.x/=b.n; b.y/=b.n;
  }
  // Measure ribbons of related shades across the composition. A light band
  // between darker fields can be more salient than either large field.
  const rows=24,cols=16;
  const bands=Array.from({length:rows},()=>({light:0,count:0}));
  for(const b of groups){
    b.chroma=Math.hypot(b.v[1],b.v[2]);
    b.hue=Math.atan2(b.v[2],b.v[1]);
    b.tiles=new Uint16Array(rows*cols);
    b.scales=[0,0,0];b.lift=0;b.radiance=0;
  }
  map.forEach((b,i)=>{
    const row=Math.floor((Math.floor(i/w)-rect.top)*rows/rect.height);
    const col=Math.floor((i%w-rect.left)*cols/rect.width);
    b.tiles[row*cols+col]++;
    bands[row].light+=b.v[0];bands[row].count++;
  });
  for(const row of bands)row.light/=row.count||1;
  const tileSize=rect.width*rect.height/(rows*cols);
  function ribbon(b){
    if(b.chroma<.04||tileSize<4)return 0;
    const tiles=new Float32Array(rows*cols);
    for(const c of groups){
      if(c.chroma<.035||Math.cos(b.hue-c.hue)<.82||Math.abs(b.v[0]-c.v[0])>.16)continue;
      for(let j=0;j<tiles.length;j++)tiles[j]+=c.tiles[j];
    }
    let peak=0;
    for(let r=5;r<rows-5;r++){
      if(!bands[r-5].count||!bands[r+5].count)continue;
      const lift=bands[r].light-Math.max(bands[r-5].light,bands[r+5].light);
      if(lift<.035)continue;
      let width=0,own=0;
      for(let j=r*cols;j<(r+1)*cols;j++){
        width+=Math.min(1,tiles[j]/(tileSize*.36));
        own+=b.tiles[j];
      }
      if(own<tileSize*.45)continue;
      const strength=(width/cols)**1.35*Math.min(1,lift/.17)*Math.min(1,b.chroma/.095);
      if(strength>peak){peak=strength;b.bandY=rect.top+(r+.5)*rect.height/rows}
    }
    return peak;
  }
  for(const b of groups)b.ribbon=ribbon(b);
  // Look both near the pixel and across the image. Coherent regions beat isolated noise.
  const span=Math.max(2,Math.round(Math.min(rect.width,rect.height)*.1));
  const heat=new Float32Array(map.length);
  components(map,w,data);
  const levels=[level(map,data,w,h,2,span*.34),level(map,data,w,h,4,span)];
  const dx=[-1,1,0,0],dy=[0,0,-1,1];
  map.forEach((b,i)=>{
    const x=i%w,y=Math.floor(i/w),alpha=data[4*i+3]/255;
    let near=0,similar=0,local=0,colourLift=0,glow=0,core=0,darkest=1;
    for(let s=0;s<3;s++){
      const layer=s?levels[s-1]:null;
      const width=s?layer.width:w,height=s?layer.height:h;
      const u=s?Math.floor(x/layer.size):x,v=s?Math.floor(y/layer.size):y;
      const d=s?layer.d:1;
      let n=0,contrast=0,lift=0,light=0,bright=0;
      for(let k=0;k<4;k++){
        const xx=u+d*dx[k],yy=v+d*dy[k];
        if(xx<0||xx>=width||yy<0||yy>=height)continue;
        const j=yy*width+xx;
        let L,C,delta;
        if(!s){
          const other=map[j];
          if(!other)continue;
          L=other.v[0];C=other.chroma;delta=distance(b.v,other.v);
          near++;if(delta<.09)similar++;
        }else{
          const grid=layer.grid,p=j*5;
          if(!grid[p+4])continue;
          L=grid[p];C=grid[p+3];
          delta=Math.sqrt((L-b.v[0])**2+(grid[p+1]-b.v[1])**2+(grid[p+2]-b.v[2])**2);
        }
        n++;contrast+=delta;light+=L;darkest=Math.min(darkest,L);
        lift+=Math.max(0,b.chroma-C);
        bright+=Math.min(1,Math.max(0,(L-.86)/.10),Math.max(0,(L-b.v[0])/.08));
      }
      if(!n)continue;
      const response=contrast/n;
      b.scales[s]+=response*alpha;
      local=Math.max(local,response);
      colourLift=Math.max(colourLift,lift/n);
      // A halo needs both a bright neighbour and a darker surround.
      // A uniform white field has no falloff at any scale.
      const falloff=Math.min(1,Math.max(0,(b.v[0]-light/n)/.24));
      core=Math.max(core,falloff);
      glow=Math.max(glow,Math.min(1,bright*4/n));
    }
    const support=near?similar/near:1;
    glow*=(.55+.45*core)*Math.min(1,Math.max(0,(b.v[0]-darkest-.01)/.10));
    b.lift+=alpha*colourLift;
    b.support+=support*alpha;
    b.local+=local*alpha;
    b.radiance+=alpha*Math.min(1,Math.max(0,(b.v[0]-.66)/.29))*core;
    b.glow+=glow*alpha;
    const band=b.ribbon?b.ribbon*Math.max(0,1-Math.abs(y-b.bandY)*rows/rect.height):0;
    heat[i]=local+glow+band;
    const rgb=[data[4*i],data[4*i+1],data[4*i+2]];
    const cost=distance(lab(rgb),b.v)+.08*(1-support)+.055*Math.hypot((x-b.x)/w,(y-b.y)/h)-.04*glow*(1-b.ribbon)-.065*band;
    if(cost<b.best){b.best=cost;b.rgb=rgb;b.index=i}
  });
  for(const b of groups){
    const chroma=Math.hypot(b.v[1],b.v[2]);
    // Related shades across a sky or shadow form a single hue family.
    // Measure chromatic contrast separately so darkness alone cannot win.
    const chromatic=Math.hypot(b.v[1]-mean[1],b.v[2]-mean[2]);
    const contrast=Math.abs(b.v[0]-mean[0]);

    let family=0,density=0;
    for(const other of groups){
      // Soft OKLab neighbourhood counts similar shades across bin boundaries.
      const delta=distance(b.v,other.v);
      density+=other.n*Math.exp(-.5*(delta/.085)**2);
      const angle=Math.atan2(other.v[2],other.v[1])-b.hue;
      const strength=Math.min(1,Math.hypot(other.v[1],other.v[2])/.08);
      family+=other.n*strength*Math.max(0,(Math.cos(angle)-.6)/.4);
    }
    // Small connected accents need only a few neighbours. Prevent a
    // handful of disconnected pixels from competing as a single object.
    const evidence=Math.min(1,b.n/Math.max(1,Math.min(18,area*.00018)));
    const lift=b.lift/b.n;
    const concentrated=Math.min(1,lift/.10)*Math.min(1,chroma/.13);
    const edge=Math.min(b.x-rect.left,rect.left+rect.width-b.x)/rect.width;
    const vertical=Math.min(b.y-rect.top,rect.top+rect.height-b.y)/rect.height;
    const interior=.75+.25*Math.min(1,Math.min(edge,vertical)*5);
    const rarity=Math.min(1,-Math.log2(Math.min(1,density/area))/6);
    const cluster=Math.min(1,b.largest/b.n);
    const distinct=(1-.55*Math.min(1,family/area))*(.65+.35*rarity);
    b.metrics={cluster,rarity,scales:b.scales.map(value=>value/b.n),
      halo:Math.min(1,b.glow/b.n)*Math.min(1,chroma/.09),core:b.radiance/b.n};
    const reliability=Math.sqrt(b.support/b.n)*evidence*(.75+.25*Math.max(b.ribbon,Math.sqrt(cluster)));
    const salience=reliability*interior*(1-.55*b.n/area);
    const halo=b.metrics.halo;
    b.signals={
      flash:salience*concentrated,
      coverage:Math.sqrt(b.n/area),
      glow:salience*Math.max(halo,b.radiance/b.n),
      band:reliability*b.ribbon,
      contrast:salience*Math.min(1,contrast*.8+1.1*b.local/b.n),
      colour:salience*distinct*(.68+.32*b.v[0])*Math.min(1,4*chroma+2*chromatic)
    };
  }
  const base=normalise(weights);
  const {profile,cues,multipliers}=composition(groups,area);
  const adjusted=adjust(base,multipliers);
  const standard=adaptive?adjusted:base;
  const effective=preference?adjust(standard,keys.map(k=>{
    const factor=preference[k];
    return Number.isFinite(factor)?Math.max(Math.exp(-1),Math.min(Math.E,factor)):1;
  })):standard;
  // Compare modes on the same sample without a second image pass.
  function winnerFor(values){
    let best,highest=-1;
    for(const b of groups){
      let score=0;
      for(const k of keys)score+=values[k]*b.signals[k];
      if(score>highest||score===highest&&b.n>best.n){highest=score;best=b}
    }
    return hex(best.rgb);
  }
  const comparison={fixed:winnerFor(base),adaptive:winnerFor(adjusted)};
  if(preference)comparison.personal=winnerFor(effective);
  for(const b of groups){
    b.points={};
    b.score=0;
    for(const k of keys){
      b.points[k]=effective[k]*b.signals[k];
      b.score+=b.points[k];
    }
  }
  groups.sort((a,b)=>b.score-a.score||b.n-a.n);
  const top=groups[0];
  // Leave one factor out. Renormalisation cannot change the remaining order.
  const changes=[];
  for(const key of keys){
    if(!effective[key]||effective[key]===100)continue;
    const alternative=groups.reduce((a,b)=>{
      const gap=(b.score-b.points[key])-(a.score-a.points[key]);
      return gap>1e-9||Math.abs(gap)<1e-9&&b.n>a.n?b:a;
    });
    if(alternative!==top)changes.push({key,hex:hex(alternative.rgb)});
  }
  const decision={adaptive,profile,cues,base,adjusted,comparison,weights:effective,changes,ranking:groups.slice(0,3).map(b=>({
    hex:hex(b.rgb),score:b.score,points:b.points,signals:b.signals,metrics:b.metrics
  }))};
  // Look for a concentrated source of light in or near the dominant band.
  // Check a small neighbourhood so isolated white flecks cannot take this spot.
  const winner=groups[0], chosen=[winner];
  if(winner.ribbon>.18){
    let peak=0,highlight;
    const radius=Math.max(1,Math.round(span*.12));
    map.forEach((b,i)=>{
      const x=i%w,y=Math.floor(i/w);
      if(b.v[0]<.91||Math.abs(y-winner.bandY)>rect.height*.16||
        x<radius||x>=w-radius||distance(winner.v,b.v)<.085)return;
      let light=0;
      for(const row of [-radius,0,radius])for(const col of [-radius,0,radius]){
        if(map[i+row*w+col]?.v[0]>.89)light++;
      }
      if(light<7)return;
      const score=b.v[0]+light*.012-.12*Math.abs(x/w-.5)-.25*Math.abs(y-winner.bandY)/h;
      if(score>peak){peak=score;highlight=b}
    });
    if(highlight)chosen.push(highlight);
  }
  const hasHighlight=chosen.length>1;
  // Keep the accent first, then balance coverage with perceptual separation.
  for(let k=chosen.length;k<8;k++){
    let pick,highest=0;
    for(const b of groups){
      const delta=Math.min(...chosen.map(c=>distance(b.v,c.v)));
      if(delta<.085)continue;
      const repeats=chosen.some(c=>c.chroma>.05&&b.chroma>.05&&Math.cos(b.hue-c.hue)>.72);
      const merit=delta**.65*(b.n/area)**.22*(3+b.score)*(repeats ? .35 : 1);
      if(merit>highest){pick=b;highest=merit}
    }
    if(!pick)break;
    chosen.push(pick);
  }
  map.forEach((b,i)=>{heat[i]=Math.min(1,(winner.score?b.score/winner.score:b.n/winner.n)**1.6*(.9+.4*heat[i]))});
  // Keep the sampled group membership for on-demand swatch previews.
  // Zero is reserved for transparent pixels and excluded margins.
  const regions=new Uint16Array(map.length);
  groups.forEach((b,i)=>{b.region=i+1});
  const weighted=new Float64Array(32);
  map.forEach((b,i)=>{
    const p=i*4;
    regions[i]=b.region;
    const luminance=.2126*linear[data[p]]+.7152*linear[data[p+1]]+.0722*linear[data[p+2]];
    weighted[Math.min(31,Math.floor(luminance*32))]+=heat[i]*data[p+3]/255;
  });
  const common=groups.reduce((a,b)=>a.n>b.n?a:b);
  const palette=chosen.map((b,i)=>({role:i===0?"focal":i===1&&hasHighlight?"highlight":"supporting",hex:hex(b.rgb),rgb:b.rgb,share:100*b.n/area,
    x:(b.index%w+.5)/w,y:(Math.floor(b.index/w)+.5)/h}));
  if(focus && Number.isFinite(focus.x) && Number.isFinite(focus.y)){
    // Keep the automatic heatmap and coverage intact when manually sampling.
    let closest=Infinity,index;
    map.forEach((b,i)=>{
      const d=(i%w+.5-focus.x*w)**2+(Math.floor(i/w)+.5-focus.y*h)**2;
      if(d<closest){closest=d;index=i}
    });
    const rgb=Array.from(data.slice(index*4,index*4+3));
    const duplicate=chosen.indexOf(map[index]);
    if(duplicate>=0)palette.splice(duplicate,1);
    for(const item of palette)if(item.role==='focal')item.role='automatic';
    palette.unshift({role:'picked',rgb,hex:hex(rgb),share:100*map[index].n/area,
      x:(index%w+.5)/w,y:(Math.floor(index/w)+.5)/h});
  }
  const reason=winner.ribbon>.18?'band':winner.lift/winner.n>.055?'accent':'contrast';
  // A content fingerprint prevents repeated submissions after reloads.
  let fingerprint=2166136261;
  for(let i=0;i<data.length;i++)fingerprint=Math.imul(fingerprint^data[i],16777619);
  const sampleId=w+'x'+h+'-'+(fingerprint>>>0).toString(16);
  return {sampleId,signals:groups.map(b=>b.signals),regions,decision,palette,reason,heat,hist,weighted,w,h,margins,rect,common:{hex:hex(common.rgb),share:100*common.n/area},points:groups.slice(0,1500).map(b=>[b.v[1],b.v[2],hex(b.rgb),b.n/area])};
}

export function extractFocalColors(image,{paletteSize=5,ignoreMargins=true,focus=null,weights=defaults,adaptive=true,preference=null}={}){
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  const scale=Math.min(1,420/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const result=analyse(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{ignoreMargins,focus,weights,adaptive,preference});
  result.palette=result.palette.slice(0,Math.max(1,Math.min(8,paletteSize)));
  return {...result,focalColor:result.palette[0].hex};
}


// Perceptual distance on the same scale as colour grouping.
export const colourDistance=(a,b)=>distance(lab(a),lab(b));
// Pairwise preference learning. A surprising choice gets a larger update.
// Store log multipliers so a disabled factor cannot be turned on by feedback.
export function learnChoice(result){
  const {palette,regions,w,h,signals,decision}=result;
  const pick=palette[0];
  const id=regions[Math.floor(pick.y*h)*w+Math.floor(pick.x*w)]-1;
  const rival=id===0?1:0;
  if(!signals[rival])return null;
  const difference=keys.map(k=>signals[id][k]-signals[rival][k]);
  const margin=difference.reduce((sum,d,i)=>sum+d*decision.weights[keys[i]],0);
  const rate=.65/(1+Math.exp(margin/9));
  const matches=hex=>colourDistance(pick.rgb,hex.slice(1).match(/../g).map(s=>parseInt(s,16)))<.055;
  const baseline=decision.comparison[decision.adaptive?'adaptive':'fixed'];
  return {
    id:result.sampleId,choice:pick.hex,baseline:matches(baseline),
    personal:matches(decision.ranking[0].hex),
    update:difference.map((d,i)=>decision.weights[keys[i]]>0?rate*d:0)
  };
}

export function preferences(history){
  const learned={};
  keys.forEach((k,i)=>{
    let value=0;
    for(const entry of history)value=Math.max(-1,Math.min(1,value*.98+entry.update[i]));
    learned[k]=Math.exp(value);
  });
  return learned;
}
