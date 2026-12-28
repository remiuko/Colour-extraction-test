// A repeatable demo with a small red sun against a broad blue landscape.
export function landscape(){
  const canvas=document.createElement('canvas');
  canvas.width=1500;canvas.height=1000;
  const c=canvas.getContext('2d');
  let seed=85;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function wash(y,h,...colours){
    const g=c.createLinearGradient(0,y,0,y+h);
    colours.forEach((v,i)=>g.addColorStop(i/(colours.length-1),v));
    c.fillStyle=g;c.fillRect(0,y,1500,h);
  }
  function polygon(fill,...points){
    c.fillStyle=fill;c.beginPath();
    for(const [x,y] of points)c.lineTo(x,y);
    c.closePath();c.fill();
  }
  wash(0,750,'#739db8','#f7daba','#ffab73');
  for(let i=0;i<48;i++){
    const x=rand()*1550,y=120+rand()*370;
    polygon('#fff1cf44',[x,y],[x+220*rand(),y-rand()*10],[x+350*rand(),y]);
  }
  c.fillStyle='#ff472b';c.beginPath();c.arc(1020,292,134,0,Math.PI*2);c.fill();
  function ridge(col,points,rough){
    const edge=[];
    let jitter=0;
    for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1],[x1,y1]=points[i];
      for(let x=x0;x<x1;x+=3){
        jitter=jitter*.94+(rand()-.5)*rough;
        edge.push([x,y0+(y1-y0)*(x-x0)/(x1-x0)+jitter]);
      }
    }
    polygon(col,[0,800],...edge,[1500,800]);
  }
  ridge('#ce8c79',[[0,460],[220,345],[630,572],[950,511],[1130,552],[1500,380]],7);
  ridge('#957e88',[[0,392],[324,465],[800,575],[1190,492],[1500,321]],6);
  ridge('#556a86',[[0,505],[260,417],[506,231],[590,239],[795,428],[1030,553],[1240,586],[1500,410]],4);
  polygon('#ffe6cc',[280,408],[505,227],[588,235],[752,390],[675,351],[702,390],[580,298],[625,385],[548,295],[491,396],[507,318],[418,397],[468,315]);
  polygon('#c6bfbc',[280,408],[505,227],[540,231],[500,273],[473,303],[379,380],[427,323]);
  polygon('#384f70',[0,540],[290,421],[493,262],[397,385],[449,353],[376,448],[510,369],[410,561],[672,450],[825,546],[900,700],[0,700]);
  ridge('#304965',[[0,399],[240,510],[525,527],[935,655],[1180,537],[1500,434]],8);
  ridge('#19334a',[[0,420],[388,600],[740,680],[1100,630],[1500,495]],4);
  wash(677,323,'#ffbe89','#8194a5','#304d67');
  for(let i=0;i<950;i++){
    const y=rand()*323,x=rand()*1500;
    c.fillStyle=Math.abs(x-1020)<rand()*(80+y*.58)?'#ffdc9dba':rand()<.5?'#fdd1a12f':'#21355239';
    c.fillRect(x,677+y,rand()*(40+y*.34),rand()*3+.6);
  }
  function pine(x,y,h){
    const col='#102537';
    c.fillStyle=col;c.fillRect(x-h*.012,y-h,h*.024,h);
    for(let j=1;j<16;j++){
      const t=j/17,r=h*(.026+.15*t)*(.65+.35*rand()),a=y-h+t*h;
      polygon(col,[x,a-h*.18],[x-r,a],[x,a-r*.2],[x+r,a+rand()*5]);
    }
  }
  for(let i=0;i<350;i++){
    const x=rand()*1500;
    if(x<590||x>1120)pine(x,x<590?800-x*.18:700+(x-1120)*.12,15+rand()*Math.abs(910-x)*.23);
  }
  polygon('#102537',[0,660],[620,700],[300,770],[411,778],[0,860]);
  polygon('#102537',[1100,698],[1500,663],[1500,782],[1360,759],[1400,752]);
  for(let i=0;i<100;i++){const x=rand()*580;pine(x,1040,(590-x)*rand()*.87)}
  for(let i=0;i<80;i++){const x=1200+rand()*300;pine(x,1020,(x-1200)*rand()*.88)}
  for(const [x,y,s] of [[700,155,24],[766,131,16],[814,167,12],[675,115,9]]){
    polygon('#243748',[x-s,y-s*.38],[x,y],[x+s,y-s*.6],[x,y+s*.22]);
  }
  const pixels=c.getImageData(0,0,1500,1000);
  for(let i=0;i<pixels.data.length;i+=4){
    const d=(rand()-.5)*9;
    for(let k=0;k<3;k++)pixels.data[i+k]+=d;
  }
  c.putImageData(pixels,0,0);
  return canvas;
}
