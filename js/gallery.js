// 3D carousel of the viewer's own photos and videos (nothing is uploaded anywhere).
import * as THREE from 'three';

const H = 1.15;

function sampleCard(i) {
  const c = document.createElement('canvas'); c.width = 640; c.height = 400;
  const x = c.getContext('2d');
  const hues = [190, 45, 350, 140, 270, 25];
  const h = hues[i % hues.length];
  const g = x.createLinearGradient(0, 0, 640, 400);
  g.addColorStop(0, `hsl(${h} 80% 22%)`); g.addColorStop(1, `hsl(${h + 40} 80% 8%)`);
  x.fillStyle = g; x.fillRect(0, 0, 640, 400);
  x.strokeStyle = `hsla(${h} 100% 70% / .35)`; x.lineWidth = 2;
  for (let k = 0; k < 9; k++) { x.beginPath(); x.arc(470, 300, 30 + k * 34, 0, Math.PI * 2); x.stroke(); }
  const lines = [
    ['Add your photos', 'Tap "Add photos" below'],
    ['Swipe to browse', 'Open hand, flick left or right'],
    ['Pinch-tap to open', 'Quick pinch on the front card'],
    ['Pinch and drag', 'Scroll the ring smoothly'],
    ['Videos work too', 'They play when opened'],
    ['Stays on device', 'Nothing is uploaded']
  ][i % 6];
  x.fillStyle = '#fff'; x.font = '700 58px Rajdhani, sans-serif'; x.fillText(lines[0], 40, 110);
  x.fillStyle = `hsl(${h} 100% 80%)`; x.font = '500 32px Rajdhani, sans-serif'; x.fillText(lines[1], 40, 160);
  x.fillStyle = 'rgba(255,255,255,.5)'; x.font = '500 24px Rajdhani, sans-serif'; x.fillText('Sample card', 40, 360);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { tex: t, aspect: 1.6 };
}

export class Gallery {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    this.group.visible = false;
    stage.scene.add(this.group);
    this.items = [];
    this.scroll = 0; this.vel = 0; this.dragging = false;
    this.focus = -1; this.focusAmt = 0;
    this.samples = true;
    for (let i = 0; i < 6; i++) { const s = sampleCard(i); this.addItem(s.tex, s.aspect); }
  }

  addItem(tex, aspect, video = null) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    const frame = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x5ff4ff, transparent: true }));
    mesh.add(frame);
    const item = { mesh, mat, frame, tex, video, aspect };
    this.setAspect(item, aspect);
    this.group.add(mesh);
    this.items.push(item);
    return item;
  }
  setAspect(item, a) {
    item.aspect = Math.min(2.2, Math.max(0.55, a || 1.5));
    item.mesh.scale.set(H * item.aspect, H, 1);
  }

  async addFiles(files) {
    const list = [...files].filter(f => /^(image|video)\//.test(f.type));
    if (!list.length) return 0;
    if (this.samples) { this.removeAll(); this.samples = false; }
    for (const f of list) {
      const url = URL.createObjectURL(f);
      if (f.type.startsWith('video/')) {
        const v = document.createElement('video');
        v.src = url; v.muted = true; v.loop = true; v.playsInline = true; v.crossOrigin = 'anonymous';
        const tex = new THREE.VideoTexture(v); tex.colorSpace = THREE.SRGBColorSpace;
        const item = this.addItem(tex, 16 / 9, v);
        v.addEventListener('loadedmetadata', () => this.setAspect(item, v.videoWidth / v.videoHeight));
        v.load();
      } else {
        const tex = await new THREE.TextureLoader().loadAsync(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.addItem(tex, tex.image.width / tex.image.height);
      }
    }
    this.focus = -1;
    return list.length;
  }
  removeAll() {
    for (const it of this.items) {
      this.group.remove(it.mesh); it.tex.dispose(); it.mat.dispose();
      if (it.video) { it.video.pause(); URL.revokeObjectURL(it.video.src); }
    }
    this.items = []; this.scroll = 0; this.focus = -1;
  }

  get step() { return (Math.PI * 2) / Math.max(1, this.items.length); }
  get front() {
    const n = this.items.length; if (!n) return -1;
    return ((Math.round(-this.scroll / this.step) % n) + n) % n;
  }
  drag(dx) { this.scroll += dx; this.vel = dx; if (this.focus >= 0) this.setFocus(-1); }
  next(dir = 1) { this.setFocus(-1); this.scroll = (Math.round(this.scroll / this.step) - dir) * this.step; this.vel = 0; }
  toggleFocus() { this.setFocus(this.focus >= 0 ? -1 : this.front); }
  setFocus(i) {
    if (this.focus >= 0) this.items[this.focus]?.video?.pause();
    this.focus = i;
    const v = this.items[i]?.video;
    if (v) v.play().catch(() => {});
  }

  update() {
    const n = this.items.length; if (!n) return;
    if (!this.dragging) {
      this.scroll += this.vel; this.vel *= 0.9;
      if (Math.abs(this.vel) < 0.002) {
        const target = Math.round(this.scroll / this.step) * this.step;
        this.scroll += (target - this.scroll) * 0.12;
      }
    }
    this.focusAmt += ((this.focus >= 0 ? 1 : 0) - this.focusAmt) * 0.12;
    const R = Math.max(2.4, (n * 1.9) / (Math.PI * 2));
    this.items.forEach((it, i) => {
      const a = i * this.step + this.scroll;
      const isF = i === this.focus;
      const lift = isF ? this.focusAmt : 0;
      it.mesh.position.set(Math.sin(a) * R * (1 - lift), 0.1 + lift * 0.1, -R + 1.0 + Math.cos(a) * R + lift * 1.6);
      it.mesh.rotation.y = a * (1 - lift);
      const s = 1 + lift * 0.7;
      it.mesh.scale.set(H * it.aspect * s, H * s, 1);
      const facing = (Math.cos(a) + 1) / 2;
      const dim = this.focus >= 0 && !isF ? 1 - this.focusAmt * 0.8 : 1;
      it.mat.opacity = (0.25 + facing * 0.75) * dim;
      it.frame.material.opacity = it.mat.opacity;
      it.frame.material.color.set(i === this.front ? 0xffd84a : 0x5ff4ff);
    });
  }
}
