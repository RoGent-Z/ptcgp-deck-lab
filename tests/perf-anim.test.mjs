import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import * as THREE from '../public/assets/three-0.170.0/three.module.min.js';
import {
  observeCatalogLookahead,
  observeDecodedImages,
  preloadCardImages,
  preloadMatchAssets,
  preloadTopMetaAssets,
  registerServiceWorker
} from '../public/app/asset-preload.mjs';
import {
  getCardAtlasEntry,
  renderCardImgTag,
  setCardAtlas
} from '../public/app/cardface.mjs';
import {
  createPlayCutinController,
  MATCH_END_STAMP_MS,
  TURN_WIPE_MS
} from '../public/app/play-cutin.mjs';
import { Battlefield3DModels } from '../public/app/pokemon3d.mjs';
import { createVfx3d } from '../public/app/vfx3d.mjs';
import {
  buildPixelAttackEffect,
  renderPixelAttackEffect
} from '../public/app/vfx-pixel.mjs';

const pubUrl = (rel) => new URL(`../public/${rel}`, import.meta.url);
const readPub = (rel) => readFileSync(pubUrl(rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');

test('card-atlas.json covers all 4,723 cards across 28 GPU-safe WebP atlases and matches card-images.json', () => {
  const cards = JSON.parse(readPub('data/cards.json'));
  const atlas = JSON.parse(readPub('data/card-atlas.json'));
  const images = JSON.parse(readPub('data/card-images.json'));

  const setIds = Object.keys(atlas.sets || {});
  assert.equal(setIds.length, 28, 'Expected 28 expansion atlases');
  assert.equal(atlas.cellW, 120);
  assert.equal(atlas.cellH, 168);

  let totalBytes = 0;
  for (const sid of setIds) {
    const info = atlas.sets[sid];
    assert.ok(info && info.file && info.cols > 0 && info.rows > 0, `Invalid atlas metadata for ${sid}`);
    assert.ok(info.w <= 4096 && info.h <= 4096, `Atlas ${sid} (${info.w}x${info.h}) must stay <= 4096x4096 for Android WebView`);
    const u = pubUrl(info.file);
    assert.ok(existsSync(u), `Missing atlas file ${info.file}`);
    const sz = statSync(u).size;
    assert.ok(sz > 1000, `Atlas file ${info.file} unexpectedly tiny (${sz} bytes)`);
    totalBytes += sz;
  }
  assert.ok(totalBytes > 5_000_000 && totalBytes < 40_000_000, `Atlas bundle size unexpected: ${totalBytes}`);

  setCardAtlas(atlas);
  let hits = 0;
  for (const card of cards) {
    const entry = getCardAtlasEntry(card);
    assert.ok(entry, `Missing atlas entry for ${card.id}`);
    hits++;
  }
  assert.equal(hits, 4723);

  const b4bLast = cards.find((c) => c.id === 'B4b-429');
  if (b4bLast) {
    const html = renderCardImgTag(b4bLast, 'cf-img', { useAtlas: true });
    assert.match(html, /class="cf-img cf-atlas-img/);
    assert.match(html, /background-size:1800% 2400%/);
    assert.match(html, /role="img"/);
  }
  const hiHtml = renderCardImgTag(cards[0], 'cf-img', { useAtlas: true, hiRes: true, eager: true });
  assert.match(hiHtml, /^<img /);
  assert.match(hiHtml, /fetchpriority="high"/);

  assert.equal(images.total, 4723);
  assert.equal(images.bundled, 4723);
  assert.deepEqual(images.pngExtras || [], []);
  assert.deepEqual(images.missing || [], []);
});

test('sw.js and asset-preload.mjs enforce offline-first same-origin caching with safe SSR no-ops', async () => {
  const swSrc = stripComments(readPub('sw.js'));
  assert.match(swSrc, /pocketlab-static-v1/);
  assert.match(swSrc, /pocketlab-assets-v1/);
  assert.match(swSrc, /pocketlab-data-v1/);
  assert.match(swSrc, /assets\/cards-atlas\//);
  assert.match(swSrc, /__52poke_card/);
  assert.doesNotMatch(swSrc, /backdrop-filter|https?:\/\/(?!localhost)/i);

  const preSrc = stripComments(readPub('app/asset-preload.mjs'));
  assert.doesNotMatch(preSrc, /\bdrawImage\b|backdrop-filter|https?:\/\//i);

  assert.equal(await registerServiceWorker(), null);
  assert.equal(await preloadCardImages([]), 0);
  const res = await preloadMatchAssets({ playerDeck: [], aiDeck: [] });
  assert.deepEqual(res, { cards: 0, sprites: 0, cobblemon: 0, supporters: 0 });
  assert.equal(typeof observeDecodedImages(null), 'function');
  assert.equal(typeof observeCatalogLookahead(null, []), 'function');
  preloadTopMetaAssets(null, null, null);
});

test('global animations, camera impact/hit-stop hooks, and zero-jank perf CSS stay intact', () => {
  assert.equal(TURN_WIPE_MS, 680);
  assert.equal(MATCH_END_STAMP_MS, 1480);
  const ctrl = createPlayCutinController();
  assert.equal(typeof ctrl.showTurnWipe, 'function');
  assert.equal(typeof ctrl.showMatchEndStamp, 'function');

  for (const m of ['triggerCameraImpact', 'triggerHitStop', 'getCameraImpactState', 'getSlotWorldInfo', 'attachVfx3d', 'syncPassiveAuras']) {
    assert.equal(typeof Battlefield3DModels.prototype[m], 'function', `Battlefield3DModels.${m} missing`);
  }

  const css = stripComments(readPub('app/site.css'));
  assert.doesNotMatch(css, /backdrop-filter/i);
  for (const needle of [
    'content-visibility: auto',
    '.cf-atlas-img',
    '.is-card-slam',
    '.is-prize-pop',
    '.cutin-turn-wipe',
    '.cutin-match-stamp'
  ]) {
    assert.ok(css.includes(needle), `site.css must include ${needle}`);
  }
});

test('vfx3d global cinematic primitives and vfx-pixel 55ms edge-flash run cleanly with zero drawImage', () => {
  const vfx3d = createVfx3d(THREE);
  const wRes = vfx3d.triggerStadiumWave('#d62828', '#fde047', 1, 0);
  const sRes = vfx3d.triggerCardSlamPuff({ x: 720, y: 580, feetY: 630, bodyWidthPx: 88, side: 0, slot: 0 }, 'fire', 1, 0);
  const pRes = vfx3d.triggerPrizeStream({ x: 720, y: 260, bodyHeightPx: 110, side: 1, slot: 0 }, { x: 240, y: 740 }, 0, 1, 0);
  const vWin = vfx3d.triggerVictoryConfetti('win', 1, 0);
  const vLose = vfx3d.triggerVictoryConfetti('lose', 1, 0);
  assert.ok(wRes.duration > 0 && sRes.duration > 0 && pRes.duration > 0 && vWin.duration > 0 && vLose.duration > 0);
  assert.equal(vfx3d.hasActiveEffects(), true);
  vfx3d.setAmbientEnabled(false);
  vfx3d.dispose();
  assert.equal(vfx3d.hasActiveEffects(), false);

  const countRects = (elapsedMs) => {
    let n = 0;
    const ctx = {
      canvas: { width: 1440, height: 900 },
      save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, transform() {}, setTransform() {},
      getTransform() { return { a: 1, d: 1 }; },
      clearRect() {}, fillRect() { n++; }, strokeRect() {}, beginPath() {}, closePath() {},
      moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, quadraticCurveTo() {}, fill() {}, stroke() {},
      drawImage() { throw new Error('Forbidden drawImage'); }
    };
    const fx = buildPixelAttackEffect(
      { moveName: '破壞光線', energyType: 'colorless', damage: 150, isKo: true, _hasVfx3d: true },
      { x: 720, y: 580, w: 110, h: 148, _lifted: true },
      { x: 720, y: 260, w: 110, h: 148, _lifted: true },
      [],
      { widthPx: 110, heightPx: 148, bodyWidthPx: 110, bodyHeightPx: 148, headTopY: 186, feetY: 334, isKo: true },
      0,
      1,
      null
    );
    renderPixelAttackEffect(ctx, fx, elapsedMs);
    return { n, impactDelayMs: fx.impactDelayMs };
  };

  const pre = countRects(80);
  const flash = countRects(pre.impactDelayMs + 25);
  assert.ok(flash.n > pre.n, `Expected Swiss 55ms impact edge-flash rects at impact+25ms (${flash.n} > ${pre.n})`);
});
