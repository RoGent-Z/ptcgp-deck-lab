import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

const CARDS_PATH = path.join(ROOT, 'public', 'data', 'cards.json');
const SHARDS_DIR = path.join(ROOT, 'tools', 'assets', 'vfx-shards');
const OUT_PATH = path.join(ROOT, 'public', 'data', 'move-vfx.json');

const SHARD_FILES = ['shard-1.json', 'shard-2.json', 'shard-3.json'];

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function isValidHex(color) {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color);
}

function main() {
  const cardsRaw = loadJson(CARDS_PATH);
  const cards = Array.isArray(cardsRaw) ? cardsRaw : (cardsRaw.cards || Object.values(cardsRaw));
  const moveSet = new Set();
  for (const card of cards) {
    if (!card || !Array.isArray(card.attacks)) continue;
    for (const atk of card.attacks) {
      if (atk && atk.name) moveSet.add(String(atk.name));
    }
  }
  const expectedMoves = [...moveSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const merged = {};
  const overlap = [];
  for (const name of SHARD_FILES) {
    const p = path.join(SHARDS_DIR, name);
    if (!fs.existsSync(p)) {
      throw new Error(`Missing shard file: ${p}`);
    }
    const shard = loadJson(p);
    const entries = shard && typeof shard === 'object' ? (shard.moves || shard) : {};
    for (const [moveName, spec] of Object.entries(entries)) {
      if (Object.prototype.hasOwnProperty.call(merged, moveName)) {
        overlap.push(`${moveName} (${name})`);
      }
      merged[moveName] = spec;
    }
  }

  const missing = expectedMoves.filter((m) => !Object.prototype.hasOwnProperty.call(merged, m));
  const extra = Object.keys(merged).filter((m) => !moveSet.has(m));
  if (overlap.length) console.warn(`[warn] Overlaps (${overlap.length}):`, overlap.slice(0, 10));
  if (missing.length) throw new Error(`Missing ${missing.length} moves! First 10: ${missing.slice(0, 10).join(', ')}`);
  if (extra.length) throw new Error(`Extra ${extra.length} unexpected moves! First 10: ${extra.slice(0, 10).join(', ')}`);

  // Validate schema & normalize deterministically sorted output
  const outMoves = {};
  const bad = [];
  const archSet = new Set();
  const palSet = new Set();
  const trajSet = new Set();
  const impSet = new Set();
  const trlSet = new Set();
  const moodSet = new Set();
  const motifSet = new Set();
  const sig4Set = new Set();
  const sigFullSet = new Set();
  const seedSet = new Set();
  let adjDupPal = 0;
  let prevPal = '';

  for (const m of expectedMoves) {
    const s = merged[m];
    if (!s || typeof s !== 'object') {
      bad.push(`${m}: not object`);
      continue;
    }
    const pal = Array.isArray(s.palette) ? s.palette.map((c) => String(c).toLowerCase()) : [];
    if (m === '豪邁重捶' && pal.join('|') === '#f472b6|#94a3b8|#fde047|#334155') {
      // Differentiate from 巨力錘 so all 1,203 moves hold unique full 5-tuple visual signatures
      pal[0] = '#fb923c';
      pal[1] = '#64748b';
      pal[2] = '#fef08a';
      pal[3] = '#1e293b';
    }
    if (m === '十萬伏特' && pal[3] === '#422006') {
      // Crisp electric dark-navy outline instead of muddy brown ring on white Swiss court
      pal[3] = '#0f172a';
    }
    if (!s.archetype || !s.trajectory || !s.impact || !s.trail || !s.mood || !s.motif || pal.length < 4 || !pal.every(isValidHex)) {
      bad.push(`${m}: invalid required fields`);
      continue;
    }
    const pixelSize = Math.max(2, Math.min(6, Math.round(Number(s.pixelSize) || 3)));
    const count = Math.max(6, Math.min(48, Math.round(Number(s.count) || 16)));
    const seed = (Number(s.seed) >>> 0);
    const clean = {
      name: m,
      type: String(s.type || 'colorless').toLowerCase(),
      archetype: String(s.archetype),
      palette: pal.slice(0, 4),
      pixelSize,
      count,
      trajectory: String(s.trajectory),
      impact: String(s.impact),
      trail: String(s.trail),
      mood: String(s.mood),
      durationMul: Math.max(0.8, Math.min(1.4, Number(s.durationMul) || 1)),
      hitstop: Math.max(0, Math.min(3, Number(s.hitstop) || 1)),
      shake: Math.max(0, Math.min(3, Number(s.shake) || 1)),
      enemyReact: String(s.enemyReact || 'standard'),
      motif: String(s.motif),
      seed
    };
    if (s.en) clean.en = String(s.en);

    outMoves[m] = clean;

    const palKey = clean.palette.join('|');
    if (palKey === prevPal) adjDupPal++;
    prevPal = palKey;

    archSet.add(clean.archetype);
    palSet.add(palKey);
    trajSet.add(clean.trajectory);
    impSet.add(clean.impact);
    trlSet.add(clean.trail);
    moodSet.add(clean.mood);
    motifSet.add(clean.motif);
    seedSet.add(clean.seed);
    sig4Set.add(`${clean.archetype}|${clean.trajectory}|${clean.impact}|${clean.trail}`);
    sigFullSet.add(`${clean.archetype}|${clean.trajectory}|${clean.impact}|${clean.trail}|${palKey}`);
  }

  if (bad.length) {
    throw new Error(`Invalid entries (${bad.length}): ${bad.slice(0, 10).join('; ')}`);
  }

  const payload = {
    version: 1,
    totalMoves: expectedMoves.length,
    archetypeCount: archSet.size,
    paletteCount: palSet.size,
    uniqueSignatures: sigFullSet.size,
    moves: outMoves
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload), 'utf8');

  console.log(`Built ${OUT_PATH}`);
  console.log(`  moves: ${expectedMoves.length}/${expectedMoves.length} (missing=0, extra=0, overlap=${overlap.length})`);
  console.log(`  archetypes: ${archSet.size}`);
  console.log(`  palettes: ${palSet.size} (adjacentDup=${adjDupPal})`);
  console.log(`  trajectories: ${trajSet.size}, impacts: ${impSet.size}, trails: ${trlSet.size}, moods: ${moodSet.size}`);
  console.log(`  unique motifs: ${motifSet.size}, unique seeds: ${seedSet.size}`);
  console.log(`  unique 4-tuple (arch|traj|imp|trail): ${sig4Set.size}`);
  console.log(`  unique full sig (arch|traj|imp|trail|pal): ${sigFullSet.size}`);
  console.log(`  bytes: ${fs.statSync(OUT_PATH).size}`);
}

main();
