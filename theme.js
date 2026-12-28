import {colourDistance,hex} from './focal_palette.js?v=10';

const rgb=h=>h.slice(1).match(/../g).map(v=>parseInt(v,16));
const mix=(a,b,t)=>hex(rgb(a).map((v,i)=>Math.round(v*(1-t)+rgb(b)[i]*t)));
function luminance(h){
  const [r,g,b]=rgb(h).map(v=>v<=10?v/3294.6:((v/255+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
}
export function contrast(a,b){
  const x=luminance(a)+.05,y=luminance(b)+.05;
  return Math.max(x/y,y/x);
}
export const ink=h=>contrast(h,'#000000')>contrast(h,'#FFFFFF')?'#000000':'#FFFFFF';
const distance=(a,b)=>colourDistance(rgb(a),rgb(b));
function chroma(h){
  const v=rgb(h);
  return (Math.max(...v)-Math.min(...v))/255;
}

// Keep the focal sample intact. Fill missing roles with related tones and
// a complementary hue when the image has too few independent colours.
export function makeTheme(samples){
  const primary=samples[0].hex,roles={primary},generated=[];

  function pick(key,score,allowed,fallback){
    const separation=h=>Math.min(...Object.values(roles).map(v=>distance(v,h)));
    const options=samples.filter(s=>allowed(s.hex)&&separation(s.hex)>.09);
    const merit=s=>score(s.hex)+.3*separation(s.hex)+.15*Math.sqrt(s.share/100);
    options.sort((a,b)=>merit(b)-merit(a));
    if(options.length)roles[key]=options[0].hex;
    else{
      generated.push(key);
      roles[key]=fallback.filter(allowed).sort((a,b)=>separation(b)-separation(a))[0];
    }
  }
  // A grey drawing needs tonal separation, not a complementary hue.
  // Ignore tiny channel differences from compression when filling gaps.
  const tint=samples.reduce((best,s)=>chroma(s.hex)>chroma(best)?s.hex:best,primary);
  if(chroma(tint)<=.28 || chroma(primary)<.1){
    const tone=n=>chroma(tint)<=.04?hex([n,n,n]):mix(hex([n,n,n]),tint,.18);
    pick('base',h=>-luminance(h),h=>luminance(h)<.045,
      [8,24,42,56].map(tone).concat('#101010'));
    // Keep genuine flashes of colour available for the accent.
    const neutral=h=>chroma(h)<=.28;
    pick('highlight',luminance,h=>neutral(h)&&contrast(h,roles.base)>=7,
      [220,240,250].map(tone).concat('#FFFFFF'));
    pick('secondary',h=>-Math.abs(luminance(h)-.23),h=>neutral(h)&&contrast(h,roles.base)>1.6&&luminance(h)<.5,
      [74,96,122,146,168].map(tone));
    pick('accent',h=>chroma(h)-.5*Math.abs(luminance(h)-.42),h=>contrast(h,roles.base)>=3,
      [105,125,150,175,195,215,235].map(tone));
  }else{
    const complement=hex(rgb(primary).map(v=>255-v));
    pick('base',h=>-luminance(h)+.15*chroma(h),h=>luminance(h)<.045,
      [mix('#101422',primary,.12),'#090E18','#242D42']);
    pick('accent',h=>chroma(h)+.4*distance(primary,h),h=>chroma(h)>.28&&contrast(h,roles.base)>=3,
      [complement,mix(complement,'#FFFFFF',.38),mix(complement,'#FFFFFF',.56),'#70D6FF','#FFB858']);
    pick('secondary',h=>.5*chroma(h)-Math.abs(luminance(h)-.25),h=>contrast(h,roles.base)>1.6&&luminance(h)<.68,
      [mix(primary,roles.accent,.45),mix(primary,'#FFFFFF',.4),mix(roles.accent,roles.base,.38),'#877AB7','#957353']);
    pick('highlight',luminance,h=>contrast(h,roles.base)>=7,
      [mix(primary,'#FFFFFF',.82),mix(roles.accent,'#FFFFFF',.8),'#FFFFFF','#FFF1C8']);
  }
  const label=ink(roles.accent);
  return {roles,generated,label,contrast:{text:contrast(roles.highlight,roles.base),button:contrast(label,roles.accent),
    control:contrast(roles.accent,roles.base)}};
}
