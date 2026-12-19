// Each diorama uses one vertex-coloured mesh and a fixed orthographic camera.
// Coordinates are the projected ground position (x, y) and the elevation z.
// A point projects to (x, y - .8 * z) in the 1440 x 900 design.
const TAU = Math.PI * 2;

export function buildVenue(THREE, id, painter, mobile = false) {
  const vertices = [], colors = [];
  const palette = new Map();
  const seedId = typeof id === 'number' ? id : [...id].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0), 0);
  let seed = Math.imul(seedId, 2917);
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function face(points, hex) {
    if (!palette.has(hex)) palette.set(hex, new THREE.Color(hex));
    const color = palette.get(hex);
    for (let i = 2; i < points.length; i++) {
      for (const [x,y,z] of [points[0], points[i-1], points[i]]) {
        vertices.push(x - 720, z, (y - 450) / 0.6);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  function circle(x, y, z, r, sides, yaw = 0) {
    return Array.from({length: sides}, (_, i) => {
      const a = i * TAU / sides + yaw;
      return [x + r * Math.cos(a), y + r * Math.sin(a), z];
    });
  }
  function stitch(a, b, color) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      face([a[i], a[j], b[j], b[i]], color);
    }
  }
  function solid(a, b, color) {
    stitch(a,b,color);
    face(b,color);
    face(a.reverse(),color);
  }
  function box(x,y,z,w,d,h,color,yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const a = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) =>
      [x + (u*w*c - v*d*s)/2, y + (u*w*s + v*d*c)/2, z]);
    solid(a, a.map(([px,py]) => [px,py,z+h]), color);
  }
  function tower(x,y,z,rBottom,rTop,h,color,sides = 12,yaw = 0) {
    solid(circle(x,y,z,rBottom,sides,yaw), circle(x,y,z+h,rTop,sides,yaw), color);
  }
  function ring(x,y,z,inner,outer,color,sides = 48) {
    stitch(circle(x,y,z,inner,sides),circle(x,y,z,outer,sides),color);
  }
  const spheres = new Map();
  function orb(x,y,z,rx,ry,rz,color,detail = 0) {
    if (!spheres.has(detail)) spheres.set(detail, new THREE.IcosahedronGeometry(1, detail));
    const p = spheres.get(detail).attributes.position;
    const pt = i => [x + rx*p.getX(i), y + ry*p.getY(i), z + rz*p.getZ(i)];
    for (let i = 0; i < p.count; i += 3) face([pt(i),pt(i+1),pt(i+2)],color);
  }
  function beam(a,b,r,color,sides = 6) {
    const axis = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)).normalize();
    const u = new THREE.Vector3(0,0,1);
    if (Math.abs(axis.z) > 0.99) u.set(0,1,0);
    u.cross(axis).normalize();
    const v = new THREE.Vector3().crossVectors(axis,u);
    const section = origin => Array.from({length:sides}, (_,i) => {
      const t = TAU * i / sides;
      return new THREE.Vector3().fromArray(origin)
        .addScaledVector(u,r*Math.cos(t)).addScaledVector(v,r*Math.sin(t)).toArray();
    });
    solid(section(a),section(b),color);
  }
  painter(id, {box,tower,ring,beam,orb,face,rand});
  for (const sphere of spheres.values()) sphere.dispose();
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(mobile ? -570 : -720, mobile ? 570 : 720, 450, -450, 1, 6000);
  camera.position.set(0,1800,2400);
  camera.lookAt(0,0,0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const mesh = new THREE.Mesh(geometry,material);
  mesh.castShadow = mesh.receiveShadow = true;
  const sky = new THREE.HemisphereLight(0xfcfdff,0xb6c9ef,1.93);
  const sun = new THREE.DirectionalLight(0xfff4df,2.05);
  sun.position.set(-710,1350,-460);
  sun.castShadow = true;
  const size = mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera,{left:-1080,right:1080,top:1080,bottom:-1080,near:10,far:3400});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 1.2;
  scene.add(mesh, sky, sun);
  return {scene, camera, dispose() {
    geometry.dispose();
    material.dispose();
    sun.shadow.dispose();
  }};
}
