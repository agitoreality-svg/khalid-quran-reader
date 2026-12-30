// One family, one link. The link carries the family's key and is opened once on each phone.
// After that every person has a four-digit code. Four digits are easy to guess, so they only work on a phone that holds the link's key.
const Account=(()=>{
 const KEY='alif.account.v1',PAGE='FAMZACCN2222',OPEN='alif.open',KID='alif.kid',ME='alif.me',LENT='alif.lent',TRIES='alif.tries',MINUTES=15
 const rec=x=>x&&typeof x==='object'&&!Array.isArray(x)
 const good=a=>rec(a)&&a.v===1&&/^[0-9A-Z]{8}$/.test(a.code)&&typeof a.parent==='string'&&Array.isArray(a.kids)&&a.kids.every(k=>rec(k)&&typeof k.id==='string'&&typeof k.name==='string'&&['read','quran','both'].includes(k.does))
 let mine
 function get(){
  if(mine===undefined)try{const a=JSON.parse(localStorage.getItem(KEY)||'null');mine=good(a)?a:null}catch{mine=null}
  return mine
 }
 const keep=a=>{localStorage.setItem(KEY,JSON.stringify(a));mine=a}
 const clean=s=>String(s||'').toUpperCase().replace(/[^0-9A-Z]/g,'')
 const show=c=>c.slice(0,4)+'-'+c.slice(4)
 const tidy=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,24)
 const kids=()=>(get()?.kids||[]).filter(k=>!k.gone)
 const child=(name,does,from={})=>({id:from.id||'k'+Vault.random(9).toLowerCase(),name:tidy(name),does,pin:from.pin||'',sync:from.sync||Vault.random(26),t:Date.now()})
 // What the cloud holds is the same on every phone. `own` and `dirty` belong to this phone.
 const shared=a=>({v:1,code:a.code,parent:a.parent,pin:a.pin||'',t:a.t||0,kids:a.kids,made:a.made||[]})
 function merge(a,b){                                  // the newest wins, child by child
  const by=new Map(a.kids.map(k=>[k.id,k]))
  for(const k of b.kids)if(!by.has(k.id)||k.t>by.get(k.id).t)by.set(k.id,k)
  const made=new Map([...(a.made||[]),...(b.made||[])].map(m=>[m.code,m]))
  const [top,old]=(b.t||0)>(a.t||0)?[b,a]:[a,b]
  return {...a,parent:top.parent,pin:top.pin||old.pin||'',t:Math.max(a.t||0,b.t||0),kids:[...by.values()],made:[...made.values()]}
 }
 async function fetchPage(code){
  const k=await Vault.slowKeys(code),row=(await Vault.pages(k.family)).find(x=>x.phone===PAGE)
  if(!row)return {k,n:0,a:null}
  const a=await Vault.page(k.family,k.key,PAGE)
  return {k,n:row.n,a:good(a)&&a.code===code?a:null}
 }
 async function send(a){
  const {k,n,a:there}=await fetchPage(a.code),all=there?merge(a,there):a
  if(!there||JSON.stringify(shared(all))!==JSON.stringify(shared(there)))await Vault.put(k.family,k.key,PAGE,n+1,shared(all))
  return all
 }
 let busy=null
 // Brings this phone's copy and the cloud's copy together. True when something here changed.
 function refresh(){
  if(!get()||!Vault.project())return Promise.resolve(false)
  return busy||=(async()=>{
   const code=get().code,before=JSON.stringify(shared(get()))
   try{
    const all=await send(get())
    if(get()?.code!==code)return false
    keep({...merge(get(),all),own:get().own,dirty:false})
    return JSON.stringify(shared(get()))!==before
   }catch{return false}finally{busy=null}
  })()
 }
 function change(f){const a=get();f(a);keep({...a,dirty:true});return refresh()}
 const fresh=(parent,list,pin,code)=>({v:1,code:code||Vault.random(8),parent:tidy(parent),pin,t:Date.now(),kids:list,made:[]})
 // ---- the family link
 const link=(a=get())=>new URL('index.html#f='+a.code,location.href).href
 /** Reads what a link, or whatever was pasted, says: {code} opens a family, {code,make} also makes it when it is new. */
 function parse(text){
  const t=String(text||'').trim(),made=t.match(/#new=([\w-]+)/)
  if(made)try{
   const x=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(made[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))))
   if(/^[0-9A-Z]{8}$/.test(x.c)&&pinOk(x.p[1])&&x.k.every(k=>tidy(k[0])&&['read','quran','both'].includes(k[1])&&pinOk(k[2])))return {code:x.c,make:x}
  }catch{}
  const code=clean(t.includes('#f=')?t.split('#f=')[1].slice(0,9):t)
  return code.length===8?{code}:null
 }
 /** Opens a family on this phone. Children who already have progress here keep it, joined by name. */
 async function join(text,known=[]){
  const x=parse(text)
  if(!x)return 'That isn’t a family link. Copy the whole link and try again.'
  if(get()?.code===x.code&&get().pin)return ''
  try{
   let {a}=await fetchPage(x.code)
   if(!a&&!x.make)return 'This family isn’t ready yet. The parent opens their link first.'
   if(!a){
    const had=k=>[...(get()?.kids||[]).filter(q=>!q.gone),...known].find(q=>q.name.trim().toLowerCase()===k[0].trim().toLowerCase())||{}
    a=await send(fresh(x.make.p[0],x.make.k.map(k=>child(k[0],k[1],{...had(k),pin:k[2]})),x.make.p[1],x.code))
   }
   keep({...a,dirty:false});say('');return ''
  }catch{return 'Could not reach the cloud. Check your internet and try again.'}
 }
 // An iPhone keeps a Home Screen app apart from Safari. Leaving the link in the address lets the new icon carry the family with it.
 function carry(){
  if(!get()||!('standalone' in navigator)||navigator.standalone)return
  document.querySelector('[rel="manifest"]')?.remove()
  if(!location.hash)history.replaceState(null,'',location.pathname+location.search+'#f='+get().code)
 }
 // ---- the codes
 const pinOk=p=>/^\d{4}$/.test(p)
 const say=id=>{try{id?localStorage.setItem(ME,id):localStorage.removeItem(ME)}catch{}}
 /** Whose phone this is: 'parent', a child, or nobody yet. */
 function me(){
  const a=get();if(!a)return null
  let id='';try{id=localStorage.getItem(ME)||''}catch{}
  return id==='parent'||!id&&a.own?'parent':kids().find(k=>k.id===id)||null
 }
 const wait=()=>{try{const x=JSON.parse(localStorage.getItem(TRIES)||'null');return x&&x.n>=5?Math.max(0,Math.ceil((x.at+30000-Date.now())/1000)):0}catch{return 0}}
 /** Who a code belongs to: 'parent', a child, or null. Five wrong ones make the next try wait half a minute. */
 function whose(pin){
  const a=get();if(!a||wait())return null
  const hit=pin===a.pin?'parent':kids().find(k=>k.pin===pin)||null
  try{if(hit)localStorage.removeItem(TRIES);else{const n=JSON.parse(localStorage.getItem(TRIES)||'null')?.n||0;localStorage.setItem(TRIES,JSON.stringify({n:n>=5?1:n+1,at:Date.now()}))}}catch{}
  return hit
 }
 // One phone for the whole family: the parent hands it over, and it is the child's until the parent's code is typed.
 const lent=()=>{try{return sessionStorage.getItem(LENT)==='1'}catch{return false}}
 const lend=()=>{try{sessionStorage.setItem(LENT,'1');sessionStorage.removeItem(OPEN)}catch{}}
 /** A child's phone stays the child's: the parent's code opens the parent's page there for a while only. A parent's phone stays the parent's too. */
 function enter(x){
  if(x!=='parent'&&me()==='parent')return lend()
  if(x!=='parent')say(x.id)
  else{if(!me())say('parent');try{sessionStorage.removeItem(LENT)}catch{}}
  try{x==='parent'?sessionStorage.setItem(OPEN,Date.now()+MINUTES*6e4):sessionStorage.removeItem(OPEN)}catch{}
 }
 const unlocked=()=>{if(!get()||lent())return false;try{return me()==='parent'||+sessionStorage.getItem(OPEN)>Date.now()}catch{return me()==='parent'}}
 const shutPages=()=>{try{sessionStorage.removeItem(OPEN)}catch{}}
 const parent=()=>get()?.parent||'Baba'
 // The app is written for Baba. In another family it says that parent's name.
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const voice=s=>parent()==='Baba'?s:s.replace(/\bBaba\b/g,()=>esc(parent()))
 const chosen=()=>{try{return kids().find(k=>k.id===sessionStorage.getItem(KID))||null}catch{return null}}
 const choose=id=>{try{id?sessionStorage.setItem(KID,id):sessionStorage.removeItem(KID)}catch{}}
 return {get,kids,show,tidy,child,fresh,keep,send,refresh,change,link,parse,join,carry,pinOk,me,say,wait,whose,enter,lend,lent,unlocked,shutPages,parent,voice,esc,chosen,choose,
  leave(){localStorage.removeItem(KEY);localStorage.removeItem(ME);mine=null;try{sessionStorage.removeItem(OPEN);sessionStorage.removeItem(LENT);sessionStorage.removeItem(KID)}catch{}}}
})()
