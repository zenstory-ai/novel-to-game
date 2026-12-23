// 打完以后：得胜是场上的人举起兵器欢呼，等级往上跳、新招落进手里、铜钱和东西飞进背囊；败北给一条画出来的线索与两枚去处。
// 都不写字报账：账先由剧情那边落好，这里只演。

import { h, clear, ms, wait, glyph, armGuard } from '../core/dom.js';
import { alive } from '../rules/battle.js';
import { PARTY, FORMS } from '../data/combat.js';
import { audio } from '../core/audio.js';
import { uiArt, itemArt, faceStyle, unitArt } from '../data/art.js';
import { fly } from '../ui/kit.js';
import { crossed, opPic } from './signs.js';

const face = (art) => h('span.clue-face', { style: faceStyle(art) });

// gain：{ ups: { 人: { level, newSkills } }, money, items: [[键, 件数]], equips: [键], joined: [键] }。
// 约两秒半自己散，点一下或按空格提前散
export async function celebrate({ root, marks, stage, state, gain, pt }) {
  const { ups = {}, money = 0, items = [], equips = [], joined = [] } = gain;
  const bag = h('div.spoils', {}, h('img', { src: uiArt('bag'), alt: '' })), count = h('b');
  bag.append(count);
  const node = h('div.victory', { data: { ui: 'victory', beat: 'cheer' }, role: 'status', 'aria-label': `得胜。银两 ${money}` }, bag);
  let skip, over = false;
  const skipped = new Promise((r) => { skip = () => { over = true; r(); }; });
  const guard = armGuard(node, 260);
  const key = (e) => { if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); if (!e.repeat && guard.ready()) skip(); };
  node.addEventListener('click', () => skip());
  window.addEventListener('keydown', key, true);
  root.append(node);
  root.classList.add('won');
  const team = alive(state, 'party'), calm = !stage.motion;
  for (const u of state.units) stage.wear(u.id, []); // 打完了，身上的符与光都卸下
  const tokens = [];
  const hang = (id, el, up) => { const p = pt(id, 'feet'), s = stage.unit(id); el.style.left = `${p.x}px`; el.style.top = `${p.y - s.stand * s.size * stage.scaleAt(id) * up}px`; marks.append(el); tokens.push(el); };

  await Promise.race([Promise.all(team.map((u) => stage.want(stage.unit(u.id).art, 'cheer'))), wait(700)]);
  const show = (async () => {
    // 一个接一个蹦起来，落地时兵器已经举过头顶
    await Promise.all(team.map(async (u, i) => {
      const s = stage.unit(u.id);
      await wait(i * 130);
      if (calm) { stage.pose(u.id, 'cheer'); return; }
      await stage.tween(s, { sy: 0.92, sx: 1.05 }, 90, 'out');
      stage.pose(u.id, 'cheer');
      await stage.tween(s, { z: 0.5, sy: 1.05, sx: 0.97 }, 210, 'out'); await stage.tween(s, { z: 0, sy: 0.95, sx: 1.04 }, 180, 'in2');
      stage.tween(s, { sy: 1, sx: 1 }, 160, 'back');
    }));
    if (over) return;
    const risen = team.filter((u) => ups[u.key]);
    if (risen.length) audio.sfx('levelup');
    for (const u of risen) {
      hang(u.id, h('div.lv-pop', { data: { ui: 'level-up' } }, glyph('up'), h('b', {}, ups[u.key].level), ups[u.key].newSkills.map((s) => h('div.new-skill', { data: { ui: 'new-skill', skill: s } }, opPic('skill', s)))), 1.3);
    }
    node.dataset.beat = 'gain';
    const loot = [...joined.map((k) => face(PARTY[k]?.art ?? k)), ...items.map(([k]) => itemArt(k)), ...equips.map((k) => itemArt(k))];
    if (money > 0 || loot.length) bag.classList.add('on');
    const from = () => ({ x: innerWidth * 0.4, y: innerHeight * 0.5 }), to = bag.firstChild;
    await wait(260);
    if (money > 0 && !over) { audio.sfx('coin'); count.textContent = `+${money}`; await fly([uiArt('coin'), uiArt('coin'), uiArt('coin')], from, to, { size: 38 }); }
    for (let i = 0; i < loot.length && !over; i += 3) await fly(loot.slice(i, i + 3), from, to, { size: 54 });
    await wait(700);
  })();
  await Promise.race([show, skipped]);
  guard.off();
  window.removeEventListener('keydown', key, true);
  for (const el of tokens) el.classList.add('off');
  node.classList.add('off');
  setTimeout(() => { for (const el of tokens) el.remove(); node.remove(); }, ms(260));
}

// ---------- 败北 ----------
// 这一战输在哪、下回怎么打，画成一条；文字版 retryTip 给读屏
export function clueOf(state) {
  const bug = uiArt('bug'), shield = uiArt('defend');
  switch (state.battleId) {
    case 'luosha': return [h('span.clue-bar', {}, h('i')), 'arrow', bug];
    case 'firemobs': return [crossed(h('span.el', { data: { el: '火' } })), 'arrow', h('span.clue-body', { style: { backgroundImage: `url(${unitArt(FORMS.xuangui.art)})` } })];
    case 'yumian': return [face('yaojiang'), 'arrow', face('yumian')];
    case 'niumowang': return state.fanStage < 3 ? [h('i.clue-aim'), shield, itemArt('truefan')] : [h('i.clue-aim'), shield, face('bajie'), 'arrow', face('whitebull')];
    default: return [uiArt('vitality'), 'arrow', itemArt('jinchuang')];
  }
}
const NEXT = [['retry', '再战', 'attack'], ['back', '回去', 'speed']];
export function resultCard({ hint = '', clue = [uiArt('vitality'), 'arrow', itemArt('jinchuang')] }) {
  return new Promise((resolve) => {
    const pics = clue.map((p) => (p === 'arrow' ? glyph('next') : p instanceof Element ? p : h('img', { src: p, alt: '' })));
    const mask = h('div.mask.clear.lost', { data: { ui: 'result' } });
    const off = () => window.removeEventListener('keydown', key);
    const btns = NEXT.map(([act, name, art]) => h('button.fate', { type: 'button', data: { act }, onclick: () => { off(); mask.remove(); resolve(act); } }, h('img', { src: uiArt(art), alt: '' }), h('b', {}, name)));
    const key = (e) => { const d = { ArrowLeft: 0, ArrowRight: 1 }[e.key]; if (d != null) { e.preventDefault(); btns[d].focus(); } };
    clear(mask).append(h('div.clue', { role: 'img', 'aria-label': hint, data: { ui: 'clue' } }, pics), h('div.fates', {}, btns));
    armGuard(mask, 500); // 连点最后一下出招的余波，不该顺手把去处点掉
    window.addEventListener('keydown', key);
    document.getElementById('overlay').append(mask);
    queueMicrotask(() => btns[0].focus({ preventScroll: true }));
  });
}
