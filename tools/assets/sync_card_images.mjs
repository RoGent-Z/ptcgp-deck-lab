#!/usr/bin/env node
// Sync all PTCGP card images locally into public/assets/cards/{set}/{num}.webp
// Priority: CHT official low.webp (245x342, ~15KB) -> CHT high.webp -> 52Poké PNG -> Limitless EN.webp
// Safe to re-run incrementally: skips already-present valid image files.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CARDS_JSON = path.join(ROOT, 'public/data/cards.json');
const OUT_DIR = path.join(ROOT, 'public/assets/cards');
const REPORT_PATH = path.join(ROOT, 'public/data/card-images.json');

const args = process.argv.slice(2);
const force = args.includes('--force');
const concArg = args.find((a) => a.startsWith('--concurrency='));
const CONCURRENCY = Math.max(1, Math.min(32, Number(concArg?.split('=')[1]) || 16));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isValidWebp(buf) {
  return buf && buf.length > 32
    && buf.subarray(0, 4).toString('ascii') === 'RIFF'
    && buf.subarray(8, 12).toString('ascii') === 'WEBP';
}

function isValidPng(buf) {
  return buf && buf.length > 64
    && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

function build52PokeMediaUrl(filename) {
  const h = crypto.createHash('md5').update(filename, 'utf8').digest('hex');
  return `https://media.52poke.com/wiki/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(filename)}`;
}

function candidateUrls(setCode, numStr) {
  const encSet = encodeURIComponent(setCode);
  const encNum = encodeURIComponent(numStr);
  const hyphenPreferred = !setCode.includes('-') && setCode.length > 0 && !/[a-z]/.test(setCode[setCode.length - 1]);
  const pokeNames = hyphenPreferred
    ? [`${setCode}-${numStr}.png`, `${setCode}${numStr}.png`]
    : [`${setCode}${numStr}.png`, `${setCode}-${numStr}.png`];
  return [
    { source: 'zh-low', ext: 'webp', url: `https://game.pokemontcgpocket.app/zh-tw/tcgp/${encSet}/${encNum}/low.webp`, referer: null },
    { source: 'zh-high', ext: 'webp', url: `https://game.pokemontcgpocket.app/zh-tw/tcgp/${encSet}/${encNum}/high.webp`, referer: null },
    ...pokeNames.map((f) => ({ source: '52poke', ext: 'png', url: build52PokeMediaUrl(f), referer: 'https://wiki.52poke.com/' })),
    { source: 'en-limitless', ext: 'webp', url: `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/${encSet}/${encSet}_${encNum}_EN.webp`, referer: null }
  ];
}

async function fetchWithRetry(url, referer, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const headers = { 'User-Agent': UA, Accept: 'image/webp,image/png,image/*,*/*;q=0.8' };
      if (referer) headers.Referer = referer;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
      if (res.status === 404 || res.status === 403 || res.status === 410) return { ok: false, status: res.status };
      if (!res.ok) {
        if (i + 1 < tries) await new Promise((r) => setTimeout(r, 350 * (i + 1)));
        continue;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      return { ok: true, status: res.status, buf };
    } catch {
      if (i + 1 < tries) await new Promise((r) => setTimeout(r, 450 * (i + 1)));
    }
  }
  return { ok: false, status: 0 };
}

async function existsValid(filePath, ext) {
  try {
    const buf = await fs.readFile(filePath);
    return ext === 'png' ? isValidPng(buf) : isValidWebp(buf);
  } catch {
    return false;
  }
}

async function writeAtomic(filePath, buf) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  await fs.writeFile(tmp, buf);
  await fs.rename(tmp, filePath);
}

async function main() {
  const cards = JSON.parse(await fs.readFile(CARDS_JSON, 'utf8'));
  const t0 = Date.now();
  const stats = {
    total: cards.length,
    skipped: 0,
    downloaded: 0,
    bySource: { 'zh-low': 0, 'zh-high': 0, '52poke': 0, 'en-limitless': 0 },
    bytes: 0,
    pngExtras: [],
    missing: []
  };

  let cursor = 0;
  let done = 0;
  const seenDirs = new Set();

  async function worker() {
    while (true) {
      const idx = cursor++;
      if (idx >= cards.length) return;
      const card = cards[idx];
      const idStr = String(card.id || '');
      const sep = idStr.lastIndexOf('-');
      if (sep <= 0) {
        stats.missing.push(idStr);
        continue;
      }
      const setCode = card.set || idStr.slice(0, sep);
      const numStr = idStr.slice(sep + 1).padStart(3, '0');
      const setDir = path.join(OUT_DIR, setCode);
      if (!seenDirs.has(setDir)) {
        seenDirs.add(setDir);
        await fs.mkdir(setDir, { recursive: true });
      }
      const webpPath = path.join(setDir, `${numStr}.webp`);
      const pngPath = path.join(setDir, `${numStr}.png`);

      if (!force) {
        if (await existsValid(webpPath, 'webp')) {
          const st = await fs.stat(webpPath);
          stats.skipped++;
          stats.bytes += st.size;
          done++;
          if (done % 500 === 0 || done === cards.length) console.log(`[${done}/${cards.length}] skipped=${stats.skipped} dl=${stats.downloaded} miss=${stats.missing.length}`);
          continue;
        }
        if (await existsValid(pngPath, 'png')) {
          const st = await fs.stat(pngPath);
          stats.skipped++;
          stats.bytes += st.size;
          stats.pngExtras.push(`${setCode}/${numStr}`);
          done++;
          if (done % 500 === 0 || done === cards.length) console.log(`[${done}/${cards.length}] skipped=${stats.skipped} dl=${stats.downloaded} miss=${stats.missing.length}`);
          continue;
        }
      }

      let saved = false;
      for (const cand of candidateUrls(setCode, numStr)) {
        const res = await fetchWithRetry(cand.url, cand.referer);
        if (!res.ok) continue;
        const valid = cand.ext === 'png' ? isValidPng(res.buf) : isValidWebp(res.buf);
        if (!valid) continue;
        const dest = cand.ext === 'png' ? pngPath : webpPath;
        await writeAtomic(dest, res.buf);
        stats.downloaded++;
        stats.bySource[cand.source] = (stats.bySource[cand.source] || 0) + 1;
        stats.bytes += res.buf.length;
        if (cand.ext === 'png') stats.pngExtras.push(`${setCode}/${numStr}`);
        saved = true;
        break;
      }
      if (!saved) {
        stats.missing.push(idStr);
      }
      done++;
      if (done % 250 === 0 || done === cards.length) {
        const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
        const mb = (stats.bytes / 1048576).toFixed(1);
        console.log(`[${done}/${cards.length}] ${elapsed}s | dl=${stats.downloaded} skip=${stats.skipped} miss=${stats.missing.length} | ${mb} MB`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  stats.pngExtras.sort();
  stats.missing.sort();
  const manifest = {
    total: cards.length,
    bundled: cards.length - stats.missing.length,
    bytes: stats.bytes,
    pngExtras: stats.pngExtras,
    missing: stats.missing
  };
  await fs.writeFile(REPORT_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('DONE:', JSON.stringify({
    total: stats.total,
    bundled: manifest.bundled,
    downloaded: stats.downloaded,
    skipped: stats.skipped,
    bySource: stats.bySource,
    pngExtras: stats.pngExtras.length,
    missing: stats.missing.length,
    sampleMissing: stats.missing.slice(0, 20),
    totalMB: (stats.bytes / 1048576).toFixed(2),
    elapsedSec: ((Date.now() - t0) / 1000).toFixed(1)
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
