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

export function analyse(data,w,h,{ignoreMargins=true}={}){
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
  // Look both near the pixel and across the image. Coherent regions beat isolated noise.
  const span=Math.max(2,Math.round(Math.min(rect.width,rect.height)*.1));
  const heat=new Float32Array(map.length);
  map.forEach((b,i)=>{
    const x=i%w,y=Math.floor(i/w),alpha=data[4*i+3]/255;
    let near=0,similar=0,contrast=0,n=0,lights=0;
    for(const d of [1,span]){
      for(const [u,v] of [[x-d,y],[x+d,y],[x,y-d],[x,y+d]]){
        if(u<0||u>=w||v<0||v>=h)continue;
        const other=map[v*w+u];
        if(!other)continue;
        const delta=distance(b.v,other.v);
        if(d===1){near++;if(delta<.09)similar++}
        else{
          contrast+=delta;n++;
          if(other.v[0]>.97)lights++;
        }
      }
    }
    const support=near?similar/near:1, local=n?contrast/n:0;
    b.support+=support*alpha;
    b.local+=local*alpha;
    // A coloured halo next to a luminous core can be much thinner than the sky.
    const glow=n?lights/n:0;
    b.glow+=glow*alpha;
    heat[i]=local+glow;
    const rgb=[data[4*i],data[4*i+1],data[4*i+2]];
    const cost=distance(lab(rgb),b.v)+.08*(1-support)+.055*Math.hypot((x-b.x)/w,(y-b.y)/h)-.04*glow;
    if(cost<b.best){b.best=cost;b.rgb=rgb;b.index=i}
  });
  for(const b of groups){
    const chroma=Math.hypot(b.v[1],b.v[2]);
    // Related shades across a sky or shadow form a single hue family.
    // Measure chromatic contrast separately so darkness alone cannot win.
    const chromatic=Math.hypot(b.v[1]-mean[1],b.v[2]-mean[2]);
    const contrast=Math.abs(b.v[0]-mean[0]);
    b.hue=Math.atan2(b.v[2],b.v[1]);
    b.chroma=chroma;
    let family=0;
    for(const other of groups){
      const angle=Math.atan2(other.v[2],other.v[1])-b.hue;
      const strength=Math.min(1,Math.hypot(other.v[1],other.v[2])/.08);
      family+=other.n*strength*Math.max(0,(Math.cos(angle)-.6)/.4);
    }
    const evidence=Math.min(1,b.n/Math.max(1,area*.001));
    const distinct=1-.67*Math.min(1,family/area);
    const brightness=.68+.46*b.v[0]+Math.min(.7,2.4*b.glow/b.n);
    b.score=(.015+distinct*brightness*(1.75*chroma+1.15*chromatic)+.25*contrast+.32*b.local/b.n)
      *(.01+.99*Math.sqrt(b.support/b.n))*evidence*(1-.55*b.n/area);
  }
  groups.sort((a,b)=>b.score-a.score);
  const winner=groups[0], chosen=[winner];
  // Keep the accent first, then balance coverage with perceptual separation.
  for(let k=1;k<8;k++){
    let pick,highest=0;
    for(const b of groups){
      const delta=Math.min(...chosen.map(c=>distance(b.v,c.v)));
      if(delta<.085)continue;
      const repeats=chosen.some(c=>c.chroma>.05&&b.chroma>.05&&Math.cos(b.hue-c.hue)>.72);
      const merit=delta**.65*(b.n/area)**.22*(.12+b.score)*(repeats ? .35 : 1);
      if(merit>highest){pick=b;highest=merit}
    }
    if(!pick)break;
    chosen.push(pick);
  }
  map.forEach((b,i)=>{heat[i]=Math.min(1,(b.score/winner.score)**1.6*(.9+.4*heat[i]))});
  const weighted=new Float64Array(32);
  map.forEach((b,i)=>{
    const p=i*4;
    const luminance=.2126*linear[data[p]]+.7152*linear[data[p+1]]+.0722*linear[data[p+2]];
    weighted[Math.min(31,Math.floor(luminance*32))]+=heat[i]*data[p+3]/255;
  });
  const common=groups.reduce((a,b)=>a.n>b.n?a:b);
  const palette=chosen.map(b=>({hex:hex(b.rgb),rgb:b.rgb,share:100*b.n/area,
    x:(b.index%w+.5)/w,y:(Math.floor(b.index/w)+.5)/h}));
  return {palette,heat,hist,weighted,w,h,margins,rect,common:{hex:hex(common.rgb),share:100*common.n/area},points:groups.slice(0,1500).map(b=>[b.v[1],b.v[2],hex(b.rgb),b.n/area])};
}

export function extractFocalColors(image,{paletteSize=5,ignoreMargins=true}={}){
  const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  const scale=Math.min(1,420/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const result=analyse(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height,{ignoreMargins});
  result.palette=result.palette.slice(0,Math.max(1,Math.min(8,paletteSize)));
  return {...result,focalColor:result.palette[0].hex};
}
