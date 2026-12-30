// One family. No codes. A parent's phone holds the family; a child's phone holds that child alone.
// Each opens with a link of its own. The link is the key, so it is long, and a child's can be replaced.
const Account=(()=>{
 const KEY='alif.account.v1',PAGE='FAMZACCN2222',KID='alif.kid',ME='alif.me',LENT='alif.lent'
 const rec=x=>x&&typeof x==='object'&&!Array.isArray(x),FAR=/^[0-9a-f]{64}$/
 const good=a=>rec(a)&&a.v===1&&(/^[0-9A-Z]{8}$/.test(a.code)||a.child&&FAR.test(a.fam)&&a.kids?.length===1)&&typeof a.parent==='string'&&Array.isArray(a.kids)&&a.kids.every(k=>rec(k)&&typeof k.id==='string'&&typeof k.name==='string'&&['read','quran','both'].includes(k.does))
 let mine
 function get(){
  if(mine===undefined)try{const a=JSON.parse(localStorage.getItem(KEY)||'null');mine=good(a)?a:null}catch{mine=null}
  return mine
 }
 const keep=a=>{localStorage.setItem(KEY,JSON.stringify(a));mine=a}
 const clean=s=>String(s||'').toUpperCase().replace(/[^0-9A-Z]/g,'')
 const tidy=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,24)
 const kids=()=>(get()?.kids||[]).filter(k=>!k.gone)
 const child=(name,does,from={})=>({id:from.id||'k'+Vault.random(9).toLowerCase(),name:tidy(name),does,...(from.pin?{pin:from.pin}:{}),sync:from.sync||Vault.random(26),t:Date.now()})
 const names=(l=kids())=>l.length<2?l[0]?.name||'':l.slice(0,-1).map(k=>k.name).join(', ')+' and '+l.at(-1).name
 // What the cloud holds is the same on every phone of the parents. `own`, `dirty` and `wait` belong to this phone. `pin` is from before links.
 const shared=a=>({v:1,code:a.code,parent:a.parent,pin:a.pin||'',t:a.t||0,kids:a.kids,made:a.made||[]})
 function merge(a,b){                                  // the newest wins, child by child
  const by=new Map(a.kids.map(k=>[k.id,k]))
  for(const k of b.kids)if(!by.has(k.id)||k.t>by.get(k.id).t)by.set(k.id,k)
  const made=new Map([...(a.made||[]),...(b.made||[])].map(m=>[m.code,m]))
  const [top,old]=(b.t||0)>(a.t||0)?[b,a]:[a,b]
  return {...a,parent:top.parent,pin:top.pin||old.pin||'',t:Math.max(a.t||0,b.t||0),kids:[...by.values()],made:[...made.values()]}
 }
 const slows={},slow=code=>slows[code]||=Vault.slowKeys(code)
 const famOf=async a=>a.child?a.fam:(await slow(a.code)).family,tag=a=>a?.child?a.fam:a?.code
 async function fetchPage(code,raw){
  const k=await slow(code),row=(await Vault.pages(k.family,raw)).find(x=>x.phone===PAGE)
  if(!row)return {k,n:0,a:null}
  const a=await Vault.page(k.family,k.key,PAGE)
  return {k,n:row.n,a:good(a)&&a.code===code?a:null}
 }
 async function send(a){
  const {k,n,a:there}=await fetchPage(a.code),all=there?merge(a,there):a
  if(!there||JSON.stringify(shared(all))!==JSON.stringify(shared(there)))await Vault.put(k.family,k.key,PAGE,n+1,shared(all))
  return all
 }
 // ---- what a child's phone needs to know about the child: a small page of its own, behind the child's secret
 async function tell(k,also={}){
  const {family,key}=await Vault.keys(k.sync,'kid'),row=(await Vault.pages(family)).find(x=>x.phone===PAGE)
  await Vault.put(family,key,PAGE,(row?.n||0)+1,{name:k.name,does:k.does,...(k.gone?{gone:1}:{}),...also})
 }
 async function news(){
  const k=get().kids[0],{family,key}=await Vault.keys(k.sync,'kid')
  if(!(await Vault.pages(family)).some(x=>x.phone===PAGE))return false
  const x=await Vault.page(family,key,PAGE),b4=JSON.stringify(get().kids[0])
  if(!get()?.child||get().kids[0].sync!==k.sync)return false
  const now={...k,name:tidy(x.name)||k.name,does:['read','quran','both'].includes(x.does)?x.does:k.does};x.gone?now.moved=1:delete now.moved
  if(JSON.stringify(now)===b4)return false
  keep({...get(),kids:[now]});return true
 }
 let busy=null
 // Brings this phone's copy and the cloud's copy together. True when something here changed.
 function refresh(){
  if(!get()||!Vault.project())return Promise.resolve(false)
  return busy||=(async()=>{
   const a=get(),was=tag(a),before=JSON.stringify(shared(a))
   try{
    if(a.wait)return false
    const s=await admit(a,3e5)
    if(['pause','gone'].includes(s))return false
    if(a.child)return await news()
    if(s==='none')late()
    const all=await send(get())
    if(tag(get())!==was)return false
    keep({...merge(get(),all),own:get().own,dirty:false})
    return JSON.stringify(shared(get()))!==before
   }catch{return false}finally{busy=null}
  })()
 }
 function change(f){const a=get();f(a);keep({...a,dirty:true});return refresh()}
 const fresh=(list,code)=>({v:1,code:code||Vault.random(8),parent:'',pin:'',t:Date.now(),kids:list,made:[]})
 // ---- approval. Once the database asks who is there, a family must have been let in by admin.
 const STAND='alif.stand',ERR='alif.err',SHELVES='alif.shelves'
 const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')??d}catch{return d}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
 let current=null                                      // {tag,id,s,at}: the family this phone is speaking for
 addEventListener('error',e=>{if(e.message)save(ERR,{v:Update.VERSION,t:(e.message+' '+(e.filename||'').split('/').pop()+':'+(e.lineno||0)).slice(0,280)})})
 addEventListener('unhandledrejection',e=>{if(!e.reason?.status)save(ERR,{v:Update.VERSION,t:String(e.reason?.message||e.reason).slice(0,280)})})
 const kind=()=>(/iPhone/.test(navigator.userAgent)?'iPhone':/iPad|Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1?'iPad':/Android/.test(navigator.userAgent)?'Android phone':'computer')
 /** Where a family stands: 'ok', 'pause', 'gone', 'none' (not let in yet), or 'old' while the database does not ask. Signs this phone in to it. */
 async function admit(a=get(),fresh=0){
  if(!a||!await Vault.guarded())return 'old'
  const me_=tag(a)
  if(current?.tag===me_&&Date.now()-current.at<fresh)return current.s
  const id=await famOf(a),{uid}=await Vault.who(),f=await Vault.read('fam/'+id),had=load(STAND,{}),same=had.code===me_
  const s=f?f.status==='ok'?'ok':'pause':same&&['ok','pause','gone'].includes(had.s)?'gone':'none'
  if(s==='ok'){
   const e=load(ERR,{}),note={v:Update.VERSION,who:a.child?'child':'parent',kind:kind(),err:e.v===Update.VERSION?e.t:''},mark=uid+JSON.stringify(note)
   if(had.mark!==mark||!same||Date.now()-(had.told||0)>6*36e5){await Vault.commit([Vault.set('fam/'+id+'/m/'+uid,{at:Date.now(),...note})]);Object.assign(had,{mark,told:Date.now()})}
  }
  current={tag:me_,id,s,at:Date.now()}
  if(!get()||tag(get())===me_){save(STAND,{...had,code:me_,s});if(had.s!==s)dispatchEvent(new Event('alif-stand'))}
  return s
 }
 let last=0
 addEventListener('alif-refused',()=>{if(Date.now()-last>3e4&&get()&&!get().wait){last=Date.now();admit().catch(()=>{})}})
 const stand=()=>{const x=load(STAND,{});return get()&&x.code===tag(get())?x.s:''}
 // Before a shelf is read or written: this phone is let in, and the shelf is marked as the family's own.
 Vault.before=async shelf=>{
  const s=current?current.s:await admit().catch(e=>{if(e.status===403)return 'none';throw e})
  if(s!=='ok')return
  const id=current.id,known=load(SHELVES,{}),mark=id.slice(0,12)+shelf.slice(0,12)
  if(known[mark])return
  if(!await Vault.read('f/'+shelf))await Vault.commit([Vault.set('f/'+shelf,{fam:id})])
  known[mark]=1;save(SHELVES,known)
 }
 /** Asks admin to let this family in. */
 async function request(a){
  const {family}=await slow(a.code),{uid}=await Vault.who()
  await Vault.commit([Vault.set('ask/'+uid,{fam:family,code:a.code,name:names(a.kids.filter(k=>!k.gone)).slice(0,60)||'A family',at:Date.now(),status:'wait'})])
 }
 /** How the request is doing: 'ok' (and the family is in the cloud now), 'wait' or 'no'. */
 async function asked(){
  const a=get(),s=await admit(a)
  if(s==='ok'||s==='old'){const {wait,...all}=await send(a);keep({...all,own:a.own,dirty:false});return 'ok'}
  const {uid}=await Vault.who(),q=await Vault.read('ask/'+uid)
  if(!q)await request(a)
  return q?.status==='no'?'no':'wait'
 }
 const withdraw=async()=>{const {uid}=await Vault.who();await Vault.commit([Vault.del('ask/'+uid)])}
 // A family from before approvals asks by itself, once a day, and goes on working meanwhile.
 function late(){
  if(Vault.owns()||load('alif.asked','')===new Date().toDateString())return
  save('alif.asked',new Date().toDateString());request(get()).catch(()=>{})
 }
 // ---- the links
 const page=h=>new URL('index.html',location.href).href.replace(/index\.html$/,'')+h
 const b64=h=>btoa(String.fromCharCode(...h.match(/../g).map(x=>parseInt(x,16)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
 const hex=t=>Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')
 const LETTER={read:'r',quran:'q',both:'b'}
 /** The link of a parent, or of one child. */
 const link=(a=get())=>page('#p='+a.code)
 const kidHash=(fam,k)=>'#k='+[b64(fam),k.sync,k.id,LETTER[k.does],encodeURIComponent(k.name)].join('.')
 const kidLink=async k=>page(kidHash(await famOf(get()),k))
 /** Reads what a link, or whatever was pasted, says. */
 function parse(text){
  const t=String(text||'').trim(),made=t.match(/#new=([\w-]+)/),kid=t.match(/#k=([\w-]{43})\.([0-9A-Z]{26})\.([\w-]{1,40})\.([rqb])\.([^\s]+)/)
  if(kid)try{return {child:{v:1,child:true,code:'',parent:'',fam:hex(kid[1]),made:[],kids:[{id:kid[3],name:tidy(decodeURIComponent(kid[5])),does:Object.keys(LETTER).find(k=>LETTER[k]===kid[4]),sync:kid[2],t:Date.now()}]}}}catch{return null}
  if(made)try{
   const x=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(made[1].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))))
   if(/^[0-9A-Z]{8}$/.test(x.c)&&x.k.every(k=>tidy(k[0])&&['read','quran','both'].includes(k[1])))return {code:x.c,make:x,parent:true}
  }catch{}
  const m=t.match(/#([pf])=([\w-]{8,9})/),code=clean(m?m[2]:t)
  return code.length===8?{code,parent:m?.[1]==='p'}:null
 }
 /** Opens a family, or one child, on this phone. Children who already have progress here keep it, joined by name. */
 async function join(text,known=[]){
  const x=typeof text==='string'?parse(text):text,had=get()
  if(!x)return 'This link isn’t complete. Ask for it again.'
  if(x.child){
   if(!good(x.child))return 'This link isn’t complete. Ask for it again.'
   keep(x.child);say('');current=null;admit().catch(()=>{});return ''
  }
  if(had?.code===x.code&&!had.wait)return ''
  try{
   const s=await admit({code:x.code})
   if(s==='pause')return 'This family is paused for now.'
   let {a}=await fetchPage(x.code).catch(e=>{if(e.status===403)return {a:null};throw e})
   if(!a&&!x.make)return s==='none'?'This family isn’t let in yet. Try again a little later.':'This link doesn’t work any more. Ask for a new one.'
   if(!a){
    const was=k=>[...(had?.kids||[]).filter(q=>!q.gone),...known].find(q=>q.name.trim().toLowerCase()===k[0].trim().toLowerCase())||{}
    a=await send(fresh(x.make.k.map(k=>child(k[0],k[1],was(k))),x.code))
   }
   keep({...a,dirty:false});if(!x.keepMe)say(x.parent?'parent':'');return ''
  }catch{return 'Could not reach the cloud. Check your internet and try again.'}
  finally{if(current&&current.tag!==tag(get()))current=null}
 }
 /** This phone becomes one child's phone. */
 async function only(k){const fam=await famOf(get());keep({v:1,child:true,code:'',parent:'',fam,made:[],kids:[{...k}]});say('');current=null;admit().catch(()=>{})}
 /** A new link for a child. What was learned moves with it, and the old link stops working. */
 async function relink(id){
  const k=kids().find(x=>x.id===id),to=Vault.random(26)
  for(const sort of ['alif','hifz']){
   const from=await Vault.keys(k.sync,sort),next=await Vault.keys(to,sort)
   for(const p of await Vault.pages(from.family)){await Vault.pages(next.family);await Vault.put(next.family,next.key,p.phone,p.n,await Vault.page(from.family,from.key,p.phone))}
  }
  await tell(k,{gone:1})
  for(const sort of ['alif','hifz']){const {family}=await Vault.keys(k.sync,sort);for(const p of await Vault.pages(family))await Vault.remove(family,p.phone)}
  await change(a=>Object.assign(a.kids.find(x=>x.id===id),{sync:to,sent:0,t:Date.now()}))
 }
 // An iPhone keeps a Home Screen app apart from Safari. Leaving the link in the address lets the new icon open the same page.
 async function carry(){
  const a=get();if(!a||a.wait||!('standalone' in navigator)||navigator.standalone)return
  document.querySelector('[rel="manifest"]')?.remove()
  const h=a.child?kidHash(a.fam,a.kids[0]):me()==='parent'?'#p='+a.code:'';if(h&&!location.hash)history.replaceState(null,'',location.pathname+(Vault.owns()?'?admin':location.search)+h)
 }
 // ---- whose phone this is
 const say=id=>{try{id?localStorage.setItem(ME,id):localStorage.removeItem(ME)}catch{}}
 /** 'parent', a child, or null when an old link has not said yet. */
 function me(){
  const a=get();if(!a)return null
  if(a.child)return a.kids[0]
  let id='';try{id=localStorage.getItem(ME)||''}catch{}
  return id==='parent'||!id&&a.own||a.wait?'parent':kids().find(k=>k.id===id)||null
 }
 // One phone for the whole family: the parent hands it over, and holding the child's name brings the parent's page back.
 const lent=()=>{try{return sessionStorage.getItem(LENT)==='1'}catch{return false}}
 const lend=()=>{try{sessionStorage.setItem(LENT,'1')}catch{}}
 const back=()=>{try{sessionStorage.removeItem(LENT);sessionStorage.removeItem(KID)}catch{}}
 const unlocked=()=>!!get()&&!lent()&&me()==='parent'
 // Holding: two seconds on anything marked data-hold.
 const HOLD=2000;let held=0,on=null
 const let_go=()=>{clearTimeout(held);on?.classList.remove('is-held');on=null}
 addEventListener('pointerdown',e=>{const t=e.target.closest?.('[data-hold]');if(!t)return;let_go();on=t;t.classList.add('is-held');held=setTimeout(()=>{let_go();back();location.href='index.html?family'},HOLD)})
 for(const x of ['pointerup','pointercancel','scroll'])addEventListener(x,let_go,true)
 addEventListener('contextmenu',e=>{if(e.target.closest?.('[data-hold]'))e.preventDefault()})
 let tip
 addEventListener('click',e=>{if(!e.target.closest?.('[data-hold]'))return;e.preventDefault();if(e.target.closest('[onclick]')||tip)return
  tip=document.createElement('div');tip.className='hold-tip';tip.setAttribute('role','status');tip.textContent='Parent: hold the name for 2 seconds';document.body.append(tip);setTimeout(()=>{tip.remove();tip=null},2200)},true)
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
 /** The lessons were written for one father. Everyone else is simply the parent. */
 const voice=s=>get()?s.replace(/\b(Read|Learn) with Baba\b/g,'$1 together').replace(/\bStart with Baba\b/g,'Start').replace(/‹ Baba\b/g,'‹ Back').replace(/\bWith Baba\b/g,'Together').replace(/\bBaba asked\b/g,'Your parent asked').replace(/\bto Baba\b/g,'to your parent').replace(/\bRead-to-Baba\b/g,'read-aloud').replace(/\bBaba(?=[’']s)/g,'Parent').replace(/\bBaba mode\b/g,'parent mode').replace(/\bBaba\b/g,'parent'):s
 const chosen=()=>{try{return kids().find(k=>k.id===sessionStorage.getItem(KID))||(get()?.child?get().kids[0]:null)}catch{return null}}
 const choose=id=>{try{id?sessionStorage.setItem(KID,id):sessionStorage.removeItem(KID)}catch{}}
 return {PAGE,admit,stand,request,asked,withdraw,slow,fetchPage,good,tell,only,relink,names,kidLink,back,
  get,kids,tidy,child,fresh,keep,send,refresh,change,link,parse,join,carry,me,say,lend,lent,unlocked,voice,esc,chosen,choose,parent:()=>'Parent',
  leave(){const at=current;if(at?.s==='ok')Vault.who().then(x=>Vault.commit([Vault.del('fam/'+at.id+'/m/'+x.uid)])).catch(()=>{});current=null;back();for(const k of [STAND,KEY,ME])localStorage.removeItem(k);mine=null}}
})()
