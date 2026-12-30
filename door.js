// The front of the app: one question for a new family, and the parent's page. Drawn over the lessons until somebody is known.
// A child's phone never stops here. There are no codes: each person's link opens that person's page.
const Door=(()=>{
 const WHAT={read:'Reading',quran:'Memorizing',both:'Reading and Memorizing'},{esc}=Account
 let box,view='',form=null,note='',working=false,news={},far={},poll,install=null
 const b=(act,text,cls='',more='')=>'<button type="button" class="'+cls+'" data-door="'+act+'" '+more+'>'+text+'</button>'
 const says=()=>note?'<p class="d-note" role="status">'+esc(note)+'</p>':''
 const back=(to,t='Back')=>b(to,t,'d-plain')
 const hifz=()=>{try{return JSON.parse(localStorage.getItem('alif.hifz.v1')||'null')?.learners||[]}catch{return []}}
 // Children who already have progress on this phone from before families.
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
 const status=k=>(k.does!=='quran'?(k.does==='both'?'<b class="d-part">Reading</b>':'')+reading(k):'')+(k.does!=='read'?(k.does==='both'?'<b class="d-part">Memorizing</b>':'')+'<span>'+esc(news[k.id]||'Not started yet')+'</span>':'')
 const privacy=()=>'<a class="d-foot" href="privacy.html">Privacy</a>'
 // Adding the icon. An iPhone needs its own two taps. Elsewhere the phone offers a button.
 const iphone=()=>'standalone' in navigator&&!navigator.standalone&&/iPhone|iPad|Macintosh/.test(navigator.userAgent)
 const offered=()=>{try{return !localStorage.getItem('alif.icon')}catch{return false}}
 const SHARE='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0L8 7m4-4 4 4M6 11H5v10h14V11h-1"/></svg>'
 const icon=()=>!offered()?'':iphone()?'<section class="d-card d-icon"><b>Keep it on your Home Screen</b><span>Tap '+SHARE+' then <b>Add to Home Screen</b>.</span>'+b('iconed','Done','d-small')+'</section>':install?b('install','Add to Home Screen','d-line'):''
 const ask=(k={})=>'<form data-form="who"><input name="kid" maxlength="24" autocomplete="off" autocapitalize="words" aria-label="Child’s name" placeholder="Child’s name" required value="'+esc(k.name||'')+'">'+says()+
  '<button class="d-go" name="does" value="read"'+(working?' disabled':'')+'>Learn to read</button><button class="d-line" name="does" value="quran"'+(working?' disabled':'')+'>Memorize Quran</button></form>'
 const views={
  who:()=>'<h1>Who’s learning?</h1>'+here().map(k=>b('old','<b>'+esc(k.name)+'</b><span>Carry on</span>','d-big '+(k.does==='quran'?'gold':''),'data-id="'+esc(k.id)+'" data-does="'+k.does+'"')).join('')+ask()+'<p class="d-hint">Already use it? Open the link you were sent.</p>'+privacy(),
  add:()=>'<h1>Who’s learning?</h1>'+ask()+back('parent'),
  asked:()=>'<h1>Asked</h1><p>This page opens by itself when admin says yes.</p>'+says()+b('again','Send it again','d-go')+b('cancel','Cancel','d-plain'),
  refused:()=>'<h1>Not this time</h1><p>If that’s a mistake, talk to the person who sent you the app.</p>'+b('recheck','Check again','d-line'),
  paused:()=>{const gone=Account.stand()==='gone';return '<h1>'+(gone?'This page was closed':'Paused for now')+'</h1><p>'+(gone?'What was learned is still on this phone.':'Nothing is lost.')+' Talk to admin.</p>'+b('recheck','Check again','d-line')},
  moved:()=>'<h1>This link was changed</h1><p>Ask your parent to send you the new one. Nothing is lost.</p>'+b('recheck','Check again','d-line'),
  wait:()=>'<h1>Alif to Ayah</h1><p role="status">Opening…</p>',
  fail:()=>'<h1>Alif to Ayah</h1>'+says()+b('retry','Try again','d-go'),
  whose:()=>'<h1>Whose phone is this?</h1>'+Account.kids().map(k=>b('mine',esc(k.name),'d-line','data-id="'+esc(k.id)+'"')).join('')+b('iam','A parent’s','d-line'),
  both:()=>'<h1>'+esc(Account.chosen()?.name)+'</h1>'+b('read','<b>Reading</b><span>Learn to read Arabic</span>','d-big')+b('quran','<b>Memorizing</b><span>Learn the Quran by heart</span>','d-big gold')+(Account.unlocked()?back('parent'):''),
  hold:()=>'<h1>For the parent</h1>'+(Account.get().child?'<p>This is on the parent’s phone.</p>':b('hold','Hold for 2 seconds','d-go','data-hold'))+back('close'),
  parent:()=>'<h1 class="d-quiet">Your children</h1>'+says()+Admin.top()+Account.kids().map(k=>{const id='data-id="'+esc(k.id)+'"',n=esc(k.name);return '<section class="d-card"><button type="button" class="d-name" data-door="child" '+id+' aria-label="'+n+': more"><b>'+n+'</b><i aria-hidden="true">›</i></button>'+status(k)+
    '<div class="d-row">'+b('solo','Start','d-main',id+' aria-label="Start '+n+'"')+(k.does!=='quran'?b('teach','Read together','d-main',id):'')+(k.does!=='read'?b('listen','Listen','d-main',id):'')+'</div>'+(k.sent?'':b('tophone','Send to '+n+'’s phone','d-small',id))+'</section>'}).join('')+
   b('add','Add a child','d-line')+(Account.get().dirty?'<p class="d-hint">Not saved to the cloud yet. It will try again when you’re online.</p>':'')+Admin.part()+icon()+b('extra','More','d-plain'),
  child:()=>{const k=form;return '<h1>'+esc(k.was)+'</h1>'+says()+(k.does!=='quran'?b('see','Progress','d-line','data-id="'+esc(k.id)+'"'):'')+b('tophone','Send to '+esc(k.was)+'’s phone','d-line','data-id="'+esc(k.id)+'"')+
   '<form data-form="child" class="d-card"><label>Name<input name="kid" maxlength="24" required autocomplete="off" value="'+esc(k.name)+'"></label><label>Learning<select name="does">'+Object.entries(WHAT).map(([v,t])=>'<option value="'+v+'"'+(v===k.does?' selected':'')+'>'+t+'</option>').join('')+'</select></label><button class="d-small">Save</button></form>'+
   b('relink',working?'Changing…':'Change the link','d-plain',working?'disabled':'')+b('gone','Remove '+esc(k.was),'d-plain d-red')+back('parent')},
  extra:()=>'<h1>More</h1>'+says()+'<section class="d-card"><span>App version '+Update.VERSION+'</span>'+b('update','Check for a new version','d-small')+b('another','Open my page on another phone','d-small')+b('leave','Close my page on this phone','d-small')+'</section>'+
   (Admin.on()?'<section class="d-card"><b>Admin</b><label class="d-file d-small">Put a saved copy back<input type="file" accept="application/json,.json" data-file></label>'+b('adminout','Stop being admin on this phone','d-small')+'</section>':'')+privacy()+back('parent'),
  ...Admin.views
 }
 const PARENT=['parent','extra','child','add','fam']
 function draw(v=view){
  if(v!==view)note=''
  if(v!=='asked')clearInterval(poll)
  if(PARENT.includes(v)&&!Account.unlocked())v=home()
  view=v
  if(!box){box=document.createElement('section');box.id='door';box.setAttribute('aria-label','Alif to Ayah');document.body.append(box);box.onclick=tap;box.onsubmit=submit;box.onchange=async e=>{const f=e.target.matches('[data-file]')&&e.target.files[0];if(f)Admin.restore(await f.text())}}
  box.innerHTML='<main>'+views[v]()+'</main>'
 }
 const input=()=>box?.querySelector('input:not([hidden])')?.focus()
 function home(){
  const a=Account.get();if(!a)return 'who'
  if(a.wait)return 'asked'
  if(['pause','gone'].includes(Account.stand()))return 'paused'
  if(a.child)return a.kids[0].moved?'moved':a.kids[0].does==='both'?'both':'wait'
  return !Account.me()?'whose':'parent'
 }
 function open(v=home()){
  window.Reading?.close?.();window.stopSpeech?.()
  if(v==='asked')return waiting()
  if(Account.get()?.child&&['both','wait'].includes(v)&&v===home())return to(Account.get().kids[0])
  if(v==='parent'){if(Account.lent()&&!Account.unlocked()){const k=Account.chosen();if(k)return to(k)} Account.back();Account.choose('')}
  draw(v);box.scrollTop=0;fresh();if(view==='parent'){loaded(()=>{const k=Account.kids().find(k=>k.does!=='quran');if(k&&view==='parent')seat(k.id)});look();Admin.look()}
 }
 const look=()=>{for(const k of Account.kids()){if(k.does!=='read')hear(k);if(k.does!=='quran')readFar(k)}}
 const fresh=()=>Account.refresh().then(x=>{if(!x)return;if(Account.get()?.child&&home()==='moved')return draw('moved');if(box&&view==='parent')draw()})
 function shut(){box?.remove();box=null;view=''}
 const quran=(id,parent)=>{Account.choose(id);location.href='memorize.html?kid='+encodeURIComponent(id)+(parent?'&parent':'')}
 // The lessons load behind this page. A quick tap waits for them.
 const loaded=f=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',f,{once:true}):f()
 function read(id,after){Account.choose(id);loaded(()=>{if(seat(id)){shut();after?.()}else{note='This child’s progress could not be opened. Close the app and open it again.';draw(home())}})}
 /** Straight to a child's own page. */
 function to(k){k.does==='both'?(Account.choose(k.id),draw('both')):k.does==='quran'?quran(k.id):read(k.id)}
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
 /** Opens the phone's own share sheet. False when it was closed without sending. */
 async function send(text){try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);note='Copied. Paste it in a message.';draw()}return true}catch{return false}}
 // ---- waiting to be let in
 const plea=()=>'Can you let '+Account.names(Account.get().kids.filter(k=>!k.gone))+' into Alif to Ayah? Tap this and it’s done:\n\n'+new URL('./',location.href).href+'?let='+Vault.uid()
 function waiting(){draw('asked');clearInterval(poll);poll=setInterval(()=>{if(!document.hidden)inquire()},8000);inquire()}
 async function inquire(){
  let r;try{r=await Account.asked()}catch{return}
  if(!['asked','refused'].includes(view))return
  if(r==='ok'){clearInterval(poll);Account.say('parent');Account.carry();open('parent')}
  else if(r==='no'){clearInterval(poll);draw('refused')}
 }
 // ---- a link was opened
 let pending=''
 async function enter(text){
  pending=text;const x=Account.parse(text),had=Account.get()
  // A parent who taps the child's link on the parent's own phone wants to see it, not to lose the parent's page.
  if(x?.child&&had&&!had.child&&!had.wait&&Account.me()==='parent'){const k=Account.kids().find(k=>k.id===x.child.kids[0].id);clear();if(k){Account.lend();return to(k)}}
  draw('wait');const why=await new Promise(r=>loaded(()=>r(Account.join(x||'',here()))))
  if(why){draw('fail');note=why;return draw()}
  clear();Account.carry();arrive()
 }
 const clear=()=>history.replaceState(null,'',location.pathname)
 function arrive(){
  const h=home(),k=Account.lent()?Account.chosen():null
  if(k)return to(k)
  if(Account.get()?.child&&['both','wait'].includes(h))return to(Account.get().kids[0])
  open(h)
 }
 const kid=e=>Account.kids().find(k=>k.id===e.dataset.id)
 let after=null
 const taps={
  close(){after=null;shut()},retry(){enter(pending)},async recheck(){draw('wait');try{Account.get()?.wait?await inquire_():(await Account.admit(),await Account.refresh())}catch{} arrive()},
  read(){read(Account.chosen().id)},quran(){quran(Account.chosen().id)},
  old(e){const id=e.dataset.id;if(e.dataset.does==='quran')return location.href='memorize.html?kid='+encodeURIComponent(id);try{sessionStorage.setItem('alif.door','reading')}catch{} switchChildProfile(id);shut()},
  async mine(e){draw('wait');await Account.only(kid(e));Account.carry();arrive()},iam(){Account.say('parent');Account.carry();open('parent')},
  again(){send(plea())},cancel(){if(!confirm('Cancel?'))return;Account.withdraw().catch(()=>{});Account.leave();draw('who')},
  parent(){open('parent')},add(){draw('add');input()},extra(){draw('extra')},child(e){const k=kid(e);form={...k,was:k.name};draw('child')},
  /** Hands this phone to the child. Holding the child's name brings the parent's page back. */
  solo(e){const k=kid(e);window.lockBabaMode?.();Account.lend();to(k)},
  teach(e){read(e.dataset.id,()=>openAdultGate('readTogether'))},tonight(e){read(e.dataset.id,()=>Reading.hear(e.dataset.cards.split(' ')))},see(e){read(e.dataset.id,()=>openAdultGate('verifier'))},listen(e){quran(e.dataset.id,true)},
  tophone(e){const k=kid(e);if(!k.url)return
   send(k.name+', tap this. It opens your page.\n\n'+k.url).then(yes=>{if(!yes)return;if(!k.sent)Account.change(a=>{Object.assign(a.kids.find(x=>x.id===k.id),{sent:1,t:Date.now()})}).then(()=>view==='parent'&&draw());Account.tell(k).catch(()=>{})})},
  another(){send('My page in Alif to Ayah. Only for my own phone.\n\n'+Account.link())},
  async relink(){if(!confirm('Give '+form.was+' a new link? The old one stops working. '+form.was+'’s phone needs the new link.'))return
   const id=form.id;working=true;draw();try{await Account.relink(id);links();note='Done. Now send the new link.'}catch{note='Could not reach the cloud. Check your internet and try again.'}working=false;if(view==='child')draw()},
  gone(){if(!confirm('Remove '+form.was+'? What was learned stays on the phone it was learned on.'))return;const id=form.id,k=Account.kids().find(k=>k.id===id);Account.tell(k,{gone:1}).catch(()=>{});Account.change(a=>{Object.assign(a.kids.find(x=>x.id===id),{gone:true,t:Date.now()})});open('parent')},
  async update(){const found=await Update.check();if(!found){note='You have the latest version.';draw()}},
  iconed(){localStorage.setItem('alif.icon','1');draw()},install(){install?.prompt();install=null;draw()},
  leave(){if(!confirm('Close your page on this phone? Everything stays in the cloud. Your link brings it back.'))return;Account.leave();clear();draw('who')},
  hold(){},...Admin.taps
 }
 const inquire_=async()=>{const r=await Account.asked();if(r==='ok'){Account.say('parent');Account.carry()}}
 const tap=e=>{const t=e.target.closest('[data-door]');if(t&&!t.disabled){note='';taps[t.dataset.door](t)}}
 // A share sheet must open in the same tap, so each child's link is made ready beforehand.
 const links=()=>{for(const k of Account.kids())Account.kidLink(k).then(u=>Object.defineProperty(k,'url',{value:u,enumerable:false,configurable:true,writable:true})).catch(()=>{})}
 async function submit(e){
  e.preventDefault();if(working)return
  const d=new FormData(e.target),kind=e.target.dataset.form;note=''
  if(kind==='password')return Admin.password(d.get('password'))
  const name=Account.tidy(d.get('kid')),does=e.submitter?.value||d.get('does')||'read';if(!name){note='Write the child’s name.';return draw()}
  if(kind==='child'){
   const id=form.id;await Promise.race([Account.change(a=>{Object.assign(a.kids.find(x=>x.id===id),{name,does,t:Date.now()})}),new Promise(r=>setTimeout(r,1500))])
   const k=Account.kids().find(k=>k.id===id);if(k?.sent)Account.tell(k).catch(()=>{});return open('parent')
  }
  if(Account.get()&&!Account.get().wait){Account.change(a=>{a.kids.push(Account.child(name,does))}).then(()=>view==='parent'&&draw());return open('parent')}
  // A new family. The same tap asks admin, and opens the message to him.
  const was=here(),had=was.find(k=>k.name.trim().toLowerCase()===name.toLowerCase())||{},all=[Account.child(name,had.does&&had.does!==does?'both':does,had),...was.filter(k=>k!==had).map(k=>Account.child(k.name,k.does,k))]
  Account.keep({...Account.fresh(all),wait:1,dirty:true});Account.say('parent')
  if(gated&&!Admin.on())send(plea())
  view='asked';draw();try{if(gated)await Account.request(Account.get())}catch{}
  if(Admin.on())return Admin.start(Vault.uid())
  waiting()
 }
 let gated=false
 /** Something only the parent may do. */
 function gate(go){if(Account.unlocked())return go();draw('hold')}
 /** The one button at the top of a child's page. */
 function chip(){
  const k=Account.chosen(),n=esc(k?.name||state.profileName)
  if(Account.unlocked())return '<button class="mode-pill-btn" data-action="who" onclick="Door.open(\'parent\')">‹ Back</button>'
  return '<button class="mode-pill-btn'+(Account.lent()?' is-hold':'')+'" data-action="who" '+(Account.lent()?'data-hold title="Hold for 2 seconds to go back"':'')+' '+(k?.does==='both'?'onclick="Door.open(\'both\')"':'')+'>'+n+'</button>'
 }
 function boot(){
  const q=new URLSearchParams(location.search),a=Account.get(),h=location.hash;let free=false
  try{free=sessionStorage.getItem('alif.door')==='reading'}catch{}
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e;if(view==='parent')draw()})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){fresh();if(view==='parent'){look();Admin.look()}if(view==='asked')inquire()}})
  loaded(()=>{if(view==='who')draw();else if(view==='parent'){const k=Account.kids().find(k=>k.does!=='quran');if(k)seat(k.id);draw();setTimeout(()=>view==='parent'&&draw(),5000)}})
  addEventListener('alif-stand',()=>{const s=Account.stand();if(['pause','gone'].includes(s))open('paused');else if(view==='paused')arrive()})
  Vault.guarded().then(g=>{gated=g;if(g&&!a)Vault.who().catch(()=>{})})
  links();setInterval(()=>{if(Account.kids().some(k=>!k.url))links()},700)
  if(q.has('let')&&a&&q.get('let')===Vault.uid())clear()                    // her own message, tapped by herself
  else if(q.has('let')){draw('wait');return Admin.start(q.get('let'))}
  if(q.has('admin')){draw('wait');return Admin.start('',/^#(new|p)=/.test(h)?h:'')}
  if(/^#(f|p|k|new)=/.test(h)){
   const x=Account.parse(h),same=a&&!a.wait&&x&&(x.child?a.child&&a.kids[0].sync===x.child.kids[0].sync&&!a.kids[0].moved:x.code===a.code)
   if(!same)return enter(h)
   if(x.parent&&Account.me()!=='parent')Account.say('parent')
   if(!('standalone' in navigator))clear()
  }
  if(!a){if(!free&&!/^#sync=/i.test(h))draw('who');return}
  Account.carry()
  // A child's phone from before links holds the whole family. It becomes that child's alone.
  const m=Account.me()
  if(!a.child&&!a.wait&&m&&m!=='parent'){draw('wait');return Account.only(m).then(()=>{Account.carry();arrive()})}
  if(q.has('family')){clear();Account.carry();return open()}
  if(q.has('both')&&Account.chosen()){draw('both');return}
  arrive();fresh()
 }
 return {boot,open,gate,shut,chip,draw,send,here,input,note:says,tell(t){note=t},redraw(){if(view)draw()},get shown(){return view},get typing(){return working||['who','add','child','password','wait'].includes(view)&&!!box?.querySelector('input:focus')}}
})()
