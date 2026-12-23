// 立绘的网格与待机表演：呼吸、重心、转头、步摇与袖口迟一拍的摆、眨眼。纯计算，不碰 WebGL。
// 幅度都压在几个像素以内；头是刚体，脸从不参与形变（眨眼只动上眼睑）。
import { RIGS, POSTURE } from '../story/rigs.js';

export const SW = 800;
export const SH = 1200;
export const MAX_HANG = 9;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);

// 坠子、穿绦与手里的器物同一套登记：绕挂点转
function pivots(rig) {
  const list = rig.hang.map(([ax, ay, tx, ty, hw, fe, on]) => ({ ax, ay, tx, ty, hw, fe, head: on === 'h', prop: false }));
  if (rig.prop) { const [ax, ay, tx, ty, hw, fe] = rig.prop; list.push({ ax, ay, tx, ty, hw, fe, head: false, prop: true }); }
  for (const p of list) p.len = Math.hypot(p.tx - p.ax, p.ty - p.ay);
  return list;
}

function pivotWeight(p, x, y) {
  const ux = (p.tx - p.ax) / p.len;
  const uy = (p.ty - p.ay) / p.len;
  const t = ((x - p.ax) * ux + (y - p.ay) * uy) / p.len;
  const d = Math.abs((x - p.ax) * uy - (y - p.ay) * ux);
  if (t <= 0) return 0;
  const side = 1 - smooth(p.hw, p.hw + p.fe, d);
  const end = 1 - smooth(1.02, 1.02 + Math.max(0.05, (p.fe * 1.6) / p.len), t);
  return side * end * (p.prop ? smooth(0, 0.25, t) : smooth(0, 0.34, t));
}

// 网格线：均匀铺一层，坠子附近再加密，细细一根耳坠也有自己的格子
function lines(max, step, marks) {
  const set = new Set();
  for (let v = 0; v <= max; v += step) set.add(v);
  for (const [a, b, fine] of marks) for (let v = a; v <= b; v += fine) set.add(clamp(Math.round(v), 0, max));
  set.add(max);
  const all = [...set].sort((p, q) => p - q);
  return all.filter((v, i) => i === 0 || v === max || v - all[i - 1] >= 3);
}

// 顶点：x y | 头 起伏 胸 重心 | 四块衣料 | 坠子编号 坠子权重
export const STRIDE = 12;
export function buildMesh(who) {
  const rig = RIGS[who];
  const piv = pivots(rig);
  const xs = lines(SW, 20, piv.filter((p) => !p.prop).map((p) => [Math.min(p.ax, p.tx) - p.hw - p.fe, Math.max(p.ax, p.tx) + p.hw + p.fe, 5]));
  const ys = lines(SH, 16, []);
  const [, , chin, blend] = rig.neck;
  const verts = new Float32Array(xs.length * ys.length * STRIDE);
  let o = 0;
  for (const y of ys) {
    for (const x of xs) {
      let hang = -1;
      let hw = 0;
      piv.forEach((p, i) => { const w = pivotWeight(p, x, y); if (w > hw) { hw = w; hang = i; } });
      let head = 1 - smooth(chin, blend, y);
      if (hang >= 0 && piv[hang].head) head = Math.max(head, hw);
      const cx = (x - rig.axis) / 150;
      const cloth = [0, 0, 0, 0];
      rig.cloth.forEach(([px, py, rx, ry, amp], i) => {
        const out = Math.sign(px - rig.axis) === Math.sign(x - px);
        const dx = ((x - px) / rx) * (out ? 0.3 : 1);
        const d = dx * dx + ((y - py) / ry) ** 2;
        if (d < 1) cloth[i] = (1 - d) ** 1.4 * (amp / 10);
      });
      verts.set([
        x, y,
        head, 1 - smooth(430, 820, y), clamp(cx, -1.4, 1.4) * Math.exp(-(((y - 480) / 130) ** 2)), 1 - y / 1290,
        ...cloth,
        hang < 0 ? 0 : hang, hw,
      ], o);
      o += STRIDE;
    }
  }
  const nx = xs.length;
  const ny = ys.length;
  const index = new Uint16Array((nx - 1) * (ny - 1) * 6);
  let k = 0;
  for (let j = 0; j < ny - 1; j += 1) {
    for (let i = 0; i < nx - 1; i += 1) {
      const a = j * nx + i;
      index.set([a, a + 1, a + nx, a + 1, a + nx + 1, a + nx], k);
      k += 6;
    }
  }
  return { verts, index };
}

const spring = (s, target, w, z, dt) => {
  s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt;
  s.x += s.v * dt;
};
const S = (x = 0) => ({ x, v: 0 });

export class Puppet {
  constructor(who) {
    this.who = who;
    this.rig = RIGS[who];
    this.piv = pivots(this.rig);
    this.t = rand(0, 60);
    this.seed = rand(0, 100);
    this.phase = Math.random();
    this.breath = 0;
    this.lag = 0; // 头比肩慢半拍地被呼吸托起
    this.rot = S();
    this.hx = S();
    this.hy = S();
    this.lean = S();
    this.jolt = S();
    this.want = { rot: 0, hx: 0, hy: 0, lean: 0 };
    this.nextLook = rand(0.6, 2.4);
    this.nextLean = rand(0.5, 4);
    this.cloth = this.rig.cloth.map(() => S());
    this.swing = this.piv.map((p) => ({ ...S(), anchor: p.ax, vel: 0, w: p.prop ? 3 : clamp(Math.sqrt(4200 / p.len), 3.2, 8) }));
    this.blink = 0;
    this.blinkAt = rand(0.8, 3.5);
    this.blinkT = -1;
    this.talk = 0; // 还要说多少秒
    this.energy = 0; // 开口的劲头，0…1
    this.turn = 0; // 听的人朝说话人偏一点：-1 左 … 1 右
    this.expr = 'neutral';
    this.pose = '';
    this.speaking = false;
    this.hangOut = new Float32Array(MAX_HANG * 4);
    this.clothOut = new Float32Array(8);
    this.head = new Float32Array(4);
    this.body = new Float32Array(4);
  }

  // 换了神情：眨一下眼，差分在眼睛合上的那一刻换
  setExpr(expr) {
    this.expr = expr;
    if (this.blinkT < 0) this.blinkT = 0;
    if (expr === 'surprised') { this.jolt.v = -150; this.rot.v -= 7; }
    if (expr === 'angry') this.hy.v += 26;
  }

  // 开口：点一下头、吸一口气，随后跟着字数说上一阵
  say(seconds) {
    this.talk = seconds;
    this.rot.v += rand(4, 7) * (Math.random() < 0.5 ? -1 : 1);
    this.hy.v += rand(16, 26);
    this.nextLook = rand(0.3, 0.8);
  }

  step(dt, breeze) {
    // 大步长拆开积分，掉帧也不抖
    const n = Math.max(1, Math.ceil(dt / 0.0125));
    for (let i = 0; i < n; i += 1) this.tick(dt / n, breeze);
    this.write();
  }

  tick(dt, breeze) {
    this.t += dt;
    this.talk = Math.max(0, this.talk - dt);
    const talking = this.speaking && this.talk > 0;
    this.energy += ((talking ? 1 : 0) - this.energy) * Math.min(1, dt * 4);
    const e = this.energy;
    const [pr, py, rate, depth] = POSTURE[this.expr] ?? POSTURE.neutral;

    // 呼吸：吸得快、吐得慢；说话时浅而快，听着时慢
    this.phase = (this.phase + (dt / (this.speaking ? 3.7 - e * 0.7 : 4.5)) * rate) % 1;
    const p = this.phase;
    const wave = p < 0.4 ? 0.5 - 0.5 * Math.cos((p / 0.4) * Math.PI) : 0.5 + 0.5 * Math.cos(((p - 0.4) / 0.6) * Math.PI);
    this.breath = wave * depth * (this.speaking ? 1.08 : 0.94);
    this.lag += (this.breath - this.lag) * Math.min(1, dt * 3.2);

    // 头：隔几秒换一个极小的朝向；说话的人换得勤、幅度大，听的人偏向说话的那一侧
    this.nextLook -= dt;
    if (this.nextLook <= 0) {
      const amp = this.speaking ? 0.75 + e * 0.8 : 0.5;
      this.want.rot = rand(-1, 1) * amp;
      this.want.hx = rand(-2.6, 2.6) * amp;
      this.want.hy = rand(-1.6, 1.8) * amp;
      this.nextLook = talking ? rand(0.55, 1.4) : rand(2.6, 6);
      if (talking && Math.random() < 0.5) this.hy.v += rand(10, 20);
    }
    const drift = Math.sin(this.t * 0.61 + this.seed) * 0.16 + Math.sin(this.t * 0.37 + this.seed * 2) * 0.12;
    const w = 2.3 + e * 1.8;
    spring(this.rot, this.want.rot + pr + this.turn * 1.1 + drift, w, 0.8, dt);
    spring(this.hx, this.want.hx + this.turn * 3 + drift * 3, w, 0.85, dt);
    spring(this.hy, this.want.hy + py, w * 1.2, 0.8, dt);

    // 重心：过一阵从一条腿换到另一条腿
    this.nextLean -= dt;
    if (this.nextLean <= 0) { this.want.lean = (this.want.lean > 0 ? -1 : 1) * rand(0.35, 1); this.nextLean = rand(5, 10); }
    spring(this.lean, this.want.lean * 6 + this.turn * 1.5, 1.15, 0.9, dt);
    spring(this.jolt, 0, 13, 0.75, dt);

    // 衣料：跟着身子走，慢一拍，再加一点风
    this.cloth.forEach((c, i) => {
      const puff = Math.sin(this.t * 0.83 + this.seed + i * 1.7) * 0.5 + Math.sin(this.t * 1.31 + i * 2.9) * 0.3;
      spring(c, -this.lean.v * 1.5 + puff * 2.6 * breeze + this.jolt.v * 0.02, 2.4, 0.3, dt);
    });

    // 坠子：挂点一动，它落在后头；头歪了它仍旧垂直向下
    const rotRad = (this.rot.x * Math.PI) / 180;
    this.piv.forEach((pv, i) => {
      const s = this.swing[i];
      const lever = pv.head ? (this.rig.neck[1] - pv.ay) * rotRad + this.hx.x : 0;
      const at = lever + this.lean.x * (1 - pv.ay / 1290);
      const vel = (at - s.anchor) / dt;
      const acc = clamp((vel - s.vel) || 0, -90, 90);
      if (s.ready) s.v += (acc / pv.len) * 0.9;
      s.ready = true;
      s.anchor = at;
      s.vel = vel;
      const air = (Math.sin(this.t * 1.7 + i * 2.1 + this.seed) + Math.sin(this.t * 0.9 + i)) * 0.006 * breeze;
      const rest = pv.prop ? Math.sin(this.t * 0.9 + this.seed) * 0.014 + e * Math.sin(this.t * 2.2) * 0.01 : (pv.head ? -rotRad * 0.9 : 0) + air;
      spring(s, rest, s.w, pv.prop ? 0.6 : 0.13, dt);
      s.x = clamp(s.x, -0.16, 0.16);
    });

    // 眨眼：合 70 毫秒、停 45、睁 130，偶尔连眨两下
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const b = this.blinkT;
      this.blink = b < 0.07 ? smooth(0, 0.07, b) : b < 0.115 ? 1 : 1 - smooth(0.115, 0.245, b);
      if (b > 0.245) { this.blinkT = -1; this.blink = 0; this.blinkAt = Math.random() < 0.14 ? 0.12 : rand(...(this.speaking ? [1.8, 4.6] : [2.6, 6.4])); }
    } else {
      this.blinkAt -= dt;
      if (this.blinkAt <= 0) this.blinkT = 0;
    }
  }

  // 手里的器物只在拿着它的那套立绘里转（rig.propPose）
  held() { return !this.rig.propPose || this.rig.propPose === this.pose; }

  // 差分交换的进度：眼睛合上时换过去
  write() {
    const rot = (this.rot.x * Math.PI) / 180;
    this.head.set([rot, this.hx.x, this.hy.x + this.jolt.x * 0.5 - this.lag * 3.4, 0]);
    this.body.set([-this.breath * 3.6 + this.jolt.x * 0.35, this.breath * 2.1, this.lean.x, this.t]);
    this.cloth.forEach((c, i) => { this.clothOut[i * 2] = c.x; this.clothOut[i * 2 + 1] = Math.abs(c.x) * -0.12; });
    this.piv.forEach((p, i) => { this.hangOut.set([p.ax, p.ay, p.prop && !this.held() ? 0 : this.swing[i].x, p.prop ? 0 : 1], i * 4); });
  }
}
