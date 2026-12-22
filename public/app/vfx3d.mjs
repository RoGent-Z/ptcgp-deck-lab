// Pocket Lab Pure Procedural Three.js 3D VFX Prop & Particle Engine
// Renders sculpted low-poly/voxel/pixel-edged 3D VFX models + crisp 3D cube/shard
// particles directly inside Battlefield3DModels' shared WebGL context (ZERO extra
// WebGL contexts, ZERO PNG bitmap stickers, ZERO drawImage, ZERO assets/vfx).

const GROUND_ORIGIN_ARCHETYPES = new Set([
  'quake', 'surf_wave', 'stomp', 'sludge_wave', 'vine_slam', 'rollout', 'rockfall'
]);

const SKY_ORIGIN_ARCHETYPES = new Set([
  'sky_dive', 'thunder_sky', 'meteor', 'draco_meteor', 'star_rain', 'judgment',
  'moon_beam', 'feather_dart', 'sun_flare'
]);

const TYPE_PALETTES = {
  grass:     ['#22c55e', '#86efac', '#fef08a', '#14532d'],
  fire:      ['#f97316', '#fbbf24', '#fef9c3', '#7f1d1d'],
  water:     ['#0ea5e9', '#7dd3fc', '#f0f9ff', '#0c4a6e'],
  lightning: ['#eab308', '#fde047', '#fefce8', '#0f172a'],
  psychic:   ['#a855f7', '#e879f9', '#fae8ff', '#3b0764'],
  fairy:     ['#f472b6', '#fbcfe8', '#fef9c3', '#831843'],
  fighting:  ['#ea580c', '#fdba74', '#fef3c7', '#431407'],
  darkness:  ['#7c3aed', '#c084fc', '#f3e8ff', '#1e1b4b'],
  metal:     ['#94a3b8', '#e2e8f0', '#fbbf24', '#1e293b'],
  dragon:    ['#0284c7', '#f59e0b', '#fef08a', '#172554'],
  colorless: ['#cbd5e1', '#f8fafc', '#fde047', '#1e293b']
};

const AURA_DEFAULT_PALETTES = {
  shield_ring:   ['#38bdf8', '#bae6fd', '#ffffff', '#0c4a6e'],
  thorn_sparks:  ['#ef4444', '#fca5a5', '#fef08a', '#7f1d1d'],
  leaf_motes:    ['#22c55e', '#86efac', '#fef08a', '#14532d'],
  toxic_mist:    ['#a855f7', '#d8b4fe', '#4ade80', '#2e1065'],
  shadow_runes:  ['#7c3aed', '#c084fc', '#f3e8ff', '#0f172a'],
  magnet_arcs:   ['#eab308', '#38bdf8', '#fef9c3', '#0f172a'],
  frost_halo:    ['#38bdf8', '#e0f2fe', '#ffffff', '#1e3a8a'],
  flame_embers:  ['#f97316', '#fde047', '#fff7ed', '#7f1d1d'],
  water_drops:   ['#0ea5e9', '#7dd3fc', '#f0f9ff', '#0c4a6e'],
  psy_orbit:     ['#e879f9', '#a855f7', '#fae8ff', '#3b0764'],
  gold_aura:     ['#eab308', '#fde047', '#ffffff', '#78350f'],
  wind_swirl:    ['#94a3b8', '#e0f2fe', '#ffffff', '#334155'],
  dragon_scales: ['#0284c7', '#fbbf24', '#fef08a', '#172554'],
  fairy_glint:   ['#f472b6', '#fbcfe8', '#fef9c3', '#831843']
};

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function easeInCubic(t) {
  const x = clamp(t, 0, 1);
  return x * x * x;
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normType(t) {
  const k = String(t || 'colorless').toLowerCase().trim();
  if (k === 'electric') return 'lightning';
  if (k === 'dark' || k === 'ghost') return 'darkness';
  if (k === 'steel') return 'metal';
  if (k === 'rock' || k === 'ground' || k === 'fight') return 'fighting';
  if (k === 'bug' || k === 'plant') return 'grass';
  if (k === 'ice') return 'water';
  return TYPE_PALETTES[k] ? k : 'colorless';
}

function resolvePalette(spec, element) {
  if (spec && Array.isArray(spec.palette) && spec.palette.length >= 4) return spec.palette;
  return TYPE_PALETTES[normType(element)] || TYPE_PALETTES.colorless;
}

function resolveReaction(atkType, targetType, arch) {
  const a = normType(atkType);
  const d = normType(targetType);
  if ((arch === 'frost_shard' || arch === 'blizzard') && (d === 'dragon' || d === 'grass')) return 'ice_shatter';
  if (a === 'fire' && d === 'grass') return 'char_ash';
  if (a === 'water' && d === 'fire') return 'steam_burst';
  if (a === 'lightning' && d === 'water') return 'conduct_arc';
  if (a === 'grass' && (d === 'water' || d === 'fighting')) return 'vital_bloom';
  if (a === 'fighting' && (d === 'darkness' || d === 'colorless' || d === 'lightning')) return 'heavy_crater';
  if ((a === 'psychic' || a === 'fairy') && (d === 'fighting' || d === 'dragon')) return 'ward_prism';
  if (a === 'darkness' && d === 'psychic') return 'void_wisp';
  if (a === 'metal' && (d === 'fairy' || d === 'water')) return 'steel_glint';
  return null;
}

function nowDefault() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

// ---------------------------------------------------------------------------
// Shared Procedural 3D Geometry Factory (Zero PNGs, Zero Leaks)
// ---------------------------------------------------------------------------

function buildGeometryBank(THREE) {
  const bank = {};
  bank.box = new THREE.BoxGeometry(1, 1, 1);
  bank.octa = new THREE.OctahedronGeometry(1, 0);
  bank.icosa = new THREE.IcosahedronGeometry(1, 0);
  bank.dodeca = new THREE.DodecahedronGeometry(1, 0);
  bank.sphere = new THREE.IcosahedronGeometry(1, 1);
  bank.cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  bank.coin = new THREE.CylinderGeometry(1, 1, 0.28, 12);
  bank.cone = new THREE.ConeGeometry(1, 1, 6);
  bank.torus = new THREE.TorusGeometry(1, 0.11, 6, 18);
  bank.torusThin = new THREE.TorusGeometry(1, 0.042, 5, 22);
  bank.thinRing = new THREE.TorusGeometry(1, 0.026, 4, 24);
  bank.hexRing = new THREE.TorusGeometry(1, 0.068, 4, 6);
  bank.octRing = new THREE.TorusGeometry(1, 0.045, 4, 8);
  bank.scorchRing = new THREE.RingGeometry(0.56, 1.0, 14);

  // Sculpted organic teardrop for flame tongues, fire connectors & ember lobs
  const tearPts = [
    new THREE.Vector2(0.001, -0.82),
    new THREE.Vector2(0.42, -0.70),
    new THREE.Vector2(0.68, -0.36),
    new THREE.Vector2(0.62, 0.04),
    new THREE.Vector2(0.40, 0.44),
    new THREE.Vector2(0.16, 0.78),
    new THREE.Vector2(0.001, 1.08)
  ];
  bank.teardrop = new THREE.LatheGeometry(tearPts, 8);

  // Sculpted curved tapered V-arch jaw ridge (replaces flat rectangular jaw bars)
  const jawArch = new THREE.Shape();
  jawArch.moveTo(-1.04, -0.14);
  jawArch.quadraticCurveTo(-0.48, 0.30, 0, 0.40);
  jawArch.quadraticCurveTo(0.48, 0.30, 1.04, -0.14);
  jawArch.quadraticCurveTo(0.46, 0.12, 0, 0.20);
  jawArch.quadraticCurveTo(-0.46, 0.12, -1.04, -0.14);
  bank.jawArch = new THREE.ExtrudeGeometry(jawArch, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 8
  });
  bank.jawArch.center();

  // Tapered curved fang blade for bite/fang/poison_fang
  const fang = new THREE.Shape();
  fang.moveTo(-0.32, 0.62);
  fang.quadraticCurveTo(0, 0.76, 0.32, 0.62);
  fang.quadraticCurveTo(0.22, -0.08, 0.0, -0.86);
  fang.quadraticCurveTo(-0.22, -0.08, -0.32, 0.62);
  bank.fang = new THREE.ExtrudeGeometry(fang, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1,
    curveSegments: 6
  });
  bank.fang.center();

  // Beveled crescent blade (slashes, claws, leaf blade, crescent moon)
  const crescent = new THREE.Shape();
  crescent.absarc(0, 0, 1.0, -Math.PI * 0.44, Math.PI * 0.44, false);
  crescent.quadraticCurveTo(0.45, 0, Math.cos(-Math.PI * 0.44), Math.sin(-Math.PI * 0.44));
  bank.crescent = new THREE.ExtrudeGeometry(crescent, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
    curveSegments: 10
  });
  bank.crescent.center();

  // 4-blade ninja shuriken / star
  const shur = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 1.0 : 0.30;
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shur.moveTo(x, y);
    else shur.lineTo(x, y);
  }
  shur.closePath();
  bank.star4 = new THREE.ExtrudeGeometry(shur, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1
  });
  bank.star4.center();

  // 5-point extruded star
  const star5 = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 1.0 : 0.44;
    const a = (i / 10) * Math.PI * 2 - Math.PI * 0.5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) star5.moveTo(x, y);
    else star5.lineTo(x, y);
  }
  star5.closePath();
  bank.star5 = new THREE.ExtrudeGeometry(star5, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.03,
    bevelSegments: 1
  });
  bank.star5.center();

  // 8-tooth notched steel gear wheel
  const gear = new THREE.Shape();
  const teeth = 8;
  for (let i = 0; i < teeth * 4; i++) {
    const slot = i % 4;
    const r = slot === 1 || slot === 2 ? 1.0 : 0.72;
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) gear.moveTo(x, y);
    else gear.lineTo(x, y);
  }
  gear.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.34, 0, Math.PI * 2, true);
  gear.holes.push(hole);
  bank.gear = new THREE.ExtrudeGeometry(gear, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.02,
    bevelSegments: 1
  });
  bank.gear.center();

  // Faceted pixel heart
  const heart = new THREE.Shape();
  heart.moveTo(0, -0.78);
  heart.lineTo(0.82, 0.05);
  heart.lineTo(0.82, 0.48);
  heart.lineTo(0.42, 0.80);
  heart.lineTo(0, 0.46);
  heart.lineTo(-0.42, 0.80);
  heart.lineTo(-0.82, 0.48);
  heart.lineTo(-0.82, 0.05);
  heart.closePath();
  bank.heart = new THREE.ExtrudeGeometry(heart, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 1
  });
  bank.heart.center();

  // Tapered diamond rift / leaf / feather blade
  const leaf = new THREE.Shape();
  leaf.moveTo(-1.0, 0);
  leaf.quadraticCurveTo(0, 0.52, 1.0, 0);
  leaf.quadraticCurveTo(0, -0.52, -1.0, 0);
  bank.leaf = new THREE.ExtrudeGeometry(leaf, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 6
  });
  bank.leaf.center();

  // Cached crisp ink EdgesGeometry for low-poly voxel comic silhouettes
  bank.edges = {
    box: new THREE.EdgesGeometry(bank.box),
    octa: new THREE.EdgesGeometry(bank.octa),
    icosa: new THREE.EdgesGeometry(bank.icosa),
    dodeca: new THREE.EdgesGeometry(bank.dodeca),
    crescent: new THREE.EdgesGeometry(bank.crescent, 28),
    star4: new THREE.EdgesGeometry(bank.star4, 28),
    gear: new THREE.EdgesGeometry(bank.gear, 28),
    leaf: new THREE.EdgesGeometry(bank.leaf, 32)
  };

  bank.dispose = () => {
    for (const [k, v] of Object.entries(bank)) {
      if (k === 'edges' || k === 'dispose') continue;
      v?.dispose?.();
    }
    for (const v of Object.values(bank.edges)) v?.dispose?.();
  };
  return bank;
}

// ---------------------------------------------------------------------------
// Controller Factory
// ---------------------------------------------------------------------------

export function createVfx3d(THREE, opts = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-640, 640, 360, -360, -1200, 1200);
  camera.position.set(0, 0, 600);
  camera.lookAt(0, 0, 0);

  // Clean stadium directional lighting so sculpted 3D VFX props have crisp facets
  const hemi = new THREE.HemisphereLight('#ffffff', '#334155', 1.25);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffffff', 1.45);
  key.position.set(220, 360, 420);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#e0f2fe', 0.65);
  rim.position.set(-240, -140, 260);
  scene.add(rim);

  const geo = buildGeometryBank(THREE);
  const activeFx = [];
  const passiveGroup = new THREE.Group();
  scene.add(passiveGroup);
  const passiveNodes = new Map(); // key -> { key, spec, root, matList, update(tSec, sx, sy, w, h, lift) }
  // Venue-reactive ambient court-rim motes (<= 12, strictly along perimeter edges, zero per-frame allocs!)
  const VENUE_AMBIENT_PRESETS = {
    nature: {
      mode: 'leaves',
      colors: ['#16a34a', '#4ade80', '#fde047', '#38bdf8'],
      pulseCols: ['#22c55e', '#fde047', '#86efac']
    },
    cavern: {
      mode: 'embers',
      colors: ['#ea580c', '#dc2626', '#fbbf24', '#38bdf8'],
      pulseCols: ['#f97316', '#fde047', '#38bdf8']
    },
    aquatic: {
      mode: 'spray',
      colors: ['#0284c7', '#38bdf8', '#bae6fd', '#64748b'],
      pulseCols: ['#0ea5e9', '#bae6fd', '#38bdf8']
    },
    arcane: {
      mode: 'arcane',
      colors: ['#7c3aed', '#c084fc', '#38bdf8', '#f59e0b'],
      pulseCols: ['#a855f7', '#38bdf8', '#fde047']
    },
    swiss: {
      mode: 'swiss',
      colors: ['#d62828', '#eab308', '#f8fafc', '#94a3b8'],
      pulseCols: ['#d62828', '#fde047', '#f8fafc']
    }
  };

  function resolveVenuePresetKey(theme) {
    const raw = typeof theme === 'string'
      ? theme
      : String(theme?.id || theme?.theme || theme?.slug || theme?.name || '');
    const k = raw.toLowerCase().trim();
    if (!k || k === 'swiss' || k === 'default' || k === 'arena' || k === 'training' || k === 'plaza') return 'swiss';
    if (/(trail|park|forest|meadow|garden|grove|jungle|verdant|grass|woods|leaf|plains|nursery)/.test(k)) return 'nature';
    if (/(crater|cave|rainbow|prism|volcano|magma|cavern|lava|forge|fire|crystal|ember|mountain)/.test(k)) return 'cavern';
    if (/(ocean|beach|shore|sea|lake|glacier|snow|ice|water|harbor|coast|arctic|river)/.test(k)) return 'aquatic';
    if (/(ruin|temple|tower|antiquity|barrier|arcade|station|nebula|space|night|dusk|city|cyber|psychic|dark|shadow|moon|star)/.test(k)) return 'arcane';
    return 'swiss';
  }

  const ambientGroup = new THREE.Group();
  const ambientMt = makeMatsTracker();
  const ambientMotes = [];
  let currentVenueKey = 'swiss';
  const ambientCols = VENUE_AMBIENT_PRESETS.swiss.colors;
  for (let i = 0; i < 12; i++) {
    const col = ambientCols[i % ambientCols.length];
    const m = new THREE.Mesh(
      i % 2 === 0 ? geo.octa : geo.box,
      ambientMt.basic(col, { opacity: 0.36 + (i % 3) * 0.08, depthWrite: false })
    );
    const sz = 4.2 + (i % 3) * 1.7;
    m.scale.set(sz, sz, sz);
    ambientGroup.add(m);
    ambientMotes.push({
      mesh: m,
      idx: i,
      baseSz: sz,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      side: i % 2 === 0 ? -1 : 1,
      bandX: 0.40 + (i % 4) * 0.025,
      phase: (i / 12) * Math.PI * 2,
      spd: 0.28 + (i % 4) * 0.07,
      baseY: ((i / 11) - 0.5) * 0.78
    });
  }
  scene.add(ambientGroup);

  // Pre-allocated zero-allocation pools for Low-HP crimson rings & Tool warm amber filament glints
  const LOW_HP_POOL_SIZE = 8;
  const lowHpGroup = new THREE.Group();
  const lowHpMt = makeMatsTracker();
  const lowHpPool = [];
  for (let i = 0; i < LOW_HP_POOL_SIZE; i++) {
    const grp = new THREE.Group();
    const rimMat = lowHpMt.basic('#0f172a', { opacity: 0.48, depthWrite: false });
    const ringMat = lowHpMt.basic('#dc2626', { opacity: 0.80, depthWrite: false });
    const rim = new THREE.Mesh(geo.thinRing, rimMat);
    const ring = new THREE.Mesh(geo.thinRing, ringMat);
    rim.rotation.x = Math.PI * 0.42;
    ring.rotation.x = Math.PI * 0.42;
    grp.add(rim, ring);
    grp.visible = false;
    lowHpGroup.add(grp);
    lowHpPool.push({ grp, rim, ring, rimMat, ringMat, data: null });
  }
  lowHpGroup.visible = false;
  scene.add(lowHpGroup);
  let lowHpActiveCount = 0;

  const TOOL_GLINT_POOL_SIZE = 8;
  const toolGlintGroup = new THREE.Group();
  const toolGlintMt = makeMatsTracker();
  const toolGlintPool = [];
  for (let i = 0; i < TOOL_GLINT_POOL_SIZE; i++) {
    const grp = new THREE.Group();
    const rimMat = toolGlintMt.basic('#78350f', { opacity: 0.52, depthWrite: false });
    const ringMat = toolGlintMt.basic('#f59e0b', { opacity: 0.84, depthWrite: false });
    const sparkMat = toolGlintMt.basic('#fde047', { opacity: 0.94, depthWrite: false });
    const rim = new THREE.Mesh(geo.thinRing, rimMat);
    const ring = new THREE.Mesh(geo.thinRing, ringMat);
    const spark = new THREE.Mesh(geo.octa, sparkMat);
    rim.rotation.x = Math.PI * 0.42;
    ring.rotation.x = Math.PI * 0.42;
    grp.add(rim, ring, spark);
    grp.visible = false;
    toolGlintGroup.add(grp);
    toolGlintPool.push({ grp, rim, ring, spark, rimMat, ringMat, sparkMat, data: null });
  }
  toolGlintGroup.visible = false;
  scene.add(toolGlintGroup);
  let toolGlintActiveCount = 0;

  let ambientEnabled = true;
  let lastCamW = 0;
  let lastCamH = 0;
  let fxSeq = 1;
  let disposed = false;

  // Helpers that register every allocated material for deterministic GPU cleanup
  function makeMatsTracker() {
    const mats = [];
    const lit = (color, extra = {}) => {
      const m = new THREE.MeshStandardMaterial({
        color,
        roughness: extra.roughness ?? 0.38,
        metalness: extra.metalness ?? 0.16,
        emissive: extra.emissive ?? color,
        emissiveIntensity: extra.emissiveIntensity ?? 0.28,
        flatShading: true,
        transparent: extra.transparent ?? true,
        opacity: extra.opacity ?? 1,
        depthWrite: extra.depthWrite ?? true,
        side: extra.side ?? (extra.doubleSide ? THREE.DoubleSide : THREE.FrontSide)
      });
      mats.push(m);
      return m;
    };
    const basic = (color, extra = {}) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        transparent: extra.transparent ?? true,
        opacity: extra.opacity ?? 1,
        wireframe: Boolean(extra.wireframe),
        side: extra.side ?? (extra.doubleSide ? THREE.DoubleSide : THREE.FrontSide),
        depthWrite: extra.depthWrite ?? true
      });
      mats.push(m);
      return m;
    };
    const lineMat = (color, opacity = 0.85) => {
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      mats.push(m);
      return m;
    };
    const disposeAll = () => {
      for (const m of mats) m.dispose?.();
      mats.length = 0;
    };
    return { mats, lit, basic, lineMat, disposeAll };
  }

  function addOutlinedMesh(parent, geometry, mat, edgeKey, edgeColor, mt, edgeOpacity = 0.82) {
    const mesh = new THREE.Mesh(geometry, mat);
    if (edgeKey && geo.edges[edgeKey]) {
      const edge = new THREE.LineSegments(geo.edges[edgeKey], mt.lineMat(edgeColor, edgeOpacity));
      mesh.add(edge);
    }
    parent.add(mesh);
    return mesh;
  }

  // Clean inverted-hull outer silhouette rim (zero interior wireframe criss-cross on stacked puffs!)
  function addSilhouetteMesh(parent, geometry, mat, rimColor, mt, rimScale = 1.15, rimOpacity = 0.86) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.renderOrder = 2;
    const hull = new THREE.Mesh(
      geometry,
      mt.basic(rimColor, { side: THREE.BackSide, opacity: rimOpacity, depthWrite: false })
    );
    hull.scale.setScalar(rimScale);
    hull.renderOrder = 1;
    mesh.add(hull);
    parent.add(mesh);
    return mesh;
  }

  function setFade(mt, alpha) {
    const a = clamp(alpha, 0, 1);
    for (const m of mt.mats) {
      if (m.userData?.baseOpacity === undefined) m.userData = { ...m.userData, baseOpacity: m.opacity };
      m.opacity = m.userData.baseOpacity * a;
    }
  }

  function makeParticleCloud(parent, count, gType, pal, rng, mt, optsP = {}) {
    const particles = [];
    for (let i = 0; i < count; i++) {
      const col = i % 3 === 0 ? pal[2] : (i % 3 === 1 ? pal[0] : pal[1]);
      const mat = mt.lit(col, { emissiveIntensity: 0.45, opacity: optsP.opacity ?? 0.96 });
      const mesh = new THREE.Mesh(geo[gType] || geo.box, mat);
      const sz = (optsP.minSize ?? 5) + rng() * (optsP.maxSize ?? 8);
      mesh.scale.set(sz, sz * (optsP.elongateY ?? 1), sz);
      mesh.visible = false;
      parent.add(mesh);
      const a = rng() * Math.PI * 2;
      const spd = (optsP.minSpd ?? 55) + rng() * (optsP.maxSpd ?? 115);
      particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd * (optsP.yMul ?? 0.85) + (optsP.upBias ?? 25),
        vz: (rng() - 0.5) * 90,
        spinX: (rng() - 0.5) * 14,
        spinY: (rng() - 0.5) * 14,
        delay: rng() * (optsP.maxDelay ?? 0.14),
        sz,
        gravity: optsP.gravity ?? -190
      });
    }
    return {
      particles,
      update(originX, originY, originZ, it, sc) {
        for (const p of particles) {
          const pt = clamp((it - p.delay) / Math.max(0.2, 1 - p.delay), 0, 1);
          if (pt <= 0 || pt >= 1) { p.mesh.visible = false; continue; }
          p.mesh.visible = true;
          p.mesh.position.set(
            originX + p.vx * pt * sc,
            originY + p.vy * pt * sc + 0.5 * p.gravity * pt * pt * sc,
            originZ + p.vz * pt
          );
          p.mesh.rotation.x = pt * p.spinX;
          p.mesh.rotation.y = pt * p.spinY;
          const s = p.sz * (1 - pt * 0.65) * sc;
          p.mesh.scale.set(s, s, s);
        }
      }
    };
  }

  function resolveSlot(slotCoordsMap, ref, fallback) {
    if (slotCoordsMap && ref) {
      const kRole = ref.role ? `${ref.side}:${ref.role}` : '';
      const kSlot = Number.isFinite(ref.side) && Number.isFinite(ref.slot) ? `${ref.side}:${ref.slot}` : '';
      const found = (kRole && slotCoordsMap.get ? slotCoordsMap.get(kRole) : slotCoordsMap[kRole])
        || (kSlot && slotCoordsMap.get ? slotCoordsMap.get(kSlot) : slotCoordsMap[kSlot]);
      if (found && found.valid) {
        const hasLiveBody = Number(found.bodyHeightPx) > 0 || Number.isFinite(found.headTopY);
        return {
          x: found.screenX,
          y: found.screenY,
          w: found.widthPx || fallback.w || 96,
          h: found.heightPx || fallback.h || 132,
          bodyWidthPx: Number(found.bodyWidthPx) || Number(fallback.bodyWidthPx) || 0,
          bodyHeightPx: Number(found.bodyHeightPx) || Number(fallback.bodyHeightPx) || 0,
          fullWidthPx: Number(found.fullWidthPx) || Number(fallback.fullWidthPx) || 0,
          fullHeightPx: Number(found.fullHeightPx) || Number(fallback.fullHeightPx) || 0,
          headTopY: Number.isFinite(found.headTopY) ? found.headTopY : fallback.headTopY,
          feetY: Number.isFinite(found.feetY) ? found.feetY : fallback.feetY,
          radiusPx: Number(found.radiusPx) || Number(fallback.radiusPx) || 0,
          mouthOffsetX: Number.isFinite(found.mouthOffsetX) ? found.mouthOffsetX : (fallback.mouthOffsetX || 0),
          mouthOffsetY: Number.isFinite(found.mouthOffsetY) ? found.mouthOffsetY : (fallback.mouthOffsetY || 0),
          aspect: Number(found.aspect) || Number(fallback.aspect) || 0,
          liftPx: Number(found.liftPx) || 0,
          isFlying: Boolean(found.isFlying),
          effectiveHeightM: Number(found.effectiveHeightM) || Number(found.heightM) || Number(fallback.effectiveHeightM) || 0,
          _includesLift: hasLiveBody
        };
      }
    }
    return fallback;
  }

  function computeModelFit(slot, tCtxFallback = {}, vpScale = 1) {
    const bodyW = Number(slot?.bodyWidthPx) || Number(tCtxFallback?.bodyWidthPx) || Number(slot?.w) || Number(tCtxFallback?.widthPx) || 76;
    const bodyH = Number(slot?.bodyHeightPx) || Number(tCtxFallback?.bodyHeightPx) || Number(slot?.h) || Number(tCtxFallback?.heightPx) || 88;
    const fullW = Math.max(bodyW, Number(slot?.fullWidthPx) || Number(tCtxFallback?.fullWidthPx) || bodyW);
    const fullH = Math.max(bodyH, Number(slot?.fullHeightPx) || Number(tCtxFallback?.fullHeightPx) || bodyH);
    const rad = Number(slot?.radiusPx) || Number(tCtxFallback?.radiusPx) || Math.max(12, Math.max(bodyW, bodyH) * 0.5);
    const aspect = clamp(Number(slot?.aspect) || Number(tCtxFallback?.aspect) || (bodyW / Math.max(1, bodyH)), 0.42, 2.25);
    const alreadyLifted = Boolean(slot?._includesLift || slot?._lifted);
    const isFlying = Boolean(slot?.isFlying ?? tCtxFallback?.isFlying);
    const rawLift = Number(slot?.liftPx) || Number(tCtxFallback?.flyingLiftPx) || (isFlying ? 28 * vpScale : 0);
    const liftApplied = alreadyLifted ? 0 : rawLift;
    const centerY = (Number(slot?.y) || 0) - liftApplied;
    const feetY = Number.isFinite(slot?.feetY) ? slot.feetY
      : (Number.isFinite(tCtxFallback?.feetY) ? tCtxFallback.feetY : (centerY + bodyH * 0.5 + rawLift));
    const headTopY = Number.isFinite(slot?.headTopY) ? slot.headTopY
      : (Number.isFinite(tCtxFallback?.headTopY) ? tCtxFallback.headTopY : (centerY - bodyH * 0.5));
    const mouthOffX = Number.isFinite(slot?.mouthOffsetX) ? slot.mouthOffsetX : (Number(tCtxFallback?.mouthOffsetX) || 0);
    const mouthOffY = Number.isFinite(slot?.mouthOffsetY) ? slot.mouthOffsetY
      : (Number.isFinite(tCtxFallback?.mouthOffsetY) ? tCtxFallback.mouthOffsetY : -bodyH * 0.14);
    const sc = clamp(rad / 46, 0.42 * vpScale, 1.54 * vpScale);
    const rx = clamp(bodyW * 0.56, 14 * vpScale, 78 * vpScale);
    const ry = clamp(bodyH * 0.56, 14 * vpScale, 82 * vpScale);
    const footRx = clamp(fullW * 0.46, 18 * vpScale, 68 * vpScale);
    return {
      bodyW, bodyH, fullW, fullH, rad, aspect, rx, ry, footRx, sc,
      x: Number(slot?.x) || 0,
      centerY,
      feetY,
      headTopY,
      mouthX: (Number(slot?.x) || 0) + mouthOffX,
      mouthY: centerY + mouthOffY,
      liftApplied,
      rawLift,
      isWide: aspect > 1.28,
      isTall: aspect < 0.72
    };
  }

  // Converts CSS screen coord (origin top-left, +Y down) into ortho world coord (origin center, +Y up)
  function toWorld(sx, sy, width, height, z = 0) {
    return { x: sx - width * 0.5, y: height * 0.5 - sy, z };
  }

  // -------------------------------------------------------------------------
  // Attack FX Builders (14 Sculpted 3D Prop Families covering ALL 93 archetypes!)
  // -------------------------------------------------------------------------

  function buildAttackNode(ev, srcRaw, dstRaw, targetCtx = {}, moveSpec = null, animScale = 1, startMs = null) {
    const start = startMs ?? nowDefault();
    const dmg = Math.max(0, Number(ev?.damage) || 0);
    const isKo = Boolean(ev?.isKo || targetCtx?.isKo);
    const element = normType(ev?.energyType || moveSpec?.type || 'colorless');
    const spec = moveSpec && moveSpec.archetype ? moveSpec : {
      archetype: 'volley',
      palette: TYPE_PALETTES[element] || TYPE_PALETTES.colorless,
      durationMul: 1,
      seed: hashStr(`${ev?.moveName || ev?.name || ''}|${element}`)
    };
    const arch = String(spec.archetype || 'volley');
    const pal = resolvePalette(spec, element);
    // Keep lightning crisp navy instead of muddy brown across all archetypes
    if ((element === 'lightning' || arch === 'bolt' || arch === 'thunder_sky' || arch === 'chain_arc') && pal[3]?.toLowerCase() === '#422006') {
      pal[3] = '#0f172a';
    }
    const seed = (spec.seed >>> 0) || hashStr(ev?.moveName || arch);
    const rng = mulberry32(seed);

    const tCtx = {
      heightM: Number(targetCtx?.heightM) || 1.2,
      effectiveHeightM: Number(targetCtx?.effectiveHeightM) || Number(targetCtx?.heightM) || 1.2,
      widthPx: Number(targetCtx?.widthPx || dstRaw?.w) || 96,
      heightPx: Number(targetCtx?.heightPx || dstRaw?.h) || 132,
      bodyWidthPx: Number(targetCtx?.bodyWidthPx || dstRaw?.bodyWidthPx) || 0,
      bodyHeightPx: Number(targetCtx?.bodyHeightPx || dstRaw?.bodyHeightPx) || 0,
      fullWidthPx: Number(targetCtx?.fullWidthPx || dstRaw?.fullWidthPx) || 0,
      fullHeightPx: Number(targetCtx?.fullHeightPx || dstRaw?.fullHeightPx) || 0,
      headTopY: Number.isFinite(targetCtx?.headTopY) ? targetCtx.headTopY : dstRaw?.headTopY,
      feetY: Number.isFinite(targetCtx?.feetY) ? targetCtx.feetY : dstRaw?.feetY,
      radiusPx: Number(targetCtx?.radiusPx || dstRaw?.radiusPx) || 0,
      aspect: Number(targetCtx?.aspect || dstRaw?.aspect) || 0,
      isFlying: Boolean(targetCtx?.isFlying),
      flyingLiftPx: Number(targetCtx?.flyingLiftPx) || 0,
      targetType: normType(targetCtx?.targetType || 'colorless'),
      isWeakness: Boolean(targetCtx?.isWeakness || ev?.isWeakness),
      isResist: Boolean(targetCtx?.isResist || ev?.isResist),
      isShielded: Boolean(targetCtx?.isShielded || ev?.isShielded),
      isBench: Boolean(targetCtx?.isBench || ev?.isBench),
      isEx: Boolean(targetCtx?.isEx || ev?.isEx),
      isMega: Boolean(targetCtx?.isMega || ev?.isMega),
      isKo
    };

    const hM = Math.max(0.10, tCtx.effectiveHeightM || tCtx.heightM);
    const liveInitRad = tCtx.radiusPx || (Math.max(tCtx.bodyWidthPx, tCtx.bodyHeightPx) * 0.5);
    const enemySizeMul = liveInitRad > 0
      ? clamp(liveInitRad / 46, 0.42, 1.48)
      : (hM < 0.45 ? 0.52 : (hM < 0.7 ? 0.72 : (hM > 2.2 || tCtx.isMega ? 1.32 : (hM > 1.6 ? 1.12 : 1.0))));
    const dmgMul = clamp(0.88 + Math.min(200, dmg) / 240, 0.88, 1.28);
    const sc = clamp(enemySizeMul * dmgMul + (isKo ? 0.08 : 0) + (tCtx.isEx ? 0.05 : 0), 0.42, 1.56);

    const baseMs = Math.max(820, Math.min(1820, (960 + dmg * 4.5) * (spec.durationMul || 1) * (isKo ? 1.12 : 1)));
    const duration = Math.round(baseMs * clamp(animScale || 1, 0.2, 3));
    const impactFrac = SKY_ORIGIN_ARCHETYPES.has(arch) ? 0.34 : (arch.includes('beam') ? 0.24 : 0.30);
    const reaction = resolveReaction(element, tCtx.targetType, arch);

    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const props = {};

    // Primary prop assembly per archetype family
    let family = 'projectile';
    if (arch === 'slam' || arch === 'stomp') family = 'hammer';
    else if (arch === 'beam' || arch === 'hyperbeam' || arch === 'steel_beam' || arch === 'psy_beam' || arch === 'dragon_breath' || arch === 'water_jet' || arch === 'cannon' || arch === 'flame_wave') family = 'beam';
    else if (arch === 'slash' || arch === 'cross_slash' || arch === 'claw' || arch === 'shadow_claw' || arch === 'dragon_claw' || arch === 'metal_claw' || arch === 'leaf_blade' || arch === 'scratch' || arch === 'blade_storm' || arch === 'petal_storm') family = 'blade';
    else if (arch === 'bite' || arch === 'fang' || arch === 'poison_fang' || arch === 'peck' || arch === 'lick') family = 'jaw';
    else if (arch === 'drill' || arch === 'horn' || arch === 'lance' || arch === 'pierce' || arch === 'rollout' || arch === 'shield_bash' || arch === 'tackle' || arch === 'retreat_dash' || arch === 'tail_whip' || arch === 'whip' || arch === 'vine_slam') family = 'pierce';
    else if (arch === 'punch' || arch === 'uppercut' || arch === 'kick') family = 'punch';
    else if (arch === 'draco_meteor' || arch === 'meteor' || arch === 'rockfall' || arch === 'star_rain') family = 'meteor';
    else if (arch === 'quake' || arch === 'judgment' || arch === 'gear_grind' || arch === 'bomb' || arch === 'explosion' || arch === 'flare_blitz' || arch === 'sky_dive') family = 'sky_earth';
    else if (arch === 'surf_wave' || arch === 'sludge_wave' || arch === 'whirlpool' || arch === 'fire_spin' || arch === 'tornado' || arch === 'wing_gust' || arch === 'bubble' || arch === 'splash') family = 'wave';
    else if (arch === 'bolt' || arch === 'thunder_sky' || arch === 'chain_arc' || arch === 'emp' || arch === 'frost_shard' || arch === 'blizzard') family = 'bolt_frost';
    else if (arch === 'roar_time' || arch === 'time_warp' || arch === 'spacial_rend' || arch === 'moon_beam' || arch === 'sun_flare' || arch === 'prism_nova' || arch === 'psy_spiral' || arch === 'psy_crush') family = 'cosmic';
    else if (arch === 'drain' || arch === 'heal_pulse' || arch === 'aura_burst' || arch === 'web_net' || arch === 'sonic_wave' || arch === 'sing_notes' || arch === 'spore_drift' || arch === 'powder' || arch === 'shadow_tendril' || arch === 'ghost_curse' || arch === 'nightmare') family = 'mystic';

    // Build sculpted 3D meshes!
    if (family === 'hammer') {
      const arm = new THREE.Group();
      const handle = addOutlinedMesh(arm, geo.cyl, mt.lit(pal[1], { metalness: 0.4 }), null, pal[3], mt);
      handle.scale.set(5, 78, 5);
      handle.position.set(0, 38, 0);
      const head = addOutlinedMesh(arm, geo.box, mt.lit(pal[0], { metalness: 0.55, roughness: 0.25 }), 'box', pal[3], mt, 0.95);
      head.scale.set(54, 30, 30);
      head.position.set(0, 74, 0);
      const bandL = new THREE.Mesh(geo.box, mt.lit(pal[2], { emissiveIntensity: 0.5, metalness: 0.6 }));
      bandL.scale.set(7, 34, 34);
      bandL.position.set(-22, 74, 0);
      arm.add(bandL);
      const bandR = new THREE.Mesh(geo.box, mt.lit(pal[2], { emissiveIntensity: 0.5, metalness: 0.6 }));
      bandR.scale.set(7, 34, 34);
      bandR.position.set(22, 74, 0);
      arm.add(bandR);
      root.add(arm);
      const shock = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.92 }));
      shock.rotation.x = Math.PI * 0.42;
      root.add(shock);
      const cracks = [];
      for (let i = 0; i < 6; i++) {
        const wedge = new THREE.Mesh(geo.box, mt.basic(pal[3], { opacity: 0.85 }));
        wedge.scale.set(36, 3, 4);
        root.add(wedge);
        cracks.push({ wedge, a: (i / 6) * Math.PI * 2 + 0.25 });
      }
      props.arm = arm;
      props.shock = shock;
      props.cracks = cracks;
      props.cloud = makeParticleCloud(root, 12, 'dodeca', pal, rng, mt, { minSize: 4, maxSize: 9, minSpd: 60, maxSpd: 130, upBias: 65 });
    } else if (family === 'beam') {
      const grp = new THREE.Group();
      const isFlame = arch === 'flame_wave';
      const isHyper = arch === 'hyperbeam';
      if (isFlame) {
        // Tapered pulsing undulating 3D flame jet with clean inverted-hull outer silhouette rims (zero wireframe criss-cross!)
        const flameRim = new THREE.Mesh(geo.teardrop, mt.basic('#7f1d1d', { opacity: 0.72, depthWrite: false }));
        const flameCore = new THREE.Mesh(geo.teardrop, mt.basic('#fde047', { opacity: 0.94, depthWrite: false }));
        flameRim.renderOrder = 1;
        flameCore.renderOrder = 3;
        grp.add(flameRim, flameCore);
        props.flameRim = flameRim;
        props.flameCore = flameCore;
        const puffs = [];
        for (let i = 0; i < 8; i++) {
          const rimCol = i % 3 === 0 ? '#0f172a' : '#7f1d1d';
          const bodyCol = i % 3 === 0 ? '#fde047' : (i % 3 === 1 ? '#f97316' : '#dc2626');
          const p = addSilhouetteMesh(
            grp,
            i % 2 === 0 ? geo.teardrop : geo.sphere,
            mt.lit(bodyCol, { emissive: i % 3 === 0 ? '#fef08a' : '#f97316', emissiveIntensity: 0.78, opacity: 0.96 }),
            rimCol,
            mt,
            1.16,
            0.86
          );
          puffs.push({ p, i });
        }
        props.flamePuffs = puffs;
        const smokeTufts = [];
        for (let i = 0; i < 4; i++) {
          const st = addSilhouetteMesh(
            grp,
            geo.sphere,
            mt.basic(i % 2 === 0 ? '#44403c' : '#7c2d12', { opacity: 0.52, depthWrite: false }),
            '#0f172a',
            mt,
            1.14,
            0.42
          );
          smokeTufts.push({ m: st, i, side: i % 2 === 0 ? 1 : -1 });
        }
        props.flameSmoke = smokeTufts;
      } else {
        const outer = new THREE.Mesh(geo.cyl, mt.basic(isHyper ? '#f59e0b' : pal[3], { opacity: isHyper ? 0.42 : 0.64, depthWrite: false }));
        const mid = new THREE.Mesh(geo.cyl, mt.lit(isHyper ? '#fde047' : pal[0], { emissiveIntensity: isHyper ? 0.85 : 0.68, opacity: isHyper ? 0.72 : 0.88 }));
        const core = new THREE.Mesh(geo.cyl, mt.basic(isHyper ? '#ffffff' : pal[2], { opacity: 1.0 }));
        grp.add(outer, mid, core);
        props.outer = outer;
        props.mid = mid;
        props.core = core;
      }
      const rings = [];
      for (let i = 0; i < 5; i++) {
        const rCol = isHyper ? (i % 2 === 0 ? '#22d3ee' : '#38bdf8') : (i % 2 === 0 ? pal[2] : pal[1]);
        const rg = new THREE.Mesh(isHyper ? geo.hexRing : geo.torusThin, mt.basic(rCol, { opacity: 0.94, depthWrite: false }));
        grp.add(rg);
        rings.push(rg);
      }
      const flare = isFlame
        ? addSilhouetteMesh(grp, geo.teardrop, mt.lit('#fef08a', { emissive: '#f97316', emissiveIntensity: 0.92 }), '#7f1d1d', mt, 1.18, 0.88)
        : addOutlinedMesh(grp, geo.octa, mt.lit(isHyper ? '#ffffff' : pal[2], { emissiveIntensity: 0.95 }), 'octa', isHyper ? '#0ea5e9' : pal[3], mt);
      root.add(grp);
      props.grp = grp;
      props.rings = rings;
      props.flare = flare;
      props.cloud = makeParticleCloud(root, isFlame ? 14 : 10, arch === 'water_jet' ? 'icosa' : 'octa', pal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 120, upBias: isFlame ? 45 : 15, gravity: isFlame ? 35 : -80 });
    } else if (family === 'blade') {
      const count = arch === 'cross_slash' ? 2 : (arch === 'blade_storm' || arch === 'petal_storm' ? 8 : (arch.includes('claw') || arch === 'scratch' ? 3 : 2));
      const blades = [];
      for (let i = 0; i < count; i++) {
        const gKey = arch === 'petal_storm' || arch === 'leaf_blade' ? 'leaf' : 'crescent';
        const mesh = addOutlinedMesh(root, geo[gKey], mt.lit(i % 2 === 0 ? pal[0] : pal[1], { emissiveIntensity: 0.55, doubleSide: true }), gKey, pal[3], mt, 0.92);
        blades.push(mesh);
      }
      props.blades = blades;
      props.cloud = makeParticleCloud(root, 10, arch === 'leaf_blade' || arch === 'petal_storm' ? 'leaf' : 'octa', pal, rng, mt, { minSize: 4, maxSize: 7, maxSpd: 115, upBias: 20, gravity: -60 });
    } else if (family === 'jaw') {
      // Sculpted curved tapered V-arch glowing fangs (zero flat censorship bars!) + snap cross-flash
      const upper = new THREE.Group();
      const lower = new THREE.Group();
      const isPoison = arch === 'poison_fang';
      const archColor = isPoison ? '#a855f7' : pal[0];
      const uArch = addSilhouetteMesh(
        upper,
        geo.jawArch,
        mt.lit(archColor, { emissive: pal[2], emissiveIntensity: 0.62, roughness: 0.22, opacity: 0.94 }),
        '#0f172a',
        mt,
        1.14,
        0.90
      );
      uArch.scale.set(28, 13, 10);
      uArch.position.set(0, 4, 0);
      const lArch = addSilhouetteMesh(
        lower,
        geo.jawArch,
        mt.lit(archColor, { emissive: pal[2], emissiveIntensity: 0.62, roughness: 0.22, opacity: 0.94 }),
        '#0f172a',
        mt,
        1.14,
        0.90
      );
      lArch.scale.set(28, -13, 10);
      lArch.position.set(0, -4, 0);

      // 6 curved tapered fangs per jaw arranged along the parabolic V-arch
      const fangCount = 6;
      for (let i = 0; i < fangCount; i++) {
        const u = (i / (fangCount - 1) - 0.5) * 2; // -1 .. +1
        const tx = u * 23;
        const archCurveY = (1 - u * u) * 5.2;
        const isCanine = i === 1 || i === 4;
        const isTip = i === 0 || i === 5;
        const fLen = isCanine ? 17.5 : (isTip ? 11.5 : 13.0);
        const fW = isCanine ? 5.6 : (isTip ? 3.8 : 4.4);
        const fColU = isPoison && isCanine ? '#c084fc' : '#fffbeb';
        const fColL = isPoison && isCanine ? '#a855f7' : '#ffffff';
        const fEmissive = isPoison && isCanine ? '#d8b4fe' : (pal[2] || '#fef9c3');

        const toothU = addSilhouetteMesh(
          upper,
          geo.fang,
          mt.lit(fColU, { emissive: fEmissive, emissiveIntensity: 0.68, roughness: 0.16 }),
          '#0f172a',
          mt,
          1.18,
          0.92
        );
        toothU.scale.set(fW, fLen, fW * 0.9);
        toothU.position.set(tx, archCurveY - fLen * 0.48, 2);
        toothU.rotation.z = -u * 0.16;

        const toothL = addSilhouetteMesh(
          lower,
          geo.fang,
          mt.lit(fColL, { emissive: fEmissive, emissiveIntensity: 0.62, roughness: 0.16 }),
          '#0f172a',
          mt,
          1.18,
          0.92
        );
        toothL.scale.set(fW, fLen, fW * 0.9);
        toothL.position.set(tx, -archCurveY + fLen * 0.48, 2);
        toothL.rotation.z = Math.PI + u * 0.16;
      }

      // Crisp elemental chomp cross-flash that snaps right at closure (t=0.45)
      const chompFlash = new THREE.Group();
      const cfBladeA = addSilhouetteMesh(
        chompFlash,
        geo.leaf,
        mt.basic('#ffffff', { opacity: 0.98, depthWrite: false }),
        pal[0],
        mt,
        1.22,
        0.92
      );
      cfBladeA.rotation.z = 0.48;
      const cfBladeB = addSilhouetteMesh(
        chompFlash,
        geo.leaf,
        mt.basic(pal[2] || '#fef08a', { opacity: 0.96, depthWrite: false }),
        '#0f172a',
        mt,
        1.22,
        0.88
      );
      cfBladeB.rotation.z = -0.48;
      const cfStar = addSilhouetteMesh(
        chompFlash,
        geo.star4,
        mt.basic('#ffffff', { opacity: 0.98, depthWrite: false }),
        pal[0],
        mt,
        1.24,
        0.90
      );
      chompFlash.visible = false;
      root.add(upper, lower, chompFlash);
      props.upper = upper;
      props.lower = lower;
      props.chompFlash = { grp: chompFlash, bladeA: cfBladeA, bladeB: cfBladeB, star: cfStar };
      props.cloud = makeParticleCloud(root, 10, isPoison ? 'icosa' : 'octa', pal, rng, mt, { minSize: 4, maxSize: 7, maxSpd: 105, upBias: 20 });
    } else if (family === 'pierce') {
      const grp = new THREE.Group();
      const isShield = arch === 'shield_bash';
      const isWheel = arch === 'rollout';
      const isVine = arch === 'whip' || arch === 'vine_slam' || arch === 'tail_whip';
      if (isShield) {
        const sh = addOutlinedMesh(grp, geo.hexRing, mt.lit(pal[0], { metalness: 0.6 }), null, pal[3], mt);
        sh.scale.set(32, 32, 32);
        const plate = addOutlinedMesh(grp, geo.box, mt.lit(pal[1], { metalness: 0.55 }), 'box', pal[3], mt);
        plate.scale.set(42, 48, 12);
      } else if (isWheel) {
        const wh = addOutlinedMesh(grp, geo.torus, mt.lit(pal[0], { roughness: 0.4 }), null, pal[3], mt);
        wh.scale.set(24, 24, 24);
        const core = addOutlinedMesh(grp, geo.dodeca, mt.lit(pal[1]), 'dodeca', pal[3], mt);
        core.scale.set(20, 20, 20);
      } else if (isVine) {
        const segs = [];
        for (let i = 0; i < 8; i++) {
          const seg = addOutlinedMesh(root, geo.box, mt.lit(i % 2 === 0 ? pal[0] : pal[1]), 'box', pal[3], mt);
          seg.scale.set(14, 14, 14);
          segs.push(seg);
        }
        props.segs = segs;
      } else {
        const cone = addOutlinedMesh(grp, geo.cone, mt.lit(pal[0], { metalness: 0.55, emissiveIntensity: 0.45 }), 'cone', pal[3], mt);
        cone.scale.set(20, 68, 20);
        cone.rotation.z = -Math.PI * 0.5;
        for (let i = 0; i < 3; i++) {
          const ring = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.85 }));
          ring.scale.set(18 - i * 4, 18 - i * 4, 18);
          ring.position.set(-18 + i * 16, 0, 0);
          ring.rotation.y = Math.PI * 0.5;
          grp.add(ring);
        }
      }
      root.add(grp);
      props.grp = grp;
      props.cloud = makeParticleCloud(root, 10, 'octa', pal, rng, mt, { minSize: 4, maxSize: 7, maxSpd: 120 });
    } else if (family === 'punch') {
      const fist = new THREE.Group();
      const palm = addOutlinedMesh(fist, geo.box, mt.lit(pal[0], { emissiveIntensity: 0.45 }), 'box', pal[3], mt);
      palm.scale.set(34, 30, 28);
      for (let i = 0; i < 4; i++) {
        const kn = addOutlinedMesh(fist, geo.box, mt.lit(pal[1]), 'box', pal[3], mt);
        kn.scale.set(8, 12, 22);
        kn.position.set(-12 + i * 8, 16, 4);
      }
      const cuff = addOutlinedMesh(fist, geo.box, mt.lit(pal[2]), 'box', pal[3], mt);
      cuff.scale.set(38, 10, 32);
      cuff.position.set(0, -16, 0);
      root.add(fist);
      const shock = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.92 }));
      root.add(shock);
      props.fist = fist;
      props.shock = shock;
      props.cloud = makeParticleCloud(root, 12, 'box', pal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 145, upBias: 40 });
    } else if (family === 'meteor') {
      const isStar = arch === 'star_rain';
      const count = isStar ? 7 : 5;
      const meteors = [];
      for (let i = 0; i < count; i++) {
        const gItem = new THREE.Group();
        const rock = addOutlinedMesh(gItem, isStar ? geo.star5 : geo.dodeca, mt.lit(i % 2 === 0 ? pal[0] : pal[1], { emissiveIntensity: 0.58 }), isStar ? null : 'dodeca', pal[3], mt);
        const msz = isStar ? 16 : (16 + (i % 2) * 5);
        rock.scale.set(msz, msz, msz);
        const tail = new THREE.Mesh(geo.cone, mt.basic(isStar ? pal[2] : pal[1], { opacity: 0.85 }));
        tail.scale.set(msz * 0.65, 68, msz * 0.65);
        tail.position.set(22, 30, -4);
        tail.rotation.z = -0.62;
        gItem.add(tail);
        const core = new THREE.Mesh(geo.cone, mt.basic('#ffffff', { opacity: 0.95 }));
        core.scale.set(msz * 0.34, 48, msz * 0.34);
        core.position.set(16, 22, 0);
        core.rotation.z = -0.62;
        gItem.add(core);
        root.add(gItem);
        meteors.push({ gItem, exOff: ((i / Math.max(1, count - 1)) - 0.5) * 108, eyOff: ((i % 3) - 1) * 18, start: 0.02 + i * 0.10 });
      }
      const craterRing = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.85 }));
      craterRing.rotation.x = Math.PI * 0.42;
      root.add(craterRing);
      props.meteors = meteors;
      props.craterRing = craterRing;
      props.cloud = makeParticleCloud(root, 12, 'box', pal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 130, upBias: 70 });
    } else if (family === 'sky_earth') {
      if (arch === 'gear_grind') {
        const g1 = addOutlinedMesh(root, geo.gear, mt.lit(pal[0], { metalness: 0.65 }), 'gear', pal[3], mt);
        const g2 = addOutlinedMesh(root, geo.gear, mt.lit(pal[1], { metalness: 0.65 }), 'gear', pal[3], mt);
        g1.scale.set(34, 34, 34);
        g2.scale.set(28, 28, 28);
        props.g1 = g1;
        props.g2 = g2;
      } else if (arch === 'judgment') {
        const pillar = new THREE.Mesh(geo.cyl, mt.lit(pal[0], { emissiveIntensity: 0.72, opacity: 0.62 }));
        pillar.scale.set(28, 280, 28);
        const core = new THREE.Mesh(geo.cyl, mt.basic('#ffffff', { opacity: 0.85 }));
        core.scale.set(12, 280, 12);
        const halo = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.95 }));
        halo.rotation.x = Math.PI * 0.42;
        root.add(pillar, core, halo);
        props.pillar = pillar;
        props.core = core;
        props.halo = halo;
      } else if (arch === 'quake') {
        const slabs = [];
        for (let i = 0; i < 6; i++) {
          const slab = addOutlinedMesh(root, geo.box, mt.lit(i % 2 === 0 ? pal[0] : pal[3]), 'box', pal[2], mt);
          slab.scale.set(28, 12, 10);
          root.add(slab);
          slabs.push({ slab, a: (i / 6) * Math.PI * 2 });
        }
        props.slabs = slabs;
      } else {
        // bomb / explosion / flare_blitz / sky_dive — clean silhouette rim on fiery/explosive puff cores
        const isFieryBlast = element === 'fire' || arch === 'explosion' || arch === 'flare_blitz' || arch === 'bomb';
        const core = arch === 'sky_dive'
          ? addOutlinedMesh(root, geo.star4, mt.lit(pal[0], { emissiveIntensity: 0.68 }), 'star4', pal[3], mt)
          : (isFieryBlast
            ? addSilhouetteMesh(root, geo.sphere, mt.lit(pal[0], { emissive: pal[1], emissiveIntensity: 0.72 }), pal[3] || '#0f172a', mt, 1.15, 0.88)
            : addOutlinedMesh(root, geo.icosa, mt.lit(pal[0], { emissiveIntensity: 0.68 }), 'icosa', pal[3], mt));
        const halo = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.9 }));
        halo.rotation.x = Math.PI * 0.42;
        root.add(halo);
        props.core = core;
        props.halo = halo;
      }
      props.cloud = makeParticleCloud(root, 14, 'dodeca', pal, rng, mt, { minSize: 4, maxSize: 9, maxSpd: 140, upBias: 60 });
    } else if (family === 'wave') {
      if (arch === 'whirlpool' || arch === 'fire_spin' || arch === 'tornado') {
        const rings = [];
        for (let i = 0; i < 6; i++) {
          const rg = new THREE.Mesh(geo.torusThin, mt.lit(i % 2 === 0 ? pal[0] : pal[1], { emissiveIntensity: 0.55 }));
          rg.rotation.x = Math.PI * 0.42;
          root.add(rg);
          rings.push(rg);
        }
        props.rings = rings;
      } else if (arch === 'bubble' || arch === 'splash') {
        const drops = [];
        for (let i = 0; i < 9; i++) {
          const m = addOutlinedMesh(root, geo.sphere, mt.lit(i % 2 === 0 ? pal[1] : pal[0], { emissiveIntensity: 0.45, opacity: 0.85 }), null, pal[3], mt);
          const s = 9 + (i % 3) * 4;
          m.scale.set(s, s, s);
          root.add(m);
          drops.push({ m, a: (i / 9) * Math.PI * 2, s });
        }
        props.drops = drops;
      } else {
        // surf_wave / sludge_wave / wing_gust — undulating 3D ribbon crest bars!
        const bars = [];
        for (let i = 0; i < 7; i++) {
          const b = addOutlinedMesh(root, geo.box, mt.lit(i % 2 === 0 ? pal[0] : pal[1], { emissiveIntensity: 0.42, opacity: 0.88 }), 'box', pal[3], mt);
          b.scale.set(16, 42, 16);
          root.add(b);
          bars.push(b);
        }
        props.bars = bars;
      }
      props.cloud = makeParticleCloud(root, 10, 'box', pal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 115, upBias: 45 });
    } else if (family === 'bolt_frost') {
      if (arch === 'frost_shard' || arch === 'blizzard') {
        const shards = [];
        for (let i = 0; i < 7; i++) {
          const s = addOutlinedMesh(root, geo.octa, mt.lit(i % 2 === 0 ? pal[1] : pal[2], { emissiveIntensity: 0.55 }), 'octa', '#1e3a8a', mt);
          s.scale.set(10, 22, 10);
          root.add(s);
          shards.push({ s, off: (i - 3) * 18 });
        }
        props.shards = shards;
      } else if (arch === 'emp') {
        const rings = [];
        for (let i = 0; i < 3; i++) {
          const rg = new THREE.Mesh(geo.hexRing, mt.basic(i % 2 === 0 ? pal[2] : pal[0], { opacity: 0.92 }));
          root.add(rg);
          rings.push(rg);
        }
        props.rings = rings;
      } else {
        // Jagged 3D multi-segment lightning bolt with crisp navy #0f172a hull!
        const segs = [];
        for (let i = 0; i < 7; i++) {
          const b = addOutlinedMesh(root, geo.box, mt.lit(i % 2 === 0 ? '#ffffff' : pal[0], { emissiveIntensity: 0.92 }), 'box', '#0f172a', mt, 0.95);
          root.add(b);
          segs.push({ b, zig: (i % 2 === 0 ? 1 : -1) * (10 + rng() * 14) });
        }
        const halo = new THREE.Mesh(geo.torusThin, mt.basic('#38bdf8', { opacity: 0.92 }));
        halo.rotation.x = Math.PI * 0.42;
        root.add(halo);
        props.segs = segs;
        props.halo = halo;
      }
      props.cloud = makeParticleCloud(root, 10, 'octa', pal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 140, upBias: 15, gravity: -40 });
    } else if (family === 'cosmic') {
      if (arch === 'roar_time' || arch === 'time_warp') {
        const outer = new THREE.Mesh(geo.torusThin, mt.lit(pal[0], { emissiveIntensity: 0.65, opacity: 0.95 }));
        outer.scale.set(58, 58, 58);
        const inner = new THREE.Mesh(geo.hexRing, mt.basic(pal[1], { opacity: 0.72 }));
        inner.scale.set(44, 44, 44);
        const hand1 = new THREE.Mesh(geo.box, mt.basic(pal[2], { opacity: 0.98 }));
        hand1.scale.set(5, 42, 4);
        const hand2 = new THREE.Mesh(geo.box, mt.basic(pal[1], { opacity: 0.95 }));
        hand2.scale.set(4, 28, 4);
        const ticks = [];
        for (let i = 0; i < 12; i++) {
          const tk = new THREE.Mesh(geo.box, mt.basic(i % 3 === 0 ? pal[2] : pal[0], { opacity: 0.9 }));
          const a = (i / 12) * Math.PI * 2;
          tk.scale.set(3, i % 3 === 0 ? 11 : 6, 3);
          tk.position.set(Math.cos(a) * 52, Math.sin(a) * 52, 0);
          tk.rotation.z = a + Math.PI * 0.5;
          outer.add(tk);
          ticks.push(tk);
        }
        root.add(outer, inner, hand1, hand2);
        props.outer = outer;
        props.inner = inner;
        props.hand1 = hand1;
        props.hand2 = hand2;
      } else if (arch === 'spacial_rend') {
        const rift = addOutlinedMesh(root, geo.leaf, mt.basic('#09090b', { doubleSide: true, opacity: 0.95 }), 'leaf', pal[0], mt, 1.0);
        rift.scale.set(78, 22, 12);
        rift.rotation.z = 0.58;
        const rimR = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.9 }));
        rimR.scale.set(52, 18, 12);
        rimR.rotation.z = 0.58;
        root.add(rift, rimR);
        props.rift = rift;
        props.rimR = rimR;
      } else if (arch === 'moon_beam') {
        const moon = addOutlinedMesh(root, geo.crescent, mt.lit('#fdf4ff', { emissive: '#fbcfe8', emissiveIntensity: 0.72 }), 'crescent', '#3b0764', mt);
        moon.scale.set(34, 34, 24);
        const col = new THREE.Mesh(geo.cyl, mt.basic('#e9d5ff', { opacity: 0.30, depthWrite: false }));
        col.scale.set(28, 190, 28);
        root.add(moon, col);
        props.moon = moon;
        props.col = col;
      } else {
        // psy_spiral / psy_crush / sun_flare / prism_nova — 3 gimbal rings + prism core!
        const rings = [];
        for (let i = 0; i < 3; i++) {
          const rg = new THREE.Mesh(geo.torusThin, mt.lit(i === 0 ? pal[0] : (i === 1 ? pal[1] : pal[2]), { emissiveIntensity: 0.65 }));
          rg.scale.set(42 + i * 10, 42 + i * 10, 42);
          root.add(rg);
          rings.push(rg);
        }
        const core = addOutlinedMesh(root, geo.octa, mt.lit(pal[2], { emissiveIntensity: 0.85 }), 'octa', pal[3], mt);
        core.scale.set(16, 16, 16);
        root.add(core);
        props.rings = rings;
        props.core = core;
      }
      props.cloud = makeParticleCloud(root, 10, 'octa', pal, rng, mt, { minSize: 4, maxSize: 7, maxSpd: 120, upBias: 15, gravity: -40 });
    } else if (family === 'mystic') {
      const orbs = [];
      const count = arch === 'web_net' ? 1 : (arch === 'sonic_wave' ? 4 : 7);
      if (arch === 'web_net') {
        const net = new THREE.Mesh(geo.hexRing, mt.basic(pal[2], { opacity: 0.92 }));
        const net2 = new THREE.Mesh(geo.hexRing, mt.basic(pal[1], { opacity: 0.85 }));
        net.scale.set(48, 48, 48);
        net2.scale.set(26, 26, 26);
        root.add(net, net2);
        props.net = net;
        props.net2 = net2;
      } else if (arch === 'sonic_wave') {
        for (let i = 0; i < count; i++) {
          const rg = new THREE.Mesh(geo.torusThin, mt.basic(i % 2 === 0 ? pal[2] : pal[0], { opacity: 0.9 }));
          root.add(rg);
          orbs.push(rg);
        }
        props.orbs = orbs;
      } else {
        const gk = arch === 'heal_pulse' ? 'heart' : (arch === 'spore_drift' || arch === 'powder' ? 'icosa' : 'octa');
        for (let i = 0; i < count; i++) {
          const o = addOutlinedMesh(root, geo[gk], mt.lit(i % 2 === 0 ? pal[0] : pal[2], { emissiveIntensity: 0.58 }), null, pal[3], mt);
          o.scale.set(10, 10, 10);
          root.add(o);
          orbs.push(o);
        }
        props.orbs = orbs;
      }
      props.cloud = makeParticleCloud(root, 8, 'box', pal, rng, mt, { minSize: 3, maxSize: 6, maxSpd: 90, upBias: 35, gravity: -30 });
    } else {
      // projectile: shuriken, coin_toss, dice_roll, copy_prism, orb, energy_ball, shadow_ball, volley, barrage, feather_dart
      const count = arch === 'shuriken' ? 3 : (arch === 'orb' || arch === 'energy_ball' || arch === 'shadow_ball' ? 1 : (arch === 'coin_toss' ? 4 : (arch === 'dice_roll' ? 2 : 5)));
      const gk = arch === 'shuriken' ? 'star4' : (arch === 'coin_toss' ? 'coin' : (arch === 'dice_roll' ? 'box' : (arch === 'feather_dart' ? 'leaf' : (arch === 'copy_prism' ? 'octa' : 'sphere'))));
      const shots = [];
      for (let i = 0; i < count; i++) {
        const m = addOutlinedMesh(root, geo[gk], mt.lit(arch === 'coin_toss' ? '#fbbf24' : (i % 2 === 0 ? pal[0] : pal[1]), { metalness: arch === 'coin_toss' ? 0.8 : 0.25, emissiveIntensity: 0.55 }), gk === 'star4' ? 'star4' : (gk === 'box' ? 'box' : (gk === 'octa' ? 'octa' : null)), pal[3], mt);
        const s = count === 1 ? 22 : (arch === 'shuriken' ? 20 : 14);
        m.scale.set(s, s, s);
        root.add(m);
        shots.push({ m, s, delay: i * 0.06, arcSide: (i % 2 === 0 ? 1 : -1) * (24 + i * 8) });
      }
      if (count === 1) {
        const gyro = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.9 }));
        gyro.scale.set(30, 30, 30);
        shots[0].m.add(gyro);
      }
      props.shots = shots;
      props.cloud = makeParticleCloud(root, 10, 'octa', pal, rng, mt, { minSize: 4, maxSize: 7, maxSpd: 120, upBias: 20 });
    }

    // Enemy-adaptive 3D attachments!
    if (tCtx.isShielded || tCtx.isResist) {
      const dome = new THREE.Mesh(geo.icosa, mt.basic(tCtx.isShielded ? '#38bdf8' : '#cbd5e1', { wireframe: true, opacity: 0.85, depthWrite: false }));
      root.add(dome);
      props.shieldDome = dome;
    }
    if (tCtx.isWeakness) {
      const wRing = new THREE.Mesh(geo.torusThin, mt.basic('#ef4444', { opacity: 0.95 }));
      wRing.rotation.x = Math.PI * 0.42;
      root.add(wRing);
      props.weakRing = wRing;
      props.weakShards = makeParticleCloud(root, 8, 'octa', ['#ef4444', '#fde047', '#ffffff', '#7f1d1d'], rng, mt, { minSize: 5, maxSize: 8, maxSpd: 145, upBias: 30, gravity: -60 });
    }
    if (tCtx.isBench) {
      const ret = new THREE.Mesh(geo.torusThin, mt.basic('#ef4444', { opacity: 0.92 }));
      root.add(ret);
      props.reticle = ret;
    }
    if (tCtx.isEx || tCtx.isMega) {
      const bossRing = new THREE.Mesh(geo.torusThin, mt.basic(tCtx.isMega ? '#fbbf24' : '#f43f5e', { opacity: 0.88 }));
      bossRing.rotation.x = Math.PI * 0.42;
      root.add(bossRing);
      props.bossRing = bossRing;
    }
    if (tCtx.isFlying && GROUND_ORIGIN_ARCHETYPES.has(arch)) {
      const jet = new THREE.Mesh(geo.cone, mt.basic(arch === 'surf_wave' ? '#7dd3fc' : pal[1], { opacity: 0.78 }));
      root.add(jet);
      props.antiAirJet = jet;
    }
    if (reaction) {
      const rPal = reaction === 'steam_burst' ? ['#e0f2fe', '#ffffff', '#bae6fd', '#0c4a6e']
        : (reaction === 'char_ash' ? ['#334155', '#f97316', '#fde047', '#0f172a']
        : (reaction === 'conduct_arc' ? ['#38bdf8', '#fde047', '#ffffff', '#0f172a']
        : (reaction === 'ice_shatter' ? ['#7dd3fc', '#e0f2fe', '#ffffff', '#1e3a8a'] : pal)));
      props.reactCloud = makeParticleCloud(root, 7, reaction === 'steam_burst' ? 'icosa' : 'box', rPal, rng, mt, { minSize: 4, maxSize: 8, maxSpd: 95, upBias: reaction === 'steam_burst' || reaction === 'char_ash' ? 85 : 30, gravity: reaction === 'steam_burst' ? 40 : -90 });
    }

    // Organic family-tailored attacker->defender connectors (ZERO PowerPoint diagram arrows!)
    if (family !== 'beam') {
      const connGrp = new THREE.Group();
      const darkInk = element === 'lightning' ? '#0f172a' : (pal[3] || '#0f172a');
      const isFireConn = element === 'fire' || arch === 'flare_blitz' || arch === 'fire_spin';
      const isSlashConn = family === 'blade' || family === 'jaw' || family === 'punch' || family === 'pierce';
      const isBenchSrc = (Number(srcRaw?.slot) > 0) || (typeof srcRaw?.role === 'string' && srcRaw.role.includes('bench'));
      const isBenchDst = Boolean(tCtx.isBench) || (Number(dstRaw?.slot) > 0) || (typeof dstRaw?.role === 'string' && dstRaw.role.includes('bench'));
      const isAbilityPing = Boolean(ev?._isAbilityBurst);
      const horizOff = Math.abs((Number(srcRaw?.x) || 0) - (Number(dstRaw?.x) || 0));
      const isParabolicLob = isBenchSrc || isBenchDst || (isAbilityPing && horizOff > 85);

      const connStyle = isParabolicLob
        ? 'parabolic_lob'
        : (isFireConn ? 'flame_teardrop' : (isSlashConn ? 'crescent_dash' : 'organic_stream'));

      const nodes = [];
      const wisps = [];
      let head = null;

      if (connStyle === 'parabolic_lob') {
        // High-arcing parabolic ember/ability lob lifting well over the Active lane!
        const headGeo = arch === 'shuriken' ? geo.star4 : geo.teardrop;
        head = addSilhouetteMesh(
          connGrp,
          headGeo,
          mt.lit(isFireConn ? '#fde047' : pal[2], { emissive: pal[0], emissiveIntensity: 0.88, opacity: 0.98 }),
          darkInk,
          mt,
          1.20,
          0.90
        );
        for (let i = 0; i < 6; i++) {
          const pCol = i % 2 === 0 ? pal[0] : (isFireConn ? '#fbbf24' : pal[1]);
          const pearl = addSilhouetteMesh(
            connGrp,
            i === 0 ? geo.teardrop : geo.sphere,
            mt.lit(pCol, { emissive: pal[0], emissiveIntensity: 0.72, opacity: 0.92 }),
            darkInk,
            mt,
            1.18,
            0.82
          );
          nodes.push({ m: pearl, i, n: 6 });
        }
        for (let i = 0; i < 4; i++) {
          const wCol = isFireConn ? (i % 2 === 0 ? '#57534e' : '#fb923c') : (i % 2 === 0 ? pal[1] : '#94a3b8');
          const wisp = addSilhouetteMesh(
            connGrp,
            geo.sphere,
            mt.basic(wCol, { opacity: 0.50, depthWrite: false }),
            '#0f172a',
            mt,
            1.14,
            0.38
          );
          wisps.push({ m: wisp, i, n: 4, driftX: (i % 2 === 0 ? 1 : -1) * (8 + i * 3) });
        }
      } else if (connStyle === 'flame_teardrop') {
        // Pulsing tapered flame teardrops + small trailing smoke/ember wisps
        for (let i = 0; i < 5; i++) {
          const tCol = i === 0 ? '#fde047' : (i % 2 === 1 ? '#f97316' : '#dc2626');
          const drop = addSilhouetteMesh(
            connGrp,
            geo.teardrop,
            mt.lit(tCol, { emissive: i === 0 ? '#fef08a' : '#f97316', emissiveIntensity: 0.82, opacity: 0.96 }),
            i % 2 === 0 ? '#7f1d1d' : '#0f172a',
            mt,
            1.18,
            0.88
          );
          nodes.push({ m: drop, i, n: 5 });
        }
        for (let i = 0; i < 4; i++) {
          const tuft = addSilhouetteMesh(
            connGrp,
            geo.sphere,
            mt.basic(i % 2 === 0 ? '#44403c' : '#fb923c', { opacity: 0.48, depthWrite: false }),
            '#0f172a',
            mt,
            1.12,
            0.36
          );
          wisps.push({ m: tuft, i, n: 4, driftX: (i % 2 === 0 ? 1 : -1) * (10 + i * 4) });
        }
      } else if (connStyle === 'crescent_dash') {
        // Tapered crescent dashes for slash / claw / blade / melee families
        const dashGeo = (family === 'blade') ? geo.crescent : geo.leaf;
        for (let i = 0; i < 4; i++) {
          const dCol = i % 2 === 0 ? pal[0] : pal[2];
          const dash = addSilhouetteMesh(
            connGrp,
            dashGeo,
            mt.lit(dCol, { emissive: pal[1], emissiveIntensity: 0.74, doubleSide: true, opacity: 0.94 }),
            darkInk,
            mt,
            1.16,
            0.88
          );
          nodes.push({ m: dash, i, n: 4 });
        }
      } else {
        // Clean organic energy droplets / leaves / shards (zero boxy diagram arrow)
        const streamGeo = element === 'grass' ? geo.leaf : (family === 'bolt_frost' ? geo.leaf : geo.teardrop);
        for (let i = 0; i < 5; i++) {
          const oCol = i === 0 ? pal[2] : (i % 2 === 1 ? pal[0] : pal[1]);
          const drop = addSilhouetteMesh(
            connGrp,
            streamGeo,
            mt.lit(oCol, { emissive: pal[0], emissiveIntensity: 0.72, opacity: 0.94 }),
            darkInk,
            mt,
            1.16,
            0.86
          );
          nodes.push({ m: drop, i, n: 5 });
        }
      }

      root.add(connGrp);
      props.connector = {
        grp: connGrp,
        style: connStyle,
        nodes,
        wisps,
        head,
        isAbilityPing,
        sideSign: (seed % 2 === 0 ? 1 : -1),
        reverseFlow: arch === 'drain',
        bowMul: connStyle === 'parabolic_lob' ? 52 : (family === 'meteor' ? 68 : (connStyle === 'crescent_dash' ? 18 : 34))
      };
    }

    // Subtle floor scorch / ember crater ring on heavy fire & ground hits
    const isScorchHit = (element === 'fire' && (dmg >= 50 || arch === 'flame_wave' || arch === 'flare_blitz' || arch === 'explosion' || arch === 'fire_spin'))
      || GROUND_ORIGIN_ARCHETYPES.has(arch)
      || arch === 'meteor' || arch === 'draco_meteor' || arch === 'slam' || arch === 'quake'
      || (element === 'fighting' && dmg >= 60);
    if (isScorchHit) {
      const scorchGrp = new THREE.Group();
      const craterDisc = new THREE.Mesh(geo.scorchRing, mt.basic('#1c1917', { opacity: 0.52, depthWrite: false, doubleSide: true }));
      craterDisc.rotation.x = Math.PI * 0.42;
      const emberCol = element === 'fire' ? '#ea580c' : '#b45309';
      const emberRing = new THREE.Mesh(geo.octRing, mt.basic(emberCol, { opacity: 0.78, depthWrite: false }));
      emberRing.rotation.x = Math.PI * 0.42;
      scorchGrp.add(craterDisc, emberRing);
      const flecks = [];
      for (let i = 0; i < 5; i++) {
        const fl = new THREE.Mesh(geo.octa, mt.basic(element === 'fire' ? (i % 2 === 0 ? '#fbbf24' : '#ea580c') : (i % 2 === 0 ? '#78716c' : '#d97706'), { opacity: 0.84, depthWrite: false }));
        scorchGrp.add(fl);
        flecks.push({ m: fl, a: (i / 5) * Math.PI * 2 + 0.3, hBias: 0.55 + (i % 3) * 0.25 });
      }
      scorchGrp.visible = false;
      root.add(scorchGrp);
      props.scorch = { grp: scorchGrp, craterDisc, emberRing, flecks };
    }

    // Brief crisp elemental hit afterglow ring + 4 floor motes on feetY
    const glowRingGeo = (element === 'lightning' || element === 'metal' || element === 'psychic' || element === 'fairy' || element === 'dragon')
      ? geo.hexRing : geo.octRing;
    const afterglowColor = element === 'colorless' ? '#334155' : (TYPE_PALETTES[element]?.[0] || pal[0]);
    const afterglowRim = new THREE.Mesh(glowRingGeo, mt.basic('#0f172a', { opacity: 0.72, depthWrite: false }));
    afterglowRim.rotation.x = Math.PI * 0.42;
    const afterglowRing = new THREE.Mesh(glowRingGeo, mt.basic(afterglowColor, { opacity: 0.90, depthWrite: false }));
    afterglowRing.rotation.x = Math.PI * 0.42;
    root.add(afterglowRim, afterglowRing);
    const moteGeo = element === 'grass' ? geo.leaf : ((element === 'lightning' || element === 'dragon' || element === 'metal') ? geo.octa : (element === 'water' || element === 'fairy' || element === 'psychic' ? geo.sphere : geo.box));
    const moteEdge = element === 'grass' ? 'leaf' : ((element === 'lightning' || element === 'dragon' || element === 'metal') ? 'octa' : (element === 'water' || element === 'fairy' || element === 'psychic' ? null : 'box'));
    const afterglowMotes = [];
    for (let i = 0; i < 4; i++) {
      const am = addOutlinedMesh(root, moteGeo, mt.basic(i % 2 === 0 ? afterglowColor : pal[2], { opacity: 0.92, depthWrite: false }), moteEdge, '#0f172a', mt, 0.95);
      afterglowMotes.push({ m: am, a: (i / 4) * Math.PI * 2 + 0.35, hMul: 0.4 + (i % 2) * 0.35 });
    }
    props.afterglow = { rim: afterglowRim, ring: afterglowRing, motes: afterglowMotes };

    scene.add(root);

    const item = {
      id: fxSeq++,
      kind: 'attack',
      family,
      arch,
      srcRef: srcRaw && Number.isFinite(srcRaw.side) ? { side: srcRaw.side, slot: srcRaw.slot, role: srcRaw.role } : null,
      dstRef: dstRaw && Number.isFinite(dstRaw.side) ? { side: dstRaw.side, slot: dstRaw.slot, role: dstRaw.role } : null,
      srcFallback: {
        x: srcRaw?.x ?? 0,
        y: srcRaw?.y ?? 0,
        w: srcRaw?.w ?? 96,
        h: srcRaw?.h ?? 132,
        bodyWidthPx: srcRaw?.bodyWidthPx || 0,
        bodyHeightPx: srcRaw?.bodyHeightPx || 0,
        fullWidthPx: srcRaw?.fullWidthPx || 0,
        fullHeightPx: srcRaw?.fullHeightPx || 0,
        mouthOffsetX: srcRaw?.mouthOffsetX || 0,
        mouthOffsetY: Number.isFinite(srcRaw?.mouthOffsetY) ? srcRaw.mouthOffsetY : undefined,
        radiusPx: srcRaw?.radiusPx || 0,
        liftPx: srcRaw?.liftPx || 0,
        _lifted: Boolean(srcRaw?._lifted)
      },
      dstFallback: {
        x: dstRaw?.x ?? 0,
        y: dstRaw?.y ?? 0,
        w: dstRaw?.w ?? 96,
        h: dstRaw?.h ?? 132,
        bodyWidthPx: dstRaw?.bodyWidthPx || tCtx.bodyWidthPx || 0,
        bodyHeightPx: dstRaw?.bodyHeightPx || tCtx.bodyHeightPx || 0,
        fullWidthPx: dstRaw?.fullWidthPx || tCtx.fullWidthPx || 0,
        fullHeightPx: dstRaw?.fullHeightPx || tCtx.fullHeightPx || 0,
        headTopY: Number.isFinite(dstRaw?.headTopY) ? dstRaw.headTopY : tCtx.headTopY,
        feetY: Number.isFinite(dstRaw?.feetY) ? dstRaw.feetY : tCtx.feetY,
        radiusPx: dstRaw?.radiusPx || tCtx.radiusPx || 0,
        aspect: dstRaw?.aspect || tCtx.aspect || 0,
        liftPx: dstRaw?.liftPx || tCtx.flyingLiftPx || 0,
        isFlying: Boolean(dstRaw?.isFlying ?? tCtx.isFlying),
        _lifted: Boolean(dstRaw?._lifted)
      },
      targetCtx: tCtx,
      sc,
      startMs: start,
      duration,
      impactFrac,
      impactDelayMs: Math.round(duration * impactFrac),
      root,
      mt,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const elapsed = nowMs - item.startMs;
        if (elapsed < 0) { root.visible = false; return true; }
        if (elapsed > item.duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = clamp(elapsed / item.duration, 0, 1);
        const it = clamp((t - item.impactFrac) / Math.max(0.15, 1 - item.impactFrac), 0, 1);

        const sSlot = resolveSlot(slotCoordsMap, item.srcRef, item.srcFallback);
        const dSlot = resolveSlot(slotCoordsMap, item.dstRef, item.dstFallback);
        const sFit = computeModelFit(sSlot, {}, vpScale);
        const dFit = computeModelFit(dSlot, tCtx, vpScale);
        const effSc = clamp(dFit.sc * dmgMul, 0.42 * vpScale, 1.56 * vpScale);
        const maxRingCap = Math.max(dFit.fullW, dFit.fullH, 80 * vpScale) * 1.45;
        const capRing = (r) => Math.min(Math.max(0, r), maxRingCap);
        const srcPt = toWorld(sFit.mouthX, sFit.mouthY, w, h, 42);
        const dstPt = toWorld(dFit.x, dFit.centerY, w, h, 50);
        const footPt = toWorld(dFit.x, dFit.feetY, w, h, 20);
        const headPt = toWorld(dFit.x, dFit.headTopY, w, h, 56);
        const dx = dstPt.x;
        const dy = dstPt.y;
        const sx = srcPt.x;
        const sy = srcPt.y;
        const rx = dFit.rx;
        const ry = dFit.ry;
        const footRx = dFit.footRx;
        const fade = t > 0.72 ? (1 - t) / 0.28 : 1;
        const sc = effSc;

        if (family === 'hammer') {
          const swingT = easeInCubic(clamp(t / 0.36, 0, 1));
          props.arm.position.set(dx + 38 * sc, dy - 10 * sc, 55);
          props.arm.rotation.z = lerp(-1.45, 0.35, swingT);
          props.arm.scale.setScalar(sc);
          props.arm.visible = t < 0.68;
          props.shock.position.set(footPt.x, footPt.y, 25);
          const sr = capRing(Math.max(14 * vpScale, footRx * (0.45 + easeOutCubic(it) * 0.85)));
          props.shock.scale.set(sr, capRing(sr * (dFit.isWide ? 0.72 : 1)), 8 * vpScale);
          props.shock.visible = it > 0;
          for (const c of props.cracks) {
            c.wedge.visible = it > 0;
            c.wedge.position.set(footPt.x + Math.cos(c.a) * (16 + it * 24) * sc, footPt.y + Math.sin(c.a) * (6 + it * 10) * sc, 22);
            c.wedge.rotation.z = c.a;
            c.wedge.scale.set(36 * sc, 3 * sc, 4 * vpScale);
          }
          props.cloud.update(dx, footPt.y, 40, it, sc);
        } else if (family === 'beam') {
          const bt = Math.max(0.18, easeOutCubic(clamp(t / 0.24, 0, 1)));
          const vx = dx - sx;
          const vy = dy - sy;
          const len = Math.max(26 * vpScale, Math.hypot(vx, vy) * bt);
          const ang = Math.atan2(vy, vx);
          const mx = sx + vx * bt * 0.5;
          const my = sy + vy * bt * 0.5;
          props.grp.position.set(mx, my, 48);
          props.grp.rotation.z = ang - Math.PI * 0.5;
          const bw = (arch === 'hyperbeam' ? 12 : 9) * sc * (1 + Math.sin(t * 42) * 0.12);
          if (props.flamePuffs) {
            const puffSc = Math.min(sc, clamp(dFit.rad / 38, 0.45 * vpScale, 1.32 * vpScale));
            if (props.flameRim && props.flameCore) {
              props.flameRim.scale.set(bw * 1.15, len * 0.46, bw * 0.90);
              props.flameCore.scale.set(bw * 0.56, len * 0.44, bw * 0.56);
            }
            for (const fp of props.flamePuffs) {
              const u = fp.i / Math.max(1, props.flamePuffs.length - 1);
              const sway = Math.sin(u * 9 - t * 20) * (5 + u * 12) * puffSc;
              fp.p.position.set(sway, lerp(-len * 0.46, len * 0.46, u), Math.cos(u * 7 + t * 12) * 5);
              const sz = lerp(6.5, 19.5, Math.pow(u, 0.85)) * (0.88 + Math.sin(t * 28 + fp.i * 1.3) * 0.16) * puffSc;
              fp.p.scale.set(sz * 0.88, sz * 1.24, sz * 0.88);
              fp.p.rotation.set(0.18 * Math.sin(t * 8 + fp.i), t * 4 + fp.i, sway * 0.03);
            }
            if (props.flameSmoke) {
              for (const sm of props.flameSmoke) {
                const su = (sm.i + 0.5) / props.flameSmoke.length;
                const drift = (0.35 + t * 0.65) * 18 * puffSc * sm.side;
                sm.m.position.set(drift, lerp(-len * 0.32, len * 0.44, su) + t * 14 * vpScale, -6);
                const sSz = (5.5 + su * 6.5) * puffSc * (1 - t * 0.35);
                sm.m.scale.set(sSz, sSz * 0.92, sSz);
              }
            }
          } else {
            props.outer.scale.set(bw * 1.42, len, bw * 1.42);
            props.mid.scale.set(bw * 0.96, len, bw * 0.96);
            props.core.scale.set(bw * (arch === 'hyperbeam' ? 0.60 : 0.48), len, bw * (arch === 'hyperbeam' ? 0.60 : 0.48));
          }
          for (let i = 0; i < props.rings.length; i++) {
            const u = ((i / props.rings.length) + t * 1.9) % 1;
            props.rings[i].position.set(0, lerp(-len * 0.5, len * 0.5, u), 0);
            props.rings[i].rotation.x = Math.PI * 0.5;
            props.rings[i].rotation.z = t * 6 + i;
            const rs = capRing(props.flamePuffs ? lerp(10, 26, u) * sc : (bw * 1.65));
            props.rings[i].scale.set(rs, rs, Math.min(rs, 28 * vpScale));
          }
          props.flare.position.set(0, -len * 0.5, 6);
          const fs = (12 + Math.sin(t * 36) * 4) * sc;
          props.flare.scale.set(fs, fs, fs);
          props.flare.rotation.z = t * 10;
          props.cloud.update(dx, dy, 52, it, sc);
        } else if (family === 'blade') {
          for (let i = 0; i < props.blades.length; i++) {
            const b = props.blades[i];
            if (arch === 'blade_storm' || arch === 'petal_storm') {
              const a = (i / props.blades.length) * Math.PI * 2 + t * 8;
              const rad = (24 + easeOutCubic(clamp(t / 0.45, 0, 1)) * 62) * sc;
              b.position.set(dx + Math.cos(a) * rad, dy + Math.sin(a) * rad * 0.56, 55 + Math.sin(a) * 18);
              b.rotation.set(0.3, t * 8 + i, a);
              b.scale.setScalar(20 * sc);
            } else {
              const st = clamp((t - i * 0.06) / 0.42, 0, 1);
              b.visible = st > 0 && st < 1;
              b.position.set(dx + (i - (props.blades.length - 1) * 0.5) * 18 * sc, dy + lerp(-34, 34, st) * sc, 58);
              b.rotation.z = arch === 'cross_slash' ? (i === 0 ? -0.78 : 0.78) : -0.58;
              b.rotation.y = lerp(-1.1, 1.1, st);
              b.scale.setScalar(46 * sc * Math.sin(st * Math.PI + 0.1));
            }
          }
          props.cloud.update(dx, dy, 50, it, sc);
        } else if (family === 'jaw') {
          const snap = clamp(t / 0.45, 0, 1);
          const clampH = clamp(dFit.bodyH, 32 * vpScale, 124 * vpScale);
          const clampW = clamp(dFit.bodyW, 32 * vpScale, 118 * vpScale);
          const jGap = clamp(clampH * 0.42, 11 * vpScale, 44 * vpScale);
          const open = snap < 0.45
            ? lerp(jGap * 0.52, jGap * 1.15, easeOutCubic(snap / 0.45))
            : lerp(jGap * 1.15, Math.max(6 * vpScale, clampH * 0.14), easeInCubic((snap - 0.45) / 0.55));
          const tilt = snap < 0.45 ? 0.14 : lerp(0.14, 0.02, (snap - 0.45) / 0.55);
          const jScaleX = clamp(clampW / 58, 0.48 * vpScale, 1.38 * vpScale);
          const jScaleY = clamp(clampH / 64, 0.46 * vpScale, 1.28 * vpScale);
          const showJaws = t < 0.84;
          props.upper.visible = showJaws;
          props.lower.visible = showJaws;
          props.upper.position.set(dx, dy + open, 60);
          props.lower.position.set(dx, dy - open, 60);
          props.upper.rotation.z = tilt;
          props.lower.rotation.z = -tilt;
          props.upper.scale.set(jScaleX, jScaleY, jScaleY);
          props.lower.scale.set(jScaleX, jScaleY, jScaleY);
          if (props.chompFlash) {
            const cf = props.chompFlash;
            const inFlash = t >= 0.37 && t <= 0.64;
            cf.grp.visible = inFlash;
            if (inFlash) {
              const ft = t < 0.45
                ? easeOutCubic((t - 0.37) / 0.08)
                : 1 - easeInCubic((t - 0.45) / 0.19);
              const flashLen = clamp(Math.max(clampW, clampH) * 0.78, 28 * vpScale, 76 * vpScale) * (0.55 + ft * 0.65);
              const flashW = Math.max(5 * vpScale, flashLen * 0.20) * (0.4 + ft * 0.6);
              cf.grp.position.set(dx, dy, 66);
              cf.bladeA.scale.set(flashLen, flashW, 6 * vpScale);
              cf.bladeB.scale.set(flashLen * 0.88, flashW * 0.92, 6 * vpScale);
              const stS = Math.max(10 * vpScale, flashLen * 0.36) * ft;
              cf.star.scale.set(stS, stS, 6 * vpScale);
              cf.star.rotation.z = (t - 0.37) * 6;
            }
          }
          props.cloud.update(dx, dy, 55, it, sc);
        } else if (family === 'pierce') {
          const u = easeOutCubic(clamp(t / 0.42, 0, 1));
          if (props.segs) {
            for (let i = 0; i < props.segs.length; i++) {
              const f = (i + 1) / props.segs.length;
              const vis = f <= u * 1.25;
              props.segs[i].visible = vis;
              const sway = Math.sin(f * Math.PI * 3 - t * 14) * 20 * sc * Math.sin(f * Math.PI);
              props.segs[i].position.set(lerp(sx, dx, f) + sway, lerp(sy, dy, f) + Math.sin(f * Math.PI) * 24 * vpScale, 48);
              props.segs[i].scale.setScalar(14 * sc);
            }
          } else if (props.grp) {
            const px = lerp(sx, dx, arch === 'retreat_dash' ? 1 - u : u);
            const py = lerp(sy, dy, arch === 'retreat_dash' ? 1 - u : u);
            props.grp.position.set(px, py, 56);
            props.grp.rotation.z = arch === 'rollout' ? -t * 16 : Math.atan2(dy - sy, dx - sx);
            props.grp.rotation.x = arch === 'drill' ? t * 18 : 0;
            props.grp.scale.setScalar(sc);
          }
          props.cloud.update(dx, dy, 52, it, sc);
        } else if (family === 'punch') {
          const u = easeOutCubic(clamp(t / 0.34, 0, 1));
          if (arch === 'uppercut') {
            props.fist.position.set(dx, lerp(footPt.y - 10 * vpScale, dy + 42 * sc, u), 58);
            props.fist.rotation.z = 0;
          } else {
            props.fist.position.set(lerp(sx, dx, u), lerp(sy, dy, u), 58);
            props.fist.rotation.z = Math.atan2(dy - sy, dx - sx) - Math.PI * 0.5;
          }
          props.fist.scale.setScalar(sc * (1 + Math.sin(u * Math.PI) * 0.25));
          props.shock.position.set(dx, dy, 52);
          const sr = capRing((14 + easeOutCubic(it) * 44) * sc);
          props.shock.scale.set(sr, sr, 6 * vpScale);
          props.shock.visible = it > 0;
          props.cloud.update(dx, dy, 54, it, sc);
        } else if (family === 'meteor') {
          for (const m of props.meteors) {
            const pt = clamp((t - m.start) / 0.44, 0, 1);
            m.gItem.visible = pt > 0 && pt < 1;
            if (!m.gItem.visible) continue;
            const q = pt * (0.62 + 0.38 * pt);
            const ex = dx + m.exOff * sc;
            const ey = dy + m.eyOff * sc;
            const msx = ex + 110 * sc;
            const msy = ey + 170 * sc;
            m.gItem.position.set(lerp(msx, ex, q), lerp(msy, ey, q), 64);
            m.gItem.rotation.z = pt * 4;
            m.gItem.scale.setScalar(sc);
          }
          props.craterRing.visible = it > 0;
          props.craterRing.position.set(footPt.x, footPt.y, 24);
          const cr = capRing((16 + easeOutCubic(it) * 50) * sc);
          props.craterRing.scale.set(cr, capRing(cr * (dFit.isWide ? 0.72 : 1)), 6 * vpScale);
          props.cloud.update(dx, footPt.y, 44, it, sc);
        } else if (family === 'sky_earth') {
          if (props.g1) {
            props.g1.position.set(dx - 24 * sc, dy, 56);
            props.g2.position.set(dx + 26 * sc, dy + 8 * sc, 56);
            props.g1.scale.setScalar(34 * sc);
            props.g2.scale.setScalar(28 * sc);
            props.g1.rotation.z = t * Math.PI * 3;
            props.g2.rotation.z = -t * Math.PI * 3.7;
          } else if (props.pillar) {
            const wP = Math.sin(clamp(t * 1.4, 0, 1) * Math.PI) * sc;
            props.pillar.position.set(dx, dy + 80 * sc, 45);
            props.core.position.set(dx, dy + 80 * sc, 47);
            props.pillar.scale.set(28 * Math.max(0.1 * vpScale, wP), 260 * vpScale, 28 * Math.max(0.1 * vpScale, wP));
            props.core.scale.set(12 * Math.max(0.1 * vpScale, wP), 260 * vpScale, 12 * Math.max(0.1 * vpScale, wP));
            props.halo.position.set(footPt.x, footPt.y, 26);
            const hr = capRing((18 + easeOutCubic(t) * 52) * sc);
            props.halo.scale.set(hr, capRing(hr * (dFit.isWide ? 0.72 : 1)), 6 * vpScale);
          } else if (props.slabs) {
            for (const s of props.slabs) {
              const dist = easeOutCubic(t) * 52 * sc;
              s.slab.position.set(footPt.x + Math.cos(s.a) * dist, footPt.y + Math.sin(s.a) * dist * 0.40 + Math.sin(t * Math.PI) * 12 * vpScale, 30);
              s.slab.scale.set(28 * sc, 12 * sc, 10 * vpScale);
              s.slab.rotation.set(0.3, s.a, Math.sin(t * Math.PI) * 0.45);
            }
          } else if (props.core) {
            props.core.position.set(dx, arch === 'sky_dive' ? lerp(dy + 170 * sc, dy, easeInCubic(clamp(t / 0.44, 0, 1))) : dy, 58);
            const s = (arch === 'sky_dive' ? 28 : 16 + easeOutCubic(t) * 32) * sc;
            props.core.scale.setScalar(s);
            props.core.rotation.set(t * 6, t * 8, 0);
            props.halo.position.set(footPt.x, footPt.y, 26);
            const hr = capRing((18 + easeOutCubic(t) * 54) * sc);
            props.halo.scale.set(hr, capRing(hr * (dFit.isWide ? 0.72 : 1)), 6 * vpScale);
          }
          props.cloud.update(dx, footPt.y, 44, it, sc);
        } else if (family === 'wave') {
          if (props.rings) {
            for (let i = 0; i < props.rings.length; i++) {
              const f = i / Math.max(1, props.rings.length - 1);
              const rr = capRing((arch === 'tornado' ? lerp(20, 62, f) : lerp(58, 32, f)) * sc);
              props.rings[i].position.set(dx + Math.sin(t * 10 + i) * 6 * vpScale, lerp(footPt.y, dy + 42 * sc, f), 42);
              props.rings[i].scale.set(rr, rr, 10 * vpScale);
              props.rings[i].rotation.z = t * (i % 2 === 0 ? 8 : -8);
            }
          } else if (props.drops) {
            for (const d of props.drops) {
              d.m.position.set(dx + Math.cos(d.a) * (18 + t * 56) * sc, dy + Math.sin(d.a) * (14 + t * 44) * sc + Math.sin(t * Math.PI) * 28 * vpScale, 52);
              d.m.scale.setScalar(d.s * (1 - t * 0.4) * sc);
            }
          } else if (props.bars) {
            const wx = lerp(sx, dx, easeOutCubic(clamp(t / 0.56, 0, 1)));
            const wy = lerp(sy, dy, easeOutCubic(clamp(t / 0.56, 0, 1)));
            for (let i = 0; i < props.bars.length; i++) {
              const off = (i - 3) * 14 * sc;
              props.bars[i].position.set(wx + off, wy + Math.sin(t * 14 + i * 0.9) * 18 * sc, 52);
              props.bars[i].rotation.x = Math.sin(t * 10 + i) * 0.35;
              props.bars[i].scale.set(14 * sc, (30 + Math.sin(i + t * 12) * 10) * sc, 16 * sc);
            }
          }
          props.cloud.update(dx, dy, 48, it, sc);
        } else if (family === 'bolt_frost') {
          if (props.shards) {
            for (let i = 0; i < props.shards.length; i++) {
              const sh = props.shards[i];
              const pt = clamp((t - i * 0.05) / 0.52, 0, 1);
              sh.s.visible = pt > 0 && pt < 1;
              sh.s.position.set(lerp(sx + sh.off * vpScale, dx + sh.off * 0.7 * vpScale, pt), lerp(sy + (arch === 'blizzard' ? 60 * vpScale : 0), dy, pt), 56);
              sh.s.scale.set(10 * sc, 22 * sc, 10 * sc);
              sh.s.rotation.set(pt * 6, pt * 8, 0.7);
            }
          } else if (props.rings) {
            for (let i = 0; i < props.rings.length; i++) {
              const rt = clamp((t - i * 0.14) / 0.65, 0, 1);
              props.rings[i].visible = rt > 0 && rt < 1;
              const rs = capRing((18 + easeOutCubic(rt) * 76) * sc);
              props.rings[i].position.set(dx, dy, 52);
              props.rings[i].scale.set(rs, rs, 10 * vpScale);
              props.rings[i].rotation.z = rt * 4;
            }
          } else if (props.segs) {
            const flick = Math.sin(t * 48) > -0.35;
            for (let i = 0; i < props.segs.length; i++) {
              const f0 = i / props.segs.length;
              const f1 = (i + 1) / props.segs.length;
              const bx = dx + props.segs[i].zig * sc * (i === 0 || i === props.segs.length - 1 ? 0.2 : 1);
              const by = lerp(dy + 190 * sc, footPt.y, (f0 + f1) * 0.5);
              props.segs[i].b.visible = flick && t < 0.76;
              props.segs[i].b.position.set(bx, by, 62);
              props.segs[i].b.scale.set(10 * sc, 34 * sc, 10 * sc);
              props.segs[i].b.rotation.z = i % 2 === 0 ? -0.32 : 0.32;
            }
            props.halo.position.set(footPt.x, footPt.y, 26);
            const hr = capRing((14 + easeOutCubic(it) * 46) * sc);
            props.halo.scale.set(hr, capRing(hr * (dFit.isWide ? 0.72 : 1)), 6 * vpScale);
          }
          props.cloud.update(dx, dy, 54, it, sc);
        } else if (family === 'cosmic') {
          if (props.outer) {
            const cRad = capRing(Math.max(24 * vpScale, Math.max(rx, ry) * 1.15));
            props.outer.position.set(dx, dy, 58);
            props.inner.position.set(dx, dy, 56);
            props.hand1.position.set(dx, dy, 60);
            props.hand2.position.set(dx, dy, 60);
            const s = (0.85 + Math.sin(t * Math.PI) * 0.22) * (cRad / 54);
            const oR = capRing(54 * s);
            const iR = capRing(40 * s);
            props.outer.scale.set(oR, oR, oR);
            props.inner.scale.set(iR, iR, iR);
            props.inner.rotation.z = -t * Math.PI * 2;
            props.hand1.rotation.z = -t * Math.PI * (arch === 'roar_time' ? 5.5 : 3.5);
            props.hand2.rotation.z = -t * Math.PI * 1.8;
            props.hand1.scale.set(4.5 * Math.max(0.6 * vpScale, s), Math.min(oR * 0.72, 38 * Math.max(0.6 * vpScale, s)), 4 * vpScale);
            props.hand2.scale.set(3.5 * Math.max(0.6 * vpScale, s), Math.min(oR * 0.50, 26 * Math.max(0.6 * vpScale, s)), 4 * vpScale);
          } else if (props.rift) {
            const open = Math.sin(clamp(t * 1.3, 0, 1) * Math.PI);
            const rw = capRing(Math.max(30 * vpScale, rx * 1.42) * Math.max(0.2, open));
            const rh = capRing(Math.max(10 * vpScale, ry * 0.42) * Math.max(0.2, open));
            props.rift.position.set(dx, dy, 60);
            props.rimR.position.set(dx, dy, 59);
            props.rift.scale.set(rw, rh, 8 * vpScale);
            props.rimR.scale.set(capRing(rw * 0.72), capRing(rh * 0.80), 8 * vpScale);
          } else if (props.moon) {
            props.moon.position.set(dx + rx * 0.65, headPt.y + 42 * vpScale, 60);
            props.moon.scale.set(34 * sc, 34 * sc, 24 * sc);
            props.moon.rotation.z = Math.sin(t * 4) * 0.14;
            props.col.position.set(dx + rx * 0.16, (headPt.y + dy) * 0.5 + 16 * vpScale, 48);
            props.col.scale.set(clamp(rx * 0.65, 16 * vpScale, 44 * vpScale), Math.max(96 * vpScale, dFit.bodyH + 92 * vpScale), clamp(rx * 0.65, 16 * vpScale, 44 * vpScale));
          } else if (props.rings) {
            for (let i = 0; i < props.rings.length; i++) {
              const s = (arch === 'psy_crush' ? (1.15 - t * 0.35) : (0.8 + t * 0.3)) * sc;
              const rr = capRing((34 + i * 12) * s);
              props.rings[i].position.set(dx, dy, 54);
              props.rings[i].scale.set(rr, rr, Math.min(rr, 30 * vpScale));
              props.rings[i].rotation.set(t * (2.5 + i), t * (3.2 - i * 0.6), i * 1.1);
            }
            props.core.position.set(dx, dy, 56);
            props.core.scale.setScalar(16 * sc);
            props.core.rotation.set(t * 5, t * 6, 0);
          }
          props.cloud.update(dx, dy, 52, it, sc);
        } else if (family === 'mystic') {
          if (props.net) {
            const ns = easeOutCubic(clamp(t * 1.8, 0, 1)) * sc;
            props.net.position.set(dx, dy, 56);
            props.net2.position.set(dx, dy, 56);
            const n1 = capRing(46 * ns);
            const n2 = capRing(24 * ns);
            props.net.scale.set(n1, n1, 10 * vpScale);
            props.net2.scale.set(n2, n2, 10 * vpScale);
          } else if (arch === 'sonic_wave' && props.orbs) {
            for (let i = 0; i < props.orbs.length; i++) {
              const u = clamp((t - i * 0.12) / 0.56, 0, 1);
              props.orbs[i].visible = u > 0 && u < 1;
              props.orbs[i].position.set(lerp(sx, dx, u), lerp(sy, dy, u), 54);
              const rs = capRing((14 + u * 34) * sc);
              props.orbs[i].scale.set(rs, rs, 8 * vpScale);
            }
          } else if (arch === 'drain' && props.orbs) {
            for (let i = 0; i < props.orbs.length; i++) {
              const u = clamp((t - i * 0.06) / 0.52, 0, 1);
              props.orbs[i].visible = u > 0 && u < 1;
              const q = easeInOutQuad(u);
              props.orbs[i].position.set(lerp(dx, sx, q) + Math.sin(q * Math.PI) * 32 * vpScale * (i % 2 === 0 ? 1 : -1), lerp(dy, sy, q), 56);
              props.orbs[i].scale.setScalar(10 * sc);
              props.orbs[i].rotation.z = u * 8;
            }
          } else if (props.orbs) {
            for (let i = 0; i < props.orbs.length; i++) {
              const a = (i / props.orbs.length) * Math.PI * 2 + t * 4;
              props.orbs[i].position.set(dx + Math.cos(a) * 42 * sc, dy + Math.sin(a) * 18 * sc + t * 28 * vpScale, 54);
              props.orbs[i].scale.setScalar(10 * sc);
              props.orbs[i].rotation.y = t * 5 + i;
            }
          }
          props.cloud.update(dx, dy, 48, it, sc);
        } else {
          // projectile
          for (const sh of props.shots) {
            const u = clamp((t - sh.delay) / 0.44, 0, 1);
            sh.m.visible = u > 0 && u < 1;
            if (!sh.m.visible) continue;
            const px = lerp(sx, dx, u) + Math.sin(u * Math.PI) * sh.arcSide * sc;
            const py = lerp(sy, dy, u) + Math.sin(u * Math.PI) * 36 * sc;
            sh.m.position.set(px, py, 60);
            sh.m.scale.setScalar(sh.s * sc);
            if (arch === 'shuriken') sh.m.rotation.z = t * 18;
            else if (arch === 'coin_toss' || arch === 'dice_roll') { sh.m.rotation.x = t * 14; sh.m.rotation.y = t * 11; }
            else sh.m.rotation.y = t * 8;
          }
          props.cloud.update(dx, dy, 52, it, sc);
        }

        // Update organic family-tailored attacker->defender connector (non-beam)
        if (props.connector) {
          const cn = props.connector;
          const dist = Math.hypot(dx - sx, dy - sy);
          const showConn = t >= 0.02 && t <= 0.68 && dist >= 22 * vpScale;
          cn.grp.visible = showConn;
          if (showConn) {
            const p0x = cn.reverseFlow ? dx : sx;
            const p0y = cn.reverseFlow ? dy : sy;
            const p2x = cn.reverseFlow ? sx : dx;
            const p2y = cn.reverseFlow ? sy : dy;
            const dirX = p2x - p0x;
            const dirY = p2y - p0y;
            const nLen = Math.max(1, Math.hypot(dirX, dirY));
            const perpX = -dirY / nLen;
            const perpY = dirX / nLen;

            if (cn.style === 'parabolic_lob') {
              // High curved parabolic ember/ability lob lifting well over the Active lane!
              const arcLiftY = (94 + Math.min(82, dist * 0.22)) * vpScale;
              const arcLiftZ = 148 * vpScale;
              const latBow = Math.sign(dirX || cn.sideSign) * 24 * vpScale;
              const evalLob = (u) => {
                const sCurve = Math.sin(u * Math.PI);
                return {
                  x: lerp(p0x, p2x, u) + perpX * latBow * sCurve,
                  y: lerp(p0y, p2y, u) + arcLiftY * sCurve,
                  z: lerp(52, 56, u) + arcLiftZ * sCurve
                };
              };
              const headU = easeInOutQuad(clamp((t - 0.02) / 0.42, 0, 1));
              const hp = evalLob(headU);
              const hpPrev = evalLob(Math.max(0, headU - 0.04));
              const hAng = Math.atan2(hp.y - hpPrev.y, hp.x - hpPrev.x) - Math.PI * 0.5;
              if (cn.head) {
                cn.head.visible = t < 0.52;
                cn.head.position.set(hp.x, hp.y, hp.z);
                const hs = (12 + Math.sin(t * 26) * 2.2) * vpScale * (1 - clamp((t - 0.38) / 0.16, 0, 0.5));
                cn.head.scale.set(hs * 0.9, hs * 1.35, hs * 0.9);
                cn.head.rotation.set(0, t * 8, hAng);
              }
              for (const nd of cn.nodes) {
                const tu = headU - (nd.i + 1) * 0.068;
                const vis = tu > 0.01 && tu < 0.99 && t < 0.62;
                nd.m.visible = vis;
                if (!vis) continue;
                const q = evalLob(tu);
                const qNext = evalLob(Math.min(1, tu + 0.03));
                const ang = Math.atan2(qNext.y - q.y, qNext.x - q.x) - Math.PI * 0.5;
                const decay = 1 - (nd.i / nd.n) * 0.68;
                const ps = (8.5 * decay + Math.sin(t * 22 + nd.i) * 1.2) * vpScale;
                nd.m.position.set(q.x, q.y, q.z - 2);
                nd.m.scale.set(ps, ps * (nd.i === 0 ? 1.25 : 1.0), ps);
                nd.m.rotation.set(0, 0, ang);
              }
              for (const wp of cn.wisps) {
                const wu = headU - (wp.i + 1.5) * 0.09;
                const vis = wu > 0.04 && wu < 0.96 && t < 0.66;
                wp.m.visible = vis;
                if (!vis) continue;
                const q = evalLob(wu);
                const ws = (6.2 - wp.i * 0.8) * vpScale * (1 - clamp((t - 0.44) / 0.24, 0, 0.7));
                wp.m.position.set(q.x + wp.driftX * vpScale * (t * 0.8), q.y + (10 + wp.i * 5) * vpScale * t, q.z - 6);
                wp.m.scale.setScalar(Math.max(2 * vpScale, ws));
              }
            } else {
              const bow = cn.bowMul * vpScale * cn.sideSign;
              const cx = (p0x + p2x) * 0.5 + (family === 'meteor' ? 0 : perpX * bow);
              const cy = (p0y + p2y) * 0.5 + (family === 'meteor' ? Math.abs(bow) : perpY * bow);
              const evalB = (u) => {
                const inv = 1 - u;
                return {
                  x: inv * inv * p0x + 2 * inv * u * cx + u * u * p2x,
                  y: inv * inv * p0y + 2 * inv * u * cy + u * u * p2y
                };
              };
              const headU = easeOutCubic(clamp((t - 0.02) / 0.34, 0, 1));
              const tailU = easeInCubic(clamp((t - 0.22) / 0.42, 0, 1));
              const span = Math.max(0.08, headU - tailU);

              if (cn.style === 'flame_teardrop') {
                // Pulsing tapered flame teardrops + small trailing smoke/ember wisps
                for (const nd of cn.nodes) {
                  const f = 1 - nd.i / Math.max(1, nd.n);
                  const u = clamp(tailU + f * span, 0, 1);
                  const vis = headU > tailU + 0.03 && u > 0.01 && u < 0.99;
                  nd.m.visible = vis;
                  if (!vis) continue;
                  const q = evalB(u);
                  const qNext = evalB(Math.min(1, u + 0.035));
                  const sway = Math.sin(u * 10 - t * 18 + nd.i) * 7 * vpScale;
                  const ang = Math.atan2(qNext.y - q.y, qNext.x - q.x) - Math.PI * 0.5;
                  const pulse = (0.85 + Math.sin(t * 28 + nd.i * 1.4) * 0.22);
                  const sz = lerp(6.8, 13.8, f) * pulse * vpScale * (1 - tailU * 0.35);
                  nd.m.position.set(q.x + perpX * sway, q.y + perpY * sway, 46 + f * 6);
                  nd.m.scale.set(sz * 0.85, sz * 1.42, sz * 0.85);
                  nd.m.rotation.set(0, t * 5 + nd.i, ang);
                }
                for (const wp of cn.wisps) {
                  const wu = clamp(tailU + (0.18 + (wp.i / wp.n) * 0.62) * span, 0, 1);
                  const vis = headU > tailU + 0.06 && t < 0.64;
                  wp.m.visible = vis;
                  if (!vis) continue;
                  const q = evalB(wu);
                  const ws = (5.4 + wp.i * 0.9) * vpScale * (1 - tailU * 0.55);
                  wp.m.position.set(q.x + wp.driftX * vpScale * t, q.y + (12 + wp.i * 6) * vpScale * t, 40);
                  wp.m.scale.setScalar(Math.max(2 * vpScale, ws));
                }
              } else if (cn.style === 'crescent_dash') {
                // Sleek tapered crescent dashes for slash / claw / blade / melee
                for (const nd of cn.nodes) {
                  const f = (nd.i + 0.5) / nd.n;
                  const u = clamp(tailU + f * span, 0, 1);
                  const vis = headU > tailU + 0.03 && t < 0.56;
                  nd.m.visible = vis;
                  if (!vis) continue;
                  const q = evalB(u);
                  const qNext = evalB(Math.min(1, u + 0.04));
                  const ang = Math.atan2(qNext.y - q.y, qNext.x - q.x);
                  const dashS = (12 + Math.sin(f * Math.PI) * 10) * vpScale * (1 - tailU * 0.45);
                  const lateral = (nd.i % 2 === 0 ? 1 : -1) * 5 * vpScale;
                  nd.m.position.set(q.x + perpX * lateral, q.y + perpY * lateral, 48 + nd.i);
                  if (family === 'blade') {
                    nd.m.scale.set(dashS * 1.05, dashS * 0.88, 6 * vpScale);
                    nd.m.rotation.set(0.22, 0, ang);
                  } else {
                    nd.m.scale.set(dashS * 1.45, dashS * 0.34, 5 * vpScale);
                    nd.m.rotation.set(0, 0, ang);
                  }
                }
              } else {
                // Organic tapered energy droplet stream
                for (const nd of cn.nodes) {
                  const f = 1 - nd.i / Math.max(1, nd.n);
                  const u = clamp(tailU + f * span, 0, 1);
                  const vis = headU > tailU + 0.03 && u > 0.01 && u < 0.99;
                  nd.m.visible = vis;
                  if (!vis) continue;
                  const q = evalB(u);
                  const qNext = evalB(Math.min(1, u + 0.04));
                  const ang = Math.atan2(qNext.y - q.y, qNext.x - q.x) - Math.PI * 0.5;
                  const sz = lerp(6.2, 11.8, f) * vpScale * (1 - tailU * 0.40);
                  nd.m.position.set(q.x, q.y, 46 + f * 4);
                  nd.m.scale.set(sz * 0.82, sz * 1.32, sz * 0.82);
                  nd.m.rotation.set(0, t * 4 + nd.i, ang);
                }
              }
            }
          }
        }

        // Update subtle floor scorch / ember crater ring on heavy fire & ground hits
        if (props.scorch) {
          const scFx = props.scorch;
          const scT = clamp((it - 0.04) / 0.92, 0, 1);
          const showSc = scT > 0 && scT < 1;
          scFx.grp.visible = showSc;
          if (showSc) {
            const exp = easeOutCubic(clamp(scT / 0.32, 0, 1));
            const crX = capRing(Math.max(22 * vpScale, footRx * (0.78 + exp * 0.44)));
            const crY = capRing(crX * (dFit.isWide ? 0.68 : 0.80));
            scFx.craterDisc.position.set(footPt.x, footPt.y + 1, 18);
            scFx.craterDisc.scale.set(crX, crY, 1);
            scFx.emberRing.position.set(footPt.x, footPt.y + 2, 19);
            scFx.emberRing.scale.set(capRing(crX * 0.92), capRing(crY * 0.92), 4 * vpScale);
            scFx.emberRing.rotation.z = scT * 0.6;
            for (const fl of scFx.flecks) {
              const rad = capRing(crX * (0.68 + scT * 0.34));
              fl.m.position.set(
                footPt.x + Math.cos(fl.a + scT * 1.1) * rad,
                footPt.y + (3 + scT * 20 * fl.hBias) * vpScale,
                25
              );
              fl.m.scale.setScalar((4.6 * (1 - scT * 0.65)) * vpScale);
              fl.m.rotation.set(scT * 4, fl.a, scT * 3);
            }
          }
        }

        // Update brief elemental hit afterglow on feetY
        if (props.afterglow) {
          const ag = props.afterglow;
          const agT = clamp((it - 0.14) / 0.84, 0, 1);
          const showAg = agT > 0 && agT < 1;
          ag.rim.visible = showAg;
          ag.ring.visible = showAg;
          if (showAg) {
            const pulse = 0.72 + easeOutCubic(agT) * 0.52;
            const arX = capRing(Math.max(18 * vpScale, footRx * pulse));
            const arY = capRing(arX * (dFit.isWide ? 0.72 : 0.86));
            ag.rim.position.set(footPt.x, footPt.y + 3, 21);
            ag.ring.position.set(footPt.x, footPt.y + 3, 22);
            ag.rim.scale.set(capRing(arX * 1.07), capRing(arY * 1.07), 5 * vpScale);
            ag.ring.scale.set(arX, arY, 5 * vpScale);
            ag.rim.rotation.z = agT * 1.2;
            ag.ring.rotation.z = agT * 1.2;
          }
          for (const mo of ag.motes) {
            mo.m.visible = showAg;
            if (!showAg) continue;
            const ang = mo.a + agT * 2.4;
            const rad = capRing(footRx * (0.78 + agT * 0.25));
            mo.m.position.set(footPt.x + Math.cos(ang) * rad, footPt.y + (8 + agT * 30 * mo.hMul) * vpScale, 36);
            mo.m.scale.setScalar((6.8 * (1 - agT * 0.5)) * vpScale);
            mo.m.rotation.set(agT * 5, ang, agT * 4);
          }
        }

        // Update enemy-adaptive 3D attachments
        if (props.shieldDome) {
          props.shieldDome.visible = it > 0;
          const dirSign = sy > dy ? -1 : 1;
          props.shieldDome.position.set(dx, dy + dirSign * Math.min(18 * vpScale, ry * 0.35), 64);
          const domeMul = 1.12 + it * 0.24;
          props.shieldDome.scale.set(
            capRing(Math.max(18 * vpScale, rx * domeMul)),
            capRing(Math.max(18 * vpScale, ry * domeMul)),
            capRing(Math.max(18 * vpScale, Math.max(rx, ry) * 0.92))
          );
          props.shieldDome.rotation.y = t * 2.2;
        }
        if (props.weakRing) {
          props.weakRing.visible = it > 0;
          props.weakRing.position.set(dx, dy, 62);
          props.weakRing.scale.set(
            capRing(rx * (0.65 + easeOutCubic(it) * 0.85)),
            capRing(ry * (0.65 + easeOutCubic(it) * 0.85)),
            7 * vpScale
          );
          props.weakShards.update(dx, dy, 64, it, sc);
        }
        if (props.reticle) {
          props.reticle.visible = t < 0.84;
          props.reticle.position.set(dx, dy, 68);
          const rBase = Math.max(16 * vpScale, Math.max(rx, ry) * 0.9);
          const rr = capRing(lerp(rBase * 1.48, rBase * 0.86, easeOutCubic(clamp(t / 0.36, 0, 1))));
          props.reticle.scale.set(rr, rr, 8 * vpScale);
          props.reticle.rotation.z = t * 4;
        }
        if (props.bossRing) {
          props.bossRing.visible = it > 0;
          props.bossRing.position.set(footPt.x, footPt.y, 26);
          const brX = capRing(Math.max(22 * vpScale, footRx * (0.72 + easeOutCubic(it) * 0.72)));
          props.bossRing.scale.set(brX, capRing(brX * (dFit.isWide ? 0.75 : 1)), 7 * vpScale);
        }
        if (props.antiAirJet) {
          const jt = clamp((t - item.impactFrac * 0.4) / 0.56, 0, 1);
          props.antiAirJet.visible = jt > 0 && jt < 1;
          const jetH = Math.max(12 * vpScale, Math.abs(dy - footPt.y) * 1.15);
          props.antiAirJet.position.set(dx, (footPt.y + dy) * 0.5, 42);
          props.antiAirJet.scale.set(22 * sc * (1 - jt * 0.35), jetH, 22 * sc);
        }
        if (props.reactCloud) {
          props.reactCloud.update(dx, dy, 58, it, sc);
        }

        setFade(mt, fade);
        return true;
      }
    };

    activeFx.push(item);
    return { id: item.id, duration: item.duration, impactDelayMs: item.impactDelayMs };
  }

  function triggerAttack(ev, src, dst, targetCtx = {}, moveSpec = null, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0, impactDelayMs: 0 };
    return buildAttackNode(ev, src, dst, targetCtx, moveSpec, animScale, startMs);
  }

  function triggerAbilityBurst(abilitySpec = {}, src, dst, targetCtx = {}, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0, impactDelayMs: 0 };
    const moveLikeSpec = {
      name: abilitySpec.name || '',
      type: abilitySpec.type || 'colorless',
      archetype: abilitySpec.vfxArchetype || abilitySpec.archetype || 'aura_burst',
      palette: abilitySpec.palette || AURA_DEFAULT_PALETTES[abilitySpec.auraStyle] || TYPE_PALETTES.colorless,
      durationMul: 0.92,
      seed: abilitySpec.seed || hashStr(abilitySpec.name || 'ability')
    };
    return buildAttackNode({ name: moveLikeSpec.name, damage: targetCtx?.damage || 20, energyType: moveLikeSpec.type, _isAbilityBurst: true }, src, dst, targetCtx, moveLikeSpec, animScale, startMs);
  }

  function triggerEnergy(src, dst, energyType = 'colorless', animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(720 * clamp(animScale || 1, 0.2, 3));
    const pal = TYPE_PALETTES[normType(energyType)] || TYPE_PALETTES.colorless;
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const orb = addOutlinedMesh(root, geo.octa, mt.lit(pal[0], { emissiveIntensity: 0.72 }), 'octa', pal[3], mt);
    orb.scale.setScalar(18);
    const ring = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.92 }));
    ring.rotation.x = Math.PI * 0.42;
    root.add(ring);
    const rng = mulberry32(hashStr(`energy|${energyType}`));
    const cloud = makeParticleCloud(root, 8, 'octa', pal, rng, mt, { minSize: 3, maxSize: 6, maxSpd: 90, upBias: 20, gravity: -40 });
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'energy',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const dSlot = resolveSlot(slotCoordsMap, dst?.side !== undefined ? dst : null, dst);
        const dFit = computeModelFit(dSlot, {}, vpScale);
        const maxCap = Math.max(dFit.fullW, dFit.fullH, 80 * vpScale) * 1.45;
        const sPt = toWorld(src.x, src.y, w, h, 50);
        const dPt = toWorld(dFit.x, dFit.centerY, w, h, 56);
        const travel = clamp(t / 0.58, 0, 1);
        const q = easeInOutQuad(travel);
        orb.visible = t <= 0.62;
        orb.position.set(lerp(sPt.x, dPt.x, q), lerp(sPt.y, dPt.y, q) + Math.sin(q * Math.PI) * 76 * vpScale, 60);
        orb.scale.setScalar(clamp(16 * dFit.sc, 11 * vpScale, 24 * vpScale));
        orb.rotation.set(t * 9, t * 11, 0);
        const bt = clamp((t - 0.58) / 0.42, 0, 1);
        ring.visible = bt > 0;
        ring.position.set(dPt.x, dPt.y, 44);
        const rs = Math.min(maxCap, Math.max(14 * vpScale, dFit.rx * (0.45 + easeOutCubic(bt) * 0.85)));
        ring.scale.set(rs, Math.min(maxCap, rs * (dFit.isWide ? 0.72 : 1)), 8 * vpScale);
        cloud.update(dPt.x, dPt.y, 52, bt, clamp(dFit.sc, 0.55 * vpScale, 1.3 * vpScale));
        setFade(mt, bt > 0.55 ? (1 - bt) / 0.45 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerHeal(dst, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(920 * clamp(animScale || 1, 0.2, 3));
    const pal = ['#22c55e', '#86efac', '#dcfce7', '#14532d'];
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const hearts = [];
    for (let i = 0; i < 6; i++) {
      const m = addOutlinedMesh(root, geo.heart, mt.lit(i % 2 === 0 ? pal[0] : pal[1], { emissiveIntensity: 0.62 }), null, pal[3], mt);
      m.scale.setScalar(11);
      hearts.push({ m, a: (i / 6) * Math.PI * 2 });
    }
    const ring = new THREE.Mesh(geo.torusThin, mt.basic(pal[1], { opacity: 0.9 }));
    ring.rotation.x = Math.PI * 0.42;
    root.add(ring);
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'heal',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const dSlot = resolveSlot(slotCoordsMap, dst?.side !== undefined ? dst : null, dst);
        const dFit = computeModelFit(dSlot, {}, vpScale);
        const maxCap = Math.max(dFit.fullW, dFit.fullH, 80 * vpScale) * 1.45;
        const pt = toWorld(dFit.x, dFit.centerY, w, h, 50);
        const footPt = toWorld(dFit.x, dFit.feetY, w, h, 30);
        ring.position.set(footPt.x, footPt.y, 30);
        const rs = Math.min(maxCap, Math.max(18 * vpScale, dFit.footRx * (0.5 + easeOutCubic(t) * 0.85)));
        ring.scale.set(rs, rs, 8 * vpScale);
        for (const hr of hearts) {
          const a = hr.a + t * 3.8;
          hr.m.position.set(pt.x + Math.cos(a) * clamp(dFit.rx * 0.92, 18 * vpScale, 48 * vpScale), footPt.y + t * Math.max(48 * vpScale, dFit.bodyH + 20 * vpScale), 56 + Math.sin(a) * 18 * vpScale);
          hr.m.scale.setScalar(clamp(10 * dFit.sc, 6.5 * vpScale, 14 * vpScale));
          hr.m.rotation.y = a;
        }
        setFade(mt, t > 0.65 ? (1 - t) / 0.35 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerEvolve(dst, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(980 * clamp(animScale || 1, 0.2, 3));
    const pal = ['#2563eb', '#93c5fd', '#fef08a', '#1e3a8a'];
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const cubes = [];
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(geo.octa, mt.lit(i % 2 === 0 ? pal[2] : pal[1], { emissiveIntensity: 0.72 }));
      m.scale.setScalar(6);
      root.add(m);
      cubes.push({ m, strand: i % 2, u: Math.floor(i / 2) / 8 });
    }
    const haloRim = new THREE.Mesh(geo.torusThin, mt.basic('#0f172a', { opacity: 0.72, depthWrite: false }));
    haloRim.rotation.x = Math.PI * 0.42;
    const halo = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.95 }));
    halo.rotation.x = Math.PI * 0.42;
    const crownRim = new THREE.Mesh(geo.hexRing, mt.basic('#0f172a', { opacity: 0.92, depthWrite: false }));
    crownRim.rotation.x = Math.PI * 0.42;
    crownRim.scale.set(25, 25, 18);
    const crown = addSilhouetteMesh(
      root,
      geo.hexRing,
      mt.lit('#f59e0b', { emissive: '#fbbf24', metalness: 0.72, emissiveIntensity: 0.56 }),
      '#0f172a',
      mt,
      1.12,
      0.92
    );
    crown.rotation.x = Math.PI * 0.42;
    crown.scale.set(22, 22, 16);
    root.add(haloRim, halo, crownRim);
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'evolve',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const dSlot = resolveSlot(slotCoordsMap, dst?.side !== undefined ? dst : null, dst);
        const dFit = computeModelFit(dSlot, {}, vpScale);
        const maxCap = Math.max(dFit.fullW, dFit.fullH, 80 * vpScale) * 1.45;
        const footPt = toWorld(dFit.x, dFit.feetY, w, h, 48);
        const headPt = toWorld(dFit.x, dFit.headTopY, w, h, 60);
        const spanH = Math.max(58 * vpScale, (headPt.y - footPt.y) + 26 * vpScale);
        for (const c of cubes) {
          const ang = c.strand * Math.PI + t * 8 + c.u * Math.PI * 3;
          c.m.position.set(footPt.x + Math.cos(ang) * clamp(lerp(dFit.rx * 1.15, dFit.rx * 0.45, c.u), 16 * vpScale, 58 * vpScale), footPt.y + ((c.u + t) % 1) * spanH, 54 + Math.sin(ang) * 20 * vpScale);
          c.m.scale.setScalar(6 * vpScale);
          c.m.rotation.y = ang;
        }
        const haloY = footPt.y + t * spanH * 0.65;
        haloRim.position.set(footPt.x, haloY, 47);
        halo.position.set(footPt.x, haloY, 48);
        const hs = Math.min(maxCap, Math.max(18 * vpScale, dFit.rx * (0.72 + Math.sin(t * Math.PI) * 0.55)));
        haloRim.scale.set(Math.min(maxCap, hs * 1.07), Math.min(maxCap, hs * 1.07), 9 * vpScale);
        halo.scale.set(hs, hs, 8 * vpScale);
        const crownY = headPt.y + (18 + Math.sin(t * Math.PI) * 10) * vpScale;
        const cs = Math.min(maxCap, clamp(20 * dFit.sc, 14 * vpScale, 28 * vpScale));
        crownRim.position.set(headPt.x, crownY, 59);
        crownRim.scale.setScalar(Math.min(maxCap, cs * 1.14));
        crownRim.rotation.z = t * 5;
        crown.position.set(headPt.x, crownY, 60);
        crown.scale.setScalar(cs);
        crown.rotation.z = t * 5;
        setFade(mt, t < 0.14 ? t / 0.14 : (t > 0.72 ? (1 - t) / 0.28 : 1));
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerKo(src, discardDst, targetCtx = {}, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(900 * clamp(animScale || 1, 0.2, 3));
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const ball = new THREE.Group();
    const topGeo = new THREE.SphereGeometry(16, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const botGeo = new THREE.SphereGeometry(16, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    const topHalf = new THREE.Mesh(topGeo, mt.lit('#dc2626', { roughness: 0.25, metalness: 0.32 }));
    const botHalf = new THREE.Mesh(botGeo, mt.lit('#f8fafc', { roughness: 0.30, metalness: 0.12 }));
    const band = new THREE.Mesh(geo.torusThin, mt.basic('#0f172a', { opacity: 0.98 }));
    band.scale.set(16.2, 16.2, 14);
    band.rotation.x = Math.PI * 0.5;
    const btn = new THREE.Mesh(geo.cyl, mt.basic('#ffffff', { opacity: 1 }));
    btn.scale.set(4.5, 2.5, 4.5);
    btn.rotation.x = Math.PI * 0.5;
    btn.position.set(0, 0, 15.8);
    ball.add(topHalf, botHalf, band, btn);
    const ballDisposables = [topGeo, botGeo];
    root.add(ball);
    const ring = new THREE.Mesh(geo.torusThin, mt.basic('#ef4444', { opacity: 0.94 }));
    ring.rotation.x = Math.PI * 0.42;
    root.add(ring);
    const rng = mulberry32(hashStr(`ko|${targetCtx?.targetSlug || ''}`));
    const cloud = makeParticleCloud(root, 18, 'box', ['#ef4444', '#fca5a5', '#fef9c3', '#0f172a'], rng, mt, { minSize: 5, maxSize: 10, maxSpd: 145, upBias: 48, gravity: -160 });
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'ko',
      root,
      mt,
      extraGeos: ballDisposables,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const sSlot = resolveSlot(slotCoordsMap, src?.side !== undefined ? src : null, src);
        const sFit = computeModelFit(sSlot, targetCtx, vpScale);
        const maxCap = Math.max(sFit.fullW, sFit.fullH, 80 * vpScale) * 1.45;
        const sPt = toWorld(sFit.x, sFit.centerY, w, h, 52);
        const footPt = toWorld(sFit.x, sFit.feetY, w, h, 30);
        const dPt = toWorld(discardDst.x, discardDst.y, w, h, 56);
        const bt = clamp(t / 0.54, 0, 1);
        ring.position.set(footPt.x, footPt.y + 4, 30);
        const rs = Math.min(maxCap, Math.max(16 * vpScale, sFit.footRx * (0.45 + easeOutCubic(bt) * 0.85)));
        ring.scale.set(rs, Math.min(maxCap, rs * (sFit.isWide ? 0.72 : 1)), 6 * vpScale);
        ring.visible = bt < 1;
        // Hover & swell scaled proportionally to the KO'd Pokémon's live footprint!
        const peakBall = clamp(sFit.sc * 1.38, 0.72 * vpScale, 1.56 * vpScale);
        if (t < 0.52) {
          const hScale = lerp(peakBall * 0.58, peakBall, easeOutCubic(clamp(t / 0.24, 0, 1)));
          ball.position.set(sPt.x, sPt.y + (6 + Math.sin(t * 14) * 5) * vpScale, 92);
          ball.scale.setScalar(hScale);
          ball.rotation.set(0.18, Math.sin(t * 10) * 0.45, Math.sin(t * 8) * 0.2);
          ball.visible = t >= 0.04;
        } else {
          const ct = easeInOutQuad(clamp((t - 0.52) / 0.44, 0, 1));
          ball.visible = true;
          ball.position.set(lerp(sPt.x, dPt.x, ct), lerp(sPt.y + 6 * vpScale, dPt.y, ct) + Math.sin(ct * Math.PI) * 58 * vpScale, 92);
          ball.scale.setScalar(lerp(peakBall, 0.78 * vpScale, ct));
          ball.rotation.z = ct * Math.PI * 5;
          ball.rotation.x = ct * Math.PI * 2;
        }
        cloud.update(sPt.x, sPt.y, 56, bt, clamp(sFit.sc, 0.52 * vpScale, 1.42 * vpScale));
        setFade(mt, t > 0.84 ? (1 - t) / 0.16 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  // -------------------------------------------------------------------------
  // Continuous Subtle 3D Passive Ability Auras (14 Distinct Styles!)
  // -------------------------------------------------------------------------

  function buildPassiveNode(key, spec) {
    const style = String(spec.auraStyle || 'none');
    const pal = Array.isArray(spec.palette) && spec.palette.length >= 4
      ? spec.palette
      : (AURA_DEFAULT_PALETTES[style] || TYPE_PALETTES.colorless);
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const items = [];

    // Jewel-saturated passive auras with crisp #0f172a dark ink rims for white Swiss Stadium!
    const addRimRing = (rGeo, mainColor, mainOpacity, rotX = Math.PI * 0.42, rotY = 0) => {
      const rim = new THREE.Mesh(rGeo, mt.basic('#0f172a', { opacity: 0.72, depthWrite: false }));
      rim.rotation.x = rotX;
      rim.rotation.y = rotY;
      root.add(rim);
      const rg = new THREE.Mesh(rGeo, mt.basic(mainColor, { opacity: mainOpacity, depthWrite: false }));
      rg.rotation.x = rotX;
      rg.rotation.y = rotY;
      root.add(rg);
      items.push({ kind: 'ringRim', mesh: rim });
      items.push({ kind: 'ring', mesh: rg });
    };

    if (style === 'shield_ring' || style === 'gold_aura') {
      addRimRing(style === 'shield_ring' ? geo.hexRing : geo.torusThin, pal[0], 0.90);
    } else if (style === 'thorn_sparks') {
      addRimRing(geo.hexRing, pal[0], 0.88);
      for (let i = 0; i < 4; i++) {
        const c = addOutlinedMesh(root, geo.cone, mt.lit('#dc2626', { emissive: pal[0], emissiveIntensity: 0.62, opacity: 0.95 }), 'octa', '#0f172a', mt, 0.95);
        items.push({ kind: 'orbit', mesh: c, i, n: 4, baseSX: 6.5, baseSY: 16.5, baseSZ: 6.5, r: 36, spd: 1.6 });
      }
    } else if (style === 'leaf_motes' || style === 'fairy_glint' || style === 'dragon_scales') {
      const gk = style === 'leaf_motes' ? 'leaf' : (style === 'dragon_scales' ? 'octa' : 'star5');
      const ek = style === 'leaf_motes' ? 'leaf' : (style === 'dragon_scales' ? 'octa' : null);
      addRimRing(geo.torusThin, style === 'leaf_motes' ? '#16a34a' : pal[0], 0.88);
      for (let i = 0; i < 3; i++) {
        const col = i % 2 === 0 ? (style === 'leaf_motes' ? '#16a34a' : pal[0]) : pal[2];
        const m = addOutlinedMesh(root, geo[gk], mt.lit(col, { emissiveIntensity: 0.62, opacity: 0.95 }), ek, '#0f172a', mt, 0.96);
        items.push({ kind: 'orbit', mesh: m, i, n: 3, baseSX: 10.5, baseSY: 10.5, baseSZ: 10.5, r: 38, spd: style === 'leaf_motes' ? 1.4 : 2.1 });
      }
    } else if (style === 'toxic_mist' || style === 'flame_embers' || style === 'water_drops') {
      const gk = style === 'water_drops' ? 'sphere' : 'box';
      const ek = style === 'water_drops' ? null : 'box';
      addRimRing(geo.torusThin, style === 'flame_embers' ? '#ea580c' : pal[0], 0.90);
      for (let i = 0; i < 4; i++) {
        const col = i % 2 === 0 ? (style === 'flame_embers' ? '#ea580c' : pal[0]) : (style === 'flame_embers' ? '#fde047' : pal[1]);
        const m = addOutlinedMesh(root, geo[gk], mt.basic(col, { opacity: 0.94 }), ek, '#0f172a', mt, 0.96);
        items.push({ kind: 'rise', mesh: m, i, n: 4, baseS: 8.2 });
      }
    } else if (style === 'magnet_arcs') {
      addRimRing(geo.torusThin, '#0284c7', 0.92, Math.PI * 0.40);
      for (let i = 0; i < 3; i++) {
        const bar = addOutlinedMesh(root, geo.box, mt.basic(i % 2 === 0 ? '#eab308' : '#0284c7', { opacity: 0.98 }), 'box', '#0f172a', mt, 1.0);
        items.push({ kind: 'orbit', mesh: bar, i, n: 3, baseSX: 6.2, baseSY: 18, baseSZ: 6.2, r: 36, spd: 3.6 });
      }
    } else if (style === 'frost_halo') {
      addRimRing(geo.hexRing, '#0284c7', 0.90);
      for (let i = 0; i < 4; i++) {
        const cr = addOutlinedMesh(root, geo.octa, mt.lit('#7dd3fc', { emissive: '#38bdf8', emissiveIntensity: 0.65, opacity: 0.95 }), 'octa', '#0f172a', mt, 0.98);
        items.push({ kind: 'orbit', mesh: cr, i, n: 4, baseSX: 6.8, baseSY: 13.5, baseSZ: 6.8, r: 38, spd: 1.5 });
      }
    } else if (style === 'wind_swirl') {
      addRimRing(geo.torusThin, '#475569', 0.86);
      for (let i = 0; i < 3; i++) {
        const wArc = addOutlinedMesh(root, geo.crescent, mt.basic('#94a3b8', { opacity: 0.92, doubleSide: true, depthWrite: false }), 'crescent', '#0f172a', mt, 0.96);
        items.push({ kind: 'orbit', mesh: wArc, i, n: 3, baseSX: 14.5, baseSY: 14.5, baseSZ: 8.5, r: 40, spd: 2.6 });
      }
    } else {
      // shadow_runes / psy_orbit
      addRimRing(geo.torusThin, style === 'shadow_runes' ? '#6d28d9' : '#c026d3', 0.92, style === 'psy_orbit' ? 0.95 : Math.PI * 0.40, style === 'psy_orbit' ? 0.45 : 0);
      for (let i = 0; i < (style === 'shadow_runes' ? 3 : 2); i++) {
        const gk = style === 'shadow_runes' ? 'box' : 'sphere';
        const m = addOutlinedMesh(root, geo[gk], mt.lit(style === 'shadow_runes' ? '#7c3aed' : pal[2], { emissiveIntensity: 0.68, opacity: 0.96 }), style === 'shadow_runes' ? 'box' : null, '#0f172a', mt, 1.0);
        items.push({ kind: 'orbit', mesh: m, i, n: style === 'shadow_runes' ? 3 : 2, baseSX: 8.4, baseSY: 8.4, baseSZ: 8.4, r: 34, spd: style === 'psy_orbit' ? 2.4 : -1.5 });
      }
    }

    passiveGroup.add(root);
    return {
      key,
      spec,
      root,
      mt,
      update(tSec, w, h, slotCoordsMap, vpScaleIn) {
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const ref = spec.role || Number.isFinite(spec.slot) ? { side: spec.side, slot: spec.slot, role: spec.role } : null;
        const slot = resolveSlot(slotCoordsMap, ref, {
          x: spec.x ?? 0, y: spec.y ?? 0,
          w: spec.widthPx || 90, h: spec.heightPx || 124,
          bodyWidthPx: spec.bodyWidthPx || 0, bodyHeightPx: spec.bodyHeightPx || 0,
          fullWidthPx: spec.fullWidthPx || 0, fullHeightPx: spec.fullHeightPx || 0,
          feetY: spec.feetY, headTopY: spec.headTopY, radiusPx: spec.radiusPx || 0,
          aspect: spec.aspect || 0, liftPx: spec.liftPx || 0
        });
        if (!slot || (!slot.x && !slot.y)) { root.visible = false; return; }
        root.visible = true;
        const fit = computeModelFit(slot, spec, vpScale);
        const maxPassiveCap = Math.max(fit.fullW, fit.fullH, 80 * vpScale) * 1.45;
        const pt = toWorld(fit.x, fit.centerY, w, h, 32);
        const footPt = toWorld(fit.x, fit.feetY, w, h, 28);
        const radScale = clamp(fit.rad / 44, 0.56 * vpScale, 1.48 * vpScale);
        const ringRx = Math.min(maxPassiveCap, clamp(fit.rx * 0.96, 18 * vpScale, 62 * vpScale));
        const ringRy = Math.min(maxPassiveCap, clamp(fit.isWide ? fit.rx * 0.72 : fit.rx * 0.92, 16 * vpScale, 56 * vpScale));
        for (const it of items) {
          if (it.kind === 'ringRim') {
            it.mesh.position.set(footPt.x, footPt.y + 6 * vpScale, 27);
            const pulse = 1 + Math.sin(tSec * 2.2) * 0.08;
            it.mesh.scale.set(Math.min(maxPassiveCap, ringRx * pulse * 1.07), Math.min(maxPassiveCap, ringRy * pulse * 1.07), 8 * vpScale);
            it.mesh.rotation.z = tSec * 0.8;
          } else if (it.kind === 'ring') {
            it.mesh.position.set(footPt.x, footPt.y + 6 * vpScale, 28);
            const pulse = 1 + Math.sin(tSec * 2.2) * 0.08;
            it.mesh.scale.set(ringRx * pulse, ringRy * pulse, 8 * vpScale);
            it.mesh.rotation.z = tSec * 0.8;
          } else if (it.kind === 'orbit') {
            const a = tSec * it.spd + (it.i / it.n) * Math.PI * 2;
            it.mesh.position.set(pt.x + Math.cos(a) * clamp(fit.rx * 1.02, 20 * vpScale, 60 * vpScale), pt.y + Math.sin(a * 0.7) * clamp(fit.ry * 0.52, 8 * vpScale, 32 * vpScale), 42 + Math.sin(a) * 16 * vpScale);
            it.mesh.scale.set(it.baseSX * radScale, it.baseSY * radScale, it.baseSZ * radScale);
            it.mesh.rotation.set(tSec * 2, a, a * 0.5);
          } else if (it.kind === 'rise') {
            const u = (tSec * 0.65 + it.i / it.n) % 1;
            const ang = it.i * 1.6 + tSec;
            it.mesh.position.set(pt.x + Math.cos(ang) * clamp(fit.rx * 0.78, 14 * vpScale, 46 * vpScale), footPt.y + u * Math.max(36 * vpScale, fit.bodyH + 8 * vpScale), 38);
            it.mesh.scale.setScalar((it.baseS * (1 - u * 0.45)) * radScale);
          }
        }
      }
    };
  }

  function syncPassiveAuras(auraList = []) {
    if (disposed) return;
    const list = Array.isArray(auraList) ? auraList : [];
    const alive = new Set();
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || !a.auraStyle || a.auraStyle === 'none') continue;
      const key = String(a.key || `${a.side}:${a.role || a.slot}:${a.auraStyle}`);
      alive.add(key);
      const prev = passiveNodes.get(key);
      if (prev && prev.spec.auraStyle === a.auraStyle) {
        prev.spec = a;
      } else {
        if (prev) {
          passiveGroup.remove(prev.root);
          prev.mt.disposeAll();
        }
        passiveNodes.set(key, buildPassiveNode(key, a));
      }
    }
    for (const [k, node] of passiveNodes.entries()) {
      if (!alive.has(k)) {
        passiveGroup.remove(node.root);
        node.mt.disposeAll();
        passiveNodes.delete(k);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Global Cinematic 3D Primitives (Stadium Wave, Card Slam, Prize, Confetti)
  // -------------------------------------------------------------------------

  function triggerStadiumWave(themeColor = '#d62828', accentColor = '#fde047', animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(780 * clamp(animScale || 1, 0.25, 3));
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const outerOct = new THREE.Mesh(geo.octRing, mt.basic(themeColor, { opacity: 0.90, depthWrite: false }));
    const innerOct = new THREE.Mesh(geo.octRing, mt.basic(accentColor, { opacity: 0.85, depthWrite: false }));
    const darkOct = new THREE.Mesh(geo.octRing, mt.basic('#0f172a', { opacity: 0.55, depthWrite: false }));
    root.add(darkOct, outerOct, innerOct);
    const rays = [];
    for (let i = 0; i < 8; i++) {
      const ray = new THREE.Mesh(geo.box, mt.basic(i % 2 === 0 ? accentColor : themeColor, { opacity: 0.88, depthWrite: false }));
      ray.scale.set(42, 4.5, 4);
      root.add(ray);
      rays.push({ ray, a: (i / 8) * Math.PI * 2 + Math.PI / 8 });
    }
    const shards = [];
    for (let i = 0; i < 12; i++) {
      const sh = new THREE.Mesh(geo.octa, mt.lit(i % 2 === 0 ? accentColor : themeColor, { emissiveIntensity: 0.65, opacity: 0.92 }));
      sh.scale.setScalar(6);
      root.add(sh);
      shards.push({ sh, a: (i / 12) * Math.PI * 2 });
    }
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'stadium_wave',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, _sc, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const e = easeOutCubic(t);
        const maxR = Math.hypot(w, h) * 0.54;
        const r = lerp(32 * vpScale, maxR, e);
        outerOct.position.set(0, 0, 12);
        innerOct.position.set(0, 0, 14);
        darkOct.position.set(0, 0, 10);
        outerOct.scale.set(r, r * 0.78, 6 * vpScale);
        innerOct.scale.set(r * 0.82, r * 0.64, 6 * vpScale);
        darkOct.scale.set(r * 1.03, r * 0.81, 6 * vpScale);
        outerOct.rotation.z = t * 0.35;
        innerOct.rotation.z = -t * 0.55;
        darkOct.rotation.z = t * 0.35;
        for (const ry of rays) {
          const d = lerp(42 * vpScale, maxR * 0.96, e);
          ry.ray.position.set(Math.cos(ry.a) * d, Math.sin(ry.a) * d * 0.78, 16);
          ry.ray.rotation.z = ry.a;
          ry.ray.scale.set((36 + (1 - t) * 44) * vpScale, 4.8 * vpScale, 4 * vpScale);
        }
        for (const s of shards) {
          const d = r * 0.96;
          s.sh.position.set(Math.cos(s.a) * d, Math.sin(s.a) * d * 0.78, 22);
          s.sh.scale.setScalar(6.5 * vpScale);
          s.sh.rotation.set(t * 7, t * 9, s.a);
        }
        setFade(mt, t > 0.55 ? (1 - t) / 0.45 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerCardSlamPuff(slot = {}, energyType = 'colorless', animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(460 * clamp(animScale || 1, 0.25, 3));
    const pal = TYPE_PALETTES[normType(energyType)] || TYPE_PALETTES.colorless;
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const ringOuter = new THREE.Mesh(geo.torusThin, mt.basic(pal[3], { opacity: 0.75, depthWrite: false }));
    const ringInner = new THREE.Mesh(geo.torusThin, mt.basic(pal[2], { opacity: 0.92, depthWrite: false }));
    ringOuter.rotation.x = Math.PI * 0.42;
    ringInner.rotation.x = Math.PI * 0.42;
    root.add(ringOuter, ringInner);
    const rng = mulberry32(hashStr(`slam|${energyType}|${slot?.x || 0}|${slot?.y || 0}`));
    const cloud = makeParticleCloud(root, 12, 'box', pal, rng, mt, { minSize: 4, maxSize: 7.5, minSpd: 45, maxSpd: 110, yMul: 0.48, upBias: 42, gravity: -210 });
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'card_slam',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const sSlot = resolveSlot(slotCoordsMap, slot?.side !== undefined ? slot : null, slot);
        const fit = computeModelFit(sSlot, slot, vpScale);
        const maxCap = Math.max(fit.fullW, fit.fullH, 80 * vpScale) * 1.45;
        const footPt = toWorld(fit.x, fit.feetY, w, h, 26);
        const rs = Math.min(maxCap, Math.max(22 * vpScale, fit.footRx * (0.62 + easeOutCubic(t) * 0.95)));
        ringOuter.position.set(footPt.x, footPt.y, 24);
        ringInner.position.set(footPt.x, footPt.y, 26);
        ringOuter.scale.set(Math.min(maxCap, rs * 1.12), Math.min(maxCap, rs * 0.92), 6 * vpScale);
        ringInner.scale.set(Math.min(maxCap, rs * 0.92), Math.min(maxCap, rs * 0.74), 6 * vpScale);
        cloud.update(footPt.x, footPt.y, 34, t, clamp(fit.sc, 0.58 * vpScale, 1.32 * vpScale));
        setFade(mt, t > 0.55 ? (1 - t) / 0.45 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerPrizeStream(fromSlot = {}, targetScreenPos = { x: 180, y: 120 }, side = 0, animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const duration = Math.round(680 * clamp(animScale || 1, 0.25, 3));
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const orb = new THREE.Group();
    const core = addOutlinedMesh(orb, geo.octa, mt.lit('#fde047', { emissive: '#fbbf24', emissiveIntensity: 0.92 }), 'octa', '#7f1d1d', mt);
    core.scale.setScalar(16);
    const gyro = new THREE.Mesh(geo.torusThin, mt.basic('#d62828', { opacity: 0.96 }));
    gyro.scale.setScalar(24);
    orb.add(gyro);
    root.add(orb);
    const trail = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo.box, mt.basic(i % 2 === 0 ? '#fde047' : '#d62828', { opacity: 0.90 }));
      m.scale.setScalar(9 - i * 0.8);
      root.add(m);
      trail.push(m);
    }
    const burst = new THREE.Mesh(geo.torusThin, mt.basic('#fde047', { opacity: 0.94, depthWrite: false }));
    root.add(burst);
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'prize_stream',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, slotCoordsMap, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const sSlot = resolveSlot(slotCoordsMap, fromSlot?.side !== undefined ? fromSlot : null, fromSlot);
        const sFit = computeModelFit(sSlot, fromSlot, vpScale);
        const p0 = toWorld(sFit.x, sFit.centerY, w, h, 88);
        const p2 = toWorld(targetScreenPos?.x ?? (side === 0 ? 180 : w - 180), targetScreenPos?.y ?? (side === 0 ? h - 120 : 120), w, h, 92);
        const cx = (p0.x + p2.x) * 0.5 + (side === 0 ? -68 : 68) * vpScale;
        const cy = Math.max(p0.y, p2.y) + 84 * vpScale;
        const evalQ = (u) => {
          const inv = 1 - u;
          return {
            x: inv * inv * p0.x + 2 * inv * u * cx + u * u * p2.x,
            y: inv * inv * p0.y + 2 * inv * u * cy + u * u * p2.y
          };
        };
        const tr = easeInOutQuad(clamp(t / 0.72, 0, 1));
        const head = evalQ(tr);
        orb.visible = t <= 0.78;
        orb.position.set(head.x, head.y, 92);
        orb.scale.setScalar(vpScale);
        orb.rotation.set(t * 10, t * 14, t * 6);
        for (let i = 0; i < trail.length; i++) {
          const tu = clamp(tr - (i + 1) * 0.055, 0, 1);
          const tp = evalQ(tu);
          trail[i].visible = t <= 0.80 && tu > 0;
          trail[i].position.set(tp.x, tp.y, 90);
          trail[i].scale.setScalar((9 - i * 0.8) * vpScale);
          trail[i].rotation.set(t * 6 + i, t * 8, 0);
        }
        const bt = clamp((t - 0.68) / 0.32, 0, 1);
        burst.visible = bt > 0;
        burst.position.set(p2.x, p2.y, 94);
        const br = (12 + easeOutCubic(bt) * 44) * vpScale;
        burst.scale.set(br, br, 6 * vpScale);
        setFade(mt, bt > 0.35 ? (1 - bt) / 0.65 : 1);
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function triggerVictoryConfetti(outcome = 'win', animScale = 1, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const isWin = outcome === 'win';
    const scaleClamped = clamp(animScale || 1, 0.25, 3);
    const duration = Math.round((isWin ? 2200 : 1650) * scaleClamped);
    const root = new THREE.Group();
    const mt = makeMatsTracker();
    const rng = mulberry32(hashStr(`victory|${outcome}`));
    const pieces = [];
    const cols = isWin
      ? ['#d62828', '#fde047', '#ffffff', '#ef4444', '#fbbf24']
      : ['#0f172a', '#18181b', '#991b1b', '#dc2626', '#1e1b2e'];
    const count = isWin ? 56 : 28;
    for (let i = 0; i < count; i++) {
      const shardGeo = isWin ? geo.box : (i % 3 === 0 ? geo.leaf : geo.octa);
      const shardEdge = isWin ? 'box' : (i % 3 === 0 ? 'leaf' : 'octa');
      const m = addOutlinedMesh(
        root,
        shardGeo,
        mt.lit(cols[i % cols.length], { emissive: !isWin && i % 5 === 3 ? '#dc2626' : cols[i % cols.length], emissiveIntensity: isWin ? 0.50 : (i % 2 === 0 ? 0.22 : 0.42), opacity: 0.96 }),
        shardEdge,
        isWin ? '#0f172a' : '#020617',
        mt,
        isWin ? 0.92 : 0.96
      );
      m.scale.set(isWin ? 25 : 15, isWin ? 9 : 30, isWin ? 4 : 5);
      pieces.push({
        m,
        isLeaf: !isWin && i % 3 === 0,
        xFrac: (rng() - 0.5) * 0.94,
        yStart: 0.56 + rng() * 0.22,
        spdY: 0.55 + rng() * 0.62,
        sway: 24 + rng() * 38,
        freq: 2.2 + rng() * 3.0,
        spinX: (rng() - 0.5) * 12,
        spinY: (rng() - 0.5) * 12,
        phase: rng() * Math.PI * 2,
        diag: (rng() - 0.5) * 260
      });
    }
    // Celebratory double-wave halo + side gold sparks behind the 56 dark-rimmed victory ribbons
    let victoryHaloRim = null;
    let victoryHaloGold = null;
    let victoryHaloRed = null;
    const sideSparks = [];
    // Defeat: brief t=0..0.4s cracked-octagon shockwave + subtle rising obsidian-crimson ember drift
    let defeatOctObsidian = null;
    let defeatOctCrimson = null;
    const defeatCracks = [];
    const defeatEmbers = [];
    if (isWin) {
      victoryHaloRim = new THREE.Mesh(geo.octRing, mt.basic('#0f172a', { opacity: 0.68, depthWrite: false }));
      victoryHaloGold = new THREE.Mesh(geo.octRing, mt.basic('#fde047', { opacity: 0.94, depthWrite: false }));
      victoryHaloRed = new THREE.Mesh(geo.octRing, mt.basic('#d62828', { opacity: 0.90, depthWrite: false }));
      root.add(victoryHaloRim, victoryHaloGold, victoryHaloRed);
      for (let i = 0; i < 10; i++) {
        const sp = addOutlinedMesh(root, geo.octa, mt.basic(i % 2 === 0 ? '#fde047' : '#d62828', { opacity: 0.96, depthWrite: false }), 'octa', '#0f172a', mt, 0.96);
        sideSparks.push({ m: sp, side: i % 2 === 0 ? -1 : 1, band: 0.34 + (i % 5) * 0.032, phase: rng() });
      }
    } else {
      defeatOctObsidian = new THREE.Mesh(geo.octRing, mt.basic('#0f172a', { opacity: 0.88, depthWrite: false }));
      defeatOctCrimson = new THREE.Mesh(geo.octRing, mt.basic('#b91c1c', { opacity: 0.92, depthWrite: false }));
      root.add(defeatOctObsidian, defeatOctCrimson);
      for (let i = 0; i < 8; i++) {
        const cr = new THREE.Mesh(geo.leaf, mt.basic(i % 2 === 0 ? '#0f172a' : '#991b1b', { opacity: 0.86, depthWrite: false, doubleSide: true }));
        root.add(cr);
        defeatCracks.push({ m: cr, a: (i / 8) * Math.PI * 2 + 0.18 });
      }
      const emberCols = ['#dc2626', '#f97316', '#fbbf24'];
      for (let i = 0; i < 14; i++) {
        const em = addOutlinedMesh(
          root,
          geo.octa,
          mt.basic(emberCols[i % emberCols.length], { opacity: 0.88, depthWrite: false }),
          'octa',
          '#0f172a',
          mt,
          0.92
        );
        defeatEmbers.push({
          m: em,
          side: i % 2 === 0 ? -1 : 1,
          band: 0.26 + (i % 7) * 0.032,
          phase: rng(),
          sway: 14 + rng() * 20,
          sz: 5.5 + (i % 3) * 2.2
        });
      }
    }
    const shockDurationMs = Math.max(200, 400 * scaleClamped);
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'victory_confetti',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, _sc, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        if (isWin && victoryHaloGold) {
          const ht = clamp(t / 0.56, 0, 1);
          const showHalo = ht < 1;
          victoryHaloRim.visible = showHalo;
          victoryHaloGold.visible = showHalo;
          victoryHaloRed.visible = showHalo;
          if (showHalo) {
            const he = easeOutCubic(ht);
            const rMain = lerp(42 * vpScale, Math.min(w, h) * 0.44, he);
            victoryHaloRim.position.set(0, 0, 76);
            victoryHaloGold.position.set(0, 0, 77);
            victoryHaloRed.position.set(0, 0, 78);
            victoryHaloRim.scale.set(rMain * 1.04, rMain * 0.85, 6 * vpScale);
            victoryHaloGold.scale.set(rMain, rMain * 0.81, 6 * vpScale);
            const r2 = rMain * 0.78;
            victoryHaloRed.scale.set(r2, r2 * 0.81, 6 * vpScale);
            victoryHaloGold.rotation.z = ht * 0.4;
            victoryHaloRed.rotation.z = -ht * 0.55;
            victoryHaloRim.rotation.z = ht * 0.4;
          }
          for (const sp of sideSparks) {
            const su = (t * 1.4 + sp.phase) % 1;
            sp.m.position.set(sp.side * w * sp.band, lerp(-h * 0.42, h * 0.42, su), 82);
            sp.m.scale.setScalar(11 * vpScale * Math.sin(su * Math.PI));
            sp.m.rotation.set(t * 7, t * 9, 0);
          }
        } else if (!isWin && defeatOctObsidian) {
          // Brief t=0..0.4s cracked-octagon shockwave
          const st = el / shockDurationMs;
          const showShock = st >= 0 && st < 1;
          defeatOctObsidian.visible = showShock;
          defeatOctCrimson.visible = showShock;
          if (showShock) {
            const se = easeOutCubic(st);
            const rMain = lerp(34 * vpScale, Math.min(w, h) * 0.46, se);
            defeatOctObsidian.position.set(0, 0, 78);
            defeatOctCrimson.position.set(0, 0, 79);
            defeatOctObsidian.scale.set(rMain * 1.06, rMain * 0.88, 6 * vpScale);
            defeatOctCrimson.scale.set(rMain * 0.94, rMain * 0.78, 6 * vpScale);
            defeatOctObsidian.rotation.z = -st * 0.25;
            defeatOctCrimson.rotation.z = st * 0.32;
          }
          for (const cr of defeatCracks) {
            cr.m.visible = showShock;
            if (!showShock) continue;
            const se = easeOutCubic(st);
            const d = lerp(42 * vpScale, Math.min(w, h) * 0.44, se);
            cr.m.position.set(Math.cos(cr.a) * d, Math.sin(cr.a) * d * 0.82, 80);
            cr.m.rotation.z = cr.a;
            const len = (36 + (1 - st) * 34) * vpScale;
            cr.m.scale.set(len, 6.5 * vpScale * (1 - st * 0.45), 4 * vpScale);
          }
          // Subtle ember drift framing the court edges
          for (const em of defeatEmbers) {
            const eu = (t * 0.85 + em.phase) % 1;
            const ex = em.side * w * em.band + Math.sin(t * 5.2 + em.phase * 6.28) * em.sway * vpScale;
            const ey = lerp(-h * 0.44, h * 0.36, eu);
            em.m.position.set(ex, ey, 82);
            em.m.scale.setScalar(em.sz * vpScale * Math.sin(eu * Math.PI));
            em.m.rotation.set(t * 5, t * 7 + em.phase * 4, 0);
          }
        }
        for (const p of pieces) {
          if (isWin) {
            p.m.scale.set(25 * vpScale, 9 * vpScale, 4 * vpScale);
            const x = p.xFrac * w + Math.sin(t * p.freq * Math.PI + p.phase) * p.sway * vpScale;
            const y = (p.yStart - t * p.spdY * 1.35) * h;
            p.m.position.set(x, y, 88);
          } else {
            // Crisp obsidian-crimson cracking shards sweeping diagonally while keeping center modal clear
            const sx = (p.isLeaf ? 24 : 14) * vpScale;
            const sy = (p.isLeaf ? 10 : 28) * vpScale;
            p.m.scale.set(sx, sy, 5 * vpScale);
            const x = p.xFrac * w + t * p.diag * vpScale;
            const y = (p.yStart - t * 0.92 * p.spdY) * h;
            p.m.position.set(x, y, 84);
          }
          p.m.rotation.set(t * p.spinX + p.phase, t * p.spinY, isWin ? t * 4 : (0.65 + t * 2.2));
        }
        const fade = t > 0.72 ? (1 - t) / 0.28 : 1;
        setFade(mt, fade);
        if (!isWin && defeatOctObsidian && defeatOctObsidian.visible) {
          const shockFade = (1 - easeInCubic(clamp(el / shockDurationMs, 0, 1))) * fade;
          defeatOctObsidian.material.opacity = 0.88 * shockFade;
          defeatOctCrimson.material.opacity = 0.92 * shockFade;
          for (const cr of defeatCracks) cr.m.material.opacity = 0.86 * shockFade;
        }
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function setVenueTheme(theme) {
    if (disposed) return;
    const key = resolveVenuePresetKey(theme);
    currentVenueKey = key;
    const preset = VENUE_AMBIENT_PRESETS[key] || VENUE_AMBIENT_PRESETS.swiss;
    for (let i = 0; i < ambientMotes.length; i++) {
      const am = ambientMotes[i];
      const col = preset.colors[i % preset.colors.length];
      if (preset.mode === 'leaves') {
        const isLeaf = i % 2 === 0;
        am.mesh.geometry = isLeaf ? geo.leaf : geo.octa;
        am.scaleX = isLeaf ? 1.55 : 0.92;
        am.scaleY = isLeaf ? 0.92 : 0.92;
        am.scaleZ = isLeaf ? 0.70 : 0.92;
      } else if (preset.mode === 'embers') {
        am.mesh.geometry = i % 3 === 0 ? geo.teardrop : geo.octa;
        am.scaleX = 0.85;
        am.scaleY = i % 3 === 0 ? 1.35 : 1.05;
        am.scaleZ = 0.85;
      } else if (preset.mode === 'spray') {
        am.mesh.geometry = i % 2 === 0 ? geo.sphere : geo.octa;
        am.scaleX = 0.95;
        am.scaleY = 0.95;
        am.scaleZ = 0.95;
      } else if (preset.mode === 'arcane') {
        am.mesh.geometry = geo.octa;
        am.scaleX = 0.88;
        am.scaleY = 1.25;
        am.scaleZ = 0.88;
      } else {
        am.mesh.geometry = i % 2 === 0 ? geo.octa : geo.box;
        am.scaleX = 1;
        am.scaleY = 1;
        am.scaleZ = 1;
      }
      am.mesh.material.color.set(col);
      am.mesh.material.opacity = preset.mode === 'swiss'
        ? (0.34 + (i % 3) * 0.08)
        : (0.44 + (i % 3) * 0.10);
    }
  }

  function triggerVenuePulse(intensity = 0.5, startMs = null) {
    if (disposed) return { id: 0, duration: 0 };
    const start = startMs ?? nowDefault();
    const power = clamp(Number(intensity) || 0.5, 0.15, 1.25);
    const duration = Math.round(480 + power * 140);
    const preset = VENUE_AMBIENT_PRESETS[currentVenueKey] || VENUE_AMBIENT_PRESETS.swiss;
    const [pMain, pAcc, pSoft] = preset.pulseCols;
    const root = new THREE.Group();
    const mt = makeMatsTracker();

    const rippleRim = new THREE.Mesh(geo.octRing, mt.basic('#0f172a', { opacity: 0.36 * power, depthWrite: false }));
    const rippleMain = new THREE.Mesh(geo.octRing, mt.basic(pAcc, { opacity: 0.62 * power, depthWrite: false }));
    root.add(rippleRim, rippleMain);

    const rays = [];
    for (let i = 0; i < 4; i++) {
      const side = i < 2 ? -1 : 1;
      const col = i % 2 === 0 ? pAcc : pMain;
      const ray = new THREE.Mesh(geo.box, mt.basic(col, { opacity: (0.18 + (i % 2) * 0.08) * power, depthWrite: false }));
      root.add(ray);
      rays.push({ ray, side, idx: i % 2, tilt: side * (0.34 + (i % 2) * 0.16) });
    }
    const glints = [];
    for (let i = 0; i < 6; i++) {
      const gl = new THREE.Mesh(geo.octa, mt.basic(i % 2 === 0 ? pSoft : pAcc, { opacity: 0.68 * power, depthWrite: false }));
      root.add(gl);
      glints.push({ m: gl, a: (i / 6) * Math.PI * 2 + 0.25 });
    }
    scene.add(root);
    const item = {
      id: fxSeq++,
      kind: 'venue_pulse',
      root,
      mt,
      startMs: start,
      duration,
      update(nowMs, w, h, _sc, vpScaleIn) {
        const el = nowMs - item.startMs;
        if (el < 0) { root.visible = false; return true; }
        if (el > duration) return false;
        root.visible = true;
        const vpScale = Number.isFinite(vpScaleIn) ? vpScaleIn : clamp(Math.min(w / 1280, h / 720), 0.78, 1.9);
        const t = el / duration;
        const e = easeOutCubic(t);
        const maxR = Math.hypot(w, h) * 0.50;
        const r = lerp(48 * vpScale, maxR, e);
        rippleRim.position.set(0, 0, 10);
        rippleMain.position.set(0, 0, 11);
        rippleRim.scale.set(r * 1.03, r * 0.80, 4 * vpScale);
        rippleMain.scale.set(r, r * 0.77, 4 * vpScale);
        rippleRim.rotation.z = t * 0.24;
        rippleMain.rotation.z = t * 0.24;

        for (const ry of rays) {
          const rx = ry.side * w * (0.32 + ry.idx * 0.10);
          const rayW = (24 + ry.idx * 14) * vpScale * (0.8 + Math.sin(t * Math.PI) * 0.45);
          const rayH = h * (0.65 + e * 0.40);
          ry.ray.position.set(rx, h * 0.14 - t * 28 * vpScale, 9);
          ry.ray.scale.set(rayW, rayH, 2);
          ry.ray.rotation.z = ry.tilt;
        }
        for (const gl of glints) {
          const gd = r * 0.88;
          gl.m.position.set(Math.cos(gl.a) * gd, Math.sin(gl.a) * gd * 0.76, 13);
          gl.m.scale.setScalar((5.5 + power * 3) * vpScale * Math.sin(t * Math.PI));
          gl.m.rotation.set(t * 5, t * 6, gl.a);
        }
        setFade(mt, Math.sin(t * Math.PI));
        return true;
      }
    };
    activeFx.push(item);
    return { id: item.id, duration };
  }

  function setLowHpAuras(list = []) {
    if (disposed) return;
    const arr = Array.isArray(list) ? list : [];
    let count = 0;
    for (let i = 0; i < arr.length && count < LOW_HP_POOL_SIZE; i++) {
      const entry = arr[i];
      if (!entry) continue;
      const ratio = Number(entry.ratio);
      if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 0.25) continue;
      const x = Number.isFinite(entry.x) ? entry.x : Number(entry.screenX);
      const y = Number.isFinite(entry.y) ? entry.y : (Number.isFinite(entry.feetY) ? entry.feetY : Number(entry.screenY));
      const hasSlotRef = Number.isFinite(entry.side) && (Number.isFinite(entry.slot) || Boolean(entry.role));
      if (!hasSlotRef && (!Number.isFinite(x) || !Number.isFinite(y))) continue;
      const slot = lowHpPool[count++];
      slot.data = {
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        r: Number.isFinite(entry.r) ? entry.r : (Number.isFinite(entry.radiusPx) ? entry.radiusPx : 36),
        ratio: clamp(ratio, 0.01, 0.25),
        ref: hasSlotRef ? { side: entry.side, slot: entry.slot, role: entry.role } : null
      };
      slot.grp.visible = true;
    }
    for (let i = count; i < LOW_HP_POOL_SIZE; i++) {
      lowHpPool[i].data = null;
      lowHpPool[i].grp.visible = false;
    }
    lowHpActiveCount = count;
    lowHpGroup.visible = count > 0;
  }

  function setToolGlints(list = []) {
    if (disposed) return;
    const arr = Array.isArray(list) ? list : [];
    let count = 0;
    for (let i = 0; i < arr.length && count < TOOL_GLINT_POOL_SIZE; i++) {
      const entry = arr[i];
      if (!entry) continue;
      const x = Number.isFinite(entry.x) ? entry.x : Number(entry.screenX);
      const y = Number.isFinite(entry.y) ? entry.y : (Number.isFinite(entry.feetY) ? entry.feetY : Number(entry.screenY));
      const hasSlotRef = Number.isFinite(entry.side) && (Number.isFinite(entry.slot) || Boolean(entry.role));
      if (!hasSlotRef && (!Number.isFinite(x) || !Number.isFinite(y))) continue;
      const kind = String(entry.kind || 'bulb').toLowerCase();
      const slot = toolGlintPool[count++];
      slot.data = {
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        r: Number.isFinite(entry.r) ? entry.r : (Number.isFinite(entry.radiusPx) ? entry.radiusPx : 32),
        kind,
        ref: hasSlotRef ? { side: entry.side, slot: entry.slot, role: entry.role } : null
      };
      // Default warm amber filament for 記憶燈泡 / tools; subtle tool-kind tinting in place
      if (kind.includes('cape') || kind.includes('leaf') || kind.includes('cloak')) {
        slot.ringMat.color.set('#16a34a');
        slot.sparkMat.color.set('#fde047');
        slot.rimMat.color.set('#14532d');
      } else if (kind.includes('poison') || kind.includes('barb')) {
        slot.ringMat.color.set('#a855f7');
        slot.sparkMat.color.set('#f0abfc');
        slot.rimMat.color.set('#3b0764');
      } else {
        slot.ringMat.color.set('#f59e0b');
        slot.sparkMat.color.set('#fde047');
        slot.rimMat.color.set('#78350f');
      }
      slot.grp.visible = true;
    }
    for (let i = count; i < TOOL_GLINT_POOL_SIZE; i++) {
      toolGlintPool[i].data = null;
      toolGlintPool[i].grp.visible = false;
    }
    toolGlintActiveCount = count;
    toolGlintGroup.visible = count > 0;
  }

  function setAmbientEnabled(enabled) {
    ambientEnabled = Boolean(enabled);
    ambientGroup.visible = ambientEnabled;
  }

  // -------------------------------------------------------------------------
  // Render inside Battlefield3DModels' shared WebGL context (idle-skip safe!)
  // -------------------------------------------------------------------------

  function render(renderer, width, height, nowMs = nowDefault(), slotCoordsMap = null) {
    if (disposed || !renderer || width < 2 || height < 2) return;
    if (
      activeFx.length === 0
      && passiveNodes.size === 0
      && lowHpActiveCount === 0
      && toolGlintActiveCount === 0
      && !ambientEnabled
    ) {
      return;
    }

    if (width !== lastCamW || height !== lastCamH) {
      camera.left = -width * 0.5;
      camera.right = width * 0.5;
      camera.top = height * 0.5;
      camera.bottom = -height * 0.5;
      camera.updateProjectionMatrix();
      lastCamW = width;
      lastCamH = height;
    }

    const vpScale = clamp(Math.min(width / 1280, height / 720), 0.78, 1.9);
    const tSec = nowMs * 0.001;
    ambientGroup.visible = ambientEnabled;
    if (ambientEnabled) {
      const preset = VENUE_AMBIENT_PRESETS[currentVenueKey] || VENUE_AMBIENT_PRESETS.swiss;
      for (const am of ambientMotes) {
        let ax;
        let ay;
        if (preset.mode === 'leaves') {
          const driftU = ((tSec * am.spd * 0.18 + am.idx / 12) % 1);
          ax = am.side * width * am.bandX + Math.sin(tSec * am.spd * 1.4 + am.phase) * 20 * vpScale;
          ay = (0.46 - driftU * 0.92) * height + Math.cos(tSec * 1.6 + am.phase) * 10 * vpScale;
          am.mesh.rotation.set(Math.sin(tSec * 2.1 + am.phase) * 0.6, tSec * 1.2 + am.phase, Math.cos(tSec * 1.8 + am.phase) * 0.5);
        } else if (preset.mode === 'embers') {
          const riseU = ((tSec * am.spd * 0.24 + am.idx / 12) % 1);
          ax = am.side * width * am.bandX + Math.sin(tSec * 2.2 + am.phase) * 14 * vpScale;
          ay = (-0.46 + riseU * 0.92) * height;
          am.mesh.rotation.set(0.2, tSec * 1.8 + am.phase, Math.sin(tSec * 2.4 + am.phase) * 0.25);
        } else if (preset.mode === 'spray') {
          ax = am.side * width * am.bandX + Math.sin(tSec * am.spd * 1.2 + am.phase) * 22 * vpScale;
          ay = am.baseY * height + Math.sin(tSec * am.spd * 0.9 + am.phase) * 14 * vpScale;
          am.mesh.rotation.set(tSec * 0.6 + am.phase, tSec * 0.8, 0);
        } else {
          ax = am.side * width * am.bandX + Math.sin(tSec * am.spd + am.phase) * 14 * vpScale;
          ay = am.baseY * height + Math.cos(tSec * am.spd * 0.8 + am.phase) * 20 * vpScale;
          am.mesh.rotation.set(tSec * 0.7 + am.phase, tSec * 0.9, 0);
        }
        am.mesh.position.set(ax, ay, 8);
        const s = am.baseSz * vpScale;
        am.mesh.scale.set(s * am.scaleX, s * am.scaleY, s * am.scaleZ);
      }
    }

    if (lowHpActiveCount > 0) {
      for (let i = 0; i < lowHpActiveCount; i++) {
        const slot = lowHpPool[i];
        const d = slot.data;
        if (!d) { slot.grp.visible = false; continue; }
        let sx = d.x;
        let fy = d.y;
        let rad = d.r;
        if (d.ref && slotCoordsMap) {
          const live = resolveSlot(slotCoordsMap, d.ref, null);
          if (live) {
            sx = live.x;
            fy = Number.isFinite(live.feetY) ? live.feetY : live.y;
            rad = live.radiusPx || rad;
          }
        }
        const footPt = toWorld(sx, fy, width, height, 23);
        const urgency = 1 + (0.25 - d.ratio) * 2.4;
        const beat = 0.5 + 0.5 * Math.sin(tSec * 3.8 * urgency + i * 1.1);
        const baseR = clamp(rad * 0.92, 18 * vpScale, 56 * vpScale);
        const rx = baseR * (0.96 + beat * 0.08);
        const ry = rx * 0.82;
        slot.rim.position.set(footPt.x, footPt.y + 3 * vpScale, 22);
        slot.ring.position.set(footPt.x, footPt.y + 3 * vpScale, 23);
        slot.rim.scale.set(rx * 1.05, ry * 1.05, 5 * vpScale);
        slot.ring.scale.set(rx, ry, 5 * vpScale);
        slot.ringMat.opacity = 0.50 + beat * 0.36;
        slot.rimMat.opacity = 0.32 + beat * 0.22;
      }
    }

    if (toolGlintActiveCount > 0) {
      for (let i = 0; i < toolGlintActiveCount; i++) {
        const slot = toolGlintPool[i];
        const d = slot.data;
        if (!d) { slot.grp.visible = false; continue; }
        let sx = d.x;
        let fy = d.y;
        let rad = d.r;
        if (d.ref && slotCoordsMap) {
          const live = resolveSlot(slotCoordsMap, d.ref, null);
          if (live) {
            sx = live.x;
            fy = Number.isFinite(live.feetY) ? live.feetY : live.y;
            rad = live.radiusPx || rad;
          }
        }
        const footPt = toWorld(sx, fy, width, height, 25);
        const rx = clamp(rad * 0.78, 15 * vpScale, 46 * vpScale);
        const ry = rx * 0.78;
        const glow = 0.5 + 0.5 * Math.sin(tSec * 2.6 + i * 1.7);
        slot.rim.position.set(footPt.x, footPt.y + 5 * vpScale, 24);
        slot.ring.position.set(footPt.x, footPt.y + 5 * vpScale, 25);
        slot.rim.scale.set(rx * 1.06, ry * 1.06, 4 * vpScale);
        slot.ring.scale.set(rx, ry, 4 * vpScale);
        slot.ringMat.opacity = 0.62 + glow * 0.26;
        const ang = tSec * 1.9 + i * 2.1;
        slot.spark.position.set(
          footPt.x + Math.cos(ang) * rx,
          footPt.y + 5 * vpScale + Math.sin(ang) * ry * 0.36,
          27
        );
        const spS = (3.4 + glow * 1.4) * vpScale;
        slot.spark.scale.set(spS, spS * 1.25, spS);
        slot.spark.rotation.set(tSec * 3, ang, 0);
      }
    }

    for (const node of passiveNodes.values()) {
      node.update(tSec, width, height, slotCoordsMap, vpScale);
    }

    for (let i = activeFx.length - 1; i >= 0; i--) {
      const fx = activeFx[i];
      const alive = fx.update(nowMs, width, height, slotCoordsMap, vpScale);
      if (!alive) {
        scene.remove(fx.root);
        if (fx.extraGeos) for (const eg of fx.extraGeos) eg?.dispose?.();
        fx.mt.disposeAll();
        activeFx.splice(i, 1);
      }
    }

    if (
      activeFx.length === 0
      && passiveNodes.size === 0
      && lowHpActiveCount === 0
      && toolGlintActiveCount === 0
      && !ambientEnabled
    ) {
      return;
    }

    const prevAutoClear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.setViewport(0, 0, width, height);
      renderer.render(scene, camera);
    } finally {
      renderer.autoClear = prevAutoClear;
    }
  }

  function hasActiveEffects() {
    return activeFx.length > 0 || passiveNodes.size > 0 || lowHpActiveCount > 0 || toolGlintActiveCount > 0;
  }

  function clearEffects() {
    for (const fx of activeFx) {
      scene.remove(fx.root);
      if (fx.extraGeos) for (const eg of fx.extraGeos) eg?.dispose?.();
      fx.mt.disposeAll();
    }
    activeFx.length = 0;
  }

  function clearForTransition(reason = 'transition') {
    clearEffects();
    if (reason === 'reset' || reason === 'dispose') {
      setLowHpAuras([]);
      setToolGlints([]);
    }
  }

  function dispose() {
    disposed = true;
    clearEffects();
    for (let i = 0; i < LOW_HP_POOL_SIZE; i++) {
      lowHpPool[i].data = null;
      lowHpPool[i].grp.visible = false;
    }
    lowHpActiveCount = 0;
    lowHpGroup.visible = false;
    for (let i = 0; i < TOOL_GLINT_POOL_SIZE; i++) {
      toolGlintPool[i].data = null;
      toolGlintPool[i].grp.visible = false;
    }
    toolGlintActiveCount = 0;
    toolGlintGroup.visible = false;
    for (const node of passiveNodes.values()) {
      passiveGroup.remove(node.root);
      node.mt.disposeAll();
    }
    passiveNodes.clear();
    lowHpMt.disposeAll();
    toolGlintMt.disposeAll();
    ambientMt.disposeAll();
    geo.dispose();
  }

  return {
    triggerAttack,
    triggerAbilityBurst,
    triggerEnergy,
    triggerHeal,
    triggerEvolve,
    triggerKo,
    triggerStadiumWave,
    triggerCardSlamPuff,
    triggerPrizeStream,
    triggerVictoryConfetti,
    triggerVenuePulse,
    setVenueTheme,
    setLowHpAuras,
    setToolGlints,
    setAmbientEnabled,
    syncPassiveAuras,
    render,
    hasActiveEffects,
    clearEffects,
    clearForTransition,
    dispose
  };
}
