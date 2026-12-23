// 标题画：七层彩绘按远近缓移，火、烟、云、披风各动各的；点了开始，镜头越过悟空肩头推向火焰山。
// 画不出 WebGL2 时，底下那张整幅标题图照旧在。

import { TITLE_LAYERS } from '../data/poses.js';
import { createPainter, runLoop } from './painter.js';
import { ms } from '../core/dom.js';

const L = Object.fromEntries(TITLE_LAYERS.layers.map((l) => [l.key, l]));
// 推镜时离得越近放大越快；1 就贴着镜头
const NEAR = { far: 0.46, fire: 0.5, cloud: 0.62, road: 0.86, party: 0.86, fore: 0.96, wukong: 0.95 };
const GATE = [1236, 300]; // 镜头推去的地方：火墙正中
// 悟空身上会飘的三处：披风、尾巴、右侧腰带。根的位置、伸出多长（负为往左、往上）、半宽
const RAG = new Float32Array([350, 165, -350, 150, 244, 404, -146, 74, 505, 345, 170, 80]);
const SWAY = new Float32Array([17, 6.5, 2.7, 0, 9, 2.6, 1.5, 1, 11, 7, 3.4, 0]);

// 每层落在画布上的位置：[放大, 左, 上]。横屏整幅取景；竖屏另行构图——火山居上，悟空踏石在下，师徒让开
function frame(w, h) {
  if (w / h > 0.9) {
    const s = Math.max(w / TITLE_LAYERS.w, h / TITLE_LAYERS.h) * 1.06, spareX = TITLE_LAYERS.w * s - w, spareY = TITLE_LAYERS.h * s - h;
    const at = [s, -spareX / 2, -spareY * (w / h > 1.9 ? 0.5 : 0.36)];
    return Object.fromEntries(Object.keys(L).map((key) => [key, at]));
  }
  const s = Math.max(h / 960, w / 420) * 0.86, far = [s, w * 0.5 - 1150 * s, h * 0.165];
  const m = Math.min(h / 844, w / 370) * 0.6, near = [m, w * 0.53 - 1175 * m, h * 0.835 - 930 * m];
  return { far, fire: far, cloud: far, fore: near, wukong: near };
}

export function createTitleScene(canvas, { still = false } = {}) {
  const paint = createPainter(canvas);
  if (!paint) return null;
  const ready = paint.load(Object.fromEntries(TITLE_LAYERS.layers.map((l) => [l.key, l.src])));
  const mouse = [0, 0], eye = [0, 0], sparks = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), v: 0.05 + Math.random() * 0.09, s: 1.4 + Math.random() * 2.6, p: Math.random() * 6.28, z: 0.3 + Math.random() * 0.9 }));
  let f = frame(paint.w, paint.h), dolly = 0, push = null, loop = null, lost = () => {};
  // 推镜推到一半画布没了或画面撤了，等它的人不能一直等下去
  const arrive = () => { const p = push; push = null; p?.done(); };
  const onMove = (e) => { if (e.pointerType === 'mouse') { mouse[0] = e.clientX / window.innerWidth - 0.5; mouse[1] = e.clientY / window.innerHeight - 0.5; } };
  window.addEventListener('pointermove', onMove);

  function draw(t, dt) {
    if (!paint.alive) return;
    const T = still ? 2.2 : t;
    if (push) { push.q = Math.min(1, push.q + dt / push.dur); dolly = push.q * push.q * (0.35 + 0.65 * push.q); if (push.q >= 1) arrive(); }
    // 自己慢慢游走，再叠上鼠标带来的一点；近处总共不过四十像素
    const wx = still ? 0 : Math.sin(T * 0.17) * 9 - mouse[0] * 20, wy = still ? 0 : Math.sin(T * 0.13 + 1) * 5 - mouse[1] * 9;
    eye[0] += (wx - eye[0]) * Math.min(1, dt * 2.4); eye[1] += (wy - eye[1]) * Math.min(1, dt * 2.4);
    const [gs, gx, gy] = f.far, vx = gx + GATE[0] * gs, vy = gy + GATE[1] * gs;
    paint.begin();
    for (const l of TITLE_LAYERS.layers) {
      const at = f[l.key]; if (!at) continue;
      const [s, ox, oy] = at, near = NEAR[l.key], z = 1 / (1 - Math.min(0.985, dolly * near)), par = l.depth;
      const x = vx + (ox + l.x * s + eye[0] * par - vx) * z, y = vy + (oy + l.y * s + eye[1] * par - vy) * z;
      const box = [x, y, l.w * s * z, l.h * s * z], a = par >= 0.6 ? Math.max(0, 1 - Math.max(0, z - 2.1) / 2.2) : 1;
      const hot = 1 + dolly * 0.35;
      if (l.key === 'fire') paint.layer('fire', box, { kind: 1, t: T, p: [15, 30, 0.55, f.wukong === f.far ? 0.0001 : 0.16], tint: [hot, hot, hot] });
      else if (l.key === 'cloud') paint.layer('cloud', box, { kind: 2, t: T, p: [46, 5, 0.045, 14], a: 1 - dolly * 0.6 });
      else if (l.key === 'wukong') paint.layer('wukong', box, { kind: 3, t: T, a, rag: RAG, sway: SWAY });
      else if (l.key === 'far') {
        // 画面比图高时，天色翻过来往上接着铺
        if (y > 0) paint.layer('far', [x, 0, box[2], y + 1], { cut: [0, 0.045, 1, -0.045] });
        paint.layer('far', box, { kind: 6, t: T, p: [0.176, 0.545, 0.02, 0.07] });
      } else paint.layer(l.key, box, { a });
    }
    // 火星自火线往上飘，推镜时迎面扑来
    for (const p of sparks) {
      if (!still) { p.y -= p.v * dt * (1 + dolly * 6); p.x -= dt * 0.012 * p.z; p.p += dt; }
      if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
      const x = p.x * paint.w + Math.sin(p.p * 1.7) * 14, y = p.y * paint.h, r = p.s * (1 + p.z) * (1 + dolly * 5), z = 1 + dolly * p.z * 1.6;
      paint.layer(null, [vx + (x - vx) * z - r, vy + (y - vy) * z - r, r * 2, r * 2], { kind: 4, a: (0.35 + 0.45 * Math.sin(p.p * 2.6) ** 2) * Math.min(1, x / paint.w + 0.25), tint: [1, 0.42, 0.1], add: 0.9 });
    }
    if (dolly > 0.45) { const g = (dolly - 0.45) / 0.55; paint.layer(null, [0, 0, paint.w, paint.h], { kind: 5, tint: [1, 0.52, 0.16], p: [g * 0.55, g * 0.7, g * 0.9, g], a: g }); }
  }
  ready.then(() => { if (paint.alive) loop = runLoop(draw, { still }); });
  paint.onresize = () => { f = frame(paint.w, paint.h); loop?.redraw(); };
  paint.onlost = () => { arrive(); lost(); };

  return {
    ready,
    onlost(fn) { lost = fn; },
    // 推向火焰山；减弱动效时不推
    push(dur = 1500) { return still || !loop || !paint.alive ? Promise.resolve() : new Promise((done) => { push = { q: 0, dur: Math.max(0.05, ms(dur) / 1000), done }; }); },
    destroy() { arrive(); loop?.stop(); window.removeEventListener('pointermove', onMove); paint.destroy(); },
  };
}
