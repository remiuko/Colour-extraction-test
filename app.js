import {makeTheme,ink} from './theme.js?v=12';
import {learnChoice,preferences,extractFocalColors,defaults,normalise} from './focal_palette.js?v=10';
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
  const next=extractFocalColors(image,{paletteSize:8,ignoreMargins,focus,weights,preference:activePreference(),adaptive:$('adaptive').checked});
  resetTrials();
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
  showTheme();
  showLearning();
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
let theme;
function showTheme(){
  theme=makeTheme(result.palette);
  const {roles,generated,label,contrast}=theme;
  $('roles').replaceChildren();
  for(const key of ['primary','secondary','accent','highlight','base']){
    const h=roles[key],button=document.createElement('button');
    button.style.background=h;button.style.color=ink(h);
    button.innerHTML='<b>'+key+'</b>'+h+'<small>'+(generated.includes(key)?'Generated':'Sampled')+'</small>';
    button.onclick=()=>copy(h);
    $('roles').append(button);
  }
  for(const [k,h] of Object.entries({...roles,label}))$('themePreview').style.setProperty('--'+k,h);
  $('ratios').replaceChildren();
  for(const [name,value,threshold] of [['Highlight on Base',contrast.text,4.5],['Button label',contrast.button,4.5],['Accent on Base',contrast.control,3]]){
    const row=document.createElement('div');
    const grade=value<threshold?'Fail':threshold===4.5&&value>=7?'AAA':'AA';
    row.innerHTML='<span>'+name+'</span><b>'+value.toFixed(2)+':1 · '+grade+'</b>';
    $('ratios').append(row);
  }
  $('sendNote').textContent='';
}
$('sendTheme').onclick=()=>{
  try{
    localStorage.setItem('focal-theme-v1',JSON.stringify(theme.roles));
    $('sendNote').innerHTML='Sent to this browser. In <a href="https://remiuko.github.io/Clean_tracker/" target="_blank" rel="noopener">Clean tracker</a>, select a Showcase image and open Palette and backgrounds → Import a Focal palette to preview and apply.';
  }catch{
    $('sendNote').textContent='Storage unavailable. Export JSON and open it under Import a Focal palette in the tracker.';
  }
};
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
  $('code').textContent="import { extractFocalColors } from './focal_palette.js';\nconst { focalColor, palette } = extractFocalColors(image, { paletteSize: "+n+", ignoreMargins: "+$('trim').checked+", adaptive: "+$('adaptive').checked+", weights: "+JSON.stringify(weights)+", preference: "+JSON.stringify(activePreference())+(current.focus?", focus: "+JSON.stringify(current.focus):"")+" });";
}
const factors={
  flash:['Flash','A vivid local accent'],
  coverage:['Coverage','The area covered by this shade'],
  glow:['Glow','A bright core or its coloured halo'],
  band:['Band','A band of light between darker areas'],
  contrast:['Contrast','Contrast with nearby and overall tones'],
  colour:['Distinctness','Vividness and perceptual rarity']
};
const learningKey='focal-lessons-v1';
let lessons=[],persistent=true;
try{
  const saved=JSON.parse(localStorage.getItem(learningKey));
  if(Array.isArray(saved))lessons=saved.filter(item=>typeof item?.id==='string'&&
    Array.isArray(item.update)&&item.update.length===6&&item.update.every(Number.isFinite));
  $('personal').checked=localStorage.getItem('focal-personal')!=='off';
}catch{persistent=false}
function activePreference(){
  return lessons.length&&$('personal').checked?preferences(lessons):null;
}
function saveLessons(next){
  lessons=next;
  try{
    if(next.length)localStorage.setItem(learningKey,JSON.stringify(next));
    else localStorage.removeItem(learningKey);
    persistent=true;
  }catch{persistent=false}
  refreshScores();
}
function showLearning(){
  const enabled=$('personal').checked;
  const saved=lessons.find(item=>item.id===result.sampleId);
  const single=result.signals.length<2;
  $('teach').disabled=!!saved||!enabled||single;
  $('teach').textContent=saved?'Recorded':'Teach Focal';
  $('lesson').textContent=saved?'You chose '+saved.choice+'. Automatic pick now '+result.decision.ranking[0].hex+'.':
    !enabled?'Learning is paused in Analysis.':single?'Only one shade to choose from.':
    current.focus?'Save '+result.palette[0].hex+' as your choice.':'Confirm this colour or tap the image to correct it.';
  const rate=(items,key)=>items.length?Math.round(100*items.filter(item=>item[key]).length/items.length)+'%':'—';
  $('stats').replaceChildren();
  for(const [label,value] of [['Images',lessons.length],['Standard match',rate(lessons,'baseline')],['Personal match',rate(lessons,'personal')]]){
    const cell=document.createElement('div');
    cell.innerHTML='<strong>'+value+'</strong><small>'+label+'</small>';
    $('stats').append(cell);
  }
  $('trend').textContent=lessons.length?'Match rate over the last '+Math.min(10,lessons.length)+(lessons.length===1?' personal prediction was ':' personal predictions was ')+rate(lessons.slice(-10),'personal')+
    (lessons.length>10?' · Previous '+Math.min(10,lessons.length-10)+' matched '+rate(lessons.slice(-20,-10),'personal'):'')+'.':'Teach your first image to start tracking matches.';
  $('influence').replaceChildren();
  $('modelNote').hidden=!lessons.length;
  if(lessons.length){
    for(const [key,value] of Object.entries(preferences(lessons))){
      const chip=document.createElement('span');
      chip.textContent=factors[key][0]+' ×'+value.toFixed(2);
      $('influence').append(chip);
    }
  }
  $('undoLesson').disabled=$('clearLessons').disabled=!lessons.length;
  $('saved').textContent=persistent?'Feedback stays in this browser. Images are never saved.':'Browser storage unavailable. Changes are temporary.';
}
$('teach').onclick=()=>{
  if($('teach').disabled)return;
  const lesson=learnChoice(result);
  if(!lesson)return;
  saveLessons([...lessons,lesson]);
  notify(persistent?'Learned from '+lesson.choice:'Learned for this session only');
};
$('personal').onchange=()=>{
  try{localStorage.setItem('focal-personal',$('personal').checked?'on':'off')}catch{}
  refreshScores();
};
$('undoLesson').onclick=()=>saveLessons(lessons.slice(0,-1));
$('clearLessons').onclick=()=>{
  if(confirm('Delete all saved choices and reset the personal model? Your slider settings will stay the same.'))saveLessons([]);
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
  for(const mode of Object.keys(comparison)){
    const badge=document.createElement('span');
    const active=mode===(comparison.personal?'personal':adaptive?'adaptive':'fixed');
    badge.classList.toggle('current',active);
    badge.innerHTML='<i style="background:'+comparison[mode]+'"></i>'+({adaptive:'Adaptive',fixed:'Fixed',personal:'Personal'})[mode]+' '+comparison[mode];
    box.append(badge);
  }
  for(const [key,input] of Object.entries(sliders)){
    input.closest('.scoreRow').querySelector('small').textContent=factors[key][1]+
      (adaptive||comparison.personal?' · Applied '+applied[key].toFixed(1)+'%':'');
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
let worker,report;
function resetTrials(){
  worker?.terminate();
  worker=null;
  report=null;
  $('trials').replaceChildren();
  $('testStatus').textContent='';
  $('runTests').textContent='Run checks';
}
$('runTests').onclick=()=>{
  if(worker){resetTrials();return}
  resetTrials();
  const base=document.createElement('canvas');
  base.width=result.w;base.height=result.h;
  base.getContext('2d').drawImage(current.image,0,0,base.width,base.height);
  const options={weights,preference:activePreference(),adaptive:result.decision.adaptive,ignoreMargins:$('trim').checked};
  const original=result.decision.ranking[0].hex;
  const reference=original.slice(1).match(/../g).map(c=>parseInt(c,16));
  const tests=[['Resize 75%',.75],['Resize 50%',.5],['Crop 5% per edge',1,.05],
    ['Crop 10% per edge',1,.10],['JPEG 80%',1,0,.8],['JPEG 50%',1,0,.5]];
  const trials=[];
  const job=worker=new Worker('./stability.js?v=10',{type:'module'});
  $('runTests').textContent='Cancel';
  function stop(message){
    if(worker!==job)return;
    job.terminate();worker=null;
    $('runTests').textContent='Run again';
    $('testStatus').textContent=message;
  }
  job.onerror=()=>stop('Unable to run the checks. Try again.');
  async function run(){
    const [name,scale,crop=0,quality]=tests[trials.length];
    $('testStatus').textContent='Checking '+name+' · '+(trials.length+1)+' of 6';
    const c=document.createElement('canvas');
    const x=Math.floor(base.width*crop),y=Math.floor(base.height*crop);
    c.width=Math.max(1,Math.round((base.width-2*x)*scale));
    c.height=Math.max(1,Math.round((base.height-2*y)*scale));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(base,x,y,base.width-2*x,base.height-2*y,0,0,c.width,c.height);
    let pixels=ctx.getImageData(0,0,c.width,c.height).data;
    if(quality){
      const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',quality));
      const image=await createImageBitmap(blob);
      ctx.drawImage(image,0,0);image.close();
      const compressed=ctx.getImageData(0,0,c.width,c.height).data;
      for(let i=3;i<pixels.length;i+=4)compressed[i]=pixels[i];
      pixels=compressed;
    }
    if(job===worker)job.postMessage({pixels,width:c.width,height:c.height,options,reference},[pixels.buffer]);
  }
  function next(){run().catch(()=>stop('Could not prepare this image variation.'))}
  job.onmessage=({data})=>{
    if(job!==worker)return;
    const [name]=tests[trials.length];
    trials.push({name,...data});
    const row=document.createElement('div');
    row.innerHTML='<span>'+name+'</span>'+(data.error?'Unavailable':
      '<strong><i style="background:'+data.hex+'"></i>'+data.hex+'</strong><small>Δ '+data.delta.toFixed(3)+'</small><span>'+(data.match?'Match':'Shift')+'</span>');
    $('trials').append(row);
    if(trials.length<tests.length)return next();
    const valid=trials.filter(t=>!t.error).length,matches=trials.filter(t=>t.match).length;
    report={original,threshold:.055,trials,valid,matches};
    stop(valid?matches+' of '+valid+' matched '+original+' · '+Math.round(100*matches/valid)+'% stable':'No usable variations.');
  };
  next();
};
for(const [key,[name]] of Object.entries(factors))$('layer').add(new Option(name,key));
$('layer').onchange=paintMap;
function paintMap(){
  const {w,h,regions,signals}=result,key=$('layer').value;
  const canvas=$('heatmap'),ctx=canvas.getContext('2d');
  canvas.width=w;canvas.height=h;
  ctx.drawImage($('photo'),0,0,w,h);
  if(key==='overall'){
    ctx.drawImage($('overlay'),0,0);
    $('mapNote').textContent='Combined visual emphasis with the current weights.';
  }else{
    const img=ctx.getImageData(0,0,w,h);
    regions.forEach((id,i)=>{
      if(!id)return;
      const t=signals[id-1][key];
      img.data.set([20+315*t,24+216*t*t,85+125*Math.sin(Math.PI*t)-66*t,255],4*i);
    });
    ctx.putImageData(img,0,0);
    $('mapNote').textContent=factors[key][1]+'. Shows each shade’s strength before weighting.';
  }
  const {left,top,width,height}=result.rect;
  ctx.fillStyle='#192238cc';
  ctx.rect(0,0,w,h);ctx.rect(left,top,width,height);ctx.fill('evenodd');
}

const plots=['rgbPlot','plot','weighted','hist'];
const coords={},selection={},backgrounds={};
let yaw=.62,pitch=.4,drag;
function rotate(){
  const ctx=$('rgbPlot').getContext('2d');
  ctx.clearRect(0,0,840,400);
  const project=([r,g,b])=>{
    r-=127.5;g-=127.5;b-=127.5;
    const depth=b*Math.cos(yaw)-r*Math.sin(yaw);
    return [420+1.55*(r*Math.cos(yaw)+b*Math.sin(yaw)),
      200-.8*(g*Math.cos(pitch)+depth*Math.sin(pitch)),depth*Math.cos(pitch)-g*Math.sin(pitch)];
  };
  ctx.strokeStyle='#bcc0cc';ctx.lineWidth=1.5;ctx.font='22px sans-serif';
  for(let i=0;i<8;i++){
    const corner=[1,2,4].map(bit=>i&bit?255:0);
    const [x,y]=project(corner);
    for(let axis=0;axis<3;axis++){
      if(corner[axis])continue;
      const end=corner.slice();end[axis]=255;
      const [u,v]=project(end);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
      if(!i){ctx.fillStyle='#414759';ctx.fillText('RGB'[axis],u<420?u-24:u+6,v+6)}
    }
  }
  const dots=coords.rgbPlot=result.points.map(([,,hex,share],index)=>{
    const [x,y,z]=project(hex.slice(1).match(/../g).map(v=>parseInt(v,16)));
    return {x,y,z,hex,share,index,r:5+38*Math.sqrt(share)};
  });
  for(const p of dots.slice().sort((a,b)=>a.z-b.z)){
    ctx.fillStyle=p.hex;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);
    ctx.fill();ctx.strokeStyle='#191b2233';ctx.stroke();
  }
  const chosen=dots[selection.rgbPlot];
  const [x,y]=chosen?[chosen.x,chosen.y]:project(result.palette[0].rgb);
  ctx.beginPath();ctx.arc(x,y,chosen?chosen.r+5:10+38*Math.sqrt(result.palette[0].share/100),0,Math.PI*2);
  ctx.strokeStyle='white';ctx.lineWidth=7;ctx.stroke();
  ctx.strokeStyle='#191b22';ctx.lineWidth=3;ctx.stroke();
}
$('resetView').onclick=()=>{yaw=.62;pitch=.4;selection.rgbPlot=null;$('rgbPlotInfo').textContent='';rotate()};
function inspect(id,index){
  const p=coords[id][index];
  if(!p)return;
  selection[id]=index;
  const info=$(id+'Info');
  if(p.hex)info.innerHTML='<i style="background:'+p.hex+'"></i>'+p.hex+' · '+percent(100*p.share)+' coverage';
  else info.textContent=p.label;
  if(id==='rgbPlot')return rotate();
  const canvas=$(id),ctx=canvas.getContext('2d');
  ctx.putImageData(backgrounds[id],0,0);
  ctx.beginPath();
  if(p.hex)ctx.arc(p.x,p.y,9+30*Math.sqrt(p.share),0,Math.PI*2);
  else ctx.rect(p.x-(id==='hist'?8:11),8,id==='hist'?16:22,id==='hist'?192:334);
  ctx.strokeStyle='white';ctx.lineWidth=6;ctx.stroke();
  ctx.strokeStyle='#191b22';ctx.lineWidth=2;ctx.stroke();
}
for(const id of plots){
  const c=$(id),info=document.createElement('div');
  info.id=id+'Info';info.className='plotInfo';info.setAttribute('role','status');
  c.after(info);c.tabIndex=0;
  c.setAttribute('aria-description','Tap to inspect or use left and right arrows to step through values.');
  c.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const n=coords[id].length;
    inspect(id,((selection[id]??(e.key==='ArrowRight'?-1:0))+(e.key==='ArrowRight'?1:-1)+n)%n);
  };
  c.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    c.setPointerCapture(e.pointerId);
    drag={id,x:e.clientX,y:e.clientY,yaw,pitch};
  };
  c.onpointermove=e=>{
    if(!drag||drag.id!==id||!e.isPrimary)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)<5&&!drag.moved)return;
    drag.moved=true;
    if(id==='rgbPlot'){
      yaw=drag.yaw+dx*.012;pitch=drag.pitch+dy*.012;
      rotate();
    }
  };
  c.onpointercancel=c.onlostpointercapture=()=>{drag=null};
  c.onpointerup=e=>{
    if(!drag||drag.moved||!e.isPrimary)return;
    const rect=c.getBoundingClientRect();
    const x=(e.clientX-rect.left)*c.width/rect.width,y=(e.clientY-rect.top)*c.height/rect.height;
    let best=Infinity,index;
    coords[id].forEach((p,i)=>{
      const d=(x-p.x)**2+(p.hex?(y-p.y)**2:0);
      if(d<best){best=d;index=i}
    });
    inspect(id,index);
  };
}
function charts(){
  showRanking();
  for(const id of plots){selection[id]=null;$(id+'Info').textContent=''}
  const thumb=$('originalThumb');
  thumb.width=result.w;thumb.height=result.h;
  thumb.getContext('2d').drawImage($('photo'),0,0,result.w,result.h);
  paintMap();
  rotate();
  coords.plot=result.points.map(([a,b,hex,share])=>({x:300+800*a,y:105-290*b,hex,share}));
  const total=result.weighted.reduce((a,b)=>a+b,0);
  coords.weighted=Array.from(result.weighted,(v,i)=>({x:34+i*25,label:'Bin '+(i+1)+' · '+(v?percent(100*v/total):'0%')+' of weighted luminance samples'}));
  coords.hist=Array.from(result.hist,(v,i)=>({x:20+i*18,label:'Lightness '+(i/32).toFixed(3)+'–'+((i+1)/32).toFixed(3)+' · '+v+' pixels'}));
  const weighted=$('weighted').getContext('2d');
  weighted.clearRect(0,0,840,400);
  weighted.font='23px sans-serif';weighted.fillStyle='#565966';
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
  for(const id of ['plot','hist','weighted']){
    const c=$(id);
    backgrounds[id]=c.getContext('2d').getImageData(0,0,c.width,c.height);
  }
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
  const payload={source,theme,stability:report,decision:result.decision,analysisArea:{...result.rect,sampleWidth:result.w,sampleHeight:result.h},focalColor:result.focalColor,mostCommon:result.common,palette};
  const a=document.createElement('a');
  a.download='focal-palette.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('demo').onclick=()=>{request++;draw(landscape(),'Alpine sunset',true)};
$('demo').click();

// The tracker sends one image to this tab over a short-lived, local channel.
// Neither the URL nor persistent browser storage contains the image.
const transfer=/^#showcase=([a-f0-9]{32})$/.exec(location.hash);
if(transfer){
  history.replaceState(null,'',location.pathname+location.search);
  const channel=new BroadcastChannel('focal-'+transfer[1]);
  const initial=request;
  const timeout=setTimeout(()=>{
    channel.close();
    if(request===initial)notify('Transfer expired. Reopen the image from Showcase.');
  },20000);
  channel.onmessage=async({data})=>{
    if(typeof data!=='string'||!/^data:image\/[\w.+-]+;base64,/i.test(data))return;
    clearTimeout(timeout);channel.close();
    try{
      const blob=await (await fetch(data)).blob();
      if(request===initial)await load(new File([blob],'Showcase image',{type:blob.type}));
    }catch{notify('Could not open the Showcase image.')}
  };
  channel.postMessage('ready');
}
