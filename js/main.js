// Holo Lab: wires hands, voice, touch and the 3D stage together.
import { Stage, SHAPES, COLORS, PALETTE } from './scene.js';
import { Physics } from './physics.js';
import { Gallery } from './gallery.js';
import { Words } from './words.js';
import { HandTracker } from './hands.js';
import { Voice } from './voice.js';
import { drawHands } from './overlay.js';

const $ = id => document.getElementById(id);
const gl = $('gl'), ov = $('overlay'), ox = ov.getContext('2d'), video = $('cam');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const cap = s => s[0].toUpperCase() + s.slice(1);
let W = innerWidth, H = innerHeight;
const dpr = Math.min(devicePixelRatio || 1, 2);
const M = () => Math.min(W, H);

const stage = new Stage(gl);
const physics = new Physics(stage);
const gallery = new Gallery(stage);
const words = new Words(stage);
const tracker = new HandTracker(video);
const voice = new Voice(text => command(text, true));

const st = { tv: false, mode: 'holo', rx: -0.3, ry: 0.6, rz: 0, s: 1, vx: 0, vy: 0.004, idle: true, ghost: false, clutch: false, live: false };
const hs = { prev: {}, origin: {}, two: null, grab: null, grabKey: null, grabZ: 0, hold: {}, colourT: 0, wordGrab: null, pinchY: null, wordPtr: null };

// ---------------------------------------------------------------- UI helpers
const HINTS = {
  holo: ['Pinch and move to spin. Pinch with both hands to resize. Point at it to recolour. Spread two open palms to explode. Hold a fist to reset.',
         'Drag to spin, pinch or scroll to zoom, tap it to change colour.'],
  gallery: ['Pinch and drag to scroll, swipe an open hand to flip, quick pinch-tap to open the front card.',
            'Drag to scroll, tap to open the front card.'],
  words: ['Hold up an open palm to make a word. Point to select, fist to grab, pinch and move up or down to resize, swipe to throw it away.',
          'Tap empty space to add a word, drag to move one, pinch to resize, flick to delete.']
};
const NAMES = { holo: 'Hologram', gallery: 'Gallery', words: 'Words' };
function setStatus(t) { $('status').textContent = t; }
function hint() { setStatus(HINTS[st.mode][st.live ? 0 : 1]); }

let sayTimer = 0;
function say(text, speak = false) {
  $('jText').textContent = text;
  $('jester').classList.remove('hidden');
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => $('jester').classList.add('hidden'), 5000);
  if (speak) voice.speak(text);
}

function setMode(m) {
  st.mode = m;
  stage.holoLayer.visible = m === 'holo';
  stage.showBase = m === 'holo';
  gallery.group.visible = m === 'gallery';
  words.group.visible = m === 'words';
  if (m !== 'gallery') gallery.setFocus(-1);
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  document.querySelectorAll('[data-for]').forEach(b => b.classList.toggle('off', b.dataset.for !== m));
  $('modeLine').textContent = `${NAMES[m]} mode`;
  $('rMode').textContent = NAMES[m];
  hs.prev = {}; hs.two = null; hs.grab = null;
  hint();
}
function press(id, on) { $(id).setAttribute('aria-pressed', on ? 'true' : 'false'); }
function setPhysics(on) { physics.enabled = on; press('bPhys', on); }
function setClutch(on) { st.clutch = on; press('bClutch', on); }
function setGhost(on) {
  st.ghost = on; press('bGhost', on);
  document.body.classList.toggle('ghost', on);
  if (on) ox.clearRect(0, 0, W, H);
}

// ---------------------------------------------------------------- actions
function rotate(dx, dy) {
  const k = st.tv ? 6 : 4;
  st.ry += dx * k; st.rx += dy * k; st.vy = dx * k * 0.6; st.vx = dy * k * 0.6;
}
function zoom(f) { st.s = Math.min(3, Math.max(0.4, st.s * f)); }
function recolour(o) {
  const i = PALETTE.indexOf(o.color);
  o.setColor(PALETTE[(i + 1) % PALETTE.length]);
}
function resetHolo() {
  Object.assign(st, { rx: -0.3, ry: 0.6, rz: 0, s: 1, vx: 0, vy: 0.004, idle: true });
  stage.holo.explodeTarget = 0;
  stage.holo.root.position.set(0, 0, 0);
  physics.vel(stage.holo).set(0, 0, 0);
}
function resetAll() {
  resetHolo(); stage.clearBlocks(); setPhysics(false); words.clear(); gallery.setFocus(-1);
}
function addBlock() {
  setMode('holo');
  stage.addBlock();
  if (!physics.enabled) setPhysics(true);
}
function nearestBody(p) {
  let best = null, bd = Infinity;
  for (const o of physics.bodies()) {
    const c = stage.worldToScreen(o.root.position);
    const e = stage.worldToScreen(o.root.position.clone().setX(o.root.position.x + o.radius * o.root.scale.x));
    const r = Math.abs(e.x - c.x);
    const d = dist(c, p);
    if (d < r * 1.3 + 40 && d < bd) { bd = d; best = o; }
  }
  return best;
}

// ---------------------------------------------------------------- hand gestures
function holdCheck(list, kind, ms, info, now, fn) {
  const keys = new Set(list.map(h => kind + h.key));
  for (const k of Object.keys(hs.hold)) if (k.startsWith(kind) && !keys.has(k)) delete hs.hold[k];
  for (const h of list) {
    const k = kind + h.key;
    const e = hs.hold[k] || (hs.hold[k] = { t: now, done: false });
    if (e.done) continue;
    const p = Math.min(1, (now - e.t) / ms);
    info.progress[h.key] = p;
    if (p >= 1) { e.done = true; fn(h); }
  }
}

// Deadzone: ignore sub-pixel tremor so a held pinch doesn't slowly drift the hologram.
function trackPinch(h) {
  const p = h.g.pinchPt;
  if (!hs.origin[h.key]) hs.origin[h.key] = p;
  const prev = hs.prev[h.key];
  if (prev && dist(p, prev) < 1.5) return { p: prev, prev, moved: dist(prev, hs.origin[h.key]) };
  hs.prev = { [h.key]: p };
  return { p, prev, moved: dist(p, hs.origin[h.key]) };
}

function holoHands(now, dt, active, pinches, info) {
  if (!st.clutch) holdCheck(active.filter(h => h.g.fist), 'fist', 800, info, now, () => { resetHolo(); say('Reset.'); });

  if (pinches.length === 1) {
    const h = pinches[0];
    const { p, prev } = trackPinch(h);
    if (physics.enabled && !hs.grab) { hs.grab = nearestBody(p); hs.grabKey = h.key; hs.grabZ = hs.grab?.root.position.z || 0; }
    if (physics.enabled && hs.grab && hs.grabKey === h.key) physics.carry(hs.grab, stage.screenToWorld(p.x, p.y, hs.grabZ), dt);
    else if (prev) rotate((p.x - prev.x) / M(), (p.y - prev.y) / M());
    hs.two = null;
  } else if (pinches.length >= 2 && !st.clutch) {
    hs.grab = null; hs.prev = {};
    const [a, b] = pinches.map(h => h.g.pinchPt);
    const d = dist(a, b), ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (hs.two) {
      zoom(d / hs.two.d);
      let da = ang - hs.two.ang;
      if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      st.rz -= da;
    }
    hs.two = { d, ang };
  } else { hs.grab = null; hs.prev = {}; hs.two = null; }

  for (const h of active) if (h.g.point && now - hs.colourT > 700) {
    const o = stage.pick(h.g.tip.x, h.g.tip.y);
    if (o) { recolour(o); hs.colourT = now; }
  }

  const opens = active.filter(h => h.g.open);
  if (opens.length === 2 && !st.clutch) {
    const d = dist(opens[0].g.palmC, opens[1].g.palmC) / M();
    stage.holo.explodeTarget = Math.min(1, Math.max(0, (d - 0.35) / 0.55));
  }
}

function galleryHands(now, active, pinches, info) {
  if (pinches.length === 1) {
    const { p, prev, moved } = trackPinch(pinches[0]);
    gallery.dragging = true;
    if (prev && moved > 30) gallery.drag((p.x - prev.x) / M() * 3);
  } else { gallery.dragging = false; hs.prev = {}; }
  for (const h of active) {
    if (h.g.tap) gallery.toggleFocus();
    if (h.g.swipe) gallery.next(-h.g.swipe);
  }
  holdCheck(active.filter(h => h.g.fist), 'gfist', 600, info, now, () => gallery.setFocus(-1));
}

function wordsHands(now, active, pinches, info) {
  holdCheck(active.filter(h => h.g.open), 'palm', 700, info, now, h => {
    words.add(null, stage.screenToWorld(h.g.palmC.x, h.g.palmC.y));
  });
  for (const h of active) {
    if (h.g.point) { const it = words.nearest(h.g.tip.x, h.g.tip.y); if (it) words.select(it); }
    if (h.g.swipe && words.selected) words.dismiss(words.selected, h.g.swipe);
  }
  const fist = active.find(h => h.g.fist);
  if (fist) {
    if (!hs.wordGrab) { hs.wordGrab = words.nearest(fist.g.palmC.x, fist.g.palmC.y, 260); if (hs.wordGrab) words.select(hs.wordGrab); }
    if (hs.wordGrab) words.move(hs.wordGrab, stage.screenToWorld(fist.g.palmC.x, fist.g.palmC.y));
  } else hs.wordGrab = null;
  const pin = pinches[0];
  if (pin && words.selected) {
    const y = pin.g.pinchPt.y;
    if (hs.pinchY != null) words.resize(words.selected, Math.exp(-(y - hs.pinchY) / M() * 3));
    hs.pinchY = y;
  } else hs.pinchY = null;
}

// Air cursor: point at any on-screen button and hold still to press it (no touching).
let airEl = null, airT = 0, airPos = null;
function airCursor(now, hands, info) {
  const h = hands.find(h => h.g.point);
  let el = null;
  if (h) {
    const e = document.elementFromPoint(h.g.tip.x, h.g.tip.y);
    el = e?.closest?.('button:not(:disabled)') || null;
  }
  if (el !== airEl) {
    airEl?.classList.remove('air');
    airEl = el; airT = now; airPos = h?.g.tip;
    el?.classList.add('air');
  }
  if (!el) return;
  if (dist(h.g.tip, airPos) > (st.tv ? 90 : 60)) { airT = now; airPos = h.g.tip; }
  const p = Math.max(0, Math.min(1, (now - airT) / (st.tv ? 1000 : 850)));
  info.air = { x: h.g.tip.x, y: h.g.tip.y, p };
  h.g.point = false;                 // don't also recolour/select behind the button
  if (p >= 1) { el.click(); airT = now + 700; }
}

function handleHands(now, dt) {
  const hands = tracker.hands;
  const info = { progress: {}, inactive: new Set(), clutchKey: null, tv: st.tv };
  let active = hands;
  if (st.clutch) {
    const c = hands.find(h => h.g.fist);
    if (c) { info.clutchKey = c.key; active = hands.filter(h => h !== c); }
    else active = [];
    for (const h of hands) if (!active.includes(h) && h.key !== info.clutchKey) info.inactive.add(h.key);
  }
  for (const k of Object.keys(hs.origin)) if (!active.some(h => h.key === k && h.g.pinch)) delete hs.origin[k];
  airCursor(now, active, info);
  const pinches = active.filter(h => h.g.pinch);
  if (st.mode === 'holo') holoHands(now, dt, active, pinches, info);
  else if (st.mode === 'gallery') galleryHands(now, active, pinches, info);
  else wordsHands(now, active, pinches, info);

  $('rHands').textContent = hands.length;
  const byLabel = l => hands.find(h => h.label === l)?.g.name || '–';
  $('rG0').textContent = byLabel('Left');
  $('rG1').textContent = byLabel('Right');
  if (!st.ghost) drawHands(ox, W, H, hands, info);
}

// ---------------------------------------------------------------- touch / mouse
const ptrs = new Map();
let pinchD = 0;
gl.addEventListener('pointerdown', e => {
  gl.setPointerCapture(e.pointerId);
  const now = performance.now();
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now, vx: 0 });
  if (st.ghost && ptrs.size >= 2) { setGhost(false); return; }
  if (ptrs.size !== 1) { hs.grab = null; hs.wordPtr = null; return; }
  const p = { x: e.clientX, y: e.clientY };
  if (st.mode === 'holo' && physics.enabled) {
    const b = nearestBody(p);
    if (b) { hs.grab = b; hs.grabKey = 'ptr'; hs.grabZ = b.root.position.z; }
  }
  if (st.mode === 'words') { hs.wordPtr = words.nearest(p.x, p.y, 120); if (hs.wordPtr) words.select(hs.wordPtr); }
  if (st.mode === 'gallery') gallery.dragging = true;
});
gl.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY; p.vx = dx;
  if (ptrs.size === 1) {
    if (st.mode === 'holo') {
      if (hs.grab && hs.grabKey === 'ptr') physics.carry(hs.grab, stage.screenToWorld(p.x, p.y, hs.grabZ), 1 / 60);
      else rotate(dx / M(), dy / M());
    } else if (st.mode === 'gallery') {
      if (Math.hypot(p.x - p.sx, p.y - p.sy) > 10) gallery.drag(dx / M() * 3);
    } else if (hs.wordPtr) {
      hs.wordPtr.sprite.position.copy(stage.screenToWorld(p.x, p.y));
    }
  } else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD) {
      if (st.mode === 'words' && words.selected) words.resize(words.selected, d / pinchD);
      else if (st.mode === 'holo') zoom(d / pinchD);
    }
    pinchD = d;
  }
});
function pointerEnd(e) {
  const p = ptrs.get(e.pointerId); if (!p) return;
  ptrs.delete(e.pointerId); pinchD = 0;
  const moved = Math.hypot(p.x - p.sx, p.y - p.sy), dur = performance.now() - p.t;
  const tap = moved < 8 && dur < 350 && ptrs.size === 0;
  if (st.mode === 'holo') {
    if (tap) { const o = stage.pick(p.x, p.y); if (o) recolour(o); }
    if (hs.grabKey === 'ptr') hs.grab = null;
  } else if (st.mode === 'gallery') {
    if (tap) gallery.toggleFocus();
    if (!ptrs.size) gallery.dragging = false;
  } else {
    if (tap && !hs.wordPtr) words.add(null, stage.screenToWorld(p.x, p.y));
    else if (hs.wordPtr && Math.abs(p.vx) > 25) words.dismiss(hs.wordPtr, Math.sign(p.vx));
    hs.wordPtr = null;
  }
}
gl.addEventListener('pointerup', pointerEnd);
gl.addEventListener('pointercancel', pointerEnd);
gl.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(-e.deltaY * 0.0015);
  if (st.mode === 'words' && words.selected) words.resize(words.selected, f); else zoom(f);
}, { passive: false });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape' && st.ghost) setGhost(false);
  if (e.key === '1') setMode('holo');
  if (e.key === '2') setMode('gallery');
  if (e.key === '3') setMode('words');
});

// ---------------------------------------------------------------- JESTER commands
function command(raw, spoken = false) {
  const t = raw.toLowerCase().replace(/[.,!?]/g, '').replace(/^(hey |ok |okay )?(jester|jarvis)\s*/, '').trim();
  if (!t) return;
  say(reply(t), spoken || voice.listening);
}

function reply(t) {
  let m;
  const has = re => re.test(t);
  if (has(/what can you do|help|commands|how does this work/)) {
    return 'I can switch shapes, change colours, explode things, turn on physics, show your photos, write words in the air and project onto a hologram pyramid. Try "colour red" or "physics on".';
  }
  if (has(/^(hi|hello|hey)\b/)) return 'Hello. Ready when you are.';
  if (has(/thank/)) return 'Any time.';
  if ((m = t.match(/^(?:write|type|say|spell)\s+(.+)/))) { setMode('words'); words.add(m[1]); return `Writing "${m[1].toUpperCase().slice(0, 28)}".`; }
  if (has(/\btv\b|television|big screen/)) { const on = !has(/\b(off|disable|stop)\b/); setTV(on); return on ? 'TV mode on.' : 'TV mode off.'; }
  if (has(/hands[- ]?free/)) { const on = !has(/\b(off|disable|stop)\b/); setHandsFree(on); return on ? 'Hands-free on.' : 'Hands-free off.'; }
  if (has(/gestures|show help|how do i/)) { if (!$('help').open) $('help').showModal(); return 'Here are the gestures. Say "close" when you are done.'; }
  if ($('help').open && has(/close|done|got it|ok/)) { $('help').close(); return 'Closed.'; }
  if (has(/ghost|pyramid|pepper/)) { const on = !has(/\b(off|exit|stop|close)\b/); setGhost(on); return on ? 'Ghost mode on. Put the pyramid in the middle of the screen.' : 'Ghost mode off.'; }
  if (has(/clutch|safety/)) { const on = !has(/\b(off|disable)\b/); setClutch(on); return on ? 'Clutch on. Make a fist with one hand to use the other.' : 'Clutch off.'; }
  if (has(/physics|gravity/)) { const on = !has(/\b(off|disable)\b|no gravity/); setPhysics(on); return on ? 'Physics on. Grab it and throw it.' : 'Physics off. Everything floats again.'; }
  if (has(/camera|track(ing)? (my )?hands|hands on/)) { startCamera(); return 'Starting the camera.'; }
  if (has(/gallery|photos?|pictures?|videos?/) && !has(/next|previous|open|close/)) { setMode('gallery'); return 'Gallery mode.'; }
  if (has(/words? mode|text mode|writing mode/)) { setMode('words'); return 'Words mode. Hold up an open palm.'; }
  if (has(/hologram|holo mode|shapes? mode|model mode/)) { setMode('holo'); return 'Hologram mode.'; }
  if (st.mode === 'gallery') {
    if (has(/next|right|forward/)) { gallery.next(1); return 'Next.'; }
    if (has(/previous|back|left|last/)) { gallery.next(-1); return 'Previous.'; }
    if (has(/open|show|focus|zoom/)) { gallery.setFocus(gallery.front); return 'Opening it.'; }
    if (has(/close|shrink/)) { gallery.setFocus(-1); return 'Closed.'; }
  }
  if (st.mode === 'words') {
    if (has(/clear|delete all|remove all/)) { words.clear(); return 'Cleared the words.'; }
    if (has(/delete|remove|throw/)) { if (words.selected) { words.dismiss(words.selected, 1); return 'Gone.'; } return 'Point at a word first.'; }
    if (has(/bigger|larger|grow/) && words.selected) { words.resize(words.selected, 1.4); return 'Bigger.'; }
    if (has(/smaller|shrink/) && words.selected) { words.resize(words.selected, 0.7); return 'Smaller.'; }
  }
  if (has(/explode|break|blow (it )?up|apart/)) { setMode('holo'); stage.holo.explodeTarget = 1; return 'Exploded view.'; }
  if (has(/assemble|put it back|together|implode|rebuild/)) { stage.holo.explodeTarget = 0; return 'Reassembled.'; }
  if (has(/(clear|remove|delete) (the )?blocks/)) { stage.clearBlocks(); return 'Blocks cleared.'; }
  if (has(/\bblock|spawn|\bdrop\b/)) { addBlock(); return 'Block incoming.'; }
  const colour = Object.keys(COLORS).find(c => new RegExp(`\\b${c}\\b`).test(t)) || (has(/\b(grey|gray)\b/) ? 'white' : null);
  if (colour) { setMode('holo'); stage.holo.setColor(COLORS[colour]); return `${cap(colour)} it is.`; }
  if (has(/previous shape|last shape|go back/)) { setMode('holo'); return `${stage.setShape(stage.shapeIndex - 1)}.`; }
  if (has(/next|another|change (the )?shape|different/)) { setMode('holo'); return `${stage.setShape(stage.shapeIndex + 1)}.`; }
  const shape = SHAPES.findIndex(s => s.keys.some(k => new RegExp(`\\b${k}\\b`).test(t)));
  if (shape >= 0) { setMode('holo'); return `${stage.setShape(shape)}.`; }
  if (has(/bigger|larger|grow|zoom in/)) { zoom(1.3); return 'Bigger.'; }
  if (has(/smaller|shrink|zoom out/)) { zoom(1 / 1.3); return 'Smaller.'; }
  if (has(/stop|freeze|hold still|pause/)) { st.idle = false; st.vx = st.vy = 0; return 'Holding still.'; }
  if (has(/spin|rotate|turn/)) { st.idle = true; st.vy = 0.06; return 'Spinning.'; }
  if (has(/reset|start over/)) { resetAll(); return 'Reset.'; }
  return `I didn't catch "${t}". Say "what can you do" for ideas.`;
}

// ---------------------------------------------------------------- buttons
async function startCamera() {
  if (st.live) return;
  const b = $('bCam'); b.disabled = true;
  try {
    await tracker.start(setStatus);
    st.live = true;
    document.body.classList.add('live');
    b.hidden = true;
    hint();
    keepAwake();
    if (!st.handsfree) say('Hand tracking online.');
  } catch (err) {
    console.error('Hand tracking failed to start:', err);
    b.disabled = false;
    const n = err?.name, msg =
      err?.message === 'camera-api' || n === 'SecurityError' ? 'Camera is not available on this page. Open it over https (e.g. GitHub Pages). Touch and mouse still work.'
      : n === 'NotAllowedError' ? 'Camera permission was blocked. Allow it in your browser settings and try again. Touch and mouse still work.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No camera was found on this device. Touch and mouse still work.'
      : n === 'NotReadableError' ? 'The camera is busy in another app. Close it and try again.'
      : `Hand tracking could not start (${(err?.message || err?.name || String(err)).slice(0, 120)}). Try again, or open the page with ?reset at the end. Touch and mouse still work.`;
    setStatus(msg);
  }
}
$('bCam').onclick = startCamera;

// ---------------------------------------------------------------- hands-free mode
const HF_KEY = 'holo.handsfree';
function savedHF() {
  try { return new URLSearchParams(location.search).has('handsfree') || localStorage.getItem(HF_KEY) === '1'; }
  catch { return false; }
}
let wakeLock = null;
async function keepAwake() {
  if (!st.handsfree || !('wakeLock' in navigator) || document.hidden) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
async function permState(name) {
  try { return (await navigator.permissions.query({ name })).state; } catch { return 'prompt'; }
}
function startVoice() {
  if (voice.supported && !voice.listening) { voice.start(); press('bVoice', true); }
}
async function setHandsFree(on, auto = false) {
  st.handsfree = on; press('bHands', on);
  try { localStorage.setItem(HF_KEY, on ? '1' : '0'); } catch {}
  if (!on) { try { await wakeLock?.release(); } catch {} wakeLock = null; return; }
  const cam = await permState('camera'), mic = await permState('microphone');
  if (auto && (cam !== 'granted' || (voice.supported && mic !== 'granted'))) {
    setStatus('Hands-free: tap anywhere once to allow the camera and microphone. After that it starts by itself.');
    addEventListener('pointerdown', () => { startCamera(); startVoice(); keepAwake(); }, { once: true, capture: true });
    return;
  }
  startCamera(); startVoice(); keepAwake();
  say('Hands-free on. Point at a button and hold still to press it, or just talk to me.');
}
$('bHands').onclick = () => setHandsFree(!st.handsfree);

// ---------------------------------------------------------------- TV mode
// Big buttons and labels you can read from the sofa, a higher camera resolution so small,
// far-away hands are still found, more reach and rotation per hand movement.
const TV_KEY = 'holo.tv';
function setTV(on) {
  st.tv = on; press('bTV', on);
  document.body.classList.toggle('tv', on);
  tracker.setTV(on);
  try { localStorage.setItem(TV_KEY, on ? '1' : '0'); } catch {}
}
$('bTV').onclick = () => { setTV(!st.tv); say(st.tv ? 'TV mode on. Stand about two metres back.' : 'TV mode off.'); };
function savedTV() {
  try { return new URLSearchParams(location.search).has('tv') || localStorage.getItem(TV_KEY) === '1'; } catch { return false; }
}
$('bVoice').onclick = () => {
  if (!voice.supported) { say('Voice needs Chrome or Edge. You can type commands in the box below instead.'); return; }
  if (voice.listening) { voice.stop(); press('bVoice', false); say('Voice off.'); }
  else { voice.start(); press('bVoice', true); say('JESTER online. Say "what can you do".', true); }
};
voice.onError = () => { press('bVoice', false); say('Microphone access was blocked. You can type commands instead.'); };
$('bPhys').onclick = () => { setPhysics(!physics.enabled); say(physics.enabled ? 'Physics on. Grab it and throw it.' : 'Physics off.'); };
$('bClutch').onclick = () => { setClutch(!st.clutch); say(st.clutch ? 'Clutch on. Make a fist with one hand to use the other.' : 'Clutch off.'); };
$('bGhost').onclick = () => setGhost(!st.ghost);
$('bShape').onclick = () => say(stage.setShape(stage.shapeIndex + 1));
$('bExplode').onclick = () => { stage.holo.explodeTarget = stage.holo.explodeTarget > 0.5 ? 0 : 1; };
$('bBlock').onclick = addBlock;
$('bWord').onclick = () => words.add();
$('bReset').onclick = () => { resetAll(); say('Reset.'); };
$('bHelp').onclick = () => $('help').showModal();
document.querySelectorAll('#modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('fModel').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  say('Loading model…');
  try { setMode('holo'); const name = await stage.loadModel(f); resetHolo(); say(`Loaded ${name}.`); }
  catch (err) { say("I couldn't read that model. Try a .glb or .obj file."); }
};
$('fMedia').onchange = async e => {
  const files = e.target.files;
  try { const n = await gallery.addFiles(files); setMode('gallery'); say(`Added ${n} item${n === 1 ? '' : 's'}.`); }
  catch { say("Some of those files couldn't be opened."); }
  e.target.value = '';
};
$('cmd').onsubmit = e => { e.preventDefault(); const v = $('cmdIn').value; $('cmdIn').value = ''; command(v); };

// ---------------------------------------------------------------- loop
function size() {
  W = innerWidth; H = innerHeight;
  stage.resize(W, H);
  ov.width = W * dpr; ov.height = H * dpr; ox.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', size);
size();
setMode('holo');
if (savedTV()) setTV(true);
if (savedHF()) setHandsFree(true, true);

// Offline support: cache the app, libraries and hand model after the first visit.
// ?reset wipes the saved copy (use if an old version is stuck).
const APP_VERSION = '6';
(async () => {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  if (new URLSearchParams(location.search).has('reset')) {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
    location.replace(location.pathname);
    return;
  }
  // when a newer version takes over, reload once so its code is used straight away
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
})();
$('modeLine').title = `Version ${APP_VERSION}`;

// Adaptive resolution: if the frame rate drops, render fewer pixels; raise it again when smooth.
const MAX_DPR = Math.min(devicePixelRatio || 1, 2);
let renderDpr = Math.min(MAX_DPR, 1.5), good = 0;
stage.setPixelRatio(renderDpr);
function adapt(fps) {
  if (document.hidden) return;
  if (fps < 40 && renderDpr > 0.75) { renderDpr = Math.max(0.75, renderDpr - 0.25); stage.setPixelRatio(renderDpr); good = 0; }
  else if (fps > 56 && renderDpr < MAX_DPR && ++good >= 6) { renderDpr = Math.min(MAX_DPR, renderDpr + 0.25); stage.setPixelRatio(renderDpr); good = 0; }
}

let last = performance.now(), lastDetect = last, frames = 0, fpsT = last;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;

  if (tracker.detect(now, W, H)) { handleHands(now, (now - lastDetect) / 1000); lastDetect = now; }

  const grabbing = hs.grab || Object.keys(hs.prev).length || hs.two || (ptrs.size && st.mode === 'holo');
  if (!grabbing) { st.rx += st.vx; st.ry += st.vy; }
  st.vx *= 0.94;
  st.vy = st.idle ? st.vy * 0.94 + 0.00024 : st.vy * 0.94;

  const h = stage.holo;
  h.spin.rotation.set(st.rx, st.ry, st.rz);
  h.root.scale.setScalar(h.root.scale.x + (st.s - h.root.scale.x) * 0.25);
  physics.step(dt, hs.grab);
  if (!physics.enabled && st.mode === 'holo') h.root.position.y += Math.sin(now / 900) * 0.0015;
  for (const b of stage.blocks) {
    const v = physics.vel(b);
    b.spin.rotation.x += v.z * dt; b.spin.rotation.z -= v.x * dt;
    if (!physics.enabled) b.spin.rotation.y += 0.01;
  }

  stage.update(now);
  gallery.update();
  words.update();
  stage.render(st.ghost);

  frames++;
  if (now - fpsT > 500) {
    const fps = frames * 1000 / (now - fpsT);
    $('rFps').textContent = Math.round(fps);
    adapt(fps);
    $('rScale').textContent = st.s.toFixed(2);
    frames = 0; fpsT = now;
  }
}
requestAnimationFrame(loop);
