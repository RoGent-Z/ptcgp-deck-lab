// Pocket Lab 3D Arena Diorama & Elemental Attack VFX Engine

import { ARENA_3D_THEMES, paintVenue, venuePreview } from './venues.mjs';
import { ENERGY_SPEED_FACTOR, getMoveDurationMs, MOVE_SPEED_FACTOR, PLAY_ANIM_SCALE } from './play-cutin.mjs';
export { ARENA_3D_THEMES };

const VALID_THEME_IDS = new Set(ARENA_3D_THEMES.map((t) => t.id));

export function attackImpactDelay(energyType, damage = 0, animMode = 'anim') {
  const type = String(energyType || '').toLowerCase();
  const base = type === 'psychic' || type === 'fairy' ? 460 : 180;
  const bonus = Math.min(260, Math.round(Math.max(0, Number(damage) || 0) * 1.1));
  const scale = animMode === 'fast' ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
  return Math.round((base + bonus) * scale);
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
  cb_megalightning: 'cb_megalightning.png',
  cb_disc: 'cb_disc.png',
  cb_cut: 'cb_cut.png',
  cb_scratch: 'cb_scratch.png',
  cb_bite: 'cb_bite.png',
  cb_fang: 'cb_fang.png',
  cb_drill: 'cb_drill.png',
  cb_dashburst: 'cb_dashburst.png',
  cb_explosion: 'cb_explosion.png',
  cb_scorch: 'cb_scorch.png',
  cb_cloudyfire: 'cb_cloudyfire.png',
  cb_firewisp: 'cb_firewisp.png',
  cb_waterjet_head: 'cb_waterjet_head.png',
  cb_giantsplash: 'cb_giantsplash.png',
  cb_boltsheet: 'cb_boltsheet.png',
  cb_elec_yellow: 'cb_elec_yellow.png',
  cb_razorleaf: 'cb_razorleaf.png',
  cb_sprout: 'cb_sprout.png',
  cb_iceshard: 'cb_iceshard.png',
  cb_psyspiral: 'cb_psyspiral.png',
  cb_psyring: 'cb_psyring.png',
  cb_ooze: 'cb_ooze.png',
  cb_xlring: 'cb_xlring.png',
  cb_warblingring: 'cb_warblingring.png',
  cb_bigsparkle: 'cb_bigsparkle.png',
  cb_rainbow_sparkle: 'cb_rainbow_sparkle.png',
  cb_wind: 'cb_wind.png',
  cb_thunder_big: 'cb_thunder_big.png',
  cb_psychicsend: 'cb_psychicsend.png',
  cb_shuriken: 'cb_shuriken.png',
  cb_pursuit: 'cb_pursuit.png',
  cb_meteor: 'cb_meteor.png',
  cb_wishstar: 'cb_wishstar.png',
  cb_gust: 'cb_gust.png'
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
  const g = ctx.createRadialGradient(x, y, radius * 0.08, x, y, radius);
  g.addColorStop(0, `rgba(10, 14, 28, ${(alpha * 0.30).toFixed(3)})`);
  g.addColorStop(0.42, `rgba(${deepRgb}, ${(alpha * 0.24).toFixed(3)})`);
  g.addColorStop(0.75, `rgba(${midRgb}, ${(alpha * 0.14).toFixed(3)})`);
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

function buildAttackEffect(ev, src, dst, benchPoints, startMs, animMode = 'anim') {
  const type = String(ev.energyType || 'colorless').toLowerCase();
  const pal = ENERGY_PALETTES[type] || ENERGY_PALETTES.colorless;
  const dmg = Math.max(0, Number(ev.damage) || 0);
  const isKo = Boolean(ev.isKo);
  const scale = animMode === 'fast' ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
  const scaledMs = getMoveDurationMs(dmg, isKo, { animMode, reducedMotion: false });
  const minMs = Math.round((type === 'psychic' || type === 'fairy' ? 1240 : (type === 'metal' || type === 'dragon' ? 1160 : 1080)) * scale);
  const duration = Math.max(scaledMs, minMs);
  const powerScale = clamp(0.84 + Math.min(200, dmg) / 180, 0.84, 1.50) + (isKo ? 0.16 : 0);
  const footY = dst.y + (dst.h || 120) * 0.30;
  const bodyY = dst.y - (dst.h || 120) * 0.06;
  const srcBodyY = src.y - (src.h || 120) * 0.06;

  const fx = {
    kind: 'attack',
    element: type,
    pal,
    src: { ...src, bodyY: srcBodyY },
    dst: { ...dst, bodyY, footY },
    benchPoints,
    damage: dmg,
    isKo,
    powerScale,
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
  const { element, src, dst, powerScale = 1, isKo = false } = fx;
  const sc = powerScale;
  const sx = src.x;
  const sy = src.bodyY ?? src.y;
  const dx = dst.x;
  const dy = dst.bodyY ?? dst.y;
  const fy = dst.footY ?? (dst.y + 34);

  ctx.save();

  if (element === 'fire') {
    if (t < 0.46) {
      const bt = easeOutCubic(clamp(t / 0.34, 0, 1));
      const ba = 1 - clamp((t - 0.28) / 0.18, 0, 1);
      drawContrastBeam(
        ctx,
        sx, sy,
        lerp(sx, dx, 0.5), Math.min(sy, dy) - 52,
        lerp(sx, dx, bt), lerp(sy, dy, bt),
        `rgba(127, 29, 29, ${(ba * 0.68).toFixed(3)})`,
        `rgba(249, 115, 22, ${(ba * 0.94).toFixed(3)})`,
        16 * sc, 7 * sc
      );
    }
    if (t >= 0.14) {
      const it = clamp((t - 0.14) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, it, '234, 88, 12', '254, 240, 138', '127, 29, 29');
      drawSprite(ctx, 'cb_scorch', dx, fy, 148 * sc, 68 * sc, { alpha: (1 - it) * 0.44, pixelated: true });
      drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', it, dx, fy, 206 * sc, 112 * sc, { alpha: 1 - it * 0.55, pixelated: true });
      drawFlipbookPair(ctx, 'cb_explosion', 9, 'v', it, dx, dy, 168 * sc, 168 * sc, { alpha: 1 - it * 0.25, pixelated: true });
      drawFlipbook(ctx, 'cb_cloudyfire', 10, 'h', it, dx, dy - 18 * sc, 164 * sc, 148 * sc, { alpha: (1 - it * 0.4) * 0.85, pixelated: true });
      if (it < 0.72) {
        drawSpritePair(ctx, 'impact', dx, dy, 138 * sc * (0.72 + it * 0.55), 130 * sc * (0.72 + it * 0.55), { alpha: 1 - it / 0.72 });
      }
    }
    for (const p of fx.particles) {
      if (p.subkind === 'volley') {
        const pt = clamp((t - p.delay) / 0.34, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const u = 1 - pt;
        const ctrlX = lerp(sx, dx, 0.5) + p.arcSide;
        const ctrlY = Math.min(sy, dy) - 56;
        const px = u * u * sx + 2 * u * pt * ctrlX + pt * pt * dx;
        const py = u * u * sy + 2 * u * pt * ctrlY + pt * pt * dy;
        const s = p.size * 1.18 * sc * (0.8 + pt * 0.35);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * 10, alpha: 0.96 });
      } else if (p.subkind === 'ember') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dx + p.vx * pt * 0.84 * sc;
        const py = dy + p.vy * pt * 0.88 * sc;
        const s = p.size * 1.2 * (1 - pt * 0.30);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * p.spin, alpha: 1 - pt * 0.82 });
      }
    }
  } else if (element === 'water') {
    if (t < 0.44) {
      const bt = easeOutCubic(clamp(t / 0.34, 0, 1));
      const ba = 1 - clamp((t - 0.26) / 0.18, 0, 1);
      const bx = lerp(sx, dx, bt);
      const by = lerp(sy, dy, bt);
      drawContrastBeam(
        ctx,
        sx, sy,
        lerp(sx, dx, 0.5), Math.min(sy, dy) - 52,
        bx, by,
        `rgba(12, 74, 110, ${(ba * 0.68).toFixed(3)})`,
        `rgba(56, 189, 248, ${(ba * 0.95).toFixed(3)})`,
        18 * sc, 8 * sc
      );
      drawFlipbook(ctx, 'cb_waterjet_head', 4, 'v', (t * 6) % 1, bx, by, 72 * sc, 72 * sc, {
        rot: Math.atan2(dy - sy, dx - sx) + Math.PI * 0.5,
        alpha: ba,
        pixelated: true
      });
    }
    if (t >= 0.14) {
      const wt = clamp((t - 0.14) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, wt, '2, 132, 199', '224, 242, 254', '12, 74, 110');
      drawFlipbookPair(ctx, 'cb_water_ripple', 9, 'h', wt, dx, fy, 196 * sc, 94 * sc, { alpha: 1 - wt * 0.45, pixelated: true });
      drawFlipbookPair(ctx, 'cb_xlring', 8, 'h', wt, dx, fy, 182 * sc, 82 * sc, { alpha: 1 - wt * 0.48, pixelated: true });
      drawFlipbookPair(ctx, 'cb_giantsplash', 8, 'v', wt, dx, dy - 16 * sc, 132 * sc, 174 * sc, { alpha: 1 - wt * 0.32, pixelated: true });
      drawFlipbookPair(ctx, 'cb_shuriken', 4, 'h', (wt * 3.5) % 1, dx + Math.cos(wt * 8) * 18, dy + Math.sin(wt * 6) * 10, 82 * sc, 82 * sc, { rot: wt * 14, alpha: 1 - wt * 0.65, pixelated: true });
    }
    for (const p of fx.particles) {
      if (p.subkind === 'stream') {
        const pt = clamp((t - p.delay) / 0.36, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const u = 1 - pt;
        const ctrlX = lerp(sx, dx, 0.5) + p.ctrlOff;
        const ctrlY = Math.min(sy, dy) - 60;
        const px = u * u * sx + 2 * u * pt * ctrlX + pt * pt * dx;
        const py = u * u * sy + 2 * u * pt * ctrlY + pt * pt * dy;
        drawSpritePair(ctx, p.sprite, px, py, p.size * 1.15 * sc, p.size * 1.15 * sc, { rot: pt * 8, alpha: 0.96 });
      } else if (p.subkind === 'splash') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dx + p.vx * pt * 0.84 * sc;
        const py = dy + p.vy * pt * 0.82 * sc + pt * pt * 94;
        const s = p.size * 1.16 * (1 - pt * 0.28);
        drawSpritePair(ctx, p.sprite, px, py, s, s, { rot: pt * 6, alpha: 1 - pt * 0.85 });
      }
    }
  } else if (element === 'lightning') {
    if (t >= 0.04) {
      const lt = clamp((t - 0.04) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, lt, '234, 179, 8', '254, 249, 195', '30, 27, 75');
      drawFlipbookPair(ctx, 'cb_elec_yellow', 6, 'v', (lt * 2.4) % 1, dx, dy, 166 * sc, 166 * sc, { alpha: 1 - lt * 0.42, pixelated: true });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', lt, dx, dy, 162 * sc, 162 * sc, { alpha: 1 - lt * 0.45, pixelated: true });
      drawSprite(ctx, 'cb_thunder_big', dx, Math.max(96, dy - 78 * sc), 178 * sc, 132 * sc, {
        alpha: lt < 0.72 ? (Math.sin(lt * 46) > -0.4 ? 0.95 : 0.45) : (1 - lt) / 0.28,
        pixelated: true
      });
    }
    for (const p of fx.particles) {
      if (p.subkind === 'bolt') {
        const bt = clamp((t - p.delay) / 0.56, 0, 1);
        if (bt <= 0 || bt >= 1) continue;
        const flicker = bt < 0.7 ? (Math.sin(bt * 58) > -0.45 ? 1 : 0.42) : (1 - bt) / 0.3;
        const bx = dx + p.xOff;
        const by = Math.max(82, dy - 80 * p.scale * sc);
        drawFlipbookPair(ctx, 'cb_boltsheet', 2, 'h', (bt * 8) % 1, bx, by, 128 * p.scale * sc, 148 * p.scale * sc, {
          alpha: flicker * 0.92,
          scaleX: p.flip,
          pixelated: true
        });
        drawSpritePair(ctx, 'cb_megalightning', bx, Math.max(96, dy - 78 * p.scale * sc), 24 * p.scale, 198 * p.scale * sc, {
          alpha: flicker * 0.9,
          pixelated: true
        });
      } else if (p.subkind === 'spark') {
        const pt = clamp((t - p.delay) / 0.65, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dx + p.vx * pt * 0.78 * sc;
        const py = dy + p.vy * pt * 0.78 * sc;
        drawFlipbookPair(ctx, 'cb_bigsparkle', 6, 'v', pt, px, py, p.size * 1.45, p.size * 1.45, { alpha: 1 - pt * 0.78, pixelated: true });
      }
    }
  } else if (element === 'grass') {
    if (t >= 0.12) {
      const gt = clamp((t - 0.12) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, gt, '22, 163, 74', '240, 253, 244', '20, 83, 45');
      drawFlipbookPair(ctx, 'cb_xlring', 8, 'h', gt, dx, fy, 186 * sc, 88 * sc, { alpha: 1 - gt * 0.52, pixelated: true });
      drawFlipbook(ctx, 'cb_sprout', 6, 'h', gt, dx, fy - 14, 118 * sc, 108 * sc, { alpha: 1 - gt * 0.35, pixelated: true });
      drawFlipbookPair(ctx, 'cb_razorleaf', 8, 'v', (gt * 2.5) % 1, dx, dy, 128 * sc, 128 * sc, { rot: gt * 9, alpha: 1 - gt * 0.4, pixelated: true });
    }
    const travel = easeOutCubic(clamp(t / 0.34, 0, 1));
    if (t < 0.42) {
      const oa = 1 - clamp((t - 0.26) / 0.16, 0, 1);
      const ex = lerp(sx, dx, travel);
      const ey = lerp(sy, dy, travel) - Math.sin(travel * Math.PI) * 42;
      drawSpritePair(ctx, 'energyball', ex, ey, 84 * sc, 84 * sc, { rot: t * 12, alpha: oa });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.84, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ang = p.baseAngle + pt * p.spin;
      const rad = p.radius * sc * (0.48 + easeOutCubic(pt) * 0.96);
      const px = dx + Math.cos(ang) * rad;
      const py = dy + p.heightOff - pt * 52 + Math.sin(ang) * rad * 0.36;
      drawSprite(ctx, p.sprite, px, py, p.size * 1.24, p.size * 1.24, {
        rot: ang + pt * 5,
        alpha: 1 - clamp((pt - 0.6) / 0.4, 0, 1)
      });
    }
  } else if (element === 'psychic' || element === 'fairy') {
    const moonHomeX = sx;
    const moonHomeY = sy - 32;
    if (t < 0.46) {
      for (const p of fx.particles) {
        if (p.subkind !== 'gather') continue;
        const gt = clamp((t - p.delay) / 0.30, 0, 1);
        if (gt <= 0 || gt >= 1) continue;
        const u = 1 - gt;
        const px = u * u * p.ox + 2 * u * gt * p.ctrlX + gt * gt * moonHomeX;
        const py = u * u * p.oy + 2 * u * gt * p.ctrlY + gt * gt * moonHomeY;
        drawSpritePair(ctx, p.sprite, px, py, p.size * 1.18, p.size * 1.18, { rot: gt * 9, alpha: 0.92 });
      }
    }
    if (t < 0.56) {
      const lf = t >= 0.32 ? easeInOutQuad((t - 0.32) / 0.24) : 0;
      const mx = lerp(moonHomeX, dx, lf);
      const my = lerp(moonHomeY, dy, lf) - Math.sin(lf * Math.PI) * 38;
      drawFlipbookPair(ctx, 'cb_psychicsend', 24, 'h', clamp(t / 0.56, 0, 1), mx, my, 128 * sc, 128 * sc, { alpha: 0.94, pixelated: true });
      if (element === 'fairy') {
        drawSpritePair(ctx, 'cb_rainbow_sparkle', mx, my, 88 * sc, 56 * sc, { alpha: 0.9, pixelated: true });
      }
    }
    if (t >= 0.42) {
      const dt = clamp((t - 0.42) / 0.58, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, dt, '168, 85, 247', '254, 240, 138', '59, 7, 100');
      drawFlipbookPair(ctx, 'cb_psyspiral', 8, 'h', dt, dx, dy, 178 * sc, 178 * sc, { rot: dt * 2.5, alpha: 1 - dt * 0.25, pixelated: true });
      drawFlipbookPair(ctx, 'cb_psyring', 9, 'h', dt, dx, fy, 184 * sc, 94 * sc, { alpha: 1 - dt * 0.38, pixelated: true });
      drawFlipbookPair(ctx, 'cb_psychichit', 22, 'h', dt, dx, dy, 188 * sc, 188 * sc, { alpha: 1 - dt * 0.22, pixelated: true });
      for (const p of fx.particles) {
        if (p.subkind !== 'burst') continue;
        const px = dx + p.vx * dt * 0.85 * sc;
        const py = dy + p.vy * dt * 0.85 * sc;
        drawFlipbookPair(ctx, 'cb_wishstar', 2, 'v', (dt * 4) % 1, px, py, p.size * 1.18, p.size * 1.18, { rot: dt * 6, alpha: 1 - dt * 0.8, pixelated: true });
      }
    }
  } else if (element === 'darkness') {
    const travel = easeOutCubic(clamp(t / 0.34, 0, 1));
    if (t < 0.38) {
      const ox = lerp(sx, dx, travel);
      const oy = lerp(sy, dy, travel) - Math.sin(travel * Math.PI) * 32;
      drawSpritePair(ctx, 'shadowball', ox, oy, 92 * sc, 92 * sc, { rot: -t * 12, alpha: 1 - clamp((t - 0.24) / 0.14, 0, 1) });
    }
    if (t >= 0.14) {
      const st = clamp((t - 0.14) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, st, '147, 51, 234', '243, 232, 255', '30, 27, 75');
      drawFlipbookPair(ctx, 'cb_pursuit', 10, 'h', st, dx, dy, 184 * sc, 136 * sc, { alpha: 1 - st * 0.35, pixelated: true });
      drawFlipbookPair(ctx, 'cb_shadowimpact', 8, 'h', st, dx, dy, 190 * sc, 190 * sc, { alpha: 1 - st * 0.32, pixelated: true });
      drawFlipbookPair(ctx, 'cb_bite', 10, 'v', clamp(st * 1.4, 0, 1), dx, dy, 148 * sc, 148 * sc, { alpha: 1 - st * 0.48, pixelated: true });
      drawFlipbookPair(ctx, 'cb_ooze', 7, 'v', st, dx, fy - 12, 132 * sc, 118 * sc, { alpha: 1 - st * 0.55, pixelated: true });
      if (st < 0.62) {
        const sl = clamp(st / 0.50, 0, 1);
        drawFlipbookPair(ctx, 'cb_cut', 7, 'v', sl, dx, dy, 178 * sc, 178 * sc, { rot: -0.42, alpha: 1 - sl * 0.32, pixelated: true });
      }
      for (const p of fx.particles) {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        drawSprite(ctx, p.sprite, dx + p.vx * pt * 0.82 * sc, dy + p.vy * pt * 0.82 * sc, p.size * 1.18, p.size * 1.18, {
          rot: pt * 7,
          alpha: 1 - pt * 0.84
        });
      }
    }
  } else if (element === 'fighting') {
    if (t >= 0.12) {
      const ft = clamp((t - 0.12) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, ft, '234, 88, 12', '254, 215, 170', '124, 45, 18');
      drawFlipbookPair(ctx, 'cb_groundquake', 10, 'h', ft, dx, fy, 224 * sc, 114 * sc, { alpha: 1 - ft * 0.42, pixelated: true });
      drawFlipbook(ctx, 'cb_dashburst', 5, 'h', clamp(ft * 1.4, 0, 1), dx, dy, 198 * sc, 142 * sc, { alpha: 1 - ft * 0.55, pixelated: true });
      drawFlipbook(ctx, 'cb_bigfist', 9, 'h', clamp(ft * 1.25, 0, 1), dx, dy - 8, 152 * sc, 152 * sc, { alpha: 1 - ft * 0.72, pixelated: true });
    }
    for (const p of fx.particles) {
      if (p.subkind === 'punch') {
        const pt = clamp((t - p.delay) / 0.30, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const pop = Math.sin(pt * Math.PI);
        drawSprite(ctx, 'fist', dx + p.ox * sc, dy + p.oy * sc, p.size * 1.18 * sc * (0.78 + pop * 0.4), p.size * 1.18 * sc * (0.78 + pop * 0.4), {
          rot: p.rot,
          alpha: pop
        });
      } else if (p.subkind === 'rock') {
        const pt = clamp((t - p.delay) / 0.68, 0, 1);
        if (pt <= 0 || pt >= 1) continue;
        const px = dx + p.vx * pt * 0.82 * sc;
        const py = dy + p.vy * pt * 0.82 * sc + pt * pt * 185;
        drawSprite(ctx, p.sprite, px, py, p.size * 1.2, p.size * 1.38, {
          rot: p.rot + p.vRot * pt,
          alpha: 1 - clamp((pt - 0.6) / 0.4, 0, 1)
        });
      }
    }
  } else if (element === 'metal') {
    if (t >= 0.14) {
      const mt = clamp((t - 0.14) / 0.80, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, mt, '214, 40, 40', '254, 240, 138', '15, 23, 42');
      drawFlipbookPair(ctx, 'cb_xlring', 8, 'h', mt, dx, fy, 198 * sc, 94 * sc, { alpha: 1 - mt * 0.45, pixelated: true });
      drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', mt, dx, dy, 174 * sc, 174 * sc, { alpha: 1 - mt * 0.4, pixelated: true });
    }
    if (t >= 0.05 && t < 0.72) {
      const st = clamp((t - 0.05) / 0.56, 0, 1);
      const ease = easeOutCubic(st);
      const a = Math.sin(st * Math.PI);
      const span = 122 * sc;
      drawTaperedSlashArc(
        ctx,
        dx - span, dy - span * 0.76,
        lerp(dx - span, dx + span, ease), lerp(dy - span * 0.76, dy + span * 0.76, ease),
        -16, 15 * sc,
        'rgba(15, 23, 42, 0.9)',
        '#dc2626',
        '#ffffff',
        a
      );
      drawTaperedSlashArc(
        ctx,
        dx + span, dy - span * 0.76,
        lerp(dx + span, dx - span, ease), lerp(dy - span * 0.76, dy + span * 0.76, ease),
        16, 15 * sc,
        'rgba(15, 23, 42, 0.9)',
        '#f59e0b',
        '#fef9c3',
        a
      );
      drawFlipbookPair(ctx, 'cb_cut', 7, 'v', st, dx, dy, 186 * sc, 186 * sc, { rot: -0.5, alpha: a, pixelated: true });
      drawFlipbookPair(ctx, 'cb_scratch', 7, 'v', st, dx, dy, 186 * sc, 186 * sc, { rot: 0.5, alpha: a * 0.9, pixelated: true });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.65, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      drawFlipbookPair(ctx, 'cb_bigsparkle', 6, 'v', pt, dx + p.vx * pt * 0.82 * sc, dy + p.vy * pt * 0.82 * sc, p.size * 1.4, p.size * 1.4, {
        alpha: 1 - pt * 0.78,
        pixelated: true
      });
    }
  } else if (element === 'dragon') {
    if (t >= 0.16) {
      const dt = clamp((t - 0.16) / 0.78, 0, 1);
      drawSwordShieldHitBurst(ctx, dx, dy, dt, '14, 165, 233', '254, 240, 138', '15, 23, 42');
      drawSprite(ctx, 'cb_scorch', dx, fy, 158 * sc, 72 * sc, { alpha: (1 - dt) * 0.46, pixelated: true });
      drawFlipbookPair(ctx, 'cb_groundquake', 10, 'h', dt, dx, fy, 218 * sc, 114 * sc, { alpha: 1 - dt * 0.45, pixelated: true });
      drawFlipbookPair(ctx, 'cb_wind', 27, 'h', dt, dx, dy, 198 * sc, 152 * sc, { alpha: 1 - dt * 0.35, pixelated: true });
      drawFlipbookPair(ctx, 'cb_explosion', 9, 'v', dt, dx, dy, 174 * sc, 174 * sc, { alpha: 1 - dt * 0.25, pixelated: true });
    }
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.42, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const q = easeInOutQuad(pt);
      const startX = p.startX;
      const startY = Math.max(24, p.startY);
      const mx = lerp(startX, p.endX, q);
      const my = lerp(startY, p.endY - 12, q);
      drawContrastBeam(
        ctx,
        startX, startY,
        lerp(startX, mx, 0.5), lerp(startY, my, 0.5),
        mx, my,
        'rgba(15, 23, 42, 0.65)',
        'rgba(56, 189, 248, 0.92)',
        11 * sc, 4.5 * sc
      );
      drawSpritePair(ctx, 'cb_meteor', mx, my, p.size * 1.18 * sc, p.size * 1.18 * sc, { rot: pt * 8, alpha: 0.98, pixelated: true });
    }
  } else {
    const kt = clamp(t / 0.80, 0, 1);
    drawSwordShieldHitBurst(ctx, dx, dy, kt, '214, 40, 40', '255, 255, 255', '15, 23, 42');
    drawFlipbook(ctx, 'cb_dashburst', 5, 'h', clamp(kt * 1.4, 0, 1), dx, dy, 188 * sc, 134 * sc, { alpha: 1 - kt * 0.55, pixelated: true });
    drawFlipbookPair(ctx, 'cb_hit', 5, 'v', clamp(kt * 1.35, 0, 1), dx, dy, 162 * sc, 162 * sc, { alpha: 1 - kt * 0.45, pixelated: true });
    drawFlipbookPair(ctx, 'cb_warblingring', 24, 'h', kt, dx, fy, 198 * sc, 94 * sc, { alpha: 1 - kt * 0.48, pixelated: true });
    drawFlipbookPair(ctx, 'cb_scratch', 7, 'v', clamp(kt * 1.3, 0, 1), dx, dy, 154 * sc, 154 * sc, { rot: -0.35, alpha: 1 - kt * 0.42, pixelated: true });
    for (const p of fx.particles) {
      const pt = clamp((t - p.delay) / 0.65, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      drawFlipbookPair(ctx, 'cb_bigsparkle', 6, 'v', pt, dx + p.vx * pt * 0.8 * sc, dy + p.vy * pt * 0.8 * sc, p.size * 1.35, p.size * 1.35, {
        alpha: 1 - pt * 0.78,
        pixelated: true
      });
    }
  }

  if (isKo && t >= 0.42) {
    const kt = clamp((t - 0.42) / 0.58, 0, 1);
    drawFlipbookPair(ctx, 'cb_explosion', 9, 'v', kt, dx, dy, 212 * sc, 212 * sc, { alpha: 1 - kt * 0.25, pixelated: true });
    drawFlipbookPair(ctx, 'cb_xlring', 8, 'h', kt, dx, fy, 240 * sc, 118 * sc, { alpha: 1 - kt * 0.35, pixelated: true });
  }

  ctx.restore();
}

// --- Heal, Energy, Evolve, KO effects (Sword & Shield Stadium Style) ---

function buildHealEffect(dst, startMs, animScale = 1) {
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
  return { kind: 'heal', dst, startMs, duration: Math.round(920 * animScale), particles };
}

function renderHealEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { dst } = fx;
  ctx.save();
  const rt = clamp(t / 0.78, 0, 1);
  if (rt < 1) {
    drawSwordShieldHitBurst(ctx, dst.x, dst.y, rt, '22, 163, 74', '220, 252, 231', '6, 78, 59');
    drawFlipbookPair(ctx, 'cb_water_ripple', 9, 'h', rt, dst.x, dst.y + 18, 196, 94, { alpha: 1 - rt * 0.4, pixelated: true });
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

function buildEnergyEffect(src, dst, energyType, startMs, animScale = 1) {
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
    duration: Math.round(720 * animScale),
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
      drawFlipbookPair(ctx, 'cb_energyorb', 4, 'v', (t * 4) % 1, ox, oy, 68, 68, { pixelated: true });
      drawSpritePair(ctx, fx.sprite, ox, oy, 56, 56, { rot: t * 12 });
    }
  }

  if (t >= travelFrac) {
    const bt = clamp((t - travelFrac) / (1 - travelFrac), 0, 1);
    drawSwordShieldContrastPool(ctx, dst.x, dst.y, 118, (1 - bt) * 0.78, '15, 23, 42', '251, 191, 36');
    drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', bt, dst.x, dst.y + 16, 168, 86, { alpha: 1 - bt * 0.45, pixelated: true });
    for (const sp of fx.sparks) {
      const sx = dst.x + Math.cos(sp.ang) * sp.dist * easeOutCubic(bt);
      const sy = dst.y + Math.sin(sp.ang) * sp.dist * easeOutCubic(bt) * 0.72;
      drawSpritePair(ctx, 'shine', sx, sy, sp.size * 1.25, sp.size * 1.45, { rot: bt * 6, alpha: 1 - bt * 0.75 });
    }
  }
  ctx.restore();
}

function buildEvolveEffect(dst, startMs, animScale = 1) {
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
  return { kind: 'evolve', dst, startMs, duration: Math.round(960 * animScale), stars };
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
  drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', t, dst.x, dst.y + 26, 206, 88, { alpha: pillarAlpha * 0.96, pixelated: true });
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

function buildKoEffect(src, discardDst, startMs, animScale = 1) {
  return { kind: 'ko', src, discardDst, startMs, duration: Math.round(880 * animScale) };
}

function renderKoEffect(ctx, fx, elapsedMs) {
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const { src, discardDst } = fx;
  ctx.save();

  // Pokéball Recall optical energy collapse + Wyndon crimson recall beam into Discard pile
  const bt = clamp(t / 0.62, 0, 1);
  if (bt < 1) {
    drawSwordShieldHitBurst(ctx, src.x, src.y, bt, '214, 40, 40', '255, 255, 255', '15, 23, 42');
    drawFlipbookPair(ctx, 'cb_shockburst', 7, 'v', bt, src.x, src.y, 176, 176, { alpha: 1 - bt * 0.45, pixelated: true });
    drawFlipbookPair(ctx, 'cb_giantring', 7, 'h', bt, src.x, src.y + 18, 198, 102, { alpha: 1 - bt * 0.45, pixelated: true });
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

function buildFloatingNumber(x, y, text, tone, startMs, delayMs = 0, magnitude = 60, animScale = 1) {
  return {
    x,
    y,
    text,
    tone, // 'damage' | 'heal'
    startMs: startMs + delayMs,
    duration: Math.round(980 * animScale),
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
    animMode: opts.animMode === 'fast' ? 'fast' : 'anim',
    animScale: opts.animMode === 'fast' ? 1 : PLAY_ANIM_SCALE,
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
    const revDur = Math.round(860 * (state.reduced ? 1 : state.animScale));
    const elapsed = nowMs() - state.revealStart;
    if (elapsed >= revDur) return finishReveal();
    const t = elapsed / revDur;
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

  function setAnimMode(mode) {
    state.animMode = mode === 'fast' ? 'fast' : 'anim';
    state.animScale = (state.animMode === 'fast' || state.reduced) ? 1 : PLAY_ANIM_SCALE;
  }

  function triggerFx(event, overrideShellEl) {
    if (state.destroyed || !state.enabled || !event || typeof event !== 'object') return;
    const shell = overrideShellEl || state.shellEl;
    if (!shell || !state.vfxCanvas) return;

    const canvasRect = state.vfxCanvas.getBoundingClientRect();
    if (!canvasRect || canvasRect.width < 2 || canvasRect.height < 2) return;

    const tMs = advanceVfxClock(nowMs());
    const kind = String(event.kind || '').toLowerCase();
    const aScale = state.reduced ? 1 : state.animScale;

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

      const attackFx = buildAttackEffect(event, src, dst, benchPoints, tMs, state.reduced ? 'fast' : state.animMode);
      state.activeFx.push(attackFx);

      // Trigger CSS combat choreography classes scaled cleanly with move duration
      const moveScale = (state.reduced || state.animMode === 'fast') ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
      const hitDelay = attackImpactDelay(element, dmg, state.reduced ? 'fast' : state.animMode);
      const lungeMs = Math.min(Math.round(540 * moveScale), Math.max(Math.round(320 * moveScale), Math.round(attackFx.duration * 0.32)));
      const hitMs = Math.min(Math.round(560 * moveScale), Math.max(Math.round(360 * moveScale), Math.round(attackFx.duration * 0.36)));
      state.domFx.push({ kind: 'slot', side: aSide, slot: aSlot, startMs: tMs, endMs: tMs + lungeMs, cls: 'is-3d-lunge' });
      state.domFx.push({ kind: 'slot', side: tSide, slot: tSlot, startMs: tMs + hitDelay, endMs: tMs + hitDelay + hitMs, cls: 'is-3d-hit' });
      if ((dmg >= 80 || event.isKo) && !state.reduced) {
        const shakeMs = Math.round((event.isKo ? 420 : 280) * moveScale);
        state.domFx.push({ kind: 'shell', side: 0, slot: 0, startMs: tMs + hitDelay, endMs: tMs + hitDelay + shakeMs, cls: 'is-3d-shake' });
      }
      reapplyActiveDomFx(tMs);

      if (dmg > 0) {
        const numDelay = hitDelay + Math.round(40 * moveScale);
        const floatNum = buildFloatingNumber(
          dst.x + randRange(-10, 10),
          dst.y - (dst.h || 120) * 0.16,
          String(Math.round(dmg)),
          'damage',
          tMs,
          numDelay,
          dmg,
          moveScale
        );
        floatNum.duration = Math.max(Math.round(980 * moveScale), Math.min(Math.round(1480 * moveScale), attackFx.duration - numDelay + Math.round(240 * moveScale)));
        state.floatingNums.push(floatNum);
      }
    } else if (kind === 'heal') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const amount = Number(event.amount || 0);
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      state.activeFx.push(buildHealEffect(dst, tMs, aScale));
      if (amount > 0) {
        state.floatingNums.push(buildFloatingNumber(dst.x, dst.y - 14, `+${Math.round(amount)}`, 'heal', tMs, Math.round(60 * aScale), amount, aScale));
      }
    } else if (kind === 'energy') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const src = resolveEnergyZoneCenter(shell, canvasRect, side);
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      const energyScale = (state.reduced || state.animMode === 'fast') ? 1 : (PLAY_ANIM_SCALE / ENERGY_SPEED_FACTOR);
      state.activeFx.push(buildEnergyEffect(src, dst, event.energyType, tMs, energyScale));
    } else if (kind === 'evolve') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const dst = resolveSlotCenter(shell, canvasRect, side, slot);
      state.activeFx.push(buildEvolveEffect(dst, tMs, aScale));
    } else if (kind === 'ko') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const src = resolveSlotCenter(shell, canvasRect, side, slot);
      const discardDst = resolveDiscardCenter(shell, canvasRect, side);
      state.activeFx.push(buildKoEffect(src, discardDst, tMs, aScale));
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
    setAnimMode,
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

export function syncArena3D(shellEl, { enabled = true, theme = 'swiss', animMode = 'anim', session = null, fxEvents = [] } = {}) {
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
    activeSyncCtrl = createArenaController(shellEl, { theme, animMode, session, enabled: true });
  } else {
    activeSyncCtrl.setTheme(theme, session);
    activeSyncCtrl.setAnimMode(animMode);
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
