// 入战的水墨转场：先向战场冲镜，墨从四周卷进来盖满；战场备好后墨色裂开，露出已布置好的空场。
// 墨形是预先算好的一张灰度「先后图」，按阈值推进——不必每帧跑噪声，手机也不掉帧。
import { h, ms } from '../core/dom.js';

let field = null;
const N = 192;
function inkField() {
  if (field) return field;
  const rnd = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g); return (rnd(i, j) * (1 - a) + rnd(i + 1, j) * a) * (1 - b) + (rnd(i, j + 1) * (1 - a) + rnd(i + 1, j + 1) * a) * b; };
  const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2.1, y * 2.1) * 0.27 + vn(x * 4.3, y * 4.3) * 0.15 + vn(x * 8.7, y * 8.7) * 0.08;
  field = new Float32Array(N * N);
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    const u = x / N - 0.5, v = y / N - 0.5, r = Math.hypot(u, v) * 1.42, a = Math.atan2(v, u) + r * 3.4; // 旋着卷入
    const arm = 0.5 + 0.5 * Math.sin(a * 3 + 0.6);
    field[y * N + x] = 1 - r * 0.72 - arm * 0.2 + (fbm(u * 7 + 9, v * 7 + 3) - 0.5) * 0.62;
  }
  let lo = Infinity, hi = -Infinity;
  for (const f of field) { lo = Math.min(lo, f); hi = Math.max(hi, f); }
  for (let i = 0; i < field.length; i += 1) field[i] = (field[i] - lo) / (hi - lo);
  return field;
}

const overlay = () => document.getElementById('overlay');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// k：0 全开，1 全盖。边缘先是淡墨，再是浓墨
function draw(ctx, img, k, out) {
  const f = inkField(), d = img.data, e = k * 1.3 - 0.15;
  for (let i = 0; i < f.length; i += 1) {
    const q = out ? 1 - f[i] : f[i];
    const a = Math.max(0, Math.min(1, (e - q) / 0.1 + 0.35)), wash = Math.max(0, Math.min(0.42, (e - q + 0.09) / 0.2));
    d[i * 4] = 20; d[i * 4 + 1] = 13; d[i * 4 + 2] = 9; d[i * 4 + 3] = Math.max(e > q ? a : 0, wash) * 255;
  }
  ctx.putImageData(img, 0, 0);
}
function run(el, from, to, dur, out, { early = 1, end = null } = {}) {
  const ctx = el.getContext('2d'), img = ctx.createImageData(N, N), t0 = performance.now(), D = ms(dur);
  return new Promise((resolve) => {
    const step = (now) => {
      const t = D > 0 ? Math.min(1, Math.max(0, now - t0) / D) : 1, e = t * t * (3 - 2 * t);
      if (calm()) { ctx.fillStyle = '#140d09'; ctx.fillRect(0, 0, N, N); el.style.opacity = String(from + (to - from) * e); } else draw(ctx, img, from + (to - from) * e, out);
      if (t >= early) resolve();
      if (t < 1) requestAnimationFrame(step); else end?.();
    };
    step(t0);
  });
}
export async function inkClose() {
  let el = overlay().querySelector('.ink');
  if (el) return;
  overlay().querySelector('.wipe')?.remove();
  el = h('canvas.ink', { width: N, height: N });
  overlay().append(el);
  const seen = [...document.querySelectorAll('#stage > .screen:not(.hidden)')].pop(); // 眼前这一层
  if (seen && !calm()) seen.animate([{ transform: 'scale(1)', filter: 'blur(0)' }, { transform: 'scale(1.35)', filter: 'blur(3px)' }], { duration: ms(520), easing: 'cubic-bezier(.6,0,.9,.4)' });
  await run(el, 0, 1, 520, false);
}
export async function inkOpen() {
  const el = overlay().querySelector('.ink');
  if (!el) return;
  // 墨只剩几缕时就放行，人落地正好接上
  await run(el, 1, 0, 620, true, { early: 0.8, end: () => el.remove() });
  el.style.pointerEvents = 'none'; // 剩下的几缕不挡点击
}
