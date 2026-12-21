import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getBattleSlotElevation } from '../public/app/pokemon3d.mjs';
import {
  buildPixelAttackEffect,
  buildPixelEnergyEffect,
  buildPixelEvolveEffect,
  buildPixelFloatingNumber,
  buildPixelHealEffect,
  buildPixelKoEffect,
  PIXEL_VFX_ARCHETYPES,
  renderPixelAttackEffect,
  renderPixelEnergyEffect,
  renderPixelEvolveEffect,
  renderPixelFloatingNumber,
  renderPixelHealEffect,
  renderPixelKoEffect
} from '../public/app/vfx-pixel.mjs';

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function makeMockCanvasCtx(width = 1440, height = 900) {
  const ops = [];
  const colors = new Set();
  const checkNum = (v, label) => {
    assert.equal(typeof v, 'number', `${label} must be number`);
    assert.ok(Number.isFinite(v), `${label} must be finite (got ${v})`);
  };
  const ctx = {
    canvas: { width, height },
    imageSmoothingEnabled: true,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    translate(x, y) { checkNum(x, 'translate.x'); checkNum(y, 'translate.y'); },
    scale(x, y) { checkNum(x, 'scale.x'); checkNum(y, 'scale.y'); },
    rotate(a) { checkNum(a, 'rotate.a'); },
    transform() {},
    setTransform() {},
    getTransform() { return { a: 1, d: 1 }; },
    clearRect() {},
    fillRect(x, y, w, h) {
      checkNum(x, 'fillRect.x');
      checkNum(y, 'fillRect.y');
      checkNum(w, 'fillRect.w');
      checkNum(h, 'fillRect.h');
      ops.push([x, y, w, h, this.fillStyle]);
      colors.add(String(this.fillStyle).toLowerCase());
    },
    strokeRect(x, y, w, h) {
      checkNum(x, 'strokeRect.x');
      checkNum(y, 'strokeRect.y');
      checkNum(w, 'strokeRect.w');
      checkNum(h, 'strokeRect.h');
    },
    beginPath() {},
    closePath() {},
    moveTo(x, y) { checkNum(x, 'moveTo.x'); checkNum(y, 'moveTo.y'); },
    lineTo(x, y) { checkNum(x, 'lineTo.x'); checkNum(y, 'lineTo.y'); },
    arc(x, y, r) { checkNum(x, 'arc.x'); checkNum(y, 'arc.y'); checkNum(r, 'arc.r'); },
    ellipse(x, y, rx, ry) { checkNum(x, 'ellipse.x'); checkNum(y, 'ellipse.y'); checkNum(rx, 'ellipse.rx'); checkNum(ry, 'ellipse.ry'); },
    quadraticCurveTo(cx, cy, x, y) { checkNum(cx, 'q.cx'); checkNum(cy, 'q.cy'); checkNum(x, 'q.x'); checkNum(y, 'q.y'); },
    fill() {},
    stroke() {},
    fillText() {},
    strokeText() {},
    drawImage() {
      throw new Error('Forbidden bitmap drawImage() call during procedural pixel VFX render');
    },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  };
  return { ctx, ops, colors };
}

test('move-vfx.json covers 100% of unique Pokemon attacks in cards.json with full visual uniqueness', () => {
  const cardsJson = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const cards = Array.isArray(cardsJson) ? cardsJson : (cardsJson.cards || []);
  const expected = new Set();
  for (const card of cards) {
    if (card?.type !== 'pokemon' || !Array.isArray(card.attacks)) continue;
    for (const atk of card.attacks) {
      const name = String(atk?.name || '').trim();
      if (name) expected.add(name);
    }
  }

  const vfxJson = JSON.parse(readFileSync(new URL('../public/data/move-vfx.json', import.meta.url), 'utf8'));
  const moves = vfxJson.moves && typeof vfxJson.moves === 'object' ? vfxJson.moves : vfxJson;
  const actualNames = Object.keys(moves);
  const actual = new Set(actualNames);

  const missing = [...expected].filter((n) => !actual.has(n));
  const extra = [...actual].filter((n) => !expected.has(n));
  assert.deepEqual(missing, [], `Missing moves in move-vfx.json: ${missing.slice(0, 10).join(', ')}`);
  assert.deepEqual(extra, [], `Unexpected extra moves in move-vfx.json: ${extra.slice(0, 10).join(', ')}`);
  assert.equal(actualNames.length, expected.size, 'Exact unique move count must match cards.json');

  const archetypes = new Set();
  const palettes = new Set();
  const signatures = new Set();
  const knownArchetypes = new Set(PIXEL_VFX_ARCHETYPES);

  for (const name of actualNames) {
    const spec = moves[name];
    assert.ok(spec && typeof spec === 'object', `Spec missing for ${name}`);
    assert.ok(knownArchetypes.has(spec.archetype), `Unsupported archetype "${spec.archetype}" for ${name}`);
    assert.ok(Array.isArray(spec.palette) && spec.palette.length === 4, `Palette must have 4 hex colors for ${name}`);
    for (const hex of spec.palette) {
      assert.match(String(hex), /^#[0-9a-f]{6}$/i, `Invalid hex "${hex}" for ${name}`);
    }
    archetypes.add(spec.archetype);
    const palKey = spec.palette.map((c) => c.toLowerCase()).join(',');
    palettes.add(palKey);
    signatures.add(`${spec.archetype}|${spec.trajectory}|${spec.impact}|${spec.trail}|${palKey}`);
  }

  assert.ok(archetypes.size >= 90, `Expected >= 90 unique archetypes, got ${archetypes.size}`);
  assert.ok(palettes.size >= 1000, `Expected >= 1000 unique palettes, got ${palettes.size}`);
  assert.equal(signatures.size, actualNames.length, `Expected 100% unique (archetype, trajectory, impact, trail, palette) signatures, got ${signatures.size}/${actualNames.length}`);
});

test('arena3d.mjs and vfx-pixel.mjs contain zero bitmap overlay or backdrop-filter code', () => {
  const forbidden = /\bdrawImage\b|assets\/vfx|\bVFX_ASSETS\b|\bVFX_SPRITE_FILES\b|\bdrawSpritePair\b|\bdrawFlipbookPair\b|backdrop-filter/;
  for (const rel of ['../public/app/arena3d.mjs', '../public/app/vfx-pixel.mjs']) {
    const raw = readFileSync(new URL(rel, import.meta.url), 'utf8');
    const code = stripComments(raw);
    assert.doesNotMatch(code, forbidden, `${rel} must not contain bitmap VFX overlays or backdrop-filter`);
  }
  const vfxCode = stripComments(readFileSync(new URL('../public/app/vfx-pixel.mjs', import.meta.url), 'utf8'));
  assert.doesNotMatch(vfxCode, /'×2!'|"×2!"/, 'vfx-pixel.mjs must not render ×2! weakness badge');
  assert.match(vfxCode, /'\+20'|"\+20"/, 'vfx-pixel.mjs must render +20 weakness badge per TCG Pocket rules');
});

test('flying species elevation tiers rank soar > glide > hover > 0 and grounded species stay at 0', () => {
  const opts = { refCardH: 148, isCompactViewport: false, isAi: false, isActive: true };
  const flyers = ['pidgeot', 'ho-oh', 'lugia', 'talonflame', 'crobat', 'butterfree'];
  const results = {};
  for (const slug of flyers) {
    const elev = getBattleSlotElevation(slug, opts);
    assert.equal(elev.isFlying, true, `${slug} must be marked flying`);
    assert.ok(elev.liftPx > 0, `${slug} must have positive liftPx (got ${elev.liftPx})`);
    results[slug] = elev;
  }

  const soarLift = getBattleSlotElevation('ho-oh', opts).liftPx;
  const glideElev = getBattleSlotElevation('charizard', opts);
  const hoverLift = getBattleSlotElevation('butterfree', opts).liftPx;
  assert.equal(results['ho-oh'].tier, 'soar');
  assert.equal(glideElev.tier, 'glide');
  assert.equal(results.butterfree.tier, 'hover');
  assert.ok(soarLift > glideElev.liftPx, `soar (${soarLift}) must be higher than glide (${glideElev.liftPx})`);
  assert.ok(glideElev.liftPx > hoverLift, `glide (${glideElev.liftPx}) must be higher than hover (${hoverLift})`);
  assert.ok(hoverLift > 0, `hover (${hoverLift}) must be above 0`);

  for (const slug of ['dodrio', 'pikachu']) {
    const elev = getBattleSlotElevation(slug, opts);
    assert.equal(elev.isFlying, false, `${slug} must stay grounded`);
    assert.equal(elev.liftPx, 0, `${slug} liftPx must be 0`);
  }
});

test('vfx-pixel.mjs smoke renders key archetypes, lifecycle FX, +20 weakness, and shield cleanly without drawImage or NaN', () => {
  const vfxJson = JSON.parse(readFileSync(new URL('../public/data/move-vfx.json', import.meta.url), 'utf8'));
  const moves = vfxJson.moves;
  const src = { x: 720, y: 580, w: 110, h: 148 };
  const dst = { x: 720, y: 260, w: 110, h: 148 };
  const discardDst = { x: 310, y: 220 };
  const sampleSpecs = [
    { name: '流星群', ev: { moveName: '流星群', energyType: 'dragon', damage: 150, isKo: false }, spec: moves['流星群'] },
    { name: '巨力錘', ev: { moveName: '巨力錘', energyType: 'metal', damage: 120, isKo: false }, spec: moves['巨力錘'] },
    { name: '十萬伏特', ev: { moveName: '十萬伏特', energyType: 'lightning', damage: 90, isKo: false }, spec: moves['十萬伏特'] },
    { name: '亞空裂斬', ev: { moveName: '亞空裂斬', energyType: 'water', damage: 100, isKo: true }, spec: moves['亞空裂斬'] }
  ];

  for (const entry of sampleSpecs) {
    assert.ok(entry.spec, `move-vfx.json missing ${entry.name}`);
    const { ctx, ops } = makeMockCanvasCtx();
    const fx = buildPixelAttackEffect(
      entry.ev,
      src,
      dst,
      [{ x: 560, y: 690, w: 96, h: 132 }],
      { heightM: 1.7, widthPx: 110, heightPx: 148, isFlying: true, flyingLiftPx: 34, targetType: 'water', isWeakness: entry.name === '十萬伏特', isEx: true, isKo: entry.ev.isKo },
      0,
      1,
      entry.spec
    );
    for (const frac of [0.16, 0.36, 0.62, 0.85]) {
      renderPixelAttackEffect(ctx, fx, fx.duration * frac);
    }
    assert.ok(ops.length > 40, `${entry.name} must emit pixel fillRect operations (got ${ops.length})`);
  }

  // Lifecycle FX: energy, heal, evolve, ko
  const lifeMock = makeMockCanvasCtx();
  const energyFx = buildPixelEnergyEffect({ x: 1080, y: 760 }, src, 'fire', 0, 1);
  renderPixelEnergyEffect(lifeMock.ctx, energyFx, energyFx.duration * 0.45);
  renderPixelEnergyEffect(lifeMock.ctx, energyFx, energyFx.duration * 0.80);

  const healFx = buildPixelHealEffect(src, 0, 1);
  renderPixelHealEffect(lifeMock.ctx, healFx, healFx.duration * 0.45);

  const evolveFx = buildPixelEvolveEffect(src, 0, 1);
  renderPixelEvolveEffect(lifeMock.ctx, evolveFx, evolveFx.duration * 0.50);

  const koFx = buildPixelKoEffect(dst, discardDst, { targetSlug: 'pidgeot', isFlying: true, flyingLiftPx: 34 }, 0, 1);
  renderPixelKoEffect(lifeMock.ctx, koFx, koFx.duration * 0.35);
  renderPixelKoEffect(lifeMock.ctx, koFx, koFx.duration * 0.72);
  assert.ok(lifeMock.ops.length > 80, `Lifecycle FX must emit pixel ops (got ${lifeMock.ops.length})`);

  // Floating numbers: plain vs +20 weakness vs shielded barrier icon
  const plainMock = makeMockCanvasCtx();
  const weakMock = makeMockCanvasCtx();
  const shieldMock = makeMockCanvasCtx();
  const plainNum = buildPixelFloatingNumber(720, 220, '90', 'damage', 0, 0, 90, 1, {});
  const weakNum = buildPixelFloatingNumber(720, 220, '110', 'damage', 0, 0, 110, 1, { isWeakness: true });
  const shieldNum = buildPixelFloatingNumber(720, 220, '60', 'damage', 0, 0, 60, 1, { isShielded: true });
  renderPixelFloatingNumber(plainMock.ctx, plainNum, 260);
  renderPixelFloatingNumber(weakMock.ctx, weakNum, 260);
  renderPixelFloatingNumber(shieldMock.ctx, shieldNum, 260);
  assert.ok(weakMock.ops.length > plainMock.ops.length, 'Weakness +20 badge must emit extra badge pixels');
  assert.ok(weakMock.colors.has('#b91c1c'), 'Weakness +20 badge must use crimson outline color');
  assert.ok(shieldMock.colors.has('#38bdf8'), 'Shielded floating number must draw cyan shieldHex icon');
});
