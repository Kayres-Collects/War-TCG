// Arcade-style sound effects synthesized with the Web Audio API (no audio files).
// Ported from the Grand Line Tournament app.

const MUTE_KEY = 'wartcg:sfxMuted';

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
const listeners = new Set();
let lastTick = 0;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function noise(c) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function env(c, start, peak, attack, decay) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0001), start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);
  return g;
}

function tone(c, out, { type = 'square', freq, endFreq, start, attack = 0.005, decay = 0.2, peak = 0.3, glide = 0 }) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 1), start + (glide || attack + decay));
  o.connect(env(c, start, peak, attack, decay)).connect(out);
  o.start(start);
  o.stop(start + attack + decay + 0.05);
}

function burst(c, out, { start, attack = 0.005, decay = 0.3, peak = 0.4, filterType = 'bandpass', freq = 1000, endFreq, q = 1 }) {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = filterType;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 20), start + attack + decay);
  src.connect(f).connect(env(c, start, peak, attack, decay)).connect(out);
  src.start(start);
  src.stop(start + attack + decay + 0.05);
}

function fanfare(c, out, start, notes, step, type = 'square') {
  notes.forEach((n, i) => {
    const t = start + i * step;
    const last = i === notes.length - 1;
    tone(c, out, { type, freq: n, start: t, attack: 0.01, decay: last ? 0.9 : step * 1.1, peak: 0.22 });
    tone(c, out, { type: 'triangle', freq: n / 2, start: t, attack: 0.01, decay: last ? 0.9 : step * 1.1, peak: 0.18 });
  });
}

const SOUNDS = {
  click: (c, o, t) => {
    tone(c, o, { freq: 900, endFreq: 500, start: t, attack: 0.002, decay: 0.06, peak: 0.12 });
    burst(c, o, { start: t, decay: 0.04, peak: 0.08, freq: 3000, filterType: 'highpass' });
  },
  tick: (c, o, t) => tone(c, o, { freq: 1400, endFreq: 900, start: t, attack: 0.001, decay: 0.035, peak: 0.08 }),
  whoosh: (c, o, t) => burst(c, o, { start: t, attack: 0.15, decay: 0.45, peak: 0.35, freq: 300, endFreq: 4000, q: 0.8 }),
  lockIn: (c, o, t) => {
    burst(c, o, { start: t, decay: 0.12, peak: 0.5, freq: 2500, filterType: 'lowpass' });
    tone(c, o, { freq: 220, endFreq: 60, start: t, attack: 0.003, decay: 0.25, peak: 0.5 });
    tone(c, o, { type: 'sine', freq: 880, start: t + 0.04, attack: 0.005, decay: 0.35, peak: 0.25 });
    tone(c, o, { type: 'sine', freq: 1320, start: t + 0.08, attack: 0.005, decay: 0.4, peak: 0.18 });
  },
  impact: (c, o, t) => {
    tone(c, o, { type: 'sine', freq: 160, endFreq: 30, start: t, attack: 0.005, decay: 0.6, peak: 0.9 });
    burst(c, o, { start: t, decay: 0.5, peak: 0.6, freq: 800, endFreq: 80, filterType: 'lowpass' });
    burst(c, o, { start: t, decay: 0.15, peak: 0.4, freq: 5000, filterType: 'highpass' });
  },
  winner: (c, o, t) => {
    fanfare(c, o, t, [523.25, 659.25, 783.99, 1046.5], 0.11);
    burst(c, o, { start: t, attack: 0.2, decay: 1.2, peak: 0.12, freq: 1500, q: 0.5 });
  },
  cheer: (c, o, t) => {
    burst(c, o, { start: t, attack: 0.3, decay: 1.6, peak: 0.25, freq: 1200, endFreq: 900, q: 0.6 });
    burst(c, o, { start: t + 0.1, attack: 0.4, decay: 1.4, peak: 0.15, freq: 2500, q: 0.6 });
  },
  rumble: (c, o, t) => {
    tone(c, o, { type: 'sawtooth', freq: 45, endFreq: 38, start: t, attack: 0.05, decay: 0.6, peak: 0.5 });
    burst(c, o, { start: t, attack: 0.05, decay: 0.6, peak: 0.35, freq: 150, filterType: 'lowpass' });
  },
  shatter: (c, o, t) => {
    burst(c, o, { start: t, decay: 0.7, peak: 0.6, freq: 3500, endFreq: 600, q: 0.7 });
    tone(c, o, { type: 'sawtooth', freq: 110, endFreq: 25, start: t, attack: 0.005, decay: 0.7, peak: 0.6 });
    for (let i = 0; i < 6; i++) tone(c, o, { type: 'sine', freq: 2000 + Math.random() * 3000, start: t + 0.05 + i * 0.06, attack: 0.002, decay: 0.12, peak: 0.08 });
  },
  dethrone: (c, o, t) => {
    tone(c, o, { type: 'sawtooth', freq: 440, endFreq: 55, start: t, attack: 0.02, decay: 1.2, peak: 0.45, glide: 1.2 });
    tone(c, o, { freq: 330, endFreq: 41, start: t, attack: 0.02, decay: 1.2, peak: 0.3, glide: 1.2 });
    burst(c, o, { start: t, decay: 0.9, peak: 0.4, freq: 600, endFreq: 60, filterType: 'lowpass' });
  },
  champion: (c, o, t) => {
    fanfare(c, o, t, [392, 523.25, 659.25, 783.99, 659.25, 783.99, 1046.5], 0.14);
    tone(c, o, { type: 'sine', freq: 65, start: t, attack: 0.05, decay: 2.2, peak: 0.5 });
    burst(c, o, { start: t + 0.6, attack: 0.4, decay: 2, peak: 0.2, freq: 1500, q: 0.5 });
  },
  alarm: (c, o, t) => {
    for (let i = 0; i < 3; i++) {
      tone(c, o, { freq: 880, start: t + i * 0.22, attack: 0.005, decay: 0.15, peak: 0.25 });
      tone(c, o, { freq: 660, start: t + i * 0.22 + 0.11, attack: 0.005, decay: 0.1, peak: 0.2 });
    }
  },
  wheelTick: (c, o, t) => {
    tone(c, o, { type: 'triangle', freq: 1800, endFreq: 1200, start: t, attack: 0.001, decay: 0.04, peak: 0.14 });
    burst(c, o, { start: t, decay: 0.03, peak: 0.1, freq: 4000, filterType: 'highpass' });
  },
  wheelStop: (c, o, t) => {
    tone(c, o, { type: 'sine', freq: 1046.5, start: t, attack: 0.005, decay: 0.6, peak: 0.3 });
    tone(c, o, { type: 'sine', freq: 1568, start: t + 0.08, attack: 0.005, decay: 0.8, peak: 0.25 });
    tone(c, o, { type: 'triangle', freq: 523.25, start: t, attack: 0.005, decay: 0.5, peak: 0.2 });
  },
  reveal: (c, o, t) => {
    tone(c, o, { type: 'sine', freq: 300, endFreq: 1200, start: t, attack: 0.3, decay: 0.3, peak: 0.25, glide: 0.5 });
    burst(c, o, { start: t, attack: 0.3, decay: 0.4, peak: 0.25, freq: 500, endFreq: 5000, q: 0.8 });
    tone(c, o, { type: 'sine', freq: 1568, start: t + 0.5, attack: 0.005, decay: 0.7, peak: 0.25 });
  },
  pick: (c, o, t) => {
    tone(c, o, { freq: 660, start: t, attack: 0.003, decay: 0.08, peak: 0.15 });
    tone(c, o, { freq: 990, start: t + 0.06, attack: 0.003, decay: 0.12, peak: 0.15 });
  }
};

export function playSfx(name) {
  if (muted) return;
  const c = getCtx();
  if (!c || !master) return;
  const now = c.currentTime;
  if (name === 'tick' || name === 'wheelTick') {
    if (now - lastTick < 0.03) return;
    lastTick = now;
  }
  try {
    SOUNDS[name]?.(c, master, now);
  } catch {
    // Audio can fail on some devices; the game works without it.
  }
}

export const isSfxMuted = () => muted;

export function setSfxMuted(value) {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    // storage unavailable
  }
  if (master && ctx) master.gain.setTargetAtTime(value ? 0 : 0.6, ctx.currentTime, 0.02);
  listeners.forEach((l) => l(value));
}

export function onSfxMuteChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// While a game is open: unlock audio on the first touch and click on every enabled button.
export function installGameSfx() {
  const unlock = () => getCtx();
  const onClick = (e) => {
    const btn = e.target?.closest?.('button');
    if (btn && !btn.disabled && !btn.hasAttribute('data-silent')) playSfx('click');
  };
  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('click', onClick, { capture: true });
  return () => {
    document.removeEventListener('pointerdown', unlock, { capture: true });
    document.removeEventListener('click', onClick, { capture: true });
  };
}
