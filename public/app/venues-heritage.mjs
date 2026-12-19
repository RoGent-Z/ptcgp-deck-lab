// Landmarks sit beside the far corners of the mat. Repeat small details on the
// approaches so narrower views still show the material and scale of each place.
const PI = Math.PI;
const TAU = 2 * PI;

function ground(g, color) {
  g.box(720, 450, -12, 1800, 1200, 12, color);
}

function steps(g, x, y, z, width, count, depth, rise, color) {
  for (let i = 0; i < count; i++) {
    g.box(x, y - i * depth, z, width, depth, (i + 1) * rise, color);
  }
}

function roof(g, x, y, z, w, d, h, tile, ridge) {
  const left = x - w / 2;
  const right = x + w / 2;
  const eave = y + d / 2;
  const rear = y - d / 2;
  const a = [left + d / 3, y, z + h], b = [right - d / 3, y, z + h];
  g.face([[left, eave, z], [right, eave, z], b, a], tile);
  g.face([[right, rear, z], [left, rear, z], a, b], tile);
  g.face([[left, rear, z], [left, eave, z], a], tile);
  g.face([[right, eave, z], [right, rear, z], b], tile);
  g.beam(a, b, 2.4, ridge);
  g.box(x, y, z - 3, w, d, 3, ridge);
}

// A round-topped opening on a vertical facade.
function arch(g, x, y, z, w, h, color) {
  const r = w / 2, top = z + h - r;
  const points = [[x + r, y, z], [x - r, y, z]];
  for (let i = 0; i <= 8; i++) {
    const a = PI * i / 8;
    points.push([x - r * Math.cos(a), y, top + r * Math.sin(a)]);
  }
  g.face(points, color);
}

function clock(g, x, y, z, r, dark, dial) {
  g.beam([x, y, z], [x, y + 2, z], r, dark, 16);
  g.beam([x, y + 2, z], [x, y + 3, z], r * 0.85, dial, 16);
  for (const [a, len] of [[-1, 0.47], [0.34, 0.72]]) {
    g.beam([x, y + 4, z], [x + Math.sin(a) * len * r, y + 4, z + Math.cos(a) * len * r], 1.6, dark);
  }
}

// Twilight square. The gilded skyline and festoon lights frame a pair of
// different focal points, a stepped fountain and a clock with a copper spire.
function plaza(g) {
  ground(g, '#464569');
  const gold = '#ffbf66', deep = '#332e59', glow = '#fff3b5';
  for (let j = 0; j < 14; j++) {
    for (let i = 0; i < 20; i++) {
      if (j > 2 && j < 12 && i > 5 && i < 14) continue;
      const x = 36 + i * 72, y = j * 68;
      g.face([[x - 35, y + 33, 1], [x + 35, y + 33, 1], [x + 35, y - 33, 1], [x - 35, y - 33, 1]],
        (i + j) % 2 ? '#67638d' : '#5a587f');
    }
  }
  for (const r of [392, 400, 494]) g.ring(720, 470, 1.4, r, r + 3, gold, 72);
  for (let i = 0; i < 36; i++) {
    const a = i * TAU / 36;
    g.box(720 + 442 * Math.cos(a), 470 + 442 * Math.sin(a), 1.1, 23, 23, 1, '#b8a2c1', a + PI / 4);
  }
  for (let i = 0; i < 15; i++) {
    const x = 48 + i * 96;
    const h = 46 + (i % 3) * 13;
    g.box(x, 29, 1, 94, 72, h, ['#aa637e', '#8f72a5', '#826795'][i % 3]);
    g.box(x, 67, h - 8, 92, 6, 3, gold);
    roof(g, x, 29, h + 1, 98, 80, 36, i % 2 ? '#533f8a' : '#346589', '#282951');
    for (const dx of [-31, 0, 31]) {
      arch(g, x + dx, 66, 5, 20, 30, deep);
      arch(g, x + dx, 67, 8, 14, 24, (i + dx) % 4 ? glow : '#ea9177');
    }
  }
  for (const [x, y, h, r] of [[455, 116, 76, 27], [991, 116, 72, 27],
    [1111, 185, 130, 46]]) {
    g.tower(x, y, 1, r, r * 0.94, h, '#885789', 8, PI / 8);
    g.tower(x, y, h - 10, r + 4, r + 4, 9, gold, 8);
    g.tower(x, y, h, r + 13, r * 0.4, r * 0.7, '#3d96a4', 8);
    g.tower(x, y, h + r * 0.7, r * 0.43, 1, r * 0.86, '#286582', 8);
    g.orb(x, y, h + r * 1.56, 6, 6, 7, gold);
    clock(g, x, y + r, h - 41, r * 0.54, deep, glow);
  }
  const x = 321, y = 152;
  for (const [z, r] of [[1, 73], [40, 43], [77, 24]]) {
    g.tower(x, y, z, r * 0.8, r, 12, '#abaade', 12);
    g.ring(x, y, z + 13, r - 5, r, gold, 12);
    g.tower(x, y, z + 12, r - 5, r - 5, 1, '#55dfec');
    g.tower(x, y, z + 13, r * 0.27, r * 0.12, 27, '#7c81c7', 8);
    for (const side of [-1, 1]) {
      const lip = [x + side * r * 0.79, y, z + 14];
      const tip = [x + side * r * 0.48, y, z + 37];
      g.beam(lip, tip, 2.2, '#b6ffff');
      g.beam(tip, [x, y, z + 30], 2.2, '#78faff');
    }
  }
  g.tower(x, y, 114, 1, 14, 22, gold, 5);
  g.tower(x, y, 136, 14, 1, 22, glow, 5);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const px = 720 + side * (418 + 25 * i), py = 310 + i * 116;
      const fabric = ['#ef567f', '#32c1bf', '#8755cd'][i % 3];
      g.box(px, py, 1, 88, 52, 31, deep);
      g.box(px, py, 30, 94, 56, 4, gold);
      for (const dx of [-39, 39]) g.box(px + dx, py, 31, 4, 5, 39, gold);
      for (let s = -3; s <= 3; s++) {
        const color = s % 2 ? fabric : '#fff1d2';
        const l = px + (s - 0.5) * 14;
        for (const dy of [-37, 37]) {
          g.face([[l, py, 87], [l + 14, py, 87], [l + 14, py + dy, 61], [l, py + dy, 61]], color);
        }
        g.face([[l, py + 37, 52], [l + 14, py + 37, 52], [l + 14, py + 37, 61], [l, py + 37, 61]], color);
      }
      for (let k = 0; k < 4; k++) g.orb(px - 26 + k * 17, py + 20, 38, 7, 6, 6, k % 2 ? '#eda3c9' : gold);
    }
  }
  for (const yLine of [184, 943]) {
    let prev;
    for (let i = 0; i <= 48; i++) {
      const p = [i * 30, yLine, 132 + 22 * Math.cos(i * PI / 5)];
      if (prev) g.beam(prev, p, 1.5, deep, 4);
      g.orb(p[0], yLine, p[2] - 7, 6, 6, 8, i % 3 ? glow : '#ff9080');
      prev = p;
    }
  }
}

// The arch voussoirs follow an elliptical colonnade. Their reveals remain
// visible as the arcade turns the corner onto the two sides of the arena.
function colosseum(g) {
  const stone = '#ebbf80', cream = '#ffdfaa', shade = '#a56047', ochre = '#ca8054';
  ground(g, '#aa5d42');
  g.tower(720, 505, 0, 610, 610, 0.4, '#bd7953', 60);
  g.tower(720, 505, 0, 570, 570, 0.6, '#ab5438', 60);
  // Red plaster and gold-lined cornices behind the open bays.
  for (let i = -12; i < 12; i++) {
    const a = (i + 0.5) * PI / 18;
    const x = 720 + 526 * Math.sin(a), y = 503 - 423 * Math.cos(a);
    g.box(x, y, 0, 96, 14, 77, i % 2 ? '#762f28' : '#87332a', a);
    g.box(x, y, 77, 96, 16, 6, '#f2ac4e', a);
  }
  g.tower(720, 499, 0, 488, 488, 1, '#ffcf88', 72);
  for (const [r, width, color] of [[385, 3, ochre], [397, 21, '#f2b470'], [439, 5, shade]]) {
    g.ring(720, 499, 1.4, r, r + width, color, 72);
  }
  const n = 36;
  const path = (a, r, z) => [720 + (462 + r) * Math.sin(a), 504 - (363 + r) * Math.cos(a), z];
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n, next = (i + 1) * TAU / n;
    const [x, y] = path(a, 0, 0);
    const [nx, ny] = path(next, 0, 0);
    const yaw = Math.atan2(ny - y, nx - x);
    const span = Math.hypot(nx - x, ny - y);
    const high = Math.cos(a) > -0.42;
    const h = high ? 104 : 15;
    for (const [z, r, depth, height, color] of [[1, 0, 65, 9, shade], [10, 0, 61, 7, stone],
      [h, 0, 37, 14, ochre], [h + 14, 0, 43, 6, cream]]) {
      const [cx, cy] = path(a + PI / n, r, 0);
      g.box(cx, cy, z, span + 5, depth, height, color, yaw);
    }
    if (!high) continue;
    g.box(x, y, 16, 23, 32, 56, stone, yaw);
    g.box(x, y, 17, 30, 37, 7, cream, yaw);
    g.box(x, y, 66, 29, 37, 7, cream, yaw);
    const mid = span / 2;
    const pt = (u, v, z) => [x + u * Math.cos(yaw) - v * Math.sin(yaw),
      y + u * Math.sin(yaw) + v * Math.cos(yaw), z];
    // Inner and outer radii of the tapered arch stones.
    const cut = (t, outside, v) => pt(mid - Math.cos(t) * (mid - (outside ? 0 : 12)),
      v, 72 + (outside ? 39 : 26) * Math.sin(t));
    for (let k = 0; k < 9; k++) {
      const left = k * PI / 9, right = (k + 1) * PI / 9;
      const faceColor = k === 4 ? cream : k % 2 ? '#e2a969' : stone;
      const u = k === 4 ? 20 : 16;
      for (const v of [-u, u]) {
        g.face([cut(left, false, v), cut(right, false, v), cut(right, true, v), cut(left, true, v)], faceColor);
      }
      g.face([cut(left, false, -u), cut(left, false, u), cut(right, false, u), cut(right, false, -u)], shade);
      g.face([cut(left, true, -u), cut(left, true, u), cut(right, true, u), cut(right, true, -u)], stone);
    }
    if (i % 3 === 0) {
      const [bx, by] = path(a, -24, 0);
      g.box(bx, by, 47, 29, 3, 68, '#b6232d', a);
      g.box(bx, by, 50, 31, 5, 5, '#ffb63b', a);
      g.tower(x, y, 124, 13, 19, 11, '#7d543f', 8);
      g.orb(x, y, 147, 13, 11, 22, '#f46a23');
      g.tower(x - 2, y + 5, 141, 10, 0.5, 38, '#ffe474', 6);
    }
  }
  // Stepped approach and the twin triumphal standards.
  for (const x of [319, 1121]) {
    steps(g, x, 346, 1, 113, 4, 12, 5, stone);
    g.box(x, 279, 1, 114, 52, 20, cream);
    for (const dx of [-33, 33]) {
      g.box(x + dx, 275, 21, 30, 34, 14, ochre);
      g.tower(x + dx, 275, 35, 14, 11, 117, cream, 10);
      g.box(x + dx, 275, 152, 31, 34, 12, ochre);
    }
    g.box(x, 275, 164, 109, 38, 20, stone);
    g.box(x, 275, 184, 116, 45, 7, cream);
    g.box(x, 277, 89, 41, 5, 75, '#aa2330');
    g.box(x, 281, 98, 43, 3, 4, '#f6a43e');
    g.beam([x, 280, 135], [x, 287, 135], 14, '#ffc242', 8);
    g.beam([x, 287, 135], [x, 288, 135], 8, '#b94729', 8);
  }
}

function academy(g) {
  const ivory = '#fff0cc', amber = '#efab4c', blue = '#20678b', terra = '#e17142';
  ground(g, '#e8c59b');
  for (let j = 0; j < 13; j++) {
    for (let i = 0; i < 20; i++) {
      if (j > 2 && j < 11 && i > 5 && i < 14) continue;
      const x = 36 + i * 72, y = j * 72;
      g.face([[x - 35, y + 35, 1], [x + 35, y + 35, 1], [x + 35, y - 35, 1], [x - 35, y - 35, 1]], ivory);
      g.box(x + 36, y + 36, 1.1, 14, 14, 1, '#388fa8', PI / 4);
    }
  }
  // Cobalt and yellow mosaic border along the grand stairs.
  for (const x of [282, 1158]) {
    g.box(x, 450, 1.1, 52, 1000, 1, blue);
    for (let j = 0; j < 19; j++) {
      g.box(x, 28 + j * 50, 2.2, 28, 28, 1, ivory, PI / 4);
      g.box(x, 28 + j * 50, 3.2, 17, 17, 1, amber, PI / 4);
    }
  }
  steps(g, 720, 157, 1, 646, 7, 10, 5, '#eed8b7');
  for (let i = 0; i < 11; i++) {
    const x = 70 + i * 130, h = i === 5 ? 123 : 65 + (i % 2) * 10;
    g.box(x, 38, 1, 128, 100, h, i % 2 ? amber : '#fff2d8');
    g.box(x, 88, 24, 130, 6, 10, '#fffaf1');
    roof(g, x, 38, h + 1, 132, 107, 32, i % 2 ? '#ca5635' : terra, '#fa9a60');
    for (let j = -1; j <= 1; j++) {
      arch(g, x + j * 37, 89, 35, 28, 28, ivory);
      arch(g, x + j * 37, 90, 35, 18, 22, blue);
    }
  }

  // Ribbed glazed cupolas with open belfries.
  for (const x of [322, 1118]) {
    const y = 174;
    g.box(x, y, 1, 117, 79, 92, amber);
    g.box(x, y, 2, 130, 85, 13, '#ae7146');
    g.box(x, y, 91, 130, 88, 9, ivory);
    for (const dx of [-42, 42]) {
      g.box(x + dx, y + 40, 8, 11, 8, 82, ivory);
      for (const dy of [-28, 28]) g.tower(x + dx, y + dy, 100, 7, 6, 36, ivory, 8);
    }
    arch(g, x, y + 40, 12, 58, 69, ivory);
    arch(g, x, y + 41, 12, 44, 60, '#1e4160');
    g.box(x, y + 43, 14, 4, 3, 55, amber);
    g.box(x, y, 136, 111, 77, 6, '#ffa851');
    g.tower(x, y, 101, 17, 9, 20, '#b57734', 8);
    g.tower(x, y, 121, 9, 4, 15, '#e7ab4a', 8);
    for (let j = 0; j < 4; j++) {
      const r = [53, 50, 42, 30, 9];
      g.tower(x, y, 142 + 12 * j, r[j], r[j + 1], 12, j === 0 ? blue : '#408db6', 12);
      for (let k = 0; k < 6; k++) {
        const a = k * PI / 3;
        const rib = n => [x + r[n] * Math.cos(a), y + r[n] * Math.sin(a), 142 + n * 12];
        g.beam(rib(j), rib(j + 1), 1.6, '#a9f0eb', 4);
      }
    }
    g.orb(x, y, 195, 9, 9, 10, amber);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = 720 + side * (414 + 15 * i), y = 330 + i * 136;
      g.tower(x, y, 2, 29, 35, 28, terra, 10);
      g.tower(x, y, 30, 37, 37, 7, ivory, 10);
      g.orb(x, y, 81, 23, 24, 79 - i * 6, '#2b8160', 1);
      for (let j = 0; j < 7; j++) {
        const a = j * TAU / 7;
        g.orb(x + 25 * Math.sin(a), y + 25 * Math.cos(a), 43, 12, 12, 14,
          ['#c84072', '#fd6691', '#e35999'][j % 3]);
      }
    }
  }
  g.box(720, 887, 2, 1440, 20, 7, blue);
  for (let x = 0; x < 1440; x += 42) g.box(x, 887, 9, 13, 13, 1, ivory, PI / 4);
}

// Disused terminus with a rusting railcar, riveted tank and an empty siding.
function station(g) {
  const rust = '#ae5734', steel = '#596569', dark = '#303941', cream = '#ffda97';
  ground(g, '#756758');
  for (const x of [301, 1139]) {
    for (let i = 0; i < 40; i++) {
      g.box(x, i * 24, 0, 100, 11, 4, i % 3 ? '#544237' : '#5e4e44');
    }
    for (const dx of [-28, 28]) {
      g.box(x + dx, 450, 4, 7, 970, 8, rust);
      g.box(x + dx, 450, 12, 5, 970, 1, '#bdc0b0');
    }
    for (let j = 0; j < 55; j++) {
      const offset = (j % 2 ? 1 : -1) * (42 + g.rand() * 28);
      g.orb(x + offset, g.rand() * 900, 2, 5, 8, 5, j % 3 ? '#9c9583' : '#514a48');
    }
    for (let j = 0; j < 42; j++) {
      const px = x + (g.rand() - 0.5) * 170, py = g.rand() * 950;
      for (let k = -1; k <= 1; k++) {
        g.face([[px, py, 3], [px + 5, py, 3], [px + 14 * k, py, 21 + g.rand() * 25]], k ? '#e7b348' : '#aa863e');
      }
    }
  }
  g.box(720, 450, 0, 712, 961, 20, '#9b8872');
  for (const x of [381, 1059]) {
    g.box(x, 450, 20, 11, 961, 2, '#f1ae37');
    for (let i = 0; i < 30; i++) g.box(x, i * 32, 22, 11, 14, 1, dark);
  }
  g.box(717, 67, 20, 615, 116, 77, '#b36746');
  roof(g, 717, 67, 97, 648, 145, 55, '#587575', dark);
  for (let x = 468; x < 1020; x += 62) {
    arch(g, x, 126, 20, 42, 66, cream);
    arch(g, x, 127, 20, 31, 58, dark);
    g.box(x, 128, 20, 3, 3, 55, steel);
  }
  clock(g, 719, 141, 83, 29, dark, '#ffdb96');
  // Long patched roof and observation windows at the front of the train.
  for (const [x, y] of [[301, 199], [1139, 636]]) {
    g.box(x, y, 13, 88, 244, 18, dark);
    g.box(x, y, 31, 92, 240, 80, '#ba562c');
    g.box(x, y, 57, 94, 242, 47, '#e3b476');
    g.box(x, y, 104, 98, 250, 10, steel);
    g.box(x, y, 114, 83, 247, 7, '#869592');
    for (const dy of [-81, 0, 81]) {
      g.box(x, y + dy, 121, 48, 40, 7, dark);
      for (let i = -2; i <= 2; i++) g.box(x, y + dy + 7 * i, 128, 46, 4, 2, steel);
    }
    for (const dx of [-21, 21]) {
      g.box(x + dx, y + 122, 66, 35, 3, 31, '#293a45');
      g.beam([x + dx, y + 120, 43], [x + dx, y + 127, 43], 6, cream);
    }
    g.box(x, y + 124, 22, 108, 12, 10, dark);
  }
  // Water tower and low-pressure pipe.
  for (const x of [1107, 145]) {
    for (const dx of [-36, 36]) {
      g.box(x + dx, 169, 14, 9, 10, 115, dark);
      g.beam([x + dx, 169, 21], [x - dx, 169, 99], 3, rust);
    }
    g.tower(x, 165, 102, 54, 54, 60, '#a36440', 12);
    for (const z of [102, 131, 160]) g.tower(x, 165, z, 56, 56, 5, dark, 12);
    g.tower(x, 165, 165, 61, 4, 28, '#548185', 12);
  }
  for (const y of [204, 532, 924]) {
    for (const x of [252, 1188]) {
      g.box(x, y, 1, 9, 12, 134, dark);
      g.box(x, y, 124, 71, 7, 5, '#865843');
      g.box(x, y, 64, 23, 9, 46, dark);
      for (const z of [76, 98]) g.beam([x, y + 4, z], [x, y + 10, z], 8, z === 98 ? '#ff4c27' : '#536356', 8);
    }
    for (let i = 0; i < 12; i++) {
      const wire = k => [252 + 78 * k, y, 130 - 43 * Math.sin(PI * k / 12)];
      g.beam(wire(i), wire(i + 1), 1.6, dark, 4);
    }
  }
}

// A submerged stepped sanctuary, broken porticoes and fans of scarlet coral.
function temple(g) {
  const jade = '#368d8a', teal = '#176179', gold = '#fac574', edge = '#7ce8dd', dark = '#103b56';
  ground(g, '#106384');
  for (let j = 0; j < 19; j++) {
    for (let i = 0; i < 13; i++) {
      const x = i * 120, y = j * 52;
      if (x > 360 && x < 1080 && j > 3 && j < 15) continue;
      const hue = ['#148aa2', '#118196', '#167497'][Math.floor(g.rand() * 3)];
      g.face([[x - 60, y - 26, 0.2], [x + 60, y - 26, 0.2], [x + 60, y + 26, 0.2], [x - 60, y + 26, 0.2]], hue);
      const u = x + g.rand() * 36;
      g.face([[u, y - 22, 0.4], [u + 8, y - 20, 0.4], [u + 64, y + 6, 0.4]], '#36b4bd');
      g.face([[u + 6, y - 21, 0.4], [u + 7, y - 18, 0.4], [u - 58, y + 22, 0.4]], '#4fd5ca');
    }
  }
  for (const x of [323, 1117]) {
    for (let i = 0; i < 5; i++) {
      const w = 234 - i * 30, z = i * 17;
      g.box(x, 149, z, w, w * 0.76, 15, i % 2 ? jade : teal);
      g.box(x, 149, z + 15, w + 2, w * 0.76 + 3, 2, i === 4 ? gold : edge);
    }
    steps(g, x, 272, 1, 54, 12, 8, 7, '#68bdb1');
    g.box(x, 149, 85, 78, 67, 48, dark);
    g.box(x, 149, 133, 103, 82, 9, gold);
    g.box(x, 149, 142, 82, 64, 11, jade);
    for (const dx of [-33, 33]) g.box(x + dx, 185, 85, 13, 12, 48, '#6edbcb');
    g.orb(x, 191, 111, 11, 8, 20, '#8cfff7');
    for (let i = 0; i < 7; i++) {
      const px = x + Math.sign(x - 720) * (i * 6 - 4), y = 311 + i * 91;
      const height = [98, 47, 125, 23, 89, 112, 56][i];
      g.box(px, y, 1, 79, 62, 11, teal, 0.08);
      g.box(px, y, 12, 64, 53, 7, '#88c2ac');
      g.tower(px, y, 19, 25, 20, height, jade, 8);
      g.tower(px, y, height + 17, 24, 25, 6, gold, 8);
      g.box(px, y, height + 23, 63, 53, 7, '#76c5b7', 0.08);
      g.box(px, y, height + 30, 50, 42, 4, teal, 0.08);
      for (let j = 0; j < 4; j++) {
        g.box(px + 36 + g.rand() * 40, y + g.rand() * 53, 1, 17, 23, g.rand() * 27 + 4, teal, g.rand());
      }
    }
  }
  steps(g, 720, 154, 1, 506, 12, 7, 5, '#5da89d');
  for (const x of [493, 592, 848, 947]) {
    g.beam([x, 154, 6], [x, 77, 61], 9, dark, 4);
    g.beam([x, 154, 15], [x, 77, 70], 2, gold, 4);
    for (const y of [103, 130, 157]) {
      g.box(x, y, 14 + (154 - y) * 5 / 7, 19, 19, 4, edge, PI * 0.25);
    }
  }
  for (let i = 0; i < 10; i++) {
    const x = 446 + i * 61;
    g.tower(x, 57, 1, 24, 17, 108, jade, 8);
    g.box(x, 57, 92, 57, 54, 8, gold);
    g.box(x, 57, 100, 61, 58, 15, dark);
  }
  // Interrupted balustrade at the near end of the flooded approach.
  for (let i = 0; i < 13; i++) {
    if (i === 3 || i === 7) continue;
    const x = 300 + i * 70, y = 888 + 9 * Math.sin(i);
    g.box(x, y, 2, 67, 53, 17, jade, i % 2 ? 0.08 : -0.04);
    g.box(x, y, 19, 66, 51, 4, '#549e9e');
    g.box(x, y, 23, 19, 19, 2, i % 3 ? gold : edge, PI / 4);
  }
  for (let i = 0; i < 12; i++) {
    const x = (i % 2 ? 1177 : 263) + 27 * Math.sin(i), y = 210 + Math.floor(i / 2) * 143;
    const coral = i % 3 ? '#ff7758' : '#ed526c';
    for (const side of [-1, 1]) {
      const root = [x + side * 14, y + 4, 35];
      g.beam([x, y, 1], root, 6, coral, 5);
      for (const dx of [-6, 19]) {
        g.beam(root, [x + side * (14 + dx), y + 6, 52 + 28 * g.rand()], 4, coral, 5);
      }
    }
    for (let j = 0; j < 4; j++) {
      g.orb(x + g.rand() * 26, y + 12, 90 + j * 21, 4, 4, 4, '#befffa');
    }
  }
}

// Suspended paper lanterns, reflected light and a vermilion moon bridge.
function festival(g) {
  const plum = '#442443', lacquer = '#d33943', glow = '#fff297', gold = '#ffb44e';
  ground(g, '#443a76');
  // Flat bands break into glints along the harbour. Keep reflections beneath
  // the boats and above the darkest band of water.
  const glint = (x, y, z, width, depth, color) => {
    g.face([[x - width, y, z], [x + width * 0.2, y + depth, z],
      [x + width, y, z], [x - width * 0.4, y - depth, z]], color);
  };
  const dusk = ['#ff927c', '#f56c81', '#d35a89', '#b94f89', '#a44485', '#834580', '#724683', '#61407e'];
  for (let j = 0; j < dusk.length; j++) g.box(720, j * 38, 0, 1500, 38, 1, dusk[j]);
  for (let j = 0; j < 240; j++) {
    const x = g.rand() * 1440, y = g.rand() * 920;
    const colors = y < 220 ? ['#ffaa86', '#e480a1'] : ['#6764a9', '#7465ab'];
    glint(x, y, 1.2, 9 + g.rand() * 44, g.rand() * 4 + 1, colors[j % 2]);
  }
  for (let i = 0; i < 17; i++) {
    const x = i * 92;
    g.orb(x, 14 + g.rand() * 18, 8, 74, 22, 10 + g.rand() * 20, i % 2 ? '#a7497a' : '#c15c7b');
  }

  // Sail battens follow a curved leading edge and fan out from the mast.
  function junk(x, y, scale) {
    const p = (u, v, h) => [x + u * scale, y + v * scale, 3 + h * scale];
    for (const side of [-1, 1]) {
      const a = p(-102, 0, 43), b = p(-62, side * 18, 19), c = p(64, side * 18, 19), d = p(98, 0, 33);
      g.face([a, b, c, d], '#a85339');
      g.face([b, c, p(50, side * 13, 0), p(-52, side * 13, 0)], plum);
      g.face([b, a, p(-52, side * 13, 0)], plum);
      g.face([c, d, p(50, side * 13, 0)], plum);
      g.beam(a, b, 2 * scale, gold, 4);
      g.beam(b, c, 2 * scale, gold, 4);
      g.beam(c, d, 2 * scale, gold, 4);
    }
    for (const [u, h, span] of [[-25, 157, 64], [46, 114, 49]]) {
      g.beam(p(u, 0, 17), p(u, 0, h + 23), 2.9 * scale, plum);
      g.face([p(u, 0, h + 22), p(u, 0, h + 8), p(u - 35, 0, h + 11)], glow);
      const sail = t => p(u - span * (0.73 + 0.32 * Math.sin(PI * t)), 5, 35 + (h - 27) * t);
      const seam = t => p(u + 9, 5, 28 + (h - 51) * t);
      for (let i = 0; i < 5; i++) {
        const t = i / 5, end = (i + 1) / 5;
        g.face([sail(t), seam(t), seam(end), sail(end)], i % 2 ? '#ff684a' : '#fa4149');
        g.beam(sail(t), seam(t), 1.2 * scale, gold, 4);
      }
      g.beam(sail(1), seam(1), 1.6 * scale, glow, 4);
    }
    for (let j = 0; j < 8; j++) glint(x, y + 11 + j * scale * 6, 2, scale * (62 - j * 6), scale * 3, j % 2 ? '#f3676d' : '#cb4868');
  }
  junk(1115, 170, 1);
  junk(278, 626, 0.66);
  junk(1183, 804, 0.52);

  // Curved corners of the watch pavilion rise above its lit timber frame.
  function pavilion(x, y, s) {
    const p = (u, v, h) => [x + s * u, y + s * v, 3 + s * h];
    g.box(x, y, 2, 136 * s, 84 * s, 13 * s, plum);
    for (let j = 0; j < 3; j++) {
      const z = 14 + j * 52, r = 65 - j * 11;
      g.box(...p(0, 0, z), 1.42 * r * s, 44 * s, 36 * s, j % 2 ? '#ff9366' : '#ffcb76');
      for (const k of [-2, -1, 0, 1, 2]) g.box(...p(k * r * 0.36, 24, z), 5 * s, 5 * s, 38 * s, lacquer);
      for (const side of [-1, 1]) {
        const ridge = p(side * r * 0.42, 0, z + 61);
        const tip = p(side * r, 38, z + 52);
        const back = p(side * r, -38, z + 52);
        const center = p(0, 38, z + 39);
        g.face([center, tip, ridge, p(0, 0, z + 61)], '#463254');
        g.face([tip, back, ridge], '#5c365a');
        g.face([back, p(0, -38, z + 39), p(0, 0, z + 61), ridge], plum);
        g.beam(center, tip, 2.5 * s, gold, 4);
        g.orb(...p(side * (r - 7), 33, z + 32), 9 * s, 9 * s, 13 * s, '#ff6252');
      }
    }
    g.tower(...p(0, 0, 170), 7 * s, s, 34 * s, gold, 6);
  }
  pavilion(320, 183, 1);
  pavilion(1290, 446, 0.77);
  pavilion(148, 841, 0.68);

  const bridge = (i, dy, dz) => [459 + i * 29, 115 + dy, 8 + 49 * Math.sin(i * PI / 18) + dz];
  for (let i = 0; i <= 18; i++) {
    if (i < 18) g.face([bridge(i, -18, 0), bridge(i, 18, 0), bridge(i + 1, 18, 0), bridge(i + 1, -18, 0)], '#a93943');
    for (const dy of [-18, 18]) {
      g.box(...bridge(i, dy, -4), 5, 5, 32, lacquer);
      if (i < 18) g.beam(bridge(i, dy, 19), bridge(i + 1, dy, 19), 3, lacquer, 4);
    }
    if (i % 2 === 0) {
      g.orb(...bridge(i, 18, 32), 7, 7, 10, glow);
      g.box(...bridge(i, 18, 43), 11, 11, 4, plum);
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 17; j++) {
      const x = 720 + side * (404 + j * 7 + g.rand() * 56), y = 240 + j * 41 + g.rand() * 20;
      const r = 7 + 8 * g.rand();
      const tint = j % 3 ? '#ffad53' : '#ff6d8f';
      for (let k = 1; k <= 4; k++) glint(x + 4 * Math.sin(k), y + r + 6 * k, 2.4, r * (1.4 - k * 0.22), 2.5, tint);
      g.tower(x, y, 2, r, r + 1, 5, lacquer, 6);
      g.tower(x, y, 7, r * 0.81, r, r * 1.5, tint, 6);
      g.tower(x, y, 8 + r * 1.5, r * 0.86, r * 0.86, 1, glow, 6);
    }
  }
  for (let i = 0; i < 16; i++) {
    const x = 327 + i * 53, y = 855 + 13 * Math.cos(i);
    g.tower(x, y, 2, 9, 11, 16, i % 2 ? '#ff6a69' : gold, 6);
    g.tower(x, y, 19, 9, 9, 1, glow, 6);
    for (let k = 0; k < 3; k++) glint(x, y + 13 + k * 8, 2, 12 - k * 3, 2, '#f8a970');
  }
}

// High-altitude mooring terminal with a swept tail and ribbed airship hull.
function skyport(g) {
  const pearl = '#fff6dc', navy = '#215175', teal = '#1297ac', brass = '#f4af41', red = '#ee5c36';
  ground(g, '#53bbf4');
  for (let j = 0; j < 34; j++) {
    const x = g.rand() * 1440, y = g.rand() * 975;
    const s = 0.45 + g.rand() * 1.2;
    g.orb(x, y, 4, s * 112, s * 30, 8, '#95daf7');
    for (let i = -2; i <= 2; i++) {
      const r = 50 - 10 * Math.abs(i);
      g.orb(x + i * 32 * s, y - 12 * s, 20, r * s, r * 0.66 * s, r * s, i % 2 ? '#ebf9fe' : '#ffffff');
    }
  }
  // The island tapers below its rim. Boulders and access pylons project
  // beyond the green turf to make the airborne silhouette legible.
  function island(x, y, r) {
    g.tower(x, y, 2, r * 0.22, r, r * 1.18, '#4a7193', 8);
    g.tower(x, y, 2 + r * 1.18, r, r * 0.95, r * 0.17, '#a8d161', 8);
    for (let j = 0; j < 6; j++) {
      const a = j * PI / 3;
      g.orb(x + Math.sin(a) * r * 0.74, y + Math.cos(a) * r * 0.74, r * 0.86,
        r * 0.22, r * 0.22, r * 0.38, '#6887a5');
    }
    return 2 + r * 1.35;
  }
  for (const [x,y,r] of [[1108,264,77], [272,810,55], [1177,550,46], [105,310,61]]) {
    const z = island(x, y, r);
    const s = r / 77;
    g.tower(x, y, z, r * 0.64, r * 0.54, s * 14, navy, 10);
    g.tower(x, y, z + 14 * s, r * 0.37, r * 0.23, 82 * s, pearl, 10);
    for (const [a,b,h,c] of [[51, 28, 11, red], [93, 52, 10, navy], [103, 45, 34, teal], [137, 54, 8, pearl], [145, 44, 9, brass]]) {
      g.tower(x, y, z + a * s, b * s, b * s, h * s, c, 10);
    }
    for (let i = 0; i < 10; i++) {
      const a = i * TAU / 10;
      g.box(x + Math.cos(a) * 45 * s, y + Math.sin(a) * 45 * s, z + 103 * s, 4 * s, 4 * s, 34 * s, navy);
    }
    g.tower(x, y, z + 154 * s, 3, 2, 42 * s, navy, 5);
    g.orb(x, y, z + 196 * s, 6, 6, 6, red);
    g.beam([x - 27 * s, y, z + 165 * s], [x + 28 * s, y, z + 173 * s], 4 * s, pearl, 6);
  }

  // High, narrow airbridge with alternating runway marks.
  g.box(737, 152, 63, 695, 39, 13, navy);
  g.box(737, 152, 76, 695, 32, 2, '#69869b');
  for (const dy of [-17, 17]) {
    g.box(737, 152 + dy, 78, 696, 4, 3, brass);
    for (let i = 0; i < 14; i++) g.box(420 + i * 49, 152 + dy, 81, 6, 6, 4, '#fff9b9');
  }
  for (let i = 0; i < 17; i++) g.box(415 + 40 * i, 152, 78, 23, 4, 1, pearl);

  function airship(x, y, scale, direction) {
    const p = (u, v, h) => [x + u * direction * scale, y + v * scale, 6 + h * scale];
    const sections = [[-110, 4], [-84, 22], [-56, 34], [-20, 40], [26, 40], [64, 32], [87, 21], [99, 4]];
    const skin = (i, j) => {
      const [u, r] = sections[i], a = j * TAU / 16;
      return p(u, Math.cos(a) * r, 89 + Math.sin(a) * r);
    };
    for (let j = 0; j < 16; j++) {
      for (let i = 0; i < sections.length - 1; i++) {
        const c = i === 1 || i === 5 ? brass : j % 4 === 0 ? teal : (j % 2 ? pearl : '#ecdfc0');
        g.face([skin(i, j), skin(i + 1, j), skin(i + 1, j + 1), skin(i, j + 1)], c);
      }
    }
    for (const sign of [-1, 1]) {
      g.face([p(-105, 0, 89), p(-65, 0, 89), p(-103, 0, 89 + sign * 50), p(-125, 0, 89 + sign * 50)], red);
      g.face([p(-105, 0, 89), p(-65, 0, 89), p(-103, sign * 43, 89), p(-125, sign * 43, 89)], teal);
    }
    for (const u of [-29, 33]) g.beam(p(u, 17, 59), p(u, 20, 24), 2 * scale, navy, 4);
    g.box(...p(2, 19, 10), 77 * scale, 24 * scale, 20 * scale, navy);
    g.box(...p(2, 19, 30), 85 * scale, 27 * scale, 4 * scale, brass);
    for (let j = -2; j <= 2; j++) g.box(...p(2 + 13 * j, 32, 16), 9 * scale, 3 * scale, 10 * scale, '#bff5fa');
    g.beam(p(-130, 0, 89), p(-106, 0, 89), 4 * scale, navy);
    g.beam(p(-128, -12, 68), p(-128, 12, 110), 3 * scale, brass);
  }
  airship(353, 138, 0.96, 1);
  airship(1139, 788, 0.78, -1);
  airship(300, 372, 0.63, 1);
  airship(917, 73, 0.43, -1);
  for (let i = 0; i < 12; i++) {
    const x = 320 + i * 77, y = 939 + 45 * Math.sin(i * 0.72);
    g.orb(x, y, 18, 88, 50, 44, '#bcf0ff');
    g.orb(x + 37, y, 42, 65, 48, 53, '#f9fcff');
  }
}

const landmarks = { 4: plaza, 5: colosseum, 10: academy, 11: station, 15: temple, festival, skyport };

export function heritageVenue(id, g) {
  landmarks[id](g);
}
