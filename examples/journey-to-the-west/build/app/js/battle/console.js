// 下令：五枚圆牌在当前这位脚下排成一道弧，点法术、道具、特技就换成一排画。
// 指着哪一招，场上先演一遍会打到谁、掉多少；下过的令挂在各人头顶，点一下撤回。
// 这里只收集指令，字段与 rules/battle.js 约定的一致；画面、镜头与演出在 view.js。

import { alive, unitById, usableSkills, skillOf, previewDamage, relation, finisherOpen, heavyTarget, chargingBoss, switchFormation, fanPrompt } from '../rules/battle.js';
import { BASIC_ATTACK, STUNTS, FORMS, FORMATIONS, ITEMS, BEATS } from '../data/combat.js';
import { BRIEF } from '../data/brief.js';
import { h, clear, ms, glyph, armGuard, pace, calm, readMs } from '../core/dom.js';
import { attackArt, uiArt } from '../data/art.js';
import { settings, saveSettings } from '../core/store.js';
import { teach as tell, twice } from '../ui/teach.js';
import { audio } from '../core/audio.js';
import { modalOpen } from '../ui/dialogue.js';
import { input, fx, hand, peekable, hidePeek, fly } from '../ui/kit.js';
import { dragTo, holdPress } from '../ui/gesture.js';
import { opPic, cmdPic, buffFx, crossed, aimMark, heft, formPic, formFx, formWords } from './signs.js';

const caught = (u) => u.hp / u.maxHp <= 0.4; // 捕妖绳捆得住的界线，与规则里同一条
const FAN_NAMES = ['一扇息火', '二扇生风', '三扇落雨'];
const HOSTILE = new Set(['enemy', 'enemies', 'catch']);
const MANY = new Set(['enemies', 'party', 'self', 'none']); // 不必再点人的招
const OVER = ['pointerover', 'pointerleave', 'focusin'];
const RING = {
  ke: { c1: [1, 0.9, 0.4], c2: [1, 0.66, 0.04] }, foe: { c1: [1, 0.55, 0.36], c2: [0.86, 0.2, 0.08] }, ally: { c1: [0.84, 1, 0.9], c2: [0.3, 0.82, 0.62] },
  rope: { c1: [1, 0.9, 0.66], c2: [0.86, 0.6, 0.28] }, no: { c1: [0.7, 0.7, 0.7], c2: [0.4, 0.4, 0.42] },
};

export function createConsole({ root, field, links, stage, show, state, els, labels, tutorial, canAutoAll, setActive, onFormation }) {
  const def = state.def;
  const brought = new Set(Object.keys(state.items).filter((k) => state.items[k] > 0)); // 开战时带着的道具：用完也留在原位
  const last = {}; // 每位伙伴上一回合的指令，给「沿用」
  let autoAll = false, live = null, bugAt = null, round = 0, scorched = false, nudged = false; // nudged：「按住：全队自动」这一场提过了

  const row = h('div.disc-row');
  const layer = h('div.pic-row');
  const line = h('span.pic-line', { data: { ui: 'pic-line' }, role: 'status' }); // 选中那一招管什么；办不成的，写差在哪
  const repeat = h('button.disc.repeat', { type: 'button', data: { cmd: 'repeat' }, 'aria-label': '沿用上回合的指令' });
  const deck = h('div.deck', { data: { ui: 'commands', mode: 'wait' } }, row, layer, line, repeat);
  const formation = h('button.tool', { type: 'button', data: { ui: 'formation' }, 'aria-expanded': 'false', onclick: () => { if (formation.getAttribute('aria-disabled') !== 'true') openForm(card.hidden); else if (live && state.formationSwitched) refuse(); } });
  // 点阵型先摊开另一阵：换过去得什么、拿什么换，看清了再点这张才换
  const card = h('button.form-pop', { type: 'button', hidden: true, onclick: () => swapFormation() });
  const gear = h('button.tool', { type: 'button', data: { ui: 'gear' }, 'aria-label': '速度、声音与撤退', 'aria-expanded': 'false', onclick: () => openGear(pop.hidden) }, h('img', { src: uiArt('settings'), alt: '' }), h('b.tool-name', {}, '设置'));
  const speed = h('button.tool', { type: 'button', data: { ui: 'speed' }, onclick: () => { settings.speed = settings.speed === 2 ? 1 : 2; pace.speed = settings.speed; saveSettings(); refresh(); } });
  const sound = h('button.tool', { type: 'button', data: { ui: 'sound' }, onclick: () => { settings.mute = !settings.mute; if (!settings.mute && !settings.musicOn && !settings.soundOn) { settings.musicOn = true; settings.soundOn = true; } saveSettings(); audio.refresh(); refresh(); } });
  const flee = def.boss ? null : h('button.tool.hold', { type: 'button', data: { cmd: 'flee' }, 'aria-label': '按住撤退，七成机会脱身' }, h('i.hold-ring'), h('img', { src: uiArt('speed'), alt: '' }), h('b.tool-name', {}, '按住撤退'));
  const pop = h('div.gear-pop', { hidden: true }, speed, sound, flee);
  const tools = h('div.battle-tools', {}, formation, gear, pop, card);
  root.append(tools, deck);
  // 撤退要按满一圈；只点一下就让那圈走一截又退回去，看得出是要按住的。读屏的单次点击没法按住，算数
  if (flee) holdPress(flee, { onTap: () => { flee.classList.remove('tease'); void flee.offsetWidth; flee.classList.add('tease'); }, onHold: () => { openGear(false); live?.flee(); }, plain: true });
  holdPress(repeat, { onTap: () => (autoAll ? setAuto(false) : live?.again()), onHold: canAutoAll ? () => setAuto(!autoAll) : null });
  const outside = (e) => { if (!tools.contains(e.target)) { openGear(false); openForm(false); } };
  window.addEventListener('pointerdown', outside, true);

  const note = (key, name, pic) => () => ({ name, say: BRIEF[key] ?? '', pic: pic() });
  peekable(formation, 'formation', () => { const f = FORMATIONS[state.formation]; return { name: f.name, say: BRIEF[state.formation], pic: formPic(state.formation), effects: formFx(state.formation) }; });
  peekable(speed, 'speed', note('speed', '快慢', () => h('span.op-pic.icon', {}, glyph(settings.speed === 2 ? 'fast' : 'play'))));
  peekable(sound, 'sound', note('sound', '声音', () => h('span.op-pic.icon', {}, glyph(settings.mute ? 'mute' : 'speaker'))));
  if (flee) peekable(flee, 'flee', note('flee', '撤退', () => opPic('flee')));
  peekable(repeat, 'repeat', () => (autoAll || !live ? null : { name: '沿用', say: canAutoAll ? BRIEF.repeatAll : BRIEF.repeat, pic: repeat.querySelector('.op-pic')?.cloneNode(true) }));

  // 这一回合换过了，再点只答一句
  function refuse() {
    tools.querySelector('.tool-note')?.remove();
    const el = h('b.tool-note', { role: 'status' }, '每回合只能换一次');
    tools.append(el);
    setTimeout(() => el.remove(), Math.max(1600, readMs(el.textContent)) * pace.base);
  }
  function openForm(on) {
    if (on) openGear(false);
    card.hidden = !on; formation.setAttribute('aria-expanded', String(on));
    if (on && input.keys) card.focus({ preventScroll: true });
  }
  function openGear(on) { if (on) openForm(false); pop.hidden = !on; gear.setAttribute('aria-expanded', String(on)); if (on && input.keys) speed.focus({ preventScroll: true }); }
  // ---------- 阵型 ----------
  const otherForm = () => (state.formation === 'tiangang' ? 'liuding' : 'tiangang');
  function swapFormation() {
    const next = otherForm();
    openForm(false);
    if (!live || !switchFormation(state, next)) return;
    audio.sfx('quest', { volume: 0.6 });
    onFormation(formFx(next));
    refresh();
    live.redraw();
  }
  function refresh() {
    const used = state.formationSwitched, f = FORMATIONS[state.formation], to = otherForm(), g = FORMATIONS[to];
    clear(formation).append(formPic(state.formation), h('b.tool-name', {}, '阵型'));
    clear(card).append(h('span.op-pic.icon', { data: { pic: to } }, h('img', { src: uiArt(to === 'tiangang' ? 'attack' : 'defend'), alt: '' })), h('span.form-words', {}, h('b', {}, `换${g.name}`), h('span', {}, formWords(to).map((w) => h('i', {}, w)))));
    card.dataset.formation = to; card.setAttribute('aria-label', `换${g.name}：${g.gain}；${g.cost}`);
    formation.dataset.formation = state.formation;
    formation.setAttribute('aria-label', `${f.name}：${f.gain}；${f.cost}。每回合可换一次`);
    formation.setAttribute('aria-disabled', String(used || !live));
    clear(speed).append(glyph(settings.speed === 2 ? 'fast' : 'play'), h('b.tool-name', {}, settings.speed === 2 ? '两倍速' : '常速')); speed.setAttribute('aria-label', settings.speed === 2 ? '两倍速' : '常速'); speed.dataset.speed = String(settings.speed);
    clear(sound).append(glyph(settings.mute ? 'mute' : 'speaker'), h('b.tool-name', {}, settings.mute ? '已静音' : '声音')); sound.setAttribute('aria-label', settings.mute ? '已静音' : '有声'); sound.dataset.mute = settings.mute ? '1' : '0';
    if (flee) flee.setAttribute('aria-disabled', String(!live));
    repeat.classList.toggle('on', autoAll); repeat.setAttribute('aria-pressed', String(autoAll));
    if (autoAll) { clear(repeat).append(h('i.hold-ring'), h('span.op-pic.icon', { data: { pic: 'auto' } }, glyph('loop')), h('b.tool-name', {}, '停下自动')); repeat.hidden = false; } else if (!live) repeat.hidden = true;
  }
  function setAuto(on) { autoAll = on; audio.sfx('click'); refresh(); if (on) live?.autoAll(); else live?.redraw(); }

  // ---------- 摆在哪 ----------
  // 圆牌守在我方脚下同一处，换人、换层都不挪窝，手才记得住哪枚在哪；轮到谁，看他脚下那圈光。竖屏居中
  let foot = null;
  function place() {
    if (!foot) return;
    const W = root.clientWidth, tall = stage.camera.view.tall, m = stage.camera.matrix(), team = state.units.filter((u) => u.side === 'party').map((u) => stage.unit(u.id));
    const x = team.reduce((n, u) => n + stage.camera.toBase(stage.camera.at(u.hx, u.hd)).x, 0) / team.length * m.z + m.tx;
    const fit = (el, extra = 0) => { const half = el.offsetWidth / 2; return Math.round(tall ? W / 2 : Math.max(half + 14, Math.min(W - half - 14 - extra, x))); };
    const cx = fit(row, 70); // 「沿用」在不在都给它留着位置
    const low = !tall && root.clientHeight <= 440, half = layer.offsetWidth / 2; // 手机横屏：左下角让给那一行效果
    deck.style.setProperty('--cx', `${cx}px`); deck.style.setProperty('--lx', `${low ? Math.min(W - half - 14, Math.max(half + 172, x)) : fit(layer)}px`);
    deck.style.setProperty('--rx', `${cx + row.offsetWidth / 2 + 16}px`);
    placeLine();
  }
  function placeLine() {
    const on = layer.querySelector('.sel');
    if (!on || !line.textContent) return;
    const r = on.getBoundingClientRect(), b = root.getBoundingClientRect(), half = line.offsetWidth / 2;
    line.style.left = `${Math.max(half + 6, Math.min(root.clientWidth - half - 6, r.left - b.left + r.width / 2))}px`;
  }

  // ---------- 场上的预演 ----------
  const noAim = () => { for (const [id, el] of els) { el.root.classList.remove('hover', 'dim', 'short'); el.mpCut.style.width = '0'; delete el.root.dataset.ring; delete el.root.dataset.rope; delete el.hit.dataset.target; el.hit.removeAttribute('role'); el.hit.removeAttribute('tabindex'); el.hit.removeAttribute('aria-label'); el.root.classList.remove('targetable'); stage.dropRing(`pick-${id}`); if (!unitById(state, id)?.alive && !el.root.classList.contains('fallen')) el.root.classList.add('gone'); } noPreview(); };
  const noPreview = () => { for (const el of els.values()) { clear(el.sign); el.cut.style.width = '0'; el.root.classList.remove('seen'); } };
  function foretell(u, opt, list) {
    noPreview();
    for (const t of list) {
      const el = els.get(t.id), s = opt.skill;
      if (!el) continue;
      el.root.classList.add('seen');
      if (s?.mul > 0 && t.side === 'enemy') {
        const pv = previewDamage(state, u, t, s), n = Math.round((pv.min + pv.max) / 2), hp = Math.max(0, t.hp), cut = Math.min(hp, n);
        el.cut.style.left = `${((hp - cut) / t.maxHp) * 100}%`; el.cut.style.width = `${(cut / t.maxHp) * 100}%`;
        el.sign.append(h(`b.fore.${pv.rel}`, { data: { ui: 'preview' } }, `-${n}`));
        if (pv.hit < 0.8) el.sign.append(fx('eye', { n: `${Math.round(pv.hit * 100)}%` }));
      }
      const extra = s?.heal || s?.healPct || opt.item?.type === 'heal' || opt.item?.type === 'revive' ? [fx('life', { dir: 'up' })] : opt.item?.type === 'mp' ? [fx('spirit', { dir: 'up' })] : [];
      const buff = s?.buff ?? opt.item?.buff;
      if (buff) extra.push(buffFx(buff.id));
      if (opt.to === 'catch' && !caught(t)) extra.push(crossed(opPic('item', 'buyaosheng')));
      el.sign.append(...extra);
    }
  }
  const pool = (u, to) => {
    const foes = alive(state, 'enemy'), party = alive(state, 'party');
    switch (to) {
      case 'enemy': case 'enemies': return foes;
      case 'catch': return foes.filter((x) => x.catchKey).sort((a, b) => Number(caught(b)) - Number(caught(a)) || a.hp / a.maxHp - b.hp / b.maxHp); // 捆得住的排前面
      case 'ally': case 'party': return party;
      case 'ally-other': return party.filter((x) => x.id !== u.id);
      case 'fallen': return state.units.filter((x) => x.side === 'party' && !x.alive && !x.caught);
      case 'self': return [u];
      default: return [];
    }
  };
  // 画完一条令：头顶一枚小画，细线连到它对着的那个人
  function drawOrders(cmds, retract) {
    clear(links);
    for (const [id, el] of els) {
      clear(el.pin);
      const c = cmds[id], u = unitById(state, id);
      if (!c || !u?.alive) continue;
      el.pin.append(h('div.order-pin', { data: { ui: 'order-pin', op: c.type }, onclick: (e) => { e.stopPropagation(); retract(id); } }, cmdPic(c, u.key)));
      const t = c.targetId && c.targetId !== id ? stage.unit(c.targetId) : null;
      if (!t) continue;
      const tall = stage.camera.view.tall, a = stage.pt(id, tall ? 'chest' : 'head'), b = stage.pt(c.targetId, 'chest'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${a.x} ${a.y - (tall ? 0 : 14)} Q${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - 74} ${b.x} ${b.y}`);
      p.dataset.side = unitById(state, c.targetId).side;
      links.append(p);
    }
  }

  // ---------- 一回合的指令 ----------
  function collect() {
    if (autoAll) return Promise.resolve(Object.fromEntries(alive(state, 'party').map((u) => [u.id, { type: 'auto' }])));
    return new Promise((resolve) => {
      const order = alive(state, 'party'), cmds = {}, trail = [];
      let u = null, mode = 'main', opts = [], sel = -1, tapped = null, from = 'main', aimed = null, sealing = 0, hands = [];
      round += 1;
      // 圆牌刚亮起时不认点击：连点上回合演出的余波，不该替头一位伙伴下令
      const guards = [armGuard(deck, round === 1 ? 600 : 350), armGuard(field, round === 1 ? 600 : 350)];
      const ready = () => guards[0].ready() && !sealing;
      const setMode = (m) => { mode = m; deck.dataset.mode = m; root.dataset.pick = m === 'target' || m === 'ally' ? m : ''; }; // 该点人了：能点的人头顶落下一枚箭头

      const teach = (id, path) => { if (!settings.seen[`hand-${id}`]) hands.push([id, hand(id, path)]); };
      // 头一回用得着时说一句，指着该点的那样；点对了就算学会
      let tip = null;
      const over = (id) => () => { if (!live || !els.has(id)) return null; const p = stage.crown(id), el = els.get(id); return { ...p, y: p.y - (el.sign.childElementCount || el.pin.childElementCount ? 42 : 0) }; };
      const say = (by, ...a) => { const t = tell(...a); if (t) tip = { t, by }; return !!t; };
      // 特技在手机上贴着「沿用」：指它的话抬到「沿用」上头去
      const special = () => { const f = face('special')(), r = f?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: repeat.hidden || innerWidth > 700 || innerWidth > innerHeight ? r.top : Math.min(r.top, repeat.getBoundingClientRect().top), bottom: r.bottom }; };
      const hush = (by = '') => { tip?.t.stop(!!by && tip.by === by); tip = null; };
      const face = (key) => () => (live && mode === 'main' ? row.querySelector(`[data-cmd="${key}"] .disc-face`) : null);
      function remind(marked, weary) {
        const rope = state.items.buyaosheng > 0 && !labels('buyaosheng').spare && alive(state, 'enemy').find((x) => x.catchKey && caught(x));
        if (marked) {
          if (marked.id === u.id) { say('defend', 'guard', over(u.id), '点防御，少挨一半', { until: () => !!cmds[marked.id] }); return; }
          if (settings.seen['teach-guard'] && !cmds[marked.id] && !Object.values(cmds).some((c) => c.type === 'protect' && c.targetId === marked.id)) { say('protect', 'shield', over(marked.id), '把盾拖给他，替他挡', { until: () => !!cmds[u.id] }); return; }
        }
        if (weary) { say('special', 'belly', special, def.finisher.goalOpen, { until: () => mode !== 'main', each: true }); return; }
        if (scorched && u.hasTransform && u.element !== def.field.immune && say('special', 'tortoise', special, '变玄甲龟将就不怕火')) return;
        if (state.items.truefan > 0 && state.fanStage === 0 && say('item', 'truefan', face('item'), '真扇在道具里，一共三扇')) return;
        if (rope && say('item', 'rope', over(rope.id), '血少了，用捕妖绳捆它')) return;
        if (canAutoAll && !repeat.hidden && !nudged) nudged = say('repeat', 'repeat', () => (live && mode === 'main' && !repeat.hidden ? repeat : null), '按住：全队自动');
      }
      // 头一回瞄着相克的人
      function matchUp(t) {
        const rel = t?.side === 'enemy' && aimed?.skill?.mul > 0 && !(tutorial && state.round === 1) ? relation(u.element, t.element) : '', on = aimed;
        if (rel === 'ke') say('', 'ke', over(t.id), `${u.element}克${t.element}，打得更重`, { until: () => aimed !== on }); else if (rel === 'beike') say('', 'beike', over(t.id), '被它克着，打得轻', { until: () => aimed !== on });
      }
      const untaught = (learnt = '') => { for (const [id, g] of hands) g.stop(id === learnt); hands = []; };

      function finish(result) {
        clearTimeout(sealing);
        for (const g of guards) g.off();
        live = null; foot = null; aimed = null;
        untaught(); hush(); hidePeek(); openGear(false); openForm(false); noAim(); clear(links); clear(layer); clear(row); line.textContent = '';
        for (const el of els.values()) { clear(el.pin); el.root.classList.remove('bid'); }
        setMode('wait');
        window.removeEventListener('keydown', onKey);
        field.removeEventListener('click', onField);
        for (const n of OVER) field.removeEventListener(n, onOver);
        show.lightsUp();
        root.dataset.turn = '';
        refresh();
        resolve(result);
      }
      // 能点的人：脚下的圈、点击区与读屏名一起挂上
      function aim(opt, quiet = false) {
        noAim();
        aimed = opt;
        // 要花的法力：蓝条上会少掉的那一段发白；不够就整条发红
        const me = els.get(u.id);
        me.root.classList.toggle('short', opt.mp > u.mp);
        if (opt.mp > 0 && opt.mp <= u.mp) { me.mpCut.style.width = `${(opt.mp / u.maxMp) * 100}%`; me.mpCut.style.left = `${((u.mp - opt.mp) / u.maxMp) * 100}%`; }
        const list = pool(u, opt.to), hostile = HOSTILE.has(opt.to);
        for (const t of list) {
          const el = els.get(t.id);
          if (!el) continue;
          const kind = !hostile ? 'ally' : opt.to === 'catch' ? (caught(t) ? 'rope' : 'no') : opt.skill?.mul > 0 && relation(u.element, t.element) === 'ke' ? 'ke' : 'foe';
          el.root.classList.add('targetable'); el.root.dataset.ring = kind;
          if (opt.to === 'fallen') el.root.classList.remove('gone');
          if (opt.to === 'catch') el.root.dataset.rope = '1';
          el.root.classList.toggle('dim', kind === 'no');
          Object.assign(el.hit.dataset, { target: t.id });
          el.hit.setAttribute('role', 'button'); el.hit.setAttribute('tabindex', '-1');
          el.hit.setAttribute('aria-label', `${t.name}，气血 ${t.hp}/${t.maxHp}${kind === 'ke' ? '，克制' : ''}`);
          if (!quiet || kind === 'ke') stage.tween(stage.ring(`pick-${t.id}`, t.id, { kind: 1, ...RING[kind] }), { a: kind === 'ke' ? 1 : quiet ? 0 : 0.72 }, 160);
        }
        if (!quiet && hostile) matchUp(list.find((t) => els.get(t.id).root.dataset.ring === 'ke') ?? (list.length === 1 ? list[0] : null));
        if (!quiet) show.spotlight(list.map((t) => t.id).concat(u.id), 0.3);
        if (MANY.has(opt.to) || (list.length === 1 && !quiet)) foretell(u, opt, list);
        return list;
      }
      const basic = () => ({ key: 'attack', kind: 'attack', name: '攻击', skill: BASIC_ATTACK, to: 'enemy', make: (t) => ({ type: 'attack', targetId: t }) });

      function commit(cmd, learnt = '') {
        cmds[u.id] = cmd; trail.push(u.id);
        audio.sfx('click');
        untaught(learnt || cmd.type); hush(cmd.type);
        drawOrders(cmds, retract);
        const next = order.find((x) => !cmds[x.id]);
        if (next) { takeTurn(next); return; }
        // 都下完了：留一口气，这时点头顶那枚还能撤
        noAim(); clear(row); clear(layer); line.textContent = ''; repeat.hidden = true; setActive(null); setMode('sent'); root.dataset.turn = '';
        for (const x of order) els.get(x.id).root.classList.add('bid');
        sealing = setTimeout(() => { for (const x of order) last[x.key] = cmds[x.id]; finish(cmds); }, ms(600));
      }
      function retract(id) {
        if (!cmds[id]) return;
        clearTimeout(sealing); sealing = 0;
        delete cmds[id];
        const i = trail.lastIndexOf(id); if (i >= 0) trail.splice(i, 1);
        for (const el of els.values()) el.root.classList.remove('bid');
        drawOrders(cmds, retract);
        audio.sfx('click');
        takeTurn(unitById(state, id));
      }
      function takeTurn(x) { u = x; root.dataset.turn = u.id; foot = u.id; setActive(u.id); showMain(); }

      // ---------- 五枚圆牌 ----------
      // dry：里头没有一样眼下办得到的，圆牌发暗，点开还能看差多少
      function disc(key, name, img, fn, { glow = false, dry = false, arc = 0, extra = null, num = null } = {}) {
        const b = h(`button.disc${glow ? '.glow' : ''}${dry ? '.dry' : ''}`, { type: 'button', data: { cmd: key }, style: { '--arc': arc }, onclick: fn }, h('span.disc-face', {}, h('img', { src: img, alt: '', draggable: false }), extra), h('b', {}, name));
        return peekable(b, key, () => (hands.length || input.keys ? null : { name, num, say: BRIEF[key], pic: h('span.op-pic.icon', {}, h('img', { src: img, alt: '' })) }));
      }
      function showMain() {
        untaught();
        setMode('main'); from = 'main'; opts = []; sel = -1; tapped = null;
        clear(layer); line.textContent = '';
        show.spotlight([u.id], 0.2);
        const first = tutorial && state.round === 1, boss = chargingBoss(state), marked = boss ? heavyTarget(state) : null;
        const fanDue = fanPrompt(state, Object.values(cmds)), weary = finisherOpen(state) && u.hasTransform;
        const list = [
          disc('attack', '攻击', attackArt(u.key), () => (mode === 'target' && from === 'main' ? showMain() : bareAttack()), { arc: first ? 1 : 0 }),
          disc('skill', '法术', uiArt('spell'), () => openLayer('skills', skillOpts()), { arc: first ? 2 : 1, dry: idle(skillOpts()) }),
          disc('defend', '防御', uiArt('defend'), () => commit({ type: 'defend' }), { arc: first ? 1 : 2, glow: marked?.id === u.id }),
        ];
        if (!first) list.push(
          disc('item', '道具', uiArt('bag'), () => openLayer('items', itemOpts()), { arc: 1, glow: fanDue, dry: idle(itemOpts()) }),
          disc('special', '特技', uiArt('special'), () => openLayer('special', specialOpts()), { arc: 0, glow: weary && !bugAt, dry: idle(specialOpts()), num: `${u.sp}/150`, extra: h('i.rage', { data: { ui: 'rage' }, style: { '--k': Math.min(1, u.sp / 150) } }) }),
        );
        clear(row).append(...list);
        // 盾牌拖到同伴身上就是替他挡
        const shield = list[2], mates = pool(u, 'ally-other');
        if (mates.length && !first) dragTo(shield, {
          targets: () => mates.map((t) => ({ id: t.id, box: els.get(t.id).hit.getBoundingClientRect() })),
          onStart: () => { hidePeek(); untaught(); allies(); }, onOver: (id) => { for (const t of mates) els.get(t.id).root.classList.toggle('hover', t.id === id); },
          onDrop: (id) => commit({ type: 'protect', targetId: id }, 'guard'), onEnd: () => { if (live && mode === 'ally') showMain(); },
        });
        drawRepeat();
        aim(basic(), true);
        // 被盯上的是别人：直接点他就是替他挡
        if (marked && marked.id !== u.id && !cmds[marked.id]) { const el = els.get(marked.id); el.hit.dataset.target = marked.id; el.hit.setAttribute('role', 'button'); el.hit.setAttribute('tabindex', '-1'); el.root.classList.add('targetable'); }
        requestAnimationFrame(() => { if (live) place(); });
        place();
        if (input.keys) row.firstChild.focus({ preventScroll: true });
        const box = (sel2) => () => { const n = root.querySelector(sel2); return n ? [n] : null; };
        if (first) {
          if (u.key === 'wukong') teach('attack', () => { const f = alive(state, 'enemy')[0]; return f ? [els.get(f.id).hit] : null; });
          if (u.key === 'bajie') teach('skill', box('[data-cmd="skill"]'));
          if (u.key === 'sha') teach('defend', box('[data-cmd="defend"]'));
        } else {
          if (marked && marked.id !== u.id && !cmds[marked.id]) teach('guard', () => [shield, els.get(marked.id).hit]);
          remind(marked, weary);
        }
        if (weary && bugAt) { const b = bugAt; bugAt = null; const disc5 = list[4]; fly([h('img', { src: uiArt('bug'), alt: '' })], b, disc5.querySelector('.disc-face'), { size: 44 }).then(() => { b.classList.add('flown'); disc5.classList.add('glow'); }); }
      }
      function drawRepeat() {
        const c = last[u.key] ? repeatOf() : null;
        repeat.hidden = !c;
        if (!c) return;
        const left = c.type === 'item' ? state.items[c.itemId] : null;
        clear(repeat).append(h('i.hold-ring'), cmdPic(c, u.key), h('i.again', {}, glyph('loop')), ...(left == null ? [] : [h('em', {}, left)]), h('b.tool-name', {}, '沿用'));
        repeat.dataset.what = c.type;
        repeat.setAttribute('aria-label', `沿用：${describe(c)}${left == null ? '' : `，剩 ${left}`}${canAutoAll ? '。按住，全队自动' : ''}`);
      }
      const nm = (id) => unitById(state, id)?.name ?? '';
      const describe = (c) => ({ attack: () => `攻击${nm(c.targetId)}`, skill: () => `${skillOf(u, c.skillId).name}${nm(c.targetId)}`, stunt: () => STUNTS[c.stuntId].name, defend: () => '防御', protect: () => `保护${nm(c.targetId)}`, item: () => `${labels(c.itemId).name}${nm(c.targetId)}`, transform: () => FORMS[c.formId].name, flee: () => '撤退', auto: () => '自行应战' })[c.type]();
      function repeatOf() {
        const c = { ...last[u.key] }, t = unitById(state, c.targetId), foe = alive(state, 'enemy')[0].id;
        if (c.type === 'skill') { const s = skillOf(u, c.skillId); if (!s || !usableSkills(u).includes(c.skillId) || s.mp > u.mp) return { type: 'attack', targetId: foe }; }
        if (c.type === 'stunt' && u.sp < STUNTS[c.stuntId].sp) return { type: 'attack', targetId: foe };
        if (c.type === 'transform' && u.form?.id === c.formId) return { type: 'attack', targetId: foe };
        if (c.type === 'item' && !(state.items[c.itemId] > 0)) return { type: 'defend' };
        // 回血、回蓝的药：对象已经满了就不再白吃一件，改为防御
        if (c.type === 'item' && t?.alive && ((ITEMS[c.itemId]?.type === 'heal' && t.hp >= t.maxHp) || (ITEMS[c.itemId]?.type === 'mp' && t.mp >= t.maxMp))) return { type: 'defend' };
        if (c.targetId && (!t || !t.alive)) c.targetId = t?.side === 'party' ? u.id : foe;
        return c;
      }

      // ---------- 一排画 ----------
      const idle = (list) => list.every((o) => o.off);
      const skillOpts = () => usableSkills(u).map((id) => { const s = skillOf(u, id); return { key: id, kind: 'skill', name: s.name, skill: s, to: s.target, off: s.mp > u.mp, mp: s.mp, label: `${s.name}，法力 ${s.mp}。${s.desc}`, make: (t) => ({ type: 'skill', skillId: id, targetId: t }) }; });
      function itemOpts() {
        const keys = Object.keys(state.items).filter((k) => ITEMS[k] && (state.items[k] > 0 || brought.has(k))).sort((a, b) => Number(ITEMS[b].type.endsWith('fan')) - Number(ITEMS[a].type.endsWith('fan')));
        return keys.map((k) => {
          const it = ITEMS[k], lb = labels(k), n = state.items[k], fan = k === 'truefan', to = { ally: 'ally', fallen: 'fallen', enemy: 'catch' }[it.target] ?? 'none';
          return { key: k, kind: 'item', item: it, name: fan ? FAN_NAMES[state.fanStage] ?? lb.name : lb.name, brief: fan ? `truefan${state.fanStage + 1}` : k, to, n: fan ? null : n, dots: fan ? 3 - state.fanStage : null, use: true,
            off: !(n > 0) || (to !== 'none' && !pool(u, to).length), glow: fan && n > 0, label: `${lb.name}，剩 ${n}。${lb.desc}`, make: (t) => (t ? { type: 'item', itemId: k, targetId: t } : { type: 'item', itemId: k }) };
        });
      }
      function specialOpts() {
        const foes = alive(state, 'enemy'), out = [];
        if (u.hasTransform) for (const [id, f] of Object.entries(FORMS)) {
          out.push({ key: id, kind: 'form', name: f.name, el: f.element, to: 'self', off: u.form?.id === id, glow: finisherOpen(state) && id === 'chongzi', ke: foes.some((x) => BEATS[f.element] === x.element), safe: def.field?.kind === 'burn' && f.element === def.field.immune,
            label: `${f.name}，五行属${f.element}，三回合。${f.desc}`, make: () => ({ type: 'transform', formId: id }) });
        }
        for (const [id, s] of Object.entries(STUNTS)) out.push({ key: id, kind: 'stunt', name: s.name, skill: s, to: s.target, off: u.sp < s.sp, sp: s.sp, label: `${s.name}，愤怒 ${s.sp}。${s.desc}`, make: (t) => ({ type: 'stunt', stuntId: id, targetId: t }) });
        return out;
      }
      const ATTR = { skill: 'skill', item: 'item', form: 'form', stunt: 'stunt' };
      function picBtn(o, i) {
        const face = opPic(o.kind, o.key);
        const b = h(`button.op${o.glow ? '.glow' : ''}${o.ke ? '.ke' : ''}`, { type: 'button', data: { [ATTR[o.kind]]: o.key }, 'aria-label': o.label, 'aria-disabled': o.off ? 'true' : null, onclick: (e) => choose(i, e) },
          face, h(`b.op-name${o.name.length > 4 ? '.long' : ''}`, {}, o.name), o.el && h('span.el', { data: { el: o.el } }), o.safe && h('span.safe', { data: { ui: 'fire-safe' } }, crossed(h('span.el', { data: { el: '火' } }))), o.n != null && h('em', {}, o.n), o.mp > 0 && h('em', { data: { cost: 'mp' } }, o.mp), o.sp > 0 && h('em', { data: { cost: 'sp' } }, o.sp), o.sp > u.sp && h('i.rage', { data: { ui: 'need' }, style: { '--k': u.sp / o.sp } }), o.dots > 0 && h('span.dots', { data: { left: o.dots } }, Array.from({ length: o.dots }, () => h('i'))));
        b.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !b.classList.contains('sel')) look(i); }); // 真动了鼠标才算指着：刚换上来的画恰好在鼠标底下不算
        b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && layer.children[sel + 1] !== b) look(sel); });
        b.addEventListener('focus', () => { if (input.keys) { sel = i; look(i); } });
        const s = o.skill, buff = s?.buff ?? o.item?.buff;
        return peekable(b, o.key, () => (hands.length ? null : { pic: opPic(o.kind, o.key), name: o.name, say: BRIEF[o.brief ?? o.key], num: o.n ?? null,
          effects: [aimMark(o.to), s?.mul > 0 && heft(s.mul), buff && buffFx(buff.id), o.mp > 0 && fx('spirit', { n: o.off ? `${u.mp}/${o.mp}` : o.mp }), o.sp && fx('rage', { n: o.sp > u.sp ? `${u.sp}/${o.sp}` : o.sp })].filter(Boolean) }));
      }
      function openLayer(kind, list) {
        untaught(kind === 'skills' ? 'skill' : ''); hush(kind === 'items' ? 'item' : kind);
        setMode(kind); from = kind; opts = list; tapped = null;
        clear(layer).append(h('button.op.back', { type: 'button', data: { cmd: 'back' }, 'aria-label': '返回', onclick: () => showMain() }, glyph('prev')), ...opts.map(picBtn));
        layer.querySelector('[data-stunt]')?.classList.toggle('apart', kind === 'special' && u.hasTransform);
        layer.dataset.n = String(opts.length + 1);
        repeat.hidden = true;
        sel = Math.max(0, opts.findIndex((o) => o.glow && !o.off));
        if (!opts[sel]?.glow) sel = Math.max(0, opts.findIndex((o) => !o.off));
        place();
        if (opts.length) look(sel); else { noAim(); aimed = null; }
        if (input.keys) layer.children[opts.length ? sel + 1 : 0].focus({ preventScroll: true });
        if (tutorial && state.round === 1 && u.key === 'bajie' && kind === 'skills') teach('skill-pick', () => { const n = layer.querySelector('[data-skill]'); return n ? [n] : null; });
      }
      // 办不成差在哪；办得成的给空
      function lacks(o) {
        if (o.kind === 'skill') return o.off ? '法力不够' : '';
        if (o.kind === 'stunt') return o.off ? `愤怒 ${u.sp}/${o.sp}` : '';
        if (o.kind === 'form') return o.off ? '已经变成它了' : '';
        if (o.dots == null ? !(o.n > 0) : o.dots <= 0) return '用完了';
        if (o.item.type === 'catch') { const foes = pool(u, 'catch'); return !foes.length ? '没有能捆的火妖' : foes.some(caught) ? '' : '血还不够少'; }
        return o.off ? '没有人倒下' : '';
      }
      // 指着哪一张：它抬起来，底下一行写它管什么，场上照它预演
      function look(i) {
        const o = opts[i];
        if (!o) return;
        [...layer.children].forEach((b, k) => b.classList.toggle('sel', k === i + 1));
        const lack = lacks(o);
        line.textContent = lack || `${BRIEF[o.brief ?? o.key]}${o.kind === 'form' ? '，变三回合' : ''}`;
        line.dataset.lack = lack ? '1' : '';
        placeLine();
        aim(o);
      }
      function choose(i, e) {
        const o = opts[i], finger = e?.detail > 0 && input.kind === 'touch';
        sel = i; look(i);
        // 还办不成：晃一下，差在哪已写在底下
        if (o.off) { const b = layer.children[i + 1]; b.animate(calm() ? [] : [{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }], { duration: 200 }); return; }
        if (MANY.has(o.to)) {
          if (finger && tapped !== o.key) { tapped = o.key; teach('use', () => { const n = layer.children[sel + 1]; return n ? [n] : null; }); twice(() => (live ? layer.children[sel + 1] : null)); return; } // 手指第一下只看，第二下才出
          commit(o.make(o.to === 'self' && o.kind === 'stunt' ? u.id : undefined), o.key === 'jiuchipaba' ? 'skill-pick' : '');
          return;
        }
        const again = tapped === o.key && mode === 'target', foes = pool(u, o.to);
        tapped = o.key;
        if (again && foes.length === 1) { commit(o.make(foes[0].id), 'aim'); return; } // 只有一个能打的，再点这一招就是对他
        startPick(o, from);
        if (again) field.querySelectorAll('.targetable > .pick-arrow').forEach((n) => n.animate(calm() ? [] : [{ translate: '-50% 0' }, { translate: '-50% -20px' }, { translate: '-50% 0' }], { duration: 300, iterations: 2, easing: 'ease-out' })); // 又点了一遍图：还差点一个人
        if (mode === 'target') teach('aim', () => { const t = foes.find((x) => x.alive); return t ? [els.get(t.id).hit] : null; });
      }
      // 点人：左右键挑，回车定
      function startPick(o, back) {
        from = back;
        const list = aim(o);
        setMode(o.to === 'ally-other' ? 'ally' : 'target');
        if (input.keys) focusOn(list.find((t) => els.get(t.id).root.dataset.ring === 'ke') ?? list[0]);
      }
      function bareAttack() { untaught(); for (const b of row.children) b.classList.toggle('sel', b.dataset.cmd === 'attack'); startPick(basic(), 'main'); }
      function allies() { for (const b of row.children) b.classList.toggle('sel', b.dataset.cmd === 'defend'); startPick({ key: 'protect', kind: 'protect', to: 'ally-other', make: (t) => ({ type: 'protect', targetId: t }) }, 'main'); }
      const focusOn = (t) => t && els.get(t.id).hit.focus({ preventScroll: true });
      const back = () => { if (mode === 'main' || mode === 'sent') { if (trail.length) retract(trail[trail.length - 1]); return; } if (mode === 'target' && from !== 'main') { setMode(from); tapped = null; look(sel); if (input.keys) layer.children[sel + 1]?.focus({ preventScroll: true }); return; } showMain(); };

      // 场上的点击：眼下瞄着什么，就对他出什么
      // 头顶的箭头也算他身上：手指常照着箭头点
      const unitAt = (e) => { const n = e.target.closest?.('.unit-hit, .pick-arrow'); return n ? n.parentNode.dataset.id : null; };
      function onField(e) {
        const id = unitAt(e);
        if (!live) return;
        // 真扇这类不挑人的：选定以后点场上哪里都是用它，不必回头再找那张图
        if (!sealing && mode !== 'main' && aimed?.to === 'none' && !opts[sel]?.off && (id || tapped === aimed.key)) { choose(sel, e); return; }
        if (!id) return;
        const el = els.get(id), t = unitById(state, id);
        if (!el.hit.dataset.target) { if (t.side === 'party' && cmds[id]) retract(id); return; }
        if (sealing) return;
        if (mode === 'main' && t.side === 'party') { commit({ type: 'protect', targetId: id }, 'guard'); return; }
        const o = aimed;
        if (!o || opts[sel]?.off && from !== 'main') return;
        // 用掉就没了的东西，手指要点两下：那一件还没亲手选过，头一下点人只算看准
        if (o.use && input.kind === 'touch' && tapped !== o.key) { tapped = o.key; if (!MANY.has(o.to)) startPick(o, from); foretell(u, o, MANY.has(o.to) ? pool(u, o.to) : [t]); return; }
        commit(o.make(MANY.has(o.to) && !(o.to === 'self' && o.kind === 'stunt') ? undefined : id), o.kind === 'attack' ? 'attack' : o.key === 'jiuchipaba' ? 'skill-pick' : 'aim');
      }
      function onOver(e) {
        const id = unitAt(e), el = id && els.get(id);
        for (const [k, x] of els) x.root.classList.toggle('hover', k === id);
        if (!aimed || MANY.has(aimed.to)) return;
        if (el?.hit.dataset.target && (mode !== 'main' || unitById(state, id).side === 'enemy')) { foretell(u, aimed, [unitById(state, id)]); matchUp(unitById(state, id)); } else noPreview();
      }
      field.addEventListener('click', onField);
      for (const n of OVER) field.addEventListener(n, onOver);

      // ---------- 键盘 ----------
      const digits = { 1: 'attack', 2: 'skill', 3: 'defend', 4: 'item', 5: 'special' };
      function onKey(e) {
        if (modalOpen()) return;
        const at = document.activeElement;
        if (e.key === 'Escape') { e.preventDefault(); if (!pop.hidden) openGear(false); else if (!card.hidden) openForm(false); else back(); return; }
        if (!ready() || tools.contains(at)) return;
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (step) {
          e.preventDefault();
          if (mode === 'target' || mode === 'ally') {
            const list = pool(u, aimed.to).sort((a, b) => stage.pt(a.id).x - stage.pt(b.id).x), i = list.findIndex((t) => els.get(t.id).hit === at);
            focusOn(list[i < 0 ? 0 : Math.max(0, Math.min(list.length - 1, i + step))]);
          } else {
            const list = [...(mode === 'main' ? [...row.children, ...(repeat.hidden ? [] : [repeat])] : layer.children)], i = list.indexOf(at);
            list[i < 0 ? (mode === 'main' ? 0 : sel + 1) : Math.max(0, Math.min(list.length - 1, i + step))]?.focus({ preventScroll: true });
          }
          return;
        }
        if (e.key === 'ArrowUp') { e.preventDefault(); if (mode === 'main') { if (at?.dataset?.cmd === 'defend' && pool(u, 'ally-other').length) allies(); else bareAttack(); } else if (opts[sel] && !opts[sel].off && !MANY.has(opts[sel].to) && mode !== 'target') choose(sel); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); if (mode === 'target' || mode === 'ally') back(); return; }
        if (e.key === 'Enter' || e.key === ' ') {
          if (at?.classList?.contains('unit-hit')) { e.preventDefault(); if (!e.repeat) at.click(); } else if (!at || at === document.body) { e.preventDefault(); if (mode === 'main') bareAttack(); else if (opts[sel] && mode !== 'target') choose(sel); }
          return;
        }
        const n = Number(e.key);
        if (!(n >= 1 && n <= 9) || e.repeat) return;
        e.preventDefault();
        input.keys = true;
        if (mode === 'target' || mode === 'ally') { const t = pool(u, aimed.to)[n - 1]; if (t) els.get(t.id).hit.click(); return; }
        if (mode !== 'main') { const can = opts.map((o, i) => i).filter((i) => !opts[i].off); if (can[n - 1] != null) choose(can[n - 1]); return; }
        if (digits[n]) row.querySelector(`[data-cmd="${digits[n]}"]`)?.click();
        else if (n === 6 && pool(u, 'ally-other').length && row.children.length > 3) allies();
        else if (n === 7 && !repeat.hidden) live.again();
        else if (n === 8 && row.children.length > 3) commit({ type: 'auto' });
        else if (n === 9 && !def.boss) live.flee();
      }
      window.addEventListener('keydown', onKey);

      live = {
        again: () => { if (ready() && mode === 'main' && last[u.key]) commit(repeatOf()); },
        flee: () => { if (ready() && !def.boss) commit({ type: 'flee' }); },
        autoAll: () => finish(Object.fromEntries(order.map((x) => [x.id, { type: 'auto' }]))),
        redraw: () => { if (!sealing && u) showMain(); },
        stop: () => finish({}),
      };
      refresh();
      takeTurn(order[0]);
    });
  }

  refresh();
  return {
    collect, refresh, place,
    get auto() { return autoAll; },
    // 罗刹女露了疲态：小虫停在血条刻痕上，轮到悟空时飞进「特技」
    setBug(el) { bugAt = el; },
    // 有人被地火烧过了：轮到悟空时提一句变什么不怕
    burnt() { scorched = true; },
    destroy() { live?.stop(); window.removeEventListener('pointerdown', outside, true); hidePeek(); },
  };
}
