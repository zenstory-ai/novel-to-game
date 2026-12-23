// 笔触：把刀光、冲击、弹道画成一笔一笔的墨彩，按五行配色各备一份，画一次留着反复用。
// 每一笔都是几十根鬃毛的叠加：外沿压墨，里头提亮，收笔处散开见飞白。

const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const board = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const INK = '#1d100b';
const cache = new Map();
const once = (key, make) => { let c = cache.get(key); if (!c) { c = make(); cache.set(key, c); } return c; };

// 沿一条曲线铺鬃毛。path(t) 给出 [x, y, 法向角, 半宽]
function stroke(x, path, colors, { seed = 7, hairs = 64, dry = 0.4, ink = 1, thin = 1 } = {}) {
  const r = rng(seed), N = 46;
  x.lineCap = 'round';
  const hair = (u, w, color, alpha, t0, t1, gap) => {
    x.strokeStyle = color; x.globalAlpha = alpha; x.lineWidth = w;
    x.beginPath();
    let pen = false;
    for (let i = 0; i <= N; i += 1) {
      const t = t0 + ((t1 - t0) * i) / N, [px, py, a, hw] = path(t);
      if (gap && t > gap[0] && t < gap[1]) { pen = false; continue; }
      const X = px + Math.cos(a) * hw * u, Y = py + Math.sin(a) * hw * u;
      if (pen) x.lineTo(X, Y); else { x.moveTo(X, Y); pen = true; }
    }
    x.stroke();
  };
  if (ink) for (let i = 0; i < hairs * 0.55 * thin; i += 1) hair((r() * 2 - 1) * 1.16, 1.4 + r() * 3.4, INK, 0.62, r() * 0.12, 1 - r() * 0.22, r() < dry ? [0.4 + r() * 0.3, 0.6 + r() * 0.4] : null);
  for (let i = 0; i < hairs; i += 1) {
    if (r() > thin) continue;
    const u = -1 + (2 * i) / (hairs - 1), k = Math.min(1, Math.abs(u - 0.25) * 1.05 + r() * 0.22);
    const c = k < 0.24 ? '#fffdf2' : k < 0.5 ? colors[0] : k < 0.8 ? colors[1] : colors[2];
    const g = 0.45 + r() * 0.4;
    hair(u * 0.94 + (r() - 0.5) * 0.06, 1 + r() * 2.7, c, 0.78 + r() * 0.2, r() * 0.13, 1 - r() * (0.12 + dry * 0.4), r() < dry ? [g - dry * 0.2, g + 0.05 + r() * (0.16 + dry * 0.3)] : null);
  }
  x.globalAlpha = 1;
}

// 干湿三档：落笔饱满，随后越扫越枯，只剩几根飞白
const WET = [{ dry: 0.45, thin: 1 }, { dry: 0.85, thin: 0.62 }, { dry: 1, thin: 0.3, ink: 0 }];
// 月牙一刀：圆心在图中央
export const crescent = (el, colors, wet = 0) => once(`c${el}${wet}`, () => {
  const [c, x] = board(560, 560);
  stroke(x, (t) => { const a = -1.66 + 3.32 * t, hw = 40 * Math.sin(Math.PI * t ** 0.8) ** 1.1 + 1, R = 214 - hw * 0.55; return [280 + Math.cos(a) * R, 280 + Math.sin(a) * R, a, hw]; }, colors, { seed: 11, hairs: 84, ...WET[wet] });
  return c;
});
// 冲击环：一圈飞白
export const loop = (el, colors) => once(`l${el}`, () => {
  const [c, x] = board(560, 560);
  stroke(x, (t) => { const a = 0.6 + 6.15 * t, hw = 17 + 9 * Math.sin(a * 2 + 1); return [280 + Math.cos(a) * 236, 280 + Math.sin(a) * 236, a, hw]; }, colors, { seed: 23, hairs: 30, dry: 0.75, ink: 0.5 });
  return c;
});
// 横扫一笔：1024 宽，自左向右收笔
export const swathe = (el, colors, wet = 0) => once(`s${el}${wet}`, () => {
  const [c, x] = board(1024, 300);
  stroke(x, (t) => { const px = 40 + 940 * t, py = 190 - 120 * Math.sin(Math.PI * t) ** 1.1 + 30 * t, hw = 40 * Math.sin(Math.PI * t ** 1.25) ** 1.05 + 1; return [px, py, Math.PI / 2 - 0.2 * Math.cos(Math.PI * t), hw]; }, colors, { seed: 41, hairs: 92, ...WET[wet] });
  return c;
});
// 爆点：长短不一的墨刺，外墨内彩
export const spark = (el, colors) => once(`p${el}`, () => {
  const [c, x] = board(560, 560), r = rng(97);
  x.translate(280, 280);
  const rays = Array.from({ length: 22 }, (_, i) => ({ a: (i / 22) * Math.PI * 2 + (r() - 0.5) * 0.24, l: (i % 3 ? 120 : 200) + r() * 66, w: 13 + r() * 17 }));
  const pass = (grow, k, color) => { x.fillStyle = color; for (const q of rays) { const l = q.l * k + grow, w = (q.w * k + grow) * 0.9; x.beginPath(); x.moveTo(Math.cos(q.a + 1.5) * w, Math.sin(q.a + 1.5) * w); x.quadraticCurveTo(Math.cos(q.a + 0.09) * l * 0.5, Math.sin(q.a + 0.09) * l * 0.5, Math.cos(q.a) * l, Math.sin(q.a) * l); x.quadraticCurveTo(Math.cos(q.a - 0.09) * l * 0.5, Math.sin(q.a - 0.09) * l * 0.5, Math.cos(q.a - 1.5) * w, Math.sin(q.a - 1.5) * w); x.fill(); } x.beginPath(); x.arc(0, 0, 46 * k + grow, 0, 7); x.fill(); };
  pass(7, 1, INK); pass(0, 1, colors[2]); pass(0, 0.84, colors[1]); pass(0, 0.64, colors[0]); pass(0, 0.42, '#fffdf2');
  for (let i = 0; i < 26; i += 1) { const a = r() * 6.28, l = 150 + r() * 110, s = 2 + r() * 6; x.fillStyle = r() < 0.4 ? INK : colors[1]; x.beginPath(); x.ellipse(Math.cos(a) * l, Math.sin(a) * l, s * 1.9, s, a, 0, 7); x.fill(); }
  return c;
});
// 弹道：头圆尾散的一滴重彩，头在右端
export const comet = (el, colors) => once(`b${el}`, () => {
  const [c, x] = board(420, 160);
  stroke(x, (t) => { const px = 372 - 350 * t, py = 80 + Math.sin(t * 5) * 12 * t, hw = 44 * (1 - t) ** 0.7 * Math.min(1, t * 9 + 0.35); return [px, py, Math.PI / 2, hw]; }, colors, { seed: 61, hairs: 40, dry: 0.6 });
  x.fillStyle = colors[1]; x.beginPath(); x.arc(360, 80, 34, 0, 7); x.fill(); x.fillStyle = colors[0]; x.beginPath(); x.arc(364, 80, 25, 0, 7); x.fill(); x.fillStyle = '#fffdf2'; x.beginPath(); x.arc(368, 78, 14, 0, 7); x.fill();
  return c;
});
