// 芭蕉洞门前两回，和当中被扇到小须弥山的一趟。左边是她，右边是悟空，与接下来那一仗同一个方位，墨色一开就接着打。

import { h, wait, waitReal, ms, calm } from '../core/dom.js';
import { STORY, CHOICES } from '../data/story.js';
import { uiArt, treasureArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { say, chooseHere, chapterCard, wipe } from '../ui/dialogue.js';
import { fx as mark, fly, hush } from '../ui/kit.js';
import { gesture } from '../ui/gesture.js';
import { openAct, beat, onStage, clearActs } from './acts.js';
import { vision } from './closeups.js';
import { POSES } from '../data/poses.js';
import { audio } from '../core/audio.js';

const img = (src) => h('img', { src, alt: '' });
const HER = [[0.29, 0.86], [0.28, 0.68]], HIM = [[0.7, 0.88], [0.72, 0.82]];

// 门前对面站着。chapter 是这一回的题名，卡片盖严了才换底下的场景；away：幕开时她背着身
export async function gate(game, chapter, { away = false } = {}) {
  const open = () => {
    game.hub.leave();
    clearActs();
    return openAct(game.stage, 'cuiyun', [
      { id: 'luosha', art: 'luosha', at: HER, face: away ? -1 : 1, poses: ['windup', 'fanup', 'home'] },
      { id: 'wukong', art: 'wukong', at: HIM, face: -1, poses: ['windup', 'cast', 'hit', 'low'] },
    ]);
  };
  let act = null;
  await chapterCard(chapter, () => { act = open(); });
  await act.ready;
  audio.music('title');
  return act;
}

// 她一转身就问孩儿的事；他答的时候，身旁浮出那天，孩子被接上莲座，山头上站着悟空；轮到她说，换成一家三口，再空出一个位子。说完拔剑
export async function griefAtGate(act) {
  await act.turn('luosha', 1);
  const [blame, taken, grief] = STORY.luoshaPre1.grief, [south, scorn, vow, doubt] = STORY.luoshaPre1.beg;
  await say([blame]);
  const pic = await vision(['lotus', 'family', 'family-gap'], () => (act.tall ? { x: innerWidth * 0.5, y: innerHeight * 0.2 } : innerHeight < 440 ? { x: innerWidth * 0.45, y: innerHeight * 0.68 } : { x: innerWidth * 0.5, y: innerHeight * 0.3 }));
  await say([taken]);
  act.strike('luosha', 'home');
  pic.show('family');
  const gap = wait(1700).then(() => pic.show('family-gap')); // 这一换要让人看见：点得再快也等它换完
  await say([grief]);
  await gap;
  await wait(500);
  await pic.off();
  act.strike('wukong', 'cast');
  await say([south]);
  act.pose('wukong', 'idle');
  // 她别过脸，往洞门走开几步；他跟上去，低着头许下这一句
  await Promise.all([act.walk('luosha', [[0.17, 0.83], [0.17, 0.645]], 900), say([scorn])]);
  await act.walk('wukong', [[0.5, 0.88], [0.56, 0.8]], 900);
  act.strike('wukong', 'low');
  await say([vow]);
  await act.turn('luosha', 1);
  await say([doubt]);
  act.pose('wukong', 'idle');
  await beat('draw', async () => { act.walk('wukong', HIM, 560, { back: true }); act.walk('luosha', HER, 560); await wait(560); audio.sfx('heavy', { volume: 0.5 }); act.pose('luosha', 'windup'); const u = act.U('luosha'); await act.stage.tween(u, { ox: 0.5, z: 0.1 }, 260, 'out'); await act.stage.tween(u, { z: 0 }, 140, 'in2'); await wait(420); });
}

// 他手里那根棒：往下拄住是守，往上提起来是攻
export async function askApproach(act) {
  act.pose('luosha', 'windup');
  const by = (fore, up) => act.at('wukong', up, act.tall ? fore * 0.8 : fore);
  const look = { calm: ['cast', 'defend', 0.2], rush: ['windup', 'attack', 0.98] };
  const pick = await chooseHere({
    id: 'choice-approach',
    onSelect: (key) => act.pose('wukong', look[key]?.[0] ?? 'idle'),
    pull: { pic: img(uiArt('attack')), over: true, at: () => by(-0.2, 0.59) },
    options: CHOICES.approach.options.map((o) => ({ ...o, pic: img(uiArt(look[o.key][1])), side: act.tall && o.key === 'rush' ? 3 : 0, at: () => by(-0.62, look[o.key][2]) })),
  });
  await beat('ready', async () => {
    const u = act.U('wukong'), p = act.stage.pt('wukong', 'feet');
    if (pick === 'calm') { await act.stage.tween(u, { z: 0.2 }, 200, 'out'); await act.stage.tween(u, { z: 0 }, 110, 'in2'); act.fx.smash(p.x, p.y, { el: '土' }); audio.sfx('heavy'); } else { act.fx.aura(p.x, p.y - 60, '金'); await act.stage.tween(u, { ox: -1.1 }, 260, 'in2'); audio.sfx('quest'); }
    await wait(560);
  });
  return pick;
}

// ---------- 一扇吹出五万里 ----------
// 红土与群山往后退，他在云里翻着跟头
export async function flyAway(host) {
  await Promise.all(['assets/title/far.webp', 'assets/title/cloud.webp', POSES.wukong.hit.src].map((s) => image(s))).catch(() => {});
  const far = h('div.sky-land', {}, img('assets/title/far.webp')), clouds = [0, 1, 2].map(() => img('assets/title/cloud.webp')), who = h('div.sky-who', {}, img(POSES.wukong.hit.src));
  const root = h('div.screen.sky', { data: { ui: 'backdrop', bg: 'sky' } }, far, clouds[0], who, clouds[1], clouds[2]);
  host.append(root);
  onStage({ close: () => root.remove() });
  await wipe('open');
  const T = 2400, still = calm(), run = (el, k, opt = {}) => el.animate(k, { duration: Math.max(1, ms(T)), fill: 'both', ...opt });
  await beat('blown', async () => {
    audio.sfx('fan1');
    run(far, [{ transform: 'translateX(0)' }, { transform: `translateX(${still ? -8 : -32}%)` }]);
    clouds.forEach((el, i) => run(el, [{ transform: `translate(${70 + i * 40}vw, ${[8, 46, 66][i]}vh)` }, { transform: `translate(${-130 - i * 60}vw, ${[4, 40, 60][i]}vh)` }]));
    run(who, still ? [{ transform: 'translate(-20vw, 38vh)' }, { transform: 'translate(70vw, 30vh)' }] : [{ transform: 'translate(-30vw, 52vh) rotate(0) scale(1.15)' }, { transform: 'translate(36vw, 16vh) rotate(620deg) scale(0.9)', offset: 0.55 }, { transform: 'translate(104vw, 40vh) rotate(1180deg) scale(0.62)' }], { easing: 'linear' });
    await waitReal(ms(T));
  });
  await wipe('close');
  return { close: () => root.remove() };
}

// 换到一处没去过的地方，幕顶亮两秒地名，样子与地图上的一样。at 是横屏时写在画面几成宽的地方，人站在正中就让开
export function placeName(act, name, at = 0.5) { const el = h('div.place-name', { role: 'status', style: act.tall ? null : { left: `${at * 100}%` } }, name); act.root.append(el); setTimeout(() => el.remove(), 2200); }

// ---------- 小须弥山 ----------
export const openXumi = (host) => openAct(host, 'xumi', [
  { id: 'wukong', art: 'wukong', at: [[0.34, 0.87], [0.27, 0.82]], face: 1, pose: 'down', poses: ['down', 'hit', 'cast'], alpha: 0 },
  { id: 'lingji', art: 'lingji', at: [[0.66, 0.84], [0.72, 0.76]], face: -1 },
]);
export const tumbleDown = (act) => beat('land', async () => {
  const u = act.U('wukong');
  act.pose('wukong', 'hit');
  Object.assign(u, { alpha: 1, X: u.hx - 5, z: 4.4, pivot: u.stand * 0.5 });
  await act.stage.tween(u, { X: u.hx, z: 0.1 }, 820, 'in2', { step: (_, k) => { u.rot = -k * 9.4; } });
  Object.assign(u, { rot: 0, pivot: 0, z: 0 }); act.pose('wukong', 'down');
  audio.sfx('heavy'); const p = act.stage.pt('wukong', 'feet'); act.fx.smoke(p.x, p.y, { count: 26 });
  await wait(800);
  await act.strike('wukong', 'idle');
  await wait(300);
});
export const greetLingji = () => say(STORY.lingji.slice(0, 1));

// 灵吉左右各托一件，话留在他头顶，选定了才收。指着哪件就试给他看：定风丹是大风吹来人不动，避火锦是火扑到跟前分开
export async function pickTreasure(act) {
  const chest = () => { const p = act.at('wukong', 0.55), m = act.stage.camera.matrix(); return { x: (p.x - m.tx) / m.z, y: (p.y - m.ty) / m.z }; };
  let turn = 0;
  const show = {
    dingfengdan() { act.fx.gale(-1); act.fx.drift('leaf', -1, 22); audio.sfx('fan1', { volume: 0.5 }); const c = chest(); act.fx.ward(c.x, c.y, ['#eafff2', '#8fe0b0', '#3d9c6e']); },
    async bihuojin(mine) { for (let i = 0; i < 3 && mine === turn; i += 1) { const c = chest(), from = c.x + 380; act.fx.bolt(from, c.y - 70 + i * 60, c.x + 74, c.y - 20 + i * 20, { el: '火', dur: 0.3, size: 20 }); await wait(290); if (mine !== turn) return; act.fx.ward(c.x, c.y); act.fx.fire(c.x + 80, c.y - 40 + i * 30); if (!i) audio.sfx('firefx', { volume: 0.5 }); } },
  };
  say(STORY.lingji.slice(1), { stay: true });
  const pick = await chooseHere({
    id: 'choice-treasure',
    onSelect: (key) => { turn += 1; act.pose('wukong', key ? 'cast' : 'idle'); if (key) show[key](turn); },
    options: CHOICES.treasure.options.map((o, i) => ({ ...o, pic: img(treasureArt(o.key)), at: () => act.at('lingji', act.tall ? 0.72 : 0.62, (i ? -1 : 1) * (act.tall ? 0.42 : 0.4)) })),
  });
  hush();
  return pick;
}
// 选中的挂到他腰间；另一件也归他，收进背囊，随时能换：袋上那圈循环箭头亮一下
export async function wearTreasure(act, key) {
  const other = CHOICES.treasure.options.find((o) => o.key !== key).key, round = (k) => h('span.treasure-disc', {}, img(treasureArt(k)));
  await beat('given', async () => {
    audio.sfx('levelup');
    await fly(round(key), () => act.at('lingji', 0.6, 0.4), () => act.at('wukong', 0.46), { size: 84 });
    const p = act.stage.pt('wukong', 'chest'); act.fx.aura(p.x, p.y, '金');
    const bag = h('div.stow', {}, mark('bag', { loop: true }));
    document.getElementById('overlay').append(bag);
    const place = () => { const q = act.at('wukong', 0.3, act.tall ? -0.36 : -0.62); Object.assign(bag.style, { left: `${Math.max(44, q.x)}px`, top: `${q.y}px` }); };
    place();
    await fly(round(other), () => act.at('lingji', 0.6, -0.4), bag, { size: 84 });
    await wait(900);
    bag.remove();
  });
}

// ---------- 二借：顶风 ----------
// 从画边往她跟前拖。带着定风丹，一步步走上去；带的是避火锦，走到半路被吹退两回，再爬回来
export async function againstWind(act, treasure) {
  const u = act.U('wukong'), her = act.U('luosha'), steady = treasure === 'dingfengdan';
  act.fan('luosha');
  const far = u.hx + (act.tall ? 0.4 : 1.25), near = her.hx + (act.tall ? 0.72 : 1.3); // 头一扇先把他推到画边
  await beat('fan-up', async () => { await act.strike('luosha', 'fanup'); await act.stage.tween(her, { rot: 0.16 }, 360, 'io'); audio.sfx('fan1'); await act.stage.tween(her, { rot: -0.1 }, 170, 'in2'); act.fx.gale(1); act.fx.drift('leaf', 1, 26); act.stage.env.wind = 1; act.stage.env.windDir = 1; act.pose('wukong', 'hit'); await act.stage.tween(u, { X: far }, 420, 'out'); await wait(300); });
  let blowing = true, back = 0, x = far, slips = 0, walked = 0;
  // 她一下接一下地扇，直到他走到跟前
  const blow = (async () => { while (blowing) { await act.stage.tween(her, { rot: 0.14 }, 420, 'io'); await act.stage.tween(her, { rot: -0.1 }, 170, 'in2'); if (!blowing) return; act.fx.gale(1); act.fx.drift('leaf', 1, 14); audio.sfx('fan1', { volume: 0.35 }); await wait(420); } })();
  const slip = () => { act.pose('wukong', 'hit'); audio.sfx('thud', { volume: 0.6 }); const s = { v: back }; act.stage.tween(s, { v: Math.min(1, back + 0.32) }, 240, 'out', { step: () => { back = s.v; put(); } }).then(() => { act.pose('wukong', 'windup'); }); };
  const put = () => { u.X = x + back * (far - near); if (!calm()) { u.z = Math.abs(Math.sin((u.X - far) * 5)) * 0.05; u.lean = -0.16; } };
  act.pose('wukong', 'windup');
  const start = act.at('wukong', 0.4); // 起点钉在画边：人走了，手的路不跟着缩短
  await gesture({
    name: 'wind', label: '顶着风走到她跟前', near: 0, weight: () => (steady ? 1.15 : 1),
    path: () => { const p = act.head('luosha'); return [[start.x, start.y], [Math.max(40, p.x + (act.tall ? 24 : 150)), start.y - 12]]; },
    onMove(k) {
      if (!steady && k > walked) back = Math.max(0, back - (k - walked) * 1.3); // 爬一步，退掉的补回来一点
      walked = Math.max(walked, k);
      x = far + (near - far) * k;
      if (!steady && slips < 2 && k > [0.34, 0.7][slips]) { slips += 1; slip(); }
      if (k >= 0.985) back = 0;
      put();
    },
  }).done;
  blowing = false;
  await beat('close-in', async () => { act.pose('wukong', 'windup'); await act.stage.tween(u, { X: near, lean: 0 }, 200, 'out'); act.stage.env.wind = 0; const p = act.stage.pt('luosha', 'chest'); act.fx.smash(p.x + 30, p.y, { el: '金' }); audio.sfx('heavy'); await act.stage.tween(her, { ox: -0.4, rot: 0 }, 160, 'out'); await wait(420); });
  await blow;
  await say(STORY.windDone[treasure]);
}
