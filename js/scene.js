// Three.js stage: renderer, cameras, hologram object, blocks, Pepper's ghost rendering.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';

export const COLORS = {
  cyan: 0x5ff4ff, blue: 0x4a8bff, gold: 0xffd84a, yellow: 0xffe94a, red: 0xff4a5a,
  green: 0x5cff8a, purple: 0xb06bff, pink: 0xff6bd5, orange: 0xff9a3c, white: 0xffffff
};
export const PALETTE = [0x5ff4ff, 0xffd84a, 0xff4a5a, 0x5cff8a, 0xb06bff, 0xff9a3c, 0xffffff];

const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };

export const SHAPES = [
  { name: 'Icosahedron', keys: ['icosahedron', 'ball', 'gem'], make: () => new THREE.IcosahedronGeometry(1.3, 1), chunk: 1 },
  { name: 'Torus knot', keys: ['knot', 'torus knot', 'pretzel'], make: () => new THREE.TorusKnotGeometry(0.85, 0.26, 110, 10), chunk: 20 },
  { name: 'Lattice cube', keys: ['cube', 'box', 'lattice'], make: () => new THREE.BoxGeometry(1.8, 1.8, 1.8, 3, 3, 3), chunk: 2 },
  { name: 'Globe', keys: ['globe', 'sphere', 'planet', 'earth'], make: () => new THREE.SphereGeometry(1.3, 24, 16), chunk: 6 },
  { name: 'Reactor ring', keys: ['reactor', 'ring', 'donut', 'torus'], make: () => new THREE.TorusGeometry(1.1, 0.32, 14, 40), chunk: 8 },
  { name: 'Crystal', keys: ['crystal', 'diamond', 'octahedron'], make: () => new THREE.OctahedronGeometry(1.4, 0), chunk: 1 }
];

// Split any geometry into small pieces so it can "explode".
function chunkGeometry(geo, chunk) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const arr = g.attributes.position.array;
  const tris = arr.length / 9, out = [];
  for (let t = 0; t < tris; t += chunk) {
    const n = Math.min(chunk, tris - t);
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(arr.slice(t * 9, (t + n) * 9), 3));
    pg.computeBoundingSphere();
    const c = pg.boundingSphere.center.clone();
    pg.translate(-c.x, -c.y, -c.z);
    out.push({ geo: pg, center: c });
  }
  return out;
}

// Performance: when not exploded, a hologram is drawn as ONE merged mesh + ONE line set
// (2 draw calls). The many separate pieces are only shown while it is exploding.
class HoloObject {
  constructor(color, edgeAngle = 1) {
    this.root = new THREE.Group();      // moved by physics
    this.spin = new THREE.Group();      // rotated by gestures
    this.root.add(this.spin);
    this.whole = new THREE.Group();
    this.parts = new THREE.Group(); this.parts.visible = false;
    this.spin.add(this.whole, this.parts);
    this.lineMat = new THREE.LineBasicMaterial({ color, opacity: 0.75, ...ADD });
    this.fillMat = new THREE.MeshBasicMaterial({ color, opacity: 0.09, side: THREE.DoubleSide, ...ADD });
    this.pieces = [];
    this.edgeAngle = edgeAngle;
    this.explode = 0; this.explodeTarget = 0;
    this.radius = 1.3;
    this.flash = 0;
  }
  clear() {
    for (const g of [this.whole, this.parts]) {
      g.traverse(o => o.geometry && o.geometry.dispose());
      g.clear();
    }
    this.pieces = [];
  }
  setPieces(list, edgeAngle = this.edgeAngle, lines = true) {
    this.clear();
    let r = 0;
    for (const { geo, center } of list) {
      const obj = new THREE.Group();
      obj.position.copy(center);
      const mesh = new THREE.Mesh(geo, this.fillMat);
      mesh.userData.holo = this;
      obj.add(mesh);
      if (lines) obj.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, edgeAngle), this.lineMat));
      this.parts.add(obj);
      const dir = center.lengthSq() > 1e-6 ? center.clone().normalize() : new THREE.Vector3().randomDirection();
      this.pieces.push({ obj, base: center.clone(), dir });
      r = Math.max(r, center.length() + (geo.boundingSphere?.radius || 0));
    }
    this.radius = r || 1.3;
    // merged copy for the normal (not exploded) view
    let total = 0;
    for (const { geo } of list) total += geo.attributes.position.array.length;
    const arr = new Float32Array(total);
    let o = 0;
    for (const { geo, center } of list) {
      const a = geo.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) { arr[o++] = a[i] + center.x; arr[o++] = a[i + 1] + center.y; arr[o++] = a[i + 2] + center.z; }
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    mg.computeBoundingSphere();
    const mesh = new THREE.Mesh(mg, this.fillMat);
    mesh.userData.holo = this;
    this.whole.add(mesh);
    if (lines) this.whole.add(new THREE.LineSegments(new THREE.EdgesGeometry(mg, edgeAngle), this.lineMat));
  }
  setColor(c) {
    this.lineMat.color.set(c); this.fillMat.color.set(c); this.flash = 1;
  }
  get color() { return this.lineMat.color.getHex(); }
  update(t) {
    this.explode += (this.explodeTarget - this.explode) * 0.12;
    const exploded = this.explode > 0.01;
    this.whole.visible = !exploded; this.parts.visible = exploded;
    const e = this.explode * 0.9;
    if (exploded) for (const p of this.pieces) {
      p.obj.position.copy(p.base).addScaledVector(p.dir, e * (0.35 + p.base.length() * 0.35));
      p.obj.rotation.set(p.dir.y * e, p.dir.x * e, 0);
    }
    this.flash *= 0.9;
    this.lineMat.opacity = 0.6 + Math.random() * 0.08 + this.flash * 0.4;
    this.fillMat.opacity = 0.08 + this.flash * 0.25;
  }
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    this.ghostCam = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.ray = new THREE.Raycaster();
    this.W = 1; this.H = 1;

    // projector base + beam
    this.base = new THREE.Group(); this.base.position.y = -1.9; this.scene.add(this.base);
    for (let i = 1; i <= 4; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(i * 0.45, i * 0.45 + 0.014, 96),
        new THREE.MeshBasicMaterial({ color: 0x5ff4ff, transparent: true, opacity: 0.55 / i, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; this.base.add(ring);
    }
    const tick = new THREE.Mesh(new THREE.RingGeometry(1.95, 2.02, 64, 1, 0, Math.PI / 3),
      new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    tick.rotation.x = -Math.PI / 2; this.base.add(tick);
    this.beam = new THREE.Mesh(new THREE.ConeGeometry(1.9, 3.6, 48, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x5ff4ff, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
    this.beam.position.y = -0.1; this.beam.rotation.x = Math.PI; this.scene.add(this.beam);

    // layers per mode
    this.holoLayer = new THREE.Group(); this.scene.add(this.holoLayer);

    this.holo = new HoloObject(PALETTE[0]);
    this.holoLayer.add(this.holo.root);
    this.shapeIndex = 0;
    this.modelName = null;
    this.setShape(0);

    this.blocks = [];
  }

  setPixelRatio(r) {
    this.renderer.setPixelRatio(r);
    this.renderer.setSize(this.W, this.H, false);
  }
  resize(W, H) {
    this.W = W; this.H = H;
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.camera.position.set(0, 0.4, W < H ? 9.5 : 6.4);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  // half-size of the visible area on the z=0 plane
  bounds() {
    const d = this.camera.position.z;
    const h = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * d;
    return { x: h * this.camera.aspect, y: h };
  }

  setShape(i) {
    this.shapeIndex = (i + SHAPES.length) % SHAPES.length;
    const s = SHAPES[this.shapeIndex];
    this.holo.setPieces(chunkGeometry(s.make(), s.chunk), 1);
    this.modelName = null;
    return s.name;
  }
  get shapeName() { return this.modelName || SHAPES[this.shapeIndex].name; }

  async loadModel(file) {
    const url = URL.createObjectURL(file);
    try {
      let root;
      if (/\.obj$/i.test(file.name)) root = await new OBJLoader().loadAsync(url);
      else root = (await new GLTFLoader().loadAsync(url)).scene;
      root.updateMatrixWorld(true);
      const geos = [];
      root.traverse(o => {
        if (o.isMesh && o.geometry?.attributes?.position) {
          const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
          for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
          geos.push(g.index ? g.toNonIndexed() : g);
        }
      });
      if (!geos.length) throw new Error('No meshes found in that file.');
      // normalise size and centre
      const box = new THREE.Box3();
      for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox); }
      const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const k = 2.6 / Math.max(size.x, size.y, size.z, 1e-6);
      let tris = 0;
      for (const g of geos) { g.translate(-c.x, -c.y, -c.z); g.scale(k, k, k); tris += g.attributes.position.count / 3; }
      let pieces = [];
      if (geos.length >= 6) {
        for (const g of geos) {
          g.computeBoundingSphere();
          const cc = g.boundingSphere.center.clone();
          g.translate(-cc.x, -cc.y, -cc.z); g.computeBoundingSphere();
          pieces.push({ geo: g, center: cc });
        }
      } else {
        for (const g of geos) pieces.push(...chunkGeometry(g, Math.max(1, Math.ceil((g.attributes.position.count / 3) / 60))));
      }
      this.holo.setPieces(pieces, 25, tris < 150000);
      this.modelName = file.name.replace(/\.[^.]+$/, '').slice(0, 24);
      return this.modelName;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  addBlock() {
    const color = PALETTE[(this.blocks.length + 1) % PALETTE.length];
    const b = new HoloObject(color, 1);
    const s = 0.28 + Math.random() * 0.18;
    b.setPieces(chunkGeometry(new THREE.BoxGeometry(s * 2, s * 2, s * 2), 2), 1);
    b.radius = s * 1.5;
    const bx = this.bounds().x;
    b.root.position.set((Math.random() - 0.5) * bx, 2.2, (Math.random() - 0.5) * 1.2);
    this.holoLayer.add(b.root);
    this.blocks.push(b);
    return b;
  }
  clearBlocks() {
    for (const b of this.blocks) { b.clear(); this.holoLayer.remove(b.root); }
    this.blocks = [];
  }

  ndc(x, y) { return new THREE.Vector2(x / this.W * 2 - 1, -(y / this.H) * 2 + 1); }

  // screen point -> world point on plane z = planeZ
  screenToWorld(x, y, planeZ = 0) {
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -planeZ);
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(plane, out) || out.set(0, 0, planeZ);
  }
  worldToScreen(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2 * this.W, y: (1 - p.y) / 2 * this.H };
  }

  // which hologram (main or block) is under a screen point
  pick(x, y) {
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    const meshes = [];
    this.holoLayer.traverseVisible(o => { if (o.isMesh && o.userData.holo) meshes.push(o); });
    const hit = this.ray.intersectObjects(meshes, false)[0];
    return hit ? hit.object.userData.holo : null;
  }

  update(t) {
    this.holo.update(t);
    for (const b of this.blocks) b.update(t);
    this.base.rotation.y = t / 4000;
  }

  render(ghost) {
    const r = this.renderer, W = this.W, H = this.H;
    if (!ghost) {
      r.setScissorTest(false);
      r.setClearColor(0x000000, 0);
      r.setViewport(0, 0, W, H);
      this.base.visible = this.beam.visible = this.showBase !== false;
      r.render(this.scene, this.camera);
      return;
    }
    // Pepper's ghost: four views in a cross around an empty centre
    this.base.visible = this.beam.visible = false;
    r.setScissorTest(false);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.setScissorTest(true);
    const s = Math.floor(Math.min(W, H) / 3), cx = W / 2, cy = H / 2, d = 6.2;
    const views = [
      { x: cx - s / 2, y: cy - 1.5 * s, ang: 0, roll: 0 },              // bottom
      { x: cx - s / 2, y: cy + 0.5 * s, ang: Math.PI, roll: Math.PI },   // top
      { x: cx - 1.5 * s, y: cy - s / 2, ang: -Math.PI / 2, roll: Math.PI / 2 },  // left
      { x: cx + 0.5 * s, y: cy - s / 2, ang: Math.PI / 2, roll: -Math.PI / 2 }   // right
    ];
    const cam = this.ghostCam;
    cam.aspect = 1; cam.updateProjectionMatrix();
    for (const v of views) {
      cam.position.set(Math.sin(v.ang) * d, 0.3, Math.cos(v.ang) * d);
      cam.up.set(0, 1, 0);
      cam.lookAt(0, 0, 0);
      cam.rotateZ(v.roll);
      r.setViewport(v.x, v.y, s, s);
      r.setScissor(v.x, v.y, s, s);
      r.render(this.scene, cam);
    }
    r.setScissorTest(false);
  }
}
