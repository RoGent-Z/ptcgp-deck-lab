import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import {
  getActionPace,
  normalizePlayAnimMode,
  pickFeaturedEvent
} from '../public/app/play-cutin.mjs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import {
  applyPlayAction,
  createPlaySession,
  getLegalActions
} from '../public/app/play-engine.mjs';

const readPub = (p) => readFileSync(new URL('../public/' + p, import.meta.url));

test('play animation mode pacing keeps fast mode exact and spaces out animated actions', () => {
  assert.equal(normalizePlayAnimMode('fast'), 'fast');
  assert.equal(normalizePlayAnimMode('anim'), 'anim');
  assert.equal(normalizePlayAnimMode('invalid'), 'anim');

  const supEv = [{ kind: 'supporter', side: 1, name: '竹蘭' }];
  const atkEv = [{ kind: 'attack', attackerSide: 1, damage: 60 }];
  const stadEv = [{ kind: 'trainer', subType: 'stadium', side: 1, name: '甜薰森林' }];
  const itemEv = [{ kind: 'trainer', subType: 'item', side: 1, name: '精靈球' }];
  const engEv = [{ kind: 'energy', side: 1, slot: 0 }];

  assert.deepEqual(getActionPace(supEv, { actorSide: 1, animMode: 'fast' }), { aiLead: 380, aiStep: 420, handoff: 0, kind: 'none' });
  assert.deepEqual(getActionPace(supEv, { actorSide: 0, animMode: 'anim', reducedMotion: true }), { aiLead: 380, aiStep: 420, handoff: 0, kind: 'none' });

  const pSup = getActionPace(supEv, { actorSide: 1, animMode: 'anim' });
  const pAtk = getActionPace(atkEv, { actorSide: 1, animMode: 'anim' });
  const pStad = getActionPace(stadEv, { actorSide: 1, animMode: 'anim' });
  const pItem = getActionPace(itemEv, { actorSide: 1, animMode: 'anim' });
  const pEng = getActionPace(engEv, { actorSide: 1, animMode: 'anim' });
  assert.ok(pSup.aiStep > pAtk.aiStep);
  assert.ok(pAtk.aiStep > pStad.aiStep);
  assert.ok(pStad.aiStep > pItem.aiStep);
  assert.ok(pItem.aiStep > pEng.aiStep);
  assert.ok(pSup.aiStep <= 1300, 'supporter pause stays crisp and short');

  const hSup = getActionPace(supEv, { actorSide: 0, animMode: 'anim' });
  const hAtk = getActionPace(atkEv, { actorSide: 0, animMode: 'anim' });
  assert.ok(hSup.handoff >= 700 && hAtk.handoff >= 700);
});

test('pickFeaturedEvent prioritizes supporter silhouette cut-ins over secondary effects', () => {
  const chosen = pickFeaturedEvent([
    { kind: 'energy', side: 1 },
    { kind: 'trainer', subType: 'item', side: 1, name: '傷藥' },
    { kind: 'supporter', side: 1, name: '小霞' }
  ]);
  assert.equal(chosen?.kind, 'supporter');
  assert.equal(chosen?.name, '小霞');
  assert.equal(pickFeaturedEvent([{ kind: 'attack' }, { kind: 'ko' }]), null);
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

test('play-engine emits supporter, trainer, and play_basic FX events', () => {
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
});

test('speed mode toggles stay present with zero glassmorphism', () => {
  const views = readPub('app/views.mjs').toString();
  const css = readPub('app/site.css').toString();
  assert.match(views, /data-action="play-set-anim"/);
  assert.match(views, /data-action="play-toggle-anim"/);
  assert.match(views, /動畫模式/);
  assert.match(views, /快速模式/);
  const cutinCss = css.slice(css.indexOf('.ptcgp-cutin-layer'));
  assert.doesNotMatch(cutinCss, /backdrop-filter/i);
});
