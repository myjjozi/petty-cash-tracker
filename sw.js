/* Offline shell cache. CDN OCR libraries are cached when first used. */
const V="pct-v2",SHELL=["./","index.html","css/app.css","js/util.js","js/store.js","js/scan.js","js/config.js","js/cloud.js","js/cloudui.js","js/ui.js","js/employee.js","js/office1.js","js/office2.js","js/main.js","manifest.webmanifest"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET") return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok&&(e.request.url.startsWith(self.location.origin)||e.request.url.includes("cdn.jsdelivr.net"))){const cp=r.clone();caches.open(V).then(c=>c.put(e.request,cp));}return r;}).catch(()=>caches.match(e.request)));
});
