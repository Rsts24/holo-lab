// Webcam hand tracking (MediaPipe HandLandmarker) + gesture recognition.
// Everything runs on the device; camera frames are never stored or sent.

const VER = '0.10.14';
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/wasm`;
const LIB = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}/vision_bundle.mjs`;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class HandTracker {
  constructor(video) {
    this.video = video;
    this.lm = null;
    this.running = false;
    this.lastT = -1;
    this.smooth = {};     // key -> smoothed landmarks
    this.state = {};      // key -> gesture state (hysteresis, swipe history...)
    this.hands = [];
  }

  async start(onStatus) {
    onStatus('Starting camera…');
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera-api');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
    });
    this.video.srcObject = stream;
    await this.video.play();
    onStatus('Loading hand-tracking model…');
    const { FilesetResolver, HandLandmarker } = await import(LIB);
    const fs = await FilesetResolver.forVisionTasks(WASM);
    const opts = delegate => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
    try { this.lm = await HandLandmarker.createFromOptions(fs, opts('GPU')); }
    catch { this.lm = await HandLandmarker.createFromOptions(fs, opts('CPU')); }
    this.running = true;
  }

  // map normalised video coords to screen pixels (video is mirrored + object-fit: cover)
  toScreen(p, W, H) {
    const vw = this.video.videoWidth || 1280, vh = this.video.videoHeight || 720;
    const s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    return { x: W - (p.x * vw * s + ox), y: p.y * vh * s + oy };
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
      const pts = raw.map(p => this.toScreen(p, W, H));
      const prev = this.smooth[key];
      const a = 0.55;
      const lm = prev ? pts.map((p, k) => ({ x: prev[k].x + (p.x - prev[k].x) * a, y: prev[k].y + (p.y - prev[k].y) * a })) : pts;
      this.smooth[key] = lm;
      const st = this.state[key] || (this.state[key] = { pinch: false, hist: [], swipeT: 0, pinchStart: null });
      return { key, label, lm, g: classify(lm, st, now, W) };
    });
    for (const k of Object.keys(this.smooth)) if (!seen.has(k)) { delete this.smooth[k]; delete this.state[k]; }
    return true;
  }
}

// ---- gesture recognition -------------------------------------------------
function classify(h, st, now, W) {
  const palm = dist(h[0], h[9]) || 1;
  const ext = (tip, pip) => dist(h[tip], h[0]) > dist(h[pip], h[0]) * 1.12;
  const index = ext(8, 6), middle = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
  const tipsAvg = [8, 12, 16, 20].reduce((a, k) => a + dist(h[k], h[0]), 0) / 4 / palm;
  const pinchRatio = dist(h[4], h[8]) / palm;
  const thumbOut = dist(h[4], h[5]) / palm > 0.55;

  const fist = tipsAvg < 1.05 && !index;
  if (fist) st.pinch = false;
  else if (!st.pinch && pinchRatio < 0.33) st.pinch = true;
  else if (st.pinch && pinchRatio > 0.52) st.pinch = false;

  const pinch = st.pinch;
  const open = !pinch && !fist && index && middle && ring && pinky && thumbOut;
  const point = !pinch && !fist && index && !middle && !ring && !pinky;
  const name = pinch ? 'Pinch' : fist ? 'Fist' : point ? 'Point' : open ? 'Open palm' : 'Hand';

  const pinchPt = { x: (h[4].x + h[8].x) / 2, y: (h[4].y + h[8].y) / 2 };
  const palmC = { x: (h[0].x + h[5].x + h[17].x) / 3, y: (h[0].y + h[5].y + h[17].y) / 3 };

  // pinch tap: short pinch with little movement
  let tap = false;
  if (pinch && !st.pinchStart) st.pinchStart = { t: now, x: pinchPt.x, y: pinchPt.y };
  if (!pinch && st.pinchStart) {
    const s = st.pinchStart;
    if (now - s.t < 320 && Math.hypot(pinchPt.x - s.x, pinchPt.y - s.y) < 40) tap = true;
    st.pinchStart = null;
  }

  // swipe: fast horizontal move of an un-pinched hand
  let swipe = 0;
  if (!pinch) {
    st.hist.push({ t: now, x: palmC.x, y: palmC.y });
    while (st.hist.length && now - st.hist[0].t > 280) st.hist.shift();
    const f = st.hist[0];
    const dx = palmC.x - f.x, dy = palmC.y - f.y;
    if (now - st.swipeT > 700 && Math.abs(dx) > W * 0.22 && Math.abs(dy) < Math.abs(dx) * 0.6) {
      swipe = Math.sign(dx); st.swipeT = now; st.hist = [];
    }
  } else st.hist = [];

  return { pinch, fist, open, point, name, tap, swipe, pinchPt, palmC, tip: h[8], wrist: h[0], palm };
}
