// 场景画布的着色器（WebGL2）。坐标统一用舞台像素：左上为原点，y 向下。
const HEAD = `#version 300 es
precision highp float;
`;

// 整屏三角形：vP 是舞台像素
export const FULL_VS = `${HEAD}
uniform vec2 uStage; out vec2 vP; out vec2 vS;
void main() {
  vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vS = q; vP = vec2(q.x, 1.0 - q.y) * uStage; gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
}`;

// 背景：静帧或待机影像 + 花叶随风 + 灯光跳动 + 地面倒影 + 日光柱 + 薄雾；uWipe 小于 1 时是灯火扫过的换景
export const BG_FS = `${HEAD}
in vec2 vP; out vec4 o;
uniform sampler2D uImg, uVid, uSwayMap, uNoise;
uniform vec4 uRect; uniform vec4 uCrop; uniform vec4 uCam; uniform vec2 uPivot;
uniform float uVidMix, uTime, uSway, uGlint, uShaft, uWipe;
uniform int uLampN; uniform vec4 uLamp[12]; uniform vec4 uLampFx[12]; uniform vec3 uLampC;
uniform vec4 uHaze; uniform float uHazeY;
const float ASPECT = 16.0 / 9.0;
void main() {
  // 背景离镜头远，镜头推近与平移都只跟一半
  float z = 1.0 + (uCam.z - 1.0) * 0.55;
  vec2 P = (vP - uPivot) / z + uPivot + uCam.xy * 0.45;
  vec2 f = (P - uRect.xy) / uRect.zw;
  vec2 g = f;
  float leaf = texture(uSwayMap, f).r;
  vec2 gust = texture(uNoise, f * vec2(1.6, 1.1) + vec2(uTime * 0.021, uTime * 0.008)).rg - 0.5;
  vec2 flut = texture(uNoise, f * vec2(6.0, 4.5) + vec2(uTime * 0.05, -uTime * 0.03)).ba - 0.5;
  g += (gust * vec2(0.0105, 0.004) + flut * vec2(0.0022, 0.0018)) * leaf * uSway * (1.0 - uVidMix * 0.7);
  for (int i = 0; i < uLampN; i++) if (uLampFx[i].z > 0.0) { // 火苗上方的热浪
    vec2 d = (f - uLamp[i].xy) * vec2(ASPECT, 1.0) / uLamp[i].z;
    float up = smoothstep(0.15, -0.2, d.y) * exp(-d.x * d.x * 5.0) * smoothstep(-2.2, -0.4, d.y);
    g.x += sin(f.y * 260.0 + uTime * 7.0) * 0.00055 * up * uLampFx[i].z;
  }
  vec3 c = texture(uImg, g * uCrop.xy + uCrop.zw).rgb;
  if (uVidMix > 0.0) c = mix(c, texture(uVid, g).rgb, uVidMix);
  float still = 1.0 - uVidMix * 0.5;
  for (int i = 0; i < uLampN; i++) {
    vec2 d = (f - uLamp[i].xy) * vec2(ASPECT, 1.0) / uLamp[i].z;
    float r2 = dot(d, d);
    float fl = uLampFx[i].x;
    float pool = exp(-r2 * 0.55);
    c *= 1.0 + uLampC * pool * fl * 0.42 * still;
    c += uLampC * exp(-r2 * 2.6) * (0.075 + 0.11 * fl) * still * uLampFx[i].y;
    if (uGlint > 0.0 && f.y > uGlint) { // 倒影：一条竖的光，被地面的细波切碎
      float w = texture(uNoise, vec2(f.x * 3.0, f.y * 9.0 - uTime * 0.05)).r - 0.5;
      float dx = (f.x - uLamp[i].x + w * 0.012) * ASPECT / (uLamp[i].z * 0.42);
      float streak = exp(-dx * dx) * smoothstep(uGlint, uGlint + 0.12, f.y) * smoothstep(1.05, 0.75, f.y);
      c *= 1.0 + uLampC * streak * (fl * 0.5 + w * 0.5) * still;
    }
  }
  if (uShaft > 0.0) { // 白天的光柱，极慢地移
    float a = f.x * 1.25 + f.y * 0.8;
    float s = texture(uNoise, vec2(a * 0.55 + uTime * 0.004, 0.37)).r;
    c += vec3(1.0, 0.93, 0.8) * smoothstep(0.5, 0.78, s) * uShaft * smoothstep(1.0, 0.1, f.y);
  }
  float n = texture(uNoise, f * vec2(1.1, 1.9) + vec2(uTime * 0.012, uTime * 0.004)).r * 0.65
          + texture(uNoise, f * vec2(2.7, 3.6) - vec2(uTime * 0.019, uTime * 0.006)).g * 0.35;
  float fog = smoothstep(0.34, 0.74, n) * uHaze.a * smoothstep(uHazeY - 0.15, uHazeY + 0.25, f.y);
  c = mix(c, uHaze.rgb, fog);
  float a = 1.0;
  if (uWipe < 1.0) {
    // 灯火扫过：一道柔和的暖光从左走到右，光最亮的地方盖住接缝
    float k = f.x * 0.84 + (texture(uNoise, f * vec2(0.5, 0.4)).r - 0.5) * 0.16 + f.y * 0.12;
    float s = uWipe * 1.62 - 0.32 - k;
    float core = exp(-s * s * 170.0);
    c = mix(c, vec3(0.97, 0.71, 0.42), core * 0.9) + vec3(0.95, 0.55, 0.24) * exp(-abs(s) * 7.0) * 0.34;
    a = max(step(0.0, s), core);
  }
  o = vec4(c * a, a);
}`;

// 焦外：九次采样的高斯，横竖各一遍
export const BLUR_FS = `${HEAD}
in vec2 vS; out vec4 o; uniform sampler2D uTex; uniform vec2 uDir;
void main() {
  vec3 c = texture(uTex, vS).rgb * 0.2270;
  c += (texture(uTex, vS + uDir * 1.3846).rgb + texture(uTex, vS - uDir * 1.3846).rgb) * 0.3162;
  c += (texture(uTex, vS + uDir * 3.2308).rgb + texture(uTex, vS - uDir * 3.2308).rgb) * 0.0703;
  o = vec4(c, 1.0);
}`;
export const COPY_FS = `${HEAD}
in vec2 vS; out vec4 o; uniform sampler2D uTex; uniform float uA;
void main() { o = vec4(texture(uTex, vS).rgb * uA, uA); }`;

// 立绘：顶点按部位权重走，头是刚体
export const SPRITE_VS = `${HEAD}
layout(location = 0) in vec2 aPos; layout(location = 1) in vec4 aBody; layout(location = 2) in vec4 aCloth; layout(location = 3) in vec2 aHang;
uniform vec2 uStage, uPivot; uniform vec4 uCam; uniform vec4 uPlace; // 左、上、每像素缩放、额外放大
uniform vec4 uHead, uTorso; uniform vec2 uNeck; uniform vec2 uClothD[4]; uniform vec4 uHang[9]; uniform vec2 uCast;
out vec2 vPx; out vec2 vScreen;
vec2 turn(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void main() {
  vec2 p = aPos; vPx = aPos;
  if (aHang.y > 0.0) {
    vec4 h = uHang[int(aHang.x + 0.5)];
    vec2 q = p - h.xy;
    float bend = mix(1.0, 0.55 + 0.9 * clamp(length(q) / 180.0, 0.0, 1.0), h.w); // 链子越往下摆得越开
    p += (turn(q, h.z * bend) - q) * aHang.y;
  }
  vec2 d = turn(p - uNeck, uHead.x) - (p - uNeck) + uHead.yz;
  vec2 body = vec2(aBody.z * uTorso.y, aBody.y * uTorso.x);
  for (int i = 0; i < 4; i++) body += uClothD[i] * aCloth[i] * vec2(1.0 + 0.35 * sin(aPos.y * 0.013 - uTorso.w * 1.25 + float(i)), 1.0);
  p += mix(body, d, aBody.x) + vec2(uTorso.z * aBody.w, 0.0);
  // 以画布底边中点为准放大：说话的人略近一步
  vec2 base = vec2(400.0, 1200.0);
  p = (p - base) * uPlace.w + base;
  vec2 s = uPlace.xy + p * uPlace.z + uCast;
  s = (s - uPivot - uCam.xy) * uCam.z + uPivot;
  vScreen = s / uStage;
  gl_Position = vec4(vScreen.x * 2.0 - 1.0, 1.0 - vScreen.y * 2.0, 0.0, 1.0);
}`;

export const SPRITE_FS = `${HEAD}
in vec2 vPx; in vec2 vScreen; out vec4 o;
uniform sampler2D uA, uB, uBack; uniform float uMix, uAlpha, uBlink, uShadow, uSmear;
uniform vec4 uEyes[2]; uniform vec2 uLids[2];
uniform vec3 uAmb, uRimC, uGlow; uniform vec4 uKey; uniform vec2 uKeyDir; uniform float uRimK, uFloor, uFlick, uDim, uWrap;
const vec2 SIZE = vec2(800.0, 1200.0);
// 眨眼：上睑的上缘从睁开的弧落到下睑，睫毛整条跟着走，眼睑的皮肤由上方几像素拉下来
vec2 lid(vec2 p, vec4 e, vec2 h, float b) {
  vec2 ax = e.zw - e.xy; float len = length(ax); ax /= len;
  vec2 up = vec2(ax.y, -ax.x); if (up.y > 0.0) up = -up;
  vec2 q = p - e.xy; float u = dot(q, ax) / len; float v = dot(q, up);
  if (u < -0.08 || u > 1.12 || v > 22.0 || v < -16.0) return p;
  float arc = max(0.0, 4.0 * u * (1.0 - u));
  float top = h.x * pow(arc, 0.65) + 0.8;
  float low = -h.y * arc + 2.6 * arc;
  float s = b * smoothstep(-0.06, 0.1, u) * (1.0 - smoothstep(0.93, 1.1, u));
  float c = mix(top, low, s);
  const float LASH = 3.6; const float SKIN = 6.0;
  if (v > top + SKIN || v < c - LASH) return p;
  float src = v >= c ? top + (v - c) * SKIN / max(top + SKIN - c, 0.01) : top + (v - c);
  return p + up * (src - v);
}
vec4 look(vec2 uv) {
  vec4 a = texture(uA, uv);
  return uMix > 0.0 ? mix(a, texture(uB, uv), uMix) : a;
}
void main() {
  vec2 p = vPx;
  if (uShadow > 0.0) { // 身后那团暗：用很糊的透明度画，把人从背景里托出来
    float a = textureLod(uA, p / SIZE, 5.0).a * uShadow * uAlpha;
    o = vec4(0.0, 0.0, 0.0, a); return;
  }
  if (uBlink > 0.0 && p.y < 420.0) { p = lid(p, uEyes[0], uLids[0], uBlink); p = lid(p, uEyes[1], uLids[1], uBlink); }
  vec2 uv = p / SIZE;
  vec4 t = look(uv);
  if (uSmear != 0.0) { vec4 m = t; for (int i = 1; i < 6; i++) m += look(uv + vec2(uSmear * (float(i) / 5.0 - 0.5), 0.0)); t = m / 6.0; }
  if (t.a < 0.004) discard;
  vec3 c = t.rgb / t.a;
  float lum = dot(c, vec3(0.299, 0.587, 0.114));
  vec2 k = vec2(uKeyDir.x, -uKeyDir.y);
  // 体积：很糊的透明度梯度当法线，再加一层从受光侧到背光侧的大过渡
  float e = 0.03;
  vec2 n = vec2(textureLod(uA, uv - vec2(e, 0.0), 5.0).a - textureLod(uA, uv + vec2(e, 0.0), 5.0).a,
                textureLod(uA, uv - vec2(0.0, e * 0.67), 5.0).a - textureLod(uA, uv + vec2(0.0, e * 0.67), 5.0).a);
  float side = clamp(dot((uv - vec2(0.52, 0.32)) * vec2(1.9, 1.0), k), -1.0, 1.0);
  float lit = clamp(0.5 + 0.5 * side + dot(n, k) * 0.9, 0.0, 1.4);
  vec3 r = c * (uAmb * (0.94 + 0.06 * uFlick) + uKey.rgb * uKey.a * lit * uFlick - vec3(uKey.a * 0.22));
  // 轮廓光：朝光那一侧，透明度在几像素外就断掉的地方
  float near = textureLod(uA, uv + k * vec2(0.012, 0.008), 1.5).a;
  float far = textureLod(uA, uv + k * vec2(0.034, 0.023), 3.5).a;
  float rim = clamp(1.0 - near, 0.0, 1.0) * 0.85 + clamp(1.0 - far, 0.0, 1.0) * 0.3;
  r += uRimC * uRimK * uFlick * rim * (0.22 + 0.95 * lum);
  // 背景的颜色从边缘漫进来
  float inner = textureLod(uA, uv, 3.6).a;
  vec3 back = texture(uBack, vec2(vScreen.x, 1.0 - vScreen.y)).rgb;
  r = mix(r, back, clamp((1.0 - inner) * uWrap, 0.0, 0.6));
  r *= mix(1.0, uFloor, smoothstep(0.42, 0.86, uv.y));
  float g = dot(r, vec3(0.299, 0.587, 0.114));
  r = mix(r, mix(vec3(g), r, 0.86) * mix(vec3(1.0), uGlow, 0.35), 1.0 - uDim) * mix(0.72, 1.0, uDim);
  o = vec4(clamp(r, 0.0, 1.0), 1.0) * t.a * uAlpha;
}`;

// 前景贴片
export const FG_VS = `${HEAD}
uniform vec2 uStage; uniform vec4 uBox; uniform vec4 uSway; uniform vec2 uFlip; out vec2 vUv;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vUv = mix(q, 1.0 - q, uFlip);
  // uSway：横向摆幅、竖向摆幅、离哪条边越远摆得越多（0 上 1 下 / 0 左 1 右）
  float far = mix(q.y, 1.0 - q.y, uSway.z);
  vec2 s = uBox.xy + q * uBox.zw + uSway.xy * far * far;
  gl_Position = vec4(s / uStage * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
export const FG_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec3 uTint; uniform vec3 uFx; uniform float uLod;
void main() {
  // 焦外：十六次采样铺满一个圆盘，相邻两次的间距小于这一级贴图的一个像素，叠起来是一片匀的虚影，不留网点
  vec2 d = uLod * 4.2 / vec2(textureSize(uTex, 0));
  vec4 t = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 16.0);
    t += textureLod(uTex, vUv + vec2(cos(a), sin(a)) * r * d, uLod + 0.35);
  }
  t *= 0.0625;
  vec3 c = t.rgb * uTint;
  if (uFx.y > 0.0) { // 烛台：火苗随灯跳
    vec2 q = (vUv - vec2(0.525, 0.27)) * vec2(0.77, 1.0);
    float r = length(q);
    c = t.rgb * mix(uTint, vec3(1.25, 1.1, 0.9), exp(-r * r * 40.0));
    float glow = exp(-r * r * 26.0) * 0.42 + exp(-r * r * 260.0) * 0.8;
    // 封顶在暖黄：冲成纯白之后，被文本框的墨色一压就发青
    float a = clamp(t.a + glow * uFx.y * 0.8, 0.0, 1.0);
    float heat = clamp(dot(c, vec3(0.45, 0.45, 0.1)) * 0.75 + glow * uFx.y * 0.35, 0.0, 1.0);
    vec3 cap = mix(vec3(1.0, 0.5, 0.17), vec3(1.0, 0.86, 0.6), smoothstep(0.35, 1.0, heat));
    c = min(c + vec3(1.0, 0.62, 0.28) * glow * uFx.y * 0.5, cap * a);
    o = vec4(c, a) * uFx.x; return;
  }
  o = vec4(c, t.a) * uFx.x;
}`;

// 粒子：花瓣、雨丝、浮尘、火星、流萤。一个四边形一颗，形状在这里画
export const DOT_VS = `${HEAD}
layout(location = 0) in vec4 aBox; layout(location = 1) in vec4 aCol; layout(location = 2) in vec4 aShape;
uniform vec2 uStage; out vec2 vQ; out vec4 vC; flat out float vK; out float vSoft;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vQ = q; vC = aCol; vK = aShape.x; vSoft = aShape.z;
  vec2 r = q * aBox.zw; float s = sin(aShape.y), c = cos(aShape.y);
  vec2 p = aBox.xy + vec2(c * r.x - s * r.y, s * r.x + c * r.y);
  gl_Position = vec4(p / uStage * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0);
}`;
export const DOT_FS = `${HEAD}
in vec2 vQ; in vec4 vC; flat in float vK; in float vSoft; out vec4 o;
void main() {
  float a;
  if (vK < 0.5) { // 花瓣：上圆下尖，尖端缺一口
    float w = 0.86 * sqrt(max(0.0, 1.0 - vQ.y * vQ.y)) * (0.78 - 0.24 * vQ.y);
    float d = abs(vQ.x) - w + 0.22 * smoothstep(0.3, 0.0, abs(vQ.x)) * smoothstep(-0.55, -1.0, vQ.y);
    a = smoothstep(0.02 + vSoft, -0.06 - vSoft, d);
  } else if (vK < 1.5) a = (1.0 - vQ.x * vQ.x) * smoothstep(-1.0, 0.7, vQ.y) * smoothstep(1.0, 0.9, vQ.y); // 雨丝
  else { float r = dot(vQ, vQ); a = vK < 2.5 ? exp(-r * 4.5) * step(r, 1.0) : (exp(-r * 22.0) + 0.35 * exp(-r * 4.0)) * step(r, 1.0); }
  float add = vK > 2.5 ? 0.0 : 1.0; // 火星与流萤是发光的，直接叠加
  o = vec4(vC.rgb * vC.a * a, vC.a * a * add);
}`;

// 转场遮罩。先把整张场景乘上遮罩（被墨吃掉的地方露出下面的 CG 或过场），再把墨边或灯火边画上去。
// 两张画从不互相透过：交界处永远隔着一道不透明的墨或光。
export const WIPE_FS = `${HEAD}
in vec2 vS; in vec2 vP; out vec4 o;
uniform sampler2D uNoise; uniform vec2 uStage; uniform vec2 uFrom; uniform float uP; uniform int uKind, uPass, uInv;
void main() {
  float asp = uStage.x / uStage.y;
  vec2 q = vec2(vS.x * asp, vS.y);
  float n = texture(uNoise, q * 0.55).r * 0.62 + texture(uNoise, q * 1.7 + 0.31).g * 0.28 + texture(uNoise, q * 5.0).b * 0.1;
  float T, band;
  if (uKind == 0) { T = length((vS - uFrom) * vec2(asp, 1.0)) / length(vec2(asp, 1.0)) * 0.95 + (n - 0.5) * 0.62 + 0.06; band = 0.16; }
  else { T = vS.x * 0.84 + (1.0 - vS.y) * 0.12 + (texture(uNoise, vS * vec2(0.5, 0.4)).r - 0.5) * 0.16; band = 0.13; }
  float s = uP * (1.0 + band * 2.0 + 0.24) - band - 0.12 - T; // >0：这里已经换过去了
  if (uPass == 0) { float past = step(0.0, s); o = vec4(uInv == 1 ? past : 1.0 - past); return; } // 乘进场景
  if (uPass == 2) { // 两层都是网页图层时：墨整屏盖上（uP 到 1）再退去
    float a = uInv == 1 ? 1.0 - smoothstep(0.0, band, s) : smoothstep(-band, 0.0, s);
    vec3 ink = mix(vec3(0.035, 0.04, 0.075), vec3(0.10, 0.10, 0.17), n);
    o = vec4(ink * a, a); return;
  }
  if (uKind == 0) {
    float a = smoothstep(-band, -band * 0.25, s) * (1.0 - smoothstep(band * 0.2, band * 1.15, s));
    vec3 ink = mix(vec3(0.03, 0.035, 0.07), vec3(0.11, 0.11, 0.19), n);
    float ember = exp(-pow((s - band * 0.75) / (band * 0.16), 2.0)) * smoothstep(0.42, 0.7, n);
    o = vec4(ink * a + vec3(1.0, 0.6, 0.26) * ember * 0.5, a);
  } else {
    float a = exp(-s * s * 170.0) * 0.94;
    vec3 lamp = vec3(0.97, 0.71, 0.42);
    float halo = exp(-abs(s) * 7.0) * 0.32 * smoothstep(0.0, 0.12, uP) * smoothstep(1.0, 0.86, uP);
    o = vec4(lamp * a + vec3(0.95, 0.55, 0.24) * halo, a);
  }
}`;
