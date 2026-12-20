// Pocket Lab 3D Arena Diorama & Elemental Attack VFX Engine

import { ARENA_3D_THEMES, paintVenue, venuePreview } from './venues.mjs';
export { ARENA_3D_THEMES };

const VALID_THEME_IDS = new Set(ARENA_3D_THEMES.map((t) => t.id));

export function attackImpactDelay(energyType) {
  const type = String(energyType || '').toLowerCase();
  return type === 'psychic' || type === 'fairy' ? 440 : 120;
}

const ENERGY_PALETTES = {
  grass:     { main: '#45a832', light: '#86efac', deep: '#15803d', glow: 'rgba(74, 222, 128, 0.72)' },
  fire:      { main: '#f97316', light: '#fde047', deep: '#dc2626', glow: 'rgba(249, 115, 22, 0.78)' },
  water:     { main: '#38bdf8', light: '#e0f2fe', deep: '#0284c7', glow: 'rgba(56, 189, 248, 0.76)' },
  lightning: { main: '#facc15', light: '#fef9c3', deep: '#ca8a04', glow: 'rgba(250, 204, 21, 0.82)' },
  psychic:   { main: '#c084fc', light: '#f3e8ff', deep: '#7e22ce', glow: 'rgba(192, 132, 252, 0.80)' },
  fairy:     { main: '#f472b6', light: '#fce7f3', deep: '#be185d', glow: 'rgba(244, 114, 182, 0.78)' },
  fighting:  { main: '#ea580c', light: '#fed7aa', deep: '#9a3412', glow: 'rgba(234, 88, 12, 0.74)' },
  darkness:  { main: '#a855f7', light: '#e9d5ff', deep: '#1e1b4b', glow: 'rgba(168, 85, 247, 0.75)' },
  metal:     { main: '#fbbf24', light: '#fef3c7', deep: '#b45309', glow: 'rgba(251, 191, 36, 0.82)' },
  dragon:    { main: '#eab308', light: '#fef08a', deep: '#a16207', glow: 'rgba(234, 179, 8, 0.82)' },
  colorless: { main: '#f8fafc', light: '#ffffff', deep: '#94a3b8', glow: 'rgba(248, 250, 252, 0.78)' }
};

function hasBrowserDom() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function isReducedMotion() {
  if (!hasBrowserDom() || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function normalizeTheme(theme) {
  const id = String(theme || 'swiss').trim().toLowerCase();
  return VALID_THEME_IDS.has(id) ? id : 'swiss';
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

function drawStarPolygon(ctx, cx, cy, outerR, innerR, points = 4, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = (i & 1) === 0 ? outerR : innerR;
    const a = rotation + (i * Math.PI) / points;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// 2. Foreground 3D Attack VFX & Floating Damage Engine (#ptcgp-3d-vfx-canvas)
// ---------------------------------------------------------------------------

function resolveSlotCenter(shellEl, canvasRect, side, slotIdx) {
  const s = Number(side) === 1 ? 1 : 0;
  const idx = Math.max(0, Math.min(3, Number(slotIdx) || 0));
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const el = shellEl.querySelector(`.ptcgp-socket[data-side="${s}"][data-slot="${idx}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.42 - canvasRect.top,
          w: r.width,
          h: r.height
        };
      }
    }
  }
  // Fallback proportional coordinates
  const cx = canvasRect.width * (idx === 0 ? 0.5 : (0.36 + (idx - 1) * 0.14));
  const cy = canvasRect.height * (s === 0 ? (idx === 0 ? 0.60 : 0.74) : (idx === 0 ? 0.36 : 0.22));
  return { x: cx, y: cy, w: 96, h: 132 };
}

function resolveEnergyZoneCenter(shellEl, canvasRect, side) {
  const s = Number(side) === 1 ? 1 : 0;
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const sel = s === 0 ? '.play-energy-zone .play-ez-orb, .play-energy-zone' : '.ptcgp-opp-ez';
    const el = shellEl.querySelector(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.5 - canvasRect.top
        };
      }
    }
  }
  return s === 0
    ? { x: canvasRect.width * 0.78, y: canvasRect.height * 0.86 }
    : { x: canvasRect.width * 0.24, y: canvasRect.height * 0.14 };
}

function resolveDiscardCenter(shellEl, canvasRect, side) {
  const s = Number(side) === 1 ? 1 : 0;
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const el = shellEl.querySelector(`.ptcgp-pile.is-discard[data-side="${s}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.5 - canvasRect.top
        };
      }
    }
  }
  return s === 0
    ? { x: canvasRect.width * 0.78, y: canvasRect.height * 0.70 }
    : { x: canvasRect.width * 0.22, y: canvasRect.height * 0.26 };
}

// --- Authentic Bundled Battle VFX Sprite Loader ---

const VFX_SPRITE_FILES = {
  fireball: 'fireball.png',
  flareball: 'flareball.png',
  bluefireball: 'bluefireball.png',
  waterwisp: 'waterwisp.png',
  iceball: 'iceball.png',
  lightning: 'lightning.png',
  electroball: 'electroball.png',
  leaf1: 'leaf1.png',
  leaf2: 'leaf2.png',
  energyball: 'energyball.png',
  petal: 'petal.png',
  moon: 'moon.png',
  purplewisp: 'purplewisp.png',
  mistball: 'mistball.png',
  shadowball: 'shadowball.png',
  blackwisp: 'blackwisp.png',
  poisonwisp: 'poisonwisp.png',
  leftslash: 'leftslash.png',
  rightslash: 'rightslash.png',
  leftclaw: 'leftclaw.png',
  rightclaw: 'rightclaw.png',
  fist: 'fist.png',
  rock1: 'rock1.png',
  rock2: 'rock2.png',
  sword: 'sword.png',
  wisp: 'wisp.png',
  impact: 'impact.png',
  hitmarker: 'hitmarker.png',
  shine: 'shine.png',
  pokeball: 'pokeball.png',
  heart: 'heart.png',
  cb_psychichit: 'cb_psychichit.png',
  cb_shadowimpact: 'cb_shadowimpact.png',
  cb_groundquake: 'cb_groundquake.png',
  cb_giantring: 'cb_giantring.png',
  cb_slash: 'cb_slash.png',
  cb_hit: 'cb_hit.png',
  cb_bigfist: 'cb_bigfist.png',
  cb_water_ripple: 'cb_water_ripple.png',
  cb_energyorb: 'cb_energyorb.png',
  cb_godray: 'cb_godray.png',
  cb_shockburst: 'cb_shockburst.png',
  cb_megalightning: 'cb_megalightning.png'
};

const vfxImgCache = new Map();
let vfxPreloaded = false;

function getVfxImg(key) {
  if (!hasBrowserDom() || typeof Image !== 'function') return null;
  const file = VFX_SPRITE_FILES[key];
  if (!file) return null;
  let rec = vfxImgCache.get(key);
  if (!rec) {
    const img = new Image();
    rec = { img, loaded: false, broken: false };
    img.onload = () => { rec.loaded = true; };
    img.onerror = () => { rec.broken = true; };
    img.src = `assets/vfx/${file}`;
    vfxImgCache.set(key, rec);
  }
  return (rec.loaded && !rec.broken && rec.img.naturalWidth > 0) ? rec.img : null;
}

function preloadCoreVfx() {
  if (vfxPreloaded || !hasBrowserDom() || typeof Image !== 'function') return;
  vfxPreloaded = true;
  for (const key of Object.keys(VFX_SPRITE_FILES)) {
    getVfxImg(key);
  }
}

function drawSprite(ctx, key, x, y, w, h = w, opts = {}) {
  const img = getVfxImg(key);
  if (!img) return false;
  const {
    rot = 0,
    alpha = 1,
    blend = null,
    scaleX = 1,
    scaleY = 1,
    pixelated = false
  } = opts;
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = clamp(alpha, 0, 1);
  if (blend) ctx.globalCompositeOperation = blend;
  ctx.imageSmoothingEnabled = !pixelated;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
  ctx.drawImage(img, -w * 0.5, -h * 0.5, w, h);
  ctx.restore();
  return true;
}

function drawFlipbook(ctx, key, frames, dir, progress, x, y, w, h = w, opts = {}) {
  const img = getVfxImg(key);
  if (!img) return false;
  const fIdx = clamp(Math.floor(clamp(progress, 0, 0.9999) * frames), 0, frames - 1);
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const sx = dir === 'h' ? (fIdx * (iw / frames)) : 0;
  const sy = dir === 'v' ? (fIdx * (ih / frames)) : 0;
  const sw = dir === 'h' ? (iw / frames) : iw;
  const sh = dir === 'v' ? (ih / frames) : ih;
  const {
    rot = 0,
    alpha = 1,
    blend = null,
    pixelated = false
  } = opts;
  ctx.save();
  if (alpha < 1) ctx.globalAlpha = clamp(alpha, 0, 1);
  if (blend) ctx.globalCompositeOperation = blend;
  ctx.imageSmoothingEnabled = !pixelated;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(img, sx, sy, sw, sh, -w * 0.5, -h * 0.5, w, h);
  ctx.restore();
  return true;
}

function drawSpritePair(ctx, key, x, y, w, h = w, opts = {}) {
  const { hotCore = true, hotScale = 0.90, hotAlpha = 0.52, alpha = 1, ...rest } = opts;
  drawSprite(ctx, key, x, y, w, h, { ...rest, alpha, blend: null });
  if (hotCore && alpha > 0.05) {
    drawSprite(ctx, key, x, y, w * hotScale, h * hotScale, {
      ...rest,
      alpha: alpha * hotAlpha,
      blend: 'lighter'
    });
  }
}

function drawFlipbookPair(ctx, key, frames, dir, progress, x, y, w, h = w, opts = {}) {
  const { hotCore = true, hotAlpha = 0.50, alpha = 1, ...rest } = opts;
  drawFlipbook(ctx, key, frames, dir, progress, x, y, w, h, { ...rest, alpha, blend: null });
  if (hotCore && alpha > 0.05) {
    drawFlipbook(ctx, key, frames, dir, progress, x, y, w * 0.92, h * 0.92, {
      ...rest,
      alpha: alpha * hotAlpha,
      blend: 'lighter'
    });
  }
}

function drawSwordShieldContrastPool(ctx, x, y, radius, alpha, deepRgb = '12, 18, 36', midRgb = '214, 40, 40') {
  if (alpha <= 0.01 || radius <= 2) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(x, y, radius * 0.06, x, y, radius);
  g.addColorStop(0, `rgba(10, 14, 28, ${(alpha * 0.62).toFixed(3)})`);
  g.addColorStop(0.38, `rgba(${deepRgb}, ${(alpha * 0.48).toFixed(3)})`);
  g.addColorStop(0.72, `rgba(${midRgb}, ${(alpha * 0.24).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawContrastBeam(ctx, x1, y1, cx, cy, x2, y2, outerColor, innerColor, outerW, innerW) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = outerColor;
  ctx.lineWidth = outerW;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();

  ctx.strokeStyle = innerColor;
  ctx.lineWidth = innerW;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawTaperedSlashArc(ctx, x1, y1, x2, y2, arch, halfW, outerColor, bodyColor, coreColor, alpha = 1) {
  if (alpha <= 0.01) return;
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx1 = mx + nx * (arch + halfW);
  const cy1 = my + ny * (arch + halfW);
  const cx2 = mx + nx * (arch - halfW);
  const cy2 = my + ny * (arch - halfW);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.globalCompositeOperation = 'source-over';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx1, cy1, x2, y2);
  ctx.quadraticCurveTo(cx2, cy2, x1, y1);
  ctx.closePath();
  ctx.fillStyle = bodyColor;
  ctx.fill();
  ctx.strokeStyle = outerColor;
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  const innerW = halfW * 0.42;
  ctx.beginPath();
  ctx.moveTo(lerp(x1, x2, 0.08), lerp(y1, y2, 0.08));
  ctx.quadraticCurveTo(mx + nx * (arch + innerW), my + ny * (arch + innerW), lerp(x1, x2, 0.92), lerp(y1, y2, 0.92));
  ctx.quadraticCurveTo(mx + nx * (arch - innerW), my + ny * (arch - innerW), lerp(x1, x2, 0.08), lerp(y1, y2, 0.08));
  ctx.closePath();
  ctx.fillStyle = coreColor;
  ctx.fill();
  ctx.restore();
}

function drawSwordShieldHitBurst(ctx, x, y, prog, mainRgb = '214, 40, 40', accentRgb = '255, 255, 255', deepRgb = '15, 23, 42') {
  if (prog <= 0 || prog >= 1) return;
  const fade = 1 - prog;
  const rGlow = 56 + easeOutCubic(prog) * 148;

  drawSwordShieldContrastPool(ctx, x, y, rGlow * 1.15, fade * 0.88, deepRgb, mainRgb);

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(x, y, 4, x, y, rGlow);
  g.addColorStop(0, `rgba(${accentRgb}, ${(fade * 0.94).toFixed(3)})`);
  g.addColorStop(0.32, `rgba(${mainRgb}, ${(fade * 0.82).toFixed(3)})`);
  g.addColorStop(0.68, `rgba(${deepRgb}, ${(fade * 0.34).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rGlow, 0, Math.PI * 2);
  ctx.fill();

  // Wyndon kinetic expanding shock ring with dark rim so it pops over pure white
  const ringR = 24 + easeOutCubic(prog) * 124;
  ctx.strokeStyle = `rgba(15, 23, 42, ${(fade * 0.56).toFixed(3)})`;
  ctx.lineWidth = Math.max(2, 9 * fade);
  ctx.beginPath();
  ctx.arc(x, y, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(${mainRgb}, ${(fade * 0.95).toFixed(3)})`;
  ctx.lineWidth = Math.max(1.5, 5 * fade);
  ctx.beginPath();
  ctx.arc(x, y, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp Sword & Shield Wyndon kinetic cross-rays with crisp dark contour
  if (prog < 0.68) {
    const sf = Math.sin((prog / 0.68) * Math.PI);
    const lenX = 148 * sf;
    const lenY = 58 * sf;
    const buildStar = () => {
      ctx.beginPath();
      ctx.moveTo(x - lenX, y);
      ctx.lineTo(x, y - 7 * sf);
      ctx.lineTo(x + lenX, y);
      ctx.lineTo(x, y + 7 * sf);
      ctx.closePath();
      ctx.moveTo(x, y - lenY);
      ctx.lineTo(x + 6 * sf, y);
      ctx.lineTo(x, y + lenY);
      ctx.lineTo(x - 6 * sf, y);
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.strokeStyle = `rgba(${deepRgb}, ${(sf * 0.65).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    buildStar();
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 255, 255, ${(sf * 0.98).toFixed(3)})`;
    buildStar();
    ctx.fill();
  }
  ctx.restore();
}

// --- Element-specific VFX effect builders ---

function buildAttackEffect(ev, src, dst, benchPoints, startMs) {
  const type = String(ev.energyType || 'colorless').toLowerCase();
  const pal = ENERGY_PALETTES[type] || ENERGY_PALETTES.colorless;
  const duration = type === 'psychic' || type === 'fairy'
    ? 960
    : (type === 'metal' || type === 'dragon' ? 880 : 780);

  const fx = {
    kind: 'attack',
    element: type,
    pal,
    src,
    dst,
    benchPoints,
    startMs,
    duration,
    particles: []
  };

  if (type === 'fire') {
    for (let i = 0; i < 6; i++) {
      fx.particles.push({
        subkind: 'volley',
        delay: i * 0.042,
        arcSide: (i % 2 === 0 ? -1 : 1) * randRange(18, 48),
        size: randRange(44, 62),
        sprite: i % 2 === 0 ? 'flareball' : 'fireball'
      });
    }
    for (let i = 0; i < 24; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(65, 210);
      fx.particles.push({
        subkind: 'ember',
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - randRange(45, 130),
        size: randRange(22, 38),
        spin: randRange(-8, 8),
        delay: 0.16 + randRange(0, 0.16),
        sprite: i % 3 === 0 ? 'flareball' : 'fireball'
      });
    }
  } else if (type === 'water') {
    for (let i = 0; i < 7; i++) {
      fx.particles.push({
        subkind: 'stream',
        delay: i * 0.036,
        ctrlOff: (i - 3) * 14,
        size: randRange(42, 66),
        sprite: i % 3 === 0 ? 'iceball' : 'waterwisp'
      });
    }
    for (let i = 0; i < 22; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(75, 210);
      fx.particles.push({
        subkind: 'splash',
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - randRange(28, 88),
        size: randRange(24, 42),
        delay: 0.15 + randRange(0, 0.16),
        sprite: i % 4 === 0 ? 'iceball' : 'waterwisp'
      });
    }
  } else if (type === 'lightning') {
    for (let b = 0; b < 3; b++) {
      fx.particles.push({
        subkind: 'bolt',
        xOff: (b - 1) * 32 + randRange(-8, 8),
        delay: b * 0.06,
        flip: b % 2 === 1 ? -1 : 1,
        scale: b === 0 ? 1.05 : 0.84
      });
    }
    for (let i = 0; i < 18; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(90, 240);
      fx.particles.push({
        subkind: 'spark',
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(22, 36),
        delay: 0.08 + randRange(0, 0.14)
      });
    }
  } else if (type === 'grass') {
    for (let i = 0; i < 24; i++) {
      fx.particles.push({
        baseAngle: (i / 24) * Math.PI * 2 + randRange(-0.2, 0.2),
        radius: randRange(26, 98),
        heightOff: randRange(-55, 42),
        spin: randRange(5.5, 10.5),
        size: randRange(24, 38),
        sprite: i % 4 === 0 ? 'petal' : (i % 2 === 0 ? 'leaf1' : 'leaf2'),
        delay: randRange(0, 0.14)
      });
    }
  } else if (type === 'psychic' || type === 'fairy') {
    const origins = benchPoints.length
      ? benchPoints
      : [
          { x: src.x - 110, y: src.y + 42 },
          { x: src.x, y: src.y + 68 },
          { x: src.x + 110, y: src.y + 42 }
        ];
    for (let i = 0; i < origins.length; i++) {
      const o = origins[i];
      for (let k = 0; k < 3; k++) {
        fx.particles.push({
          subkind: 'gather',
          ox: o.x + randRange(-14, 14),
          oy: o.y + randRange(-10, 10),
          ctrlX: lerp(o.x, src.x, 0.5) + (o.x < src.x ? -45 : 45) + randRange(-18, 18),
          ctrlY: Math.min(o.y, src.y) - randRange(42, 95),
          delay: k * 0.048,
          size: randRange(32, 46),
          sprite: (k + i) % 2 === 0 ? 'purplewisp' : 'mistball'
        });
      }
    }
    for (let i = 0; i < 16; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(80, 225);
      fx.particles.push({
        subkind: 'burst',
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(26, 44),
        sprite: i % 2 === 0 ? 'mistball' : 'shine'
      });
    }
  } else if (type === 'darkness') {
    for (let i = 0; i < 18; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(70, 195);
      fx.particles.push({
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(32, 52),
        sprite: i % 3 === 0 ? 'purplewisp' : (i % 3 === 1 ? 'blackwisp' : 'poisonwisp'),
        delay: 0.16 + randRange(0, 0.16)
      });
    }
  } else if (type === 'fighting') {
    for (let i = 0; i < 5; i++) {
      fx.particles.push({
        subkind: 'punch',
        delay: 0.06 + i * 0.075,
        ox: randRange(-42, 42),
        oy: randRange(-34, 34),
        rot: randRange(-0.55, 0.55),
        size: randRange(50, 68)
      });
    }
    for (let i = 0; i < 12; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(85, 220);
      fx.particles.push({
        subkind: 'rock',
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - randRange(70, 145),
        rot: randRange(0, Math.PI * 2),
        vRot: randRange(-9, 9),
        size: randRange(26, 40),
        sprite: i % 2 === 0 ? 'rock1' : 'rock2',
        delay: 0.14 + randRange(0, 0.12)
      });
    }
  } else if (type === 'metal') {
    // Behemoth Blade X-cleave + golden-crimson Sword & Shield sparks
    for (let i = 0; i < 16; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(110, 265);
      fx.particles.push({
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(28, 44),
        rot: ang,
        delay: 0.16 + randRange(0, 0.14)
      });
    }
  } else if (type === 'dragon') {
    // Draco Meteor descending cerulean/gold-crimson meteor salvo
    for (let i = 0; i < 7; i++) {
      const ex = dst.x + randRange(-72, 72);
      const ey = dst.y + randRange(-48, 52);
      fx.particles.push({
        delay: i * 0.058,
        startX: ex - randRange(95, 165),
        startY: ey - randRange(190, 265),
        endX: ex,
        endY: ey,
        size: randRange(44, 64),
        sprite: i % 2 === 0 ? 'bluefireball' : 'flareball'
      });
    }
  } else {
    // Colorless: Sword & Shield kinetic rush + star burst
    for (let i = 0; i < 16; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(95, 250);
      fx.particles.push({
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(28, 46),
        rot: ang,
        delay: 0.10 + randRange(0, 0.12)
      });
    }
  }

  return fx;
}

function renderAttackEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { element, src, dst } = fx;

  ctx.save();

  if (element === 'fire') {
    if (t < 0.48) {
      const bt = easeOutCubic(clamp(t / 0.36, 0, 1));
      const ba = 1 - clamp((t - 0.30) / 0.18, 0, 1);
      drawContrastBeam(
        ctx,
        src.x, src.y,
        lerp(src.x, dst.x, 0.5), Math.min(src.y, dst.y) - 52,
        lerp(src.x, dst.x, bt), lerp(src.y, dst.y, bt),
        `rgba(127, 29, 29, ${(ba * 0.72).toFixed(3)})`,
        `rgba(249, 115, 22, ${(ba * 0.92).toFixed(3)})`,
        18, 8
      );
    }
    if (t >= 0.14) {
      const it = clamp((t - 0.14) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, it, '234, 88, 12', '254, 240, 138', '127, 29, 29');
      drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', it, dst.x, dst.y + 12, 240, 146, { alpha: 1 - it * 0.55 });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', it, dst.x, dst.y, 184, 184, { alpha: 1 - it * 0.35 });
      if (it < 0.72) {
        const sf = 1 - it / 0.72;
        drawSpritePair(ctx, 'impact', dst.x, dst.y, 168 * (0.7 + it * 0.8), 156 * (0.7 + it * 0.8), { alpha: sf });
      }
    }
    for (const p of fx.particles) {
      if (p.subkind === 'volley') {
        const pt = clamp((t - p.delay) / 0.36, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const u = 1 - pt;
        const ctrlX = lerp(src.x, dst.x, 0.5) + p.arcSide;
        const ctrlY = Math.min(src.y, dst.y) - 58;
        const px = u * u * src.x + 2 * u * pt * ctrlX + pt * pt * dst.x;
        const py = u * u * src.y + 2 * u * pt * ctrlY + pt * pt * dst.y;
        const s = p.size * 1.35 * (0.8 + pt * 0.4);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * 10, alpha: 0.98 });
      } else if (p.subkind === 'ember') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dst.x + p.vx * pt * 0.84;
        const py = dst.y + p.vy * pt * 0.88;
        const s = p.size * 1.35 * (1 - pt * 0.32);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * p.spin, alpha: 1 - pt * 0.85 });
      }
    }
  } else if (element === 'water') {
    if (t < 0.46) {
      const bt = easeOutCubic(clamp(t / 0.36, 0, 1));
      const ba = 1 - clamp((t - 0.28) / 0.18, 0, 1);
      drawContrastBeam(
        ctx,
        src.x, src.y,
        lerp(src.x, dst.x, 0.5), Math.min(src.y, dst.y) - 58,
        lerp(src.x, dst.x, bt), lerp(src.y, dst.y, bt),
        `rgba(12, 74, 110, ${(ba * 0.72).toFixed(3)})`,
        `rgba(56, 189, 248, ${(ba * 0.95).toFixed(3)})`,
        20, 9
      );
    }
    if (t >= 0.14) {
      const wt = clamp((t - 0.14) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, wt, '2, 132, 199', '224, 242, 254', '12, 74, 110');
      drawFlipbookPair(ctx, 'cb_water_ripple', 9, 'h', wt, dst.x, dst.y + 18, 224, 116, { alpha: 1 - wt * 0.45 });
      drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', wt, dst.x, dst.y + 12, 212, 128, { alpha: 1 - wt * 0.5 });
      if (wt < 0.65) {
        drawSpritePair(ctx, 'hitmarker', dst.x, dst.y, 148 * (0.75 + wt * 0.65), 148 * (0.75 + wt * 0.65), { alpha: 1 - wt / 0.65 });
      }
    }
    for (const p of fx.particles) {
      if (p.subkind === 'stream') {
        const pt = clamp((t - p.delay) / 0.38, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const u = 1 - pt;
        const ctrlX = lerp(src.x, dst.x, 0.5) + p.ctrlOff;
        const ctrlY = Math.min(src.y, dst.y) - 64;
        const px = u * u * src.x + 2 * u * pt * ctrlX + pt * pt * dst.x;
        const py = u * u * src.y + 2 * u * pt * ctrlY + pt * pt * dst.y;
        drawSpritePair(ctx, p.sprite, px, py, p.size * 1.32, p.size * 1.32, { rot: pt * 8, alpha: 0.96 });
      } else if (p.subkind === 'splash') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dst.x + p.vx * pt * 0.84;
        const py = dst.y + p.vy * pt * 0.82 + pt * pt * 98;
        const s = p.size * 1.32 * (1 - pt * 0.28);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * 6, alpha: 1 - pt * 0.85 });
      }
    }
  } else if (element === 'lightning') {
    if (t >= 0.04) {
      const lt = clamp((t - 0.04) / 0.74, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, lt, '234, 179, 8', '254, 249, 195', '30, 27, 75');
      drawSpritePair(ctx, 'electroball', dst.x, dst.y, 166 * (0.65 + lt * 0.55), 166 * (0.65 + lt * 0.55), {
        rot: t * 14,
        alpha: 1 - lt * 0.75
      });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', lt, dst.x, dst.y, 192, 192, { alpha: 1 - lt * 0.5 });
    }
    for (const p of fx.particles) {
      if (p.subkind === 'bolt') {
        const bt = clamp((t - p.delay) / 0.54, 0, 1);
        if (bt <= 0 || bt >= 1) continue;
        const flicker = bt < 0.7 ? (Math.sin(bt * 58) > -0.45 ? 1 : 0.45) : (1 - bt) / 0.3;
        const bx = dst.x + p.xOff;
        const by = dst.y - 88 * p.scale;
        drawContrastBeam(
          ctx,
          bx - 12 * p.flip, Math.max(48, by - 84),
          bx + 24 * p.flip, by - 4,
          bx, dst.y + 8,
          `rgba(30, 27, 75, ${(flicker * 0.78).toFixed(3)})`,
          `rgba(250, 204, 21, ${(flicker * 0.96).toFixed(3)})`,
          11 * p.scale, 5 * p.scale
        );
        drawSpritePair(ctx, 'lightning', bx, by, 126 * p.scale, 245 * p.scale, {
          alpha: flicker,
          scaleX: p.flip
        });
        drawSpritePair(ctx, 'cb_megalightning', bx, dst.y - 82 * p.scale, 26 * p.scale, 224 * p.scale, {
          alpha: flicker * 0.94,
          pixelated: true
        });
      } else if (p.subkind === 'spark') {
        const pt = clamp((t - p.delay) / 0.65, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dst.x + p.vx * pt * 0.78;
        const py = dst.y + p.vy * pt * 0.78;
        drawSpritePair(ctx, 'shine', px, py, p.size * 1.35, p.size * 1.65, { rot: pt * 8, alpha: 1 - pt * 0.8 });
      }
    }
  } else if (element === 'grass') {
    if (t >= 0.12) {
      const gt = clamp((t - 0.12) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, gt, '22, 163, 74', '240, 253, 244', '20, 83, 45');
      drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', gt, dst.x, dst.y + 10, 224, 134, { alpha: 1 - gt * 0.55 });
      if (gt < 0.65) {
        drawSpritePair(ctx, 'impact', dst.x, dst.y, 152, 142, { alpha: 1 - gt / 0.65 });
      }
    }
    const travel = easeOutCubic(clamp(t / 0.36, 0, 1));
    if (t < 0.44) {
      const oa = 1 - clamp((t - 0.28) / 0.16, 0, 1);
      const ex = lerp(src.x, dst.x, travel);
      const ey = lerp(src.y, dst.y, travel) - Math.sin(travel * Math.PI) * 44;
      drawSpritePair(ctx, 'energyball', ex, ey, 94, 94, { rot: t * 12, alpha: oa });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.84, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ang = p.baseAngle + pt * p.spin;
      const rad = p.radius * (0.5 + easeOutCubic(pt) * 1.05);
      const px = dst.x + Math.cos(ang) * rad;
      const py = dst.y + p.heightOff - pt * 58 + Math.sin(ang) * rad * 0.38;
      drawSprite(ctx, p.sprite, px, py, p.size * 1.38, p.size * 1.38, {
        rot: ang + pt * 5,
        alpha: 1 - clamp((pt - 0.6) / 0.4, 0, 1)
      });
    }
  } else if (element === 'psychic' || element === 'fairy') {
    const moonHomeX = src.x;
    const moonHomeY = src.y - 36;
    if (t < 0.46) {
      for (const p of fx.particles) {
        if (p.subkind !== 'gather') continue;
        const gt = clamp((t - p.delay) / 0.30, 0, 1);
        if (gt <= 0 || gt >= 1) continue;
        const u = 1 - gt;
        const px = u * u * p.ox + 2 * u * gt * p.ctrlX + gt * gt * moonHomeX;
        const py = u * u * p.oy + 2 * u * gt * p.ctrlY + gt * gt * moonHomeY;
        drawSpritePair(ctx, p.sprite, px, py, p.size * 1.32, p.size * 1.32, { rot: gt * 9, alpha: 0.96 });
      }
    }
    if (t < 0.60) {
      let mx = moonHomeX;
      let my = moonHomeY;
      let mr = 54 + easeOutCubic(clamp(t / 0.34, 0, 1)) * 72;
      if (t >= 0.34) {
        const lf = easeInOutQuad((t - 0.34) / 0.24);
        mx = lerp(moonHomeX, dst.x, lf);
        my = lerp(moonHomeY, dst.y, lf) - Math.sin(lf * Math.PI) * 42;
        mr = lerp(124, 146, lf);
      }
      drawSwordShieldContrastPool(ctx, mx, my, mr * 1.05, 0.72, '59, 7, 100', '192, 132, 252');
      drawSpritePair(ctx, 'mistball', mx, my, mr * 1.24, mr * 1.24, { rot: -t * 6, alpha: 0.92 });
      drawSpritePair(ctx, 'moon', mx, my, mr, mr, { rot: t * 3.5, alpha: 0.98 });
    }
    if (t >= 0.46) {
      const dt = clamp((t - 0.46) / 0.54, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, dt, '168, 85, 247', '254, 240, 138', '59, 7, 100');
      drawFlipbookPair(ctx, 'cb_psychichit', 22, 'h', dt, dst.x, dst.y, 212, 212, { alpha: 1 - dt * 0.25 });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', dt, dst.x, dst.y, 186, 186, { alpha: 1 - dt * 0.45 });
      for (const p of fx.particles) {
        if (p.subkind !== 'burst') continue;
        const px = dst.x + p.vx * dt * 0.85;
        const py = dst.y + p.vy * dt * 0.85;
        drawSpritePair(ctx, p.sprite, px, py, p.size * 1.32, p.size * 1.48, { rot: dt * 7, alpha: 1 - dt * 0.8 });
      }
    }
  } else if (element === 'darkness') {
    const travel = easeOutCubic(clamp(t / 0.34, 0, 1));
    if (t < 0.38) {
      const ox = lerp(src.x, dst.x, travel);
      const oy = lerp(src.y, dst.y, travel) - Math.sin(travel * Math.PI) * 36;
      drawSpritePair(ctx, 'shadowball', ox, oy, 106, 106, { rot: -t * 12, alpha: 1 - clamp((t - 0.24) / 0.14, 0, 1) });
    }
    if (t >= 0.14) {
      const st = clamp((t - 0.14) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, st, '147, 51, 234', '243, 232, 255', '30, 27, 75');
      drawFlipbookPair(ctx, 'cb_shadowimpact', 8, 'h', st, dst.x, dst.y, 206, 206, { alpha: 1 - st * 0.35 });
      if (st < 0.62) {
        const sl = clamp(st / 0.50, 0, 1);
        drawFlipbookPair(ctx, 'cb_slash', 5, 'v', sl, dst.x, dst.y, 196, 196, { rot: -0.45, alpha: 1 - sl * 0.35 });
        drawSprite(ctx, 'leftclaw', dst.x - 16 + sl * 24, dst.y - 12 + sl * 20, 114, 152, { alpha: 1 - sl * 0.85, rot: -0.25 });
        drawSprite(ctx, 'rightclaw', dst.x + 16 - sl * 24, dst.y - 12 + sl * 20, 114, 152, { alpha: 1 - sl * 0.85, rot: 0.25 });
      }
      for (const p of fx.particles) {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        drawSprite(ctx, p.sprite, dst.x + p.vx * pt * 0.82, dst.y + p.vy * pt * 0.82, p.size * 1.32, p.size * 1.32, {
          rot: pt * 7,
          alpha: 1 - pt * 0.85
        });
      }
    }
  } else if (element === 'fighting') {
    if (t >= 0.12) {
      const ft = clamp((t - 0.12) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, ft, '234, 88, 12', '254, 215, 170', '124, 45, 18');
      drawFlipbookPair(ctx, 'cb_groundquake', 10, 'h', ft, dst.x, dst.y + 18, 256, 148, { alpha: 1 - ft * 0.45 });
      drawFlipbook(ctx, 'cb_bigfist', 9, 'h', clamp(ft * 1.25, 0, 1), dst.x, dst.y - 6, 168, 168, { alpha: 1 - ft * 0.85 });
      if (ft < 0.65) {
        drawSpritePair(ctx, 'impact', dst.x, dst.y, 158, 148, { alpha: 1 - ft / 0.65 });
      }
    }
    for (const p of fx.particles) {
      if (p.subkind === 'punch') {
        const pt = clamp((t - p.delay) / 0.30, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const pop = Math.sin(pt * Math.PI);
        drawSprite(ctx, 'fist', dst.x + p.ox, dst.y + p.oy, p.size * 1.35 * (0.75 + pop * 0.45), p.size * 1.35 * (0.75 + pop * 0.45), {
          rot: p.rot,
          alpha: pop
        });
      } else if (p.subkind === 'rock') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dst.x + p.vx * pt * 0.82;
        const py = dst.y + p.vy * pt * 0.82 + pt * pt * 195;
        drawSprite(ctx, p.sprite, px, py, p.size * 1.34, p.size * 1.54, {
          rot: p.rot + p.vRot * pt,
          alpha: 1 - clamp((pt - 0.6) / 0.4, 0, 1)
        });
      }
    }
  } else if (element === 'metal') {
    // Sword & Shield Behemoth Blade X-cleave + golden-crimson steel sparks
    if (t >= 0.14) {
      const mt = clamp((t - 0.14) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, mt, '214, 40, 40', '254, 240, 138', '15, 23, 42');
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', mt, dst.x, dst.y, 198, 198, { alpha: 1 - mt * 0.45 });
      drawSpritePair(ctx, 'shine', dst.x, dst.y, 152 * (0.65 + mt * 0.7), 184 * (0.65 + mt * 0.7), { rot: mt * 3.2, alpha: 1 - mt * 0.65 });
    }
    if (t >= 0.05 && t < 0.72) {
      const st = clamp((t - 0.05) / 0.56, 0, 1);
      const ease = easeOutCubic(st);
      const a = Math.sin(st * Math.PI);
      const sOff = lerp(-76, 56, ease);
      // High-contrast Sword & Shield tapered X-cleave crescent blades
      drawTaperedSlashArc(
        ctx,
        dst.x - 132, dst.y - 102,
        lerp(dst.x - 132, dst.x + 132, ease), lerp(dst.y - 102, dst.y + 102, ease),
        -18, 17,
        'rgba(15, 23, 42, 0.92)',
        '#dc2626',
        '#ffffff',
        a
      );
      drawTaperedSlashArc(
        ctx,
        dst.x + 132, dst.y - 102,
        lerp(dst.x + 132, dst.x - 132, ease), lerp(dst.y - 102, dst.y + 102, ease),
        18, 17,
        'rgba(15, 23, 42, 0.92)',
        '#f59e0b',
        '#fef9c3',
        a
      );
      drawSpritePair(ctx, 'sword', dst.x + sOff, dst.y - 46 + sOff * 0.55, 82, 168, { rot: -0.78, alpha: a });
      drawSpritePair(ctx, 'sword', dst.x - sOff, dst.y - 46 + sOff * 0.55, 82, 168, { rot: 0.78, alpha: a });
      drawSpritePair(ctx, 'leftslash', dst.x, dst.y, 166 * (0.75 + st * 0.45), 166 * (0.75 + st * 0.45), { alpha: a });
      drawSpritePair(ctx, 'rightslash', dst.x, dst.y, 166 * (0.75 + st * 0.45), 166 * (0.75 + st * 0.45), { alpha: a });
      drawFlipbookPair(ctx, 'cb_slash', 5, 'v', st, dst.x, dst.y, 206, 206, { rot: -0.55, alpha: a });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.65, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      drawSpritePair(ctx, 'shine', dst.x + p.vx * pt * 0.82, dst.y + p.vy * pt * 0.82, p.size * 1.36, p.size * 1.62, {
        rot: p.rot + pt * 5,
        alpha: 1 - pt * 0.78
      });
    }
  } else if (element === 'dragon') {
    // Draco Meteor descending cerulean & crimson dragonfire barrage
    if (t >= 0.16) {
      const dt = clamp((t - 0.16) / 0.76, 0, 1);
      drawSwordShieldHitBurst(ctx, dst.x, dst.y, dt, '14, 165, 233', '254, 240, 138', '15, 23, 42');
      drawFlipbookPair(ctx, 'cb_groundquake', 10, 'h', dt, dst.x, dst.y + 16, 240, 140, { alpha: 1 - dt * 0.45 });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', dt, dst.x, dst.y, 192, 192, { alpha: 1 - dt * 0.45 });
      if (dt < 0.62) {
        drawSpritePair(ctx, 'impact', dst.x, dst.y, 166, 156, { alpha: 1 - dt / 0.62 });
      }
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.44, 0, 1);
      if (pt <= 0) continue;
      if (pt < 1) {
        const q = easeInOutQuad(pt);
        const mx = lerp(p.startX, p.endX, q);
        const my = lerp(p.startY, p.endY, q);
        drawContrastBeam(
          ctx,
          p.startX, p.startY,
          lerp(p.startX, mx, 0.5), lerp(p.startY, my, 0.5),
          mx, my,
          'rgba(15, 23, 42, 0.72)',
          'rgba(56, 189, 248, 0.92)',
          12, 5
        );
        drawSpritePair(ctx, p.sprite, mx, my, p.size * 1.32, p.size * 1.32, { rot: pt * 12, alpha: 0.98 });
      }
    }
  } else {
    // Colorless: Sword & Shield kinetic flash strike
    const kt = clamp(t / 0.76, 0, 1);
    drawSwordShieldHitBurst(ctx, dst.x, dst.y, kt, '214, 40, 40', '255, 255, 255', '15, 23, 42');
    drawFlipbookPair(ctx, 'cb_hit', 5, 'v', clamp(kt * 1.35, 0, 1), dst.x, dst.y, 174, 174, { alpha: 1 - kt * 0.5 });
    drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', kt, dst.x, dst.y + 10, 224, 134, { alpha: 1 - kt * 0.5 });
    if (kt < 0.65) {
      const sa = 1 - kt / 0.65;
      drawSpritePair(ctx, 'hitmarker', dst.x, dst.y, 154 * (0.7 + kt * 0.65), 154 * (0.7 + kt * 0.65), { alpha: sa });
      drawSpritePair(ctx, 'impact', dst.x, dst.y, 148, 142, { alpha: sa * 0.9 });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.65, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      drawSpritePair(ctx, 'shine', dst.x + p.vx * pt * 0.8, dst.y + p.vy * pt * 0.8, p.size * 1.36, p.size * 1.56, {
        rot: p.rot + pt * 6,
        alpha: 1 - pt * 0.8
      });
    }
  }

  ctx.restore();
}

// --- Heal, Energy, Evolve, KO effects (Sword & Shield Stadium Style) ---

function buildHealEffect(dst, startMs) {
  const particles = [];
  for (let i = 0; i < 14; i++) {
    particles.push({
      ox: randRange(-48, 48),
      oy: randRange(-8, 34),
      rise: randRange(70, 145),
      size: randRange(24, 38),
      delay: randRange(0, 0.28),
      sprite: i % 3 === 0 ? 'shine' : 'heart'
    });
  }
  return { kind: 'heal', dst, startMs, duration: 920, particles };
}

function renderHealEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { dst } = fx;
  ctx.save();
  const rt = clamp(t / 0.78, 0, 1);
  if (rt < 1) {
    drawSwordShieldHitBurst(ctx, dst.x, dst.y, rt, '22, 163, 74', '220, 252, 231', '6, 78, 59');
    drawFlipbookPair(ctx, 'cb_water_ripple', 9, 'h', rt, dst.x, dst.y + 14, 198, 98, { alpha: 1 - rt * 0.4 });
  }
  for (const p of fx.particles) {
    const pt = clamp((t - p.delay) / 0.72, 0, 1);
    if (pt <= 0 || pt >= 1) continue;
    const px = dst.x + p.ox + Math.sin(pt * 5) * 7;
    const py = dst.y + p.oy - easeOutCubic(pt) * p.rise;
    const a = pt < 0.2 ? pt / 0.2 : 1 - (pt - 0.2) / 0.8;
    const s = p.size * 1.3;
    drawSpritePair(ctx, p.sprite, px, py, s, s, { alpha: a, hotCore: p.sprite === 'shine' });
  }
  ctx.restore();
}

function buildEnergyEffect(src, dst, energyType, startMs) {
  const type = String(energyType || 'colorless').toLowerCase();
  const pal = ENERGY_PALETTES[type] || ENERGY_PALETTES.colorless;
  const spriteMap = {
    fire: 'fireball',
    water: 'waterwisp',
    lightning: 'electroball',
    grass: 'leaf1',
    psychic: 'purplewisp',
    fairy: 'mistball',
    fighting: 'rock1',
    darkness: 'blackwisp',
    metal: 'shine',
    dragon: 'bluefireball',
    colorless: 'wisp'
  };
  const sparks = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + randRange(-0.15, 0.15);
    sparks.push({ ang, dist: randRange(44, 92), size: randRange(22, 34) });
  }
  return {
    kind: 'energy',
    src,
    dst,
    pal,
    sprite: spriteMap[type] || 'wisp',
    startMs,
    duration: 720,
    sparks
  };
}

function renderEnergyEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { src, dst, pal } = fx;
  const travelFrac = 0.56;
  const ctrlX = lerp(src.x, dst.x, 0.5) + (src.x > dst.x ? 44 : -44);
  const ctrlY = Math.min(src.y, dst.y) - 118;

  ctx.save();
  if (t < travelFrac + 0.14) {
    const f = easeInOutQuad(clamp(t / travelFrac, 0, 1));
    const ba = t > travelFrac ? 0.35 : 0.92;
    drawContrastBeam(
      ctx,
      src.x, src.y,
      ctrlX, ctrlY,
      lerp(src.x, dst.x, f), lerp(src.y, dst.y, f),
      `rgba(15, 23, 42, ${(ba * 0.65).toFixed(3)})`,
      pal.main,
      11, 5.5
    );

    if (t <= travelFrac) {
      const u = 1 - f;
      const ox = u * u * src.x + 2 * u * f * ctrlX + f * f * dst.x;
      const oy = u * u * src.y + 2 * u * f * ctrlY + f * f * dst.y;
      drawSwordShieldContrastPool(ctx, ox, oy, 44, 0.72, '15, 23, 42', '56, 189, 248');
      drawFlipbookPair(ctx, 'cb_energyorb', 4, 'v', (t * 4) % 1, ox, oy, 72, 72);
      drawSpritePair(ctx, fx.sprite, ox, oy, 56, 56, { rot: t * 12 });
    }
  }

  if (t >= travelFrac) {
    const bt = clamp((t - travelFrac) / (1 - travelFrac), 0, 1);
    drawSwordShieldContrastPool(ctx, dst.x, dst.y, 118, (1 - bt) * 0.78, '15, 23, 42', '251, 191, 36');
    drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', bt, dst.x, dst.y + 6, 174, 104, { alpha: 1 - bt * 0.45 });
    for (const sp of fx.sparks) {
      const sx = dst.x + Math.cos(sp.ang) * sp.dist * easeOutCubic(bt);
      const sy = dst.y + Math.sin(sp.ang) * sp.dist * easeOutCubic(bt) * 0.72;
      drawSpritePair(ctx, 'shine', sx, sy, sp.size * 1.25, sp.size * 1.45, { rot: bt * 6, alpha: 1 - bt * 0.75 });
    }
  }
  ctx.restore();
}

function buildEvolveEffect(dst, startMs) {
  const stars = [];
  for (let i = 0; i < 18; i++) {
    stars.push({
      baseAngle: (i / 18) * Math.PI * 4,
      radius: randRange(30, 72),
      rise: randRange(125, 225),
      size: randRange(26, 42),
      delay: randRange(0, 0.25)
    });
  }
  return { kind: 'evolve', dst, startMs, duration: 960, stars };
}

function renderEvolveEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { dst } = fx;
  ctx.save();

  const pillarAlpha = t < 0.18 ? t / 0.18 : (t > 0.74 ? (1 - t) / 0.26 : 1);
  const pillarH = 290 * easeOutCubic(clamp(t * 1.45, 0, 1));
  drawSwordShieldContrastPool(ctx, dst.x, dst.y, 152, pillarAlpha * 0.86, '15, 23, 42', '37, 99, 235');

  // Wyndon royal cobalt-gold vertical evolution beam backing so godrays pop on white
  const colG = ctx.createLinearGradient(dst.x - 68, dst.y, dst.x + 68, dst.y);
  colG.addColorStop(0, 'rgba(37, 99, 235, 0)');
  colG.addColorStop(0.28, `rgba(29, 78, 216, ${(pillarAlpha * 0.62).toFixed(3)})`);
  colG.addColorStop(0.5, `rgba(254, 240, 138, ${(pillarAlpha * 0.85).toFixed(3)})`);
  colG.addColorStop(0.72, `rgba(29, 78, 216, ${(pillarAlpha * 0.62).toFixed(3)})`);
  colG.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = colG;
  ctx.fillRect(dst.x - 68, dst.y + 26 - pillarH, 136, pillarH);

  drawSpritePair(ctx, 'cb_godray', dst.x, dst.y + 24 - pillarH * 0.48, 154, pillarH, { alpha: pillarAlpha * 0.96 });
  drawSpritePair(ctx, 'cb_megalightning', dst.x - 32, dst.y - pillarH * 0.42, 24, pillarH * 0.88, {
    alpha: pillarAlpha * 0.9,
    pixelated: true
  });
  drawSpritePair(ctx, 'cb_megalightning', dst.x + 32, dst.y - pillarH * 0.42, 24, pillarH * 0.88, {
    alpha: pillarAlpha * 0.9,
    scaleX: -1,
    pixelated: true
  });
  drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', t, dst.x, dst.y + 22, 210, 92, { alpha: pillarAlpha * 0.96 });
  drawSpritePair(ctx, 'shine', dst.x, dst.y - 36, 152 * (0.7 + Math.sin(t * Math.PI) * 0.4), 182 * (0.7 + Math.sin(t * Math.PI) * 0.4), {
    rot: t * 4,
    alpha: pillarAlpha * 0.95
  });

  for (const st of fx.stars) {
    const pt = clamp((t - st.delay) / 0.72, 0, 1);
    if (pt <= 0 || pt >= 1) continue;
    const ang = st.baseAngle + pt * 7.5;
    const rx = st.radius * (1 - pt * 0.25);
    const px = dst.x + Math.cos(ang) * rx;
    const py = dst.y + 28 - pt * st.rise;
    const a = pt < 0.2 ? pt / 0.2 : 1 - (pt - 0.2) / 0.8;
    drawSpritePair(ctx, 'shine', px, py, st.size * 1.25, st.size * 1.45, { rot: pt * 7, alpha: a });
  }
  ctx.restore();
}

function buildKoEffect(src, discardDst, startMs) {
  return { kind: 'ko', src, discardDst, startMs, duration: 880 };
}

function renderKoEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { src, discardDst } = fx;
  ctx.save();

  // Pokéball Recall optical energy collapse + Wyndon crimson recall beam into Discard pile
  const bt = clamp(t / 0.62, 0, 1);
  if (bt < 1) {
    drawSwordShieldHitBurst(ctx, src.x, src.y, bt, '214, 40, 40', '255, 255, 255', '15, 23, 42');
    drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', bt, src.x, src.y, 192, 192, { alpha: 1 - bt * 0.45 });
    drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', bt, src.x, src.y + 10, 206, 122, { alpha: 1 - bt * 0.45 });
    drawSprite(ctx, 'pokeball', src.x, src.y, 68 * (1 - bt * 0.22), 68 * (1 - bt * 0.22), {
      rot: bt * 6,
      alpha: Math.min(1, Math.sin(bt * Math.PI) * 1.3)
    });
  }

  if (t >= 0.10) {
    const ct = easeInOutQuad(clamp((t - 0.10) / 0.84, 0, 1));
    const ctrlX = lerp(src.x, discardDst.x, 0.5);
    const ctrlY = Math.max(48, Math.min(src.y, discardDst.y) - 72);
    const u = 1 - ct;
    const cx = u * u * src.x + 2 * u * ct * ctrlX + ct * ct * discardDst.x;
    const cy = u * u * src.y + 2 * u * ct * ctrlY + ct * ct * discardDst.y;
    const alpha = ct > 0.84 ? (1 - ct) / 0.16 : 1;

    drawContrastBeam(
      ctx,
      src.x, src.y,
      ctrlX, ctrlY,
      cx, cy,
      `rgba(15, 23, 42, ${(alpha * 0.72).toFixed(3)})`,
      `rgba(214, 40, 40, ${(alpha * 0.96).toFixed(3)})`,
      lerp(18, 8, ct),
      lerp(10, 4, ct)
    );

    drawSprite(ctx, 'pokeball', cx, cy, lerp(54, 30, ct), lerp(54, 30, ct), {
      rot: ct * Math.PI * 4,
      alpha
    });
    drawSpritePair(ctx, 'shine', cx, cy, 52 * alpha, 52 * alpha, { rot: ct * 8, alpha: alpha * 0.9 });
  }
  ctx.restore();
}

// --- Sword & Shield Wyndon Broadcast Floating Damage & Heal Numerals ---

function buildFloatingNumber(x, y, text, tone, startMs, delayMs = 0, magnitude = 60) {
  return {
    x,
    y,
    text,
    tone, // 'damage' | 'heal'
    startMs: startMs + delayMs,
    duration: 980,
    magnitude
  };
}

function renderFloatingNumber(ctx, item, currentMs) {
  const elapsed = currentMs - item.startMs;
  if (elapsed < 0 || elapsed > item.duration) return;
  const t = elapsed / item.duration;

  let scale;
  if (t < 0.16) {
    scale = lerp(0.35, 1.44, easeOutBack(t / 0.16));
  } else if (t < 0.34) {
    scale = lerp(1.44, 1.0, easeOutCubic((t - 0.16) / 0.18));
  } else {
    scale = 1.0 + Math.sin((t - 0.34) * Math.PI) * 0.03;
  }

  const yOff = -easeOutCubic(t) * 64;
  const alpha = t < 0.74 ? 1 : (1 - t) / 0.26;
  const baseFont = item.tone === 'heal'
    ? 48
    : clamp(52 + Math.floor((item.magnitude || 0) / 40) * 4, 52, 74);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(item.x, item.y + yOff);
  ctx.scale(scale, scale);

  // Skewed Sword & Shield Wyndon athletic broadcast ribbon behind numeral
  const txtW = Math.max(66, item.text.length * (baseFont * 0.56) + 28);
  const barH = baseFont * 0.72;
  ctx.save();
  ctx.transform(1, 0, -0.22, 1, 0, 0);
  ctx.fillStyle = '#141820';
  ctx.fillRect(-txtW * 0.5 + 3, -barH * 0.5 + 3, txtW, barH);
  ctx.fillStyle = item.tone === 'heal' ? '#16a34a' : '#d62828';
  ctx.fillRect(-txtW * 0.5, -barH * 0.5, txtW, barH);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-txtW * 0.5, -barH * 0.5, 6, barH);
  ctx.restore();

  ctx.font = `900 ${baseFont}px BarlowCondensed, Impact, "Arial Black", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  ctx.fillStyle = '#141414';
  ctx.fillText(item.text, 3, 5);
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = Math.max(8, baseFont * 0.17);
  ctx.strokeText(item.text, 0, 0);

  const grad = ctx.createLinearGradient(0, -baseFont * 0.45, 0, baseFont * 0.45);
  if (item.tone === 'heal') {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#dcfce7');
    grad.addColorStop(1, '#86efac');
  } else {
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#fffbeb');
    grad.addColorStop(1, '#fde047');
  }
  ctx.fillStyle = grad;
  ctx.fillText(item.text, 0, 0);

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 3. Controller Implementation (mountArena3D + singleton syncArena3D)
// ---------------------------------------------------------------------------

function createArenaController(initialShellEl, opts = {}) {
  const state = {
    shellEl: initialShellEl || null,
    envCanvas: null,
    stadium: null,
    stadiumRequested: false,
    preview: null,
    vfxCanvas: null,
    envCtx: null,
    vfxCtx: null,
    theme: normalizeTheme(opts.theme),
    enabled: opts.enabled !== false,
    destroyed: false,
    rafId: 0,
    session: opts.session,
    outgoing: null,
    revealStart: 0,
    revealOrigin: null,
    vfxClockMs: 0,
    lastVfxWallMs: 0,
    w: 0,
    h: 0,
    dpr: 1,
    matRect: null,
    matMeasureTick: 0,
    activeFx: [],
    floatingNums: [],
    domFx: [], // { kind, side, slot, startMs, endMs, cls }
    resizeObserver: null,
    onWinResize: null,
    reduced: isReducedMotion(),
    envDirty: true
  };

  function bindCanvases(shellEl) {
    state.shellEl = shellEl || null;
    if (!shellEl || typeof shellEl.querySelector !== 'function') {
      state.envCanvas = null;
      state.vfxCanvas = null;
      state.envCtx = null;
      state.vfxCtx = null;
      return;
    }
    state.envCanvas = shellEl.querySelector('#ptcgp-3d-env-canvas');
    state.vfxCanvas = shellEl.querySelector('#ptcgp-3d-vfx-canvas');
    state.envCtx = state.envCanvas ? state.envCanvas.getContext('2d') : null;
    state.vfxCtx = state.vfxCanvas ? state.vfxCanvas.getContext('2d') : null;
    if (state.vfxCanvas) preloadCoreVfx();
    if (state.outgoing && state.envCanvas) {
      state.envCanvas.after(state.outgoing);
    }
    state.envDirty = true;
    state.matMeasureTick = 0;
    setupObservers();
    resize();
    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);
    drawEnvironment();
    if (state.outgoing && !state.revealStart) {
      const card = shellEl.querySelector('.ptcgp-stadium-card, .ptcgp-stadium-left')?.getBoundingClientRect();
      const view = state.envCanvas.getBoundingClientRect();
      state.revealOrigin = card?.width && view.width && view.height
        ? `${100 * (card.left + card.width / 2 - view.left) / view.width}% ${100 * (card.top + card.height / 2 - view.top) / view.height}%`
        : '17% 48%';
      state.revealStart = nowMs();
      revealVenue();
    }
    if (state.activeFx.length || state.floatingNums.length) drawVfx(vMs);
  }

  function advanceVfxClock(wallMs) {
    if (!state.lastVfxWallMs) {
      state.lastVfxWallMs = wallMs;
      state.vfxClockMs = wallMs;
      return state.vfxClockMs;
    }
    const rawDelta = Math.max(0, wallMs - state.lastVfxWallMs);
    state.lastVfxWallMs = wallMs;
    const hasFx = state.activeFx.length > 0 || state.floatingNums.length > 0 || state.domFx.length > 0;
    const step = (hasFx && !state.reduced) ? Math.min(rawDelta, 50) : rawDelta;
    state.vfxClockMs += step;
    return state.vfxClockMs;
  }

  function disconnectObservers() {
    if (state.resizeObserver) {
      try { state.resizeObserver.disconnect(); } catch {}
      state.resizeObserver = null;
    }
    if (state.onWinResize && hasBrowserDom()) {
      window.removeEventListener('resize', state.onWinResize);
      state.onWinResize = null;
    }
  }

  function setupObservers() {
    disconnectObservers();
    if (!hasBrowserDom() || !state.shellEl) return;
    state.onWinResize = () => {
      state.envDirty = true;
      resize();
      if (state.reduced) renderOnce();
    };
    window.addEventListener('resize', state.onWinResize, { passive: true });
    if (typeof ResizeObserver === 'function') {
      try {
        state.resizeObserver = new ResizeObserver(() => {
          state.envDirty = true;
          resize();
          if (state.reduced) renderOnce();
        });
        state.resizeObserver.observe(state.shellEl);
      } catch {
        state.resizeObserver = null;
      }
    }
  }

  function measureMat() {
    if (!state.shellEl || !state.envCanvas) {
      state.matRect = null;
      return;
    }
    const mat = state.shellEl.querySelector('.ptcgp-mat');
    if (!mat) {
      state.matRect = null;
      return;
    }
    const cr = state.envCanvas.getBoundingClientRect();
    const mr = mat.getBoundingClientRect();
    if (mr.width > 40 && mr.height > 40) {
      state.matRect = {
        left: mr.left - cr.left,
        top: mr.top - cr.top,
        width: mr.width,
        height: mr.height
      };
    }
  }

  function resize() {
    if (!hasBrowserDom()) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    state.dpr = dpr;

    const targetEl = state.envCanvas || state.vfxCanvas || state.shellEl;
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));

    const sizeChanged = w !== state.w || h !== state.h;
    state.w = w;
    state.h = h;

    for (const cv of [state.envCanvas, state.vfxCanvas]) {
      if (!cv) continue;
      const bw = Math.max(1, Math.round(w * dpr));
      const bh = Math.max(1, Math.round(h * dpr));
      if (cv.width !== bw || cv.height !== bh) {
        cv.width = bw;
        cv.height = bh;
        state.envDirty = true;
      }
    }
    if (sizeChanged || !state.matRect) {
      measureMat();
      state.envDirty = true;
    }
  }

  function reapplyActiveDomFx(tMs) {
    const shell = state.shellEl;
    if (!shell || !shell.isConnected) return;
    let needsShake = false;
    for (let i = state.domFx.length - 1; i >= 0; i--) {
      const dfx = state.domFx[i];
      if (tMs >= dfx.endMs) {
        // Clean up expired class
        if (dfx.kind === 'shell') {
          shell.classList.remove(dfx.cls);
        } else {
          const el = shell.querySelector(`.ptcgp-socket[data-side="${dfx.side}"][data-slot="${dfx.slot}"]`);
          if (el) el.classList.remove(dfx.cls);
        }
        state.domFx.splice(i, 1);
        continue;
      }
      if (tMs < dfx.startMs) continue;
      if (dfx.kind === 'shell') {
        needsShake = true;
        if (!shell.classList.contains(dfx.cls)) shell.classList.add(dfx.cls);
      } else {
        const el = shell.querySelector(`.ptcgp-socket[data-side="${dfx.side}"][data-slot="${dfx.slot}"]`);
        if (el && !el.classList.contains(dfx.cls)) el.classList.add(dfx.cls);
      }
    }
    if (!needsShake && shell.classList.contains('is-3d-shake')) {
      shell.classList.remove('is-3d-shake');
    }
  }

  // A single frame per venue/view size. The canvas underneath is also the
  // fallback for browsers that cannot create a separate WebGL context.
  function drawEnvironment() {
    if (!state.envDirty || !state.envCtx || state.w < 2 || state.h < 2) return;
    state.envDirty = false;
    if (!state.stadiumRequested) {
      state.stadiumRequested = true;
      Promise.all([import('three'), import('./swiss-stadium.mjs')]).then(([THREE, {createArenaStage}]) => {
        if (state.destroyed) return;
        const repaint = () => {
          if (state.destroyed || !state.enabled) return;
          state.envDirty = true;
          drawEnvironment();
        };
        state.stadium = createArenaStage(THREE, document.createElement('canvas'), repaint);
        repaint();
      }).catch(() => { /* Keep the bundled stage image. */ });
    }
    measureMat();
    const venue = ARENA_3D_THEMES.find(v => v.id === state.theme);
    if (state.stadium) {
      try {
        if (state.stadium.draw(state.envCtx, state.w, state.h, state.matRect, venue.scene)) {
          state.preview = null;
          state.envCanvas.dataset.rendered = venue.id;
          return;
        }
      } catch {
        state.stadium.dispose();
        state.stadium = null;
      }
    }
    delete state.envCanvas.dataset.rendered;
    const canvas = state.envCanvas;
    state.envCtx.clearRect(0, 0, canvas.width, canvas.height);
    if (state.w >= 960 || state.h <= state.w || !state.matRect) return;
    // CSS supplies an immediate fallback. Reframe that same image on phones
    // without depending on WebGL or on a particular network completion order.
    if (state.preview?.id !== venue.id) {
      const image = new Image();
      state.preview = { id: venue.id, image };
      image.onload = () => {
        if (state.destroyed || !state.enabled || image !== state.preview?.image) return;
        state.envDirty = true;
        drawEnvironment();
      };
      image.src = venuePreview(venue.id);
    }
    const image = state.preview.image;
    if (image.complete && image.naturalWidth) {
      paintVenue(state.envCtx, image, state.w, state.h, state.matRect.top, venue.scene, true);
    }
  }

  // Start at the stadium slot. Keep the outgoing canvas across DOM refreshes
  // so that an AI action partway through the reveal cannot restart the wave.
  function finishReveal() {
    state.outgoing?.remove();
    state.outgoing = null;
  }

  function revealVenue() {
    if (!state.outgoing) return;
    const elapsed = nowMs() - state.revealStart;
    if (elapsed >= 860) return finishReveal();
    const t = elapsed / 860;
    const radius = 154 * easeInOutQuad(t) - 46;
    state.outgoing.style.maskImage = `radial-gradient(ellipse farthest-corner at ${state.revealOrigin}, transparent ${radius}%, black ${radius + 46}%)`;
    state.outgoing.style.opacity = 1 - t * t;
  }

  function drawVfx(tMs) {
    if (!state.vfxCtx || !state.vfxCanvas || state.w < 2 || state.h < 2) return;
    const ctx = state.vfxCtx;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, state.w, state.h);

    for (let i = state.activeFx.length - 1; i >= 0; i--) {
      const fx = state.activeFx[i];
      const elapsed = tMs - fx.startMs;
      if (elapsed > fx.duration) {
        state.activeFx.splice(i, 1);
        continue;
      }
      if (elapsed < 0) continue;
      if (fx.kind === 'attack') renderAttackEffect(ctx, fx, elapsed);
      else if (fx.kind === 'heal') renderHealEffect(ctx, fx, elapsed);
      else if (fx.kind === 'energy') renderEnergyEffect(ctx, fx, elapsed);
      else if (fx.kind === 'evolve') renderEvolveEffect(ctx, fx, elapsed);
      else if (fx.kind === 'ko') renderKoEffect(ctx, fx, elapsed);
    }

    for (let i = state.floatingNums.length - 1; i >= 0; i--) {
      const num = state.floatingNums[i];
      if (tMs - num.startMs > num.duration) {
        state.floatingNums.splice(i, 1);
        continue;
      }
      renderFloatingNumber(ctx, num, tMs);
    }
  }

  function renderOnce() {
    if (state.destroyed || !state.enabled) return;
    resize();
    drawEnvironment();
    drawVfx(advanceVfxClock(nowMs()));
  }

  function stopLoop() {
    if (state.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(state.rafId);
    }
    state.rafId = 0;
  }

  function frame() {
    state.rafId = 0;
    if (state.destroyed || !state.enabled) return;
    if (!state.shellEl || !state.shellEl.isConnected) {
      // Shell disconnected from DOM — stop loop cleanly so no leaks occur
      return;
    }

    revealVenue();

    state.matMeasureTick++;
    if (state.matMeasureTick % 30 === 0) {
      resize();
      measureMat();
    }

    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);

    if (state.envDirty) drawEnvironment();

    if (state.activeFx.length || state.floatingNums.length) drawVfx(vMs);

    const hasRunningFx = state.activeFx.length > 0 || state.floatingNums.length > 0 || state.domFx.length > 0;
    if (!state.reduced || hasRunningFx) {
      scheduleFrame();
    }
  }

  function scheduleFrame() {
    if (state.rafId || state.destroyed || !state.enabled) return;
    if (typeof requestAnimationFrame !== 'function') return;
    state.rafId = requestAnimationFrame(frame);
  }

  function setTheme(theme, session = state.session) {
    const next = normalizeTheme(theme);
    if (state.session !== session || state.theme !== next) {
      finishReveal();
      if (state.session === session && !state.reduced && state.envCanvas && !state.envCanvas.isConnected) {
        const old = state.envCanvas;
        old.removeAttribute('id');
        old.style.setProperty('--venue-preview', state.shellEl.style.getPropertyValue('--venue-preview'));
        old.style.setProperty('--venue-ink', state.shellEl.style.getPropertyValue('--venue-ink'));
        old.classList.add('venue-outgoing');
        state.outgoing = old;
        state.revealStart = 0;
      }
      state.session = session;
      state.theme = next;
      state.envDirty = true;
      if (state.reduced && state.envCanvas?.isConnected) renderOnce();
    }
  }

  function setEnabled(enabled) {
    const next = enabled !== false;
    state.enabled = next;
    if (!next) {
      stopLoop();
      if (state.vfxCtx && state.vfxCanvas) {
        state.vfxCtx.clearRect(0, 0, state.vfxCanvas.width, state.vfxCanvas.height);
      }
      state.activeFx.length = 0;
      state.floatingNums.length = 0;
      state.domFx.length = 0;
    } else {
      state.envDirty = true;
      if (state.reduced) renderOnce();
      else scheduleFrame();
    }
  }

  function triggerFx(event, overrideShellEl) {
    if (state.destroyed || !state.enabled || !event || typeof event !== 'object') return;
    const shell = overrideShellEl || state.shellEl;
    if (!shell || !state.vfxCanvas) return;

    const canvasRect = state.vfxCanvas.getBoundingClientRect();
    if (!canvasRect || canvasRect.width < 2 || canvasRect.height < 2) return;

    const tMs = advanceVfxClock(nowMs());
    const kind = String(event.kind || '').toLowerCase();

    if (kind === 'attack') {
      const aSide = Number(event.attackerSide ?? 0) === 1 ? 1 : 0;
      const aSlot = Number(event.attackerSlot ?? 0) || 0;
      const tSide = Number(event.targetSide ?? (aSide === 0 ? 1 : 0)) === 1 ? 1 : 0;
      const tSlot = Number(event.targetSlot ?? 0) || 0;
      const dmg = Number(event.damage || 0);
      const element = String(event.energyType || 'colorless').toLowerCase();

      const src = resolveSlotCenter(shell, canvasRect, aSide, aSlot);
      const dst = resolveSlotCenter(shell, canvasRect, tSide, tSlot);
      const benchSlots = Array.isArray(event.benchSlots) ? event.benchSlots : [];
      const benchPoints = benchSlots
        .map((sIdx) => Number(sIdx))
        .filter((sIdx) => sIdx >= 1 && sIdx <= 3)
        .map((sIdx) => resolveSlotCenter(shell, canvasRect, aSide, sIdx));

      state.activeFx.push(buildAttackEffect(event, src, dst, benchPoints, tMs));

      // Trigger CSS combat choreography classes
      state.domFx.push({ kind: 'slot', side: aSide, slot: aSlot, startMs: tMs, endMs: tMs + 320, cls: 'is-3d-lunge' });
      const hitDelay = attackImpactDelay(element);
      state.domFx.push({ kind: 'slot', side: tSide, slot: tSlot, startMs: tMs + hitDelay, endMs: tMs + hitDelay + 360, cls: 'is-3d-hit' });
      if (dmg >= 80 && !state.reduced) {
        state.domFx.push({ kind: 'shell', side: 0, slot: 0, startMs: tMs + hitDelay, endMs: tMs + hitDelay + 260, cls: 'is-3d-shake' });
      }
      reapplyActiveDomFx(tMs);

      if (dmg > 0) {
        const numDelay = (element === 'psychic' || element === 'fairy') ? 470 : 160;
        state.floatingNums.push(buildFloatingNumber(
          dst.x + randRange(-10, 10),
          dst.y - 18,
          String(Math.round(dmg)),
          'damage',
          tMs,
          numDelay,
          dmg
        ));
      }
    } else if (kind === 'heal') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const amount = Number(event.amount || 0);
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      state.activeFx.push(buildHealEffect(dst, tMs));
      if (amount > 0) {
        state.floatingNums.push(buildFloatingNumber(dst.x, dst.y - 14, `+${Math.round(amount)}`, 'heal', tMs, 60, amount));
      }
    } else if (kind === 'energy') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const src = resolveEnergyZoneCenter(shell, canvasRect, side);
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      state.activeFx.push(buildEnergyEffect(src, dst, event.energyType, tMs));
    } else if (kind === 'evolve') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      state.activeFx.push(buildEvolveEffect(dst, tMs));
    } else if (kind === 'ko') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const src = resolveSlotCenter(shell, canvasRect, side, slot);
      const discardDst = resolveDiscardCenter(shell, canvasRect, side);
      state.activeFx.push(buildKoEffect(src, discardDst, tMs));
    }

    drawVfx(tMs);
    scheduleFrame();
  }

  function destroy() {
    state.destroyed = true;
    stopLoop();
    disconnectObservers();
    if (state.shellEl && state.shellEl.isConnected) {
      state.shellEl.classList.remove('is-3d-shake');
    }
    state.activeFx.length = 0;
    state.floatingNums.length = 0;
    state.domFx.length = 0;
    state.shellEl = null;
    state.envCanvas = null;
    finishReveal();
    state.stadium?.dispose();
    state.stadium = null;
    state.vfxCanvas = null;
    state.envCtx = null;
    state.vfxCtx = null;
  }

  if (hasBrowserDom() && initialShellEl) {
    bindCanvases(initialShellEl);
    if (state.enabled) {
      if (state.reduced) renderOnce();
      else scheduleFrame();
    }
  }

  return {
    setTheme,
    setEnabled,
    triggerFx,
    resize,
    destroy,
    _rebind: bindCanvases,
    _resume: () => {
      if (!state.destroyed && state.enabled) {
        if (state.reduced) renderOnce();
        else scheduleFrame();
      }
    },
    _isDestroyed: () => state.destroyed
  };
}

export function mountArena3D(shellEl, opts = { theme: 'swiss', enabled: true }) {
  if (!hasBrowserDom() || !shellEl) {
    return {
      setTheme() {},
      triggerFx() {},
      resize() {},
      destroy() {}
    };
  }
  const ctrl = createArenaController(shellEl, opts);
  return {
    setTheme: ctrl.setTheme,
    triggerFx: ctrl.triggerFx,
    resize: ctrl.resize,
    destroy: ctrl.destroy
  };
}

// Persistent singleton controller for syncArena3D so animations, diorama phase,
// and active combat VFX particles survive refreshPlayView() outerHTML re-renders!
let activeSyncCtrl = null;
let lastPlayedFxId = 0;
const seenShellMeta = typeof WeakMap === 'function' ? new WeakMap() : null;

export function syncArena3D(shellEl, { enabled = true, theme = 'swiss', session = null, fxEvents = [] } = {}) {
  if (!hasBrowserDom()) return null;

  const isEnabled = enabled !== false;
  if (!shellEl || !isEnabled) {
    if (activeSyncCtrl) {
      activeSyncCtrl.destroy();
      activeSyncCtrl = null;
    }
    if (!shellEl) {
      lastPlayedFxId = 0;
    }
    return null;
  }

  if (!activeSyncCtrl || activeSyncCtrl._isDestroyed()) {
    activeSyncCtrl = createArenaController(shellEl, { theme, session, enabled: true });
  } else {
    activeSyncCtrl.setTheme(theme, session);
    activeSyncCtrl.setEnabled(true);
    activeSyncCtrl._rebind(shellEl);
    activeSyncCtrl._resume();
  }

  if (seenShellMeta) {
    seenShellMeta.set(shellEl, { theme: normalizeTheme(theme), syncedAt: nowMs() });
  }

  // Replay any unseen FX events (ev.id > lastPlayedFxId); reset cursor on new match/rematch
  if (Array.isArray(fxEvents)) {
    if (fxEvents.length === 0) {
      lastPlayedFxId = 0;
    } else {
      let maxId = 0;
      for (let i = 0; i < fxEvents.length; i++) {
        const id = Number(fxEvents[i]?.id || 0);
        if (id > maxId) maxId = id;
      }
      if (maxId < lastPlayedFxId) {
        // Session restarted (e.g., rematch) — reset cursor
        lastPlayedFxId = 0;
      }
      const unseen = fxEvents.filter((ev) => ev && Number(ev.id || 0) > lastPlayedFxId);
      if (unseen.length > 0) {
        // Avoid spamming huge historical queues if joining mid-game
        const toPlay = unseen.length > 6 ? unseen.slice(-4) : unseen;
        for (const ev of toPlay) {
          activeSyncCtrl.triggerFx(ev, shellEl);
        }
        lastPlayedFxId = maxId;
      }
    }
  }

  return activeSyncCtrl;
}
