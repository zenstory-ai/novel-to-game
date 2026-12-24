// 碧波潭偷金睛兽：先说好偷它做什么，再变个什么下水、按住往前爬松手缩壳、一划割断缰绳，骑上就走。
// 老鼋提着灯来回巡，光圈照到时还在动，就缩回上一块石头；缩着不动，照过去也没事。不会输，不限时。

import { h, wait, pace, calm, glyph } from '../core/dom.js';
import { STORY, CHOICES } from '../data/story.js';
import { say, chooseHere, wipe } from '../ui/dialogue.js';
import { hand } from '../ui/kit.js';
import { teach } from '../ui/teach.js';
import { gesture } from '../ui/gesture.js';
import { openAct, beat, disc, rope } from './acts.js';
import { placeName } from './gate.js';
import { audio } from '../core/audio.js';

// 一路上的几块石头：起点到石柱，画面的几分之几。横屏与竖屏各一条
const STONES = { wide: [[0.2, 0.86], [0.31, 0.79], [0.42, 0.87], [0.53, 0.8], [0.63, 0.85]], tall: [[0.22, 0.86], [0.29, 0.78], [0.36, 0.86], [0.45, 0.78], [0.54, 0.84]] };
const CRAWL = 5200; // 一直按着爬完全程，毫秒
const LAMP = { every: 4300, sweep: 2300, r: 0.11 }; // 每隔多久扫一趟、一趟多久、光圈半径（占一路的几分之几）
const BEAST = [[0.83, 0.79], [0.84, 0.72]];

// run 是这一局的战役状态：灯下那句提示一局只说一回
export async function playPond(host, run) {
  const at = (i) => [STONES.wide[i], STONES.tall[i]];
  const act = openAct(host, 'bibotan', [
    { id: 'beast', art: 'pixie', at: BEAST, face: -1, k: 1.05 },
    { id: 'wukong', art: 'wukong', at: at(0), face: 1 },
    { id: 'crab', art: 'crab', at: at(0), face: 1, alpha: 0, k: 0.9 },
    { id: 'insect', art: 'form_chongzi', at: at(0), face: 1, alpha: 0, k: 0.5 },
    { id: 'patrol', art: 'patrol', at: [[0.58, 0.66], [0.6, 0.62]], face: 1, alpha: 0, k: 0.9 },
    { id: 'ride', art: 'pixie_ride', at: BEAST, face: 1, alpha: 0, k: 1.05 },
  ]);
  const { stage, fx } = act, U = act.U;
  await act.ready;
  audio.music('title');
  const PILLAR = [893, 372]; // 底景里那根独立的石柱
  const rein = rope(act, () => [act.spot(...PILLAR), act.at('beast', 0.6, 0.16)], () => [act.spot(PILLAR[0] - 33, PILLAR[1]), act.spot(PILLAR[0] + 33, PILLAR[1])]);
  await wipe('open');
  placeName(act, '碧波潭');
  await wait(2200); // 地名收了再开口
  await say(STORY.pondPlan);

  const spot = (id) => stage.pt(id), puff = (id, n = 20) => { const p = spot(id); fx.smoke(p.x, p.y, { count: n, color: '#d8f4f2' }); audio.sfx('transform'); };
  const swap = (from, to) => { puff(from); U(from).alpha = 0; U(to).alpha = 1; };
  const pick = await chooseHere({
    id: 'choice-pond1',
    options: CHOICES.pond1.options.map((o, i) => ({ ...o, pic: disc(o.key === 'crab' ? 'crab' : 'form_chongzi', 'idle'), at: () => { const p = act.at('wukong', act.tall ? 1.3 : 0.48, act.tall ? i * 0.5 : 0.5); return act.tall ? p : { x: p.x, y: p.y + (i - 0.5) * Math.max(116, innerHeight * 0.17) }; } })),
  });
  if (pick !== 'crab') await beat('swept', async () => { // 小虫敌不过水流，打着旋卷回来
    swap('wukong', 'insect');
    const u = U('insect'), x = u.X;
    await stage.tween(u, { X: x + (act.tall ? 0.9 : 2.2), z: 1.1 }, 620, 'out');
    fx.wave(0, innerWidth, innerHeight * 0.55); audio.sfx('waterfx');
    await stage.tween(u, { X: x - 0.2, z: 0.3 }, 620, 'in2', { step: (_, k) => { u.rot = -k * 12.6; } });
    u.rot = 0; await wait(240);
    swap('insect', 'wukong'); await wait(240);
  }); else await beat('crab', async () => { await wait(240); swap('wukong', 'crab'); await wait(700); });

  if (pick !== 'crab') { await say(STORY.pondInsect); await beat('crab', async () => { swap('wukong', 'crab'); await wait(500); }); }

  await crawl(act, run);
  await cutRein(act, rein);
  await beat('ride', async () => {
    puff('crab'); audio.sfx('levelup');
    U('crab').alpha = 0; U('beast').alpha = 0; U('ride').alpha = 1;
    const u = U('ride');
    await act.strike('ride', 'idle');
    await wait(260);
    bubbles(act, 26);
    stage.tween(stage.env, { dim: 0 }, 300);
    // 冲出水门：身后一路气泡
    await stage.tween(u, { X: u.X + (act.tall ? 3.4 : 5.4), d: u.d * 1.3, z: 0.9 }, 1150, 'in2', { step: (_, k) => { u.rot = -0.16 * k + Math.sin(k * 12) * 0.04; if (Math.random() < 0.5) bubbles(act, 3); } });
    u.alpha = 0;
    await wait(200);
  });
  await wipe('close');
  rein.remove();
  act.close();
}

const bubbles = (act, n) => { const p = act.stage.pt('ride'); act.fx.burst(p.x - 60, p.y + 30, { colors: ['#ffffff', '#d5f7ff', '#a9e6f2'], count: n, speed: 170, g: -420, life: 1.1, size: 6, shape: 'dot' }); };

// 横着一划，绳就断了
async function cutRein(act, rein) {
  await gesture({
    name: 'rein', label: '解开缰绳', near: 0,
    path: () => { const [a, b] = rein.ends(), y = (a.y + b.y) / 2 + 8, w = Math.max(70, Math.abs(a.x - b.x) * 0.7), x = (a.x + b.x) / 2; return [[x - w, y + 26], [Math.min(innerWidth - 12, x + w), y - 22]]; },
    onMove: (k) => { const u = act.U('crab'); u.rot = -0.3 * k; u.z = 0.16 * k; },
  }).done;
  const [a, b] = rein.ends(), m = act.stage.camera.matrix();
  act.fx.slash(((a.x + b.x) / 2 - m.tx) / m.z, ((a.y + b.y) / 2 - m.ty) / m.z, { el: '金', angle: -0.3 });
  audio.sfx('hit');
  await beat('snap', async () => {
    act.U('crab').rot = 0; act.U('crab').z = 0;
    const u = act.U('beast'); // 绳一断，兽昂起头，往外挣开一步
    act.stage.tween(u, { ox: act.tall ? 0.25 : 0.6, z: 0.22, rot: 0.13 }, 300, 'out').then(() => act.stage.tween(u, { z: 0, rot: 0 }, 320, 'in2'));
    await rein.cut(); await wait(460);
  });
}

// 按住往前爬，松手就停。空格按着与指头按着一样；点一下空格往前挪一块石头，灯来了自己会缩。读屏的单次点击一路爬到底
function crawl(act, run) {
  const { stage, fx } = act, U = act.U;
  return new Promise((resolve) => {
    let k = 0, pressing = null, goal = null, over = false, tip = null, raf = 0, last = performance.now(), born = last, clock = 0, back = 0, tuck = 1, looked = -1, pressedAt = 0, told = false;
    const n = STONES.wide.length - 1;
    const root = h('div.gesture.pond', { tabindex: '-1', role: 'button', 'aria-label': '按住往前爬，松手就停', data: { ui: 'gesture', gesture: 'pond' } },
      h('button.ghost-btn.gesture-skip', { type: 'button', 'aria-label': '跳过', data: { act: 'skip' }, onclick: (e) => { e.stopPropagation(); finish(); } }, glyph('skip')));
    // 走到几分，在画面哪里
    const where = (v) => { const s = Math.min(n - 0.0001, v * n), i = Math.floor(s), f = s - i, p = STONES[act.tall ? 'tall' : 'wide'], a = p[i], b = p[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
    const guide = hand('gesture-pond', () => { if (pressing != null) return null; const p = stage.crown('crab'); return [{ x: p.x, y: p.cy }]; }, { again: true, hold: true });
    const crab = U('crab'), patrol = U('patrol');
    crab.at = (view) => { const [x, y] = where(k); return [view.left + x * view.LW, view.top + y * view.LH]; };
    stage.tween(stage.env, { dim: 0.52 }, 500); stage.tween(patrol, { alpha: 1 }, 400);
    Object.assign(stage.spot, { rx: 1, ry: 1 });

    function finish() {
      if (over) return;
      over = true;
      cancelAnimationFrame(raf);
      guide.stop(k >= 1); tip?.stop(true);
      for (const t of ['pointerup', 'pointercancel', 'blur']) window.removeEventListener(t, up);
      window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', keyUp, true);
      root.remove();
      k = 1; stage.home(crab); Object.assign(crab, { sy: 1, sx: 1, rot: 0, bright: 1, z: 0 });
      stage.tween(stage.env, { dim: 0 }, 500); stage.tween(patrol, { alpha: 0 }, 400);
      resolve();
    }
    function loop(now) {
      if (over) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(48, now - last) / pace.factor; last = now;
      clock += dt;
      // 光看手势分不清是点还是按：开头写一句，真按住爬起来了才收
      if (pressing != null && now - pressedAt > 420 * pace.base) { tip?.stop(true); told = true; } else if (!told && !tip && now - born > 1200 * pace.base) tip = teach('crawl', () => (over ? null : stage.crown('crab')), '按住往前爬，松手就停', { until: () => false, each: true });
      // 灯：先停在前头，再从石柱那头扫回来，扫过他身上，又回去
      const turn = clock % LAMP.every, q = Math.max(0, turn - (LAMP.every - LAMP.sweep)) / LAMP.sweep, lamp = 1.9 - Math.sin(q * Math.PI) * 2.15, lit = q > 0 && Math.abs(lamp - k) < LAMP.r;
      const away = back > 0;
      if (away) back -= dt;
      const auto = goal != null && pressing == null, wants = pressing != null || auto;
      const moving = wants && !away && !(auto && Math.abs(lamp - k) < LAMP.r * 1.7 && q > 0); // 点着走的，灯来了自己会缩
      if (moving) k = Math.min(goal != null && auto ? goal : 1, k + dt / CRAWL);
      if (auto && k >= goal) goal = null;
      if (moving && lit && pressing != null && now - pressedAt > 160 * pace.base) { // 照见了还在动：缩回上一块石头，灯在那里多停一停
        const s = Math.max(0, Math.ceil(k * n - 0.02) - 1) / n;
        back = 760; audio.sfx('thud'); const p = stage.pt('crab'); fx.ring(p.x, p.y, { el: '火', r: 90, squash: 0.5 });
        teach('lamp', () => (over ? null : stage.crown('crab')), '灯来了就松手', { until: () => pressing == null, each: run });
        const from = k, t0 = now;
        const slip = (t) => { if (over) return; const e = Math.min(1, (t - t0) / Math.max(1, 420 * pace.factor)); k = from + (s - from) * e; if (e < 1) requestAnimationFrame(slip); };
        slip(now);
      }
      root.dataset.k = k.toFixed(2); root.dataset.lit = lit ? '1' : '0';
      // 蟹：动的时候一颠一颠，不动就缩成一团
      tuck += ((moving ? 0 : 1) - tuck) * Math.min(1, dt / 90);
      stage.home(crab);
      const wob = calm() ? 0 : 1 - tuck;
      Object.assign(crab, { sy: 1 - tuck * 0.3, sx: 1 - tuck * 0.12, rot: Math.sin(clock / 62) * 0.05 * wob, z: Math.abs(Math.sin(clock / 80)) * 0.05 * wob, bright: 1 - tuck * 0.18 });
      // 光圈与提灯的老鼋
      const [lx, ly] = where(Math.max(0, Math.min(0.9999, lamp))), out = Math.max(0, lamp - 1), view = stage.camera.view;
      Object.assign(stage.spot, { x: view.left + (lx + out * 0.4) * view.LW, y: view.top + (ly - 0.04) * view.LH, rx: view.LW * (act.tall ? 0.16 : 0.115), ry: view.LH * (act.tall ? 0.1 : 0.17) });
      const face = q > 0 && q < 0.5 ? 1 : -1;
      if (looked !== face) { looked = face; patrol.face = face; }
      const g = (lx + out * 0.4 + (act.tall ? 0.1 : 0.12));
      patrol.at = (view) => [view.left + g * view.LW, view.top + (act.tall ? 0.66 : 0.64) * view.LH];
      stage.home(patrol);
      if (k >= 1) finish();
    }
    const hold = (on, id) => { if (on) { pressing = id; pressedAt = performance.now(); goal = null; } else pressing = null; root.classList.toggle('held', on); };
    const up = (e) => { if (e.type === 'blur' || e.pointerId === pressing) hold(false); };
    root.addEventListener('pointerdown', (e) => { if (pressing != null || e.button > 0 || e.target.closest('button')) return; hold(true, e.pointerId); });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0 && !e.target.closest('button')) goal = 1; });
    for (const t of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(t, up);
    const down = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); return; }
      if (!/^( |Enter|Arrow(Right|Up))$/.test(e.key) || e.target.closest?.('button')) return;
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) hold(true, 'key');
    };
    const keyUp = (e) => {
      if (pressing !== 'key' || !/^( |Enter|Arrow(Right|Up))$/.test(e.key)) return;
      const tap = performance.now() - pressedAt < 220;
      hold(false);
      if (tap) goal = Math.min(1, (Math.floor(k * n + 0.02) + 1) / n);
    };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', keyUp, true);
    document.getElementById('overlay').append(root);
    raf = requestAnimationFrame(loop);
  });
}
