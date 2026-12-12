/* Alif to Ayah: the listening ear, the part that lives on the page.
 *
 *   Ear.start()                 load the model in a worker and warm it up. Safe to call many times.
 *   Ear.hear(audio, card)       what did he say? -> { verdict: 'right' | 'wrong' | 'unclear', slip, heard, ms }
 *   Ear.mic.open()              ask for the microphone once and keep it warm
 *   Ear.mic.listen(options)     wait for the child to speak and to stop; no button needed -> { audio, reason }
 *   Ear.mic.close()             let the microphone go
 *   Ear.decode(bytes)           a stored clip as 16 kHz sound, for checking the ear against the teacher's voice
 *
 * Speed is the point of the design. The model is loaded and has already run once before the first card. The
 * microphone stays open for the whole reading round, and the last few seconds of sound are always in memory, so
 * listening starts the instant a card appears and nothing is lost if the child speaks early.
 *
 * His voice is judged on this device. Nothing is sent anywhere by this file.
 */
(function () {
  'use strict';
  const here = (document.currentScript && document.currentScript.src) || new URL('ear/ear.js', document.baseURI).href;
  const BASE = here.slice(0, here.lastIndexOf('/') + 1);
  const MODELS = [BASE + 'model/tajweed-v2-int8.onnx', 'https://huggingface.co/HisnLabs/tajweed-v2/resolve/main/onnx/model-int8.onnx'];
  const SR = 16000, BLOCK = 320;

  const ear = { status: 'off', progress: 0, error: '', model: null, ms: null, onchange: null, base: BASE };
  let worker = null, starting = null, seq = 0, coreLoading = null;
  const waiting = new Map();
  const changed = () => { try { if (ear.onchange) ear.onchange(ear); } catch (e) { /* the page's business */ } };

  function loadCore() {
    if (window.EarCore) return Promise.resolve();
    if (!coreLoading) coreLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = BASE + 'ear-core.js'; s.onload = () => resolve(); s.onerror = () => { coreLoading = null; reject(new Error('could not load ear-core.js')); };
      document.head.appendChild(s);
    });
    return coreLoading;
  }

  function start(opts) {
    if (starting) return starting;
    ear.status = 'loading'; ear.error = ''; ear.progress = 0; changed();
    starting = loadCore().then(() => new Promise((resolve, reject) => {
      const fail = message => {
        ear.status = 'error'; ear.error = message; starting = null;
        if (worker) { try { worker.terminate(); } catch (e) { /* gone already */ } worker = null; }
        waiting.forEach(w => w.reject(new Error(message))); waiting.clear();
        changed(); reject(new Error(message));
      };
      try { worker = new Worker(BASE + 'ear-worker.js'); } catch (err) { fail(String(err && err.message || err)); return; }
      worker.onerror = e => fail((e && e.message) || 'the ear stopped');
      worker.onmessage = e => {
        const m = e.data;
        if (m.type === 'progress') { ear.progress = m.total ? m.loaded / m.total : 0; ear.loaded = m.loaded; changed(); }
        else if (m.type === 'ready') { ear.status = 'ready'; ear.model = m.model; ear.ms = m.ms; ear.progress = 1; changed(); resolve(ear); }
        else if (m.type === 'heard') { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); clearTimeout(w.timer); w.resolve(m.result); } }
        else if (m.type === 'error') {
          if (m.where === 'init') fail(m.message);
          else { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); clearTimeout(w.timer); w.reject(new Error(m.message)); } }
        }
      };
      const models = ((opts && opts.models) || window.__EAR_MODELS || MODELS).map(u => new URL(u, document.baseURI).href);
      worker.postMessage({ type: 'init', base: BASE, models });
    }));
    starting.catch(() => {});
    return starting;
  }

  /** audio: Float32Array at 16 kHz (it is handed over, not copied). card: { e, tanween, sukoon, shaddah }. */
  function hear(audio, card, cfg) {
    if (ear.status !== 'ready') return Promise.reject(new Error('the ear is not ready'));
    return new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => { if (waiting.delete(id)) reject(new Error('the ear took too long')); }, 12000 + Math.round(audio.length / 32));      // a long line is given longer
      waiting.set(id, { resolve, reject, timer });
      worker.postMessage({ type: 'hear', id, audio, card, cfg }, [audio.buffer]);
    });
  }

  // ------------------------------------------------------------------------------------------- sample rates
  /** Streams sound at any rate down to 16 kHz: a low-pass filter, then straight-line interpolation. */
  function makeResampler(inRate) {
    if (inRate === SR) return { push: x => x };
    const taps = 32, fc = (0.47 * SR) / inRate, h = new Float32Array(2 * taps + 1);
    let sum = 0;
    for (let i = -taps; i <= taps; i++) {
      const sinc = i === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * i) / (Math.PI * i);
      const w = 0.42 + 0.5 * Math.cos((Math.PI * i) / taps) + 0.08 * Math.cos((2 * Math.PI * i) / taps);
      h[i + taps] = sinc * w; sum += h[i + taps];
    }
    for (let i = 0; i < h.length; i++) h[i] /= sum;
    const step = inRate / SR;
    let hist = new Float32Array(2 * taps), pos = taps;        // pos: where the next output sample falls in [hist + chunk]
    const fir = (buf, c) => { let s = 0; for (let k = -taps; k <= taps; k++) s += buf[c + k] * h[k + taps]; return s; };
    return {
      push(chunk) {
        const buf = new Float32Array(hist.length + chunk.length); buf.set(hist); buf.set(chunk, hist.length);
        const out = new Float32Array(Math.ceil(chunk.length / step) + 2); let n = 0;
        while (pos + 1 + taps < buf.length) {
          const i = Math.floor(pos), f = pos - i, a = fir(buf, i);
          out[n++] = f < 1e-6 ? a : a + (fir(buf, i + 1) - a) * f;
          pos += step;
        }
        const keep = Math.min(buf.length, Math.max(2 * taps, buf.length - Math.floor(pos) + taps + 1));
        hist = buf.slice(buf.length - keep); pos -= buf.length - keep;
        return out.subarray(0, n);
      }
    };
  }

  /** A stored clip (mp3 bytes or a data: address) as 16 kHz sound. */
  async function decode(source) {
    let bytes = source;
    if (typeof source === 'string') {
      const b64 = source.includes(',') ? source.slice(source.indexOf(',') + 1) : source, bin = atob(b64);
      const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      bytes = u8.buffer;
    }
    const AC = window.AudioContext || window.webkitAudioContext, OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const dec = ctx => new Promise((resolve, reject) => { const p = ctx.decodeAudioData(bytes.slice(0), resolve, reject); if (p && p.catch) p.catch(reject); });
    let buf;
    try { buf = await dec(new OAC(1, SR, SR)); }
    catch (e) { const ctx = micCtx || new AC(); try { buf = await dec(ctx); } finally { if (ctx !== micCtx && ctx.close) ctx.close(); } }
    let x = buf.getChannelData(0);
    if (buf.numberOfChannels > 1) { const y = buf.getChannelData(1), m = new Float32Array(x.length); for (let i = 0; i < m.length; i++) m[i] = (x[i] + y[i]) / 2; x = m; }
    if (buf.sampleRate === SR) return new Float32Array(x);
    const rs = makeResampler(buf.sampleRate), a = rs.push(x), b = rs.push(new Float32Array(128));
    const out = new Float32Array(a.length + b.length); out.set(a); out.set(b, a.length);
    return out;
  }

  // ------------------------------------------------------------------------------------------- the microphone
  const RING = SR * 40;
  let stream = null, micCtx = null, tapNode = null, srcNode = null, sinkNode = null, opening = null, resampler = null;
  let ring = null, written = 0, blockSum = 0, blockN = 0, listener = null, idleTimer = null, floorAt = 0;
  const TAP = 'class EarTap extends AudioWorkletProcessor{constructor(o){super();this.size=(o.processorOptions&&o.processorOptions.size)||256;this.buf=new Float32Array(this.size);this.n=0;}' +
    'process(inputs){const ch=inputs[0]&&inputs[0][0];if(ch){for(let i=0;i<ch.length;i++){this.buf[this.n++]=ch[i];if(this.n===this.size){this.port.postMessage(this.buf.slice(0));this.n=0;}}}return true;}}' +
    'registerProcessor("ear-tap",EarTap);';

  function onSound(chunk) {
    const x = resampler ? resampler.push(chunk) : chunk;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      ring[written % RING] = v; written++;
      blockSum += v * v; blockN++;
      if (blockN === BLOCK) { const rms = Math.sqrt(blockSum / BLOCK); blockSum = 0; blockN = 0; onBlock(rms); }
    }
  }
  function copy(from, to) {
    from = Math.max(from, written - RING + BLOCK, 0); to = Math.min(to, written);
    const out = new Float32Array(Math.max(0, to - from));
    for (let i = 0; i < out.length; i++) out[i] = ring[(from + i) % RING];
    return out;
  }
  const roomLevels = [];
  function onBlock(rms) {
    mic.level = rms;
    const L = listener;
    if (!L || !L.spoke) {                                      // the room's own level, measured whenever nobody is speaking
      roomLevels.push(rms); if (roomLevels.length > 50) roomLevels.shift();
      let m = Infinity; for (let i = 0; i < roomLevels.length; i++) if (roomLevels[i] < m) m = roomLevels[i];
      mic.room = roomLevels.length >= 5 ? m : 0;
    }
    if (!L) return;
    const r = L.ep.feed(rms);
    if (L.opts.onLevel) { try { L.opts.onLevel(Math.min(1, r.level / 6), r.state); } catch (e) { /* the page's business */ } }
    if (r.state === 'speaking' && !L.spoke) { L.spoke = true; if (L.opts.onSpeech) { try { L.opts.onSpeech(); } catch (e) { /* the page's business */ } } }
    if (r.state === 'done') {
      const from = Math.max(L.base + r.start * BLOCK - 4800, floorAt), to = L.base + (r.end + 1) * BLOCK + 2400;   // 0.3 s before, 0.15 s after
      finish({ audio: copy(from, to), reason: 'speech', spokenMs: Math.round(((r.end - r.start + 1) * BLOCK * 1000) / SR), waitedMs: Math.round(performance.now() - L.t0) });
    } else if (r.state === 'timeout') finish({ audio: null, reason: 'silence', waitedMs: Math.round(performance.now() - L.t0) });
  }
  function finish(result) { const L = listener; listener = null; if (L) { clearTimeout(L.guard); L.resolve(result); } }

  const mic = {
    level: 0, room: 0,
    isOpen: () => Boolean(stream),
    isListening: () => Boolean(listener),
    /** Ask for the microphone and keep it running. Rejects with .code 'denied' | 'nomic' | 'unsupported'. */
    open() {
      clearTimeout(idleTimer);
      if (stream) return Promise.resolve();
      if (opening) return opening;
      opening = (async () => {
        await loadCore();
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const e = new Error('this browser gives no microphone'); e.code = 'unsupported'; throw e; }
        let s;
        try { s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false }); }
        catch (err) { const e = new Error(String(err && err.message || err)); e.code = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError') ? 'denied' : 'nomic'; throw e; }
        try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* older Safari */ }
        const AC = window.AudioContext || window.webkitAudioContext;
        try { micCtx = new AC({ sampleRate: SR, latencyHint: 'interactive' }); } catch (e) { micCtx = new AC(); }
        // waking the audio engine can hang on a phone when no finger has touched the page just now: do not wait on it for long
        if (micCtx.state === 'suspended') { try { await Promise.race([micCtx.resume(), new Promise(r => setTimeout(r, 800))]); } catch (e) { /* woken below */ } }
        resampler = micCtx.sampleRate === SR ? null : makeResampler(micCtx.sampleRate);
        ring = ring || new Float32Array(RING); written = 0; blockSum = 0; blockN = 0; floorAt = 0;
        srcNode = micCtx.createMediaStreamSource(s);
        sinkNode = micCtx.createGain(); sinkNode.gain.value = 0; sinkNode.connect(micCtx.destination);
        if (micCtx.audioWorklet && window.AudioWorkletNode) {
          const url = URL.createObjectURL(new Blob([TAP], { type: 'application/javascript' }));
          await micCtx.audioWorklet.addModule(url); URL.revokeObjectURL(url);
          tapNode = new AudioWorkletNode(micCtx, 'ear-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, processorOptions: { size: Math.round(micCtx.sampleRate * 0.016) } });
          tapNode.port.onmessage = e => onSound(e.data);
        } else {                                              // very old browsers
          tapNode = micCtx.createScriptProcessor(1024, 1, 1);
          tapNode.onaudioprocess = e => onSound(new Float32Array(e.inputBuffer.getChannelData(0)));
        }
        srcNode.connect(tapNode); tapNode.connect(sinkNode);
        stream = s; mic.openedAt = performance.now();
        // The microphone must really be delivering sound before anyone is asked to read. If the audio engine stays asleep,
        // say so (the lesson then goes on the old way) instead of leaving the child in front of a microphone that hears nothing.
        for (const t0 = performance.now(); written === 0 && performance.now() - t0 < 3000;) {
          if (micCtx && micCtx.state === 'suspended') { try { micCtx.resume().catch(() => {}); } catch (e) { /* tried */ } }
          await new Promise(r => setTimeout(r, 50));
        }
        if (written === 0) { mic.close(); const e = new Error('the microphone gave no sound'); e.code = 'silent'; throw e; }
      })();
      const done = () => { opening = null; };
      opening.then(done, done);
      return opening;
    },
    /** Sound before this moment is never judged (call it when the app's own voice stops). */
    mark() { floorAt = written; },
    /** Where the recording stands now, and everything heard since an earlier point (kept for 40 seconds). */
    pos() { return written; },
    grab(from) { return stream ? copy(from, written) : new Float32Array(0); },
    /**
     * Wait for the child to speak, then for him to stop. Options: endMs (pause that ends it), maxMs, waitMs (give up
     * if nothing is said), onLevel(level 0..1, state), onSpeech().
     * Resolves { audio | null, reason: 'speech' | 'silence' | 'cancelled' | 'closed' }.
     */
    listen(opts) {
      clearTimeout(idleTimer);
      if (listener) finish({ audio: null, reason: 'cancelled' });
      if (!stream) return Promise.resolve({ audio: null, reason: 'closed' });
      if (micCtx.state === 'suspended' && micCtx.resume) micCtx.resume().catch(() => {});
      return new Promise(resolve => {
        const o = opts || {};
        const base = written - blockN;                         // the start of the block now filling
        listener = { resolve, opts: o, base, t0: performance.now(), spoke: false, ep: window.EarCore.makeEndpointer({ endMs: o.endMs || 420, maxMs: o.maxMs || 6000, waitMs: o.waitMs || 7000, minMs: o.minMs || 90, noise: mic.room || 0 }) };
        if (base < floorAt) floorAt = Math.max(floorAt, 0);
        // If the phone stops sending sound (a call comes in, the audio engine is taken away), no pause can ever be heard:
        // give the turn back by the clock instead of waiting for ever.
        const L = listener;
        L.guard = setTimeout(() => { if (listener === L) finish({ audio: null, reason: 'silence', waitedMs: Math.round(performance.now() - L.t0) }); }, (o.waitMs || 7000) + (o.maxMs || 6000) + 1500);
      });
    },
    cancel() { if (listener) finish({ audio: null, reason: 'cancelled' }); },
    /** Close after a while with nothing to do, so the microphone is never left on by accident. */
    idle(ms) { clearTimeout(idleTimer); idleTimer = setTimeout(() => mic.close(), ms === undefined ? 20000 : ms); },
    close() {
      clearTimeout(idleTimer);
      if (listener) finish({ audio: null, reason: 'closed' });
      try { if (tapNode) { if (tapNode.port) tapNode.port.onmessage = null; tapNode.onaudioprocess = null; tapNode.disconnect(); } } catch (e) { /* closing anyway */ }
      try { if (srcNode) srcNode.disconnect(); if (sinkNode) sinkNode.disconnect(); } catch (e) { /* closing anyway */ }
      try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (e) { /* closing anyway */ }
      try { if (micCtx && micCtx.close) micCtx.close(); } catch (e) { /* closing anyway */ }
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* older Safari */ }
      stream = null; micCtx = null; tapNode = null; srcNode = null; sinkNode = null; resampler = null; mic.level = 0;
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden && stream) mic.close(); });
  window.addEventListener('pagehide', () => { if (stream) mic.close(); });

  ear.start = start; ear.hear = hear; ear.mic = mic; ear.decode = decode; ear.makeResampler = makeResampler; ear.loadCore = loadCore;
  ear.supported = () => Boolean(window.Worker && window.WebAssembly && (window.AudioContext || window.webkitAudioContext) && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  window.Ear = ear;
})();
