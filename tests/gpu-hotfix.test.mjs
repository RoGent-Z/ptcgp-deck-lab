import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/battle/gpu-sim.mjs', import.meta.url), 'utf8');

test('FastSim starts even while the desktop GPU probe is pending', { timeout: 5000 }, async t => {
  const { probeEngine } = await import('../public/app/battle.mjs');
  const original = Object.getOwnPropertyDescriptor(navigator, 'gpu');
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const requestAdapter = t.mock.fn(() => pending);
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter } });
  t.after(() => {
    release(null);
    if (original) Object.defineProperty(navigator, 'gpu', original);
    else delete navigator.gpu;
  });
  const bytes = readFileSync(new URL('../public/battle/fastsim.wasm', import.meta.url));
  t.mock.method(globalThis, 'fetch', async url => url === 'battle/fastsim.wasm'
    ? new Response(bytes) : new Response(null, { status: 404 }));
  const [first, second] = await Promise.all([probeEngine(), probeEngine()]);
  assert.equal(requestAdapter.mock.callCount(), 1);
  assert.equal(first.ready, true);
  assert.equal(typeof first.fastSim, 'function');
  assert.equal(first.fastSim, second.fastSim);
  assert.equal(first.gpuSim, null);
});

// These two WGSL helpers only use integer arithmetic, array accesses and
// structured control flow. Exercise the actual helper bodies on CPU-only CI.
function helper(name, globals) {
  const body = source.match(new RegExp('fn ' + name + '\\([^\\n]+\\{([\\s\\S]*?)\\n\\}'))?.[1];
  assert.ok(body, name);
  return runInNewContext('(cur, foe) => {' + body.replace(/(\d+)u\b/g, '$1') + '}', globals);
}

test('WebGPU branches before accessing a previous evolution and permits paid opening attacks', () => {
  assert.doesNotMatch(source, /select\(atk_c,/);
  assert.match(source, /if \(ai >= 2u\) \{ src_c = wg_cards/);
  assert.match(source, /if \(atk_idx >= 2u && g\.board\[cur\]\[0\]\.prev_ci < 41u\) \{ src_atk_c = wg_cards/);
  assert.match(source, /if \(g\.board\[cur\]\[0\]\.occ == 1 && !cant_atk\)/);
  assert.match(source, /var energy_attached = \(turn == 1u\)/);
});

test('B1-213 samples one card from both remaining hands and shuffles only its owner', () => {
  assert.match(source, /sub == 9\) \{ playable = g\.hand_len\[cur\] \+ g\.hand_len\[foe\] > 1u/);
  assert.match(source, /case 9: \{\s*prank_spinner\(cur, foe\);/);
  const g = {};
  let pick;
  const shuffled = [];
  const play = helper('prank_spinner', { g, rng_next: () => pick, shuffle_deck: side => shuffled.push(side) });
  for (const cur of [0, 1]) {
    for (const hands of [[[], []], [[1, 2], []], [[], [3]], [[1, 2, 3], [4, 5]]]) {
      const pool = hands[cur].concat(hands[1 - cur]);
      for (pick = 0; pick < Math.max(1, pool.length); pick++) {
        shuffled.length = 0;
        g.hands = hands.map(h => h.slice());
        g.hand_len = hands.map(h => h.length);
        g.libs = [[], []];
        g.lib_len = [0, 0];
        play(cur, 1 - cur);
        const owner = hands.findIndex(h => h.includes(pool[pick]));
        assert.deepEqual(shuffled, pool.length ? [owner] : []);
        for (const side of [0, 1]) {
          const returned = side === owner ? [pool[pick]] : [];
          assert.deepEqual(g.libs[side], returned);
          assert.equal(g.lib_len[side], returned.length);
          assert.deepEqual(g.hands[side].slice(0, g.hand_len[side]).sort(), hands[side].filter(id => !returned.includes(id)));
        }
      }
    }
  }
});

test('B3-147 playability and resolution share the same target on either board', () => {
  assert.match(source, /playable = field_blower_target\(cur, foe\) < 9u/);
  assert.match(source, /let pick = field_blower_target\(cur, foe\)/);
  const g = {};
  const choose = helper('field_blower_target', { g, s_tool_cnt: slot => slot.tool + slot.tool2 });
  for (const cur of [0, 1]) {
    const foe = 1 - cur;
    g.stadium = 0;
    g.board = [0, 1].map(() => Array.from({ length: 4 }, () => ({ occ: 1, tool: 0, tool2: 0 })));
    assert.equal(choose(cur, foe), 9);
    g.board[cur][3].tool2 = 1;
    assert.equal(choose(cur, foe), cur * 4 + 3);
    g.stadium = 1;
    assert.equal(choose(cur, foe), 8);
    g.board[foe][0].tool = 1;
    assert.equal(choose(cur, foe), foe * 4);
    g.board[foe][0].occ = 0;
    assert.equal(choose(cur, foe), 8);
  }
});
