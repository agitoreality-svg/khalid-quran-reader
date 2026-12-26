// The method, with no screen and no microphone in it.
//   hear the ayah and read it -> from memory -> join it to the ones before -> next ayah. The last join is the whole lesson.
// A "step" is one recitation she is asked for. `answer` takes what happened and moves the lesson on.
const STOP = /[ۖۗۘۚ]/, LONG = 12, PART = 6, MOST = 8
export const words = t => t.split(' ')
/** An ayah, or its parts when it is long, cut where the mushaf allows a pause. Words count from 1. */
export function parts(text) {
  const w = words(text), out = []
  if (w.length <= LONG) return [[1, w.length]]
  let from = 1
  for (let i = 1; i <= w.length; i++) {
    const size = i - from + 1, left = w.length - i
    if (left && left < 3) continue
    if (i === w.length || size >= 4 && STOP.test(w[i-1]) || size >= 14 && left >= 5) { out.push([from, i]); from = i + 1 }
  }
  // very short neighbours are read in one breath
  for (let i = 1; i < out.length; i++) if (out[i][1] - out[i-1][0] + 1 <= PART + 2) { out[i-1][1] = out[i][1]; out.splice(i--, 1) }
  return out
}
/** The units of a new lesson, starting at `at` {ayah, word}. */
export function cut(surah, texts, at, ayahs) {
  const units = []
  let a = at.ayah, count = 0
  for (; a <= texts.length && count < ayahs; a++, count++) {
    const all = parts(texts[a-1])
    for (const [f, t] of all) {
      if (a === at.ayah && t < at.word) continue
      if (units.length >= MOST) return {units, next: {ayah: a, word: f}}
      units.push([a, f, t])
    }
  }
  return {units, next: a <= texts.length ? {ayah: a, word: 1} : null}
}
export const CLEAN = 1, REREAD = 2
export function start(portion, reads = 3, kind = 'new') {
  return {portion, reads, kind, unit: 0, phase: kind === 'new' ? 'look' : 'whole', have: 0, bad: 0, fix: null, tries: 0, slips: {}, began: Date.now()}
}
/** What to do now: {mode: 'look'|'recall', from, to, need, have, why} with from..to unit numbers. */
export function step(L, n) {
  if (L.queue) return L.queue[0] ? {...L.queue[0], need: 1, have: 0} : null            // a review: its steps are already laid out
  if (L.phase === 'done') return null
  if (L.fix) {
    const u = L.fix.units[0]
    return L.fix.look ? {mode: 'look', from: u, to: u, need: L.fix.look, have: 0, why: 'fix'} : {mode: 'recall', from: u, to: u, need: 1, have: 0, why: 'fix'}
  }
  if (L.phase === 'look') return {mode: 'look', from: L.unit, to: L.unit, need: L.reads, have: L.have, why: 'new'}
  if (L.phase === 'alone') return {mode: 'recall', from: L.unit, to: L.unit, need: n === 1 ? CLEAN + 1 : CLEAN, have: L.have, why: 'new'}
  if (L.phase === 'join') return {mode: 'recall', from: 0, to: L.unit, need: 1, have: 0, why: 'join'}
  return {mode: 'recall', from: 0, to: n - 1, need: 1, have: 0, why: L.kind === 'new' ? 'whole' : 'check'}
}
function onward(L, n) {
  L.have = 0; L.bad = 0
  if (L.phase === 'look') L.phase = 'alone'
  else if (L.phase === 'alone') L.phase = L.unit ? 'join' : n > 1 ? next(L) : 'done'
  else if (L.phase === 'join') L.phase = L.unit < n - 1 ? next(L) : 'done'
  else L.phase = 'done'
}
const next = L => { L.unit++; return 'look' }
/** `how`: clean | helped | slipped | unsure | ready (she says she is ready to cover it). `badUnits`: where she slipped. */
export function answer(L, n, how, badUnits = []) {
  const s = step(L, n)
  if (!s || how === 'unsure') return L                       // not heard clearly: ask again, nothing lost
  if (L.queue) {
    if (s.mode === 'recall') L.tries++
    if (s.mode === 'look' || s.why === 'test' || how === 'clean') L.queue.shift()
    else if (how === 'slipped') L.queue.unshift({mode: 'look', from: s.to, to: s.to, why: 'fix'})
    return L
  }
  if (s.mode === 'look') {
    if (L.fix) {
      L.fix.look = how === 'ready' ? 0 : L.fix.look - 1
      if (!L.fix.look && L.fix.solo) L.fix = null            // back to the recitation it interrupted
      return L
    }
    L.have++
    if (how === 'ready' || L.have >= s.need) onward(L, n)
    return L
  }
  L.tries++
  if (how === 'clean') {
    if (!L.fix) { if (++L.have >= s.need) onward(L, n); return L }
    L.fix.units.shift(); L.fix.bad = 0; L.fix.look = 1
    if (!L.fix.units.length) L.fix = null
    return L
  }
  L.have = 0
  if (how === 'helped') return L                             // a hint is not a mistake, but it is not from memory
  if (L.fix) { L.fix.look = ++L.fix.bad >= 2 ? REREAD : 1; return L }
  L.bad++
  const look = L.bad >= 3 ? REREAD : 1
  if (s.from === s.to) L.fix = {units: [s.from], look, bad: 0, solo: true}
  else L.fix = {units: badUnits.length ? [...new Set(badUnits)].sort((a, b) => a - b) : [s.to], look, bad: 0}
  return L
}
/** How much of a new lesson is behind her, from 0 to 1. */
export function far(L, n) {
  if (L.phase === 'done' || L.phase === 'whole') return 1
  const each = L.reads + 2, now = L.phase === 'look' ? L.have : L.phase === 'alone' ? L.reads : L.reads + 1
  return Math.min(1, (L.unit * each + now) / (n * each - 1))
}
// ---- the calendar
export const dayOf = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }
/** Lessons made before today that she has not yet recited on a later day, oldest first. These come before a new lesson. */
export const owed = (portions, today = dayOf()) => portions.filter(p => p.made < today && !p.checks.some(c => c.clean && c.day > p.made))
/** The first word of a surah that no lesson has covered yet, or null when all of it is learned. */
export function gap(portions, s, texts) {
  for (let a = 1; a <= texts.length; a++) {
    const n = words(texts[a-1]).length, has = new Set()
    for (const p of portions) if (p.s === s) for (const [x, f, t] of p.units) if (x === a) for (let w = f; w <= t; w++) has.add(w)
    for (let w = 1; w <= n; w++) if (!has.has(w)) return {ayah: a, word: w}
  }
  return null
}
/** Puts another surah in front. The one she leaves keeps its place and its open lesson. */
export function front(l, s, texts) {
  if (s === l.plan.s) return
  l.places ||= {}
  if (l.plan.s) l.places[l.plan.s] = {at: l.plan.at, lesson: l.lesson || null}
  const p = l.places[s]
  l.plan = {...l.plan, s, at: p ? p.at : gap(l.portions, s, texts)}; l.lesson = p?.lesson || null
}
