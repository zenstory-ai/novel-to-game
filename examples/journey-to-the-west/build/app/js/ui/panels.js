// 功能面板：角色（四签）、召唤兽、背囊、商店、设置。共用一套外壳；图认东西，名字与管什么都写在旁边，不用指着才知道。

import { h, clear, append, glyph, armGuard } from '../core/dom.js';
import {
  PARTY, SKILLS, EQUIPS, EQUIP_SLOTS, TREASURES, FORMATIONS, ITEMS, GROWTH, STAT_KEYS, STAT_LABEL, STAT_GAIN_TEXT, SHOPS,
} from '../data/combat.js';
import { statsAt, learnedSkills, skillOf } from '../rules/battle.js';
import {
  TEAM, addPoint, recommendPoints, trainSkill, studySkill, studyCost, recommendSkills, skillRank, gearOf, equip, unequip,
  setActivePet, pendingGrowth, itemLabel, buy, expToNext, levelCap,
} from '../rules/campaign.js';
import { unitArt, itemArt, uiArt, placeArt, treasureArt, attackArt, faceStyle } from '../data/art.js';
import { POSES } from '../data/poses.js';
import { BRIEF } from '../data/brief.js';
import { audio } from '../core/audio.js';
import { settings, saveSettings, SETTINGS_DEFAULTS } from '../core/store.js';
import { opPic, formWords } from '../battle/signs.js';
import { clearToasts } from './dialogue.js';
import { fly, peekable, hidePeek, pickCards, input } from './kit.js';
import { gains } from './gain.js';
import { teach, twice } from './teach.js';

const tag = (text) => h('b.tag', {}, text);
const overlay = () => document.getElementById('overlay');
const STATS = { hp: ['气血', 'vitality'], mp: ['法力', 'spirit'], atk: ['攻击', 'attack'], def: ['防御', 'defend'], spd: ['速度', 'speed'], mag: ['灵力', 'spell'], crit: ['暴击', 'special'] };
const shown = (k, v) => (k === 'crit' ? `${Math.round(v * 100)}%` : String(v));
const coin = () => h('img', { src: uiArt('coin'), alt: '' });
// 办不到就晃一下，不装作没听见
const nope = (el) => { audio.sfx('thud', { volume: 0.25 }); el.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }], { duration: 200, iterations: 2 }); };
const press = (sel, attrs, ok, fn, ...kids) => { const el = h(sel, { type: 'button', ...attrs, 'aria-disabled': ok ? null : 'true', onclick: () => (ok ? fn(el) : nope(el)) }, kids); return el; };

// 外壳：签在上头，银两与关闭在右。点遮罩、按 Esc、点关闭都走同一个 close。
// 刚打开的一小会儿不认点击：在摊主身上连点两下，第二下不该落在货上掏了钱
function shell({ label, id, silver = null }) {
  clearToasts(); hidePeek();
  const opener = document.activeElement; // 键盘打开的，关掉以后焦点还回去
  let resolveClosed;
  const closed = new Promise((r) => { resolveClosed = r; });
  const body = h('div.panel-body'), tabs = h('div.tabs'), count = h('span.money'), purse = h('div.purse', {}, coin(), count);
  const xBtn = h('button.x-btn', { type: 'button', 'aria-label': '关闭', data: { act: 'close' } }, glyph('close'));
  const panel = h(`div.panel.card.${id}`, { role: 'dialog', 'aria-label': label }, h('div.panel-head', {}, tabs, silver != null && purse, xBtn), body);
  const mask = h('div.mask', { data: { ui: 'panel', panel: id } }, panel);
  function close() {
    window.removeEventListener('keydown', onKey, true);
    guard.off();
    hidePeek();
    mask.remove();
    if (input.keys && opener?.isConnected) opener.focus({ preventScroll: true });
    resolveClosed();
  }
  function onKey(e) { if (e.key === 'Escape' && overlay().querySelector('.mask:last-of-type') === mask) { e.preventDefault(); e.stopPropagation(); close(); } }
  xBtn.addEventListener('click', close);
  const guard = armGuard(mask, 350);
  mask.addEventListener('pointerdown', (e) => { if (e.target === mask && guard.ready()) close(); });
  window.addEventListener('keydown', onKey, true);
  overlay().append(mask);
  queueMicrotask(() => { if (input.keys && !panel.contains(document.activeElement)) panel.querySelector('button').focus({ preventScroll: true }); });
  const setMoney = (n) => { count.textContent = n; purse.setAttribute('aria-label', `银两 ${n}`); };
  setMoney(silver ?? 0);
  return { body, tabs, purse, close, closed, setMoney };
}

export function memberStats(c, key) {
  const def = PARTY[key];
  const s = statsAt(def, c.levels[key] ?? 1, c.alloc[key]);
  let crit = def.crit;
  for (const eq of gearOf(c, key)) { for (const [k, v] of Object.entries(EQUIPS[eq].mods ?? {})) s[k] += v; crit += EQUIPS[eq].crit ?? 0; }
  for (const [k, v] of Object.entries(TREASURES[c.treasure]?.mods ?? {})) s[k] += v;
  return { ...s, crit };
}

// ---------- 角色 / 召唤兽 ----------
const TABS = { stats: ['加点', 'vitality'], skills: ['修炼', 'spell'], gear: ['兵甲', 'armor'], formation: ['阵型', 'formation'] };

export function openMembers(c, { pets = false, onChange }) {
  const keys = pets ? c.pets.map((p) => p.key) : TEAM;
  const sh = shell({ label: pets ? '召唤兽' : '角色', id: pets ? 'pet' : 'hero', silver: c.money });
  let cur = keys.find((k) => pendingGrowth(c, k) > 0) ?? keys[0];
  let tab = 'stats', skill = null, last = null;
  const changed = () => { onChange?.(); sh.setMoney(c.money); render(); };
  // 换个写法试一遍，看各项差多少；不动真的
  const trial = (fn) => { const d = structuredClone(c), was = memberStats(c, cur); fn(d); const now = memberStats(d, cur); return Object.keys(STATS).filter((k) => now[k] !== was[k]).map((k) => [k, now[k] - was[k]]); };

  // 一项本事：图、数。指着能让它变的东西时，旁边先亮出差多少
  function statCells(keysOf) {
    const s = memberStats(c, cur), cells = {};
    for (const k of keysOf) {
      const was = last?.cur === cur ? last.s[k] : s[k];
      cells[k] = peekable(h('div.stat', { data: { stat: k }, 'aria-label': `${STATS[k][0]} ${shown(k, s[k])}` }, h('img', { src: uiArt(STATS[k][1]), alt: '' }), h('span.stat-name', {}, STATS[k][0]), h('b', { class: s[k] > was ? 'rose' : s[k] < was ? 'fell' : '' }, shown(k, s[k])), h('em')), `stat-${k}`, () => ({ pic: uiArt(STATS[k][1]), name: STATS[k][0], num: shown(k, s[k]), say: BRIEF[k], beside: innerWidth > 700 }));
    }
    return cells;
  }
  const foretell = (cells, el, fn) => {
    const on = () => { for (const [k, d] of trial(fn)) if (cells[k]) { const e = cells[k].lastChild; e.textContent = `${d > 0 ? '+' : '−'}${shown(k, Math.abs(d))}`; e.className = d > 0 ? 'more' : 'less'; } };
    const off = () => { for (const n of Object.values(cells)) n.lastChild.textContent = ''; };
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
    el.addEventListener('pointerleave', off);
    el.addEventListener('focus', () => { if (input.keys) on(); });
    el.addEventListener('blur', off);
    return el;
  };
  // 没花掉的点：写明还有几点，画一排金珠（加点）或棱珠（修炼，与招式底下那三颗同一样），旁边一键按路数分完。没有点就空着那一行，底下的不跳
  const beads = (n, what, fn, bead = 'i.gem') => h('div.spare', n > 0 ? { 'aria-label': `可用 ${n} 点` } : {}, n > 0 && [h('b', {}, what === '加点' ? `可加 ${n} 点` : `可修 ${n} 次`), h('span.bead-row', {}, Array.from({ length: Math.min(n, 10) }, () => h(bead))),
    h('button.pay.auto', { type: 'button', 'aria-label': `推荐${what}`, data: { act: 'recommend' }, onclick: () => { fn(); audio.sfx('levelup', { volume: 0.5 }); changed(); } }, glyph('fast'), h('b', {}, `自动${what}`))]);

  function statsPane() {
    const pts = c.points[cur] ?? 0, cells = statCells(Object.keys(STATS));
    const ROW = { 体: ['hp'], 攻: ['atk'], 防: ['def'], 速: ['spd'], 灵: ['mag', 'mp'] };
    const step = (st, d) => {
      const el = h(`button.step.${d > 0 ? 'plus' : 'minus'}`, { type: 'button', data: { [d > 0 ? 'plus' : 'minus']: st }, 'aria-label': `${STAT_LABEL[st]}${d > 0 ? `加一点，${STAT_GAIN_TEXT[st]}` : '减一点'}`, onclick: () => { if (addPoint(c, cur, st, d)) { audio.sfx('click'); changed(); } } }, glyph(d > 0 ? 'plus' : 'minus'));
      return foretell(cells, el, (t) => addPoint(t, cur, st, d));
    };
    return [beads(pts, '加点', () => recommendPoints(c, cur)), h('div.stat-rows', {}, STAT_KEYS.map((st) => h('div.stat-row', {}, ROW[st].map((k) => cells[k]), h('span.steps', {}, (c.alloc[cur]?.[st] ?? 0) > 0 && step(st, -1), pts > 0 && (c.alloc[cur]?.[st] ?? 0) < GROWTH.statCap && step(st, 1)))), h('div.stat-row', {}, cells.crit))];
  }

  function skillsPane() {
    const sp = c.skillPoints[cur] ?? 0, unit = { skillLevels: c.skillLevels[cur] ?? {} }, known = learnedSkills(PARTY[cur], c.levels[cur] ?? 1);
    if (!known.includes(skill)) skill = known.find((id) => skillRank(c, cur, id) < GROWTH.skillRankCap) ?? known[0];
    const tiles = h('div.skill-tiles', {}, known.map((id) => {
      const rank = skillRank(c, cur, id), sk = skillOf(unit, id);
      return peekable(h(`button.skill-tile${id === skill ? '.sel' : ''}`, { type: 'button', data: { skill: id }, 'aria-label': `${sk.name}，第 ${rank} 重。${SKILLS[id].desc}`, onclick: () => { skill = id; audio.sfx('click', { volume: 0.5 }); render(); } },
        opPic('skill', id), tag(sk.name), h('span.pips', {}, [1, 2, 3].map((i) => h(`i${i <= rank ? '.on' : ''}`)))), `skill-${id}`, () => ({ pic: opPic('skill', id), name: sk.name, say: BRIEF[id] }));
    }));
    const sk = skillOf(unit, skill), rank = skillRank(c, cur, skill), cost = studyCost(rank);
    const next = rank < GROWTH.skillRankCap ? skillOf({ skillLevels: { [skill]: rank + 1 } }, skill) : null;
    const gain = next && [next.mul > sk.mul && `威力 +${Math.round((next.mul - sk.mul) * 100)}%`, next.heal > sk.heal && `回血 +${Math.round((next.heal - sk.heal) * 100)}%`, next.mp < sk.mp && `耗法力 −${sk.mp - next.mp}`].filter(Boolean);
    return [beads(sp, '修炼', () => recommendSkills(c, cur), 'i.gem.rank'), tiles, h('div.skill-more', {}, h('b', {}, sk.name), h('span', {}, BRIEF[skill], sk.mp > 0 && h('em', {}, `耗法力 ${sk.mp}`)),
      next && h('div.study', {}, glyph('up'), h('span.gain', {}, gain.map((t) => h('em', {}, t))), h('span.pays', {},
        press('button.pay', { data: { train: skill }, 'aria-label': '用一点修炼升一重' }, sp > 0, () => { if (trainSkill(c, cur, skill)) { audio.sfx('levelup', { volume: 0.5 }); changed(); } }, h('i.gem.rank'), h('b', {}, '用修炼点 1')),
        cost != null && press('button.pay', { data: { study: skill }, 'aria-label': `花 ${cost} 两研习一重` }, c.money >= cost, () => { if (studySkill(c, cur, skill)) { audio.sfx('coin'); changed(); } }, coin(), h('b', {}, `花银两 ${cost}`)))))];
  }

  function gearPane() {
    const cells = statCells(['hp', 'atk', 'def', 'spd', 'crit']); // 兵甲只动这五样
    const seat = (slot, el, name) => h('div.worn-seat', {}, el, h('span', {}, name ? h('b', {}, name) : h('em', {}, slot === 'weapon' ? '兵器' : '护身')));
    const worn = ['weapon', 'armor'].map((slot) => {
      const k = c.gear[cur]?.[slot], own = slot === 'weapon' && TEAM.includes(cur);
      if (k) return seat(slot, foretell(cells, h('button.gear-slot.full', { type: 'button', data: { unequip: slot }, 'aria-label': `卸下${EQUIPS[k].name}`, onclick: () => { unequip(c, cur, slot); audio.sfx('click'); changed(); } }, h('img', { src: itemArt(k), alt: '' })), (d) => unequip(d, cur, slot)), EQUIPS[k].name);
      return seat(slot, h(`div.gear-slot${own ? '.own' : ''}`, { 'aria-label': own ? `本命兵器：${BASE_WEAPON[cur]}` : `${EQUIP_SLOTS[slot]}空着` }, h('img', { src: own ? attackArt(cur) : uiArt(slot === 'weapon' ? 'attack' : 'armor'), alt: '' })), own && BASE_WEAPON[cur]);
    });
    const bag = Object.entries(c.equipBag).filter(([k, n]) => n > 0 && (!EQUIPS[k].only || EQUIPS[k].only === cur));
    return [h('div.stat-strip', {}, Object.values(cells)), h('div.worn', {}, worn),
      h('div.equip-tiles', {}, bag.map(([k, n]) => foretell(cells, h('button.spare-gear', { type: 'button', data: { equip: k }, 'aria-label': `换上${EQUIPS[k].name}：${EQUIPS[k].desc}`, onclick: () => { if (equip(c, cur, k)) { audio.sfx('quest', { volume: 0.6 }); changed(); sh.body.querySelector('.member-art img')?.animate([{ filter: 'brightness(2.4)' }, { filter: 'brightness(1)' }], { duration: 420, easing: 'ease-out' }); } } }, h('span.cell', {}, h('img', { src: itemArt(k), alt: '' }), n > 1 && h('span', {}, n)), h('span.spare-text', {}, h('b', {}, EQUIPS[k].name), trial((d) => equip(d, cur, k)).map(([s, d]) => h(`em.${d > 0 ? 'more' : 'less'}`, {}, `${STATS[s][0]} ${d > 0 ? '+' : '−'}${shown(s, Math.abs(d))}`)))), (d) => equip(d, cur, k))))];
  }

  function render() {
    const def = PARTY[cur], active = pets && c.pets.find((p) => p.key === cur)?.active, whole = tab === 'formation';
    const held = document.activeElement?.closest?.('.panel') ? Object.entries(document.activeElement.dataset).find(([k]) => k !== 'peek' && k !== 'armed') : null;
    clear(sh.tabs).append(...Object.entries(TABS).filter(([id]) => !pets || id !== 'formation').map(([id, [label, art]]) => {
      const due = { stats: c.points[cur], skills: c.skillPoints[cur] }[id] > 0;
      return h(`button.tab-pic${tab === id ? '.on' : ''}`, { type: 'button', data: { tab: id }, 'aria-label': label, 'aria-pressed': String(tab === id), onclick: () => { tab = id; audio.sfx('click', { volume: 0.5 }); render(); } }, h('span.disc', {}, h('img', { src: uiArt(art), alt: '' }), due && h('i.bead')), h('b', {}, label));
    }));
    if (whole) clear(sh.body).append(formationPane(c, () => { onChange?.(); render(); }));
    else {
      const roster = h('div.roster', {}, keys.map((k) => peekable(h(`button.roster-item${k === cur ? '.on' : ''}`, { type: 'button', data: { member: k }, 'aria-label': PARTY[k].name, onclick: () => { cur = k; audio.sfx('click', { volume: 0.5 }); render(); } },
        h('span.face', { style: faceStyle(PARTY[k].art) }), pets && c.pets.find((p) => p.key === k)?.active && h('i.flag', {}, glyph('flag')), pendingGrowth(c, k) > 0 && h('i.bead')), `member-${k}`, () => ({ pic: h('span.face', { style: faceStyle(PARTY[k].art) }), name: PARTY[k].name }))));
      const portrait = h('div.member-art', {}, h('img', { src: unitArt(def.art), alt: '' }), h('span.el', { data: { el: def.element } }, def.element), h('b.who-name', {}, def.name), h('b.lv', {}, c.levels[cur] ?? 1),
        pets && active && h('span.pay.field.on', {}, glyph('flag'), h('b', {}, '上阵')), pets && !active && press('button.pay.field', { data: { act: 'field' }, 'aria-label': '让它上阵' }, true, () => { setActivePet(c, cur); audio.sfx('quest'); changed(); }, glyph('flag'), h('b', {}, '换它上阵')));
      const pane = append(h('div.member-pane', { data: { pane: tab } }), { stats: statsPane, skills: skillsPane, gear: gearPane }[tab]());
      last = { cur, s: memberStats(c, cur) };
      clear(sh.body).append(h('div.members', {}, roster, portrait, pane));
    }
    // 重画以后焦点还在原来那枚上，键盘才能接着按
    if (held) [...sh.body.closest('.panel').querySelectorAll('button')].find((b) => b.dataset[held[0]] === held[1])?.focus({ preventScroll: true });
  }
  render();
  return sh.closed;
}
const BASE_WEAPON = { wukong: '金箍棒', bajie: '九齿钉耙', sha: '降妖宝杖' }; // 三人的本命兵器一直在手，兵器栏空着时画的就是它

// ---------- 阵型 ----------
// 两张图就是两种站法：天罡扑上去打，六丁收着架子
const STAND = { tiangang: [['sha', 'strike', 24, 58], ['bajie', 'strike', 76, 58], ['wukong', 'strike', 48, 80]], liuding: [['sha', 'windup', 26, 62], ['wukong', 'windup', 74, 62], ['bajie', 'windup', 50, 72]] };
function formationPane(c, onPick) {
  return h('div.forms', {}, Object.values(FORMATIONS).map((f) => h(`button.form-card${c.formation === f.key ? '.on' : ''}`, { type: 'button', data: { formation: f.key }, 'aria-pressed': String(c.formation === f.key), 'aria-label': `${f.name}：${f.gain}；${f.cost}`, onclick: () => { c.formation = f.key; audio.sfx('quest', { volume: 0.6 }); onPick(); } },
    h('div.form-scene', { data: { form: f.key }, style: { backgroundImage: `url(${placeArt('jilei')})` } }, STAND[f.key].map(([who, pose, x, high]) => { const p = POSES[who][pose]; return h('img', { src: p.src, alt: '', style: { left: `${x}%`, height: `${((high * p.h) / p.bodyH).toFixed(1)}%`, translate: `${(-100 * p.footX) / p.w}% ${(100 * (p.h - p.footY)) / p.h}%` } }); }), f.key === 'liuding' && h('i.dome')),
    h('div.form-text', {}, h('b', {}, f.name), h('span', {}, formWords(f.key).map((t) => h('em', {}, t)))), h('i.tick', {}, glyph('check')))));
}

// ---------- 背囊 ----------
const SPARE_ROPE = '火妖已在队里，用不上';
export function openBag(c, { onChange }) {
  const sh = shell({ label: '背囊', id: 'bag', silver: c.money });
  const jewel = (k) => h('span.jewel', { style: { backgroundImage: `url(${treasureArt(TREASURES[k].art)})` } });
  // 选中的那样，人像底下写它管什么；没选过就写头一样
  const about = h('div.bag-about', { role: 'status' }), told = (name, say) => clear(about).append(h('b', {}, name), h('span', {}, say));
  let picked = null;
  function render() {
    const items = Object.entries(c.items).filter(([k, n]) => n > 0 && ITEMS[k]), equips = Object.entries(c.equipBag).filter(([, n]) => n > 0);
    const goods = [...items.map(([k, n]) => [k, n, itemLabel(c, k)]), ...equips.map(([k, n]) => [k, n, EQUIPS[k]])];
    const cells = goods.map(([k, n, what]) => {
      const el = h('button.cell', { type: 'button', data: { item: k }, 'aria-label': `${what.name}，${n} 件。${what.desc}`, onclick: () => { pick(k); audio.sfx('click', { volume: 0.4 }); } }, h('img', { src: itemArt(k), alt: '' }), h('span', {}, n), h(`b${what.name.length > 4 ? '.long' : ''}`, {}, what.name));
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(k); });
      el.addEventListener('focus', () => { if (input.keys) pick(k); });
      return el;
    });
    function pick(k) {
      const i = goods.findIndex((g) => g[0] === k), what = goods[i]?.[2];
      picked = k;
      cells.forEach((n, j) => n.classList.toggle('sel', j === i));
      if (what) told(what.name, EQUIPS[k] ? what.desc : k === 'fakefan' && c.flags.fakeFanKnown ? '越扇火越旺' : what.spare ? SPARE_ROPE : BRIEF[k]); else clear(about);
    }
    const other = c.treasure === 'dingfengdan' ? 'bihuojin' : 'dingfengdan', worth = (k) => [h('b', {}, TREASURES[k].name), h('em', {}, BRIEF[k])];
    // 法宝：带着的那件在悟空肩头亮着，另一件在脚边，点它就换
    const wearer = h('div.wearer', {}, h('img.who', { src: unitArt('wukong'), alt: '' }), c.treasure && h('div.worn-jewel', {}, jewel(c.treasure), h('span', {}, h('i', {}, '带着'), worth(c.treasure))),
      c.treasure && h('button.spare-jewel', { type: 'button', data: { act: 'swap-treasure' }, 'aria-label': `换上${TREASURES[other].name}：${TREASURES[other].desc}`, onclick: () => { c.treasure = other; audio.sfx('quest', { volume: 0.6 }); onChange?.(); render(); } }, jewel(other), h('span', {}, h('i', {}, glyph('loop'), '换上'), worth(other))));
    clear(sh.body).append(h('div.bag-view', {}, h('div.bag-side', {}, wearer, about), h('div.bag-grid', {}, cells, Array.from({ length: Math.max(0, 20 - cells.length) }, () => h('i.cell.empty')))));
    pick(goods.some((g) => g[0] === picked) ? picked : goods[0]?.[0]);
  }
  render();
  return sh.closed;
}

// ---------- 商店 ----------
export function openShop(c, shopId, { onChange }) {
  const shop = SHOPS[shopId];
  const sh = shell({ label: shop.title, id: 'shop', silver: c.money });
  const keeper = h('img.keeper', { src: unitArt(shopId), alt: '' }), sack = h('div.sack', {}, h('img', { src: uiArt('bag'), alt: '' }));
  const note = (g) => (g.equip ? EQUIPS[g.equip].desc : itemLabel(c, g.item).spare ? SPARE_ROPE : BRIEF[g.item]);
  let hint = null; // 眼下亮着的那句提示
  const cards = shop.goods.map((g) => {
    const key = g.item ?? g.equip, name = (ITEMS[key] ?? EQUIPS[key]).name, desc = (ITEMS[key] ?? EQUIPS[key]).desc;
    return h('button.ware', { type: 'button', data: { buy: key, key }, 'aria-label': `${name}，${g.price} 两。${desc}` }, h('span.ware-pic', {}, h('img', { src: itemArt(key), alt: '' }), h('b.have')), h('span.ware-line', {}, h('b', {}, name), h('b.price', {}, coin(), g.price)), h('span.ware-note', {}, note(g)));
  });
  const row = h('div.wares', { data: { n: cards.length } }, cards);
  const sync = () => shop.goods.forEach((g, i) => {
    const key = g.item ?? g.equip, have = (g.item ? c.items : c.equipBag)[key] ?? 0, count = cards[i].querySelector('.have');
    count.textContent = have || ''; count.classList.toggle('hidden', !have);
    if (c.money < g.price) cards[i].setAttribute('aria-disabled', 'true'); else cards[i].removeAttribute('aria-disabled');
  });
  const timers = [];
  function short(i) {
    const line = cards[i].querySelector('.ware-note');
    clearTimeout(timers[i]); line.textContent = '银两不够'; line.classList.add('less');
    timers[i] = setTimeout(() => { line.textContent = note(shop.goods[i]); line.classList.remove('less'); }, 1500);
  }
  // 手指头一下是选中，第二下才掏钱
  const picks = pickCards(cards, { onSelect: (key) => { const at = cards.find((n) => n.dataset.key === key); if (at && hint?.key !== 'gear') hint = twice(at.querySelector('.ware-pic')); }, onPick: (key) => {
    const i = cards.findIndex((n) => n.dataset.key === key);
    if (!buy(c, shop.goods[i])) { nope(cards[i]); for (const n of [cards[i].querySelector('.price'), sh.purse]) { n.classList.remove('poor'); void n.offsetWidth; n.classList.add('poor'); } short(i); return; } // 钱不够：价牌与钱袋一起跳红，底下说一声
    audio.sfx('coin');
    fly(uiArt('coin'), sh.purse, () => { const r = keeper.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.45 }; }, { size: 34 });
    const bought = cards[i].querySelector('.ware-line > b').textContent;
    fly(itemArt(key), cards[i].querySelector('img'), sack, { size: 74 }).then(() => gains(sack, [{ name: bought, n: 1 }]));
    sh.setMoney(c.money); onChange?.(); sync();
    if (hint?.key !== 'gear') { hint?.stop(true); hint = null; }
    if (shop.goods[i].equip) hint = teach('gear', () => (sack.isConnected ? sack.querySelector('.gains') ?? sack : null), '去角色的兵甲里穿上');
  } });
  row.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); picks.step(d); } });
  sync();
  sh.body.append(h('div.shop-view', { data: { ui: 'shop' } }, h('div.stall', { style: { backgroundImage: `url(${placeArt('village')})` } }, keeper), row, sack));
  if (input.keys) picks.step(1);
  sh.closed.then(() => { hint?.stop(); timers.forEach(clearTimeout); });
  return sh.closed;
}

// ---------- 设置 ----------
export function openSettings({ inGame, onSave, onTitle, onApply }) {
  const sh = shell({ label: '设置', id: 'settings' });
  const paints = [], paint = () => { for (const fn of paints) fn(); };
  const commit = () => { saveSettings(); onApply?.(); paint(); };
  const effective = (vol, on) => !settings.mute && settings[on] !== false && settings[vol] > 0;

  // 一路声音：图开关，横条管大小。从全静里单开一路，另一路先不响
  function channel(vol, on, otherOn, label, art, preview) {
    const wake = () => { if (settings.mute) { settings.mute = false; settings[otherOn] = false; } settings[on] = true; };
    const chirp = () => { if (preview && effective(vol, on)) audio.sfx('click', { volume: 0.7 }); };
    const set = (e) => { const n = Number(e.target.value) / 100; settings[vol] = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : SETTINGS_DEFAULTS[vol]; if (settings[vol] > 0) wake(); commit(); if (e.type === 'change') chirp(); };
    const range = h('input', { type: 'range', min: 0, max: 100, value: Math.round(settings[vol] * 100), 'aria-label': `${label}音量`, data: { set: vol }, oninput: set, onchange: set });
    const btn = h('button.knob', { type: 'button', data: { set: on }, 'aria-label': label, onclick: () => {
      if (effective(vol, on)) settings[on] = false; else { wake(); if (!(settings[vol] > 0)) settings[vol] = SETTINGS_DEFAULTS[vol]; }
      commit(); chirp();
    } }, glyph(art));
    paints.push(() => { const ok = effective(vol, on), n = Math.round(settings[vol] * 100); range.value = String(n); range.style.setProperty('--at', `${n}%`); btn.setAttribute('aria-pressed', String(ok)); row.classList.toggle('muted-row', !ok); });
    const row = h('div.set-row', {}, h('span.set-name', {}, btn, h('b', {}, label)), range);
    return row;
  }
  // demo：打开时当场演一下它管什么
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const knob = (key, label, art, isOn, flip, demo = null) => {
    const b = h('button.knob', { type: 'button', data: { set: key }, 'aria-label': label, onclick: () => { flip(); audio.sfx('click', { volume: 0.5 }); commit(); if (isOn()) demo?.(b); } });
    paints.push(() => { clear(b).append(glyph(typeof art === 'function' ? art() : art)); b.setAttribute('aria-pressed', String(isOn())); });
    return h('span.set-name', {}, b, h('b', {}, label));
  };
  const act = (key, label, art, fn) => { const name = h('b', {}, label), b = h('button.knob.do', { type: 'button', data: { act: key }, 'aria-label': label, onclick: () => fn(b, name) }, glyph(art)); return h('span.set-name', {}, b, name); };
  append(sh.body, [h('div.settings-view', {},
    channel('music', 'musicOn', 'soundOn', '音乐', 'note', false), channel('sound', 'soundOn', 'musicOn', '音效', 'speaker', true),
    h('div.knobs', {},
      knob('mute', '静音', 'mute', () => settings.mute, () => { settings.mute = !settings.mute; if (!settings.mute && !settings.musicOn && !settings.soundOn) { settings.musicOn = true; settings.soundOn = true; } }),
      knob('speed', '两倍速', 'fast', () => settings.speed === 2, () => { settings.speed = settings.speed === 2 ? 1 : 2; },
        (b) => { if (!calm) b.firstChild.animate([{ translate: '0' }, { translate: '26px', opacity: 0, offset: 0.5 }, { translate: '-26px', opacity: 0, offset: 0.5 }, { translate: '0' }], { duration: 260, iterations: 3 }); }),
      knob('shake', '震屏', 'shake', () => settings.shake, () => { settings.shake = !settings.shake; },
        () => { if (!calm) sh.body.closest('.panel').animate([0, -9, 8, -6, 4, 0].map((x, i) => ({ transform: `translate(${x}px, ${i % 2 ? 4 : 0}px)` })), { duration: 280 }); }),
      inGame && act('save', '存档', 'save', (b, name) => { onSave(); audio.sfx('quest'); b.replaceChildren(glyph('check')); name.textContent = '存好了'; setTimeout(() => { b.replaceChildren(glyph('save')); name.textContent = '存档'; }, 1500); }),
      inGame && act('title', '存档回标题', 'home', () => { sh.close(); onTitle(); })),
    !matchMedia('(hover: none)').matches && h('button.key-btn', { type: 'button', data: { act: 'keys' }, 'aria-expanded': 'false', onclick: (e) => { const on = keys.hidden; keys.hidden = !on; e.currentTarget.setAttribute('aria-expanded', String(on)); } }, glyph('keys'), h('b', {}, '按键')))]);
  const keys = keyMap();
  keys.hidden = true;
  sh.body.append(keys);
  paint();
  return sh.closed;
}
// 键位图：键帽挨着它管的那样东西
function keyMap() {
  const cap = (c) => h('kbd', { data: { lettering: '' } }, /^[a-z]+$/.test(c) ? glyph(c) : c), pic = (k) => h('img', { src: uiArt(k), alt: '' });
  const line = (caps, ...pics) => h('div.key-line', {}, h('span', {}, caps.map(cap)), glyph('next'), h('span', {}, pics));
  return h('div.key-map', { 'aria-label': '方向键走路与挑选，回车或空格确定，Esc 退回，数字一到五是战斗指令' },
    line(['prev', 'up', 'down', 'next'], pic('speed')), line(['enter'], glyph('check')), line(['Esc'], glyph('close')), line(['1', '2', '3', '4', '5'], ...['attack', 'spell', 'defend', 'bag', 'special'].map(pic)));
}

export const expLine = (c) => ({ level: c.levels.wukong, exp: c.exp, need: expToNext(c.levels.wukong), capped: c.levels.wukong >= levelCap(c), silver: c.money });
