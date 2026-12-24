// 幕：不开打、也不在地图上演的几场戏。用的就是战斗那座舞台（同样的底景、影子、边缘光与镜头），所以打完接着演，墨色一开人还在原处。
// 全身人物站在底景上，不压暗、不出半身像；话由 ui/dialogue.js 的气泡挂在各人头顶。谁做什么在 story.js 里写。

import { h, pacer, waitReal, ms, pace, calm } from '../core/dom.js';
import { ground } from '../data/stages.js';
import { FAN, POSES } from '../data/poses.js';
import { unitArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { createStage } from '../battle/stage.js';
import { createFx } from '../battle/fx.js';
import { room } from '../ui/dialogue.js';

const TALL = { wide: 0.5, tall: 0.3, short: 0.56 }; // 悟空站着占画面多高：手机竖着拿时三分之一
// 台上还没撤的幕。换场时一并撤掉；别处自己画的一幕（trial.js）也记在这里
const live = new Set();
export const onStage = (a) => { live.add(a); return a; };
export function clearActs() { for (const a of [...live]) a.close(); live.clear(); }

// 抉择用的一枚圆画：某人摆出那个姿势的样子
export const disc = (art, pose) => h('span.disc-pic', { data: { pic: `${art}-${pose}` }, style: { backgroundImage: `url(${POSES[art]?.[pose]?.src ?? unitArt(art)})` } });

// 演出：这段时间点击落不到别处，至少留 0.8 秒让人看见变化
export async function beat(name, fn) {
  const el = h('div.acted', { data: { ui: 'acted', beat: name } });
  document.getElementById('overlay').append(el);
  try { await Promise.all([fn(), waitReal(Math.max(ms(800), 800 * pace.base))]); } finally { el.remove(); }
}

// 台上的一根绳：ends() 给两头在屏幕上的位置，每帧重问，画在台面上层，中间自己往下坠。cut 是从当中断开
export function rope(act, ends, post = null) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'rope'); svg.setAttribute('aria-hidden', 'true');
  const strands = ['under', 'body', 'lay'].map((cls) => { const p = document.createElementNS(svg.namespaceURI, 'path'); p.setAttribute('class', cls); svg.append(p); return p; });
  act.root.append(svg);
  let cut = 0, raf = 0, last = '';
  function draw() {
    raf = requestAnimationFrame(draw);
    if (!svg.isConnected) { cancelAnimationFrame(raf); return; }
    const [a, b] = ends(), dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y), m = { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 14 - Math.max(0, dy - dx) / 2 }, f = (v) => v.toFixed(1);
    const d = cut ? `M${f(a.x)} ${f(a.y)}q${f((m.x - a.x) * 0.5)} ${f(18 + cut * 26)} ${f((m.x - a.x) * 0.55)} ${f(36 + cut * 44)}M${f(b.x)} ${f(b.y)}q${f((m.x - b.x) * 0.2)} ${f(14 + cut * 24)} ${f((m.x - b.x) * 0.3)} ${f(30 + cut * 40)}` : `M${f(a.x)} ${f(a.y)}Q${f(m.x)} ${f(m.y)} ${f(b.x)} ${f(b.y)}`;
    // 拴在柱子上的那头绕三道
    const [l, r] = post?.() ?? [], coil = l ? [-7, 0, 7].map((y) => `M${f(l.x)} ${f(l.y + y - 2)}Q${f((l.x + r.x) / 2)} ${f(l.y + y + 7)} ${f(r.x)} ${f(r.y + y - 2)}`).join('') : '';
    if (coil + d === last) return;
    last = coil + d;
    strands[0].setAttribute('d', last); strands[1].setAttribute('d', last);
    // 绳股：顺着绳身每隔几个像素斜斜搭一道
    const n = strands[1].getTotalLength(), lay = [];
    for (let s = 3; s < n - 3; s += 6) { const p = strands[1].getPointAtLength(s - 2.6), q = strands[1].getPointAtLength(s + 2.6), k = 2.3 / (Math.hypot(q.x - p.x, q.y - p.y) || 1), nx = -(q.y - p.y) * k, ny = (q.x - p.x) * k; lay.push(`M${f(p.x + nx)} ${f(p.y + ny)}L${f(q.x - nx)} ${f(q.y - ny)}`); }
    strands[2].setAttribute('d', lay.join(''));
  }
  draw();
  return {
    ends,
    async cut() { const t0 = performance.now(), D = Math.max(1, ms(260)); while (cut < 1) { cut = Math.min(1, (performance.now() - t0) / D) || 0.01; await new Promise(requestAnimationFrame); } svg.classList.add('gone'); },
    remove() { cancelAnimationFrame(raf); svg.remove(); },
  };
}

// cast：[{ id, art, who, at, face, pose, poses, k }]。at 是两脚落在画面的几分之几，[[横屏 x, y], [竖屏 x, y]]；face 1 朝右、-1 朝左；
// who 是他开口时在台词里叫什么（默认同 id）；poses 是这场戏里要换的姿势，点名取
export function openAct(host, bg, cast, { mood = {}, flames = false } = {}) {
  const canvas = h('canvas.battle-stage'), fxCanvas = h('canvas.battle-fx');
  const root = h('div.screen.backdrop.act', { data: { ui: 'backdrop', bg } }, canvas, fxCanvas);
  host.append(root);
  // 有人在动时按 60 帧画，都站定了就减半
  const full = pacer(), half = pacer(1000 / 30);
  let awake = 0;
  let dozing = false; // 别处盖在上头演的时候，这一幕先不画
  const due = (now) => { if (dozing) return false; if (stage?.stirring) awake = now + 700; return now < awake ? full(now) : half(now); };
  let stage = null;
  stage = createStage({ canvas, bg, motion: !calm(), due, late: () => (performance.now() < awake ? 0.03 : 0.05) });
  const fx = createFx(fxCanvas, { due: (now) => (now < awake || fx.busy ? full(now) : half(now)) });
  Object.assign(stage.env, mood);
  const spotFor = (at) => (view) => { const [x, y] = at[view.tall ? 1 : 0]; return [view.left + x * view.LW, view.top + y * view.LH]; };
  // 身量按画面高定，走远了照样变小
  const sizeFor = (k) => (view) => { const y = view.top + 0.88 * view.LH, d = (view.rig.F * view.rig.CH) / (y - view.rig.HZ); return (k * TALL[view.tall ? 'tall' : view.LH < 680 && view.LW > 1390 ? 'short' : 'wide'] * view.LH) / ((1.72 * view.rig.F) / d); };
  const names = new Map();
  function add({ id, art, who = id, at, face = 1, pose = 'idle', k = 1, alpha = 1 }) {
    const u = stage.addUnit({ id, art, side: 'party', slot: 0, at: spotFor(at), k: sizeFor(k) });
    Object.assign(u, { face, alpha });
    stage.pose(id, pose);
    names.set(who, id);
    return u;
  }
  stage.setFraming(() => ({ ...stage.camera.home, z: 1, dolly: 0, roll: 0 }));
  const layout = () => { stage.resize(root.clientWidth, root.clientHeight); fx.resize(); fx.setScale(stage.camera.view.tall ? 0.6 : 1); };
  const ro = new ResizeObserver(layout);
  layout();
  for (const c of cast) add(c);
  ro.observe(root);
  stage.onFrame = () => fx.setView(stage.camera.matrix());
  const leave = room((who) => { const id = names.get(who); return id && stage.unit(id)?.alpha > 0.2 ? stage.crown(id) : null; });
  if (flames) { stage.env.fire = 0.28; stage.setFlames(true, 0); }

  const loaded = stage.load(cast.map((c) => c.art), [], { poses: false })
    .then(() => Promise.all(cast.flatMap((c) => (c.poses ?? []).map((p) => stage.want(c.art, p)))))
    .then(() => { for (const c of cast) { const u = stage.unit(c.id); if (u) stage.pose(c.id, u.pose === 'idle' ? c.pose ?? 'idle' : u.pose); } });
  const U = (id) => stage.unit(id);
  const act = {
    root, stage, fx, U, ready: Promise.race([loaded.catch(() => {}), waitReal(5000)]),
    get tall() { return stage.camera.view.tall; },
    head: (id) => stage.crown(id),
    // 身上某处在屏幕上的点：up 是身高的几成
    at(id, up = 0.55, fore = 0) { const p = stage.crown(id), u = U(id); return { x: p.x + fore * (p.bottom - p.y) * u.face, y: p.bottom - (p.bottom - p.y) * up }; },
    // 底景图上一点在屏幕上的位置：绳子要拴在画着的石柱上
    spot(x, y) { const { view, home, toCss } = stage.camera, f = stage.info[view.tall ? 'tall' : 'wide']; return toCss.call(stage.camera, { x: view.rig.cx + (x - f.ax) * f.s, y: f.y + (y - stage.info.floor) * f.s }); },
    pose: (id, name) => stage.pose(id, name),
    // 换姿势时身子轻轻一沉再起来，不硬切
    async strike(id, name) { const u = U(id); if (!u) return; stage.pose(id, name); if (calm()) return; Object.assign(u, { sy: 0.96, sx: 1.02 }); await stage.tween(u, { sy: 1, sx: 1 }, 220, 'back'); },
    async turn(id, face) { const u = U(id); if (!u || u.face === face) return; if (!calm()) await stage.tween(u, { sx: 0.2 }, 90, 'in2'); u.face = face; await stage.tween(u, { sx: 1 }, 130, 'out'); },
    // 走过去：一步一颠，朝着去处；back 是退着走，不转身
    async walk(id, at, dur = 900, { back = false, hop = 0.055 } = {}) {
      const u = U(id), view = stage.camera.view, g = ground(view.rig, ...spotFor(at)(view)), dir = Math.sign(g.X - u.X) || u.face;
      u.at = spotFor(at); u.hx = g.X; u.hd = g.d;
      if (!back && dir !== u.face) await act.turn(id, dir);
      const n = Math.max(2, Math.round(dur / 210));
      await stage.tween(u, { X: g.X, d: g.d }, dur, 'sine', { step: (e, k) => { if (!calm()) { u.z = Math.abs(Math.sin(k * n * Math.PI)) * hop; u.rot = Math.sin(k * n * Math.PI) * 0.018 * (1 - k); } } });
      u.z = 0; u.rot = 0;
    },
    // 手里的芭蕉扇：接在举扇姿势的柄口。没有柄口的姿势不画
    fan(id, k = 1) {
      let sp = null, off = false;
      image(FAN.up.src).then((img) => {
        if (off) return;
        const u = U(id), tall = ((575 * 1.72) / 1065) * 1.3 * k;
        sp = stage.sprite({ ...FAN.up, img, iw: img.width, ih: img.height }, { h: tall, stand: tall, face: u.face, tie: (s) => { const g = stage.grip(id); s.alpha = g ? u.alpha : 0; if (g) Object.assign(s, { X: g.X, z: g.z, d: u.d + 0.02, rot: g.tilt, face: u.face, size: u.size }); } });
      });
      return { remove() { off = true; sp?.remove(); } };
    },
    // 一张画贴在台上：h 是悟空身高的几成；at 同 cast，其余见 stage.sprite
    async prop(src, { at, h: size, cols = 1, cell = 0, ...opt }) {
      const img = await image(src), view = stage.camera.view, g = ground(view.rig, ...spotFor(at)(view));
      const tall = size * 1.72 * sizeFor(1)(view), sp = stage.sprite({ img, iw: img.width, ih: img.height, cols, rows: 1 }, { h: tall, X: g.X, d: g.d, stand: tall, ...opt });
      sp.seek((cell + 0.01) / cols);
      return sp;
    },
    // 台面上一点在屏幕上的位置，at 同 cast
    mark(at) { const v = stage.camera.view, [x, y] = spotFor(at)(v); return stage.camera.toCss({ x, y }); },
    // 烧在台面上的一簇火：size 是悟空身高的几成，wide 是横里放宽几倍，up 是离地几个身高（棚顶）
    async blaze(at, size, wide = 1, up = 0) {
      for (let n = 0; n < 60 && !stage.hasSheet('fire'); n += 1) await waitReal(50);
      const view = stage.camera.view, g = ground(view.rig, ...spotFor(at)(view)), one = 1.72 * sizeFor(1)(view), phase = Math.random() * 2;
      return stage.sprite('fire', { h: 1, X: g.X, d: g.d - 0.04, z: up * one - 0.02, size: size * one, sx: wide, tie: (s) => { const n = (stage.time * 1.9 + phase) % 2; s.seek(0.34 + 0.3 * (n > 1 ? 2 - n : n)); } });
    },
    // 一道风痕：经过几个点（屏幕像素），给 null 收起
    gust(pts) {
      root.querySelector('.gust')?.remove();
      if (!pts) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), f = (v) => v.toFixed(1);
      svg.setAttribute('class', 'gust'); svg.setAttribute('aria-hidden', 'true');
      const r = root.getBoundingClientRect(), p = pts.map((q) => ({ x: q.x - r.left, y: q.y - r.top }));
      for (const [i, dy] of [-26, -8, 10, 26].entries()) {
        const path = document.createElementNS(svg.namespaceURI, 'path');
        let d = `M${f(p[0].x)} ${f(p[0].y + dy * 0.3)}`;
        for (let n = 1; n < p.length; n += 1) { const a = p[n - 1], b = p[n]; d += `C${f(a.x + (b.x - a.x) * 0.4)} ${f(a.y + dy * 1.6 - 24)} ${f(a.x + (b.x - a.x) * 0.7)} ${f(b.y + dy * 1.4)} ${f(b.x)} ${f(b.y + dy)}`; }
        path.setAttribute('d', d); path.setAttribute('pathLength', '100'); path.style.animationDelay = `${i * 70}ms`;
        svg.append(path);
      }
      root.append(svg);
    },
    doze(on) { dozing = on; },
    // 一寸寸变过去：从脚往上换，切口处冒着烟
    async morph(from, to, dur) {
      const a = U(from), b = U(to), fa = a.frame, fb = b.frame, tall = Math.max(fa.fy * fa.mpp * a.size, fb.fy * fb.mpp * b.size);
      const cut = (f, lo, hi) => ({ ...f, h: f.h * (hi - lo), fy: f.fy - f.h * lo, uv: [0, lo, 1, hi - lo], feet: null, full: f, lo });
      const row = (f, u, z) => Math.max(0.001, Math.min(0.999, (f.fy - z / f.mpp / u.size) / f.h));
      const { x, y, bottom } = stage.crown(to), m = stage.camera.matrix();
      let puff = 0;
      b.alpha = 1;
      await stage.tween({ k: 0 }, { k: 1 }, calm() ? 10 : dur, 'lin', { step: (_, k) => {
        const z = tall * k;
        a.frame = cut(fa, 0.001, row(fa, a, z)); b.frame = cut(fb, row(fb, b, z), 0.999);
        if (k - puff > 0.05) { puff = k; const px = (x - m.tx) / m.z, py = (bottom + (y - bottom) * k - m.ty) / m.z; for (let i = 0; i < 11; i += 1) fx.smoke(px + (Math.random() - 0.5) * 0.86 * (bottom - y) / m.z, py + (Math.random() - 0.5) * 0.16 * (bottom - y) / m.z, { count: 3, color: '#fff2cf' }); }
      } });
      a.alpha = 0; a.frame = fa; b.frame = fb;
      stage.tween(b, { flashA: 0 }, 300, 'out', { from: { flash: [1, 0.96, 0.8], flashA: 0.6 } });
    },
    // 变得再像，尾巴也藏不住：从袍甲后头露出一截，隔一会儿缩一下。量法见 build/ASSET_NOTES.md
    tail(id) {
      const T = { w: 118, h: 214, x: 14, y: 28, k: 1.3, at: [130, 560] };
      image('assets/units/tail.webp').then((img) => {
        if (!live.has(act)) return;
        const u = U(id), tall = 0.4;
        stage.sprite({ img, iw: T.w, ih: T.h, gripX: T.x, gripY: T.y }, { h: tall, alpha: 0, tie: (s) => {
          const f = u.frame?.full ?? u.frame; if (!f) return;
          const k = (f.mpp * u.size * f.w) / 600, t = stage.time % 2.9, flick = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) : 0;
          s.size = ((T.h / T.k) * k) / tall; s.face = -u.face; s.rot = -0.44 + flick * 0.5 + Math.sin(stage.time * 1.7) * 0.05; s.sx = 1 - flick * 0.45;
          s.X = u.X + u.ox + (T.at[0] - f.fx + flick * 30) * k * u.face; s.z = u.z + (f.fy - T.at[1]) * k; s.d = u.d + 0.03;
          s.alpha = (u.frame.lo ?? 0) < 0.62 && (u.pose === 'idle' || u.pose === 'cast') ? u.alpha : 0;
        } });
      });
    },
    close() { if (!live.delete(act)) return; leave(); ro.disconnect(); fx.destroy(); stage.destroy(); root.remove(); },
  };
  live.add(act);
  return act;
}
