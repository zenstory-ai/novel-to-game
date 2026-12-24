// 结局的台面：积雷山交扇、火焰山三扇、连扇四十九扇、雨后下拜，全在一张画布上演。
// 悟空是近景大人物，举扇、横扫两个身姿跟着玩家的手。横屏里火沿山脚由近及远一段段熄；竖屏里山脚在他身后，火摆在他身前的空地上，由外往里收成一团。
// 火根都是从砖缝里各自冒出来的一簇簇彩绘火舌，底下铺一层火光，不拉成一条带子。
// 拿不到 WebGL2 时返回 null，ending.js 改用静止的底图与两张立绘。

import { bgArt, unitArt } from '../data/art.js';
import { ENDING_FIGURE, FX_SHEETS, POSES } from '../data/poses.js';
import { ROOTS } from '../rules/fans.js';
import { createPainter, runLoop } from '../ui/painter.js';
import { coverCut } from '../ui/opening.js';
import { ms } from '../core/dom.js';

const ease = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
// 取景：火线在底图上的起止（左近右远）、山脚线、火舌高（占画面高）；fan 是悟空握扇时的脚点与大小
const WIDE = {
  cx: 0.5, near: 0.0, far: 0.52, foot: [0.765, 0.668], tall: [0.46, 0.2], leiji: 0.5,
  fan: { x: 0.655, y: 1.03, k: 0.665 },
  give: [['niumowang_down', 0.88, 0.93, 0.66, -1], ['wukong_give', 0.3, 0.965, 0.68, -1], ['luosha_home', 0.71, 0.965, 0.71, -1]],
  lend: [['wukong_low', 0.27, 1.02, 0.76, -1], ['luosha_give', 0.7, 1.02, 0.82, -1]],
  wait: [['luosha_home', 0.92, 0.945, 0.56, -1]],
  bow: [['wukong_low', 0.33, 0.975, 0.66, -1], ['luosha_bow', 0.7, 0.975, 0.67, -1]],
  query: [['wukong_low', 0.33, 0.975, 0.66, -1], ['luosha_home', 0.7, 0.975, 0.67, -1]],
  turned: [['wukong_away', 0.32, 0.975, 0.64, -1], ['luosha_home', 0.7, 0.975, 0.67, -1]],
};
// 火借战斗里的火焰贴图：取它烧得最旺的三格
const FLAMES = [[0, 1 / 3], [0.25, 1 / 3], [0.75, 0], [0.5, 0]];
// 一簇一个高矮、一个歪法，连成一排才不像同一张图盖了几个印
const BUILD = [[1, -0.05], [0.74, 0.1], [1.16, 0.03], [0.86, -0.13], [1.06, 0.08], [0.68, -0.02], [0.94, 0.14]];
// 横屏里每处火根旁边再冒两小簇：[沿线错开多少段, 往身前挪多少（占画面高）, 是主簇的几成]
const SPARES = [[0.36, 0.03, 0.5], [-0.3, -0.022, 0.62]];
const TALL = {
  // 山脚的火根在竖屏里会叠到他头顶的崖上，所以另摆一堆：hearth 是画面里的左端、右端、着地线、火高。
  // deep[i] 是第 i 处砖缝比着地线远近多少；order[i] 是它在这片火里从左数第几段：先熄两头，末了剩正中一团
  cx: 0.36, near: 0.2, far: 0.52, foot: [0.718, 0.702], leiji: 0.36, hearth: [0, 0.46, 0.79, 0.25], deep: [0, -0.05, 0.012, -0.03, 0.02, -0.055, -0.012], order: [6, 0, 5, 1, 4, 2, 3],
  fan: { x: 0.62, y: 0.8, k: 0.292 },
  give: [['niumowang_down', 0.74, 0.655, 0.27, -1], ['wukong_give', 0.24, 0.8, 0.36, -1], ['luosha_home', 0.79, 0.8, 0.38, -1]],
  lend: [['wukong_low', 0.21, 0.8, 0.4, -1], ['luosha_give', 0.71, 0.8, 0.44, -1]],
  wait: [['luosha_home', 0.9, 0.705, 0.22, -1]],
  bow: [['wukong_low', 0.18, 0.8, 0.36, -1], ['luosha_bow', 0.82, 0.8, 0.35, -1]],
  query: [['wukong_low', 0.18, 0.8, 0.36, -1], ['luosha_home', 0.78, 0.8, 0.36, -1]],
  turned: [['wukong_away', 0.18, 0.8, 0.35, -1], ['luosha_home', 0.78, 0.8, 0.36, -1]],
};
const GROUPS = ['give', 'lend', 'wait', 'bow', 'query', 'turned'];
// 裁过边的几张：按自己的宽高与两脚所在摆，其余都是 600×900
const OWN = { wukong_give: ENDING_FIGURE.give, luosha_bow: POSES.luosha.bow, wukong_away: POSES.wukong.away, niumowang_down: POSES.niumowang.down };
export const framing = (w, h) => (w / h > 1 ? WIDE : TALL);

export function createEndingStage(canvas, { still = false } = {}) {
  const paint = createPainter(canvas);
  if (!paint) return null;
  const units = ['niumowang_down', 'wukong_give', 'wukong_low', 'wukong_away', 'luosha_home', 'luosha_give', 'luosha_bow'];
  const ready = paint.load({
    leiji: bgArt('leiji'), fire: bgArt('huoyan'), ash: bgArt('huoyan-ash'), rain: bgArt('huoyan-rain'), mask: 'assets/stage/huoyan_mask.webp', flame: FX_SHEETS.fire.src,
    raise: ENDING_FIGURE.raise.src, sweep: ENDING_FIGURE.sweep.src, ...Object.fromEntries(units.map((k) => [k, unitArt(k)])),
  });
  const heat = new Float32Array(ROOTS), aim = new Float32Array(ROOTS); // 现在几分火、该到几分火
  const v = { fire: 0, front: 0, haze: 0, wash: 0, dusk: 0, give: 1, come: 0, lend: 0, fan: 0, wait: 0, bow: 0, query: 0, turned: 0, slack: 0 }, to = { ...v, come: 1 }; // come：他捧着扇子走到她跟前走了几分
  const RATE = { fire: 0.9, front: 0.42, haze: 0.5, wash: 0.55, dusk: 0.9, give: 1.6, come: 0.8, lend: 1.6, fan: 1.6, wait: 1.6, bow: 2.2, query: 2.6, turned: 2.6, slack: 3 }; // 每秒走多少
  let loop = null, swing = null, kick = 0, clock = 0, queued = [], hold = false, shown = true, back = 0;

  function person([key, x, y, size, flip], a) {
    if (a <= 0.01) return;
    // size 按 900 像素高的立绘算；裁过边的（跪倒的牛魔王、递扇）按自己的宽高与两脚所在摆
    const own = OWN[key] ?? null, hgt = paint.h * size * (own ? own.h / 900 : 1), wid = own ? (hgt * own.w) / own.h : hgt * (2 / 3);
    const mid = own ? (flip < 0 ? own.w - own.footX : own.footX) / own.w : 0.5, ox = (x - (key === 'wukong_give' ? 0.16 * (1 - ease(v.come)) : 0)) * paint.w - wid * mid, foot = y * paint.h, warm = v.fire * (1 - v.front);
    const cut = flip < 0 ? [1, 0, -1, 1] : [0, 0, 1, 1];
    paint.layer(key, [ox, foot - hgt * 0.02 + hgt * 0.2, wid, -hgt * 0.2], { cut, tint: [0.05, 0.02, 0.02], a: a * 0.4 });
    paint.layer(key, [ox, foot - hgt, wid, hgt], { cut, a, tint: [1 + warm * 0.06, 1 - warm * 0.05, 1 - warm * 0.12] });
  }
  function hero(F, t) {
    if (v.fan <= 0.01) return;
    const k = F.fan.k * (paint.h / 900) * (F === TALL ? 1 : Math.min(1, paint.w / paint.h / 1.5)), a = v.fan;
    const put = (pose, turn, alpha, dx = 0) => {
      const m = ENDING_FIGURE[pose], fx = F.fan.x * paint.w + dx * k, fy = F.fan.y * paint.h, box = [fx - m.footX * k, fy - m.footY * k, m.w * k, m.h * k];
      const dim = 1 - v.dusk * 0.2, warm = Math.max(v.dusk * heat.reduce((s, x) => s + x, 0) / ROOTS, 1 - v.front) * 0.12;
      paint.layer(pose, box, { a: alpha, turn: [turn, fx, fy], tint: [dim + warm, dim, dim - warm * 0.7] });
    };
    const breath = still ? 0 : Math.sin(t * 1.9) * 0.008;
    if (!swing) { put(still && hold ? 'sweep' : 'raise', breath - back * 0.34, a); return; }
    // 一扇：身子先往后蓄一点，横扫出去带两道残影，收势再举起来。越到后面越沉，蓄得越久
    const q = swing.t / swing.dur, w = swing.wide;
    if (q < 0.2) put('raise', breath + 0.05 * w * Math.sin((q / 0.2) * 1.57) - Math.max(0, q - 0.1) * 3.2 * w, a);
    else if (q < 0.8) {
      const s = (q - 0.2) / 0.6, out = 1 - (1 - Math.min(1, s * 2.4)) ** 3, turn = (0.22 * (1 - out) - 0.05 * ease(s * 1.3)) * w;
      if (s < 0.4) { put('sweep', turn + 0.2 * w * (1 - s * 2.5), a * 0.22); put('sweep', turn + 0.1 * w * (1 - s * 2.5), a * 0.38); }
      put('sweep', turn, a);
    } else { const s = (q - 0.8) / 0.2; put('raise', breath - 0.2 * w * (1 - ease(s)), a); }
  }

  function draw(t, dt) {
    if (!paint.alive) return;
    clock += dt;
    queued = queued.filter((q) => { if (clock < q.at) return true; q.fn(); return false; });
    for (const n of Object.keys(v)) { const d = to[n] - v[n], s = still ? 9 : (RATE[n] * dt) / Math.max(0.05, ms(1000) / 1000); v[n] += Math.max(-s, Math.min(s, d)); }
    for (let i = 0; i < ROOTS; i += 1) heat[i] += (aim[i] - heat[i]) * (still ? 1 : Math.min(1, dt * (aim[i] < heat[i] ? 16 : 3)));
    if (swing && (swing.t += dt) >= swing.dur) swing = null;
    kick *= Math.exp(-dt * 5);
    const w = paint.w, hgt = paint.h, F = framing(w, hgt), T = still ? 1.4 : t;
    paint.begin();
    if (v.fire < 0.999) paint.layer('leiji', [0, 0, w, hgt], { cut: coverCut(w, hgt, F.leiji, 0.5) });
    if (v.fire > 0.001) {
      const cut = coverCut(w, hgt, F.cx, 0.5, 1.02), px = (x) => ((x - cut[0]) / cut[2]) * w, py = (y) => ((y - cut[1]) / cut[3]) * hgt;
      const lively = heat.map((k, i) => Math.min(1.35, k * (1 + v.slack * 0.35) * (1 - kick * (0.35 - i * 0.03))));
      paint.scene({ fire: 'fire', mask: 'mask', ash: 'ash', rain: 'rain' }, { cut, t: T, a: v.fire, front: v.front, wash: v.wash, haze: v.haze, dusk: v.dusk, move: still ? 0 : 1, heat: lively, near: F.near, far: F.far, fade: F.fade, rise: 0 });
      const flame = (n, cx, foot, H, a, rock) => { const [u, r] = FLAMES[n % FLAMES.length], [tall, lean] = BUILD[n % BUILD.length], S = H * tall; paint.layer('flame', [cx - S / 2, foot - S * 0.9, S, S], { kind: 1, t: T + n * 1.7, p: [6, 13, 0.4, 0.05], size: [512, 512], cut: n % 2 ? [u + 0.25, r, -0.25, 1 / 3] : [u, r, 0.25, 1 / 3], a, turn: [lean + (still ? 0 : 0.035 * Math.sin(T * 2.3 + n * 2.1) - kick * rock), cx, foot] }); };
      if (F.hearth && lively.some((k) => k > 0.02)) {
        const all = lively.reduce((n, k) => n + k, 0) / ROOTS, spots = Array.from(lively, (k, i) => ({ k, i, x: F.order[i] - 3 })).sort((m, n) => F.deep[m.i] - F.deep[n.i]);
        const [x0, x1, y, high] = F.hearth, mid = ((x0 + x1) / 2) * w, rx = (x1 - x0) * w * (0.36 + 0.34 * all), lit = (0.1 + 0.26 * all) * v.fire * (still ? 1 : 0.88 + 0.12 * Math.sin(T * 9));
        // 地上的火光先铺一层，火才像坐在地上；远处砖缝里的先画，近处的压在前头
        paint.layer(null, [mid - rx, y * hgt - rx * 0.2, rx * 2, rx * 0.4], { kind: 4, tint: [2.4, 0.95, 0.26], a: lit, add: 1 });
        for (const { k, i, x } of spots) {
          if (k < 0.03) continue;
          const H = high * hgt * (1 + F.deep[i] * 5) * (0.6 + 0.4 * all) * (0.35 + 0.65 * Math.min(1.2, k)), foot = (y + F.deep[i]) * hgt, cx = mid + (x * (x1 - x0) * w) / ROOTS;
          const a = v.fire * Math.min(1, k * 4);
          paint.layer(null, [cx - H * 0.6, foot - H * 0.12, H * 1.2, H * 0.24], { kind: 4, tint: [2.2, 0.86, 0.22], a: a * 0.36, add: 1 });
          flame(i, cx, foot, H, a, 0.12);
          flame(i + 4, cx + H * (i % 2 ? 0.3 : -0.3), foot + 0.008 * hgt, H * 0.5, a, 0.12);
        }
      } else if (lively.some((k) => k > 0.02)) { // 砖缝里冒出来的一簇簇火：沿山脚由近及远，近的高、远的矮；远的先画
        const y1 = py(F.foot[1]), beds = [], tongues = [];
        for (let i = 0; i < ROOTS; i += 1) {
          const k = lively[i]; if (k < 0.03) continue;
          for (const [n, [dx, dy, part]] of [[0, 0, 1], ...SPARES].entries()) {
            const q = Math.max(0, Math.min(1, (i + 0.5 + dx) / ROOTS)), big = (F.tall[0] + (F.tall[1] - F.tall[0]) * q) * hgt;
            const cx = px(F.near + (F.far - F.near) * q), foot = py(F.foot[0] + (F.foot[1] - F.foot[0]) * q) + dy * hgt * (1 - q * 0.5), H = big * part * (0.34 + 0.66 * Math.min(1.2, k)), a = v.fire * Math.min(1, k * 4);
            beds.push([cx, foot, H, a]); tongues.push([i * 3 + n, cx, foot, H, a, 0.1]);
          }
        }
        // 火光映在湿地上；先铺地再画火，免得它的上沿横切火舌
        const glow = (lively.reduce((n, k) => n + k, 0) / ROOTS) * 0.34 * v.dusk * (still ? 1 : 0.9 + 0.1 * Math.sin(T * 9)), y = y1 + 0.03 * hgt;
        paint.layer(null, [0, y, w, hgt - y], { kind: 5, tint: [1, 0.36, 0.08], p: [glow, glow * 0.25, glow * 0.12, 0], add: 0.9 });
        for (const [cx, foot, H, a] of beds) paint.layer(null, [cx - H * 0.62, foot - H * 0.13, H * 1.24, H * 0.26], { kind: 4, tint: [2.2, 0.86, 0.22], a: a * 0.34 * (still ? 1 : 0.88 + 0.12 * Math.sin(T * 9 + cx)), add: 1 });
        for (const f of tongues.sort((m, n) => m[2] - n[2])) flame(...f);
      }
    }
    for (const g of GROUPS) for (const p of F[g]) person(p, v[g]);
    hero(F, t);
  }

  ready.then(() => { if (paint.alive && shown) loop = runLoop(draw, { still }); });
  const redraw = () => loop?.redraw();
  paint.onresize = redraw;
  let at = 'battle';
  const api = {
    ready, get alive() { return paint.alive; },
    onlost(fn) { paint.onlost = fn; },
    // 换到第几幕：battle 交扇、fire 递扇、ash/wind/rain 三扇、ask 火根又冒、bow 她深拜、query 她抬头问、turned 他背过脸
    scene(name) {
      at = name;
      to.give = name === 'battle' ? 1 : 0; to.lend = name === 'fire' ? 1 : 0; to.bow = name === 'bow' ? 1 : 0; to.query = name === 'query' ? 1 : 0; to.turned = name === 'turned' ? 1 : 0;
      to.fire = name === 'battle' ? 0 : 1; to.fan = ['ash', 'wind', 'rain', 'ask'].includes(name) ? 1 : 0; to.wait = name === 'ask' ? 1 : 0;
      if (name === 'ask') { to.dusk = 1; aim.fill(1); }
      redraw();
    },
    // 玩家把扇子往后带了几分：身子跟着往后蓄
    poise(k) { back = k; redraw(); },
    // 扇柄那一点与扫出去要划过的几点，画面像素
    arc() { const { w, h } = paint, F = framing(w, h), x = F.fan.x * w, y = F.fan.y * h, s = F.fan.k * 1468 * (h / 900) * (F === TALL ? 1 : Math.min(1, w / h / 1.5)); return [[x + s * 0.13, y - s * 0.68], [x - s * 0.16, y - s * 0.8], [x - s * 0.46, y - s * 0.56], [x - s * 0.6, y - s * 0.26]].map(([a, b]) => [Math.max(20, Math.min(w - 20, a)), Math.max(20, b)]); },
    // 谁的头顶在哪：气泡挂在这里。悟空举着扇时只认得他身边的人
    head(who) { const w = paint.w, h = paint.h, g = { battle: 'give', fire: 'lend', ask: 'wait', bow: 'bow', query: 'query', turned: 'turned' }[at], p = framing(w, h)[g]?.find(([k]) => k.startsWith(who)); return p ? { x: p[1] * w, y: (p[2] - p[3] * (p[0] === 'luosha_bow' ? 0.56 : 0.96)) * h, bottom: p[2] * h } : null; },
    // 前三扇：先看见他扫出去，火才由近及远倒下
    grand(n) {
      back = 0;
      const after = (s, fn) => { if (still) fn(); else queued.push({ at: clock + ms(s) / 1000, fn }); };
      if (!still) after(0, () => { swing = { t: 0, dur: Math.max(0.12, ms(1250) / 1000), wide: 1.25 }; });
      after(320, () => { if (n === 1) { to.front = 1; to.haze = 1; } else { to.front = 1; to.haze = 0; if (n === 3) to.wash = 1; } });
      redraw();
    },
    // 连扇：每一扇的身姿、当时各处还剩几分火
    wave({ beat, root }) { kick = 1; if (!still) swing = { t: 0, dur: Math.max(0.03, beat / 1000), wide: 0.8 + root * 0.08 }; redraw(); },
    heat(list) { aim.set(list); to.dusk = list.reduce((a, b) => a + b, 0) / ROOTS; redraw(); },
    slack(on) { if ((to.slack === 1) !== on) { to.slack = on ? 1 : 0; redraw(); } },
    hold(on) { if (hold !== on) { hold = on; redraw(); } },
    // 第 i 处火根在画面里的位置
    at(i) { const w = paint.w, h = paint.h, F = framing(w, h); if (F.hearth) return [(F.hearth[0] + ((F.hearth[1] - F.hearth[0]) * (F.order[i] + 0.5)) / ROOTS) * w, (F.hearth[2] - 0.04) * h]; const cut = coverCut(w, h, F.cx, 0.5, 1.02), k = (i + 0.5) / ROOTS; return [((F.near + (F.far - F.near) * k - cut[0]) / cut[2]) * w, ((F.foot[0] + (F.foot[1] - F.foot[0]) * k - 0.05 - cut[1]) / cut[3]) * h]; },
    rest() { shown = false; loop?.stop(); loop = null; },
    destroy() { shown = false; loop?.stop(); paint.destroy(); },
  };
  return api;
}
