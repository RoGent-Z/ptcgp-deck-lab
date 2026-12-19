// All five sets share the same projected table footprint. The two groups at
// the far corners sit in the clear between the table and the side panels.
const TAU = Math.PI * 2;
const { sin, cos } = Math;

function floor(g, color) {
  g.box(720, 450, -10, 1700, 1160, 9, color);
}

function sparkle(g, x, y, z, size, color) {
  const p = [x, y, z];
  for (const dx of [-1, 1]) {
    for (const dz of [-1, 1]) {
      g.face([p, [x + size * dx * 0.68, y, z], [x + size * dx * 0.17, y, z + size * dz * 0.22]], color);
      g.face([p, [x + size * dx * 0.17, y, z + size * dz * 0.22], [x, y, z + size * dz]], color);
    }
  }
}

// Faceted prismatic points. The darker root is partly submerged in the pool.
function quartz(g, x, y, w, h, tilt, colors) {
  const corner = (i, t, r) => [
    x + tilt * t + w * r * cos(TAU * i / 6 + 0.17),
    y + w * r * sin(TAU * i / 6 + 0.17),
    h * t
  ];
  const tip = corner(0, 1, 0);
  for (let i = 0; i < 6; i++) {
    const a = corner(i, 0.73, 0.82), b = corner(i + 1, 0.73, 0.82);
    const c = corner(i, 0.01, 1), d = corner(i + 1, 0.01, 1);
    g.face([a, b, tip], i === 2 ? '#ffffff' : colors[0]);
    g.face([a, c, d], colors[1 + i % 3]);
    g.face([a, d, b], colors[i % 3]);
  }
}

function cave(g) {
  floor(g, '#154579');
  const gems = [
    ['#d3ffff', '#22dcbc', '#50eef5', '#1786cf'],
    ['#eee8ff', '#6374fb', '#948fff', '#5630ab'],
    ['#ffedff', '#e441a3', '#ff92f6', '#8228b3'],
    ['#fffbd3', '#f78d4e', '#ffdc82', '#c73e88']
  ];
  // The lake opens between staggered ledges of blue basalt.
  for (let i = 0; i < 100; i++) {
    const x = g.rand() * 1440, y = g.rand() * 935;
    g.box(x, y, 0, 12 + 45 * g.rand(), 1 + 2 * g.rand(), 0.3, i % 4 === 0 ? '#55b3e5' : '#22669e');
  }
  for (let i = 0; i < 29; i++) {
    const x = 50 * i, y = 32 + 22 * sin(i * 0.8);
    g.tower(x, y, 0, 76, 47, 15 + g.rand() * 31, ['#302661', '#193269', '#251e4a'][i % 3], 6, i);
    g.tower(x + 25, y - 32, 0, 55, 34, 36 + g.rand() * 35, '#161a3a', 5, i);
    if (i % 3 === 0) quartz(g, x, y + 49, 12, 53, 12, gems[i % 4]);
  }
  function cluster(x, y, s, i) {
    g.ring(x, y, 0.8, 84 * s, 86 * s, '#65cfef', 32);
    g.ring(x, y, 0.9, 68 * s, 73 * s, '#34a4d8', 32);
    g.tower(x, y, 1, 64 * s, 45 * s, 12 * s, '#182349', 8, i);
    for (const [dx, dy, r, h, lean, k] of [[-29, 1, 19, 109, -32, 1], [26, 0, 18, 124, 30, 3],
      [-6, 6, 29, 181, 8, 0], [23, 23, 15, 76, 18, 2], [-19, 31, 12, 50, -6, 1]]) {
      quartz(g, x + dx * s, y + dy * s, r * s, h * s, lean * s, gems[(i + k) % 4]);
    }
    sparkle(g, x - 12 * s, y + 48 * s, 181 * s, 14 * s, '#ffffff');
    sparkle(g, x + 38 * s, y + 50 * s, 126 * s, 7 * s, '#fff8bc');
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const x = 720 + side * (548 + 21 * sin(i * 1.9)), y = 158 + i * 70;
      g.orb(x, y, 5, 80, 59, 41 + g.rand() * 48, i % 2 ? '#2b2964' : '#172347');
    }
    for (const [distance, y, size, hue] of [[395, 175, 1.05, 0], [255, 99, 0.52, 1], [418, 356, 0.64, 2],
      [440, 588, 0.55, 1], [457, 773, 0.67, 3], [282, 940, 0.68, 0]]) {
      cluster(720 + side * distance, y, size, side === -1 ? hue : (hue + 2) % 4);
    }
  }
}

// A track around a striped practice pitch with padded targets and jump bars.
function training(g) {
  floor(g, '#cc4637');
  const white = '#fff8db', ink = '#1c3443', orange = '#ff6c25';
  for (let i = 0; i < 4; i++) {
    const w = 816 + i * 88, d = 720 + i * 66;
    for (const sign of [-1, 1]) {
      g.box(720 + sign * w / 2, 455, 0, 3, d, 0.5, white);
      g.box(720, 455 + sign * d / 2, 0, w + 3, 3, 0.5, white);
    }
  }
  for (let i = 0; i < 18; i++) {
    g.box(720, 115 + 40 * i, 0.7, 810, 40, 2, i % 2 ? '#29826d' : '#3f9980');
  }
  g.box(720, 112, 3, 788, 3, 1, white);
  g.box(720, 795, 3, 788, 3, 1, white);
  for (const side of [-1, 1]) {
    const x = 720 + 386 * side;
    g.box(x, 454, 3, 3, 682, 1, white);
    g.box(x + 12, 173, 4, 98, 47, 1, '#205a52');
    for (const dx of [-28, 28]) {
      g.box(x + dx, 165, 5, 14, 60, 10, ink);
      g.box(x + dx, 165, 15, 10, 11, 87, '#ffbc36');
    }
    // Vertical concentric discs, each just forward of the previous one.
    for (const [i, color] of [ink, white, '#d83735', white, '#d83735', white, '#d83735'].entries()) {
      const r = [64, 59, 49, 37, 25, 14, 7][i];
      const y = 168 + 2 * i;
      g.beam([x, i ? y - 2 : y - 17, 112], [x, y, 112], r, color, 32);
    }
    for (let i = 0; i < 5; i++) {
      const tx = 720 + side * (440 - 88 * i);
      g.box(tx, 59, 1, 63, 24, 7, ink);
      g.box(tx, 56, 8, 63, 15, 26, '#efebe0');
      g.box(tx, 65, 11, 63, 4, 12, '#ed492d');
      g.box(tx, 56, 34, 65, 17, 4, white);
    }
    for (const y of [275, 365, 455, 881]) {
      const cx = 720 + side * (y === 881 ? 260 : 436);
      g.box(cx, y, 1, 40, 30, 4, '#992a25');
      g.box(cx, y, 5, 36, 28, 4, orange);
      g.tower(cx, y, 9, 13, 3, 38, orange, 8);
      g.tower(cx, y, 22, 10.5, 8, 10, white, 8);
    }
    for (const y of [550, 656, 762]) {
      const cx = 720 + side * 456;
      for (const dx of [-25, 25]) {
        g.box(cx + dx, y, 1, 9, 37, 5, ink);
        g.box(cx + dx, y, 6, 6, 6, 42, white);
      }
      g.box(cx, y, 48, 66, 9, 10, '#ffcc45');
      for (const dx of [-24, 0, 24]) g.box(cx + dx, y, 47, 10, 10, 12, ink);
    }
  }
  for (let i = 0; i < 26; i++) {
    for (let j = 0; j < 2; j++) {
      g.box(495 + i * 18, 845 + j * 18, 1, 18, 18, 1, (i + j) % 2 ? ink : white);
    }
  }
}

function boundary(g) {
  const gold = '#ffd687', pale = '#ffefc1', lilac = '#ccbaff', violet = '#8b69cc';
  floor(g, '#231b48');
  const center = [720, 480, 0];
  const at = (a, r, z) => [center[0] + r * cos(a), center[1] + r * sin(a), z];
  for (const [radius, band, color] of [[390, 18, '#3f3273'], [417, 3, lilac], [424, 1, pale],
    [446, 2, violet], [478, 4, gold], [485, 1, gold], [511, 24, '#492f71'], [540, 3, violet]]) {
    g.ring(720, 480, 0, radius, radius + band, color, 96);
  }
  for (let i = 0; i < 48; i++) {
    const a = TAU * i / 48, b = a + TAU / 48;
    g.face([at(a, 428, 1), at(a + TAU / 96, 464, 1), at(b, 428, 1)], i % 2 ? '#714685' : '#5c4190');
    g.face([at(a - 0.019, 470, 1), at(a, 449, 1), at(a + 0.019, 470, 1), at(a, 493, 1)], gold);
    if (i % 3 === 0) {
      g.beam(at(a, 510, 2), at(a + TAU * 3 / 16, 510, 2), 1.4, violet, 4);
    }
  }
  for (let i = 0; i < 120; i++) {
    const x = g.rand() * 1440, y = g.rand() * 953;
    if (Math.hypot(x - 720, y - 480) < 360) continue;
    sparkle(g, x, y, 7 + g.rand() * 100, 3 + g.rand() * 7, i % 2 ? pale : lilac);
  }
  // Two elevated astrolabes. The orbit planes cross in front and behind
  // the central gem, so the bands remain legible at phone width.
  for (const side of [-1, 1]) {
    const x = 720 + side * 385, y = 172;
    g.tower(x, y, 1, 67, 61, 12, '#574285', 10);
    g.tower(x, y, 13, 61, 61, 5, gold, 10);
    g.tower(x, y, 18, 61, 52, 14, '#433269', 10);
    g.ring(x, y, 33, 36, 41, lilac);
    g.tower(x, y, 32, 29, 13, 35, gold, 10);
    g.orb(x, y, 114, 31, 21, 32, side === -1 ? '#ffab6b' : '#96c2ff', 1);
    function orbit(t, r, tilt, depth) {
      const u = r * cos(t), v = r * sin(t);
      return [x + u * cos(tilt) - v * sin(tilt), y + v * depth,
        114 + u * sin(tilt) + v * cos(tilt)];
    }
    for (const [r, w, tilt, depth, color] of [[77, 5, 0, -0.24, gold], [66, 3, 0.6 * side, 0.5, pale],
      [79, 3, -0.5 * side, 0.53, lilac]]) {
      for (let i = 0; i < 40; i++) {
        const a = TAU * i / 40, b = TAU * (i + 1) / 40;
        g.face([orbit(a, r, tilt, depth), orbit(a, r - w, tilt, depth),
          orbit(b, r - w, tilt, depth), orbit(b, r, tilt, depth)], color);
      }
      g.orb(...orbit(side + tilt, r, tilt, depth), 7, 5, 7, color);
    }
    sparkle(g, x, y + 23, 144, 20, '#ffffff');
    for (const [r, py] of [[435, 373], [466, 648], [265, 919]]) {
      const px = 720 + side * r;
      g.tower(px, py, 1, 35, 26, 17, '#55417a', 6);
      g.tower(px, py, 18, 26, 24, 6, gold, 6);
      g.tower(px, py, 24, 21, 9, 48, '#5c4392', 6);
      g.tower(px, py, 72, 12, 19, 11, gold, 6);
      g.tower(px, py, 90, 0.4, 16, 30, violet, 5);
      g.tower(px, py, 120, 16, 0.4, 30, lilac, 5);
    }
  }
}

function arcade(g) {
  const black = '#17132e', navy = '#27214b', yellow = '#ffdf6c';
  const neon = ['#fe499a', '#68f6f8', '#ac85ff', '#ffb570'];
  floor(g, black);
  for (let i = -12; i <= 12; i++) {
    g.box(720 + i * 62, 450, 0, 2, 1040, 0.25, '#553484');
    if (i >= 0) g.box(720, 35 + i * 74, 0.4, 1550, 2, 0.25, '#673683');
  }
  for (let i = 0; i < 11; i++) {
    const x = 220 + i * 100;
    g.box(x, 15, 1, 92, 73, 48, navy);
    g.box(x, 53, 9, 91, 3, 12, neon[i % 4]);
    g.box(x, 57, 35, 84, 3, 3, '#fff5eb');
  }
  // A striped sunset set into a stepped, backlit skyline.
  for (let i = 0; i < 36; i++) {
    const x = 422 + i * 17, h = 23 + 78 * g.rand();
    g.box(x, 96, 1, 16, 21, h, i % 3 === 0 ? '#541493' : '#381463');
    g.box(x, 96, h + 1, 16, 21, 3, neon[i % 3]);
    for (let j = 0; j < 3; j++) {
      g.box(x - 4 + 4 * j, 107, 11 + j * 2, 2, 2, h / 3, neon[(i + j) % 3]);
    }
  }
  for (let i = -7; i <= 7; i++) {
    g.box(720, 114, 74 + i * 10, 2 * Math.sqrt(76 ** 2 - (i * 10) ** 2), 3, 8,
      ['#ff418c', '#f95a72', '#ff975c', '#ffde65'][Math.floor((i + 7) / 4)]);
  }
  for (const y of [121, 857]) {
    g.box(720, y, 2, 747, 7, 2, '#6842b9');
    g.box(720, y + 12, 2, 747, 2, 2, neon[0]);
  }
  function machine(x, y, s, k) {
    const accent = neon[k], other = neon[(k + 1) % 4];
    const box = (dx, dy, z, w, d, h, color) =>
      g.box(x + dx * s, y + dy * s, z * s, w * s, d * s, h * s, color);
    box(0, 0, 0, 112, 78, 8, black);
    box(0, 0, 8, 104, 71, 57, navy);
    box(0, 36, 9, 86, 3, 4, accent);
    box(0, 36, 26, 17, 4, 23, black);
    box(0, 39, 35, 4, 3, 8, yellow);
    box(0, -9, 65, 106, 58, 103, navy);
    box(0, 21, 80, 90, 4, 78, accent);
    box(0, 24, 83, 84, 5, 72, black);
    for (const sign of [-1, 1]) {
      box(sign * 52, -9, 13, 6, 64, 158, accent);
      box(sign * 48, 26, 66, 3, 5, 91, '#fef6ff');
    }
    // Blocks falling into a pixel skyline inside a recessed display.
    for (let i = 0; i < 8; i++) {
      const n = (i * i + k * i + 2) % 4;
      for (let j = 0; j <= n; j++) box(9 * i - 31, 27, 87 + j * 9, 8, 2, 8, neon[(k + i + j) % 4]);
    }
    for (const [u, v] of [[0, 0], [1, 0], [2, 0], [1, 1]]) {
      box(9 * u - 13 + 5 * k, 27, 126 + v * 9, 8, 2, 8, other);
    }
    box(0, -4, 157, 116, 76, 22, navy);
    for (let i = 0; i < 3; i++) {
      g.box(x + (i - 1) * 23 * s, y - 3 * s, 179 * s, 13 * s, 52 * s, s,
        i === 1 ? other : accent, 0.42);
    }
    box(0, 35, 158, 108, 4, 17, accent);
    for (let i = -2; i <= 2; i++) box(i * 14, 38, 162, 8, 3, 9, i % 2 ? other : yellow);
    box(0, 44, 61, 114, 44, 12, accent);
    box(0, 44, 73, 106, 41, 4, navy);
    box(-26, 50, 77, 4, 4, 19, yellow);
    g.orb(x - 26 * s, y + 50 * s, 97 * s, 8 * s, 8 * s, 8 * s, accent, 1);
    for (let i = 0; i < 3; i++) {
      g.tower(x + (10 + 12 * i) * s, y + (51 - 3 * i) * s, 77 * s, 5 * s, 5 * s, 4 * s, [yellow, accent, other][i], 8);
    }
  }
  for (const side of [-1, 1]) {
    const k = side < 0 ? 0 : 1;
    machine(720 + side * 398, 182, 1.1, k);
    machine(720 + side * 425, 447, 0.83, k + 2);
    machine(720 + side * 454, 674, 0.7, 1 - k);
    for (const [x, y] of [[322, 277], [295, 528], [266, 749], [418, 920]]) {
      const px = side < 0 ? x : 1440 - x;
      g.tower(px, y, 1, 25, 25, 4, neon[k], 12);
      g.tower(px, y, 5, 19, 7, 34, navy, 12);
      g.tower(px, y, 39, 26, 26, 6, '#ffdf6c', 12);
      g.tower(px, y, 45, 28, 25, 9, neon[1 - k], 12);
    }
  }
}

function nursery(g) {
  const red = '#ec4f47', blue = '#38a6cc', yellow = '#ffb843', green = '#4cbea0';
  const wood = '#b17951', cream = '#fff5d2', navy = '#354f75';
  const paint = [red, blue, yellow, green];
  floor(g, wood);
  for (let row = 0; row < 16; row++) {
    for (let i = -1; i < 5; i++) {
      const x = i * 330 + (row % 2) * 165;
      g.box(x, 60 * row, -1, 328, 58, 2, ['#f6d69d', '#f1cc93', '#ffdda4'][(row + i + 4) % 3]);
    }
  }
  // The track also shows along the near edge below the player's hand.
  for (const y of [98, 877]) {
    for (let i = 0; i <= 40; i++) g.box(220 + i * 25, y, 2, 10, 48, 3, wood);
    for (const offset of [-15, 15]) g.box(720, y + offset, 5, 1000, 6, 5, navy);
  }
  function train(x, y) {
    for (let i = 0; i < 4; i++) {
      const cx = x + i * 89;
      g.box(cx, y, 17, 86, 44, 9, navy);
      for (const dx of [-25, 25]) {
        g.beam([cx + dx, y + 19, 21], [cx + dx, y + 24, 21], 13, red, 12);
        g.beam([cx + dx, y + 24, 21], [cx + dx, y + 26, 21], 6, cream, 10);
      }
      if (i === 0) {
        g.beam([cx - 41, y, 42], [cx + 9, y, 42], 16, blue, 16);
        g.box(cx + 19, y, 26, 35, 36, 45, red);
        g.box(cx + 19, y + 18, 43, 22, 2, 20, cream);
        g.box(cx + 19, y, 71, 45, 44, 6, yellow);
        g.tower(cx - 26, y, 51, 6, 9, 21, navy, 8);
        g.tower(cx - 26, y, 72, 11, 11, 5, yellow, 8);
      } else {
        g.box(cx, y, 26, 80, 34, 20, paint[i]);
        for (let j = -1; j < 2; j++) {
          g.box(cx + j * 23, y, 46, 22, 22, j === 0 ? 22 : 15, paint[(j + i + 2) % 4]);
        }
      }
    }
  }
  train(500, 98);
  train(843, 877);
  for (const side of [-1, 1]) {
    const x = 720 + side * 396, y = 156;
    const accent = side < 0 ? red : blue;
    for (let i = 0; i < 9; i++) {
      const px = 720 + side * (432 + i * 7), py = 228 + i * 72;
      const color = ['#92dcce', '#fff5c9', '#ffb7a4', '#93cdee'][i % 4];
      g.box(px, py, 2, 123, 70, 5, color);
      g.tower(px, py + 38, 3, 13, 13, 4.5, color, 10);
    }
    g.box(x, y, 3, 146, 91, 14, green);
    g.box(x, y, 17, 95, 70, 64, yellow);
    g.box(x, y + 35, 17, 27, 3, 26, wood);
    g.beam([x, y + 34, 42], [x, y + 37, 42], 13.5, wood, 16);
    for (const dx of [-51, 51]) {
      g.tower(x + dx, y + 8, 17, 24, 24, 78, cream, 10);
      g.box(x + dx, y + 31, 60, 9, 3, 21, navy);
      g.tower(x + dx, y + 8, 95, 32, 0.5, 53, accent, 10);
      g.orb(x + dx, y + 8, 149, 5, 5, 5, yellow);
    }
    g.box(x, y - 4, 81, 61, 57, 41, cream);
    g.box(x, y + 25, 94, 17, 4, 18, blue);
    const roof = side < 0 ? blue : red;
    for (const dx of [-36, 36]) {
      g.face([[x, y - 36, 171], [x + dx, y - 36, 122], [x + dx, y + 29, 122], [x, y + 29, 171]], roof);
    }
    g.face([[x - 36, y + 29, 122], [x + 36, y + 29, 122], [x, y + 29, 171]], roof);
    g.beam([x, y, 169], [x, y, 190], 2, wood);
    g.face([[x, y, 190], [x + side * 26, y, 181], [x, y, 174]], accent);
    // Loose blocks, a rolling ball and a tiny wooden car in the aisles.
    for (const [i, py] of [315, 486, 664, 799].entries()) {
      const px = 720 + side * (421 + i * 15);
      g.box(px, py, 8, 45, 43, 42, paint[i], side * 0.16);
      g.tower(px, py, 50, 12, 12, 7, paint[i], 10);
      if (i % 2) {
        g.orb(px - side * 18, py + 47, 30, 21, 20, 21, paint[i - 1], 1);
      } else {
        g.box(px, py + 61, 14, 54, 23, 12, yellow);
        g.box(px + 3, py + 61, 26, 26, 20, 11, accent);
        for (const dx of [-15, 15]) {
          g.beam([px + dx, py + 70, 17], [px + dx, py + 76, 17], 9, navy, 10);
        }
      }
    }
  }
}

export function fantasyVenue(id, g) {
  switch (id) {
    case 1: return cave(g);
    case 2: return training(g);
    case 6: return boundary(g);
    case 12: return arcade(g);
    case 14: return nursery(g);
  }
}
