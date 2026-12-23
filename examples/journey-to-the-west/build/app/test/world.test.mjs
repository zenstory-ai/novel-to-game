// 场景与素材回归：四张图处处走得到，文案里引用的人物与图片都在。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCENES, LANDMARKS, WALK_ART, WALK_SHEETS, MAP_SIZE, MAP_PX_PER_UNIT, BARKS, BARKS_AFTER } from '../js/data/maps.js';
import { createNav, pathLength } from '../js/rules/nav.js';
import { readMs, holdFor, pace } from '../js/core/dom.js';
import { createHunt, haulText } from '../js/rules/treasure.js';
import { createBattle } from '../js/rules/battle.js';
import { STORY, SPEAKERS, CHOICES, CHAPTERS, LEDGER, endingScene } from '../js/data/story.js';
import { BRIEF } from '../js/data/brief.js';
import { retryTip } from '../js/rules/campaign.js';
import { PARTY, ENEMIES, FORMS, ITEMS, EQUIPS, TREASURES, BATTLES, SKILLS, STUNTS, BUFF_INFO } from '../js/data/combat.js';
import { LAYERS, PATCHES, LIGHT, MOTION, COVER_CELL, layerArt, patchesFor, covers, hiddenShare } from '../js/world/scenery.js';
import { lightTable, lightAt, lightStep, tintOf, LIGHT_CELL } from '../js/world/light.js';
import { restSpots, placeBox, clearOf, apart } from '../js/world/layout.js';
import { FACES, unitArt, walkArt, walkSheet, itemArt, bgArt, mapArt, uiArt, treasureArt, ELEMENT_ICON, REVISED, placeArt } from '../js/data/art.js';
import { POSES } from '../js/data/poses.js';

const APP = fileURLToPath(new URL('..', import.meta.url));
const has = (rel) => existsSync(`${APP}/${rel}`);

test('四张图：从出生点走得到每个人、每个阵、每处支路与每个明雷点', () => {
  for (const scene of Object.values(SCENES)) {
    const nav = createNav(scene, MAP_SIZE);
    const start = nav.nearest(...scene.spawn);
    assert.ok(nav.walkable(...start), `${scene.id} 出生点`);
    const targets = [
      ...Object.entries(scene.npcs).flatMap(([id, n]) => [n.at, n.shade].filter(Boolean).map((at) => [`人物 ${id}`, at])),
      ...Object.entries(scene.portals).map(([id, p]) => [`传送阵 ${id}`, p.at]),
      ...Object.entries(scene.landmarks ?? {}).map(([id, l]) => [`支路 ${id}`, l.at]),
      ...Object.entries(scene.arrivals).map(([id, a]) => [`落脚点 ${id}`, a]),
      ...(scene.demonSpawns ?? []).map((p, i) => [`明雷 ${i}`, p]),
    ];
    for (const [name, at] of targets) {
      const goal = nav.nearest(...at);
      assert.ok(Math.hypot(goal[0] - at[0], goal[1] - at[1]) < 130, `${scene.id} ${name} 离可走处太远`);
      const path = nav.path(start, at);
      assert.ok(path.length > 0 || Math.hypot(start[0] - goal[0], start[1] - goal[1]) < 30, `${scene.id} ${name} 走不到`);
      let prev = start;
      for (const p of path) {
        const steps = Math.ceil(Math.hypot(p[0] - prev[0], p[1] - prev[1]) / 10);
        for (let i = 1; i <= steps; i += 1) {
          const x = prev[0] + ((p[0] - prev[0]) * i) / steps, y = prev[1] + ((p[1] - prev[1]) * i) / steps;
          const [cx, cy] = [Math.floor(x / nav.cell), Math.floor(y / nav.cell)];
          assert.equal(nav.grid[cy * nav.cols + cx], 1, `${scene.id} 去${name}的路穿过了走不得的地方 (${Math.round(x)},${Math.round(y)})`);
        }
        prev = p;
      }
      assert.ok(pathLength(start, path) < 6000);
    }
  }
});

test('走不得的地方点上去，会落到最近的可走处；方向键贴墙时沿边滑动而不穿墙', () => {
  const nav = createNav(SCENES.village, MAP_SIZE);
  const [bx0, by0, bx1, by1] = SCENES.village.blocks[0];
  const inside = [(bx0 + bx1) / 2, (by0 + by1) / 2];
  assert.equal(nav.walkable(...inside), false);
  const near = nav.nearest(...inside);
  assert.equal(nav.walkable(...near), true);
  const [x, y] = nav.nearest(...SCENES.village.spawn);
  const moved = nav.slide(x, y, 6, 0);
  assert.equal(nav.walkable(...moved), true);
  assert.deepEqual(nav.slide(...near, inside[0] - near[0], inside[1] - near[1]).length, 2);
});

test('每处支路去处都落在自己那张图上：有话的有重访的说法，二选一的两样都有图，只演的不留话', () => {
  for (const [id, def] of Object.entries(LANDMARKS)) {
    assert.ok(SCENES[def.scene].landmarks[id], `${id} 不在 ${def.scene}`);
    assert.ok(def.options.length >= 1);
    if (def.show) { assert.ok(!def.intro && !def.revisit, `${id} 只看画面，不该再有字`); continue; }
    if (def.intro) { assert.ok(def.revisit); for (const o of def.options) assert.ok(o.result); continue; }
    assert.equal(def.options.length, 2, `${id} 该是二选一`);
    for (const o of def.options) {
      const [item] = Object.keys(o.reward.items ?? {});
      assert.ok(item ? has(itemArt(item)) : o.reward.money > 0 && has(uiArt('coin')), `${id} 的 ${o.key} 没有图可摆`);
      assert.ok(o.label && [...o.label].length <= 6, `${id} 的 ${o.key} 要有一个短名给长按与读屏`);
    }
  }
});

test('走路时的图都在：四处地方的圆画、三门营生的招牌、图标与装备栏的画', () => {
  for (const id of Object.keys(SCENES)) assert.ok(has(placeArt(id)), `缺 ${id} 的圆画`);
  for (const k of ['bag', 'hero', 'pet', 'settings', 'coin', 'hand', 'eye', 'crack', 'stun', 'spirit', 'bug']) assert.ok(has(uiArt(k)), `界面图标 ${k}`);
  assert.ok(has('assets/bg/hunt-ways.webp'), '残图去留的两处去路');
  // 换地图就报一次地名，地名得短
  for (const s of Object.values(SCENES)) for (const p of Object.values(s.portals)) assert.ok([...p.label].length <= 5, p.label);
});

test('对白里的说话人都登记过，立绘与头像取景都在', () => {
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      if ('text' in node && node.who != null) assert.ok(SPEAKERS[node.who], `未登记的说话人 ${node.who}`);
      Object.values(node).forEach(walk);
    }
    return null;
  };
  walk(STORY);
  for (const sp of Object.values(SPEAKERS)) { assert.ok(has(unitArt(sp.art)), `缺立绘 ${sp.art}`); assert.ok(FACES[sp.art], `缺头像取景 ${sp.art}`); }
  for (const id of Object.keys(BARKS)) assert.ok(Object.values(SCENES).some((s) => s.npcs[id]), `闲话的人 ${id} 不在任何场景`);
});

test('运行时会读的图片与音频都在包里', () => {
  for (const def of [...Object.values(PARTY), ...Object.values(ENEMIES)]) { assert.ok(has(unitArt(def.art)), `单位立绘 ${def.art}`); assert.ok(FACES[def.art], `头像取景 ${def.art}`); }
  for (const f of Object.values(FORMS)) assert.ok(has(unitArt(f.art)), `形态立绘 ${f.art}`);
  for (const k of ['crab', 'nezha', 'lingji']) assert.ok(has(unitArt(k)));
  for (const k of [...Object.keys(ITEMS), ...Object.keys(EQUIPS)]) assert.ok(has(itemArt(k)), `物品图 ${k}`);
  for (const t of Object.values(TREASURES)) assert.ok(has(treasureArt(t.art)));
  for (const b of Object.values(BATTLES)) assert.ok(has(bgArt(b.bg)), `战场 ${b.bg}`);
  for (const k of ['title', 'bibotan', 'huoyan', 'huoyan-rain', 'ending', 'cuiyun']) assert.ok(has(bgArt(k)), `底景 ${k}`);
  for (const scene of Object.values(SCENES)) {
    assert.ok(has(mapArt(scene.id)), `绘景 ${scene.id}`);
    for (const n of Object.values(scene.npcs)) { assert.ok(has(walkArt(n.art)), `行走图 ${n.art}`); assert.ok(WALK_ART[n.art]); }
  }
  for (const k of ['wukong', 'tang', 'bajie', 'sha', 'mob_fire1', 'mob_fire2']) assert.ok(has(walkArt(k)));
  for (const k of Object.keys(WALK_SHEETS)) for (const d of ['front', 'back']) assert.ok(has(walkSheet(k, d)), `行走图集 ${k}_${d}`);
  for (const k of ['attack', 'spell', 'defend', 'bag', 'special', 'hero', 'pet', 'quest', 'formation', 'settings', 'coin', 'vitality', 'speed', 'armor', ...Object.values(ELEMENT_ICON)]) assert.ok(has(uiArt(k)), `界面图标 ${k}`);
  for (const k of ['title', 'overworld', 'battle', 'boss', 'ending']) assert.ok(has(`assets/audio/bgm/${k}.mp3`));
  for (const k of ['click', 'hit', 'crit', 'ke', 'heal', 'fan1', 'fan2', 'fan3', 'transform', 'telegraph', 'heavy', 'victory', 'defeat', 'levelup', 'quest', 'portal', 'step', 'coin', 'encounter', 'firefx', 'waterfx', 'skill', 'thud']) assert.ok(has(`assets/audio/sfx/${k}.mp3`), `音效 ${k}`);
});

test('上屏文案不带策划词、内部键名与提前的剧透', () => {
  const texts = [];
  const collect = (node) => {
    if (typeof node === 'string') texts.push(node);
    else if (Array.isArray(node)) node.forEach(collect);
    else if (node && typeof node === 'object') Object.values(node).forEach(collect);
  };
  collect([STORY, CHOICES, CHAPTERS, BRIEF, LANDMARKS, BARKS, BARKS_AFTER, LEDGER]);
  for (const t of Object.values({ ...SKILLS, ...STUNTS })) if (t.desc) texts.push(t.name, t.desc);
  for (const t of [...Object.values(ITEMS), ...Object.values(EQUIPS), ...Object.values(TREASURES), ...Object.values(FORMS)]) texts.push(t.name, t.desc);
  for (const b of Object.values(BATTLES)) { texts.push(b.name, b.goal); if (b.retryHint) texts.push(b.retryHint); if (b.field) texts.push(b.field.name, b.field.short, b.field.desc); }
  for (const b of Object.values(BUFF_INFO)) texts.push(b.name);
  const banned = /物理|单体|群体|输出|增益|减益|buff|debuff|AOE|DPS|BOSS|好感|数值|undefined|NaN|\bnull\b|TODO|作为一名|请注意/i;
  for (const t of texts) assert.ok(!banned.test(t), `文案里有不该上屏的词：${t}`);
  assert.equal(ITEMS.fakefan.name, '芭蕉扇');
  assert.ok(!/假|伪/.test(ITEMS.fakefan.desc), '没识破前不能在说明里点破假扇');
  const early = [...STORY.prologue, ...STORY.tudi, ...STORY.luoshaPre1, ...STORY.gotFan].map((l) => l.text).join('');
  assert.ok(!/假扇|假的/.test(early), '拿到扇子之前的对白不该提假扇');
});

test('火的来历不提前漏：求赦之前的闲话、对白、去处、妖名与封妖令都不提炉砖来历，说出口只在赦他那一支', () => {
  const flat = (node) => (typeof node === 'string' ? [node] : node && typeof node === 'object' ? Object.values(node).flatMap(flat) : []);
  const leak = /八卦炉|丹炉|炉砖|旧炉|兜率|老君|守炉|看炉|道人/;
  const { guilt, ...rest } = STORY;
  const early = [rest, BARKS, LANDMARKS, Object.values(SCENES).map((s) => [s.landmarks, Object.values(s.npcs).map((n) => [n.name, n.title])]),
    Object.values(ENEMIES).map((e) => e.name), Object.values(BATTLES).map((b) => b.name),
    // 举棒之后紧接着就掘残图：地块名也不能说破
    Object.values(createHunt(1, 'wukong').tiles).flat().map((t) => t.name)].flatMap(flat);
  for (const t of early) assert.ok(!leak.test(t), `求赦之前漏了火的来历：${t}`);
  assert.match(flat(guilt.pardon).join(''), /大圣放的/);
  assert.ok(!leak.test(flat(guilt.press).join('')));
  assert.ok(STORY.guiltAsk.at(-1).text.includes('赦小神之罪'));
  assert.ok(STORY.fanWhere[0].text.includes('摩云洞'), '两条路都给出真扇下落');
  // 真相落地要停一拍：悟空的动作收在他那一支末尾，两支各有各的接话人
  assert.equal(guilt.pardon.at(-1).who, null);
  assert.notEqual(STORY.huntLead.pardon[0].who, STORY.huntLead.press[0].who);
  for (const l of [STORY.guiltAsk.at(-1), ...guilt.pardon, ...guilt.press]) if (l.who === 'tudi') assert.equal(l.pose, 'bow', `伏地说的话不配站着的立绘：${l.text}`);
});

test('悟空不拿百姓说教，也不演悔过；结局八句，还扇时罗刹女先谢后问', () => {
  const said = [];
  const walk = (n) => { if (Array.isArray(n)) n.forEach(walk); else if (n && typeof n === 'object') { if (/^wukong/.test(n.who ?? '')) said.push(n.text); Object.values(n).forEach(walk); } };
  walk(STORY);
  for (const t of said) assert.ok(!/百姓|生民|庄稼|赎罪|悔|对不住|俺错了/.test(t), t);
  assert.equal(STORY.ending.length, 8);
  const back = STORY.ending.at(-2).text;
  assert.ok(back.indexOf('谢') > 0 && back.indexOf('谢') < back.indexOf('他几时来'));
  assert.match(STORY.ending.find((l) => l.roots).roots.text, /四十九扇/);
});

test('结局图文一致：字幕写火已退、灰烬被吹走、落雨时，画面不能还是满山烈火；每层地景都有图', () => {
  const scenes = STORY.ending.map((_, i) => endingScene(i));
  STORY.ending.forEach((line, i) => {
    if (/退去|灰烬|落雨|无火|雨后/.test(line.text)) assert.notEqual(scenes[i], 'fire', `第 ${i + 1} 句「${line.text.slice(0, 12)}…」画面仍是烈火`);
    if (/灰烬/.test(line.text)) assert.equal(scenes[i], 'wind', '灰烬被风卷走那一句要看得见风吹开的西路');
    if (/落雨|雨脚/.test(line.text)) assert.equal(scenes[i], 'rain');
  });
  assert.deepEqual(scenes.slice(-2), ['farewell', 'west'], '还扇与西行各一张图');
  const first = STORY.ending.findIndex((l) => l.fan === 1);
  assert.equal(scenes[first], 'ash', '一扇息火那一句就换成火灭后的灰烬地景');
  for (const key of ['huoyan', 'huoyan-ash', 'huoyan-rain', 'ending', 'ending-west']) assert.ok(has(bgArt(key)), `结局底景 ${key}`);
});

test('交扇与试扇的话对得上画面：骗扇时罗刹女不持剑，真扇先递还再借出，试扇小字不提前说穿', () => {
  const home = [...STORY.trickFan, ...Object.values(STORY.vow).flat()].filter((l) => /^luosha/.test(l.who ?? ''));
  assert.ok(home.length && home.every((l) => l.who === 'luoshaHome'));
  assert.match(STORY.ending[0].text, /递还罗刹女/);
  assert.ok(!/假|伪|有异|\d/.test(CHOICES.fanTrial.options.map((o) => o.note).join('')));
  for (const c of Object.values(CHOICES)) if (c.figure) assert.ok(SPEAKERS[c.figure.who]);
});

test('蓄力与接力的文案和结算一致：不再写「八戒与土地从侧翼杀到」，被盯上时盾牌说得出护着人', () => {
  assert.ok(!/八戒与土地从侧翼杀到/.test(STORY.phase2.map((l) => l.text).join('')));
  assert.match(STORY.phase2.map((l) => l.text).join(''), /土地/);
  assert.match(BRIEF.defend, /减伤.*保护/);
  assert.match(BATTLES.niumowang.retryHint, /锁定/);
});

test('字的停留：横幅与提示按字数给足阅读时间（约每秒 6–7 字），玩家开「演出加速」也不缩短', () => {
  const sub = '现了原形，五行转土——克它的是木';
  assert.ok(readMs(`白牛真身${sub}`) >= ((4 + sub.length) / 7) * 1000);
  const saved = { base: pace.base, speed: pace.speed };
  pace.base = 1; pace.speed = 2;
  assert.ok(holdFor(1200, `白牛真身${sub}`) >= readMs(`白牛真身${sub}`), '加速 ×2 不压缩阅读时间');
  pace.base = saved.base; pace.speed = saved.speed;
});

test('小处文案：残图所得没东西才写「无」；同名敌人用短名加甲乙，窄屏名牌放得下', () => {
  assert.equal(haulText({}, 2), '残简 2');
  assert.equal(haulText({}, 0), '无');
  assert.match(haulText({ jinchuang: 1 }, 1), /^金疮药 ×1、残简 1$/);
  for (const id of Object.keys(BATTLES)) {
    const st = createBattle({ battleId: id, party: [{ key: 'wukong', level: 3 }], formation: 'tiangang', items: {}, seed: 1 });
    for (const u of st.units.filter((x) => x.side === 'enemy')) assert.ok([...u.name].length <= 6, `${id} 的「${u.name}」太长，窄屏名牌会被截断`);
  }
});

test('前景层：每块都有图，接地线落在图里，遮挡格与像素框对得上', () => {
  for (const id of Object.keys(SCENES)) {
    assert.ok(LAYERS[id]?.length, `${id} 没有前景层`);
    assert.equal(new Set(LAYERS[id].map((l) => l.id)).size, LAYERS[id].length);
    for (const l of LAYERS[id]) {
      assert.ok(has(layerArt(id, l.id)), `缺前景 ${id} ${l.id}`);
      const [x, y, w, h] = l.px.map((v) => v / MAP_PX_PER_UNIT);
      assert.ok(x >= 0 && y >= 0 && x + w <= MAP_SIZE[0] + 1 && y + h <= MAP_SIZE[1] + 1, `${id} ${l.id} 出了图`);
      assert.ok(l.base > 0 && l.base < MAP_SIZE[1] && l.base > y && l.base <= y + h + 1, `${id} ${l.id} 的接地线不在自己身上`);
      assert.equal(l.cover.at[0], Math.floor(x / COVER_CELL)); assert.equal(l.cover.at[1], Math.floor(y / COVER_CELL));
      assert.ok(l.cover.rows.length * COVER_CELL >= h - COVER_CELL && l.cover.rows.some((r) => r.includes('1')));
    }
    for (const p of PATCHES[id]) assert.ok(has(layerArt(id, p.id)), `缺修补 ${id} ${p.id}`);
    const m = MOTION[id];
    if (m.flow || m.glow?.length) assert.ok(has(layerArt(id, 'flow')), `缺水火蒙版 ${id}`);
    for (const f of m.flags ?? []) assert.ok(has(layerArt(id, f.id)));
    for (const box of [...(m.flow ?? []).map((f) => f.box), ...(m.glow ?? [])]) assert.ok(box[0] >= 0 && box[1] >= 0 && box[2] <= MAP_SIZE[0] && box[3] <= MAP_SIZE[1] && box[2] > box[0] && box[3] > box[1]);
    assert.ok(LIGHT[id].sun[0] > 0, '四张图的日头都在左上，人影往右');
  }
});

test('前景层后面真的走得到人；出生点、落脚点、人物、阵、去处与明雷点都没有被挡住', () => {
  for (const scene of Object.values(SCENES)) {
    const nav = createNav(scene, MAP_SIZE), layers = LAYERS[scene.id];
    for (const l of layers) {
      const [x, y, w] = l.px.map((v) => v / MAP_PX_PER_UNIT);
      const touches = (px, py) => { for (let dx = -30; dx <= 30; dx += 10) for (let dy = 0; dy < 97; dy += 10) if (covers(l, px + dx, py - dy)) return true; return false; };
      let behind = 0;
      for (let py = y; py < l.base; py += 10) for (let px = x - 30; px < x + w + 30; px += 10) if (nav.walkable(px, py) && touches(px, py)) behind += 1;
      assert.ok(behind > 0, `${scene.id} ${l.id} 后面没人走得到，留着没用`);
    }
    const spots = [['出生点', scene.spawn], ...Object.entries(scene.arrivals), ...Object.entries(scene.npcs).flatMap(([id, n]) => [[id, n.at], [id, n.shade]]), ...Object.entries(scene.portals).map(([id, p]) => [id, p.at]), ...Object.entries(scene.landmarks).map(([id, p]) => [id, p.at]), ...(scene.demonSpawns ?? []).map((p, i) => [`明雷 ${i}`, p])];
    for (const [name, at] of spots) if (at) {
      const [x, y] = nav.nearest(...at);
      assert.ok(hiddenShare(layers, x, y, 97) < 0.35, `${scene.id} ${name} 站在前景后面，看不见`);
    }
  }
});

test('遮挡按接地线分前后：站在树后被挡，站到树前不挡', () => {
  const tree = LAYERS.village.find((l) => l.id === 'tree_road');
  assert.ok(covers(tree, 1370, 1060));
  assert.ok(hiddenShare([tree], 1360, 1090, 97) > 0.8);
  assert.equal(hiddenShare([tree], 1360, tree.base + 4, 97), 0);
  const nav = createNav(SCENES.village, MAP_SIZE);
  assert.ok(nav.walkable(1340, 1060), '树冠后面走得过去'); assert.ok(!nav.walkable(1370, 1215), '树根走不进去');
});

test('光表：暗处判暗、火边判暖，档位在交界处不来回跳', () => {
  const cols = 20, rows = 10, data = new Uint8ClampedArray(cols * 2 * rows * 2 * 4);
  for (let y = 0; y < rows * 2; y += 1) for (let x = 0; x < cols * 2; x += 1) {
    const i = (y * cols * 2 + x) * 4, c = x < 14 ? [90, 75, 60] : x > 34 ? [230, 80, 20] : [180, 150, 120];
    data.set([...c, 255], i);
  }
  const t = lightTable(data, cols, rows, { hot: true, open: (cx) => cx < 17 }), mid = rows * LIGHT_CELL * 0.5;
  const dark = lightAt(t, 60, mid), day = { shade: 0.99, warm: 0 }, hot = lightAt(t, 350, mid);
  assert.ok(dark.shade < 0.7 && hot.shade > 0.95 && hot.warm > 0.5 && dark.warm < 0.05);
  const a = lightStep(day), b = lightStep(dark);
  assert.ok(tintOf(t.tone, b).mul[1] < tintOf(t.tone, a).mul[1]);
  assert.equal(lightStep({ shade: 0.92, warm: 0 }, a), a, '略暗一点还留在原档');
  assert.notEqual(lightStep({ shade: 0.8, warm: 0 }, a).key, a.key);
});

test('徒弟站定各占一处不叠身子；名字让开脸与卡片；压在卡片下的人靠镜头让出来', () => {
  for (const scene of Object.values(SCENES)) {
    const nav = createNav(scene, MAP_SIZE), [x, y] = nav.nearest(...scene.spawn), seated = [{ x, y }];
    for (let i = 0; i < 3; i += 1) { const p = restSpots({ x, y }, i, seated, { open: nav.walkable }); assert.ok(p, `${scene.id} 第 ${i + 1} 个徒弟没处站`); seated.push({ x: p[0], y: p[1] }); }
    seated.forEach((a, i) => seated.slice(i + 1).forEach((b) => assert.ok(apart(a.x, a.y, b.x, b.y))));
  }
  const view = { w: 390, h: 844 }, face = [80, 100, 120, 130];
  const got = placeBox([[100, 104], [180, 104]], 60, 20, [face], view);
  assert.equal(got.index, 1); assert.ok(got.box[0] >= face[2]);
  assert.equal(placeBox([[10, 10]], 60, 20, [], view).box[0], 6, '贴边时收回画面里');
  const card = [1184, 102, 1428, 220];
  assert.deepEqual(clearOf([[1260, 180, 1330, 340]], [card], () => true), [0, 40]);
  assert.deepEqual(clearOf([[1260, 180, 1330, 340]], [card], (dx) => dx !== 0), [-146, 0]);
  assert.deepEqual(clearOf([[600, 300, 660, 400]], [card], () => true), [0, 0]);
});

test('直扇火口烧掉的两处棚画在地图上；没那么扇就还是好的', () => {
  const ids = (facts) => patchesFor('village', facts).map((p) => p.id);
  assert.deepEqual(ids([]).filter((id) => id.startsWith('shed')), []);
  assert.equal(ids(['burnt']).filter((id) => id.startsWith('shed')).length, 2);
  for (const id of ids(['burnt'])) assert.ok(existsSync(new URL(`../${layerArt('village', id)}`, import.meta.url)), id);
});

test('败北的提点照这一场打成的样子写：扇子扇完了不再劝人扇，没见过白牛不提它', () => {
  const state = (fanStage, keys = []) => ({ battleId: 'niumowang', def: BATTLES.niumowang, fanStage, units: keys.map((key) => ({ side: 'enemy', key })) });
  assert.match(retryTip(state(0)), /真扇还有三扇没扇/);
  assert.match(retryTip(state(2)), /还有一扇/);
  const spent = retryTip(state(3, ['whitebull']));
  assert.ok(!/没扇/.test(spent));
  assert.match(spent, /木克白牛/);
  assert.ok(!/白牛/.test(retryTip(state(1))));
});

test('换过画面的图只剩带版次的新文件名：登记的都在包里，旧名不留', () => {
  for (const [name, v] of Object.entries(REVISED)) {
    const [dir, key] = name.split('/'), left = readdirSync(`${APP}/assets/${dir}`).map((f) => f.replace(/\.\w+$/, '')).filter((f) => f.replace(/-v\d+$/, '') === key);
    assert.deepEqual(left, [`${key}-v${v}`], name);
  }
  assert.equal(POSES.bajie.idle.src, unitArt('bajie'));
});
