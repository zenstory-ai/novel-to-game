// 试扇一幕：悟空举扇一挥，火头一点没低，吃了风反蹿起来，把人逼退。旁人的话在这之后才说。
// 直扇火口烧的是整道山脚火墙；先试边火只是路旁一簇。与结局三扇同一套画法，拿不到 WebGL2 就摆静止的图。

import { h, wait, pace, calm } from '../core/dom.js';
import { bgArt, unitArt } from '../data/art.js';
import { ENDING_FIGURE, POSES } from '../data/poses.js';
import { audio } from '../core/audio.js';
import { createPainter, runLoop } from '../ui/painter.js';
import { coverCut } from '../ui/opening.js';

const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const mix = (a, b, t) => a + (b - a) * t;
// 秒：扫出去、火吃着风、蹿到顶、收
export const TRIAL = { swing: 0.75, turn: 1.5, peak: 1.95, end: 3.4 };
// hero：脚点与大小（k 是 900 高画面里每图像像素的大小）；fire：火线两端、着地线、平时与反蹿时的高度（占画面高）；mates：身后两人
const FRAMES = {
  full: {
    wide: { cx: 0.5, cy: 0.55, zoom: 1.02, hero: [0.66, 0.985, 0.6], back: 0.09, fire: [-0.04, 0.58, 0.8, 0.27, 0.82], mates: [['bajie', 0.86, 0.95, 0.52], ['sha', 0.97, 0.9, 0.46]] },
    tall: { cx: 0.36, cy: 0.5, zoom: 1.02, hero: [0.56, 0.8, 0.27], back: 0.06, fire: [-0.1, 0.5, 0.74, 0.17, 0.46], mates: [['bajie', 0.9, 0.79, 0.25]] },
  },
  ember: {
    wide: { cx: 0.3, cy: 0.72, zoom: 1.5, hero: [0.62, 1.0, 0.64], back: 0.05, fire: [0.14, 0.4, 0.86, 0.19, 0.5], mates: [['sha', 0.88, 0.96, 0.54]] },
    tall: { cx: 0.24, cy: 0.66, zoom: 1.3, hero: [0.58, 0.8, 0.27], back: 0.05, fire: [-0.04, 0.34, 0.77, 0.12, 0.3], mates: [['sha', 0.9, 0.79, 0.26]] },
  },
};

// 演完留下底景给接着的对白用；返回的 Promise 在演完或玩家点过之后落定
export function playTrial(host, kind) {
  const root = h('div.screen.backdrop.trial', { role: 'img', 'aria-label': '悟空举扇一挥，火不低，反蹿起来', data: { ui: 'trial', kind, beat: 'raise' }, style: { backgroundImage: `url(${bgArt('huoyan')})` } });
  host.append(root);
  const still = calm(), canvas = h('canvas.trial-stage'), frames = FRAMES[kind];
  const paint = createPainter(canvas);
  let loop = null, clock = 0, over = false, rung = 0, finish, begin;
  const done = new Promise((r) => { finish = r; });
  let started = false; // 墨色散开才开始走表
  const opened = new Promise((r) => { begin = () => { started = true; r(); }; });
  const end = () => {
    if (over) return;
    over = true;
    window.removeEventListener('keydown', onKey, true);
    root.dataset.beat = 'done';
    finish();
    // 画布化进底景，人物交给立绘
    canvas.classList.add('off'); root.querySelector('.trial-still')?.classList.add('off');
    setTimeout(() => { loop?.stop(); paint?.destroy(); canvas.remove(); root.querySelector('.trial-still')?.remove(); }, 460 * pace.base + 60);
  };
  const bornAt = performance.now(), ready = () => performance.now() - bornAt > 500 * pace.base;
  const onKey = (e) => { if (e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); if (!e.repeat && ready()) end(); };
  window.addEventListener('keydown', onKey, true);
  root.addEventListener('click', () => { if (ready()) end(); });
  const cue = (n, at, beat, name, opt) => { if (rung === n && clock >= at) { rung += 1; root.dataset.beat = beat; audio.sfx(name, opt); } };

  function draw(t, dt) {
    if (!paint.alive || over) return;
    if (started) clock += dt / pace.base;
    const T = still ? (clock < 1.1 ? TRIAL.swing + 0.4 : TRIAL.peak + 0.3) : clock, w = paint.w, hh = paint.h, F = frames[w / hh > 1 ? 'wide' : 'tall'];
    cue(0, TRIAL.swing, 'swing', 'fan1'); cue(1, TRIAL.turn - 0.05, 'surge', 'firefx', { volume: 1, rate: 0.8 }); cue(2, TRIAL.peak - 0.1, 'back', 'heavy', { volume: 0.7 });
    const fed = ease((T - TRIAL.swing - 0.1) / 0.5) * 0.28, surge = ease((T - TRIAL.turn) / (TRIAL.peak - TRIAL.turn)), hit = ease((T - TRIAL.peak + 0.12) / 0.4);
    const jolt = still ? 0 : Math.max(0, 1 - Math.abs(T - TRIAL.peak) / 0.4) * (kind === 'full' ? 7 : 3), sx = Math.sin(T * 41) * jolt, sy = Math.cos(T * 37) * jolt * 0.6;
    paint.begin();
    paint.scene({ fire: 'fire', mask: 'mask', ash: 'fire', rain: 'fire' }, { cut: coverCut(w, hh, F.cx, F.cy, F.zoom * (1 + surge * 0.03)), t: T, front: 0, haze: 0.35, move: still ? 0 : 1 });
    const [x0, x1, y, low, high] = F.fire, tall = mix(low * (1 + fed), high, surge), H = tall * hh * 1.35, right = mix(x1, x1 + (kind === 'full' ? 0.06 : 0.03), surge);
    // 火线两头渐矮，不留竖直的切口；直扇那道左头在画外
    const heat = Float32Array.from(kind === 'full' ? [1, 1, 1, 0.96, 0.84, 0.56, 0.1] : [0.08, 0.6, 0.92, 1, 0.92, 0.6, 0.08]);
    const band = (dy, k, seed, tint) => paint.blaze('blaze', [x0 * w + sx, (y + dy) * hh - H * k + sy, (right - x0) * w, H * k], { t: T, wide: (((right - x0) * w) / hh) * 1.9 / Math.max(0.12, tall * k), seed, tall: [1, 0.72], heat, tint });
    if (kind === 'full') band(-0.05, 0.8, 4, [0.84, 0.7, 0.66]);
    band(0, 1, 1, [1.04, 1, 1]);
    const glow = (0.1 + fed * 0.3 + surge * 0.36) * (0.9 + 0.1 * Math.sin(T * 9));
    paint.layer(null, [0, 0, w, hh], { kind: 5, tint: [1, 0.4, 0.1], p: [glow * 0.8, glow * 0.25, glow, glow * 0.35], add: 0.85 });

    // 身后的人先看着，火一蹿就往后让
    for (const [key, mx, my, size] of F.mates) {
      const p = POSES[key], pose = hit > 0.3 && !still ? p.hit : p.idle, k = (size * hh) / p.idle.h, px = (mx + hit * 0.03) * w + sx * 0.5, py = my * hh, lit = [1 + surge * 0.12, 1 - surge * 0.04, 1 - surge * 0.12];
      // 原图朝右的人要转过来看火
      paint.layer(`${key}-${pose === p.hit ? 'hit' : 'idle'}`, [px - (pose.w - pose.footX) * k, py - pose.footY * k, pose.w * k, pose.h * k], { cut: key === 'sha' && pose === p.idle ? [0, 0, 1, 1] : [1, 0, -1, 1], tint: lit });
    }
    // 悟空：举着，往后一蓄，扫出去；火反扑时整个人被逼退两步
    const k = F.hero[2] * (hh / 900) * (w / hh > 1 ? Math.min(1, w / hh / 1.5) : 1), fx = (F.hero[0] + hit * F.back) * w + sx, fy = F.hero[1] * hh + sy, warm = 0.05 + surge * 0.14;
    const put = (pose, turn, a = 1) => { const m = ENDING_FIGURE[pose]; paint.layer(pose, [fx - m.footX * k, fy - m.footY * k, m.w * k, m.h * k], { a, turn: [turn, fx, fy], tint: [1 + warm, 1, 1 - warm * 0.7] }); };
    if (T < TRIAL.swing) put('raise', Math.max(0, T - TRIAL.swing + 0.3) * 0.3);
    else if (T < TRIAL.peak - 0.05) { const s = Math.min(1, (T - TRIAL.swing) / 0.3), out = 1 - (1 - s) ** 3; if (s < 0.7) put('sweep', 0.42 * (1 - out), 0.35); put('sweep', 0.22 * (1 - out) - 0.04); } else put('raise', 0.16 * hit * (1 - ease((T - TRIAL.peak - 0.4) / 0.8)) + 0.03);
    if (clock >= (still ? 2.6 : TRIAL.end)) end();
  }

  // 没有画布：两张立绘换一换，火色跟着亮起来
  async function stills() {
    canvas.remove();
    const fig = h('div.trial-still', {}, h('i.glow'), ...['raise', 'sweep'].map((k) => h(`img.${k}`, { src: ENDING_FIGURE[k].src, alt: '' })));
    root.append(fig);
    await opened;
    for (const [beat, ms, sfx] of [['raise', 700], ['swing', 1100, 'fan1'], ['surge', 1300, 'firefx']]) { if (over) return; root.dataset.beat = beat; if (sfx) audio.sfx(sfx); await wait(ms); }
    end();
  }

  let loaded = Promise.resolve();
  if (paint) {
    root.append(canvas);
    paint.onlost = () => { loop?.stop(); loop = null; paint.destroy(); if (!over) stills(); };
    const list = { fire: bgArt('huoyan'), mask: 'assets/stage/huoyan_mask.webp', blaze: 'assets/stage/blaze.webp', raise: ENDING_FIGURE.raise.src, sweep: ENDING_FIGURE.sweep.src };
    for (const key of ['bajie', 'sha']) { list[`${key}-idle`] = unitArt(key); list[`${key}-hit`] = POSES[key].hit.src; }
    loaded = paint.load(list, { wrapX: ['blaze'] }).then(() => { if (!over && paint.alive) loop = runLoop(draw); }).catch(() => { paint.destroy(); if (!over) stills(); });
  } else stills();
  return { root, done, begin: () => begin(), loaded: loaded };
}
