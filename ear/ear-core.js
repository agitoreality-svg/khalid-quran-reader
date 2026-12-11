/* Alif to Ayah: the listening ear, part 1 of 2: the arithmetic.
 *
 * Nothing here touches the microphone, the network or the page. It turns 16 kHz sound into the picture the model
 * reads (a log-mel spectrogram, the same one the model was trained on), reads the model's answer, and decides
 * what the child said: the card, a named slip (a different vowel, a short sound held long...), or "not sure".
 *
 * The model writes what it hears in a phonetic script of 42 symbols. tools/ear_script.py writes every card in the
 * same script at build time, so judging is a comparison between two short strings, weighed by how sure the model is.
 *
 * Loaded by ear-worker.js in the browser and by the tests under Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EarCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------------------------------------- the alphabet
  const LONG_A = 'ا', LONG_I = 'ۦ', LONG_U = 'ۥ';
  const FATHA = 'َ', DAMMA = 'ُ', KASRA = 'ِ';
  const SYMBOLS = Array.from('ءبتثجحخدذرزسشصضطظعغفقكلمنهوي').concat([LONG_A, LONG_I, LONG_U, FATHA, DAMMA, KASRA,
    '۪', 'ـ', 'ٲ', 'ڇ', 'ں', '۾', 'ۜ', 'ؙ']);
  const ID = {}; SYMBOLS.forEach((s, i) => { ID[s] = i + 1; });           // 0 is the blank
  const QALQALAH_MARK = 'ڇ', SAKT = 'ۜ';
  // symbols the model may write for the same sound a card writes plainly
  const SAME_AS = { 'ں': 'ن', '۾': 'م', '۪': FATHA, 'ـ': LONG_A, 'ٲ': 'ء', 'ؙ': DAMMA };
  const ALSO = { 'ن': ['ں'], 'م': ['۾'], [FATHA]: ['۪'], [LONG_A]: ['ـ'], 'ء': ['ٲ'], [DAMMA]: ['ؙ'] };
  const VOWELS = FATHA + KASRA + DAMMA, LONGS = LONG_A + LONG_I + LONG_U;
  const LONG_OF = { [FATHA]: LONG_A, [KASRA]: LONG_I, [DAMMA]: LONG_U };
  const QALQALAH = 'قطبجد';
  // letters a young reader mixes up, by ear or by shape
  const LOOK_ALIKE = {
    'ح': 'هخ', 'ه': 'ح', 'خ': 'حغ', 'غ': 'خ', 'ع': 'ء', 'ء': 'ع', 'ص': 'س', 'س': 'صث', 'ث': 'سف', 'ف': 'ث', 'ط': 'ت', 'ت': 'ط',
    'ض': 'دظ', 'د': 'ض', 'ظ': 'ذزض', 'ذ': 'زظ', 'ز': 'ذظ', 'ق': 'ك', 'ك': 'ق', 'ب': 'ت', 'ن': 'م', 'م': 'ن', 'ر': 'ل', 'ل': 'ر', 'ش': 'س', 'ج': 'ش'
  };

  // ------------------------------------------------------------------------------------------- sound -> log-mel
  // Whisper's 80-bin log-mel exactly as faster-whisper computes it: 25 ms Hann window, 10 ms hop, 400-point DFT.
  const N_FFT = 400, HOP = 160, N_MELS = 80, N_BINS = 201, SR = 16000, LEAD = 6400; // LEAD: 0.4 s of silence each side, as in training
  let melFilters = null, hann = null, cosT = null, sinT = null;

  function buildTables() {
    hann = new Float32Array(N_FFT);
    for (let n = 0; n < N_FFT; n++) hann[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT);
    // the DFT of a real frame, using its mirror symmetry: sums run over half the frame
    cosT = new Float32Array(N_BINS * (N_FFT / 2 + 1)); sinT = new Float32Array(N_BINS * (N_FFT / 2 + 1));
    for (let k = 0; k < N_BINS; k++) for (let n = 0; n <= N_FFT / 2; n++) {
      cosT[k * (N_FFT / 2 + 1) + n] = Math.cos((2 * Math.PI * k * n) / N_FFT);
      sinT[k * (N_FFT / 2 + 1) + n] = Math.sin((2 * Math.PI * k * n) / N_FFT);
    }
    // Slaney-style mel filters, as in librosa and faster-whisper
    const fftFreqs = new Float64Array(N_BINS); for (let i = 0; i < N_BINS; i++) fftFreqs[i] = (i * SR) / N_FFT;
    const minMel = 0, maxMel = 45.245640471924965, fSp = 200 / 3, minLogHz = 1000, minLogMel = minLogHz / fSp, logstep = Math.log(6.4) / 27;
    const melPts = new Float64Array(N_MELS + 2);
    for (let i = 0; i < N_MELS + 2; i++) {
      const m = minMel + ((maxMel - minMel) * i) / (N_MELS + 1);
      melPts[i] = m >= minLogMel ? minLogHz * Math.exp(logstep * (m - minLogMel)) : fSp * m;
    }
    melFilters = new Float32Array(N_MELS * N_BINS);
    for (let m = 0; m < N_MELS; m++) {
      const f0 = melPts[m], f1 = melPts[m + 1], f2 = melPts[m + 2], enorm = 2 / (f2 - f0);
      for (let k = 0; k < N_BINS; k++) {
        const lower = (fftFreqs[k] - f0) / (f1 - f0), upper = (f2 - fftFreqs[k]) / (f2 - f1);
        melFilters[m * N_BINS + k] = Math.max(0, Math.min(lower, upper)) * enorm;
      }
    }
  }

  /** audio: Float32Array at 16 kHz. Returns { mel: Float32Array(80 * frames) row-major [mel][frame], frames } with an even number of frames. */
  function logMel(audio, lead) {
    if (!melFilters) buildTables();
    const pad = lead === undefined ? LEAD : lead, len = audio.length + 2 * pad;
    let frames = Math.min(3000, Math.floor(len / HOP)); frames -= frames % 2;
    if (frames < 2) return { mel: new Float32Array(0), frames: 0 };
    const half = N_FFT / 2, W = half + 1, mel = new Float32Array(N_MELS * frames);
    const frame = new Float32Array(N_FFT), even = new Float32Array(W), odd = new Float32Array(W), power = new Float32Array(N_BINS);
    // sample i of the padded signal, with the reflect padding of a centred STFT
    const at = i => { let j = i - half; if (j < 0) j = -j; else if (j >= len) j = 2 * (len - 1) - j; j -= pad; return j >= 0 && j < audio.length ? audio[j] : 0; };
    let peak = -Infinity;
    for (let t = 0; t < frames; t++) {
      const start = t * HOP;
      let energy = 0;
      for (let n = 0; n < N_FFT; n++) { const v = at(start + n) * hann[n]; frame[n] = v; energy += v * v; }
      if (energy === 0) { for (let m = 0; m < N_MELS; m++) mel[m * frames + t] = -10; if (peak < -10) peak = -10; continue; }
      even[0] = frame[0]; odd[0] = 0; even[half] = frame[half]; odd[half] = 0;
      for (let n = 1; n < half; n++) { even[n] = frame[n] + frame[N_FFT - n]; odd[n] = frame[n] - frame[N_FFT - n]; }
      for (let k = 0; k < N_BINS; k++) {
        let re = 0, im = 0; const o = k * W;
        for (let n = 0; n < W; n++) { re += even[n] * cosT[o + n]; im += odd[n] * sinT[o + n]; }
        power[k] = re * re + im * im;
      }
      for (let m = 0; m < N_MELS; m++) {
        let s = 0; const o = m * N_BINS;
        for (let k = 0; k < N_BINS; k++) { const w = melFilters[o + k]; if (w !== 0) s += w * power[k]; }
        const v = Math.log10(s < 1e-10 ? 1e-10 : s);
        mel[m * frames + t] = v; if (v > peak) peak = v;
      }
    }
    const floor = peak - 8;
    for (let i = 0; i < mel.length; i++) mel[i] = ((mel[i] < floor ? floor : mel[i]) + 4) / 4;
    return { mel, frames };
  }

  // ------------------------------------------------------------------------------------------- reading the model
  /** Best path: the symbols the model is surest of, each with its probability and frame. */
  function greedy(lp, T, V) {
    const syms = [], probs = [], frames = [];
    let prev = 0;
    for (let t = 0; t < T; t++) {
      let best = 0, bv = -Infinity; const o = t * V;
      for (let v = 0; v < V; v++) if (lp[o + v] > bv) { bv = lp[o + v]; best = v; }
      if (best !== prev && best !== 0) { syms.push(SYMBOLS[best - 1]); probs.push(Math.exp(bv)); frames.push(t); }
      else if (best !== 0 && best === prev && probs.length && Math.exp(bv) > probs[probs.length - 1]) probs[probs.length - 1] = Math.exp(bv);
      prev = best;
    }
    return { syms, probs, frames };
  }

  /** The same sounds written one way: recitation marks dropped, twin symbols merged, a long vowel written once. */
  function plain(syms) {
    const out = [], src = [];
    for (let i = 0; i < syms.length; i++) {
      let s = syms[i];
      if (s === QALQALAH_MARK || s === SAKT) continue;
      s = SAME_AS[s] || s;
      if (LONGS.includes(s) && out.length && out[out.length - 1] === s) continue;
      out.push(s); src.push(i);
    }
    return { syms: out, src };
  }

  /** A card's script as places the model may fill: each place is a set of symbols; some places may be skipped. */
  function lattice(script) {
    const places = [];
    const chars = Array.from(script);
    for (let i = 0; i < chars.length; i++) {
      const s = chars[i], ids = [ID[s]].concat((ALSO[s] || []).map(x => ID[x]));
      if (LONGS.includes(s)) {
        if (i && chars[i - 1] === s) continue;                    // counts after the first are added below
        places.push({ ids, opt: false, sym: s, at: i });
        for (let c = 0; c < 3; c++) places.push({ ids, opt: true, chain: true, sym: s, at: i }); // held for two, three or four counts
        continue;
      }
      places.push({ ids, opt: false, sym: s, at: i });
      const next = chars[i + 1];
      if (QALQALAH.includes(s) && (next === undefined || !VOWELS.includes(next)) && next !== s) places.push({ ids: [ID[QALQALAH_MARK]], opt: true, sym: QALQALAH_MARK, at: i });
    }
    return places;
  }

  const NEG = -1e30;
  function lse(a, b) { if (a < -1e29) return b; if (b < -1e29) return a; return a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)); }

  /** log P(the child said this script | sound), summed over every timing: the CTC forward pass over the lattice. */
  function score(lp, T, V, places) {
    const L = places.length;
    if (!L) { let s = 0; for (let t = 0; t < T; t++) s += lp[t * V]; return s; }
    // preds[i]: the places a path may come from to enter place i (skipping optional ones)
    const preds = [], startOk = [], endOk = new Array(L).fill(false);
    for (let i = 0; i < L; i++) {
      const p = []; let j = i - 1;
      if (places[i].chain) { p.push(j); preds.push(p); startOk.push(false); continue; }   // one more count: only after the count before it
      while (j >= 0) { p.push(j); if (!places[j].opt) break; j--; }
      preds.push(p); startOk.push(j < 0);
    }
    for (let i = L - 1; i >= 0; i--) { endOk[i] = true; if (!places[i].opt) break; }
    const allOpt = places.every(p => p.opt);
    const emit = (t, pl) => { let e = NEG; for (let q = 0; q < pl.ids.length; q++) e = lse(e, lp[t * V + pl.ids[q]]); return e; };
    let aL = new Float64Array(L).fill(NEG), aB = new Float64Array(L).fill(NEG), nL = new Float64Array(L), nB = new Float64Array(L);
    let b0 = lp[0];                                              // blank before anything
    for (let i = 0; i < L; i++) if (startOk[i]) aL[i] = emit(0, places[i]);
    for (let t = 1; t < T; t++) {
      const blank = lp[t * V];
      for (let i = 0; i < L; i++) {
        let a = aL[i];                                           // stay on the symbol
        if (startOk[i]) a = lse(a, b0);                          // first symbol after the opening silence
        const p = preds[i];
        for (let q = 0; q < p.length; q++) {
          const j = p[q];
          a = lse(a, aB[j]);                                     // from the silence after an earlier symbol
          if (places[j].sym !== places[i].sym) a = lse(a, aL[j]); // straight from a different symbol
        }
        nL[i] = a + emit(t, places[i]);
        nB[i] = lse(aB[i], aL[i]) + blank;
      }
      b0 += blank;
      const sL = aL; aL = nL; nL = sL; const sB = aB; aB = nB; nB = sB;
    }
    let total = allOpt ? b0 : NEG;
    for (let i = 0; i < L; i++) if (endOk[i]) total = lse(total, lse(aL[i], aB[i]));
    return total;
  }

  // ------------------------------------------------------------------------------------------- the slips a child makes
  /** Every one-step misreading of a script worth testing for: [{ script, slip: { type, at, from, to } }]. `at` indexes the script. */
  function slips(script, opts) {
    const c = Array.from(script), out = [], seen = new Set([script]);
    const add = (arr, slip) => { const s = arr.join(''); if (!seen.has(s) && s) { seen.add(s); out.push({ script: s, slip }); } };
    const o = opts || {};
    for (let i = 0; i < c.length; i++) {
      const s = c[i];
      if (VOWELS.includes(s)) {
        const longRun = []; for (let j = i + 1; j < c.length && c[j] === LONG_OF[s]; j++) longRun.push(j);
        for (const v of VOWELS) {                                 // another vowel on this letter
          if (v === s) continue;
          const a = c.slice(); a[i] = v; longRun.forEach(j => { a[j] = LONG_OF[v]; });
          add(a, { type: 'vowel', at: i, from: s, to: v });
        }
        if (longRun.length) { const a = c.slice(); a.splice(i + 1, longRun.length); add(a, { type: 'short', at: i }); }  // a long vowel said short
        else if (!(LONGS.includes(c[i + 1]))) {                    // a short vowel held long
          const a = c.slice(); a.splice(i + 1, 0, LONG_OF[s], LONG_OF[s]); add(a, { type: 'long', at: i });
        }
        if (i === c.length - 1) { const a = c.slice(); a.push('ن'); add(a, { type: 'addn', at: i }); }            // tanween where there is none
        if (i === c.length - 2 && c[i + 1] === 'ن' && o.tanween) { const a = c.slice(0, -1); add(a, { type: 'dropn', at: i }); } // tanween not said
      } else if (!LONGS.includes(s)) {
        const doubled = c[i + 1] === s, afterDouble = i && c[i - 1] === s;
        if (doubled) { const a = c.slice(); a.splice(i, 1); add(a, { type: 'single', at: i }); }                  // a doubled letter said once
        if (!doubled && !afterDouble && o.shaddah && i && VOWELS.includes(c[i - 1]) && VOWELS.includes(c[i + 1] || '')) { const a = c.slice(); a.splice(i, 0, s); add(a, { type: 'double', at: i }); }
        if (!afterDouble) for (const x of (LOOK_ALIKE[s] || '')) {  // a look-alike or sound-alike letter
          const a = c.slice(); a[i] = x; if (doubled) a[i + 1] = x;
          add(a, { type: 'letter', at: i, from: s, to: x });
        }
        const next = c[i + 1];
        if ((next === undefined || (!VOWELS.includes(next) && next !== s)) && !afterDouble || (afterDouble && (next === undefined || !VOWELS.includes(next)))) {
          if (o.sukoon) for (const v of VOWELS) { const a = c.slice(); a.splice(i + 1, 0, v); add(a, { type: 'vowelled', at: i, to: v }); } // a vowel where the letter is still
        }
      }
    }
    return out.slice(0, o.max || 80);
  }

  // ------------------------------------------------------------------------------------------- the verdict
  const DEFAULTS = {
    rightPost: 0.80,       // the card must hold this share of belief against its slips
    rightSolo: 0.97,       // ...or this much when the plain reading differs in a detail
    wrongPost: 0.90,       // a slip must hold this much before the child is told
    wrongProb: 0.60,       // and every symbol of what was heard must be at least this sure
    otherProb: 0.80,       // for "you said a different sound altogether", surer still
    minProb: 0.35          // below this on any symbol, nothing is claimed
  };

  function sameSyms(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  /**
   * lp: Float32Array(T * V) of log-probabilities; card: { e: script, tanween, sukoon, shaddah } (flags widen the slips tested).
   * Returns { verdict: 'right' | 'wrong' | 'unclear', why, slip, heard, post, minProb, sure }.
   */
  function judge(lp, T, V, card, cfg) {
    const c = Object.assign({}, DEFAULTS, cfg || {});
    const g = greedy(lp, T, V), heard = plain(g.syms), want = plain(Array.from(card.e));
    let minProb = 1; heard.src.forEach(i => { if (g.probs[i] < minProb) minProb = g.probs[i]; });
    const base = { heard: heard.syms.join(''), raw: g.syms.join(''), minProb: heard.syms.length ? minProb : 0, frames: T };
    if (!heard.syms.length) return Object.assign(base, { verdict: 'unclear', why: 'silence', post: 0 });
    const cands = [{ script: card.e, slip: null }].concat(slips(card.e, card));
    const matchesHeard = cands.findIndex(x => sameSyms(plain(Array.from(x.script)).syms, heard.syms));
    if (matchesHeard < 0) cands.push({ script: g.syms.join(''), slip: { type: 'other' } });   // something else altogether
    const sc = cands.map(x => score(lp, T, V, lattice(x.script)));
    let top = 0, z = NEG; for (let i = 0; i < sc.length; i++) { z = lse(z, sc[i]); if (sc[i] > sc[top]) top = i; }
    const post = sc.map(s => Math.exp(s - z));
    base.post = post[0]; base.top = cands[top].script; base.topPost = post[top];
    const exact = sameSyms(want.syms, heard.syms);
    if (top === 0 && ((exact && post[0] >= c.rightPost && minProb >= c.minProb) || post[0] >= c.rightSolo)) return Object.assign(base, { verdict: 'right', sure: post[0] });
    if (top !== 0 && cands[top].slip.type !== 'other' && post[top] >= c.wrongPost && matchesHeard === top && minProb >= c.wrongProb) {
      return Object.assign(base, { verdict: 'wrong', slip: cands[top].slip, said: cands[top].script, sure: post[top] });
    }
    if (top !== 0 && cands[top].slip.type === 'other' && post[top] >= c.wrongPost && post[0] < 0.02 && minProb >= c.otherProb) {
      return Object.assign(base, { verdict: 'wrong', slip: { type: 'other' }, said: heard.syms.join(''), sure: post[top] });
    }
    return Object.assign(base, { verdict: 'unclear', why: minProb < c.minProb ? 'faint' : top === 0 ? 'unsure' : 'mixed' });
  }

  // ------------------------------------------------------------------------------------------- when the child has finished speaking
  /**
   * A small voice detector fed with 20 ms blocks. It keeps a running idea of the room's noise, marks where speech
   * began, and says "done" after a pause. Used by the page so that no button is needed to stop.
   */
  function makeEndpointer(o) {
    const opt = Object.assign({ block: 320, startBlocks: 3, endMs: 420, minMs: 90, maxMs: 6000, waitMs: 6000, noise: 0 }, o || {});      // minMs: a brisk single syllable is barely 0.1 s
    const recent = [];                       // the last 0.8 s of levels before speech: the quietest of them is the room
    let floor = opt.noise || 0, started = -1, lastLoud = -1, n = 0, loudRun = 0, peak = 0;
    const blockMs = (opt.block / SR) * 1000;
    const threshold = () => Math.max(0.010, floor * 3);
    return {
      /** rms of one block -> { state: 'waiting' | 'speaking' | 'done' | 'timeout', level, start, end } (block indexes) */
      feed(rms) {
        if (started < 0) {
          recent.push(rms); if (recent.length > 40) recent.shift();
          if (recent.length >= 5 || !opt.noise) { let m = Infinity; for (let i = 0; i < recent.length; i++) if (recent[i] < m) m = recent[i]; floor = opt.noise && recent.length < 5 ? opt.noise : m; }
          const thr = threshold(), loud = rms > thr && (recent.length >= 5 || opt.noise > 0);
          if (loud) { loudRun++; if (loudRun >= opt.startBlocks) { started = n - loudRun + 1; lastLoud = n; peak = rms; } } else loudRun = 0;
          n++;
          if (started < 0 && n * blockMs > opt.waitMs) return { state: 'timeout', level: rms / thr };
          return { state: started < 0 ? 'waiting' : 'speaking', level: rms / thr, start: started };
        }
        const thr = threshold();
        if (rms > peak) peak = rms;
        if (rms > Math.max(thr, peak * 0.06)) lastLoud = n;
        n++;
        const spoken = (lastLoud - started + 1) * blockMs, quiet = (n - 1 - lastLoud) * blockMs;
        if ((quiet >= opt.endMs && spoken >= opt.minMs) || (n - started) * blockMs >= opt.maxMs) return { state: 'done', level: rms / thr, start: started, end: lastLoud };
        if (quiet >= opt.endMs && spoken < opt.minMs) { started = -1; loudRun = 0; peak = 0; recent.length = 0; }      // a click or a cough: keep waiting
        return { state: started < 0 ? 'waiting' : 'speaking', level: rms / thr, start: started };
      },
      get noise() { return floor; }
    };
  }

  /** The last thing said in a stretch of sound (used at the gate, where the parent taps after the child reads). Null if nothing was. */
  function lastUtterance(audio) {
    const B = 320, n = Math.floor(audio.length / B);
    if (n < 6) return null;
    const rms = new Float32Array(n);
    for (let b = 0; b < n; b++) { let s = 0; for (let i = 0; i < B; i++) { const v = audio[b * B + i]; s += v * v; } rms[b] = Math.sqrt(s / B); }
    const sorted = Float32Array.from(rms).sort(), thr = Math.max(0.012, sorted[Math.floor(n * 0.2)] * 3.2);
    let end = -1, start = -1, gap = 0, loud = 0;
    for (let b = n - 1; b >= 0; b--) {
      if (rms[b] > thr) { if (end < 0) end = b; start = b; gap = 0; loud++; }
      else if (end >= 0) { gap++; if (gap > 12) { if (loud >= 6) break; end = -1; start = -1; loud = 0; gap = 0; } }
    }
    if (end < 0 || loud < 6) return null;
    return audio.slice(Math.max(0, start * B - 4800), Math.min(audio.length, (end + 1) * B + 2400));
  }

  /** A phonetic script written back in ordinary letters and marks, to show what was heard: ب َ ا ا -> بَا */
  function spell(script) {
    const c = Array.from(script); let out = '';
    for (let i = 0; i < c.length; i++) {
      const s = c[i];
      if (VOWELS.includes(s)) continue;
      if (LONGS.includes(s)) { if (i && c[i - 1] === s) continue; out += s === LONG_A ? 'ا' : s === LONG_I ? 'ي' : 'و'; continue; }
      let mark = '';
      if (c[i + 1] === s) { mark += '\u0651'; i++; }
      const v = c[i + 1];
      if (VOWELS.includes(v)) mark = v + mark; else if (!mark) mark = '\u0652';
      // a hamza that opens the word sits on an alif, the way the book writes it
      out += (s === '\u0621' && !out && VOWELS.includes(v) ? (v === '\u0650' ? '\u0625' : '\u0623') : s) + mark;
    }
    return out;
  }

  return { SYMBOLS, ID, SR, LEAD, HOP, N_MELS, logMel, greedy, plain, lattice, score, slips, judge, makeEndpointer, lastUtterance, spell, DEFAULTS, LOOK_ALIKE, VOWELS, LONGS, LONG_OF };
});
