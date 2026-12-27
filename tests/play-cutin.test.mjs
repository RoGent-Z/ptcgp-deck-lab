import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  ABILITY_CUTIN_MS,
  ENERGY_SPEED_FACTOR,
  getAbilityDurationMs,
  getActionPace,
  getCoinBannerDurationMs,
  getEntryDurationMs,
  getMoveDurationMs,
  MOVE_SPEED_FACTOR,
  normalizePlayAnimMode,
  pickFeaturedEvent,
  PLAY_ANIM_SCALE,
  SUPPORTER_CUTIN_MS
} from '../public/app/play-cutin.mjs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import {
  applyPlayAction,
  createPlaySession,
  getLegalActions
} from '../public/app/play-engine.mjs';

const readPub = (p) => readFileSync(new URL('../public/' + p, import.meta.url));

test('play animation mode pacing extends supporters and scales attacks by damage', () => {
  assert.equal(normalizePlayAnimMode('fast'), 'fast');
  assert.equal(normalizePlayAnimMode('anim'), 'anim');
  assert.equal(normalizePlayAnimMode('invalid'), 'anim');

  const supEv = [{ kind: 'supporter', side: 1, name: '竹蘭' }];
  const lightAtk = [{ kind: 'attack', attackerSide: 1, damage: 20, moveName: '撞擊' }];
  const heavyAtk = [{ kind: 'attack', attackerSide: 1, damage: 150, moveName: '破壞光線' }];
  const koAtk = [{ kind: 'attack', attackerSide: 1, damage: 150, isKo: true, moveName: '破壞光線' }];
  const stadEv = [{ kind: 'trainer', subType: 'stadium', side: 1, name: '甜薰森林' }];
  const itemEv = [{ kind: 'trainer', subType: 'item', side: 1, name: '精靈球' }];
  const engEv = [{ kind: 'energy', side: 1, slot: 0 }];

  assert.deepEqual(getActionPace(supEv, { actorSide: 1, animMode: 'fast' }), { aiLead: 380, aiStep: 420, handoff: 0, kind: 'none', visualMs: 0 });
  assert.deepEqual(getActionPace(supEv, { actorSide: 0, animMode: 'anim', reducedMotion: true }), { aiLead: 380, aiStep: 420, handoff: 0, kind: 'none', visualMs: 0 });

  assert.equal(getMoveDurationMs(60, false, { animMode: 'fast' }), 0);
  assert.equal(getEntryDurationMs(false, { animMode: 'fast' }), 0);
  assert.ok(Math.abs(PLAY_ANIM_SCALE - 5 / 3) < 1e-6);
  assert.equal(MOVE_SPEED_FACTOR, 1.2);
  assert.equal(ENERGY_SPEED_FACTOR, 1.2);
  const d0 = getMoveDurationMs(0, false);
  const d30 = getMoveDurationMs(30, false);
  const d120 = getMoveDurationMs(120, false);
  const d120Ko = getMoveDurationMs(120, true);
  assert.ok(d0 >= 1450 && d0 <= 1550 && d30 > d0 && d120 > d30 && d120Ko > d120);
  assert.ok(getMoveDurationMs(999, true) <= 4050);

  const eBasic = getEntryDurationMs(false);
  const eEvo = getEntryDurationMs(true);
  assert.ok(eBasic >= 1100 && eBasic <= 1250 && eEvo > eBasic && eEvo <= 1450);

  const pSup = getActionPace(supEv, { actorSide: 1, animMode: 'anim' });
  const pLight = getActionPace(lightAtk, { actorSide: 1, animMode: 'anim' });
  const pHeavy = getActionPace(heavyAtk, { actorSide: 1, animMode: 'anim' });
  const pKo = getActionPace(koAtk, { actorSide: 1, animMode: 'anim' });
  const pEntry = getActionPace([{ kind: 'play_basic', side: 1, name: '小火龍' }], { actorSide: 1, animMode: 'anim' });
  const pStad = getActionPace(stadEv, { actorSide: 1, animMode: 'anim' });
  const pItem = getActionPace(itemEv, { actorSide: 1, animMode: 'anim' });
  const pEng = getActionPace(engEv, { actorSide: 1, animMode: 'anim' });

  assert.ok(SUPPORTER_CUTIN_MS >= 2800 && pSup.aiStep > SUPPORTER_CUTIN_MS);
  assert.ok(pHeavy.aiStep > pLight.aiStep);
  assert.ok(pKo.aiStep > pHeavy.aiStep);
  assert.ok(pLight.aiStep > pStad.aiStep);
  assert.ok(pLight.aiStep > pEntry.aiStep);
  assert.ok(pEntry.aiStep > pEng.aiStep);
  assert.ok(pStad.aiStep > pItem.aiStep);
  assert.ok(pItem.aiStep > pEng.aiStep);

  const hSup = getActionPace(supEv, { actorSide: 0, animMode: 'anim' });
  const hHeavy = getActionPace(heavyAtk, { actorSide: 0, animMode: 'anim' });
  assert.ok(hSup.handoff >= 2500 && hHeavy.handoff >= 2800);

  const coin1 = getCoinBannerDurationMs({ flips: [true] }, { animMode: 'anim' });
  const coin6 = getCoinBannerDurationMs({ flips: [true, false, true, true, false, true] }, { animMode: 'anim' });
  const coinFast = getCoinBannerDurationMs({ flips: [true, true] }, { animMode: 'fast' });
  assert.ok(coin1 >= 2300 && coin6 > coin1 && coin6 <= 4400 && coinFast <= 900);
});

test('pickFeaturedEvent prioritizes supporter > attack > secondary actions and aggregates multi-hit attacks', () => {
  const chosen = pickFeaturedEvent([
    { kind: 'energy', side: 1 },
    { kind: 'trainer', subType: 'item', side: 1, name: '傷藥' },
    { kind: 'attack', attackerSide: 1, damage: 40, moveName: '火花' },
    { kind: 'supporter', side: 1, name: '小霞' }
  ]);
  assert.equal(chosen?.kind, 'supporter');
  assert.equal(chosen?.name, '小霞');

  const multiAtk = pickFeaturedEvent([
    { kind: 'energy', side: 1 },
    { kind: 'attack', attackerSide: 1, attackerCardId: 'A1-035', attackerName: '噴火龍', damage: 30, isKo: false, moveName: '暴風' },
    { kind: 'attack', attackerSide: 1, attackerCardId: 'A1-035', attackerName: '噴火龍', damage: 60, isKo: true, moveName: '暴風' }
  ]);
  assert.equal(multiAtk?.kind, 'attack');
  assert.equal(multiAtk?.damage, 60);
  assert.equal(multiAtk?.totalDamage, 90);
  assert.equal(multiAtk?.isKo, true);
});

test('every unique supporter card in cards.json maps to a local silhouette PNG', () => {
  const cards = JSON.parse(readPub('data/cards.json'));
  const manifest = JSON.parse(readPub('data/supporter-silhouettes.json'));
  const names = new Set(cards.filter((c) => c.subtype === 'supporter').map((c) => c.name));
  assert.ok(names.size >= 90);
  for (const name of names) {
    const fn = manifest[name];
    assert.ok(fn, `Missing silhouette mapping for supporter: ${name}`);
    const rel = `../public/assets/supporters/${fn}`;
    assert.ok(existsSync(new URL(rel, import.meta.url)), `Missing PNG file: ${rel}`);
    const buf = readPub(`assets/supporters/${fn}`);
    assert.equal(buf.subarray(1, 4).toString('ascii'), 'PNG', `${fn} must be a valid PNG`);
  }
});

test('play-engine emits supporter, trainer, play_basic, and enriched attack FX events', () => {
  const cards = JSON.parse(readPub('data/cards.json'));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  setCardMechanicsDb(JSON.parse(readPub('data/card-mechanics.json')));
  const deck = {
    cards: ['A1-001', 'A1-033', 'A1-053', 'A1-094', 'A1-129', 'A1-183', 'P-A-001', 'P-A-002', 'P-A-005', 'P-A-007']
      .map((id) => ({ id, count: 2 })),
    energy: ['grass']
  };
  const s = createPlaySession({ playerDeck: deck, aiDeck: deck, cardById, seed: 42, firstPlayer: 1, autoSetup: true });
  const supCard = createPlaySession({ playerDeck: { cards: [{ id: 'P-A-007', count: 1 }], energy: ['grass'] }, cardById }).originDecks[0][0];
  s.hands[s.cur] = [{ ...supCard, uid: 901 }];
  const act = getLegalActions(s).find((a) => a.kind === 'trainer' && a.card.cardId === 'P-A-007');
  assert.ok(act);
  applyPlayAction(s, s.cur, act);
  const supEv = s.fxQueue.find((e) => e.kind === 'supporter');
  assert.ok(supEv);
  assert.equal(supEv.cardId, 'P-A-007');
  assert.equal(supEv.side, s.cur);
  assert.equal(supEv.copied, false);

  const itemCard = createPlaySession({ playerDeck: { cards: [{ id: 'P-A-005', count: 1 }], energy: ['grass'] }, cardById }).originDecks[0][0];
  s.hands[s.cur].push({ ...itemCard, uid: 902 });
  const itemAct = getLegalActions(s).find((a) => a.kind === 'trainer' && a.card.cardId === 'P-A-005');
  assert.ok(itemAct);
  applyPlayAction(s, s.cur, itemAct);
  const itemEv = s.fxQueue.find((e) => e.kind === 'trainer' && e.cardId === 'P-A-005');
  assert.ok(itemEv);
  assert.equal(itemEv.subType, 'item');

  const basicCard = createPlaySession({ playerDeck: { cards: [{ id: 'A1-001', count: 1 }], energy: ['grass'] }, cardById }).originDecks[0][0];
  s.hands[s.cur].push({ ...basicCard, uid: 903 });
  const basicAct = getLegalActions(s).find((a) => a.kind === 'place_basic' && a.uid === 903);
  if (basicAct) {
    applyPlayAction(s, s.cur, basicAct);
    assert.ok(s.fxQueue.some((e) => e.kind === 'play_basic' && e.cardId === 'A1-001'));
  }

  // Verify attack event emits attackerCardId, attackerName, moveName, and isKo
  const pCard = createPlaySession({ playerDeck: { cards: [{ id: 'A1-001', count: 1 }], energy: ['grass'] }, cardById }).originDecks[0][0];
  s.board[s.cur][0].card = { ...pCard, uid: 950 };
  s.board[s.cur][0].hp = 70;
  s.board[s.cur][0].maxHp = 70;
  s.board[s.cur][0].energy = 2;
  s.board[s.cur][0].ePack = 2;
  s.board[s.cur][0].status = 0;
  s.board[1 - s.cur][0].hp = 30;
  const atkAct = getLegalActions(s).find((a) => a.kind === 'attack');
  assert.ok(atkAct);
  applyPlayAction(s, s.cur, atkAct);
  const atkEv = s.fxQueue.find((e) => e.kind === 'attack');
  assert.ok(atkEv);
  assert.equal(atkEv.attackerCardId, 'A1-001');
  assert.ok(atkEv.attackerName);
  assert.ok(atkEv.moveName);
  assert.equal(atkEv.isKo, true);
});

test('A4a-068 Memory Light exposes pre-evolution attacks in play-engine and views.mjs without overwriting active moves', () => {
  const cards = JSON.parse(readPub('data/cards.json'));
  const cardById = new Map(cards.map((c) => [c.id, c]));
  setCardMechanicsDb(JSON.parse(readPub('data/card-mechanics.json')));

  const makeCard = (cid) => ({ ...createPlaySession({ playerDeck: { cards: [{ id: cid, count: 1 }], energy: ['grass'] }, cardById }).originDecks[0][0] });
  const bulb = makeCard('A1-001');
  const ivy = makeCard('A1-002');
  const memLight = makeCard('A4a-068');
  const foeCard = makeCard('A1-001');

  const deck = {
    cards: ['A1-001', 'A1-002', 'A4a-068', 'P-A-005', 'P-A-007', 'A1-033', 'A1-053', 'A1-094', 'A1-129', 'A1-183']
      .map((id) => ({ id, count: 2 })),
    energy: ['grass']
  };
  const s = createPlaySession({ playerDeck: deck, aiDeck: deck, cardById, seed: 7, firstPlayer: 0, autoSetup: true });
  s.turn = 3;
  s.sideTurns[0] = 2;
  s.board[0][0].card = { ...ivy, uid: 1101 };
  s.board[0][0].prevCards = [{ ...bulb, uid: 1100 }];
  s.board[0][0].hp = ivy.hp;
  s.board[0][0].maxHp = ivy.hp;
  s.board[0][0].energy = 3;
  s.board[0][0].ePack = 3;
  s.board[0][0].tool = 0;
  s.board[0][0].status = 0;
  s.board[1][0].card = { ...foeCard, uid: 1200 };
  s.board[1][0].hp = 100;
  s.board[1][0].maxHp = 100;

  // Before attaching Memory Light, only Ivysaur's own attack is available
  const beforeAtks = getLegalActions(s, 0).filter((a) => a.kind === 'attack');
  assert.equal(beforeAtks.every((a) => !a.atkCard), true);

  // Attach Memory Light (A4a-068)
  s.hands[0] = [{ ...memLight, uid: 1300 }];
  const attachAct = getLegalActions(s, 0).find((a) => a.kind === 'trainer' && a.card.cardId === 'A4a-068');
  assert.ok(attachAct, 'Memory Light must be playable');
  applyPlayAction(s, 0, { ...attachAct, targetSlot: 0 });
  assert.equal(s.board[0][0].tool, 28, 'Memory Light must register tool id 28');

  // After attaching Memory Light, BOTH Ivysaur's attack AND Bulbasaur's pre-evo attack must exist
  const afterAtks = getLegalActions(s, 0).filter((a) => a.kind === 'attack');
  const ownAtk = afterAtks.find((a) => !a.atkCard);
  const prevAtk = afterAtks.find((a) => a.atkCard?.cardId === 'A1-001');
  assert.ok(ownAtk, 'Own attack must remain available');
  assert.ok(prevAtk, 'Pre-evolution attack must be unlocked by Memory Light');
  assert.match(prevAtk.key, /^atk:prev:0:\d+$/);

  // Executing the pre-evolution attack deals Bulbasaur's damage (40), NOT Ivysaur's (60)
  const foeBefore = s.board[1][0].hp;
  applyPlayAction(s, 0, prevAtk);
  assert.equal(foeBefore - s.board[1][0].hp, bulb.a1Dmg);

  // views.mjs must separate own attacks and pre-evolution attacks instead of overwriting Map by atkIdx
  const viewsSrc = readPub('app/views.mjs').toString();
  assert.match(viewsSrc, /legalOwnAttacks/);
  assert.match(viewsSrc, /legalPrevAttacks/);
  assert.match(viewsSrc, /is-memory-move/);
});

test('speed mode toggles, VFX layer order, and off-center non-blocking overlays stay clean', () => {
  const views = readPub('app/views.mjs').toString();
  const css = readPub('app/site.css').toString();
  assert.match(views, /data-action="play-set-anim"/);
  assert.match(views, /data-action="play-toggle-anim"/);
  assert.match(views, /ptcgp-coin-timer-bar/);
  assert.match(views, /動畫模式/);
  assert.match(views, /快速模式/);
  const cutinCss = css.slice(css.indexOf('.ptcgp-cutin-layer'));
  assert.doesNotMatch(cutinCss, /backdrop-filter/i);
  assert.match(css, /\.cutin-entry\b/);
  assert.match(css, /\.cutin-move\b/);
  assert.match(css, /\.play-notice-slot\b/);
  assert.match(css, /--play-anim-scale:\s*1\.667/);
  assert.match(views, /id="play-notice-slot"/);
  // VFX canvas must stay BELOW overlay layer (z-index 28)
  const vfxZ = Number(css.match(/\.ptcgp-3d-vfx-canvas\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
  const overlayZ = Number(css.match(/\.ptcgp-3d-overlay-layer\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
  assert.ok(vfxZ > 14 && vfxZ < overlayZ, `VFX z-index (${vfxZ}) must sit above HUD (14) and below overlays (${overlayZ})`);

  // v0.3.a.19: 4th distinct Ability cut-in + >=75% full-color Pokemon pixel reveals
  assert.match(css, /\.cutin-ability\b/);
  assert.ok(ABILITY_CUTIN_MS > 0 && ABILITY_CUTIN_MS < SUPPORTER_CUTIN_MS);
  assert.equal(getAbilityDurationMs('passive'), 0);
  assert.ok(getAbilityDurationMs('damage') >= getAbilityDurationMs('active'));

  const checkReveal = (name, maxFlashPct, maxFullColorPct) => {
    const m = css.match(new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
    assert.ok(m, `Missing @keyframes ${name}`);
    const body = m[1];
    const flashM = body.match(/0%\s*\{[^}]*filter:\s*brightness\(0\)\s*invert\(1\)/);
    const fullM = body.match(/(\d+(?:\.\d+)?)%,\s*100%\s*\{[^}]*filter:\s*none/);
    assert.ok(flashM, `${name} must start with crisp pure-white flash stop (v0.3.a.23)`);
    assert.ok(fullM, `${name} must settle to filter: none full-color sprite`);
    assert.ok(Number(fullM[1]) <= maxFlashPct && Number(fullM[1]) <= maxFullColorPct, `${name} full-color stop ${fullM[1]}% must be <= ${Math.min(maxFlashPct, maxFullColorPct)}%`);
    assert.ok(Number(fullM[1]) <= 10, `${name} full-color duration (${100 - Number(fullM[1])}%) must be >= 90%`);
  };
  checkReveal('cutin-entry-sil-reveal', 6, 10);
  checkReveal('cutin-ability-sil-reveal', 6, 10);
  checkReveal('cutin-move-sil-reveal', 6, 10);
  assert.match(css, /\.cutin-sil-flash\b/);
  assert.match(css, /\.cutin-sil-color\b/);
  assert.match(css, /\.cutin-turn-wipe\.is-match-point\b/);
  assert.match(css, /\.play-end-card\.is-peeking\b/);
  assert.match(css, /\.ptcgp-result-card\s*\{[^}]*max-width:\s*min\(540px,\s*100%\)/s);
  assert.match(css, /\.ptcgp-result-card\s+\.actions\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.match(css, /\.ptcgp-energy-medallion\b/);
  assert.match(css, /\.ptcgp-hp-fill\b/);
});
