import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildCardEffectIndex,
  computeCardEffectKey,
  getDeluxeParallelFoilIds,
  setCardMechanicsDb
} from '../public/app/core.mjs';
import { state } from '../public/app/data.mjs';
import {
  buildCardDetailModal,
  buildVariantPickerModal,
  filterCatalogCards,
  renderCatalogGridHtml,
  renderDraftPanel,
  uiState
} from '../public/app/views.mjs';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
setCardMechanicsDb(readJson('../public/data/card-mechanics.json'));
const cards = readJson('../public/data/cards.json');
const cardsById = new Map(cards.map((c) => [c.id, c]));
for (const c of cards) {
  c._search = `${c.id} ${c.name || ''} ${c.nameEn || ''} ${c.effect || ''}`.toLowerCase();
}

function withCatalogState(overrides, fn) {
  const prevCards = state.cards;
  const prevMap = state.cardsById;
  const prevIdx = state.effectIndex;
  const prevDraft = state.draft;
  const prevCol = state.collection;
  const prevFilter = { ...uiState.catalog };
  state.cards = cards;
  state.cardsById = cardsById;
  state.effectIndex = buildCardEffectIndex(cards);
  state.draft = overrides.draft ?? { id: 'd1', name: 'Test', cards: [], energy: ['grass'] };
  state.collection = overrides.collection ?? {};
  Object.assign(uiState.catalog, {
    q: '', set: '', kind: '', subtype: '', stage: '', rarity: '', type: '', owned: '',
    pokeInclude: [], pokeExclude: [], hpMin: '', hpMax: '', dmgMin: '', dmgMax: '', dmgCats: [],
    retreatMin: '', retreatMax: '', page: 1, perPage: 24,
    ...(overrides.filter || {})
  });
  try {
    return fn(state.effectIndex);
  } finally {
    state.cards = prevCards;
    state.cardsById = prevMap;
    state.effectIndex = prevIdx;
    state.draft = prevDraft;
    state.collection = prevCol;
    Object.assign(uiState.catalog, prevFilter);
  }
}

test('getDeluxeParallelFoilIds flags exactly all 139 A4b and 166 B4b metallic reverse-holos', () => {
  const foils = getDeluxeParallelFoilIds(cards);
  assert.equal(foils.size, 305);
  assert.equal(foils.has('A4b-002'), true);
  assert.equal(foils.has('A4b-321'), true);
  assert.equal(foils.has('A4b-353'), true);
  assert.equal(foils.has('B4b-237'), true);
  assert.equal(foils.has('B4b-402'), true);

  assert.equal(foils.has('A4b-001'), false);
  assert.equal(foils.has('A4b-320'), false);
  assert.equal(foils.has('B4b-001'), false);
  assert.equal(foils.has('B4b-236'), false);
  assert.equal(foils.has('B4b-403'), false);
  assert.equal(foils.has('A1a-006'), false);
  assert.equal(foils.has('A1a-070'), false);
});

test('buildCardEffectIndex deduplicates strictly by exact effect and keeps different same-name cards separate', () => {
  const idx = buildCardEffectIndex(cards);
  assert.equal(idx.foilIds.size, 305);
  assert.ok(idx.baseIdSet.size < cards.length - 1000, 'Expected substantial exact-effect deduplication');

  const s1 = cardsById.get('A1a-006'); // 君主蛇 密林霸主 HP 110
  const s1Art = cardsById.get('A1a-070'); // 君主蛇 密林霸主 HP 110 ☆
  const s1Reprint = cardsById.get('A4b-036'); // 君主蛇 密林霸主 HP 110 ◊◊◊
  const s1Foil = cardsById.get('A4b-037'); // metallic reverse-holo
  const s2 = cardsById.get('B4a-005'); // 君主蛇 皇家綻放 HP 100

  assert.equal(computeCardEffectKey(s1), computeCardEffectKey(s1Art));
  assert.equal(computeCardEffectKey(s1), computeCardEffectKey(s1Reprint));
  assert.notEqual(computeCardEffectKey(s1), computeCardEffectKey(s2));

  assert.equal(idx.baseIdSet.has('A1a-006'), true);
  assert.equal(idx.baseIdSet.has('A1a-070'), false);
  assert.equal(idx.baseIdSet.has('A4b-036'), false);
  assert.equal(idx.baseIdSet.has('A4b-037'), false);
  assert.equal(idx.baseIdSet.has('B4a-005'), true, 'Different-effect Serperior must remain its own catalog entry');

  const vars = idx.exactVariantsOf(s1).map((c) => c.id);
  assert.deepEqual(vars, ['A1a-006', 'A4b-036', 'A1a-070']);
  assert.equal(vars.includes(s1Foil.id), false);
  assert.equal(vars.includes(s2.id), false);

  const diff = idx.sameNameDiffEffectOf(s1).map((c) => c.id);
  assert.deepEqual(diff, ['B4a-005']);
});

test('filterCatalogCards hides EX-pack metallic foils everywhere and shows one base card per effect', () => {
  withCatalogState({ filter: { q: '大斗蓬' } }, () => {
    const res = filterCatalogCards();
    assert.equal(res.length, 1, 'Giant Cape should collapse to 1 base printing in default catalog');
    assert.notEqual(res[0].id, 'A4b-321');
    assert.equal(res[0].rarity, '◊◊');
  });

  withCatalogState({ filter: { set: 'A4b' } }, (idx) => {
    const res = filterCatalogCards();
    assert.ok(res.length > 0);
    assert.equal(res.some((c) => idx.foilIds.has(c.id)), false);
    assert.equal(res.some((c) => c.id === 'A4b-320'), true);
    assert.equal(res.some((c) => c.id === 'A4b-321'), false);
  });

  withCatalogState({ filter: { set: 'B4b' } }, (idx) => {
    const res = filterCatalogCards();
    assert.ok(res.length > 0);
    assert.equal(res.some((c) => idx.foilIds.has(c.id)), false);
    assert.equal(res.some((c) => c.id === 'B4b-237'), false);
    assert.equal(res.some((c) => c.id === 'B4b-402'), false);
    assert.equal(res.some((c) => c.id === 'B4b-403'), true);
  });

  withCatalogState({ filter: { q: 'A4b-321' } }, () => {
    assert.equal(filterCatalogCards().some((c) => c.id === 'A4b-321'), false);
  });

  withCatalogState({ filter: { q: '君主蛇' } }, () => {
    const ids = filterCatalogCards().map((c) => c.id).sort();
    assert.deepEqual(ids, ['A1a-006', 'B4a-005']);
  });

  withCatalogState({ filter: { rarity: '☆', q: '君主蛇' } }, () => {
    assert.deepEqual(filterCatalogCards().map((c) => c.id), ['A1a-070']);
  });
});

test('catalog grid, draft panel, variant picker, and detail modal support 1-click exact-effect upgrades', () => {
  withCatalogState({
    filter: { q: '君主蛇' },
    draft: { id: 'd1', name: '草稿', cards: [{ id: 'A1a-006', count: 1 }, { id: 'B4a-005', count: 1 }], energy: ['grass'] },
    collection: { 'A1a-070': 1 }
  }, () => {
    const gridHtml = renderCatalogGridHtml();
    assert.match(gridHtml, /data-action="pick-card-variant"/);
    assert.match(gridHtml, /換版/);
    assert.match(gridHtml, /組內 ×1/);

    const draftHtml = renderDraftPanel();
    assert.match(draftHtml, /class="draft-swap-btn"[^>]*data-id="A1a-006"[^>]*data-mode="swap-draft"/);
    assert.doesNotMatch(draftHtml, /class="draft-swap-btn"[^>]*data-id="B4a-005"/);

    const pickerHtml = buildVariantPickerModal(cardsById.get('A1a-006'), 'swap-draft');
    assert.match(pickerHtml, /data-to-id="A1a-006"[^>]*disabled/);
    assert.match(pickerHtml, /data-to-id="A1a-070"/);
    assert.match(pickerHtml, /data-to-id="A4b-036"/);
    assert.doesNotMatch(pickerHtml, /A4b-037/);
    assert.doesNotMatch(pickerHtml, /B4a-005/);

    const detailHtml = buildCardDetailModal(cardsById.get('A1a-006'));
    assert.match(detailHtml, /完全相同效果 · 切換版本/);
    assert.match(detailHtml, /同名不同效果/);
    assert.match(detailHtml, /data-to-id="A1a-070"/);
    assert.doesNotMatch(detailHtml, /A4b-037/);
  });

  // When draft holds the upgraded A1a-070, catalog tile displays A1a-070 directly
  withCatalogState({
    filter: { q: '君主蛇' },
    draft: { id: 'd1', name: '草稿', cards: [{ id: 'A1a-070', count: 1 }], energy: ['grass'] }
  }, () => {
    const gridHtml = renderCatalogGridHtml();
    assert.match(gridHtml, /data-card-id="A1a-070"/);
    assert.match(gridHtml, /data-card-id="B4a-005"/);
    assert.match(gridHtml, /<img class="cf-img" src="assets\/cards\/A1a\/070\.webp"/);
    assert.doesNotMatch(gridHtml, /cf-atlas-img/, 'Catalog grid must render crisp full local card images instead of 120x168 atlas cells');
  });
});

test('variant switcher CSS avoids backdrop-filter', () => {
  const css = readFileSync(new URL('../public/app/site.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css.slice(css.indexOf('.cf-ver-btn {'), css.indexOf('.cf-bar-hint {')), /backdrop-filter/i);
  assert.doesNotMatch(css.slice(css.indexOf('.variant-grid {'), css.indexOf('.rep-list,')), /backdrop-filter/i);
  assert.match(css, /\.cf-indeck,\s*\.cf-status\s*\{[^}]*white-space:\s*nowrap/s);
});
