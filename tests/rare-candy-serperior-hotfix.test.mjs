import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import { state } from '../public/app/data.mjs';
import { renderPlayArenaSection, uiState } from '../public/app/views.mjs';
import {
  applyPlayAction,
  computePlayDropZones,
  createPlaySession,
  ENERGY_KEYS,
  getLegalActions
} from '../public/app/play-engine.mjs';

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const mechDb = readJson('../public/data/card-mechanics.json');
setCardMechanicsDb(mechDb);
const cards = readJson('../public/data/cards.json');
const cardById = new Map(cards.map((c) => [c.id, c]));
const blank = createPlaySession().board[0][0];
let uid = 500;

function makeCard(id) {
  const playerDeck = { cards: [{ id, count: 1 }], energy: ['grass'] };
  return { ...createPlaySession({ playerDeck, cardById }).originDecks[0][0], uid: ++uid };
}

function putSlot(s, side, idx, id, energy = [], opts = {}) {
  const c = makeCard(id);
  const ePack = energy.reduce((v, t) => v + (1 << (4 * ENERGY_KEYS.indexOf(t))), 0) >>> 0;
  s.board[side][idx] = {
    ...blank,
    occ: true,
    card: c,
    hp: opts.hp ?? c.hp,
    maxHp: opts.maxHp ?? c.hp,
    ePack,
    energy: energy.length,
    turnPlaced: opts.turnPlaced ?? 1,
    prevCards: []
  };
  return s.board[side][idx];
}

function makeGame(cur = 0, energyType = 'grass') {
  const s = createPlaySession({ cardById, seed: 4242 });
  Object.assign(s, {
    cur,
    phase: cur === 0 ? 'player_turn' : 'ai_turn',
    turn: 5,
    sideTurns: [3, 3],
    energyAttached: false,
    turnEnergyType: ENERGY_KEYS.indexOf(energyType),
    autoPromotePlayer: true
  });
  for (const side of [0, 1]) {
    s.libs[side].push(makeCard('A1-001'), makeCard('A1-002'), makeCard('A1-003'));
  }
  return s;
}

function withRenderState(session, pending, fn) {
  const prevCardsById = state.cardsById;
  const prevSession = uiState.battle.playSession;
  const prevPending = uiState.battle.playPendingAction;
  const prev3D = uiState.battle.play3DMode;
  state.cardsById = cardById;
  uiState.battle.playSession = session;
  uiState.battle.playPendingAction = pending;
  uiState.battle.play3DMode = true;
  try {
    return fn();
  } finally {
    state.cardsById = prevCardsById;
    uiState.battle.playSession = prevSession;
    uiState.battle.playPendingAction = prevPending;
    uiState.battle.play3DMode = prev3D;
  }
}

test('Rare Candy with two Stage 2 evolutions offers both choices, supports drag-drop, and evolves either cleanly', () => {
  for (const pickIdx of [0, 1]) {
    const s = makeGame(0, 'fire');
    putSlot(s, 0, 0, 'A2b-008', [], { turnPlaced: 1 }); // 小火龍
    putSlot(s, 1, 0, 'A1-183', [], { turnPlaced: 1 });
    const zardEx = makeCard('A2b-010'); // 噴火龍ex
    const megaZardY = makeCard('B1a-014'); // 超級噴火龍Yex
    const candy = makeCard('A3-144'); // 神奇糖果
    s.hands[0].push(zardEx, megaZardY, candy);

    const candyAct = getLegalActions(s, 0).find((a) => a.kind === 'trainer' && a.card.cardId === 'A3-144');
    assert.ok(candyAct, 'Rare Candy should be playable with two Stage 2 cards in hand');
    assert.equal(candyAct.targetType, 'rare_candy');
    assert.equal(candyAct.targets.length, 2);
    assert.equal(candyAct.targets[0].stage2CardId, 'A2b-010');
    assert.equal(candyAct.targets[1].stage2CardId, 'B1a-014');

    const drops = computePlayDropZones(s, { kind: 'hand', uid: candy.uid });
    assert.equal(drops.length, 1);
    assert.equal(drops[0].rareCandyPairs.length, 2);

    const html = withRenderState(s, candyAct, () => renderPlayArenaSection());
    assert.match(html, /ptcgp-mat-overlay is-result is-choice/, 'Rare Candy picker must render centered choice modal instead of right-rail banner');
    assert.match(html, /ptcgp-choice-card is-rare-candy/);
    assert.match(html, /ptcgp-choice-thumb/);
    assert.match(html, /data-action="play-pick-rare-candy" data-idx="0" data-card-id="A2b-010"/);
    assert.match(html, /data-action="play-pick-rare-candy" data-idx="1" data-card-id="B1a-014"/);
    assert.match(html, /data-action="play-cancel-target"/);
    assert.doesNotMatch(html, /<select/i);

    applyPlayAction(s, 0, { ...candyAct, rareCandyPair: candyAct.targets[pickIdx] });
    assert.equal(s.board[0][0].card.cardId, pickIdx === 0 ? 'A2b-010' : 'B1a-014');
    assert.equal(s.hands[0].length, 1, 'Unchosen Stage 2 must stay in hand');
    assert.ok(s.discards[0].some((c) => c.cardId === 'A3-144'));
  }
});

test('Rare Candy modal distinguishes identical Basics across Active and Bench', () => {
  const s = makeGame(0, 'fire');
  putSlot(s, 0, 0, 'A2b-008', [], { turnPlaced: 1 });
  putSlot(s, 0, 1, 'A2b-008', [], { turnPlaced: 1 });
  putSlot(s, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  s.hands[0].push(makeCard('A2b-010'), makeCard('A3-144'));

  const candyAct = getLegalActions(s, 0).find((a) => a.kind === 'trainer' && a.card.cardId === 'A3-144');
  assert.ok(candyAct);
  assert.equal(candyAct.targets.length, 2);

  const html = withRenderState(s, candyAct, () => renderPlayArenaSection());
  assert.match(html, /class="ptcgp-choice-sub">戰鬥場<\/span>/);
  assert.match(html, /class="ptcgp-choice-sub">備戰 1<\/span>/);
});

test('CSS notice slot constrains grid track to prevent clipping wide banners', () => {
  const css = readFileSync(new URL('../public/app/site.css', import.meta.url), 'utf8');
  assert.match(css, /\.play-notice-body\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
  assert.match(css, /\.play-notice-body\s+\.ptcgp-mat-overlay\.is-banner\s+\.btn\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.ptcgp-choice-btn\.has-thumb\.is-rare-candy\s*\{/);
  assert.doesNotMatch(css.slice(css.indexOf('.ptcgp-choice-card.is-rare-candy'), css.indexOf('.ptcgp-choice-coins')), /backdrop-filter/i);
});

test('Serperior Jungle Totem (A1a-006) doubles Grass energies for Royal Bloom Serperior (B4a-005) max HP without stacking', () => {
  // 1) A1a-006 already on bench, then attach Grass energies to B4a-005
  const s = makeGame(0, 'grass');
  putSlot(s, 0, 0, 'B4a-005', ['grass'], { turnPlaced: 1 }); // base HP 100
  putSlot(s, 0, 1, 'A1a-006', [], { turnPlaced: 1 }); // 密林霸主
  putSlot(s, 1, 0, 'A1-183', [], { turnPlaced: 1 });

  const attach1 = getLegalActions(s, 0).find((a) => a.kind === 'attach_energy' && a.boardSlot === 0);
  assert.ok(attach1);
  applyPlayAction(s, 0, attach1);
  // 2 Grass * 2 (Jungle Totem) * 30 = +120 => 220 HP
  assert.equal(s.board[0][0].maxHp, 220);
  assert.equal(s.board[0][0].hp, 220);

  // Two A1a-006 must NOT double-stack (still 220, not 340)
  putSlot(s, 0, 2, 'A1a-006', [], { turnPlaced: 1 });
  s.energyAttached = false;
  applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === 'attach_energy' && a.boardSlot === 0));
  // 3 Grass * 2 * 30 = +180 => 280 HP
  assert.equal(s.board[0][0].maxHp, 280);
  assert.equal(s.board[0][0].hp, 280);

  // Psychic Reuniclus (B1a-034, abTrnEtype: 4) must NOT be doubled by A1a-006
  putSlot(s, 0, 3, 'B1a-034', ['psychic'], { turnPlaced: 1 });
  s.energyAttached = false;
  s.turnEnergyType = ENERGY_KEYS.indexOf('psychic');
  applyPlayAction(s, 0, getLegalActions(s, 0).find((a) => a.kind === 'attach_energy' && a.boardSlot === 3));
  assert.equal(s.board[0][3].maxHp, s.board[0][3].card.hp + 60);
});

test('Serperior synergy updates when either Serperior evolves onto board', () => {
  // Case A: B4a-005 on Active with 2 Grass (160 HP), then A1a-006 evolves from A1a-005 -> B4a-005 jumps to 220 HP
  const sA = makeGame(0, 'grass');
  const b4 = putSlot(sA, 0, 0, 'B4a-005', ['grass', 'grass'], { hp: 160, maxHp: 160, turnPlaced: 1 });
  b4.hpAuraBonus = 60;
  putSlot(sA, 0, 1, 'A1a-005', [], { turnPlaced: 1 }); // 青藤蛇
  putSlot(sA, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  sA.hands[0].push(makeCard('A1a-006'));
  const evoTotem = getLegalActions(sA, 0).find((a) => a.kind === 'evolve' && a.card.cardId === 'A1a-006');
  assert.ok(evoTotem);
  applyPlayAction(sA, 0, evoTotem);
  assert.equal(sA.board[0][0].maxHp, 220);
  assert.equal(sA.board[0][0].hp, 220);

  // Case B: A1a-006 on Bench, B4a-004 (青藤蛇) with 2 Grass evolves into B4a-005 -> immediately 220 HP
  const sB = makeGame(0, 'grass');
  putSlot(sB, 0, 0, 'B4a-004', ['grass', 'grass'], { turnPlaced: 1 });
  putSlot(sB, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(sB, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  sB.hands[0].push(makeCard('B4a-005'));
  const evoBloom = getLegalActions(sB, 0).find((a) => a.kind === 'evolve' && a.card.cardId === 'B4a-005');
  assert.ok(evoBloom);
  applyPlayAction(sB, 0, evoBloom);
  assert.equal(sB.board[0][0].maxHp, 220);
  assert.equal(sB.board[0][0].hp, 220);
});

test('Serperior synergy drops on bench KO, ability lock, retreat recovery, and bounce', () => {
  // 1) Bench KO of A1a-006 drops B4a-005 from 220 to 160 and settles lost-HP-bonus KO
  const sKo = makeGame(1, 'water');
  putSlot(sKo, 0, 0, 'B4a-005', ['grass', 'grass'], { hp: 50, maxHp: 220, turnPlaced: 1 });
  sKo.board[0][0].hpAuraBonus = 120;
  putSlot(sKo, 0, 1, 'A1a-006', [], { hp: 10, maxHp: 110, turnPlaced: 1 });
  putSlot(sKo, 0, 2, 'A1-001', [], { turnPlaced: 1 });
  putSlot(sKo, 1, 0, 'A1-089', [], { turnPlaced: 1 }); // 甲賀忍蛙 水手裏劍 20 dmg to bench
  const shuriken = getLegalActions(sKo, 1).find((a) => a.kind === 'ability' && a.targets?.includes(1));
  assert.ok(shuriken, 'Greninja ability should target benched A1a-006');
  applyPlayAction(sKo, 1, { ...shuriken, targetSlot: 1 });
  assert.equal(sKo.board[0][1].occ, false, 'A1a-006 should be KO’d');
  assert.equal(sKo.board[0][0].card.cardId, 'A1-001', 'B4a-005 at 50/220 loses 60 max HP, KOs immediately, and promotes bench slot 2');
  assert.equal(sKo.board[0][2].occ, false);
  assert.equal(sKo.points[1], 2);

  // 2) ST_NO_ABILITY attack (B3-013 Budew) drops B4a-005 from 220 -> 160, and retreating A1a-006 restores 220
  const sLock = makeGame(1, 'grass');
  putSlot(sLock, 0, 0, 'A1a-006', ['grass', 'grass'], { turnPlaced: 1 });
  putSlot(sLock, 0, 1, 'B4a-005', ['grass', 'grass'], { hp: 220, maxHp: 220, turnPlaced: 1 });
  sLock.board[0][1].hpAuraBonus = 120;
  putSlot(sLock, 1, 0, 'B3-013', ['grass'], { turnPlaced: 1 }); // 含羞苞 ST_NO_ABILITY
  const lockAtk = getLegalActions(sLock, 1).find((a) => a.kind === 'attack');
  assert.ok(lockAtk, 'Budew should have legal attack');
  applyPlayAction(sLock, 1, lockAtk);
  assert.equal(sLock.board[0][1].maxHp, 160, 'Ability-locked A1a-006 should drop B4a-005 back to 160 max HP');
  assert.equal(sLock.board[0][1].hp, 160);

  // Retreat A1a-006 (clears ST_NO_ABILITY via ST_LEAVE_ACTIVE_CLEAR) -> B4a-005 returns to 220 max HP
  sLock.cur = 0;
  sLock.phase = 'player_turn';
  sLock.retreated = false;
  const retreatAct = getLegalActions(sLock, 0).find((a) => a.kind === 'retreat' && a.benchSlot === 1);
  assert.ok(retreatAct, 'A1a-006 should be able to retreat');
  applyPlayAction(sLock, 0, retreatAct);
  assert.equal(sLock.board[0][0].card.cardId, 'B4a-005');
  assert.equal(sLock.board[0][0].maxHp, 220, 'Clearing ST_NO_ABILITY on retreat should restore 220 max HP');

  // 3) Bounce A1a-006 from Active to deck (A1-210 Aerodactyl) drops B4a-005 back to 160
  const sBounce = makeGame(1, 'colorless');
  putSlot(sBounce, 0, 0, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(sBounce, 0, 1, 'B4a-005', ['grass', 'grass'], { hp: 220, maxHp: 220, turnPlaced: 1 });
  sBounce.board[0][1].hpAuraBonus = 120;
  putSlot(sBounce, 1, 0, 'A1-210', ['colorless', 'colorless'], { turnPlaced: 1 });
  sBounce.rng.flipCoin = () => true;
  const bounceAtk = getLegalActions(sBounce, 1).find((a) => a.kind === 'attack');
  assert.ok(bounceAtk, 'Aerodactyl should have legal attack');
  applyPlayAction(sBounce, 1, bounceAtk);
  assert.equal(sBounce.board[0][0].card.cardId, 'B4a-005');
  assert.equal(sBounce.board[0][0].maxHp, 160, 'Bouncing A1a-006 should immediately drop B4a-005 back to 160');
});

test('Rust WASM and WebGPU simulators sync Serperior dynamic HP using effective energy counts', () => {
  const rs = readFileSync(new URL('../tools/battle/fastsim_wasm.rs', import.meta.url), 'utf8');
  const rsSync = rs.slice(rs.indexOf('fn sync_team_hp('), rs.indexOf('fn slot_rem_any_e('));
  assert.match(rsSync, /eff_typed_energy\(board,\s*p,\s*s,\s*c\.ab_trn_etype as u32,\s*stadium,\s*turn\)/);
  assert.match(rsSync, /eff_energy\(board,\s*p,\s*s,\s*stadium,\s*turn\)/);
  assert.match(rs, /slot_add_e\(&mut board\[cur\]\[best_a\],\s*turn_etype as u32,\s*1\);\s*sync_team_hp\(&mut board,\s*cur,\s*stadium,\s*turn\);/);

  const wg = readFileSync(new URL('../public/battle/gpu-sim.mjs', import.meta.url), 'utf8');
  const wgSync = wg.slice(wg.indexOf('fn sync_team_hp('), wg.indexOf('fn record_disc_e('));
  assert.match(wgSync, /eff_typed_energy\(p,\s*s,\s*et,\s*turn\)/);
  assert.match(wgSync, /eff_energy\(p,\s*s,\s*turn\)/);
  assert.match(wg, /slot_add_e\(cur,\s*best_a,\s*turn_etype,\s*1\);\s*sync_team_hp\(cur,\s*turn_i\);/);
  assert.match(rs, /!cant_ret\s*&&\s*eff_energy\(&board,\s*cur,\s*0,\s*stadium,\s*turn\)\s*>=\s*r_cost/);
  assert.match(rs, /card\.has_type\(0\)\s*&&\s*has_serperior\(&board,\s*cur,\s*stadium,\s*turn\)/);
  assert.match(wg, /!cant_ret\s*&&\s*eff_energy\(cur,\s*0u,\s*turn_i\)\s*>=\s*r_cost/);
  assert.match(wg, /c_has_type\(act_c,\s*0\)\s*&&\s*has_serperior\(cur,\s*turn_i\)/);
});

test('Serperior Jungle Totem (A1a-006) counts Grass energies as 2 for Grass retreat cost and minimal discard', () => {
  // 1) Retreat cost 2 Grass with 1 real Grass + A1a-006 on bench -> CAN retreat, discards 1 Grass
  const s1 = makeGame(0, 'grass');
  putSlot(s1, 0, 0, 'A1a-006', ['grass'], { turnPlaced: 1 }); // retreat 2
  putSlot(s1, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(s1, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  const r1 = getLegalActions(s1, 0).find((a) => a.kind === 'retreat' && a.benchSlot === 1);
  assert.ok(r1, 'Grass Pokemon with retreat 2 and 1 real Grass energy should be able to retreat with Serperior');
  applyPlayAction(s1, 0, r1);
  assert.equal(s1.board[0][1].energy, 0);

  // 2) Retreat cost 2 Grass (B4a-005? Check A1a-006) with 2 real Grass -> discards ONLY 1 Grass, leaving 1 real Grass
  const s2 = makeGame(0, 'grass');
  putSlot(s2, 0, 0, 'A1a-006', ['grass', 'grass'], { turnPlaced: 1 });
  putSlot(s2, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(s2, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  applyPlayAction(s2, 0, getLegalActions(s2, 0).find((a) => a.kind === 'retreat' && a.benchSlot === 1));
  assert.equal(s2.board[0][1].energy, 1, 'Retreat 2 must discard only 1 real Grass energy under Serperior');

  // 3) Retreat cost 3 (A1-003 Venusaur) with 1 Grass + 1 Water -> CAN retreat (2+1=3), discards both
  const s3 = makeGame(0, 'grass');
  putSlot(s3, 0, 0, 'A1-003', ['grass', 'water'], { turnPlaced: 1 }); // retreat 3
  putSlot(s3, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(s3, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  const r3 = getLegalActions(s3, 0).find((a) => a.kind === 'retreat' && a.benchSlot === 1);
  assert.ok(r3, 'Venusaur (retreat 3) with 1 Grass + 1 Water should retreat under Serperior');
  applyPlayAction(s3, 0, r3);
  assert.equal(s3.board[0][1].energy, 0);

  // 4) Retreat cost 1 (A1-001 Bulbasaur) with 1 Grass + 1 Water -> discards Water, keeps double-value Grass
  const s4 = makeGame(0, 'grass');
  putSlot(s4, 0, 0, 'A1-001', ['grass', 'water'], { turnPlaced: 1 }); // retreat 1
  putSlot(s4, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(s4, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  applyPlayAction(s4, 0, getLegalActions(s4, 0).find((a) => a.kind === 'retreat' && a.benchSlot === 1));
  assert.equal(s4.board[0][1].energy, 1);
  assert.equal(s4.board[0][1].ePack & 0xf, 1, 'Must preserve the Grass energy when Water can pay retreat 1');

  // 5) Non-Grass Pokemon (A1-036 Charizard ex, retreat 2) with 1 Grass energy + A1a-006 on bench CANNOT retreat
  const s5 = makeGame(0, 'grass');
  putSlot(s5, 0, 0, 'A1-036', ['grass'], { turnPlaced: 1 }); // Charizard ex (Fire, retreat 2)
  putSlot(s5, 0, 1, 'A1a-006', [], { turnPlaced: 1 });
  putSlot(s5, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  assert.equal(getLegalActions(s5, 0).find((a) => a.kind === 'retreat'), undefined);

  // 6) Without A1a-006 active, B4a-005 (retreat 2) with 1 Grass energy CANNOT retreat (or A1-002 Ivysaur retreat 2)
  const s6 = makeGame(0, 'grass');
  putSlot(s6, 0, 0, 'A1-002', ['grass'], { turnPlaced: 1 }); // Ivysaur retreat 2
  putSlot(s6, 0, 1, 'A1-001', [], { turnPlaced: 1 });
  putSlot(s6, 1, 0, 'A1-183', [], { turnPlaced: 1 });
  assert.equal(getLegalActions(s6, 0).find((a) => a.kind === 'retreat'), undefined);
});
