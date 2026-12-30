importScripts('lib/ort.wasm.min.js','lib/kuromoji.js');
ort.env.wasm.wasmPaths=new URL('lib/',self.location.href).href;
ort.env.wasm.numThreads=self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||2):1;
let det,rec,chars,tok;
// 読みまちがえやすい語の補正と、読みの指定（ここに足せば増やせます）
const FIX=[[/生[^息]地/g,'生息地'],[/くつつ/g,'くっつ'],[/でっ[ほぼ]う/g,'でっぽう'],[/.?み[すサず]でっぽう/g,'みずでっぽう'],[/移助/g,'移動'],[/へ[LlIi1][こCc]う/g,'へいこう'],[/バツグ/g,'バッグ'],[/されいな/g,'きれいな'],[/きれいな花[^\s畑]?$/g,'きれいな花畑'],[/ポケモソ/g,'ポケモン'],[/^[A-Z0-9+]{1,2}(?=[ぁ-んァ-ヶ一-龥])/g,''],[/^十$/g,'']];
const YOMI={'生息地':'せいそくち','草木':'くさき','花畑':'はなばたけ','家具':'かぐ','岩':'いわ','木':'き'};
async function get(url,done){
  const r=await fetch(url);if(!r.ok)throw Error(url+' '+r.status);
  if(!r.body){const b=await r.arrayBuffer();done(b.byteLength);return b;}
  const rd=r.body.getReader(),p=[];let n=0;
  for(;;){const{done:d,value:v}=await rd.read();if(d)break;p.push(v);n+=v.length;done(v.length);}
  const o=new Uint8Array(n);let k=0;for(const v of p){o.set(v,k);k+=v.length;}return o.buffer;
}
async function init(){
  let n=0;const total=31.2e6,add=b=>{n+=b;postMessage({t:'load',p:Math.min(.8,n/total*.8)});};
  const [d,r,c]=await Promise.all([get('models/det.onnx',add),get('models/rec.onnx',add),fetch('models/chars.json').then(x=>x.json())]);
  chars=c;
  const o={executionProviders:['wasm'],graphOptimizationLevel:'all'};
  det=await ort.InferenceSession.create(d,o);postMessage({t:'load',p:.85});
  rec=await ort.InferenceSession.create(r,o);postMessage({t:'load',p:.9});
  tok=await new Promise((s,f)=>kuromoji.builder({dicPath:new URL('dict/',self.location.href).pathname}).build((e,t)=>e?f(e):s(t)));
  postMessage({t:'ready',threads:ort.env.wasm.numThreads});
}
function tensor(px,w,h){const n=w*h,a=new Float32Array(n*3);
  for(let i=0;i<n;i++){a[i]=px[i*4+2]/127.5-1;a[n+i]=px[i*4+1]/127.5-1;a[2*n+i]=px[i*4]/127.5-1;}
  return new ort.Tensor('float32',a,[1,3,h,w]);}
// 文字のかたまりを、傾きつきの長方形として取り出す
function boxes(m,w,h){
  const seen=new Uint8Array(w*h),st=new Int32Array(w*h),out=[];
  for(let s=0;s<w*h;s++){
    if(seen[s]||m[s]<.3)continue;
    let q=0,e=0;st[e++]=s;seen[s]=1;let sx=0,sy=0,sc=0;
    while(q<e){const p=st[q++],x=p%w,y=(p/w)|0;sx+=x;sy+=y;sc+=m[p];
      for(let dy=-1;dy<2;dy++)for(let dx=-1;dx<2;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const k=Y*w+X;if(!seen[k]&&m[k]>=.3){seen[k]=1;st[e++]=k;}}}
    if(e<20||sc/e<.5)continue;
    const cx=sx/e,cy=sy/e;let xx=0,yy=0,xy=0;
    for(let i=0;i<e;i++){const x=st[i]%w-cx,y=((st[i]/w)|0)-cy;xx+=x*x;yy+=y*y;xy+=x*y;}
    let a=.5*Math.atan2(2*xy,xx-yy);if(xx<yy*4||Math.abs(a)>.5)a=0;
    const c=Math.cos(a),n=Math.sin(a);let u0=1e9,u1=-1e9,v0=1e9,v1=-1e9;
    for(let i=0;i<e;i++){const x=st[i]%w-cx,y=((st[i]/w)|0)-cy,u=x*c+y*n,v=y*c-x*n;if(u<u0)u0=u;if(u>u1)u1=u;if(v<v0)v0=v;if(v>v1)v1=v;}
    const W=u1-u0+1,H=v1-v0+1,g=W*H*1.6/(2*(W+H));if(H<4||W<H*.8)continue;
    u0-=g;u1+=g;v0-=g;v1+=g;
    out.push({cx,cy,c,n,u0,u1,v0,v1,y:cy,x:cx+u0,h:v1-v0});
  }
  out.sort((a,b)=>Math.abs(a.y-b.y)<Math.min(a.h,b.h)*.4?a.x-b.x:a.y-b.y);
  return out;
}
function crop(img,b,s){
  const W=(b.u1-b.u0),H=(b.v1-b.v0),w=Math.max(48,Math.min(1600,Math.round(48*W/H))),o=new Uint8ClampedArray(w*48*4),d=img.data,iw=img.width,ih=img.height;
  for(let y=0;y<48;y++)for(let x=0;x<w;x++){
    const u=b.u0+(x+.5)/w*W,v=b.v0+(y+.5)/48*H;
    let X=(b.cx+u*b.c-v*b.n+.5)*s-.5,Y=(b.cy+u*b.n+v*b.c+.5)*s-.5;
    X=Math.max(0,Math.min(iw-1.001,X));Y=Math.max(0,Math.min(ih-1.001,Y));
    const x0=X|0,y0=Y|0,fx=X-x0,fy=Y-y0,p=(y0*iw+x0)*4,k=(y*w+x)*4;
    for(let c=0;c<3;c++)o[k+c]=(d[p+c]*(1-fx)+d[p+4+c]*fx)*(1-fy)+(d[p+iw*4+c]*(1-fx)+d[p+iw*4+4+c]*fx)*fy;
  }
  return[o,w];
}
// 日本語で使う文字だけを候補にして読む
function decode(t){
  const[,T,C]=t.dims,d=t.data;let s='',last=0,sc=0,n=0;
  for(let i=0;i<T;i++){const o=i*C;let bi=0,bc='',bv=d[o];
    for(const[k,c]of chars){const v=d[o+k];if(v>bv){bv=v;bi=k;bc=c;}}
    if(bi&&bi!==last){s+=bc;sc+=bv;n++;}last=bi;}
  return[s,n?sc/n:0];
}
const KATA=/[ァ-ヶー]/,KAN=/[一-龥々]/;
function clean(s){
  s=[...s].map((c,i,a)=>{const k=KATA.test(a[i-1]||'')||KATA.test(a[i+1]||'');return c==='一'&&KATA.test(a[i-1]||'')?'ー':c==='二'&&k?'ニ':c;}).join('');
  for(const[a,b]of FIX)s=s.replace(a,b);
  return s.trim();
}
const hira=s=>s.replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
function yomi(s){return tok.tokenize(s).map(t=>{const f=t.surface_form;return YOMI[f]||(KAN.test(f)&&t.reading&&t.reading!=='*'?hira(t.reading):hira(f));}).join('');}
async function read(full,small){
  const t0=performance.now(),w=small.width,h=small.height;
  const m=Object.values(await det.run({[det.inputNames[0]]:tensor(small.data,w,h)}))[0].data;
  const bs=boxes(m,w,h).slice(0,14),lines=[],t1=performance.now();
  for(const b of bs){
    const[px,cw]=crop(full,b,full.width/w);
    const r=Object.values(await rec.run({[rec.inputNames[0]]:tensor(px,cw,48)}))[0];
    let[s,sc]=decode(r);s=clean(s);
    const jp=(s.match(/[ぁ-んァ-ヶ一-龥]/g)||[]).length;
    if(sc<.6||!jp||jp<s.replace(/[\s…・ー]/g,'').length*.5||(jp===1&&!KAN.test(s)))continue;
    lines.push({s,y:yomi(s),sc});
  }
  postMessage({t:'result',lines,ms:[Math.round(t1-t0),Math.round(performance.now()-t1)]});
}
onmessage=async e=>{try{e.data.t==='init'?await init():await read(e.data.full,e.data.small);}catch(x){postMessage({t:'error',at:e.data.t,m:String(x&&x.message||x)});}};
