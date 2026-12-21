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

const landmarks = { 5: colosseum, 10: academy, 15: temple };

export function heritageVenue(id, g) {
  landmarks[id](g);
}
