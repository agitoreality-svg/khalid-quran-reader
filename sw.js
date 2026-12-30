// Install the app and its teaching audio together. Refresh on the next navigation. No profiles or marks in this cache.
// The listening model for Memorizing (memorize/v6) is not here: it is large, and ear-worker.js keeps its own copy once she asks for it.
const CACHE = 'alif-to-ayah-reading-21'
const SHELL = ['./index.html','./read.html','./manifest.webmanifest','./reading.webmanifest',
  './lesson-audio-1.js','./lesson-audio-2.js','./lesson-audio-3.js',
  './memorize.html','./memorize/app.js','./memorize/lesson.js','./memorize/store.js','./memorize/share.js','./memorize/review.js','./memorize/ear.js','./memorize/ear-worker.js','./memorize/style.css','./memorize/amiri-quran.woff2','./memorize/quran.json',
  './level.js','./cloud.js','./update.js','./vault.js','./account.js','./door.js','./admin.html','./admin.js','./privacy.html','./handoff.js','./sync.js','./progress.js','./practice.js','./coach.js','./reading.js','./reading.css','./icons/icon-192.png','./icons/icon-512.png']
// The large files, by fingerprint. One that has not changed is taken from the copy already on the phone, so an update is small and quick.
const SAME = {
  './lesson-audio-1.js':'1ed2d277873db531966f6d5506db9a171f13b42b6964b6f88c17275c5fb86b4e',
  './lesson-audio-2.js':'744573745bc1da1066601331ea16bec4ce6ff70e114b0e003099bdf994749466',
  './lesson-audio-3.js':'589ce21d16690a27e573cfab6ddd0a8a3b63e3eba5ea654f7a1e2b4c33065f97',
  './memorize/quran.json':'d1a93472e41b8ada3af6d86bb901a40ea0650f09cc70a1c7cd52326aa0ebb765'
}
const urls = new Set(SHELL.map(path=>new URL(path,self.registration.scope).href))
async function kept(path,url){
  if(!SAME[path])return null
  for(const name of await caches.keys())if(name.startsWith('alif-to-ayah-')&&name!==CACHE){
    const had=await (await caches.open(name)).match(url)
    if(!had)continue
    const sum=await crypto.subtle.digest('SHA-256',await had.clone().arrayBuffer())
    if(Array.from(new Uint8Array(sum),x=>x.toString(16).padStart(2,'0')).join('')===SAME[path])return had
  }
  return null
}
async function get(url,tries=3){
  try{const res=await fetch(new Request(url,{cache:'reload'}));if(!res.ok)throw new Error(url+' '+res.status);return res}
  catch(e){if(tries<2)throw e;await new Promise(r=>setTimeout(r,1500));return get(url,tries-1)}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE)
  await Promise.all(SHELL.map(async path=>{const url=new URL(path,self.registration.scope).href;await cache.put(url,await kept(path,url)||await get(url))}))
  await self.skipWaiting()
})()))
// An open page is told that a new version is in place. It refreshes when no lesson is open. A page too old to answer is refreshed here.
const told=client=>new Promise(done=>{
  const line=new MessageChannel(),t=setTimeout(()=>done(false),1200)
  line.port1.onmessage=()=>{clearTimeout(t);done(true)}
  client.postMessage('alif-new-version',[line.port2])
})
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const older=(await caches.keys()).filter(name=>name.startsWith('alif-to-ayah-')&&name!==CACHE)
  await Promise.all(older.map(name=>caches.delete(name)))
  await self.clients.claim()
  if(older.length)(async()=>{for(const c of await self.clients.matchAll({type:'window'}))if(!await told(c))await c.navigate(c.url).catch(()=>{})})()
})()))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const uri=new URL(event.request.url)
  uri.search='';uri.hash=''
  if(uri.href===self.registration.scope)uri.pathname+='index.html'
  if(!urls.has(uri.href))return
  event.respondWith(caches.open(CACHE).then(async cache=>await cache.match(uri.href)||fetch(event.request)))
})
