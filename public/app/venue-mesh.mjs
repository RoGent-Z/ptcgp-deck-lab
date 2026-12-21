import { sculptLandmarks } from './venue-landmarks.mjs';

// Each diorama uses one vertex-coloured mesh and a fixed orthographic camera.
// Coordinates are the projected ground position (x, y) and the elevation z.
// A point projects to (x, y - .8 * z) in the 1440 x 900 design.
const TAU = Math.PI * 2;

// Keep lighting in world space so patterns stay on the model at every resolution.
function finishMaterial(THREE, id) {
  const nocturnal = [12,15].includes(id);
  const material = new THREE.MeshPhongMaterial({
    vertexColors:true, side:THREE.DoubleSide, shininess:28,
    specular:nocturnal ? 0x48516a : 0x363039
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.place = { value:id };
    shader.vertexShader = 'varying vec3 terrain;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nterrain=position;');
    shader.fragmentShader = `
      uniform float place;
      varying vec3 terrain;
      float grain(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise2(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),
                   mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uvw=terrain.xz+terrain.y*vec2(.37,.64);
      float fleck=noise2(uvw*.27);
      float drift=noise2(uvw*.017);
      float textureAmount=.89 + .12*fleck + .10*drift;
      float ground=1.-smoothstep(3.,17.,terrain.y);
      if(place==3.||place==7.||place==8.||place==9.||place==11.) {
        // Dappled light and grass/sand clusters.
        float leaf=noise2(uvw*.040+3.*drift);
        textureAmount*=.79+.28*smoothstep(.17,.62,leaf)+.11*drift;
        textureAmount+=ground*(.31*noise2(uvw*vec2(.5,.12))-.17);
      }
      if(place==14.||place==11.) {
        textureAmount+=.08*sin(uvw.y*1.3+12.*noise2(uvw*vec2(.01,.06)));
      }
      if (place==1.||place==4.||place==6.||place==9.||place==11.||place==13.) {
        float stone=noise2(vec2(terrain.x*.031,terrain.y*.1)+drift*2.);
        textureAmount*=.86+.21*stone+.075*noise2(uvw*.68);
        if (place==6.||place==11.) {
          textureAmount+=.13*sin(terrain.y*.7+drift*3.)*(1.-ground);
        }
      }
      if (terrain.z < -1240. && (place==1.||place==4.||place==6.||place==9.||place==11.||place==13.)) textureAmount=1.;
      diffuseColor.rgb*=textureAmount;
      bool water=place==15.||(((place==7.||place==8.) && terrain.y<4.)
                   || ((place==1.||place==13.) && terrain.y<1.8 && terrain.z>-1200.))
                   && diffuseColor.b>1.27*diffuseColor.r;
      if(water) {
        bool calm=(place==1.||place==13.);
        vec2 a=uvw*(calm ? .042 : .066);
        for (int j=0;j<3;j++) a+=vec2(sin(a.y+float(j)),cos(a.x-.4*float(j)));
        float ripple=1.-abs(sin(a.x+a.y+.9*drift));
        float gleam=pow(ripple,calm ? 4. : 5.)*(calm ? .18 : .45)+pow(ripple,calm ? 10. : 14.)*(calm ? .11 : .35);
        float ray=pow(noise2(vec2((terrain.x+.22*terrain.z)*.02,terrain.z*.001)),3.);
        diffuseColor.rgb*=(calm ? .78 : .68)+.36*drift+ray*(calm ? .22 : .44);
        diffuseColor.rgb+=(calm ? vec3(.52,.94,.88) : vec3(.43,.96,1.))*(gleam*(calm ? .55 : (.16+.32*ground))+ray*(calm ? .08 : .13));
      }
    `).replace('#include <opaque_fragment>',`
      float rim=pow(max(0.,1.0-abs(dot(normal,normalize(vViewPosition)))),3.);
      outgoingLight+=rim*(diffuseColor.rgb+.09)*.44;
      float dark= (place==12.||place==15.) ? 1. : 0.;
      float brightness=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b);
      outgoingLight+=dark*diffuseColor.rgb*smoothstep(.65,1.,brightness)*.33;
      outgoingLight*=1.-.17*smoothstep(410.,735.,abs(terrain.x));
      if (place==1.||place==4.||place==6.||place==9.||place==11.||place==13.) {
        // Distant ridgelines and canopies recede into the atmospheric colour.
        float farFog=1.-smoothstep(-1100.,-635.,terrain.z);
        vec3 skyTint = place==1. ? vec3(.02,.03,.04) :
          place==4. ? vec3(.18,.045,.13) : place==6. ? vec3(.19,.12,.105) :
          place==9. ? vec3(.03,.29,.33) : place==11. ? vec3(.64,.71,.86) : vec3(.39,.57,.76);
        bool isSky = terrain.z < -1240.;
        outgoingLight=isSky ? diffuseColor.rgb : mix(outgoingLight,skyTint,farFog*.54);
      }
      #include <opaque_fragment>
    `);
  };
  return material;
}

export function buildVenue(THREE, id, painter, mobile = false) {
  const vertices = [], colors = [];
  const palette = new Map();
  let seed = Math.imul(id, 2917);
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function vertex([x,y,z], hex) {
    if (!palette.has(hex)) palette.set(hex, new THREE.Color(hex));
    const color = palette.get(hex);
    vertices.push(x-720, z, (y-450)/.6);
    colors.push(color.r,color.g,color.b);
  }
  function face(points, hex) {
    const base=vertices.length/3;
    for (const point of points) vertex(point,hex);
    for (let i=2;i<points.length;i++) indices.push(base,base+i-1,base+i);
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
    if (sides>=10 && h>3 && Math.min(rBottom,rTop)>4) {
      const edge=Math.min(1.5,h*.15);
      lathe(x,y,z,[[rBottom,0],[rBottom,edge],[rTop,h-edge],[rTop-edge,h]],color,Math.max(22,sides),1);
      face(circle(x,y,z+h,rTop-edge,Math.max(22,sides)),color);
      face(circle(x,y,z,rBottom,Math.max(22,sides)).reverse(),color);
      return;
    }
    solid(circle(x,y,z,rBottom,sides,yaw), circle(x,y,z+h,rTop,sides,yaw), color);
  }
  function ring(x,y,z,inner,outer,color,sides = 48) {
    stitch(circle(x,y,z,inner,sides),circle(x,y,z,outer,sides),color);
  }
  // Curved surfaces share vertices along both seams. Flat faces keep separate
  // vertices, giving the carved rims and the crystal cuts crisp silhouettes.
  const indices = [];
  function surface(cols,rows,point,color,wrap=true) {
    const first = vertices.length/3, width = wrap ? cols : cols+1;
    for(let j=0;j<=rows;j++) {
      const v=j/rows;
      for(let i=0;i<width;i++) {
        vertex(point(i/cols,v),typeof color==='function'?color(i/cols,v):color);
        if(j===rows || i===cols) continue;
        const p=first+j*width+i, q=first+j*width+(i+1)%width;
        indices.push(p,q,p+width,p+width,q,q+width);
      }
    }
  }
  function lathe(x,y,z,profile,color,sides=24,depth=.65) {
    surface(sides,profile.length-1,(u,v)=>{
      const [r,h]=profile[Math.round(v*(profile.length-1))];
      return [x+r*Math.cos(u*TAU),y+depth*r*Math.sin(u*TAU),z+h];
    },color);
  }
  function orb(x,y,z,rx,ry,rz,color,detail=0) {
    const n = Math.max(rx,ry,rz);
    const resolution = detail ? 20 : n>20 ? 14 : n>6 ? 10 : 6;
    surface(resolution,resolution/2,(u,v)=>{
      const a = u*TAU, b = (v-.5)*Math.PI;
      return [x+rx*Math.cos(a)*Math.cos(b),y+ry*Math.sin(a)*Math.cos(b),z+rz*Math.sin(b)];
    },color);
  }
  // Tapered swept section. Control points use the painter's foreshortened
  // ground coordinates; the moving frame and radius use real world units.
  function pipe(points,radius,color,segments=14,sides=8) {
    const path = new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,z,y/.6)));
    const {normals,binormals} = path.computeFrenetFrames(segments,false);
    const line = path.getSpacedPoints(segments);
    surface(sides,segments,(u,v)=>{
      const i=Math.round(v*segments), a=u*TAU;
      const r=typeof radius==='function'?radius(v):radius;
      const p=line[i].clone().addScaledVector(normals[i],r*Math.cos(a)).addScaledVector(binormals[i],r*Math.sin(a));
      return [p.x,p.z*.6,p.y];
    },color);
  }
  const halos=[];
  function glow(x,y,z,r,color,strength=.5) {
    halos.push({x,y:y-.8*z,r,color,strength});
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
  const translucent = [];
  function dome(x,y,z,rx,depth,rz,color) {
    const geometry = new THREE.SphereGeometry(1,64,32,0,TAU,0,Math.PI/2);
    const material = new THREE.MeshPhongMaterial({
      color, emissive:color, emissiveIntensity:.72, transparent:true, opacity:.43, depthWrite:false, shininess:20
    });
    const shell = new THREE.Mesh(geometry,material);
    shell.scale.set(rx,rz,depth);
    shell.position.set(x-720,z,(y-450)/.6);
    translucent.push(shell);
  }
  // Rotate a complete building as a unit in the ground plane, before computing normals.
  function group(x,y,dy,angle,draw) {
    const start=vertices.length, c=Math.cos(angle), s=Math.sin(angle);
    draw();
    for(let i=start;i<vertices.length;i+=3) {
      const a=vertices[i]-(x-720), b=vertices[i+2]-(y-450)/.6;
      vertices[i]=x-720+c*a-s*b;
      vertices[i+2]=(y+dy-450)/.6+s*a+c*b;
    }
  }
  const kit = {box,tower,ring,beam,orb,face,rand,surface,lathe,pipe,glow,dome,group};
  const atmosphere = painter(id,kit);
  sculptLandmarks(id,kit);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(mobile ? -570 : -720, mobile ? 570 : 720, 450, -450, 1, 6000);
  camera.position.set(0,1800,2400);
  camera.lookAt(0,0,0);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = finishMaterial(THREE,id);
  const mesh = new THREE.Mesh(geometry,material);
  mesh.castShadow = mesh.receiveShadow = true;
  const night=[12,15].includes(id);
  const sky = new THREE.HemisphereLight(night ? 0xb0caff : 0xfff9ec,night ? 0x8e71ed : 0xaccaf5,night ? 1.27 : 1.62);
  const sun = new THREE.DirectionalLight(night ? 0xb3eaff : 0xffebc9,night ? 2.3 : 2.78);
  sun.position.set(-920,1280,-640);
  const bounce = new THREE.DirectionalLight(night ? 0xb89afb : 0xfff6e7,night ? .74 : .62);
  bounce.position.set(550,320,710);
  sun.castShadow = true;
  const size = mobile ? 1024 : 2048;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera,{left:-1080,right:1080,top:1080,bottom:-1080,near:10,far:3400});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 1.2;
  scene.add(mesh, sky, sun, bounce,...translucent);
  return {scene, camera, halos, atmosphere, dispose() {
    geometry.dispose();
    material.dispose();
    sun.shadow.dispose();
    for (const layer of translucent) { layer.geometry.dispose(); layer.material.dispose(); }
  }};
}
