// 结局：她把真扇又推回来，三扇熄火，亲手连扇四十九扇断根，还扇，下拜，西行；末页并排两本簿子。
// 每一步由玩家动手，或等他点掉她的话才往下走，不自己跳——还扇这一下不能让人错过。

import { h, wait, waitReal, ms, calm, glyph } from '../core/dom.js';
import { STORY, ENDING, LEDGER } from '../data/story.js';
import { bgArt } from '../data/art.js';
import { createFx } from '../battle/fx.js';
import { ledger } from '../rules/campaign.js';
import { createFireRoots, runFanning } from './fanning.js';
import { createEndingStage } from './ending-stage.js';
import { beat } from './acts.js';
import { giveFan } from './closeups.js';
import { gesture } from '../ui/gesture.js';
import { audio } from '../core/audio.js';
import { say, room, wipe, confirmBox } from '../ui/dialogue.js';
import { peekable } from '../ui/kit.js';

const SCENE = Object.fromEntries(ENDING.map((e) => [e.step, e.scene]));

// canSkipFans：亲手扇完过的存档，重看时不再要他动手，连扇给一枚「跳过」；onQuenched：扇完那一刻落账
export function runEnding(stage, campaign, { canSkipFans = false, onQuenched = () => {} } = {}) {
  return new Promise((resolve) => {
    audio.music('ending');
    // 一拍对应一层地景（见 data/story.js 的 ENDING）：积雷山 → 烈火 → 一扇火灭成灰（灰雾未散）→ 二扇风吹开灰雾 → 三扇落雨 → 雨后下拜，
    // 连人带火都画在 scene 那张画布上；西行是整幅图，盖在上面叠化出来。画布不可用时，退回各自的静止底图
    const stageCanvas = h('canvas.ending-stage');
    let scene = createEndingStage(stageCanvas, { still: calm() });
    const layer = (key, bg) => h('div.ending-bg', { data: { layer: key }, style: { backgroundImage: `url(${bgArt(bg)})`, opacity: 0 } });
    const layers = { battle: layer('battle', 'leiji'), ash: layer('ash', 'huoyan-ash'), rain: layer('rain', 'huoyan-rain'), fire: layer('fire', 'huoyan'), farewell: layer('farewell', 'ending'), west: layer('west', matchMedia('(max-aspect-ratio: 1 / 1)').matches ? 'ending-west-tall' : 'ending-west') }; // 竖屏另有一张：土地、师徒四人都在框里
    const haze = h('div.ending-haze', { style: { opacity: 0 } });
    const SHOW = { battle: ['battle'], fire: ['fire'], ash: ['ash'], wind: ['ash'], rain: ['rain'], ask: ['rain'], bow: ['farewell'], west: ['west'] };
    const paintScene = (name) => {
      for (const [key, el] of Object.entries(layers)) el.style.opacity = SHOW[name].includes(key) && (key === 'west' || !scene?.alive) ? 1 : 0;
      haze.style.opacity = name === 'ash' && !scene?.alive ? 1 : 0;
      root.dataset.scene = name;
      if (name === 'west') setTimeout(() => scene?.rest(), ms(2400)); else scene?.scene(name);
    };
    const canvas = h('canvas.ending-fx');
    const root = h('div.screen.ending', { data: { ui: 'ending', step: 'return', scene: 'battle' } }, scene && stageCanvas, ...Object.values(layers), haze, canvas);
    stage.append(root);
    const fx = createFx(canvas);
    fx.ambient('ember');
    paintScene('battle');
    const roots = createFireRoots(root, scene, layers.fire);
    scene?.onlost(() => { scene.destroy(); scene = null; stageCanvas.remove(); paintScene(root.dataset.scene); roots.repaint(); });
    root.classList.toggle('painted', !!scene);
    // 他举着扇的那几拍，话从扇柄那儿冒出来
    const hero = () => { const [x, y] = scene.arc()[0]; return { x, y, bottom: y + innerHeight * 0.3 }; };
    const leaveRoom = room((who) => scene?.head(who) ?? (scene?.alive && who === 'wukong' ? hero() : null));
    const step = (name) => { root.dataset.step = name; paintScene(SCENE[name]); };

    // 抡一扇：扇子往后带、再划出去。风与雨、换过的地景都等他扫出去才跟上
    async function fan(n) {
      const turned = SCENE[`fan${n}`];
      root.dataset.step = `fan${n}`;
      scene?.scene(turned);
      if (!canSkipFans) await gesture({
        name: `fan${n}`, label: '举扇往下一挥', near: 0, enough: 0.25, onMove: (k) => scene?.poise(k),
        path: () => scene?.arc() ?? [[innerWidth * 0.66, innerHeight * 0.34], [innerWidth * 0.5, innerHeight * 0.26], [innerWidth * 0.3, innerHeight * 0.5]],
      }).done;
      await beat(`wave${n}`, async () => {
        scene?.grand(n);
        audio.sfx(`fan${n}`);
        await wait(300);
        paintScene(turned);
        fx.gale(-1); fx.weather(['', 'ash', 'wind', 'rain'][n], 3.4); if (n === 1) fx.ambient(null);
        await wait(1900);
      });
    }

    async function play() {
      // 扇子递还给她。她看了看，又推回来：火还没熄
      await beat('hand-back', () => wait(2700));
      step('refuse');
      await beat('push-back', () => wait(2100));
      await say(STORY.ending.refuse);
      for (const n of [1, 2, 3]) await fan(n);
      // 雨地里，砖缝中又爬出火来
      step('roots');
      roots.glow();
      await beat('relight', () => wait(1700));
      await say(STORY.ending.roots);
      root.dataset.step = 'fans';
      await runFanning(root, { roots, scene, fx, canSkip: canSkipFans, where: () => { const [x, y] = scene?.arc()[0] ?? [innerWidth * 0.6, innerHeight * 0.4]; return { x, y }; } });
      onQuenched();
      step('giveback');
      scene?.scene('query');
      await giveFan({ watch: canSkipFans });
      root.dataset.step = 'bow';
      await beat('thanks', async () => { await wait(300); scene?.scene('bow'); await wait(1900); }); // 先拜谢，再开口问
      root.dataset.step = 'ask';
      scene?.scene('query');
      await wait(420);
      if (campaign.flags.vow === 'promise') scene?.scene('turned'); // 又许过一回的，听见这一问先背过脸去
      await say(STORY.ending.ask);
      step('west');
      // 从走远的师徒慢慢移到停在路边的土地，停两秒
      const west = layers.west;
      west.classList.add('pan');
      await beat('west', async () => {
        const tall = innerHeight > innerWidth, far = tall ? '66% 58%' : '58% 52%', near = tall ? '4% 62%' : '2% 66%';
        await west.animate([{ transform: 'scale(1.2)', transformOrigin: far }, { transform: 'scale(1.34)', transformOrigin: far, offset: 0.3 }, { transform: 'scale(1.6)', transformOrigin: near }], { duration: Math.max(1, ms(calm() ? 1 : 5600)), easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {});
        await waitReal(ms(2000));
      });
      showEnd();
    }

    function showEnd() {
      const books = ledger(campaign);
      root.dataset.step = 'end';
      const ink = books.village.map((key, i) => {
        const cell = Object.keys(LEDGER.village).indexOf(key), [name, line] = LEDGER.village[key].split('：');
        return peekable(h('figure.sketch', { role: 'img', 'aria-label': LEDGER.village[key], data: { ink: key }, style: { '--i': i } }, h('i', { style: { backgroundPosition: `${(cell % 5) * 25}% ${Math.floor(cell / 5) * 50}%` } }), h('figcaption', { 'aria-hidden': 'true' }, h('span', {}, name), h('b', {}, LEDGER.brief[key]))), `ledger-${key}`, () => ({ name, say: line })); // 整句指着才报
      });
      root.append(h('div.ending-end', { data: { ui: 'ending-end' } },
        h('div.ledgers', {},
          h('section.ledger.heaven', { data: { ui: 'ledger-heaven' } }, h('h2', {}, LEDGER.titles.heaven), books.heaven.map((line) => h('p', {}, line))),
          h('section.ledger.village', { data: { ui: 'ledger-village', n: ink.length } }, h('h2', {}, LEDGER.titles.village), ink)),
        h('div.row', {},
          h('button.btn.primary', { type: 'button', data: { act: 'title' }, onclick: () => done('title') }, '继续西行'),
          h('button.ghost-btn', { type: 'button', 'aria-label': '重走这一难', data: { act: 'restart' }, onclick: restart }, glyph('loop')))));
    }
    // 重走会盖掉这份走完的存档，和标题上一样先问一声
    async function restart() { if (await confirmBox({ text: '旧存档会被覆盖', yes: '重新开始', no: '再想想' })) done('restart'); }
    // 重走时末页先垫着，等火墙那一镜盖上来再撤
    function done(kind) { leaveRoom(); roots.destroy(); scene?.destroy(); fx.destroy(); if (kind !== 'restart') root.remove(); resolve(kind); }

    Promise.race([scene?.ready.catch(() => {}) ?? Promise.resolve(), wait(4000)]).then(() => wipe('open')).then(play);
  });
}
