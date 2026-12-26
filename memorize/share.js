// Keeps one child's memorizing the same on every phone of the family. The newest change wins, piece by piece.
const PHONE = 'alif.hifz.phone', hash = t => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = a*33 ^ c; b = b*31 ^ c } return (a>>>0).toString(36) + (b>>>0).toString(36) }
const id = () => { let p = localStorage.getItem(PHONE); if (!p) localStorage.setItem(PHONE, p = Vault.random(12)); return p }
// The pieces: the plan, the lesson that is open, each learned portion, and what the parent said about it.
function pieces(l) {
  const o = {plan: l.plan, lesson: l.lesson || null}
  for (const {baba, ...p} of l.portions) { o['p.' + p.id] = p; o['b.' + p.id] = baba || null }
  for (const s in l.reviews || {}) o['r.' + s] = l.reviews[s]
  for (const s in l.places || {}) o['s.' + s] = l.places[s]
  return o
}
function put(l, k, v) {
  if (k === 'plan') l.plan = v
  else if (k === 'lesson') l.lesson = v
  else if (k[0] === 'r' && k[1] === '.') (l.reviews ||= {})[k.slice(2)] = v
  else if (k[0] === 's' && k[1] === '.') (l.places ||= {})[k.slice(2)] = v
  else if (k[1] === '.') {
    const at = l.portions.findIndex(p => p.id === k.slice(2)), old = l.portions[at]
    if (k[0] === 'p') at < 0 ? l.portions.push({...v, baba: null}) : l.portions[at] = {...v, baba: old.baba}
    else if (old) old.baba = v
  }
}
/** A record for a child this phone has not met: anything the cloud holds is newer. */
export const empty = (id, name) => ({id, name, seated: true, plan: {}, portions: [], lesson: null, days: [], marks: {plan: [hash('{}'), 0], lesson: [hash('null'), 0]}})
/** Notes what changed here since the last look. */
export function look(l) {
  const first = !l.marks, m = l.marks ||= {}
  for (const [k, v] of Object.entries(pieces(l))) { const h = hash(JSON.stringify(v)); if (m[k]?.[0] !== h) m[k] = [h, first ? 1 : Math.max(Date.now(), (m[k]?.[1] || 0) + 1)] }
}
export function pack(l) { look(l); const o = pieces(l); return {v: 1, days: l.days, items: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [l.marks[k][1], v]]))} }
export function merge(l, page) {
  look(l); let changed = false; const mine = pieces(l)
  const keys = Object.keys(page.items || {}).sort((a, b) => (a[0] === 'b') - (b[0] === 'b'))      // a portion before its mark
  for (const k of keys) {
    const [t, v] = page.items[k], h = hash(JSON.stringify(v)), m = l.marks[k]
    if (m && (t < m[1] || t === m[1] && (h === m[0] || JSON.stringify(v) <= JSON.stringify(mine[k])))) continue
    if (m?.[0] !== h) { put(l, k, v); changed = true }
    l.marks[k] = [h, t]
  }
  l.portions.sort((a, b) => a.made < b.made ? -1 : a.made > b.made ? 1 : 0)
  const days = [...new Set([...l.days, ...(page.days || [])])].sort().slice(-400); if (days.length !== l.days.length) { l.days = days; changed = true }
  return changed
}
let timer, running = false, again = false, seen = {}, sent = '', count = 0
export const share = {
  note: '',
  /** `h`: {code, get, idle, took, told}. */
  start(h) { this.h = h; document.addEventListener('visibilitychange', () => this.now()); addEventListener('online', () => this.now()); setInterval(() => { if (!document.hidden) this.now() }, 60000); return this.now() },
  soon() { if (this.h) { clearTimeout(timer); timer = setTimeout(() => this.now(), 3000) } },
  async now() {
    const h = this.h
    if (!h || !Vault.project()) return
    if (running) { again = true; return }
    running = true
    try {
      const {family, key} = await Vault.keys(h.code, 'hifz'), list = await Vault.pages(family)
      for (const {phone, n} of list) {
        if (phone === id() || seen[phone] === n) continue
        const p = await Vault.page(family, key, phone)
        if (h.idle()) { h.took(p); seen[phone] = n }          // never under an open lesson
      }
      const l = h.get(), own = list.find(x => x.phone === id())
      if (l) {
        const body = pack(l), mark = hash(JSON.stringify(body))
        if (mark !== sent || !own) { await Vault.put(family, key, id(), count = Math.max(count, own?.n || 0) + 1, body); sent = mark }
      }
      this.note = 'Saved'
    } catch (e) { this.note = e?.status === 403 ? 'The cloud refused' : 'Offline. It will catch up' }
    finally { running = false; h.told(); if (again) { again = false; this.soon() } }
  }
}
