// Keeps the app current. It looks for a new version when it opens and when it comes back to the front, says so while it
// downloads, and refreshes by itself as soon as no lesson is open.
const Update=(()=>{
 const VERSION=15
 let ready=false,last=0,bar
 const idle=()=>{
  if(window.Memorize)return Memorize.screen!=='lesson'
  if(typeof Door==='object'&&Door.shown)return !Door.typing
  try{return !session&&!modal&&!Reading.busy&&screen==='map'}catch{return false}
 }
 function say(text,act){
  bar?.remove();bar=null
  if(!text)return
  bar=document.createElement('div');bar.setAttribute('role','status')
  bar.style.cssText='position:fixed;z-index:1000009;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));max-width:440px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;min-height:44px;border-radius:16px;background:#14231b;color:#fff;font:600 16px/1.3 ui-rounded,-apple-system,system-ui,sans-serif'
  bar.textContent=text
  if(act){const b=document.createElement('button');b.type='button';b.textContent='Update';b.style.cssText='font:inherit;min-height:44px;padding:6px 16px;border:0;border-radius:12px;background:#f6d57a;color:#2b2000';b.onclick=()=>location.reload();bar.append(b)}
  document.body.append(bar)
 }
 const turn=()=>{if(!ready)return;if(idle())location.reload();else if(!bar?.querySelector('button'))say('A new version is ready.',true)}
 function watch(reg){
  const w=reg.installing
  if(!w||!navigator.serviceWorker.controller)return          // the first visit is not an update
  say('Getting the latest version. Keep this open…')
  w.addEventListener('statechange',()=>{
   if(w.state==='redundant')say('The update stopped. It will try again next time.')
   if(['redundant','activated'].includes(w.state))setTimeout(()=>{if(!ready)say()},5000)
  })
 }
 async function look(){
  if(Date.now()-last<20000)return
  last=Date.now()
  try{await (await navigator.serviceWorker.getRegistration())?.update()}catch{}
 }
 if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)){
  navigator.serviceWorker.addEventListener('message',e=>{if(e.data!=='alif-new-version')return;e.ports[0]?.postMessage('ok');ready=true;turn()})
  setInterval(turn,4000)
  window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js').then(reg=>{last=Date.now();watch(reg);reg.addEventListener('updatefound',()=>watch(reg))}).catch(()=>{}))
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)look()})
 }
 return {VERSION,async check(){last=0;await look();const r=await navigator.serviceWorker?.getRegistration().catch(()=>null);return !!(r?.installing||r?.waiting)}}
})()
