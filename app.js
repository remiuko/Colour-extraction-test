import {extractFocalColors} from './focal_palette.js';
import {landscape} from './sample.js';
const $=id=>document.getElementById(id);
const copyIcon='<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1"/></svg>';
let result,source,timer,request=0;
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
  $('help').textContent=showHeat?'Yellow marks the strongest candidates. Dark blue marks the weakest.':'Drop or paste an image anywhere to try your own.';
}
function draw(image,label,demo=false){
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  const next=extractFocalColors(image,{paletteSize:8});
  const photo=$('photo'),scale=Math.min(1,2000/Math.max(w,h));
  photo.width=Math.max(1,Math.round(w*scale));photo.height=Math.max(1,Math.round(h*scale));
  photo.getContext('2d').drawImage(image,0,0,photo.width,photo.height);
  result=next;source=label;
  $('source').textContent=label+' · '+w+' × '+h;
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
  $('explanation').textContent=share>99.999?'The visible image contains one colour group.':common.hex===hex?
    'The most common colour also stands out the most.':(s<8?'Lightness contrast makes this shade stand out.':'Colour intensity and contrast make this patch stand out against its surroundings.');
  const overlay=$('overlay');
  overlay.width=result.w;overlay.height=result.h;
  const ctx=overlay.getContext('2d'),pixels=ctx.createImageData(result.w,result.h);
  heat.forEach((t,i)=>{
    if(t>0)pixels.data.set([20+315*t,24+216*t*t,85+125*Math.sin(Math.PI*t)-66*t,215],i*4);
  });
  ctx.putImageData(pixels,0,0);
  renderPalette();
  if($('analysis').open)charts();
}
function renderPalette(){
  const n=Number($('count').value),palette=result.palette.slice(0,n);
  const box=$('swatches');
  box.replaceChildren();box.style.setProperty('--n',palette.length);
  palette.forEach(({hex,share},i)=>{
    const b=document.createElement('button');
    b.className='swatch';b.title='Copy '+hex;
    const role=i===0?'Focal':hex===result.common.hex?'Most common':'';
    b.innerHTML='<i style="background:'+hex+'"></i><span>'+hex+copyIcon+'</span><small>'+(role?role+' · ':'')+percent(share)+'</small>';
    b.onclick=()=>copy(hex);
    box.append(b);
  });
  $('tip').textContent=(palette.length<n?'Only '+palette.length+' distinct colour'+(palette.length===1?'':'s')+' found. ':'')+'Select a swatch to copy its HEX value.';
  $('code').textContent="import { extractFocalColors } from './focal_palette.js';\nconst { focalColor, palette } = extractFocalColors(image, { paletteSize: "+n+" });";
}
function charts(){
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
$('analysis').ontoggle=()=>{if($('analysis').open)charts()};
$('why').onclick=()=>{$('analysis').open=true;$('analysis').scrollIntoView()};
$('copyCode').onclick=()=>copy($('code').textContent);
$('export').onclick=()=>{
  const palette=result.palette.slice(0,Number($('count').value)).map((c,i)=>({...c,name:name(hsv(c.rgb)),role:i?'supporting':'focal',hsv:hsv(c.rgb)}));
  const payload={source,focalColor:result.focalColor,mostCommon:result.common,palette};
  const a=document.createElement('a');
  a.download='focal-palette.json';
  a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
$('demo').onclick=()=>{request++;draw(landscape(),'Alpine sunset',true)};
$('demo').click();
