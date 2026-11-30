const CACHE='english-trainer-global-v4-20261130-mobile-audio-451';
const ASSETS=["./", "index.html", "style.css", "app.js", "course.js", "manifest.json", "icon-192.png", "icon-512.png", "Alphabet.mp3", "Days.mp3", "L01-en.mp3", "L01-target.mp3", "L02-en.mp3", "L02-target.mp3", "L03-en.mp3", "L03-natural.mp3", "L03-target.mp3", "L04-en.mp3", "L04-target.mp3", "L05-en.mp3", "L05-target.mp3", "L06-en.mp3", "L06-target.mp3", "L07-en.mp3", "L07-natural.mp3", "L07-target.mp3", "L08-en.mp3", "L08-target.mp3", "L09-en.mp3", "L09-target.mp3", "L10-en.mp3", "L10-target.mp3", "L11-en.mp3", "L11-target.mp3", "L12-en.mp3", "L12-target.mp3", "L13-en.mp3", "L13-target.mp3", "L14-en.mp3", "L14-target.mp3", "L15-en.mp3", "L15-target.mp3", "L16-en.mp3", "L16-target.mp3", "L17-en.mp3", "L17-target.mp3", "L18-en.mp3", "L18-natural.mp3", "L18-target.mp3", "L19-en.mp3", "L19-target.mp3", "L20-en.mp3", "L20-target.mp3", "L21-en.mp3", "L21-target.mp3", "L22-en.mp3", "L22-target.mp3", "L23-en.mp3", "L23-natural.mp3", "L23-target.mp3", "L24-en.mp3", "L24-target.mp3", "L25-en.mp3", "L25-target.mp3", "L26-en.mp3", "L26-target.mp3", "L27-en.mp3", "L27-natural.mp3", "L27-target.mp3", "L28-en.mp3", "L28-target.mp3", "L29-en.mp3", "L29-target.mp3", "L30-en.mp3", "L30-natural.mp3", "L30-target.mp3", "L31-en.mp3", "L31-target.mp3", "L32-en.mp3", "L32-target.mp3", "L33-en.mp3", "L33-target.mp3", "L34-en.mp3", "L34-natural.mp3", "L34-target.mp3", "L35-en.mp3", "L35-natural.mp3", "L35-target.mp3", "L36-en.mp3", "L36-natural.mp3", "L36-target.mp3", "L37-en.mp3", "L37-natural.mp3", "L37-target.mp3", "L38-en.mp3", "L38-natural.mp3", "L38-target.mp3", "L39-en.mp3", "L39-natural.mp3", "L39-target.mp3", "L40-en.mp3", "L40-target.mp3", "L41-en.mp3", "L41-target.mp3", "L42-en.mp3", "L42-target.mp3", "L43-en.mp3", "L43-target.mp3", "L44-en.mp3", "L44-target.mp3", "L45-en.mp3", "L45-natural.mp3", "L45-target.mp3", "L46-en.mp3", "L46-natural.mp3", "L46-target.mp3", "L47-en.mp3", "L47-target.mp3", "L48-en.mp3", "L48-natural.mp3", "L48-target.mp3", "L49-en.mp3", "L49-target.mp3", "L50-en.mp3", "L50-target.mp3", "L51-en.mp3", "L51-target.mp3", "L52-en.mp3", "L52-target.mp3", "L53-en.mp3", "L53-target.mp3", "L54-en.mp3", "L54-target.mp3", "L55-en.mp3", "L55-target.mp3", "L56-en.mp3", "L56-target.mp3", "L57-en.mp3", "L57-target.mp3", "L58-en.mp3", "L58-target.mp3", "L59-en.mp3", "L59-target.mp3", "L60-en.mp3", "L60-target.mp3", "L61-en.mp3", "L61-natural.mp3", "L61-target.mp3", "L62-en.mp3", "L62-target.mp3", "L63-en.mp3", "L63-target.mp3", "L64-en.mp3", "L64-natural.mp3", "L64-target.mp3", "L65-en.mp3", "L65-natural.mp3", "L65-target.mp3", "M1-listen.mp3", "M1.mp3", "M2-listen.mp3", "M2.mp3", "M3-listen.mp3", "M3.mp3", "M4-listen.mp3", "M4.mp3", "M5-listen.mp3", "M5.mp3", "M6-listen.mp3", "M6.mp3", "M7-listen.mp3", "M7.mp3", "Months.mp3", "Numbers.mp3", "Pairs.mp3", "Sounds.mp3", "Tens.mp3"];
const CORE=[...ASSETS.slice(0,8),'language.js','lexicon.js'], MEDIA=ASSETS.slice(8);
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll([...CORE,'app.js?v=4.5.1','course.js?v=4.5.1','style.css?v=4.5.1','language.js?v=4.5.1','lexicon.js?v=4.5.1'].map(a=>new Request(new URL(a,self.registration.scope),{cache:'reload'})));
  const old=(await caches.keys()).filter(k=>k.startsWith('english-trainer')&&k!==CACHE);
  const previous=await Promise.all(old.map(k=>caches.open(k)));
  for(let i=0;i<MEDIA.length;i+=12){
    await Promise.allSettled(MEDIA.slice(i,i+12).map(async a=>{
      const url=new URL(a,self.registration.scope).href;
      for(const cache of previous){const found=await cache.match(url);if(found&&found.ok){await c.put(url,found);return}}
      await c.add(url);
    }));
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const ks=await caches.keys();
  await Promise.all(ks.filter(k=>k.startsWith('english-trainer')&&k!==CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
function inScope(url){return url.origin===self.location.origin&&url.href.startsWith(self.registration.scope)}
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||!inScope(url))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    const relative=url.pathname.slice(new URL(self.registration.scope).pathname.length);
    const core=req.mode==='navigate'||CORE.includes(relative);
    if(core){
      const key=req.mode==='navigate'?new URL('index.html',self.registration.scope).href:(['app.js','course.js','style.css','language.js','lexicon.js'].includes(relative)&&url.search?url.href:new URL(relative,self.registration.scope).href);
      try{
        const response=await fetch(req,{cache:'no-cache'});
        if(response.ok){try{await c.put(key,response.clone())}catch{}return response}
        return (await c.match(key))||response;
      }catch(err){const fallback=await c.match(key);if(fallback)return fallback;throw err}
    }
    const media=url.pathname.endsWith('.mp3');
    if(media&&url.searchParams.has('retry')){
      try{const fresh=await fetch(req,{cache:'no-store'});if(fresh.ok)return fresh}catch{}
    }
    const r=await c.match(req,{ignoreSearch:media});
    if(r){
      const range=req.headers.get('range');
      if(range&&url.pathname.endsWith('.mp3')){
        const b=await r.arrayBuffer(),m=/^bytes=(\d+)-(\d*)$/.exec(range);
        if(m){const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),b.byteLength-1):b.byteLength-1;
          if(start>=b.byteLength||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+b.byteLength}});
          return new Response(b.slice(start,end+1),{status:206,headers:{'Content-Type':'audio/mpeg','Content-Length':String(end-start+1),'Content-Range':`bytes ${start}-${end}/${b.byteLength}`,'Accept-Ranges':'bytes'}})
        }
      }
      return r;
    }
    return fetch(req,media?{cache:'no-cache'}:undefined);
  })());
});
