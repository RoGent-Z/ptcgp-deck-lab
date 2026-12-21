// Stadium codes come from the battle templates, shared by alternate prints.
const SWISS = { id: 'swiss', label: '瑞士球場', scene: 0, ink: '#c02930', accent: '#ec4146' };

export const STADIUM_VENUES = [
  [1, 'prism', '虹色洞窟', '#345c5a', '#eab972'],
  [2, 'training', '訓練區', '#17745f', '#ef5a32'],
  [3, 'plains', '起始平原', '#618033', '#ebbc46'],
  [4, 'plaza', '神奇廣場', '#833092', '#f497ff'],
  [5, 'antiquity', '古老鬥技場', '#985435', '#eca64c'],
  [6, 'barrier', '結界場地', '#a92d35', '#ff9143'],
  [7, 'shore', '療癒海邊', '#087893', '#54d9cb'],
  [8, 'trail', '健行步道', '#276b64', '#9fc9dc'],
  [9, 'forest', '甜薰森林', '#256743', '#dcf260'],
  [10, 'city', '桌臺市', '#386c9e', '#e89247'],
  [11, 'station', '蕭條的休息站', '#94502c', '#ffb74f'],
  [12, 'arcade', '電子遊樂場', '#5e3487', '#f85aa2'],
  [13, 'crater', '第零區', '#375a73', '#9bda65'],
  [14, 'nursery', '兒童房', '#b64639', '#ffbc43'],
  [15, 'temple', '沉沒的神殿', '#165f79', '#45c9bd']
].map(([stadium,id,label,ink,accent]) => ({stadium,scene:stadium,id,label,ink,accent}));

export const ARENA_3D_THEMES = [SWISS, ...STADIUM_VENUES];

export function resolveVenue(stadium) {
  return STADIUM_VENUES.find(t => t.stadium === stadium) || SWISS;
}

export function venuePreview(id) {
  const rev = ['prism','plaza','barrier','forest','station','crater'].includes(id) ? 3 : 2;
  return new URL('../assets/venues/' + id + '.webp?v=' + rev, import.meta.url).href;
}

// Fit the skyline into the gap above the board. The bundled panoramas are
// uncropped, whereas the live renderer already narrows its camera on phones.
export function paintVenue(ctx, source, w, h, top, stadium, preview = false) {
  const {width, height} = ctx.canvas;
  const crop = preview && stadium && w < 960 ? source.width * 150 / 1440 : 0;
  const span = source.width - 2*crop;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (w < 960 && h > w && (stadium || preview)) {
    const rim = Math.round(source.height * (stadium ? .2 : .15));
    const band = Math.max(1, Math.round(Math.min(.2, Math.max(.064, top/h)) * height));
    ctx.drawImage(source, crop, 0, span, rim, 0, 0, width, band);
    ctx.drawImage(source, crop, rim, span, source.height-rim, 0, band, width, height-band);
    return band;
  }
  ctx.drawImage(source, crop, 0, span, source.height, 0, 0, width, height);
  return height * .2;
}

// Court emblems share the same 40-unit grid and stroke weight.
const emblems = {
  prism: 'M3 33V23Q4 5 20 5T37 23V33H28L26 24L22 33H12L10 21L7 33Z M10 9L14 18L17 9L20 14L24 7 M24 26Q21 17 31 15',
  training: 'M33 20A13 13 0 1 1 20 7 M27 20A7 7 0 1 1 20 13 M20 20 35 5 M28 12V6L33 2V8H39L34 12Z M12 31 8 37 M28 31 32 37',
  plains: 'M12 36H28L24 18H16Z M20 17 6 8 3 14 20 17 29 3 23 1 20 17 34 26 37 20 20 17 11 31 17 33Z',
  plaza: 'M3 6Q20 16 37 6 M6 8L9 15L13 10 M25 10L30 15L33 8 M3 27A17 7 0 1 0 37 27A17 7 0 1 0 3 27 M3 27H15M25 27H37 M15 27A5 3 0 1 0 25 27A5 3 0 1 0 15 27',
  antiquity: 'M4 34V10L20 4 36 10V34Z M4 14H36 M7 33V24A3 3 0 0 1 13 24V33 M17 33V23A3 3 0 0 1 23 23V33 M27 33V24A3 3 0 0 1 33 24V33',
  barrier: 'M3 29C3 0 37 0 37 29 M3 29A17 4 0 1 1 37 29A17 4 0 1 1 3 29 M17 8L11 19L16 18L11 29M24 9L30 20L24 18L29 29',
  shore: 'M4 28Q8 24 12 28T20 28 28 28 36 28 M4 35Q8 31 12 35T20 35 28 35 36 35 M14 25 17 13H23L26 25 M14 13H26V7L20 3 14 7Z M4 6 9 8 M4 14 9 12 M36 6 31 8 M36 14 31 12',
  trail: 'M2 32 17 6 31 32Z M10 19 16 16 21 20 23 17 M23 16 28 10 38 32H31',
  forest: 'M7 34L12 21H6L13 9H10L15 3L22 14 M22 35L28 24H23L30 11L37 24H33L37 35 M3 27C29 17 32 31 16 30S6 33 20 36',
  city: 'M4 34H36V19H27V12L20 4 13 12V19H4Z M13 19V34 M27 19V34 M17 34V27Q20 21 23 27V34 M17 16H23 M20 4V1',
  station: 'M4 34H27 M8 34V8Q8 5 11 5H21Q24 5 24 8V34 M12 10H20V18H12Z M24 20Q29 20 29 26T35 26V14L30 8 M31 10V16H35',
  arcade: 'M14 11H26Q32 11 34 19L37 30Q35 36 29 31L25 27H15L11 31Q5 36 3 30L6 19Q8 11 14 11Z M10 19H18 M14 15V23 M25 21H26 M29 17H30 M20 11V5',
  crater: 'M3 8H18V13H12L9 29H3 M15 13V26 M19 12V26 M23 12Q30 15 29 23L28 29H36V7H23Z M5 34Q10 30 15 34T25 34T35 34',
  nursery: 'M4 35V19H20V35Z M20 35V19H36V35Z M10 18 20 4 30 18Z M12 25V29 M26 25H30V29H26Z',
  temple: 'M4 13 20 4 36 13Z M6 16H34 M9 16V26 M16 16V27 M24 16V27 M31 16V26 M3 29Q8 25 12 29T20 29 28 29 37 29 M3 35Q8 31 12 35T20 35 28 35 37 35'
};

// Fixed positions prevent the particles from jumping to new places after a move.
// The play layout sits in front of them, including the table and both hands.
export function venueAir(venue) {
  if (!venue.scene) return '';
  const dots = Array.from({length: 18}, (_, i) => {
    const x = i < 10 ? 12 + i * 8 : i % 2 ? 81 : 19;
    const y = i < 10 ? 3 + (i * 5) % 9 : 21 + (i - 10) * 9;
    return `<i style="left:${x}%;top:${y}%;--delay:-${(i * 83) % 79 / 10}s;--period:${4 + i % 5}s;--drift:${(i % 2 ? 1 : -1) * (8 + i % 6 * 3)}px"></i>`;
  });
  return `<div class="venue-air" aria-hidden="true">${dots.join('')}</div>`;
}

export function venueMark(venue) {
  if (!venue.scene) return '';
  const mark = `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${emblems[venue.id]}"/></svg>`;
  return `<div class="venue-marks" aria-hidden="true">${mark}${mark}</div>`;
}
