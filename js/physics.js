// Tiny sphere physics: gravity, floor and wall bounces, collisions between holograms, throwing.
import * as THREE from 'three';

const GRAVITY = -9.0, BOUNCE = 0.55, FRICTION = 0.985;

export class Physics {
  constructor(stage) {
    this.stage = stage;
    this.enabled = false;
    this.v = new Map();   // HoloObject -> velocity
  }
  vel(o) {
    if (!this.v.has(o)) this.v.set(o, new THREE.Vector3());
    return this.v.get(o);
  }
  bodies() { return [this.stage.holo, ...this.stage.blocks]; }

  step(dt, grabbed) {
    const st = this.stage, list = this.bodies();
    const floor = -1.9, b = st.bounds();
    dt = Math.min(dt, 1 / 30);
    for (const o of list) {
      const p = o.root.position, v = this.vel(o), r = o.radius * o.root.scale.x * 0.85;
      if (o === grabbed) continue;
      if (!this.enabled) {
        // float back home
        if (o === st.holo) { p.lerp(new THREE.Vector3(0, 0, 0), 0.08); v.set(0, 0, 0); }
        else { v.multiplyScalar(0.9); p.addScaledVector(v, dt); p.y += Math.sin(performance.now() / 700 + p.x) * 0.002; }
        continue;
      }
      v.y += GRAVITY * dt;
      p.addScaledVector(v, dt);
      if (p.y - r < floor) { p.y = floor + r; if (v.y < 0) v.y = -v.y * BOUNCE; v.x *= 0.92; v.z *= 0.92; if (Math.abs(v.y) < 0.4) v.y = 0; }
      const mx = b.x - r;
      if (p.x < -mx) { p.x = -mx; v.x = Math.abs(v.x) * BOUNCE; }
      if (p.x > mx) { p.x = mx; v.x = -Math.abs(v.x) * BOUNCE; }
      if (p.y + r > b.y + 1.5) { p.y = b.y + 1.5 - r; v.y = -Math.abs(v.y) * BOUNCE; }
      if (p.z < -2) { p.z = -2; v.z = Math.abs(v.z) * BOUNCE; }
      if (p.z > 1.5) { p.z = 1.5; v.z = -Math.abs(v.z) * BOUNCE; }
      v.multiplyScalar(FRICTION);
    }
    if (!this.enabled) return;
    // sphere-sphere collisions
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], c = list[j];
      const ra = a.radius * a.root.scale.x * 0.85, rc = c.radius * c.root.scale.x * 0.85;
      const d = new THREE.Vector3().subVectors(c.root.position, a.root.position);
      const dist = d.length(), min = ra + rc;
      if (dist === 0 || dist >= min) continue;
      d.divideScalar(dist);
      const ma = a === grabbed ? 0 : 1, mc = c === grabbed ? 0 : 1;
      if (!ma && !mc) continue;
      const push = (min - dist) / (ma + mc);
      a.root.position.addScaledVector(d, -push * ma);
      c.root.position.addScaledVector(d, push * mc);
      const va = this.vel(a), vc = this.vel(c);
      const rel = new THREE.Vector3().subVectors(vc, va).dot(d);
      if (rel < 0) {
        const imp = -(1 + BOUNCE) * rel / (ma + mc);
        va.addScaledVector(d, -imp * ma);
        vc.addScaledVector(d, imp * mc);
      }
    }
  }

  // carry a body to a world point, remembering the velocity for the throw
  carry(o, target, dt) {
    const p = o.root.position, v = this.vel(o);
    const nv = target.clone().sub(p).divideScalar(Math.max(dt, 1 / 120));
    v.lerp(nv, 0.5);
    if (v.length() > 14) v.setLength(14);
    p.lerp(target, 0.6);
  }
}
