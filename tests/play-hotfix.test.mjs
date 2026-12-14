import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import { applyPlayAction, applyPlayerChoice, applyPlayerEnergyPick, applyPlayerHandPick, applyPlayerSlotPick, createPlaySession, decodeSlotEnergyList, ENERGY_KEYS, getLegalActions, resolvePromoteChoice, ST_CONFUSE, ST_POISON } from '../public/app/play-engine.mjs';

const read = name => JSON.parse(readFileSync(new URL('../public/data/' + name + '.json', import.meta.url)));
setCardMechanicsDb(read('card-mechanics'));
const cardById = new Map(read('cards').map(c => [c.id, c]));
const blank = createPlaySession().board[0][0];
let uid = 100;

function card(id) {
  const playerDeck = { cards: [{ id, count: 1 }], energy: ['psychic'] };
  return { ...createPlaySession({ playerDeck, cardById }).originDecks[0][0], uid: ++uid };
}

function put(s, side, index, id, energy = []) {
  const c = card(id);
  const ePack = energy.reduce((v, t) => v + (1 << (4 * ENERGY_KEYS.indexOf(t))), 0) >>> 0;
  return s.board[side][index] = { ...blank, occ: true, card: c, hp: c.hp, maxHp: c.hp, ePack, energy: energy.length, prevCards: [] };
}

function game(cur = 0) {
  const s = createPlaySession({ cardById, seed: 918 });
  Object.assign(s, { cur, phase: cur ? 'ai_turn' : 'player_turn', turn: 5, sideTurns: [3, 2], turnEnergyType: ENERGY_KEYS.indexOf('psychic') });
  for (const side of [0, 1]) {
    put(s, side, 0, 'A1-183');
    s.libs[side].push(card('A1-001'), card('A1-033'));
  }
  return s;
}

function act(s, kind, filter = () => true) {
  const action = getLegalActions(s).find(a => a.kind === kind && filter(a));
  assert.ok(action, 'Expected legal action ' + kind);
  applyPlayAction(s, s.cur, action);
}

test('Prank Spinner samples one card from the combined remaining hands, reveals it and returns it to its owner', () => {
  for (const side of [0, 1]) {
    const selected = new Set();
    for (let roll = 0; roll < 3; ++roll) {
      const s = game(side);
      s.hands[side].push(card('B1-213'), card('A1-006'));
      s.hands[1-side].push(card('A1-007'), card('A1-008'));
      s.rng.nextU32 = () => roll;
      act(s, 'trainer', a => a.card.cardId === 'B1-213');
      assert.equal(s.hands.flat().length, 2);
      assert.equal(s.libs.flat().length, 5);
      const owner = s.libs.findIndex(cards => cards.length === 3);
      const returned = s.libs[owner].find(c => ['A1-006','A1-007','A1-008'].includes(c.cardId));
      selected.add(returned.cardId);
      assert.equal(returned.cardId, ['A1-006','A1-007','A1-008'][roll]);
      assert.equal(owner, returned.cardId === 'A1-006' ? side : 1-side);
      assert.ok(s.logs.some(e => e.text.includes(returned.name)));
      assert.ok(s.discards[side].some(c => c.cardId === 'B1-213'));
    }
    assert.equal(selected.size, 3);
    const s = game(side);
    s.hands[side].push(card('B1-213'), card('A1-006'));
    act(s, 'trainer');
    assert.equal(s.libs[side].length, 3);
  }
});

test('Hand evolution offers one choice before drawing and declining keeps the evolution', () => {
  for (const decision of ['activate', 'skip', 'auto', 'ai']) {
    const side = Number(decision === 'ai');
    const s = game(side);
    s.autoPromotePlayer = decision === 'auto';
    put(s, side, 1, 'A1-206');
    s.hands[side].push(card('A3b-034'));
    act(s, 'evolve');
    if (!side && !s.autoPromotePlayer) {
      assert.equal(s.phase, 'need_choice');
      assert.equal(s.libs[side].length, 2);
      assert.equal(applyPlayerChoice(s, 'invalid'), false);
      assert.equal(applyPlayerChoice(s, decision), true);
      assert.equal(applyPlayerChoice(s, 'activate'), false);
      assert.equal(s.phase, 'player_turn');
    }
    assert.equal(s.board[side][1].card.cardId, 'A3b-034');
    assert.equal(s.hands[side].length, decision === 'skip' ? 0 : 2);
  }
});

test('Dig Up leaves the second tool in the discard pile when the hand reaches ten', () => {
  const s = game();
  put(s, 0, 1, 'B2-110');
  s.discards[0].push(card('A2-147'), card('A2-148'));
  s.hands[0].push(card('B2-111'), ...Array.from({ length: 9 }, () => card('A1-001')));
  act(s, 'evolve');
  assert.ok(applyPlayerChoice(s, 'activate'));
  assert.equal(s.hands[0].length, 10);
  assert.equal(s.discards[0].length, 1);
});

test('Optional evolution precedes supporter selection and skipping never consumes a coin', () => {
  const s = game();
  put(s, 0, 1, 'A3-129');
  s.discards[0].push(card('A4b-373'));
  s.hands[0].push(card('B1-194'));
  act(s, 'evolve');
  assert.ok(applyPlayerChoice(s, 'activate'));
  assert.equal(s.pendingChoice.kind, 'discard_supporter_pick');
  assert.ok(applyPlayerChoice(s, '0'));
  assert.equal(s.hands[0][0].cardId, 'A4b-373');
  put(s, 0, 2, 'A1-094');
  s.hands[0].push(card('B4-050'));
  s.rng.flipCoin = () => assert.fail('Skipped Evoshock must not flip');
  act(s, 'evolve');
  assert.ok(applyPlayerChoice(s, 'skip'));
  assert.equal(s.board[1][0].status, 0);
});

test('Budew suppresses the ability-granted Fighting type but keeps printed dual types', () => {
  for (const id of ['B3-051', 'B3-113', 'C1-042']) {
    for (const suppressed of [true, false]) {
      const s = game(1);
      const attacker = put(s, 0, 0, id, Array(3).fill(cardById.get(id).types[0]));
      put(s, 1, 0, 'B3-013');
      const target = put(s, 1, 1, id === 'C1-042' ? 'B2-066' : 'B1-085');
      act(s, suppressed ? 'attack' : 'end_turn');
      act(s, 'end_turn');
      act(s, 'retreat', a => a.benchSlot === 1);
      act(s, 'end_turn');
      act(s, 'attack', a => a.atkIdx === 0);
      const weak = id === 'C1-042' || !suppressed;
      assert.equal(target.maxHp - target.hp, attacker.card.a1Dmg + (weak ? 20 : 0));
    }
  }
});

test('Ignition and Psy Shadow trigger the receiving Pokémon only on Energy Zone attachments', () => {
  for (const activate of [true, false]) {
    const s = game();
    const target = put(s, 0, 0, 'C1-018');
    put(s, 0, 1, 'A1-033');
    s.hands[0].push(card('B1a-012'));
    const enemy = s.board[1][0];
    act(s, 'evolve');
    assert.ok(applyPlayerChoice(s, activate ? 'activate' : 'skip'));
    assert.equal(target.energy, Number(activate));
    assert.equal(enemy.maxHp - enemy.hp, activate ? 30 : 0);
  }
  const s = game();
  const target = put(s, 0, 0, 'P-A-037');
  target.hp -= 40;
  put(s, 0, 1, 'A1-132');
  act(s, 'ability', a => a.boardSlot === 1);
  assert.equal(target.hp, target.maxHp - 20);
  assert.deepEqual(decodeSlotEnergyList(target), ['psychic']);
});

test('Koga returns the entire evolution line, discards tools and energy, and awards no points', () => {
  const s = game();
  const source = put(s, 0, 0, 'A1-174', ['grass']);
  const basic = source.card;
  const evolved = card('A1-175');
  const cape = card('A2-147');
  put(s, 0, 1, 'A1-033');
  s.hands[0].push(evolved, cape, card('A1-222'));
  act(s, 'evolve');
  act(s, 'trainer', a => a.uid === cape.uid);
  act(s, 'trainer', a => a.card.cardId === 'A1-222');
  assert.deepEqual(s.hands[0].map(c => c.uid).sort(), [basic.uid, evolved.uid].sort());
  assert.equal(s.discards[0].filter(c => c.uid === cape.uid).length, 1);
  assert.equal(s.discardedEnergies[0][0], 1);
  assert.equal(s.board[0][0].card.cardId, 'A1-033');
  assert.equal(s.points[1], 0);
});

test('Damage transfer completes before knocking out the recipient', () => {
  for (const id of ['A2-072', 'B3-073']) {
    const s = game();
    const active = s.board[0][0];
    active.hp -= 50;
    const receiver = put(s, 0, 1, id);
    receiver.hp = 10;
    act(s, 'ability', a => a.boardSlot === 1);
    assert.equal(active.maxHp - active.hp, id === 'A2-072' ? 0 : 20);
    assert.ok(!s.board[0][1].occ);
    assert.equal(s.points[1], 1);
    assert.ok(s.discards[0].includes(receiver.card));
  }
});

test('Porygon2 chooses among matching evolution cards and keeps unrelated cards in the deck', () => {
  const outcomes = new Set();
  for (const roll of [0, 1]) {
    const s = game();
    put(s, 0, 0, 'A4-136');
    s.libs[0] = [card('A4-137'), card('A1-001'), card('A2-129')];
    s.rng.nextU32 = () => roll;
    act(s, 'attach_energy', a => a.boardSlot === 0);
    outcomes.add(s.board[0][0].card.cardId);
    assert.equal(s.libs[0].length, 2);
    assert.ok(s.libs[0].some(c => c.cardId === 'A1-001'));
    assert.equal(s.board[0][0].energy, 1);
  }
  assert.deepEqual(outcomes, new Set(['A2-129', 'A4-137']));
});

test('Chansey and Nosepass prevent damage but still take poison, while Dig prevents both', () => {
  for (const id of ['A4-131', 'P-A-045', 'A1-140']) {
    for (const heads of [true, false]) {
      const s = game();
      const guard = put(s, 0, 0, id, ['fighting', 'fighting']);
      put(s, 1, 0, 'A1-063', ['water', 'water']);
      s.rng.flipCoin = () => heads;
      act(s, 'attack');
      act(s, 'attack');
      const poisoned = !heads || id !== 'A1-140';
      assert.equal(Boolean(guard.status & ST_POISON), poisoned);
      assert.equal(guard.maxHp - guard.hp, (heads ? 0 : 50) + (poisoned ? 10 : 0));
    }
  }
});

test('Luxray reduces spread damage for all targets only while active', () => {
  for (const active of [true, false]) {
    const s = game();
    put(s, 0, 0, 'C1-035', ['water', 'water', 'water']);
    const lead = put(s, 1, 0, active ? 'A3a-015' : 'P-B-024');
    const bench = put(s, 1, 1, 'A1-001');
    if (!active) put(s, 1, 2, 'A3a-015');
    act(s, 'attack');
    assert.deepEqual([lead.maxHp - lead.hp, bench.maxHp - bench.hp], active ? [40, 0] : [60, 20]);
  }
});

test('Roaring Moon, Poltchageist and Misdreavus wait for the player before using entry abilities', () => {
  for (const id of ['B3a-047', 'B4-017', 'A4a-032']) {
    for (const activate of [true, false]) {
      const s = game();
      const lead = put(s, 0, 0, 'A1-001');
      lead.hp -= 30;
      const foe = s.board[1][0];
      put(s, 1, 1, 'A1-033');
      const hidden = card('P-A-001');
      s.hands[1].push(hidden);
      s.hands[0].push(card(id));
      act(s, 'place_basic');
      assert.equal(s.phase, 'need_choice');
      assert.ok(applyPlayerChoice(s, activate ? 'activate' : 'skip'));
      assert.equal(s.phase, 'player_turn');
      assert.equal(s.board[1][0] !== foe, activate && id === 'B3a-047');
      assert.equal(lead.maxHp - lead.hp, activate && id === 'B4-017' ? 10 : 30);
      assert.equal(s.logs.some(e => e.text.includes(hidden.name)), activate && id === 'A4a-032');
    }
  }
});

test('Darkness Claw and Interrupt wait for the selected opposing card before ending the turn', () => {
  for (const id of ['B1-151', 'A2-140']) {
    const s = game();
    put(s, 0, 0, id, ['darkness', 'darkness', 'darkness']);
    put(s, 1, 0, 'P-B-024');
    const cards = ['P-A-001', 'P-A-007', 'A1-220'].map(card);
    s.hands[1].push(...cards);
    act(s, 'attack');
    assert.equal(s.phase, 'need_choice');
    assert.deepEqual(s.pendingChoice.options.map(o => o.cardId),
      cards.slice(id === 'B1-151' ? 1 : 0).map(c => c.cardId));
    assert.deepEqual(s.hands[1], cards);
    assert.ok(applyPlayerChoice(s, String(cards[2].uid)));
    assert.equal(s.cur, 1);
    assert.equal(s.discards[1].includes(cards[2]), id === 'B1-151');
    assert.equal(s.libs[1].length, id === 'B1-151' ? 1 : 2);
    assert.ok(s.hands[1].includes(cards[1]));
  }
});

test('Astonish reveals only the returned card and Puppy Pile reveals only matching cards', () => {
  for (const id of ['A2a-031', 'B3-137']) {
    const s = game(1);
    put(s, 1, 0, id, ['water', 'water']);
    const shown = card(id === 'A2a-031' ? 'P-A-001' : 'B3b-010');
    const privateCard = card('A1-220');
    s.hands[id === 'A2a-031' ? 0 : 1].push(shown, privateCard);
    s.rng.flipCoin = () => true;
    s.rng.nextU32 = () => 0;
    act(s, 'attack');
    assert.ok(s.logs.some(e => e.text.includes(shown.name)));
    assert.ok(!s.logs.some(e => e.text.includes(privateCard.name)));
  }
});

test('Retreat cancels delayed damage on the old active and triggers the opposing retreat trap', () => {
  for (const id of ['A4a-033', 'B2-117']) {
    for (const retreat of [false, true]) {
      const s = game();
      put(s, 0, 0, id, ['psychic', 'metal']);
      const old = put(s, 1, 0, 'A1-183', ['fire', 'fire']);
      const next = put(s, 1, 1, 'P-B-024');
      act(s, 'attack');
      const hp = old.hp;
      if (retreat) act(s, 'retreat');
      act(s, 'end_turn');
      assert.equal(next.maxHp - next.hp, retreat && id === 'B2-117' ? 40 : 0);
      if (retreat || id === 'B2-117') assert.equal(old.hp, hp);
      else assert.equal(s.points[0], 1);
    }
  }
});

test('Wild Spin expires if the attacker passes its next turn', () => {
  for (const skip of [true, false]) {
    const s = game();
    put(s, 0, 0, 'B1-134', ['fighting']);
    const lead = put(s, 1, 0, 'P-B-024');
    const bench = put(s, 1, 1, 'P-B-024');
    act(s, 'attack');
    act(s, 'end_turn');
    if (skip) { act(s, 'end_turn'); act(s, 'end_turn'); }
    act(s, 'attack');
    assert.deepEqual([lead.maxHp - lead.hp, bench.maxHp - bench.hp], skip ? [40, 40] : [60, 60]);
  }
});

test('Forced discard sends the whole evolution line and attached tools to discard without scoring', () => {
  const s = game();
  put(s, 0, 0, 'B2-109', Array(4).fill('darkness'));
  const target = put(s, 1, 0, 'A1-003', ['water']);
  target.prevCards = [card('A1-001'), card('A1-002')];
  target.toolCard1 = card('A2-147');
  put(s, 1, 1, 'A1-033');
  s.rng.flipCoin = () => true;
  act(s, 'attack');
  assert.deepEqual(s.discards[1].map(c => c.cardId).sort(), ['A1-001', 'A1-002', 'A1-003', 'A2-147']);
  assert.equal(s.discardedEnergies[1][2], 1);
  assert.equal(s.points[0], 0);
  assert.equal(s.board[1][0].card.cardId, 'A1-033');
});

test('Penny and Smeargle copy the effect without moving the opposing supporter or playing it twice', () => {
  for (const source of ['B2-130', 'A3b-069']) {
    for (const id of ['A2-150', 'A1-220']) {
      const s = game();
      const smeargle = source === 'B2-130';
      const zone = smeargle ? s.hands[1] : s.libs[1];
      const copied = card(id);
      zone.push(copied);
      const water = put(s, 0, 1, 'A1-053');
      const target = put(s, 1, 1, 'A1-001');
      target.hp -= 10;
      let heads = true;
      s.rng.flipCoin = () => { const result = heads; heads = false; return result; };
      if (smeargle) { put(s, 0, 0, source); act(s, 'ability'); }
      else { s.hands[0].push(card(source)); act(s, 'trainer'); }
      assert.equal(s.hands[0].length, 0);
      assert.equal(s.supporterUsed, !smeargle);
      assert.equal(s.board[1][0] === target, id === 'A2-150');
      assert.deepEqual(decodeSlotEnergyList(water), id === 'A1-220' ? ['water'] : []);
      assert.ok(zone.includes(copied));
      assert.ok(!s.discards.flat().includes(copied));
    }
  }
});

test('Dragonair offers both discarded types and recovers only the chosen energy', () => {
  const s = game();
  put(s, 0, 1, 'B4-117');
  s.discardedEnergies[0][1] = s.discardedEnergies[0][2] = 1;
  act(s, 'ability');
  assert.ok(applyPlayerChoice(s, '2'));
  assert.deepEqual(decodeSlotEnergyList(s.board[0][0]), ['water']);
  assert.equal(s.discardedEnergies[0][1], 1);
  assert.equal(s.discardedEnergies[0][2], 0);
});

test('Hiker changes only the selected top cards in the requested order', () => {
  const s = game();
  put(s, 0, 0, 'A1-150');
  put(s, 0, 1, 'A1-150');
  s.hands[0].push(card('A4-161'));
  const old = [...s.libs[0]];
  act(s, 'trainer');
  assert.ok(applyPlayerChoice(s, String(old[0].uid)));
  assert.deepEqual(s.libs[0], old.reverse());
  assert.equal(s.phase, 'player_turn');
});

test('Swanna passes the whole group to one recipient and Regice moves two random energy', () => {
  for (const id of ['A4-063', 'B3-045']) {
    const retained = new Set();
    for (let roll = 0; roll < 6; roll++) {
      const s = game();
      const lead = put(s, 0, 0, id, ['fire', 'water', 'lightning']);
      put(s, 0, 1, 'A1-001');
      const chosen = put(s, 0, 2, 'A1-033');
      put(s, 1, 0, 'P-B-024');
      s.rng.nextU32 = () => roll;
      act(s, 'attack');
      assert.ok(applyPlayerEnergyPick(s, 2));
      assert.ok(!applyPlayerEnergyPick(s, 1));
      assert.equal(chosen.energy, id === 'A4-063' ? 3 : 2);
      assert.equal(chosen.energy + lead.energy, 3);
      for (const e of decodeSlotEnergyList(lead)) retained.add(e);
    }
    assert.equal(retained.size, id === 'A4-063' ? 0 : 3);
  }
});

test('Delcatty allows selecting the type after choosing source and recipient', () => {
  const s = game();
  put(s, 0, 0, 'B4-135', ['water', 'fire']);
  const from = put(s, 0, 1, 'A1-001', ['fire', 'water']);
  const to = put(s, 0, 2, 'A1-033');
  act(s, 'attack');
  assert.ok(applyPlayerSlotPick(s, 0, 1));
  assert.ok(applyPlayerSlotPick(s, 0, 2));
  assert.equal(to.energy, 0);
  assert.ok(applyPlayerChoice(s, '2'));
  assert.deepEqual(decodeSlotEnergyList(from), ['fire']);
  assert.deepEqual(decodeSlotEnergyList(to), ['water']);
  assert.equal(s.pendingSlotPick.kind, 'energy_mix_src');
});

test('Trainer lock lasts one opposing turn, blocks Tools and Stadiums, and allows ordinary Basics', () => {
  for (const id of ['B2b-039', 'B3a-026']) {
    const s = game();
    put(s, 0, 0, id, id === 'B2b-039' ? Array(4).fill('darkness') : ['psychic', 'psychic']);
    put(s, 1, 0, 'P-B-024');
    s.libs[1].push(card('A1-001'), card('A1-033'));
    s.hands[1].push(...['P-A-005', 'A4b-373', 'A2-147', 'B4-154', 'A1-001'].map(card));
    act(s, 'attack');
    const playable = () => s.hands[1].slice(0, 5).map(c => getLegalActions(s).some(a => a.uid === c.uid));
    assert.deepEqual(playable(), [false, false, false, false, true]);
    act(s, 'end_turn');
    act(s, 'end_turn');
    assert.deepEqual(playable(), [true, true, true, true, true]);
  }
});

test('Gale Thrust only counts a switch after Scizor evolves', () => {
  for (const id of ['A4-123','A4-180']) {
    for (const order of ['switch-first','evolve-first','no-switch']) {
      const s = game();
      if (order !== 'no-switch') put(s, 0, 0, 'A1-183', ['metal']);
      put(s, 0, order === 'no-switch' ? 0 : 1, 'A4-006', ['metal','metal']);
      const target = put(s, 1, 0, 'P-B-024');
      s.hands[0].push(card(id));
      if (order === 'switch-first') act(s, 'retreat');
      act(s, 'evolve');
      if (order === 'evolve-first') act(s, 'retreat');
      act(s, 'attack');
      assert.equal(target.maxHp - target.hp, order === 'evolve-first' ? 100 : 50);
    }
  }
});

test('Electromagnetic Wall responds to ordinary and ability-based attachments from the Energy Zone', () => {
  for (const side of [0, 1]) for (const kind of ['attach_energy','ability']) for (const index of [0,1]) {
    const s = game(side);
    const target = put(s, side, 0, 'A2b-035');
    put(s, 1-side, index, 'B1-081');
    act(s, kind, a => a.boardSlot === 0);
    assert.equal(target.energy, 1);
    assert.equal(target.hp, index === 0 ? 130 : 150);
    assert.equal(s.cur, kind === 'ability' ? 1-side : side);
  }
  const s = game();
  put(s, 0, 0, 'A2b-035').hp = 20;
  put(s, 1, 0, 'B1-081');
  act(s, 'ability');
  assert.equal(s.points[1], 2);
  assert.equal(s.winner, 1);
});

test('Iris gives Haxorus its extra point on a knockout and ends the game', () => {
  for (const id of ['B2b-110', 'B4b-176']) {
    const s = game();
    s.points[0] = 1;
    put(s, 0, 0, id, ['fighting','metal','fire']);
    put(s, 1, 0, 'A1-119').hp = 60;
    put(s, 1, 1, 'A1-001');
    s.hands[0].push(card('B2b-067'));
    act(s, 'trainer');
    act(s, 'attack');
    assert.equal(s.points[0], 3);
    assert.equal(s.winner, 0);
  }
});

test('Confusion checks leave Will available for Quick Blow', () => {
  for (const heads of [false, true]) {
    const s = game();
    put(s, 0, 0, 'A3a-060', ['grass']).status |= ST_CONFUSE;
    const target = put(s, 1, 0, 'C1-100');
    s.hands[0].push(card('A4-156'));
    act(s, 'trainer');
    let flips = 0;
    s.rng.nextU32 = () => Number(++flips === 1 && heads);
    act(s, 'attack');
    assert.equal(target.maxHp - target.hp, heads ? 40 : 0);
  }
});

test('Will guarantees the first coin and is consumed by the attack', () => {
  const s = game();
  put(s, 0, 0, 'A1-203', ['fire']);
  const target = put(s, 1, 0, 'C1-100');
  s.hands[0].push(card('A4-156'));
  act(s, 'trainer');
  assert.equal(s.guaranteedHeads, true);
  act(s, 'attack');
  assert.equal(target.maxHp - target.hp, 30);
  assert.equal(s.guaranteedHeads, false);
});

test('First-turn attacks are available at zero cost or once Misty pays the cost', () => {
  for (const side of [0,1]) {
    const s = game(side);
    Object.assign(s, { turn: 1, turnEnergyType: 255 });
    put(s, side, 0, 'A4-070');
    put(s, 1-side, 1, 'A1-001');
    assert.ok(getLegalActions(s).some(a => a.kind === 'attack'));
    const target = put(s, side, 0, 'A1-053');
    put(s, 1-side, 0, 'B1-081');
    assert.ok(!getLegalActions(s).some(a => a.kind === 'attack'));
    s.hands[side].push(card('A1-220'));
    const flips = [true, false];
    s.rng.flipCoin = () => flips.shift();
    act(s, 'trainer');
    assert.equal(target.energy, 1);
    assert.equal(target.maxHp - target.hp, 20);
    act(s, 'attack');
    assert.equal(s.cur, 1-side);
  }
});

test('Flame Patch attaches discarded energy without triggering Electromagnetic Wall', () => {
  const s = game();
  const target = put(s, 0, 0, 'A1-033');
  put(s, 1, 0, 'B1-081');
  s.discardedEnergies[0][1] = 1;
  s.hands[0].push(card('B1-217'));
  act(s, 'trainer');
  assert.equal(target.energy, 1);
  assert.equal(target.hp, target.maxHp);
});

test('Bench damage reduction can prevent the winning knockout', () => {
  for (const [target, expected] of [['A1-182', 10], ['P-B-024', 0]]) {
    const s = game();
    s.points[0] = 2;
    put(s, 0, 0, 'A1-071', ['water', 'water', 'water']);
    put(s, 1, 0, 'P-B-024');
    put(s, 1, 1, target).hp = 40;
    const attack = getLegalActions(s).find(a => a.kind === 'attack');
    assert.ok(attack);
    applyPlayAction(s, 0, { ...attack, targetSlot: 1 });
    const bench = s.board[1][1];
    assert.equal(bench.occ ? bench.hp : 0, expected);
    assert.equal(s.points[0], expected ? 2 : 3);
    assert.equal(s.winner, expected ? null : 0);
  }
});

test('Blizzard applies protection to each defending Pokémon separately', () => {
  const s = game();
  put(s, 0, 0, 'A1-084', ['water', 'water', 'water']);
  const protectedSlot = put(s, 1, 1, 'A3-066');
  const normal = put(s, 1, 2, 'A1-001');
  act(s, 'attack', a => a.atkIdx === 1);
  assert.equal(protectedSlot.hp, protectedSlot.maxHp);
  assert.equal(normal.hp, normal.maxHp - 10);
});

test('Evolution keeps accumulated damage when Starting Plains stops applying', () => {
  for (const slot of [0, 1]) for (const damage of [60, 70]) {
    const s = game();
    s.points[1] = 2;
    const horsea = put(s, 0, slot, 'A1-070');
    s.hands[0].push(card('B2-154'), card('A1-071'));
    act(s, 'trainer');
    assert.equal(horsea.maxHp, 80);
    horsea.hp -= damage;
    act(s, 'evolve', a => a.boardSlot === slot);
    assert.equal(s.points[1], damage === 70 ? 3 : 2);
    assert.equal(s.winner, damage === 70 ? 1 : null);
    if (damage === 60) assert.equal(s.board[0][slot].hp, 10);
    else assert.equal(s.board[0][slot].occ, false);
  }
});

test('Super Fang rounds the remaining HP down and respects effect protection', () => {
  for (const id of ['A2-135', 'A2-177', 'B1-316']) {
    for (const [hp, expected] of [[150, 70], [80, 40], [70, 30], [10, 0], [90, 90]]) {
      const s = game();
      put(s, 0, 0, id, ['fire', 'fire']);
      put(s, 1, 0, hp === 90 ? 'A2-034' : 'P-B-024').hp = hp;
      act(s, 'attack');
      assert.equal(s.board[1][0].occ ? s.board[1][0].hp : 0, expected);
      assert.equal(s.points[0], expected ? 0 : 3); // Mega Latios ex
    }
  }
});

test('A once-per-turn ability follows its Pokémon when two copies switch places', () => {
  for (const side of [0, 1]) {
    const s = game(side);
    const first = put(s, side, 0, 'A1-098', ['grass', 'grass', 'grass']);
    const second = put(s, side, 1, 'A1-098');
    act(s, 'ability', a => a.boardSlot === 1);
    act(s, 'retreat', a => a.benchSlot === 1);
    const abilities = () => getLegalActions(s).filter(a => a.kind === 'ability').map(a => a.boardSlot);
    assert.equal(second.energy, 1);
    assert.deepEqual(abilities(), [1]);
    const before = first.energy;
    act(s, 'ability', a => a.boardSlot === 1);
    assert.equal(first.energy, before + 1);
    assert.deepEqual(abilities(), []);
    s.turn += 2;
    assert.deepEqual(abilities(), [0, 1]);
  }
});

test('Removing Starting Plains or Giant Cape keeps the damage and discards the right card', () => {
  for (const [bonus, removal] of [['B2-154', 'B4-154'], ['B2-154', 'B3-147'], ['A2-147', 'B3-147']]) {
    for (const damage of [40, 70]) {
      const s = game();
      const target = put(s, 0, 0, 'A1-001');
      s.hands[0].push(card(bonus));
      s.hands[1].push(card(removal));
      act(s, 'trainer');
      assert.equal(target.maxHp, 90);
      target.hp -= damage;
      act(s, 'end_turn');
      act(s, 'trainer', a => a.card.cardId === removal);
      assert.equal(s.board[0][0].hp, 70 - damage);
      assert.equal(s.points[1], damage === 70 ? 1 : 0);
      assert.equal(s.winner, damage === 70 ? 1 : null);
      assert.equal(s.discards[0].filter(c => c.cardId === bonus).length, 1);
    }
  }
});

test('Knocking out Lilligant removes its HP bonus before the next Active is chosen', () => {
  const s = game(1);
  put(s, 1, 0, 'B1-017');
  const bench = put(s, 1, 1, 'A1-001');
  put(s, 0, 0, 'A1-145', ['fighting','fighting','fighting']);
  s.hands[1].push(card('B1-018'));
  act(s, 'evolve');
  assert.equal(bench.maxHp, 90);
  bench.hp -= 70;
  act(s, 'end_turn');
  act(s, 'attack');
  assert.equal(s.points[0], 2);
  assert.equal(s.winner, 0);
  assert.equal(s.pendingPromoteSide, null);
});

test('A failed exchange spends the action but preserves the offered card and the deck', () => {
  for (const id of ['A2-146', 'A4b-316', 'A4b-317', 'B3b-069']) {
    const stadium = id === 'B3b-069';
    for (const auto of [false, true]) for (const available of [false, true]) {
      const s = game();
      s.autoPromotePlayer = auto;
      const offer = card('A1-033');
      const target = card(stadium ? 'A2-147' : 'A1-001');
      const filler = card('P-A-001');
      s.libs[0] = available ? [target, filler] : [filler];
      s.hands[0] = [offer, card(id)];
      act(s, 'trainer', a => a.card.cardId === id);
      if (stadium) act(s, 'use_stadium');
      if (!auto) assert.ok(applyPlayerHandPick(s, offer.uid));
      assert.deepEqual(s.hands[0].map(c => c.uid), [available ? target.uid : offer.uid], id);
      assert.deepEqual(s.libs[0].map(c => c.uid).sort(), (available ? [offer.uid, filler.uid] : [filler.uid]).sort());
      if (stadium) assert.ok(!getLegalActions(s, 0).some(a => a.kind === 'use_stadium'));
      else assert.ok(s.discards[0].some(c => c.cardId === id));
    }
  }
});

test('Fossils in hand obey item locks and are not Pokémon Communication costs', () => {
  for (const side of [0, 1]) {
    const s = game(side);
    s.hands[side].push(card('A1-218'), card('A2-146'));
    assert.ok(getLegalActions(s).some(a => a.kind === 'place_basic'));
    assert.ok(!getLegalActions(s).some(a => a.kind === 'trainer'));
    s.hands[side].push(card('A1-011'));
    s.itemLock[side] = 1;
    const place = getLegalActions(s).filter(a => a.kind === 'place_basic');
    assert.deepEqual(place.map(a => a.card.cardId), ['A1-011']);
  }
});

test('Grass Knot uses the current retreat cost after abilities', () => {
  for (const [support, expected] of [['A2a-069',50], [null,90], ['B1a-006',130]]) {
    const s = game();
    put(s, 0, 0, 'A4-005', ['grass','grass','grass']);
    if (support) put(s, support === 'A2a-069' ? 1 : 0, 1, support);
    const target = put(s, 1, 0, 'P-B-024');
    act(s, 'attack');
    assert.equal(target.maxHp - target.hp, expected);
  }
});

test('Double-Punching Family resumes exactly once after a manual promotion', () => {
  for (const pick of [1, 2]) for (const remaining of [40, 100]) {
    const s = game(1);
    put(s, 1, 0, 'B2-127', ['fire','fire','fire']);
    put(s, 0, 0, 'A1-001');
    const targets = [null, put(s, 0, 1, 'A1-211'), put(s, 0, 2, 'A1-211')];
    targets[pick].hp = remaining;
    act(s, 'attack');
    assert.equal(s.phase, 'need_promote');
    assert.equal(resolvePromoteChoice(s, 3), false);
    assert.ok(resolvePromoteChoice(s, pick));
    assert.equal(targets[pick].hp, remaining - 40);
    assert.equal(s.points[1], remaining === 40 ? 2 : 1);
    if (remaining === 40) assert.ok(resolvePromoteChoice(s, 3 - pick));
    assert.equal(targets[3-pick].hp, targets[3-pick].maxHp);
    assert.equal(s.cur, 0);
  }
});

test('Pay Day leaves the deck untouched with a full hand', () => {
  for (const count of [9, 10]) {
    const s = game();
    put(s, 0, 0, 'A1-196', ['fire']);
    s.hands[0].push(...Array.from({ length: count }, () => card('A1-001')));
    act(s, 'attack');
    assert.equal(s.hands[0].length, 10);
    assert.equal(s.libs[0].length, count === 10 ? 2 : 1);
  }
});

test('Klefki discards Giant Cape and scores the resulting knockout', () => {
  const s = game(1);
  put(s, 1, 0, 'A1-001');
  s.hands[1].push(card('A2-147'));
  act(s, 'trainer');
  s.board[1][0].hp = 20;
  act(s, 'end_turn');
  put(s, 0, 1, 'B1-120');
  act(s, 'ability');
  assert.equal(s.winner, 0);
  assert.equal(s.points[0], 1);
  assert.ok(s.discards[0].some(c => c.cardId === 'B1-120'));
  assert.ok(s.discards[1].some(c => c.cardId === 'A2-147'));
});

test('Random recovery samples the eligible discard pile without a manual pick', () => {
  for (const id of ['A2a-073','A3-143','A4-159']) for (const pick of [0, 1]) {
    const s = game();
    s.discards[0].push(card('A1-053'), card('A2-147'), card('A1-074'));
    s.hands[0].push(card(id));
    const flips = [true, false, false];
    s.rng.flipCoin = () => flips.shift();
    s.rng.nextU32 = () => pick;
    act(s, 'trainer');
    assert.ok(!s.pendingChoice);
    assert.deepEqual(s.hands[0].map(c => c.cardId), [pick ? 'A1-074' : 'A1-053']);
    assert.ok(s.discards[0].some(c => c.cardId === 'A2-147'));
  }
});

test('Ancient and Future labels apply to the printed ex cards only', () => {
  for (const [id, tags] of [['B2a-063',0],['B2a-045',0],['B3a-036',1],['B3a-019',2]]) {
    assert.equal(card(id).tagBits & 3, tags, id);
  }
});

test('Wailord counts its sixteenth Water Energy as Water', () => {
  const s = game();
  const whale = put(s, 0, 0, 'B1-057', Array(15).fill('water'));
  const target = put(s, 1, 0, 'B1a-052');
  s.turnEnergyType = ENERGY_KEYS.indexOf('water');
  act(s, 'attach_energy');
  assert.deepEqual(decodeSlotEnergyList(whale), Array(16).fill('water'));
  act(s, 'attack');
  assert.equal(target.maxHp - target.hp, 220);
  assert.equal(s.points[0], 3);
});

test('Hyper Beam samples individual attached energy, including repeated types', () => {
  for (const roll of [0, 1, 2]) {
    const s = game();
    put(s, 0, 0, 'A1-078', Array(4).fill('water'));
    const target = put(s, 1, 0, 'A1-211', ['grass','grass','water']);
    s.rng.nextU32 = () => roll;
    act(s, 'attack');
    assert.deepEqual(decodeSlotEnergyList(target), roll < 2 ? ['grass','water'] : ['grass','grass']);
    assert.equal(s.discardedEnergies[1][roll < 2 ? 0 : 2], 1);
  }
});

test('A knockout discards the attached tool exactly once for the correct owner', () => {
  for (const slot of [0, 1]) {
    const s = game(1);
    put(s, 1, slot, 'A1-001');
    const cape = card('A2-147');
    s.hands[1].push(cape);
    const a = getLegalActions(s).find(a => a.kind === 'trainer');
    applyPlayAction(s, 1, { ...a, targetSlot: slot });
    s.board[1][slot].hp = 40;
    act(s, 'end_turn');
    put(s, 0, 0, 'A1-071', Array(3).fill('water'));
    const b = getLegalActions(s).find(a => a.kind === 'attack');
    applyPlayAction(s, 0, { ...b, targetSlot: slot });
    assert.equal(s.discards[1].filter(c => c.uid === cape.uid).length, 1);
    assert.ok(!s.discards[0].includes(cape));
  }
});
