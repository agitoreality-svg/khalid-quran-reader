// The memorizing method, played through without a screen. Run: node tests/check_lesson.mjs
import fs from 'node:fs'
import {parts, cut, start, step, answer, owed, words, far, gap, front} from '../memorize/lesson.js'
const Q = JSON.parse(fs.readFileSync(new URL('../memorize/quran.json', import.meta.url))).surahs
let n = 0; const ok = (name, x, more) => { if (!x) { console.log('FAIL', name, more ?? ''); process.exitCode = 1 } else { n++; console.log('ok', name) } }
const play = (count, reads, script = () => 'clean') => { const L = start('p', reads), seen = []; let i = 0
  while (step(L, count) && i++ < 500) { const s = step(L, count), how = s.mode === 'look' ? 'read' : script(s, i, L); const r = Array.isArray(how) ? how : [how]; seen.push((s.mode === 'look' ? 'L' : 'R') + (s.from+1) + (s.to > s.from ? '-' + (s.to+1) : '') + (r[0] === 'clean' || r[0] === 'read' ? '' : '!')); answer(L, count, ...r) }
  return seen.join(' ') }
ok('read, cover, recite, next ayah, join, and the last join ends it', play(3, 3) === 'L1 L1 L1 R1 L2 L2 L2 R2 R1-2 L3 L3 L3 R3 R1-3', play(3, 3))
ok('a single ayah needs two clean recitations', play(1, 2) === 'L1 L1 R1 R1', play(1, 2))
let once = true; const slip = play(3, 1, s => s.from === 0 && s.to === 2 && once ? (once = false, ['slipped', [1]]) : 'clean')
ok('a slip in a join repairs only the ayah that slipped, then joins again', slip.includes('R1-3! L2 R2 R1-3') && slip.endsWith('R1-3'), slip)
let k = 0; ok('three misses in a row bring back two readings', play(1, 1, () => ++k <= 3 ? 'slipped' : 'clean') === 'L1 R1! L1 R1! L1 R1! L1 L1 R1 R1')
{ const L = start('p', 5); answer(L, 2, 'ready'); ok('“I’m ready” covers it early', step(L, 2).mode === 'recall'); answer(L, 2, 'helped'); ok('a hint does not count as from memory', step(L, 2).have === 0 && !L.fix); const b = JSON.stringify(L); answer(L, 2, 'unsure'); ok('“not heard clearly” costs nothing', JSON.stringify(L) === b) }
let whole = true, worst = 0, count = 0
Q.forEach(s => s.text.forEach(t => { const p = parts(t), w = words(t).length; let at = 1; for (const [a, b] of p) { if (a !== at || b < a) whole = false; at = b + 1; worst = Math.max(worst, b - a + 1) } if (at !== w + 1) whole = false; count++ }))
ok('all 6,236 ayahs split with no word lost or repeated', whole && count === 6236); ok('no part is longer than 24 words', worst <= 24, worst)
let covered = true, lessons = 0
Q.forEach((s, i) => { let at = {ayah: 1, word: 1}; const got = []; while (at) { const c = cut(i+1, s.text, at, 3); if (!c.units.length) { covered = false; break } got.push(...c.units); at = c.next; lessons++ }
  const flat = s.text.flatMap((t, a) => parts(t).map(([f, e]) => [a+1, f, e].join())); if (got.map(u => u.join()).join('|') !== flat.join('|')) covered = false })
ok(`lessons cover the whole Quran in order (${lessons} lessons of up to 3 ayahs)`, covered)
console.log('   Ayat al-Kursi:', JSON.stringify(parts(Q[1].text[254])))
ok('yesterday comes first', owed([{made: '2026-12-23', checks: []}, {made: '2026-12-24', checks: []}, {made: '2026-12-20', checks: [{day: '2026-12-21', clean: true}]}], '2026-12-24').length === 1)
{ let last = -1, up = true; const L = start('p', 3); while (step(L, 3)) { const f = far(L, 3); if (f <= last || f > 1) up = false; last = f; answer(L, 3, step(L, 3).mode === 'look' ? 'read' : 'clean') } ok('the bar only moves forward and ends full', up && last === 1 && far(L, 3) === 1, last) }
{ const l = {plan: {s: 114, at: {ayah: 4, word: 1}, back: true}, lesson: {p: {s: 114}, L: 1}, portions: [{s: 113, units: [[1, 1, words(Q[112].text[0]).length]]}]}
  front(l, 113, Q[112].text); ok('another surah comes in front where she left it', l.plan.s === 113 && l.plan.at.ayah === 2 && l.lesson === null)
  front(l, 114, Q[113].text); ok('and the first one is still open at its place', l.plan.at.ayah === 4 && l.lesson?.L === 1)
  ok('a surah that is all learned has nothing left', gap([{s: 108, units: Q[107].text.map((t, i) => [i+1, 1, words(t).length])}], 108, Q[107].text) === null) }
console.log(n, 'passed')
