import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildLegalReplacementCandidates,
  FULL_OPT_MODEL_PROFILE,
  GTG_FULL_OPT_MODEL_PROFILE,
  GTG_LITE_OPT_MODEL_PROFILE,
  listOptimizerModelOptions,
  LITE_OPT_MODEL_PROFILE,
  OPTIMIZER_MODEL_PROFILES,
  resolveOptimizerProfile,
  setCardMechanicsDb
} from '../public/app/core.mjs';
import {
  ensureCardCoverage,
  executeDeckCardOptimize,
  renderDeckOptimizerModal,
  resolveOpponentLineup
} from '../public/app/battle.mjs';
import { state } from '../public/app/data.mjs';
import { instantiateBattle } from '../public/battle/runtime.mjs';
import { instantiateFastSim } from '../public/battle/fastsim-runtime.mjs';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));

test('manifest.json optProfile, resolveOptimizerProfile, listOptimizerModelOptions, and pairwise synergy candidates', () => {
  const manifest = readJson('../public/battle/models/manifest.json');
  assert.equal(manifest.models.length, 4);

  const expectedIds = ['v3', 'lite-1m5q', 'gtg-elite-lite', 'gtg-full'];
  const expectedLabels = ['1B5M全量模型', '1M5Q轻量模型', 'GTG精英轻量模型', 'GTG全量模型'];
  assert.deepEqual(manifest.models.map((m) => m.id), expectedIds);
  assert.deepEqual(manifest.models.map((m) => m.label), expectedLabels);

  for (const entry of manifest.models) {
    assert.ok(entry.optProfile && typeof entry.optProfile === 'object', `${entry.id} must define optProfile`);
    assert.equal(entry.optProfile.modelId, entry.id);
    assert.equal(entry.optProfile.label, entry.label);
    const resolved = resolveOptimizerProfile(entry);
    assert.equal(resolved.modelId, entry.id);
    assert.equal(resolved.id, entry.optProfile.id);
    assert.equal(resolved.mode, entry.optProfile.mode);
    assert.equal(resolved.label, entry.label);
  }

  assert.equal(OPTIMIZER_MODEL_PROFILES.length, 4);
  assert.deepEqual(
    OPTIMIZER_MODEL_PROFILES.map((p) => p.modelId),
    expectedIds
  );

  // Null/undefined/empty string defaults strictly to '1m5q' (lite-1m5q)
  for (const emptyArg of [null, undefined, '', '   ', {}]) {
    const defProf = resolveOptimizerProfile(emptyArg);
    assert.equal(defProf.id, '1m5q');
    assert.equal(defProf.modelId, 'lite-1m5q');
    assert.equal(defProf.simGamesPerOppDesktop, 16);
    assert.equal(defProf.verifyGamesPerOppDesktop, 40);
  }

  // Resolve all 4 profiles by modelId, profileId, and Chinese label
  assert.deepEqual(resolveOptimizerProfile('v3'), FULL_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('1b5m'), FULL_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('1B5M全量模型'), FULL_OPT_MODEL_PROFILE);

  assert.deepEqual(resolveOptimizerProfile('lite-1m5q'), LITE_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('1m5q'), LITE_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('1M5Q轻量模型'), LITE_OPT_MODEL_PROFILE);

  assert.deepEqual(resolveOptimizerProfile('gtg-elite-lite'), GTG_LITE_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('gtg-lite'), GTG_LITE_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('GTG精英轻量模型'), GTG_LITE_OPT_MODEL_PROFILE);

  assert.deepEqual(resolveOptimizerProfile('gtg-full'), GTG_FULL_OPT_MODEL_PROFILE);
  assert.deepEqual(resolveOptimizerProfile('GTG全量模型'), GTG_FULL_OPT_MODEL_PROFILE);
  assert.equal(GTG_LITE_OPT_MODEL_PROFILE.convergenceTolerance, 0.001);
  assert.equal(GTG_FULL_OPT_MODEL_PROFILE.convergenceTolerance, 0.0001);
  assert.equal(GTG_FULL_OPT_MODEL_PROFILE.maxRounds, 24);
  assert.equal(FULL_OPT_MODEL_PROFILE.perCandidateAdapt, true);
  assert.equal(LITE_OPT_MODEL_PROFILE.perCandidateAdapt, false);

  // Dynamic custom entry derivation from manifest/simProfile + optProfile
  const customLite = resolveOptimizerProfile({
    id: 'custom-fast',
    label: '自訂輕量測試',
    simProfile: { id: 'custom-fast-sim', totalBatchGames: 5000, gamesPerOpponent: 500, exploreTotalGames: 1000000 },
    optProfile: { verifyGamesPerOppDesktop: 72 }
  });
  assert.equal(customLite.id, 'custom-fast-sim');
  assert.equal(customLite.modelId, 'custom-fast');
  assert.equal(customLite.mode, 'standard');
  assert.equal(customLite.label, '自訂輕量測試');
  assert.equal(customLite.perCandidateAdapt, false);
  assert.equal(customLite.verifyGamesPerOppDesktop, 72);

  const customGtg = resolveOptimizerProfile({
    id: 'custom-gtg-hq',
    label: '自訂高精博弈',
    simProfile: {
      id: 'custom-gtg-sim',
      mode: 'gtg',
      convergenceTolerance: 0.0002,
      maxRounds: 20,
      candidateCount: 36,
      roundGamesPerOpponent: 8000000,
      evalGamesPerOpponent: 250000
    }
  });
  assert.equal(customGtg.id, 'custom-gtg-sim');
  assert.equal(customGtg.modelId, 'custom-gtg-hq');
  assert.equal(customGtg.mode, 'gtg');
  assert.equal(customGtg.convergenceTolerance, 0.0002);
  assert.equal(customGtg.maxRounds, 20);
  assert.equal(customGtg.candidateCount, 36);
  assert.equal(customGtg.gtgRoundGamesGpu, GTG_FULL_OPT_MODEL_PROFILE.gtgRoundGamesGpu);

  // listOptimizerModelOptions works with both manifest and null fallback
  const optsFromManifest = listOptimizerModelOptions(manifest);
  const optsFallback = listOptimizerModelOptions(null);
  assert.equal(optsFromManifest.length, 4);
  assert.equal(optsFallback.length, 4);
  assert.deepEqual(optsFromManifest.map((o) => o.id), expectedIds);
  assert.deepEqual(optsFromManifest.map((o) => o.label), expectedLabels);
  assert.deepEqual(optsFallback.map((o) => o.id), expectedIds);
  assert.deepEqual(optsFallback.map((o) => o.label), expectedLabels);
  assert.deepEqual(optsFromManifest.map((o) => o.mode), ['standard', 'standard', 'gtg', 'gtg']);

  // Pairwise synergy delta integration and [-0.08, +0.08] clamping in buildLegalReplacementCandidates
  const cardsAll = readJson('../public/data/cards.json');
  const cardsById = new Map(cardsAll.map((c) => [c.id, c]));
  setCardMechanicsDb(readJson('../public/data/card-mechanics.json'));
  const metaTop = readJson('../public/data/meta.top.json');
  const sampleDeck = { id: 'pw-test', name: 'Test', ...metaTop.entries[0].representative };
  const targetId = sampleDeck.cards[0].id;
  const altCard = cardsAll.find((c) => c.id === 'P-A-001') || cardsAll.find((c) => c.type === 'trainer' && c.id !== targetId);
  const remainingId = sampleDeck.cards.find((c) => c.id !== targetId).id;

  // Construct synthetic pairwiseDb: group 0 = targetId, group 1 = remaining deck cards, group 2 = altCard
  // synNibble=15 -> delta = +0.035; synNibble=0 -> delta = -0.04; weighted across 19 remaining cards -> clamped within [-0.08, +0.08]
  const G = 3;
  const matrix = new Uint8Array((G * (G + 1)) / 2 * 2);
  const setPair = (u, v, wrByte, synNibble) => {
    const a = Math.min(u, v);
    const b = Math.max(u, v);
    const pIdx = a * G - ((a * (a - 1)) / 2) + (b - a);
    matrix[pIdx * 2] = wrByte;
    matrix[pIdx * 2 + 1] = ((synNibble & 0xf) << 4);
  };
  setPair(0, 1, 120, 0);  // negative synergy (-0.04 * ~1.0)
  setPair(1, 2, 160, 15); // positive synergy (+0.035 * ~1.0)

  const cardIdxById = new Map([[targetId, 0], [altCard.id, 2]]);
  const groupOf = new Uint16Array(sampleDeck.cards.length + 2);
  groupOf[0] = 0;
  groupOf[2] = 2;
  let nextIdx = 3;
  for (const item of sampleDeck.cards) {
    if (!cardIdxById.has(item.id)) {
      cardIdxById.set(item.id, nextIdx);
      groupOf[nextIdx] = 1;
      nextIdx++;
    }
  }
  const fakePairwiseDb = { functionalCards: G, functionalPairs: (G * (G + 1)) / 2, cardIdxById, groupOf, matrix };

  const prep = buildLegalReplacementCandidates({
    deck: sampleDeck,
    targetCardId: targetId,
    allCards: cardsAll,
    cardsById,
    collection: {},
    cardBonusById: { [altCard.id]: 0.1 },
    pairwiseDb: fakePairwiseDb
  });
  const origCand = prep.candidates.find((x) => x.isOriginal);
  const altCand = prep.candidates.find((x) => x.card.id === altCard.id);
  assert.ok(origCand && altCand);
  assert.ok(origCand.pairwiseDelta < 0 && origCand.pairwiseDelta >= -0.08, `Expected negative clamped pairwiseDelta, got ${origCand.pairwiseDelta}`);
  assert.ok(altCand.pairwiseDelta > 0 && altCand.pairwiseDelta <= 0.08, `Expected positive clamped pairwiseDelta, got ${altCand.pairwiseDelta}`);
  assert.ok(Math.abs(altCand.encoded.strategyBonus - (0.1 + altCand.pairwiseDelta)) < 1e-6);

  // Also test extreme clamping when remainingId has count=19 -> |delta*1| or scaled > 0.08
  const extremeDeck = { cards: [{ id: targetId, count: 1 }, { id: remainingId, count: 19 }], energy: sampleDeck.energy };
  const extPairwiseDb = {
    functionalCards: G,
    functionalPairs: (G * (G + 1)) / 2,
    cardIdxById: new Map([[targetId, 0], [remainingId, 1], [altCard.id, 2]]),
    groupOf: new Uint16Array([0, 1, 2]),
    matrix: (() => {
      const m = new Uint8Array(12);
      const put = (u, v, syn) => {
        const p = u * G - ((u * (u - 1)) / 2) + (v - u);
        m[p * 2] = 140;
        m[p * 2 + 1] = (syn & 0xf) << 4;
      };
      put(0, 1, 0);
      put(1, 2, 15);
      return m;
    })()
  };
  const extPrep = buildLegalReplacementCandidates({
    deck: extremeDeck,
    targetCardId: targetId,
    allCards: [cardsById.get(targetId), cardsById.get(remainingId), altCard],
    cardsById,
    pairwiseDb: extPairwiseDb
  });
  const extOrig = extPrep.candidates.find((x) => x.isOriginal);
  assert.ok(extOrig.pairwiseDelta >= -0.08 && extOrig.pairwiseDelta <= 0.08);
});

test('executeDeckCardOptimize executes real WASM (deckgym.wasm + fastsim.wasm) for all 4 models + __AUTO__', async (t) => {
  const cardsAll = readJson('../public/data/cards.json');
  const cardById = new Map(cardsAll.map((c) => [c.id, c]));
  setCardMechanicsDb(readJson('../public/data/card-mechanics.json'));
  const manifest = readJson('../public/battle/models/manifest.json');
  const v3 = readJson('../public/battle/models/v3.json');
  const lite = readJson('../public/battle/models/lite-1m5q.json');
  const gtgLite = readJson('../public/battle/models/gtg-elite-lite.json');
  const gtgFull = readJson('../public/battle/models/gtg-full.json');
  const top10Elite = readJson('../public/battle/models/top10-elite.json');
  const metaTop = readJson('../public/data/meta.top.json');

  const wasmBytes = (name) => readFileSync(new URL(`../public/battle/${name}.wasm`, import.meta.url));
  const wasmModule = await WebAssembly.compile(wasmBytes('deckgym'));
  const runtimeFn = await instantiateBattle(wasmModule);
  const fastSimFn = await instantiateFastSim(wasmBytes('fastsim'));

  const modelsById = new Map([
    ['v3', { ...manifest.models[0], weights: v3.weights }],
    ['lite-1m5q', { ...manifest.models[1], weights: lite.weights }],
    ['gtg-elite-lite', { ...manifest.models[2], weights: gtgLite.weights }],
    ['gtg-full', { ...manifest.models[3], weights: gtgFull.weights }]
  ]);

  const saved = { ...state };
  t.after(() => Object.assign(state, saved));
  Object.assign(state, {
    cards: cardsAll,
    cardsById: cardById,
    meta: metaTop,
    modelManifest: manifest,
    modelsById,
    modelInfo: modelsById.get('v3'),
    top10Elite,
    collection: {},
    cardPriors: null,
    strategyLexicon: null,
    pairwiseStrategies: null,
    engineReady: true,
    coverageMap: null,
    wasmModule,
    runtimeFn,
    fastSimFn,
    gpuSim: null
  });

  const coverage = ensureCardCoverage([...new Set(metaTop.entries.slice(0, 6).flatMap((e) => e.representative.cards.map((c) => c.id)))]);
  const { selected } = resolveOpponentLineup(metaTop, coverage);
  // Use 2 distinct opponents with different shares so weightedWinRate vs equal winRate is exercised
  const lineup2 = [selected[0], selected[5] || selected[1]];
  assert.equal(lineup2.length, 2);
  assert.notEqual(lineup2[0].entry.share, lineup2[1].entry.share);

  const deck = {
    id: 'opt-ut-deck',
    name: metaTop.entries[0].name,
    cards: structuredClone(metaTop.entries[0].representative.cards),
    energy: [...metaTop.entries[0].representative.energy]
  };
  const targetCardId = deck.cards[0].id;

  const assertCommonMetrics = (res, expectedModelId, expectedGamesPerOpp) => {
    assert.equal(res.modelId, expectedModelId);
    assert.ok(res.topList.length >= 2);
    assert.ok(res.baseline && res.best);
    for (const r of [res.baseline, ...res.topList]) {
      assert.equal(r.games, expectedGamesPerOpp * lineup2.length);
      assert.equal(r.wins + r.draws + r.losses, r.games, 'wins + draws + losses must equal games');
      const firstTot = (r.firstWins || 0) + (r.firstDraws || 0) + (r.firstLosses || 0);
      const secondTot = (r.secondWins || 0) + (r.secondDraws || 0) + (r.secondLosses || 0);
      assert.equal(firstTot + secondTot, r.games, 'first-seat + second-seat counts must sum to games');
      assert.ok(firstTot > 0 && secondTot > 0, 'both first and second seats must be simulated');
      assert.ok(Math.abs(r.firstWinRate - (r.firstWins / firstTot)) < 1e-9);
      assert.ok(Math.abs(r.secondWinRate - (r.secondWins / secondTot)) < 1e-9);
      assert.ok(Math.abs(r.winRate - (r.wins / r.games)) < 1e-9);
      // Verify exact weightedWinRate calculation against lineup shares
      let shareSum = 0;
      let wSum = 0;
      for (const opp of lineup2) {
        const rec = r.byOpponent?.[opp.entry.id];
        assert.ok(rec && rec.games === expectedGamesPerOpp);
        assert.equal(rec.wins + rec.draws + rec.losses, rec.games);
        shareSum += opp.entry.share;
        wSum += (rec.wins / rec.games) * opp.entry.share;
      }
      assert.ok(Math.abs(r.weightedWinRate - (wSum / shareSum)) < 1e-9);
    }
  };

  // 1. lite-1m5q (standard single-explore + merged S2+S3 = 2 + 2 = 4 games/opp)
  const liteStages = new Set();
  const liteRes = await executeDeckCardOptimize({
    deck,
    targetCardId,
    lineup: lineup2,
    modelId: 'lite-1m5q',
    optOverrides: {
      screenGamesPerOpp: 2,
      poolSize: 4,
      adaptCandidates: 4,
      adaptGamesPerOpp: 16,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      verifyGamesPerOpp: 2
    },
    onProgress: (p) => liteStages.add(p.stage)
  });
  assert.ok(liteStages.has('screen') && liteStages.has('explore') && liteStages.has('sim') && liteStages.has('verify'));
  assert.equal(liteRes.totalGtgRounds, 0);
  assert.equal(liteRes.totalCatalogCount, cardsAll.length);
  assertCommonMetrics(liteRes, 'lite-1m5q', 4);

  // Use a representative 140-card pool (preserving all deck/lineup cards + trainers/pokemon) for the remaining 4 runs so the full suite completes <3s
  const mustIncludeIds = new Set([
    ...deck.cards.map((c) => c.id),
    ...lineup2.flatMap((o) => o.entry.representative.cards.map((c) => c.id)),
    'P-A-001', 'P-A-002', 'P-A-005', 'P-A-007', 'A1-225', 'A2-150', 'A1a-068'
  ]);
  const compactCards = cardsAll.filter((c) => mustIncludeIds.has(c.id));
  for (const c of cardsAll) {
    if (compactCards.length >= 140) break;
    if (!mustIncludeIds.has(c.id)) compactCards.push(c);
  }
  state.cards = compactCards;

  // 2. v3 (1B5M全量模型: perCandidateAdapt + pure S3 exact-rules shootout = 4 games/opp, no mixing of S2 counts)
  const v3ExploreDone = [];
  const v3Res = await executeDeckCardOptimize({
    deck,
    targetCardId,
    lineup: lineup2,
    modelId: 'v3',
    optOverrides: {
      screenGamesPerOpp: 2,
      poolSize: 4,
      adaptCandidates: 4,
      adaptGamesPerOpp: 16,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      verifyGamesPerOpp: 4
    },
    onProgress: (p) => { if (p.stage === 'explore') v3ExploreDone.push(`${p.done}/${p.total}`); }
  });
  assert.ok(v3ExploreDone.includes('1/1'), 'deck-level explore must run for v3');
  assert.ok(v3ExploreDone.includes('2/2'), 'per-finalist explore (1 orig + 1 finalist) must run for v3');
  assert.equal(v3Res.totalGtgRounds, 0);
  assertCommonMetrics(v3Res, 'v3', 4);

  // 3. gtg-elite-lite (mode: 'gtg', tol: 0.001, pure Stage 4 counts)
  const gtgLiteStages = new Set();
  const gtgLiteRes = await executeDeckCardOptimize({
    deck,
    targetCardId,
    lineup: lineup2,
    modelId: 'gtg-elite-lite',
    optOverrides: {
      screenGamesPerOpp: 2,
      poolSize: 4,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      gtgRoundGames: 20,
      gtgEvalGames: 20,
      candidateCount: 4,
      maxRounds: 2,
      verifyGamesPerOpp: 4
    },
    onProgress: (p) => gtgLiteStages.add(p.stage)
  });
  assert.ok(gtgLiteStages.has('gtg') && gtgLiteStages.has('verify'));
  assert.ok(gtgLiteRes.totalGtgRounds > 0, 'gtg-elite-lite must run > 0 GTG rounds');
  assert.equal(gtgLiteRes.best.gtgTolerance, 0.001);
  assert.ok(gtgLiteRes.best.gtgRounds > 0);
  assertCommonMetrics(gtgLiteRes, 'gtg-elite-lite', 4);

  // 4. gtg-full (mode: 'gtg', tol: 0.0001, pure Stage 4 counts)
  const gtgFullStages = new Set();
  const gtgFullRes = await executeDeckCardOptimize({
    deck,
    targetCardId,
    lineup: lineup2,
    modelId: 'gtg-full',
    optOverrides: {
      screenGamesPerOpp: 2,
      poolSize: 4,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      gtgRoundGames: 20,
      gtgEvalGames: 20,
      candidateCount: 4,
      maxRounds: 2,
      verifyGamesPerOpp: 6
    },
    onProgress: (p) => gtgFullStages.add(p.stage)
  });
  assert.ok(gtgFullStages.has('gtg') && gtgFullStages.has('verify'));
  assert.ok(gtgFullRes.totalGtgRounds > 0, 'gtg-full must run > 0 GTG rounds');
  assert.equal(gtgFullRes.best.gtgTolerance, 0.0001);
  assert.ok(gtgFullRes.best.gtgRounds > 0);
  assertCommonMetrics(gtgFullRes, 'gtg-full', 6);

  // 5. targetCardId: '__AUTO__' scans all unique cards in deck and feeds picked card into optimize stages
  const autoProgress = [];
  const autoRes = await executeDeckCardOptimize({
    deck,
    targetCardId: '__AUTO__',
    lineup: lineup2,
    modelId: 'lite-1m5q',
    optOverrides: {
      autoGamesPerOpp: 2,
      screenGamesPerOpp: 2,
      poolSize: 4,
      adaptCandidates: 4,
      adaptGamesPerOpp: 16,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      verifyGamesPerOpp: 2
    },
    onProgress: (p) => { if (p.stage === 'auto') autoProgress.push(p); }
  });
  assert.equal(autoRes.requestedTargetCardId, '__AUTO__');
  assert.equal(autoRes.autoPickedFromAll, true);
  assert.ok(deck.cards.some((c) => c.id === autoRes.targetCardId), 'auto targetCardId must belong to deck');
  assert.ok(autoProgress.some((p) => p.done === deck.cards.length && p.total === deck.cards.length));
  assertCommonMetrics(autoRes, 'lite-1m5q', 4);

  // 6. Pure DeckGym path (verificationSim === null, C2-only cards -> no FastSim fallback, countOutcomesSlice exact)
  const c2Cards = cardsAll.filter((c) => c.set === 'C2');
  const pair = (nums) => nums.map((n) => ({ id: 'C2-' + String(n).padStart(3, '0'), count: 2 }));
  const c2Deck = { id: 'c2-water', name: 'C2 Water', cards: pair([17, 18, 19, 22, 25, 79, 83, 84, 87, 88]), energy: ['water'] };
  const c2Enemy = { id: 'c2-elec', cards: pair([29, 30, 31, 32, 33, 37, 84, 85, 87, 88]), energy: ['lightning'] };
  const c2Cov = ensureCardCoverage(c2Cards.map((c) => c.id));
  const c2Lineup = resolveOpponentLineup({ entries: [{ id: 'c2-elec', share: 0.2, representative: c2Enemy }] }, c2Cov).selected;
  state.cards = c2Cards;
  state.coverageMap = c2Cov;
  const c2Res = await executeDeckCardOptimize({
    deck: c2Deck,
    targetCardId: 'C2-084',
    lineup: c2Lineup,
    modelId: 'v3',
    optOverrides: {
      screenGamesPerOpp: 2,
      poolSize: 4,
      adaptCandidates: 4,
      adaptGamesPerOpp: 16,
      simGamesPerOpp: 2,
      finalistKeep: 1,
      verifyGamesPerOpp: 4
    }
  });
  for (const r of [c2Res.baseline, ...c2Res.topList]) {
    assert.equal(r.games, 4);
    assert.equal(r.wins + r.draws + r.losses, 4);
    assert.equal((r.firstWins + r.firstDraws + r.firstLosses), 2);
    assert.equal((r.secondWins + r.secondDraws + r.secondLosses), 2);
  }
});

test('renderDeckOptimizerModal, site.css, and main.mjs enforce 4-model switcher, __AUTO__, and clean Swiss UI', (t) => {
  const cardsAll = readJson('../public/data/cards.json');
  const cardById = new Map(cardsAll.map((c) => [c.id, c]));
  const manifest = readJson('../public/battle/models/manifest.json');
  const metaTop = readJson('../public/data/meta.top.json');

  const saved = { ...state };
  t.after(() => Object.assign(state, saved));
  Object.assign(state, {
    cards: cardsAll,
    cardsById: cardById,
    modelManifest: manifest,
    meta: metaTop
  });

  const deck = {
    id: 'ui-audit-deck',
    name: metaTop.entries[0].name,
    cards: metaTop.entries[0].representative.cards,
    energy: metaTop.entries[0].representative.energy
  };

  const allModels = ['1B5M全量模型', '1M5Q轻量模型', 'GTG精英轻量模型', 'GTG全量模型'];
  const forbiddenJargon = /(?:GPU|WebGPU|WASM|DeckGym|FastSim|Worker|CEM|C1-V3|先驗|詞條|信賴區間|基準參考|22\s*維)/i;
  const forbiddenStructure = /<select\b|backdrop-filter|opt-intro|opt-footnote/i;

  const assertCleanModal = (label, html) => {
    assert.doesNotMatch(html, forbiddenStructure, `${label} must not contain <select>, backdrop-filter, .opt-intro, or .opt-footnote`);
    assert.doesNotMatch(html, forbiddenJargon, `${label} must not expose forbidden technical jargon`);
    assert.doesNotMatch(html, /\[object Object\]/, `${label} must not leak [object Object]`);
  };

  // 1. Picker state (card selected & __AUTO__ selected)
  const pickerCardHtml = renderDeckOptimizerModal({
    deck,
    modelId: 'v3',
    selectedCardId: deck.cards[0].id,
    running: false,
    result: null
  });
  assertCleanModal('picker(card)', pickerCardHtml);
  for (const name of allModels) assert.ok(pickerCardHtml.includes(name), `picker must include ${name}`);
  for (const mid of ['v3', 'lite-1m5q', 'gtg-elite-lite', 'gtg-full']) {
    assert.match(pickerCardHtml, new RegExp(`data-action="select-optimize-model" data-model-id="${mid}"`));
  }
  assert.match(pickerCardHtml, /class="opt-model-bar"/);
  assert.match(pickerCardHtml, /class="opt-model-label">優化模式</);
  assert.match(pickerCardHtml, /data-action="select-optimize-card" data-card-id="__AUTO__"/);
  assert.match(pickerCardHtml, /class="opt-auto-tag">20張全檢</);
  assert.match(pickerCardHtml, /class="opt-auto-title">自動尋優全牌組</);

  const pickerAutoHtml = renderDeckOptimizerModal({
    deck,
    modelId: 'gtg-full',
    selectedCardId: '__AUTO__',
    running: false,
    result: null
  });
  assertCleanModal('picker(__AUTO__)', pickerAutoHtml);
  assert.match(pickerAutoHtml, /已選：<b>自動尋優全牌組<\/b>/);
  assert.match(pickerAutoHtml, /data-action="select-optimize-model" data-model-id="gtg-full" aria-pressed="true"/);
  assert.doesNotMatch(pickerAutoHtml, /data-action="start-deck-optimize"\s+disabled/);

  // 2. Running states across auto, screen, explore, gtg, verify (and sim)
  const runStages = [
    { stage: 'auto', done: 3, total: 13, modelLabel: '1M5Q轻量模型' },
    { stage: 'screen', done: 1200, total: 4200, modelLabel: '1B5M全量模型' },
    { stage: 'explore', done: 2, total: 6, modelLabel: '1B5M全量模型' },
    { stage: 'gtg', done: 4, total: 10, rounds: 18, modelLabel: 'GTG精英轻量模型' },
    { stage: 'verify', done: 5, total: 9, modelLabel: 'GTG全量模型' }
  ];
  for (const progress of runStages) {
    const html = renderDeckOptimizerModal({
      deck,
      modelId: 'gtg-full',
      selectedCardId: progress.stage === 'auto' ? '__AUTO__' : deck.cards[0].id,
      running: true,
      progress,
      result: null
    });
    assertCleanModal(`running(${progress.stage})`, html);
    assert.match(html, new RegExp(`<span class="opt-model-badge">${progress.modelLabel}</span>`));
    assert.match(html, /data-action="cancel-deck-optimize"/);
    if (progress.stage === 'gtg') {
      assert.match(html, /累計迭代 18 次/);
    }
  }

  // 3. Result state (same modelId -> no rerun button; switched modelId -> '以此模式重測' button appears)
  const origCard = cardById.get(deck.cards[0].id);
  const altCard = cardById.get(deck.cards[1].id);
  const mockResult = {
    deckId: deck.id,
    deckName: deck.name,
    targetCardId: origCard.id,
    modelId: 'gtg-elite-lite',
    optProfile: resolveOptimizerProfile('gtg-elite-lite'),
    origCard,
    totalGtgRounds: 24,
    baseline: {
      card: origCard,
      isOriginal: true,
      games: 600,
      wins: 312,
      draws: 12,
      losses: 276,
      winRate: 0.52,
      weightedWinRate: 0.54,
      firstWinRate: 0.57,
      secondWinRate: 0.47
    },
    best: {
      card: altCard,
      isOriginal: false,
      games: 600,
      wins: 342,
      draws: 12,
      losses: 246,
      winRate: 0.57,
      weightedWinRate: 0.592,
      firstWinRate: 0.62,
      secondWinRate: 0.52
    },
    topList: [
      {
        card: altCard,
        isOriginal: false,
        winRate: 0.57,
        weightedWinRate: 0.592
      },
      {
        card: origCard,
        isOriginal: true,
        winRate: 0.52,
        weightedWinRate: 0.54
      }
    ]
  };

  const resultSameModelHtml = renderDeckOptimizerModal({
    deck,
    modelId: 'gtg-elite-lite',
    selectedCardId: origCard.id,
    running: false,
    result: mockResult
  });
  assertCleanModal('result(same)', resultSameModelHtml);
  for (const name of allModels) assert.ok(resultSameModelHtml.includes(name));
  assert.doesNotMatch(resultSameModelHtml, /data-action="rerun-deck-optimize"/);
  assert.match(resultSameModelHtml, /class="opt-kpi-strip"/);
  assert.match(resultSameModelHtml, /class="opt-model-badge">GTG精英轻量模型</);
  assert.match(resultSameModelHtml, /綜合勝率<\/span><b>57\.0%<\/b>/);
  assert.match(resultSameModelHtml, /環境加權<\/span><b>59\.2%<\/b>/);
  assert.match(resultSameModelHtml, /先攻 62\.0% · 後攻 52\.0%/);
  assert.match(resultSameModelHtml, /共 600 局 · 迭代 24 次/);
  assert.match(resultSameModelHtml, /綜合 57\.0%/);
  assert.match(resultSameModelHtml, /加權 59\.2%/);

  const resultSwitchedModelHtml = renderDeckOptimizerModal({
    deck,
    modelId: 'gtg-full',
    selectedCardId: '__AUTO__',
    running: false,
    result: mockResult
  });
  assertCleanModal('result(switched)', resultSwitchedModelHtml);
  assert.match(resultSwitchedModelHtml, /data-action="rerun-deck-optimize">以此模式重測<\/button>/);

  // 4. Static CSS & main.mjs checks
  const siteCss = readFileSync(new URL('../public/app/site.css', import.meta.url), 'utf8');
  assert.doesNotMatch(siteCss, /backdrop-filter\s*:/i);
  assert.doesNotMatch(siteCss, /\.opt-intro\b|\.opt-footnote\b/);
  const opens = (siteCss.match(/\{/g) || []).length;
  const closes = (siteCss.match(/\}/g) || []).length;
  assert.equal(opens, closes, `site.css braces must balance (${opens} vs ${closes})`);
  for (const cls of ['.opt-model-bar', '.opt-model-label', '.opt-model-badge', '.opt-auto-card', '.opt-auto-tag', '.opt-auto-title', '.opt-kpi-strip', '.opt-kpi-chip']) {
    assert.ok(siteCss.includes(cls), `site.css must style ${cls}`);
  }

  const mainSrc = readFileSync(new URL('../public/app/main.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(mainSrc, /<select\b/i);
  for (const needle of [
    'uiState.battle.optModelId',
    "action === 'select-optimize-model'",
    "action === 'rerun-deck-optimize'",
    'runDeckOptimizerModal(',
    "opt.selectedCardId === '__AUTO__'",
    'opt.effectiveTargetCardId'
  ]) {
    assert.ok(mainSrc.includes(needle), `main.mjs must include ${needle}`);
  }
});
