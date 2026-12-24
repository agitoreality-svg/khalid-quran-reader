// The two learning modes share a browser profile. Nothing in this module uses the network.
const ProgressSafe=(()=>{
  const database='alif-to-ayah-recovery', shelf='snapshots'
  let disk=null, missing=false, blocked='', dbTask, pending=null, running=false, latest=null, copies=[], failed=false
  const record=x=>!!x && typeof x==='object' && !Array.isArray(x)
  function initial(){
    try{disk=localStorage.getItem(PROFILES_KEY);missing=disk===null}catch{blocked='disabled'}
    return disk
  }
  function usable(ps,external=false){
    if(!record(ps)||!record(ps.profiles)||!Object.keys(ps.profiles).length)return false
    for(const [id,p] of Object.entries(ps.profiles)){
      if(!/^[a-zA-Z0-9_\-]+$/.test(id)||id in Object.prototype||!record(p)||!record(p.tileMastery))return false
      if(external&&(p.isTest||id==='baba_test'))return false
      if(p.schemaVersion>8||p.activeChapterId!=null&&(!Number.isInteger(p.activeChapterId)||p.activeChapterId<1||p.activeChapterId>LAST_CH_ID))return false
      for(const prop of ['unlocked','passed','boosters','islandUnlock','islandLessonDone','pairEma','earnedBadges','verified','customScripts','metMarks','telemetry','handoff']){
        if(p[prop]!=null&&!record(p[prop]))return false
      }
      if(Object.values(p.tileMastery).some(v=>!record(v)))return false
      if(Object.values(p.boosters||{}).some(v=>!Array.isArray(v)))return false
      const r=p.reading, m=p.practice
      if(r!=null&&(!record(r)||!Number.isInteger(r.ch)||r.ch<1||r.ch>LAST_CH_ID||!record(r.cards)||!record(r.passed)||!Array.isArray(r.gates)||!Number.isFinite(r.round)))return false
      if(r&&Object.values(r.cards).some(c=>!record(c)))return false
      if(r?.current&&!r.run)return false
      if(r?.run&&(!Array.isArray(r.run.warm)||!record(r.run.miss)||!Array.isArray(r.run.good)))return false
      if(r?.gate&&(!Array.isArray(r.gate.queue)||!Array.isArray(r.gate.bad)))return false
      if(r?.run?.quick!=null&&!Array.isArray(r.run.quick))return false
      if(m!=null&&(!record(m)||!['cards','oral','seen','recheck'].every(k=>record(m[k]))||!Array.isArray(m.history)||!Array.isArray(m.paper)))return false
      if(m&&[m.cards,m.oral,m.recheck].some(obj=>Object.values(obj).some(v=>!record(v))))return false
      if(!['unseenShown','earTally','earHear','earSecondStats','earSlips'].every(k=>p[k]==null||record(p[k])))return false
      if(p.unseenShown&&Object.values(p.unseenShown).some(items=>!Array.isArray(items)))return false
    }
    return true
  }
  function damaged(){blocked='damaged'}
  function meaningful(p){
    return !!(p.reading?.round||p.reading?.run||p.activeChapterId>1||p.dailyQuestsDone||p.practice?.history?.length||
      p.soloPlacement||p.habitDays?.length||Object.keys(p.practice?.cards||{}).length||Object.keys(p.reading?.cards||{}).length||Object.values(p.tileMastery||{}).some(m=>m?.score||m?.mistakes||m?.tracedDone||m?.hits))
  }
  function snapshot(ps){
    const profiles={}
    for(const [id,p] of Object.entries(ps.profiles)){
      if(id==='baba_test'||p.isTest)continue
      const clean={...p}
      delete clean.rerecordKey
      profiles[id]=clean
    }
    const activeId=Object.hasOwn(profiles,ps.activeId)?ps.activeId:ps.testReturnId&&Object.hasOwn(profiles,ps.testReturnId)?ps.testReturnId:Object.keys(profiles)[0]
    return {activeId,profiles}
  }
  function wrap(ps){
    return JSON.stringify({app:'alif-to-ayah',backupVersion:1,exportedAt:new Date().toISOString(),profileStore:snapshot(ps)})
  }
  function soloCount(p){
    return Object.values(p.tileMastery||{}).filter(m=>m.score||m.mistakes||m.tracedDone||m.hits).length
  }
  function describe(ps){
    return Object.values(ps.profiles).map(p=>String(p.profileName||'Child').slice(0,24)+' · Solo Ch '+(Number(p.activeChapterId)||1)+' · '+soloCount(p)+' cards practiced · '+(p.reading?.round||0)+' reading turns').join(' / ')
  }
  function download(text=wrap(profileStore)){
    const file=new Blob([text],{type:'application/json'})
    const url=URL.createObjectURL(file),a=document.createElement('a')
    a.href=url
    a.download='Alif-to-Ayah-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'-'+crypto.getRandomValues(new Uint16Array(1))[0]+'.json'
    document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),60000)
  }
  function warn(){
    if(!blocked||document.getElementById('save-warning'))return
    const panel=document.createElement('section')
    panel.id='save-warning';panel.className='safety-overlay'
    const reason=blocked==='conflict'?'Another tab changed this progress. This tab has paused to protect the newer lesson.':
      blocked==='damaged'?'The main record could not be read. Its original data is still here. Open recovery to check the saved copies.':
      'This browser could not save the lesson. Save a file now before closing the page. Check free space and allow website storage.'
    panel.innerHTML='<div class="safe-card" role="alertdialog" aria-modal="true"><h2>Protect your progress</h2><p>'+reason+'</p>'+
      '<button class="btn-primary" id="rescue-save">Save this tab to a file</button>'+
      '<button class="btn-sec" id="rescue-next">'+(blocked==='damaged'?'Open recovery':blocked==='conflict'?'Load the newer lesson':'Try saving again')+'</button><small role="status"></small></div>'
    document.body.append(panel)
    panel.querySelector('#rescue-save').onclick=()=>{
      try{download();panel.querySelector('small').textContent='Keep the file in Files or your downloads.'}
      catch{panel.querySelector('small').textContent='File saving failed. Keep this screen open.'}
    }
    panel.querySelector('#rescue-next').onclick=()=>{
      if(blocked==='conflict'){location.reload();return}
      if(blocked==='damaged'){
        panel.remove();if(window.Reading)Reading.home()
        document.querySelector('#reading [data-do=solo]')?.click()
        openAdultGate('verifier');return
      }
      blocked='';panel.remove()
      if(saveState())location.reload()
    }
  }
  function db(){
    return dbTask||=new Promise((resolve,reject)=>{
      const task=indexedDB.open(database,1)
      task.onupgradeneeded=()=>task.result.createObjectStore(shelf)
      task.onsuccess=()=>resolve(task.result)
      task.onerror=()=>reject(task.error)
      task.onblocked=()=>reject(new Error('Recovery unavailable'))
    })
  }
  async function flush(){
    if(running)return
    running=true
    try{
      const conn=await db()
      while(pending){
        const {text,raw}=pending
        pending=null
        if(localStorage.getItem(PROFILES_KEY)!==raw)continue
        const row={time:Date.now(),text}
        await new Promise((resolve,reject)=>{
          const tx=conn.transaction(shelf,'readwrite'), table=tx.objectStore(shelf)
          const slot='day-'+new Date().getDay()
          // Losing the primary store can leave just the older, single-child mirror.
          // Keep the last complete record even if that mirror starts saving again.
          if(missing){
            const prior=table.get('latest')
            prior.onsuccess=()=>{if(prior.result)table.put(prior.result,'before-loss')}
          }
          const req=table.get(slot)
          req.onsuccess=()=>{
            if(!req.result||new Date(req.result.time).toDateString()!==new Date(row.time).toDateString())table.put(row,slot)
          }
          table.put(row,'latest')
          tx.oncomplete=resolve
          tx.onabort=()=>reject(tx.error)
        })
        failed=false;latest=row;missing=false
      }
    }catch{dbTask=null;failed=true}
    finally{running=false;updateLabel()}
  }
  function write(){
    try{
      const current=localStorage.getItem(PROFILES_KEY)
      if(current!==disk)blocked='conflict'
      if(blocked){warn();return false}
      const raw=JSON.stringify(profileStore)
      if(raw===disk){
        if(!dbTask&&!state.isTest&&Object.values(profileStore.profiles).some(meaningful)){
          pending={text:wrap(profileStore),raw}
          flush()
        }
        return true
      }
      localStorage.setItem(PROFILES_KEY,raw)
      if(localStorage.getItem(PROFILES_KEY)!==raw){blocked='conflict';warn();return false}
      disk=raw
      if(profileStore.activeId==='khalid'){
        try{localStorage.setItem(STORE_KEY,JSON.stringify(state))}catch{}
      }
      if(!state.isTest&&Object.values(profileStore.profiles).some(meaningful)){
        pending={text:wrap(profileStore),raw}
        flush()
      }
      return true
    }catch{
      blocked='disabled';warn();return false
    }
  }
  function beforeChange(storageKey){
    try{
      if(localStorage.getItem(PROFILES_KEY)!==disk){blocked='conflict';warn();return false}
      if(blocked&&!(blocked==='damaged'&&storageKey===PRE_RESTORE_KEY))return false
      const previous=blocked==='damaged'?disk:JSON.stringify(snapshot(profileStore))
      localStorage.setItem(storageKey,previous)
      if(localStorage.getItem(storageKey)!==previous)return false
      if(blocked==='damaged')blocked=''
      return true
    }catch{return false}
  }
  function label(){
    return failed?'Extra recovery copies unavailable. Save a file.':latest?'Recovery copy · '+new Date(latest.time).toLocaleString():'A recovery copy is made as you practice.'
  }
  function updateLabel(){
    const el=document.getElementById('safe-time')
    if(el)el.textContent=label()
  }
  function panel(){
    return '<section class="verifier-card safe-tools" id="parent-backup"><div class="safe-line"><h2>Progress &amp; recovery</h2><span>On this device · v8</span></div>'+
      '<div class="safe-stats"><div><b>Solo · Ch '+Number(state.activeChapterId)+'</b>'+soloCount(state)+' cards practiced</div><div><b>Read with Baba</b>'+(state.reading?.round||0)+' turns · Ch '+(state.reading?.ch||1)+'</div></div>'+
      '<p id="safe-time">'+escHtml(label())+'</p><p>'+(Sync.on?'Phones in sync keep one record. A file is still the safest copy.':'Each browser keeps its own progress. Save a file to Files or iCloud Drive on each device in case its data is cleared.')+'</p>'+
      '<button type="button" class="btn-primary" onclick="downloadBackupFile()">Save backup file</button>'+
      '<p id="backup-status" role="status">'+escHtml(backupMsg||'Last export · '+getLastBackupLabel())+'</p>'+
      '<div class="safe-line"><button class="btn-sec" onclick="ProgressSafe.list()">Recovery copies</button>'+
      '<label class="btn-sec">Restore file<input type="file" accept="application/json,.json,text/plain" style="display:none" onchange="restoreFromFileInput(this)"></label></div>'+
      '<details><summary>Copy or paste a backup</summary><div class="safe-line"><button class="btn-sec" onclick="copyBackupText()">Copy backup</button><button class="btn-sec" id="paste-open">Paste backup</button></div></details></section>'
  }
  function time(ts){return new Date(ts).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}
  async function list(){
    if(!babaActive()||state.isTest)return
    const task=modal={type:'recovery',loading:true};render()
    const rows=[]
    for(const [k,title] of [[PRE_RESTORE_KEY,'Before last restore'],['alif_before_handoff','Before FaceTime and Solo were joined'],['alif_before_placement','Before placement']]){
      try{
        const ps=JSON.parse(localStorage.getItem(k))
        if(usable(ps))rows.push({title,text:wrap(ps)})
      }catch{}
    }
    try{
      const conn=await db()
      const all=await new Promise((resolve,reject)=>{
        const req=conn.transaction(shelf).objectStore(shelf).getAll()
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
      })
      for(const row of all.sort((a,b)=>b.time-a.time)){
        if(!rows.some(x=>x.text===row.text)&&parseBackupText(row.text).ps)rows.push({title:time(row.time),text:row.text})
      }
    }catch{failed=true}
    if(modal!==task||!babaActive())return
    copies=rows;task.loading=false;render()
  }
  function menu(){
    return '<div class="modal-bg"><div class="sheet safe-tools" role="dialog" aria-label="Recovery copies"><h2>Recovery copies</h2><p>Select a copy to preview. You will confirm before anything changes.</p>'+
      (modal.loading?'<p>Checking this device…</p>':copies.length?copies.map((row,i)=>'<button class="btn-sec safe-copy" onclick="ProgressSafe.preview('+i+')"><b>'+escHtml(row.title)+'</b><small>'+escHtml(describe(JSON.parse(row.text).profileStore))+'</small></button>').join(''):'<p>No recovery copies found. Try a saved file or the Solo level check.</p>')+
      '<button class="btn-gold" onclick="closeModal()">Done</button></div></div>'
  }
  function preview(i){if(babaActive()&&modal?.type==='recovery'&&copies[i])offerRestore(copies[i].text)}
  function keepBoth(){
    if(!babaActive()||modal?.type!=='restore_confirm')return
    const merged=snapshot(profileStore)
    for(const [id,p] of Object.entries(modal.ps.profiles)){
      const key='copy_'+crypto.getRandomValues(new Uint32Array(2)).join('_')
      merged.profiles[key]={...p,profileName:String(p.profileName||'Child').slice(0,16)+' · copy'}
      if(id===modal.ps.activeId)merged.activeId=key
    }
    modal.ps=merged;confirmRestore()
  }
  function boot(){
    if(blocked){warn();return}
    db().then(conn=>{
      const request=conn.transaction(shelf).objectStore(shelf).get('latest')
      request.onsuccess=()=>{
        if(request.result&&(!latest||latest.time<request.result.time)){
          latest=request.result;updateLabel()
          if(!Object.values(profileStore.profiles).some(meaningful)){
            const recovery=document.getElementById('prior-recovery')
            if(recovery)recovery.hidden=false
          }
        }
      }
    }).catch(()=>{failed=true;updateLabel()})
  }
  document.addEventListener('click',e=>{
    if(e.target.id==='paste-open'&&babaActive()){modal={type:'restore_paste',text:''};render()}
  })
  return {count:soloCount,initial,usable,damaged,snapshot,describe,meaningful,wrap,write,beforeChange,download,panel,list,menu,preview,keepBoth,boot,
    get hasCopy(){return !!latest},get problem(){return blocked}}
})()
