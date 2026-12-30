import {words, cut, start, step, answer, far, gap, front, dayOf, owed} from './lesson.js'
import {ear, mic, chime, reciter} from './ear.js'
import {open, db, me, save as keep, add, seat, usable, backup, restore} from './store.js'
import {share, merge, empty} from './share.js'
import * as R from './review.js'

const app = document.getElementById('app'), note = document.getElementById('note')
const html = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c])
const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d])
let Q, first, screen = 'home', V = null, kid = null, seek = '', noteTimer
const save = () => { share.soon(); if (!keep()) toast('This phone could not save. Free some space, then try again.') }
function toast(t) { note.textContent = Account.voice(t); note.className = 'on'; clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.className = '' }, 4200) }
const name = s => Q[s-1].en, text = (s, a) => words(Q[s-1].text[a-1])
const span = units => { const a = units[0][0], b = units.at(-1)[0]; return a === b ? 'ayah ' + a : 'ayahs ' + a + ' to ' + b }
const isPart = (s, u) => u[1] > 1 || u[2] < text(s, u[0]).length
const label = p => name(p.s) + ', ' + span(p.units) + (isPart(p.s, p.units[0]) || isPart(p.s, p.units.at(-1)) ? ' (part)' : '')
const button = (act, t, cls = '', more = '') => `<button data-do="${act}" class="${cls}" ${more}>${t}</button>`

// ---------------------------------------------------------------- what is next, in the surah that is in front
const mineIn = (l, s) => l.portions.filter(p => p.s === s)
function today() {
  const l = me(), s = l.plan.s
  if (l.lesson) return {do: 'resume', p: l.lesson.p, line: 'You are at ' + span(l.lesson.p.units), go: 'Continue'}
  const sent = mineIn(l, s).find(p => p.baba && !p.baba.ok)
  if (sent) return {do: 'check', p: sent, line: 'Baba asked to hear ' + span(sent.units) + ' again', go: 'Practise it'}
  const n = fresh(l), old = owed(mineIn(l, s))[0]
  if (old) return {do: 'check', p: old, line: 'First from memory: ' + span(old.units), go: 'Continue'}
  if (n) return {do: 'new', n, line: 'Next: ' + span(n.units) + ' of ' + Q[s-1].text.length, go: mineIn(l, s).length ? 'Continue' : 'Memorize'}
  return {do: '', line: 'You know this surah by heart'}
}
/** An open lesson always belongs to the surah in front. Two phones, or an older version, can leave it otherwise. */
function settleIn(l) {
  const x = l.lesson
  if (!l.plan.s) l.plan.s = 114, l.plan.at = gap(l.portions, 114, Q[113].text)
  if (!x || x.p.s === l.plan.s && x.L.kind === 'new') return
  if (x.L.kind === 'new') (l.places ||= {})[x.p.s] = {at: {ayah: x.p.units[0][0], word: x.p.units[0][1]}, lesson: x}
  l.lesson = null
}
function fresh(l) {
  const {s, at, ayahs} = l.plan
  if (!s || !at) return null
  const c = cut(s, Q[s-1].text, at, ayahs)
  return c.units.length ? {s, units: c.units, next: c.next} : null
}
/** After a lesson: on in the same surah, or to the next surah that still has something new. */
function advance(l, next) {
  const p = l.plan, was = p.s
  p.at = next || gap(l.portions, was, Q[was-1].text)
  if (p.at) return
  for (let s = was + (p.back ? -1 : 1); s >= 1 && s <= 114; s += p.back ? -1 : 1) if (gap(l.portions, s, Q[s-1].text) && !R.of(l, s)?.tries.some(t => t.whole && t.result === 'pass')) return front(l, s, Q[s-1].text)
}

// ---------------------------------------------------------------- screens
function render() {
  document.body.dataset.screen = screen
  app.innerHTML = Account.voice(me() ? {home, lesson, done, baba: parent, setup, pick: picker, result}[screen]() : welcome())
  if (screen === 'lesson') paint()
}
function options(s) { return Q.map((x, i) => `<option value="${i+1}" ${i+1 === s ? 'selected' : ''}>${i+1}. ${html(x.en)}</option>`).join('') }
const welcome = () => `<section class="welcome"><p class="mark" dir="rtl">ٱقْرَأْ</p><h1>Learn the Quran by heart</h1>
  <form id="hello"><label>Your name<input name="who" required maxlength="24" autocomplete="off"></label><button class="main">Start</button></form><a class="quiet" href="index.html">Back</a></section>`
/** Who is here. A parent goes back to the parent’s page. On a phone the parent handed over, holding the name does. */
const chip = () => Account.get() ? Account.unlocked() ? `<a class="chip" href="index.html?family">‹ Baba</a>` : `<a class="chip" href="index.html?both" ${Account.lent() ? 'data-hold' : kid.does === 'both' ? '' : 'onclick="return false"'}${Account.lent() && kid.does === 'both' ? ' onclick="location.href=this.href"' : ''}>${html(kid.name)}</a>` : `<a class="chip" href="index.html">${html(me().name)}</a>`

function home() {
  const l = me(); settleIn(l)
  const t = today(), s = l.plan.s, r = R.of(l, s), n = Q[s-1].text.length, weak = Object.keys(r?.marks || {}).length, st = R.status(l, s, Q)
  const known = !t.do || t.do === 'new' && !mineIn(l, s).length && r?.tries.some(x => x.whole && x.result !== 'more')
  const now = dueNow(l).filter(x => x !== s), others = mySurahs(l).filter(x => x !== s && !now.includes(x))
  return `<header class="top">${chip()}<span id="cloud" class="sum">${share.h ? share.note : ''}</span></header>
  <section class="today"><div class="which"><div><h1>${html(name(s))}</h1><p dir="rtl" lang="ar">${html(Q[s-1].ar)}</p></div>${button('pickup', 'Change', 'swap')}</div>
    <p>${known ? (r ? (st.key === 'due' ? 'Ready to review' : st.text || 'You know this surah by heart') : 'You know this surah by heart') : t.line}</p>
    ${known ? button('test', 'Recite from memory', 'main') : button(t.do, t.go, 'main') + button('test', 'Recite from memory')}</section>
  ${listening()}
  ${weak ? `<button class="row weak" data-do="fixold"><b>Fix ${weak === 1 ? 'one word' : weak + ' words'}</b><small>${st.key === 'due' ? 'Then recite the surah again.' : 'Each mark goes after you say it right on three later days.'}</small></button>` : ''}
  ${now.length ? `<section class="mine"><h2>Review today</h2>${now.slice(0, 5).map(x => row(l, x)).join('')}</section>` : ''}
  ${others.length ? `<section class="mine"><h2>My surahs</h2>${others.map(x => row(l, x)).join('')}</section>` : ''}
  <details class="card peek"><summary>See the page</summary>${pageOf(s, wholeOf(s), r?.marks || {})}
    ${!l.lesson && n > 1 ? `<label>Memorize from<select data-set="a">${Q[s-1].text.map((_, i) => `<option value="${i+1}" ${i+1 === l.plan.at?.ayah ? 'selected' : ''}>Ayah ${i+1}</option>`).join('')}</select></label>` : ''}
    ${n > 3 && R.anywhere(Q[s-1].text) ? button('mid', 'Test me from a random ayah') : ''}</details>`
}
const mySurahs = l => [...new Set([...l.portions.map(p => p.s), ...Object.keys(l.reviews || {}).map(Number), ...Object.keys(l.places || {}).map(Number).filter(s => l.places[s].lesson)])].sort((a, b) => b - a)
/** Surahs that need her today: due for review, sent back, or learned lately and not yet said on a later day. */
const dueNow = l => [...new Set([...l.portions.filter(p => p.baba && !p.baba.ok).map(p => p.s), ...owed(l.portions).map(p => p.s), ...R.due(l, Q)])]
function listening() {
  if (ear.state === 'ready') return ''
  if (ear.state === 'loading') return `<section class="ear" id="ear">${loadingBar()}</section>`
  return ear.state === 'failed' ? `<section class="ear"><p>The phone could not start listening. Lessons still work by tapping.</p>${button('ear', 'Try again')}</section>` : byTap() ? `<button class="row" data-do="hearme"><b>Let the phone listen</b><small>It checks each word as you recite.</small></button>` : ''
}
const byTap = () => { try { return localStorage.getItem('alif.hifz.tap') === '1' } catch { return false } }
const tapping = on => { try { on ? localStorage.setItem('alif.hifz.tap', '1') : localStorage.removeItem('alif.hifz.tap') } catch {} }
/** Asked once, before the first lesson. */
const setup = () => `<section class="welcome"><h1>Let the phone listen?</h1><p>It hears you recite and shows any word to fix. Your voice stays on this phone.</p><p>It downloads once, about 56 MB. Use Wi-Fi.</p>${button('yes', 'Yes, listen to me', 'main')}${button('no', 'Not now', 'link')}</section>`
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

// ---------------------------------------------------------------- review: any surah, from memory
const row = (l, s) => { const t = R.status(l, s, Q), at = l.places?.[s]?.at?.ayah; if (t.key === 'part') t.text = at > 1 ? `Next: ayah ${at}` : 'Still learning'; else if (!t.text && l.places?.[s]?.lesson) t.text = 'Started'; return `<button class="row ${t.key}" data-do="see" data-s="${s}"><b>${s}. ${html(name(s))}</b><span dir="rtl" lang="ar">${html(Q[s-1].ar)}</span><small>${t.text}</small></button>` }
function picker() {
  return `<header class="top">${button('home', 'Back', 'chip')}<b>Choose a surah</b>${mySurahs(me()).length > 1 ? button('surprise', 'Surprise me', 'chip') : '<span></span>'}</header>
  <input id="seek" type="search" placeholder="Name or number" aria-label="Find a surah" autocomplete="off" value="${html(seek)}"><div class="list" id="list">${rows()}</div>`
}
const flat = x => x.toLowerCase().normalize('NFD').replace(/[^a-z0-9\u0621-\u064a]/g, '')
function rows() {
  const l = me(), q = flat(seek), all = Q.map((_, i) => i+1).filter(s => !q || String(s) === q || flat(Q[s-1].en).includes(q) || flat(Q[s-1].ar).includes(q))
  const known = all.filter(s => R.status(l, s, Q).key), rest = all.filter(s => !known.includes(s)).sort((a, b) => b - a)
  return (known.length ? '<h3>Yours</h3>' + known.map(s => row(l, s)).join('') : '') + (rest.length ? (known.length ? '<h3>All surahs</h3>' : '') + rest.map(s => row(l, s)).join('') : '') || '<p class="sum">No surah by that name.</p>'
}
/** The words of a surah as a page. Marked words are circled, as a teacher would in her mushaf. */
function pageOf(s, units, marks, act = '') {
  return `<section class="page" dir="rtl" lang="ar"><p class="ink small">${units.map(([a, f, t]) => { const lost = marks[a + '.0']
    return `<span class="${lost ? 'lost' : ''}">` + text(s, a).slice(f-1, t).map((w, i) => { const k = a + '.' + (f+i), m = marks[k]; return `<span class="w ${m ? 'circled ' + (m.ok ? 'healing' : m.kind || m) : ''}" ${m && act ? `data-do="${act}" data-k="${k}" role="button" tabindex="0"` : ''}><span>${html(w)}</span></span>` }).join(' ') + `</span> <span class="end ${lost ? 'circled' : ''}" ${lost && act ? `data-do="${act}" data-k="${a}.0" role="button" tabindex="0"` : ''}>\u06dd${ar(a)}</span>` }).join(' ')}</p></section>`
}
const wholeOf = s => R.ayahs(Q[s-1].text, 1, Q[s-1].text.length)
function beginTest(s, from) {
  const texts = Q[s-1].text, given = from > 1 ? 3 : 0, units = R.ayahs(texts, from, texts.length, given)
  play({id: 'review', s, units}, R.test(units, given))
}
function play(p, L) {
  V = {p, L, n: p.units.length, parts: L.queue.length, ...hands()}
  screen = 'lesson'; awake(); go(); kick()
}
/** One part of the test is over. Whatever was wrong is kept, then the next part goes on by itself. */
function heardPart(states) {
  const G = V.L.got, by = new Map(); V.words.forEach((w, i) => { if (!by.has(w.a)) by.set(w.a, []); by.get(w.a).push(i) })
  for (const [a, list] of by) {
    const firm = list.filter(i => ['wrong', 'missed'].includes(states[i]))
    if (firm.length && (firm.length > list.length * .6 && firm.length > 2 || list.every(i => states[i] && states[i] !== 'ok'))) { G[a + '.0'] = 'missed'; continue }     // the whole ayah was lost, not single words
    for (const i of list) { const x = states[i], k = a + '.' + V.words[i].w; if (V.hinted.has(i)) G[k] = 'hint'; else if (x && x !== 'ok') G[k] = x === 'haraka' ? 'again' : x }
  }
  V.marks = states; V.state = 'good'; V.open = new Set(V.words.map((_, i) => i)); const more = V.L.queue.length > 1; V.msg = more ? 'Go on.' : 'Finished.'; paint()
  later(more ? (V.tap ? 700 : 150) : 900, () => { answer(V.L, V.n, 'done'); go(more) })
}
function finishTest() {
  const l = me(), {p, L} = V, whole = p.units[0][0] === 1
  V.old = l.reviews?.[p.s] || null; close(); settle(); screen = 'result'; render(); scrollTo(0, 0)
}
/** Writes the result. Runs again when she says a word was right. */
function settle() {
  const l = me(), {p, L} = V, day = dayOf()
  l.reviews ||= {}; l.reviews[p.s] = R.record(V.old, p.s, p.units, L.got, p.units[0][0] === 1 && !L.given)
  if (!l.days.includes(day)) l.days = [...l.days, day].slice(-400)
  save()
}
const KIND = {wrong: 'A different word', missed: 'Left out', hint: 'You used a hint', again: 'I wasn’t sure I heard this'}
function result() {
  const {p, L} = V, g = R.grade(p.units, L.got), doubt = Object.values(L.got).filter(x => x === 'again').length, r = R.of(me(), p.s), k = V.look, m = k && L.got[k]
  const [a, w] = k ? k.split('.').map(Number) : []
  return `<header class="top">${button('leave', 'Close', 'chip')}<b>${html(name(p.s))}</b><span></span></header>
  <section class="score ${g.result}"><h1>${{pass: 'Passed', almost: 'Almost', more: 'Not yet'}[g.result]}</h1><p>${g.result === 'pass' ? (g.n === 1 ? 'Not one mistake.' : `All ${g.n} ayahs, not one mistake.`) : `${g.clean} of ${g.n} ayahs without a mistake`}</p>
    <div class="beads" aria-hidden="true">${p.units.map(u => `<i class="${g.bad.includes(u[0]) ? 'no' : ''}"></i>`).join('')}</div></section>
  <p class="sum">${g.slips || doubt ? 'Tap a marked word to see what happened.' : ''} ${r.due ? 'It comes back ' + (R.plus(dayOf(), 1) === r.due ? 'tomorrow.' : 'in ' + Math.round((new Date(r.due) - new Date(dayOf()))/864e5) + ' days.') : ''}</p>
  ${pageOf(p.s, p.units, L.got, 'word')}
  <footer class="foot">${m ? `<div class="tell"><b dir="rtl" lang="ar">${w ? html(text(p.s, a)[w-1]) : '\u06dd' + ar(a)}</b><span>${w ? KIND[m] : 'This ayah was lost'}${V.old?.marks?.[k] ? ` · ${V.old.marks[k].n + 1} times now` : ''}</span></div>` : ''}<div class="dock">${m ? button('sayah', V.sounding ? 'Stop' : 'Hear the ayah', 'side') + button('wasright', 'I said it right', 'main') : g.slips ? button('fixnew', g.bad.length === 1 ? 'Fix this ayah' : `Fix these ${g.bad.length} ayahs`, 'main') + button('leave', 'Later', 'link') : button('leave', 'Done', 'main')}</div></footer>`
}
/** Practises the weak ayahs of one surah. */
function fix(s, list) {
  const units = wholeOf(s); play({id: 'review', s, units}, R.spots(list.map(a => a-1)))
}

// ---------------------------------------------------------------- a lesson
/** Only new lessons are kept half done. Saying an old one again is short, and never disturbs the lesson that is open. */
function begin(p, kind, L = start(p.id, me().plan.times || 3, kind), chain = false) {
  if (kind === 'new' && me().lesson?.L !== L) { me().lesson = {p, L}; save() }
  V = {p, L, n: p.units.length, chain, ...hands()}
  screen = 'lesson'; awake(); go(); kick()
}
/** Whether this lesson listens or goes by tapping. */
function hands() {
  if (byTap()) return {tap: true, byHand: true}
  if (ear.state === 'off') ear.load()
  return {tap: ear.state !== 'ready', tapWaiting: ear.state === 'loading'}
}
const remembered = () => { try { return localStorage.getItem('alif.hifz.ear') === '1' } catch { return false } }
/** The first time, ask about listening. Afterwards just start. */
let after = null
function ready(f) { if (ear.state === 'off' && !remembered() && !byTap()) { after = f; screen = 'setup'; render(); scrollTo(0, 0) } else f() }
/** One tap starts a lesson. The microphone and the Sheikh’s voice are both opened inside that tap, as an iPhone asks. */
async function kick() {
  const mine = V, key = V.key; reciter.wake()
  if (!V.tap && !mic.open) {
    V.state = 'opening'; paint()
    const e = await mic.start().then(() => null, e => e)
    if (V !== mine || V.key !== key || screen !== 'lesson') return
    V.state = 'idle'; if (e) return noMic(e)
  }
  onward()
}
/** What happens at the start of a step without a tap: a new ayah is heard first, then the phone listens. */
function onward() {
  const s = V.step
  if (s.mode === 'look' && s.why === 'new' && !s.have && V.L.listened !== V.key) { V.first = true; return hear() }
  if (!V.tap && mic.open) listen(); else paint()
}
function go(auto = false) {
  const s = V.step = step(V.L, V.n)
  if (!s) return V.L.kind === 'test' ? finishTest() : finish()
  if (!V.tapWaiting && ear.state === 'ready' && !V.byHand) V.tap = false
  V.words = []
  for (let u = s.from; u <= s.to; u++) { const [a, f, t] = V.p.units[u]; for (let w = f; w <= t; w++) V.words.push({a, w, u, t: text(V.p.s, a)[w-1], last: w === text(V.p.s, a).length}) }
  const weak = V.L.kind === 'spots' && R.of(me(), V.p.s)?.marks
  V.soft = new Set(weak ? V.words.map((w, i) => weak[w.a + '.' + w.w] ? i : -1) : [])
  V.open = new Set(); V.hinted = new Set(); V.marks = []; V.hints = 0; V.msg = ''; V.state = 'idle'; V.nudge = false
  V.key = s.mode + s.from + '-' + s.to + s.why
  render(); scrollTo(0, 0)
  if (auto) onward()
}
function lesson() {
  const s = V.step, one = s.from === s.to, a = V.p.units[s.from][0], b = V.p.units[s.to][0], where = a === b ? 'Ayah ' + a : 'Ayahs ' + a + ' to ' + b
  const ask = s.mode === 'look' ? s.why === 'fix' ? 'Look and read it again' : 'Listen, then read it' : s.why === 'join' || s.why === 'link' ? 'Now together, from memory' : 'From memory'
  const small = s.why === 'test' ? (V.parts > 1 ? `Part ${V.parts - V.L.queue.length + 1} of ${V.parts}` : where) : where + (s.need > 1 ? ` · ${s.have + 1} of ${s.need}` : '')
  const pre = V.L.given && s.from === 0 ? text(V.p.s, V.p.units[0][0]).slice(0, V.L.given).join(' ') : ''
  const bism = V.p.units[s.from][0] === 1 && V.p.units[s.from][1] === 1 && ![1, 9].includes(V.p.s)
  const done = V.L.kind === 'new' ? far(V.L, V.n) : V.L.queue ? 1 - V.L.queue.length / (V.parts || V.L.queue.length) : 0
  return `<header class="top">${button('leave', 'Close', 'chip')}<b>${html(name(V.p.s))}</b><span></span></header>
  ${done || V.L.kind === 'new' ? `<div class="bar" aria-hidden="true"><i style="width:${Math.round(done*100)}%"></i></div>` : ''}<div class="ask"><h1>${ask}</h1><p class="sum">${small}</p></div>
  <section class="page ${s.mode} n${V.words.length > 60 ? 4 : V.words.length > 28 ? 3 : V.words.length > 12 ? 2 : 1}" dir="rtl" lang="ar">${bism ? `<p class="bism">${html(Q[0].text[0])}</p>` : ''}
  <p class="ink">${pre ? `<span class="given">${html(pre)}</span> ` : ''}${V.words.map((w, i) => `<span class="w" data-w="${i}" data-a="${w.a}"><span>${html(w.t)}</span></span>${w.last ? `<span class="end">\u06dd${ar(w.a)}</span>` : i === V.words.length - 1 || V.words[i+1].u !== w.u ? '<span class="cutmark" aria-hidden="true">·</span>' : ''}`).join(' ')}</p></section>
  <footer class="foot"><p class="msg" id="msg" role="status"></p><div class="dock" id="dock"></div></footer>`
}
/** Shows the words as they stand, without redrawing the page. */
function paint() {
  const s = V.step, cover = s.mode === 'recall' && !['verdict', 'mark'].includes(V.state)
  app.querySelectorAll('.w').forEach(el => {
    const i = +el.dataset.w, m = V.marks[i]
    el.className = 'w' + (cover && !V.open.has(i) ? ' cover' : '') + (m && m !== 'ok' ? ' ' + m : '') + (V.soft.has(i) && s.mode === 'look' ? ' again' : '') + (s.mode === 'look' && V.state === 'listening' && V.open.has(i) ? ' said' : '') + (V.state === 'playing' && V.playing === +el.dataset.a ? ' playing' : '')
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
const ICON = {
  mic: '<path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  hear: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  hint: '<path d="M9 17.5h6M10 21h4M12 3a6.5 6.5 0 0 0-3.8 11.8c.5.4.8 1 .8 1.7h6c0-.7.3-1.3.8-1.7A6.5 6.5 0 0 0 12 3Z"/>',
  look: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  cover: '<path d="M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6 7.8A15.600 15.600 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 3.500-.7"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2"/>', yes: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', again: '<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500L4.500 8.700M4.500 4.500v4.200h4.200"/>', skip: '<path d="M6 6l7 6-7 6V6ZM17 6v12"/>'
}
const key = (act, icon, t, cls = '') => `<button data-do="${act}" class="${cls}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg><span>${t}</span></button>`
/** Always three places: help on the left, the one thing to do in the middle, a hint on the right. */
function dock() {
  const s = V.step, look = s.mode === 'look', st = V.state, test = s.why === 'test', none = '<span></span>'
  const mid = (act, icon, t, cls = '') => key(act, icon, t, 'mid ' + cls), row = (a, b, c) => (a || none) + b + (c || none)
  const cover = look && s.why === 'new' ? key('ready', 'cover', 'Cover it') : ''
  if (st === 'opening' || st === 'thinking') return row('', `<button class="mid wait" disabled><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.mic}</svg><span>${st === 'opening' ? 'One moment' : 'Checking'}</span></button>`)
  if (st === 'good') return row('', '<span class="mid-room"></span>')
  if (st === 'playing') return row('', mid('hear', 'stop', 'Stop'))
  if (st === 'listening') return row(look ? key('hear', 'hear', 'Hear it') : test || V.L.queue ? '' : key('look', 'look', 'Look'), `<button data-do="stop" class="mid live" id="live"><i></i><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.mic}</svg><span>Listening</span></button>`, look ? cover : key('hint', 'hint', 'Hint', V.nudge ? 'nudge' : ''))
  if (st === 'verdict') return test ? row('', mid('next', 'again', 'Try again'), V.nothing ? '' : key('count', 'skip', 'Skip this part')) : row(key('hear', 'hear', 'Hear it'), mid('next', 'again', V.result === 'slipped' ? 'Look, then again' : 'Try again'), V.nothing ? '' : key('right', 'yes', 'I said it right'))
  if (st === 'mark') { const missed = V.marks.some(m => m === 'missed'); return row('', mid('marked', missed && !test ? 'again' : 'yes', missed ? test ? 'Go on' : 'Look, then again' : 'All correct')) }
  if (look) return row(key('hear', 'hear', 'Hear it'), V.tap ? mid('read', 'yes', 'I read it') : mid('listen', 'mic', 'Read it'), cover)
  return row(test || V.L.queue ? '' : key('look', 'look', 'Look'), V.tap ? mid('check', 'look', 'Show it') : mid('listen', 'mic', 'Recite'), V.tap ? key('hint', 'hint', 'Hint') : '')
}
function noMic(e) {
  V.state = 'idle'; V.tap = V.byHand = true; render()
  V.msg = e.name === 'NotAllowedError' ? 'The microphone is off for this app. Allow it in Settings, or keep going by tapping.' : 'No microphone was found. Keep going by tapping.'; paint()
}
async function listen() {
  if (V.tap) return
  const mine = V; V.state = 'opening'; if (!mic.open) paint()
  try { await mic.start() } catch (e) { if (V === mine && screen === 'lesson') noMic(e); return }
  if (V !== mine || screen !== 'lesson') return
  V.state = 'listening'; V.open = new Set(); V.hinted = new Set(); V.marks = []; V.hints = 0; V.msg = ''; V.nudge = false
  ear.begin(V.words.map(w => [V.p.s, w.a, w.w]), me().plan.vowels, heard, {more: V.step.why === 'test' && V.L.queue.length > 1, carry: V.step.why === 'test' && V.L.queue.length < V.parts})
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
  if (s.why === 'test') {
    if (bad.length < m.words.length * .85 || m.words.length < 4) return heardPart(m.words)
    V.marks = []; V.result = 'unsure'; V.count = m.words; V.state = 'verdict'; V.msg = 'That didn’t sound like this part.'; return paint()
  }
  if (s.mode === 'look') {
    if (bad.length > m.words.length * .4) { V.state = 'idle'; V.marks = []; V.msg = 'I didn’t catch that reading. Read it once more.'; return paint() }
    V.state = 'good'; V.msg = bad.length ? 'Good. Take care with the marked word.' : 'Good.'; V.marks = m.words.map(x => x === 'ok' ? x : 'again'); paint()
    return later(bad.length ? 1900 : 650, () => { take('read'); go(true) })
  }
  if (!bad.length) return good()
  V.result = firm.length ? 'slipped' : 'unsure'; V.state = 'verdict'
  // More than half of it unlike the ayah: she said something else. Marking single words would only confuse.
  const lost = bad.length >= m.words.length * .5 && m.words.length > 2
  V.badUnits = [...new Set(V.words.map(w => w.u))].filter(u => { const mine = V.words.map((w, i) => w.u === u ? m.words[i] : 0).filter(Boolean); return lost ? mine.filter(x => x !== 'ok').length >= mine.length * .5 : mine.some(x => x === 'wrong' || x === 'missed') })
  if (lost) { V.result = 'slipped'; V.marks = [] }
  V.msg = lost ? 'That didn’t sound like this ayah.' : firm.length ? (firm.length === 1 ? 'One word to fix.' : firm.length + ' words to fix.') : bad.some(i => m.words[i] === 'haraka') ? 'Check the haraka on the marked word, then say it again.' : 'I didn’t hear the marked word clearly. Say it once more.'
  paint()
}
function good() {
  V.state = 'good'; V.open = new Set(V.words.map((_, i) => i)); V.marks = []
  V.msg = V.hints ? 'Correct, with a hint. Now once without it.' : V.step.why === 'join' ? 'Joined.' : 'Correct.'
  if (!V.hints) chime()
  paint(); later(V.hints ? 1500 : 1100, () => { take(V.hints ? 'helped' : 'clean'); go(true) })
}
let waiting
const later = (ms, f) => { const mine = V; clearTimeout(waiting); waiting = setTimeout(() => { if (V === mine && screen === 'lesson') f() }, ms) }
/** Moves the lesson on and keeps it, so closing the app never loses her place. */
function take(how) {
  const s = V.step, slips = how === 'slipped' ? V.words.filter((_, i) => ['wrong', 'missed'].includes(V.marks[i])) : []
  slips.forEach(w => { const k = w.a + '.' + w.w; V.L.slips[k] = (V.L.slips[k] || 0) + 1 })
  V.before = V.key; answer(V.L, V.n, how, how === 'slipped' && !V.tap ? V.badUnits : slips.map(w => w.u)); save()
}

async function hear() {
  if (V.state === 'playing') { V.first = false; reciter.stop(); return }
  ear.drop(); const back = V.state === 'verdict' ? 'verdict' : 'idle', first = V.first || V.state === 'listening'; V.first = false
  const list = [...new Set(V.words.map(w => w.a))].map(a => [V.p.s, a, number(V.p.s, a)]), mine = V, key = V.key
  V.state = 'playing'; V.msg = ''; paint()
  let ok = false
  try { ok = await reciter.play(list, a => { V.playing = a; if (screen === 'lesson') paint() }) }
  catch { if (V === mine && screen === 'lesson' && !V.told) { V.told = true; toast('The Sheikh’s voice needs the internet.') } ok = null }
  if (V !== mine || V.key !== key || screen !== 'lesson') return
  V.playing = 0; V.state = back; V.L.listened = key; paint()
  if (first && ok !== false && !V.tap && mic.open) listen()
}
const number = (s, a) => first[s-1] + a
function finish() {
  const l = me(), {p, L} = V, day = dayOf(), was = Object.keys(L.slips).length
  if (L.kind === 'spots') { save(); close(); screen = 'done'; V = {p, L, was}; return render() }
  if (L.kind === 'new') { l.portions.push({id: p.id, s: p.s, units: p.units, made: day, tries: L.tries, slips: L.slips, disputed: L.disputed || {}, checks: [], baba: null}); if (l.plan.s === p.s) l.plan.at = p.next || gap(l.portions, p.s, Q[p.s-1].text) }
  else {
    const q = l.portions.find(x => x.id === p.id)
    if (q) { q.checks.push({day, clean: true, slips: Object.keys(L.slips)}); q.checks = q.checks.slice(-60); if (q.baba && !q.baba.ok) q.baba = null
      for (const k in L.disputed || {}) q.disputed[k] = (q.disputed[k] || 0) + 1
      for (const k in L.slips) q.slips[k] = (q.slips[k] || 0) + L.slips[k] }
  }
  if (!l.days.includes(day)) l.days = [...l.days, day].slice(-400)
  if (l.lesson?.L === L) l.lesson = null
  if (L.kind === 'new' && !l.plan.at) advance(l, null)
  save()
  const n = V.chain && l.plan.s === p.s && !l.lesson && fresh(l)
  if (n) { toast(was ? 'Repaired. Now the new part.' : 'Still by heart. Now the new part.'); return begin({id: newId(), ...n}, 'new') }
  close(); screen = 'done'; V = {p, L, was}; render()
}
const newId = () => Math.random().toString(36).slice(2, 10)
function done() {
  const isNew = V.L.kind === 'new', spots = V.L.kind === 'spots', l = me(), t = today(), whole = isNew && l.plan.s !== V.p.s
  return `<section class="done"><p class="mark" dir="rtl">مَا شَاءَ ٱللَّه</p><h1>${spots ? 'Fixed for today' : whole ? 'You finished ' + html(name(V.p.s)) : isNew ? 'You know it by heart' : 'Still by heart'}</h1>
  <p>${html(spots || whole ? spots ? name(V.p.s) : 'Next is ' + name(l.plan.s) : label(V.p))}</p>${isNew ? '<p class="quietly">Recite it to Baba, and in your prayers today.</p>' : ''}
  ${spots || whole ? button('retest', 'Recite the whole surah', 'main') : t.do ? button(t.do, 'Keep going', 'main') : button('test', 'Recite the whole surah', 'main')}${button('home', 'Done for now', 'link')}</section>`
}
function close() { clearTimeout(waiting); ear.drop(); mic.close(); reciter.stop(); lock?.release?.().catch(() => {}); lock = null }
let lock = null
async function awake() { try { lock = await navigator.wakeLock?.request('screen') } catch {} }

// ---------------------------------------------------------------- Baba
function parent() {
  const l = me(), p = l.plan, wait = l.portions.filter(x => !x.baba), row = x => {
    const word = k => { const [a, w] = k.split('.').map(Number); return text(x.s, a)[w-1] }
    const slips = Object.entries(x.slips).sort((a, b) => b[1] - a[1]).slice(0, 6), said = Object.keys(x.disputed || {})
    return `<article><h4>${html(label(x))}</h4><p>${x.made === dayOf() ? 'Memorized today' : 'Memorized ' + when(x.made)} · ${x.tries} ${x.tries === 1 ? 'recitation' : 'recitations'}${x.checks.length ? ' · said again ' + when(x.checks.at(-1).day) : ''}</p>
      ${slips.length ? `<p>Slipped on <span class="ws" dir="rtl" lang="ar">${slips.map(([k]) => html(word(k))).join('، ')}</span></p>` : ''}${said.length ? `<p class="care">The phone questioned these. ${html(l.name)} said they were right: <span class="ws" dir="rtl" lang="ar">${said.map(k => html(word(k))).join('، ')}</span></p>` : ''}
      <details><summary>Show the ayahs</summary><p class="read" dir="rtl" lang="ar">${x.units.map(u => html(text(x.s, u[0]).slice(u[1]-1, u[2]).join(' ')) + (u[2] === text(x.s, u[0]).length ? ' \u06dd' + ar(u[0]) : '')).join(' ')}</p></details>
      <div class="two">${x.baba?.ok ? `<span class="ok">You heard it ${when(x.baba.day)}</span>` : button('heard', 'I heard it. Correct', 'main', `data-id="${x.id}"`)}${x.baba && !x.baba.ok ? '<span class="ok">Sent back</span>' : button('back', 'Send back', '', `data-id="${x.id}"`)}</div></article>` }
  const heardOnes = l.portions.filter(x => x.baba)
  return `<header class="top"><a class="chip" href="index.html?family">‹ Baba</a><b>${html(l.name)}</b>${button('home', 'Open app', 'chip')}</header>
  <section class="card"><h3>${wait.length ? 'Lessons to hear' : 'Lessons'}</h3>${wait.length ? `<p>The phone helps with practice. You decide if it is right.</p>${wait.slice(-8).reverse().map(row).join('')}` : '<p>Nothing is waiting for you.</p>'}</section>
  ${Object.keys(l.reviews || {}).length ? `<section class="card"><h3>Reviews</h3>${Object.values(l.reviews).filter(r => r.tries.length).sort((a, b) => a.tries.at(-1).day < b.tries.at(-1).day ? 1 : -1).slice(0, 8).map(r => { const x = r.tries.at(-1), w = Object.entries(r.marks).sort((a, b) => b[1].n - a[1].n).slice(0, 8)
    return `<article><h4>${html(name(r.s))}</h4><p>${{pass: 'Passed', almost: 'Almost', more: 'Not yet'}[x.result]} ${when(x.day)} · ${x.clean} of ${x.n} ayahs without a mistake${x.whole ? '' : ' · from the middle'}</p>${w.length ? `<p>Listen for <span class="ws" dir="rtl" lang="ar">${w.map(([k]) => { const [a, i] = k.split('.').map(Number); return i ? html(text(r.s, a)[i-1]) : '\u06dd' + ar(a) }).join('، ')}</span></p>` : ''}</article>` }).join('')}</section>` : ''}
  <section class="card"><details><summary>Lesson settings</summary>
    <label>Next surah<select data-set="s">${p.s ? '' : '<option selected>Choose</option>'}${options(p.s)}</select></label>
    <label>Next ayah<select data-set="a">${p.s && p.at ? Q[p.s-1].text.map((_, i) => `<option ${i+1 === p.at.ayah ? 'selected' : ''}>${i+1}</option>`).join('') : ''}</select></label>
    <label>Ayahs in a lesson<select data-set="ayahs">${[1,2,3,4,5,6,7].map(n => `<option ${n === p.ayahs ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>Readings before covering<select data-set="times">${[1,2,3,5,7,10].map(n => `<option ${n === (p.times || 3) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label>After this surah<select data-set="back"><option value="1" ${p.back ? 'selected' : ''}>Go toward Al-Baqarah</option><option value="0" ${p.back ? '' : 'selected'}>Go toward An-Nas</option></select></label>
    <label>Question a wrong haraka<select data-set="vowels"><option value="1" ${p.vowels ? 'selected' : ''}>Yes</option><option value="0" ${p.vowels ? '' : 'selected'}>No</option></select></label></details></section>
  ${heardOnes.length ? `<section class="card"><details><summary>Lessons you have marked (${heardOnes.length})</summary>${heardOnes.slice().reverse().map(row).join('')}</details></section>` : ''}
  <section class="card"><details><summary>Safety copy</summary><p>${share.h ? 'The cloud keeps this progress. A saved copy is a second safety.' : 'It lives on this phone only. Save a copy after a few lessons.'}</p><div class="two">${button('backup', 'Save a copy')}${button('pick', 'Restore a copy')}</div><input type="file" id="file" accept=".json,application/json" hidden></details></section>
  <p class="credit">Text: Tanzil Project. Voice: Sheikh Mahmoud Khalil al-Husary. Listening: Tilawa v6, Hafs. It is made for adult voices, so expect some misses with a child.</p>`
}
const when = d => { const n = Math.round((new Date(dayOf()) - new Date(d)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago' }

// ---------------------------------------------------------------- taps
const find = b => me().portions.find(p => p.id === b.dataset.id)
/** Puts a surah in front, whatever she was doing before. */
function choose(s) { front(me(), s, Q[s-1].text); save(); screen = 'home'; render(); scrollTo(0, 0) }
const acts = {
  home() { screen = 'home'; V = null; render(); scrollTo(0, 0) }, ear() { ear.load(); render() },
  yes() { ear.load(); const f = after; after = null; f?.() }, no() { tapping(true); const f = after; after = null; f?.() },
  hearme() { tapping(false); ear.load(); render() },
  new() { const n = fresh(me()); if (n) ready(() => begin({id: newId(), ...n}, 'new')) },
  resume() { ready(() => begin(me().lesson.p, me().lesson.L.kind, me().lesson.L)) },
  check() { const p = today().p; if (p) ready(() => begin({id: p.id, s: p.s, units: p.units}, 'check', undefined, true)) },
  leave() { close(); screen = 'home'; V = null; render(); scrollTo(0, 0) },
  listen, hear, stop,
  /** She wants to see it again: back to looking, without counting a mistake. */
  look() { ear.drop(); V.badUnits = [V.step.to]; V.marks = []; take('slipped'); go(true) },
  read() { take('read'); go(true) }, ready() { ear.drop(); take('ready'); go(true) },
  pickup() { seek = ''; screen = 'pick'; render(); scrollTo(0, 0) },
  surprise() { choose(R.surprise(me(), Q, me().plan.s)) }, see(b) { choose(+b.dataset.s) },
  test() { ready(() => beginTest(me().plan.s, 1)) }, mid() { ready(() => beginTest(me().plan.s, R.anywhere(Q[me().plan.s-1].text))) }, retest() { beginTest(V.p.s, 1) },
  count() { heardPart(V.count) },
  word(b) { reciter.stop(); V.look = V.look === b.dataset.k ? '' : b.dataset.k; render() },
  wasright() { delete V.L.got[V.look]; V.look = ''; settle(); render() },
  async sayah() {
    if (V.sounding) { reciter.stop(); return }
    const a = +V.look.split('.')[0], mine = V; V.sounding = true; render()
    try { await reciter.play([[V.p.s, a, number(V.p.s, a)]]) } catch { toast('The Sheikh’s voice needs the internet.') }
    if (V === mine) { V.sounding = false; if (screen === 'result') render() }
  },
  fixnew() { fix(V.p.s, R.grade(V.p.units, V.L.got).bad) },
  fixold() { const s = me().plan.s; ready(() => fix(s, [...new Set(Object.keys(R.of(me(), s).marks).map(k => +k.split('.')[0]))].sort((a, b) => a-b))) },
  hint() { const i = V.words.findIndex((_, i) => !V.open.has(i)); if (i >= 0) { V.open.add(i); V.hinted.add(i); V.hints++; V.nudge = false; paint() } },
  next() { take(V.result); go(true) },
  right() { V.L.disputed ||= {}; V.words.forEach((w, i) => { if (V.marks[i] && V.marks[i] !== 'ok') { const k = w.a + '.' + w.w; V.L.disputed[k] = (V.L.disputed[k] || 0) + 1 } }); good() },
  marked() { if (V.step.why === 'test') return heardPart(V.words.map((_, i) => V.marks[i] || 'ok')); if (V.marks.some(m => m === 'missed')) { V.result = 'slipped'; acts.next() } else good() },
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
app.addEventListener('input', e => { if (e.target.id === 'seek') { seek = e.target.value; document.getElementById('list').innerHTML = Account.voice(rows()) } })
app.addEventListener('submit', e => {
  e.preventDefault(); const d = new FormData(e.target)
  kid = {id: kid.id, name: Account.tidy(d.get('who')) || 'Me'}; history.replaceState(null, '', 'memorize.html?kid=' + kid.id)
  add(kid.id, kid.name).seated = false; save(); screen = 'home'; render()
})
app.addEventListener('change', async e => {
  if (e.target.id === 'file') { const f = e.target.files[0]; if (!f) return; const why = restore(await f.text()); toast(why || 'Restored.'); if (!why) { seat(kid); save(); render() } return }
  const k = e.target.dataset.set, v = e.target.value
  if (!k) return
  const p = me().plan
  if (k === 's') { if (+v) front(me(), +v, Q[+v-1].text) }
  else if (k === 'a') { me().lesson = null; p.at = {ayah: +v, word: 1} }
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
  const shutOut = () => ['pause', 'gone'].includes(Account.stand()) || Account.get()?.wait
  if (shutOut()) return location.replace('index.html')
  addEventListener('alif-stand', () => shutOut() && location.replace('index.html')); Account.admit().catch(() => {})
  const q = new URLSearchParams(location.search), want = q.get('kid') || Account.chosen()?.id, member = Account.kids().find(k => k.id === want && k.does !== 'read')
  const old = !Account.get() && db().learners.find(l => l.id === want)
  const guest = !Account.get() && q.has('try') && {id: Math.random().toString(36).slice(2, 10), name: '', guest: true}      // trying it without a family code
  if (!member && !old && !guest) return location.replace('index.html' + location.hash)
  kid = member || old || guest; if (!guest) seat(kid, !!member)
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
  if (member && !me()) { add(kid.id, kid.name); keep() }
  Account.carry()
  if (q.has('parent') && Account.unlocked()) screen = 'baba'
  render()
  if (remembered()) ear.load()
})()
