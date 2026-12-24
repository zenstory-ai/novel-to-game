// 场景枢纽：把战役状态变成场景里的人、阵与任务，处理点人、过阵、支路去处与封妖令。
// 主线剧情本身写在 story.js，这里只负责「找到谁、走到哪」。

import { h, wait, waitReal, armGuard } from '../core/dom.js';
import { firstTime, settings } from '../core/store.js';
import { SCENES, LANDMARKS } from '../data/maps.js';
import { uiArt, itemArt, faceStyle } from '../data/art.js';
import { createWorld } from '../world/scene.js';
import { createHud } from '../world/hud.js';
import {
  mainQuest, bountyQuest, bullUnmasked, portalLocked, npcPresent, followers, portalToward, bountyOpen, acceptBounty, reportBounty,
  explore, pendingTeam, pendingPets, barksFor, npcLook, landmarkLook, itemLabel, cakeOpen, hairOwed, shedsBurnt, demonName,
} from '../rules/campaign.js';
import { say, wipe, modalOpen, room } from '../ui/dialogue.js';
import { openMembers, openBag, openShop, openSettings, expLine } from '../ui/panels.js';
import { bubble, fly, pickCards } from '../ui/kit.js';
import { teach } from '../ui/teach.js';
import { ITEMS, EQUIPS, PARTY as PALS } from '../data/combat.js';
import { BRIEF } from '../data/brief.js';
import { STORY } from '../data/story.js';
import { buyCake, hairInPalm, offeringBook } from './field.js';
import { stepPrint } from './closeups.js';
import { audio } from '../core/audio.js';

const WARES = { gaoshao: itemArt('jinchuang'), laozhe: itemArt('jingtie') }; // 走近了才亮出来
// 地名就用通往那里的那座阵上写的
const SIGN = Object.fromEntries(Object.values(SCENES).flatMap((s) => Object.values(s.portals).map((p) => [p.to, p.label])));
const face = (key) => h('span.face', { style: faceStyle(key) });
const rewardArt = (o) => (o.reward.items ? itemArt(Object.keys(o.reward.items)[0]) : uiArt('coin'));
const eitherOr = (def) => def.options.length === 2 && !def.decide;

const stockOf = (c) => ({ ...c.items, ...c.equipBag });

const factsOf = (c) => (shedsBurnt(c) ? ['burnt'] : []); // 地图上看得见的后果

export function createHub(game) {
  const root = h('div.screen.world.hidden', { data: { ui: 'world' } });
  game.stage.append(root);
  let world = null, hud = null, busy = false, travel = null, mounted = false, frameN = 0, saying = null, sayer = null, tip = null;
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
  const visible = () => mounted && !root.classList.contains('hidden');
  // 剧情里谁开口，泡就挂在地图上这个人头顶
  const IDS = { wukong: 'hero', niumowang: 'fakeBajie' }, PARTY = new Set(['hero', 'tang', 'bajie', 'sha']);
  const leaveRoom = room((who) => { if (!visible() || !world.sceneId) return null; const id = [who, IDS[who]].find((k) => PARTY.has(k) || world.actor(k)); return id ? world.headOf(id) : null; });
  let manualGuard = false;

  // 头顶冒个泡：说一句，或画几样东西。人走泡跟，读完自己收
  function mutter(id, what, { hold = 900 } = {}) {
    const b = bubble(() => world.headOf(id), what, { who: id, hold });
    saying = b; sayer = id;
    return b.done.then(() => { b.close(); if (saying === b) saying = null; });
  }
  const show = (id, ...pics) => mutter(id, { pics }, { hold: 2200 });
  // 这人还有没说过的话就说一句，一局各一次
  function speak(id) {
    const line = barksFor(C(), id).find((l) => firstTime(`said-${id}-${l.slice(0, 4)}`));
    if (!line) return null;
    settings.seen[`last-${id}`] = line;
    return mutter(id, line);
  }
  // 没事可办，把他最近说过的那一泡再说一遍
  const again = (id) => (settings.seen[`last-${id}`] ? mutter(id, settings.seen[`last-${id}`]) : null);
  // 收了什么按行囊里实际多出来的数写；翻不出差数的（早落了账），就是一件
  let stock = {};
  function gained(keys) {
    const c = C(), now = stockOf(c);
    hud.gain('bag', keys.map((k) => ({ name: EQUIPS[k]?.name ?? itemLabel(c, k).name, n: ITEMS[k]?.target === 'none' ? 1 : Math.max(1, (now[k] ?? 0) - (stock[k] ?? 0)) })));
    stock = now;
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
      list.push({ id, art: look.art ?? n.art, name: id === 'tudi' && look.title !== n.title ? look.title : look.name ?? n.name, x: look.at[0], y: look.at[1], h: look.h ?? n.h, kind: n.foe ? 'foe' : 'npc', still: !!n.foe, named: !n.foe && (id !== 'fakeBajie' || !!look.name), meet: n.meet, mark, ware: WARES[id] ?? null });
    }
    if (b.state === 'hunt' && b.demon?.scene === sceneId) list.push({ id: b.demon.id, art: b.demon.art, name: demonName(b.demon), x: b.demon.x, y: b.demon.y, h: 112, kind: 'foe', wander: true, bounty: true });
    return list;
  }

  function refresh() {
    if (!world?.sceneId) return;
    const c = C();
    const scene = SCENES[world.sceneId];
    const via = portalToward(scene.id, mainQuest(c).scene);
    world.setActors(actorsFor(scene.id));
    world.setPortals(Object.entries(scene.portals).map(([id, p]) => ({ id, to: p.to, x: p.at[0], y: p.at[1], name: p.label, locked: portalLocked(c, p.to), aim: id === via })));
    world.setSpots(Object.entries(scene.landmarks ?? {}).map(([id, s]) => {
      const look = landmarkLook(c, scene.id, id), def = LANDMARKS[id];
      return { id, name: look.name, x: s.at[0], y: s.at[1], done: look.done, again: !eitherOr(def) && def.show !== 'step', // 脚印合过一回就不再重演
         items: eitherOr(def) ? def.options.map(rewardArt) : null };
    }));
    // 两枚都叫他去找眼前同一个人时，只留主线那枚
    const main = mainQuest(c, scene.id), due = bountyQuest(c, scene.id), side = due && due.scene === main.scene && due.npc === main.npc ? null : due;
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
    root.classList.remove('hidden', 'staged');
    hud.show(true);
    root.dataset.ready = '0';
    await world.enter(sceneId, { at: at ?? (c.world.scene === sceneId && c.world.x != null ? [c.world.x, c.world.y] : null), party: followers(c), facts: factsOf(c) });
    c.world = { scene: sceneId, x: world.position()[0], y: world.position()[1] };
    game.save(); // 到了哪儿就记在哪儿：这时退出，回来不必从上一处走起
    refresh();
    stock = stockOf(c);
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
  function greet() {
    if (!visible() || busy || modalOpen()) return;
    if (firstTime(`place-${world.sceneId}`)) hud.place(SIGN[world.sceneId], world.headOf('hero').bottom > innerHeight * 0.6);
    if (pendingTeam(C()) > 0) tip = teach('points', () => (visible() && !busy && !modalOpen() ? hud.at('hero') : null), '升级得了点数，点这里加', { until: () => pendingTeam(C()) === 0 });
  }
  async function hairReturned() {
    const c = C();
    const { at, shade } = SCENES.village.npcs.gaoshao;
    // 收回毫毛，他挑担往阴处去；补了钱，他收好再回糕摊
    await film(() => hairInPalm(game, world, () => world.send('gaoshao', ...(c.flags.hair === 'take' ? shade : at))));
  }
  function leave() {
    if (!mounted) return;
    remember();
    saying?.close(); hud.rest();
    world.pause();
    root.classList.add('hidden');
    if (root.classList.contains('staged')) unstage();
  }
  function remember() {
    if (world?.sceneId) { const [x, y] = world.position(); C().world = { scene: world.sceneId, x, y }; }
  }

  // 在地图上演一段：左右的图标收起，镜头听戏里的，演完放开。hold 是演完紧接着换场，先不放，免得镜头又退回去
  const unstage = () => { root.classList.remove('staged'); world.free(); world.hush(false); };
  async function film(fn, { hold = false } = {}) {
    root.classList.add('staged');
    world.hush(true);
    saying?.close();
    try { return await fn(world); } finally { if (!hold && visible()) unstage(); }
  }

  // 做一段剧情：锁住行走，做完按战役状态刷新场景
  async function run(fn) {
    if (busy) return;
    busy = true; travel = null;
    stock = stockOf(C());
    world.lock(true); world.stop();
    saying?.close(); hud.unplace();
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
      if (a.id === 'gaoshao' && (cakeOpen(c) || c.flags.unheard?.cake)) { await film(() => buyCake(game, world)); refresh(); }
      await openShop(c, a.id, { onChange: () => { game.save(); refresh(); } });
      speak(a.id);
    });
    if (a.id === 'luosha') return speak('luosha') ?? again('luosha') ?? show('luosha', face('huobao'));
    if (a.id.startsWith('guard')) return show(a.id, face('yumian')); // 问我没用，找前头那位
    return again(a.id);
  }

  function tudi(a) {
    const c = C(), b = c.bounty;
    if (!bountyOpen(c)) return hud.flash('main');
    if (b.state === 'hunt') return hud.flash('bounty');
    return run(async () => {
      if (b.state === 'report') {
        reportBounty(c);
        world.bow('tudi');
        audio.sfx('levelup');
        refresh();
        game.save();
        if (firstTime('bounty-report')) await say(STORY.bounty.report); else await show('tudi', uiArt('quest'), 'check');
        // 十环满了：谢礼这时才抛过来，下一轮等再来点他
        if (!b.ring) { await wait(500); const keys = roundGift ?? []; roundGift = null; await Promise.all([say(STORY.bounty.roundDone), gift('tudi', keys.map(itemArt)).then(() => gained(keys))]); return; }
      }
      if (!b.total) await say(STORY.bounty.offer); else await speak('tudi'); // 头一回先问他接不接，往后点他就是接
      if (!acceptBounty(c)) return;
      audio.sfx('quest');
      const disc = hud.at('bounty');
      if (disc) await fly(uiArt('quest'), () => world.headOf('tudi'), disc);
      game.save();
      refresh();
      hud.flash('bounty'); // 往哪去，除哪一个，写在那一行
    });
  }
  let roundGift = null; // 满十环的那件谢礼，已经落账，只等他亲手抛过来

  // ---------- 过阵与支路 ----------
  // 过不去：那枚圆画晃一晃，还差哪一件写在它底下
  function barred(to) { travel = null; audio.sfx('thud', { volume: 0.4 }); world.balk(to); }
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

  // 这一处跟前站着的几位，头顶最高的在哪：摆出来的东西连名带注不压着他们的脸
  const crown = (x) => Math.min(...['hero', 'f-tang', 'f-bajie', 'f-sha'].map(world.headOf).filter((p) => Math.abs(p.x - x) < 170).map((p) => p.y));
  // 两样东西摆在地上，拿一样；点别处就先不动
  function pickOne(s, def) {
    return new Promise((resolve) => {
      const [x, y] = world.screenOf(s.x, s.y);
      const note = (o) => BRIEF[Object.keys(o.reward.items ?? {})[0]];
      const cards = def.options.map((o) => h('button.opt.spot-item', { type: 'button', data: { key: o.key }, 'aria-label': [o.label, note(o)].filter(Boolean).join('：') }, h('img', { src: rewardArt(o), alt: '' }), h('b.opt-name', {}, o.label), note(o) && h('span.opt-note', {}, note(o))));
      const done = (key) => { window.removeEventListener('keydown', onKey, true); mask.remove(); world.open(null); resolve({ key, from: at }); };
      const tall = innerWidth < 701, short = innerHeight < 441; // 竖屏让到目标那一行底下，矮屏让到它右边
      const row = h('div.spot-items', { style: { left: `${Math.max(short ? 300 : 150, Math.min(innerWidth - 150, x))}px`, top: `${Math.max(tall ? 176 : short ? 58 : 90, Math.min(innerHeight - 130, y - 150, crown(x) - 104))}px` } }, cards);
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
      world.open(s.id);
      document.getElementById('overlay').append(mask);
    });
  }

  function onSpot(s) {
    if (busy || modalOpen()) return null;
    return run(async () => {
      const c = C();
      const def = LANDMARKS[s.id];
      if (eitherOr(def)) {
        const { key, from } = await pickOne(s, def);
        const done = key && explore(c, world.sceneId, s.id, key);
        if (!done) return;
        refresh();
        game.save();
        await gift(from, rewardArt(done), done.reward.money ? 'purse' : 'bag');
        if (done.reward.money) hud.gain('purse', [{ name: '银两', n: done.reward.money }]); else gained(Object.keys(done.reward.items));
        return;
      }
      if (def.show === 'step') {
        if (await stepPrint({ told: c.flags.guilt === 'pardon' }) === 'done' && explore(c, world.sceneId, s.id, def.options[0].key)) game.save();
        return;
      }
      if (def.show) {
        if (explore(c, world.sceneId, s.id, def.options[0].key)) game.save();
        audio.sfx(def.show === 'gust' ? 'fan1' : 'quest');
        if (def.show === 'gust') world.gust(); else world.trail([1800, 975], [2100, 1125], [2200, 1172]);
        return;
      }
      await offeringBook(game, world.sceneId, s.id, () => { audio.sfx('coin'); refresh(); return hud.at('purse'); });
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
    const onChange = () => { game.save(); refresh(); }, cut = saying && sayer; // 他正说着话就开了面板：话先收起来，关了面板接着说
    saying?.close();
    if (key === 'hero') tip?.stop(true);
    world.lock(true);
    const p = key === 'hero' ? openMembers(c, { onChange }) : key === 'pet' ? openMembers(c, { pets: true, onChange }) : key === 'bag' ? openBag(c, { onChange })
      : openSettings({ inGame: true, onSave: () => { remember(); game.save(); }, onTitle: () => { remember(); game.save(); game.toTitle(); }, onApply: () => game.applySettings() });
    p.then(() => { if (!busy) world.lock(false); refresh(); if (cut && visible()) again(cut); });
  }

  return {
    enter, leave, refresh, run, track, remember, film,
    get sceneId() { return world?.sceneId ?? null; },
    get busy() { return busy; },
    // 场上谁把东西抛给悟空：飞进背囊
    gift: (from, keys) => gift(from, keys.map(itemArt)).then(() => gained(keys)),
    // 没有得胜那一幕的仗：得的写在右下，读完再走
    earned: (lines) => { audio.sfx('levelup', { volume: 0.6 }); return waitReal(hud.gain('bag', lines)); },
    // 新收的伙伴：头像飞进召唤兽那枚图标，写明这就换它上阵
    async recruit(key) { refresh(); await fly(face(key), () => world.headOf('hero'), hud.at('pet')); await teach('recruit', () => (visible() && !modalOpen() ? hud.at('pet') : null), `${PALS[key].name}入队，${C().pets.length > 1 ? '换它' : '即刻'}上阵`, { each: true })?.done; },
    owe(keys) { roundGift = keys; },
    // 头一分钟：一只手点给他看，目标牌一点就自己走过去
    firstMinute() { hud.teach(() => visible() && !busy && !modalOpen() && !world.moving); },
    probe: () => ({ ...(world?.probe() ?? {}), ...(document.querySelector('.chapter:not(.off)') ? { labels: [], pics: 0 } : {}), busy, hidden: root.classList.contains('hidden') }),
    destroy() { leaveRoom(); mounted = false; world?.destroy(); hud?.destroy(); root.remove(); },
  };
}
