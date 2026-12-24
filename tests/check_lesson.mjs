// The memorizing method, played through without a screen. Run: node tests/check_lesson.mjs
import fs from 'node:fs'
import {parts, cut, start, step, answer, owed, words, path, where} from '../memorize/lesson.js'
const Q = JSON.parse(fs.readFileSync(new URL('../memorize/quran.json', import.meta.url))).surahs
let n = 0; const ok = (name, x, more) => { if (!x) { console.log('FAIL', name, more ?? ''); process.exitCode = 1 } else { n++; console.log('ok', name) } }
const play = (count, reads, script = () => 'clean') => { const L = start('p', reads), seen = []; let i = 0
  while (step(L, count) && i++ < 500) { const s = step(L, count), how = s.mode === 'look' ? 'read' : script(s, i, L); const r = Array.isArray(how) ? how : [how]; seen.push((s.mode === 'look' ? 'L' : 'R') + (s.from+1) + (s.to > s.from ? '-' + (s.to+1) : '') + (r[0] === 'clean' || r[0] === 'read' ? '' : '!')); answer(L, count, ...r) }
  return seen.join(' ') }
ok('the user’s order: read 5, cover, recite, next ayah, join, whole', play(3, 5) === 'L1 L1 L1 L1 L1 R1 R1 L2 L2 L2 L2 L2 R2 R2 R1-2 L3 L3 L3 L3 L3 R3 R3 R1-3 R1-3', play(3, 5))
ok('a single ayah needs three clean recitations', play(1, 2) === 'L1 L1 R1 R1 R1', play(1, 2))
let once = true; const slip = play(3, 1, s => s.from === 0 && s.to === 2 && once ? (once = false, ['slipped', [1]]) : 'clean')
ok('a slip in a join repairs only the ayah that slipped, then joins again', slip.includes('R1-3! L2 R2 R1-3 R1-3') && slip.endsWith('R1-3'), slip)
let k = 0; ok('three misses in a row bring back three readings', play(1, 1, () => ++k <= 3 ? 'slipped' : 'clean') === 'L1 R1! L1 R1! L1 R1! L1 L1 L1 R1 R1 R1')
{ const L = start('p', 5); answer(L, 2, 'ready'); ok('“I’m ready” covers it early', step(L, 2).mode === 'recall'); answer(L, 2, 'clean'); answer(L, 2, 'helped'); ok('a hint does not count as from memory', step(L, 2).have === 0 && !L.fix); const b = JSON.stringify(L); answer(L, 2, 'unsure'); ok('“not heard clearly” costs nothing', JSON.stringify(L) === b) }
let whole = true, worst = 0, count = 0
Q.forEach(s => s.text.forEach(t => { const p = parts(t), w = words(t).length; let at = 1; for (const [a, b] of p) { if (a !== at || b < a) whole = false; at = b + 1; worst = Math.max(worst, b - a + 1) } if (at !== w + 1) whole = false; count++ }))
ok('all 6,236 ayahs split with no word lost or repeated', whole && count === 6236); ok('no part is longer than 24 words', worst <= 24, worst)
let covered = true, lessons = 0
Q.forEach((s, i) => { let at = {ayah: 1, word: 1}; const got = []; while (at) { const c = cut(i+1, s.text, at, 3); if (!c.units.length) { covered = false; break } got.push(...c.units); at = c.next; lessons++ }
  const flat = s.text.flatMap((t, a) => parts(t).map(([f, e]) => [a+1, f, e].join())); if (got.map(u => u.join()).join('|') !== flat.join('|')) covered = false })
ok(`lessons cover the whole Quran in order (${lessons} lessons of up to 3 ayahs)`, covered)
console.log('   Ayat al-Kursi:', JSON.stringify(parts(Q[1].text[254])))
ok('yesterday comes first', owed([{made: '2026-12-23', checks: []}, {made: '2026-12-24', checks: []}, {made: '2026-12-20', checks: [{day: '2026-12-21', clean: true}]}], '2026-12-24').length === 1)
ok('the numbers at the top follow the lesson', path(3).length === 6 && where({phase: 'join', unit: 2}) === 4 && where({phase: 'look', unit: 1}) === 1)
console.log(n, 'passed')
