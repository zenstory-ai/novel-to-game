// 战斗舞台：把单位、镜头、场景状态放在一条时间轴上，每帧交给画法去画。
// 对外给的是「谁走到哪、摆什么姿势、镜头看哪、场景变成什么样」，不知道回合与伤害。

import { STAGES, bodyOf, ground, project, slotOf } from '../data/stages.js';
import { POSES, FAN, FX_SHEETS, TROOPS, FACING, WEAR, EYES, BLADES } from '../data/poses.js';
import { unitArt, bgArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { ms, pacer } from '../core/dom.js';
import { createCamera } from './camera.js';
import { createGL } from './render-gl.js';
import { create2D } from './render-2d.js';

export const EASE = {
  lin: (t) => t, in: (t) => t * t * t, in2: (t) => t * t, out: (t) => 1 - (1 - t) ** 3, out4: (t) => 1 - (1 - t) ** 4,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), sine: (t) => 0.5 - Math.cos(t * Math.PI) / 2,
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2, bump: (t) => Math.sin(t * Math.PI),
};
const MASKS = new Set(['huoyan', 'cuiyun', 'moyundong']); // 火面、火光、水面的动态遮罩
const mix = (a, b, t) => a + (b - a) * t;
// 用到时才取的姿势：喘息、得胜，以及只在剧情里摆的，不占开打前的下载
const LAZY = new Set(['cheer', 'weary', 'low', 'give', 'reach', 'away', 'home', 'bow', 'plead', 'ride', 'book']);
// 原图朝左的几位。舞台统一按「图朝右」算，朝左的先翻过来，免得在右侧队伍里背对敌人
const LEFT = new Set([...Object.keys(FACING).filter((k) => FACING[k] === 'left'), 'form_chongzi', 'form_lieyuan', 'form_shenjiang', 'form_xuangui', 'crab']);
function toRight(art, f) {
  if (!LEFT.has(art)) return f;
  const c = document.createElement('canvas'); c.width = f.img.width; c.height = f.img.height;
  const x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(f.img, 0, 0);
  return { ...f, img: c, fx: f.w - f.fx, grip: f.grip && { ...f.grip, x: f.w - f.grip.x }, eyes: f.eyes?.map(([x, y]) => [f.w - x, y]), blades: f.blades?.map(([a, b, c2, d]) => [f.w - a, b, f.w - c2, d]) };
}

// 从图的下缘找出脚：每只脚的横向位置、宽度、比着地点高多少（米）。影子要从每只脚底下出来
function findFeet(f) {
  const H = 240, W = Math.max(8, Math.round((H * f.w) / f.h)), c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(f.img, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data, low = [];
  for (let i = 0; i < W; i += 1) { let y = H - 1; while (y >= 0 && px[(y * W + i) * 4 + 3] < 140) y -= 1; low.push(y); }
  const top = Math.max(...low), list = [], toX = (i) => (((i + 0.5) / W) * f.w - f.fx) * f.mpp, toY = (y) => (f.fy - ((y + 1) / H) * f.h) * f.mpp;
  // 自下而上抬一条水平线，碰到的每一段实心列就是一只脚；武器尖太窄，不算
  const seen = new Array(W).fill(false);
  for (let y = top; y > top - H * 0.13; y -= 1) for (let i = 0; i < W; i += 1) {
    if (seen[i] || low[i] < y) continue;
    let a = i, b = i; while (a > 0 && low[a - 1] >= y - 4) a -= 1; while (b < W - 1 && low[b + 1] >= y - 4) b += 1;
    let hit = false; for (let k = Math.max(0, a - 3); k <= Math.min(W - 1, b + 3); k += 1) hit ||= seen[k];
    for (let k = a; k <= b; k += 1) seen[k] = true;
    if (!hit && b - a >= W * 0.035) list.push({ x: toX((a + b) / 2), w: ((b - a + 1) / W) * f.w * f.mpp * 0.5, y: Math.max(0, toY(y - 1)) });
  }
  if (!list.length) return { list: [{ x: 0, w: 0.3, y: 0 }], x0: 0, x1: 1, y0: 0, y1: 0 };
  const s = [...list].sort((a, b) => a.x - b.x), l = s[0], r = s[s.length - 1];
  return { list, x0: l.x, x1: r === l ? l.x + 1 : r.x, y0: l.y, y1: r.y };
}

// late：两笔隔多久才算掉帧，秒；有意画慢的（幕里都站定时）放宽
export function createStage({ canvas, bg, motion = true, due = pacer(), late = () => 0.03 }) {
  let renderer = createGL(canvas);
  let cv = canvas;
  if (!renderer) { cv = freshCanvas(); renderer = create2D(cv); }
  function freshCanvas() { const c = canvas.cloneNode(); canvas.replaceWith(c); return c; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!alive) return; cv = freshCanvas(); renderer = create2D(cv); resize(size.w, size.h); });

  const info = STAGES[bg] ?? STAGES.huoyan;
  const camera = createCamera(STAGES[bg] ? bg : 'huoyan');
  const units = new Map();
  const rings = new Map();
  const sprites = new Set();
  const flames = [], gusts = [];
  const tweens = new Set();
  const env = { blaze: 0, fire: 0, wet: 0, rain: 0, wind: 0, windDir: -1, dim: 0, punch: 0, sat: 1, grade: [1, 1, 1], unitGrade: [1, 1, 1], haze: [0.75, 0.78, 0.8], hazeA: 0, veil: [0, 0, 0, 0] };
  const spot = { x: 640, y: 480, rx: 200, ry: 220 };
  let alive = true, raf = 0, last = 0, t = 0, freeze = 0, slow = 1, size = { w: 1280, h: 720 }, dpr = 1, quality = 1, slowFrames = 0, coarser = false, onFrame = null, plate = null, mask = null, blaze = null;
  const stats = { n: 0, cpu: 0, worst: 0 };

  // ---------- 图 ----------
  const frames = new Map(), pending = new Map();
  // 图先在后台解好码；首屏要用的立刻上传，其余排队、每帧处理一张，免得墨色散开时掉帧
  const fetchImg = (src) => image(src).then((i) => (i.decode ? i.decode().catch(() => {}).then(() => i) : i));
  const chores = [];
  const later = (fn) => new Promise((resolve) => { chores.push(() => { fn(); resolve(); }); });
  const once = (key, job) => { if (!pending.has(key)) pending.set(key, job().catch(() => {})); return pending.get(key); };
  const keep = (art, pose, raw) => { const f = toRight(art, raw); f.feet = findFeet(f); f.reach = (f.w - f.fx) * f.mpp; frames.set(`${art}/${pose}`, f); renderer.warm?.(f.img); };
  // 有 stand 的（白牛）上阵站姿另用一张，与其余姿势同一套量法
  const loadUnit = (art) => { const st = POSES[art]?.stand; return once(`${art}/idle`, () => fetchImg(st?.src ?? unitArt(art)).then((img) => keep(art, 'idle', { ...(st ? poseFrame(art, st, img) : idleFrame(art, img)), eyes: EYES[art], blades: BLADES[art] }))); };
  const idleFrame = (art, img) => { const b = bodyOf(art); return { img, w: 600, h: 900, fx: b.foot[0], fy: b.foot[1], mpp: b.m / 900 }; };
  // 待机图的体量与踩地点按本场站位量定；姿势图靠 bodyH 与它对齐，着地点再补上两边量法的差
  function poseFrame(art, p, img) {
    const b = bodyOf(art), own = POSES[art]?.idle, k = own ? p.bodyH / own.bodyH : 1;
    return { img, w: p.w, h: p.h, fx: p.footX, fy: p.footY - (own ? (own.footY - b.foot[1]) * k * 0.6 : 0), mpp: own ? b.m / 900 / k : b.stand / p.bodyH, grip: p.gripX == null ? null : { x: p.gripX, y: p.gripY, tilt: (p.gripTilt * Math.PI) / 180 } };
  }
  function loadPoses(art) {
    return lite ? [] : Object.entries(POSES[art] ?? {}).filter(([k]) => k !== 'idle' && k !== 'stand' && !LAZY.has(k) && (fanned || !k.startsWith('fan'))).map(([pose]) => want(art, pose));
  }
  const want = (art, name) => { const p = POSES[art]?.[name]; return p ? once(`${art}/${name}`, () => fetchImg(p.src).then((img) => later(() => keep(art, name, poseFrame(art, p, img))))) : Promise.resolve(); };
  const sheets = new Map();
  // 竖屏手机上画面小，贴图减半再上传，省显存
  const shrink = (img) => { if (!camera.view.tall) return img; const c = document.createElement('canvas'); c.width = img.width >> 1; c.height = img.height >> 1; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c; };
  const loadSheet = (key, s) => fetchImg(s.src).then((img) => later(() => { const i = shrink(img); sheets.set(key, { ...s, img: i, iw: img.width, ih: img.height }); renderer.warm?.(i); })).catch(() => {});
  let fanned = false; // 本场用不用得上扇子：用不上就不取握扇的几张图
  let lite = false; // 剧情里一人只摆几个姿势，点名取，不整套载
  function load(arts, extra = [], { fan = false, poses = true } = {}) {
    fanned = fan; lite = !poses;
    const jobs = [fetchImg(bgArt(bg)).then((i) => { plate = i; renderer.warm?.(i); })];
    if (MASKS.has(bg)) jobs.push(image(`assets/stage/${bg}_mask.webp`).then((i) => { mask = i; renderer.warm?.(i); }).catch(() => {}));
    if (bg === 'leiji' || bg === 'huoyan') jobs.push(image('assets/stage/blaze.webp').then((i) => { blaze = i; renderer.warm?.(i); }).catch(() => {}));
    for (const a of new Set(arts)) { jobs.push(loadUnit(a)); loadPoses(a); }
    for (const a of new Set(extra)) { loadUnit(a); loadPoses(a); }
    if (fan) for (const k of ['up', 'out']) if (FAN[k]) loadSheet(`fan_${k}`, FAN[k]);
    for (const [k, s] of Object.entries(FX_SHEETS)) loadSheet(k, s);
    loadSheet('wear', WEAR).then(() => { const w = sheets.get('wear'); if (!w) return; sheets.set('wear-half', { ...w, rows: 4, fh: WEAR.fh / 2 }); for (const [id, mine] of worn) for (const [key, e] of mine) don(units.get(id), key, e); });
    if (extra.includes('nezha')) loadSheet('troops', TROOPS);
    return Promise.all(jobs);
  }

  // ---------- 单位 ----------
  // at：不按战斗站位站的（剧情），给一个「取景 → 逻辑坐标」的函数；k 是额外放大几倍，也随取景问
  function addUnit({ id, art, side, slot, at = null, k = null }) {
    const b = bodyOf(art);
    const u = {
      id, art, side, slot, at, k, X: 0, d: 10, hx: 0, hd: 10, ox: 0, z: b.fly ? 0.12 : 0, sx: 1, sy: 1, rot: 0, lean: 0, size: 1, pivot: 0, face: side === 'party' ? -1 : 1,
      alpha: 1, gray: 0, dissolve: 0, flash: [1, 1, 1], flashA: 0, glow: 0, glowCol: [1, 0.25, 0.08], smear: 0, smearX: 0, smearY: 0, bright: 1, gust: 0,
      phase: Math.random() * 6.28, idle: 1, t: 0, lit: true, ghosts: [], stand: b.stand, half: b.w, fly: !!b.fly, pose: 'idle', frame: null,
      stance: null, bladeCol: [1, 0.8, 0.3], bladeA: 0, eyeA: 0,
    };
    units.set(id, u);
    home(u);
    setArt(id, art);
    return u;
  }
  function home(u) {
    const [x, y] = u.at ? u.at(camera.view) : slotOf(camera.view.tall, u.side, u.slot);
    const g = ground(camera.view.rig, x, y);
    if (u.k) u.size = u.k(camera.view);
    u.hx = g.X + (camera.view.tall || u.at ? 0 : bodyOf(u.art).shift ?? 0); u.hd = g.d; u.X = u.hx; u.d = g.d;
  }
  function setArt(id, art) {
    const u = units.get(id);
    if (!u) return;
    const b = bodyOf(art);
    const wx = u.X - u.hx, wd = u.d - u.hd; u.art = art; home(u); u.X += wx; u.d += wd; // 换了身子，站位跟着让
    u.stand = b.stand; u.half = b.w; u.fly = !!b.fly;
    if (!frames.has(`${art}/idle`)) { loadUnit(art).then(() => pose(id, u.pose)); loadPoses(art); }
    pose(id, u.pose);
  }
  // 摆姿势；没有这张图时返回 false，由动作自己用变形补
  function pose(id, name) {
    const u = units.get(id);
    if (!u) return false;
    u.pose = name;
    const f = (name === 'idle' && u.stance && frames.get(`${u.art}/${u.stance}`)) || frames.get(`${u.art}/${name}`);
    u.frame = f ?? frames.get(`${u.art}/idle`) ?? u.frame;
    return !!f && name !== 'idle';
  }
  // 换一种站法（罗刹女喘不过气）：此后收势、回神都落到这一姿势上
  async function stance(id, name) {
    const u = units.get(id);
    if (!u || u.stance === name) return;
    u.stance = name;
    if (name) await want(u.art, name);
    if (u.stance === name && u.pose === 'idle') pose(id, 'idle');
  }
  const hasPose = (id, name) => frames.has(`${units.get(id)?.art}/${name}`);

  // ---------- 时间轴 ----------
  // 补间按舞台时钟走，停顿帧会把整条时间轴一起按住
  function tween(target, to, dur, ease = 'out', { delay = 0, from = null, step = null } = {}) {
    if (from) Object.assign(target, from);
    const D = ms(dur), wait0 = ms(delay);
    for (const o of tweens) if (o.target === target) for (const k of Object.keys(to)) delete o.to[k];
    return new Promise((resolve) => {
      const tw = { target, to: { ...to }, start: null, D, at: t * 1000 + wait0, ease: EASE[ease] ?? EASE.out, step, resolve };
      if (D <= 0 && wait0 <= 0) { Object.assign(target, to); step?.(1); resolve(); return; }
      tweens.add(tw);
    });
  }
  function runTweens() {
    const now = t * 1000;
    for (const tw of [...tweens]) {
      if (now < tw.at) continue;
      if (!tw.start) { tw.start = {}; for (const k of Object.keys(tw.to)) tw.start[k] = Array.isArray(tw.target[k]) ? [...tw.target[k]] : tw.target[k]; }
      const k = tw.D > 0 ? Math.min(1, (now - tw.at) / tw.D) : 1, e = tw.ease(k);
      for (const [key, v] of Object.entries(tw.to)) {
        const a = tw.start[key];
        tw.target[key] = Array.isArray(v) ? v.map((n, i) => mix(a[i], n, e)) : mix(a, v, e);
      }
      tw.step?.(e, k);
      if (k >= 1) { tweens.delete(tw); tw.resolve(); }
    }
  }
  const sleep = (dur) => tween({ k: 0 }, { k: 1 }, dur, 'lin');

  // ---------- 镜头 ----------
  let frameOf = () => camera.framing(0, 0);
  let camTween = null;
  function camTo(target, dur, ease = 'io') {
    const to = camera.clampTo({ dolly: 0, roll: 0, ...target });
    camTween = tween(camera.cam, { x: to.x, y: to.y, z: to.z, dolly: to.dolly }, dur, ease);
    return camTween;
  }
  // 推近：把给定的几位装进画面
  function focus(ids, zoom = 1.3, dur = 360, { ease = 'io', lift = 0.52, bias = 0, dolly = null } = {}) {
    if (!motion) return Promise.resolve();
    const ps = ids.map((id) => (typeof id === 'string' ? units.get(id) : id)).filter(Boolean).map((u) => project(camera.view.rig, u.X + (u.ox ?? 0), u.d, u.stand * (u.size ?? 1) * lift));
    if (!ps.length) return Promise.resolve();
    const x = ps.reduce((n, p) => n + p.x, 0) / ps.length, y = ps.reduce((n, p) => n + p.y, 0) / ps.length;
    const z = camera.view.tall ? 1 + (zoom - 1) * 1.15 : zoom;
    return camTo({ x: mix(camera.view.rig.cx, x, 0.86) + bias, y, z, dolly: dolly ?? ((x - camera.view.rig.cx) / camera.view.rig.cx) * 0.22 }, dur, ease);
  }
  const wide = (dur = 420, ease = 'io') => camTo(frameOf(), motion ? dur : 0, ease);

  // ---------- 地面光圈 ----------
  function ring(key, id, opt = {}) {
    let r = rings.get(key);
    if (!r) { r = { key, a: 0, r: 0.8, kind: 0, c1: [1, 0.86, 0.45], c2: [0.95, 0.62, 0.18], X: 0, d: 10 }; rings.set(key, r); }
    r.id = id; r.dead = false;
    Object.assign(r, opt);
    return r;
  }
  function dropRing(key, dur = 160) { const r = rings.get(key); if (!r || r.dead) return; r.dead = true; tween(r, { a: 0 }, dur).then(() => { if (r.dead && rings.get(key) === r) rings.delete(key); }); }

  // ---------- 贴图 ----------
  function sprite(sheet, opt) {
    const s = typeof sheet === 'string' ? sheets.get(sheet) : sheet;
    if (!s) return null;
    const cols = s.cols ?? 1, rows = s.rows ?? 1, n = s.frames ?? cols * rows;
    const fw = s.fw ?? s.iw / cols, fh = s.fh ?? s.ih / rows;
    const sp = {
      X: 0, d: 9, ox: 0, z: 0, sx: 1, sy: 1, rot: 0, lean: 0, size: 1, pivot: 0, face: 1, alpha: 1, gray: 0, dissolve: 0, flash: [1, 1, 1], flashA: 0, glow: 0, glowCol: [1, 1, 1], smear: 0, smearX: 0, smearY: 0, bright: 1, gust: 0,
      phase: 0, idle: 0, t: 0, lit: true, stand: 1, plain: true, k: 0, ...opt,
    };
    const h = opt.h ?? 1.5;
    sp.frame = { img: s.img, w: fw, h: fh, fx: s.gripX ?? (opt.ax ?? s.ax ?? 0.5) * fw, fy: s.gripY ?? (opt.ay ?? s.ay ?? 1) * fh, mpp: h / fh, uv: [0, 0, 1 / cols, 1 / rows] };
    sp.seek = (k) => { const i = Math.max(0, Math.min(n - 1, Math.floor(k * n))); sp.k = k; sp.frame.uv = [((i % cols) * fw) / s.iw, (Math.floor(i / cols) * fh) / s.ih, fw / s.iw, fh / s.ih]; };
    sp.seek(opt.k ?? 0);
    sprites.add(sp);
    sp.remove = () => sprites.delete(sp);
    return sp;
  }
  // 播一段笔触贴图；没有这张图时返回 false，由粒子顶上
  function playSheet(key, opt, dur = 420) {
    const sp = sprite(key, opt);
    if (!sp) return false;
    tween(sp, {}, dur, 'lin', { step: (e) => sp.seek(Math.min(0.999, e)) }).then(sp.remove);
    return true;
  }

  // ---------- 穿在身上的状态 ----------
  // list：[{ key, k, last }]，key 是 WEAR.cells 里的一格，k 是浓淡，last 是最后一回合（换回合时闪一下）；多退少补。blade 给兵器的光色与浓度，负值是发乌冒烟；eyes 是眼里的金光
  const worn = new Map();
  function wear(id, list, { blade = null, eyes = 0, blink = false } = {}) {
    const u = units.get(id);
    if (!u) return;
    if (blade) u.bladeCol = blade.col;
    tween(u, { bladeA: blade?.a ?? 0, eyeA: eyes }, 320);
    const mine = worn.get(id) ?? new Map();
    worn.set(id, mine);
    for (const [key, w] of [...mine]) if (!list.some((e) => e.key === key)) { mine.delete(key); tween(w, { k: 0 }, 260).then(() => w.sp?.remove()); }
    for (const e of list) {
      let w = mine.get(e.key);
      if (!w) { w = { k: 0, sp: null }; mine.set(e.key, w); }
      don(u, e.key, w);
      if (blink && e.last) tween(w, { k: e.k }, 700, 'lin', { step: (_, t2) => { w.k = e.k + Math.max(0, Math.sin(t2 * Math.PI * 2)) * (1 - e.k); } }); else tween(w, { k: e.k }, 320);
    }
  }
  function don(u, key, w) { // 贴图还没到就先记着，到了再穿上
    const c = WEAR.cells[key];
    if (!u || w.sp) return;
    w.sp = sprite(c.half ? 'wear-half' : 'wear', { h: 1, ax: 0.5, ay: c.half === 'top' ? 1 : c.half === 'low' ? 0 : 0.5, alpha: 0, tie: (sp) => dress(sp, u, c, w) });
    w.sp?.seek(c.cell / (c.half ? 16 : 8) + 0.001);
  }
  // 每帧把一件状态摆回它主人身上：跟着走、跟着倒，换姿势时不与新姿势打架
  function dress(sp, u, c, w) {
    const H = u.stand * u.size, f = u.frame, bare = u.pose === 'idle' || u.pose === 'cheer', eye = c.at === 'eyes' ? f?.eyes : null;
    let x = (c.x ?? 0) * H, y = c.y * H;
    if (c.at === 'eyes') { const e = eye ?? [[f?.fx ?? 0, 150]], n = e.length; x = ((e.reduce((a, p) => a + p[0], 0) / n) - f.fx) * f.mpp * u.size; y += (f.fy - e.reduce((a, p) => a + p[1], 0) / n) * f.mpp * u.size; }
    sp.X = u.X + u.ox + (x * u.sx + u.lean * y) * u.face; sp.z = u.z + y * u.sy; sp.d = u.d + (c.back ? 0.02 : -0.02);
    sp.size = c.k * H * (c.half ? 0.5 : 1); sp.face = u.face * (c.flip ? -1 : 1) * (c.turn ? -1 : 1);
    sp.alpha = u.alpha * w.k * (c.a ?? 1) * (u.dying || u.pose === 'down' || (c.at === 'eyes' && !bare) ? 0 : 1); sp.lit = u.lit; sp.bright = u.bright;
  }
  // 两个人脚下连一道光索；lit 为假时断开
  function cord(a, b, on) { if (on) tween(ring('cord', a, { kind: 6, link: [a, b], fixed: true, c1: [1, 0.96, 0.72], c2: [0.96, 0.66, 0.2] }), { a: 0.95 }, 420); else dropRing('cord', 260); }
  // 脚下的一簇地火，烧着不走
  const hearths = new Map();
  function hearth(id, on) {
    const cur = hearths.get(id);
    if (on === !!cur) return;
    if (!on) { hearths.delete(id); tween(cur, { alpha: 0 }, 260).then(cur.remove); return; }
    const u = units.get(id), sp = sprite('fire', { h: 1, alpha: 0, tie: (s) => { const n = (t * 1.9 + u.phase) % 2; s.seek(0.34 + 0.3 * (n > 1 ? 2 - n : n)); s.X = u.X + u.ox; s.d = u.d - 0.05; s.z = -0.02; s.size = u.stand * 0.44; s.sx = 1.5; } });
    if (sp) { hearths.set(id, sp); tween(sp, { alpha: 0.85 }, 420); }
  }

  // ---------- 场边火 ----------
  function flameSpots() {
    const yf = info[camera.view.tall ? 'tall' : 'wide'].y, g = ground(camera.view.rig, camera.view.rig.cx, yf + 5);
    const span = (camera.view.rig.cx + 60) / camera.view.rig.F * g.d;
    return [{ x0: -span * 1.3, x1: -span * 0.12, d: g.d }, { x0: span * 0.16, x1: span * 1.3, d: g.d - 0.02 }];
  }
  function setFlames(on, dur = 700) {
    if (on && !flames.length) {
      const [l, r] = flameSpots();
      flames.push({ ...l, h: 2.3, a: 0, seed: 1.3, lean: 0 }, { ...r, h: 1.9, a: 0, seed: 5.1, lean: 0, speed: 0.93 });
    }
    if (on) for (const f of flames) f.front = 99;
    return Promise.all(flames.map((f) => tween(f, { a: on ? 1 : 0 }, dur, 'sine')));
  }

  // ---------- 帧 ----------
  const lights = { sat: info.light.sat };
  function resize(w, h) {
    size = { w, h };
    dpr = Math.min(window.devicePixelRatio || 1, 2) * quality;
    cv.width = Math.max(2, Math.round(w * dpr)); cv.height = Math.max(2, Math.round(h * dpr));
    camera.resize(w, h);
    // 机位随窗口变：火跟着挪位置，烧到几成照旧
    if (flames.length) flameSpots().forEach((p, i) => Object.assign(flames[i], p));
    for (const u of units.values()) { const away = u.X - u.hx, ad = u.d - u.hd; home(u); u.X += away; u.d += ad; }
    camTween = null;
    for (const o of tweens) if (o.target === camera.cam) { tweens.delete(o); o.resolve(); }
    Object.assign(camera.cam, frameOf());
  }
  // 没有显卡加速时：分辨率先降一档、隔帧画一次，把主线程让给点按与键盘
  const soft = !!renderer.software; let skip = false;
  if (soft) quality = 0.6;
  function tick(now) {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    if (!due(now)) return;
    if (soft && (skip = !skip)) return;
    const real = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    let dt = real;
    if (freeze > 0) { freeze -= real * 1000; dt = real * 0.03; }
    dt *= slow;
    t += dt;
    runTweens();
    chores.shift()?.();
    for (const u of units.values()) u.t += dt * (u.haste ?? 1);
    for (const s of sprites) s.tie?.(s);
    for (const r of rings.values()) {
      const u = units.get(r.id), v = r.link && units.get(r.link[1]);
      if (u && v) { const hx = (v.X - u.X) / 2, hd = (v.d - u.d) / 2; Object.assign(r, { X: u.X + hx, d: u.d + hd, r: Math.abs(hx) + 0.3, sq: (Math.abs(hd) + 0.3) / (Math.abs(hx) + 0.3), line: [hx, hd] }); } else if (u) { r.X = u.X + u.ox; r.d = u.d; if (!r.fixed) r.r = Math.max(0.5, u.half * u.size * 1.28); } }
    // 换分辨率会清空画布，放在落笔之前，免得闪一下黑
    if (coarser) { coarser = false; dpr = Math.min(window.devicePixelRatio || 1, 2) * quality; cv.width = Math.max(2, Math.round(size.w * dpr)); cv.height = Math.max(2, Math.round(size.h * dpr)); }
    const t0 = performance.now();
    onFrame?.(dt);
    renderer.render({
      view: camera.view, cam: camera.cam, stage: info[camera.view.tall ? 'tall' : 'wide'], floorRow: info.floor, light: info.light, env, spot, t, dpr, motion, plate, mask, blaze,
      units: [...units.values()], rings: [...rings.values()], sprites: [...sprites], flames, gusts,
    });
    const cost = performance.now() - t0;
    stats.n += 1; stats.cpu += cost; stats.worst = Math.max(stats.worst, cost);
    // 连着一秒多掉帧就降一档渲染分辨率，保住节奏
    if (real > late()) slowFrames += 1; else slowFrames = Math.max(0, slowFrames - 0.5);
    if (slowFrames > 45 && quality > 0.6) { quality = Math.max(0.55, quality - 0.2); slowFrames = 0; coarser = true; }
  }
  raf = requestAnimationFrame(tick);

  return {
    camera, env, spot, units, rings, sprites, gusts, flames, stats, lights, info, motion,
    get kind() { return renderer.kind; }, get time() { return t; }, get canvas() { return cv; }, get quality() { return quality; },
    load, want, addUnit, setArt, pose, stance, hasPose, wear, cord, hearth, home, tween, sleep, resize, focus, wide, camTo, ring, dropRing, sprite, playSheet, setFlames,
    hasSheet: (k) => sheets.has(k),
    // 出手图里兵器尖离脚多远（米）；没有出手图时返回 null
    reach: (id) => { const u = units.get(id), f = frames.get(`${u?.art}/strike`); return f ? f.reach * u.size : null; },
    unit: (id) => units.get(id),
    // 倒下的图比站着的长：要往画里挪多少米，整个身子才都在画面内（身子比画面还宽就不挪）
    inset(id, margin = 16) {
      const u = units.get(id), f = u?.frame;
      if (!f) return 0;
      const k = f.mpp * u.size, fore = (f.w - f.fx) * k, aft = f.fx * k, [l, r] = u.face > 0 ? [aft, fore] : [fore, aft];
      const { rig, left, LW } = camera.view, at = (x) => ((x - rig.cx) * u.d) / rig.F, lo = at(left + margin) + l - u.X, hi = at(left + LW - margin) - r - u.X;
      return lo > hi ? 0 : Math.max(lo, Math.min(hi, 0));
    },
    removeUnit(id) { for (const w of worn.get(id)?.values() ?? []) w.sp?.remove(); worn.delete(id); units.delete(id); },
    setFraming(fn) { frameOf = fn; },
    set onFrame(fn) { onFrame = fn; },
    // 停顿帧：按住整条时间轴；slowmo：放慢
    hitStop(dur) { freeze = Math.max(freeze, ms(dur)); },
    slowmo(k, dur) { slow = k; const back = ms(dur); setTimeout(() => { slow = 1; }, back); },
    // 身体某处的位置：基准像素（不含镜头），给特效与飘字
    pt(id, part = 'chest') {
      const u = units.get(id);
      if (!u) return { x: 0, y: 0 };
      const k = part === 'feet' ? 0 : part === 'head' ? 0.95 : 0.55;
      return camera.toBase(project(camera.view.rig, u.X + u.ox, u.d, u.z + u.stand * u.size * k));
    },
    // 头顶与脚下在屏幕上的位置（算上镜头）：气泡挂在这里。伏着、弯着的，头就到那张图的上缘
    crown(id) {
      const u = units.get(id);
      if (!u) return null;
      const top = u.frame ? Math.min(u.stand * 0.97, u.frame.fy * u.frame.mpp) : u.stand;
      const a = camera.toCss(project(camera.view.rig, u.X + u.ox, u.d, u.z + top * u.size, camera.cam.dolly)), b = camera.toCss(project(camera.view.rig, u.X + u.ox, u.d, 0, camera.cam.dolly));
      return { x: a.x, y: a.y, bottom: b.y, cy: (a.y + b.y) / 2, feet: u.z > 0.3 ? camera.toCss(project(camera.view.rig, u.X + u.ox, u.d, u.z, camera.cam.dolly)).y : b.y }; // 浮在半空的，脚不在地上
    },
    get stirring() { return tweens.size > 0 || freeze > 0; },
    // 握柄处现在在哪、柄指向哪：跟着身子的转角、倾斜、缩放一起算，扇叶每帧接上去
    grip(id) {
      const u = units.get(id), f = u?.frame, g = f?.grip;
      if (!g) return null;
      const k = f.mpp * u.size, y = (f.fy - g.y) * k * u.sy, x = (g.x - f.fx) * k * u.sx + u.lean * y, c = Math.cos(u.rot), s = Math.sin(u.rot);
      return { X: u.X + u.ox + (c * x + s * y) * u.face, z: u.z - s * x + c * y, tilt: g.tilt + u.rot };
    },
    // 一米在这位所在处是多少 CSS 像素
    scaleAt(id) { const u = units.get(id); return ((camera.view.rig.F / u.hd) * camera.view.k); },
    floorBase() { return camera.toBase({ x: camera.view.rig.cx, y: info[camera.view.tall ? 'tall' : 'wide'].y }).y; },
    destroy() { alive = false; cancelAnimationFrame(raf); for (const tw of tweens) tw.resolve(); tweens.clear(); renderer.destroy(); },
  };
}
