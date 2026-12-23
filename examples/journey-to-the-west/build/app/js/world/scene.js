// 可走场景：底图与前景层之间画人物、名字、传送阵与引路线，处理点地行走与方向键。
// 只管「看见与走动」；谁在场、点了谁之后发生什么，由外面的 hub 决定。

import { SCENES, MAP_SIZE, MAP_PX_PER_UNIT, WALK_ART, WALK_SHEETS, WALK_SHEET_CELL } from '../data/maps.js';
import { walkArt, walkSheet, uiArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { createNav } from '../rules/nav.js';
import { audio } from '../core/audio.js';
import { pace } from '../core/dom.js';
import { composeMap } from './backdrop.js';
import { createFigureCache } from './figures.js';
import { lightAt, lightStep } from './light.js';
import { hiddenShare } from './scenery.js';
import { restSpots, placeBox, clearOf } from './layout.js';

// 封妖令的头顶记号用卷轴图标，不拿「令」字当图标
let markIcon = null;
image(uiArt('quest')).then((img) => { markIcon = img; }).catch(() => {});

const PX_PER_UNIT = MAP_PX_PER_UNIT; // 绘景底图每地图单位的像素
const WALK_SPEED = 300; // 地图单位/秒
const REACH = 96; // 走到离人这么近就算到了
const TRAIL_GAP = 70;
const FIGURE = 0.8; // 人物比例：按村里的门、翠云山的桥面与摊棚校准
const WHITE = { shade: 3, warm: 0, key: '30' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const NAME_COLOR = { hero: '#9dff8a', party: '#dff5d2', npc: '#ffe66b', foe: '#ff7a63', portal: '#8af1ff', spot: '#bfeee0' };
const FONT = '"Songti SC","STSong","Noto Serif SC","Source Han Serif SC","SimSun",serif';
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
  let trail = [], route = [], goal = null, guide = null, hover = null, bubbles = [], puffs = [];
  let followerKeys = [];
  let restT = 0, panels = [], panelsAt = -1;
  const tall = (a) => a.h * FIGURE; // 身高，地图单位
  const keys = new Set();
  let inputLocked = false;

  function load(id, src) {
    if (!sprites.has(id)) { sprites.set(id, null); image(src).then((img) => sprites.set(id, img)).catch(() => {}); }
    return sprites.get(id);
  }
  function sprite(key) {
    if (WALK_SHEETS[key]) { load(`${key}/front`, walkSheet(key, 'front')); load(`${key}/back`, walkSheet(key, 'back')); }
    return load(key, walkArt(key));
  }

  const cache = createFigureCache();
  const discs = new Map();
  function markDisc(main) {
    if (!discs.has(main)) {
      const c = document.createElement('canvas'); c.width = c.height = 72 * 2;
      const x = c.getContext('2d'); x.scale(2, 2); x.translate(36, 36);
      const r = main ? 17 : 14, g = x.createRadialGradient(0, -3, 2, 0, 0, r);
      g.addColorStop(0, main ? '#fff3b0' : '#d6fff5'); g.addColorStop(1, main ? '#e2a019' : '#2f9a8c');
      x.fillStyle = g; x.strokeStyle = main ? '#7a4a05' : '#124f48'; x.lineWidth = 2;
      x.shadowColor = main ? 'rgba(255,208,80,.9)' : 'rgba(120,240,220,.8)'; x.shadowBlur = 14;
      x.beginPath(); x.arc(0, 0, r, 0, 6.283); x.fill(); x.stroke();
      discs.set(main, c);
    }
    return discs.get(main);
  }

  function resize() {
    const rect = root.getBoundingClientRect();
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = Math.max(320, rect.width); view.h = Math.max(320, rect.height);
    canvas.width = Math.round(view.w * view.dpr); canvas.height = Math.round(view.h * view.dpr);
    view.zoom = Math.max(0.6, Math.min(1.3, Math.max(view.w / 1300, view.h / 880)));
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
    map = null; cache.clear(); panelsAt = -1; shift = [0, 0];
    const start = nav.nearest(...(at ?? scene.spawn));
    placeParty(start[0], start[1]);
    actors = []; portals = []; spots = []; bubbles = []; puffs = []; guide = null; hover = null;
    const amb = AMBIENT[sceneId];
    motes = Array.from({ length: amb.n }, () => ({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), p: Math.random() * 6.28 }));
    view.cx = start[0] + lead(); view.cy = start[1];
    clampCamera();
    const next = await composeMap(sceneId, nav, facts);
    if (scene.id !== sceneId) return;
    map = next;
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

  const lead = () => (view.w > 700 ? 150 / view.zoom : 0);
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
    for (const a of actors) add(a, 34, tall(a) * z * depthScale(a.y) + (a.mark ? 42 : 0), 34, a.mark === '!' ? 0 : 1);
    for (const p of portals) add(p, 66 * z, 28 * z, 28 * z, 1);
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
    const s = near(spots, 90);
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
    return approach(a.x, a.y, then);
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
    if (!inputLocked && keys.size) {
      let dx = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
      let dy = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0);
      if (dx || dy) {
        stop(); guide = null; release();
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
        // 剧情里走开的人：沿路走到地方为止
        let budget = 150 * (pace.base < 1 ? 2.6 : 1) * dt;
        a.moving = true;
        while (a.path.length && budget > 0) {
          const [tx, ty] = a.path[0], d = Math.hypot(tx - a.x, ty - a.y);
          if (Math.abs(tx - a.x) > 2) a.flip = tx < a.x;
          if (d <= budget) { a.x = tx; a.y = ty; a.path.shift(); budget -= d; } else { a.x += ((tx - a.x) / d) * budget; a.y += ((ty - a.y) / d) * budget; budget = 0; }
        }
      } else if (a.kind !== 'foe' || !a.still) a.flip = hero.x < a.x;
    }
  }

  // ---------- 绘制 ----------
  const nearest = () => view.zoom * depthScale(MAP_SIZE[1]) * view.dpr; // 站在最近处时的放大率：按它精缩，远处只再缩一点点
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
    const [sx, sy] = toScreen(a.x, a.y), l = map ? lightAt(map.table, a.x, a.y) : { shade: 1, warm: 0 };
    const [run, rise, depth] = map?.sun ?? [0.5, 0.2, 0.3], ink = map?.ink ?? '#1b120b', H = tall(a) * view.zoom * depthScale(a.y), show = a.appear ?? 1;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.24 * show;
    ctx.beginPath(); ctx.ellipse(sx + H * 0.04, sy, H * 0.24, H * 0.075, 0, 0, 6.283); ctx.fill();
    ctx.globalAlpha = 0.42 * show;
    ctx.beginPath(); ctx.ellipse(sx + H * 0.02, sy + H * 0.004, H * 0.15, H * 0.045, 0, 0, 6.283); ctx.fill();
    if (f) {
      const s = cache.shade(f.img, f.bake, ink);
      ctx.globalAlpha = depth * show * Math.max(0.25, Math.min(1, (l.shade - 0.6) / 0.32));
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
      // 没有逐帧图的人物（火妖等）用颠步与摆身表示走动；站定时只留呼吸
      if (f.stepped) { ctx.translate(sx, sy); ctx.scale(f.flip, 1); } else {
        ctx.translate(sx, sy - (a.moving ? Math.abs(Math.sin(a.phase)) * 4.2 * z : 0));
        ctx.rotate(a.moving ? Math.sin(a.phase) * 0.035 : 0);
        ctx.scale(f.flip, a.moving ? 1 + Math.abs(Math.cos(a.phase)) * 0.018 : 1 + (calm.matches ? 0 : Math.sin(a.phase) * 0.012));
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
      if (l.sway && !calm.matches) { const s = l.sway * (Math.sin(clock * 1.1 + l.seed) * 0.6 + Math.sin(clock * 2.3 + l.seed * 2.1) * 0.4); ctx.transform(1, 0, -s, 1, s * l.base, 0); }
      ctx.drawImage(l.img, x, y, w, h);
    });
  }

  function label(text, x, y, color, size, weight = 600) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.28);
    ctx.strokeStyle = 'rgba(24,16,10,.92)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  const beat = () => (calm.matches ? 0.65 : clock); // 减弱动效时光圈与记号停在一个亮的时刻
  const widths = new Map();
  function textW(text, size, weight = 600) {
    const key = `${size}|${weight}|${text}`;
    if (!widths.has(key)) { ctx.font = `${weight} ${size}px ${FONT}`; widths.set(key, ctx.measureText(text).width); }
    return widths.get(key);
  }
  const nameSize = () => Math.max(13, 15 * Math.min(1.05, view.zoom + 0.05));
  // 平时只写悟空与搭得上话的人；徒弟们被指到或正在说话时才报名字
  const named = (a) => a.kind !== 'party' || hover === a || bubbles.some((b) => b.id === a.id);
  // 名字先放脚下；会压到旁人的脸、别的名字或界面卡片时，换到身侧或头顶
  function seatName(a, pos, blocked) {
    const size = nameSize(), title = a.kind === 'hero' && hover !== a ? null : a.title;
    const w = Math.max(textW(a.name, size), title ? textW(title, size * 0.78, 500) : 0) + 8, h = size * (title ? 2.3 : 1.35);
    const under = pos.sy + size * 0.2, over = pos.top - (a.mark ? 44 : 6) - h, side = pos.H * 0.3 + w / 2;
    const seat = placeBox([[pos.sx, under], [pos.sx + w * 0.42, under], [pos.sx - w * 0.42, under], [pos.sx, over], [pos.sx + side, pos.sy - h * 0.8], [pos.sx - side, pos.sy - h * 0.8]], w, h, blocked, view, a.seat);
    a.seat = seat.index; a.plate = seat.box;
    return { size, title, box: seat.box };
  }
  function drawNames(a, pos, blocked) {
    if (pos.sx < -pos.H * 0.4 || pos.sx > view.w + pos.H * 0.4 || pos.sy < 0 || pos.top > view.h) { a.plate = null; return; }
    if (!named(a)) { a.plate = null; } else {
      const { size, title, box } = seatName(a, pos, blocked), cx = (box[0] + box[2]) / 2;
      if (title) label(title, cx, box[1] + size * 0.85, 'rgba(216,236,255,.92)', size * 0.78, 500);
      label(a.name, cx, box[3] - size * 0.28, NAME_COLOR[a.kind] ?? NAME_COLOR.npc, size);
      blocked.push(box);
    }
    if (a.mark) {
      const by = pos.top - 20 - Math.sin(beat() * 3.2) * 4;
      const main = a.mark === '!';
      ctx.save();
      ctx.translate(pos.sx, by);
      ctx.drawImage(markDisc(main), -36, -36, 72, 72);
      ctx.fillStyle = main ? '#5a2c00' : '#083a35';
      if (main) {
        // 惊叹号直接画：一竖一点，量过的几何中心就是圆心，不受字体留白影响
        ctx.beginPath(); ctx.roundRect(-2.6, -10.5, 5.2, 13, 2.4); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 7.6, 2.9, 0, 6.283); ctx.fill();
      } else if (a.mark === '令' && markIcon) {
        ctx.drawImage(markIcon, -11, -11, 22, 22);
      } else {
        // 其余记号按字形的实际墨迹框居中
        ctx.font = `800 17px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const m = ctx.measureText(a.mark);
        ctx.fillText(a.mark, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2 - m.actualBoundingBoxLeft, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      }
      ctx.restore();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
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
      for (let i = 0; i < 5; i += 1) {
        const t = (beat() * 0.6 + i / 5) % 1;
        ctx.fillStyle = `rgba(190,250,255,${0.8 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(sx + Math.sin(i * 2.4 + beat()) * 30 * z, sy - t * 70 * z, 2.2 * z, 0, 6.283); ctx.fill();
      }
    }
  }
  // 地名压在人身上头：师徒站进圈里也不遮字
  function drawPlaceNames(blocked) {
    const z = view.zoom, size = nameSize();
    // 默认在圈的上方；有人站在圈里就让到头顶，被卡片盖住就让到圈下或两旁
    const seat = (o, text, x, y, up, tallUp, near, s) => {
      const w = textW(text, s) + 8, h = s * 1.35, on = near ? tallUp : up;
      const got = placeBox([[x, y - on * z - h], [x, y + 34 * z], [x - w / 2 - 66 * z, y - h / 2], [x + w / 2 + 66 * z, y - h / 2], [x, y - tallUp * z - h]], w, h, blocked, view, o.seat);
      o.seat = got.index; o.plate = got.box; blocked.push(got.box);
      return [(got.box[0] + got.box[2]) / 2, got.box[3] - s * 0.28];
    };
    for (const p of portals) {
      const [sx, sy] = toScreen(p.x, p.y);
      const text = p.locked ? `${p.label}（未通）` : `前往 ${p.label}`;
      if (sx < -160 || sx > view.w + 160 || sy < -120 || sy > view.h + 160) { p.plate = null; continue; }
      label(text, ...seat(p, text, sx, sy, 36, 116, Math.hypot(hero.x - p.x, hero.y - p.y) < 90, size), p.locked ? '#c9c9c9' : NAME_COLOR.portal, size);
    }
    for (const s of spots) {
      const [sx, sy] = toScreen(s.x, s.y);
      const d = Math.hypot(hero.x - s.x, hero.y - s.y);
      s.plate = null;
      if (d < 260 || hover === s) label(s.name, ...seat(s, s.name, sx, sy, 34, 116, d < 90, Math.max(13, 14 * z)), s.done ? NAME_COLOR.spot : '#fff0b0', Math.max(13, 14 * z));
    }
  }

  function drawSpot(s) {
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

  const person = (id) => (id === 'hero' ? hero : followers.find((f) => f.id === id) ?? actors.find((a) => a.id === id));
  function onScreen(id) {
    const who = person(id);
    if (!who) return false;
    const [sx, sy] = toScreen(who.x, who.y);
    return sx > 0 && sx < view.w && sy > 40 && sy - tall(who) * view.zoom * 0.6 < view.h;
  }
  function drawBubble(b) {
    const who = person(b.id);
    b.box = null;
    if (!who || !onScreen(b.id)) return; // 人不在画面里，气泡贴边会像是旁人说的
    const [sx, sy] = toScreen(who.x, who.y);
    const H = tall(who) * view.zoom * depthScale(who.y), top = sy - H - (who.mark ? 44 : 14);
    const size = 14;
    ctx.font = `500 ${size}px ${FONT}`;
    const maxW = Math.min(240, view.w * 0.6), full = ctx.measureText(b.text).width, cap = full > maxW ? full / Math.ceil(full / maxW) + size : maxW; // 折行时各行匀着分，不剩一两个字吊在下面
    const lines = []; let line = '';
    for (const ch of b.text) { if (ctx.measureText(line + ch).width > cap && !'，。！？；：、……”）'.includes(ch)) { lines.push(line); line = ch; } else line += ch; }
    lines.push(line);
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 22, hgt = lines.length * (size + 5) + 14;
    // 头顶放不下（出画或被小地图、任务卡挡住）就挪到身侧，再不行挪到脚下
    const seats = [[sx, top - hgt], [sx - w * 0.42, top - hgt], [sx + w * 0.42, top - hgt], [sx - w / 2 - H * 0.42, sy - H * 0.8], [sx + w / 2 + H * 0.42, sy - H * 0.8], [sx, sy + 34]];
    const got = placeBox(seats, w, hgt, [...hudPanels(), [sx - H * 0.2, sy - H, sx + H * 0.2, sy - H * 0.55]], view, b.seat), [x, y] = got.box;
    b.seat = got.index; b.box = got.box;
    const alpha = Math.min(1, b.t * 4, (b.life - b.t) * 3);
    ctx.save(); ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = 'rgba(255,250,236,.96)'; ctx.strokeStyle = 'rgba(138,96,40,.9)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, hgt, 10); ctx.fill(); ctx.stroke();
    // 小尖角总指着说话的人
    ctx.beginPath();
    if (got.index < 3) { const t = Math.max(x + 16, Math.min(x + w - 16, sx)); ctx.moveTo(t - 7, y + hgt - 1); ctx.lineTo(Math.max(t - 12, Math.min(t + 12, sx)), y + hgt + 9); ctx.lineTo(t + 7, y + hgt - 1); } else if (got.index === 5) { ctx.moveTo(sx - 7, y + 1); ctx.lineTo(sx, y - 9); ctx.lineTo(sx + 7, y + 1); } else { const e = got.index === 3 ? x + w - 1 : x + 1, d = got.index === 3 ? 9 : -9; ctx.moveTo(e, y + 12); ctx.lineTo(e + d, y + 19); ctx.lineTo(e, y + 26); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2b2118'; ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, x + 11, y + 12 + size * 0.85 + i * (size + 5)));
    ctx.restore();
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
      panels = [...root.querySelectorAll('.hud > *')].map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => [r.left - o.left - 4, r.top - o.top - 4, r.right - o.left + 4, r.bottom - o.top + 4]);
    }
    return panels;
  }

  function render(dt) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#2a2018'; ctx.fillRect(0, 0, view.w, view.h);
    if (!scene) return;
    // 镜头缓跟
    const k = 1 - Math.exp(-dt * 6);
    // 宽屏右侧有人物卡与任务卡占着：镜头往右多看一截，让悟空偏左、前方的人不躲在卡片底下
    const tx = hero.x + lead(), ty = hero.y - 40, [nx, ny] = nudge(tx, ty), slow = 1 - Math.exp(-dt * 2.4);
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
    for (const p of portals) drawPortal(p);
    for (const s of spots) drawSpot(s);
    drawGuide();
    puffs = puffs.filter((p) => (p.t += dt) < 0.5);
    for (const p of puffs) {
      const [sx, sy] = toScreen(p.x, p.y);
      const t = p.t / 0.5;
      ctx.fillStyle = `rgba(226,200,160,${0.4 * (1 - t)})`;
      ctx.beginPath(); ctx.ellipse(sx, sy - t * 6, (6 + t * 12) * view.zoom, (3 + t * 5) * view.zoom, 0, 0, 6.283); ctx.fill();
    }
    // 人与前景物按脚点、接地线排在一起：影子先铺在地上，再由远到近画
    const all = [hero, ...followers, ...actors], placed = [];
    for (const a of all) a.phase += dt * (a.moving ? (WALK_SHEETS[a.art] ? 9.5 : 11) : 1.8);
    const frames = new Map(all.map((a) => [a, frameOf(a)]));
    for (const a of all) drawShadow(a, frames.get(a));
    for (const o of [...all, ...(map?.layers ?? [])].sort((a, b) => (a.base ?? a.y) - (b.base ?? b.y))) {
      if (o.base != null) drawLayer(o, dt);
      else placed.push([o, drawFigure(o, frames.get(o), { dt, glow: hover === o ? 'rgba(255,236,150,.95)' : o.mark === '!' ? 'rgba(255,214,90,.55)' : null })]);
    }
    if (alive) mapSpace(() => map.motion.drawSmoke(ctx, clock, sees));
    // 脸、头顶的记号与界面卡片都不许被名字压住
    const blocked = [...hudPanels()];
    for (const [a, p] of placed) { blocked.push([p.sx - p.H * 0.17, p.top, p.sx + p.H * 0.17, p.top + p.H * 0.34]); if (a.mark) blocked.push([p.sx - 20, p.top - 42, p.sx + 20, p.top]); }
    for (const [a, p] of placed.sort(([a], [b]) => (b === hero) - (a === hero))) drawNames(a, p, blocked);
    // 地名连身子也让开
    drawPlaceNames([...blocked, ...placed.map(([, p]) => [p.sx - p.H * 0.2, p.top, p.sx + p.H * 0.2, p.sy])]);
    drawAmbient(dt);
    bubbles = bubbles.filter((b) => (b.t += dt) < b.life);
    for (const b of bubbles) drawBubble(b);
  }

  // 有人走动或镜头在跟时 60 帧，全场站定时 30 帧就够；高刷屏也不多画
  const lively = () => route.length > 0 || keys.size > 0 || puffs.length > 0 || followers.some((f) => f.moving) || actors.some((a) => a.moving || a.appear < 1) || Math.hypot(view.cx - drawnAt[0], view.cy - drawnAt[1]) > 0.2;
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
    // 人身连同脚下的头衔与名牌都算点中；游走的火妖再放宽一圈，免得点下去时它刚好挪开
    const nameH = nameSize() * 2.6, onPlate = (o) => o.plate && sx > o.plate[0] - 6 && sx < o.plate[2] + 6 && sy > o.plate[1] - 6 && sy < o.plate[3] + 6;
    const hit = (a, loose = 1) => {
      const [ax, ay] = toScreen(a.x, a.y);
      const hgt = tall(a) * view.zoom * depthScale(a.y), half = Math.max(26, hgt * 0.36) * loose;
      return onPlate(a) || sx > ax - half && sx < ax + half && sy > ay - hgt - 26 && sy < ay + nameH + (loose - 1) * 30;
    };
    const figures = [...actors].sort((a, b) => b.y - a.y);
    for (const a of figures) if (hit(a)) return { type: 'actor', ref: a };
    for (const a of figures) if (a.wander && hit(a, 1.7)) return { type: 'actor', ref: a };
    // 点在游走火妖身边的空地上（约一身位内），也当是点它
    const [mx, my] = toMap(sx, sy);
    for (const a of figures) if (a.wander && Math.hypot(mx - a.x, (my - (a.y - tall(a) * 0.4)) * 0.8) < 120) return { type: 'actor', ref: a };
    for (const p of portals) { const [px, py] = toScreen(p.x, p.y); if (onPlate(p) || Math.hypot(sx - px, (sy - py) * 2) < 70 * view.zoom) return { type: 'portal', ref: p }; }
    for (const s of spots) { const [px, py] = toScreen(s.x, s.y); if (Math.hypot(sx - px, (sy - py) * 1.6) < 52 * view.zoom || onPlate(s)) return { type: 'spot', ref: s }; }
    return null;
  }

  function onPointer(e) {
    if (inputLocked || !scene) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const hit = pickAt(sx, sy);
    handlers.onMove?.();
    if (hit?.type === 'actor') { chase(hit.ref, () => handlers.onActor(hit.ref)); return; }
    if (hit?.type === 'portal') { approach(hit.ref.x, hit.ref.y, () => handlers.onPortal(hit.ref), 40); return; }
    if (hit?.type === 'spot') { approach(hit.ref.x, hit.ref.y, () => handlers.onSpot(hit.ref), 60); return; }
    const [mx, my] = toMap(sx, sy);
    release();
    walkTo(mx, my);
  }
  function onHover(e) {
    if (!scene) return;
    const rect = canvas.getBoundingClientRect();
    const hit = inputLocked ? null : pickAt(e.clientX - rect.left, e.clientY - rect.top);
    // 徒弟不能点，指到了只报个名字
    const pal = hit || inputLocked ? null : [...followers].sort((a, b) => b.y - a.y).find((f) => { const [fx, fy] = toScreen(f.x, f.y), H = tall(f) * view.zoom * depthScale(f.y), px = e.clientX - rect.left, py = e.clientY - rect.top; return Math.abs(px - fx) < H * 0.32 && py > fy - H && py < fy + 6; });
    hover = hit?.ref ?? pal ?? null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  }
  const KEY = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
  const onKeyDown = (e) => { const k = KEY[e.key]; if (k && !inputLocked && !e.metaKey && !e.ctrlKey) { keys.add(k); e.preventDefault(); } };
  const onKeyUp = (e) => { const k = KEY[e.key]; if (k) keys.delete(k); };
  const onBlur = () => keys.clear();

  canvas.addEventListener('pointerdown', onPointer);
  canvas.addEventListener('pointermove', onHover);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  const ro = new ResizeObserver(() => { resize(); if (scene) clampCamera(); });
  ro.observe(root);
  resize();

  return {
    enter, setActors, setPortals, setSpots, walkTo, goTo, approach, chase, stop, onScreen,
    send(id, x, y) { const a = person(id); if (a) a.path = nav.path([a.x, a.y], [x, y]); },
    get sceneId() { return scene?.id ?? null; },
    get moving() { return route.length > 0; },
    position: () => [Math.round(hero.x), Math.round(hero.y)],
    actor: (id) => actors.find((a) => a.id === id) ?? null,
    say(id, text, life = 3.2) { bubbles = bubbles.filter((b) => b.id !== id); bubbles.push({ id, text, t: 0, life }); },
    lock(v) { inputLocked = v; if (v) { keys.clear(); hover = null; canvas.style.cursor = 'default'; } },
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(tick); },
    pause() { running = false; cancelAnimationFrame(raf); keys.clear(); },
    // 小地图：底图缩略 + 各色标记
    drawMinimap(target) {
      if (!map || !hero) return;
      const c = target.getContext('2d');
      const w = target.width, hgt = target.height;
      c.drawImage(map.mini, 0, 0, w, hgt);
      c.fillStyle = 'rgba(20,12,6,.18)'; c.fillRect(0, 0, w, hgt);
      const dot = (x, y, color, r = 3.2) => { c.fillStyle = color; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 1; c.beginPath(); c.arc((x / MAP_SIZE[0]) * w, (y / MAP_SIZE[1]) * hgt, r, 0, 6.283); c.fill(); c.stroke(); };
      for (const p of portals) dot(p.x, p.y, p.locked ? '#999' : '#7ef3ff', 3.6);
      for (const s of spots) if (!s.done) dot(s.x, s.y, '#fff0b0', 2.4);
      for (const a of actors) dot(a.x, a.y, a.mark === '!' ? '#ffcc33' : a.kind === 'foe' ? '#ff6b55' : '#ffe66b', a.mark === '!' ? 4.6 : 3);
      const hw = (view.w / view.zoom / MAP_SIZE[0]) * w, hh = (view.h / view.zoom / MAP_SIZE[1]) * hgt;
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1;
      c.strokeRect((view.cx / MAP_SIZE[0]) * w - hw / 2, (view.cy / MAP_SIZE[1]) * hgt - hh / 2, hw, hh);
      dot(hero.x, hero.y, '#7dff6a', 4.2);
    },
    destroy() {
      running = false; cancelAnimationFrame(raf); ro.disconnect();
      window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur);
      canvas.remove();
    },
    // 给验证脚本读的只读画面事实
    probe: () => ({
      scene: scene?.id ?? null, x: hero ? Math.round(hero.x) : null, y: hero ? Math.round(hero.y) : null, moving: route.length > 0, mapReady: !!map,
      // 场上各人此刻在画面里的位置（身体中段），供「点场上的人」定位
      actors: scene ? actors.map((a) => { const [sx, sy] = toScreen(a.x, a.y); return { id: a.id, mark: a.mark ?? null, sx: Math.round(sx), sy: Math.round(sy - tall(a) * view.zoom * 0.45), plate: a.plate?.map(Math.round) ?? null }; }) : [],
      portals: scene ? portals.map((p) => { const [sx, sy] = toScreen(p.x, p.y); return { to: p.to, sx: Math.round(sx), sy: Math.round(sy), plate: p.plate?.map(Math.round) ?? null }; }) : [],
      bubbles: bubbles.map((b) => ({ id: b.id, box: b.box?.map(Math.round) ?? null })),
      spots: scene ? spots.map((s) => { const [sx, sy] = toScreen(s.x, s.y); return { id: s.id, name: s.name, done: s.done, sx: Math.round(sx), sy: Math.round(sy) }; }) : [],
    }),
    screenOf: (x, y) => toScreen(x, y),
  };
}
