// 近处的几幅画：攥着的扇柄、砖上的脚印、炉倒砖落。装在一方小框里，贴在场上，周围不压暗；画里的东西由玩家亲手拉、拖、放。

import { h, wait, waitReal, ms, calm } from '../core/dom.js';
import { image } from '../core/assets.js';
import { audio } from '../core/audio.js';
import { SPEAKERS, OFFERING } from '../data/story.js';
import { linger, bubble } from '../ui/kit.js';
import { gesture } from '../ui/gesture.js';
import { beat } from './acts.js';

const art = (k) => `assets/story/${k}.webp`;
const pct = (v) => `${(v * 100).toFixed(2)}%`;

// 一方画框。keys 是要叠在一处的几张，同一机位，露哪张由 show 定
async function frame(kind, keys, { w, h: tall }) {
  await Promise.race([Promise.all(keys.map((k) => image(art(k)))).catch(() => {}), waitReal(4000)]);
  const imgs = Object.fromEntries(keys.map((k, i) => [k, h('img', { src: art(k), alt: '', draggable: false, class: i ? '' : 'on' })]));
  const pan = h('div.closeup-pan', {}, Object.values(imgs));
  const el = h(`figure.closeup.${kind}`, { 'aria-hidden': 'true', style: { '--ar': w / tall } }, pan);
  document.getElementById('overlay').append(el);
  return {
    el, pan,
    show(k) { if (imgs[k].classList.contains('on')) return; for (const [n, img] of Object.entries(imgs)) img.classList.toggle('on', n === k); },
    // 画里一点在屏幕上的位置，x、y 是原画像素
    at(x, y) { const r = el.getBoundingClientRect(); return [r.left + (x / w) * r.width, r.top + (y / tall) * r.height]; },
    async off() { el.classList.add('off'); await waitReal(Math.min(260, ms(260) + 20)); el.remove(); },
  };
}
const shake = (el, px) => { if (!calm()) el.animate([0, px, -px * 0.6, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 190 }); }; // translate 已用来居中，抖动走 transform

const GRIP = { w: 768, h: 512 };
const PULL = 0.193; // 画比框宽出 24%，最多拉开这么多，再多就露底
// 抓住扇柄往回拖。她攥着不放：拖一把，她往回带一把，第三把才松。
// touch：她本来就肯给，手一碰自己就松了（顶着牛魔王的脸，画里不能露出猴毛手臂）
// fake：递来的是假扇，松手后扇缘像余烬一样暗暗烧红一阵
export async function gripFan({ touch = false, fake = false } = {}) {
  const pic = await frame('grip', touch ? ['grip-hold', 'grip-free'] : ['grip-hold', 'grip-strain', 'grip-free'], GRIP);
  await wait(320);
  let round = 0;
  const slide = (v) => { pic.pan.style.translate = pct(-PULL * v); };
  const how = await gesture({
    name: 'grip', label: touch ? '碰一下扇柄' : '往回拖扇柄', touch, near: 0,
    path: () => { const a = pic.at(470, 232), reach = Math.min(300, a[0] - 20); // 从她两手之间起拖，手机上往左也有地方拉
      return [a, [a[0] - reach * 0.4, a[1] + 6], [a[0] - reach, a[1] + 14]]; },
    weight: (k) => (touch ? 1 : 1.25 - 0.35 * k),
    onMove(k) {
      if (touch) { if (k > 0) { pic.show('grip-free'); slide(k * 0.6); } return; }
      const n = Math.min(2, Math.floor(k * 3)), f = Math.min(1, k * 3 - n);
      if (n > round) { round = n; audio.sfx('thud', { volume: 0.4 + n * 0.15 }); shake(pic.el, 6 + n * 3); } // 她往回一带
      pic.show(k < 0.04 ? 'grip-hold' : 'grip-strain');
      slide((f ** 0.7) * (0.6 + n * 0.2));
    },
  }).done;
  audio.sfx('quest');
  await beat('letgo', async () => { pic.show('grip-free'); slide(1); pic.el.classList.add('near'); await wait(760); if (fake) { pic.el.classList.add('ember'); await wait(1300); } });
  await pic.off();
  return how;
}

// 把扇子放回她手里：推过去，松开手指才算还。watch：重看时不再要他动手，只看着递过去
export async function giveFan({ watch = false } = {}) {
  const pic = await frame('grip', ['grip-free', 'grip-hold'], GRIP);
  const slide = (v) => { pic.pan.style.translate = pct(-PULL * (1 - v)); };
  slide(0);
  await wait(320);
  if (watch) await pic.pan.animate([{ translate: pct(-PULL) }, { translate: '0%' }], { duration: Math.max(1, ms(900)), easing: 'ease-in-out' }).finished.catch(() => {});
  else await gesture({
    name: 'giveback', label: '把扇子放进她手里', letGo: true, near: 0, onMove: slide,
    path: () => { const a = pic.at(110, 250), reach = Math.min(280, innerWidth * 0.5); return [a, [a[0] + reach, a[1] - 10]]; },
  }).done;
  slide(1);
  await beat('given', async () => { pic.show('grip-hold'); pic.el.classList.add('near'); audio.sfx('quest', { volume: 0.6 }); await wait(900); });
  await pic.off();
}

// ---------- 浮在她身边的一方圆画 ----------
// 她心里想的事：孩子被接上莲座；一家三口里那个位子空了。at 是圆心在屏幕上的位置
export async function vision(keys, at) {
  const pic = await frame('vision', keys, { w: 1, h: 1 }), p = at(), r = pic.el.offsetWidth / 2 + 10;
  Object.assign(pic.el.style, { left: `${Math.max(r, Math.min(innerWidth - r, p.x))}px`, top: `${Math.max(r, p.y)}px` });
  return pic;
}

// ---------- 画卷 ----------
// 拖着右边那根轴往右拉，一格一格露出来：满山火、一扇火伏、落雨丰收、火又回来（十道刻痕只有末一道亮着）、她握着扇，末了是一家三口。
// 横着一排看过去；手机竖拿时排成上下两行，格子才看得清
const PAPER = { x: 103, y: 105, w: 1183, h: 475, ink: 426 };
export async function openScroll() {
  await Promise.race([Promise.all(['scroll', 'scroll-rod', 'scroll-cells', 'family'].map((k) => image(art(k)))).catch(() => {}), waitReal(4000)]);
  const tall = innerHeight > innerWidth, gap = 6, rodK = 677 / PAPER.ink;
  // 六幅各占多宽（以格高为 1）：四幅故事方的，她那幅窄些，全家福宽些
  const span = tall ? 3 : 4 + 0.74 + 1.12, wide = Math.min(innerWidth * 0.86, 1240) - gap * 7;
  const cell = tall ? (Math.min(innerWidth, 520) - 62 - gap * 4) / span : Math.min(260, innerHeight * 0.34, wide / span), H = tall ? cell * 2 + gap : cell, s = H / PAPER.ink;
  const pic = (kind, n, x, y, w, t) => h(`i.${kind}`, { style: { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${t}px`, ...(kind === 'family' ? { backgroundImage: `url(${art('family')})` } : { backgroundImage: `url(${art('scroll-cells')})`, backgroundSize: `${t * 5}px ${t}px`, backgroundPosition: `${-n * t - (t - w) / 2}px 0` }) } });
  let x = gap;
  const put = (kind, n, w, y = 0) => pic(kind, n, x, y, w, cell);
  const cols = tall ? [0, 1, 2].map((i) => { const v = [put('cell', i, cell), put(i < 2 ? 'cell' : 'family', i + 3, cell, cell + gap)]; x += cell + gap; return v; })
    : [['cell', 1], ['cell', 1], ['cell', 1], ['cell', 1], ['cell', 0.74], ['family', 1.12]].map(([kind, w], i) => { const v = put(kind, i, cell * w); x += cell * w + gap; return v; });
  const W = x, kx = W / PAPER.w;
  const paper = h('div.scroll-paper', { style: { height: `${PAPER.h * s}px`, top: `${PAPER.y * s}px`, backgroundImage: `url(${art('scroll')})`, backgroundSize: `${1440 * kx}px ${677 * s}px`, backgroundPosition: `${-PAPER.x * kx}px ${-PAPER.y * s}px` } }, h('div.scroll-art', { style: { top: `${(130 - PAPER.y) * s}px`, width: `${W}px`, height: `${H}px` } }, cols));
  const rod = (cls) => h(`img.scroll-rod.${cls}`, { src: art('scroll-rod'), alt: '', draggable: false, style: { height: `${H * rodK}px` } });
  const left = rod('left'), right = rod('right'), el = h('figure.scroll-open', { 'aria-hidden': 'true', style: { width: `${W}px`, height: `${H * rodK}px` } }, paper, left, right);
  document.getElementById('overlay').append(el);
  let shown = 0;
  const open = (k) => { const w = W * (0.05 + 0.95 * k); paper.style.width = `${w}px`; right.style.translate = `${w - 16 * s}px 0`; const n = Math.floor(k * (cols.length + 0.02)); if (n > shown) { shown = n; audio.sfx('click', { volume: 0.5 }); } };
  open(0);
  await wait(260);
  const how = await gesture({
    name: 'scroll', label: '往右拉开画卷', near: 0, onMove: open,
    path: () => { const r = el.getBoundingClientRect(), y = r.top + r.height * 0.5; return [[r.left + W * 0.05 + 12, y], [Math.min(innerWidth - 14, r.left + W + 12), y]]; },
  }).done;
  open(1);
  audio.sfx('quest', { volume: 0.6 });
  // 拉完了，整卷先亮着让人看一遍；family 是别的几格暗下去，只留一家三口
  return { how, async family() { el.classList.add('family-lit'); await wait(900); }, async off() { el.classList.add('off'); await waitReal(Math.min(300, ms(300) + 20)); el.remove(); } };
}

// ---------- 摊开的手、供簿 ----------
const layer = (pic, size, key, [x, y, w, t], cls) => { const el = h(`img.${cls}`, { src: art(key), alt: '', draggable: false, style: { left: pct(x / size.w), top: pct(y / size.h), width: pct(w / size.w), height: pct(t / size.h) } }); pic.pan.append(el); return el; };
// 卖糕少年的手掌，掌心一根猴毛
export async function openPalm() {
  const size = { w: 640, h: 480 }, pic = await frame('palm', ['palm'], size);
  const hair = layer(pic, size, 'palm-hair', [195, 198, 249, 75], 'hair');
  return { ...pic, hair, hairAt: () => { const [x, y] = pic.at(320, 236); return { x, y }; } };
}
// 田头的供簿：四猪三羊，空着一格。price 标在空格边上；drawn 是第四只已经添上了的；burnt 的焦了一角，对页是烧着的两间棚
export async function openBook({ burnt = false, drawn = false, price = null, can = true } = {}) {
  const size = { w: 1024, h: 640 }, pic = await frame('book', [burnt ? 'offering-burnt' : 'offering'], size);
  const sheep = layer(pic, size, 'offering-sheep', [764, 448, 177, 140], 'sheep');
  sheep.classList.toggle('none', !drawn);
  // 题头是簿子自己的；空着的那一格里写着能添什么、要多少，钱不够价钱就变红；书外那一处写着点哪儿合上
  const blank = !drawn && price != null && h(`p.book-blank${can ? '' : '.short'}`, {}, h('span', {}, OFFERING.add), h('b', {}, `${price} 两`));
  pic.el.append(...[h('p.book-title', {}, OFFERING.title), burnt && h('p.book-burnt', {}, OFFERING.burnt), blank, h('p.book-shut', {}, OFFERING.shut)].filter(Boolean));
  return {
    ...pic,
    cellAt: () => { const [x, y] = pic.at(842, 520); return { x, y }; },
    ghost(on) { sheep.classList.toggle('ghost', on); blank && blank.classList.toggle('dim', on); },
    // 一笔一笔画上去
    async draw() { blank && blank.remove(); pic.el.classList.add('near'); sheep.classList.remove('none', 'ghost'); audio.sfx('quest'); await go(sheep, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 62% 0 0)', offset: 0.36 }, { clipPath: 'inset(0 0% 0 0)' }], 1000, 'ease-in-out'); },
  };
}

// ---------- 炉倒砖落 ----------
// 各层在底景 1024×640 里的左上角与高度，见 build/ASSET_NOTES.md
const FURNACE = { w: 1024, h: 640 };
const BRICKS = [[420, 250, 150], [480, 330, 135], [560, 390, 120], [500, 440, 104], [620, 440, 88], [650, 490, 75]];
async function furnacePic(cls = '') {
  const pic = await frame('furnace', ['furnace'], FURNACE);
  if (cls) pic.el.classList.add(cls);
  const put = (key, x, y, tall, ar, extra = {}) => { const el = h(`div.layer.${key}`, { style: { left: pct(x / FURNACE.w), top: pct(y / FURNACE.h), width: pct((tall * ar) / FURNACE.w), height: pct(tall / FURNACE.h), backgroundImage: `url(${art(`furnace-${key}`)})`, ...extra } }); pic.pan.append(el); return el; };
  await Promise.race([Promise.all(['kick', 'pot', 'bricks', 'keeper', 'sleeve'].map((k) => image(art(`furnace-${k}`)))).catch(() => {}), waitReal(4000)]);
  return {
    ...pic,
    kick: put('kick', 95, 20, 185, 492 / 410), pot: put('pot', 300, 55, 200, 412 / 435),
    bricks: BRICKS.map(([x, y, t], i) => put('bricks', x, y, t, 192 / 240, { backgroundSize: '600% 100%', backgroundPosition: `${i * 20}% 0` })),
    sleeve: put('sleeve', 768, 0, 180, 256 / 180), keeper: put('keeper', 560, 190, 175, 363 / 338),
  };
}
const go = (el, frames, dur, easing = 'ease-in', delay = 0) => el.animate(frames, { duration: Math.max(1, ms(dur)), delay: ms(delay), easing, fill: 'both' }).finished.catch(() => {});

// 踢倒的炉、往下掉的火砖、跟着跌下来的看炉人，还有上头那只手。整局的来由都在这一幅里：演完停在那里，点一下才走；line 是停住时写在画下缘的一句，没有就只给一枚往前的小圆点。
// onto 给出他如今站在哪：末了他从画里落下来，化成眼前这一个
export async function furnaceFalls(onto = null, line = null) {
  const p = await furnacePic();
  await beat('furnace', async () => {
    const hide = [p.sleeve, p.keeper, ...p.bricks]; hide.forEach((el) => { el.style.opacity = 0; });
    if (calm()) { hide.forEach((el) => { el.style.opacity = 1; }); await wait(2600); return; }
    await go(p.kick, [{ transform: 'translate(-120%, -30%) rotate(-24deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], 520, 'cubic-bezier(0.3, 0, 0.8, 1)');
    audio.sfx('heavy'); shake(p.el, 12);
    go(p.pot, [{ transform: 'none' }, { transform: 'rotate(46deg) translate(8%, 8%)', offset: 0.5 }, { transform: 'rotate(38deg) translate(6%, 8%)' }], 900); // 炉歪在台沿上，砖从里头倒出来
    audio.sfx('firefx', { volume: 0.7 });
    p.bricks.forEach((el, i) => { const [x, y] = BRICKS[i]; go(el, [{ transform: `translate(${(300 - x) / 1.5}%, ${(90 - y) / 1.6}%) scale(0.7)`, opacity: 0 }, { opacity: 1, offset: 0.16 }, { transform: 'none', opacity: 1 }], 1300, 'cubic-bezier(0.4, 0, 0.9, 0.7)', 260 + i * 190); });
    // 上头那只手往下一指，看炉的也跟着跌下来
    go(p.sleeve, [{ transform: 'translate(60%, -60%)', opacity: 0 }, { transform: 'none', opacity: 1 }], 460, 'cubic-bezier(0.2, 0.8, 0.3, 1)', 1300);
    await go(p.keeper, [{ transform: 'translate(20%, -90%) rotate(-20deg)', opacity: 0 }, { transform: 'translate(10%, -40%) rotate(0deg)', opacity: 1, offset: 0.3 }, { transform: 'rotate(18deg)', opacity: 1 }], 1500, 'cubic-bezier(0.5, 0, 0.8, 0.6)', 1500);
    audio.sfx('thud', { volume: 0.5 });
    await wait(300);
  });
  if (line) await bubble(() => { const r = p.el.getBoundingClientRect(); return { x: r.left + r.width * 0.62, y: r.bottom + 12 }; }, line.text, { wait: true, who: line.who, name: SPEAKERS[line.who].name }).done;
  else await linger(p.el);
  if (!onto) { await p.off(); return; }
  // 他从画里落到眼前这个人身上
  const a = p.keeper.getBoundingClientRect(), b = onto(), k = b.h / a.height;
  const flying = h('div.closeup-fall', { style: { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px`, backgroundImage: `url(${art('furnace-keeper')})` } });
  document.getElementById('overlay').append(flying);
  p.keeper.style.visibility = 'hidden';
  p.off();
  await beat('same-face', () => go(flying, [{ transform: 'rotate(18deg)', opacity: 1 }, { transform: `translate(${b.x - a.left - a.width / 2}px, ${b.y - a.top - a.height / 2}px) scale(${k})`, opacity: 1, offset: 0.62 }, { transform: `translate(${b.x - a.left - a.width / 2}px, ${b.y - a.top - a.height / 2}px) scale(${k})`, opacity: 0 }], 1500, 'ease-in-out'));
  flying.remove();
}

// ---------- 脚印 ----------
// 砖上一只老脚印，把脚拖上去，正好合上。told：火的来历他已经听过，合上那一下只闪回一眼；没听过的，这时才把那幅画从头演一遍
const PRINT = { w: 832, h: 624, foot: [284, 18, 267, 595] };
export async function stepPrint({ told = false } = {}) {
  const pic = await frame('print', ['footprint'], PRINT), [fx, fy, fw, fh] = PRINT.foot;
  const foot = h('img.foot', { src: art('foot'), alt: '', draggable: false, style: { left: pct(fx / PRINT.w), top: pct(fy / PRINT.h), width: pct(fw / PRINT.w), height: pct(fh / PRINT.h) } });
  pic.pan.append(foot);
  const from = [-0.38, 0.2]; // 脚起先踏在砖边，看得见才知道要拖它；画幅的几分之几
  const how = await gesture({
    name: 'step', label: '把脚放进脚印里', near: 0,
    path: () => { const b = pic.at(fx + fw / 2, fy + fh * 0.6), r = pic.el.getBoundingClientRect(); return [[Math.max(24, b[0] + from[0] * r.width), b[1] + from[1] * r.height], b]; },
    onMove(k) { const q = 1 - k; foot.style.translate = `${(from[0] * PRINT.w * q * 100) / fw}% ${(from[1] * PRINT.h * q * 100) / fh}%`; foot.style.rotate = `${-16 * q}deg`; foot.style.scale = String(1 + 0.1 * Math.min(1, q * 4)); },
  }).done;
  if (how !== 'done') { await pic.off(); return how; }
  audio.sfx('heavy'); shake(pic.el, 9);
  await beat('fits', async () => { pic.el.classList.add('fits'); await wait(900); });
  if (!told) { await pic.off(); await furnaceFalls(); return how; }
  let flash;
  await beat('furnace-flash', async () => { await wait(220); flash = await furnacePic('flash'); audio.sfx('firefx', { volume: 0.6 }); await wait(1500); });
  await Promise.all([flash.off(), pic.off()]);
  return how;
}
