#!/usr/bin/env node
/**
 * Downloads & extracts authentic Pokémon battle move VFX sprites and multi-frame
 * flipbooks into `public/assets/vfx/` so battle effects work 100% offline.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const OUT_DIR = resolve(ROOT, 'public', 'assets', 'vfx');
const CACHE_DIR = join(tmpdir(), 'pocket-lab-cobblemon-cache');

const SHOWDOWN_RAW_BASE = 'https://raw.githubusercontent.com/smogon/pokemon-showdown-client/master/play.pokemonshowdown.com/fx/';

const SHOWDOWN_SPRITES = [
  'fireball.png', 'flareball.png', 'bluefireball.png',
  'waterwisp.png', 'iceball.png',
  'lightning.png', 'electroball.png',
  'leaf1.png', 'leaf2.png', 'energyball.png', 'petal.png',
  'moon.png', 'purplewisp.png', 'mistball.png',
  'shadowball.png', 'blackwisp.png', 'poisonwisp.png',
  'leftslash.png', 'rightslash.png', 'leftclaw.png', 'rightclaw.png',
  'fist.png', 'rock1.png', 'rock2.png',
  'sword.png', 'wisp.png',
  'impact.png', 'hitmarker.png', 'shine.png', 'pokeball.png', 'heart.png'
];

const COBBLEMON_EXTRACTS = [
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/psychichit.png', out: 'cb_psychichit.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/shadowball_impact.png', out: 'cb_shadowimpact.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/ring/groundquake.png', out: 'cb_groundquake.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/ring/giantring_white.png', out: 'cb_giantring.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/slash.png', out: 'cb_slash.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/hit.png', out: 'cb_hit.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/bigfist.png', out: 'cb_bigfist.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/water/water_ripple.png', out: 'cb_water_ripple.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/orb/energyorb.png', out: 'cb_energyorb.png' },
  { jar: 'cobblemon-mega-showdown.jar', entry: 'assets/cobblemon/textures/particle/origin_godray.png', out: 'cb_godray.png' },
  { jar: 'cobblemon-mega-showdown.jar', entry: 'assets/cobblemon/textures/particle/z_move_shockburst.png', out: 'cb_shockburst.png' },
  { jar: 'cobblemon-mega-showdown.jar', entry: 'assets/cobblemon/textures/particle/megaevo_lightning.png', out: 'cb_megalightning.png' },
  { jar: 'cobblemon-mega-showdown.jar', entry: 'assets/cobblemon/textures/particle/disc.png', out: 'cb_disc.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/cut.png', out: 'cb_cut.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/scratch.png', out: 'cb_scratch.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/bite.png', out: 'cb_bite.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/fang.png', out: 'cb_fang.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/drill.png', out: 'cb_drill.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/dashburst.png', out: 'cb_dashburst.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/smallexplosion.png', out: 'cb_explosion.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/scorch/floorscorch_big.png', out: 'cb_scorch.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/fire/cloudyfire_white.png', out: 'cb_cloudyfire.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/fire/wisp.png', out: 'cb_firewisp.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/water/waterjet_head.png', out: 'cb_waterjet_head.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/water/giantsplash.png', out: 'cb_giantsplash.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/electricity/boltsheet.png', out: 'cb_boltsheet.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/electricity/electricity_yellow.png', out: 'cb_elec_yellow.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/grass/razorleaf.png', out: 'cb_razorleaf.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/grass/sprout.png', out: 'cb_sprout.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/ice/iceshard.png', out: 'cb_iceshard.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/psychic/psyspiral.png', out: 'cb_psyspiral.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/psychic/psyring2.png', out: 'cb_psyring.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/goo/ooze.png', out: 'cb_ooze.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/ring/xlring.png', out: 'cb_xlring.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/ring/warblingring.png', out: 'cb_warblingring.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/sparkle/bigsparkle.png', out: 'cb_bigsparkle.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/sparkle/shinesparkle_rainbow.png', out: 'cb_rainbow_sparkle.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/generic/swirlingwind.png', out: 'cb_wind.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/thunder_bigbolt.png', out: 'cb_thunder_big.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/psychicsend.png', out: 'cb_psychicsend.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/watershuriken.png', out: 'cb_shuriken.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/pursuit.png', out: 'cb_pursuit.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/meteor.png', out: 'cb_meteor.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/moves/wish_star.png', out: 'cb_wishstar.png' },
  { jar: 'cobblemon.jar', entry: 'assets/cobblemon/textures/particle/vanilla/gust.png', out: 'cb_gust.png' }
];

function isPngBuffer(buf) {
  return Boolean(
    buf &&
    buf.length >= 24 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  );
}

function parseZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP EOCD header not found');
  const cdCount = buf.readUInt16LE(eocd + 10);
  const cdOff = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  let pos = cdOff;
  for (let i = 0; i < cdCount && pos < buf.length; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nLen = buf.readUInt16LE(pos + 28);
    const exLen = buf.readUInt16LE(pos + 30);
    const cmLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nLen).toString('utf8');
    entries.set(name, { method, compSize, localOff });
    pos += 46 + nLen + exLen + cmLen;
  }
  return entries;
}

function extractZipEntry(buf, meta) {
  const nLen = buf.readUInt16LE(meta.localOff + 26);
  const exLen = buf.readUInt16LE(meta.localOff + 28);
  const start = meta.localOff + 30 + nLen + exLen;
  const raw = buf.subarray(start, start + meta.compSize);
  return meta.method === 8 ? inflateRawSync(raw) : raw;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  let count = 0;
  let totalBytes = 0;

  // 1. Download Pokémon Showdown battle FX sprites
  await Promise.all(SHOWDOWN_SPRITES.map(async (name) => {
    const outPath = resolve(OUT_DIR, name);
    const res = await fetch(SHOWDOWN_RAW_BASE + name);
    if (!res.ok) throw new Error(`Failed Showdown fetch ${name}: HTTP ${res.status}`);
    const data = Buffer.from(await res.arrayBuffer());
    if (!isPngBuffer(data)) throw new Error(`Invalid PNG header for ${name}`);
    writeFileSync(outPath, data);
    count++;
    totalBytes += data.length;
  }));

  // 2. Extract Cobblemon particle strips from cached JARs
  const jarCache = new Map();
  for (const spec of COBBLEMON_EXTRACTS) {
    const jarPath = join(CACHE_DIR, spec.jar);
    if (!existsSync(jarPath)) throw new Error(`Missing cached JAR: ${jarPath}`);
    let loaded = jarCache.get(spec.jar);
    if (!loaded) {
      const buf = readFileSync(jarPath);
      loaded = { buf, entries: parseZipEntries(buf) };
      jarCache.set(spec.jar, loaded);
    }
    const meta = loaded.entries.get(spec.entry);
    if (!meta) throw new Error(`Missing entry ${spec.entry} in ${spec.jar}`);
    const data = extractZipEntry(loaded.buf, meta);
    if (!isPngBuffer(data)) throw new Error(`Invalid extracted PNG ${spec.out}`);
    const outPath = resolve(OUT_DIR, spec.out);
    writeFileSync(outPath, data);
    count++;
    totalBytes += data.length;
  }

  console.log(JSON.stringify({
    vfxFiles: count,
    totalKB: Math.round((totalBytes / 1024) * 10) / 10,
    outDir: OUT_DIR
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
