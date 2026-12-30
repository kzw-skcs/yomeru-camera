// 本体を変えたら APP の番号を上げる。モデルや辞書を変えたら DATA の番号を上げる。
const APP='yomeru-app-v1',DATA='yomeru-data-v1';
const FILES=['./','index.html','worker.js','manifest.json','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(APP).then(c=>c.addAll(FILES)));self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('yomeru-')&&x!==APP&&x!==DATA).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const big=/\/(models|lib|dict)\//.test(u.pathname),name=big?DATA:APP;
  const net=()=>fetch(e.request).then(r=>{if(r.status===200){const c=r.clone();e.waitUntil(caches.open(name).then(x=>x.put(e.request,c)));}return r;});
  e.respondWith(big?caches.match(e.request).then(c=>c||net()):net().catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
