import {analyse,colourDistance} from './focal_palette.js?v=10';

self.onmessage=({data:{pixels,width,height,options,reference}})=>{
  try{
    const winner=analyse(pixels,width,height,options).palette[0];
    const delta=colourDistance(reference,winner.rgb);
    self.postMessage({hex:winner.hex,delta,match:delta<.055});
  }catch(error){
    self.postMessage({error:error.message});
  }
};
