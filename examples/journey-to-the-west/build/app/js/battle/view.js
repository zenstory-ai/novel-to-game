// 战斗画面：把规则引擎吐出的事件演成出招、受击、飘字，并收集玩家每回合的指令。
// 规则在 rules/battle.js；这里不改任何数值，只读状态与事件。
// 画面分三层：stage.js 画底景与人物（含镜头），fx.js 画粒子，DOM 只管名牌、点击区与指令台。

import {
  beginRound, resolveRound, alive, unitById, usableSkills, skillOf, previewDamage, relation, actionQueue,
  finisherOpen, heavyTarget, chargingBoss, switchFormation, fieldGuardActive, fanPrompt,
} from '../rules/battle.js';
import { BASIC_ATTACK, STUNTS, SKILLS, FORMS, FORMATIONS, ITEMS, BUFF_INFO, BEATS, ELEMENTS } from '../data/combat.js';
import { COACH } from '../data/story.js';
import { BOSS_KEYS, STAGES, project, ground, slotOf } from '../data/stages.js';
import { h, clear, ms, wait, pace, holdFor, waitReal, armGuard, pacer } from '../core/dom.js';
import { unitArt, uiArt, itemArt, attackArt, faceStyle } from '../data/art.js';
import { createFx } from './fx.js';
import { createStage } from './stage.js';
import { createShow, fanHolder } from './show.js';
import { audio } from '../core/audio.js';
import { settings, saveSettings, firstTime } from '../core/store.js';
import { toast } from '../ui/dialogue.js';

const YIELDS = new Set(['luosha', 'niumowang', 'whitebull']);
const IMPACT = new Set(['damage', 'miss', 'ward', 'heal', 'mp', 'buff', 'resist', 'immune']);
const RESULT = new Set([...IMPACT, 'death', 'phase', 'relief', 'summon', 'field_break', 'revive', 'caught', 'catch_fail', 'rout']);
// 会在画面上缘报名号的事件：上一条题榜没读完，先等等
const LOUD = new Set(['action', 'defend', 'protect', 'item', 'transform', 'finisher', 'telegraph', 'assist', 'story_exit', 'flee', 'end']);
const caught = (u) => u.hp / u.maxHp <= 0.4; // 捕妖绳捆得住的界线，与规则里同一条
const relText = (rel, a, d) => (rel === 'ke' ? `${a}克${d}` : rel === 'beike' ? '受克' : '');
// 五行施法阵的两色（0–1）
const EL_RGB = {
  金: [[1, 0.95, 0.68], [0.95, 0.74, 0.22]], 木: [[0.85, 1, 0.72], [0.38, 0.8, 0.4]], 水: [[0.86, 0.96, 1], [0.32, 0.68, 0.98]],
  火: [[1, 0.9, 0.6], [1, 0.42, 0.14]], 土: [[1, 0.92, 0.74], [0.82, 0.6, 0.34]],
};
// 耗法重、耗怒的招算大招：给镜头
const BIG_SKILLS = new Set([...Object.values(SKILLS).filter((s) => (s.mp ?? 0) >= 20).map((s) => s.name), ...Object.values(STUNTS).map((s) => s.name)]);

export function runBattleView(host, { state, labels, tutorial = false, canAutoAll = true, onBeat = null }) {
  state.trackSnap = true;
  const def = state.def;
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stageCanvas = h('canvas.battle-stage');
  const field = h('div.battle-field');
  const floorLine = h('i.floor-line', { data: { ui: 'floor-line' } });
  const marks = h('div.battle-marks');
  field.append(floorLine, marks);
  const fxCanvas = h('canvas.battle-fx');
  const shaker = h('div.battle-shake', {}, stageCanvas, fxCanvas, field);
  const orderBar = h('div.order.plate', { data: { ui: 'order' } });
  const roundChip = h('div.chip.plate', { data: { ui: 'round' } }, '第 1 回合');
  const formationChip = h('button.chip.plate', { type: 'button', data: { ui: 'formation' }, title: '每回合可免费换一次阵型' });
  const autoChip = h('button.chip.plate', { type: 'button', data: { ui: 'auto-all' }, title: '之后每回合全队自行出手，随时可接手' }, '挂机');
  const speedChip = h('button.chip.plate', { type: 'button', data: { ui: 'speed' } });
  const bossBar = h('div.boss-bar.hidden', { data: { ui: 'boss-bar' } });
  const top = h('div.battle-top', {}, orderBar, bossBar, h('div.battle-info', {}, roundChip, formationChip, canAutoAll && autoChip, speedChip));
  const ruleChip = def.field ? h('div.chip.plate.rule', { data: { ui: 'field-rule' } }, h('b', {}, def.field.name), def.field.short) : null;
  const place = h('div.battle-place', {}, h('div.chip.plate.where', {}, def.name), ruleChip);
  const logLine = h('div.sr-only', { role: 'log', 'aria-live': 'polite' });
  const cueBar = h('div.cmd-cue.hidden', { data: { ui: 'cue-bar' } });
  const stripText = h('span.strip-text', {}, def.name);
  const strip = h('div.cmd-strip', { data: { ui: 'strip' }, 'aria-hidden': 'true' }, stripText);
  const panelBody = h('div.cmd-inner');
  const panel = h('div.cmd-panel', { data: { ui: 'commands' } }, cueBar, panelBody);
  const brought = new Set(Object.keys(state.items).filter((k) => state.items[k] > 0)); // 开战时带着的道具
  const root = h('div.screen.battle', { data: { ui: 'battle', battle: state.battleId, phase: 'intro', round: 1, console: 'strip', bg: def.bg } }, shaker, top, place, logLine, strip, panel);
  host.append(root);
  const due = pacer();
  const stage = createStage({ canvas: stageCanvas, bg: def.bg, motion, due });
  root.dataset.renderer = stage.kind;
  const fx = createFx(fxCanvas, { due });
  fx.ambient(motion ? STAGES[def.bg]?.ambient ?? null : null);
  const show = createShow({ stage, fx, quake });

  const els = new Map();
  const unmasked = new Set(); // 从腹中跳出来的悟空已是本相，不再画成虫
  const last = {}; // 每位伙伴上一回合的指令（给「沿用」用）
  let autoAll = false, shownRound = 1, resolveDone, commandAbort = null, destroyed = false, commandPhases = 0, curWarn = null, curCoach = null, bossId = null, lastItemActor = null;
  const done = new Promise((r) => { resolveDone = r; });
  let beginNow; // 转场墨色散开以后，由调用方放人入场；没人放就自己开始
  const curtain = new Promise((r) => { beginNow = r; });

  // ---------- 布局 ----------
  // 下令时面板占去画面下缘，镜头整幅上移，把站位带让到面板之上
  // 指令台换菜单、亮不亮提示条，画面都不跟着挪：横屏的高矮由 css 定死
  // 竖屏的各级菜单高矮不一，一律按最高的那级留
  const short = () => root.clientHeight <= 440;
  const panelRoom = () => (stage.camera.view.tall ? Math.max(228, panel.offsetHeight) : panel.offsetHeight) + 8;
  const feet = () => Math.max(...state.units.map((u) => slotOf(stage.camera.view.tall, u.side, u.slot)[1]));
  const bandBottom = () => feet() + (stage.camera.view.tall ? 54 : short() ? 40 / stage.camera.view.k : 82); // 名牌、血条连同底下一行状态标签
  // 桌面矮屏装不下「最高的敌人 + 名牌 + 指令台」时，先让出状态标签那一行，别把首领的头顶进上边那条
  function headroom() {
    const { tall, k, rig } = stage.camera.view;
    if (tall || short()) return {};
    const heads = state.units.filter((u) => u.side === 'enemy').map((u) => { const s = stage.unit(u.id); return s ? project(rig, s.hx, s.hd, s.stand * s.size).y : Infinity; });
    return { barPx: top.offsetHeight, headTop: Math.min(...heads), must: feet() + 52 / k };
  }
  stage.setFraming(() => stage.camera.framing(root.dataset.console === 'open' ? panelRoom() : strip.offsetHeight + 4, bandBottom(), headroom()));
  function setConsole(mode) {
    if (root.dataset.console === mode) return;
    root.dataset.console = mode;
    stage.wide(280, 'out');
  }
  function layout() {
    stage.resize(root.clientWidth, root.clientHeight);
    root.classList.toggle('tall', stage.camera.view.tall);
    for (const u of state.units) place1(u);
    floorLine.style.top = `${stage.floorBase()}px`;
    fx.resize(); fx.setScale(stage.camera.view.tall ? 0.58 : 1);
    setPins();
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
  // 指令台随菜单换高矮，镜头跟着让位
  let panelH = 0;
  const panelRo = new ResizeObserver(() => { const n = panelRoom(); if (Math.abs(n - panelH) < 3) return; panelH = n; if (root.dataset.console === 'open') stage.wide(220, 'out'); });
  panelRo.observe(panel);
  let camSig = '';
  stage.onFrame = () => {
    const m = stage.camera.matrix(), sig = `${m.z.toFixed(4)},${m.tx.toFixed(1)},${m.ty.toFixed(1)}`;
    if (sig === camSig) return;
    camSig = sig;
    field.style.transform = m.z === 1 && Math.abs(m.tx) < 0.05 && Math.abs(m.ty) < 0.05 ? 'none' : `translate(${m.tx}px, ${m.ty}px) scale(${m.z})`;
    fx.setView(m);
    root.classList.toggle('close-up', m.z > 1.08);
  };
  const pt = (id, part = 'chest') => stage.pt(id, part);

  // ---------- 单位 ----------
  function artOf(u, snap) {
    const form = snap ? snap.form : u.form?.id;
    return form ? FORMS[form].art : (snap?.art ?? u.art);
  }
  function mount(u, appear = false) {
    const hpFill = h('i.fill'), hpLag = h('i.lag'), hpText = h('b');
    const mpFill = h('i.fill'), spFill = h('i.fill');
    const elBadge = h('span.el');
    const name = h('span.unit-name');
    const tags = h('div.unit-tags');
    const plate = h('div.unit-plate', {}, h('div.row', {}, elBadge, name), h('div.bar.hp', {}, hpLag, hpFill, hpText),
      u.side === 'party' && h('div.bar.mp', {}, mpFill), u.side === 'party' && h('div.bar.sp', {}, spFill), tags);
    const pin = h('div.unit-pin');
    const hit = h('div.unit-hit');
    const rootEl = h('div.unit', { data: { id: u.id, side: u.side, key: u.key } }, hit, plate, pin);
    field.insertBefore(rootEl, marks);
    const s = stage.addUnit({ id: u.id, art: artOf(u), side: u.side, slot: u.slot });
    if (u.small) s.size = 0.74;
    s.alpha = 0;
    const el = { root: rootEl, hit, plate, hpFill, hpLag, hpText, mpFill, spFill, elBadge, name, tags, pin, art: artOf(u) };
    els.set(u.id, el);
    place1(u);
    paint(u.id, { hp: u.hp, maxHp: u.maxHp, mp: u.mp, maxMp: u.maxMp, sp: u.sp, alive: u.alive, element: u.element, name: u.name, art: u.art, form: null, defending: false, charging: false, big: u.big, buffs: u.buffs });
    if (appear) return show.enter(u.id, 0);
    return Promise.resolve();
  }

  // 首领血条单挂在上缘：同一场只挂一位（白牛现形后接着用）
  const bossEls = { name: h('b.boss-name'), el: h('span.el'), fill: h('i.fill'), lag: h('i.lag'), text: h('em'), tags: h('div.boss-tags') };
  bossBar.append(h('div.boss-head', {}, bossEls.el, bossEls.name, bossEls.text), h('div.bar.hp', {}, bossEls.lag, bossEls.fill), bossEls.tags);
  function pickBoss() {
    const keys = BOSS_KEYS[state.battleId] ?? [];
    bossId = state.units.find((u) => u.side === 'enemy' && keys.includes(u.key))?.id ?? null;
    bossBar.classList.toggle('hidden', !bossId);
    root.classList.toggle('has-boss', !!bossId);
    if (bossId) els.get(bossId)?.root.classList.add('boss');
  }

  function paint(id, s) {
    const el = els.get(id);
    const u = unitById(state, id), st = stage.unit(id);
    if (!el || !s) return;
    el.name.textContent = s.name;
    el.elBadge.dataset.el = s.element; el.elBadge.textContent = s.element;
    const hp = Math.max(0, s.hp / s.maxHp) * 100;
    el.hpFill.style.width = `${hp}%`; el.hpLag.style.width = `${hp}%`;
    el.hpText.textContent = `${s.hp}/${s.maxHp}`;
    if (u.side === 'party') { el.mpFill.style.width = `${(s.mp / Math.max(1, s.maxMp)) * 100}%`; el.spFill.style.width = `${(s.sp / 150) * 100}%`; }
    el.root.classList.toggle('low', s.alive && hp < 30);
    el.root.classList.toggle('defending', !!s.defending);
    el.root.classList.toggle('charging', !!s.charging);
    if (s.defending && s.alive) stage.tween(stage.ring(`def-${id}`, id, { kind: 2, c1: [1, 0.95, 0.7], c2: [0.96, 0.7, 0.22], sq: 0.86 }), { a: 1 }, 240); else stage.dropRing(`def-${id}`, 240);
    if (s.charging && s.alive) { st.glowCol = [1, 0.2, 0.06]; if (st.glow < 0.5) stage.tween(st, { glow: 0.62 }, 400); stage.tween(stage.ring(`chg-${id}`, id, { kind: 3, c1: [1, 0.62, 0.36], c2: [0.95, 0.16, 0.06] }), { a: 0.95 }, 260); } else { if (st.glow > 0 && !s.charging) stage.tween(st, { glow: 0 }, 260); stage.dropRing(`chg-${id}`); }
    const form = unmasked.has(id) ? null : s.form, art = form ? FORMS[form].art : s.art;
    if (art !== el.art) { el.art = art; stage.setArt(id, art); place1(u); }
    clear(el.tags);
    const tags = [];
    if (form) tags.push(h('span.tag.form', {}, FORMS[form].name));
    if (s.charging) tags.push(h('span.tag.rage', {}, '蓄力'));
    const fin = def.finisher;
    if (fin && u.key === fin.boss && s.alive && s.hp / s.maxHp <= fin.hpBelow) tags.push(h('span.tag.weary', { data: { ui: 'weary' } }, '疲态·可智取'));
    const seen = new Map();
    for (const b of s.buffs) { const e = seen.get(b.id) ?? { n: 0, turns: 0 }; e.n += 1; e.turns = Math.max(e.turns, b.turns); seen.set(b.id, e); }
    for (const [bid, e] of seen) {
      const info = BUFF_INFO[bid]; if (!info) continue;
      const good = info.good === (u.side === 'party') || (bid === 'enrage');
      const text = bid === 'enrage' ? `狂暴×${e.n}` : `${info.name}${e.turns < 50 ? `·${e.turns}` : ''}`;
      tags.push(h(`span.tag.${bid === 'enrage' ? 'rage' : good ? 'good' : 'bad'}`, {}, text));
    }
    if (id === bossId) {
      bossEls.name.textContent = s.name; bossEls.el.dataset.el = s.element; bossEls.el.textContent = s.element;
      bossEls.fill.style.width = `${hp}%`; bossEls.lag.style.width = `${hp}%`; bossEls.text.textContent = `${s.hp}/${s.maxHp}`;
      clear(bossEls.tags).append(...tags);
      bossBar.classList.toggle('down', !s.alive);
    } else el.tags.append(...tags);
    if (!s.alive && !el.root.classList.contains('yield')) el.root.classList.add('dead');
    if (s.alive) el.root.classList.remove('dead', 'gone', 'fallen');
  }
  const paintAll = (snap) => { if (snap) for (const id of Object.keys(snap)) if (els.has(id)) paint(id, snap[id]); };

  function setPins() {
    for (const [id, el] of els) {
      clear(el.pin);
      const u = unitById(state, id);
      if (!u?.alive) continue;
      if (el.queued) el.pin.append(h('span.pin.queued', {}, el.queued));
      if (el.rel) el.pin.append(h(`span.pin.${el.rel}`, {}, el.rel === 'ke' ? '克制' : '受克'));
    }
    const boss = chargingBoss(state);
    const marked = boss ? heavyTarget(state) : null;
    if (marked && els.get(marked.id)) els.get(marked.id).pin.prepend(h('span.pin.locked', { data: { ui: 'locked' } }, '被盯上'));
    placePins();
  }
  // 头顶标记不许压到别人的名牌上（会被读成是别人被盯上）：先试头顶，再往下、往两侧挪
  function placePins() {
    const boxes = [...els].filter(([, el]) => !el.root.classList.contains('dead')).map(([id, el]) => ({ id, r: el.plate.getBoundingClientRect() })).filter((b) => b.r.width);
    const hitBox = (r, taken) => boxes.some((b) => b.id !== taken.id && r.left < b.r.right + 2 && r.right > b.r.left - 2 && r.top < b.r.bottom + 2 && r.bottom > b.r.top - 2) || taken.pins.some((q) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top);
    const placed = [];
    for (const [id, el] of els) {
      el.pin.style.translate = '';
      if (!el.pin.firstChild) continue;
      const r0 = el.pin.getBoundingClientRect(), hgt = parseFloat(el.root.style.getPropertyValue('--h')) || 100, wid = parseFloat(el.root.style.getPropertyValue('--w')) || 60;
      const tries = [[0, 0], [0, hgt * 0.16], [0, hgt * 0.32], [wid * 0.5, hgt * 0.12], [-wid * 0.5, hgt * 0.12], [0, hgt * 0.5], [wid * 0.6, hgt * 0.4], [-wid * 0.6, hgt * 0.4]];
      const W = root.clientWidth, base = root.getBoundingClientRect().left;
      let pick = null;
      for (const [dx, dy] of tries) {
        const lx = Math.max(4, Math.min(W - r0.width - 4, r0.left - base + dx)) - (r0.left - base);
        const r = { left: r0.left + lx, right: r0.right + lx, top: r0.top + dy, bottom: r0.bottom + dy };
        if (!hitBox(r, { id, pins: placed })) { pick = [lx, dy, r]; break; }
      }
      pick ??= [0, hgt * 0.3, r0];
      el.pin.style.translate = `calc(-50% + ${pick[0]}px) ${pick[1]}px`;
      placed.push(pick[2]);
    }
  }
  function setActive(id) {
    for (const [k, el] of els) el.root.classList.toggle('active', k === id);
    if (!id) { stage.dropRing('active'); return; }
    const party = unitById(state, id)?.side === 'party';
    const r = stage.ring('active', id, party ? { kind: 0, c1: [1, 0.93, 0.6], c2: [0.98, 0.7, 0.2] } : { kind: 0, c1: [1, 0.72, 0.5], c2: [0.9, 0.24, 0.12] });
    stage.tween(r, { a: 1 }, 180);
  }

  // ---------- 小工具 ----------
  const noteAt = new Map(); // 同一位连着飘两条字，后一条往上让一行
  function float(id, text, cls = 'dmg', dy = 0) {
    const p = pt(id, 'chest');
    if (cls === 'note' || cls === 'burn') { const l = noteAt.get(id), now = performance.now(), n = l && now - l.t < 520 ? l.n + 1 : 0; noteAt.set(id, { t: now, n }); dy -= n * (stage.camera.view.tall ? 19 : 27); }
    const el = h(`div.float.${cls}`, {}, text);
    el.style.left = `${p.x + (Math.random() - 0.5) * 30}px`; el.style.top = `${p.y - 30 + dy}px`;
    el.style.animationDuration = `${Math.max(380, ms(1050))}ms`;
    marks.append(el);
    setTimeout(() => el.remove(), Math.max(400, ms(1100)));
  }
  function stamp(id, text, cls = '') {
    const p = pt(id, 'head');
    const el = h(`div.stamp${cls ? `.${cls}` : ''}`, {}, text);
    el.style.left = `${p.x + (stage.camera.view.tall ? 26 : 52)}px`; el.style.top = `${p.y - (stage.camera.view.tall ? 58 : 40)}px`;
    el.style.animationDuration = `${Math.max(420, ms(1100))}ms`;
    marks.append(el);
    setTimeout(() => el.remove(), Math.max(440, ms(1150)));
  }
  let calloutEl = null;
  function callout(u, text, sub = '') {
    calloutEl?.remove();
    calloutEl = h(`div.callout${u.side === 'enemy' ? '.enemy' : ''}`, {}, h('div.face', { style: faceStyle(els.get(u.id)?.art ?? u.art) }), h('span', {}, text), sub && h('small', {}, sub));
    root.append(calloutEl);
    const mine = calloutEl;
    setTimeout(() => { if (mine === calloutEl) { mine.remove(); calloutEl = null; } else mine.remove(); }, Math.max(500, ms(1200)));
  }
  // 天兵合围：两队驾云从两侧压上来，封在场子最远处，直到这一战打完
  function musterTroops() {
    const { rig, tall } = stage.camera.view;
    for (const [x, y, from, face, size] of tall ? [[96, 262, -1.6, 1, 2.5], [318, 262, 1.6, -1, 2.5]] : [[196, 432, -4, 1, 3], [1064, 432, 4, -1, 3]]) {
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
  function log(text) { logLine.textContent = text ?? ''; if (text) stripText.textContent = text; }
  const nm = (id) => unitById(state, id)?.name ?? '';
  function renderCueBar() {
    clear(cueBar);
    if (curWarn) cueBar.append(h('div.cue-pill.warn-pill', { data: { ui: 'warn' }, role: 'alert' }, curWarn));
    if (curCoach) cueBar.append(h('div.cue-pill.coach-pill', { data: { ui: 'coach' }, role: 'status' }, curCoach));
    cueBar.classList.toggle('hidden', !curWarn && !curCoach);
  }
  function warn(text) { curWarn = text || null; renderCueBar(); }
  function coach(text) { curCoach = text || null; renderCueBar(); }
  function refreshChips() {
    const f = FORMATIONS[state.formation];
    clear(formationChip).append(`阵型 · ${f.name}`);
    formationChip.disabled = state.formationSwitched || root.dataset.phase !== 'command';
    formationChip.title = `${f.gain}；${f.cost}。每回合可免费换一次，不占行动。`;
    clear(speedChip).append(settings.speed === 2 ? '加速 ×2' : '常速 ×1');
    autoChip.classList.toggle('on', autoAll);
    autoChip.textContent = autoAll ? '挂机中 · 点此接手' : '挂机';
    roundChip.textContent = `第 ${shownRound} 回合`;
    root.dataset.round = String(shownRound);
    if (ruleChip && def.field.kind === 'guard') ruleChip.classList.toggle('broken', !fieldGuardActive(state));
  }
  function buildOrder(queue, doneIds = new Set(), now = null) {
    clear(orderBar).append(h('label', {}, '出手顺序'));
    for (const id of queue) {
      const u = unitById(state, id);
      if (!u) continue;
      const item = h('div.order-item', { data: { id, side: u.side }, title: u.name }, h('div.face', { style: faceStyle(els.get(id)?.art ?? u.art) }), h('span.el', { data: { el: u.element } }, u.element));
      if (doneIds.has(id) || !u.alive) item.classList.add('done');
      if (id === now) item.classList.add('now');
      orderBar.append(item);
    }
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

  async function showImpact(e, action) {
    const target = unitById(state, e.target);
    if (e.t === 'damage') {
      impactFx(e, action?.fx ?? e.fx, e.attackEl, (action?.targets.length ?? 1) > 1);
      show.hit(e.target, e.heavy ? 1.9 : e.crit ? 1.5 : e.rel === 'ke' ? 1.25 : e.softened ? 0.6 : 1);
      const cls = e.crit ? 'crit' : e.rel === 'ke' ? 'ke' : e.rel === 'beike' ? 'weak' : 'dmg';
      float(e.target, `-${e.amount}`, cls);
      if (e.crit) { stage.hitStop(90); show.punch(0.06); stamp(e.target, '暴击'); } else if (e.combo) stamp(e.target, '连击！');
      if (e.rel === 'ke') { setTimeout(() => stamp(e.target, relText('ke', e.attackEl, e.targetEl), target.side === 'enemy' ? 'gold' : ''), e.crit ? ms(180) : 0); }
      if (e.rel === 'beike') stamp(e.target, '受克', 'grey');
      if (e.protectFor) float(e.target, `护住${nm(e.protectFor)}`, 'note', -44);
      if (e.heavy && e.softened) float(e.target, '挡住了！', 'note', -44);
      audio.sfx(e.crit ? 'crit' : e.heavy ? 'heavy' : e.rel === 'ke' ? 'ke' : 'hit', { volume: e.crit || e.heavy ? 1 : 0.8 });
      quake(e.heavy ? 11 : e.crit || e.rel === 'ke' ? 6 : 3);
      log(`${nm(e.actor)}命中${e.targetName ?? nm(e.target)}，${e.amount} 点伤害${e.rel === 'ke' ? `（${relText('ke', e.attackEl, e.targetEl)}，多打五成）` : e.rel === 'beike' ? '（受克，只剩六成六）' : ''}${e.crit ? '，暴击' : ''}`);
      if (e.rel === 'ke' && tutorial && target.side === 'enemy' && firstTime('coach-ke')) { coachHold = true; coach(COACH.ke); setTimeout(() => { coachHold = false; coach(null); }, ms(2600)); }
      if (e.crit) await wait(70);
    } else if (e.t === 'miss') {
      show.dodge(e.target);
      float(e.target, '落空', 'miss');
      log(`${nm(e.actor)}的招式被${nm(e.target)}闪开`);
    } else if (e.t === 'ward') {
      const p = pt(e.target); fx.ward(p.x, p.y, ['#fff', '#ffd08a', '#ff8a3c']);
      float(e.target, '避火符挡下', 'note');
    } else if (e.t === 'heal') {
      const p = pt(e.target); fx.heal(p.x, p.y);
      float(e.target, `+${e.amount}`, 'heal', e.regen ? -20 : 0);
      if (!e.regen) audio.sfx('heal', { volume: 0.7 });
    } else if (e.t === 'mp') {
      float(e.target, `法力 +${e.amount}`, 'mp');
    } else if (e.t === 'buff') {
      const info = BUFF_INFO[e.buff];
      const u = unitById(state, e.target);
      const good = info.good === (u.side === 'party');
      const p = pt(e.target);
      if (e.buff === 'enrage') { fx.sparks(p.x, p.y, ['#ff5630', '#ffb38a', '#fff'], 16); float(e.target, `狂暴 ×${e.stacks ?? ''}`, 'burn', -30); } else {
        fx.aura(p.x, p.y + 10, good ? '木' : '火');
        float(e.target, info.name, 'note', -30);
      }
    } else if (e.t === 'resist') float(e.target, '没中招', 'miss');
    else if (e.t === 'immune') float(e.target, '定风', 'note');
    paint(e.target, e.snap?.[e.target]);
    if (e.actor && e.actor !== e.target) paint(e.actor, e.snap?.[e.actor]);
  }

  async function playAfter(e) {
    if (e.t === 'death') {
      const u = unitById(state, e.unit);
      const el = els.get(e.unit);
      if (!el) return;
      for (const k of ['def', 'chg']) stage.dropRing(`${k}-${e.unit}`);
      if (YIELDS.has(u.key) && u.side === 'enemy') {
        el.root.classList.add('yield');
        float(e.unit, u.key === 'luosha' ? '罢手' : '伏地', 'note');
        await show.fall(e.unit, 'yield');
      } else if (e.rout) {
        // 主将认输，余众停手：人还站在原地，不倒也不散
        el.root.classList.add('yield');
        float(e.unit, '停手', 'note');
        stage.tween(stage.unit(e.unit), { gray: 0.28, bright: 0.94, sy: 0.98, rot: 0 }, 360);
        log(`${u.name}停了兵刃`);
        await wait(140);
      } else if (u.side === 'party') {
        // 伙伴倒下留在原地：侧倒、褪色，一眼看得出谁倒了，回魂时再站起来
        float(e.unit, '倒下', 'miss');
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
      await bannerLite(e.title, e.sub, 1400);
    } else if (e.t === 'field_break') {
      audio.sfx('quest');
      await bannerLite(`${e.name} · 已破`, '对面不再少受伤害');
    } else if (e.t === 'phase') {
      const el = els.get(e.unit);
      el.root.classList.remove('yield', 'dead');
      const tell = () => bannerLite(e.name, `现了原形，五行转${e.element}——克它的是${Object.keys(BEATS).find((k) => BEATS[k] === e.element)}`, 1700);
      await solo(() => show.phase(e.unit, () => { paint(e.unit, e.snap?.[e.unit]); place1(unitById(state, e.unit)); }, tell));
      buildOrder(actionQueue(state));
      show.menace(e.unit);
      await bannerDone;
      stage.wide(360);
      await onBeat?.('phase');
    } else if (e.t === 'relief') {
      // 土地接力：土地拄杖现身在队伍身后，在场伙伴逐个回血飘字，再退场
      await bannerDone;
      if (destroyed) return;
      audio.sfx('quest');
      const pic = h('div.relief', { data: { ui: 'relief' }, style: { backgroundImage: `url(${unitArt(e.art)})` } });
      root.append(pic);
      setTimeout(() => pic.remove(), Math.max(700, ms(2400)));
      const g = stage.addUnit({ id: 'relief', art: e.art, side: 'party', slot: 4 });
      if (!stage.camera.view.tall) { const at = ground(stage.camera.view.rig, 1168, 452); Object.assign(g, { hx: at.X, X: at.X, hd: at.d, d: at.d }); } // 站在队伍身后，不挨对面的血条
      g.alpha = 0;
      show.enter('relief', 0);
      const names = e.heals.map((x) => nm(x.target)).join('、');
      log(`${e.name}接力：${names}各回三成气血`);
      const text = bannerLite(`${e.name}接力`, `山神地气护阵——在场伙伴各回 ${Math.round(e.pct * 100)}% 气血`, 1500);
      await Promise.all(e.heals.map((x, k) => wait(420 + k * 90).then(() => {
        const p = pt(x.target); fx.heal(p.x, p.y); float(x.target, `+${x.amount}`, 'heal');
      })));
      audio.sfx('heal');
      paintAll(e.snap);
      await text;
      const p = pt('relief'); fx.smoke(p.x, p.y, { count: 14 });
      await stage.tween(g, { alpha: 0 }, 260);
      stage.removeUnit('relief');
    } else if (e.t === 'summon') {
      const u = unitById(state, e.unit);
      const landed = mount(u, true);
      const p = pt(e.unit); fx.fire(p.x, p.y, true); audio.sfx('firefx');
      float(e.unit, '援兵', 'note');
      await landed;
    } else if (e.t === 'revive') {
      const el = els.get(e.target);
      el.root.classList.remove('dead', 'gone', 'fallen');
      paint(e.target, e.snap?.[e.target]);
      const p = pt(e.target); fx.heal(p.x, p.y); audio.sfx('heal');
      float(e.target, '回魂', 'heal');
      await show.rise(e.target);
    } else if (e.t === 'caught') {
      const el = els.get(e.target), u = stage.unit(e.target);
      const p = pt(e.target); fx.ring(p.x, p.y, { el: '金', r: 110, life: 0.5, squash: 0.5 }); fx.sparks(p.x, p.y, ['#fff3b0', '#f2c94c', '#fff'], 22);
      audio.sfx('levelup');
      float(e.target, '收服！', 'heal');
      u.pivot = u.stand * 0.5;
      await stage.tween(u, { size: 0.08, rot: 4, z: 0.8, alpha: 0.2 }, 520, 'in2');
      u.alpha = 0;
      el.root.classList.add('dead', 'gone');
      log(`${nm(e.target)}被捕妖绳收服，取胜后带回`);
    } else if (e.t === 'catch_fail') {
      const p = pt(e.target); fx.ring(p.x, p.y, { el: '金', r: 90, life: 0.35, squash: 0.5 });
      show.hit(e.target, 0.5);
      float(e.target, '挣脱了', 'miss');
      await wait(360);
    }
  }

  // 题榜挂在画面上三分之一：横屏找一处不压人的空当（首领高大时让到右边），竖屏借顶栏的位置
  function placeBanner(el) {
    const W = root.clientWidth, w = el.offsetWidth, hgt = el.offsetHeight, y0 = el.offsetTop, y1 = y0 + hgt, view = stage.camera.view;
    if (view.tall) { root.style.setProperty('--ban-x', '50%'); return; }
    const boxes = [...stage.units.values()].filter((u) => u.alpha > 0.3).map((u) => {
      const p = stage.camera.toBase(project(view.rig, u.hx, u.hd)), px = (view.rig.F / u.hd) * view.k * u.size;
      return { l: p.x - u.half * px * 1.25, r: p.x + u.half * px * 1.25, t: p.y - (u.stand * 1.12 + (u.hz ?? 0)) * px };
    });
    const cost = (cx) => boxes.reduce((n, b) => n + Math.max(0, Math.min(cx + w / 2 + 16, b.r) - Math.max(cx - w / 2 - 16, b.l)) * Math.max(0, y1 + 8 - b.t), 0);
    let best = W / 2;
    for (let k = 0; k <= 24; k += 1) { const cx = W / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (W / 48); if (cx - w / 2 < 16 || cx + w / 2 > W - 16) continue; if (cost(cx) < cost(best) - 1) best = cx; }
    root.style.setProperty('--ban-x', `${best}px`);
  }
  // 题榜一条读完才换下一条；announce 只等亮相那一拍，后面的增益、回血趁着题榜还在就演
  let bannerDone = Promise.resolve();
  const announce = (title, sub, hold, lead = 1000) => { bannerLite(title, sub, hold); return wait(lead); };
  function bannerLite(...a) { const p = bannerDone.then(() => (destroyed ? null : hangBanner(...a))); bannerDone = p; return p; }
  async function hangBanner(title, sub = '', hold = 1100) {
    const el = h('div.banner', {}, h('b', {}, title), sub && h('span', {}, sub));
    const stay = holdFor(hold, `${title}${sub}`); // 按字数给足阅读时间
    el.style.animationDuration = `${stay + ms(500)}ms`;
    root.append(el);
    placeBanner(el);
    root.classList.add('bannered');
    await waitReal(stay);
    setTimeout(() => { el.remove(); if (!root.querySelector('.banner')) root.classList.remove('bannered'); }, ms(500));
  }

  // 特写时收起名牌与头顶标记，画面只留人与扇
  async function solo(run) { root.classList.add('solo'); try { return await run(); } finally { root.classList.remove('solo'); } }

  async function playAction(e, group) {
    const actor = unitById(state, e.actor);
    const el5 = actor.element, col = EL_RGB[el5];
    callout(actor, e.name, e.heavy ? '蓄力重击' : '');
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
    setPins();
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
    const texts = [
      ['假扇', '扇中蹿出烈火！火妖借着火势，攻势更凶'],
      ['第一扇 · 息火', '敌方增益尽散，攻势顿挫'],
      ['第二扇 · 生风', '清风助阵，全队出手加快'],
      ['第三扇 · 落雨', '甘霖疗伤，敌阵露出破绽——趁现在'],
    ][e.stage];
    root.querySelectorAll('.callout').forEach((n) => setTimeout(() => n.remove(), ms(360))); // 扇子要占到画面上缘，先让出来
    const who = lastItemActor && stage.unit(lastItemActor) ? lastItemActor : alive(state, 'party')[0].id;
    await solo(() => show.fan(who, e.stage, () => announce(texts[0], texts[1], 1500)));
    log(`${texts[0]}：${texts[1]}`);
  }

  async function playEvent(e) {
    switch (e.t) {
      case 'round': shownRound = e.round; buildOrder(e.queue); refreshChips(); break;
      case 'turn': {
        setActive(e.unit);
        const el = els.get(e.unit); if (el) el.queued = null;
        setPins();
        orderBar.querySelectorAll('.order-item').forEach((n) => { if (n.classList.contains('now')) { n.classList.remove('now'); n.classList.add('done'); } if (n.dataset.id === e.unit) n.classList.add('now'); });
        paintAll(e.snap);
        await wait(110);
        break;
      }
      case 'stunned': float(e.unit, '动弹不得', 'miss'); await wait(420); break;
      case 'finisher_hold': {
        paint(e.unit, e.snap?.[e.unit]);
        float(e.unit, '护身退开', 'note', -44);
        log(`${nm(e.unit)}护身退开半步，已露疲态——下回合轮到悟空时可以变化`);
        await wait(360); break;
      }
      case 'defend': {
        callout(unitById(state, e.unit), '防御');
        float(e.unit, e.mp ? `防御 · 法力 +${e.mp}` : '防御', 'note');
        paintAll(e.snap); await wait(420); break;
      }
      case 'protect': callout(unitById(state, e.unit), '保护', nm(e.target)); float(e.unit, `护住${nm(e.target)}`, 'note'); await wait(420); break;
      case 'item': {
        const u = unitById(state, e.actor);
        lastItemActor = e.actor;
        callout(u, labels(e.item).name, '道具');
        audio.sfx('click');
        if (!ITEMS[e.item]?.type.endsWith('fan')) await show.cast(e.actor, EL_RGB[u.element]);
        break;
      }
      case 'fan': await playFan(e); paintAll(e.snap); break;
      case 'info': {
        const map = { no_item: '行囊里没有了', revive_none: '没有倒下的伙伴', catch_none: '这个收不了', catch_hp: '气血还盛，捆不住', fan_done: '三扇已尽', fallback: '法力不够，改用普通攻击' };
        if (e.unit && els.has(e.unit)) float(e.unit, map[e.text] ?? '', 'note'); else toast(map[e.text] ?? '');
        await wait(420); break;
      }
      case 'transform': {
        callout(unitById(state, e.actor), `七十二变 · ${e.name}`);
        const p = pt(e.actor), u = stage.unit(e.actor);
        if (motion) { stage.focus([e.actor], 1.34, 240, { ease: 'out' }); stage.tween(u, { sx: 0.7, sy: 1.12, rot: 0.1, glow: 0.8, glowCol: [1, 0.9, 0.55] }, 240, 'in2'); await wait(250); }
        audio.sfx('transform'); fx.smoke(p.x, p.y, { count: 26 }); fx.flash('#fff', 0.3); stage.hitStop(60);
        paintAll(e.snap);
        Object.assign(u, { sx: 0.6, sy: 0.7, glow: 0, rot: -0.12, flash: [1, 0.96, 0.8], flashA: 0.9 });
        stage.tween(u, { flashA: 0 }, 340);
        float(e.actor, `化身为${e.element}`, 'note');
        log(`悟空变作${e.name}，五行转${e.element}`);
        await stage.tween(u, { sx: 1, sy: 1, rot: 0 }, 420, 'back');
        stage.wide(360);
        await wait(260); break;
      }
      case 'form_end': {
        const p = pt(e.unit); fx.smoke(p.x, p.y, { count: 14 }); audio.sfx('transform', { volume: 0.5 });
        paintAll(e.snap); float(e.unit, '变回本相', 'note'); await wait(360); break;
      }
      case 'finisher':
        setActive(null);
        await solo(() => show.finisher(e.actor, e.target, () => { float(e.target, '钻入腹中！', 'ke'); return bannerLite('化虫入腹', '智取胜过蛮打', 1300); }, () => { unmasked.add(e.actor); paint(e.actor, e.snap?.[e.actor]); }));
        break;
      case 'telegraph': {
        audio.sfx('telegraph');
        paintAll(e.snap); setPins();
        const p = pt(e.unit); fx.ring(p.x, p.y, { el: '火', r: 200, life: 0.8 }); fx.sparks(p.x, p.y, ['#ff5630', '#ffd08a', '#fff'], 24); quake(5);
        await bannerLite(`${nm(e.unit)}蓄力`, `下回合「${e.name}」锁定${e.target ? nm(e.target) : '气血最少的人'}：防御、补血或保护`, 1500);
        break;
      }
      case 'assist': {
        // 哪吒踏着风火轮从右上杀到
        audio.sfx('quest');
        const g = stage.addUnit({ id: 'assist', art: e.art, side: 'party', slot: 4 }), boss = stage.unit(e.target);
        // 悬在两阵当中，题字会绕开他
        Object.assign(g, stage.camera.view.tall ? { hx: boss.hx + 1.35, hd: boss.hd - 0.2, hz: 2.05, size: 1.05 } : { hx: g.hx + 0.4, hd: boss.hd + 0.2, hz: 0.66, size: 1.05 }); Object.assign(g, { X: g.hx + 1.6, d: g.hd, z: 4.4, alpha: 0 });
        stage.tween(g, { alpha: 1 }, 140); stage.tween(g, { X: g.hx, z: g.hz }, 420, 'out');
        musterTroops();
        await bannerLite(`${e.name}助阵`, '天兵四面合围', 1200);
        await onBeat?.('assist');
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
        const p = pt(e.target); fx.fire(p.x, p.y + 40); float(e.target, `地火 -${e.amount}`, 'burn');
        show.hit(e.target, 0.4, 1, { flash: [1, 0.6, 0.3] }); paint(e.target, e.snap?.[e.target]);
        break;
      }
      case 'story_exit': {
        coach(null); setActive(null);
        const boss = e.kind === 'blow' ? fanHolder(state, e.actor) : unitById(state, e.actor);
        if (e.kind === 'blow') {
          const el = els.get(boss.id);
          if (!boss.alive) { el.root.classList.remove('yield', 'dead'); stage.unit(boss.id).dying = false; float(boss.id, '挣起身来', 'note'); await show.rise(boss.id); }
          await onBeat?.('blow');
          callout(boss, '芭蕉扇', '捻诀一扇');
          const hero = alive(state, 'party').find((u) => u.key === 'wukong') ?? alive(state, 'party')[0];
          if (hero) els.get(hero.id).root.classList.add('gone');
          await solo(() => show.blow(boss.id, hero?.id, () => bannerLite('一扇吹出五万里', '', 1300)));
        } else {
          // 小妖从场外奔来传话，老牛撂下话再转身
          const u = stage.unit(e.actor), imp = stage.addUnit({ id: 'runner', art: 'yaojiang', side: 'enemy', slot: 3 });
          Object.assign(imp, { size: 0.72, X: u.hx - 4.2, hx: u.hx - 1.25, d: u.hd - 0.35, hd: u.hd - 0.35 });
          if (motion) await stage.tween(imp, { X: imp.hx }, 620, 'out', { step: (_, k) => { imp.z = Math.abs(Math.sin(k * 9)) * 0.12; } }); else imp.X = imp.hx;
          imp.z = 0;
          await onBeat?.('retreat');
          await waitReal(230); // 让位的人先站回来
          callout(boss, '罢战', '赴碧波潭之宴');
          els.get(e.actor).root.classList.add('gone');
          u.face = -1; imp.face = -1;
          stage.tween(imp, { X: imp.hx - 6, d: imp.hd + 2.6, alpha: 0 }, 900, 'in2');
          await stage.tween(u, { X: u.hx - 7, d: u.hd + 3, alpha: 0 }, 1000, 'in2');
          stage.removeUnit('runner');
          await bannerLite('牛魔王罢战赴宴', '', 1200);
        }
        break;
      }
      case 'flee': {
        if (e.ok) {
          audio.sfx('step');
          await Promise.all(alive(state, 'party').map((u) => { const s = stage.unit(u.id); s.face = 1; return stage.tween(s, { X: s.hx + 7, alpha: 0 }, 560, 'in2'); }));
        } else { float(e.unit, state.def.boss ? '此战退不得' : '没能脱身', 'miss'); await wait(460); }
        break;
      }
      case 'end': break;
      default:
        if (RESULT.has(e.t)) { if (IMPACT.has(e.t)) await showImpact(e, null); else await playAfter(e); }
    }
  }

  let coachHold = false;
  async function play(events) {
    root.dataset.phase = 'playing';
    setConsole('strip');
    show.lightsUp();
    refreshChips();
    for (let i = 0; i < events.length; i += 1) {
      if (destroyed) return;
      const e = events[i];
      if (LOUD.has(e.t)) { await bannerDone; if (destroyed) return; }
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
    await bannerDone;
    for (const el of els.values()) el.rel = null;
    setActive(null);
    setPins();
  }

  // ---------- 下令 ----------
  function showPreview(u, skill, target) {
    const slot = panel.querySelector('.cmd-preview');
    if (slot) clear(slot);
    if (!slot || !skill || !target) return;
    const bits = [h('i', {}, '→'), h('span', {}, target.name)];
    if (skill.mul > 0) {
      const pv = previewDamage(state, u, target, skill);
      bits.push(h('span', {}, `约 ${pv.min}–${pv.max}`));
      if (pv.rel !== 'none') bits.push(h(`span.rel-${pv.rel}`, {}, pv.rel === 'ke' ? `${u.element}克${target.element} ×1.5` : `受克 ×0.66`));
      bits.push(h('i', {}, `命中 ${Math.round(pv.hit * 100)}%`));
    }
    slot.append(...bits);
  }

  function describe(cmd) {
    if (!cmd) return '';
    switch (cmd.type) {
      case 'attack': return `攻击 → ${nm(cmd.targetId)}`;
      case 'skill': return `${skillOf({ skillLevels: {} }, cmd.skillId).name}${cmd.targetId ? ` → ${nm(cmd.targetId)}` : ''}`;
      case 'stunt': return STUNTS[cmd.stuntId].name;
      case 'defend': return '防御';
      case 'protect': return `保护 ${nm(cmd.targetId)}`;
      case 'item': return `${labels(cmd.itemId).name}${cmd.targetId ? ` → ${nm(cmd.targetId)}` : ''}`;
      case 'transform': return `变 ${FORMS[cmd.formId].name}`;
      case 'flee': return '逃跑';
      case 'auto': return '自行应战';
      default: return '';
    }
  }

  function collectCommands() {
    return new Promise((resolve) => {
      root.dataset.phase = 'command'; place.querySelector('.where')?.classList.add('hidden');
      refreshChips();
      const order = alive(state, 'party');
      const cmds = {};
      let idx = 0, cleanup = [];
      // 指令台刚亮起时不认点击：进战前连点对白、或连点上回合演出的余波，不该替头一位伙伴下令
      const guard = armGuard(panel, commandPhases === 0 ? 600 : 350);
      commandPhases += 1;
      const finish = (result) => { guard.off(); commandAbort = null; clearTargets(); show.lightsUp(); window.removeEventListener('keydown', onKey); coach(null); showPreview(null); root.dataset.turn = ''; resolve(result); };
      commandAbort = () => finish(Object.fromEntries(order.map((u) => [u.id, { type: 'auto' }])));

      function clearTargets() {
        for (const fn of cleanup) fn();
        cleanup = [];
        for (const [id, el] of els) { el.root.classList.remove('targetable', 'hover'); el.rel = null; stage.dropRing(`pick-${id}`); }
        setPins();
        showPreview(null);
      }
      function takeTurn(u) {
        setActive(u.id);
        show.spotlight([u.id], 0.26);
        setPins();
        root.dataset.turn = u.id;
      }
      function commit(u, cmd) {
        cmds[u.id] = cmd;
        els.get(u.id).queued = describe(cmd);
        audio.sfx('click');
        idx += 1;
        clearTargets();
        if (idx >= order.length) { for (const u2 of order) last[u2.key] = cmds[u2.id]; finish(cmds); } else showMain();
      }
      function back() {
        clearTargets();
        if (panel.dataset.mode !== 'main') { showMain(); return; }
        if (idx > 0) { idx -= 1; delete cmds[order[idx].id]; els.get(order[idx].id).queued = null; showMain(); }
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); back(); return; }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'PageUp' || e.key === 'PageDown') {
          const flipBtn = panel.querySelector(`.cmd-pager [data-page="${e.key === 'ArrowLeft' || e.key === 'PageUp' ? 'prev' : 'next'}"]:not(:disabled)`);
          if (flipBtn) { e.preventDefault(); flipBtn.click(); }
          return;
        }
        const n = Number(e.key);
        if (n >= 1 && n <= 9 && guard.ready()) {
          const btns = [...panel.querySelectorAll('.cmd:not(:disabled), .cmd-row:not(:disabled)')];
          if (btns[n - 1]) { e.preventDefault(); btns[n - 1].click(); }
        }
      }
      window.addEventListener('keydown', onKey);

      function who(u) {
        const wheel = h('div.wheel', { title: '金克木 · 木克土 · 土克水 · 水克火 · 火克金' }, ELEMENTS.flatMap((el, i) => [h(`span.el${u.element === el ? '.me' : ''}`, { data: { el }, title: el }, el), i < 4 ? h('span', {}, '›') : null]));
        return h('div.cmd-who', {},
          h('div.face.square', { style: faceStyle(els.get(u.id).art) }),
          h('h3', {}, u.name, h('span.el', { data: { el: u.element } }, u.element)),
          h('div.stats', {}, h('div.bar.hp', {}, h('i.fill', { style: { width: `${(u.hp / u.maxHp) * 100}%` } }), h('b', {}, `${u.hp}/${u.maxHp}`)), h('div.bar.mp', {}, h('i.fill', { style: { width: `${(u.mp / Math.max(1, u.maxMp)) * 100}%` } }), h('b', {}, `法 ${u.mp}/${u.maxMp}`)), h('div.bar.sp', {}, h('i.fill', { style: { width: `${(u.sp / 150) * 100}%` } }), h('b', {}, `怒 ${u.sp}`))),
          wheel);
      }
      function side(extra = null) {
        const win = def.winOn;
        const goal = def.finisher && finisherOpen(state) ? def.finisher.goalOpen : win && alive(state, 'enemy').some((x) => x.key === win.key) ? win.goal : def.goal;
        const rows = order.slice(0, idx).map((u) => h('div', {}, h('b', {}, u.name), describe(cmds[u.id])));
        // 子菜单里侧栏只放招式说明（已下令的人头顶有标签），主菜单才放「已下令」与「此战」，免得互相挤压截断
        return h('div.cmd-side', {}, extra, rows.length > 0 && h('h4', {}, '已下令'), h('div.queued', {}, rows), goal && h('div.goal', {}, h('h4', {}, '此战'), h('span', { data: { ui: 'battle-goal' } }, goal)));
      }
      function frame(u, mode, title, content, extra = null) {
        panel.dataset.mode = mode;
        clear(panelBody).append(who(u), h('div.cmd-main', {}, title, content), side(extra));
      }
      const previewSlot = () => h('span.cmd-preview', { data: { ui: 'preview' } });
      // 子菜单：一页排满就翻页，不出滚动条。格子里只有名字与代价，说明放在侧栏（窄屏在标题下一行）
      const elTag = (el) => h('span.el', { data: { el }, title: `五行属${el}` }, el);
      const chip = (sel, attrs, { head, label, cost = '', costCls = '', desc = '' }) => {
        const row = h(`button.cmd-row${sel}`, { type: 'button', ...attrs }, h('b', {}, head), cost && h(`em${costCls}`, {}, cost), h('span', {}, desc));
        row.info = { label, cost, costCls, desc };
        return row;
      };
      function listFrame(u, mode, text, rows, { empty = '', kind = 'pick' } = {}) {
        const cap = kind === 'target' ? 4 : matchMedia('(max-width: 700px)').matches ? 6 : 8;
        const pages = Math.max(1, Math.ceil(rows.length / cap));
        const lit = rows.findIndex((r) => r.classList.contains('glow'));
        let page = lit < 0 ? 0 : Math.floor(lit / cap);
        const grid = h('div.cmd-list', { data: { kind } });
        const details = [h('div.cmd-detail', { data: { ui: 'detail' } }), h('div.cmd-detail.inline')];
        const copy = (c) => [c].flat().map((x) => (x instanceof Node ? x.cloneNode(true) : x)); // 说明栏用副本，别把格子里的字搬走
        const setDetail = (row) => {
          for (const r of rows) r.classList.toggle('sel', r === row);
          for (const d of details) {
            clear(d);
            if (row?.info) d.append(...[h('b', {}, row.info.label), row.info.cost ? h(`em${row.info.costCls}`, {}, copy(row.info.cost)) : null, h('p', {}, copy(row.info.desc))].filter(Boolean));
          }
        };
        for (const row of rows) for (const ev of ['pointerenter', 'pointerdown', 'focus']) row.addEventListener(ev, () => setDetail(row));
        const label = h('span', {});
        const flip = (d) => { page = Math.min(pages - 1, Math.max(0, page + d)); draw(); audio.sfx('click'); };
        const prev = h('button.btn.small', { type: 'button', data: { page: 'prev' }, 'aria-label': '上一页', onclick: () => flip(-1) }, '‹');
        const next = h('button.btn.small', { type: 'button', data: { page: 'next' }, 'aria-label': '下一页', onclick: () => flip(1) }, '›');
        const pager = pages > 1 ? h('div.cmd-pager', {}, prev, label, next) : null;
        function draw() {
          const shown = rows.slice(page * cap, page * cap + cap);
          clear(grid).append(...(shown.length ? shown : [h('div.muted', {}, empty)]));
          label.textContent = `${page + 1} / ${pages}`;
          prev.disabled = page === 0;
          next.disabled = page === pages - 1;
          setDetail(shown.find((r) => r.classList.contains('glow')) ?? shown.find((r) => !r.disabled) ?? shown[0] ?? null);
        }
        const title = titleBar(u, text);
        if (pager) title.insertBefore(pager, title.querySelector('[data-cmd="back"]'));
        draw();
        frame(u, mode, title, h('div.cmd-body', {}, details[1], grid), kind === 'target' ? null : details[0]);
      }
      const titleBar = (u, text, sub = true) => h('div.cmd-title', {}, h('b', {}, u.name), h('span', {}, text), previewSlot(), (sub || idx > 0) && h('button.btn.small', { type: 'button', data: { cmd: 'back' }, onclick: sub ? () => { clearTargets(); showMain(); } : back }, sub ? '返回' : '改上一位'));

      function showMain() {
        const u = order[idx];
        takeTurn(u);
        panel.dataset.mode = 'main';
        const firstLook = tutorial && state.round === 1 && !u.expanded;
        const weary = finisherOpen(state) && u.hasTransform;
        const boss = chargingBoss(state);
        const fanDue = fanPrompt(state, Object.values(cmds));
        const btn = (key, label, iconKey, fn, { minor = false, disabled = false, glow = false, tip = '' } = {}) => h(`button.cmd${minor ? '.minor' : ''}${glow ? '.glow' : ''}`, { type: 'button', data: { cmd: key }, disabled, title: tip, onclick: fn }, iconKey && h('img', { src: iconKey.includes('/') ? iconKey : uiArt(iconKey), alt: '' }), label);
        const list = [
          btn('attack', '攻击', attackArt(u.key), () => pickTarget(u, 'enemy', BASIC_ATTACK, (t) => ({ type: 'attack', targetId: t }))),
          btn('skill', '法术', 'spell', () => showSkills(u)),
          btn('defend', '防御', 'defend', () => commit(u, { type: 'defend' }), { tip: '这回合受伤减半，回一成法力' }),
        ];
        if (!firstLook) {
          list.push(
            btn('item', '道具', 'bag', () => showItems(u), { glow: fanDue }),
            btn('special', '特技', 'special', () => showSpecial(u), { glow: weary }),
            btn('protect', '保护', null, () => pickTarget(u, 'ally-other', null, (t) => ({ type: 'protect', targetId: t }), '替谁挡这回合的单体攻击？'), { minor: true, disabled: order.length < 2, tip: '替一位伙伴挡下打向他的单体攻击，自己受七成', glow: !!boss && heavyTarget(state)?.id !== u.id }),
            repeatBtn(u, btn),
            btn('auto', '自动', null, () => commit(u, { type: 'auto' }), { minor: true, tip: def.boss ? '这一战自动只会普通攻击：不扇真扇，被盯上也不防' : '这回合让他自己拿主意' }),
            btn('flee', '逃跑', null, () => commit(u, { type: 'flee' }), { minor: true, disabled: !!def.boss, tip: def.boss ? '此战退不得' : '七成机会脱身，回场景再来' }),
          );
        } else list.push(btn('more', '全部指令', null, () => { u.expanded = true; showMain(); }, { minor: true }));
        const grid = h('div.cmd-grid', {}, list);
        frame(u, 'main', titleBar(u, '下令', false), grid);
        if (tutorial && state.round === 1) {
          const tip = { wukong: COACH.wukong1, bajie: COACH.bajie1, sha: COACH.sha1 }[u.key];
          const anchor = { wukong: 'attack', bajie: 'skill', sha: 'defend' }[u.key];
          const at = grid.querySelector(`[data-cmd="${anchor}"]`);
          at?.classList.add('glow');
          if (tip) coach(tip);
        } else if (tutorial && state.round === 2 && idx === 0 && firstTime('coach-round2')) coach(COACH.round2);
        // 决战真扇：真扇一扇未出时每次下令在底栏点明，直到有人领扇或扇出第一扇
        else if (fanDue) coach(COACH.fan);
        else if (weary && firstTime(`coach-weary-${state.seed}`)) coach(COACH.weary);
        else if (def.field?.kind === 'burn' && u.hasTransform && state.round === 1 && firstTime('coach-burn')) coach(COACH.burn);
        else if (!coachHold) coach(null);
        warn(boss ? `蓄力锁定：${heavyTarget(state)?.name ?? ''}（防御/保护）` : null);
      }

      // 「沿用」把要沿用的那条指令写在按钮上；沿用道具会再耗一件，标出余量
      function repeatBtn(u, btn) {
        if (!last[u.key]) return btn('repeat', '沿用', null, null, { minor: true, disabled: true, tip: '上回合还没有指令' });
        const c = repeatOf(u);
        const useItem = c.type === 'item';
        const left = useItem ? state.items[c.itemId] ?? 0 : 0;
        const b = btn('repeat', '沿用', null, () => commit(u, c), { minor: true, tip: `沿用：${describe(c)}${useItem ? `（再耗一件，剩 ${left}）` : ''}` });
        b.classList.add('repeat');
        if (useItem) b.classList.add('costly');
        b.append(h('small', { data: { ui: 'repeat-what' } }, `${describe(c)}${useItem ? ` · 剩${left}` : ''}`));
        return b;
      }
      function repeatOf(u) {
        const c = { ...last[u.key] };
        const t = unitById(state, c.targetId);
        if (c.type === 'skill') { const s = skillOf(u, c.skillId); if (!s || !usableSkills(u).includes(c.skillId) || s.mp > u.mp) return { type: 'attack', targetId: alive(state, 'enemy')[0].id }; }
        if (c.type === 'stunt' && u.sp < STUNTS[c.stuntId].sp) return { type: 'attack', targetId: alive(state, 'enemy')[0].id };
        if (c.type === 'item' && !(state.items[c.itemId] > 0)) return { type: 'defend' };
        // 回血、回蓝的药：对象已经满了就不再白吃一件，改为防御（按钮上照实写出）
        if (c.type === 'item' && t?.alive && ((ITEMS[c.itemId]?.type === 'heal' && t.hp >= t.maxHp) || (ITEMS[c.itemId]?.type === 'mp' && t.mp >= t.maxMp))) return { type: 'defend' };
        if (c.targetId && (!t || !t.alive)) c.targetId = (t?.side === 'party' ? u : alive(state, 'enemy')[0]).id;
        return c;
      }

      function showSkills(u) {
        coach(null);
        const rows = usableSkills(u).map((id) => {
          const s = skillOf(u, id);
          const rank = u.skillLevels?.[id] ?? 1;
          return chip('', { data: { skill: id }, disabled: s.mp > u.mp, onclick: () => castChoice(u, s, (t) => ({ type: 'skill', skillId: id, targetId: t })) },
            { head: [s.name, rank > 1 && h('span.pin.ke', {}, `${rank} 重`)], label: s.name, cost: s.mp ? `法力 ${s.mp}` : '不耗法力', desc: s.desc });
        });
        listFrame(u, 'skills', '法术', rows);
      }
      function castChoice(u, s, make) {
        if (s.target === 'enemy') pickTarget(u, 'enemy', s, make);
        else if (s.target === 'ally') pickTarget(u, 'ally', s, make);
        else commit(u, make(undefined));
      }
      function showItems(u) {
        coach(null);
        // 本场带进来的道具用完也留在原格（灰掉、写明用尽），免得后面的格子往前挪、玩家按老位置点空
        const keys = Object.keys(state.items).filter((k) => ITEMS[k] && (state.items[k] > 0 || brought.has(k))).sort((a, b) => Number(ITEMS[b].type.endsWith('fan')) - Number(ITEMS[a].type.endsWith('fan')));
        const rows = keys.map((k) => {
          const it = ITEMS[k]; const lb = labels(k);
          const fan = k === 'truefan';
          const out = !(state.items[k] > 0);
          const name = fan ? `真扇 · ${['一扇息火', '二扇生风', '三扇落雨'][state.fanStage] ?? '三扇已尽'}` : lb.name;
          const desc = out ? (fan ? '三扇都已扇出。' : '本场已用尽。') : fan ? ['散去敌方增益，敌方攻击降三成。', '全队速度提高三成。', '全队持续回血；敌方破防，且受伤多六成。'][state.fanStage] : lb.desc;
          const go = () => {
            if (it.target === 'ally') pickTarget(u, 'ally', null, (t) => ({ type: 'item', itemId: k, targetId: t }), `${lb.name}给谁？`);
            else if (it.target === 'fallen') pickTarget(u, 'fallen', null, (t) => ({ type: 'item', itemId: k, targetId: t }), '救起谁？');
            else if (it.target === 'enemy') pickTarget(u, 'catch', null, (t) => ({ type: 'item', itemId: k, targetId: t }), '捆哪一个？气血四成以下才捆得住');
            else commit(u, { type: 'item', itemId: k });
          };
          const noFallen = it.target === 'fallen' && !state.units.some((x) => x.side === 'party' && !x.alive);
          const noCatch = it.type === 'catch' && !alive(state, 'enemy').some((x) => x.catchKey);
          return chip(fan && !out ? '.glow' : '', { data: { item: k }, disabled: out || noFallen || noCatch, onclick: go },
            { head: [h('img', { src: itemArt(k), alt: '' }), name], label: name, cost: `×${state.items[k]}`, costCls: '.n', desc });
        });
        listFrame(u, 'items', '道具', rows, { empty: '行囊里没有能用的东西。' });
      }
      function showSpecial(u) {
        coach(null);
        const rows = [];
        if (u.hasTransform) {
          const foes = alive(state, 'enemy');
          for (const [fid, f] of Object.entries(FORMS)) {
            const beats = foes.filter((x) => BEATS[f.element] === x.element).length;
            const fin = finisherOpen(state) && fid === 'chongzi';
            rows.push(chip(fin ? '.glow' : '', { data: { form: fid }, disabled: u.form?.id === fid, onclick: () => commit(u, { type: 'transform', formId: fid }) },
              { head: [elTag(f.element), f.name], label: f.name, cost: ['变化 · 三回合', beats > 0 && h('span.pin.ke', {}, `克 ${beats} 敌`)], costCls: '.n',
                desc: fin ? '罗刹女已气喘：变作小虫钻进她腹中，一招取胜。' : def.finisher && fid === 'chongzi' ? `${f.desc}罗刹女气血降到四成五以下时变它，可钻进她腹中取胜。` : f.desc }));
          }
        }
        for (const [sid, st] of Object.entries(STUNTS)) {
          rows.push(chip('', { data: { stunt: sid }, disabled: u.sp < st.sp, onclick: () => castChoice(u, st, (t) => ({ type: 'stunt', stuntId: sid, targetId: t })) },
            { head: [st.name], label: st.name, cost: `愤怒 ${st.sp}`, costCls: '.sp', desc: st.desc }));
        }
        listFrame(u, 'special', u.hasTransform ? '特技 · 七十二变不耗法力，占这回合行动' : '特技 · 挨打攒愤怒', rows);
      }

      function pickTarget(u, kind, skill, make, prompt = null) {
        coach(null);
        clearTargets();
        let pool;
        if (kind === 'enemy') pool = alive(state, 'enemy');
        else if (kind === 'catch') pool = alive(state, 'enemy').filter((x) => x.catchKey).sort((a, b) => Number(caught(b)) - Number(caught(a)) || a.hp / a.maxHp - b.hp / b.maxHp); // 捆得住的排前面
        else if (kind === 'ally') pool = alive(state, 'party');
        else if (kind === 'ally-other') pool = alive(state, 'party').filter((x) => x.id !== u.id);
        else pool = state.units.filter((x) => x.side === 'party' && !x.alive && !x.caught);
        if (!pool.length) { toast('没有可选的目标'); showMain(); return; }
        const hostile = kind === 'enemy' || kind === 'catch';
        const rows = pool.map((t) => {
          const rel = hostile && skill?.mul > 0 ? relation(u.element, t.element) : 'none';
          const pv = hostile && skill?.mul > 0 ? previewDamage(state, u, t, skill) : null;
          const row = chip('', { data: { target: t.id }, onclick: () => commit(u, make(t.id)) },
            { head: [elTag(t.element), t.name], label: t.name,
              cost: [`气血 ${Math.round((t.hp / t.maxHp) * 100)}%`, rel === 'ke' && h('span.pin.ke', {}, '克制'), rel === 'beike' && h('span.pin.beike', {}, '受克')], costCls: '.n', desc: pv ? [h('i', {}, `约 ${pv.min}–${pv.max} 点`), h('i', {}, `命中 ${Math.round(pv.hit * 100)}%`)] : kind === 'catch' ? (caught(t) ? '捆得住' : '气血还盛，捆不住') : `${t.hp}/${t.maxHp}` });
          row.addEventListener('pointerenter', () => { showPreview(u, skill, t); els.get(t.id)?.root.classList.add('hover'); });
          row.addEventListener('focus', () => { showPreview(u, skill, t); els.get(t.id)?.root.classList.add('hover'); }); row.addEventListener('blur', () => els.get(t.id)?.root.classList.remove('hover'));
          row.addEventListener('pointerleave', () => els.get(t.id)?.root.classList.remove('hover'));
          return row;
        });
        listFrame(u, 'target', prompt ?? `${skill?.name ?? ''}：点选${hostile ? '敌人' : '伙伴'}`, rows, { kind: 'target' });
        for (const t of pool) {
          const el = els.get(t.id);
          if (!el) continue;
          el.root.classList.add('targetable');
          const mark = stage.ring(`pick-${t.id}`, t.id, { kind: 1, c1: hostile ? [1, 0.86, 0.5] : [0.8, 1, 0.86], c2: hostile ? [1, 0.45, 0.2] : [0.3, 0.8, 0.6] });
          stage.tween(mark, { a: 0.9 }, 160);
          if (kind === 'fallen') el.root.classList.remove('gone');
          if (hostile && skill?.mul > 0) { const rel = relation(u.element, t.element); el.rel = rel === 'none' ? null : rel; }
          const click = (ev) => { ev.stopPropagation(); commit(u, make(t.id)); };
          const enter = () => { el.root.classList.add('hover'); showPreview(u, skill, t); };
          const leave = () => el.root.classList.remove('hover');
          el.hit.addEventListener('click', click); el.hit.addEventListener('pointerenter', enter); el.hit.addEventListener('pointerleave', leave);
          cleanup.push(() => { el.hit.removeEventListener('click', click); el.hit.removeEventListener('pointerenter', enter); el.hit.removeEventListener('pointerleave', leave); if (kind === 'fallen' && !t.alive && !el.root.classList.contains('fallen')) el.root.classList.add('gone'); });
        }
        show.spotlight(pool.map((t) => t.id).concat(u.id), 0.3);
        setPins();
        if (pool.length === 1 && hostile) showPreview(u, skill, pool[0]);
      }

      showMain();
      setConsole('open');
    });
  }

  // ---------- 顶栏按钮 ----------
  formationChip.addEventListener('click', () => {
    const next = state.formation === 'tiangang' ? 'liuding' : 'tiangang';
    if (!switchFormation(state, next)) return;
    audio.sfx('quest', { volume: 0.6 });
    const f = FORMATIONS[next];
    toast(`换成${f.name}：${f.gain}；${f.cost}`);
    buildOrder(actionQueue(state));
    refreshChips();
  });
  autoChip.addEventListener('click', () => {
    autoAll = !autoAll;
    refreshChips();
    if (autoAll && commandAbort) commandAbort();
  });
  speedChip.addEventListener('click', () => {
    settings.speed = settings.speed === 2 ? 1 : 2; pace.speed = settings.speed; saveSettings(); refreshChips();
  });

  // ---------- 主循环 ----------
  async function loop() {
    for (const u of state.units) mount(u);
    pickBoss();
    for (const u of state.units) if (u.id === bossId) paint(u.id, { hp: u.hp, maxHp: u.maxHp, mp: u.mp, maxMp: u.maxMp, sp: u.sp, alive: u.alive, element: u.element, name: u.name, art: u.art, form: null, defending: false, charging: false, big: u.big, buffs: u.buffs });
    ro.observe(root);
    layout();
    refreshChips();
    buildOrder(actionQueue(state));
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
    await wait(160);
    while (!state.over && !destroyed) {
      await play(beginRound(state));
      if (state.over || destroyed) break;
      refreshChips();
      const cmds = autoAll ? Object.fromEntries(alive(state, 'party').map((u) => [u.id, { type: 'auto' }])) : await collectCommands();
      if (destroyed) break;
      clear(panelBody);
      panel.dataset.mode = 'wait';
      stripText.textContent = '交锋';
      warn(null);
      await play(resolveRound(state, cmds));
    }
    if (destroyed) return;
    root.dataset.phase = 'over';
    root.dataset.winner = state.winner;
    warn(null); coach(null);
    clear(panelBody);
    for (const el of els.values()) { el.queued = null; clear(el.pin); }
    for (const k of [...stage.rings.keys()]) stage.dropRing(k);
    stripText.textContent = state.winner === 'party' ? '得胜' : state.winner === 'enemy' ? '败北' : def.name;
    if (state.winner === 'party') {
      audio.sfx('victory');
      // 对面还伏着首领就不往自己人这边推，他也要在画里
      const down = state.units.some((u) => u.side === 'enemy' && YIELDS.has(u.key) && (u.alive || els.get(u.id)?.root.classList.contains('yield')) && stage.unit(u.id)?.alpha > 0);
      if (down) stage.wide(620);
      else if (motion && !stage.camera.view.tall) stage.focus(alive(state, 'party').map((u) => u.id), 1.12, 620, { lift: 0.5 });
      for (const [i, u] of alive(state, 'party').entries()) { const s = stage.unit(u.id); if (motion) wait(i * 90).then(async () => { for (let n = 0; n < 2; n += 1) { await stage.tween(s, { z: 0.34, sy: 1.04 }, 190, 'out'); await stage.tween(s, { z: 0, sy: 0.94 }, 170, 'in2'); await stage.tween(s, { sy: 1 }, 90); } }); }
      root.dataset.foeDown = down ? '1' : '';
      await wait(down ? 2100 : 1000); // 伏在场上的首领先让人看够，结算卡再上来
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
    // 有人就地开口：收起整套战斗界面，场上的人全都让开，不从两张立绘之间探出头来。
    // arts 空着是旁白：打完以后照样收，打到一半的旁白配着场上的动作看，不收
    aside(arts) {
      const over = root.dataset.phase === 'over', faces = arts?.length > 0;
      if (over && !arts) return; // 打完了就不再亮回来，等着撤场
      root.classList.toggle('aside', over || faces);
      for (const s of stage.units.values()) {
        if (!!s.away === faces || els.get(s.id)?.root.classList.contains('gone')) continue;
        if (faces && s.alpha < 0.5) continue; // 已经退场的不必再让，也不许再亮回来
        s.away = faces; stage.tween(s, { alpha: faces ? 0 : 1 }, 260);
      }
    },
    destroy() { destroyed = true; beginNow(); ro.disconnect(); panelRo.disconnect(); fx.destroy(); stage.destroy(); coach(null); root.remove(); },
  };
}

// 战后结算卡：标题、几行所得、可选提示与按钮。返回按下的按钮 key。
export function resultCard({ title, lost = false, foeDown = false, lines = [], hint = null, buttons }) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('overlay');
    const mask = h(`div.mask.clear${foeDown ? '.foe-down' : ''}`, { data: { ui: 'result' } },
      h(`div.result.card${lost ? '.lost' : ''}`, {}, h('h2', {}, title),
        lines.length > 0 && h('div.lines', {}, lines.map(([k, v]) => h('div', {}, h('b', {}, k), h('span', {}, v)))),
        hint && h('div.hint', {}, hint),
        h('div.row', { style: { display: 'flex', gap: '12px', justifyContent: 'center', marginTop: '18px', flexWrap: 'wrap' } }, buttons.map((b, i) => h(`button.btn${i === 0 ? '.primary' : ''}`, { type: 'button', data: { act: b.key }, onclick: () => { mask.remove(); resolve(b.key); } }, b.label)))));
    armGuard(mask, 500); // 连点最后一下出招的余波，不该顺手把结算卡点掉
    overlay.append(mask);
    queueMicrotask(() => mask.querySelector('button')?.focus({ preventScroll: true }));
  });
}
