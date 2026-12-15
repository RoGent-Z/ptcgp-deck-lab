#!/usr/bin/env node
/**
 * Syncs verified Pokemon-3D-api/assets `models/opt/` `.glb` paths for all Pocket Lab Pokémon slugs.
 * Outputs compact sorted `{ [slug]: "folder/file.glb" }` to `public/data/pokemon-3d-models.json`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSpeciesSlug } from '../../public/app/cardface.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const CARDS_PATH = resolve(ROOT, 'public', 'data', 'cards.json');
const SPRITES_PATH = resolve(ROOT, 'public', 'data', 'sprites.json');
const OUT_PATH = resolve(ROOT, 'public', 'data', 'pokemon-3d-models.json');

const TREE_URL = 'https://api.github.com/repos/Pokemon-3D-api/assets/git/trees/main?recursive=1';
const POKEAPI_SPECIES_URL = 'https://pokeapi.co/api/v2/pokemon-species?limit=2000';

const EXPLICIT_OPT_CANDIDATES = {
  'necrozma-dawn-wings': ['fusion/Dawn_Wings.glb', 'fusion/800-dawn-wings.glb'],
  'necrozma-dusk-mane': ['fusion/Dusk_Mane.glb', 'fusion/800-dusk-mane.glb'],
  'necrozma-ultra': ['unique/800.glb', 'multiform/UltraNecrozma.glb'],
  'rotom-fan': ['multiform/RotomFan.glb', 'multiform/479-fan.glb'],
  'rotom-frost': ['multiform/RotomFrost.glb', 'multiform/479-frost.glb'],
  'rotom-heat': ['multiform/RotomHeat.glb', 'multiform/479-heat.glb'],
  'rotom-mow': ['multiform/RotomMow.glb', 'multiform/479-mow.glb'],
  'rotom-wash': ['multiform/RotomWash.glb', 'multiform/479-wash.glb'],
  'shaymin-sky': ['multiform/ShayminSky.glb', 'multiform/492-sky.glb'],
  'lycanroc-midnight': ['multiform/LycanrocMidnightForm.glb'],
  'lycanroc-dusk': ['multiform/LycanrocDuskForm.glb'],
  'wishiwashi-school': ['multiform/WishiwashiSchool.glb'],
  'enamorus-therian': ['multiform/EnamorusTherian.glb'],
  'tauros-paldea-combat': ['multiform/128-1.glb', 'paldean/128.glb'],
  'tauros-paldea-blaze': ['multiform/128-2.glb'],
  'tauros-paldea-aqua': ['multiform/128-3.glb'],
  'eternatus-eternamax': ['unique/890.glb', 'gmax/890.glb'],
  'greninja-ash': ['unique/658.glb'],
  'mewtwo-armored': ['unique/150.glb'],
  'castform-sunny': ['multiform/CastformSunny.glb', 'multiform/351-sunny.glb'],
  'castform-rainy': ['multiform/CastformRainy.glb', 'multiform/351-rainy.glb'],
  'castform-snowy': ['multiform/CastformSnowy.glb', 'multiform/351-snowy.glb'],
  'urshifu-rapid-strike': ['multiform/UrshifuRapidStrike.glb', 'multiform/892-rapid-strike.glb'],
  'ogerpon-cornerstone': ['multiform/OgerponCornerstone.glb', 'multiform/1017-cornerstone.glb'],
  'ogerpon-hearthflame': ['multiform/OgerponHearthflame.glb', 'multiform/1017-hearthflame.glb'],
  'ogerpon-wellspring': ['multiform/OgerponWellspring.glb', 'multiform/1017-wellspring.glb'],
  'basculin-white-striped': ['hisuian/550.glb', 'multiform/BasculinWhiteStriped.glb'],
  'wooper-paldea': ['paldean/194.glb', 'paldea/194.glb'],
  'giratina-origin': ['origin/487.glb'],
  'dialga-origin': ['origin/483.glb'],
  'palkia-origin': ['origin/484.glb'],
  'kyogre-primal': ['primal/382.glb'],
  'groudon-primal': ['primal/383.glb'],
  'ursaluna-bloodmoon': ['unique/901.glb', 'multiform/UrsalunaBloodmoon.glb']
};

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

const SPECIES_SLUG_FIXUPS = {
  'farfetchd': 'farfetchd',
  'sirfetchd': 'sirfetchd',
  'mr-mime': 'mr-mime',
  'mr-rime': 'mr-rime',
  'mime-jr': 'mime-jr',
  'nidoran-f': 'nidoran-f',
  'nidoran-m': 'nidoran-m',
  'type-null': 'type-null',
  'flabebe': 'flabebe',
  'ho-oh': 'ho-oh',
  'porygon-z': 'porygon-z',
  'jangmo-o': 'jangmo-o',
  'hakamo-o': 'hakamo-o',
  'kommo-o': 'kommo-o',
  'tapu-koko': 'tapu-koko',
  'tapu-lele': 'tapu-lele',
  'tapu-bulu': 'tapu-bulu',
  'tapu-fini': 'tapu-fini'
};

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'PocketLab-3D-Sync/1.0',
      'Accept': 'application/json',
      ...headers
    }
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function pickFirst(optSet, candidates) {
  for (const c of candidates) {
    if (c && optSet.has(c)) return c;
  }
  return null;
}

function parseSlugForm(slug) {
  const suffixes = [
    ['-mega-x', 'mega-x'],
    ['-mega-y', 'mega-y'],
    ['-mega', 'mega'],
    ['-alola', 'alola'],
    ['-galar', 'galar'],
    ['-hisui', 'hisui'],
    ['-paldea', 'paldea'],
    ['-origin', 'origin'],
    ['-primal', 'primal'],
    ['-dawn-wings', 'dawn-wings'],
    ['-dusk-mane', 'dusk-mane'],
    ['-ultra', 'ultra'],
    ['-white-striped', 'white-striped'],
    ['-rapid-strike', 'rapid-strike'],
    ['-paldea-combat', 'paldea-combat'],
    ['-paldea-blaze', 'paldea-blaze'],
    ['-paldea-aqua', 'paldea-aqua'],
    ['-cornerstone', 'cornerstone'],
    ['-hearthflame', 'hearthflame'],
    ['-wellspring', 'wellspring'],
    ['-sunny', 'sunny'],
    ['-rainy', 'rainy'],
    ['-snowy', 'snowy'],
    ['-fan', 'fan'],
    ['-frost', 'frost'],
    ['-heat', 'heat'],
    ['-mow', 'mow'],
    ['-wash', 'wash'],
    ['-sky', 'sky'],
    ['-midnight', 'midnight'],
    ['-dusk', 'dusk'],
    ['-school', 'school'],
    ['-therian', 'therian'],
    ['-eternamax', 'eternamax'],
    ['-ash', 'ash'],
    ['-armored', 'armored'],
    ['-bloodmoon', 'bloodmoon']
  ];
  for (const [sfx, form] of suffixes) {
    if (slug.endsWith(sfx) && slug.length > sfx.length) {
      return { base: slug.slice(0, -sfx.length), form };
    }
  }
  return { base: slug, form: 'regular' };
}

function resolveModelPath(slug, dexBySlug, optSet) {
  // 1. Explicit fusion / multiform / unique overrides (strictly verified in optSet)
  if (EXPLICIT_OPT_CANDIDATES[slug]) {
    const hit = pickFirst(optSet, EXPLICIT_OPT_CANDIDATES[slug]);
    if (hit) return hit;
  }

  const { base, form } = parseSlugForm(slug);
  const baseKey = SPECIES_SLUG_FIXUPS[base] || base;
  const dex = dexBySlug.get(slug) || dexBySlug.get(baseKey) || dexBySlug.get(base.replace(/-/g, ''));
  if (!dex) return null;

  if (form === 'mega-x') {
    return pickFirst(optSet, [`x/${dex}.glb`, `mega/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'mega-y') {
    return pickFirst(optSet, [`y/${dex}.glb`, `mega/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'mega') {
    return pickFirst(optSet, [`mega/${dex}.glb`, `za/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'alola') {
    return pickFirst(optSet, [`alolan/${dex}.glb`, `alola/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'galar') {
    return pickFirst(optSet, [`galar/${dex}.glb`, `galarian/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'hisui') {
    return pickFirst(optSet, [`hisuian/${dex}.glb`, `hisui/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'paldea') {
    return pickFirst(optSet, [`paldean/${dex}.glb`, `paldea/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'origin') {
    return pickFirst(optSet, [`origin/${dex}.glb`, `regular/${dex}.glb`]);
  }
  if (form === 'primal') {
    return pickFirst(optSet, [`primal/${dex}.glb`, `regular/${dex}.glb`]);
  }
  return pickFirst(optSet, [`regular/${dex}.glb`]);
}

async function main() {
  console.log('Fetching Pokemon-3D-api git tree and PokeAPI species list...');
  const [treeData, speciesData] = await Promise.all([
    fetchJson(TREE_URL),
    fetchJson(POKEAPI_SPECIES_URL)
  ]);

  const optSet = new Set();
  for (const item of treeData.tree || []) {
    if (item.type === 'blob' && typeof item.path === 'string' && item.path.startsWith('models/opt/') && item.path.endsWith('.glb')) {
      optSet.add(item.path.slice('models/opt/'.length));
    }
  }
  console.log(`Found ${optSet.size} optimized .glb blobs under models/opt/`);

  const dexBySlug = new Map();
  for (const entry of speciesData.results || []) {
    const m = String(entry.url || '').match(/\/pokemon-species\/(\d+)\/?$/);
    if (!m) continue;
    const dex = Number(m[1]);
    const name = String(entry.name || '').toLowerCase();
    dexBySlug.set(name, dex);
    dexBySlug.set(name.replace(/-/g, ''), dex);
  }
  console.log(`Loaded ${speciesData.results?.length || 0} species dex mappings from PokeAPI`);

  // Collect all unique Pocket Lab Pokemon slugs from cards.json + sprites.json + extra known forms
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
    for (const s of spritesPayload.slugs || []) {
      if (s) slugs.add(String(s));
    }
    for (const s of Object.values(spritesPayload.byNameEn || {})) {
      if (s) slugs.add(String(s));
    }
  } catch (err) {
    console.warn('Could not read sprites.json (continuing with cards.json only):', err.message);
  }

  for (const s of EXTRA_KNOWN_SLUGS) slugs.add(s);

  const mapped = {};
  const unmapped = [];
  const folderCounts = new Map();

  for (const slug of [...slugs].sort()) {
    const rel = resolveModelPath(slug, dexBySlug, optSet);
    if (rel) {
      mapped[slug] = rel;
      const folder = rel.split('/')[0];
      folderCounts.set(folder, (folderCounts.get(folder) || 0) + 1);
    } else {
      unmapped.push(slug);
    }
  }

  writeFileSync(OUT_PATH, JSON.stringify(mapped), 'utf8');

  const total = slugs.size;
  const hitCount = Object.keys(mapped).length;
  const pct = ((hitCount / Math.max(1, total)) * 100).toFixed(1);
  console.log(`\nWrote ${hitCount}/${total} (${pct}%) mapped slugs to ${OUT_PATH}`);
  console.log('Folder breakdown:');
  for (const [folder, count] of [...folderCounts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${folder}: ${count}`);
  }
  if (unmapped.length) {
    console.log(`Unmapped (${unmapped.length}): ${unmapped.slice(0, 30).join(', ')}${unmapped.length > 30 ? ' ...' : ''}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
