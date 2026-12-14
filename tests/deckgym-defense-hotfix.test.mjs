import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instantiateBattle } from '../public/battle/runtime.mjs';

const engine = await instantiateBattle(readFileSync(new URL('../public/battle/deckgym.wasm', import.meta.url)));

// Preserve deck order from the v0.2.25 supplemental audit. The fillers cannot enter play.
function deck(energy, ...ids) {
  const filler = ['A1-003', 'A1-004', 'A1-010', 'A1-013', 'A1-035', 'A1-036', 'A1-055', 'A1-056', 'A1-082'];
  return {
    cards: [...ids, ...filler].slice(0, 10).map(id => ({ id, count: 2 })),
    energy: [energy].flat()
  };
}

function replay(seed, mine, enemy, ours, theirs) {
  const weights = values => Object.assign(Array(22).fill(0), values);
  const result = engine({
    op: 'game', seed, first: seed & 1, deck: mine, enemy, replay: true,
    weights: weights(ours), enemy_weights: weights(theirs)
  });
  assert.ifError(result.error);
  return result.replay;
}

function attack(steps, turn, actor, name, will = false) {
  const index = steps.findIndex(s => s.turn === turn && s.actor === actor && s.action === `Attack(${name})`);
  assert.ok(index > 0, `Missing ${name} on turn ${turn}`);
  const playedWill = steps.slice(0, index).some(s =>
    s.turn === turn && s.actor === actor && s.action === 'Play(A4 156 Will)');
  assert.equal(playedWill, will, `Will before ${name} on turn ${turn}`);
  return [steps[index - 1], steps[index]];
}

for (const [move, branch, seed, damage, tick] of [
  ['Dig', 'heads', 2, 0, 0],
  ['Dig', 'tails', 10, 40, 10],
  ['Dig', 'Will', 2, 0, 0],
  ['Dive', 'heads', 3, 0, 0],
  ['Dive', 'tails', 5, 70, 20]
]) {
  test(`${move} (${branch}) checks retaliation and the first ${move === 'Dig' ? 'poison' : 'burn'} tick`, () => {
    const dig = move === 'Dig';
    const will = branch === 'Will';
    const mine = dig ? deck('Fighting', 'A1-140', 'A1-139', ...(will ? ['A4-156'] : []))
      : deck('Water', 'A1a-024', 'A2-147');
    const enemy = dig ? deck('Darkness', 'C1-086') : deck(['Fire', 'Fighting'], 'B4-123');
    const steps = replay(seed, mine, enemy,
      {0:1, 2:3, 4:35, 6:30, 7:40, 9:6, 13:40, 14:20, 17:-20, 20:30},
      {0:1, 2:1, 4:35, 6:30, 7:30, 9:20, 13:40, 14:20, 17:-30, 20:30});
    const turn = dig ? 3 : 6;
    const [start, hit] = attack(steps, turn, 0, move, will);
    const [before, counter] = attack(steps, turn + 1, 1, dig ? 'Venomous Fang' : 'Searing Flame');
    const next = steps.find(s => s.turn === turn + 2);
    assert.equal(next.board[0].active.name, dig ? 'Dugtrio' : 'Cramorant');
    assert.deepEqual([
      start.board[1].active.hp - hit.board[1].active.hp,
      before.board[0].active.hp - counter.board[0].active.hp,
      counter.board[0].active.hp - next.board[0].active.hp
    ], [60, damage, tick]);
  });
}

const discardWeights = {2:3, 4:38, 7:39, 9:85, 13:12, 14:6, 17:-20};
const defenderWeights = {2:3, 4:75, 7:60, 9:-40, 13:22, 14:1, 15:4, 17:-20};

for (const [seed, turn, will, discard] of [[2, 5, false, 1], [2, 9, false, 0], [30, 5, true, 1]]) {
  test(`Drill Run deals 50 and discards ${discard} Energy (seed ${seed}, turn ${turn})`, () => {
    const steps = replay(seed, deck('Fire', 'A1-192', 'A1-191', 'A4-156'),
      deck('Water', 'A3-051'), discardWeights, defenderWeights);
    const [before, after] = attack(steps, turn, 0, 'Drill Run', will);
    const target = before.board[1].active;
    assert.equal(target.name, 'Wishiwashi ex');
    assert.ok(target.energy > 0);
    assert.deepEqual([target.hp - after.board[1].active.hp, target.energy - after.board[1].active.energy,
      after.points[0]], [50, discard, 0]);
  });
}

const reuniclus = deck('Psychic', 'B1a-034', 'B1a-033', 'B1a-032', 'A3-144', 'P-A-007');
reuniclus.cards[2].count = 1;
reuniclus.cards.push({id: 'A3a-056', count: 1});

for (const wounded of [false, true]) {
  test(`Crunch deals 80 and removing one Energy ${wounded ? 'knocks out Reuniclus' : 'leaves Reuniclus at 10 HP'}`, () => {
    // In the wounded variant, Rockruff deals 20 with Tackle before evolving.
    const mine = wounded ? deck('Fighting', 'A3-100', 'A3-099', 'A4-156', 'P-A-007')
      : deck('Fighting', 'A3-100', 'A3-098', 'A4-156');
    const steps = replay(4, mine, reuniclus, {...discardWeights, 0:5, 9:20}, {...defenderWeights, 0:6, 16:-35});
    const [before, after] = attack(steps, 7, 0, 'Crunch', true);
    const target = before.board[1].active;
    assert.deepEqual([target.name, target.hp, target.energy, before.points[0]],
      ['Reuniclus', wounded ? 100 : 120, 1, 0]);
    const remaining = after.board[1].active;
    if (wounded) assert.equal(remaining, null);
    assert.deepEqual([remaining?.hp ?? 0, remaining?.energy ?? 0, after.points[0]],
      wounded ? [0, 0, 1] : [10, 0, 0]);
  });
}

test('Swagger removes Energy without triggering weakness damage on Reuniclus', () => {
  const steps = replay(180, deck('Darkness', 'B2-094', 'A4-156', 'B3a-046', 'P-A-007'),
    reuniclus, discardWeights, {...defenderWeights, 0:6, 9:45});
  const [before, after] = attack(steps, 7, 0, 'Swagger', true);
  const target = before.board[1].active;
  assert.deepEqual([target.name, target.hp, target.energy], ['Reuniclus', 140, 3]);
  assert.deepEqual([after.board[1].active.hp, after.board[1].active.energy, after.points[0]], [110, 2, 0]);
});

test('Swagger has no damage even when there is no Energy to discard', () => {
  const steps = replay(1, deck('Darkness', 'B2-094', 'A4-156'),
    deck('Water', 'A3-051'), discardWeights, defenderWeights);
  const [before, after] = attack(steps, 2, 0, 'Swagger');
  assert.equal(before.board[1].active.energy, 0);
  assert.deepEqual(after.board[1].active, before.board[1].active);
});
