#!/usr/bin/env node
/**
 * Extracts compact Minecraft Cobblemon 3D Pixel/Voxel models (Bedrock .geo.json, pixel .png,
 * optional emissive _emi.png, and curated battle animation clips) from Modrinth JARs:
 *   1. cobblemon (base)
 *   2. cobblemon-mega-showdown (overlays Megas / Primal / Origin / Gen 2-4 legendaries)
 *   3. allthemons (fills missing species)
 *
 * Raw JARs are cached outside the repo in `os.tmpdir()/pocket-lab-cobblemon-cache/`.
 * Outputs:
 *   - `public/assets/cobblemon/{slug}.json`, `{slug}.png`, optional `{slug}_emi.png`
 *   - `public/data/cobblemon-models.json` (`{ [slug]: [flag, heightInMeters] }`, flag 0 = height only)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { loadDexHeights } from './sync_3d_heights.mjs';
import { normalizeSpeciesSlug } from '../../public/app/cardface.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const CARDS_PATH = resolve(ROOT, 'public', 'data', 'cards.json');
const SPRITES_PATH = resolve(ROOT, 'public', 'data', 'sprites.json');
const OUT_ASSETS_DIR = resolve(ROOT, 'public', 'assets', 'cobblemon');
const OUT_MANIFEST_PATH = resolve(ROOT, 'public', 'data', 'cobblemon-models.json');
const CACHE_DIR = join(tmpdir(), 'pocket-lab-cobblemon-cache');

const MODRINTH_PROJECTS = [
  { id: 'cobblemon', key: 'cobblemon' },
  { id: 'cobblemon-mega-showdown', key: 'mega_showdown' },
  { id: 'allthemons', key: 'allthemons' }
];

const EXTRA_KNOWN_SLUGS = [
  'giratina-origin',
  'dialga-origin',
  'palkia-origin',
  'kyogre-primal',
  'groudon-primal',
  'shaymin-sky',
  'lycanroc-midnight',
  'lycanroc-dusk',
  'wishiwashi-school',
  'enamorus-therian',
  'tauros-paldea-blaze',
  'tauros-paldea-aqua',
  'eternatus-eternamax',
  'greninja-ash',
  'mewtwo-armored',
  'ursaluna-bloodmoon'
];

// Exclude cosmetic/variant aspects unless explicitly requested by the slug's form.
const DISALLOWED_ASPECTS = new Set([
  'shiny',
  'female',
  'zombie',
  'cosplay',
  'cap',
  'party-hat',
  'halloween',
  'christmas',
  'valentine',
  'easter',
  'april-fools',
  'gmax',
  'gigantamax',
  'dynamax',
  'shadow',
  'radiant',
  'ancient-variant',
  'totem',
  'partner',
  'starter',
  'spiky-eared',
  'phd',
  'pop-star',
  'rock-star',
  'belle',
  'libre',
  'original-cap',
  'hoenn-cap',
  'sinnoh-cap',
  'unova-cap',
  'kalos-cap',
  'alola-cap',
  'partner-cap',
  'world-cap',
  'kanto-cap',
  'clone',
  'pink',
  'valencian',
  'crystal',
  'magikarp-jump',
  'sheared',
  'baile',
  'pom-pom',
  'pau',
  'sensu',
  'autumn',
  'winter',
  'summer',
  'spring',
  'sandy',
  'trash',
  'plant',
  'sunshine',
  'overcast',
  'east',
  'west',
  'blue-striped',
  'red-striped',
  'zen',
  'blade',
  'shield',
  'small',
  'large',
  'super',
  'average',
  'unbound',
  'complete',
  '10',
  '50',
  'busted',
  'noice',
  'hangry',
  'crowned',
  'hero',
  'zero',
  'family-of-three',
  'family-of-four',
  'three-segment',
  'two-segment',
  'roaming',
  'terastal',
  'stellar',
  'wellspring',
  'hearthflame',
  'cornerstone'
]);

const FORM_ASPECT_MAP = [
  ['-mega-x', [['mega-x'], ['mega_x'], ['mega', 'x']]],
  ['-mega-y', [['mega-y'], ['mega_y'], ['mega', 'y']]],
  ['-mega', [['mega']]],
  ['-alola', [['alolan'], ['alola']]],
  ['-galar', [['galarian'], ['galar']]],
  ['-hisui', [['hisuian'], ['hisui']]],
  ['-paldea-combat', [['paldean', 'combat-breed'], ['paldean', 'combat'], ['combat-breed'], ['paldean']]],
  ['-paldea-blaze', [['paldean', 'blaze-breed'], ['paldean', 'blaze'], ['blaze-breed']]],
  ['-paldea-aqua', [['paldean', 'aqua-breed'], ['paldean', 'aqua'], ['aqua-breed']]],
  ['-paldea', [['paldean'], ['paldea']]],
  ['-origin', [['origin'], ['origin-forme']]],
  ['-primal', [['primal']]],
  ['-wash', [['wash-appliance'], ['wash']]],
  ['-heat', [['heat-appliance'], ['heat']]],
  ['-frost', [['frost-appliance'], ['frost']]],
  ['-fan', [['fan-appliance'], ['fan']]],
  ['-mow', [['mow-appliance'], ['mow']]],
  ['-dawn-wings', [['dawn-fusion'], ['dawn-wings'], ['dawn_wings'], ['dawn']]],
  ['-dusk-mane', [['dusk-fusion'], ['dusk-mane'], ['dusk_mane'], ['dusk']]],
  ['-ultra', [['ultra-fusion'], ['ultra'], ['ultra-burst']]],
  ['-sunny', [['sunny'], ['sunny-form']]],
  ['-rainy', [['rainy'], ['rainy-form']]],
  ['-snowy', [['snowy'], ['snowy-form']]],
  ['-sky', [['sky'], ['sky-forme']]],
  ['-midnight', [['midnight'], ['midnight-form']]],
  ['-dusk', [['dusk'], ['dusk-form']]],
  ['-school', [['school'], ['school-form']]],
  ['-therian', [['therian'], ['therian-forme']]],
  ['-rapid-strike', [['rapid-strike'], ['rapid-strike-style']]],
  ['-cornerstone', [['cornerstone-mask'], ['cornerstone']]],
  ['-hearthflame', [['hearthflame-mask'], ['hearthflame']]],
  ['-wellspring', [['wellspring-mask'], ['wellspring']]],
  ['-white-striped', [['white-striped'], ['hisuian']]],
  ['-bloodmoon', [['bloodmoon']]],
  ['-eternamax', [['eternamax']]],
  ['-ash', [['ash'], ['battle-bond']]],
  ['-armored', [['armored']]]
];

// Minimal zero-dependency ZIP reader supporting standard EOCD & ZIP64.
class ZipArchive {
  constructor(buffer) {
    this.buf = buffer;
    this.entries = new Map();
    this._parseCentralDirectory();
  }

  _parseCentralDirectory() {
    const buf = this.buf;
    const minEocd = Math.max(0, buf.length - 65557);
    let eocdOffset = -1;
    for (let i = buf.length - 22; i >= minEocd; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) throw new Error('Invalid ZIP: EOCD signature not found');

    let cdCount = buf.readUInt16LE(eocdOffset + 10);
    let cdSize = buf.readUInt32LE(eocdOffset + 12);
    let cdOffset = buf.readUInt32LE(eocdOffset + 16);

    // Check ZIP64 EOCD locator right before EOCD
    if (cdCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
      const locOffset = eocdOffset - 20;
      if (locOffset >= 0 && buf.readUInt32LE(locOffset) === 0x07064b50) {
        const z64Offset = Number(buf.readBigUInt64LE(locOffset + 8));
        if (buf.readUInt32LE(z64Offset) === 0x06064b50) {
          cdCount = Number(buf.readBigUInt64LE(z64Offset + 32));
          cdSize = Number(buf.readBigUInt64LE(z64Offset + 40));
          cdOffset = Number(buf.readBigUInt64LE(z64Offset + 48));
        }
      }
    }

    let pos = cdOffset;
    const end = cdOffset + cdSize;
    for (let i = 0; i < cdCount && pos < end; i++) {
      if (buf.readUInt32LE(pos) !== 0x02014b50) break;
      const method = buf.readUInt16LE(pos + 10);
      let compSize = buf.readUInt32LE(pos + 20);
      let uncompSize = buf.readUInt32LE(pos + 24);
      const nameLen = buf.readUInt16LE(pos + 28);
      const extraLen = buf.readUInt16LE(pos + 30);
      const commentLen = buf.readUInt16LE(pos + 32);
      let localOffset = buf.readUInt32LE(pos + 42);
      const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      // Parse ZIP64 extra field if needed
      if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
        let ep = pos + 46 + nameLen;
        const epEnd = ep + extraLen;
        while (ep + 4 <= epEnd) {
          const headerId = buf.readUInt16LE(ep);
          const dataSize = buf.readUInt16LE(ep + 2);
          if (headerId === 0x0001) {
            let p = ep + 4;
            if (uncompSize === 0xffffffff) { uncompSize = Number(buf.readBigUInt64LE(p)); p += 8; }
            if (compSize === 0xffffffff) { compSize = Number(buf.readBigUInt64LE(p)); p += 8; }
            if (localOffset === 0xffffffff) { localOffset = Number(buf.readBigUInt64LE(p)); p += 8; }
            break;
          }
          ep += 4 + dataSize;
        }
      }

      if (!name.endsWith('/')) {
        this.entries.set(name, { name, method, compSize, uncompSize, localOffset });
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
  }

  readBuffer(name) {
    const e = this.entries.get(name);
    if (!e) return null;
    const buf = this.buf;
    const off = e.localOffset;
    if (buf.readUInt32LE(off) !== 0x04034b50) {
      throw new Error(`Invalid local header for ${name}`);
    }
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    const dataStart = off + 30 + nameLen + extraLen;
    const slice = buf.subarray(dataStart, dataStart + e.compSize);
    if (e.method === 0) return Buffer.from(slice);
    if (e.method === 8) return inflateRawSync(slice);
    throw new Error(`Unsupported ZIP compression method ${e.method} for ${name}`);
  }
}

function parseJsonRelaxed(text) {
  let s = String(text || '').replace(/^\uFEFF/, '');
  try {
    return JSON.parse(s);
  } catch {
    // Strip // and /* */ comments outside strings + trailing commas
    let out = '';
    let inStr = false;
    let esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        out += ch;
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') {
          inStr = true;
          out += ch;
        } else if (ch === '/' && s[i + 1] === '/') {
          while (i < s.length && s[i] !== '\n') i++;
          out += '\n';
        } else if (ch === '/' && s[i + 1] === '*') {
          i += 2;
          while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++;
          i++;
        } else {
          out += ch;
        }
      }
    }
    out = out.replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(out);
  }
}

async function ensureJar(project) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const localPath = join(CACHE_DIR, `${project.id}.jar`);
  if (existsSync(localPath) && statSync(localPath).size > 100000) {
    console.log(`Using cached ${project.id}.jar (${(statSync(localPath).size / 1048576).toFixed(1)} MB)`);
    return localPath;
  }
  const res = await fetch(`https://api.modrinth.com/v2/project/${project.id}/version`, {
    headers: { 'User-Agent': 'PocketLab-Cobblemon-Sync/1.0', Accept: 'application/json' }
  });
  if (!res.ok) throw new Error(`Modrinth API HTTP ${res.status} for ${project.id}`);
  const versions = await res.json();
  const file = versions[0]?.files?.find((f) => f.primary) || versions[0]?.files?.[0];
  if (!file?.url) throw new Error(`No JAR file found on Modrinth for ${project.id}`);
  console.log(`Downloading ${project.id} (${file.filename}, ${(file.size / 1048576).toFixed(1)} MB)...`);
  const dl = await fetch(file.url, { headers: { 'User-Agent': 'PocketLab-Cobblemon-Sync/1.0' } });
  if (!dl.ok) throw new Error(`Download HTTP ${dl.status} for ${file.url}`);
  const buf = Buffer.from(await dl.arrayBuffer());
  writeFileSync(localPath, buf);
  return localPath;
}

function stripNamespace(id) {
  const s = String(id || '').trim().toLowerCase();
  const idx = s.indexOf(':');
  return idx >= 0 ? s.slice(idx + 1) : s;
}

function normalizeSpeciesId(id) {
  return stripNamespace(id).replace(/[^a-z0-9]/g, '');
}

function roundNumbersDeep(val) {
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 0;
    const r = Math.round(val * 1000) / 1000;
    return Object.is(r, -0) ? 0 : r;
  }
  if (Array.isArray(val)) return val.map(roundNumbersDeep);
  if (val && typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) out[k] = roundNumbersDeep(v);
    }
    return out;
  }
  return val;
}

function buildAssetStore(archives) {
  // Ordered: [ { key: 'cobblemon', zip }, { key: 'mega_showdown', zip }, { key: 'allthemons', zip } ]
  const resolversBySource = {
    cobblemon: new Map(),
    mega_showdown: new Map(),
    allthemons: new Map()
  };

  // For models/posers/anims/textures: higher-priority later source can add new assets;
  // for same resource key, keep earlier source UNLESS later source is mega_showdown (which intentionally updates models/posers)
  const models = new Map();       // 'ns:name.geo' or 'name.geo' -> { zip, entryName, source }
  const posers = new Map();       // 'ns:stem' or 'stem' -> { zip, entryName, source }
  const animations = new Map();   // 'ns:stem' or 'stem' -> { zip, entryName, source }
  const textures = new Map();     // 'ns:textures/...' or 'textures/...' -> { zip, entryName, source }

  const putAsset = (map, key, val, allowOverride) => {
    if (!key) return;
    const k = key.toLowerCase();
    if (allowOverride || !map.has(k)) map.set(k, val);
  };

  for (const { key: sourceKey, zip } of archives) {
    const allowOverride = sourceKey === 'mega_showdown';
    for (const entryName of zip.entries.keys()) {
      const m = entryName.match(/^assets\/([^/]+)\/(.+)$/);
      if (!m) continue;
      const ns = m[1].toLowerCase();
      const rel = m[2];
      const relLower = rel.toLowerCase();

      if (relLower.includes('/regionbiasforms/') || relLower.includes('/april_fools/')) continue;

      if (relLower.startsWith('bedrock/pokemon/resolvers/') && relLower.endsWith('.json')) {
        try {
          const json = parseJsonRelaxed(zip.readBuffer(entryName).toString('utf8'));
          if (!json || !json.species || !Array.isArray(json.variations)) continue;
          const spKey = normalizeSpeciesId(json.species);
          const targetMap = resolversBySource[sourceKey];
          if (!targetMap.has(spKey)) targetMap.set(spKey, []);
          targetMap.get(spKey).push({
            order: Number(json.order ?? 0),
            entryName,
            source: sourceKey,
            variations: json.variations
          });
        } catch {
          // ignore malformed resolver
        }
        continue;
      }

      if (relLower.startsWith('bedrock/pokemon/posers/') && relLower.endsWith('.json')) {
        const base = relLower.split('/').pop().slice(0, -5); // strip .json
        const ref = { zip, entryName, source: sourceKey };
        putAsset(posers, `${ns}:${base}`, ref, allowOverride);
        putAsset(posers, base, ref, allowOverride);
        continue;
      }

      if (relLower.startsWith('bedrock/pokemon/models/') && relLower.endsWith('.geo.json')) {
        const file = relLower.split('/').pop();
        const geoId = file.slice(0, -5); // foo.geo
        const stem = file.slice(0, -9);  // foo
        const ref = { zip, entryName, source: sourceKey };
        putAsset(models, `${ns}:${geoId}`, ref, allowOverride);
        putAsset(models, `${ns}:${stem}`, ref, allowOverride);
        putAsset(models, geoId, ref, allowOverride);
        putAsset(models, stem, ref, allowOverride);
        continue;
      }

      if (relLower.startsWith('bedrock/pokemon/animations/') && relLower.endsWith('.animation.json')) {
        const file = relLower.split('/').pop();
        const stem = file.slice(0, -15); // strip .animation.json
        const ref = { zip, entryName, source: sourceKey };
        putAsset(animations, `${ns}:${stem}`, ref, allowOverride);
        putAsset(animations, stem, ref, allowOverride);
        continue;
      }

      if (relLower.startsWith('textures/') && relLower.endsWith('.png')) {
        const ref = { zip, entryName, source: sourceKey };
        putAsset(textures, `${ns}:${relLower}`, ref, allowOverride);
        putAsset(textures, relLower, ref, allowOverride);
        const fileOnly = relLower.split('/').pop();
        putAsset(textures, `file:${ns}:${fileOnly}`, ref, false);
        putAsset(textures, `file:${fileOnly}`, ref, false);
      }
    }
  }

  // Sort each species' resolvers by order ascending
  for (const map of Object.values(resolversBySource)) {
    for (const list of map.values()) {
      list.sort((a, b) => a.order - b.order || a.entryName.localeCompare(b.entryName));
    }
  }

  return { resolversBySource, models, posers, animations, textures };
}

function lookupAsset(map, id) {
  if (!id || typeof id !== 'string') return null;
  const raw = id.trim().toLowerCase();
  if (map.has(raw)) return map.get(raw);
  const stripped = stripNamespace(raw);
  if (map.has(stripped)) return map.get(stripped);
  if (stripped.endsWith('.json') && map.has(stripped.slice(0, -5))) return map.get(stripped.slice(0, -5));
  return null;
}

function resolveTextureId(texField) {
  if (!texField) return null;
  if (typeof texField === 'string') return texField;
  if (typeof texField === 'object') {
    if (Array.isArray(texField.frames) && texField.frames.length) {
      return typeof texField.frames[0] === 'string' ? texField.frames[0] : null;
    }
    if (typeof texField.texture === 'string') return texField.texture;
  }
  return null;
}

function isVariationEligible(varAspects, targetAspectSet) {
  const aspects = (varAspects || []).map((a) => String(a || '').toLowerCase());
  for (const a of aspects) {
    if (targetAspectSet.has(a)) continue;
    // Allow base/neutral gender or default aspects? No — any aspect not in targetAspectSet must not be required
    return false;
  }
  return true;
}

function applyResolversForAspects(resolverList, targetAspects) {
  const targetSet = new Set(targetAspects.map((a) => a.toLowerCase()));
  const state = {
    poser: null,
    model: null,
    texture: null,
    layers: new Map(),
    matchedFormSpecific: targetSet.size === 0,
    source: null
  };

  for (const res of resolverList || []) {
    for (const v of res.variations || []) {
      const vAspects = (v.aspects || []).map((a) => String(a || '').toLowerCase());
      if (!isVariationEligible(vAspects, targetSet)) continue;
      if (vAspects.length > 0 && targetSet.size > 0) {
        state.matchedFormSpecific = true;
      }
      if (v.poser) state.poser = v.poser;
      if (v.model) state.model = v.model;
      if (v.texture) state.texture = v.texture;
      if (Array.isArray(v.layers)) {
        for (const layer of v.layers) {
          if (!layer || typeof layer !== 'object') continue;
          const lname = String(layer.name || 'layer');
          const prev = state.layers.get(lname) || {};
          state.layers.set(lname, { ...prev, ...layer });
        }
      }
      state.source = res.source;
    }
  }
  return state;
}

function extractEmissiveTextureId(layersMap, baseTextureId) {
  const baseNorm = String(baseTextureId || '').toLowerCase();
  for (const layer of layersMap.values()) {
    if (!layer || !layer.emissive) continue;
    const tid = resolveTextureId(layer.texture);
    if (!tid) continue;
    const tl = tid.toLowerCase();
    if (tl.includes('shiny')) continue;
    if (tl === baseNorm) continue;
    return tid;
  }
  return null;
}

function parseSlugForCobblemon(slug) {
  for (const [sfx, aspectOptions] of FORM_ASPECT_MAP) {
    if (slug.endsWith(sfx) && slug.length > sfx.length) {
      const baseSlug = slug.slice(0, -sfx.length);
      return {
        speciesKey: baseSlug.replace(/[^a-z0-9]/g, ''),
        aspectOptions,
        isForm: true
      };
    }
  }
  return {
    speciesKey: slug.replace(/[^a-z0-9]/g, ''),
    aspectOptions: [[]],
    isForm: false
  };
}

function resolveSlugState(slug, store) {
  const { speciesKey, aspectOptions, isForm } = parseSlugForCobblemon(slug);

  const trySources = (sourceOrder, aspects) => {
    const combined = [];
    for (const sk of sourceOrder) {
      const list = store.resolversBySource[sk].get(speciesKey);
      if (list) combined.push(...list);
    }
    if (!combined.length) return null;
    const st = applyResolversForAspects(combined, aspects);
    if (!st.model || !st.texture) return null;
    if (!lookupAsset(store.models, st.model)) return null;
    if (!lookupAsset(store.textures, resolveTextureId(st.texture))) return null;
    return st;
  };

  // Priority 1: cobblemon + mega_showdown with form-specific aspects
  for (const aspects of aspectOptions) {
    const st = trySources(['cobblemon', 'mega_showdown'], aspects);
    if (st && (!isForm || st.matchedFormSpecific)) {
      return { ...st, speciesKey, matchedAspects: aspects };
    }
  }

  // Priority 2: include allthemons for form-specific or missing species
  for (const aspects of aspectOptions) {
    const st = trySources(['cobblemon', 'mega_showdown', 'allthemons'], aspects);
    if (st && (!isForm || st.matchedFormSpecific)) {
      return { ...st, speciesKey, matchedAspects: aspects };
    }
  }

  // Priority 3: if a form (e.g. rotom-wash or unmodeled form) wasn't found as a specific variation,
  // check if a separate species resolver exists (e.g. slug itself without hyphens)
  if (isForm) {
    const altKey = slug.replace(/[^a-z0-9]/g, '');
    if (altKey !== speciesKey) {
      const combined = [];
      for (const sk of ['cobblemon', 'mega_showdown', 'allthemons']) {
        const list = store.resolversBySource[sk].get(altKey);
        if (list) combined.push(...list);
      }
      if (combined.length) {
        const st = applyResolversForAspects(combined, []);
        if (st.model && st.texture && lookupAsset(store.models, st.model) && lookupAsset(store.textures, resolveTextureId(st.texture))) {
          return { ...st, speciesKey: altKey, matchedAspects: [] };
        }
      }
    }
  }

  // Priority 4: fallback to base species regular form (cobblemon+mega_showdown, then allthemons)
  if (isForm) {
    const baseSt = trySources(['cobblemon', 'mega_showdown'], []) || trySources(['cobblemon', 'mega_showdown', 'allthemons'], []);
    if (baseSt) return { ...baseSt, speciesKey, matchedAspects: [] };
  }

  return null;
}

function parseBedrockCalls(expr) {
  if (typeof expr !== 'string') return [];
  const calls = [];
  // Matches q.bedrock('file', 'clip'), q.bedrock_primary('file', 'clip'), q.bedrock_stateful('file', 'clip'), bedrock('file', 'clip')
  const re = /(?:q\.|query\.)?bedrock(?:_primary|_stateful)?\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/gi;
  let m;
  while ((m = re.exec(expr))) {
    calls.push({ file: m[1].trim().toLowerCase(), clip: m[2].trim().toLowerCase() });
  }
  return calls;
}

function parseQuirkBlinkCalls(expr) {
  if (typeof expr !== 'string') return [];
  const calls = [];
  // Matches q.bedrock_quirk('file', 'blink') or q.bedrock_quirk('file', ['blink', ...])
  const reSingle = /(?:q\.|query\.)?bedrock_quirk\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/gi;
  let m;
  while ((m = reSingle.exec(expr))) {
    if (m[2].toLowerCase().includes('blink')) {
      calls.push({ file: m[1].trim().toLowerCase(), clip: m[2].trim().toLowerCase() });
    }
  }
  const reArr = /(?:q\.|query\.)?bedrock_quirk\s*\(\s*['"]([^'"]+)['"]\s*,\s*\[([^\]]+)\]/gi;
  while ((m = reArr.exec(expr))) {
    const file = m[1].trim().toLowerCase();
    const items = [...m[2].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1].trim().toLowerCase());
    for (const clip of items) {
      if (clip.includes('blink')) calls.push({ file, clip });
    }
  }
  return calls;
}

function scorePose(poseKey, pose) {
  const k = String(poseKey || '').toLowerCase();
  const types = new Set((pose?.poseTypes || []).map((t) => String(t || '').toUpperCase()));
  const isBattle = pose?.isBattle === true || k.includes('battle');
  if (k.includes('sleep') || types.has('SLEEP')) return -100;
  if (k.includes('shoulder') || types.has('SHOULDER_LEFT') || types.has('SHOULDER_RIGHT')) return -100;
  if (k.includes('portrait') || k.includes('profile') || types.has('PORTRAIT') || types.has('PROFILE')) return -50;
  if (k.includes('walk') || types.has('WALK')) return 10;

  if (isBattle && (types.has('STAND') || k.includes('stand') || k.includes('ground'))) return 100;
  if (types.has('STAND') || k === 'standing' || k === 'stand') return 90;
  if (isBattle && (types.has('HOVER') || types.has('FLY') || k.includes('fly') || k.includes('air'))) return 85;
  if (types.has('HOVER') || k.includes('hover')) return 80;
  if (types.has('FLOAT') || k.includes('float')) return 75;
  if (isBattle && (types.has('SWIM') || k.includes('swim') || k.includes('water'))) return 70;
  if (types.has('SWIM') || k.includes('swim')) return 65;
  if (types.has('FLY') || k.includes('fly')) return 60;
  if (isBattle) return 55;
  return 20;
}

const animJsonCache = new Map();
function getAnimJson(store, fileStem) {
  const key = String(fileStem || '').toLowerCase();
  if (animJsonCache.has(key)) return animJsonCache.get(key);
  const ref = lookupAsset(store.animations, key);
  if (!ref) {
    animJsonCache.set(key, null);
    return null;
  }
  try {
    const parsed = parseJsonRelaxed(ref.zip.readBuffer(ref.entryName).toString('utf8'));
    animJsonCache.set(key, parsed);
    return parsed;
  } catch {
    animJsonCache.set(key, null);
    return null;
  }
}

function findClipInAnimJson(animJson, clipName) {
  const anims = animJson?.animations;
  if (!anims || typeof anims !== 'object') return null;
  const target = String(clipName || '').toLowerCase();
  // Exact match or suffix `.clipName`
  for (const [k, v] of Object.entries(anims)) {
    const kl = k.toLowerCase();
    if (kl === target || kl.endsWith(`.${target}`)) {
      return compactClip(v);
    }
  }
  return null;
}

function compactClip(rawClip) {
  if (!rawClip || typeof rawClip !== 'object' || !rawClip.bones || typeof rawClip.bones !== 'object') return null;
  const bones = {};
  let hasAny = false;
  for (const [bName, bData] of Object.entries(rawClip.bones)) {
    if (!bData || typeof bData !== 'object') continue;
    const entry = {};
    if (bData.rotation !== undefined) entry.rotation = roundNumbersDeep(bData.rotation);
    if (bData.position !== undefined) entry.position = roundNumbersDeep(bData.position);
    if (bData.scale !== undefined) entry.scale = roundNumbersDeep(bData.scale);
    if (Object.keys(entry).length) {
      bones[bName] = entry;
      hasAny = true;
    }
  }
  if (!hasAny) return null;
  const len = Number(rawClip.animation_length);
  return {
    len: Number.isFinite(len) && len > 0 ? roundNumbersDeep(len) : 0,
    loop: rawClip.loop === true || rawClip.loop === 'loop' || rawClip.loop === 'hold_on_last_frame',
    bones
  };
}

function extractPoserAnimations(store, poserId, speciesKey, modelId) {
  const result = { idle: [], attack: null, special: null, recoil: null, faint: null, sleep: null, blink: null };
  const poserRef = lookupAsset(store.posers, poserId) || lookupAsset(store.posers, speciesKey);
  let poserJson = null;
  if (poserRef) {
    try {
      poserJson = parseJsonRelaxed(poserRef.zip.readBuffer(poserRef.entryName).toString('utf8'));
    } catch {
      poserJson = null;
    }
  }

  const candidateAnimFiles = new Set();
  if (modelId) {
    const ms = stripNamespace(modelId).replace(/\.geo$/, '');
    if (ms) candidateAnimFiles.add(ms);
  }
  if (speciesKey) candidateAnimFiles.add(speciesKey);

  let attackRefKey = null;
  let specialRefKey = null;

  if (poserJson && typeof poserJson === 'object') {
    const posesObj = poserJson.poses || {};
    const scoredPoses = Object.entries(posesObj)
      .map(([pk, pv]) => ({
        pk,
        pv,
        score: scorePose(pk, pv),
        calls: (pv?.animations || []).flatMap(parseBedrockCalls)
      }))
      .filter((x) => x.calls.length > 0 && x.score > -40)
      .sort((a, b) => b.score - a.score);

    // Pick best standing/battle pose and keep ALL stacked q.bedrock() clips in that pose
    if (scoredPoses.length) {
      const seen = new Set();
      for (const call of scoredPoses[0].calls) {
        candidateAnimFiles.add(call.file);
        const dedup = `${call.file}::${call.clip}`;
        if (seen.has(dedup)) continue;
        seen.add(dedup);
        const aj = getAnimJson(store, call.file);
        const clip = findClipInAnimJson(aj, call.clip);
        if (clip) result.idle.push(clip);
      }
    }

    // Extract sleep pose clip (`poses.sleep` or any pose with SLEEP poseType)
    for (const [pk, pv] of Object.entries(posesObj)) {
      const types = new Set((pv?.poseTypes || []).map((t) => String(t || '').toUpperCase()));
      if (pk.toLowerCase().includes('sleep') || types.has('SLEEP')) {
        for (const call of (pv?.animations || []).flatMap(parseBedrockCalls)) {
          candidateAnimFiles.add(call.file);
          const aj = getAnimJson(store, call.file);
          const clip = findClipInAnimJson(aj, call.clip);
          if (clip) {
            result.sleep = clip;
            break;
          }
        }
        if (result.sleep) break;
      }
    }

    // Collect blink quirk from poses
    for (const [, pv] of Object.entries(posesObj)) {
      for (const qExpr of pv?.quirks || []) {
        const bCalls = parseQuirkBlinkCalls(qExpr);
        for (const call of bCalls) {
          candidateAnimFiles.add(call.file);
          if (!result.blink) {
            const aj = getAnimJson(store, call.file);
            const clip = findClipInAnimJson(aj, call.clip);
            if (clip) result.blink = clip;
          }
        }
      }
    }

    // Collect namedAnimations / animations (physical, special, recoil, faint, cry)
    const namedSources = [poserJson.animations, poserJson.namedAnimations].filter((x) => x && typeof x === 'object');
    const resolveNamed = (keys) => {
      for (const src of namedSources) {
        for (const k of keys) {
          const val = src[k];
          if (!val) continue;
          const exprs = Array.isArray(val) ? val : [val];
          for (const ex of exprs) {
            for (const call of parseBedrockCalls(ex)) {
              candidateAnimFiles.add(call.file);
              const aj = getAnimJson(store, call.file);
              const clip = findClipInAnimJson(aj, call.clip);
              if (clip) return { clip, refKey: `${call.file}::${call.clip}` };
            }
          }
        }
      }
      return null;
    };

    const physHit = resolveNamed(['physical', 'attack']);
    const specHit = resolveNamed(['special']);
    if (physHit) {
      result.attack = physHit.clip;
      attackRefKey = physHit.refKey;
    }
    if (specHit) {
      if (!result.attack) {
        result.attack = specHit.clip;
        attackRefKey = specHit.refKey;
      } else if (specHit.refKey !== attackRefKey) {
        result.special = specHit.clip;
        specialRefKey = specHit.refKey;
      }
    }
    const recoilHit = resolveNamed(['recoil', 'hurt']);
    if (recoilHit) result.recoil = recoilHit.clip;
    const faintHit = resolveNamed(['faint']);
    if (faintHit) result.faint = faintHit.clip;
    if (!result.attack) {
      const cryHit = resolveNamed(['cry']);
      if (cryHit) {
        result.attack = cryHit.clip;
        attackRefKey = cryHit.refKey;
      }
    }
  }

  // Fallback scan across candidate animation files for any missing clips
  const scanSuffixes = (suffixes) => {
    for (const file of candidateAnimFiles) {
      const aj = getAnimJson(store, file);
      if (!aj?.animations) continue;
      for (const sfx of suffixes) {
        const clip = findClipInAnimJson(aj, sfx);
        if (clip) return { clip, refKey: `${file}::${sfx}` };
      }
    }
    return null;
  };

  if (!result.idle.length) {
    const fallbackIdle = scanSuffixes([
      'battle_idle',
      'ground_idle',
      'air_idle',
      'water_idle',
      'hover_idle',
      'idle'
    ]);
    if (fallbackIdle) result.idle.push(fallbackIdle.clip);
  }
  if (!result.attack) {
    const physFallback = scanSuffixes(['physical', 'attack', 'special']);
    if (physFallback) {
      result.attack = physFallback.clip;
      attackRefKey = physFallback.refKey;
    }
  }
  if (!result.special) {
    const specFallback = scanSuffixes(['special']);
    if (specFallback && specFallback.refKey !== attackRefKey) {
      result.special = specFallback.clip;
      specialRefKey = specFallback.refKey;
    }
  }
  if (!result.attack && !result.special) {
    const cryFallback = scanSuffixes(['cry']);
    if (cryFallback) result.attack = cryFallback.clip;
  }
  if (!result.recoil) {
    const h = scanSuffixes(['recoil', 'hurt']);
    if (h) result.recoil = h.clip;
  }
  if (!result.faint) {
    const h = scanSuffixes(['faint']);
    if (h) result.faint = h.clip;
  }
  if (!result.sleep) {
    const h = scanSuffixes(['sleep']);
    if (h) result.sleep = h.clip;
  }
  if (!result.blink) {
    const h = scanSuffixes(['blink']);
    if (h) result.blink = h.clip;
  }

  const compactAnims = {};
  if (result.idle.length) compactAnims.idle = result.idle;
  if (result.attack) compactAnims.attack = result.attack;
  if (result.special) compactAnims.special = result.special;
  if (result.recoil) compactAnims.recoil = result.recoil;
  if (result.faint) compactAnims.faint = result.faint;
  if (result.sleep) compactAnims.sleep = result.sleep;
  if (result.blink) compactAnims.blink = result.blink;
  return compactAnims;
}

function compactGeo(geoRaw) {
  const list = geoRaw?.['minecraft:geometry'];
  let g = Array.isArray(list) ? list[0] : null;
  let tw = g?.description?.texture_width;
  let th = g?.description?.texture_height;
  let rawBones = g?.bones;

  // Legacy Bedrock 1.8 format fallback (`geometry.*`)
  if (!rawBones) {
    for (const [k, v] of Object.entries(geoRaw || {})) {
      if (k.startsWith('geometry.') && v && Array.isArray(v.bones)) {
        tw = v.texturewidth || v.texture_width || 64;
        th = v.textureheight || v.texture_height || 64;
        rawBones = v.bones;
        break;
      }
    }
  }
  if (!Array.isArray(rawBones) || !rawBones.length) return null;

  const bones = rawBones.map((b) => {
    const out = { name: b.name };
    if (b.parent) out.parent = b.parent;
    if (b.pivot) out.pivot = roundNumbersDeep(b.pivot);
    if (b.rotation) out.rotation = roundNumbersDeep(b.rotation);
    if (b.mirror) out.mirror = true;
    if (b.inflate) out.inflate = roundNumbersDeep(b.inflate);
    if (Array.isArray(b.cubes) && b.cubes.length) {
      out.cubes = b.cubes.map((c) => {
        const co = {
          origin: roundNumbersDeep(c.origin),
          size: roundNumbersDeep(c.size),
          uv: roundNumbersDeep(c.uv)
        };
        if (c.pivot) co.pivot = roundNumbersDeep(c.pivot);
        if (c.rotation) co.rotation = roundNumbersDeep(c.rotation);
        if (c.inflate) co.inflate = roundNumbersDeep(c.inflate);
        if (c.mirror !== undefined) co.mirror = !!c.mirror;
        return co;
      });
    }
    return out;
  });

  return {
    tw: Number(tw) || 64,
    th: Number(th) || 64,
    bones
  };
}

function hasVisiblePngPixels(buf) {
  try {
    const { data } = PNG.sync.read(buf);
    return data.some((v, i) => i % 4 === 3 && v > 25);
  } catch {
    return false;
  }
}

async function main() {
  const applyHeights = await loadDexHeights();
  const archives = [];
  for (const proj of MODRINTH_PROJECTS) {
    const jarPath = await ensureJar(proj);
    console.log(`Indexing ${proj.id}...`);
    const zip = new ZipArchive(readFileSync(jarPath));
    archives.push({ key: proj.key, zip });
  }

  const store = buildAssetStore(archives);
  console.log(
    `Indexed resolvers: cobblemon=${store.resolversBySource.cobblemon.size}, mega_showdown=${store.resolversBySource.mega_showdown.size}, allthemons=${store.resolversBySource.allthemons.size} | models=${store.models.size}, posers=${store.posers.size}, anims=${store.animations.size}, textures=${store.textures.size}`
  );

  // Collect all unique Pocket Lab slugs
  const cardsPayload = JSON.parse(readFileSync(CARDS_PATH, 'utf8'));
  const cards = Array.isArray(cardsPayload) ? cardsPayload : (cardsPayload.cards || []);
  const slugs = new Set();
  for (const card of cards) {
    if (!card || card.type !== 'pokemon') continue;
    const rawEn = card.limitName || card.nameEn || '';
    const slug = normalizeSpeciesSlug(rawEn);
    if (slug) slugs.add(slug);
  }
  try {
    const spritesPayload = JSON.parse(readFileSync(SPRITES_PATH, 'utf8'));
    for (const s of spritesPayload.slugs || []) if (s) slugs.add(String(s));
    for (const s of Object.values(spritesPayload.byNameEn || {})) if (s) slugs.add(String(s));
  } catch {}
  for (const s of EXTRA_KNOWN_SLUGS) slugs.add(s);

  mkdirSync(OUT_ASSETS_DIR, { recursive: true });
  for (const f of readdirSync(OUT_ASSETS_DIR)) {
    rmSync(join(OUT_ASSETS_DIR, f), { force: true });
  }

  const manifest = {};
  const sourceCounts = { cobblemon: 0, mega_showdown: 0, allthemons: 0 };
  const animCounts = { idle: 0, attack: 0, special: 0, recoil: 0, faint: 0, sleep: 0, blink: 0 };
  const unmapped = [];
  let totalBytes = 0;
  let emissiveCount = 0;

  for (const slug of [...slugs].sort()) {
    const st = resolveSlugState(slug, store);
    if (!st) {
      unmapped.push(slug);
      continue;
    }

    const modelRef = lookupAsset(store.models, st.model);
    const texId = resolveTextureId(st.texture);
    const texRef = lookupAsset(store.textures, texId);
    if (!modelRef || !texRef) {
      unmapped.push(slug);
      continue;
    }

    let geo;
    try {
      const geoRaw = parseJsonRelaxed(modelRef.zip.readBuffer(modelRef.entryName).toString('utf8'));
      geo = compactGeo(geoRaw);
    } catch {
      geo = null;
    }
    if (!geo) {
      unmapped.push(slug);
      continue;
    }

    const anims = extractPoserAnimations(store, st.poser, st.speciesKey, st.model);
    if (anims.idle?.length) animCounts.idle++;
    if (anims.attack) animCounts.attack++;
    if (anims.special) animCounts.special++;
    if (anims.recoil) animCounts.recoil++;
    if (anims.faint) animCounts.faint++;
    if (anims.sleep) animCounts.sleep++;
    if (anims.blink) animCounts.blink++;

    const payload = Object.keys(anims).length ? { geo, anims } : { geo };
    const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const texBuf = texRef.zip.readBuffer(texRef.entryName);
    if (!texBuf || !texBuf.length) {
      unmapped.push(slug);
      continue;
    }

    writeFileSync(join(OUT_ASSETS_DIR, `${slug}.json`), jsonBuf);
    writeFileSync(join(OUT_ASSETS_DIR, `${slug}.png`), texBuf);
    totalBytes += jsonBuf.length + texBuf.length;

    let hasEmissive = false;
    const emiId = extractEmissiveTextureId(st.layers, texId);
    if (emiId) {
      const emiRef = lookupAsset(store.textures, emiId);
      if (emiRef) {
        const emiBuf = emiRef.zip.readBuffer(emiRef.entryName);
        if (emiBuf && emiBuf.length && !emiBuf.equals(texBuf) && hasVisiblePngPixels(emiBuf)) {
          writeFileSync(join(OUT_ASSETS_DIR, `${slug}_emi.png`), emiBuf);
          totalBytes += emiBuf.length;
          hasEmissive = true;
          emissiveCount++;
        }
      }
    }

    manifest[slug] = [hasEmissive ? 2 : 1];
    const src = modelRef.source || st.source || 'cobblemon';
    sourceCounts[src] = (sourceCounts[src] || 0) + 1;
  }

  const measured = applyHeights(manifest);
  writeFileSync(OUT_MANIFEST_PATH, JSON.stringify(measured), 'utf8');

  const hitCount = Object.keys(manifest).length;
  const pct = ((hitCount / Math.max(1, slugs.size)) * 100).toFixed(1);
  console.log(`\nMatched ${hitCount} / ${slugs.size} (${pct}%) Pocket Lab slugs`);
  console.log(`By source: cobblemon=${sourceCounts.cobblemon}, mega_showdown=${sourceCounts.mega_showdown}, allthemons=${sourceCounts.allthemons}`);
  console.log(`Emissive overlays: ${emissiveCount}`);
  console.log(`Animations: idle=${animCounts.idle}, attack=${animCounts.attack}, special=${animCounts.special}, recoil=${animCounts.recoil}, faint=${animCounts.faint}, sleep=${animCounts.sleep}, blink=${animCounts.blink}`);
  console.log(`Total disk size (public/assets/cobblemon/): ${(totalBytes / 1048576).toFixed(2)} MB`);

  const keyMeta = [
    'pikachu', 'charmander', 'charizard', 'charizard-mega-x', 'charizard-mega-y',
    'gyarados-mega', 'suicune', 'entei', 'giratina', 'giratina-origin',
    'mewtwo', 'dialga', 'palkia', 'wailord'
  ];
  console.log('\nKey meta & height verification:');
  for (const k of keyMeta) {
    const entry = measured[k];
    if (!entry?.[0]) {
      console.log(`  MISSING: ${k}`);
    } else {
      const [flag, heightM] = entry;
      const d = JSON.parse(readFileSync(join(OUT_ASSETS_DIR, `${k}.json`), 'utf8'));
      const animKeys = Object.keys(d.anims || {});
      const idleN = d.anims?.idle?.length || 0;
      console.log(`  OK ${k}: flag=${flag}, heightM=${heightM}m, bones=${d.geo.bones.length}, idleClips=${idleN}, anims=[${animKeys.join(',')}]`);
    }
  }
  if (unmapped.length) {
    console.log(`\nUnmapped (${unmapped.length}): ${unmapped.slice(0, 40).join(', ')}${unmapped.length > 40 ? ' ...' : ''}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
