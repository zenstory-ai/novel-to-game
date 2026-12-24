// 台词与演出的约定：话都由场上的人自己说，短到一眼读完；谁摆什么姿势，都有那张图；结局先谢后问。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORY, SPEAKERS, CHOICES, CHAPTERS, ENDING, OFFERING, LEDGER } from '../js/data/story.js';
import { POSES, FACING } from '../js/data/poses.js';
import { STAGES } from '../js/data/stages.js';
import { bgArt, unitArt } from '../js/data/art.js';

const APP = fileURLToPath(new URL('..', import.meta.url));
const has = (rel) => existsSync(`${APP}/${rel}`);
const source = (f) => readFileSync(`${APP}/js/game/${f}.js`, 'utf8');
const talks = [];
const collect = (x, path) => { if (Array.isArray(x) && x[0]?.text) talks.push([path, x]); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) collect(v, path ? `${path}.${k}` : k); };
collect(STORY, '');
const chars = (s) => [...s.replace(/\s/g, '')].length, count = (lines) => lines.reduce((n, l) => n + chars(l.text), 0), waits = (lines) => lines.filter((l) => l.wait).length;

test('没有旁白：每句话都有说话的人；一泡至多两行，一段至多四泡，其中要点的至多两泡', () => {
  assert.ok(talks.length >= 20);
  for (const [path, lines] of talks) {
    for (const l of lines) {
      assert.ok(SPEAKERS[l.who]?.name, `${path} 有一句没人认领：${l.text}`);
      assert.ok(chars(l.text) <= 38, `${path} 一泡 ${chars(l.text)} 字：${l.text}`);
      assert.ok(!/^（|）$/.test(l.text), `${path} 不许拿括号写动作`);
    }
    assert.ok(lines.length <= 4 && lines.filter((l) => l.wait).length <= 2 && count(lines) <= 100, `${path} 一口气太长`);
  }
  for (const c of Object.values(CHAPTERS)) assert.ok(chars(c.title) <= 9, c.title);
});

// 一路下来读到多少字、要点几下，一场一场算。赦：听她说完、定风丹、变螃蟹、许了诺、识破假八戒；逼：提棒就上、避火锦、直扇山口、变虫、没答她、把扇子给了人
const ROUTES = {
  赦: { recall: 'calm', wind: 'dingfengdan', trial: 'ember', vow: 'promise', bajie: 'checkBajie', book: ['pardon', 'son', 'hairPaid', 'free', 'sheep'] },
  逼: { recall: 'rush', wind: 'bihuojin', trial: 'full', vow: 'silent', bajie: 'giveBajie', book: ['press', 'son', 'leave', 'burnt', 'hairTaken'] },
};
const S = STORY, flat = (x) => (x?.text ? [x] : Object.values(x).flatMap(flat)), title = (k) => [{ text: CHAPTERS[k].title }], words = (...list) => list.map((text) => ({ text }));
// 每行：场名、[字数上限, 至多点几下]、这一路说了哪些
const scenes = (r, way) => [
  ['开场', [65, 0], S.prologue], ['问路', [110, 2], S.tudi], ['一借', [155, 3], title('c1'), S.luoshaPre1], ['灵吉', [45, 0], S.lingji],
  ['二借', [120, 2], title('c2'), S.again, S.recall[r.recall], S.windDone[r.wind], S.belly, S.gotFan, S.fanHome],
  ['试扇', [30, 1], S.trial.sha, S.trial[r.trial]],
  ['求赦', [160, 5], S.guiltAsk, way === '赦' ? S.guilt.pardon : S.guilt.press, S.guilt.tug, S.fanWhere], ['残图', [45, 1], S.huntIntro],
  ['摩云洞', [135, 1], S.preYumian, S.afterYumian], ['会牛', [35, 0], S.niuCalled], ['碧波潭', [60, 1], S.pondPlan, way === '逼' ? S.pondInsect : []],
  ['骗扇', [130, 2], title('c3'), S.trickFan, words(CHOICES.vow.options.find((o) => o.key === r.vow).say ?? ''), S.vow[r.vow]],
  ['假八戒', [60, 0], S.meetBajie, S[r.bajie]], ['决战', [90, 1], title('c4'), S.final],
  ['劝降与去留', [140, 3], S.surrender, way === '赦' ? S.surrenderPromise : [], S.rosterAsk], ['结局', [60, 3], S.ending],
  ['末页', [90, 0], words(...LEDGER.heaven, ...Object.values(LEDGER.titles), ...r.book.map((k) => LEDGER.brief[k]))],
].map(([name, cap, ...parts]) => ({ name, cap, lines: parts.flatMap(flat) }));

test('一路读到多少字、要点几下，逐场都有上限；两条路全程也各有上限', () => {
  for (const [way, [most, taps]] of Object.entries({ 赦: [1400, 28], 逼: [1350, 23] })) {
    const list = scenes(ROUTES[way], way);
    for (const { name, cap, lines } of list) {
      assert.ok(lines.length && lines.every((l) => l.text !== undefined), `${way}·${name} 有一句没找到`);
      assert.ok(count(lines) <= cap[0], `${way}·${name} ${count(lines)} 字，上限 ${cap[0]}`);
      assert.ok(waits(lines) <= cap[1], `${way}·${name} 要点 ${waits(lines)} 下，上限 ${cap[1]}`);
    }
    const all = list.flatMap((x) => x.lines);
    assert.ok(count(all) <= most, `${way} 全程 ${count(all)} 字`);
    assert.ok(waits(all) + 1 <= taps, `${way} 全程 ${waits(all) + 1} 下`); // 末页那一下也算
  }
  // 支线（买糕、毫毛、供簿、封妖）另算；满十环那一句难得一见，不计
  const side = [S.cake, S.hairCall, S.bounty.offer, S.bounty.report, words(OFFERING.title)].flatMap(flat);
  assert.ok(count(side) <= 55 && waits(side) <= 1, `支线 ${count(side)} 字`);
  // 每一段都算进了哪条路，新添的不会漏数；下面这些只在特定情形里才出
  const counted = new Set([...scenes(ROUTES.赦, '赦'), ...scenes(ROUTES.逼, '逼')].flatMap((x) => x.lines).concat(side));
  const rare = [S.yield, S.trial.known, S.vow.comfort, S.bounty.roundDone].flatMap(flat);
  for (const l of flat(STORY)) assert.ok(counted.has(l) || rare.includes(l), `没算进去：${l.text}`);
  assert.ok(count(rare) <= 90);
});

test('末页庄上那本：每幅墨画底下两小行，是谁、一句短的，都有整句给读屏', () => {
  assert.deepEqual(Object.keys(LEDGER.brief).sort(), Object.keys(LEDGER.village).sort());
  for (const [k, line] of Object.entries(LEDGER.village)) {
    const [who, rest] = line.split('：');
    assert.ok(rest && chars(who) <= 5, `${k}：${line}`);
    assert.ok(LEDGER.brief[k] && chars(LEDGER.brief[k]) <= 6, `${k}：${LEDGER.brief[k]}`);
  }
  assert.equal(LEDGER.brief.son, '善财，未见。');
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
  assert.match(STORY.ending.roots.at(-1).text, /四十九扇/);
  assert.ok(has(POSES.luosha.bow.src), '拜谢是画出来的');
  // 这三句说完就停住，谁也不接话
  assert.match(STORY.ending.ask.at(-1).text, /他几时来/);
  assert.match(STORY.surrenderPromise.at(-1).text, /也是你变的/);
  assert.match(STORY.guilt.pardon.keeper.at(-1).text, /认不得我了/);
});

test('顶着别人的脸说话的，名字不许上屏；其余的人都有真名可报', () => {
  assert.deepEqual(Object.keys(SPEAKERS).filter((k) => SPEAKERS[k].masked), ['fakeBajie', 'wukongAsNiu']);
  for (const [k, s] of Object.entries(SPEAKERS)) if (!s.masked) assert.ok(chars(s.name) <= 5, k);
});
