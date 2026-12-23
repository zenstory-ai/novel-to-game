// 察言观色：画面停在这场戏的 CG 上，细节多于能看的次数。看见关键物证，后面才多出一句话可说。
// 没看过的细节始终留着一颗小金点；刚停下来和半天没动手时，四角折角一起亮一下。点下去镜头推到那件东西跟前，四周压暗虚化，
// 一道灯光扫过，然后才出字。再点一下退回来。
// 细节框按百分比放进 CG 的画框里，画框自己退到让所有细节都在屏内，所以任何宽高比都对得上；键盘用 Tab 逐个选中、回车查看、空格或 Esc 退回。
// 竖屏下半边列着细节的名字，点名字与点画里的东西一样；画面左右拖得动，边上的箭头也能点。
import { stage, calm } from '../stage.js';
import { audio } from '../audio.js';

const $ = (sel) => document.querySelector(sel);
const NEAR_MS = 780; // 镜头推到跟前、灯光扫过一半，字才出来
const DRAG_PX = 7; // 挪动超过这么多算拖，不算点
const SHOW_MS = 2600; // 折角一起亮多久
const IDLE_MS = 7000; // 这么久没动手，再亮一次
let activeLook = null;

// inspect(i) 返回看见的那句话（由运行时记下标记）；say(name, text) 把它交给文本框。
// 返回 Promise<boolean>，在玩家点「不看了／看好了」时为 true，中途读档或退出时为 false。
export function lookAround(beat, { inspect, say }) {
  closeLook();
  const pic = stage.lookFrame();
  const plane = pic.parentElement;
  const ui = $('#look-ui');
  const game = $('#game');
  const stageEl = $('#stage');
  let left = beat.left;
  const seen = new Set(beat.spots.filter((sp) => sp.seen).map((sp) => sp.i));
  const box = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...beat.spots.map(({ rect }) => (k < 2 ? rect[k] : rect[k - 2] + rect[k]))));
  stage.steady(box);

  const layer = document.createElement('div');
  layer.className = 'spots';
  layer.innerHTML = beat.spots.map((sp, n) => `
    <button type="button" class="spot" data-i="${sp.i}" style="--n:${n};left:${sp.rect[0]}%;top:${sp.rect[1]}%;width:${sp.rect[2]}%;height:${sp.rect[3]}%" aria-label="${sp.name}">
      <i class="c tl"></i><i class="c tr"></i><i class="c bl"></i><i class="c br"></i><b class="dot"></b><span class="spot-name">${sp.name}</span>
    </button>`).join('');
  pic.append(layer);
  const hush = document.createElement('div');
  hush.className = 'look-hush';
  const sweep = document.createElement('div');
  sweep.className = 'look-sweep';
  plane.append(hush, sweep);

  ui.innerHTML = `
    <div class="look-bar">
      <span class="look-left" aria-live="polite"></span>
      <button type="button" class="btn small" id="look-done"></button>
    </div>
    <p class="look-prompt">${beat.prompt}</p>
    <button type="button" class="look-more l" aria-label="往左看"></button><button type="button" class="look-more r" aria-label="往右看"></button>
    <div class="look-names">${beat.spots.map((sp) => `<button type="button" class="chip" data-i="${sp.i}">${sp.name}</button>`).join('')}<p></p></div>
    <p class="look-tip">再点一下，退回来看别处</p>`;
  ui.hidden = false;
  let closed = false;
  let showTimer = 0;
  // 折角一起亮一下，再等到下一次没动手
  const show = () => {
    clearTimeout(showTimer);
    layer.classList.add('show');
    showTimer = setTimeout(() => { layer.classList.remove('show'); showTimer = setTimeout(show, IDLE_MS); }, SHOW_MS);
  };
  const raf = requestAnimationFrame(() => {
    if (closed) return;
    layer.classList.add('on');
    ui.classList.add('on');
    show();
  });
  const tip = ui.querySelector('.look-tip');

  // 画面外还有没看过的细节：那一侧亮一个箭头，点它就滑过去
  const edges = () => {
    const { from, to } = stage.roam();
    const rest = left > 0 && !near ? beat.spots.filter((sp) => !seen.has(sp.i)).map((sp) => (sp.rect[0] + sp.rect[2] / 2) / 100) : [];
    ui.querySelector('.look-more.l').classList.toggle('on', rest.some((x) => x < from + 0.02));
    ui.querySelector('.look-more.r').classList.toggle('on', rest.some((x) => x > to - 0.02));
  };
  const paint = () => {
    ui.querySelector('.look-left').innerHTML = `还能看 ${Array.from({ length: beat.max }, (_, n) => `<i class="${n < left ? 'lit' : ''}"></i>`).join('')}`;
    ui.querySelector('#look-done').textContent = left > 0 && seen.size === 0 ? '不看了' : '看好了';
    for (const el of [...layer.querySelectorAll('.spot'), ...ui.querySelectorAll('.chip')]) {
      const i = Number(el.dataset.i);
      el.classList.toggle('seen', seen.has(i));
      el.disabled = seen.has(i) || left <= 0;
    }
    layer.classList.toggle('spent', left <= 0);
    ui.querySelector('.look-names p').textContent = left > 0 ? '点名字或画里的金点细看，左右拖动看整幅画' : '';
    edges();
  };

  let near = null; // 正凑在哪件东西跟前（它的框）；null 是没有凑近
  let nearTimer = 0;
  paint();

  return new Promise((resolve) => {
    const doneBtn = ui.querySelector('#look-done');
    const approach = (rect) => {
      const o = stage.lookAt(rect);
      const pad = Math.max(34, Math.min(o.rx, o.ry) * 0.5);
      for (const el of [hush, sweep]) for (const [k, v] of Object.entries({ ox: o.x, oy: o.y, rx: (o.rx + pad) * 1.3, ry: (o.ry + pad) * 1.3 })) el.style.setProperty(`--${k}`, `${v.toFixed(1)}px`);
      hush.classList.remove('off');
      hush.classList.add('on');
      layer.classList.add('away');
      game.classList.add('peering');
    };
    const look = (i) => {
      if (closed || near || seen.has(i) || left <= 0) return;
      const spot = beat.spots[i];
      seen.add(i);
      left -= 1;
      near = spot.rect;
      audio.se('page');
      const text = inspect(i);
      paint();
      approach(spot.rect);
      game.classList.add('nearing');
      document.activeElement?.blur?.();
      clearTimeout(showTimer);
      layer.classList.remove('show');
      nearTimer = setTimeout(() => {
        if (closed) return;
        game.classList.remove('nearing');
        say(spot.name, text);
        tip.classList.add('on');
      }, calm() ? 0 : NEAR_MS);
    };
    // 退回原来的远近。看够了就把焦点交给「看好了」
    const back = () => {
      if (closed || !near || game.classList.contains('nearing')) return Boolean(near);
      near = null;
      stage.lookAt(null);
      hush.classList.add('off');
      hush.classList.remove('on');
      layer.classList.remove('away');
      game.classList.remove('peering');
      tip.classList.remove('on');
      edges();
      if (left <= 0) doneBtn.focus({ preventScroll: true }); else showTimer = setTimeout(show, IDLE_MS);
      return true;
    };

    // 点、按住与拖：手指按住时框张开；竖屏拖动是左右看，不算点
    let press = null;
    const heat = (el) => { for (const s of layer.querySelectorAll('.spot')) s.classList.toggle('hot', s === el); };
    const down = (e) => {
      layer.classList.remove('show');
      clearTimeout(showTimer);
      if (left > 0) showTimer = setTimeout(() => { if (!near) show(); }, IDLE_MS);
      press = { x: e.clientX, last: e.clientX, moved: false, spot: e.target.closest?.('.spot') };
      if (press.spot && !press.spot.disabled) heat(press.spot);
    };
    const move = (e) => {
      if (!press || near) return;
      if (!press.moved && Math.abs(e.clientX - press.x) > DRAG_PX) { press.moved = true; heat(null); }
      if (press.moved) { stage.roam(e.clientX - press.last); edges(); }
      press.last = e.clientX;
    };
    const up = () => { heat(null); setTimeout(() => { press = null; }, 0); };
    const click = (e) => {
      if (press?.moved) { e.stopPropagation(); return; }
      if (near) { e.stopPropagation(); back(); return; }
      const el = e.target.closest('.spot');
      if (!el) return;
      e.stopPropagation();
      look(Number(el.dataset.i));
    };
    // 转个方向或拉窗口：画框重新排过，灯光与压暗跟着那件东西走
    const resize = () => { if (near) approach(near); edges(); };
    // 竖屏里用 Tab 选到画面外的细节：把它挪进来
    const focus = (e) => {
      const sp = beat.spots[Number(e.target.closest?.('.spot')?.dataset.i)];
      if (!sp || near || press) return; // 手指按下去带来的焦点不挪画面，不然这一下就点空了
      const { from, to } = stage.roam();
      const x = (sp.rect[0] + sp.rect[2] / 2) / 100;
      if (x < from + 0.06 || x > to - 0.06) { stage.roam(((from + to) / 2 - x) * pic.offsetWidth); edges(); }
      pic.scrollLeft = 0;
      stageEl.scrollLeft = 0;
    };
    const cleanup = () => {
      if (closed) return false;
      closed = true;
      cancelAnimationFrame(raf);
      clearTimeout(nearTimer);
      clearTimeout(showTimer);
      stageEl.removeEventListener('click', click);
      stageEl.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('resize', resize);
      layer.remove();
      hush.remove();
      sweep.remove();
      game.classList.remove('peering', 'nearing');
      ui.hidden = true;
      ui.innerHTML = '';
      ui.classList.remove('on');
      stage.steady();
      if (activeLook === session) activeLook = null;
      return true;
    };
    const session = { back, near: () => Boolean(near), abort: () => { if (cleanup()) resolve(false); } };
    activeLook = session;
    stageEl.addEventListener('click', click);
    stageEl.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('resize', resize);
    layer.addEventListener('focusin', focus);
    for (const chip of ui.querySelectorAll('.chip')) chip.addEventListener('click', (e) => { e.stopPropagation(); look(Number(chip.dataset.i)); });
    for (const [side, dir] of [['l', 1], ['r', -1]]) {
      ui.querySelector(`.look-more.${side}`).addEventListener('click', (e) => { e.stopPropagation(); if (!near) { stage.roam(dir * stageEl.clientWidth * 0.6, true); edges(); } });
    }
    doneBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (cleanup()) resolve(true);
    });
  });
}

export const lookOpen = () => Boolean(activeLook);
// 凑在跟前时退回来；返回 true 表示这一下已经用掉
export const lookBack = () => Boolean(activeLook?.near() && (activeLook.back(), true));

export function closeLook() {
  activeLook?.abort();
  const ui = $('#look-ui');
  if (ui) {
    ui.hidden = true;
    ui.innerHTML = '';
    ui.classList.remove('on');
  }
  document.querySelectorAll('.spots, .look-hush, .look-sweep').forEach((el) => el.remove());
  $('#game')?.classList.remove('peering', 'nearing');
  stage.steady();
}
