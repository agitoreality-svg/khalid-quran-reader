// The one way anything reaches the cloud: encrypted on the phone first. Used by account.js, sync.js and memorize/share.js.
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
 async function ask(url,options){
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),15000)
  try{
   const res=await fetch(url,{...options,signal:stop.signal,cache:'no-store',referrerPolicy:'no-referrer'})
   if(!res.ok){const e=new Error('cloud '+res.status);e.status=res.status;throw e}
   return await res.json()
  }finally{clearTimeout(t)}
 }
 const nameOf=(family,phone)=>root()+'/f/'+family+'/p/'+phone
 async function pages(family){
  const got=await ask(base()+'/f/'+family+'/p?pageSize=20&mask.fieldPaths=n')
  return (got.documents||[]).map(d=>({phone:d.name.split('/').pop(),n:Number(d.fields?.n?.integerValue||0)}))
 }
 async function page(family,key,phone){
  const got=await ask(base()+'/f/'+family+'/p/'+phone)
  return open(key,got.fields.body.stringValue)
 }
 // The text type is what Google's own library uses for this call. It avoids an extra permission request.
 const commit=writes=>ask(base()+':commit',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({writes})})
 async function put(family,key,phone,n,value){
  const sealed=await seal(key,JSON.stringify(value))
  if(sealed.length>900000)throw new Error('large')
  await commit([{update:{name:nameOf(family,phone),fields:{v:{integerValue:'1'},n:{integerValue:String(n)},body:{stringValue:sealed}}}}])
 }
 return {LETTERS,project,random,keys,slowKeys,pages,page,put,remove:(family,phone)=>commit([{delete:nameOf(family,phone)}])}
})()
