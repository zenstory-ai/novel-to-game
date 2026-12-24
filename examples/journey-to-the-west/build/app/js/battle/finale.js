// 打完以后：得胜是场上的人举起兵器欢呼，等级往上跳、新招落进手里、铜钱和东西飞进背囊，旁边一样一行写得了什么；败北给一条画出来的线索、一句下回怎么打、两枚去处。
// 账先由剧情那边落好，这里只演。

import { h, clear, ms, wait, waitReal, glyph, armGuard, readMs, pace } from '../core/dom.js';
import { PARTY, FORMS, SKILLS, EQUIPS } from '../data/combat.js';
import { retryLine } from '../rules/campaign.js';
import { audio } from '../core/audio.js';
import { uiArt, itemArt, faceStyle, unitArt } from '../data/art.js';
import { fly } from '../ui/kit.js';
import { crossed, opPic } from './signs.js';

const face = (art) => h('span.clue-face', { style: faceStyle(art) });

// gain：{ ups: { 人: { level, newSkills } }, money, items: [[键, 件数]], equips: [键], joined: [键] }。
// 停到最长那一行读完，自己散，点一下或按空格提前散
export async function celebrate({ root, marks, stage, state, gain, pt, labels }) {
  const { ups = {}, money = 0, items = [], equips = [], joined = [] } = gain;
  const lines = [money > 0 && `银两 +${money}`, ...items.map(([k, n]) => `${labels(k).name} +${n}`), ...equips.map((k) => `${EQUIPS[k].name} +1`), ...joined.map((k) => `火妖捆回来了，唤作${PARTY[k].name}`)].filter(Boolean);
  const bag = h('div.spoils', {}, h('img', { src: uiArt('bag'), alt: '' }), h('div.spoils-lines', {}, lines.map((t) => h('b', {}, t))));
  const node = h('div.victory', { data: { ui: 'victory', beat: 'cheer' }, role: 'status', 'aria-label': `得胜。${lines.join('，')}` }, bag);
  let skip, over = false;
  const skipped = new Promise((r) => { skip = () => { over = true; r(); }; });
  const guard = armGuard(node, 260);
  const key = (e) => { if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); if (!e.repeat && guard.ready()) skip(); };
  node.addEventListener('click', () => skip());
  window.addEventListener('keydown', key, true);
  root.append(node);
  root.classList.add('won');
  const team = state.units.filter((u) => u.side === 'party'), calm = !stage.motion;
  for (const u of state.units) stage.wear(u.id, []); // 打完了，身上的符与光都卸下
  const tokens = [];
  const hang = (id, el, up) => { const p = pt(id, 'feet'), s = stage.unit(id); el.style.left = `${p.x}px`; el.style.top = `${p.y - s.stand * s.size * stage.scaleAt(id) * up}px`; marks.append(el); const low = el.offsetHeight + 14 - marks.getBoundingClientRect().top; if (el.offsetTop < low) el.style.top = `${low}px`; /* 不顶出画，连镜头上移的那一截也算上 */ tokens.push(el); };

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
    // 都升到同一级的，只写一处
    const level = risen.length > 1 && risen.every((u) => ups[u.key].level === ups[risen[0].key].level) ? ups[risen[0].key].level : 0;
    if (level) node.append(h('b.lv-all', { data: { ui: 'level-up' } }, `全队升到 ${level} 级`));
    for (const u of risen) {
      const learnt = ups[u.key].newSkills;
      if (level && !learnt.length) continue;
      hang(u.id, h('div.lv-pop', level ? {} : { data: { ui: 'level-up' } }, learnt.map((s) => h('div.new-skill', { data: { ui: 'new-skill', skill: s } }, opPic('skill', s))), !level && h('b', {}, `升到 ${ups[u.key].level} 级`), learnt.map((s) => h('b', {}, `学会${SKILLS[s].name}`))), 1.06);
    }
    if (innerHeight <= 440) spread(tokens);
    node.dataset.beat = 'gain';
    const loot = [...joined.map((k) => face(PARTY[k]?.art ?? k)), ...items.map(([k]) => itemArt(k)), ...equips.map((k) => itemArt(k))];
    if (money > 0 || loot.length) bag.classList.add('on');
    const from = () => ({ x: innerWidth * 0.4, y: innerHeight * 0.5 }), to = bag.firstChild;
    await wait(260);
    if (money > 0 && !over) { audio.sfx('coin'); await fly([uiArt('coin'), uiArt('coin'), uiArt('coin')], from, to, { size: 38 }); }
    for (let i = 0; i < loot.length && !over; i += 3) await fly(loot.slice(i, i + 3), from, to, { size: 54 });
    const said = [...node.querySelectorAll('b'), ...tokens.flatMap((t) => [...t.querySelectorAll('b')])];
    await Promise.all([wait(700), waitReal(Math.max(0, ...said.map((n) => readMs(n.textContent) + 700)) * pace.base)]);
  })();
  await Promise.race([show, skipped]);
  guard.off();
  window.removeEventListener('keydown', key, true);
  for (const el of tokens) el.classList.add('off');
  node.classList.add('off');
  setTimeout(() => { for (const el of tokens) el.remove(); node.remove(); }, ms(260));
}

// 横握的手机：人挨着人，头顶的几块字往两边让开，谁也不压谁
function spread(els) {
  const gap = 6, all = els.map((el) => ({ el, x: parseFloat(el.style.left), w: el.offsetWidth })).sort((a, b) => a.x - b.x), sum = all.reduce((n, a) => n + a.w + gap, gap);
  if (all.length < 2 || sum > innerWidth) return;
  const want = all.map((a) => a.x), apart = (i) => (all[i - 1].w + all[i].w) / 2 + gap;
  for (let i = 1; i < all.length; i++) all[i].x = Math.max(all[i].x, all[i - 1].x + apart(i));
  const back = all.reduce((n, a, i) => n + a.x - want[i], 0) / all.length;
  // 整排往回匀一匀，再从右缘、左缘各夹一遍：加起来放得下，两遍就都在画里
  for (let i = all.length - 1; i >= 0; i--) all[i].x = Math.min(all[i].x - back, i === all.length - 1 ? innerWidth - gap - all[i].w / 2 : all[i + 1].x - apart(i + 1));
  for (let i = 0; i < all.length; i++) { all[i].x = Math.max(all[i].x, i ? all[i - 1].x + apart(i) : gap + all[0].w / 2); all[i].el.style.left = `${all[i].x}px`; }
}

// ---------- 败北 ----------
// 这一战输在哪、下回怎么打：画成一条，底下一句；整段 retryTip 给读屏
export const clueOf = (state) => [...cluePics(state), h('b.clue-line', {}, retryLine(state))];
function cluePics(state) {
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
