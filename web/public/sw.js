'use strict';
// Only a generic fallback is cached. Never cache a live game, player data,
// API responses, or old JavaScript/CSS: online gameplay stays network-first.
const CACHE='cartaralho-offline-v1';
const OFFLINE='/offline.html';
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.add(new Request(OFFLINE,{cache:'reload'}))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('cartaralho-offline-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||request.mode!=='navigate'||new URL(request.url).origin!==self.location.origin||new URL(request.url).pathname.startsWith('/api/'))return;
  event.respondWith(fetch(request,{cache:'no-store'}).catch(async()=>{
    const cache=await caches.open(CACHE);
    return await cache.match(OFFLINE)||new Response('Sem conexão. Tente novamente.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }));
});
