// The one way anything reaches the cloud. Records are encrypted on the phone first. Used by account.js, sync.js, admin.js and memorize/share.js.
// A shelf is one address in Firestore, f/{64 hex}/p/{12 letters}. Whoever does not hold the code can neither find it nor read it.
const Vault=(()=>{
 const LETTERS='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',enc=new TextEncoder(),dec=new TextDecoder()
 const project=()=>window.CLOUD_PROJECT||''
 const root=()=>'projects/'+project()+'/databases/(default)/documents'
 const base=()=>(window.CLOUD_URL||'https://firestore.googleapis.com/v1')+'/'+root()
 const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>LETTERS[v%32]).join('')
 const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('')
 const secret=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
 // A long random code: one hash is enough. `kind` keeps the shelves of one code apart.
 async function keys(code,kind='alif'){
  const digest=s=>crypto.subtle.digest('SHA-256',enc.encode(s+code))
  return {family:hex(await digest(kind+' page ')),key:await secret(await digest(kind+' key '))}
 }
 // A short code that people type: made slow to guess.
 async function slowKeys(code){
  const from=await crypto.subtle.importKey('raw',enc.encode(code),'PBKDF2',false,['deriveBits'])
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('alif to ayah family'),iterations:400000},from,512)
  return {family:hex(bits.slice(0,32)),key:await secret(bits.slice(32))}
 }
 const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)}
 const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 const through=async(bytes,stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
 async function seal(key,text){
  const small=typeof CompressionStream==='function',iv=crypto.getRandomValues(new Uint8Array(12))
  const plain=small?await through(enc.encode(text),new CompressionStream('gzip')):enc.encode(text)
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain))
  const out=new Uint8Array(13+cipher.length);out[0]=small?1:0;out.set(iv,1);out.set(cipher,13)
  return b64(out)
 }
 async function open(key,body){
  const raw=unb64(body)
  const plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.subarray(1,13)},key,raw.subarray(13)))
  return JSON.parse(dec.decode(raw[0]?await through(plain,new DecompressionStream('gzip')):plain))
 }
 async function plain(url,options){
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),15000)
  try{
   const res=await fetch(url,{...options,signal:stop.signal,cache:'no-store',referrerPolicy:'no-referrer'})
   if(!res.ok){const e=new Error('cloud '+res.status);e.status=res.status;try{e.why=(await res.json()).error?.message||''}catch{} throw e}
   return await res.json()
  }finally{clearTimeout(t)}
 }
 // ---- who is asking. Each phone has an account of its own without a name. The owner's password account is a second one.
 const PHONE='alif.phone',OWNER='alif.owner',apiKey=()=>window.CLOUD_KEY||''
 const accounts=()=>(window.CLOUD_AUTH||'https://identitytoolkit.googleapis.com/v1')+'/accounts:'
 const renewal=()=>window.CLOUD_AUTH?window.CLOUD_AUTH+'/token':'https://securetoken.googleapis.com/v1/token'
 const held={},busy={}
 const kept=slot=>{try{return JSON.parse(localStorage.getItem(slot)||'null')}catch{return null}}
 function hold(slot,uid,renew,token,seconds){
  held[slot]={uid,token,until:Date.now()+(Number(seconds)-300)*1000}
  try{localStorage.setItem(slot,JSON.stringify({uid,renew}))}catch{}
  return held[slot]
 }
 const post=(url,body,type='application/json')=>plain(url+'?key='+apiKey(),{method:'POST',headers:{'Content-Type':type},body})
 async function renewed(slot){
  const k=kept(slot)
  if(k)try{
   const x=await post(renewal(),'grant_type=refresh_token&refresh_token='+encodeURIComponent(k.renew),'application/x-www-form-urlencoded')
   return hold(slot,x.user_id,x.refresh_token,x.id_token,x.expires_in)
  }catch(e){if(e.status!==400&&e.status!==403)throw e}                // offline: say so. Refused: this account is gone
  if(slot===OWNER){localStorage.removeItem(OWNER);as=PHONE;return who(PHONE)}          // the password changed: this phone is an ordinary one until it is typed again
  const x=await post(accounts()+'signUp',JSON.stringify({returnSecureToken:true}))
  return hold(slot,x.localId,x.refreshToken,x.idToken,x.expiresIn)
 }
 function who(slot=as){return held[slot]?.until>Date.now()?Promise.resolve(held[slot]):busy[slot]||=renewed(slot).finally(()=>{busy[slot]=null})}
 let as=kept(OWNER)?OWNER:PHONE
 /** The owner's password, typed once on a phone. It is not kept. What is kept lets this phone in until the password changes. */
 async function own(email,password){
  const x=await post(accounts()+'signInWithPassword',JSON.stringify({email,password,returnSecureToken:true}))
  hold(OWNER,x.localId,x.refreshToken,x.idToken,x.expiresIn);as=OWNER
 }
 // The database asks who is there only once its rules say so. Until then everything goes as it did before.
 let checked=null
 function guarded(){
  if(!apiKey()||!project())return Promise.resolve(false)
  try{if(localStorage.getItem('alif.guarded')===project())return Promise.resolve(true)}catch{}
  return checked||=plain(base()+'/app/status').then(()=>true,e=>{if(e.status===404)return true;if(e.status!==403)checked=null;return false})
   .then(yes=>{if(yes)try{localStorage.setItem('alif.guarded',project())}catch{} return yes})
 }
 async function ask(url,options={},slot=as){
  if(await guarded())options={...options,headers:{...options.headers,Authorization:'Bearer '+(await who(slot)).token}}
  return plain(url,options).catch(e=>{if(e.status===403&&url.includes('/f/'))dispatchEvent(new Event('alif-refused'));throw e})
 }
 // ---- small open records: families, requests, numbers
 const put1=v=>typeof v==='number'?{integerValue:String(v)}:{stringValue:String(v)}
 const get1=v=>v.integerValue!=null?Number(v.integerValue):v.timestampValue?Date.parse(v.timestampValue):v.stringValue??null
 const flat=d=>({id:d.name.split('/').pop(),...Object.fromEntries(Object.entries(d.fields||{}).map(([k,v])=>[k,get1(v)]))})
 /** One small record, or null when there is none. */
 const read=(path,slot)=>ask(base()+'/'+path,{},slot).then(flat,e=>{if(e.status===404)return null;throw e})
 async function list(path,slot){
  const out=[];let next=''
  do{const x=await ask(base()+'/'+path+'?pageSize=200'+(next?'&pageToken='+encodeURIComponent(next):''),{},slot);out.push(...(x.documents||[]).map(flat));next=x.nextPageToken}while(next)
  return out
 }
 /** Writes for commit(). `only`: change these fields and leave the rest. `time`: the field that gets the cloud's clock. */
 const set=(path,o,{only,time}={})=>({update:{name:root()+'/'+path,fields:Object.fromEntries(Object.entries(o).map(([k,v])=>[k,put1(v)]))},...(only?{updateMask:{fieldPaths:Object.keys(o)},currentDocument:{exists:true}}:{}),...(time?{updateTransforms:[{fieldPath:time,setToServerValue:'REQUEST_TIME'}]}:{})})
 const del=path=>({delete:root()+'/'+path})
 const nameOf=(family,phone)=>root()+'/f/'+family+'/p/'+phone
 /** Set by account.js: makes sure this phone belongs, and that a shelf is its family's, before the shelf is used. */
 let before=null
 async function pages(family,raw){
  if(before&&!raw&&await guarded())await before(family)
  const got=await ask(base()+'/f/'+family+'/p?pageSize=20&mask.fieldPaths=n')
  return (got.documents||[]).map(d=>({phone:d.name.split('/').pop(),n:Number(d.fields?.n?.integerValue||0)}))
 }
 async function page(family,key,phone){
  const got=await ask(base()+'/f/'+family+'/p/'+phone)
  return open(key,got.fields.body.stringValue)
 }
 // The text type is what Google's own library uses for this call. It avoids an extra permission request.
 const commit=(writes,slot)=>ask(base()+':commit',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({writes})},slot)
 async function put(family,key,phone,n,value){
  const sealed=await seal(key,JSON.stringify(value))
  if(sealed.length>900000)throw new Error('large')
  await commit([{update:{name:nameOf(family,phone),fields:{v:{integerValue:'1'},n:{integerValue:String(n)},body:{stringValue:sealed}}}}])
 }
 return {LETTERS,OWNER,project,random,keys,slowKeys,pages,page,put,guarded,who,own,read,list,set,del,commit,
  set before(f){before=f},owns:()=>as===OWNER,uid:()=>kept(as)?.uid||'',disown(){localStorage.removeItem(OWNER);delete held[OWNER];as=PHONE},
  remove:(family,phone)=>commit([{delete:nameOf(family,phone)}])}
})()
