// 代替文字的那套画：状态小图、穿在身上的样子、招式圆画、长按牌的一句话，规则里有的一样都不能少。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BRIEF } from '../js/data/brief.js';
import { WEAR, EYES, BLADES, POSES } from '../js/data/poses.js';
import { SKILLS, STUNTS, FORMS, ITEMS, BUFF_INFO, FORMATIONS, PARTY, ENEMIES } from '../js/data/combat.js';
import { uiArt, itemArt, skillSheet, skillStyle } from '../js/data/art.js';

// 这些模块一进来就要认指头还是鼠标；节点只要够搭一棵树、数得出图
class Node { constructor(tag) { this.tag = tag; this.nodeType = 1; this.kids = []; this.style = { setProperty() {} }; this.dataset = {}; this.className = ''; } append(...k) { this.kids.push(...k); } setAttribute(k, v) { this[k] = v; } }
globalThis.Element = Node;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.window = { addEventListener() {} };
globalThis.document = { createElement: (t) => new Node(t), createElementNS: (_, t) => new Node(t), createTextNode: (t) => ({ nodeType: 3, text: t }), addEventListener() {} };
const { buffFx, buffRow, wearOf, strength, opPic, aimMark, heft } = await import('../js/battle/signs.js');

const APP = fileURLToPath(new URL('..', import.meta.url));
const has = (rel) => existsSync(`${APP}/${rel}`);
const flat = (n) => [n, ...(n.kids ?? []).flatMap(flat)];
const pics = (n) => flat(n).flatMap((x) => [x.src, x.style?.backgroundImage?.match(/url\("?([^")]+)/)?.[1]]).filter(Boolean);

test('每一种状态都有小图，也都穿得到人身上；最多三样，要紧的在前', () => {
  for (const id of Object.keys(BUFF_INFO)) {
    for (const src of pics(buffFx(id))) assert.ok(has(src), `${id} 的小图 ${src}`);
    assert.ok(pics(buffFx(id)).length, `${id} 没有小图`);
    if (id !== 'ke_shield') assert.deepEqual(wearOf([{ id, turns: 3 }]).shown, [id], `${id} 看不出来`); // 龟甲只在龟将身上，壳已画在人身上
  }
  const many = ['spd_up', 'regen', 'def_up', 'dmg_reduce', 'stun', 'hit_up'].map((id) => ({ id, turns: 3 }));
  assert.deepEqual(wearOf(many).shown, ['stun', 'dmg_reduce', 'def_up']);
  assert.equal(buffRow(many).length, many.length, '长按牌上一样不少');
  assert.ok(strength(3) > strength(2) && strength(2) > strength(1), '快散的看得出淡下去');
  for (const [id, cell] of Object.entries(WEAR.cells)) assert.ok(cell.k > 0 && cell.cell >= 0, id);
  // 狂暴叠得越多兵器越红；叠层在长按牌上带个数
  const rage = (n) => Array.from({ length: n }, () => ({ id: 'enrage', turns: 3 }));
  assert.ok(wearOf(rage(3)).blade.a > wearOf(rage(1)).blade.a);
  assert.ok(flat(buffRow(rage(3))[0]).some((x) => x.text === '3'));
  assert.ok(wearOf([{ id: 'atk_down', turns: 3 }]).blade.a < 0, '攻击降低是发乌，不是发亮');
});

test('每一招、每一件、每一形都有画，长按有一句不过十个字的话', () => {
  const say = (k) => { assert.ok(BRIEF[k], `${k} 没有一句话`); assert.ok([...BRIEF[k].matchAll(/\p{Script=Han}/gu)].length <= 10, `${k} 太长：${BRIEF[k]}`); };
  const ours = [...Object.values(PARTY).flatMap((u) => Object.values(u.skills).flat()), ...Object.values(FORMS).flatMap((f) => f.skills)]; // 只有自己人的招要挑
  assert.ok(ours.length > 20 && ours.every((k) => SKILLS[k]));
  for (const k of [...ours, ...Object.keys(STUNTS)]) { say(k); assert.ok(has(skillSheet(k)), `${k} 没有画`); assert.ok(skillStyle(k).backgroundImage); assert.ok(pics(opPic('skill', k)).every(has)); }
  for (const k of [...Object.keys(FORMS), ...Object.keys(FORMATIONS)]) say(k);
  for (const k of Object.keys(ITEMS)) { if (k === 'truefan') [1, 2, 3].forEach((n) => say(`truefan${n}`)); else say(k); assert.ok(has(itemArt(k)), k); }
  for (const k of Object.keys(FORMS)) assert.ok(pics(opPic('form', k)).every(has), k);
  for (const u of Object.values(PARTY)) assert.ok(pics(opPic('attack', '', u.key ?? u.art)).every(has));
  assert.ok(flat(aimMark('enemies')).length > flat(aimMark('enemy')).length, '打一排与打一个看得出来');
  assert.ok(flat(heft(1.8)).length > flat(heft(1)).length, '重招多几道笔痕');
});

test('得胜、喘息的姿势与战斗里的小画都在；兵器与眼睛各有落处', () => {
  for (const [art, pose] of [['wukong', 'cheer'], ['bajie', 'cheer'], ['sha', 'cheer'], ['luosha', 'weary']]) assert.ok(has(POSES[art][pose].src), `${art} ${pose}`);
  for (const k of ['bug', 'crack', 'eye', 'hand', 'spirit', 'stun', 'fan-1', 'fan-2', 'fan-3']) assert.ok(has(uiArt(k)), k);
  assert.ok(has(WEAR.src));
  for (const u of [...Object.values(PARTY), ...Object.values(ENEMIES)]) assert.ok(EYES[u.art], `${u.art} 的眼睛在哪`);
  for (const [k, v] of Object.entries(BLADES)) for (const b of v) assert.equal(b.length, 4, k);
});
