// 场景枢纽：把战役状态变成场景里的人、阵与任务，处理点人、过阵、支路去处与封妖令。
// 主线剧情本身写在 story.js，这里只负责「找到谁、走到哪」。

import { h, han, wait, armGuard } from '../core/dom.js';
import { firstTime } from '../core/store.js';
import { SCENES, LANDMARKS } from '../data/maps.js';
import { STORY, CHOICES } from '../data/story.js';
import { uiArt, itemArt, placeArt, faceStyle } from '../data/art.js';
import { createWorld } from '../world/scene.js';
import { createHud } from '../world/hud.js';
import {
  mainQuest, bountyQuest, bullUnmasked, reached, portalLocked, npcPresent, followers, portalToward, bountyOpen, acceptBounty, reportBounty,
  explore, pendingTeam, pendingPets, barksFor, npcLook, landmarkLook, cakeOpen, hairOwed, shedsBurnt, demonName, HAIR_PRICE,
} from '../rules/campaign.js';
import { say, choose, toast, wipe, modalOpen } from '../ui/dialogue.js';
import { openMembers, openBag, openShop, openSettings, expLine } from '../ui/panels.js';
import { bubble, fly, pickCards, peekable } from '../ui/kit.js';
import { setTalkWorld } from '../ui/talk.js';
import { decide } from './decide.js';
import { audio } from '../core/audio.js';

const FAN = itemArt('truefan');
const WARES = { gaoshao: itemArt('jinchuang'), laozhe: itemArt('jingtie') }; // 走近了才亮出来
// 地名就用通往那里的那座阵上写的
const SIGN = Object.fromEntries(Object.values(SCENES).flatMap((s) => Object.values(s.portals).map((p) => [p.to, p.label])));
const face = (key) => h('span.face', { style: faceStyle(key) });
const place = (scene) => h('img.round', { src: placeArt(scene), alt: '' });
const rewardArt = (o) => (o.reward.items ? itemArt(Object.keys(o.reward.items)[0]) : uiArt('coin'));
const eitherOr = (def) => def.options.length === 2 && !def.decide;

const factsOf = (c) => (shedsBurnt(c) ? ['burnt'] : []); // 地图上看得见的后果

export function createHub(game) {
  const root = h('div.screen.world.hidden', { data: { ui: 'world' } });
  game.stage.append(root);
  let world = null, hud = null, busy = false, travel = null, mounted = false, frameN = 0, saying = null;
  const C = () => game.c;

  function mount() {
    if (mounted) return;
    mounted = true;
    world = createWorld(root, {
      onActor, onPortal, onSpot,
      onMove: () => { if (!manualGuard) travel = null; },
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
  let manualGuard = false;

  // 头顶冒个泡：说一句，或画几样东西。人走泡跟，读完自己收
  function mutter(id, what, { hold = 900 } = {}) {
    const b = bubble(() => world.headOf(id), what, { who: id, hold });
    saying = b;
    return b.done.then(() => b.close());
  }
  const show = (id, ...pics) => mutter(id, { pics }, { hold: 2200 });
  // 这人还有没说过的话就说一句，一局各一次
  function speak(id) {
    const line = barksFor(C(), id).find((l) => firstTime(`said-${id}-${l.slice(0, 4)}`));
    return line ? mutter(id, line) : null;
  }
  const gift = (from, items, to = 'bag') => { audio.sfx('coin'); return fly(items, typeof from === 'string' ? () => world.headOf(from) : from, hud.at(to)); };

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
      else if (id === 'tudi' && bountyOpen(c)) mark = b.state === 'report' ? 'check' : b.state === 'idle' ? 'scroll' : null;
      const look = npcLook(c, sceneId, id);
      list.push({ id, art: look.art ?? n.art, name: id === 'tudi' && look.title !== n.title ? look.title : look.name ?? n.name, x: look.at[0], y: look.at[1], h: look.h ?? n.h, kind: n.foe ? 'foe' : 'npc', still: !!n.foe, mark, ware: WARES[id] ?? null });
    }
    if (b.state === 'hunt' && b.demon?.scene === sceneId) list.push({ id: b.demon.id, art: b.demon.art, name: demonName(b.demon), x: b.demon.x, y: b.demon.y, h: 112, kind: 'foe', wander: true, bounty: true });
    return list;
  }

  function refresh() {
    if (!world?.sceneId) return;
    const c = C();
    const scene = SCENES[world.sceneId];
    world.setActors(actorsFor(scene.id));
    world.setPortals(Object.entries(scene.portals).map(([id, p]) => ({ id, to: p.to, x: p.at[0], y: p.at[1], name: p.label, locked: !!portalLocked(c, p.to) })));
    world.setSpots(Object.entries(scene.landmarks ?? {}).map(([id, s]) => {
      const look = landmarkLook(c, scene.id, id), def = LANDMARKS[id];
      return { id, name: look.name, x: s.at[0], y: s.at[1], done: look.done, again: !eitherOr(def), items: eitherOr(def) ? def.options.map(rewardArt) : null };
    }));
    const side = bountyQuest(c), main = mainQuest(c, scene.id);
    hud.goals(bullUnmasked(c) ? 'rematch' : c.stage, main, side && { ...side, bounty: c.bounty });
    hud.hero(expLine(c));
    hud.beads({ hero: pendingTeam(c), pet: pendingPets(c) });
    hud.pets(c.pets.length > 0);
  }

  // 小地图上要去的那一点：人在这张图上就是他，不在就是该走的那座阵
  function aim() {
    const q = mainQuest(C()), here = world.sceneId;
    if (q.scene !== here) return SCENES[here].portals[portalToward(here, q.scene)].at;
    const a = world.actor(q.npc);
    return a && [a.x, a.y];
  }
  const roomy = matchMedia('(min-width: 701px) and (min-height: 441px)'); // 手机上不放小地图
  function onFrame() {
    if (world.moving) hud.names(false); // 一迈步就收图标的名字
    frameN += 1;
    if (frameN % 6) return;
    const [x, y] = world.position();
    if (roomy.matches) world.drawMinimap(hud.mapCanvas, aim());
    root.dataset.scene = world.sceneId; root.dataset.x = x; root.dataset.y = y; root.dataset.moving = world.moving ? '1' : '0';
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
    hud.names(!reached(c, 'borrow2'));
    // 毫毛变的铜钱现了形：进庄子就被叫住。画面展开这一刻就锁住，免得刚起步又被拦下
    const called = sceneId === 'village' && hairOwed(c);
    world.lock(called || hold);
    world.start();
    audio.music(SCENES[sceneId].music);
    root.dataset.ready = '1';
    // 墨圈没散开时点什么都落在墨上，这时也算忙着
    busy = called || hold || fade;
    if (fade) { await wipe('open'); busy = called || hold; }
    greet();
    // 被人叫住说完话，先前那趟自动赶路就作罢，要走再点一次寻路
    if (called) { busy = false; await run(hairReturned); }
    if (travel && !hold) continueTravel();
  }
  // 头一回到这张图，地名亮两秒；正说着话就等说完
  function greet() { if (visible() && !busy && !modalOpen() && firstTime(`place-${world.sceneId}`)) hud.place(SIGN[world.sceneId]); }
  async function hairReturned() {
    const c = C();
    const { at, shade } = SCENES.village.npcs.gaoshao;
    let call = null;
    // 收回毫毛，话没说完他已挑担往阴处去；补了钱，他收好再回糕摊
    const leave = () => { call?.close(); if (c.flags.hair === 'take') world.send('gaoshao', ...shade); };
    if (!c.flags.hair) {
      call = bubble(() => world.headOf('gaoshao'), STORY.hairCall, { who: 'gaoshao' });
      await wait(1200);
    } else leave();
    const due = Math.min(HAIR_PRICE, c.money);
    await decide(game, 'hair', STORY.hair, CHOICES.hair.options.map((o) => (o.key === 'pay' && due < HAIR_PRICE ? { ...o, label: `补他${han(due)}两` } : o)), leave);
    if (c.flags.hair !== 'take') world.send('gaoshao', ...at);
  }
  function leave() {
    if (!mounted) return;
    remember();
    saying?.close(); hud.rest();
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
    saying?.close();
    try { await fn(); } finally {
      busy = false;
      if (visible()) { world.lock(false); refresh(); greet(); }
    }
  }

  // ---------- 点人 ----------
  // 点他就是做他的事：摊主摆开铺子，土地派令收令，妖怪开打。没事可做的，头顶冒个泡
  function onActor(a) {
    if (busy || modalOpen()) return null;
    const c = C();
    const quest = mainQuest(c);
    if (a.bounty) return run(() => game.story.bountyFight());
    if (quest.scene === world.sceneId && quest.npc === a.id) return run(() => game.story.main());
    if (a.id === 'tudi') return tudi(a);
    if (WARES[a.id]) return run(async () => {
      if (a.id === 'gaoshao' && (cakeOpen(c) || c.flags.unheard?.cake)) { await decide(game, 'cake', STORY.cake); refresh(); }
      await openShop(c, a.id, { onChange: () => { game.save(); refresh(); } });
      speak(a.id);
    });
    if (a.id === 'luosha') return speak('luosha') ?? show('luosha', face('huobao'));
    if (a.id.startsWith('guard')) return show(a.id, face('yumian')); // 问我没用，找前头那位
    return null;
  }

  function tudi(a) {
    const c = C(), b = c.bounty;
    if (!bountyOpen(c)) return show('tudi', place('cuiyun'), 'arrow', FAN);
    if (b.state === 'hunt') return show('tudi', place(b.demon.scene), 'arrow', face(b.demon.art));
    return run(async () => {
      if (b.state === 'report') {
        reportBounty(c);
        world.bow('tudi');
        audio.sfx('levelup');
        refresh();
        game.save();
        await show('tudi', uiArt('quest'), 'check');
        // 十环满了：谢礼这时才抛过来，下一轮等再来点他
        if (!b.ring) { await wait(500); await gift('tudi', (roundGift ?? []).map(itemArt)); roundGift = null; return; }
      }
      await speak('tudi');
      if (!acceptBounty(c)) return;
      audio.sfx('quest');
      const disc = hud.at('bounty');
      if (disc) await fly(uiArt('quest'), () => world.headOf('tudi'), disc);
      game.save();
      refresh();
      await show('tudi', place(c.bounty.demon.scene), 'arrow', face(c.bounty.demon.art)); // 往哪去，除哪一个
    });
  }
  let roundGift = null; // 满十环的那件谢礼，已经落账，只等他亲手抛过来

  // ---------- 过阵与支路 ----------
  // 过不去：头顶冒出还差的那一样
  function barred(to) { travel = null; if (to === 'huokou') show('hero', face('luosha'), 'arrow', FAN); else show('hero', place('huokou')); }
  async function onPortal(p) {
    if (busy || modalOpen()) return;
    const locked = portalLocked(C(), p.to);
    if (locked) { barred(p.to); return; }
    const keep = travel;
    busy = true; world.lock(true);
    audio.sfx('portal');
    const from = world.sceneId;
    await wipe('close');
    travel = keep;
    await enter(p.to, { at: SCENES[p.to].arrivals[from] ?? SCENES[p.to].spawn, fade: true });
    game.save();
  }

  // 两样东西摆在地上，拿一样；点别处就先不动
  function pickOne(s, def) {
    return new Promise((resolve) => {
      const [x, y] = world.screenOf(s.x, s.y);
      const cards = def.options.map((o) => peekable(h('button.opt.spot-item', { type: 'button', data: { key: o.key }, 'aria-label': o.label }, h('img', { src: rewardArt(o), alt: '' }), o.reward.money && h('em', {}, o.reward.money)), `spot-${o.key}`, () => ({ pic: rewardArt(o), name: o.label })));
      const done = (key) => { window.removeEventListener('keydown', onKey, true); mask.remove(); resolve({ key, from: at }); };
      const row = h('div.spot-items', { style: { left: `${Math.max(96, Math.min(innerWidth - 96, x))}px`, top: `${Math.max(90, Math.min(innerHeight - 70, y - 150))}px` } }, cards);
      const mask = h('div.mask.clear.spot-pick', { data: { ui: 'landmark' }, onclick: (e) => { if (e.target === mask) done(null); } }, row);
      let at = null;
      const picks = pickCards(cards, { onPick: (key) => { const r = cards.find((c) => c.dataset.key === key).getBoundingClientRect(); at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; done(key); } });
      const onKey = (e) => {
        const dir = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (dir) picks.step(dir); else if (e.key === 'Escape') done(null); else return;
        e.preventDefault(); e.stopPropagation();
      };
      window.addEventListener('keydown', onKey, true);
      armGuard(mask, 260);
      document.getElementById('overlay').append(mask);
    });
  }

  function onSpot(s) {
    if (busy || modalOpen()) return null;
    return run(async () => {
      const c = C();
      const def = LANDMARKS[s.id];
      const look = landmarkLook(c, world.sceneId, s.id);
      if (eitherOr(def)) {
        const { key, from } = await pickOne(s, def);
        const done = key && explore(c, world.sceneId, s.id, key);
        if (!done) return;
        refresh();
        game.save();
        await gift(from, rewardArt(done), done.reward.money ? 'purse' : 'bag');
        hud.gain(done.reward.money ? 'purse' : 'bag', done.reward.money ?? Object.values(done.reward.items)[0]);
        return;
      }
      if (def.show) {
        if (explore(c, world.sceneId, s.id, def.options[0].key)) game.save();
        audio.sfx(def.show === 'gust' ? 'fan1' : 'quest');
        if (def.show === 'gust') world.gust(); else world.trail([1800, 975], [2100, 1125], [2200, 1172]);
        return;
      }
      if (def.burnt && shedsBurnt(c)) c.flags.burntSeen = true;
      if (c.explored[s.id]) { mutter('hero', look.revisit); game.save(); return; }
      if (!def.decide) {
        const done = explore(c, world.sceneId, s.id, def.options[0].key);
        audio.sfx('quest');
        await say([{ who: null, text: `${def.intro} ${done.result}` }]);
        game.save();
        return;
      }
      const pick = await choose({ title: def.title, sub: look.intro, options: def.options.map((o) => ({ key: o.key, label: o.label, note: o.note })), id: 'landmark' });
      const done = explore(c, world.sceneId, s.id, pick);
      if (!done) { toast('银两不够'); return; }
      audio.sfx('coin');
      // 簿子上的事翻出来给人看：添了羊，末页就是四只
      await say([{ who: null, text: `${done.result}${def[pick] ?? ''}` }]);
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
      if (locked) { barred(p.to); manualGuard = false; return; }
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
    const p = key === 'hero' ? openMembers(c, { onChange }) : key === 'pet' ? openMembers(c, { pets: true, onChange }) : key === 'bag' ? openBag(c, { onChange })
      : openSettings({ inGame: true, onSave: () => { remember(); game.save(); }, onTitle: () => { remember(); game.save(); game.toTitle(); }, onApply: () => game.applySettings() });
    p.then(() => { if (!busy) world.lock(false); refresh(); });
  }

  return {
    enter, leave, refresh, run, track, remember,
    get sceneId() { return world?.sceneId ?? null; },
    get busy() { return busy; },
    // 场上谁把东西抛给悟空：飞进背囊
    gift: (from, keys) => gift(from, keys.map(itemArt)),
    owe(keys) { roundGift = keys; },
    // 头一分钟：一只手点给他看，目标牌一点就自己走过去
    firstMinute() { hud.teach(() => visible() && !busy && !modalOpen() && !world.moving); },
    probe: () => ({ ...(world?.probe() ?? {}), busy, hidden: root.classList.contains('hidden') }),
    destroy() { setTalkWorld(null); mounted = false; world?.destroy(); hud?.destroy(); root.remove(); },
  };
}
