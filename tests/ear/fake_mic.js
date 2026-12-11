// Test double for the microphone: getUserMedia returns a stream the test can speak into.
//   __sayKey(key, rate)  plays one of the app's own clips into the microphone (rate > 1: a smaller mouth)
//   __sayNoise(ms)       a burst that is not speech;   __mic.opened counts how often the microphone was asked for
(() => {
  const AC = window.AudioContext || window.webkitAudioContext; let ctx = null, dest = null;
  window.__mic = { opened: 0, denied: false };
  // every time the microphone is asked for it is a new stream (the app stops the old one when it lets the microphone go)
  let hum = null;
  const fresh = () => { dest = ctx.createMediaStreamDestination(); hum.connect(dest); };
  const ensure = () => { if (!ctx) { ctx = new AC(); const o = ctx.createOscillator(); hum = ctx.createGain(); hum.gain.value = 0.0005; o.connect(hum); o.start(); fresh(); } return ctx; };
  navigator.mediaDevices.getUserMedia = async () => {
    window.__mic.opened++;
    if (window.__mic.denied) { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; }
    ensure(); if (ctx.state === 'suspended') await ctx.resume();
    if (dest.stream.getTracks().some(t => t.readyState === 'ended')) fresh();
    return dest.stream;
  };
  window.__sayKey = async (key, rate) => {
    ensure();
    const entry = await decodeKeyToEntry(ctx, key);
    const src = ctx.createBufferSource(); src.buffer = entry.buffer; src.playbackRate.value = rate || 1; src.connect(dest); src.start();
    return Math.round(entry.buffer.duration * 1000 / (rate || 1));
  };
  window.__sayNoise = ms => { ensure(); const n = Math.round(ctx.sampleRate * ms / 1000), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.2; const s = ctx.createBufferSource(); s.buffer = b; s.connect(dest); s.start(); };
})();
