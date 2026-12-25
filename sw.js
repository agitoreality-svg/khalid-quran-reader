// Install the app and its teaching audio together. Refresh on the next navigation. No profiles or marks in this cache.
// The listening model for Memorizing (memorize/v6) is not here: it is large, and ear-worker.js keeps its own copy once she asks for it.
const CACHE = 'alif-to-ayah-reading-13'
const SHELL = ['./index.html','./read.html','./manifest.webmanifest','./reading.webmanifest',
  './lesson-audio-1.js','./lesson-audio-2.js','./lesson-audio-3.js',
  './memorize.html','./memorize/app.js','./memorize/lesson.js','./memorize/store.js','./memorize/share.js','./memorize/ear.js','./memorize/ear-worker.js','./memorize/style.css','./memorize/amiri-quran.woff2','./memorize/quran.json',
  './level.js','./cloud.js','./vault.js','./account.js','./door.js','./handoff.js','./sync.js','./progress.js','./practice.js','./reading.js','./reading.css','./icons/icon-192.png','./icons/icon-512.png']
const urls = new Set(SHELL.map(path=>new URL(path,self.registration.scope).href))
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE)
  await cache.addAll([...urls].map(url=>new Request(url,{cache:'reload'})))
  await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith('alif-to-ayah-')&&name!==CACHE)await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const uri=new URL(event.request.url)
  uri.search='';uri.hash=''
  if(uri.href===self.registration.scope)uri.pathname+='index.html'
  if(!urls.has(uri.href))return
  event.respondWith(caches.open(CACHE).then(async cache=>await cache.match(uri.href)||fetch(event.request)))
})
