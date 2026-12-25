import {words, cut, start, step, answer, path, where, dayOf, owed} from './lesson.js'
import {ear, mic, chime, reciter} from './ear.js'
import {open, db, me, save as keep, add, seat, usable, backup, restore} from './store.js'
import {share, merge, empty} from './share.js'

const app = document.getElementById('app'), note = document.getElementById('note')
const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c])
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d])
let Q, first, screen = 'home', V = null, kid = null, noteTimer
const save = () => { share.soon(); if (!keep()) toast('This phone could not save. Free some space, then try again.') }
function toast(t) { note.textContent = t.replace(/\bBaba\b/g, () => Account.parent()); note.className = 'on'; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.className = '' }, 4200) }
const name = s => Q[s-1].en, text = (s, a) => words(Q[s-1].text[a-1])
const span = units => { const a = units[0][0], b = units.at(-1)[0]; return a === b ? 'ayah ' + a : 'ayahs ' + a + ' to ' + b }
const isPart = (s, u) => u[1] > 1 || u[2] < text(s, u[0]).length
const label = p => name(p.s) + ', ' + span(p.units) + (isPart(p.s, p.units[0]) || isPart(p.s, p.units.at(-1)) ? ' (part)' : '')
const button = (act, t, cls = '', more = '') => `<button data-do="${act}" class="${cls}" ${more}>${t}</button>`

// ---------------------------------------------------------------- what is next
function today() {
  const l = me(), sent = l.portions.find(p => p.baba && !p.baba.ok)
  if (l.lesson) { const p = l.lesson.p; return {do: 'resume', title: label(p), line: l.lesson.L.kind === 'new' ? 'Pick up where you stopped' : 'Finish reciting it', go: 'Continue'} }
  if (sent) return {do: 'again', p: sent, title: label(sent), line: 'Baba asked to hear this one again', go: 'Practise it'}
  const old = owed(l.portions)[0]
  if (old) return {do: 'check', p: old, title: label(old), line: 'First, say your last lesson from memory', go: 'Recite'}
  const made = l.portions.filter(p => p.made === dayOf()), n = fresh(l)
  if (!n) return {do: '', title: 'Mā shāʾ Allāh', line: 'There is no next ayah in this direction. Baba can pick another surah.'}
  return {do: 'new', n, title: label(n), line: made.length ? 'Today’s lesson is done. This one is for tomorrow.' : 'Today’s new lesson', go: made.length ? 'Start it early' : 'Start', calm: !!made.length}
}
function fresh(l) {
  const {s, at, ayahs} = l.plan
  if (!s) return null
  const c = cut(s, Q[s-1].text, at, ayahs)
  return c.units.length ? {s, units: c.units, next: c.next} : null
}
function advance(l, next) {
  const p = l.plan
  if (next) { p.at = next; return }
  const s = p.s + (p.back ? -1 : 1); p.at = {ayah: 1, word: 1}; p.s = s >= 1 && s <= 114 ? s : 0
}

// ---------------------------------------------------------------- screens
function render() {
  document.body.dataset.screen = screen
  app.innerHTML = Account.voice(me() ? {home, lesson, done, baba: parent, pin}[screen]() : welcome())
  if (screen === 'lesson') paint()
}
function options(s) { return Q.map((x, i) => `<option value="${i+1}" ${i+1 === s ? 'selected' : ''}>${i+1}. ${html(x.en)}</option>`).join('') }
const welcome = () => `<section class="welcome"><p class="mark" dir="rtl">ٱقْرَأْ</p><h1>Salām, ${html(kid.name)}</h1>
  <p>Learn the Quran by heart, one ayah at a time. The phone listens as you recite.</p>
  <form id="hello"><label>Start from which surah?<select name="s">${options(114)}</select></label>
  <label>Start at ayah<input name="a" type="number" inputmode="numeric" min="1" value="1"></label>
  <button class="main">Begin</button></form><a class="quiet" href="index.html?who">Back</a></section>`

function home() {
  const l = me(), t = today(), all = l.portions, by = new Map()
  all.forEach(p => { if (!by.has(p.s)) by.set(p.s, []); by.get(p.s).push(p) })
  const ayahs = new Set(all.flatMap(p => p.units.map(u => p.s + ':' + u[0]))).size, heard = all.filter(p => p.baba?.ok).length
  return `<header class="top"><a class="chip" href="index.html?who">Switch</a><b>Memorizing</b>${button('baba', 'Baba', 'chip')}</header>
  <h1 class="hi">Salām, ${html(l.name)}</h1>
  <section class="today ${t.calm ? 'calm' : ''}"><p>${t.line}</p><h2>${html(t.title)}</h2>
    ${t.n || t.p ? `<p class="taste" dir="rtl" lang="ar">${html(peek(t.n || t.p, t.do !== 'new'))}</p>` : ''}
    ${t.do ? button(t.do, t.go, t.calm ? '' : 'main') : ''}</section>
  ${listening()}${share.h ? `<p class="sum" id="cloud">${share.note || 'Connecting…'}</p>` : ''}
  ${all.length ? `<section class="mine"><h3>By heart</h3><p class="sum">${ayahs} ${ayahs === 1 ? 'ayah' : 'ayahs'}${heard ? ' · ' + heard + ' of ' + all.length + ' lessons heard by Baba' : ''}</p>
    ${[...by].map(([s, ps]) => `<div class="surah"><b>${html(name(s))}</b><span>${ps.map(p => button('open', chipText(p), p.baba?.ok ? 'gold' : p.baba ? 'sent' : '', `data-id="${p.id}" aria-label="Recite ${html(label(p))}"`)).join('')}</span></div>`).join('')}
    <p class="key"><i class="gold"></i>Baba heard it <i></i>Waiting for Baba</p></section>` : ''}`
}
const chipText = p => { const a = p.units[0][0], b = p.units.at(-1)[0]; return a === b ? a : a + '–' + b }
const peek = (p, hide) => { const u = p.units[0], w = text(p.s, u[0]).slice(u[1]-1, u[2]); return w.slice(0, 3).join(' ') + (w.length > 3 || hide ? ' …' : '') }
function listening() {
  if (ear.state === 'ready') return ''
  if (ear.state === 'loading') return `<section class="ear" id="ear">${loadingBar()}</section>`
  return `<section class="ear"><p>${ear.state === 'failed' ? 'Listening could not start on this phone. Lessons still work by tapping.' : 'Let the phone listen as you recite. It downloads once, about 56 MB, so use Wi-Fi. Your voice stays on this phone.'}</p>${button('ear', ear.state === 'failed' ? 'Try again' : 'Set up listening')}</section>`
}
const loadingBar = () => ear.part >= 1 ? '<p>Getting ready to listen…</p><progress></progress>' : `<p>Setting up listening · ${Math.round(ear.part*100)}%</p><progress max="1" value="${ear.part}"></progress>`
ear.onchange(() => {
  const box = document.getElementById('ear')
  if (box && ear.state === 'loading') box.innerHTML = loadingBar()
  else if (screen === 'home') render()
  else if (screen === 'lesson') {
    if (ear.state === 'ready' && V.tapWaiting) { V.tapWaiting = false; V.tap = false; if (['idle'].includes(V.state)) render(); toast('The phone can listen now.') }
    else if (ear.state === 'failed') V.tapWaiting = false
  }
})

// ---------------------------------------------------------------- a lesson
function begin(p, kind, old = null) {
  const l = me()
  if (!old) { l.lesson = {p, L: start(p.id, l.plan.reads, kind)}; save() }
  V = {p, L: l.lesson.L, n: p.units.length, tap: ear.state !== 'ready', tapWaiting: ear.state === 'loading'}
  if (ear.state === 'off' && remembered()) { ear.load(); V.tapWaiting = true }
  screen = 'lesson'; awake(); go()
}
const remembered = () => { try { return localStorage.getItem('alif.hifz.ear') === '1' } catch { return false } }
function go(auto = false) {
  const s = V.step = step(V.L, V.n)
  if (!s) return finish()
  if (!V.tapWaiting && ear.state === 'ready' && !V.byHand) V.tap = false
  V.words = []
  for (let u = s.from; u <= s.to; u++) { const [a, f, t] = V.p.units[u]; for (let w = f; w <= t; w++) V.words.push({a, w, u, t: text(V.p.s, a)[w-1], last: w === text(V.p.s, a).length}) }
  V.open = new Set(); V.marks = []; V.hints = 0; V.msg = ''; V.state = 'idle'; V.nudge = false
  V.key = s.mode + s.from + '-' + s.to + s.why
  render(); scrollTo(0, 0)
  if (auto && !V.tap && mic.open) listen()
}
function lesson() {
  const s = V.step, rail = V.L.kind === 'new' && !V.L.fix ? railLine() : ''
  const whole = s.mode === 'look' ? s.why === 'fix' ? 'Look at this one again' : 'Read it while looking' : s.why === 'whole' ? 'The whole lesson from memory' : s.why === 'join' ? 'Join them, from memory' : s.why === 'check' ? 'From memory' : 'Now from memory'
  const bism = V.p.units[s.from][0] === 1 && V.p.units[s.from][1] === 1 && ![1, 9].includes(V.p.s)
  return `<header class="top">${button('leave', 'Close', 'chip')}<b>${html(name(V.p.s))}</b>${button('mode', V.tap ? 'Listen to me' : 'Tap instead', 'chip', V.tapWaiting ? 'disabled' : '')}</header>
  ${rail}<div class="ask"><h1>${whole}</h1>${s.need > 1 ? `<div class="pips" role="img" aria-label="${s.have} of ${s.need} done">${Array.from({length: s.need}, (_, i) => `<i class="${i < s.have ? 'on' : ''}"></i>`).join('')}</div>` : ''}</div>
  <section class="page ${s.mode} n${V.words.length > 60 ? 4 : V.words.length > 28 ? 3 : V.words.length > 12 ? 2 : 1}" dir="rtl" lang="ar">${bism ? `<p class="bism">${html(Q[0].text[0])}</p>` : ''}
  <p class="ink">${V.words.map((w, i) => `<span class="w" data-w="${i}" data-a="${w.a}"><span>${html(w.t)}</span></span>${w.last ? `<span class="end">\u06dd${ar(w.a)}</span>` : i === V.words.length - 1 || V.words[i+1].u !== w.u ? '<span class="cutmark" aria-hidden="true">·</span>' : ''}`).join(' ')}</p></section>
  <footer class="foot"><p class="msg" id="msg" role="status"></p><div class="dock" id="dock"></div></footer>`
}
function railLine() {
  const at = where(V.L), p = path(V.n)
  return `<ol class="rail" aria-hidden="true">${p.map((x, i) => `<li class="${x.join || x.whole ? 'join' : ''} ${i < at && !(x.whole && at === 1e6) ? 'past' : i === at || x.whole && at === 1e6 ? 'now' : ''}">${x.whole ? '✦' : x.join ? '1–' + (x.unit+1) : x.unit+1}</li>`).join('')}</ol>`
}
/** Shows the words as they stand, without redrawing the page. */
function paint() {
  const s = V.step, cover = s.mode === 'recall' && !['verdict', 'mark'].includes(V.state)
  app.querySelectorAll('.w').forEach(el => {
    const i = +el.dataset.w, m = V.marks[i]
    el.className = 'w' + (cover && !V.open.has(i) ? ' cover' : '') + (m && m !== 'ok' ? ' ' + m : '') + (s.mode === 'look' && V.state === 'listening' && V.open.has(i) ? ' said' : '') + (V.state === 'playing' && V.playing === +el.dataset.a ? ' playing' : '')
  })
  document.getElementById('msg').textContent = V.msg
  if (V.state === 'listening' && V.open.size) follow()
  document.getElementById('dock').innerHTML = dock()
}
/** Keeps the word she is on in sight when the passage is longer than the screen. */
function follow() {
  const el = app.querySelector(`.w[data-w="${Math.min(Math.max(...V.open) + 1, V.words.length - 1)}"]`), foot = app.querySelector('.foot')
  if (el && el.getBoundingClientRect().bottom > foot.getBoundingClientRect().top - 40) el.scrollIntoView({block: 'center', behavior: 'smooth'})
}
function dock() {
  const s = V.step, look = s.mode === 'look', st = V.state
  const hear = button('hear', st === 'playing' ? 'Stop' : 'Hear it', 'side')
  if (st === 'opening') return `<button class="main" disabled>Opening the microphone…</button>`
  if (st === 'thinking') return `<button class="main" disabled>Checking…</button>`
  if (st === 'good') return ''
  if (st === 'playing') return button('hear', 'Stop', 'main')
  if (st === 'listening') return (look ? '' : button('hint', 'Hint', 'side' + (V.nudge ? ' nudge' : ''))) + `<button data-do="stop" class="main live" id="live"><i></i>Listening. Tap when done</button>` + (look && s.why === 'new' ? button('ready', 'I’m ready to cover it', 'link') : '')
  if (st === 'verdict') return hear + button('next', V.result === 'slipped' ? 'Look, then try again' : 'Try again', 'main') + (V.nothing ? '' : button('right', 'I said it right', 'link'))
  if (st === 'mark') return button('marked', V.marks.some(m => m === 'missed') ? 'Look, then try again' : 'All correct', 'main')
  if (look) {
    if (V.tap) return hear + button('read', 'I read it', 'main') + (s.why === 'new' ? button('ready', 'I’m ready to cover it', 'link') : '')
    return s.why === 'new' && !s.have && V.L.listened !== V.key ? button('first', 'Listen first', 'main') + button('listen', 'Read it now', 'link half') + button('ready', 'I already know it', 'link half') : hear + button('listen', 'Read aloud', 'main') + (s.why === 'new' ? button('ready', 'I’m ready to cover it', 'link') : '')
  }
  if (V.tap) return button('hint', 'Hint', 'side') + button('check', 'Show it', 'main') 
  return button('listen', 'Recite', 'main')
}
async function listen() {
  if (V.tap) return
  const mine = V; V.state = 'opening'; if (!mic.open) paint()
  try { await mic.start() } catch (e) {
    if (V !== mine || screen !== 'lesson') return
    V.state = 'idle'; V.tap = V.byHand = true
    render(); V.msg = e.name === 'NotAllowedError' ? 'The microphone is off for this app. Allow it in Settings, or keep going by tapping.' : 'No microphone was found. Keep going by tapping.'; paint(); return
  }
  if (V !== mine || screen !== 'lesson') return
  V.state = 'listening'; V.open = new Set(); V.marks = []; V.hints = 0; V.msg = ''; V.nudge = false
  ear.begin(V.words.map(w => [V.p.s, w.a, w.w]), me().plan.vowels, heard)
  mic.level = x => document.getElementById('live')?.style.setProperty('--level', x.toFixed(2))
  paint()
}
function heard(m) {
  if (screen !== 'lesson') return
  if (m.t === 'open' && V.state === 'listening') { m.open.forEach((x, i) => { if (x) V.open.add(i) }); V.nudge = false; paint() }
  else if (m.t === 'complete' && V.state === 'listening') stop()
  else if (m.t === 'stuck' && V.state === 'listening' && V.step.mode === 'recall') { V.nudge = true; paint() }
  else if (m.t === 'verdict') verdict(m)
  else if (m.t === 'fail') { ear.drop(); V.tap = V.byHand = true; V.state = 'idle'; render(); V.msg = 'Listening stopped. Keep going by tapping.'; paint() }
}
function stop() { ear.finish(); V.state = 'thinking'; paint() }
function verdict(m) {
  const s = V.step, bad = m.words.map((x, i) => x === 'ok' ? -1 : i).filter(i => i >= 0), firm = bad.filter(i => ['wrong', 'missed'].includes(m.words[i]))
  const none = m.heard < 2 || !m.spoke && bad.length === m.words.length
  V.marks = m.words
  if (none) { V.marks = []; V.result = 'unsure'; V.nothing = true; V.state = 'verdict'; V.msg = 'I couldn’t hear you. Hold the phone a little closer.'; if (s.mode === 'look') V.state = 'idle'; return paint() }
  V.nothing = false
  if (s.mode === 'look') {
    if (bad.length > m.words.length * .4) { V.state = 'idle'; V.marks = []; V.msg = 'I didn’t catch that reading. Read it once more.'; return paint() }
    V.state = 'good'; V.msg = bad.length ? 'Good. Take care with the marked word.' : 'Good.'; V.marks = m.words.map(x => x === 'ok' ? x : 'again'); paint()
    return later(bad.length ? 1900 : 650, () => { take('read'); go(sameAgain()) })
  }
  if (!bad.length) return good()
  V.result = firm.length ? 'slipped' : 'unsure'; V.state = 'verdict'
  // More than half of it unlike the ayah: she said something else. Marking single words would only confuse.
  const lost = bad.length >= m.words.length * .5 && m.words.length > 2
  V.badUnits = [...new Set(V.words.map(w => w.u))].filter(u => { const mine = V.words.map((w, i) => w.u === u ? m.words[i] : 0).filter(Boolean); return lost ? mine.filter(x => x !== 'ok').length >= mine.length * .5 : mine.some(x => x === 'wrong' || x === 'missed') })
  if (lost) { V.result = 'slipped'; V.marks = [] }
  V.msg = lost ? 'That didn’t sound like this ayah. Look at how it starts.' : firm.length ? (firm.length === 1 ? 'One word to fix.' : firm.length + ' words to fix.') : bad.some(i => m.words[i] === 'haraka') ? 'Check the haraka on the marked word, then say it again.' : 'I didn’t hear the marked word clearly. Say it once more.'
  paint()
}
function good() {
  V.state = 'good'; V.open = new Set(V.words.map((_, i) => i)); V.marks = []
  V.msg = V.hints ? 'Correct, with a hint. Now once without it.' : V.step.why === 'join' ? 'Joined.' : V.step.why === 'whole' ? 'The whole lesson, from memory.' : 'Correct.'
  if (!V.hints) chime()
  paint(); later(V.hints ? 1500 : 1100, () => { take(V.hints ? 'helped' : 'clean'); go(sameAgain()) })
}
let waiting
const later = (ms, f) => { const mine = V; clearTimeout(waiting); waiting = setTimeout(() => { if (V === mine && screen === 'lesson') f() }, ms) }
/** Moves the lesson on and keeps it, so closing the app never loses her place. */
function take(how) {
  const s = V.step, slips = how === 'slipped' ? V.words.filter((_, i) => ['wrong', 'missed'].includes(V.marks[i])) : []
  slips.forEach(w => { const k = w.a + '.' + w.w; V.L.slips[k] = (V.L.slips[k] || 0) + 1 })
  V.before = V.key; answer(V.L, V.n, how, how === 'slipped' && !V.tap ? V.badUnits : slips.map(w => w.u)); save()
}
function sameAgain() { const s = step(V.L, V.n); return !!s && s.mode + s.from + '-' + s.to + s.why === V.before }

async function hear() {
  if (V.state === 'playing') { reciter.stop(); return }
  ear.drop(); const back = ['verdict'].includes(V.state) ? V.state : 'idle', first = V.first; V.first = false
  const list = [...new Set(V.words.map(w => w.a))].map(a => [V.p.s, a, number(V.p.s, a)]), mine = V, key = V.key
  V.state = 'playing'; V.msg = ''; paint()
  let ok = false
  try { ok = await reciter.play(list, a => { V.playing = a; if (screen === 'lesson') paint() }) }
  catch { if (V === mine && screen === 'lesson') toast('The Sheikh’s voice needs the internet.') ; ok = null }
  if (V !== mine || V.key !== key || screen !== 'lesson') return
  V.playing = 0; V.state = back; V.L.listened = key; paint()
  if (first && ok !== false) listen()
}
const number = (s, a) => first[s-1] + a
function finish() {
  const l = me(), {p, L} = V, day = dayOf(), was = Object.keys(L.slips).length
  if (L.kind === 'new') { l.portions.push({id: p.id, s: p.s, units: p.units, made: day, tries: L.tries, slips: L.slips, disputed: L.disputed || {}, checks: [], baba: null}); advance(l, p.next) }
  else {
    const q = l.portions.find(x => x.id === p.id)
    if (q) { q.checks.push({day, clean: true, slips: Object.keys(L.slips)}); q.checks = q.checks.slice(-60); if (q.baba && !q.baba.ok) q.baba = null
      for (const k in L.disputed || {}) q.disputed[k] = (q.disputed[k] || 0) + 1
      for (const k in L.slips) q.slips[k] = (q.slips[k] || 0) + L.slips[k] }
  }
  if (!l.days.includes(day)) l.days = [...l.days, day].slice(-400)
  l.lesson = null; save(); close(); screen = 'done'; V = {p, L, was}; render()
}
function done() {
  const isNew = V.L.kind === 'new', t = today()
  return `<section class="done"><p class="mark" dir="rtl">مَا شَاءَ ٱللَّه</p><h1>${isNew ? 'You know it by heart' : 'Still by heart'}</h1><p>${html(label(V.p))}</p>
  <p class="quietly">${isNew ? 'Recite it to Baba, and in your prayers today. Tomorrow it comes first, before anything new.' : V.was ? 'You repaired the words you slipped on.' : 'Not one slip.'}</p>
  ${isNew ? button('tell', 'Tell Baba', 'main') + button('home', 'Done', 'link') : t.do === 'new' && !t.calm || t.do === 'check' ? button(t.do, t.do === 'new' ? 'Start the new lesson' : 'Recite the next one', 'main') + button('home', 'Later', 'link') : button('home', 'Done', 'main')}</section>`
}
function close() { clearTimeout(waiting); ear.drop(); mic.close(); reciter.stop(); lock?.release?.().catch(() => {}); lock = null }
let lock = null
async function awake() { try { lock = await navigator.wakeLock?.request('screen') } catch {} }

// ---------------------------------------------------------------- Baba
const pin = () => `<header class="top">${button('home', 'Back', 'chip')}<b>Baba</b><span></span></header><section class="welcome"><h1>Baba’s page</h1>
  <form id="pin"><label>Family code<input name="code" type="password" autocomplete="off" maxlength="12" required></label><label class="tick"><input type="checkbox" name="own">This is my phone. Don’t ask again here.</label><button class="main">Open</button></form></section>`
function parent() {
  const l = me(), p = l.plan, wait = l.portions.filter(x => !x.baba), row = x => {
    const word = k => { const [a, w] = k.split('.').map(Number); return text(x.s, a)[w-1] }
    const slips = Object.entries(x.slips).sort((a, b) => b[1] - a[1]).slice(0, 6), said = Object.keys(x.disputed || {})
    return `<article><h4>${html(label(x))}</h4><p>${x.made === dayOf() ? 'Memorized today' : 'Memorized ' + when(x.made)} · ${x.tries} ${x.tries === 1 ? 'recitation' : 'recitations'}${x.checks.length ? ' · said again ' + when(x.checks.at(-1).day) : ''}</p>
      ${slips.length ? `<p>Slipped on <span class="ws" dir="rtl" lang="ar">${slips.map(([k]) => html(word(k))).join('، ')}</span></p>` : ''}${said.length ? `<p class="care">The phone questioned these. ${html(l.name)} said they were right: <span class="ws" dir="rtl" lang="ar">${said.map(k => html(word(k))).join('، ')}</span></p>` : ''}
      <details><summary>Show the ayahs</summary><p class="read" dir="rtl" lang="ar">${x.units.map(u => html(text(x.s, u[0]).slice(u[1]-1, u[2]).join(' ')) + (u[2] === text(x.s, u[0]).length ? ' \u06dd' + ar(u[0]) : '')).join(' ')}</p></details>
      <div class="two">${x.baba?.ok ? `<span class="ok">You heard it ${when(x.baba.day)}</span>` : button('heard', 'I heard it. Correct', 'main', `data-id="${x.id}"`)}${x.baba && !x.baba.ok ? '<span class="ok">Sent back</span>' : button('back', 'Send back', '', `data-id="${x.id}"`)}</div></article>` }
  const heardOnes = l.portions.filter(x => x.baba)
  return `<header class="top">${button('home', 'Back', 'chip')}<b>Baba</b><a class="chip" href="index.html?family">Family</a></header>
  <section class="card"><h3>Listen to ${html(l.name)}</h3>${wait.length ? `<p>Have these recited to you. The phone helps with practice. You decide if it is right.</p>${wait.slice(-8).reverse().map(row).join('')}` : '<p>Nothing is waiting for you.</p>'}</section>
  <section class="card"><h3>The plan</h3>
    <label>Next surah<select data-set="s">${p.s ? '' : '<option selected>Choose</option>'}${options(p.s)}</select></label>
    <label>Next ayah<select data-set="a">${p.s ? Q[p.s-1].text.map((_, i) => `<option ${i+1 === p.at.ayah ? 'selected' : ''}>${i+1}</option>`).join('') : ''}</select></label>
    <label>Ayahs in a lesson<select data-set="ayahs">${[1,2,3,4,5,6,7].map(n => `<option ${n === p.ayahs ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Readings before covering<select data-set="reads">${[2,3,5,7,10].map(n => `<option ${n === p.reads ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>After this surah<select data-set="back"><option value="1" ${p.back ? 'selected' : ''}>Go toward Al-Baqarah</option><option value="0" ${p.back ? '' : 'selected'}>Go toward An-Nas</option></select></label>
    <label>Question a wrong haraka<select data-set="vowels"><option value="1" ${p.vowels ? 'selected' : ''}>Yes</option><option value="0" ${p.vowels ? '' : 'selected'}>No</option></select></label></section>
  ${heardOnes.length ? `<section class="card"><details><summary>Lessons you have marked (${heardOnes.length})</summary>${heardOnes.slice().reverse().map(row).join('')}</details></section>` : ''}
  <section class="card"><h3>Keep the progress safe</h3><p>${share.h ? 'Every phone with your family code has it. A saved copy is a second safety.' : 'It lives on this phone only. Save a copy after a few lessons.'}</p><div class="two">${button('backup', 'Save a copy')}${button('pick', 'Restore a copy')}</div><input type="file" id="file" accept=".json,application/json" hidden></section>
  <p class="credit">Text: Tanzil Project. Voice: Sheikh Mahmoud Khalil al-Husary. Listening: Tilawa v6, Hafs. It is made for adult voices, so expect some misses with a child.</p>`
}
const when = d => { const n = Math.round((new Date(dayOf()) - new Date(d)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago' }
function report() {
  const {p, L} = V, w = Object.keys(L.slips).map(k => { const [a, i] = k.split('.').map(Number); return text(p.s, a)[i-1] })
  return `${me().name} memorized ${label(p)}, alḥamdulillāh.${w.length ? ' Words to listen for: ' + w.slice(0, 6).join('، ') : ' No slips.'}`
}

// ---------------------------------------------------------------- taps
const find = b => me().portions.find(p => p.id === b.dataset.id)
const acts = {
  home() { screen = 'home'; render() }, ear() { ear.load(); render() },
  new() { const n = fresh(me()); if (n) begin({id: Math.random().toString(36).slice(2, 10), ...n}, 'new') },
  resume() { begin(me().lesson.p, '', true) },
  check() { const p = owed(me().portions)[0]; if (p) begin({id: p.id, s: p.s, units: p.units}, 'check') },
  again() { const p = me().portions.find(x => x.baba && !x.baba.ok); begin({id: p.id, s: p.s, units: p.units}, 'check') },
  open(b) { const p = find(b); if (me().lesson) return toast('Finish the lesson you started first.'); begin({id: p.id, s: p.s, units: p.units}, 'check') },
  leave() { close(); screen = 'home'; V = null; render() },
  mode() { ear.drop(); if (V.tap && ear.state !== 'ready') { ear.load(); V.tapWaiting = true; render(); return toast('Setting up listening. Keep going by tapping.') } V.byHand = V.tap = !V.tap; if (V.tap) mic.close(); go() },
  listen, hear, stop, async first() {                                        // ask for the microphone before the Sheikh begins, not over him
    const mine = V, key = V.key
    if (!V.tap && !mic.open) { V.state = 'opening'; paint(); await mic.start().catch(() => {}); if (V !== mine || V.key !== key || screen !== 'lesson') return; V.state = 'idle' }
    V.first = true; hear()
  },
  read() { take('read'); go() }, ready() { ear.drop(); take('ready'); go() },
  hint() { const i = V.words.findIndex((_, i) => !V.open.has(i)); if (i >= 0) { V.open.add(i); V.hints++; V.nudge = false; paint() } },
  next() { const again = V.result === 'unsure'; take(V.result); go(); if (again && !V.tap && mic.open) listen() },
  right() { V.L.disputed ||= {}; V.words.forEach((w, i) => { if (V.marks[i] && V.marks[i] !== 'ok') { const k = w.a + '.' + w.w; V.L.disputed[k] = (V.L.disputed[k] || 0) + 1 } }); good() },
  marked() { if (V.marks.some(m => m === 'missed')) { V.result = 'slipped'; acts.next() } else good() },
  async tell() { const t = report(); try { if (navigator.share) await navigator.share({text: t}); else { await navigator.clipboard.writeText(t); toast('Copied. Paste it to Baba.') } } catch {} },
  baba() { if (!Account.get()) return toast('Make a family account first. Go back to the front page.'); screen = Account.unlocked() ? 'baba' : 'pin'; render() },
  heard(b) { find(b).baba = {ok: true, day: dayOf()}; save(); render() }, back(b) { find(b).baba = {ok: false, day: dayOf()}; save(); render(); toast('It will come up first next time.') },
  async backup() {
    const f = new File([backup()], 'memorizing-' + dayOf() + '.json', {type: 'application/json'})
    try { if (navigator.canShare?.({files: [f]})) return await navigator.share({files: [f]}) } catch (e) { if (e.name === 'AbortError') return }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000)
  },
  pick() { document.getElementById('file').click() }
}
app.addEventListener('click', e => {
  const b = e.target.closest('[data-do]')
  if (b) { if (b.dataset.do === 'check' && screen === 'lesson') { V.state = 'mark'; V.marks = []; V.msg = 'Tap any word you missed.'; return paint() } return acts[b.dataset.do]?.(b) }
  const w = e.target.closest('.w')
  if (w && V?.state === 'mark') { const i = +w.dataset.w; V.marks[i] = V.marks[i] === 'missed' ? 'ok' : 'missed'; paint() }
})
app.addEventListener('submit', e => {
  e.preventDefault(); const d = new FormData(e.target)
  if (e.target.id === 'hello') {
    const s = +d.get('s'), a = Math.max(1, Math.min(Q[s-1].text.length, +d.get('a') || 1))
    add(kid.id, kid.name, {s, at: {ayah: a, word: 1}}); save(); screen = 'home'; render()
  } else {
    if (!Account.unlock(d.get('code'), !!d.get('own'))) { e.target.reset(); return toast('That isn’t the family code.') }
    screen = 'baba'; render()
  }
})
app.addEventListener('change', async e => {
  if (e.target.id === 'file') { const f = e.target.files[0]; if (!f) return; const why = restore(await f.text()); toast(why || 'Restored.'); if (!why) { seat(kid); save(); render() } return }
  const k = e.target.dataset.set, v = e.target.value
  if (!k) return
  const p = me().plan
  if (k === 's') { p.s = +v || 0; p.at = {ayah: 1, word: 1} }
  else if (k === 'a') p.at = {ayah: +v, word: 1}
  else p[k] = k === 'back' || k === 'vowels' ? v === '1' : +v
  save(); if (['s', 'a'].includes(k)) render()
})
document.addEventListener('visibilitychange', () => {
  if (screen !== 'lesson') return
  if (document.hidden) { clearTimeout(waiting); ear.drop(); mic.close(); reciter.stop(); if (V.state === 'good') { take(V.step.mode === 'look' ? 'read' : V.hints ? 'helped' : 'clean') } if (V.state !== 'verdict' && V.state !== 'mark') go() }
  else awake()
})
window.Memorize = {get V() { return V }, get screen() { return screen }, ear, mic, reciter, me, db, render, today}

;(async () => {
  try {
    const r = await fetch('memorize/quran.json'); if (!r.ok) throw 0
    Q = (await r.json()).surahs; let n = 0; first = Q.map(s => { const at = n; n += s.text.length; return at })
    if (Q.length !== 114 || n !== 6236) throw 0
  } catch { app.innerHTML = '<p class="wait">The Quran text didn’t load. Check your connection.</p><button class="main" onclick="location.reload()">Try again</button>'; return }
  open()
  const q = new URLSearchParams(location.search), want = q.get('kid') || Account.chosen()?.id, member = Account.kids().find(k => k.id === want && k.does !== 'read')
  const old = !Account.get() && db().learners.find(l => l.id === want)
  if (!member && !old) return location.replace('index.html')
  kid = member || old; seat(kid)
  if (member) {
    Account.choose(kid.id)
    const link = share.start({code: kid.sync, get: me, idle: () => screen !== 'lesson', told: () => { const c = document.getElementById('cloud'); if (c) c.textContent = share.note },
      took: page => {
        const l = me(), next = l ? structuredClone(l) : empty(kid.id, kid.name)
        if (!merge(next, page) && l || !usable(next)) return             // nothing new, or a page that would leave a damaged record
        if (l) db().learners[db().learners.indexOf(l)] = next; else db().learners.push(next)
        keep(); if (['home', 'baba'].includes(screen) && !app.contains(document.activeElement?.closest?.('select'))) render()
      }})
    if (!me()) await Promise.race([link, new Promise(r => setTimeout(r, 6000))])      // a new phone: look for the child's record first
  }
  if (q.has('parent') && me() && Account.unlocked()) screen = 'baba'
  render()
  if (remembered()) ear.load()
})()
