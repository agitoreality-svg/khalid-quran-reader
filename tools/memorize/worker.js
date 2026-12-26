// The listener. Runs beside the page so the screen never stutters. Built into memorize/ear-worker.js by build.mjs.
import * as ort from 'onnxruntime-web/all'
import { createTilawa } from '@tilawa/core/web'
import { loadReferenceIndex } from '@tilawa/core'
import { compare, verdict } from '../../memorize/judge.js'
let tilawa, index, at, take = null, line = Promise.resolve()
const say = (m) => self.postMessage(m)
const base = new URL('v6/', self.location.href).href

async function runtime(progress) {
  const url = base + 'ort-1.30.0.wasm', cache = self.caches && await caches.open('tilawa-models-v6').catch(() => null)
  const kept = await cache?.match(url)
  if (kept) return new Uint8Array(await kept.arrayBuffer())
  const res = await fetch(url)
  if (!res.ok) throw new Error('runtime ' + res.status)
  const parts = [], reader = res.body.getReader(); let n = 0
  for (;;) { const {done, value} = await reader.read(); if (done) break; parts.push(value); n += value.length; progress(n) }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length }
  if (n !== 14239897) throw new Error('runtime incomplete')
  await cache?.put(url, new Response(all, {headers: {'content-type': 'application/wasm'}})).catch(() => {})
  return all
}
async function load() {
  const size = {run: 14239897, model: 39422714, ref: 2274422}, got = {run: 0, model: 0, ref: 0}
  const tell = () => say({t: 'loading', part: (got.run + got.model + got.ref) / (size.run + size.model + size.ref)})
  ort.env.wasm.wasmBinary = await runtime(n => { got.run = n; tell() })
  ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false
  got.run = size.run
  tilawa = await createTilawa({assetBase: base, telemetry: false, recordEvidence: true, wasmPaths: {wasm: base + 'ort-1.30.0.wasm'}, onProgress: p => {
    if (p.stage === 'model') got.model = p.loaded; else if (p.stage === 'reference') got.ref = p.loaded; else return say({t: 'warming'})
    tell()
  }})
  index = loadReferenceIndex(await reference())
  at = new Map(index.words.map((w, i) => [w.surah + ':' + w.ayah + ':' + w.word, i]))
}
async function reference() {
  const cache = self.caches && await caches.open('tilawa-models-v6').catch(() => null)
  for (const k of cache ? await cache.keys() : []) if (/ref-v6/.test(k.url)) return (await cache.match(k)).json()
  return (await fetch(base + 'reference/ref-v6-45.json')).json()
}
const forms = i => { const w = index.words[i]; return [...new Set([index.phonemes.slice(w.start, w.end), ...(index.wordForms[i] || []), ...(index.waqfForms[i] || [])])] }

// Between two parts of a long surah nothing she says is lost: it is held here and given to the next part.
let held = null
async function begin({id, words, vowels, more, carry}) {
  take?.session.dispose()
  const early = carry ? held : null; held = null
  const list = words.map(([surah, ayah, word]) => ({surah, ayah, word, forms: forms(at.get(surah + ':' + ayah + ':' + word))}))
  const session = tilawa.startMemorization({surah: list[0].surah, fromAyah: list[0].ayah, toAyah: list.at(-1).ayah},
    {confirm: {after: 'next-word'}, ...(vowels ? {pronunciation: {classes: ['short_vowel', 'long_vowel']}} : {})})
  const t = take = {id, list, session, events: [], front: -1, count: 0, quiet: 0, spoke: false, open: [], full: false, ended: false, more, kept: [], ms: 0, fullAt: 0}
  const slot = new Map(list.map((w, k) => [w.ayah + '.' + w.word, k]))
  session.subscribe(e => {
    t.events.push(e)
    if (e.type === 'position' && e.state === 'locked' && e.observed[0]) {
      const k = slot.get(e.observed[0].word.ayah + '.' + e.observed[0].word.word)
      if (k !== undefined) t.front = Math.max(t.front, k)
    }
  })
  for (const x of early || []) await hear({id, ...x})
}
const sounds = t => t.session.evidence().flatMap(e => e.phonemes.map(p => p.p)).join('')
async function hear({id, pcm, rate}) {
  const t = take
  if (!t && held) { held.push({pcm, rate}); return }
  if (!t || t.id !== id || t.ended) return
  let sum = 0; for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i]
  const loud = Math.sqrt(sum / pcm.length), ms = pcm.length / rate * 1000
  t.floor = t.floor === undefined ? loud : loud < t.floor ? loud : t.floor + (loud - t.floor) * .004
  if (loud > Math.max(.0035, t.floor * 3)) { t.quiet = 0; t.spoke = true } else t.quiet += ms
  t.ms += ms
  if (t.more) t.kept.push({end: t.ms, pcm: pcm.slice(), rate})
  await t.session.pushAudio(pcm, rate)
  const said = sounds(t)
  if (said.length !== t.count) {
    t.count = said.length
    const near = compare(t.list, said), open = []
    near.forEach((n, k) => { if (t.open[k] || n.off <= .5 && n.said && (k === 0 || open[k-1] || t.front >= k)) open[k] = true })
    const news = open.some((x, k) => x && !t.open[k]); t.open = open
    const last = near.at(-1), good = near.filter(n => n.off <= .5).length
    t.full = last.off <= .5 && !!last.said && good >= near.length * .6
    t.whole = t.full && good === near.length
    if (t.full && !t.fullAt) t.fullAt = t.ms
    if (news) say({t: 'open', id, open: t.list.map((_, k) => !!open[k])})
  }
  if (t.full && !t.told && (t.quiet > (t.whole ? 650 : 1500) || t.more && t.ms - t.fullAt > (t.whole ? 700 : 3000))) { t.told = true; say({t: 'complete', id}) }
  else if (t.quiet > 6000 && t.spoke && !t.told && t.quiet - (t.nudged || 0) > 6000) { t.nudged = t.quiet; say({t: 'stuck', id}) }
}
async function finish({id}) {
  const t = take
  if (!t || t.id !== id || t.ended) return
  t.ended = true
  await t.session.end()
  const said = sounds(t), out = verdict(t.list, said, t.events)
  const vowels = []
  for (const e of t.events) if (e.type === 'checker' && e.state === 'confirmed' && /vowel/.test(e.errorClass)) {
    const k = t.list.findIndex(w => w.ayah === e.location.ayah && w.word === e.location.word)
    if (k >= 0) vowels.push(k)
  }
  vowels.forEach(k => { if (out[k].state === 'ok') out[k].state = 'haraka' })
  t.session.dispose(); if (take === t) take = null
  held = t.more ? t.kept.filter(x => t.fullAt && x.end > t.fullAt - 400).map(({pcm, rate}) => ({pcm, rate})) : null
  say({t: 'verdict', id, words: out.map(o => o.state), heard: said.length, spoke: t.spoke})
}
self.onmessage = ({data: m}) => {
  line = line.then(async () => {
    try {
      if (m.t === 'load') { await load(); say({t: 'ready'}) }
      else if (m.t === 'begin') await begin(m)
      else if (m.t === 'audio') await hear(m)
      else if (m.t === 'finish') await finish(m)
      else if (m.t === 'drop') { held = null; if (take?.id === m.id) { take.session.dispose(); take = null } }
    } catch (e) { say({t: 'fail', at: m.t, id: m.id, why: String(e?.message || e)}) }
  })
}
