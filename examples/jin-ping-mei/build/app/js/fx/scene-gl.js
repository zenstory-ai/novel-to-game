// 场景画布：一层 WebGL 接管背景、天气、立绘与前景，吃的是 stage.sync 的同一份状态。
// 立绘是会呼吸的网格（fx/puppet.js），按背景登记的光着色（story/scene-light.js）；镜头会推近说话人、收成两人关系镜、甩切与震动；
// 进出 CG 与过场用墨晕或灯火扫过的遮罩，两张画从不互相透过。
// 只画全年龄的背景与立绘：CG 与过场留在网页图层里，本文件不请求也不缓存任何 CG。
// WebGL2 不可用或上下文丢失时由 stage.js 退回原来的 DOM 立绘。
import { BG, spriteSrc } from '../story/registry.js';
import { LIGHT, fgSrc } from '../story/scene-light.js';
import { RIGS, LASH } from '../story/rigs.js';
import { Puppet, buildMesh, STRIDE, SH } from './puppet.js';
import * as GLSL from './scene-shaders.js';
import { toneCanvas, fetchImage } from './tone.js';

const FRAME = 16 / 9;
const MAX_PIXELS = 2.6e6; // 画布像素上限：原画宽 1536，再高也没有新的细节
const SPRITE_CACHE = 10;
const SCENE_CACHE = 12; // 背景与前景；一屏最多三张，换场时新旧各一份
const SLOW = 30; // 毫秒：一秒多的平均帧时超过它就试着降分辨率
const STUCK = 45; // 降到底还慢过它才交回网页图层；30 帧的屏幕（省电模式、低刷新率）是 33 毫秒，照常画
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const toward = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

export class SceneGL {
  static create(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); } catch { /* 下面统一判空 */ }
    if (!gl) return null;
    try { return new SceneGL(canvas, gl); } catch (error) { console.warn('场景画布不可用，退回网页立绘', error); return null; }
  }

  constructor(canvas, gl) {
    this.canvas = canvas;
    this.gl = gl;
    this.time = 40;
    this.calm = false;
    this.covered = false; // 被 CG 或过场整个盖住：不画
    this.dirty = true;
    this.paused = () => false;
    this.watched = () => true; // 画面真的露在外面：只有这时的帧时才算数
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.cam = { x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, w: 3, whip: 0, shake: 0 };
    this.focus = 0;
    this.sprites = new Map();
    this.speaker = null;
    this.weather = null;
    this.dots = [];
    this.air = [];
    this.images = new Map();
    this.tones = {}; // 背景图没到时铺的底色
    this.meshes = new Map();
    this.wipe = null;
    this.bg = null;
    this.old = null;
    this.frames = 0;
    this.quality = 1;
    this.pace = { n: 0, ms: 0, was: 0, from: 1, capped: false };
    this.build();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.retire(); });
    this.loop = this.loop.bind(this);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- 准备 ----------
  build() {
    const { gl } = this;
    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) {
        const { name } = gl.getActiveUniform(p, i);
        u[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, name);
      }
      return { p, u };
    };
    this.pr = {
      bg: program(GLSL.FULL_VS, GLSL.BG_FS), blur: program(GLSL.FULL_VS, GLSL.BLUR_FS), copy: program(GLSL.FULL_VS, GLSL.COPY_FS),
      sprite: program(GLSL.SPRITE_VS, GLSL.SPRITE_FS), fg: program(GLSL.FG_VS, GLSL.FG_FS), dot: program(GLSL.DOT_VS, GLSL.DOT_FS), wipe: program(GLSL.FULL_VS, GLSL.WIPE_FS),
    };
    this.empty = gl.createVertexArray();
    this.blank = this.texture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.noise = this.makeNoise();
    this.targets = [0, 1, 2].map(() => ({ tex: gl.createTexture(), fbo: gl.createFramebuffer(), w: 0, h: 0 }));
    this.dotVao = gl.createVertexArray();
    this.dotBuf = gl.createBuffer();
    this.dotData = new Float32Array(260 * 12);
    gl.bindVertexArray(this.dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dotBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dotData.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i += 1) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
  }

  texture(data, w, h, { mips = false, wrap } = {}) {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (ArrayBuffer.isView(data)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const mode = wrap ?? gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  // 可平铺的分形噪声，四个通道各一份：雾、墨边、花叶的风都读它
  makeNoise() {
    const N = 128;
    const out = new Uint8Array(N * N * 4);
    for (let ch = 0; ch < 4; ch += 1) {
      const acc = new Float32Array(N * N);
      let amp = 1;
      let sum = 0;
      for (let cells = 4; cells <= 64; cells *= 2) {
        const grid = Float32Array.from({ length: cells * cells }, () => Math.random());
        for (let y = 0; y < N; y += 1) {
          for (let x = 0; x < N; x += 1) {
            const gx = (x / N) * cells;
            const gy = (y / N) * cells;
            const x0 = Math.floor(gx);
            const y0 = Math.floor(gy);
            const fx = ease(gx - x0);
            const fy = ease(gy - y0);
            const at = (i, j) => grid[(j % cells) * cells + (i % cells)];
            acc[y * N + x] += amp * lerp(lerp(at(x0, y0), at(x0 + 1, y0), fx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), fx), fy);
          }
        }
        sum += amp;
        amp *= 0.5;
      }
      let lo = Infinity;
      let hi = -Infinity;
      for (const v of acc) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      for (let i = 0; i < acc.length; i += 1) out[i * 4 + ch] = Math.round(((acc[i] - lo) / (hi - lo)) * 255);
    }
    return this.texture(out, N, N, { mips: true, wrap: this.gl.REPEAT });
  }

  // 图片只取一次，没取到会自己再要几回；超出缓存上限时丢掉最久没用、画面上也没在用的
  load(src, { premultiply = false, mips = false } = {}) {
    let rec = this.images.get(src);
    if (rec) { this.images.delete(src); this.images.set(src, rec); return rec; }
    rec = { src, tex: null, w: 0, h: 0, ready: null, used: 0 };
    rec.ready = new Promise((resolve) => {
      const img = new Image();
      const arrived = async () => {
        let pic = img;
        if (premultiply) { try { pic = await createImageBitmap(img, { premultiplyAlpha: 'premultiply' }); } catch { /* 旧浏览器：上传时再预乘 */ } }
        if (this.dead) { resolve(null); return; }
        const { gl } = this;
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply && pic === img);
        rec.tex = this.texture(pic, 0, 0, { mips });
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        rec.w = img.naturalWidth;
        rec.h = img.naturalHeight;
        rec.img = premultiply ? null : img;
        pic.close?.();
        this.dirty = true;
        resolve(rec);
      };
      fetchImage(img, src, (ok) => { if (ok) arrived(); else { this.images.delete(src); resolve(null); } }); // 不记住失败：下次用到再取
    });
    this.images.set(src, rec);
    this.trim();
    return rec;
  }

  // 不丢的话，多玩几条线，二十几张背景会全留在显存里（每张约 6 MB），手机容易因此丢掉画布
  trim() {
    const used = new Set([...this.sprites.values()].flatMap((s) => [s.a, s.b, s.pending]));
    for (const b of [this.bg, this.old]) if (b) for (const r of [b.rec, ...b.fg.map((f) => f.rec)]) used.add(r);
    const idle = [...this.images.values()].filter((r) => r.tex && !used.has(r));
    for (const [sprite, cap] of [[true, SPRITE_CACHE], [false, SCENE_CACHE]]) {
      const kind = idle.filter((r) => r.src.includes('/sprite/') === sprite);
      for (const r of kind.slice(0, Math.max(0, kind.length - cap))) {
        this.gl.deleteTexture(r.tex);
        if (r.sway) this.gl.deleteTexture(r.sway);
        this.images.delete(r.src);
      }
    }
  }

  mesh(who) {
    if (this.meshes.has(who)) return this.meshes.get(who);
    const { gl } = this;
    const { verts, index } = buildMesh(who);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    [[2, 0], [4, 2], [4, 6], [2, 10]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, at * 4); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const mesh = { vao, count: index.length };
    this.meshes.set(who, mesh);
    return mesh;
  }

  // 哪里是花叶：缩成 96×54，按粉与绿的浓度取，糊一层，风只吹这些地方
  swayMap(img, crop) {
    const W = 96;
    const H = 54;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.filter = 'blur(1px)';
    g.drawImage(img, crop[2] * img.naturalWidth, crop[3] * img.naturalHeight, crop[0] * img.naturalWidth, crop[1] * img.naturalHeight, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    const m = new Float32Array(W * H);
    for (let i = 0; i < W * H; i += 1) {
      const [r, gg, b] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
      const pink = Math.min(r, b) - gg;
      const green = gg - Math.max(r * 0.98, b);
      m[i] = clamp(Math.max((pink - 10) / 34, (green - 1) / 16), 0, 1) * (Math.floor(i / W) / H > 0.72 && i % W > 14 ? 0.15 : 1);
    }
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        let s = 0;
        for (let j = -2; j <= 2; j += 1) for (let i = -2; i <= 2; i += 1) s += m[clamp(y + j, 0, H - 1) * W + clamp(x + i, 0, W - 1)];
        out.fill(Math.min(255, (s / 25) * 330), (y * W + x) * 4, (y * W + x) * 4 + 4);
      }
    }
    return this.texture(out, W, H);
  }

  // ---------- 状态 ----------
  // film：背景的待机影像元素（没有就是 null）；talk：这句话大约说几秒；instant：读档、快进，或这一换在遮罩底下，直接就位
  set(state, { speaker = null, instant = false, film = null, talk = 0, calm = false } = {}) {
    this.later = null;
    this.calm = calm;
    this.setBg(state.bg, film, instant || calm || state.bgFx === 'cut');
    const before = this.speaker;
    this.speaker = speaker && state.sprites[speaker] ? speaker : null;
    this.outsider = Boolean(speaker) && !this.speaker;
    for (const [who, s] of this.sprites) if (!state.sprites[who]) { s.leaving = true; if (instant || calm) this.sprites.delete(who); }
    for (const [who, { pos, expr, pose = '' }] of Object.entries(state.sprites)) this.setSprite(who, pos, expr, pose, instant || calm);
    for (const [who, s] of this.sprites) {
      const on = who === this.speaker;
      s.puppet.speaking = on;
      const other = this.speaker && !on ? this.sprites.get(this.speaker) : null;
      s.puppet.turn = other ? Math.sign(other.tx - s.tx) : 0;
      if (on && talk && !calm) s.puppet.say(talk);
      if (instant || calm) s.dim = this.speaker && !on ? 0 : 1;
    }
    // 说话人换到对面、又带着火气或吃了一惊：镜头甩过去
    const a = before && this.sprites.get(before);
    const b = this.speaker && this.sprites.get(this.speaker);
    if (a && b && a !== b && !instant && !calm && ['angry', 'surprised'].includes(b.expr) && Math.abs(a.tx - b.tx) > 0.3) this.cam.whip = 1;
    this.setWeather(calm ? null : state.weather);
    if (instant || calm) this.snap();
    this.dirty = true;
  }

  drop(scene) { if (scene?.vidTex) this.gl.deleteTexture(scene.vidTex); }

  setBg(id, film, quick) {
    if (!id || !BG[id]) { // 黑场
      this.drop(this.bg);
      this.drop(this.old);
      this.bg = null;
      this.old = null;
      this.air = [];
      return;
    }
    if (this.bg?.id === id) { this.bg.film = film; if (!film) this.bg.vid = 0; return; }
    const next = { id, film, light: LIGHT[id], vid: 0, wipe: quick ? 1 : 0, rec: this.load(BG[id]), vidTex: null };
    next.fg = next.light.fg.map(([pic, side, end, size, dx, dy, tint, flip]) => ({ rec: this.load(fgSrc(pic), { premultiply: true, mips: true }), pic, side, end, size, dx, dy, tint, flip }));
    this.drop(this.old);
    if (quick) this.drop(this.bg);
    this.old = quick ? null : this.bg;
    this.bg = next;
    this.spawnAir();
    // 图没到之前：有旧景就留着旧景，没有（读档、章节卡后面）就先铺底色；图到了再化开
    const bare = !next.rec.crop && toneCanvas(id);
    if (bare) next.tone = this.tones[id] ??= { tex: this.texture(bare, 0, 0), crop: [1, 1, 0, 0], sway: null };
    next.rec.ready.then((rec) => {
      if (this.dead) return;
      if (!rec) { next.lost = true; this.dirty = true; return; }
      const wide = rec.w / rec.h > FRAME;
      const sx = wide ? (rec.h * FRAME) / rec.w : 1;
      const sy = wide ? 1 : rec.w / FRAME / rec.h;
      rec.crop = [sx, sy, (1 - sx) / 2, (1 - sy) / 2];
      rec.sway ??= this.swayMap(rec.img, rec.crop);
      rec.img = null; // 已经传进显存，不再留原图
      if (next.tone && this.bg === next && !this.old && !this.calm) { this.old = { ...next, rec: next.tone, vidTex: null, film: null, vid: 0 }; next.wipe = 0; }
      this.dirty = true;
    });
  }

  setSprite(who, pos, expr, pose, quick) {
    const tx = { left: this.portrait ? 0.27 : 0.25, center: 0.5, right: this.portrait ? 0.73 : 0.75 }[pos] ?? 0.5;
    const rec = this.load(spriteSrc(who, expr, pose), { premultiply: true, mips: true });
    let s = this.sprites.get(who);
    if (!s || s.leaving) {
      s = { who, puppet: s?.puppet ?? new Puppet(who), x: tx, vx: 0, alpha: s?.alpha ?? 0, rise: 1, dim: 1, near: 0, a: rec, b: null, mix: 0 };
      s.puppet.expr = expr;
      s.puppet.pose = pose;
      this.sprites.set(who, s);
      if (quick) { s.alpha = 1; s.rise = 0; }
    }
    s.leaving = false;
    s.tx = tx;
    if (quick) { s.x = tx; s.a = rec; s.b = null; s.mix = 0; s.alpha = 1; s.puppet.expr = expr; s.puppet.pose = pose; } else if (s.expr && (s.expr !== expr || s.pose !== pose)) {
      if (s.b) { s.a = s.b; s.b = null; }
      s.pending = rec;
      rec.ready.then((r) => { if (r && s.pending === rec) { s.pending = null; s.b = rec; s.mix = 0; s.swapT = 0; s.puppet.setExpr(expr); s.puppet.pose = pose; } });
    }
    s.expr = expr;
    s.pose = pose;
  }

  // 读档、回退、减弱动效：一步到位
  snap() {
    const goal = this.camGoal();
    Object.assign(this.cam, { x: goal.x, y: goal.y, z: goal.z, vx: 0, vy: 0, vz: 0, whip: 0, shake: 0 });
    this.focus = this.sprites.size ? 1 : 0;
    for (const s of this.sprites.values()) { s.x = s.tx; s.near = s.who === this.speaker ? 1 : 0; }
    if (this.bg) this.bg.wipe = 1;
    this.drop(this.old);
    this.old = null;
  }

  reset() {
    this.finishWipe();
    this.sprites.clear();
    this.setBg(null);
    this.speaker = null;
    this.covered = false;
    this.canvas.classList.remove('off');
    this.dirty = true;
  }

  shake() { if (!this.calm) this.cam.shake = 1; }
  point(x, y) { this.pointer.tx = x; this.pointer.ty = y; }

  resize(w, h, portrait) {
    if (!w || !h) return;
    this.portrait = portrait;
    this.W = w;
    this.H = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const k = Math.min(dpr, Math.sqrt(MAX_PIXELS / (w * h))) * this.quality;
    const cw = Math.max(1, Math.round(w * k));
    const ch = Math.max(1, Math.round(h * k));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    const { gl } = this;
    this.targets.forEach((t, i) => {
      const d = i === 2 ? 12 : 2;
      t.w = Math.max(1, Math.round(cw / d));
      t.h = Math.max(1, Math.round(ch / d));
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, t.w, t.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k2, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k2, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.setWeather(this.weather, true);
    this.spawnAir();
    this.dirty = true;
  }

  // ---------- 天气与空气 ----------
  setWeather(kind, force = false) {
    if (!force && kind === this.weather) return;
    this.weather = kind;
    this.dots = [];
    if (!kind || !this.W) return;
    const n = kind === 'rain' ? [Math.round(this.W / 9), Math.round(this.W / 60)] : [Math.round(Math.min(38, this.W / 34)), Math.round(clamp(this.W / 160, 3, 9))];
    n.forEach((count, front) => { for (let i = 0; i < count; i += 1) this.dots.push(this.spawnDot(kind, Boolean(front), true)); });
  }

  spawnDot(kind, front, anywhere) {
    const { W, H } = this;
    const R = Math.random;
    if (kind === 'rain') return { kind, front, x: R() * (W + 200) - 60, y: anywhere ? R() * H : -60, len: (front ? 46 : 12) + R() * (front ? 40 : 16), v: (front ? 1700 : 950) + R() * 500, a: (front ? 0.1 : 0.16) + R() * 0.16 };
    const tone = [[0.965, 0.757, 0.812], [0.95, 0.663, 0.741], [0.984, 0.859, 0.89], [0.933, 0.588, 0.69]][Math.floor(R() * 4)];
    return { kind, front, x: R() * (W + 160) - 80, y: anywhere ? R() * H : -30, r: front ? 13 + R() * 12 : 3.6 + R() * 5, v: (front ? 70 : 26) + R() * 46, drift: 14 + R() * 30, phase: R() * 6.28, rot: R() * 6.28, spin: (R() - 0.5) * 2.2, tone, a: front ? 0.5 + R() * 0.2 : 0.6 + R() * 0.35 };
  }

  spawnAir() {
    const kind = this.bg?.light.air;
    this.air = [];
    if (!kind || !this.W) return;
    const count = { dust: 34, ember: 16, firefly: 13 }[kind] * (this.portrait ? 0.55 : 1);
    for (let i = 0; i < count; i += 1) this.air.push({ kind, x: Math.random(), y: Math.random(), z: Math.random(), s: Math.random() * 100, life: Math.random() });
  }

  // 把粒子写进实例缓冲，返回数目
  fillDots(front, dt) {
    const { W, H, dotData: d } = this;
    const L = this.bg?.light;
    const night = L ? (L.amb[0] + L.amb[1] + L.amb[2]) / 2.7 : 1;
    let n = 0;
    const put = (...v) => { if (n < 260) { d.set(v, n * 12); n += 1; } };
    this.dots.forEach((p, i) => {
      if (p.front !== front) return;
      if (p.kind === 'rain') {
        p.y += p.v * dt;
        p.x -= p.v * dt * 0.16;
        if (p.y > H + 60) this.dots[i] = this.spawnDot('rain', front, false);
        put(p.x, p.y, front ? 1.5 : 0.75, p.len, 0.8, 0.86, 1, p.a * (front ? 0.8 : 1), 1, 0.158, 0, 0);
      } else {
        p.phase += dt * 1.3;
        p.rot += p.spin * dt;
        p.y += p.v * dt;
        p.x += Math.sin(p.phase) * p.drift * dt + (front ? 26 : 10) * dt;
        if (p.y > H + 40 || p.x > W + 90) this.dots[i] = this.spawnDot(p.kind, front, false);
        const lit = clamp(night, 0.7, 1.05);
        put(p.x, p.y, p.r, p.r * (0.55 + 0.4 * Math.sin(p.phase * 1.7)), p.tone[0] * lit, p.tone[1] * lit, p.tone[2] * lit, p.a, 0, p.rot, front ? 0.42 : 0.04, 0);
      }
    });
    for (const p of this.air) {
      if ((p.z > 0.72) !== front) continue;
      const t = this.time;
      if (p.kind === 'ember') {
        p.life += dt * (0.16 + p.z * 0.12);
        if (p.life > 1) { p.life = 0; p.x = Math.random(); }
        const [lx, ly] = L.lamps[Math.floor(p.s) % 2];
        const q = this.toStage(lx + (p.x - 0.5) * 0.06 + Math.sin(t * 1.4 + p.s) * 0.012 * p.life, ly - p.life * 0.42);
        const a = Math.sin(p.life * Math.PI) * (0.55 + 0.45 * Math.sin(t * 13 + p.s));
        put(q[0], q[1], 5.5, 5.5, 1, 0.55, 0.2, Math.max(0, a), 3, 0, 0, 0);
      } else if (p.kind === 'firefly') {
        const x = p.x + Math.sin(t * 0.21 + p.s) * 0.05 + Math.sin(t * 0.53 + p.s * 2) * 0.012;
        const y = 0.45 + p.y * 0.42 + Math.sin(t * 0.33 + p.s) * 0.03;
        const a = Math.max(0, Math.sin(t * 0.8 + p.s * 3)) ** 2 * 0.8;
        put(x * W, y * H, 13, 13, 1, 0.86, 0.45, a, 3, 0, 0, 0);
      } else {
        // 浮尘：前面的大而虚，后面的细；朝光的一侧亮些
        const x = (((p.x + t * 0.0035 * (0.4 + p.z) + Math.sin(t * 0.17 + p.s) * 0.02) % 1.1) + 1.1) % 1.1 - 0.05;
        const y = (((p.y + t * 0.006 * (p.z - 0.3) + Math.sin(t * 0.23 + p.s * 2) * 0.02) % 1.1) + 1.1) % 1.1 - 0.05;
        const r = front ? 7 + p.z * 9 : 1.4 + p.z * 2.2;
        const c = L.key.c;
        const toward01 = clamp(0.6 + (x - 0.5) * L.key.dir[0] * 1.1, 0.15, 1.1);
        const a = (0.55 + 0.45 * Math.sin(t * 0.7 + p.s * 5)) * toward01 * (front ? 0.1 : 0.42);
        put(x * W, y * H, r, r, c[0], c[1], c[2], a, 2, 0, 0, 0);
      }
    }
    return n;
  }

  // 画框百分比 → 舞台像素（跟着镜头走）
  toStage(fx, fy) {
    const [x, y, w, h] = this.rect;
    const z = 1 + (this.cam.z - 1) * 0.55;
    const px = this.W / 2;
    const py = this.H * 0.42;
    return [(x + fx * w - this.camOut[0] * 0.45 - px) * z + px, (y + fy * h - this.camOut[1] * 0.45 - py) * z + py];
  }

  // ---------- 镜头 ----------
  camGoal() {
    const { W = 1, H = 1 } = this;
    const list = [...this.sprites.values()].filter((s) => !s.leaving);
    if (!list.length) return { x: 0, y: 0, z: 1.02 };
    // 竖屏两人同框时几乎不横移：一屏刚好放下两张脸，偏过去对面那位就被切掉半边
    const pull = this.portrait ? (list.length > 1 ? 0.08 : 0.5) : 0.27;
    const s = this.speaker && this.sprites.get(this.speaker);
    // 有人开口：推近她；旁白或你自己说话：退成关系镜，把在场的人都收进来
    if (s) return { x: (s.tx - 0.5) * W * pull, y: H * 0.004, z: list.length > 1 ? (this.portrait ? 1.02 : 1.075) : 1.06 };
    const mid = list.reduce((sum, p) => sum + p.tx, 0) / list.length;
    return { x: (mid - 0.5) * W * pull, y: 0, z: list.length > 1 ? 1.005 : 1.025 };
  }

  stepCamera(dt) {
    const c = this.cam;
    const goal = this.camGoal();
    c.whip = Math.max(0, c.whip - dt * 1.6);
    const w = c.whip > 0 ? 13 : 2.7;
    for (const [k, v] of [['x', 'vx'], ['y', 'vy'], ['z', 'vz']]) {
      // 临界阻尼：到位就停，不来回晃
      const n = Math.max(1, Math.ceil(dt / 0.012));
      for (let i = 0; i < n; i += 1) { c[v] += (w * w * (goal[k] - c[k]) - 2 * w * c[v]) * (dt / n); c[k] += c[v] * (dt / n); }
    }
    c.shake = Math.max(0, c.shake - dt * 2.1);
    this.pointer.x = toward(this.pointer.x, this.pointer.tx, 3.4, dt);
    this.pointer.y = toward(this.pointer.y, this.pointer.ty, 3.4, dt);
  }

  flicker(kind, i) {
    if (this.calm) return 0;
    const t = this.time + i * 7.3;
    const s = Math.sin;
    if (kind === 'candle') return (s(t * 9.1) * 0.3 + s(t * 14.7 + 1) * 0.22 + s(t * 23.3) * 0.12 + s(t * 2.1) * 0.3) * (0.7 + 0.5 * s(t * 0.63));
    if (kind === 'fire') return s(t * 6.3) * 0.34 + s(t * 11.9 + 2) * 0.24 + s(t * 2.9) * 0.34 + s(t * 19) * 0.12;
    if (kind === 'lantern') return s(t * 1.9) * 0.24 + s(t * 3.7 + 1) * 0.16 + s(t * 7.9) * 0.07;
    return s(t * 0.7) * 0.12;
  }

  // ---------- 转场 ----------
  // out：场景化开，露出下面的图层；in：场景从下面的图层上化回来；cover：墨整屏盖上再退去，中途换下面的图层
  // until：等这个 Promise（过场影像开播、CG 取到）再起，最多等 2.5 秒：网慢时旧画面多留一会儿，不先揭开一片黑
  startWipe(mode, kind, { until = null, onMid = null, onEnd = null } = {}) {
    this.finishWipe();
    this.canvas.classList.remove('off');
    const from = kind === 'ink' ? [0.3 + Math.random() * 0.4, 0.3 + Math.random() * 0.25] : [0, 0];
    const wipe = { mode, kind, from, t: 0, dur: mode === 'cover' ? 0.76 : kind === 'ink' ? 0.74 : 0.8, go: !until, onMid, onEnd, mid: false };
    this.wipe = wipe;
    this.covered = false;
    if (until) { Promise.race([until, new Promise((r) => { setTimeout(r, 2500); })]).then(() => { wipe.go = true; }); }
  }

  finishWipe() {
    const w = this.wipe;
    if (!w) { this.settle(); return; }
    this.wipe = null;
    if (!w.mid) w.onMid?.();
    w.onEnd?.();
    if (w.mode !== 'in') this.show(false);
    this.settle();
  }

  // 离开场景时，人与景留到遮罩走完才撤
  settle() { const f = this.later; this.later = null; f?.(); }

  // 直接切到「场景在场」或「被盖住」
  show(on) {
    this.covered = !on;
    this.canvas.classList.toggle('off', !on);
    this.dirty = true;
  }

  // 成人画面与帘幕照原来的样子在网页图层里淡入淡出：画布垫在下面，淡完就停画
  yield(on) {
    this.finishWipe();
    this.canvas.classList.remove('off');
    this.covered = !on;
    this.dirty = true;
  }

  // ---------- 每帧 ----------
  loop(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    const raw = now - this.last;
    this.last = now;
    if (document.hidden || !this.W || this.paused()) return;
    if (this.covered && !this.wipe) return;
    if (this.calm && !this.dirty && !this.wipe) return;
    this.draw(this.calm ? 0 : dt);
    if (!this.calm && !this.wipe) this.govern(raw);
  }

  // 设备带不动时先降分辨率，再不行就让位：宁可少一层光，也不卡字幕。
  // 降了分辨率却没有快起来，慢的就不是画布（多半是屏幕只刷 30 帧）：分辨率还回去，不再折腾
  govern(raw) {
    const p = this.pace;
    if (raw > 1000 || !this.watched()) { p.n = 0; p.ms = 0; return; } // 刚从后台回来，或被整屏的卡盖着
    p.n += 1;
    p.ms += Math.min(raw, 250); // 装贴图时偶尔一大跳，不至于误判
    if (p.ms < 1500) return;
    const mean = p.ms / p.n;
    p.n = 0;
    p.ms = 0;
    const scale = (q) => { this.quality = q; this.resize(this.W, this.H, this.portrait); };
    const helped = !p.was || mean < p.was * 0.88;
    p.was = 0;
    if (mean < SLOW || (p.capped && mean < STUCK)) return;
    if (!helped && mean < STUCK) { p.capped = true; scale(p.from); return; }
    if (this.quality > 0.5 && mean < 90) { p.was = mean; p.from = this.quality; scale(this.quality - 0.25); return; }
    if (mean >= STUCK) this.retire();
  }

  retire() { this.dead = true; this.finishWipe(); this.onLost?.(); }

  draw(dt) {
    const { gl, W, H } = this;
    this.dirty = false;
    this.frames += 1;
    this.time += dt;
    const wipe = this.wipe;
    if (wipe?.go) {
      wipe.t += dt / wipe.dur;
      if (wipe.mode === 'cover' && !wipe.mid && wipe.t >= 0.5) { wipe.mid = true; wipe.onMid?.(); }
      if (wipe.t >= 1) { this.finishWipe(); if (this.covered) return; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, this.wipe?.mode === 'cover' ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.wipe?.mode === 'cover') { this.drawWipe(); return; }
    if (dt) this.stepCamera(dt);
    this.stepSprites(dt);
    this.focus = toward(this.focus, [...this.sprites.values()].some((s) => !s.leaving) ? 1 : 0, 3, dt);
    const c = this.cam;
    const t = this.time;
    // 手持似的极轻漂移；没有人在场、也没有待机影像时，画面自己慢慢推近
    const idle = this.calm ? 0 : 1;
    const k = c.shake * c.shake;
    this.camOut = [
      c.x + (Math.sin(t * 0.23) * 2.6 + Math.sin(t * 0.41 + 2) * 1.6) * idle + this.pointer.x * 24 + k * Math.sin(t * 61) * 13,
      c.y + (Math.sin(t * 0.29 + 1) * 1.8) * idle + this.pointer.y * 12 + k * Math.sin(t * 53 + 1) * 8,
      c.z + (Math.sin(t * 0.17) * 0.004 + (1 - this.focus) * (0.02 - 0.02 * Math.cos(t * 0.11))) * idle,
    ];
    const over = 1.045; // 画框略放大，平移与震动时不露边
    const w = Math.max(W, H * FRAME) * over;
    this.rect = [(W - w) / 2, (H - w / FRAME) / 2, w, w / FRAME];
    this.drawBackdrop(dt);
    this.drawDots(false, dt);
    this.drawSprites();
    this.drawForeground();
    this.drawDots(true, dt);
    if (this.wipe) this.drawWipe();
  }

  use(name, tex = {}) {
    const { gl } = this;
    const pr = this.pr[name];
    gl.useProgram(pr.p);
    if (pr.u.uStage) gl.uniform2f(pr.u.uStage, this.W, this.H);
    Object.entries(tex).forEach(([key, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t ?? this.blank); gl.uniform1i(pr.u[key], i); });
    return pr.u;
  }

  full() { const { gl } = this; gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  // 待机影像：新的一帧才上传
  pumpFilm(bg, dt) {
    const { gl } = this;
    const v = bg.film;
    if (!v?.isConnected || v.readyState < 2 || !v.videoWidth) return;
    if (v.currentTime !== bg.at || !bg.vidTex) {
      bg.at = v.currentTime;
      if (!bg.vidTex) bg.vidTex = this.texture(new Uint8Array([0, 0, 0, 255]), 1, 1);
      gl.bindTexture(gl.TEXTURE_2D, bg.vidTex);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v); } catch { return; }
    }
    if (!v.paused) bg.vid = Math.min(1, bg.vid + dt / 0.9);
  }

  drawBg(bg) {
    const { gl } = this;
    const L = bg.light;
    const rec = bg.rec.crop ? bg.rec : (!this.old || bg.lost) && bg.tone;
    if (!rec?.crop) return;
    const u = this.use('bg', { uImg: rec.tex, uVid: bg.vidTex, uSwayMap: rec.sway, uNoise: this.noise });
    gl.uniform4f(u.uRect, ...this.rect);
    gl.uniform4f(u.uCrop, ...rec.crop);
    gl.uniform4f(u.uCam, ...this.camOut, 0);
    gl.uniform2f(u.uPivot, this.W / 2, this.H * 0.42);
    gl.uniform1f(u.uVidMix, ease(bg.vid));
    gl.uniform1f(u.uTime, this.time);
    gl.uniform1f(u.uSway, this.calm ? 0 : L.sway);
    gl.uniform1f(u.uGlint, this.calm ? 0 : L.glint ?? 0);
    gl.uniform1f(u.uShaft, L.shaft ?? 0);
    gl.uniform1f(u.uWipe, bg.wipe);
    gl.uniform1i(u.uLampN, L.lamps.length);
    if (L.lamps.length) {
      gl.uniform4fv(u.uLamp, L.lamps.flatMap(([x, y, r]) => [x, y, r, 0]));
      gl.uniform4fv(u.uLampFx, L.lamps.flatMap(([, , , kind], i) => [this.flicker(kind, i), kind === 'window' ? 0.35 : 1, this.calm ? 0 : { candle: 0.7, fire: 1 }[kind] ?? 0, 0]));
      gl.uniform3f(u.uLampC, ...L.lampC);
    }
    gl.uniform4f(u.uHaze, ...L.haze.c, L.haze.a);
    gl.uniform1f(u.uHazeY, L.haze.y);
    this.full();
  }

  drawBackdrop(dt) {
    const { gl } = this;
    const cur = this.bg;
    if (!cur) return;
    this.pumpFilm(cur, dt);
    if (this.old) this.pumpFilm(this.old, dt);
    if (cur.wipe < 1 && (cur.rec.crop || cur.lost)) cur.wipe = Math.min(1, cur.wipe + dt / 0.95);
    if (cur.wipe >= 1 && this.old) { this.drop(this.old); this.old = null; }
    const paint = () => {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (this.old) this.drawBg(this.old);
      this.drawBg(cur);
    };
    const f = this.focus;
    if (f < 0.97) paint();
    if (f < 0.02 && !this.sprites.size) return;
    // 焦外：半分辨率画一遍，横竖各糊两次，再盖回来
    const [a, b, tiny] = this.targets;
    const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h); };
    into(a);
    paint();
    gl.disable(gl.BLEND);
    const whip = Math.min(9, Math.abs(this.cam.vx) / this.W * 4);
    const R = (0.25 + 0.75 * f) * clamp(a.h / 450, 0.55, 1.35);
    for (const step of [R * 0.62, R]) {
      let u = this.use('blur', { uTex: a.tex });
      into(b);
      gl.uniform2f(u.uDir, (step + whip) / a.w, 0);
      this.full();
      u = this.use('blur', { uTex: b.tex });
      into(a);
      gl.uniform2f(u.uDir, 0, step / a.h);
      this.full();
    }
    let u = this.use('copy', { uTex: a.tex });
    gl.uniform1f(u.uA, 1);
    into(tiny);
    this.full();
    gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    u = this.use('copy', { uTex: a.tex });
    gl.uniform1f(u.uA, f >= 0.97 ? 1 : ease(clamp(f / 0.5, 0, 1)));
    this.full();
  }

  stepSprites(dt) {
    const breeze = { petals: 1.2, rain: 1.5 }[this.weather] ?? (this.bg?.light.sway > 0.7 ? 1 : 0.6);
    for (const [who, s] of this.sprites) {
      if (dt) {
        s.alpha = clamp(s.alpha + (s.leaving ? -dt / 0.34 : s.a.tex ? dt / 0.42 : 0), 0, 1);
        if (s.leaving && s.alpha <= 0) { this.sprites.delete(who); continue; }
        s.rise = toward(s.rise, s.leaving ? 0.6 : 0, 5, dt);
        const w = 7;
        s.vx += (w * w * (s.tx - s.x) - 2 * w * s.vx) * dt;
        s.x += s.vx * dt;
        s.near = toward(s.near, who === this.speaker ? 1 : 0, 4, dt);
        s.dim = toward(s.dim, this.speaker && who !== this.speaker ? 0 : 1, 5, dt);
        if (s.b) {
          s.swapT += dt;
          s.mix = clamp((s.swapT - 0.05) / 0.17, 0, 1);
          if (s.mix >= 1) { s.a = s.b; s.b = null; s.mix = 0; }
        }
        s.puppet.step(dt, breeze);
      } else if (this.calm) { s.puppet.head.fill(0); s.puppet.body.fill(0); s.puppet.clothOut.fill(0); s.puppet.blink = 0; s.puppet.piv.forEach((p, i) => s.puppet.hangOut.set([p.ax, p.ay, 0, 1], i * 4)); }
    }
  }

  // 照在人身上的光：背景换手时从旧景慢慢过渡到新景，不突然变色
  light() {
    const L = this.bg.light;
    if (!this.old) return L;
    const O = this.old.light;
    const k = ease(this.bg.wipe);
    const mix = (a, b) => (Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k));
    return { ...L, amb: mix(O.amb, L.amb), key: { dir: mix(O.key.dir, L.key.dir), c: mix(O.key.c, L.key.c), k: mix(O.key.k, L.key.k) }, rim: { c: mix(O.rim.c, L.rim.c), k: mix(O.rim.k, L.rim.k) }, floor: mix(O.floor, L.floor), haze: L.haze };
  }

  drawSprites() {
    const { gl, W, H } = this;
    if (!this.sprites.size || !this.bg) return;
    const L = this.light();
    const list = [...this.sprites.values()].filter((s) => s.a.tex).sort((p, q) => p.near - q.near);
    const u = this.use('sprite', { uA: null, uB: null, uBack: this.targets[2].tex });
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // 灯跳一下，人身上的光也跟着跳一点
    const flick = L.lamps.length ? 1 + L.lamps.slice(0, 4).reduce((sum, [, , , kind], i) => sum + this.flicker(kind, i), 0) / Math.min(4, L.lamps.length) * 0.16 : 1;
    const len = Math.hypot(...L.key.dir) || 1;
    gl.uniform2f(u.uPivot, W / 2, H * 0.42);
    gl.uniform4f(u.uCam, ...this.camOut, 0);
    gl.uniform3f(u.uAmb, ...L.amb);
    gl.uniform4f(u.uKey, ...L.key.c, L.key.k);
    gl.uniform2f(u.uKeyDir, L.key.dir[0] / len, L.key.dir[1] / len);
    gl.uniform3f(u.uRimC, ...L.rim.c);
    gl.uniform1f(u.uRimK, L.rim.k);
    gl.uniform1f(u.uFloor, L.floor);
    gl.uniform1f(u.uFlick, flick);
    gl.uniform1f(u.uWrap, 0.34);
    gl.uniform3f(u.uGlow, ...L.haze.c);
    gl.uniform1f(u.uSmear, Math.abs(this.cam.vx) > W * 0.5 ? (this.cam.vx / W) * 0.011 : 0);
    const high = H * (this.portrait ? 0.92 : 1.2); // 手与手里的东西留在文本框的墨边以上；与 css/stage.css 的 .sprite 同一组数
    const px = high / SH;
    for (const s of list) {
      const rig = RIGS[s.who];
      const mesh = this.mesh(s.who);
      const p = s.puppet;
      const left = s.x * W - 400 * px;
      const top = H * (this.portrait ? 0.08 : 0.045) + ease(s.rise) * high * 0.02;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.a.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, s.b?.tex ?? s.a.tex);
      gl.uniform4f(u.uPlace, left, top, px, 1 + s.near * 0.02);
      gl.uniform4fv(u.uHead, p.head);
      gl.uniform4fv(u.uTorso, p.body);
      gl.uniform2f(u.uNeck, rig.neck[0], rig.neck[1]);
      gl.uniform2fv(u.uClothD, p.clothOut);
      gl.uniform4fv(u.uHang, p.hangOut);
      gl.uniform4fv(u.uEyes, rig.eyes.flatMap((e) => e.slice(0, 4)));
      const lash = LASH[s.who][p.expr] ?? LASH[s.who].neutral;
      gl.uniform2fv(u.uLids, rig.eyes.flatMap((e, i) => [lash[i], e[4]]));
      gl.uniform1f(u.uBlink, p.blink);
      gl.uniform1f(u.uMix, s.b?.tex ? s.mix : 0);
      gl.uniform1f(u.uAlpha, ease(s.alpha));
      gl.uniform1f(u.uDim, s.dim);
      gl.bindVertexArray(mesh.vao);
      const dark = 0.5 - (L.amb[0] + L.amb[1] + L.amb[2]) / 3 * 0.24;
      for (const cast of [dark, 0]) {
        gl.uniform1f(u.uShadow, cast);
        gl.uniform2f(u.uCast, cast ? -L.key.dir[0] * H * 0.022 : 0, cast ? H * 0.012 : 0);
        gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  drawForeground() {
    const { gl, W, H } = this;
    if (!this.bg) return;
    const u = this.use('fg', { uTex: null });
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.empty);
    const [cx, cy, cz] = this.camOut;
    const shrink = clamp(W / H / 1.6, 0.6, 1);
    const seen = (0.6 + 0.4 * this.focus) * (this.old && this.old.id !== this.bg.id ? this.bg.wipe : 1);
    const t = this.time;
    const calm = this.calm ? 0 : 1;
    const flick = this.flicker('candle', 3);
    for (const f of this.bg.fg) {
      const { rec } = f;
      // 竖屏的人站满整个画面，从上面垂下来的花枝与纱帐会盖在脸上：有人在场就让开，空景里才留着
      const show = seen * (this.portrait && f.end === 't' ? 1 - ease(clamp(this.focus * 1.6, 0, 1)) : 1);
      if (!rec.tex || show < 0.01) continue;
      const h = H * f.size * shrink;
      const w = (h * rec.w) / rec.h;
      // 前景贴着镜头：跟得比人多，推近时往画外让
      const z = 1 + (cz - 1) * 1.7;
      const out = (1 - this.focus) * W * 0.02;
      let x = f.side === 'l' ? f.dx * W - out : W - w - f.dx * W + out;
      let y = f.end === 't' ? f.dy * H : H - h + f.dy * H;
      x = (x - W / 2 - cx * 1.5) * z + W / 2;
      y = (y - H * 0.42 - cy * 1.5) * z + H * 0.42;
      const amp = { drape: 13, branch: 9, bush: 6 }[f.pic] ?? 0;
      const sway = (Math.sin(t * 0.7 + f.size * 9) + 0.5 * Math.sin(t * 1.33 + 2)) * amp * calm;
      gl.uniform4f(u.uBox, x, y, w * z, h * z);
      gl.uniform4f(u.uSway, sway, sway * 0.12, f.end === 't' ? 0 : 1, 0);
      gl.uniform2f(u.uFlip, f.flip.includes('x') ? 1 : 0, f.flip.includes('y') ? 1 : 0);
      gl.uniform3f(u.uTint, ...f.tint);
      gl.uniform3f(u.uFx, show, f.pic === 'candle' ? 1 + flick * 0.5 : 0, 0);
      gl.uniform1f(u.uLod, { drape: 1.6, candle: 1.5, branch: 1.7 }[f.pic] ?? 1.8);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, rec.tex);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  drawDots(front, dt) {
    if (this.calm || !this.rect || (!this.dots.length && !this.air.length)) return;
    const { gl } = this;
    const n = this.fillDots(front, dt);
    if (!n) return;
    this.use('dot');
    gl.bindVertexArray(this.dotVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dotBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.dotData.subarray(0, n * 12));
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  }

  drawWipe() {
    const { gl, wipe } = this;
    const u = this.use('wipe', { uNoise: this.noise });
    const cover = wipe.mode === 'cover';
    const half = wipe.t < 0.5;
    const p = cover ? (half ? wipe.t * 2 : (wipe.t - 0.5) * 2) : wipe.t;
    gl.uniform2f(u.uFrom, ...wipe.from);
    gl.uniform1f(u.uP, p);
    gl.uniform1i(u.uKind, wipe.kind === 'ink' ? 0 : 1);
    gl.uniform1i(u.uInv, (cover && !half) || wipe.mode === 'in' ? 1 : 0);
    if (cover) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1i(u.uPass, 2); this.full(); return; }
    gl.uniform1i(u.uPass, 0);
    gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
    this.full();
    gl.uniform1i(u.uPass, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.full();
  }
}
