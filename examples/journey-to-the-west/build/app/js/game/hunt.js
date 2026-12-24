// 火脉残图：火口边九块刻砖，翻开看底下压着什么。规则在 rules/treasure.js；翻出什么、妖气涨没涨，都由画面自己演。

import { h, clear, wait, armGuard, glyph, ms, calm } from '../core/dom.js';
import { firstTime } from '../core/store.js';
import { GUIDES, HUNT, createHunt, dig, settleSafe, goDeep, finishDeep, view, haulText } from '../rules/treasure.js';
import { PARTY } from '../data/combat.js';
import { uiArt, unitArt, itemArt, bgArt, faceStyle, attackArt, TILE_ICON } from '../data/art.js';
import { fly, pickCards, hand, fx, input, peekable } from '../ui/kit.js';
import { beat } from './acts.js';
import { audio } from '../core/audio.js';

const FIRE = uiArt('element-fire'), RELIC = uiArt('tile-relic');
// 指着一块砖，缝里露出底下可能压着的，两样各半就并排摆：外层与深处各一份，与 rules/treasure.js 的两层砖对得上。
// 残简会化成加点的金珠，盘根会带开旁边一块，都画成「这样变那样」
const MAYBE = {
  outer: { 金: ['bead'], 木: ['vein'], 水: ['jinchuang'], 火: ['falidan', 'fire'], 土: ['xingshi', 'empty'] },
  deep: { 金: ['relic', 'fire'], 木: ['vein'], 火: ['falidan', 'fire'], 土: ['wubaodan'] },
};
const TAG = { 金: '多半是残简', 木: '盘根，会带开旁边', 水: '药囊', 火: '丹药或妖穴', 土: '石匣或空腔' };
const img = (src, cls = '') => h(`img${cls}`, { src, alt: '', draggable: false });
const brick = (i, ...kids) => h('span.brick', { style: { '--bx': `${(i % 3) * 50}%`, '--by': `${Math.floor(i / 3) * 50}%` } }, kids);

// 三人各有一手，挑人的时候先演给人看；还不明白的指着、按住，牌上有一句
const KNACK = { wukong: '认得出深处妖穴', bajie: '头一块带开旁边', sha: '头一朵火他压灭' };
const DEMO = {
  wukong: () => [brick(0, h('i.shade', { style: faceStyle('mob_fire2') })), brick(1), brick(5, h('i.shade', { style: faceStyle('mob_fire1') }))],
  bajie: () => [brick(3, h('i.lid.first', {}, img(attackArt('bajie')))), brick(4, h('i.lid.next', {}, img(RELIC))), brick(8)],
  sha: () => [brick(6), brick(7, img(FIRE, '.puff'), img(uiArt('defend'), '.press')), brick(2)],
};

// 返回 { done, close }：done 落定时画面还在，等墨色盖住再 close
export function runHunt(stage, { seed, clue }) {
  const root = h('div.screen.hunt', { data: { ui: 'hunt', step: 'guide' }, style: { backgroundImage: `url(${bgArt('huoyan')})` } });
  stage.append(root);
  const news = h('div.sr-only', { role: 'status' }); // 读屏听的：还能翻几块、妖气几分
  let guideHand = null, onKey = null;
  const done = new Promise((resolve) => {
    let state = null, busy = false, picks = null, at = 4;
    // 方向键：挑人时换人，翻砖时跨过已翻开的，去留时左右两处
    onKey = (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!d || busy) return;
      e.preventDefault();
      input.keys = true;
      if (!state) { picks?.step(d[0] + d[1]); return; }
      const list = [...root.querySelectorAll('.tile, .way')], cols = root.dataset.step === 'ways' ? 1 : 3, here = list.indexOf(document.activeElement);
      if (cols === 1) { list[d[0] + d[1] > 0 ? 1 : 0].focus(); return; }
      if (here >= 0) at = here;
      for (let x = (at % 3) + d[0], y = Math.floor(at / 3) + d[1]; x >= 0 && x < 3 && y >= 0 && y * 3 + x < list.length; x += d[0], y += d[1]) if (!list[y * 3 + x].disabled) { at = y * 3 + x; list[at].focus(); return; }
      list.find((b) => !b.disabled)?.focus();
    };
    window.addEventListener('keydown', onKey);

    // 先看清要翻的是什么：九块砖摆在地上，缝里依次一亮，有残简、有药、也有火，随即又合上。看明白了，三个人才上来等着点
    async function peekUnder() {
      const seen = { 1: RELIC, 3: itemArt('jinchuang'), 8: FIRE }, order = [1, 3, 8];
      const board = h('div.hunt-board.seen', { 'aria-hidden': 'true' }, h('div.hunt-grid', {}, Array.from({ length: 9 }, (_, i) => brick(i, seen[i] && h('i.lid', { style: { '--i': order.indexOf(i) } }, img(seen[i]))))));
      root.append(board);
      await beat('bricks', async () => { audio.sfx('thud', { volume: 0.5 }); await wait(2300); });
      board.classList.add('off');
      await wait(260);
      board.remove();
    }
    function pickGuide() {
      const cards = Object.values(GUIDES).map((g) => peekable(h('button.guide', { type: 'button', data: { guide: g.key, key: g.key }, 'aria-label': `${g.name}：${g.desc}` }, img(unitArt(PARTY[g.key].art), '.who'), h('span.demo', {}, DEMO[g.key]())), `guide-${g.key}`, () => ({ name: PARTY[g.key].name, say: KNACK[g.key] })));
      const row = h('div.guides', {}, cards);
      picks = pickCards(cards, { onPick: (key) => { audio.sfx('quest'); guideHand?.stop(true); guideHand = null; state = createHunt(seed, key, { clue }); bricks(); } });
      root.append(row);
      cards[0].focus({ preventScroll: true });
      guideHand = hand('hunt-guide', () => (state ? null : [cards[1].querySelector('.who')]), { again: true });
    }

    // ---------- 翻砖 ----------
    let el = null; // 这一层的各样东西
    const under = (what) => (what === 'bead' ? [img(RELIC), glyph('next'), h('i.gem')] : what === 'vein' ? [glyph('next'), h('i.pit.lit')] : what === 'relic' ? img(RELIC) : what === 'fire' ? img(FIRE) : what === 'empty' ? h('i.pit') : img(itemArt(what)));
    function bricks() {
      const v = view(state), deep = v.layer === 'deep', shown = performance.now();
      // 手指头一下是看底下可能有什么，第二下才翻；鼠标没挪过地方的头一下也只算看
      const tap = (e, i) => {
        const b = el.tiles[i], first = !b.classList.contains('sel') && e.detail > 0 && (input.kind === 'touch' || input.moved < shown);
        el.tiles.forEach((t) => t.classList.toggle('sel', first && t === b));
        if (first) audio.sfx('click', { volume: 0.4 }); else onDig(i);
      };
      root.dataset.step = v.layer;
      const flames = Array.from({ length: v.maxThreat }, () => img(FIRE, '.flame'));
      const sticks = Array.from({ length: v.digLimit }, () => h('i.stick'));
      const tiles = v.tiles.map((t) => h('button.tile', { type: 'button', data: { tile: t.index, el: t.element }, style: { '--bx': `${(t.index % 3) * 50}%`, '--by': `${Math.floor(t.index / 3) * 50}%` }, 'aria-label': `${t.element}纹砖：${TAG[t.element]}`, onclick: (e) => tap(e, t.index) }, img(uiArt(TILE_ICON[t.element])), h('span.maybe', { 'aria-hidden': 'true' }, MAYBE[v.layer][t.element].flatMap((w, i) => (i ? [h('i.or'), under(w)] : under(w))))));
      const who = PARTY[v.guide].art;
      el = { flames, sticks, tiles, waker: h('span.face.waker', { style: faceStyle('mob_fire2') }), imp: v.clueReady && h('span.face.imp', { style: faceStyle('mob_fire1') }), sha: h('span.fx-ready', {}, fx('shield')), risk: h('div.loot.risk'), safe: h('div.loot.safe'), sack: img(uiArt('bag'), '.hunt-sack') };
      clear(root).append(news,
        h('div.hunt-who', { 'aria-hidden': 'true' }, img(unitArt(who))),
        h('div.hunt-board', {},
          h('div.hunt-top', {}, peekable(h('div.sticks', { role: 'img', data: { ui: 'digs' } }, sticks), 'digs', () => ({ name: '撬棍', say: '撬一块，少一根' })), peekable(h('div.threat', { role: 'img', data: { ui: 'threat' } }, el.imp, el.sha, flames, el.waker), 'threat', () => ({ name: '妖气', say: '火点满了，妖就扑来' }))),
          h('div.hunt-grid', { class: deep ? 'deep' : '' }, tiles)),
        h('div.hunt-haul', { data: { ui: 'haul' } }, el.risk, h('div.sack-seat', {}, el.sack, el.safe)));
      sync();
      if (!deep) guideHand = hand('hunt', () => (busy ? null : [tiles[4]])); else if (input.keys) (tiles.find((b) => !b.disabled))?.focus();
    }

    // 画面跟到规则此刻的样子
    function sync() {
      const v = view(state), left = v.digLimit - v.digs, deep = v.layer === 'deep';
      el.flames.forEach((f, i) => f.classList.toggle('on', i < v.threat));
      el.flames[0].parentElement.setAttribute('aria-label', `妖气 ${v.threat}/${v.maxThreat}`);
      wake(v.threat);
      news.textContent = `还能翻 ${left} 块，妖气 ${v.threat}/${v.maxThreat}`;
      el.sticks.forEach((s, i) => s.classList.toggle('used', i >= left));
      el.sticks[0].parentElement.setAttribute('aria-label', `还能翻 ${left} 块`);
      el.sha.classList.toggle('hidden', !v.shaReady);
      v.tiles.forEach((t, i) => {
        const b = el.tiles[i];
        b.classList.toggle('marked', t.marked);
        if (t.marked && !b.querySelector('.shade')) b.append(h('i.shade', { style: faceStyle('mob_fire2') }));
        b.disabled = busy || t.open || left <= 0 || state.status !== 'playing';
      });
      // 收好的扎在袋里，深处的还摊在外头
      const lay = (box, items, relics) => { clear(box).append(...Object.entries(items).map(([k, n]) => h('span', {}, img(itemArt(k)), n > 1 && h('b', {}, n))), ...(relics ? [h('span', {}, img(RELIC), relics > 1 && h('b', {}, relics))] : [])); box.setAttribute('aria-label', haulText(items, relics)); };
      if (deep || state.status === 'finished') lay(el.safe, v.banked, v.bankedRelics); else lay(el.safe, v.carried, v.carriedRelics);
      lay(el.risk, deep && state.status === 'playing' ? v.carried : {}, deep && state.status === 'playing' ? v.carriedRelics : 0);
    }

    // 火亮到第几朵，尽头那妖就醒几分；只差一口气时红着眼，深处摊着的东西跟着发抖
    function wake(lit) {
      el.waker.style.setProperty('--k', lit / HUNT.maxThreat);
      const near = lit >= HUNT.maxThreat - 1;
      if (near && !el.waker.classList.contains('near')) el.risk.classList.add('shake');
      el.waker.classList.toggle('near', near);
    }

    function open(i, kind) {
      const b = el.tiles[i];
      b.classList.add('open', kind);
      b.classList.remove('marked');
      b.setAttribute('aria-label', view(state).tiles[i].name ?? '');
      b.replaceChildren(...(kind === 'vein' ? [img(uiArt('tile-vein'))] : kind === 'trap' ? [img(FIRE, '.flare')] : []));
      audio.sfx('thud', { volume: 0.7 });
    }
    // 妖穴冒出的火，有人按得下去就按下去；按不住就一朵朵飞上去点着
    async function press(i, art) {
      const b = el.tiles[i], by = h('span.presser', {}, art);
      b.append(by);
      audio.sfx('heal');
      await wait(900);
      b.classList.add('doused');
      await wait(260);
      by.remove();
    }

    // 一根撬棍飞过去，插进砖缝一别：撬一块就少一根
    async function pry(stick, tile) {
      if (!stick) return;
      const a = stick.getBoundingClientRect(), b = tile.getBoundingClientRect(), to = `translate(${b.left + b.width * 0.5 - a.left}px, ${b.bottom - a.height * 0.8 - a.top}px)`;
      if (!calm()) await stick.animate([{ transform: 'none' }, { transform: `${to} rotate(-28deg)`, offset: 0.62 }, { transform: `${to} rotate(-28deg)`, offset: 0.74 }, { transform: `${to} rotate(34deg)` }], { duration: Math.max(1, ms(430)), easing: 'ease-in-out' }).finished.catch(() => {});
      stick.classList.add('used');
    }

    async function onDig(index) {
      if (busy) return;
      const was = view(state).threat, events = dig(state, index);
      if (!events.length) return;
      guideHand?.stop(true); guideHand = null;
      busy = true;
      el.tiles.forEach((b) => { b.disabled = true; });
      await pry(el.sticks[view(state).digLimit - view(state).digs], el.tiles[index]);
      let lit = was;
      const to = view(state).layer === 'deep' ? el.risk : el.sack;
      for (const e of events) {
        if (e.t === 'reveal') { open(e.index, e.kind); await wait(240); }
        if (e.t === 'supply') { audio.sfx('coin'); await fly(Object.keys(e.reward).map(itemArt), el.tiles[e.index], to, { size: 70 }); }
        if (e.t === 'relic') { audio.sfx('coin'); await fly(Array.from({ length: e.amount }, () => RELIC), el.tiles[e.index], to, { size: 64 }); }
        if ((e.t === 'vein' || e.t === 'rake') && e.next != null) { el.tiles[e.next].classList.add('tugged'); if (e.t === 'rake') audio.sfx('heavy', { volume: 0.4 }); await wait(340); }
        if (e.t === 'clue') { el.imp?.remove(); await press(e.index, h('span.face', { style: faceStyle('mob_fire1') })); }
        if (e.t === 'guard') await press(e.index, img(uiArt('defend')));
        if (e.t === 'trap') {
          audio.sfx('telegraph');
          for (let n = 0; n < e.amount && lit < HUNT.maxThreat; n += 1) { const f = el.flames[lit]; lit += 1; await fly(FIRE, el.tiles[e.index], f, { size: 52 }); f.classList.add('on'); wake(lit); }
        }
        if (e.t === 'forced') { el.waker.classList.add('pounce'); await wait(300); await fly(h('span.face', { style: faceStyle('mob_fire2') }), el.waker, el.risk, { size: 74 }); root.classList.add('ablaze'); el.risk.classList.add('burnt'); audio.sfx('firefx'); await wait(1100); }
      }
      if (view(state).deepDone) {
        finishDeep(state);
        audio.sfx('levelup');
        await fly([itemArt(HUNT.deepItem), h('i.gem.rank')], el.tiles[index], el.sack, { size: 72 });
      }
      busy = false;
      if (state.status === 'finished') { sync(); await wait(600); leave(); return; }
      sync();
      if (view(state).atFork) { await wait(500); ways(); } else if (input.keys) (el.tiles.slice(index).find((b) => !b.disabled) ?? el.tiles.find((b) => !b.disabled))?.focus();
    }

    // ---------- 去留：两处能走的地方 ----------
    function ways() {
      root.dataset.step = 'ways';
      const named = firstTime('hunt-ways');
      const way = (act, label, note, ...kids) => h(`button.way.${act}`, { type: 'button', data: { act }, 'aria-label': `${label}：${note}`, onclick: () => go(act) }, h('i.lamp'), h('span.way-mark', {}, kids), named && h('b', {}, label));
      const halls = h('div.ways', {},
        way('settle', '见好就收', '东西都带走，另得避火符', img(uiArt('bag'), '.full'), img(itemArt(HUNT.safeItem), '.extra')),
        way('deep', '深入火脉', '外层的收好；翻完有大还丹与一点修炼，妖气满了深处的就丢下', h('span.kept', {}, img(uiArt('bag')), h('i', {}, glyph('check'))), img(itemArt(HUNT.deepItem), '.extra'), h('i.gem.rank')));
      armGuard(halls, 350);
      clear(root).append(news, halls);
      if (input.keys) halls.firstChild.focus();
    }
    async function go(act) {
      if (busy) return;
      busy = true;
      root.querySelector(`.way.${act}`).classList.add('taken');
      if (act === 'settle') {
        settleSafe(state);
        audio.sfx('levelup', { volume: 0.6 });
        await fly(root.querySelector('.settle .extra').cloneNode(), root.querySelector('.settle .extra'), root.querySelector('.full'), { size: 64 });
        await wait(700);
        leave();
        return;
      }
      goDeep(state);
      audio.sfx('portal');
      await wait(720);
      busy = false;
      bricks();
    }

    // 收场：东西摆开看一眼，残简当着面化成探路人身上的金珠。点一下或过四秒就走
    async function leave() {
      const r = state.result, items = Object.entries(r.items);
      if (items.length || r.potential || r.skillPoint) {
        root.dataset.step = 'tally'; root.classList.remove('ablaze');
        const loot = items.map(([k, n], i) => h('span', { style: { '--i': i } }, img(itemArt(k)), n > 1 && h('b', {}, n)));
        const grow = (r.potential > 0 || r.skillPoint > 0) && h('div.tally-grow', {}, r.relics > 0 && h('span', {}, img(RELIC), r.relics > 1 && h('b', {}, r.relics)), r.relics > 0 && glyph('next'),
          h('span.bead-row', {}, Array.from({ length: r.potential }, () => h('i.gem')), r.skillPoint > 0 && h('i.gem.rank')), glyph('next'), h('span.face', { style: faceStyle(PARTY[r.guide].art) }));
        const page = h('div.tally', { role: 'status', 'aria-label': `带走：${haulText(r.items, r.relics)}` }, img(uiArt('bag'), '.hunt-sack'), loot.length > 0 && h('div.tally-loot', {}, loot), grow);
        const guard = armGuard(page, 350);
        clear(root).append(h('div.hunt-who', { 'aria-hidden': 'true' }, img(unitArt(PARTY[r.guide].art))), page);
        await new Promise((past) => { page.addEventListener('click', past, { once: true }); wait(4200).then(past); });
        guard.off();
      }
      root.dataset.step = 'done';
      resolve(r);
    }

    peekUnder().then(pickGuide);
  });
  return { done, close: () => { guideHand?.stop(); window.removeEventListener('keydown', onKey); root.remove(); } };
}
