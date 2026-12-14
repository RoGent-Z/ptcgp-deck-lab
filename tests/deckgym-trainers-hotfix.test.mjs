import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instantiateBattle } from '../public/battle/runtime.mjs';

const engine = await instantiateBattle(readFileSync(new URL('../public/battle/deckgym.wasm', import.meta.url)));
const weights = values => Object.assign(Array(22).fill(0), values);
const play = weights({0:-10, 2:3, 3:2, 4:30, 6:4, 7:12, 9:4, 10:1, 13:4, 14:4, 20:6, 21:4});

// The v0.2.25 paired replays use two copies of each card, with unreachable evolutions as filler.
function deck(energy, ...ids) {
  const filler = ['A1-003','A1-004','A1-010','A1-013','A1-035','A1-036','A1-055','A1-056','A1-082'];
  return {cards: [...ids, ...filler].slice(0, 10).map(id => ({id, count: 2})), energy: [energy]};
}

function replay(seed, mine, enemy, theirs, ours = play) {
  const result = engine({
    op: 'game', seed, first: seed & 1, replay: true, deck: mine, enemy,
    weights: ours, enemy_weights: theirs
  });
  assert.ifError(result.error);
  return result.replay;
}

const fossils = {
  'A1-216':'Helix Fossil', 'A1-217':'Dome Fossil', 'A1-218':'Old Amber', 'A1a-063':'Old Amber',
  'A2-144':'Skull Fossil', 'A2-145':'Armor Fossil', 'A4b-312':'Old Amber', 'A4b-313':'Old Amber',
  'B1-214':'Plume Fossil', 'B1-216':'Cover Fossil', 'B2-144':'Jaw Fossil', 'B2-146':'Sail Fossil',
  'B4-146':'Claw Fossil', 'B4-147':'Root Fossil'
};
for (const [seed, blocker, energy, attack] of [
  [3, 'B1-109', 'Psychic', 'Jingly Noise'],
  [6, 'B2-040', 'Water', 'Frozen Lock']
]) {
  test(attack + ' blocks all Fossil prints in hand on the next turn', () => {
    const enemy = deck(energy, blocker);
    const lock = weights({0:1, 2:-10, 4:20, 6:10, 7:30, 9:15, 13:40, 14:20, 17:-20});
    const idle = weights({0:8, 2:1, 13:10, 14:10});
    for (const [id, name] of Object.entries(fossils)) {
      const mine = deck('Grass', 'A1-211', id);
      const locked = replay(seed, mine, enemy, lock);
      const control = replay(seed, mine, enemy, idle);
      const hit = locked.find(s => s.actor === 1 && s.action.startsWith('Attack('));
      assert.equal(hit?.action, 'Attack(' + attack + ')');
      assert.ok(!control.some(s => s.turn <= hit.turn && s.action.startsWith('Attack(')));
      const next = steps => steps.filter(s => s.actor === 0 && s.turn === hit.turn + 1);
      const placed = s => s.action.startsWith('Place(' + name + ',');
      const turn = next(locked), free = next(control);
      assert.equal(turn.at(-1)?.action, 'EndTurn');
      assert.equal(turn[0].board[0].hand, free[0].board[0].hand);
      assert.ok(free.find(placed)?.board[0].bench.some(c => c.name === name && c.hp === 40), id);
      assert.ok(!turn.some(placed), id + ' was placed under Item lock');
    }
  });
}

for (const [seed, attacker, energy, damage, hp] of [
  [23, 'A1-128', 'Grass', 0, 120],
  [55, 'A1-198', 'Grass', 40, 60],
  [129, 'A1-128', 'Psychic', 120, 120]
]) {
  test('Field Blower removes Starting Plains on both sides after ' + damage + ' damage', () => {
    const opponent = weights({0:2, 2:2, 3:1, 4:5, 6:18, 7:20, 13:10, 14:10});
    const health = step => step.board.map(side => side.active?.hp ?? 0);
    for (const id of ['B3-147', 'B4b-202', 'B4b-368']) {
      const steps = replay(seed, deck(energy, id, attacker), deck('Grass', 'A1-202', 'B2-154'), opponent);
      const i = steps.findIndex(s => s.action === 'DiscardActiveStadium');
      assert.ok(i > 1 && steps.slice(0, i).some(s => s.action === 'Play(B2 154 Starting Plains)'));
      assert.equal(steps[i - 1].action, 'Play(' + id.replace('-', ' ') + ' Field Blower)');
      assert.deepEqual(health(steps[i - 1]), [hp + 20, 140 - damage]);
      assert.deepEqual(health(steps[i]), [hp, 120 - damage], id);
      assert.deepEqual(steps[i].points, [damage === 120 ? 1 : 0, 0]);
      assert.equal(steps[i].board[1].hand, steps[i - 1].board[1].hand);
    }
  });
}

for (const id of ['A4-156', 'A4-196']) {
  test(id + ' Will forces Quick Blow heads only when the attack passes confusion', () => {
    const ralts = deck('Psychic', 'B2-063'), attacker = deck('Grass', 'A3a-060', id);
    const confuse = weights({0:1, 2:3, 4:35, 7:40, 9:6, 13:40, 14:20, 17:-20, 20:30});
    const attack = weights({0:1, 2:1, 4:35, 7:30, 9:20, 13:40, 14:20, 17:-30, 20:30});
    function damage(seed, confused, will) {
      const steps = replay(seed, ralts, attacker, attack, confused ? confuse : weights({0:8}));
      const i = steps.findIndex(s => s.actor === 1 && s.action.startsWith('Attack('));
      assert.equal(steps[i]?.action, 'Attack(Quick Blow)');
      const prior = steps.slice(0, i), turn = steps[i].turn;
      assert.equal(prior.some(s => s.turn === turn - 1 && s.action === 'Attack(Confuse Ray)'), confused);
      assert.equal(prior.some(s => s.turn === turn && s.action === 'Play(' + id.replace('-', ' ') + ' Will)'), will);
      return steps[i - 1].board[0].active.hp - steps[i].board[0].active.hp;
    }
    assert.equal(damage(3, true, false), 20);
    assert.equal(damage(35, false, true), 40);
    const hits = [21, 35, 49, 93, 181, 225].map(seed => damage(seed, true, true));
    assert.deepEqual(new Set(hits), new Set([0, 40]));
  });
}
