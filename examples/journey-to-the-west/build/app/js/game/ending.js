// 结局：真扇三段熄灭火焰山，玩家亲手连扇四十九扇断根，还扇西行；末页并排两本簿子。
// 字幕一句一屏，只等玩家点击或按空格才翻，不自动跳——还扇这类收束句不能让人错过。

import { h, wait, ms, calm } from '../core/dom.js';
import { STORY, SPEAKERS, LEDGER, endingScene as sceneOf } from '../data/story.js';
import { bgArt } from '../data/art.js';
import { createFx } from '../battle/fx.js';
import { ledger, shedsBurnt } from '../rules/campaign.js';
import { createFireRoots, runFanning } from './fanning.js';
import { createEndingStage } from './ending-stage.js';
import { audio } from '../core/audio.js';
import { wipe, confirmBox } from '../ui/dialogue.js';

// canSkipFans：亲手扇完过的存档，重温时给一枚「跳过」；onQuenched：扇完那一刻落账
export function runEnding(stage, campaign, { canSkipFans = false, onQuenched = () => {} } = {}) {
  return new Promise((resolve) => {
    audio.music('ending');
    // 每句字幕对应一层地景（规则见 data/story.js 的 endingScene）：积雷山 → 烈火 → 一扇火灭成灰（灰雾未散）
    // → 二扇风吹开灰雾 → 三扇落雨，这几幕连人带火都画在 scene 那张画布上；还扇、西行各是整幅图，盖在上面叠化出来。
    // 画布不可用时，前几幕退回各自的静止底图
    const stageCanvas = h('canvas.ending-stage');
    let scene = createEndingStage(stageCanvas, { still: calm() });
    const layer = (key, bg) => h('div.ending-bg', { data: { layer: key }, style: { backgroundImage: `url(${bgArt(bg)})`, opacity: 0 } });
    const layers = { battle: layer('battle', 'leiji'), ash: layer('ash', 'huoyan-ash'), rain: layer('rain', 'huoyan-rain'), fire: layer('fire', 'huoyan'), farewell: layer('farewell', 'ending'), west: layer('west', matchMedia('(max-aspect-ratio: 1 / 1)').matches ? 'ending-west-tall' : 'ending-west') }; // 竖屏另有一张：土地、师徒四人都在框里
    const haze = h('div.ending-haze', { style: { opacity: 0 } });
    const paintScene = (name) => {
      const show = { battle: ['battle'], fire: ['fire'], ash: ['ash'], wind: ['ash'], rain: ['rain'], farewell: ['farewell'], west: ['farewell', 'west'] }[name];
      for (const [key, el] of Object.entries(layers)) el.style.opacity = show.includes(key) && (key === 'farewell' || key === 'west' || !scene?.alive) ? 1 : 0;
      haze.style.opacity = name === 'ash' && !scene?.alive ? 1 : 0;
      root.dataset.scene = name;
      if (name === 'farewell') setTimeout(() => scene?.rest(), ms(2400)); else if (name !== 'west') scene?.scene(STORY.ending[i]?.roots ? 'ask' : name);
    };
    const canvas = h('canvas.ending-fx');
    const text = h('div.ending-text', { role: 'status' });
    const count = h('span.ending-count');
    const hint = h('div.ending-hint', { data: { ui: 'ending-hint' } });
    const nextHint = () => hint.replaceChildren('点击', h('span.kbd-only', {}, '或按空格'), '继续', count);
    nextHint();
    const root = h('div.screen.ending', { data: { ui: 'ending', step: 0, scene: 'battle' } }, scene && stageCanvas, ...Object.values(layers), haze, canvas, h('div.ending-veil'), text, hint);
    stage.append(root);
    const fx = createFx(canvas);
    fx.ambient('ember');
    let i = -1, ended = false;
    paintScene('battle');
    const roots = createFireRoots(root, scene, layers.fire);
    scene?.onlost(() => { scene.destroy(); scene = null; stageCanvas.remove(); root.classList.remove('painted'); paintScene(root.dataset.scene); roots.repaint(); });
    root.classList.toggle('painted', !!scene);
    let fanning = false, freshAt = 0, downAt = 0; // 连扇时不翻页；扇完后要重新按一下才翻，按住的余波不算

    function showEnd() {
      ended = true;
      window.removeEventListener('keydown', onKey, true);
      hint.remove(); text.remove();
      root.style.cursor = 'default';
      const books = ledger(campaign);
      const book = (key, cls = '') => h(`section.ledger.${key}${cls}`, { data: { ui: `ledger-${key}` } }, h('h3', {}, LEDGER[key].title), h('div.lines', {}, books[key].map((line) => h('p', {}, line))));
      root.dataset.step = 'end';
      root.append(h('div.ending-end', { data: { ui: 'ending-end' } },
        h('h1', {}, h('span', {}, '火息路开'), h('i', {}, ' · '), h('span', {}, '继续西行')),
        h('div.ledgers', {}, book('heaven'), book('village', shedsBurnt(campaign) ? '.burnt' : '')),
        h('div.row', {},
          h('button.btn.primary', { type: 'button', data: { act: 'restart' }, onclick: restart }, '重走这一难'),
          h('button.btn', { type: 'button', data: { act: 'title' }, onclick: () => done('title') }, '回到标题'))));
    }
    // 重走会盖掉这份走完的存档，和标题上一样先问一声
    async function restart() { if (await confirmBox({ title: '从头再走一遍？', text: '会盖掉现在这份存档。', yes: '重新开始', no: '再想想', danger: true })) done('restart'); }
    // 重走时末页先垫着，等火墙那一镜盖上来再撤
    function done(kind) { roots.destroy(); scene?.destroy(); fx.destroy(); if (kind !== 'restart') root.remove(); resolve(kind); }

    const paintText = (line) => {
      text.classList.remove('swap'); void text.offsetWidth; text.classList.add('swap');
      text.replaceChildren(...(line.who ? [h('span.who', {}, SPEAKERS[line.who].name)] : []), line.text);
    };

    // 连扇四十九扇：扇完无字，停在雨后的山前，等玩家自己往下翻
    async function fanOut(line) {
      fanning = true;
      root.dataset.step = 'fans';
      root.querySelectorAll('.ending-fan').forEach((el) => el.remove()); // 上一扇的题字让位给扇数
      paintText(line);
      await runFanning(root, { roots, scene, fx, hint, text, canSkip: canSkipFans });
      onQuenched();
      root.dataset.step = 'quenched';
      nextHint();
      count.textContent = '';
      freshAt = performance.now() + 700;
      fanning = false;
    }

    function next() {
      if (ended || fanning || performance.now() < freshAt) return;
      if (STORY.ending[i]?.roots && root.dataset.step !== 'quenched') { fanOut(STORY.ending[i].roots); return; }
      i += 1;
      if (i >= STORY.ending.length) { showEnd(); return; }
      const line = STORY.ending[i];
      root.dataset.step = String(i + 1);
      count.textContent = ` · ${i + 1}/${STORY.ending.length}`;
      paintText(line);
      if (line.roots) roots.glow();
      if (line.fan) {
        const label = ['', '一扇 · 息火', '二扇 · 生风', '三扇 · 落雨'][line.fan];
        const el = h('div.ending-fan', {}, label);
        root.append(el);
        setTimeout(() => el.remove(), 2600);
        // 先看见悟空扫出去，风与雨才跟上
        scene?.grand(line.fan);
        audio.sfx(`fan${line.fan}`);
        setTimeout(() => { if (ended) return; fx.gale?.(-1); fx.weather(['', 'ash', 'wind', 'rain'][line.fan], 3.4); if (line.fan === 1) fx.ambient(null); }, scene ? ms(640) : 0);
      }
      paintScene(sceneOf(i));
    }
    // 按住不放的自动连发不算翻页，免得一按到底把收束句全跳过
    const onKey = (e) => { if (!fanning && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) next(); } };
    root.addEventListener('pointerdown', () => { downAt = performance.now(); });
    root.addEventListener('click', (e) => { if (!ended && !e.target.closest('button') && !(e.detail > 0 && downAt < freshAt)) next(); });
    window.addEventListener('keydown', onKey, true);
    Promise.race([scene?.ready.catch(() => {}) ?? Promise.resolve(), wait(4000)]).then(() => wipe('open')).then(() => wait(200)).then(next);
  });
}
