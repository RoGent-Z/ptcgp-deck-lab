// Builds crisp per-set WebP contact-sheet atlases for instant catalog/deck-strip rendering
// and safely optimizes oversized (>245x342 or >35KB) card WebPs in public/assets/cards/.
// Usage: node tools/assets/build_card_atlases.mjs [--skip-optimize] [--quality=76] [--cell-w=120] [--cell-h=168]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..', '..');
const PUBLIC_DIR = resolve(REPO_ROOT, 'public');
const CARDS_JSON = resolve(PUBLIC_DIR, 'data', 'cards.json');
const CARD_IMAGES_JSON = resolve(PUBLIC_DIR, 'data', 'card-images.json');
const CARDS_DIR = resolve(PUBLIC_DIR, 'assets', 'cards');
const ATLAS_DIR = resolve(PUBLIC_DIR, 'assets', 'cards-atlas');
const ATLAS_MANIFEST = resolve(PUBLIC_DIR, 'data', 'card-atlas.json');

const args = process.argv.slice(2);
const skipOptimize = args.includes('--skip-optimize');
const getNumArg = (prefix, fallback) => {
  const hit = args.find(a => a.startsWith(prefix + '='));
  return hit ? Number(hit.slice(prefix.length + 1)) : fallback;
};

const CELL_W = getNumArg('--cell-w', 120);
const CELL_H = getNumArg('--cell-h', 168);
const ATLAS_Q = getNumArg('--quality', 76);
const DEFAULT_COLS = getNumArg('--cols', 16);
const MAX_DIM = 4096; // GPU-safe ceiling for mobile WebViews

function pickPython() {
  const candidates = [
    process.env.PYTHON,
    'C:\\Users\\lenovo\\AppData\\Local\\Python\\bin\\python.exe',
    'python3',
    'python',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin.includes('\\') && !existsSync(bin)) continue;
    const probe = spawnSync(bin, ['-c', 'from PIL import features; assert features.check("webp")'], {
      stdio: 'ignore',
    });
    if (probe.status === 0) return bin;
  }
  throw new Error('Could not locate a Python binary with Pillow WebP support.');
}

const PY_SCRIPT = `
import io
import json
import math
import os
import sys
from PIL import Image

cfg = json.loads(sys.stdin.read())
cards = cfg['cards']
cards_dir = cfg['cardsDir']
atlas_dir = cfg['atlasDir']
cell_w = cfg['cellW']
cell_h = cfg['cellH']
default_cols = cfg['defaultCols']
atlas_q = cfg['atlasQ']
max_dim = cfg['maxDim']
skip_opt = cfg['skipOptimize']

os.makedirs(atlas_dir, exist_ok=True)

# 1. Measure baseline and optionally optimize bloated card WebP outliers
before_bytes = 0
after_bytes = 0
optimized_count = 0
resized_count = 0
saved_outlier_bytes = 0
verified_cards = 0

by_set = {}
for c in cards:
    s = c['set']
    num3 = str(c['number']).zfill(3)
    by_set.setdefault(s, []).append((int(c['number']), num3))

for s in by_set:
    by_set[s].sort(key=lambda x: x[0])

# Clean stale atlas files not in current sets
valid_atlas_files = {f"{s}.webp" for s in by_set}
for name in os.listdir(atlas_dir):
    if name.endswith('.webp') and name not in valid_atlas_files:
        os.remove(os.path.join(atlas_dir, name))

for s, entries in sorted(by_set.items()):
    for _, num3 in entries:
        p = os.path.join(cards_dir, s, f"{num3}.webp")
        if not os.path.isfile(p):
            raise RuntimeError(f"Missing card image: {p}")
        sz = os.path.getsize(p)
        before_bytes += sz
        if not skip_opt:
            with Image.open(p) as im:
                orig_size = im.size
                needs_resize = orig_size != (245, 342) and (orig_size[0] > 245 or orig_size[1] > 342)
                needs_recompress = sz > 35840
                if needs_resize or needs_recompress:
                    has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
                    work = im.convert('RGBA' if has_alpha else 'RGB')
                    if needs_resize:
                        work = work.resize((245, 342), Image.Resampling.LANCZOS)
                    buf = io.BytesIO()
                    work.save(buf, format='WEBP', quality=82, method=4)
                    data = buf.getvalue()
                    if len(data) < sz:
                        # Double-check encoded bytes decode cleanly before replacing
                        with Image.open(io.BytesIO(data)) as chk:
                            chk.load()
                            if needs_resize and chk.size != (245, 342):
                                raise RuntimeError(f"Bad resize result for {p}: {chk.size}")
                        tmp = p + '.tmp'
                        with open(tmp, 'wb') as out:
                            out.write(data)
                        os.replace(tmp, p)
                        optimized_count += 1
                        if needs_resize:
                            resized_count += 1
                        saved_outlier_bytes += (sz - len(data))
                        sz = len(data)
        after_bytes += sz
        verified_cards += 1

# 2. Build crisp per-set contact-sheet atlases
sets_manifest = {}
atlas_total_bytes = 0
total_cells = 0
max_atlas_w = 0
max_atlas_h = 0

for s, entries in sorted(by_set.items()):
    n = len(entries)
    cols = default_cols
    while math.ceil(n / cols) * cell_h > max_dim and (cols + 1) * cell_w <= max_dim:
        cols += 1
    rows = math.ceil(n / cols)
    w = cols * cell_w
    h = rows * cell_h
    if w > max_dim or h > max_dim:
        raise RuntimeError(f"Atlas {s} exceeds {max_dim}px: {w}x{h}")

    # Decode each card WebP ONCE (upgrade canvas to RGBA lazily if any card has real transparency)
    sheet_has_alpha = False
    sheet = Image.new('RGB', (w, h), (246, 245, 241))
    cells = {}

    for idx, (_, num3) in enumerate(entries):
        p = os.path.join(cards_dir, s, f"{num3}.webp")
        cx = (idx % cols) * cell_w
        cy = (idx // cols) * cell_h
        with Image.open(p) as im:
            has_a = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
            if has_a and not sheet_has_alpha:
                sheet = sheet.convert('RGBA')
                sheet_has_alpha = True
            tile = im.convert('RGBA' if sheet_has_alpha else 'RGB')
            if tile.size != (cell_w, cell_h):
                tile = tile.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            sheet.paste(tile, (cx, cy))
        cells[num3] = idx
        total_cells += 1

    out_path = os.path.join(atlas_dir, f"{s}.webp")
    tmp_path = out_path + '.tmp'
    sheet.save(tmp_path, format='WEBP', quality=atlas_q, method=4)
    with Image.open(tmp_path) as chk:
        chk.load()
        if chk.size != (w, h):
            raise RuntimeError(f"Atlas verify mismatch {s}: {chk.size} != {(w, h)}")
    os.replace(tmp_path, out_path)

    ab = os.path.getsize(out_path)
    print(f"atlas {s}: {n} cards {w}x{h} {ab}B", file=sys.stderr, flush=True)
    atlas_total_bytes += ab
    max_atlas_w = max(max_atlas_w, w)
    max_atlas_h = max(max_atlas_h, h)

    sets_manifest[s] = {
        'file': f'assets/cards-atlas/{s}.webp',
        'cols': cols,
        'rows': rows,
        'w': w,
        'h': h,
        'cells': cells,
    }

print(json.dumps({
    'verifiedCards': verified_cards,
    'beforeCardBytes': before_bytes,
    'afterCardBytes': after_bytes,
    'optimizedCount': optimized_count,
    'resizedCount': resized_count,
    'savedOutlierBytes': saved_outlier_bytes,
    'atlasCount': len(sets_manifest),
    'totalCells': total_cells,
    'atlasTotalBytes': atlas_total_bytes,
    'maxAtlasW': max_atlas_w,
    'maxAtlasH': max_atlas_h,
    'sets': sets_manifest,
}))
`;

const cards = JSON.parse(readFileSync(CARDS_JSON, 'utf8'));
const pyBin = pickPython();
const res = spawnSync(pyBin, ['-c', PY_SCRIPT], {
  input: JSON.stringify({
    cards: cards.map(c => ({ set: c.set, number: c.number })),
    cardsDir: CARDS_DIR,
    atlasDir: ATLAS_DIR,
    cellW: CELL_W,
    cellH: CELL_H,
    defaultCols: DEFAULT_COLS,
    atlasQ: ATLAS_Q,
    maxDim: MAX_DIM,
    skipOptimize,
  }),
  encoding: 'utf8',
  stdio: ['pipe', 'pipe', 'inherit'],
  maxBuffer: 64 * 1024 * 1024,
});

if (res.status !== 0) {
  console.error(res.stderr || res.stdout || 'Python atlas builder failed');
  process.exit(res.status || 1);
}

const report = JSON.parse(res.stdout.trim());

// Write compact deterministic manifest
const manifest = {
  cellW: CELL_W,
  cellH: CELL_H,
  sets: report.sets,
};
writeFileSync(ATLAS_MANIFEST, JSON.stringify(manifest), 'utf8');

// Keep public/data/card-images.json byte count synchronized
if (existsSync(CARD_IMAGES_JSON)) {
  const prev = JSON.parse(readFileSync(CARD_IMAGES_JSON, 'utf8'));
  const next = {
    ...prev,
    total: report.verifiedCards,
    bundled: report.verifiedCards,
    bytes: report.afterCardBytes,
  };
  writeFileSync(CARD_IMAGES_JSON, JSON.stringify(next, null, 2) + '\n', 'utf8');
}

const fmtMB = b => (b / (1024 * 1024)).toFixed(2) + ' MiB';
console.log(JSON.stringify({
  python: pyBin,
  verifiedCards: report.verifiedCards,
  beforeCards: `${report.beforeCardBytes} bytes (${fmtMB(report.beforeCardBytes)})`,
  afterCards: `${report.afterCardBytes} bytes (${fmtMB(report.afterCardBytes)})`,
  optimizedOutliers: report.optimizedCount,
  resizedOversized: report.resizedCount,
  savedOutlierBytes: `${report.savedOutlierBytes} bytes (${fmtMB(report.savedOutlierBytes)})`,
  atlasCount: report.atlasCount,
  totalCells: report.totalCells,
  atlasTotal: `${report.atlasTotalBytes} bytes (${fmtMB(report.atlasTotalBytes)})`,
  maxAtlasDim: `${report.maxAtlasW}x${report.maxAtlasH}`,
  manifestBytes: readFileSync(ATLAS_MANIFEST).length,
}, null, 2));
