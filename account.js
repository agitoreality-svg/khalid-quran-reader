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
 const slows={},slow=code=>slows[code]||=Vault.slowKeys(code)
 async function fetchPage(code){
  const k=await slow(code),row=(await Vault.pages(k.family)).find(x=>x.phone===PAGE)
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
    if(get().wait)return false
    const s=await admit(code,3e5)
    if(['pause','gone'].includes(s))return false
    if(s==='none')late()
    const all=await send(get())
    if(get()?.code!==code)return false
    keep({...merge(get(),all),own:get().own,dirty:false})
    return JSON.stringify(shared(get()))!==before
   }catch{return false}finally{busy=null}
  })()
 }
 function change(f){const a=get();f(a);keep({...a,dirty:true});return refresh()}
 const fresh=(parent,list,pin,code)=>({v:1,code:code||Vault.random(8),parent:tidy(parent),pin,t:Date.now(),kids:list,made:[]})
 // ---- approval. Once the database asks who is there, a family must have been let in by the owner.
 const STAND='alif.stand',ERR='alif.err',SHELVES='alif.shelves'
 const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')??d}catch{return d}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
 let current=null                                      // {code,id,s,at}: the family this phone is speaking for
 addEventListener('error',e=>{if(e.message)save(ERR,{v:Update.VERSION,t:(e.message+' '+(e.filename||'').split('/').pop()+':'+(e.lineno||0)).slice(0,280)})})
 addEventListener('unhandledrejection',e=>save(ERR,{v:Update.VERSION,t:String(e.reason?.message||e.reason).slice(0,280)}))
 const kind=()=>(/iPhone/.test(navigator.userAgent)?'iPhone':/iPad|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1?'iPad':/Android/.test(navigator.userAgent)?'Android':'Computer')+(navigator.standalone||matchMedia('(display-mode: standalone)').matches?', app':'')
 /** Where a family stands: 'ok', 'pause', 'gone', 'none' (not let in yet), or 'old' while the database does not ask. Signs this phone in to it. */
 async function admit(code=get()?.code,fresh=0){
  if(!code||!await Vault.guarded())return 'old'
  if(current?.code===code&&Date.now()-current.at<fresh)return current.s
  const {family:id}=await slow(code),{uid}=await Vault.who(),f=await Vault.read('fam/'+id),had=load(STAND,{})
  const s=f?f.status==='ok'?'ok':'pause':had.code===code&&['ok','pause','gone'].includes(had.s)?'gone':'none'
  if(s==='ok'){
   const e=load(ERR,{}),note={v:Update.VERSION,who:me()==='parent'?'parent':me()?'child':'',kind:kind(),err:e.v===Update.VERSION?e.t:''},mark=uid+JSON.stringify(note)
   if(had.mark!==mark||had.code!==code||Date.now()-(had.told||0)>6*36e5){await Vault.commit([Vault.set('fam/'+id+'/m/'+uid,{at:Date.now(),...note})]);Object.assign(had,{mark,told:Date.now()})}
  }
  current={code,id,s,at:Date.now()}
  if(!get()||get().code===code){save(STAND,{...had,code,s});if(had.s!==s)dispatchEvent(new Event('alif-stand'))}
  return s
 }
 let last=0
 addEventListener('alif-refused',()=>{if(Date.now()-last>3e4&&get()&&!get().wait){last=Date.now();admit().catch(()=>{})}})
 const stand=()=>{const x=load(STAND,{});return get()&&x.code===get().code?x.s:''}
 // Before a shelf is read or written: this phone is let in, and the shelf is marked as the family's own.
 Vault.before=async shelf=>{
  const s=current?current.s:await admit().catch(e=>{if(e.status===403)return 'none';throw e})
  if(s!=='ok')return
  const id=current.id,known=load(SHELVES,{}),mark=id.slice(0,12)+shelf.slice(0,12)
  if(known[mark])return
  if(!await Vault.read('f/'+shelf))await Vault.commit([Vault.set('f/'+shelf,{fam:id})])
  known[mark]=1;save(SHELVES,known)
 }
 /** Asks the owner to let this family in. */
 async function request(a,note=''){
  const {family}=await slow(a.code),{uid}=await Vault.who()
  await Vault.commit([Vault.set('ask/'+uid,{fam:family,code:a.code,parent:a.parent,note:String(note).trim().slice(0,80),kids:a.kids.filter(k=>!k.gone).length,at:Date.now(),status:'wait'})])
 }
 /** How the request is doing: 'ok' (and the family is in the cloud now), 'wait' or 'no'. */
 async function asked(){
  const a=get(),s=await admit(a.code)
  if(s==='ok'||s==='old'){const {wait,...all}=await send(a);keep({...all,own:a.own,dirty:false});return 'ok'}
  const {uid}=await Vault.who(),q=await Vault.read('ask/'+uid)
  if(!q)await request(a,a.wait)
  return q?.status==='no'?'no':'wait'
 }
 const withdraw=async()=>{const {uid}=await Vault.who();await Vault.commit([Vault.del('ask/'+uid)])}
 // A family from before approvals asks by itself, once a day, and goes on working meanwhile.
 function late(){
  if(me()!=='parent'||load('alif.asked','')===new Date().toDateString())return
  save('alif.asked',new Date().toDateString());request(get(),'Already using the app').catch(()=>{})
 }
 // ---- a new phone shows a number, the parent types it
 const TEN=6e5
 async function showNumber(){
  const {uid}=await Vault.who()
  for(let i=0;;i++){
   const n=String(crypto.getRandomValues(new Uint32Array(1))[0]%1e6).padStart(6,'0')
   try{await Vault.commit([Vault.set('join/'+n,{uid},{time:'at'})]);return n}catch(e){if(i>4||e.status!==403)throw e}      // taken: another one
  }
 }
 /** What the parent left for this phone, once the number was typed. */
 async function answer(n){const x=await Vault.read('join/'+n);if(!x?.code)return null;return {code:x.code,parent:(await Vault.read('fam/'+x.fam))?.parent||''}}
 const forget=n=>Vault.commit([Vault.del('join/'+n)]).catch(()=>{})
 /** Lets the phone that shows this number into a family. Returns what is wrong, or ''. */
 /** `owner`: the person who runs the app does it for a family that lost its phone. */
 async function addPhone(n,code=get().code,owner=false){
  try{
   if(!owner&&await admit(code)!=='ok')return 'Your family is not approved yet.'
   const {family:id}=await slow(code),x=await Vault.read('join/'+n)
   if(!x||Date.now()-x.at>TEN)return 'No phone is showing that number now. Look at the new phone and try again.'
   await Vault.commit([Vault.set('fam/'+id+'/m/'+x.uid,{at:Date.now(),v:0,who:'',kind:'',err:''}),Vault.set('join/'+n,{fam:id,code},{only:true})])
   return ''
  }catch(e){return e.status===403?'That number was already used. The new phone can show another one.':'Could not reach the cloud. Check your internet and try again.'}
 }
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
  if(get()?.code===x.code&&get().pin&&!get().wait)return ''
  try{
   const s=await admit(x.code)
   if(s==='pause')return 'This family is paused for now.'
   let {a}=await fetchPage(x.code).catch(e=>{if(e.status===403)return {a:null};throw e})
   if(!a&&!x.make)return s==='none'?'This family isn’t approved yet. Try again a little later.':'This family isn’t ready yet. The parent opens their link first.'
   if(!a){
    const had=k=>[...(get()?.kids||[]).filter(q=>!q.gone),...known].find(q=>q.name.trim().toLowerCase()===k[0].trim().toLowerCase())||{}
    a=await send(fresh(x.make.p[0],x.make.k.map(k=>child(k[0],k[1],{...had(k),pin:k[2]})),x.make.p[1],x.code))
   }
   keep({...a,dirty:false});say('');return ''
  }catch{return 'Could not reach the cloud. Check your internet and try again.'}
  finally{if(current&&current.code!==get()?.code)current=null}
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
  const was=me()
  if(x!=='parent')say(x.id)
  else{if(!me())say('parent');try{sessionStorage.removeItem(LENT)}catch{}}
  if(!was&&!get().wait)admit().catch(()=>{})                  // the owner’s page then says whose phone this is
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
 return {admit,stand,request,asked,withdraw,showNumber,answer,forget,addPhone,slow,fetchPage,good,
  get,kids,show,tidy,child,fresh,keep,send,refresh,change,link,parse,join,carry,pinOk,me,say,wait,whose,enter,lend,lent,unlocked,shutPages,parent,voice,esc,chosen,choose,
  leave(){const at=current,out=['ok'].includes(at?.s)&&Vault.who().then(x=>Vault.commit([Vault.del('fam/'+at.id+'/m/'+x.uid)]));if(out)out.catch(()=>{});current=null;localStorage.removeItem(STAND);localStorage.removeItem(KEY);localStorage.removeItem(ME);mine=null;try{sessionStorage.removeItem(OPEN);sessionStorage.removeItem(LENT);sessionStorage.removeItem(KID)}catch{}}}
})()
