// 战斗里代替文字的几样记号：状态小图、招式圆画、身上该穿哪几件、打谁打多重。只认规则里的键，不改任何数值。

import { h, glyph } from '../core/dom.js';
import { attackArt, uiArt, itemArt, skillStyle, faceStyle } from '../data/art.js';
import { FORMS, FORMATIONS, ITEMS, EQUIPS, TREASURES } from '../data/combat.js';
import { fx } from '../ui/kit.js';

const BUFF_FX = {
  atk_up: ['weapon', { dir: 'up' }], enrage: ['weapon', { dir: 'up' }], atk_down: ['weapon', { dir: 'down' }], dmg_reduce: ['shield', { dir: 'up' }], def_up: ['shield', { dir: 'up' }], ke_shield: ['shield', { dir: 'up' }],
  def_down: ['crack', {}], vulnerable: ['crack', { dir: 'down' }], hit_up: ['eye', { dir: 'up' }], spd_up: ['boot', { dir: 'up' }], spd_down: ['boot', { dir: 'down' }], regen: ['life', { loop: true }], stun: ['stun', {}], huo_ward: ['fire', { over: 'shield' }],
};
export const buffFx = (id, n = null) => { const [kind, opt] = BUFF_FX[id]; return fx(kind, { ...opt, n }); };
// 没成：在那张小图上划一道
export const crossed = (node) => h('span.crossed', {}, node, glyph('close'));

// 一条指令或一枚选项的画。圆的，大小由外面定
export function opPic(kind, key, unitKey = '') {
  const img = (src) => h('span.op-pic.icon', { data: { pic: kind } }, h('img', { src, alt: '', draggable: false }));
  switch (kind) {
    case 'skill': case 'stunt': return h('span.op-pic', { data: { pic: key }, style: skillStyle(key) });
    case 'form': return h('span.op-pic.form', { data: { pic: key }, style: faceStyle(FORMS[key].art) });
    case 'item': return h('span.op-pic', { data: { pic: key }, style: { backgroundImage: `url(${itemArt(key)})`, backgroundSize: '112%', backgroundPosition: 'center' } });
    case 'defend': case 'protect': return img(uiArt('defend'));
    case 'flee': return img(uiArt('speed'));
    case 'auto': return h('span.op-pic.icon', { data: { pic: 'auto' } }, glyph('loop'));
    default: return img(attackArt(unitKey));
  }
}
export function cmdPic(cmd, unitKey) {
  const key = { skill: cmd.skillId, stunt: cmd.stuntId, item: cmd.itemId, transform: cmd.formId }[cmd.type];
  return opPic(cmd.type === 'transform' ? 'form' : cmd.type, key, unitKey);
}

// 长按牌上的两样：打谁（一个还是一排，红是对面、青是自己人），打多重（一到三道笔痕）
export const aimMark = (to) => { const many = to === 'enemies' || to === 'party'; return h('span.aim-mark', { data: { side: /enem|catch/.test(to) ? 'foe' : 'ally' } }, Array.from({ length: many ? 3 : 1 }, () => h('i'))); };
export const heft = (mul) => h('span.heft', {}, Array.from({ length: mul >= 1.7 ? 3 : mul >= 1.25 ? 2 : 1 }, () => h('i')));

// ---------- 东西、兵甲、阵型管什么 ----------
const pct = (v) => `${Math.round(Math.abs(v) * 100)}%`;
const STAT_FX = { hp: 'life', mp: 'spirit', atk: 'weapon', def: 'shield', spd: 'boot', mag: 'spell', crit: 'crit' };
export function gearFx(key) {
  const g = EQUIPS[key] ?? TREASURES[key];
  return [...Object.entries(g.mods ?? {}).map(([k, v]) => fx(STAT_FX[k], { n: `+${v}` })), ...(g.crit ? [fx('crit', { n: `+${pct(g.crit)}` })] : []), ...(g.resist ? [fx('fire', { over: 'shield', n: pct(g.resist.火) })] : [])];
}
export function itemFx(key) {
  const it = ITEMS[key], n = it.val >= 999 ? '100%' : it.val > 1 ? `+${it.val}` : pct(it.val ?? 0);
  switch (it.type) {
    case 'heal': return [fx('life', { n })];
    case 'mp': return [fx('spirit', { n })];
    case 'revive': return [fx('life', { loop: true, n })];
    case 'buff': return [buffFx(it.buff.id)];
    case 'catch': return [fx('pet')];
    default: return [fx('fire', { dir: 'down' })];
  }
}
export const formPic = (key) => h('span.op-pic.icon.formation', { data: { pic: key } }, h('img', { src: uiArt('formation'), alt: '' }), h('img.corner', { src: uiArt(key === 'tiangang' ? 'attack' : 'defend'), alt: '' }));
// 阵型改了哪几样：numbers 时带上百分数。挨打重了是气血朝下，挨得轻才是朝上：箭头朝下的都是坏处
export function formFx(key, { numbers = false } = {}) {
  const m = FORMATIONS[key].mods, sign = (v) => (v > 1 ? 'up' : 'down'), n = (v) => (numbers ? pct(v - 1) : null);
  return [m.atk && fx('weapon', { dir: sign(m.atk), n: n(m.atk) }), m.def && fx('shield', { dir: sign(m.def), n: n(m.def) }),
    numbers ? fx('life', { dir: m.dmgTaken > 1 ? 'down' : 'up', n: n(m.dmgTaken) }) : m.dmgTaken > 1 && fx('life', { dir: 'down' }), (numbers || m.spd < 1) && fx('boot', { dir: sign(m.spd), n: n(m.spd) })].filter(Boolean);
}

// 同一件事写成字：数前头都带着词，好处在前，坏处在后
export function formWords(key) {
  const { atk, def, spd, dmgTaken } = FORMATIONS[key].mods, on = (name, v, good) => v && v !== 1 && { good, text: `${name} ${v > 1 ? '+' : '−'}${pct(v - 1)}` };
  return [on('攻击', atk, atk > 1), on('防御', def, def > 1), on('受伤', dmgTaken, dmgTaken < 1), on('速度', spd, spd > 1)].filter(Boolean).sort((a, b) => Number(b.good) - Number(a.good)).map((w) => w.text);
}
// 场上写短名：哪个洞的，看画就知道
export const shortName = (name) => name.replace(/^(芭蕉洞|摩云洞)/, '');

// ---------- 状态穿在身上 ----------
// 要紧的在前；一个人身上最多同时显三样，其余指着他时在牌上看
const WORN = [['stun', ['talisman']], ['vulnerable', ['crack', 'crack2']], ['def_down', ['crack']], ['dmg_reduce', ['dome']], ['enrage', 'blade'], ['atk_down', 'blade'], ['atk_up', 'blade'], ['huo_ward', ['wardBack', 'wardFront']], ['def_up', ['shell']], ['regen', ['rain']], ['spd_down', ['silk']], ['hit_up', 'eyes'], ['spd_up', ['heel']]];
const BLADE = { enrage: [1, 0.26, 0.1], atk_up: [1, 0.8, 0.3], atk_down: [0.3, 0.3, 0.32] };
// 剩几回合就有多浓：三回合全显，两回合七成，一回合四成
export const strength = (turns) => (turns >= 3 ? 1 : turns === 2 ? 0.7 : 0.4);
export function wearOf(buffs) {
  const seen = new Map();
  for (const b of buffs) { const e = seen.get(b.id) ?? { n: 0, turns: 0 }; e.n += 1; e.turns = Math.max(e.turns, b.turns); seen.set(b.id, e); }
  const list = [], out = { list, blade: null, eyes: 0, shown: [] };
  for (const [id, cells] of WORN) {
    const e = seen.get(id);
    if (!e || out.shown.length >= 3) continue;
    const k = strength(e.turns);
    if (cells === 'blade') { if (out.blade) continue; out.blade = { col: BLADE[id], a: id === 'enrage' ? Math.min(1, 0.35 + e.n * 0.2) : id === 'atk_down' ? -k : k }; } else if (cells === 'eyes') out.eyes = k;
    else for (const key of cells) if (!list.some((x) => x.key === key)) list.push({ key, k, last: e.turns === 1 });
    out.shown.push(id);
  }
  return out;
}
// 指着这个人时牌上的小图：每种状态一枚，叠了几层就带个数
export function buffRow(buffs) {
  const n = new Map();
  for (const b of buffs) n.set(b.id, (n.get(b.id) ?? 0) + 1);
  return [...n].filter(([id]) => BUFF_FX[id]).map(([id, k]) => buffFx(id, k > 1 ? k : null));
}
