// 台词与演出的约定：话都由场上的人自己说，短到一眼读完；谁摆什么姿势，都有那张图；结局先谢后问。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORY, SPEAKERS, CHOICES, CHAPTERS, ENDING, OFFERING } from '../js/data/story.js';
import { POSES, FACING } from '../js/data/poses.js';
import { STAGES } from '../js/data/stages.js';
import { bgArt, unitArt } from '../js/data/art.js';

const APP = fileURLToPath(new URL('..', import.meta.url));
const has = (rel) => existsSync(`${APP}/${rel}`);
const source = (f) => readFileSync(`${APP}/js/game/${f}.js`, 'utf8');
const talks = [];
const collect = (x, path) => { if (Array.isArray(x) && x[0]?.text) talks.push([path, x]); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) collect(v, path ? `${path}.${k}` : k); };
collect(STORY, '');
const chars = (s) => [...s.replace(/\s/g, '')].length;

test('没有旁白：每句话都有说话的人；一泡至多两行，一段至多四泡，其中要点的至多两泡', () => {
  assert.ok(talks.length >= 20);
  for (const [path, lines] of talks) {
    for (const l of lines) {
      assert.ok(SPEAKERS[l.who]?.name, `${path} 有一句没人认领：${l.text}`);
      assert.ok(chars(l.text) <= 28, `${path} 一泡 ${chars(l.text)} 字：${l.text}`);
      assert.ok(!/^（|）$/.test(l.text), `${path} 不许拿括号写动作`);
    }
    assert.ok(lines.length <= 4 && lines.filter((l) => l.wait).length <= 2, `${path} 一口气太长`);
  }
  // 支线（买糕、毫毛、供簿、封妖）另算；满十环那一句难得一见，不计
  const side = (path) => /^(cake|hairCall|bounty)\b/.test(path), sum = (list) => list.flatMap(([, ls]) => ls).reduce((n, l) => n + chars(l.text), 0);
  assert.ok(sum(talks.filter(([p]) => !side(p))) <= 438, '主线台词连两条路都算上，不过四百三十八字');
  assert.ok(sum(talks.filter(([p]) => side(p) && p !== 'bounty.roundDone')) + chars(OFFERING.title) <= 55, '支线不过五十五字');
  for (const c of Object.values(CHAPTERS)) assert.ok(chars(c.title) <= 4, c.title);
});

test('场上的抉择：除了要说出口的话，每一样都有名字、有读屏的说法；要加一行注的，注得短', () => {
  for (const [key, c] of Object.entries(CHOICES)) {
    assert.deepEqual(Object.keys(c), ['options'], `${key} 不出题面`);
    assert.ok(c.options.length >= 2, key);
    for (const o of c.options) {
      assert.ok(o.say || (o.name && o.label), `${key} 的 ${o.key}：没有名字，或读屏听不到`);
      if ('note' in o) assert.ok(!o.say && o.note && chars(o.note) <= 22, `${key} 的 ${o.key}：注太长或没处写`);
    }
    if (key !== 'vow') assert.ok(!c.options.some((o) => o.say), `${key} 该用画来选`);
  }
  assert.equal(CHOICES.vow.options.filter((o) => o.say).length, 2, '伸手去拿扇子那一样没有话');
});

test('幕里每个人要换的姿势都有图，也说得清原图朝哪边；底景与舞台都登记过', () => {
  let cast = 0;
  for (const f of ['story', 'pond', 'gate', 'firemouth', 'cliff']) {
    for (const [, art, rest] of source(f).matchAll(/\{ id: '\w+', art: '(\w+)'([^\n]*)\}/g)) {
      cast += 1;
      assert.ok(has(unitArt(art)), `${f}：缺立绘 ${art}`);
      const named = [...rest.matchAll(/poses?: (\[[^\]]*\]|[^,}]+)/g)].flatMap(([, v]) => [...v.matchAll(/'(\w+)'/g)].map((m) => m[1]));
      for (const p of named) if (p !== 'idle') { assert.ok(POSES[art]?.[p]?.src, `${f}：${art} 没有「${p}」这一姿`); assert.ok(has(POSES[art][p].src), POSES[art][p].src); }
    }
    for (const [, bg] of source(f).matchAll(/(?:openAct|stageAct)\((?:game\.stage, |host, )?'(\w+)'/g)) { assert.ok(STAGES[bg], `${bg} 没有登记舞台`); assert.ok(has(bgArt(bg)), bg); }
  }
  assert.ok(cast >= 25, `${cast}`);
  for (const k of Object.keys(FACING)) assert.ok(POSES[k], k);
});

test('近处的几幅画都在包里', () => {
  for (const k of ['grip-hold', 'grip-strain', 'grip-free', 'footprint', 'foot', 'furnace', 'furnace-kick', 'furnace-pot', 'furnace-bricks', 'furnace-keeper', 'furnace-sleeve', 'ledger-paper', 'ledger-ink', 'offering', 'offering-burnt', 'offering-sheep', 'palm', 'palm-hair', 'scroll', 'scroll-rod', 'scroll-cells', 'family', 'family-gap', 'lotus']) assert.ok(has(`assets/story/${k}.webp`), k);
});

test('骗扇：当面许了诺，她不再追问；安抚与不答，她都要问一句衣甲上的水', () => {
  assert.match(STORY.vow.promise[0].text, /早去早回/);
  assert.deepEqual(STORY.vow.comfort, STORY.vow.silent);
  assert.match(STORY.vow.silent[0].text, /水/);
  assert.match(CHOICES.vow.options.find((o) => o.key === 'promise').say, /接他回来见你/);
  assert.match(STORY.surrenderPromise[0].text, /接他回来见你/, '收场时她回头问的就是那一句');
});

test('结局的次序：她推回扇子、三扇、火根又冒、连扇、还扇；先拜谢，再开口问；末了西行', () => {
  const steps = ENDING.map((e) => e.step), at = (k) => { assert.ok(steps.includes(k), k); return steps.indexOf(k); };
  const order = ['return', 'refuse', 'fan1', 'fan2', 'fan3', 'roots', 'fans', 'giveback', 'bow', 'ask', 'west'];
  assert.deepEqual(steps, order);
  assert.ok(at('bow') < at('ask'), '先谢后问');
  assert.match(STORY.ending.ask[0].text, /他几时来/);
  assert.ok(STORY.ending.ask[0].wait && STORY.ending.refuse[0].wait, '这两句要等玩家点');
  assert.match(STORY.ending.roots[0].text, /四十九扇/);
  assert.ok(has(POSES.luosha.bow.src), '拜谢是画出来的');
});

test('顶着别人的脸说话的，名字不许上屏；其余的人都有真名可报', () => {
  assert.deepEqual(Object.keys(SPEAKERS).filter((k) => SPEAKERS[k].masked), ['fakeBajie', 'wukongAsNiu']);
  for (const [k, s] of Object.entries(SPEAKERS)) if (!s.masked) assert.ok(chars(s.name) <= 5, k);
});
