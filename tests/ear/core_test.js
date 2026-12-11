// Unit checks of the ear's arithmetic (run with: node tests/ear/core_test.js). No browser, no model.
const path = require('path'), fs = require('fs');
const E = require(path.join(__dirname, '..', '..', 'ear', 'ear-core.js'));
let failed = 0; const ok = (name, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond || extra === undefined ? '' : '  ' + JSON.stringify(extra))); if (!cond) failed++; };

// 1. the sound picture equals the one the model was trained on (reference made with faster-whisper's own code)
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'mel_ref.json'), 'utf8'));
const audio = new Float32Array(Buffer.from(ref.audio, 'base64').buffer), want = new Float32Array(Buffer.from(ref.mel, 'base64').buffer);
const got = E.logMel(audio); let worst = 0;
for (let i = 0; i < want.length; i++) worst = Math.max(worst, Math.abs(want[i] - got.mel[i]));
ok('log-mel: same frames and same numbers as the reference (' + got.frames + ' frames, worst difference ' + worst.toExponential(1) + ')', got.frames === ref.frames && got.mel.length === want.length && worst < 1e-4, worst);

// 2. the likelihood of a reading equals the sum over every timing, checked by listing them all
const V = 5, T = 6, lp = new Float32Array(T * V); let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
for (let t = 0; t < T; t++) { let z = 0; const r = []; for (let v = 0; v < V; v++) { r.push(rnd() + 0.05); z += r[v]; } for (let v = 0; v < V; v++) lp[t * V + v] = Math.log(r[v] / z); }
function brute(accept, same) { let tot = 0; const p = new Array(T); (function rec(t, a) { if (t === T) { const out = []; let prev = 0; for (let x of p) { x = (same && same[x]) || x; if (x !== prev && x !== 0) out.push(x); prev = x; } if (accept(out)) tot += Math.exp(a); return; } for (let v = 0; v < V; v++) { p[t] = v; rec(t + 1, a + lp[t * V + v]); } })(0, 0); return Math.log(tot); }
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), any = (...l) => o => l.some(x => eq(o, x));
const P = (ids, opt, chain) => ids.map((id, i) => ({ ids: [id], opt: Boolean(opt && opt[i]), chain: Boolean(chain && chain[i]), sym: String(id) }));
const cases = [
  ['one symbol', P([1]), any([1])], ['two symbols', P([1, 2]), any([1, 2])], ['a doubled symbol', P([1, 1]), any([1, 1])], ['three, first and last alike', P([1, 2, 1]), any([1, 2, 1])],
  ['an optional last symbol', P([1, 2], [0, 1]), any([1], [1, 2])], ['an optional first symbol', P([2, 3], [1, 0]), any([3], [2, 3])],
  ['a long vowel of one to three counts', P([1, 2, 2, 2, 3], [0, 0, 1, 1, 0], [0, 0, 1, 1, 0]), any([1, 2, 3], [1, 2, 2, 3], [1, 2, 2, 2, 3])],
  ['a long vowel at the end', P([1, 3, 3, 3], [0, 0, 1, 1], [0, 0, 1, 1]), any([1, 3], [1, 3, 3], [1, 3, 3, 3])],
  ['twin symbols for one sound', [{ ids: [1, 4], opt: false, sym: 'a' }, { ids: [2], opt: false, sym: 'b' }], any([1, 2]), { 4: 1 }]
];
cases.forEach(c => { const a = E.score(lp, T, V, c[1]), b = brute(c[2], c[3]); ok('likelihood: ' + c[0], Math.abs(a - b) < 1e-4, [a, b]); });

// 3. reading the model's best path, and writing sounds one way
const sym = s => E.ID[s]; const mk = seq => { const l = new Float32Array(seq.length * 43).fill(Math.log(0.001)); seq.forEach((s, t) => { l[t * 43 + (s ? sym(s) : 0)] = Math.log(0.96); }); return l; };
const said = (seq, card, cfg) => E.judge(mk(seq), seq.length, 43, card, cfg);
const FA = 'َ', KA = 'ِ', DA = 'ُ', LA = 'ا', LI = 'ۦ';
const g = E.greedy(mk([0, 'ب', 'ب', 0, FA, FA, 0, LA, 0, LA, 0]), 11, 43);
ok('best path: repeats collapse, a silence keeps two counts apart', g.syms.join('') === 'ب' + FA + LA + LA, g.syms);
ok('plain form: a long vowel is written once, recitation marks drop, twins merge', E.plain(Array.from('ق' + 'ڇ' + 'ب' + FA + LA + LA + 'ں')).syms.join('') === 'قب' + FA + LA + 'ن');
ok('spelling back: ب َ ا ا is shown as بَا, a doubled letter gets its shaddah', E.spell('ب' + FA + LA + LA) === 'ب' + FA + 'ا' && E.spell('ع' + FA + 'لل' + FA + 'م' + FA) === 'ع' + FA + 'ل' + FA + 'ّ' + 'م' + FA);
ok('spelling back: a hamza that opens the word is written on its alif', E.spell('ء' + FA) === 'أ' + FA && E.spell('ء' + 'ِ') === 'إ' + 'ِ' && E.spell('ب' + FA + 'ء' + 'ْ').startsWith('ب'));

// 4. the verdicts
const BA = { e: 'ب' + FA };
ok('verdict: the card read clearly is right', said([0, 0, 'ب', 'ب', FA, FA, 0, 0], BA).verdict === 'right');
let r = said([0, 0, 'ب', 'ب', KA, KA, 0, 0], BA);
ok('verdict: another vowel, said clearly, is wrong and the vowel is named', r.verdict === 'wrong' && r.slip.type === 'vowel' && r.slip.to === KA && r.said === 'ب' + KA, r);
r = said([0, 'ب', FA, 0, LA, 0, LA, 0], BA);
ok('verdict: a short sound held long is wrong, named "long"', r.verdict === 'wrong' && r.slip.type === 'long', r);
r = said([0, 'ب', KA, 0, LI, 0], { e: 'ب' + KA + LI + LI });
ok('verdict: a long vowel held for one count or for four is still right', r.verdict === 'right' && said([0, 'ب', KA, LI, 0, LI, 0, LI, 0, LI, 0], { e: 'ب' + KA + LI + LI }).verdict === 'right', r);
r = said([0, 'ب', KA, 0], { e: 'ب' + KA + LI + LI });
ok('verdict: a long vowel said short is wrong, named "short"', r.verdict === 'wrong' && r.slip.type === 'short', r);
r = said([0, 'ت', FA, 0], BA);
ok('verdict: a look-alike letter is wrong, named "letter"', r.verdict === 'wrong' && r.slip.type === 'letter' && r.slip.to === 'ت', r);
ok('verdict: nothing said is "not sure", never wrong', said([0, 0, 0, 0], BA).verdict === 'unclear' && said([0, 0, 0, 0], BA).why === 'silence');
const faint = new Float32Array(6 * 43).fill(Math.log(1 / 43));
ok('verdict: a mumble the model cannot place is "not sure"', E.judge(faint, 6, 43, BA).verdict === 'unclear');
const split = mk([0, 'ب', 'ب', FA, 0, 0]); split[3 * 43 + sym(FA)] = Math.log(0.5); split[3 * 43 + sym(KA)] = Math.log(0.47);
ok('verdict: torn between two vowels is "not sure", never wrong', E.judge(split, 6, 43, BA).verdict === 'unclear', E.judge(split, 6, 43, BA));
r = said([0, 'س', DA, 'ر', 0], BA);
ok('verdict: a different word altogether, said clearly, is wrong as "other"', r.verdict === 'wrong' && r.slip.type === 'other', r);
r = said([0, 'ع', FA, 0, 'ل', FA, 'م', FA, 0], { e: 'ع' + FA + 'لل' + FA + 'م' + FA, shaddah: true });
ok('verdict: a doubled letter said once is wrong, named "single"', r.verdict === 'wrong' && r.slip.type === 'single', r);
r = said([0, 'ب', FA, 0], { e: 'ب' + FA + 'ن', tanween: true });
ok('verdict: tanween left off is wrong, named "dropn"', r.verdict === 'wrong' && r.slip.type === 'dropn', r);
ok('verdict: qalqalah after a still letter does not make a right reading wrong', said([0, 'ق', FA, 'د', 'ڇ', 0], { e: 'ق' + FA + 'د', sukoon: true }).verdict === 'right');

// 5. knowing when he has finished
const run = (levels, o) => { const ep = E.makeEndpointer(o); let last = null; for (const x of levels) { last = ep.feed(x); if (last.state === 'done' || last.state === 'timeout') break; } return last; };
const quiet = n => new Array(n).fill(0.002), loud = n => new Array(n).fill(0.08);
r = run([...quiet(20), ...loud(30), ...quiet(40)]);
ok('endpoint: speech then a pause ends the turn, with where it began and ended', r.state === 'done' && r.start === 20 && r.end === 49, r);
ok('endpoint: a click is not speech', run([...quiet(20), ...loud(2), ...quiet(60)], { waitMs: 1500 }).state === 'timeout');
ok('endpoint: a knock (0.06 s) is not speech either', run([...quiet(20), ...loud(3), ...quiet(60)], { waitMs: 1500 }).state === 'timeout');
ok('endpoint: one brisk syllable (0.12 s) is speech', run([...quiet(20), ...loud(6), ...quiet(40)], { waitMs: 3000 }).state === 'done');
ok('endpoint: silence gives up after the waiting time', run(quiet(400), { waitMs: 3000 }).state === 'timeout');
ok('endpoint: a breath inside a word does not end it', run([...quiet(10), ...loud(15), ...quiet(10), ...loud(15), ...quiet(40)]).end === 49);
ok('endpoint: a steady hum is learned as the room, speech over it still ends', run([...new Array(60).fill(0.02), ...loud(25), ...new Array(40).fill(0.02)]).state === 'done');
const u = E.lastUtterance(Float32Array.from([...new Array(16000).fill(0), ...Array.from({ length: 8000 }, (_, i) => 0.2 * Math.sin(i * 0.3)), ...new Array(9600).fill(0)]));
ok('last utterance: found with a little room before and after', u && u.length > 8000 && u.length < 8000 + 4800 + 2400 + 640, u && u.length);

console.log(failed ? failed + ' FAILED' : 'all ear arithmetic checks passed'); process.exit(failed ? 1 : 0);
