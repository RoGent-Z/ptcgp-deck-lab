import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { resolveOpponentLineup } from "../public/app/battle.mjs";
import { instantiateBattle } from "../public/battle/runtime.mjs";
import { instantiateFastSim } from "../public/battle/fastsim-runtime.mjs";
import {
  buildExplorationCandidates,
  buildLegalReplacementCandidates,
  createEmptyExploreStats,
  encodeCardForFastSim,
  encodeDeckEnergyMask,
  getCardV3Template,
  matchDeckStrategies,
  mergeExploreChunkStats,
  replaceDeckCardOnce,
  setCardMechanicsDb,
  synthesizeWinningStrategyFromStats,
  validateDeck
} from "../public/app/core.mjs";

const wasm = new URL("../public/battle/deckgym.wasm", import.meta.url);
const weights = Array(22).fill(0);
const basic = {
  cards: ["001", "002", "003", "004", "005", "006", "007", "008", "009", "010"]
    .map(n => ({id: "A1-" + n, count: 2})),
  energy: ["Grass"]
};

test("engine validates unknown effects and rejects an illegal deck before play", async () => {
  const engine = await instantiateBattle(await readFile(wasm));
  assert.equal(engine({op: "coverage", ids: ["A1-001", "ZZ-999"]}).coverage["ZZ-999"], "Unknown card");
  assert.match(engine({op: "game", deck: {...basic, cards: []}, enemy: basic, weights, seed: 9, first: 0}).error, /20/);
});

test("seeded first and second seat games resolve by the rules and replay exactly", async () => {
  const engine = await instantiateBattle(await readFile(wasm));
  for (const first of [0, 1]) {
    const input = {op: "game", deck: basic, enemy: basic, weights, seed: 156, first, replay: true};
    const a = engine(input);
    assert.ifError(a.error ? Error(a.error) : null);
    assert.ok(["win", "loss", "draw"].includes(a.outcome));
    assert.equal(a.first, first);
    assert.equal(a.replay.find(s => s.turn === 1).actor, first);
    assert.deepEqual(engine(input), a);
  }
});

test("deployed models (1B5M全量模型, 1M5Q轻量模型, GTG精英轻量模型, GTG全量模型), top10 100M-league elite strategies, 10.48M strategy lexicon, and WASM engines execute deterministically", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/battle/models/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.defaultModelId, "v3");
  assert.equal(manifest.mobileDefaultModelId, "lite-1m5q");
  assert.equal(manifest.models.length, 4, "1B5M全量模型, 1M5Q轻量模型, GTG精英轻量模型, and GTG全量模型 should exist");
  assert.equal(manifest.models[0].id, "v3");
  assert.equal(manifest.models[0].label, "1B5M全量模型");
  assert.equal(manifest.models[0].simProfile.exploreTotalGames, 1000000000);
  assert.equal(manifest.models[0].simProfile.totalBatchGames, 5000000);
  assert.equal(manifest.models[1].id, "lite-1m5q");
  assert.equal(manifest.models[1].label, "1M5Q轻量模型");
  assert.equal(manifest.models[1].simProfile.exploreTotalGames, 1000000);
  assert.equal(manifest.models[1].simProfile.totalBatchGames, 5000);
  assert.equal(manifest.models[1].simProfile.gamesPerOpponent, 500);
  assert.equal(manifest.models[2].id, "gtg-elite-lite");
  assert.equal(manifest.models[2].label, "GTG精英轻量模型");
  assert.equal(manifest.models[2].simProfile.mode, "gtg");
  assert.equal(manifest.models[2].simProfile.roundGamesPerOpponent, 1000000);
  assert.equal(manifest.models[2].simProfile.convergenceTolerance, 0.001);
  assert.equal(manifest.models[3].id, "gtg-full");
  assert.equal(manifest.models[3].label, "GTG全量模型");
  assert.equal(manifest.models[3].simProfile.mode, "gtg");
  assert.equal(manifest.models[3].simProfile.roundGamesPerOpponent, 10000000);
  assert.equal(manifest.models[3].simProfile.evalGamesPerOpponent, 500000);
  assert.equal(manifest.models[3].simProfile.convergenceTolerance, 0.0001);
  assert.equal(manifest.models[3].simProfile.maxRounds, 24);
  assert.equal(manifest.models[3].simProfile.candidateCount, 40);
  assert.ok(manifest.strategyLexiconEntries >= 10000);
  assert.equal(manifest.top10GamesPerTeam, 10000000);
  assert.equal(manifest.top10TotalLeagueGames, 100000000);
  assert.equal(manifest.exploreTotalGames, 1000000000);
  assert.equal(manifest.gamesPerOpponent, 500000);
  assert.equal(manifest.totalBatchGames, 5000000);
  assert.equal(manifest.deepExploreGames, 1000000000);
  assert.equal(manifest.deepTestGamesPerOpponent, 5000000);

  // Ensure obsolete model files are removed
  for (const removed of ["v1.json", "v2.json", "baseline-v0.json", "current.json"]) {
    await assert.rejects(() => access(new URL(`../public/battle/models/${removed}`, import.meta.url)));
  }

  // Verify Top-10 100,000,000-game co-evolved elite strategies (10M games/team)
  const top10Elite = JSON.parse(await readFile(new URL("../public/battle/models/top10-elite.json", import.meta.url), "utf8"));
  assert.equal(top10Elite.gamesPerTeam, 10000000);
  assert.equal(top10Elite.totalLeagueGames, 100000000);
  const eliteEntries = Object.entries(top10Elite.teams || {});
  assert.equal(eliteEntries.length, 10);
  for (const [id, info] of eliteEntries) {
    assert.equal(info.gamesTrained, 10000000, `${id} expected 10M gamesTrained`);
    assert.equal(info.weights.length, 22, `${id} expected 22 weights`);
    const mirrorWr = info.vsMatrix?.[info.rank - 1];
    assert.ok(mirrorWr >= 0.45 && mirrorWr <= 0.55, `${id} mirror win rate ${mirrorWr} out of balanced range`);
  }

  // Verify 10.48M Strategy Lexicon (13,500 single/macro + 10,472,176 all-pairs 1,000-game tested)
  const lexIndex = JSON.parse(await readFile(new URL("../public/battle/strategies/index.json", import.meta.url), "utf8"));
  const lexDoc = JSON.parse(await readFile(new URL("../public/battle/strategies/lexicon.json", import.meta.url), "utf8"));
  assert.ok(lexIndex.totalEntries >= 10_000_000, `Expected >= 10,000,000 strategy entries, got ${lexIndex.totalEntries}`);
  assert.equal(lexDoc.entries.length, lexIndex.singleCardEntries);
  assert.equal(lexIndex.singleCardEntries + lexIndex.pairwiseEntries, lexIndex.totalEntries);
  assert.equal(lexIndex.cardsEvaluated, 4577);
  assert.ok(lexIndex.minGamesPerCard >= 1000);
  assert.equal(lexIndex.pairwiseGamesPerPair, 1000);
  const uniqIds = new Set(lexDoc.entries.map((r) => r[0]));
  assert.equal(uniqIds.size, lexDoc.entries.length);

  const v3 = JSON.parse(await readFile(new URL("../public/battle/models/v3.json", import.meta.url), "utf8"));
  const lite = JSON.parse(await readFile(new URL("../public/battle/models/lite-1m5q.json", import.meta.url), "utf8"));
  assert.equal(v3.weights.length, 22);
  assert.ok(v3.trainedGames >= 10_000_000, `Expected >= 10M trained games, got ${v3.trainedGames}`);
  assert.equal(v3.cardPoolEvaluated.totalDistinctCards, 4577);
  assert.ok(v3.cardPoolEvaluated.minGamesPerCard >= 1000);
  assert.equal(lite.name, "1M5Q轻量模型");
  assert.equal(lite.derivedFrom, "v3");
  assert.deepEqual(lite.weights, v3.weights);
  assert.equal(lite.simProfile.exploreTotalGames, 1000000);
  assert.equal(lite.simProfile.totalBatchGames, 5000);

  const priors = JSON.parse(await readFile(new URL("../public/battle/models/card-priors.json", import.meta.url), "utf8"));
  assert.equal(priors.totalCards, 4577);
  assert.equal(Object.keys(priors.byCardId).length, 4577);
  for (const [cid, info] of Object.entries(priors.byCardId)) {
    assert.ok(info.g >= 1000, `${cid} expected >= 1000 games, got ${info.g}`);
    assert.ok(info.ev >= 1000, `${cid} expected >= 1000 decisions, got ${info.ev}`);
  }

  // DeckGym ships a frozen card list. Replay its original C1 opponents from the V3 evaluation.
  const lineup = JSON.parse(await readFile(new URL("../reports/battle-ml-c1-v3/lineup.json", import.meta.url), "utf8"));
  assert.equal(lineup.source.season, "C1");
  const gymDecks = lineup.decks.slice(0, 10).map(({ id, cards, energy }) => ({ id, cards, energy }));
  assert.equal(gymDecks.length, 10);
  const [gymPlayer, gymOpponent] = gymDecks;
  const distinctIds = [...new Set(gymDecks.flatMap((e) => e.cards.map((c) => c.id)))];

  const engine = await instantiateBattle(await readFile(wasm));
  const cov = engine({ op: "coverage", ids: distinctIds });
  for (const id of distinctIds) {
    assert.equal(cov.coverage[id], "Fully implemented", id);
  }

  const batch = engine({
    op: "batch",
    games: gymDecks.slice(0, 4).map((opp, i) => ({
      op: "game",
      deck: gymPlayer,
      enemy: opp,
      weights: v3.weights,
      seed: 100 + i,
      first: i % 2,
      replay: false
    }))
  });
  assert.equal(batch.results.length, 4);
  for (const res of batch.results) {
    assert.ok(["win", "loss", "draw"].includes(res.outcome));
    assert.ok(Number.isInteger(res.turns) && res.turns > 0);
  }

  const fullFlow = engine({
    op: "game",
    deck: gymPlayer,
    enemy: gymOpponent,
    weights: v3.weights,
    seed: 2026,
    first: 0,
    replay: true
  });
  assert.ok(Array.isArray(fullFlow.replay) && fullFlow.replay.length > 0);
  assert.ok(Array.isArray(fullFlow.replay[0].board) && fullFlow.replay[0].board.length === 2);

  // Verify Stage 1 explore_chunk -> winning strategy synthesis -> Stage 2 test_chunk & exact replay seed parity
  const cands = buildExplorationCandidates(v3.weights, "engine-test-100k", 20);
  const expChunk = engine({
    op: "explore_chunk",
    deck: gymPlayer,
    enemies: [gymOpponent],
    candidates: cands,
    enemy_weights: v3.weights,
    seed_prefix: "ut-exp",
    games_per_opponent: 10000,
    start_game: 0,
    count: 40
  });
  assert.equal(expChunk.completed, 40);
  assert.equal(expChunk.wins + expChunk.draws + expChunk.losses, 40);
  assert.equal(expChunk.byCandidate.length, 20);

  const acc = createEmptyExploreStats([gymOpponent.id], 20);
  mergeExploreChunkStats(acc, expChunk);
  const strategy = synthesizeWinningStrategyFromStats(acc, v3.weights, cands);
  assert.equal(strategy.weights.length, 22);

  const testChunk = engine({
    op: "test_chunk",
    deck: gymPlayer,
    enemy: gymOpponent,
    opponent_id: gymOpponent.id,
    weights: strategy.weights,
    enemy_weights: v3.weights,
    seed_prefix: "ut-test",
    start_idx: 0,
    count: 10,
    total_per_opp: 500
  });
  assert.equal(testChunk.outcomes.length, 10);
  assert.equal(testChunk.turns.length, 10);

  // Confirm seed parity between test_chunk game #0 and replay:true game #0
  const fnv1a32 = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  };
  const replay0 = engine({
    op: "game",
    deck: gymPlayer,
    enemy: gymOpponent,
    weights: strategy.weights,
    enemy_weights: v3.weights,
    seed: fnv1a32(`ut-test:${gymOpponent.id}:0`),
    first: 0,
    replay: true
  });
  const expectedChar = replay0.outcome === "win" ? "W" : replay0.outcome === "loss" ? "L" : "D";
  assert.equal(testChunk.outcomes[0], expectedChar);
  assert.ok(Array.isArray(replay0.replay) && replay0.replay.length > 0);

  // Verify FastSim WASM (10M explore + 50k test engine) + 13,500 Strategy Lexicon integration + Exact-Mechanics v3 DB
  const cardMechanicsV3 = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(cardMechanicsV3);
  const cardsAll = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cardsAll.map((c) => [c.id, c]));
  // Exercise the current top ten through the same coverage gate as the desktop app.
  const metaTop = JSON.parse(await readFile(new URL("../public/data/meta.top.json", import.meta.url), "utf8"));
  const top10 = metaTop.entries.slice(0, 10);
  assert.equal(top10.length, 10);
  const currentIds = [...new Set(top10.flatMap(e => e.representative.cards.map(c => c.id)))];
  const { coverage } = engine({ op: "coverage", ids: currentIds });
  for (const id of currentIds) {
    assert.ok(coverage[id], id);
    assert.equal(getCardV3Template(id)?.length, 26, id);
  }
  for (const e of top10) assert.deepEqual(validateDeck(e.representative, cardById), [], e.id);
  const { selected, skipped } = resolveOpponentLineup(metaTop, coverage);
  assert.deepEqual(skipped, []);
  assert.deepEqual(selected.map(o => o.entry.id), top10.map(e => e.id));
  const matched = matchDeckStrategies(top10[0].representative, selected, lexDoc, v3.weights);
  assert.ok(matched.matchedCount >= 100, `Expected >= 100 matched strategies, got ${matched.matchedCount}`);
  const expand = (rep, bonusMap = {}) => {
    const out = [];
    for (const c of rep.cards) {
      const enc = encodeCardForFastSim(cardById.get(c.id), bonusMap[c.id] || 0);
      for (let k = 0; k < c.count; k++) out.push(enc);
    }
    return out;
  };
  const fastSim = await instantiateFastSim(await readFile(new URL("../public/battle/fastsim.wasm", import.meta.url)));
  const cands40 = buildExplorationCandidates(matched.lexiconSeedWeights, "ut-fast1b", 40);
  const opp1EliteW = top10Elite.teams[top10[1].id]?.weights || v3.weights;
  const fExp = fastSim({
    op: "explore_10m_chunk",
    deck: expand(top10[0].representative, matched.cardBonusById),
    enemies: [{ id: top10[1].id, cards: expand(top10[1].representative) }],
    candidates: cands40,
    enemy_weights: opp1EliteW,
    enemy_weights_list: [opp1EliteW],
    games_per_opponent: 100000000,
    start_game: 0,
    count: 2000,
    seed_base: 42
  });
  assert.equal(fExp.completed, 2000);
  assert.equal(fExp.wins + fExp.draws + fExp.losses, 2000);
  const fAcc = createEmptyExploreStats([top10[1].id], 40);
  mergeExploreChunkStats(fAcc, fExp);
  const fStrat = synthesizeWinningStrategyFromStats(fAcc, v3.weights, cands40);
  const fTest = fastSim({
    op: "test_50k_chunk",
    deck: expand(top10[0].representative, matched.cardBonusById),
    enemy: expand(top10[1].representative),
    opponent_id: top10[1].id,
    weights: fStrat.weights,
    enemy_weights: opp1EliteW,
    start_idx: 0,
    count: 1000,
    total_per_opp: 500000,
    seed_base: 99
  });
  assert.equal(fTest.completed, 1000);
  assert.equal(fTest.outcomes.length, 1000);
  assert.equal(fTest.wins + fTest.draws + fTest.losses, 1000);

  // Strict 100-game dot-to-replay parity test (first seat 0..49 + second seat 250000..250049)
  const fTestSecond = fastSim({
    op: "test_50k_chunk",
    deck: expand(top10[0].representative, matched.cardBonusById),
    enemy: expand(top10[1].representative),
    opponent_id: top10[1].id,
    weights: fStrat.weights,
    enemy_weights: opp1EliteW,
    start_idx: 250000,
    count: 50,
    total_per_opp: 500000,
    seed_base: 99
  });
  for (let i = 0; i < 50; i++) {
    const r1 = fastSim({
      op: "replay_game",
      deck: expand(top10[0].representative, matched.cardBonusById),
      enemy: expand(top10[1].representative),
      weights: fStrat.weights,
      enemy_weights: opp1EliteW,
      game_idx: i,
      total_per_opp: 500000,
      seed_base: 99
    });
    const exp1 = fTest.outcomes[i] === 1 ? "win" : fTest.outcomes[i] === 0 ? "loss" : "draw";
    assert.equal(r1.outcome, exp1, `First-seat game #${i} outcome mismatch`);
    assert.equal(r1.turns, fTest.turns[i], `First-seat game #${i} turns mismatch`);
    assert.equal(r1.first, 0);
    assert.ok(r1.steps.length > 0);

    const r2 = fastSim({
      op: "replay_game",
      deck: expand(top10[0].representative, matched.cardBonusById),
      enemy: expand(top10[1].representative),
      weights: fStrat.weights,
      enemy_weights: opp1EliteW,
      game_idx: 250000 + i,
      total_per_opp: 500000,
      seed_base: 99
    });
    const exp2 = fTestSecond.outcomes[i] === 1 ? "win" : fTestSecond.outcomes[i] === 0 ? "loss" : "draw";
    assert.equal(r2.outcome, exp2, `Second-seat game #${250000 + i} outcome mismatch`);
    assert.equal(r2.turns, fTestSecond.turns[i], `Second-seat game #${250000 + i} turns mismatch`);
    assert.equal(r2.first, 1);
    assert.ok(r2.steps.length > 0);
  }

  // Verify pure-Chinese replay action & card name translation (zero English action/name/HP leaks)
  const { translateActionLabel, translateEnCardName } = await import("../public/app/battle.mjs");
  const sampleActions = [
    "EndTurn",
    "Place(Corphish, 0)",
    "Place(Darkrai, 0)",
    "Place(Eevee, 1)",
    "Place(Igglybuff, 2)",
    "Evolve(Mega Charizard Y ex, 0, from_deck: false)",
    "Play(A1 225 Sabrina)",
    "Play(P-A 005 Poké Ball)",
    'Attach("(1, Fire, 0)", true)',
    "AttachTool(0, Giant Cape)",
    "Attack(Crimson Dive)",
    "UseAbility(0)",
    "Retreat(1)",
    "Heal(0, 30, cure:true)",
    "ApplyDamage(attacker:(0, 0), targets:[(30, 1, 0), (20, 1, 1)], from_active:true)"
  ];
  for (const act of sampleActions) {
    const zh = translateActionLabel(act, {
      actor: 0,
      prevBoard: [{ active: { name: "Mega Charizard Y ex" }, bench: [] }, { active: { name: "Darkrai" }, bench: [] }],
      cardsList: cardsAll
    });
    assert.ok(!/\b(Place|EndTurn|Play|Attach|Attack|Evolve|Retreat|Heal|ApplyDamage|Corphish|Darkrai|Eevee|Igglybuff|Sabrina|Giant Cape|Fire|Water|HP)\b/.test(zh), `Unexpected English in: ${zh}`);
  }
  assert.equal(translateEnCardName("Corphish", cardsAll), "龍蝦小兵");
  assert.equal(translateEnCardName("Darkrai", cardsAll), "達克萊伊");
  assert.equal(translateEnCardName("Eevee", cardsAll), "伊布");
  assert.equal(translateEnCardName("Igglybuff", cardsAll), "寶寶丁");

  // Verify Deck AI Optimizer legality + compatibility filtering across all 4,723 cards + exact-rules verification
  const { encodeCardForOptimizer, isCardCompatibleWithDeck } = await import("../public/app/core.mjs");
  const targetId = top10[0].representative.cards[0].id;
  const optPrep = buildLegalReplacementCandidates({
    deck: { id: "ut-deck", name: "Test", cards: top10[0].representative.cards, energy: top10[0].representative.energy },
    targetCardId: targetId,
    allCards: cardsAll,
    cardsById: cardById,
    collection: {},
    cardBonusById: {}
  });
  assert.equal(optPrep.totalCatalogCount, 4723);
  assert.ok(optPrep.totalLegalChecked > 4000, `Expected > 4000 legal replacement cards, got ${optPrep.totalLegalChecked}`);
  assert.ok(optPrep.incompatibleCount > 2500, `Expected off-type/orphan cards filtered out, got ${optPrep.incompatibleCount}`);
  assert.equal(optPrep.candidates[0].isOriginal, true);
  assert.equal(optPrep.candidates[0].card.id, targetId);

  // A type-specific regression needs a Fire deck regardless of which deck currently ranks first.
  const fireDeck = lineup.decks.find(d => d.id === "mega-charizard-y-ex-b1a-entei-ex-a4a");
  assert.deepEqual(fireDeck.energy, ["Fire"]);
  const firePrep = buildLegalReplacementCandidates({
    deck: fireDeck,
    targetCardId: fireDeck.cards[0].id,
    allCards: cardsAll,
    cardsById: cardById,
    collection: {},
    cardBonusById: {}
  });
  // Regression: Psychic-only Diantha (B2-149 [超]), Grass-only Erika (A1-219 [草]), Water-only Misty/Irida MUST be rejected in a pure Fire deck!
  for (const offTypeId of ["B2-149", "A1-219", "A1-220", "A2a-072", "A2a-075", "B2-148"]) {
    const offCard = cardById.get(offTypeId);
    assert.equal(isCardCompatibleWithDeck(offCard, firePrep.optCtx), false, `${offTypeId} (${offCard?.name}) must be incompatible in Fire deck`);
    const encOff = encodeCardForOptimizer(offCard, 0, firePrep.optCtx);
    assert.equal(encOff.trainerKind, 0, `${offTypeId} must encode as trainerKind=0`);
    assert.ok(!firePrep.candidates.some((x) => x.card.id === offTypeId), `${offTypeId} must not appear in compatible candidates`);
  }
  // Regression: Universal staples (Sabrina/Cyrus/Leaf/Cape/Helmet) MUST stay compatible (no '戰鬥寶可夢' false-match on 鬥!)
  for (const stapleId of ["A1-225", "A2-150", "A1a-068", "A2-147", "A2-148", "B1-217"]) {
    const sc = cardById.get(stapleId);
    assert.equal(isCardCompatibleWithDeck(sc, firePrep.optCtx), true, `${stapleId} (${sc?.name}) must be compatible in Fire deck`);
  }
  // Regression: Exact-Mechanics v3 encoding checks for staples, attacks, abilities, tools, stadiums & trainers
  const encLeaf = encodeCardForFastSim(cardById.get("A1a-068"), 0, cardById);
  assert.equal(encLeaf.trainerKind, 6);
  assert.equal(encLeaf.trainerSub, 3);
  assert.equal(encLeaf.effectVal, 2);
  assert.equal(encLeaf.isSupporter, 1);
  const encXSpeed = encodeCardForFastSim(cardById.get("P-A-002"), 0, cardById);
  assert.equal(encXSpeed.trainerKind, 6);
  assert.equal(encXSpeed.trainerSub, 3);
  assert.equal(encXSpeed.effectVal, 1);
  assert.equal(encXSpeed.isItem, 1);
  const encWally = encodeCardForFastSim(cardById.get("B4-153"), 0, cardById);
  assert.equal(encWally.trainerKind, 6);
  assert.equal(encWally.trainerSub, 7);
  const encPatch = encodeCardForFastSim(cardById.get("B1-217"), 0, cardById);
  assert.equal(encPatch.trainerKind, 6);
  assert.equal(encPatch.trainerSub, 8);

  // 1. 0-cost attacks preserved (Chingling B1-109 Item-Lock & Igglybuff A4a-059 Sleep)
  const encChingling = encodeCardForFastSim(cardById.get("B1-109"), 0, cardById);
  assert.equal(encChingling.a1Cost, 0);
  assert.equal(encChingling.a1Dmg, 10);
  assert.equal(encChingling.a1Op1, 17);
  assert.equal(encChingling.a1Val1, 4); // Item lock
  const encIggly = encodeCardForFastSim(cardById.get("A4a-059"), 0, cardById);
  assert.equal(encIggly.a1Cost, 0);
  assert.equal(encIggly.a1Op1, 1);
  assert.equal(encIggly.a1Val1, 8); // Real Sleep (SM_SLEEP=8, not Poison!)
  // 2. Dual-attack Pokémon keep BOTH attacks & dual post-effects (Hoopa ex B4-103, Chien-Pao ex B2a-037)
  const encHoopa = encodeCardForFastSim(cardById.get("B4-103"), 0, cardById);
  assert.equal(encHoopa.a1Cost, 1);
  assert.equal(encHoopa.a1Dmg, 30);
  assert.equal(encHoopa.a1Op1, 8); // +20 bench snipe
  assert.equal(encHoopa.a2Cost, 3);
  assert.equal(encHoopa.a2Dmg, 100);
  assert.equal(encHoopa.a2Op1, 9); // 20 self-recoil
  assert.equal(encHoopa.a2Val1, 20);
  const encChienPao = encodeCardForFastSim(cardById.get("B2a-037"), 0, cardById);
  assert.equal(encChienPao.a1Cost, 1);
  assert.equal(encChienPao.a1Dmg, 20);
  assert.equal(encChienPao.a2Cost, 3);
  assert.equal(encChienPao.a2Op1, 8); // pure snipe 130
  assert.equal(encChienPao.a2Op2, 10); // + discard all energy!
  assert.equal((encChienPao.a2Val1 >> 8) & 0xff, 130);
  assert.equal(encChienPao.a2Val2, 99);
  // 3. Dynamic scaling attacks do NOT get fake bench snipe (Suicune ex & Mega Altaria ex)
  const encSuicune = encodeCardForFastSim(cardById.get("A4a-020"), 0, cardById);
  assert.equal(encSuicune.a1Op1, 6);
  assert.equal(encSuicune.a1Val1 & 0xff, 2); // both benches
  assert.equal((encSuicune.a1Val1 >> 8) & 0xff, 20);
  assert.equal(encSuicune.abOp, 1); // Legendary Pulse EoT draw 1
  const encAltaria = encodeCardForFastSim(cardById.get("B1-102"), 0, cardById);
  assert.equal(encAltaria.a1Dmg, 40);
  assert.equal(encAltaria.a1Op1, 6);
  assert.equal(encAltaria.a1Val1 & 0xff, 0); // own bench only
  assert.equal((encAltaria.a1Val1 >> 8) & 0xff, 30);
  // 4. Entei ex extra-energy threshold (60 + 60 if >= 2 extra fire energy)
  const encEntei = encodeCardForFastSim(cardById.get("A4a-010"), 0, cardById);
  assert.equal(encEntei.a1Cost, 2);
  assert.equal(encEntei.a1Dmg, 60);
  assert.equal(encEntei.a1Op1, 7);
  assert.equal(encEntei.a1Val1 & 0xff, 0); // extra-energy cond
  assert.equal((encEntei.a1Val1 >> 8) & 0xff, 60);
  assert.equal((encEntei.a1Val1 >> 16) & 0xff, 2);
  // 5. C1-018 Charizard Flame Aura (30 dmg on attach), Hydreigon (+2e -30hp), Greninja ex free switch
  const encC1Zard = encodeCardForFastSim(cardById.get("C1-018"), 0, cardById);
  assert.equal(encC1Zard.abOp, 7);
  assert.equal(encC1Zard.abVal, 30);
  const encHydreigon = encodeCardForFastSim(cardById.get("B1-157"), 0, cardById);
  assert.equal(encHydreigon.abOp, 3);
  assert.equal(encHydreigon.abVal, 3); // +2 energy & -30 self HP
  const encGrenEx = encodeCardForFastSim(cardById.get("B1-073"), 0, cardById);
  assert.equal(encGrenEx.abOp, 16); // Shifting Stream free switch
  // 6. Tools, Stadiums, and Trainers exact effects
  const encBalloon = encodeCardForFastSim(cardById.get("B3b-064"), 0, cardById);
  assert.equal(encBalloon.trainerKind, 5);
  assert.equal(encBalloon.effectVal, 7); // Small Balloon (Basic -1 retreat, NOT +20 HP)
  const encEviolite = encodeCardForFastSim(cardById.get("C1-123"), 0, cardById);
  assert.equal(encEviolite.trainerKind, 5);
  assert.equal(encEviolite.effectVal, 10); // Basic -20 dmg
  const encLuckyEgg = encodeCardForFastSim(cardById.get("B3-148"), 0, cardById);
  assert.equal(encLuckyEgg.trainerKind, 5);
  assert.equal(encLuckyEgg.effectVal, 23);
  const encTrickPin = encodeCardForFastSim(cardById.get("B4-148"), 0, cardById);
  assert.equal(encTrickPin.trainerKind, 5);
  assert.equal(encTrickPin.effectVal, 19);
  const encPrismCave = encodeCardForFastSim(cardById.get("B4-155"), 0, cardById);
  assert.equal(encPrismCave.trainerKind, 7);
  assert.equal(encPrismCave.effectVal, 1); // Neutral stadium
  const encTrainingArea = encodeCardForFastSim(cardById.get("B2-153"), 0, cardById);
  assert.equal(encTrainingArea.trainerKind, 7);
  assert.equal(encTrainingArea.effectVal, 2); // Stage 1 +10 dmg
  const encIcePop = encodeCardForFastSim(cardById.get("B2-145"), 0, cardById);
  assert.equal(encIcePop.trainerKind, 2);
  assert.equal(encIcePop.trainerSub, 8); // Heal 20 + coin return
  assert.equal(encIcePop.effectVal, 20);
  const encFieldBlower = encodeCardForFastSim(cardById.get("B3-147"), 0, cardById);
  assert.equal(encFieldBlower.trainerKind, 3);
  assert.equal(encFieldBlower.trainerSub, 11); // Tool/Stadium discard
  const encCopycat = encodeCardForFastSim(cardById.get("B1-225"), 0, cardById);
  assert.equal(encCopycat.trainerKind, 1);
  assert.equal(encCopycat.trainerSub, 3);
  assert.equal(encCopycat.isSupporter, 1);
  const encProfResearch = encodeCardForFastSim(cardById.get("P-A-007"), 0, cardById);
  assert.equal(encProfResearch.trainerKind, 1);
  assert.equal(encProfResearch.trainerSub, 1);
  assert.equal(encProfResearch.effectVal, 2);
  assert.equal(encProfResearch.isSupporter, 1);
  const encGuzma = encodeCardForFastSim(cardById.get("A3-151"), 0, cardById);
  assert.equal(encGuzma.trainerKind, 3);
  assert.equal(encGuzma.trainerSub, 10); // Discard opp tools!
  const encUmbreon = encodeCardForFastSim(cardById.get("C1-084"), 0, cardById);
  assert.equal(encUmbreon.a1Dmg, 30);
  assert.equal(encUmbreon.a1Op1, 7);
  assert.equal(encUmbreon.a1Val1 & 0xff, 13); // vs Basic +50
  assert.equal((encUmbreon.a1Val1 >> 8) & 0xff, 50);

  // Every candidate replacement deck MUST pass validateDeck() with zero issues!
  for (const sample of optPrep.candidates.slice(0, 30)) {
    const replaced = replaceDeckCardOnce(
      { id: "ut-deck", name: "Test", cards: top10[0].representative.cards, energy: top10[0].representative.energy },
      targetId,
      sample.card.id,
      cardById
    );
    assert.deepEqual(validateDeck(replaced, cardById), [], `Candidate ${sample.card.id} failed deck legality`);
  }
  const optRes = fastSim({
    op: "optimize_batch",
    base_deck: optPrep.baseDeck20,
    enemies: top10.map((e) => ({ id: e.id, cards: expand(e.representative) })),
    player_weights: lite.weights,
    enemy_weights: lite.weights,
    enemy_weights_list: top10.map((e) => top10Elite.teams[e.id]?.weights || lite.weights),
    candidate_cards: optPrep.candidates.slice(0, 8).map((c) => c.encoded),
    games_per_opp: 20,
    seed_base: 777
  });
  assert.equal(optRes.results.length, 8);
  for (const r of optRes.results) {
    assert.equal(r.games, 200);
    assert.equal(r.wins + r.draws + r.losses, 200);
  }

  // Verify 10.47M all-pairs 1,000-game pairwise strategy binary matrix & O(1) lookup + deck strategy fusion
  const { parsePairwiseBinary, lookupPairwiseStrategy } = await import("../public/app/core.mjs");
  const pairMeta = JSON.parse(await readFile(new URL("../public/battle/strategies/pairwise-10m.json", import.meta.url), "utf8"));
  const shardPaths = Array.isArray(pairMeta.binaryShards) && pairMeta.binaryShards.length
    ? pairMeta.binaryShards
    : [pairMeta.binaryFile || "battle/strategies/pairwise-10m.bin"];
  const shardBufs = await Promise.all(shardPaths.map((p) => readFile(new URL(`../public/${p}`, import.meta.url))));
  const pairBinBuf = Buffer.concat(shardBufs);
  const pairAb = pairBinBuf.buffer.slice(pairBinBuf.byteOffset, pairBinBuf.byteOffset + pairBinBuf.byteLength);
  const pairDb = parsePairwiseBinary(pairAb, pairMeta);
  assert.equal(pairDb.totalCards, 4577);
  assert.equal(pairDb.functionalCards, 2566);
  assert.equal(pairDb.functionalPairs, 3293461);
  assert.equal(pairDb.totalPairwiseEntries, 10472176);
  assert.equal(pairDb.gamesPerPair, 1000);
  assert.equal(pairMeta.totalGamesSimulated, 3293461000);

  const comboGood = lookupPairwiseStrategy(pairDb, "A2b-010", "A3-155", cardById); // 噴火龍ex + 莉莉艾
  assert.ok(comboGood && comboGood.games === 1000);
  assert.ok(comboGood.wr > 0.7, `Expected strong synergy WR for Charizard ex + Lillie, got ${comboGood.wr}`);
  assert.equal(comboGood.archetypeTag, 2); // 進化與道具核心連攜

  const comboClash = lookupPairwiseStrategy(pairDb, "B1a-014", "B2-149", cardById); // 超級噴火龍Yex + 卡露妮 ([超])
  assert.ok(comboClash && comboClash.games === 1000);
  assert.equal(comboClash.archetypeTag, 3); // 跨系配置風險警示

  const mergedMatched = matchDeckStrategies(
    top10[0].representative,
    top10.map((entry, idx) => ({ rank: idx + 1, entry })),
    lexDoc,
    v3.weights,
    pairDb,
    cardById
  );
  assert.equal(mergedMatched.totalLexiconCount, 13500 + 10472176);
  assert.ok(mergedMatched.pairMatchedCount >= 40, `Expected >= 40 pairwise strategies activated, got ${mergedMatched.pairMatchedCount}`);
  assert.ok(mergedMatched.activePairStrategies.length > 0);

  // Verify GTG精英轻量模型 & GTG全量模型 JSON configs & real dual-side simultaneous co-evolution convergence loop
  const gtgModel = JSON.parse(await readFile(new URL("../public/battle/models/gtg-elite-lite.json", import.meta.url), "utf8"));
  assert.equal(gtgModel.name, "GTG精英轻量模型");
  assert.equal(gtgModel.simProfile.mode, "gtg");
  assert.equal(gtgModel.simProfile.roundGamesPerOpponent, 1000000);
  assert.equal(gtgModel.simProfile.convergenceTolerance, 0.001);

  const gtgFullModel = JSON.parse(await readFile(new URL("../public/battle/models/gtg-full.json", import.meta.url), "utf8"));
  assert.equal(gtgFullModel.name, "GTG全量模型");
  assert.equal(gtgFullModel.derivedFrom, "v3");
  assert.deepEqual(gtgFullModel.weights, v3.weights);
  assert.equal(gtgFullModel.simProfile.mode, "gtg");
  assert.equal(gtgFullModel.simProfile.roundGamesPerOpponent, 10000000);
  assert.equal(gtgFullModel.simProfile.roundGamesPerOpponentCpu, 400000);
  assert.equal(gtgFullModel.simProfile.evalGamesPerOpponent, 500000);
  assert.equal(gtgFullModel.simProfile.evalGamesPerOpponentCpu, 25000);
  assert.equal(gtgFullModel.simProfile.convergenceTolerance, 0.0001);
  assert.equal(gtgFullModel.simProfile.maxRounds, 24);
  assert.equal(gtgFullModel.simProfile.candidateCount, 40);

  // Verify scaling/debuff/mechanics Meta cards & evolution-family isolation in FastSim encoding
  const { resolveEvolutionGroup } = await import("../public/app/core.mjs");
  assert.ok(encodeCardForFastSim(cardById.get("A4a-020"), 0, cardById).atkDmg >= 80, "Suicune ex (20x bench) must not be crippled");
  assert.ok(encodeCardForFastSim(cardById.get("B1-102"), 0, cardById).atkDmg >= 100, "Mega Altaria ex (40+ bench) must not be crippled");
  assert.ok(encodeCardForFastSim(cardById.get("B3a-019"), 0, cardById).atkDmg >= 90, "Miraidon ex (20+ energy) must not be crippled");
  assert.ok(encodeCardForFastSim(cardById.get("B1a-026"), 0, cardById).atkDmg >= 90, "Magnezone opponent-debuff must not halve its own damage");
  assert.ok(encodeCardForFastSim(cardById.get("B2a-037"), 0, cardById).atkDmg >= 85, "Chien-Pao ex effect-text 130 snipe must be parsed");

  const encCharmeleon = encodeCardForFastSim(cardById.get("B2b-008"), 0, cardById);
  assert.ok((encCharmeleon.abFlags & 32) !== 0 && (encCharmeleon.abFlags & 4) === 0, "Charmeleon ignition must be one-time on-evolve, not repeatable every turn");
  const encOricorio = encodeCardForFastSim(cardById.get("A3-066"), 0, cardById);
  assert.equal(encOricorio.hp, 70);
  assert.ok((encOricorio.abFlags & 64) !== 0, "Oricorio Safeguard must set ex-immunity bit 64");
  const encDarkrai = encodeCardForFastSim(cardById.get("A2-110"), 0, cardById);
  assert.ok((encDarkrai.abFlags & 16) !== 0 && (encDarkrai.abFlags & 4) === 0, "Darkrai ex trigger must snipe 20, NOT free energy ramp");
  const encMegaZard = encodeCardForFastSim(cardById.get("B1a-014"), 0, cardById);
  assert.equal(encMegaZard.atkDmg, 250);
  assert.ok((encMegaZard.atkFlags & 32) !== 0, "Mega Charizard Y ex must apply real 50 self-recoil");
  const encGiratina = encodeCardForFastSim(cardById.get("C1-101"), 0, cardById);
  assert.equal(encGiratina.atkDmg, 140);
  assert.ok((encGiratina.atkFlags & 128) !== 0, "Giratina ex must preserve 140 OHKO breakpoint and discard 2 energy");

  // Evolution-family isolation prevents Dragonair from overwriting Giratina ex, and connects Frigibax -> Baxcalibur for Rare Candy
  assert.equal(resolveEvolutionGroup(cardById.get("B4-117"), cardById), resolveEvolutionGroup(cardById.get("C1-098"), cardById));
  assert.notEqual(resolveEvolutionGroup(cardById.get("B4-117"), cardById), resolveEvolutionGroup(cardById.get("C1-101"), cardById));
  assert.equal(resolveEvolutionGroup(cardById.get("B2a-036"), cardById), resolveEvolutionGroup(cardById.get("B2a-034"), cardById));
  assert.notEqual(resolveEvolutionGroup(cardById.get("B2b-008"), cardById), resolveEvolutionGroup(cardById.get("A4a-010"), cardById));

  // Verify calibrated FastSim matchups: #1 must no longer crush Oricorio/Magnezone or Giratina ex/Dragonair at 90%+
  const expandWithEvo = (rep) => {
    const out = [];
    for (const c of rep.cards) {
      const enc = encodeCardForFastSim(cardById.get(c.id), 0, cardById);
      for (let i = 0; i < c.count; i++) if (out.length < 20) out.push(enc);
    }
    return out;
  };
  const oriOpp = metaTop.entries.find((e) => /magnezone-b1a-(oricorio|miraidon)/i.test(e.id)) || top10.find((e) => /oricorio|magnezone/i.test(e.id));
  if (oriOpp) {
    const calVsOri = fastSim({
      op: "test_chunk", opponent_id: oriOpp.id,
      deck: expandWithEvo(top10[0].representative), enemy: expandWithEvo(oriOpp.representative),
      weights: v3.weights, enemy_weights: v3.weights,
      start_idx: 0, count: 600, total_per_opp: 600, seed_base: 8808
    });
    assert.ok(calVsOri.wins / calVsOri.completed < 0.55, `Calibrated #1 vs ${oriOpp.id} must be < 55%, got ${calVsOri.wins}/${calVsOri.completed}`);
  }
  const girOpp = metaTop.entries.find((e) => e.id === "giratina-ex-c1-dragonair-b4") || metaTop.entries.find((e) => /giratina-ex/i.test(e.id));
  if (girOpp) {
    const calVsGir = fastSim({
      op: "test_chunk", opponent_id: girOpp.id,
      deck: expandWithEvo(top10[0].representative), enemy: expandWithEvo(girOpp.representative),
      weights: v3.weights, enemy_weights: v3.weights,
      start_idx: 0, count: 600, total_per_opp: 600, seed_base: 8809
    });
    assert.ok(calVsGir.wins / calVsGir.completed < 0.72, `Calibrated #1 vs ${girOpp.id} must be < 72%, got ${calVsGir.wins}/${calVsGir.completed}`);
  }

  // Runtime Exact-Mechanics v2 behavioral tests in fastsim.wasm:
  // A) Small Balloon (B3b-064) must NEVER grant +20 Max HP; Chingling (B1-109) must attack at 0 energy & inflict Item-Lock!
  const chinglingEnc = encodeCardForFastSim(cardById.get("B1-109"), 0, cardById);
  const balloonEnc = encodeCardForFastSim(cardById.get("B3b-064"), 0, cardById);
  const igglyEnc = encodeCardForFastSim(cardById.get("A4a-059"), 0, cardById);
  const potionEnc = encodeCardForFastSim(cardById.get("P-A-001"), 0, cardById);
  const deckA = [...Array(10).fill(chinglingEnc), ...Array(10).fill(balloonEnc)];
  const deckB = [...Array(10).fill(igglyEnc), ...Array(10).fill(potionEnc)];
  const repZeroCost = fastSim({
    op: "replay_game", deck: deckA, enemy: deckB,
    weights: v3.weights, enemy_weights: v3.weights,
    game_idx: 0, total_per_opp: 100, seed_base: 424242
  });
  for (const st of repZeroCost.steps) {
    // Chingling base HP is 30; equipping Small Balloon must NEVER turn maxHp into 50!
    assert.ok(st.board[0].maxHp <= 30, `Small Balloon must not grant +20 HP to Chingling (got maxHp=${st.board[0].maxHp})`);
    // Igglybuff Sleep must NEVER emit Poison (reason=1) damage!
    if (st.kind === 12) {
      assert.notEqual(st.aux2 & 0xf, 1, "Sleep deck must never trigger Poison damage in between-turn check");
    }
  }
  const chinglingAttackedZeroE = repZeroCost.steps.some((st) => st.kind === 10 && st.actor === 0 && st.aux1 === 10);
  assert.equal(chinglingAttackedZeroE, true, "Chingling must execute 0-cost 10-damage attack");

  // B) Cyrus (A2-150) must NOT switch an undamaged opponent bench Pokémon; Guzma (A3-151) must strip Giant Cape +20 HP!
  const cyrusEnc = encodeCardForFastSim(cardById.get("A2-150"), 0, cardById);
  const charmanderEnc = encodeCardForFastSim(cardById.get("B2b-007"), 0, cardById);
  const deckCyrus = [...Array(10).fill(charmanderEnc), ...Array(10).fill(cyrusEnc)];
  const deckTargets = Array(20).fill(charmanderEnc);
  const repCyrus = fastSim({
    op: "replay_game", deck: deckCyrus, enemy: deckTargets,
    weights: v3.weights, enemy_weights: v3.weights,
    game_idx: 0, total_per_opp: 100, seed_base: 515151
  });
  // On Turn 1 (before any attack has dealt damage), Cyrus MUST NOT be played!
  const cyrusPlayedT1 = repCyrus.steps.some((st) => st.turn === 1 && st.kind === 6 && st.aux1 === 3 && st.aux2 === 2);
  assert.equal(cyrusPlayedT1, false, "Cyrus must not be played when opponent bench has zero damaged Pokémon");

  const { areDecksIdentical, countDeckDifferences, runGtgDuelConvergence } = await import("../public/app/battle.mjs");
  // Verify mirror detection & card diff counter for custom-deck GTG duel
  const reorderedDeck0 = {
    cards: [...top10[0].representative.cards].reverse(),
    energy: [...(top10[0].representative.energy || [])].reverse()
  };
  assert.equal(areDecksIdentical(top10[0].representative, reorderedDeck0), true);
  assert.equal(countDeckDifferences(top10[0].representative, reorderedDeck0), 0);
  assert.equal(areDecksIdentical(top10[0].representative, top10[1].representative), false);
  assert.ok(countDeckDifferences(top10[0].representative, top10[1].representative) >= 8);

  const gtgTestRes = await runGtgDuelConvergence({
    opp: top10[1],
    myFastDeck: expand(top10[0].representative),
    oppFastDeck: expand(top10[1].representative),
    initPlayerWeights: gtgModel.weights,
    initEnemyWeights: top10Elite.teams[top10[1].id]?.weights || lite.weights,
    roundGames: 400, // Fast deterministic UT slice exercising exact dual-side simultaneous update + CRN eval
    evalGames: 500,
    candCount: 10,
    tol: 0.001,
    maxRounds: 4,
    seedPrefix: "ut-gtg",
    fastSim,
    gpuSim: null
  });
  assert.ok(gtgTestRes.rounds >= 1 && gtgTestRes.rounds <= 4);
  assert.equal(gtgTestRes.finalPlayerWeights.length, 22);
  assert.equal(gtgTestRes.finalEnemyWeights.length, 22);
  assert.equal(gtgTestRes.finalEval.total, 500);
  assert.equal(gtgTestRes.finalEval.sampleOutcomesStr.length, 500);
  assert.ok(gtgTestRes.history.length === gtgTestRes.rounds + 1);
  // Monotonic best-response guard & complete history metrics (oppWinRate, drawRate, scoreRate)
  for (const h of gtgTestRes.history) {
    assert.ok(h.oppWinRate >= 0 && h.oppWinRate <= 1);
    assert.ok(h.scoreRate >= 0 && h.scoreRate <= 1);
  }
  for (const h of gtgTestRes.history.slice(1)) {
    assert.ok(h.playerGain >= 0, `Player learning must be monotonic, got ${h.playerGain}`);
    assert.ok(h.enemyGain >= 0, `Opponent learning must be monotonic, got ${h.enemyGain}`);
  }
  const anyOppImproved = gtgTestRes.history.slice(1).some((h) => h.enemyGain > 0);
  assert.equal(anyOppImproved, true, "GTG opponent should actively learn stronger counter-strategy");

  // Verify symmetric mirror GTG keeps wP === wE strictly identical and lands near 50% score rate
  const gtgMirrorRes = await runGtgDuelConvergence({
    opp: top10[0],
    myFastDeck: expandWithEvo(top10[0].representative),
    oppFastDeck: expandWithEvo(top10[0].representative),
    initPlayerWeights: gtgModel.weights,
    initEnemyWeights: gtgModel.weights,
    symmetricMirror: true,
    roundGames: 400,
    evalGames: 1000,
    candCount: 10,
    tol: 0.001,
    maxRounds: 3,
    seedPrefix: "ut-gtg-mirror",
    fastSim,
    gpuSim: null
  });
  assert.deepEqual(gtgMirrorRes.finalPlayerWeights, gtgMirrorRes.finalEnemyWeights, "Symmetric mirror GTG must preserve wP === wE");
  const mirrorScore = (gtgMirrorRes.finalEval.wins + 0.5 * gtgMirrorRes.finalEval.draws) / gtgMirrorRes.finalEval.total;
  assert.ok(Math.abs(mirrorScore - 0.5) < 0.06, `Symmetric mirror score rate must stay near 50%, got ${(mirrorScore * 100).toFixed(2)}%`);

  // Verify GTG全量模型 fine convergence mode (tol = 0.0001 < 0.0005)
  const gtgFullRes = await runGtgDuelConvergence({
    opp: top10[1],
    myFastDeck: expandWithEvo(top10[0].representative),
    oppFastDeck: expandWithEvo(top10[1].representative),
    initPlayerWeights: gtgFullModel.weights,
    initEnemyWeights: top10Elite.teams[top10[1].id]?.weights || v3.weights,
    roundGames: 400,
    evalGames: 500,
    candCount: 10,
    tol: gtgFullModel.simProfile.convergenceTolerance,
    maxRounds: 4,
    seedPrefix: "ut-gtg-full",
    fastSim,
    gpuSim: null
  });
  assert.ok(gtgFullRes.rounds >= 1 && gtgFullRes.rounds <= 4);
  assert.equal(gtgFullRes.finalPlayerWeights.length, 22);
  assert.equal(gtgFullRes.finalEnemyWeights.length, 22);
  assert.equal(gtgFullRes.finalEval.total, 500);
  assert.equal(gtgFullRes.history.length, gtgFullRes.rounds + 1);
  for (const h of gtgFullRes.history.slice(1)) {
    assert.ok(h.playerGain >= 0, `GTG全量 player learning must stay monotonic, got ${h.playerGain}`);
    assert.ok(h.enemyGain >= 0, `GTG全量 enemy learning must stay monotonic, got ${h.enemyGain}`);
  }
  if (gtgFullRes.converged) {
    const lastH = gtgFullRes.history[gtgFullRes.history.length - 1];
    assert.ok(
      gtgFullRes.rounds >= 2 && (Math.abs(lastH.delta) < 0.0001 || (lastH.playerGain === 0 && lastH.enemyGain === 0)),
      `GTG全量 converged flag must satisfy delta < 0.0001 or mutual settlement, got round=${gtgFullRes.rounds}, delta=${lastH.delta}`
    );
  }
});

test("interactive play-engine enforces Pocket rules, GTG Lite training, and completes full human-vs-AI duels", async () => {
  const {
    applyPlayAction,
    applyPlayerChoice,
    applyPlayerEnergyPick,
    applyPlayerHandPick,
    applyPlayerSlotPick,
    autoSetupPlayer,
    computePlayDropZones,
    confirmPlayerSetup,
    createPlaySession,
    decodeSlotEnergyList,
    effRetreatCost,
    finishPlayerHandPick,
    finishPlayerSlotPick,
    getLegalActions,
    getRecommendedAction,
    playerSetupPlaceAtSlot,
    playerSetupReturnToHand,
    playerSetupSetActive,
    playerSetupToggleBench,
    resolveGustChoice,
    resolvePromoteChoice,
    stepAiTurn
  } = await import("../public/app/play-engine.mjs");
  const { runGtgDuelConvergence } = await import("../public/app/battle.mjs");

  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const metaTop = JSON.parse(await readFile(new URL("../public/data/meta.top.json", import.meta.url), "utf8"));
  const gtgLiteModel = JSON.parse(await readFile(new URL("../public/battle/models/gtg-elite-lite.json", import.meta.url), "utf8"));
  const top10Elite = JSON.parse(await readFile(new URL("../public/battle/models/top10-elite.json", import.meta.url), "utf8"));
  const fastSim = await instantiateFastSim(await readFile(new URL("../public/battle/fastsim.wasm", import.meta.url)));

  const top0 = metaTop.entries[0];
  const top1 = metaTop.entries[1];
  const expandDeck = (rep) => {
    const out = [];
    for (const c of rep.cards) {
      const enc = encodeCardForFastSim(cardById.get(c.id), 0, cardById);
      for (let i = 0; i < (c.count || 1); i++) out.push({ ...enc });
    }
    const deckEnergyMask = encodeDeckEnergyMask(rep.energy || [], out);
    return out.slice(0, 20).map((c) => ({ ...c, deckEnergyMask }));
  };

  // Train AI policy with GTG Lite between player deck & AI deck
  const gtgTrain = await runGtgDuelConvergence({
    opp: top1,
    myFastDeck: expandDeck(top0.representative),
    oppFastDeck: expandDeck(top1.representative),
    initPlayerWeights: gtgLiteModel.weights,
    initEnemyWeights: top10Elite.teams?.[top1.id]?.weights || gtgLiteModel.weights,
    roundGames: 300,
    evalGames: 400,
    candCount: 8,
    tol: 0.001,
    maxRounds: 2,
    seedPrefix: "ut-play-gtg",
    fastSim,
    gpuSim: null
  });
  assert.equal(gtgTrain.finalPlayerWeights.length, 22);
  assert.equal(gtgTrain.finalEnemyWeights.length, 22);

  for (const firstPlayer of [0, 1]) {
    const s = createPlaySession({
      playerDeck: { id: "p-deck", name: top0.name, ...top0.representative },
      aiDeck: { id: "ai-deck", name: top1.name, ...top1.representative },
      firstPlayer,
      playerWeights: gtgTrain.finalPlayerWeights,
      aiWeights: gtgTrain.finalEnemyWeights,
      cardById,
      seed: 202607 + firstPlayer
    });

    assert.equal(s.phase, "setup");
    assert.ok(s.board[1][0].occ, "AI must auto-place Active Pokemon on setup");
    const setupBasics = s.hands[0].filter((c) => c.isPokemon === 1 && c.stage === 0 && (c.metaHi & 4) === 0);
    assert.ok(setupBasics.length >= 1, "Opening 5 must guarantee >=1 Basic non-fossil Pokemon");

    assert.ok(playerSetupSetActive(s, setupBasics[0].uid));
    if (setupBasics.length >= 2) {
      assert.ok(playerSetupToggleBench(s, setupBasics[1].uid));
      assert.ok(playerSetupToggleBench(s, setupBasics[1].uid)); // toggle back off Bench
    }
    assert.ok(autoSetupPlayer(s));
    assert.ok(confirmPlayerSetup(s));

    if (firstPlayer === 0) {
      assert.equal(s.turn, 1);
      assert.equal(s.phase, "player_turn");
      const t1Actions = getLegalActions(s, 0);
      assert.equal(t1Actions.some((a) => a.kind === "attach_energy"), false, "Turn 1 first player cannot attach Energy Zone energy");
      assert.equal(t1Actions.some((a) => a.kind === "attack"), false, "Turn 1 first player cannot attack");
      assert.ok(t1Actions.some((a) => a.kind === "end_turn"));
    } else {
      assert.equal(s.phase, "ai_turn");
    }

    // Play full match interactively until finished
    let guard = 0;
    while (s.phase !== "finished" && guard++ < 500) {
      if (s.phase === "player_turn") {
        const rec = getRecommendedAction(s, 0, s.playerWeights) || { kind: "end_turn", key: "end_turn" };
        if (rec.targetType === "rare_candy" && !rec.rareCandyPair) rec.rareCandyPair = rec.targets[0];
        if (rec.targets && rec.targetSlot == null && rec.targetType !== "rare_candy") rec.targetSlot = rec.targets[0];
        applyPlayAction(s, 0, rec);
      } else if (s.phase === "ai_turn") {
        stepAiTurn(s);
      } else if (s.phase === "need_promote") {
        const pick = [1, 2, 3].find((k) => s.board[0][k].occ);
        assert.ok(pick > 0, "Need at least one Bench Pokemon when prompted to promote");
        assert.ok(resolvePromoteChoice(s, pick));
      } else if (s.phase === "need_gust_pick") {
        const pick = s.pendingGust?.options?.[0] ?? [1, 2, 3].find((k) => s.board[0][k].occ);
        assert.ok(pick > 0);
        assert.ok(resolveGustChoice(s, pick));
      } else if (s.phase === "need_energy_pick") {
        const pick = s.pendingEnergyPick?.options?.[0];
        assert.ok(pick != null);
        assert.ok(applyPlayerEnergyPick(s, pick));
      } else if (s.phase === "need_hand_pick") {
        const uid = s.pendingHandPick?.eligibleUids?.[0];
        assert.ok(uid != null ? applyPlayerHandPick(s, uid) : finishPlayerHandPick(s));
      } else if (s.phase === "need_choice") {
        const opt = s.pendingChoice?.options?.[0];
        assert.ok(opt);
        assert.ok(applyPlayerChoice(s, opt.id));
      } else if (s.phase === "need_slot_pick") {
        const pick = s.pendingSlotPick?.options?.[0];
        assert.ok(pick != null ? applyPlayerSlotPick(s, s.pendingSlotPick.side, pick) : finishPlayerSlotPick(s));
      } else {
        assert.fail(`Unexpected session phase: ${s.phase}`);
      }
      assert.ok(Number.isFinite(effRetreatCost(s, 0)));
      if (s.board[0][0].occ) assert.ok(Array.isArray(decodeSlotEnergyList(s.board[0][0])));
    }

    assert.equal(s.phase, "finished", `Match (firstPlayer=${firstPlayer}) must complete cleanly within step cap`);
    assert.ok([0, 1, 2].includes(s.winner));
    assert.ok(s.logs.length >= 3, "Play session must emit readable Chinese battle logs");
  }

  // Verify PTCGP physical drag-and-drop helpers: setup slot placement/swap/return, targeted Bench placement, Energy drag, Evolution/Rare Candy gold tone, Field/Targeted Trainer cyan tone, Active/Bench retreat & attack
  const dragSession = createPlaySession({
    playerDeck: { id: "p-drag", name: top0.name, ...top0.representative },
    aiDeck: { id: "ai-drag", name: top1.name, ...top1.representative },
    firstPlayer: 1, // AI goes first so Turn 2 is player turn with Energy Zone ready
    playerWeights: gtgTrain.finalPlayerWeights,
    aiWeights: gtgTrain.finalEnemyWeights,
    cardById,
    seed: 99123
  });
  const sBasics = dragSession.hands[0].filter((c) => c.isPokemon === 1 && c.stage === 0 && (c.metaHi & 4) === 0);
  assert.ok(sBasics.length >= 1);
  const setupDrops = computePlayDropZones(dragSession, { kind: "hand", uid: sBasics[0].uid });
  assert.equal(setupDrops.length, 4, "Setup Basic drag highlights Active + all 3 Bench sockets");
  assert.ok(setupDrops.every((d) => d.tone === "green"), "Setup Basic drag zones must use green tone");
  assert.ok(playerSetupPlaceAtSlot(dragSession, sBasics[0].uid, 0), "Drag Basic directly into Active");
  const setupBoardDrops0 = computePlayDropZones(dragSession, { kind: "setup-board", slot: 0, uid: sBasics[0].uid });
  assert.ok(setupBoardDrops0.some((d) => d.zoneType === "setup-hand"), "Setup board drag must allow returning Active to hand");
  assert.ok(setupBoardDrops0.every((d) => d.tone === "green"), "Setup board drag zones must use green tone");
  assert.ok(playerSetupPlaceAtSlot(dragSession, sBasics[0].uid, 3), "Drag Active Basic directly into Bench slot 3");
  assert.equal(dragSession.board[0][3].occ, true);
  assert.equal(dragSession.board[0][0].occ, false);
  const setupBoardDrops3 = computePlayDropZones(dragSession, { kind: "setup-board", slot: 3, uid: sBasics[0].uid });
  assert.ok(setupBoardDrops3.some((d) => d.zoneType === "setup-hand" && d.srcSlot === 3 && d.tone === "green"));
  assert.ok(playerSetupReturnToHand(dragSession, 3), "Drag Bench card back to hand tray");
  assert.equal(dragSession.board[0][3].occ, false);
  assert.ok(playerSetupPlaceAtSlot(dragSession, sBasics[0].uid, 0));
  assert.ok(confirmPlayerSetup(dragSession));
  while (dragSession.phase === "ai_turn") stepAiTurn(dragSession);
  if (dragSession.phase === "player_turn") {
    const t2Legal = getLegalActions(dragSession, 0);
    const eDrop = computePlayDropZones(dragSession, { kind: "energy" });
    if (dragSession.turnEnergyType < 8 && !dragSession.energyAttached) {
      assert.ok(eDrop.length >= 1 && eDrop.every((d) => d.zoneType === "board" && d.side === 0 && d.tone === "cyan"), "Energy orb drag targets player board slots with cyan tone");
      applyPlayAction(dragSession, 0, eDrop[0].action);
      assert.equal(dragSession.energyAttached, true);
    }
    const benchBasicAct = t2Legal.find((a) => a.kind === "place_basic");
    if (benchBasicAct && !dragSession.board[0][3].occ) {
      const bDrops = computePlayDropZones(dragSession, { kind: "hand", uid: benchBasicAct.uid });
      assert.ok(bDrops.length >= 1 && bDrops.every((d) => d.tone === "green"), "place_basic drops must use green tone");
      const slot3Drop = bDrops.find((d) => d.zoneType === "board" && d.side === 0 && d.slot === 3);
      assert.ok(slot3Drop, "Basic Pokemon drag must allow choosing empty Bench slot 3 directly");
      applyPlayAction(dragSession, 0, slot3Drop.action);
      assert.ok(dragSession.board[0][3].occ, "Dropped Basic must land in exact chosen Bench slot 3");
    }
  }

  // Deterministic drop-tone verification across evolve/rare_candy (gold), place_basic (green), field/targeted trainers/retreat/attack (cyan)
  const toneDeck = {
    id: "tone-deck",
    name: "Tone Test",
    cards: [
      { id: "A2b-008", count: 2 }, // Charmander (Basic)
      { id: "A2b-009", count: 2 }, // Charmeleon (Stage 1)
      { id: "A2b-010", count: 2 }, // Charizard ex (Stage 2)
      { id: "A3-144", count: 2 },  // Rare Candy
      { id: "P-A-007", count: 2 }, // Professor's Research (field supporter)
      { id: "A2-147", count: 2 },  // Giant Cape (ally tool)
      { id: "A2-150", count: 2 },  // Cyrus (enemy_bench supporter)
      { id: "A1-225", count: 2 },  // Sabrina
      { id: "P-A-005", count: 2 }, // Poké Ball
      { id: "P-A-001", count: 2 }  // Potion
    ],
    energy: ["Fire"]
  };
  const toneSession = createPlaySession({
    playerDeck: toneDeck,
    aiDeck: { id: "tone-ai", name: top1.name, ...top1.representative },
    firstPlayer: 1,
    playerWeights: gtgTrain.finalPlayerWeights,
    aiWeights: gtgTrain.finalEnemyWeights,
    cardById,
    seed: 12345
  });
  const toneBasic = toneSession.hands[0].find((c) => c.isPokemon === 1 && c.stage === 0);
  assert.ok(toneBasic);
  assert.ok(playerSetupPlaceAtSlot(toneSession, toneBasic.uid, 0));
  assert.ok(confirmPlayerSetup(toneSession));
  while (toneSession.phase === "ai_turn") stepAiTurn(toneSession);
  // Ensure turn state has valid targets to exercise every computePlayDropZones branch
  toneSession.phase = "player_turn";
  toneSession.cur = 0;
  toneSession.sideTurns[0] = 2;
  toneSession.turn = 4;
  toneSession.supporterUsed = false;
  toneSession.retreated = false;
  toneSession.energyAttached = false;
  toneSession.turnEnergyType = 1; // Fire
  toneSession.board[0][0].turnPlaced = 1;
  toneSession.board[0][0].energy = 2;
  toneSession.board[0][0].ePack = 2 << (1 * 4);
  if (!toneSession.board[0][1].occ) {
    toneSession.board[0][1] = { ...toneSession.board[0][0], turnPlaced: 1, energy: 0, ePack: 0 };
  }
  if (!toneSession.board[1][1].occ) {
    toneSession.board[1][1] = { ...toneSession.board[1][0], hp: Math.max(10, toneSession.board[1][0].hp - 10), turnPlaced: 1 };
  } else {
    toneSession.board[1][1].hp = Math.max(10, toneSession.board[1][1].maxHp - 10);
  }
  const makeTestCard = (id, uid) => {
    const enc = encodeCardForFastSim(cardById.get(id), 0, cardById);
    const raw = cardById.get(id);
    return {
      ...toneSession.board[0][0].card,
      uid,
      cardId: id,
      name: raw.name,
      card: raw,
      isPokemon: enc.isPokemon,
      stage: enc.stage,
      evoGroup: enc.evoGroup,
      metaHi: (enc.isSupporter ? 1 : 0) | (enc.isItem ? 2 : 0) | (enc.isFossil ? 4 : 0) | (enc.trainerKind === 5 ? 8 : 0) | (enc.trainerKind === 7 ? 16 : 0),
      trnKind: enc.trainerKind || 0,
      trnSub: enc.trainerSub || 0,
      trnVal: enc.effectVal || 0,
      trnCond: enc.trainerCond || 0,
      trnH1: enc.v3Tpl ? (enc.v3Tpl[21] | 0) : 0,
      trnH2: enc.v3Tpl ? (enc.v3Tpl[22] | 0) : 0
    };
  };
  // Align board[0][0] with Charmander so Charmeleon & Charizard ex + Rare Candy match
  const charmanderCard = makeTestCard("A2b-008", 901);
  toneSession.board[0][0].card = charmanderCard;
  toneSession.board[0][0].hp = charmanderCard.hp;
  toneSession.board[0][0].maxHp = charmanderCard.hp;
  const charmeleonCard = makeTestCard("A2b-009", 902);
  const charizardCard = makeTestCard("A2b-010", 903);
  const rareCandyCard = makeTestCard("A3-144", 904);
  const profCard = makeTestCard("P-A-007", 905);
  const capeCard = makeTestCard("A2-147", 906);
  const cyrusCard = makeTestCard("A2-150", 907);
  const basicHandCard = makeTestCard("A2b-008", 908);
  toneSession.hands[0] = [charmeleonCard, charizardCard, rareCandyCard, profCard, capeCard, cyrusCard, basicHandCard];

  const evolveDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 902 });
  assert.ok(evolveDrops.length >= 1 && evolveDrops.every((d) => d.tone === "gold" && d.zoneType === "board"), "evolve must return gold tone");
  const candyDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 904 });
  assert.ok(candyDrops.length >= 1 && candyDrops.every((d) => d.tone === "gold" && d.zoneType === "board"), "rare_candy must return gold tone");
  const basicTurnDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 908 });
  assert.ok(basicTurnDrops.length >= 1 && basicTurnDrops.every((d) => d.tone === "green" && d.zoneType === "board"), "place_basic must return green tone");
  const fieldDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 905 });
  assert.equal(fieldDrops.length, 1);
  assert.equal(fieldDrops[0].zoneType, "field");
  assert.equal(fieldDrops[0].tone, "cyan", "field trainer must return cyan tone");
  const allyToolDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 906 });
  assert.ok(allyToolDrops.length >= 1 && allyToolDrops.every((d) => d.tone === "cyan" && d.side === 0), "ally trainer/tool must return cyan tone");
  const enemyBenchDrops = computePlayDropZones(toneSession, { kind: "hand", uid: 907 });
  assert.ok(enemyBenchDrops.length >= 1 && enemyBenchDrops.every((d) => d.tone === "cyan" && d.side === 1), "enemy_bench trainer must return cyan tone");
  const energyTurnDrops = computePlayDropZones(toneSession, { kind: "energy" });
  assert.ok(energyTurnDrops.length >= 1 && energyTurnDrops.every((d) => d.tone === "cyan" && d.side === 0), "energy drag must return cyan tone");
  const activeDrops = computePlayDropZones(toneSession, { kind: "board-active", slot: 0, uid: 901 });
  assert.ok(activeDrops.some((d) => d.side === 0 && d.action?.kind === "retreat") && activeDrops.some((d) => d.side === 1), "board-active must include both retreat and attack targets");
  assert.ok(activeDrops.every((d) => d.tone === "cyan"), "board-active retreat/attack drops must return cyan tone");
  const benchDrops = computePlayDropZones(toneSession, { kind: "board-bench", slot: 1, uid: 901 });
  assert.equal(benchDrops.length, 1);
  assert.equal(benchDrops[0].tone, "cyan", "board-bench retreat drop must return cyan tone");
});

test("human playability parity: uid>=1 for deck slot 0, Gyarados/Milotic/Tools/trnKind8, abilities, Fossils, and evo fallbacks", async () => {
  const {
    applyPlayAction,
    autoSetupPlayer,
    computePlayDropZones,
    createPlaySession,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const screenshotDeck = {
    cards: [
      { id: "A1-077", count: 1 }, // Magikarp at deck index 0 -> must receive uid=1 (never falsy 0!)
      { id: "B1-052", count: 1 }, // Mega Gyarados ex
      { id: "B2a-127", count: 1 }, // Suicune ex
      { id: "B3b-015", count: 2 }, // Milotic ex
      { id: "A3-146", count: 1 }, // Poison Barb
      { id: "B2a-087", count: 1 }, // Air Balloon (Stage 2 tool)
      { id: "B2-147", count: 1 }, // Protective Poncho (Bench tool)
      { id: "P-A-002", count: 1 }, // X Speed
      { id: "P-A-004", count: 1 }, // Pokedex (trnKind === 8)
      { id: "P-A-003", count: 1 }, // Hand Scope (trnKind === 8)
      { id: "A4-156", count: 1 }, // Will (Turn 1 playable for human)
      { id: "A3b-066", count: 1 }, // Eevee Bag
      { id: "B3-147", count: 1 }, // Field Blower
      { id: "A1a-019", count: 1 }, // Vaporeon (unlimited Wash Out)
      { id: "A2-022", count: 1 }, // Shaymin (bench-damaged heal)
      { id: "B3b-030", count: 1 }, // Sylveon (1-ally heal target)
      { id: "A3-122", count: 1 }, // Solgaleo ex (self-swap Rising Road)
      { id: "A1-209", count: 1 }, // Porygon (Data Scan)
      { id: "A1-218", count: 1 } // Old Amber (Fossil)
    ],
    energy: ["Water"]
  };
  const aiDeck = {
    cards: [{ id: "A1-004", count: 2 }, { id: "A3-146", count: 2 }, ...Array(16).fill({ id: "A1-001", count: 1 })],
    energy: ["Fire"]
  };

  const s = createPlaySession({ playerDeck: screenshotDeck, aiDeck, firstPlayer: 0, cardById, seed: 11 });
  const allP = [...s.hands[0], ...s.libs[0]];
  assert.ok(allP.every((c) => Number.isInteger(c.uid) && c.uid >= 1), "every player card including deck slot 0 must have uid >= 1");
  autoSetupPlayer(s);
  s.phase = "player_turn";
  s.cur = 0;
  s.turn = 1;
  s.sideTurns = [1, 0];
  s.supporterUsed = false;

  const findP = (id) => allP.find((c) => c.cardId === id);
  const magikarp = findP("A1-077");
  const megaGyarados = findP("B1-052");
  const suicune = findP("B2a-127");
  const milotic = findP("B3b-015");
  const airBalloon = findP("B2a-087");
  const poncho = findP("B2-147");
  const pokedex = findP("P-A-004");
  const handScope = findP("P-A-003");
  const willCard = findP("A4-156");
  const eeveeBag = findP("A3b-066");
  const xSpeed = findP("P-A-002");

  // 1. Recreate user screenshot board: Suicune active, Milotic x2 bench, slot 3 open, Magikarp uid=1 + Mega Gyarados + Tools + trnKind=8 in hand
  s.board[0][0] = { occ: true, card: suicune, hp: suicune.hp, maxHp: suicune.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][1] = { occ: true, card: milotic, hp: milotic.hp, maxHp: milotic.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][2] = { occ: true, card: milotic, hp: milotic.hp, maxHp: milotic.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][3] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  s.hands[0] = [magikarp, airBalloon, poncho, pokedex, handScope, willCard, eeveeBag, xSpeed];

  let legal = getLegalActions(s, 0);
  const karpAct = legal.find((a) => a.kind === "place_basic" && a.uid === magikarp.uid);
  assert.ok(karpAct && karpAct.uid >= 1, "Magikarp at deck index 0 must be playable with truthy uid >= 1");
  assert.equal(computePlayDropZones(s, { kind: "hand", uid: magikarp.uid })[0]?.slot, 3, "Magikarp must drag-drop to empty bench slot 3");

  // Milotic ex Bench ability must emit ab:1 and attach Water energy to Bench slot 1
  const miloticAb = legal.find((a) => a.kind === "ability" && a.key === "ab:1");
  assert.ok(miloticAb, "Milotic ex Bench slot 1 must emit ab:1 ability");
  applyPlayAction(s, 0, miloticAb);
  assert.equal(s.board[0][1].energy, 1, "Milotic ex Bench ability must attach 1 Water energy");

  // All Tools (even Stage-2 Air Balloon / Bench-only Poncho) attachable to ANY ally slot for human player
  for (const toolCard of [airBalloon, poncho]) {
    const tAct = legal.find((a) => a.kind === "trainer" && a.uid === toolCard.uid);
    assert.ok(tAct && tAct.targets.includes(0) && tAct.targets.includes(1), `${toolCard.name} must allow attaching to Basic Active & Bench slots`);
  }

  // Turn 1 trainers (Pokedex, Hand Scope, Will, Eevee Bag, X Speed even before Bench/Retreat) all playable by human
  for (const tCard of [pokedex, handScope, willCard, eeveeBag, xSpeed]) {
    assert.ok(legal.some((a) => a.kind === "trainer" && a.uid === tCard.uid), `${tCard.name} must be playable on Turn 1 for human`);
  }
  applyPlayAction(s, 0, legal.find((a) => a.uid === pokedex.uid));
  assert.match(s.logs[s.logs.length - 1].text, /查看牌庫上方/, "Pokedex trnKind===8 must reveal and log top deck cards");

  // Magikarp -> Mega Gyarados ex evolution check
  applyPlayAction(s, 0, karpAct);
  assert.equal(s.board[0][3].card.cardId, "A1-077");
  s.turn = 3;
  s.sideTurns[0] = 2;
  s.hands[0] = [megaGyarados];
  legal = getLegalActions(s, 0);
  const megaEvo = legal.find((a) => a.kind === "evolve" && a.boardSlot === 3);
  assert.ok(megaEvo, "Magikarp placed on earlier turn must evolve into Mega Gyarados ex");

  // 2. Bench-damaged heal (Shaymin), 1-ally heal (Sylveon), self-swap (Solgaleo ex), unlimited Wash Out (Vaporeon), Porygon, Fossil discard & retreat lock
  const shaymin = findP("A2-022");
  const sylveon = findP("B3b-030");
  const solgaleo = findP("A3-122");
  const vaporeon = findP("A1a-019");
  const porygon = findP("A1-209");
  const fossil = findP("A1-218");

  s.abilityUsedMask = 0;
  s.board[0][0] = { occ: true, card: fossil, hp: 40, maxHp: 40, energy: 1, ePack: 1 << 2, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][1] = { occ: true, card: shaymin, hp: shaymin.hp, maxHp: shaymin.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][2] = { occ: true, card: solgaleo, hp: solgaleo.hp - 30, maxHp: solgaleo.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][3] = { occ: true, card: sylveon, hp: sylveon.hp, maxHp: sylveon.hp, energy: 0, ePack: 0, tool: 1, tool2: 0, toolName1: "毒針", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };

  legal = getLegalActions(s, 0);
  assert.equal(legal.some((a) => a.kind === "retreat"), false, "Fossil Active must never retreat");
  assert.ok(legal.some((a) => a.key === "ab:fossil:0"), "Fossil Active with Bench must offer ab:fossil:0 discard");
  assert.ok(legal.some((a) => a.key === "ab:1"), "Shaymin must be usable when ONLY Bench slot 2 is damaged");
  const sylvAb = legal.find((a) => a.key === "ab:3");
  assert.ok(sylvAb && sylvAb.targets.includes(2), "Sylveon with tool must allow healing damaged Bench slot 2");
  const solgAb = legal.find((a) => a.key === "ab:2");
  assert.ok(solgAb && !solgAb.targets, "Solgaleo ex Rising Road swaps itself into Active without extra target prompt");
  applyPlayAction(s, 0, solgAb);
  assert.equal(s.board[0][0].card.cardId, "A3-122", "Solgaleo ex must now be in Active slot 0");
  assert.equal(s.board[0][2].card.cardId, "A1-218", "Fossil must now be on Bench slot 2");
  legal = getLegalActions(s, 0);
  const fossilBenchAb = legal.find((a) => a.key === "ab:fossil:2");
  assert.ok(fossilBenchAb, "Bench Fossil must emit ab:fossil:2 discard ability");
  applyPlayAction(s, 0, fossilBenchAb);
  assert.equal(s.board[0][2].occ, false, "Discarding Bench Fossil must clear slot 2");

  // Unlimited Vaporeon Wash Out + Porygon Data Scan
  s.abilityUsedMask = 0;
  s.board[0][0] = { occ: true, card: suicune, hp: suicune.hp, maxHp: suicune.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][1] = { occ: true, card: vaporeon, hp: vaporeon.hp, maxHp: vaporeon.hp, energy: 2, ePack: 2 << (2 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][2] = { occ: true, card: porygon, hp: porygon.hp, maxHp: porygon.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  for (let mv = 0; mv < 2; mv++) {
    const wash = getLegalActions(s, 0).find((a) => a.key === "ab:1");
    assert.ok(wash, `Vaporeon Wash Out #${mv + 1} must remain usable`);
    applyPlayAction(s, 0, { ...wash, targetSlot: 1 });
  }
  assert.equal(s.board[0][0].energy, 2, "Vaporeon Wash Out must move multiple [Water] energies in 1 turn");
  const poryAb = getLegalActions(s, 0).find((a) => a.key === "ab:2");
  assert.ok(poryAb, "Porygon Data Scan must be emitted");
  applyPlayAction(s, 0, poryAb);
  assert.match(s.logs[s.logs.length - 1].text, /查看了自己牌庫頂/, "Porygon Data Scan must log top deck card");

  // 3. Galarian Zigzagoon + Kommo-o missing-pre-evo evolution fallbacks
  const evoDeck = {
    cards: [
      { id: "B4-095", count: 1 }, { id: "B4-096", count: 1 }, { id: "B4-097", count: 1 },
      { id: "A3-125", count: 1 }, { id: "A3-126", count: 1 }, { id: "A3-127", count: 1 },
      ...Array(14).fill({ id: "A1-001", count: 1 })
    ],
    energy: ["Darkness"]
  };
  const es = createPlaySession({ playerDeck: evoDeck, aiDeck, firstPlayer: 0, cardById, seed: 5 });
  const epool = [...es.hands[0], ...es.libs[0]];
  es.phase = "player_turn";
  es.cur = 0;
  es.turn = 3;
  es.sideTurns = [2, 1];
  const gZig = epool.find((x) => x.cardId === "B4-095");
  const gLin = epool.find((x) => x.cardId === "B4-096");
  const gObs = epool.find((x) => x.cardId === "B4-097");
  const jang = epool.find((x) => x.cardId === "A3-125");
  const haka = epool.find((x) => x.cardId === "A3-126");
  const komm = epool.find((x) => x.cardId === "A3-127");
  es.board[0][0] = { occ: true, card: gZig, hp: gZig.hp, maxHp: gZig.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  es.board[0][1] = { occ: true, card: jang, hp: jang.hp, maxHp: jang.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  es.hands[0] = [gLin, haka];
  legal = getLegalActions(es, 0);
  assert.ok(legal.some((a) => a.kind === "evolve" && a.boardSlot === 0 && a.uid === gLin.uid), "Galarian Zigzagoon -> Galarian Linoone must evolve despite missing space in raw evolvesFrom");
  assert.ok(legal.some((a) => a.kind === "evolve" && a.boardSlot === 1 && a.uid === haka.uid), "Jangmo-o -> Hakamo-o must evolve despite null evolvesFrom in cards.json");
  applyPlayAction(es, 0, legal.find((a) => a.uid === gLin.uid));
  applyPlayAction(es, 0, getLegalActions(es, 0).find((a) => a.uid === haka.uid));
  es.turn = 5;
  es.sideTurns[0] = 3;
  es.hands[0] = [gObs, komm];
  legal = getLegalActions(es, 0);
  assert.ok(legal.some((a) => a.kind === "evolve" && a.boardSlot === 0 && a.uid === gObs.uid), "Galarian Linoone -> Galarian Obstagoon must evolve");
  assert.ok(legal.some((a) => a.kind === "evolve" && a.boardSlot === 1 && a.uid === komm.uid), "Hakamo-o -> Kommo-o must evolve");

  // 4. Verify main.mjs exports/handlers match views.mjs play-open-slot-menu & .ptcgp-ability-pill
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  assert.match(mainSrc, /action === 'play-open-slot-menu'/, "main.mjs must handle play-open-slot-menu");
  assert.match(mainSrc, /\.ptcgp-ability-pill/, "main.mjs pointerdown must exclude .ptcgp-ability-pill");
});

test("PTCGP win-condition tie-break, score cap <=3, no post-win checkup, promote/gust recovery, popsicle non-duplication, and 10-seed Top-10 fuzz", async () => {
  const {
    applyPlayAction,
    applyPlayerChoice,
    applyPlayerEnergyPick,
    applyPlayerHandPick,
    applyPlayerSlotPick,
    autoSetupPlayer,
    confirmPlayerSetup,
    createPlaySession,
    finishPlayerHandPick,
    finishPlayerSlotPick,
    getLegalActions,
    getRecommendedAction,
    resolveGustChoice,
    resolvePromoteChoice,
    stepAiTurn
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const metaTop = JSON.parse(await readFile(new URL("../public/data/meta.top.json", import.meta.url), "utf8"));

  const mkDeck = (ids, energy = ["Fire", "Water"]) => ({
    cards: ids.map((id) => ({ id, count: 1 })),
    energy
  });

  const allCardsOf = (sess, side) => [
    ...sess.hands[side],
    ...sess.libs[side],
    ...sess.board[side].filter((x) => x.occ).map((x) => x.card)
  ];

  // 1. Score cap <= 3: Mega Charizard Y ex (prize 3, 50 recoil) KOs Player ex (prize 2) & self-KOs when both at 2 points -> 3:3 Draw (NEVER 5:4!)
  const charDeckIds = ["B1a-014", "A1-004", "B2-145", "P-A-007", "P-A-007", ...Array(15).fill("A1-001")];
  const waterDeckIds = ["B2a-127", "B3b-015", "B2-145", "P-A-007", "P-A-007", ...Array(15).fill("A1-077")];
  const sCap = createPlaySession({
    playerDeck: mkDeck(waterDeckIds, ["Water"]),
    aiDeck: mkDeck(charDeckIds, ["Fire"]),
    firstPlayer: 1,
    cardById,
    seed: 101
  });
  autoSetupPlayer(sCap);
  const pPool = allCardsOf(sCap, 0);
  const aPool = allCardsOf(sCap, 1);
  const megaZard = aPool.find((c) => c.cardId === "B1a-014");
  const aiBench = aPool.find((c) => c.cardId === "A1-004");
  const suicune = pPool.find((c) => c.cardId === "B2a-127");
  const milotic = pPool.find((c) => c.cardId === "B3b-015");
  sCap.phase = "ai_turn";
  sCap.cur = 1;
  sCap.turn = 12;
  sCap.sideTurns = [6, 6];
  sCap.points = [2, 2];
  sCap.board[0][0] = { occ: true, card: suicune, hp: 50, maxHp: suicune.hp, energy: 2, ePack: 2 << (2 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sCap.board[0][1] = { occ: true, card: milotic, hp: milotic.hp, maxHp: milotic.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sCap.board[1][0] = { occ: true, card: megaZard, hp: 50, maxHp: megaZard.hp, energy: 4, ePack: 4 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sCap.board[1][1] = { occ: true, card: aiBench, hp: aiBench.hp, maxHp: aiBench.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sCap.board[1][2] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  sCap.board[1][3] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  const zardAtk = getLegalActions(sCap, 1).find((a) => a.kind === "attack");
  assert.ok(zardAtk, "Mega Charizard Y ex must have its Crimson Dive attack ready");
  applyPlayAction(sCap, 1, zardAtk);
  assert.equal(sCap.phase, "finished");
  assert.equal(sCap.points[0], 3, "player score must clamp strictly to 3 (never 5)");
  assert.equal(sCap.points[1], 3, "AI score must clamp strictly to 3 (never 4)");
  assert.equal(sCap.winner, 2, "1-vs-1 win conditions (both 3 pts + both have bench) must be a Draw");

  // 2. PTCGP 2-vs-1 Win-Condition Tie-Break: Player hits 3 pts AND wipes AI's last Pokemon (2 conds), while AI hits 3 pts via recoil (1 cond, Player has Bench) -> Player WINS!
  const sTie = createPlaySession({
    playerDeck: mkDeck(charDeckIds, ["Fire"]),
    aiDeck: mkDeck(waterDeckIds, ["Water"]),
    firstPlayer: 0,
    cardById,
    seed: 102
  });
  autoSetupPlayer(sTie);
  const tpPool = allCardsOf(sTie, 0);
  const taPool = allCardsOf(sTie, 1);
  const pZard = tpPool.find((c) => c.cardId === "B1a-014");
  const pBench = tpPool.find((c) => c.cardId === "A1-004");
  const aSuicune = taPool.find((c) => c.cardId === "B2a-127");
  sTie.phase = "player_turn";
  sTie.cur = 0;
  sTie.turn = 6;
  sTie.sideTurns = [3, 3];
  sTie.points = [1, 2];
  sTie.board[0][0] = { occ: true, card: pZard, hp: 50, maxHp: pZard.hp, energy: 4, ePack: 4 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sTie.board[0][1] = { occ: true, card: pBench, hp: pBench.hp, maxHp: pBench.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sTie.board[1][0] = { occ: true, card: aSuicune, hp: 50, maxHp: aSuicune.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  for (let b = 1; b < 4; b++) sTie.board[1][b] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  applyPlayAction(sTie, 0, getLegalActions(sTie, 0).find((a) => a.kind === "attack"));
  assert.equal(sTie.phase, "finished");
  assert.equal(sTie.points[0], 3);
  assert.equal(sTie.points[1], 3);
  assert.equal(sTie.winner, 0, "2 win conditions (3 pts + opponent empty board) MUST beat 1 win condition (3 pts)");

  // 3. No Post-Win Poison Checkup Robbing Victory: Poisoned Player at 10 HP KOs AI Active to reach 3 points -> Player WINS cleanly!
  const sNoCheckup = createPlaySession({
    playerDeck: mkDeck(waterDeckIds, ["Water"]),
    aiDeck: mkDeck(charDeckIds, ["Fire"]),
    firstPlayer: 0,
    cardById,
    seed: 103
  });
  autoSetupPlayer(sNoCheckup);
  const npPool = allCardsOf(sNoCheckup, 0);
  const naPool = allCardsOf(sNoCheckup, 1);
  const npSuicune = npPool.find((c) => c.cardId === "B2a-127");
  const naBench = naPool.find((c) => c.cardId === "A1-004");
  sNoCheckup.phase = "player_turn";
  sNoCheckup.cur = 0;
  sNoCheckup.turn = 4;
  sNoCheckup.sideTurns = [2, 2];
  sNoCheckup.points = [2, 2];
  sNoCheckup.board[0][0] = { occ: true, card: npSuicune, hp: 10, maxHp: npSuicune.hp, energy: 2, ePack: 2 << (2 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 1, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sNoCheckup.board[0][1] = { occ: true, card: npPool.find((c) => c.cardId === "B3b-015"), hp: 140, maxHp: 140, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sNoCheckup.board[1][0] = { occ: true, card: naBench, hp: 10, maxHp: naBench.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sNoCheckup.board[1][1] = { occ: true, card: naPool.find((c) => c.cardId === "A1-001"), hp: 70, maxHp: 70, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  applyPlayAction(sNoCheckup, 0, getLegalActions(sNoCheckup, 0).find((a) => a.kind === "attack"));
  assert.equal(sNoCheckup.phase, "finished");
  assert.equal(sNoCheckup.winner, 0, "Poison checkup MUST NOT run after attack already achieved victory");
  assert.equal(sNoCheckup.points[1], 2, "AI must NOT receive post-win poison KO points");

  // 4. Self-KO Promote Recovery (pendingEndTurnCheckup): Player attacks & self-KOs via recoil -> promote MUST hand turn to AI (no free 2nd turn!)
  const sSelfKo = createPlaySession({
    playerDeck: mkDeck(charDeckIds, ["Fire"]),
    aiDeck: mkDeck(waterDeckIds, ["Water"]),
    firstPlayer: 0,
    cardById,
    seed: 104
  });
  autoSetupPlayer(sSelfKo);
  const skp = allCardsOf(sSelfKo, 0);
  const ska = allCardsOf(sSelfKo, 1);
  sSelfKo.phase = "player_turn";
  sSelfKo.cur = 0;
  sSelfKo.turn = 4;
  sSelfKo.sideTurns = [2, 2];
  sSelfKo.points = [0, 0];
  sSelfKo.board[0][0] = { occ: true, card: skp.find((c) => c.cardId === "B1a-014"), hp: 50, maxHp: 250, energy: 4, ePack: 4 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sSelfKo.board[0][1] = { occ: true, card: skp.find((c) => c.cardId === "A1-004"), hp: 60, maxHp: 60, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sSelfKo.board[1][0] = { occ: true, card: ska.find((c) => c.cardId === "B2a-127"), hp: 200, maxHp: 200, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sSelfKo.board[1][1] = { occ: true, card: ska.find((c) => c.cardId === "B3b-015"), hp: 140, maxHp: 140, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  // Give player card prize 1 so AI doesn't hit 3 pts on recoil self-KO
  sSelfKo.board[0][0].card = { ...sSelfKo.board[0][0].card, prize: 1 };
  applyPlayAction(sSelfKo, 0, getLegalActions(sSelfKo, 0).find((a) => a.kind === "attack"));
  assert.equal(sSelfKo.phase, "need_promote", "Player self-KO with Bench must pause for manual promote");
  assert.equal(resolvePromoteChoice(sSelfKo, 1), true);
  assert.equal(sSelfKo.phase, "ai_turn", "Promoting after self-KO attack MUST transition to AI turn (never a free 2nd Player turn)");
  assert.equal(sSelfKo.cur, 1);

  // 5. Popsicle (B2-145) never duplicates into both discard and hand + Turn 1 Supporter works (1/turn)
  for (let seed = 1; seed <= 8; seed++) {
    const sPop = createPlaySession({
      playerDeck: mkDeck(waterDeckIds, ["Water"]),
      aiDeck: mkDeck(charDeckIds, ["Fire"]),
      firstPlayer: 0,
      cardById,
      seed
    });
    autoSetupPlayer(sPop);
    confirmPlayerSetup(sPop);
    // Turn 1 first player: Supporter allowed, Energy & Attack blocked
    const spAll = allCardsOf(sPop, 0);
    const prof = spAll.find((c) => c.cardId === "P-A-007");
    const pop = spAll.find((c) => c.cardId === "B2-145");
    sPop.hands[0] = [prof, { ...prof, uid: 99 }, pop];
    sPop.board[0][0].hp = Math.max(10, sPop.board[0][0].maxHp - 30);
    const t1Acts = getLegalActions(sPop, 0);
    assert.equal(t1Acts.some((a) => a.kind === "attach_energy"), false, "Turn 1 must block Energy Zone attach");
    assert.equal(t1Acts.some((a) => a.kind === "attack"), false, "Turn 1 must block Attack");
    const profAct = t1Acts.find((a) => a.kind === "trainer" && a.uid === prof.uid);
    assert.ok(profAct, "Turn 1 first-player Supporter MUST be playable");
    applyPlayAction(sPop, 0, profAct);
    assert.equal(getLegalActions(sPop, 0).some((a) => a.kind === "trainer" && a.uid === 99), false, "2nd Supporter on same turn MUST be blocked");

    const popAct = getLegalActions(sPop, 0).find((a) => a.kind === "trainer" && a.uid === pop.uid);
    assert.ok(popAct, "Popsicle must be playable when Active is damaged");
    const discBefore = sPop.discards[0].length;
    applyPlayAction(sPop, 0, popAct);
    const inHand = sPop.hands[0].some((c) => c.uid === pop.uid);
    const inDiscard = sPop.discards[0].slice(discBefore).some((c) => c.uid === pop.uid);
    assert.notEqual(inHand, inDiscard, "Popsicle MUST be in hand XOR discard (never duplicated into both!)");
  }

  // 6. 10-seed full Player-vs-AI fuzz across diverse Top-10 decks (0 empty-Active stalls, 0 points > 3, 0 zombie 0-HP Pokemon, 0 crashes)
  for (let i = 0; i < 10; i++) {
    const deckA = metaTop.entries[i % metaTop.entries.length];
    const deckB = metaTop.entries[(i + 3) % metaTop.entries.length];
    const fs = createPlaySession({
      playerDeck: { id: deckA.id, name: deckA.name, ...deckA.representative },
      aiDeck: { id: deckB.id, name: deckB.name, ...deckB.representative },
      firstPlayer: i % 2,
      cardById,
      seed: 700 + i * 17
    });
    autoSetupPlayer(fs);
    confirmPlayerSetup(fs);
    let guard = 0;
    while (fs.phase !== "finished" && guard < 1500) {
      guard++;
      assert.ok(fs.points[0] <= 3 && fs.points[1] <= 3, `seed ${i}: points exceeded 3 (${fs.points[0]}:${fs.points[1]})`);
      if (fs.phase === "player_turn") {
        assert.ok(fs.board[0][0].occ && fs.board[0][0].hp > 0, `seed ${i}: Player Active empty or 0 HP during player_turn`);
        assert.ok(fs.board[1][0].occ && fs.board[1][0].hp > 0, `seed ${i}: AI Active empty or 0 HP during player_turn`);
        for (let p = 0; p < 2; p++) for (let b = 1; b < 4; b++) {
          if (fs.board[p][b].occ) assert.ok(fs.board[p][b].hp > 0, `seed ${i}: zombie 0-HP Pokemon on bench`);
        }
        const rec = getRecommendedAction(fs, 0, fs.playerWeights) || { kind: "end_turn" };
        const act = rec.targetType === "rare_candy"
          ? { ...rec, rareCandyPair: rec.targets?.[0] }
          : (rec.targets?.length ? { ...rec, targetSlot: rec.targets[0] } : rec);
        applyPlayAction(fs, 0, act);
      } else if (fs.phase === "ai_turn") {
        assert.ok(fs.board[1][0].occ && fs.board[1][0].hp > 0, `seed ${i}: AI Active empty or 0 HP during ai_turn`);
        stepAiTurn(fs);
      } else if (fs.phase === "need_promote") {
        const slot = [1, 2, 3].find((b) => fs.board[0][b].occ);
        assert.ok(slot, `seed ${i}: need_promote with no bench Pokemon`);
        assert.equal(resolvePromoteChoice(fs, slot), true);
      } else if (fs.phase === "need_gust_pick") {
        const slot = [1, 2, 3].find((b) => fs.board[0][b].occ);
        assert.ok(slot, `seed ${i}: need_gust_pick with no bench Pokemon`);
        assert.equal(resolveGustChoice(fs, slot), true);
      } else if (fs.phase === "need_energy_pick") {
        const slot = fs.pendingEnergyPick?.options?.[0];
        assert.ok(slot != null, `seed ${i}: need_energy_pick with no eligible slot`);
        assert.equal(applyPlayerEnergyPick(fs, slot), true);
      } else if (fs.phase === "need_hand_pick") {
        const uid = fs.pendingHandPick?.eligibleUids?.[0];
        assert.equal(uid != null ? applyPlayerHandPick(fs, uid) : finishPlayerHandPick(fs), true);
      } else if (fs.phase === "need_choice") {
        const opt = fs.pendingChoice?.options?.[0];
        assert.ok(opt, `seed ${i}: need_choice with no options`);
        assert.equal(applyPlayerChoice(fs, opt.id), true);
      } else if (fs.phase === "need_slot_pick") {
        const slot = fs.pendingSlotPick?.options?.[0];
        assert.equal(slot != null ? applyPlayerSlotPick(fs, fs.pendingSlotPick.side, slot) : finishPlayerSlotPick(fs), true);
      } else {
        assert.fail(`seed ${i}: unexpected phase ${fs.phase}`);
      }
    }
    assert.equal(fs.phase, "finished", `seed ${i}: match did not finish within 1500 steps (phase=${fs.phase}, turn=${fs.turn})`);
    assert.ok(fs.points[0] <= 3 && fs.points[1] <= 3, `seed ${i}: final score must stay <= 3`);
    assert.ok([0, 1, 2].includes(fs.winner), `seed ${i}: valid winner must be recorded`);
  }

  // 7. Verify main.mjs Desktop/Mobile split & Live Card Inspector hooks
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  assert.match(mainSrc, /is-ptcgp-mobile-play/, "main.mjs must toggle is-ptcgp-mobile-play");
  assert.match(mainSrc, /renderPlayInspectorBody/, "main.mjs must import & use renderPlayInspectorBody");
  assert.match(mainSrc, /play-inspector-body/, "main.mjs must live-update #play-inspector-body on desktop hover");
  assert.match(mainSrc, /addEventListener\('pointerover'/, "main.mjs must bind pointerover for 0-flicker desktop card inspection");
  assert.match(mainSrc, /ENERGY_BEAM_PALETTE/, "main.mjs must map energy types to dynamic SVG drag beam colors");
  assert.match(mainSrc, /shape-rendering="crispEdges"/, "main.mjs energy tether must use crispEdges pixel rendering");
  assert.doesNotMatch(mainSrc, /<circle cx=/, "main.mjs energy tether must use square pixel reticles without neon circles");
  assert.match(mainSrc, /ghost\.dataset\.energyType/, "main.mjs must stamp data-energy-type on dragged energy ghost orb");
});

test("deck-evolution trainers: Wallace (米可利) works on Turn 1 & newly placed Water<=50HP with gold targets; Quick-Grow Extract (早熟精華) requires prev turn", async () => {
  const {
    applyPlayAction,
    autoSetupPlayer,
    computePlayDropZones,
    confirmPlayerSetup,
    createPlaySession,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const wallaceDeck = {
    cards: [
      { id: "B3b-014", count: 2 }, // Feebas (30 HP Water)
      { id: "B3b-015", count: 2 }, // Milotic ex (Stage 1 Water)
      { id: "A1-077", count: 2 },  // Magikarp (30 HP Water)
      { id: "B1-052", count: 2 },  // Mega Gyarados ex (Stage 1 Water)
      { id: "B3b-085", count: 2 }, // Wallace (米可利)
      { id: "B2a-127", count: 2 }, // Suicune ex (140 HP Water — >50 HP must NOT be targeted!)
      ...Array(8).fill({ id: "P-A-007", count: 1 })
    ],
    energy: ["Water"]
  };
  const aiDeck = { cards: Array(20).fill({ id: "A1-004", count: 1 }), energy: ["Fire"] };

  const sw = createPlaySession({ playerDeck: wallaceDeck, aiDeck, firstPlayer: 0, cardById, seed: 28 });
  autoSetupPlayer(sw);
  confirmPlayerSetup(sw);
  assert.equal(sw.turn, 1);
  assert.equal(sw.sideTurns[0], 1);

  const allW = [...sw.hands[0], ...sw.libs[0], ...sw.board[0].filter((x) => x.occ).map((x) => x.card)];
  const feebas = allW.find((c) => c.cardId === "B3b-014");
  const magikarp = allW.find((c) => c.cardId === "A1-077");
  const suicune = allW.find((c) => c.cardId === "B2a-127");
  const milotic = allW.find((c) => c.cardId === "B3b-015");
  const megaGyarados = allW.find((c) => c.cardId === "B1-052");
  const wallace = allW.find((c) => c.cardId === "B3b-085");

  // Turn 1 board: Active Feebas (30 HP), Bench 1 Suicune ex (140 HP), Bench 2 Magikarp placed THIS Turn 1
  sw.board[0][0] = { occ: true, card: feebas, hp: 30, maxHp: 30, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  sw.board[0][1] = { occ: true, card: suicune, hp: 140, maxHp: 140, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sw.board[0][2] = { occ: true, card: magikarp, hp: 30, maxHp: 30, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  sw.board[0][3] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  sw.hands[0] = [wallace];
  sw.libs[0] = [milotic, megaGyarados];

  const wAct = getLegalActions(sw, 0).find((a) => a.kind === "trainer" && a.uid === wallace.uid);
  assert.ok(wAct, "Wallace (米可利) MUST be playable on Turn 1!");
  assert.equal(wAct.targetType, "ally");
  assert.deepEqual(wAct.targets, [0, 2], "Wallace must target Feebas (0) and newly placed Magikarp (2), excluding Suicune ex (>50 HP)");

  const wDrops = computePlayDropZones(sw, { kind: "hand", uid: wallace.uid });
  assert.equal(wDrops.length, 2);
  assert.ok(wDrops.every((d) => d.tone === "gold" && d.zoneType === "board"), "Wallace drop zones must glow gold");

  // Evolve newly placed Bench slot 2 Magikarp -> Mega Gyarados ex on Turn 1!
  applyPlayAction(sw, 0, { ...wAct, targetSlot: 2 });
  assert.equal(sw.board[0][2].card.cardId, "B1-052", "Wallace must evolve chosen Bench Magikarp directly into Mega Gyarados ex from deck on Turn 1");
  assert.equal(sw.libs[0].some((c) => c.uid === megaGyarados.uid), false, "Evolved card must be removed from deck");

  // Quick-Grow Extract (B1a-067 早熟精華): blocked on Turn 1 & newly placed Grass, works on Turn 3+ with target selection
  const grassDeck = {
    cards: [
      { id: "A1-001", count: 2 },  // Bulbasaur (Grass Basic)
      { id: "A1-002", count: 2 },  // Ivysaur (Grass Stage 1)
      { id: "B1a-067", count: 2 }, // Quick-Grow Extract (早熟精華)
      ...Array(14).fill({ id: "P-A-007", count: 1 })
    ],
    energy: ["Grass"]
  };
  const sg = createPlaySession({ playerDeck: grassDeck, aiDeck, firstPlayer: 0, cardById, seed: 29 });
  autoSetupPlayer(sg);
  confirmPlayerSetup(sg);
  const allG = [...sg.hands[0], ...sg.libs[0], ...sg.board[0].filter((x) => x.occ).map((x) => x.card)];
  const bulba1 = allG.filter((c) => c.cardId === "A1-001")[0];
  const bulba2 = allG.filter((c) => c.cardId === "A1-001")[1];
  const ivy = allG.find((c) => c.cardId === "A1-002");
  const extract = allG.find((c) => c.cardId === "B1a-067");
  sg.board[0][0] = { occ: true, card: bulba1, hp: bulba1.hp, maxHp: bulba1.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  sg.hands[0] = [extract];
  sg.libs[0] = [ivy];
  assert.equal(getLegalActions(sg, 0).some((a) => a.uid === extract.uid), false, "Quick-Grow Extract MUST be blocked on Turn 1");

  // Advance to player's 2nd turn (turn 3, sideTurns[0] = 2): slot 0 eligible, newly placed slot 1 NOT eligible
  sg.turn = 3;
  sg.sideTurns[0] = 2;
  sg.board[0][1] = { occ: true, card: bulba2, hp: bulba2.hp, maxHp: bulba2.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 3 };
  const eAct = getLegalActions(sg, 0).find((a) => a.kind === "trainer" && a.uid === extract.uid);
  assert.ok(eAct, "Quick-Grow Extract must be playable on Turn 3+ for previous-turn Grass Pokemon");
  assert.deepEqual(eAct.targets, [0], "Quick-Grow Extract must exclude newly placed Turn 3 Bulbasaur on slot 1");
  applyPlayAction(sg, 0, { ...eAct, targetSlot: 0 });
  assert.equal(sg.board[0][0].card.cardId, "A1-002", "Quick-Grow Extract must evolve slot 0 Bulbasaur into Ivysaur from deck");
});

test("Ho-Oh ex (鳳王ex) manual bench energy attachment (need_energy_pick) lets player assign [Fire][Water][Lightning] to Dratini (迷你龍) or split across Basic Bench", async () => {
  const {
    applyPlayAction,
    applyPlayerEnergyPick,
    autoSetupPlayer,
    createPlaySession,
    decodeSlotEnergyList,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const dratiniRaw = cards.find((c) => c.name === "迷你龍");
  const dragonairRaw = cards.find((c) => c.name === "哈克龍");
  const charmanderRaw = cards.find((c) => c.name === "小火龍");
  assert.ok(dratiniRaw && dragonairRaw && charmanderRaw, "cards.json must include Dratini, Dragonair, and Charmander");

  const hoohDeck = {
    cards: [
      { id: "A4-034", count: 2 },          // Ho-Oh ex (鳳王ex)
      { id: dratiniRaw.id, count: 2 },     // Dratini (迷你龍, Basic)
      { id: dragonairRaw.id, count: 2 },   // Dragonair (Stage 1 — must be excluded by Ho-Oh ex!)
      { id: charmanderRaw.id, count: 2 },  // Charmander (小火龍, Basic)
      ...Array(12).fill({ id: "P-A-007", count: 1 })
    ],
    energy: ["Fire", "Water", "Lightning"]
  };
  const aiDeck = { cards: Array(20).fill({ id: "A1-001", count: 1 }), energy: ["Grass"] };

  // Case A: 2 Basic Bench (Dratini slot 1, Charmander slot 2) + 1 Stage-1 Bench (Dragonair slot 3) -> Ho-Oh ex pauses in need_energy_pick with options [1, 2] and queue [Fire(1), Water(2), Lightning(3)]
  const s = createPlaySession({ playerDeck: hoohDeck, aiDeck, firstPlayer: 0, cardById, seed: 30 });
  autoSetupPlayer(s);
  const allP = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
  const hooh = allP.find((c) => c.cardId === "A4-034");
  const dratini = allP.find((c) => c.cardId === dratiniRaw.id);
  const dragonair = allP.find((c) => c.cardId === dragonairRaw.id);
  const charmander = allP.find((c) => c.cardId === charmanderRaw.id);
  s.phase = "player_turn";
  s.cur = 0;
  s.turn = 4;
  s.sideTurns = [2, 2];
  s.board[0][0] = { occ: true, card: hooh, hp: hooh.hp, maxHp: hooh.hp, energy: 3, ePack: 3 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][1] = { occ: true, card: dratini, hp: dratini.hp, maxHp: dratini.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][2] = { occ: true, card: charmander, hp: charmander.hp, maxHp: charmander.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[0][3] = { occ: true, card: dragonair, hp: dragonair.hp, maxHp: dragonair.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s.board[1][0].hp = 200;
  s.board[1][0].maxHp = 200;

  const hoohAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
  assert.ok(hoohAtk, "Ho-Oh ex attack must be legal with 3 energy");
  applyPlayAction(s, 0, hoohAtk);

  assert.equal(s.phase, "need_energy_pick", "Ho-Oh ex must enter need_energy_pick when >=2 Basic Bench exist");
  assert.deepEqual(s.pendingEnergyPick.options, [1, 2], "Only Basic Bench slots (Dratini=1, Charmander=2) are eligible; Stage-1 Dragonair=3 excluded");
  assert.deepEqual(s.pendingEnergyPick.queue.map((q) => q.etype), [1, 2, 3], "Queue must be [Fire(1), Water(2), Lightning(3)]");
  assert.equal(getLegalActions(s, 0).length, 0, "Normal turn actions must pause during need_energy_pick");
  assert.equal(applyPlayerEnergyPick(s, 3), false, "Picking ineligible Stage-1 slot 3 must be rejected");

  // Assign Fire -> Charmander (slot 2), Water -> Dratini (slot 1), Lightning -> Dratini (slot 1)
  assert.equal(applyPlayerEnergyPick(s, 2), true);
  assert.equal(s.phase, "need_energy_pick", "Must remain in need_energy_pick after 1st pick");
  assert.equal(s.pendingEnergyPick.queue.length, 2);

  assert.equal(applyPlayerEnergyPick(s, 1), true);
  assert.equal(s.phase, "need_energy_pick", "Must remain in need_energy_pick after 2nd pick");
  assert.equal(s.pendingEnergyPick.queue.length, 1);

  assert.equal(applyPlayerEnergyPick(s, 1), true);
  assert.equal(s.pendingEnergyPick, null, "pendingEnergyPick must clear after 3rd pick");
  assert.equal(s.phase, "ai_turn", "Turn checkup & handoff to AI must fire cleanly right after 3rd pick");
  assert.equal(s.cur, 1);
  assert.deepEqual(decodeSlotEnergyList(s.board[0][1]), ["water", "lightning"], "Dratini must receive chosen Water + Lightning energies");
  assert.deepEqual(decodeSlotEnergyList(s.board[0][2]), ["fire"], "Charmander must receive chosen Fire energy");

  // Case B: Single Basic Bench (only Dratini on slot 1) -> auto-attaches all 3 without stalling
  const s1 = createPlaySession({ playerDeck: hoohDeck, aiDeck, firstPlayer: 0, cardById, seed: 31 });
  autoSetupPlayer(s1);
  const all1 = [...s1.hands[0], ...s1.libs[0], ...s1.board[0].filter((x) => x.occ).map((x) => x.card)];
  const hooh1 = all1.find((c) => c.cardId === "A4-034");
  const dratini1 = all1.find((c) => c.cardId === dratiniRaw.id);
  s1.phase = "player_turn";
  s1.cur = 0;
  s1.turn = 4;
  s1.sideTurns = [2, 2];
  s1.board[0][0] = { occ: true, card: hooh1, hp: hooh1.hp, maxHp: hooh1.hp, energy: 3, ePack: 3 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s1.board[0][1] = { occ: true, card: dratini1, hp: dratini1.hp, maxHp: dratini1.hp, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  s1.board[0][2] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  s1.board[0][3] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  s1.board[1][0].hp = 200;
  s1.board[1][0].maxHp = 200;

  applyPlayAction(s1, 0, getLegalActions(s1, 0).find((a) => a.kind === "attack"));
  assert.equal(s1.phase, "ai_turn", "Single Basic Bench must auto-attach all 3 energies and end turn cleanly");
  assert.deepEqual(decodeSlotEnergyList(s1.board[0][1]), ["fire", "water", "lightning"]);

  // Case C: Empty Bench -> NEVER dumps energies onto Active Ho-Oh ex!
  const s0 = createPlaySession({ playerDeck: hoohDeck, aiDeck, firstPlayer: 0, cardById, seed: 32 });
  autoSetupPlayer(s0);
  const all0 = [...s0.hands[0], ...s0.libs[0], ...s0.board[0].filter((x) => x.occ).map((x) => x.card)];
  const hooh0 = all0.find((c) => c.cardId === "A4-034");
  s0.phase = "player_turn";
  s0.cur = 0;
  s0.turn = 4;
  s0.sideTurns = [2, 2];
  s0.board[0][0] = { occ: true, card: hooh0, hp: hooh0.hp, maxHp: hooh0.hp, energy: 3, ePack: 3 << (1 * 4), tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 1 };
  for (let b = 1; b < 4; b++) s0.board[0][b] = { occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0, shield: 0, shieldEx: 0, retreatTax: 0, costTax: 0, weaken: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0 };
  s0.board[1][0].hp = 200;
  s0.board[1][0].maxHp = 200;
  applyPlayAction(s0, 0, getLegalActions(s0, 0).find((a) => a.kind === "attack"));
  assert.equal(s0.board[0][0].energy, 3, "Ho-Oh ex MUST NOT attach bench-only energies onto Active when Bench is empty");

  // Verify main.mjs wires play-pick-energy
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  assert.match(mainSrc, /action === 'play-pick-energy'/, "main.mjs must handle play-pick-energy");
  assert.match(mainSrc, /applyPlayerEnergyPick/, "main.mjs must import and call applyPlayerEnergyPick");
});

test("v0.0.31 systemic play-engine fidelity: k6_s04 gating, Pokemon Comm/May need_hand_pick, Eevee Bag/Dawn need_choice, Sada/Flute/Elesa/Honey/AreaZero/Lunala, and real discardedEnergies", async () => {
  const {
    applyPlayAction,
    applyPlayerChoice,
    applyPlayerEnergyPick,
    applyPlayerHandPick,
    autoSetupPlayer,
    confirmPlayerSetup,
    createPlaySession,
    decodeSlotEnergyList,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const mkSlot = (card, extras = {}) => ({
    occ: true, card, hp: card.hp, maxHp: card.hp, energy: 0, ePack: 0,
    tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0,
    shield: 0, shieldEx: 0, counter: 0, retreatTax: 0, costTax: 0, weaken: 0,
    nextAtkMod: 0, stackBoost: 0, turnPlaced: 1, ...extras
  });
  const emptySlot = () => ({
    occ: false, card: null, hp: 0, maxHp: 0, energy: 0, ePack: 0,
    tool: 0, tool2: 0, toolName1: "", toolName2: "", status: 0,
    shield: 0, shieldEx: 0, counter: 0, retreatTax: 0, costTax: 0, weaken: 0,
    nextAtkMod: 0, stackBoost: 0, turnPlaced: 0
  });
  const aiDeck = { cards: Array(20).fill({ id: "A1-001", count: 1 }), energy: ["Grass"] };

  // 1. k6_s04: 新星訓練家 (C1-130, >=3 board types), 琴音 (A4-157, Active damaged), 風露 (B4-152, Active Stage 1)
  {
    const deck = {
      cards: [
        { id: "A1-001", count: 2 }, // Grass Basic
        { id: "A1-033", count: 2 }, // Fire Basic
        { id: "A1-053", count: 2 }, // Water Basic
        { id: "A1-034", count: 2 }, // Fire Stage 1 (Charmeleon)
        { id: "C1-130", count: 2 }, // 新星訓練家
        { id: "A4-157", count: 2 }, // 琴音
        { id: "B4-152", count: 2 }, // 風露
        ...Array(6).fill({ id: "P-A-007", count: 1 })
      ],
      energy: ["Fire", "Water", "Grass"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 41 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const grass = pool.find((c) => c.cardId === "A1-001");
    const fire = pool.find((c) => c.cardId === "A1-033");
    const water = pool.find((c) => c.cardId === "A1-053");
    const stg1 = pool.find((c) => c.cardId === "A1-034");
    const nova = pool.find((c) => c.cardId === "C1-130");
    const lyra = pool.find((c) => c.cardId === "A4-157");
    const skyla = pool.find((c) => c.cardId === "B4-152");
    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.hands[0] = [nova, lyra, skyla];
    // Only 2 types (Grass + Fire), Active full HP & Basic -> ALL THREE must be blocked!
    s.board[0] = [mkSlot(grass), mkSlot(fire), emptySlot(), emptySlot()];
    let legal = getLegalActions(s, 0);
    assert.equal(legal.some((a) => a.uid === nova.uid), false, "新星訓練家 must be blocked with only 2 types on board");
    assert.equal(legal.some((a) => a.uid === lyra.uid), false, "琴音 must be blocked when Active is at full HP");
    assert.equal(legal.some((a) => a.uid === skyla.uid), false, "風露 must be blocked when Active is Basic");

    // Add 3rd type (Water) -> 新星訓練家 legal & switches cleanly!
    s.board[0][2] = mkSlot(water);
    legal = getLegalActions(s, 0);
    const novaAct = legal.find((a) => a.uid === nova.uid);
    assert.ok(novaAct, "新星訓練家 must be legal with 3 distinct types on board");
    applyPlayAction(s, 0, { ...novaAct, targetSlot: 2 });
    assert.equal(s.board[0][0].card.cardId, "A1-053", "新星訓練家 must switch chosen Bench Pokémon to Active");

    // Damage Active -> 琴音 legal!
    s.supporterUsed = false;
    s.board[0][0].hp -= 10;
    assert.ok(getLegalActions(s, 0).some((a) => a.uid === lyra.uid), "琴音 must be legal when Active is damaged");

    // Stage 1 Active -> 風露 legal!
    s.board[0][0] = mkSlot(stg1);
    assert.ok(getLegalActions(s, 0).some((a) => a.uid === skyla.uid), "風露 must be legal when Active is Stage 1");
  }

  // 2. 寶可夢通信 (A2-146) & 小遙 (B1-223) need_hand_pick
  {
    const deck = {
      cards: [
        { id: "A1-001", count: 2 },
        { id: "A1-033", count: 2 },
        { id: "A1-053", count: 2 },
        { id: "A1-094", count: 2 },
        { id: "A2-146", count: 2 }, // 寶可夢通信
        { id: "B1-223", count: 2 }, // 小遙
        ...Array(8).fill({ id: "P-A-007", count: 1 })
      ],
      energy: ["Fire"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 42 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const comm = pool.find((c) => c.cardId === "A2-146");
    const may = pool.find((c) => c.cardId === "B1-223");
    const bulba = pool.find((c) => c.cardId === "A1-001");
    const charm = pool.find((c) => c.cardId === "A1-033");
    const squirt = pool.find((c) => c.cardId === "A1-053");
    const pika = pool.find((c) => c.cardId === "A1-094");
    const prof = pool.find((c) => c.cardId === "P-A-007");
    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.board[0] = [mkSlot(bulba), emptySlot(), emptySlot(), emptySlot()];
    s.hands[0] = [comm, charm, squirt, prof];
    s.libs[0] = [pika]; // Only Pikachu in deck

    const commAct = getLegalActions(s, 0).find((a) => a.uid === comm.uid);
    assert.ok(commAct, "寶可夢通信 must be legal with Pokémon in hand");
    applyPlayAction(s, 0, commAct);
    assert.equal(s.phase, "need_hand_pick", "寶可夢通信 must pause in need_hand_pick");
    assert.deepEqual(s.pendingHandPick.eligibleUids.sort((a, b) => a - b), [charm.uid, squirt.uid].sort((a, b) => a - b), "Only Pokémon in hand are eligible");
    assert.equal(applyPlayerHandPick(s, prof.uid), false, "Non-Pokémon hand card must be rejected");
    // Choose Charmander (NOT Squirtle) to swap -> must receive Pikachu and put Charmander back into deck!
    assert.equal(applyPlayerHandPick(s, charm.uid), true);
    assert.equal(s.phase, "player_turn");
    assert.ok(s.hands[0].some((c) => c.uid === pika.uid), "寶可夢通信 must draw Pikachu from deck");
    assert.ok(s.hands[0].some((c) => c.uid === squirt.uid), "Unchosen Squirtle must stay in hand");
    assert.ok(!s.hands[0].some((c) => c.uid === charm.uid) && s.libs[0].some((c) => c.uid === charm.uid), "Chosen Charmander must be returned to deck, never drawn back immediately");

    // 小遙 playable with 0 Pokémon in hand!
    s.hands[0] = [may, prof];
    s.libs[0] = [charm, pika, squirt];
    const mayAct = getLegalActions(s, 0).find((a) => a.uid === may.uid);
    assert.ok(mayAct, "小遙 must be playable even when hand has 0 Pokémon");
    applyPlayAction(s, 0, mayAct);
    assert.equal(s.phase, "need_hand_pick", "小遙 must pause in need_hand_pick after drawing 2 Pokémon");
    assert.equal(s.pendingHandPick.remaining, 2);
    const pick1 = s.pendingHandPick.eligibleUids[0];
    const pick2 = s.pendingHandPick.eligibleUids[1];
    assert.equal(applyPlayerHandPick(s, pick1), true);
    assert.equal(s.phase, "need_hand_pick");
    assert.equal(applyPlayerHandPick(s, pick2), true);
    assert.equal(s.phase, "player_turn");
    assert.equal(s.libs[0].length, 3, "小遙 must return 2 chosen Pokémon back to deck");
  }

  // 3. 伊布包包 (A3b-066) & 小光 (A2-154) need_choice
  {
    const deck = {
      cards: [
        { id: "A1-080", count: 2 }, // Vaporeon (Eevee-evo)
        { id: "A1-033", count: 2 },
        { id: "A3b-066", count: 2 }, // 伊布包包
        { id: "A2-154", count: 2 },  // 小光
        ...Array(12).fill({ id: "P-A-007", count: 1 })
      ],
      energy: ["Fire", "Water"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 43 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const vap = pool.find((c) => c.cardId === "A1-080");
    const charm = pool.find((c) => c.cardId === "A1-033");
    const bag = pool.find((c) => c.cardId === "A3b-066");
    const dawn = pool.find((c) => c.cardId === "A2-154");
    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.board[0] = [
      mkSlot(vap, { hp: vap.hp - 30 }), // Damaged Vaporeon!
      mkSlot(charm, { energy: 2, ePack: (1 << (1 * 4)) | (1 << (2 * 4)) }), // 1 Fire + 1 Water
      emptySlot(), emptySlot()
    ];
    s.hands[0] = [bag, dawn];

    // 伊布包包 lets player choose +10 dmg EVEN when Vaporeon is damaged!
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.uid === bag.uid));
    assert.equal(s.phase, "need_choice", "伊布包包 must pause in need_choice");
    assert.deepEqual(s.pendingChoice.options.map((o) => o.id), ["dmg", "heal"]);
    assert.equal(applyPlayerChoice(s, "dmg"), true);
    assert.equal(s.eeveeBoost, 10, "Choosing dmg mode on 伊布包包 must grant +10 boost without auto-healing");
    assert.equal(s.board[0][0].hp, vap.hp - 30);

    // 小光 pauses in need_choice when bench slot has >=2 energy types
    const dawnAct = getLegalActions(s, 0).find((a) => a.uid === dawn.uid);
    assert.ok(dawnAct && dawnAct.targetType === "bench_energy");
    applyPlayAction(s, 0, { ...dawnAct, targetSlot: 1 });
    assert.equal(s.phase, "need_choice", "小光 must pause in need_choice when bench has Fire + Water");
    assert.deepEqual(s.pendingChoice.options.map((o) => o.energyKey), ["fire", "water"]);
    assert.equal(applyPlayerChoice(s, "2"), true); // Pick Water (2)
    assert.deepEqual(decodeSlotEnergyList(s.board[0][0]), ["water"], "Active must receive chosen Water energy");
    assert.deepEqual(decodeSlotEnergyList(s.board[0][1]), ["fire"], "Bench must keep Fire energy");
  }

  // 4. 奧琳博士 (B3a-072), 寶可夢之笛 (A1a-064), 小菊兒 (B3b-066), 甜甜蜜 (C1-119), 第零區 (B3a-074), 露奈雅拉 (C1-066), & real discardedEnergies (火補丁 B1-217)
  {
    const deck = {
      cards: [
        { id: "B3a-047", count: 2 }, // 轟鳴月 (Ancient)
        { id: "B3a-055", count: 2 }, // 猛雷鼓 (Ancient)
        { id: "C1-066", count: 2 },  // 露奈雅拉 (月輪之翼)
        { id: "A1-033", count: 2 },  // Charmander (Fire)
        { id: "B3a-072", count: 2 }, // 奧琳博士
        { id: "A1a-064", count: 2 }, // 寶可夢之笛
        { id: "B3b-066", count: 2 }, // 小菊兒
        { id: "C1-119", count: 2 },  // 甜甜蜜
        { id: "B3a-074", count: 2 }, // 第零區
        { id: "B1-217", count: 2 }   // 火補丁
      ],
      energy: ["Fire", "Water", "Lightning"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 44 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const moon = pool.find((c) => c.cardId === "B3a-047");
    const bolt = pool.find((c) => c.cardId === "B3a-055");
    const lunala = pool.find((c) => c.cardId === "C1-066");
    const charm = pool.find((c) => c.cardId === "A1-033");
    const sada = pool.find((c) => c.cardId === "B3a-072");
    const flute = pool.find((c) => c.cardId === "A1a-064");
    const elesa = pool.find((c) => c.cardId === "B3b-066");
    const honey = pool.find((c) => c.cardId === "C1-119");
    const area0 = pool.find((c) => c.cardId === "B3a-074");
    const patch = pool.find((c) => c.cardId === "B1-217");

    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.board[0] = [
      mkSlot(charm, { tool: 1, toolName1: "巨大斗篷", hp: charm.hp - 20 }),
      mkSlot(moon, { hp: moon.hp - 20 }),
      mkSlot(bolt),
      emptySlot()
    ];
    s.board[1] = [mkSlot(s.board[1][0].card), emptySlot(), emptySlot(), emptySlot()];
    const foeBasic = s.libs[1].pop();
    s.discards[1].push(foeBasic);
    s.discBasicAny[1] = 1;
    s.hands[0] = [patch, sada, flute, elesa, honey, area0];

    // Real discardedEnergies gating: 火補丁 & 奧琳博士 blocked when 0 energies discarded!
    let legal = getLegalActions(s, 0);
    assert.equal(legal.some((a) => a.uid === patch.uid), false, "火補丁 must be blocked with 0 discarded Fire energy");
    assert.equal(legal.some((a) => a.uid === sada.uid), false, "奧琳博士 must be blocked with 0 discarded energies");

    // 小菊兒 legal when ONLY player's side has a Tool!
    assert.ok(legal.some((a) => a.uid === elesa.uid), "小菊兒 must be legal when only own side has a Tool");
    // 甜甜蜜 must have targetType='ally' with both damaged slots [0, 1]!
    const honeyAct = legal.find((a) => a.uid === honey.uid);
    assert.ok(honeyAct && honeyAct.targetType === "ally");
    assert.deepEqual(honeyAct.targets, [0, 1], "甜甜蜜 must let player pick any damaged ally");

    // 寶可夢之笛: enters need_choice and puts foe discard Basic onto foe Bench!
    applyPlayAction(s, 0, legal.find((a) => a.uid === flute.uid));
    assert.equal(s.phase, "need_choice", "寶可夢之笛 must enter need_choice");
    assert.equal(applyPlayerChoice(s, "0"), true);
    assert.equal(s.board[1][1].occ, true, "寶可夢之笛 must place chosen discard Basic onto opponent Bench");
    assert.equal(s.discards[1].length, 0, "寶可夢之笛 must remove card from real opponent discard pile");

    // Populate real discardedEnergies: [Fire:1, Water:1, Lightning:1] -> 火補丁 & 奧琳博士 become legal!
    s.discardedEnergies[0][1] = 1;
    s.discardedEnergies[0][2] = 1;
    s.discardedEnergies[0][3] = 1;
    s.energyDiscarded[0] = 1;
    assert.ok(getLegalActions(s, 0).some((a) => a.uid === patch.uid), "火補丁 must become legal with discarded Fire energy");
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.uid === patch.uid));
    assert.equal(s.discardedEnergies[0][1], 0, "火補丁 must consume 1 discarded Fire energy");

    // 奧琳博士 takes remaining 2 distinct types (Water + Lightning) and enters need_energy_pick across 2 Ancient Pokémon [1, 2]!
    s.supporterUsed = false;
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.uid === sada.uid));
    assert.equal(s.phase, "need_energy_pick", "奧琳博士 must enter need_energy_pick with 2 Ancient Pokémon");
    assert.deepEqual(s.pendingEnergyPick.options, [1, 2]);
    assert.equal(s.pendingEnergyPick.queue.length, 2);
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(applyPlayerEnergyPick(s, 2), true);
    assert.equal(s.phase, "player_turn");
    assert.equal(s.board[0][1].energy, 1);
    assert.equal(s.board[0][2].energy, 1);

    // 第零區: plays as Stadium and exposes manual `use_stadium` button (does NOT steal Basic automatically on turn start!)
    const basicInHand = s.libs[0].find((c) => c.isPokemon === 1 && c.stage === 0);
    s.hands[0] = [area0, basicInHand];
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.uid === area0.uid));
    assert.equal(s.stadium, 13);
    const stAct = getLegalActions(s, 0).find((a) => a.kind === "use_stadium");
    assert.ok(stAct, "Active stadium 第零區 must expose manual use_stadium action");
    applyPlayAction(s, 0, stAct);
    assert.equal(s.phase, "need_hand_pick", "第零區 manual use must prompt need_hand_pick for Basic");
    assert.equal(applyPlayerHandPick(s, basicInHand.uid), true);
    assert.equal(s.stadiumUsedThisTurn, true);
    assert.equal(getLegalActions(s, 0).some((a) => a.kind === "use_stadium"), false, "Stadium can only be used once per turn");

    // 露奈雅拉:月輪之翼 (C1-066, cost [P][P]) splits Active energies 1-by-1 across Bench via need_energy_pick!
    s.board[0][0] = mkSlot(lunala, { energy: 3, ePack: (2 << (4 * 4)) | (1 << (2 * 4)) }); // 2 Psychic + 1 Water
    s.board[0][1].energy = 0; s.board[0][1].ePack = 0;
    s.board[0][2].energy = 0; s.board[0][2].ePack = 0;
    s.board[1][0].hp = 200; s.board[1][0].maxHp = 200;
    const lunalaAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(lunalaAtk, "Lunala must be able to pay [P][P] for 月輪之翼");
    applyPlayAction(s, 0, lunalaAtk);
    assert.equal(s.phase, "need_energy_pick", "露奈雅拉:月輪之翼 must pause in need_energy_pick for 1-by-1 split");
    assert.equal(s.pendingEnergyPick.queue.length, 3, "Must expand all 3 attached energies into 3 individual picks");
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(applyPlayerEnergyPick(s, 2), true);
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(s.board[0][0].energy, 0, "All Active energy moved to Bench");
    assert.equal(s.board[0][1].energy, 2, "Bench slot 1 received 2 chosen energies");
    assert.equal(s.board[0][2].energy, 1, "Bench slot 2 received 1 chosen energy");
    assert.equal(s.phase, "ai_turn");
  }

  // 5. Verify main.mjs wires all new v0.0.31 interactive actions
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  for (const actName of ["play-pick-hand", "play-finish-hand-pick", "play-pick-choice", "play-pick-slot", "play-finish-slot-pick"]) {
    assert.ok(mainSrc.includes(`action === '${actName}'`), `main.mjs must handle ${actName}`);
  }
});

test("v0.0.32 coin-flip theater, fixed-count coin loops, Victini/Gholdengo rerolls, and full-catalog rule fixes", async () => {
  const {
    applyPlayAction,
    applyPlayerChoice,
    applyPlayerEnergyPick,
    autoSetupPlayer,
    createPlaySession,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  const emptySlot = () => ({
    occ: false, card: null, prevCards: [], hp: 0, maxHp: 0, hpAuraBonus: 0,
    energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", toolCard1: null, toolCard2: null,
    status: 0, shield: 0, shieldEx: 0, vulnSelf: 0, vulnFoeNext: 0, vulnFoeTurn: -99, counter: 0,
    weaken: 0, costTax: 0, retreatTax: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0
  });
  const mkSlot = (card, extra = {}) => ({
    ...emptySlot(),
    occ: true,
    card,
    hp: card.hp,
    maxHp: card.hp,
    turnPlaced: 1,
    ...extra
  });
  const aiDeck = {
    cards: [{ id: "A1-033", count: 2 }, { id: "A1-053", count: 2 }, { id: "A1-094", count: 2 }, { id: "P-A-005", count: 2 }, { id: "P-A-007", count: 2 }, { id: "P-A-001", count: 2 }, { id: "A1-225", count: 2 }, { id: "A2-150", count: 2 }, { id: "A2-147", count: 2 }, { id: "A1-001", count: 2 }],
    energy: ["Fire", "Water"]
  };
  const forceCoinSeq = (session, seq) => {
    let idx = 0;
    session.rng.flipCoin = (ctx) => {
      if (ctx?.guaranteedHeads) { ctx.guaranteedHeads = false; return true; }
      return Boolean(seq[idx++]);
    };
  };

  // 1. Fixed-count multi-coin attacks MUST flip all N coins even when coin #1 is tails (Celebi ex, Zapdos ex, Moltres ex)
  {
    const deck = {
      cards: [
        { id: "A1a-003", count: 2 }, // Celebi ex (op=4 b2=2: flip per attached energy)
        { id: "A1-104", count: 2 },  // Zapdos ex (op=4 count=4: flip 4 coins)
        { id: "A1-047", count: 2 },  // Moltres ex (op=13 p1=3: flip 3 coins -> bench Fire)
        { id: "B3-025", count: 2 },  // Victini (Victory Star)
        { id: "A1-033", count: 2 },  // Charmander
        { id: "P-A-007", count: 2 },
        { id: "P-A-005", count: 2 },
        { id: "P-A-001", count: 2 },
        { id: "A1-225", count: 2 },
        { id: "A2-147", count: 2 }
      ],
      energy: ["Grass", "Lightning", "Fire"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 3201 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const celebi = pool.find((c) => c.cardId === "A1a-003");
    const zapdos = pool.find((c) => c.cardId === "A1-104");
    const moltres = pool.find((c) => c.cardId === "A1-047");
    const victini = pool.find((c) => c.cardId === "B3-025");
    const charm = pool.find((c) => c.cardId === "A1-033");

    // 1a. Celebi ex with 4 Grass energy: [false, true, false, true] -> ALL 4 coins flipped, 2 heads = 100 dmg!
    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.board[0] = [mkSlot(celebi, { energy: 4, ePack: 4 << (0 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    forceCoinSeq(s, [false, true, false, true]);
    const celAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(celAtk);
    applyPlayAction(s, 0, celAtk);
    assert.deepEqual(s.lastCoinFlip?.flips, [false, true, false, true], "Celebi ex must flip all 4 coins even after early tails");
    assert.equal(s.board[1][0].hp, 100, "Celebi ex must deal 50 * 2 = 100 damage");

    // 1b. Zapdos ex Thundering Hurricane (a2): [false, false, true, true] -> ALL 4 coins flipped, 2 heads = 100 dmg!
    s.phase = "player_turn"; s.cur = 0; s.turn = 6; s.sideTurns = [3, 3];
    s.board[0] = [mkSlot(zapdos, { energy: 3, ePack: 3 << (3 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    forceCoinSeq(s, [false, false, true, true]);
    const zapAtk = getLegalActions(s, 0).find((a) => a.kind === "attack" && a.atkIdx === 1);
    assert.ok(zapAtk);
    applyPlayAction(s, 0, zapAtk);
    assert.deepEqual(s.lastCoinFlip?.flips, [false, false, true, true], "Zapdos ex must flip all 4 coins");
    assert.equal(s.board[1][0].hp, 100, "Zapdos ex must deal 50 * 2 = 100 damage");

    // 1c. Moltres ex Inferno Dance + Victini manual reroll: [false, true, false] (1/3 heads) pauses in need_choice, reroll -> [true, true, true] attaches 3 [R]!
    s.phase = "player_turn"; s.cur = 0; s.turn = 8; s.sideTurns = [4, 4];
    s.victiniUsed = false;
    s.board[0] = [
      mkSlot(moltres, { energy: 1, ePack: 1 << (1 * 4) }),
      mkSlot(charm, { energy: 0, ePack: 0 }),
      mkSlot(victini, { energy: 0, ePack: 0 }),
      emptySlot()
    ];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    forceCoinSeq(s, [false, true, false, true, true, true]);
    const molAtk = getLegalActions(s, 0).find((a) => a.kind === "attack" && a.atkIdx === 0);
    assert.ok(molAtk);
    applyPlayAction(s, 0, molAtk);
    assert.equal(s.phase, "need_choice", "Victini must prompt human player even on 1/3 heads");
    assert.equal(s.pendingChoice?.kind, "victini_reroll");
    assert.deepEqual(s.pendingChoice?.coins, [false, true, false], "need_choice must expose initial 3-coin batch");
    assert.equal(applyPlayerChoice(s, "reroll"), true);
    assert.equal(s.victiniUsed, true, "Victini once-per-turn flag must be consumed after reroll");
    assert.equal(s.lastCoinFlip?.rerollBy, "勝利之星");
    assert.deepEqual(s.lastCoinFlip?.prevFlips, [false, true, false]);
    assert.deepEqual(s.lastCoinFlip?.flips, [true, true, true]);
    // 2 Fire bench Pokémon (Charmander + Victini) -> enters need_energy_pick with 3 Fire energies!
    assert.equal(s.phase, "need_energy_pick");
    assert.equal(s.pendingEnergyPick?.queue?.length, 3);
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(applyPlayerEnergyPick(s, 1), true);
    assert.equal(s.board[0][1].energy, 3, "Charmander must receive all 3 rerolled Fire energies");
  }

  // 2. Gholdengo (B4a-051) manual reroll on Misty (A1-220)
  {
    const deck = {
      cards: [
        { id: "B4a-051", count: 2 }, // Gholdengo (輝煌金幣)
        { id: "A1-053", count: 2 },  // Squirtle (Water)
        { id: "A1-220", count: 2 },  // Misty
        { id: "P-A-007", count: 2 },
        { id: "P-A-005", count: 2 },
        { id: "P-A-001", count: 2 },
        { id: "A1-225", count: 2 },
        { id: "A2-147", count: 2 },
        { id: "A1-033", count: 2 },
        { id: "A1-094", count: 2 }
      ],
      energy: ["Water", "Metal"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 3202 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const gholdengo = pool.find((c) => c.cardId === "B4a-051");
    const squirtle = pool.find((c) => c.cardId === "A1-053");
    const misty = pool.find((c) => c.cardId === "A1-220");

    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.supporterUsed = false; s.gholdengoUsed = false;
    s.board[0] = [mkSlot(squirtle), mkSlot(gholdengo), emptySlot(), emptySlot()];
    s.hands[0] = [misty];
    forceCoinSeq(s, [false, true, true, false]);
    const mistyAct = getLegalActions(s, 0).find((a) => a.uid === misty.uid);
    assert.ok(mistyAct);
    applyPlayAction(s, 0, { ...mistyAct, targetSlot: 0 });
    assert.equal(s.phase, "need_choice", "Gholdengo must prompt reroll when Misty flips tails");
    assert.equal(s.pendingChoice?.kind, "gholdengo_reroll");
    assert.equal(applyPlayerChoice(s, "reroll"), true);
    assert.equal(s.gholdengoUsed, true);
    assert.equal(s.lastCoinFlip?.rerollBy, "輝煌金幣");
    assert.deepEqual(s.lastCoinFlip?.flips, [true, true, false]);
    assert.equal(s.board[0][0].energy, 2, "Misty reroll must attach 2 Water energy");
    assert.equal(s.phase, "player_turn");
  }

  // 3. Full-catalog rule fixes: Politoed, Hoothoot, Revavroom, Kommo-o/Espathra negative shield, Memory Light, Elesa, Fan Rotom, Porygon-Z, Silcoon, Zarude, Meloetta
  {
    const deck = {
      cards: [
        { id: "A4-040", count: 1 },  // Politoed (Bench-only +40 to Poliwhirl evos)
        { id: "A1-061", count: 1 },  // Poliwrath (evolvesFrom Poliwhirl)
        { id: "A1-094", count: 1 },  // Pikachu (NOT from Poliwhirl)
        { id: "A4-140", count: 1 },  // Hoothoot (Sleep-only immunity)
        { id: "B2b-050", count: 1 }, // Revavroom (discard Metal [7] to draw)
        { id: "A3-127", count: 1 },  // Kommo-o (vulnSelf +30)
        { id: "B3a-022", count: 1 }, // Espathra (vulnFoeNext +50)
        { id: "A4a-068", count: 1 }, // Memory Light (Tool 28)
        { id: "B3b-066", count: 1 }, // Elesa (returns Tools to owners' hands)
        { id: "A2-142", count: 1 },  // Fan Rotom (bounce opp Active to HAND even w/ 0 bench)
        { id: "A2-129", count: 1 },  // Porygon-Z (nextEnergyOverride)
        { id: "B4-002", count: 2 },  // Silcoon (summon Silcoon/Cascoon Stage 1)
        { id: "B3-114", count: 1 },  // Zarude (Darkness KO last turn -> +80)
        { id: "B3-089", count: 1 },  // Meloetta (Fighting team +30 next turn)
        { id: "A1-033", count: 2 },  // Charmander
        { id: "A2b-009", count: 1 }, // Charmeleon (Stage 1)
        { id: "A2-147", count: 1 },  // Giant Cape
        { id: "A1-174", count: 1 }   // Grimer (Poison Gas)
      ],
      energy: ["Water", "Fire", "Metal", "Darkness", "Fighting"]
    };
    const s = createPlaySession({ playerDeck: deck, aiDeck, firstPlayer: 0, cardById, seed: 3203 });
    autoSetupPlayer(s);
    const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
    const byCid = (cid) => pool.find((c) => c.cardId === cid);
    const politoed = byCid("A4-040");
    const poliwrath = byCid("A1-061");
    const pikachu = byCid("A1-094");
    const hoothoot = byCid("A4-140");
    const revavroom = byCid("B2b-050");
    const kommoo = byCid("A3-127");
    const espathra = byCid("B3a-022");
    const memLight = byCid("A4a-068");
    const elesa = byCid("B3b-066");
    const fanRotom = byCid("A2-142");
    const porygonZ = byCid("A2-129");
    const silcoons = pool.filter((c) => c.cardId === "B4-002");
    const zarude = byCid("B3-114");
    const meloetta = byCid("B3-089");
    const charm = byCid("A1-033");
    const charmeleon = byCid("A2b-009");
    const cape = byCid("A2-147");
    const aiTarget = s.board[1][0].card;

    // 3a. Politoed Bench-only boosts Poliwrath (+40), NOT Pikachu
    s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
    s.board[0] = [mkSlot(pikachu, { energy: 1, ePack: 1 << (3 * 4) }), mkSlot(politoed), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(aiTarget, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(200 - s.board[1][0].hp, pikachu.a1Dmg + (aiTarget.weakCode === pikachu.typeCode ? 20 : 0), "Politoed must NOT boost Pikachu");

    s.phase = "player_turn"; s.cur = 0; s.turn = 6; s.sideTurns = [3, 3];
    s.board[0] = [mkSlot(poliwrath, { energy: 3, ePack: 3 << (2 * 4) }), mkSlot(politoed), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(aiTarget, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(200 - s.board[1][0].hp, poliwrath.a1Dmg + 40 + (aiTarget.weakCode === poliwrath.typeCode ? 20 : 0), "Politoed on Bench must boost Poliwrath by +40");

    // 3b. Revavroom (abOp=16 val=7) switches Active Metal [7] Pokémon, NOT Darkness [6] Pokémon
    s.phase = "player_turn"; s.cur = 0; s.turn = 8; s.sideTurns = [4, 4]; s.abilityUsedMask = 0;
    s.board[0] = [mkSlot(zarude), mkSlot(revavroom), emptySlot(), emptySlot()];
    assert.equal(getLegalActions(s, 0).some((a) => a.kind === "ability"), false, "Revavroom cannot switch Darkness Active Pokémon");
    s.board[0] = [mkSlot(revavroom), mkSlot(charm), emptySlot(), emptySlot()];
    assert.equal(getLegalActions(s, 0).some((a) => a.kind === "ability"), true, "Revavroom must switch Metal Active Pokémon with Bench");

    // 3c. Memory Light exposes pre-evolution attack from prevCards + Elesa returns Tool to hand!
    s.phase = "player_turn"; s.cur = 0; s.turn = 8; s.sideTurns = [4, 4]; s.supporterUsed = false;
    s.board[0] = [mkSlot(charmeleon, { prevCards: [charm], energy: 1, ePack: 1 << (1 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.hands[0] = [memLight, elesa];
    const mlAct = getLegalActions(s, 0).find((a) => a.uid === memLight.uid);
    assert.ok(mlAct);
    applyPlayAction(s, 0, { ...mlAct, targetSlot: 0 });
    assert.equal(s.board[0][0].toolCard1?.cardId, "A4a-068", "Equipped Tool card object must be stored on slot");
    const preAtk = getLegalActions(s, 0).find((a) => a.kind === "attack" && a.atkCard?.cardId === "A1-033");
    assert.ok(preAtk, "Memory Light must expose Charmander pre-evolution attack when energy cost is met");
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.uid === elesa.uid));
    assert.equal(s.board[0][0].tool, 0, "Elesa must remove equipped Tool");
    assert.ok(s.hands[0].some((c) => c.cardId === "A4a-068"), "Elesa must return Tool card to owner's hand");

    // 3d. Negative shield persistence: Kommo-o vulnSelf (+30 on opp turn) & Espathra vulnFoeNext (+50 on our next turn)
    s.phase = "player_turn"; s.cur = 0; s.turn = 10; s.sideTurns = [5, 5];
    s.board[0] = [mkSlot(espathra, { energy: 3, ePack: 3 << (4 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200, energy: 1, ePack: 1 << (1 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    const espAtk1 = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(espAtk1, "Espathra attack must be legal");
    applyPlayAction(s, 0, espAtk1);
    assert.equal(s.board[1][0].vulnFoeNext, 50, "Espathra must keep vulnFoeNext=50 after end of P0 turn");
    // AI passes turn -> still persists onto P0's next turn!
    applyPlayAction(s, 1, { kind: "end_turn" });
    assert.equal(s.board[1][0].vulnFoeNext, 50, "vulnFoeNext must still be 50 on P0's next turn");
    const hpBeforeEsp2 = s.board[1][0].hp;
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(hpBeforeEsp2 - s.board[1][0].hp, espathra.a1Dmg + 50, "Espathra second hit must get +50 from vulnFoeNext");

    // Kommo-o vulnSelf persists through end of P0's turn so AI gets +30!
    s.phase = "player_turn"; s.cur = 0; s.turn = 14; s.sideTurns = [7, 7];
    s.board[0] = [mkSlot(kommoo, { energy: 3, ePack: (1 << (3 * 4)) | (1 << (5 * 4)) | (1 << (1 * 4)) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200, energy: 1, ePack: 1 << (1 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    const komAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(komAtk, "Kommo-o attack must be legal");
    applyPlayAction(s, 0, komAtk);
    assert.equal(s.board[0][0].vulnSelf, 30, "Kommo-o vulnSelf=30 must persist into opponent's turn");

    // 3e. Porygon-Z sets nextEnergyOverride[foe], overriding AI's Energy Zone on next turn!
    s.phase = "player_turn"; s.cur = 0; s.turn = 16; s.sideTurns = [8, 8];
    s.board[0] = [mkSlot(porygonZ, { energy: 3, ePack: 3 << (1 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    s.nextEnergyOverride = [255, 255];
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(s.phase, "ai_turn");
    assert.ok(s.turnEnergyType >= 0 && s.turnEnergyType < 8, "Porygon-Z must override AI's next Energy Zone type cleanly");

    // 3f. Silcoon summons Stage-1 Silcoon from deck onto Bench!
    s.phase = "player_turn"; s.cur = 0; s.turn = 18; s.sideTurns = [9, 9];
    s.board[0] = [mkSlot(silcoons[0], { energy: 1, ePack: 1 << (0 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    s.libs[0] = [silcoons[1]];
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(s.board[0][1].occ, true, "Silcoon must summon Stage-1 Silcoon from deck onto Bench");
    assert.equal(s.board[0][1].card.cardId, "B4-002");

    // 3g. Zarude Darkness KO mask + Meloetta Fighting nextTeamBoostType
    s.phase = "player_turn"; s.cur = 0; s.turn = 20; s.sideTurns = [10, 10];
    s.board[0] = [mkSlot(zarude, { energy: 2, ePack: 2 << (6 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    s.koLastTurn[0] = 1;
    s.koLastTurnTypeMask[0] = 1 << 1; // Fire KO'd (NOT Darkness)
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(200 - s.board[1][0].hp, 40, "Zarude must NOT get +80 when a Fire Pokémon (not Darkness) was KO'd");
    s.phase = "player_turn"; s.cur = 0; s.turn = 22; s.sideTurns = [11, 11];
    s.board[1][0].hp = 200;
    s.koLastTurn[0] = 1;
    s.koLastTurnTypeMask[0] = 1 << 6; // Darkness KO'd!
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(200 - s.board[1][0].hp, 120, "Zarude MUST get +80 (total 120) when a [D] Pokémon was KO'd last turn");

    // Meloetta Fighting team boost persists onto P0's next turn and applies ONLY to [F]
    s.phase = "player_turn"; s.cur = 0; s.turn = 24; s.sideTurns = [12, 12];
    s.board[0] = [mkSlot(meloetta, { energy: 2, ePack: 2 << (5 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    const melAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(melAtk, "Meloetta attack must be legal with 2 Fighting energy");
    applyPlayAction(s, 0, melAtk);
    assert.equal(s.nextTeamBoost[0], 30, "Meloetta must set nextTeamBoost[0]=30");
    assert.equal(s.nextTeamBoostType[0], 5, "Meloetta must restrict nextTeamBoostType[0] to Fighting (5)");
    applyPlayAction(s, 1, { kind: "end_turn" });
    const hpBeforeMel2 = s.board[1][0].hp;
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.equal(hpBeforeMel2 - s.board[1][0].hp, 60, "Meloetta Fighting attack on next turn must receive +30 (total 60)");

    // 3h. Hoothoot (A4-140) Sleep-only immunity: abOp=17 abVal=8 blocks Sleep while still allowing Poison
    s.phase = "player_turn"; s.cur = 0; s.turn = 26; s.sideTurns = [13, 13];
    const grimer = byCid("A1-174");
    s.board[0] = [mkSlot(grimer, { energy: 1, ePack: 1 << (6 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(hoothoot, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    assert.equal(hoothoot.abOp, 17);
    assert.equal(hoothoot.abVal, 8);
    const grimerAtk = getLegalActions(s, 0).find((a) => a.kind === "attack");
    assert.ok(grimerAtk);
    applyPlayAction(s, 0, grimerAtk);
    assert.ok((s.board[1][0].status & 1) !== 0, "Hoothoot Sleep-only immunity must NOT block Poison (ST_POISON=1)");

    // 3i. Fan Rotom bounces opponent Active to HAND even with 0 Bench -> wins the game!
    s.phase = "player_turn"; s.cur = 0; s.turn = 28; s.sideTurns = [14, 14];
    s.points = [0, 0];
    s.board[0] = [mkSlot(fanRotom, { energy: 2, ePack: 2 << (1 * 4) }), emptySlot(), emptySlot(), emptySlot()];
    s.board[1] = [mkSlot(charm, { hp: 200, maxHp: 200 }), emptySlot(), emptySlot(), emptySlot()];
    s.hands[1] = [];
    forceCoinSeq(s, [true]);
    applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === "attack"));
    assert.ok(s.hands[1].some((c) => c.cardId === "A1-033"), "Fan Rotom must return opponent Active to opponent HAND (not deck)");
    assert.equal(s.phase, "finished", "Fan Rotom bouncing sole opponent Active must win the game immediately");
    assert.equal(s.winner, 0);
  }

  // 4. Verify main.mjs wires play-dismiss-coin + playCoinDismissedId reset + pointerdown exclusion
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  assert.ok(mainSrc.includes("action === 'play-dismiss-coin'"), "main.mjs must handle play-dismiss-coin");
  assert.ok(mainSrc.includes("playCoinDismissedId = Number(el.dataset.coinId"), "main.mjs must store dismissed coin id");
  assert.ok(mainSrc.includes('[data-action="play-dismiss-coin"]'), "main.mjs pointerdown must ignore play-dismiss-coin");
});

test("3D arena FX event queue (energy, evolve, heal, attack + bench snipe, ko) & main.mjs 3D wiring", async () => {
  const {
    applyPlayAction,
    autoSetupPlayer,
    createPlaySession,
    getLegalActions
  } = await import("../public/app/play-engine.mjs");
  const mechDb = JSON.parse(await readFile(new URL("../public/data/card-mechanics.json", import.meta.url), "utf8"));
  setCardMechanicsDb(mechDb);
  const cards = JSON.parse(await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8"));
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const emptySlot = () => ({
    occ: false, card: null, prevCards: [], hp: 0, maxHp: 0, hpAuraBonus: 0,
    energy: 0, ePack: 0, tool: 0, tool2: 0, toolName1: "", toolName2: "", toolCard1: null, toolCard2: null,
    status: 0, shield: 0, shieldEx: 0, vulnSelf: 0, vulnFoeNext: 0, vulnFoeTurn: -99, counter: 0,
    weaken: 0, costTax: 0, retreatTax: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0
  });
  const mkSlot = (card, extra = {}) => ({
    ...emptySlot(),
    occ: true,
    card,
    hp: card.hp,
    maxHp: card.hp,
    turnPlaced: 1,
    ...extra
  });

  const fxDeck = {
    cards: [
      { id: "A1-033", count: 2 },  // Charmander (Fire Basic)
      { id: "A2b-009", count: 2 }, // Charmeleon (Stage 1)
      { id: "A2-049", count: 2 },  // Palkia ex (Water: Dimensional Storm 150 + 20 Bench splash!)
      { id: "P-A-001", count: 2 }, // Potion (Heal 20)
      { id: "P-A-005", count: 2 },
      { id: "P-A-007", count: 2 },
      { id: "A1-225", count: 2 },
      { id: "A2-150", count: 2 },
      { id: "A2-147", count: 2 },
      { id: "A1-053", count: 2 }
    ],
    energy: ["Fire", "Water"]
  };
  const aiDeck = {
    cards: [
      { id: "A1-001", count: 2 }, { id: "A1-033", count: 2 }, { id: "A1-053", count: 2 },
      { id: "A1-094", count: 2 }, { id: "P-A-005", count: 2 }, { id: "P-A-007", count: 2 },
      { id: "P-A-001", count: 2 }, { id: "A1-225", count: 2 }, { id: "A2-150", count: 2 }, { id: "A2-147", count: 2 }
    ],
    energy: ["Grass", "Water"]
  };

  const s = createPlaySession({ playerDeck: fxDeck, aiDeck, firstPlayer: 0, cardById, seed: 33001 });
  assert.deepEqual(s.fxQueue, [], "New session starts with empty fxQueue");
  assert.equal(s.fxSeq, 0, "New session starts with fxSeq=0");

  autoSetupPlayer(s);
  const pool = [...s.hands[0], ...s.libs[0], ...s.board[0].filter((x) => x.occ).map((x) => x.card)];
  const charm = pool.find((c) => c.cardId === "A1-033");
  const charmeleon = pool.find((c) => c.cardId === "A2b-009");
  const palkia = pool.find((c) => c.cardId === "A2-049");
  const potion = pool.find((c) => c.cardId === "P-A-001");
  const squirtle = pool.find((c) => c.cardId === "A1-053");

  // Setup deterministic turn state
  s.phase = "player_turn"; s.cur = 0; s.turn = 4; s.sideTurns = [2, 2];
  s.energyAttached = false; s.turnEnergyType = 1; // Fire
  s.board[0] = [mkSlot(charm, { hp: charm.hp - 30, turnPlaced: 1 }), mkSlot(squirtle), emptySlot(), emptySlot()];
  s.board[1] = [mkSlot(charm, { hp: 50, maxHp: 60 }), mkSlot(squirtle, { hp: 20, maxHp: 60 }), emptySlot(), emptySlot()];
  s.hands[0] = [charmeleon, potion];

  // 1. Energy attach FX
  const attachAct = getLegalActions(s, 0).find((a) => a.kind === "attach_energy" && a.boardSlot === 0);
  assert.ok(attachAct);
  applyPlayAction(s, 0, attachAct);
  assert.ok(s.fxQueue.some((e) => e.kind === "energy" && e.side === 0 && e.slot === 0 && e.energyType === "fire"), "attach_energy must emit energy FX");

  // 2. Heal FX (Potion)
  const potAct = getLegalActions(s, 0).find((a) => a.uid === potion.uid);
  assert.ok(potAct);
  applyPlayAction(s, 0, { ...potAct, targetSlot: 0 });
  assert.ok(s.fxQueue.some((e) => e.kind === "heal" && e.side === 0 && e.slot === 0 && e.amount === 20), "Potion must emit heal FX with amount=20");

  // 3. Evolve FX
  const evoAct = getLegalActions(s, 0).find((a) => a.kind === "evolve" && a.uid === charmeleon.uid && a.boardSlot === 0);
  assert.ok(evoAct);
  applyPlayAction(s, 0, evoAct);
  assert.ok(s.fxQueue.some((e) => e.kind === "evolve" && e.side === 0 && e.slot === 0), "Evolve must emit evolve FX");

  // 4. Attack FX (Active + Bench splash via Palkia ex Dimensional Storm) + Active & Bench KO FX!
  s.phase = "player_turn"; s.cur = 0; s.turn = 6; s.sideTurns = [3, 3];
  s.board[0] = [mkSlot(palkia, { energy: 4, ePack: 4 << (2 * 4) }), mkSlot(squirtle), emptySlot(), emptySlot()];
  s.board[1] = [mkSlot(charm, { hp: 50, maxHp: 60 }), mkSlot(squirtle, { hp: 20, maxHp: 60 }), emptySlot(), emptySlot()];
  const stormAtk = getLegalActions(s, 0).find((a) => a.kind === "attack" && a.atkIdx === 1);
  assert.ok(stormAtk, "Palkia ex Dimensional Storm must be legal with 4 Water energy");
  applyPlayAction(s, 0, stormAtk);

  const activeAtkFx = s.fxQueue.find((e) => e.kind === "attack" && e.attackerSide === 0 && e.targetSide === 1 && e.targetSlot === 0);
  const benchAtkFx = s.fxQueue.find((e) => e.kind === "attack" && e.attackerSide === 0 && e.targetSide === 1 && e.targetSlot === 1);
  assert.ok(activeAtkFx && activeAtkFx.energyType === "water" && activeAtkFx.damage >= 150, "Main attack must emit Active attack FX with water energyType & damage");
  assert.deepEqual(activeAtkFx.benchSlots, [1], "Attack FX must report occupied ally benchSlots");
  assert.ok(benchAtkFx && benchAtkFx.damage === 20, "Bench splash must emit Bench attack FX with targetSlot=1 and damage=20");
  assert.ok(s.fxQueue.some((e) => e.kind === "ko" && e.side === 1 && e.slot === 0), "Active KO must emit ko FX for slot 0");
  assert.ok(s.fxQueue.some((e) => e.kind === "ko" && e.side === 1 && e.slot === 1), "Bench KO must emit ko FX for slot 1");
  assert.ok(s.fxQueue.length <= 24, "fxQueue must remain bounded to <= 24 entries");

  // 5. Determinism check: identical seed produces identical logs & FX sequence
  const runDet = () => {
    const a = createPlaySession({ playerDeck: fxDeck, aiDeck, firstPlayer: 0, cardById, seed: 77889, autoSetup: true });
    return { turn: a.turn, hand0: a.hands[0].map((c) => c.cardId), fxLen: a.fxQueue.length, logLen: a.logs.length };
  };
  assert.deepEqual(runDet(), runDet(), "FX instrumentation must not affect seeded determinism");

  // 6. Verify main.mjs wires arena3d.mjs, 3D toggles, stage-beam, and modal 3D toggle
  const mainSrc = await readFile(new URL("../public/app/main.mjs", import.meta.url), "utf8");
  for (const needle of [
    "from './arena3d.mjs'",
    "syncArena3D(",
    "is-ptcgp-3d",
    "is-stage-beam",
    "action === 'play-toggle-3d'",
    "session: uiState.battle.playSession",
    "action === 'toggle-modal-3d-view'",
    "pocketlab.play3d.mode",
    "theme: shell?.dataset.arenaTheme"
  ]) {
    assert.ok(mainSrc.includes(needle), `main.mjs must include ${needle}`);
  }
});
