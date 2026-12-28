import {extractFocalColors,defaults,normalise} from './focal_palette.js?v=7';
import {landscape} from './sample.js';
const $=id=>document.getElementById(id);
const copyIcon='<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/></svg>';
let result,source,timer,current,request=0;
function notify(message){
  clearTimeout(timer);
  $('toast').textContent=message;
  $('toast').hidden=false;
  timer=setTimeout(()=>$('toast').hidden=true,3100);
}
async function copy(text){
  try{await navigator.clipboard.writeText(text);notify('Copied to clipboard')}
  catch{window.prompt('Copy this value',text)}
}
function hsv(rgb){
  const [r,g,b]=rgb.map(n=>n/255),v=Math.max(r,g,b),d=v-Math.min(r,g,b);
  const h=!d?0:v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d;
  return [Math.round(h*60+360)%360,v?Math.round(100*d/v):0,Math.round(100*v)];
}
function name([h,s,v]){
  if(v<9)return 'Black';
  if(s<8)return v>94?'White':v<32?'Charcoal':'Grey';
  if(v>82&&s<35&&h>=12&&h<50)return 'Peach';
  if(v>78&&h>=310&&h<355)return 'Pink';
  if(h<46&&h>=15&&v<62)return 'Brown';
  return ['Red','Vermilion','Orange','Gold','Yellow','Lime','Green','Teal','Cyan','Blue','Indigo','Violet','Magenta','Pink','Red']
    [[8,20,38,51,67,90,161,177,200,234,256,282,320,347,361].findIndex(end=>h<end)];
}
const percent=n=>n<.1?'<0.1%':Number(n.toFixed(1))+'%';
function fit(){
  const stage=$('stage'),photo=$('photo'),scale=Math.min(stage.clientWidth/photo.width,stage.clientHeight/photo.height);
  $('frame').style.width=photo.width*scale+'px';
  $('frame').style.height=photo.height*scale+'px';
}
new ResizeObserver(fit).observe($('stage'));
function view(showHeat){
  $('overlay').hidden=!showHeat;
  $('original').setAttribute('aria-pressed',!showHeat);
  $('heat').setAttribute('aria-pressed',showHeat);
  $('help').textContent=showHeat?'Yellow marks the strongest candidates. Dark blue marks the weakest.':'Tap the image to pick a colour. Drop or paste to change images.';
}
function draw(image,label,demo=false,ignoreMargins=true,focus=null){
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  const next=extractFocalColors(image,{paletteSize:8,ignoreMargins,focus,weights,adaptive:$('adaptive').checked});
  current={image,label,demo,focus};
  $('heading').textContent=focus?'Picked colour':'Focal colour';
  $('auto').hidden=!focus;
  $('trim').checked=ignoreMargins;
  $('marginOption').hidden=!next.margins;
  const {left,top,width,height}=next.rect;
  $('bounds').hidden=!next.margins||!ignoreMargins;
  Object.assign($('bounds').style,{left:left/next.w*100+'%',top:top/next.h*100+'%',
    width:width/next.w*100+'%',height:height/next.h*100+'%'});
  const photo=$('photo'),scale=Math.min(1,2000/Math.max(w,h));
  photo.width=Math.max(1,Math.round(w*scale));photo.height=Math.max(1,Math.round(h*scale));
  photo.getContext('2d').drawImage(image,0,0,photo.width,photo.height);
  result=next;source=label;
  $('source').textContent=label+' · '+w+' × '+h;
  $('caption').textContent=$('source').textContent;
  photo.setAttribute('aria-label',label);
  $('demo').hidden=demo;
  fit();view(false);
  const {palette,common,heat}=result,accent=palette[0];
  const {rgb,hex,x,y,share}=accent;
  const [hue,s,v]=hsv(rgb);
  $('pin').style.left=x*100+'%';$('pin').style.top=y*100+'%';
  $('block').style.background=hex;
  const luminance=rgb.reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*((c/255+.055)/1.055)**2.4,0);
  $('block').style.color=luminance>.18?'#090910':'white';
  $('colourName').textContent=name([hue,s,v]);
  $('hex').innerHTML=hex+copyIcon;$('hex').onclick=()=>copy(hex);
  for(const [id,val] of [['rgb',rgb.join(', ')],['hsv',hue+'°, '+s+'%, '+v+'%']]){
    $(id).innerHTML=id.toUpperCase()+'<strong>'+val+'</strong>'+copyIcon;
    $(id).onclick=()=>copy(id+'('+val+')');
  }
  $('share').textContent=percent(share);
  $('common').innerHTML='<i style="background:'+common.hex+'"></i>'+common.hex+' · '+percent(common.share);
  const best=result.decision.ranking[0];
  const lead=Object.keys(defaults).sort((a,b)=>best.points[b]-best.points[a])[0];
  $('explanation').textContent=share>99.999?'The visible image contains one colour group.':
    best.score?factors[lead][1]+' contributes the most to this score.':'No active factor separated the colours. Showing the most common shade.';
  if(focus)$('explanation').textContent='You picked this sample. Coverage includes similar shades across the analysed area.';
  const overlay=$('overlay');
  overlay.width=result.w;overlay.height=result.h;
  const ctx=overlay.getContext('2d'),pixels=ctx.createImageData(result.w,result.h);
  heat.forEach((t,i)=>{
    if(t>0)pixels.data.set([20+315*t,24+216*t*t,85+125*Math.sin(Math.PI*t)-66*t,215],i*4);
  });
  ctx.putImageData(pixels,0,0);
  renderPalette();
  if(!$('analysis').hidden)charts();
}
let activeHold;
function endHold(){
  if(!activeHold)return;
  clearTimeout(activeHold.timer);
  activeHold.button.classList.remove('holding');
  $('peek').hidden=true;
  activeHold=null;
}
window.addEventListener('blur',endHold);
document.addEventListener('visibilitychange',endHold);
window.addEventListener('scroll',endHold,{passive:true});
function previewSwatch({hex,x,y},pressY){
  const {w,h,regions}=result;
  const region=regions[Math.floor(y*h)*w+Math.floor(x*w)];
  const canvas=$('sample'),ctx=canvas.getContext('2d');
  canvas.width=w;canvas.height=h;
  ctx.drawImage($('photo'),0,0,w,h);
  const mask=document.createElement('canvas');
  mask.width=w;mask.height=h;
  const layer=mask.getContext('2d'),pixels=layer.createImageData(w,h);
  regions.forEach((id,i)=>{if(id!==region)pixels.data[i*4+3]=155});
  layer.putImageData(pixels,0,0);
  ctx.drawImage(mask,0,0);

  // Use the open side of the screen so the finger never hides the sample.
  const below=pressY<innerHeight/2;
  const scale=Math.min(540/w,(innerWidth-50)/w,(Math.max(pressY,innerHeight-pressY)-108)/h,innerHeight*.55/h);
  const peek=$('peek'),detail=$('detail');
  detail.style.width=w*scale+'px';
  detail.style.height=h*scale+'px';
  Object.assign(detail.querySelector('i').style,{left:x*100+'%',top:y*100+'%'});
  peek.style.top=below?'auto':'14px';
  peek.style.bottom=below?'14px':'auto';
  peek.style.setProperty('--sample',hex);
  peek.querySelector('strong').textContent=hex;
  peek.hidden=false;
}
function bindSwatch(button,item){
  let skipClick=false;
  button.setAttribute('aria-describedby','tip');
  button.oncontextmenu=e=>e.preventDefault();
  button.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    endHold();
    skipClick=false;
    button.setPointerCapture(e.pointerId);
    const hold=activeHold={button,id:e.pointerId,x:e.clientX,y:e.clientY};
    hold.timer=setTimeout(()=>{
      skipClick=true;
      button.classList.add('holding');
      previewSwatch(item,hold.y);
    },420);
  };
  button.onpointermove=e=>{
    const hold=activeHold;
    if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>14){
      skipClick=true;
      endHold();
    }
  };
  button.onpointerup=button.onpointercancel=button.onlostpointercapture=e=>{
    if(activeHold?.id===e.pointerId)endHold();
  };
  button.onclick=e=>{if(!e.detail||!skipClick)copy(item.hex)};
  button.onkeydown=e=>{
    if(e.code!=='Space')return;
    e.preventDefault();
    if(e.repeat)return;
    endHold();
    activeHold={button};
    button.classList.add('holding');
    previewSwatch(item,button.getBoundingClientRect().top+button.offsetHeight/2);
  };
  button.onkeyup=e=>{if(e.code==='Space')endHold()};
  button.onblur=()=>{if(activeHold?.button===button)endHold()};
}
function renderPalette(){
  endHold();
  const n=Number($('count').value),palette=result.palette.slice(0,n);
  const box=$('swatches');
  box.replaceChildren();box.style.setProperty('--n',palette.length);
  palette.forEach(item=>{
    const {hex,share,role:key}=item;
    const b=document.createElement('button');
    b.className='swatch';
    const role=({focal:'Focal',picked:'Picked',automatic:'Auto',highlight:'Highlight'})[key]||(hex===result.common.hex?'Most common':'');
    b.innerHTML='<i style="background:'+hex+'"></i><span>'+hex+copyIcon+'</span><small>'+(role?role+' · ':'')+percent(share)+'</small>';
    bindSwatch(b,item);
    box.append(b);
  });
  $('tip').textContent=(palette.length<n?'Only '+palette.length+' distinct colour'+(palette.length===1?'':'s')+' found. ':'')+'Tap to copy HEX. Hold a swatch or press Space to see where the colour came from.';
  $('code').textContent="import { extractFocalColors } from './focal_palette.js';\nconst { focalColor, palette } = extractFocalColors(image, { paletteSize: "+n+", ignoreMargins: "+$('trim').checked+", adaptive: "+$('adaptive').checked+", weights: "+JSON.stringify(weights)+(current.focus?", focus: "+JSON.stringify(current.focus):"")+" });";
}
const factors={
  flash:['Flash','A vivid local accent'],
  coverage:['Coverage','The area covered by this shade'],
  glow:['Glow','A bright core or its coloured halo'],
  band:['Band','A band of light between darker areas'],
  contrast:['Contrast','Contrast with nearby and overall tones'],
  colour:['Distinctness','Vividness and perceptual rarity']
};
let weights={...defaults};
try{
  $('adaptive').checked=localStorage.getItem('focal-adaptive')!=='off';
  const saved=JSON.parse(localStorage.getItem('focal-weights'));
  if(Object.keys(defaults).every(k=>Number.isInteger(saved?.[k])&&saved[k]>=0&&saved[k]<=100)
    &&Object.keys(defaults).some(k=>saved[k]))weights=saved;
}catch{}
const sliders={};
for(const [key,[label,description]] of Object.entries(factors)){
  const row=document.createElement('div');
  row.className='scoreRow';
  row.innerHTML='<div><label>'+label+'<output></output><input type="range" min="0" max="100" aria-label="'+label+'"></label><small>'+description+'</small></div>';
  $('factors').append(row);
  const input=sliders[key]=row.querySelector('input');
  input.value=weights[key];
  input.oninput=showWeights;
  input.onchange=applyWeights;
}
function readSliders(){
  return Object.fromEntries(Object.entries(sliders).map(([k,input])=>[k,Number(input.value)]));
}
function showWeights(){
  for(const [k,value] of Object.entries(normalise(readSliders()))){
    sliders[k].previousElementSibling.textContent=value.toFixed(1)+'%';
  }
}
function applyWeights(){
  const next=readSliders();
  if(!Object.values(next).some(Boolean)){
    notify('Keep at least one factor active.');
    for(const k in sliders)sliders[k].value=weights[k];
    showWeights();
    return;
  }
  weights=next;
  try{localStorage.setItem('focal-weights',JSON.stringify(weights))}catch{}
  refreshScores();
}
$('adaptive').onchange=()=>{
  try{localStorage.setItem('focal-adaptive',$('adaptive').checked?'on':'off')}catch{}
  refreshScores();
};
function refreshScores(){
  const heatVisible=!$('overlay').hidden;
  draw(current.image,current.label,current.demo,$('trim').checked,current.focus);
  view(heatVisible);
}
$('resetWeights').onclick=()=>{
  for(const k in sliders)sliders[k].value=defaults[k];
  applyWeights();
};
const profiles={
  band:['Horizontal light band','A broad strip of light crosses darker areas.'],
  accent:['Compact accent','A small patch stands out through intensity or rarity.'],
  glow:['Concentrated light','A bright core or coloured halo stands out from its surroundings.'],
  fields:['Broad colour fields','Connected areas of colour fill much of the image.'],
  muted:['Muted tones','Most of the image has little colour intensity.'],
  uniform:['Single shade','The sampled area contains one colour group.'],
  balanced:['Mixed composition','No single pattern is strong enough to change the weights.']
};
function showComposition({profile,base,weights:applied,comparison,adaptive}){
  const [label,note]=profiles[profile];
  $('profile').textContent=label;
  const strongest=Object.keys(base).sort((a,b)=>(applied[b]-base[b])-(applied[a]-base[a]))[0];
  const gain=applied[strongest]-base[strongest];
  $('profileNote').textContent=note+' '+(gain>.05?
    factors[strongest][0]+' gains the most weight (+'+gain.toFixed(1)+' points).':'Your base weights apply.');
  const box=$('comparison');
  box.replaceChildren();
  for(const mode of ['fixed','adaptive']){
    const badge=document.createElement('span');
    const active=adaptive===(mode==='adaptive');
    badge.classList.toggle('current',active);
    badge.innerHTML='<i style="background:'+comparison[mode]+'"></i>'+(mode==='adaptive'?'Adaptive':'Fixed')+' '+comparison[mode];
    box.append(badge);
  }
  for(const [key,input] of Object.entries(sliders)){
    input.closest('.scoreRow').querySelector('small').textContent=factors[key][1]+
      (adaptive?' · Applied '+applied[key].toFixed(1)+'%':'');
  }
}
function showRanking(){
  showComposition(result.decision);
  showWeights();
  const {ranking,changes}=result.decision;
  const cells=(row,format)=>{
    while(row.children.length>1)row.lastChild.remove();
    for(const item of ranking){
      const cell=document.createElement('span');
      cell.innerHTML=format(item);
      row.append(cell);
    }
  };
  $('scores').style.setProperty('--count',ranking.length);
  cells($('leaders'),item=>'<i style="background:'+item.hex+'"></i>'+item.hex);
  cells($('totals'),item=>item.score.toFixed(2));
  const rows=$('metricRows');
  rows.replaceChildren();
  for(const [label,format] of [
    ['Largest patch',m=>(100*m.cluster).toFixed(1)+'%'],
    ['Colour rarity',m=>Math.round(100*m.rarity)],
    ['Light core',m=>Math.round(100*m.core)],
    ['Coloured halo',m=>Math.round(100*m.halo)],
    ...['Fine','Medium','Broad'].map((scale,i)=>[scale+' contrast',m=>m.scales[i].toFixed(3)])
  ]){
    const row=document.createElement('div');
    row.className='scoreRow';
    row.append(document.createElement('strong'));
    row.firstChild.textContent=label;
    cells(row,item=>format(item.metrics));
    rows.append(row);
  }
  for(const k in sliders)cells(sliders[k].closest('.scoreRow'),item=>item.points[k].toFixed(2));
  const message=changes.map(({key,hex})=>'Without '+factors[key][0]+', '+hex+' leads.').join(' ');
  const gap=ranking.length>1?ranking[0].score-ranking[1].score:0;
  $('sensitivity').textContent=ranking.length===1?'Only one colour group detected.':
    (gap<.005?'Virtual tie.':ranking[0].hex+' leads by '+gap.toFixed(2)+' points.')+' '+
    (message||(Object.values(weights).filter(Boolean).length>1?'Removing any one factor leaves the winner unchanged.':'One factor is active.'));
}
function charts(){
  showRanking();
  for(const id of ['originalThumb','heatmap']){
    const c=$(id);
    c.width=result.w;c.height=result.h;
    const ctx=c.getContext('2d');
    ctx.drawImage($('photo'),0,0,c.width,c.height);
    if(id==='heatmap'){
      ctx.drawImage($('overlay'),0,0);
      const {left,top,width,height}=result.rect;
      ctx.fillStyle='#192238cc';
      ctx.rect(0,0,c.width,c.height);
      ctx.rect(left,top,width,height);
      ctx.fill('evenodd');
    }
  }
  const rgb=$('rgbPlot').getContext('2d'),weighted=$('weighted').getContext('2d');
  for(const ctx of [rgb,weighted]){
    ctx.clearRect(0,0,840,400);
    ctx.font='23px sans-serif';
    ctx.fillStyle='#565966';
  }
  // Oblique RGB projection with black at the origin.
  const project=([r,g,b])=>[120+2*r+.55*b,350-.8*g-.37*b];
  for(const [label,values] of [['R',[255,0,0]],['G',[0,255,0]],['B',[0,0,255]]]){
    const [x,y]=project(values);
    rgb.beginPath();rgb.moveTo(120,350);rgb.lineTo(x,y);
    rgb.strokeStyle='#a9afbd';rgb.lineWidth=2;rgb.stroke();
    rgb.fillStyle='#535866';rgb.fillText(label,x-30,y+6);
  }
  for(const [,,colour,share] of [...result.points].reverse()){
    const [x,y]=project(colour.slice(1).match(/../g).map(v=>parseInt(v,16)));
    rgb.fillStyle=colour;
    rgb.beginPath();rgb.arc(x,y,5+50*Math.sqrt(share),0,Math.PI*2);
    rgb.fill();rgb.strokeStyle='#191b2233';rgb.stroke();
  }
  rgb.beginPath();
  rgb.arc(...project(result.palette[0].rgb),10+50*Math.sqrt(result.palette[0].share/100),0,Math.PI*2);
  rgb.strokeStyle='white';rgb.lineWidth=8;rgb.stroke();
  rgb.strokeStyle='#191b22';rgb.lineWidth=3;rgb.stroke();
  weighted.fillText('Dark',25,380);weighted.fillText('Light',757,380);
  const peak=Math.max(...result.weighted);
  weighted.fillStyle='#5146db';
  result.weighted.forEach((v,i)=>weighted.fillRect(24+i*25,342,21,-315*v/peak));
  const plot=$('plot').getContext('2d'),hist=$('hist').getContext('2d');
  for(const ctx of [plot,hist])ctx.clearRect(0,0,600,210);
  for(const [a,b,colour,share] of result.points){
    plot.fillStyle=colour;plot.beginPath();
    plot.arc(300+800*a,105-290*b,3+30*Math.sqrt(share),0,Math.PI*2);plot.fill();
  }
  const max=Math.max(...result.hist);
  hist.fillStyle='#5651d7';
  result.hist.forEach((v,i)=>hist.fillRect(12+i*18,200,15,-185*v/max));
}
async function load(file){
  if(!file)return;
  const id=++request,url=URL.createObjectURL(file),img=new Image();
  try{
    img.src=url;
    await img.decode();
    if(id!==request)return;
    draw(img,file.name);
  }catch(error){
    if(id===request)notify(error.message.includes('visible pixels')?error.message:'Could not read this image. Try PNG, JPEG or WebP.');
  }finally{URL.revokeObjectURL(url)}
}
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''};
$('upload').onclick=()=>$('file').click();
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')};
document.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')};
document.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');load(e.dataTransfer.files[0])};
document.onpaste=e=>load(e.clipboardData.files[0]);
$('original').onclick=()=>view(false);
$('heat').onclick=()=>view(true);
$('marker').onchange=e=>$('pin').hidden=!e.target.checked;
$('count').onchange=renderPalette;
function pick(focus){
  const heat=!$('overlay').hidden;
  draw(current.image,current.label,current.demo,$('trim').checked,focus);
  $('marker').checked=true;
  $('pin').hidden=false;
  view(heat);
}
$('frame').onclick=e=>{
  const box=$('frame').getBoundingClientRect();
  pick({x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height});
};
$('frame').onkeydown=e=>{
  const moves={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1],Enter:[0,0],' ':[0,0]};
  if(!Object.hasOwn(moves,e.key))return;
  e.preventDefault();
  const {x,y}=result.palette[0], [dx,dy]=moves[e.key];
  pick({x:x+dx/result.w,y:y+dy/result.h});
};
$('auto').onclick=()=>pick(null);
$('trim').onchange=()=>{
  const heat=!$('overlay').hidden;
  draw(current.image,current.label,current.demo,$('trim').checked);
  view(heat);
};
const tabs=[$('paletteTab'),$('analysisTab')];
function selectTab(tab){
  for(const item of tabs){
    const active=item===tab;
    item.setAttribute('aria-selected',active);
    item.tabIndex=active?0:-1;
    $(item.getAttribute('aria-controls')).hidden=!active;
  }
  if(tab===tabs[1])charts();
  else fit();
  tab.focus();
}
for(const tab of tabs){
  tab.onclick=()=>selectTab(tab);
  tab.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    selectTab(e.key==='Home'?tabs[0]:e.key==='End'?tabs[1]:tabs.find(t=>t!==tab));
  };
}
$('why').onclick=()=>selectTab(tabs[1]);
$('copyCode').onclick=()=>copy($('code').textContent);
$('export').onclick=()=>{
  const palette=result.palette.slice(0,Number($('count').value)).map(c=>({...c,name:name(hsv(c.rgb)),hsv:hsv(c.rgb)}));
  const payload={source,decision:result.decision,analysisArea:{...result.rect,sampleWidth:result.w,sampleHeight:result.h},focalColor:result.focalColor,mostCommon:result.common,palette};
  const a=document.createElement('a');
  a.download='focal-palette.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('demo').onclick=()=>{request++;draw(landscape(),'Alpine sunset',true)};
$('demo').click();
