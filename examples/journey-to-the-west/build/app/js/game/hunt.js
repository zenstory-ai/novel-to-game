// 火脉残图：火口边九块刻砖，翻开看底下压着什么。规则在 rules/treasure.js。

import { h, clear } from '../core/dom.js';
import { GUIDES, createHunt, dig, settleSafe, goDeep, finishDeep, view, haulText } from '../rules/treasure.js';
import { ITEMS, PARTY } from '../data/combat.js';
import { uiArt, unitArt, bgArt, faceStyle, TILE_ICON } from '../data/art.js';
import { audio } from '../core/audio.js';

const itemsText = (items) => Object.entries(items).map(([k, n]) => `${ITEMS[k].name}×${n}`).join('、') || '无';
// 砖面画的就是底下大概压着什么；火那块说不准，只刻一团火
const TAG = { 金: '残简', 木: '盘根', 水: '药囊', 火: '丹？妖？', 土: '石匣' };

// 返回 { done, close }：done 落定时画面还在，等墨色盖住再 close
export function runHunt(stage, { seed, clue }) {
  let root = null;
  const done = new Promise((resolve) => {
    root = h('div.screen.hunt', { data: { ui: 'hunt' }, style: { backgroundImage: `url(${bgArt('huoyan')})` } });
    stage.append(root);
    let state = null;
    let lastLine = '';

    function pickGuide() {
      root.dataset.step = 'guide';
      clear(root).append(h('div.hunt-card.card', {},
        h('h2', {}, '火脉残图', h('small', {}, '翻三块砖就能走；再往深处翻，妖气满四格就得撤。')),
        h('div.guides', {}, Object.values(GUIDES).map((g) => h('button.guide', { type: 'button', data: { guide: g.key }, onclick: () => start(g.key) },
          h('div.face', { style: faceStyle(PARTY[g.key].art) }), h('b', {}, g.name), h('em', {}, g.perk), h('span', {}, g.desc)))),
        clue && h('p.muted', { style: { margin: 0, textAlign: 'center', fontSize: '13.5px' } }, '火妖指的退路：头一处妖穴避得开')));
    }

    function start(guide) {
      audio.sfx('quest');
      state = createHunt(seed, guide, { clue });
      lastLine = `${PARTY[guide].name}低头看过，先挑一块砖。`;
      render();
    }

    function narrate(events) {
      const lines = [];
      for (const e of events) {
        if (e.t === 'supply') lines.push(`得${itemsText(e.reward)}`);
        else if (e.t === 'relic') lines.push(`得残简 ×${e.amount}`);
        else if (e.t === 'vein') lines.push(e.next != null ? '盘根牵动，旁边那块也翻了' : '旁边的都翻过了');
        else if (e.t === 'rake') lines.push('钉耙一带，旁边那块也翻了');
        else if (e.t === 'trap') lines.push(`惊了妖穴，妖气 +${e.amount}`);
        else if (e.t === 'clue') lines.push('冷砖避过妖穴');
        else if (e.t === 'guard') lines.push('沙僧挡下妖气');
        else if (e.t === 'forced') lines.push('妖气满了！深处的不要了，护住外层的');
        else if (e.t === 'reveal' && e.kind === 'empty') lines.push('底下是空的');
      }
      return lines.join(' · ');
    }

    async function onDig(index) {
      const events = dig(state, index);
      if (!events.length) return;
      const kinds = events.map((e) => e.t);
      audio.sfx(kinds.includes('trap') || kinds.includes('forced') ? 'telegraph' : kinds.includes('supply') || kinds.includes('relic') ? 'coin' : 'thud');
      lastLine = narrate(events);
      if (view(state).deepDone) { finishDeep(state); lastLine = [lastLine, '到底了：大还丹 ×1，修炼 +1。'].filter(Boolean).join(' · '); }
      render();
    }

    function finish(result) {
      root.dataset.step = 'done';
      audio.sfx('levelup', { volume: 0.6 });
      root.querySelector('.acts')?.replaceChildren();
      resolve(result);
    }

    function render() {
      const v = view(state);
      root.dataset.step = state.status === 'finished' ? 'result' : v.layer;
      const layerName = v.layer === 'outer' ? '外层' : '深层';
      const tiles = v.tiles.map((t) => {
        const canDig = state.status === 'playing' && !t.open && v.digs < v.digLimit;
        const inner = t.open
          ? [h('div.tname', {}, t.name), h('div.tsub', {}, t.kind === 'supply' ? itemsText(t.reward) : t.kind === 'relic' ? `残简 ×${t.relics}` : t.kind === 'vein' ? '带开旁边' : t.kind === 'trap' ? '妖穴' : '空')]
          : [h('img', { src: uiArt(TILE_ICON[t.element]), alt: '' }), h('div.tsub', {}, TAG[t.element])];
        const tile = h(`button.tile${t.open ? `.open.${t.kind}` : ''}${t.marked ? '.marked' : ''}`, { type: 'button', data: { tile: t.index, el: t.element }, disabled: !canDig, 'aria-label': t.open ? t.name : `${t.element}纹砖 · ${TAG[t.element]}`, onclick: () => onDig(t.index) }, inner);
        tile.style.setProperty('--bx', `${(t.index % 3) * 50}%`); tile.style.setProperty('--by', `${Math.floor(t.index / 3) * 50}%`);
        return tile;
      });
      const acts = [];
      if (state.status === 'finished') {
        acts.push(h('button.btn.primary', { type: 'button', data: { act: 'leave' }, onclick: () => finish(state.result) }, state.result.forced ? '撤出火脉' : '携物归队'));
      } else if (v.atFork) {
        acts.push(
          h('button.btn.qing', { type: 'button', data: { act: 'settle' }, onclick: () => { settleSafe(state); lastLine = '见好就收，砖灰里另有一张避火符。'; render(); } }, h('span', {}, '见好就收', h('small', {}, '东西都带走，另得避火符'))),
          h('button.btn.primary', { type: 'button', data: { act: 'deep' }, onclick: () => { goDeep(state); audio.sfx('portal'); lastLine = state.guide === 'wukong' ? '外层的收好了。火眼认出两处妖穴。' : '外层的收好了。深处再翻两块。'; render(); } }, h('span', {}, '深入火脉', h('small', {}, '翻完有大还丹，修炼 +1'))),
        );
      }
      const shield = v.clueReady ? '头一处妖穴避得开' : v.shaReady ? '头一回妖气有沙僧挡' : GUIDES[v.guide].desc;
      clear(root).append(h('div.hunt-card.card', {},
        h('h2', {}, `火脉残图 · ${layerName}`),
        h('div.hunt-top', {},
          h('div.hunt-stat', { data: { ui: 'threat' } },
            h('b', {}, `妖气 ${v.threat}/${v.maxThreat}`, v.layer === 'deep' && h('em.hunt-tag', {}, '满了就撤')),
            h('div.threat', {}, Array.from({ length: v.maxThreat }, (_, i) => h(`i${i < v.threat ? '.on' : ''}`)))),
          h('div.hunt-stat', {}, h('b', {}, v.digs < v.digLimit ? `还能翻 ${v.digLimit - v.digs} 块` : '翻够了'), h('span', {}, `${PARTY[v.guide].name} · ${shield}`)),
          h('div.hunt-stat', {}, h('b', {}, '所得'), ...(state.status === 'finished' ? [h('span', {}, haulText(v.banked, v.bankedRelics))] : v.layer === 'deep' ? [h('span', {}, `收好的：${haulText(v.banked, v.bankedRelics)}`), h('span', {}, `深处的：${haulText(v.carried, v.carriedRelics)}`)] : [h('span', {}, haulText(v.carried, v.carriedRelics))]))),
        h('div.hunt-body', {}, h('div.hunt-grid', {}, tiles), h('div.hunt-side', {}, h('div.say', { role: 'status' }, lastLine), h('div.acts', {}, acts), h('div.hunt-guide', { 'aria-hidden': 'true', style: { backgroundImage: `url(${unitArt(PARTY[v.guide].art)})` } })))));
    }

    pickGuide();
  });
  return { done, close: () => root.remove() };
}
