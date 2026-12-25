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
    splash: ({ power = 1 }) => { hiss({ time: 0.5, volume: 0.4 * power, from: 5200, to: 380 }); tone({ from: 260, to: 60, time: 0.22, volume: 0.3 * power }); [0.12, 0.2, 0.31].forEach((at, i) => tone({ from: 480 + i * 190, to: 900 + i * 240, time: 0.07, volume: 0.07, at })); },
    bump: ({ power = 1 }) => { tone({ from: 230, to: 55, time: 0.2, volume: 0.55 * power }); tone({ from: 330, to: 760, time: 0.16, volume: 0.17 * power, type: 'triangle', at: 0.03 }); hiss({ time: 0.09, volume: 0.25 * power, from: 2600 }); },
    launch: ({ power = 1 }) => { hiss({ time: 0.25 + power * 0.25, volume: 0.12 + power * 0.16, from: 500, to: 3400 }); tone({ from: 110 + power * 60, to: 330 + power * 260, time: 0.22, volume: 0.12, type: 'sawtooth' }); },
    boost: () => { hiss({ time: 0.5, volume: 0.2, from: 700, to: 5200 }); [0, 0.07, 0.14].forEach((at, i) => tone({ from: 420 * 1.3 ** i, to: 760 * 1.3 ** i, time: 0.16, volume: 0.13, type: 'sawtooth', at })); },
    whirl: () => [0, 0.16, 0.32].forEach((at, i) => tone({ from: 520 - i * 90, to: 210 - i * 30, time: 0.26, volume: 0.15, type: 'triangle', at })),
    balloon: () => [0, 1, 2, 3, 4].forEach((i) => tone({ from: 392 * 1.19 ** i, time: 0.16, volume: 0.14, type: 'triangle', at: i * 0.09 })),
    deflate: () => { hiss({ time: 1.5, volume: 0.3, from: 6500, to: 1300 }); for (let i = 0; i < 9; i++) tone({ from: 950 - i * 70, to: 760 - i * 70, time: 0.11, volume: 0.07, type: 'sawtooth', at: i * 0.15 }); },
    alarm: () => [0, 0.17].forEach((at) => tone({ from: 760, to: 700, time: 0.12, volume: 0.15, type: 'square', at })),
    count: () => { tone({ from: 440, time: 0.2, volume: 0.32, type: 'triangle' }); tone({ from: 220, time: 0.2, volume: 0.2 }); },
    go: () => [523, 659, 784].forEach((f) => tone({ from: f, to: f * 1.02, time: 0.55, volume: 0.17, type: 'sawtooth' })),
    cheer: () => { for (let i = 0; i < 6; i++) hiss({ time: 0.9, volume: 0.09, from: 1500 + i * 260, to: 900, at: i * 0.13 }); [0, 0.2, 0.42].forEach((at, i) => tone({ from: 900 + i * 180, to: 1500 + i * 120, time: 0.24, volume: 0.05, at })); },
    win: () => [523, 523, 523, 698, 880, 1047].forEach((f, i) => { const at = [0, 0.13, 0.26, 0.4, 0.62, 0.84][i]; tone({ from: f, time: i > 4 ? 0.8 : 0.24, volume: 0.22, type: 'triangle', at }); tone({ from: f / 2, time: 0.24, volume: 0.1, type: 'sawtooth', at }); }),
    crying: () => [0, 1].forEach((i) => tone({ from: 620, to: 330, time: 0.42, volume: 0.17, type: 'triangle', at: i * 0.45 })),
  };
  // ---------- Music: a bouncy beach tune, written as notes and played by the Mac ----------
  const note = (n) => 440 * 2 ** ((n - 69) / 12);
  const CHORDS = [[48, 64, 67, 72], [45, 60, 64, 69], [41, 60, 65, 69], [43, 62, 67, 71]]; // C, Am, F, G
  const TUNE = [
    [76, 0, 79, 76, 0, 72, 74, 76], [72, 0, 0, 69, 0, 72, 0, 74], [77, 0, 76, 74, 0, 72, 69, 0], [74, 0, 71, 74, 0, 79, 0, 0],
    [76, 0, 79, 84, 0, 79, 76, 0], [81, 0, 79, 76, 0, 72, 0, 69], [77, 77, 0, 76, 0, 74, 72, 0], [71, 0, 74, 79, 0, 83, 0, 0],
  ];
  let song = null;
  function playBeat() {
    if (!song || ctx?.state !== 'running') { if (song) song.next = 0; return; }
    if (!song.next || song.next < ctx.currentTime) song.next = ctx.currentTime + 0.05;
    while (song.next < ctx.currentTime + 0.25) {
      const at = song.next - ctx.currentTime, i = song.step % 8, bar = Math.floor(song.step / 8), chord = CHORDS[bar % 4];
      const loud = song.volume;
      if (i % 4 === 0) tone({ from: note(chord[0]), time: 0.24, volume: 0.24 * loud, type: 'triangle', at });
      if (i === 3 || i === 6) tone({ from: note(chord[0] + 7), time: 0.13, volume: 0.15 * loud, type: 'triangle', at });
      if (i % 2) for (const n of chord.slice(1)) tone({ from: note(n), time: 0.09, volume: 0.045 * loud, type: 'square', at }); // off-beat strum
      if (i % 4 === 0) tone({ from: 130, to: 46, time: 0.12, volume: 0.3 * loud, at });
      if (i % 4 === 2) hiss({ time: 0.09, volume: 0.11 * loud, from: 5000, to: 1800, at });
      hiss({ time: 0.03, volume: 0.035 * loud, from: 9000, to: 7000, at });
      const lead = TUNE[bar % TUNE.length][i];
      if (lead) { tone({ from: note(lead), time: 0.2, volume: 0.09 * loud, type: 'triangle', at }); tone({ from: note(lead + 12), time: 0.1, volume: 0.03 * loud, at }); }
      song.step++;
      song.next += 60 / song.tempo / 2;
    }
  }
  setInterval(playBeat, 80);

  return {
    unlock,
    get tools() { return ctx ? { ctx, tone, hiss } : null; }, // for games that bring their own sounds
    // music({ tempo, volume }) starts or changes the tune, music(null) stops it.
    music(options) { song = options ? { step: 0, next: 0, tempo: 118, volume: 1, ...song, ...options } : null; },
    play(name, options = {}) { if (ctx?.state === 'running') sounds[name]?.(options); },
  };
}
