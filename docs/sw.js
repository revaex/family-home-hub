'use strict';
const VERSION='v9';
const PREFIX='houseboard-shell-';
const CACHE=PREFIX+VERSION+':'+self.registration.scope;
const ASSETS=['./','index.html','style.css?v=9','config.js','core.js?v=6','microphone.js?v=6','hands-free.js?v=8','collections.js?v=9','app.js?v=9','manifest.webmanifest','icon.png'];
const paths=new Set(ASSETS.map(path=>new URL(path,self.registration.scope).pathname));

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(path=>new URL(path,self.registration.scope).href))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key.endsWith(':'+self.registration.scope)&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  // Cache only the public app shell. Never cache API responses or authenticated requests.
  if(request.method!=='GET'||url.origin!==self.location.origin||!paths.has(url.pathname)||request.headers.has('Authorization'))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(request);
      if(response.ok){try{await cache.put(request,response.clone())}catch{/* Storage pressure must not hide a valid online response. */}}
      if(response.status>=500){const cached=await cache.match(request,{ignoreSearch:true});if(cached)return cached}
      return response;
    }catch{
      const cached=await cache.match(request,{ignoreSearch:true});
      return cached||new Response('Houseboard is not cached yet. Reconnect and open it once online.',{status:503,headers:{'Content-Type':'text/plain'}});
    }
  })());
});
