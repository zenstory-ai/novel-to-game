// 上屏的字：要人挑、要人买、要人用的每一样都有名字，写出来的后果与规则、数目对得上，一行不长过二十二个字。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

class Node { constructor(tag) { this.tag = tag; this.nodeType = 1; this.style = { setProperty() {} }; this.dataset = {}; } append() {} setAttribute() {} addEventListener() {} }
globalThis.Element = Node;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = { addEventListener() {} };
globalThis.document = { createElement: (t) => new Node(t), createElementNS: (_, t) => new Node(t), createTextNode: () => ({ nodeType: 3 }), addEventListener() {} };

const { CHOICES } = await import('../js/data/choices.js');
const { BRIEF, BRICKS, KNACK } = await import('../js/data/brief.js');
const { SKILLS, STUNTS, FORMS, ITEMS, EQUIPS, TREASURES, FORMATIONS, SHOPS, PARTY, ENEMIES, BATTLES, BUFF_INFO, STORY_SETUP } = await import('../js/data/combat.js');
const { formWords } = await import('../js/battle/signs.js');
const { newCampaign, itemLabel, portalLocked, retryLine } = await import('../js/rules/campaign.js');
const { createHunt } = await import('../js/rules/treasure.js');

const LONG = 22, chars = (t) => [...t].length, han = (t) => /\p{Script=Han}/u.test(t);
const src = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');

test('每一个选项、货、招、特技、变化、药、兵甲、阵型都有名字', () => {
  for (const [key, c] of Object.entries(CHOICES)) for (const o of c.options) assert.ok(han(o.name ?? o.say ?? ''), `${key} 的 ${o.key} 没有名字`);
  for (const [what, all] of Object.entries({ SKILLS, STUNTS, FORMS, ITEMS, EQUIPS, TREASURES, FORMATIONS, PARTY, ENEMIES })) for (const [k, v] of Object.entries(all)) assert.ok(han(v.name ?? ''), `${what}.${k} 没有名字`);
  for (const b of Object.values(BUFF_INFO)) assert.ok(han(b.name ?? ''));
  for (const shop of Object.values(SHOPS)) for (const g of shop.goods) {
    const note = g.equip ? EQUIPS[g.equip].desc : BRIEF[g.item];
    assert.ok((ITEMS[g.item] ?? EQUIPS[g.equip]).name && note && chars(note) <= LONG, `${g.item ?? g.equip} 摆在摊上说不清管什么`);
  }
  for (const k of [...Object.keys(ITEMS).filter((k) => k !== 'truefan'), ...Object.keys(STUNTS), ...Object.keys(FORMS), ...Object.keys(TREASURES)]) assert.ok(BRIEF[k], `${k} 没有那一句`);
});

test('写出来的后果照着数目：兵甲、法宝、阵型一改数，字就得跟着改', () => {
  const NAME = { hp: '气血', atk: '攻击', def: '防御', spd: '速度', mag: '灵力' };
  const says = (text, mods, crit) => {
    for (const [k, v] of Object.entries(mods)) assert.ok(text.includes(`${NAME[k]} +${v}`), `「${text}」漏了 ${NAME[k]} +${v}`);
    if (crit) assert.ok(text.includes(`暴击 +${Math.round(crit * 100)}%`), `「${text}」漏了暴击`);
    assert.equal(text.match(/[+−]\d+/g)?.length ?? 0, Object.keys(mods).length + (crit ? 1 : 0), `「${text}」多写了一样`);
  };
  for (const e of Object.values(EQUIPS)) says(e.desc, e.mods, e.crit);
  const loot = CHOICES.loot.options;
  assert.deepEqual(loot.map((o) => o.key).sort(), Object.values(EQUIPS).filter((e) => e.tier === 3).map((e) => e.key).sort());
  for (const o of loot) { says(o.note, EQUIPS[o.key].mods, EQUIPS[o.key].crit); assert.equal(o.name, EQUIPS[o.key].name); }
  for (const o of CHOICES.treasure.options) assert.equal(o.name, TREASURES[o.key].name);
  for (const text of [BRIEF.dingfengdan, CHOICES.treasure.options.find((o) => o.key === 'dingfengdan').note]) assert.match(text, new RegExp(`速度 \\+${TREASURES.dingfengdan.mods.spd}`));
  assert.ok(TREASURES.dingfengdan.immuneSpdDown);
  assert.equal(TREASURES.bihuojin.resist.火, 0.25);
  for (const text of [BRIEF.bihuojin, CHOICES.treasure.options.find((o) => o.key === 'bihuojin').note]) assert.match(text, /四分之一/);
  for (const f of Object.values(FORMATIONS)) {
    const words = formWords(f.key), m = f.mods, pct = (v) => `${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`;
    for (const [name, v] of [['攻击', m.atk], ['防御', m.def], ['受伤', m.dmgTaken], ['速度', m.spd]]) assert.equal(words.includes(`${name} ${pct(v ?? 1)}`), !!v && v !== 1, `${f.name} 的${name}`);
  }
  assert.equal(ITEMS.jinchuang.val, 0.5); assert.match(BRIEF.jinchuang, /一半/);
  assert.equal(STUNTS.sihai.healPct, 0.2); assert.match(BRIEF.sihai, /两成/);
  assert.equal(STUNTS.luohan.buff.turns, 2); assert.match(BRIEF.luohan, /两回合/);
  assert.deepEqual(Object.values(FORMS).map((f) => f.turns), [3, 3, 3, 3], '变化那一行写着「变三回合」');
});

test('开打前两种架势：注里写的两回合、谁得好处，与规则一样', () => {
  const note = Object.fromEntries(CHOICES.approach.options.map((o) => [o.key, o.note])), { calm, rush } = STORY_SETUP.approach;
  for (const [k, v] of Object.entries({ calm, rush })) { assert.equal(v.buff.turns, 2); assert.match(note[k], /^头两回合/); }
  assert.ok(calm.buff.id === 'dmg_reduce' && !calm.unit && /全队少挨打/.test(note.calm));
  assert.ok(rush.buff.id === 'atk_up' && rush.unit === 'wukong' && /悟空打得重/.test(note.rush));
});

test('此战目标：捆得住才说捆，带不了绳就换一句', () => {
  for (const b of Object.values(BATTLES)) {
    assert.ok(b.goal && chars(b.goal) <= LONG, `${b.id} 没写要做什么`);
    const catchable = b.enemies.some((k) => ENEMIES[k].catchKey);
    if (/捆/.test(b.goal)) { assert.ok(catchable, `${b.id} 里没有捆得住的`); assert.ok(b.goalNoRope && !/捆/.test(b.goalNoRope), `${b.id} 没绳时还叫人捆`); }
    if (b.bounty) assert.equal(/捆/.test(b.goal), b.enemies.some((k) => ENEMIES[k].catchKey), `${b.id} 的目标与捆不捆得住对不上`);
    if (b.winOn) assert.ok(b.winOn.goal && chars(b.winOn.goal) <= LONG);
    if (b.finisher) assert.ok(/变蟭蟟虫/.test(b.finisher.goalOpen) && FORMS.chongzi.name === '蟭蟟虫');
  }
});

test('重击预告写的是眼下这一回合，不许说「下回合」；败后只给一句', () => {
  const said = ['battle/view.js', 'battle/console.js', 'battle/finale.js'].map(src).join('\n');
  assert.match(said, /要重击\$\{/);
  assert.ok(!/['`][^'`\n]*下回合[^'`\n]*重击/.test(said));
  for (const b of Object.values(BATTLES)) for (const fanStage of [0, 1, 2, 3]) {
    const line = retryLine({ battleId: b.id, def: b, fanStage, units: [] });
    assert.ok(chars(line) <= LONG, line);
    assert.equal(line.match(/[。！？]/g)?.length, 1, `${b.id}：${line}`);
  }
  assert.match(retryLine({ battleId: 'niumowang', def: BATTLES.niumowang, fanStage: 1, units: [] }), /还有两扇/);
  assert.match(retryLine({ battleId: 'niumowang', def: BATTLES.niumowang, fanStage: 3, units: [] }), /防御/);
});

test('收过赤焰火妖，绳就用不上了，摊上与背囊里都不再劝人买', () => {
  const c = newCampaign(3);
  assert.ok(!itemLabel(c, 'buyaosheng').spare);
  c.pets.push({ key: 'huobao', active: false });
  assert.ok(itemLabel(c, 'buyaosheng').spare);
});

test('砖面上写的，底下就是：两层每一块都对，写了的样样真有', () => {
  const word = (t) => ({ relic: '残简', vein: '盘根', trap: '妖穴', empty: '空' })[t.kind] ?? (t.element === '土' ? '石匣' : '药'), seen = new Set();
  const { tiles } = createHunt(7, 'sha');
  for (const [layer, all] of Object.entries(tiles)) for (const t of all) {
    assert.ok(BRICKS[layer][t.element].split('或').includes(word(t)), `${layer} 的${t.element}砖写着「${BRICKS[layer][t.element]}」，底下却是${word(t)}`);
    seen.add(`${layer}-${t.element}-${word(t)}`);
  }
  for (const [layer, all] of Object.entries(BRICKS)) for (const [el, line] of Object.entries(all)) for (const w of line.split('或')) assert.ok(seen.has(`${layer}-${el}-${w}`), `${layer} 的${el}砖写了「${w}」，却从没有过`);
  assert.deepEqual(Object.keys(KNACK).sort(), ['bajie', 'sha', 'wukong']);
});

test('走不通的路说得出缺什么；提示与战场、面板上的话一行不过二十二个字', () => {
  const c = newCampaign(5);
  for (const to of ['huokou', 'jilei']) assert.ok(han(portalLocked(c, to) ?? ''), `去 ${to} 的路没说为什么走不通`);
  // 给读屏的 aria-label 与战报（view.js 里不经 word、teach 的那些）可以长；其余写在引号里的话都会上屏
  for (const f of ['battle/console.js', 'battle/view.js', 'battle/finale.js', 'game/hunt.js', 'game/hub.js', 'ui/panels.js', 'ui/teach.js', 'world/hud.js']) {
    const body = src(f).split('\n').filter((l) => f !== 'battle/view.js' || /\b(word|teach)\(/.test(l)).map((l) => l.replace(/(^|\s)\/\/.*$/, '').replace(/'aria-label':\s*(`[^`]*`|'[^']*')/g, '')).join('\n');
    for (const [, a, b] of body.matchAll(/'([^'\n]*)'|`([^`\n]*)`/g)) {
      const t = (a ?? b).replace(/\$\{[^}]*\}/g, '0');
      if (han(t) && !/[$'{}]/.test(t)) assert.ok(chars(t) <= LONG, `${f}：「${t}」太长`);
    }
  }
});
