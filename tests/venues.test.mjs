import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../public/assets/three-0.170.0/three.module.min.js';
import { ARENA_3D_THEMES, STADIUM_VENUES, isVenuePreference, renderVenuePicker, resolveVenue, venueMark } from '../public/app/venues.mjs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import { applyPlayAction, createPlaySession, getLegalActions } from '../public/app/play-engine.mjs';
import { createArenaStage } from '../public/app/swiss-stadium.mjs';

const read = path => readFileSync(new URL('../public/' + path, import.meta.url));
test('Every stadium printing selects its own venue until replaced, removed or overridden', () => {
  const db = JSON.parse(read('data/card-mechanics.json'));
  const codes = new Set();
  for (const card of JSON.parse(read('data/cards.json')).filter(c => c.subtype === 'stadium')) {
    const code = db.templates[db.cards[card.id]][20];
    codes.add(code);
    const venue = resolveVenue('auto', code);
    assert.equal(venue.label, card.name, card.id);
    assert.match(venueMark(venue), /<path d="M/);
    assert.equal(resolveVenue('park', code).id, 'park');
  }
  assert.deepEqual(codes, new Set(STADIUM_VENUES.map(v => v.stadium)));
  assert.equal(resolveVenue('auto', 15).id, 'temple');
  assert.equal(resolveVenue('auto', 0).id, 'swiss');
  assert.equal(resolveVenue('auto', 999).id, 'swiss');
  assert.equal(resolveVenue('stale', 15).id, 'swiss');
});

test('Playing, replacing and removing stadiums from either side updates only the automatic selection', () => {
  const cards = JSON.parse(read('data/cards.json'));
  const cardById = new Map(cards.map(c => [c.id,c]));
  setCardMechanicsDb(JSON.parse(read('data/card-mechanics.json')));
  const deck = {cards: ['A1-001','A1-033','A1-053','A1-094','A1-129','A1-183','P-A-001','P-A-002','P-A-005','P-A-007']
    .map(id => ({id,count:2})), energy: ['grass']};
  const play = (s,id) => {
    const playerDeck = {cards:[{id,count:1}],energy:['grass']};
    const [card] = createPlaySession({playerDeck,cardById}).originDecks[0];
    s.hands[s.cur] = [{...card,uid:100+s.turn}];
    const action = getLegalActions(s).find(a => a.kind === 'trainer' && a.card.cardId === id);
    assert.ok(action,id);
    applyPlayAction(s,s.cur,action);
  };
  for (const card of cards.filter(c => c.subtype === 'stadium')) {
    for (const firstPlayer of [0,1]) {
      const s = createPlaySession({playerDeck:deck, aiDeck:deck, cardById, seed:156, firstPlayer, autoSetup:true});
      play(s,card.id);
      assert.equal(s.stadiumOwner,firstPlayer);
      assert.equal(resolveVenue('auto',s.stadium).label,card.name);
      assert.equal(resolveVenue('fjord',s.stadium).id,'fjord');
      const nextId = s.stadium === 15 ? 'B2-153' : 'C2-088';
      applyPlayAction(s,s.cur,getLegalActions(s).find(a => a.kind === 'end_turn'));
      play(s,nextId);
      assert.equal(s.stadiumOwner,1-firstPlayer);
      assert.equal(resolveVenue('auto',s.stadium).label,cardById.get(nextId).name);
      play(s,'B3-147');
      assert.equal(s.stadium,0);
      assert.equal(resolveVenue('auto',s.stadium).id,'swiss');
    }
  }
});

test('The picker exposes each local venue preview and one active preference', () => {
  assert.equal(isVenuePreference('auto'), true);
  assert.equal(isVenuePreference('__proto__'), false);
  assert.equal(new Set(ARENA_3D_THEMES.map(t => t.id)).size, 23);
  for (const {id} of ARENA_3D_THEMES) {
    const html = renderVenuePicker(id);
    assert.ok(isVenuePreference(id));
    assert.equal(html.match(/aria-pressed="true"/g).length, 1);
    assert.ok(html.includes(`data-theme="${id}" aria-pressed="true"`));
    assert.equal(read(`assets/venues/${id}.webp`).toString('ascii', 8, 12), 'WEBP');
  }
});

test('Venue geometry is finite and cached between moves, while camera and venue changes repaint', () => {
  let renders = 0;
  let releases = 0;
  const canvas = new EventTarget();
  class Renderer {
    shadowMap = {};
    getContext() { return { isContextLost: () => false }; }
    setSize(w, h) { canvas.width = w; canvas.height = h; }
    render(scene, camera) {
      ++renders;
      assert.ok(camera.isOrthographicCamera);
      const mesh = scene.children.find(c => c.isMesh);
      assert.ok(mesh.geometry.attributes.position.count > 0);
      for (const attr of Object.values(mesh.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
      mesh.geometry.addEventListener('dispose', () => ++releases);
    }
    dispose() {}
    forceContextLoss() {}
  }
  const stage = createArenaStage({ ...THREE, WebGLRenderer: Renderer }, canvas);
  const mat = {width:840, top:135};
  const ctx = {canvas:{width:1440, height:900},setTransform(){},drawImage(){}};
  for (const code of [0, ...ARENA_3D_THEMES.map(v => v.scene).filter(Boolean)]) {
    const before = renders;
    for (let i = 0; i < 2; ++i) {
      assert.equal(stage.draw(ctx,1440,900,mat,code),true);
    }
    assert.equal(renders,before + 1);
    assert.equal(releases,renders);
  }
  const before = renders;
  ctx.canvas = {width:780, height:1688};
  stage.draw(ctx,390,844,{width:360,top:60},15);
  assert.equal(renders,before + 1);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  stage.draw(ctx,390,844,{width:360,top:60},15);
  assert.equal(renders,before + 2);
  stage.dispose();
});
