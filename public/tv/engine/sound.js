// Small sounds made from scratch, so there are no files to download.
export function createSound() {
  let ctx = null, out = null, noise = null;
  function unlock() { // browsers only allow sound after a click
    if (!ctx) {
      ctx = new AudioContext();
      const squeeze = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(squeeze).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx.resume();
  }
  function tone({ from, to = from, time = 0.15, volume = 0.3, type = 'sine', at = 0 }) {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + time + 0.02);
  }
  function hiss({ time = 0.2, volume = 0.3, from = 1200, to = 300, at = 0 }) {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + time);
  }
  const sounds = {
    pop: ({ pitch = 1 }) => tone({ from: 320 * pitch, to: 900 * pitch, time: 0.1, volume: 0.25 }),
    thud: ({ power = 1 }) => { tone({ from: 150, to: 45, time: 0.24, volume: 0.6 * power }); hiss({ time: 0.12, volume: 0.22 * power }); },
    boing: ({ pitch = 1 }) => { tone({ from: 170 * pitch, to: 520 * pitch, time: 0.2, volume: 0.28, type: 'triangle' }); tone({ from: 540 * pitch, to: 260 * pitch, time: 0.24, volume: 0.13, type: 'triangle', at: 0.15 }); },
    whoosh: () => hiss({ time: 0.35, volume: 0.22, from: 400, to: 2400 }),
    join: () => [523, 659, 784, 1047].forEach((f, i) => tone({ from: f, time: 0.2, volume: 0.2, type: 'triangle', at: i * 0.075 })),
    shocked: () => tone({ from: 300, to: 1500, time: 0.32, volume: 0.22, type: 'triangle' }),
    laughing: () => [0, 1, 2, 3].forEach((i) => tone({ from: 480 - i * 35, to: 340 - i * 25, time: 0.11, volume: 0.24, type: 'triangle', at: i * 0.13 })),
    angry: () => tone({ from: 140, to: 85, time: 0.5, volume: 0.24, type: 'sawtooth' }),
    dizzy: () => [0, 1, 2].forEach((i) => tone({ from: 900, to: 480, time: 0.24, volume: 0.13, at: i * 0.2 })),
    hurt: () => { sounds.thud({ power: 0.8 }); tone({ from: 700, to: 220, time: 0.35, volume: 0.18, type: 'triangle', at: 0.05 }); },
    crying: () => [0, 1].forEach((i) => tone({ from: 620, to: 330, time: 0.42, volume: 0.17, type: 'triangle', at: i * 0.45 })),
  };
  return {
    unlock,
    play(name, options = {}) { if (ctx?.state === 'running') sounds[name]?.(options); },
  };
}
