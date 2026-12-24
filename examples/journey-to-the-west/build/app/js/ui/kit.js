// 共用的画面词汇：说话气泡、图画气泡、长按牌、引路手、飞入、效果小图、目标牌、图卡。
// 能让画面自己说的，一律走这里，不再写字。全挂在 #overlay 上；画布里的名字与记号在 js/world/labels.js，动手在 gesture.js。

import { h, glyph, holdFor, waitReal, armGuard, calm, ms, pace } from '../core/dom.js';
import { uiArt, faceStyle, ELEMENT_ICON } from '../data/art.js';
import { SPEAKERS } from '../data/story.js';
import { settings, saveSettings, firstTime } from '../core/store.js';

const layer = () => document.getElementById('overlay');

// ---------- 玩家眼下用什么 ----------
// 引路手与长按牌要知道：指头、鼠标，还是真按过 Tab 与方向键。moved 是鼠标上回真挪动的时刻
export const input = { kind: matchMedia('(hover: none)').matches ? 'touch' : 'mouse', keys: false, at: performance.now(), moved: 0 };
window.addEventListener('pointerdown', (e) => { input.kind = e.pointerType === 'mouse' ? 'mouse' : 'touch'; input.keys = false; input.at = performance.now(); }, true);
window.addEventListener('keydown', (e) => { if (/^(Tab|Arrow|Enter$| $)/.test(e.key)) input.keys = true; input.at = performance.now(); }, true);

export const boxOf = (a) => { const v = typeof a === 'function' ? a() : a; if (!(v instanceof Element)) return v; const r = v.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top, bottom: r.bottom, cy: r.top + r.height / 2 }; };
const mid = (a) => { const b = boxOf(a); return { x: b.x, y: b.cy ?? b.y }; };

// ---------- 效果小图 ----------
// 兵器↑ 盾↓ 之类：一张小画，右上一枚金色上箭头或朱色下箭头，要紧的再带一个数
const FX = { weapon: 'attack', shield: 'defend', crack: 'crack', eye: 'eye', boot: 'speed', life: 'vitality', spirit: 'spirit', stun: 'stun', fire: ELEMENT_ICON.火, bag: 'bag', spell: 'spell', crit: 'special', rage: 'special', pet: 'pet' };
export function fx(kind, { dir = '', n = null, loop = false, over = null } = {}) {
  return h('span.fx', { data: { fx: kind, dir } }, h('img', { src: uiArt(FX[kind]), alt: '' }), over && h('img.fx-over', { src: uiArt(FX[over]), alt: '' }),
    dir && h(`i.fx-${dir}`, {}, glyph(dir)), loop && h('i.fx-up', {}, glyph('loop')), n != null && h('b', {}, String(n)));
}

// 目标牌：找谁（人的键，或一处地方的图样）；tick 是事办成了
export const goalDisc = (face, { tick = false } = {}) => h('button.goal-disc', { type: 'button', data: { ui: 'goal-disc' } },
  h('span.face', { style: typeof face === 'string' ? faceStyle(face) : face }), tick && h('span.matter', {}, glyph('check')));

// 几样摆在眼前的东西挑一样。鼠标指到就选中、点了就定；手指先选中再点一次才定；左右键选，回车定。
// 鼠标没挪过地方、东西自己出现在它底下的，头一下也只算选中；接着不停手地连点都不算，停一停再点才定：连点上一段话，不替玩家拿主意
export function pickCards(cards, { onPick, onSelect = () => {} }) {
  let sel = -1, held = 0;
  const fresh = performance.now();
  const select = (i) => { if (i === sel) return; sel = i; cards.forEach((c, k) => c.classList.toggle('sel', k === i)); onSelect(cards[i]?.dataset.key ?? null); };
  cards.forEach((c, i) => {
    c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') select(i); });
    c.addEventListener('focus', () => { if (input.keys) select(i); });
    c.addEventListener('click', (e) => {
      const now = performance.now(), hasty = now - held < 320, still = input.kind === 'mouse' && input.moved < fresh && (!held || hasty);
      if (e.detail > 0 && (still || (input.kind === 'touch' && (sel !== i || hasty)))) { held = now; select(i); if (still && !calm()) c.animate([{ scale: 1 }, { scale: 1.05 }, { scale: 1 }], { duration: 220 }); return; }
      select(i); onPick(c.dataset.key);
    });
  });
  return {
    get selected() { return cards[sel]?.dataset.key ?? null; },
    // 不回绕：到头就停在头一张或末一张
    step(dir) { const i = sel < 0 ? (dir > 0 ? 0 : cards.length - 1) : Math.max(0, Math.min(cards.length - 1, sel + dir)); input.keys = true; cards[i].focus({ preventScroll: true }); select(i); },
  };
}

// 把一枚带尖角的泡挂到 p 这一点上：先放上头，放不下（或 low：true 只在竖屏，'any' 不论横竖）改放脚下，左右夹在屏内；head 是泡顶上另挂着东西时多留的几像素。给回来的函数每帧叫，没动就不写
export function perch(el, { lean = 0.42, low = false, head = 0, side = false } = {}) {
  let sig = '';
  return (p) => {
    const W = innerWidth, w = el.offsetWidth, hgt = el.offsetHeight, m = 8;
    const x = Math.max(m, Math.min(W - m - w, p.x - w * lean)), above = p.y - hgt - 16 >= m + head && !(low === 'any' || (low && innerHeight > innerWidth)), y = above ? p.y - hgt - 16 : Math.min(innerHeight - m - hgt, (p.feet ?? p.bottom ?? p.y) + 18);
    // side：浮在半空的人，头顶地方不稳，脚下又跪着别人，左手边放得下就一直放在那边
    const aside = side && W > innerHeight && p.x - w - 52 >= m; // 竖屏头顶总有地方
    el.classList.toggle('aside', aside);
    if (aside) { const at = `${Math.round(p.x - el.offsetWidth - 52)}px ${Math.round(Math.max(m + head, p.y))}px`; if (at !== sig) { sig = at; el.style.translate = at; el.classList.remove('under', 'tag-right'); } return; }
    const next = `${Math.round(x)},${Math.round(y)},${Math.round(p.x)}`;
    if (next === sig) return;
    sig = next;
    el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    el.style.setProperty('--tail', `${Math.max(18, Math.min(w - 18, p.x - x))}px`);
    el.classList.toggle('under', !above);
    el.classList.toggle('tag-right', !above && p.x - x < w / 2); // 尖角在上头偏左，名签让到右边
  };
}

// ---------- 气泡 ----------
// anchor 给说话人头顶那一点（元素、点或函数，函数每帧重问，人走泡跟）。
// 返回 { done, close }：done 在读完或点掉时给出；泡留到 close 或下一个泡出来才收，中间不空一拍。pin：点它只算读完，不收，等 close。name 给读屏。
// 泡上缘的名签：谁头一次开口，就在那一泡上亮一回，往后不再写；顶着别人脸的永远不挂，挂了就说破。
// lean 是泡往左探出几成，身边有人时改小，免得盖住脸；low 是改放脚下，头顶那一圈站满了人；side 是左手边放得下就放在身侧（见 perch）；fold 是横屏上折成两行，免得一条横过去盖住对面的脸。
const bubbles = new Set();
// 只在停顿处折行：一小句是一截，折不进一行就整截挪到下一行
export const phrases = (text) => String(text).match(/[^，。？！；：、—…]*[，。？！；：、—…]+[”’」]*|[^，。？！；：、—…]+$/g) ?? [String(text)];
export function bubble(anchor, what, { wait = false, who = '', name = '', hold = 700, pin = false, lean = 0.42, low = false, side = false, fold = false } = {}) {
  hush();
  const pics = what?.pics ?? null;
  const body = pics
    ? h('div.bubble-pics', {}, pics.map((p) => (p === 'arrow' ? glyph('next') : p === 'ask' ? h('i.bubble-ask', {}, glyph('ask')) : p === 'check' ? h('i.bubble-check', {}, glyph('check')) : p instanceof Element ? p : h('img', { src: p, alt: '' }))))
    : h('p', {}, phrases(what).map((t) => h('span', {}, t)));
  const el = h(`div.bubble${pics ? '.pics' : ''}`, { role: 'status', 'aria-label': name && !pics ? `${name}：${what}` : null, data: { ui: 'bubble', who, ...(wait ? { wait: '1' } : {}) } }, body, wait && h('i.bubble-dot'));
  // 等着点的那种，点哪里、按空格都算；只亮一会儿的，点它自己才提前收
  const root = wait ? h('div.bubble-stop', {}, el) : el;
  const sp = pics ? null : SPEAKERS[who], tag = !!sp && !sp.masked && firstTime(`tag-${who}`);
  if (tag) el.dataset.tag = sp.name;
  let raf = 0, gone = false, finish;
  const done = new Promise((r) => { finish = r; }), sit = perch(el, { lean, low, side, head: tag ? 14 : 0 });
  if (fold) el.classList.add('fold');
  const place = () => { if (gone) return; raf = requestAnimationFrame(place); const was = el.classList.contains('aside'); sit(boxOf(anchor)); if (was !== el.classList.contains('aside')) { fit(); sit(boxOf(anchor)); } }; // 挪到身侧宽窄不同，重新量一遍
  // 折成两行时，泡只留到最长那一行宽；手机转了向重新量
  const line = el.querySelector('p');
  function fit() {
    if (!line) return;
    line.style.width = '';
    const r = document.createRange(); r.selectNodeContents(line);
    line.style.width = `${Math.ceil(r.getBoundingClientRect().width * (line.offsetWidth / line.getBoundingClientRect().width)) + 1}px`;
  }
  const guard = armGuard(root, 260);
  const me = { done, el, close() { if (gone) return; gone = true; cancelAnimationFrame(raf); guard.off(); window.removeEventListener('resize', fit); window.removeEventListener('keydown', key, true); bubbles.delete(me); root.remove(); finish(); } };
  const key = (e) => { if ((e.key === ' ' || e.key === 'Enter') && guard.ready()) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) me.close(); } };
  root.addEventListener('click', (e) => { e.stopPropagation(); if (pin) finish(); else me.close(); });
  if (wait) window.addEventListener('keydown', key, true); else waitReal(holdFor(hold, pics ? '' : what) + (pics ? 0 : 600 * pace.base)).then(finish);
  bubbles.add(me);
  layer().append(root);
  fit();
  window.addEventListener('resize', fit);
  place();
  return me;
}

export const hush = () => { for (const b of [...bubbles]) b.close(); }; // 话还留在头顶，玩家已经选定了：收掉

// 一幅要紧的画停在那里等他看完：下缘一枚往前的小圆点，点哪里、按空格都算看过了
export const linger = (el) => bubble(() => { const r = el.getBoundingClientRect(); return { x: r.right - 34, y: r.bottom + 4 }; }, { pics: ['arrow'] }, { wait: true }).done;

// ---------- 长按牌 ----------
// 指着 0.35 秒或按住 0.4 秒出，松手收，并吃掉这次点击。全局一个节点。
// info() 给 { pic, name, num, say, effects, beside }：图、名、数、至多十个字的一句；beside 时牌放在身侧。给 null 就不出
const peeks = new WeakMap();
let peekEl = null, peekOn = null, peekTimer = 0, peekPoll = 0;
export function peekable(el, key, info) { el.dataset.peek = key; peeks.set(el, info); return el; }
// 点了就看牌：没有别的事可做的（背囊里的东西），或眼下还办不成的（怒气不够的特技）
export function glance(el) { showPeek(el); if (input.kind === 'touch') peekTimer = setTimeout(hidePeek, 2200); }
export function hidePeek() { clearTimeout(peekTimer); clearInterval(peekPoll); peekEl?.remove(); peekEl = null; peekOn = null; }
function showPeek(el) {
  hidePeek();
  const i = peeks.get(el)?.();
  if (!i || !el.isConnected) return;
  const { pic, name, num = null, say = '', effects = [], beside = false } = i;
  peekEl = h('div.peek', { role: 'tooltip', data: { ui: 'peek' } }, pic && (pic instanceof Element ? pic : h('img.peek-pic', { src: pic, alt: '' })),
    h('div.peek-text', {}, h('div.peek-head', {}, h('b', {}, name), num != null && h('em', {}, num)), say && h('span', {}, say), effects.length > 0 && h('div.fx-row', {}, effects)));
  peekOn = el;
  layer().append(peekEl);
  const r = el.getBoundingClientRect(), w = peekEl.offsetWidth, hgt = peekEl.offsetHeight;
  const side = r.right + 10 + w <= innerWidth - 6 ? r.right + 10 : r.left - 10 - w; // 场上的人把牌放在身侧，不盖住头顶的记号
  const y = beside ? Math.max(6, Math.min(innerHeight - hgt - 6, r.top)) : r.top - hgt - 12 >= 6 ? r.top - hgt - 12 : r.bottom + 12 + hgt <= innerHeight - 6 ? r.bottom + 12 : Math.max(6, r.top + 6);
  peekEl.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, beside ? side : r.left + r.width / 2 - w / 2))}px`;
  peekEl.style.top = `${y}px`;
  peekPoll = setInterval(() => { if (!el.isConnected || !el.getClientRects().length) hidePeek(); }, 160); // 指着的东西没了，牌跟着收
}
let rest = { x: -1, y: -1 }; // 鼠标停在哪：没动，是东西自己挪到它底下的，不算指着；真动了，就是放下键盘改用鼠标
const trigger = (t) => t?.closest?.('[data-peek]') ?? null;
window.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const el = trigger(e.target);
  if (el === peekOn && el) return;
  hidePeek();
  if (el && !e.buttons && (e.clientX !== rest.x || e.clientY !== rest.y)) peekTimer = setTimeout(() => showPeek(el), 350);
}, true);
window.addEventListener('pointermove', (e) => { if (e.clientX !== rest.x || e.clientY !== rest.y) { input.moved = performance.now(); if (e.pointerType === 'mouse') input.keys = false; } rest = { x: e.clientX, y: e.clientY }; }, true);
window.addEventListener('pointerdown', (e) => {
  hidePeek();
  const el = trigger(e.target);
  if (!el || e.pointerType === 'mouse') return;
  const x = e.clientX, y = e.clientY;
  let shown = false;
  peekTimer = setTimeout(() => { showPeek(el); shown = !!peekEl; }, 400);
  const eat = (c) => { c.stopPropagation(); c.preventDefault(); };
  const move = (m) => { if (Math.hypot(m.clientX - x, m.clientY - y) > 12) off(); };
  const off = () => {
    for (const n of ['pointerup', 'pointercancel']) window.removeEventListener(n, off, true);
    window.removeEventListener('pointermove', move, true);
    if (shown) { window.addEventListener('click', eat, true); setTimeout(() => window.removeEventListener('click', eat, true), 60); }
    hidePeek();
  };
  for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, off, true);
  window.addEventListener('pointermove', move, true);
}, true);
window.addEventListener('focusin', (e) => { hidePeek(); const el = trigger(e.target); if (el && input.keys) peekTimer = setTimeout(() => showPeek(el), 600); }, true);
window.addEventListener('focusout', hidePeek, true);
window.addEventListener('keydown', (e) => { if (e.key !== 'Tab') hidePeek(); }, true);
window.addEventListener('contextmenu', (e) => { if (trigger(e.target)) e.preventDefault(); }, true);

// ---------- 引路手 ----------
// 把一个动作做给人看：path() 给一点是点，给几点是拖（另画一道虚线，手走开了也看得出往哪儿去）；hold 是按住不放，手底下一圈慢慢涨满。
// 没动静 1.5 秒后出，演三下就停；再要 8 秒没动静才出第二回。玩家做到了就调 stop(true)，这个动作以后不再教。
// again 的（剧情停在那里等他动手）来得勤：0.7 秒就出，歇 2.6 秒再来，碰了没用的也马上再演一遍；做过一回的等 2.5 秒，免得抢在他前头。
// 键盘操作过，换成键帽图；glyph 是哪个键，也可以是函数，按眼下该按哪个键来答。
export function hand(id, path, { glyph: key = 'enter', again = false, hold = false } = {}) {
  const seen = `hand-${id}`, knows = settings.seen[seen];
  if (knows && !again) return { stop() {} };
  let el = null, way = null, timer = 0, off = false, turn = 0, rounds = 0;
  const kill = () => { el?.remove(); way?.remove(); el = null; way = null; };
  const wake = again ? (knows ? 2500 : 700) : 1500, pause = again ? 2600 : 8000;
  async function play() {
    const mine = turn;
    rounds += 1;
    for (let n = 0; n < 3 && !off && mine === turn; n += 1) {
      const p = path()?.map((q) => mid(q));
      if (!p?.length || p.some((q) => !Number.isFinite(q.x))) return;
      kill();
      const a = p[0], b = p[p.length - 1], drag = p.length > 1;
      if (drag && !input.keys) { way = trail(p); layer().append(way); }
      el = input.keys ? h('div.guide-hand.keycap', {}, glyph(typeof key === 'function' ? key() : key)) : h('div.guide-hand', { data: { ui: 'hand' } }, h('img', { src: uiArt('hand'), alt: '' }), hold && h('i.hand-hold'));
      layer().append(el);
      const go = (q, s, o) => ({ transform: `translate(${q.x}px, ${q.y}px) scale(${s})`, opacity: o });
      const off0 = { x: a.x + 26, y: a.y + 30 };
      const legs = p.slice(1).map((q, i) => Math.hypot(q.x - p[i].x, q.y - p[i].y)), far = legs.reduce((s, l) => s + l, 0) || 1;
      const along = p.slice(1).map((q, i) => ({ ...go(q, 0.86, 1), offset: 0.3 + (0.46 * legs.slice(0, i + 1).reduce((s, l) => s + l, 0)) / far })); // 拐弯的路照着拐
      const k = drag ? [{ ...go(off0, 1, 0), offset: 0 }, { ...go(a, 1, 1), offset: 0.2 }, { ...go(a, 0.86, 1), offset: 0.3 }, ...along, { ...go(b, 1, 1), offset: 0.84 }, { ...go({ x: b.x + 14, y: b.y + 18 }, 1, 0), offset: 1 }]
        : hold ? [{ ...go(off0, 1, 0), offset: 0 }, { ...go(a, 1, 1), offset: 0.14 }, { ...go(a, 0.82, 1), offset: 0.22 }, { ...go(a, 0.82, 1), offset: 0.86 }, { ...go(off0, 1, 0), offset: 1 }]
        : [{ ...go(off0, 1, 0), offset: 0 }, { ...go(a, 1, 1), offset: 0.36 }, { ...go(a, 0.82, 1), offset: 0.5 }, { ...go(a, 1, 1), offset: 0.64 }, { ...go(off0, 1, 0), offset: 1 }];
      await el.animate(calm() ? [go(a, 1, 1), go(a, 1, 1)] : k, { duration: hold ? 2600 : drag ? 1500 : 1150, easing: 'ease-in-out', fill: 'both' }).finished.catch(() => {});
    }
    if (mine !== turn) return;
    kill();
    if (!off && (again || rounds < 2)) timer = setTimeout(play, pause);
  }
  // 头一回按 wake 等，往后每碰一下重新等一会儿；不勤的那种照旧要等 8 秒
  const arm = (late) => { clearTimeout(timer); turn += 1; kill(); if (!off) timer = setTimeout(play, late && !again ? pause : wake); };
  const born = performance.now(), poke = () => arm(performance.now() - born > 400);
  const POKES = ['pointerdown', 'pointerup', 'keydown']; // 从最后一次松手算起，按着的时候不算没动静
  for (const n of POKES) window.addEventListener(n, poke, true);
  arm(!!knows);
  return {
    stop(learnt = false) {
      if (off) return;
      off = true; clearTimeout(timer); turn += 1; kill();
      for (const n of POKES) window.removeEventListener(n, poke, true);
      if (learnt) { settings.seen[seen] = true; saveSettings(); }
    },
  };
}
// 要拖的那条路：一道虚线，尽头一个圈
function trail(p) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), put = (tag, at) => { const n = document.createElementNS(svg.namespaceURI, tag); for (const [k, v] of Object.entries(at)) n.setAttribute(k, v); svg.append(n); };
  svg.setAttribute('class', 'guide-way'); svg.setAttribute('aria-hidden', 'true');
  const d = p.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(''), end = p[p.length - 1];
  for (const cls of ['under', 'top']) { put('path', { class: cls, d }); put('circle', { class: cls, cx: end.x.toFixed(1), cy: end.y.toFixed(1), r: 11 }); }
  return svg;
}

// ---------- 飞入 ----------
// 得到的东西从来处飞进去处，落点那枚图鼓一下。三样以内一起飞
export async function fly(items, from, to, { size = 46 } = {}) {
  const list = [items].flat().slice(0, 3);
  await Promise.all(list.map(async (it, i) => {
    const el = h('div.flying', { style: { width: `${size}px`, height: `${size}px` } }, it instanceof Element ? it : h('img', { src: it, alt: '' }));
    layer().append(el);
    const a = mid(from), b = mid(to), dx = (i - (list.length - 1) / 2) * size * 0.9, top = Math.min(a.y, b.y) - 70;
    const p = (x, y, s, o = 1) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`, opacity: o });
    const run = calm() ? [p(b.x, b.y, 0.6, 1), p(b.x, b.y, 0.5, 0)] : [p(a.x, a.y, 0.3, 0), { ...p(a.x + dx, a.y - 46, 1.12), offset: 0.28 }, { ...p(a.x + dx, a.y - 40, 1), offset: 0.46 }, { ...p((a.x + dx + b.x) / 2, top, 0.86), offset: 0.74 }, p(b.x, b.y, 0.42, 0.9)];
    await el.animate(run, { duration: Math.max(140, ms(880)), delay: ms(i * 90), easing: 'cubic-bezier(0.45, 0, 0.55, 1)', fill: 'both' }).finished.catch(() => {});
    el.remove();
  }));
  if (to instanceof Element && !calm()) to.animate([{ scale: 1 }, { scale: 1.24 }, { scale: 0.95 }, { scale: 1 }], { duration: 320, easing: 'ease-out' });
}
