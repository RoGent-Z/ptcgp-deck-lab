import { paintVenue } from './venues.mjs';
import { buildVenue } from './venue-mesh.mjs';
import { landscapePainters } from './venue-landscapes.mjs';
import { natureVenue } from './venues-nature.mjs';
import { fantasyVenue } from './venues-fantasy.mjs';
import { heritageVenue } from './venues-heritage.mjs';

const painters = new Map([
  ...landscapePainters,
  ...[2,12,14].map(id => [id, fantasyVenue]),
  ...[3,7,8].map(id => [id, natureVenue]),
  ...[5,10,15].map(id => [id, heritageVenue])
]);

// A fixed camera sees the bowl from above the near touchline. Fold the seating,
// aisles, fascia and running track into one indexed mesh, lit at the vertices.
// The environment owns this static view throughout the match.
const TAU = Math.PI * 2;

function buildBowl(THREE, width, height, tableWidth, tableTop) {
  const compact = width < 960;
  const crown = Math.max(36, Math.min(height * 0.2, tableTop));
  const unit = Math.min(crown / 136, width / 700, 1.5);
  const cx = width / 2;
  const cy = height * 0.565;
  const rx = compact ? Math.max(width * 0.76, tableWidth * 0.7) : Math.max(width * 0.345, tableWidth * 0.58);
  const rz = cy - crown * 1.06;
  const pitch = 0.82;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const far = (width + height) * 6;
  const camera = new THREE.OrthographicCamera(-cx, cx, cy, cy - height, 1, far);
  camera.position.set(0, far * sinPitch / 2, far * cosPitch / 2);
  camera.lookAt(0, 0, 0);

  const positions = [];
  const colors = [];
  const indices = [];
  const palette = new Map();

  // Distances in the raked seating plan are measured from the foot of the wall.
  // Keep the near side low so that the field remains clear to the camera.
  function point(angle, run, lift) {
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    const rake = Math.max(0, Math.min(1, (z + 0.27) * 2.5));
    return [
      (rx + run * unit) * x,
      lift * unit * (0.18 + 0.82 * rake) / cosPitch,
      -(rz + run * unit) * z / sinPitch
    ];
  }

  function panel(a, b, c, d, hex, light = 1, endLight = light) {
    let color = palette.get(hex);
    if (!color) {
      color = new THREE.Color(hex);
      palette.set(hex, color);
    }
    const base = positions.length / 3;
    positions.push(...a, ...b, ...c, ...d);
    for (const factor of [light, light, endLight, endLight]) {
      colors.push(color.r * factor, color.g * factor, color.b * factor);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const bays = compact ? 24 : 40;
  const bayArc = TAU / bays;
  const sun = a => 0.9 + 0.15 * Math.cos(a - 0.75);
  function strip(r1, y1, r2, y2, color, light = 1, endLight = light, divisions = bays * 8) {
    for (let i = 0; i < divisions; i++) {
      const a = TAU * i / divisions;
      const b = TAU * (i + 1) / divisions;
      const daylight = sun((a + b) / 2);
      panel(point(a, r1, y1), point(b, r1, y1), point(b, r2, y2), point(a, r2, y2),
        color, light * daylight, endLight * daylight);
    }
  }

  // Concrete apron, inset racing stripes and drainage joint. The infield is
  // below the rings so their slope can catch the light without z-fighting.
  const edge = Math.max(width, height) * 2;
  panel([-edge,-1,edge], [edge,-1,edge], [edge,-1,-edge], [-edge,-1,-edge], 0xe8e9e9, 1, 0.68);
  strip(-142, 0, -86, 0, 0xf2f4f6, 0.76, 1.02);
  strip(-86, 0, -83, 0, 0xb9bec7);
  strip(-83, 0, -71, 0, 0xffffff);
  strip(-71, 0, -67, 0, 0xdb2429);
  strip(-67, 0, -55, 0, 0xffffff);
  strip(-55, 0, -53, 0, 0x949da9);
  strip(-53, 0, -11, 0, 0xdce0e6, 1.08, 0.85);
  strip(-11, 0, 0, 0, 0x7d8796, 1.14, 0.53);
  strip(0, 0, 0, 5, 0x2a2c34);
  strip(0, 5, 0, 7, 0xffffff);
  strip(0, 7, 0, 27, 0xd52429, 0.72, 1.11);
  strip(0, 27, 0, 29, 0x89171d);
  strip(0, 29, 4, 29, 0xffffff);
  strip(4, 29, 4, 33, 0x444852);
  strip(4, 33, 8, 33, 0xc7cbd3);

  // Recessed seating rows. Aisle breaks share the exact boundary angles of
  // their neighbours, so no slivers of sky show between sectors.
  const rows = 6;
  for (let row = 0; row < rows; row++) {
    const r = 8 + row * 6;
    const y = 33 + row * 3.4;
    strip(r, y, r, y + 3.4, 0x56606d, 0.72, 1.05);
    strip(r, y + 3.4, r + 6, y + 3.4, 0x919aaa, 0.92, 0.62);
    for (let sector = 0; sector < bays; sector++) {
      const start = sector * bayArc;
      const end = start + bayArc;
      if (Math.cos(start) < -0.42) continue;
      const aisle = bayArc * 0.065;
      panel(point(start, r, y + 3.6), point(start + aisle, r, y + 3.6),
        point(start + aisle, r + 6, y + 3.6), point(start, r + 6, y + 3.6), 0xf2f3f5);
      const count = compact ? 7 : 10;
      const step = (end - start - 2 * aisle) / count;
      const red = (sector + 1) % 5 < 2;
      for (let j = 0; j < count; j++) {
        const a = start + aisle * 1.65 + j * step;
        const b = a + step * 0.79;
        const hue = red ? 0xe73938 : 0xeff1f3;
        const l = sun(a) * (0.89 + ((j * 7 + row * 3) % 5) * 0.035);
        panel(point(a, r + 1.1, y + 3.75), point(b, r + 1.1, y + 3.75),
          point(b, r + 4, y + 3.75), point(a, r + 4, y + 3.75), hue, l, l * 0.78);
        panel(point(a, r + 4, y + 3.75), point(b, r + 4, y + 3.75),
          point(b, r + 4.7, y + 6.6), point(a, r + 4.7, y + 6.6), hue, l * 0.48, l);
      }
    }
  }

  // Double ring roof, shadow gap, segmented daylight panels and supporting ribs.
  strip(44, 53.4, 44, 61, 0x32363e, 0.96, 0.58);
  strip(44, 61, 43, 66, 0x131822);
  strip(43, 66, 40, 67.5, 0xe8eaed);
  strip(40, 67.5, 40, 72, 0xafb5c1, 0.65, 1);
  strip(40, 72, 61, 76, 0xf8f9fb, 1, 0.82);
  strip(61, 76, 61, 79, 0xbf161f);
  strip(61, 79, 70, 81, 0xe52228);
  strip(70, 81, 132, 84, 0xe8ebee, 0.72, 1);
  strip(132, 84, 132 + edge / unit, 85, 0xe1e4e8);

  for (let i = 0; i < bays; i++) {
    const a = i * bayArc;
    const b = a + bayArc;
    const rib = 0.029 * bayArc;
    panel(point(a, -53, 0.2), point(a + rib * 0.36, -53, 0.2),
      point(a + rib * 0.36, -2, 0.2), point(a, -2, 0.2), 0xabb2bc);
    panel(point(a, 39, 73), point(a + rib, 39, 73),
      point(a + rib, 61, 77), point(a, 61, 77), 0x8b96a5, 0.65, 1);
    panel(point(a + rib, 39, 73), point(a + 3 * rib, 39, 73),
      point(a + 3 * rib, 61, 77), point(a + rib, 61, 77), 0xffffff);
    // Linear lamps are recessed under the roof lip.
    for (let j = 0; j < 6; j++) {
      const left = a + (0.12 + j * 0.135) * bayArc;
      const right = left + 0.113 * bayArc;
      panel(point(left, 42, 61.6), point(right, 42, 61.6),
        point(right, 42, 65), point(left, 42, 65), 0xfffdf3, 1.2);
    }
    // White stripes on the inside of the red wall.
    if (i % 2 !== 0) continue;
    for (let k = -1; k <= 1; k++) {
      const l = (a + b) / 2 + bayArc * (k * 0.094 - 0.05);
      const r = l + 0.051 * bayArc;
      panel(point(l, -0.5, 11), point(r, -0.5, 11),
        point(r + 0.049 * bayArc, -0.5, 22), point(l + 0.049 * bayArc, -0.5, 22), 0xfefefe);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  return { scene, camera, dispose() { geometry.dispose(); material.dispose(); } };
}

// Keep the stadium separate from the animated layer. Preserve the rendered
// image so a new environment canvas can reuse it after a turn or theme change.
export function createArenaStage(THREE, canvas, onRestore) {
  const options = { antialias: true, preserveDrawingBuffer: true };
  const context = canvas.getContext?.('webgl2', options);
  if (canvas.getContext && !context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...options });
  let previous = null;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvas.addEventListener('webglcontextrestored', () => { previous = null; onRestore?.(); });
  return {
    draw(ctx, w, h, mat, stadium = 0) {
      if (!mat || mat.width < 20 || w < 2 || h < 2) return false;
      const width = Math.round(mat.width);
      const top = Math.round(mat.top);
      const { width: pixelWidth, height: pixelHeight } = ctx.canvas;
      if (renderer.getContext().isContextLost()) return false;
      if (!previous || previous.stadium !== stadium || previous.w !== w || previous.h !== h || previous.width !== width || previous.top !== top
          || canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        renderer.setSize(pixelWidth, pixelHeight, false);
        renderer.shadowMap.enabled = stadium !== 0;
        const view = stadium
          ? buildVenue(THREE, stadium, painters.get(stadium), w < 960)
          : buildBowl(THREE, w, h, width, top);
        try {
          renderer.render(view.scene, view.camera);
          let backdrop = canvas;
          // Bake light shafts, haze and emissive lines once per camera. Apply
          // them before portrait reframing so their anchors stay on the mesh.
          if (view.atmosphere && canvas.ownerDocument) {
            const next = canvas.ownerDocument.createElement('canvas');
            next.width = pixelWidth;
            next.height = pixelHeight;
            const layer = next.getContext('2d');
            if (layer) {
              layer.drawImage(canvas, 0, 0);
              layer.scale(pixelWidth / (w < 960 ? 1140 : 1440), pixelHeight / 900);
              if (w < 960) layer.translate(-150, 0);
              view.atmosphere(layer);
              backdrop = next;
            }
          }
          previous = { stadium, w, h, width, top, backdrop, halos: view.halos };
        } finally {
          view.dispose();
        }
      }
      const band = paintVenue(ctx, previous.backdrop, w, h, top, stadium);
      if (previous.halos?.length && ctx.createRadialGradient) {
        // Only composite the luminous details when the static stage is repainted.
        const scale = pixelWidth / (w < 960 ? 1140 : 1440);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (const light of previous.halos) {
          const x = (light.x - (w < 960 ? 150 : 0)) * scale;
          const y = light.y < 180 ? light.y * band / 180
            : band + (light.y - 180) * (pixelHeight - band) / 720;
          const r = light.r * scale;
          const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
          glow.addColorStop(0, light.color);
          glow.addColorStop(.4, light.color + '66');
          glow.addColorStop(1, light.color + '00');
          ctx.fillStyle = glow;
          ctx.globalAlpha = light.strength;
          ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
        }
        ctx.restore();
      }
      return true;
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    }
  };
}
