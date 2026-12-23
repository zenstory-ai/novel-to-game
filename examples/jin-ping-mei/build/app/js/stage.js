// 舞台：把运行时的舞台状态画出来。场景（背景、天气、立绘、前景）由一张 WebGL 画布画（fx/scene-gl.js），
// CG 与剧情过场是它下面的网页图层；画布不可用时，场景退回网页里的背景图、2D 天气与静态立绘。
// 每张画面都是一个 16:9 的「画框」，由这里按视口算好位置：横屏铺满、按上沿对齐；竖屏裁成满幅，横向对准登记的焦点（story/framing.js）。
// 所以察言观色的细节框只要按百分比放进画框，任何宽高比下都对得上。成人画面与帘幕是另一路（html.bare）：版式照旧，竖屏完整显示、垫模糊底。
import { BG, CG, CAST, CUT, FILM, CURTAIN, spriteSrc } from './story/registry.js';
import { cgFocus, cgRest, cgSeats, cutFocus } from './story/framing.js';
import { settings, ageConfirmed } from './store.js';
import { audio } from './audio.js';
import { Particles } from './fx/particles.js';
import { SceneGL } from './fx/scene-gl.js';
import { toneUrl, fetchImage } from './fx/tone.js';

const FRAME = 16 / 9;
const $ = (sel) => document.querySelector(sel);
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');

export const calm = () => settings.calm || Boolean(reduced?.matches);
// 动态影像（过场与待机影像）能不能播
export const filmOk = () => settings.film && !calm();
export const cgAllowed = (id) => Boolean(id && CG[id] && (!CG[id].adult || (settings.adult && ageConfirmed())));
export const isPortrait = () => window.innerWidth / window.innerHeight < 0.8;

// 自定义属性里的 url() 会按样式表所在目录解析，所以先换成绝对地址
const cssUrl = (src) => `url("${new URL(src, document.baseURI).href}")`;

let els = null;
let weather = null;
let driftRaf = 0;
let scene = null; // WebGL 场景画布；null 时用网页图层
let shown = { bg: undefined, cg: undefined, cut: undefined };
let bgFront = 0;
let cutListeners = {};
let drawn = null; // 上一次 sync 的参数：转屏时在场的人要重新站位
let lately = []; // 最近登场或开过口的人，近的在前
let here = []; // 上一拍在场的人
// 过场影像停住的原因：菜单开着等（menu），字幕还没读完、停在镜头交界处等（hold），墨还没盖满（wipe）。都没有才播
const cutStop = { menu: false, hold: false, wipe: false };
const cutShouldPlay = () => !cutStop.menu && !cutStop.hold && !cutStop.wipe;
function applyCutPlay() {
  const v = els?.cutPic.querySelector('video');
  if (!v || v.ended) return;
  if (cutShouldPlay()) v.play().catch(() => {}); else v.pause();
}

function makePic(extra = '') {
  const pic = document.createElement('div');
  pic.className = `pic ${extra}`.trim();
  pic.innerHTML = '<img alt="" draggable="false">';
  return pic;
}

// 按画框比例把 .pic 放进它的图层：cover 铺满裁切，contain 完整显示
function fit(pic) {
  if (!pic) return;
  const box = (pic.closest('.plane') ?? els.stage).getBoundingClientRect();
  const contain = pic.dataset.fit === 'contain';
  const wide = box.width / box.height > FRAME;
  const w = contain === wide ? box.height * FRAME : box.width;
  const h = w / FRAME;
  Object.assign(pic.style, { transform: '', width: `${w}px`, height: `${h}px`, left: `${(box.width - w) / 2}px`, top: `${(box.height - h) / 2}px` });
}

// 全年龄的 CG 与过场：画框贴着上沿，多出来的裁在最下面那条墨里；view 是镜头，x 横向焦点（0…1），look 是凑近看的那一处
const TALL = 0.8; // 竖屏时画占屏高几成，下面化进墨色
const QUICK_BAR = 48; // 横屏最下面那条快捷栏，察言观色的细节不落进去
// box：察言观色时所有细节合起来占画面的哪一块 [x0,y0,x1,y1]，这时画框退到让它们全在屏内
const view = { cg: { x: 0.5, look: null, box: null }, cut: { x: 0.5, look: null, box: null } };
function frame(pic, v) {
  const W = els.stage.clientWidth;
  const H = els.stage.clientHeight;
  const portrait = isPortrait();
  let h = portrait ? H * TALL : H;
  if (v.box) { // 细节横着占多宽，画就退多远；竖屏不过半屏，下面留给细节的名字与看见的那句话
    h = W / (v.box[2] - v.box[0] + 0.04) / FRAME;
    h = portrait ? Math.min(H * 0.5, Math.max(H * 0.4, h)) : Math.min(H, h);
  }
  h = Math.max(h, W / FRAME);
  const w = h * FRAME;
  let x = portrait || v.box ? Math.min(0, Math.max(W - w, W / 2 - v.x * w)) : (W - w) / 2;
  let y = h > H ? (H - h) * 0.2 : 0;
  if (v.box && !portrait && h > H - QUICK_BAR) y = Math.max(H - h, Math.min(y, H - QUICK_BAR - v.box[3] * h));
  let z = 1;
  if (v.look) { // 凑近：那件东西摆到画面中上，放大到看得清，字留在它下面
    const [rx, ry, rw, rh] = v.look.map((n) => n / 100);
    z = Math.min(2.5, Math.max(1.55, Math.min((W * (portrait ? 0.62 : 0.34)) / (rw * w), (H * 0.4) / (rh * h))));
    x = Math.min(0, Math.max(W - w * z, W / 2 - (rx + rw / 2) * w * z));
    y = Math.min(0, Math.max(H * (portrait ? 0.7 : 1) - h * z, H * (portrait ? 0.35 : 0.41) - (ry + rh / 2) * h * z));
  }
  Object.assign(pic.style, { left: '0', top: '0', width: `${w}px`, height: `${h}px`, transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${z.toFixed(4)})` });
  v.at = { x, y, w: w * z, h: h * z, z };
  // 画的下沿落在哪：下沿化进墨色、竖屏的细节名字都跟着它
  if (v.box) {
    const css = els.stage.parentElement.style;
    css.setProperty('--look-h', `${Math.round(Math.min(y + h * z, H * (portrait && v.look ? 0.7 : 1)))}px`);
    if (!v.look) css.setProperty('--names-y', `${Math.round(h + 12)}px`); // 凑近时不跟着往下跑，在原处淡掉
  }
  return v.at;
}

function fitAll() {
  if (!els) return;
  const portrait = isPortrait();
  const turned = document.documentElement.classList.contains('portrait') !== portrait;
  document.documentElement.classList.toggle('portrait', portrait);
  for (const pic of els.bgPics) { pic.dataset.fit = 'cover'; fit(pic); }
  // 框里装的是成人画面或帘幕时照旧排法，直到换上别的画（淡出的那半秒也不许变形）
  if (els.cgPlane.classList.contains('bare')) { els.cgPic.dataset.fit = portrait ? 'contain' : 'cover'; fit(els.cgPic); } else frame(els.cgPic, view.cg);
  frame(els.cutPic, view.cut);
  weather?.resize();
  scene?.resize(els.stage.clientWidth, els.stage.clientHeight, portrait);
  if (turned && drawn && Object.keys(drawn[0].sprites).length > 1) stage.sync(drawn[0], { ...drawn[1], instant: true });
}

// 镜头对准谁。pan：同一张画里换人说话，横移过去；否则直接就位
function aim(pic, v, x, pan) {
  if (Math.abs(v.x - x) < 0.0005) return;
  v.x = x;
  pic.classList.toggle('pan', Boolean(pan) && !calm());
  frame(pic, v);
}

// 待机影像：压在那张静帧上循环，开播后淡入；不能播时静帧自己慢慢推近
function attachFilm(pic, id) {
  pic.querySelector('video.film')?.remove();
  pic.classList.remove('live', 'kb');
  const film = id && FILM[id];
  if (!id || calm()) return;
  if (!film || !settings.film) { pic.classList.add('kb'); return; }
  const v = document.createElement('video');
  v.className = 'film';
  Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', src: film.src });
  v.setAttribute('aria-hidden', 'true');
  v.addEventListener('playing', () => pic.classList.add('live'), { once: true });
  v.addEventListener('error', () => { v.remove(); pic.classList.remove('live'); pic.classList.add('kb'); }, { once: true });
  pic.append(v);
  v.play().catch(() => {});
}

function syncBg(stage, instant) {
  if (stage.bg === shown.bg) return;
  shown.bg = stage.bg;
  const next = els.bgPics[1 - bgFront];
  const prev = els.bgPics[bgFront];
  bgFront = 1 - bgFront;
  const src = stage.bg ? BG[stage.bg] : '';
  const img = next.querySelector('img');
  if (src) fetchImage(img, src); else { img.dataset.want = ''; img.src = ''; }
  img.hidden = !src;
  next.style.backgroundImage = toneUrl(stage.bg);
  next.dataset.id = stage.bg ?? '';
  const quick = instant || stage.bgFx === 'cut';
  for (const pic of [next, prev]) pic.classList.toggle('no-anim', quick);
  next.classList.add('on');
  prev.classList.remove('on');
  attachFilm(next, src ? stage.bg : null);
  setTimeout(() => { if (!prev.classList.contains('on')) attachFilm(prev, null); }, quick ? 0 : 1100);
  els.stage.dataset.night = /night|chamber(?!_day)|room|summer|rain|dawn/.test(stage.bg ?? '') ? 'yes' : 'no';
}

// 竖屏一屏只放得下两张脸：三个人在场时画正在说话的和刚登场、刚说过话的那一个，其余的先让开；两个人一左一右站，不管剧本给的是哪两个位置。
// 剧本里的在场状态不变，横屏照旧全画
function standing(state, speaker) {
  const ids = Object.keys(state.sprites);
  const mouth = [speaker, state.last?.who].find((who) => who && ids.includes(who));
  const fresh = ids.filter((who) => !here.includes(who)); // 刚登场的人先给人看见
  here = ids;
  lately = [...new Set([speaker, ...fresh, mouth, ...lately])].filter((who) => who && ids.includes(who));
  if (!isPortrait() || ids.length < 2) return state.sprites;
  const order = ['left', 'center', 'right'];
  return Object.fromEntries([...new Set([...lately, ...ids.reverse()])].slice(0, 2)
    .sort((a, b) => order.indexOf(state.sprites[a].pos) - order.indexOf(state.sprites[b].pos))
    .map((who, i) => [who, { ...state.sprites[who], pos: i ? 'right' : 'left' }]));
}

function syncSprites(stage, speaker, instant) {
  const layer = els.sprites;
  const want = stage.sprites;
  layer.dataset.count = Object.keys(want).length;
  for (const el of [...layer.children]) {
    if (want[el.dataset.who] || el.classList.contains('leaving')) continue;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), instant ? 0 : 420);
  }
  for (const [who, { pos, expr, pose = '' }] of Object.entries(want)) {
    let el = layer.querySelector(`.sprite[data-who="${who}"]:not(.leaving)`);
    if (!el) {
      el = document.createElement('div');
      el.className = `sprite entering${instant ? ' no-anim' : ''}`;
      el.dataset.who = who;
      el.dataset.expr = expr;
      el.dataset.pose = pose;
      el.style.setProperty('--glow', CAST[who].glow);
      el.innerHTML = `<img alt="${CAST[who].full}" draggable="false" src="${spriteSrc(who, expr, pose)}">`;
      layer.append(el);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('entering', 'no-anim')));
    }
    el.dataset.pos = pos;
    if (el.dataset.expr !== expr || el.dataset.pose !== pose) {
      // 换表情：新差分叠在旧的上面淡入，身体逐像素对齐所以只看见脸在变
      const old = [...el.querySelectorAll('img')];
      const img = document.createElement('img');
      img.alt = CAST[who].full;
      img.draggable = false;
      img.className = 'swap';
      img.src = spriteSrc(who, expr, pose);
      el.append(img);
      requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('in')));
      setTimeout(() => { old.forEach((o) => o.remove()); img.className = ''; }, instant ? 0 : 280);
      const startled = expr === 'surprised' && el.dataset.expr !== expr;
      Object.assign(el.dataset, { expr, pose });
      if (startled && !instant && !calm()) replay(el, 'jolt');
    }
    const speaking = Boolean(speaker && speaker === who);
    el.classList.toggle('speaking', speaking);
    el.classList.toggle('dim', Boolean(speaker && CAST[speaker] && !speaking));
  }
}

function syncCg(stage, speaker) {
  const pic = els.cgPic;
  const adult = Boolean(CG[stage.cg]?.adult);
  const x = stage.cg && !adult ? cgFocus(stage.cg, speaker) : undefined;
  if (stage.cg === shown.cg) { if (x !== undefined) aim(pic, view.cg, x / 100, true); return; }
  if (stage.cg && !adult) view.cg.x = (x ?? cgRest(stage.cg)) / 100;
  shown.cg = stage.cg;
  els.stage.classList.toggle('cg-on', Boolean(stage.cg));
  if (!stage.cg) {
    els.cgPlane.classList.remove('on');
    setTimeout(() => { if (!els.cgPlane.classList.contains('on')) attachFilm(pic, null); }, 700);
    return;
  }
  // 成人 CG 只在年龄确认且设置开启时才请求；否则挂帘幕
  const ok = cgAllowed(stage.cg);
  const src = ok ? CG[stage.cg].src : CURTAIN;
  const img = pic.querySelector('img');
  if (adult) { img.dataset.want = ''; img.src = src; } else fetchImage(img, src);
  pic.style.backgroundImage = adult ? '' : toneUrl(stage.bg);
  pic.classList.toggle('focus-right', ok && CG[stage.cg].focus === 'right');
  els.cgPlane.classList.toggle('veiled', !ok);
  els.cgPlane.style.setProperty('--backdrop', cssUrl(src));
  view.cg.look = null;
  view.cg.box = null;
  els.cgPic.classList.remove('pan');
  els.cgPlane.classList.toggle('bare', adult);
  fitAll();
  els.cgPlane.classList.add('on');
  attachFilm(pic, ok && !CG[stage.cg].adult ? stage.cg : null);
}

// 剧情过场：有声、只播一次，播完停在末帧。instant（读档、回退、快进）或影像不可用时直接显示末帧定格。
function syncCut(stage, instant) {
  if (stage.cut === shown.cut) return;
  shown.cut = stage.cut;
  const pic = els.cutPic;
  const plane = els.cutPlane;
  const old = pic.querySelector('video');
  pic.querySelector('canvas')?.remove();
  if (old) {
    // 影像没演完就被跳过：留住眼前这一帧到转场结束，不闪一下末帧
    if (scene && !old.ended && !instant && !calm()) freeze(pic, old);
    old.pause(); old.removeAttribute('src'); old.load(); old.remove();
    URL.revokeObjectURL(blobUrl); blobUrl = '';
  }
  audio.duck(false);
  els.stage.classList.toggle('cut-on', Boolean(stage.cut));
  plane.classList.remove('ended', 'live', 'held');
  cutStop.hold = false;
  cutStop.wipe = false;
  if (!scene || stage.cut) pic.classList.remove('kb');
  if (!stage.cut || !CUT[stage.cut]) { plane.classList.remove('on'); cutListeners.gone?.(); return; }
  const cut = CUT[stage.cut];
  pic.querySelector('canvas')?.remove();
  fetchImage(pic.querySelector('img'), cut.poster);
  pic.style.backgroundImage = toneUrl(stage.bg);
  aim(pic, view.cut, cutFocus(stage.cut, 0) / 100, false);
  plane.classList.toggle('no-anim', Boolean(instant));
  plane.classList.add('on');
  const still = () => {
    aim(pic, view.cut, cutFocus(stage.cut, 99) / 100, false);
    plane.classList.add('ended');
    plane.classList.remove('live');
    if (!calm()) pic.classList.add('kb');
    audio.duck(false);
  };
  if (instant || !filmOk()) { still(); return; }
  const v = document.createElement('video');
  Object.assign(v, { playsInline: true, preload: 'auto', src: cut.src });
  audio.applyVoice(v);
  v.addEventListener('playing', () => { plane.classList.add('live'); audio.duck(!v.muted && audio.isVoiceEnabled()); });
  v.addEventListener('pause', () => { audio.duck(false); });
  v.addEventListener('ended', () => { still(); cutListeners.ended?.(); }, { once: true });
  v.addEventListener('error', () => { v.remove(); still(); cutListeners.ended?.(); }, { once: true });
  pic.append(v);
  // 有声自动播放被浏览器拦下时改成静音播，画面照常演完。
  // 只认「不许自动播放」这一种拒绝：菜单恰好在 play() 落定之前打开时，pause() 也会让它以 AbortError 落空，那时不该再播起来
  if (!cutShouldPlay()) return;
  v.play().catch((err) => {
    if (err?.name !== 'NotAllowedError' || !v.isConnected) return;
    v.dataset.autoplayMuted = '1';
    v.muted = true;
    audio.duck(false);
    if (cutShouldPlay()) v.play().catch(() => { v.remove(); still(); cutListeners.ended?.(); });
  });
}

// 把影像眼前这一帧画下来压在画框里
function freeze(pic, v) {
  if (v.readyState < 2) return null;
  const c = document.createElement('canvas');
  c.width = v.videoWidth;
  c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  pic.append(c);
  return c;
}

let blobUrl = '';
// 让过场影像跳到第 t 秒。有的静态服务器不支持分段请求（python3 -m http.server 就是），影像报不出可跳播的范围，
// 直接设 currentTime 会跳回开头、画面从此落在字幕后面。这时把整段取回来换成本地地址再跳，换的工夫用眼前这一帧垫着。
async function seekCut(v, t) {
  const range = v.seekable;
  if (range.length && range.end(range.length - 1) >= Math.min(t, (v.duration || t) - 0.05)) { v.currentTime = t; return; }
  if (v.dataset.seeking) { v.dataset.seeking = t; return; }
  v.dataset.seeking = t;
  const src = v.currentSrc || v.src;
  const cover = freeze(els.cutPic, v);
  const done = () => { cover?.remove(); delete v.dataset.seeking; };
  try {
    const url = URL.createObjectURL(await (await fetch(src)).blob());
    if (!v.isConnected) { URL.revokeObjectURL(url); done(); return; }
    blobUrl = url;
    v.addEventListener('loadedmetadata', () => { v.currentTime = Number(v.dataset.seeking); applyCutPlay(); }, { once: true });
    v.addEventListener('seeked', done, { once: true });
    v.src = url;
  } catch { done(); }
}

// ---------- 转场 ----------
// 场景、CG、过场三者之间换手。画布在最上面：离开场景时画布被墨或灯火一口口吃掉、露出下面的图层，回到场景时反过来；
// CG 与过场互换时墨整屏盖上再退去。两张画从不互相透过。成人画面与帘幕不走这里，照原来的样子淡入。
const layerOf = (s) => (s.cut && CUT[s.cut] ? 'cut' : s.cg ? (CG[s.cg]?.adult ? 'bare' : 'cg') : 'scene');
function handOver(from, to, quick) {
  const { cgPlane, cutPlane } = els;
  if (from === to) return;
  for (const p of [cgPlane, cutPlane]) p.classList.remove('swap', 'linger', 'pending');
  const planes = { cg: cgPlane, cut: cutPlane, bare: cgPlane };
  const bare = from === 'bare' || to === 'bare';
  els.stage.classList.toggle('bare', bare);
  if (bare) { scene.yield(to === 'scene'); return; }
  if (quick) { scene.finishWipe(); planes[to]?.classList.add('swap'); scene.show(to === 'scene'); return; }
  if (to === 'scene') {
    planes[from].classList.add('linger');
    scene.startWipe('in', 'lamp', { onEnd: () => { planes[from].classList.remove('linger'); els.cutPic.querySelector('canvas')?.remove(); } });
  } else if (from === 'scene') {
    planes[to].classList.add('swap');
    // 过场等第一帧真的演起来再揭开
    const v = to === 'cut' && els.cutPic.querySelector('video');
    scene.startWipe('out', to === 'cut' ? 'ink' : 'lamp', { until: v ? new Promise((ok) => { v.addEventListener('playing', ok, { once: true }); v.addEventListener('error', ok, { once: true }); }) : to === 'cg' ? els.cgPic.querySelector('img').decode().catch(() => {}) : null });
  } else {
    planes[from].classList.add('linger');
    planes[to].classList.add('swap', 'pending');
    cutStop.wipe = to === 'cut';
    applyCutPlay();
    scene.startWipe('cover', 'ink', { onMid: () => {
      planes[from].classList.remove('linger');
      planes[to].classList.remove('pending');
      els.cutPic.querySelector('canvas')?.remove();
      cutStop.wipe = false;
      applyCutPlay();
    } });
  }
}

function replay(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

const imageCache = new Map();
function loadImage(src) {
  if (!imageCache.has(src)) {
    imageCache.set(src, new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => { imageCache.delete(src); resolve(null); };
      img.src = src;
    }));
  }
  return imageCache.get(src);
}

export const stage = {
  // 场景画布（没有就是 null）；验证脚本据此量帧
  get scene() { return scene; },
  init() {
    const root = $('#stage');
    root.innerHTML = `
      <div id="scene">
        <div class="plane" id="bg-plane"></div>
        <canvas id="weather" aria-hidden="true"></canvas>
        <div id="sprites"></div>
      </div>
      <div class="plane" id="cg-plane"></div>
      <div class="plane" id="cut-plane"></div>
      <canvas id="scene-gl" aria-hidden="true"></canvas>
      <div id="shade"></div>`;
    els = {
      stage: root, scene: $('#scene'), sprites: $('#sprites'), cgPlane: $('#cg-plane'), cutPlane: $('#cut-plane'),
      bgPics: [makePic(), makePic()], cgPic: makePic(), cutPic: makePic(),
    };
    $('#bg-plane').append(...els.bgPics);
    els.cgPlane.append(els.cgPic);
    els.cutPlane.append(els.cutPic);
    weather = new Particles($('#weather'));
    scene = SceneGL.create($('#scene-gl'));
    root.classList.toggle('gl', Boolean(scene));
    if (scene) {
      // 菜单开着、不在游戏里时不画
      scene.paused = () => $('#app').dataset.screen !== 'game' || !$('#book').hidden;
      // 整屏卡、护灯、院门盖在上面时照画，但不拿这时的帧时判断设备带不带得动
      scene.watched = () => $('#card').hidden && $('#hold').hidden && !$('#choices').classList.contains('branch');
      // 显卡上下文丢了：立刻换回网页图层，状态都在 DOM 里，接着演
      scene.onLost = () => { scene = null; root.classList.remove('gl', 'bare'); weather.set(calm() ? null : shown.weather); };
    }
    window.addEventListener('resize', fitAll);
    new ResizeObserver(fitAll).observe(root);
    // 指针视差：背景与立绘朝反方向挪一点，像隔着一层景深
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || calm()) return;
      const box = root.getBoundingClientRect();
      const px = (e.clientX - box.left) / box.width - 0.5;
      const py = (e.clientY - box.top) / box.height - 0.5;
      scene?.point(px, py);
      els.scene.style.setProperty('--px', px.toFixed(3));
      els.scene.style.setProperty('--py', py.toFixed(3));
    });
    fitAll();
  },

  // 过场播着时每帧叫一次：竖屏的焦点跟着片子的切镜走
  followCut(t) { if (shown.cut && isPortrait()) aim(els.cutPic, view.cut, cutFocus(shown.cut, t) / 100, false); },

  // 按运行时的舞台状态重画；speaker 是当前说话的人物 id，voice 是名牌上的名字、旁白里则是句中头一个点到名的人（没有立绘的人也有，竖屏的 CG 据此对准他），talk 是这句话大约说几秒（开口的人据此点头、换气）
  sync(state, { instant = false, speaker = null, voice = '', talk = 0 } = {}) {
    cancelAnimationFrame(driftRaf);
    drawn = [state, { speaker, voice, talk }];
    state = { ...state, sprites: standing(state, speaker) };
    const from = layerOf(shown);
    syncBg(state, instant);
    syncSprites(state, speaker, instant);
    weather.set(calm() || scene ? null : state.weather);
    syncCg(state, speaker ?? voice);
    syncCut(state, instant);
    const bare = layerOf(state) === 'bare';
    document.documentElement.classList.toggle('bare', bare);
    if (scene) {
      const to = layerOf(state);
      const quick = instant || calm();
      const place = (now) => scene.set(state, { speaker, talk, calm: calm(), instant: now, film: state.bg ? els.bgPics[bgFront].querySelector('video.film') : null });
      if (to === 'scene' || quick) place(quick || from !== 'scene');
      handOver(from, to, quick);
      if (to !== 'scene' && !quick) { if (scene.wipe) scene.later = () => place(true); else place(true); }
    }
    // 被 CG 或过场盖住的那层影像先停下，省一路解码
    const covered = Boolean(state.cg || state.cut);
    for (const pic of els.bgPics) { const v = pic.querySelector('video.film'); if (v) { if (covered) v.pause(); else v.play().catch(() => {}); } }
  },

  reset() {
    drawn = null;
    lately = [];
    here = [];
    shown = { bg: undefined, cg: undefined, cut: undefined };
    els.sprites.innerHTML = '';
    scene?.reset();
    this.sync({ bg: null, bgFx: 'cut', sprites: {}, cg: null, cut: null, weather: null }, { instant: true });
    shown = { bg: undefined, cg: undefined, cut: undefined };
  },

  // 设置改了「成人画面／动态影像／减弱动效」：按新设置把当前画面重画一遍（过场不重播，回落为定格）
  refresh(state) {
    shown = { bg: undefined, cg: undefined, cut: undefined };
    this.sync(state, { instant: true });
    document.documentElement.classList.toggle('calm', calm());
  },

  onCut(listeners) { cutListeners = listeners; },
  cutVideo() { return els.cutPic.querySelector('video'); },
  // 过场是否正在播（还没到末帧）
  cutLive() { const v = this.cutVideo(); return Boolean(v && !v.ended && !els.cutPlane.classList.contains('ended')); },
  setVoiceVolume() {
    const v = this.cutVideo();
    if (!v) return;
    if (audio.isVoiceEnabled()) delete v.dataset.autoplayMuted;
    audio.applyVoice(v, { forceMuted: v.dataset.autoplayMuted === '1' });
    const playingNow = !v.paused && !v.ended && !els.cutPlane.classList.contains('ended');
    audio.duck(playingNow && !v.muted && audio.isVoiceEnabled());
  },
  pauseCut(on) { cutStop.menu = Boolean(on); applyCutPlay(); },
  // 字幕还没读完：把影像停在镜头交界处（画面慢慢推近一点，不显得死），读完再接着演
  holdCut(on) {
    if (cutStop.hold === Boolean(on)) return;
    cutStop.hold = Boolean(on);
    els.cutPlane.classList.toggle('held', cutStop.hold && !calm());
    applyCutPlay();
  },
  cutHeld() { return cutStop.hold; },

  // 察言观色用：CG 画框（细节框按百分比放进去），以及观察时让静帧不再推近
  lookFrame() { return els.cgPic; },
  // box：细节合起来占画面的哪一块（百分比），画面退到把它们都收进来；不给就回到原来的取景
  steady(box = null) {
    const v = view.cg;
    const pic = els.cgPic;
    if (!box && !v.box) return;
    pic.classList.toggle('steady', Boolean(box));
    if (box && !v.box) v.rest = v.x;
    v.x = box ? (box[0] + box[2]) / 200 : v.rest;
    v.box = box && box.map((n) => n / 100);
    v.look = null;
    if (els.cgPlane.classList.contains('bare')) return;
    const was = v.at;
    pic.classList.remove('pan');
    const now = frame(pic, v);
    if (calm() || !was) return;
    // 画框换了大小：先摆回原来的样子，再连着位移一起推过去，不跳一下
    const goal = pic.style.transform;
    pic.style.transform = `translate3d(${was.x}px, ${was.y}px, 0) scale(${(was.w / now.w) * now.z})`;
    void pic.offsetWidth;
    pic.classList.add('pan');
    pic.style.transform = goal;
  },
  // 凑近 rect（百分比）那一处，null 退回来。返回那件东西凑近之后在舞台上的中心与半径
  lookAt(rect) {
    view.cg.look = rect;
    els.cgPic.classList.toggle('pan', !calm());
    const f = frame(els.cgPic, view.cg);
    return rect && { x: f.x + (rect[0] + rect[2] / 2) / 100 * f.w, y: f.y + (rect[1] + rect[3] / 2) / 100 * f.h, rx: rect[2] / 200 * f.w, ry: rect[3] / 200 * f.h };
  },
  // 左右拖着看：dx 是手指挪了多少像素，glide 是点箭头时滑过去；不给就只问还能往哪边拖
  roam(dx = 0, glide = false) {
    const w = els.cgPic.offsetWidth;
    const half = els.stage.clientWidth / 2 / w;
    const x = Math.min(1 - half, Math.max(half, view.cg.x - dx / w));
    if (dx && half < 0.5) { view.cg.x = x; els.cgPic.classList.toggle('pan', glide && !calm()); frame(els.cgPic, view.cg); }
    return half < 0.5 ? { from: x - half, to: x + half } : { from: 0, to: 1 };
  },

  // 竖屏一屏只看得见群像里的一两个人：要在她们中间选的时候，镜头从头到尾慢慢来回看一遍（下一次 sync 就停）
  drift() {
    const seats = isPortrait() && !calm() && layerOf(shown) === 'cg' ? cgSeats(shown.cg) : [];
    if (seats.length < 3) return;
    const [lo, hi] = [Math.min(...seats) / 100, Math.max(...seats) / 100];
    const mid = (lo + hi) / 2;
    const amp = (hi - lo) / 2;
    const from = Math.asin(Math.min(1, Math.max(-1, (view.cg.x - mid) / amp)));
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.max(0, now - t0) / 1000;
      aim(els.cgPic, view.cg, mid + amp * Math.sin(from + Math.max(0, t - 1.2 * (1 - Math.exp(-t / 1.2))) * 0.26), false);
      driftRaf = requestAnimationFrame(tick);
    };
    driftRaf = requestAnimationFrame(tick);
  },

  seekCut(t) { const v = this.cutVideo(); if (v) seekCut(v, t); },

  // 场景在场时震的是镜头（前景、人、背景幅度各不相同），CG 与过场在场时整个画面一起震
  shake() { if (calm()) return; if (scene && !scene.covered) scene.shake(); else replay(els.stage, 'shake'); },

  // 存档缩略图：按舞台状态重新合成，成人 CG 一律画成帘幕，绝不截入成人画面
  async thumbnail(state) {
    const W = 320;
    const H = 180;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    g.fillStyle = '#14121c';
    g.fillRect(0, 0, W, H);
    const cover = (img, zoomRight = false) => {
      // 取图像中央的 16:9；focus-right 的 CG 与舞台一样放大后靠右
      let sw = Math.min(img.width, img.height * FRAME);
      let sh = sw / FRAME;
      let sx = (img.width - sw) / 2;
      let sy = (img.height - sh) / 2;
      if (zoomRight) { sx += sw - sw / 1.3; sy += (sh - sh / 1.3) / 2; sw /= 1.3; sh /= 1.3; }
      g.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
    };
    if (state.cut && CUT[state.cut]) {
      const img = await loadImage(CUT[state.cut].poster);
      if (img) cover(img);
    } else if (state.cg && CG[state.cg]) {
      const adult = CG[state.cg].adult;
      const img = await loadImage(adult ? CURTAIN : CG[state.cg].src);
      if (img) cover(img, !adult && CG[state.cg].focus === 'right');
    } else {
      const bg = state.bg && BG[state.bg] ? await loadImage(BG[state.bg]) : null;
      if (bg) cover(bg);
      const X = { left: 0.26, center: 0.5, right: 0.74 };
      for (const [who, { pos, expr, pose }] of Object.entries(state.sprites)) {
        const img = await loadImage(spriteSrc(who, expr, pose));
        if (!img) continue;
        const h = H * 1.25;
        const w = img.width * (h / img.height);
        g.drawImage(img, W * X[pos] - w / 2, H * 0.08, w, h);
      }
    }
    try { return canvas.toDataURL('image/jpeg', 0.7); } catch { return null; }
  },

  preload(srcs) { for (const src of srcs) if (src) loadImage(src); },
};
