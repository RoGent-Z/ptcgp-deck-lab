import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instantiateBattle } from '../public/battle/runtime.mjs';

const run = await instantiateBattle(readFileSync(new URL('../public/battle/deckgym.wasm', import.meta.url)));
const deck = {
  cards: Array.from({length:10}, (_, i) => ({id:'A1-' + String(i + 1).padStart(3, '0'), count:2})),
  energy:['Grass']
};
const weights = Array(22).fill(0);
const base = {deck, weights, enemy_weights:weights, seed_prefix:'test'};

test('DeckGym test chunks preserve v0.2.25 UTF-8 seeds and starting seats', () => {
  const input = {...base, op:'test_chunk', enemy:deck, total_per_opp:6, start_idx:0, count:5};
  for (const [opponent_id, outcomes, turns] of [['abc','WLLWL',[7,6,6,6,7]], ['正','LLLLL',[6,6,6,7,7]]]) {
    assert.deepEqual(run({...input, opponent_id}), {opponentId:opponent_id, startIdx:0, outcomes, turns});
    assert.equal(run({...input, opponent_id, start_idx:2, count:3}).outcomes, outcomes.slice(2));
  }
});

test('DeckGym exploration keeps paired seats, candidate totals and decision features across chunks', () => {
  const input = {...base, op:'explore_chunk', enemies:['abc','def'].map(id => ({id,...deck})),
    candidates:[weights, weights], games_per_opponent:4, start_game:0, count:8};
  const all = run(input);
  assert.deepEqual([all.wins, all.losses, all.draws, all.turnsSum], [4,0,4,146]);
  const part = run({...input, start_game:3, count:3});
  assert.deepEqual(part.byOpponent.map(o => o.byCandidate.map(c => c.games)), [[0,1],[1,1]]);
  const first = run({...input, count:1}).byCandidate[0];
  assert.equal(first.winFeatCount, 1);
  assert.ok(Math.abs(first.winFeatSum[2] + 0.7750463821892394) < 1e-12);
});
