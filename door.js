// The front page: who is learning, and the parent's family page. Drawn over the app until a child is chosen.
const Door=(()=>{
 const WHAT={read:'Reading',quran:'Memorizing',both:'Reading and Memorizing'},{esc}=Account
 let box,view='',inApp=false,form=null,note='',working=false,then=null
 const b=(act,text,cls='',more='')=>'<button type="button" class="'+cls+'" data-door="'+act+'" '+more+'>'+text+'</button>'
 const says=()=>note?'<p class="d-note" role="alert">'+esc(note)+'</p>':''
 const pick=does=>'<select name="does" aria-label="What will they learn?">'+Object.entries(WHAT).map(([k,t])=>'<option value="'+k+'"'+(k===does?' selected':'')+'>'+t+'</option>').join('')+'</select>'
 const line=(k={})=>'<div class="d-kid" data-from="'+esc(k.id||'')+'"><input name="kid" aria-label="Child’s name" placeholder="Child’s name" maxlength="24" autocomplete="off" value="'+esc(k.name||'')+'">'+pick(k.does||'read')+'</div>'
 const hifz=()=>{try{return JSON.parse(localStorage.getItem('alif.hifz.v1')||'null')?.learners||[]}catch{return []}}
 // Children who already have progress on this phone from before accounts.
 function here(){
  const out=[]
  if(typeof profileStore==='object')for(const [id,p] of Object.entries(profileStore.profiles))if(!p.isTest&&ProgressSafe.meaningful(p))out.push({id,name:p.profileName,does:'read',sync:Sync.codeOf(id)})
  for(const l of hifz()){const k=out.find(x=>x.name.toLowerCase()===l.name.toLowerCase());if(k)k.does='both';else out.push({id:l.id,name:l.name,does:'quran'})}
  return out
 }
 const views={
  who:()=>'<h1>Who’s learning?</h1>'+Account.kids().map(k=>b('kid','<b>'+esc(k.name)+'</b><span>'+WHAT[k.does]+'</span>','d-big '+(k.does==='quran'?'gold':''),'data-id="'+esc(k.id)+'"')).join('')+
   (Account.kids().length?'':'<p>No children yet. Add them on the parent page.</p>')+b('parent',esc(Account.parent())+'’s page','d-plain'),
  both:()=>'<h1>'+esc(Account.chosen()?.name)+'</h1>'+b('read','<b>Reading</b><span>Learn to read Arabic</span>','d-big')+b('quran','<b>Memorizing</b><span>Learn the Quran by heart</span>','d-big gold')+b('who','Back','d-plain'),
  start:()=>'<h1>Alif to Ayah</h1>'+here().map(k=>b('old','<b>'+esc(k.name)+'</b><span>Carry on · '+WHAT[k.does==='both'?'read':k.does]+'</span>','d-big '+(k.does==='quran'?'gold':''),'data-id="'+esc(k.id)+'" data-does="'+k.does+'"')).join('')+
   (here().some(k=>k.does!=='read')?'':b('try','<b>Memorizing</b><span>Learn the Quran by heart. No code needed</span>','d-big gold'))+
   '<form data-form="signin"><label>Family code<input name="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX" required></label>'+says()+'<button class="d-go"'+(working?' disabled':'')+'>'+(working?'Opening…':'Open my family')+'</button></form>'+b('make','Make a family account','d-plain'),
  make:()=>'<h1>'+(form.other?'Account for another family':'Your family')+'</h1><form data-form="make"><label>Parent’s name<input name="parent" maxlength="24" autocomplete="off" required placeholder="Baba, Mama, Hooyo…" value="'+esc(form.parent)+'"></label>'+
   '<fieldset><legend>Children</legend>'+form.kids.map(line).join('')+b('more','+ Add a child','d-small')+'</fieldset>'+says()+'<button class="d-go"'+(working?' disabled':'')+'>'+(working?'Making it…':'Make the account')+'</button></form>'+b(form.other?'parent':'home','Cancel','d-plain'),
  made:()=>'<h1>'+(form.other?esc(form.a.parent)+'’s family is ready':'Your family is ready')+'</h1><p>'+(form.other?'Send them this code. It opens their children, and their parent page.':'This is your family code. Enter it on each phone. Keep it from the children: it opens your page.')+'</p><p class="d-code">'+Account.show(form.a.code)+'</p>'+
   says()+b('share',form.other?'Send it':'Send it to my other phone','d-go')+b(form.other?'parent':'who',form.other?'Done':'Go on','d-plain'),
  ask:()=>'<h1>'+esc(Account.parent())+'’s page</h1><form data-form="unlock"><label>Family code<input name="code" type="password" autocomplete="off" maxlength="12" required></label><label class="d-check"><input type="checkbox" name="own">This is my phone. Don’t ask again here.</label>'+says()+'<button class="d-go">Open</button></form>'+b(inApp?'close':'who','Back','d-plain'),
  parent:()=>{const a=Account.get();return '<h1>'+esc(a.parent)+'’s page</h1>'+
   Account.kids().map(k=>'<div class="d-card"><div><b>'+esc(k.name)+'</b><span>'+WHAT[k.does]+'</span></div>'+
    (k.does!=='quran'?b('see',k.does==='both'?'Reading progress':'See progress','d-small','data-id="'+esc(k.id)+'" data-to="read"'):'')+(k.does!=='read'?b('see',k.does==='both'?'Memorizing progress':'See progress','d-small','data-id="'+esc(k.id)+'" data-to="quran"'):'')+b('edit','Edit','d-small','data-id="'+esc(k.id)+'"')+'</div>').join('')+
   b('add','+ Add a child','d-plain')+
   '<div class="d-card"><div><b>Family code</b><span class="d-code">'+Account.show(a.code)+'</span></div>'+b('sharemine','Send','d-small')+'</div>'+(a.dirty?'<p class="d-note">Not in the cloud yet. Other phones can use the code once this phone is online.</p>':'')+says()+
   '<details><summary>Other families</summary>'+(a.made||[]).map(m=>'<div class="d-card"><div><b>'+esc(m.parent)+'</b><span class="d-code">'+Account.show(m.code)+'</span></div>'+b('sharemade','Send','d-small','data-code="'+esc(m.code)+'"')+'</div>').join('')+b('other','Make an account for another family','d-small')+'</details>'+
   '<details><summary>This phone</summary><p>App version '+Update.VERSION+'</p>'+b('update','Check for a new version','d-small')+(a.own?b('ask-again','Ask for the code on this phone','d-small'):'')+b('leave','Take this family off this phone','d-small')+'</details>'+b('who','Done','d-go')},
  edit:()=>'<h1>'+(form.id?'Edit '+esc(form.name):'Add a child')+'</h1><form data-form="edit">'+line(form)+says()+'<button class="d-go">Save</button></form>'+(form.id?b('gone','Remove from the family','d-plain'):'')+b('parent','Cancel','d-plain')
 }
 function draw(v=view){
  if(v!==view)note=''
  if(v==='parent'&&!Account.unlocked()){then=()=>draw('parent');v='ask'}
  view=v
  if(!box){box=document.createElement('section');box.id='door';box.setAttribute('aria-label','Alif to Ayah');document.body.append(box);box.onclick=tap;box.onsubmit=submit}
  box.innerHTML='<main>'+views[v]()+'</main>'
 }
 const home=()=>Account.get()?'who':'start'
 function open(v){Reading?.close?.();stopSpeech?.();draw(v||home());box.scrollTop=0;fresh()}
 const fresh=()=>Account.refresh().then(x=>{if(x&&box&&['who','parent'].includes(view)&&!note)draw()})
 function shut(){box?.remove();box=null;view='';inApp=false}
 const quran=(id,parent)=>{Account.choose(id);location.href='memorize.html?kid='+encodeURIComponent(id)+(parent?'&parent':'')}
 // The lessons load behind this page. A quick tap waits for them.
 const loaded=f=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',f,{once:true}):f()
 function read(id,after){Account.choose(id);loaded(()=>{if(seat(id)){shut();after?.()}else{note='This child’s progress could not be opened. Close the app and open it again.';draw(home())}})}
 /** Puts the child's own record in front, joining it to progress this phone already had under that name. */
 function seat(id){
  const k=Account.kids().find(x=>x.id===id),all=profileStore.profiles
  if(!k||ProgressSafe.problem)return !!k
  if(!Object.hasOwn(all,id)){
   const taken=new Set(Account.kids().map(x=>x.id)),old=Object.keys(all).find(x=>!taken.has(x)&&!all[x].isTest&&!all[x].seated&&ProgressSafe.meaningful(all[x])&&all[x].profileName.trim().toLowerCase()===k.name.toLowerCase())
   if(old){
    if(!ProgressSafe.beforeChange(PRE_RESTORE_KEY))return false
    all[id]=all[old];delete all[old]
    const link=localStorage.getItem('alif.sync.'+old);if(link){localStorage.setItem('alif.sync.'+id,link);localStorage.removeItem('alif.sync.'+old)}
   }else all[id]=makeEmptyChildState(k.name,'🌙',Account.parent())
  }
  all[id].profileName=k.name;all[id].parentLabel=Account.parent();all[id].seated=true
  Sync.adopt(id,k.sync)
  for(const x of Object.keys(all))if(x!==id&&!all[x].isTest&&!ProgressSafe.meaningful(all[x])&&!Account.kids().some(q=>q.id===x))delete all[x]
  switchChildProfile(id);Handoff.apply();render();Reading.refresh();Sync.wake()
  return true
 }
 const link=()=>new URL('index.html',location.href).href
 async function share(a,mine){
  const text=(mine?'':'Assalāmu ʿalaykum! Your family’s account for Alif to Ayah is ready.\n\n')+'1. Open '+link()+'\n2. Add it to your Home Screen, and open it from there.\n3. Enter this code: '+Account.show(a.code)+'\n\n'+(mine?'':'The code also opens your parent page, where you can add or change the children. Keep it from the kids.')
  try{if(navigator.share)await navigator.share({text:text.trim()});else{await navigator.clipboard.writeText(text.trim());note='Copied. Paste it in a message.';draw()}}catch{}
 }
 const taps={
  who(){inApp=false;draw('who')},close(){then=null;shut()},home(){draw(home())},start(){draw('start')},
  kid(e){const k=Account.kids().find(x=>x.id===e.dataset.id);if(!k)return;Account.choose(k.id);k.does==='read'?read(k.id):k.does==='quran'?quran(k.id):draw('both')},
  read(){read(Account.chosen().id)},quran(){quran(Account.chosen().id)},
  old(e){const id=e.dataset.id;if(e.dataset.does==='quran')return location.href='memorize.html?kid='+encodeURIComponent(id);try{sessionStorage.setItem('alif.door','reading')}catch{} switchChildProfile(id);shut()},
  try(){location.href='memorize.html?try'},
  make(){loaded(()=>{const k=here();form={parent:k.length?'Baba':'',kids:k.length?k:[{}]};draw('make')})},
  other(){form={other:true,parent:'',kids:[{}]};draw('make')},
  more(){hold();form.kids.push({});draw();box.querySelectorAll('[name=kid]')[form.kids.length-1].focus()},
  share(){share(form.a,!form.other)},sharemine(){share(Account.get(),true)},sharemade(e){share({code:e.dataset.code})},
  parent(){draw('parent')},add(){form={does:'read'};draw('edit')},edit(e){form={...Account.kids().find(k=>k.id===e.dataset.id)};draw('edit')},
  gone(){if(!confirm('Remove '+form.name+' from the family? Progress already on a phone is not erased.'))return;const id=form.id;Account.change(a=>{const k=a.kids.find(x=>x.id===id);k.gone=true;k.t=Date.now()});draw('parent')},
  see(e){const id=e.dataset.id;e.dataset.to==='quran'?quran(id,true):read(id,()=>openAdultGate('verifier'))},
  'ask-again'(){Account.keep({...Account.get(),own:false});draw('who')},
  async update(){const found=await Update.check();if(!found){note='You have the latest version.';draw()}},
  leave(){if(!confirm('Take this family off this phone? Progress stays in the cloud, and the code brings it back.'))return;Account.leave();draw('start')}
 }
 const tap=e=>{const t=e.target.closest('[data-door]');if(t){note='';taps[t.dataset.door](t)}}
 // Keeps what was typed when the form is drawn again.
 function hold(){form.parent=box.querySelector('[name=parent]')?.value??form.parent;form.kids=[...box.querySelectorAll('.d-kid')].map((d,i)=>({...form.kids[i],name:d.querySelector('input').value,does:d.querySelector('select').value}))}
 async function submit(e){
  e.preventDefault();if(working)return
  const d=new FormData(e.target),kind=e.target.dataset.form;note=''
  if(kind==='signin'){
   working=true;const code=d.get('code');draw();note=await Account.signIn(code);working=false
   if(!note)return draw('who')
   draw();const i=box.querySelector('[name=code]');i.value=code;return
  }
  if(kind==='unlock'){
   if(!Account.unlock(d.get('code'),!!d.get('own'))){note='That isn’t the family code.';return draw()}
   const go=then;then=null;note='';return go?go():draw('parent')
  }
  if(kind==='edit'){
   const name=Account.tidy(d.get('kid')),does=d.get('does'),id=form.id
   if(!name){note='Write the child’s name.';return draw()}
   Account.change(a=>{const k=a.kids.find(x=>x.id===id);if(k)Object.assign(k,{name,does,t:Date.now()});else a.kids.push(Account.child(name,does))}).then(()=>view==='parent'&&draw())
   return draw('parent')
  }
  hold();const list=form.kids.filter(k=>Account.tidy(k.name)),parent=Account.tidy(form.parent)
  if(!parent||!list.length){note=parent?'Add at least one child.':'Write the parent’s name.';return draw()}
  const a=Account.fresh(parent,list.map(k=>Account.child(k.name,k.does,k)))
  working=true;draw();let sent=true
  try{await Account.send(a)}catch{sent=false}
  working=false
  if(form.other){
   if(!sent){note='Could not reach the cloud. Check your internet and try again.';return draw()}
   Account.change(x=>{(x.made||=[]).push({parent:a.parent,code:a.code})})
  }else Account.keep({...a,own:true,dirty:!sent})
  form.a=a;draw('made');if(!sent){note='Saved on this phone. Other phones can use the code once this phone is online.';draw()}
 }
 /** The parent's lock for the rest of the app: runs `go` once the code is right. */
 function gate(go){if(Account.unlocked())return go();inApp=true;then=()=>{shut();go()};draw('ask');box.querySelector('input').focus()}
 function boot(){
  const q=new URLSearchParams(location.search);let free=false
  try{free=sessionStorage.getItem('alif.door')==='reading'}catch{}
  const k=Account.chosen()
  if(q.has('family')&&Account.get()){open('parent')}
  else if(Account.get()&&k&&!q.has('who')&&(k.does==='read'||q.has('reading')))read(k.id)
  else if(Account.get()||!free&&!/^#sync=/i.test(location.hash))draw(home())
  if(Account.get())fresh()
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)fresh()})
  loaded(()=>{if(view==='start'&&!working&&!box.querySelector('input').value)draw()})      // now that earlier progress is known
 }
 return {boot,open,gate,shut,get shown(){return view},get typing(){return working||['make','edit','ask','made'].includes(view)||!!box?.querySelector('[name=code]')?.value}}
})()
