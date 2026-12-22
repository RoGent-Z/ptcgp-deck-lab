#!/usr/bin/env node
/**
 * Bundle community Pokémon cries (PokeAPI/cries, `cries/pokemon/latest/<dex>.ogg`)
 * for exactly the species present in public/assets/pokemon/*.png|webp.
 *
 * Usage: node tools/assets/sync_cries.mjs
 *
 * - Tarball is downloaded to an OS temp dir and removed afterwards (never committed).
 * - Only numeric `<dex>.ogg` for species in the sprite set are copied to
 *   public/assets/cries/<dex>.ogg; plus index.json (slug -> dex) for callers.
 * - No ROM data involved; strictly the PokeAPI/cries community recordings.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SPRITES = path.join(ROOT, 'public', 'assets', 'pokemon');
const OUT = path.join(ROOT, 'public', 'assets', 'cries');
const TARBALL = 'https://github.com/PokeAPI/cries/archive/refs/heads/main.tar.gz';
const SPECIES_API = 'https://pokeapi.co/api/v2/pokemon-species?limit=3000';
const UA = 'PocketLabAssetSync/1.0 (+https://github.com/RoGent-Z/ptcgp-deck-lab)';

async function download(url, file) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, redirect: 'follow' });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/** slug (incl. form suffixes like `-mega`, `-galar`) -> species dex via progressive suffix stripping */
export function resolveDex(slug, speciesByName) {
  const parts = slug.split('-');
  for (let n = parts.length; n >= 1; n--) {
    const id = speciesByName.get(parts.slice(0, n).join('-'));
    if (id) return id;
  }
  return 0;
}

async function main() {
  const slugs = fs.readdirSync(SPRITES)
    .filter((f) => /\.(png|webp)$/i.test(f))
    .map((f) => f.replace(/\.(png|webp)$/i, ''));
  if (!slugs.length) throw new Error(`no sprites in ${SPRITES}`);

  const speciesRes = await fetch(SPECIES_API, { headers: { 'user-agent': UA } });
  if (!speciesRes.ok) throw new Error(`species list -> ${speciesRes.status}`);
  const speciesByName = new Map();
  for (const r of (await speciesRes.json()).results) {
    const m = /\/pokemon-species\/(\d+)\/?$/.exec(r.url);
    if (m) speciesByName.set(r.name, Number(m[1]));
  }

  const index = {};
  const missingSlugs = [];
  for (const slug of slugs) {
    const dex = resolveDex(slug, speciesByName);
    if (dex) index[slug] = dex; else missingSlugs.push(slug);
  }
  const dexSet = new Set(Object.values(index));

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pocketlab-cries-'));
  let copied = 0;
  const missingCries = [];
  try {
    const tgz = path.join(tmp, 'cries.tar.gz');
    console.log('downloading', TARBALL);
    await download(TARBALL, tgz);
    const ex = spawnSync('tar', ['-xzf', tgz, '-C', tmp], { stdio: 'inherit' });
    if (ex.status !== 0) throw new Error('tar extraction failed');
    const topDir = fs.readdirSync(tmp).find((d) => d.startsWith('cries-') && fs.statSync(path.join(tmp, d)).isDirectory());
    const latest = path.join(tmp, topDir || '', 'cries', 'pokemon', 'latest');
    if (!fs.existsSync(latest)) throw new Error(`latest/ not found in tarball (${latest})`);

    fs.mkdirSync(OUT, { recursive: true });
    for (const dex of [...dexSet].sort((a, b) => a - b)) {
      const src = path.join(latest, `${dex}.ogg`);
      if (!fs.existsSync(src)) { missingCries.push(dex); continue; }
      fs.copyFileSync(src, path.join(OUT, `${dex}.ogg`));
      copied++;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const have = new Set(fs.readdirSync(OUT).filter((f) => /^\d+\.ogg$/.test(f)).map((f) => Number(f.slice(0, -4))));
  const manifest = {};
  for (const [slug, dex] of Object.entries(index)) if (have.has(dex)) manifest[slug] = dex;
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(manifest) + '\n');

  let bytes = 0;
  let oggCount = 0;
  let mpegCount = 0;
  const invalid = [];
  const magic = Buffer.alloc(4);
  for (const d of have) {
    const p = path.join(OUT, `${d}.ogg`);
    const sz = fs.statSync(p).size;
    bytes += sz;
    const fd = fs.openSync(p, 'r');
    const n = fs.readSync(fd, magic, 0, 4, 0);
    fs.closeSync(fd);
    const isOgg = n >= 4 && magic.toString('ascii') === 'OggS';
    // Upstream PokeAPI/cries ships 3 legacy MP3-encoded files (25/808/809) with .ogg extension;
    // Web Audio decodeAudioData sniffs magic bytes natively.
    const isMpeg = n >= 2 && ((magic[0] === 0xff && (magic[1] & 0xe0) === 0xe0) || magic.subarray(0, 3).toString('ascii') === 'ID3');
    if (sz < 64 || (!isOgg && !isMpeg)) invalid.push(`${d}.ogg`);
    else if (isOgg) oggCount++;
    else mpegCount++;
  }
  if (invalid.length) throw new Error(`invalid/corrupt cry files (${invalid.length}): ${invalid.slice(0, 10).join(', ')}`);
  console.log(`sprites=${slugs.length} species=${dexSet.size} copied=${copied} files=${have.size} (OggS=${oggCount}, upstream-MP3=${mpegCount}) total=${(bytes / 1048576).toFixed(2)} MiB`);
  if (missingSlugs.length) console.log('unmapped slugs:', missingSlugs.join(', '));
  if (missingCries.length) console.log('species without cry:', missingCries.join(', '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
