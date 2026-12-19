// Stadium codes come from the battle templates, shared by alternate prints.
export const CLASSIC_VENUES = [
  { id: 'swiss', label: '瑞士球場' },
  { id: 'park', label: '精靈公園' },
  { id: 'rock', label: '搖滾舞台' },
  { id: 'lab', label: '天文基地' }
];

export const STADIUM_VENUES = [
  [1, 'prism', '虹色洞窟', '#275089', '#6deee5'],
  [2, 'training', '訓練區', '#17745f', '#ef5a32'],
  [3, 'plains', '起始平原', '#618033', '#ebbc46'],
  [4, 'plaza', '神奇廣場', '#835b99', '#edab90'],
  [5, 'antiquity', '古老鬥技場', '#985435', '#eca64c'],
  [6, 'barrier', '結界場地', '#523d84', '#ffcc61'],
  [7, 'shore', '療癒海邊', '#087893', '#54d9cb'],
  [8, 'trail', '健行步道', '#276b64', '#9fc9dc'],
  [9, 'forest', '甜薰森林', '#316c51', '#ef8fa2'],
  [10, 'city', '桌臺市', '#386c9e', '#e89247'],
  [11, 'station', '蕭條的休息站', '#714b34', '#df9748'],
  [12, 'arcade', '電子遊樂場', '#5e3487', '#f85aa2'],
  [13, 'crater', '第零區', '#36669d', '#55dede'],
  [14, 'nursery', '兒童房', '#b64639', '#ffbc43'],
  [15, 'temple', '沉沒的神殿', '#165f79', '#45c9bd']
].map(([stadium,id,label,ink,accent]) => ({stadium,scene:stadium,id,label,ink,accent}));

// Scenic venues can only be selected by the player. They have no rules code.
export const SCENIC_VENUES = [
  ['fjord', '雪光峽灣', '#325885', '#77eac9'],
  ['forge', '熔岩工坊', '#a84028', '#f59a34'],
  ['festival', '海上燈祭', '#77396b', '#fd9573'],
  ['skyport', '雲端空港', '#28678e', '#fbcc78']
].map(([id,label,ink,accent]) => ({scene:id,id,label,ink,accent}));

export const ARENA_3D_THEMES = [...CLASSIC_VENUES, ...SCENIC_VENUES, ...STADIUM_VENUES];

export function isVenuePreference(value) {
  return value === 'auto' || ARENA_3D_THEMES.some(t => t.id === value);
}

export function resolveVenue(preference, stadium) {
  const venue = preference === 'auto'
    ? STADIUM_VENUES.find(t => t.stadium === stadium)
    : ARENA_3D_THEMES.find(t => t.id === preference);
  return venue || CLASSIC_VENUES[0];
}

export function renderVenuePicker(preference) {
  const button = t => `<button class="venue-tile" type="button" data-action="play-set-3d-theme" data-theme="${t.id}" aria-pressed="${preference === t.id}">
    <img src="assets/venues/${t.id}.webp" alt="" width="400" height="156">
    <span>${t.label}</span>
  </button>`;
  return `<section class="venue-picker">
    <button type="button" class="venue-follow" data-action="play-set-3d-theme" data-theme="auto" aria-pressed="${preference === 'auto'}">
      <span aria-hidden="true">↻</span>跟隨競技場卡
    </button>
    <h3>主題場地</h3>
    <div class="venue-grid" role="group" aria-label="主題場地">${SCENIC_VENUES.map(button).join('')}</div>
    <h3>經典場地</h3>
    <div class="venue-grid" role="group" aria-label="經典場地">${CLASSIC_VENUES.map(button).join('')}</div>
    <h3>競技場卡</h3>
    <div class="venue-grid venue-stadiums" role="group" aria-label="競技場卡">${STADIUM_VENUES.map(button).join('')}</div>
  </section>`;
}

// Court emblems share the same 40-unit grid and stroke weight.
const emblems = {
  fjord: 'M20 3V37 M5 11 35 29 M5 29 35 11 M14 7 20 13 26 7 M14 33 20 27 26 33 M5 18 12 15 11 8 M29 32 28 25 35 22 M11 32 12 25 5 22 M35 18 28 15 29 8',
  forge: 'M5 36 15 17H25L35 36Z M10 27 17 24 21 28 24 21 31 29 M18 12 12 6 M22 12 28 6 M20 7V2 M4 12H9 M31 12H36',
  festival: 'M13 6H27V10H13Z M13 28H27V32H13Z M13 10C4 12 4 26 13 28 M27 10C36 12 36 26 27 28 M18 10Q11 19 18 28 M22 10Q29 19 22 28 M20 1V6 M17 32V37 M20 32V39 M23 32V37',
  skyport: 'M5 16Q8 5 22 6Q35 6 38 16Q35 26 22 26Q8 25 5 16Z M5 16H38 M5 16 2 9 9 10 M5 16 2 23 9 22 M20 6Q10 16 20 26 M26 6Q33 16 26 26 M16 26 19 33H27L30 25',
  prism: 'M20 3 30 14 26 31 20 37 14 31 10 14Z M10 14H30 M20 3V37 M10 20 3 16 7 30 15 34 M30 20 37 16 33 30 25 34',
  training: 'M33 20A13 13 0 1 1 20 7 M27 20A7 7 0 1 1 20 13 M20 20 35 5 M28 12V6L33 2V8H39L34 12Z M12 31 8 37 M28 31 32 37',
  plains: 'M12 36H28L24 18H16Z M20 17 6 8 3 14 20 17 29 3 23 1 20 17 34 26 37 20 20 17 11 31 17 33Z',
  plaza: 'M4 34H36 M8 30H32 M7 21Q20 35 33 21Z M20 20V11 M12 18Q7 6 16 12 M28 18Q33 6 24 12 M20 3 23 7 20 11 17 7Z',
  antiquity: 'M4 34V10L20 4 36 10V34Z M4 14H36 M7 33V24A3 3 0 0 1 13 24V33 M17 33V23A3 3 0 0 1 23 23V33 M27 33V24A3 3 0 0 1 33 24V33',
  barrier: 'M20 3 35 11V29L20 37 5 29V11Z M20 3 25 15 35 20 25 25 20 37 15 25 5 20 15 15Z M5 11 35 29 M35 11 5 29',
  shore: 'M4 28Q8 24 12 28T20 28 28 28 36 28 M4 35Q8 31 12 35T20 35 28 35 36 35 M14 25 17 13H23L26 25 M14 13H26V7L20 3 14 7Z M4 6 9 8 M4 14 9 12 M36 6 31 8 M36 14 31 12',
  trail: 'M2 32 17 6 31 32Z M10 19 16 16 21 20 23 17 M23 16 28 10 38 32H31',
  forest: 'M20 35V13 M20 31Q5 30 6 20Q19 20 20 31 M20 31Q35 30 34 20Q21 20 20 31 M20 18Q6 15 13 5L20 10 27 5Q34 15 20 18Z',
  city: 'M4 34H36V19H27V12L20 4 13 12V19H4Z M13 19V34 M27 19V34 M17 34V27Q20 21 23 27V34 M17 16H23 M20 4V1',
  station: 'M10 6H30Q33 6 33 10V25Q33 29 29 29H11Q7 29 7 25V10Q7 6 10 6Z M7 19H33 M20 6V19 M11 24H14 M26 24H29 M13 29 6 37 M27 29 34 37 M10 34H30',
  arcade: 'M14 11H26Q32 11 34 19L37 30Q35 36 29 31L25 27H15L11 31Q5 36 3 30L6 19Q8 11 14 11Z M10 19H18 M14 15V23 M25 21H26 M29 17H30 M20 11V5',
  crater: 'M20 3 28 15 20 28 12 15Z M9 13A14 10 0 1 0 31 13 M5 19 12 34H28L35 19 M20 3V28',
  nursery: 'M4 35V19H20V35Z M20 35V19H36V35Z M10 18 20 4 30 18Z M12 25V29 M26 25H30V29H26Z',
  temple: 'M4 13 20 4 36 13Z M6 16H34 M9 16V26 M16 16V27 M24 16V27 M31 16V26 M3 29Q8 25 12 29T20 29 28 29 37 29 M3 35Q8 31 12 35T20 35 28 35 37 35'
};

export function venueMark(venue) {
  if (!venue.scene) return '';
  const mark = `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${emblems[venue.id]}"/></svg>`;
  return `<div class="venue-marks" aria-hidden="true">${mark}${mark}</div>`;
}
