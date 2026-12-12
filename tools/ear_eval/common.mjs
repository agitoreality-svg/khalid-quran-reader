// Shared by the ear evaluations: the cards and their sound, child-like variants, and one plain way to write a reading
// so that two different models can be compared on the same thing (which consonants, which vowels, long or short).
import fs from 'fs';
import path from 'path';

export function load(dir) {
  const cards = JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8'));
  const buf = fs.readFileSync(path.join(dir, 'clips.f32'));
  const all = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  return { cards, sound: c => all.subarray(c.at, c.at + c.n) };
}

/** The same clip played faster by `r`: pitch and resonances rise by r. 1.15 and 1.3 stand in, roughly, for a child's shorter vocal tract. */
export function shifted(a, r) {
  if (r === 1) return Float32Array.from(a);
  const n = Math.floor(a.length / r), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i * r, j = Math.floor(x), f = x - j; out[i] = a[j] * (1 - f) + (a[j + 1] || 0) * f; }
  return out;
}
export const VARIANTS = [1, 1.15, 1.3];

const SHORT = { 'َ': 'a', 'ِ': 'i', 'ُ': 'u' }, LONG = { 'ا': 'A', 'ۦ': 'I', 'ۥ': 'U' };
const SAME = { 'ں': 'ن', '۾': 'م', '۪': 'a', 'ـ': 'A', 'ٲ': 'ء', 'ؙ': 'u' };
/** Consonants as letters, short vowels a i u, long vowels A I U (any length once), a doubled letter once, no tajweed marks. */
export function plainOf(symbols) {
  const out = [];
  for (let s of Array.from(symbols)) {
    s = SAME[s] || s; s = SHORT[s] || LONG[s] || s;
    if (s === 'ڇ' || s === 'ۜ' || s === '|' || s === '~' || s === ' ') continue;
    if (out.length && out[out.length - 1] === s) continue;
    out.push(s);
  }
  return out.join('');
}
export function distance(a, b) {
  a = Array.from(a); b = Array.from(b);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length];
}
export function table(rows, by) {
  const t = {};
  for (const r of rows) { const k = by(r); (t[k] || (t[k] = [])).push(r); }
  return t;
}
