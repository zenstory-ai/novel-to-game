// 几种整屏卡：开场（暮色里五处灯依次亮起）、章节卡（墨底金线，自己收起）、结局卡（先看画，再落字、盖一枚良缘／寻常／错过的印）、原著命数页（逐行浮现）。
// 每张卡都返回 Promise，卡收起后导演再往下走。
import { CAST, ENDINGS, ENDING_KIND, FATES, CG, CUT } from '../story/registry.js';
import { DUSK } from '../story/plates.js';
import { PlateGL, DUSK_FS } from '../fx/plate-gl.js';
import { Particles } from '../fx/particles.js';
import { calm } from '../stage.js';
import { record } from '../store.js';
import { audio } from '../audio.js';

const $ = (sel) => document.querySelector(sel);
const GUARD_MS = 650; // 显出全文后略停，才响应点击，防止连点把整页带过去
let dismiss = null;
let activeCard = null;

function openCard(html, cls, resolve) {
  const root = $('#card');
  const held = root.classList.contains('held'); // 上一张卡化成了墨、还盖着：直接在这片墨上接下一张，中间不漏黑
  closeCard();
  root.className = held ? `${cls} on` : cls;
  root.innerHTML = html;
  root.hidden = false;
  const session = {
    raf1: 0,
    raf2: 0,
    stepTimer: 0,
    unmountTimer: 0,
    settled: false,
    stop() {
      cancelAnimationFrame(this.raf1);
      cancelAnimationFrame(this.raf2);
      clearTimeout(this.stepTimer);
      clearTimeout(this.unmountTimer);
    },
    abort() {
      if (this.settled) return;
      this.settled = true;
      this.stop();
      dismiss = null;
      if (activeCard === session) activeCard = null;
      root.hidden = true;
      root.innerHTML = '';
      root.className = '';
      resolve(false);
    },
  };
  activeCard = session;
  session.raf1 = requestAnimationFrame(() => {
    session.raf2 = requestAnimationFrame(() => {
      if (activeCard === session) root.classList.add('on');
    });
  });
  return { root, session };
}

function unmount(session, resolve) {
  if (activeCard !== session || session.settled) return;
  const root = $('#card');
  dismiss = null;
  clearTimeout(session.stepTimer);
  root.classList.remove('on');
  root.classList.add('off');
  session.unmountTimer = setTimeout(() => {
    if (activeCard !== session || session.settled) return;
    session.settled = true;
    activeCard = null;
    root.hidden = true;
    root.innerHTML = '';
    root.className = '';
    resolve(true);
  }, 520);
}

export const cardOpen = () => !$('#card').hidden;
// 点击或按键：交给当前这张卡
export function cardAdvance() { dismiss?.(); }
export function closeCard() {
  activeCard?.abort();
  dismiss = null;
  const root = $('#card');
  if (!root) return;
  root.hidden = true;
  root.innerHTML = '';
  root.className = '';
}

// 开场：暮色里五处灯依次亮起，画与光都在引擎里（fx/plate-gl.js），用的是已有的宅院全景。点一下或按空格就过
export function duskCard() {
  return new Promise((resolve) => {
    let plate = null;
    const done = (ok) => { plate?.dispose(); resolve(ok); };
    const { root, session } = openCard(`
      <img class="dusk-still" alt="" src="${DUSK.src}"><canvas class="dusk-gl" aria-hidden="true"></canvas><div class="dusk-shade"></div>
      <div class="dusk-names" aria-hidden="true">${DUSK.sites.map((s) => `<span><b>${s.name}</b><i></i></span>`).join('')}</div>
      <p class="dusk-line">那年春天，五扇门都为你留过灯。</p><i class="dusk-ink"></i>`, 'card-dusk', done);
    const names = [...root.querySelectorAll('.dusk-names span')];
    const line = root.querySelector('.dusk-line');
    const quiet = calm();
    let closed = false;
    // 收场：整幅化进章节卡的墨色，卡先不撤，章节卡直接接在上面
    const close = () => {
      if (closed) return;
      closed = true;
      dismiss = null;
      root.classList.add('sink');
      session.unmountTimer = setTimeout(() => {
        if (activeCard !== session || session.settled) return;
        session.settled = true;
        activeCard = null;
        root.classList.add('held');
        done(true);
      }, 620);
    };
    const armed = performance.now() + 500;
    dismiss = () => { if (performance.now() >= armed) close(); };
    // 镜头：横屏慢慢往里推；竖屏一屏只看得见四分之一，跟着灯从西厢走到花园，最后回到正院
    const cam = { x: 0.2, vx: 0 };
    plate = PlateGL.create(root.querySelector('.dusk-gl'), DUSK_FS, [DUSK.src], (p, dt) => {
      const tall = p.W / p.H < 0.8;
      const t = quiet ? 99 : p.time / (tall ? 1.35 : 1); // 竖屏镜头要走路，整段放慢一点
      p.scale = p.base();
      if (tall) {
        const next = DUSK.sites.find((s) => t < s.t + 0.55);
        const goal = quiet || t > DUSK.lineAt - 0.5 ? 0.53 : (next ?? DUSK.sites.at(-1)).at[0];
        cam.vx += ((goal - cam.x) * 16 - cam.vx * 7.4) * dt;
        cam.x = quiet ? goal : cam.x + cam.vx * dt;
        p.view = p.clampView({ x: cam.x, y: 0.5, z: 1.02 });
      } else {
        const k = Math.min(1, t / DUSK.seconds);
        const e = k * k * (3 - 2 * k);
        p.view = p.clampView({ x: 0.46 + 0.09 * e, y: 0.4 + 0.08 * e, z: 1.2 - 0.13 * e });
      }
      const lit = DUSK.sites.map((s) => {
        const a = t - s.t;
        if (a <= 0) return 0;
        const up = 1 - Math.exp(-a * 2.4);
        return a < 0.5 ? up * (0.8 + 0.2 * Math.sin(a * 46)) : up;
      });
      p.uniforms = {
        uSite: DUSK.sites.flatMap((s, i) => [...s.at, s.reach, lit[i]]),
        uPop: DUSK.sites.flatMap((s) => { const a = t - s.t; return [...s.at, a > 0 ? Math.exp(-a * 2.6) * Math.min(1, a * 9) : 0, 0]; }),
      };
      names.forEach((el, i) => {
        const s = DUSK.sites[i];
        const [x, y] = p.project(...s.at);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        el.classList.toggle('on', t > s.t + 0.15 && (!tall || Math.abs(x - p.W / 2) < p.W * 0.44) && t < DUSK.lineAt + 1.2);
      });
      if (t > DUSK.lineAt) line.classList.add('on');
      if (quiet ? p.time > 4 : t > DUSK.seconds - (tall ? 0.8 : 0)) close();
      return !quiet;
    });
    root.classList.toggle('gl', Boolean(plate));
    const plain = () => { root.classList.remove('gl'); names.forEach((el) => el.classList.remove('on')); line.classList.add('on'); session.stepTimer = setTimeout(close, 4200); };
    if (!plate) plain(); else { plate.onLost = plain; plate.ready.catch(plain); }
  });
}

export function chapterCard({ title, sub }, { fast = false } = {}) {
  return new Promise((resolve) => {
    const { session } = openCard(`
      <div class="chapter-art"></div>
      <div class="chapter-body">
        <p class="chapter-no">${title}</p>
        <h2 class="chapter-title">${sub || title}</h2>
        <i class="chapter-rule"></i>
      </div>`, 'card-chapter', resolve);
    if (!fast) audio.se('chapter');
    let closed = false;
    const close = () => { if (closed) return; closed = true; unmount(session, resolve); };
    session.stepTimer = setTimeout(close, fast ? 350 : 2600);
    const armed = performance.now() + (fast ? 0 : 500);
    dismiss = () => { if (performance.now() >= armed) close(); };
  });
}

// 结局卡的画：良缘用她的终章图，寻常与错过用这个结局自己的过场末帧。空白在右边的几张，字落右边；x 是竖屏裁切时留住的横向位置
const ENDING_VIEW = {
  yue_good: { x: 80 }, pan_good: { x: 82 }, pinger_good: { x: 84 }, meng_good: { x: 82 }, xuee_good: { x: 76 },
  meng_normal: { side: 'right', x: 32 }, xuee_normal: { side: 'right' }, pan_bad: { side: 'right', x: 42 }, lonely: { side: 'right', x: 24 }, pan_normal: { x: 66 },
};
const ENDING_HOLD_MS = 1500; // 画先完整停这么久，字再落下来

export function endingCard(id) {
  const ending = ENDINGS[id];
  const who = ending.who ? CAST[ending.who] : null;
  const total = Object.keys(ENDINGS).length;
  const { side = 'left', x = 50 } = ENDING_VIEW[id] ?? {};
  const art = ending.kind === 'good' ? CG[`${ending.who}_end`].src : CUT[`${id}_end`].poster;
  return new Promise((resolve) => {
    let rain = null;
    const done = (ok) => { rain?.set(null); resolve(ok); };
    const { root, session } = openCard(`
      <div class="ending-art"><img src="${art}" alt="" style="object-position:${x}% 50%"></div>
      ${ending.kind === 'bad' && !calm() ? '<canvas class="ending-rain" aria-hidden="true"></canvas>' : ''}
      <div class="ending-veil"></div>
      <div class="ending-body" style="--glow:${who?.glow ?? '#b9bdd8'}">
        <p class="ending-who">${who ? `${who.full} · ${who.house}` : '西门宅 · 书房'}</p>
        <h2 class="ending-title${ending.title.length > 5 ? ' long' : ''}">${ending.title}</h2>
        <div class="ending-seal kind-${ending.kind}"><span>${ENDING_KIND[ending.kind]}</span></div>
        <p class="ending-count">已见结局 ${record.ending.size} / ${total}</p>
        <p class="card-hint">点击继续</p>
      </div>`, `card-ending kind-${ending.kind} ending-${side}`, done);
    const canvas = root.querySelector('.ending-rain');
    if (canvas) { rain = new Particles(canvas); rain.set('rain'); }
    let armed = Infinity;
    const tell = () => {
      clearTimeout(session.stepTimer);
      if (armed < Infinity) return;
      root.classList.add('told');
      audio.se('ending');
      armed = performance.now() + 800;
    };
    session.stepTimer = setTimeout(tell, calm() ? 300 : ENDING_HOLD_MS);
    // 第一下：字立刻落下来；字落定之后再点才走
    dismiss = () => { if (armed === Infinity) tell(); else if (performance.now() >= armed) unmount(session, done); };
  });
}

export function fatePage(who) {
  const lines = FATES[who] ?? [];
  const name = CAST[who]?.full ?? '西门庆';
  return new Promise((resolve) => {
    const { root, session } = openCard(`
      <div class="fate-art" style="background-image:url('${CG.fate.src}')"></div>
      <div class="fate-body">
        <p class="fate-kicker">原著命数</p>
        <h2 class="fate-name">${name}</h2>
        <div class="fate-lines">${lines.map((line) => `<p>${line}</p>`).join('')}</div>
        <p class="fate-foot">这一春你们说成了什么，由你；她在书里的去处，改不了。</p>
        <p class="card-hint" hidden>点击回到标题</p>
      </div>`, 'card-fate', resolve);
    const ps = [...root.querySelectorAll('.fate-lines p')];
    const foot = root.querySelector('.fate-foot');
    const hint = root.querySelector('.card-hint');
    let shownCount = 0;
    let armed = Infinity;
    const finish = () => { foot.classList.add('on'); hint.hidden = false; armed = performance.now() + GUARD_MS; };
    const reveal = () => {
      if (activeCard !== session) return;
      if (shownCount < ps.length) {
        ps[shownCount].classList.add('on');
        shownCount += 1;
        session.stepTimer = setTimeout(reveal, 1900);
      } else finish();
    };
    session.stepTimer = setTimeout(reveal, 900);
    dismiss = () => {
      if (shownCount < ps.length || !foot.classList.contains('on')) {
        // 第一下：把还没浮现的行一次显出来
        clearTimeout(session.stepTimer);
        ps.forEach((p) => p.classList.add('on'));
        shownCount = ps.length;
        finish();
        return;
      }
      if (performance.now() >= armed) unmount(session, resolve);
    };
  });
}
