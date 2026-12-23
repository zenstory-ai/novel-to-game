// 叠层画布：标题、开场与结局共用的 WebGL2 小画师。每层是一张图加一种动法——火舌、云流、衣带、瀑布，
// 另有贴地火墙与「烈火退成灰、灰洗成雨后」的整景。拿不到 WebGL2 就返回 null，由调用处摆静止的图。

import { image } from '../core/assets.js';
import { pacer } from '../core/dom.js';

const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}`;

// 画布像素坐标，左上为原点；uTurn：转角与转轴
const VS = `#version 300 es
precision highp float;uniform vec4 uBox;uniform vec2 uView;uniform vec3 uTurn;out vec2 v;
void main(){v=vec2(gl_VertexID&1,gl_VertexID>>1);vec2 p=uBox.xy+v*uBox.zw-uTurn.yz;float c=cos(uTurn.x),s=sin(uTurn.x);p=vec2(c*p.x-s*p.y,s*p.x+c*p.y)+uTurn.yz;gl_Position=vec4(p.x/uView.x*2.-1.,1.-p.y/uView.y*2.,0,1);}`;

const FS_LAYER = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${NOISE}
uniform sampler2D uTex;uniform vec4 uCut,uP;uniform vec2 uSize;uniform vec3 uTint;uniform float uT,uA,uAdd;uniform int uKind;uniform vec4 uRag[3];uniform vec4 uSway[3];
vec4 tx(vec2 p){vec2 e=step(vec2(0),p)*step(p,vec2(1));return texture(uTex,uCut.xy+clamp(p,0.,1.)*uCut.zw)*e.x*e.y;}
vec4 flow(vec2 p,vec2 by,float rate){float a=fract(uT*rate),b=fract(a+.5);return tx(p-by*(a-.5))*(1.-abs(2.*a-1.))+tx(p-by*(b-.5))*(1.-abs(2.*b-1.));}
void main(){
  vec4 c;vec2 q=v*uSize;
  if(uKind==1){ // 火：两相上升，再让噪声牵着扭；左上的烟走得慢
    float smoke=smoothstep(.56,.2,v.x)*smoothstep(.6,.2,v.y),sp=1.-.72*smoke;
    vec2 w=vec2(vn(vec2(q.x*.021,q.y*.017+uT*1.7*sp)),vn(vec2(q.x*.025+9.,q.y*.019+uT*2.1*sp)))-.5;
    w+=.5*(vec2(vn(q*.055+vec2(0,uT*3.9*sp)),vn(q*.05+vec2(5,uT*4.4*sp)))-.5);
    c=flow(v+w*uP.x*vec2(1.,1.5)/uSize,vec2(.12,-1.)*uP.y/uSize,mix(.62,.16,smoke));
    float beat=vn(q*.011+vec2(uT*.9,uT*1.6));c.rgb*=1.+(beat-.45)*uP.z*(1.-smoke);c*=smoothstep(0.,uP.w,v.y);
  }else if(uKind==2){ // 云：缓缓横流
    vec2 w=vec2(vn(q*.009+uT*.05),vn(q*.011-uT*.06))-.5;c=flow(v+w*uP.w/uSize,uP.xy/uSize,uP.z);
  }else if(uKind==3){ // 衣带与尾巴：离根越远摆得越开
    vec2 d=vec2(0);
    for(int i=0;i<3;i++){vec4 r=uRag[i],s=uSway[i];bool up=s.w>.5;float a=up?q.y-r.y:q.x-r.x,b=up?q.x-r.x:q.y-r.y;
      float k=clamp(a/r.z,0.,1.),m=smoothstep(r.w,r.w*.84,abs(b))*k*sqrt(k);float g=s.x*m*(sin(k*s.y-uT*s.z)+.4*sin(k*s.y*2.3-uT*s.z*1.7+1.3));
      d+=up?vec2(g,abs(g)*.12):vec2(abs(g)*.3,g);}
    c=tx(v+d/uSize);
  }else if(uKind==4){ // 火星
    float r=length(v*2.-1.);float a=smoothstep(1.,.1,r);c=vec4(uTint*a*a+vec3(1.,.86,.55)*smoothstep(.34,.0,r),a*a);
  }else if(uKind==5){ // 色罩：uP 是左上、右上、左下、右下四角的浓淡
    float a=mix(mix(uP.x,uP.y,v.x),mix(uP.z,uP.w,v.x),v.y);c=vec4(uTint*a,a);
  }else if(uKind==6){ // 远山：瀑布一小块往下走，其余不动
    vec2 r=(v-uP.xy)/uP.zw;float m=smoothstep(1.,.55,abs(r.x))*smoothstep(1.,.7,abs(r.y));
    c=m>.002?mix(tx(v),flow(v,vec2(0.,26.)/uSize,.8),m):tx(v);
  }else c=tx(v);
  if(uKind!=4&&uKind!=5)c.rgb*=uTint;
  c*=uA;c.a*=1.-uAdd;o=c;}`;

// 贴地火墙：彩绘火舌按上升的噪声牵扯。由左到右近大远小；uHeat 是沿线七段各剩几分火
const FS_BLAZE = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${NOISE}uniform sampler2D uTex;uniform float uT,uA,uWide,uSeed;uniform vec2 uTall;uniform vec3 uTint;uniform float uHeat[7];
float heat(float u){float x=clamp(u*7.-.5,0.,6.);int i=int(floor(x));return mix(uHeat[i],uHeat[min(i+1,6)],smoothstep(.2,.8,fract(x)));}
vec4 lick(float X,float h,float seed,float sc){
  float n1=vn(vec2(X*1.7+seed,h*2.6-uT*2.3)),n2=vn(vec2(X*4.6+seed*3.,h*5.2-uT*4.1));
  vec2 p=vec2(X*sc*.2+seed*.37,h/(.8+.34*vn(vec2(X*.9+seed*5.,uT*.9))));
  p.x+=((n1-.5)*.050+(n2-.5)*.018)*smoothstep(0.,.5,h);p.y+=(n1-.5)*.20*smoothstep(.05,.7,h)+(n2-.5)*.06*h;
  if(p.y>1.||p.y<0.)return vec4(0);return texture(uTex,vec2(p.x,1.-p.y))*smoothstep(1.,.93,p.y);}
void main(){
  float k=heat(v.x);if(k<.02)discard;float r=uTall.y/uTall.x,H=mix(uTall.x,uTall.y,v.x);
  float X=uWide*(abs(r-1.)<.01?v.x:log(1.+(r-1.)*v.x)/(r-1.));H*=.58+.62*vn(vec2(X*.31+uSeed*2.3,uT*.35));float h=(1.-v.y)/(H*mix(.25,1.,k))-.12*vn(vec2(X*1.1+uSeed,2.))-.05*vn(vec2(X*4.,5.));if(h>1.25)discard;
  vec4 b=lick(X,h/.98,uSeed+2.7,1.25),f=lick(X+.7,h/.8,uSeed,1.6);b.rgb*=vec3(.86,.66,.62);vec4 c=f+b*(1.-f.a);
  c.rgb*=(.94+.14*vn(vec2(uT*5.,X*.6)))*uTint;o=c*uA*smoothstep(0.,.18,k)*smoothstep(.0,.05+.05*vn(vec2(X*3.,uT*3.)),h)*smoothstep(0.,.02,v.x)*smoothstep(1.,.8+.16*vn(vec2(h*5.-uT*2.2,uSeed)),v.x);}`;

// 火焰山整景：同一构图的烈火、灰烬、雨后三张底图。uFront 是火线由近（左）及远退去的进度；
// uWash 是雨后天色；火根只借烈火图里画着火舌的那些像素，不出圆孔
const FS_SCENE = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${NOISE}uniform sampler2D uFire,uMask,uAsh,uRain;uniform vec4 uCut;uniform float uT,uA,uFront,uWash,uDusk,uHaze,uMove,uHeat[7],uNear,uFar,uFade,uRise;
float heat(float u){float x=clamp((u-uNear)/(uFar-uNear)*7.-.5,0.,6.);int i=int(floor(x));return mix(uHeat[i],uHeat[min(i+1,6)],smoothstep(.25,.75,fract(x)));}
void main(){
  vec2 u=uCut.xy+v*uCut.zw,q=u*vec2(1536.,1024.);
  vec3 m=texture(uMask,u).rgb;vec2 w=vec2(vn(vec2(q.x*.03,q.y*.016+uT*2.1)),vn(vec2(q.x*.034+7.,q.y*.026+uT*2.8)))-.5;
  vec2 fu=u+w*vec2(12.,22.)*m.r*uMove/vec2(1536.,1024.);
  float pulse=.5+uMove*(.22*sin(uT*6.3)+.45*(vn(vec2(uT*4.3,1.))-.5));
  vec3 fire=texture(uFire,fu).rgb;fire*=1.+m.g*(pulse-.45)*.42;fire+=m.r*vec3(.16,.08,.02)*(pulse-.4);
  vec3 c=fire;
  float edge=0.;
  if(uFront>.001){
    float n=vn(q*.011)*.6+vn(q*.034)*.3+vn(q*.09)*.1;float d=u.x*.8+(1.-u.y)*.12+(n-.5)*.34;float s=uFront*1.5-.2-d;
    float gone=smoothstep(0.,.11,s);edge=smoothstep(-.09,0.,s)*smoothstep(.16,.02,s);
    vec3 cold=mix(texture(uAsh,u).rgb,texture(uRain,u).rgb,uWash);
    vec2 z=q*vec2(.0036,.0075)+vec2(-uT*.12,uT*.02);z+=.9*vec2(vn(z*1.7+3.),vn(z*1.7+8.));float puff=vn(z)*.5+vn(z*2.3)*.28+vn(z*5.1)*.14+vn(z*11.)*.08;
    cold=mix(cold,mix(vec3(.60,.56,.52),vec3(.74,.70,.65),puff),uHaze*(.42+.45*smoothstep(.25,.75,puff))*smoothstep(1.05,.5,u.y));
    float k=heat(u.x)*smoothstep(uFar+uFade,uFar,u.x);
    float lick=m.r*(1.-smoothstep(.39,.42,u.x)*smoothstep(.44,.38,u.y)); // 崖顶那簇够不着山脚的火不算火根
    lick*=uRise;m.g*=mix(smoothstep(.36,.64,u.y),1.,uRise); // 火另摆在身前空地上时，崖上不留火，只把山脚映亮
    if(k>.01){float lit=clamp(k*1.25,0.,1.);cold*=1.-uDusk*.42;cold=mix(cold,fire,smoothstep(.12,.55,lick)*smoothstep(0.,.5,k-.55*(1.-lick)*(.4+n)));cold+=cold*vec3(1.5,.52,.1)*(m.g*.9)*lit*(.75+.5*pulse);}
    else cold*=1.-uDusk*.42;
    c=mix(fire,cold,gone);c+=edge*vec3(.95,.36,.08)*(.1+.9*max(m.r,m.g*.8))*(1.-gone*.6);
  }
  o=vec4(c,1.)*uA;}`;

export function createPainter(canvas, { sharp = 1.5 } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const progs = {};
  function build(name, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0; i < n; i += 1) { const nm = gl.getActiveUniform(p, i).name; u[nm.replace('[0]', '')] = gl.getUniformLocation(p, nm); }
    progs[name] = { p, u };
  }
  try { build('layer', FS_LAYER); build('blaze', FS_BLAZE); build('scene', FS_SCENE); } catch (err) { console.warn('叠层画布的着色器不可用，改摆静止的图', err); return null; }
  gl.bindVertexArray(gl.createVertexArray());
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  const pics = new Map();
  let w = 0, h = 0, k = 1, now = null, alive = true, gone = false;
  function resize() {
    const r = canvas.getBoundingClientRect(); if (!r.width) return;
    w = canvas.clientWidth; h = canvas.clientHeight; k = Math.min(window.devicePixelRatio || 1, sharp);
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  }
  const ro = new ResizeObserver(() => { resize(); api.onresize?.(); });
  const use = (name) => { const g = progs[name]; if (now !== name) { gl.useProgram(g.p); gl.uniform2f(g.u.uView, w, h); now = name; } return g.u; };
  const bind = (unit, key, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, pics.get(key)?.t ?? null); gl.uniform1i(loc, unit); };
  const lost = (e) => { e.preventDefault(); alive = false; api.onlost?.(); };
  canvas.addEventListener('webglcontextlost', lost);

  const NONE = new Float32Array(12);
  const api = {
    get w() { return w; }, get h() { return h; }, get alive() { return alive; }, onresize: null, onlost: null,
    // list：{ 名字: 路径 }。wrapX 只给要横向平铺的火墙
    async load(list, { wrapX = [] } = {}) {
      await Promise.all(Object.entries(list).map(async ([key, src]) => {
        if (pics.has(key)) return;
        const img = await image(src);
        if (!alive || pics.has(key)) return;
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX.includes(key) ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        pics.set(key, { t, w: img.naturalWidth, h: img.naturalHeight });
      }));
    },
    begin() { now = null; gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
    // 一层图。box 是画布坐标 [x, y, w, h]；kind 见着色器；size 是动法所用的原图像素
    layer(key, box, { kind = 0, a = 1, t = 0, p = [0, 0, 0, 0], cut = [0, 0, 1, 1], tint = [1, 1, 1], add = 0, size = null, turn = null, rag = null, sway = null } = {}) {
      if (a <= 0.003 || box[0] > w || box[1] > h || box[0] + box[2] < 0 || box[1] + box[3] < 0) { if (!turn) return; }
      const u = use('layer'), pic = pics.get(key);
      if (key) { if (!pic) return; bind(0, key, u.uTex); }
      gl.uniform4f(u.uBox, ...box); gl.uniform3f(u.uTurn, ...(turn ?? [0, 0, 0])); gl.uniform4f(u.uCut, ...cut); gl.uniform4f(u.uP, ...p);
      gl.uniform2f(u.uSize, ...(size ?? [pic?.w ?? 1, pic?.h ?? 1])); gl.uniform3f(u.uTint, ...tint);
      gl.uniform1f(u.uT, t); gl.uniform1f(u.uA, a); gl.uniform1f(u.uAdd, add); gl.uniform1i(u.uKind, kind);
      if (kind === 3) { gl.uniform4fv(u.uRag, rag ?? NONE); gl.uniform4fv(u.uSway, sway ?? NONE); }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    blaze(key, box, { t = 0, a = 1, wide = 8, seed = 0, tall = [1, 1], heat, tint = [1, 1, 1], turn = null }) {
      if (!pics.has(key) || a <= 0.003) return;
      const u = use('blaze'); bind(0, key, u.uTex);
      gl.uniform4f(u.uBox, ...box); gl.uniform3f(u.uTurn, ...(turn ?? [0, 0, 0])); gl.uniform1f(u.uT, t); gl.uniform1f(u.uA, a); gl.uniform1f(u.uWide, wide); gl.uniform1f(u.uSeed, seed);
      gl.uniform2f(u.uTall, ...tall); gl.uniform3f(u.uTint, ...tint); gl.uniform1fv(u.uHeat, heat);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    // cut：画布取底图的哪一块（归一化）
    scene({ fire, mask, ash, rain }, { cut, t = 0, a = 1, front = 0, wash = 0, dusk = 0, haze = 0, move = 1, heat = ZERO, near = 0, far = 0.7, fade = 0.08, rise = 1 }) {
      const u = use('scene');
      bind(0, fire, u.uFire); bind(1, mask, u.uMask); bind(2, ash, u.uAsh); bind(3, rain, u.uRain);
      gl.uniform4f(u.uBox, 0, 0, w, h); gl.uniform3f(u.uTurn, 0, 0, 0); gl.uniform4f(u.uCut, ...cut);
      for (const [n, x] of [['uT', t], ['uA', a], ['uFront', front], ['uWash', wash], ['uDusk', dusk], ['uHaze', haze], ['uMove', move], ['uNear', near], ['uFar', far], ['uFade', fade], ['uRise', rise]]) gl.uniform1f(u[n], x);
      gl.uniform1fv(u.uHeat, heat);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() {
      if (gone) return; // 上下文丢了之后照样要收：观察器与监听还挂着
      gone = true; alive = false; ro.disconnect(); canvas.removeEventListener('webglcontextlost', lost);
      for (const { t } of pics.values()) gl.deleteTexture(t);
      pics.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
  const ZERO = new Float32Array(7);
  ro.observe(canvas); resize();
  return api;
}

// 每帧喂给 draw(秒, 与上一帧的间隔)。减弱动效时只在需要时画一张
export function runLoop(draw, { still = false } = {}) {
  let raf = 0, last = 0, t = 0, on = true;
  const due = pacer();
  const tick = (now) => { if (!on) return; if (!still && !due(now)) { raf = requestAnimationFrame(tick); return; } const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016); last = now; t += dt; draw(t, dt); if (!still) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  return { redraw() { if (still && on) { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); } }, stop() { on = false; cancelAnimationFrame(raf); } };
}
