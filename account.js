// One family, one code. The parent has the code; the children are on the front page.
// The code opens the family on any phone, carries each child's sync code, and opens the parent pages.
const Account=(()=>{
 const KEY='alif.account.v1',PAGE='FAMZACCN2222',OPEN='alif.open',KID='alif.kid',MINUTES=15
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
 const child=(name,does,from={})=>({id:from.id||'k'+Vault.random(9).toLowerCase(),name:tidy(name),does,sync:from.sync||Vault.random(26),t:Date.now()})
 // What the cloud holds is the same on every phone. `own` and `dirty` belong to this phone.
 const shared=a=>({v:1,code:a.code,parent:a.parent,t:a.t||0,kids:a.kids,made:a.made||[]})
 function merge(a,b){                                  // the newest wins, child by child
  const by=new Map(a.kids.map(k=>[k.id,k]))
  for(const k of b.kids)if(!by.has(k.id)||k.t>by.get(k.id).t)by.set(k.id,k)
  const made=new Map([...(a.made||[]),...(b.made||[])].map(m=>[m.code,m]))
  return {...a,parent:(b.t||0)>(a.t||0)?b.parent:a.parent,t:Math.max(a.t||0,b.t||0),kids:[...by.values()],made:[...made.values()]}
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
 const fresh=(parent,list)=>({v:1,code:Vault.random(8),parent:tidy(parent),t:Date.now(),kids:list,made:[]})
 async function signIn(text){
  const code=clean(text)
  if(code.length!==8)return 'A family code has 8 letters and numbers.'
  try{
   const {a}=await fetchPage(code)
   if(!a)return 'No family has that code. Check it and try again.'
   keep({...a,own:false,dirty:false});return ''
  }catch{return 'Could not reach the cloud. Check your internet and try again.'}
 }
 // ---- the parent's lock
 const unlocked=()=>{const a=get();if(!a)return false;try{return a.own||+sessionStorage.getItem(OPEN)>Date.now()}catch{return !!a.own}}
 function unlock(text,own){
  if(clean(text)!==get()?.code)return false
  try{sessionStorage.setItem(OPEN,Date.now()+MINUTES*6e4)}catch{}
  if(own)keep({...get(),own:true})
  return true
 }
 const parent=()=>get()?.parent||'Baba'
 // The app is written for Baba. In another family it says that parent's name.
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 const voice=s=>parent()==='Baba'?s:s.replace(/\bBaba\b/g,()=>esc(parent()))
 const chosen=()=>{try{return kids().find(k=>k.id===sessionStorage.getItem(KID))||null}catch{return null}}
 const choose=id=>{try{sessionStorage.setItem(KID,id)}catch{}}
 return {get,kids,show,tidy,child,fresh,keep,send,refresh,change,signIn,unlocked,unlock,parent,voice,esc,chosen,choose,
  leave(){localStorage.removeItem(KEY);mine=null;try{sessionStorage.removeItem(OPEN);sessionStorage.removeItem(KID)}catch{}}}
})()
