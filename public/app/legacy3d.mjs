/**
 * Standalone Legacy 3D Model Loaders (Archived / Pre-Cobblemon).
 * Extracted from the active runtime so the live app uses bundled Cobblemon
 * voxel rigs exclusively without falling back to external Showdown GIFs or .glb assets.
 */
import { esc, getPokemonSpriteSlug, getPokemonSpriteUrl } from './cardface.mjs';

export const POKEMON_3D_CDN_BASE = 'https://cdn.jsdelivr.net/gh/Pokemon-3D-api/assets@main/models/opt/';
export const POKEMON_3D_RAW_BASE = 'https://raw.githubusercontent.com/Pokemon-3D-api/assets/main/models/opt/';

const DRACO_PRIMARY_PATH = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';
const DRACO_FALLBACK_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

let threeBundlePromise = null;
let primaryLoaderBundle = null;
let fallbackLoaderBundle = null;
const gltfCache = new Map();

function hasBrowserDom() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Resolve Pokemon-3D-api CDN/raw GLB fallback URLs for a Pokémon card or slug.
 */
export function getPokemon3DGlbUrls(cardOrName, modelMap = null, spriteMap = null) {
  if (!modelMap || typeof modelMap !== 'object') return [];
  const slug = getPokemonSpriteSlug(cardOrName, spriteMap);
  if (!slug) return [];
  const rel = modelMap[slug];
  if (!rel || typeof rel !== 'string') return [];
  return [`${POKEMON_3D_CDN_BASE}${rel}`, `${POKEMON_3D_RAW_BASE}${rel}`];
}

const SHOWDOWN_MULTIWORD_SUFFIXES = [
  ['-mega-x', '-megax'],
  ['-mega-y', '-megay'],
  ['-dawn-wings', '-dawnwings'],
  ['-dusk-mane', '-duskmane'],
  ['-rapid-strike', '-rapidstrike'],
  ['-pom-pom', '-pompom'],
  ['-pa-u', '-pau'],
  ['-paldea-combat', '-paldeacombat'],
  ['-paldea-blaze', '-paldeablaze'],
  ['-paldea-aqua', '-paldeaaqua']
];

const SHOWDOWN_FORM_SUFFIX_RE = /-(mega|megax|megay|alola|galar|hisui|paldea|paldeacombat|paldeablaze|paldeaaqua|origin|wash|heat|frost|fan|mow|dawnwings|duskmane|ultra|bloodmoon|therian|sky|sunny|rainy|snowy|pompom|pau|sensu|plant|sandy|trash|rapidstrike|cornerstone|hearthflame|wellspring|crowned|eternamax|f|m)$/;

/**
 * Convert a normalized Pokédex slug into a Pokémon Showdown animated sprite ID.
 */
export function toShowdownSpriteId(slug) {
  let s = String(slug || '').trim().toLowerCase();
  if (!s) return '';
  for (const [from, to] of SHOWDOWN_MULTIWORD_SUFFIXES) {
    if (s.endsWith(from)) {
      s = s.slice(0, -from.length) + to;
      break;
    }
  }
  const m = s.match(SHOWDOWN_FORM_SUFFIX_RE);
  if (m) {
    const base = s.slice(0, -m[0].length).replace(/-/g, '');
    return `${base}-${m[1]}`;
  }
  return s.replace(/-/g, '');
}

/**
 * Resolve Showdown animated GIF standee URLs with local 2D sprite fallback.
 */
export function getPokemon3DModelUrls(cardOrName, spriteMap = null, view = 'front') {
  const slug = getPokemonSpriteSlug(cardOrName, spriteMap);
  if (!slug) return [];
  const sdId = toShowdownSpriteId(slug);
  const localSpriteUrl = getPokemonSpriteUrl(slug);
  if (!sdId) return localSpriteUrl ? [localSpriteUrl] : [];
  const enc = encodeURIComponent(sdId);
  const urls = view === 'back'
    ? [
        `https://play.pokemonshowdown.com/sprites/ani-back/${enc}.gif`,
        `https://play.pokemonshowdown.com/sprites/ani/${enc}.gif`,
        `https://play.pokemonshowdown.com/sprites/gen5ani-back/${enc}.gif`
      ]
    : [
        `https://play.pokemonshowdown.com/sprites/ani/${enc}.gif`,
        `https://play.pokemonshowdown.com/sprites/gen5ani/${enc}.gif`
      ];
  if (localSpriteUrl) urls.push(localSpriteUrl);
  return urls;
}

/**
 * Render legacy 2D-billboard / Showdown GIF standee figure HTML.
 */
export function renderPokemon3DFigure(cardOrName, spriteMap = null, opts = {}) {
  const { view = 'front', cls = 'ptcgp-3d-img', alt = '' } = opts || {};
  const urls = getPokemon3DModelUrls(cardOrName, spriteMap, view);
  if (!urls.length) return '';
  const [primary, ...rest] = urls;
  return `<img class="${esc(cls)}" src="${esc(primary)}" data-fallbacks="${esc(rest.join('|'))}" alt="${esc(alt)}" decoding="async" referrerpolicy="no-referrer">`;
}

async function loadLegacyThree() {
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

function getLoaderBundle(bundle, useFallbackDraco = false) {
  const { GLTFLoader, DRACOLoader } = bundle;
  if (!useFallbackDraco) {
    if (!primaryLoaderBundle) {
      const draco = new DRACOLoader();
      draco.setDecoderPath(DRACO_PRIMARY_PATH);
      const gltf = new GLTFLoader();
      gltf.setCrossOrigin('anonymous');
      gltf.setDRACOLoader(draco);
      primaryLoaderBundle = { gltf, draco };
    }
    return primaryLoaderBundle;
  }
  if (!fallbackLoaderBundle) {
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_FALLBACK_PATH);
    const gltf = new GLTFLoader();
    gltf.setCrossOrigin('anonymous');
    gltf.setDRACOLoader(draco);
    fallbackLoaderBundle = { gltf, draco };
  }
  return fallbackLoaderBundle;
}

function loadUrlWithLoader(loader, url) {
  return new Promise((resolve, reject) => {
    loader.load(url, (gltf) => resolve(gltf), undefined, (err) => reject(err || new Error(`Failed to load ${url}`)));
  });
}

/**
 * Fetch and cache an external Draco-compressed .glb model by fallback URL list.
 */
export async function fetchGlbCached(urls) {
  const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (!list.length) return null;
  const cacheKey = list[0];
  if (gltfCache.has(cacheKey)) return gltfCache.get(cacheKey);

  const task = (async () => {
    const bundle = await loadLegacyThree();
    if (!bundle) return null;
    if (!bundle.GLTFLoader) {
      try {
        const [{ GLTFLoader }, { DRACOLoader }, SkeletonUtils] = await Promise.all([
          import('three/addons/loaders/GLTFLoader.js'),
          import('three/addons/loaders/DRACOLoader.js'),
          import('three/addons/utils/SkeletonUtils.js')
        ]);
        Object.assign(bundle, { GLTFLoader, DRACOLoader, SkeletonUtils });
      } catch {
        return null;
      }
    }
    const primary = getLoaderBundle(bundle, false);
    for (const url of list) {
      try {
        const gltf = await loadUrlWithLoader(primary.gltf, url);
        if (gltf && gltf.scene) return { scene: gltf.scene, animations: Array.isArray(gltf.animations) ? gltf.animations : [] };
      } catch {}
    }
    const fallback = getLoaderBundle(bundle, true);
    for (const url of list) {
      try {
        const gltf = await loadUrlWithLoader(fallback.gltf, url);
        if (gltf && gltf.scene) return { scene: gltf.scene, animations: Array.isArray(gltf.animations) ? gltf.animations : [] };
      } catch {}
    }
    return null;
  })();

  gltfCache.set(cacheKey, task);
  const result = await task;
  if (!result) gltfCache.delete(cacheKey);
  return result;
}

/**
 * Clone, scale, ground, and initialize idle animation on a fetched GLB scene.
 */
export function normalizeClonedGlbModel(bundle, gltfData, baseTarget = 1.48, heightFactor = 1, isShowcase = false) {
  const { THREE, SkeletonUtils } = bundle;
  const clone = SkeletonUtils.clone(gltfData.scene);

  clone.traverse((obj) => {
    if (obj.isSkinnedMesh) obj.frustumCulled = false;
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
    if (obj.isMesh && obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if ((m.transparent || m.alphaTest > 0) && m.side !== THREE.DoubleSide) m.side = THREE.DoubleSide;
        if ('envMapIntensity' in m) m.envMapIntensity = 0.75;
        if (typeof m.metalness === 'number' && m.metalness > 0.6) {
          m.metalness = 0.48;
          if (typeof m.roughness === 'number' && m.roughness < 0.3) m.roughness = 0.32;
        }
      }
    }
  });

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();

  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  let shadowRadius = 0.38;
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
      offsetX = -center.x * scale;
      offsetY = -box.min.y * scale;
      offsetZ = -center.z * scale;
      modelHeight = clamp(size.y * scale, 0.36, desiredH * 1.35);
      rigRefSpan = Math.max(
        (size.y * 0.97 + size.z * 0.23) * scale,
        Math.max(size.x, size.z) * scale * 0.52,
        0.36
      );
    }
  }

  const root = new THREE.Group();
  // Animated GLB root tracks must never overwrite the normalization transform.
  const pivot = new THREE.Group();
  pivot.scale.setScalar(scale);
  pivot.position.set(offsetX, offsetY, offsetZ);
  pivot.add(clone);
  root.add(pivot);

  let mixer = null;
  if (gltfData.animations && gltfData.animations.length > 0) {
    try {
      mixer = new THREE.AnimationMixer(clone);
      const idle = gltfData.animations.find(clip => /idle|wait|standing/i.test(clip.name));
      const action = mixer.clipAction(idle || gltfData.animations[0]);
      action.play();
      mixer.update(0);
    } catch {
      mixer = null;
    }
  }

  return { root, clone, mixer, shadowRadius, modelHeight, rigRefSpan };
}
