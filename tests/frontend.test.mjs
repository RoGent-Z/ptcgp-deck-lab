import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  COBBLEMON_ASSET_BASE,
  expandDeckCards,
  getCardImageUrls,
  getCobblemonModelSpec,
  getDeckPokemonCandidates,
  getPokemonSpriteSlug,
  isFoilCard,
  normalizeSpeciesSlug,
  renderCardFace,
  renderCardImgTag,
  renderDeckShowcase,
  renderEnergyToken,
  renderPokemonSprites,
  resolveFeaturedPokemon,
  sortDeckEntriesPtcgpDefault
} from '../public/app/cardface.mjs';
import { FIXTURE_CARDS, FIXTURE_SAMPLE_DECK } from '../public/app/fixture.mjs';
import * as THREE from '../public/assets/three-0.170.0/three.module.min.js';
import {
  Battlefield3DModels,
  buildCobblemonRig,
  compileAnims,
  computeBattleWorldZoom,
  computeOfficialHeightScale,
  computeRealWorldHeightMeters,
  fitBattlePose,
  updateCobblemonAnim
} from '../public/app/pokemon3d.mjs';
import {
  ATTACK_DAMAGE_SPECIAL_OPTIONS,
  classifyPokemonAttackDamage,
  getPokemonAttackDamageProfiles,
  getPokemonCategories,
  matchesPokemonCategoryFilter,
  matchesPokemonStatAndDamageFilters,
  normalizeFeaturedPokemon,
  POKEMON_CATEGORY_OPTIONS,
  readDeckFile,
  validateDeck
} from '../public/app/core.mjs';

test('cardface renders pokemon, dual-type foil, and official energy icon without text or XSS', () => {
  const xssCard = {
    ...FIXTURE_CARDS[0],
    name: '<script>alert(1)</script>'
  };
  const html = renderCardFace(xssCard, { showDeckAction: true, inDeckCount: 2 });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /組內 ×2/);
  assert.match(html, /https:\/\/game\.pokemontcgpocket\.app\/zh-tw\/tcgp\/A1\/001\/low\.webp/);

  const urlsHi = getCardImageUrls({ id: 'C1-056', set: 'C1' }, true);
  assert.equal(urlsHi[0], 'https://game.pokemontcgpocket.app/zh-tw/tcgp/C1/056/high.webp');
  assert.equal(urlsHi[2], 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/C1/C1_056_EN.webp');

  const dual = FIXTURE_CARDS.find((c) => c.id === 'C1-056');
  assert.equal(isFoilCard(dual), true);
  const dualHtml = renderCardFace(dual);
  assert.match(dualHtml, /is-dual/);
  assert.match(dualHtml, /is-foil/);

  const tokenHtml = renderEnergyToken('Fire', 'md');
  assert.match(tokenHtml, /src="assets\/energy\/fire\.png"/);
  assert.doesNotMatch(tokenHtml, />火</);

  const eagerImg = renderCardImgTag(FIXTURE_CARDS[0], 'ptcgp-slot-art', { eager: true });
  assert.match(eagerImg, /class="ptcgp-slot-art"/);
  assert.doesNotMatch(eagerImg, /loading="lazy"/);
  assert.doesNotMatch(eagerImg, /\[object Object\]/);
  const lazyImg = renderCardImgTag(FIXTURE_CARDS[0], 'cf-img', false);
  assert.match(lazyImg, /class="cf-img"/);
  assert.match(lazyImg, /loading="lazy"/);
});

test('cobblemon voxel model specs, heights, textures, and sleep clips resolve cleanly', () => {
  const cobblemonMap = JSON.parse(readFileSync(new URL('../public/data/cobblemon-models.json', import.meta.url), 'utf8'));
  const cobbleCount = Object.keys(cobblemonMap).length;
  assert.ok(cobbleCount > 950, `cobblemon-models.json must map >950 slugs (got ${cobbleCount})`);
  const expectedHeights = {
    pikachu: 0.4,
    charmander: 0.6,
    charizard: 1.7,
    'charizard-mega-y': 1.7,
    suicune: 2.0,
    entei: 2.1,
    giratina: 4.5,
    'gyarados-mega': 6.5,
    wailord: 14.5
  };
  for (const [slug, expH] of Object.entries(expectedHeights)) {
    const entry = cobblemonMap[slug];
    assert.ok(Array.isArray(entry) && entry.length === 2, `cobblemon-models.json must store [flag, heightM] tuple for ${slug}`);
    const [flag, heightM] = entry;
    assert.ok(flag === 1 || flag === 2, `cobblemon-models.json must have valid flag for ${slug}`);
    assert.equal(heightM, expH, `official heightM mismatch for ${slug}`);
    const jsonPath = new URL(`../public/assets/cobblemon/${slug}.json`, import.meta.url);
    const pngPath = new URL(`../public/assets/cobblemon/${slug}.png`, import.meta.url);
    assert.ok(existsSync(jsonPath), `Missing Cobblemon model JSON for ${slug}`);
    assert.ok(existsSync(pngPath), `Missing Cobblemon texture PNG for ${slug}`);
    if (flag === 2) {
      assert.ok(existsSync(new URL(`../public/assets/cobblemon/${slug}_emi.png`, import.meta.url)), `Missing Cobblemon emissive PNG for ${slug}`);
    }
    const parsed = JSON.parse(readFileSync(jsonPath, 'utf8'));
    assert.ok(Array.isArray(parsed?.geo?.bones) && parsed.geo.bones.length > 0, `${slug}.json must have valid geo.bones`);
    assert.ok(Array.isArray(parsed?.anims?.idle) && parsed.anims.idle.length > 0, `${slug}.json must have idle animation clips`);
  }
  for (const sleepSlug of ['pikachu', 'charmander', 'charizard', 'suicune', 'entei', 'gyarados-mega', 'wailord']) {
    const parsed = JSON.parse(readFileSync(new URL(`../public/assets/cobblemon/${sleepSlug}.json`, import.meta.url), 'utf8'));
    assert.ok(parsed?.anims?.sleep?.bones && Object.keys(parsed.anims.sleep.bones).length > 0, `${sleepSlug}.json must include sleep animation`);
  }

  assert.deepEqual(getCobblemonModelSpec({ type: 'pokemon', nameEn: 'Mega Charizard Y ex' }, cobblemonMap), {
    slug: 'charizard-mega-y',
    jsonUrl: `${COBBLEMON_ASSET_BASE}charizard-mega-y.json`,
    texUrl: `${COBBLEMON_ASSET_BASE}charizard-mega-y.png`,
    emiUrl: cobblemonMap['charizard-mega-y'][0] === 2 ? `${COBBLEMON_ASSET_BASE}charizard-mega-y_emi.png` : null,
    heightM: 1.7
  });
  assert.deepEqual(getCobblemonModelSpec('suicune', cobblemonMap), {
    slug: 'suicune',
    jsonUrl: `${COBBLEMON_ASSET_BASE}suicune.json`,
    texUrl: `${COBBLEMON_ASSET_BASE}suicune.png`,
    emiUrl: cobblemonMap['suicune'][0] === 2 ? `${COBBLEMON_ASSET_BASE}suicune_emi.png` : null,
    heightM: 2.0
  });
  assert.deepEqual(getCobblemonModelSpec('pikachu', { pikachu: 2 }), {
    slug: 'pikachu',
    jsonUrl: `${COBBLEMON_ASSET_BASE}pikachu.json`,
    texUrl: `${COBBLEMON_ASSET_BASE}pikachu.png`,
    emiUrl: `${COBBLEMON_ASSET_BASE}pikachu_emi.png`,
    heightM: 1.2
  });
  assert.equal(getCobblemonModelSpec({ type: 'trainer', nameEn: "Professor's Research" }, cobblemonMap), null);
  assert.equal(getCobblemonModelSpec('nonexistent-species', cobblemonMap), null);
});

test('every battle species has a positive measurement and a valid local asset or explicit fallback', () => {
  const data = name => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
  const voxels = data('cobblemon-models');
  const sprites = data('sprites');
  for (const [slug, [flag, meters]] of Object.entries(voxels)) {
    assert.ok(Number.isFinite(meters) && meters > 0, slug);
    assert.ok([0, 1, 2].includes(flag), slug);
    const spec = getCobblemonModelSpec(slug, voxels);
    if (!flag) {
      assert.equal(spec, null, slug);
      assert.ok(existsSync(new URL(`../public/assets/pokemon/${slug}.png`, import.meta.url)), slug);
      continue;
    }
    assert.equal(spec?.slug, slug);
    for (const path of [spec.jsonUrl, spec.texUrl, spec.emiUrl].filter(Boolean)) {
      assert.ok(existsSync(new URL('../public/' + path, import.meta.url)), path);
    }
  }
  for (const card of data('cards').filter(c => c.type === 'pokemon')) {
    const slug = getPokemonSpriteSlug(card, sprites.byNameEn);
    assert.ok(voxels[slug]?.[1] > 0, card.id + ' ' + slug);
  }
  assert.equal(voxels.ursaluna[1], 2.4);
  assert.equal(voxels['ursaluna-bloodmoon'][1], 2.7);
  assert.equal(voxels.celesteela[1], 9.2);
  assert.equal(voxels['iron-boulder'][1], 1.5);
});

test('battle camera keeps posed bodies inside the card between HP and bottom labels', () => {
  const sizes = [0.1, 0.4, 0.7, 1.7, 2, 3, 14.5, 100].map(computeOfficialHeightScale);
  assert.ok(sizes[0] >= 0.4 && sizes[0] < 0.55 && sizes.at(-1) <= 1);
  assert.ok(sizes[1] < sizes[2] && sizes[2] < sizes[3] && sizes[3] < sizes[4]);
  assert.ok(computeOfficialHeightScale(1.7) / computeOfficialHeightScale(0.6) >= 1.3);
  assert.deepEqual(sizes, sizes.slice().sort((a, b) => a - b));
  assert.equal(computeOfficialHeightScale(NaN), computeOfficialHeightScale(1.2));
  for (const [width, height, hp, bottom] of [[52, 68, 14, 15], [102, 140, 16, 32]]) {
    for (const [w, h] of [[1, 1], [0.2, 9], [7, 0.1], [1.3, 2.1]]) {
      for (const heightM of [0.1, 0.4, 2, 14.5, 100]) {
        const fit = fitBattlePose(width, height, hp, bottom, w, h, heightM);
        assert.ok(w * fit.scale < width);
        assert.ok(fit.center - h * fit.scale / 2 > hp);
        assert.ok(fit.center + h * fit.scale / 2 < height - bottom);
        assert.ok(Math.abs(fit.center - height / 2) <= Math.abs(hp - bottom) / 2 + 1e-6);
        const oppBench = fitBattlePose(width, height, hp, bottom, w, h, heightM, 0.76);
        assert.ok(oppBench.scale < fit.scale);
        assert.ok(w * oppBench.scale < width);
        assert.ok(oppBench.center - h * oppBench.scale / 2 > hp);
        assert.ok(oppBench.center + h * oppBench.scale / 2 < height - bottom);
      }
    }
  }
});

test('battle 3D world scale preserves balanced standing Pokedex proportions across active and bench', () => {
  const zPika = computeBattleWorldZoom({ heightM: 0.4, slug: 'pikachu', rigRefSpan: 1.48, poseWidth: 1.05, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zChar = computeBattleWorldZoom({ heightM: 0.6, slug: 'charmander', rigRefSpan: 1.48, poseWidth: 1.25, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zZard = computeBattleWorldZoom({ heightM: 1.7, slug: 'charizard', rigRefSpan: 1.48, poseWidth: 1.45, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zSui = computeBattleWorldZoom({ heightM: 2.0, slug: 'suicune', rigRefSpan: 1.48, poseWidth: 0.96, poseHeight: 1.45, refCardH: 148, depthScale: 1 });
  const zMilo = computeBattleWorldZoom({ heightM: 6.2, slug: 'milotic', rigRefSpan: 1.48, poseWidth: 0.96, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zGyara = computeBattleWorldZoom({ heightM: 6.5, slug: 'gyarados', rigRefSpan: 1.48, poseWidth: 1.15, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zGira = computeBattleWorldZoom({ heightM: 4.5, slug: 'giratina', rigRefSpan: 1.48, poseWidth: 1.25, poseHeight: 1.48, refCardH: 148, depthScale: 1 });
  const zWail = computeBattleWorldZoom({ heightM: 14.5, slug: 'wailord', rigRefSpan: 1.48, poseWidth: 1.42, poseHeight: 1.48, refCardH: 148, depthScale: 1 });

  assert.ok(zPika < zChar && zChar < zZard && zZard < zSui && zSui < zMilo && zMilo < zGyara && zGyara < zGira && zGira < zWail);
  assert.ok(Math.abs(zChar / zPika - 0.6 / 0.4) < 0.02);
  assert.ok(zZard / zChar >= 2.0);
  const miloH = computeRealWorldHeightMeters(6.2, 'milotic');
  assert.ok(miloH >= 2.2 && miloH <= 2.6, `Milotic visual height should sit in [2.2, 2.6] (got ${miloH})`);
  assert.ok(computeRealWorldHeightMeters(14.5, 'wailord') <= 3.95);
  assert.ok(zWail * 1.48 <= 900 * 0.27);

  const zBenchMilo = computeBattleWorldZoom({ heightM: 6.2, slug: 'milotic', rigRefSpan: 1.48, poseWidth: 0.96, poseHeight: 1.48, refCardH: 148, depthScale: 0.98 });
  assert.ok(zBenchMilo < zSui * 1.35, 'Bench Milotic must not tower wildly over Active Suicune');
});

test('flat and horizontal Cobblemon rigs (Feebas, Magikarp, Stunfisk, Luvdisc) scale by full span without inflation', () => {
  const cobMap = JSON.parse(readFileSync(new URL('../public/data/cobblemon-models.json', import.meta.url), 'utf8'));
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  dummyTex.needsUpdate = true;
  const measure = (slug) => {
    const raw = JSON.parse(readFileSync(new URL(`../public/assets/cobblemon/${slug}.json`, import.meta.url), 'utf8'));
    const compiled = { geo: raw.geo, anims: compileAnims(raw.anims) };
    const rig = buildCobblemonRig(THREE, compiled, dummyTex, null, 1.48, 1, false);
    try {
      updateCobblemonAnim(rig.animState, 0.016, 1000, false, new Set());
      rig.root.rotation.set(0.23, Math.PI, 0);
      rig.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rig.root, true);
      const w = box.max.x - box.min.x;
      const h = box.max.y - box.min.y;
      const zoom = computeBattleWorldZoom({
        heightM: cobMap[slug]?.[1] || 1.2,
        slug,
        rigRefSpan: rig.rigRefSpan,
        poseWidth: w,
        poseHeight: h,
        refCardH: 148,
        depthScale: 0.98,
        isCompactViewport: false,
        cssW: 1440,
        cssH: 900
      });
      return { pxW: w * zoom, pxH: h * zoom };
    } finally {
      for (const item of rig.disposables || []) item?.dispose?.();
    }
  };
  try {
    const feebas = measure('feebas');
    const magikarp = measure('magikarp');
    const stunfisk = measure('stunfisk');
    const luvdisc = measure('luvdisc');
    const charmander = measure('charmander');
    const suicune = measure('suicune');
    const milotic = measure('milotic');
    const gyarados = measure('gyarados');

    assert.ok(feebas.pxW <= 48, `Feebas should stay small (got width=${feebas.pxW.toFixed(1)}px)`);
    assert.ok(feebas.pxW < suicune.pxW && feebas.pxW < milotic.pxW * 0.4, `Feebas (${feebas.pxW.toFixed(1)}px) must be much smaller than Suicune/Milotic`);
    assert.ok(Math.max(magikarp.pxW, magikarp.pxH) < 70 && gyarados.pxH > 135, `Magikarp (${magikarp.pxW.toFixed(1)}x${magikarp.pxH.toFixed(1)}) must stay smaller than Gyarados (${gyarados.pxH.toFixed(1)})`);
    assert.ok(stunfisk.pxW <= 60 && stunfisk.pxW < suicune.pxW, `Stunfisk (${stunfisk.pxW.toFixed(1)}px) must not inflate`);
    assert.ok(luvdisc.pxW <= 60 && luvdisc.pxW < suicune.pxW, `Luvdisc (${luvdisc.pxW.toFixed(1)}px) must not inflate`);
    assert.ok(charmander.pxH >= 28 && charmander.pxH < suicune.pxH, 'Upright starters preserve scaling');
  } finally {
    dummyTex.dispose();
  }
});

test('pokemon 2D sprite resolution, featured trio limit, and Swiss matte assets verify clean', () => {
  assert.equal(normalizeSpeciesSlug('Mega Charizard Y ex'), 'charizard-mega-y');
  assert.equal(normalizeSpeciesSlug('Alolan Raichu ex'), 'raichu-alola');
  assert.equal(normalizeSpeciesSlug("Team Rocket's Mewtwo"), 'mewtwo');
  assert.equal(normalizeSpeciesSlug('Paldean Clodsire ex'), 'clodsire');
  assert.equal(normalizeSpeciesSlug('Origin Forme Palkia'), 'palkia-origin');
  assert.equal(getPokemonSpriteSlug({ type: 'trainer', nameEn: 'Professor Research' }), '');

  const byId = new Map(FIXTURE_CARDS.map((c) => [c.id, c]));
  const candidates = getDeckPokemonCandidates(FIXTURE_SAMPLE_DECK, byId);
  assert.ok(candidates.length >= 4);

  // 自动挑选最多 3 只，优先 Mega / ex 高顺位代表宝可梦
  const autoFeatured = resolveFeaturedPokemon(FIXTURE_SAMPLE_DECK, byId);
  assert.equal(autoFeatured.length, 3);
  assert.ok(autoFeatured.some((p) => p.slug === 'charizard-mega-y'));
  assert.ok(autoFeatured.some((p) => p.slug === 'entei'));

  // 手动指定最多 3 只（超出 3 只自动截断，并保留自定义顺序）
  const customDeck = {
    ...FIXTURE_SAMPLE_DECK,
    featuredPokemon: normalizeFeaturedPokemon(['bulbasaur', 'charmander', 'entei', 'charizard-mega-y'])
  };
  assert.deepEqual(customDeck.featuredPokemon, ['bulbasaur', 'charmander', 'entei']);
  const manualFeatured = resolveFeaturedPokemon(customDeck, byId);
  assert.deepEqual(manualFeatured.map((p) => p.slug), ['bulbasaur', 'charmander', 'entei']);

  const spritesHtml = renderPokemonSprites(manualFeatured, 'md');
  assert.equal((spritesHtml.match(/class="poke-sprite"/g) || []).length, 3);
  assert.match(spritesHtml, /assets\/pokemon\/bulbasaur\.png/);

  // 确认 JSON 导入导出保留 featuredPokemon
  const parsed = readDeckFile(JSON.stringify(customDeck));
  assert.deepEqual(parsed.featuredPokemon, ['bulbasaur', 'charmander', 'entei']);

  // 验证本地已落盘全部 12 枚能量/训练家图标与 sprites.json 清单，且 CSS 禁用 backdrop-filter 玻璃态
  for (const k of ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'colorless', 'dragon', 'fairy', 'trainer']) {
    assert.ok(existsSync(new URL(`../public/assets/energy/${k}.png`, import.meta.url)), `missing energy/${k}.png`);
  }
  const spritesManifest = JSON.parse(readFileSync(new URL('../public/data/sprites.json', import.meta.url), 'utf8'));
  assert.ok(spritesManifest.count >= 1000);
  for (const s of ['bulbasaur', 'pikachu', 'charizard-mega-y', 'dragonite-mega', 'clodsire']) {
    assert.ok(existsSync(new URL(`../public/assets/pokemon/${s}.png`, import.meta.url)), `missing pokemon/${s}.png`);
  }
  const cssText = readFileSync(new URL('../public/app/site.css', import.meta.url), 'utf8');
  assert.doesNotMatch(cssText, /backdrop-filter\s*:/i);
});

test('fixture sample deck is valid 20-card standard deck', () => {
  const byId = new Map(FIXTURE_CARDS.map((c) => [c.id, c]));
  assert.deepEqual(validateDeck(FIXTURE_SAMPLE_DECK, byId), []);
});

test('renderDeckShowcase expands full 20-card wall and pads empty slots safely', () => {
  const byId = new Map(FIXTURE_CARDS.map((c) => [c.id, c]));
  const fullHtml = renderDeckShowcase(FIXTURE_SAMPLE_DECK, byId, { valid: true });
  assert.equal((fullHtml.match(/class="showcase-card/g) || []).length, 20);
  assert.equal((fullHtml.match(/class="showcase-empty"/g) || []).length, 0);
  assert.match(fullHtml, /標準合法/);
  assert.equal((fullHtml.match(/class="poke-sprite"/g) || []).length, 3);

  const partial = { name: '<img src=x onerror=alert(1)>', cards: [{ id: 'A1-001', count: 2 }], energy: ['Grass'] };
  const partHtml = renderDeckShowcase(partial, byId, { valid: false });
  assert.doesNotMatch(partHtml, /<img src=x/);
  assert.match(partHtml, /&lt;img src=x/);
  assert.equal((partHtml.match(/class="showcase-card/g) || []).length, 2);
  assert.equal((partHtml.match(/class="showcase-empty"/g) || []).length, 18);
});

test('catalog trainer subtypes cover all trainer cards consistently', () => {
  const cards = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const trainers = cards.filter((c) => c.type === 'trainer');
  assert.ok(trainers.length >= 400);
  const subtypes = new Set(trainers.map((c) => String(c.subtype || '').toLowerCase()));
  for (const req of ['item', 'supporter', 'tool', 'stadium', 'fossil']) {
    assert.ok(subtypes.has(req), `expected trainer subtype ${req}`);
  }
});

test('meta.top.json stays consistent with meta.json hash and translated top entries', () => {
  const full = JSON.parse(readFileSync(new URL('../public/data/meta.json', import.meta.url), 'utf8'));
  const top = JSON.parse(readFileSync(new URL('../public/data/meta.top.json', import.meta.url), 'utf8'));
  assert.equal(top.hash, full.hash);
  assert.equal(top.totalEntries, full.entries.length);
  assert.equal(top.entries.length, Math.min(40, full.entries.length));
  assert.equal(top.entries[0].id, full.entries[0].id);
  for (const e of top.entries) {
    assert.match(e.name, /[\u4e00-\u9fff]/, `expected Chinese name for ${e.id}, got ${e.name}`);
  }
});

test('sortDeckEntriesPtcgpDefault groups evolution families & trainer subtypes while expandDeckCards locks custom order', () => {
  const cards = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const byId = new Map(cards.map((c) => [c.id, c]));

  const shuffled = [
    { id: 'C1-127', count: 1 },  // supporter 莎莉娜的選擇
    { id: 'B1-255', count: 1 },  // stage1 水 超級暴鯉龍ex
    { id: 'B4-154', count: 1 },  // stadium 療癒海邊
    { id: 'B2-196', count: 1 },  // stage1 水 阿羅拉九尾ex
    { id: 'P-A-005', count: 2 }, // item 精靈球
    { id: 'A4-214', count: 1 },  // basic 水 鯉魚王
    { id: 'B3b-065', count: 1 }, // tool 優雅斗篷
    { id: 'B1a-014', count: 1 }, // stage2 火 超級噴火龍Yex
    { id: 'B4-204', count: 1 },  // basic 水 阿羅拉六尾
    { id: 'B2b-007', count: 2 }  // basic 火 小火龍
  ];
  const sortedIds = sortDeckEntriesPtcgpDefault(shuffled, byId).map((x) => x.id);
  assert.deepEqual(sortedIds, [
    'B2b-007', 'B1a-014', // 火屬性：小火龍 → 超級噴火龍Yex（神奇糖果跳階仍維持同進化鏈相鄰）
    'A4-214', 'B1-255',   // 水屬性：鯉魚王 → 超級暴鯉龍ex
    'B4-204', 'B2-196',   // 水屬性：阿羅拉六尾 → 阿羅拉九尾ex
    'P-A-005',            // 物品：精靈球
    'B3b-065',            // 道具：優雅斗篷
    'C1-127',             // 支援者：莎莉娜的選擇
    'B4-154'              // 競技場：療癒海邊
  ]);

  // 嚴格保留自訂順序（之後不可再自動重排），且匯入/匯出保留 customOrder
  const customDeck = {
    name: '自訂測試',
    energy: ['Water'],
    cards: [{ id: 'P-A-005', count: 2 }, { id: 'A4-214', count: 1 }],
    customOrder: true
  };
  assert.deepEqual(expandDeckCards(customDeck, byId).map((x) => x.id), ['P-A-005', 'P-A-005', 'A4-214']);
  assert.equal(readDeckFile(JSON.stringify(customDeck)).customOrder, true);
});

test('catalog pokemon categories support regional split, full paradox/UB coverage, and include/exclude combinators', () => {
  const cards = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const pokes = cards.filter((c) => c.type === 'pokemon');

  // Verify every configured category has positive exact coverage & redundant derived tags were removed
  const optionIds = new Set(POKEMON_CATEGORY_OPTIONS.map((o) => o.id));
  assert.equal(optionIds.has('ex_regular'), false);
  assert.equal(optionIds.has('non_ex'), false);
  assert.equal(optionIds.has('regional'), false);
  for (const reg of ['alola', 'galar', 'hisui', 'paldea']) {
    assert.ok(optionIds.has(reg), `expected regional split option ${reg}`);
  }

  const counts = new Map(POKEMON_CATEGORY_OPTIONS.map((o) => [o.id, 0]));
  for (const c of pokes) {
    for (const id of getPokemonCategories(c)) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }
  for (const opt of POKEMON_CATEGORY_OPTIONS) {
    assert.ok(counts.get(opt.id) > 0, `expected >0 cards for pokemon category ${opt.id}`);
  }

  // Paradox & UB prints across non-SV/non-A3a sets must be included
  assert.ok(getPokemonCategories(byId.get('A3a-006')).includes('ultra_beast')); // 爆肌蚊ex
  assert.ok(getPokemonCategories(byId.get('P-A-081')).includes('ultra_beast')); // 究極奈克洛茲瑪ex
  assert.ok(getPokemonCategories(byId.get('B4-016')).includes('ultra_beast'));  // 費洛美螂
  assert.ok(getPokemonCategories(byId.get('B3a-026')).includes('ancient'));      // 振翼髮ex
  assert.ok(getPokemonCategories(byId.get('B2a-063')).includes('ancient'));      // 故勒頓（非 B3a）
  assert.ok(getPokemonCategories(byId.get('B3b-035')).includes('ancient'));      // 振翼髮（非 B3a）
  assert.ok(getPokemonCategories(byId.get('B3a-019')).includes('future'));       // 密勒頓ex
  assert.ok(getPokemonCategories(byId.get('B2a-045')).includes('future'));       // 密勒頓（非 B3a）
  assert.ok(getPokemonCategories(byId.get('B3b-020')).includes('future'));       // 鐵包袱（非 B3a）
  assert.ok(getPokemonCategories(byId.get('B4b-102')).includes('future'));       // 鐵荊棘

  // Regional splits cover embedded prefixes like Team Rocket's Alolan Grimer & P-B Paldean Clodsire
  assert.ok(getPokemonCategories(byId.get('B4a-040')).includes('alola'));
  assert.ok(getPokemonCategories(byId.get('B4a-040')).includes('team_rocket'));
  assert.ok(getPokemonCategories(byId.get('P-B-040')).includes('paldea'));
  assert.ok(getPokemonCategories(byId.get('B4-095')).includes('galar'));
  assert.ok(getPokemonCategories(byId.get('B3b-059')).includes('hisui'));
  assert.ok(getPokemonCategories(byId.get('B1-002')).includes('mega'));
  assert.ok(getPokemonCategories(byId.get('B1-002')).includes('ex'));
  assert.ok(getPokemonCategories(byId.get('C1-042')).includes('dual_type'));
  assert.ok(getPokemonCategories(byId.get('A1a-046')).includes('fossil_evo'));

  // Never false-match English names ending in "ex" without word/space separator (e.g. Toxapex)
  const tox = pokes.find((c) => c.nameEn === 'Toxapex');
  if (tox) assert.equal(getPokemonCategories(tox).includes('ex'), false);

  // Include / exclude combinator semantics:
  // 1) Exclude works standalone (e.g., !ex == all non-ex Pokemon)
  const nonExCount = pokes.filter((c) => matchesPokemonCategoryFilter(c, [], ['ex'])).length;
  assert.equal(nonExCount, pokes.length - counts.get('ex'));
  // 2) Include + Exclude works together (e.g., ex && !mega == regular ex)
  const regularExCount = pokes.filter((c) => matchesPokemonCategoryFilter(c, ['ex'], ['mega'])).length;
  assert.equal(regularExCount, counts.get('ex') - counts.get('mega'));
  // 3) Same-group multi-select uses OR (e.g., alola || galar), cross-group uses AND (e.g., (alola||galar) && ex)
  const alolaOrGalar = pokes.filter((c) => matchesPokemonCategoryFilter(c, ['alola', 'galar'], [])).length;
  assert.equal(alolaOrGalar, counts.get('alola') + counts.get('galar'));
  const ubEx = pokes.filter((c) => matchesPokemonCategoryFilter(c, ['ultra_beast', 'ex'], []));
  assert.ok(ubEx.some((c) => c.id === 'A3a-006') && !ubEx.some((c) => c.id === 'A3a-007'));

  // Trainer cards yield empty pokemon category list and fail pokemon category filters
  const trainer = cards.find((c) => c.type === 'trainer');
  assert.deepEqual(getPokemonCategories(trainer), []);
  assert.equal(matchesPokemonCategoryFilter(trainer, ['ex'], []), false);
  assert.equal(matchesPokemonStatAndDamageFilters(trainer, { hpMin: 30 }), false);
  assert.equal(matchesPokemonStatAndDamageFilters(trainer, { retreatMax: 4 }), false);
  assert.equal(matchesPokemonStatAndDamageFilters(trainer, { dmgCats: ['non_dmg_utility'] }), false);

  // Verify HP range, retreat range, fixed damage range & special/non-damage attack subcategories across all 4,161 Pokemon cards
  const subCounts = new Map(ATTACK_DAMAGE_SPECIAL_OPTIONS.map((o) => [o.id, 0]));
  for (const c of pokes) {
    const profs = getPokemonAttackDamageProfiles(c);
    assert.ok(profs.length >= 1, `${c.id} expected >=1 attack`);
    for (const p of profs) {
      if (p.subcat !== 'fixed') subCounts.set(p.subcat, (subCounts.get(p.subcat) || 0) + 1);
    }
  }
  for (const opt of ATTACK_DAMAGE_SPECIAL_OPTIONS) {
    assert.ok(subCounts.get(opt.id) > 0, `expected >0 attacks in damage subcat ${opt.id}`);
  }
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-022').attacks[0]).subcat, 'plus_minus');
  assert.equal(classifyPokemonAttackDamage(byId.get('B4a-057').attacks[0]).subcat, 'plus_minus');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-104').attacks[1]).subcat, 'multiplier');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-185').attacks[0]).subcat, 'multiplier');
  assert.equal(classifyPokemonAttackDamage(byId.get('A3-084').attacks[0]).subcat, 'multiplier');
  assert.equal(classifyPokemonAttackDamage(byId.get('A2-135').attacks[0]).subcat, 'special_effect');
  assert.equal(classifyPokemonAttackDamage(byId.get('B3a-055').attacks[0]).subcat, 'special_effect');
  assert.equal(classifyPokemonAttackDamage(byId.get('B2-032').attacks[0]).subcat, 'special_effect');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1a-032').attacks[1]).subcat, 'copy_attack');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-151').attacks[0]).subcat, 'non_dmg_status');
  assert.equal(classifyPokemonAttackDamage(byId.get('B3b-047').attacks[0]).subcat, 'non_dmg_status');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-005').attacks[0]).subcat, 'non_dmg_utility');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-047').attacks[0]).subcat, 'non_dmg_utility');
  assert.equal(classifyPokemonAttackDamage(byId.get('A1-071').attacks[0]).fixedDamage, 50);
  assert.equal(classifyPokemonAttackDamage(byId.get('A2-060').attacks[0]).fixedDamage, 120);

  const hpRangeRes = pokes.filter((c) => matchesPokemonStatAndDamageFilters(c, { hpMin: 180, hpMax: 220 }));
  assert.ok(hpRangeRes.length > 0 && hpRangeRes.every((c) => c.hp >= 180 && c.hp <= 220));
  const zeroRetreatRes = pokes.filter((c) => matchesPokemonStatAndDamageFilters(c, { retreatMin: 0, retreatMax: 0 }));
  assert.ok(zeroRetreatRes.length > 0 && zeroRetreatRes.every((c) => c.retreat === 0));
  const heavyRetreatRes = pokes.filter((c) => matchesPokemonStatAndDamageFilters(c, { retreatMin: 3, retreatMax: 4 }));
  assert.ok(heavyRetreatRes.length > 0 && heavyRetreatRes.every((c) => c.retreat >= 3 && c.retreat <= 4));
  const fixed100to150 = pokes.filter((c) => matchesPokemonStatAndDamageFilters(c, { dmgMin: 100, dmgMax: 150 }));
  assert.ok(fixed100to150.some((c) => c.id === 'A1-129')); // 超夢ex 150
  assert.ok(fixed100to150.some((c) => c.id === 'A2-060')); // 倫琴貓 120
  assert.equal(fixed100to150.some((c) => c.id === 'A1-056'), false); // 水箭龜ex 100+ is uncertain plus_minus
  const copyCards = pokes.filter((c) => matchesPokemonStatAndDamageFilters(c, { dmgCats: ['copy_attack'] }));
  assert.ok(copyCards.some((c) => c.id === 'A1a-032') && copyCards.some((c) => c.id === 'A1-205'));

  // Views use unified custom Swiss select panels instead of ugly native <select> dialogs on Android
  const viewsSrc = readFileSync(new URL('../public/app/views.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(viewsSrc, /<select\b/);
  assert.match(viewsSrc, /renderSwissSelect/);
  const stylesXml = readFileSync(new URL('../android/app/src/main/res/values/styles.xml', import.meta.url), 'utf8');
  assert.doesNotMatch(stylesXml, /DayNight/);
  assert.match(stylesXml, /Theme\.AppCompat\.Light\.NoActionBar/);

  // Android native bridge activates __52poke_card/ CHT fallback right before English Limitless CDN
  const webUrls = getCardImageUrls({ id: 'A1-001', set: 'A1' }, false);
  assert.deepEqual(webUrls, [
    'https://game.pokemontcgpocket.app/zh-tw/tcgp/A1/001/low.webp',
    'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/A1/A1_001_EN.webp'
  ]);
  globalThis.window = { PocketLabNative: { exportTextFile: () => true } };
  try {
    const apkUrls = getCardImageUrls({ id: 'A1-001', set: 'A1' }, false);
    assert.deepEqual(apkUrls, [
      'https://game.pokemontcgpocket.app/zh-tw/tcgp/A1/001/low.webp',
      '__52poke_card/A1/001.png',
      'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket/A1/A1_001_EN.webp'
    ]);
  } finally {
    delete globalThis.window;
  }
});

test('project UI rule: battle page & card detail never expose internal decision methods or hardware/algorithm jargon', () => {
  const viewsSrc = readFileSync(new URL('../public/app/views.mjs', import.meta.url), 'utf8');
  const battleSrc = readFileSync(new URL('../public/app/battle.mjs', import.meta.url), 'utf8');

  // Extract Play Arena helpers + renderBattle() and buildCardDetailModal() bodies from views.mjs
  const battleViewBody = viewsSrc.slice(viewsSrc.indexOf('export function resolvePlayDeckByKey('), viewsSrc.indexOf('export function renderSources()'));
  const cardDetailBody = viewsSrc.slice(viewsSrc.indexOf('export function buildCardDetailModal('));
  const battleReportBody = battleSrc.slice(battleSrc.indexOf('export function renderBattleReport('), battleSrc.indexOf('const ENERGY_ZH_MAP'));
  const customDuelBody = battleSrc.slice(battleSrc.indexOf('export function renderCustomDuelReport('), battleSrc.indexOf('// 單一對手卡組專項執行器'));
  const deepModalBody = battleSrc.slice(battleSrc.indexOf('export function renderSingleOpponentDeepProgress('), battleSrc.indexOf('// 執行勝率推演'));

  const forbidden = [
    /GPU 顯存加速/,
    /多執行緒記憶體並行/,
    /千萬局互博/,
    /千萬局訓練/,
    /策略詞條庫/,
    /詞條/,
    /22 維/,
    /信賴區間/,
    /隨機種子/,
    /戰術權重先驗/,
    /單卡評分先驗/,
    /決策考量/,
    /renderTrainingBenchmarkSection/,
    /探索 → /
  ];
  for (const [label, text] of [
    ['renderBattle', battleViewBody],
    ['buildCardDetailModal', cardDetailBody],
    ['renderBattleReport', battleReportBody],
    ['renderCustomDuelReport', customDuelBody],
    ['renderSingleOpponentDeep', deepModalBody]
  ]) {
    for (const rx of forbidden) {
      assert.doesNotMatch(text, rx, `Forbidden jargon ${rx} leaked into ${label}`);
    }
  }
});

test('typed energy UI & full replay modal render exact energy tokens, 0-cost badge, and missing-energy warnings cleanly', async () => {
  const { setCardMechanicsDb } = await import('../public/app/core.mjs');
  const { state } = await import('../public/app/data.mjs');
  const {
    buildAccountModal,
    buildCardDetailModal,
    buildCollectionToolsModal,
    buildPlayDiscardModal,
    buildQrExportModal,
    buildQrImportModal,
    filterCatalogCards,
    renderBattle,
    renderCatalog,
    renderDamageFilterTriggerLabel,
    renderDecks,
    renderHome,
    renderHpFilterTriggerLabel,
    renderMeta,
    renderPlayInspectorBody,
    renderRetreatFilterTriggerLabel,
    renderSources,
    uiState
  } = await import('../public/app/views.mjs');
  const { buildFullGameFlowModal, playStrategyKey, renderCustomDuelReport, renderDeckOptimizerModal } = await import('../public/app/battle.mjs');
  const {
    createPlaySession,
    autoSetupPlayer,
    confirmPlayerSetup,
    getLegalActions,
    ST_SLEEP,
    ST_PARALYZE,
    ST_BURN,
    ST_POISON,
    ST_CONFUSE
  } = await import('../public/app/play-engine.mjs');
  const { instantiateFastSim } = await import('../public/battle/fastsim-runtime.mjs');

  const cards = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const mech = JSON.parse(readFileSync(new URL('../public/data/card-mechanics.json', import.meta.url), 'utf8'));
  const metaTop = JSON.parse(readFileSync(new URL('../public/data/meta.top.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(readFileSync(new URL('../public/battle/models/manifest.json', import.meta.url), 'utf8'));
  const v3 = JSON.parse(readFileSync(new URL('../public/battle/models/v3.json', import.meta.url), 'utf8'));
  setCardMechanicsDb(mech);

  const prevCards = state.cards;
  const prevById = state.cardsById;
  const prevCardsMissing = state.cardsMissing;
  const prevDecks = state.decks;
  const prevSelectedDeckId = state.selectedDeckId;
  const prevMeta = state.meta;
  const prevModelManifest = state.modelManifest;
  const prevFastSim = state.fastSimFn;
  const prevEngineReady = state.engineReady;
  const prevDuelModelId = uiState.battle.duelModelId;
  const prevDuelResult = uiState.battle.duelResult;
  const prevPlayPlayerDeckId = uiState.battle.playPlayerDeckId;
  const prevPlayAiDeckKey = uiState.battle.playAiDeckKey;
  const prevPlayStrategies = uiState.battle.playStrategies;
  const prevPlaySession = uiState.battle.playSession;
  const prevPlayActiveMenu = uiState.battle.playActiveMenu;
  const prevPlaySelectedSlot = uiState.battle.playSelectedSlot;
  const prevPlayInspectCardId = uiState.battle.playInspectCardId;
  const prevPlayCoinDismissedId = uiState.battle.playCoinDismissedId;
  const prevPlay3DMode = uiState.battle.play3DMode;
  const prevPlay3DTheme = uiState.battle.play3DTheme;
  const prevPlayModal3DView = uiState.battle.playModal3DView;
  const prevPlayMenuOpen = uiState.battle.playMenuOpen;
  const prevPlayShowDrawer = uiState.battle.playShowDrawer;
  const prevPlayShowHint = uiState.battle.playShowHint;
  const prevPlayPendingAction = uiState.battle.playPendingAction;
  const prevDraft = state.draft;

  try {
    state.cards = cards;
    state.cardsById = new Map(cards.map((c) => [c.id, c]));
    state.cardsMissing = false;
    state.meta = metaTop;
    state.modelManifest = manifest;
    state.fastSimFn = await instantiateFastSim(readFileSync(new URL('../public/battle/fastsim.wasm', import.meta.url)));
    state.engineReady = true;

    // 1. Card detail modal renders 0能 badge for 0-cost attack (Magby A4-032), typed tokens for Dragonite (A1-185), and 3D showcase for Pokémon only
    uiState.battle.playModal3DView = 'front';
    const magbyHtml = buildCardDetailModal(state.cardsById.get('A4-032'));
    assert.match(magbyHtml, /cost-zero-badge">0能<\/span>/, '0-cost attack must display 0能 badge');
    assert.match(magbyHtml, /modal-3d-stage/);
    assert.match(magbyHtml, /modal-3d-viewport/);
    assert.match(magbyHtml, /class="modal-3d-glb-canvas" data-glb-slug="magby"/);
    assert.match(magbyHtml, /modal-3d-pedestal/);
    assert.match(magbyHtml, /modal-3d-controls/);
    assert.match(magbyHtml, /data-action="toggle-modal-3d-view" data-id="A4-032" data-view="front"/);
    assert.match(magbyHtml, /data-action="toggle-modal-3d-view" data-id="A4-032" data-view="back"/);
    assert.match(magbyHtml, /data-action="modal-3d-spin" aria-pressed="true">自動旋轉<\/button>/);
    assert.match(magbyHtml, /data-action="modal-3d-anim" data-anim="idle">待機<\/button>/);
    assert.match(magbyHtml, /class="is-active" type="button" data-action="toggle-modal-3d-view" data-id="A4-032" data-view="front"[^>]*>正面<\/button>/);
    assert.doesNotMatch(magbyHtml, /play\.pokemonshowdown\.com|modal-3d-img/);

    uiState.battle.playModal3DView = 'back';
    const dragonDetailHtml = buildCardDetailModal(state.cardsById.get('A1-185'));
    assert.match(dragonDetailHtml, /assets\/energy\/water\.png/);
    assert.match(dragonDetailHtml, /assets\/energy\/lightning\.png/);
    assert.match(dragonDetailHtml, /assets\/energy\/colorless\.png/);
    assert.match(dragonDetailHtml, /class="is-active" type="button" data-action="toggle-modal-3d-view" data-id="A1-185" data-view="back"[^>]*>背面<\/button>/);
    assert.doesNotMatch(dragonDetailHtml, /play\.pokemonshowdown\.com|modal-3d-img/);
    uiState.battle.playModal3DView = 'front';

    const trainerDetailHtml = buildCardDetailModal(state.cardsById.get('P-A-005'));
    assert.doesNotMatch(trainerDetailHtml, /modal-3d-stage/, 'Trainer card detail modal must not render 3D Pokémon showcase');

    // 2. Deck with missing energy renders warning banner without crashing (both #decks and #battle)
    const mismatchDeck = {
      id: 'ut-dragon-fire',
      name: '快龍誤配火能',
      energy: ['Fire'],
      cards: [
        { id: 'A1-183', count: 2 }, { id: 'A1-184', count: 2 }, { id: 'A1-185', count: 2 },
        { id: 'P-A-005', count: 2 }, { id: 'P-A-007', count: 2 },
        { id: 'A1-225', count: 2 }, { id: 'A1-211', count: 2 }, { id: 'P-A-001', count: 2 },
        { id: 'A2-147', count: 2 }, { id: 'A2-150', count: 2 }
      ]
    };
    const dualDeck = {
      id: 'ut-dragon-wl',
      name: '雙色水雷快龍',
      energy: ['Water', 'Lightning'],
      cards: mismatchDeck.cards
    };
    state.decks = [mismatchDeck, dualDeck];
    state.selectedDeckId = mismatchDeck.id;
    uiState.battle.deckId = mismatchDeck.id;
    uiState.battle.tab = 'meta';

    const decksHtml = renderDecks();
    assert.match(decksHtml, /is-warn/, '#decks must show missing-energy warning banner');
    assert.match(decksHtml, /快龍/, '#decks warning must name Dragonite');
    assert.match(decksHtml, /assets\/energy\/water\.png/);
    assert.match(decksHtml, /assets\/energy\/lightning\.png/);

    const battleMetaHtml = renderBattle();
    assert.match(battleMetaHtml, /battle-energy-bar/, '#battle must display Energy Zone bar');
    assert.match(battleMetaHtml, /目前能量區/);
    assert.match(battleMetaHtml, /is-warn/, '#battle must display missing-energy warning');
    assert.match(battleMetaHtml, /GTG全量模型/, '#battle meta tab must list GTG全量模型');
    assert.match(battleMetaHtml, /GTG精英轻量模型/, '#battle meta tab must list GTG精英轻量模型');

    uiState.battle.tab = 'my-duel';
    uiState.battle.duelDeckAId = mismatchDeck.id;
    uiState.battle.duelDeckBId = dualDeck.id;
    uiState.battle.duelModelId = 'gtg-full';
    const sampleCustomDuelReport = renderCustomDuelReport({
      duelKey: `${mismatchDeck.id}::${dualDeck.id}::gtg-full`,
      modelId: 'gtg-full',
      deckA: mismatchDeck,
      deckB: dualDeck,
      opp: { id: `custom-${dualDeck.id}`, name: dualDeck.name },
      isMirror: false,
      diffCount: 2,
      profile: { id: 'gtg-full', label: 'GTG全量模型', convergenceTolerance: 0.0001 },
      rounds: 2,
      converged: true,
      evalGames: 50000,
      agg: {
        wins: 25617,
        losses: 23383,
        draws: 1000,
        total: 50000,
        firstWins: 13200,
        firstDraws: 500,
        firstLosses: 11300,
        secondWins: 12417,
        secondDraws: 500,
        secondLosses: 12083,
        turnsSum: 570000,
        sampleOutcomesStr: 'WLWLWLDWLL'
      },
      history: [
        { round: 0, winRate: 0.50, oppWinRate: 0.48, drawRate: 0.02, delta: null },
        { round: 1, winRate: 0.5123, oppWinRate: 0.4677, drawRate: 0.02, delta: 0.0123, playerGain: 0.02, enemyGain: 0.01 },
        { round: 2, winRate: 0.51234, oppWinRate: 0.46766, drawRate: 0.02, delta: 0.00004, playerGain: 0, enemyGain: 0 }
      ]
    }, null, { canReplay: true });
    assert.match(sampleCustomDuelReport, /GTG全量模型/);
    assert.match(sampleCustomDuelReport, /0\.0000.*0\.004%/, 'Fine tol=0.0001 report must format 4-decimal delta');
    const battleDuelHtml = renderBattle();
    assert.match(battleDuelHtml, /battle-duel-model/, '#battle my-duel tab must render model selector');
    assert.match(battleDuelHtml, /GTG全量模型/, '#battle my-duel tab must include GTG全量模型 option');
    assert.match(battleDuelHtml, /GTG精英轻量模型/, '#battle my-duel tab must include GTG精英轻量模型 option');
    assert.match(battleDuelHtml, /我方能量區/);
    assert.match(battleDuelHtml, /對手能量區/);
    assert.match(battleDuelHtml, /我方牌組能量區未包含/);

    // 3. Full Game Flow Replay modal renders typed energy in header, attach steps, attack costs, and board snapshots
    const opp = metaTop.entries[0]; // Fire deck
    const replayHtml = buildFullGameFlowModal({
      opp,
      oppId: opp.id,
      idx: 0,
      run: { runId: 'ut-typed-replay', modelId: 'lite-1m5q', gamesPerOppActual: 500 },
      deck: dualDeck,
      weights: v3.weights,
      customEnemyWeights: v3.weights
    });
    assert.match(replayHtml, /flow-match-info/, 'Replay header must render match energy info');
    assert.match(replayHtml, /水系／雷系/, 'Replay header must show Chinese Water & Lightning energy zone');
    assert.match(replayHtml, /從能量區為.*附著 1 顆.*(?:火|水|雷)能量/, 'Attach step must show exact energy type');
    assert.match(replayHtml, /flow-energy-list/, 'Board snapshot must render typed energy icon list');
    assert.match(replayHtml, /flow-atk-cost/, 'Attack step must render typed attack cost icons');
    assert.doesNotMatch(replayHtml, /WebGPU|WASM|CEM|Worker|先驗|信賴區間/, 'Replay modal must stay jargon-free');

    // 4. Catalog HP, Damage (with uncertain/non-damage subcats), and Retreat range UI + Zero blurbs
    const catalogPokeHtml = renderCatalog();
    assert.match(catalogPokeHtml, /id="filter-hp"/);
    assert.match(catalogPokeHtml, /id="filter-damage"/);
    assert.match(catalogPokeHtml, /id="filter-retreat"/);
    assert.match(catalogPokeHtml, /特殊不確定傷害數值/);
    assert.match(catalogPokeHtml, /非傷害招式/);
    const prevCatalog = { ...uiState.catalog, dmgCats: [...(uiState.catalog.dmgCats || [])] };
    try {
      uiState.catalog.hpMin = '140';
      uiState.catalog.hpMax = '190';
      uiState.catalog.retreatMin = '1';
      uiState.catalog.retreatMax = '2';
      uiState.catalog.dmgMin = '140';
      uiState.catalog.dmgMax = '160';
      const filteredMewtwo = filterCatalogCards();
      assert.ok(filteredMewtwo.some((c) => c.id === 'A1-129'), 'filterCatalogCards must honor HP, retreat, and fixed damage ranges together');
      assert.ok(filteredMewtwo.every((c) => c.type === 'pokemon' && c.hp >= 140 && c.hp <= 190 && c.retreat >= 1 && c.retreat <= 2));
      assert.equal(renderHpFilterTriggerLabel(uiState.catalog), 'HP 140–190');
      assert.equal(renderDamageFilterTriggerLabel(uiState.catalog), '傷害 140–160');
      assert.equal(renderRetreatFilterTriggerLabel(uiState.catalog), '撤退 1–2');

      uiState.catalog.dmgMin = '';
      uiState.catalog.dmgMax = '';
      uiState.catalog.hpMin = '';
      uiState.catalog.hpMax = '';
      uiState.catalog.retreatMin = '';
      uiState.catalog.retreatMax = '';
      uiState.catalog.dmgCats = ['multiplier'];
      const multFiltered = filterCatalogCards();
      assert.ok(multFiltered.some((c) => c.id === 'A1-185'), 'Multiplier dmgCats must include Dragonite Meteor');
      assert.equal(renderDamageFilterTriggerLabel(uiState.catalog), '倍率計算 (×)');

      uiState.catalog.kind = 'trainer';
      const catalogTrainerHtml = renderCatalog();
      assert.doesNotMatch(catalogTrainerHtml, /id="filter-hp"/, 'Trainer mode hides Pokemon HP filter');
      assert.doesNotMatch(catalogTrainerHtml, /id="filter-damage"/, 'Trainer mode hides Pokemon damage filter');
      assert.doesNotMatch(catalogTrainerHtml, /id="filter-retreat"/, 'Trainer mode hides Pokemon retreat filter');
    } finally {
      Object.assign(uiState.catalog, prevCatalog);
    }

    // 5. #battle 實戰試玩 (VS AI) tab: deck/AI grouped select, GTG Lite trained status, interactive setup & live tabletop
    uiState.battle.tab = 'play';
    state.draft = { id: '__draft__', name: '測試草稿', cards: metaTop.entries[0].representative.cards, energy: metaTop.entries[0].representative.energy };
    uiState.battle.playPlayerDeckId = '__draft__';
    uiState.battle.playAiDeckKey = null;
    uiState.battle.playStrategies = {};
    uiState.battle.playSession = null;
    const randomSetup = renderBattle();
    assert.match(randomSetup, /環境前十 · 隨機對戰/);
    assert.match(randomSetup, /訓練前十並隨機對戰/);
    assert.equal((randomSetup.match(/data-play-rank=/g) || []).length, 10);
    assert.doesNotMatch(randomSetup, /data-play-rank="11"/);
    uiState.battle.playAiDeckKey = `meta:${metaTop.entries[1].id}`;
    const playSetupUntrainedHtml = renderBattle();
    assert.match(playSetupUntrainedHtml, /實戰試玩 \(VS AI\)/);
    assert.match(playSetupUntrainedHtml, /id="play-player-deck"/);
    assert.match(playSetupUntrainedHtml, /id="play-ai-deck"/);
    assert.match(playSetupUntrainedHtml, /目前草稿：測試草稿/);
    assert.match(playSetupUntrainedHtml, /賽事前十熱門/);
    assert.match(playSetupUntrainedHtml, /訓練 AI 策略並開始試玩/);
    assert.doesNotMatch(playSetupUntrainedHtml, /<select\b/);

    const pDeckObj = { id: '__draft__', ...state.draft };
    const aiDeckObj = { id: `meta:${metaTop.entries[1].id}`, name: metaTop.entries[1].name, ...metaTop.entries[1].representative };
    const fpKey = playStrategyKey(pDeckObj, aiDeckObj);
    uiState.battle.playStrategies = {
      [fpKey]: {
        key: fpKey,
        playerWeights: v3.weights,
        enemyWeights: v3.weights,
        rounds: 3,
        converged: true,
        winRate: 0.523,
        aiWinRate: 0.457
      }
    };
    const playSetupTrainedHtml = renderBattle();
    assert.match(playSetupTrainedHtml, /AI 策略已就緒/);
    assert.match(playSetupTrainedHtml, /開始實戰對戰/);
    assert.match(playSetupTrainedHtml, /重新訓練 AI 策略/);

    const liveSession = createPlaySession({
      playerDeck: pDeckObj,
      aiDeck: aiDeckObj,
      firstPlayer: 0,
      playerWeights: v3.weights,
      aiWeights: v3.weights,
      cardById: state.cardsById,
      seed: 42
    });
    uiState.battle.playSession = liveSession;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playMenuOpen = false;
    const playArenaSetupHtml = renderBattle();
    assert.match(playArenaSetupHtml, /id="play-arena-shell"/);
    assert.match(playArenaSetupHtml, /ptcgp-mat/);
    assert.match(playArenaSetupHtml, /ptcgp-horizon/);
    assert.match(playArenaSetupHtml, /ptcgp-prizes/);
    assert.match(playArenaSetupHtml, /ptcgp-hud-tab/);
    assert.match(playArenaSetupHtml, /id="ptcgp-drag-beam-svg"/);
    assert.match(playArenaSetupHtml, /is-facedown/);
    assert.match(playArenaSetupHtml, /data-drag-kind="hand"/);
    assert.match(playArenaSetupHtml, /data-drop-zone="board"/);
    assert.match(playArenaSetupHtml, /data-drop-zone="field"/);
    assert.match(playArenaSetupHtml, /自動佈陣/);
    assert.match(playArenaSetupHtml, /確定開局/);
    assert.doesNotMatch(playArenaSetupHtml, /class="page-head"/);
    assert.doesNotMatch(playArenaSetupHtml, /battle-mode-tabs/);
    assert.doesNotMatch(playArenaSetupHtml, /play-topbar/);
    assert.doesNotMatch(playArenaSetupHtml, /play-prompt-strip/);
    assert.doesNotMatch(playArenaSetupHtml, /\[object Object\]/);

    autoSetupPlayer(liveSession);
    confirmPlayerSetup(liveSession);
    const playArenaTurnHtml = renderBattle();
    assert.match(playArenaTurnHtml, /class="panel play-left-rail"/);
    assert.match(playArenaTurnHtml, /id="play-inspector-body"/);
    assert.match(playArenaTurnHtml, /class="play-desktop-cmds"/);
    assert.match(playArenaTurnHtml, /class="play-rail-hud"/);
    assert.match(playArenaTurnHtml, /class="play-rail-medallions"/);
    assert.match(playArenaTurnHtml, /class="ptcgp-pip-ball" src="assets\/energy\/trainer\.png"/);
    assert.match(playArenaTurnHtml, /class="ptcgp-hud-sprites poke-sprites"/);
    assert.match(playArenaTurnHtml, /shape-rendering="crispEdges"/);
    assert.match(playArenaTurnHtml, /data-card-id="/);
    assert.match(playArenaTurnHtml, /class="ptcgp-opp-ez"[^>]*data-energy-type="[a-z]+"/);
    assert.match(playArenaTurnHtml, /class="play-energy-zone ptcgp-ez"[^>]*data-energy-type="[a-z]+"/);
    assert.match(playArenaTurnHtml, /play-energy-zone/);
    assert.match(playArenaTurnHtml, /首回合先攻不可附能/);
    assert.match(playArenaTurnHtml, /<span class="px-caret" aria-hidden="true">▶<\/span>結束回合/);
    assert.match(playArenaTurnHtml, /play-log-list/);
    assert.match(playArenaTurnHtml, /ptcgp-hud-tab/);
    assert.doesNotMatch(playArenaTurnHtml, /ptcgp-cmd-dock/);
    assert.doesNotMatch(playArenaTurnHtml, /ptcgp-stadium-empty/);
    assert.doesNotMatch(playArenaTurnHtml, /play-mini-info/);
    assert.doesNotMatch(playArenaTurnHtml, /\[object Object\]/);
    assert.doesNotMatch(playArenaTurnHtml, /<select\b/);

    uiState.battle.playInspectCardId = 'A1-185';
    const inspectorHtml = renderPlayInspectorBody();
    assert.match(inspectorHtml, /class="play-insp-head is-hero"/);
    assert.match(inspectorHtml, /class="play-insp-img"[^>]*high\.webp/);
    assert.match(inspectorHtml, /assets\/pokemon\/dragonite\.png/);
    assert.match(inspectorHtml, /class="play-insp-move is-attack"/);
    assert.match(inspectorHtml, /快龍/);
    assert.doesNotMatch(inspectorHtml, /<p\b/);
    uiState.battle.playInspectCardId = null;

    uiState.battle.playActiveMenu = true;
    const playArenaActiveMenuHtml = renderBattle();
    assert.match(playArenaActiveMenuHtml, /ptcgp-active-sheet/);
    assert.match(playArenaActiveMenuHtml, /play-atk-btn/);
    assert.doesNotMatch(playArenaActiveMenuHtml, /\[object Object\]/);
    uiState.battle.playActiveMenu = false;

    uiState.battle.playMenuOpen = true;
    const playArenaMenuHtml = renderBattle();
    assert.match(playArenaMenuHtml, /ptcgp-menu-pop/);
    assert.match(playArenaMenuHtml, /AI 提示/);
    uiState.battle.playMenuOpen = false;

    const abDeck = {
      id: 'ut-ability-deck',
      name: '特性測試牌組',
      energy: ['Water', 'Psychic'],
      cards: [
        { id: 'A4a-020', count: 2 },
        { id: 'A2b-035', count: 2 },
        { id: 'P-A-005', count: 2 },
        { id: 'P-A-007', count: 2 },
        { id: 'A1-225', count: 2 },
        { id: 'A1-211', count: 2 },
        { id: 'P-A-001', count: 2 },
        { id: 'A2-147', count: 2 },
        { id: 'A2-150', count: 2 },
        { id: 'A1-220', count: 2 }
      ]
    };
    const abilitySession = createPlaySession({
      playerDeck: abDeck,
      aiDeck: abDeck,
      firstPlayer: 0,
      playerWeights: v3.weights,
      aiWeights: v3.weights,
      cardById: state.cardsById,
      seed: 11
    });
    autoSetupPlayer(abilitySession);
    confirmPlayerSetup(abilitySession);
    abilitySession.board[0][0].energy = 2;
    abilitySession.board[0][0].ePack = 2;
    uiState.battle.playSession = abilitySession;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;

    const abilityTurnHtml = renderBattle();
    assert.match(abilityTurnHtml, /has-ability/);
    assert.match(abilityTurnHtml, /ptcgp-ability-pill"[^>]*><span class="px-caret" aria-hidden="true">▶<\/span>特性<\/button>/);
    assert.match(abilityTurnHtml, /play-desktop-abilities">[\s\S]*?><span class="px-caret" aria-hidden="true">▶<\/span>騎拉帝納ex · 破空吶喊<\/button>/);
    assert.doesNotMatch(abilityTurnHtml, /✦/);
    assert.match(abilityTurnHtml, /data-action="play-run-action" data-key="ab:0"/);
    assert.match(abilityTurnHtml, /data-action="play-run-action" data-key="ab:1"/);
    assert.match(abilityTurnHtml, /data-action="play-open-slot-menu" data-slot="0"/);
    assert.match(abilityTurnHtml, /data-action="play-open-slot-menu" data-slot="1"/);

    uiState.battle.playSelectedSlot = 1;
    const benchSheetHtml = renderBattle();
    const benchSheetSlice = benchSheetHtml.match(/<div class="ptcgp-active-sheet"[\s\S]*?<\/section>/)?.[0] || '';
    assert.match(benchSheetSlice, /ptcgp-active-sheet/);
    assert.match(benchSheetSlice, /play-ability-btn is-ready"[^>]*data-action="play-run-action" data-key="ab:1"[^>]*><span class="px-caret" aria-hidden="true">▶<\/span>特性：破空吶喊/);
    assert.match(benchSheetSlice, /撤退上場/);
    assert.match(benchSheetSlice, /查看詳情/);
    assert.doesNotMatch(benchSheetSlice, /play-atk-btn/);

    uiState.battle.playSelectedSlot = 0;
    const activeAbilitySheetHtml = renderBattle();
    const activeSheetSlice = activeAbilitySheetHtml.match(/<div class="ptcgp-active-sheet"[\s\S]*?<\/section>/)?.[0] || '';
    assert.match(activeSheetSlice, /ptcgp-active-sheet/);
    assert.match(activeSheetSlice, /play-ability-btn is-ready"[^>]*data-action="play-run-action" data-key="ab:0"[^>]*><span class="px-caret" aria-hidden="true">▶<\/span>特性：破空吶喊/);
    assert.match(activeSheetSlice, /play-atk-btn/);

    // Ready attack button shows SwSh pixel caret before .play-atk-name
    const prevTurn = abilitySession.turn;
    const prevEnergy = abilitySession.board[0][0].energy;
    const prevEpack = abilitySession.board[0][0].ePack;
    abilitySession.turn = 3;
    abilitySession.board[0][0].energy = 4;
    abilitySession.board[0][0].ePack = 4 << 16;
    const readyAtkHtml = renderBattle();
    assert.match(readyAtkHtml, /play-atk-btn is-ready"[\s\S]*?<span class="px-caret" aria-hidden="true">▶<\/span>\s*<strong class="play-atk-name">/);
    abilitySession.turn = prevTurn;
    abilitySession.board[0][0].energy = prevEnergy;
    abilitySession.board[0][0].ePack = prevEpack;

    // Finished result overlay & target banner must render INSIDE .ptcgp-mat and clamp points <= 3
    uiState.battle.playSelectedSlot = null;
    const prevPhase = abilitySession.phase;
    const prevWinner = abilitySession.winner;
    const prevPts = [...abilitySession.points];
    abilitySession.phase = 'finished';
    abilitySession.winner = 0;
    abilitySession.points = [5, 4];
    const finishedHtml = renderBattle();
    const matOpenIdx = finishedHtml.indexOf('<section class="ptcgp-mat play-board"');
    const overlayIdx = finishedHtml.indexOf('ptcgp-mat-overlay is-result');
    assert.ok(matOpenIdx > 0 && overlayIdx > matOpenIdx, '.ptcgp-mat-overlay.is-result must render inside .ptcgp-mat');
    assert.match(finishedHtml, /你獲勝了！（3 : 3/);
    assert.doesNotMatch(finishedHtml, /5 : 4/);
    abilitySession.phase = 'need_promote';
    const promoteHtml = renderBattle();
    assert.ok(promoteHtml.indexOf('ptcgp-mat-overlay is-banner') > promoteHtml.indexOf('<section class="ptcgp-mat play-board"'));

    abilitySession.phase = 'need_energy_pick';
    abilitySession.pendingEnergyPick = {
      sourceName: '鳳王ex',
      queue: [{ etype: 1, count: 1 }, { etype: 2, count: 1 }, { etype: 3, count: 1 }],
      options: [1, 2]
    };
    const energyPickHtml = renderBattle();
    assert.match(energyPickHtml, /選擇附能對象/);
    assert.match(energyPickHtml, /選擇附能/);
    assert.match(energyPickHtml, /ptcgp-mat-overlay is-banner/);
    assert.match(energyPickHtml, /ptcgp-banner-energy/);
    assert.match(energyPickHtml, /鳳王ex — 請點選寶可夢附著/);
    assert.match(energyPickHtml, /assets\/energy\/fire\.png/);
    assert.match(energyPickHtml, /剩餘 3 顆/);
    assert.match(energyPickHtml, /data-action="play-pick-energy" data-slot="1"/);
    assert.match(energyPickHtml, /data-action="play-pick-energy" data-slot="2"/);
    assert.doesNotMatch(energyPickHtml, /data-action="play-pick-energy" data-slot="0"/);
    abilitySession.pendingEnergyPick = null;

    // need_hand_pick: highlights eligible hand cards, disables drag, optional finish button
    const firstHandUid = abilitySession.hands[0][0]?.uid;
    abilitySession.phase = 'need_hand_pick';
    abilitySession.pendingHandPick = {
      kind: 'poke_comm',
      sourceName: '寶可夢通信',
      label: '「寶可夢通信」— 請從手牌選擇 1 張寶可夢卡',
      eligibleUids: [firstHandUid],
      remaining: 1,
      optional: true
    };
    const handPickHtml = renderBattle();
    assert.match(handPickHtml, /選擇手牌/);
    assert.match(handPickHtml, /is-hand-pick-target/);
    assert.match(handPickHtml, new RegExp(`data-action="play-pick-hand" data-uid="${firstHandUid}"`));
    assert.match(handPickHtml, /data-action="play-finish-hand-pick"/);
    assert.doesNotMatch(handPickHtml, /data-drag-kind="hand"/);
    abilitySession.pendingHandPick = null;

    // need_choice: renders cardId thumbnail, energyKey token, coin preview, and plain mode button inside .ptcgp-choice-card
    abilitySession.phase = 'need_choice';
    abilitySession.pendingChoice = {
      kind: 'multi_test',
      sourceName: '比克提尼',
      label: '是否發動「勝利之星」重擲硬幣？',
      coins: [true, false, false],
      options: [
        { id: 'c_card', label: '快龍', cardId: 'A1-185' },
        { id: 'c_energy', label: '水能量', energyKey: 'water' },
        { id: 'c_mode', label: '發動「勝利之星」重擲' }
      ]
    };
    const choiceHtml = renderBattle();
    assert.match(choiceHtml, /選擇效果/);
    assert.match(choiceHtml, /ptcgp-mat-overlay is-result is-choice/);
    assert.match(choiceHtml, /ptcgp-choice-card/);
    assert.match(choiceHtml, /ptcgp-choice-coins/);
    assert.match(choiceHtml, /ptcgp-coin is-heads"[^>]*aria-label="正面">正<\/span>/);
    assert.match(choiceHtml, /ptcgp-coin is-tails"[^>]*aria-label="反面">反<\/span>/);
    assert.match(choiceHtml, /ptcgp-choice-btn has-thumb"[^>]*data-action="play-pick-choice" data-choice-id="c_card"[^>]*data-card-id="A1-185"/);
    assert.match(choiceHtml, /class="ptcgp-choice-thumb"/);
    assert.match(choiceHtml, /data-action="play-pick-choice" data-choice-id="c_energy"[\s\S]*?assets\/energy\/water\.png/);
    assert.match(choiceHtml, /data-action="play-pick-choice" data-choice-id="c_mode"[\s\S]*?<span class="px-caret" aria-hidden="true">▶<\/span>\s*<span>發動「勝利之星」重擲<\/span>/);
    abilitySession.pendingChoice = null;

    // Coin flip theater banner (normal, rerollBy + prevFlips, and dismissed state)
    const prevLastCoin = abilitySession.lastCoinFlip;
    abilitySession.phase = 'player_turn';
    abilitySession.cur = 0;
    uiState.battle.playCoinDismissedId = null;
    abilitySession.lastCoinFlip = {
      id: 77,
      sourceName: '火焰鳥ex · 烈火之舞',
      flips: [true, true, false],
      rerollBy: '比克提尼',
      prevFlips: [false, false, true]
    };
    const coinBannerHtml = renderBattle();
    assert.match(coinBannerHtml, /class="ptcgp-coin-banner"[^>]*data-action="play-dismiss-coin"[^>]*data-coin-id="77"/);
    assert.match(coinBannerHtml, /火焰鳥ex · 烈火之舞/);
    assert.match(coinBannerHtml, /class="ptcgp-coin-sum">2\/3 正面<\/span>/);
    assert.match(coinBannerHtml, /class="ptcgp-coin-reroll-tag">比克提尼重擲<\/span>/);
    assert.match(coinBannerHtml, /class="ptcgp-coin-prev"/);
    assert.match(coinBannerHtml, /class="ptcgp-coin-row"/);
    uiState.battle.playCoinDismissedId = 77;
    const coinDismissedHtml = renderBattle();
    assert.doesNotMatch(coinDismissedHtml, /class="ptcgp-coin-banner"/);
    uiState.battle.playCoinDismissedId = null;
    abilitySession.lastCoinFlip = prevLastCoin;

    // need_slot_pick: marks eligible board slots with play-pick-slot and optional skip button
    abilitySession.phase = 'need_slot_pick';
    abilitySession.pendingSlotPick = {
      kind: 'bench_snipe',
      sourceName: '招式效果',
      label: '請選擇對手備戰寶可夢',
      side: 1,
      options: [0],
      optional: true
    };
    const slotPickHtml = renderBattle();
    assert.match(slotPickHtml, /選擇目標/);
    assert.match(slotPickHtml, /data-action="play-pick-slot" data-side="1" data-slot="0"/);
    assert.match(slotPickHtml, /data-action="play-finish-slot-pick"/);
    abilitySession.pendingSlotPick = null;

    // Manual active stadium button
    const prevStadium = abilitySession.stadium;
    const prevStadiumName = abilitySession.stadiumName;
    const prevStadiumCardId = abilitySession.stadiumCardId;
    const prevStadiumUsed = abilitySession.stadiumUsedThisTurn;
    abilitySession.phase = 'player_turn';
    abilitySession.cur = 0;
    abilitySession.stadium = 9;
    abilitySession.stadiumName = '桌臺市';
    abilitySession.stadiumCardId = 'B2b-064';
    abilitySession.stadiumUsedThisTurn = false;
    const stadiumTurnHtml = renderBattle();
    assert.match(stadiumTurnHtml, /ptcgp-stadium-card/);
    if (getLegalActions(abilitySession, 0).some((a) => a.kind === 'use_stadium')) {
      assert.match(stadiumTurnHtml, /ptcgp-stadium-use-btn/);
      assert.match(stadiumTurnHtml, /發動場地/);
    } else {
      const viewsSrc = readFileSync(new URL('../public/app/views.mjs', import.meta.url), 'utf8');
      assert.match(viewsSrc, /ptcgp-stadium-use-btn[\s\S]*?發動場地/);
    }
    abilitySession.stadium = prevStadium;
    abilitySession.stadiumName = prevStadiumName;
    abilitySession.stadiumCardId = prevStadiumCardId;
    abilitySession.stadiumUsedThisTurn = prevStadiumUsed;

    abilitySession.phase = prevPhase;
    abilitySession.winner = prevWinner;
    abilitySession.points = prevPts;

    uiState.battle.playSelectedSlot = null;
    uiState.battle.playSession = liveSession;

    // 3D Battlefield markup, standing front/back 3D figures, default swiss theme, status binding & 2D classic fallback
    assert.equal(prevPlay3DTheme, 'auto', 'Follow stadium cards by default');
    uiState.battle.play3DMode = true;
    const savedLiveStadium = liveSession.stadium;
    uiState.battle.play3DTheme = prevPlay3DTheme;
    liveSession.stadium = 0;
    assert.match(renderBattle(), /data-arena-theme="swiss"/, 'Default 3D arena theme must be swiss');
    liveSession.stadium = 15;
    assert.match(renderBattle(), /data-arena-theme="temple" data-venue="15"/);
    uiState.battle.play3DTheme = 'shore';
    assert.match(renderBattle(), /data-arena-theme="shore" data-venue="7"/);
    assert.equal(liveSession.stadium, 15, 'Changing scenery must not change the rules');
    liveSession.stadium = savedLiveStadium;
    uiState.battle.play3DTheme = 'invalid-fallback-test';
    const playArena3DHtml = renderBattle();
    assert.match(playArena3DHtml, /class="play-arena ptcgp-stage is-arena-3d"/);
    assert.match(playArena3DHtml, /data-arena-theme="swiss"/);
    assert.match(playArena3DHtml, /id="ptcgp-3d-env-canvas"/);
    assert.match(playArena3DHtml, /id="ptcgp-3d-models-canvas" class="ptcgp-3d-models-canvas"/);
    assert.match(playArena3DHtml, /id="ptcgp-3d-vfx-canvas"/);
    assert.match(playArena3DHtml, /data-glb-slug="[^"]+" data-glb-side="player" data-glb-role="active" data-glb-status=""/);
    assert.match(playArena3DHtml, /data-glb-slug="[^"]+" data-glb-side="ai" data-glb-role="active" data-glb-status=""/);
    assert.match(playArena3DHtml, /id="ptcgp-drag-beam-svg" class="ptcgp-drag-beam is-stage-beam"/);
    assert.equal((playArena3DHtml.match(/id="ptcgp-drag-beam-svg"/g) || []).length, 1, '3D arena must keep exactly one drag beam SVG');
    assert.match(playArena3DHtml, /ptcgp-3d-topbar/);
    assert.match(playArena3DHtml, /data-action="play-toggle-3d"/);
    assert.match(playArena3DHtml, /data-action="play-set-3d-theme" data-theme="swiss"[^>]*>瑞士球場/);
    assert.match(playArena3DHtml, /data-action="play-set-3d-theme" data-theme="park"[^>]*>精靈公園/);
    assert.match(playArena3DHtml, /data-action="play-set-3d-theme" data-theme="rock"[^>]*>搖滾舞台/);
    assert.match(playArena3DHtml, /data-action="play-set-3d-theme" data-theme="lab"[^>]*>天文基地/);
    assert.doesNotMatch(playArena3DHtml, /ptcgp-3d-standee|ptcgp-3d-img|play\.pokemonshowdown\.com/);

    // Status bitmask -> data-glb-status binding for 3D skeletal status animations
    const prevP0Status = liveSession.board[0][0].status;
    const prevAiStatus = liveSession.board[1][0].status;
    liveSession.board[0][0].status = ST_SLEEP | ST_BURN;
    liveSession.board[1][0].status = ST_PARALYZE | ST_POISON | ST_CONFUSE;
    const playArenaStatusHtml = renderBattle();
    assert.match(playArenaStatusHtml, /data-glb-side="player" data-glb-role="active" data-glb-status="sleep,burn"/);
    assert.match(playArenaStatusHtml, /data-glb-side="ai" data-glb-role="active" data-glb-status="paralyze,poison,confuse"/);
    liveSession.board[0][0].status = prevP0Status;
    liveSession.board[1][0].status = prevAiStatus;

    uiState.battle.play3DTheme = 'rock';
    const playArenaRockHtml = renderBattle();
    assert.match(playArenaRockHtml, /data-arena-theme="rock"/);
    assert.match(playArenaRockHtml, /ptcgp-3d-btn ptcgp-3d-theme-btn is-active" type="button" data-action="play-set-3d-theme" data-theme="rock"/);

    uiState.battle.play3DMode = false;
    const playArena2DHtml = renderBattle();
    assert.doesNotMatch(playArena2DHtml, /is-arena-3d/);
    assert.doesNotMatch(playArena2DHtml, /id="ptcgp-3d-env-canvas"/);
    assert.doesNotMatch(playArena2DHtml, /id="ptcgp-3d-models-canvas"/);
    assert.doesNotMatch(playArena2DHtml, /id="ptcgp-3d-vfx-canvas"/);
    assert.doesNotMatch(playArena2DHtml, /data-glb-slug=/);
    assert.match(playArena2DHtml, /id="ptcgp-drag-beam-svg" class="ptcgp-drag-beam"/);
    assert.equal((playArena2DHtml.match(/id="ptcgp-drag-beam-svg"/g) || []).length, 1, '2D arena must keep exactly one drag beam SVG');
    assert.match(playArena2DHtml, /data-action="play-toggle-3d">3D 戰場<\/button>/);
    uiState.battle.play3DMode = true;
    uiState.battle.play3DTheme = 'swiss';

    assert.match(buildPlayDiscardModal(0, liveSession), /棄牌區/);
    assert.doesNotMatch(buildPlayDiscardModal(0, liveSession), /\[object Object\]/);

    assert.match(renderDecks(), /data-action="deck-to-play"/);

    const pageHtmls = [
      ['#home', renderHome()],
      ['#catalog', catalogPokeHtml],
      ['#decks', renderDecks()],
      ['#meta', renderMeta()],
      ['#battle(meta)', battleMetaHtml],
      ['#battle(duel)', battleDuelHtml],
      ['#battle(play-setup)', playSetupTrainedHtml],
      ['#battle(play-arena)', playArenaTurnHtml],
      ['#battle(play-active-sheet)', playArenaActiveMenuHtml],
      ['#battle(play-menu)', playArenaMenuHtml],
      ['#battle(play-ability-turn)', abilityTurnHtml],
      ['#battle(play-bench-sheet)', benchSheetHtml],
      ['#battle(play-active-ability-sheet)', activeAbilitySheetHtml],
      ['#battle(play-inspector)', inspectorHtml],
      ['#battle(play-finished)', finishedHtml],
      ['#battle(play-hand-pick)', handPickHtml],
      ['#battle(play-choice)', choiceHtml],
      ['#battle(play-coin-banner)', coinBannerHtml],
      ['#battle(play-slot-pick)', slotPickHtml],
      ['#battle(play-stadium)', stadiumTurnHtml],
      ['#battle(play-3d)', playArena3DHtml],
      ['#battle(play-2d)', playArena2DHtml],
      ['cardDetailModal(pokemon)', magbyHtml],
      ['customDuelReport', sampleCustomDuelReport],
      ['#sources', renderSources()],
      ['collectionToolsModal', buildCollectionToolsModal()],
      ['accountModal', buildAccountModal()],
      ['qrImportModal', buildQrImportModal()],
      ['qrExportModal', buildQrExportModal(dualDeck, { svg: '<svg/>', payload: 'x' })],
      ['deckOptimizerModal', renderDeckOptimizerModal({ deck: dualDeck, selectedCardId: null, running: false, result: null })]
    ];
    const forbiddenExplanatory = [
      /hero-sub/,
      /<div class="page-head">(?:(?!<\/div>)[\s\S])*?<p\b/,
      /<a class="entry-card[^"]*"(?:(?!<\/a>)[\s\S])*?<p\b/,
      /opt-intro/,
      /opt-footnote/,
      /Pokémon TCG Pocket 繁中卡牌圖鑑、牌組陳列與賽事環境工具/,
      /支援簡繁名稱檢索與即時草稿編輯/,
      /支援 5×4 完整陳列預覽與對戰測試/,
      /支援與目前賽事前十牌組進行批次對戰測試/,
      /支援簡繁名稱、卡號與招式效果檢索/,
      /讓你自己的兩副牌組直接互打/,
      /測試牌組對陣當前環境前十熱門牌組的實戰勝率與對局詳情/,
      /非官方玩家工具，站內收錄資料來源如下/,
      /點擊左側卡牌上的/,
      /請試著清空篩選條件/,
      /掃描《寶可夢卡牌 Pocket》遊戲內/,
      /先在圖鑑選好系列/,
      /對準下方圖碼即可直接匯入/,
      /AI 會自動替換並檢驗全卡庫/,
      /點擊任一格檢視回放/,
      /點擊右側任一格可直接查看該局完整中文回放/,
      /對戰時該招式將無法發動，請前往牌組區確認能量設定/
    ];
    for (const [label, html] of pageHtmls) {
      for (const rx of forbiddenExplanatory) {
        assert.doesNotMatch(html, rx, `Explanatory blurb ${rx} must not appear in ${label}`);
      }
      assert.doesNotMatch(html, /WebGPU|WASM|CEM|Worker|先驗|信賴區間|DeckGym|FastSim|blackwell|22\s*維/, `Technical jargon must not appear in ${label}`);
    }
  } finally {
    state.cards = prevCards;
    state.cardsById = prevById;
    state.cardsMissing = prevCardsMissing;
    state.decks = prevDecks;
    state.selectedDeckId = prevSelectedDeckId;
    state.meta = prevMeta;
    state.modelManifest = prevModelManifest;
    state.fastSimFn = prevFastSim;
    state.engineReady = prevEngineReady;
    uiState.battle.tab = 'meta';
    uiState.battle.duelModelId = prevDuelModelId;
    uiState.battle.duelResult = prevDuelResult;
    uiState.battle.playPlayerDeckId = prevPlayPlayerDeckId;
    uiState.battle.playAiDeckKey = prevPlayAiDeckKey;
    uiState.battle.playStrategies = prevPlayStrategies;
    uiState.battle.playSession = prevPlaySession;
    uiState.battle.playActiveMenu = prevPlayActiveMenu;
    uiState.battle.playSelectedSlot = prevPlaySelectedSlot;
    uiState.battle.playInspectCardId = prevPlayInspectCardId;
    uiState.battle.playCoinDismissedId = prevPlayCoinDismissedId;
    uiState.battle.play3DMode = prevPlay3DMode;
    uiState.battle.play3DTheme = prevPlay3DTheme;
    uiState.battle.playModal3DView = prevPlayModal3DView;
    uiState.battle.playMenuOpen = prevPlayMenuOpen;
    uiState.battle.playShowDrawer = prevPlayShowDrawer;
    uiState.battle.playShowHint = prevPlayShowHint;
    uiState.battle.playPendingAction = prevPlayPendingAction;
    state.draft = prevDraft;
  }
});

test('legacy 3D files and external GIF/GLB URLs are completely purged from public runtime', () => {
  const removed = [
    '../public/app/legacy3d.mjs',
    '../public/data/pokemon-3d-models.json',
    '../public/assets/three-0.170.0/loaders/GLTFLoader.js',
    '../public/assets/three-0.170.0/loaders/DRACOLoader.js'
  ];
  for (const rel of removed) {
    assert.equal(existsSync(new URL(rel, import.meta.url)), false, `${rel} must be deleted`);
  }
  const appDirFiles = [
    'arena3d.mjs', 'battle.mjs', 'cardface.mjs', 'cloud-config.mjs', 'cloud.mjs',
    'core.mjs', 'data.mjs', 'deck-qr.mjs', 'fixture.mjs', 'icons.mjs',
    'main.mjs', 'play-engine.mjs', 'pokemon3d.mjs', 'site.css', 'storage.mjs', 'swiss-stadium.mjs', 'views.mjs',
    'venues.mjs', 'venue-mesh.mjs', 'venues-nature.mjs', 'venues-heritage.mjs', 'venues-fantasy.mjs'
  ].map((f) => `../public/app/${f}`).concat(['../public/index.html']);
  assert.ok(existsSync(new URL('../public/assets/arena-court.svg', import.meta.url)), 'arena-court.svg must exist');
  const forbidden = /play\.pokemonshowdown\.com|Pokemon-3D-api|pokemon-3d-models|ptcgp-3d-standee|renderPokemon3DFigure|DRACOLoader|GLTFLoader|legacy3d/i;
  for (const rel of appDirFiles) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(src, forbidden, `${rel} must not contain any legacy 3D URL or reference`);
  }
});

test('Mega Rayquaza excludes decorative ribbon bones from core rigRefSpan and renders grander than Entei/Gouging Fire', () => {
  const map = JSON.parse(readFileSync(new URL('../public/data/cobblemon-models.json', import.meta.url), 'utf8'));
  const dummyTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const DEC_RE = /(?:^|_)(?:ribbon|streamer|whisker|feeler|antenna|tendril|tassel|scarf|aura|halo|mane_trail|smoke)(?:$|_|\d)/i;

  const measure = (slug) => {
    const raw = JSON.parse(readFileSync(new URL(`../public/assets/cobblemon/${slug}.json`, import.meta.url), 'utf8'));
    const hM = map[slug]?.[1] ?? 1.2;
    const compiled = { geo: raw.geo, anims: compileAnims(raw.anims) };
    const rig = buildCobblemonRig(THREE, compiled, dummyTex, null, 1.48, 1, false);
    rig.root.rotation.set(0.23, Math.PI, 0);
    rig.root.updateMatrixWorld(true);
    const fullBox = new THREE.Box3().setFromObject(rig.root, true);
    const fullSz = new THREE.Vector3();
    fullBox.getSize(fullSz);

    const hidden = [];
    rig.root.traverse((obj) => {
      if (obj.name && DEC_RE.test(obj.name)) {
        hidden.push([obj, obj.visible]);
        obj.visible = false;
      }
    });
    const bodyBox = new THREE.Box3();
    rig.root.traverse((obj) => {
      if (obj.isMesh) {
        let p = obj;
        let vis = true;
        while (p) { if (!p.visible) { vis = false; break; } p = p.parent; }
        if (vis) bodyBox.expandByObject(obj);
      }
    });
    for (const [o, v] of hidden) o.visible = v;
    const bodySz = new THREE.Vector3();
    bodyBox.getSize(bodySz);

    const zoom = computeBattleWorldZoom({
      heightM: hM,
      slug,
      rigRefSpan: rig.rigRefSpan,
      poseWidth: fullSz.x,
      poseHeight: fullSz.y,
      hasDecorativeSpan: rig.hasDecorativeSpan,
      refCardH: 148,
      depthScale: 0.98,
      isCompactViewport: false,
      cssW: 1440,
      cssH: 900
    });
    return {
      rig,
      fullPxW: fullSz.x * zoom,
      fullPxH: fullSz.y * zoom,
      bodyPxW: bodySz.x * zoom,
      bodyPxH: bodySz.y * zoom
    };
  };

  const megaRay = measure('rayquaza-mega');
  const ray = measure('rayquaza');
  const gouging = measure('gouging-fire');
  const entei = measure('entei');
  const feebas = measure('feebas');

  assert.equal(megaRay.rig.hasDecorativeSpan, true, 'rayquaza-mega must detect decorative ribbon span');
  assert.ok(megaRay.rig.rigRefSpan < 1.70, `rayquaza-mega rigRefSpan expected < 1.70, got ${megaRay.rig.rigRefSpan}`);
  assert.ok(megaRay.bodyPxH >= 165, `rayquaza-mega core body height expected >= 165px, got ${megaRay.bodyPxH.toFixed(1)}`);
  assert.ok(megaRay.bodyPxH > gouging.bodyPxH, 'rayquaza-mega must stand taller than gouging-fire');
  assert.ok(megaRay.bodyPxH > entei.bodyPxH, 'rayquaza-mega must stand taller than entei');
  assert.ok(ray.bodyPxH >= 160, 'rayquaza core body must remain full giant height');
  assert.ok(feebas.fullPxW <= 55, `feebas width must remain small (got ${feebas.fullPxW.toFixed(1)}px)`);
});

test('Battlefield3DModels & KO/promote flow prevent faint and special-status bleed onto promoted AI pokemon', async () => {
  const { setCardMechanicsDb } = await import('../public/app/core.mjs');
  const {
    createPlaySession,
    confirmPlayerSetup,
    getLegalActions,
    applyPlayAction,
    ST_SLEEP,
    ST_BURN
  } = await import('../public/app/play-engine.mjs');

  const cards = JSON.parse(readFileSync(new URL('../public/data/cards.json', import.meta.url), 'utf8'));
  const mech = JSON.parse(readFileSync(new URL('../public/data/card-mechanics.json', import.meta.url), 'utf8'));
  const map = JSON.parse(readFileSync(new URL('../public/data/cobblemon-models.json', import.meta.url), 'utf8'));
  setCardMechanicsDb(mech);
  const byId = new Map(cards.map((c) => [c.id, c]));

  const makeSocket = ({ slug, uid, hp, side, role, status = '' }) => {
    const classes = new Set(['ptcgp-socket']);
    return {
      isConnected: true,
      dataset: { glbSlug: slug, glbUid: uid, glbHp: String(hp), glbSide: side, glbRole: role, glbStatus: status },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c)
      }
    };
  };

  let sockets = [];
  const models = new Battlefield3DModels(null, { querySelectorAll: () => sockets }, { cobblemonMap: map });
  models.bundle = { THREE };
  models.renderer = {};
  models.paused = true;
  models._loadSlotModel = () => {};

  const sOld = makeSocket({ slug: 'entei', uid: 'ai-entei-1', hp: 0, side: 'ai', role: 'active', status: 'sleep,burn' });
  sockets = [sOld];
  models.syncSlots();
  const entry = models.slots.get('ai:active');
  assert.ok(entry);
  entry.ready = true;
  entry.baseMat = { emissive: new THREE.Color(0.5, 0.2, 0.05) };
  entry.cobblemonAnim = { anims: { faint: { len: 1.0, tracks: [] } }, faintState: null, overlay: { clip: {} }, sleepTime: 2.5 };

  // Faint fired for old card lands cleanly
  models.triggerFaint('ai', 'active', 'ai-entei-1');
  assert.ok(entry.faintStartMs > 0 && entry.cobblemonAnim.faintState, 'triggerFaint should activate on matching KO card');

  // Same-species bench replacement promotes cleanly into ai:active with fresh uid and no status
  const sPromotedSameSpecies = makeSocket({ slug: 'entei', uid: 'ai-entei-2', hp: 140, side: 'ai', role: 'active', status: '' });
  sockets = [sPromotedSameSpecies];
  models.syncSlots();
  assert.equal(entry.uid, 'ai-entei-2');
  assert.equal(entry.statuses.size, 0, 'promoted replacement must clear inherited special statuses');
  assert.equal(entry.faintStartMs, 0, 'promoted replacement must reset faintStartMs');
  assert.equal(entry.cobblemonAnim.faintState, null, 'promoted replacement must clear faintState');
  assert.equal(entry.cobblemonAnim.overlay, null);
  assert.equal(entry.baseMat.emissive.r, 0);
  assert.equal(entry.baseMat.emissive.g, 0);
  assert.equal(entry.baseMat.emissive.b, 0);

  // Stale KO or alive HP guard must NOT re-trigger faint on the promoted replacement
  models.triggerFaint('ai', 'active', 'ai-entei-1');
  assert.equal(entry.faintStartMs, 0, 'stale KO event with old uid must be ignored');
  models.triggerFaint('ai', 'active', 'ai-entei-2');
  assert.equal(entry.faintStartMs, 0, 'alive socket with glbHp > 0 must reject triggerFaint');

  // Play engine KO->promote verification: KO emits victim uid, and promoted bench starts clean
  const enteiCard = byId.get('A4a-010') || cards.find((c) => c.type === 'pokemon' && /炎帝/.test(c.name) && c.stage === 'basic') || byId.get('A1-033');
  const attackerCard = byId.get('A1-033'); // 小火龍 Charmander: 1 Fire -> 30 dmg
  const nonMonPool = [];
  const seenNames = new Set();
  for (const c of cards) {
    if (c.type && c.type !== 'pokemon' && c.subtype !== 'fossil' && !seenNames.has(c.name)) {
      seenNames.add(c.name);
      nonMonPool.push(c);
      if (nonMonPool.length >= 9) break;
    }
  }
  const toEnergyCap = (t) => (t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : 'Fire');
  const build20 = (mon) => ({
    id: `ut-${mon.id}`,
    name: mon.name,
    energy: [toEnergyCap(mon.types?.[0] || 'fire')],
    cards: [{ id: mon.id, count: 2 }, ...nonMonPool.slice(0, 9).map((c) => ({ id: c.id, count: 2 }))]
  });
  const sess = createPlaySession({
    playerDeck: build20(attackerCard),
    aiDeck: build20(enteiCard),
    firstPlayer: 0,
    cardById: byId,
    autoSetup: true,
    seed: 7
  });
  confirmPlayerSetup(sess);
  sess.turn = 2;
  sess.phase = 'player_turn';
  sess.cur = 0;
  // Ensure player active can KO ai active and ai has a healthy bench backup
  sess.board[0][0].energy = 2;
  sess.board[0][0].ePack = 2 << 4; // 2 Fire energy (covers [R] cost = 30 dmg)
  const aiVictimUid = sess.board[1][0].card.uid;
  sess.board[1][0].hp = 10;
  sess.board[1][0].status = ST_SLEEP | ST_BURN;
  if (!sess.board[1][1].occ) {
    sess.board[1][1] = { ...sess.board[1][0], card: { ...sess.board[1][0].card, uid: `${aiVictimUid}-bench` }, hp: 140, status: 0 };
  } else {
    sess.board[1][1].status = 0;
    sess.board[1][1].hp = 140;
  }
  const legalAtk = getLegalActions(sess, 0).find((a) => a.kind === 'attack');
  assert.ok(legalAtk, 'player must have a legal attack to KO opponent active');
  const prevFxLen = sess.fxQueue.length;
  applyPlayAction(sess, 0, legalAtk);
  const newFx = sess.fxQueue.slice(prevFxLen);
  const koEv = newFx.find((e) => e.kind === 'ko' && e.side === 1 && e.slot === 0);
  assert.ok(koEv && koEv.uid === aiVictimUid, 'KO fx event must carry knocked-out victim card uid');
  assert.ok(sess.board[1][0].occ && sess.board[1][0].card.uid !== aiVictimUid, 'AI must have promoted bench pokemon');
  assert.equal(sess.board[1][0].status & (ST_SLEEP | ST_BURN), 0, 'promoted AI pokemon must start without old active statuses');
});
