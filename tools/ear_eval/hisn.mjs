// The app's own ear, with a real model file, over every card's own clip.   node tools/ear_eval/hisn.mjs DIR MODEL.onnx
// For each card: does the ear earn it (hear the teacher's clip as right, the test the app itself runs)? Does the model's
// best reading equal the card? And when a clip of ANOTHER card of the same lesson is played, is it ever called right?
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { load, shifted, VARIANTS, plainOf, distance, table } from './common.mjs';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E = require(path.join(ROOT, 'ear', 'ear-core.js'));
const ort = require('onnxruntime-node');
const [dir, modelPath] = process.argv.slice(2);
const { cards, sound } = load(dir);
const session = await ort.InferenceSession.create(modelPath, { intraOpNumThreads: 2 });
async function hear(audio) {
  const { mel, frames } = E.logMel(audio);
  const out = await session.run({ mel: new ort.Tensor('float32', mel, [1, 80, frames]), riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]) });
  const o = out.logprobs || out[Object.keys(out)[0]];
  return { lp: o.data, T: o.dims[1], V: o.dims[2] };
}
const rows = [], t0 = Date.now(), keep = {};
for (const c of cards) {
  const row = { id: c.id, k: c.k, stage: c.stage, verse: c.verse, want: plainOf(c.card.e), v: [] };
  for (const r of VARIANTS) {
    const h = await hear(shifted(sound(c), r));
    if (r === 1) keep[c.id] = h;
    const res = E.judge(h.lp, h.T, h.V, c.card), heard = plainOf(E.greedy(h.lp, h.T, h.V).syms);
    row.v.push({ r, verdict: res.verdict, why: res.why || (res.slip && res.slip.type) || '', heard, same: heard === row.want, d: distance(heard, row.want), raw: r === 1 ? E.greedy(h.lp, h.T, h.V).syms.join('') : undefined,
                 words: res.words ? res.words.map(w => w.v[0]).join('') : undefined });
  }
  rows.push(row);
}
// rivals: every other single sound or word of the same lesson, played against this card
const byIsl = table(cards.filter(c => 'cwl'.includes(c.k)), c => c.stage + c.isl), rival = { n: 0, right: 0, wrong: 0, unclear: 0 };
for (const list of Object.values(byIsl)) for (const me of list) for (const other of list) {
  if (other.id === me.id || plainOf(other.card.e) === plainOf(me.card.e)) continue;
  const h = keep[other.id], res = E.judge(h.lp, h.T, h.V, me.card);
  rival.n++; rival[res.verdict]++;
}
const pct = (a, n) => (n ? Math.round(1000 * a / n) / 10 : 0);
const summary = {};
for (const [k, list] of Object.entries(table(rows, r => r.stage + ':' + (r.verse ? 'verse' : r.k)))) {
  summary[k] = { n: list.length };
  VARIANTS.forEach((r, i) => { summary[k]['x' + r] = { earned: pct(list.filter(x => x.v[i].verdict === 'right').length, list.length), wrong: pct(list.filter(x => x.v[i].verdict === 'wrong').length, list.length),
    same: pct(list.filter(x => x.v[i].same).length, list.length), per: pct(list.reduce((s, x) => s + x.v[i].d, 0), list.reduce((s, x) => s + Array.from(x.want).length, 0)) }; });
}
const out = { model: path.basename(modelPath), seconds: Math.round((Date.now() - t0) / 1000), summary, rival: Object.assign(rival, { rightPct: pct(rival.right, rival.n), wrongPct: pct(rival.wrong, rival.n) }) };
fs.writeFileSync(path.join(dir, 'hisn.json'), JSON.stringify({ out, rows }, null, 0));
console.log(JSON.stringify(out, null, 1));
