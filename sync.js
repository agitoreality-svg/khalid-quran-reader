// One child's record on several phones.
// Each phone saves on itself first, then puts an encrypted copy of what it knows on its own page in the cloud.
// Only that phone writes that page. Phones read each other's pages and combine them card by card: the newest mark wins.
const Sync=(()=>{
 const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',SIZE=26,VERSION=1
 const enc=new TextEncoder(),dec=new TextDecoder()
 const project=()=>window.CLOUD_PROJECT||''
 const root=()=>'projects/'+project()+'/databases/(default)/documents'
 const base=()=>(window.CLOUD_URL||'https://firestore.googleapis.com/v1')+'/'+root()
 const slot=id=>'alif.sync.'+id
 let link=null,owner='',timer=0,running=false,again=false,stale=true,waiters=[],note='',join=null,found=null,message='',told=0

 // ---- the link: this phone's code, its own name, and when each card last changed here
 function load(){
  if(owner===profileStore.activeId)return link
  owner=profileStore.activeId;link=null;stale=true;note=''
  try{const v=JSON.parse(localStorage.getItem(slot(owner))||'null');if(v?.code?.length===SIZE)link=v}catch{}
  return link
 }
 function store(){try{localStorage.setItem(slot(owner),JSON.stringify(link))}catch{note='No room to remember the sync on this phone'}}
 const linked=()=>!!project()&&!state.isTest&&!!load()
 const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),v=>alphabet[v%32]).join('')
 const clean=s=>String(s||'').split('#').pop().replace(/^sync=/i,'').toUpperCase().replace(/[^0-9A-Z]/g,'')
 const valid=s=>s.length===SIZE&&[...s].every(c=>alphabet.includes(c))
 async function keys(code){
  const digest=s=>crypto.subtle.digest('SHA-256',enc.encode(s+code))
  const family=Array.from(new Uint8Array(await digest('alif page ')),x=>x.toString(16).padStart(2,'0')).join('')
  return {family,key:await crypto.subtle.importKey('raw',await digest('alif key '),'AES-GCM',false,['encrypt','decrypt'])}
 }

 // ---- what is shared, as small independent entries
 const DAY=86400000
 const meaningful=m=>!!(m?.score||m?.mistakes||m?.lastSeenAt||m?.tracedDone||m?.hits)
 const MAPS={
  solo:[s=>s.tileMastery,v=>v.lastSeenAt,meaningful],
  read:[s=>s.reading?.cards,v=>v.tried,v=>!!(v.introduced||v.tried||v.score)],
  readPassed:[s=>s.reading?.passed],human:[s=>s.reading?.human],
  practice:[s=>s.practice?.cards,v=>v.solo||(v.last||0)*DAY],
  oral:[s=>s.practice?.oral,v=>(v.last||0)*DAY],
  recheck:[s=>s.practice?.recheck],applied:[s=>s.practice?.applied],seen:[s=>s.practice?.seen],
  passed:[s=>s.passed],unlocked:[s=>s.unlocked],boosters:[s=>s.boosters],
  lessonDone:[s=>s.islandLessonDone],lessonOpen:[s=>s.islandUnlock],
  badges:[s=>s.earnedBadges],met:[s=>s.metMarks],pairs:[s=>s.pairEma],
  misc:[s=>({revisit:s.reading?.revisit??null,ahead:!!s.soloAhead})]
 }
 const LISTS={history:[s=>s.practice?.history,1000,'day'],paper:[s=>s.practice?.paper,200],gates:[s=>s.reading?.gates,400,'at'],gateLog:[s=>s.gateLog,200]}
 function digest(text){
  let a=0xdeadbeef,b=0x41c6ce57
  for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
  a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909)
  return (4294967296*(2097151&b)+(a>>>0)).toString(36)
 }
 // Notice what changed on this phone since the last look. A quiet look accepts the change without claiming it as news.
 function look(quietly){
  const now=Date.now(),first=!link.stamps,s=link.stamps||={}
  for(const [name,[get,when,keep]] of Object.entries(MAPS)){
   const now_=get(state)||{},was=s[name]||={}
   for(const [k,v] of Object.entries(now_)){
    if(keep&&!was[k]&&!keep(v))continue
    const h=digest(JSON.stringify(v)),old=was[k]
    if(old?.[0]===h)continue
    was[k]=[h,quietly?old?.[1]||1:first?Math.min(now,when?.(v)||1):Math.max(now,(old?.[1]||0)+1)]
   }
   for(const k of Object.keys(was))if(was[k][0]&&!Object.hasOwn(now_,k))was[k]=[0,quietly?was[k][1]:Math.max(now,was[k][1]+1)]
  }
 }
 function quiet(change){
  if(!linked()){change();return}
  look(false);change();look(true);store()
 }
 function pack(){
  look(false)
  const e={},l={}
  for(const [name,[get]] of Object.entries(MAPS)){
   const from=get(state)||{},out=e[name]={}
   for(const [k,[h,at]] of Object.entries(link.stamps[name]))out[k]=h?[at,from[k]]:[at]
  }
  for(const [name,[get]] of Object.entries(LISTS))l[name]=get(state)||[]
  return {v:VERSION,e,l,days:state.habitDays||[],quests:state.dailyQuestsDone||0,
   ch:state.reading?.ch||1,round:state.reading?.round||0,sessions:state.reading?.sessions||0,using:!!state.reading,
   name:state.profileName,solo:ProgressSafe.count(state),active:state.activeChapterId,placed:state.soloPlacement||null}
 }
 function ensure(name){
  if(['read','readPassed','human'].includes(name)){
   const r=state.reading||={v:1,ch:1,cards:{},gates:[],passed:{},round:0,days:0,unseenShown:{}}
   return name==='read'?r.cards:name==='readPassed'?r.passed:r.human||={}
  }
  if(name==='applied')return Practice.memory().applied||={}
  return MAPS[name][0](state)
 }
 // Combine another phone's page with this record. The same page twice, or in another order, gives the same result.
 function merge(p){
  Practice.memory()
  const blank=!ProgressSafe.meaningful(state)
  look(false)
  let changed=false
  for(const name of Object.keys(MAPS)){
   const mine=link.stamps[name]
   for(const [k,[at,v]] of Object.entries(p.e?.[name]||{})){
    if(['__proto__','constructor','prototype'].includes(k)||!Number.isFinite(at))continue
    const gone=v===undefined,here=mine[k],text=gone?'':JSON.stringify(v)
    if(here){
     if(at<here[1])continue
     if(at===here[1]){const own=here[0]?JSON.stringify(MAPS[name][0](state)?.[k]):'';if(text<=own)continue}
    }
    if(name==='misc'){
     if(k==='ahead')state.soloAhead=!!v
     else if(k==='revisit'&&(state.reading||v))(state.reading||(ensure('read'),state.reading)).revisit=v
    }else{
     if(gone&&!MAPS[name][0](state))continue
     const map=ensure(name)
     if(gone)delete map[k];else map[k]=v
    }
    mine[k]=gone?[0,at]:[digest(text),at];changed=true
   }
  }
  if(p.using){
   ensure('read')
   const r=state.reading
   // A lesson left open on an older chapter must not be finished against the new one.
   if(p.ch>r.ch){r.ch=Math.min(p.ch,LAST_CH_ID);r.run=r.gate=r.current=null;changed=true}
   for(const k of ['round','sessions'])if((p[k]||0)>(r[k]||0)){r[k]=p[k];changed=true}
  }
  for(const [name,[get,max,order]] of Object.entries(LISTS)){
   const theirs=p.l?.[name]
   if(!theirs?.length)continue
   if(name==='gates')ensure('read')
   const mine=get(state),have=new Map()
   mine.forEach(x=>{const t=JSON.stringify(x);have.set(t,(have.get(t)||0)+1)})
   let added=0
   for(const x of theirs){const t=JSON.stringify(x),n=have.get(t)||0;if(n)have.set(t,n-1);else{mine.push(x);added++}}
   if(!added)continue
   if(order)mine.sort((a,b)=>a[order]-b[order])
   if(mine.length>max)mine.splice(0,mine.length-max)
   changed=true
  }
  const days=[...new Set([...state.habitDays,...(p.days||[])])].sort().slice(-30)
  if(days.join()!==state.habitDays.slice().sort().join()){state.habitDays=days;changed=true}
  if((p.quests||0)>state.dailyQuestsDone){state.dailyQuestsDone=p.quests;changed=true}
  if(blank&&!p.using&&p.active>1){state.activeChapterId=p.active;if(p.placed)state.soloPlacement=p.placed}
  look(true)
  return changed
 }

 // ---- encryption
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

 // ---- Firestore, over plain web requests
 async function ask(url,options){
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),15000)
  try{
   const res=await fetch(url,{...options,signal:stop.signal,cache:'no-store',referrerPolicy:'no-referrer'})
   if(!res.ok){const e=new Error('cloud '+res.status);e.status=res.status;throw e}
   return await res.json()
  }finally{clearTimeout(t)}
 }
 async function pages(family){
  const got=await ask(base()+'/f/'+family+'/p?pageSize=20&mask.fieldPaths=n')
  return (got.documents||[]).map(d=>({phone:d.name.split('/').pop(),n:Number(d.fields?.n?.integerValue||0)}))
 }
 async function page(family,key,phone){
  const got=await ask(base()+'/f/'+family+'/p/'+phone)
  const p=await open(key,got.fields.body.stringValue)
  if(p.v>VERSION){const e=new Error('newer');e.newer=true;throw e}
  return p
 }
 // The text type is what Google's own library uses for this call. It avoids an extra permission request.
 const commit=writes=>ask(base()+':commit',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({writes})})
 const nameOf=(family,phone)=>root()+'/f/'+family+'/p/'+phone

 // ---- the round trip
 const idle=()=>!session&&!modal&&!Reading.busy&&screen==='map'
 function explain(e){
  return e?.newer?'Update the app on this phone to keep syncing':e?.status===403?'The database refused. Check its rules':e?.status===404?'The database was not found':
   e?.status===429?'Daily limit reached. It will catch up tomorrow':'Offline. It will catch up by itself'
 }
 function say(text){
  note=text
  document.querySelectorAll('[data-sync-note]').forEach(el=>{el.textContent=label()})
  document.querySelectorAll('[data-sync-badge]').forEach(el=>{el.dataset.syncBadge=standing()[0];el.innerHTML=inside()})
 }
 function label(){
  if(!linked())return ''
  if(note)return note
  if(!link.at)return 'Connecting…'
  const min=Math.floor((Date.now()-link.at)/60000)
  return 'In sync · '+(min<1?'just now':min<60?min+' min ago':new Date(link.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}))+' · '+(link.phones||1)+(link.phones===1?' phone':' phones')
 }
 function settle(){stale=false;waiters.splice(0).forEach(f=>f())}
 let inbox=[]
 async function cycle(){
  clearTimeout(timer);timer=0
  if(!linked()||ProgressSafe.problem){settle();return}
  if(running){again=true;return}
  running=true
  const me=link,who=owner,same=()=>link===me&&owner===who&&profileStore.activeId===who&&!state.isTest
  try{
   const {family,key}=await keys(me.code)
   const list=await pages(family)
   if(!same())return
   me.seen||={}
   for(const {phone,n} of list){
    if(phone===me.phone||me.seen[phone]===n)continue
    const p=await page(family,key,phone)
    if(!same())return
    inbox=inbox.filter(x=>x.phone!==phone||x.me!==me);inbox.push({me,phone,n,p})
   }
   absorb()
   const body=pack(),mark=digest(JSON.stringify(body))
   const own=list.find(x=>x.phone===me.phone)
   if(mark!==me.sent||!own){
    const n=Math.max(me.n||0,own?.n||0)+1,sealed=await seal(key,JSON.stringify(body))
    if(sealed.length>900000){const e=new Error('large');throw e}
    await commit([{update:{name:nameOf(family,me.phone),fields:{v:{integerValue:'1'},n:{integerValue:String(n)},body:{stringValue:sealed}}}}])
    if(!same())return
    me.n=n;me.sent=mark
   }
   const before=me.phones||0
   me.at=Date.now();me.phones=new Set([...list.map(x=>x.phone),me.phone]).size
   store();say('')
   if(me.phones>1&&before<2){toast('Both phones are linked and in sync');if(screen==='verifier'&&!modal)render()}
  }catch(e){if(same())say(explain(e))}
  finally{
   running=false;settle()
   if(again){again=false;touch(400)}
  }
 }
 // A page that would leave an unreadable record is set aside whole.
 function safely(p){
  const before=JSON.stringify(state),stamps=JSON.stringify(link.stamps||null)
  try{const changed=merge(p);if(ProgressSafe.usable({profiles:{[owner]:state}}))return changed}catch{}
  state=profileStore.profiles[owner]=JSON.parse(before);link.stamps=JSON.parse(stamps)||undefined
  return false
 }
 // Another phone's news waits until no lesson is open here.
 function absorb(){
  const mine=inbox.filter(x=>x.me===link)
  if(!mine.length||!idle())return
  inbox=[]
  let changed=false
  for(const x of mine){changed=safely(x.p)||changed;link.seen[x.phone]=x.n}
  store()
  if(changed){saveState();Handoff.apply();render();Reading.refresh();toast('Updated with the latest from the other phone')}
 }
 function touch(wait=5000){if(!timer&&linked())timer=setTimeout(cycle,wait)}
 function wake(){if(linked()&&!document.hidden){stale=true;cycle()}}
 // Solo starts from the newest record: give a sync that is under way a moment, never longer.
 function fresh(go){
  if(!linked()||!stale||navigator.onLine===false)return false
  const once=()=>{clearTimeout(t);if(!ran){ran=true;stale=false;go()}}
  let ran=false
  const t=setTimeout(once,2500)
  waiters.push(once);cycle()
  document.querySelector('.daily-play-btn')?.setAttribute('aria-busy','true')
  return true
 }

 // ---- the parent's controls
 const grouped=code=>code.match(/.{1,5}/g).join(' ')
 const address=()=>new URL('family.html?sync#'+link.code,location.href).href
 function start(){
  if(!babaActive()||!project()||state.isTest||load())return
  link={code:random(SIZE),phone:random(12)};store();message='';render();cycle().then(()=>{if(screen==='verifier')render()})
 }
 async function find(text){
  if(!babaActive()||!project()||state.isTest)return
  const code=clean(text)
  if(!valid(code)){message='Check the code. It has 26 letters and numbers.';render();return}
  if(load()?.code===code){message='This phone is already in sync.';render();return}
  const task=modal={type:'sync_join',loading:true};render()
  try{
   const {family,key}=await keys(code),rows=[]
   for(const x of await pages(family))rows.push({...x,p:await page(family,key,x.phone)})
   found={code,rows};task.loading=false
   if(!rows.length)task.problem='No progress was found for this code.'
  }catch(e){task.loading=false;task.problem=explain(e)}
  if(modal===task)render()
 }
 function combine(){
  if(!babaActive()||modal?.type!=='sync_join'||!found?.rows.length)return
  if(!ProgressSafe.beforeChange(PRE_RESTORE_KEY)){modal.problem='There was no room for a safety copy. Nothing changed.';render();return}
  load()
  link={code:found.code,phone:random(12),seen:{}}
  for(const x of found.rows){safely(x.p);link.seen[x.phone]=x.n}
  store();found=null;modal=null;saveState();Handoff.apply();message='✓ Both records are now one.';render()
  cycle().then(()=>{if(screen==='verifier')render()})
 }
 async function stop(){
  if(!babaActive()||!load()||!confirm('Stop syncing on this phone? Its progress stays here. Its cloud copy is deleted.'))return
  const me=link,at=owner
  localStorage.removeItem(slot(at));link=null
  try{const {family}=await keys(me.code);await commit([{delete:nameOf(family,me.phone)}]);message='Sync is off on this phone.'}
  catch{message='Sync is off on this phone. The cloud copy could not be deleted while offline.'}
  render()
 }
 async function copy(){
  try{await navigator.clipboard.writeText(address());message='✓ Link copied. Now send it to the other phone.'}catch{message='Copy the code below instead.'}
  render()
 }
 function side(p){return 'With Baba: Chapter '+(Number(p.ch)||1)+', '+(Number(p.round)||0)+' turns · Solo: '+(Number(p.solo)||0)+' cards'}
 function menu(){
  return '<div class="modal-bg"><div class="sheet safe-tools" role="dialog" aria-label="Combine progress"><h2>Combine progress</h2>'+
   (modal.loading?'<p>Looking for the other phone’s progress…</p>':modal.problem?'<p role="alert">'+escHtml(modal.problem)+'</p>':
   found.rows.map(x=>'<p><b>'+escHtml(String(x.p.name||'Child').slice(0,24))+', from the cloud</b><br>'+side(x.p)+'</p>').join('')+
   '<p><b>'+escHtml(state.profileName)+', on this phone</b><br>'+side({ch:state.reading?.ch,round:state.reading?.round,solo:ProgressSafe.count(state)})+'</p>'+
   '<p>Nothing is lost. Both are kept, and a safety copy is saved first.</p><button class="btn-primary" id="sync-combine" onclick="Sync.combine()">Combine them</button>')+
   '<button class="btn-sec" onclick="closeModal()">'+(modal.problem?'Close':'Cancel')+'</button></div></div>'
 }
 // One line on the home screens that always says where things stand. Tapping it opens the setup.
 function standing(){
  if(!load())return ['off','Phones are not linked yet','Set up']
  if(note&&note!=='Syncing…')return ['warn',note,'Open']
  if(!link.at)return ['wait','Connecting…','']
  if((link.phones||1)<2)return ['half','Step 1 of 2 done. Link the other phone','Next']
  return ['on',label().replace('In sync','Phones in sync'),'']
 }
 const inside=()=>{const [kind,text,go]=standing();return '<span>'+({on:'✓',half:'✓',off:'○',wait:'…',warn:'!'})[kind]+'</span><b>'+escHtml(text)+'</b>'+(go?'<em>'+go+' ›</em>':'')}
 function badge(){
  if(!project()||state.isTest)return ''
  return '<button type="button" class="sync-badge" data-sync-badge="'+standing()[0]+'" onclick="Sync.setup()">'+inside()+'</button>'
 }
 function setup(){if(!project()||state.isTest)return;Reading.close();openAdultGate('syncSetup')}
 function reveal(){openBabaConsole();document.getElementById('sync-panel')?.scrollIntoView({block:'start'})}
 function toast(text){
  document.getElementById('sync-toast')?.remove()
  const el=document.createElement('div');el.id='sync-toast';el.setAttribute('role','status');el.textContent='✓ '+text
  document.body.append(el);setTimeout(()=>el.remove(),6000)
 }
 const mine=()=>side({ch:state.reading?.ch,round:state.reading?.round,solo:ProgressSafe.count(state)})
 const ready=()=>!load()||(link.phones||1)<2
 function panel(){
  if(!project()||state.isTest)return ''
  if(told!==message){told=message;const m=message;if(m)setTimeout(()=>{if(message===m)message=told=''},12000)}
  const said=message?'<p role="status" id="sync-message">'+escHtml(message)+'</p>':'',name=escHtml(state.profileName)
  const head=(title,tag)=>'<section class="verifier-card safe-tools" id="sync-panel"><div class="safe-line"><h2>'+title+'</h2><span>'+tag+'</span></div>'
  const paste='<input id="sync-code" aria-label="Sync code" placeholder="Paste the link or code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false">'+
   '<button class="btn-sec" id="sync-join" onclick="Sync.find(document.getElementById(\'sync-code\').value)">Find progress</button>'
  if(!load()){
   const has=ProgressSafe.meaningful(state)
   return head('Link your phones','Not linked')+said+
    (has?'<p><b>On this phone</b><br>'+mine()+'</p><p>Is this the phone you teach '+name+' from? Start here.</p><button class="btn-primary" id="sync-start" onclick="Sync.start()">Start with this phone</button>'+
     '<details'+(said?' open':'')+'><summary>I have a code from the other phone</summary>'+paste+'</details>'
    :'<p id="sync-empty"><b>This copy of the app has no progress in it.</b><br>If you expected to see lessons here, open the app the way you usually do: the same icon or the same browser.</p><p>If this is the second phone, paste the code from the first one.</p>'+paste)+'</section>'
  }
  const status='<p class="sync-status" data-sync-badge="'+standing()[0]+'">'+inside()+'</p>'
  const buttons='<div class="safe-line"><button class="btn-sec" onclick="Sync.now()">Check now</button><button class="btn-sec" onclick="Sync.stop()">Stop on this phone</button></div></section>'
  const share='<p id="sync-shown">'+grouped(link.code)+'</p><button class="btn-primary" id="sync-copy" onclick="Sync.copy()">Copy link</button>'
  const how='<p>Send the link only to '+name+'’s phone and open it there. If he uses a home-screen icon, open the app from the icon, tap <b>Set up</b>, and paste the link.</p>'
  if(!link.at)return head('Link your phones','Step 1 of 2')+status+said+buttons
  if((link.phones||1)<2)return head('Link your phones','Step 2 of 2')+'<p class="sync-done">✓ This phone is saved in the cloud</p>'+said+'<h3>Now '+name+'’s phone</h3>'+how+share+
   '<p id="sync-waiting" role="status">Waiting for the other phone… Keep this page open and it will tell you.</p>'+buttons
  const qr=qrcode(0,'M');qr.addData(address());qr.make()
  return head('Phones linked',name)+status+said+'<p>Nothing more to do. Each lesson and Solo practice is shared by itself.</p>'+
   '<details><summary>Add another phone</summary>'+how+'<p>Anyone with the code can see this record.</p><div id="sync-qr">'+qr.createSvgTag(4,4)+'</div>'+share+'</details>'+buttons
 }
 function now(){say('Syncing…');cycle()}
 // A restored file is older news. Date its cards by their own history so it cannot undo the other phone.
 function restored(){
  owner=''
  for(const id of Object.keys(profileStore.profiles))try{
   const v=JSON.parse(localStorage.getItem(slot(id))||'null')
   if(v){delete v.stamps;delete v.seen;localStorage.setItem(slot(id),JSON.stringify(v))}
  }catch{}
 }
 function boot(){
  if(!project())return
  const code=clean(location.hash)
  if(/^#sync=/i.test(location.hash)&&valid(code)){
   history.replaceState(null,'',location.pathname+location.search)
   join=code;openAdultGate('syncJoin')
  }
  document.addEventListener('visibilitychange',()=>{document.hidden?linked()&&cycle():wake()})
  window.addEventListener('online',wake)
  setInterval(()=>{if(!document.hidden)cycle()},60000)
  // While Baba waits on the setup page, look often, so the good news shows at once.
  setInterval(()=>{if(!document.hidden&&screen==='verifier'&&linked()&&link.at&&link.phones<2)cycle()},4000)
  wake()
 }
 const offered=()=>{const c=join;join=null;openBabaConsole();if(c)find(c)}
 return {badge,setup,reveal,ready,quiet,touch,fresh,boot,offered,panel,menu,start,find,combine,stop,copy,now,restored,label,absorb,flush:()=>linked()&&cycle(),get on(){return linked()}}
})()
