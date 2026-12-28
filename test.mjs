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
  assert.equal(art.hist.reduce((a,b)=>a+b),6400);
  assert.ok(art.weighted[31]>0);
  assert.equal(analyse(page,100,100,{ignoreMargins:false}).rect.width,100);
}
