const CACHE='english-trainer-global-v4-20261130-stability-4110';
const ASSETS=["./", "index.html", "style.css", "app.js", "course.js", "manifest.json", "icon-192.png", "icon-512.png", "Alphabet.mp3", "Days.mp3", "L01-en.mp3", "L01-target.mp3", "L02-en.mp3", "L02-target.mp3", "L03-en.mp3", "L03-natural.mp3", "L03-target.mp3", "L04-en.mp3", "L04-target.mp3", "L05-en.mp3", "L05-target.mp3", "L06-en.mp3", "L06-target.mp3", "L07-en.mp3", "L07-natural.mp3", "L07-target.mp3", "L08-en.mp3", "L08-target.mp3", "L09-en.mp3", "L09-target.mp3", "L10-en.mp3", "L10-target.mp3", "L11-en.mp3", "L11-target.mp3", "L12-en.mp3", "L12-target.mp3", "L13-en.mp3", "L13-target.mp3", "L14-en.mp3", "L14-target.mp3", "L15-en.mp3", "L15-target.mp3", "L16-en.mp3", "L16-target.mp3", "L17-en.mp3", "L17-target.mp3", "L18-en.mp3", "L18-natural.mp3", "L18-target.mp3", "L19-en.mp3", "L19-target.mp3", "L20-en.mp3", "L20-target.mp3", "L21-en.mp3", "L21-target.mp3", "L22-en.mp3", "L22-target.mp3", "L23-en.mp3", "L23-natural.mp3", "L23-target.mp3", "L24-en.mp3", "L24-target.mp3", "L25-en.mp3", "L25-target.mp3", "L26-en.mp3", "L26-target.mp3", "L27-en.mp3", "L27-natural.mp3", "L27-target.mp3", "L28-en.mp3", "L28-target.mp3", "L29-en.mp3", "L29-target.mp3", "L30-en.mp3", "L30-natural.mp3", "L30-target.mp3", "L31-en.mp3", "L31-target.mp3", "L32-en.mp3", "L32-target.mp3", "L33-en.mp3", "L33-target.mp3", "L34-en.mp3", "L34-natural.mp3", "L34-target.mp3", "L35-en.mp3", "L35-natural.mp3", "L35-target.mp3", "L36-en.mp3", "L36-natural.mp3", "L36-target.mp3", "L37-en.mp3", "L37-natural.mp3", "L37-target.mp3", "L38-en.mp3", "L38-natural.mp3", "L38-target.mp3", "L39-en.mp3", "L39-natural.mp3", "L39-target.mp3", "L40-en.mp3", "L40-target.mp3", "L41-en.mp3", "L41-target.mp3", "L42-en.mp3", "L42-target.mp3", "L43-en.mp3", "L43-target.mp3", "L44-en.mp3", "L44-target.mp3", "L45-en.mp3", "L45-natural.mp3", "L45-target.mp3", "L46-en.mp3", "L46-natural.mp3", "L46-target.mp3", "L47-en.mp3", "L47-target.mp3", "L48-en.mp3", "L48-natural.mp3", "L48-target.mp3", "L49-en.mp3", "L49-target.mp3", "L50-en.mp3", "L50-target.mp3", "L51-en.mp3", "L51-target.mp3", "L52-en.mp3", "L52-target.mp3", "L53-en.mp3", "L53-target.mp3", "L54-en.mp3", "L54-target.mp3", "L55-en.mp3", "L55-target.mp3", "L56-en.mp3", "L56-target.mp3", "L57-en.mp3", "L57-target.mp3", "L58-en.mp3", "L58-target.mp3", "L59-en.mp3", "L59-target.mp3", "L60-en.mp3", "L60-target.mp3", "L61-en.mp3", "L61-natural.mp3", "L61-target.mp3", "L62-en.mp3", "L62-target.mp3", "L63-en.mp3", "L63-target.mp3", "L64-en.mp3", "L64-natural.mp3", "L64-target.mp3", "L65-en.mp3", "L65-natural.mp3", "L65-target.mp3", "M1-listen.mp3", "M1.mp3", "M2-listen.mp3", "M2.mp3", "M3-listen.mp3", "M3.mp3", "M4-listen.mp3", "M4.mp3", "M5-listen.mp3", "M5.mp3", "M6-listen.mp3", "M6.mp3", "M7-listen.mp3", "M7.mp3", "Months.mp3", "Numbers.mp3", "Pairs.mp3", "Sounds.mp3", "Tens.mp3"];
const VERSION='4.11.0';
const SCOPE=self.registration.scope, absolute=a=>new URL(a,SCOPE).href;
const SCRIPTS=['app.js','course.js','lexicon.js','language.js','style.css'];
const CORE=['index.html','manifest.json','icon-192.png','icon-512.png',...SCRIPTS.map(p=>p+'?v='+VERSION)];
const MEDIA=ASSETS.slice(8);
const mediaURLs=new Set(MEDIA.map(absolute));
const cacheFamily=k=>k.startsWith('english-trainer-global-');
let mediaJob=null;
async function copyOrDownloadMedia(c,previous=[]){
  if(mediaJob)return mediaJob;
  mediaJob=(async()=>{
    for(let i=0;i<MEDIA.length;i+=8){
      await Promise.allSettled(MEDIA.slice(i,i+8).map(async a=>{
        const url=absolute(a);
        if(await c.match(url))return;
        for(const p of previous){const found=await p.match(url);if(found?.status===200){await c.put(url,found);return}}
        const response=await fetch(new Request(url,{cache:'reload'}));
        if(response.status===200&&!response.headers.get('Content-Type')?.includes('text/html'))await c.put(url,response);
      }));
    }
  })();
  try{await mediaJob}finally{mediaJob=null}
}
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  const assets=await Promise.all(CORE.map(async a=>{
    const req=new Request(absolute(a),{cache:'reload'}),r=await fetch(req);
    if(!r.ok)throw Error('Essential asset unavailable: '+a);
    if(a==='index.html'){const html=await r.clone().text();if(!SCRIPTS.every(p=>html.includes(p+'?v='+VERSION)))throw Error('Release not ready')}
    if(a.startsWith('app.js?')&&!(await r.clone().text()).includes('V'+VERSION+' ·'))throw Error('Application version mismatch');
    if(SCRIPTS.some(p=>a.startsWith(p+'?'))&&r.headers.get('Content-Type')?.includes('text/html'))throw Error('Invalid script or stylesheet');
    return [req,r]
  }));
  for(const [req,r] of assets)await c.put(req,r);
  const old=(await caches.keys()).filter(k=>cacheFamily(k)&&k!==CACHE);
  const previous=await Promise.all(old.map(k=>caches.open(k)));
  await copyOrDownloadMedia(c,previous);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const previous=(await caches.keys()).filter(k=>cacheFamily(k)&&k!==CACHE);
  // Retain the immediately preceding release so open tabs can finish without mixing scripts.
  await Promise.all(previous.slice(0,-1).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
async function cacheStatus(c){
  const found=new Set((await c.keys()).map(r=>r.url));
  return {version:VERSION,core:CORE.filter(a=>found.has(absolute(a))).length,coreTotal:CORE.length,media:MEDIA.filter(a=>found.has(absolute(a))).length,mediaTotal:MEDIA.length}
}
self.addEventListener('message',e=>{
  if(!['OFFLINE_STATUS','REPAIR_OFFLINE'].includes(e.data?.type)||!e.ports?.[0])return;
  e.waitUntil((async()=>{const c=await caches.open(CACHE);if(e.data.type==='REPAIR_OFFLINE')await copyOrDownloadMedia(c);e.ports[0].postMessage(await cacheStatus(c))})());
});
function inScope(url){return url.origin===self.location.origin&&url.href.startsWith(SCOPE)}
async function rangeResponse(r,range){
 if(!range)return r;
 const m=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!m||(!m[1]&&!m[2]))return null;
 const b=await r.arrayBuffer(),size=b.byteLength;
 let start,end;
 if(!m[1]){const suffix=Number(m[2]);start=Math.max(0,size-suffix);end=size-1}
 else{start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 return new Response(b.slice(start,end+1),{status:206,headers:{'Content-Type':'audio/mpeg','Content-Length':String(end-start+1),'Content-Range':'bytes '+start+'-'+end+'/'+size,'Accept-Ranges':'bytes'}})
}
async function cachedReleaseAsset(c,key){
 const current=await c.match(key);if(current)return current;
 for(const name of (await caches.keys()).filter(k=>cacheFamily(k)&&k!==CACHE).reverse()){const prior=await (await caches.open(name)).match(key);if(prior)return prior}
 return null
}
self.addEventListener('fetch',e=>{
 const req=e.request,url=new URL(req.url);if(req.method!=='GET'||!inScope(url))return;
 const relative=url.pathname.slice(new URL(SCOPE).pathname.length);
 e.respondWith((async()=>{
   const c=await caches.open(CACHE);
   // Always serve the coherent installed shell. The browser's worker update check installs the next release.
   if(req.mode==='navigate'&&(relative===''||relative==='index.html'))return (await c.match(absolute('index.html')))||fetch(req);
   if(SCRIPTS.includes(relative)){
     const key=url.search?url.href:absolute(relative+'?v='+VERSION);
     const saved=await cachedReleaseAsset(c,key);if(saved)return saved;
     // An older request without a matching version must not be silently replaced by new code.
     if(url.searchParams.has('v')&&url.searchParams.get('v')!==VERSION)return new Response('Reabra o aplicativo para atualizar.',{status:409,headers:{'Content-Type':'text/plain;charset=utf-8'}});
     return fetch(req,{cache:'no-cache'})
   }
   if(mediaURLs.has(absolute(relative))){
     const key=absolute(relative),range=req.headers.get('range');let r=await c.match(key);
     if(url.searchParams.has('retry')){try{const fresh=await fetch(new Request(key,{cache:'reload'}));if(fresh.status===200&&!fresh.headers.get('Content-Type')?.includes('text/html')){try{await c.put(key,fresh.clone())}catch{}r=fresh}}catch{}}
     if(!r){try{const full=await fetch(new Request(key,{cache:'no-cache'}));if(full.status===200&&!full.headers.get('Content-Type')?.includes('text/html')){try{await c.put(key,full.clone())}catch{}r=full}else return full}catch(err){return new Response('Audio unavailable offline',{status:503})}}
     if(range){const part=await rangeResponse(r.clone(),range);if(part)return part;return fetch(req)}
     return r
   }
   const found=await c.match(req);if(found)return found;
   return fetch(req)
 })())
});
