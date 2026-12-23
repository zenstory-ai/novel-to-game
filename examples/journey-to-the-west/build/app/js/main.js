// 启动、标题画面与整局的进出。规则在 rules/，剧情在 game/story.js。

import { h, pace, calm } from './core/dom.js';
import { images } from './core/assets.js';
import { audio } from './core/audio.js';
import { settings, saveSettings, loadGame, saveGame, clearGame } from './core/store.js';
import { newCampaign, pendingScene, fireQuenched, story as S } from './rules/campaign.js';
import { bgArt, uiArt, unitArt, walkArt } from './data/art.js';
import { TITLE_LAYERS, TITLE_LETTERING } from './data/poses.js';
import { createHub } from './game/hub.js';
import { createStory } from './game/story.js';
import { runEnding } from './game/ending.js';
import { confirmBox, wipe, toast } from './ui/dialogue.js';
import { createTitleScene } from './ui/title-scene.js';
import { playOpening } from './ui/opening.js';
import { openSettings } from './ui/panels.js';

const params = new URLSearchParams(location.search);
const FAST = params.get('fast') === '1';
const SEED = params.has('seed') ? Number(params.get('seed')) >>> 0 : null;
const stage = document.getElementById('stage');

const game = {
  c: null, stage, hub: null, story: null, battle: null, screen: 'boot',
  save() { if (game.c) saveGame(game.c); },
  log(text, sys = false) { game.hub?.log(text, sys); },
  applySettings() { pace.base = FAST ? 0.12 : 1; pace.speed = settings.speed === 2 ? 2 : 1; audio.refresh(); },
  async toTitle() { await wipe('close'); teardown(); showTitle(); await wipe('open'); },
  async ending() {
    game.screen = 'ending';
    game.hub?.leave();
    const next = await runEnding(stage, game.c, { canSkipFans: fireQuenched(game.c), onQuenched: () => { S.quenched(game.c); game.save(); } });
    if (next === 'restart') { clearGame(); await startNew(() => stage.querySelector('.ending')?.remove()); } else { teardown(); showTitle(); }
  },
};
game.applySettings();

function teardown() {
  titleScene?.destroy(); titleScene = null;
  game.hub?.destroy();
  game.hub = null; game.story = null; game.battle = null;
  stage.replaceChildren();
}

function setup(campaign) {
  teardown();
  game.c = campaign;
  game.hub = createHub(game);
  game.story = createStory(game);
}

// 镜头推进火焰山，火墙封路，墨色一合，再在庄口展开。推镜只在标题上有；从末页重走也从火墙封路那一镜起
async function startNew(onCovered = dropTitle) {
  await titleScene?.push(1500);
  game.screen = 'opening';
  await playOpening(document.getElementById('overlay'), { onCovered });
  await wipe('close');
  await loadCast();
  settings.seen = {}; // 新的一局，指点从头再给一遍
  saveSettings();
  setup(newCampaign(SEED ?? ((Date.now() ^ (Math.random() * 1e9)) >>> 0)));
  game.screen = 'world';
  await game.hub.enter('village', { fade: true });
  game.log('师徒四人来到火焰山脚的火焰山庄。');
  game.save();
  await game.hub.run(() => game.story.opening());
}

async function resume(saved) {
  titleScene?.push(1300);
  await wipe('close');
  await loadCast();
  setup(saved);
  const owed = pendingScene(saved);
  if (owed === 'aftermath') { game.screen = 'world'; await game.story.aftermath(); return; }
  if (saved.stage === 'done') { await game.ending(); return; }
  game.screen = 'world';
  await game.hub.enter(saved.world?.scene ?? 'village', { fade: !owed });
  if (owed) await game.hub.run(() => game.story[owed]());
  game.log('接着上回的路往下走。');
}

let titleScene = null;
function dropTitle() { titleScene?.destroy(); titleScene = null; stage.querySelector('.title')?.remove(); }

function showTitle() {
  game.screen = 'title';
  game.c = null;
  audio.music('title');
  const saved = loadGame();
  const canvas = h('canvas.title-scene');
  const menu = h('div.title-menu');
  const lettering = (key, cls) => h(`img.${cls}`, { src: TITLE_LETTERING[key].src, width: TITLE_LETTERING[key].w, height: TITLE_LETTERING[key].h, alt: '', draggable: false });
  const root = h('div.screen.title', { data: { ui: 'title' } },
    h('div.title-art', { style: { backgroundImage: `url(${bgArt('title')})` } }), canvas,
    h('div.title-main', {}, h('h1', { 'aria-label': '西游记 三借芭蕉扇' }, lettering('main', 'name'), lettering('sub', 'part')), h('div.title-from', {}, '第五十九回至六十一回'), menu),
    h('div.title-foot', {}, '约一小时 · 进度自动存于本机'));
  const go = async (fn) => { root.classList.add('leaving'); menu.querySelectorAll('button').forEach((b) => { b.disabled = true; }); audio.sfx('quest'); await fn(); };
  const add = (label, cls, act, fn) => menu.append(h(`button.btn${cls}`, { type: 'button', data: { act }, onclick: fn }, label));
  if (saved) add(saved.stage === 'done' && fireQuenched(saved) ? '重温结局' : '接着西行', '.primary', 'continue', () => go(() => resume(saved)));
  add('踏上火焰山', saved ? '' : '.primary', 'new', async () => {
    if (saved && !(await confirmBox({ title: '从头再走一遍？', text: '会盖掉现在这份存档。', yes: '重新开始', no: '再想想', danger: true }))) return;
    clearGame();
    go(startNew);
  });
  add('设置', '', 'settings', () => openSettings({ inGame: false, onApply: () => game.applySettings() }));
  stage.append(root);
  const scene = createTitleScene(canvas, { still: calm() });
  titleScene = scene;
  if (!scene) { canvas.remove(); return; }
  scene.ready.then(() => { if (titleScene === scene) root.classList.add('painted'); }).catch(() => {});
  scene.onlost(() => { if (titleScene === scene) titleScene = null; scene.destroy(); canvas.remove(); root.classList.remove('painted'); });
}

// 进了场景才用得上的人物与图标：标题露面以后接着取，不让标题等它们；真要进场时再等齐
let cast = null;
const loadCast = () => (cast ??= images([...['attack', 'spell', 'defend', 'bag', 'special', 'hero', 'pet', 'quest', 'formation', 'settings', 'coin'].map(uiArt),
  ...['wukong', 'bajie', 'sha', 'tang', 'tudi'].flatMap((k) => [unitArt(k), walkArt(k)])]).catch(() => toast('有图片没读出来，请刷新重试')));

async function boot() {
  const bar = h('i.fill', { style: { width: '4%' } });
  const loading = h('div.loading', {}, '西行路上', h('div.bar', {}, bar));
  document.getElementById('app').append(loading);
  const list = [bgArt('title'), ...TITLE_LAYERS.layers.map((l) => l.src), TITLE_LETTERING.main.src, TITLE_LETTERING.sub.src];
  let n = 0;
  // 题名用的字随包带着；读不来也不拦人，系统楷体先顶上
  const kai = Promise.race([document.fonts?.load('20px "XiYou WenKai"', '西').catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  try {
    await Promise.all(list.map((src) => images([src]).then(() => { n += 1; bar.style.width = `${(n / list.length) * 100}%`; })));
  } catch (err) {
    loading.replaceChildren('有图片没读出来，请刷新重试', h('div', { style: { fontSize: '14px', letterSpacing: 0, fontFamily: 'var(--serif)' } }, String(err.message ?? err)));
    throw err;
  }
  await kai;
  loading.remove();
  showTitle();
  loadCast();
}

// 关页或切走时把当前位置存下（战斗与寻宝中途不存，回来从进入前接着走）
window.addEventListener('pagehide', () => { if (game.screen === 'world' && !game.battle && game.hub && !game.hub.busy) { game.hub.remember(); game.save(); } });
window.addEventListener('error', (e) => { if (game.screen !== 'boot') toast(`出了点岔子：${e.message}`); });
// 只读的现状快照：给验证脚本与排障看，不提供任何改动入口
window.xiyou = {
  snapshot() {
    const c = game.c;
    const b = game.battle?.state;
    return JSON.parse(JSON.stringify({
      screen: game.battle ? 'battle' : game.screen,
      world: game.hub?.probe() ?? null,
      campaign: c ? { stage: c.stage, levels: c.levels, storyLevel: c.storyLevel, money: c.money, exp: c.exp, items: c.items, treasure: c.treasure, pets: c.pets, formation: c.formation, flags: c.flags, bounty: c.bounty, explored: c.explored, hunt: c.hunt, wins: c.wins, points: c.points, skillPoints: c.skillPoints, gear: c.gear } : null,
      battle: b ? { id: b.battleId, round: b.round, over: b.over, winner: b.winner, fanStage: b.fanStage, formation: b.formation, items: b.items,
        units: b.units.map((u) => ({ id: u.id, key: u.key, side: u.side, name: u.name, hp: u.hp, maxHp: u.maxHp, mp: u.mp, sp: u.sp, alive: u.alive, element: u.element, form: u.form?.id ?? null, charging: u.charging, chargeTarget: u.chargeTarget ?? null, skills: u.skills, catchKey: u.catchKey })) } : null,
      audio: audio.inspect(),
    }));
  },
};

boot();
