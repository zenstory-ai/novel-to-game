// 说话、抉择与各种提示层。都挂在 #overlay 上，返回 Promise 以便剧情按顺序写。

import { h, ms, holdFor, readMs, armGuard, glyph } from '../core/dom.js';
import { settings, saveSettings } from '../core/store.js';
import { SPEAKERS } from '../data/story.js';
import { bgArt, itemArt, uiArt } from '../data/art.js';
import { audio } from '../core/audio.js';
import { inkClose, inkOpen } from '../battle/ink.js';
import { bubble, pickCards, peekable, glance, hidePeek, hand, input } from './kit.js';
import { dragTo } from './gesture.js';

const overlay = () => document.getElementById('overlay');
// 场上正演着、等着点气泡或动手的时候也算占着，点它们不能漏到地图上
export const modalOpen = () => !!overlay().querySelector('.mask, .chapter:not(.off), [data-ui="acted"], [data-ui="gesture"], [data-wait]');
export function clearToasts() { toastBox?.replaceChildren(); }

// ---------- 说话 ----------
// 说话的人在哪：地图、战场、幕各报一个「某人头顶在屏幕何处」，后来的先问；都说不在，泡就从画外的下缘冒出来
const rooms = [];
export function room(headOf) { rooms.push(headOf); return () => { const i = rooms.indexOf(headOf); if (i >= 0) rooms.splice(i, 1); }; }
export function headOf(who) {
  for (let i = rooms.length - 1; i >= 0; i -= 1) { const p = rooms[i](who); if (p) return p; }
  return { x: innerWidth * 0.62, y: innerHeight * 0.86, bottom: innerHeight };
}

// 一句一个泡，挂在说话人头顶。line.wait 的要点一下才走，其余读完自己收，留到下一句冒出来，中间不空一拍。
// 图比字难认，几张图就多留几秒；要紧的一句另给 hold。
// stay：末一句先不收，交回去由调用处收（抉择时她还在等着答话）
export async function say(lines, { stay = false } = {}) {
  let last = null;
  for (const [i, line] of (lines ?? []).entries()) {
    audio.sfx('click', { volume: 0.4 });
    if (line.text) { settings.seen[`last-${line.who}`] = line.text; saveSettings(); }
    last = bubble(() => headOf(line.who), line.pics ? { pics: line.pics } : line.text, { wait: line.wait, who: line.who, lean: line.lean, low: line.low, hold: line.hold ?? (line.pics ? 1400 + 1000 * line.pics.length : 700), name: SPEAKERS[line.who]?.name, pin: stay && i === lines.length - 1 });
    await last.done;
  }
  if (!stay) last?.close();
  return last;
}

// ---------- 抉择 ----------
// 场上的抉择：选项就贴在人与东西旁边，周围不压暗，也不写标题与说明。返回选中的 key。没有取消——剧情抉择必须作答。
// 选项不带默认焦点：空格/回车也是收气泡的键，连按时不能顺手替玩家定下分支。
// 键盘要先用方向键（或 Tab）挑中一项，且弹出满一小会儿后，回车/空格才算确认；
// 点击也要等弹出满这一小会儿，且按下发生在弹出之后才算；手指先选中再点一次才定，鼠标没挪过地方的头一下也只是选中。
// 每个选项：at() 给它在屏幕上的中心，每帧重问；pic 是一枚圆画，say 是贴在嘴边的话，spot 是圈在东西上的一道光（给 [宽, 高]）；
// backdrop 是东西以外的整片地方；fx 是圆画底下的效果小图，label 给读屏，name 是指着、按住或手指先选中时才报的名字。
// onto() 给一块地方（{x, y, r}）：这一枚本身就能拖过去，松手就算；pull 是另一样能拖的东西（{pic, at}；over 是那东西已经画在场上，拖起来才现形），拖到哪个选项上就是选它。
// 挑中还没定的时候 onSelect 先把那一样演给他看
export const CHOICE_ARM_MS = 450;
export function chooseHere({ id, options, onSelect, pull = null }) {
  const inside = (el, p) => { const w = el.offsetWidth / 2 + 8, t = el.offsetHeight / 2 + 8; return { x: Math.max(w, Math.min(innerWidth - w, p.x)), y: Math.max(t, Math.min(innerHeight - t, p.y ?? p.cy)) }; }; // 不出画
  const opts = options.map((o) => {
    const el = h(`button.opt.${o.say ? 'words' : o.spot ? 'spot' : o.backdrop ? 'backdrop' : 'disc'}`, { type: 'button', data: { key: o.key }, 'aria-label': o.label, style: o.spot ? { width: `${o.spot[0]}px`, height: `${o.spot[1]}px` } : {} }, o.say ?? (o.pic && h('span.disc-in', {}, o.pic)), o.fx && h('span.fx-row.opt-fx', {}, o.fx), o.price != null && h('span.price', {}, h('img', { src: uiArt('coin'), alt: '' }), String(o.price)));
    return o.name ? peekable(el, `choice-${o.key}`, () => ({ name: o.name, effects: o.notes?.() ?? [] })) : el;
  });
  const handle = pull && h(`span.pull${pull.over ? '.over' : ''}`, { 'aria-hidden': 'true' }, pull.pic);
  const seat = (o) => inside(opts[options.indexOf(o)], o.at());
  const mask = h('div.mask.here', { data: { ui: id }, tabindex: '-1' }, opts, handle);
  const picked = new Promise((resolve) => {
    const shownAt = performance.now(), ready = () => performance.now() - shownAt >= CHOICE_ARM_MS;
    const settle = (key) => { audio.sfx('click'); window.removeEventListener('keydown', onKey, true); guides.forEach((g) => g.stop(true)); hidePeek(); mask.remove(); resolve(key); };
    const picks = pickCards(opts, { onSelect: (key) => { onSelect?.(key); const i = options.findIndex((o) => o.key === key); if (options[i]?.name && input.kind === 'touch') glance(opts[i]); }, onPick: settle });
    const box = ({ x, y, r }) => ({ left: x - r, right: x + r, top: y - r, bottom: y + r });
    const over = (key) => { opts.forEach((el, i) => el.classList.toggle('sel', options[i].key === key)); onSelect?.(key); };
    const drop = (key) => { if (ready()) settle(key); else over(null); };
    options.forEach((o, i) => { if (o.onto) dragTo(opts[i], { targets: () => [{ id: o.key, box: box(o.onto()) }], onOver: over, onDrop: drop }); });
    if (handle) dragTo(handle, { targets: () => options.map((o) => ({ id: o.key, box: box({ ...seat(o), r: 58 }) })), onOver: over, onDrop: drop });
    // 有东西可拖的，引路手把几条路各走一遍，不偏向哪一条；没得拖、按住能看名目的，按住一样给他看。
    // 用键盘的另给一枚方向键：没挑中之前回车不算数，得先让他知道拿什么挑；挑中了才换成回车
    const from = pull ? () => inside(handle, pull.at()) : options.some((o) => o.onto) ? () => seat(options.find((o) => o.onto)) : null, named = options.find((o) => o.name), chosen = () => options[opts.indexOf(document.activeElement)];
    const guides = [
      from && hand('pull', () => { if (input.keys) return null; const a = from(), rest = pull ? options.flatMap((o) => [seat(o), a]).slice(0, -1) : [options.find((o) => o.onto).onto()]; return [a, ...rest]; }),
      !from && named && hand('peek', () => (input.keys ? null : [seat(named)]), { hold: true }),
      hand('choice-keys', () => (!input.keys ? null : chosen() ? [seat(chosen())] : options.filter((o) => !o.backdrop).map(seat)), { glyph: () => (chosen() ? 'enter' : 'arrows'), again: true }),
    ].filter(Boolean);
    function onKey(e) {
      if (!mask.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
      const dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (dir) { e.preventDefault(); e.stopPropagation(); picks.step(dir); return; }
      // 没挑中选项、或刚弹出（连按空格的余波）：吞掉，不确认也不漏给场景
      if ((e.key === ' ' || e.key === 'Enter') && (!opts.includes(document.activeElement) || !ready())) { e.preventDefault(); e.stopPropagation(); }
    }
    window.addEventListener('keydown', onKey, true);
    armGuard(mask, CHOICE_ARM_MS); // 指针也一样：连点上一句话的那一下，不替玩家点中落在同一处的选项
    overlay().append(mask);
  });
  // 贴着东西走
  const put = (el, at) => { const p = inside(el, at), sig = `${Math.round(p.x)}px ${Math.round(p.y)}px`; if (el.style.translate !== sig) el.style.translate = sig; };
  const place = () => {
    if (!mask.isConnected) return;
    requestAnimationFrame(place);
    options.forEach((o, i) => { if (!o.backdrop) put(opts[i], o.at()); });
    if (handle) put(handle, pull.at());
  };
  place();
  queueMicrotask(() => mask.focus({ preventScroll: true }));
  return picked;
}

// 不能反悔的事再问一声：一句话，勾是做，叉是算了
export function confirmBox({ text, yes = '确定', no = '取消' }) {
  return new Promise((resolve) => {
    const done = (v) => { window.removeEventListener('keydown', onKey, true); mask.remove(); resolve(v); };
    const pick = (act, label, art, v) => h(`button.confirm-btn.${act}`, { type: 'button', 'aria-label': label, data: { act }, onclick: () => done(v) }, glyph(art));
    const mask = h('div.mask', { data: { ui: 'confirm' }, onclick: (e) => { if (e.target === mask) done(false); } },
      h('div.confirm.card', { role: 'alertdialog', 'aria-label': text }, h('p', {}, text), h('div.row', {}, pick('no', no, 'close', false), pick('yes', yes, 'check', true))));
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); } };
    window.addEventListener('keydown', onKey, true);
    armGuard(mask, 350);
    overlay().append(mask);
  });
}

let toastBox = null;
export function toast(text) {
  if (!toastBox?.isConnected) { toastBox = h('div.toasts'); overlay().append(toastBox); }
  const el = h('div.toast', { role: 'status' }, text);
  toastBox.append(el);
  while (toastBox.children.length > 3) toastBox.firstChild.remove();
  const stay = Math.max(2700, readMs(text));
  el.style.animationDuration = `${stay - 100}ms`;
  setTimeout(() => el.remove(), stay);
}

// 章节卡：那一章的战场作底，中间一枚芭蕉扇的圆徽（不用单字印章）。
// onCovered：卡片盖严以后才换底下的场景；卡片淡去时露出来的已是新的一幕
const CARD_FADE = 420;
export function chapterCard({ bg, title }, onCovered = null) {
  return new Promise((resolve) => {
    audio.sfx('quest');
    const el = h('div.chapter', { data: { ui: 'chapter' }, style: { backgroundImage: `radial-gradient(circle at 50% 45%, rgba(38, 26, 18, 0.62), rgba(10, 6, 3, 0.93) 78%), url(${bgArt(bg)})` } }, h('div.chapter-in', {}, h('div.emblem', {}, h('img', { src: itemArt('truefan'), alt: '' })), h('h1', {}, title), h('i.rule')));
    let done = false, covered = false, due = false;
    const finish = () => {
      if (done) return;
      if (!covered) { due = true; return; } // 跳着读的也等它盖严，换好底下再走
      done = true;
      window.removeEventListener('keydown', onKey, true);
      el.classList.add('off');
      setTimeout(() => el.remove(), CARD_FADE);
      resolve();
    };
    const guard = armGuard(el, CARD_FADE + 40); // 连点上一句话的余波不跳过章节卡；没盖严之前也不许跳
    setTimeout(() => { covered = true; onCovered?.(); if (due) finish(); }, CARD_FADE);
    const onKey = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat && guard.ready()) finish(); } };
    el.addEventListener('click', finish);
    window.addEventListener('keydown', onKey, true);
    overlay().append(el);
    setTimeout(finish, holdFor(2000, title));
  });
}

// 换场与入战同一套水墨转场：close 墨卷进来盖满，open 墨色裂开。连着换两场时，等前一回的墨散净再合
let clearing = null;
export async function wipe(mode) {
  if (mode === 'close') {
    if (overlay().querySelector('.ink') && !clearing) return; // 已经盖着
    await clearing;
    await inkClose();
    return;
  }
  const el = overlay().querySelector('.ink');
  if (!el) return;
  clearing = new Promise((done) => { const see = new MutationObserver(() => { if (!el.isConnected) { see.disconnect(); clearing = null; done(); } }); see.observe(overlay(), { childList: true }); });
  await inkOpen();
}
