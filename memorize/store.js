// Everything about her memorizing, kept on this phone. The reading half of the app never touches it.
import {dayOf} from './lesson.js'
const KEY = 'alif.hifz.v1', SAFE = 'alif.hifz.safe'
const rec = x => x && typeof x === 'object' && !Array.isArray(x)
const good = d => rec(d) && d.v === 1 && Array.isArray(d.learners) && d.learners.every(l => rec(l) && typeof l.id === 'string' && typeof l.name === 'string' && rec(l.plan) && l.plan.s >= 0 && l.plan.s <= 114 && Array.isArray(l.portions)
  && l.portions.every(p => rec(p) && p.s >= 1 && p.s <= 114 && Array.isArray(p.units) && p.units.length && p.units.every(u => Array.isArray(u) && u.length === 3 && u.every(Number.isInteger)) && Array.isArray(p.checks) && typeof p.made === 'string'))
const blank = () => ({v: 1, learners: [], active: null})
const parse = t => { try { const d = JSON.parse(t); return good(d) ? d : null } catch { return null } }
let data, broken = ''
export function open() {
  let raw = null, safe = null
  try { raw = localStorage.getItem(KEY); safe = localStorage.getItem(SAFE) } catch {}
  data = parse(raw) || parse(safe) || blank()
  if (raw && !parse(raw)) broken = raw                          // never write over a record that cannot be read
  if (broken) try { localStorage.setItem(KEY + '.unread', broken) } catch {}
  return data
}
export const db = () => data
export const me = () => data.learners.find(l => l.id === data.active) || null
export function save() {
  try {
    const now = localStorage.getItem(KEY), day = dayOf()
    if (now && parse(now) && localStorage.getItem(SAFE + '.day') !== day) { localStorage.setItem(SAFE, now); localStorage.setItem(SAFE + '.day', day) }
    localStorage.setItem(KEY, JSON.stringify(data)); return true
  } catch { return false }
}
/** Puts one child in front. A record made before accounts is joined to the child of the same name. */
export function seat(kid, joined = true) {
  let l = data.learners.find(x => x.id === kid.id)
  if (!l && (l = data.learners.find(x => !x.seated && x.name.trim().toLowerCase() === kid.name.toLowerCase()))) l.id = kid.id
  if (l) { l.name = kid.name; l.seated = joined }
  data.active = kid.id; return l
}
export const usable = l => good({v: 1, learners: [l]})
export function add(id, name, plan) {
  const l = {id, name, seated: true, plan: {s: 114, at: {ayah: 1, word: 1}, ayahs: 3, reads: 5, back: true, vowels: true, ...plan}, portions: [], lesson: null, days: []}
  data.learners.push(l); data.active = l.id; return l
}
export const backup = () => JSON.stringify({app: 'alif-hifz', saved: new Date().toISOString(), data})
export function restore(text) {
  let d; try { d = JSON.parse(text) } catch { return 'That file could not be read.' }
  if (d?.app !== 'alif-hifz' || !good(d.data)) return 'That is not a memorizing backup.'
  if (!d.data.learners.length) return 'That backup is empty.'
  try { localStorage.setItem(KEY + '.before', JSON.stringify(data)) } catch { return 'This phone has no room to keep the old copy.' }
  const front = data.active; data = {...d.data, active: front}; data.learners.forEach(l => { delete l.marks })
  return save() ? '' : 'This phone could not save it.'
}
