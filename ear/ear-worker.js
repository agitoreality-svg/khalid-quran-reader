/* Alif to Ayah: the listening ear, part 2 of 2: the model, off the main thread.
 *
 * This worker loads the speech model once, keeps it warm, and answers "what did he say?" for a short clip.
 * The page never waits on it: the microphone, the animation and the buttons stay on the main thread.
 *
 * Messages in:  { type: 'init', base, models: [url...], cfg }
 *               { type: 'hear', id, audio: Float32Array (16 kHz), card: { e, ... }, cfg }
 * Messages out: { type: 'progress', loaded, total }      while the model downloads
 *               { type: 'ready', model, ms }             once it has run its first clip
 *               { type: 'heard', id, result }            the verdict (see EarCore.judge), with timings
 *               { type: 'error', id?, where, message }
 */
/* global EarCore, ort */
'use strict';
let session = null, modelInfo = null, busy = Promise.resolve();
const CACHE = 'alif-ear-model-v1';

async function fetchModel(urls, fresh) {
  let lastErr = null;
  const store = (typeof caches !== 'undefined') ? await caches.open(CACHE).catch(() => null) : null;
  if (store && !fresh) for (const url of urls) {       // a copy kept from last time, from any of the addresses: no request at all
    try {
      const hit = await store.match(url);
      if (hit) { const buf = await hit.arrayBuffer(); if (buf.byteLength > 100000) return { url, buf, cached: true }; }
    } catch (err) { lastErr = err; }
  }
  for (const url of urls) {
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) { lastErr = new Error(url + ' answered ' + res.status); continue; }
      const type = res.headers.get('content-type') || '';
      if (type.includes('text/html')) { lastErr = new Error(url + ' is not a model file'); continue; }
      const total = Number(res.headers.get('content-length')) || 0;
      let buf;
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader(), parts = []; let loaded = 0, lastTold = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value); loaded += value.length;
          if (loaded - lastTold > 262144) { lastTold = loaded; postMessage({ type: 'progress', loaded, total }); }
        }
        const all = new Uint8Array(loaded); let o = 0;
        for (const p of parts) { all.set(p, o); o += p.length; }
        buf = all.buffer;
      } else buf = await res.arrayBuffer();
      if (buf.byteLength < 100000) { lastErr = new Error(url + ' is too small to be the model'); continue; }
      if (store) store.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
      return { url, buf, cached: false };
    } catch (err) { lastErr = err; }
  }
  throw lastErr || new Error('no model address given');
}

async function run(audio) {
  const t0 = performance.now();
  const { mel, frames } = EarCore.logMel(audio);
  if (!frames) return { lp: new Float32Array(0), T: 0, V: 43, ms: { mel: 0, model: 0 } };
  const t1 = performance.now();
  const out = await session.run({ mel: new ort.Tensor('float32', mel, [1, 80, frames]), riwaya: new ort.Tensor('int64', BigInt64Array.from([0n]), [1]) });
  const first = out.logprobs || out[Object.keys(out)[0]];
  const t2 = performance.now();
  return { lp: first.data, T: first.dims[1], V: first.dims[2], ms: { mel: Math.round(t1 - t0), model: Math.round(t2 - t1) } };
}

async function init(msg) {
  const t0 = performance.now();
  importScripts(msg.base + 'ear-core.js', msg.base + 'ort/ort.wasm.min.js');
  ort.env.wasm.wasmPaths = msg.base + 'ort/';
  ort.env.wasm.numThreads = 1;                       // the page is not cross-origin isolated, so one thread is what there is
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  let got = await fetchModel(msg.models);
  const t1 = performance.now();
  const open = async g => { const s = await ort.InferenceSession.create(g.buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    if (!s.inputNames.includes('mel')) throw new Error('this file is not the reading model (no "mel" input)'); return s; };
  try { session = await open(got); }
  catch (err) {                                      // a kept copy that no longer opens: throw it away and fetch the model again, once
    if (!got.cached) throw err;
    try { const store = await caches.open(CACHE); for (const u of msg.models) await store.delete(u); } catch (e) { /* fetched again anyway */ }
    got = await fetchModel(msg.models, true);
    session = await open(got);
  }
  const t2 = performance.now();
  await run(new Float32Array(16000));                // the first run is the slow one: do it now, not when the child speaks
  const warm = await run(new Float32Array(24000));
  modelInfo = { url: got.url, bytes: got.buf.byteLength, cached: got.cached, tag: got.buf.byteLength + ':' + got.url.split('/').slice(-1)[0] };
  postMessage({ type: 'ready', model: modelInfo, ms: { download: Math.round(t1 - t0), load: Math.round(t2 - t1), warm: warm.ms.model + warm.ms.mel } });
}

onmessage = e => {
  const msg = e.data;
  busy = busy.then(async () => {
    try {
      if (msg.type === 'init') { await init(msg); return; }
      if (!session) throw new Error('the ear is not ready');
      if (msg.type === 'hear') {
        const r = await run(msg.audio), t0 = performance.now();
        const result = EarCore.judge(r.lp, r.T, r.V, msg.card, msg.cfg);
        result.ms = { mel: r.ms.mel, model: r.ms.model, judge: Math.round(performance.now() - t0) };
        result.seconds = msg.audio.length / 16000;
        postMessage({ type: 'heard', id: msg.id, result });
      }
    } catch (err) {
      postMessage({ type: 'error', id: msg.id, where: msg.type, message: String(err && err.message || err) });
    }
  });
};
