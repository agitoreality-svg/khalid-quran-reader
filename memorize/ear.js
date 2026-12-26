// The phone's side of listening: the microphone, and the line to the worker that does the hearing.
let worker, state = 'off', part = 0, why = '', take = 0, watch = null, wanted = null
const tell = new Set()
export const ear = {
  get state() { return state }, get part() { return part }, get why() { return why },
  onchange(f) { tell.add(f) },
  /** off -> loading -> ready | failed. Downloads once, then opens from the phone. */
  load() {
    if (state === 'ready') return Promise.resolve(true)
    if (wanted) return wanted
    state = 'loading'; part = 0; why = ''; say()
    wanted = new Promise(done => {
      try { worker = new Worker('memorize/ear-worker.js') } catch (e) { return stop(String(e), done) }
      worker.onerror = e => { stop(e.message || 'worker', done) }
      worker.onmessage = ({data: m}) => {
        if (m.t === 'loading') { part = Math.min(.99, m.part); say() }
        else if (m.t === 'warming') { part = 1; say() }
        else if (m.t === 'ready') { state = 'ready'; try { localStorage.setItem('alif.hifz.ear', '1') } catch {} say(); done(true) }
        else if (m.t === 'fail' && m.at === 'load') stop(m.why, done)
        else if (watch && m.id === take) watch(m)
      }
      worker.postMessage({t: 'load'})
    })
    navigator.storage?.persist?.().catch(() => {})
    return wanted
  },
  /** `more`: another part follows, so keep hearing her. `carry`: begin with what she said since the last part. */
  begin(words, vowels, f, {more = false, carry = false} = {}) { take++; watch = f; this.more = more; worker.postMessage({t: 'begin', id: take, words, vowels, more, carry}); mic.on = true },
  finish() { if (!this.more) mic.on = false; worker.postMessage({t: 'finish', id: take}) },
  drop() { mic.on = false; if (worker && watch) worker.postMessage({t: 'drop', id: take}); watch = null; take++ }
}
function stop(e, done) { state = 'failed'; why = e; wanted = null; worker?.terminate(); worker = null; say(); done(false) }
const say = () => tell.forEach(f => f())

const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0 }
  process(i) { const c = i[0] && i[0][0]; if (c) for (let k = 0; k < c.length; k++) { this.b[this.n++] = c[k]; if (this.n === 4096) { this.port.postMessage(this.b.slice(0)); this.n = 0 } } return true }
})`
let ctx, stream, node, opening = null
export const mic = {
  on: false, level: null,
  get open() { return !!stream?.getAudioTracks().some(t => t.readyState === 'live') && ctx?.state === 'running' },
  /** Call inside a tap: iPhones only start sound from one. */
  start() {
    if (this.open) return Promise.resolve()
    if (opening) return opening
    if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(Object.assign(new Error('no microphone'), {name: 'NotFoundError'}))
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record' } catch {}
    this.close()
    ctx = new (window.AudioContext || window.webkitAudioContext)(); ctx.resume().catch(() => {})
    const asked = navigator.mediaDevices.getUserMedia({audio: {channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false}})
    return opening = (async () => {
      try {
        stream = await asked
        const url = URL.createObjectURL(new Blob([TAP], {type: 'application/javascript'}))
        await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url)
        if (ctx.state !== 'running') await ctx.resume()
        node = new AudioWorkletNode(ctx, 'tap')
        node.port.onmessage = ({data}) => {
          let s = 0; for (let i = 0; i < data.length; i += 4) s += data[i] * data[i]
          this.level?.(Math.min(1, Math.sqrt(s / data.length * 4) * 9))
          if (this.on) worker?.postMessage({t: 'audio', id: take, pcm: data, rate: ctx.sampleRate}, [data.buffer])
        }
        const mute = ctx.createGain(); mute.gain.value = 0
        ctx.createMediaStreamSource(stream).connect(node); node.connect(mute).connect(ctx.destination)
      } catch (e) { this.close(); throw e } finally { opening = null }
    })()
  },
  close() { this.on = false; stream?.getTracks().forEach(t => t.stop()); node?.disconnect(); ctx?.close().catch(() => {}); stream = node = ctx = null
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto' } catch {} }
}
/** A small sound for a clean recitation. */
export function chime() {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  for (const [f, at] of [[587.3, 0], [880, .11]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f
    g.gain.setValueAtTime(0, t+at); g.gain.linearRampToValueAtTime(.09, t+at+.02); g.gain.exponentialRampToValueAtTime(.0008, t+at+.6); o.connect(g).connect(ctx.destination); o.start(t+at); o.stop(t+at+.65) }
}
// ---- the reciter: Sheikh Mahmoud Khalil al-Husary, ayah by ayah
const three = n => String(n).padStart(3, '0')
const FROM = [(s, a) => `https://everyayah.com/data/Husary_128kbps/${three(s)}${three(a)}.mp3`, (s, a, n) => `https://cdn.islamic.network/quran/audio/128/ar.husary/${n}.mp3`]
let voice = null
export const reciter = {
  get playing() { return !!voice },
  stop() { if (voice) { voice.pause(); voice = null } },
  /** Plays a list of [surah, ayah, number in the whole Quran]. Resolves true when it was heard to the end. */
  async play(list, at) {
    this.stop()
    const a = voice = new Audio(); a.preload = 'auto'
    for (const x of list) {
      at?.(x[1]); let heard = false
      for (const f of FROM) {
        if (voice !== a) return false
        heard = await new Promise(done => { const t = setTimeout(() => done(false), 12000)
          a.onplaying = () => clearTimeout(t); a.onended = () => { clearTimeout(t); done(true) }; a.onerror = () => { clearTimeout(t); done(false) }
          a.onpause = () => { if (voice !== a) { clearTimeout(t); done(false) } }
          a.src = f(...x); a.play().catch(() => { clearTimeout(t); done(false) }) })
        if (heard) break
      }
      if (!heard) { const mine = voice === a; if (mine) voice = null; if (mine) throw new Error('no sound'); return false }
    }
    if (voice === a) voice = null
    return true
  }
}
