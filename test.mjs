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
