// 场景枢纽：把战役状态变成场景里的人、阵与任务，处理点人、过阵、支路去处与封妖令。
// 主线剧情本身写在 story.js，这里只负责「找到谁、走到哪」。

import { h, han, wait } from '../core/dom.js';
import { SCENES, BANTER, LANDMARKS } from '../data/maps.js';
import { BOUNTY, STORY, CHOICES } from '../data/story.js';
import { createWorld } from '../world/scene.js';
import { createHud } from '../world/hud.js';
import {
  mainQuest, bountyQuest, portalLocked, npcPresent, followers, portalToward, bountyOpen, acceptBounty, reportBounty,
  explore, pendingTeam, pendingPets, barksFor, npcLook, landmarkLook, cakeOpen, hairOwed, shedsBurnt, demonName, HAIR_PRICE,
} from '../rules/campaign.js';
import { say, choose, toast, wipe, modalOpen, getDialogueLog } from '../ui/dialogue.js';
import { openMembers, openBag, openQuests, openFormation, openShop, openSettings, openJournal, expLine } from '../ui/panels.js';
import { setTalkWorld } from '../ui/talk.js';
import { decide } from './decide.js';
import { audio } from '../core/audio.js';

const factsOf = (c) => (shedsBurnt(c) ? ['burnt'] : []); // 地图上看得见的后果

export function createHub(game) {
  const root = h('div.screen.world.hidden', { data: { ui: 'world' } });
  game.stage.append(root);
  let world = null, hud = null, busy = false, travel = null, mounted = false, chatter = 0, barkIdx = 0, frameN = 0, nailsSaid = false;
  const C = () => game.c;

  function mount() {
    if (mounted) return;
    mounted = true;
    world = createWorld(root, {
      onActor, onPortal, onSpot,
      onMove: () => { if (hintLive) { hintLive = false; hud.hint(null); } travelCancelIfManual(); },
      onFrame,
    });
    hud = createHud(root, {
      onTrack: (q) => track(q),
      onIcon: (key) => openIcon(key),
      onMinimap: (x, y) => { if (!busy && !modalOpen()) { travel = null; world.goTo(x, y); } },
    });
  }
  // 有人开口时，场景停住让出身后那张静帧；话说完接着走
  const visible = () => mounted && !root.classList.contains('hidden');
  setTalkWorld(() => (visible() && world.sceneId ? { root, scene: world.sceneId, facts: factsOf(C()), canvas: root.querySelector('.world-canvas'), at: world.screenOf, pause: () => world.pause(), resume: () => { if (visible()) world.start(); } } : null));
  let hintLive = false, manualGuard = false;
  function travelCancelIfManual() { if (!manualGuard) travel = null; }

  // ---------- 场景里有谁 ----------
  function actorsFor(sceneId) {
    const c = C();
    const quest = mainQuest(c);
    const b = c.bounty;
    const list = [];
    for (const [id, n] of Object.entries(SCENES[sceneId].npcs)) {
      if (!npcPresent(c, sceneId, id)) continue;
      let mark = null;
      if (quest.scene === sceneId && quest.npc === id) mark = '!';
      else if (id === 'tudi' && bountyOpen(c)) mark = b.state === 'report' ? '?' : b.state === 'idle' ? '令' : null;
      const look = npcLook(c, sceneId, id);
      list.push({ id, art: look.art ?? n.art, name: look.name ?? n.name, title: look.title, x: look.at[0], y: look.at[1], h: look.h ?? n.h, kind: n.foe ? 'foe' : 'npc', still: !!n.foe, mark });
    }
    if (b.state === 'hunt' && b.demon?.scene === sceneId) list.push({ id: b.demon.id, art: b.demon.art, name: demonName(b.demon), title: '封妖令', x: b.demon.x, y: b.demon.y, h: 112, kind: 'foe', wander: true, bounty: true });
    return list;
  }

  function questList() {
    const c = C();
    const main = mainQuest(c, world?.sceneId);
    const list = [{ id: 'main', ...main }];
    const side = bountyQuest(c);
    if (side) list.push({ id: 'bounty', side: true, ...side });
    return list;
  }

  function refresh() {
    if (!world?.sceneId) return;
    const c = C();
    const scene = SCENES[world.sceneId];
    world.setActors(actorsFor(scene.id));
    world.setPortals(Object.entries(scene.portals).map(([id, p]) => ({ id, to: p.to, x: p.at[0], y: p.at[1], label: p.label, locked: !!portalLocked(c, p.to) })));
    world.setSpots(Object.entries(scene.landmarks ?? {}).map(([id, s]) => { const look = landmarkLook(c, scene.id, id); return { id, name: look.name, x: s.at[0], y: s.at[1], done: look.done }; }));
    hud.quests(questList());
    hud.hero(expLine(c));
    hud.dots({ hero: pendingTeam(c), pet: pendingPets(c) });
  }

  function onFrame(dt) {
    frameN += 1;
    if (frameN % 6 === 0) {
      const [x, y] = world.position();
      const scene = SCENES[world.sceneId];
      hud.place(scene.region, scene.name, x, y);
      world.drawMinimap(hud.mapCanvas);
      root.dataset.scene = world.sceneId; root.dataset.x = x; root.dataset.y = y; root.dataset.moving = world.moving ? '1' : '0';
    }
    // 直扇火口烧了棚：再走过铁匠跟前，他手上的活先换了人家
    if (!nailsSaid && frameN % 6 === 0 && world.sceneId === 'village' && !busy && shedsBurnt(C())) {
      const smith = world.actor('laozhe'), [x, y] = world.position();
      if (smith && Math.hypot(smith.x - x, smith.y - y) < 420) { nailsSaid = true; world.say('laozhe', barksFor(C(), 'laozhe')[0], 5); }
    }
    // 闲话：隔一阵有人说一句
    chatter += dt;
    if (chatter > 9 && !busy && !modalOpen()) {
      chatter = 0;
      const sceneId = world.sceneId;
      if (barkIdx % 2 === 0) {
        const pool = BANTER.filter((x) => (!x.scenes || x.scenes.includes(sceneId)) && followers(C()).includes(x.who) && world.onScreen(`f-${x.who}`));
        if (pool.length) { const line = pool[(barkIdx / 2) % pool.length | 0]; world.say(`f-${line.who}`, line.text); }
      } else {
        const ids = Object.keys(SCENES[sceneId].npcs).filter((id) => barksFor(C(), id).length && npcPresent(C(), sceneId, id) && world.onScreen(id));
        if (ids.length) { const id = ids[barkIdx % ids.length], lines = barksFor(C(), id); world.say(id, lines[(barkIdx >> 1) % lines.length]); }
      }
      barkIdx += 1;
    }
  }

  // ---------- 进出场景 ----------
  // hold：戏还没演完就回到场上，行走与点人仍锁着，等这段剧情收尾再放开
  async function enter(sceneId, { at = null, fade = false, hold = false } = {}) {
    mount();
    const c = C();
    root.classList.remove('hidden');
    hud.show(true);
    root.dataset.ready = '0';
    await world.enter(sceneId, { at: at ?? (c.world.scene === sceneId && c.world.x != null ? [c.world.x, c.world.y] : null), party: followers(c), facts: factsOf(c) });
    c.world = { scene: sceneId, x: world.position()[0], y: world.position()[1] };
    refresh();
    // 毫毛变的铜钱现了形：进庄子就被叫住。画面展开这一刻就锁住，免得刚起步又被拦下
    const called = sceneId === 'village' && hairOwed(c);
    world.lock(called || hold);
    world.start();
    audio.music(SCENES[sceneId].music);
    root.dataset.ready = '1';
    // 墨圈没散开时点什么都落在墨上，这时也算忙着
    busy = called || hold || fade;
    if (fade) { await wipe('open'); busy = called || hold; }
    // 被人叫住说完话，先前那趟自动赶路就作罢，要走再点一次寻路
    if (called) { busy = false; await run(hairReturned); }
    if (travel && !hold) continueTravel();
  }
  async function hairReturned() {
    const c = C();
    const { at, shade } = SCENES.village.npcs.gaoshao;
    // 收回毫毛，话没说完他已挑担往阴处去；补了钱，他收好再回糕摊
    const leave = () => { world.say('gaoshao', '', 0); if (c.flags.hair === 'take') world.send('gaoshao', ...shade); };
    if (!c.flags.hair) {
      world.say('gaoshao', STORY.hairCall, 60);
      await wait(1200);
    } else leave();
    const due = Math.min(HAIR_PRICE, c.money);
    await decide(game, 'hair', STORY.hair, CHOICES.hair.options.map((o) => (o.key === 'pay' && due < HAIR_PRICE ? { ...o, label: `补他${han(due)}两` } : o)), leave);
    if (c.flags.hair !== 'take') world.send('gaoshao', ...at);
  }
  function leave() {
    if (!mounted) return;
    remember();
    world.pause();
    root.classList.add('hidden');
  }
  function remember() {
    if (world?.sceneId) { const [x, y] = world.position(); C().world = { scene: world.sceneId, x, y }; }
  }

  // 做一段剧情：锁住行走，做完按战役状态刷新场景
  async function run(fn) {
    if (busy) return;
    busy = true; travel = null;
    world.lock(true); world.stop();
    hud.hint(null); hud.flash(false); hintLive = false;
    try { await fn(); } finally {
      busy = false;
      if (!root.classList.contains('hidden')) { world.lock(false); refresh(); }
    }
  }

  // ---------- 点人 ----------
  async function npcMenu(a, options) {
    const lines = barksFor(C(), a.id);
    const line = lines[(barkIdx += 1) % lines.length] ?? '';
    return choose({ title: a.name, sub: options.text ?? line, options: [...options.list, { key: 'bye', label: '告辞' }], id: 'npc-menu' });
  }

  function onActor(a) {
    if (busy || modalOpen()) return;
    const c = C();
    const sceneId = world.sceneId;
    const quest = mainQuest(c);
    if (a.bounty) return run(() => game.story.bountyFight());
    if (quest.scene === sceneId && quest.npc === a.id) return run(() => game.story.main());
    if (a.id === 'tudi') return run(() => tudiMenu(a));
    if (a.id === 'gaoshao' || a.id === 'laozhe') return run(async () => {
      if (a.id === 'gaoshao' && (cakeOpen(c) || c.flags.unheard?.cake)) await decide(game, 'cake', STORY.cake);
      const pick = await npcMenu(a, { list: [{ key: 'shop', label: a.id === 'gaoshao' ? '买丹药与捕妖绳' : '买兵器护甲' }] });
      if (pick === 'shop') { await openShop(c, a.id, { onChange: () => { game.save(); refresh(); } }); }
    });
    const lines = barksFor(c, a.id);
    world.say(a.id, lines[(barkIdx += 1) % lines.length] ?? '……');
    return null;
  }

  async function tudiMenu(a) {
    const c = C();
    if (!bountyOpen(c)) { await say([{ who: 'tudi', text: c.stage === 'ask' ? '大圣，有话请讲。' : '芭蕉洞从庄南的山路上去。大圣记着，先开口借，莫一上来便动棒。' }]); return; }
    const b = c.bounty;
    if (b.state === 'hunt') { await say([{ who: 'tudi', text: BOUNTY.hunting }]); return; }
    if (b.state === 'report') { reportBounty(c); game.log('封妖回报：土地记下了这一环。', true); }
    const pick = await npcMenu(a, { text: b.total > 0 ? BOUNTY.report : BOUNTY.offer, list: [{ key: 'take', label: '接下封妖令', note: '除游走火妖，得历练银两' }] });
    if (pick === 'take') {
      const demon = acceptBounty(c);
      if (demon) { audio.sfx('quest'); toast(`封妖令：${SCENES[demon.scene].name}有${demon.name}作乱`); game.log(`接下封妖令：去${SCENES[demon.scene].name}收服${demon.name}。`, true); }
    }
    game.save();
  }

  // ---------- 过阵与支路 ----------
  async function onPortal(p) {
    if (busy || modalOpen()) return;
    const locked = portalLocked(C(), p.to);
    if (locked) { world.say('hero', locked); travel = null; return; }
    const keep = travel;
    busy = true; world.lock(true);
    audio.sfx('portal');
    const from = world.sceneId;
    await wipe('close');
    travel = keep;
    await enter(p.to, { at: SCENES[p.to].arrivals[from] ?? SCENES[p.to].spawn, fade: true });
    game.log(`来到${SCENES[p.to].region} · ${SCENES[p.to].name}。`);
    game.save();
  }

  function onSpot(s) {
    if (busy || modalOpen()) return null;
    return run(async () => {
      const c = C();
      const def = LANDMARKS[s.id];
      const look = landmarkLook(c, world.sceneId, s.id);
      if (def.burnt && shedsBurnt(c)) c.flags.burntSeen = true;
      if (c.explored[s.id]) { world.say('hero', look.revisit, 5); game.save(); return; }
      if (def.options.length === 1) {
        const done = explore(c, world.sceneId, s.id, def.options[0].key);
        if (!done) return;
        audio.sfx('quest');
        await say([{ who: null, text: `${def.intro} ${done.result}` }]);
        game.log(`见闻：${def.title}。`, true);
        game.save();
        return;
      }
      const pick = await choose({ title: def.title, sub: look.intro, options: [...def.options.map((o) => ({ key: o.key, label: o.label, note: o.note })), ...(def.decide ? [] : [{ key: 'later', label: '先不动' }])], id: 'landmark' });
      if (pick === 'later') return;
      const done = explore(c, world.sceneId, s.id, pick);
      if (!done) { toast('银两不够'); return; }
      audio.sfx('coin');
      // 簿子上的事翻出来给人看：添了羊，末页就是四只
      if (def.decide) await say([{ who: null, text: `${done.result}${def[pick] ?? ''}` }]); else toast(done.result, 'good');
      game.log(`见闻：${def.title} — ${done.result}`, true);
      game.save();
    });
  }

  // ---------- 自动寻路（可跨图） ----------
  function track(q) {
    if (busy || modalOpen() || !q.scene) return;
    travel = { scene: q.scene, npc: q.npc };
    audio.sfx('click');
    continueTravel();
  }
  function continueTravel() {
    if (!travel || busy) return;
    const here = world.sceneId;
    manualGuard = true;
    if (travel.scene !== here) {
      const via = portalToward(here, travel.scene);
      const p = SCENES[here].portals[via];
      const locked = portalLocked(C(), p.to);
      if (locked) { world.say('hero', locked); travel = null; manualGuard = false; return; }
      world.approach(p.at[0], p.at[1], () => onPortal({ to: p.to, x: p.at[0], y: p.at[1] }), 40);
    } else {
      const a = travel.npc ? world.actor(travel.npc) : null;
      travel = null;
      if (a) world.chase(a, () => onActor(a));
    }
    manualGuard = false;
  }

  function openIcon(key) {
    if (busy || modalOpen()) return;
    const c = C();
    const onChange = () => { game.save(); refresh(); };
    world.lock(true);
    const p = key === 'hero' ? openMembers(c, { onChange }) : key === 'pet' ? openMembers(c, { pets: true, onChange })
      : key === 'bag' ? openBag(c, { onChange }) : key === 'quest' ? openQuests(c, world.sceneId, { onTrack: (q) => setTimeout(() => track(q), 0) })
        : key === 'formation' ? openFormation(c, { onChange }) : key === 'journal' ? openJournal(hud.getLogs(), getDialogueLog())
          : openSettings({ inGame: true, onSave: () => { remember(); game.save(); }, onTitle: () => { remember(); game.save(); game.toTitle(); }, onApply: () => game.applySettings() });
    p.then(() => { if (!busy) world.lock(false); refresh(); });
  }

  return {
    enter, leave, refresh, run, track, remember,
    get sceneId() { return world?.sceneId ?? null; },
    get busy() { return busy; },
    say: (id, text) => world?.say(id, text),
    log: (text, sys) => hud?.log(text, sys),
    firstMinute() { hud.flash(true); },
    probe: () => ({ ...(world?.probe() ?? {}), busy, hidden: root.classList.contains('hidden') }),
    destroy() { setTalkWorld(null); mounted = false; world?.destroy(); hud?.destroy(); root.remove(); },
  };
}
