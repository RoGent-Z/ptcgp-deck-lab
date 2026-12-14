import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { encodeCardForFastSim, encodeDeckEnergyMask, setCardMechanicsDb } from "../public/app/core.mjs";
import { instantiateFastSim } from "../public/battle/fastsim-runtime.mjs";

const asset = name => readFile(new URL("../public/" + name, import.meta.url));
const cards = JSON.parse(await asset("data/cards.json"));
const byId = new Map(cards.map(c => [c.id, c]));
setCardMechanicsDb(JSON.parse(await asset("data/card-mechanics.json")));
const run = await instantiateFastSim(await asset("battle/fastsim.wasm"));
const policy = p => Object.assign(Array(22).fill(0), p);

// Fill the decks with unrelated Stage 2 cards to keep the active lines predictable.
function deck(ids, energy = "Grass") {
  const names = new Set(ids.map(id => byId.get(id).limitName));
  const group = [...ids];
  for (const c of cards) {
    if (group.length === 10) break;
    if (c.stage !== "stage2" || c.abilities.length || names.has(c.limitName)
      || names.has(c.evolvesFrom) || group.some(id => byId.get(id).evolvesFrom === c.nameEn)) continue;
    names.add(c.limitName);
    group.push(c.id);
  }
  const slots = group.flatMap(id => [id, id]);
  const compact = slots.map(id => encodeCardForFastSim(byId.get(id), 0, byId));
  const deckEnergyMask = encodeDeckEnergyMask([energy], compact);
  return { slots, packed: compact.map(c => ({ ...c, deckEnergyMask })) };
}

function replay(mine, enemy, weights, enemy_weights, seed, first = 0) {
  const game = run({ op: "replay_game", deck: mine.packed, enemy: enemy.packed, weights,
    enemy_weights, seed_base: seed, game_idx: first, total_per_opp: 2 });
  assert.ifError(game.error);
  return game.steps;
}

test("FastSim preserves damage and awards a KO immediately when Field Blower removes Giant Cape", () => {
  const weights = policy({2:5, 4:5, 5:4, 6:4, 7:5, 9:4, 10:2, 13:4, 14:4, 19:8, 21:8});
  const enemyWeights = policy({0:2, 2:2, 3:1, 4:5, 6:18, 7:20, 13:10, 14:10});
  const enemy = deck(["A1-202", "A2-147"]);
  for (const damage of [0, 120]) {
    const mine = deck(["B3-147", "A1-128"], damage ? "Psychic" : "Grass");
    const steps = replay(mine, enemy, weights, enemyWeights, 8);
    const i = steps.findIndex(s => !s.actor && s.kind === 6 && mine.slots[s.cardIdx] === "B3-147");
    assert.ok(i > 0);
    assert.equal(steps[i - 1].board[1].hp, 140 - damage);
    assert.equal(steps[i].board[1].hp ?? 0, 120 - damage);
    assert.deepEqual(steps[i].points, [damage ? 1 : 0, 0]);
  }
});

test("FastSim resolves energy-based HP loss during Gyarados's attack on Reuniclus", () => {
  const mine = deck(["A1-078", "A1-077"], "Water");
  const enemy = deck(["B1a-034", "B1a-033", "B1a-032", "A3-144", "P-A-007"], "Psychic");
  // One copy of the basic and a single filler, preserving the replay deck order.
  enemy.packed.splice(5, 1);
  enemy.packed.push({ ...encodeCardForFastSim(byId.get("A3a-056"), 0, byId), deckEnergyMask: enemy.packed[0].deckEnergyMask });
  const weights = policy({0:5, 2:3, 4:38, 7:39, 9:20, 13:12, 14:6, 17:-20});
  const enemyWeights = policy({0:6, 2:3, 4:75, 7:60, 9:-40, 13:22, 14:1, 15:4, 16:-35, 17:-20});
  for (const [seed, turn, before, hp, score] of [[6, 9, 120, 0, 1], [8, 15, 140, 10, 0]]) {
    const steps = replay(mine, enemy, weights, enemyWeights, seed);
    const i = steps.findIndex(s => s.turn === turn && s.kind === 10 && !s.actor);
    assert.ok(i > 0);
    assert.equal(steps[i - 1].board[1].hp, before);
    assert.equal(steps[i].aux1, 100);
    assert.equal(steps[i].board[1].hp ?? 0, hp);
    assert.deepEqual(steps[i].points, [score, 0]);
  }
});

test("FastSim permits paid attacks on the opening turn but skips normal energy generation", () => {
  for (const id of ["A4-101", "A1-001"]) {
    const mine = deck([id], "Grass");
    const steps = replay(mine, deck(["B4-120"]), policy({0:1, 2:12, 9:40, 10:25, 21:40}), policy({0:1}), 1);
    const turn = steps.filter(s => s.turn === 1);
    assert.ok(turn.length);
    assert.equal(turn.some(s => s.kind === 8), false);
    assert.equal(turn.some(s => s.kind === 10), id === "A4-101");
    if (id === "A4-101") assert.equal(turn.find(s => s.kind === 10).aux1, 20);
  }
});

test("WebGPU allocates enough bytes for every GameState including both Trainer locks", async () => {
  const source = (await asset("battle/gpu-sim.mjs")).toString("utf8");
  function words(type) {
    if (/^[iu]32$/.test(type)) return 1;
    const array = type.match(/^array<(.+),\s*(\d+)>$/);
    if (array) return Number(array[2]) * words(array[1]);
    const body = source.split("struct " + type + " {")[1].split("};")[0];
    return body.trim().split("\n").reduce((n, line) => n + words(line.trim().match(/^\w+:\s*(.+),$/)[1]), 0);
  }
  const allocated = Number(source.match(/const SIM_STATE_BYTES = (\d+) \* 4/)[1]);
  assert.equal(allocated, words("GameState"));
});

test("FastSim blocks every Trainer on the turn after Flutter Mane ex's first attack only", () => {
  const mine = deck(["B3a-026"], "Psychic");
  const enemy = deck(["P-B-024", "B4-154", "A2-147", "A4b-373", "P-A-005"]);
  const weights = policy({0:1, 2:8, 3:5, 4:30, 6:8, 7:50, 9:20, 10:20, 13:40, 14:45, 19:12, 21:30});
  let locked = 0, expired = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const steps = replay(mine, enemy, weights, weights, seed, 1);
    const first = steps.find(s => !s.actor && s.kind === 10 && mine.slots[s.cardIdx] === "B3a-026");
    if (!first || !steps.some(s => s.turn === first.turn + 1)) continue;
    const trainers = steps.filter(s => s.actor && s.kind === 6);
    assert.equal(trainers.some(s => s.turn === first.turn + 1), false, 'seed ' + seed);
    locked++;
    if (trainers.some(s => s.turn === first.turn + 3)) expired++;
  }
  assert.ok(locked > 250 && expired > 0);
});

test("Prank Spinner removes one card from the combined remaining hands", () => {
  const mine = deck(["B1-213", "B4-120"]);
  const enemy = deck(["B4-120", "P-B-024", "A1-128", "B4-124", "A2-147", "A2-148", "A2-149", "B2-154"]);
  const weights = policy({0:-2, 2:32, 3:5, 4:5, 6:12, 7:14, 13:1, 14:3, 19:10, 21:15});
  const owners = new Set();
  for (let seed = 1; seed <= 64; seed++) {
    const steps = replay(mine, enemy, weights, weights, seed, seed & 1);
    const i = steps.findIndex(s => s.actor === 0 && s.kind === 6 && mine.slots[s.cardIdx] === "B1-213");
    if (i < 1) continue;
    const before = steps[i - 1].board;
    const after = steps[i].board;
    const spent = before.map((b, p) => b.hand - Number(p === 0) - after[p].hand);
    assert.deepEqual(spent, after.map((b, p) => b.deck - before[p].deck));
    assert.equal(spent[0] + spent[1], 1);
    if (before[0].hand > 1 && before[1].hand > 0) owners.add(spent.indexOf(1));
  }
  assert.deepEqual(owners, new Set([0, 1]));
});

test("Electromagnetic Wall reacts to Giratina ex's Energy Zone ability and normal attachment", () => {
  const mine = deck(["B1-081", "B1-184"], "Lightning");
  const enemy = deck(["A2b-035"], "Psychic");
  const seen = new Set();
  for (let seed = 1; seed <= 16 && seen.size < 2; seed++) {
    const steps = replay(mine, enemy, policy({4:20, 5:3}), policy({6:7, 13:10, 14:8, 15:4}), seed);
    for (const [i, s] of steps.entries()) {
      if (!i || s.actor !== 1 || s.aux1 !== 0 || enemy.slots[s.cardIdx] !== "A2b-035") continue;
      if (!(s.kind === 8 || (s.kind === 7 && (s.aux2 & 65535) === 1027))) continue;
      const [own, target] = steps[i - 1].board;
      if (mine.slots[own.cardIdx] !== "B1-081" || target.hp <= 20) continue;
      assert.equal(s.board[1].energy, target.energy + 1);
      const reaction = steps[i + 1];
      assert.equal(reaction.actor, 0);
      assert.equal(reaction.aux2 & 255, 22);
      assert.equal(reaction.board[1].hp, target.hp - 20);
      seen.add(s.kind);
    }
  }
  assert.deepEqual(seen, new Set([7, 8]));
});

test("Gale Thrust grants its bonus only if Scizor itself switched in", () => {
  const mine = deck(["A4-123", "A4-006", "A1-001"], "Metal");
  const weights = policy({2:6,4:7,6:4,9:4,10:3,13:16,15:8,17:16,18:1,19:2,21:4});
  const enemy = deck(["A1-211"]);
  const seen = new Set();
  for (const seed of [69, 3, 2]) {
    const steps = replay(mine, enemy, weights, policy({0:8}), seed, 1);
    for (const [i, s] of steps.entries()) {
      if (s.actor || s.kind !== 10 || mine.slots[s.cardIdx] !== "A4-123") continue;
      const before = steps.slice(0, i).filter(t => t.actor === 0 && s.turn === t.turn);
      const switched = before.find(t => t.kind === 9);
      const incoming = switched ? mine.slots[switched.aux2] : null;
      if (incoming === "A4-006") assert.ok(before.some(t => t.kind === 5 && t.aux1 === 0));
      assert.equal(s.aux1, incoming === "A4-123" ? 100 : 50);
      seen.add(incoming);
    }
  }
  assert.deepEqual(seen, new Set(["A4-123", "A4-006", null]));
});

test("FastSim preserves damage through evolution and scores a lost HP bonus", () => {
  const mine = deck(["A1-071", "A1-070", "B2-154"], "Fire");
  // One of each Pokémon, so neither can be replaced by a second Horsea.
  mine.packed.splice(3, 1);
  mine.packed.splice(1, 1);
  const filler = encodeCardForFastSim(byId.get("A3a-056"), 0, byId);
  for (let i = 0; i < 2; i++) mine.packed.push({ ...filler, deckEnergyMask: mine.packed[0].deckEnergyMask });
  const weights = policy({0:5,2:3,4:38,7:39,9:-80,13:7,14:6,17:-20,20:25});
  const steps = replay(mine, deck(["A1-211"]), weights, Object.assign([...weights], {9:22}), 31, 1);
  const i = steps.findIndex(s => s.actor === 0 && s.kind === 5 && s.cardIdx === 0);
  assert.ok(i > 0);
  assert.equal(steps[i-1].board[0].maxHp, 80);
  assert.equal(steps[i-1].board[0].hp, 10);
  assert.equal(steps[i].points[1], 1);
  assert.equal(steps[i].board[0].hp, 0);
});

test("FastSim discards Charizard ex's two Fire Energy after a protected hit", () => {
  const mine = deck(["A1-036", "A1-034", "A1-033", "A3-144"], "Fire");
  const weights = policy({0:1,2:4,4:38,6:30,7:36,8:12,9:22,10:24,13:40,14:45,17:-30,19:22,20:20,21:20});
  const steps = replay(mine, deck(["A2-042"], "Water"), weights, Object.assign([...weights], {2:18,6:10}), 3, 1);
  const i = steps.findIndex(s => s.turn === 8 && s.kind === 10 && s.actor === 0);
  assert.ok(i > 0);
  assert.equal(mine.slots[steps[i].cardIdx], "A1-036");
  assert.equal(steps[i].board[1].hp, steps[i-1].board[1].hp);
  assert.equal(steps[i].board[0].energy, steps[i-1].board[0].energy - 2);
});

test("FastSim rounds the remaining HP down for Super Fang", () => {
  for (const id of ["A2-135", "A2-177", "B1-316"]) {
    const steps = replay(deck([id]), deck(["B2-109"]), policy({0:1,9:20,10:20,13:40,14:45}), policy({0:8}), 1, 1);
    const i = steps.findIndex(s => !s.actor && s.kind === 10);
    assert.ok(i > 0);
    assert.equal(steps[i-1].board[1].hp, 150);
    assert.equal(steps[i].board[1].hp, 70);
  }
});

test("FastSim can evolve Jangmo-o through both stages, with no unrelated parent", () => {
  const mine = deck(["A3-127", "A3-126", "A3-125"], "Metal");
  assert.equal(mine.packed[0].evoGroup, mine.packed[2].evoGroup);
  assert.equal(mine.packed[0].evoGroup, mine.packed[4].evoGroup);
  const weights = policy({0:1,2:10,3:5,4:30,6:2,7:10,13:20,14:20});
  for (const parent of ["A3-125", "A1-001"]) {
    const list = deck(["A3-127", "A3-126", parent], "Metal");
    let complete = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const steps = replay(list, deck(["P-B-024"]), weights, policy({0:8}), seed, seed & 1);
      const evolved = steps.filter(s => !s.actor && s.kind === 5).map(s => list.slots[s.cardIdx]);
      if (parent === "A1-001") assert.equal(evolved.length, 0);
      if (evolved.includes("A3-127")) {
        assert.ok(evolved.indexOf("A3-126") >= 0 && evolved.indexOf("A3-126") < evolved.indexOf("A3-127"));
        complete++;
      }
    }
    if (parent === "A3-125") assert.ok(complete > 0);
  }
});

test("FastSim reduces Blizzard damage on the Bench before promoting the new Active", () => {
  const mine = deck(["C1-035", "C1-034"], "Water");
  const weights = [1,0,4,0,38,0,30,36,12,22,24,0,0,40,45,0,0,-30,0,22,20,20];
  const defense = [6,0,38,0,75,0,30,60,12,-80,24,0,0,22,1,4,0,-90,0,22,20,20];
  for (const armored of [false, true]) {
    const line = armored ? ["A1-166", "A1-067", "A1-067", "A1-066"] : ["A1-166", "P-B-024"];
    const fillers = ["A1-003", "A1-004", "A1-010", "A1-013", "A1-035", "A1-036", "A1-055", "A1-056"];
    const slots = [...line, ...fillers.slice(0, armored ? 7 : 8).flatMap(id => [id, id]), "A3a-056", "A3a-056"];
    const compact = slots.map(id => encodeCardForFastSim(byId.get(id), 0, byId));
    const deckEnergyMask = encodeDeckEnergyMask(["Fire"], compact);
    const enemy = { packed: compact.map(c => ({ ...c, deckEnergyMask })) };
    const steps = replay(mine, enemy, weights, defense, armored ? 1 : 4, armored ? 1 : 0);
    const hit = steps.find(s => s.kind === 10 && !s.actor && s.points[0] === 1);
    assert.ok(hit);
    assert.equal(slots[hit.board[1].cardIdx], armored ? "A1-067" : "P-B-024");
    assert.equal(hit.board[1].hp, armored ? 110 : 160);
  }
});

test("FastSim uses Giratina's effective retreat cost for Grass Knot", () => {
  const mine = deck(["A4-005", "A4-004"]);
  const enemy = deck(["A2-078"]);
  const weights = policy({0:1, 2:3, 4:35, 7:40, 9:6, 13:40, 14:20, 17:-20, 20:30});
  const charge = policy({0:1, 2:1, 4:35, 7:40, 13:40, 14:20, 17:-30, 20:30});
  for (const powered of [false, true]) {
    const steps = replay(mine, enemy, weights, powered ? charge : policy({0:8}), 1, 1);
    const i = steps.findIndex(s => s.kind === 10 && !s.actor && mine.slots[s.cardIdx] === "A4-005");
    assert.ok(i > 0);
    assert.equal(steps[i - 1].board[1].energy > 0, powered);
    assert.equal(steps[i].aux1, powered ? 10 : 130);
  }
});

test("FastSim excludes hand fossils and the offered Pokémon from exchanges", () => {
  const weights = policy({0:1, 2:1, 4:40, 7:40, 8:10, 13:1, 19:8, 21:8});
  for (const [offer, trainer, seed] of [
    ["A1-216", "A2-146", 65], ["A1-216", "B1-223", 147], ["B3b-002", "A2-146", 401]
  ]) {
    const fillers = ["P-A-001", "A3-142", "A3-143", "B1-217", "A3a-064", "A3b-066", "A1a-064", "A4-151"];
    const slots = ["A1-001", "A1-002", offer, trainer, ...fillers.flatMap(id => [id, id])];
    const compact = slots.map(id => encodeCardForFastSim(byId.get(id), 0, byId));
    const deckEnergyMask = encodeDeckEnergyMask(["Metal"], compact);
    const mine = { packed: compact.map(c => ({ ...c, deckEnergyMask })) };
    const early = replay(mine, deck(["P-B-024"]), weights, policy({0:8}), seed)
      .filter(s => !s.actor && s.turn <= 3);
    const exchange = early.find(s => s.kind === 6 && s.cardIdx === 3);
    if (offer === "A1-216") {
      assert.equal(Boolean(exchange), trainer === "B1-223");
      assert.equal(early.some(s => s.kind === 5), false);
    } else {
      assert.equal(exchange.turn, 1);
      const draws = early.filter(s => s.kind === 3);
      assert.equal(draws[0].cardIdx, 1);
      assert.equal(early.some(s => s.kind === 5), draws[1].cardIdx === 1);
    }
  }
});

test("FastSim confusion checks cannot spend Will's guaranteed attack flip", () => {
  const mine = deck(["B2-063"], "Psychic");
  const enemy = deck(["A3a-060", "A4-156"]);
  const weights = policy({0:1, 2:3, 4:35, 7:40, 9:6, 13:40, 14:20, 17:-20, 20:30});
  const enemyWeights = policy({0:1, 2:1, 4:35, 7:30, 9:20, 13:40, 14:20, 17:-30, 20:30});
  const damage = new Set();
  for (let seed = 1; seed <= 128; seed += 2) {
    const steps = replay(mine, enemy, weights, enemyWeights, seed, 1);
    if (!steps.some(s => s.turn === 2 && !s.actor && s.kind === 10)) continue;
    const used = steps.findIndex(s => s.turn === 3 && s.actor && s.kind === 6 && enemy.slots[s.cardIdx] === "A4-156");
    const i = steps.findIndex(s => s.turn === 3 && s.actor && s.kind === 10);
    if (used >= 0 && i > used) damage.add(steps[i - 1].board[0].hp - steps[i].board[0].hp);
  }
  assert.deepEqual(damage, new Set([0, 40]));
});
