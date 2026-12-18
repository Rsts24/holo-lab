// Floating holographic words you can spawn, grab, resize and throw away.
import * as THREE from 'three';

const WORDS = ['HELLO', 'HOLO', 'IDEA', 'BUILD', 'WOW', 'HI THERE', 'FUTURE', 'NICE', 'LAUNCH'];

function makeTexture(text, selected) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const font = '700 120px Rajdhani, sans-serif';
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 80;
  c.width = w; c.height = 180;
  x.font = font; x.textBaseline = 'middle';
  x.shadowColor = selected ? '#ffd84a' : '#5ff4ff'; x.shadowBlur = 28;
  x.fillStyle = selected ? '#ffe88a' : '#bdfaff';
  x.fillText(text, 40, 95);
  x.shadowBlur = 0; x.fillStyle = '#ffffff'; x.globalAlpha = 0.6; x.fillText(text, 40, 95);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { t, aspect: w / 180 };
}

export class Words {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group(); this.group.visible = false;
    stage.scene.add(this.group);
    this.items = [];
    this.selected = null;
    this.n = 0;
  }
  add(text, pos) {
    text = (text || WORDS[this.n++ % WORDS.length]).toUpperCase().slice(0, 28);
    const { t, aspect } = makeTexture(text, false);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const item = { sprite, text, aspect, size: 0.55, target: 0.55, fly: null };
    sprite.position.copy(pos || new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.3) * 1.6, 0));
    sprite.scale.set(0.01, 0.01, 1);
    this.group.add(sprite);
    this.items.push(item);
    this.select(item);
    return item;
  }
  select(item) {
    if (this.selected === item) return;
    for (const it of [this.selected, item]) if (it) {
      const sel = it === item;
      it.sprite.material.map.dispose();
      it.sprite.material.map = makeTexture(it.text, sel).t;
      it.sprite.material.needsUpdate = true;
    }
    this.selected = item;
  }
  nearest(x, y, maxPx = 220) {
    let best = null, bd = maxPx;
    for (const it of this.items) {
      if (it.fly) continue;
      const s = this.stage.worldToScreen(it.sprite.position);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  move(item, pos) { item.sprite.position.lerp(pos, 0.5); }
  resize(item, f) { item.target = Math.min(2.2, Math.max(0.2, item.target * f)); }
  dismiss(item, dir = 1) {
    if (!item) return;
    item.fly = dir;
    if (this.selected === item) this.selected = null;
  }
  clear() { for (const it of this.items) it.fly = (Math.random() < 0.5 ? -1 : 1); this.selected = null; }

  update() {
    for (const it of [...this.items]) {
      it.size += (it.target - it.size) * 0.2;
      it.sprite.scale.set(it.size * it.aspect, it.size, 1);
      if (it.fly) {
        it.sprite.position.x += it.fly * 0.25;
        it.sprite.material.opacity *= 0.88;
        if (it.sprite.material.opacity < 0.03) {
          this.group.remove(it.sprite);
          it.sprite.material.map.dispose(); it.sprite.material.dispose();
          this.items.splice(this.items.indexOf(it), 1);
        }
      } else {
        it.sprite.position.y += Math.sin(performance.now() / 800 + it.sprite.position.x) * 0.0015;
      }
    }
  }
}
