import {analyse} from './focal_palette.js';
import assert from 'node:assert/strict';
function run(colour){
  const data=new Uint8ClampedArray(40000);
  for(let i=0;i<10000;i++)data.set([...colour(i%100,Math.floor(i/100)),255].slice(0,4),4*i);
  return analyse(data,100,100).palette.map(c=>c.hex);
}
const red=[248,41,20],grey=[190,190,190];
for(const base of [grey,[0,0,0],[255,255,255],[0,90,240]]){
  assert.equal(run((x,y)=>x<10&&y<10?red:base)[0],'#F82914');
}
assert.equal(run((x,y)=>x===50&&y===50?red:grey)[0],'#BEBEBE');
assert.equal(run((x,y)=>x<15?[255,255,255]:[20,20,20])[0],'#FFFFFF');
assert.deepEqual(run(()=>grey),['#BEBEBE']);
assert.deepEqual(run(x=>x<90?[255,0,0,0]:grey),['#BEBEBE']);
assert.throws(()=>run(()=>[0,0,0,0]),/visible/);
assert.deepEqual(run(x=>x<50?[128,130,134]:[129,131,135]).length,1);

// A caption in the top margin and a white light inside the art are distinct.
for(const tone of [0,255]){
  const page=new Uint8ClampedArray(40000);
  for(let y=0;y<100;y++)for(let x=0;x<100;x++){
    const r=Math.hypot(x-50,y-50);
    const frame=x<10||x>=90||y<10||y>=90;
    const rgb=frame?[tone,tone,tone]:r<8?[255,255,255]:r<10?[253,148,21]:[30,80,144];
    page.set([...rgb,255],4*(100*y+x));
  }
  page.fill(255-tone,4*565,4*575);
  const art=analyse(page,100,100);
  assert.deepEqual(art.rect,{left:10,top:10,width:80,height:80});
  assert.equal(art.palette[0].hex,'#FD9415');
  assert.equal(art.heat[0],0);
  assert.equal(art.regions[0],0);
  assert.equal(art.hist.reduce((a,b)=>a+b),6400);
  assert.ok(art.weighted[31]>0);
  assert.equal(analyse(page,100,100,{ignoreMargins:false}).rect.width,100);
}

// Small gradients around a bright light, surrounded by large near-uniform fields.
function scene(pixel){
  const w=400,h=300,rgba=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)rgba.set([...pixel(x,y),255],4*(y*w+x));
  return analyse(rgba,w,h);
}
const portrait=scene((x,y)=>{
  const r=Math.hypot(x-228,(y-128)*1.6);
  if(r<2)return [255,249,222];
  if(r<4.6)return [247-r*5,82+r*9,39+r*5];
  if(y>124&&y<137&&x>174&&x<258)return [254,222,198];
  if(x>165&&x<245&&y>146&&y<235)return [245,221,195];
  return [1,3,0];
});
const battlefield=scene((x,y)=>{
  const r=Math.hypot(x-208,y-135);
  if(r<11)return [255,251,242];
  if(r<19)return [255,234-(r-11)*3,190-(r-11)*3];
  if(y<70)return y<64?[0,61,161]:[33,100,198];
  if(y<163)return y<87?[125,105,174]:y<110?[182,130,185]:y<140?[233,167,207]:[250,219,215];
  return y<210?[156,70,58]:[75,28,18];
});
assert.equal(portrait.palette[0].hex,'#E67138');
assert.deepEqual(battlefield.palette.slice(0,2).map(c=>c.hex),['#E9A7CF','#FFFBF2']);
const gradient=scene((x,y)=>{
  const r=Math.hypot(x-208,y-135);
  if(r<11)return [255,251,242];
  if(r<19)return [255,234-(r-11)*3,190-(r-11)*3];
  if(y<64)return [0,61,161];
  if(y<155&&y>110&&x%50<9)return [89,38,29];
  if(y<155)return [Math.min(250,4.4*(y-64)+33),Math.min(225,90+1.45*(y-64)),208];
  return [Math.max(40,194-y+155),Math.max(12,85-y+155),Math.max(5,65-y+155)]
})
assert.equal(gradient.reason,'band');
assert.equal(gradient.palette[0].hex,'#EB9DD0');
assert.equal(gradient.palette[1].role,'highlight');
assert.equal(gradient.palette[1].hex,'#FFFBF2');

import {defaults,normalise} from './focal_palette.js';
const only=key=>Object.fromEntries(Object.keys(defaults).map(k=>[k,k===key?100:0]));
assert.deepEqual(normalise(only('none')),defaults);
assert.deepEqual(normalise({glow:NaN}),defaults);
for(const {decision} of [portrait,battlefield,gradient]){
  assert.equal(Object.values(decision.weights).reduce((a,b)=>a+b),100);
  for(const item of decision.ranking){
    assert.equal(Object.values(item.points).reduce((a,b)=>a+b),item.score);
    assert.ok(Object.values(item.signals).every(n=>n>=0&&n<=1));
  }
}
const patch=new Uint8ClampedArray(40000);
for(let i=0;i<10000;i++)patch.set(i%100<10&&i<1000?[248,41,20,255]:[190,190,190,255],4*i);
const evaluate=(weights,focus)=>analyse(patch,100,100,{weights,focus});
assert.equal(evaluate(only('flash')).palette[0].hex,'#F82914');
assert.equal(evaluate(only('coverage')).palette[0].hex,'#BEBEBE');
assert.ok(evaluate(only('glow')).heat.every(Number.isFinite));
const manual=evaluate(only('coverage'),{x:.04,y:.04});
assert.equal(manual.palette[0].hex,'#F82914');
assert.equal(manual.decision.ranking[0].hex,'#BEBEBE');
const close=evaluate({...only('none'),flash:50,coverage:8});
assert.ok(close.decision.changes.some(c=>c.key==='flash'&&c.hex==='#BEBEBE'));

// Preview masks follow the sampled region even when a manual pick reorders swatches.
for(const image of [manual,battlefield,portrait,gradient]){
  const counts=new Map();
  for(const id of image.regions)counts.set(id,(counts.get(id)||0)+1);
  for(const {x,y,share} of image.palette){
    const id=image.regions[Math.floor(y*image.h)*image.w+Math.floor(x*image.w)];
    assert.ok(id>0);
    assert.ok(Math.abs(100*counts.get(id)/(image.w*image.h)-share)<1e-6);
  }
}

// Same red area, arranged either as one patch or as 25 disconnected squares.
function redMetrics(pixel){
  const result=scene((x,y)=>pixel(x,y)?red:grey);
  return result.decision.ranking.find(b=>b.hex==='#F82914');
}
const solid=redMetrics((x,y)=>x>=175&&x<225&&y>=125&&y<175);
const dots=redMetrics((x,y)=>x>=100&&x<300&&y>=50&&y<250&&(x-100)%40<10&&(y-50)%40<10);
assert.equal(solid.metrics.cluster,1);
assert.equal(dots.metrics.cluster,.04);
assert.ok(solid.metrics.scales[0]<solid.metrics.scales[1]);
assert.ok(solid.metrics.scales[1]<solid.metrics.scales[2]);
assert.ok(solid.metrics.rarity>redMetrics(x=>x<100).metrics.rarity);
assert.ok(portrait.decision.ranking[0].metrics.halo>0);
assert.equal(solid.metrics.halo,0);
assert.ok(battlefield.decision.ranking.some(c=>c.metrics.core>0));
assert.equal(evaluate(only('coverage')).decision.ranking[0].hex,'#BEBEBE');
const onWhite=scene((x,y)=>x<50&&y<50?red:[255,255,255]);
assert.equal(onWhite.decision.ranking.find(c=>c.hex==='#F82914').metrics.halo,0);

// Scene cues are independent of slider preferences and of manual picks.
assert.equal(portrait.decision.profile,'accent');
assert.ok(portrait.decision.weights.flash>defaults.flash);
for(const {decision} of [battlefield,gradient]){
  assert.equal(decision.profile,'band');
  assert.ok(decision.weights.band>defaults.band);
  assert.ok(decision.cues.glow>.5);
}
assert.equal(scene(x=>x<200?red:[0,85,240]).decision.profile,'fields');
assert.equal(scene(x=>x<200?grey:[55,55,55]).decision.profile,'muted');
assert.equal(scene((x,y)=>Math.hypot(x-200,y-150)<15?[255,255,255]:[20,20,20]).decision.profile,'glow');
assert.equal(scene(()=>grey).decision.profile,'uniform');
const custom={...only('none'),flash:10,coverage:12};
const auto=evaluate(custom);
const fixed=analyse(patch,100,100,{weights:custom,adaptive:false});
assert.equal(auto.palette[0].hex,'#F82914');
assert.equal(fixed.palette[0].hex,'#BEBEBE');
assert.deepEqual(auto.decision.comparison,{adaptive:'#F82914',fixed:'#BEBEBE'});
assert.deepEqual(fixed.decision.comparison,auto.decision.comparison);
assert.deepEqual(fixed.decision.weights,normalise(custom));
assert.deepEqual(auto.decision.base,fixed.decision.weights);
assert.equal(auto.decision.weights.glow,0);
assert.deepEqual(evaluate(custom,{x:.7,y:.7}).decision,auto.decision);

import {colourDistance} from './focal_palette.js';
assert.equal(colourDistance(red,red),0);
assert.ok(colourDistance(red,grey)>.055);
assert.ok(colourDistance(red,[247,42,21])<.055);
for(const image of [portrait,battlefield,gradient,manual]){
  const id=image.regions.find(Boolean);
  assert.ok(id);
  assert.deepEqual(image.signals[0],image.decision.ranking[0].signals);
  for(const region of new Set(image.regions)){
    if(!region)continue;
    for(const key of Object.keys(defaults)){
      const v=image.signals[region-1][key];
      assert.ok(v>=0&&v<=1);
    }
  }
}

// The pre-update prediction must be recorded even if training changes it.
import {learnChoice,preferences} from './focal_palette.js';
const correction=analyse(patch,100,100,{weights:custom,focus:{x:.8,y:.8}});
const entry=learnChoice(correction);
assert.equal(entry.personal,false);
assert.equal(entry.baseline,false);
assert.equal(learnChoice(auto).personal,true);
assert.equal(entry.id,auto.sampleId);
const learned=preferences([entry]);
assert.ok(learned.coverage>1&&learned.flash<1);
assert.equal(learned.glow,1);
const personalised=analyse(patch,100,100,{weights:custom,preference:learned});
assert.equal(personalised.decision.comparison.adaptive,'#F82914');
assert.equal(personalised.decision.comparison.personal,'#BEBEBE');
assert.equal(personalised.palette[0].hex,'#BEBEBE');
assert.equal(personalised.decision.weights.glow,0);
assert.equal(learnChoice(personalised).personal,true);
assert.equal(learnChoice(personalised).baseline,false);
assert.equal(learnChoice(scene(()=>grey)),null);
const repeats=Array(100).fill(entry);
assert.ok(preferences(repeats).coverage<=Math.E);
assert.deepEqual(preferences(repeats.slice(0,1)),learned);

import {makeTheme,contrast,ink} from './theme.js';
assert.equal(contrast('#000000','#FFFFFF'),21);
for(const samples of [portrait.palette,battlefield.palette,gradient.palette,manual.palette,
  ...['#000000','#FFFFFF','#598BFF','#090E18','#242D42','#70D6FF','#808080','#13283A'].map(hex=>[{hex,share:100}])]){
  const theme=makeTheme(samples);
  assert.equal(theme.roles.primary,samples[0].hex);
  assert.equal(new Set(Object.values(theme.roles)).size,5);
  for(const [name,h] of Object.entries(theme.roles)){
    assert.match(h,/^#[0-9A-F]{6}$/);
    assert.ok(contrast(ink(h),h)>=4.5);
    assert.equal(theme.generated.includes(name),!samples.some(s=>s.hex===h));
  }
  assert.ok(theme.contrast.text>=7);
  assert.ok(theme.contrast.button>=4.5);
  assert.ok(theme.contrast.control>=3);
}

const themeFor=(...colours)=>makeTheme(colours.map(hex=>({hex,share:100/colours.length})));
const manga=themeFor('#F1F0EE','#919191','#CCCCCC','#020302');
assert.equal(manga.roles.secondary,'#919191');
assert.equal(manga.roles.highlight,'#CCCCCC');
for(const theme of [manga,themeFor('#000000','#FFFFFF'),themeFor('#888888'),themeFor('#FAFAFA')]){
  for(const h of Object.values(theme.roles)){
    const rgb=h.slice(1).match(/../g).map(n=>parseInt(n,16));
    assert.ok(Math.max(...rgb)-Math.min(...rgb)<=3);
  }
  assert.ok(theme.contrast.control>=3 && theme.contrast.text>=7 && theme.contrast.button>=4.5);
  assert.equal(new Set(Object.values(theme.roles)).size,5);
}
assert.equal(themeFor('#EEEEEE','#111111','#888888','#FF5522').roles.accent,'#FF5522');
