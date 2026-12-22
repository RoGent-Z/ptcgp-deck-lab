/* Pocket Lab audio: real Pokémon cries (PokeAPI/cries, bundled .ogg) + procedural handheld-style SFX.
 * Zero dependencies, zero audio bloat for SFX (all synthesised). Safe no-op in Node / without Web Audio.
 * Default ON; one-click mute persisted under localStorage `pocketlab.sfx.muted`.
 * Audio starts on the first user gesture (pointer / key / touch) — browsers forbid earlier playback. */

const STORE_KEY = 'pocketlab.sfx.muted';
const CRY_CACHE_MAX = 48;
const RAW_CACHE_MAX = 16;
const CRY_COOLDOWN_MS = 280;
const CRY_MAX_SEC = 2.4;
const CRY_MAX_VOICES = 3;
const CRY_STALE_MS = 1800; // a cry that finishes loading later than this is no longer relevant

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : lo));
const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/* ---------- mute state ---------- */
let mutedMem = false;
function storage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}
export function isMuted() {
  const s = storage();
  if (s) {
    try {
      const v = s.getItem(STORE_KEY);
      if (v === '1' || v === 'true') return true;
      if (v === '0' || v === 'false') return false;
    } catch { /* fall through */ }
  }
  return mutedMem;
}
export function setMuted(flag) {
  mutedMem = !!flag;
  const s = storage();
  if (s) { try { s.setItem(STORE_KEY, mutedMem ? '1' : '0'); } catch { /* private mode */ } }
  if (mutedMem) stopAllCries();
  else unlock();
  return mutedMem;
}
export function toggleMuted() { return setMuted(!isMuted()); }

/* ---------- audio graph ---------- */
let ctx = null;
let master = null;
let noiseBuf = null;

function getCtor() {
  const g = globalThis;
  return g.AudioContext || g.webkitAudioContext || null;
}

function softClipCurve() {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); }
  return c;
}

function buildGraph(c) {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 6;
  comp.attack.value = 0.003; comp.release.value = 0.2;
  const input = c.createGain(); input.gain.value = 0.85;
  const limiter = c.createGain(); limiter.gain.value = 0.8;
  input.connect(comp);
  let tail = comp;
  if (typeof c.createWaveShaper === 'function') {
    const ws = c.createWaveShaper(); ws.curve = softClipCurve();
    comp.connect(ws); tail = ws;
  }
  tail.connect(limiter);
  limiter.connect(c.destination);
  master = input;

  const len = Math.max(1, Math.floor(c.sampleRate * 1));
  noiseBuf = c.createBuffer(1, len, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}

export function unlock() {
  try {
    if (!ctx) {
      const Ctor = getCtor();
      if (!Ctor) return false;
      ctx = new Ctor();
      buildGraph(ctx);
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    return true;
  } catch {
    ctx = null; master = null;
    return false;
  }
}

function installGestureUnlock() {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  const evs = ['pointerdown', 'touchstart', 'keydown', 'mousedown'];
  const handler = () => {
    unlock();
    if (ctx && ctx.state === 'running') evs.forEach((e) => window.removeEventListener(e, handler, true));
  };
  evs.forEach((e) => window.addEventListener(e, handler, { capture: true, passive: true }));
}
installGestureUnlock();

/** Returns a running context or null (muted / not unlocked yet / unsupported). */
function ready() {
  if (isMuted() || !ctx || !master) return null;
  if (ctx.state !== 'running') {
    if (typeof ctx.resume === 'function') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
    return null; // never queue sounds on a suspended context (they would all fire at once)
  }
  return ctx;
}

const lastAt = new Map();
function gate(name, minMs) {
  const t = nowMs();
  if (t - (lastAt.get(name) || -1e9) < minMs) return false;
  lastAt.set(name, t);
  return true;
}

/* ---------- synthesis primitives ---------- */
function tone({ type = 'sine', f0 = 440, f1 = 0, t = 0, dur = 0.1, vol = 0.2, a = 0.004, lp = 0, hp = 0, detune = 0 } = {}) {
  const c = ctx; const t0 = c.currentTime + 0.004 + t;
  const osc = c.createOscillator(); osc.type = type;
  osc.frequency.setValueAtTime(f0, t0);
  if (f1 && f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  if (detune) osc.detune.value = detune;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node = osc;
  if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; node.connect(f); node = f; }
  if (hp) { const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; node.connect(f); node = f; }
  node.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.03);
}

function noise({ t = 0, dur = 0.1, vol = 0.15, type = 'bandpass', f0 = 1500, f1 = 0, q = 0.8, a = 0.003 } = {}) {
  const c = ctx; const t0 = c.currentTime + 0.004 + t;
  const src = c.createBufferSource(); src.buffer = noiseBuf;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0);
  if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0, Math.random() * 0.5, dur + 0.03);
}

/** Wrapper: runs `fn` only when audio is live; never throws into game code. */
function sfx(name, minMs, fn) {
  const c = ready();
  if (!c || !gate(name, minMs)) return false;
  try { fn(c); return true; } catch { return false; }
}

const N = { // note frequencies (Hz)
  C3: 130.81, G3: 196.0, A3: 220.0, C4: 261.63, E4: 329.63, G4: 392.0, A4: 440.0,
  C5: 523.25, E5: 659.25, G5: 783.99, A5: 880.0, C6: 1046.5, E6: 1318.5, G6: 1568.0, C7: 2093.0
};

/* ---------- gameplay SFX ---------- */
export function playCardPlay() {
  return sfx('cardPlay', 60, () => {
    noise({ dur: 0.09, vol: 0.09, f0: 2600, f1: 900, q: 0.7 });            // paper slide
    tone({ type: 'sine', f0: 190, f1: 85, t: 0.05, dur: 0.1, vol: 0.34 });  // wood thock
    tone({ type: 'triangle', f0: 420, f1: 190, t: 0.05, dur: 0.05, vol: 0.1 });
    noise({ t: 0.05, dur: 0.025, vol: 0.08, type: 'highpass', f0: 3000 });
  });
}

export function playCardDraw() {
  return sfx('cardDraw', 45, () => {
    noise({ dur: 0.03, vol: 0.12, type: 'highpass', f0: 4500 });
    noise({ t: 0.055, dur: 0.03, vol: 0.09, type: 'highpass', f0: 5200 });
    tone({ type: 'square', f0: 1320, f1: 1500, t: 0.02, dur: 0.03, vol: 0.035, lp: 3500 });
  });
}

export function playEnergyAttach(count = 1) {
  const n = clamp(Math.round(count) || 1, 1, 3);
  return sfx('energy', 70, () => {
    noise({ dur: 0.012, vol: 0.1, type: 'highpass', f0: 5000 });
    for (let i = 0; i < n; i++) {
      const f = 660 * Math.pow(1.26, i);
      tone({ type: 'triangle', f0: f, f1: f * 1.04, t: i * 0.065, dur: 0.12, vol: 0.2 });
      tone({ type: 'sine', f0: f * 2, t: i * 0.065, dur: 0.1, vol: 0.09 });
      tone({ type: 'sine', f0: f * 3, t: i * 0.065, dur: 0.06, vol: 0.04 });
    }
  });
}

export function playStadiumSwap() {
  return sfx('stadium', 250, () => {
    noise({ dur: 0.4, vol: 0.07, f0: 400, f1: 3200, q: 1.2, a: 0.1 });
    [N.C5, N.E5, N.G5].forEach((f, i) => {
      tone({ type: 'triangle', f0: f, t: i * 0.08, dur: 0.5, vol: 0.14, a: 0.02, lp: 2600 });
      tone({ type: 'sine', f0: f * 2, t: i * 0.08, dur: 0.35, vol: 0.05, a: 0.02 });
    });
    tone({ type: 'sine', f0: N.C3, f1: N.C3 * 1.5, dur: 0.45, vol: 0.18, a: 0.05 });
  });
}

function elemLayer(elem, k) {
  const v = 0.07 + 0.09 * k;
  switch (elem) {
    case 'fire':
      noise({ dur: 0.3, vol: v * 1.5, f0: 900, f1: 2800, q: 0.9 });
      tone({ type: 'sawtooth', f0: 300, f1: 760, dur: 0.22, vol: v, lp: 1800 }); break;
    case 'water':
      tone({ type: 'sine', f0: 420, f1: 1300, dur: 0.16, vol: v * 1.6 });
      tone({ type: 'sine', f0: 600, f1: 1700, t: 0.07, dur: 0.14, vol: v * 1.2 }); break;
    case 'lightning':
      for (let i = 0; i < 4; i++) tone({ type: 'square', f0: 1800 - i * 260, f1: 600, t: i * 0.035, dur: 0.05, vol: v * 0.8, lp: 4200 });
      noise({ dur: 0.12, vol: v, type: 'highpass', f0: 3500 }); break;
    case 'grass':
      noise({ dur: 0.22, vol: v * 1.4, f0: 3200, f1: 1100, q: 1.4 });
      tone({ type: 'triangle', f0: 520, f1: 330, dur: 0.14, vol: v }); break;
    case 'psychic':
      tone({ type: 'sine', f0: 520, f1: 1040, dur: 0.32, vol: v * 1.5, a: 0.05 });
      tone({ type: 'sine', f0: 524, f1: 1058, dur: 0.32, vol: v * 1.2, a: 0.05 }); break;
    case 'fighting':
      tone({ type: 'sine', f0: 110, f1: 50, dur: 0.18, vol: v * 3 });
      noise({ dur: 0.05, vol: v * 1.5, type: 'lowpass', f0: 1600 }); break;
    case 'darkness':
      tone({ type: 'sawtooth', f0: 220, f1: 70, dur: 0.34, vol: v * 1.3, lp: 900 }); break;
    case 'metal':
      [1760, 2640, 3730].forEach((f, i) => tone({ type: 'sine', f0: f, t: i * 0.01, dur: 0.3, vol: v * 0.8 }));
      noise({ dur: 0.04, vol: v, type: 'highpass', f0: 5000 }); break;
    case 'dragon':
      tone({ type: 'sawtooth', f0: 180, f1: 90, dur: 0.38, vol: v * 1.2, lp: 1100 });
      tone({ type: 'sawtooth', f0: 184, f1: 93, dur: 0.38, vol: v * 1.2, lp: 1100 }); break;
    case 'fairy':
      [N.E6, N.G6, N.C7].forEach((f, i) => tone({ type: 'sine', f0: f, t: i * 0.05, dur: 0.22, vol: v * 0.9 })); break;
    default:
      tone({ type: 'triangle', f0: 260, f1: 140, dur: 0.12, vol: v });
  }
}

export function playMoveImpact({ damage = 0, isWeakness = false, isKo = false, elem = 'colorless' } = {}) {
  const dmg = Math.max(0, Number(damage) || 0);
  let k = dmg <= 0 ? 0.2 : clamp(0.2 + (dmg / 200) * 0.8, 0.2, 1);
  if (isKo) k = Math.max(k, 0.9);
  return sfx('impact', 40, () => {
    tone({ type: 'sine', f0: 150 - 30 * k, f1: 36, dur: 0.16 + 0.3 * k, vol: 0.22 + 0.26 * k });      // sub-boom
    noise({ dur: 0.09 + 0.22 * k, vol: 0.14 + 0.2 * k, type: 'lowpass', f0: 3800, f1: 380, q: 0.6 }); // body burst
    noise({ dur: 0.02, vol: 0.1 + 0.1 * k, type: 'highpass', f0: 2800 });                              // transient crack
    elemLayer(String(elem || 'colorless').toLowerCase(), k);
    if (isWeakness) {                                                                                  // metallic double-ping
      [0.1, 0.2].forEach((t, i) => [1568, 2349, 3322].forEach((f, j) =>
        tone({ type: 'sine', f0: f * (i ? 1.12 : 1), t, dur: 0.28, vol: 0.1 / (j + 1) + 0.02 })));
    }
    if (isKo) tone({ type: 'sawtooth', f0: 110, f1: 38, t: 0.05, dur: 0.4, vol: 0.14, lp: 700 });
  });
}

export function playAbilityPing() {
  return sfx('ability', 90, () => {
    tone({ type: 'triangle', f0: N.A5, dur: 0.28, vol: 0.13 });
    tone({ type: 'sine', f0: N.A5 * 2, dur: 0.2, vol: 0.05 });
    tone({ type: 'triangle', f0: N.E6, t: 0.09, dur: 0.38, vol: 0.14 });
    tone({ type: 'sine', f0: N.E6 * 2, t: 0.09, dur: 0.26, vol: 0.05 });
  });
}

function arpeggio(freqs, step, { type = 'square', vol = 0.1, len = 0.1, t = 0, lp = 3600 } = {}) {
  freqs.forEach((f, i) => tone({ type, f0: f, t: t + i * step, dur: len, vol, a: 0.003, lp }));
}

export function playEvolveChime() {
  return sfx('evolve', 400, () => {
    noise({ dur: 0.5, vol: 0.05, f0: 800, f1: 6000, q: 1.5, a: 0.15 });
    arpeggio([N.C5, N.E5, N.G5, N.C6, N.E6], 0.075, { vol: 0.085, len: 0.11 });
    arpeggio([N.C5, N.E5, N.G5, N.C6, N.E6], 0.075, { type: 'triangle', vol: 0.11, len: 0.14 });
    [N.C6, N.E6, N.G6].forEach((f) => tone({ type: 'sine', f0: f, t: 0.4, dur: 0.6, vol: 0.07, a: 0.01 }));
  });
}

export function playKoShatter() {
  return sfx('ko', 200, () => {
    noise({ dur: 0.35, vol: 0.2, type: 'highpass', f0: 2800, f1: 900, q: 0.5 });
    tone({ type: 'sine', f0: 240, f1: 42, dur: 0.5, vol: 0.34 });
    tone({ type: 'sawtooth', f0: 130, f1: 40, dur: 0.42, vol: 0.1, lp: 600 });
    for (let i = 0; i < 7; i++) {
      const f = 2600 + Math.random() * 2400;
      tone({ type: 'triangle', f0: f, f1: f * 0.4, t: 0.03 + i * 0.045 + Math.random() * 0.03, dur: 0.07, vol: 0.06 });
    }
  });
}

export function playPrizeOrb(pts = 1) {
  const n = clamp(Math.round(pts) || 1, 1, 3);
  return sfx('prize', 120, () => {
    tone({ type: 'sine', f0: 600, f1: 1500, dur: 0.14, vol: 0.14 });
    for (let i = 0; i < n; i++) {
      const t = 0.1 + i * 0.09;
      tone({ type: 'square', f0: N.G6 * (1 + i * 0.12), t, dur: 0.09, vol: 0.06, lp: 5000 });
      tone({ type: 'sine', f0: N.C7 * (1 + i * 0.12), t: t + 0.04, dur: 0.22, vol: 0.09 });
    }
  });
}

export function playMatchPointPulse() {
  return sfx('matchPoint', 500, () => {
    [0, 0.17].forEach((t, i) => {
      const v = i ? 0.4 : 0.52;
      tone({ type: 'sine', f0: 66, f1: 42, t, dur: 0.16, vol: v });
      tone({ type: 'triangle', f0: 132, f1: 84, t, dur: 0.09, vol: v * 0.3 });
      noise({ t, dur: 0.06, vol: 0.06, type: 'lowpass', f0: 500 });
    });
  });
}

export function playTurnTick(isPlayer = true) {
  return sfx(isPlayer ? 'tickP' : 'tickA', 120, () => {
    if (isPlayer) {
      tone({ type: 'sine', f0: 1175, f1: 1250, dur: 0.06, vol: 0.13 });
      tone({ type: 'triangle', f0: 1760, t: 0.05, dur: 0.07, vol: 0.07 });
    } else {
      tone({ type: 'sine', f0: 587, dur: 0.07, vol: 0.09, lp: 2000 });
    }
    noise({ dur: 0.012, vol: 0.05, type: 'highpass', f0: 4500 });
  });
}

export function playVictoryFanfare() {
  return sfx('victory', 1200, () => {
    arpeggio([N.G4, N.C5, N.E5, N.G5], 0.1, { vol: 0.1, len: 0.12 });
    arpeggio([N.G4, N.C5, N.E5, N.G5], 0.1, { type: 'triangle', vol: 0.12, len: 0.14 });
    [N.C5, N.E5, N.G5, N.C6].forEach((f) => {
      tone({ type: 'square', f0: f, t: 0.45, dur: 0.75, vol: 0.06, a: 0.01, lp: 3200 });
      tone({ type: 'triangle', f0: f, t: 0.45, dur: 0.85, vol: 0.09, a: 0.01 });
    });
    tone({ type: 'triangle', f0: N.C3, t: 0.45, dur: 0.85, vol: 0.2, a: 0.01 });
    [N.E6, N.G6, N.C7].forEach((f, i) => tone({ type: 'sine', f0: f, t: 0.6 + i * 0.07, dur: 0.4, vol: 0.05 }));
  });
}

export function playDefeatChord() {
  return sfx('defeat', 1200, () => {
    [N.E4, N.C4, N.A3].forEach((f, i) => tone({ type: 'square', f0: f, t: i * 0.2, dur: 0.22, vol: 0.07, lp: 1600 }));
    [N.A3, N.C4, N.E4].forEach((f) => {
      tone({ type: 'triangle', f0: f, f1: f * 0.82, t: 0.62, dur: 1.2, vol: 0.13, a: 0.02, lp: 1400 });
      tone({ type: 'sawtooth', f0: f, f1: f * 0.8, t: 0.62, dur: 1.1, vol: 0.04, a: 0.02, lp: 700 });
    });
    tone({ type: 'sine', f0: 110, f1: 45, t: 0.62, dur: 0.9, vol: 0.26 });
  });
}

export function playSkipSnap() {
  return sfx('skip', 50, () => {
    noise({ dur: 0.02, vol: 0.12, type: 'highpass', f0: 3800 });
    tone({ type: 'sine', f0: 1500, f1: 700, dur: 0.045, vol: 0.12 });
  });
}

export function playUiClick() {
  return sfx('ui', 40, () => {
    tone({ type: 'square', f0: N.G6, dur: 0.03, vol: 0.05, lp: 4500 });
    tone({ type: 'square', f0: N.C7, t: 0.03, dur: 0.04, vol: 0.05, lp: 4500 });
  });
}

/* ---------- Pokémon cries ---------- */
const bufCache = new Map();   // dex -> AudioBuffer (LRU)
const rawCache = new Map();   // dex -> Promise<ArrayBuffer|null> (LRU, lets us prefetch before unlock)
const missing = new Set();    // dex with no bundled cry (404 / undecodable)
const lastCry = new Map();
const activeCries = [];
let manifest = null;          // slug -> dex
let manifestLoad = null;

function assetUrl(rel) {
  try { return new URL(`../assets/cries/${rel}`, import.meta.url).href; } catch { return `./assets/cries/${rel}`; }
}

function loadManifest() {
  if (manifest) return Promise.resolve(manifest);
  if (!manifestLoad) {
    manifestLoad = (typeof fetch === 'function' ? fetch(assetUrl('index.json')) : Promise.reject(new Error('no fetch')))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((m) => { manifest = m || {}; return manifest; });
  }
  return manifestLoad;
}

/** number | numeric string | sprite slug (e.g. "charizard-mega") -> species dex (0 if unknown) */
async function resolveDex(dex) {
  const n = Number(dex);
  if (Number.isFinite(n) && n > 0) return Math.floor(n);
  if (typeof dex === 'string' && dex) {
    const m = await loadManifest();
    return Number(m[dex.toLowerCase()]) || 0;
  }
  return 0;
}

function lruSet(map, key, val, max) {
  map.delete(key); map.set(key, val);
  while (map.size > max) map.delete(map.keys().next().value);
}

function fetchRaw(d) {
  if (rawCache.has(d)) { const p = rawCache.get(d); lruSet(rawCache, d, p, RAW_CACHE_MAX); return p; }
  const p = (typeof fetch === 'function' ? fetch(assetUrl(`${d}.ogg`)) : Promise.reject(new Error('no fetch')))
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null)
    .then((ab) => { if (!ab || ab.byteLength < 64) { missing.add(d); rawCache.delete(d); return null; } return ab; });
  lruSet(rawCache, d, p, RAW_CACHE_MAX);
  return p;
}

async function getBuffer(d) {
  if (bufCache.has(d)) { const b = bufCache.get(d); lruSet(bufCache, d, b, CRY_CACHE_MAX); return b; }
  if (missing.has(d) || !ctx) return null;
  const ab = await fetchRaw(d);
  if (!ab || !ctx) return null;
  try {
    const buf = await new Promise((res, rej) => {
      const copy = ab.slice(0);
      const p = ctx.decodeAudioData(copy, res, rej);
      if (p && typeof p.then === 'function') p.then(res, rej);
    });
    rawCache.delete(d);
    lruSet(bufCache, d, buf, CRY_CACHE_MAX);
    return buf;
  } catch {
    missing.add(d);
    return null;
  }
}

export async function preloadCry(dex) {
  try {
    const d = await resolveDex(dex);
    if (!d || missing.has(d) || bufCache.has(d)) return false;
    if (ctx) return !!(await getBuffer(d));
    return !!(await fetchRaw(d));
  } catch { return false; }
}

function stopAllCries() {
  while (activeCries.length) {
    const v = activeCries.pop();
    try { v.src.stop(); } catch { /* already stopped */ }
  }
}

export async function playCry(dex, { faint = false, volume = 0.34, pitch = 1 } = {}) {
  try {
    if (isMuted()) return false;
    const reqAt = nowMs();
    const d = await resolveDex(dex);
    if (!d || missing.has(d)) return false;
    const key = faint ? `${d}:f` : String(d);
    if (reqAt - (lastCry.get(key) || -1e9) < CRY_COOLDOWN_MS) return false;
    lastCry.set(key, reqAt);
    if (!ready()) { fetchRaw(d); return false; } // not unlocked yet: warm the cache only
    const buf = await getBuffer(d);
    const c = ready();
    if (!buf || !c || nowMs() - reqAt > CRY_STALE_MS) return false;

    const rate = clamp(pitch, 0.5, 2) * (faint ? 0.68 : 1);
    const t0 = c.currentTime + 0.01;
    const playSec = Math.min(buf.duration / rate, CRY_MAX_SEC);
    const src = c.createBufferSource(); src.buffer = buf;
    if (faint) {
      src.playbackRate.setValueAtTime(rate * 1.09, t0);
      src.playbackRate.linearRampToValueAtTime(rate * 0.91, t0 + playSec);
    } else {
      src.playbackRate.value = rate;
    }
    const g = c.createGain();
    const vol = clamp(volume, 0, 1);
    g.gain.setValueAtTime(vol, t0);
    g.gain.setValueAtTime(vol, t0 + Math.max(0, playSec - 0.12));
    g.gain.linearRampToValueAtTime(0.0001, t0 + playSec);
    let node = src;
    if (faint) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(11000, t0);
      lp.frequency.exponentialRampToValueAtTime(1500, t0 + playSec);
      node.connect(lp); node = lp;
    }
    node.connect(g); g.connect(master);

    const voice = { src };
    activeCries.push(voice);
    while (activeCries.length > CRY_MAX_VOICES) {
      const old = activeCries.shift();
      try { old.src.stop(c.currentTime + 0.03); } catch { /* ignore */ }
    }
    src.onended = () => { const i = activeCries.indexOf(voice); if (i >= 0) activeCries.splice(i, 1); };
    src.start(t0);
    src.stop(t0 + playSec + 0.05);
    return true;
  } catch {
    return false;
  }
}
