// The page of the person who runs the app: who may come in, and helping a family that is stuck.
// A password opens it once on a phone. After that the parent's own 4-digit code does.
const Admin=(()=>{
 const EMAIL='baba@alif.admin',SEEN='alif.admin.seen',{esc}=Account,box=document.getElementById('door')
 let view='',note='',busy=false,typed='',asks=[],fams=[],one=null,kids=null,form=''
 const b=(act,text,cls='',more='')=>'<button type="button" class="'+cls+'" data-do="'+act+'" '+more+'>'+text+'</button>'
 const says=()=>note?'<p class="d-note" role="status">'+esc(note)+'</p>':''
 const ago=t=>{const m=Math.floor((Date.now()-t)/6e4);return !t?'never':m<2?'just now':m<60?m+' minutes ago':m<1440?Math.floor(m/60)+(m<120?' hour ago':' hours ago'):Math.floor(m/1440)+(m<2880?' day ago':' days ago')}
 const plural=(n,w,many=w+'s')=>n+' '+(n===1?w:many)
 const last=f=>Math.max(0,...f.phones.map(p=>p.at))
 const old=p=>p.v&&p.v<Update.VERSION
 const tabs=()=>'<nav class="d-row d-tabs">'+[['waiting','Waiting'+(asks.length?' ('+asks.length+')':'')],['families','Families'],['health','Health']].map(([v,t])=>b('tab',t,v===view?'d-main':'d-line','data-to="'+v+'"'+(v===view?' aria-current="page"':''))).join('')+'</nav>'
 const top=t=>'<h1>'+t+'</h1>'+tabs()+says()
 const foot=()=>'<div class="d-row d-mid">'+b('reload','Refresh','d-plain')+b('out','Back to the app','d-plain')+'</div>'
 const views={
  rules:()=>'<h1>One step left</h1><p>The new database rules are not in place yet. Paste them in Firebase: Firestore Database, then Rules, then Publish.</p>'+says()+b('reload','Check again','d-go')+b('out','Back to the app','d-plain'),
  password:()=>'<h1>Families</h1><p>Type the owner’s password. This phone asks for it once.</p><form data-form="password"><input type="email" name="email" value="'+EMAIL+'" autocomplete="username" hidden><input type="password" name="password" aria-label="Password" autocomplete="current-password" required>'+says()+'<button class="d-go"'+(busy?' disabled':'')+'>'+(busy?'Opening…':'Open')+'</button></form>'+b('out','Back to the app','d-plain'),
  pad:()=>'<div class="d-lock"><h1>Your code</h1><div class="d-dots" role="img" aria-label="'+typed.length+' of 4 typed">'+[0,1,2,3].map(i=>'<i class="'+(i<typed.length?'on':'')+'"></i>').join('')+'</div><p class="d-note" role="alert">'+(Account.wait()?'Wait '+Account.wait()+' seconds, then try again.':esc(note))+'</p><div class="d-keys">'+[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k=>k===''?'<span></span>':b('key',k,'','data-key="'+k+'"'+(k==='⌫'?' aria-label="Delete"':'')+(Account.wait()?' disabled':''))).join('')+'</div>'+b('out','Back to the app','d-plain')+'</div>',
  opening:()=>'<h1>Families</h1><p role="status">Opening…</p>',
  waiting:()=>top('Waiting')+(asks.map(q=>'<section class="d-card"><div class="d-head"><b>'+esc(q.parent)+'</b></div><span>'+(q.note.trim()?esc(q.note):'No note')+'</span><span>'+plural(q.kids,'child','children')+', asked '+ago(q.at)+'</span><div class="d-row">'+b('yes','Approve','d-main','data-id="'+esc(q.id)+'"')+b('no','Decline','d-small','data-id="'+esc(q.id)+'"')+'</div></section>').join('')||'<p>Nobody is waiting.</p>')+b('invite','Send the app link','d-line')+foot(),
  families:()=>top('Families')+(fams.map(f=>'<button type="button" class="d-card d-open" data-do="open" data-id="'+f.id+'"><b>'+esc(f.parent)+(f.status==='pause'?' · Paused':'')+'</b><span>'+(f.phones.length?plural(f.phones.length,'phone')+', last here '+ago(last(f)):'Approved. No phone has opened it since')+'</span></button>').join('')||'<p>No families yet.</p>')+'<label class="d-file d-plain">Put a saved copy back<input type="file" accept="application/json,.json" data-file></label>'+foot(),
  health:()=>{const ph=fams.flatMap(f=>f.phones.map(p=>({...p,f}))),late=ph.filter(old),bad={};for(const p of ph)if(p.err)(bad[p.err]||=[]).push(p)
   return top('Health')+'<section class="d-card"><b>'+(late.length||Object.keys(bad).length?'Worth a look':'All good')+'</b><span>Version '+Update.VERSION+' is live</span><span>'+plural(ph.length,'phone')+' in '+plural(fams.length,'family','families')+'</span><span>'+plural(fams.filter(f=>Date.now()-last(f)<7*864e5).length,'family','families')+' used it this week</span>'+
    '<span>'+(late.length?plural(late.length,'phone')+' on an older version. They update when the app is opened.':'Every phone has the latest version')+'</span></section>'+
    (Object.keys(bad).length?'<section class="d-card"><b>Faults</b>'+Object.entries(bad).map(([t,l])=>'<span>'+plural(l.length,'phone')+' ('+esc([...new Set(l.map(p=>p.kind||'phone'))].join(', '))+')<br><code>'+esc(t)+'</code></span>').join('')+b('copyfaults','Copy the faults','d-small')+'</section>':'<p>No faults reported.</p>')+foot()},
  family:()=>{const f=one;return '<h1>'+esc(f.parent)+'’s family</h1>'+says()+
   '<section class="d-card"><b>Children</b>'+(kids===null?'<span>Loading…</span>':kids.length?kids.map(k=>'<span>'+esc(k.name)+', '+({read:'Reading',quran:'Memorizing',both:'Reading and Memorizing'})[k.does]+'</span>').join(''):'<span>Not in the cloud yet. Their phone sends them when it opens.</span>')+'</section>'+
   '<section class="d-card"><b>Phones</b>'+(f.phones.sort((x,y)=>y.at-x.at).map(p=>'<span>'+esc((p.who==='parent'?'Parent’s ':p.who==='child'?'Child’s ':'')+(p.kind||'phone'))+', '+ago(p.at)+(old(p)?', older version':'')+'</span>').join('')||'<span>None yet</span>')+'</section>'+
   (form==='code'?'<form class="d-card" data-form="code"><b>New code for '+esc(f.parent)+'</b><input name="pin" class="d-pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="4 digits" aria-label="New code" autocomplete="off" required><button class="d-go">Save</button>'+b('close','Cancel','d-plain')+'</form>':
    form==='phone'?'<form class="d-card" data-form="phone"><b>Move to a new phone</b><span>On the new phone they open the app link and tap “My family already uses it”. Type the number it shows.</span><input name="number" class="d-big-in" inputmode="numeric" maxlength="7" placeholder="000 000" aria-label="Number on the new phone" autocomplete="off" required><button class="d-go">Let it in</button>'+b('close','Cancel','d-plain')+'</form>':
    b('code','Reset the parent’s code','d-line',kids?.length?'':'disabled')+b('phone','Move to a new phone','d-line')+b('save','Save a copy','d-line')+b('pause',f.status==='pause'?'Let them back in':'Pause this family','d-line')+b('remove','Remove this family','d-plain d-red'))+b('tab','Back to families','d-plain','data-to="families"')}
 }
 function draw(v=view){if(v!==view)note='';view=v;box.innerHTML='<main>'+views[v]()+'</main>'}
 const problem=e=>e.status===401?'Type the password again.':e.status===403?'The database refused. Check that the password account is '+EMAIL+' and the new rules are published.':'Could not reach the cloud. Check your internet and try again.'
 const S=Vault,fam=(f,o)=>S.set('fam/'+f.id,o,{only:true})
 async function load(){
  const [q,f]=await Promise.all([S.list('ask'),S.list('fam')])
  asks=q.filter(x=>x.status==='wait'&&x.parent).sort((x,y)=>x.at-y.at)
  fams=await Promise.all(f.map(async x=>({...x,phones:(await S.list('fam/'+x.id+'/m'))})))
  fams.sort((x,y)=>last(y)-last(x))
 }
 // The owner's own family, and those he set up for others before approvals, come in by themselves.
 async function bring(){
  const a=Account.get();if(!a||a.wait)return
  let some=false
  for(const x of [{code:a.code,parent:a.parent,kids:Account.kids().length},...(a.made||[])]){
   const {family:id}=await Account.slow(x.code);if(fams.some(f=>f.id===id))continue
   const seen=localStorage.getItem('alif.brought.'+id.slice(0,12));if(seen)continue                     // removed on purpose stays removed
   await S.commit([S.set('fam/'+id,{parent:x.parent,code:x.code,status:'ok',at:Date.now()}),...asks.filter(q=>q.fam===id).map(q=>S.del('ask/'+q.id))])
   localStorage.setItem('alif.brought.'+id.slice(0,12),'1');some=true
  }
  if(some)await load()
 }
 async function open(){
  if(!await S.guarded())return draw('rules')
  if(!S.owns())return draw('password')
  let ok=false;try{ok=+sessionStorage.getItem(SEEN)>Date.now()}catch{}
  if(!ok){if(Account.get()?.pin)return draw('pad');S.disown();return draw('password')}
  S.asOwner();draw('opening')
  try{await load();await bring();draw(asks.length?'waiting':'families')}
  catch(e){if(e.status===401){draw('password');note=problem(e);return draw()}draw('families');note=problem(e);draw()}
 }
 const passed=()=>{try{sessionStorage.setItem(SEEN,Date.now()+30*6e4)}catch{}}
 async function work(f,done=''){
  if(busy)return;busy=true;note='';try{await f();if(done)note=done}catch(e){note=e.say||problem(e)}busy=false;draw()
 }
 const stop=t=>{const e=new Error(t);e.say=t;throw e}
 // ---- a family's whole record in one file
 async function collect(f){
  const k=await Account.slow(f.code),shelves=[{shelf:k.family,key:k.key,kind:'family'}],{a}=await Account.fetchPage(f.code)
  for(const x of a?.kids||[])for(const kind of ['alif','hifz']){const y=await S.keys(x.sync,kind);shelves.push({shelf:y.family,key:y.key,kind,sync:x.sync})}
  const out=[]
  for(const s of shelves)for(const p of await S.pages(s.shelf))out.push({shelf:s.shelf,kind:s.kind,sync:s.sync,phone:p.phone,n:p.n,body:await S.page(s.shelf,s.key,p.phone)})
  return {shelves,pages:out,copy:{app:'alif-to-ayah family',v:1,at:new Date().toISOString(),parent:f.parent,code:f.code,pages:out}}
 }
 async function hand(copy){
  const name='alif-to-ayah '+copy.parent.replace(/[^\p{L}\p{N} _-]/gu,'')+' '+copy.at.slice(0,10)+'.json',file=new File([JSON.stringify(copy)],name,{type:'application/json'})
  if(navigator.standalone&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch{stop('The copy was not saved, so nothing was changed.')}}
  const l=document.createElement('a');l.href=URL.createObjectURL(file);l.download=name;l.click();setTimeout(()=>URL.revokeObjectURL(l.href),6e4)
 }
 async function restore(text){
  let c;try{c=JSON.parse(text)}catch{}
  if(c?.app!=='alif-to-ayah family'||!/^[0-9A-Z]{8}$/.test(c.code)||!Array.isArray(c.pages))stop('That isn’t a copy of a family.')
  const {family:id,key}=await Account.slow(c.code)
  await S.commit([S.set('fam/'+id,{parent:String(c.parent).slice(0,24),code:c.code,status:'ok',at:Date.now()})])
  for(const p of c.pages){
   const k=p.kind==='family'?{family:id,key}:await S.keys(p.sync,p.kind)
   if(!await S.read('f/'+k.family))await S.commit([S.set('f/'+k.family,{fam:id})])
   const now=(await S.pages(k.family)).find(x=>x.phone===p.phone);if(now&&now.n>=p.n)continue                // what is there is newer
   await S.put(k.family,k.key,p.phone,p.n+1,p.body)
  }
 }
 const chosen=e=>asks.find(q=>q.id===e.dataset.id)
 const acts={
  key(e){if(Account.wait())return;const k=e.dataset.key;note='';typed=k==='⌫'?typed.slice(0,-1):(typed+k).slice(0,4);if(typed.length<4)return draw()
   const x=Account.whose(typed);typed='';if(x==='parent'){passed();return open()}note='That isn’t the parent’s code.';draw()},
  tab(e){form='';one=null;draw(e.dataset.to)},out(){location.href='index.html'},reload(){open()},close(){form='';draw()},code(){form='code';draw()},phone(){form='phone';draw()},
  yes(e){const q=chosen(e);work(async()=>{await S.commit([S.set('fam/'+q.fam,{parent:q.parent,code:q.code,status:'ok',at:Date.now()}),S.set('fam/'+q.fam+'/m/'+q.id,{at:Date.now(),v:0,who:'parent',kind:'',err:''}),S.del('ask/'+q.id)]);await load()},q.parent+' is in. Their phone opens by itself.')},
  no(e){const q=chosen(e);if(confirm('Decline '+q.parent+'?'))work(async()=>{await S.commit([S.set('ask/'+q.id,{status:'no'},{only:true})]);await load()},'Declined.')},
  open(e){one=fams.find(f=>f.id===e.dataset.id);kids=null;form='';draw('family');const f=one;Account.fetchPage(f.code).then(({a})=>{kids=(a?.kids||[]).filter(k=>!k.gone)},()=>{kids=[]}).then(()=>one===f&&!form&&draw())},
  save(){work(async()=>hand((await collect(one)).copy),'Copy saved. It holds the family’s codes, so keep it private.')},
  pause(){const f=one,to=f.status==='pause'?'ok':'pause';if(to==='pause'&&!confirm('Pause '+f.parent+'’s family? Their phones stop opening the app. Nothing is deleted.'))return;work(async()=>{await S.commit([fam(f,{status:to})]);f.status=to},to==='pause'?'Paused.':'They are back in.')},
  remove(){const f=one;if(!confirm('Remove '+f.parent+'’s family? A copy is saved to this phone first. Then their records in the cloud are deleted.'))return
   work(async()=>{const c=await collect(f);await hand(c.copy);const w=[...c.pages.map(p=>S.del('f/'+p.shelf+'/p/'+p.phone)),...c.shelves.map(s=>S.del('f/'+s.shelf)),...f.phones.map(p=>S.del('fam/'+f.id+'/m/'+p.id)),S.del('fam/'+f.id)]
    while(w.length)await S.commit(w.splice(0,10));await load();one=null;view='families'},'Removed. The copy can bring them back.')},
  invite(){const url=new URL('./',location.href).href,text='Alif to Ayah: learn to read Arabic and memorize the Quran.\n\n'+url+'\n\nOpen it, tap “I’m a parent. Start here”, and I’ll let you in.';(navigator.share?navigator.share({text}):navigator.clipboard.writeText(text).then(()=>{note='Copied. Paste it in a message.';draw()})).catch(()=>{})},
  copyfaults(){navigator.clipboard.writeText('Version '+Update.VERSION+'\n'+[...new Set(fams.flatMap(f=>f.phones).filter(p=>p.err).map(p=>'v'+p.v+' '+p.kind+': '+p.err))].join('\n')).then(()=>{note='Copied.';draw()}).catch(()=>{})}
 }
 box.onclick=e=>{const t=e.target.closest('[data-do]');if(t&&!t.disabled&&!busy)acts[t.dataset.do](t)}
 box.onchange=async e=>{const f=e.target.matches('[data-file]')&&e.target.files[0];if(f){const t=await f.text();work(async()=>{await restore(t);await load()},'The family is back.')}}
 box.onsubmit=e=>{
  e.preventDefault();const d=new FormData(e.target),kind=e.target.dataset.form
  if(kind==='password')return (async()=>{
   if(busy)return;const word=d.get('password');busy=true;draw()
   try{await S.own(EMAIL,word);busy=false;passed();open()}
   catch(x){busy=false;note=/INVALID|NOT_FOUND|MISSING/.test(x.why||'')?'That password isn’t right.':/TOO_MANY/.test(x.why||'')?'Too many tries. Wait a few minutes.':/NOT_ALLOWED/.test(x.why||'')?'Email/Password sign-in is off in Firebase.':problem(x);draw()}
  })()
  if(kind==='code'){const pin=d.get('pin'),f=one;return work(async()=>{
   const {a}=await Account.fetchPage(f.code);if(!a)stop('This family has nothing in the cloud yet.')
   if(a.kids.some(k=>!k.gone&&k.pin===pin))stop('A child in this family has that code. Choose another.')
   await Account.send({...a,pin,t:Date.now()});form=''},'New code saved. Tell '+f.parent+'. It works the next time their phone is online.')}
  if(kind==='phone'){const n=String(d.get('number')).replace(/\D/g,''),f=one;return work(async()=>{const why=n.length===6?await Account.addPhone(n,f.code,true):'The number has 6 digits.';if(why)stop(why);form='';await load();one=fams.find(x=>x.id===f.id)},'That phone is in.')}
 }
 open()
 return {get view(){return view},get data(){return {asks,fams}}}
})()
