// 就在地图上演的几段：开场、问路的画卷、热糕与毫毛、供簿、摩云洞的鼓、假八戒；末了两样在刚打完的战场上选。镜头推近，左右的图标收起，演完放开。
// world 是 world/scene.js 给出的走位与镜头；hub.film 管收放。话在 data/story.js，画在 closeups.js。

import { h, wait, ms, calm, han } from '../core/dom.js';
import { STORY, CHOICES } from '../data/story.js';
import { itemArt, uiArt } from '../data/art.js';
import { explore, shedsBurnt, HAIR_PRICE } from '../rules/campaign.js';
import { say, chooseHere } from '../ui/dialogue.js';
import { fly, hush } from '../ui/kit.js';
import { gesture } from '../ui/gesture.js';
import { beat, disc } from './acts.js';
import { decide } from './decide.js';
import { openScroll, openPalm, openBook } from './closeups.js';
import { LANDMARKS } from '../data/maps.js';
import { audio } from '../core/audio.js';

const COIN = uiArt('coin'), FAN = itemArt('truefan'), CAKE = itemArt('cake'), HAIR = 'assets/story/palm-hair.webp';
const img = (src, cls = '') => h(`img${cls && `.${cls}`}`, { src, alt: '' });
const mid = (world, a, b) => { const p = world.at(a), q = world.at(b); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
const body = (world, id, up = 0.5) => { const p = world.headOf(id); return { x: p.x, y: p.bottom - (p.bottom - p.y) * up }; };

// 开场：师徒朝着火那头走，热浪扑面，连退几步；师父问从哪儿过去，八戒拽着他往回走，沙僧说绕不得，悟空回身去找土地
export async function burntRoad(world) {
  const [x, y] = world.at('hero'), P = { hero: [96, -6], tang: [10, -26], bajie: [-40, 44], sha: [52, 62] };
  const step = (k, dx, opt) => { const id = k === 'hero' ? k : `f-${k}`; return world.go(id, x + P[k][0] + dx, y + P[k][1], opt); };
  world.look(x + 30, y - 20, { zoom: 1.5, oy: 0.6 });
  await beat('toward-fire', async () => { await Promise.all(Object.keys(P).map((k) => step(k, 0))); for (const k of ['hero', 'f-tang', 'f-bajie', 'f-sha']) world.turn(k, 1); });
  await beat('scorch', async () => {
    audio.sfx('firefx'); world.gust(true);
    const heat = h('div.heat'); // 火头那边烘过来的一阵红
    document.getElementById('overlay').append(heat);
    heat.animate([{ opacity: 0, translate: '30% 0' }, { opacity: 1, translate: '0 0', offset: 0.35 }, { opacity: 0, translate: '-20% 0' }], { duration: Math.max(1, ms(1500)), easing: 'ease-out' }).finished.then(() => heat.remove(), () => heat.remove());
    await wait(420);
    await Promise.all(Object.keys(P).map((k, i) => step(k, -84 - i * 6, { speed: 300, back: true })));
    world.puff('hero');
    await wait(260);
  });
  const [where, around, stuck, temple] = STORY.prologue;
  const back = () => (innerWidth < 700 ? world.look(x - 104, y - 20, { zoom: 1.05, oy: 0.6 }) : world.look(x - 60, y - 20, { zoom: 1.25, oy: 0.6 })); // 四个人都在画里
  if (innerWidth < 700) back();
  await say([where]);
  back();
  await Promise.all([step('bajie', -200), step('tang', -190), say([around])]);
  // 两人停下脚，回头望着火
  for (const k of ['f-bajie', 'f-tang', 'hero']) world.turn(k, 1);
  await say([stuck]);
  world.turn('hero', -1); // 土地庙在来路那一头
  await say([temple]);
}

// 问路：土地先说去哪儿借扇，再捧出一卷画，拉开看完，他把药和绳递过来
export async function askWithScroll(world) {
  const [x, y] = mid(world, 'hero', 'tudi');
  world.look(x, y - 30, { zoom: 1.45, oy: innerHeight < 440 ? 0.98 : 0.84 });
  // 余下三人站到下首，土地与悟空头上的话不压着他们
  const [tx, ty] = world.at('tudi');
  for (const [id, dx, dy] of [['tang', 145, 10], ['sha', 132, 96], ['bajie', 206, 50]]) world.go(`f-${id}`, tx + dx, ty + dy, { speed: 260 }).then(() => world.turn(`f-${id}`, -1));
  world.bow('tudi');
  await wait(420);
  await say(STORY.tudi.open);
  const scroll = await openScroll();
  await say(STORY.tudi.fan);
  await beat('family', scroll.family);
  await say(STORY.tudi.family);
  await scroll.off();
}

// 余下三人让到下首，不站在要点的东西底下
const aside = (world, x, y) => [['bajie', -70, 100], ['tang', 10, 118], ['sha', 92, 104]].forEach(([id, dx, dy]) => world.go(`f-${id}`, x + dx, y + dy, { speed: 300 }).then(() => world.turn(`f-${id}`, dx < 0 ? 1 : -1)));

// 糕摊：付铜钱，或拔根毫毛变一枚。挑中毫毛，它当场变成一枚带着尾巴尖的铜钱
export async function buyCake(game, world) {
  const [x, y] = mid(world, 'hero', 'gaoshao');
  world.look(x, y - 40, { zoom: 1.6, oy: 0.6 });
  aside(world, x, y);
  await wait(500);
  let coin = null;
  await decide(game, 'cake', async (pick) => {
    await fly(coin ?? COIN, () => body(world, 'hero', 0.7), () => body(world, 'gaoshao', 0.5));
    if (pick === 'hair') audio.sfx('transform', { volume: 0.5 });
    await fly(CAKE, () => body(world, 'gaoshao', 0.5), () => body(world, 'hero', 0.62), { size: 56 });
    // 刚出笼，烫手，在两手间倒来倒去
    const cake = h('div.hot-cake', {}, img(CAKE)), [hx, hy] = world.at('hero');
    document.getElementById('overlay').append(cake);
    const follow = () => { if (!cake.isConnected) return; const at = body(world, 'hero', 0.66); Object.assign(cake.style, { left: `${at.x}px`, top: `${at.y}px` }); requestAnimationFrame(follow); };
    follow();
    world.look(hx, hy - 50, { zoom: 1.6, oy: 0.56 }); // 镜头跟到他手上
    await beat('hot', async () => { cake.animate(calm() ? [] : [0, 1, 2, 3, 4].map((i) => ({ transform: `translate(calc(-50% + ${(i % 2 ? 1 : -1) * 30}px), -50%) rotate(${(i % 2 ? 1 : -1) * 14}deg)`, offset: i / 4 })), { duration: 1300, easing: 'ease-in-out' }); await wait(1300); });
    cake.remove();
    await say(STORY.cake);
  }, {
    ask: () => {
      const hair = h('span.hair-coin', {}, img(HAIR, 'hair'), img(COIN, 'coin'), img('assets/units/tail.webp', 'tail'));
      return chooseHere({
        id: 'choice-cake',
        onSelect: (key) => { hair.classList.toggle('turned', key === 'hair'); coin = key === 'hair' ? hair.cloneNode(true) : null; if (key === 'hair') audio.sfx('transform', { volume: 0.35 }); },
        options: CHOICES.cake.options.map((o) => ({ ...o, side: o.key === 'pay' && innerHeight > innerWidth ? 3 : 0, ...(o.key === 'pay' ? { pic: img(COIN) } : { pic: hair }), at: () => { const p = world.headOf('hero'), q = world.headOf('gaoshao'), d = q.x > p.x ? 1 : -1, H = p.bottom - p.y; return o.key === 'pay' ? { x: q.x + d * Math.max(86, H * 0.55), y: q.bottom - H * 0.5 } : { x: p.x - d * Math.max(72, H * 0.42), y: p.y + H * 0.06 }; } })),
      });
    },
  });
}

// 毫毛变的铜钱现了形：他摊开手，掌心一根猴毛。补钱，或把毛拈回来。moved 是选定之后他往哪走
export async function hairInPalm(game, world, moved) {
  const c = game.c, [x, y] = mid(world, 'hero', 'gaoshao');
  world.look(x, y - 40, { zoom: 1.45, oy: 0.62 });
  aside(world, x, y);
  let palm = null;
  if (!c.flags.hair) {
    await say(STORY.hairCall);
    palm = await openPalm();
    await wait(400);
  }
  await decide(game, 'hair', async (pick) => {
    if (!palm) { moved(); return; }
    if (pick === 'take') { await fly(HAIR, () => palm.hairAt(), () => body(world, 'hero', 0.9), { size: 70 }); } else {
      await fly([COIN, COIN, COIN], () => body(world, 'hero', 0.5), () => palm.hairAt(), { size: 54 }); // 钱落在手心，盖住那根毛
      audio.sfx('coin');
      await wait(300);
    }
    await palm.off();
    if (pick !== 'take') { world.bow('gaoshao'); await wait(500); }
    moved();
  }, {
    ask: async () => {
      const due = Math.min(HAIR_PRICE, c.money);
      const key = await chooseHere({
        id: 'choice-hair',
        onSelect: (k) => palm.hair.classList.toggle('pinched', k === 'take'),
        options: CHOICES.hair.options.map((o) => (o.key === 'take' ? { ...o, spot: [150, 96], at: palm.hairAt } : { ...o, name: due ? `补他${han(due)}两` : o.name, pic: img(uiArt('bag')), at: () => { const r = palm.el.getBoundingClientRect(); return { x: r.right - 30, y: r.bottom - 36 }; } })),
      });
      if (key === 'take') palm.hair.remove();
      return key;
    },
  });
}

// 供簿：空着的那一格，添一只羊；点书外合上。钱不够的只看看，不算定下，回头还能来。onPaid 落账后报出钱袋在哪
export async function offeringBook(game, sceneId, id, onPaid) {
  const c = game.c, def = LANDMARKS[id], cost = def.options.find((o) => o.key === 'sheep').cost, seen = c.explored[id];
  const can = !seen && c.money >= cost, book = await openBook({ burnt: shedsBurnt(c), drawn: seen === 'sheep', price: seen ? null : cost, can });
  if (shedsBurnt(c)) c.flags.burntSeen = true;
  const label = (key) => def.options.find((o) => o.key === key).label;
  const cell = () => { const r = book.el.getBoundingClientRect(); return [r.width * 0.21, r.height * 0.24]; };
  const pick = await chooseHere({
    id: 'landmark',
    onSelect: (key) => book.ghost(key === 'sheep'),
    options: [{ key: 'close', label: label('close'), backdrop: true, at: () => ({ x: 0, y: 0 }) }, can && { key: 'sheep', label: label('sheep'), spot: cell(), at: book.cellAt }].filter(Boolean),
  });
  if (can && explore(c, sceneId, id, pick) && pick === 'sheep') {
    await fly([COIN, COIN, COIN], onPaid(), book.cellAt, { size: 44 });
    await beat('fourth-sheep', async () => { await book.draw(); await wait(700); });
  }
  game.save();
  await book.off();
}

// 摩云洞前的鼓：敲三下，一下比一下重。玉面公主抬手一指，两个把门的扑过来
const DRUM = [1350, 236];
export async function beatDrum(world) {
  world.look(1420, 300, { zoom: 1.7, oy: 0.52 });
  // 余下三人让到下首，不挡着鼓
  await Promise.all([world.go('hero', 1440, 380, { speed: 300 }), world.go('f-tang', 1500, 640, { speed: 300 }), world.go('f-bajie', 1580, 690, { speed: 300 }), world.go('f-sha', 1410, 660, { speed: 300 })]);
  world.turn('hero', -1);
  await wait(300);
  const at = () => { const [x, y] = world.screenOf(...DRUM); return { x, y }; };
  // 鼓上头三枚鼓点，敲一下亮一枚：要敲几下、敲到第几下，一眼数得出
  const beats = h('div.drum-beats', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), top = at();
  Object.assign(beats.style, { left: `${top.x}px`, top: `${top.y}px` });
  document.getElementById('overlay').append(beats);
  await gesture({
    name: 'drum', label: '敲三下鼓', taps: 3, near: 0, path: () => { const p = at(); return [[p.x, p.y], [p.x, p.y]]; },
    onTap: (n) => {
      beats.children[n - 1]?.classList.add('on');
      const p = at(), ring = h('i.drum-wave', { style: { left: `${p.x}px`, top: `${p.y}px` } });
      document.getElementById('overlay').append(ring);
      audio.sfx('heavy', { volume: 0.45 + n * 0.18, rate: 1.1 - n * 0.12 });
      ring.animate([{ transform: 'translate(-50%, -50%) scale(0.5)', opacity: 1 }, { transform: `translate(-50%, -50%) scale(${2 + n * 1.3})`, opacity: 0 }], { duration: 620, easing: 'ease-out' }).finished.then(() => ring.remove(), () => ring.remove());
      if (!calm()) document.querySelector('.world-canvas')?.animate([0, 1, -0.7, 0.4, 0].map((v) => ({ transform: `translate(${v * n * 3}px, ${v * n * 2}px)` })), { duration: 240 });
      for (const id of ['guardL', 'guardR']) world.turn(id, n % 2 ? 1 : -1);
    },
  }).done;
  setTimeout(() => beats.remove(), ms(500));
  await beat('answered', async () => {
    world.look(1540, 400, { zoom: 1.4, oy: 0.52 });
    await world.go('yumian', 1610, 430, { speed: 160 });
    world.turn('yumian', -1); world.turn('hero', 1);
  });
  await say(STORY.preYumian); // 说完一指，两个把门的扑上来
  await beat('set-on', async () => {
    world.bow('yumian');
    await wait(260);
    audio.sfx('quest');
    await Promise.all([world.go('guardL', 1510, 480, { speed: 420 }), world.go('guardR', 1545, 370, { speed: 640 })]);
  });
}

// 山道上迎面跑来一个八戒，两手伸着；地上的影子是长角的。把扇子拖给他，或点他这个人。返回选中的 key
export async function meetBajie(world) {
  const id = 'fakeBajie', [hx, hy] = world.at('hero'), side = world.at(id)[0] < hx ? -1 : 1;
  world.look(hx + side * 60, hy - 20, { zoom: 1.75, oy: 0.62 });
  world.turn('hero', side);
  world.dress(id, 'bajie_reach', 'niumowang');
  await beat('running', async () => {
    await world.go(id, hx + side * 118, hy + 12, { speed: 250 });
    world.turn(id, -side);
    await wait(260);
  });
  say(STORY.meetBajie, { stay: true }); // 话留在他头顶，选定了才收
  await wait(900);
  const H = () => { const p = world.headOf(id); return p.bottom - p.y; }, tall = H();
  const pick = await chooseHere({
    id: 'choice-bajie',
    options: CHOICES.bajie.options.map((o) => (o.key === 'give'
      ? { ...o, pic: img(FAN), at: () => { const p = world.headOf('hero'); return { x: p.x - side * H() * 0.5, y: p.y + H() * 0.1 }; }, onto: () => ({ ...body(world, id), r: H() * 0.6 }) }
      : { ...o, spot: [Math.max(120, tall * 1.05), Math.max(150, tall * 1.3)], at: () => body(world, id, 0.46) })),
  });
  hush();
  return pick;
}
// 他当面变回牛魔王；递出去的扇子已攥在他手里
export async function unmask(world, given, change) {
  const id = 'fakeBajie';
  if (given) await fly(FAN, () => body(world, 'hero', 0.6), () => body(world, id, 0.6), { size: 72 });
  audio.sfx('transform');
  await beat('unmask', async () => { world.puff(id); await wait(150); change(); if (!given) world.turn('hero', world.at(id)[0] < world.at('hero')[0] ? -1 : 1); await wait(1100); });
  await say(given ? STORY.giveBajie : STORY.checkBajie);
}

// ---------- 摩云洞打完，还在战场上 ----------
// 妖将丢下的三件兵甲，拿一件
// 底下还挂着名字与加多少，整枚抬到头顶上头去；矮屏、短手机上头没地方，放到脚前
export const lootAt = (view, i) => { const top = Math.min(...['wukong', 'bajie', 'sha', 'tang'].map((k) => view.head(k)?.y ?? Infinity)); return { x: innerWidth / 2 + (i - 1) * Math.min(190, innerWidth * 0.31), y: innerHeight <= 420 ? innerHeight - 136 : innerHeight > innerWidth && top < 219 ? innerHeight - 118 : Math.max(48, Math.min(innerHeight * (innerHeight > innerWidth ? 0.29 : 0.36), top - 124)) }; };
export const askLoot = (view) => chooseHere({
  id: 'choice-loot', ask: '挑一件带走',
  options: CHOICES.loot.options.map((o, i) => ({ ...o, pic: img(itemArt(o.key)), at: () => lootAt(view, i) })),
});
// 他横棍拦在洞前：手里的棒迎上去就打，往来路拖就先退开，回去整顿行囊
export const askNiu = (view) => {
  const him = () => view.head('niumowang'), me = () => view.head('wukong'), H = (p) => p.bottom - p.y;
  return chooseHere({
    id: 'choice-niu',
    pull: { pic: img(uiArt('attack')), over: true, at: () => { const p = me(); return { x: p.x + H(p) * 0.12, y: p.y + H(p) * 0.4 }; } },
    options: CHOICES.niu.options.map((o) => ({ ...o, ...(o.key === 'fight'
      ? { pic: disc('niumowang', 'windup'), at: () => { const p = him(); return { x: p.x + H(p) * 0.5, y: p.y + H(p) * 0.34 }; } }
      : { pic: img(uiArt('speed')), at: () => { const p = me(); return innerWidth < 700 ? { x: p.x, y: p.bottom + 56 } : { x: innerWidth, y: p.bottom - H(p) * 0.1 }; } }) })), // 来路在画面右边，不压着同伴
  });
};
