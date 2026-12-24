// 可走场景：底图与前景层之间画人物、头顶记号、去往别处的圆画与引路线，处理点地行走与方向键。
// 画面上写着的字只有名字：路口、有名姓的人、走近了的去处。别的都画出来。
// 只管「看见与走动」；谁在场、点了谁之后发生什么，由外面的 hub 决定。

import { SCENES, MAP_SIZE, MAP_PX_PER_UNIT, WALK_ART, WALK_SHEETS, WALK_SHEET_CELL } from '../data/maps.js';
import { walkArt, walkSheet, uiArt, placeArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { createNav } from '../rules/nav.js';
import { audio } from '../core/audio.js';
import { pace } from '../core/dom.js';
import { composeMap } from './backdrop.js';
import { createFigureCache } from './figures.js';
import { lightAt, lightStep } from './light.js';
import { hiddenShare } from './scenery.js';
import { restSpots, placeBox, clearOf, apart } from './layout.js';
import { createLabels } from './labels.js';

const PX_PER_UNIT = MAP_PX_PER_UNIT; // 绘景底图每地图单位的像素
const WALK_SPEED = 300; // 地图单位/秒
const REACH = 96; // 走到离人这么近就算到了
const TRAIL_GAP = 70;
const FIGURE = 0.8; // 人物比例：按村里的门、翠云山的桥面与摊棚校准
const TELL = [-0.36, -0.95, 0.7]; // 露馅的影子朝身前铺：落在背后会被身子挡住，头上那对角就认不出了
const WHITE = { shade: 3, warm: 0, key: '30' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const NAME_COLOR = { party: '#dff5d2', npc: '#fff3d0', foe: '#ff9a84', portal: '#dff6fb', spot: '#f4e4b4' };
const MEDAL = 66, MEDAL_UP = 86; // 去处圆画的直径与离地高度，屏幕像素乘缩放
const BALK = 0.5; // 路不通时那枚圆画晃多久，秒
const SHOP_NEAR = 120; // 走到摊子跟前才看得见他卖什么
const navCache = new Map();

export function navFor(sceneId) {
  if (!navCache.has(sceneId)) navCache.set(sceneId, createNav(SCENES[sceneId], MAP_SIZE));
  return navCache.get(sceneId);
}

const AMBIENT = {
  village: { kind: 'ember', n: 26, color: [255, 190, 110] },
  cuiyun: { kind: 'leaf', n: 20, color: [150, 215, 150] },
  huokou: { kind: 'spark', n: 46, color: [255, 150, 70] },
  jilei: { kind: 'leaf', n: 18, color: [225, 120, 100] },
};

export function createWorld(root, handlers) {
  const canvas = document.createElement('canvas');
  canvas.className = 'world-canvas';
  canvas.tabIndex = 0;
  root.append(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });
  const sprites = new Map();
  let scene = null, nav = null, map = null, raf = 0, last = 0, running = false, clock = 0;
  let view = { w: 0, h: 0, dpr: 1, zoom: 1, cx: 0, cy: 0 };
  let hero = null, followers = [], actors = [], portals = [], spots = [], motes = [];
  let trail = [], route = [], goal = null, hover = null, puffs = [], entered = 0;
  let followerKeys = [];
  let restT = 0, panels = [], panelsAt = -1;
  const tall = (a) => a.h * FIGURE; // 身高，地图单位
  const keys = new Set();
  let inputLocked = false, hushed = false, opened = null; // 收起名字；哪一处去处正摊开着挑
  let cine = null, baseZoom = 1, bakeZoom = 1; // 剧情里镜头对准哪；平常的倍率；人物贴图按多大精缩

  function load(id, src) {
    if (!sprites.has(id)) { sprites.set(id, null); image(src).then((img) => sprites.set(id, img)).catch(() => {}); }
    return sprites.get(id);
  }
  function sprite(key) {
    if (WALK_SHEETS[key]) { load(`${key}/front`, walkSheet(key, 'front')); load(`${key}/back`, walkSheet(key, 'back')); }
    return load(key, walkArt(key));
  }

  const cache = createFigureCache();
  const lab = createLabels();

  const wantZoom = () => baseZoom * (cine?.zoom ?? 1);
  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = Math.max(320, root.clientWidth); view.h = Math.max(320, root.clientHeight); // 不量外框：转场时整层在放大，量到的是放大后的
    canvas.width = Math.round(view.w * view.dpr); canvas.height = Math.round(view.h * view.dpr);
    baseZoom = Math.max(0.6, Math.min(1.3, Math.max(view.w / 1300, view.h / 880)));
    view.zoom = wantZoom(); bakeZoom = Math.max(baseZoom, view.zoom);
    cache.clear();
  }

  const toScreen = (x, y) => [(x - view.cx) * view.zoom + view.w / 2, (y - view.cy) * view.zoom + view.h / 2];
  const toMap = (sx, sy) => [(sx - view.w / 2) / view.zoom + view.cx, (sy - view.h / 2) / view.zoom + view.cy];
  const depthScale = (y) => 0.9 + Math.max(0, Math.min(1, y / MAP_SIZE[1])) * 0.16;

  function makeActor(spec) {
    return {
      ...spec, x: spec.x, y: spec.y, home: [spec.x, spec.y], flip: false, phase: Math.random() * 6, moving: false,
      wanderT: 1 + Math.random() * 2, wanderTo: null, appear: 0,
    };
  }

  function placeParty(x, y) {
    hero = makeActor({ id: 'hero', art: 'wukong', name: '孙悟空', title: '齐天大圣', kind: 'hero', h: 122, x, y });
    hero.appear = 1;
    followers = followerKeys.map((key, i) => {
      const f = makeActor({ id: `f-${key}`, art: key, name: { tang: '唐僧', bajie: '猪八戒', sha: '沙悟净' }[key], kind: 'party', h: { tang: 122, bajie: 120, sha: 126 }[key], x: x + [-78, -38, 62][i % 3], y: y + [-22, 46, 36][i % 3] });
      f.appear = 1;
      const p = nav.nearest(f.x, f.y) ?? [x, y];
      f.x = p[0]; f.y = p[1];
      return f;
    });
    trail = [[x, y]];
    route = []; goal = null;
  }

  async function enter(sceneId, { at = null, party = ['tang', 'bajie', 'sha'], facts = [] } = {}) {
    scene = SCENES[sceneId];
    nav = navFor(sceneId);
    followerKeys = party;
    cine = null; view.zoom = bakeZoom = baseZoom;
    map = null; cache.clear(); panelsAt = -1; shift = [0, 0];
    const start = nav.nearest(...(at ?? scene.spawn));
    placeParty(start[0], start[1]);
    actors = []; portals = []; spots = []; puffs = []; hover = null; gale = null; prints = null; opened = null; shownName.clear();
    const amb = AMBIENT[sceneId];
    motes = Array.from({ length: amb.n }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * 6.28 }));
    view.cx = start[0]; view.cy = start[1];
    clampCamera();
    const next = await composeMap(sceneId, nav, facts);
    if (scene.id !== sceneId) return;
    map = next; entered = clock;
    for (const key of ['wukong', ...party]) sprite(key);
  }

  function setActors(list) {
    const old = new Map(actors.map((a) => [a.id, a]));
    actors = list.map((spec) => {
      const prev = old.get(spec.id);
      const [x, y] = nav.walkable(spec.x, spec.y) ? [spec.x, spec.y] : nav.nearest(spec.x, spec.y) ?? [spec.x, spec.y];
      const a = prev ? Object.assign(prev, spec, { x: prev.x, y: prev.y }) : makeActor({ ...spec, x, y });
      sprite(a.art);
      return a;
    });
  }
  function setPortals(list) { portals = list; }
  function setSpots(list) { spots = list; }

  function clampCamera() {
    const hw = view.w / 2 / view.zoom, hh = view.h / 2 / view.zoom;
    view.cx = hw * 2 >= MAP_SIZE[0] ? MAP_SIZE[0] / 2 : Math.max(hw, Math.min(MAP_SIZE[0] - hw, view.cx));
    view.cy = hh * 2 >= MAP_SIZE[1] ? MAP_SIZE[1] / 2 : Math.max(hh, Math.min(MAP_SIZE[1] - hh, view.cy));
  }

  // 搭得上话的人、阵和没翻过的去处若正好压在卡片底下，镜头让一让。
  // 按「不让时的镜头」来量，所以只看悟空站在哪里，不会让来让去
  let shift = [0, 0];
  function nudge(tx, ty) {
    const keep = [view.cx, view.cy];
    [view.cx, view.cy] = [tx, ty]; clampCamera();
    const [bx, by] = [view.cx, view.cy], cards = hudPanels(), z = view.zoom, boxes = [];
    const add = (o, half, up, down, rank) => { const [sx, sy] = toScreen(o.x, o.y); if (sx > 0 && sx < view.w && sy > 0 && sy < view.h) boxes.push({ rank, d: Math.hypot(o.x - hero.x, o.y - hero.y), b: [sx - half, sy - up, sx + half, sy + down] }); };
    for (const a of actors) add(a, 34, tall(a) * z * depthScale(a.y) + (a.mark ? 42 : 0), a.named ? 32 : 12, a.mark === '!' ? 0 : 1);
    for (const p of portals) add(p, 66 * z, (MEDAL_UP + MEDAL / 2) * z, 28 * z, 1);
    for (const s of spots) if (!s.done) add(s, 42 * z, 20 * z, 20 * z, 2);
    boxes.sort((a, b) => a.rank - b.rank || a.d - b.d);
    const [hx, hy] = toScreen(hero.x, hero.y), H = tall(hero) * z;
    const moved = clearOf(boxes.map((o) => o.b), cards, (dx, dy) => {
      [view.cx, view.cy] = [bx - dx / z, by - dy / z]; clampCamera();
      const free = Math.hypot((bx - view.cx) * z - dx, (by - view.cy) * z - dy) < 2;
      // 让开之后悟空自己不能钻到卡片底下，也不能出画
      const me = [hx + dx - 30, hy + dy - H, hx + dx + 30, hy + dy + 26];
      return free && me[0] > 0 && me[1] > 0 && me[2] < view.w && me[3] < view.h && !cards.some((p) => me[2] > p[0] && me[0] < p[2] && me[3] > p[1] && me[1] < p[3]);
    });
    // 落点按夹过边的镜头算，换回相对目标点的偏移
    const out = moved[0] || moved[1] ? [(tx - bx) * z + moved[0], (ty - by) * z + moved[1]] : [0, 0];
    [view.cx, view.cy] = keep;
    return out;
  }

  // ---------- 行走 ----------
  function walkTo(x, y, then = null) {
    const pts = nav.path([hero.x, hero.y], [x, y]);
    route = pts;
    goal = pts.length ? { then, reach: 0 } : null;
    if (!pts.length && then) then();
    return pts.length > 0;
  }

  // 小地图上点到阵或去处附近，就是要去那里：到了照样触发，不只是站在圈里
  function goTo(x, y) {
    const near = (list, r) => list.map((o) => [Math.hypot(o.x - x, o.y - y), o]).filter(([d]) => d < r).sort((a, b) => a[0] - b[0])[0]?.[1];
    const p = near(portals, 130);
    if (p) return approach(p.x, p.y, () => handlers.onPortal(p), 40);
    const s = near(spots.filter((o) => !o.done || o.again), 90);
    if (s) return approach(s.x, s.y, () => handlers.onSpot(s), 60);
    return walkTo(x, y);
  }
  // 走到某人或某处跟前；到了调用 then
  function approach(tx, ty, then, reach = REACH) {
    if (Math.hypot(hero.x - tx, hero.y - ty) <= reach + 8) { route = []; goal = null; face(tx); then?.(); return true; }
    const pts = nav.path([hero.x, hero.y], [tx, ty]);
    if (!pts.length) { then?.(); return false; }
    route = pts;
    goal = { then, reach, tx, ty };
    return true;
  }
  // 追上某个人：游走的人被点中就停步等着，悟空按他此刻的位置走过去
  function chase(a, then) {
    if (a.wander) { a.held = true; a.wanderTo = null; }
    if (a.meet) return approach(a.x, a.y, then, a.meet); // 他自己会迎上来的，隔一段就站住
    const by = beside(a);
    return by ? approach(by[0], by[1], () => { face(a.x); then?.(); }, 6) : approach(a.x, a.y, then);
  }
  // 说话站在他身旁，不站到他身上：两侧走得到的空处里挑离悟空近的；已经错开身子就原地说
  const BESIDE = [[-88, 12], [88, 12], [-82, 46], [82, 46], [-84, -30], [84, -30], [0, 94]];
  function beside(a) {
    if (Math.hypot(hero.x - a.x, hero.y - a.y) <= REACH + 8 && apart(hero.x, hero.y, a.x, a.y)) return [hero.x, hero.y];
    return BESIDE.map(([dx, dy]) => [a.x + dx, a.y + dy]).filter(([x, y]) => nav.walkable(x, y) && straight(a, x, y) && actors.every((o) => o === a || apart(x, y, o.x, o.y)))
      .sort((p, q) => Math.hypot(p[0] - hero.x, p[1] - hero.y) - Math.hypot(q[0] - hero.x, q[1] - hero.y))[0] ?? null;
  }
  const release = () => { for (const a of actors) a.held = false; };
  const face = (tx) => { if (Math.abs(tx - hero.x) > 4) hero.flip = tx < hero.x; };
  // 朝向：左右翻面；主要往画面上方走时换背身图
  const heading = (who, dx, dy) => { if (Math.abs(dx) > 2) who.flip = dx < 0; who.away = dy < -Math.abs(dx) * 0.6; };
  function stop() { route = []; goal = null; }

  // 从某人脚下直着走得过去，中间不穿石头
  const straight = (from, x, y) => { for (let i = 1; i <= 8; i += 1) if (!nav.walkable(from.x + ((x - from.x) * i) / 8, from.y + ((y - from.y) * i) / 8)) return false; return true; };
  function stepHero(dt) {
    let moved = false;
    const speed = WALK_SPEED * (pace.base < 1 ? 2.6 : 1);
    if (hero.posted) moved = stepPath(hero, dt);
    else if (!inputLocked && keys.size) {
      let dx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
      let dy = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
      if (dx || dy) {
        stop(); release();
        const len = Math.hypot(dx, dy);
        const [nx, ny] = nav.slide(hero.x, hero.y, (dx / len) * speed * dt, (dy / len) * speed * dt * 0.82);
        moved = nx !== hero.x || ny !== hero.y;
        heading(hero, dx * 10, dy * 10);
        hero.x = nx; hero.y = ny;
        if (moved) handlers.onMove?.();
      }
    }
    let budget = speed * dt;
    while (route.length && budget > 0) {
      if (goal?.reach && Math.hypot(hero.x - goal.tx, hero.y - goal.ty) <= goal.reach) { route = []; break; }
      const [tx, ty] = route[0];
      const d = Math.hypot(tx - hero.x, ty - hero.y);
      if (d > 3) heading(hero, tx - hero.x, ty - hero.y);
      if (d <= budget) { hero.x = tx; hero.y = ty; route.shift(); budget -= d; } else {
        hero.x += ((tx - hero.x) / d) * budget; hero.y += ((ty - hero.y) / d) * budget;
        budget = 0;
      }
      moved = true;
    }
    if (goal && !route.length) {
      const g = goal; goal = null;
      if (g.tx != null) face(g.tx);
      g.then?.();
    }
    hero.moving = moved;
    if (moved) {
      const tip = trail[0];
      if (Math.hypot(hero.x - tip[0], hero.y - tip[1]) > 8) { trail.unshift([hero.x, hero.y]); if (trail.length > 80) trail.pop(); }
    }
    // 悟空走动时徒弟们沿他的脚印鱼贯跟随；他一停，各自散到身旁站定，不叠成一摞
    restT = moved ? 0 : restT + dt;
    followers.forEach((f, i) => {
      let target, want = 0;
      if (f.posted) { f.moving = stepPath(f, dt); return; }
      if (restT > 0.2) {
        if (!f.rest) {
          // 在悟空身边找一处走得到、不挤人、不藏在树后，也不出画面的空位
          const mates = [hero, ...followers.filter((o) => o !== f && o.rest).map((o) => ({ x: o.rest[0], y: o.rest[1] }))];
          const half = view.w / 2 / view.zoom - 40;
          const open = (x, y) => straight(hero, x, y) && Math.abs(x - view.cx) < Math.max(half, 150);
          // 实在没有空处，先保住师徒不叠，再讲究露不露脸、压不压地名
          f.rest = restSpots(hero, i, [...mates, ...actors, ...portals, ...spots], { open: (x, y) => open(x, y) && !(map && hiddenShare(map.layers, x, y, tall(f)) > 0.25) })
            ?? restSpots(hero, i, mates, { open }) ?? restSpots(hero, i, mates, { open: (x, y) => straight(hero, x, y) }) ?? [f.x, f.y];
        }
        target = f.rest;
      } else {
        f.rest = null;
        want = (i + 1) * TRAIL_GAP;
        let acc = 0;
        target = trail[trail.length - 1];
        for (let k = 0; k < trail.length - 1; k += 1) {
          acc += Math.hypot(trail[k][0] - trail[k + 1][0], trail[k][1] - trail[k + 1][1]);
          if (acc >= want) { target = trail[k + 1]; break; }
        }
      }
      const d = Math.hypot(target[0] - f.x, target[1] - f.y);
      const far = Math.hypot(hero.x - f.x, hero.y - f.y);
      f.moving = d > 6 && (f.rest ? true : far > want * 0.8);
      if (f.moving) {
        const stepLen = Math.min(d, speed * dt * (f.rest ? 0.8 : far > want * 1.6 ? 1.25 : 1));
        const nx = f.x + ((target[0] - f.x) / d) * stepLen, ny = f.y + ((target[1] - f.y) / d) * stepLen;
        heading(f, target[0] - f.x, target[1] - f.y);
        f.x = nx; f.y = ny;
      } else { f.flip = hero.x < f.x; f.away = false; }
      // 走动中挤到一处时各让半步：折返、转弯也不叠成一个人
      if (!f.rest) {
        for (const o of [hero, ...followers.slice(0, i)]) {
          const ox = f.x - o.x, oy = (f.y - o.y) * 1.4, gap = Math.hypot(ox, oy);
          if (gap >= 62) continue;
          const give = Math.min(62 - gap, speed * dt * 0.7), ux = gap > 1 ? ox / gap : i % 2 ? 1 : -1, uy = gap > 1 ? oy / gap : 0.4;
          const x = f.x + ux * give, y = f.y + uy * give;
          if (nav.walkable(x, y)) { f.x = x; f.y = y; }
        }
      }
    });
  }

  // 剧情里走动的人：沿路走到地方为止；backing 是倒退着走，不转身
  function stepPath(a, dt) {
    if (!a.path?.length) return false;
    let budget = ((a.pathSpeed ?? 150) * dt) / Math.max(0.15, pace.factor);
    while (a.path.length && budget > 0) {
      const [tx, ty] = a.path[0], d = Math.hypot(tx - a.x, ty - a.y);
      if (!a.backing) heading(a, tx - a.x, ty - a.y);
      if (d <= budget) { a.x = tx; a.y = ty; a.path.shift(); budget -= d; } else { a.x += ((tx - a.x) / d) * budget; a.y += ((ty - a.y) / d) * budget; budget = 0; }
    }
    if (!a.path.length) { a.away = false; a.backing = false; a.arrived?.(); a.arrived = null; }
    return true;
  }

  function stepActors(dt) {
    for (const a of actors) {
      a.appear = Math.min(1, a.appear + dt * 2.5);
      a.moving = false;
      // 被点中或悟空走近（约两身位内）的火妖原地站定、转头盯着悟空，好点
      if (a.wander && (a.held || Math.hypot(hero.x - a.x, hero.y - a.y) < 220)) { a.wanderTo = null; a.flip = hero.x < a.x; }
      else if (a.wander) {
        a.wanderT -= dt;
        if (!a.wanderTo && a.wanderT <= 0) {
          const ang = Math.random() * 6.28, r = 40 + Math.random() * 90;
          const p = [a.home[0] + Math.cos(ang) * r, a.home[1] + Math.sin(ang) * r * 0.6];
          if (nav.walkable(p[0], p[1])) a.wanderTo = p;
          a.wanderT = 1.4 + Math.random() * 2.4;
        }
        if (a.wanderTo) {
          const d = Math.hypot(a.wanderTo[0] - a.x, a.wanderTo[1] - a.y);
          if (d < 4) a.wanderTo = null; else {
            const s = Math.min(d, 45 * dt);
            a.x += ((a.wanderTo[0] - a.x) / d) * s; a.y += ((a.wanderTo[1] - a.y) / d) * s;
            a.flip = a.wanderTo[0] < a.x; a.moving = true;
          }
        }
      } else if (a.path?.length) {
        a.moving = stepPath(a, dt);
      } else if (!a.posted && (a.kind !== 'foe' || !a.still)) a.flip = hero.x < a.x;
    }
  }

  // ---------- 绘制 ----------
  const nearest = () => bakeZoom * depthScale(MAP_SIZE[1]) * view.dpr; // 站在最近处时的放大率：按它精缩，远处只再缩一点点
  // 这一帧用哪张图、哪一格、锚在哪：影子与身子取同一份
  function frameOf(a) {
    const img = sprite(a.art), sheets = WALK_SHEETS[a.art], dir = a.away ? 'back' : 'front';
    const sheet = a.moving && sheets ? sprites.get(`${a.art}/${dir}`) : null;
    const bodyH = tall(a) * view.zoom * depthScale(a.y);
    if (sheet) {
      // 师徒有逐帧行走图：按步相取帧，脚底对齐同一基线
      const m = sheets[dir], n = Math.floor((a.phase / 6.2832) * WALK_SHEET_CELL.frames) % WALK_SHEET_CELL.frames, inner = (WALK_SHEET_CELL.foot - m.top) * WALK_SHEET_CELL.h;
      return { img: sheet, bodyH, flip: (a.flip ? -1 : 1) * (m.left ? -1 : 1), k: bodyH / inner, bake: (tall(a) * nearest()) / inner, sx: n * m.w, sw: m.w, sh: WALK_SHEET_CELL.h, ax: m.w / 2, ay: WALK_SHEET_CELL.foot * WALK_SHEET_CELL.h, stepped: true };
    }
    if (!img) return null;
    const m = WALK_ART[a.art] ?? { ax: 0.5, ay: 0.9, top: 0.05 }, inner = (m.ay - m.top) * img.height;
    return { img, bodyH, flip: (a.flip ? -1 : 1) * (m.left ? -1 : 1), k: bodyH / inner, bake: (tall(a) * nearest()) / inner, sx: 0, sw: img.width, sh: img.height, ax: m.ax * img.width, ay: m.ay * img.height, split: m.top + (m.ay - m.top) * 0.66 };
  }

  // 影子贴地：脚下一小块实影，再顺着画里的日头把身形斜铺在地上；站进树荫里，斜影就淡掉
  function drawShadow(a, f) {
    if (a.shade) f = frameOf({ ...a, art: a.shade, moving: false }) ?? f; // 影子比人老实：变得再像，地上还是原形
    const [sx, sy] = toScreen(a.x, a.y), l = map ? lightAt(map.table, a.x, a.y) : { shade: 1, warm: 0 };
    const [run, rise, depth] = a.shade ? TELL : map?.sun ?? [0.5, 0.2, 0.3], ink = map?.ink ?? '#1b120b', H = tall(a) * view.zoom * depthScale(a.y), show = a.appear ?? 1;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.24 * show;
    ctx.beginPath(); ctx.ellipse(sx + H * 0.04, sy, H * 0.24, H * 0.075, 0, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 0.42 * show;
    ctx.beginPath(); ctx.ellipse(sx + H * 0.02, sy + H * 0.004, H * 0.15, H * 0.045, 0, 0, 6.283); ctx.fill();
    if (f) {
      const s = cache.shade(f.img, f.bake, ink);
      ctx.globalAlpha = depth * show * (a.shade ? 1 : Math.max(0.25, Math.min(1, (l.shade - 0.6) / 0.32)));
      ctx.transform(f.flip, 0, -run, rise, sx, sy - H * 0.01);
      ctx.drawImage(s.img, f.sx * s.k, 0, f.sw * s.k, f.sh * s.k, -f.ax * f.k, -f.ay * f.k, f.sw * f.k, f.sh * f.k);
    }
    ctx.restore();
  }

  // 站在哪里吃哪里的光：换档时新旧两张图叠着过渡四分之一秒
  function lightOf(a, dt) {
    if (!map) return [WHITE, null, 1];
    const next = lightStep(lightAt(map.table, a.x, a.y), a.light);
    if (a.light && next !== a.light) { a.lightWas = a.light; a.lightT = 0; }
    a.light = next; a.lightT = Math.min(1, (a.lightT ?? 1) + dt * 4);
    return [a.light, a.lightT < 1 ? a.lightWas : null, a.lightT];
  }

  function drawFigure(a, f, { dt, glow }) {
    const [sx, sy] = toScreen(a.x, a.y);
    if (f) {
      const z = view.zoom * depthScale(a.y) * FIGURE, show = a.appear ?? 1, tone = map?.table.tone ?? [1, 1, 1];
      const [now, was, mix] = lightOf(a, dt);
      const pose = (img, k) => {
        const { sw, sh } = f, x = -f.ax * f.k, y = -f.ay * f.k, w = sw * f.k;
        if (f.stepped) { ctx.drawImage(img, f.sx * k, 0, sw * k, sh * k, x, y, w, sh * f.k); return; }
        const top = Math.round(f.split * sh), n = a.moving ? 6 : 1, cut = (sh - top) / n;
        ctx.drawImage(img, 0, 0, sw * k, top * k, x, y, w, top * f.k);
        for (let i = 0; i < n; i += 1) {
          const shift = a.moving ? Math.sin(a.phase) * 4.5 * z * ((i + 0.5) / n) : 0;
          ctx.drawImage(img, 0, (top + i * cut) * k, sw * k, Math.min(cut + 1, sh - top - i * cut) * k, x + shift, y + (top + i * cut) * f.k, w, Math.min(cut + 1, sh - top - i * cut) * f.k);
        }
      };
      ctx.save();
      if (a.bow) a.bow = Math.max(0, a.bow - dt);
      const nod = a.bow ? Math.min(1, Math.sin((a.bow / 1.2) * Math.PI) * 1.4) : 0;
      // 没有逐帧图的人物（火妖等）用颠步与摆身表示走动；站定时只留呼吸
      if (f.stepped) { ctx.translate(sx, sy); ctx.scale(f.flip, 1); } else {
        ctx.translate(sx, sy - (a.moving ? Math.abs(Math.sin(a.phase)) * 4.2 * z : 0));
        ctx.rotate(a.moving ? Math.sin(a.phase) * 0.035 : nod * 0.24 * (a.flip ? -1 : 1));
        ctx.scale(f.flip, a.moving ? 1 + Math.abs(Math.cos(a.phase)) * 0.018 : 1 + (calm.matches ? 0 : Math.sin(a.phase) * 0.012) - nod * 0.1);
        if (glow) { const g = cache.glow(f.img, Math.min(1, f.bake), glow, view.dpr), p = g.pad * f.k; ctx.globalAlpha = show; ctx.drawImage(g.img, -f.ax * f.k - p, -f.ay * f.k - p, f.sw * f.k + p * 2, f.sh * f.k + p * 2); }
      }
      ctx.globalAlpha = show;
      const base = cache.lit(f.img, f.bake, was ?? now, tone);
      pose(base.img, base.k);
      if (was) { ctx.globalAlpha = show * mix; const over = cache.lit(f.img, f.bake, now, tone); pose(over.img, over.k); }
      ctx.restore();
    }
    if (a.moving && a.kind !== 'npc') {
      const beat = Math.floor(a.phase / Math.PI);
      if (beat !== a.beat) {
        a.beat = beat;
        puffs.push({ x: a.x, y: a.y, t: 0 });
        if (a === hero) audio.sfx('step', { volume: 0.32, rate: 0.9 + Math.random() * 0.25 });
      }
    }
    const H = tall(a) * view.zoom * depthScale(a.y);
    return { sx, sy, H, top: sy - H };
  }

  // 前景层：坐标系按地图单位摆好再画，与底图同一套采样。树竹随风斜切一点点
  function mapSpace(fn) {
    const k = view.dpr * view.zoom, [x0, y0] = toMap(0, 0);
    ctx.save(); ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); fn(); ctx.restore();
  }
  const sees = (x0, y0, x1, y1) => { const [ax, ay] = toMap(0, 0), [bx, by] = toMap(view.w, view.h); return x1 > ax && x0 < bx && y1 > ay && y0 < by; };
  function drawLayer(l, dt) {
    const [x, y, w, h] = l.u;
    if (!sees(x, y, x + w, y + h)) return;
    // 悟空或搭得上话的人被整个挡住时，这块前景透出人影
    const near = [hero, ...actors].some((a) => a.y < l.base && a.x > x - 20 && a.x < x + w + 20 && a.y > y && hiddenShare([l], a.x, a.y, tall(a)) > 0.45);
    l.seen += ((near ? 0.52 : 1) - l.seen) * Math.min(1, dt * 7);
    mapSpace(() => {
      ctx.globalAlpha = l.seen;
      if (l.sway && !calm.matches) { const s = l.sway * (Math.sin(clock * 1.1 + l.seed) * 0.6 + Math.sin(clock * 2.3 + l.seed * 2.1) * 0.4) - l.sway * 26 * bend(); ctx.transform(1, 0, -s, 1, s * l.base, 0); }
      ctx.drawImage(l.img, x, y, w, h);
    });
  }

  const beat = () => (calm.matches ? 0.65 : clock); // 减弱动效时光圈与记号停在一个亮的时刻
  // 头顶的记号：主线那位是金牌惊叹号；土地有令可接是卷轴、来复命是勾；摊主走近了才亮出他卖的东西
  function drawMark(a, pos) {
    if (cine) return; // 正演着，谁头上都不挂记号
    const near = a.ware ? Math.max(0, Math.min(1, (SHOP_NEAR + 40 - Math.hypot(hero.x - a.x, hero.y - a.y)) / 40)) : 0;
    const tag = a.mark === '!' ? lab.mark('!') : a.mark ? lab.mark(a.mark, { tone: 'side', src: a.mark === 'scroll' ? uiArt('quest') : null }) : near > 0 ? lab.medal(a.ware, { size: 34, zoom: 1.16 }) : null;
    if (!tag) return;
    const t = clock - entered, hop = t < 6 && !calm.matches ? Math.abs(Math.sin(t * 1.57)) * 6 : 0; // 进图时跳几下，然后停着
    lab.put(ctx, tag, pos.sx, pos.top - 22 - hop, { alpha: a.mark ? a.appear : near });
  }

  // ---------- 名字 ----------
  // 路口与有名姓的人常写着；去处走近了才写；师徒、妖怪和那个假八戒，指着或按住才报。演着的时候都收起来。
  // 要去的那一处先占位，指着的其次，再由近到远；谁压着谁、压着卡片，就让一让，淡下去
  const nameSize = () => (view.w < 701 || view.h < 441 ? 15 : 16), SPOT_NEAR = 320;
  const shownName = new Map(); // 名字此刻的浓淡
  function drawNames(dt) {
    const size = nameSize(), z = view.zoom, list = [], cards = hudPanels(), taken = [];
    const add = (o, kind, y, up, { note = '', far = 0 } = {}) => {
      const [sx, sy] = toScreen(o.x, o.y);
      if (sx < -10 || sx > view.w + 10 || sy < -10 || sy > view.h + 60) return;
      list.push({ o, tag: lab.sign(o.name, { size, color: NAME_COLOR[kind], note }), sx, under: sy + y, over: sy - up, far, rank: o.mark === '!' || o.aim ? 0 : hover === o ? 1 : 2, d: Math.hypot(o.x - hero.x, o.y - hero.y) });
    };
    if (!cine && !hushed) {
      for (const p of portals) if (toScreen(p.x, p.y)[1] > MEDAL_UP * z - 10) add(p, 'portal', -(MEDAL_UP - MEDAL / 2) * z + 3, (MEDAL_UP + MEDAL / 2) * z + 4, { note: p.locked || '' });
      for (const a of actors) if (a.named || hover === a) add(a, a.kind, 7, tall(a) * z * depthScale(a.y) + (a.mark ? 44 : 6));
      for (const s of spots) { const d = Math.hypot(hero.x - s.x, hero.y - s.y); if (hover === s || ((!s.done || s.again) && s.id !== opened && d < SPOT_NEAR)) add(s, 'spot', 20 * z + 2, 44, { far: hover === s ? 0 : Math.max(0, (d - SPOT_NEAR + 50) / 50) }); }
      for (const f of followers) if (hover === f) add(f, 'party', 7, tall(f) * z * depthScale(f.y) + 6);
    }
    list.sort((a, b) => a.rank - b.rank || a.d - b.d);
    const cut = (b, l) => l.some((q) => b[2] > q[0] + 2 && b[0] < q[2] - 2 && b[3] > q[1] + 2 && b[1] < q[3] - 2);
    for (const n of list) {
      const { w, h } = n.tag, was = shownName.get(n.o.id) ?? { a: 0, seat: 0 };
      const { box, index } = placeBox([[n.sx, n.under], [n.sx, n.over - h]], w, h, [...cards, ...taken], view, was.seat), free = !cut(box, cards) && !cut(box, taken);
      if (free) taken.push(box);
      const a = was.a + ((free ? 1 - n.far : 0) - was.a) * Math.min(1, dt * 9);
      shownName.set(n.o.id, { a, seat: index });
      if (a > 0.03) lab.put(ctx, n.tag, box[0] + w / 2, box[1] + h / 2, { alpha: a });
    }
  }

  function drawPortal(p) {
    const [sx, sy] = toScreen(p.x, p.y);
    const z = view.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(beat() * 2.4);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(1, 0.42);
    const col = p.locked ? '170,170,170' : '110,240,255';
    for (let i = 0; i < 3; i += 1) {
      ctx.strokeStyle = `rgba(${col},${(p.locked ? 0.35 : 0.75) - i * 0.2})`;
      ctx.lineWidth = (5 - i) * z;
      ctx.beginPath(); ctx.arc(0, 0, (46 + i * 13 + pulse * 5) * z, 0, 6.283); ctx.stroke();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 60 * z);
    g.addColorStop(0, `rgba(${col},${p.locked ? 0.12 : 0.42})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 62 * z, 0, 6.283); ctx.fill();
    ctx.restore();
    if (!p.locked) {
      for (let i = 0; i < 4; i += 1) {
        const t = (beat() * 0.6 + i / 4) % 1;
        ctx.fillStyle = `rgba(190,250,255,${0.8 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(sx + Math.sin(i * 2.4 + beat()) * 30 * z, sy - t * 70 * z, 2.2 * z, 0, 6.283); ctx.fill();
      }
    }
  }
  // 阵上悬着的圆画：画的是那头的样子。没通的灰着，挂一把锁
  function drawMedal(p) {
    const [sx, sy] = toScreen(p.x, p.y), z = view.zoom, tag = lab.medal(placeArt(p.to), { size: MEDAL, locked: p.locked });
    const t = (clock - (p.balk ?? -9)) / BALK, sway = t < 1 && !calm.matches ? Math.sin(t * 22) * 6 * (1 - t) : 0; // 过不去：晃一晃
    if (tag) lab.put(ctx, tag, sx + sway * z, sy - MEDAL_UP * z, { scale: z * (hover === p ? 1.1 : 1) });
  }

  function drawSpot(s) {
    if (s.done && !s.again) return;
    const [sx, sy] = toScreen(s.x, s.y);
    const z = view.zoom;
    ctx.save();
    ctx.translate(sx, sy); ctx.scale(1, 0.45);
    ctx.strokeStyle = s.done ? 'rgba(150,220,200,.5)' : `rgba(255,236,160,${0.55 + 0.35 * Math.sin(beat() * 3)})`;
    ctx.lineWidth = 3 * z; ctx.setLineDash([10 * z, 8 * z]); ctx.lineDashOffset = -beat() * 22;
    ctx.beginPath(); ctx.arc(0, 0, 40 * z, 0, 6.283); ctx.stroke();
    ctx.restore();
    if (!s.done) {
      for (let i = 0; i < 3; i += 1) {
        const t = (beat() * 0.8 + i / 3) % 1;
        const px = sx + Math.cos(i * 2.1 + beat() * 0.7) * 20 * z, py = sy - 10 * z - t * 46 * z;
        ctx.fillStyle = `rgba(255,244,190,${1 - t})`;
        ctx.save(); ctx.translate(px, py); ctx.rotate(0.785); ctx.fillRect(-2.2 * z, -2.2 * z, 4.4 * z, 4.4 * z); ctx.restore();
      }
      // 能拿走一样的，走近了看得见是哪两样
      if (s.id !== opened && !hushed && Math.hypot(hero.x - s.x, hero.y - s.y) < SPOT_NEAR) s.items?.forEach((src, i) => { const tag = lab.medal(src, { size: 50, zoom: 1.16 }); if (tag) lab.put(ctx, tag, sx + (i - (s.items.length - 1) / 2) * 62 * z, sy - 28 * z, { scale: z }); });
    }
  }

  function drawGuide() {
    const pts = route.length ? [[hero.x, hero.y], ...route] : null;
    if (!pts) return;
    ctx.save();
    ctx.setLineDash([3, 14]); ctx.lineCap = 'round';
    ctx.lineDashOffset = -clock * 40;
    ctx.beginPath();
    pts.forEach((p, i) => { const [x, y] = toScreen(p[0], p[1]); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
    ctx.lineWidth = 12; ctx.strokeStyle = 'rgba(255,200,80,.28)'; ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,228,150,.85)'; ctx.stroke();
    ctx.restore();
    const end = pts[pts.length - 1];
    const [ex, ey] = toScreen(end[0], end[1]);
    ctx.save(); ctx.translate(ex, ey); ctx.scale(1, 0.45);
    ctx.strokeStyle = 'rgba(255,232,160,.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 16 + 5 * Math.sin(clock * 6), 0, 6.283); ctx.stroke();
    ctx.restore();
  }

  const person = (id) => (id === 'hero' ? hero : followers.find((f) => f.id === id || f.art === id) ?? actors.find((a) => a.id === id));
  // 头顶那一点（画布即整个画面），气泡跟着它走
  function headOf(id) {
    const who = person(id) ?? hero, [sx, sy] = toScreen(who.x, who.y);
    return { x: sx, y: sy - tall(who) * view.zoom * depthScale(who.y) - (who.mark ? 40 : 0), bottom: sy, cy: sy - tall(who) * view.zoom * 0.5 };
  }

  // 两处只看的地方，看到的事由画面自己演
  // 芭蕉林：一阵风从山里出来，叶子全朝山外伏下
  let gale = null, prints = null;
  const GALE_S = 2.6;
  const bend = () => { const t = gale ? (clock - gale.at) / GALE_S : 1; return t >= 1 ? 0 : Math.min(1, Math.sin(Math.PI * Math.min(1, t)) * 1.5); };
  function drawGale(dt) {
    if (!gale) return;
    const k = bend();
    if (clock - gale.at > GALE_S) { gale = null; return; }
    for (const l of gale.leaves) {
      l.x -= dt * (0.9 + l.s * 0.5) * k; l.y += dt * (0.16 + Math.sin(clock * 5 + l.p) * 0.12) * k; l.p += dt * 7;
      if (l.x < -0.06) { l.x = 1.06; l.y = Math.random() * 0.9; }
      ctx.save(); ctx.translate(l.x * view.w, l.y * view.h); ctx.rotate(-0.25 + Math.sin(l.p) * 0.5);
      ctx.fillStyle = `rgba(${gale.hot ? (l.s > 0.6 ? '255,196,92' : '255,120,48') : l.s > 0.6 ? '176,214,120' : '120,178,96'},${0.9 * k})`;
      ctx.beginPath(); ctx.ellipse(0, 0, 17 * l.s + 6, 4.8 * l.s + 1.6, 0, 0, 6.283); ctx.fill(); ctx.restore();
    }
  }
  // 望台：崖道上的蹄印一只只亮起来，一直到水边
  function drawPrints() {
    if (!prints) return;
    const t = (clock - prints.at) / 0.24, z = view.zoom;
    prints.at0.forEach(([x, y, turn], i) => {
      const on = Math.max(0, Math.min(1, t - i)), hot = Math.max(0, 1 - Math.max(0, t - i - 1) / 5);
      if (!on) return;
      const [sx, sy] = toScreen(x, y);
      ctx.save(); ctx.translate(sx, sy); ctx.scale(1, 0.62); ctx.rotate(turn); ctx.globalAlpha = on * (0.8 + 0.2 * hot);
      ctx.fillStyle = hot > 0.05 ? '#ffe28a' : '#e9c36a'; ctx.shadowColor = '#ffb93c'; ctx.shadowBlur = (6 + 12 * hot) * view.dpr;
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(2 * z, d * 7.4 * z, 16 * z, 6.2 * z, d * 0.2, 0, 6.283); ctx.fill(); }
      ctx.restore();
    });
    // 蹄印到了水边，水面荡开几圈
    const w = t - prints.at0.length, [wx, wy] = toScreen(...prints.water);
    if (w > 0 && w < 18) { ctx.save(); ctx.translate(wx, wy); ctx.scale(1, 0.45); for (let i = 0; i < 3; i += 1) { const r = (w - i * 2.4) / 11; if (r > 0 && r < 1) { ctx.strokeStyle = `rgba(214,250,255,${(1 - r) * 0.9})`; ctx.lineWidth = 3 * z; ctx.beginPath(); ctx.arc(0, 0, 74 * r * z, 0, 6.283); ctx.stroke(); } } ctx.restore(); }
  }

  function drawAmbient(dt) {
    const amb = AMBIENT[scene.id];
    const [r, g, b] = amb.color;
    for (const m of calm.matches ? [] : motes) {
      m.p += dt;
      if (amb.kind === 'leaf') { m.y += dt * 0.035 * m.s; m.x += dt * 0.02 + Math.sin(m.p) * 0.0008; } else { m.y -= dt * (amb.kind === 'spark' ? 0.07 : 0.03) * m.s; m.x += Math.sin(m.p * 1.3) * 0.0009 + dt * 0.012; }
      if (m.y < -0.05) { m.y = 1.05; m.x = Math.random(); } if (m.y > 1.05) { m.y = -0.05; m.x = Math.random(); }
      if (m.x > 1.05) m.x = -0.05;
      const x = m.x * view.w, y = m.y * view.h;
      const tw = 0.45 + 0.4 * Math.sin(m.p * 2.3);
      ctx.fillStyle = `rgba(${r},${g},${b},${tw * (amb.kind === 'leaf' ? 0.75 : 0.9)})`;
      if (amb.kind === 'leaf') { ctx.save(); ctx.translate(x, y); ctx.rotate(m.p); ctx.beginPath(); ctx.ellipse(0, 0, 5 * m.s, 2.2 * m.s, 0, 0, 6.283); ctx.fill(); ctx.restore(); } else { ctx.beginPath(); ctx.arc(x, y, (amb.kind === 'spark' ? 1.8 : 1.4) * m.s, 0, 6.283); ctx.fill(); }
    }
    const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.42, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.75);
    vg.addColorStop(0, 'rgba(20,10,4,0)'); vg.addColorStop(1, 'rgba(20,10,4,.38)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, view.w, view.h);
    if (scene.id === 'huokou' || scene.id === 'village') {
      const heat = ctx.createLinearGradient(0, 0, 0, view.h);
      heat.addColorStop(0, `rgba(255,120,40,${scene.id === 'huokou' ? 0.14 : 0.07})`); heat.addColorStop(0.6, 'rgba(255,120,40,0)');
      ctx.fillStyle = heat; ctx.fillRect(0, 0, view.w, view.h);
    }
  }

  // 界面卡片占住的地方（画布坐标），隔一阵量一次
  function hudPanels() {
    if (panelsAt < 0 || clock - panelsAt > 0.5) {
      panelsAt = clock;
      const o = canvas.getBoundingClientRect();
      panels = [...root.querySelectorAll('.hud > *, .goal-line')].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height && getComputedStyle(root.querySelector('.hud')).visibility !== 'hidden').map((r) => [r.left - o.left - 4, r.top - o.top - 4, r.right - o.left + 4, r.bottom - o.top + 4]);
    }
    return panels;
  }

  function render(dt) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#2a2018'; ctx.fillRect(0, 0, view.w, view.h);
    if (!scene) return;
    // 镜头缓跟
    const k = calm.matches && cine ? 1 : 1 - Math.exp(-dt * (cine ? 4.2 : 6));
    if (Math.abs(wantZoom() - view.zoom) > 0.0005) view.zoom += (wantZoom() - view.zoom) * k;
    const tx = cine ? cine.x + ((0.5 - cine.ox) * view.w) / view.zoom : hero.x, ty = cine ? cine.y + ((0.5 - cine.oy) * view.h) / view.zoom : hero.y - 40, [nx, ny] = cine ? [0, 0] : nudge(tx, ty), slow = 1 - Math.exp(-dt * 2.4);
    shift[0] += (nx - shift[0]) * slow; shift[1] += (ny - shift[1]) * slow;
    view.cx += (tx - shift[0] / view.zoom - view.cx) * k; view.cy += (ty - shift[1] / view.zoom - view.cy) * k;
    clampCamera();
    if (map) {
      const [x0, y0] = toMap(0, 0);
      const sw = view.w / view.zoom, sh = view.h / view.zoom;
      ctx.drawImage(map.canvas, x0 * PX_PER_UNIT, y0 * PX_PER_UNIT, sw * PX_PER_UNIT, sh * PX_PER_UNIT, 0, 0, view.w, view.h);
    }
    const alive = map && !calm.matches;
    if (alive) mapSpace(() => map.motion.draw(ctx, clock, sees));
    lab.begin(view);
    for (const p of portals) drawPortal(p);
    drawPrints();
    for (const s of spots) drawSpot(s);
    drawGuide();
    puffs = puffs.filter((p) => (p.t += dt) < 0.5);
    const drawPuff = (p) => {
      const [sx, sy] = toScreen(p.x, p.y);
      const t = p.t / 0.5;
      const big = p.r ?? 1;
      ctx.fillStyle = `rgba(226,200,160,${(p.r ? 0.75 : 0.4) * (1 - t)})`;
      ctx.beginPath(); ctx.ellipse(sx, sy - t * 6 - (p.up ?? 0) * view.zoom, (6 + t * 12) * view.zoom * big, (3 + t * 5) * view.zoom * big * (p.r ? 1.9 : 1), 0, 0, 6.283); ctx.fill();
    };
    for (const p of puffs) if (!p.r) drawPuff(p);
    // 人与前景物按脚点、接地线排在一起：影子先铺在地上，再由远到近画
    const all = [hero, ...followers, ...actors], placed = [];
    for (const a of all) a.phase += dt * (a.moving ? (WALK_SHEETS[a.art] ? 9.5 : 11) : 1.8);
    const frames = new Map(all.map((a) => [a, frameOf(a)]));
    for (const a of all) drawShadow(a, frames.get(a));
    for (const o of [...all, ...(map?.layers ?? [])].sort((a, b) => (a.base ?? a.y) - (b.base ?? b.y))) {
      if (o.base != null) drawLayer(o, dt);
      else placed.push([o, drawFigure(o, frames.get(o), { dt, glow: hover === o ? 'rgba(255,236,150,.95)' : null })]);
    }
    for (const p of puffs) if (p.r) drawPuff(p); // 变化时的一团烟，罩在人前头
    if (alive) mapSpace(() => map.motion.drawSmoke(ctx, clock, sees));
    for (const p of portals) drawMedal(p);
    for (const [a, p] of placed) drawMark(a, p);
    drawAmbient(dt);
    drawGale(dt);
    drawNames(dt);
  }

  // 有人走动或镜头在跟时 60 帧，全场站定时 30 帧就够；高刷屏也不多画
  const lively = () => route.length > 0 || keys.size > 0 || puffs.length > 0 || followers.some((f) => f.moving) || actors.some((a) => a.moving || a.appear < 1 || a.bow) || gale !== null || Math.abs(view.zoom - wantZoom()) > 0.002 || Math.hypot(view.cx - drawnAt[0], view.cy - drawnAt[1]) > 0.2;
  let drawnAt = [0, 0];
  function tick(now) {
    if (!running) return;
    if (scene && hero && now - last < (lively() ? 14 : 30)) { raf = requestAnimationFrame(tick); return; }
    drawnAt = [view.cx, view.cy];
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now; clock += dt;
    if (scene && hero) { stepHero(dt); stepActors(dt); render(dt); handlers.onFrame?.(dt); }
    raf = requestAnimationFrame(tick);
  }

  // ---------- 输入 ----------
  function pickAt(sx, sy) {
    // 人身连同脚下一截都算点中；游走的火妖再放宽一圈，免得点下去时它刚好挪开
    const hit = (a, loose = 1) => {
      const [ax, ay] = toScreen(a.x, a.y);
      const hgt = tall(a) * view.zoom * depthScale(a.y), half = Math.max(26, hgt * 0.36) * loose;
      return sx > ax - half && sx < ax + half && sy > ay - hgt - (a.mark || a.ware ? 40 : 14) && sy < ay + 24 + (loose - 1) * 30;
    };
    const figures = [...actors].sort((a, b) => b.y - a.y);
    for (const a of figures) if (hit(a)) return { type: 'actor', ref: a };
    for (const a of figures) if (a.wander && hit(a, 1.7)) return { type: 'actor', ref: a };
    // 点在游走火妖身边的空地上（约一身位内），也当是点它
    const [mx, my] = toMap(sx, sy);
    for (const a of figures) if (a.wander && Math.hypot(mx - a.x, (my - (a.y - tall(a) * 0.4)) * 0.8) < 120) return { type: 'actor', ref: a };
    for (const p of portals) { const [px, py] = toScreen(p.x, p.y); if (Math.hypot(sx - px, (sy - py) * 2) < 70 * view.zoom || Math.hypot(sx - px, sy - py + MEDAL_UP * view.zoom) < MEDAL * 0.6 * view.zoom) return { type: 'portal', ref: p }; }
    for (const s of spots) if (!s.done || s.again) { const [px, py] = toScreen(s.x, s.y); if (Math.hypot(sx - px, (sy - py) * 1.6 + 14) < 62 * view.zoom) return { type: 'spot', ref: s }; }
    return null;
  }

  function act(hit, sx, sy) {
    handlers.onMove?.();
    if (hit?.type === 'actor') { chase(hit.ref, () => handlers.onActor(hit.ref)); return; }
    if (hit?.type === 'portal') { approach(hit.ref.x, hit.ref.y, () => handlers.onPortal(hit.ref), 40); return; }
    if (hit?.type === 'spot') { approach(hit.ref.x, hit.ref.y, () => handlers.onSpot(hit.ref), 60); return; }
    release();
    walkTo(...toMap(sx, sy));
  }
  // 手指按住人、阵或去处半秒，只报名字；轻点才过去。点在空地上当即起步
  function onPointer(e) {
    if (inputLocked || !scene) return;
    const [sx, sy] = local(e), hit = pickAt(sx, sy);
    if (!hit || e.pointerType === 'mouse') { act(hit, sx, sy); return; }
    let shown = false;
    const timer = setTimeout(() => { shown = true; hover = hit.ref; }, 400);
    const up = (u) => {
      for (const n of ['pointerup', 'pointercancel']) window.removeEventListener(n, up);
      clearTimeout(timer); hover = null;
      if (!shown && u.type === 'pointerup' && !inputLocked) act(hit, sx, sy);
    };
    for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, up);
  }
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onHover(e) {
    if (!scene || e.pointerType !== 'mouse') return;
    const [px, py] = local(e), hit = inputLocked ? null : pickAt(px, py);
    // 徒弟不能点，指到了只报个名字
    const pal = hit || inputLocked ? null : [...followers].sort((a, b) => b.y - a.y).find((f) => { const [fx, fy] = toScreen(f.x, f.y), H = tall(f) * view.zoom * depthScale(f.y); return Math.abs(px - fx) < H * 0.32 && py > fy - H && py < fy + 6; });
    hover = hit?.ref ?? pal ?? null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  }
  const KEY = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
  const onKeyDown = (e) => { const k = KEY[e.key]; if (k && !inputLocked && !e.metaKey && !e.ctrlKey) { keys.add(k); e.preventDefault(); } };
  const onKeyUp = (e) => { const k = KEY[e.key]; if (k) keys.delete(k); };
  const onBlur = () => keys.clear();

  canvas.addEventListener('pointerdown', onPointer);
  canvas.addEventListener('pointermove', onHover);
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  const ro = new ResizeObserver(() => { resize(); if (scene) clampCamera(); });
  ro.observe(root);
  resize();

  return {
    enter, setActors, setPortals, setSpots, walkTo, goTo, approach, chase, stop, headOf,
    send(id, x, y) { const a = person(id); if (a) a.path = nav.path([a.x, a.y], [x, y]); },
    // ---------- 剧情里的走位 ----------
    // 走到那一点站定，走到时 resolve；散场用 free 放开，徒弟各自归队。back 是倒退着走
    go(id, x, y, { speed = 230, back = false } = {}) {
      const a = person(id), path = a ? nav.path([a.x, a.y], [x, y]) : [];
      if (!path.length) return Promise.resolve();
      a.arrived?.();
      Object.assign(a, { path, posted: true, pathSpeed: speed, backing: back });
      return new Promise((done) => { a.arrived = done; });
    },
    turn(id, dir) { const a = person(id); if (a) { a.posted = true; a.away = false; a.flip = dir < 0; } },
    at(id) { const a = person(id); return a && [a.x, a.y]; },
    // 换一副样子；shade 是地上影子的原形
    dress(id, art, shade = null) { const a = person(id); if (a) { a.art = art; a.shade = shade; sprite(art); if (shade) sprite(shade); } },
    puff(id) { const a = person(id); if (a) for (let i = 0; i < 9; i += 1) puffs.push({ x: a.x + (Math.random() - 0.5) * 60, y: a.y + 2, up: Math.random() * 90, r: 2.2 + Math.random() * 1.6, t: -Math.random() * 0.12 }); },
    look(x, y, { ox = 0.5, oy = 0.5, zoom = 1 } = {}) { cine = { x, y, ox, oy, zoom }; bakeZoom = Math.max(bakeZoom, wantZoom()); },
    free() { cine = null; for (const a of [hero, ...followers, ...actors]) if (a?.posted) { a.posted = false; a.path = null; a.arrived?.(); a.arrived = null; } },
    get sceneId() { return scene?.id ?? null; },
    get moving() { return route.length > 0 || !!hero?.moving; }, // 点地与按键都算在走
    position: () => [Math.round(hero.x), Math.round(hero.y)],
    actor: (id) => actors.find((a) => a.id === id) ?? null,
    // 作个揖：身子朝前俯一回
    bow(id) { const a = person(id); if (a) a.bow = 1.2; },
    // 芭蕉林起风、望台蹄印：画面自己演给人看。hot 是火口吹来的热浪，卷的是火星
    gust(hot = false) { gale = { at: clock, hot, leaves: Array.from({ length: 70 }, () => ({ x: Math.random() * 1.3, y: Math.random(), s: 0.25 + Math.random() * 0.75, p: Math.random() * 6 })) }; },
    trail(from, to, water, n = 9) {
      const turn = Math.atan2(to[1] - from[1], to[0] - from[0]), side = [-Math.sin(turn) * 13, Math.cos(turn) * 13];
      prints = { at: clock, water, at0: Array.from({ length: n }, (_, i) => { const k = i / (n - 1), d = i % 2 ? 1 : -1; return [from[0] + (to[0] - from[0]) * k + side[0] * d, from[1] + (to[1] - from[1]) * k + side[1] * d, turn]; }) };
    },
    lock(v) { inputLocked = v; if (v) { keys.clear(); hover = null; canvas.style.cursor = 'default'; } },
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); },
    pause() { running = false; cancelAnimationFrame(raf); keys.clear(); },
    // 小地图：底图缩略、场上的人、要去的那一点
    drawMinimap(target, aim) {
      if (!map || !hero) return;
      const c = target.getContext('2d'), w = target.width, hgt = target.height;
      c.drawImage(map.mini, 0, 0, w, hgt);
      c.fillStyle = 'rgba(20,12,6,.14)'; c.fillRect(0, 0, w, hgt);
      const dot = (x, y, color, r) => { c.fillStyle = color; c.strokeStyle = 'rgba(20,10,4,.8)'; c.lineWidth = 2; c.beginPath(); c.arc((x / MAP_SIZE[0]) * w, (y / MAP_SIZE[1]) * hgt, r, 0, 6.283); c.fill(); c.stroke(); };
      for (const a of actors) if (a.mark !== '!') dot(a.x, a.y, a.kind === 'foe' ? '#ff6b55' : '#fff3d0', 4.5);
      if (aim) dot(aim[0], aim[1], '#ffc72e', 8);
      dot(hero.x, hero.y, '#7dff6a', 7);
    },
    destroy() {
      running = false; cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      canvas.remove();
    },
    // 给验证脚本读的只读画面事实
    probe: () => ({
      scene: scene?.id ?? null, x: hero ? Math.round(hero.x) : null, y: hero ? Math.round(hero.y) : null, moving: route.length > 0 || !!hero?.moving, mapReady: !!map,
      // 场上各人此刻在画面里的位置（身体中段），供「点场上的人」定位
      actors: scene ? actors.map((a) => { const [sx, sy] = toScreen(a.x, a.y); return { id: a.id, mark: a.mark ?? null, sx: Math.round(sx), sy: Math.round(sy - tall(a) * view.zoom * 0.45) }; }) : [],
      portals: scene ? portals.map((p) => { const [sx, sy] = toScreen(p.x, p.y); return { to: p.to, locked: !!p.locked, sx: Math.round(sx), sy: Math.round(sy) }; }) : [],
      spots: scene ? spots.map((s) => { const [sx, sy] = toScreen(s.x, s.y); return { id: s.id, name: s.name, done: s.done, sx: Math.round(sx), sy: Math.round(sy) }; }) : [],
      ...lab.report(), // 画布上此刻贴着哪些字、几枚小图
    }),
    screenOf: (x, y) => toScreen(x, y),
    hush(v) { hushed = v; },
    open(id) { opened = id; }, // 这一处的东西正摆在眼前挑，地上那几枚先收
    balk(to) { const p = portals.find((o) => o.to === to); if (p) p.balk = clock; },
  };
}
