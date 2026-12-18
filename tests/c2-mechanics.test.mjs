import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCardV3Template, setCardMechanicsDb } from '../public/app/core.mjs';
import { ensureCardCoverage, executeDeckCardOptimize, getUnsupportedCards, resolveOpponentLineup } from '../public/app/battle.mjs';
import { state } from '../public/app/data.mjs';
import { instantiateBattle } from '../public/battle/runtime.mjs';
import { instantiateFastSim } from '../public/battle/fastsim-runtime.mjs';
import {
  applyPlayAction,
  createPlaySession,
  ENERGY_KEYS,
  getLegalActions,
  ST_PARALYZE,
  ST_POISON,
  ST_TOXIC20,
  ST_TOXIC40
} from '../public/app/play-engine.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
setCardMechanicsDb(read('card-mechanics'));
const cardById = new Map(read('cards').map((c) => [c.id, c]));
const blank = createPlaySession().board[0][0];
let uid = 5000;

test('C2 and P-C decks stay playable and optimizable after the legacy card list loads', async (t) => {
  const cards = [...cardById.values()].filter(c => c.set === 'C2' || (c.set === 'P-C' && c.number >= 14 && c.number <= 27));
  assert.equal(cards.length, 146);
  for (const c of cards) assert.equal(getCardV3Template(c.id)?.length, 26, c.id);
  const wasm = name => readFileSync(new URL(`../public/battle/${name}.wasm`, import.meta.url));
  const wasmModule = await WebAssembly.compile(wasm('deckgym'));
  const runtimeFn = await instantiateBattle(wasmModule);
  const fastSimFn = await instantiateFastSim(wasm('fastsim'));
  const saved = { ...state };
  t.after(() => Object.assign(state, saved));
  Object.assign(state, { cards, cardsById: cardById, engineReady: true, coverageMap: null, wasmModule, runtimeFn, fastSimFn });
  const coverage = ensureCardCoverage(cards.map(c => c.id));
  assert.deepEqual(getUnsupportedCards(cards, coverage), []);
  assert.equal(getUnsupportedCards([{ id: 'C2-999' }], { 'C2-999': 'Unknown card' }).length, 1);
  assert.equal(getUnsupportedCards([{ id: 'C2-025' }], { 'C2-025': 'Not implemented' }).length, 1);

  const pair = nums => nums.map(n => ({ id: 'C2-' + String(n).padStart(3, '0'), count: 2 }));
  const deck = { id: 'water', cards: pair([17, 18, 19, 22, 25, 79, 83, 84, 87, 88]), energy: ['water'] };
  const enemy = { cards: pair([29, 30, 31, 32, 33, 37, 84, 85, 87, 88]), energy: ['lightning'] };
  const { selected } = resolveOpponentLineup({ entries: [{ id: 'lightning', representative: enemy }] }, coverage);
  assert.equal(selected.length, 1);
  const result = await executeDeckCardOptimize({ deck, targetCardId: 'C2-084', lineup: selected });
  assert.ok(result.topList.length > 1);
  for (const r of [result.baseline, ...result.topList]) {
    assert.equal(r.games, 56);
    assert.equal(r.wins + r.draws + r.losses, r.games);
  }
});

function card(id, deckEnergy = ['psychic', 'grass', 'fire', 'water', 'lightning', 'fighting', 'darkness', 'metal']) {
  const playerDeck = { cards: [{ id, count: 1 }], energy: deckEnergy };
  return { ...createPlaySession({ playerDeck, cardById }).originDecks[0][0], uid: ++uid };
}

function put(s, side, index, id, energy = []) {
  const c = card(id);
  const ePack = energy.reduce((v, t) => v + (1 << (4 * ENERGY_KEYS.indexOf(t))), 0) >>> 0;
  return (s.board[side][index] = {
    ...blank,
    occ: true,
    card: c,
    hp: c.hp,
    maxHp: c.hp,
    ePack,
    energy: energy.length,
    prevCards: [],
    turnPlaced: 1
  });
}

function game(cur = 0) {
  const s = createPlaySession({ cardById, seed: 2026 });
  Object.assign(s, {
    cur,
    phase: cur ? 'ai_turn' : 'player_turn',
    turn: 5,
    sideTurns: [3, 3],
    turnEnergyType: ENERGY_KEYS.indexOf('psychic'),
    autoPromotePlayer: true
  });
  return s;
}

function act(s, kind, filter = () => true) {
  const action = getLegalActions(s).find((a) => a.kind === kind && filter(a));
  assert.ok(action, `Expected legal action ${kind}`);
  applyPlayAction(s, s.cur, action);
  return action;
}

function makeRng(nextFn, flipFn) {
  let i = 0;
  return {
    nextU32() { return nextFn ? nextFn(i++) : 0; },
    flipCoin(sess) {
      if (sess?.guaranteedHeads) { sess.guaranteedHeads = false; return true; }
      return flipFn ? flipFn(i++) : true;
    }
  };
}

test('C2-005 / P-C-014 Venomoth (Stinging Scales) hits only damaged foes and respects Sunken Temple', () => {
  const s = game(0);
  put(s, 0, 0, 'C2-005');
  const oppAct = put(s, 1, 0, 'A1-033'); // 60 HP undamaged
  const oppB1 = put(s, 1, 1, 'A1-053'); oppB1.hp -= 10; // damaged bench
  const oppB2 = put(s, 1, 2, 'A1-033'); // undamaged bench

  // Legality + execution hit only damaged B1
  act(s, 'ability', (a) => a.card.cardId === 'C2-005');
  assert.equal(oppAct.hp, oppAct.maxHp);
  assert.equal(oppB1.hp, oppB1.maxHp - 20);
  assert.equal(oppB2.hp, oppB2.maxHp);

  // If Active is undamaged and only Bench is damaged, Sunken Temple (stadium=15) blocks bench damage & Venomoth cannot activate
  const s2 = game(0);
  s2.stadium = 15;
  put(s2, 0, 0, 'P-C-014');
  put(s2, 1, 0, 'A1-033');
  const b1 = put(s2, 1, 1, 'A1-053'); b1.hp -= 10;
  assert.equal(getLegalActions(s2).some((a) => a.kind === 'ability'), false);

  // Verify Checkup/KO order: if Active is KO'd and Bench 1 with 10 HP promotes, promoted slot was only hit once (not promoted before resolving)
  const s3 = game(0);
  put(s3, 0, 0, 'C2-005');
  const a0 = put(s3, 1, 0, 'A1-033'); a0.hp = 10; // damaged & gets KO'd (10 - 10)
  const a1 = put(s3, 1, 1, 'A1-053'); a1.hp = 20; // damaged & left at 10 HP
  act(s3, 'ability', (a) => a.card.cardId === 'C2-005');
  assert.equal(s3.points[0], 1);
  assert.equal(s3.board[1][0].card.cardId, 'A1-053');
  assert.equal(s3.board[1][0].hp, 10);
});

test('C2-008 Golisopod (Armor Press) reduces incoming damage by 30 on opponent next turn', () => {
  const s = game(0);
  put(s, 0, 0, 'C2-008', ['grass', 'grass', 'colorless']);
  put(s, 1, 0, 'A1-034', ['fire', 'colorless', 'colorless']); // 60 dmg Claw Slash
  s.libs[0].push(card('A1-033'), card('A1-033'));
  s.libs[1].push(card('A1-033'), card('A1-033'));
  act(s, 'attack');
  assert.equal(s.cur, 1);
  act(s, 'attack');
  // Golisopod 120 HP - (60 - 30) = 90 HP (also Weakness: Fire +20 -> 60 + 20 - 30 = 50 -> 70 HP)
  assert.equal(s.board[0][0].hp, 120 - (60 + 20 - 30));
});

test('C2-030 Alolan Raichu (Zip-Zap Surfing) paralyzes ONLY when moved from Bench to Active this turn', () => {
  // Case 1: did NOT switch in this turn
  const s1 = game(0);
  put(s1, 0, 0, 'C2-030', ['lightning', 'lightning', 'lightning']);
  put(s1, 1, 0, 'C2-079'); // 150 HP weak to lightning (+20)
  s1.libs[0].push(card('A1-033')); s1.libs[1].push(card('A1-033'));
  act(s1, 'attack');
  assert.equal(s1.board[1][0].hp, 150 - (80 + 20));
  assert.equal(s1.board[1][0].status & ST_PARALYZE, 0);

  // Case 2: switched in from Bench to Active this turn via retreat
  const s2 = game(0);
  put(s2, 0, 0, 'A1-033', ['colorless']); // Charmander retreat cost 1
  put(s2, 0, 1, 'C2-030', ['lightning', 'lightning', 'lightning']);
  put(s2, 1, 0, 'C2-079');
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'retreat', (a) => a.benchSlot === 1);
  assert.equal(s2.board[0][0].card.cardId, 'C2-030');
  act(s2, 'attack');
  assert.notEqual(s2.board[1][0].status & ST_PARALYZE, 0);
});

test('C2-041 Togekiss (Cheering Tailwind) grants +30 damage only to Basic Pokémon', () => {
  const s1 = game(0);
  put(s1, 0, 0, 'A1-053', ['water']); // Basic Squirtle 20 dmg
  put(s1, 0, 1, 'C2-041'); // Togekiss on Bench
  put(s1, 1, 0, 'A1-180'); // Bisharp 90 HP, not weak to water
  s1.libs[0].push(card('A1-033')); s1.libs[1].push(card('A1-033'));
  act(s1, 'attack');
  assert.equal(s1.board[1][0].hp, 90 - (20 + 30));

  // Stage 1 attacker gets +0 from Togekiss
  const s2 = game(0);
  put(s2, 0, 0, 'A1-034', ['fire', 'colorless', 'colorless']); // Stage 1 Charmeleon 60 dmg
  put(s2, 0, 1, 'C2-041');
  put(s2, 1, 0, 'A1a-014'); // Volcarona 120 HP, not weak to fire
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'attack');
  assert.equal(s2.board[1][0].hp, 120 - 60);
});

test('C2-048 Sinistea (Dual Draw) & C2-049 Polteageist (Poltergeist)', () => {
  const s1 = game(0);
  put(s1, 0, 0, 'C2-048', ['colorless']);
  put(s1, 1, 0, 'A1-033');
  s1.libs[0].push(card('A1-033'), card('C2-085'));
  s1.libs[1].push(card('A1-053'), card('C2-084'));
  act(s1, 'attack');
  // Each drew 1 on Sinistea's attack, and P1 drew 1 more on beginTurn
  assert.equal(s1.hands[0].length, 1);
  assert.equal(s1.hands[1].length, 2);

  // Polteageist with 2 Trainers + 1 Fossil in opp hand -> 3 * 40 = 120 dmg (not 40+120!)
  const s2 = game(0);
  put(s2, 0, 0, 'C2-049', ['psychic']);
  put(s2, 1, 0, 'C2-079'); // 150 HP, not weak to Psychic
  s2.hands[1].push(card('C2-084'), card('C2-085'), card('A1-218'), card('A1-033')); // 2 trainers + 1 fossil + 1 pokemon
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'attack');
  assert.equal(s2.board[1][0].hp, 150 - 120);
  assert.ok(s2.logs.some(entry => /查看對手手牌.*巨型炸彈.*卡娜莉/.test(entry.text)));

  // Polteageist with 0 Trainers in opp hand deals 0 dmg
  const s3 = game(0);
  put(s3, 0, 0, 'C2-049', ['psychic']);
  put(s3, 1, 0, 'C2-079');
  s3.hands[1].push(card('A1-033'));
  s3.libs[0].push(card('A1-033')); s3.libs[1].push(card('A1-033'));
  act(s3, 'attack');
  assert.equal(s3.board[1][0].hp, 150);
});

test('C2-052 Machamp (Goal-Saving Chop) prevents opponent from gaining points during their next turn', () => {
  const s = game(0);
  put(s, 0, 0, 'C2-052', ['fighting', 'fighting', 'fighting', 'colorless']);
  put(s, 0, 1, 'A1-033'); // 60 HP bench
  const fAct = put(s, 1, 0, 'C2-079'); fAct.hp = 120; // Lugia ex survived 100+20? -> make 200 HP or undamaged + bench
  fAct.maxHp = 200; fAct.hp = 200;
  fAct.card = card('C2-079');
  put(s, 1, 0, 'P-C-017'); // Mega Victreebel ex 230 HP -> survives 100
  put(s, 1, 1, 'A1-033');
  s.board[1][0].ePack = 1 << (4 * ENERGY_KEYS.indexOf('grass'));
  s.board[1][0].energy = 2; // give enough grass energy? Let's put A1a-014 Volcarona 120 HP -> make HP 150? Even simpler: attach 200-dmg Lugia ex C2-079, set hp=150!
  put(s, 1, 0, 'C2-079', ['colorless', 'colorless', 'colorless', 'colorless']);
  s.board[1][0].maxHp = 250; s.board[1][0].hp = 250;
  s.libs[0].push(card('A1-033'), card('A1-033'), card('A1-033'));
  s.libs[1].push(card('A1-033'), card('A1-033'), card('A1-033'));

  act(s, 'attack'); // P0 Machamp deals 100 -> Lugia ex 150 HP remaining, P1 noPointsLock=6 (s.turn+1)
  assert.equal(s.cur, 1);
  assert.equal(s.turn, 6);

  // P1 Lugia ex KO's P0 Machamp on Turn 6 -> P1 gains 0 points!
  act(s, 'attack', (a) => a.atkIdx === 1); // 海神風暴 200 dmg KO
  assert.equal(s.points[1], 0, 'Opponent must gain 0 points during Goal-Saving Chop lock turn');
  assert.equal(s.board[0][0].card.cardId, 'A1-033'); // bench promoted cleanly

  // After lock clears (P0 ends turn 7 without Machamp, P1 attacks on turn 8), P1 DOES gain points normally
  act(s, 'end_turn');
  assert.equal(s.turn, 8);
  const fAtk = put(s, 1, 0, 'C2-038', ['lightning']); // Morpeko 40 dmg? A1-033 has 60 HP, use C2-065 Bisharp 90 dmg!
  put(s, 1, 0, 'C2-065', ['darkness', 'colorless']);
  act(s, 'attack');
  assert.equal(s.points[1], 1);
});

test('C2-056 Claydol (Seal in Clay) blocks attaching Tools from hand for both sides', () => {
  const s = game(0);
  put(s, 0, 0, 'A1-033');
  put(s, 1, 0, 'C2-056');
  s.hands[0].push(card('C2-084')); // Giant Bomb Tool
  assert.equal(getLegalActions(s).some((a) => a.kind === 'trainer' && a.card.cardId === 'C2-084'), false);

  // Opponent also blocked when own Claydol is in play
  const s2 = game(1);
  put(s2, 0, 0, 'C2-056');
  put(s2, 1, 0, 'A1-033');
  s2.hands[1].push(card('C2-084'));
  assert.equal(getLegalActions(s2).some((a) => a.kind === 'trainer' && a.card.cardId === 'C2-084'), false);
});

test('C2-072 Jirachi (Doom Desire) discards all energy and KOs Defending Pokémon at end of opponent next turn', () => {
  const s = game(0);
  put(s, 0, 0, 'C2-072', ['metal', 'colorless', 'colorless']);
  put(s, 1, 0, 'C2-079');
  put(s, 1, 1, 'A1-033');
  s.libs[0].push(card('A1-033'), card('A1-033'));
  s.libs[1].push(card('A1-033'), card('A1-033'));

  act(s, 'attack');
  assert.equal(s.board[0][0].energy, 0, 'Doom Desire discards all energy from Jirachi');
  assert.equal(s.cur, 1);
  assert.equal(s.board[1][0].card.cardId, 'C2-079', 'Not KOed yet during opponent turn');
  act(s, 'end_turn');
  assert.equal(s.points[0], 2, 'Defending Lugia ex KOed at end of opponent next turn (2 pts)');
  assert.equal(s.board[1][0].card.cardId, 'A1-033');

  // Switching out clears delayedEffect before end of turn
  const s2 = game(0);
  put(s2, 0, 0, 'C2-072', ['metal', 'colorless']);
  put(s2, 1, 0, 'C2-079');
  put(s2, 1, 1, 'A1-033');
  s2.libs[0].push(card('A1-033'), card('A1-033'));
  s2.libs[1].push(card('A1-033'), card('A1-033'));
  act(s2, 'attack');
  // P1 retreats C2-079 -> A1-033 (cost 2)
  s2.board[1][0].ePack = 1 << (4 * ENERGY_KEYS.indexOf('metal'));
  s2.board[1][0].ePack += 1 << (4 * ENERGY_KEYS.indexOf('metal'));
  s2.board[1][0].energy = 2;
  act(s2, 'retreat', (a) => a.benchSlot === 1);
  act(s2, 'end_turn');
  assert.equal(s2.points[0], 0, 'Switching removes Jirachi delayed KO');
});

test('C2-075 Dragapult (Dragon Darts) & C2-078 Pidgeot (Mach Draw) & C2-088 Sunken Temple', () => {
  const s = game(0);
  put(s, 0, 0, 'C2-075', ['fire', 'psychic', 'colorless']);
  put(s, 0, 1, 'C2-078'); // Mach Draw on bench
  put(s, 1, 0, 'C2-079'); // 150 HP
  put(s, 1, 1, 'A1-053'); // 60 HP bench
  s.libs[0].push(card('A1-033'), card('C2-085'));
  s.libs[1].push(card('A1-033'));

  // Pidgeot draws 1 card from bench
  act(s, 'ability', (a) => a.card.cardId === 'C2-078');
  assert.equal(s.hands[0].length, 1);

  // Dragapult hits Active for 60 and Bench for 60 (KO -> 1 pt)
  act(s, 'attack');
  assert.equal(s.board[1][0].hp, 150 - 60);
  assert.equal(s.points[0], 1);

  // With Sunken Temple active, Dragon Darts only damages Active (Bench takes 0)
  const s2 = game(0);
  put(s2, 0, 0, 'C2-075', ['fire', 'psychic', 'colorless']);
  s2.hands[0].push(card('C2-088'));
  put(s2, 1, 0, 'C2-079');
  put(s2, 1, 1, 'A1-053');
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'trainer', (a) => a.card.cardId === 'C2-088');
  assert.equal(s2.stadium, 15);
  act(s2, 'attack');
  assert.equal(s2.board[1][0].hp, 150 - 60);
  assert.equal(s2.board[1][1].hp, 60);
  assert.equal(s2.points[0], 0);
});

test('C2-083 Silver Feather attaches 2 [W] energy from discard ONLY to Active Lugia ex', () => {
  // Active Lugia ex + [W] in discard -> attaches up to 2 [W]
  const s = game(0);
  put(s, 0, 0, 'C2-079');
  put(s, 1, 0, 'A1-033');
  s.discardedEnergies[0][ENERGY_KEYS.indexOf('water')] = 3;
  s.hands[0].push(card('C2-083'));
  act(s, 'trainer', (a) => a.card.cardId === 'C2-083');
  assert.equal(s.board[0][0].energy, 2);
  assert.equal(s.discardedEnergies[0][ENERGY_KEYS.indexOf('water')], 1);

  // Lugia ex ONLY on Bench -> NOT playable!
  const s2 = game(0);
  put(s2, 0, 0, 'A1-033');
  put(s2, 0, 1, 'C2-079');
  s2.discardedEnergies[0][ENERGY_KEYS.indexOf('water')] = 2;
  s2.hands[0].push(card('C2-083'));
  assert.equal(getLegalActions(s2).some((a) => a.kind === 'trainer' && a.card.cardId === 'C2-083'), false);
});

test('C2-084 Giant Bomb deals 80 retaliation on >=120 hit, 0 on <120 hit, and discards at end of opponent turn', () => {
  // >=120 hit triggers 80 recoil
  const s1 = game(1);
  put(s1, 0, 0, 'C2-079'); // 150 HP
  s1.board[0][0].tool = 29;
  s1.board[0][0].toolCard1 = card('C2-084');
  put(s1, 1, 0, 'C2-079', ['colorless', 'colorless', 'colorless', 'colorless']); // 200 dmg attack
  s1.libs[0].push(card('A1-033')); s1.libs[1].push(card('A1-033'));
  act(s1, 'attack', (a) => a.atkIdx === 1);
  assert.equal(s1.board[1][0].hp, 150 - 80, 'Giant Bomb deals 80 damage to attacker on >=120 hit');
  assert.ok(s1.discards[0].some((c) => c.cardId === 'C2-084'));

  // <120 hit does NOT trigger 80 recoil, and Giant Bomb discards at end of opponent turn
  const s2 = game(1);
  const def = put(s2, 0, 0, 'C2-079');
  def.tool = 29;
  def.toolName1 = '巨大炸彈';
  def.toolCard1 = card('C2-084');
  put(s2, 1, 0, 'C2-065', ['darkness', 'colorless']); // 90 dmg attack
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'attack');
  assert.equal(s2.board[1][0].hp, 90, '<120 hit does not trigger Giant Bomb');
  assert.equal(s2.board[0][0].tool, 0, 'Giant Bomb is discarded at end of opponent turn');
  assert.ok(s2.discards[0].some((c) => c.cardId === 'C2-084'));
});

test('C2-085 Canari, C2-086 Grimsley, C2-087 Young Expeditioner, P-C-023 Alder', () => {
  // Canari searches 2 Basic [L] Pokémon
  const s1 = game(0);
  put(s1, 0, 0, 'A1-033');
  s1.libs[0].push(card('C2-038'), card('C2-029'), card('C2-030'), card('A1-033')); // C2-030 is Stage 1, 2 Basics [L]
  s1.hands[0].push(card('C2-085'));
  act(s1, 'trainer', (a) => a.card.cardId === 'C2-085');
  assert.equal(s1.hands[0].length, 2);
  assert.ok(s1.hands[0].every((c) => c.stage === 0 && c.typeCode === ENERGY_KEYS.indexOf('lightning')));

  // Grimsley: heads +100, tails +0 for Liepard / Bisharp
  for (const h of [true, false]) {
    const s2 = game(0);
    s2.rng = makeRng(() => 0, () => h);
    put(s2, 0, 0, 'C2-065', ['darkness', 'colorless']); // Bisharp 90 dmg
    put(s2, 1, 0, 'P-C-017'); // 230 HP
    s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
    s2.hands[0].push(card('C2-086'));
    act(s2, 'trainer', (a) => a.card.cardId === 'C2-086');
    act(s2, 'attack');
    assert.equal(s2.board[1][0].hp, h ? 230 - 190 : 230 - 90);
  }

  // Young Expeditioner: -20 to Basic, 0 to Stage 1
  const s3 = game(0);
  put(s3, 0, 0, 'P-C-021'); // Basic Bouffalant 100 HP
  put(s3, 1, 0, 'C2-065', ['darkness', 'colorless']); // Bisharp 90 dmg
  s3.libs[0].push(card('A1-033')); s3.libs[1].push(card('A1-033'));
  s3.hands[0].push(card('C2-087'));
  act(s3, 'trainer', (a) => a.card.cardId === 'C2-087');
  act(s3, 'end_turn');
  act(s3, 'attack');
  assert.equal(s3.board[0][0].hp, 100 - (90 - 20));

  const s4 = game(0);
  put(s4, 0, 0, 'A1-034'); // Stage 1 Charmeleon 90 HP
  put(s4, 1, 0, 'C2-065', ['darkness', 'colorless']); // Bisharp 90 dmg? Avoid exact KO, use C2-038 Morpeko 40 dmg
  put(s4, 1, 0, 'C2-038', ['lightning']);
  s4.libs[0].push(card('A1-033')); s4.libs[1].push(card('A1-033'));
  s4.hands[0].push(card('C2-087'));
  act(s4, 'trainer', (a) => a.card.cardId === 'C2-087');
  act(s4, 'end_turn');
  act(s4, 'attack');
  assert.equal(s4.board[0][0].hp, 90 - 40, 'Stage 1 gets no Young Expeditioner reduction');

  // Alder: Bouffalant [C][C] reduced to 0 cost
  const s5 = game(0);
  put(s5, 0, 0, 'P-C-021'); // 0 energy
  put(s5, 1, 0, 'A1-033');
  s5.hands[0].push(card('P-C-023'));
  assert.equal(getLegalActions(s5).some((a) => a.kind === 'attack'), false);
  act(s5, 'trainer', (a) => a.card.cardId === 'P-C-023');
  assert.equal(getLegalActions(s5).some((a) => a.kind === 'attack'), true);
});

test('P-C-017 Mega Victreebel ex (Noxious Acid 30 Poison) & P-C-022 Lechonk (Follow the Scent)', () => {
  // Noxious Acid deals 80 attack dmg + 30 Checkup Poison dmg
  const s1 = game(0);
  put(s1, 0, 0, 'P-C-017', ['grass', 'grass']);
  put(s1, 1, 0, 'C2-079'); // 150 HP
  s1.libs[0].push(card('A1-033')); s1.libs[1].push(card('A1-033'));
  act(s1, 'attack');
  assert.equal(s1.board[1][0].status & (ST_POISON | ST_TOXIC20), ST_POISON | ST_TOXIC20);
  assert.equal(s1.board[1][0].hp, 150 - 80 - 30, 'Checkup deals 30 poison damage');

  // Does not downgrade ST_TOXIC40 (64 stays 40 dmg)
  const s2 = game(0);
  put(s2, 0, 0, 'P-C-017', ['grass', 'grass']);
  const f = put(s2, 1, 0, 'P-C-017'); // 230 HP
  f.status |= ST_TOXIC40;
  s2.libs[0].push(card('A1-033')); s2.libs[1].push(card('A1-033'));
  act(s2, 'attack');
  assert.equal(f.hp, 230 - 80 - 40, 'ST_TOXIC40 takes priority over Toxic 30');

  // Lechonk coin heads recovers discarded card & updates discPoke; tails recovers nothing
  for (const h of [true, false]) {
    const s3 = game(0);
    s3.rng = makeRng(() => 0, () => h);
    put(s3, 0, 0, 'P-C-022', ['colorless']);
    put(s3, 1, 0, 'A1-033');
    s3.discards[0].push(card('C2-084'));
    s3.discTool[0] = 1;
    s3.libs[0].push(card('A1-033')); s3.libs[1].push(card('A1-033'));
    act(s3, 'attack');
    if (h) {
      assert.equal(s3.discards[0].length, 0);
      assert.equal(s3.discTool[0], 0);
      assert.ok(s3.hands[0].some((c) => c.cardId === 'C2-084'));
    } else {
      assert.equal(s3.discards[0].length, 1);
      assert.equal(s3.hands[0].length, 0);
    }
  }
});
