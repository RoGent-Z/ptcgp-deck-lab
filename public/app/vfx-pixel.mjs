// Pocket Lab Pure Procedural Pixel-Art Dynamic Battle VFX Engine
// ZERO bitmap/PNG texture overlays, ZERO drawImage, ZERO blurred radial gradients.
// Every visual element snaps to crisp integer pixel grids with Bayer 4x4 dithering.

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
];

export const PIXEL_VFX_ARCHETYPES = [
  'beam', 'hyperbeam', 'slash', 'cross_slash', 'claw', 'bite', 'fang',
  'pierce', 'horn', 'drill', 'lance', 'punch', 'uppercut', 'kick', 'slam',
  'quake', 'rockfall', 'meteor', 'orb', 'energy_ball', 'volley', 'barrage',
  'shuriken', 'blade_storm', 'petal_storm', 'leaf_blade', 'whip', 'vine_slam',
  'water_jet', 'surf_wave', 'whirlpool', 'bubble', 'splash', 'frost_shard',
  'blizzard', 'bolt', 'thunder_sky', 'chain_arc', 'emp', 'psy_spiral',
  'psy_beam', 'psy_crush', 'moon_beam', 'sun_flare', 'star_rain', 'judgment',
  'shadow_claw', 'shadow_ball', 'shadow_tendril', 'ghost_curse', 'nightmare',
  'dragon_breath', 'dragon_claw', 'draco_meteor', 'roar_time', 'spacial_rend',
  'metal_claw', 'steel_beam', 'gear_grind', 'cannon', 'bomb', 'explosion',
  'fire_spin', 'flame_wave', 'flare_blitz', 'wing_gust', 'tornado', 'sky_dive',
  'feather_dart', 'sonic_wave', 'sing_notes', 'spore_drift', 'poison_fang',
  'sludge_wave', 'web_net', 'drain', 'heal_pulse', 'aura_burst', 'coin_toss',
  'dice_roll', 'copy_prism', 'shield_bash', 'retreat_dash', 'tail_whip',
  'stomp', 'tackle', 'peck', 'scratch', 'lick', 'rollout', 'powder',
  'prism_nova', 'time_warp'
];

const GROUND_ORIGIN_ARCHETYPES = new Set([
  'quake', 'surf_wave', 'stomp', 'sludge_wave', 'vine_slam', 'rollout', 'rockfall'
]);

const SKY_ORIGIN_ARCHETYPES = new Set([
  'sky_dive', 'thunder_sky', 'meteor', 'draco_meteor', 'star_rain', 'judgment',
  'moon_beam', 'feather_dart', 'sun_flare'
]);

// [primary, secondary, accent, dark]
const TYPE_PALETTES = {
  grass:     ['#22c55e', '#86efac', '#fef08a', '#14532d'],
  fire:      ['#f97316', '#fbbf24', '#fef9c3', '#7f1d1d'],
  water:     ['#0ea5e9', '#7dd3fc', '#f0f9ff', '#0c4a6e'],
  lightning: ['#eab308', '#fde047', '#fefce8', '#312e81'],
  psychic:   ['#a855f7', '#e879f9', '#fae8ff', '#3b0764'],
  fairy:     ['#f472b6', '#fbcfe8', '#fef9c3', '#831843'],
  fighting:  ['#ea580c', '#fdba74', '#fef3c7', '#431407'],
  darkness:  ['#7c3aed', '#c084fc', '#f3e8ff', '#1e1b4b'],
  metal:     ['#94a3b8', '#e2e8f0', '#fbbf24', '#1e293b'],
  dragon:    ['#0284c7', '#f59e0b', '#fef08a', '#172554'],
  colorless: ['#cbd5e1', '#f8fafc', '#fde047', '#1e293b']
};

// ---------------------------------------------------------------------------
// Math, Deterministic Hashing & PRNG
// ---------------------------------------------------------------------------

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

function easeInCubic(t) {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function easeOutBack(t) {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quadPt(x0, y0, cx, cy, x1, y1, t) {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * cx + t * t * x1,
    y: u * u * y0 + 2 * u * t * cy + t * t * y1
  };
}

function normType(t) {
  const k = String(t || 'colorless').toLowerCase().trim();
  if (k === 'electric') return 'lightning';
  if (k === 'dark' || k === 'ghost') return 'darkness';
  if (k === 'steel') return 'metal';
  if (k === 'rock' || k === 'ground' || k === 'fight') return 'fighting';
  if (k === 'bug' || k === 'plant') return 'grass';
  if (k === 'ice') return 'water';
  return TYPE_PALETTES[k] ? k : 'colorless';
}

function pickPalette(spec, element) {
  if (spec && Array.isArray(spec.palette) && spec.palette.length >= 4) {
    return spec.palette;
  }
  return TYPE_PALETTES[normType(element)] || TYPE_PALETTES.colorless;
}

function bayerPass(gx, gy, density) {
  if (density >= 0.999) return true;
  if (density <= 0.001) return false;
  const x = ((gx | 0) % 4 + 4) % 4;
  const y = ((gy | 0) % 4 + 4) % 4;
  return density > (BAYER4[y][x] + 0.5) / 16;
}

// ---------------------------------------------------------------------------
// Move VFX Catalog Loader & Deterministic Fallback Resolver
// ---------------------------------------------------------------------------

let cachedVfxMap = null;
let loadPromise = null;
let cachedVfxUrl = '';

export function isMoveVfxLoaded() {
  return Boolean(cachedVfxMap);
}

export function getMoveVfxMapSync() {
  return cachedVfxMap;
}

export function loadMoveVfxMap(url = 'data/move-vfx.json') {
  if (cachedVfxMap && cachedVfxUrl === url) return Promise.resolve(cachedVfxMap);
  if (loadPromise && cachedVfxUrl === url) return loadPromise;
  if (typeof fetch !== 'function') return Promise.resolve({});
  cachedVfxUrl = url;
  loadPromise = fetch(url, { cache: 'default' })
    .then((res) => (res && res.ok ? res.json() : null))
    .then((json) => {
      const moves = json && typeof json === 'object'
        ? (json.moves && typeof json.moves === 'object' ? json.moves : json)
        : {};
      cachedVfxMap = moves;
      return cachedVfxMap;
    })
    .catch(() => {
      cachedVfxMap = cachedVfxMap || {};
      return cachedVfxMap;
    });
  return loadPromise;
}

function inferFallbackSpec(moveName, energyType, damage, isKo) {
  const n = String(moveName || '').trim();
  const type = normType(energyType);
  const seed = hashStr(`${n}|${type}`);
  const rng = mulberry32(seed);
  const basePal = TYPE_PALETTES[type] || TYPE_PALETTES.colorless;

  let archetype = null;
  const rules = [
    [/時光|咆哮.*時/, 'roar_time'],
    [/亞空|裂斬|空間/, 'spacial_rend'],
    [/流星群/, 'draco_meteor'],
    [/流星|隕石|彗星/, 'meteor'],
    [/破壞光線|終極光/, 'hyperbeam'],
    [/手裏劍|手里劍/, 'shuriken'],
    [/制裁|審判/, 'judgment'],
    [/精神強念|念力/, 'psy_crush'],
    [/精神.*光|幻象光/, 'psy_beam'],
    [/月光|月亮|新月/, 'moon_beam'],
    [/日光|陽光|烈日/, 'sun_flare'],
    [/暴風雪|冰嵐/, 'blizzard'],
    [/冷凍|冰|霜|雪/, 'frost_shard'],
    [/十萬伏特|雷擊|閃電|伏特/, 'bolt'],
    [/打雷|雷暴|落雷/, 'thunder_sky'],
    [/衝浪|巨浪|海嘯/, 'surf_wave'],
    [/漩渦|水龍捲/, 'whirlpool'],
    [/泡沫|泡泡/, 'bubble'],
    [/水槍|水砲|水柱|加農水/, 'water_jet'],
    [/飛濺|水濺/, 'splash'],
    [/飛葉|葉刃|草刃/, 'leaf_blade'],
    [/花瓣|落花|花嵐/, 'petal_storm'],
    [/藤鞭|鞭/, 'whip'],
    [/孢子|麻痺粉|毒粉|催眠粉/, 'spore_drift'],
    [/粉|霧|塵/, 'powder'],
    [/毒牙|劇毒牙/, 'poison_fang'],
    [/污泥|劇毒|毒液|酸/, 'sludge_wave'],
    [/暗影球|黑球/, 'shadow_ball'],
    [/暗影爪|影爪/, 'shadow_claw'],
    [/惡夢|夢魘/, 'nightmare'],
    [/詛咒|鬼火|怨/, 'ghost_curse'],
    [/十字|雙斬|連斬/, 'cross_slash'],
    [/斬|切|削|刃|劍/, 'slash'],
    [/爪|抓/, 'claw'],
    [/啃|咬|噛/, 'bite'],
    [/牙/, 'fang'],
    [/鋼爪|金屬爪/, 'metal_claw'],
    [/齒輪|輪/, 'gear_grind'],
    [/鋼鐵.*光|加農.*光|加農/, 'steel_beam'],
    [/火焰旋渦|烈焰旋/, 'fire_spin'],
    [/閃焰衝鋒|烈焰衝/, 'flare_blitz'],
    [/火焰|烈焰|熱風|燃/, 'flame_wave'],
    [/爆發|爆炸|自爆/, 'explosion'],
    [/炸彈|爆彈/, 'bomb'],
    [/砲|炮/, 'cannon'],
    [/龍息|龍之吐/, 'dragon_breath'],
    [/龍爪|龍之爪/, 'dragon_claw'],
    [/鑽/, 'drill'],
    [/槍|矛/, 'lance'],
    [/角|撞角/, 'horn'],
    [/貫穿|針|刺/, 'pierce'],
    [/上鉤拳|升龍/, 'uppercut'],
    [/拳|掌|擊拳/, 'punch'],
    [/踢|腳/, 'kick'],
    [/地震|地裂|震/, 'quake'],
    [/落石|岩崩|岩石/, 'rockfall'],
    [/踩踏|重踏|踐踏/, 'stomp'],
    [/滾動|滾/, 'rollout'],
    [/重壓|泰山|拍打|撞擊|砸/, 'slam'],
    [/羽毛|飛羽|羽箭/, 'feather_dart'],
    [/龍捲|旋風/, 'tornado'],
    [/神鳥|俯衝|飛翔|燕返/, 'sky_dive'],
    [/翅膀|翼|起風|吹/, 'wing_gust'],
    [/歌|唱|搖籃|音符|樂/, 'sing_notes'],
    [/音波|吼|嚎|叫|聲/, 'sonic_wave'],
    [/蜘蛛網|網|絲|糸/, 'web_net'],
    [/吸取|吸收|汲/, 'drain'],
    [/治療|回復|治癒/, 'heal_pulse'],
    [/硬幣|擲幣|拋幣/, 'coin_toss'],
    [/骰子|骰/, 'dice_roll'],
    [/盾|防禦|守護/, 'shield_bash'],
    [/啄|嘴/, 'peck'],
    [/舔|舐/, 'lick'],
    [/尾巴|搖尾/, 'tail_whip'],
    [/星|群星|閃星/, 'star_rain'],
    [/光線|光束/, 'beam'],
    [/球|彈/, 'energy_ball']
  ];
  for (const [rx, arch] of rules) {
    if (rx.test(n)) { archetype = arch; break; }
  }
  if (!archetype) {
    const byType = {
      fire: ['flame_wave', 'fire_spin', 'flare_blitz', 'volley'],
      water: ['water_jet', 'surf_wave', 'bubble', 'shuriken'],
      lightning: ['bolt', 'chain_arc', 'thunder_sky', 'emp'],
      grass: ['leaf_blade', 'petal_storm', 'whip', 'vine_slam'],
      psychic: ['psy_spiral', 'psy_beam', 'psy_crush', 'star_rain'],
      fairy: ['moon_beam', 'prism_nova', 'petal_storm', 'sing_notes'],
      fighting: ['punch', 'uppercut', 'kick', 'quake', 'rockfall'],
      darkness: ['shadow_claw', 'shadow_ball', 'shadow_tendril', 'ghost_curse'],
      metal: ['metal_claw', 'steel_beam', 'gear_grind', 'cannon'],
      dragon: ['dragon_breath', 'dragon_claw', 'draco_meteor', 'beam'],
      colorless: ['tackle', 'slash', 'sonic_wave', 'slam', 'aura_burst']
    };
    const pool = byType[type] || byType.colorless;
    archetype = pool[seed % pool.length];
  }

  const trajectories = ['arc', 'straight', 'overhead', 'ground', 'spiral', 'dash', 'sweep', 'radial', 'zigzag', 'split'];
  const impacts = ['burst', 'cross', 'shatter', 'ring', 'crater', 'splash', 'zap', 'flare', 'slice', 'ripple'];
  const trails = ['dots', 'flame', 'water', 'spark', 'petal', 'shadow', 'prism', 'speed', 'smoke', 'ice', 'poison', 'feathers', 'rune', 'ring'];
  const moods = ['none', 'flash', 'crimson', 'cobalt', 'gold', 'void', 'frost', 'emerald', 'storm'];

  return {
    name: n,
    type,
    archetype,
    palette: basePal,
    pixelSize: 2 + (seed % 3),
    count: clamp(10 + Math.floor(rng() * 20) + Math.floor(Math.min(180, Number(damage) || 0) / 15), 8, 44),
    trajectory: trajectories[(seed >>> 4) % trajectories.length],
    impact: impacts[(seed >>> 8) % impacts.length],
    trail: trails[(seed >>> 12) % trails.length],
    mood: isKo ? 'flash' : moods[(seed >>> 16) % moods.length],
    durationMul: 0.92 + (seed % 5) * 0.06,
    hitstop: isKo ? 2 : (damage >= 100 ? 1.5 : 1),
    shake: isKo ? 2 : (damage >= 90 ? 1.5 : 1),
    enemyReact: isKo ? 'heavy_crush' : 'standard',
    motif: `${type}-${archetype}`,
    seed
  };
}

export function resolveMoveVfxSpec(moveName, energyType = 'colorless', damage = 0, isKo = false) {
  const raw = String(moveName || '').trim();
  if (cachedVfxMap) {
    const exact = cachedVfxMap[raw] || (moveName ? cachedVfxMap[moveName] : null);
    if (exact && exact.archetype) return exact;
  }
  return inferFallbackSpec(raw, energyType, damage, isKo);
}

// ---------------------------------------------------------------------------
// Crisp Integer-Grid Pixel Art Primitives (ZERO drawImage / ZERO Blur)
// ---------------------------------------------------------------------------

function snap(v, g) {
  return Math.round(v / g) * g;
}

function pxRect(ctx, x, y, w, h, g, color, alpha = 1) {
  if (alpha <= 0.02 || w <= 0 || h <= 0) return;
  const sx = snap(x, g);
  const sy = snap(y, g);
  const sw = Math.max(g, Math.round(w / g) * g);
  const sh = Math.max(g, Math.round(h / g) * g);
  ctx.fillStyle = color;
  if (alpha < 0.99) {
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * clamp(alpha, 0, 1);
    ctx.fillRect(sx, sy, sw, sh);
    ctx.globalAlpha = prev;
  } else {
    ctx.fillRect(sx, sy, sw, sh);
  }
}

function pxDot(ctx, x, y, g, color, alpha = 1) {
  if (alpha <= 0.02) return;
  const gx = Math.round(x / g);
  const gy = Math.round(y / g);
  if (alpha < 0.94 && !bayerPass(gx, gy, alpha)) return;
  ctx.fillStyle = color;
  ctx.fillRect(gx * g, gy * g, g, g);
}

function pxFillDither(ctx, x, y, w, h, g, color, density = 0.5) {
  if (density <= 0.02 || w <= 0 || h <= 0) return;
  if (density >= 0.92) {
    pxRect(ctx, x, y, w, h, g, color, 1);
    return;
  }
  const gx0 = Math.round(x / g);
  const gy0 = Math.round(y / g);
  const gx1 = gx0 + Math.max(1, Math.round(w / g));
  const gy1 = gy0 + Math.max(1, Math.round(h / g));
  ctx.fillStyle = color;
  for (let gy = gy0; gy < gy1; gy++) {
    let runStart = -1;
    for (let gx = gx0; gx < gx1; gx++) {
      if (bayerPass(gx, gy, density)) {
        if (runStart < 0) runStart = gx;
      } else if (runStart >= 0) {
        ctx.fillRect(runStart * g, gy * g, (gx - runStart) * g, g);
        runStart = -1;
      }
    }
    if (runStart >= 0) {
      ctx.fillRect(runStart * g, gy * g, (gx1 - runStart) * g, g);
    }
  }
}

function pxLine(ctx, x0, y0, x1, y1, g, color, thick = 1, alpha = 1) {
  if (alpha <= 0.02) return;
  let ix0 = Math.round(x0 / g);
  let iy0 = Math.round(y0 / g);
  const ix1 = Math.round(x1 / g);
  const iy1 = Math.round(y1 / g);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  const off = Math.floor((thick - 1) / 2);
  const sz = Math.max(1, Math.round(thick)) * g;
  ctx.fillStyle = color;
  const useDither = alpha < 0.94;
  let steps = 0;
  const maxSteps = Math.min(480, dx + dy + 2);
  while (steps++ < maxSteps) {
    if (!useDither || bayerPass(ix0, iy0, alpha)) {
      ctx.fillRect((ix0 - off) * g, (iy0 - off) * g, sz, sz);
    }
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; ix0 += sx; }
    if (e2 < dx) { err += dx; iy0 += sy; }
  }
}

function pxDashLine(ctx, x0, y0, x1, y1, g, color, dash = 2, gap = 2, phase = 0, alpha = 1) {
  if (alpha <= 0.02) return;
  let ix0 = Math.round(x0 / g);
  let iy0 = Math.round(y0 / g);
  const ix1 = Math.round(x1 / g);
  const iy1 = Math.round(y1 / g);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  const period = Math.max(1, dash + gap);
  ctx.fillStyle = color;
  let step = 0;
  const maxSteps = Math.min(420, dx + dy + 2);
  while (step < maxSteps) {
    const mod = ((step + Math.floor(phase)) % period + period) % period;
    if (mod < dash && (alpha >= 0.94 || bayerPass(ix0, iy0, alpha))) {
      ctx.fillRect(ix0 * g, iy0 * g, g, g);
    }
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = err * 2;
    if (e2 > -dy) { err -= dy; ix0 += sx; }
    if (e2 < dx) { err += dx; iy0 += sy; }
    step++;
  }
}

function pxDisc(ctx, cx, cy, r, g, color, alpha = 1, radialDither = false) {
  if (alpha <= 0.02 || r <= 0) return;
  const rg = Math.max(1, Math.round(r / g));
  const icx = Math.round(cx / g);
  const icy = Math.round(cy / g);
  const r2 = rg * rg;
  ctx.fillStyle = color;
  for (let dy = -rg; dy <= rg; dy++) {
    const maxDx = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)));
    if ((!radialDither && alpha >= 0.85) || alpha >= 0.95) {
      ctx.fillRect((icx - maxDx) * g, (icy + dy) * g, (maxDx * 2 + 1) * g, g);
    } else {
      let runStart = -99999;
      for (let dx = -maxDx; dx <= maxDx; dx++) {
        const dNorm = Math.sqrt(dx * dx + dy * dy) / rg;
        const dens = radialDither ? alpha * (1 - dNorm * dNorm * 0.72) : alpha;
        if (bayerPass(icx + dx, icy + dy, dens)) {
          if (runStart < -9999) runStart = dx;
        } else if (runStart > -9999) {
          ctx.fillRect((icx + runStart) * g, (icy + dy) * g, (dx - runStart) * g, g);
          runStart = -99999;
        }
      }
      if (runStart > -9999) {
        ctx.fillRect((icx + runStart) * g, (icy + dy) * g, (maxDx + 1 - runStart) * g, g);
      }
    }
  }
}

function pxEllipseDisc(ctx, cx, cy, rx, ry, g, color, alpha = 1, radialDither = true) {
  if (alpha <= 0.02 || rx <= 0 || ry <= 0) return;
  const rxg = Math.max(1, Math.round(rx / g));
  const ryg = Math.max(1, Math.round(ry / g));
  const icx = Math.round(cx / g);
  const icy = Math.round(cy / g);
  ctx.fillStyle = color;
  for (let dy = -ryg; dy <= ryg; dy++) {
    const ny = dy / ryg;
    const span = Math.sqrt(Math.max(0, 1 - ny * ny));
    const maxDx = Math.floor(span * rxg);
    if (!radialDither && alpha >= 0.85) {
      ctx.fillRect((icx - maxDx) * g, (icy + dy) * g, (maxDx * 2 + 1) * g, g);
    } else {
      let runStart = -99999;
      for (let dx = -maxDx; dx <= maxDx; dx++) {
        const nx = dx / rxg;
        const d = Math.sqrt(nx * nx + ny * ny);
        const dens = radialDither ? alpha * clamp(1.12 - d, 0, 1) : alpha;
        if (bayerPass(icx + dx, icy + dy, dens)) {
          if (runStart < -9999) runStart = dx;
        } else if (runStart > -9999) {
          ctx.fillRect((icx + runStart) * g, (icy + dy) * g, (dx - runStart) * g, g);
          runStart = -99999;
        }
      }
      if (runStart > -9999) {
        ctx.fillRect((icx + runStart) * g, (icy + dy) * g, (maxDx + 1 - runStart) * g, g);
      }
    }
  }
}

function pxRing(ctx, cx, cy, r, g, color, thick = 1, alpha = 1, dashEvery = 0, phase = 0) {
  if (alpha <= 0.02 || r < g * 0.5) return;
  pxEllipseRing(ctx, cx, cy, r, r, g, color, thick, alpha, dashEvery, phase);
}

function pxEllipseRing(ctx, cx, cy, rx, ry, g, color, thick = 1, alpha = 1, dashEvery = 0, phase = 0) {
  if (alpha <= 0.02 || rx < g * 0.5 || ry < g * 0.5) return;
  const icx = Math.round(cx / g);
  const icy = Math.round(cy / g);
  const rxg = Math.max(1, rx / g);
  const ryg = Math.max(1, ry / g);
  const steps = clamp(Math.round(Math.max(rxg, ryg) * 6.5), 16, 180);
  const sz = Math.max(1, Math.round(thick)) * g;
  const off = Math.floor((thick - 1) / 2);
  ctx.fillStyle = color;
  let lastKey = -1;
  for (let i = 0; i < steps; i++) {
    if (dashEvery > 0 && ((i + Math.floor(phase)) % dashEvery) >= Math.ceil(dashEvery * 0.55)) continue;
    const a = (i / steps) * Math.PI * 2;
    const gx = Math.round(icx + Math.cos(a) * rxg);
    const gy = Math.round(icy + Math.sin(a) * ryg);
    const key = ((gx + 2048) << 12) | (gy + 2048);
    if (key === lastKey) continue;
    lastKey = key;
    if (alpha >= 0.94 || bayerPass(gx, gy, alpha)) {
      ctx.fillRect((gx - off) * g, (gy - off) * g, sz, sz);
    }
  }
}

function pxDiamond(ctx, cx, cy, rx, ry, g, color, alpha = 1, hollow = false, thick = 1) {
  if (alpha <= 0.02 || rx <= 0 || ry <= 0) return;
  if (hollow) {
    pxLine(ctx, cx, cy - ry, cx + rx, cy, g, color, thick, alpha);
    pxLine(ctx, cx + rx, cy, cx, cy + ry, g, color, thick, alpha);
    pxLine(ctx, cx, cy + ry, cx - rx, cy, g, color, thick, alpha);
    pxLine(ctx, cx - rx, cy, cx, cy - ry, g, color, thick, alpha);
    return;
  }
  const ryg = Math.max(1, Math.round(ry / g));
  const icx = Math.round(cx / g);
  const icy = Math.round(cy / g);
  ctx.fillStyle = color;
  for (let dy = -ryg; dy <= ryg; dy++) {
    const span = 1 - Math.abs(dy) / (ryg + 0.01);
    const halfW = Math.max(0, Math.round((rx / g) * span));
    if (alpha >= 0.94) {
      ctx.fillRect((icx - halfW) * g, (icy + dy) * g, (halfW * 2 + 1) * g, g);
    } else {
      for (let dx = -halfW; dx <= halfW; dx++) {
        if (bayerPass(icx + dx, icy + dy, alpha)) {
          ctx.fillRect((icx + dx) * g, (icy + dy) * g, g, g);
        }
      }
    }
  }
}

function pxCross(ctx, cx, cy, armX, armY, thick, g, color, alpha = 1) {
  pxRect(ctx, cx - armX, cy - thick * 0.5, armX * 2, thick, g, color, alpha);
  pxRect(ctx, cx - thick * 0.5, cy - armY, thick, armY * 2, g, color, alpha);
}

function pxStar(ctx, cx, cy, outerR, innerR, g, color, rot = 0, alpha = 1) {
  if (alpha <= 0.02 || outerR <= 1) return;
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const r = (i & 1) === 0 ? outerR : innerR;
    const a = rot + (i * Math.PI) / 4;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  pxPoly(ctx, pts, g, color, alpha);
}

function pxPoly(ctx, pts, g, color, alpha = 1) {
  if (alpha <= 0.02 || !pts || pts.length < 3) return;
  let minY = Infinity;
  let maxY = -Infinity;
  const gpts = pts.map(([x, y]) => {
    const gx = x / g;
    const gy = y / g;
    if (gy < minY) minY = gy;
    if (gy > maxY) maxY = gy;
    return [gx, gy];
  });
  const y0 = Math.floor(minY);
  const y1 = Math.ceil(maxY);
  if (y1 - y0 > 180) return;
  ctx.fillStyle = color;
  const n = gpts.length;
  const nodes = [];
  for (let y = y0; y <= y1; y++) {
    nodes.length = 0;
    let j = n - 1;
    const sy = y + 0.5;
    for (let i = 0; i < n; i++) {
      const [xi, yi] = gpts[i];
      const [xj, yj] = gpts[j];
      if ((yi < sy && yj >= sy) || (yj < sy && yi >= sy)) {
        nodes.push(xi + ((sy - yi) / (yj - yi)) * (xj - xi));
      }
      j = i;
    }
    if (nodes.length < 2) continue;
    nodes.sort((a, b) => a - b);
    for (let k = 0; k < nodes.length - 1; k += 2) {
      const xStart = Math.round(nodes[k]);
      const xEnd = Math.round(nodes[k + 1]);
      if (xEnd < xStart) continue;
      if (alpha >= 0.86) {
        ctx.fillRect(xStart * g, y * g, (xEnd - xStart + 1) * g, g);
      } else {
        let runStart = -99999;
        for (let gx = xStart; gx <= xEnd; gx++) {
          if (bayerPass(gx, y, alpha)) {
            if (runStart < -9999) runStart = gx;
          } else if (runStart > -9999) {
            ctx.fillRect(runStart * g, y * g, (gx - runStart) * g, g);
            runStart = -99999;
          }
        }
        if (runStart > -9999) {
          ctx.fillRect(runStart * g, y * g, (xEnd + 1 - runStart) * g, g);
        }
      }
    }
  }
}

function pxBolt(ctx, x0, y0, x1, y1, g, cMain, cCore, cDark, rng, depth = 3, spread = 26, alpha = 1) {
  if (alpha <= 0.02) return;
  let pts = [{ x: x0, y: y0 }, { x: x1, y: y1 }];
  let disp = spread;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const off = (rng() - 0.5) * 2 * disp;
      next.push({ x: (a.x + b.x) * 0.5 + nx * off, y: (a.y + b.y) * 0.5 + ny * off });
      next.push(b);
    }
    pts = next;
    disp *= 0.56;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    pxLine(ctx, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, g, cDark, 3, alpha * 0.85);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    pxLine(ctx, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, g, cMain, 2, alpha);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    pxLine(ctx, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, g, cCore, 1, alpha);
  }
  return pts;
}

function pxSlash(ctx, x0, y0, x1, y1, arch, halfW, g, cDark, cMain, cCore, prog = 1, alpha = 1) {
  if (alpha <= 0.02 || prog <= 0.02) return;
  const mx = (x0 + x1) * 0.5;
  const my = (y0 + y1) * 0.5;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * arch;
  const cy = my + ny * arch;
  const segs = 12;
  const head = clamp(prog, 0, 1);
  const tail = clamp(head - 0.86, 0, 1);

  const buildRibbon = (scaleW) => {
    const top = [];
    const bot = [];
    for (let i = 0; i <= segs; i++) {
      const u = lerp(tail, head, i / segs);
      const p = quadPt(x0, y0, cx, cy, x1, y1, u);
      const taper = Math.sin(((u - tail) / Math.max(0.08, head - tail)) * Math.PI);
      const w = halfW * scaleW * taper;
      top.push([p.x + nx * w, p.y + ny * w]);
      bot.push([p.x - nx * w, p.y - ny * w]);
    }
    bot.reverse();
    return top.concat(bot);
  };

  pxPoly(ctx, buildRibbon(1.28), g, cDark, Math.min(1, alpha * 0.98));
  pxPoly(ctx, buildRibbon(0.92), g, cMain, alpha);
  pxPoly(ctx, buildRibbon(0.40), g, cCore, alpha);
}

// Grounded Bayer-dithered contrast pool so bright pixel VFX pop vividly on white court
function pxDitherPool(ctx, cx, cy, rx, ry, g, cDark, cMain, intensity = 0.55) {
  if (intensity <= 0.03) return;
  pxEllipseDisc(ctx, cx, cy, rx, ry, g, cDark, intensity * 0.34, true);
  pxEllipseDisc(ctx, cx, cy, rx * 0.62, ry * 0.62, g, cMain, intensity * 0.24, true);
}

// ---------------------------------------------------------------------------
// Handcrafted Mini Pixel-Art Bitmap Glyphs (ASCII sprites, zero PNGs)
// Legend: '.' = dark, '#' = primary, '+' = secondary, '*' = accent/white
// ---------------------------------------------------------------------------

const GLYPHS = {
  shuriken: [
    '   .#.   ',
    '  .##+.  ',
    '  .#*+.  ',
    '.##*###..',
    '.#+*#+#+.',
    '..###*##.',
    '  .+*#.  ',
    '  .+##.  ',
    '   .#.   '
  ],
  petal: [
    '  ...  ',
    ' .###. ',
    '.#+*#+.',
    '.#####.',
    ' .###. ',
    '  .#.  '
  ],
  leaf: [
    '    .... ',
    '  ..###+.',
    ' .##+**+.',
    '.###*##. ',
    '.#+##..  ',
    ' ...     '
  ],
  skull: [
    '  .....  ',
    ' .***** .',
    '.*#####*.',
    '.#.###.#.',
    '.*#####*.',
    ' .**#**. ',
    '  .#.#.  ',
    '  .....  '
  ],
  sword: [
    '      .. ',
    '     .*#.',
    '    .*# .',
    '   .*#.  ',
    ' ..+#.   ',
    '.++#.    ',
    ' .+.     ',
    '.#.      '
  ],
  fang: [
    '..     ',
    '.*..   ',
    '.**+.  ',
    ' .**#. ',
    '  .*#. ',
    '   .#. '
  ],
  coin: [
    '  .....  ',
    ' .+++++. ',
    '.+##*##+.',
    '.+#***#+.',
    '.+#*#*#+.',
    '.+#***#+.',
    '.+##*##+.',
    ' .+++++. ',
    '  .....  '
  ],
  note: [
    '   ....',
    '   .###',
    '   .#.#',
    '   .#  ',
    ' ..#.  ',
    '.+##.  ',
    '.###.  ',
    ' ..    '
  ],
  doubleNote: [
    '  .......',
    '  .#####.',
    '  .#...#.',
    '  .#   #.',
    '..#. ..#.',
    '.##. .##.',
    ' ..   .. '
  ],
  zzz: [
    '.....',
    '.***#',
    '  .# ',
    ' .#. ',
    '.#   ',
    '.***#',
    '.....'
  ],
  crown: [
    '.   .   .',
    '#. .*. .#',
    '##.#*#.##',
    '#++***++#',
    '#**###**#',
    '#########',
    '.........'
  ],
  snow: [
    '    *    ',
    ' . *#* . ',
    '  *+#+*  ',
    ' .+#*#+. ',
    '*#*+*+*#*',
    ' .+#*#+. ',
    '  *+#+*  ',
    ' . *#* . ',
    '    *    '
  ],
  flame: [
    '   .   ',
    '  .#.  ',
    ' .###. ',
    '.##+##.',
    '.#+++*.',
    '.#+**+.',
    ' .+*+. ',
    '  ...  '
  ],
  shieldHex: [
    '  .....  ',
    ' .#####. ',
    '.#+***+#.',
    '.#*#+#*#.',
    '.#*+++*#.',
    ' .#+*+#. ',
    '  .#*#.  ',
    '   .#.   '
  ],
  gear: [
    '  .#.#.  ',
    ' .#####. ',
    '##.###.##',
    '.#.+*+.#.',
    '.##*#*##.',
    '.#.+*+.#.',
    '##.###.##',
    ' .#####. ',
    '  .#.#.  '
  ],
  meteor: [
    '  .....  ',
    ' .####+. ',
    '.##*###+.',
    '.#..####.',
    '.##+.#.#.',
    '.#+####+.',
    ' .#####. ',
    '  .....  '
  ],
  feather: [
    '     ..  ',
    '   .**#..',
    '  .**+#+.',
    ' .**+.#. ',
    '.*+.+.   ',
    '.. .     '
  ],
  heart: [
    ' ..   .. ',
    '.##. .##.',
    '.#*###+#.',
    '.#######.',
    ' .#####. ',
    '  .###.  ',
    '   .#.   '
  ],
  star: [
    '    *    ',
    '   .#.   ',
    '   *+*   ',
    ' ..+*+.. ',
    '.*#####*.',
    '  .+#+.  ',
    '  .#*#.  ',
    ' .# . #. '
  ],
  moon: [
    '   ....  ',
    ' .***#.  ',
    '.**#..   ',
    '.*#.     ',
    '.*#.     ',
    '.**#..   ',
    ' .***#.  ',
    '   ....  '
  ],
  bubble: [
    '  ...  ',
    ' .*++. ',
    '.*+  +.',
    '.+   #.',
    '.#   #.',
    ' .###. ',
    '  ...  '
  ],
  drop: [
    '   .   ',
    '  .#.  ',
    ' .#+*. ',
    '.#++#*.',
    '.#####.',
    ' .###. ',
    '  ...  '
  ],
  fist: [
    ' ....... ',
    '.##*#*##.',
    '.#+###+#.',
    '.#######.',
    ' .##+##. ',
    ' .#+++*. ',
    '  .....  '
  ],
  eye: [
    '  .....  ',
    ' .***** .',
    '.*##+##*.',
    '.*#.*.#*.',
    '.*##+##*.',
    ' .***** .',
    '  .....  '
  ],
  target: [
    '  . * .  ',
    ' .## ##. ',
    '.#  *  #.',
    ' * *#* * ',
    '.#  *  #.',
    ' .## ##. ',
    '  . * .  '
  ],
  spark: [
    '  *  ',
    ' *+* ',
    '*+#+*',
    ' *+* ',
    '  *  '
  ],
  horn: [
    '     ..',
    '    .*.',
    '   .*#.',
    '  .*+#.',
    ' .*#+#.',
    '.*+#.#.',
    '.....  '
  ],
  pokeball: [
    '   .....   ',
    ' .#######. ',
    '.###*#####.',
    '.########+.',
    '....***....',
    '..++*.*++..',
    '.++++*++++.',
    '.+*******+.',
    ' .*******. ',
    '   .....   '
  ],
  boltRune: [
    '   ... ',
    '  .##. ',
    ' .**#. ',
    '.***##.',
    ' ..*#. ',
    ' .##.  ',
    ' .#.   ',
    ' ..    '
  ],
  poisonDrop: [
    '  ...  ',
    ' .###. ',
    '.#.*.#.',
    '.#####.',
    '.#.+.#.',
    ' .###. ',
    '  ...  '
  ]
};

const PIXEL_FONT = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '×': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  'x': ['00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  'K': ['11001', '11010', '11100', '11000', '11100', '11010', '11001'],
  'O': ['01110', '11011', '11011', '11011', '11011', '11011', '01110'],
  'Z': ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  'z': ['00000', '00000', '11110', '00010', '00100', '01000', '11110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000']
};

function drawGlyph(ctx, key, cx, cy, g, pal, rot = 0, alpha = 1, flipX = false, scaleMul = 1) {
  const rows = GLYPHS[key];
  if (!rows || alpha <= 0.02) return;
  const h = rows.length;
  const w = rows[0].length;
  const pg = Math.max(2, Math.round(g * scaleMul));
  const [cMain, cSec, cAcc, cDark] = pal;
  const map = { '#': cMain, '+': cSec, '*': cAcc, '.': cDark };
  const cos = rot ? Math.cos(rot) : 1;
  const sin = rot ? Math.sin(rot) : 0;
  const halfW = (w - 1) * 0.5;
  const halfH = (h - 1) * 0.5;

  for (let ry = 0; ry < h; ry++) {
    const row = rows[ry];
    for (let rx = 0; rx < w; rx++) {
      const ch = row[rx];
      const col = map[ch];
      if (!col) continue;
      let lx = rx - halfW;
      if (flipX) lx = -lx;
      const ly = ry - halfH;
      const wx = cx + (rot ? (lx * cos - ly * sin) : lx) * pg;
      const wy = cy + (rot ? (lx * sin + ly * cos) : ly) * pg;
      pxDot(ctx, wx, wy, pg, col, alpha);
    }
  }
}

function drawPixelDice(ctx, cx, cy, g, pal, face = 6, rot = 0, alpha = 1) {
  if (alpha <= 0.02) return;
  const [cMain, cSec, cAcc, cDark] = pal;
  const s = g * 5;
  ctx.save();
  const px = snap(cx, g);
  const py = snap(cy, g);
  ctx.translate(px, py);
  if (rot) ctx.rotate(Math.round(rot / (Math.PI / 8)) * (Math.PI / 8));
  pxRect(ctx, -s - g, -s - g, (s + g) * 2, (s + g) * 2, g, cDark, alpha);
  pxRect(ctx, -s, -s, s * 2, s * 2, g, cAcc, alpha);
  pxRect(ctx, -s, -s, s * 2, g, g, cSec, alpha);
  pxRect(ctx, -s, s - g, s * 2, g, g, cMain, alpha);
  const p = g * 2.4;
  const pips = {
    1: [[0, 0]],
    2: [[-p, -p], [p, p]],
    3: [[-p, -p], [0, 0], [p, p]],
    4: [[-p, -p], [p, -p], [-p, p], [p, p]],
    5: [[-p, -p], [p, -p], [0, 0], [-p, p], [p, p]],
    6: [[-p, -p], [p, -p], [-p, 0], [p, 0], [-p, p], [p, p]]
  };
  for (const [dx, dy] of (pips[clamp(face | 0, 1, 6)] || pips[6])) {
    pxRect(ctx, dx - g * 0.5, dy - g * 0.5, g * 1.4, g * 1.4, g, cDark, alpha);
  }
  ctx.restore();
}

function drawPixelClock(ctx, cx, cy, r, g, pal, angleMain, angleSub, alpha = 1) {
  if (alpha <= 0.02) return;
  const [cMain, cSec, cAcc, cDark] = pal;
  // Hollow luminous clock-dial rings so the 3D Pokémon stays completely legible inside!
  pxEllipseRing(ctx, cx, cy, r + g, r + g, g, cDark, 1, alpha * 0.85);
  pxRing(ctx, cx, cy, r, g, cMain, 2, alpha * 0.95);
  pxRing(ctx, cx, cy, r * 0.78, g, cSec, 1, alpha * 0.72, 3, angleMain * 2);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
    const isCard = i % 3 === 0;
    const tr = isCard ? r - g * 3 : r - g * 2;
    pxLine(ctx, cx + Math.cos(a) * tr, cy + Math.sin(a) * tr, cx + Math.cos(a) * (r - g * 0.5), cy + Math.sin(a) * (r - g * 0.5), g, isCard ? cAcc : cSec, isCard ? 2 : 1, alpha);
  }
  // Radiant clock hands with dark crisp edge
  pxLine(ctx, cx, cy, cx + Math.cos(angleMain) * (r * 0.72), cy + Math.sin(angleMain) * (r * 0.72), g, cDark, 3, alpha * 0.7);
  pxLine(ctx, cx, cy, cx + Math.cos(angleMain) * (r * 0.72), cy + Math.sin(angleMain) * (r * 0.72), g, cAcc, 2, alpha);
  pxLine(ctx, cx, cy, cx + Math.cos(angleSub) * (r * 0.48), cy + Math.sin(angleSub) * (r * 0.48), g, cSec, 2, alpha);
  pxDiamond(ctx, cx, cy, g * 1.8, g * 1.8, g, cAcc, alpha, false);
}

function drawPixelText(ctx, text, cx, cy, g, fillColor, outlineColor, topHighlight = null, alpha = 1) {
  const s = String(text || '');
  if (!s.length || alpha <= 0.02) return;
  const charW = 6 * g;
  const totalW = s.length * charW - g;
  const startX = snap(cx - totalW * 0.5, g);
  const startY = snap(cy - 3.5 * g, g);

  const stamp = (ox, oy, col, onlyTop = false) => {
    ctx.fillStyle = col;
    for (let i = 0; i < s.length; i++) {
      const mat = PIXEL_FONT[s[i]] || PIXEL_FONT[' '];
      const bx = startX + i * charW + ox;
      const maxR = onlyTop ? 1 : mat.length;
      for (let r = 0; r < maxR; r++) {
        const row = mat[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] === '1') {
            ctx.fillRect(bx + c * g, startY + r * g + oy, g, g);
          }
        }
      }
    }
  };

  ctx.save();
  ctx.globalAlpha = clamp(ctx.globalAlpha * alpha, 0, 1);
  if (outlineColor) {
    stamp(-g, 0, outlineColor);
    stamp(g, 0, outlineColor);
    stamp(0, -g, outlineColor);
    stamp(0, g, outlineColor);
    stamp(g, g, outlineColor);
    stamp(-g, g, outlineColor);
    stamp(g, -g, outlineColor);
    stamp(-g, -g, outlineColor);
    stamp(g * 2, g * 2, outlineColor);
  }
  stamp(0, 0, fillColor);
  if (topHighlight) stamp(0, 0, topHighlight, true);
  ctx.restore();
}

export function drawPixelStatusGlyph(ctx, status, x, y, tSec = 0, scale = 1) {
  const st = String(status || '').toLowerCase();
  const g = Math.max(2, Math.round(3 * scale));
  if (st.includes('poison')) {
    const bob = Math.sin(tSec * 6) * 4 * scale;
    drawGlyph(ctx, 'poisonDrop', x, y + bob, g, ['#9333ea', '#e879f9', '#f5d0fe', '#2e1065'], 0, 1);
    pxDot(ctx, x - g * 3, y - g * 3 - (tSec * 18) % 16, g, '#d8b4fe', 0.9);
  } else if (st.includes('burn')) {
    const flick = Math.sin(tSec * 18) > 0 ? 1 : -1;
    drawGlyph(ctx, 'flame', x, y - Math.abs(Math.sin(tSec * 8)) * 3, g, ['#ef4444', '#f97316', '#fef08a', '#7f1d1d'], 0, 1, flick < 0);
  } else if (st.includes('sleep') || st.includes('asleep')) {
    const drift = (tSec * 22) % 24;
    drawGlyph(ctx, 'zzz', x - g * 2, y - drift * 0.6, g * 0.85, ['#60a5fa', '#bae6fd', '#e0f2fe', '#1e3a8a'], 0, 1 - drift / 28);
    drawGlyph(ctx, 'zzz', x + g * 3, y - g * 4 - ((drift + 12) % 24) * 0.55, g * 0.7, ['#818cf8', '#c7d2fe', '#ffffff', '#1e1b4b'], 0, 0.9);
  } else if (st.includes('para')) {
    const jitter = Math.sin(tSec * 36) * 2 * scale;
    drawGlyph(ctx, 'boltRune', x + jitter, y, g, ['#eab308', '#fde047', '#ffffff', '#422006'], 0, 1);
  } else if (st.includes('confus')) {
    for (let i = 0; i < 3; i++) {
      const a = tSec * 4.2 + (i * Math.PI * 2) / 3;
      drawGlyph(ctx, 'spark', x + Math.cos(a) * 16 * scale, y + Math.sin(a) * 7 * scale, g * 0.8, ['#f59e0b', '#fef08a', '#ffffff', '#78350f'], 0, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Trail, Trajectory & Impact Combinators (Every spec field visibly matters!)
// ---------------------------------------------------------------------------

function evalTrajectory(traj, p0, p1, u, seed, laneIdx = 0, total = 1) {
  const spread = total > 1 ? (laneIdx / (total - 1) - 0.5) * 2 : 0;
  const side = ((seed + laneIdx) & 1) === 0 ? 1 : -1;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (p0.x + p1.x) * 0.5;
  const my = (p0.y + p1.y) * 0.5;

  switch (traj) {
    case 'straight':
    case 'dash':
      return {
        x: lerp(p0.x, p1.x, u) + nx * spread * 14 * Math.sin(u * Math.PI),
        y: lerp(p0.y, p1.y, u) + ny * spread * 14 * Math.sin(u * Math.PI)
      };
    case 'overhead': {
      const sx = p1.x + spread * 110 + side * 26;
      const sy = Math.min(p0.y, p1.y) - 210 - (laneIdx % 3) * 28;
      return { x: lerp(sx, p1.x, u), y: lerp(sy, p1.y, u * u) };
    }
    case 'ground': {
      const gy = Math.max(p0.y, p1.y) + 34;
      const gx = lerp(p0.x, p1.x, u);
      const lift = u > 0.72 ? easeOutCubic((u - 0.72) / 0.28) * (gy - p1.y) : 0;
      return { x: gx + nx * spread * 18, y: lerp(gy, p1.y, u * 0.4) - lift };
    }
    case 'spiral': {
      const base = { x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u) };
      const rad = (1 - u * 0.65) * 46 * (0.7 + (laneIdx % 2) * 0.4);
      const ang = u * Math.PI * 3.5 + spread * Math.PI;
      return { x: base.x + Math.cos(ang) * rad, y: base.y + Math.sin(ang) * rad * 0.62 };
    }
    case 'orbit': {
      const ang = (laneIdx / Math.max(1, total)) * Math.PI * 2 + u * Math.PI * 3;
      const rad = lerp(68, 8, easeInCubic(u));
      return { x: p1.x + Math.cos(ang) * rad, y: p1.y + Math.sin(ang) * rad * 0.56 };
    }
    case 'zigzag': {
      const zig = Math.sin(u * Math.PI * 5 + laneIdx) * 34 * Math.sin(u * Math.PI);
      return { x: lerp(p0.x, p1.x, u) + nx * zig, y: lerp(p0.y, p1.y, u) + ny * zig };
    }
    case 'sweep': {
      const ang = lerp(-1.1, 1.1, u) * side;
      return { x: p1.x + Math.sin(ang) * 92, y: p1.y - Math.cos(ang) * 42 + spread * 24 };
    }
    case 'rise': {
      return { x: p1.x + spread * 54, y: lerp(p1.y + 84, p1.y - 44, easeOutCubic(u)) };
    }
    case 'boomerang': {
      const cx = mx + nx * side * (95 + Math.abs(spread) * 40);
      const cy = my + ny * side * 95;
      return quadPt(p0.x, p0.y, cx, cy, p1.x, p1.y, u);
    }
    case 'split': {
      const cx = mx + nx * (spread * 135 || side * 62);
      const cy = my + ny * (spread * 70) - 38;
      return quadPt(p0.x, p0.y, cx, cy, p1.x, p1.y, u);
    }
    case 'surround': {
      const a = (laneIdx / Math.max(1, total)) * Math.PI * 2 + (seed % 7) * 0.4;
      const startR = 115;
      return { x: p1.x + Math.cos(a) * lerp(startR, 6, easeOutCubic(u)), y: p1.y + Math.sin(a) * lerp(startR * 0.65, 4, easeOutCubic(u)) };
    }
    case 'radial': {
      const a = (laneIdx / Math.max(1, total)) * Math.PI * 2 + (seed % 5) * 0.5;
      const r = u * 86;
      return { x: p1.x + Math.cos(a) * r, y: p1.y + Math.sin(a) * r * 0.78 };
    }
    case 'arc':
    default: {
      const cx = mx + nx * (spread * 58 + side * 18);
      const cy = Math.min(p0.y, p1.y) - 56 - Math.abs(spread) * 28;
      return quadPt(p0.x, p0.y, cx, cy, p1.x, p1.y, u);
    }
  }
}

function drawTrailDot(ctx, trail, x, y, g, pal, t, idx) {
  const [cMain, cSec, cAcc, cDark] = pal;
  switch (trail) {
    case 'none': return;
    case 'flame':
      pxRect(ctx, x - g * 0.5, y - g * 0.5, g * 2, g * 2, g, idx % 2 === 0 ? cMain : cAcc, 0.85);
      break;
    case 'water':
      pxDot(ctx, x, y, g, idx % 2 === 0 ? cSec : cAcc, 0.9);
      pxDot(ctx, x + g, y + g, g, cMain, 0.7);
      break;
    case 'spark':
      if (idx % 2 === 0) drawGlyph(ctx, 'spark', x, y, Math.max(2, g * 0.7), pal, 0, 0.9);
      else pxDot(ctx, x, y, g, cAcc, 1);
      break;
    case 'petal':
      drawGlyph(ctx, 'petal', x, y, Math.max(2, g * 0.65), pal, t * 4 + idx, 0.92);
      break;
    case 'shadow':
      pxRect(ctx, x - g * 0.5, y - g * 0.5, g * 2, g * 2, g, cDark, 0.78);
      pxDot(ctx, x, y, g, cMain, 0.88);
      break;
    case 'prism':
      pxRect(ctx, x, y, g, g, g, idx % 3 === 0 ? '#f472b6' : (idx % 3 === 1 ? '#38bdf8' : '#fde047'), 0.95);
      break;
    case 'speed':
      pxRect(ctx, x - g * 2, y, g * 4, g, g, cAcc, 0.85);
      break;
    case 'smoke':
      pxDisc(ctx, x, y, g * 1.4, g, idx % 2 === 0 ? cDark : cMain, 0.55, true);
      break;
    case 'ice':
      pxDiamond(ctx, x, y, g * 1.4, g * 1.4, g, cSec, 0.9, false);
      break;
    case 'poison':
      pxDisc(ctx, x, y, g * 1.2, g, idx % 2 === 0 ? cMain : cSec, 0.82, false);
      break;
    case 'feathers':
      drawGlyph(ctx, 'feather', x, y, Math.max(2, g * 0.6), pal, t * 2 + idx, 0.88);
      break;
    case 'rune':
      pxDiamond(ctx, x, y, g * 1.5, g * 1.5, g, cAcc, 0.85, true, 1);
      break;
    case 'ring':
      pxRing(ctx, x, y, g * 2, g, cSec, 1, 0.75);
      break;
    case 'note':
      drawGlyph(ctx, 'note', x, y, Math.max(2, g * 0.6), pal, 0, 0.88);
      break;
    case 'dots':
    default:
      pxDot(ctx, x, y, g, idx % 2 === 0 ? cAcc : cMain, 0.85);
      break;
  }
}

function drawMoodBackdrop(ctx, mood, dx, dy, w, h, t, g, pal) {
  if (!mood || mood === 'none') return;
  const fade = Math.sin(clamp(t, 0, 1) * Math.PI);
  if (fade <= 0.05) return;
  const tintMap = {
    dim: 'rgba(15, 23, 42, 0.24)',
    crimson: 'rgba(153, 27, 27, 0.22)',
    cobalt: 'rgba(29, 78, 216, 0.22)',
    gold: 'rgba(161, 98, 7, 0.20)',
    void: 'rgba(30, 27, 75, 0.30)',
    frost: 'rgba(14, 116, 144, 0.20)',
    emerald: 'rgba(20, 83, 45, 0.20)',
    sunset: 'rgba(194, 65, 12, 0.20)',
    neon: 'rgba(134, 25, 143, 0.22)',
    storm: 'rgba(30, 41, 59, 0.26)'
  };
  if (mood === 'flash') {
    if (t > 0.18 && t < 0.34) {
      pxLine(ctx, dx - 160, dy - 160, dx + 160, dy + 160, g * 2, '#fef9c3', 1, 0.72);
      pxLine(ctx, dx + 160, dy - 160, dx - 160, dy + 160, g * 2, '#fef9c3', 1, 0.72);
    }
    return;
  }
  const col = tintMap[mood];
  if (!col) return;
  // Clean crisp corner brackets & subtle local kinetic ticks (NO muddy horizontal checkerboard bands!)
  const arm = Math.round(30 * fade) + 12;
  const pad = 18;
  const tickG = Math.max(2, g);
  pxLine(ctx, pad, pad, pad + arm, pad, tickG, pal[0], 1, fade * 0.72);
  pxLine(ctx, pad, pad, pad, pad + arm, tickG, pal[0], 1, fade * 0.72);
  pxLine(ctx, w - pad, pad, w - pad - arm, pad, tickG, pal[0], 1, fade * 0.72);
  pxLine(ctx, w - pad, pad, w - pad, pad + arm, tickG, pal[0], 1, fade * 0.72);
  pxLine(ctx, pad, h - pad, pad + arm, h - pad, tickG, pal[1], 1, fade * 0.65);
  pxLine(ctx, pad, h - pad, pad, h - pad - arm, tickG, pal[1], 1, fade * 0.65);
  pxLine(ctx, w - pad, h - pad, w - pad - arm, h - pad, tickG, pal[1], 1, fade * 0.65);
  pxLine(ctx, w - pad, h - pad, w - pad, h - pad - arm, tickG, pal[1], 1, fade * 0.65);
  const streak = 68 + fade * 40;
  if (mood === 'crimson' || mood === 'storm' || mood === 'neon') {
    pxLine(ctx, dx - streak, dy - streak * 0.45, dx - streak * 0.35, dy - streak * 0.18, g, pal[3], 2, fade * 0.65);
    pxLine(ctx, dx - streak, dy - streak * 0.45, dx - streak * 0.35, dy - streak * 0.18, g, pal[2], 1, fade * 0.85);
    pxLine(ctx, dx + streak, dy + streak * 0.45, dx + streak * 0.35, dy + streak * 0.18, g, pal[1], 1, fade * 0.75);
  }
  if (mood === 'gold') {
    const rise = (t * 48) % 36;
    pxDiamond(ctx, dx - 84, dy + 28 - rise, g * 2, g * 3, g, pal[2], fade * 0.65, true);
    pxDiamond(ctx, dx + 84, dy + 18 - rise * 0.8, g * 2, g * 3, g, pal[2], fade * 0.65, true);
  }
  if (mood === 'frost') {
    for (let i = 0; i < 4; i++) {
      const fx = dx + ((i - 1.5) * 48) + Math.sin(t * 6 + i) * 14;
      const fy = dy - 64 + ((t * 70 + i * 28) % 120);
      pxDot(ctx, fx, fy, g, '#e0f2fe', fade * 0.85);
    }
  }
  if (mood === 'emerald') {
    for (let i = 0; i < 4; i++) {
      const ang = t * 2.5 + i * 1.57;
      pxDot(ctx, dx + Math.cos(ang) * 76, dy + Math.sin(ang) * 44, g, '#86efac', fade * 0.8);
    }
  }
  if (mood === 'cobalt' || mood === 'void' || mood === 'sunset') {
    const r = 68 + fade * 26;
    pxEllipseRing(ctx, dx, dy, r, r * 0.56, g, pal[1], 1, fade * 0.42, 6, t * 8);
  }
}

function drawImpactVariant(ctx, impact, dx, dy, fy, it, g, pal, sc, rng) {
  if (it <= 0 || it >= 1) return;
  const [cMain, cSec, cAcc, cDark] = pal;
  const fade = 1 - it;
  const r = (18 + easeOutCubic(it) * 72) * sc;

  const poolAlpha = (impact === 'crater' || impact === 'zap') ? fade * 0.26 : fade * 0.45;
  const poolDark = impact === 'zap' ? '#0f172a' : cDark;
  pxDitherPool(ctx, dx, fy, r * 0.86, r * 0.36, g, poolDark, cMain, poolAlpha);

  switch (impact) {
    case 'cross': {
      const arm = (22 + easeOutCubic(it) * 68) * sc;
      pxCross(ctx, dx, dy, arm, arm, g * 2.5, g, cDark, fade * 0.85);
      pxCross(ctx, dx, dy, arm * 0.92, arm * 0.92, g * 1.5, g, cMain, fade);
      pxCross(ctx, dx, dy, arm * 0.75, arm * 0.75, g * 0.8, g, cAcc, fade);
      pxDiamond(ctx, dx, dy, r * 0.32, r * 0.32, g, cAcc, fade, false);
      break;
    }
    case 'shatter': {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rng() * 0.3;
        const d = (14 + easeOutCubic(it) * 74) * sc;
        pxDiamond(ctx, dx + Math.cos(a) * d, dy + Math.sin(a) * d * 0.8, g * 2.2 * fade + g, g * 1.6 * fade + g, g, i % 2 === 0 ? cAcc : cMain, fade);
      }
      pxRing(ctx, dx, dy, r * 0.82, g, cSec, 1, fade);
      break;
    }
    case 'crater': {
      // Crisp thin rim & razor fracture cracks so the target Pokémon stays completely legible!
      pxEllipseRing(ctx, dx, fy, r * 1.02, r * 0.38, g, cDark, 1, fade * 0.90);
      pxEllipseRing(ctx, dx, fy, r * 0.78, r * 0.28, g, cMain, 1, fade * 0.92);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        pxLine(ctx, dx, fy, dx + Math.cos(a) * r * 0.98, fy + Math.sin(a) * r * 0.40, g, cDark, 1, fade * 0.82);
      }
      break;
    }
    case 'splash': {
      pxEllipseRing(ctx, dx, fy, r * 1.0, r * 0.42, g, cSec, 2, fade);
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI * (0.1 + (i / 7) * 0.8);
        const spd = (46 + (i % 3) * 18) * sc;
        const px = dx + Math.cos(a) * spd * it;
        const py = dy + Math.sin(a) * spd * it + it * it * 78 * sc;
        drawGlyph(ctx, 'drop', px, py, Math.max(2, g * 0.7), pal, 0, fade);
      }
      break;
    }
    case 'zap': {
      pxStar(ctx, dx, dy, r * 0.82, r * 0.20, g, '#ffffff', it * 0.8, fade);
      pxBolt(ctx, dx - 36 * sc, dy - 26 * sc, dx + 38 * sc, dy + 22 * sc, g, cMain, '#ffffff', '#0f172a', rng, 2, 18, fade);
      pxRing(ctx, dx, dy, r * 0.76, g, cSec, 1, fade);
      break;
    }
    case 'flare': {
      pxStar(ctx, dx, dy, r * 1.08, r * 0.16, g, cDark, 0, fade * 0.75);
      pxStar(ctx, dx, dy, r * 0.96, r * 0.14, g, cMain, 0, fade);
      pxStar(ctx, dx, dy, r * 0.76, r * 0.1, g, cAcc, Math.PI / 4, fade);
      break;
    }
    case 'slice': {
      pxSlash(ctx, dx - 54 * sc, dy - 42 * sc, dx + 54 * sc, dy + 42 * sc, -14, 10 * sc * fade + g, g, cDark, cMain, cAcc, clamp(it * 1.8, 0, 1), fade);
      pxRing(ctx, dx, dy, r * 0.65, g, cAcc, 1, fade * 0.85);
      break;
    }
    case 'implode': {
      const ir = lerp(74, 6, easeInCubic(it)) * sc;
      pxRing(ctx, dx, dy, ir, g, cDark, 2, 0.9);
      pxRing(ctx, dx, dy, ir * 0.72, g, cMain, 2, 0.95);
      pxDisc(ctx, dx, dy, 10 * sc * (1 - it * 0.4), g, cAcc, fade, false);
      break;
    }
    case 'dissolve': {
      pxEllipseDisc(ctx, dx, dy, r * 0.82, r * 0.82, g, cMain, fade * 0.55, true);
      for (let i = 0; i < 12; i++) {
        const ox = (rng() - 0.5) * 90 * sc;
        const oy = (rng() - 0.5) * 60 * sc - it * 52 * sc;
        pxRect(ctx, dx + ox, dy + oy, g * 1.6, g * 1.6, g, i % 2 === 0 ? cAcc : cSec, fade);
      }
      break;
    }
    case 'ripple':
    case 'ring': {
      pxEllipseRing(ctx, dx, dy, r * 0.98, r * 0.52, g, cDark, 2, fade * 0.85);
      pxEllipseRing(ctx, dx, dy, r * 0.94, r * 0.48, g, cMain, 1, fade);
      pxEllipseRing(ctx, dx, dy, r * 0.58, r * 0.3, g, cAcc, 1, fade * 0.9);
      break;
    }
    case 'chime': {
      pxRing(ctx, dx, dy, r * 0.8, g, cAcc, 1, fade);
      drawGlyph(ctx, 'note', dx - 28 * sc * it, dy - 38 * sc * it, g, pal, 0, fade);
      drawGlyph(ctx, 'doubleNote', dx + 32 * sc * it, dy - 44 * sc * it, g * 0.9, pal, 0, fade);
      break;
    }
    case 'venom': {
      pxEllipseRing(ctx, dx, fy, r * 0.85, r * 0.36, g, cMain, 2, fade);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        drawGlyph(ctx, 'bubble', dx + Math.cos(a) * r * 0.55, dy - it * 34 + Math.sin(a) * 14, Math.max(2, g * 0.7), pal, 0, fade);
      }
      break;
    }
    case 'freeze': {
      pxDiamond(ctx, dx, dy, r * 0.62, r * 0.72, g, cSec, fade * 0.9, true, 2);
      drawGlyph(ctx, 'snow', dx, dy - 16 * it * sc, g, pal, it * 1.2, fade);
      break;
    }
    case 'burn': {
      for (let i = 0; i < 5; i++) {
        drawGlyph(ctx, 'flame', dx + (i - 2) * 18 * sc, dy + 8 - it * (38 + (i % 2) * 20), Math.max(2, g * 0.8), pal, 0, fade);
      }
      break;
    }
    case 'sleep':
      drawPixelStatusGlyph(ctx, 'sleep', dx + 18 * sc, dy - 18 * sc, it * 2.4, sc);
      pxRing(ctx, dx, dy, r * 0.68, g, cSec, 1, fade * 0.75);
      break;
    case 'confuse':
      drawPixelStatusGlyph(ctx, 'confuse', dx, dy - 26 * sc, it * 3.2, sc * 1.2);
      break;
    case 'paralyze':
      drawPixelStatusGlyph(ctx, 'paralyze', dx, dy, it * 3.2, sc * 1.25);
      pxBolt(ctx, dx - 30 * sc, dy, dx + 30 * sc, dy, g, cMain, cAcc, cDark, rng, 2, 16, fade);
      break;
    case 'burst':
    default: {
      pxEllipseRing(ctx, dx, fy, r * 0.96, r * 0.44, g, cDark, 2, fade * 0.8);
      pxEllipseRing(ctx, dx, fy, r * 0.90, r * 0.40, g, cMain, 1, fade);
      if (it < 0.72) {
        const sf = Math.sin((it / 0.72) * Math.PI);
        pxStar(ctx, dx, dy, 52 * sc * sf, 9 * sc * sf, g, cAcc, 0, 1);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + rng() * 0.25;
        const d = (14 + easeOutCubic(it) * 64) * sc;
        pxRect(ctx, dx + Math.cos(a) * d, dy + Math.sin(a) * d * 0.72, g * 1.8 * fade + g, g * 1.8 * fade + g, g, i % 2 === 0 ? cAcc : cMain, fade);
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Enemy-Adaptive Rendering Layer ("针对不同敌人采取不同渲染")
// ---------------------------------------------------------------------------

function resolveElementReaction(atkType, targetType, moveArchetype) {
  const a = normType(atkType);
  const d = normType(targetType);
  if (moveArchetype === 'frost_shard' || moveArchetype === 'blizzard') {
    if (d === 'dragon' || d === 'grass') return 'ice_shatter';
  }
  if (a === 'fire' && d === 'grass') return 'char_ash';
  if (a === 'water' && d === 'fire') return 'steam_burst';
  if (a === 'lightning' && d === 'water') return 'conduct_arc';
  if (a === 'grass' && (d === 'water' || d === 'fighting')) return 'vital_bloom';
  if (a === 'fighting' && (d === 'darkness' || d === 'colorless' || d === 'lightning')) return 'heavy_crater';
  if ((a === 'psychic' || a === 'fairy') && (d === 'fighting' || d === 'dragon')) return 'ward_prism';
  if (a === 'darkness' && d === 'psychic') return 'void_wisp';
  if (a === 'metal' && (d === 'fairy' || d === 'water')) return 'steel_glint';
  return null;
}

function drawEnemyAdaptivePre(ctx, fx, t, g) {
  const { dst, targetCtx, spec, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;
  const pal = pickPalette(spec, fx.element);
  const react = spec?.enemyReact || 'standard';

  // Bench snipe OR precision move lock-on pixel crosshair reticle before impact
  if ((targetCtx.isBench || react === 'precision') && t < fx.impactFrac + 0.16) {
    const rt = clamp(t / (fx.impactFrac + 0.08), 0, 1);
    const rad = lerp(react === 'precision' ? 54 : 62, 24, easeOutCubic(rt)) * sc;
    const col = t > fx.impactFrac ? '#ef4444' : (react === 'precision' ? pal[2] : '#fbbf24');
    pxRing(ctx, dx, dy, rad, g, '#0f172a', 2, 0.72);
    pxRing(ctx, dx, dy, rad - g, g, col, 1, 0.95);
    const spin = rt * Math.PI * 0.5 * (fx.angleBias >= 0 ? 1 : -1);
    for (let i = 0; i < 4; i++) {
      const a = spin + (i * Math.PI) / 2;
      pxLine(ctx, dx + Math.cos(a) * (rad - 10), dy + Math.sin(a) * (rad - 10), dx + Math.cos(a) * (rad + 10), dy + Math.sin(a) * (rad + 10), g, col, 2, 0.95);
    }
  }

  // Anti-air launcher jet when a grounded move OR anti_air reaction hits an airborne bird!
  if (targetCtx.isFlying && (GROUND_ORIGIN_ARCHETYPES.has(spec.archetype) || react === 'anti_air') && t >= fx.impactFrac * 0.45 && t < 0.88) {
    const jt = clamp((t - fx.impactFrac * 0.45) / 0.58, 0, 1);
    const fade = 1 - jt;
    const isWaterJet = spec.archetype === 'surf_wave' || fx.element === 'water';
    const col = isWaterJet ? '#38bdf8' : pal[1];
    const colHi = isWaterJet ? '#e0f2fe' : pal[2];
    pxEllipseRing(ctx, dx, fy, (24 + jt * 48) * sc, (10 + jt * 16) * sc, g, isWaterJet ? '#0c4a6e' : pal[3], 2, fade * 0.85);
    pxEllipseRing(ctx, dx, fy, (20 + jt * 42) * sc, (8 + jt * 14) * sc, g, col, 1, fade);
    for (let i = -2; i <= 2; i++) {
      const bx = dx + i * 15 * sc;
      const topY = lerp(fy, dy - 22 * sc, easeOutCubic(Math.min(1, jt * 1.45)));
      pxLine(ctx, bx, fy, bx + i * 6, topY, g, isWaterJet ? '#0c4a6e' : pal[3], 3, fade * 0.75);
      pxLine(ctx, bx, fy, bx + i * 6, topY, g, i === 0 ? colHi : col, 2, fade);
      if (isWaterJet) {
        drawGlyph(ctx, 'drop', bx + i * 6, topY - 4, Math.max(2, g * 0.75), ['#0284c7', '#7dd3fc', '#f0f9ff', '#0c4a6e'], 0, fade);
      } else {
        pxRect(ctx, bx + i * 6 - g, topY - g, g * 2, g * 2, g, pal[0], fade);
      }
    }
    if (isWaterJet) {
      for (let s = -1; s <= 1; s++) {
        pxDisc(ctx, dx + s * 22 * sc, dy - jt * 18 * sc, (7 + jt * 6) * sc, g, '#f0f9ff', fade * 0.72, true);
      }
    }
  }
}

function drawEnemyAdaptivePost(ctx, fx, t, g, rng) {
  const { dst, targetCtx, spec, sc, reaction } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;
  const it = clamp((t - fx.impactFrac) / Math.max(0.15, 1 - fx.impactFrac), 0, 1);
  if (it <= 0 || it >= 1) return;
  const fade = 1 - it;
  const pal = pickPalette(spec, fx.element);

  // Shielded / Guarded / Resisted hex honeycomb barrier dome BETWEEN attacker & target + ricochet sparks
  if (targetCtx.isShielded || targetCtx.isResist) {
    const dirSign = fx.src.y > dy ? 1 : -1;
    const wallY = dy + dirSign * 22 * sc;
    const wRx = (46 + it * 10) * sc;
    const wRy = (18 + it * 6) * sc;
    const bCol = targetCtx.isShielded ? '#0284c7' : '#64748b';
    const bHi = targetCtx.isShielded ? '#7dd3fc' : '#e2e8f0';
    // Curved steel-cyan hex shield wall facing incoming attack
    pxEllipseRing(ctx, dx, wallY, wRx + g, wRy + g, g, '#0f172a', 2, fade * 0.82);
    pxEllipseRing(ctx, dx, wallY, wRx, wRy, g, bCol, 2, fade * 0.95);
    pxEllipseRing(ctx, dx, wallY, wRx * 0.72, wRy * 0.72, g, bHi, 1, fade * 0.9, 3, it * 8);
    drawGlyph(ctx, 'shieldHex', dx, wallY - dirSign * 4, Math.max(2, g * 1.05), [bCol, bHi, '#ffffff', '#0f172a'], 0, fade * 0.95);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.35;
      const dist = (28 + easeOutCubic(it) * 52) * sc;
      pxLine(ctx, dx + Math.cos(a) * dist, wallY + Math.sin(a) * dist * 0.45, dx + Math.cos(a) * (dist + 10), wallY + Math.sin(a) * (dist + 10) * 0.45, g, '#ffffff', 2, fade);
    }
  }

  // Keep bench sniper crosshair visibly locked ON TOP during impact!
  if (targetCtx.isBench && t < 0.86) {
    const cf = 1 - clamp((t - 0.56) / 0.30, 0, 1);
    const rad = 26 * sc;
    pxRing(ctx, dx, dy, rad + g, g, '#0f172a', 2, cf * 0.85);
    pxRing(ctx, dx, dy, rad, g, '#ef4444', 1, cf);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      pxLine(ctx, dx + Math.cos(a) * (rad - 10), dy + Math.sin(a) * (rad - 10), dx + Math.cos(a) * (rad + 12), dy + Math.sin(a) * (rad + 12), g, '#ef4444', 2, cf);
    }
  }

  // Weakness: bold crimson-gold pixel diamond shatter + diagonal comic flares!
  if (targetCtx.isWeakness) {
    const wr = (24 + easeOutCubic(it) * 68) * sc;
    pxDiamond(ctx, dx, dy, wr, wr, g, '#dc2626', fade * 0.9, true, 2);
    pxDiamond(ctx, dx, dy, wr * 0.78, wr * 0.78, g, '#fef08a', fade, true, 1);
    if (it < 0.65) {
      const sf = Math.sin((it / 0.65) * Math.PI);
      const len = 88 * sc * sf;
      pxLine(ctx, dx - len, dy - len * 0.72, dx + len, dy + len * 0.72, g, '#fef08a', 2, sf);
      pxLine(ctx, dx + len, dy - len * 0.72, dx - len, dy + len * 0.72, g, '#dc2626', 2, sf);
    }
  }

  // Elemental interaction reactions
  if (reaction === 'char_ash') {
    for (let i = 0; i < 10; i++) {
      const ax = dx + (rng() - 0.5) * 84 * sc;
      const ay = dy - it * (32 + rng() * 58) * sc;
      pxRect(ctx, ax, ay, g * 1.5, g * 1.5, g, i % 3 === 0 ? '#f97316' : '#334155', fade);
    }
  } else if (reaction === 'steam_burst') {
    for (let i = 0; i < 8; i++) {
      const sx = dx + (i - 3.5) * 14 * sc + Math.sin(it * 6 + i) * 6;
      const sy = dy - easeOutCubic(it) * (42 + (i % 3) * 18) * sc;
      pxDisc(ctx, sx, sy, (8 + it * 10) * sc, g, i % 2 === 0 ? '#f0f9ff' : '#bae6fd', fade * 0.78, true);
    }
  } else if (reaction === 'conduct_arc') {
    pxBolt(ctx, dx - 34 * sc, dy - 18 * sc, dx + 38 * sc, dy + 20 * sc, g, '#facc15', '#fef9c3', '#1e3a8a', rng, 2, 18, fade);
    pxBolt(ctx, dx + 26 * sc, dy - 26 * sc, dx - 30 * sc, dy + 26 * sc, g, '#38bdf8', '#ffffff', '#0c4a6e', rng, 2, 14, fade * 0.9);
  } else if (reaction === 'ice_shatter') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      drawGlyph(ctx, 'snow', dx + Math.cos(a) * it * 64 * sc, dy + Math.sin(a) * it * 46 * sc, Math.max(2, g * 0.75), ['#38bdf8', '#bae6fd', '#ffffff', '#0c4a6e'], it * 2, fade);
    }
  } else if (reaction === 'vital_bloom') {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + it * 2;
      drawGlyph(ctx, 'leaf', dx + Math.cos(a) * (16 + it * 52) * sc, dy - it * 28 + Math.sin(a) * 20, Math.max(2, g * 0.75), ['#22c55e', '#86efac', '#fef08a', '#14532d'], a, fade);
    }
  } else if (reaction === 'heavy_crater') {
    pxEllipseRing(ctx, dx, fy, (32 + easeOutCubic(it) * 68) * sc, (12 + easeOutCubic(it) * 24) * sc, g, '#451a03', 2, fade * 0.85);
    pxEllipseRing(ctx, dx, fy, (24 + easeOutCubic(it) * 56) * sc, (9 + easeOutCubic(it) * 18) * sc, g, '#fdba74', 1, fade * 0.85);
  } else if (reaction === 'ward_prism') {
    pxDiamond(ctx, dx, dy, (20 + it * 54) * sc, (28 + it * 62) * sc, g, '#f472b6', fade * 0.85, true, 1);
    pxDiamond(ctx, dx, dy, (16 + it * 44) * sc, (22 + it * 52) * sc, g, '#fef08a', fade * 0.85, true, 1);
  } else if (reaction === 'void_wisp') {
    drawGlyph(ctx, 'eye', dx, dy - 18 * it * sc, g * 0.9, ['#7c3aed', '#c084fc', '#fae8ff', '#1e1b4b'], 0, fade * 0.9);
  } else if (reaction === 'steel_glint') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      const d = (14 + it * 62) * sc;
      pxLine(ctx, dx + Math.cos(a) * d, dy + Math.sin(a) * d * 0.7, dx + Math.cos(a) * (d + 18 * sc), dy + Math.sin(a) * (d + 18 * sc) * 0.7, g, '#fef08a', 2, fade);
    }
  }

  // Ex / Mega boss double-layered royal shock ring!
  if (targetCtx.isEx || targetCtx.isMega) {
    const br = (36 + easeOutCubic(it) * 86) * sc;
    pxEllipseRing(ctx, dx, fy, br, br * 0.44, g, targetCtx.isMega ? '#fbbf24' : '#f43f5e', 2, fade * 0.9, 4, it * 8);
    pxEllipseRing(ctx, dx, fy, br * 0.82, br * 0.36, g, '#fef9c3', 1, fade * 0.82);
  }

  // KO disintegration pixel chunks lifting upward!
  if (targetCtx.isKo) {
    pxRing(ctx, dx, dy, (22 + easeOutCubic(it) * 96) * sc, g, '#dc2626', 2, fade);
    pxRing(ctx, dx, dy, (18 + easeOutCubic(it) * 82) * sc, g, '#ffffff', 1, fade * 0.9);
    for (let i = 0; i < 16; i++) {
      const ox = (rng() - 0.5) * 92 * sc;
      const oy = (rng() - 0.5) * 70 * sc - easeOutCubic(it) * (36 + rng() * 64) * sc;
      const col = i % 3 === 0 ? '#fef9c3' : (i % 3 === 1 ? pal[0] : '#ef4444');
      pxRect(ctx, dx + ox, dy + oy, g * 2 * fade + g, g * 2 * fade + g, g, col, fade);
    }
  }

  // Status glyph flash when move applies a special condition
  const st = targetCtx.appliedStatus || fx.appliedStatus;
  if (st && it > 0.08 && it < 0.96) {
    drawPixelStatusGlyph(ctx, st, dx + 38 * sc, dy - 26 * sc - it * 16, it * 3.0, Math.min(1.2, sc));
  }

  // Move enemyReact bespoke accents so every move's combat personality reads distinctly
  const react = spec?.enemyReact || 'standard';
  if (react === 'pierce_armor' && it < 0.72) {
    const rf = 1 - it / 0.72;
    pxLine(ctx, dx - 52 * sc, dy - 38 * sc, dx + 52 * sc, dy + 38 * sc, g, '#38bdf8', 2, rf);
    pxLine(ctx, dx - 48 * sc, dy - 34 * sc, dx + 48 * sc, dy + 34 * sc, g, '#ffffff', 1, rf);
  } else if (react === 'drain_tether' && it < 0.85) {
    const u = clamp(it / 0.85, 0, 1);
    const p = quadPt(dx, dy, lerp(dx, fx.src.x, 0.5) + (fx.angleBias > 0 ? 36 : -36), Math.min(dy, fx.src.bodyY) - 34, fx.src.x, fx.src.bodyY, easeInOutQuad(u));
    pxDashLine(ctx, dx, dy, p.x, p.y, g, pal[1], 2, 2, u * 16, 1 - u * 0.5);
    pxDisc(ctx, p.x, p.y, 5 * sc, g, pal[2], 1 - u * 0.4, false);
  } else if (react === 'multi_snap' && it < 0.78) {
    for (let i = 0; i < 3; i++) {
      const mt = clamp((it - i * 0.16) / 0.36, 0, 1);
      if (mt <= 0 || mt >= 1) continue;
      const ox = (i - 1) * 26 * sc;
      const oy = (i % 2 === 0 ? -12 : 14) * sc;
      pxStar(ctx, dx + ox, dy + oy, 22 * sc * Math.sin(mt * Math.PI), 5 * sc, g, i % 2 === 0 ? pal[2] : pal[0], mt * 2, 1);
    }
  } else if (react === 'deflect' && it < 0.7) {
    const df = 1 - it / 0.7;
    const d = (18 + it * 44) * sc;
    pxLine(ctx, dx - d, dy - d * 0.6, dx - d - 12, dy - d * 0.6 - 10, g, pal[2], 2, df);
    pxLine(ctx, dx + d, dy - d * 0.6, dx + d + 12, dy - d * 0.6 - 10, g, pal[2], 2, df);
  } else if (react === 'heavy_crush' && it < 0.8) {
    const hf = 1 - it / 0.8;
    pxEllipseRing(ctx, dx, fy, (32 + easeOutCubic(it) * 64) * sc, (10 + easeOutCubic(it) * 20) * sc, g, pal[3], 2, hf * 0.8);
  } else if (react === 'status_cloud' && !st && it < 0.85) {
    for (let i = 0; i < 4; i++) {
      const cx = dx + Math.cos(i * 1.57 + it * 3) * 32 * sc;
      const cy = dy - 10 - it * 32 * sc + Math.sin(i * 1.57) * 14;
      pxDisc(ctx, cx, cy, 8 * sc, g, i % 2 === 0 ? pal[1] : pal[0], (1 - it) * 0.55, true);
    }
  }
}

// ---------------------------------------------------------------------------
// 93 Handcrafted Kinetic Archetype Renderers
// ---------------------------------------------------------------------------

function renderBeamFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const sx = src.x;
  const sy = src.bodyY;
  const dx = dst.x;
  const dy = dst.bodyY;
  const angle = Math.atan2(dy - sy, dx - sx);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const isHyper = arch === 'hyperbeam';
  const isSteel = arch === 'steel_beam';
  const isPsy = arch === 'psy_beam';
  const isWater = arch === 'water_jet';
  const isDragon = arch === 'dragon_breath';
  const isCannon = arch === 'cannon';
  const isMoon = arch === 'moon_beam';

  const startX = isMoon ? dx + Math.sin(fx.angleBias) * 38 * sc : sx;
  const startY = isMoon ? Math.max(26, dy - 165 * sc) : sy;

  // Phase 1: Charge orb / glowing crescent moon / muzzle ring
  if (t < 0.28 || isMoon) {
    const ct = clamp(t / 0.24, 0, 1);
    const mAlpha = isMoon ? (1 - clamp((t - 0.68) / 0.26, 0, 1)) : 1;
    if (isMoon) {
      drawGlyph(ctx, 'moon', startX, startY, Math.max(3, g * 1.55), ['#fbcfe8', '#e9d5ff', '#ffffff', '#3b0764'], 0, mAlpha);
      pxRing(ctx, startX, startY, (34 + Math.sin(t * 10) * 6) * sc, g, '#f5d0fe', 1, mAlpha * 0.72, 3, t * 8);
    } else if (t < 0.24) {
      pxRing(ctx, startX, startY, lerp(44, 12, ct) * sc, g, cSec, 2, ct);
      pxDisc(ctx, startX, startY, (8 + ct * 14) * sc, g, cAcc, 0.95, false);
      if (isCannon) pxRect(ctx, startX - 18, startY - 12, 36, 24, g, cDark, 0.9);
    }
  }

  // Phase 2: Razor-sharp plasma laser core + stepped rails + directional chevrons
  if (t >= 0.14 && t < 0.78) {
    const bt = easeOutCubic(clamp((t - 0.14) / 0.20, 0, 1));
    const fade = 1 - clamp((t - 0.56) / 0.22, 0, 1);
    const pulse = 1 + Math.sin(t * 48) * 0.12;
    const countBoost = clamp((fx.spec?.count || 16) / 30, 0.85, 1.18);
    const baseThick = (isHyper ? 5.2 : isCannon ? 5 : isMoon ? 4.4 : 3.6) * pulse * sc * countBoost;
    const tx = lerp(startX, dx, bt);
    const ty = lerp(startY, dy, bt);

    // Subtle attacker muzzle flare & recoil sparks
    if (isHyper && bt > 0.1) {
      pxStar(ctx, startX, startY, 34 * sc, 7 * sc, g, '#fef08a', t * 6, fade);
    }
    if (bt < 0.82) {
      for (let r = -1; r <= 1; r += 2) {
        const rx = startX - Math.cos(angle) * (18 + t * 44) + nx * r * (14 + t * 28);
        const ry = startY - Math.sin(angle) * (18 + t * 44) + ny * r * (14 + t * 28);
        pxDot(ctx, rx, ry, g, cAcc, fade * 0.9);
      }
    }

    // Crisp razor dark outer edge + luminous beam + blazing white-hot center
    pxLine(ctx, startX, startY, tx, ty, g, cDark, baseThick + 2, fade * 0.92);
    pxLine(ctx, startX, startY, tx, ty, g, cMain, baseThick, fade);
    if (isHyper) {
      pxLine(ctx, startX + nx * baseThick * 0.72 * g, startY + ny * baseThick * 0.72 * g, tx + nx * baseThick * 0.72 * g, ty + ny * baseThick * 0.72 * g, g, cSec, 1, fade * 0.9);
      pxLine(ctx, startX - nx * baseThick * 0.72 * g, startY - ny * baseThick * 0.72 * g, tx - nx * baseThick * 0.72 * g, ty - ny * baseThick * 0.72 * g, g, cSec, 1, fade * 0.9);
      pxLine(ctx, startX, startY, tx, ty, g, '#ffffff', Math.max(2, Math.round(baseThick * 0.56)), fade);
    } else {
      pxLine(ctx, startX, startY, tx, ty, g, isMoon ? '#fdf4ff' : cAcc, Math.max(1, Math.round(baseThick * 0.48)), fade);
    }

    // Archetype signature modulation along beam!
    const segs = isHyper ? 6 : 6;
    for (let i = 1; i <= segs; i++) {
      const u = ((i / segs) + t * 1.6) % 1;
      if (u > bt) continue;
      const bx = lerp(startX, dx, u);
      const by = lerp(startY, dy, u);
      if (isPsy) {
        const w = Math.sin(u * Math.PI * 6 + t * 18) * 20 * sc;
        pxDot(ctx, bx + nx * w, by + ny * w, g * 1.4, cSec, fade);
        pxDot(ctx, bx - nx * w, by - ny * w, g * 1.4, cAcc, fade);
      } else if (isHyper) {
        // Forward-shooting directional chevron shock-ticks (NO chunky sausage stripes!)
        const cw = 18 * sc;
        const back = 14 * sc;
        pxLine(ctx, bx + nx * cw - Math.cos(angle) * back, by + ny * cw - Math.sin(angle) * back, bx + Math.cos(angle) * 6, by + Math.sin(angle) * 6, g, cDark, 2, fade * 0.78);
        pxLine(ctx, bx - nx * cw - Math.cos(angle) * back, by - ny * cw - Math.sin(angle) * back, bx + Math.cos(angle) * 6, by + Math.sin(angle) * 6, g, cDark, 2, fade * 0.78);
        pxLine(ctx, bx + nx * cw - Math.cos(angle) * back, by + ny * cw - Math.sin(angle) * back, bx + Math.cos(angle) * 6, by + Math.sin(angle) * 6, g, i % 2 === 0 ? '#ffffff' : cSec, 1, fade);
        pxLine(ctx, bx - nx * cw - Math.cos(angle) * back, by - ny * cw - Math.sin(angle) * back, bx + Math.cos(angle) * 6, by + Math.sin(angle) * 6, g, i % 2 === 0 ? '#ffffff' : cSec, 1, fade);
      } else if (isSteel) {
        pxEllipseRing(ctx, bx, by, 14 * sc, 20 * sc, g, i % 2 === 0 ? cAcc : cSec, 1, fade);
      } else if (isDragon) {
        drawGlyph(ctx, 'flame', bx + nx * ((i % 2 === 0 ? 1 : -1) * 14), by + ny * ((i % 2 === 0 ? 1 : -1) * 14), Math.max(2, g * 0.75), pal, angle, fade);
      } else if (isWater) {
        drawGlyph(ctx, 'bubble', bx + nx * (rng() - 0.5) * 26, by + ny * (rng() - 0.5) * 26, Math.max(2, g * 0.7), pal, 0, fade);
      } else if (isCannon) {
        pxDiamond(ctx, bx, by, g * 4 * sc, g * 4 * sc, g, cSec, fade, true, 1);
      } else if (isMoon) {
        drawGlyph(ctx, i % 2 === 0 ? 'star' : 'spark', bx + nx * (rng() - 0.5) * 44 * sc, by, Math.max(2, g * 0.75), ['#f472b6', '#c084fc', '#ffffff', '#3b0764'], t * 4, fade);
      } else {
        drawTrailDot(ctx, fx.spec.trail, bx + nx * (rng() - 0.5) * 16, by + ny * (rng() - 0.5) * 16, g, pal, t, i);
      }
    }

    // Impact muzzle shock column
    if (bt > 0.88) {
      pxEllipseRing(ctx, dx, dy, (22 + Math.sin(t * 32) * 8) * sc, (42 + Math.sin(t * 32) * 12) * sc, g, cDark, 2, fade * 0.7);
      pxEllipseRing(ctx, dx, dy, (20 + Math.sin(t * 32) * 8) * sc, (40 + Math.sin(t * 32) * 12) * sc, g, cAcc, 1, fade);
    }
  }
}

function renderSlashFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const span = (arch === 'blade_storm' ? 92 : arch === 'scratch' ? 56 : 78) * sc;
  const tilt = fx.angleBias * 0.55;

  const drawCut = (ang, delay, wMul = 1, colorMain = cMain, archCurve = 24) => {
    const st = clamp((t - delay) / 0.34, 0, 1);
    if (st <= 0 || st >= 1) return;
    const fade = 1 - clamp((st - 0.52) / 0.48, 0, 1);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const x0 = dx - cos * span;
    const y0 = dy - sin * span;
    const x1 = dx + cos * span;
    const y1 = dy + sin * span;
    // Afterimage ribbon
    if (st > 0.25) {
      pxSlash(ctx, x0, y0, x1, y1, archCurve * sc, 9 * wMul * sc, g, cDark, cSec, cAcc, clamp(st * 1.1 - 0.2, 0, 1), fade * 0.45);
    }
    pxSlash(ctx, x0, y0, x1, y1, archCurve * sc, 13 * wMul * sc, g, cDark, colorMain, cAcc, clamp(st * 1.4, 0, 1), fade);
  };

  if (arch === 'cross_slash') {
    drawCut(-0.68 + tilt, 0.08, 1.1, cMain, -22);
    drawCut(0.68 + tilt, 0.16, 1.1, cSec, 22);
  } else if (arch === 'claw' || arch === 'shadow_claw' || arch === 'dragon_claw' || arch === 'metal_claw' || arch === 'scratch') {
    const count = arch === 'scratch' ? 3 : 4;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) * 0.5) * 16 * sc;
      const st = clamp((t - 0.08 - i * 0.04) / 0.36, 0, 1);
      if (st <= 0 || st >= 1) continue;
      const fade = 1 - clamp((st - 0.45) / 0.55, 0, 1);
      pxSlash(
        ctx,
        dx - span * 0.72 + off * 0.45, dy - span * 0.62 + off * 0.75,
        dx + span * 0.72 + off * 0.45, dy + span * 0.62 + off * 0.75,
        14 * sc, (arch === 'scratch' ? 5 : 8) * sc, g, cDark, cMain, cAcc, clamp(st * 1.5, 0, 1), fade
      );
    }
    if (arch === 'shadow_claw' && t > 0.18 && t < 0.7) {
      drawGlyph(ctx, 'skull', dx, dy - 16 * sc, g * 0.85, pal, 0, 1 - (t - 0.18) / 0.52);
    }
  } else if (arch === 'leaf_blade') {
    drawCut(-0.55 + tilt, 0.06, 1.15, cMain, -32);
    for (let i = 0; i < 6; i++) {
      const pt = clamp((t - 0.12 - i * 0.04) / 0.52, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      drawGlyph(ctx, 'leaf', dx + (rng() - 0.5) * 90 * sc, dy + (rng() - 0.5) * 56 * sc - pt * 26, Math.max(2, g * 0.85), pal, pt * 8 + i, 1 - pt);
    }
  } else if (arch === 'blade_storm' || arch === 'petal_storm') {
    const n = clamp(fx.spec.count || 14, 8, 22);
    const glyph = arch === 'petal_storm' ? 'petal' : 'sword';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + t * (arch === 'blade_storm' ? 9 : 6);
      const rad = (24 + easeOutCubic(clamp(t / 0.45, 0, 1)) * 68) * sc * (0.75 + (i % 3) * 0.22);
      const fade = 1 - clamp((t - 0.55) / 0.45, 0, 1);
      drawGlyph(ctx, glyph, dx + Math.cos(a) * rad, dy + Math.sin(a) * rad * 0.58 - (arch === 'petal_storm' ? t * 28 : 0), Math.max(2, g * 0.85), pal, a, fade);
    }
    drawCut(-0.4, 0.14, 0.9, cSec, 20);
  } else {
    drawCut(-0.52 + tilt, 0.08, 1.25, cMain, -26);
    if (fx.spec.count >= 18) drawCut(0.28 + tilt, 0.2, 0.85, cSec, 18);
  }
}

function renderJawFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const isPoison = arch === 'poison_fang';
  const teeth = arch === 'bite' ? 6 : 4;
  const jawW = 58 * sc;

  const snapT = clamp(t / 0.36, 0, 1);
  const fade = t > 0.62 ? 1 - (t - 0.62) / 0.38 : 1;
  if (fade <= 0.02) return;

  const openDist = snapT < 0.45
    ? lerp(16, 46, easeOutCubic(snapT / 0.45)) * sc
    : lerp(46, 2, easeInCubic((snapT - 0.45) / 0.55)) * sc;

  // Upper & lower pixel jaw matrices slamming shut over enemy
  for (let i = 0; i < teeth; i++) {
    const u = teeth === 1 ? 0 : (i / (teeth - 1) - 0.5) * 2;
    const tx = dx + u * jawW;
    const h = (1 - Math.abs(u) * 0.38) * (arch === 'fang' || isPoison ? 28 : 20) * sc;
    // Upper fang triangle
    pxPoly(ctx, [[tx - 8 * sc, dy - openDist - 12 * sc], [tx + 8 * sc, dy - openDist - 12 * sc], [tx, dy - openDist + h]], g, cDark, fade);
    pxPoly(ctx, [[tx - 5 * sc, dy - openDist - 10 * sc], [tx + 5 * sc, dy - openDist - 10 * sc], [tx, dy - openDist + h - 4]], g, isPoison && (i === 0 || i === teeth - 1) ? '#a855f7' : cAcc, fade);
    // Lower fang triangle
    pxPoly(ctx, [[tx - 8 * sc, dy + openDist + 12 * sc], [tx + 8 * sc, dy + openDist + 12 * sc], [tx, dy + openDist - h]], g, cDark, fade);
    pxPoly(ctx, [[tx - 5 * sc, dy + openDist + 10 * sc], [tx + 5 * sc, dy + openDist + 10 * sc], [tx, dy + openDist - h + 4]], g, isPoison && (i === 0 || i === teeth - 1) ? cMain : cSec, fade);
  }
  if (snapT >= 0.9 && fade > 0.2) {
    pxCross(ctx, dx, dy, 64 * sc, 10 * sc, g * 2, g, cAcc, fade);
    if (isPoison) {
      for (let i = 0; i < 6; i++) {
        drawGlyph(ctx, 'drop', dx + (rng() - 0.5) * 68 * sc, dy + (rng() - 0.5) * 42 * sc + (t - 0.36) * 42, Math.max(2, g * 0.75), pal, 0, fade);
      }
    }
  }
}

function renderPierceFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const sx = src.x;
  const sy = src.bodyY;
  const dx = dst.x;
  const dy = dst.bodyY;
  const angle = Math.atan2(dy - sy, dx - sx);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const nx = -sin;
  const ny = cos;

  const dashT = easeOutCubic(clamp(t / 0.38, 0, 1));
  const fade = t > 0.62 ? 1 - (t - 0.62) / 0.38 : 1;
  const hx = lerp(sx, dx + cos * 18 * sc, dashT);
  const hy = lerp(sy, dy + sin * 18 * sc, dashT);

  if (arch === 'drill') {
    const coneLen = 68 * sc;
    const coneW = 28 * sc;
    pxPoly(ctx, [[hx - cos * coneLen + nx * coneW, hy - sin * coneLen + ny * coneW], [hx - cos * coneLen - nx * coneW, hy - sin * coneLen - ny * coneW], [hx + cos * 16, hy + sin * 16]], g, cDark, fade);
    pxPoly(ctx, [[hx - cos * coneLen * 0.9 + nx * coneW * 0.75, hy - sin * coneLen * 0.9 + ny * coneW * 0.75], [hx - cos * coneLen * 0.9 - nx * coneW * 0.75, hy - sin * coneLen * 0.9 - ny * coneW * 0.75], [hx + cos * 12, hy + sin * 12]], g, cMain, fade);
    // Rotating pixel spiral stripes across drill cone
    for (let i = 0; i < 4; i++) {
      const u = ((i * 0.25 + t * 5) % 1);
      const bx = hx - cos * coneLen * u;
      const by = hy - sin * coneLen * u;
      const sw = coneW * u * 0.85;
      pxLine(ctx, bx + nx * sw, by + ny * sw, bx - nx * sw, by - ny * sw, g, cAcc, 2, fade);
    }
  } else if (arch === 'horn') {
    drawGlyph(ctx, 'horn', hx, hy, g * 1.45 * sc, pal, angle + Math.PI * 0.25, fade);
    pxLine(ctx, sx, sy, hx, hy, g, cSec, 2, fade * 0.7);
  } else if (arch === 'lance') {
    pxLine(ctx, hx - cos * 98 * sc, hy - sin * 98 * sc, hx + cos * 18, hy + sin * 18, g, cDark, 5, fade);
    pxLine(ctx, hx - cos * 94 * sc, hy - sin * 94 * sc, hx + cos * 16, hy + sin * 16, g, cMain, 3, fade);
    pxLine(ctx, hx - cos * 88 * sc, hy - sin * 88 * sc, hx + cos * 14, hy + sin * 14, g, cAcc, 1, fade);
    pxEllipseRing(ctx, hx - cos * 44 * sc, hy - sin * 44 * sc, 10 * sc, 24 * sc, g, cSec, 1, fade);
  } else if (arch === 'peck') {
    for (let i = 0; i < 3; i++) {
      const pt = clamp((t - i * 0.08) / 0.24, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ox = (i - 1) * 18 * sc;
      const oy = (i % 2 === 0 ? -12 : 12) * sc;
      pxStar(ctx, dx + ox, dy + oy, 26 * sc * Math.sin(pt * Math.PI), 6 * sc, g, i % 2 === 0 ? cAcc : cMain, angle, 1);
    }
  } else {
    // pierce chevron needles
    const n = arch === 'pierce' ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const pt = clamp((t - i * 0.06) / 0.36, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const off = (i - (n - 1) * 0.5) * 18 * sc;
      const p = evalTrajectory(fx.spec.trajectory, { x: sx + nx * off, y: sy + ny * off }, { x: dx, y: dy }, easeOutCubic(pt), fx.spec.seed, i, n);
      pxLine(ctx, p.x - cos * 28, p.y - sin * 28, p.x + cos * 12, p.y + sin * 12, g, cDark, 3, 1 - pt * 0.3);
      pxLine(ctx, p.x - cos * 24, p.y - sin * 24, p.x + cos * 12, p.y + sin * 12, g, cAcc, 1, 1 - pt * 0.3);
    }
  }
}

function renderMeleeFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'uppercut') {
    const pt = clamp(t / 0.42, 0, 1);
    const fade = t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1;
    const fyPos = lerp(fy + 28 * sc, dy - 64 * sc, easeOutBack(pt));
    pxLine(ctx, dx - 18, fy + 26, dx + 6, fyPos, g, cDark, 6, fade * 0.7);
    pxLine(ctx, dx - 16, fy + 24, dx + 4, fyPos, g, cMain, 4, fade);
    pxLine(ctx, dx - 14, fy + 22, dx + 2, fyPos, g, cAcc, 2, fade);
    drawGlyph(ctx, 'fist', dx + 4, fyPos, g * 1.45 * sc, pal, -Math.PI * 0.5, fade);
  } else if (arch === 'punch') {
    const hits = clamp(Math.round((fx.spec.count || 12) / 4), 2, 5);
    for (let i = 0; i < hits; i++) {
      const pt = clamp((t - i * 0.065) / 0.28, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const pop = Math.sin(pt * Math.PI);
      const ox = (rng() - 0.5) * 44 * sc;
      const oy = (rng() - 0.5) * 32 * sc;
      drawGlyph(ctx, 'fist', dx + ox, dy + oy, g * (1.0 + pop * 0.55) * sc, pal, (rng() - 0.5) * 0.6, pop);
      pxRing(ctx, dx + ox, dy + oy, (14 + pt * 26) * sc, g, cAcc, 1, 1 - pt);
    }
  } else if (arch === 'kick') {
    const kt = easeOutCubic(clamp(t / 0.34, 0, 1));
    const fade = 1 - clamp((t - 0.42) / 0.42, 0, 1);
    pxSlash(ctx, dx - 68 * sc, dy + 42 * sc, dx + 62 * sc, dy - 44 * sc, -26 * sc, 12 * sc, g, cDark, cMain, cAcc, kt, fade);
    pxStar(ctx, dx, dy, 46 * sc * Math.sin(clamp(t * 2, 0, 1) * Math.PI), 10 * sc, g, cAcc, 0.3, fade);
  } else if (arch === 'rollout') {
    const rt = clamp(t / 0.48, 0, 1);
    const rx = lerp(src.x, dx, easeInOutQuad(rt));
    const ry = lerp(src.bodyY, dy, easeInOutQuad(rt)) - Math.sin(rt * Math.PI) * 28;
    const rad = 26 * sc;
    pxRing(ctx, rx, ry, rad, g, cDark, 3, 1);
    pxRing(ctx, rx, ry, rad - g, g, cMain, 2, 1);
    pxEllipseRing(ctx, rx, ry, rad * 0.68, rad * 0.68, g, cAcc, 1, 1, 3, t * 24);
    pxLine(ctx, rx - 34, fy, rx, fy, g, cSec, 2, 0.7);
  } else if (arch === 'shield_bash') {
    const st = easeOutCubic(clamp(t / 0.36, 0, 1));
    const sx = lerp(src.x, dx, st);
    const sy = lerp(src.bodyY, dy, st);
    drawGlyph(ctx, 'shieldHex', sx, sy, g * 1.55 * sc, pal, 0, 1 - clamp((t - 0.52) / 0.38, 0, 1));
    if (st > 0.7) pxRing(ctx, dx, dy, (20 + (t - 0.25) * 90) * sc, g, cAcc, 2, 1 - t);
  } else if (arch === 'tail_whip') {
    const wt = clamp(t / 0.48, 0, 1);
    const fade = 1 - clamp((t - 0.5) / 0.5, 0, 1);
    pxSlash(ctx, dx - 72 * sc, dy + 16 * sc, dx + 72 * sc, dy - 16 * sc, -34 * sc * Math.sin(wt * Math.PI * 2), 9 * sc, g, cDark, cMain, cAcc, wt, fade);
  } else if (arch === 'whip' || arch === 'vine_slam') {
    const wt = clamp(t / 0.48, 0, 1);
    const fade = 1 - clamp((t - 0.56) / 0.44, 0, 1);
    let prev = { x: src.x, y: src.bodyY };
    const segs = 14;
    for (let i = 1; i <= segs; i++) {
      const u = i / segs;
      if (u > wt * 1.45) break;
      const sway = Math.sin(u * Math.PI * 3 - t * 14) * (arch === 'vine_slam' ? 28 : 22) * sc * Math.sin(u * Math.PI);
      const cur = { x: lerp(src.x, dx, u) + sway, y: lerp(src.bodyY, dy, u) - Math.sin(u * Math.PI) * 26 };
      pxLine(ctx, prev.x, prev.y, cur.x, cur.y, g, cDark, 4, fade);
      pxLine(ctx, prev.x, prev.y, cur.x, cur.y, g, cMain, 2, fade);
      if (arch === 'vine_slam' && i % 3 === 0) drawGlyph(ctx, 'leaf', cur.x, cur.y, Math.max(2, g * 0.65), pal, u * 5, fade);
      prev = cur;
    }
  } else if (arch === 'lick') {
    const lt = clamp(t / 0.45, 0, 1);
    const fade = 1 - clamp((t - 0.5) / 0.5, 0, 1);
    pxSlash(ctx, dx - 38 * sc, dy + 32 * sc, dx + 28 * sc, dy - 38 * sc, 24 * sc, 11 * sc, g, '#831843', '#f472b6', '#fbcfe8', clamp(lt * 1.3, 0, 1), fade);
  } else if (arch === 'slam' || arch === 'stomp') {
    const pt = easeInCubic(clamp(t / 0.36, 0, 1));
    const fade = 1 - clamp((t - 0.62) / 0.38, 0, 1);
    const swing = lerp(-1.15, 0.25, pt);
    // True beveled pixel warhammer/anvil swinging down cleanly (NO boxy TV monitor!)
    if (t < 0.72) {
      const pivX = dx + 44 * sc;
      const pivY = dy - 18 * sc;
      const len = 68 * sc;
      const hx = pivX - Math.cos(swing) * len;
      const hy = pivY + Math.sin(swing) * len;
      const nx = Math.sin(swing);
      const ny = Math.cos(swing);
      const wFade = pt >= 1 ? (1 - clamp((t - 0.36) / 0.36, 0, 1)) : 1;
      // Steel/wooden handle
      pxLine(ctx, pivX, pivY, hx, hy, g, cDark, 4, wFade);
      pxLine(ctx, pivX, pivY, hx, hy, g, cSec, 2, wFade);
      // Chamfered two-tone warhammer head perpendicular to handle
      const hPts = [
        [hx - nx * 24 * sc - Math.cos(swing) * 10 * sc, hy - ny * 24 * sc + Math.sin(swing) * 10 * sc],
        [hx + nx * 24 * sc - Math.cos(swing) * 10 * sc, hy + ny * 24 * sc + Math.sin(swing) * 10 * sc],
        [hx + nx * 28 * sc + Math.cos(swing) * 14 * sc, hy + ny * 28 * sc - Math.sin(swing) * 14 * sc],
        [hx - nx * 28 * sc + Math.cos(swing) * 14 * sc, hy - ny * 28 * sc - Math.sin(swing) * 14 * sc]
      ];
      pxPoly(ctx, hPts, g, cDark, wFade);
      const iPts = hPts.map(([px, py]) => [lerp(hx, px, 0.76), lerp(hy, py, 0.76)]);
      pxPoly(ctx, iPts, g, cMain, wFade);
      // Bevel metallic glint band across striking face
      pxLine(ctx, hx - nx * 20 * sc, hy - ny * 20 * sc, hx + nx * 20 * sc, hy + ny * 20 * sc, g, cAcc, 2, wFade);
      if (pt < 1) {
        pxLine(ctx, hx - 12 * sc, hy - 38 * sc, hx - 4 * sc, hy - 14 * sc, g, cAcc, 1, 0.8);
        pxLine(ctx, hx + 14 * sc, hy - 42 * sc, hx + 6 * sc, hy - 14 * sc, g, cSec, 1, 0.8);
      }
    }
    if (pt >= 0.85) {
      const it = clamp((t - 0.30) / 0.70, 0, 1);
      pxEllipseRing(ctx, dx, fy, (24 + easeOutCubic(it) * 82) * sc, (10 + easeOutCubic(it) * 30) * sc, g, cDark, 1, fade * 0.88);
      pxEllipseRing(ctx, dx, fy, (18 + easeOutCubic(it) * 70) * sc, (8 + easeOutCubic(it) * 24) * sc, g, cAcc, 1, fade * 0.92);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        pxLine(ctx, dx, fy, dx + Math.cos(a) * it * 68 * sc, fy + Math.sin(a) * it * 24 * sc, g, cDark, 1, fade * 0.82);
      }
    }
  } else {
    // tackle / retreat_dash — high-contrast motion-blur pixel afterimages + dark outline
    const dt = easeOutCubic(clamp(t / 0.36, 0, 1));
    const fade = 1 - clamp((t - 0.48) / 0.42, 0, 1);
    const rev = arch === 'retreat_dash';
    const pStart = rev ? dst : src;
    const pEnd = rev ? src : dst;
    for (let i = 0; i < 4; i++) {
      const u = clamp(dt - i * 0.11, 0, 1);
      const px = lerp(pStart.x, pEnd.x, u);
      const py = lerp(pStart.bodyY, pEnd.bodyY, u) - Math.sin(u * Math.PI) * 22;
      pxRect(ctx, px - 18 * sc - g, py - 12 * sc - g, 36 * sc + g * 2, 24 * sc + g * 2, g, '#1e293b', fade * (0.75 - i * 0.16));
      pxRect(ctx, px - 18 * sc, py - 12 * sc, 36 * sc, 24 * sc, g, i === 0 ? cAcc : cMain, fade * (1 - i * 0.22));
      pxLine(ctx, px - 38 * sc, py + (i - 1.5) * 6, px - 12 * sc, py + (i - 1.5) * 6, g, '#334155', 1, fade * 0.72);
    }
  }
}

function renderSkyEarthFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'quake') {
    const qt = clamp(t / 0.78, 0, 1);
    const fade = 1 - clamp((qt - 0.6) / 0.4, 0, 1);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + fx.angleBias * 0.3;
      const dist = easeOutCubic(qt) * 96 * sc;
      const midX = dx + Math.cos(a) * dist * 0.55 + (rng() - 0.5) * 18;
      const midY = fy + Math.sin(a) * dist * 0.24 + (rng() - 0.5) * 10;
      pxLine(ctx, dx, fy, midX, midY, g, cDark, 3, fade);
      pxLine(ctx, midX, midY, dx + Math.cos(a) * dist, fy + Math.sin(a) * dist * 0.4, g, cMain, 2, fade);
    }
    for (let i = 0; i < 10; i++) {
      const ox = (rng() - 0.5) * 110 * sc;
      const lift = Math.sin(clamp((qt - i * 0.03) * 1.4, 0, 1) * Math.PI) * (46 + rng() * 42) * sc;
      pxRect(ctx, dx + ox, fy - lift - g * 2, g * 2.5, g * 2.5, g, i % 2 === 0 ? cDark : cMain, fade);
    }
  } else if (arch === 'rockfall') {
    for (let i = 0; i < 7; i++) {
      const pt = clamp((t - i * 0.06) / 0.44, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ox = (i - 3) * 20 * sc;
      const ry = lerp(dy - 190 * sc, fy - 4, easeInCubic(pt));
      drawGlyph(ctx, 'meteor', dx + ox, ry, g * 0.95 * sc, pal, pt * 5 + i, 1 - Math.max(0, pt - 0.78) * 4);
    }
  } else if (arch === 'meteor' || arch === 'draco_meteor' || arch === 'star_rain') {
    const isStar = arch === 'star_rain';
    const isDraco = arch === 'draco_meteor';
    const count = isDraco ? 5 : isStar ? 10 : 5;
    for (let i = 0; i < count; i++) {
      // Stagger across 0.04..0.72 with responsive fall curve so comets soar dramatically from t=12% through impact!
      const startAt = isDraco ? (0.02 + i * 0.11) : (i * 0.075);
      const pt = clamp((t - startAt) / (isDraco ? 0.42 : 0.48), 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ex = dx + ((i / Math.max(1, count - 1)) - 0.5) * (isStar ? 132 : 116) * sc;
      const ey = dy + ((i % 3) - 1) * 20 * sc;
      const sideSign = isDraco ? 1 : (fx.angleBias >= 0 ? 1 : -1);
      const sx = ex + (96 + (i % 2) * 32) * sc * sideSign;
      const sy = ey - 160 * sc;
      const q = pt * (0.62 + 0.38 * pt);
      const mx = lerp(sx, ex, q);
      const my = lerp(sy, ey, q);
      const tailX = lerp(sx, mx, 0.25);
      const tailY = lerp(sy, my, 0.25);
      const fade = 1 - Math.max(0, pt - 0.80) * 5;
      // Multi-band blazing comet tail (dark outline -> dragon/primary -> golden/white core)
      pxLine(ctx, tailX, tailY, mx, my, g, cDark, isStar ? 3 : 5, fade * 0.72);
      pxLine(ctx, tailX, tailY, mx, my, g, isDraco ? cSec : cMain, isStar ? 2 : 4, fade * 0.92);
      pxLine(ctx, lerp(tailX, mx, 0.35), lerp(tailY, my, 0.35), mx, my, g, cAcc, 2, fade);
      drawGlyph(ctx, isStar ? 'star' : 'meteor', mx, my, Math.max(2, g * (isStar ? 1.0 : 1.15)), pal, pt * 6 + i, fade);
      if (pt > 0.70) {
        const bt = (pt - 0.70) / 0.30;
        pxEllipseRing(ctx, ex, ey + 14, (14 + bt * 38) * sc, (6 + bt * 14) * sc, g, cMain, 1, 1 - bt);
        pxRect(ctx, ex - g * 2 + (rng() - 0.5) * 32 * bt, ey - bt * 24, g * 2, g * 2, g, cAcc, 1 - bt);
      }
    }
  } else if (arch === 'judgment') {
    const jt = clamp(t / 0.85, 0, 1);
    const fade = 1 - clamp((jt - 0.65) / 0.35, 0, 1);
    const colW = lerp(10, 48, Math.sin(clamp(jt * 1.4, 0, 1) * Math.PI)) * sc;
    pxRect(ctx, dx - colW * 0.5, dy - 220 * sc, colW, 250 * sc, g, cMain, fade * 0.78);
    pxRect(ctx, dx - colW * 0.25, dy - 220 * sc, colW * 0.5, 250 * sc, g, cAcc, fade * 0.95);
    drawGlyph(ctx, 'crown', dx, dy - 120 * sc + easeOutCubic(jt) * 32, g * 1.4 * sc, pal, 0, fade);
    pxEllipseRing(ctx, dx, fy, (24 + jt * 84) * sc, (10 + jt * 32) * sc, g, cAcc, 2, fade);
    pxCross(ctx, dx, dy, 84 * sc * fade, 84 * sc * fade, g * 2, g, cAcc, fade * 0.9);
  } else if (arch === 'gear_grind') {
    const gt = clamp(t / 0.82, 0, 1);
    const fade = 1 - clamp((gt - 0.68) / 0.32, 0, 1);
    drawGlyph(ctx, 'gear', dx - 24 * sc, dy, g * 2.2 * sc, pal, gt * Math.PI * 3.2, fade);
    drawGlyph(ctx, 'gear', dx + 26 * sc, dy - 10 * sc, g * 1.85 * sc, pal, -gt * Math.PI * 4.0, fade);
    pxStar(ctx, dx + 2 * sc, dy - 4 * sc, 24 * sc * Math.abs(Math.sin(gt * 18)), 6 * sc, g, cAcc, gt * 4, fade);
  } else if (arch === 'bomb') {
    const bt = clamp(t / 0.42, 0, 1);
    if (bt < 1) {
      const p = evalTrajectory('arc', fx.src, dst, bt, fx.spec.seed, 0, 1);
      pxDisc(ctx, p.x, p.y, 16 * sc, g, cDark, 1, false);
      pxDisc(ctx, p.x - 4, p.y - 4, 8 * sc, g, cMain, 0.95, false);
      drawGlyph(ctx, 'spark', p.x + 12 * sc, p.y - 16 * sc, g * 0.9, ['#f97316', '#fde047', '#ffffff', '#7f1d1d'], bt * 12, 1);
    } else {
      const et = (t - 0.42) / 0.58;
      renderExplosionCore(ctx, dx, dy, fy, et, g, pal, sc, rng);
    }
  } else if (arch === 'explosion' || arch === 'flare_blitz') {
    renderExplosionCore(ctx, dx, dy, fy, t, g, pal, sc * (arch === 'flare_blitz' ? 1.1 : 1.25), rng);
    if (arch === 'flare_blitz' && t < 0.45) {
      const u = easeOutCubic(t / 0.45);
      const px = lerp(fx.src.x, dx, u);
      const py = lerp(fx.src.bodyY, dy, u);
      drawGlyph(ctx, 'flame', px, py, g * 1.9 * sc, pal, 0, 1);
    }
  } else if (arch === 'sky_dive') {
    const dt = clamp(t / 0.46, 0, 1);
    const px = lerp(dx - 88 * sc, dx, easeInCubic(dt));
    const py = lerp(dy - 210 * sc, dy, easeInCubic(dt));
    if (dt < 1) {
      pxLine(ctx, px - 22, py - 56, px, py, g, cAcc, 3, 0.95);
      pxLine(ctx, px + 16, py - 56, px + 10, py - 10, g, cSec, 2, 0.85);
      drawGlyph(ctx, 'feather', px, py, g * 1.6 * sc, pal, 0.65, 1);
    } else {
      const it = (t - 0.46) / 0.54;
      pxEllipseRing(ctx, dx, fy, (24 + it * 92) * sc, (10 + it * 36) * sc, g, cMain, 2, 1 - it);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        drawGlyph(ctx, 'feather', dx + Math.cos(a) * it * 72 * sc, dy + Math.sin(a) * it * 44 * sc, Math.max(2, g * 0.8), pal, a, 1 - it);
      }
    }
  }
}

function renderExplosionCore(ctx, dx, dy, fy, et, g, pal, sc, rng) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const t = clamp(et, 0, 1);
  const fade = 1 - t;
  const r = (24 + easeOutCubic(t) * 84) * sc;
  pxDitherPool(ctx, dx, fy, r, r * 0.42, g, cDark, cMain, fade * 0.65);
  pxDisc(ctx, dx, dy, r * 0.68, g, cDark, fade * 0.55, true);
  pxDisc(ctx, dx, dy, r * 0.54, g, cMain, fade * 0.85, true);
  pxDisc(ctx, dx, dy, r * 0.34, g, cAcc, fade, false);
  pxEllipseRing(ctx, dx, fy, r * 1.15, r * 0.46, g, cSec, 2, fade);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rng() * 0.2;
    const d = (18 + easeOutCubic(t) * 76) * sc;
    pxRect(ctx, dx + Math.cos(a) * d, dy + Math.sin(a) * d * 0.72, g * 2 * fade + g, g * 2 * fade + g, g, i % 2 === 0 ? cAcc : cMain, fade);
  }
}

function renderProjectileFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const specCount = Number(fx.spec?.count) || 14;
  const count = clamp(
    arch === 'shuriken' ? Math.round(3 + specCount / 14) :
    arch === 'orb' || arch === 'energy_ball' || arch === 'shadow_ball' ? (specCount >= 32 ? 2 : 1) :
    arch === 'volley' ? Math.round(4 + specCount / 8) :
    arch === 'barrage' ? Math.round(6 + specCount / 7) :
    arch === 'feather_dart' ? Math.round(4 + specCount / 9) :
    arch === 'coin_toss' ? Math.round(3 + specCount / 12) :
    arch === 'dice_roll' ? (specCount >= 26 ? 3 : 2) :
    arch === 'copy_prism' ? Math.round(2 + specCount / 14) : Math.round(3 + specCount / 10),
    1, 12
  );

  for (let i = 0; i < count; i++) {
    const delay = i * (count > 5 ? 0.04 : 0.07);
    const dur = count === 1 ? 0.46 : 0.38;
    const u = clamp((t - delay) / dur, 0, 1);
    if (u <= 0 || u >= 1) continue;
    const p = evalTrajectory(fx.spec.trajectory, { x: src.x, y: src.bodyY }, { x: dst.x, y: dst.bodyY }, easeOutCubic(u), fx.spec.seed, i, count);

    // Draw crisp pixel trail behind flying object
    for (let k = 1; k <= 3; k++) {
      const tu = clamp(u - k * 0.07, 0, 1);
      const tp = evalTrajectory(fx.spec.trajectory, { x: src.x, y: src.bodyY }, { x: dst.x, y: dst.bodyY }, easeOutCubic(tu), fx.spec.seed, i, count);
      drawTrailDot(ctx, fx.spec.trail, tp.x, tp.y, g, pal, t, i + k);
    }

    if (arch === 'shuriken') {
      drawGlyph(ctx, 'shuriken', p.x, p.y, g * 1.45 * sc, pal, t * 22 + i, 1);
    } else if (arch === 'feather_dart') {
      const a = Math.atan2(dst.bodyY - src.bodyY, dst.x - src.x);
      drawGlyph(ctx, 'feather', p.x, p.y, g * 1.3 * sc, pal, a + 0.3, 1);
    } else if (arch === 'coin_toss') {
      const flip = Math.abs(Math.sin(t * 24 + i));
      ctx.save();
      drawGlyph(ctx, 'coin', p.x, p.y - Math.sin(u * Math.PI) * 32, g * (0.9 + flip * 0.45) * sc, ['#eab308', '#fef08a', '#ffffff', '#78350f'], 0, 1);
      ctx.restore();
    } else if (arch === 'dice_roll') {
      const face = 1 + ((fx.spec.seed + i + Math.floor(u * 10)) % 6);
      drawPixelDice(ctx, p.x, p.y - Math.sin(u * Math.PI) * 40, g, pal, face, u * Math.PI * 3, 1);
    } else if (arch === 'copy_prism') {
      pxDiamond(ctx, p.x, p.y, 16 * sc, 20 * sc, g, i % 3 === 0 ? '#f472b6' : (i % 3 === 1 ? '#38bdf8' : '#fde047'), 0.95, false);
      pxDiamond(ctx, p.x, p.y, 8 * sc, 10 * sc, g, '#ffffff', 0.95, false);
    } else if (arch === 'shadow_ball') {
      pxDisc(ctx, p.x, p.y, 24 * sc, g, cDark, 1, false);
      pxRing(ctx, p.x, p.y, (22 + Math.sin(t * 20) * 4) * sc, g, cMain, 2, 0.95);
      pxDisc(ctx, p.x, p.y, 11 * sc, g, cSec, 0.95, false);
      pxDot(ctx, p.x - 4, p.y - 4, g, cAcc, 1);
    } else {
      const r = (count === 1 ? 22 : 12) * sc;
      pxDisc(ctx, p.x, p.y, r, g, cDark, 0.85, false);
      pxDisc(ctx, p.x, p.y, r * 0.8, g, cMain, 1, false);
      pxDisc(ctx, p.x, p.y, r * 0.45, g, cAcc, 1, false);
    }
  }
}

function renderWaveVortexFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'surf_wave' || arch === 'flame_wave' || arch === 'sludge_wave') {
    const isJet = arch === 'flame_wave' && fx.spec?.trajectory === 'straight';
    if (isJet) {
      // Concentrated roaring pixel flamethrower stream from attacker to target!
      const jt = easeOutCubic(clamp(t / 0.34, 0, 1));
      const fade = 1 - clamp((t - 0.62) / 0.38, 0, 1);
      const ang = Math.atan2(dy - src.bodyY, dx - src.x);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      const segs = 14;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        if (u > jt) break;
        const sway = Math.sin(u * Math.PI * 5 - t * 24) * (10 + u * 18) * sc;
        const bx = lerp(src.x, dx, u) + nx * sway;
        const by = lerp(src.bodyY, dy, u) + ny * sway;
        const r = (9 + u * 18 + Math.sin(u * 12 + t * 16) * 4) * sc;
        pxDisc(ctx, bx, by, r, g, i % 3 === 0 ? cDark : cMain, fade * 0.85, false);
        pxDisc(ctx, bx, by, r * 0.56, g, i % 2 === 0 ? cSec : cAcc, fade, false);
        if (i % 3 === 1) drawGlyph(ctx, 'flame', bx + nx * (r * 0.9), by + ny * (r * 0.9), Math.max(2, g * 0.72), pal, ang, fade);
      }
      if (jt > 0.82) {
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + t * 7;
          drawGlyph(ctx, 'flame', dx + Math.cos(a) * (24 + t * 34) * sc, dy + Math.sin(a) * (18 + t * 26) * sc, Math.max(2, g * 0.8), pal, 0, fade);
        }
      }
      return;
    }
    const wt = clamp(t / 0.72, 0, 1);
    const fade = 1 - clamp((wt - 0.58) / 0.42, 0, 1);
    const waveX = lerp(src.x, dx + 26 * sc, easeOutCubic(wt));
    const waveW = 92 * sc;
    const crests = 5;
    for (let row = 0; row < 3; row++) {
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        const x = waveX + (u - 0.5) * waveW * (1 + row * 0.25);
        const y = dy + (row - 1) * 16 * sc - Math.abs(Math.sin(u * Math.PI * crests + wt * 8 + row)) * 22 * sc;
        pts.push([x, y]);
      }
      pts.push([waveX + waveW * 0.65, fy + 10]);
      pts.push([waveX - waveW * 0.65, fy + 10]);
      pxPoly(ctx, pts, g, row === 0 ? cDark : row === 1 ? cMain : cSec, fade * (0.85 - row * 0.14));
      for (let i = 0; i < pts.length - 2; i += 2) {
        if (arch === 'flame_wave') drawGlyph(ctx, 'flame', pts[i][0], pts[i][1] - 4, Math.max(2, g * 0.65), pal, 0, fade);
        else pxRect(ctx, pts[i][0], pts[i][1] - g, g * 2, g, g, cAcc, fade);
      }
    }
  } else if (arch === 'whirlpool' || arch === 'fire_spin' || arch === 'tornado') {
    const vt = clamp(t / 0.86, 0, 1);
    const fade = 1 - clamp((vt - 0.62) / 0.38, 0, 1);
    const rings = arch === 'tornado' ? 8 : 5;
    for (let r = 0; r < rings; r++) {
      const frac = r / (rings - 1);
      const radX = (arch === 'tornado' ? lerp(18, 66, frac) : lerp(58, 32, frac)) * sc;
      const radY = radX * 0.34;
      const ry = arch === 'tornado' ? lerp(fy, dy - 64 * sc, frac) : lerp(fy, dy - 18 * sc, frac);
      const col = r % 2 === 0 ? cMain : cSec;
      pxEllipseRing(ctx, dx + Math.sin(vt * 12 + r) * 6, ry, radX, radY, g, col, 2, fade, 5, vt * 16 + r);
    }
    if (arch === 'fire_spin') {
      for (let i = 0; i < 6; i++) {
        const a = vt * 10 + (i / 6) * Math.PI * 2;
        drawGlyph(ctx, 'flame', dx + Math.cos(a) * 48 * sc, dy + Math.sin(a) * 18 * sc, g, pal, 0, fade);
      }
    }
  } else if (arch === 'bubble' || arch === 'splash') {
    const count = arch === 'bubble' ? 12 : 10;
    for (let i = 0; i < count; i++) {
      const pt = clamp((t - i * 0.04) / 0.56, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      if (arch === 'bubble') {
        const p = evalTrajectory(fx.spec.trajectory, { x: src.x, y: src.bodyY }, { x: dst.x, y: dst.bodyY }, pt, fx.spec.seed, i, count);
        drawGlyph(ctx, 'bubble', p.x, p.y - Math.sin(pt * 8 + i) * 10, g * (0.85 + (i % 3) * 0.25) * sc, pal, 0, 1 - Math.max(0, pt - 0.78) * 4);
      } else {
        const a = -Math.PI * (0.08 + (i / (count - 1)) * 0.84);
        const px = dx + Math.cos(a) * pt * 72 * sc;
        const py = dy + Math.sin(a) * pt * 66 * sc + pt * pt * 90 * sc;
        drawGlyph(ctx, 'drop', px, py, g * 0.9 * sc, pal, 0, 1 - pt);
      }
    }
  } else {
    // wing_gust — diagonal sweeping wind ribbons + feathers
    const gt = clamp(t / 0.68, 0, 1);
    const fade = 1 - clamp((gt - 0.56) / 0.44, 0, 1);
    for (let i = 0; i < 4; i++) {
      const oy = (i - 1.5) * 22 * sc;
      const x0 = lerp(dx - 92 * sc, dx + 92 * sc, clamp(gt * 1.4 - i * 0.15, 0, 1));
      pxSlash(ctx, x0 - 46 * sc, dy + oy + 14, x0 + 46 * sc, dy + oy - 14, -12 * sc, 5 * sc, g, cDark, cSec, cAcc, 1, fade);
      drawGlyph(ctx, 'feather', x0, dy + oy, Math.max(2, g * 0.8), pal, gt * 6 + i, fade);
    }
  }
}

function renderFrostBoltFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'frost_shard') {
    for (let i = 0; i < 7; i++) {
      const pt = clamp((t - i * 0.05) / 0.46, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const p = evalTrajectory(fx.spec.trajectory, { x: src.x, y: src.bodyY }, { x: dx, y: dy }, pt, fx.spec.seed, i, 7);
      pxDiamond(ctx, p.x, p.y, 12 * sc, 20 * sc, g, cDark, 0.9, false);
      pxDiamond(ctx, p.x, p.y, 9 * sc, 16 * sc, g, cSec, 1, false);
      pxDiamond(ctx, p.x - 2, p.y - 2, 4 * sc, 8 * sc, g, cAcc, 1, false);
    }
  } else if (arch === 'blizzard') {
    const fade = 1 - clamp((t - 0.65) / 0.35, 0, 1);
    for (let i = 0; i < 16; i++) {
      const u = ((t * 1.9 + i * 0.13) % 1);
      const bx = lerp(dx - 110 * sc, dx + 110 * sc, u);
      const by = dy + ((i / 16) - 0.5) * 116 * sc + u * 28;
      // Dark steel-navy backing under bright ice streaks so Blizzard pops cleanly on white Swiss court!
      pxLine(ctx, bx - 16 * sc, by - 6 * sc, bx + 16 * sc, by + 6 * sc, g, '#1e3a8a', 2, fade * 0.65);
      pxLine(ctx, bx - 16 * sc, by - 6 * sc, bx + 16 * sc, by + 6 * sc, g, i % 2 === 0 ? cAcc : cSec, 1, fade);
      if (i % 3 === 0) drawGlyph(ctx, 'snow', bx, by, Math.max(2, g * 0.72), [cMain, cSec, cAcc, '#1e3a8a'], t * 5 + i, fade);
    }
  } else if (arch === 'bolt' || arch === 'thunder_sky') {
    // Clean electric navy outline + vibrant gold core + blinding white center (ZERO muddy brown ring!)
    const bCount = arch === 'thunder_sky' ? 3 : 2;
    const topY = Math.max(10, dy - 220 * sc);
    const elecDark = '#0f172a';
    for (let b = 0; b < bCount; b++) {
      const bt = clamp((t - b * 0.08) / 0.52, 0, 1);
      if (bt <= 0 || bt >= 1) continue;
      const flicker = Math.sin(bt * 46 + b) > -0.35 ? 1 : 0.42;
      const bx = dx + (b - (bCount - 1) * 0.5) * 32 * sc;
      pxBolt(ctx, bx + (b % 2 === 0 ? -14 : 14), topY, bx, fy - 4, g, cMain, '#ffffff', elecDark, rng, 3, 28 * sc, (1 - bt * 0.45) * flicker);
      if (bt > 0.22) {
        pxBolt(ctx, bx, dy, bx + (b % 2 === 0 ? -52 : 52) * sc, dy + 28 * sc, g, '#38bdf8', '#ffffff', elecDark, rng, 2, 16, (1 - bt) * flicker);
      }
    }
  } else if (arch === 'chain_arc') {
    const ct = clamp(t / 0.62, 0, 1);
    const fade = 1 - clamp((ct - 0.55) / 0.45, 0, 1);
    const mid1 = { x: lerp(src.x, dx, 0.36) + (rng() - 0.5) * 44, y: lerp(src.bodyY, dy, 0.36) - 24 };
    const mid2 = { x: lerp(src.x, dx, 0.72) + (rng() - 0.5) * 44, y: lerp(src.bodyY, dy, 0.72) + 18 };
    pxBolt(ctx, src.x, src.bodyY, mid1.x, mid1.y, g, cMain, cAcc, cDark, rng, 2, 18, fade);
    pxBolt(ctx, mid1.x, mid1.y, mid2.x, mid2.y, g, cMain, cAcc, cDark, rng, 2, 18, fade);
    pxBolt(ctx, mid2.x, mid2.y, dx, dy, g, cMain, cAcc, cDark, rng, 2, 18, fade);
  } else {
    // emp — concentric stepped interference scan rings!
    const et = clamp(t / 0.78, 0, 1);
    const fade = 1 - et;
    for (let i = 0; i < 3; i++) {
      const rt = clamp((et - i * 0.14) / 0.62, 0, 1);
      if (rt <= 0 || rt >= 1) continue;
      const rad = (18 + easeOutCubic(rt) * 86) * sc;
      pxEllipseRing(ctx, dx, dy, rad, rad * 0.68, g, i % 2 === 0 ? cAcc : cMain, 2, 1 - rt, 4, rt * 10);
    }
    drawGlyph(ctx, 'boltRune', dx, dy, g * 1.3 * sc, pal, 0, fade);
  }
}

function renderCosmicPsyFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'psy_spiral' || arch === 'psy_crush') {
    const pt = clamp(t / 0.86, 0, 1);
    const fade = 1 - clamp((pt - 0.68) / 0.32, 0, 1);
    for (let i = 0; i < 4; i++) {
      const rad = (18 + i * 16 + Math.sin(pt * 8 + i) * 6) * sc * (arch === 'psy_crush' ? (1.15 - pt * 0.38) : 1);
      pxEllipseRing(ctx, dx, dy, rad, rad * 0.65, g, i % 2 === 0 ? cMain : cSec, 2, fade, 4, (i & 1 ? -1 : 1) * pt * 12);
    }
    if (arch === 'psy_crush' && pt > 0.28) {
      pxCross(ctx, dx, dy, 66 * sc * fade, 66 * sc * fade, g * 2, g, cAcc, fade);
    }
    drawGlyph(ctx, 'eye', dx, dy, g * 1.15 * sc, pal, 0, fade * 0.9);
  } else if (arch === 'sun_flare' || arch === 'prism_nova') {
    const st = clamp(t / 0.82, 0, 1);
    const fade = 1 - clamp((st - 0.56) / 0.44, 0, 1);
    const rays = arch === 'prism_nova' ? 12 : 8;
    const len = (24 + easeOutCubic(st) * 78) * sc;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + st * (arch === 'prism_nova' ? 1.8 : 0.8);
      const col = arch === 'prism_nova' ? ['#f472b6', '#38bdf8', '#fde047', '#a855f7'][i % 4] : (i % 2 === 0 ? cMain : cAcc);
      pxLine(ctx, dx, dy, dx + Math.cos(a) * len, dy + Math.sin(a) * len * 0.78, g, col, 2, fade);
    }
    pxDisc(ctx, dx, dy, (16 + Math.sin(st * Math.PI) * 14) * sc, g, cAcc, fade, false);
    pxRing(ctx, dx, dy, len * 0.72, g, cSec, 1, fade * 0.85);
  } else if (arch === 'time_warp' || arch === 'roar_time') {
    const tt = clamp(t / 0.9, 0, 1);
    const fade = 1 - clamp((tt - 0.68) / 0.32, 0, 1);
    const rad = (54 + Math.sin(tt * Math.PI) * 16) * sc;
    drawPixelClock(ctx, dx, dy, rad, g, pal, tt * Math.PI * (arch === 'roar_time' ? -6 : 4), tt * Math.PI * 2, fade);
    if (arch === 'roar_time') {
      pxEllipseRing(ctx, dx, fy, (32 + tt * 88) * sc, (14 + tt * 36) * sc, g, cMain, 2, fade, 3, tt * 14);
      pxEllipseRing(ctx, dx, dy, (26 + tt * 74) * sc, (26 + tt * 74) * sc, g, cAcc, 1, fade, 5, -tt * 10);
    }
  } else if (arch === 'spacial_rend') {
    // Dramatic diagonal space-rift crack tearing open across target!
    const rt = clamp(t / 0.88, 0, 1);
    const fade = 1 - clamp((rt - 0.66) / 0.34, 0, 1);
    const open = Math.sin(clamp(rt * 1.45, 0, 1) * Math.PI) * 18 * sc;
    const len = 94 * sc;
    const pts = [];
    const bot = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      const rx = dx + (u - 0.5) * len * 1.4;
      const ry = dy + (u - 0.5) * -len * 0.9 + Math.sin(u * 14 + fx.spec.seed) * 12;
      const w = Math.sin(u * Math.PI) * open;
      pts.push([rx - w * 0.6, ry - w * 0.8]);
      bot.push([rx + w * 0.6, ry + w * 0.8]);
    }
    bot.reverse();
    pxPoly(ctx, pts.concat(bot), g, '#09090b', fade * 0.96);
    for (let i = 0; i < pts.length - 1; i++) {
      pxLine(ctx, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], g, cMain, 2, fade);
      pxLine(ctx, bot[i][0], bot[i][1], bot[i + 1][0], bot[i + 1][1], g, cAcc, 1, fade);
    }
    if (rt > 0.25) {
      for (let i = 0; i < 6; i++) {
        drawGlyph(ctx, 'spark', dx + (rng() - 0.5) * 90 * sc, dy + (rng() - 0.5) * 60 * sc, g * 0.85, pal, rt * 4, fade);
      }
    }
  }
}

function renderStatusMysticFamily(ctx, arch, fx, t, g, rng, pal) {
  const [cMain, cSec, cAcc, cDark] = pal;
  const { src, dst, sc } = fx;
  const dx = dst.x;
  const dy = dst.bodyY;
  const fy = dst.footY;

  if (arch === 'drain') {
    const dt = clamp(t / 0.88, 0, 1);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = clamp((dt - i * 0.06) / 0.52, 0, 1);
      if (u <= 0 || u >= 1) continue;
      const p = quadPt(dx, dy, lerp(dx, src.x, 0.5) + (i % 2 === 0 ? 44 : -44), Math.min(dy, src.bodyY) - 42, src.x, src.bodyY, easeInOutQuad(u));
      pxDisc(ctx, p.x, p.y, 7 * sc, g, cMain, 0.95, false);
      pxDot(ctx, p.x - 1, p.y - 1, g, cAcc, 1);
    }
    pxRing(ctx, dx, dy, (20 + dt * 36) * sc, g, cSec, 1, 1 - dt);
  } else if (arch === 'heal_pulse' || arch === 'aura_burst') {
    const ht = clamp(t / 0.84, 0, 1);
    const fade = 1 - ht;
    const tx = arch === 'heal_pulse' ? src.x : dx;
    const ty = arch === 'heal_pulse' ? src.bodyY : dy;
    pxEllipseRing(ctx, tx, ty, (20 + easeOutCubic(ht) * 78) * sc, (10 + easeOutCubic(ht) * 34) * sc, g, cMain, 2, fade);
    pxEllipseRing(ctx, tx, ty, (14 + easeOutCubic(ht) * 58) * sc, (7 + easeOutCubic(ht) * 24) * sc, g, cAcc, 1, fade);
    for (let i = 0; i < 6; i++) {
      drawGlyph(ctx, arch === 'heal_pulse' ? 'heart' : 'spark', tx + (i - 2.5) * 18 * sc, ty - ht * 46 * sc + (i % 2) * 12, g * 0.9, pal, 0, fade);
    }
  } else if (arch === 'shadow_tendril') {
    const st = clamp(t / 0.82, 0, 1);
    const fade = 1 - clamp((st - 0.6) / 0.4, 0, 1);
    for (let k = 0; k < 4; k++) {
      const side = k % 2 === 0 ? -1 : 1;
      let prev = { x: dx + side * 68 * sc, y: fy + 8 };
      for (let i = 1; i <= 8; i++) {
        const u = i / 8;
        if (u > st * 1.45) break;
        const cur = {
          x: lerp(dx + side * 68 * sc, dx + side * 10, u) + Math.sin(u * 8 + st * 12 + k) * 14,
          y: lerp(fy, dy - 18 * sc, u) - Math.cos(u * 6 + k) * 12
        };
        pxLine(ctx, prev.x, prev.y, cur.x, cur.y, g, cDark, 4, fade);
        pxLine(ctx, prev.x, prev.y, cur.x, cur.y, g, cMain, 2, fade);
        prev = cur;
      }
    }
  } else if (arch === 'ghost_curse' || arch === 'nightmare') {
    const gt = clamp(t / 0.9, 0, 1);
    const fade = 1 - clamp((gt - 0.65) / 0.35, 0, 1);
    const glyph = arch === 'nightmare' ? 'eye' : 'skull';
    for (let i = 0; i < 3; i++) {
      const a = gt * 4.5 + (i * Math.PI * 2) / 3;
      drawGlyph(ctx, glyph, dx + Math.cos(a) * 44 * sc, dy + Math.sin(a) * 22 * sc - gt * 18, g * 1.15 * sc, pal, 0, fade);
    }
    pxEllipseRing(ctx, dx, fy, (32 + Math.sin(gt * 6) * 8) * sc, 16 * sc, g, cMain, 2, fade, 3, gt * 10);
  } else if (arch === 'sonic_wave') {
    const wt = clamp(t / 0.72, 0, 1);
    const ang = Math.atan2(dy - src.bodyY, dx - src.x);
    for (let i = 0; i < 4; i++) {
      const u = clamp((wt - i * 0.12) / 0.56, 0, 1);
      if (u <= 0 || u >= 1) continue;
      const cx = lerp(src.x, dx, u);
      const cy = lerp(src.bodyY, dy, u);
      const rad = (14 + u * 34) * sc;
      for (let s = -4; s <= 4; s++) {
        const a = ang + s * 0.24;
        pxDot(ctx, cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, g * 1.5, i % 2 === 0 ? cAcc : cMain, 1 - u);
      }
    }
  } else if (arch === 'sing_notes') {
    for (let i = 0; i < 6; i++) {
      const pt = clamp((t - i * 0.08) / 0.62, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const p = evalTrajectory('spiral', { x: src.x, y: src.bodyY }, { x: dx, y: dy }, pt, fx.spec.seed, i, 6);
      drawGlyph(ctx, i % 2 === 0 ? 'note' : 'doubleNote', p.x, p.y - Math.sin(pt * 8) * 10, g * 1.05 * sc, pal, 0, 1 - Math.max(0, pt - 0.76) * 4);
    }
  } else if (arch === 'spore_drift' || arch === 'powder') {
    const n = arch === 'powder' ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const pt = clamp((t - (i % 6) * 0.04) / 0.76, 0, 1);
      if (pt <= 0 || pt >= 1) continue;
      const ox = (rng() - 0.5) * 96 * sc + Math.sin(pt * 6 + i) * 14;
      const oy = lerp(-42, 34, pt) * sc + (rng() - 0.5) * 28;
      if (arch === 'powder') {
        pxDot(ctx, dx + ox, dy + oy, g * 1.3, i % 2 === 0 ? cAcc : cMain, 1 - pt * 0.75);
      } else {
        pxDisc(ctx, dx + ox, dy + oy, g * 2.1, g, i % 2 === 0 ? cMain : cSec, (1 - pt * 0.65) * 0.85, false);
        pxDot(ctx, dx + ox - g * 0.5, dy + oy - g * 0.5, g, cAcc, 1 - pt * 0.7);
      }
    }
  } else if (arch === 'web_net') {
    const wt = clamp(t / 0.78, 0, 1);
    const fade = 1 - clamp((wt - 0.66) / 0.34, 0, 1);
    const rad = easeOutCubic(clamp(wt * 1.7, 0, 1)) * 56 * sc;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      pxLine(ctx, dx, dy, dx + Math.cos(a) * rad, dy + Math.sin(a) * rad * 0.82, g, cAcc, 1, fade);
    }
    pxEllipseRing(ctx, dx, dy, rad * 0.45, rad * 0.38, g, cSec, 1, fade);
    pxEllipseRing(ctx, dx, dy, rad * 0.85, rad * 0.72, g, cAcc, 1, fade);
  }
}

function dispatchArchetype(ctx, arch, fx, t, g, rng, pal) {
  switch (arch) {
    case 'beam':
    case 'hyperbeam':
    case 'steel_beam':
    case 'psy_beam':
    case 'dragon_breath':
    case 'water_jet':
    case 'cannon':
    case 'moon_beam':
      return renderBeamFamily(ctx, arch, fx, t, g, rng, pal);
    case 'slash':
    case 'cross_slash':
    case 'claw':
    case 'shadow_claw':
    case 'dragon_claw':
    case 'metal_claw':
    case 'leaf_blade':
    case 'scratch':
    case 'blade_storm':
    case 'petal_storm':
      return renderSlashFamily(ctx, arch, fx, t, g, rng, pal);
    case 'bite':
    case 'fang':
    case 'poison_fang':
      return renderJawFamily(ctx, arch, fx, t, g, rng, pal);
    case 'pierce':
    case 'horn':
    case 'drill':
    case 'lance':
    case 'peck':
      return renderPierceFamily(ctx, arch, fx, t, g, rng, pal);
    case 'punch':
    case 'uppercut':
    case 'kick':
    case 'slam':
    case 'stomp':
    case 'tackle':
    case 'retreat_dash':
    case 'shield_bash':
    case 'tail_whip':
    case 'rollout':
    case 'whip':
    case 'vine_slam':
    case 'lick':
      return renderMeleeFamily(ctx, arch, fx, t, g, rng, pal);
    case 'quake':
    case 'rockfall':
    case 'meteor':
    case 'draco_meteor':
    case 'star_rain':
    case 'judgment':
    case 'bomb':
    case 'explosion':
    case 'flare_blitz':
    case 'sky_dive':
    case 'gear_grind':
      return renderSkyEarthFamily(ctx, arch, fx, t, g, rng, pal);
    case 'orb':
    case 'energy_ball':
    case 'shadow_ball':
    case 'volley':
    case 'barrage':
    case 'shuriken':
    case 'feather_dart':
    case 'coin_toss':
    case 'dice_roll':
    case 'copy_prism':
      return renderProjectileFamily(ctx, arch, fx, t, g, rng, pal);
    case 'surf_wave':
    case 'whirlpool':
    case 'bubble':
    case 'splash':
    case 'flame_wave':
    case 'fire_spin':
    case 'sludge_wave':
    case 'wing_gust':
    case 'tornado':
      return renderWaveVortexFamily(ctx, arch, fx, t, g, rng, pal);
    case 'frost_shard':
    case 'blizzard':
    case 'bolt':
    case 'thunder_sky':
    case 'chain_arc':
    case 'emp':
      return renderFrostBoltFamily(ctx, arch, fx, t, g, rng, pal);
    case 'psy_spiral':
    case 'psy_crush':
    case 'sun_flare':
    case 'prism_nova':
    case 'time_warp':
    case 'roar_time':
    case 'spacial_rend':
      return renderCosmicPsyFamily(ctx, arch, fx, t, g, rng, pal);
    case 'drain':
    case 'heal_pulse':
    case 'aura_burst':
    case 'shadow_tendril':
    case 'ghost_curse':
    case 'nightmare':
    case 'sonic_wave':
    case 'sing_notes':
    case 'spore_drift':
    case 'powder':
    case 'web_net':
      return renderStatusMysticFamily(ctx, arch, fx, t, g, rng, pal);
    default:
      return renderProjectileFamily(ctx, 'volley', fx, t, g, rng, pal);
  }
}

// ---------------------------------------------------------------------------
// Exported Attack Builder & Renderer
// ---------------------------------------------------------------------------

export function buildPixelAttackEffect(ev = {}, src = { x: 0, y: 0 }, dst = { x: 0, y: 0 }, benchPoints = [], targetCtx = {}, startMs = 0, animScale = 1, moveSpec = null) {
  const dmg = Math.max(0, Number(ev.damage) || 0);
  const isKo = Boolean(ev.isKo || targetCtx?.isKo);
  const element = normType(ev.energyType || moveSpec?.type || 'colorless');
  const moveName = ev.moveName || ev.name || moveSpec?.name || '';
  const spec = moveSpec && moveSpec.archetype ? moveSpec : resolveMoveVfxSpec(moveName, element, dmg, isKo);

  const tCtx = {
    heightM: Number(targetCtx?.heightM) || 1.2,
    effectiveHeightM: Number(targetCtx?.effectiveHeightM) || Number(targetCtx?.heightM) || 1.2,
    widthPx: Number(targetCtx?.widthPx || dst.w) || 96,
    heightPx: Number(targetCtx?.heightPx || dst.h) || 132,
    bodyWidthPx: Number(targetCtx?.bodyWidthPx || dst.bodyWidthPx) || 0,
    bodyHeightPx: Number(targetCtx?.bodyHeightPx || dst.bodyHeightPx) || 0,
    fullWidthPx: Number(targetCtx?.fullWidthPx || dst.fullWidthPx) || 0,
    fullHeightPx: Number(targetCtx?.fullHeightPx || dst.fullHeightPx) || 0,
    headTopY: Number.isFinite(targetCtx?.headTopY) ? targetCtx.headTopY : dst.headTopY,
    feetY: Number.isFinite(targetCtx?.feetY) ? targetCtx.feetY : dst.feetY,
    radiusPx: Number(targetCtx?.radiusPx || dst.radiusPx) || 0,
    aspect: Number(targetCtx?.aspect || dst.aspect) || 0,
    isFlying: Boolean(targetCtx?.isFlying),
    flyingLiftPx: Number(targetCtx?.flyingLiftPx) || 0,
    targetType: normType(targetCtx?.targetType || 'colorless'),
    isWeakness: Boolean(targetCtx?.isWeakness || ev.isWeakness),
    isResist: Boolean(targetCtx?.isResist || ev.isResist),
    isShielded: Boolean(targetCtx?.isShielded || ev.isShielded),
    isBench: Boolean(targetCtx?.isBench || ev.isBench),
    isEx: Boolean(targetCtx?.isEx || ev.isEx),
    isMega: Boolean(targetCtx?.isMega || ev.isMega),
    isKo,
    hpRatio: targetCtx?.hpRatio ?? 1,
    targetName: targetCtx?.targetName || '',
    targetSlug: targetCtx?.targetSlug || '',
    appliedStatus: targetCtx?.appliedStatus || ev.appliedStatus || ''
  };

  // Scale dynamically by live rendered model footprint (or physical height fallback)!
  const liveRad = tCtx.radiusPx || (Math.max(tCtx.bodyWidthPx, tCtx.bodyHeightPx) * 0.5);
  const hM = Math.max(0.10, tCtx.effectiveHeightM || tCtx.heightM);
  const enemySizeMul = liveRad > 0
    ? clamp(liveRad / 46, 0.44, 2.25)
    : (hM < 0.45 ? 0.56 : (hM < 0.65 ? 0.78 : (hM > 2.2 || tCtx.isMega ? 1.30 : (hM > 1.6 ? 1.12 : 0.98))));
  const dmgMul = clamp(0.86 + Math.min(200, dmg) / 220, 0.86, 1.34);
  const sc = clamp(enemySizeMul * dmgMul + (isKo ? 0.12 : 0) + (tCtx.isEx ? 0.06 : 0), 0.44, 2.40);

  const alreadyLifted = Boolean(dst._lifted || tCtx.bodyHeightPx > 0 || Number.isFinite(tCtx.headTopY));
  const liftPx = alreadyLifted ? 0 : (tCtx.isFlying ? (tCtx.flyingLiftPx > 0 ? tCtx.flyingLiftPx : clamp(tCtx.heightPx * 0.22, 18, 42)) : 0);
  const footY = Number.isFinite(dst.footY) ? dst.footY : (Number.isFinite(tCtx.feetY) ? tCtx.feetY : (dst.y + tCtx.heightPx * 0.28));
  const bodyY = (dst.bodyY ?? (dst.y - (alreadyLifted ? 0 : tCtx.heightPx * 0.06))) - liftPx;
  const srcMouthX = src.x + (Number(src.mouthOffsetX) || 0);
  const srcBodyY = (src.bodyY ?? (src.y - (src.mouthOffsetY !== undefined ? -src.mouthOffsetY : (src.h || 120) * 0.06)));

  const baseMs = Math.max(820, Math.min(1850, (940 + dmg * 4.5) * (spec.durationMul || 1) * (isKo ? 1.15 : 1)));
  const duration = Math.round(baseMs * clamp(animScale || 1, 0.2, 3));
  const impactFrac = SKY_ORIGIN_ARCHETYPES.has(spec.archetype) ? 0.34 : (spec.archetype === 'beam' || spec.archetype === 'hyperbeam' ? 0.24 : 0.30);
  const hitstopMs = Math.round((tCtx.isWeakness ? 95 : 50) * clamp(spec.hitstop || 1, 0.5, 2.5));
  const seed = (spec.seed >>> 0) || hashStr(`${moveName}|${element}`);
  const angleBias = ((seed % 360) / 180 - 1) * 0.55;

  return {
    kind: 'attack',
    element,
    spec,
    src: { ...src, x: srcMouthX, bodyY: srcBodyY },
    dst: { ...dst, bodyY, footY },
    benchPoints: Array.isArray(benchPoints) ? benchPoints : [],
    targetCtx: tCtx,
    damage: dmg,
    isKo,
    appliedStatus: tCtx.appliedStatus,
    sc,
    startMs,
    duration,
    impactFrac,
    impactDelayMs: Math.round(duration * impactFrac),
    hitstopMs,
    seed,
    angleBias,
    reaction: resolveElementReaction(element, tCtx.targetType, spec.archetype),
    hasVfx3d: Boolean(ev._hasVfx3d || targetCtx?.hasVfx3d)
  };
}

export function renderPixelAttackEffect(ctx, fx, elapsedMs) {
  if (!fx || elapsedMs < 0 || elapsedMs > fx.duration) return;
  const rawT = clamp(elapsedMs / Math.max(1, fx.duration), 0, 1);
  // Crisp micro-hitstop freeze right at impact for weighty tactile punch!
  const hitDur = clamp((fx.hitstopMs || 50) / Math.max(1, fx.duration), 0, 0.11);
  let t = rawT;
  if (rawT > fx.impactFrac && rawT < fx.impactFrac + hitDur) {
    t = fx.impactFrac + 0.002;
  } else if (rawT >= fx.impactFrac + hitDur) {
    t = fx.impactFrac + (rawT - fx.impactFrac - hitDur) * ((1 - fx.impactFrac) / Math.max(0.05, 1 - fx.impactFrac - hitDur));
  }
  t = clamp(t, 0, 1);

  const rawG = clamp(Math.round(fx.spec?.pixelSize || 3), 2, 5);
  const g = (fx.targetCtx?.widthPx || 96) < 76 ? clamp(rawG - 1, 2, 4) : rawG;
  const pal = pickPalette(fx.spec, fx.element);
  const rng = mulberry32(fx.seed);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // DPR-safe logical viewport dimensions so edge flashes & mood bands stay crisp at 1x/2x/3x DPR!
  const mat = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  const sxT = mat && mat.a > 0 ? mat.a : 1;
  const syT = mat && mat.d > 0 ? mat.d : 1;
  const w = ctx.canvas ? ctx.canvas.width / sxT : 1280;
  const h = ctx.canvas ? ctx.canvas.height / syT : 720;

  const vpScale = clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);

  // Crisp 55ms Swiss high-contrast impact edge-flash on heavy blows (>=120 or KO)
  // (corner bracket strobe + thin diagonal cut ticks — NO blinding full-screen whiteout!)
  if ((fx.damage >= 120 || fx.isKo) && elapsedMs >= fx.impactDelayMs && elapsedMs <= fx.impactDelayMs + 55) {
    const ef = Math.sin(((elapsedMs - fx.impactDelayMs) / 55) * Math.PI);
    const pad = Math.round(12 * vpScale);
    const arm = Math.round((44 + ef * 28) * vpScale);
    const tickC = fx.isKo ? '#dc2626' : '#fde047';
    const rimW = Math.max(2, Math.round(3 * vpScale));
    const coreW = Math.max(1, Math.round(2 * vpScale));
    pxLine(ctx, pad, pad, pad + arm, pad, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, pad, pad, pad, pad + arm, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, w - pad, pad, w - pad - arm, pad, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, w - pad, pad, w - pad, pad + arm, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, pad, h - pad, pad + arm, h - pad, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, pad, h - pad, pad, h - pad - arm, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, w - pad, h - pad, w - pad - arm, h - pad, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, w - pad, h - pad, w - pad, h - pad - arm, g, '#0f172a', rimW, 0.92);
    pxLine(ctx, pad, pad, pad + arm, pad, g, tickC, coreW, 1);
    pxLine(ctx, pad, pad, pad, pad + arm, g, tickC, coreW, 1);
    pxLine(ctx, w - pad, pad, w - pad - arm, pad, g, tickC, coreW, 1);
    pxLine(ctx, w - pad, pad, w - pad, pad + arm, g, tickC, coreW, 1);
    pxLine(ctx, pad, h - pad, pad + arm, h - pad, g, tickC, coreW, 1);
    pxLine(ctx, pad, h - pad, pad, h - pad - arm, g, tickC, coreW, 1);
    pxLine(ctx, w - pad, h - pad, w - pad - arm, h - pad, g, tickC, coreW, 1);
    pxLine(ctx, w - pad, h - pad, w - pad, h - pad - arm, g, tickC, coreW, 1);
    // Thin diagonal corner cut ticks framing the impact
    const d0 = Math.round(20 * vpScale);
    const d1 = Math.round(56 * vpScale);
    const d2 = Math.round(68 * vpScale);
    const cutW = Math.max(1, Math.round(vpScale));
    pxLine(ctx, d0, d1, d2, d0, g, '#ffffff', cutW, ef);
    pxLine(ctx, w - d0, d1, w - d2, d0, g, '#ffffff', cutW, ef);
    pxLine(ctx, d0, h - d1, d2, h - d0, g, tickC, cutW, ef);
    pxLine(ctx, w - d0, h - d1, w - d2, h - d0, g, tickC, cutW, ef);
  }

  // When Three.js 3D VFX prop + particle engine is active, keep Canvas2D razor-lean:
  // subtle crisp impact hit-flash, weakness glint, bench crosshair tick, and status glyph
  // (no doubled particle/beam confetti cluttering the sculpted 3D models!).
  if (fx.hasVfx3d) {
    const it = clamp((t - fx.impactFrac) / Math.max(0.16, 1 - fx.impactFrac), 0, 1);
    const hasLiveRad = (fx.targetCtx?.radiusPx || 0) > 0;
    const leanSc = clamp(hasLiveRad ? fx.sc : fx.sc * vpScale, 0.52, 2.35);
    if (it > 0 && it < 0.36) {
      const sf = Math.sin((it / 0.36) * Math.PI);
      pxStar(ctx, fx.dst.x, fx.dst.bodyY, 32 * leanSc * sf, 6 * leanSc * sf, g, '#ffffff', 0, sf * 0.92);
      if (fx.targetCtx?.isWeakness) {
        const len = 46 * leanSc * sf;
        const wkW = Math.max(1, Math.round(vpScale));
        pxLine(ctx, fx.dst.x - len, fx.dst.bodyY - len * 0.7, fx.dst.x + len, fx.dst.bodyY + len * 0.7, g, '#fde047', wkW, sf);
        pxLine(ctx, fx.dst.x + len, fx.dst.bodyY - len * 0.7, fx.dst.x - len, fx.dst.bodyY + len * 0.7, g, '#dc2626', wkW, sf);
      }
    }
    const st = fx.targetCtx?.appliedStatus || fx.appliedStatus;
    if (st && it > 0.06 && it < 0.96) {
      drawPixelStatusGlyph(ctx, st, fx.dst.x + 36 * leanSc, fx.dst.bodyY - 24 * leanSc - it * 14 * vpScale, it * 3.0, clamp(leanSc, 0.65, 1.75));
    }
    ctx.restore();
    return;
  }

  drawMoodBackdrop(ctx, fx.spec?.mood, fx.dst.x, fx.dst.bodyY, w, h, t, g, pal);

  drawEnemyAdaptivePre(ctx, fx, t, g);

  // Subtle anticipation charge sparkle on attacker
  if (t < 0.22) {
    const ct = Math.sin((t / 0.22) * Math.PI);
    pxStar(ctx, fx.src.x, fx.src.bodyY, 22 * fx.sc * ct, 6 * fx.sc * ct, g, pal[2], t * 5, 0.92);
  }

  dispatchArchetype(ctx, fx.spec?.archetype || 'volley', fx, t, g, rng, pal);

  // Secondary impact flare layer (crisp & luminous — leaves 3D voxel Pokémon legible!)
  if (t >= fx.impactFrac) {
    const it = clamp((t - fx.impactFrac) / Math.max(0.16, 1 - fx.impactFrac), 0, 1);
    drawImpactVariant(ctx, fx.spec?.impact || 'burst', fx.dst.x, fx.dst.bodyY, fx.dst.footY, it, g, pal, fx.sc, rng);
  }

  drawEnemyAdaptivePost(ctx, fx, t, g, rng);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Energy, Heal, Evolve, KO & Floating Pixel Numbers
// ---------------------------------------------------------------------------

export function buildPixelEnergyEffect(src, dst, energyType = 'colorless', startMs = 0, animScale = 1) {
  const type = normType(energyType);
  return {
    kind: 'energy',
    type,
    pal: TYPE_PALETTES[type] || TYPE_PALETTES.colorless,
    src,
    dst,
    startMs,
    duration: Math.round(720 * clamp(animScale || 1, 0.2, 3)),
    seed: hashStr(`energy|${type}`)
  };
}

export function renderPixelEnergyEffect(ctx, fx, elapsedMs) {
  if (!fx || elapsedMs < 0 || elapsedMs > fx.duration) return;
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const g = 3;
  const [cMain, cSec, cAcc, cDark] = fx.pal;
  const { src, dst } = fx;
  const travel = 0.56;
  const cx = lerp(src.x, dst.x, 0.5) + (src.x > dst.x ? 48 : -48);
  const cy = Math.min(src.y, dst.y) - 96;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (t < travel + 0.14) {
    const u = easeInOutQuad(clamp(t / travel, 0, 1));
    const fade = t > travel ? 1 - (t - travel) / 0.14 : 1;
    let prev = src;
    for (let i = 1; i <= 10; i++) {
      const s = (i / 10) * u;
      const p = quadPt(src.x, src.y, cx, cy, dst.x, dst.y, s);
      pxLine(ctx, prev.x, prev.y, p.x, p.y, g, cDark, 3, fade * 0.65);
      pxLine(ctx, prev.x, prev.y, p.x, p.y, g, cMain, 2, fade);
      prev = p;
    }
    if (t <= travel) {
      const head = quadPt(src.x, src.y, cx, cy, dst.x, dst.y, u);
      pxDiamond(ctx, head.x, head.y, 16, 16, g, cDark, 0.9, false);
      pxDiamond(ctx, head.x, head.y, 12, 12, g, cMain, 1, false);
      pxDiamond(ctx, head.x, head.y, 6, 6, g, cAcc, 1, false);
    }
  }
  if (t >= travel) {
    const bt = clamp((t - travel) / (1 - travel), 0, 1);
    const fade = 1 - bt;
    pxEllipseRing(ctx, dst.x, dst.y + 18, 22 + easeOutCubic(bt) * 56, 10 + easeOutCubic(bt) * 24, g, cMain, 2, fade);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + bt * 1.4;
      const r = easeOutCubic(bt) * 52;
      drawGlyph(ctx, 'spark', dst.x + Math.cos(a) * r, dst.y + Math.sin(a) * r * 0.72, 2, [cMain, cSec, cAcc, cDark], 0, fade);
    }
  }
  ctx.restore();
}

export function buildPixelHealEffect(dst, startMs = 0, animScale = 1) {
  return {
    kind: 'heal',
    dst,
    startMs,
    duration: Math.round(920 * clamp(animScale || 1, 0.2, 3)),
    pal: ['#22c55e', '#86efac', '#dcfce7', '#14532d'],
    seed: hashStr('heal')
  };
}

export function renderPixelHealEffect(ctx, fx, elapsedMs) {
  if (!fx || elapsedMs < 0 || elapsedMs > fx.duration) return;
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const g = 3;
  const { dst, pal } = fx;
  const rng = mulberry32(fx.seed);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const fade = 1 - clamp((t - 0.65) / 0.35, 0, 1);
  pxEllipseRing(ctx, dst.x, dst.y + 22, 24 + easeOutCubic(t) * 62, 10 + easeOutCubic(t) * 24, g, pal[0], 2, fade);
  pxEllipseRing(ctx, dst.x, dst.y + 22, 14 + easeOutCubic(t) * 44, 6 + easeOutCubic(t) * 16, g, pal[2], 1, fade);
  for (let i = 0; i < 9; i++) {
    const pt = clamp((t - i * 0.05) / 0.65, 0, 1);
    if (pt <= 0 || pt >= 1) continue;
    const ox = (rng() - 0.5) * 86;
    const oy = 18 - easeOutCubic(pt) * (62 + rng() * 54);
    const a = pt < 0.2 ? pt / 0.2 : 1 - (pt - 0.2) / 0.8;
    drawGlyph(ctx, i % 3 === 0 ? 'spark' : 'heart', dst.x + ox, dst.y + oy, g, pal, 0, a);
  }
  ctx.restore();
}

export function buildPixelEvolveEffect(dst, startMs = 0, animScale = 1) {
  return {
    kind: 'evolve',
    dst,
    startMs,
    duration: Math.round(980 * clamp(animScale || 1, 0.2, 3)),
    pal: ['#2563eb', '#93c5fd', '#fef08a', '#1e3a8a'],
    seed: hashStr('evolve')
  };
}

export function renderPixelEvolveEffect(ctx, fx, elapsedMs) {
  if (!fx || elapsedMs < 0 || elapsedMs > fx.duration) return;
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const g = 3;
  const { dst, pal } = fx;
  const [cMain, cSec, cAcc, cDark] = pal;
  const alpha = t < 0.16 ? t / 0.16 : (t > 0.74 ? (1 - t) / 0.26 : 1);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  // Twin rising double-helix pixel stardust ribbons + golden halo (ZERO opaque rectangle!)
  const maxH = 155 * easeOutCubic(clamp(t * 1.35, 0, 1));
  for (let strand = 0; strand < 2; strand++) {
    const phase = strand * Math.PI + t * Math.PI * 5;
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const py = dst.y + 24 - u * maxH;
      const ang = phase + u * Math.PI * 3.2;
      const px = dst.x + Math.cos(ang) * lerp(48, 22, u);
      const col = i % 3 === 0 ? cAcc : (strand === 0 ? cSec : cMain);
      pxDot(ctx, px, py, g, cDark, alpha * 0.55);
      pxRect(ctx, px, py, g * 1.2, g * 1.2, g, col, alpha * (1 - u * 0.25));
    }
  }
  pxEllipseRing(ctx, dst.x, dst.y + 26, 26 + easeOutCubic(t) * 62, 10 + easeOutCubic(t) * 24, g, cDark, 2, alpha * 0.65);
  pxEllipseRing(ctx, dst.x, dst.y + 26, 24 + easeOutCubic(t) * 58, 9 + easeOutCubic(t) * 22, g, cAcc, 1, alpha);
  pxEllipseRing(ctx, dst.x, dst.y - 24 - t * 48, 36 * (1 - t * 0.3), 12 * (1 - t * 0.3), g, cSec, 1, alpha * 0.9);
  for (let i = 0; i < 8; i++) {
    const pt = clamp((t - i * 0.05) / 0.65, 0, 1);
    if (pt <= 0 || pt >= 1) continue;
    const a = (i / 8) * Math.PI * 2 + pt * 5;
    drawGlyph(ctx, 'spark', dst.x + Math.cos(a) * 44, dst.y + 20 - pt * 135, 2, [cMain, cSec, cAcc, cDark], 0, 1 - pt);
  }
  drawGlyph(ctx, 'crown', dst.x, dst.y - 72 - Math.sin(t * Math.PI) * 14, 3, ['#eab308', '#fef08a', '#ffffff', '#78350f'], 0, alpha);
  ctx.restore();
}

export function buildPixelKoEffect(src, discardDst, targetCtx = {}, startMs = 0, animScale = 1) {
  return {
    kind: 'ko',
    src,
    discardDst,
    targetCtx: targetCtx || {},
    startMs,
    duration: Math.round(900 * clamp(animScale || 1, 0.2, 3)),
    seed: hashStr(`ko|${targetCtx?.targetSlug || ''}`)
  };
}

export function renderPixelKoEffect(ctx, fx, elapsedMs) {
  if (!fx || elapsedMs < 0 || elapsedMs > fx.duration) return;
  const t = clamp(elapsedMs / fx.duration, 0, 1);
  const g = 3;
  const { src, discardDst } = fx;
  const pal = ['#dc2626', '#fca5a5', '#fef9c3', '#0f172a'];
  const rng = mulberry32(fx.seed);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Target pixel shatter + expanding KO shock rings
  const bt = clamp(t / 0.58, 0, 1);
  if (bt < 1) {
    const fade = 1 - bt;
    pxEllipseRing(ctx, src.x, src.y + 18, 22 + easeOutCubic(bt) * 86, 10 + easeOutCubic(bt) * 38, g, pal[0], 2, fade);
    pxRing(ctx, src.x, src.y, 14 + easeOutCubic(bt) * 64, g, pal[2], 1, fade);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rng() * 0.2;
      const d = easeOutCubic(bt) * (44 + rng() * 44);
      pxRect(ctx, src.x + Math.cos(a) * d, src.y + Math.sin(a) * d * 0.72 - bt * 24, g * 2 * fade + g, g * 2 * fade + g, g, i % 2 === 0 ? pal[0] : pal[2], fade);
    }
    drawPixelText(ctx, 'KO!', src.x, src.y - 26 - easeOutCubic(bt) * 28, g, '#fef08a', '#0f172a', '#ffffff', fade);
  }

  // Pixel Pokéball recall beam flying into Discard pile
  if (t >= 0.14) {
    const ct = easeInOutQuad(clamp((t - 0.14) / 0.82, 0, 1));
    const ctrlX = lerp(src.x, discardDst.x, 0.5);
    const ctrlY = Math.max(40, Math.min(src.y, discardDst.y) - 68);
    const head = quadPt(src.x, src.y, ctrlX, ctrlY, discardDst.x, discardDst.y, ct);
    const alpha = ct > 0.84 ? (1 - ct) / 0.16 : 1;
    let prev = src;
    for (let i = 1; i <= 10; i++) {
      const p = quadPt(src.x, src.y, ctrlX, ctrlY, discardDst.x, discardDst.y, (i / 10) * ct);
      pxLine(ctx, prev.x, prev.y, p.x, p.y, g, pal[3], 3, alpha * 0.7);
      pxLine(ctx, prev.x, prev.y, p.x, p.y, g, pal[0], 2, alpha);
      prev = p;
    }
    drawGlyph(ctx, 'pokeball', head.x, head.y, g, ['#dc2626', '#cbd5e1', '#ffffff', '#0f172a'], ct * Math.PI * 3, alpha);
  }
  ctx.restore();
}

export function buildPixelFloatingNumber(x, y, text, tone = 'damage', startMs = 0, delayMs = 0, magnitude = 60, animScale = 1, opts = {}) {
  // Anchor cleanly at headTopY - 12 when provided so numerals never bury heads or float off tiny Pokémon!
  const anchorY = Number.isFinite(opts?.headTopY) ? Math.max(18, opts.headTopY - 12) : Math.max(18, y);
  return {
    x,
    y: anchorY,
    text: String(text || ''),
    tone: tone === 'heal' ? 'heal' : 'damage',
    startMs: startMs + (delayMs || 0),
    duration: Math.round(980 * clamp(animScale || 1, 0.2, 3)),
    magnitude: Number(magnitude) || 0,
    isWeakness: Boolean(opts?.isWeakness),
    isResist: Boolean(opts?.isResist),
    isShielded: Boolean(opts?.isShielded),
    isKo: Boolean(opts?.isKo),
    isCrit: Boolean(opts?.isCrit),
    pixelSize: Number(opts?.pixelSize) || 0
  };
}

export function renderPixelFloatingNumber(ctx, fn, elapsedMs) {
  if (!fn || elapsedMs < 0 || elapsedMs > fn.duration) return;
  const t = clamp(elapsedMs / fn.duration, 0, 1);
  const scale = t < 0.16
    ? lerp(0.7, 1.24, easeOutBack(t / 0.16))
    : (t < 0.34 ? lerp(1.24, 1.0, easeOutCubic((t - 0.16) / 0.18)) : 1.0);
  const yOff = -easeOutCubic(t) * 52;
  const alpha = t < 0.76 ? 1 : (1 - t) / 0.24;
  // Crisp compact arcade scale so the 3D Pokémon stays completely visible!
  const baseG = fn.pixelSize > 0
    ? Math.min(3, fn.pixelSize)
    : (fn.tone === 'heal' ? 2 : (fn.magnitude >= 100 || fn.isWeakness || fn.isKo ? 3 : 2));
  const g = Math.max(2, Math.round(baseG * (scale > 1.15 ? 1.15 : 1)));

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = clamp(alpha, 0, 1);

  const cx = snap(fn.x, g);
  const cy = snap(Math.max(18, fn.y + yOff), g);

  // Sleek thin underline accent instead of giant billboard rectangle slab
  const txtW = fn.text.length * 6 * g;
  const accent = fn.tone === 'heal' ? '#16a34a' : (fn.isResist || fn.isShielded ? '#64748b' : '#dc2626');
  pxRect(ctx, cx - txtW * 0.5, cy + g * 5, txtW, g * 1.4, g, '#0f172a', 0.92);
  pxRect(ctx, cx - txtW * 0.5, cy + g * 4, txtW, g, g, accent, 0.98);

  const fill = fn.tone === 'heal' ? '#4ade80' : (fn.isResist || fn.isShielded ? '#cbd5e1' : '#fde047');
  drawPixelText(ctx, fn.text, cx, cy, g, fill, '#0f172a', '#fef9c3', 1);

  // TCG Pocket weakness rule is +20 (NOT ×2!), or shield icon for guarded/resisted
  if (fn.isWeakness) {
    drawPixelText(ctx, '+20', cx + txtW * 0.5 + g * 10, cy - g * 3, 2, '#fef08a', '#b91c1c', '#ffffff', 1);
  } else if (fn.isShielded || fn.isResist) {
    drawGlyph(ctx, 'shieldHex', cx - txtW * 0.5 - g * 5, cy, 2, ['#38bdf8', '#e0f2fe', '#ffffff', '#0f172a'], 0, 1);
  }
  ctx.restore();
}
