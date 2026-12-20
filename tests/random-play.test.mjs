import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  drawPlayOpponent, playOpponents, playStrategyKey, preparePlayStrategies, RANDOM_TOP_TEN
} from '../public/app/battle.mjs';
import { state } from '../public/app/data.mjs';
import { resolvePlayPlan, uiState } from '../public/app/views.mjs';

const read = file => JSON.parse(readFileSync(new URL('../public/data/' + file, import.meta.url), 'utf8'));
const meta = read('meta.top.json');
const playerDeck = meta.entries[0].representative;
const targets = playOpponents(meta, playerDeck);

function strategy({ aiDeck, playerDeck }) {
  const rank = targets.find(t => t.aiDeck.id === aiDeck.id)?.rank || 1;
  return {
    key: playStrategyKey(playerDeck, aiDeck),
    playerWeights: Array(22).fill(rank),
    enemyWeights: Array(22).fill(-rank),
    aiBonuses: { test: rank }
  };
}

test('random play trains every current opponent before the draw and uses the selected pair', async () => {
  const strategies = {};
  const seen = [], progress = [];
  const success = await preparePlayStrategies({
    playerDeck, targets, strategies, signal: new AbortController().signal,
    train: async args => {
      assert.equal(drawPlayOpponent(targets, strategies, () => assert.fail('early draw')), null);
      assert.equal(args.aiOppId, args.aiDeck.oppId);
      seen.push(args.aiOppId);
      args.onProgress({ frac: .6 });
      args.onProgress({ frac: .2 });
      return strategy(args);
    },
    onProgress: p => progress.push(p.frac)
  });
  assert.ok(success);
  assert.deepEqual(seen, meta.entries.slice(0, 10).map(e => e.id));
  assert.deepEqual(progress, [...progress].sort((a,b) => a-b));
  assert.equal(Object.keys(strategies).length, 10);
  for (let i = 0; i < 100; i++) {
    const match = drawPlayOpponent(targets, strategies, () => (i + 0.5) / 100);
    const expected = targets[Math.floor(i / 10)];
    assert.equal(match.aiDeck.id, expected.aiDeck.id);
    assert.equal(match.strategy.enemyWeights[0], -expected.rank);
    assert.equal(match.strategy.playerWeights[0], expected.rank);
    assert.equal(match.strategy.aiBonuses.test, expected.rank);
  }
  assert.equal(drawPlayOpponent([targets[4]], strategies, () => assert.fail('fixed opponent')).aiDeck.id, targets[4].aiDeck.id);
  assert.equal(drawPlayOpponent(targets.slice(0,9), strategies), null);
});

test('cancellation discards late results and resuming trains only unfinished pairings', async () => {
  const strategies = {}, ctrl = new AbortController();
  let calls = 0;
  assert.equal(await preparePlayStrategies({
    playerDeck, targets, strategies, signal: ctrl.signal,
    train: async args => {
      if (++calls === 4) ctrl.abort();
      return strategy(args);
    }
  }), false);
  assert.equal(Object.keys(strategies).length, 3);
  assert.equal(drawPlayOpponent(targets, strategies), null);
  await preparePlayStrategies({
    playerDeck, targets, strategies, signal: new AbortController().signal,
    train: async args => { calls++; return strategy(args); }
  });
  assert.equal(calls, 11);
  assert.equal(Object.keys(strategies).length, 10);
});

test('same list under two opponents stays independent, deck edits invalidate only affected matches', () => {
  const a = targets[0].aiDeck;
  const key = playStrategyKey(playerDeck, a);
  assert.notEqual(key, playStrategyKey(playerDeck, { ...a, id: 'meta:other' }));
  assert.notEqual(key, playStrategyKey({ ...playerDeck, energy: ['Other'] }, a));
  assert.notEqual(key, playStrategyKey(playerDeck, { ...a, cards: a.cards.slice(1) }));
  assert.equal(key, playStrategyKey(playerDeck, { ...a, cards: [...a.cards].reverse() }));
  const changed = structuredClone(meta);
  changed.entries[2].representative.energy = ['Other'];
  const next = playOpponents(changed, playerDeck);
  assert.deepEqual(next.filter((t, i) => t.key !== targets[i].key).map(t=>t.rank), [3]);
});

test('invalid, missing or duplicate top-ten entries block random play without substituting rank 11', () => {
  state.cardsById = new Map(read('cards.json').map(c => [c.id, c]));
  state.draft = playerDeck;
  state.meta = structuredClone(meta);
  uiState.battle.playAiDeckKey = RANDOM_TOP_TEN;
  const plan = resolvePlayPlan();
  assert.equal(plan.issue, '');
  assert.equal(plan.targets.length, 10);
  state.meta.entries[1].representative = null;
  assert.ok(resolvePlayPlan().issue);
  assert.equal(resolvePlayPlan().targets.at(-1).aiDeck.oppId, meta.entries[9].id);
  state.meta.entries[1] = state.meta.entries[0];
  assert.ok(resolvePlayPlan().issue);
  state.meta.entries = meta.entries.slice(0, 9);
  assert.ok(resolvePlayPlan().issue);
  uiState.battle.playAiDeckKey = targets[0].aiDeck.id;
  assert.equal(resolvePlayPlan().issue, '');
  assert.equal(resolvePlayPlan().targets.length, 1);
});

test('incomplete or mismatched strategies cannot enter the pool', async () => {
  for (const result of [null, {key:targets[0].key}, strategy({playerDeck,aiDeck:targets[1].aiDeck})]) {
    const strategies = {};
    await assert.rejects(preparePlayStrategies({
      playerDeck, targets, strategies, signal: new AbortController().signal, train: async () => result
    }), /對手策略未完成/);
    assert.deepEqual(strategies, {});
  }
});
