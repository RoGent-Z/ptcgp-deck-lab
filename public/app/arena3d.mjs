// Pocket Lab 3D Arena Diorama & Elemental Attack VFX Engine

import { ARENA_3D_THEMES, resolveVenue } from './venues.mjs';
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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Ambient Particle Pool (dust motes, neon sparks, holo data motes)
// ---------------------------------------------------------------------------
function createAmbientSeeds(count = 42) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: Math.random(),
      y: Math.random(),
      size: randRange(1.5, 4.2),
      speedY: randRange(0.012, 0.036),
      speedX: randRange(-0.012, 0.014),
      phase: Math.random() * Math.PI * 2,
      hueSlot: i % 3
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Layout Anchor Calculation (frames the 3D tilted mat cleanly)
// ---------------------------------------------------------------------------
function computeStageLayout(w, h, matRect) {
  const isCompact = w < 960;
  let courtX = w * 0.5;
  let courtY = h * 0.5;
  let courtW = isCompact ? w * 0.92 : Math.min(840, w * 0.56);
  let courtH = isCompact ? h * 0.74 : Math.min(720, h * 0.74);

  if (matRect && matRect.width > 120 && matRect.height > 120) {
    courtX = matRect.left + matRect.width * 0.5;
    courtY = matRect.top + matRect.height * 0.5;
    courtW = matRect.width;
    courtH = matRect.height;
  }

  const horizonY = clamp(isCompact ? h * 0.14 : h * 0.18, 56, h * 0.28);
  // Wings sit just outside the upper-mid flanks of the tilted tabletop so landmarks
  // stay visible between the tilted mat edges and any desktop side docks.
  const leftEdge = Math.max(0, courtX - courtW * 0.5);
  const rightEdge = Math.min(w, courtX + courtW * 0.5);

  const leftWingX = isCompact
    ? w * 0.11
    : clamp(leftEdge + (w > 1240 ? -18 : 22), w * 0.14, w * 0.29);
  const rightWingX = isCompact
    ? w * 0.89
    : clamp(rightEdge + (w > 1240 ? 18 : -22), w * 0.71, w * 0.86);

  const scale = isCompact
    ? clamp(w / 560, 0.52, 0.84)
    : clamp(Math.min(w / 1380, h / 860), 0.68, 1.15);

  return {
    w,
    h,
    isCompact,
    horizonY,
    courtX,
    courtY,
    courtW,
    courtH,
    leftEdge,
    rightEdge,
    leftWingX,
    rightWingX,
    scale
  };
}

// ---------------------------------------------------------------------------
// 1. Background 3D Diorama Renderers (#ptcgp-3d-env-canvas)
// ---------------------------------------------------------------------------

function drawCourtGroundShadow(ctx, L, color = 'rgba(15, 23, 42, 0.34)', glowColor = null) {
  ctx.save();
  const topW = L.courtW * 0.86;
  const botW = L.courtW * 1.06;
  const topY = L.courtY - L.courtH * 0.44;
  const botY = L.courtY + L.courtH * 0.48;

  if (glowColor) {
    const grd = ctx.createRadialGradient(
      L.courtX, L.courtY + 12, L.courtW * 0.15,
      L.courtX, L.courtY + 12, L.courtW * 0.68
    );
    grd.addColorStop(0, glowColor);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, L.w, L.h);
  }

  ctx.beginPath();
  ctx.moveTo(L.courtX - topW * 0.5, topY + 18);
  ctx.lineTo(L.courtX + topW * 0.5, topY + 18);
  ctx.lineTo(L.courtX + botW * 0.5 + 14, botY + 26);
  ctx.lineTo(L.courtX - botW * 0.5 - 14, botY + 26);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawUE5AtmosphereOverlay(ctx, L, t, theme) {
  const { w, h, horizonY, courtX, courtY, courtW, courtH, scale: s } = L;
  const palMap = {
    swiss: {
      shaftA: 'rgba(255, 224, 168, ',
      shaftB: 'rgba(125, 190, 255, ',
      bloom: 'rgba(255, 236, 195, 0.30)',
      rim: 'rgba(96, 165, 250, 0.18)',
      bokeh: '255, 244, 214',
      vig: 'rgba(15, 23, 42, 0.19)'
    },
    park: {
      shaftA: 'rgba(255, 228, 152, ',
      shaftB: 'rgba(253, 224, 71, ',
      bloom: 'rgba(254, 240, 165, 0.34)',
      rim: 'rgba(134, 239, 172, 0.16)',
      bokeh: '254, 240, 178',
      vig: 'rgba(6, 26, 14, 0.21)'
    },
    rock: {
      shaftA: 'rgba(255, 46, 99, ',
      shaftB: 'rgba(0, 229, 255, ',
      bloom: 'rgba(255, 46, 99, 0.22)',
      rim: 'rgba(0, 229, 255, 0.20)',
      bokeh: '232, 121, 249',
      vig: 'rgba(4, 6, 14, 0.30)'
    },
    lab: {
      shaftA: 'rgba(125, 211, 252, ',
      shaftB: 'rgba(251, 191, 36, ',
      bloom: 'rgba(56, 189, 248, 0.24)',
      rim: 'rgba(251, 191, 36, 0.14)',
      bokeh: '186, 230, 253',
      vig: 'rgba(4, 10, 22, 0.28)'
    }
  };
  const pal = palMap[theme] || palMap.swiss;
  ctx.save();

  // 1. Atmospheric Horizon Scatter & Volumetric Overhead Sun/Key Bloom
  ctx.globalCompositeOperation = 'screen';
  const sunGlow = ctx.createRadialGradient(w * 0.78, -h * 0.04, 12, w * 0.72, h * 0.16, Math.max(w, h) * 0.66);
  sunGlow.addColorStop(0, pal.bloom);
  sunGlow.addColorStop(0.55, pal.rim);
  sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h * 0.78);

  const horizonHaze = ctx.createRadialGradient(courtX, horizonY, courtW * 0.08, courtX, horizonY + 12, courtW * 0.80);
  horizonHaze.addColorStop(0, pal.bloom);
  horizonHaze.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = horizonHaze;
  ctx.fillRect(0, 0, w, h * 0.58);

  // 2. Diagonal Volumetric God-Ray Light Shafts across arena
  const shafts = [
    { topX: w * 0.68, topW: 58 * s, botX: w * 0.32, botW: 220 * s, op: 0.24, col: pal.shaftA, spd: 0.65, ph: 0.0 },
    { topX: w * 0.84, topW: 46 * s, botX: w * 0.54, botW: 180 * s, op: 0.19, col: pal.shaftA, spd: 0.80, ph: 1.5 },
    { topX: w * 0.20, topW: 40 * s, botX: w * 0.44, botW: 160 * s, op: 0.15, col: pal.shaftB, spd: 0.72, ph: 2.8 }
  ];
  for (const sh of shafts) {
    const pulse = 0.86 + 0.14 * Math.sin(t * sh.spd + sh.ph);
    const beam = ctx.createLinearGradient(sh.topX, 0, sh.botX, h * 0.88);
    beam.addColorStop(0, `${sh.col}${(sh.op * pulse).toFixed(3)})`);
    beam.addColorStop(0.55, `${sh.col}${(sh.op * 0.42 * pulse).toFixed(3)})`);
    beam.addColorStop(1, `${sh.col}0)`);
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(sh.topX - sh.topW, -10);
    ctx.lineTo(sh.topX + sh.topW, -10);
    ctx.lineTo(sh.botX + sh.botW, h * 0.92);
    ctx.lineTo(sh.botX - sh.botW, h * 0.92);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Soft Out-of-Focus Airborne Light Bokeh Motes
  const bokehCount = L.isCompact ? 6 : 10;
  for (let i = 0; i < bokehCount; i++) {
    const bx = (((i * 0.173 + t * 0.008 * ((i % 2) ? 1 : -0.7)) % 1) + 1) % 1 * w;
    const by = (((i * 0.241 - t * 0.011) % 1) + 1) % 1 * h * 0.84;
    const br = (6 + (i % 4) * 3.5) * s;
    const pulse = 0.14 + 0.14 * Math.sin(t * 1.4 + i * 1.9);
    const mg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    mg.addColorStop(0, `rgba(${pal.bokeh}, ${(pulse * 1.35).toFixed(3)})`);
    mg.addColorStop(0.5, `rgba(${pal.bokeh}, ${(pulse * 0.45).toFixed(3)})`);
    mg.addColorStop(1, `rgba(${pal.bokeh}, 0)`);
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Subtle Cinematic Depth Vignette framing center tabletop
  ctx.globalCompositeOperation = 'source-over';
  const vig = ctx.createRadialGradient(
    courtX, courtY, Math.max(courtW, courtH) * 0.42,
    courtX, courtY, Math.max(w, h) * 0.78
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, pal.vig);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  ctx.restore();
}

// --- THEME 1: PARK (精靈公園 — Sunny Poké Center Park) ---
function drawParkTree(ctx, x, y, s, sway, variant = 'oak') {
  ctx.save();
  ctx.translate(x, y);
  // Cast ground shadow
  ctx.fillStyle = 'rgba(27, 68, 28, 0.28)';
  ctx.beginPath();
  ctx.ellipse(14 * s, 4 * s, 30 * s, 10 * s, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#6f472d';
  ctx.fillRect(-5 * s, -34 * s, 10 * s, 38 * s);
  ctx.fillStyle = '#8b5a38';
  ctx.fillRect(-5 * s, -34 * s, 4 * s, 38 * s);

  const dx = sway * 3.5 * s;
  if (variant === 'pine') {
    const tiers = [
      { ty: -24, rx: 28, ry: 22, c1: '#2e7d32', c2: '#43a047' },
      { ty: -46, rx: 23, ry: 20, c1: '#388e3c', c2: '#56b54c' },
      { ty: -66, rx: 16, ry: 18, c1: '#4caf50', c2: '#76ce5c' }
    ];
    for (let i = 0; i < tiers.length; i++) {
      const tr = tiers[i];
      const off = dx * (0.4 + i * 0.3);
      ctx.beginPath();
      ctx.moveTo(off, (tr.ty - tr.ry) * s);
      ctx.lineTo(-tr.rx * s + off * 0.5, tr.ty * s);
      ctx.lineTo(tr.rx * s + off * 0.5, tr.ty * s);
      ctx.closePath();
      ctx.fillStyle = tr.c1;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(off, (tr.ty - tr.ry) * s);
      ctx.lineTo(-tr.rx * s + off * 0.5, tr.ty * s);
      ctx.lineTo(off * 0.6, tr.ty * s);
      ctx.closePath();
      ctx.fillStyle = tr.c2;
      ctx.fill();
    }
  } else {
    // Painterly layered oak crown
    const puffs = [
      { ox: -16, oy: -44, r: 20, col: '#3a8636' },
      { ox: 17, oy: -42, r: 19, col: '#2f722d' },
      { ox: 0, oy: -58, r: 24, col: '#55ac42' },
      { ox: -9, oy: -63, r: 16, col: '#7fd157' },
      { ox: 11, oy: -52, r: 15, col: '#489b3b' }
    ];
    for (const p of puffs) {
      ctx.beginPath();
      ctx.arc(p.ox * s + dx, p.oy * s, p.r * s, 0, Math.PI * 2);
      ctx.fillStyle = p.col;
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawParkBush(ctx, x, y, s, sway) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(24, 60, 26, 0.25)';
  ctx.beginPath();
  ctx.ellipse(6 * s, 4 * s, 24 * s, 7 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const dx = sway * 1.6 * s;
  const blobs = [
    [-14, -5, 13, '#347d31'],
    [13, -4, 12, '#2d6d2b'],
    [0, -11, 15, '#52a840'],
    [-6, -14, 9, '#85d65c']
  ];
  for (const [bx, by, br, col] of blobs) {
    ctx.beginPath();
    ctx.arc(bx * s + dx, by * s, br * s, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
}

function drawPokeCenterPavilion(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);

  // Soft cast ground shadow
  ctx.fillStyle = 'rgba(26, 56, 26, 0.30)';
  ctx.beginPath();
  ctx.ellipse(18 * s, 14 * s, 88 * s, 26 * s, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Stone foundation plinth
  ctx.fillStyle = '#cbd5c0';
  ctx.beginPath();
  ctx.ellipse(0, 8 * s, 76 * s, 22 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e5e7dc';
  ctx.beginPath();
  ctx.ellipse(0, 3 * s, 74 * s, 20 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cylindrical cream pavilion wall
  const wallGrad = ctx.createLinearGradient(-64 * s, 0, 64 * s, 0);
  wallGrad.addColorStop(0, '#fdf8ea');
  wallGrad.addColorStop(0.55, '#f2e8d0');
  wallGrad.addColorStop(1, '#cfc2a3');
  ctx.fillStyle = wallGrad;
  ctx.beginPath();
  ctx.moveTo(-64 * s, -48 * s);
  ctx.lineTo(-64 * s, 2 * s);
  ctx.ellipse(0, 2 * s, 64 * s, 17 * s, 0, Math.PI, 0, true);
  ctx.lineTo(64 * s, -48 * s);
  ctx.closePath();
  ctx.fill();

  // Subtle architectural vertical pillar ribs
  ctx.strokeStyle = 'rgba(130, 114, 88, 0.28)';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  for (const px of [-46, -24, 24, 46]) {
    ctx.beginPath();
    ctx.moveTo(px * s, -44 * s);
    ctx.lineTo(px * s, 11 * s);
    ctx.stroke();
  }

  // Crisp doorway & warm interior glow
  ctx.fillStyle = '#243044';
  drawRoundedRect(ctx, -18 * s, -30 * s, 36 * s, 44 * s, 6 * s);
  ctx.fill();
  const doorGlow = ctx.createLinearGradient(0, -28 * s, 0, 14 * s);
  doorGlow.addColorStop(0, '#fef08a');
  doorGlow.addColorStop(1, '#f59e0b');
  ctx.fillStyle = doorGlow;
  ctx.globalAlpha = 0.25;
  drawRoundedRect(ctx, -14 * s, -26 * s, 28 * s, 38 * s, 4 * s);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Striped red-white awning over doorway
  for (let i = 0; i < 6; i++) {
    const ax = -22 * s + i * (44 * s / 6);
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ax, -32 * s);
    ctx.lineTo(ax + (44 * s / 6), -32 * s);
    ctx.lineTo(ax + (48 * s / 6) - 2 * s, -20 * s);
    ctx.lineTo(ax - 2 * s, -20 * s);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#991b1b';
  ctx.lineWidth = Math.max(1, 1.2 * s);
  ctx.strokeRect(-24 * s, -20 * s, 48 * s, 2.5 * s);

  // White lower rim of Pokéball Dome
  const rimGrad = ctx.createLinearGradient(-72 * s, -48 * s, 72 * s, -48 * s);
  rimGrad.addColorStop(0, '#ffffff');
  rimGrad.addColorStop(0.6, '#f1f5f9');
  rimGrad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(0, -47 * s, 72 * s, 20 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iconic Red Pokéball Dome Roof
  const domeGrad = ctx.createRadialGradient(-24 * s, -94 * s, 8 * s, 0, -64 * s, 78 * s);
  domeGrad.addColorStop(0, '#ff5959');
  domeGrad.addColorStop(0.45, '#dc2626');
  domeGrad.addColorStop(1, '#991b1b');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.ellipse(0, -52 * s, 70 * s, 18 * s, 0, 0, Math.PI);
  ctx.arc(0, -52 * s, 70 * s, Math.PI, 0, false);
  ctx.closePath();
  ctx.fill();

  // Curved glossy specular highlight on dome
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.beginPath();
  ctx.ellipse(-26 * s, -92 * s, 22 * s, 10 * s, -0.45, 0, Math.PI * 2);
  ctx.fill();

  // Iconic Black Equatorial Band
  ctx.strokeStyle = '#141923';
  ctx.lineWidth = 9 * s;
  ctx.beginPath();
  ctx.ellipse(0, -52 * s, 69 * s, 18 * s, 0, 0.08, Math.PI - 0.08);
  ctx.stroke();

  // Protruding 3D Center Pokéball Button
  ctx.fillStyle = '#141923';
  ctx.beginPath();
  ctx.ellipse(0, -35 * s, 16 * s, 12 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0, -35 * s, 10 * s, 7.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath();
  ctx.ellipse(0, -35 * s, 6 * s, 4.5 * s, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Mini Pokéball Drink Cart beside pavilion
  ctx.save();
  ctx.translate(64 * s, 26 * s);
  // Cart shadow
  ctx.fillStyle = 'rgba(24, 56, 24, 0.28)';
  ctx.beginPath();
  ctx.ellipse(6 * s, 12 * s, 28 * s, 8 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(-12 * s, 9 * s, 5.5 * s, 0, Math.PI * 2);
  ctx.arc(12 * s, 9 * s, 5.5 * s, 0, Math.PI * 2);
  ctx.fill();
  // Cart body
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-19 * s, -12 * s, 38 * s, 20 * s);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-19 * s, -12 * s, 38 * s, 7 * s);
  ctx.fillStyle = '#141414';
  ctx.fillRect(-19 * s, -5 * s, 38 * s, 2 * s);
  // Umbrella pole
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.moveTo(0, -12 * s);
  ctx.lineTo(0, -44 * s);
  ctx.stroke();
  // Striped red-white umbrella canopy
  for (let k = 0; k < 6; k++) {
    const a0 = Math.PI + (k * Math.PI) / 6;
    const a1 = Math.PI + ((k + 1) * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(0, -45 * s);
    ctx.arc(0, -34 * s, 26 * s, a0, a1);
    ctx.closePath();
    ctx.fillStyle = k % 2 === 0 ? '#dc2626' : '#ffffff';
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

function drawParkFloodlightTower(ctx, x, y, s, t) {
  ctx.save();
  ctx.translate(x, y);

  // Diagonal ground shadow
  ctx.fillStyle = 'rgba(24, 54, 24, 0.26)';
  ctx.beginPath();
  ctx.moveTo(-14 * s, 6 * s);
  ctx.lineTo(14 * s, 6 * s);
  ctx.lineTo(70 * s, 44 * s);
  ctx.lineTo(42 * s, 48 * s);
  ctx.closePath();
  ctx.fill();

  // Concrete base
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.moveTo(-18 * s, 8 * s);
  ctx.lineTo(18 * s, 8 * s);
  ctx.lineTo(12 * s, -10 * s);
  ctx.lineTo(-12 * s, -10 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-18 * s, 8 * s);
  ctx.lineTo(0, 8 * s);
  ctx.lineTo(0, -10 * s);
  ctx.lineTo(-12 * s, -10 * s);
  ctx.closePath();
  ctx.fill();

  // Metallic lattice pole
  const topY = -170 * s;
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = Math.max(1.5, 2.4 * s);
  ctx.beginPath();
  ctx.moveTo(-9 * s, -10 * s);
  ctx.lineTo(-4 * s, topY);
  ctx.moveTo(9 * s, -10 * s);
  ctx.lineTo(4 * s, topY);
  ctx.stroke();

  // X-bracing
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = Math.max(1, 1.4 * s);
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const f0 = i / steps;
    const f1 = (i + 1) / steps;
    const y0 = lerp(-10 * s, topY, f0);
    const y1 = lerp(-10 * s, topY, f1);
    const w0 = lerp(9 * s, 4 * s, f0);
    const w1 = lerp(9 * s, 4 * s, f1);
    ctx.beginPath();
    ctx.moveTo(-w0, y0);
    ctx.lineTo(w1, y1);
    ctx.moveTo(w0, y0);
    ctx.lineTo(-w1, y1);
    ctx.stroke();
  }

  // Subtle diagonal volumetric light cone cast onto court
  const pulse = 0.88 + 0.12 * Math.sin(t * 1.4);
  const beamGrad = ctx.createLinearGradient(-14 * s, topY, -250 * s, 110 * s);
  beamGrad.addColorStop(0, `rgba(254, 249, 195, ${(0.24 * pulse).toFixed(3)})`);
  beamGrad.addColorStop(0.55, `rgba(254, 240, 138, ${(0.09 * pulse).toFixed(3)})`);
  beamGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(-26 * s, topY - 12 * s);
  ctx.lineTo(-8 * s, topY + 20 * s);
  ctx.lineTo(-220 * s, 150 * s);
  ctx.lineTo(-300 * s, 30 * s);
  ctx.closePath();
  ctx.fill();

  // Angled 4x2 lamp housing
  ctx.save();
  ctx.translate(-8 * s, topY);
  ctx.rotate(-0.24);
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, -34 * s, -22 * s, 68 * s, 34 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = Math.max(1, 1.8 * s);
  ctx.stroke();

  // 4x2 glowing warm lamps
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const lx = (-24 + col * 16) * s;
      const ly = (-12 + row * 14) * s;
      const lg = ctx.createRadialGradient(lx, ly, 1 * s, lx, ly, 10 * s);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.45, '#fef08a');
      lg.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, 10 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(lx - 4.2 * s, ly - 3.6 * s, 8.4 * s, 7.2 * s);
    }
  }
  ctx.restore();
  ctx.restore();
}

function drawMinimalPokeballEmblem(ctx, cx, cy, r, lineCol = '#14161a', topCol = '#d62828', botCol = '#ffffff') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI, 0);
  ctx.closePath();
  ctx.fillStyle = topCol;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.closePath();
  ctx.fillStyle = botCol;
  ctx.fill();
  ctx.strokeStyle = lineCol;
  ctx.lineWidth = Math.max(1.5, r * 0.14);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = lineCol;
  ctx.fillRect(-r, -r * 0.11, r * 2, r * 0.22);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSwissFlutterFlag(ctx, x, y, s, t, phase = 0, dir = 1) {
  ctx.save();
  ctx.translate(x, y);
  // Crisp matte-slate flagpole
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = Math.max(1.4, 2.2 * s);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -34 * s);
  ctx.stroke();
  ctx.fillStyle = '#d62828';
  ctx.beginPath();
  ctx.arc(0, -35 * s, 2.5 * s, 0, Math.PI * 2);
  ctx.fill();

  // Rippling Swiss crimson flag with crisp white cross/stripe
  const fw = 26 * s * dir;
  const fh = 14 * s;
  const wave1 = Math.sin(t * 4.2 + phase) * 2.8 * s;
  const wave2 = Math.sin(t * 4.2 + phase + 1.4) * 4.2 * s;
  ctx.beginPath();
  ctx.moveTo(0, -33 * s);
  ctx.quadraticCurveTo(fw * 0.5, -33 * s + wave1, fw, -33 * s + wave2);
  ctx.lineTo(fw, -33 * s + fh + wave2);
  ctx.quadraticCurveTo(fw * 0.5, -33 * s + fh + wave1, 0, -33 * s + fh);
  ctx.closePath();
  ctx.fillStyle = '#d62828';
  ctx.fill();
  // Crisp white Swiss stripe
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, 2.4 * s);
  ctx.beginPath();
  ctx.moveTo(fw * 0.18, -33 * s + fh * 0.5 + wave1 * 0.35);
  ctx.quadraticCurveTo(fw * 0.55, -33 * s + fh * 0.5 + wave1, fw * 0.85, -33 * s + fh * 0.5 + wave2 * 0.85);
  ctx.stroke();
  ctx.restore();
}

// --- THEME 1 (FLAGSHIP DEFAULT): SWISS (瑞士球場 — Wyndon Stadium × Swiss Modernism) ---
function renderSwissDiorama(ctx, L, t, seeds) {
  const { w, h, isCompact, scale: s } = L;
  ctx.save();

  // 1. Crisp daylight sky-to-alabaster gradient above open stadium rim
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.32);
  skyGrad.addColorStop(0, '#a8cee8');
  skyGrad.addColorStop(0.52, '#dce9f5');
  skyGrad.addColorStop(1, '#f4f6f8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h * 0.36);

  // 2. Architectural alabaster & light-slate championship plaza floor
  const rise = Math.min(w * 0.17, h * (isCompact ? 0.085 : 0.165));
  const depth = Math.min(w * 0.16, h * 0.19);
  const bays = isCompact ? 5 : 9;
  const bx = (bay) => w * 0.5 * (1 + bay / bays);
  const by = (bay, level) => rise * level + depth * (0.22 + 0.78 * level) * ((bay / bays) ** 2);

  function panel(color, ...points) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const [bay, level] = points[i];
      if (i === 0) ctx.moveTo(bx(bay), by(bay, level));
      else ctx.lineTo(bx(bay), by(bay, level));
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function tier(top, bottom, color) {
    const pts = [];
    for (let i = -bays; i <= bays; i++) pts.push([i, top]);
    for (let i = bays; i >= -bays; i--) pts.push([i, bottom]);
    panel(color, ...pts);
  }

  const floorGrad = ctx.createLinearGradient(0, rise, 0, h);
  floorGrad.addColorStop(0, '#cfd6de');
  floorGrad.addColorStop(0.32, '#e6ebf0');
  floorGrad.addColorStop(1, '#f7f8fa');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, rise, w, h - rise);

  // Perspective Swiss architectural floor grid
  ctx.strokeStyle = 'rgba(24, 27, 32, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -bays; i <= bays; i++) {
    ctx.moveTo(bx(i), by(i, 1.0));
    ctx.lineTo(bx(i * 1.92), h);
  }
  ctx.stroke();

  // Subtle architectural dot-matrix accent across lower apron
  const gap = Math.max(16, Math.round(24 * s));
  ctx.fillStyle = 'rgba(24, 27, 32, 0.09)';
  for (let row = Math.ceil(rise + 14); row < h; row += gap) {
    for (let col = gap * 0.5; col < w; col += gap) ctx.fillRect(col, row, 1.5, 1.5);
  }

  // Sculpted inlaid stadium track rings framing the center court
  const drawTrack = (radius, lw, color) => {
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.58, w * 0.38 * radius, h * 0.40 * radius, 0, 0, Math.PI * 2);
    ctx.lineWidth = lw * s;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  drawTrack(1.09, 1.2, '#b8c0ca');
  drawTrack(1.00, 30, '#cbd2db');
  drawTrack(1.00, 26, '#ffffff');
  drawTrack(1.00, 4.5, '#d62828');
  drawTrack(0.92, 1.8, '#ffffff');

  // 3. Curved White & Light-Slate Stadium Bowls + Cantilevered Roof Ribs
  tier(0.06, 1.04, '#b8c1cc');
  tier(0.02, 0.34, '#eef2f6');
  tier(0.08, 0.14, '#d2dae3');
  for (let i = -bays; i <= bays; i++) {
    const end = i * 1.22;
    panel('#9aa5b4', [end - 0.12, -0.26], [end + 0.12, -0.26], [i + 0.08, 0.36], [i - 0.08, 0.36]);
    panel('#ffffff', [end - 0.12, -0.26], [end + 0.04, -0.26], [i + 0.03, 0.36], [i - 0.08, 0.36]);
    if (i % 3 !== 0) continue;
    panel('#334155', [i - 0.42, 0.12], [i + 0.42, 0.12], [i + 0.36, 0.24], [i - 0.36, 0.24]);
    for (let j = -3; j <= 3; j++) {
      const a = i + j * 0.11;
      panel('#fffbeb', [a - 0.04, 0.145], [a + 0.04, 0.145], [a + 0.038, 0.215], [a - 0.038, 0.215]);
    }
  }
  tier(0.28, 0.36, '#ffffff');
  tier(0.36, 0.40, '#64748b');

  // Stepped spectator tiers & radial white aisles
  const rows = isCompact ? 3 : 5;
  for (let row = 0; row < rows; row++) {
    const level = 0.42 + row * 0.34 / rows;
    tier(level, level + 0.27 / rows, row % 2 === 0 ? '#dce2e8' : '#d0d7df');
    ctx.beginPath();
    for (let i = -bays; i <= bays; i++) ctx.lineTo(bx(i), by(i, level + 0.08 / rows));
    ctx.setLineDash([5 * s, 3.5 * s]);
    ctx.lineWidth = 2.6 * s;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (let i = -bays; i <= bays; i++) {
    const front = i * 1.05;
    panel('#f8fafc', [i - 0.055, 0.40], [i + 0.055, 0.40], [front + 0.095, 0.78], [front - 0.095, 0.78]);
    panel('#94a3b8', [i + 0.055, 0.40], [i + 0.085, 0.40], [front + 0.13, 0.78], [front + 0.095, 0.78]);
  }

  // Razor-sharp Swiss Crimson Fascia Band with minimalist chevrons
  tier(0.755, 1.00, '#ffffff');
  tier(0.782, 0.972, '#ad1c1c');
  tier(0.782, 0.935, '#d62828');
  for (let i = -bays; i < bays; i++) {
    if (i % 2 === 0) panel('rgba(255,255,255,0.06)', [i, 0.782], [i + 1, 0.782], [i + 1, 0.935], [i, 0.935]);
    if (i % 3 !== 0) continue;
    for (const off of [-0.11, 0, 0.11]) {
      const a = i + off;
      panel('#ffffff', [a, 0.812], [a + 0.052, 0.812], [a, 0.905], [a - 0.052, 0.905]);
    }
  }
  tier(1.00, 1.022, '#475569');

  // 4. Minimalist Pokéball Gate Emblems flanking left & right concourses
  if (!isCompact) {
    const gateY = by(-bays + 1.6, 1.02) + 36 * s;
    drawMinimalPokeballEmblem(ctx, L.leftWingX - 10 * s, gateY, 24 * s);
    drawMinimalPokeballEmblem(ctx, L.rightWingX + 10 * s, gateY, 24 * s);
  }

  // 5. Twin Architectural Floodlight Gantries casting subtle diagonal volumetric light beams
  const pulse = 0.88 + 0.12 * Math.sin(t * 1.2);
  const drawGantry = (gx, gy, dir) => {
    ctx.save();
    // Volumetric diagonal sunlight/floodlight beam
    const beamEndX = gx + dir * w * 0.34;
    const beamGrad = ctx.createLinearGradient(gx, gy, beamEndX, h * 0.78);
    beamGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.34 * pulse).toFixed(3)})`);
    beamGrad.addColorStop(0.55, `rgba(241, 245, 249, ${(0.12 * pulse).toFixed(3)})`);
    beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(gx - 22 * s, gy + 6 * s);
    ctx.lineTo(gx + 22 * s, gy + 6 * s);
    ctx.lineTo(beamEndX + 95 * s, h * 0.82);
    ctx.lineTo(beamEndX - 95 * s, h * 0.82);
    ctx.closePath();
    ctx.fill();

    // Sleek architectural steel gantry frame
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(2, 3.2 * s);
    ctx.beginPath();
    ctx.moveTo(gx - 12 * s * dir, gy + 56 * s);
    ctx.lineTo(gx - 4 * s * dir, gy);
    ctx.moveTo(gx + 10 * s * dir, gy + 56 * s);
    ctx.lineTo(gx + 6 * s * dir, gy);
    ctx.stroke();

    // Minimalist white-slate LED light bar
    ctx.fillStyle = '#1e293b';
    drawRoundedRect(ctx, gx - 28 * s, gy - 12 * s, 56 * s, 18 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (let k = 0; k < 4; k++) {
      ctx.fillRect(gx - 22 * s + k * 12 * s, gy - 8 * s, 8 * s, 10 * s);
    }
    ctx.restore();
  };
  drawGantry(w * (isCompact ? 0.16 : 0.21), by(-bays * 0.58, 0.20), 1);
  drawGantry(w * (isCompact ? 0.84 : 0.79), by(bays * 0.58, 0.20), -1);

  // 6. Animated Swiss Red-White Championship Flags fluttering along stadium crown
  const flagBays = isCompact ? [-3, 3] : [-7, -4, 4, 7];
  for (let i = 0; i < flagBays.length; i++) {
    const fb = flagBays[i];
    drawSwissFlutterFlag(ctx, bx(fb), by(fb, 0.27), s * (isCompact ? 0.65 : 0.88), t, i * 1.15, fb < 0 ? 1 : -1);
  }

  // Court architectural shadow
  drawCourtGroundShadow(ctx, L, 'rgba(15, 23, 42, 0.16)');

  // 7. Soft drifting atmospheric light specks
  for (let i = 0; i < seeds.length; i++) {
    const p = seeds[i];
    const px = ((p.x + t * p.speedX * 0.45 + 1) % 1) * w;
    const py = ((p.y - t * p.speedY * 0.38 + 1) % 1) * h;
    const alpha = 0.20 + 0.34 * (0.5 + 0.5 * Math.sin(t * 1.8 + p.phase));
    ctx.fillStyle = p.hueSlot === 0
      ? `rgba(214, 40, 40, ${(alpha * 0.38).toFixed(3)})`
      : `rgba(255, 255, 255, ${(alpha * 0.85).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(px, py, p.size * 0.72, 0, Math.PI * 2);
    ctx.fill();
  }

  drawUE5AtmosphereOverlay(ctx, L, t, 'swiss');
  ctx.restore();
}

// --- THEME 2: PARK (精靈公園 — Sunlit Championship Botanical Arena) ---
function renderParkDiorama(ctx, L, t, seeds) {
  const { w, h, horizonY, scale: s } = L;

  // Rich atmospheric sunlit sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 26);
  skyGrad.addColorStop(0, '#4ba8e6');
  skyGrad.addColorStop(0.55, '#9ed9fb');
  skyGrad.addColorStop(1, '#e6f5dc');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY + 26);

  // Soft sunlit atmospheric clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  const cloudDrift = (t * 7) % (w + 280);
  for (let i = 0; i < 4; i++) {
    const cx = ((i * w * 0.30 + cloudDrift) % (w + 240)) - 120;
    const cy = horizonY * (0.26 + (i % 2) * 0.20);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56 * s, 13 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 28 * s, cy + 4 * s, 32 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 30 * s, cy + 4 * s, 30 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft distant layered hills with atmospheric perspective
  const drawHillLayer = (baseY, amp, freq, phase, color) => {
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 30);
    for (let x = 0; x <= w; x += 24) {
      const y = baseY - Math.sin((x / w) * Math.PI * freq + phase) * amp - Math.cos((x / w) * Math.PI * freq * 1.7 + phase) * (amp * 0.35);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, horizonY + 30);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  drawHillLayer(horizonY - 4 * s, 26 * s, 2.2, 0.6, '#7cbba8');
  drawHillLayer(horizonY + 6 * s, 18 * s, 3.0, 2.1, '#58a172');

  // Lush manicured championship emerald grass lawn
  const lawnGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  lawnGrad.addColorStop(0, '#3e9654');
  lawnGrad.addColorStop(0.40, '#2f7e45');
  lawnGrad.addColorStop(1, '#215f34');
  ctx.fillStyle = lawnGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Perspective mowed turf bands
  ctx.save();
  const bandCount = 12;
  const vpX = w * 0.5;
  for (let i = -bandCount; i <= bandCount; i++) {
    if ((i & 1) !== 0) continue;
    const x0 = vpX + i * (w * 0.08);
    const x1 = vpX + (i + 1) * (w * 0.08);
    const bx0 = vpX + (x0 - vpX) * 2.55;
    const bx1 = vpX + (x1 - vpX) * 2.55;
    ctx.beginPath();
    ctx.moveTo(lerp(vpX, x0, 0.45), horizonY);
    ctx.lineTo(lerp(vpX, x1, 0.45), horizonY);
    ctx.lineTo(bx1, h);
    ctx.lineTo(bx0, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(134, 239, 172, 0.11)';
    ctx.fill();
  }
  ctx.restore();

  // Architectural pale limestone border terrace framing the central emerald court
  ctx.save();
  const padX = L.isCompact ? 20 : 48 * s;
  const padY = L.isCompact ? 16 : 32 * s;
  const topW = L.courtW * 0.88 + padX * 1.4;
  const botW = L.courtW * 1.08 + padX * 2.0;
  const topY = Math.max(horizonY + 10, L.courtY - L.courtH * 0.46 - padY * 0.6);
  const botY = Math.min(h + 20, L.courtY + L.courtH * 0.50 + padY);
  ctx.beginPath();
  ctx.moveTo(L.courtX - topW * 0.5, topY);
  ctx.lineTo(L.courtX + topW * 0.5, topY);
  ctx.lineTo(L.courtX + botW * 0.5, botY);
  ctx.lineTo(L.courtX - botW * 0.5, botY);
  ctx.closePath();
  ctx.fillStyle = '#e7ebe3';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.8, 2.5 * s);
  ctx.stroke();
  ctx.restore();

  // Clean architectural white garden balustrade along horizon
  ctx.save();
  const fenceY = horizonY + 12 * s;
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.82)';
  ctx.lineWidth = Math.max(1.8, 2.6 * s);
  ctx.beginPath();
  ctx.moveTo(0, fenceY - 6 * s);
  ctx.lineTo(w, fenceY - 6 * s);
  ctx.moveTo(0, fenceY + 2 * s);
  ctx.lineTo(w, fenceY + 2 * s);
  ctx.stroke();
  ctx.fillStyle = '#e2e8f0';
  const postStep = Math.max(30, 42 * s);
  for (let px = 14; px < w; px += postStep) {
    ctx.fillRect(px - 2 * s, fenceY - 11 * s, 4 * s, 18 * s);
  }
  ctx.restore();

  // Court ground shadow
  drawCourtGroundShadow(ctx, L, 'rgba(14, 42, 24, 0.34)');

  // Multi-layered swaying emerald botanical trees
  const swayA = Math.sin(t * 1.15);
  const swayB = Math.sin(t * 1.35 + 1.4);
  drawParkTree(ctx, w * 0.05, horizonY + 55 * s, s * 0.96, swayA, 'pine');
  drawParkTree(ctx, w * 0.14, horizonY + 34 * s, s * 0.84, swayB, 'oak');
  drawParkTree(ctx, w * 0.87, horizonY + 38 * s, s * 0.86, swayA, 'oak');
  drawParkTree(ctx, w * 0.95, horizonY + 62 * s, s * 0.98, swayB, 'pine');

  // Left Wing: Modern White/Red Pokéball Pavilion + Drink Cart
  const pavX = L.isCompact ? w * 0.14 : L.leftWingX;
  const pavY = L.isCompact ? horizonY + 92 * s : L.h * 0.47;
  drawPokeCenterPavilion(ctx, pavX, pavY, L.isCompact ? s * 0.65 : s * 0.94);

  // Right Wing: Architectural Botanical Stadium Floodlight Tower
  const flX = L.isCompact ? w * 0.88 : L.rightWingX + 12 * s;
  const flY = L.isCompact ? horizonY + 130 * s : L.h * 0.56;
  drawParkFloodlightTower(ctx, flX, flY, L.isCompact ? s * 0.66 : s * 0.96, t);

  // Foreground corner shrubs
  drawParkBush(ctx, w * 0.07, h * 0.86, s * 1.12, swayA);
  drawParkBush(ctx, w * 0.16, h * 0.92, s * 0.88, swayB);
  drawParkBush(ctx, w * 0.93, h * 0.85, s * 1.12, swayB);
  drawParkBush(ctx, w * 0.84, h * 0.92, s * 0.86, swayA);

  // Drifting golden pollen & soft pink cherry blossom petals
  ctx.save();
  for (let i = 0; i < seeds.length; i++) {
    const p = seeds[i];
    const px = ((p.x + t * (p.speedX * 0.8 + 0.012) + 1) % 1) * w;
    const py = ((p.y + t * p.speedY * 0.45 + 1) % 1) * h;
    const alpha = 0.34 + 0.42 * (0.5 + 0.5 * Math.sin(t * 2.1 + p.phase));
    if (p.hueSlot === 0) {
      // Soft pink petal
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(t * 1.6 + p.phase);
      ctx.fillStyle = `rgba(251, 182, 206, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 1.45, p.size * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Golden sunlit pollen mote
      ctx.fillStyle = `rgba(254, 243, 199, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.size * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  drawUE5AtmosphereOverlay(ctx, L, t, 'park');
}

// --- THEME 2: ROCK (搖滾舞台 — Neon Rock Concert Stage) ---
function drawRockStageArchAndSpeakers(ctx, x, y, s, t) {
  ctx.save();
  ctx.translate(x, y);

  // Pulsing bass phase (approx 126 BPM)
  const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 13.2), 3);

  // Curved dark metallic truss arch
  ctx.save();
  ctx.strokeStyle = '#1b142c';
  ctx.lineWidth = 18 * s;
  ctx.beginPath();
  ctx.arc(10 * s, 26 * s, 86 * s, Math.PI * 0.98, Math.PI * 1.92);
  ctx.stroke();
  ctx.strokeStyle = '#4c1d95';
  ctx.lineWidth = 2.5 * s;
  ctx.beginPath();
  ctx.arc(10 * s, 26 * s, 94 * s, Math.PI * 0.98, Math.PI * 1.92);
  ctx.arc(10 * s, 26 * s, 78 * s, Math.PI * 0.98, Math.PI * 1.92);
  ctx.stroke();

  // Glowing magenta neon strip on arch
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 3.2 * s;
  ctx.shadowColor = '#d946ef';
  ctx.shadowBlur = 14 * s;
  ctx.beginPath();
  ctx.arc(10 * s, 26 * s, 86 * s, Math.PI * 1.02, Math.PI * 1.88);
  ctx.stroke();

  // Glowing Neon Magenta Star Emblem at arch peak
  const starX = 10 * s;
  const starY = -62 * s;
  ctx.fillStyle = '#fdf4ff';
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 3.5 * s;
  drawStarPolygon(ctx, starX, starY, 22 * s, 9.5 * s, 5, -Math.PI * 0.5);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Stacked Dual Subwoofer Speaker Towers
  const drawSubCabinet = (cx, cy, cw, ch) => {
    // 3D angled side face
    ctx.fillStyle = '#0f0a1c';
    ctx.beginPath();
    ctx.moveTo(cx + cw * 0.5, cy - ch * 0.5);
    ctx.lineTo(cx + cw * 0.5 + 14 * s, cy - ch * 0.5 + 8 * s);
    ctx.lineTo(cx + cw * 0.5 + 14 * s, cy + ch * 0.5 + 8 * s);
    ctx.lineTo(cx + cw * 0.5, cy + ch * 0.5);
    ctx.closePath();
    ctx.fill();
    // Front cabinet
    ctx.fillStyle = '#1f1636';
    drawRoundedRect(ctx, cx - cw * 0.5, cy - ch * 0.5, cw, ch, 4 * s);
    ctx.fill();
    ctx.strokeStyle = '#6d28d9';
    ctx.lineWidth = Math.max(1.2, 1.8 * s);
    ctx.stroke();

    // Dual circular woofer cones with pulsing neon bass rings
    for (const wyOff of [-ch * 0.24, ch * 0.24]) {
      const wr = Math.min(cw, ch * 0.48) * 0.34;
      ctx.fillStyle = '#090612';
      ctx.beginPath();
      ctx.arc(cx, cy + wyOff, wr * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = wyOff < 0 ? '#e879f9' : '#38bdf8';
      ctx.lineWidth = (2 + beat * 2.2) * s;
      ctx.beginPath();
      ctx.arc(cx, cy + wyOff, wr * (0.86 + beat * 0.14), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#312e81';
      ctx.beginPath();
      ctx.arc(cx, cy + wyOff, wr * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawSubCabinet(-34 * s, 4 * s, 44 * s, 72 * s);
  drawSubCabinet(-32 * s, 80 * s, 50 * s, 74 * s);
  drawSubCabinet(24 * s, 54 * s, 42 * s, 68 * s);

  ctx.restore();
}

function drawRockGuitarAndSynth(ctx, x, y, s, t) {
  ctx.save();
  ctx.translate(x, y);

  // Glowing neon star floor prop
  ctx.save();
  ctx.translate(-34 * s, 82 * s);
  ctx.scale(1, 0.42);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3 * s;
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 12 * s;
  drawStarPolygon(ctx, 0, 0, 34 * s, 14 * s, 5, t * 0.4);
  ctx.stroke();
  ctx.restore();

  // Combo Amp Stand
  ctx.fillStyle = '#1b142e';
  drawRoundedRect(ctx, -18 * s, -2 * s, 64 * s, 54 * s, 4 * s);
  ctx.fill();
  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();
  // Amp grille + glowing knobs
  ctx.fillStyle = '#0e0a1a';
  ctx.fillRect(-12 * s, 12 * s, 52 * s, 34 * s);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#38bdf8' : '#e879f9';
    ctx.beginPath();
    ctx.arc((-6 + i * 13) * s, 5 * s, 2.6 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3D Neon Electric Guitar leaning on amp
  ctx.save();
  ctx.translate(10 * s, -22 * s);
  ctx.rotate(-0.28);
  // Neck & headstock
  ctx.fillStyle = '#312e81';
  ctx.fillRect(-4.5 * s, -96 * s, 9 * s, 76 * s);
  ctx.fillStyle = '#e879f9';
  ctx.beginPath();
  ctx.moveTo(-7 * s, -96 * s);
  ctx.lineTo(8 * s, -108 * s);
  ctx.lineTo(10 * s, -92 * s);
  ctx.lineTo(-4 * s, -88 * s);
  ctx.closePath();
  ctx.fill();
  // Jagged Neon Rock Guitar Body
  const gGrad = ctx.createLinearGradient(-26 * s, -20 * s, 26 * s, 32 * s);
  gGrad.addColorStop(0, '#38bdf8');
  gGrad.addColorStop(0.55, '#a855f7');
  gGrad.addColorStop(1, '#ec4899');
  ctx.fillStyle = gGrad;
  ctx.shadowColor = '#e879f9';
  ctx.shadowBlur = 14 * s;
  ctx.beginPath();
  ctx.moveTo(0, -24 * s);
  ctx.lineTo(24 * s, -8 * s);
  ctx.lineTo(14 * s, 10 * s);
  ctx.lineTo(28 * s, 32 * s);
  ctx.lineTo(4 * s, 22 * s);
  ctx.lineTo(-22 * s, 34 * s);
  ctx.lineTo(-14 * s, 8 * s);
  ctx.lineTo(-24 * s, -10 * s);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  // Pickups & glowing strings
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-10 * s, -6 * s, 20 * s, 6 * s);
  ctx.fillRect(-10 * s, 6 * s, 20 * s, 6 * s);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = Math.max(0.8, 1 * s);
  for (const sx of [-2.4, 0, 2.4]) {
    ctx.beginPath();
    ctx.moveTo(sx * s, -92 * s);
    ctx.lineTo(sx * s, 16 * s);
    ctx.stroke();
  }
  ctx.restore();

  // DJ Synth Deck below amp
  ctx.save();
  ctx.translate(-8 * s, 80 * s);
  ctx.fillStyle = '#18102a';
  ctx.beginPath();
  ctx.moveTo(-40 * s, -14 * s);
  ctx.lineTo(40 * s, -14 * s);
  ctx.lineTo(50 * s, 16 * s);
  ctx.lineTo(-50 * s, 16 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.6 * s;
  ctx.stroke();
  // Dual jog wheels
  for (const jx of [-24, 24]) {
    ctx.strokeStyle = jx < 0 ? '#e879f9' : '#38bdf8';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.ellipse(jx * s, 2 * s, 12 * s, 6.5 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Equalizer LED bars
  for (let b = 0; b < 5; b++) {
    const bh = (4 + 9 * (0.5 + 0.5 * Math.sin(t * 9 + b * 1.3))) * s;
    ctx.fillStyle = b % 2 === 0 ? '#38bdf8' : '#e879f9';
    ctx.fillRect((-10 + b * 4.5) * s, 8 * s - bh, 3 * s, bh);
  }
  ctx.restore();

  ctx.restore();
}

function renderRockDiorama(ctx, L, t, seeds) {
  const { w, h, horizonY, scale: s } = L;

  // High-craft obsidian concert dome backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#070a12');
  bgGrad.addColorStop(0.26, '#131826');
  bgGrad.addColorStop(1, '#090c14');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle crimson & electric cyan horizon dome glow
  const hGlow = ctx.createRadialGradient(w * 0.5, horizonY, 20, w * 0.5, horizonY, w * 0.62);
  hGlow.addColorStop(0, 'rgba(255, 46, 99, 0.22)');
  hGlow.addColorStop(0.45, 'rgba(0, 229, 255, 0.12)');
  hGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, 0, w, h * 0.62);

  // Overhead rear steel truss bar + live animated equalizer screens
  ctx.save();
  const trussY = Math.max(18, horizonY * 0.32);
  ctx.fillStyle = '#0f1420';
  ctx.fillRect(0, trussY - 5 * s, w, 10 * s);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(0, trussY - 5 * s, w, 10 * s);

  const eqCount = L.isCompact ? 16 : 28;
  const eqBandW = Math.min(w * 0.62, 680 * s);
  const eqStartX = (w - eqBandW) * 0.5;
  const barStep = eqBandW / eqCount;
  for (let i = 0; i < eqCount; i++) {
    const wave = 0.5 + 0.5 * Math.sin(t * 7.8 + i * 0.65) * Math.cos(t * 3.1 - i * 0.32);
    const barH = (6 + wave * 34) * s;
    const bx = eqStartX + i * barStep + 2;
    const by = horizonY - 4 * s - barH;
    const col = i % 3 === 0 ? '#ff2e63' : (i % 3 === 1 ? '#00e5ff' : '#fbbf24');
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(bx, by, Math.max(2, barStep - 4), barH);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Perspective razor-sharp crimson & cyan floor grid
  ctx.save();
  const vpX = w * 0.5;
  ctx.lineWidth = 1.2;
  for (let i = -10; i <= 10; i++) {
    const bx = vpX + i * (w * 0.11);
    const tx = lerp(vpX, bx, 0.22);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 46, 99, 0.22)' : 'rgba(0, 229, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(tx, horizonY);
    ctx.lineTo(bx, h);
    ctx.stroke();
  }
  for (let r = 0; r < 10; r++) {
    const frac = Math.pow(r / 9, 1.55);
    const ry = lerp(horizonY, h, frac);
    ctx.strokeStyle = r % 2 === 0 ? 'rgba(0, 229, 255, 0.20)' : 'rgba(255, 46, 99, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(w, ry);
    ctx.stroke();
  }
  ctx.restore();

  // Razor-sharp angled crimson / cyan / amber concert light beams
  ctx.save();
  const beams = [
    { ox: w * 0.10, color: 'rgba(255, 46, 99, 0.20)', base: 0.36, amp: 0.18, spd: 0.85 },
    { ox: w * 0.28, color: 'rgba(0, 229, 255, 0.18)', base: 0.56, amp: 0.16, spd: -1.05 },
    { ox: w * 0.50, color: 'rgba(251, 191, 36, 0.14)', base: 0.50, amp: 0.20, spd: 0.72 },
    { ox: w * 0.72, color: 'rgba(0, 229, 255, 0.18)', base: 0.44, amp: 0.16, spd: 1.02 },
    { ox: w * 0.90, color: 'rgba(255, 46, 99, 0.20)', base: 0.64, amp: 0.18, spd: -0.82 }
  ];
  for (const b of beams) {
    const targetX = w * (b.base + Math.sin(t * b.spd) * b.amp);
    const grad = ctx.createLinearGradient(b.ox, 0, targetX, h * 0.86);
    grad.addColorStop(0, b.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(b.ox - 7, 0);
    ctx.lineTo(b.ox + 7, 0);
    ctx.lineTo(targetX + 78 * s, h * 0.9);
    ctx.lineTo(targetX - 78 * s, h * 0.9);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Court underglow & shadow
  drawCourtGroundShadow(ctx, L, 'rgba(5, 7, 12, 0.70)', 'rgba(255, 46, 99, 0.18)');

  // Left & Right Architectural Speaker Arrays + Stage Rig
  drawRockStageArchAndSpeakers(
    ctx,
    L.isCompact ? w * 0.14 : L.leftWingX,
    L.isCompact ? horizonY + 86 * s : h * 0.48,
    L.isCompact ? s * 0.62 : s * 0.94,
    t
  );
  drawRockGuitarAndSynth(
    ctx,
    L.isCompact ? w * 0.86 : L.rightWingX,
    L.isCompact ? horizonY + 96 * s : h * 0.50,
    L.isCompact ? s * 0.62 : s * 0.94,
    t
  );

  // Rising crimson / cyan / amber neon sparks
  ctx.save();
  for (let i = 0; i < seeds.length; i++) {
    const p = seeds[i];
    const px = ((p.x + Math.sin(t * 0.7 + p.phase) * 0.02 + 1) % 1) * w;
    const py = ((p.y - t * p.speedY * 1.45 + 1) % 1) * h;
    const alpha = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 4.4 + p.phase));
    const col = p.hueSlot === 0 ? `rgba(255, 46, 99, ${alpha.toFixed(3)})`
      : (p.hueSlot === 1 ? `rgba(0, 229, 255, ${alpha.toFixed(3)})` : `rgba(251, 191, 36, ${alpha.toFixed(3)})`);
    ctx.fillStyle = col;
    ctx.fillRect(px, py, p.size * 1.1, p.size * 1.1);
  }
  ctx.restore();
  drawUE5AtmosphereOverlay(ctx, L, t, 'rock');
}

// --- THEME 3: LAB (天文基地 — Sci-Fi Observatory Research Base) ---
function drawLabSolarArray(ctx, x, y, wPanel, hPanel, flip = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0f2544';
  ctx.beginPath();
  ctx.moveTo(-wPanel * 0.42, -hPanel * 0.5);
  ctx.lineTo(wPanel * 0.5, -hPanel * 0.5 + flip * 6);
  ctx.lineTo(wPanel * 0.42, hPanel * 0.5 + flip * 6);
  ctx.lineTo(-wPanel * 0.5, hPanel * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
  ctx.lineWidth = 1;
  for (let c = 1; c < 5; c++) {
    const frac = c / 5;
    ctx.beginPath();
    ctx.moveTo(lerp(-wPanel * 0.42, wPanel * 0.5, frac), lerp(-hPanel * 0.5, -hPanel * 0.5 + flip * 6, frac));
    ctx.lineTo(lerp(-wPanel * 0.5, wPanel * 0.42, frac), lerp(hPanel * 0.5, hPanel * 0.5 + flip * 6, frac));
    ctx.stroke();
  }
  ctx.restore();
}

function drawLabRadarTower(ctx, x, y, s, t) {
  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(14 * s, 26 * s, 54 * s, 16 * s, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // White-steel tapered observatory tower
  const towerGrad = ctx.createLinearGradient(-34 * s, 0, 34 * s, 0);
  towerGrad.addColorStop(0, '#f8fafc');
  towerGrad.addColorStop(0.55, '#cbd5e1');
  towerGrad.addColorStop(1, '#64748b');
  ctx.fillStyle = towerGrad;
  ctx.beginPath();
  ctx.moveTo(-34 * s, 26 * s);
  ctx.lineTo(34 * s, 26 * s);
  ctx.lineTo(20 * s, -54 * s);
  ctx.lineTo(-20 * s, -54 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.4 * s;
  ctx.stroke();

  // Technical rib bands & blinking telemetry LEDs
  ctx.fillStyle = '#334155';
  ctx.fillRect(-25 * s, -12 * s, 50 * s, 6 * s);
  ctx.fillRect(-21 * s, -44 * s, 42 * s, 5 * s);
  const blinkA = Math.sin(t * 5.2) > 0;
  const blinkB = Math.sin(t * 3.8 + 1.8) > 0;
  ctx.fillStyle = blinkA ? '#ef4444' : '#7f1d1d';
  ctx.beginPath();
  ctx.arc(-10 * s, -32 * s, 3.2 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = blinkB ? '#38bdf8' : '#0c4a6e';
  ctx.beginPath();
  ctx.arc(8 * s, -32 * s, 3.2 * s, 0, Math.PI * 2);
  ctx.fill();

  // Rotating 3D Parabolic Satellite Radar Dish
  const rot = Math.sin(t * 0.72) * 0.55;
  const dishX = 0;
  const dishY = -88 * s;

  // Sweeping translucent radar scan arc
  ctx.save();
  ctx.translate(dishX, dishY);
  const sweepAngle = -0.35 + rot * 0.9;
  const scanGrad = ctx.createRadialGradient(0, 0, 12 * s, 0, 0, 150 * s);
  scanGrad.addColorStop(0, 'rgba(56, 189, 248, 0.28)');
  scanGrad.addColorStop(0.65, 'rgba(14, 165, 233, 0.08)');
  scanGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = scanGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 150 * s, sweepAngle - 0.26, sweepAngle + 0.26);
  ctx.closePath();
  ctx.fill();

  // Gimbal neck
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 6 * s;
  ctx.beginPath();
  ctx.moveTo(0, 36 * s);
  ctx.lineTo(0, 4 * s);
  ctx.stroke();

  // Dish back shell
  ctx.rotate(-0.32 + rot * 0.25);
  const rx = (28 + Math.abs(Math.cos(rot)) * 18) * s;
  const ry = 46 * s;
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  ctx.ellipse(-6 * s, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Concave white dish face
  const dishGrad = ctx.createRadialGradient(6 * s, -8 * s, 4 * s, 0, 0, ry);
  dishGrad.addColorStop(0, '#ffffff');
  dishGrad.addColorStop(0.6, '#e2e8f0');
  dishGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = dishGrad;
  ctx.beginPath();
  ctx.ellipse(2 * s, 0, rx * 0.92, ry * 0.94, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 2.2 * s;
  ctx.stroke();

  // Concentric dish rings
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.35)';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath();
  ctx.ellipse(2 * s, 0, rx * 0.56, ry * 0.56, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Tripod feed horn protruding forward
  const hornX = (28 + Math.sin(rot) * 8) * s;
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.8 * s;
  ctx.beginPath();
  ctx.moveTo(2 * s, -ry * 0.65);
  ctx.lineTo(hornX, 0);
  ctx.moveTo(2 * s, ry * 0.65);
  ctx.lineTo(hornX, 0);
  ctx.moveTo(-rx * 0.45, 0);
  ctx.lineTo(hornX, 0);
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(hornX, 0, 4.5 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawLabHoloObservatory(ctx, x, y, s, t) {
  ctx.save();
  ctx.translate(x, y);

  // Ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.beginPath();
  ctx.ellipse(10 * s, 26 * s, 68 * s, 20 * s, -0.05, 0, Math.PI * 2);
  ctx.fill();

  // Chamfered steel base
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.ellipse(0, 20 * s, 58 * s, 18 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.ellipse(0, 12 * s, 54 * s, 16 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Central Glowing Cyan Energy Pylon
  const pulse = 0.78 + 0.22 * Math.sin(t * 2.8);
  const pylonGrad = ctx.createLinearGradient(0, -108 * s, 0, 10 * s);
  pylonGrad.addColorStop(0, '#e0f2fe');
  pylonGrad.addColorStop(0.5, '#38bdf8');
  pylonGrad.addColorStop(1, '#0284c7');
  ctx.fillStyle = pylonGrad;
  ctx.fillRect(-10 * s, -86 * s, 20 * s, 96 * s);

  // Translucent Holo Observatory Dome
  const domeGlow = ctx.createRadialGradient(0, -40 * s, 6 * s, 0, -24 * s, 62 * s);
  domeGlow.addColorStop(0, `rgba(186, 230, 253, ${(0.55 * pulse).toFixed(3)})`);
  domeGlow.addColorStop(0.6, `rgba(56, 189, 248, ${(0.24 * pulse).toFixed(3)})`);
  domeGlow.addColorStop(1, 'rgba(14, 165, 233, 0.04)');
  ctx.fillStyle = domeGlow;
  ctx.beginPath();
  ctx.arc(0, 6 * s, 52 * s, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.75)';
  ctx.lineWidth = 1.8 * s;
  ctx.stroke();

  // Floating Orbital Data Rings
  for (let r = 0; r < 2; r++) {
    ctx.save();
    ctx.translate(0, -56 * s);
    ctx.rotate((r === 0 ? 0.34 : -0.38) + Math.sin(t * 0.7 + r) * 0.06);
    const rx = (56 + r * 14) * s;
    const ry = (16 + r * 4) * s;
    ctx.strokeStyle = r === 0 ? 'rgba(56, 189, 248, 0.78)' : 'rgba(186, 230, 253, 0.62)';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Orbiting satellite data node
    const ang = t * (r === 0 ? 1.55 : -1.25) + r * 2.1;
    const nx = Math.cos(ang) * rx;
    const ny = Math.sin(ang) * ry;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(nx, ny, 4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawLabAstrolabeRings(ctx, cx, cy, s, t) {
  ctx.save();
  ctx.translate(cx, cy);
  // Translucent 3D perspective astrolabe + Pokéball meridian rings
  const ringConfigs = [
    { rx: 148 * s, ry: 44 * s, rot: 0.12 + Math.sin(t * 0.35) * 0.06, col: 'rgba(56, 189, 248, 0.32)', spd: 0.55 },
    { rx: 112 * s, ry: 34 * s, rot: -0.18 + Math.cos(t * 0.28) * 0.05, col: 'rgba(248, 250, 252, 0.28)', spd: -0.75 },
    { rx: 78 * s, ry: 22 * s, rot: 0.04, col: 'rgba(251, 191, 36, 0.30)', spd: 1.05 }
  ];
  for (let i = 0; i < ringConfigs.length; i++) {
    const rc = ringConfigs[i];
    ctx.save();
    ctx.rotate(rc.rot);
    ctx.strokeStyle = rc.col;
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.ellipse(0, 0, rc.rx, rc.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Orbiting telemetry node
    const a = t * rc.spd + i * 2.1;
    ctx.fillStyle = i === 2 ? '#fde047' : '#e0f2fe';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * rc.rx, Math.sin(a) * rc.ry, 3.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function renderLabDiorama(ctx, L, t, seeds) {
  const { w, h, horizonY, scale: s } = L;

  // Sleek orbital observatory midnight sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 22);
  skyGrad.addColorStop(0, '#050a14');
  skyGrad.addColorStop(0.58, '#0c1829');
  skyGrad.addColorStop(1, '#162842');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY + 22);

  // Crisp multi-depth starfield with subtle twinkle
  for (let i = 0; i < 42; i++) {
    const sx = ((i * 173.7 + 19) % 100) * 0.01 * w;
    const sy = ((i * 61.3 + 7) % 100) * 0.0095 * (horizonY + 12);
    const twk = 0.45 + 0.55 * Math.sin(t * 2.2 + i * 1.7);
    const sz = i % 5 === 0 ? 2.4 : 1.4;
    ctx.fillStyle = i % 7 === 0
      ? `rgba(125, 211, 252, ${twk.toFixed(3)})`
      : `rgba(241, 245, 249, ${(twk * 0.85).toFixed(3)})`;
    ctx.fillRect(sx, sy, sz, sz);
  }

  // Gently rotating translucent cyan/white geometric astrolabe & Pokéball rings in orbital sky
  drawLabAstrolabeRings(ctx, w * 0.5, horizonY * 0.58, L.isCompact ? s * 0.72 : s * 1.05, t);

  // Sleek blueprint midnight-slate observatory deck
  const deckGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  deckGrad.addColorStop(0, '#102036');
  deckGrad.addColorStop(0.42, '#162a45');
  deckGrad.addColorStop(1, '#0b1526');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Delicate cyan/white blueprint perspective coordinate grid
  ctx.save();
  const vpX = w * 0.5;
  for (let i = -9; i <= 9; i++) {
    const bx = vpX + i * (w * 0.12);
    const tx = lerp(vpX, bx, 0.30);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(248, 250, 252, 0.11)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(tx, horizonY);
    ctx.lineTo(bx, h);
    ctx.stroke();
  }
  for (let r = 0; r < 9; r++) {
    const ry = lerp(horizonY, h, Math.pow(r / 8, 1.48));
    ctx.strokeStyle = r % 2 === 0 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(248, 250, 252, 0.10)';
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(w, ry);
    ctx.stroke();
  }
  // Precision orbital range ring around court
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.56, w * 0.40, h * 0.41, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Solar panel arrays along horizon
  drawLabSolarArray(ctx, w * 0.18, horizonY + 18 * s, 88 * s, 26 * s, 1);
  drawLabSolarArray(ctx, w * 0.82, horizonY + 18 * s, 88 * s, 26 * s, -1);

  // Soft ambient cyan court underglow & shadow
  drawCourtGroundShadow(ctx, L, 'rgba(4, 10, 22, 0.54)', 'rgba(56, 189, 248, 0.18)');

  // Left Wing: 3D Rotating Satellite Radar Dish
  drawLabRadarTower(
    ctx,
    L.isCompact ? w * 0.14 : L.leftWingX,
    L.isCompact ? horizonY + 98 * s : h * 0.50,
    L.isCompact ? s * 0.62 : s * 0.94,
    t
  );

  // Right Wing: 3D Glowing Cyan Energy Pylon / Holo Observatory Dome
  drawLabHoloObservatory(
    ctx,
    L.isCompact ? w * 0.86 : L.rightWingX,
    L.isCompact ? horizonY + 98 * s : h * 0.52,
    L.isCompact ? s * 0.62 : s * 0.94,
    t
  );

  // Drifting holographic cyan & gold data motes
  ctx.save();
  for (let i = 0; i < seeds.length; i++) {
    const p = seeds[i];
    const px = ((p.x + t * p.speedX * 0.4 + 1) % 1) * w;
    const py = ((p.y - t * p.speedY * 0.7 + 1) % 1) * h;
    const alpha = 0.24 + 0.40 * (0.5 + 0.5 * Math.sin(t * 2.5 + p.phase));
    ctx.fillStyle = p.hueSlot === 2
      ? `rgba(251, 191, 36, ${(alpha * 0.75).toFixed(3)})`
      : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
    ctx.fillRect(px, py, p.size * 0.9, p.size * 0.9);
  }
  ctx.restore();
  drawUE5AtmosphereOverlay(ctx, L, t, 'lab');
}

// ---------------------------------------------------------------------------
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
    vfxCanvas: null,
    envCtx: null,
    vfxCtx: null,
    theme: normalizeTheme(opts.theme),
    enabled: opts.enabled !== false,
    destroyed: false,
    rafId: 0,
    lastFrameMs: 0,
    envTime: 0,
    lastEnvPaint: 0,
    vfxClockMs: 0,
    lastVfxWallMs: 0,
    w: 0,
    h: 0,
    dpr: 1,
    matRect: null,
    matMeasureTick: 0,
    seeds: createAmbientSeeds(42),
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
    state.envDirty = true;
    state.matMeasureTick = 0;
    setupObservers();
    resize();
    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);
    drawEnvironment();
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

  function drawEnvironment() {
    if (!state.envCtx || !state.envCanvas || state.w < 2 || state.h < 2) return;
    const ctx = state.envCtx;
    const venue = resolveVenue(state.theme);
    if (state.theme === 'swiss' || venue.stadium) {
      if (!state.envDirty) return;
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
        }).catch(() => { /* Keep the local fallback on devices without WebGL. */ });
      }
      if (state.stadium) {
        measureMat();
        try {
          if (state.stadium.draw(ctx, state.w, state.h, state.matRect, venue.stadium)) {
            state.envCanvas.dataset.rendered = venue.id;
            state.envDirty = false;
            return;
          }
        } catch {
          state.stadium.dispose();
          state.stadium = null;
        }
      }
    }
    delete state.envCanvas.dataset.rendered;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    if (venue.stadium) {
      ctx.clearRect(0,0,state.w,state.h);
      state.envDirty = false;
      return;
    }
    const layout = computeStageLayout(state.w, state.h, state.matRect);
    if (state.theme === 'rock') {
      renderRockDiorama(ctx, layout, state.envTime, state.seeds);
    } else if (state.theme === 'lab') {
      renderLabDiorama(ctx, layout, state.envTime, state.seeds);
    } else if (state.theme === 'park') {
      renderParkDiorama(ctx, layout, state.envTime, state.seeds);
    } else {
      renderSwissDiorama(ctx, layout, state.envTime, state.seeds);
    }
    state.envDirty = false;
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

  function frame(ts) {
    state.rafId = 0;
    if (state.destroyed || !state.enabled) return;
    if (!state.shellEl || !state.shellEl.isConnected) {
      // Shell disconnected from DOM — stop loop cleanly so no leaks occur
      return;
    }

    const tMs = typeof ts === 'number' ? ts : nowMs();
    const dt = state.lastFrameMs ? clamp((tMs - state.lastFrameMs) / 1000, 0, 0.05) : 0.016;
    state.lastFrameMs = tMs;

    state.matMeasureTick++;
    if (state.matMeasureTick % 30 === 0) {
      resize();
      measureMat();
    }

    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);

    // The stadium flags move slowly. Keep attack effects independent of the
    // background refresh and avoid clearing a full-screen idle overlay.
    if (!state.reduced) state.envTime += dt;
    if (state.envDirty || (!state.reduced && tMs - state.lastEnvPaint >= 1000 / 24)) {
      state.lastEnvPaint = tMs;
      drawEnvironment();
    }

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

  function setTheme(theme) {
    const next = normalizeTheme(theme);
    if (next !== state.theme) {
      state.theme = next;
      state.envDirty = true;
      if (state.reduced) renderOnce();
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
      state.lastFrameMs = 0;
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
        state.lastFrameMs = 0;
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

export function syncArena3D(shellEl, { enabled = true, theme = 'swiss', fxEvents = [] } = {}) {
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
    activeSyncCtrl = createArenaController(shellEl, { theme, enabled: true });
  } else {
    activeSyncCtrl.setTheme(theme);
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
