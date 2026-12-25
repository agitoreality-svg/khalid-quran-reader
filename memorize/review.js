// Murajaa: what she knows, where she slips, and when to hear it again. No screen in here.
import {dayOf} from './lesson.js'
const WAIT = [1, 3, 7, 14, 30, 60], HEALED = 3, SECTION = 70
export const plus = (day, n) => { const [y, m, d] = day.split('-').map(Number); return dayOf(new Date(y, m-1, d+n).getTime()) }
const blank = s => ({s, level: 0, due: '', marks: {}, tries: []})
export const of = (l, s) => l.reviews?.[s] || null
/** One unit for each ayah. `from` may start inside an ayah, when its first words are given to her. */
export const ayahs = (texts, from, to, given = 0) => Array.from({length: to-from+1}, (_, i) => { const a = from+i; return [a, i ? 1 : given+1, texts[a-1].split(' ').length] })
/** A long surah is heard in parts, one after another, cut between ayahs. */
export function sections(units) {
  const out = []; let from = 0, n = 0
  units.forEach((u, i) => { const w = u[2]-u[1]+1; if (n && n + w > SECTION) { out.push([from, i-1]); from = i; n = 0 } n += w })
  out.push([from, units.length-1]); return out
}
export const test = (units, given) => ({kind: 'test', given, queue: sections(units).map(([from, to]) => ({mode: 'recall', from, to, why: 'test'})), got: {}, slips: {}, tries: 0, began: Date.now()})
/** Each weak ayah: look, from memory, then joined to the ayah before it. */
export const spots = list => ({kind: 'spots', queue: list.flatMap(u => [{mode: 'look', from: u, to: u, why: 'fix'}, {mode: 'recall', from: u, to: u, why: 'spot'}, ...(u ? [{mode: 'recall', from: u-1, to: u, why: 'link'}] : [])]), slips: {}, tries: 0, began: Date.now()})
/** `got`: 'ayah.word' -> wrong | missed | hint | again. Word 0 means the whole ayah was lost. `again` is only a doubt. */
export function grade(units, got) {
  const firm = Object.entries(got).filter(([, k]) => k !== 'again'), bad = new Set(firm.map(([k]) => +k.split('.')[0])), n = units.length
  return {n, clean: n - bad.size, slips: firm.length, bad: [...bad].sort((a, b) => a-b), result: !firm.length ? 'pass' : firm.length <= 2 && bad.size <= Math.max(1, n*.2) ? 'almost' : 'more'}
}
/** Writes a test into her record and returns the new copy. The old one is left as it was, so a correction can be applied afresh. */
export function record(old, s, units, got, whole, day = dayOf()) {
  const r = structuredClone(old || blank(s)), g = grade(units, got), from = units[0][0], to = units.at(-1)[0]
  for (const [k, kind] of Object.entries(got)) if (kind !== 'again') { const m = r.marks[k]; r.marks[k] = {n: (m?.n || 0) + 1, last: day, ok: 0, kind} }
  for (const [k, m] of Object.entries(r.marks)) {
    const a = +k.split('.')[0]
    if (a < from || a > to || got[k] && got[k] !== 'again' || m.last >= day) continue
    m.last = day; if (++m.ok >= HEALED) delete r.marks[k]                 // right on three later days: healed
  }
  if (g.result === 'pass') { if (whole) { const early = r.due && r.due > day && r.tries.some(t => t.day === day && t.result === 'pass' && t.whole); if (!early) r.level = Math.min(WAIT.length, r.level + 1); r.due = plus(day, WAIT[r.level-1]) } }
  else { r.level = g.result === 'almost' ? Math.max(0, r.level-1) : 0; r.due = plus(day, 1) }
  r.tries = [...r.tries, {day, from, to, whole, clean: g.clean, n: g.n, slips: g.slips, result: g.result}].slice(-40)
  return r
}
/** Surahs she has learned from beginning to end in the lessons. */
export function finished(l, Q) {
  const has = {}
  for (const p of l.portions) for (const [a, f, t] of p.units) (has[p.s] ||= new Set()).add(a+'.'+t)
  return Object.keys(has).map(Number).filter(s => Q[s-1].text.every((x, i) => has[s].has((i+1)+'.'+x.split(' ').length)))
}
export function status(l, s, Q, day = dayOf()) {
  const r = of(l, s), weak = r ? Object.keys(r.marks).length : 0
  if (!r) return finished(l, Q).includes(s) ? {key: 'due', text: 'Learned. Not tested yet'} : l.portions.some(p => p.s === s) ? {key: 'part', text: 'Still learning'} : {key: '', text: ''}
  const last = r.tries.at(-1), wait = Math.round((new Date(r.due) - new Date(day))/864e5)
  if (r.due && r.due <= day) return {key: 'due', weak, text: 'Due today' + (weak ? ` · ${weak} to strengthen` : '')}
  return {key: last?.result === 'pass' ? 'pass' : 'weak', weak, text: (r.due ? wait === 1 ? 'Again tomorrow' : `Again in ${wait} days` : 'Started from the middle') + (weak ? ` · ${weak} to strengthen` : '')}
}
export const due = (l, Q, day = dayOf()) => [...new Set([...Object.keys(l.reviews || {}).map(Number), ...finished(l, Q)])].filter(s => status(l, s, Q, day).key === 'due')
  .sort((a, b) => (of(l, a)?.due || '0') < (of(l, b)?.due || '0') ? -1 : 1)
/** A surah she has met before, the ones that need it most coming up more often. With none yet, one of the last ten. */
export function surprise(l, Q, not, day = dayOf()) {
  let pool = [...new Set([...Object.keys(l.reviews || {}).map(Number), ...finished(l, Q)])]
  if (!pool.length) pool = [105, 106, 107, 108, 109, 110, 111, 112, 113, 114]
  if (pool.length > 1) pool = pool.filter(s => s !== not)
  const bag = pool.flatMap(s => { const t = status(l, s, Q, day); return Array(1 + (t.key === 'due' ? 3 : 0) + Math.min(3, t.weak || 0)).fill(s) })
  return bag[Math.floor(Math.random()*bag.length)]
}
/** An ayah to start from, as an examiner would choose it: not the first, with something left to recite. */
export function anywhere(texts) {
  const fit = texts.map((t, i) => [i+1, t.split(' ').length]).filter(([a, n]) => a > 1 && a <= texts.length - Math.min(2, texts.length-2) && n > 3)
  return fit.length ? fit[Math.floor(Math.random()*fit.length)][0] : 0
}
