import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../public/assets/three-0.170.0/three.module.min.js';
import { ARENA_3D_THEMES, STADIUM_VENUES, paintVenue, resolveVenue, venueMark, venueAir } from '../public/app/venues.mjs';
import { setCardMechanicsDb } from '../public/app/core.mjs';
import { applyPlayAction, createPlaySession, getLegalActions } from '../public/app/play-engine.mjs';
import { createArenaStage } from '../public/app/swiss-stadium.mjs';

const read = path => readFileSync(new URL('../public/' + path, import.meta.url));
test('Every stadium printing selects its own venue until replaced or removed', () => {
  const db = JSON.parse(read('data/card-mechanics.json'));
  const codes = new Set();
  for (const card of JSON.parse(read('data/cards.json')).filter(c => c.subtype === 'stadium')) {
    const code = db.templates[db.cards[card.id]][20];
    codes.add(code);
    const venue = resolveVenue(code);
    assert.equal(venue.label, card.name, card.id);
    assert.match(venueMark(venue), /<path d="M/);
  }
  assert.deepEqual(codes, new Set(STADIUM_VENUES.map(v => v.stadium)));
  assert.equal(resolveVenue(15).id, 'temple');
  assert.equal(resolveVenue(0).id, 'swiss');
  assert.equal(resolveVenue(999).id, 'swiss');
  assert.equal(resolveVenue().id, 'swiss');
  assert.equal(venueAir(resolveVenue(0)), '');
  assert.equal(venueMark(resolveVenue(0)), '');
});

test('Playing, replacing and removing stadiums from either side updates the 3D stage', () => {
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
      assert.equal(resolveVenue(s.stadium).label,card.name);
      const nextId = s.stadium === 15 ? 'B2-153' : 'C2-088';
      applyPlayAction(s,s.cur,getLegalActions(s).find(a => a.kind === 'end_turn'));
      play(s,nextId);
      assert.equal(s.stadiumOwner,1-firstPlayer);
      assert.equal(resolveVenue(s.stadium).label,cardById.get(nextId).name);
      play(s,'B3-147');
      assert.equal(s.stadium,0);
      assert.equal(resolveVenue(s.stadium).id,'swiss');
    }
  }
});

test('Only the red and white arena and the stadium cards have a local 3D backdrop', () => {
  assert.equal(new Set(ARENA_3D_THEMES.map(t => t.id)).size, 16);
  assert.deepEqual(ARENA_3D_THEMES.map(t => t.scene), [0, ...STADIUM_VENUES.map(t => t.stadium)]);
  for (const file of ['views', 'main']) {
    assert.doesNotMatch(read('app/' + file + '.mjs').toString(), /play-set-3d-theme|play-choose-venue|pocketlab\.play3d\.theme/);
  }
  for (const {id} of ARENA_3D_THEMES) {
    assert.equal(read(`assets/venues/${id}.webp`).toString('ascii', 8, 12), 'WEBP');
  }
});

test('Phone backdrops preserve the live camera crop and fit the skyline above the table', () => {
  const calls = [];
  const ctx = {canvas:{width:780,height:1688}, setTransform(){}, drawImage(_, ...rect){calls.push(rect);}};
  const still = {width:1440,height:900};
  assert.equal(paintVenue(ctx,still,390,844,75,9,true),150);
  assert.deepEqual(calls.splice(0),[
    [150,0,1140,180,0,0,780,150],
    [150,180,1140,720,0,150,780,1538]
  ]);
  assert.equal(paintVenue(ctx,ctx.canvas,390,844,75,9),150);
  assert.deepEqual(calls.map(r=>r.slice(4)), [[0,0,780,150],[0,150,780,1538]]);
  assert.equal(calls[0][2],780);
  assert.equal(calls[0][3]+calls[1][3],1688);
  assert.equal(createArenaStage(THREE, {getContext:()=>null}),null);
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
