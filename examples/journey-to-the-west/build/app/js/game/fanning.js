// 连扇四十九扇的输入与节拍。节奏规则在 rules/fans.js；悟空怎么举、怎么扫，火线怎么由近及远熄，在 ending-stage.js。

import { h, han, pace, calm, glyph } from '../core/dom.js';
import { hand } from '../ui/kit.js';
import { teach } from '../ui/teach.js';
import { FANS, ROOTS, createFanning, fansLeft, press, release, step, rootHeat } from '../rules/fans.js';
import { ENDING_FIGURE } from '../data/poses.js';
import { audio } from '../core/audio.js';

// 七处火根，由近及远排在山脚。画布在时火由画布画，这里只记位置与熄没熄；画布不在就让烈火底图随扇数淡去
export function createFireRoots(host, scene, fireLayer) {
  const els = Array.from({ length: ROOTS }, () => h('i.fire-root'));
  const box = h('div.fire-roots', { data: { ui: 'fire-roots' } }, els);
  host.append(box);
  const at = (i) => scene?.alive ? scene.at(i) : [host.clientWidth * (0.08 + i * 0.09), host.clientHeight * (0.68 - i * 0.015)];
  const place = () => els.forEach((el, i) => { const [x, y] = at(i); el.style.left = `${x}px`; el.style.top = `${y}px`; });
  const ro = new ResizeObserver(place);
  ro.observe(host);
  let last = null, lit = false;
  const api = {
    at,
    glow() { lit = true; if (!scene?.alive) fireLayer.style.opacity = 1; },
    paint(f) {
      last = f;
      const list = els.map((el, i) => { const heat = rootHeat(f, i); el.classList.toggle('out', heat === 0); return heat; });
      if (scene?.alive) scene.heat(list); else fireLayer.style.opacity = String(fansLeft(f) / FANS.total);
    },
    // 画布半路没了：火改由底图来画，还剩几分照旧
    repaint() { place(); if (last) api.paint(last); else if (lit) api.glow(); },
    destroy() { ro.disconnect(); },
  };
  return api;
}

// where：引路手指在哪里（他握扇的地方）
export function runFanning(root, { roots, scene, fx, canSkip, where }) {
  return new Promise((resolve) => {
    const still = calm();
    const f = createFanning(pace.base); // 只随测试用的 fast 压缩：设置里的「加速」管演出，不替玩家少出力
    const count = h('div.fan-count', { role: 'status', data: { ui: 'fan-count' } }, han(FANS.total));
    const fan = h('div.fan-hand', { data: { ui: 'fan-hand', pose: 'raise' } }, ['raise', 'sweep'].map((k) => h(`img.${k}`, { src: ENDING_FIGURE[k].src, alt: '' }))); // 画布在时藏着，画布半路没了就由它顶上
    const skip = canSkip && h('button.ghost-btn.gesture-skip', { type: 'button', 'aria-label': '跳过', data: { act: 'skip-fans' }, onclick: () => { f.count = FANS.total; roots.paint(f); finish(); } }, glyph('skip'));
    const pad = h('div.gesture.fan49', { tabindex: '-1', role: 'button', 'aria-label': '按住连扇', data: { ui: 'gesture', gesture: 'fan49' } }, skip);
    root.append(fan, count);
    document.getElementById('overlay').append(pad);
    // 没人动就只亮引路手；他一直按着就不出来
    const guide = hand('gesture-fan49', () => (f.holding ? null : [where()]), { again: true, hold: true });
    root.classList.add('fanning');
    root.classList.toggle('still', still);
    roots.glow();
    roots.paint(f);
    root.dataset.left = String(FANS.total);
    let raf = 0, over = false, back = 0, by = null, tip = null, idle = performance.now(), since = 0;

    function wave(e) {
      count.textContent = e.left ? han(e.left) : '';
      root.dataset.left = String(e.left);
      roots.paint(f);
      audio.sfx('fan2', { volume: 0.3 + e.root * 0.06, rate: 1.25 - e.root * 0.09 });
      // 越扇越沉：摆幅渐大、收势渐长
      scene?.wave(e);
      fan.dataset.pose = 'sweep';
      clearTimeout(back);
      back = setTimeout(() => { fan.dataset.pose = 'raise'; }, still ? e.beat * 2 : e.beat * 0.75);
      if (!still) fx.gale(-1);
      if (e.out) {
        audio.sfx('waterfx', { volume: 0.5 });
        const [x, y] = roots.at(e.root);
        if (!still) for (let k = -2; k <= 2; k += 1) fx.smoke(x + k * 26, y - Math.abs(k) * 14, { count: 4, color: 'rgba(230,236,233,.34)' });
      }
      if (e.done) finish(e.beat);
    }
    function loop(now) {
      if (over) return;
      const e = step(f, now);
      if (e) wave(e);
      // 手一松，剩下的火就抬头；接着扇才压得住
      const slack = f.count > 0 && !f.holding && now > f.readyAt + 260;
      root.classList.toggle('slack', slack);
      scene?.slack(slack); scene?.hold(f.holding);
      // 停手一会儿，或只点不按：告诉他按着更快；真按住了就收
      if (f.holding) { since ||= now; if (now - since > 500 * pace.base) { tip?.stop(true); idle = Infinity; } } else { since = 0; if (!tip && now - idle > 3000 * pace.base) tip = teach('fan49', () => (over ? null : where()), '按住，扇得更快', { until: () => false, each: true }); }
      raf = requestAnimationFrame(loop);
    }
    function finish(after = 0) {
      if (over) return;
      over = true;
      cancelAnimationFrame(raf);
      clearTimeout(back);
      scene?.slack(false); scene?.hold(false);
      guide.stop(true); tip?.stop(true); pad.remove();
      for (const n of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(n, up);
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      count.remove();
      if (!still) fx.weather('rain', 4);
      setTimeout(() => { fan.remove(); root.classList.remove('fanning', 'still', 'slack'); delete root.dataset.left; resolve(); }, after);
    }

    const down = (e) => { if (by != null || e.button > 0 || e.target.closest('button')) return; by = e.pointerId; press(f); };
    const up = (e) => { if (e.type !== 'blur' && e.pointerId !== by) return; by = null; release(f); }; // 只认按着的那一根手指
    const noMenu = (e) => e.preventDefault(); // 触屏长按不弹菜单
    const tap = (e) => { if (e.detail === 0 && !e.target.closest('button')) { press(f); release(f); } }; // 读屏与开关设备只发 click
    const isKey = (e) => e.key === ' ' || e.key === 'Enter';
    const keyDown = (e) => { if (!isKey(e) || e.target.closest?.('button')) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) press(f); };
    const keyUp = (e) => { if (isKey(e)) release(f); };
    pad.addEventListener('pointerdown', down);
    pad.addEventListener('contextmenu', noMenu);
    pad.addEventListener('click', tap);
    for (const n of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(n, up);
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    raf = requestAnimationFrame(loop);
  });
}
