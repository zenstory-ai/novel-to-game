// 教：头一回用得着时才出的一句提示。一枚纸色小泡，尖角指着它说的那样东西；不挡点按，与说话的气泡互不相干。
// 同时只亮一条。

import { h, pace, readMs } from '../core/dom.js';
import { settings, saveSettings } from '../core/store.js';
import { boxOf, perch, input } from './kit.js';

// 撞上时谁先说：被重击锁定 > 她气喘 > 地火 > 其余。让下来的不算说过，等下回合再叫一次
const RANK = { guard: 3, shield: 3, belly: 2, burn: 1 };
const rank = (key) => RANK[key] ?? 0;

let live = null;
const told = new WeakMap(); // 只对这一场、这一局记着的：对象 → 说过的键
const known = (key, each) => (each === true ? false : each ? !!told.get(each)?.has(key) : !!settings.seen[`teach-${key}`]);
function learn(key, each) {
  if (each === true) return;
  if (each) { told.set(each, (told.get(each) ?? new Set()).add(key)); return; }
  settings.seen[`teach-${key}`] = true;
  saveSettings();
}
// 指着的东西不在了、不显示了，这句话也就没处说
const spot = (at) => { const v = typeof at === 'function' ? at() : at; return !v || (v instanceof Element && !v.getClientRects().length) ? null : boxOf(v); };

// at：元素、{ x, y, bottom } 或每帧重问的函数；给 null 就收（人走了、被面板盖住了）。
// until()：事情办到了没有。至少停够读完，办到了才收；不给就是读完便收。
// each：不给，一台机器上只说一回；给一个对象（这一场的 state、这一局的 campaign），对它只说一回；给 true，每叫一次都说。
// low：放到指着的东西底下（见 kit.js 的 perch）。同一句还亮着又叫一次，就挪去指新的那样。
// 返回 { key, done, stop }；说过了、让给更要紧的、或没处可指时返回 null。done 给出算不算说过；stop(true) 是他已经动手，立刻收并记下。
export function teach(key, at, text, { until = () => true, each = null, low = false } = {}) {
  if (live?.key === key) { live.move(at); return live; }
  const first = known(key, each) || (live && rank(key) <= rank(live.key)) ? null : spot(at);
  if (!first) return null;
  live?.stop();
  const el = h('div.teach', { role: 'status', data: { ui: 'teach', teach: key } }, text), sit = perch(el, { lean: 0.5, low }), need = Math.max(2200, readMs(text)) * pace.base;
  let raf = 0, last = performance.now(), read = 0, finish;
  const done = new Promise((r) => { finish = r; });
  const me = {
    key, done,
    move(to) { at = to; },
    stop(learnt = false) {
      if (live !== me) return;
      live = null;
      cancelAnimationFrame(raf);
      el.remove();
      const said = learnt || read >= need;
      if (said) learn(key, each);
      finish(said);
    },
  };
  function step(now) {
    read += Math.min(250, Math.max(0, now - last)); last = now; // 切到别处去的工夫不算在读
    const p = el.isConnected ? spot(at) : null;
    if (!p || (read >= need && until())) { me.stop(); return; }
    sit(p);
    raf = requestAnimationFrame(step);
  }
  live = me;
  document.getElementById('overlay').append(el);
  sit(first);
  raf = requestAnimationFrame(step);
  return me;
}

// 手指头一下是选中，第二下才定：头一回选中时告诉他
export const twice = (at) => (input.kind === 'touch' ? teach('twice', at, '再点一下，就定了', { until: () => false }) : null);
