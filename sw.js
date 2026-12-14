const CACHE='app-v2', LOCAL=['./','index.html','style.css','app.js','ai-worker.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(LOCAL)).then(()=>skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
async function handle(req){
  const url=new URL(req.url), cache=await caches.open(CACHE);
  if(url.origin===location.origin){ // 自分のファイルは新しいものを優先
    try{const r=await fetch(req);if(r.ok)cache.put(req,r.clone());return r}
    catch{return await cache.match(req)||Response.error()}
  }
  if(url.hostname==='cdn.jsdelivr.net'){ // ライブラリは保存分を優先
    const hit=await cache.match(req); if(hit)return hit;
    const r=await fetch(req); if(r.ok)cache.put(req,r.clone()); return r;
  }
  // モデルは Transformers.js が保存する。オフラインで無い任意ファイルは404扱い
  try{return await fetch(req)}catch{return new Response('',{status:404})}
}
self.addEventListener('fetch',e=>{if(e.request.method==='GET')e.respondWith(handle(e.request))});
