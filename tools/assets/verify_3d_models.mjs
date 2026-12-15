// Offline asset and pose checks. Run with node tools/assets/verify_3d_models.mjs.
// This exercises rig geometry. Use browser pixel measurements for actual occlusion.
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import * as THREE from '../../public/assets/three-0.170.0/three.module.min.js';
import {
  compileAnims, buildCobblemonRig, updateCobblemonAnim, triggerCobblemonOverlay, fitBattlePose
} from '../../public/app/pokemon3d.mjs';

const read = path => readFileSync(new URL('../../public/' + path, import.meta.url));
const manifest = JSON.parse(read('data/cobblemon-models.json'));
const report = { models: 0, textures: 0, poses: 0, errors: [] };
const bounds = new THREE.Box3();

for (const [slug, [flag, heightM]] of Object.entries(manifest)) {
  if (!flag) continue;
  const base = 'assets/cobblemon/' + slug;
  try {
    for (const ending of flag === 2 ? ['.png', '_emi.png'] : ['.png']) {
      const { data } = PNG.sync.read(read(base + ending));
      if (!data.some((v, i) => i % 4 === 3 && v > 25)) throw Error('empty texture ' + ending);
      report.textures++;
    }
    const { geo, anims } = JSON.parse(read(base + '.json'));
    const rig = buildCobblemonRig(THREE, { geo, anims: compileAnims(anims) }, null, null, 1.48, 1);
    const { root, animState } = rig;
    animState.idleTime = 0;
    animState.sleepTime = 0;
    animState.nextBlinkMs = Infinity;
    for (const action of ['idle', 'attack', 'special', 'recoil', 'sleep']) {
      animState.overlay = null;
      const status = new Set();
      if (action === 'sleep') status.add('sleep');
      else if (action !== 'idle' && !triggerCobblemonOverlay(animState, action, 0)) continue;
      updateCobblemonAnim(animState, 0.04, (animState.overlay?.durationMs || 800) / 2, false, status);
      for (const yaw of [0, Math.PI]) {
        root.rotation.set(0.23, yaw, 0);
        root.updateMatrixWorld(true);
        bounds.setFromObject(root, true);
        const w = bounds.max.x - bounds.min.x;
        const h = bounds.max.y - bounds.min.y;
        if (!(w > 0 && h > 0 && Number.isFinite(w + h))) throw Error(action + ' invalid bounds');
        const { center, scale } = fitBattlePose(52, 68, 14, 16, w, h, heightM);
        if (w * scale >= 52 || center - h * scale / 2 <= 14 || center + h * scale / 2 >= 52) {
          throw Error(action + ' exceeds card bounds');
        }
        report.poses++;
      }
    }
    for (const resource of rig.disposables) resource.dispose();
    report.models++;
  } catch (error) {
    report.errors.push({ slug, message: error.message });
  }
}
console.log(JSON.stringify(report, null, 2));
if (report.errors.length) process.exitCode = 1;
