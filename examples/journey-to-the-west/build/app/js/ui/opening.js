// 开局一镜：师徒走向西去的路，火顺着山脚一路烧过来把路封死；悟空上前几步，被火头逼了回来。
// 没有字，五秒，点一下或按任意键就过。只在新开一局时放，续档不放。

import { h, pace, calm } from '../core/dom.js';
import { bgArt, walkSheet } from '../data/art.js';
import { WALK_SHEETS, WALK_SHEET_CELL as CELL } from '../data/maps.js';
import { audio } from '../core/audio.js';
import { createPainter, runLoop } from './painter.js';

const LAST = 5; // 秒
const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
// 谁站在哪里：画面比例坐标的起点与停步处，身高占画面高
const WIDE = { cx: 0.6, cy: 0.62, line: [0.02, 1.08, 0.765], tilt: 0.045, tall: 0.36, size: 0.27, wukong: [[0.4, 1.02], [0.5, 0.9]], tang: [[0.31, 1.06], [0.405, 0.95]], bajie: [[0.215, 1.1], [0.315, 1.0]], sha: [[0.13, 1.13], [0.235, 1.045]], ahead: [0.565, 0.845] };
const TALL = { cx: 0.62, cy: 0.62, line: [-0.5, 1.5, 0.7], tilt: 0.05, tall: 0.24, size: 0.17, wukong: [[0.5, 0.9], [0.62, 0.8]], tang: [[0.3, 0.94], [0.41, 0.85]], bajie: [[0.1, 0.99], [0.23, 0.9]], sha: [[0.38, 1.05], [0.47, 0.95]], ahead: [0.72, 0.755] };
const sparks = Array.from({ length: 30 }, () => ({ x: Math.random(), y: 0.4 + Math.random() * 0.5, v: 0.12 + Math.random() * 0.3, s: 1.5 + Math.random() * 2.6 }));
const BACK = ['tang', 'wukong', 'bajie', 'sha'];

// 底图铺满画布时该取哪一块；zoom 越大取得越小
export function coverCut(w, h, cx, cy, zoom = 1, art = [1536, 1024]) {
  const r = Math.max(w / art[0], h / art[1]) * zoom, cw = w / (art[0] * r), ch = h / (art[1] * r);
  return [Math.max(0, Math.min(1 - cw, cx - cw / 2)), Math.max(0, Math.min(1 - ch, cy - ch / 2)), cw, ch];
}

export function playOpening(host, { onCovered = () => {} } = {}) {
  return new Promise((resolve) => {
    const still = calm(), canvas = h('canvas'), root = h('div.opening', { role: 'img', 'aria-label': '烈火封住了西去的路', data: { ui: 'opening' }, style: { backgroundImage: `url(${bgArt('huoyan')})` } }, canvas);
    host.append(root);
    const bornAt = performance.now();
    let paint = createPainter(canvas), loop = null, timer = 0, over = false, clock = 0, rung = 0;
    if (!paint) canvas.remove();
    function finish() {
      if (over) return;
      over = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      resolve();
      // 墨幕合上之前这一镜还得垫在底下
      setTimeout(() => { loop?.stop(); paint?.destroy(); root.remove(); }, 620 * pace.base + 80);
    }
    const ready = () => performance.now() - bornAt > 300 * pace.base;
    const onKey = (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat && ready()) finish(); };
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('click', () => { if (ready()) finish(); });

    const cue = (n, at, name, opt) => { if (rung === n && clock >= at) { rung += 1; if (!still) audio.sfx(name, opt); } };
    function draw(t, dt) {
      if (!paint?.alive) return;
      const w = paint.w, hh = paint.h, F = w / hh > 0.9 ? WIDE : TALL, T = still ? 4.2 : clock;
      clock += dt / pace.base;
      cue(0, 1.05, 'firefx', { volume: 0.7 }); cue(1, 2.95, 'firefx', { volume: 1, rate: 0.8 });
      const surge = ease((T - 2.9) / 0.28) * (1 - ease((T - 3.7) / 1.1) * 0.55), jolt = still ? 0 : Math.max(0, 1 - Math.abs(T - 3.05) / 0.3) * 5;
      const zoom = 1.04 + 0.1 * ease(T / 6), cut = coverCut(w, hh, F.cx, F.cy, zoom);
      paint.begin();
      paint.scene({ fire: 'fire', mask: 'mask', ash: 'fire', rain: 'fire' }, { cut, t: T });
      // 火线自左向右烧过路口
      const heat = new Float32Array(7);
      for (let i = 0; i < 7; i += 1) heat[i] = still ? 1 : Math.max(0, Math.min(1, (T - 1.05 - i * 0.13) / 0.5));
      const [x0, x1, y] = F.line, tilt = Math.atan2(F.tilt * hh, (x1 - x0) * w), lineH = hh * F.tall * (1 + surge * 0.75), bx = x0 * w, bw = (x1 - x0) * w, sx = Math.sin(T * 41) * jolt, sy = Math.cos(T * 37) * jolt * 0.6;
      const band = (dy, k, seed, tint) => paint.blaze('blaze', [bx + sx, (y + dy) * hh - lineH * k * 1.35 + sy, bw, lineH * k * 1.35], { t: T, wide: (bw / hh) * 1.87 / (F.tall * k), seed, tall: [0.55, 1], heat, tint, turn: [tilt, w / 2, (y + dy) * hh] });
      band(-0.02, 0.82, 4, [0.82, 0.7, 0.66]); band(0, 1, 0, [1.05, 1, 1]);
      const glow = heat[3] * (0.24 + surge * 0.3) * (0.9 + 0.1 * Math.sin(T * 9));
      paint.layer(null, [0, (y - 0.02) * hh, w, (1 - y + 0.02) * hh], { kind: 5, tint: [1, 0.42, 0.1], p: [glow * 0.7, glow, 0, 0], add: 0.85 });

      const walk = ease(T / 1.75), fwd = ease((T - 2.05) / 0.85), hit = ease((T - 3.02) / 0.3);
      for (const who of BACK) {
        const m = WALK_SHEETS[who].back, [a, b] = F[who];
        let px = a[0] + (b[0] - a[0]) * walk, py = a[1] + (b[1] - a[1]) * walk, lean = 0, moving = T < 1.62;
        if (who === 'wukong') {
          const go = fwd - hit * 0.72; px += (F.ahead[0] - b[0]) * go; py += (F.ahead[1] - b[1]) * go;
          lean = -hit * (1 - ease((T - 3.4) / 0.6)) * 0.16; moving = moving || (T > 2.05 && T < 2.85);
        } else lean = -hit * (1 - ease((T - 3.5) / 0.7)) * 0.05;
        const H = hh * F.size * (1 - (1 - py) * 0.7) * (who === 'bajie' ? 1.02 : 1), W = (H / (CELL.h * (CELL.foot - m.top))) * m.w, cellH = (W / m.w) * CELL.h;
        const n = moving && !still ? Math.floor(T * 8.5 + BACK.indexOf(who) * 1.7) % CELL.frames : 4, x = px * w - W / 2 + sx, foot = py * hh + sy, top = foot - cellH * CELL.foot;
        const frame = { cut: [n / CELL.frames, 0, 1 / CELL.frames, 1], size: [m.w, CELL.h], turn: [lean, x + W * 0.5, foot] };
        // 火在前方，影子朝镜头倒过来
        paint.layer(`w-${who}`, [x, foot + cellH * 0.42 * CELL.foot, W, -cellH * 0.42], { cut: frame.cut, tint: [0.12, 0.02, 0.02], a: 0.32 * (0.35 + heat[3] * 0.65) });
        // 腿细，长影在脚边几乎看不见，另压一层贴脚的
        paint.layer(`w-${who}`, [x, foot + cellH * 0.12 * CELL.foot - 1, W, -cellH * 0.12], { cut: frame.cut, tint: [0.1, 0.02, 0.02], a: 0.5 });
        const lit = heat[3] * (0.8 + surge * 0.5);
        paint.layer(`w-${who}`, [x - 1.5, top - 2, W + 3, cellH], { ...frame, tint: [2.2, 1, 0.35], a: 0.75 * lit, add: 0.4 });
        const d = 1 - lit * 0.3; paint.layer(`w-${who}`, [x, top, W, cellH], { ...frame, tint: [d * 1.02, d * 0.9, d * 0.86] });
      }
      // 火星一阵阵扑过人身边
      for (const p of still ? [] : sparks) {
        p.x -= dt * p.v * (0.5 + surge * 2.4); p.y -= dt * p.v * (0.35 + surge * 0.7);
        if (p.x < -0.05 || p.y < 0) { p.x = 0.3 + Math.random() * 0.9; p.y = y + 0.05 + Math.random() * 0.2; }
        const R = p.s * (1 + surge); paint.layer(null, [p.x * w - R * 1.6, p.y * hh - R, R * 3.2, R * 2], { kind: 4, a: heat[3] * 0.85, tint: [1, 0.42, 0.1], add: 0.9 });
      }
      if (surge > 0.01) paint.layer(null, [0, 0, w, hh], { kind: 5, tint: [1, 0.5, 0.16], p: [0.1 * surge, 0.3 * surge, 0.02, 0.12 * surge], add: 0.8 });
      const lift = still ? 0 : 1 - ease(T / 0.7); // 接住标题推镜末尾那一片火光
      paint.layer(null, [0, 0, w, hh], { kind: 5, tint: [1, 0.6, 0.24], p: [lift, lift, lift, lift], a: lift });
      if (clock >= LAST && !still) finish();
    }
    const list = { fire: bgArt('huoyan'), mask: 'assets/stage/huoyan_mask.webp', blaze: 'assets/stage/blaze.webp' };
    for (const who of BACK) list[`w-${who}`] = walkSheet(who, 'back');
    const go = () => { root.classList.add('shown'); onCovered(); timer = setTimeout(finish, (paint ? LAST + 2 : 2.4) * 1000 * pace.base); }; // 没有画布就是一张不动的图，不必看满五秒
    if (!paint) { setTimeout(go, 0); return; }
    paint.onlost = () => canvas.remove();
    paint.load(list, { wrapX: ['blaze'] }).then(() => { if (over) return; loop = runLoop(draw, { still }); paint.onresize = () => loop.redraw(); go(); }).catch(() => { paint.destroy(); paint = null; canvas.remove(); go(); });
  });
}
