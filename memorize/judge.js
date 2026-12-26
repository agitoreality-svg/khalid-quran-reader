// Decides, word by word, what was said. Two witnesses:
//   1. Tilawa's own rulings (sure, but it stays silent when in doubt)
//   2. the sounds it heard, lined up here against the ayah
// Agreement gives a firm answer. The second witness alone only ever asks for the word again.
const FOLD = {'ɫ':'ل','ʀ':'ر','ŋ':'ن','ɱ':'م','Q':'ق','T':'ط','B':'ب','J':'ج','D':'د'}
const VOWEL = 'aiuāīū', LONG = {'ā':'a','ī':'i','ū':'u'}
const NEAR = ['سصز','تطد','دض','ضظ','ذظز','ثسف','هحخ','ءعه','قكغ','كخق','نم','لر']
const plain = c => FOLD[c] || c
export function apart(a, b) {
  a = plain(a); b = plain(b)
  if (a === b) return 0
  const va = VOWEL.includes(a), vb = VOWEL.includes(b)
  if (va && vb) return (LONG[a]||a) === (LONG[b]||b) ? .25 : .6
  if (va !== vb) return 1
  return NEAR.some(g => g.includes(a) && g.includes(b)) ? .5 : 1
}
// Many words share their vowels, so the consonants say which word it was.
const weight = p => VOWEL.includes(p) ? .4 : 1
const size = s => { let t = 0; for (const p of s) t += weight(p); return t || 1 }
function distance(ref, said) {
  const row0 = [0]; for (const p of said) row0.push(row0.at(-1) + weight(p))
  let row = row0
  for (let i = 1; i <= ref.length; i++) {
    const out = weight(ref[i-1]), next = [row[0] + out]
    for (let j = 1; j <= said.length; j++) next[j] = Math.min(row[j-1]+apart(ref[i-1], said[j-1])*Math.max(out, weight(said[j-1])), row[j]+out, next[j-1]+weight(said[j-1]))
    row = next
  }
  return row[said.length]
}
/** How far each word is from what was heard: 0 = as written, 1 = not there. `words`: [{forms:[...]}] */
export function compare(words, said) {
  const ref = [], n0 = words.map(w => { const f = w.forms[0]; const from = ref.length; for (const p of f) ref.push(p); return [from, ref.length] })
  const n = ref.length, m = said.length, W = m + 1
  // Three ways to stand at (i, j): the last sound matched, a sound of the ayah was left out, or an extra one was said.
  // Starting a gap costs more than carrying it on, so a skipped ayah stays one gap instead of catching stray sounds.
  // Extra sounds are cheap: starting over, going back a few words, and a basmala first are all allowed.
  const OUT = 1.6, OUT2 = .9, IN = .7, IN2 = .3, FREE = .02, big = 1e6
  const M = new Float32Array((n+1)*W).fill(big), G = new Float32Array((n+1)*W).fill(big), E = new Float32Array((n+1)*W).fill(big)
  const fm = new Uint8Array((n+1)*W), fg = new Uint8Array((n+1)*W), fe = new Uint8Array((n+1)*W)
  M[0] = 0
  for (let j = 1; j <= m; j++) { E[j] = j*FREE; fe[j] = 2 }
  const least = (x, y, z) => x <= y && x <= z ? 0 : y <= z ? 1 : 2
  for (let i = 1; i <= n; i++) for (let j = 0; j <= m; j++) {
    const at = i*W + j, up = at - W
    { const a = M[up]+OUT, b = G[up]+OUT2, c = E[up]+OUT, f = least(a, b, c); G[at] = Math.min(a, b, c); fg[at] = f }
    if (!j) continue
    { const d = up - 1, a = M[d], b = G[d], c = E[d], f = least(a, b, c); M[at] = Math.min(a, b, c) + apart(ref[i-1], said[j-1]); fm[at] = f }
    { const l = at - 1, x = i === n ? FREE : IN, x2 = i === n ? FREE : IN2, a = M[l]+x, b = G[l]+x, c = E[l]+x2, f = least(a, b, c); E[at] = Math.min(a, b, c); fe[at] = f }
  }
  const cost = new Float32Array(n), at = new Int32Array(n).fill(-1)
  let i = n, j = m, way = least(M[n*W+m], G[n*W+m], E[n*W+m])
  while (i) {
    const k = i*W + j
    if (way === 0) { way = fm[k]; cost[i-1] = apart(ref[i-1], said[j-1]); at[i-1] = j-1; i--; j-- }
    else if (way === 1) { way = fg[k]; cost[i-1] = 1; i-- }
    else { way = fe[k]; j-- }
  }
  return words.map((w, k) => {
    const [a, b] = n0[k]
    if (a === b) return {off: 0, said: ''}
    let sum = 0, lo = Infinity, hi = -1
    for (let t = a; t < b; t++) { sum += cost[t] * weight(ref[t]); if (at[t] >= 0) { lo = Math.min(lo, at[t]); hi = Math.max(hi, at[t]) } }
    let off = sum/size(ref.slice(a, b)); const heard = hi < 0 ? '' : said.slice(lo, hi+1)
    for (const f of w.forms.slice(1)) if (f.length && heard) off = Math.min(off, distance(f, heard)/size(f))
    return {off: Math.min(1, off), said: heard}
  })
}
export const LIMIT = {doubt: .4, again: .5, gone: .8}
/** One verdict per word: ok | wrong | missed | again */
export function verdict(words, said, events) {
  const by = new Map(words.map((w, k) => [w.ayah+'.'+w.word, k])), rule = words.map(() => null), added = []
  for (const e of events) {
    if (e.type !== 'checker' || e.location.surah !== words[0].surah) continue
    const k = by.get(e.location.ayah+'.'+e.location.word)
    if (k === undefined) continue
    if (!['wrong_word','omitted_word','added_word','skipped_passage'].includes(e.errorClass)) continue
    if (e.state === 'confirmed') rule[k] = {sure: true, kind: e.errorClass, said: e.observed||''}
    else if (e.state === 'uncertain' && !rule[k]?.sure) rule[k] = {sure: false, kind: e.errorClass, said: e.observed||''}
    else if (e.state === 'resolved') rule[k] = null
  }
  const near = compare(words, said)
  // Right words are close to the letter. When a whole ayah is only roughly alike, it was another one that sounds similar.
  const sum = {}; words.forEach((w, k) => { const t = sum[w.ayah] ||= [0, 0]; t[0] += near[k].off; t[1]++ })
  const loose = w => sum[w.ayah][0] / sum[w.ayah][1] > .2
  return words.map((w, k) => {
    const {off, said: heard} = near[k], r = rule[k], out = {off, said: heard}
    if (r?.sure) return {...out, state: r.kind === 'omitted_word' || r.kind === 'skipped_passage' ? 'missed' : 'wrong', added: r.kind === 'added_word'}
    if (off >= LIMIT.gone && !heard) return {...out, state: 'missed'}
    if (off > LIMIT.again || r && off >= LIMIT.doubt) return {...out, state: r && off > LIMIT.again ? 'wrong' : 'again'}
    if (off > .2 && loose(w)) return {...out, state: 'again'}
    return {...out, state: 'ok'}
  })
}
