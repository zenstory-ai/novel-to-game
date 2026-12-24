// 行走场景的 HUD：左上悟空与目标（头像旁一行：去哪、为什么），右上小地图，右下几枚入口（图下写名）。

import { h, clear } from '../core/dom.js';
import { uiArt, faceStyle, placeArt } from '../data/art.js';
import { MAP_SIZE } from '../data/maps.js';
import { goalDisc, peekable, hand } from '../ui/kit.js';
import { gains } from '../ui/gain.js';

const ICONS = { hero: '角色', pet: '召唤兽', bag: '背囊', settings: '设置' };
const place = (scene) => ({ backgroundImage: `url(${placeArt(scene)})`, backgroundSize: 'cover' });

// 主线每一段的头像：找谁。为了什么写在旁边那行里。下山迎面来的那位是假的，这里不点破，只画要回的庄子
const GOALS = {
  ask: 'tudi', borrow1: 'luosha', borrow2: 'luosha', tryfan: 'tudi', firemap: 'tudi', moyun: 'niumowang', niu: 'niumowang', descend: place('village'), rematch: 'niumowang',
};

export function createHud(root, { onTrack, onIcon, onMinimap }) {
  // 左上：悟空的脸，外圈是历练，脚下是等级；右边是银两
  const lv = h('b.lv'), money = h('span.money');
  const purse = h('div.purse', {}, h('img', { src: uiArt('coin'), alt: '' }), money);
  const hero = h('div.hero-badge', { role: 'img', data: { ui: 'hero-card' } }, h('i.ring'), h('span.face', { style: faceStyle('wukong') }), lv);
  let stat = {};
  peekable(hero, 'hero-card', () => ({ name: '孙悟空', num: stat.capped ? null : `${stat.exp}/${stat.need}`, say: stat.capped ? '历练已满，先走主线' : '' }));

  // 目标：主线一枚，封妖一枚
  const goals = h('div.goals');

  const mapCanvas = h('canvas', { width: 296, height: 196 });
  const map = h('div.minimap', { data: { ui: 'minimap' } }, mapCanvas);
  mapCanvas.addEventListener('pointerdown', (e) => {
    const r = mapCanvas.getBoundingClientRect();
    onMinimap(((e.clientX - r.left) / r.width) * MAP_SIZE[0], ((e.clientY - r.top) / r.height) * MAP_SIZE[1]);
  });

  const icons = h('div.hud-icons', { data: { ui: 'icons' } }), els = {};
  const NOTE = { hero: '加点、修炼、兵甲、阵型', pet: '加点与上阵', bag: '东西与法宝', settings: '声音、快慢、存档' };
  for (const [key, label] of Object.entries(ICONS)) {
    const b = h('button.hud-icon', { type: 'button', data: { icon: key }, 'aria-label': label, onclick: () => onIcon(key) }, h('img', { src: uiArt(key), alt: '' }), h('span.hud-name', {}, label), h('i.bead'));
    peekable(b, `icon-${key}`, () => ({ pic: uiArt(key), name: label, say: NOTE[key] }));
    els[key] = b;
    icons.append(b);
  }

  const wrap = h('div.hud', {}, h('div.hud-hero', {}, hero, purse), goals, map, icons);
  root.append(wrap);

  // 换了事由，那一枚重新跳出来；只是换了一张图，就只换旁边那行字
  const discs = {}, aims = {};
  let guide = null;
  function disc(id, key, q, build) {
    aims[id] = q;
    const old = discs[id];
    if (!q) { old?.el.remove(); delete discs[id]; return; }
    if (old?.key !== key) {
      const el = build();
      el.append(h('span.goal-line'));
      el.dataset.quest = id;
      el.addEventListener('click', () => { guide?.stop(true); onTrack(aims[id]); });
      if (old) old.el.replaceWith(el); else if (id === 'main') goals.prepend(el); else goals.append(el);
      discs[id] = { el, key };
    }
    const line = discs[id].el.querySelector('.goal-line');
    if (line.textContent !== q.text) line.textContent = q.text;
    discs[id].el.setAttribute('aria-label', `${q.title}：${q.text}`);
  }

  return {
    mapCanvas,
    hero(s) {
      stat = s;
      lv.textContent = s.level; money.textContent = s.silver;
      hero.style.setProperty('--k', s.capped ? 1 : Math.min(1, s.exp / s.need));
      hero.setAttribute('aria-label', `孙悟空，${s.level} 级，历练 ${s.capped ? '已满' : `${s.exp}/${s.need}`}，银两 ${s.silver}`);
    },
    goals(stage, main, side) {
      const face = GOALS[stage];
      disc('main', stage, face ? main : null, () => goalDisc(face));
      const b = side?.bounty;
      disc('bounty', b && `${b.state}|${b.demon?.art}|${b.ring}`, side, () => {
        const el = goalDisc(b.state === 'hunt' ? b.demon.art : 'tudi', { tick: b.state === 'report' });
        el.classList.add('side');
        // 外圈十粒珠，降伏一处亮一粒
        el.append(h('span.beads', {}, Array.from({ length: 10 }, (_, i) => h(`i${i < b.ring || (b.state === 'report' && !b.ring) ? '.on' : ''}`, { style: { '--i': i } }))));
        return el;
      });
    },
    // 有点数可分：图标上一粒金珠
    beads(on) { for (const [key, n] of Object.entries(on)) els[key].classList.toggle('due', n > 0); },
    pets(any) { els.pet.classList.toggle('hidden', !any); },
    // 头一回到这张图：地名在中间亮两秒；这时有人开口或演起来，就让给他。low 是他们站在画面下半，竖屏上写到他们头上去
    place(name, low) { const el = h(`div.place-name${low ? '.low' : ''}`, { role: 'status' }, name); root.append(el); setTimeout(() => el.remove(), 2200); },
    unplace() { root.querySelector(':scope > .place-name')?.remove(); },
    at: (key) => (key === 'bag' || key === 'hero' ? els[key] : key === 'purse' ? purse : discs[key]?.el),
    // 进了包里：背囊上方、银两旁边写明得了什么
    gain(key, lines) { gains(key === 'purse' ? purse : icons, lines); },
    // 他问路：该去哪已经写在左上，那一行亮一亮
    flash(id) { const el = discs[id]?.el; if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); },
    teach(when) { guide = hand('goal', () => (when() && discs.main ? [discs.main.el] : null)); },
    rest() { guide?.stop(); guide = null; },
    show(v) { wrap.classList.toggle('hidden', !v); },
    destroy() { guide?.stop(); clear(goals); wrap.remove(); },
  };
}
