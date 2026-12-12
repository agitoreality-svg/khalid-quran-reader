// Tilawa (tilawa.dev, @tilawa/core) over the same clips.   node tools/ear_eval/tilawa.mjs DIR lite|full
// 1. Its listener on every card's clip: is its best reading the card (same plain form as hisn.mjs uses)?
// 2. Its own engine on the Quran verses as declared passages, with Pronunciation Mode: does it follow every word, and
//    does it stay quiet on the teacher's own (correct) reading?  3. Al-Fatiha read through as one passage.
import fs from 'fs';
import path from 'path';
import { createTilawa } from '@tilawa/core/node';
import { load, shifted, VARIANTS, plainOf, distance, table } from './common.mjs';
const [dir, tier] = process.argv.slice(2);
const { cards, sound } = load(dir);
const t0 = Date.now();
const tilawa = await createTilawa({ tier: tier || 'lite', recordEvidence: true, telemetry: false, cacheDir: path.join(dir, 'tilawa-cache') });
const loadMs = Date.now() - t0;
const pad = (a, lead = 6400, tail = 9600) => { const out = new Float32Array(lead + a.length + tail); out.set(a, lead); return out; };
async function listen(audio) {
  const s = tilawa.startFreeRecitation();
  await s.pushAudio(pad(audio), 16000); await s.end();
  const ph = s.evidence().flatMap(e => e.phonemes), heard = ph.map(p => p.p).join(''), conf = ph.length ? ph.reduce((m, p) => Math.min(m, p.conf), 1) : 0;
  s.dispose();
  return { heard, conf };
}
const rows = []; let audioSec = 0; const t1 = Date.now();
for (const c of cards) {
  const row = { id: c.id, k: c.k, stage: c.stage, verse: c.verse, want: plainOf(c.card.e), v: [] };
  for (const r of VARIANTS) {
    const a = shifted(sound(c), r); audioSec += a.length / 16000 + 1;
    const h = await listen(a), heard = plainOf(h.heard);
    row.v.push({ r, heard, same: heard === row.want, d: distance(heard, row.want), raw: r === 1 ? h.heard : undefined, conf: Math.round(h.conf * 100) / 100 });
  }
  rows.push(row);
}
const listenMs = Date.now() - t1;
const pct = (a, n) => (n ? Math.round(1000 * a / n) / 10 : 0), summary = {};
for (const [k, list] of Object.entries(table(rows, r => r.stage + ':' + (r.verse ? 'verse' : r.k)))) {
  summary[k] = { n: list.length };
  VARIANTS.forEach((r, i) => { summary[k]['x' + r] = { same: pct(list.filter(x => x.v[i].same).length, list.length), per: pct(list.reduce((s, x) => s + x.v[i].d, 0), list.reduce((s, x) => s + Array.from(x.want).length, 0)) }; });
}
// the engine itself, on declared passages
async function recite(audio, passage) {
  const s = tilawa.startMemorization(passage, { pronunciation: true });
  const seen = new Set(), states = {}, events = [];
  s.subscribe(e => {
    if (e.type === 'position') { states[e.state] = (states[e.state] || 0) + 1; if (e.state === 'locked' && e.observed && e.observed[0]) seen.add(e.observed[0].word.surah + ':' + e.observed[0].word.ayah + ':' + e.observed[0].word.word); }
    if (e.type === 'checker') events.push({ state: e.state, cls: e.errorClass, at: e.location && e.location.word ? e.location.word.ayah + ':' + e.location.word.word : '', exp: e.expected, obs: e.observed });
  });
  for (let i = 0; i < audio.length; i += 5120) await s.pushAudio(audio.subarray(i, Math.min(audio.length, i + 5120)), 16000);      // as a microphone would deliver it
  await s.end();
  const mistakes = s.mistakes().map(e => ({ cls: e.errorClass, at: e.location && e.location.word ? e.location.word.ayah + ':' + e.location.word.word : '' }));
  s.dispose();
  return { words: seen.size, states, mistakes, notes: events.filter(e => e.state !== 'resolved').length, events: events.slice(0, 12) };
}
const verses = [];
for (const c of cards.filter(c => c.ref)) {
  const [surah, ayah] = c.ref.split(':').map(Number), words = (c.card.u || []).reduce((n, u) => n + (Array.isArray(u) ? 1 : u.n), 0);
  for (const r of VARIANTS) { const res = await recite(pad(shifted(sound(c), r), 8000, 24000), { surah, fromAyah: ayah, toAyah: ayah }); verses.push(Object.assign({ id: c.id, ref: c.ref, r, of: words }, res)); }
}
const fat = cards.filter(c => c.ref && c.ref.startsWith('1:')).sort((a, b) => Number(a.ref.split(':')[1]) - Number(b.ref.split(':')[1]));
let whole = null;
if (fat.length === 7) {
  const parts = fat.map(c => pad(sound(c), 4800, 8000)), all = new Float32Array(parts.reduce((n, p) => n + p.length, 0) + 24000); let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  whole = Object.assign({ seconds: Math.round(all.length / 16000), of: fat.reduce((n, c) => n + c.card.u.reduce((m, u) => m + (Array.isArray(u) ? 1 : u.n), 0), 0) }, await recite(all, { surah: 1, fromAyah: 1, toAyah: 7 }));
}
const vsum = {};
VARIANTS.forEach(r => { const list = verses.filter(v => v.r === r); vsum['x' + r] = { verses: list.length, allWordsFollowed: list.filter(v => v.words >= v.of).length, wordsFollowed: pct(list.reduce((s, v) => s + Math.min(v.words, v.of), 0), list.reduce((s, v) => s + v.of, 0)),
  quiet: list.filter(v => !v.mistakes.length).length, mistakes: list.reduce((s, v) => s + v.mistakes.length, 0) }; });
const out = { tier: tier || 'lite', model: tilawa.model, loadMs, realtimeFactor: Math.round(10 * audioSec / (listenMs / 1000)) / 10, summary, verses: vsum, fatiha: whole };
fs.writeFileSync(path.join(dir, 'tilawa-' + (tier || 'lite') + '.json'), JSON.stringify({ out, rows, verses }, null, 0));
console.log(JSON.stringify(out, null, 1));
tilawa.dispose();
