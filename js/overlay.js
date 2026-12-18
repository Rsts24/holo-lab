// Draws the tracked hands (skeleton, cursor, gesture label, hold-progress rings).
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const CYAN = '#5ff4ff', GOLD = '#ffd84a', GREEN = '#5cff8a';

export function drawHands(x, W, H, hands, info) {
  x.clearRect(0, 0, W, H);
  for (const hand of hands) {
    const h = hand.lm, g = hand.g, inactive = info.inactive?.has(hand.key), clutch = info.clutchKey === hand.key;
    x.save();
    x.globalAlpha = inactive ? 0.3 : 1;
    x.beginPath();
    for (const [a, b] of BONES) { x.moveTo(h[a].x, h[a].y); x.lineTo(h[b].x, h[b].y); }
    x.lineCap = 'round';
    x.strokeStyle = clutch ? 'rgba(92,255,138,.18)' : 'rgba(95,244,255,.18)'; x.lineWidth = 8; x.stroke();
    x.strokeStyle = clutch ? 'rgba(92,255,138,.85)' : 'rgba(95,244,255,.85)'; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#e8fdff';
    for (const p of h) { x.beginPath(); x.arc(p.x, p.y, 3, 0, 7); x.fill(); }

    // cursor
    if (g.pinch) { ring(x, g.pinchPt, 18, 1, GOLD, 3); }
    else if (g.point) { ring(x, g.tip, 12, 1, GOLD, 2); }
    else { ring(x, g.pinchPt, 10, 1, CYAN, 1.5); }

    // hold progress (fist reset / palm spawn)
    const prog = info.progress?.[hand.key];
    if (prog > 0) ring(x, g.palmC, 34, prog, GOLD, 4);

    // label
    x.font = `600 ${info.tv ? 24 : 15}px Rajdhani, sans-serif`;
    x.fillStyle = clutch ? GREEN : g.pinch || g.point ? GOLD : CYAN;
    const label = clutch ? 'Clutch' : g.name;
    x.fillText(label, h[0].x - x.measureText(label).width / 2, h[0].y + 28);
    x.restore();
  }
  if (info.air) {
    x.save();
    ring(x, info.air, 24, 1, 'rgba(255,216,74,.3)', 4);
    ring(x, info.air, 24, info.air.p, GOLD, 4);
    x.restore();
  }
}

function ring(x, c, r, frac, color, w) {
  x.strokeStyle = color; x.lineWidth = w;
  x.beginPath(); x.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); x.stroke();
}
