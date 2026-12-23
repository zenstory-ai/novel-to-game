// 单张画的光：一块 WebGL2 画布，把一两张对齐的背景画按灯火逐处点亮。院门分岔、序章暮色、雨夜护灯各用一次，用完就释放上下文。
// 坐标统一是图上的比例（0…1，左上为原点）。镜头 view = { x, y, z }：图上哪一点落在画面正中、放大多少。
// 拿不到 WebGL2 时 create 返回 null，调用方摆网页图层的静帧（各自的样式里写着）。
const VS = `#version 300 es
precision highp float; out vec2 vS;
void main() { vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vS = vec2(q.x, 1.0 - q.y); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }`;

const HEAD = `#version 300 es
precision highp float;
in vec2 vS; out vec4 o;
uniform sampler2D uA, uB; uniform vec2 uStage, uSize; uniform vec3 uView; uniform float uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
// 屏幕 → 图；图外的地方镜像过去，再压进墨色
vec2 place() { return uView.xy + (vS - 0.5) * uStage / uSize; }
vec2 fold(vec2 f) { return 1.0 - abs(1.0 - mod(abs(f), 2.0)); }
float inside(vec2 f) { vec2 d = max(-f, f - 1.0); return 1.0 - smoothstep(0.0, 0.09, max(d.x, d.y)); }
vec3 finish(vec3 c, vec2 f) {
  c = mix(vec3(0.03, 0.035, 0.07), c, inside(f));
  vec2 v = vS - 0.5; c *= 1.0 - dot(v, v) * 0.42;
  return c + (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.012;
}
`;

// 五扇院门：uA 熄灯掩门，uB 掌灯开门。每扇门有自己的一片地界，地界里的灯笼、窗纸、檐下与石板一起亮
export const DOORS_FS = `${HEAD}
uniform vec4 uRect[5]; // 门扇的框 x0 y0 x1 y1
uniform vec4 uZone[5]; // 地界 x0 y0 x1 y1：门、灯笼、窗、门前的地
uniform vec4 uDoor[5]; // 门缝 x、灯笼 x、灯笼 y、灯笼半径
uniform vec4 uState[5]; // 亮度、开到几成、这一刻的跳动、门上半是不是格窗
uniform vec4 uBloom; // 走进门：图上的一点、光漫开几成、画面长宽比
void main() {
  vec2 f = place(), g = fold(f);
  vec3 a = texture(uA, g).rgb, b = texture(uB, g).rgb;
  float asp = uSize.x / uSize.y;
  float w[5]; float sum = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 d = max(max(uZone[i].xy - g, g - uZone[i].zw), 0.0) * vec2(asp, 1.0);
    w[i] = exp(-length(d) * 46.0); sum += w[i];
  }
  float lit = 0.0, near = 0.0;
  for (int i = 0; i < 5; i++) { float k = w[i] / max(sum, 1e-4); lit += k * uState[i].x * (1.0 + uState[i].z * 0.16); near += k * uState[i].x; }
  // 月色：没有灯的地方压一档、偏蓝，屋脊、门框、灯笼沿上的亮边留着
  float la = lum(a);
  vec3 moon = a * vec3(0.66, 0.74, 0.95) + vec3(0.32, 0.42, 0.68) * smoothstep(0.34, 0.75, la) * 0.34;
  vec3 c = mix(moon, b * (0.96 + 0.1 * lit), clamp(lit, 0.0, 1.0));
  // 石板上的倒影被夜风吹皱
  if (g.y > 0.6) { float r = noise(vec2(g.x * 46.0, g.y * 120.0 - uTime * 0.7)); c *= 1.0 + (r - 0.5) * 0.24 * smoothstep(0.6, 0.75, g.y) * smoothstep(0.12, 0.4, lum(c)); }
  for (int i = 0; i < 5; i++) {
    float lv = uState[i].x, open = uState[i].y, fl = uState[i].z;
    vec4 r = uRect[i]; float seam = uDoor[i].x;
    float px = 1.4 / uSize.x;
    if (g.x > r.x - px && g.x < r.z + px && g.y > r.y && g.y < r.w) {
      bool left = g.x < seam;
      float hinge = left ? r.x : r.z, full = abs(seam - hinge);
      float c0 = cos(open * 1.36); // 门扇绕门轴向里转，正面看只剩这么宽
      float t = abs(g.x - hinge) / full; // 0 门轴 … 1 门缝
      float edge = c0;
      float in01 = 1.0 - smoothstep(edge - 0.012, edge + 0.004, t);
      float u = hinge + (left ? 1.0 : -1.0) * full * min(t / max(c0, 0.02), 1.0);
      float swing = min(t / max(c0, 0.02), 1.0) * sin(open * 1.36);
      float mid = (r.y + r.w) * 0.5;
      vec3 leaf = texture(uA, vec2(u, mid + (g.y - mid) * (1.0 + swing * 0.07))).rgb;
      float ll = lum(leaf);
      float up = (g.y - r.y) / (r.w - r.y);
      vec3 cold = leaf * vec3(0.66, 0.74, 0.95) + vec3(0.32, 0.42, 0.68) * smoothstep(0.34, 0.75, ll) * 0.2;
      // 檐下灯笼照着门面；格窗纸从里面透亮
      float side = exp(-abs(g.x - uDoor[i].y) / full * 0.8);
      vec3 warm = vec3(ll) * vec3(1.9, 1.24, 0.66) * (0.5 + 0.75 * side);
      warm += vec3(1.0, 0.66, 0.3) * smoothstep(0.24, 0.46, ll) * (1.0 - smoothstep(0.52, 0.56, up)) * smoothstep(0.03, 0.07, up) * uState[i].w * (0.85 + fl * 0.2);
      leaf = mix(cold, warm, clamp(lv, 0.0, 1.0)) * (1.0 - 0.55 * swing);
      // 门缝里漏出来的光照在门扇的内沿上
      leaf += vec3(1.0, 0.7, 0.36) * exp(-(1.0 - min(t / max(c0, 0.02), 1.0)) * (24.0 - 14.0 * open)) * clamp(lv, 0.0, 1.0) * (0.34 + 0.3 * open);
      vec3 room = b * (1.0 + 0.35 * open) + vec3(1.0, 0.72, 0.4) * 0.1 * open;
      c = mix(mix(moon, room, clamp(lv, 0.0, 1.0)), leaf, in01);
    }
    if (lv > 0.0) {
      vec2 d = (g - vec2(seam, (r.y + r.w) * 0.5)) * vec2(asp, 1.0);
      float h = (r.w - r.y) * 0.5;
      // 一线门缝光，开门时越漏越宽，落到台阶上
      float slit = exp(-abs(d.x) / (0.0016 + 0.02 * open)) * smoothstep(h * 1.02, h * 0.86, abs(d.y));
      c += vec3(1.0, 0.76, 0.42) * slit * lv * (0.5 + 0.1 * fl) * (1.0 - open * 0.45);
      float fan = smoothstep(0.0, 0.01, d.y - h) * exp(-(d.y - h) * 9.0) * exp(-pow(d.x / (0.012 + (d.y - h) * (0.16 + 0.5 * open)), 2.0));
      c += vec3(1.0, 0.68, 0.34) * fan * lv * (0.14 + 0.5 * open);
      vec2 q = (g - uDoor[i].yz) * vec2(asp, 1.0) / uDoor[i].w;
      c += vec3(1.0, 0.6, 0.28) * exp(-dot(q, q) * 0.34) * lv * (0.13 + 0.1 * fl);
    }
  }
  if (uBloom.z > 0.0) {
    vec2 d = (f - uBloom.xy) * vec2(asp, 1.0) * uSize.y / uStage.y;
    float k = uBloom.z, reach = 0.08 + 1.5 * k * k;
    float glow = exp(-dot(d, d) / (reach * reach));
    c = mix(c, vec3(1.0, 0.82, 0.55), clamp(glow * k * 1.5, 0.0, 1.0));
  }
  o = vec4(finish(c, f), 1.0);
}`;

// 暮色里的宅院：画里本来就点着灯，先把暖光收掉，再一处一处放出来
export const DUSK_FS = `${HEAD}
uniform vec4 uSite[5]; // 灯的位置 x y、照到多远、亮了几成
uniform vec4 uPop[5]; // 点着那一下的光晕 x y、强弱
void main() {
  vec2 f = place(), g = fold(f);
  vec3 c = texture(uA, g).rgb;
  float asp = uSize.x / uSize.y, lit = 0.0, all = 1.0;
  float near = 1e-4, beat = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 d = (g - uSite[i].xy) * vec2(asp, 1.0);
    float r = length(d) / uSite[i].z;
    float w = exp(-r * r * 1.6);
    lit = max(lit, uSite[i].w * smoothstep(1.0, 0.25, r / (0.35 + 1.15 * uSite[i].w)));
    near += w; beat += w * (noise(vec2(uTime * 2.3, float(i) * 7.0)) - 0.5); all = min(all, uSite[i].w);
  }
  lit = max(lit, all * smoothstep(0.0, 1.0, all));
  float warm = smoothstep(0.02, 0.24, c.r - c.b) * smoothstep(0.42, 0.62, g.y + 0.44);
  warm *= smoothstep(0.13, 0.17, g.y); // 天边那一抹晚霞不动
  float l = lum(c);
  vec3 off = mix(c * vec3(0.5, 0.57, 0.86), vec3(l) * vec3(0.24, 0.3, 0.5), warm);
  float fl = 1.0 + beat / near * 0.22 * warm; // 各处灯各自跳，离谁近就跟着谁；按格子取会在石板上切出直边
  vec3 on = c * fl * 1.06;
  // 水面的光碎开
  vec3 r = mix(off, on, lit);
  for (int i = 0; i < 5; i++) {
    vec2 d = (g - uPop[i].xy) * vec2(asp, 1.0);
    r += vec3(1.0, 0.62, 0.3) * uPop[i].z * exp(-dot(d, d) * 90.0) * 0.5;
  }
  o = vec4(finish(r, f), 1.0);
}`;

// 雨夜回廊：uA 是被灯照匀了的廊子。灯照多远由火苗说了算：廊子的深浅由离灭点的远近算出来，光一根柱子一根柱子地退
export const LAMP_FS = `${HEAD}
uniform vec4 uLamp; // 灯在图上的位置 x y、照到多深（0…1）、火苗多亮
uniform vec4 uWind; // 风力、尽头那扇门亮几成、整体压暗、雨大小
const vec2 VP = vec2(0.613, 0.46);
float rain(vec2 p, float scale, float speed, float slant) {
  p.x += p.y * slant; p *= vec2(scale, scale * 0.085);
  float col = floor(p.x), h = hash(vec2(col, 3.7));
  p.y -= uTime * speed * (0.8 + 0.5 * h) + h * 17.0;
  float row = floor(p.y), k = hash(vec2(col, row));
  float x = abs(fract(p.x) - 0.5 - (k - 0.5) * 0.6), y = fract(p.y);
  return step(0.55, k) * smoothstep(0.07, 0.0, x) * smoothstep(0.0, 0.5, y) * smoothstep(1.0, 0.82, y);
}
void main() {
  vec2 f = place(), g = fold(f);
  float asp = uSize.x / uSize.y;
  vec3 c = texture(uA, g).rgb;
  float l = lum(c);
  // 廊外的雨夜：偏蓝的那一片，只在左边栏杆外
  float outside = smoothstep(0.0, 0.05, c.b - c.r) * smoothstep(0.5, 0.44, g.x) * smoothstep(0.66, 0.5, g.y);
  outside = max(outside, smoothstep(0.04, 0.12, max(c.r, c.g) - c.b * 0.9) * 0.6 * smoothstep(0.27, 0.22, g.x) * smoothstep(0.56, 0.5, g.y));
  vec2 q = abs(g - VP) / vec2(0.62, 0.54);
  float depth = 1.0 - clamp(max(q.x, q.y), 0.0, 1.0); // 0 眼前 … 1 廊子尽头
  depth = depth * depth * (1.6 - 0.6 * depth);
  vec2 d = (g - uLamp.xy) * vec2(asp, 1.0);
  float reach = 0.03 + uLamp.z;
  float along = 1.0 - smoothstep(reach * 0.35, reach * 1.06, depth);
  float round_ = exp(-dot(d, d) / (0.05 + 1.5 * uLamp.z * uLamp.z));
  float flick = 1.0 + (noise(vec2(uTime * 9.0, 1.0)) - 0.5) * (0.12 + 0.5 * uWind.x);
  float light = (along * 0.75 + 0.25) * mix(round_, 1.0, 0.35 * uLamp.z) * uLamp.w * flick;
  vec3 night = vec3(l) * vec3(0.17, 0.21, 0.36) + c * vec3(0.05, 0.06, 0.12);
  vec3 inn = night + c * vec3(1.5, 1.12, 0.74) * light;
  vec3 outn = c * vec3(0.44, 0.5, 0.72) + c * vec3(0.7, 0.46, 0.22) * light * 0.4;
  vec3 r = mix(inn, outn, outside);
  // 湿石板上拖着的灯影
  float floor_ = smoothstep(0.56, 0.72, g.y);
  float wob = noise(vec2(g.x * 30.0, g.y * 70.0 - uTime * 1.6)) - 0.5;
  r += vec3(1.0, 0.58, 0.24) * floor_ * exp(-pow((d.x + wob * 0.05) / 0.07, 2.0)) * uLamp.w * flick * (0.3 + 0.35 * uLamp.z) * (0.6 + wob);
  // 尽头那扇门
  vec2 e = (g - VP) * vec2(asp, 1.0);
  r += vec3(1.0, 0.7, 0.38) * exp(-dot(e, e) * 160.0) * uWind.y * 0.9;
  // 雨：栏杆外三层，风紧时扫进廊子里来
  float sl = 0.16 + uWind.x * 0.5;
  float far = rain(g + 0.3, 70.0, 5.0, sl) * 0.35 + rain(g, 42.0, 5.6, sl) * 0.6;
  float in_ = rain(vS * vec2(uStage.x / uStage.y, 1.0), 17.0, 4.2, sl * 1.3);
  r += vec3(0.62, 0.72, 0.95) * far * outside * uWind.w * 0.42;
  r += mix(vec3(0.5, 0.6, 0.85), vec3(1.0, 0.8, 0.55), clamp(light * 1.4, 0.0, 1.0)) * in_ * smoothstep(0.85, 0.1, vS.x) * (0.05 + 0.3 * uWind.x) * uWind.w;
  o = vec4(finish(r * uWind.z, f), 1.0);
}`;

const MAX_PIXELS = 2.2e6;

export class PlateGL {
  static create(canvas, fs, sources, frame) {
    let gl = null;
    try { gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true }); } catch { /* 下面统一判空 */ }
    if (!gl) return null;
    try { return new PlateGL(canvas, gl, fs, sources, frame); } catch (error) { console.warn('这块光画不出来，改用静帧', error); return null; }
  }

  // frame(plate, dt)：每帧调用一次，在里面改 view 与 uniforms；返回 false 表示这一帧不用画
  constructor(canvas, gl, fs, sources, frame) {
    Object.assign(this, { canvas, gl, frame, time: 0, view: { x: 0.5, y: 0.5, z: 1 }, uniforms: {}, dead: false, quality: 1, slow: 0, iw: 16, ih: 9 });
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    this.loc = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) {
      const u = gl.getActiveUniform(p, i);
      this.loc[u.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, u.name);
    }
    gl.bindVertexArray(gl.createVertexArray());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!this.dead) { this.dead = true; this.onLost?.(); } });
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas);
    this.ready = Promise.all(sources.map((src, i) => new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => {
        if (this.dead) return;
        if (!i) { this.iw = img.naturalWidth; this.ih = img.naturalHeight; }
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.uniform1i(this.loc[i ? 'uB' : 'uA'], i);
        ok();
      };
      img.onerror = () => no(new Error(`图取不到：${src}`));
      img.src = src;
    }))).then(() => { if (this.dead) return false; this.resize(); this.last = performance.now(); this.tick = this.tick.bind(this); this.tick(this.last); return true; });
    this.ready.catch(() => {});
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.dead || !w || !h) return;
    this.W = w;
    this.H = h;
    const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MAX_PIXELS / (w * h))) * this.quality;
    this.canvas.width = Math.round(w * k);
    this.canvas.height = Math.round(h * k);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.dirty = true;
  }

  // 图在画面上占多大：cover 铺满；safe 是必须露全的一块 [x0,y0,x1,y1]，铺满会裁到它时就缩回去，空出来的边由镜像与墨色补
  base(safe = null) {
    const cover = Math.max(this.W / this.iw, this.H / this.ih);
    if (!safe) return cover;
    return Math.min(cover, this.W / (this.iw * (safe[2] - safe[0])), this.H / (this.ih * (safe[3] - safe[1])));
  }

  // 图上的一点落在画面哪里（CSS 像素）
  project(x, y) {
    return [this.W / 2 + (x - this.view.x) * this.size[0], this.H / 2 + (y - this.view.y) * this.size[1]];
  }

  // 镜头中心夹在图里，不露边
  clampView(v) {
    const [w, h] = [this.iw * this.scale * v.z, this.ih * this.scale * v.z];
    const [hx, hy] = [Math.min(0.5, this.W / w / 2), Math.min(0.5, this.H / h / 2)];
    return { x: Math.min(1 - hx, Math.max(hx, v.x)), y: Math.min(1 - hy, Math.max(hy, v.y)), z: v.z };
  }

  get size() { return [this.iw * this.scale * this.view.z, this.ih * this.scale * this.view.z]; }

  tick(now) {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.tick);
    const raw = now - this.last;
    const dt = Math.min(0.05, raw / 1000);
    this.last = now;
    if (document.hidden || !this.W) return;
    this.time += dt;
    this.scale ??= this.base();
    if (this.frame(this, dt) === false && !this.dirty) return;
    this.dirty = false;
    this.draw();
    // 带不动就降分辨率（只刷 30 帧的屏幕是 33 毫秒，不算带不动）
    this.slow = raw > 40 && raw < 400 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 24 && this.quality > 0.4) { this.quality *= 0.7; this.slow = 0; this.resize(); }
  }

  draw() {
    const { gl, loc } = this;
    gl.uniform2f(loc.uStage, this.W, this.H);
    gl.uniform2f(loc.uSize, ...this.size);
    gl.uniform3f(loc.uView, this.view.x, this.view.y, this.view.z);
    gl.uniform1f(loc.uTime, this.time);
    for (const [name, v] of Object.entries(this.uniforms)) if (loc[name]) gl.uniform4fv(loc[name], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
