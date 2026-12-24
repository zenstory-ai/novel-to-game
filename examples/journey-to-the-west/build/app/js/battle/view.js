// 战斗画面：把规则引擎吐出的事件演成出招、受击与飘出来的数。下令在 console.js，得胜与败北在 finale.js。
// 规则在 rules/battle.js；这里不改任何数值，只读状态与事件。
// 画面分三层：stage.js 画底景与人物（含镜头），fx.js 画粒子，DOM 只管血条、点击区与圆牌。

import { beginRound, resolveRound, alive, unitById, actionQueue, heavyTarget, chargingBoss, fieldGuardActive, relation } from '../rules/battle.js';
import { STUNTS, SKILLS, FORMS, ITEMS, BUFF_INFO, ENEMIES } from '../data/combat.js';
import { BOSS_KEYS, STAGES, project, ground, slotOf } from '../data/stages.js';
import { h, clear, ms, wait, holdFor, waitReal, pacer, glyph, readMs, pace } from '../core/dom.js';
import { uiArt, itemArt, faceStyle, skillSheet } from '../data/art.js';
import { image } from '../core/assets.js';
import { createFx } from './fx.js';
import { createStage } from './stage.js';
import { createShow, fanHolder } from './show.js';
import { createConsole } from './console.js';
import { celebrate } from './finale.js';
import { buffFx, crossed, opPic, wearOf, shortName } from './signs.js';
import { audio } from '../core/audio.js';
import { settings, firstTime } from '../core/store.js';
import { fx as sign, input, peekable } from '../ui/kit.js';
import { teach } from '../ui/teach.js';

export { resultCard, clueOf } from './finale.js';

const YIELDS = new Set(['luosha', 'niumowang', 'whitebull', 'yumian', 'yaojiang']); // 后头还要露面的，败了只是伏下，不化墨散去
const IMPACT = new Set(['damage', 'miss', 'ward', 'heal', 'mp', 'buff', 'resist', 'immune']);
const RESULT = new Set([...IMPACT, 'death', 'phase', 'relief', 'summon', 'field_break', 'revive', 'caught', 'catch_fail', 'rout']);
// 第一次登场要报名的几位，全局各一次
const NAMED = { ...Object.fromEntries(['luosha', 'yumian', 'niumowang'].map((k) => [k, ENEMIES[k].name])), nezha: '哪吒' };
// 五行施法阵的两色（0–1）
const EL_RGB = {
  金: [[1, 0.95, 0.68], [0.95, 0.74, 0.22]], 木: [[0.85, 1, 0.72], [0.38, 0.8, 0.4]], 水: [[0.86, 0.96, 1], [0.32, 0.68, 0.98]],
  火: [[1, 0.9, 0.6], [1, 0.42, 0.14]], 土: [[1, 0.92, 0.74], [0.82, 0.6, 0.34]],
};
// 耗法重、耗怒的招算大招：给镜头
const BIG_SKILLS = new Set([...Object.values(SKILLS).filter((s) => (s.mp ?? 0) >= 20).map((s) => s.name), ...Object.values(STUNTS).map((s) => s.name)]);

// onExit(kind)：剧情叫停的那一场，走之前就地演的一段，等它演完再走。blow 在她站定、还没扇他之前；retreat 在请帖收进手里、还没跨上坐骑之前
export function runBattleView(host, { state, labels, tutorial = false, canAutoAll = true, onBelly = null, onExit = null }) {
  state.trackSnap = true;
  const def = state.def;
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stageCanvas = h('canvas.battle-stage');
  const field = h('div.battle-field');
  const floorLine = h('i.floor-line', { data: { ui: 'floor-line' } });
  const marks = h('div.battle-marks');
  const links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); links.setAttribute('class', 'order-links');
  field.append(floorLine, links, marks);
  const fxCanvas = h('canvas.battle-fx');
  const shaker = h('div.battle-shake', {}, stageCanvas, fxCanvas, field);
  const orderBar = h('div.order', { data: { ui: 'order' }, role: 'list', 'aria-label': '出手先后' });
  const bossBar = h('div.boss-bar.hidden', { data: { ui: 'boss-bar' } });
  const goalLine = h('div.battle-goal', { data: { ui: 'battle-goal' } }); // 此战目标：头一回合，白牛现形时再出一回
  const logLine = h('div.sr-only', { role: 'log', 'aria-live': 'polite' });
  const brought = new Set(Object.keys(state.items).filter((k) => state.items[k] > 0)); // 开战时带着的道具
  const root = h('div.screen.battle', { data: { ui: 'battle', battle: state.battleId, phase: 'intro', round: 1, bg: def.bg } }, shaker, orderBar, bossBar, goalLine, logLine);
  host.append(root);
  const due = pacer();
  const stage = createStage({ canvas: stageCanvas, bg: def.bg, motion, due });
  root.dataset.renderer = stage.kind;
  const fx = createFx(fxCanvas, { due });
  fx.ambient(motion ? STAGES[def.bg]?.ambient ?? null : null);
  const show = createShow({ stage, fx, quake });

  const els = new Map();
  let mustered = false; // 哪吒带天兵来过了
  const unmasked = new Set(); // 从腹中跳出来的悟空已是本相，不再画成虫
  let resolveDone, destroyed = false, bossId = null, lastItemActor = null, marked = null, bugShown = false;
  const done = new Promise((r) => { resolveDone = r; });
  let beginNow; // 转场墨色散开以后，由调用方放人入场；没人放就自己开始
  const curtain = new Promise((r) => { beginNow = r; });

  // ---------- 布局 ----------
  // 圆牌占去画面下缘，镜头整幅上移，把站位带让到它们之上。底带的高矮按视口定死：下令、换层、演出都不挪镜头
  const short = () => root.clientHeight <= 440;
  const band = () => (stage.camera.view.tall ? 152 : short() ? 78 : root.clientHeight <= 780 ? 112 : 128);
  const feet = () => Math.max(...state.units.map((u) => slotOf(stage.camera.view.tall, u.side, u.slot)[1]));
  const bandBottom = () => feet() + (stage.camera.view.tall ? 34 : short() ? 20 / stage.camera.view.k : 32); // 脚下的血条
  // 桌面矮屏装不下「最高的敌人 + 血条 + 圆牌」时，别把首领的头顶进上边那条
  function headroom() {
    const { tall, k, rig } = stage.camera.view;
    if (tall || short()) return {};
    const heads = state.units.filter((u) => u.side === 'enemy').map((u) => { const s = stage.unit(u.id); return s ? project(rig, s.hx, s.hd, s.stand * s.size).y : Infinity; });
    return { barPx: 30, headTop: Math.min(...heads), must: feet() + 24 / k };
  }
  stage.setFraming(() => stage.camera.framing(band(), bandBottom(), headroom()));
  function layout() {
    stage.resize(root.clientWidth, root.clientHeight);
    root.classList.toggle('tall', stage.camera.view.tall);
    for (const u of state.units) place1(u);
    floorLine.style.top = `${stage.floorBase()}px`;
    fx.resize(); fx.setScale(stage.camera.view.tall ? 0.58 : 1);
    deck.place();
  }
  function place1(u) {
    const el = els.get(u.id), s = stage.unit(u.id);
    if (!el || !s) return;
    const view = stage.camera.view, p = stage.camera.toBase(project(view.rig, s.hx, s.hd));
    const px = stage.scaleAt(u.id);
    el.root.style.left = `${p.x}px`; el.root.style.top = `${p.y}px`; el.root.style.zIndex = String(Math.round(p.y));
    el.root.style.setProperty('--h', `${s.stand * s.size * px}px`);
    el.root.style.setProperty('--w', `${s.half * 2 * s.size * px}px`);
  }
  const ro = new ResizeObserver(layout);
  let camSig = '';
  stage.onFrame = () => {
    const m = stage.camera.matrix(), sig = `${m.z.toFixed(4)},${m.tx.toFixed(1)},${m.ty.toFixed(1)}`;
    if (sig === camSig) return;
    camSig = sig;
    field.style.transform = m.z === 1 && Math.abs(m.tx) < 0.05 && Math.abs(m.ty) < 0.05 ? 'none' : `translate(${m.tx}px, ${m.ty}px) scale(${m.z})`;
    fx.setView(m);
    root.classList.toggle('close-up', m.z > 1.08);
    deck.place();
  };
  const pt = (id, part = 'chest') => stage.pt(id, part);

  // ---------- 单位 ----------
  function artOf(u, snap) {
    const form = snap ? snap.form : u.form?.id;
    return form ? FORMS[form].art : (snap?.art ?? u.art);
  }
  // 地火这一回合末要烧掉他多少：算法同 rules/battle.js 的回合收尾，这里只为画出来
  const burnOf = (u) => (def.field?.kind === 'burn' && u.side === 'party' && u.alive && u.element !== def.field.immune ? Math.max(1, Math.round(u.maxHp * def.field.pct * (1 - (u.resist?.[def.field.element] ?? 0)))) : 0);
  function mount(u) {
    const hpFill = h('i.fill'), hpLag = h('i.lag'), hpText = h('b'), cut = h('i.cut'), scorch = u.side === 'party' && def.field?.kind === 'burn' && h('i.scorch');
    const mpFill = h('i.fill'), mpCut = h('i.cut');
    const plate = h('div.unit-plate', {}, h('div.bar.hp', {}, hpLag, hpFill, scorch, cut, hpText), u.side === 'party' && h('div.bar.mp', {}, mpFill, mpCut), h('b.unit-name', {}, shortName(u.name)));
    const warn = u.side === 'enemy' && h('b.unit-warn', { data: { ui: 'warn' } });
    const pin = h('div.unit-pin'), forecast = h('div.unit-sign');
    const hit = h('div.unit-hit');
    // 指着的人：牌上是五行、名字、气血与身上的状态。瞄着他出招时不出牌，免得盖住预演
    peekable(hit, `unit-${u.id}`, () => { const n = unitById(state, u.id); return !n.alive || (input.kind === 'mouse' && (root.dataset.phase !== 'command' || (hit.dataset.target && root.querySelector('[data-ui="commands"]').dataset.mode !== 'main'))) ? null : { pic: h('span.el', { data: { el: n.element } }), name: n.name, num: `${n.hp}/${n.maxHp}`, effects: [...buffRow(n.buffs), burnOf(n) > 0 && sign('fire', { n: `-${burnOf(n)}` })].filter(Boolean), beside: true }; });
    const rootEl = h('div.unit', { data: { id: u.id, side: u.side, key: u.key } }, hit, plate, forecast, warn, h('i.pick-arrow'), pin);
    field.insertBefore(rootEl, marks);
    const s = stage.addUnit({ id: u.id, art: artOf(u), side: u.side, slot: u.slot });
    if (u.small) s.size = 0.74;
    s.alpha = 0;
    const el = { root: rootEl, hit, plate, hpFill, hpLag, hpText, cut, scorch, mpFill, mpCut, pin, warn, sign: forecast, art: artOf(u) };
    els.set(u.id, el);
    place1(u);
    paint(u.id, { hp: u.hp, maxHp: u.maxHp, mp: u.mp, maxMp: u.maxMp, sp: u.sp, alive: u.alive, element: u.element, name: u.name, art: u.art, form: null, defending: false, charging: false, big: u.big, buffs: u.buffs });
  }

  // 首领血条单挂在上缘：同一场只挂一位（白牛现形后接着用）。五行图在左端；
  // 不必打死的那几位，血条尽头插一面小白旗；罗刹女在气喘那一线另有一道刻痕，小虫停在上面
  const bossEls = { name: h('b.boss-name'), el: h('span.el'), fill: h('i.fill'), lag: h('i.lag'), cut: h('i.cut'), text: h('em'), notch: h('i.notch'), bug: h('span.bug', { data: { ui: 'weary' } }, h('img', { src: uiArt('bug'), alt: '' })) };
  bossBar.append(bossEls.name, bossEls.el, h('div.boss-hp', {}, h('div.bar.hp', {}, bossEls.lag, bossEls.fill, bossEls.cut), (def.winOn || def.storyExit) && h('i.flag', { data: { ui: 'yield-flag' } }, glyph('flag')), def.finisher && bossEls.notch, def.finisher && bossEls.bug), bossEls.text);
  // 指着血条两头：左端这一行怕谁，右边（尽头）的小白旗是打服就停手
  peekable(bossEls.el, 'boss-element', () => { const own = bossEls.el.dataset.el, foe = Object.keys(EL_RGB).find((k) => relation(k, own) === 'ke'); return own ? { pic: h('span.el', { data: { el: own } }), name: `怕${foe}`, effects: [h('span.el', { data: { el: foe } }), sign('weapon', { dir: 'up' })] } : null; });
  const yieldFlag = bossBar.querySelector('.flag');
  if (yieldFlag) peekable(yieldFlag, 'boss-flag', () => ({ pic: h('span.op-pic.icon', {}, glyph('flag')), name: '打服就停手' }));
  if (def.finisher) bossBar.style.setProperty('--notch', `${def.finisher.hpBelow * 100}%`);
  function pickBoss() {
    const keys = BOSS_KEYS[state.battleId] ?? [];
    bossId = state.units.find((u) => u.side === 'enemy' && keys.includes(u.key))?.id ?? null;
    bossBar.classList.toggle('hidden', !bossId);
    root.classList.toggle('has-boss', !!bossId);
    if (!bossId) return;
    const el = els.get(bossId);
    el.root.classList.add('boss'); el.cut = bossEls.cut;
  }

  function paint(id, s) {
    const el = els.get(id);
    const u = unitById(state, id), st = stage.unit(id);
    if (!el || !s) return;
    const hp = Math.max(0, s.hp / s.maxHp) * 100;
    el.hpFill.style.width = `${hp}%`; el.hpLag.style.width = `${hp}%`;
    el.hpText.textContent = `${s.hp}/${s.maxHp}`;
    // 血条尽头烧红的一截：这回合末地火要烧掉的
    if (el.scorch) { const b = s.alive ? Math.min(s.hp, burnOf({ ...u, element: s.element, alive: s.alive })) : 0; el.scorch.style.left = `${((s.hp - b) / s.maxHp) * 100}%`; el.scorch.style.width = `${(b / s.maxHp) * 100}%`; }
    if (u.side === 'party') el.mpFill.style.width = `${(s.mp / Math.max(1, s.maxMp)) * 100}%`;
    el.root.classList.toggle('low', s.alive && hp < 30);
    el.root.classList.toggle('defending', !!s.defending);
    el.root.classList.toggle('charging', !!s.charging);
    if (s.defending && s.alive) stage.tween(stage.ring(`def-${id}`, id, { kind: 2, c1: [1, 0.95, 0.7], c2: [0.96, 0.7, 0.22], sq: 0.86 }), { a: 1 }, 240); else stage.dropRing(`def-${id}`, 240);
    if (s.charging && s.alive) { st.glowCol = [1, 0.2, 0.06]; if (st.glow < 0.15) stage.tween(st, { glow: u.key === 'whitebull' ? 0.2 : 0.62 }, 400); stage.tween(stage.ring(`chg-${id}`, id, { kind: 3, c1: [1, 0.62, 0.36], c2: [0.95, 0.16, 0.06] }), { a: 0.95 }, 260); } else { if (st.glow > 0 && !s.charging) stage.tween(st, { glow: 0 }, 260); stage.dropRing(`chg-${id}`); }
    const form = unmasked.has(id) ? null : s.form, art = form ? FORMS[form].art : s.art;
    if (art !== el.art) { el.art = art; stage.setArt(id, art); place1(u); }
    el.root.dataset.form = form ?? '';
    if (def.field?.kind === 'burn' && u.side === 'party') stage.hearth(id, s.alive && s.element !== def.field.immune);
    const w = wearOf(s.alive ? s.buffs : []), wsig = JSON.stringify([w, art]);
    if (wsig !== el.wsig) { el.wsig = wsig; el.root.dataset.wears = w.shown.join(' '); stage.wear(id, w.list, { blade: w.blade, eyes: w.eyes, blink: true }); }
    const fin = def.finisher;
    if (fin && u.key === fin.boss) {
      const weary = s.alive && s.hp / s.maxHp <= fin.hpBelow;
      stage.stance(id, weary ? 'weary' : null);
      el.root.dataset.stance = weary ? 'weary' : '';
      bossBar.classList.toggle('weary', weary);
      if (weary && !bugShown) { bugShown = true; deck.setBug(bossEls.bug); }
    }
    if (id === bossId) {
      if (bossEls.el.dataset.el && bossEls.el.dataset.el !== s.element) bossEls.el.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(90deg)' }, { transform: 'rotateY(0) scale(1.5)' }, { transform: 'none' }], { duration: Math.max(200, ms(900)) });
      bossEls.el.dataset.el = s.element;
      bossEls.name.textContent = s.name;
      bossEls.fill.style.width = `${hp}%`; bossEls.lag.style.width = `${hp}%`; bossEls.text.textContent = `${s.hp}/${s.maxHp}`;
      bossBar.setAttribute('aria-label', `${s.name}，五行属${s.element}，气血 ${s.hp}/${s.maxHp}`);
      bossBar.classList.toggle('down', !s.alive);
    }
    if (!s.alive && !el.root.classList.contains('yield')) el.root.classList.add('dead');
    if (s.alive) el.root.classList.remove('dead', 'gone', 'fallen');
  }
  const paintAll = (snap) => { if (snap) for (const id of Object.keys(snap)) if (els.has(id)) paint(id, snap[id]); };

  // 蓄力盯上谁：他脚下一枚朱红准星，首领头上写着要打谁，直到那一下落完
  function mark(id) {
    const boss = id && chargingBoss(state);
    for (const [k, el] of els) if (el.warn) el.warn.textContent = boss?.id === k ? `要重击${unitById(state, id).name}了` : '';
    if (marked && marked !== id) { stage.dropRing(`mark-${marked}`, 220); delete els.get(marked)?.root.dataset.marked; }
    marked = id;
    if (!id || !els.has(id)) return;
    els.get(id).root.dataset.marked = '1';
    stage.tween(stage.ring(`mark-${id}`, id, { kind: 5, c1: [1, 0.2, 0.08], c2: [0.82, 0.03, 0.01], sq: 0.86 }), { a: 1 }, 260);
  }
  // 我方站得最靠前的那位：说全队的话挂在他头顶，不盖着谁的名字，也不压着圆牌
  const foremost = () => { const low = (u) => els.get(u.id).plate.getBoundingClientRect().bottom; return alive(state, 'party').sort((a, b) => low(b) - low(a))[0]; };
  // 两员妖将并肩，脚下连一道光索；折了其一就断
  function guardCord(on) {
    if (def.field?.kind !== 'guard') return;
    const pair = state.units.filter((u) => u.side === 'enemy' && u.key === def.field.unit);
    if (pair.length > 1) stage.cord(pair[0].id, pair[1].id, on);
    root.dataset.guard = on ? '1' : '';
  }
  // 变了身的，血条底下几粒金点，一回合灭一粒，灭完就变回来
  function countForms() { for (const u of state.units) if (u.side === 'party') els.get(u.id)?.root.style.setProperty('--form', u.alive && u.form ? u.form.turns : 0); }
  // 收起架势，往来路退出画面
  const runOff = (list) => { audio.sfx('step'); return Promise.all(list.map((u) => { const s = stage.unit(u.id); stage.pose(u.id, 'idle'); s.face = 1; return stage.tween(s, { X: s.hx + 7, alpha: 0 }, 560, 'in2'); })); };
  function setActive(id) {
    for (const [k, el] of els) el.root.classList.toggle('active', k === id);
    if (!id) { stage.dropRing('active'); return; }
    const party = unitById(state, id)?.side === 'party';
    const r = stage.ring('active', id, party ? { kind: 0, c1: [0.98, 1, 1], c2: [0.72, 0.9, 0.95] } : { kind: 0, c1: [1, 0.72, 0.5], c2: [0.9, 0.24, 0.12] });
    stage.tween(r, { a: 1 }, 180);
  }

  // ---------- 小工具 ----------
  const noteAt = new Map(); // 同一位连着冒两样，后一样往上让一行
  // what 是数，或一枚小图；cls 定颜色与大小
  function float(id, what, cls = 'dmg', dy = 0, stay = 0) {
    const p = pt(id, 'chest'), pic = what instanceof Element;
    if (pic || cls === 'burn') { const l = noteAt.get(id), now = performance.now(), n = l && now - l.t < 520 ? l.n + 1 : 0; noteAt.set(id, { t: now, n }); dy -= n * (stage.camera.view.tall ? 26 : 36) + (pic ? 34 : 0); }
    const el = h(`div.float.${pic ? 'omen' : cls}`, {}, what, cls === 'ke' && glyph('crack'));
    el.style.left = `${p.x + (pic ? 0 : (Math.random() - 0.5) * 30)}px`; el.style.top = `${p.y - 30 + dy}px`;
    const life = Math.max(380, ms(1050), stay);
    el.style.animationDuration = `${life}ms`;
    marks.append(el);
    const warn = pic && els.get(id)?.warn; // 状态的名字正往上冒，头顶那句「要重击」先让一让
    if (warn) warn.hidden = true;
    setTimeout(() => { el.remove(); if (warn) warn.hidden = false; }, life + 20);
    return el;
  }
  // 冒一句短话：捆住没有、阵破了没有。停到读完
  function word(id, text, dy = -46) {
    const el = float(id, text, 'word', dy, holdFor(1300, text)), half = el.offsetWidth / 2 + 8, u = stage.unit(id), view = stage.camera.view;
    let x = pt(id).x;
    if (id === 'relief') { const p = stage.camera.toBase(project(view.rig, u.hx, u.hd)); x = p.x; el.style.top = `${p.y - u.stand * u.size * stage.scaleAt(id) - 18}px`; } // 他正往下落，字先写在他要站的地方
    el.style.left = `${Math.max(half, Math.min(root.clientWidth - half, x))}px`;
  }
  // 每种状态头一回落到人身上，小图底下带个名
  const named = (id, pic) => (firstTime(`buff-${id}`) ? h('span.omen-named', {}, pic, h('b', {}, BUFF_INFO[id].name)) : null);
  function tellGoal(text) { clear(goalLine).append(text); goalLine.classList.add('on'); }
  // 天兵：先列在自己人身后，白牛伏地时另一队才从对面压上来合围，免得开打时像是他的兵。竖屏敌在上，两队都在最远处
  function musterTroops(closing = false) {
    const { rig, tall } = stage.camera.view;
    for (const [x, y, from, face, size] of tall ? [[96, 262, -1.6, 1, 2.5], [318, 262, 1.6, -1, 2.5]] : [[196, 432, -4, 1, 3], [1064, 432, 4, -1, 3]].slice(closing ? 0 : 1, closing ? 1 : 2)) {
      const g = ground(rig, x, y), sp = stage.sprite('troops', { X: g.X + (motion ? from : 0), d: g.d, z: 0.28, h: size, face, alpha: 0 });
      if (sp) { stage.tween(sp, { alpha: 1 }, 520, 'sine'); stage.tween(sp, { X: g.X }, 1100, 'out'); }
    }
  }
  function quake(power = 4) {
    if (!settings.shake || !motion) return;
    const k = [];
    const grow = (power * 2.4) / Math.min(root.clientWidth, root.clientHeight); // 晃多远就放大多少，画面边上不露底
    for (let i = 0; i < 7; i += 1) { const f = 1 - i / 8; k.push({ transform: `translate(${(Math.random() - 0.5) * power * 2 * f}px, ${(Math.random() - 0.5) * power * 2 * f}px) scale(${1 + grow * f})` }); }
    k.push({ transform: 'none' });
    shaker.animate(k, { duration: Math.max(90, ms(280)) });
  }
  function log(text) { logLine.textContent = text ?? ''; }
  const nm = (id) => unitById(state, id)?.name ?? '';
  function buildOrder(queue) {
    clear(orderBar).append(...queue.map((id) => unitById(state, id)).filter((u) => u?.alive).slice(0, 8).map((u) => h('div.order-item', { data: { id: u.id, side: u.side }, role: 'listitem', 'aria-label': u.name }, h('div.face', { style: faceStyle(els.get(u.id)?.art ?? u.art) }))));
  }

  // ---------- 演出 ----------
  function impactFx(e, fxKind, attackEl, many = false) {
    const p = pt(e.target);
    const big = (!!e.crit && !many) || !!e.heavy;
    const u = stage.unit(e.target), size = u.stand * (many ? 0.85 : 1.1); // 一招打一片时每人只炸一小朵，看得清谁挨了多少
    const at = { X: u.X + u.ox, d: u.d - 0.3, z: u.stand * 0.5, face: u.face }, low = { ...at, z: 0 };
    const back = { ...at, d: u.d + 0.05, X: at.X - u.face * 0.1 }; // 墨爆开在身后，挨打的人看得清
    switch (fxKind) {
      case 'fire': case 'firewave': stage.playSheet('fire', { ...low, h: size * 1.5 }, 560); fx.fire(p.x, p.y, big); audio.sfx('firefx', { volume: 0.7 }); break;
      case 'wave': stage.playSheet('water', { ...low, h: size * 1.9 }, 620); fx.water(p.x, p.y, big); audio.sfx('waterfx', { volume: 0.7 }); break;
      case 'ice': stage.playSheet('water', { ...low, h: size * 1.4 }, 520); fx.ice(p.x, p.y); audio.sfx('waterfx', { volume: 0.7, rate: 1.3 }); break;
      case 'sweep': stage.playSheet('ink-hit', { ...back, h: size * (big ? 1.8 : 1.35) }, 340); if (big) fx.slash(p.x, p.y, { el: attackEl, big }); break;
      case 'slash': stage.playSheet('ink-hit', { ...back, h: size * (big ? 1.8 : 1.45) }, 320); fx.slash(p.x, p.y, { el: attackEl, big }); break;
      case 'gale': stage.playSheet('wind', { ...at, h: size * 1.2 }, 420); fx.sparks(p.x, p.y, ['#eafff5', '#9fe8cf', '#fff']); break;
      case 'silk': stage.playSheet('wind', { ...at, h: size * 1.2, flash: [0.93, 0.88, 1], flashA: 0.42 }, 420); fx.sparks(p.x, p.y, ['#fff', '#e8d8ff', '#bfa6ff'], 10); break;
      case 'charm': stage.playSheet('wind', { ...at, h: size * 1.2, flash: [1, 0.72, 0.86], flashA: 0.42 }, 460); fx.charm(p.x, p.y); break;
      case 'heavy': stage.playSheet('ink-hit', { ...back, h: size * 2.3 }, 420); fx.smash(p.x, p.y + 30, { el: attackEl, big: true }); fx.flash('#fff3dc', 0.5); break;
      default: stage.playSheet('ink-hit', { ...back, h: size * (big ? 1.8 : 1.45) }, 320); fx.smash(p.x, p.y + 20, { el: attackEl, big, star: many ? 0.6 : 0.8 });
    }
  }

  function putBuff(e, pic) { const tag = named(e.buff, pic); float(e.target, tag ?? pic, 'dmg', 0, tag ? holdFor(1700, BUFF_INFO[e.buff].name) : 0); }

  async function showImpact(e, action) {
    const target = unitById(state, e.target);
    if (e.t === 'damage') {
      impactFx(e, action?.fx ?? e.fx, e.attackEl, (action?.targets.length ?? 1) > 1);
      show.hit(e.target, e.heavy ? 1.9 : e.crit ? 1.5 : e.rel === 'ke' ? 1.25 : e.softened ? 0.6 : 1);
      const cls = e.crit ? 'crit' : e.rel === 'ke' ? 'ke' : e.rel === 'beike' ? 'weak' : 'dmg';
      float(e.target, `-${e.amount}`, cls);
      if (e.crit) { stage.hitStop(90); show.punch(0.06); }
      if (e.protectFor || (e.heavy && e.softened)) float(e.target, sign('shield', { dir: 'up' }), '', -10);
      if (e.heavy) mark(null);
      audio.sfx(e.crit ? 'crit' : e.heavy ? 'heavy' : e.rel === 'ke' ? 'ke' : 'hit', { volume: e.crit || e.heavy ? 1 : 0.8 });
      quake(e.heavy ? 11 : e.crit || e.rel === 'ke' ? 6 : 3);
      log(`${nm(e.actor)}命中${e.targetName ?? nm(e.target)}，${e.amount} 点伤害${e.rel === 'ke' ? `（${e.attackEl}克${e.targetEl}，多打五成）` : e.rel === 'beike' ? '（受克，只剩六成六）' : ''}${e.crit ? '，暴击' : ''}`);
      if (e.crit) await wait(70);
    } else if (e.t === 'miss') {
      show.dodge(e.target);
      float(e.target, crossed(sign('eye'))); // 没打着
      log(`${nm(e.actor)}的招式被${nm(e.target)}闪开`);
    } else if (e.t === 'ward') {
      const p = pt(e.target); fx.ward(p.x, p.y, ['#fff', '#ffd08a', '#ff8a3c']);
      float(e.target, buffFx('huo_ward'));
    } else if (e.t === 'heal') {
      const p = pt(e.target); fx.heal(p.x, p.y);
      float(e.target, `+${e.amount}`, 'heal', e.regen ? -20 : 0);
      if (!e.regen) audio.sfx('heal', { volume: 0.7 });
    } else if (e.t === 'mp') {
      float(e.target, `+${e.amount}`, 'mp');
    } else if (e.t === 'buff') {
      const info = BUFF_INFO[e.buff];
      const u = unitById(state, e.target);
      const good = info.good === (u.side === 'party');
      const p = pt(e.target);
      if (e.buff === 'enrage') { fx.sparks(p.x, p.y, ['#ff5630', '#ffb38a', '#fff'], 16); putBuff(e, buffFx('enrage', e.stacks ?? null)); } else {
        fx.aura(p.x, p.y + 10, good ? '木' : '火');
        putBuff(e, buffFx(e.buff));
      }
      log(`${nm(e.target)}：${info.name}`);
    } else if (e.t === 'resist') float(e.target, crossed(buffFx(e.buff ?? 'stun')));
    else if (e.t === 'immune') float(e.target, crossed(buffFx('spd_down')));
    paint(e.target, e.snap?.[e.target]);
    if (e.actor && e.actor !== e.target) paint(e.actor, e.snap?.[e.actor]);
  }

  async function playAfter(e) {
    if (e.t === 'death') {
      const u = unitById(state, e.unit);
      const el = els.get(e.unit);
      if (!el) return;
      for (const k of ['def', 'chg']) stage.dropRing(`${k}-${e.unit}`);
      if (YIELDS.has(u.key) && u.side === 'enemy' && !e.rout) {
        el.root.classList.add('yield');
        log(`${u.name}认输`);
        if (marked && e.unit === bossId) mark(null);
        if (u.key === 'whitebull' && mustered && !stage.camera.view.tall) musterTroops(true);
        await show.fall(e.unit, 'yield');
      } else if (e.rout) {
        // 主将认输，余众停手：人还站在原地，不倒也不散
        el.root.classList.add('yield');
        stage.tween(stage.unit(e.unit), { gray: 0.28, bright: 0.94, sy: 0.98, rot: 0 }, 360);
        log(`${u.name}停了兵刃`);
        await wait(140);
      } else if (u.side === 'party') {
        // 伙伴倒下留在原地：侧倒、褪色，一眼看得出谁倒了，回魂时再站起来
        await show.fall(e.unit, 'ally');
        el.root.classList.add('dead', 'fallen');
        log(`${u.name}倒下了`);
      } else {
        await show.fall(e.unit, 'mob');
        el.root.classList.add('dead', 'gone');
        log(`${u.name}倒下`);
      }
      paint(e.unit, e.snap?.[e.unit]);
    } else if (e.t === 'rout') {
      audio.sfx('quest');
      log(`${e.title}：${e.sub}`);
      await wait(500);
    } else if (e.t === 'field_break') {
      audio.sfx('quest');
      const pair = state.units.filter((u) => u.side === 'enemy' && u.key === def.field.unit);
      if (pair.length) word(pair.find((u) => u.alive)?.id ?? pair[0].id, '阵破了');
      guardCord(false);
      log(`${e.name}已破，对面不再少受伤害`);
      await wait(420);
    } else if (e.t === 'phase') {
      mark(null); // 换了本相，先前盯着的那一下不作数了
      const el = els.get(e.unit);
      el.root.classList.remove('yield', 'dead');
      await solo(() => show.phase(e.unit, () => { paint(e.unit, e.snap?.[e.unit]); place1(unitById(state, e.unit)); }, () => log(`${e.name}现了原形，五行转${e.element}`)));
      buildOrder(actionQueue(state));
      if (def.winOn?.goal) tellGoal(def.winOn.goal);
      show.menace(e.unit);
      await wait(700);
      stage.wide(360);
    } else if (e.t === 'relief') {
      // 土地接力：土地拄杖现身在队伍身后，在场伙伴逐个回血飘字，再退场
      audio.sfx('quest');
      root.dataset.guest = 'tudi';
      const g = stage.addUnit({ id: 'relief', art: e.art, side: 'party', slot: 4 });
      if (!stage.camera.view.tall) { const at = ground(stage.camera.view.rig, 1168, 452); Object.assign(g, { hx: at.X, X: at.X, hd: at.d, d: at.d }); } // 站在队伍身后，不挨对面的血条
      g.alpha = 0;
      show.enter('relief', 0);
      const names = e.heals.map((x) => nm(x.target)).join('、');
      log(`${e.name}接力：${names}各回三成气血`);
      const lent = '土地助阵，全队回气血', stay = Promise.all([wait(1300), waitReal(readMs(lent) * pace.base)]);
      word('relief', lent);
      await Promise.all(e.heals.map((x, k) => wait(420 + k * 90).then(() => {
        const p = pt(x.target); fx.heal(p.x, p.y); float(x.target, `+${x.amount}`, 'heal');
      })));
      audio.sfx('heal');
      paintAll(e.snap);
      await stay;
      const p = pt('relief'); fx.smoke(p.x, p.y, { count: 14 });
      await stage.tween(g, { alpha: 0 }, 260);
      stage.removeUnit('relief');
      root.dataset.guest = '';
    } else if (e.t === 'summon') {
      const u = unitById(state, e.unit);
      // 首领往空出来的位上掷一团火，新的一个从火里站起来：不是倒下的那个又活了
      mount(u);
      els.get(e.unit).root.classList.add('gone'); // 人还没到，血条先不亮
      stage.focus([e.actor, e.unit], 1.08, 260, { ease: 'out' });
      await (show.missile(e.actor, e.unit, 'fire') ?? wait(200));
      const s = stage.unit(e.unit), p = pt(e.unit);
      stage.playSheet('fire', { X: s.hx, d: s.hd - 0.3, z: 0, face: s.face, h: s.stand * 1.9 }, 620); fx.fire(p.x, p.y, true); audio.sfx('firefx');
      log(`${u.name}赶来`);
      els.get(e.unit).root.classList.remove('gone');
      Object.assign(s, { sy: 0.2, sx: 1.2, flash: [1, 0.62, 0.24], flashA: 1 });
      stage.tween(s, { alpha: 1 }, 120); stage.tween(s, { flashA: 0 }, 640);
      await stage.tween(s, { sy: 1, sx: 1 }, 420, 'back');
      buildOrder(actionQueue(state));
      await wait(260);
      stage.wide(320);
    } else if (e.t === 'revive') {
      const el = els.get(e.target);
      el.root.classList.remove('dead', 'gone', 'fallen');
      paint(e.target, e.snap?.[e.target]);
      const p = pt(e.target); fx.heal(p.x, p.y); audio.sfx('heal');
      float(e.target, sign('life', { dir: 'up' }));
      await show.rise(e.target);
    } else if (e.t === 'caught') {
      const el = els.get(e.target), u = stage.unit(e.target);
      const p = pt(e.target); fx.ring(p.x, p.y, { el: '金', r: 110, life: 0.5, squash: 0.5 }); fx.sparks(p.x, p.y, ['#fff3b0', '#f2c94c', '#fff'], 22);
      audio.sfx('levelup');
      float(e.target, opPic('item', 'buyaosheng')); word(e.target, '捆住了', 24);
      u.pivot = u.stand * 0.5;
      await stage.tween(u, { size: 0.08, rot: 4, z: 0.8, alpha: 0.2 }, 520, 'in2');
      u.alpha = 0;
      el.root.classList.add('dead', 'gone');
      log(`${nm(e.target)}被捕妖绳收服，取胜后带回`);
    } else if (e.t === 'catch_fail') {
      const p = pt(e.target); fx.ring(p.x, p.y, { el: '金', r: 90, life: 0.35, squash: 0.5 });
      show.hit(e.target, 0.5);
      float(e.target, crossed(opPic('item', 'buyaosheng'))); word(e.target, '挣开了', 24);
      await wait(360);
    }
  }

  // ---------- 题字：只有报名与三扇 ----------
  // 首领头一回登场报个名，全局各一次；半路杀到的哪吒也报
  function nameplate(key) {
    if (!NAMED[key] || !firstTime(`name-${key}`)) return;
    const el = h('div.nameplate', { data: { ui: 'nameplate', who: key, lettering: '' } }, NAMED[key]), stay = holdFor(1300, NAMED[key]);
    el.style.animationDuration = `${stay}ms`;
    root.append(el);
    setTimeout(() => el.remove(), stay);
  }
  // 真扇三扇：扇过以后山上是什么光景，画上题四个字
  async function fanCard(n) {
    const name = ['', '一扇息火', '二扇生风', '三扇落雨'][n], stay = holdFor(1500, name);
    const el = h('div.fan-card', { data: { ui: 'fan-card', stage: n } }, h('img', { src: uiArt(`fan-${n}`), alt: '' }), h('b', { data: { lettering: '' } }, name));
    el.style.animationDuration = `${stay + ms(300)}ms`;
    root.append(el);
    setTimeout(() => el.remove(), stay + ms(300));
    await waitReal(stay);
  }

  // 特写时收起血条与头顶标记，画面只留人与扇
  async function solo(run) { root.classList.add('solo'); try { return await run(); } finally { root.classList.remove('solo'); } }

  async function playAction(e, group) {
    const actor = unitById(state, e.actor);
    const el5 = actor.element, col = EL_RGB[el5];
    log(`${actor.name}：${e.name}`);
    audio.sfx(e.basic ? 'thud' : 'skill', { volume: 0.55 });
    const impacts = group.filter((g) => IMPACT.has(g.t));
    const after = group.filter((g) => !IMPACT.has(g.t));
    const targets = e.targets.filter((id) => els.has(id));
    const kill = group.some((g) => g.t === 'death' && !g.rout), crit = impacts.some((g) => g.crit);
    for (const g of group) if ((g.t === 'death' && !g.rout) || g.t === 'phase') { const u = stage.unit(g.unit); if (u) u.dying = true; } // 致命一击：挨打的姿势接着倒下，中间不再站直
    const big = crit || kill || (!e.basic && BIG_SKILLS.has(e.name));
    const playImpacts = async (gap = 70) => { await Promise.all(impacts.map((g, i) => wait(i * gap).then(() => showImpact(g, e)))); };
    const foeSide = actor.side === 'party' ? 'enemy' : 'party';
    if (!targets.length) { await show.cast(e.actor, col); await playImpacts(); } else if (e.kind === 'phy' && e.area === 'enemy' && e.fx !== 'gale') {
      const first = impacts.find((g) => g.t === 'damage' || g.t === 'miss');
      await show.lunge(e.actor, first?.target ?? targets[0], () => { playImpacts(); if (e.fx === 'quake') { const p = pt(targets[0], 'feet'); fx.ring(p.x, p.y, { el: '土', r: 200, squash: 0.35 }); quake(7); } }, { heavy: !!e.heavy, big, kill });
      await wait(Math.max(0, impacts.length * 70 - 100));
    } else if (e.kind === 'phy' && e.fx !== 'gale') {
      const us = targets.map((id) => stage.unit(id));
      const X = us.reduce((n, u) => n + u.hx, 0) / us.length, d = us.reduce((n, u) => n + u.hd, 0) / us.length;
      const dir = actor.side === 'party' ? -1 : 1, view = stage.camera.view;
      await show.lunge(e.actor, { X: X - dir * 0.6, d: d - 0.35, half: 0.5 }, () => {
        const xs = targets.map((id) => pt(id).x), cy = targets.reduce((n, id) => n + pt(id).y, 0) / targets.length, pad = 80 * view.k * (view.tall ? 0.5 : 1);
        fx.sweep(dir < 0 ? Math.max(...xs) + pad : Math.min(...xs) - pad, dir < 0 ? Math.min(...xs) - pad : Math.max(...xs) + pad, cy, { el: el5 });
        playImpacts(60);
      }, { big, kill, area: true });
      await wait(Math.max(0, impacts.length * 70 - 60));
    } else {
      if (actor.key !== 'luosha' || e.fx !== 'gale') await show.cast(e.actor, col, { big: BIG_SKILLS.has(e.name), fan: e.fx === 'gale' });
      const from = pt(e.actor);
      const hostile = targets.some((id) => unitById(state, id).side === foeSide);
      const dir = actor.side === 'enemy' ? 1 : -1;
      if (hostile) {
        if (e.fx === 'gale') {
          if (actor.key === 'luosha') await luoshaFan(actor, dir); else { fx.gale(dir); show.gust(dir, { dur: 520 }); audio.sfx('fan2', { volume: 0.6 }); await wait(300); }
        } else if (e.fx === 'wave' && targets.length > 1) {
          const roll = show.surge(e.actor, targets);
          audio.sfx('waterfx');
          if (!roll) { const xs = targets.map((id) => pt(id).x), y = pt(targets[0], 'feet').y; fx.wave(from.x, actor.side === 'party' ? Math.min(...xs) - 60 : Math.max(...xs) + 60, y - 30); }
          await wait(300);
        } else {
          const boltEl = { fire: '火', firewave: '火', ice: '水', wave: '水', gaze: '金', charm: '木', silk: '木' }[e.fx] ?? el5;
          await Promise.all(targets.map((id) => show.missile(e.actor, id, e.fx, { size: targets.length > 1 ? 0.85 : 1 })
            ?? (() => { const p = pt(id); return wait(fx.bolt(from.x, from.y, p.x, p.y, { el: boltEl, size: stage.camera.view.tall ? 11 : 17 }) * 1000); })()));
          if (big) stage.hitStop(80);
        }
      } else if (e.fx === 'ward') { for (const id of targets) { const p = pt(id); fx.ward(p.x, p.y); } audio.sfx('heal', { volume: 0.5, rate: 0.8 }); await wait(200); }
      await playImpacts();
    }
    const lastSnap = group.length ? group[group.length - 1].snap : e.snap;
    if (kill && motion && !e.basic) stage.slowmo(0.45, 260);
    for (const g of after) await playAfter(g);
    paintAll(lastSnap);
    if (e.heavy) mark(null);
    await wait(200);
  }

  // 罗刹女的「芭蕉扇风」：同一把扇子，短一些的一挥
  async function luoshaFan(actor, dir) {
    await show.quickFan(actor.id, () => {
      audio.sfx('fan2', { volume: 0.8 }); fx.gale(dir); fx.drift('leaf', dir, 20);
      show.gust(dir, { dur: 560, a: 0.9 }); show.sway('party', -0.7, 560, 40);
    });
  }

  async function playFan(e) {
    const text = [
      '假扇，扇中蹿出烈火，火妖攻势更凶',
      '一扇息火，敌方增益尽散，攻势顿挫',
      '二扇生风，全队出手加快',
      '三扇落雨，全队回血，敌阵露出破绽',
    ][e.stage];
    const who = lastItemActor && stage.unit(lastItemActor) ? lastItemActor : alive(state, 'party')[0].id;
    await solo(() => show.fan(who, e.stage, () => (e.stage > 0 ? fanCard(e.stage) : wait(900))));
    log(text);
  }

  async function playEvent(e) {
    switch (e.t) {
      case 'round': root.dataset.round = String(e.round); buildOrder(e.queue); guardCord(fieldGuardActive(state)); break;
      case 'turn': {
        setActive(e.unit);
        orderBar.querySelectorAll('.order-item').forEach((n) => { if (n.classList.contains('now')) { n.classList.remove('now'); n.classList.add('done'); } if (n.dataset.id === e.unit) n.classList.add('now'); });
        paintAll(e.snap);
        await wait(110);
        break;
      }
      case 'stunned': float(e.unit, buffFx('stun')); await wait(420); break;
      case 'finisher_hold': {
        paint(e.unit, e.snap?.[e.unit]);
        float(e.unit, sign('shield'));
        log(`${nm(e.unit)}护身退开半步，已露疲态——下回合轮到悟空时可以变化`);
        await wait(360); break;
      }
      case 'defend': {
        float(e.unit, sign('shield', { dir: 'up' }));
        if (e.mp) float(e.unit, `+${e.mp}`, 'mp', 16);
        paintAll(e.snap); await wait(420); break;
      }
      case 'protect': float(e.target, sign('shield', { dir: 'up' })); await wait(420); break;
      case 'item': {
        const u = unitById(state, e.actor);
        lastItemActor = e.actor;
        log(`${u.name}用${labels(e.item).name}`);
        audio.sfx('click');
        float(e.actor, opPic('item', e.item));
        if (!ITEMS[e.item]?.type.endsWith('fan')) await show.cast(e.actor, EL_RGB[u.element]);
        break;
      }
      case 'fan': await playFan(e); paintAll(e.snap); break;
      case 'info': {
        const why = { no_item: () => sign('bag'), revive_none: () => sign('life'), catch_none: () => opPic('item', 'buyaosheng'), catch_hp: () => opPic('item', 'buyaosheng'), fan_done: () => opPic('item', 'truefan'), fallback: () => sign('spirit') }[e.text];
        const id = e.unit && els.has(e.unit) ? e.unit : lastItemActor;
        if (why && id) float(id, crossed(why()));
        await wait(420); break;
      }
      case 'transform': {
        const p = pt(e.actor), u = stage.unit(e.actor);
        if (motion) { stage.focus([e.actor], 1.34, 240, { ease: 'out' }); stage.tween(u, { sx: 0.7, sy: 1.12, rot: 0.1, glow: 0.8, glowCol: [1, 0.9, 0.55] }, 240, 'in2'); await wait(250); }
        audio.sfx('transform'); fx.smoke(p.x, p.y, { count: 26 }); fx.flash('#fff', 0.3); stage.hitStop(60);
        paintAll(e.snap);
        Object.assign(u, { sx: 0.6, sy: 0.7, glow: 0, rot: -0.12, flash: [1, 0.96, 0.8], flashA: 0.9 });
        stage.tween(u, { flashA: 0 }, 340);
        float(e.actor, h('span.el', { data: { el: e.element } }));
        log(`悟空变作${e.name}，五行转${e.element}`);
        await stage.tween(u, { sx: 1, sy: 1, rot: 0 }, 420, 'back');
        stage.wide(360);
        await wait(260); break;
      }
      case 'form_end': {
        const p = pt(e.unit); fx.smoke(p.x, p.y, { count: 14 }); audio.sfx('transform', { volume: 0.5 });
        els.get(e.unit).root.style.setProperty('--form', 0); paintAll(e.snap); await wait(360); break;
      }
      case 'finisher':
        setActive(null);
        await solo(() => show.finisher(e.actor, e.target, (kick) => onBelly?.(kick, () => stage.crown(e.target)), () => { unmasked.add(e.actor); paint(e.actor, e.snap?.[e.actor]); }));
        break;
      case 'telegraph': {
        audio.sfx('telegraph');
        paintAll(e.snap); mark(e.target);
        const p = pt(e.unit); fx.ring(p.x, p.y, { el: '火', r: 200, life: 0.8 }); fx.sparks(p.x, p.y, ['#ff5630', '#ffd08a', '#fff'], 24); quake(5);
        log(`${nm(e.unit)}蓄力：下回合「${e.name}」锁定${e.target ? nm(e.target) : '气血最少的人'}`);
        await wait(900);
        break;
      }
      case 'assist': {
        // 哪吒踏着风火轮从右上杀到
        audio.sfx('quest');
        const g = stage.addUnit({ id: 'assist', art: e.art, side: 'party', slot: 4 }), boss = stage.unit(e.target);
        // 悬在两阵当中，题字会绕开他
        Object.assign(g, stage.camera.view.tall ? { hx: boss.hx + 1.35, hd: boss.hd - 0.2, hz: 2.05, size: 1.05 } : { hx: g.hx + 0.4, hd: boss.hd + 0.2, hz: 0.66, size: 1.05 }); Object.assign(g, { X: g.hx + 1.6, d: g.hd, z: 4.4, alpha: 0 });
        stage.tween(g, { alpha: 1 }, 140); stage.tween(g, { X: g.hx, z: g.hz }, 420, 'out');
        musterTroops(); mustered = true;
        nameplate('nezha');
        log(`${e.name}助阵，天兵到了`);
        if (motion) stage.focus(['assist'], 1.3, 520, { ease: 'out' }); // 来的是谁，先让人看清
        await wait(1900);
        if (motion) { stage.focus([e.target], 1.24, 300, { ease: 'out' }); g.smear = 0.7; g.smearX = 0.14; g.smearY = -0.05; }
        await stage.tween(g, { X: boss.hx + 1.3, z: 0.9, d: boss.hd - 0.3, rot: 0.3 }, motion ? 240 : 10, 'in2');
        g.smear = 0; stage.hitStop(150); show.punch(0.1);
        const p = pt(e.target); fx.fire(p.x, p.y, true); fx.smash(p.x, p.y + 30, { el: '火', big: true }); audio.sfx('heavy'); quake(10);
        show.hit(e.target, 1.6); float(e.target, `-${e.amount}`, 'crit');
        paintAll(e.snap);
        await wait(360);
        stage.wide(360);
        await stage.tween(g, { X: g.hx + 2, z: 5, alpha: 0, rot: -0.2 }, 420, 'in2');
        stage.removeUnit('assist');
        break;
      }
      case 'burn': {
        const p = pt(e.target); fx.fire(p.x, p.y + 40); float(e.target, `-${e.amount}`, 'burn');
        show.hit(e.target, 0.4, 1, { flash: [1, 0.6, 0.3] }); paint(e.target, e.snap?.[e.target]);
        deck.burnt();
        teach('burn', () => { const u = !destroyed && foremost(); return u ? stage.crown(u.id) : null; }, '地火每回合都烧，防御挡不住');
        break;
      }
      case 'story_exit': {
        setActive(null);
        const boss = e.kind === 'blow' ? fanHolder(state, e.actor) : unitById(state, e.actor);
        if (e.kind === 'blow') {
          const el = els.get(boss.id);
          if (!boss.alive) { el.root.classList.remove('yield', 'dead'); stage.unit(boss.id).dying = false; await show.rise(boss.id); }
          await onExit?.(e.kind);
          const hero = alive(state, 'party').find((u) => u.key === 'wukong') ?? alive(state, 'party')[0];
          if (hero) els.get(hero.id).root.classList.add('gone');
          await solo(() => show.blow(boss.id, hero?.id, () => wait(1000)));
        } else {
          // 正打着，一张压着酒杯的请帖飘到两人中间。他看一眼，收棍，跨上辟水金睛兽就走
          const u = stage.unit(e.actor), hero = stage.unit((alive(state, 'party').find((p) => p.key === 'wukong') ?? alive(state, 'party')[0]).id), img = await image(itemArt('invite'));
          const mid = { X: (u.X + hero.X) / 2, d: (u.d + hero.d) / 2 - 0.2 }, tall = stage.camera.view.tall ? 0.9 : 1.05;
          const card = stage.sprite({ img, iw: img.width, ih: img.height, cols: 2, rows: 1 }, { h: tall, stand: tall, ay: 0.5, ...mid, X: mid.X + 2.6, z: 4.2, glow: 0.25, glowCol: [1, 0.86, 0.5] });
          await stage.want(u.art, 'ride');
          audio.sfx('step'); stage.focus([u, hero], 1.12, 900);
          await stage.tween(card, { X: mid.X, z: 1.5 }, 1500, 'sine', { step: (_, k) => { card.rot = Math.sin(k * 9) * 0.34 * (1 - k * 0.7); } });
          stage.tween(card, { z: 1.42, rot: 0.05 }, 700, 'sine');
          await wait(620);
          // 棍收了
          if (motion) { await stage.tween(u, { sy: 0.95, sx: 1.03 }, 150, 'out'); await stage.tween(u, { sy: 1, sx: 1 }, 200, 'back'); }
          await stage.tween(card, { X: u.X + u.face * 0.5, z: 1.4, size: 0.5, alpha: 0 }, 420, 'in2'); card.remove();
          await onExit?.(e.kind);
          await wait(200);
          audio.sfx('quest');
          const p = pt(e.actor, 'feet'); fx.smoke(p.x, p.y - 30, { count: 26, color: '#cfeef2' });
          stage.pose(e.actor, 'ride'); u.sy = 0.9; await stage.tween(u, { sy: 1 }, 260, 'back');
          await wait(420);
          log('牛魔王罢战赴宴');
          els.get(e.actor).root.classList.add('gone');
          u.face = -1;
          await stage.tween(u, { X: u.hx - 8, d: u.hd + 1.6 }, 1150, 'in2', { step: (_, k) => { u.z = Math.abs(Math.sin(k * 13)) * 0.16; u.rot = Math.sin(k * 13) * 0.03; } });
          u.alpha = 0;
        }
        break;
      }
      case 'flee': {
        if (e.ok) {
          await runOff(alive(state, 'party'));
        } else { float(e.unit, crossed(opPic('flee'))); await wait(460); }
        break;
      }
      case 'end': break;
      default:
        if (RESULT.has(e.t)) { if (IMPACT.has(e.t)) await showImpact(e, null); else await playAfter(e); }
    }
  }

  async function play(events) {
    root.dataset.phase = 'playing';
    show.lightsUp();
    for (let i = 0; i < events.length; i += 1) {
      if (destroyed) return;
      const e = events[i];
      if (e.t === 'action') {
        const group = [];
        let j = i + 1;
        while (j < events.length && RESULT.has(events[j].t)) { group.push(events[j]); j += 1; }
        await playAction(e, group);
        i = j - 1;
        continue;
      }
      if (e.t === 'buff' || e.t === 'burn' || (e.t === 'heal' && e.reinforce)) {
        // 同类事件连着来（真扇、地火、接力回血）就一起演
        const batch = [e];
        while (i + 1 < events.length && events[i + 1].t === e.t) { batch.push(events[i + 1]); i += 1; }
        if (e.t === 'burn') audio.sfx('firefx', { volume: 0.6 });
        await Promise.all(batch.map((b, k) => wait(k * 50).then(() => (b.t === 'burn' ? playEvent(b) : showImpact(b, null)))));
        paintAll(batch[batch.length - 1].snap);
        await wait(360);
        continue;
      }
      await playEvent(e);
    }
    setActive(null);
  }

  // ---------- 下令 ----------
  const deck = createConsole({ root, field, links, stage, show, state, els, labels, tutorial, canAutoAll, setActive, onFormation(signs) {
    // 全队脚下起一圈光；换来什么、拿什么换的，在下令这位头上冒一次就够
    for (const u of alive(state, 'party')) { const p = pt(u.id, 'feet'); fx.aura(p.x, p.y, '金'); }
    float(root.dataset.turn, h('span.fx-row', {}, signs));
    buildOrder(actionQueue(state));
  } });

  // ---------- 主循环 ----------
  async function loop() {
    for (const u of state.units) mount(u);
    pickBoss();
    for (const u of state.units) if (u.id === bossId) paint(u.id, { hp: u.hp, maxHp: u.maxHp, mp: u.mp, maxMp: u.maxMp, sp: u.sp, alive: u.alive, element: u.element, name: u.name, art: u.art, form: null, defending: false, charging: false, big: u.big, buffs: u.buffs });
    ro.observe(root);
    layout();
    buildOrder(actionQueue(state));
    guardCord(fieldGuardActive(state));
    if (state.battleId === 'niumowang' && !state.fanStage) { stage.env.fire = 0.8; stage.setFlames(true, 0); }
    await curtain;
    if (destroyed) return;
    audio.sfx('encounter');
    // 墨色散尽，敌人先到，我方随后，依次落地
    const seq = [...alive(state, 'enemy').sort((a, b) => Number(a.id === bossId) - Number(b.id === bossId)), ...alive(state, 'party')];
    if (motion) stage.camera.cam.z = 1.12;
    stage.wide(700, 'out');
    await Promise.all(seq.map((u, i) => show.enter(u.id, i * 105, stage.unit(u.id).stand > 2.4)));
    root.classList.add('landed');
    nameplate(unitById(state, bossId)?.key);
    tellGoal(def.goalNoRope && (labels('buyaosheng').spare || !(state.items.buyaosheng > 0)) ? def.goalNoRope : def.goal);
    for (const src of new Set([...state.units.filter((u) => u.side === 'party').flatMap((u) => [...u.skills, ...(u.hasTransform ? Object.values(FORMS).flatMap((f) => f.skills) : [])]), ...Object.keys(STUNTS)].map(skillSheet).filter(Boolean))) image(src).catch(() => {}); // 招式画等人落了地再取，不拖开场
    await wait(160);
    while (!state.over && !destroyed) {
      await play(beginRound(state));
      if (state.over || destroyed) break;
      root.dataset.phase = 'command';
      countForms();
      const boss = chargingBoss(state);
      mark(boss ? heavyTarget(state)?.id ?? null : null);
      buildOrder(actionQueue(state));
      const cmds = await deck.collect();
      if (destroyed) break;
      goalLine.classList.remove('on');
      await play(resolveRound(state, cmds));
    }
    if (destroyed) return;
    root.dataset.phase = 'over';
    root.dataset.winner = state.winner;
    for (const k of [...stage.rings.keys()]) stage.dropRing(k);
    for (const u of state.units) stage.hearth(u.id, false); // 打完了，脚下的火也收
    if (state.winner === 'party') {
      audio.sfx('victory');
      // 对面还伏着首领就不往自己人这边推，他也要在画里
      const down = state.units.some((u) => u.side === 'enemy' && YIELDS.has(u.key) && (u.alive || els.get(u.id)?.root.classList.contains('yield')) && stage.unit(u.id)?.alpha > 0);
      if (down) stage.wide(620);
      else if (motion && !stage.camera.view.tall) stage.focus(alive(state, 'party').map((u) => u.id), 1.12, 620, { lift: 0.5 });
      await wait(down ? 900 : 300); // 伏在场上的首领先让人看一眼，众人再欢呼
    } else if (state.winner === 'enemy') { audio.sfx('defeat'); stage.tween(stage.env, { sat: 0.35, grade: [0.8, 0.8, 0.86] }, 700); await wait(800); } else await wait(300);
    resolveDone(state);
  }
  // 图备好再开演：先等本场要用的立绘与底景，最多等 4 秒，读不出也照样开打
  const arts = state.units.map((u) => u.art);
  const spare = [...(def.id === 'niumowang' ? ['whitebull', 'nezha', 'tudi'] : []), ...(state.units.some((u) => u.hasTransform) ? Object.values(FORMS).map((f) => f.art) : [])];
  const ready = Promise.race([stage.load(arts, spare, { fan: state.units.some((u) => u.key === 'luosha') || [...brought].some((k) => ITEMS[k]?.type.endsWith('fan')) }), waitReal(4000)]);
  loop();

  return {
    done,
    root,
    ready,
    begin: () => beginNow(),
    // 先落账再演：gain 是这一战所得
    async victory(gain) {
      // 倒下的伙伴先扶起来，一起欢呼
      await Promise.all(state.units.filter((u) => u.side === 'party' && !u.alive).map((u) => { els.get(u.id).root.classList.remove('dead', 'fallen', 'gone'); return show.rise(u.id); }));
      await celebrate({ root, marks, stage, state, gain, pt, labels });
    },
    // 剧情里谁开口，泡挂在场上这个人头顶
    head(who) { const u = state.units.find((x) => x.key === who && stage.unit(x.id)?.alpha > 0.2) ?? (stage.unit(who) && { id: who }); return u ? stage.crown(u.id) : null; },
    // 打完以后有人走到阵前来
    async arrive(art) {
      const u = stage.addUnit({ id: art, art, side: 'enemy', slot: 0 }), x = u.hx + (stage.camera.view.tall ? 0 : 0.9);
      Object.assign(u, { X: x - 5, alpha: 0 });
      const at = performance.now();
      while (!u.frame && performance.now() - at < 3000) await waitReal(30);
      u.alpha = 1;
      for (const m of state.units) if (stage.unit(m.id)?.pose === 'cheer') stage.pose(m.id, 'idle'); // 来者不善，笑也收了
      await stage.tween(u, { X: x }, 1100, 'sine', { step: (_, k) => { u.z = Math.abs(Math.sin(k * 5 * Math.PI)) * 0.07; } });
      // 伏在地上的撑起来，躲到他背后去
      const tall = stage.camera.view.tall;
      await Promise.all(state.units.filter((m) => m.side === 'enemy').map(async (m, i) => {
        const s = stage.unit(m.id); if (!s || s.alpha < 0.5) return;
        await wait(i * 160); await show.rise(m.id);
        s.face = -1; await stage.tween(s, { X: x - (tall ? 0.5 : 1.5) - i * (tall ? 0.3 : 0.9), d: u.hd + 0.7 + i * 0.3 }, 620, 'io', { step: (_, k) => { s.z = Math.abs(Math.sin(k * 4 * Math.PI)) * 0.06; } });
        s.face = 1;
      }));
    },
    retire: () => runOff(state.units.filter((u) => u.side === 'party')),
    destroy() { destroyed = true; beginNow(); ro.disconnect(); deck.destroy(); fx.destroy(); stage.destroy(); root.remove(); },
  };
}
