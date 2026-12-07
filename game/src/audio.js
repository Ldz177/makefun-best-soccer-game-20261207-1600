// Synthesised WebAudio sounds — no audio files. Whistle, kick thump, crowd cheer,
// countdown beeps, goal horn and a click. Everything is created lazily on the
// first user gesture (audio.unlock) so autoplay rules never block the page.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let cheerNodes = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function unlock() {
    if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, filterFreq, when = 0, q = 1) {
    if (!ensure() || muted) return null;
    const t0 = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = filterFreq; filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter); filter.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.05);
    return { src, g };
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted() { return muted; },
    click() { tone(660, 0.07, 'sine', 0.25); },
    beep(final) {
      // Countdown: short beeps, higher and longer on GO.
      if (final) { tone(880, 0.5, 'square', 0.22); tone(1320, 0.5, 'sine', 0.18, 0.02); }
      else tone(440, 0.14, 'square', 0.2);
    },
    kick(power = 1) {
      tone(160, 0.12, 'sine', Math.min(0.6, 0.25 + 0.35 * power), 0, 55);
      noise(0.06, 0.15 * power, 900, 0, 0.7);
    },
    bounce() { tone(120, 0.07, 'sine', 0.12, 0, 60); },
    whistle(long = false) {
      // A pea whistle: two close high tones warbling.
      tone(2350, long ? 0.9 : 0.35, 'square', 0.12);
      tone(2480, long ? 0.9 : 0.35, 'square', 0.10);
      if (long) { tone(2350, 0.5, 'square', 0.12, 0.95); tone(2480, 0.5, 'square', 0.10, 0.95); }
    },
    goalCheer() {
      // Crowd roar: wide noise swell + a little air-horn chord.
      noise(2.6, 0.5, 700, 0, 0.5);
      noise(2.2, 0.3, 1400, 0.15, 0.6);
      tone(220, 1.1, 'sawtooth', 0.10, 0.05);
      tone(277, 1.1, 'sawtooth', 0.10, 0.05);
      tone(330, 1.1, 'sawtooth', 0.10, 0.05);
    },
    fanfare() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => tone(f, 0.35, 'triangle', 0.22, i * 0.13));
      noise(1.2, 0.18, 1200, 0.1, 0.6);
    },
    /** A low looping crowd bed while play runs; call once, stop on mute/finish. */
    startCrowd() {
      if (!ensure() || muted || cheerNodes) return;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * 0.35;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass'; filter.frequency.value = 500; filter.Q.value = 0.4;
      const g = ctx.createGain(); g.gain.value = 0.05;
      src.connect(filter); filter.connect(g); g.connect(master);
      src.start();
      cheerNodes = { src, g };
    },
    stopCrowd() {
      if (!cheerNodes) return;
      try { cheerNodes.src.stop(); } catch { /* already stopped */ }
      cheerNodes = null;
    },
  };
}
