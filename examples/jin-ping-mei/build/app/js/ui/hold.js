// 雨夜护灯：风把灯吹得要灭，按住（鼠标、触屏或空格）护到火苗站稳。松手早了火苗矮一截，可以再按；矮到底就灭了。
// 两种结果都继续往下演。设置「动作辅助」打开时自动护住。
// 画的是第一人称的雨廊：火苗多高，灯照出去的一圈就有多大；按住时袖子拢过来，光一点点推远，照到廊子尽头就护住了。
import { settings } from '../store.js';
import { audio } from '../audio.js';
import { calm, isPortrait } from '../stage.js';
import { CORRIDOR, LANTERN } from '../story/plates.js';
import { PlateGL, LAMP_FS } from '../fx/plate-gl.js';

const $ = (sel) => document.querySelector(sel);
const GRACE_MS = 2600; // 先留出读提示的工夫，火苗才开始矮
const DRAIN_MS = 7000; // 之后不按的话，火苗这么久烧到底
const SLIP = 0.22; // 松手一次，火苗矮这么多
let activeHold = null;
const orKey = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches ? '' : '或空格'; // 只有触屏的设备不提键盘

// 返回 Promise<boolean | null>；paused() 为真时（菜单开着、切到后台）不计时，中途读档或退出返回 null
export function holdLamp({ ms, prompt }, { paused }) {
  closeHold();
  const root = $('#hold');
  root.innerHTML = `
    <img class="hold-still" alt="" src="${CORRIDOR}"><div class="hold-dark"></div>
    <canvas class="hold-gl" aria-hidden="true"></canvas>
    <div class="lamp-rig" aria-hidden="true">
      <img class="lamp-pole" alt="" draggable="false" src="${LANTERN.pole}">
      <div class="lantern"><i class="halo"></i><img alt="" draggable="false" src="${LANTERN.lamp}"><i class="flame"></i></div>
    </div>
    <img class="lamp-sleeve" alt="" draggable="false" src="${LANTERN.sleeve}">
    <div class="hold-words">
      <p class="hold-prompt">${prompt}</p>
      <p class="hold-how"><b>按住</b>画面${orKey}，直到火苗站稳</p>
    </div>`;
  root.hidden = false;
  const how = root.querySelector('.hold-how');
  // 灯挂在画面哪里（占宽高几成）；光从灯身正中发出来
  const layout = () => {
    const [px, py] = isPortrait() ? [0.4, 0.24] : [0.45, 0.16];
    const s = Math.min(root.clientHeight * 0.46, root.clientWidth * 0.74);
    light.at = [px * root.clientWidth, py * root.clientHeight + s * 0.66];
    for (const [k, v] of Object.entries({ px: `${px * 100}%`, py: `${py * 100}%`, lx: `${light.at[0]}px`, ly: `${light.at[1]}px`, s: `${s}px` })) root.style.setProperty(`--${k}`, v);
  };
  const light = { at: [0, 0], level: 1, reach: 0.3, wind: 0.5, end: 0, dim: 1, sway: 0, vs: 0 };
  layout();
  const plate = PlateGL.create(root.querySelector('.hold-gl'), LAMP_FS, [CORRIDOR], (p) => {
    p.scale = p.base();
    const walk = calm() ? 0 : p.time;
    p.view = p.clampView({ x: isPortrait() ? 0.6 : 0.52, y: 0.5 + Math.sin(walk * 1.3) * 0.002, z: 1.03 + 0.004 * Math.sin(walk * 0.6) });
    const [w, h] = p.size;
    const x = p.view.x + (light.at[0] - p.W / 2 + Math.sin(light.sway) * -90) / w;
    const y = p.view.y + (light.at[1] - p.H / 2) / h;
    p.uniforms = { uLamp: [x, y, light.reach, light.level], uWind: [light.wind, light.end, light.dim, 1] };
    return true;
  });
  root.classList.toggle('gl', Boolean(plate));
  if (plate) { plate.onLost = () => root.classList.remove('gl'); plate.ready.catch(() => root.classList.remove('gl')); }
  window.addEventListener('resize', layout);
  const unmount = () => { window.removeEventListener('resize', layout); plate?.dispose(); root.hidden = true; root.innerHTML = ''; root.className = ''; };
  audio.se('gust');

  return new Promise((resolve) => {
    let level = 1; // 火苗高度 0…1
    let held = 0; // 这一次已经按住多久
    let holding = false;
    let last = performance.now();
    let enterRaf = 0;
    let raf = 0;
    let fadeTimer = 0;
    let doneTimer = 0;
    let done = false;
    let settled = false;
    let waited = 0;
    let ended = '';
    let clock = 0;

    // 风里的灯：阵风来时摆得大，按住了慢慢稳住。光照多远跟着火苗走，按住的进度就是光往廊子深处推了多远
    const breathe = (dt, k) => {
      clock += dt;
      const sheltered = holding || settings.assist || ended === 'kept';
      const gust = 0.45 + 0.35 * Math.sin(clock * 0.9) + 0.25 * Math.sin(clock * 2.3 + 1);
      const wind = calm() ? 0 : Math.max(0.08, sheltered ? 0.22 : gust);
      light.wind += (wind - light.wind) * Math.min(1, dt * 3);
      const pull = -light.wind * 0.24 + (calm() ? 0 : Math.sin(clock * 5.1) * 0.03 * light.wind);
      light.vs += ((pull - light.sway) * 26 - light.vs * 3.2) * dt;
      light.sway += light.vs * dt;
      const want = ended === 'lost' ? 0 : ended === 'kept' ? 1 : Math.max(0.12, sheltered ? Math.min(1, level + k * 0.4) : level);
      light.level += (want - light.level) * Math.min(1, dt * (ended === 'lost' ? 12 : 7));
      const reach = ended === 'lost' ? 0 : ended === 'kept' ? 1.15 : 0.08 + light.level * 0.3 + k * 0.72;
      light.reach += (reach - light.reach) * Math.min(1, dt * (ended === 'lost' ? 9 : 6));
      light.end += ((ended === 'kept' ? 1 : k * k * 0.5) - light.end) * Math.min(1, dt * 5);
      if (calm()) { light.sway = -0.03; light.vs = 0; }
      root.style.setProperty('--level', light.level.toFixed(3));
      root.style.setProperty('--reach', light.reach.toFixed(3));
      root.style.setProperty('--sway', `${(light.sway * 57.3).toFixed(2)}deg`);
      root.style.setProperty('--fx', `${(Math.sin(clock * 3.1) * light.wind * 5).toFixed(1)}px`);
      root.style.setProperty('--fy', `${(Math.sin(clock * 4.3 + 1) * light.wind * 7).toFixed(1)}px`);
    };
    // 护住或灭了之后那一秒，光还在走
    const settle = (now) => {
      if (activeHold !== session || settled) return;
      breathe(Math.min(100, now - last) / 1000, 1);
      last = now;
      raf = requestAnimationFrame(settle);
    };

    const detach = () => {
      cancelAnimationFrame(enterRaf);
      cancelAnimationFrame(raf);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
      root.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('keyup', keyup, true);
    };
    const finish = (ok) => {
      if (done) return;
      done = true;
      detach();
      ended = ok ? 'kept' : 'lost';
      root.classList.add(ended);
      raf = requestAnimationFrame(settle);
      audio.se(ok ? 'flare' : 'gust');
      fadeTimer = setTimeout(() => { if (activeHold === session) root.classList.remove('on'); }, 1000);
      doneTimer = setTimeout(() => {
        if (activeHold !== session || settled) return;
        settled = true;
        cancelAnimationFrame(raf);
        activeHold = null;
        unmount();
        resolve(ok);
      }, 1500);
    };
    const down = (e) => { e.preventDefault(); holding = true; root.classList.add('holding'); };
    const up = () => {
      if (!holding) return;
      holding = false;
      root.classList.remove('holding');
      // 松手早了：提示行亮起来说「别松手」（第 5 轮盲玩：连点空格的人没意识到要按住）。
      // 读提示的那 2.6 秒里，从对话带过来的连点不扣火苗
      if (held > 0 && held < ms) {
        if (waited > GRACE_MS) level -= SLIP;
        how.classList.remove('nudge');
        void how.offsetWidth;
        how.classList.add('nudge');
        how.innerHTML = `<b>别松手</b>，一直按住画面${orKey}，等灯光照到廊子尽头`;
      }
      held = 0;
    };
    const keydown = (e) => { if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) down(e); } };
    const keyup = (e) => { if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); up(); } };
    const frame = (now) => {
      if (activeHold !== session) return;
      const dt = Math.min(100, now - last);
      last = now;
      if (!paused()) {
        waited += dt;
        if (holding) held += dt; else if (waited > GRACE_MS) level -= dt / DRAIN_MS;
        if (settings.assist) { held += dt; root.classList.add('holding'); }
      }
      breathe(paused() ? 0 : dt / 1000, Math.min(1, held / ms));
      if (held >= ms) { finish(true); return; }
      if (level <= 0) { finish(false); return; }
      raf = requestAnimationFrame(frame);
    };
    const session = {
      abort: () => {
        if (settled) return;
        settled = true;
        done = true;
        detach();
        if (activeHold === session) activeHold = null;
        unmount();
        resolve(null);
      },
    };
    activeHold = session;
    enterRaf = requestAnimationFrame(() => { if (activeHold === session) root.classList.add('on'); });
    root.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('keyup', keyup, true);
    raf = requestAnimationFrame(frame);
  });
}

export const holdOpen = () => Boolean(activeHold);

export function closeHold() {
  activeHold?.abort();
  const root = $('#hold');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
  root.className = '';
}
