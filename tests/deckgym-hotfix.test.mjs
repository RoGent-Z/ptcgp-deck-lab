import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { instantiateBattle } from '../public/battle/runtime.mjs';
import { getUnsupportedCards } from '../public/app/battle.mjs';

const engine = await instantiateBattle(readFileSync(new URL('../public/battle/deckgym.wasm', import.meta.url)));
const deck = basic => ({
  cards: [basic, 'A1-003', 'A1-004', 'A1-010', 'A1-013', 'A1-035', 'A1-036', 'A1-055', 'A1-056', 'A1-082']
    .map(id => ({ id, count: 2 })),
  energy: ['Psychic']
});
const weights = Object.assign(Array(22).fill(0), {0:1,9:22,10:22,13:40,14:45});

test('All three Mew prints pass the deck gate and Psychic scales with opposing energy', () => {
  for (const id of ['SP1-028', 'SP1-029', 'SP1-030']) {
    const mine = deck(id);
    const { coverage } = engine({op:'coverage', ids:[...mine.cards.map(c => c.id), 'ZZ-999']});
    assert.equal(coverage[id], 'Fully implemented');
    assert.deepEqual(getUnsupportedCards(mine.cards, coverage), []);
    assert.equal(getUnsupportedCards([{id:'ZZ-999'}], coverage).length, 1);
    for (const energy of [0, 2]) {
      const result = engine({
        op:'game', deck:mine, enemy:deck('A1-211'), weights,
        enemy_weights:energy ? weights : Object.assign(Array(22).fill(0), {0:8}),
        seed:1, first:0, replay:true
      });
      assert.ifError(result.error);
      const hit = result.replay.find(s => s.actor === 0 && s.action === 'Attack(Psychic)');
      assert.ok(hit);
      assert.equal(hit.board[0].active.name, 'Mew');
      assert.equal(hit.board[1].active.energy, energy);
      assert.equal(hit.board[1].active.hp, 150 - 30 - 20 * energy);
    }
  }
});
