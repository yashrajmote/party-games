// Sounds from the phone itself: the ring, your heartbeat, the alarm, and Vesper's voice.
import { LINES } from './shared/heist/script.js';

export function createPhoneSound() {
  let ctx = null, out = null, heart = null, ring = null, talking = null;
  const voices = new Map(); // line name -> sound, or null if there isn't one

  function tone({ from, to = from, time = 0.15, volume = 0.3, type = 'sine', at = 0 }) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(volume, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(out); o.start(t); o.stop(t + time + 0.02);
  }
  const sounds = {
    // Phone speakers can't play very low notes, so the heartbeat has some higher ones mixed in.
    beat: (v = 1) => [0, 0.17].forEach((at, i) => { tone({ from: 170 - i * 30, to: 62, time: 0.13, volume: (0.55 - i * 0.18) * v, type: 'triangle', at }); }),
    ring: () => { for (let i = 0; i < 16; i++) { tone({ from: 1320, time: 0.05, volume: 0.22, type: 'square', at: i * 0.055 }); tone({ from: 1050, time: 0.05, volume: 0.2, type: 'square', at: i * 0.055 + 0.027 }); } },
    click: () => tone({ from: 700, to: 300, time: 0.06, volume: 0.25, type: 'triangle' }),
    ready: () => [523, 784, 1047].forEach((f, i) => tone({ from: f, time: 0.22, volume: 0.22, type: 'triangle', at: i * 0.09 })),
    tick: () => tone({ from: 880, time: 0.05, volume: 0.12, type: 'triangle' }),
    safe: () => [659, 988].forEach((f, i) => tone({ from: f, time: 0.3, volume: 0.2, type: 'triangle', at: i * 0.12 })),
    alarm: () => { for (let i = 0; i < 5; i++) tone({ from: i % 2 ? 620 : 930, to: i % 2 ? 610 : 940, time: 0.26, volume: 0.3, type: 'sawtooth', at: i * 0.27 }); },
    shine: () => [1568, 1976, 2349, 3136].forEach((f, i) => tone({ from: f, time: 0.7, volume: 0.11, at: i * 0.1 })),
  };

  return {
    // Must be called from a tap.
    async unlock() {
      if (!ctx) {
        if (navigator.audioSession) navigator.audioSession.type = 'playback'; // newer iPhones: play even in silent mode
        ctx = new (window.AudioContext ?? window.webkitAudioContext)();
        const squeeze = ctx.createDynamicsCompressor();
        out = ctx.createGain(); out.gain.value = 0.9;
        out.connect(squeeze).connect(ctx.destination);
      }
      await ctx.resume();
    },
    wake() { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    // Fetch every line quietly in the background, so Vesper never pauses to load.
    async loadVoices() {
      for (const name of Object.keys(LINES)) {
        if (voices.has(name)) continue;
        try {
          const res = await fetch(`voice/${name}.m4a`);
          voices.set(name, res.ok ? await ctx.decodeAudioData(await res.arrayBuffer()) : null);
        } catch { voices.set(name, null); }
      }
    },
    say(name) {
      const voice = voices.get(name);
      if (!voice || ctx?.state !== 'running') return false;
      try { talking?.stop(); } catch { /* it already finished */ }
      talking = ctx.createBufferSource();
      const loud = ctx.createGain(); loud.gain.value = 1.5;
      talking.buffer = voice; talking.connect(loud).connect(out); talking.start();
      return true;
    },
    play(name, volume) { if (ctx?.state === 'running') sounds[name]?.(volume); },
    ringing(on) {
      clearInterval(ring); ring = null;
      if (on) { this.play('ring'); ring = setInterval(() => this.play('ring'), 1500); }
    },
    // beats per minute, or null for silence
    heartbeat(rate) {
      if (!rate) { clearTimeout(heart?.timer); heart = null; return; }
      if (heart) { heart.rate = rate; return; }
      heart = { rate };
      const beat = () => { if (!heart) return; this.play('beat', Math.min(1, heart.rate / 130)); heart.timer = setTimeout(beat, 60000 / heart.rate); };
      beat();
    },
  };
}
