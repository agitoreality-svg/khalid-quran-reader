// Builds memorize/ear-worker.js and memorize/quran.json. See "Memorizing" in README.md.
//   npm i --no-save @tilawa/core@3.0.0 onnxruntime-web@1.30.0 esbuild && node tools/memorize/build.mjs
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../..')
const mods = process.env.MODULES || path.join(root, 'node_modules')
await build({entryPoints: [path.join(here, 'worker.js')], bundle: true, minify: true, format: 'iife', target: 'safari16', outfile: path.join(root, 'memorize/ear-worker.js'),
  nodePaths: [mods], loader: {'.json': 'json'}, define: {'import.meta.url': 'self.location.href'},
  alias: {'onnxruntime-web/all': path.join(mods, 'onnxruntime-web/dist/ort.wasm.bundle.min.mjs')}})
// The text is copied word for word from Tilawa's reference, which is Tanzil's Uthmani text unchanged.
const { loadReferenceIndex } = await import(path.join(mods, '@tilawa/core/dist/index.js'))
const ref = loadReferenceIndex(JSON.parse(fs.readFileSync(path.join(root, 'memorize/v6/reference/ref-v6-45.json'))))
const names = JSON.parse(fs.readFileSync(path.join(here, 'surahs.json')))
const pauses = JSON.parse(fs.readFileSync(path.join(here, 'pauses.json')))   // the mushaf's pause signs, by ayah and word
const text = names.map(() => [])
ref.words.forEach((w, i) => ((text[w.surah-1][w.ayah-1] ||= []).push(ref.wordText[i] + (pauses[w.surah+':'+w.ayah]?.[w.word] || ''))))
if (ref.words.length !== 77433) throw new Error('the Quran text is not complete')
fs.writeFileSync(path.join(root, 'memorize/quran.json'), JSON.stringify({source: 'Tanzil Project, tanzil.net, Uthmani text, CC BY 3.0', surahs: names.map((n, i) => ({ar: n[0], en: n[1], text: text[i].map(a => a.join(' '))}))}))
