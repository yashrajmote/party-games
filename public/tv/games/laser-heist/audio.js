// The heist's own sounds on the TV: sneaky music, the siren and the lighthouse horn.
// They use the same tools as the rest of the party's sounds.
export function createAudio(sound) {
  const tools = () => (sound.tools?.ctx?.state === 'running' ? sound.tools : null);
  const note = (n) => 440 * 2 ** ((n - 69) / 12);
  const BASS = [38, 0, 41, 0, 45, 44, 43, 0, 38, 0, 41, 0, 48, 45, 0, 37], TUNE = [0, 0, 62, 0, 0, 65, 64, 0, 0, 0, 62, 0, 61, 0, 0, 0, 0, 0, 69, 0, 0, 68, 0, 65, 0, 0, 62, 0, 0, 0, 57, 0];
  let mood = null, step = 0, next = 0;

  const timer = setInterval(() => {
    const t = tools();
    if (!t || !mood) { next = 0; return; }
    const { ctx, tone, hiss } = t;
    if (!next || next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.25) {
      const at = next - ctx.currentTime, i = step % 16, v = mood.volume;
      if (mood.kind === 'sneak' || mood.kind === 'run') {
        const b = BASS[i];
        if (b) tone({ from: note(b), to: note(b) * 0.995, time: 0.22, volume: 0.3 * v, type: 'triangle', at });
        if (i % 8 === 4) hiss({ time: 0.05, volume: 0.13 * v, from: 7000, to: 3500, at }); // finger snaps
        const n = TUNE[step % 32];
        if (n && step % 64 >= 32) tone({ from: note(n), time: 0.12, volume: 0.07 * v, type: 'triangle', at });
        if (mood.kind === 'run') { tone({ from: note(26 + (i % 2) * 12), time: 0.09, volume: 0.13 * v, type: 'sawtooth', at }); if (i % 4 === 0) tone({ from: 130, to: 42, time: 0.14, volume: 0.4 * v, at }); }
      }
      if (mood.kind === 'tense' && i % 8 === 0) tone({ from: note(26), to: note(25.6), time: 1.5, volume: 0.13 * v, type: 'sawtooth', at }); // one long, held breath
      if (mood.kind === 'home' && i % 2 === 0) { const chord = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 55, 59, 62], [45, 57, 61, 64]][Math.floor(step / 16) % 4]; tone({ from: note(chord[(i / 2) % 4] + 12), time: 0.9, volume: 0.11 * v, type: 'triangle', at }); if (i === 0) tone({ from: note(chord[0]), time: 2.2, volume: 0.17 * v, type: 'triangle', at }); }
      step++;
      next += 60 / mood.tempo / 4;
    }
  }, 80);

  const play = {
    // Slow on purpose: about two sweeps a second, to match lights that never strobe.
    siren({ tone }) { for (let i = 0; i < 4; i++) { tone({ from: 420, to: 980, time: 0.42, volume: 0.2, type: 'sawtooth', at: i * 0.5 }); tone({ from: 424, to: 990, time: 0.42, volume: 0.12, type: 'square', at: i * 0.5 }); } },
    red({ tone }) { tone({ from: 196, to: 92, time: 0.5, volume: 0.34, type: 'sawtooth' }); tone({ from: 98, to: 60, time: 0.7, volume: 0.4 }); },
    green({ tone }) { [392, 523].forEach((f, i) => tone({ from: f, time: 0.16, volume: 0.14, type: 'triangle', at: i * 0.09 })); },
    warn({ tone }) { [0, 0.26, 0.52].forEach((at) => tone({ from: 1250, to: 1200, time: 0.07, volume: 0.13, type: 'square', at })); },
    tape({ hiss, tone }) { hiss({ time: 0.5, volume: 0.22, from: 6500, to: 900 }); tone({ from: 1900, to: 160, time: 0.45, volume: 0.09, type: 'sawtooth' }); },
    slam({ tone, hiss }) { tone({ from: 120, to: 34, time: 0.55, volume: 0.65 }); hiss({ time: 0.3, volume: 0.35, from: 1700, to: 160 }); },
    camera({ hiss, tone }) { hiss({ time: 0.07, volume: 0.35, from: 8500, to: 3000 }); tone({ from: 2100, to: 900, time: 0.05, volume: 0.09, type: 'square', at: 0.05 }); },
    powercut({ tone }) { tone({ from: 240, to: 22, time: 1.1, volume: 0.35, type: 'sawtooth' }); },
    ring({ tone }) { for (let i = 0; i < 14; i++) tone({ from: i % 2 ? 1050 : 1320, time: 0.05, volume: 0.05, type: 'square', at: i * 0.055 }); },
    horn({ tone }) { for (const at of [0, 2.3]) { tone({ from: 104, to: 98, time: 1.8, volume: 0.36, type: 'sawtooth', at }); tone({ from: 156, to: 147, time: 1.8, volume: 0.15, type: 'triangle', at }); } },
    shine({ tone }) { [1175, 1568, 1976, 2349].forEach((f, i) => tone({ from: f, time: 0.8, volume: 0.09, at: i * 0.11 })); },
    knock({ tone }) { [0, 0.16].forEach((at) => tone({ from: 160, to: 60, time: 0.1, volume: 0.3, at })); },
  };
  return {
    play(name) { const t = tools(); if (t) play[name]?.(t); },
    music(kind, { tempo = 108, volume = 1 } = {}) { if (mood?.kind !== kind) { step = 0; next = 0; } mood = kind ? { kind, tempo, volume } : null; },
    dispose() { clearInterval(timer); mood = null; },
  };
}
