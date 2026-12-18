// Webcam hand tracking (MediaPipe HandLandmarker) + gesture recognition.
// Everything runs on the device; camera frames are never stored or sent.
//
// Accuracy notes
// - Gestures are judged from MediaPipe's 3D "world" landmarks (real metres), so they keep
//   working when the hand is turned, tilted or far from the camera.
// - Screen positions go through a One Euro filter: almost no jitter when the hand is still,
//   almost no lag when it moves fast.
// - A gesture must hold for a couple of frames before it counts, so it doesn't flicker.

// Paths are resolved from this file (js/), not the page, so dynamic import() finds them.
const LIB = new URL('../vendor/mediapipe/vision_bundle.mjs', import.meta.url).href;
const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
const LOCAL_MODEL = new URL('../vendor/mediapipe/hand_landmarker.task', import.meta.url).href;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// ---- One Euro filter -------------------------------------------------------
const alpha = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut) / dt);
class OneEuro {
  constructor(minCut, beta, dCut = 1) { this.minCut = minCut; this.beta = beta; this.dCut = dCut; this.t = null; }
  filter(x, t) {
    if (this.t === null) { this.t = t; this.x = x; this.dx = 0; return x; }
    const dt = Math.max(1e-3, (t - this.t) / 1000);
    this.t = t;
    this.dx += alpha(this.dCut, dt) * ((x - this.x) / dt - this.dx);
    this.x += alpha(this.minCut + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}

export class HandTracker {
  constructor(video) {
    this.video = video;
    this.lm = null;
    this.running = false;
    this.lastT = -1;
    this.filters = {};    // key -> [OneEuro x 42]
    this.state = {};      // key -> gesture state
    this.hands = [];
    this.tv = false;
    this.gain = 1;        // reach boost: small hand moves cover more of the screen
  }

  setTV(on) {
    this.tv = on;
    this.gain = on ? 1.35 : 1;
    const track = this.video.srcObject?.getVideoTracks?.()[0];
    if (track) track.applyConstraints(this.constraints()).catch(() => {});
  }
  constraints() {
    // Phones/near: 640x480 is plenty and fast. TV/far: more pixels so small hands are still found.
    return this.tv ? { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
                   : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
  }

  async start(onStatus) {
    onStatus('Starting camera…');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera-api');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', ...this.constraints() }, audio: false });
    this.video.srcObject = stream;
    await this.video.play();
    onStatus('Loading hand-tracking model…');
    const { FilesetResolver, HandLandmarker } = await import(LIB);
    const fs = await FilesetResolver.forVisionTasks(WASM);
    const local = await fetch(LOCAL_MODEL).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const base = local ? { modelAssetBuffer: new Uint8Array(local) } : { modelAssetPath: MODEL };
    const opts = delegate => ({
      baseOptions: { ...base, delegate }, runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.55
    });
    try { this.lm = await HandLandmarker.createFromOptions(fs, opts('GPU')); }
    catch { this.lm = await HandLandmarker.createFromOptions(fs, opts('CPU')); }
    this.running = true;
  }

  // normalised video coords -> screen pixels (video is mirrored + object-fit: cover), with reach gain
  toScreen(p, W, H) {
    const vw = this.video.videoWidth || 640, vh = this.video.videoHeight || 480;
    const s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    let x = W - (p.x * vw * s + ox), y = p.y * vh * s + oy;
    if (this.gain !== 1) { x = W / 2 + (x - W / 2) * this.gain; y = H / 2 + (y - H / 2) * this.gain; }
    return { x, y };
  }

  // returns true when there is a new detection
  detect(now, W, H) {
    if (!this.running || this.video.readyState < 2 || this.video.currentTime === this.lastT) return false;
    this.lastT = this.video.currentTime;
    let r;
    try { r = this.lm.detectForVideo(this.video, now); } catch { return false; }
    const seen = new Set();
    this.hands = (r.landmarks || []).map((raw, i) => {
      // MediaPipe labels assume a mirrored image; our frames are not mirrored, so flip.
      const label = r.handednesses?.[i]?.[0]?.categoryName === 'Left' ? 'Right' : 'Left';
      let key = label; if (seen.has(key)) key += '2'; seen.add(key);
      const f = this.filters[key] || (this.filters[key] = Array.from({ length: 42 }, () => new OneEuro(1.5, 0.01)));
      const lm = raw.map((p, k) => {
        const s = this.toScreen(p, W, H);
        return { x: f[k * 2].filter(s.x, now), y: f[k * 2 + 1].filter(s.y, now) };
      });
      const world = r.worldLandmarks?.[i] || raw;
      const st = this.state[key] || (this.state[key] = { pinchRaw: false, cand: 'Hand', count: 0, stable: 'Hand', hist: [], swipeT: 0, pinchStart: null });
      return { key, label, lm, g: classify(lm, world, st, now, W, this.tv) };
    });
    for (const k of Object.keys(this.filters)) if (!seen.has(k)) { delete this.filters[k]; delete this.state[k]; }
    return true;
  }
}

// ---- gesture recognition -------------------------------------------------
function straightness(w, m, p, t) {
  const ax = w[p].x - w[m].x, ay = w[p].y - w[m].y, az = w[p].z - w[m].z;
  const bx = w[t].x - w[p].x, by = w[t].y - w[p].y, bz = w[t].z - w[p].z;
  return (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1);
}

function classify(h, w, st, now, W, tv) {
  // finger straightness from the 3D skeleton: 1 = straight, below ~0.3 = curled
  const idx = straightness(w, 5, 6, 8), mid = straightness(w, 9, 10, 12),
        rng = straightness(w, 13, 14, 16), pky = straightness(w, 17, 18, 20);
  const ext = s => s > 0.8, curl = s => s < 0.35;
  const pinchDist = d3(w[4], w[8]);               // metres
  const thumbOut = d3(w[4], w[5]) > 0.05;

  const fistRaw = curl(idx) && curl(mid) && curl(rng) && curl(pky);
  if (fistRaw) st.pinchRaw = false;
  else if (!st.pinchRaw && pinchDist < 0.032) st.pinchRaw = true;
  else if (st.pinchRaw && pinchDist > 0.05) st.pinchRaw = false;
  const openRaw = ext(idx) && ext(mid) && ext(rng) && ext(pky) && thumbOut;
  const pointRaw = ext(idx) && mid < 0.6 && rng < 0.6 && pky < 0.6;

  const raw = st.pinchRaw ? 'Pinch' : fistRaw ? 'Fist' : pointRaw ? 'Point' : openRaw ? 'Open palm' : 'Hand';
  if (raw === st.cand) st.count++; else { st.cand = raw; st.count = 1; }
  const need = raw === 'Pinch' || st.stable === 'Pinch' ? 2 : 3;   // frames a gesture must hold
  if (st.count >= need) st.stable = raw;

  const name = st.stable;
  const pinch = name === 'Pinch', fist = name === 'Fist', point = name === 'Point', open = name === 'Open palm';
  const pinchPt = { x: (h[4].x + h[8].x) / 2, y: (h[4].y + h[8].y) / 2 };
  const palmC = { x: (h[0].x + h[5].x + h[17].x) / 3, y: (h[0].y + h[5].y + h[17].y) / 3 };

  // pinch tap: short pinch with little movement
  let tap = false;
  if (pinch && !st.pinchStart) st.pinchStart = { t: now, x: pinchPt.x, y: pinchPt.y };
  if (!pinch && st.pinchStart) {
    const s = st.pinchStart;
    if (now - s.t < 350 && d2(pinchPt, s) < 40) tap = true;
    st.pinchStart = null;
  }

  // swipe: fast horizontal move of an un-pinched hand
  let swipe = 0;
  if (!pinch) {
    st.hist.push({ t: now, x: palmC.x, y: palmC.y });
    while (st.hist.length && now - st.hist[0].t > 280) st.hist.shift();
    const f = st.hist[0];
    const dx = palmC.x - f.x, dy = palmC.y - f.y;
    if (now - st.swipeT > 700 && Math.abs(dx) > W * (tv ? 0.14 : 0.22) && Math.abs(dy) < Math.abs(dx) * 0.6) {
      swipe = Math.sign(dx); st.swipeT = now; st.hist = [];
    }
  } else st.hist = [];

  return { pinch, fist, open, point, name, tap, swipe, pinchPt, palmC, tip: h[8], wrist: h[0] };
}
