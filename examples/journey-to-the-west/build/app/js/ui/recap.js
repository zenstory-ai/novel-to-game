// 点「继续」进游戏时，墨还没散开，先过三张最近演过的小画，约两秒，点一下就过。只有画，没有字。

import { h, ms, calm } from '../core/dom.js';
import { bgArt, unitArt } from '../data/art.js';
import { ENDING_FIGURE, POSES } from '../data/poses.js';
import { STAGES } from '../rules/campaign.js';

const story = (key) => `assets/story/${key}.webp`, pose = (who, name) => POSES[who][name].src;
// 过了哪一段，记得的是哪一幅：底景与站在上头的人
const SEEN = {
  ask: [story('family')], borrow1: [bgArt('xumi'), pose('wukong', 'down')], borrow2: [story('grip-free')], tryfan: [bgArt('huoyan'), ENDING_FIGURE.raise.src],
  firemap: [bgArt('huoyan'), pose('tudi', 'bow')], moyun: [bgArt('moyundong'), unitArt('yumian')], niu: [bgArt('bibotan'), pose('pixie_ride', 'stand')], descend: [bgArt('leiji'), pose('niumowang', 'windup')],
};

export function recap(stageKey) {
  const past = STAGES.slice(0, STAGES.indexOf(stageKey)).map((k) => SEEN[k]).filter(Boolean).slice(-3);
  if (!past.length) return Promise.resolve();
  const pics = past.map(([back, who]) => h('span', { style: { backgroundImage: `url(${back})` } }, who && h('img', { src: who, alt: '' }))), el = h('div.recap', { data: { ui: 'recap' } }, pics);
  document.getElementById('overlay').append(el);
  return new Promise((resolve) => {
    let over = false;
    const end = () => { if (over) return; over = true; window.removeEventListener('keydown', end, true); el.remove(); resolve(); };
    el.addEventListener('pointerdown', end);
    window.addEventListener('keydown', end, true);
    pics.forEach((p, i) => p.animate(calm() ? [{ opacity: 1 }, { opacity: 1 }] : [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: Math.max(1, ms(320)), delay: ms(i * 380), fill: 'both', easing: 'ease-out' }));
    setTimeout(end, ms(2100));
  });
}
