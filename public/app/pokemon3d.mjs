// Pocket Lab Real-Time 3D Pokémon Engine
// Bundled Cobblemon voxel rigs only — no external GIF or GLB model fallbacks.
// Uses lazy dynamic import() of 'three' via importmap so Node tests and offline mode never break.

const DEG = Math.PI / 180;
const COBBLEMON_ASSET_BASE = 'assets/cobblemon/';

let threeBundlePromise = null;

// Module-level caches (shared across re-renders & modal opens; never dispose cached textures in destroy())
const cobblemonJsonCache = new Map();  // jsonUrl -> Promise<compiledData | null>
const cobblemonTexCache = new Map();   // texUrl -> Promise<THREE.Texture | null>
const cobblemonReliefCache = typeof WeakMap === 'function' ? new WeakMap() : null;
let cachedSleepZTex = null;

function createPixelMicroReliefMaps(THREE, baseTex) {
  if (!hasBrowserDom() || !THREE || !baseTex || !baseTex.image) return null;
  if (cobblemonReliefCache && cobblemonReliefCache.has(baseTex)) {
    return cobblemonReliefCache.get(baseTex);
  }
  try {
    const img = baseTex.image;
    const iw = Number(img.naturalWidth || img.width || 0);
    const ih = Number(img.naturalHeight || img.height || 0);
    if (iw < 4 || ih < 4 || typeof document.createElement !== 'function') return null;

    const srcCv = document.createElement('canvas');
    srcCv.width = iw;
    srcCv.height = ih;
    const sctx = srcCv.getContext('2d', { willReadFrequently: true });
    if (!sctx) return null;
    sctx.drawImage(img, 0, 0, iw, ih);
    const srcData = sctx.getImageData(0, 0, iw, ih).data;

    const scale = (iw <= 96 && ih <= 96) ? 3 : 2;
    const rw = iw * scale;
    const rh = ih * scale;
    const bumpCv = document.createElement('canvas');
    bumpCv.width = rw;
    bumpCv.height = rh;
    const roughCv = document.createElement('canvas');
    roughCv.width = rw;
    roughCv.height = rh;
    const bctx = bumpCv.getContext('2d');
    const rctx = roughCv.getContext('2d');
    if (!bctx || !rctx) return null;

    const bumpImg = bctx.createImageData(rw, rh);
    const roughImg = rctx.createImageData(rw, rh);
    const bOut = bumpImg.data;
    const rOut = roughImg.data;

    const lumAt = (x, y) => {
      const cx = x < 0 ? 0 : (x >= iw ? iw - 1 : x);
      const cy = y < 0 ? 0 : (y >= ih ? ih - 1 : y);
      const idx = (cy * iw + cx) * 4;
      if (srcData[idx + 3] < 20) return -1;
      return srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114;
    };

    const colorDiffAt = (x1, y1, x2, y2) => {
      const cx2 = x2 < 0 ? 0 : (x2 >= iw ? iw - 1 : x2);
      const cy2 = y2 < 0 ? 0 : (y2 >= ih ? ih - 1 : y2);
      const i1 = (y1 * iw + x1) * 4;
      const i2 = (cy2 * iw + cx2) * 4;
      if (srcData[i2 + 3] < 20) return 90;
      return (
        Math.abs(srcData[i1] - srcData[i2]) +
        Math.abs(srcData[i1 + 1] - srcData[i2 + 1]) +
        Math.abs(srcData[i1 + 2] - srcData[i2 + 2])
      ) * 0.333;
    };

    for (let y = 0; y < ih; y++) {
      for (let x = 0; x < iw; x++) {
        const lum = lumAt(x, y);
        const dl = colorDiffAt(x, y, x - 1, y);
        const dr = colorDiffAt(x, y, x + 1, y);
        const dt = colorDiffAt(x, y, x, y - 1);
        const db = colorDiffAt(x, y, x, y + 1);
        const baseL = lum < 0 ? 128 : lum;

        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const oy = y * scale + sy;
            const ox = x * scale + sx;
            const outIdx = (oy * rw + ox) * 4;

            let groove = 0;
            if (sx === 0 && dl > 16) groove += clamp(dl * 0.62, 0, 92);
            if (sx === scale - 1 && dr > 16) groove += clamp(dr * 0.62, 0, 92);
            if (sy === 0 && dt > 16) groove += clamp(dt * 0.62, 0, 92);
            if (sy === scale - 1 && db > 16) groove += clamp(db * 0.62, 0, 92);

            // Deterministic micro-grain for tactile woven/scaled material feel
            const seed = ((ox * 73856093) ^ (oy * 19349663)) >>> 0;
            const grain = (seed % 25) - 12;

            const bumpVal = clamp(Math.round(148 + (baseL - 128) * 0.30 - groove + grain), 8, 254);
            const roughVal = clamp(Math.round(154 + groove * 0.72 + (255 - baseL) * 0.15 - grain * 0.7), 104, 244);

            bOut[outIdx] = bumpVal;
            bOut[outIdx + 1] = bumpVal;
            bOut[outIdx + 2] = bumpVal;
            bOut[outIdx + 3] = 255;

            rOut[outIdx] = roughVal;
            rOut[outIdx + 1] = roughVal;
            rOut[outIdx + 2] = roughVal;
            rOut[outIdx + 3] = 255;
          }
        }
      }
    }

    bctx.putImageData(bumpImg, 0, 0);
    rctx.putImageData(roughImg, 0, 0);

    const bumpTex = new THREE.CanvasTexture(bumpCv);
    bumpTex.flipY = baseTex.flipY;
    bumpTex.wrapS = baseTex.wrapS;
    bumpTex.wrapT = baseTex.wrapT;
    bumpTex.magFilter = THREE.LinearFilter;
    bumpTex.minFilter = THREE.LinearFilter;
    bumpTex.generateMipmaps = false;
    bumpTex.needsUpdate = true;

    const roughTex = new THREE.CanvasTexture(roughCv);
    roughTex.flipY = baseTex.flipY;
    roughTex.wrapS = baseTex.wrapS;
    roughTex.wrapT = baseTex.wrapT;
    roughTex.magFilter = THREE.LinearFilter;
    roughTex.minFilter = THREE.LinearFilter;
    roughTex.generateMipmaps = false;
    roughTex.needsUpdate = true;

    const pair = { bumpTex, roughTex };
    if (cobblemonReliefCache) cobblemonReliefCache.set(baseTex, pair);
    return pair;
  } catch {
    return null;
  }
}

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

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function normalizeSide(side) {
  if (side === 1 || side === '1' || side === 'ai') return 'ai';
  return 'player';
}

function normalizeRole(role) {
  if (role == null || role === '' || role === 0 || role === '0' || role === 'active') return 'active';
  const s = String(role).trim().toLowerCase();
  if (s === 'active' || s.startsWith('bench-')) return s;
  const n = Number(s);
  if (Number.isFinite(n) && n >= 1) return `bench-${n - 1}`;
  return 'active';
}

// The Pokédex records lengths for some species. Compress those outliers and
// fit the longest projected axis so a wide pose cannot spill into another card.
export function computeOfficialHeightScale(heightM = 1.2) {
  const h = Number.isFinite(heightM) && heightM > 0 ? heightM : 1.2;
  // Soft-compress ultra-tall/long outliers (> 3.2m) so giants cap cleanly at 1.0
  const eff = h <= 3.2 ? h : 3.2 + Math.log1p((h - 3.2) * 0.65) * 1.05;
  return clamp(0.32 + Math.pow(eff / 3.4, 0.55) * 0.68, 0.42, 1);
}

// All dimensions are screen pixels except the posed width and height.
export function fitBattlePose(width, height, top, bottom, poseWidth, poseHeight, heightM, roleScale = 1) {
  const margin = Math.max(2, width * 0.035);
  const safeTop = Math.max(top + 2, margin);
  const safeBottom = height - Math.max(bottom + 2, margin);
  const available = Math.max(1, safeBottom - safeTop);
  const depthScale = Number.isFinite(roleScale) ? clamp(roleScale, 0.5, 1) : 1;
  const scale = computeOfficialHeightScale(heightM) * depthScale * Math.min(
    Math.max(1, width - 2 * margin) / Math.max(0.001, poseWidth),
    available / Math.max(0.001, poseHeight)
  );
  const half = poseHeight * scale / 2;
  const center = clamp(height / 2, safeTop + half, safeBottom - half);
  return { scale, center, safeTop, safeBottom };
}

// Curated standing / visual battle heights (meters) for serpentine, aquatic,
// flat, and wingspan-measured species whose official Pokédex `heightM` measures
// head-to-tail length rather than vertical battle posture.
export const VISUAL_STANDING_HEIGHT_M = Object.freeze({
  // Serpentine, coiled & elongated bodies
  milotic: 2.25, gyarados: 2.8, 'gyarados-mega': 2.9, giratina: 2.95, 'giratina-origin': 3.05,
  onix: 3.15, steelix: 3.45, 'steelix-mega': 3.65, rayquaza: 3.6, 'rayquaza-mega': 4.25,
  dragonair: 2.0, dratini: 0.85, arbok: 1.55, ekans: 0.72, serperior: 1.85,
  seviper: 1.25, sandaconda: 1.45, silicobra: 0.75, centiskorch: 1.55, sizzlipede: 0.38,
  dudunsparce: 1.25, dunsparce: 0.65, orthworm: 0.95, falinks: 0.85, furret: 0.85,
  scolipede: 1.9, eelektross: 1.5, eelektrik: 0.9, huntail: 1.0, gorebyss: 1.0,
  wiglett: 0.65, wugtrio: 1.05, hydrapple: 1.8, yanmega: 1.3, yanma: 0.75,
  clodsire: 1.15, slowpoke: 0.75, gastly: 1.0, drapion: 1.3, kingler: 1.2, clawitzer: 1.15,
  // Whales, marine giants & flat swimmers
  wailord: 3.9, dondozo: 3.55, 'wishiwashi-school': 3.2, kyogre: 2.55, 'kyogre-primal': 3.2,
  cetitan: 2.6, basculegion: 1.8, veluza: 1.35, barraskewda: 0.9, mantine: 1.5,
  dewgong: 1.45, wailmer: 1.6, sharpedo: 1.45, 'sharpedo-mega': 1.7, lapras: 2.2, avalugg: 1.6,
  // Giant winged, legendary, mega, paradox & kaiju titans
  eternatus: 3.85, 'eternatus-eternamax': 4.1, 'exeggutor-alola': 3.75,
  lugia: 3.1, 'ho-oh': 2.65, yveltal: 3.0, lunala: 2.75,
  dialga: 3.1, 'dialga-origin': 3.3, palkia: 2.95, 'palkia-origin': 3.2,
  guzzlord: 3.3, stakataka: 3.1, celesteela: 3.45,
  'necrozma-ultra': 3.45, 'necrozma-dawn-wings': 2.8, 'necrozma-dusk-mane': 2.7,
  'raging-bolt': 3.05, zygarde: 3.0, groudon: 3.0, 'groudon-primal': 3.3,
  miraidon: 2.15, koraidon: 2.15, 'gouging-fire': 2.4, 'walking-wake': 2.4,
  regigigas: 2.85, xurkitree: 2.6, dhelmise: 2.45, naganadel: 2.45, solgaleo: 2.55,
  arceus: 2.65, reshiram: 2.65, zekrom: 2.55, 'slither-wing': 2.1, farigiraf: 2.5,
  drampa: 2.2, xerneas: 2.65, copperajah: 2.35, araquanid: 1.4, aerodactyl: 1.5,
  'enamorus-therian': 1.35, moltres: 1.85, articuno: 1.75, zapdos: 1.65,
  corviknight: 1.95, 'pidgeot-mega': 1.9, pidgeot: 1.45, 'roaring-moon': 1.95,
  'great-tusk': 1.9, 'ting-lu': 2.3, 'chien-pao': 1.4, salamence: 1.65, 'salamence-mega': 1.85,
  'latios-mega': 2.0, 'metagross-mega': 2.1, 'camerupt-mega': 2.0, 'venusaur-mega': 2.2,
  'tyranitar-mega': 2.3, cresselia: 1.45, 'ursaluna-bloodmoon': 2.4, ursaluna: 2.15,
  golurk: 2.6, coalossal: 2.5, aurorus: 2.5, beartic: 2.45, melmetal: 2.4,
  stonjourner: 2.4, mamoswine: 2.35, mudsdale: 2.2, tyrantrum: 2.4, rhyperior: 2.35,
  necrozma: 2.25, buzzwole: 2.3, 'victreebel-mega': 2.65, 'eelektross-mega': 2.35
});

function lookupVisualStandingHeight(slug) {
  const s = String(slug || '').trim().toLowerCase();
  if (!s) return null;
  if (Object.prototype.hasOwnProperty.call(VISUAL_STANDING_HEIGHT_M, s)) return VISUAL_STANDING_HEIGHT_M[s];
  return null;
}

// Standing visual Pokédex height in meters: 1:1 linear across [0.16m .. 2.6m],
// smoothly tapered above 2.6m with a practical 3.95m arena ceiling, using curated
// standing heights for serpentine / aquatic / wingspan-measured Pokémon.
export function computeRealWorldHeightMeters(heightM = 1.2, slug = '') {
  const override = lookupVisualStandingHeight(slug);
  const raw = override != null
    ? override
    : (Number.isFinite(heightM) && heightM > 0 ? heightM : 1.2);
  const clampedLow = Math.max(0.16, raw);
  if (clampedLow <= 2.6) return clampedLow;
  return Math.min(3.95, 2.6 + Math.log1p((clampedLow - 2.6) * 0.72) * 1.18);
}

// Compute unified battlefield pixels-per-world-unit zoom directly from standing heightM.
// Active & Bench share the SAME world meter scale (`refCardH`), independent of card buttons/badges.
export function computeBattleWorldZoom({
  heightM = 1.2,
  slug = '',
  rigRefSpan = 1.48,
  poseWidth = 1.48,
  poseHeight = 1.48,
  hasDecorativeSpan = false,
  refCardH = 148,
  depthScale = 1,
  isCompactViewport = false,
  cssW = 1440,
  cssH = 900
} = {}) {
  const meters = computeRealWorldHeightMeters(heightM, slug);
  const pxPerMeter = Math.max(22, refCardH * (isCompactViewport ? 0.36 : 0.46));
  const minHeightPx = isCompactViewport ? 10 : 12;
  const maxHeightPx = cssH * (isCompactViewport ? 0.24 : 0.265);
  const maxWidthPx = cssW * (isCompactViewport ? 0.44 : 0.20);

  const desiredHeightPx = clamp(meters * pxPerMeter * depthScale, minHeightPx, maxHeightPx);
  const span = Math.max(0.36, Number.isFinite(rigRefSpan) ? rigRefSpan : 1.48);
  let zoom = desiredHeightPx / span;

  // Screen-safety clamp prevents giant tails/wings from spilling into neighboring cards
  const capHeightPx = hasDecorativeSpan ? maxHeightPx * 1.12 : maxHeightPx;
  const capWidthPx = hasDecorativeSpan ? maxWidthPx * 1.16 : maxWidthPx;
  if (poseHeight > 0.001 && poseHeight * zoom > capHeightPx) {
    zoom = capHeightPx / poseHeight;
  }
  if (poseWidth > 0.001 && poseWidth * zoom > capWidthPx) {
    zoom = capWidthPx / poseWidth;
  }
  return zoom;
}

// ---------------------------------------------------------------------------
// Flying / Winged / Hovering Species Classification & Airborne Lift Helpers
// ---------------------------------------------------------------------------

const WING_BONE_RE = /(?:^|_)wings?(?:$|_|\d)|wing_(?:open|closed|air|left|right|top|bottom|base|mid|tip|bend|elbow|shoulder|upper|lower|front|back|feathers?|membrane|joint)/i;
const WING_OPEN_BONE_RE = /(?:^|_)wing_(?:open|air)(?:$|_|\d)/i;
const WING_CLOSED_ONLY_RE = /closed|folded|hidden/i;

// Curated flight tiers so true soaring birds & sky legends sit unmistakably
// higher than gliders/winged dragons and gentle hovering insects/levitators.
export const FLYING_SPECIES_TIER = Object.freeze({
  // High-soaring birds, raptors, soaring legendaries & sky wyverns
  pidgeot: 'soar', 'pidgeot-mega': 'soar', fearow: 'soar',
  articuno: 'soar', 'articuno-galar': 'soar',
  zapdos: 'soar', 'zapdos-galar': 'soar',
  moltres: 'soar', 'moltres-galar': 'soar',
  noctowl: 'soar', xatu: 'soar', honchkrow: 'soar',
  skarmory: 'soar', 'skarmory-mega': 'soar',
  lugia: 'soar', 'ho-oh': 'soar',
  swellow: 'soar', pelipper: 'soar',
  altaria: 'soar', 'altaria-mega': 'soar',
  staraptor: 'soar', togekiss: 'soar', yanmega: 'soar',
  braviary: 'soar', 'braviary-hisui': 'soar', mandibuzz: 'soar',
  unfezant: 'soar', swanna: 'soar', sigilyph: 'soar', archeops: 'soar',
  talonflame: 'soar', toucannon: 'soar', corviknight: 'soar', cramorant: 'soar',
  kilowattrel: 'soar', bombirdier: 'soar',
  'iron-jugulis': 'soar', 'iron-moth': 'soar',
  crobat: 'soar', aerodactyl: 'soar', 'aerodactyl-mega': 'soar',
  noivern: 'soar', hydreigon: 'soar', yveltal: 'soar',
  rayquaza: 'soar', 'rayquaza-mega': 'soar',
  latias: 'soar', latios: 'soar', 'latios-mega': 'soar',
  'giratina-origin': 'soar', 'roaring-moon': 'soar',
  lunala: 'soar', 'necrozma-dawn-wings': 'soar', 'necrozma-ultra': 'soar',
  naganadel: 'soar', 'shaymin-sky': 'soar',
  tornadus: 'soar', 'tornadus-therian': 'soar',
  thundurus: 'soar', 'thundurus-therian': 'soar',
  landorus: 'soar', 'landorus-therian': 'soar',
  enamorus: 'soar', 'enamorus-therian': 'soar',
  'dragonite-mega': 'soar', 'salamence-mega': 'soar',

  // General flying birds, winged dragons, gliders & airborne flyers
  pidgey: 'glide', pidgeotto: 'glide', spearow: 'glide',
  hoothoot: 'glide', natu: 'glide', murkrow: 'glide',
  taillow: 'glide', wingull: 'glide', swablu: 'glide',
  starly: 'glide', staravia: 'glide', chatot: 'glide', togetic: 'glide',
  rufflet: 'glide', vullaby: 'glide', pidove: 'glide', tranquill: 'glide', ducklett: 'glide',
  fletchling: 'glide', fletchinder: 'glide',
  oricorio: 'glide', 'oricorio-pom-pom': 'glide', 'oricorio-pau': 'glide', 'oricorio-sensu': 'glide',
  rowlet: 'glide', dartrix: 'glide',
  pikipek: 'glide', trumbeak: 'glide',
  rookidee: 'glide', corvisquire: 'glide',
  wattrel: 'glide', squawkabilly: 'glide', archen: 'glide',
  charizard: 'glide', 'charizard-mega-x': 'glide', 'charizard-mega-y': 'glide',
  dragonite: 'glide', salamence: 'glide', flygon: 'glide', vibrava: 'glide',
  druddigon: 'glide', tropius: 'glide', dragonair: 'glide',
  gligar: 'glide', gliscor: 'glide', golbat: 'glide', swoobat: 'glide', noibat: 'glide',
  emolga: 'glide', flapple: 'glide', volcarona: 'glide', frosmoth: 'glide', vikavolt: 'glide',
  mantine: 'glide', mantyke: 'glide', drifblim: 'glide',
  cresselia: 'glide', celebi: 'glide', mew: 'glide', jirachi: 'glide', buzzwole: 'glide',

  // Fluttering winged insects, small bats & levitating floaters
  butterfree: 'hover', 'butterfree-gmax': 'hover',
  beedrill: 'hover', 'beedrill-mega': 'hover',
  venomoth: 'hover', yanma: 'hover', zubat: 'hover', woobat: 'hover',
  ledyba: 'hover', ledian: 'hover', beautifly: 'hover', dustox: 'hover',
  masquerain: 'hover', mothim: 'hover', combee: 'hover', vespiquen: 'hover',
  volbeat: 'hover', illumise: 'hover', cutiefly: 'hover', ribombee: 'hover', vivillon: 'hover',
  ninjask: 'hover', shedinja: 'hover',
  scyther: 'hover', scizor: 'hover', 'scizor-mega': 'hover', kleavor: 'hover',
  'heracross-mega': 'hover', 'pinsir-mega': 'hover',
  gastly: 'hover', haunter: 'hover', misdreavus: 'hover', mismagius: 'hover',
  shuppet: 'hover', dusknoir: 'hover', drifloon: 'hover',
  yamask: 'hover', 'yamask-galar': 'hover', cofagrigus: 'hover', runerigus: 'hover',
  lampent: 'hover', chandelure: 'hover',
  sinistea: 'hover', polteageist: 'hover', poltchageist: 'hover', sinistcha: 'hover',
  'flutter-mane': 'hover', dragapult: 'hover', drakloak: 'hover', dreepy: 'hover',
  rotom: 'hover', 'rotom-fan': 'hover', 'rotom-heat': 'hover', 'rotom-wash': 'hover', 'rotom-frost': 'hover', 'rotom-mow': 'hover',
  magnemite: 'hover', magneton: 'hover', magnezone: 'hover',
  bronzor: 'hover', bronzong: 'hover', klink: 'hover', klang: 'hover', klinklang: 'hover',
  beldum: 'hover', metang: 'hover',
  unown: 'hover', solrock: 'hover', lunatone: 'hover', baltoy: 'hover', claydol: 'hover',
  solosis: 'hover', duosion: 'hover', reuniclus: 'hover', elgyem: 'hover', beheeyem: 'hover',
  uxie: 'hover', mesprit: 'hover', azelf: 'hover',
  'tapu-koko': 'hover', 'tapu-lele': 'hover', 'tapu-bulu': 'hover', 'tapu-fini': 'hover',
  hoopa: 'hover', 'hoopa-unbound': 'hover', 'mewtwo-mega-y': 'hover',
  castform: 'hover', 'castform-sunny': 'hover', 'castform-rainy': 'hover', 'castform-snowy': 'hover',
  minior: 'hover', glimmet: 'hover', glimmora: 'hover',
  honedge: 'hover', doublade: 'hover', aegislash: 'hover',
  spritzee: 'hover', klefki: 'hover', chingling: 'hover', chimecho: 'hover',
  cosmog: 'hover', cosmoem: 'hover', cryogonal: 'hover', froslass: 'hover',
  koffing: 'hover', weezing: 'hover', 'weezing-galar': 'hover',
  pecharunt: 'hover', 'chi-yu': 'hover',
  porygon: 'hover', porygon2: 'hover', 'porygon-z': 'hover',
  skiploom: 'hover', jumpluff: 'hover'
});

// Flightless birds & grounded species that may carry decorative wing/feather bones
const GROUNDED_SPECIES = new Set([
  'doduo', 'dodrio', 'farfetchd', 'farfetchd-galar', 'sirfetchd',
  'piplup', 'prinplup', 'empoleon',
  'torchic', 'combusken', 'blaziken', 'blaziken-mega',
  'quaxly', 'quaxwell', 'quaquaval',
  'espathra', 'flittle', 'eiscue', 'eiscue-noice', 'delibird', 'flamigo',
  'decidueye', 'decidueye-hisui', 'hawlucha',
  'venusaur', 'venusaur-mega', 'groudon', 'groudon-primal',
  'koraidon', 'miraidon', 'skeledirge', 'guzzlord', 'zweilous',
  'impidimp', 'kecleon', 'thievul', 'skuntank', 'sneasel', 'sneasel-hisui',
  'revavroom', 'greavard', 'houndstone', 'palossand', 'toedscool', 'toedscruel',
  'heracross', 'anorith', 'armaldo', 'lumineon', 'finneon', 'kricketune',
  'magmortar', 'medicham-mega', 'absol-mega', 'gyarados-mega',
  'zekrom', 'reshiram', 'kyurem', 'kyurem-black', 'kyurem-white',
  'tentacool', 'tentacruel',
  'clefable', 'clefairy', 'cottonee', 'dratini', 'dudunsparce', 'dunsparce'
]);

function normalizeFlyingSlug(slug) {
  return String(slug || '').trim().toLowerCase().replace(/_/g, '-');
}

function detectFlyingTierFromRigData(compiledData) {
  const bones = compiledData?.geo?.bones;
  if (!Array.isArray(bones) || !bones.length) return null;
  let hasOpenWing = false;
  let hasWingBone = false;
  for (const b of bones) {
    const name = String(b?.name || '');
    if (!name || /locator/i.test(name)) continue;
    if (WING_OPEN_BONE_RE.test(name)) {
      hasOpenWing = true;
      hasWingBone = true;
      break;
    }
    if (WING_BONE_RE.test(name) && !WING_CLOSED_ONLY_RE.test(name)) {
      hasWingBone = true;
    }
  }
  if (hasOpenWing) return 'glide';
  if (!hasWingBone) return null;
  const idles = Array.isArray(compiledData?.anims?.idle) ? compiledData.anims.idle : [];
  for (const clip of idles) {
    if (!Array.isArray(clip?.tracks)) continue;
    for (const tr of clip.tracks) {
      if (WING_BONE_RE.test(tr.name) && !WING_CLOSED_ONLY_RE.test(tr.name) && (tr.rot || tr.pos)) {
        return 'hover';
      }
    }
  }
  return null;
}

export function getFlyingTier(slug, compiledData = null) {
  const key = normalizeFlyingSlug(slug);
  if (key && GROUNDED_SPECIES.has(key)) return null;
  if (key && Object.prototype.hasOwnProperty.call(FLYING_SPECIES_TIER, key)) {
    return FLYING_SPECIES_TIER[key];
  }
  if (compiledData) return detectFlyingTierFromRigData(compiledData);
  return null;
}

export function isFlyingPokemon(slug, compiledData = null) {
  return getFlyingTier(slug, compiledData) !== null;
}

export function getBattleSlotElevation(slug, {
  refCardH = 148,
  isCompactViewport = false,
  isAi = false,
  isActive = true,
  compiledData = null
} = {}) {
  const tier = getFlyingTier(slug, compiledData);
  if (!tier) {
    return { isFlying: false, tier: null, liftPx: 0, worldLiftFactor: 0 };
  }
  const cardH = Math.max(84, Number.isFinite(refCardH) && refCardH > 0 ? refCardH : 148);
  const depthScale = isActive ? (isAi ? 0.94 : 1.0) : (isAi ? 0.88 : 0.98);
  let liftPx = 0;
  let worldLiftFactor = 0;
  if (tier === 'soar') {
    worldLiftFactor = isCompactViewport ? 0.175 : 0.255;
    liftPx = clamp(cardH * worldLiftFactor * depthScale, isCompactViewport ? 15 : 26, isCompactViewport ? 26 : 48);
  } else if (tier === 'glide') {
    worldLiftFactor = isCompactViewport ? 0.135 : 0.19;
    liftPx = clamp(cardH * worldLiftFactor * depthScale, isCompactViewport ? 12 : 20, isCompactViewport ? 20 : 36);
  } else {
    worldLiftFactor = isCompactViewport ? 0.095 : 0.125;
    liftPx = clamp(cardH * worldLiftFactor * depthScale, isCompactViewport ? 8 : 13, isCompactViewport ? 14 : 24);
  }
  return { isFlying: true, tier, liftPx, worldLiftFactor };
}

export function getBattleSlotWorldLift(slug, opts = {}) {
  return getBattleSlotElevation(slug, opts).liftPx;
}

function getShowcaseLiftWorld(tier) {
  if (tier === 'soar') return 0.36;
  if (tier === 'glide') return 0.25;
  if (tier === 'hover') return 0.16;
  return 0;
}

function computeShowcaseHeightScale(heightM = 1.2) {
  const h = Math.max(0.1, Number(heightM) || 1.2);
  const normH = clamp(Math.log(Math.max(0.12, h) / 0.12) / Math.log(6.5 / 0.12), 0, 1);
  return 0.62 + 0.46 * normH;
}

function parseStatusSet(raw) {
  const out = new Set();
  if (!raw) return out;
  for (const part of String(raw).split(',')) {
    const k = part.trim().toLowerCase();
    if (k) out.add(k);
  }
  return out;
}

function defaultGetCobblemonSpec(slug, cobblemonMap) {
  const key = String(slug || '').trim().toLowerCase();
  const entry = key && cobblemonMap ? cobblemonMap[key] : null;
  if (!entry) return null;
  const flag = Array.isArray(entry) ? Number(entry[0] || 0) : Number(entry || 0);
  if (!flag) return null;
  const heightM = Array.isArray(entry) && Number.isFinite(Number(entry[1])) ? Number(entry[1]) : 1.2;
  return {
    slug: key,
    jsonUrl: `${COBBLEMON_ASSET_BASE}${key}.json`,
    texUrl: `${COBBLEMON_ASSET_BASE}${key}.png`,
    emiUrl: flag === 2 ? `${COBBLEMON_ASSET_BASE}${key}_emi.png` : null,
    heightM
  };
}

// ---------------------------------------------------------------------------
// 1. CSP-Safe Recursive-Descent Molang Parser & Evaluator (ZERO eval/Function)
// ---------------------------------------------------------------------------

function tokenizeMolang(expr) {
  const tokens = [];
  const s = String(expr || '');
  let i = 0;
  const len = s.length;
  while (i < len) {
    const ch = s[i];
    if (ch <= ' ') {
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < len && s[i + 1] >= '0' && s[i + 1] <= '9')) {
      let start = i;
      while (i < len && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) i++;
      if (i < len && (s[i] === 'e' || s[i] === 'E')) {
        i++;
        if (i < len && (s[i] === '+' || s[i] === '-')) i++;
        while (i < len && s[i] >= '0' && s[i] <= '9') i++;
      }
      tokens.push({ t: 'num', v: parseFloat(s.slice(start, i)) || 0 });
      continue;
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
      let start = i;
      while (
        i < len && (
          (s[i] >= 'a' && s[i] <= 'z') ||
          (s[i] >= 'A' && s[i] <= 'Z') ||
          (s[i] >= '0' && s[i] <= '9') ||
          s[i] === '_' || s[i] === '.'
        )
      ) {
        i++;
      }
      tokens.push({ t: 'id', v: s.slice(start, i).toLowerCase() });
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '<=' || two === '>=') {
      tokens.push({ t: 'op', v: two });
      i += 2;
      continue;
    }
    if ('+-*/%()?,:<>!'.includes(ch)) {
      tokens.push({ t: 'op', v: ch });
      i++;
      continue;
    }
    i++;
  }
  return tokens;
}

function compileMolangExpr(input) {
  if (typeof input === 'number') {
    const val = Number.isFinite(input) ? input : 0;
    return { k: 'num', v: val };
  }
  if (typeof input !== 'string') {
    return { k: 'num', v: 0 };
  }
  const trimmed = input.trim();
  if (!trimmed) return { k: 'num', v: 0 };
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return { k: 'num', v: Number.isFinite(num) ? num : 0 };
  }

  const tokens = tokenizeMolang(trimmed);
  let pos = 0;

  function peek() { return pos < tokens.length ? tokens[pos] : null; }
  function consume() { return pos < tokens.length ? tokens[pos++] : null; }
  function matchOp(op) {
    const tk = peek();
    if (tk && tk.t === 'op' && tk.v === op) { pos++; return true; }
    return false;
  }

  function parseTernary() {
    let node = parseOr();
    if (matchOp('?')) {
      const a = parseTernary();
      matchOp(':');
      const b = parseTernary();
      return { k: 'tern', c: node, a, b };
    }
    return node;
  }
  function parseOr() {
    let left = parseAnd();
    while (matchOp('||')) left = { k: 'bin', op: '||', l: left, r: parseAnd() };
    return left;
  }
  function parseAnd() {
    let left = parseCmp();
    while (matchOp('&&')) left = { k: 'bin', op: '&&', l: left, r: parseCmp() };
    return left;
  }
  function parseCmp() {
    let left = parseAdd();
    while (true) {
      const tk = peek();
      if (tk && tk.t === 'op' && (tk.v === '==' || tk.v === '!=' || tk.v === '<' || tk.v === '<=' || tk.v === '>' || tk.v === '>=')) {
        pos++;
        left = { k: 'bin', op: tk.v, l: left, r: parseAdd() };
      } else break;
    }
    return left;
  }
  function parseAdd() {
    let left = parseMul();
    while (true) {
      const tk = peek();
      if (tk && tk.t === 'op' && (tk.v === '+' || tk.v === '-')) {
        pos++;
        left = { k: 'bin', op: tk.v, l: left, r: parseMul() };
      } else break;
    }
    return left;
  }
  function parseMul() {
    let left = parseUnary();
    while (true) {
      const tk = peek();
      if (tk && tk.t === 'op' && (tk.v === '*' || tk.v === '/' || tk.v === '%')) {
        pos++;
        left = { k: 'bin', op: tk.v, l: left, r: parseUnary() };
      } else break;
    }
    return left;
  }
  function parseUnary() {
    const tk = peek();
    if (tk && tk.t === 'op' && (tk.v === '+' || tk.v === '-' || tk.v === '!')) {
      pos++;
      const arg = parseUnary();
      return tk.v === '+' ? arg : { k: 'un', op: tk.v, a: arg };
    }
    return parsePrimary();
  }
  function parsePrimary() {
    const tk = peek();
    if (!tk) return { k: 'num', v: 0 };
    if (tk.t === 'num') { consume(); return { k: 'num', v: tk.v }; }
    if (tk.t === 'op' && tk.v === '(') {
      consume();
      const inner = parseTernary();
      matchOp(')');
      return inner;
    }
    if (tk.t === 'id') {
      consume();
      const name = tk.v;
      if (matchOp('(')) {
        const args = [];
        if (!matchOp(')')) {
          do { args.push(parseTernary()); } while (matchOp(','));
          matchOp(')');
        }
        return { k: 'call', fn: name, args };
      }
      if (name === 'math.pi' || name === 'pi') return { k: 'num', v: Math.PI };
      if (name === 'q.anim_time' || name === 'query.anim_time' || name === 'q.life_time' || name === 'query.life_time' || name === 'q.time') {
        return { k: 'time' };
      }
      return { k: 'num', v: 0 };
    }
    consume();
    return { k: 'num', v: 0 };
  }

  try {
    return parseTernary();
  } catch {
    return { k: 'num', v: 0 };
  }
}

function evalMolangAst(node, animTime) {
  if (!node) return 0;
  let out = 0;
  switch (node.k) {
    case 'num': return node.v;
    case 'time': return animTime;
    case 'un': {
      const a = evalMolangAst(node.a, animTime);
      out = node.op === '-' ? -a : (a ? 0 : 1);
      break;
    }
    case 'tern':
      return evalMolangAst(node.c, animTime) ? evalMolangAst(node.a, animTime) : evalMolangAst(node.b, animTime);
    case 'bin': {
      const l = evalMolangAst(node.l, animTime);
      if (node.op === '&&') return l ? (evalMolangAst(node.r, animTime) ? 1 : 0) : 0;
      if (node.op === '||') return l ? 1 : (evalMolangAst(node.r, animTime) ? 1 : 0);
      const r = evalMolangAst(node.r, animTime);
      switch (node.op) {
        case '+': out = l + r; break;
        case '-': out = l - r; break;
        case '*': out = l * r; break;
        case '/': out = Math.abs(r) > 1e-8 ? l / r : 0; break;
        case '%': out = Math.abs(r) > 1e-8 ? l % r : 0; break;
        case '==': out = Math.abs(l - r) < 1e-6 ? 1 : 0; break;
        case '!=': out = Math.abs(l - r) >= 1e-6 ? 1 : 0; break;
        case '<': out = l < r ? 1 : 0; break;
        case '<=': out = l <= r ? 1 : 0; break;
        case '>': out = l > r ? 1 : 0; break;
        case '>=': out = l >= r ? 1 : 0; break;
        default: out = 0;
      }
      break;
    }
    case 'call': {
      const fn = node.fn;
      const args = node.args;
      const a0 = args.length > 0 ? evalMolangAst(args[0], animTime) : 0;
      const a1 = args.length > 1 ? evalMolangAst(args[1], animTime) : 0;
      const a2 = args.length > 2 ? evalMolangAst(args[2], animTime) : 0;
      switch (fn) {
        case 'math.sin': out = Math.sin(a0 * DEG); break;
        case 'math.cos': out = Math.cos(a0 * DEG); break;
        case 'math.tan': out = Math.tan(a0 * DEG); break;
        case 'math.asin': out = Math.asin(clamp(a0, -1, 1)) / DEG; break;
        case 'math.acos': out = Math.acos(clamp(a0, -1, 1)) / DEG; break;
        case 'math.atan': out = Math.atan(a0) / DEG; break;
        case 'math.atan2': out = Math.atan2(a0, a1) / DEG; break;
        case 'math.abs': out = Math.abs(a0); break;
        case 'math.clamp': out = clamp(a0, a1, a2); break;
        case 'math.min': {
          out = a0;
          for (let i = 1; i < args.length; i++) {
            const v = evalMolangAst(args[i], animTime);
            if (v < out) out = v;
          }
          break;
        }
        case 'math.max': {
          out = a0;
          for (let i = 1; i < args.length; i++) {
            const v = evalMolangAst(args[i], animTime);
            if (v > out) out = v;
          }
          break;
        }
        case 'math.floor': out = Math.floor(a0); break;
        case 'math.ceil': out = Math.ceil(a0); break;
        case 'math.round': out = Math.round(a0); break;
        case 'math.trunc': out = Math.trunc(a0); break;
        case 'math.pow': out = Math.pow(a0, a1); break;
        case 'math.sqrt': out = a0 > 0 ? Math.sqrt(a0) : 0; break;
        case 'math.mod': out = Math.abs(a1) > 1e-8 ? ((a0 % a1) + a1) % a1 : 0; break;
        case 'math.lerp': out = lerp(a0, a1, a2); break;
        case 'math.exp': out = Math.exp(clamp(a0, -20, 20)); break;
        case 'math.ln': out = a0 > 0 ? Math.log(a0) : 0; break;
        case 'math.hermite_blend': {
          const x = clamp(a0, 0, 1);
          out = 3 * x * x - 2 * x * x * x;
          break;
        }
        default: out = 0;
      }
      break;
    }
    default: out = 0;
  }
  return Number.isFinite(out) ? out : 0;
}

// ---------------------------------------------------------------------------
// 2. Bedrock Animation Track Compiler & Evaluator
// ---------------------------------------------------------------------------

function compileVec3(raw, defaultVal = 0) {
  if (Array.isArray(raw)) {
    return [
      compileMolangExpr(raw[0] ?? defaultVal),
      compileMolangExpr(raw[1] ?? defaultVal),
      compileMolangExpr(raw[2] ?? defaultVal)
    ];
  }
  if (typeof raw === 'number' || typeof raw === 'string') {
    const ast = compileMolangExpr(raw);
    return [ast, ast, ast];
  }
  const d = { k: 'num', v: defaultVal };
  return [d, d, d];
}

function compileChannel(raw, defaultVal = 0) {
  if (raw == null) return null;
  if (Array.isArray(raw) || typeof raw === 'number' || typeof raw === 'string') {
    return { kind: 'static', vec: compileVec3(raw, defaultVal) };
  }
  if (typeof raw === 'object') {
    if (Array.isArray(raw.vector)) {
      return { kind: 'static', vec: compileVec3(raw.vector, defaultVal) };
    }
    if (raw.post != null && !Object.keys(raw).some((k) => Number.isFinite(Number(k)))) {
      return { kind: 'static', vec: compileVec3(raw.post, defaultVal) };
    }
    const keys = [];
    for (const [k, val] of Object.entries(raw)) {
      const t = Number(k);
      if (!Number.isFinite(t)) continue;
      let pre = null;
      let post = null;
      let catmull = false;
      if (Array.isArray(val) || typeof val === 'number' || typeof val === 'string') {
        post = compileVec3(val, defaultVal);
      } else if (val && typeof val === 'object') {
        if (val.pre != null) pre = compileVec3(val.pre, defaultVal);
        if (val.post != null) post = compileVec3(val.post, defaultVal);
        else if (val.vector != null) post = compileVec3(val.vector, defaultVal);
        else if (pre) post = pre;
        else post = compileVec3(defaultVal, defaultVal);
        if (String(val.lerp_mode || '').toLowerCase() === 'catmullrom') catmull = true;
      }
      if (post) keys.push({ t, pre: pre || post, post, catmull });
    }
    if (!keys.length) return null;
    keys.sort((a, b) => a.t - b.t);
    return { kind: 'keys', keys };
  }
  return null;
}

function compileClip(rawClip) {
  if (!rawClip || typeof rawClip !== 'object' || !rawClip.bones || typeof rawClip.bones !== 'object') {
    return null;
  }
  const len = Number(rawClip.len ?? rawClip.animation_length ?? 0);
  const loop = rawClip.loop === true || rawClip.loop === 'true';
  const holdOnLast = rawClip.loop === 'hold_on_last_frame';
  const tracks = [];
  let maxKeyTime = 0;

  for (const [boneName, channels] of Object.entries(rawClip.bones)) {
    if (!channels || typeof channels !== 'object') continue;
    const rot = compileChannel(channels.rotation, 0);
    const pos = compileChannel(channels.position, 0);
    const scale = compileChannel(channels.scale, 1);
    if (!rot && !pos && !scale) continue;
    for (const ch of [rot, pos, scale]) {
      if (ch && ch.kind === 'keys' && ch.keys.length) {
        const lastT = ch.keys[ch.keys.length - 1].t;
        if (lastT > maxKeyTime) maxKeyTime = lastT;
      }
    }
    tracks.push({ name: boneName.toLowerCase(), rawName: boneName, rot, pos, scale });
  }

  if (!tracks.length) return null;
  return {
    len: len > 0 ? len : maxKeyTime,
    loop,
    holdOnLast,
    tracks
  };
}

export function compileAnims(rawAnims) {
  if (!rawAnims || typeof rawAnims !== 'object') {
    return { idle: [], attack: null, special: null, recoil: null, faint: null, sleep: null, blink: null };
  }
  const idleRaw = Array.isArray(rawAnims.idle) ? rawAnims.idle : (rawAnims.idle ? [rawAnims.idle] : []);
  const idle = idleRaw.map(compileClip).filter(Boolean);
  return {
    idle,
    attack: compileClip(rawAnims.attack),
    special: compileClip(rawAnims.special),
    recoil: compileClip(rawAnims.recoil),
    faint: compileClip(rawAnims.faint),
    sleep: compileClip(rawAnims.sleep),
    blink: compileClip(rawAnims.blink)
  };
}

function catmullRom1D(p0, p1, p2, p3, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u3
  );
}

function evalVec3(vec, animTime, out) {
  out[0] = evalMolangAst(vec[0], animTime);
  out[1] = evalMolangAst(vec[1], animTime);
  out[2] = evalMolangAst(vec[2], animTime);
  return out;
}

const _vA = [0, 0, 0];
const _vB = [0, 0, 0];
const _v0 = [0, 0, 0];
const _v3 = [0, 0, 0];

function evalChannel(ch, clipTime, animTime, out) {
  if (ch.kind === 'static') return evalVec3(ch.vec, animTime, out);
  const keys = ch.keys;
  const n = keys.length;
  if (n === 1 || clipTime <= keys[0].t) return evalVec3(keys[0].post, animTime, out);
  if (clipTime >= keys[n - 1].t) return evalVec3(keys[n - 1].post, animTime, out);

  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (clipTime >= keys[i].t && clipTime <= keys[i + 1].t) { idx = i; break; }
  }
  const kA = keys[idx];
  const kB = keys[idx + 1];
  const span = kB.t - kA.t;
  const u = span > 1e-6 ? clamp((clipTime - kA.t) / span, 0, 1) : 0;

  evalVec3(kA.post, animTime, _vA);
  evalVec3(kB.pre, animTime, _vB);

  if (kA.catmull || kB.catmull) {
    const kPrev = keys[Math.max(0, idx - 1)];
    const kNext = keys[Math.min(n - 1, idx + 2)];
    evalVec3(kPrev.post, animTime, _v0);
    evalVec3(kNext.pre, animTime, _v3);
    out[0] = catmullRom1D(_v0[0], _vA[0], _vB[0], _v3[0], u);
    out[1] = catmullRom1D(_v0[1], _vA[1], _vB[1], _v3[1], u);
    out[2] = catmullRom1D(_v0[2], _vA[2], _vB[2], _v3[2], u);
  } else {
    out[0] = lerp(_vA[0], _vB[0], u);
    out[1] = lerp(_vA[1], _vB[1], u);
    out[2] = lerp(_vA[2], _vB[2], u);
  }
  return out;
}

const _tmpVec = [0, 0, 0];

function applyClipAdditive(clip, boneMap, rawTime, weight = 1, forceLoop = false) {
  if (!clip || weight <= 0) return;
  let clipTime = rawTime;
  if (clip.len > 0) {
    if (clip.loop || forceLoop) {
      clipTime = ((rawTime % clip.len) + clip.len) % clip.len;
    } else {
      clipTime = clamp(rawTime, 0, clip.len);
    }
  }
  const evalT = clip.len > 0 ? clipTime : rawTime;

  for (let i = 0; i < clip.tracks.length; i++) {
    const tr = clip.tracks[i];
    const b = boneMap.get(tr.name);
    if (!b) continue;
    const g = b.group;

    if (tr.rot) {
      evalChannel(tr.rot, clipTime, evalT, _tmpVec);
      g.rotation.x += (-_tmpVec[0] * DEG) * weight;
      g.rotation.y += (-_tmpVec[1] * DEG) * weight;
      g.rotation.z += (_tmpVec[2] * DEG) * weight;
    }
    if (tr.pos) {
      evalChannel(tr.pos, clipTime, evalT, _tmpVec);
      g.position.x += (-_tmpVec[0]) * weight;
      g.position.y += (_tmpVec[1]) * weight;
      g.position.z += (_tmpVec[2]) * weight;
    }
    if (tr.scale) {
      evalChannel(tr.scale, clipTime, evalT, _tmpVec);
      g.scale.x *= lerp(1, _tmpVec[0], weight);
      g.scale.y *= lerp(1, _tmpVec[1], weight);
      g.scale.z *= lerp(1, _tmpVec[2], weight);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Verified Bedrock .geo.json -> Three.js BufferGeometry & Skeleton Builder
// ---------------------------------------------------------------------------

function pushQuad(posArr, normArr, uvArr, idxArr, tl, tr, br, bl, n, uvTL, uvTR, uvBR, uvBL) {
  const base = posArr.length / 3;
  posArr.push(
    tl[0], tl[1], tl[2],
    tr[0], tr[1], tr[2],
    br[0], br[1], br[2],
    bl[0], bl[1], bl[2]
  );
  normArr.push(
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2],
    n[0], n[1], n[2]
  );
  uvArr.push(
    uvTL[0], uvTL[1],
    uvTR[0], uvTR[1],
    uvBR[0], uvBR[1],
    uvBL[0], uvBL[1]
  );
  idxArr.push(base, base + 3, base + 2, base, base + 2, base + 1);
}

function makeUvQuad(uPx, vPx, wPx, hPx, tw, th, flipU = false, rotDeg = 0) {
  let u0 = uPx / tw;
  let u1 = (uPx + wPx) / tw;
  const vTop = 1 - vPx / th;
  const vBot = 1 - (vPx + hPx) / th;
  if (flipU) {
    const tmp = u0;
    u0 = u1;
    u1 = tmp;
  }
  const corners = [
    [u0, vTop],
    [u1, vTop],
    [u1, vBot],
    [u0, vBot]
  ];
  const steps = ((Math.round((rotDeg || 0) / 90) % 4) + 4) % 4;
  if (steps === 0) return corners;
  return [
    corners[(4 - steps) % 4],
    corners[(5 - steps) % 4],
    corners[(6 - steps) % 4],
    corners[(7 - steps) % 4]
  ];
}

function appendCubeToBuffers(cube, bone, refPivotThree, tw, th, posArr, normArr, uvArr, idxArr) {
  const origin = cube.origin;
  const size = cube.size;
  if (!Array.isArray(origin) || !Array.isArray(size)) return;

  const ox = Number(origin[0]) || 0;
  const oy = Number(origin[1]) || 0;
  const oz = Number(origin[2]) || 0;
  const sx = Number(size[0]) || 0;
  const sy = Number(size[1]) || 0;
  const sz = Number(size[2]) || 0;
  const inf = typeof cube.inflate === 'number'
    ? cube.inflate
    : (typeof bone.inflate === 'number' ? bone.inflate : 0);

  const x0 = -(ox + sx) - inf - refPivotThree[0];
  const x1 = -ox + inf - refPivotThree[0];
  const y0 = oy - inf - refPivotThree[1];
  const y1 = oy + sy + inf - refPivotThree[1];
  const z0 = oz - inf - refPivotThree[2];
  const z1 = oz + sz + inf - refPivotThree[2];

  const faces = {
    north: {
      v: [[x1, y1, z0], [x0, y1, z0], [x0, y0, z0], [x1, y0, z0]],
      n: [0, 0, -1],
      area: Math.abs((x1 - x0) * (y1 - y0))
    },
    south: {
      v: [[x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [x0, y0, z1]],
      n: [0, 0, 1],
      area: Math.abs((x1 - x0) * (y1 - y0))
    },
    east: {
      v: [[x1, y1, z1], [x1, y1, z0], [x1, y0, z0], [x1, y0, z1]],
      n: [1, 0, 0],
      area: Math.abs((z1 - z0) * (y1 - y0))
    },
    west: {
      v: [[x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [x0, y0, z0]],
      n: [-1, 0, 0],
      area: Math.abs((z1 - z0) * (y1 - y0))
    },
    up: {
      v: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
      n: [0, 1, 0],
      area: Math.abs((x1 - x0) * (z1 - z0))
    },
    down: {
      v: [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]],
      n: [0, -1, 0],
      area: Math.abs((x1 - x0) * (z1 - z0))
    }
  };

  if (Array.isArray(cube.uv)) {
    const u = Number(cube.uv[0]) || 0;
    const v = Number(cube.uv[1]) || 0;
    const w = Math.floor(sx);
    const h = Math.floor(sy);
    const d = Math.floor(sz);
    const mirror = typeof cube.mirror === 'boolean' ? cube.mirror : Boolean(bone.mirror);

    const boxSpecs = {
      east:  mirror ? [u + d + w, v + d, d, h] : [u, v + d, d, h],
      north: [u + d, v + d, w, h],
      west:  mirror ? [u, v + d, d, h] : [u + d + w, v + d, d, h],
      south: [u + d + w + d, v + d, w, h],
      up:    [u + d + w, v + d, -w, -d],
      down:  [u + d + w + w, v, -w, d]
    };

    for (const key of ['north', 'south', 'east', 'west', 'up', 'down']) {
      const f = faces[key];
      if (f.area <= 1e-8) continue;
      const [bu, bv, bw, bh] = boxSpecs[key];
      if (bw === 0 || bh === 0) continue;
      const [uvTL, uvTR, uvBR, uvBL] = makeUvQuad(bu, bv, bw, bh, tw, th, mirror, 0);
      pushQuad(posArr, normArr, uvArr, idxArr, f.v[0], f.v[1], f.v[2], f.v[3], f.n, uvTL, uvTR, uvBR, uvBL);
    }
  } else if (cube.uv && typeof cube.uv === 'object') {
    for (const key of ['north', 'south', 'east', 'west', 'up', 'down']) {
      const fSpec = cube.uv[key];
      if (!fSpec || !Array.isArray(fSpec.uv) || !Array.isArray(fSpec.uv_size)) continue;
      const f = faces[key];
      if (f.area <= 1e-8) continue;
      const fu = Number(fSpec.uv[0]) || 0;
      const fv = Number(fSpec.uv[1]) || 0;
      const fw = Number(fSpec.uv_size[0]) || 0;
      const fh = Number(fSpec.uv_size[1]) || 0;
      if (fw === 0 || fh === 0) continue;
      const rotDeg = Number(fSpec.uv_rotation || 0);
      const [uvTL, uvTR, uvBR, uvBL] = makeUvQuad(fu, fv, fw, fh, tw, th, false, rotDeg);
      pushQuad(posArr, normArr, uvArr, idxArr, f.v[0], f.v[1], f.v[2], f.v[3], f.n, uvTL, uvTR, uvBR, uvBL);
    }
  }
}

function buildBufferGeometryFromArrays(THREE, posArr, normArr, uvArr, idxArr) {
  if (!posArr.length || !idxArr.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idxArr);
  geo.computeBoundingSphere();
  return geo;
}

const DECORATIVE_BONE_RE = /(?:^|_)(?:ribbon|streamer|whisker|feeler|antenna|tendril|tassel|scarf|aura|halo|mane_trail|smoke)(?:$|_|\d)/i;

function isMeshEffectivelyVisible(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function computeBoxExcludingBones(THREE, rootObj, excludedRecords) {
  const box = new THREE.Box3();
  if (!excludedRecords || excludedRecords.length === 0) {
    box.setFromObject(rootObj, true);
    return box;
  }
  const savedVis = excludedRecords.map((rec) => rec.group.visible);
  try {
    for (const rec of excludedRecords) rec.group.visible = false;
    rootObj.updateMatrixWorld(true);
    rootObj.traverse((obj) => {
      if (obj.isMesh && isMeshEffectivelyVisible(obj)) {
        box.expandByObject(obj);
      }
    });
  } finally {
    for (let i = 0; i < excludedRecords.length; i++) {
      excludedRecords[i].group.visible = savedVis[i];
    }
  }
  return box;
}

function getIdleSampleTimes(anims) {
  const idles = Array.isArray(anims?.idle) ? anims.idle : [];
  if (!idles.length) return [0];
  let maxLen = 0;
  for (const c of idles) {
    if (c && Number.isFinite(c.len) && c.len > maxLen) maxLen = c.len;
  }
  if (maxLen > 0.05) {
    const count = 12;
    const out = [];
    for (let i = 0; i < count; i++) out.push((maxLen * i) / count);
    return out;
  }
  // Pure Molang q.anim_time clips report len = 0; sample across 4 seconds of flight cycle.
  return [0, 0.25, 0.5, 0.75, 1.0, 1.33, 1.67, 2.0, 2.5, 3.0, 3.5, 4.0];
}

// Measures a pose-invariant rest core anchor (excluding flapping wings & decorative trails)
// alongside the full animated wingspan envelope so neither the 3D bird nor its shadow/HUD
// jitters as wings flap, while scissor viewports never clip wingtips.
export function measureStableRigBounds(THREE, root, animState, {
  rotX = 0.23,
  rotY = Math.PI,
  excludeWingBones = true
} = {}) {
  const fallback = {
    envMinX: -0.5, envMaxX: 0.5, envMinY: 0, envMaxY: 1.0, envMinZ: -0.5, envMaxZ: 0.5,
    envW: 1, envH: 1, envD: 1, envCx: 0, envCy: 0.5, envCz: 0,
    restW: 1, restH: 1, restD: 1,
    anchorCx: 0, anchorMinY: 0, anchorMaxY: 1.0, anchorCz: 0,
    coreW: 1, coreH: 1, coreMinYRange: 0, hasNativeBodyBob: false
  };
  if (!THREE || !root) return fallback;

  const savedPos = root.position.clone();
  const savedRotX = root.rotation.x;
  const savedRotY = root.rotation.y;
  const savedRotZ = root.rotation.z;
  const savedScale = root.scale.clone();
  const savedIdleTime = animState ? animState.idleTime : 0;

  const boneList = Array.isArray(animState?.orderedRecords)
    ? animState.orderedRecords
    : (animState?.boneRecords ? Array.from(animState.boneRecords.values()) : []);
  const decorativeBones = boneList.filter((rec) => DECORATIVE_BONE_RE.test(rec.name));
  const coreExclude = excludeWingBones
    ? boneList.filter((rec) => DECORATIVE_BONE_RE.test(rec.name) || WING_BONE_RE.test(rec.name))
    : decorativeBones;

  const envBox = new THREE.Box3();
  const sampleBox = new THREE.Box3();
  const restBox = new THREE.Box3();
  let coreSumCx = 0;
  let coreSumCz = 0;
  let coreSumMinY = 0;
  let coreSumMaxY = 0;
  let coreSumW = 0;
  let coreSumH = 0;
  let coreMinYLo = Infinity;
  let coreMinYHi = -Infinity;
  let coreSamples = 0;
  let restCaptured = false;

  try {
    root.position.set(0, 0, 0);
    root.scale.set(1, 1, 1);
    root.rotation.set(rotX, rotY, 0);

    const times = animState ? getIdleSampleTimes(animState.anims) : [0];
    for (let i = 0; i < times.length; i++) {
      if (animState) {
        animState.idleTime = times[i];
        updateCobblemonAnim(animState, 0, 0, true, null);
      }
      root.updateMatrixWorld(true);
      sampleBox.setFromObject(root, true);
      if (!sampleBox.isEmpty()) {
        envBox.union(sampleBox);
        if (!restCaptured && (times[i] >= 0.24 || i === 0)) {
          restBox.copy(sampleBox);
          restCaptured = times[i] >= 0.24;
        }
      }

      let cBox = coreExclude.length > 0
        ? computeBoxExcludingBones(THREE, root, coreExclude)
        : sampleBox;
      if (cBox.isEmpty() && decorativeBones.length > 0 && decorativeBones.length < coreExclude.length) {
        cBox = computeBoxExcludingBones(THREE, root, decorativeBones);
      }
      if (cBox.isEmpty()) cBox = sampleBox;
      if (!cBox.isEmpty()) {
        const cx = (cBox.min.x + cBox.max.x) * 0.5;
        const cz = (cBox.min.z + cBox.max.z) * 0.5;
        const cw = cBox.max.x - cBox.min.x;
        const ch = cBox.max.y - cBox.min.y;
        coreSumCx += cx;
        coreSumCz += cz;
        coreSumMinY += cBox.min.y;
        coreSumMaxY += cBox.max.y;
        coreSumW += cw;
        coreSumH += ch;
        if (cBox.min.y < coreMinYLo) coreMinYLo = cBox.min.y;
        if (cBox.min.y > coreMinYHi) coreMinYHi = cBox.min.y;
        coreSamples++;
      }
    }
  } finally {
    if (animState) {
      animState.idleTime = savedIdleTime;
      updateCobblemonAnim(animState, 0, 0, true, null);
    }
    root.position.copy(savedPos);
    root.rotation.set(savedRotX, savedRotY, savedRotZ);
    root.scale.copy(savedScale);
    root.updateMatrixWorld(true);
  }

  if (envBox.isEmpty()) return fallback;
  if (restBox.isEmpty()) restBox.copy(envBox);

  const envW = Math.max(0.001, envBox.max.x - envBox.min.x);
  const envH = Math.max(0.001, envBox.max.y - envBox.min.y);
  const envD = Math.max(0.001, envBox.max.z - envBox.min.z);
  const restW = Math.max(0.001, restBox.max.x - restBox.min.x);
  const restH = Math.max(0.001, restBox.max.y - restBox.min.y);
  const restD = Math.max(0.001, restBox.max.z - restBox.min.z);
  const coreMinYRange = (coreSamples > 1 && Number.isFinite(coreMinYLo) && Number.isFinite(coreMinYHi))
    ? (coreMinYHi - coreMinYLo)
    : 0;

  return {
    envMinX: envBox.min.x,
    envMaxX: envBox.max.x,
    envMinY: envBox.min.y,
    envMaxY: envBox.max.y,
    envMinZ: envBox.min.z,
    envMaxZ: envBox.max.z,
    envW,
    envH,
    envD,
    envCx: (envBox.min.x + envBox.max.x) * 0.5,
    envCy: (envBox.min.y + envBox.max.y) * 0.5,
    envCz: (envBox.min.z + envBox.max.z) * 0.5,
    restW,
    restH,
    restD,
    anchorCx: coreSamples > 0 ? coreSumCx / coreSamples : (restBox.min.x + restBox.max.x) * 0.5,
    anchorCz: coreSamples > 0 ? coreSumCz / coreSamples : (restBox.min.z + restBox.max.z) * 0.5,
    anchorMinY: coreSamples > 0 ? coreSumMinY / coreSamples : restBox.min.y,
    anchorMaxY: coreSamples > 0 ? coreSumMaxY / coreSamples : restBox.max.y,
    coreW: coreSamples > 0 ? coreSumW / coreSamples : restW,
    coreH: coreSamples > 0 ? coreSumH / coreSamples : restH,
    coreMinYRange,
    hasNativeBodyBob: coreMinYRange >= 0.045
  };
}

const RIG_BONE_OVERRIDES = Object.freeze({
  // Cobblemon's composite miraidon.json mixes Drive-Mode wheel bike (body) with
  // Ultimate-Mode standing dragon (body2) and contains a broken scale:"p" track.
  // Show clean Ultimate-Mode dragon form instead of a headless wheel stump.
  miraidon: Object.freeze({ body: { visible: false, scale: 0 }, body2: { visible: true, scale: 1 } })
});

function applyBoneOverrides(boneRecords, overrides) {
  if (!overrides || !boneRecords) return;
  for (const [bName, cfg] of Object.entries(overrides)) {
    const rec = boneRecords.get(bName);
    if (!rec || !rec.group) continue;
    if (typeof cfg.visible === 'boolean') rec.group.visible = cfg.visible;
    if (typeof cfg.scale === 'number') rec.group.scale.setScalar(cfg.scale);
  }
}

export function buildCobblemonRig(THREE, compiledData, baseTex, emiTex, baseTarget, heightFactor, isShowcase = false, slug = '') {
  const geoDef = compiledData.geo;
  const tw = Number(geoDef.tw) || 64;
  const th = Number(geoDef.th) || 64;
  const bonesDef = Array.isArray(geoDef.bones) ? geoDef.bones : [];

  const disposables = [];

  const relief = createPixelMicroReliefMaps(THREE, baseTex);
  const baseMat = new THREE.MeshStandardMaterial({
    map: baseTex,
    color: 0xffffff,
    alphaTest: 0.1,
    roughness: relief ? 0.76 : 0.58,
    roughnessMap: relief ? relief.roughTex : null,
    bumpMap: relief ? relief.bumpTex : null,
    bumpScale: relief ? 0.068 : 0,
    metalness: 0.08,
    envMapIntensity: 0.76,
    side: THREE.DoubleSide
  });
  disposables.push(baseMat);

  let emiMat = null;
  if (emiTex) {
    const emiW = Number(emiTex.image?.naturalWidth || emiTex.image?.width || 0);
    const largeEmi = emiW >= 512;
    emiMat = new THREE.MeshBasicMaterial({
      map: emiTex,
      color: largeEmi ? 0xe2e8f0 : 0xffffff,
      transparent: true,
      opacity: largeEmi ? 0.86 : 1.0,
      alphaTest: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    disposables.push(emiMat);
  }

  const bedrockRoot = new THREE.Group();
  bedrockRoot.rotation.y = Math.PI;

  const boneRecords = new Map();
  const orderedRecords = [];

  for (const b of bonesDef) {
    if (!b || !b.name) continue;
    const piv = Array.isArray(b.pivot) ? b.pivot : [0, 0, 0];
    const pivotThree = [-(Number(piv[0]) || 0), Number(piv[1]) || 0, Number(piv[2]) || 0];
    const rot = Array.isArray(b.rotation) ? b.rotation : [0, 0, 0];
    const baseRot = [
      -(Number(rot[0]) || 0) * DEG,
      -(Number(rot[1]) || 0) * DEG,
      (Number(rot[2]) || 0) * DEG
    ];

    const group = new THREE.Group();
    group.name = b.name;
    group.rotation.order = 'ZYX';
    group.rotation.set(baseRot[0], baseRot[1], baseRot[2]);

    const rec = {
      name: String(b.name).toLowerCase(),
      parentName: b.parent ? String(b.parent).toLowerCase() : null,
      group,
      pivotThree,
      basePos: [0, 0, 0],
      baseRot,
      idleBaselineY: 0,
      rawBone: b
    };
    boneRecords.set(rec.name, rec);
    orderedRecords.push(rec);
  }

  const topLevelBones = [];
  for (const rec of orderedRecords) {
    const parentRec = rec.parentName ? boneRecords.get(rec.parentName) : null;
    const pPiv = parentRec ? parentRec.pivotThree : [0, 0, 0];
    const lx = rec.pivotThree[0] - pPiv[0];
    const ly = rec.pivotThree[1] - pPiv[1];
    const lz = rec.pivotThree[2] - pPiv[2];
    rec.basePos = [lx, ly, lz];
    rec.group.position.set(lx, ly, lz);

    if (parentRec) {
      parentRec.group.add(rec.group);
    } else {
      bedrockRoot.add(rec.group);
      topLevelBones.push(rec);
    }
  }

  const attachMesh = (parentGroup, bufGeo) => {
    if (!bufGeo) return;
    disposables.push(bufGeo);
    const mesh = new THREE.Mesh(bufGeo, baseMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parentGroup.add(mesh);
    if (emiMat) {
      const emiMesh = new THREE.Mesh(bufGeo, emiMat);
      parentGroup.add(emiMesh);
    }
  };

  for (const rec of orderedRecords) {
    const cubes = Array.isArray(rec.rawBone.cubes) ? rec.rawBone.cubes : [];
    if (!cubes.length) continue;

    const mergedPos = [];
    const mergedNorm = [];
    const mergedUv = [];
    const mergedIdx = [];

    for (const cube of cubes) {
      if (!cube) continue;
      const cRot = Array.isArray(cube.rotation) ? cube.rotation : null;
      const hasRot = Boolean(cRot && ((Number(cRot[0]) || 0) !== 0 || (Number(cRot[1]) || 0) !== 0 || (Number(cRot[2]) || 0) !== 0));

      if (!hasRot) {
        appendCubeToBuffers(cube, rec.rawBone, rec.pivotThree, tw, th, mergedPos, mergedNorm, mergedUv, mergedIdx);
      } else {
        const cPivRaw = Array.isArray(cube.pivot) ? cube.pivot : (Array.isArray(rec.rawBone.pivot) ? rec.rawBone.pivot : [0, 0, 0]);
        const cPivThree = [-(Number(cPivRaw[0]) || 0), Number(cPivRaw[1]) || 0, Number(cPivRaw[2]) || 0];
        const cGroup = new THREE.Group();
        cGroup.position.set(
          cPivThree[0] - rec.pivotThree[0],
          cPivThree[1] - rec.pivotThree[1],
          cPivThree[2] - rec.pivotThree[2]
        );
        cGroup.rotation.order = 'ZYX';
        cGroup.rotation.set(
          -(Number(cRot[0]) || 0) * DEG,
          -(Number(cRot[1]) || 0) * DEG,
          (Number(cRot[2]) || 0) * DEG
        );
        rec.group.add(cGroup);

        const cPos = [];
        const cNorm = [];
        const cUv = [];
        const cIdx = [];
        appendCubeToBuffers(cube, rec.rawBone, cPivThree, tw, th, cPos, cNorm, cUv, cIdx);
        attachMesh(cGroup, buildBufferGeometryFromArrays(THREE, cPos, cNorm, cUv, cIdx));
      }
    }

    attachMesh(rec.group, buildBufferGeometryFromArrays(THREE, mergedPos, mergedNorm, mergedUv, mergedIdx));
  }

  const anims = compiledData.anims;
  const animatedSet = new Set();
  const collectClips = [
    ...anims.idle,
    anims.attack,
    anims.special,
    anims.recoil,
    anims.faint,
    anims.sleep,
    anims.blink
  ].filter(Boolean);
  for (const clip of collectClips) {
    for (const tr of clip.tracks) {
      const b = boneRecords.get(tr.name);
      if (b) animatedSet.add(b);
    }
  }
  const animatedBones = Array.from(animatedSet);

  // Apply idle pose at t = 0.25 BEFORE computing Box3 normalization
  const rigSlugKey = normalizeFlyingSlug(slug);
  const boneOverrides = Object.prototype.hasOwnProperty.call(RIG_BONE_OVERRIDES, rigSlugKey)
    ? RIG_BONE_OVERRIDES[rigSlugKey]
    : null;
  for (const clip of anims.idle) {
    applyClipAdditive(clip, boneRecords, 0.25, 1);
  }
  applyBoneOverrides(boneRecords, boneOverrides);
  for (const rec of topLevelBones) {
    rec.idleBaselineY = rec.group.position.y;
  }
  bedrockRoot.updateMatrixWorld(true);

  const flyingTier = getFlyingTier(slug, compiledData);
  const wingBones = orderedRecords.filter((rec) => WING_BONE_RE.test(rec.name));
  const decorativeBones = orderedRecords.filter((rec) => DECORATIVE_BONE_RE.test(rec.name));
  const box = new THREE.Box3().setFromObject(bedrockRoot);
  let anchorMinY = box.isEmpty() ? 0 : box.min.y;
  let coreCenter = null;
  if (!box.isEmpty() && (flyingTier !== null || wingBones.length > 0)) {
    const excludeForAnchor = [...decorativeBones, ...wingBones];
    const coreBox = computeBoxExcludingBones(THREE, bedrockRoot, excludeForAnchor);
    if (!coreBox.isEmpty()) {
      const fullH = box.max.y - box.min.y;
      const coreH = coreBox.max.y - coreBox.min.y;
      if (coreH >= fullH * 0.14) {
        anchorMinY = coreBox.min.y;
        coreCenter = new THREE.Vector3();
        coreBox.getCenter(coreCenter);
      }
    }
  }
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  let shadowRadius = 0.36;
  let modelHeight = baseTarget * heightFactor;
  let rigRefSpan = baseTarget * heightFactor;

  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (Number.isFinite(maxDim) && maxDim > 1e-4) {
      const desiredH = baseTarget * heightFactor;
      if (isShowcase) {
        scale = Math.min(desiredH / Math.max(size.y, maxDim * 0.58), (baseTarget * 1.24) / maxDim);
        shadowRadius = clamp(Math.max(size.x, size.z) * scale * 0.42, 0.24, 0.58);
      } else {
        const bodyH = Math.max(size.y, maxDim * 0.42, 0.001);
        scale = Math.min(desiredH / bodyH, (desiredH * 2.35) / Math.max(maxDim, 0.001));
        shadowRadius = clamp(Math.max(size.x, size.z) * scale * 0.36, 0.22, 0.68);
      }
      offsetX = -(coreCenter ? coreCenter.x : center.x) * scale;
      offsetY = -anchorMinY * scale;
      offsetZ = -(coreCenter ? coreCenter.z : center.z) * scale;
      modelHeight = clamp(size.y * scale, 0.36, desiredH * 1.35);
      rigRefSpan = Math.max(
        (size.y * 0.97 + size.z * 0.23) * scale,
        Math.max(size.x, size.z) * scale * 0.52,
        0.36
      );
    }
  }

  const normGroup = new THREE.Group();
  bedrockRoot.scale.setScalar(scale);
  bedrockRoot.position.set(offsetX, offsetY, offsetZ);
  normGroup.add(bedrockRoot);

  const root = new THREE.Group();
  root.add(normGroup);

  const animState = {
    anims,
    boneRecords,
    orderedRecords,
    animatedBones,
    topLevelBones,
    isFlying: flyingTier !== null,
    flyingTier,
    boneOverrides,
    scale,
    baseMat,
    idleTime: 0.25 + Math.random() * 0.6,
    sleepTime: Math.random() * 0.6,
    nextBlinkMs: nowMs() + 2400 + Math.random() * 2600,
    blinkStartMs: 0,
    overlay: null,        // { clip, startMs, durationMs, holdEnd }
    faintState: null      // { clip, startMs, durationMs }
  };

  let hasDecorativeSpan = false;
  if (!isShowcase) {
    let fullSpanX = size.x * scale;
    let fullSpanY = size.y * scale;
    let fullSpanZ = size.z * scale;
    let bodySpanX = 0;
    let bodySpanY = 0;
    let bodySpanZ = 0;
    let coreSpanX = 0;
    let coreSpanY = 0;
    let coreSpanZ = 0;
    const coreExcl = (wingBones.length > 0 || decorativeBones.length > 0)
      ? [...decorativeBones, ...wingBones]
      : [];

    const measureSampleBoxes = () => {
      root.updateMatrixWorld(true);
      const sampleBox = new THREE.Box3().setFromObject(root, true);
      if (!sampleBox.isEmpty()) {
        const s = new THREE.Vector3();
        sampleBox.getSize(s);
        if (s.x > fullSpanX) fullSpanX = s.x;
        if (s.y > fullSpanY) fullSpanY = s.y;
        if (s.z > fullSpanZ) fullSpanZ = s.z;
      }
      if (decorativeBones.length > 0) {
        const bodyBox = computeBoxExcludingBones(THREE, root, decorativeBones);
        if (!bodyBox.isEmpty()) {
          const bs = new THREE.Vector3();
          bodyBox.getSize(bs);
          if (bs.x > bodySpanX) bodySpanX = bs.x;
          if (bs.y > bodySpanY) bodySpanY = bs.y;
          if (bs.z > bodySpanZ) bodySpanZ = bs.z;
        }
      }
      if (coreExcl.length > 0) {
        const coreBox = computeBoxExcludingBones(THREE, root, coreExcl);
        if (!coreBox.isEmpty()) {
          const cs = new THREE.Vector3();
          coreBox.getSize(cs);
          if (cs.x > coreSpanX) coreSpanX = cs.x;
          if (cs.y > coreSpanY) coreSpanY = cs.y;
          if (cs.z > coreSpanZ) coreSpanZ = cs.z;
        }
      }
    };

    if (anims.idle.length > 0) {
      const savedIdleTime = animState.idleTime;
      for (const sampleT of [0, 0.35, 0.75]) {
        animState.idleTime = sampleT;
        updateCobblemonAnim(animState, 0, 0, true, null);
        measureSampleBoxes();
      }
      animState.idleTime = savedIdleTime;
      updateCobblemonAnim(animState, 0, 0, true, null);
      root.updateMatrixWorld(true);
    } else if (coreExcl.length > 0) {
      measureSampleBoxes();
    }

    const effCoreX = coreSpanY > 0.15 ? coreSpanX : (bodySpanY > 0.15 ? bodySpanX : fullSpanX);
    const effCoreY = coreSpanY > 0.15 ? coreSpanY : (bodySpanY > 0.15 ? bodySpanY : fullSpanY);
    const effCoreZ = coreSpanY > 0.15 ? coreSpanZ : (bodySpanY > 0.15 ? bodySpanZ : fullSpanZ);
    const coreAspect = effCoreY / Math.max(effCoreX, effCoreZ, 0.001);
    const slugOverride = lookupVisualStandingHeight(slug);
    const isGiantHorizontal = slugOverride != null && slugOverride >= 2.3;
    const isFlatHorizontal = wingBones.length === 0 && coreAspect < 0.56 && !isGiantHorizontal;

    const fullProjH = fullSpanY * 0.97 + fullSpanZ * 0.23;
    const fullRefSpan = Math.max(fullProjH, fullSpanX * 0.86, fullSpanZ * 0.80, 0.36);
    rigRefSpan = fullRefSpan;

    if (isFlatHorizontal) {
      // Keep small horizontal swimmers (Feebas, Magikarp, Stunfisk, Luvdisc) scaled by full span.
      rigRefSpan = fullRefSpan;
    } else if (wingBones.length > 0 && coreSpanY > 0.15) {
      // Winged creatures anchor meter scale to core body height so wide wings never shrink them.
      const coreProjH = coreSpanY * 0.97 + coreSpanZ * 0.23;
      rigRefSpan = Math.max(coreProjH, coreSpanX * 0.50, fullSpanY * 0.72, 0.36);
      hasDecorativeSpan = fullSpanX > coreSpanX * 1.25 || fullSpanY > coreSpanY * 1.18;
    } else if (decorativeBones.length > 0 && bodySpanY > 0.15) {
      const bodyProjH = bodySpanY * 0.97 + bodySpanZ * 0.23;
      const bodyRefSpan = Math.max(bodyProjH, bodySpanX * 0.62, bodySpanZ * 0.52, 0.36);
      rigRefSpan = Math.min(fullRefSpan, Math.max(bodyRefSpan, fullRefSpan * 0.55));
      hasDecorativeSpan = fullSpanX > bodySpanX * 1.25 || fullSpanY > bodySpanY * 1.18;
    } else {
      // Upright species & giant whales weight projected height without tail/depth crushing scale.
      rigRefSpan = Math.max(fullProjH, fullSpanX * 0.56, fullSpanZ * 0.48, 0.36);
    }
  }

  const stablePose = measureStableRigBounds(THREE, root, animState, {
    rotX: isShowcase ? 0 : 0.23,
    rotY: isShowcase ? 0 : Math.PI,
    excludeWingBones: true
  });

  if (!isShowcase && stablePose.coreH > 0.15) {
    const slugOverride = lookupVisualStandingHeight(slug);
    const isGiantHorizontal = slugOverride != null && slugOverride >= 2.3;
    const hasDecRibbon = decorativeBones.length > 0 && (
      stablePose.restW > stablePose.coreW * 1.35 || stablePose.restH > stablePose.coreH * 1.25
    );
    const flatH = Math.min(stablePose.coreH, stablePose.restH);
    const flatAspect = flatH / Math.max(stablePose.coreW, stablePose.restD, 0.001);
    const isFlatHorizontal = wingBones.length === 0 && !hasDecRibbon && !isGiantHorizontal && (
      flatAspect < 0.56 && Math.max(stablePose.restW, stablePose.restD) >= 2.85 && stablePose.restH <= 1.60
    );
    if (isFlatHorizontal) {
      // Keep small horizontal swimmers (Feebas, Magikarp, Stunfisk, Luvdisc) scaled by full span.
      rigRefSpan = Math.max(stablePose.restH, stablePose.restW * 0.86, stablePose.restD * 0.80, 0.36);
      hasDecorativeSpan = false;
    } else {
      // Anchor meter scale directly to the rendered core body height (`stablePose.coreH`)
      // so `bodyHeightPx === effectiveHeightM * pxPerMeter` cleanly across [0.16m..3.95m]!
      rigRefSpan = Math.max(stablePose.coreH, 0.36);
      if (wingBones.length > 0 || hasDecRibbon) {
        hasDecorativeSpan = stablePose.restW > stablePose.coreW * 1.25 || stablePose.restH > stablePose.coreH * 1.18;
      }
    }
  }

  return {
    root,
    animState,
    baseMat,
    disposables,
    shadowRadius,
    modelHeight,
    rigRefSpan,
    hasDecorativeSpan,
    flyingTier,
    isFlying: flyingTier !== null,
    stablePose
  };
}

export function updateCobblemonAnim(animState, dt, tMs, reduced, statuses) {
  if (!animState) return;
  const { anims, boneRecords, animatedBones, topLevelBones, scale } = animState;

  // Reset animated bones to bind pose
  for (let i = 0; i < animatedBones.length; i++) {
    const b = animatedBones[i];
    const g = b.group;
    g.position.set(b.basePos[0], b.basePos[1], b.basePos[2]);
    g.rotation.set(b.baseRot[0], b.baseRot[1], b.baseRot[2]);
    g.scale.set(1, 1, 1);
  }

  const isFainted = Boolean(animState.faintState);
  const isSleep = !isFainted && statuses && statuses.has('sleep');
  const isParalyze = !isFainted && statuses && statuses.has('paralyze');
  const isBurn = !isFainted && statuses && statuses.has('burn');
  const isPoison = !isFainted && statuses && statuses.has('poison');

  // Speed modulation by Special Status Condition
  let speedMult = 1.0;
  if (isParalyze) speedMult = 0.12;
  else if (isPoison) speedMult = 0.62;
  else if (isBurn) speedMult = 1.28;
  else if (isSleep) speedMult = 0.55;

  if (!reduced) {
    if (isSleep) animState.sleepTime += dt * 0.55;
    else animState.idleTime += dt * speedMult;
  }

  // 1. Faint state takes full control and holds final frame smoothly
  if (isFainted) {
    const fs = animState.faintState;
    const elapsed = Math.max(0, tMs - fs.startMs);
    if (fs.clip) {
      const fScale = fs.speedScale || 1;
      applyClipAdditive(fs.clip, boneRecords, (elapsed / fScale) * 0.001, 1, false);
    } else {
      for (let i = 0; i < anims.idle.length; i++) {
        applyClipAdditive(anims.idle[i], boneRecords, animState.idleTime, 1);
      }
    }
    return;
  }

  // 2. Sleep or normal Idle layer
  if (isSleep && anims.sleep) {
    applyClipAdditive(anims.sleep, boneRecords, animState.sleepTime, 1, true);
  } else {
    for (let i = 0; i < anims.idle.length; i++) {
      applyClipAdditive(anims.idle[i], boneRecords, animState.idleTime, 1);
    }
  }

  // 3. Periodic blink (skip while sleeping)
  if (anims.blink && !reduced && !isSleep) {
    const blinkLenMs = Math.max(120, (anims.blink.len || 0.22) * 1000);
    if (animState.blinkStartMs > 0) {
      const elapsed = tMs - animState.blinkStartMs;
      if (elapsed >= 0 && elapsed <= blinkLenMs) {
        applyClipAdditive(anims.blink, boneRecords, elapsed * 0.001, 1);
      } else {
        animState.blinkStartMs = 0;
        animState.nextBlinkMs = tMs + 3500 + Math.random() * 2000;
      }
    } else if (tMs >= animState.nextBlinkMs) {
      animState.blinkStartMs = tMs;
      applyClipAdditive(anims.blink, boneRecords, 0, 1);
    }
  }

  // 4. One-shot attack / special / recoil overlay with smooth fade-in/out
  if (animState.overlay) {
    const ov = animState.overlay;
    const elapsed = tMs - ov.startMs;
    if (elapsed >= 0 && elapsed < ov.durationMs) {
      const ovScale = ov.speedScale || 1;
      const fadeIn = clamp(elapsed / (80 * ovScale), 0, 1);
      const fadeOut = clamp((ov.durationMs - elapsed) / (140 * ovScale), 0, 1);
      const w = Math.min(fadeIn, fadeOut);
      applyClipAdditive(ov.clip, boneRecords, (elapsed / ovScale) * 0.001, w);
    } else if (elapsed >= ov.durationMs) {
      animState.overlay = null;
    }
  }

  // 5. Grounding guard: keep top-level root bone Y within [0, 0.10] world units of baseline during idle
  if (!isSleep && !animState.overlay && scale > 1e-4) {
    const maxLiftLocal = 0.10 / scale;
    const minDropLocal = -0.02 / scale;
    for (let i = 0; i < topLevelBones.length; i++) {
      const b = topLevelBones[i];
      const deltaY = b.group.position.y - b.idleBaselineY;
      if (deltaY > maxLiftLocal) b.group.position.y = b.idleBaselineY + maxLiftLocal;
      else if (deltaY < minDropLocal) b.group.position.y = b.idleBaselineY + minDropLocal;
    }
  }
  if (animState.boneOverrides) {
    applyBoneOverrides(boneRecords, animState.boneOverrides);
  }
}

export function triggerCobblemonOverlay(animState, clipKey, startMs = nowMs(), speedScale = 1) {
  if (!animState || !animState.anims) return false;
  let clip = null;
  if (clipKey === 'special') {
    clip = animState.anims.special || animState.anims.attack;
  } else if (clipKey === 'attack') {
    clip = animState.anims.attack || animState.anims.special;
  } else {
    clip = animState.anims[clipKey];
  }
  if (!clip) return false;
  const sc = Math.max(1, Number(speedScale) || 1);
  const defaultSec = clipKey === 'recoil' ? 0.55 : 0.85;
  const rawMs = (clip.len > 0 ? clip.len : defaultSec) * 1000;
  const durationMs = (clipKey === 'recoil'
    ? clamp(rawMs, 350, 900)
    : clamp(rawMs, 480, 1400)) * sc;
  animState.overlay = { clip, startMs, durationMs, speedScale: sc };
  return true;
}

// ---------------------------------------------------------------------------
// 4. 3D Pixel Special Status Condition VFX (Sleep / Paralyze / Burn / Poison / Confuse)
// ---------------------------------------------------------------------------

function getSleepZTexture(THREE) {
  if (cachedSleepZTex) return cachedSleepZTex;
  if (!hasBrowserDom()) return null;
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 32;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, 32, 32);
  // Crisp blocky pixel 'Z' with dark outline & sky-white fill
  const px = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  // Outline
  px(4, 3, 24, 7, '#0f172a');
  px(18, 9, 9, 5, '#0f172a');
  px(13, 13, 10, 6, '#0f172a');
  px(7, 17, 10, 6, '#0f172a');
  px(4, 22, 24, 7, '#0f172a');
  // Sky-white core
  px(6, 5, 20, 4, '#e0f2fe');
  px(20, 9, 5, 4, '#bae6fd');
  px(15, 13, 6, 4, '#7dd3fc');
  px(9, 17, 6, 5, '#bae6fd');
  px(6, 24, 20, 4, '#ffffff');

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedSleepZTex = tex;
  return tex;
}

function createStatusVfxController(THREE, modelHeight) {
  const group = new THREE.Group();
  const disposables = [];
  const cubeGeo = new THREE.BoxGeometry(1, 1, 1);
  disposables.push(cubeGeo);

  // Sleep Z sprites (3 rising pixel Zs)
  const sleepGroup = new THREE.Group();
  const zTex = getSleepZTexture(THREE);
  const sleepSprites = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.SpriteMaterial({
      map: zTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });
    disposables.push(mat);
    const sp = new THREE.Sprite(mat);
    sleepGroup.add(sp);
    sleepSprites.push({ sp, mat, phase: i / 3 });
  }
  sleepGroup.visible = false;
  group.add(sleepGroup);

  // Paralyze golden spark cubes (6 popping around body)
  const paraGroup = new THREE.Group();
  const paraMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  disposables.push(paraMat);
  const paraCubes = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(cubeGeo, paraMat);
    paraGroup.add(m);
    paraCubes.push({ m, ang: (i / 6) * Math.PI * 2, hFrac: 0.25 + (i % 3) * 0.28, phase: i * 1.1 });
  }
  paraGroup.visible = false;
  group.add(paraGroup);

  // Burn rising orange/gold ember cubes (6)
  const burnGroup = new THREE.Group();
  const burnMats = [
    new THREE.MeshBasicMaterial({ color: 0xf97316 }),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24 }),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  ];
  disposables.push(...burnMats);
  const burnCubes = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(cubeGeo, burnMats[i % 3]);
    burnGroup.add(m);
    burnCubes.push({ m, ang: (i / 6) * Math.PI * 2, rad: 0.28 + (i % 2) * 0.16, phase: i / 6 });
  }
  burnGroup.visible = false;
  group.add(burnGroup);

  // Poison rising violet bubble cubes (5)
  const poisonGroup = new THREE.Group();
  const poisonMats = [
    new THREE.MeshBasicMaterial({ color: 0xa855f7 }),
    new THREE.MeshBasicMaterial({ color: 0xd8b4fe })
  ];
  disposables.push(...poisonMats);
  const poisonCubes = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(cubeGeo, poisonMats[i % 2]);
    poisonGroup.add(m);
    poisonCubes.push({ m, ang: (i / 5) * Math.PI * 2 + 0.4, rad: 0.26 + (i % 2) * 0.14, phase: i / 5 });
  }
  poisonGroup.visible = false;
  group.add(poisonGroup);

  // Confuse 3 orbiting golden pixel star cubes above head
  const confuseGroup = new THREE.Group();
  const confuseMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  disposables.push(confuseMat);
  const confuseCubes = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(cubeGeo, confuseMat);
    confuseGroup.add(m);
    confuseCubes.push({ m, offset: (i / 3) * Math.PI * 2 });
  }
  confuseGroup.visible = false;
  group.add(confuseGroup);

  const headY = Math.max(0.55, modelHeight * 1.06);
  const bodyY = Math.max(0.28, modelHeight * 0.52);

  function update(statuses, tSec, reduced) {
    const hasSleep = Boolean(statuses && statuses.has('sleep'));
    const hasPara = Boolean(statuses && statuses.has('paralyze'));
    const hasBurn = Boolean(statuses && statuses.has('burn'));
    const hasPoison = Boolean(statuses && statuses.has('poison'));
    const hasConfuse = Boolean(statuses && statuses.has('confuse'));

    sleepGroup.visible = hasSleep;
    if (hasSleep) {
      for (const item of sleepSprites) {
        const p = reduced ? (item.phase * 0.7 + 0.15) : ((tSec * 0.45 + item.phase) % 1);
        const s = lerp(0.11, 0.24, p);
        item.sp.scale.set(s, s, 1);
        item.sp.position.set(Math.sin(p * Math.PI * 2) * 0.12 + p * 0.14, headY + p * 0.48, 0.12);
        item.mat.opacity = p < 0.2 ? (p / 0.2) : (p > 0.75 ? (1 - p) / 0.25 : 0.95);
      }
    }

    paraGroup.visible = hasPara;
    if (hasPara) {
      const cycle = tSec % 1.3;
      const spasm = cycle < 0.22;
      for (const c of paraCubes) {
        const flick = Math.sin(tSec * 28 + c.phase) > (spasm ? -0.4 : 0.45);
        c.m.visible = reduced || flick;
        const rad = 0.34 + (spasm ? 0.10 : 0.02);
        const a = c.ang + (spasm ? tSec * 6 : 0);
        const sz = spasm ? 0.085 : 0.055;
        c.m.scale.set(sz, sz * 1.5, sz);
        c.m.position.set(Math.cos(a) * rad, modelHeight * c.hFrac, Math.sin(a) * rad);
        c.m.rotation.set(tSec * 8, tSec * 6, c.phase);
      }
    }

    burnGroup.visible = hasBurn;
    if (hasBurn) {
      for (const c of burnCubes) {
        const p = reduced ? c.phase : ((tSec * 0.95 + c.phase) % 1);
        const sz = lerp(0.085, 0.025, p);
        c.m.scale.set(sz, sz, sz);
        c.m.position.set(
          Math.cos(c.ang + p * 1.8) * c.rad,
          0.08 + p * (modelHeight * 0.95),
          Math.sin(c.ang + p * 1.8) * c.rad
        );
        c.m.rotation.set(p * 4, p * 5, 0);
      }
    }

    poisonGroup.visible = hasPoison;
    if (hasPoison) {
      for (const c of poisonCubes) {
        const p = reduced ? c.phase : ((tSec * 0.65 + c.phase) % 1);
        const sz = (p < 0.8 ? lerp(0.045, 0.095, p / 0.8) : lerp(0.095, 0.01, (p - 0.8) / 0.2));
        c.m.scale.set(sz, sz, sz);
        c.m.position.set(
          Math.cos(c.ang + Math.sin(p * 4) * 0.3) * c.rad,
          0.12 + p * (modelHeight * 0.92),
          Math.sin(c.ang + Math.sin(p * 4) * 0.3) * c.rad
        );
      }
    }

    confuseGroup.visible = hasConfuse;
    if (hasConfuse) {
      const spin = reduced ? 0.4 : tSec * 3.4;
      for (const c of confuseCubes) {
        const a = spin + c.offset;
        c.m.scale.set(0.085, 0.085, 0.085);
        c.m.position.set(Math.cos(a) * 0.34, headY + 0.06 + Math.sin(a * 2) * 0.04, Math.sin(a) * 0.34);
        c.m.rotation.set(a, a * 1.4, Math.PI * 0.25);
      }
    }

    // Return subtle procedural body posture offsets & emissive tint
    let bodyRotX = 0;
    let bodyRotZ = 0;
    let bodyRotY = 0;
    let bodyPosX = 0;
    let bodyPosY = 0;
    if (!reduced) {
      if (hasSleep) {
        bodyRotX += 0.14;
        bodyRotZ += Math.sin(tSec * 1.2) * 0.05;
      }
      if (hasPara) {
        const cyc = tSec % 1.3;
        if (cyc < 0.20) {
          bodyPosX += Math.sin(tSec * 85) * 0.055;
          bodyRotZ += Math.sin(tSec * 70) * 0.07;
        }
      }
      if (hasPoison) {
        bodyRotX += 0.10;
        bodyPosY -= 0.02;
      }
      if (hasConfuse) {
        bodyRotZ += Math.sin(tSec * 4.2) * 0.13;
        bodyRotY += Math.cos(tSec * 2.8) * 0.18;
      }
    }
    return { bodyRotX, bodyRotY, bodyRotZ, bodyPosX, bodyPosY, bodyY };
  }

  function dispose() {
    for (const d of disposables) {
      try { if (d && typeof d.dispose === 'function') d.dispose(); } catch {}
    }
    disposables.length = 0;
  }

  return { group, update, dispose };
}

function updateMaterialEmissive(baseMat, statuses, tSec, hitFlashFrac) {
  if (!baseMat || !baseMat.emissive) return;
  if (hitFlashFrac > 0) {
    // Crisp white-crimson hit flash
    baseMat.emissive.setRGB(0.85 * hitFlashFrac, 0.38 * hitFlashFrac, 0.35 * hitFlashFrac);
    return;
  }
  if (statuses && statuses.has('burn')) {
    const p = 0.16 + 0.16 * (0.5 + 0.5 * Math.sin(tSec * 6.5));
    baseMat.emissive.setRGB(p * 1.1, p * 0.32, 0.02);
    return;
  }
  if (statuses && statuses.has('poison')) {
    const p = 0.14 + 0.14 * (0.5 + 0.5 * Math.sin(tSec * 3.8));
    baseMat.emissive.setRGB(p * 0.65, p * 0.10, p * 0.95);
    return;
  }
  if (statuses && statuses.has('paralyze')) {
    const cyc = tSec % 1.3;
    const p = cyc < 0.20 ? 0.35 : 0.04;
    baseMat.emissive.setRGB(p, p * 0.85, p * 0.1);
    return;
  }
  baseMat.emissive.setRGB(0, 0, 0);
}

// ---------------------------------------------------------------------------
// 5. Lazy Three.js + Cached Cobblemon Asset Loaders
// ---------------------------------------------------------------------------

async function loadThree() {
  if (!hasBrowserDom()) return null;
  if (!threeBundlePromise) {
    threeBundlePromise = import('three')
      .then(THREE => ({ THREE }))
      .catch(() => {
        threeBundlePromise = null;
        return null;
      });
  }
  return threeBundlePromise;
}

async function fetchCobblemonJsonCached(jsonUrl) {
  if (!jsonUrl) return null;
  if (cobblemonJsonCache.has(jsonUrl)) return cobblemonJsonCache.get(jsonUrl);
  const task = (async () => {
    try {
      const res = await fetch(jsonUrl);
      if (!res.ok) return null;
      const raw = await res.json();
      if (!raw || !raw.geo || !Array.isArray(raw.geo.bones)) return null;
      return { geo: raw.geo, anims: compileAnims(raw.anims) };
    } catch {
      return null;
    }
  })();
  cobblemonJsonCache.set(jsonUrl, task);
  const result = await task;
  if (!result) cobblemonJsonCache.delete(jsonUrl);
  return result;
}

async function fetchPixelTextureCached(THREE, texUrl) {
  if (!texUrl || !THREE) return null;
  if (cobblemonTexCache.has(texUrl)) return cobblemonTexCache.get(texUrl);
  const task = new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      texUrl,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
  cobblemonTexCache.set(texUrl, task);
  const result = await task;
  if (!result) cobblemonTexCache.delete(texUrl);
  return result;
}

async function fetchCobblemonBundle(THREE, spec) {
  if (!spec || !spec.jsonUrl || !spec.texUrl) return null;
  const [compiledData, baseTex, emiTex] = await Promise.all([
    fetchCobblemonJsonCached(spec.jsonUrl),
    fetchPixelTextureCached(THREE, spec.texUrl),
    spec.emiUrl ? fetchPixelTextureCached(THREE, spec.emiUrl) : Promise.resolve(null)
  ]);
  if (!compiledData || !baseTex) return null;
  return { compiledData, baseTex, emiTex };
}

// ---------------------------------------------------------------------------
// 6. Shared Studio Lighting & Ground Contact Shadow Disc
// ---------------------------------------------------------------------------

const arenaLight = {
  hemiSky: 0xf5f9ff, hemiGround: 0x566a87, hemiInt: 0.72,
  keyColor: 0xfff8eb, keyInt: 2.38, keyPos: [4.0, 5.4, 2.8],
  rimColor: 0x7dd3fc, rimInt: 1.48, rimPos: [-4.0, 3.2, -3.4],
  backRimColor: 0xffe8cc, backRimInt: 0.92,
  bounceColor: 0xffe2d6, bounceInt: 0.46, bouncePos: [0.4, -2.6, 2.5],
  shadowColor: 0x0f172a, shadowOpacity: 0.38
};
const trainingLight = {
  ...arenaLight,
  hemiSky: 0xf0f6ff, hemiGround: 0x475569, hemiInt: 0.74,
  keyColor: 0xffffff, keyInt: 2.42, keyPos: [3.6, 5.8, 3.0],
  rimColor: 0x93c5fd, rimInt: 1.54,
  backRimColor: 0xe0f2fe, backRimInt: 0.94,
  bounceColor: 0xe2e8f0, bounceInt: 0.48,
  shadowColor: 0x0f172a, shadowOpacity: 0.37
};
const cityLight = {
  ...arenaLight,
  hemiSky: 0xf4f8ff, hemiGround: 0x7c5e4d, hemiInt: 0.74,
  keyColor: 0xfff1d6, keyInt: 2.46, keyPos: [4.2, 5.4, 2.8],
  rimColor: 0x60a5fa, rimInt: 1.46,
  backRimColor: 0xfde68a, backRimInt: 0.90,
  bounceColor: 0xfed7aa, bounceInt: 0.50,
  shadowColor: 0x1e1b2e, shadowOpacity: 0.38
};
const sunlight = {
  hemiSky: 0xedf8ff, hemiGround: 0x3b7a4c, hemiInt: 0.76,
  keyColor: 0xfff0c4, keyInt: 2.48, keyPos: [4.2, 5.2, 2.6],
  rimColor: 0x93c5fd, rimInt: 1.38, rimPos: [-4.0, 3.2, -3.4],
  backRimColor: 0xfef08a, backRimInt: 0.92,
  bounceColor: 0x86efac, bounceInt: 0.56, bouncePos: [0, -2.8, 2.2],
  shadowColor: 0x082012, shadowOpacity: 0.40
};
const trailLight = {
  ...sunlight,
  hemiSky: 0xe8f7ff, hemiGround: 0x2f6f46, hemiInt: 0.75,
  keyColor: 0xffefc0, keyInt: 2.52, keyPos: [4.4, 5.4, 2.4],
  rimColor: 0x7dd3fc, rimInt: 1.46,
  backRimColor: 0xfde68a, backRimInt: 0.96,
  bounceColor: 0x4ade80, bounceInt: 0.62,
  shadowColor: 0x072315, shadowOpacity: 0.40
};
const forestLight = {
  ...sunlight,
  hemiSky: 0xdff5eb, hemiGround: 0x1f593b, hemiInt: 0.70,
  keyColor: 0xffe8b0, keyInt: 2.46, keyPos: [3.8, 5.8, 2.2],
  rimColor: 0x5eead4, rimInt: 1.54,
  backRimColor: 0xfcd34d, backRimInt: 0.98,
  bounceColor: 0x34d399, bounceInt: 0.68,
  shadowColor: 0x051f14, shadowOpacity: 0.42
};
const craterLight = {
  hemiSky: 0xdbeafe, hemiGround: 0x26354d, hemiInt: 0.64,
  keyColor: 0xffe6a3, keyInt: 2.56, keyPos: [1.8, 6.4, 2.0],
  rimColor: 0x38bdf8, rimInt: 1.82, rimPos: [-4.0, 3.0, -3.4],
  backRimColor: 0x67e8f9, backRimInt: 1.04,
  bounceColor: 0x64748b, bounceInt: 0.62, bouncePos: [0, -2.6, 2.2],
  shadowColor: 0x071222, shadowOpacity: 0.44
};
const prismLight = {
  ...craterLight,
  hemiSky: 0xe0e7ff, hemiGround: 0x2c2e54, hemiInt: 0.66,
  keyColor: 0xffebb8, keyInt: 2.52, keyPos: [1.6, 6.4, 2.2],
  rimColor: 0x22d3ee, rimInt: 1.88,
  backRimColor: 0xc084fc, backRimInt: 1.02,
  bounceColor: 0x818cf8, bounceInt: 0.68,
  shadowColor: 0x0b1026, shadowOpacity: 0.44
};
const neonLight = {
  hemiSky: 0xc4b5fd, hemiGround: 0x2e1b4d, hemiInt: 0.58,
  keyColor: 0xfff2dc, keyInt: 2.30, keyPos: [3.6, 5.4, 2.6],
  rimColor: 0x00e5ff, rimInt: 1.95, rimPos: [-3.8, 3.0, -3.2],
  backRimColor: 0xf472b6, backRimInt: 0.98,
  bounceColor: 0xff2e63, bounceInt: 1.05, bouncePos: [2.4, -2.2, 2.0],
  shadowColor: 0x040610, shadowOpacity: 0.44
};
const arcadeLight = {
  ...neonLight,
  hemiSky: 0xd8b4fe, hemiGround: 0x1e1b4b, hemiInt: 0.60,
  keyColor: 0xf5f3ff, keyInt: 2.36, keyPos: [3.2, 5.6, 2.8],
  rimColor: 0x38bdf8, rimInt: 2.02,
  backRimColor: 0xfb7185, backRimInt: 1.00,
  bounceColor: 0xe879f9, bounceInt: 0.94,
  shadowColor: 0x050714, shadowOpacity: 0.45
};
const oceanLight = {
  hemiSky: 0xbae6fd, hemiGround: 0x1e3554, hemiInt: 0.64,
  keyColor: 0xeef6ff, keyInt: 2.38, keyPos: [3.8, 5.6, 2.4],
  rimColor: 0xfbbf24, rimInt: 1.52, rimPos: [-4.0, 3.2, -3.4],
  backRimColor: 0x7dd3fc, backRimInt: 0.94,
  bounceColor: 0x38bdf8, bounceInt: 0.85, bouncePos: [0, -2.6, 2.4],
  shadowColor: 0x030914, shadowOpacity: 0.40
};
const templeLight = {
  ...oceanLight,
  hemiSky: 0x99f6e4, hemiGround: 0x13384a, hemiInt: 0.62,
  keyColor: 0xdcfce7, keyInt: 2.32, keyPos: [2.4, 6.2, 2.2],
  rimColor: 0x2dd4bf, rimInt: 1.78,
  backRimColor: 0x67e8f9, backRimInt: 1.00,
  bounceColor: 0x0ea5e9, bounceInt: 0.88,
  shadowColor: 0x02121a, shadowOpacity: 0.44
};
const lanternLight = {
  ...arenaLight, keyColor: 0xffedd0, rimColor: 0xffb156, rimInt: 1.72,
  backRimColor: 0xfcd34d, backRimInt: 0.94,
  bounceColor: 0xffb674, bounceInt: 0.62, shadowColor: 0x302031, shadowOpacity: 0.40
};
const barrierLight = {
  ...lanternLight,
  hemiSky: 0xddd6fe, hemiGround: 0x2e1f47, hemiInt: 0.64,
  keyColor: 0xfef3c7, keyInt: 2.34,
  rimColor: 0xa78bfa, rimInt: 1.82,
  backRimColor: 0xfbbf24, backRimInt: 0.96,
  bounceColor: 0x818cf8, bounceInt: 0.66,
  shadowColor: 0x1a102e, shadowOpacity: 0.43
};
const antiquityLight = {
  ...lanternLight,
  hemiSky: 0xfef3c7, hemiGround: 0x6b4b32, hemiInt: 0.72,
  keyColor: 0xffe4b5, keyInt: 2.48, keyPos: [4.2, 5.2, 2.6],
  rimColor: 0xf59e0b, rimInt: 1.66,
  backRimColor: 0xfde68a, backRimInt: 0.96,
  bounceColor: 0xfdba74, bounceInt: 0.64,
  shadowColor: 0x291a0e, shadowOpacity: 0.42
};
const stationLight = {
  ...lanternLight,
  hemiSky: 0xcbd5e1, hemiGround: 0x334155, hemiInt: 0.64,
  keyColor: 0xffe7c2, keyInt: 2.28, keyPos: [3.4, 5.2, 2.6],
  rimColor: 0xfb923c, rimInt: 1.76,
  backRimColor: 0x94a3b8, backRimInt: 0.94,
  bounceColor: 0x64748b, bounceInt: 0.56,
  shadowColor: 0x0f172a, shadowOpacity: 0.43
};
const nurseryLight = {
  ...lanternLight,
  hemiSky: 0xfffbeb, hemiGround: 0x8a6d5c, hemiInt: 0.78,
  keyColor: 0xfff5e0, keyInt: 2.36, keyPos: [3.8, 5.6, 3.0],
  rimColor: 0xfda4af, rimInt: 1.48,
  backRimColor: 0xfef08a, backRimInt: 0.88,
  bounceColor: 0xfde68a, bounceInt: 0.56,
  shadowColor: 0x312028, shadowOpacity: 0.35
};

// Reflect the environment on the pieces, without changing their materials.
const THEME_LIGHT_PALETTES = {
  swiss: arenaLight,
  training: trainingLight,
  city: cityLight,
  plains: sunlight,
  trail: trailLight,
  forest: forestLight,
  park: trailLight,
  barrier: barrierLight,
  antiquity: antiquityLight,
  station: stationLight,
  nursery: nurseryLight,
  prism: prismLight,
  rainbow: prismLight,
  cave: craterLight,
  plaza: neonLight,
  arcade: arcadeLight,
  shore: oceanLight,
  crater: craterLight,
  temple: templeLight
};

function createStudioEnvMap(THREE, renderer) {
  if (!THREE || !renderer || typeof THREE.PMREMGenerator !== 'function') return null;
  let pmrem = null;
  const tempDisposables = [];
  try {
    pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x243046);

    const addLightCard = (w, h, pos, target, r, g, b, mult) => {
      const geo = new THREE.PlaneGeometry(w, h);
      const col = new THREE.Color(r, g, b).multiplyScalar(mult);
      const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(target[0], target[1], target[2]);
      envScene.add(mesh);
      tempDisposables.push(geo, mat);
    };

    // Softbox studio enclosure for crisp PBR reflections & vibrant Wyndon daylight
    addLightCard(10, 10, [0, 6.2, 0], [0, 0, 0], 0.96, 0.98, 1.0, 1.55);
    addLightCard(7, 7, [5.2, 4.4, 4.0], [0, 0, 0], 1.0, 0.94, 0.86, 2.65);
    addLightCard(6, 7, [-5.2, 3.2, -3.8], [0, 0, 0], 0.62, 0.85, 1.0, 2.05);
    addLightCard(7, 4, [4.8, -1.6, -2.2], [0, 0, 0], 1.0, 0.90, 0.84, 0.78);
    addLightCard(12, 12, [0, -4.6, 0], [0, 0, 0], 0.72, 0.76, 0.84, 0.52);

    const envRT = pmrem.fromScene(envScene, 0.035);
    for (const d of tempDisposables) {
      try { d.dispose(); } catch {}
    }
    pmrem.dispose();
    return { envRT, envMap: envRT.texture };
  } catch {
    for (const d of tempDisposables) {
      try { d.dispose(); } catch {}
    }
    if (pmrem) {
      try { pmrem.dispose(); } catch {}
    }
    return null;
  }
}

function createSoftShadowTexture(THREE) {
  if (!hasBrowserDom()) return null;
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 14, 24, 0.60)');
  grad.addColorStop(0.52, 'rgba(10, 14, 24, 0.28)');
  grad.addColorStop(1, 'rgba(10, 14, 24, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  return tex;
}

function applyThemeLights(rig, theme = 'swiss', shadowHelper = null) {
  if (!rig) return;
  const pal = THEME_LIGHT_PALETTES[theme] || THEME_LIGHT_PALETTES.swiss;
  if (rig.hemi) {
    rig.hemi.color.setHex(pal.hemiSky);
    rig.hemi.groundColor.setHex(pal.hemiGround);
    rig.hemi.intensity = pal.hemiInt;
  }
  if (rig.key) {
    rig.key.color.setHex(pal.keyColor);
    rig.key.intensity = pal.keyInt;
    rig.key.position.set(pal.keyPos[0], pal.keyPos[1], pal.keyPos[2]);
  }
  if (rig.rim) {
    rig.rim.color.setHex(pal.rimColor);
    rig.rim.intensity = pal.rimInt;
    rig.rim.position.set(pal.rimPos[0], pal.rimPos[1], pal.rimPos[2]);
  }
  if (rig.backRim) {
    rig.backRim.color.setHex(pal.backRimColor ?? pal.rimColor);
    rig.backRim.intensity = pal.backRimInt ?? 0.92;
  }
  if (rig.bounce) {
    rig.bounce.color.setHex(pal.bounceColor);
    rig.bounce.intensity = pal.bounceInt;
    rig.bounce.position.set(pal.bouncePos[0], pal.bouncePos[1], pal.bouncePos[2]);
  }
  rig.baseKeyInt = pal.keyInt;
  rig.baseRimInt = pal.rimInt;
  rig.baseBackRimInt = pal.backRimInt ?? 0.92;
  if (shadowHelper && shadowHelper.castMat) {
    shadowHelper.castMat.color.setHex(pal.shadowColor);
    shadowHelper.baseCastOpacity = pal.shadowOpacity;
    shadowHelper.castMat.opacity = pal.shadowOpacity;
  }
}

function addStudioLights(THREE, scene, theme = 'swiss', { overheadShadow = false, side = 'ai' } = {}) {
  const hemi = new THREE.HemisphereLight(0xf4f8ff, 0x475569, 0.85);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff5e4, 2.55);
  key.position.set(3.2, 5.8, 3.6);
  key.target.position.set(0, 0.65, 0);
  scene.add(key.target);

  const shadowSource = overheadShadow
    ? new THREE.DirectionalLight(0xffffff, 0.001)
    : key;
  if (overheadShadow) {
    // Cast a tight near-vertical shadow straight underneath each card so elevated birds
    // stay centered with zero spill onto neighbor cards and zero scissor-edge clipping.
    shadowSource.position.set(0.45, 7.6, 0.35);
    shadowSource.target.position.set(0, 0, 0);
    scene.add(shadowSource.target);
    scene.add(shadowSource);
  }
  key.castShadow = !overheadShadow;
  shadowSource.castShadow = true;
  if (shadowSource.shadow) {
    shadowSource.shadow.mapSize.set(512, 512);
    shadowSource.shadow.camera.near = 0.5;
    shadowSource.shadow.camera.far = 20;
    const frustum = overheadShadow ? 2.15 : 2.8;
    shadowSource.shadow.camera.left = -frustum;
    shadowSource.shadow.camera.right = frustum;
    shadowSource.shadow.camera.top = frustum;
    shadowSource.shadow.camera.bottom = -frustum;
    shadowSource.shadow.bias = -0.0015;
    shadowSource.shadow.normalBias = 0.025;
    shadowSource.shadow.radius = overheadShadow ? 3.0 : 2.4;
  }
  scene.add(key);

  const rim = new THREE.DirectionalLight(0x7dd3fc, 1.45);
  rim.position.set(-3.8, 3.2, -3.4);
  scene.add(rim);

  const bounce = new THREE.DirectionalLight(0xffd6c9, 0.55);
  bounce.position.set(0.4, -2.6, 2.5);
  scene.add(bounce);

  // Dedicated sculpted back-rim separation light for rear-facing player Pokémon (Math.PI)
  // so ears, flames, tails, and wings carve out crisply without brightening matte white cards.
  let backRim = null;
  if (side === 'player') {
    backRim = new THREE.DirectionalLight(0xffe8cc, 0.92);
    backRim.position.set(3.4, 2.8, -3.6);
    scene.add(backRim);
  }

  const rig = {
    hemi, key, rim, backRim, bounce,
    shadowLight: overheadShadow ? shadowSource : null,
    baseKeyInt: 2.38,
    baseRimInt: 1.48,
    baseBackRimInt: 0.92
  };
  applyThemeLights(rig, theme);
  return rig;
}

function createGroundShadowMesh(THREE, radius = 0.42, theme = 'swiss', { tightCast = false, ringColor = null } = {}) {
  const geo = new THREE.CircleGeometry(radius, 32);
  const tex = createSoftShadowTexture(THREE);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.58,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.set(0, 0.004, 0);

  const pal = THEME_LIGHT_PALETTES[theme] || THEME_LIGHT_PALETTES.swiss;
  const planeSize = tightCast ? 2.3 : 6.4;
  const castGeo = new THREE.PlaneGeometry(planeSize, planeSize);
  const castMat = new THREE.ShadowMaterial({
    color: pal.shadowColor,
    opacity: pal.shadowOpacity,
    transparent: true,
    depthWrite: false
  });
  const castMesh = new THREE.Mesh(castGeo, castMat);
  castMesh.rotation.x = -Math.PI * 0.5;
  castMesh.receiveShadow = true;
  castMesh.position.set(0, -0.002, 0);

  let ringMesh = null;
  let ringGeo = null;
  let ringMat = null;
  let discMesh = null;
  let discGeo = null;
  let discMat = null;
  if (ringColor != null) {
    discGeo = new THREE.CircleGeometry(0.92, 32);
    discMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.18,
      depthWrite: false
    });
    discMesh = new THREE.Mesh(discGeo, discMat);
    discMesh.rotation.x = -Math.PI * 0.5;
    discMesh.position.set(0, -0.0025, 0);

    ringGeo = new THREE.RingGeometry(0.89, 1.0, 36);
    ringMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI * 0.5;
    ringMesh.position.set(0, -0.002, 0);
  }

  return {
    mesh, geo, mat, tex, castMesh, castGeo, castMat,
    ringMesh, ringGeo, ringMat, discMesh, discGeo, discMat,
    baseCastOpacity: pal.shadowOpacity
  };
}

function configureRenderer(THREE, canvasEl) {
  const options = {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance'
  };
  const context = canvasEl.getContext('webgl2', options);
  if (!context) throw new Error('3D rendering unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, context, ...options });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  return renderer;
}

// ---------------------------------------------------------------------------
// 7. Battlefield3DModels (Single WebGLRenderer + ScissorTest for up to 8 slots)
// ---------------------------------------------------------------------------

export class Battlefield3DModels {
  constructor(canvasEl, stageEl, { cobblemonMap = {}, getCobblemonSpec = null, theme = 'swiss' } = {}) {
    this.canvasEl = canvasEl || null;
    this.stageEl = stageEl || null;
    this.cobblemonMap = cobblemonMap || {};
    this.getCobblemonSpec = typeof getCobblemonSpec === 'function' ? getCobblemonSpec : defaultGetCobblemonSpec;
    this.theme = THEME_LIGHT_PALETTES[theme] ? theme : 'swiss';

    this.bundle = null;
    this.renderer = null;
    this.envBundle = null;
    this.camera = null;
    this._projOrigin = null;
    this.slots = new Map();
    this.loadGen = 0;
    this.vfx3d = null;
    this._pendingAuras = null;
    this._lastSlotCoordsMap = {};
    this.cameraImpact = null;
    this.keyLightPulse = null;
    this.hitStopUntilMs = 0;
    this.hitStopFrozenMs = 0;
    this._lastCamState = { zoom: 1, kickX: 0, kickY: 0, hitStop: false };
    this._shadersWarmed = false;
    this.idleThrottled = false;
    this._idleSkipToggle = false;

    this.destroyed = false;
    this.paused = false;
    this.reduced = isReducedMotion();
    this.rafId = 0;
    this.lastFrameMs = 0;
    this.cssW = 0;
    this.cssH = 0;
    this.dpr = 1;
    this.resizeObserver = null;
    this.onWinResize = null;

    if (hasBrowserDom() && this.canvasEl) {
      this._initAsync();
    }
  }

  async _initAsync() {
    const bundle = await loadThree();
    if (this.destroyed || !bundle || !this.canvasEl || !this.canvasEl.isConnected) return;

    try {
      this.bundle = bundle;
      const { THREE } = bundle;
      this.renderer = configureRenderer(THREE, this.canvasEl);
      this.envBundle = createStudioEnvMap(THREE, this.renderer);
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
      this.camera.position.z = 50;
      this.poseBounds = new THREE.Box3();

      this._setupResize();
      this.resize();
      if (this.stageEl) this.syncSlots(this.stageEl);
      this._scheduleFrame();
    } catch {
      this.renderer = null;
    }
  }

  _setupResize() {
    if (!hasBrowserDom()) return;
    this.onWinResize = () => this.resize();
    window.addEventListener('resize', this.onWinResize, { passive: true });
    if (typeof ResizeObserver === 'function' && (this.canvasEl || this.stageEl)) {
      try {
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.canvasEl || this.stageEl);
      } catch {
        this.resizeObserver = null;
      }
    }
  }

  setCobblemonMap(map) { this.cobblemonMap = map || {}; }

  /**
   * Warm the Cobblemon JSON/texture cache for upcoming deck or bench species.
   */
  prefetchSlugs(slugs) {
    if (this.destroyed || !hasBrowserDom()) return;
    const list = Array.isArray(slugs) ? slugs : [];
    if (!list.length) return;
    loadThree().then((bundle) => {
      if (this.destroyed || !bundle?.THREE) return;
      const { THREE } = bundle;
      for (const raw of list) {
        const slug = String(raw || '').trim().toLowerCase();
        if (!slug) continue;
        const spec = this.getCobblemonSpec(slug, this.cobblemonMap);
        if (spec) fetchCobblemonBundle(THREE, spec).catch(() => {});
      }
    }).catch(() => {});
  }
  setTheme(theme) {
    const next = THEME_LIGHT_PALETTES[theme] ? theme : 'swiss';
    if (next === this.theme) return;
    this.theme = next;
    for (const entry of this.slots.values()) {
      if (entry.lightRig) applyThemeLights(entry.lightRig, next, entry.shadowHelper);
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) {
      this._stopLoop();
    } else if (!this.destroyed && this.renderer) {
      this.lastFrameMs = 0;
      this._scheduleFrame();
    }
  }

  /**
   * Modal-only idle cadence guard: when true and no active combat/micro-physics
   * animation is running, skip every other render tick (~30fps).
   */
  setIdleThrottle(throttled) {
    this.idleThrottled = Boolean(throttled);
    if (!this.idleThrottled) {
      this._idleSkipToggle = false;
      if (!this.destroyed && !this.paused && this.renderer) {
        this._scheduleFrame();
      }
    }
  }

  /**
   * Turn-0 WebGL shader/material warmup so mid-turn promotions avoid first-compile frame hitches.
   */
  warmupShaders() {
    if (this.destroyed || !this.renderer || !this.camera || !this.bundle?.THREE) return false;
    const { THREE } = this.bundle;
    try {
      for (const entry of this.slots.values()) {
        if (entry.ready && entry.scene) {
          this.renderer.compile(entry.scene, this.camera);
        }
      }
      if (!this._shadersWarmed) {
        this._shadersWarmed = true;
        const dummyScene = new THREE.Scene();
        if (this.envBundle?.envMap) dummyScene.environment = this.envBundle.envMap;
        addStudioLights(THREE, dummyScene, this.theme, { overheadShadow: true, side: 'player' });

        const px = new Uint8Array([255, 255, 255, 255]);
        const dummyTex = new THREE.DataTexture(px, 1, 1);
        dummyTex.needsUpdate = true;

        const boxGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
        const stdMat = new THREE.MeshStandardMaterial({
          map: dummyTex,
          roughnessMap: dummyTex,
          bumpMap: dummyTex,
          bumpScale: 0.05,
          alphaTest: 0.1,
          roughness: 0.76,
          metalness: 0.08,
          envMapIntensity: 0.76,
          side: THREE.DoubleSide
        });
        const stdMesh = new THREE.Mesh(boxGeo, stdMat);
        stdMesh.castShadow = true;
        stdMesh.receiveShadow = true;
        dummyScene.add(stdMesh);

        const basicMat = new THREE.MeshBasicMaterial({ map: dummyTex, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
        const basicMesh = new THREE.Mesh(boxGeo, basicMat);
        dummyScene.add(basicMesh);

        const shadowMat = new THREE.ShadowMaterial({ opacity: 0.35, transparent: true, depthWrite: false });
        const shadowMesh = new THREE.Mesh(boxGeo, shadowMat);
        shadowMesh.receiveShadow = true;
        dummyScene.add(shadowMesh);

        this.renderer.compile(dummyScene, this.camera);

        boxGeo.dispose();
        stdMat.dispose();
        basicMat.dispose();
        shadowMat.dispose();
        dummyTex.dispose();
      }
      return true;
    } catch {
      return false;
    }
  }

  resize() {
    if (this.destroyed || !this.renderer || !this.canvasEl || !hasBrowserDom()) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w !== this.cssW || h !== this.cssH || dpr !== this.dpr) {
      this.cssW = w;
      this.cssH = h;
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
  }

  attachVfx3d(vfx3d) {
    this.vfx3d = vfx3d || null;
    if (this.vfx3d && this._pendingAuras && typeof this.vfx3d.syncPassiveAuras === 'function') {
      try { this.vfx3d.syncPassiveAuras(this._pendingAuras, nowMs()); } catch {}
    }
  }

  syncPassiveAuras(auraList, tsMs = nowMs()) {
    this._pendingAuras = Array.isArray(auraList) ? auraList : [];
    if (this.vfx3d && typeof this.vfx3d.syncPassiveAuras === 'function') {
      try { this.vfx3d.syncPassiveAuras(this._pendingAuras, tsMs); } catch {}
    }
  }

  getSlotWorldInfo(side, role = 'active') {
    const normSide = normalizeSide(side);
    const normRole = normalizeRole(role);
    const key = `${normSide}:${normRole}`;
    const entry = this.slots.get(key);
    if (!entry) {
      return {
        valid: false, screenX: 0, screenY: 0, widthPx: 0, heightPx: 0,
        bodyWidthPx: 0, bodyHeightPx: 0, fullWidthPx: 0, fullHeightPx: 0,
        headTopY: 0, feetY: 0, radiusPx: 0, mouthOffsetX: 0, mouthOffsetY: 0,
        aspect: 1, liftPx: 0, isFlying: false, slug: '', heightM: 1.2, effectiveHeightM: 1.2,
        worldPos: { x: 0, y: 0, z: 0 }
      };
    }
    if (entry.slotWorldInfo && entry.slotWorldInfo.valid) {
      return entry.slotWorldInfo;
    }
    const el = entry.socketEl;
    const rawH = Number.isFinite(entry.heightM) ? entry.heightM : 1.2;
    const effH = computeRealWorldHeightMeters(rawH, entry.slug || '');
    if (!el || !el.isConnected || !this.canvasEl || !this.canvasEl.isConnected) {
      return {
        valid: false, screenX: 0, screenY: 0, widthPx: 0, heightPx: 0,
        bodyWidthPx: 0, bodyHeightPx: 0, fullWidthPx: 0, fullHeightPx: 0,
        headTopY: 0, feetY: 0, radiusPx: 0, mouthOffsetX: 0, mouthOffsetY: 0,
        aspect: 1, liftPx: 0, isFlying: Boolean(entry.isFlying), slug: entry.slug || '',
        heightM: rawH, effectiveHeightM: effH,
        worldPos: { x: 0, y: 0, z: 0 }
      };
    }
    const rect = el.getBoundingClientRect();
    const canvasRect = this.canvasEl.getBoundingClientRect();
    const cssW = this.cssW || canvasRect.width || 1;
    const cssH = this.cssH || canvasRect.height || 1;
    const isAi = normSide === 'ai';
    const isActive = normRole === 'active';
    const isCompactViewport = cssW < 960;
    const refCardH = isCompactViewport ? cssH * 0.145 : cssH * 0.165;
    const elev = getBattleSlotElevation(entry.slug, { refCardH, isCompactViewport, isAi, isActive });
    const feetAnchorFrac = isAi ? 0.78 : (isActive ? (isCompactViewport ? 0.69 : 0.68) : 0.80);
    const feetY = (rect.top - canvasRect.top) + rect.height * feetAnchorFrac;
    const screenX = (rect.left - canvasRect.left) + rect.width * 0.5;
    const liftPx = elev.isFlying ? elev.liftPx : 0;
    const bodyWidthPx = Math.max(12, rect.width * 0.72);
    const bodyHeightPx = Math.max(12, rect.height * 0.78);
    const headTopY = feetY - liftPx - bodyHeightPx;
    const screenY = feetY - liftPx - bodyHeightPx * 0.5;
    const radiusPx = Math.max(10, Math.max(bodyWidthPx, bodyHeightPx) * 0.5);
    const mouthOffsetY = isAi ? -bodyHeightPx * 0.10 : -bodyHeightPx * 0.24;
    return {
      valid: rect.width >= 4 && rect.height >= 4,
      screenX,
      screenY,
      widthPx: Math.max(24, rect.width),
      heightPx: Math.max(24, rect.height),
      bodyWidthPx,
      bodyHeightPx,
      fullWidthPx: Math.max(bodyWidthPx, rect.width),
      fullHeightPx: Math.max(bodyHeightPx, rect.height),
      headTopY,
      feetY,
      radiusPx,
      mouthOffsetX: 0,
      mouthOffsetY,
      aspect: bodyWidthPx / Math.max(1, bodyHeightPx),
      liftPx,
      isFlying: elev.isFlying,
      slug: entry.slug || '',
      heightM: rawH,
      effectiveHeightM: effH,
      worldPos: { x: screenX - cssW * 0.5, y: cssH * 0.5 - screenY, z: 0 }
    };
  }

  getSlotElevation(side, role = 'active') {
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (!entry) {
      return { isFlying: false, tier: null, liftPx: 0, baseLiftPx: 0, slug: '' };
    }
    if (entry.ready && typeof entry.flyingLiftPx === 'number') {
      return {
        isFlying: Boolean(entry.isFlying),
        tier: entry.flyingTier || null,
        liftPx: entry.flyingLiftPx,
        baseLiftPx: entry.baseFlyingLiftPx || 0,
        slug: entry.slug || ''
      };
    }
    const elev = getBattleSlotElevation(entry.slug, {
      refCardH: this.cssH > 0 ? (this.cssW < 960 ? this.cssH * 0.145 : this.cssH * 0.165) : 148,
      isCompactViewport: this.cssW > 0 ? this.cssW < 960 : false,
      isAi: entry.side === 'ai',
      isActive: entry.role === 'active'
    });
    return {
      isFlying: elev.isFlying,
      tier: elev.tier,
      liftPx: elev.liftPx,
      baseLiftPx: elev.liftPx,
      slug: entry.slug || ''
    };
  }

  _resetSlotTransientState(entry, socketEl, uid, statuses) {
    if (!entry) return;
    entry.socketEl = socketEl;
    entry.uid = uid || '';
    entry.statuses = statuses instanceof Set ? statuses : new Set();
    entry.lungeStartMs = 0;
    entry.lungeProcedural = false;
    entry.hitStartMs = 0;
    entry.hitProcedural = false;
    entry.faintStartMs = 0;
    entry.faintProcedural = false;
    entry.dropBounceStartMs = 0;
    entry.dropBounceAmp = 1;
    entry.readyHopStartMs = 0;
    if (entry.cobblemonAnim) {
      entry.cobblemonAnim.faintState = null;
      entry.cobblemonAnim.overlay = null;
      entry.cobblemonAnim.sleepTime = 0;
    }
    if (entry.baseMat?.emissive) {
      entry.baseMat.emissive.setRGB(0, 0, 0);
    }
    if (entry.statusVfx) {
      try { entry.statusVfx.update(entry.statuses, 0, true); } catch {}
    }
  }

  syncSlots(stageEl) {
    if (this.destroyed) return;
    if (stageEl) this.stageEl = stageEl;
    const rootEl = this.stageEl;
    if (!rootEl || typeof rootEl.querySelectorAll !== 'function') return;
    if (!this.bundle || !this.renderer) return;

    const foundKeys = new Set();
    const sockets = rootEl.querySelectorAll('.ptcgp-socket[data-glb-slug]');

    for (const socketEl of sockets) {
      const slug = String(socketEl.dataset.glbSlug || '').trim().toLowerCase();
      if (!slug) continue;

      const side = normalizeSide(socketEl.dataset.glbSide ?? socketEl.dataset.side);
      const role = normalizeRole(socketEl.dataset.glbRole ?? socketEl.dataset.slot);
      const uid = String(socketEl.dataset.glbUid || '').trim();
      const hpRaw = socketEl.dataset.glbHp;
      const hpVal = hpRaw !== undefined && hpRaw !== '' ? Number(hpRaw) : NaN;
      const isAlive = !Number.isFinite(hpVal) || hpVal > 0;
      const statuses = parseStatusSet(socketEl.dataset.glbStatus || '');
      const key = `${side}:${role}`;
      foundKeys.add(key);

      const cobSpec = this.getCobblemonSpec(slug, this.cobblemonMap);

      const existing = this.slots.get(key);
      if (existing && existing.slug === slug) {
        if (uid && existing.uid && existing.uid !== uid) {
          this._resetSlotTransientState(existing, socketEl, uid, statuses);
        } else {
          existing.socketEl = socketEl;
          existing.uid = uid || existing.uid || '';
          existing.statuses = statuses;
          if (isAlive && (existing.faintStartMs > 0 || existing.cobblemonAnim?.faintState)) {
            existing.faintStartMs = 0;
            existing.faintProcedural = false;
            if (existing.cobblemonAnim) existing.cobblemonAnim.faintState = null;
          }
          if (existing.statuses.size === 0 && existing.baseMat?.emissive && existing.hitStartMs === 0) {
            existing.baseMat.emissive.setRGB(0, 0, 0);
          }
        }
        if (existing.ready) socketEl.classList.add('has-glb-model');
        continue;
      }

      if (existing) {
        this._disposeSlotEntry(existing);
        this.slots.delete(key);
      }

      if (!cobSpec) {
        socketEl.classList.remove('has-glb-model');
        continue;
      }

      const gen = ++this.loadGen;
      const entry = {
        key,
        slug,
        uid,
        side,
        role,
        source: 'cobblemon',
        statuses,
        socketEl,
        gen,
        ready: false,
        hasDecorativeSpan: false,
        flyingTier: getFlyingTier(slug),
        isFlying: isFlyingPokemon(slug),
        flyingLiftPx: 0,
        baseFlyingLiftPx: 0,
        hasNativeBodyBob: false,
        stablePose: null,
        stablePoseSide: null,
        scene: null,
        root: null,
        baseMat: null,
        cobblemonAnim: null,
        statusVfx: null,
        disposables: [],
        shadowHelper: null,
        phase: Math.random() * Math.PI * 2,
        lungeStartMs: 0,
        lungeProcedural: false,
        hitStartMs: 0,
        hitProcedural: false,
        faintStartMs: 0,
        faintProcedural: false,
        dropBounceStartMs: 0,
        dropBounceDurMs: 220,
        dropBounceAmp: 1,
        readyHopStartMs: 0,
        readyHopDurMs: 240
      };
      this.slots.set(key, entry);
      this._loadSlotModel(entry, cobSpec);
    }

    for (const [key, entry] of this.slots.entries()) {
      if (!foundKeys.has(key)) {
        this._disposeSlotEntry(entry);
        this.slots.delete(key);
      }
    }

    if (!this.paused) this._scheduleFrame();
  }

  async _loadSlotModel(entry, cobSpec) {
    if (this.destroyed || !this.bundle) return;
    const { THREE } = this.bundle;
    const baseTarget = 1.48;
    entry.heightM = cobSpec?.heightM ?? this.cobblemonMap[entry.slug]?.[1];
    // Normalize rig units once. The per-card camera applies the species scale.
    const heightFactor = 1;

    if (cobSpec) {
      const cobData = await fetchCobblemonBundle(THREE, cobSpec);
      if (this.destroyed || !this.bundle) return;
      const current = this.slots.get(entry.key);
      if (!current || current.gen !== entry.gen) return;

      if (cobData) {
        const scene = new THREE.Scene();
        if (this.envBundle?.envMap) scene.environment = this.envBundle.envMap;
        const lightRig = addStudioLights(THREE, scene, this.theme, { overheadShadow: true, side: current.side });

        const {
          root, animState, baseMat, disposables, shadowRadius, modelHeight,
          rigRefSpan, hasDecorativeSpan, flyingTier, isFlying, stablePose
        } = buildCobblemonRig(
          THREE,
          cobData.compiledData,
          cobData.baseTex,
          cobData.emiTex,
          baseTarget,
          heightFactor,
          false,
          current.slug
        );
        const sideRotY = current.side === 'ai' ? 0 : Math.PI;
        const sideStablePose = sideRotY === Math.PI
          ? stablePose
          : measureStableRigBounds(THREE, root, animState, { rotX: 0.23, rotY: sideRotY, excludeWingBones: true });
        const ringColor = current.side === 'ai' ? 0x181b20 : 0xd62828;
        const shadowHelper = createGroundShadowMesh(THREE, shadowRadius, this.theme, { tightCast: true, ringColor });
        const statusVfx = createStatusVfxController(THREE, modelHeight);
        if (shadowHelper.castMesh) scene.add(shadowHelper.castMesh);
        if (shadowHelper.discMesh) scene.add(shadowHelper.discMesh);
        if (shadowHelper.ringMesh) scene.add(shadowHelper.ringMesh);
        scene.add(shadowHelper.mesh);
        scene.add(root);
        scene.add(statusVfx.group);

        current.source = 'cobblemon';
        current.scene = scene;
        current.lightRig = lightRig;
        current.root = root;
        current.rigRefSpan = rigRefSpan;
        current.hasDecorativeSpan = Boolean(hasDecorativeSpan);
        current.flyingTier = flyingTier;
        current.isFlying = Boolean(isFlying);
        current.hasNativeBodyBob = Boolean(sideStablePose?.hasNativeBodyBob);
        current.stablePose = sideStablePose;
        current.stablePoseSide = current.side;
        current.baseMat = baseMat;
        current.cobblemonAnim = animState;
        current.statusVfx = statusVfx;
        current.disposables = disposables;
        current.shadowHelper = shadowHelper;
        current.ready = true;
        if (!this.reduced) {
          current.dropBounceStartMs = nowMs();
          current.dropBounceDurMs = 220;
          current.dropBounceAmp = 0.65;
        }

        if (current.socketEl && current.socketEl.isConnected) {
          current.socketEl.classList.add('has-glb-model');
        }
        if (!this.paused) this._scheduleFrame();
        return;
      }
    }

    const current = this.slots.get(entry.key);
    if (current && current.gen === entry.gen) {
      if (current.socketEl && current.socketEl.isConnected) {
        current.socketEl.classList.remove('has-glb-model');
      }
      this.slots.delete(entry.key);
    }
  }

  _disposeSlotEntry(entry) {
    if (!entry) return;
    if (entry.socketEl && entry.socketEl.isConnected) {
      entry.socketEl.classList.remove('has-glb-model');
    }
    if (entry.statusVfx) {
      try { entry.statusVfx.dispose(); } catch {}
      entry.statusVfx = null;
    }
    if (Array.isArray(entry.disposables)) {
      for (const item of entry.disposables) {
        try { if (item && typeof item.dispose === 'function') item.dispose(); } catch {}
      }
      entry.disposables.length = 0;
    }
    if (entry.shadowHelper) {
      try {
        entry.shadowHelper.geo.dispose();
        entry.shadowHelper.mat.dispose();
        if (entry.shadowHelper.tex) entry.shadowHelper.tex.dispose();
        if (entry.shadowHelper.castGeo) entry.shadowHelper.castGeo.dispose();
        if (entry.shadowHelper.castMat) entry.shadowHelper.castMat.dispose();
        if (entry.shadowHelper.ringGeo) entry.shadowHelper.ringGeo.dispose();
        if (entry.shadowHelper.ringMat) entry.shadowHelper.ringMat.dispose();
        if (entry.shadowHelper.discGeo) entry.shadowHelper.discGeo.dispose();
        if (entry.shadowHelper.discMat) entry.shadowHelper.discMat.dispose();
      } catch {}
      entry.shadowHelper = null;
    }
    entry.lightRig = null;
    entry.cobblemonAnim = null;
    entry.baseMat = null;
    entry.scene = null;
    entry.root = null;
    entry.ready = false;
  }

  triggerLunge(side, role = 'active', useSpecial = false, actorUid = '', durationMs = 0, animScale = 1) {
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (entry) {
      if (actorUid && entry.uid && entry.uid !== actorUid) return;
      const sc = Math.max(1, Number(animScale) || 1);
      entry.lungeStartMs = nowMs();
      entry.lungeDurMs = durationMs > 0 ? clamp(durationMs, 380, 2600) : Math.round(440 * sc);
      const playedClip = entry.cobblemonAnim
        ? triggerCobblemonOverlay(entry.cobblemonAnim, useSpecial ? 'special' : 'attack', entry.lungeStartMs, sc)
        : false;
      entry.lungeProcedural = !playedClip;
    }
  }

  triggerHit(side, role = 'active', delayMs = 0, targetUid = '', durationMs = 0, animScale = 1) {
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (entry) {
      if (targetUid && entry.uid && entry.uid !== targetUid) return;
      const sc = Math.max(1, Number(animScale) || 1);
      entry.hitStartMs = nowMs() + delayMs;
      entry.hitDurMs = durationMs > 0 ? clamp(durationMs, 340, 2400) : Math.round(340 * sc);
      const playedClip = entry.cobblemonAnim
        ? triggerCobblemonOverlay(entry.cobblemonAnim, 'recoil', entry.hitStartMs, sc)
        : false;
      entry.hitProcedural = !playedClip;
    }
  }

  triggerFaint(side, role = 'active', targetUid = '', animScale = 1) {
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (entry) {
      if (targetUid && entry.uid && entry.uid !== targetUid) return;
      const hpAttr = entry.socketEl?.dataset?.glbHp;
      if (hpAttr !== undefined && hpAttr !== '' && Number(hpAttr) > 0) return;
      const sc = Math.max(1, Number(animScale) || 1);
      const tMs = nowMs();
      entry.faintStartMs = tMs;
      entry.faintDurMs = Math.round(680 * sc);
      const clip = entry.cobblemonAnim?.anims?.faint || null;
      if (entry.cobblemonAnim) {
        entry.cobblemonAnim.faintState = {
          clip,
          startMs: tMs,
          speedScale: sc,
          durationMs: clamp(((clip?.len) || 1.1) * 1000, 500, 1800) * sc
        };
      }
      entry.faintProcedural = !clip;
    }
  }

  triggerCameraImpact({
    intensity = 1,
    dirX = 0,
    dirY = 0,
    isKo = false,
    isWeakness = false,
    durationMs = 260,
    fast = false
  } = {}) {
    if (this.destroyed || this.reduced || fast) return false;
    const rawInt = Number(intensity);
    if (Number.isFinite(rawInt) && rawInt <= 0) return false;
    const mult = clamp(Number.isFinite(rawInt) ? rawInt : 1, 0.35, 1.8)
      * (isKo ? 1.35 : 1)
      * (isWeakness ? 1.18 : 1);
    const peakZoom = clamp(1 + 0.042 * mult, 1.032, 1.085);
    let nx = Number(dirX) || 0;
    let ny = Number(dirY) || 0;
    const len = Math.hypot(nx, ny);
    if (len > 1e-4) {
      nx /= len;
      ny /= len;
    } else {
      nx = 0;
      ny = 1;
    }
    const kickMag = clamp(6.0 * mult, 4.5, 11.5);
    const dur = clamp(Number(durationMs) || 260, 140, 520);
    this.cameraImpact = {
      startMs: nowMs(),
      durationMs: dur,
      peakZoom,
      kickX: nx * kickMag,
      kickY: ny * kickMag
    };
    if (!this.paused) this._scheduleFrame();
    return { peakZoom, kickX: nx * kickMag, kickY: ny * kickMag, durationMs: dur };
  }

  triggerDropBounce(side, role = 'active', uid = '') {
    if (this.destroyed || this.reduced) return false;
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (!entry) return false;
    if (uid && entry.uid && entry.uid !== uid) return false;
    entry.dropBounceStartMs = nowMs();
    entry.dropBounceDurMs = 220;
    entry.dropBounceAmp = 1;
    if (!this.paused) this._scheduleFrame();
    return true;
  }

  triggerReadyHop(side, role = 'active', uid = '') {
    if (this.destroyed || this.reduced) return false;
    const key = `${normalizeSide(side)}:${normalizeRole(role)}`;
    const entry = this.slots.get(key);
    if (!entry) return false;
    if (uid && entry.uid && entry.uid !== uid) return false;
    entry.readyHopStartMs = nowMs();
    entry.readyHopDurMs = 240;
    if (!this.paused) this._scheduleFrame();
    return true;
  }

  triggerKeyLightPulse(intensity = 0.35, durationMs = 240) {
    if (this.destroyed || this.reduced) return false;
    const rawInt = Number(intensity);
    if (Number.isFinite(rawInt) && rawInt <= 0) return false;
    const pulseInt = clamp(Number.isFinite(rawInt) ? rawInt : 0.35, 0.05, 1.0);
    const dur = clamp(Number(durationMs) || 240, 80, 600);
    this.keyLightPulse = {
      startMs: nowMs(),
      durationMs: dur,
      intensity: pulseInt
    };
    if (!this.paused) this._scheduleFrame();
    return { intensity: pulseInt, durationMs: dur };
  }

  triggerHitStop(durationMs = 64, { fast = false, maxMs = 90 } = {}) {
    if (this.destroyed || this.reduced || fast) return false;
    const upper = clamp(Number(maxMs) || 90, 25, 140);
    const dur = clamp(Number(durationMs) || 64, 25, upper);
    const now = nowMs();
    if (this.hitStopUntilMs <= now) {
      this.hitStopFrozenMs = now;
    }
    this.hitStopUntilMs = Math.max(this.hitStopUntilMs, now + dur);
    if (!this.paused) this._scheduleFrame();
    return true;
  }

  getCameraImpactState() {
    return this._lastCamState;
  }

  _stopLoop() {
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = 0;
  }

  _scheduleFrame() {
    if (this.rafId || this.destroyed || this.paused || !this.renderer) return;
    if (typeof requestAnimationFrame !== 'function') return;
    this.rafId = requestAnimationFrame((ts) => this._frame(ts));
  }

  _hasActiveCombatMotion(tMs) {
    if (this.cameraImpact || this.keyLightPulse || this.hitStopUntilMs > tMs) return true;
    for (const entry of this.slots.values()) {
      if (
        entry.lungeStartMs > 0 ||
        entry.hitStartMs > 0 ||
        entry.faintStartMs > 0 ||
        entry.dropBounceStartMs > 0 ||
        entry.readyHopStartMs > 0
      ) {
        return true;
      }
    }
    return false;
  }

  _frame(ts) {
    this.rafId = 0;
    if (this.destroyed || this.paused || !this.renderer || !this.canvasEl) return;
    if (!this.canvasEl.isConnected) return;

    const tMs = typeof ts === 'number' ? ts : nowMs();
    if (this.idleThrottled && !this._hasActiveCombatMotion(tMs)) {
      this._idleSkipToggle = !this._idleSkipToggle;
      if (this._idleSkipToggle) {
        this._scheduleFrame();
        return;
      }
    } else {
      this._idleSkipToggle = false;
    }

    const dt = this.lastFrameMs ? clamp((tMs - this.lastFrameMs) / 1000, 0, 0.05) : 0.016;
    this.lastFrameMs = tMs;

    this.resize();
    const cssW = this.cssW;
    const cssH = this.cssH;
    if (cssW < 2 || cssH < 2) {
      this._scheduleFrame();
      return;
    }

    const renderer = this.renderer;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, cssW, cssH);
    renderer.clear(true, true, true);
    renderer.setScissorTest(true);

    const canvasRect = this.canvasEl.getBoundingClientRect();
    const isCompactViewport = cssW < 960;

    // Wall-clock guarded hit-stop pauses combat pose clocks cleanly (zero hang possible).
    let inHitStop = false;
    if (this.hitStopUntilMs > 0) {
      if (tMs < this.hitStopUntilMs && (tMs - this.hitStopFrozenMs) < 150) {
        inHitStop = true;
      } else {
        this.hitStopUntilMs = 0;
      }
    }
    const poseMs = inHitStop ? this.hitStopFrozenMs : tMs;
    const animDt = inHitStop ? 0 : dt;
    const tSec = poseMs * 0.001;

    // Elastic micro-dolly punch-zoom & directional recoil kick around stadium center.
    let camZoom = 1;
    let camKickX = 0;
    let camKickY = 0;
    if (this.cameraImpact && !this.reduced) {
      const ci = this.cameraImpact;
      const elapsed = tMs - ci.startMs;
      if (elapsed >= 0 && elapsed < ci.durationMs) {
        const p = elapsed / ci.durationMs;
        let env;
        if (p < 0.16) {
          env = Math.sin((p / 0.16) * Math.PI * 0.5);
        } else {
          const u = (p - 0.16) / 0.84;
          env = Math.exp(-u * 4.2) * Math.cos(u * Math.PI * 2.2);
        }
        camZoom = clamp(1 + (ci.peakZoom - 1) * Math.max(-0.18, env), 0.98, 1.085);
        const kickDecay = Math.exp(-p * 5.0) * Math.cos(p * Math.PI * 3.0);
        camKickX = ci.kickX * kickDecay;
        camKickY = ci.kickY * kickDecay;
      } else if (elapsed >= ci.durationMs) {
        this.cameraImpact = null;
      }
    }
    this._lastCamState = { zoom: camZoom, kickX: camKickX, kickY: camKickY, hitStop: inHitStop };

    // Brief key/rim light pulse on 120+ / KO blows
    let lightPulseAmt = 0;
    if (this.keyLightPulse && !this.reduced) {
      const kp = this.keyLightPulse;
      const elapsed = tMs - kp.startMs;
      if (elapsed >= 0 && elapsed < kp.durationMs) {
        const p = elapsed / kp.durationMs;
        const env = p < 0.18
          ? Math.sin((p / 0.18) * Math.PI * 0.5)
          : Math.exp(-((p - 0.18) / 0.82) * 3.8);
        lightPulseAmt = kp.intensity * env;
      } else if (elapsed >= kp.durationMs) {
        this.keyLightPulse = null;
      }
    }

    // Sort back-to-front so closer foreground models (Player Active/Bench) draw over distant slots.
    const drawList = [];
    for (const entry of this.slots.values()) {
      if (!entry.ready || !entry.scene || !entry.root) continue;
      const el = entry.socketEl;
      if (!el || !el.isConnected) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      drawList.push({ entry, el, rect });
    }
    drawList.sort((a, b) => (Math.round(a.rect.bottom / 12) - Math.round(b.rect.bottom / 12)) || (a.rect.left - b.rect.left));

    // Unified arena world meter scale so Active and Bench use true 1:1 Pokédex ratios.
    let refCardH = 0;
    for (const item of drawList) {
      if (item.entry.role === 'active') refCardH = Math.max(refCardH, item.rect.height);
    }
    if (refCardH < 20) {
      const activeEl = this.stageEl?.querySelector?.('.ptcgp-socket.is-active-slot');
      const ar = activeEl ? activeEl.getBoundingClientRect() : null;
      refCardH = (ar && ar.height > 20) ? ar.height : (isCompactViewport ? cssH * 0.145 : cssH * 0.165);
    }

    const slotCoordsMap = {};
    for (const { entry, el, rect } of drawList) {
      const isAi = entry.side === 'ai';
      const isActive = entry.role === 'active';
      const depthScale = isActive
        ? (isAi ? 0.94 : 1.00)
        : (isAi ? 0.88 : 0.98);

      const cardW = rect.width;
      const cardH = rect.height;

      // Update Cobblemon skeletal animation (frozen cleanly during active hit-stop)
      if (entry.cobblemonAnim) {
        updateCobblemonAnim(entry.cobblemonAnim, animDt, poseMs, this.reduced || inHitStop, entry.statuses);
      }

      // Status 3D pixel VFX & subtle procedural posture
      const statusPose = entry.statusVfx
        ? entry.statusVfx.update(entry.statuses, tSec, this.reduced)
        : { bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0, bodyPosX: 0, bodyPosY: 0 };

      // Dead-straight facing toward opponent: AI faces +Z (0), Player faces -Z (Math.PI)
      const baseRotY = isAi ? 0 : Math.PI;
      let posX = statusPose.bodyPosX;
      let posY = statusPose.bodyPosY;
      let posZ = 0;
      let rotX = statusPose.bodyRotX;
      let rotY = baseRotY + statusPose.bodyRotY;
      let rotZ = statusPose.bodyRotZ;
      let scaleY = 1;
      let scaleXZ = 1;
      let microLiftPx = 0;
      let microDropWorld = 0;

      const hasNativeIdle = Boolean(entry.cobblemonAnim && entry.cobblemonAnim.anims.idle.length > 0);
      if (!this.reduced && !hasNativeIdle && !entry.faintStartMs) {
        const wave = Math.sin(tSec * 2.4 + entry.phase);
        scaleY = 1 + wave * 0.022;
        posY += Math.max(0, wave) * 0.028;
      }

      // 220ms physical squash-and-stretch drop bounce (visual child only, zero shadow/anchor shift)
      if (entry.dropBounceStartMs > 0) {
        const bDur = entry.dropBounceDurMs || 220;
        const elapsed = poseMs - entry.dropBounceStartMs;
        if (elapsed >= 0 && elapsed < bDur) {
          const p = elapsed / bDur;
          const amp = Number.isFinite(entry.dropBounceAmp) ? entry.dropBounceAmp : 1;
          let targetSy;
          if (p < 0.25) {
            const u = p / 0.25;
            targetSy = lerp(1.18, 0.88, u * u);
            microDropWorld += lerp(0.14, 0, u * u) * amp;
          } else if (p < 0.65) {
            const u = (p - 0.25) / 0.40;
            const ease = 1 - Math.pow(1 - u, 3);
            targetSy = lerp(0.88, 1.04, ease);
          } else {
            const u = (p - 0.65) / 0.35;
            const ease = 1 - Math.pow(1 - u, 2);
            targetSy = lerp(1.04, 1.0, ease);
          }
          const blendedSy = 1 + (targetSy - 1) * amp;
          scaleY *= blendedSy;
          scaleXZ *= 1 / Math.sqrt(Math.max(0.55, blendedSy));
        } else if (elapsed >= bDur) {
          entry.dropBounceStartMs = 0;
        }
      }

      // Crisp +8px ready hop when Energy unlocks a move (zero shadow/anchor shift)
      if (entry.readyHopStartMs > 0) {
        const hopDur = entry.readyHopDurMs || 240;
        const elapsed = poseMs - entry.readyHopStartMs;
        if (elapsed >= 0 && elapsed < hopDur) {
          const p = elapsed / hopDur;
          const arc = Math.sin(p * Math.PI);
          microLiftPx += arc * 8;
          const hopSy = 1 + arc * 0.055;
          scaleY *= hopSy;
          scaleXZ *= 1 / Math.sqrt(hopSy);
        } else if (elapsed >= hopDur) {
          entry.readyHopStartMs = 0;
        }
      }

      // Attack Lunge (with 60ms anticipation charge dip + wind-up -> strike procedural fallback)
      if (entry.lungeStartMs > 0) {
        const dur = entry.lungeDurMs || (entry.lungeProcedural ? 440 : 380);
        const elapsed = poseMs - entry.lungeStartMs;
        if (elapsed >= 0 && elapsed < dur) {
          const dirZ = isAi ? 1 : -1;
          const chargeMs = dur > 180 ? 60 : 0;
          if (chargeMs > 0 && elapsed < chargeMs) {
            const u = elapsed / chargeMs;
            const dip = Math.sin(u * Math.PI * 0.5);
            const dipSy = 1 - 0.08 * dip;
            scaleY *= dipSy;
            scaleXZ *= 1 / Math.sqrt(dipSy);
            posZ -= dirZ * 0.11 * dip;
            rotX -= dirZ * 0.07 * dip;
          } else {
            const p = (elapsed - chargeMs) / Math.max(120, dur - chargeMs);
            if (p < 0.14 && chargeMs > 0) {
              const release = 1 - p / 0.14;
              const dipSy = 1 - 0.08 * release;
              scaleY *= dipSy;
              scaleXZ *= 1 / Math.sqrt(dipSy);
            }
            if (entry.lungeProcedural) {
              if (p < 0.24) {
                const w = p / 0.24;
                posZ -= dirZ * lerp(0.11, 0.22, w);
                rotX -= dirZ * lerp(0.07, 0.16, w);
              } else if (p < 0.60) {
                const s = (p - 0.24) / 0.36;
                const thrust = Math.sin(s * Math.PI * 0.5);
                posZ += dirZ * lerp(-0.22, 0.78, thrust);
                posY += Math.sin(s * Math.PI) * 0.28;
                rotX += dirZ * lerp(-0.16, 0.28, thrust);
              } else {
                const r = (p - 0.60) / 0.40;
                posZ += dirZ * lerp(0.78, 0, r);
                rotX += dirZ * lerp(0.28, 0, r);
              }
            } else {
              const thrust = p < 0.42 ? (p / 0.42) : (1 - (p - 0.42) / 0.58);
              const smoothThrust = Math.sin(clamp(thrust, 0, 1) * Math.PI * 0.5);
              posZ += dirZ * lerp(-0.11, 0.68, smoothThrust);
              posY += Math.sin(p * Math.PI) * 0.26;
              rotX += dirZ * lerp(-0.07, 0.14, smoothThrust);
            }
          }
        } else if (elapsed >= dur) {
          entry.lungeStartMs = 0;
        }
      }

      // Hit Recoil + emissive flash
      let hitFlashFrac = 0;
      if (entry.hitStartMs > 0) {
        const hDur = entry.hitDurMs || 340;
        const elapsed = poseMs - entry.hitStartMs;
        if (elapsed >= 0 && elapsed < hDur) {
          const p = elapsed / hDur;
          const decay = 1 - p;
          const dirZ = isAi ? -1 : 1;
          const amp = entry.hitProcedural ? 1.25 : 0.9;
          posZ += dirZ * Math.sin(p * Math.PI) * 0.38 * amp;
          posX += Math.sin(p * Math.PI * 7) * decay * 0.20 * amp;
          posY += Math.sin(p * Math.PI) * 0.08;
          rotX += dirZ * Math.sin(p * Math.PI) * 0.16 * amp;
          if (elapsed < Math.min(280, hDur * 0.65)) {
            hitFlashFrac = Math.sin((elapsed / Math.min(280, hDur * 0.65)) * Math.PI);
          }
        } else if (elapsed >= hDur) {
          entry.hitStartMs = 0;
        }
      }

      // Procedural Faint collapse when no faint clip exists
      if (entry.faintStartMs > 0 && entry.faintProcedural) {
        const p = clamp((poseMs - entry.faintStartMs) / (entry.faintDurMs || 680), 0, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        rotZ += ease * 1.15;
        rotX += ease * 0.35;
        posY -= ease * 0.14;
      }

      updateMaterialEmissive(entry.baseMat, entry.statuses, tSec, hitFlashFrac);

      // Ensure cached pose-invariant rest anchor matches this slot's facing direction.
      // Never re-measure dynamic Box3 every frame, so flapping wings never shift body Y/X or zoom.
      if (!entry.stablePose || entry.stablePoseSide !== entry.side) {
        entry.stablePose = measureStableRigBounds(this.bundle.THREE, entry.root, entry.cobblemonAnim, {
          rotX: 0.23,
          rotY: baseRotY,
          excludeWingBones: true
        });
        entry.stablePoseSide = entry.side;
        entry.hasNativeBodyBob = Boolean(entry.stablePose.hasNativeBodyBob);
      }
      const sp = entry.stablePose;
      const w = sp.restW;
      const h = sp.restH;
      let zoom = computeBattleWorldZoom({
        heightM: entry.heightM,
        slug: entry.slug,
        rigRefSpan: entry.rigRefSpan || 1.48,
        poseWidth: w,
        poseHeight: h,
        hasDecorativeSpan: Boolean(entry.hasDecorativeSpan),
        refCardH,
        depthScale,
        isCompactViewport,
        cssW,
        cssH
      });
      if (!Number.isFinite(zoom) || zoom <= 0) continue;

      const cardLeft = rect.left - canvasRect.left;
      const cardTop = rect.top - canvasRect.top;
      const cardCenterX = cardLeft + cardW * 0.5;
      const feetAnchorFrac = isAi
        ? 0.78
        : (isActive ? (isCompactViewport ? 0.69 : 0.68) : 0.80);
      const targetFeetY = cardTop + cardH * feetAnchorFrac;

      // Compute clean, intentional airborne elevation for birds/winged flyers/floaters.
      const elev = getBattleSlotElevation(entry.slug, {
        refCardH,
        isCompactViewport,
        isAi,
        isActive,
        compiledData: entry.cobblemonAnim ? { geo: null, anims: entry.cobblemonAnim.anims } : null
      });
      const tier = entry.flyingTier || elev.tier;
      const isFlying = Boolean(entry.isFlying || tier);

      // Soft top-edge ceiling guard for tall grounded AI Bench species (e.g. miraidon,
      // exeggutor-alola) so heads/crests never encroach on AI's hand row or deck title bar.
      if (isAi && !isActive && !isFlying) {
        const topGuardMarginPx = isCompactViewport ? 14 : 30;
        const maxCoreSpan = Math.max(h, sp.anchorMaxY - sp.anchorMinY, 0.36);
        if (targetFeetY - maxCoreSpan * zoom < topGuardMarginPx) {
          const safeMaxZoom = (targetFeetY - topGuardMarginPx) / maxCoreSpan;
          zoom = Math.max(zoom * 0.70, safeMaxZoom);
        }
      }
      const modelPxW = w * zoom;
      const modelPxH = h * zoom;
      const desiredLiftPx = isFlying
        ? (elev.isFlying ? elev.liftPx : getBattleSlotElevation('pidgey', { refCardH, isCompactViewport, isAi, isActive }).liftPx)
        : 0;
      const coreAboveAnchorPx = Math.max(modelPxH, (sp.anchorMaxY - sp.anchorMinY) * zoom);
      const topMarginPx = isCompactViewport ? 8 : 10;
      const maxSafeLift = Math.max(isCompactViewport ? 6 : 12, (targetFeetY - coreAboveAnchorPx) - topMarginPx);
      const baseLiftPx = isFlying ? Math.min(desiredLiftPx, maxSafeLift) : 0;

      // Subtle smooth hover breath only for flying species with static native idle body Y.
      let hoverBobPx = 0;
      if (isFlying && !this.reduced && !entry.faintStartMs && !entry.hasNativeBodyBob) {
        const bobAmp = tier === 'soar'
          ? (isCompactViewport ? 2.2 : 3.4)
          : (tier === 'glide' ? (isCompactViewport ? 1.8 : 2.6) : (isCompactViewport ? 1.4 : 2.0));
        const bobFreq = tier === 'hover' ? 2.5 : 1.85;
        hoverBobPx = Math.sin(tSec * bobFreq + entry.phase) * bobAmp;
      }

      // Drop fainting airborne Pokémon smoothly toward the card surface.
      let faintDropFrac = 0;
      if (entry.faintStartMs > 0) {
        const fDur = entry.faintDurMs || entry.cobblemonAnim?.faintState?.durationMs || 680;
        const fp = clamp((poseMs - entry.faintStartMs) / Math.max(200, fDur), 0, 1);
        faintDropFrac = 1 - Math.pow(1 - fp, 3);
      }
      const activeLiftPx = (baseLiftPx + hoverBobPx) * (1 - faintDropFrac);
      entry.flyingTier = tier;
      entry.isFlying = isFlying;
      entry.baseFlyingLiftPx = baseLiftPx * (1 - faintDropFrac);
      entry.flyingLiftPx = activeLiftPx;

      const clampedPosX = clamp(posX, (-cardW * 0.38) / zoom, (cardW * 0.38) / zoom);
      const lungeHitOffsetY = posY - posZ * 0.38 + microDropWorld + microLiftPx / zoom;
      const totalLiftWorld = activeLiftPx / zoom + lungeHitOffsetY;

      // Apply pose, micro-physics and airborne lift directly to entry.root; camera & shadow remain rock-steady.
      entry.root.rotation.set(rotX + 0.23, rotY, rotZ);
      entry.root.scale.set(scaleXZ, scaleY, scaleXZ);
      entry.root.position.set(clampedPosX, totalLiftWorld, 0);

      // Apply brief key/rim light pulse on 120+ / KO blows (and cleanly restore base intensities)
      if (entry.lightRig) {
        const rig = entry.lightRig;
        if (rig.key) rig.key.intensity = (rig.baseKeyInt ?? 2.38) * (1 + lightPulseAmt);
        if (rig.rim) rig.rim.intensity = (rig.baseRimInt ?? 1.48) * (1 + lightPulseAmt * 1.15);
        if (rig.backRim) rig.backRim.intensity = (rig.baseBackRimInt ?? 0.92) * (1 + lightPulseAmt * 1.1);
      }

      const effZoom = zoom * camZoom;
      const dispCenterX = cssW * 0.5 + (cardCenterX - cssW * 0.5) * camZoom + camKickX;
      const dispFeetY = cssH * 0.5 + (targetFeetY - cssH * 0.5) * camZoom + camKickY;
      const dispLiftPx = activeLiftPx * camZoom;
      const dispModelPxW = w * effZoom;
      const dispModelPxH = h * effZoom;

      // Enclose the entire animated wingspan envelope + flying lift + active lunge/hit offsets.
      const extraLiftTopPx = Math.max(0, dispLiftPx + lungeHitOffsetY * effZoom);
      const extraDropBotPx = Math.max(0, -lungeHitOffsetY * effZoom);
      const envAboveFeetPx = Math.max(dispModelPxH, (sp.envMaxY - sp.anchorMinY) * effZoom + extraLiftTopPx);
      const envBelowFeetPx = Math.max(0, (sp.anchorMinY - sp.envMinY) * effZoom - dispLiftPx + extraDropBotPx);
      const halfEnvX = Math.max(
        cardW * 0.5 * camZoom,
        (sp.anchorCx - sp.envMinX) * effZoom,
        (sp.envMaxX - sp.anchorCx) * effZoom
      ) + Math.abs(clampedPosX * effZoom);

      const padX = Math.max(cardW * 0.46 * camZoom, dispModelPxW * 0.26, 36);
      const padTop = Math.max(cardH * 0.34 * camZoom, dispModelPxH * 0.28, 40);
      const padBottom = Math.max(cardH * 0.30 * camZoom, dispModelPxH * 0.24, 34);
      const vpW = Math.ceil(Math.max(cardW * camZoom, halfEnvX * 2) + padX * 2);
      const vpH = Math.ceil(Math.max(cardH * camZoom, envAboveFeetPx + envBelowFeetPx) + padTop + padBottom);
      const vpLeft = dispCenterX - vpW * 0.5;
      const vpTop = dispFeetY - envAboveFeetPx - padTop;
      const vx = vpLeft;
      const vy = cssH - (vpTop + vpH);

      const sx = clamp(Math.floor(vx), 0, cssW);
      const sy = clamp(Math.floor(vy), 0, cssH);
      const sx2 = clamp(Math.ceil(vx + vpW), 0, cssW);
      const sy2 = clamp(Math.ceil(vy + vpH), 0, cssH);
      const sw = sx2 - sx;
      const sh = sy2 - sy;
      if (sw < 2 || sh < 2) continue;

      const cam = this.camera;
      cam.left = sp.anchorCx - (vpW * 0.5) / effZoom;
      cam.right = sp.anchorCx + (vpW * 0.5) / effZoom;
      cam.top = sp.anchorMinY + (dispFeetY - vpTop) / effZoom;
      cam.bottom = cam.top - vpH / effZoom;
      cam.updateProjectionMatrix();

      // Ground shadow stays smoothly anchored on the card plane below; higher flyers cast
      // a slightly wider, softer shadow so altitude reads unmistakably.
      const shadow = entry.shadowHelper.mesh;
      shadow.position.set(sp.anchorCx, sp.anchorMinY - 0.001, 0);
      shadow.rotation.set(-Math.PI * 0.5 + 0.23, 0, 0);
      const radius = shadow.geometry.parameters.radius;
      const altitudeRatio = isFlying ? clamp(Math.max(0, activeLiftPx) / Math.max(24, refCardH * 0.28), 0, 1.5) : 0;
      const shadowSpread = 1 + altitudeRatio * 0.26;
      const cardFootprint = cardW / Math.max(1, zoom);
      const coreFootprint = sp.coreW > 0.15 ? sp.coreW * 0.48 : Math.min(w * 0.42, 0.56);
      const baseFootprint = Math.min(coreFootprint, cardFootprint * 0.48, 0.56);
      shadow.scale.set((baseFootprint * shadowSpread) / radius, (baseFootprint * 0.72 * shadowSpread) / radius, 1);
      if (shadow.material) {
        shadow.material.opacity = clamp(0.58 - altitudeRatio * 0.18, 0.26, 0.58);
      }
      if (entry.shadowHelper.ringMesh || entry.shadowHelper.discMesh) {
        const maxPedestalR = Math.min(cardFootprint * 0.48, coreFootprint, 0.56);
        const minPedestalR = Math.min(0.24, cardFootprint * 0.42);
        const pedestalR = Math.max(minPedestalR, maxPedestalR);
        if (entry.shadowHelper.discMesh) {
          entry.shadowHelper.discMesh.position.set(sp.anchorCx, sp.anchorMinY - 0.0025, 0);
          entry.shadowHelper.discMesh.rotation.set(-Math.PI * 0.5 + 0.23, 0, 0);
          entry.shadowHelper.discMesh.scale.set(pedestalR, pedestalR * 0.72, 1);
          if (entry.shadowHelper.discMat) {
            entry.shadowHelper.discMat.opacity = clamp(0.18 - altitudeRatio * 0.08, 0.07, 0.18);
          }
        }
        if (entry.shadowHelper.ringMesh) {
          entry.shadowHelper.ringMesh.position.set(sp.anchorCx, sp.anchorMinY - 0.002, 0);
          entry.shadowHelper.ringMesh.rotation.set(-Math.PI * 0.5 + 0.23, 0, 0);
          entry.shadowHelper.ringMesh.scale.set(pedestalR, pedestalR * 0.72, 1);
          if (entry.shadowHelper.ringMat) {
            entry.shadowHelper.ringMat.opacity = clamp(0.72 - altitudeRatio * 0.28, 0.32, 0.72);
          }
        }
      }
      if (entry.shadowHelper.castMesh) {
        const castMesh = entry.shadowHelper.castMesh;
        castMesh.position.set(sp.anchorCx, sp.anchorMinY - 0.004, 0);
        castMesh.rotation.set(-Math.PI * 0.5 + 0.23, 0, 0);
        const baseCastOpacity = Number.isFinite(entry.shadowHelper.baseCastOpacity)
          ? entry.shadowHelper.baseCastOpacity
          : (THEME_LIGHT_PALETTES[this.theme] || THEME_LIGHT_PALETTES.swiss).shadowOpacity;
        // Fade cast silhouette smoothly as altitude increases so elevated flyers never
        // throw heavy dark shadows across adjacent cards or clip sharply at scissor bounds.
        if (entry.shadowHelper.castMat) {
          const castAtten = isFlying ? clamp(1 - altitudeRatio * 0.72, 0.14, 1) : 1;
          entry.shadowHelper.castMat.opacity = baseCastOpacity * castAtten;
        }
        // Keep directional shadow receiver sized to the bird's own envelope (never slicing wingtips).
        const receiverScale = Math.min(Math.max(1.4, sp.envW * 1.06), 2.3) / 2.3;
        castMesh.scale.set(receiverScale, receiverScale, 1);
      }
      if (entry.lightRig?.shadowLight?.target) {
        entry.lightRig.shadowLight.position.set(sp.anchorCx + 0.45, sp.anchorMinY + 7.6, 0.35);
        entry.lightRig.shadowLight.target.position.set(sp.anchorCx, sp.anchorMinY, 0);
        entry.lightRig.shadowLight.target.updateMatrixWorld();
      }
      entry.statusVfx.group.position.set(sp.anchorCx + clampedPosX, sp.anchorMinY + totalLiftWorld, 0);

      const sideIdx = isAi ? 1 : 0;
      const slotIdx = isActive ? 0 : (Number(String(entry.role || '').replace('bench-', '')) + 1 || 0);
      const bodyWidthPx = Math.max(12, sp.coreW * effZoom);
      const bodyHeightPx = Math.max(12, (sp.anchorMaxY - sp.anchorMinY) * effZoom);
      const fullWidthPx = Math.max(bodyWidthPx, dispModelPxW);
      const fullHeightPx = Math.max(bodyHeightPx, dispModelPxH);
      const headTopY = dispFeetY - dispLiftPx - bodyHeightPx + lungeHitOffsetY * effZoom;
      const bodyCenterY = dispFeetY - dispLiftPx - bodyHeightPx * 0.5 + lungeHitOffsetY * effZoom;
      const bodyScreenX = dispCenterX + clampedPosX * effZoom;
      const radiusPx = Math.max(10, Math.max(bodyWidthPx, bodyHeightPx) * 0.5);
      const mouthOffsetY = isAi ? -bodyHeightPx * 0.10 : -bodyHeightPx * 0.24;
      const rawH = Number.isFinite(entry.heightM) ? entry.heightM : 1.2;
      const effH = computeRealWorldHeightMeters(rawH, entry.slug || '');
      const info = {
        valid: true,
        screenX: bodyScreenX,
        screenY: bodyCenterY,
        widthPx: Math.max(24, dispModelPxW),
        heightPx: Math.max(24, dispModelPxH),
        bodyWidthPx,
        bodyHeightPx,
        fullWidthPx,
        fullHeightPx,
        headTopY,
        feetY: dispFeetY,
        radiusPx,
        mouthOffsetX: 0,
        mouthOffsetY,
        aspect: bodyWidthPx / Math.max(1, bodyHeightPx),
        liftPx: dispLiftPx,
        isFlying,
        slug: entry.slug || '',
        heightM: rawH,
        effectiveHeightM: effH,
        worldPos: { x: bodyScreenX - cssW * 0.5, y: cssH * 0.5 - bodyCenterY, z: 0 }
      };
      entry.slotWorldInfo = info;
      slotCoordsMap[entry.key] = info;
      slotCoordsMap[`${sideIdx}:${entry.role}`] = info;
      slotCoordsMap[`${sideIdx}:${slotIdx}`] = info;
      if (!isActive && slotIdx >= 1) {
        slotCoordsMap[`${sideIdx}:bench${slotIdx - 1}`] = info;
      }

      renderer.setViewport(vx, vy, vpW, vpH);
      renderer.setScissor(sx, sy, sw, sh);
      renderer.clearDepth();
      renderer.render(entry.scene, this.camera);
    }

    this._lastSlotCoordsMap = slotCoordsMap;
    if (this.vfx3d && typeof this.vfx3d.render === 'function') {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, cssW, cssH);
      renderer.clearDepth();
      try {
        this.vfx3d.render(renderer, cssW, cssH, tMs, slotCoordsMap);
      } catch {}
    }

    this._scheduleFrame();
  }

  destroy() {
    this.destroyed = true;
    this._stopLoop();

    if (this.resizeObserver) {
      try { this.resizeObserver.disconnect(); } catch {}
      this.resizeObserver = null;
    }
    if (this.onWinResize && hasBrowserDom()) {
      window.removeEventListener('resize', this.onWinResize);
      this.onWinResize = null;
    }

    if (this.vfx3d) {
      try { if (typeof this.vfx3d.dispose === 'function') this.vfx3d.dispose(); } catch {}
      this.vfx3d = null;
    }
    this._pendingAuras = null;
    this._lastSlotCoordsMap = {};
    this.cameraImpact = null;
    this.keyLightPulse = null;
    this.hitStopUntilMs = 0;
    this.hitStopFrozenMs = 0;
    this.idleThrottled = false;
    this._idleSkipToggle = false;
    this._lastCamState = { zoom: 1, kickX: 0, kickY: 0, hitStop: false };

    for (const entry of this.slots.values()) {
      this._disposeSlotEntry(entry);
    }
    this.slots.clear();

    if (this.envBundle) {
      try { this.envBundle.envRT.dispose(); } catch {}
      this.envBundle = null;
    }
    if (this.renderer) {
      try { this.renderer.dispose(); } catch {}
      try { this.renderer.forceContextLoss(); } catch {}
      this.renderer = null;
    }
    this.camera = null;
    this._projOrigin = null;
    this.canvasEl = null;
    this.stageEl = null;
  }
}

// ---------------------------------------------------------------------------
// 8. Showcase3DModel (Interactive 360° Orbit + Zoom + Action Preview Modal Stage)
// ---------------------------------------------------------------------------

export class Showcase3DModel {
  constructor(canvasEl, stageEl, { cobblemonSpec = null, autoRotate = true, heightM } = {}) {
    this.canvasEl = canvasEl || null;
    this.stageEl = stageEl || null;
    this.cobblemonSpec = cobblemonSpec || null;
    this.heightM = cobblemonSpec?.heightM ?? heightM;
    this.autoRotate = autoRotate !== false;

    this.bundle = null;
    this.renderer = null;
    this.envBundle = null;
    this.scene = null;
    this.camera = null;
    this.modelRoot = null;
    this.stablePose = null;
    this.showcaseScale = 1;
    this.showcaseFlyingTier = null;
    this.showcaseHasNativeBob = false;
    this.shadowMesh = null;
    this.shadowCastMat = null;
    this.shadowBaseCastOpacity = 0.36;
    this.shadowBaseRadius = 0.5;
    this.shadowBaseFootprint = 0.5;
    this.hoverPhase = Math.random() * Math.PI * 2;
    this.baseMat = null;
    this.cobblemonAnim = null;
    this.statusVfx = null;
    this.helpersToDispose = [];

    this.previewAction = 'idle'; // 'idle' | 'attack' | 'recoil' | 'sleep'
    this.previewStatuses = new Set();
    this.nextActionPulseMs = 0;
    this.lungeStartMs = 0;
    this.lungeProcedural = false;
    this.hitStartMs = 0;
    this.hitProcedural = false;

    this.yaw = stageEl?.dataset.view === 'back' ? Math.PI : 0.25;
    this.pitch = 0.14;
    this.distance = 3.7;
    this.targetYaw = null;

    this.dragging = false;
    this.activePointerId = null;
    this.lastPtrX = 0;
    this.lastPtrY = 0;

    this.destroyed = false;
    this.reduced = isReducedMotion();
    this.rafId = 0;
    this.lastFrameMs = 0;
    this.cssW = 0;
    this.cssH = 0;
    this.dpr = 1;
    this.resizeObserver = null;
    this._boundListeners = [];

    if (hasBrowserDom() && this.canvasEl && this.cobblemonSpec) {
      this._initAsync();
    }
  }

  async _initAsync() {
    const bundle = await loadThree();
    if (this.destroyed || !bundle || !this.canvasEl || !this.canvasEl.isConnected) return;
    const { THREE } = bundle;

    const cobData = await fetchCobblemonBundle(THREE, this.cobblemonSpec);
    if (this.destroyed || !this.canvasEl || !this.canvasEl.isConnected || !cobData) return;

    try {
      this.bundle = bundle;
      this.renderer = configureRenderer(THREE, this.canvasEl);
      this.envBundle = createStudioEnvMap(THREE, this.renderer);
      this.scene = new THREE.Scene();
      if (this.envBundle?.envMap) this.scene.environment = this.envBundle.envMap;
      addStudioLights(THREE, this.scene, 'swiss');

      // Sleek architectural Swiss pedestal ring at y = 0
      const baseGeo = new THREE.CylinderGeometry(1.12, 1.24, 0.08, 48);
      const baseMatPed = new THREE.MeshStandardMaterial({
        color: 0xe8e9ed,
        roughness: 0.45,
        metalness: 0.25
      });
      const baseMesh = new THREE.Mesh(baseGeo, baseMatPed);
      baseMesh.position.y = -0.04;
      baseMesh.receiveShadow = true;
      this.scene.add(baseMesh);
      this.helpersToDispose.push(baseGeo, baseMatPed);

      const ringGeo = new THREE.RingGeometry(1.06, 1.15, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xd62828,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI * 0.5;
      ringMesh.position.y = 0.005;
      this.scene.add(ringMesh);
      this.helpersToDispose.push(ringGeo, ringMat);

      const innerRingGeo = new THREE.RingGeometry(0.76, 0.79, 48);
      const innerRingMat = new THREE.MeshBasicMaterial({
        color: 0x53555c,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide
      });
      const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
      innerRingMesh.rotation.x = -Math.PI * 0.5;
      innerRingMesh.position.y = 0.006;
      this.scene.add(innerRingMesh);
      this.helpersToDispose.push(innerRingGeo, innerRingMat);

      const heightFactor = computeShowcaseHeightScale(this.heightM);
      const res = buildCobblemonRig(
        THREE,
        cobData.compiledData,
        cobData.baseTex,
        cobData.emiTex,
        1.95,
        heightFactor,
        true,
        this.cobblemonSpec?.slug || ''
      );
      this.modelRoot = res.root;
      this.baseMat = res.baseMat;
      this.cobblemonAnim = res.animState;
      this.stablePose = res.stablePose;
      this.showcaseFlyingTier = res.flyingTier;
      this.showcaseHasNativeBob = Boolean(res.stablePose?.hasNativeBodyBob);
      const sp = res.stablePose;
      const maxHoriz = Math.max(sp.envW, sp.envD, 0.001);
      this.showcaseScale = Math.min(1, 2.42 / maxHoriz, 1.98 / Math.max(sp.envH, 0.001));
      this.helpersToDispose.push(...res.disposables);
      const shadowRadius = clamp(res.shadowRadius * 1.35, 0.45, 0.96);
      const modelHeight = res.modelHeight;
      this.scene.add(res.root);

      const shadow = createGroundShadowMesh(THREE, shadowRadius, 'swiss');
      shadow.mesh.position.y = 0.012;
      this.shadowMesh = shadow.mesh;
      this.shadowBaseRadius = shadowRadius;
      this.scene.add(shadow.mesh);
      this.helpersToDispose.push(shadow.geo, shadow.mat);
      if (shadow.castMesh) {
        shadow.castMesh.position.y = 0.010;
        this.shadowCastMat = shadow.castMat;
        this.shadowBaseCastOpacity = shadow.baseCastOpacity ?? 0.36;
        this.scene.add(shadow.castMesh);
        this.helpersToDispose.push(shadow.castGeo, shadow.castMat);
      }
      if (shadow.tex) this.helpersToDispose.push(shadow.tex);

      this.statusVfx = createStatusVfxController(THREE, modelHeight);
      this.scene.add(this.statusVfx.group);

      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 60);
      this.poseBounds = new THREE.Box3();
      this._bindInteractions();
      this._resize();

      if (this.stageEl && this.stageEl.isConnected) {
        this.stageEl.classList.add('has-glb-model');
      }

      if (this.previewAction !== 'idle') {
        this.playAction(this.previewAction);
      }

      this._scheduleFrame();
    } catch {
      this.destroy();
    }
  }

  playAction(action = 'idle') {
    const act = String(action || 'idle').trim().toLowerCase();
    this.previewAction = act;
    this.previewStatuses.clear();
    this.lungeStartMs = 0;
    this.hitStartMs = 0;
    if (this.cobblemonAnim) {
      this.cobblemonAnim.overlay = null;
      this.cobblemonAnim.faintState = null;
    }

    const tMs = nowMs();
    if (act === 'sleep') {
      this.previewStatuses.add('sleep');
      this.nextActionPulseMs = 0;
    } else if (act === 'attack' || act === 'special') {
      this._firePreviewAttack(tMs, act === 'special');
    } else if (act === 'recoil') {
      this._firePreviewRecoil(tMs);
    } else if (act === 'faint') {
      const clip = this.cobblemonAnim?.anims?.faint || null;
      if (this.cobblemonAnim) {
        this.cobblemonAnim.faintState = {
          clip,
          startMs: tMs,
          durationMs: clamp(((clip?.len) || 1.1) * 1000, 500, 1800)
        };
      }
      this.nextActionPulseMs = 0;
    } else {
      this.previewAction = 'idle';
      this.nextActionPulseMs = 0;
    }
  }

  _firePreviewAttack(tMs, useSpecial = false) {
    this.lungeStartMs = tMs;
    const played = this.cobblemonAnim
      ? triggerCobblemonOverlay(this.cobblemonAnim, useSpecial ? 'special' : 'attack')
      : false;
    this.lungeProcedural = !played;
    this.nextActionPulseMs = tMs + 1650;
  }

  _firePreviewRecoil(tMs) {
    this.hitStartMs = tMs;
    const played = this.cobblemonAnim
      ? triggerCobblemonOverlay(this.cobblemonAnim, 'recoil')
      : false;
    this.hitProcedural = !played;
    this.nextActionPulseMs = tMs + 1350;
  }

  _addListener(target, type, fn, opts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opts);
    this._boundListeners.push({ target, type, fn, opts });
  }

  _bindInteractions() {
    const cv = this.canvasEl;
    if (!cv) return;

    this._addListener(cv, 'pointerdown', (e) => {
      if (this.destroyed) return;
      this.dragging = true;
      this.activePointerId = e.pointerId;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      this.targetYaw = null;
      try { cv.setPointerCapture(e.pointerId); } catch {}
    });

    this._addListener(cv, 'pointermove', (e) => {
      if (!this.dragging || e.pointerId !== this.activePointerId) return;
      const dx = e.clientX - this.lastPtrX;
      const dy = e.clientY - this.lastPtrY;
      this.lastPtrX = e.clientX;
      this.lastPtrY = e.clientY;
      this.yaw += dx * 0.011;
      this.pitch = clamp(this.pitch + dy * 0.008, -0.35, 0.55);
    });

    const endDrag = (e) => {
      if (!this.dragging || (this.activePointerId != null && e.pointerId !== this.activePointerId)) return;
      this.dragging = false;
      try { cv.releasePointerCapture(this.activePointerId); } catch {}
      this.activePointerId = null;
    };
    this._addListener(cv, 'pointerup', endDrag);
    this._addListener(cv, 'pointercancel', endDrag);

    this._addListener(cv, 'wheel', (e) => {
      if (this.destroyed) return;
      e.preventDefault();
      this.distance = clamp(this.distance + e.deltaY * 0.0028, 2.6, 5.2);
    }, { passive: false });

    this._addListener(window, 'resize', () => this._resize(), { passive: true });
    if (typeof ResizeObserver === 'function') {
      try {
        this.resizeObserver = new ResizeObserver(() => this._resize());
        this.resizeObserver.observe(this.stageEl || cv);
      } catch {
        this.resizeObserver = null;
      }
    }
  }

  _resize() {
    if (this.destroyed || !this.renderer || !this.canvasEl || !hasBrowserDom()) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.canvasEl.width || 300));
    const h = Math.max(1, Math.round(rect.height || this.canvasEl.height || 260));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w !== this.cssW || h !== this.cssH || dpr !== this.dpr) {
      this.cssW = w;
      this.cssH = h;
      this.dpr = dpr;
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
    }
  }

  _updateCamera() {
    if (!this.camera) return;
    const cam = this.camera;
    const targetY = 0.88;
    const angle = this.pitch + 0.06;
    const aspect = this.cssW / Math.max(this.cssH, 1);
    // Frame the full plinth and leave space for the upper edge of tall poses.
    const half = Math.max(1.43, 1.35 / aspect, 1.02 + Math.sin(angle) * 1.25);
    cam.top = half * this.distance / 3.7;
    cam.bottom = -cam.top;
    cam.right = cam.top * aspect;
    cam.left = -cam.right;
    cam.position.set(0, targetY + Math.sin(angle) * 10, Math.cos(angle) * 10);
    cam.lookAt(0, targetY, 0);
    cam.updateProjectionMatrix();
  }

  setView(view) {
    const v = String(view || 'front').toLowerCase();
    if (this.stageEl) this.stageEl.dataset.view = v;
    this.autoRotate = false;
    this.targetYaw = v === 'back' ? Math.PI : 0;
  }

  toggleAutoRotate() {
    this.autoRotate = !this.autoRotate;
    if (this.autoRotate) this.targetYaw = null;
    return this.autoRotate;
  }

  _stopLoop() {
    if (this.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = 0;
  }

  _scheduleFrame() {
    if (this.rafId || this.destroyed || !this.renderer) return;
    if (typeof requestAnimationFrame !== 'function') return;
    this.rafId = requestAnimationFrame((ts) => this._frame(ts));
  }

  _frame(ts) {
    this.rafId = 0;
    if (this.destroyed || !this.renderer || !this.canvasEl || !this.canvasEl.isConnected) return;

    const tMs = typeof ts === 'number' ? ts : nowMs();
    const dt = this.lastFrameMs ? clamp((tMs - this.lastFrameMs) / 1000, 0, 0.05) : 0.016;
    this.lastFrameMs = tMs;
    const tSec = tMs * 0.001;

    this._resize();

    // Repeat preview attack/recoil smoothly while user stays in that preview mode
    if (this.nextActionPulseMs > 0 && tMs >= this.nextActionPulseMs && !this.reduced) {
      if (this.previewAction === 'attack' || this.previewAction === 'special') {
        this._firePreviewAttack(tMs, this.previewAction === 'special');
      } else if (this.previewAction === 'recoil') {
        this._firePreviewRecoil(tMs);
      }
    }

    if (this.cobblemonAnim) {
      updateCobblemonAnim(this.cobblemonAnim, dt, tMs, this.reduced, this.previewStatuses);
    }

    const statusPose = this.statusVfx
      ? this.statusVfx.update(this.previewStatuses, tSec, this.reduced)
      : { bodyRotX: 0, bodyRotY: 0, bodyRotZ: 0, bodyPosX: 0, bodyPosY: 0 };

    if (this.targetYaw !== null && !this.dragging) {
      const delta = normalizeAngleDelta(this.yaw, this.targetYaw);
      if (Math.abs(delta) < 0.008) {
        this.yaw = this.targetYaw;
        this.targetYaw = null;
      } else {
        this.yaw += delta * Math.min(1, dt * 10);
      }
    } else if (this.autoRotate && !this.dragging && !this.reduced) {
      this.yaw += dt * 0.58;
    }

    let posX = statusPose.bodyPosX;
    let posY = statusPose.bodyPosY;
    let posZ = 0;
    let rotX = statusPose.bodyRotX;
    let rotZ = statusPose.bodyRotZ;
    let hitFlashFrac = 0;

    if (this.lungeStartMs > 0) {
      const elapsed = tMs - this.lungeStartMs;
      const dur = 420;
      if (elapsed >= 0 && elapsed < dur) {
        const p = elapsed / dur;
        const thrust = Math.sin(p * Math.PI);
        posY += thrust * 0.16;
        posZ += thrust * (this.lungeProcedural ? 0.34 : 0.16);
        rotX += thrust * (this.lungeProcedural ? 0.18 : 0.08);
      } else if (elapsed >= dur) {
        this.lungeStartMs = 0;
      }
    }

    if (this.hitStartMs > 0) {
      const elapsed = tMs - this.hitStartMs;
      const dur = 340;
      if (elapsed >= 0 && elapsed < dur) {
        const p = elapsed / dur;
        posX += Math.sin(p * Math.PI * 7) * (1 - p) * 0.14;
        posZ -= Math.sin(p * Math.PI) * 0.22;
        if (elapsed < 220) hitFlashFrac = Math.sin((elapsed / 220) * Math.PI);
      } else if (elapsed >= dur) {
        this.hitStartMs = 0;
      }
    }

    updateMaterialEmissive(this.baseMat, this.previewStatuses, tSec, hitFlashFrac);

    if (this.modelRoot && this.stablePose) {
      // Cached rest-pose scale and core anchor prevent wing flaps from bouncing or resizing in Showcase.
      const sp = this.stablePose;
      const scale = this.showcaseScale || 1;
      const baseLift = getShowcaseLiftWorld(this.showcaseFlyingTier);
      const hoverBob = (this.showcaseFlyingTier && !this.reduced && !this.showcaseHasNativeBob)
        ? Math.sin(tSec * 1.9 + this.hoverPhase) * 0.032
        : 0;
      const liftY = baseLift + hoverBob;
      const yaw = this.yaw + statusPose.bodyRotY;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const rCx = sp.anchorCx * cosY + sp.anchorCz * sinY;
      const rCz = -sp.anchorCx * sinY + sp.anchorCz * cosY;

      this.modelRoot.scale.setScalar(scale);
      this.modelRoot.rotation.set(rotX, yaw, rotZ);
      this.modelRoot.position.set(
        posX - rCx * scale,
        posY + liftY - sp.anchorMinY * scale,
        posZ - rCz * scale
      );
      if (this.shadowMesh) {
        const altFrac = this.showcaseFlyingTier ? clamp(liftY / 0.42, 0, 1.2) : 0;
        const spread = 1 + altFrac * 0.24;
        this.shadowMesh.scale.set(spread, spread, 1);
        if (this.shadowMesh.material) {
          this.shadowMesh.material.opacity = clamp(0.52 - altFrac * 0.17, 0.24, 0.52);
        }
        if (this.shadowCastMat) {
          this.shadowCastMat.opacity = this.shadowBaseCastOpacity * clamp(1 - altFrac * 0.55, 0.28, 1);
        }
      }
      if (this.statusVfx) {
        this.statusVfx.group.position.set(posX, posY + liftY, posZ);
      }
    }

    this._updateCamera();
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);

    this._scheduleFrame();
  }

  destroy() {
    this.destroyed = true;
    this._stopLoop();

    for (const { target, type, fn, opts } of this._boundListeners) {
      try { target.removeEventListener(type, fn, opts); } catch {}
    }
    this._boundListeners.length = 0;

    if (this.resizeObserver) {
      try { this.resizeObserver.disconnect(); } catch {}
      this.resizeObserver = null;
    }

    if (this.stageEl && this.stageEl.isConnected) {
      this.stageEl.classList.remove('has-glb-model');
    }

    if (this.statusVfx) {
      try { this.statusVfx.dispose(); } catch {}
      this.statusVfx = null;
    }

    for (const item of this.helpersToDispose) {
      try { if (item && typeof item.dispose === 'function') item.dispose(); } catch {}
    }
    this.helpersToDispose.length = 0;

    if (this.envBundle) {
      try { this.envBundle.envRT.dispose(); } catch {}
      this.envBundle = null;
    }
    if (this.renderer) {
      try { this.renderer.dispose(); } catch {}
      try { this.renderer.forceContextLoss(); } catch {}
      this.renderer = null;
    }

    this.cobblemonAnim = null;
    this.baseMat = null;
    this.scene = null;
    this.camera = null;
    this.modelRoot = null;
    this.stablePose = null;
    this.shadowMesh = null;
    this.shadowCastMat = null;
    this.canvasEl = null;
    this.stageEl = null;
  }
}
