import assert from 'node:assert/strict';
import { existsSync, openSync, closeSync, readSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import * as sfx from '../public/app/sfx.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CRIES_DIR = path.join(ROOT, 'public', 'assets', 'cries');
const POKEMON_DIR = path.join(ROOT, 'public', 'assets', 'pokemon');
const SW_PATH = path.join(ROOT, 'public', 'sw.js');

const EXPECTED_EXPORTS = [
  'isMuted',
  'setMuted',
  'toggleMuted',
  'unlock',
  'preloadCry',
  'playCry',
  'playCardPlay',
  'playCardDraw',
  'playEnergyAttach',
  'playStadiumSwap',
  'playMoveImpact',
  'playAbilityPing',
  'playEvolveChime',
  'playKoShatter',
  'playPrizeOrb',
  'playMatchPointPulse',
  'playTurnTick',
  'playVictoryFanfare',
  'playDefeatChord',
  'playSkipSnap',
  'playUiClick'
];

test('sfx.mjs exports all required audio APIs', () => {
  for (const name of EXPECTED_EXPORTS) {
    assert.equal(typeof sfx[name], 'function', `Expected export ${name} to be a function`);
  }
});

test('sfx.mjs mute state defaults ON (false) and persists via localStorage', () => {
  const store = new Map();
  const prevLS = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    }
  });
  try {
    sfx.setMuted(false);
    store.clear();
    assert.equal(sfx.isMuted(), false, 'Default state must be unmuted (false)');

    assert.equal(sfx.setMuted(true), true);
    assert.equal(store.get('pocketlab.sfx.muted'), '1');
    assert.equal(sfx.isMuted(), true);

    assert.equal(sfx.toggleMuted(), false);
    assert.equal(store.get('pocketlab.sfx.muted'), '0');
    assert.equal(sfx.isMuted(), false);

    store.set('pocketlab.sfx.muted', 'true');
    assert.equal(sfx.isMuted(), true);
    store.set('pocketlab.sfx.muted', 'false');
    assert.equal(sfx.isMuted(), false);
  } finally {
    if (prevLS) Object.defineProperty(globalThis, 'localStorage', prevLS);
    else delete globalThis.localStorage;
    sfx.setMuted(false);
  }
});

test('sfx.mjs is Node-safe no-op when window/AudioContext are unavailable', async () => {
  assert.equal(sfx.unlock(), false);
  assert.equal(sfx.playCardPlay(), false);
  assert.equal(sfx.playCardDraw(), false);
  assert.equal(sfx.playEnergyAttach(2), false);
  assert.equal(sfx.playStadiumSwap(), false);
  assert.equal(sfx.playMoveImpact({ damage: 120, isWeakness: true, isKo: true, elem: 'fire' }), false);
  assert.equal(sfx.playAbilityPing(), false);
  assert.equal(sfx.playEvolveChime(), false);
  assert.equal(sfx.playKoShatter(), false);
  assert.equal(sfx.playPrizeOrb(2), false);
  assert.equal(sfx.playMatchPointPulse(), false);
  assert.equal(sfx.playTurnTick(true), false);
  assert.equal(sfx.playTurnTick(false), false);
  assert.equal(sfx.playVictoryFanfare(), false);
  assert.equal(sfx.playDefeatChord(), false);
  assert.equal(sfx.playSkipSnap(), false);
  assert.equal(sfx.playUiClick(), false);
  assert.equal(await sfx.preloadCry(25), false);
  assert.equal(await sfx.playCry(25, { faint: true, volume: 0.34, pitch: 1 }), false);
  assert.equal(await sfx.playCry(999999), false);
});

test('public/sw.js includes assets/cries/ in IMMUTABLE_PREFIXES', () => {
  const swSrc = readFileSync(SW_PATH, 'utf8');
  assert.match(swSrc, /'assets\/cries\/'/);
});

test('public/assets/cries/ integrity: valid OggS headers, non-empty, sample species present', () => {
  assert.ok(existsSync(CRIES_DIR), 'public/assets/cries/ must exist');
  const oggFiles = readdirSync(CRIES_DIR).filter((f) => f.endsWith('.ogg'));
  assert.ok(oggFiles.length >= 900, `Expected >= 900 bundled cry .ogg files, got ${oggFiles.length}`);

  const magic = Buffer.alloc(4);
  let totalBytes = 0;
  let oggCount = 0;
  let mpegCount = 0;
  for (const file of oggFiles) {
    assert.match(file, /^\d+\.ogg$/, `Unexpected non-numeric cry filename: ${file}`);
    const full = path.join(CRIES_DIR, file);
    const sz = statSync(full).size;
    assert.ok(sz >= 64, `Cry file ${file} is unexpectedly small (${sz} bytes)`);
    totalBytes += sz;
    const fd = openSync(full, 'r');
    const n = readSync(fd, magic, 0, 4, 0);
    closeSync(fd);
    assert.equal(n, 4, `Could not read header of ${file}`);
    const isOgg = magic.toString('ascii') === 'OggS';
    const isMpeg = (magic[0] === 0xff && (magic[1] & 0xe0) === 0xe0) || magic.subarray(0, 3).toString('ascii') === 'ID3';
    assert.ok(isOgg || isMpeg, `Invalid audio header in ${file}: ${magic.toString('hex')}`);
    if (isOgg) oggCount++;
    else mpegCount++;
  }
  assert.ok(oggCount >= 900, `Expected >= 900 OggS files, got ${oggCount}`);
  assert.ok(mpegCount <= 5, `Unexpected number of upstream MP3-in-.ogg files: ${mpegCount}`);

  const totalMiB = totalBytes / 1048576;
  assert.ok(totalMiB > 5 && totalMiB < 20, `Unexpected total cries size: ${totalMiB.toFixed(2)} MiB`);

  // Sample dex checks (25 Pikachu, 6 Charizard, 150 Mewtwo, 909 Fuecoco) if present in public/assets/pokemon/
  const sampleMap = [
    ['pikachu', 25],
    ['charizard', 6],
    ['mewtwo', 150],
    ['fuecoco', 909]
  ];
  const sprites = new Set(
    readdirSync(POKEMON_DIR)
      .filter((f) => /\.(png|webp)$/i.test(f))
      .map((f) => f.replace(/\.(png|webp)$/i, ''))
  );
  for (const [slug, dex] of sampleMap) {
    if (sprites.has(slug)) {
      assert.ok(existsSync(path.join(CRIES_DIR, `${dex}.ogg`)), `Expected ${dex}.ogg for sprite ${slug}`);
    }
  }
});
