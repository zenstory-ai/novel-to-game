// 动手：直接拉、拖、推场上的东西。拖多少动多少，松手停在原处（只差一点的自己走完）；画面里那件东西的位置就是进度，不另画进度圈。
// 鼠标与手指同一条轨迹；键盘空格推一步，方向键顺着轨迹推或退，连点四下做完任何一段。读屏的单次点击算做完。
// 不替玩家做，也不限时。照 js/game/fanning.js 处理长按菜单、指针取消与失焦。

import { h, glyph, pace } from '../core/dom.js';
import { hand } from './kit.js';
import { teach } from './teach.js';

const STEPS = 4, IDLE = 4000; // 停手这么久还没动，就把要做的事写出来
const clamp = (v) => Math.max(0, Math.min(1, v));

// path()：东西走的折线，页面像素 [[x,y],…]；press 为真时按住就走、松手就停，press 是走完要按几毫秒。
// weight(k)：手感，越大越沉；onMove(k)：把东西摆到那里；near：按在离它多近才算抓住（像素），0 是按哪都行。
// taps：敲几下做完，onTap(n) 是第几下；touch：碰着就算（不必拖）；letGo：拖到头还要松开手才算（把东西放进别人手里）。
// enough：松手时走到几分就算数，剩下的自己走完；knock：只点不拖的也往前推一步（虫在肚里，乱踢也是踢）。
// label：这一下要做什么，读屏念它；停手满四秒也写在引路手旁，一动手就收。quiet：同一下刚做过一回，只留给读屏，不再写。
// 返回 { done, k, stop }，done 给 'done' 或 'skip'。
export function gesture({ name, path, press = 0, taps = 0, weight = () => 1, onMove = () => {}, onTap = () => {}, near = 84, touch = false, letGo = false, enough = 0.8, knock = false, skip = true, label = '', quiet = false }) {
  let k = 0, over = false, resolveDone, raf = 0, goal = null, held = null, last = 0;
  const done = new Promise((r) => { resolveDone = r; });
  const root = h('div.gesture', { tabindex: '-1', role: 'button', 'aria-label': label, data: { ui: 'gesture', gesture: name } });
  const guide = hand(`gesture-${name}`, () => { if (held) return null; const p = path(); return press || taps || touch ? [{ x: p[0][0], y: p[0][1] }] : [at(k), ...rest(k)]; }, { again: true, hold: press > 0 });
  let idle = 0, told = null;
  function lull() {
    clearTimeout(idle); told?.stop(true); told = null;
    if (over || held || quiet || !label) return;
    idle = setTimeout(() => { told = teach(`gesture-${name}`, () => at(k), label, { until: () => false, each: true }); if (!told) lull(); }, IDLE * pace.base);
  }
  if (skip) root.append(h('button.ghost-btn.gesture-skip', { type: 'button', 'aria-label': '跳过', data: { act: 'skip' }, onclick: (e) => { e.stopPropagation(); finish('skip'); } }, glyph('skip')));

  // 折线上走到 k 处的位置与方向；from、to 是这一折的两头在全程的几分之几
  function seg(t) {
    const p = path(), len = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1])), all = len.reduce((a, b) => a + b, 0) || 1;
    let left = t * all, i = 0;
    while (i < len.length - 1 && left >= len[i] - 0.01) { left -= len[i]; i += 1; }
    const l = len[i] || 1, dx = ((p[i + 1] ?? p[i])[0] - p[i][0]) / l, dy = ((p[i + 1] ?? p[i])[1] - p[i][1]) / l;
    return { x: p[i][0] + dx * left, y: p[i][1] + dy * left, dx, dy, all, i, from: (t * all - left) / all, to: (t * all - left + l) / all };
  }
  const at = (t) => { const s = seg(t); return { x: s.x, y: s.y }; };
  const rest = (t) => path().slice(seg(t).i + 1).map(([x, y]) => ({ x, y })); // 还没走到的拐角与终点
  function set(v) { k = clamp(v); onMove(k); root.dataset.k = k.toFixed(2); if (k >= 0.985 && !over && !(letGo && held)) finish('done'); }
  // 键盘与读屏：走向下一处，不是跳过去
  function loop(now) {
    raf = 0;
    const dt = Math.min(48, now - last); last = now;
    if (held?.press) set(k + dt / press / weight(k));
    else if (goal != null) { const step = dt / 260; set(Math.abs(goal - k) <= step ? goal : k + Math.sign(goal - k) * step); if (k === goal) goal = null; }
    if (!over && (held?.press || goal != null)) wake();
  }
  let hits = 0;
  const tap = () => { hits += 1; onTap(hits); set(hits / taps); };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  function finish(how) {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf); lull();
    guide.stop(how === 'done');
    if (how === 'done') onMove(1);
    for (const n of ['pointermove', 'pointerup', 'pointercancel', 'blur']) window.removeEventListener(n, n === 'pointermove' ? move : up);
    window.removeEventListener('keydown', key, true);
    root.remove();
    resolveDone(how);
  }
  const down = (e) => {
    if (held || e.button > 0 || e.target.closest('button')) return;
    const p = at(k);
    if (near && Math.hypot(e.clientX - p.x, e.clientY - p.y) > near) return;
    if (taps) { tap(); lull(); return; }
    goal = null; held = { id: e.pointerId, x: e.clientX, y: e.clientY, press: press > 0, from: k };
    root.classList.add('held'); lull();
    if (press) wake();
    if (touch) { goal = 1; wake(); }
  };
  const move = (e) => {
    if (!held || held.press || touch || e.pointerId !== held.id) return;
    const s = seg(k), d = (e.clientX - held.x) * s.dx + (e.clientY - held.y) * s.dy;
    held.x = e.clientX; held.y = e.clientY;
    set(Math.max(s.from, Math.min(s.to, k + d / s.all / weight(k)))); // 拐过去的弯不倒回来：往下蹬过了头，再往上顶照样算数
  };
  // 只认按着的那一根手指抬起来。来电话、切走、手指被系统收走都不算他松手，东西停在原处等他再来
  const up = (e) => {
    if (!held || (e.type !== 'blur' && e.pointerId !== held.id)) return;
    const still = Math.abs(k - held.from) < 0.02;
    held = null; root.classList.remove('held'); lull();
    if (press || e.type !== 'pointerup') return;
    if (k >= enough) goal = 1; else if (knock && still) goal = clamp(k + 1 / STEPS); else return;
    wake();
  };
  const key = (e) => {
    if (e.key === 'Escape' && skip) { e.preventDefault(); e.stopPropagation(); finish('skip'); return; }
    if (e.target.closest?.('button')) return;
    const s = seg(k), v = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const way = e.key === ' ' || e.key === 'Enter' ? 1 : v ? Math.sign(Math.round((v[0] * s.dx + v[1] * s.dy) * 1.4)) || (press ? 1 : 0) : 0;
    if (!way && !v) return;
    e.preventDefault(); e.stopPropagation(); lull();
    if (taps) { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) tap(); return; }
    if (way && !e.repeat) { goal = touch ? 1 : clamp((goal ?? k) + way / STEPS); wake(); }
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  root.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail !== 0 || e.target.closest('button')) return; if (taps) while (!over) tap(); else { goal = 1; wake(); } });
  window.addEventListener('pointermove', move);
  for (const n of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(n, up);
  window.addEventListener('keydown', key, true);
  document.getElementById('overlay').append(root);
  onMove(0); lull();
  return { done, get k() { return k; }, stop: () => finish('skip') };
}

// 一枚圆牌两种按法：点一下是 onTap，按满 hold 毫秒是 onHold。按着的时候挂 .holding。plain：读屏的单次点击（detail 为 0）按不住，当作按满了
export function holdPress(el, { hold = 600, onTap, onHold, plain = false }) {
  let timer = 0, held = false;
  const start = () => { clearTimeout(timer); held = false; if (!onHold) return; el.classList.add('holding'); timer = setTimeout(() => { held = true; el.classList.remove('holding'); onHold(); }, hold); };
  const stop = () => { clearTimeout(timer); el.classList.remove('holding'); };
  const isKey = (e) => e.key === ' ' || e.key === 'Enter';
  el.addEventListener('pointerdown', (e) => { if (!(e.button > 0)) start(); });
  for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) el.addEventListener(n, stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('keydown', (e) => { if (!isKey(e)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) start(); });
  el.addEventListener('keyup', (e) => { if (!isKey(e)) return; stop(); if (!held) onTap?.(); held = false; });
  el.addEventListener('click', (e) => { if (held) { held = false; return; } if (plain && e.detail === 0) onHold?.(); else onTap?.(); });
}

// 把一枚圆牌拖到场上某个人身上。targets() 给 [{ id, box: DOMRect }]；没拖过门槛的还是一次普通点击
export function dragTo(el, { targets, onStart = () => {}, onOver = () => {}, onDrop, onEnd = () => {} }) {
  let from = null, live = false, over = null, eat = false;
  const find = (e) => {
    const hit = targets().filter(({ box: b }) => e.clientX > b.left - 14 && e.clientX < b.right + 14 && e.clientY > b.top - 10 && e.clientY < b.bottom + 18);
    const off = ({ box: b }) => Math.abs(e.clientX - (b.left + b.right) / 2);
    return hit.sort((a, b) => off(a) - off(b))[0]?.id ?? null;
  };
  const move = (e) => {
    if (!from || e.pointerId !== from.id) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!live) { if (Math.hypot(dx, dy) < 10) return; live = true; el.classList.add('dragging'); onStart(); }
    el.style.setProperty('--dx', `${dx}px`); el.style.setProperty('--dy', `${dy}px`);
    const id = find(e);
    if (id !== over) { over = id; onOver(id); }
  };
  const end = (e) => {
    if (!from) return;
    const drop = live && e.type === 'pointerup' ? over : null, was = live;
    from = null; live = false; over = null;
    el.classList.remove('dragging'); el.style.removeProperty('--dx'); el.style.removeProperty('--dy');
    for (const n of ['pointermove', 'pointerup', 'pointercancel', 'blur']) window.removeEventListener(n, n === 'pointermove' ? move : end);
    if (!was) return;
    eat = true; setTimeout(() => { eat = false; }, 0); // 拖完松手那一下不算点击
    onOver(null); onEnd();
    if (drop) onDrop(drop);
  };
  el.style.touchAction = 'none';
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('dragstart', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || from) return;
    from = { id: e.pointerId, x: e.clientX, y: e.clientY };
    for (const n of ['pointermove', 'pointerup', 'pointercancel', 'blur']) window.addEventListener(n, n === 'pointermove' ? move : end);
  });
  el.addEventListener('click', (e) => { if (eat) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
}
