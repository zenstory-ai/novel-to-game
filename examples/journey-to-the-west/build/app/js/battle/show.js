// 战斗演出：出招、受击、倒下、现形、化虫、三扇。只编排舞台、镜头与特效，不读规则、不改数值。
// 每段都按「蓄势 → 出手 → 停顿 → 收势」走；画师的姿势图到了就用图，没到就用变形顶上。

import { wait, ms } from '../core/dom.js';
import { ground, project } from '../data/stages.js';
import { audio } from '../core/audio.js';
import { settings } from '../core/store.js';

const sign = (n) => (n < 0 ? -1 : 1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 法术飞出去也用彩绘贴图：火舌朝后拖，水贴地推浪，金光带云，妖风卷着人。
// from/to 是贴图里取的几格，飞一趟走一遍；lead 是贴图里朝前的方向：'root' 指根部在前，'left' 指画里本就朝左
export const FLY = {
  fire: { sheet: 'fire', from: 2, to: 6, h: 2, lead: 'root', arc: 0.34, bright: 1.35, trail: ['#fff0a0', '#ff8a3c', '#d93a1c'] },
  water: { sheet: 'water', from: 2, to: 6, h: 2.1, lead: 'left', ground: true, trail: ['#e2f6ff', '#8fd0d8', '#fff'] },
  ice: { sheet: 'water', from: 2, to: 5, h: 1.5, lead: 'left', ground: true, trail: ['#fff', '#cfeaf5', '#8fd0d8'] },
  gold: { sheet: 'gold', from: 1, to: 6, h: 2.2, lead: null, arc: 0.1, bright: 1.6, trail: ['#fff4b8', '#f2c94c'] },
  silk: { sheet: 'wind', from: 4, to: 8, h: 1.6, lead: 'left', arc: 0.26, tint: [0.93, 0.88, 1], trail: ['#fff', '#e8d8ff', '#bfa6ff'] },
  charm: { sheet: 'wind', from: 4, to: 8, h: 1.7, lead: 'left', arc: 0.3, tint: [1, 0.72, 0.86], trail: ['#ffd0ea', '#ff8cc6', '#fff'] },
};
// 一扇吹出五万里：扇子在罗刹女手里，哪怕她先被打倒，也是她来扇，轮不到替她记账的侍婢
export const fanHolder = (state, actorId) => state.units.find((u) => u.side === 'enemy' && u.key === 'luosha') ?? state.units.find((u) => u.id === actorId);

export const LOOK = { fire: 'fire', firewave: 'fire', wave: 'water', ice: 'ice', gaze: 'gold', silk: 'silk', charm: 'charm' };

export function createShow({ stage, fx, quake }) {
  const { env, camera } = stage;
  const U = (id) => stage.unit(id);
  const calm = !stage.motion;
  const punch = (a = 0.05, dur = 260) => { if (calm || !settings.shake) return; env.punch = a; stage.tween(env, { punch: 0 }, dur, 'out'); };
  const base = (p) => camera.toBase(p);

  // ---------- 灯光焦点 ----------
  function spotlight(ids, dim = 0.4, dur = 240) {
    const us = ids.map(U).filter(Boolean);
    for (const u of stage.units.values()) u.lit = !ids.length || ids.includes(u.id);
    if (us.length) {
      const ps = us.map((u) => project(camera.view.rig, u.X, u.d, 0));
      const x = ps.reduce((n, p) => n + p.x, 0) / ps.length, y = ps.reduce((n, p) => n + p.y, 0) / ps.length;
      const sc = camera.view.tall ? 0.52 : 1;
      stage.tween(stage.spot, { x, y: y - 40 * sc, rx: 230 * sc * (1 + (us.length - 1) * 0.35), ry: 210 * sc }, dur, 'out');
    }
    return stage.tween(env, { dim }, dur, 'sine');
  }
  const lightsUp = (dur = 260) => { for (const u of stage.units.values()) u.lit = true; return stage.tween(env, { dim: 0 }, dur, 'sine'); };

  // ---------- 归位 ----------
  function rest(id, dur = 220) {
    const u = U(id);
    if (!u) return Promise.resolve();
    stage.pose(id, 'idle');
    u.ghosts = [];
    return stage.tween(u, { X: u.hx, d: u.hd, ox: 0, z: u.fly ? 0.12 : 0, sx: 1, sy: 1, rot: 0, lean: 0, smear: 0, bright: 1 }, dur, 'out');
  }

  // ---------- 入场 ----------
  async function enter(id, delay, heavy = false) {
    const u = U(id), dir = u.side === 'enemy' ? -1 : 1;
    if (calm) { u.alpha = 0; await stage.tween(u, { alpha: 1 }, 260, 'out', { delay }); return; }
    Object.assign(u, { alpha: 0, X: u.hx + dir * 1.7, z: heavy ? 5 : 3.1, rot: heavy ? 0 : -0.35, sy: 1.12, sx: 0.92, smear: 0.6, smearX: 0, smearY: -0.1 });
    await stage.tween(u, { alpha: 1 }, 60, 'lin', { delay });
    await stage.tween(u, { X: u.hx, z: u.fly ? 0.12 : 0, rot: 0 }, heavy ? 300 : 250, 'in2');
    u.smear = 0;
    land(id, heavy);
    await stage.tween(u, { sy: 0.84, sx: 1.12 }, 70, 'out');
    await stage.tween(u, { sy: 1, sx: 1 }, 190, 'back');
  }
  function land(id, heavy = false) {
    const p = stage.pt(id, 'feet');
    fx.dust(p.x, p.y, { count: heavy ? 26 : 12, spread: heavy ? 1.9 : camera.view.tall ? 0.6 : 1 });
    audio.sfx(heavy ? 'heavy' : 'thud', { volume: heavy ? 0.7 : 0.35 });
    if (heavy) quake(7);
  }

  // ---------- 近身 ----------
  // to：目标 id，或 { X, d, half } 这样的一处空地
  async function lunge(id, to, onImpact, { heavy = false, big = false, kill = false, area = false } = {}) {
    const u = U(id), t = typeof to === 'string' ? U(to) : to;
    if (!u || !t) { onImpact(); return; }
    if (calm) { stage.pose(id, 'strike'); await stage.tween(u, { ox: sign(t.X - u.X) * 0.25 }, 140); onImpact(); await wait(140); await rest(id, 160); return; }
    // 竖屏里对手可能在身后：转过身去打，别背对着人抡
    const face = u.face, gap = t.X - u.X, dir = Math.abs(gap) < 0.8 ? face : sign(gap), foe = typeof to === 'string' && t.face === dir ? t : null;
    const turnBack = () => { u.face = face; if (foe && foe.pose !== 'down') foe.face = dir; };
    u.face = dir;
    const art = stage.hasPose(id, 'windup') ? 0.3 : 1, reach = stage.reach(id);
    // 有出手图时按兵器长短站位：棒头正好落在对方身上
    const stand = reach ? Math.max(0.9, reach * 0.86 + (t.half ?? 0.6) * 0.25) : (t.half ?? 0.6) * 0.72 + u.half * u.size * 0.72 + 0.3;
    let gx = t.X - dir * stand; const gd = t.d - (area ? 0 : 0.12);
    if (camera.view.tall) { const p = project(camera.view.rig, gx, gd, 0), x = clamp(p.x, u.stand > 2.4 ? 120 : 70, u.stand > 2.4 ? 270 : 320); if (x !== p.x) gx = ground(camera.view.rig, x, p.y).X; } // 窄屏里大块头别冲出画外
    const cine = big || heavy || kill;
    // 蓄势：往后坐，压低
    stage.pose(id, 'windup');
    if (cine) { stage.focus([id], heavy ? 1.42 : 1.3, heavy ? 420 : 210, { ease: 'out' }); }
    await stage.tween(u, { X: u.X - dir * (heavy ? 0.5 : 0.24), sy: 1 - 0.1 * art, sx: 1 + 0.07 * art, rot: -(heavy ? 0.16 : 0.12) * art, lean: -0.06 * art }, heavy ? 360 : cine ? 210 : 120, 'out');
    if (cine) await wait(heavy ? 160 : 60);
    const p0 = stage.pt(id, 'feet'); fx.dust(p0.x, p0.y, { count: heavy ? 20 : 8, spread: camera.view.tall ? 0.6 : 1 });
    // 冲：拖影与残影
    const track = [];
    u.smear = heavy || u.stand > 2.4 ? 0.45 : 0.8; u.smearX = 0.16; u.smearY = 0.02;
    const go = heavy ? 200 : 135;
    if (cine && typeof to === 'string') stage.focus([{ X: camera.view.tall ? (t.X + gx * 1.6) / 2.6 : (t.X * 2 + gx) / 3, d: t.d, stand: Math.max(t.stand, u.stand * 0.8) }], heavy ? (camera.view.tall ? 1.1 : 1.24) : camera.view.tall ? 1.22 : 1.34, go + 60, { ease: 'out' }); else if (cine) stage.wide(go + 80, 'out');
    let lastMark = 0;
    const hopIn = !stage.hasPose(id, 'strike') && !u.fly; // 没有出手图的走一道跃弧，免得站着滑过去
    stage.dropRing('active', 120);
    await stage.tween(u, { X: gx, d: gd, rot: 0.2 * art, sy: 1.02, sx: 1.05, lean: 0.12 * art }, go, 'in2', { step: (e, k) => {
      if (hopIn) u.z = Math.sin(k * Math.PI) * 0.5;
      if (k - lastMark > 0.2) { lastMark = k; track.push({ X: u.X, d: u.d + 0.01, z: u.z, a: 0.34 }); if (track.length > 4) track.shift(); u.ghosts = track; }
    } });
    // 出手：姿势一换就停住
    stage.pose(id, 'strike');
    u.smear = 0; Object.assign(u, { sx: 1.1, sy: 0.95, rot: 0.24 * art });
    if (foe) foe.face = -dir;
    stage.hitStop(heavy ? 190 : cine ? 130 : 70);
    if (cine) punch(heavy ? 0.12 : 0.07);
    onImpact();
    for (const g of track) stage.tween(g, { a: 0 }, 130);
    await stage.tween(u, { sx: 1.02, sy: 1, rot: 0.14 * art, X: gx + dir * 0.12 }, heavy ? 240 : 120, 'out');
    await wait(kill ? 220 : cine ? 140 : 50);
    // 收势：收回兵器，屈身一跃退回，落地才站直
    u.ghosts = [];
    const crouch = stage.hasPose(id, 'windup');
    stage.pose(id, crouch ? 'windup' : 'idle');
    if (cine) stage.wide(420);
    const away = Math.abs(u.X - u.hx), hop = away > 1 ? (u.stand > 2.4 ? 0.22 : Math.min(0.42, 0.16 + away * 0.05)) : 0.08, T = heavy ? 360 : 250;
    Object.assign(u, { sx: 1.04, sy: 0.94 });
    await Promise.all([
      stage.tween(u, { X: u.hx, d: u.hd, rot: crouch ? 0.05 : 0, lean: 0, sx: 1, sy: 1 }, T, 'sine'),
      stage.tween(u, { z: hop }, T * 0.45, 'out').then(() => stage.tween(u, { z: u.fly ? 0.12 : 0 }, T * 0.55, 'in2')),
    ]);
    const p1 = stage.pt(id, 'feet'); fx.dust(p1.x, p1.y, { count: heavy ? 14 : 6, spread: camera.view.tall ? 0.5 : 0.8 });
    if (crouch) await stage.tween(u, { sy: 0.93, sx: 1.03, rot: 0 }, 60, 'out');
    turnBack();
    stage.pose(id, 'idle');
    Object.assign(u, { sy: 0.95, sx: 1.02, rot: 0 });
    stage.tween(u, { sy: 1, sx: 1 }, 170, 'back');
  }

  // ---------- 施法 ----------
  async function cast(id, col, { big = false, fan = false } = {}) {
    const u = U(id);
    if (!u) return;
    // 罗刹女的施法图是举扇，别的法术不举扇
    const pose = stage.hasPose(id, 'cast') && (fan || u.art !== 'luosha') ? 'cast' : 'windup', art = stage.hasPose(id, pose) ? 0.3 : 1;
    stage.pose(id, pose);
    const r = stage.ring(`cast-${id}`, id, { kind: 4, a: 0, c1: col[0], c2: col[1] });
    stage.tween(r, { a: 1 }, 160);
    if (big) stage.focus([id], 1.34, 260, { ease: 'out' });
    if (!calm) {
      await stage.tween(u, { z: 0.16, sy: 1 + 0.045 * art, rot: -0.07 * art, bright: 1.12 }, big ? 300 : 190, 'out');
      if (big) await wait(140);
      if (pose !== 'cast') stage.pose(id, 'strike');
      stage.tween(u, { z: 0, ox: pose === 'cast' ? u.face * 0.16 : 0, sy: 1 - 0.04 * art, rot: 0.12 * art, sx: 1 + 0.04 * art, bright: 1.05 }, 90, 'in2');
      await wait(80);
      if (big) stage.wide(280, 'out');
    } else await wait(180);
    stage.dropRing(`cast-${id}`, 420);
    setTimeout(() => { if (U(id) === u) rest(id, 260); }, ms(230));
  }

  // ---------- 弹道 ----------
  // 贴图还没到时返回 null，由粒子弹道顶上
  function missile(id, targetId, kind, { dur = 330, size = 1 } = {}) {
    const u = U(id), t = U(targetId), f = FLY[LOOK[kind]];
    if (!u || !t || !f || !stage.hasSheet(f.sheet)) return null;
    const rig = camera.view.rig, a = { X: u.X + u.ox + u.face * 0.5, d: u.d - 0.1, z: f.ground ? 0 : u.stand * 0.6 }, b = { X: t.X + t.ox, d: t.d - 0.3, z: f.ground ? 0 : t.stand * 0.5 };
    const at = (k) => ({ X: a.X + (b.X - a.X) * k, d: a.d + (b.d - a.d) * k, z: a.z + (b.z - a.z) * k + Math.sin(k * Math.PI) * (f.arc ?? 0) });
    const scr = (k) => { const p = at(k); return project(rig, p.X, p.d, p.z); };
    const dir = sign(b.X - a.X), sp = stage.sprite(f.sheet, { ...at(0), h: f.h * size, face: f.lead === 'left' ? -dir : dir, size: 0.45, stand: f.h * size });
    if (f.tint) { sp.flash = f.tint; sp.flashA = 0.42; }
    sp.bright = f.bright ?? 1.12;
    const span = f.to - f.from, n = 12, hue = f.trail; let mark = 0;
    return stage.tween(sp, { size: 1 }, dur, 'lin', { step: (e, k) => {
      Object.assign(sp, at(k));
      sp.size = 0.45 + 0.55 * Math.min(1, k * 2.4);
      sp.seek((f.from + Math.min(span - 0.01, k * span)) / n);
      if (!f.ground && f.lead) {
        const p = scr(Math.max(0, k - 0.04)), q = scr(Math.min(1, k + 0.04)), vx = q.x - p.x, vy = q.y - p.y;
        sp.rot = f.lead === 'root' ? Math.atan2(-vx * dir, vy) : Math.atan2(vy, Math.abs(vx)) * -1;
      }
      if (k - mark > 0.09) { mark = k; const c = at(k), q = base(project(rig, c.X, c.d, c.z + (f.ground ? 0.5 : 0))); fx.trail(q.x, q.y, hue, 2, 0.8); }
    } }).then(sp.remove);
  }
  // 一道浪推过整排对手
  function surge(id, targetIds, { dur = 520 } = {}) {
    const u = U(id), ts = targetIds.map(U).filter(Boolean);
    if (!u || !ts.length || !stage.hasSheet('water')) return null;
    const dir = sign(ts[0].hx - u.hx), far = dir < 0 ? Math.min(...ts.map((t) => t.hx)) - 0.6 : Math.max(...ts.map((t) => t.hx)) + 0.6, near = Math.min(...ts.map((t) => t.hd)), back = Math.max(...ts.map((t) => t.hd));
    return Promise.all([[near - 0.25, 2.9, 0], [(near + back) / 2, 2.4, 0.5]].map(([d, h, late]) => {
      const x0 = u.X + dir * (0.7 - late), sp = stage.sprite('water', { X: x0, d: u.d, z: 0, h, face: -dir, stand: h, size: 0.5 });
      let mark = 0;
      return stage.tween(sp, {}, dur, 'lin', { step: (e, k) => {
        sp.X = x0 + (far - x0) * k; sp.d = u.d + (d - u.d) * Math.min(1, k * 1.8); sp.size = 0.5 + 0.5 * Math.min(1, k * 2.2); sp.alpha = 1 - Math.max(0, k - 0.86) / 0.14;
        sp.seek((1 + Math.min(6.9, k * 7)) / 12);
        if (k - mark > 0.08) { mark = k; const q = base(project(camera.view.rig, sp.X + dir * 0.6, sp.d, h * 0.45)); fx.trail(q.x, q.y, ['#fff', '#cfeaf5', '#8fd0d8'], 3); }
      } }).then(sp.remove);
    }));
  }

  // ---------- 受击 ----------
  function hit(id, power = 1, dir = 1, { flash = [1, 0.96, 0.86] } = {}) {
    const u = U(id);
    if (!u) return;
    const art = stage.hasPose(id, 'hit') ? 0.35 : 1, back = -u.face * dir;
    stage.pose(id, 'hit');
    u.flash = flash; u.flashA = 0.82;
    stage.tween(u, { flashA: 0 }, 170, 'out');
    if (calm) { setTimeout(() => { if (!u.dying) stage.pose(id, 'idle'); }, ms(240)); return; }
    const w = u.stand > 2.4 ? 0.5 : 1;
    u.smear = 0;
    stage.tween(u, { ox: back * u.face * u.face * 0.34 * power * w, rot: -0.17 * power * art * w, sy: 0.96, sx: 1.04 }, 70, 'out')
      .then(() => stage.tween(u, { ox: back * 0.26 * power * w, rot: -0.1 * power * art * w }, 90, 'out'))
      .then(() => { if (u.dying) return null; if (u.pose === 'hit') stage.pose(id, 'idle'); return stage.tween(u, { ox: 0, rot: 0, sy: 1, sx: 1 }, 220, 'io'); });
  }
  function dodge(id) {
    const u = U(id);
    if (!u) return;
    const back = -u.face;
    if (calm) return;
    u.ghosts = [{ X: u.X, d: u.d + 0.01, z: 0, a: 0.4 }]; stage.tween(u.ghosts[0], { a: 0 }, 260);
    stage.tween(u, { ox: back * 0.62, lean: -0.14, z: 0.12 }, 110, 'out').then(() => stage.tween(u, { ox: 0, lean: 0, z: 0 }, 230, 'io')).then(() => { u.ghosts = []; });
  }

  // ---------- 倒下 ----------
  async function fall(id, kind, { push = true } = {}) { // ally 倒地留在原处；yield 首领跪伏；mob 化墨散去
    const u = U(id);
    if (!u) return;
    u.dying = false; u.fallen = true;
    const down = stage.hasPose(id, 'down');
    if (kind === 'mob') {
      stage.pose(id, down ? 'down' : 'hit');
      if (push && !calm) stage.focus([id], camera.view.tall ? 1.14 : 1.26, 200, { ease: 'out', lift: 0.45 });
      const p = stage.pt(id); fx.smoke(p.x, p.y, { count: 12, color: '#4a3d38' });
      stage.tween(u, { rot: down ? 0 : -0.35, ox: -u.face * 0.35, sy: down ? 1 : 0.94 }, 260, 'out');
      await wait(110);
      await stage.tween(u, { dissolve: 1 }, 460, 'lin');
      u.alpha = 0;
      if (push && !calm) stage.wide(300);
      return;
    }
    stage.pose(id, down ? 'down' : 'hit');
    if (kind === 'yield') {
      if (!calm) stage.focus([id], 1.32, 320, { ease: 'out', lift: 0.4 });
      if (down) await stage.tween(u, { sy: 1, sx: 1, rot: 0, ox: stage.inset(id, camera.view.tall ? 8 : 130) }, 260, 'out');
      else {
        await stage.tween(u, { rot: -0.1, sy: 0.97 }, 200, 'out');
        await stage.tween(u, { rot: 0.16, sy: 0.8, sx: 1.08, ox: u.face * 0.14 }, 330, 'in2');
      }
      land(id, u.stand > 2.4);
      await Promise.all([stage.tween(u, { gray: 0.28, bright: 0.94 }, 320), wait(260)]);
      stage.wide(420);
      return;
    }
    if (!calm) stage.focus([id], 1.26, 220, { ease: 'out', lift: 0.35 });
    if (down) await stage.tween(u, { sy: 1, sx: 1, rot: 0, ox: stage.inset(id), z: 0 }, 260, 'out');
    else {
      // 没有倒地那一姿的（赤焰火妖与几身变化）：腿一软，原地趴下去。横过来放的站姿看着像张掉落的纸
      await stage.tween(u, { rot: -0.12, ox: -u.face * 0.2, z: 0.12 }, 140, 'out');
      await stage.tween(u, { rot: 0.1, ox: -u.face * 0.1, z: 0, sy: 0.56, sx: 1.12 }, 260, 'in2');
    }
    const p = stage.pt(id, 'feet'); fx.dust(p.x, p.y, { count: 12, spread: camera.view.tall ? 0.6 : 1 });
    audio.sfx('thud', { volume: 0.5 });
    await stage.tween(u, down ? { gray: 0.5, bright: 0.9 } : { gray: 0.78, bright: 0.72 }, 260);
    if (!calm) stage.wide(340);
  }
  async function rise(id) {
    const u = U(id);
    if (!u) return;
    Object.assign(u, { alpha: 1, dissolve: 0, fallen: false });
    stage.pose(id, 'idle');
    u.flash = [0.8, 1, 0.8]; u.flashA = 0.7; stage.tween(u, { flashA: 0 }, 420);
    await stage.tween(u, { rot: 0, ox: 0, z: 0, sy: 1, sx: 1, gray: 0, bright: 1 }, 380, 'back');
  }

  // ---------- 现形 ----------
  async function phase(id, swap, onRoar) {
    const u = U(id);
    if (u) u.dying = u.fallen = false;
    const p = stage.pt(id);
    u.alpha = 1; u.dissolve = 0;
    if (calm) { swap(); onRoar?.(); stage.pose(id, 'idle'); Object.assign(u, { gray: 0, bright: 1, rot: 0, sy: 1, sx: 1, ox: 0 }); u.flashA = 0.9; await stage.tween(u, { flashA: 0 }, 400); return; }
    // 1 伏地的老牛周身起光，天色沉下来
    if (stage.pose(id, 'down')) { Object.assign(u, { sy: 1.08, rot: 0, ox: 0 }); stage.tween(u, { sy: 1 }, 160, 'out'); land(id, true); await wait(260); }
    spotlight([id], 0.72, 420);
    stage.focus([id], 1.5, 620, { ease: 'io', lift: 0.45 });
    u.glowCol = [1, 0.5, 0.2];
    stage.tween(u, { glow: 2.2, gray: 0 }, 700, 'in2');
    for (let i = 0; i < 4; i += 1) { const g = stage.pt(id, 'feet'); fx.ring(g.x, g.y - 8, { el: '土', r: 90 + i * 34, squash: 0.3 }); quake(2 + i * 1.6); await wait(170); }
    // 2 撑起来：白光、墨烟，换成白牛
    audio.sfx('transform'); audio.sfx('heavy');
    fx.flash('#fff6e2', 0.95); quake(14); punch(0.16, 520);
    u.flash = [1, 0.98, 0.92]; u.flashA = 1; stage.tween(u, { glow: 0 }, 60);
    swap(); stage.pose(id, 'idle');
    fx.smoke(p.x, p.y, { count: 34, color: '#efe6d8' }); fx.smash(p.x, p.y + 40, { el: '土', big: true });
    Object.assign(u, { size: 0.55, sy: 0.8, sx: 1.1, rot: 0, ox: 0, bright: 1, gray: 0 });
    stage.camTo({ ...camera.framing(0, 0), y: camera.home.y - (camera.view.tall ? 10 : 24) }, 520, 'out');
    stage.tween(u, { flashA: 0 }, 620);
    await stage.tween(u, { size: 1.1, sy: 1.06, sx: 1 }, 380, 'out4');
    await stage.tween(u, { size: 1, sy: 1 }, 220, 'io');
    // 3 一声长吼：气浪扫过全场
    stage.tween(u, { rot: -0.09, sy: 1.04 }, 180, 'out').then(() => stage.tween(u, { rot: 0.05, sy: 0.97 }, 120, 'in2')).then(() => stage.tween(u, { rot: 0, sy: 1 }, 300));
    await wait(180);
    audio.sfx('telegraph', { volume: 0.8 });
    onRoar?.();
    gust(1, { c: [1, 0.95, 0.86], a: 0.75, dur: 620, w: 0.5 });
    sway('party', -0.55); quake(9);
    lightsUp(500);
    await wait(420);
  }

  // 示威：低头亮角，前蹄刨两下地，再抬头
  async function menace(id) {
    const u = U(id);
    if (!u || calm || !stage.pose(id, 'windup')) return;
    Object.assign(u, { sy: 1.05, sx: 0.98 }); await stage.tween(u, { sy: 1, sx: 1 }, 200, 'back');
    for (let i = 0; i < 2; i += 1) {
      await wait(260);
      if (u.pose !== 'windup') return;
      const p = stage.pt(id, 'feet'), k = camera.view.k * (camera.view.tall ? 0.6 : 1); fx.dust(p.x + u.face * 70 * k, p.y, { count: 10, spread: camera.view.tall ? 0.5 : 0.9 }); audio.sfx('thud', { volume: 0.4 });
      await stage.tween(u, { ox: -u.face * 0.12, sy: 0.96 }, 110, 'out'); await stage.tween(u, { ox: 0, sy: 1 }, 200, 'io');
    }
    await wait(420);
    if (u.pose === 'windup') { stage.pose(id, 'idle'); Object.assign(u, { sy: 0.95, sx: 1.03 }); stage.tween(u, { sy: 1, sx: 1 }, 260, 'back'); }
  }

  // ---------- 风 ----------
  // dir：1 自左向右，-1 自右向左；a 浓度
  async function gust(dir, { c = [0.93, 1, 0.96], a = 0.9, dur = 720, w = 0.6, onPass = null } = {}) {
    if (calm) { onPass?.(1); return; }
    const g = { x: -0.95, a: 0, dir, c, w };
    stage.gusts.push(g);
    stage.tween(g, { a }, dur * 0.22, 'out');
    await stage.tween(g, { x: 0.75 }, dur, 'sine', { step: (e, k) => onPass?.(k) });
    stage.tween(g, { a: 0, x: 1.15 }, 380, 'out').then(() => stage.gusts.splice(stage.gusts.indexOf(g), 1));
  }
  // 一侧的人被风压得后仰
  function sway(side, power = -0.6, dur = 520, stagger = 60) {
    if (calm) return;
    let i = 0;
    for (const u of [...stage.units.values()].filter((x) => x.side === side && x.alpha > 0.5 && !x.fallen).sort((a, b) => (side === 'enemy' ? b.hx - a.hx : a.hx - b.hx))) {
      stage.tween(u, { gust: power, rot: power * 0.13, ox: Math.sign(power) * u.face * 0.2 }, dur * 0.35, 'out', { delay: i * stagger })
        .then(() => stage.tween(u, { gust: 0, rot: 0, ox: 0 }, dur, 'io'));
      i += 1;
    }
  }

  // ---------- 扇 ----------
  // 悟空与罗刹女有握扇的姿势图：手里一截柄，扇叶单独一层接在柄口，跟着身子转。
  // 旁人扇它时不松兵器，捻诀把扇子悬在头顶，随手势挥出去。
  // 亮扇前先跨到最前面：横屏跨进两位伙伴之间的空当，竖屏跨到中间，扇面才不挡人、不出画
  const fanSpot = (u) => { const v = camera.view; return v.tall ? ground(v.rig, 206, 640) : u.side === 'party' ? ground(v.rig, 868, 612) : { X: u.hx, d: u.hd }; };
  function leafOn(u, key, { grow = 1.5, size = 1, ang = 0, fake = false } = {}) {
    const held = !!stage.grip(u.id), px = 1.72 / 1065, h = (key === 'fan_out' ? 534 : 575) * px * grow;
    const L = { ang, h, held };
    const sp = stage.sprite(key, { h, size, face: u.face, stand: h * 0.8 });
    if (!sp) return L;
    if (fake) { sp.glow = 0.45; sp.glowCol = [1, 0.35, 0.1]; }
    sp.tie = () => {
      const g = held ? stage.grip(u.id) : { X: u.X + u.ox + u.face * (0.1 + 0.5 * Math.sin(Math.max(0, L.ang))), z: u.z + u.stand + 0.16 - 0.5 * Math.max(0, Math.sin(L.ang)), tilt: 0 };
      if (g) Object.assign(sp, { X: g.X, z: g.z, d: u.d + 0.02, rot: g.tilt + L.ang });
    };
    sp.tie();
    L.sp = sp;
    // 扇面中心，给光点用
    L.mid = (k = 0.6) => base(project(camera.view.rig, sp.X + Math.sin(sp.rot) * u.face * h * sp.size * k, sp.d, sp.z + Math.cos(sp.rot) * h * sp.size * k));
    return L;
  }
  // 竖屏里场子窄：挡在前头的同伴（多半是金睛兽）退到边上去，收扇再回来
  const makeRoom = (id) => { if (!camera.view.tall) return; for (const u of stage.units.values()) if (u.id !== id && u.side === 'party' && u.alpha > 0.5 && u.hd < 0.5 + ground(camera.view.rig, 206, 640).d) { const g = ground(camera.view.rig, 372, 566); u.shifted = true; stage.tween(u, { X: g.X, d: g.d }, 260, 'io'); } };
  const closeRanks = () => { for (const u of stage.units.values()) if (u.shifted) { u.shifted = false; stage.tween(u, { X: u.hx, d: u.hd }, 300, 'io'); } };
  // 亮扇：小扇迎风转着长到一丈二，再往后引满
  async function raiseFan(id, { fake = false, grow = 1.55, quick = false } = {}) {
    const u = U(id), lady = u.art === 'luosha';
    if (!quick) spotlight([id], 0.62, 260);
    if (!calm && !quick && u.side === 'party') { makeRoom(id); const g = fanSpot(u); stage.pose(id, 'windup'); stage.tween(u, { z: 0.22 }, 100, 'out').then(() => stage.tween(u, { z: 0 }, 100, 'in2')); await stage.tween(u, { X: g.X, d: g.d }, 210, 'sine'); }
    if (stage.pose(id, 'fanup')) u.still = true; else stage.pose(id, 'cast');
    const ref = lady ? 0 : u.still ? -0.04 : 0;
    const L = leafOn(u, 'fan_up', { grow: u.still ? grow : 1.35, size: calm ? 1 : quick ? 0.5 : 0.1, fake });
    if (calm) { await wait(420); return { L, u, fake, grow, lady }; }
    Object.assign(u, { sy: 0.94, sx: 1.03 }); stage.tween(u, { sy: 1, sx: 1, rot: ref }, 260, 'back');
    const pal = fake ? ['#ffd08a', '#ff8a3c', '#fff2c0'] : ['#ffe9a6', '#f2c94c', '#bfe8a0'];
    if (quick) { if (L.sp) await stage.tween(L.sp, { size: 1 }, 220, 'out'); } else {
      stage.focus([id], camera.view.tall ? 1.26 : 1.22, 420, { ease: 'out', lift: camera.view.tall ? 0.95 : 0.9 });
      audio.sfx('transform', { volume: 0.55 });
      let mark = 0;
      await wait(120);
      if (L.sp) await stage.tween(L.sp, { size: 1 }, 640, 'out', { step: (e, k) => {
        L.sp.sx = Math.cos((1 - (1 - k) ** 2) * Math.PI * 4); // 绕柄两转
        if (k - mark > 0.07) { mark = k; const q = L.mid(1); fx.trail(q.x, q.y, pal, 2, 0.6); }
      } });
      if (L.sp) { L.sp.sx = 1; const q = L.mid(); fx.sparks(q.x, q.y, pal, 22); stage.playSheet(fake ? 'fire' : 'gold', { X: L.sp.X + Math.sin(L.sp.rot) * u.face * L.h * 0.55, d: u.d + 0.06, z: L.sp.z + Math.cos(L.sp.rot) * L.h * 0.5 - (fake ? 0.8 : 0), h: 2.5 }, 520); }
      await wait(160);
    }
    // 往后引：扇面吃住风，身子拧过去
    const back = lady ? -1.25 : u.still ? -0.42 : -0.7, T = quick ? 170 : 330;
    if (L.sp) stage.tween(L.sp, { gust: 0.5 }, T, 'io');
    stage.tween(u, { rot: lady ? -0.07 : -0.09, lean: -0.05, sx: 0.98, ox: -u.face * 0.12 }, T, 'io');
    await stage.tween(L, { ang: back }, T, 'io');
    await wait(quick ? 40 : 140);
    return { L, u, fake, grow, lady };
  }
  async function swingFan(H, { dir, onSwing, quick = false }) {
    const { L, u, fake, grow, lady } = H, sp = L.sp, tall = camera.view.tall;
    if (calm) { onSwing?.(); await wait(200); return; }
    if (!L.held) stage.pose(u.id, 'strike');
    // 抡下来：扇叶带着身子走，身后留一串残影
    stage.tween(u, { rot: lady ? 0.09 : 0.17, lean: lady ? 0.12 : 0.08, sx: 1.04, ox: tall && !quick ? -u.face * 0.62 : u.face * 0.3 }, lady ? 170 : 130, 'in2');
    const ghosts = []; let mark = 0;
    if (sp) { sp.ghosts = ghosts; sp.gust = -1.1; }
    await stage.tween(L, { ang: lady ? 1.15 : L.held ? 1.0 : 1.5 }, lady ? 180 : 130, 'in2', { step: (e, k) => {
      if (sp && k - mark > 0.16) { mark = k; ghosts.push({ X: sp.X, d: sp.d + 0.01, z: sp.z, rot: sp.rot, a: 0.42 }); if (ghosts.length > 5) ghosts.shift(); }
    } });
    // 落扇一换姿势就停住：叶子被风压弯
    const swap = stage.hasPose(u.id, 'fanout') && stage.pose(u.id, 'fanout');
    if (!swap && !L.held) stage.pose(u.id, 'idle'); // 罗刹女一直举着扇，收扇时才换回双剑
    if (swap) Object.assign(u, { rot: 0.05, lean: 0.03 });
    sp?.remove();
    const N = leafOn(u, 'fan_out', { grow: L.held ? grow : 1.35, ang: swap ? -0.4 : L.ang, fake });
    H.L = N;
    if (N.sp) { N.sp.ghosts = ghosts; N.sp.gust = -0.9; for (const g of ghosts) stage.tween(g, { a: 0 }, 190); stage.tween(N.sp, { gust: 0.25 }, 420, 'back'); }
    stage.tween(N, { ang: swap ? 0.1 : lady ? 1.4 : 1.7 }, 130, 'out').then(() => stage.tween(N, { ang: swap ? 0 : lady ? 1.3 : 1.55 }, 420, 'io'));
    stage.hitStop(quick ? 70 : 110); punch(quick ? 0.06 : 0.12, 420); quake(quick ? 5 : 9);
    stage.playSheet(fake ? 'fire' : 'wind', { X: tall && lady ? u.X : u.X + u.face * 2.1, d: tall && lady ? (u.d + Math.min(...[...stage.units.values()].filter((x) => x.side === 'party').map((x) => x.hd))) / 2 : u.d - 0.1, z: fake ? 0 : 1.2, h: fake ? 2.4 : 3.2, face: -dir }, 620);
    onSwing?.();
    stage.tween(u, { rot: 0, lean: 0.02, sx: 1 }, 420, 'io');
    if (quick) return;
    stage.wide(320, 'out');
    lightsUp(260);
  }
  async function putFan({ L, u }) {
    if (L.sp) await stage.tween(L.sp, { size: 0.12, alpha: 0.3 }, 230, 'in2');
    L.sp?.remove();
    u.still = false;
    closeRanks();
    if (!calm) { const p = base(project(camera.view.rig, u.X + u.ox, u.d, u.stand * 0.7)); fx.trail(p.x, p.y, ['#eafff0', '#ffe9a6'], 6); Object.assign(u, { sy: 0.95, sx: 1.03 }); }
    await rest(u.id, 260);
  }

  // 罗刹女阵中的快扇：同一套动作，短引短挥，不推镜
  async function quickFan(id, onSwing) {
    if (!U(id)) { onSwing(); return; }
    const H = await raiseFan(id, { grow: 1.3, quick: true });
    await swingFan(H, { dir: 1, onSwing, quick: true });
    await wait(260);
    putFan(H);
  }

  // 真扇三段与假扇。title() 在广角里亮题字，返回它读完的时刻
  async function fan(id, n, title) {
    const u = U(id), dir = -1;
    const h = await raiseFan(id, { fake: n === 0 });
    audio.sfx(['firefx', 'fan1', 'fan2', 'fan3'][n]);
    let shown;
    const foes = [...stage.units.values()].filter((x) => x.side === 'enemy' && x.alpha > 0.5 && !x.fallen).sort((a, b) => b.hx - a.hx); // 已经伏下的不迎风，不然演完又站起来
    const passFoes = (cb) => { const done = new Set(); return (k) => { for (const f of foes) { const q = project(camera.view.rig, f.hx, f.hd, 0); const at = 1 - (q.x - camera.view.left) / camera.view.LW; if (k > at * 0.8 && !done.has(f.id)) { done.add(f.id); cb(f); } } }; };
    const lean = (f, pow) => { if (calm) return; stage.pose(f.id, 'hit'); stage.tween(f, { gust: -pow, rot: -0.2 * pow, ox: -f.face * 0.34 * pow }, 150, 'out').then(() => stage.tween(f, { gust: -pow * 0.5, rot: -0.12 * pow }, 380, 'sine')).then(() => { if (f.pose === 'hit') stage.pose(f.id, 'idle'); return stage.tween(f, { gust: 0, rot: 0, ox: 0 }, 420, 'io'); }); };

    if (n === 0) { // 假扇：风没出去，火倒卷回来
      await swingFan(h, { dir, onSwing: null });
      await wait(120);
      fx.flash('#ff7a30', 0.4); quake(8);
      stage.tween(env, { blaze: 2.2, fire: 0.8, grade: [1.02, 0.86, 0.78], sat: 1.05 }, 520, 'out');
      stage.setFlames(true, 520);
      for (const f of stage.flames) stage.tween(f, { h: 2.7, lean: 0.12 }, 460, 'out');
      gust(1, { c: [1, 0.66, 0.26], a: 0.95, dur: 760, w: 0.55 });
      fx.drift('ember', 1, 70); setTimeout(() => fx.drift('ember', 1, 50), ms(320));
      sway('party', -0.8, 620);
      const p = stage.pt(id); fx.fire(p.x, p.y, true);
      shown = title();
      await putFan(h);
      await wait(500);
      for (const f of stage.flames) stage.tween(f, { h: 2.3, lean: 0.04 }, 900, 'io');
      stage.tween(env, { blaze: 1, fire: 0.45, grade: [1, 0.94, 0.88], sat: 1 }, 1100, 'io');
      await shown; return;
    }
    if (n === 1) { // 息火：风压着火苗低头，一路熄过去，留下冷灰
      await swingFan(h, { dir, onSwing: () => fx.gale(dir) });
      for (const f of stage.flames) { f.front = 9; stage.tween(f, { lean: -0.28 }, 260, 'out'); stage.tween(f, { front: -9 }, 1150, 'lin'); }
      await gust(dir, { c: [0.86, 0.97, 1], a: 0.95, dur: 760, onPass: passFoes((f) => {
        lean(f, 0.9); const p = stage.pt(f.id); fx.sparks(p.x, p.y, ['#ffb27a', '#8b8f96', '#e9eef0'], 16); fx.smoke(p.x, p.y, { count: 8, color: '#8d9096' }); stage.tween(f, { glow: 0 }, 300);
      }) });
      stage.setFlames(false, 360);
      fx.drift('ash', dir, 60); fx.weather('ash', ms(2600) / 1000 + 0.2);
      stage.tween(env, { fire: 0, blaze: 0, grade: [0.9, 0.97, 1.05], unitGrade: [0.95, 0.99, 1.04], sat: 0.8, hazeA: 0.34, haze: [0.62, 0.66, 0.7] }, 700, 'out');
      shown = title();
      await putFan(h);
      await shown;
      stage.tween(env, { hazeA: 0.14 }, 1600, 'io');
      return;
    }
    stage.setFlames(false, 600);
    if (n === 2) { // 生风：灰雾一扫而空，衣带长扬，风从此不歇
      await swingFan(h, { dir, onSwing: () => { fx.gale(dir); fx.gale(dir); } });
      fx.drift('leaf', dir, 46); fx.drift('ash', dir, 40);
      stage.tween(env, { wind: 1.5, windDir: dir, hazeA: 0, grade: [1.05, 1.06, 1.02], unitGrade: [1.03, 1.04, 1.01], sat: 1.12 }, 520, 'out');
      gust(dir, { a: 0.7, dur: 900, w: 0.8 });
      await wait(160);
      await gust(dir, { a: 1, dur: 640, w: 0.5, onPass: passFoes((f) => lean(f, 1.15)) });
      fx.drift('leaf', dir, 30);
      shown = title();
      await putFan(h);
      await shown;
      stage.tween(env, { wind: 0.5 }, 1400, 'io');
      return;
    }
    // 落雨：云压下来，先是疏雨，继而满场，石地积水照出人影
    await swingFan(h, { dir, onSwing: () => fx.gale(dir) });
    stage.tween(env, { grade: [0.66, 0.77, 0.9], unitGrade: [0.82, 0.9, 1.02], sat: 0.86, wind: 0.9, windDir: dir, hazeA: 0.1, haze: [0.55, 0.66, 0.76] }, 700, 'io');
    await gust(dir, { c: [0.8, 0.93, 1], a: 0.9, dur: 700, onPass: passFoes((f) => lean(f, 0.8)) });
    fx.flash('#dff2ff', 0.5); audio.sfx('waterfx', { volume: 0.7 }); quake(4);
    stage.tween(env, { rain: 1 }, 420, 'out'); stage.tween(env, { wet: 1 }, 1100, 'io');
    shown = title();
    await putFan(h);
    await shown;
    stage.tween(env, { rain: 0.5, wind: 0.35, hazeA: 0.04, grade: [0.8, 0.9, 1.0] }, 1500, 'io');
  }

  // 罗刹女一扇：悟空打着旋被卷上天
  async function blow(bossId, heroId, title) {
    const h = await raiseFan(bossId, { grow: 1.75 });
    audio.sfx('fan2');
    await swingFan(h, { dir: 1, onSwing: () => { fx.gale(1); fx.gale(1); } });
    const hero = U(heroId);
    fx.drift('leaf', 1, 60); fx.flash('#eafff5', 0.45); quake(10);
    stage.tween(env, { wind: 2.2, windDir: 1 }, 200, 'out');
    sway('party', -1, 900, 30);
    gust(1, { a: 1, dur: 820, w: 0.7 });
    if (hero) {
      if (calm) await stage.tween(hero, { alpha: 0 }, 400);
      else {
        stage.pose(heroId, 'hit');
        await stage.tween(hero, { ox: 0.4, rot: -0.3 }, 260, 'out');
        hero.pivot = hero.stand * 0.5; hero.smear = 0.4; hero.smearX = -0.12;
        stage.dropRing('active');
        await stage.tween(hero, { ox: 5.2, z: 6.4, d: hero.hd + 5, rot: -13, size: 0.5 }, 920, 'in2');
        hero.alpha = 0;
      }
    }
    const shown = title();
    await wait(500);
    await putFan(h);
    await shown;
    stage.tween(env, { wind: 0.3 }, 500);
  }

  // ---------- 化虫入腹 ----------
  // kick：里头怎么翻腾由外面定（玩家亲手蹬、顶），给它一套手柄：push(k) 摆到几分、thud(pow) 重重一下
  async function finisher(bugId, bossId, kick, unmask) {
    const bug = U(bugId), boss = U(bossId), tall = camera.view.tall;
    const gold = ['#ffd75e', '#f2b22c', '#ffe9a6'];
    const settle = () => { unmask?.(); stage.pose(bugId, 'idle'); Object.assign(bug, { size: 1, glow: 0, X: bug.hx, d: bug.hd, z: 0, rot: 0, ox: 0, sx: 1, sy: 1 }); };
    if (calm) { bug.alpha = 0; boss.glowCol = [1, 0.75, 0.2]; await stage.tween(boss, { glow: 1.2 }, 400); await kick({ push: () => {}, thud: () => {} }); stage.pose(bossId, 'down'); boss.glow = 0; settle(); bug.alpha = 1; return; }
    spotlight([bugId, bossId], 0.72, 320);
    await stage.focus([bugId], tall ? 1.7 : 1.75, 420, { lift: 0.4 });
    bug.glowCol = [1, 0.82, 0.3]; bug.glow = 0.9;
    await stage.tween(bug, { size: 0.42, z: 1.15 }, 300, 'io');
    // 一点金光绕着弯扑向罗刹女的口。镜头一路跟着它，不推空地
    const x0 = bug.X, d0 = bug.d, x1 = boss.X + boss.face * 0.12, d1 = boss.d - 0.2, z0 = bug.z, z1 = boss.stand * 0.83;
    const c0 = { ...camera.cam }, rig = camera.view.rig, end = project(rig, boss.X, boss.d, boss.stand * 0.72), Z = tall ? 2.5 : 1.7; // 竖屏上人小，凑近些才看得清肚子里的动静
    let mark = 0;
    await stage.tween({ k: 0 }, { k: 1 }, 1000, 'io', { step: (e, k) => {
      const s = Math.sin(e * Math.PI);
      bug.X = x0 + (x1 - x0) * e; bug.ox = 0; bug.d = d0 + (d1 - d0) * e; bug.z = z0 + (z1 - z0) * e + s * 0.4 + Math.sin(e * 15) * 0.12 * (1 - e); bug.size = 0.42 - 0.3 * e; bug.rot = Math.sin(e * 15) * 0.3;
      const at = project(rig, bug.X, bug.d, bug.z + bug.stand * bug.size * 0.55), p = base(at), lead = Math.min(1, e * 1.15);
      const to = camera.clampTo({ x: at.x + (end.x - at.x) * lead * lead, y: at.y + (end.y - at.y) * lead, z: Z - 0.3 * s, dolly: 0, roll: 0 }), m = Math.min(1, k * 5);
      camera.cam.x = c0.x + (to.x - c0.x) * m; camera.cam.y = c0.y + (to.y - c0.y) * m; camera.cam.z = c0.z + (to.z - c0.z) * m; camera.cam.dolly = c0.dolly * (1 - m);
      if (k - mark > 0.02) { mark = k; fx.trail(p.x, p.y, gold, 2, 0.75); }
    } });
    bug.alpha = 0; stage.hitStop(140);
    audio.sfx('ke');
    const p = stage.pt(bossId, 'head'); fx.sparks(p.x, p.y, gold, 14);
    // 腹中翻腾：金光从里头透出来，往下蹬身子就往下沉，往上顶就整个人掂起来
    boss.glowCol = [1, 0.72, 0.2];
    stage.pose(bossId, 'hit');
    const thud = (pow) => {
      quake(3 + pow * 2.4); audio.sfx('thud', { volume: Math.min(0.9, 0.5 + pow * 0.2) });
      boss.glow = 0.7 + pow * 0.5; stage.tween(boss, { glow: 0.3 }, 260);
      const c = stage.pt(bossId); fx.ring(c.x, c.y + 10, { el: '金', r: 60 + pow * 30, squash: 0.8 });
    };
    for (let i = 0; i < 2; i += 1) { thud(i); await stage.tween(boss, { ox: (i % 2 ? 1 : -1) * 0.14, rot: (i % 2 ? 1 : -1) * 0.11 }, 100, 'out'); await stage.tween(boss, { ox: 0, rot: 0.06 }, 130, 'io'); }
    // k 从 0 到 1：前半往下沉，后半往上顶
    const push = (k) => { const dn = Math.min(1, k / 0.42), up = Math.max(0, (k - 0.42) / 0.58), low = dn * (1 - up); Object.assign(boss, { sy: 1 - low * 0.17 + up * 0.06, sx: 1 + low * 0.1 - up * 0.04, z: up * 0.34, ox: Math.sin(k * 26) * 0.05, rot: 0.06 + low * 0.1 - up * 0.2 }); };
    await kick({ push, thud });
    thud(2); stage.hitStop(110);
    stage.wide(460); lightsUp(420);
    // 倒在地上打滚
    stage.tween(boss, { z: 0, sy: 1, sx: 1, rot: 0 }, 200, 'in2').then(() => { stage.pose(bossId, 'down'); quake(4); });
    (async () => { await wait(260); for (let i = 0; i < 4; i += 1) { audio.sfx('thud', { volume: 0.3 }); await stage.tween(boss, { ox: (i % 2 ? -0.3 : 0.3), rot: (i % 2 ? -0.1 : 0.1) }, 230, 'io'); } stage.tween(boss, { ox: 0, rot: 0 }, 200); })();
    await wait(620);
    Object.assign(bug, { size: 0.12, X: boss.X + boss.face * 0.2, d: boss.d - 0.2, z: z1, alpha: 1, glow: 1, rot: 0 });
    await stage.tween(bug, { X: bug.hx, d: bug.hd, size: 0.5 }, 520, 'sine', { step: (e, k) => { bug.z = z1 * (1 - e) + Math.sin(e * Math.PI) * 1.1 + 0.4 * e; const q = stage.pt(bugId); if (k - (mark % 1) > 0.02 || k < 0.02) fx.trail(q.x, q.y, gold, 1, 0.8); } });
    const q = stage.pt(bugId); fx.smoke(q.x, q.y, { count: 18 }); audio.sfx('transform', { volume: 0.6 });
    settle(); Object.assign(bug, { flash: [1, 0.96, 0.8], flashA: 0.9, sy: 0.8, sx: 1.1 });
    stage.tween(bug, { flashA: 0 }, 320); stage.tween(bug, { sy: 1, sx: 1 }, 300, 'back');
    await stage.tween(boss, { glow: 0 }, 300);
  }

  return { menace, rest, enter, land, lunge, cast, missile, surge, hit, dodge, fall, rise, phase, gust, sway, fan, quickFan, blow, finisher, spotlight, lightsUp, punch };
}
