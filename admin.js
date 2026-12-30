// Admin's part of the parent's page: who is asking, the families, and helping one that is stuck.
// The password is typed once on a phone. A link in the asking parent's own message lets them in with one tap.
const Admin=(()=>{
 const EMAIL='baba@alif.admin',V=Vault,{esc}=Account
 let asks=[],fams=[],one=null,kids=null,at=0,own='',undo=null,want='',busy=false
 const plural=(n,w,many=w+'s')=>n+' '+(n===1?w:many)
 const ago=t=>{const m=Math.floor((Date.now()-t)/6e4);return !t?'never':m<60?'just now':m<1440?plural(Math.floor(m/60),'hour')+' ago':plural(Math.floor(m/1440),'day')+' ago'}
 const last=f=>Math.max(0,...f.phones.map(p=>p.at)),old=p=>p.v&&p.v<Update.VERSION
 const problem=e=>e.status===403?'The database refused. Check that the new rules are published.':'Could not reach the cloud. Check your internet and try again.'
 const stop=t=>{const e=new Error(t);e.say=t;throw e}
 const on=()=>V.owns()
 async function load(){
  const [q,f,k]=await Promise.all([V.list('ask'),V.list('fam'),V.list('key')]),key=new Map(k.map(x=>[x.id,x]))
  asks=q.filter(x=>x.status==='wait'&&x.name).sort((x,y)=>x.at-y.at)
  fams=(await Promise.all(f.map(async x=>({...key.get(x.id),...x,code:key.get(x.id)?.code||x.code,name:key.get(x.id)?.name||x.parent||'A family',phones:await V.list('fam/'+x.id+'/m')})))).sort((x,y)=>last(y)-last(x))
  at=Date.now()
 }
 const enter=(id,code,name)=>[V.set('fam/'+id,{status:'ok',at:Date.now()}),V.set('key/'+id,{code,name,at:Date.now()})]
 // Admin's own family, and those he set up for others before, come in by themselves. The first is remembered, so the password alone finds it again.
 async function bring(){
  const a=Account.get();if(!a||a.child||a.wait)return
  own=(await Account.slow(a.code)).family;let some=false
  if((await V.read('key/admin'))?.code!==a.code)await V.commit([V.set('key/admin',{code:a.code})])
  for(const x of [{code:a.code,name:Account.names()},...(a.made||[]).map(m=>({code:m.code,name:m.parent||'A family'}))]){
   const {family:id}=await Account.slow(x.code),mark='alif.brought.'+id.slice(0,12)
   if(fams.some(f=>f.id===id&&f.status==='ok')||id!==own&&localStorage.getItem(mark))continue                     // removed on purpose stays removed
   await V.commit([...enter(id,x.code,x.name),...asks.filter(q=>q.fam===id).map(q=>V.del('ask/'+q.id))]);localStorage.setItem(mark,'1');some=true
  }
  if(some)await load()
 }
 /** Reads everything, at most every 20 seconds. */
 async function look(now){
  if(!on()||busy||!now&&Date.now()-at<2e4)return
  busy=true;try{await load();await bring();if(want){const id=want;want='';await admitOne(id)}}catch(e){Door.tell(e.say||problem(e))}finally{busy=false}
  Door.redraw()
 }
 async function admitOne(id){
  const q=await V.read('ask/'+id);if(!q)return Door.tell('That link was already used.')
  await V.commit([...enter(q.fam,q.code,q.name),V.set('fam/'+q.fam+'/m/'+q.id,{at:Date.now(),v:0,who:'parent',kind:'',err:''}),V.del('ask/'+q.id)])
  undo=q;await load();Door.tell(q.name+(/ and /.test(q.name)?' are in.':' is in.'))
 }
 const row=(name,line,right)=>'<div class="d-head"><span class="d-who"><b>'+esc(name)+'</b><span>'+line+'</span></span>'+right+'</div>'
 const b=(act,text,cls='',more='')=>'<button type="button" class="'+cls+'" data-door="'+act+'" '+more+'>'+text+'</button>'
 /** Below admin's own children. */
 function part(){
  if(!on())return ''
  return b('invite','Invite a family','d-line')+fams.filter(f=>f.id!==own&&f.id!==undo?.fam).map(f=>'<button type="button" class="d-card d-open" data-door="fam" data-id="'+f.id+'"><b>'+esc(f.name)+'</b><span>'+(f.status==='ok'?f.phones.length?'Here '+ago(last(f)):'Not opened yet':'Paused')+(f.phones.some(p=>p.err)?' · Something went wrong':'')+'</span></button>').join('')
 }
 /** Above them: whoever is asking, and whoever was just let in. */
 function top(){
  if(!on())return ''
  return (undo&&fams.some(f=>f.id===undo.fam)?'<section class="d-card">'+row(undo.name,'Just joined',b('undo','Undo','d-small'))+'</section>':'')+asks.filter(q=>q.fam!==own).map(q=>'<section class="d-card d-asks">'+row(q.name,'Wants to join','')+'<div class="d-row">'+b('letin','Let in','d-main','data-id="'+esc(q.id)+'"')+b('no','No','d-small','data-id="'+esc(q.id)+'"')+'</div></section>').join('')
 }
 const views={
  rules:()=>'<h1>Not ready yet</h1><p>The new database rules are not in place. Paste them in Firebase: Firestore Database, Rules, Publish.</p>'+b('adminagain','Check again','d-go'),
  password:()=>'<h1>Admin</h1>'+(want?'<p>Your password, then they’re in.</p>':'')+'<form data-form="password"><input type="email" name="email" value="'+EMAIL+'" autocomplete="username" hidden><input type="password" name="password" aria-label="Password" placeholder="Password" autocomplete="current-password" required>'+Door.note()+'<button class="d-go"'+(busy?' disabled':'')+'>'+(busy?'Opening…':'Open')+'</button></form>',
  fam:()=>{const f=one;return '<h1>'+esc(f.name)+'</h1>'+Door.note()+
   '<section class="d-card">'+(kids===null?'<span>Loading…</span>':kids.map(k=>'<span><b>'+esc(k.name)+'</b> '+({read:'Reading',quran:'Memorizing',both:'Reading and Memorizing'})[k.does]+'</span>').join('')||'<span>Their phone has not opened yet.</span>')+
   f.phones.sort((x,y)=>y.at-x.at).map(p=>'<span>'+esc((p.who==='child'?'Child’s ':'Parent’s ')+(p.kind||'phone'))+', '+ago(p.at)+(old(p)?', older version':'')+'</span>'+(p.err?'<code>'+esc(p.err)+'</code>':'')).join('')+'</section>'+
   b('famlink','Send their link again','d-line',f.code?'':'disabled')+b('save','Save a copy','d-line')+b('pause',f.status==='ok'?'Pause':'Let them back in','d-line')+b('remove','Remove','d-plain d-red')+b('parent','Back','d-plain')}
 }
 async function work(f,done){if(busy)return;busy=true;Door.tell('');try{await f();if(done)Door.tell(done)}catch(e){Door.tell(e.say||problem(e))}busy=false;Door.redraw()}
 // ---- a family's whole record in one file
 async function collect(f){
  const k=await Account.slow(f.code),shelves=[{shelf:k.family,key:k.key,kind:'family'}],{a}=await Account.fetchPage(f.code,true)
  for(const x of a?.kids||[])for(const kind of ['alif','hifz','kid']){const y=await V.keys(x.sync,kind);shelves.push({shelf:y.family,key:y.key,kind,sync:x.sync})}
  const pages=[]
  for(const s of shelves)for(const p of await V.pages(s.shelf,true))pages.push({shelf:s.shelf,kind:s.kind,sync:s.sync,phone:p.phone,n:p.n,body:await V.page(s.shelf,s.key,p.phone)})
  return {shelves,pages,copy:{app:'alif-to-ayah family',v:1,at:new Date().toISOString(),name:f.name,code:f.code,pages}}
 }
 async function hand(copy){
  const name='alif-to-ayah '+copy.name.replace(/[^\p{L}\p{N} _-]/gu,'')+' '+copy.at.slice(0,10)+'.json',file=new File([JSON.stringify(copy)],name,{type:'application/json'})
  if(navigator.standalone&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]});return}catch{stop('The copy was not saved, so nothing was changed.')}}
  const l=document.createElement('a');l.href=URL.createObjectURL(file);l.download=name;l.click();setTimeout(()=>URL.revokeObjectURL(l.href),6e4)
 }
 async function restore(text){
  let c;try{c=JSON.parse(text)}catch{}
  if(c?.app!=='alif-to-ayah family'||!/^[0-9A-Z]{8}$/.test(c.code)||!Array.isArray(c.pages))stop('That isn’t a copy of a family.')
  const {family:id,key}=await Account.slow(c.code);await V.commit(enter(id,c.code,String(c.name||c.parent||'A family').slice(0,60)))
  for(const p of c.pages){
   const k=p.kind==='family'?{family:id,key}:await V.keys(p.sync,p.kind)
   if(!await V.read('f/'+k.family))await V.commit([V.set('f/'+k.family,{fam:id})])
   const now=(await V.pages(k.family,true)).find(x=>x.phone===p.phone);if(now&&now.n>=p.n)continue                // what is there is newer
   await V.put(k.family,k.key,p.phone,p.n+1,p.body)
  }
 }
 async function close(f,pages=[],shelves=[]){
  const w=[...pages.map(p=>V.del('f/'+p.shelf+'/p/'+p.phone)),...shelves.map(s=>V.del('f/'+s.shelf)),...f.phones.map(p=>V.del('fam/'+f.id+'/m/'+p.id)),V.del('key/'+f.id),V.del('fam/'+f.id)]
  while(w.length)await V.commit(w.splice(0,10))
 }
 const id=e=>e.dataset.id
 const taps={
  invite(){Door.send('Alif to Ayah: learn to read Arabic and memorize the Quran.\n\n'+new URL('./',location.href).href)},
  letin(e){work(()=>admitOne(id(e)))},
  no(e){const q=asks.find(q=>q.id===id(e));work(async()=>{await V.commit([V.set('ask/'+q.id,{status:'no'},{only:true})]);await load()})},
  undo(){const q=undo;undo=null;work(async()=>{await V.commit([V.set('ask/'+q.id,{fam:q.fam,code:q.code,name:q.name,at:q.at,status:'no'})]);await close(fams.find(f=>f.id===q.fam));await load()},'Undone.')},
  fam(e){one=fams.find(f=>f.id===id(e));kids=null;Door.draw('fam');const f=one;Account.fetchPage(f.code,true).then(async({a})=>{kids=(a?.kids||[]).filter(k=>!k.gone);const name=Account.names(kids);if(name&&name!==f.name){f.name=name;await V.commit([V.set('key/'+f.id,{code:f.code,name,at:Date.now()})])}},()=>{kids=[]}).then(()=>one===f&&Door.redraw()).catch(()=>{})},
  famlink(){Door.send('Alif to Ayah. This link is yours alone. It opens your page.\n\n'+Account.link(one))},
  save(){work(async()=>hand((await collect(one)).copy),'Saved. Keep it private: it can open their page.')},
  pause(){const f=one,to=f.status==='ok'?'pause':'ok';work(async()=>{await V.commit([V.set('fam/'+f.id,{status:to},{only:true})]);f.status=to},to==='ok'?'They are back in.':'Paused. Nothing is deleted.')},
  remove(){const f=one;if(!confirm('Remove '+f.name+'? A copy is saved on this phone first. Then their records in the cloud are deleted.'))return
   work(async()=>{const c=await collect(f);await hand(c.copy);await close(f,c.pages,c.shelves);localStorage.setItem('alif.brought.'+f.id.slice(0,12),'1');await load();one=null;Door.draw('parent')},'Removed. The copy can bring them back.')},
  adminagain(){location.reload()},adminout(){V.disown();asks=fams=[];at=0;Door.draw('parent')}
 }
 async function password(word){
  busy=true;Door.tell('');Door.redraw()
  try{await V.own(EMAIL,word);busy=false;return settle()}
  catch(x){busy=false;const y=x.why||'';Door.tell(/INVALID|NOT_FOUND|MISSING/.test(y)?'That password isn’t right.':/TOO_MANY/.test(y)?'Too many tries. Wait a few minutes.':/NOT_ALLOWED/.test(y)?'Email/Password sign-in is off in Firebase.':problem(x));Door.redraw()}
 }
 // After the password: admin's own page, wherever it was kept.
 async function settle(){
  Door.draw('wait');await new Promise(r=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',r,{once:true}):r())
  if(!Account.get()||Account.get().child&&!Account.lent()){let k=null;try{k=await V.read('key/admin')}catch(e){Door.draw('password');Door.tell(problem(e));return Door.redraw()}
   if(first)await Account.join(first,Door.here());else if(k)await Account.join({code:k.code,parent:true},Door.here())
   if(!Account.get())return Door.open('who')}
  if(Account.get().wait){try{await Account.request(Account.get());want=V.uid()}catch{}}
  Account.back();Account.say('parent');history.replaceState(null,'',location.pathname);Account.carry();Door.open('parent')
 }
 let first=''
 /** The admin link, or a link that lets someone in. `link`: a set-up link that came with it. */
 async function start(letin='',link=''){
  want=letin||want;first=link||first
  if(!await V.guarded())return Door.draw('rules')
  if(!on()){Door.draw('password');return Door.input()}
  settle()
 }
 return {on,look,part,top,views,taps,password,start,restore:t=>work(async()=>{await restore(t);await load()},'The family is back.'),get data(){return {asks,fams,own}}}
})()
