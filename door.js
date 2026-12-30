// The front page: set up a family, type a code, and the parent's page. Drawn over the app until somebody is known.
const Door=(()=>{
 const WHAT={read:'Reading',quran:'Memorizing',both:'Reading and Memorizing'},{esc}=Account
 let box,view='',form=null,note='',working=false,then=null,typed='',tick,news={},far={},gate_=false,number='',found=null,poll,waiting=0
 const b=(act,text,cls='',more='')=>'<button type="button" class="'+cls+'" data-door="'+act+'" '+more+'>'+text+'</button>'
 const says=()=>note?'<p class="d-note" role="alert">'+esc(note)+'</p>':''
 const back=(to,t='Back')=>b(to,t,'d-plain')
 const pinField=(name,label,v)=>'<label>'+label+'<input name="'+name+'" class="d-pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="4 digits" required value="'+esc(v||'')+'"></label>'
 const line=(k={},i=0)=>'<fieldset class="d-kid"><div class="d-two"><label>Child’s name<input name="kid" maxlength="24" autocomplete="off" value="'+esc(k.name||'')+'"'+(i?'':' required')+'></label>'+pinField('pin','Child’s code',k.pin).replace(i?' required':'','')+'</div>'+
  '<label>Learning<select name="does">'+Object.entries(WHAT).map(([v,t])=>'<option value="'+v+'"'+(v===(k.does||'read')?' selected':'')+'>'+t+'</option>').join('')+'</select></label></fieldset>'
 const hifz=()=>{try{return JSON.parse(localStorage.getItem('alif.hifz.v1')||'null')?.learners||[]}catch{return []}}
 // Children who already have progress on this phone from before accounts.
 function here(){
  const out=[]
  if(typeof profileStore==='object')for(const [id,p] of Object.entries(profileStore.profiles))if(!p.isTest&&ProgressSafe.meaningful(p))out.push({id,name:p.profileName,does:'read',sync:Sync.codeOf(id)})
  for(const l of hifz()){const k=out.find(x=>x.name.toLowerCase()===l.name.toLowerCase());if(k)k.does='both';else out.push({id:l.id,name:l.name,does:'quran'})}
  return out
 }
 const ago=d=>{const n=Math.round((new Date(new Date().toDateString())-new Date(d+'T00:00'))/864e5);return n<=0?'today':n===1?'yesterday':n+' days ago'}
 // What the parent wants to know first about each child: the newest of this phone's record and what the child's own phones sent.
 const days=l=>l.filter(d=>/^\d{4}-\d\d-\d\d$/.test(d)).sort().pop()||''
 const near=k=>{const p=typeof profileStore==='object'&&profileStore.profiles[k.id];return p&&ProgressSafe.meaningful(p)?p:null}
 const lastDay=p=>days([...(p.habitDays||[]),...Object.values(p.reading?.cards||{}).map(c=>c.day)])
 function record(k){const here=near(k),there=far[k.id];return here&&(!there||lastDay(here)>=lastDay(there))?here:there||null}
 const ar=k=>'<bdi class="d-ar" lang="ar">'+esc(TILES_BY_ID[k].ar)+'</bdi>'
 /** One child's reading in plain words, and the cards worth hearing tonight. */
 function reading(k){
  const p=record(k);if(!p||typeof Coach!=='object')return '<span>Not started yet</span>'
  const x=Coach.story(p),last=lastDay(p),letters=x.ch.id===1
  return '<span>'+(x.days?'Practiced '+x.days+(x.days===1?' day':' days')+' this week':last?'Last practiced '+ago(last):'Started')+'</span>'+
   '<span>'+(x.sounds[1]?'Knows '+x.sounds[0]+' of '+x.sounds[1]+(letters?' letters':' sounds'):'')+(x.words[1]?(x.sounds[1]?', reads ':'Reads ')+x.words[0]+' of '+x.words[1]+' words':'')+(letters?'':' in '+esc(x.ch.enTitle))+'</span>'+
   (x.mix?'<span>Mixes up '+ar(x.mix[0])+' and '+ar(x.mix[1])+'</span>':'')+
   (x.hear.length?'<button type="button" class="d-hear" data-door="tonight" data-id="'+esc(k.id)+'" data-cards="'+x.hear.join(' ')+'"><span>Tonight, hear '+(x.hear.length===1?'this card':'these '+x.hear.length)+'</span><span class="d-cards" dir="rtl">'+x.hear.map(ar).join('')+'</span></button>':'')
 }
 // The same record, gathered from what the child's own phones sent. Only for showing.
 async function readFar(k){
  if(!Vault.project())return
  try{
   const {family,key}=await Vault.keys(k.sync),got={},at={};let habit=[],best=null
   for(const s of await Vault.pages(family)){
    const p=await Vault.page(family,key,s.phone);if(!p.solo&&!p.using)continue
    habit.push(...(p.days||[]))
    for(const m of ['solo','practice','oral','read','pairs'])for(const [id,[t,v]] of Object.entries(p.e?.[m]||{})){const n=m+'.'+id;if(at[n]>=t)continue;at[n]=t;(got[m]||={})[id]=v}
    const last=days(p.days||[]);if(!best||last>=best.last)best={last,active:p.active}
   }
   if(best){
    const keep=o=>Object.fromEntries(Object.entries(o||{}).filter(([id,v])=>v&&TILES_BY_ID[id]))
    far[k.id]={tileMastery:keep(got.solo),practice:{cards:keep(got.practice),oral:keep(got.oral)},reading:{cards:keep(got.read)},pairEma:keep(got.pairs),habitDays:[...new Set(habit)],activeChapterId:best.active||1}
    if(view==='parent')draw()
   }
  }catch{}
 }
 async function hear(k){
  if(!Vault.project())return
  try{
   const {family,key}=await Vault.keys(k.sync,'hifz'),items={};let days=[]
   for(const x of await Vault.pages(family)){const p=await Vault.page(family,key,x.phone);days.push(...(p.days||[]));for(const [i,v] of Object.entries(p.items||{}))if(!items[i]||v[0]>items[i][0])items[i]=v}
   const own=Object.keys(items).filter(i=>i.startsWith('p.')),wait=own.filter(i=>!items['b.'+i.slice(2)]?.[1]).length,last=days.sort().pop()
   news[k.id]=(own.length||last)?[wait?wait+(wait===1?' lesson':' lessons')+' to hear':own.length?'All lessons heard':'',last?'last practiced '+ago(last):''].filter(Boolean).join(' · '):'Not started yet'
   if(view==='parent')draw()
  }catch{}
 }
 const status=k=>(k.does!=='quran'?(k.does==='both'?'<b class="d-part">Reading</b>':'')+reading(k):'')+(k.does!=='read'&&news[k.id]?(k.does==='both'?'<b class="d-part">Memorizing</b>':'')+'<span>'+esc(news[k.id])+'</span>':'')
 const privacy=()=>'<a class="d-foot" href="privacy.html">Privacy</a>'
 const asks=()=>gate_&&!form.other&&!form.codes
 const views={
  start:()=>'<h1>Alif to Ayah</h1><p>Learn to read Arabic. Learn the Quran by heart.</p>'+here().map(k=>b('old','<b>'+esc(k.name)+'</b><span>Carry on</span>','d-big '+(k.does==='quran'?'gold':''),'data-id="'+esc(k.id)+'" data-does="'+k.does+'"')).join('')+
   b('make','I’m a parent. Start here','d-go')+b(gate_?'number':'paste','My family already uses it','d-line')+(here().length||gate_?'':b('try','Try memorizing first','d-plain'))+privacy(),
  paste:()=>'<h1>Open your family</h1><p>Paste the link the parent sent you.</p><form data-form="paste"><input name="link" aria-label="Family link" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" required>'+says()+'<button class="d-go"'+(working?' disabled':'')+'>'+(working?'Opening…':'Open')+'</button></form>'+back('home'),
  wait:()=>'<h1>Alif to Ayah</h1><p role="status">Opening your family…</p>',
  number:()=>'<h1>Join your family</h1><p>On the parent’s phone, open the parent’s page and tap <b>Add a phone</b>. Type this number there.</p><output class="d-number" aria-label="Number">'+(number?number.slice(0,3)+' '+number.slice(3):'… …')+'</output>'+(note?says():'<p role="status">This page opens by itself. The number works for 10 minutes.</p>')+(note?b('renew','Show a new number','d-go'):'')+b('paste','I have a family link instead','d-plain')+back('home'),
  found:()=>'<h1>Join '+esc(found.parent)+'’s family?</h1>'+says()+b('joinfound','Yes, join','d-go')+back('home','No'),
  asked:()=>'<h1>Request sent</h1><p>Each family is let in by the person who runs the app. This page opens by itself when that’s done.</p><p>You can close the app and come back later on this phone.</p>'+says()+b('check',working?'Checking…':'Check now','d-line',working?'disabled':'')+b('cancel','Cancel my request','d-plain'),
  refused:()=>'<h1>Not this time</h1><p>This request was not approved. If you think that’s a mistake, talk to the person who sent you the app.</p>'+b('restart','Start over','d-line'),
  paused:()=>'<h1>'+(Account.stand()==='gone'?'This family was closed':'Paused for now')+'</h1><p>'+(Account.stand()==='gone'?'What was learned is still on this phone.':'Nothing is lost.')+' Talk to the person who runs the app.</p>'+b('recheck','Check again','d-line')+(Account.stand()==='gone'?b('restart','Start over','d-plain'):''),
  phone:()=>'<h1>Add a phone</h1><section class="d-card d-steps"><p><b>1.</b> Open the app on the new phone.</p>'+b('sendapp','Send the app link','d-small')+'<p><b>2.</b> There, tap <b>My family already uses it</b>.</p><p><b>3.</b> Type the number it shows.</p><form data-form="phone"><input name="number" class="d-big-in" inputmode="numeric" pattern="[0-9 ]{6,7}" maxlength="7" autocomplete="off" aria-label="Number on the new phone" placeholder="000 000" required>'+says()+'<button class="d-go"'+(working?' disabled':'')+'>'+(working?'Adding…':'Add this phone')+'</button></form></section>'+back('parent'),
  added:()=>'<h1>Phone added</h1><p>On that phone, tap <b>Yes, join</b> and type your own 4-digit code.</p>'+b('parent','Done','d-go')+b('phone','Add another phone','d-plain'),
  fail:()=>'<h1>Alif to Ayah</h1>'+says()+b('again','Try again','d-go')+back('home'),
  pad:()=>'<div class="d-lock"><h1>'+(then?esc(Account.parent())+'’s code':'Enter your code')+'</h1><div class="d-dots" role="img" aria-label="'+typed.length+' of 4 typed">'+[0,1,2,3].map(i=>'<i class="'+(i<typed.length?'on':'')+'"></i>').join('')+'</div><p class="d-note" role="alert">'+(Account.wait()?'Wait '+Account.wait()+' seconds, then try again.':esc(note))+'</p>'+
   '<div class="d-keys">'+[1,2,3,4,5,6,7,8,9,'',0,'⌫'].map(k=>k===''?'<span></span>':b('key',k,'',(k==='⌫'?'aria-label="Delete" ':'')+'data-key="'+k+'"'+(Account.wait()?' disabled':''))).join('')+'</div>'+(then||Account.me()?back('close'):'')+'</div>',
  both:()=>'<h1>Salām, '+esc(Account.chosen()?.name)+'</h1>'+b('read','<b>Reading</b><span>Learn to read Arabic</span>','d-big')+b('quran','<b>Memorizing</b><span>Learn the Quran by heart</span>','d-big gold')+(Account.unlocked()?back('parent',esc(Account.parent())+'’s page'):back('pad','Someone else')),
  make:()=>'<h1>'+(form.other?'Set up another family':form.codes?'Choose the codes':'Set up your family')+'</h1><p>Everyone gets a 4-digit code. The code opens their own page.</p><form data-form="make"><fieldset class="d-two"><label>Parent’s name<input name="parent" maxlength="24" autocomplete="off" required placeholder="Baba, Mama…" value="'+esc(form.parent)+'"></label>'+pinField('mine','Parent’s code',form.pin)+'</fieldset>'+
   form.kids.map(line).join('')+b('more','+ Another child','d-line')+(asks()?'<label>Who are you? So we know it’s you<input name="who" maxlength="80" autocomplete="off" required placeholder="Amina, your cousin" value="'+esc(form.who||'')+'"></label>':'')+says()+'<button class="d-go"'+(working?' disabled':'')+'>'+(working?(asks()?'Sending…':'Saving…'):asks()?'Ask to join':'Save')+'</button></form>'+(form.codes?'':back(form.other?'parent':'home','Cancel')),
  made:()=>'<h1>'+(form.other?esc(form.a.parent)+'’s family is ready':'Your family is ready')+'</h1><p>'+(form.other?'Send the link to '+esc(form.a.parent)+'. They open it and type their code.':gate_?'Your children can use this phone, or each their own.':'Send the family link to each child’s phone. They open it once and type their own code.')+'</p>'+(form.other?'':'<p>Sharing one phone? Tap <b>Solo</b> on your page and hand it over.</p>')+says()+(gate_&&!form.other?b('parent','Go to my page','d-go')+b('phone','Add a child’s phone','d-line'):b('share','Send the link','d-go')+back('parent',form.other?'Done':'Go to my page')),
  parent:()=>{const a=Account.get();return '<h1>Salām, '+esc(a.parent)+'</h1>'+says()+(Vault.owns()&&gate_&&Account.me()==='parent'?b('owner',waiting?waiting+(waiting===1?' family is':' families are')+' waiting for you':'Families',waiting?'d-go':'d-line'):'')+
   Account.kids().map(k=>'<section class="d-card"><div class="d-head"><b>'+esc(k.name)+'</b>'+b('edit','Edit','d-small','data-id="'+esc(k.id)+'" aria-label="Edit '+esc(k.name)+'"')+'</div>'+status(k)+
    '<div class="d-row">'+b('solo','Solo','d-main','data-id="'+esc(k.id)+'" aria-label="Solo: '+esc(k.name)+' alone"')+(k.does!=='quran'?b('teach','Read together','d-main','data-id="'+esc(k.id)+'"')+'</div><div class="d-row">'+b('see',k.does==='both'?'Reading progress':'Progress','d-small','data-id="'+esc(k.id)+'"'):'</div><div class="d-row">')+(k.does!=='read'?b('listen',k.does==='both'?'Memorizing progress':'Progress','d-small','data-id="'+esc(k.id)+'"'):'')+'</div></section>').join('')+
   '<div class="d-row">'+b('add','+ Add a child','d-line')+(gate_?b('phone','+ Add a phone','d-line'):b('sharemine','Send family link','d-line'))+'</div>'+(a.dirty?'<p class="d-note">Not saved to the cloud yet. It will try again when you’re online.</p>':'')+(Account.me()==='parent'?b('extra','More','d-plain'):b('lock','Done','d-plain'))},
  extra:()=>{const a=Account.get();return '<h1>More</h1>'+says()+'<form data-form="self" class="d-card"><div class="d-two"><label>Your name<input name="parent" maxlength="24" required autocomplete="off" value="'+esc(a.parent)+'"></label>'+pinField('mine','Your code',a.pin)+'</div><button class="d-small">Save</button></form>'+
   (gate_?'':'<section class="d-card"><b>Other families</b>'+(a.made||[]).map(m=>'<div class="d-head"><span>'+esc(m.parent)+'</span>'+b('sharemade','Send link','d-small','data-code="'+esc(m.code)+'"')+'</div>').join('')+b('other','Set up a family for someone else','d-small')+'</section>')+
   '<section class="d-card"><b>This phone</b><span>App version '+Update.VERSION+'</span>'+b('update','Check for a new version','d-small')+b('leave','Take this family off this phone','d-small')+(gate_&&Account.me()==='parent'?b('owner','For the person who runs the app','d-small'):'')+'</section>'+privacy()+back('parent')},
  edit:()=>'<h1>'+(form.id?esc(form.was):'Add a child')+'</h1><form data-form="edit">'+line(form)+says()+'<button class="d-go">Save</button></form>'+(form.id?b('gone','Remove from the family','d-plain'):'')+back('parent','Cancel')
 }
 function draw(v=view){
  if(v!==view){note='';typed=''}
  if(!['number','asked'].includes(v))clearInterval(poll)
  if(['parent','extra','edit','phone','added'].includes(v)&&!Account.unlocked())v='pad'
  view=v
  if(!box){box=document.createElement('section');box.id='door';box.setAttribute('aria-label','Alif to Ayah');document.body.append(box);box.onclick=tap;box.onsubmit=submit}
  box.innerHTML='<main>'+views[v]()+'</main>'
  clearTimeout(tick);if(v==='pad'&&Account.wait())tick=setTimeout(()=>{note='';view==='pad'&&draw()},1000)
 }
 const home=()=>!Account.get()?'start':Account.get().wait?'asked':['pause','gone'].includes(Account.stand())?'paused':!Account.get().pin?'codes':Account.unlocked()?'parent':'pad'
 function open(v=home()){
  window.Reading?.close?.();window.stopSpeech?.();then=null
  if(v==='codes')return codes()
  if(v==='parent'&&Account.unlocked())Account.choose('')
  if(v==='asked')return hold_()
  draw(v);box.scrollTop=0;fresh();if(view==='parent'){look();crowd()}
 }
 // ---- waiting to be let in
 function every(f,s){clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)f()},s*1000)}
 function hold_(){draw('asked');every(inquire,10);inquire()}
 async function inquire(){
  let r;try{r=await Account.asked()}catch{return view==='asked'&&note&&draw()}
  if(view!=='asked')return
  if(r==='ok'){clearInterval(poll);Account.say('');Account.enter('parent');Account.carry();form={a:Account.get()};draw('made')}
  else if(r==='no'){clearInterval(poll);draw('refused')}
 }
 // ---- this phone shows a number
 async function show(){
  number='';found=null;draw('number');clearInterval(poll)
  try{number=await Account.showNumber()}catch{note='Could not reach the cloud. Check your internet and try again.';return view==='number'&&draw()}
  if(view!=='number')return Account.forget(number)
  const mine=number,till=Date.now()+6e5;draw()
  every(async()=>{
   if(view!=='number'||number!==mine)return
   if(Date.now()>till){clearInterval(poll);note='That number has run out.';number='';return draw()}
   try{const x=await Account.answer(mine);if(x&&view==='number'){clearInterval(poll);found=x;Account.forget(mine);draw('found')}}catch{}
  },3)
 }
 // How many families are asking, for the owner's own page.
 async function crowd(){if(!Vault.owns()||!await Vault.guarded())return;try{const n=(await Vault.list('ask',Vault.OWNER)).filter(x=>x.status==='wait'&&x.parent).length;if(n!==waiting){waiting=n;view==='parent'&&draw()}}catch{}}
 // A family from before the codes: the parent chooses them once.
 function codes(){const a=Account.get();if(Account.me()!=='parent'){draw('fail');note='The parent chooses the codes first, on their own phone.';return draw()}
  form={codes:true,parent:a.parent,pin:'',kids:Account.kids().map(k=>({...k}))};draw('make')}
 const look=()=>{for(const k of Account.kids()){if(k.does!=='read')hear(k);if(k.does!=='quran')readFar(k)}}
 const fresh=()=>Account.refresh().then(x=>{if(x&&box&&view==='parent'&&!note)draw()})
 function shut(){box?.remove();box=null;view='';typed=''}
 const quran=(id,parent)=>{Account.choose(id);location.href='memorize.html?kid='+encodeURIComponent(id)+(parent?'&parent':'')}
 // The lessons load behind this page. A quick tap waits for them.
 const loaded=f=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',f,{once:true}):f()
 function read(id,after){Account.choose(id);loaded(()=>{if(seat(id)){shut();after?.()}else{note='This child’s progress could not be opened. Close the app and open it again.';draw(home())}})}
 /** Straight to a person's own page. */
 function to(x){
  if(x==='parent')return open('parent')
  Account.choose(x.id);x.does==='read'?read(x.id):x.does==='quran'?quran(x.id):draw('both')
 }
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
 async function send(text){try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);note='Copied. Paste it in a message.';draw()}}catch{}}
 async function share(a,mine){
  const url=Account.link(a),text='Alif to Ayah\n\n1. Open this link: '+url+'\n2. Type your 4-digit code.\n3. Tap Share, then Add to Home Screen.'+(mine?'':'\n\n'+(a.pin?'Your code is '+a.pin+'. You can change it, and add or edit the children, on your page.':'You can add or edit the children on your page.')+' Read together is for you and your child. Solo is for your child alone, on this phone or on theirs.')
  send(text)
 }
 let pending=''
 async function enter(text){
  pending=text;const had=Account.get(),x=Account.parse(text)
  if(had&&x&&had.code!==x.code&&!x.make&&!confirm('This phone is in '+had.parent+'’s family. Open a different family here?'))return arrive()
  draw('wait');const why=await new Promise(r=>loaded(()=>r(Account.join(text,here()))))
  if(why){draw('fail');note=why;return draw()}
  history.replaceState(null,'',location.pathname);Account.carry()
  if(x.make&&!Account.me()){Account.enter('parent');form={a:Account.get()};return draw('made')}
  arrive()
 }
 function arrive(){if(['asked','paused'].includes(home()))return open();const m=Account.lent()&&Account.chosen()||Account.me();if(!Account.get()||!Account.get().pin)return open();m&&m!=='parent'?to(m):open()}
 function press(k){
  if(Account.wait())return
  note='';typed=k==='⌫'?typed.slice(0,-1):(typed+k).slice(0,4)
  if(typed.length<4)return draw()
  const x=Account.whose(typed);typed=''
  if(!x||then&&x!=='parent'){note=then?'That isn’t the parent’s code.':'Nobody here has that code. Try again.';draw();box.querySelector('.d-dots').classList.add('no');return}
  // A step that needs the parent in the middle of a child's Solo: the phone stays the child's afterwards.
  if(then&&Account.lent()){const go=then;then=null;shut();return go()}
  Account.enter(x)
  if(then){const go=then;then=null;shut();return go()}
  to(x)
 }
 const taps={
  key(e){press(e.dataset.key)},close(){const t=then;then=null;if(t)return shut();arrive()},home(){draw(home()==='codes'?'start':home())},pad(){then=null;draw('pad')},
  read(){read(Account.chosen().id)},quran(){quran(Account.chosen().id)},
  old(e){const id=e.dataset.id;if(e.dataset.does==='quran')return location.href='memorize.html?kid='+encodeURIComponent(id);try{sessionStorage.setItem('alif.door','reading')}catch{} switchChildProfile(id);shut()},
  try(){location.href='memorize.html?try'},paste(){draw('paste')},again(){enter(pending)},
  number(){show()},renew(){show()},async joinfound(){enter(found.code)},check(){inquire()},async cancel(){if(!confirm('Cancel your request?'))return;Account.withdraw().catch(()=>{});Account.leave();draw('start')},
  restart(){Account.leave();history.replaceState(null,'',location.pathname);draw('start')},async recheck(){await Account.admit().catch(()=>{});arrive()},phone(){draw('phone')},sendapp(){send('Alif to Ayah\n\n1. Open this link: '+new URL('index.html',location.href).href.replace(/index\.html$/,'')+'\n2. Tap: My family already uses it.\n3. Tell me the number you see.')},owner(){location.href='admin.html'},
  make(){Vault.guarded().then(g=>{gate_=g;loaded(()=>{const k=here();form={parent:k.length?'Baba':'',pin:'',kids:k.length?k:[{}]};draw('make')})})},
  other(){form={other:true,parent:'',pin:'',kids:[{}]};draw('make')},
  more(){hold();form.kids.push({});draw();box.querySelectorAll('[name=kid]')[form.kids.length-1].focus()},
  share(){share(form.a,!form.other)},sharemine(){share(Account.get(),true)},sharemade(e){share({code:e.dataset.code})},
  parent(){open('parent')},lock(){Account.shutPages();arrive()},extra(){draw('extra')},add(){form={does:'read'};draw('edit')},edit(e){const k=Account.kids().find(k=>k.id===e.dataset.id);form={...k,was:k.name};draw('edit')},
  gone(){if(!confirm('Remove '+form.was+' from the family? Progress already on a phone is not erased.'))return;const id=form.id;Account.change(a=>{const k=a.kids.find(x=>x.id===id);k.gone=true;k.t=Date.now()});draw('parent')},
  /** Hands this phone to the child. The parent's page needs the parent's code again. */
  solo(e){const k=Account.kids().find(k=>k.id===e.dataset.id);window.lockBabaMode?.();Account.lend();to(k)},
  teach(e){read(e.dataset.id,()=>openAdultGate('readTogether'))},tonight(e){read(e.dataset.id,()=>Reading.hear(e.dataset.cards.split(' ')))},see(e){read(e.dataset.id,()=>openAdultGate('verifier'))},listen(e){quran(e.dataset.id,true)},
  async update(){const found=await Update.check();if(!found){note='You have the latest version.';draw()}},
  leave(){if(!confirm('Take this family off this phone? Progress stays in the cloud. The family link brings it back.'))return;Account.leave();history.replaceState(null,'',location.pathname);draw('start')}
 }
 const tap=e=>{const t=e.target.closest('[data-door]');if(t){if(t.dataset.door!=='key')note='';taps[t.dataset.door](t)}}
 // Keeps what was typed when the form is drawn again.
 function hold(){const q=n=>box.querySelector('[name='+n+']')?.value;form.parent=q('parent')??form.parent;form.pin=q('mine')??form.pin;form.who=q('who')??form.who;form.kids=[...box.querySelectorAll('.d-kid')].map((d,i)=>({...form.kids[i],name:d.querySelector('[name=kid]').value,pin:d.querySelector('[name=pin]').value,does:d.querySelector('select').value}))}
 /** What is wrong with these codes, if anything. */
 const clash=pins=>pins.some(p=>!Account.pinOk(p))?'Each code is 4 digits.':new Set(pins).size<pins.length?'Two people have the same code. Give each person their own.':''
 async function submit(e){
  e.preventDefault();if(working)return
  const d=new FormData(e.target),kind=e.target.dataset.form,a=Account.get();note=''
  if(kind==='paste')return enter(d.get('link'))
  if(kind==='phone'){
   const n=String(d.get('number')).replace(/\D/g,'');if(n.length!==6){note='The number has 6 digits.';return draw()}
   working=true;draw();const why=await Account.addPhone(n);working=false
   if(view!=='phone')return
   if(!why)return draw('added')
   note=why;return draw()
  }
  if(kind==='self'){
   const parent=Account.tidy(d.get('parent')),pin=d.get('mine');note=clash([pin,...Account.kids().map(k=>k.pin)])
   if(!note){Account.change(a=>{Object.assign(a,{parent,pin,t:Date.now()})}).then(()=>view==='extra'&&draw());note='Saved.'}
   return draw()
  }
  if(kind==='edit'){
   const name=Account.tidy(d.get('kid')),does=d.get('does'),pin=d.get('pin'),id=form.id
   Object.assign(form,{name:d.get('kid'),does,pin});note=name?clash([pin,a.pin,...Account.kids().filter(k=>k.id!==id).map(k=>k.pin)]):'Write the child’s name.'
   if(note)return draw()
   Account.change(a=>{const k=a.kids.find(x=>x.id===id);if(k)Object.assign(k,{name,does,pin,t:Date.now()});else a.kids.push(Account.child(name,does,{pin}))}).then(()=>view==='parent'&&draw())
   return draw('parent')
  }
  hold();const list=form.kids.filter(k=>Account.tidy(k.name)),parent=Account.tidy(form.parent)
  note=!parent||!list.length?'Write your name and at least one child.':clash([form.pin,...list.map(k=>k.pin)])
  if(note)return draw()
  if(form.codes){
   Account.change(a=>{Object.assign(a,{parent,pin:form.pin,t:Date.now()});for(const k of list){const old=a.kids.find(x=>x.id===k.id);old?Object.assign(old,{name:Account.tidy(k.name),does:k.does,pin:k.pin,t:Date.now()}):a.kids.push(Account.child(k.name,k.does,k))}})
   Account.enter('parent');form={a:Account.get()};return draw('made')
  }
  const x=Account.fresh(parent,list.map(k=>Account.child(k.name,k.does,k)),form.pin)
  if(asks()){
   working=true;draw();let sent=true
   try{await Account.request(x,form.who)}catch{sent=false}
   working=false
   if(!sent){note='Could not reach the cloud. Check your internet and try again.';return draw()}
   Account.keep({...x,wait:form.who||' ',dirty:true});return hold_()
  }
  working=true;draw();let sent=true
  try{await Account.send(x)}catch{sent=false}
  working=false
  if(!sent){note='Could not reach the cloud. Check your internet and try again.';return draw()}
  if(form.other)Account.change(a=>{(a.made||=[]).push({parent:x.parent,code:x.code})})
  else{Account.keep({...x,dirty:false});Account.say('');Account.enter('parent');Account.carry()}
  form.a=x;draw('made')
 }
 /** The parent's lock for the rest of the app: runs `go` once the code is right. */
 function gate(go){if(Account.unlocked())return go();then=go;typed='';draw('pad')}
 /** The one button at the top of a child's page. */
 function chip(){
  const parent=Account.unlocked()
  return '<button class="mode-pill-btn" data-action="who" onclick="Door.open('+(parent?'\'parent\'':Account.chosen()?.does==='both'?'\'both\'':'\'pad\'')+')">'+(parent?'‹ '+esc(Account.parent()):esc(Account.chosen()?.name||state.profileName))+'</button>'
 }
 function boot(){
  const q=new URLSearchParams(location.search),a=Account.get();let free=false
  try{free=sessionStorage.getItem('alif.door')==='reading'}catch{}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){fresh();if(view==='parent')look()}})
  document.addEventListener('keydown',e=>{if(view!=='pad')return;if(/^\d$/.test(e.key))press(e.key);else if(e.key==='Backspace')press('⌫')})
  loaded(()=>{if(view==='start')draw();else if(view==='parent'){const k=Account.kids().find(k=>k.does!=='quran');if(k)seat(k.id);draw();setTimeout(()=>view==='parent'&&draw(),5000)}})
  Vault.guarded().then(g=>{if(g!==gate_){gate_=g;if(['start','parent'].includes(view)&&!working)draw();if(view==='parent')crowd()}})
  addEventListener('alif-stand',()=>{const s=Account.stand();if(['pause','gone'].includes(s))open('paused');else if(view==='paused')arrive()})
  if(a?.wait)return hold_()
  if(['pause','gone'].includes(Account.stand())){draw('paused');Account.admit().catch(()=>{});return}
  if(/^#(f|new)=/.test(location.hash)&&!(a?.pin&&Account.parse(location.hash)?.code===a.code))return enter(location.hash)
  if(/^#new=/.test(location.hash))history.replaceState(null,'',location.pathname)
  if(!a){if(!free&&!/^#sync=/i.test(location.hash))draw('start');return}
  Account.carry();const k=Account.chosen(),m=Account.lent()&&k||Account.me()
  if(!a.pin||q.has('family'))open(q.has('family')?'parent':undefined)
  else if(q.has('who'))draw('pad')
  else if(q.has('both')&&k)draw('both')
  else if(k&&m!=='parent'&&k.does==='read')read(k.id)
  else m&&m!=='parent'?to(m):open()
  fresh()
 }
 return {boot,open,gate,shut,chip,get shown(){return view},get typing(){return working||typed.length>0||['make','edit','made','paste','wait','extra','number','found','phone','added'].includes(view)}}
})()
