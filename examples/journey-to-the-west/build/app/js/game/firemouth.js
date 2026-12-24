// 火焰山口的两段：试扇，和拿住的那个火妖是留是放。右边是悟空，路边一小簇火在他跟前，山口的大火在当中，再过去是庄东头两间草棚。

import { h, wait, calm } from '../core/dom.js';
import { STORY, CHOICES } from '../data/story.js';
import { itemArt } from '../data/art.js';
import { FAN } from '../data/poses.js';
import { say, chooseHere } from '../ui/dialogue.js';
import { beat, disc, rope } from './acts.js';
import { crossed } from '../battle/signs.js';
import { audio } from '../core/audio.js';

const img = (src) => h('img', { src, alt: '' });
const NEAR = [[0.45, 0.86], [0.3, 0.8]], SHEDS = [[0.13, 0.8], [0.2, 0.62]], MOUTH = [[0.41, 0.44], [0.55, 0.235]];
export const FAN_TRIAL_CAST = [
  { id: 'sha', art: 'sha', at: [[0.93, 0.83], [0.88, 0.7]], face: -1, poses: ['hit'] },
  { id: 'wukong', art: 'wukong', at: [[0.67, 0.88], [0.66, 0.86]], face: -1, pose: 'fanup', poses: ['fanup', 'fanout', 'hit'] },
  { id: 'tudi', art: 'tudi', at: [[1.12, 0.94], [1.2, 0.93]], face: -1, alpha: 0 },
];

// 布景：一簇小火、两间草棚、三只鸡。after 是扇过之后的样子；catchFire 是山口的火顺着风扑上草棚，墨色开了才演
export async function dressFireMouth(act) {
  act.fan('wukong');
  const sheds = await act.prop('assets/stage/sheds.webp', { at: SHEDS, h: act.tall ? 0.72 : 0.86, face: 1 });
  const hens = await Promise.all([0, 1, 2].map((i) => act.prop('assets/stage/hens.webp', { at: [[0.13 + i * 0.045, 0.84 + i * 0.012], [0.16 + i * 0.12, 0.65 + i * 0.012]], h: 0.2, cols: 3, cell: i })));
  const fires = [];
  const flame = (at, size, wide = 1.4) => act.blaze(at, size, wide).then((s) => { if (s) fires.push(s); return s; });
  const small = await flame(NEAR, 0.42);
  const home = { X: sheds.X, hens: hens.map((x) => x.X) };
  let lift = 0;
  // 棚上的草一掀一掀，鸡往外跑；放下就各回各处
  function flutter(on) {
    lift += 1;
    const mine = lift;
    hens.forEach((x, i) => act.stage.tween(x, { X: home.hens[i] + (on ? 1 + i * 0.35 : 0) }, on ? 1300 : 500, 'io', { step: (_, k) => { x.z = calm() ? 0 : Math.abs(Math.sin(k * 14)) * 0.1; x.seek((((k * 9 + i) | 0) % 3 + 0.01) / 3); } }));
    if (!on) { act.stage.tween(sheds, { rot: 0, sy: 1 }, 260, 'out'); return; }
    (async () => { for (let n = 0; n < 4 && mine === lift; n += 1) { await act.stage.tween(sheds, { rot: 0.035, sy: 1.05 }, 160, 'out'); const m = act.stage.camera.matrix(), q = act.mark(SHEDS); act.fx.burst((q.x - m.tx) / m.z, (q.y - 110 - m.ty) / m.z, { colors: ['#e0b264', '#c08a3e', '#f3d696'], count: 9, speed: 260, g: 200, life: 0.8, size: 5, shape: 'streak' }); await act.stage.tween(sheds, { rot: 0.01, sy: 1 }, 200, 'io'); } })();
  }
  return {
    small, flutter,
    after(kind) {
      act.gust(null);
      flutter(false);
      act.pose('wukong', 'fanup');
      act.stage.env.fire = kind === 'full' ? 0.7 : 0.45;
      act.stage.tween(small, { size: small.size * 2.1 }, 500, 'out');
    },
    catchFire: () => beat('sheds-catch', async () => {
      const m = act.stage.camera.matrix(), base = (p) => [(p.x - m.tx) / m.z, (p.y - m.ty) / m.z], from = base(act.mark(MOUTH)), at = act.mark(SHEDS), lift = act.tall ? 34 : 84;
      await wait(260);
      audio.sfx('firefx');
      hens.forEach((x, i) => act.stage.tween(x, { X: x.X + (act.tall ? 3 : 6) }, 1500 + i * 200, 'sine', { step: (_, k) => { x.z = calm() ? 0 : Math.abs(Math.sin(k * 18)) * 0.12; x.seek((((k * 14 + i) | 0) % 3 + 0.01) / 3); } }).then(() => x.remove()));
      const spots = [[-0.06, 0.34, 0.75], [0.05, 0.26, 0.62], [0.02, 0, 0.5]];
      for (const [i, [dx, up, size]] of spots.entries()) {
        const to = base({ x: at.x + (i - 1) * (act.tall ? 22 : 60), y: at.y - lift });
        act.fx.bolt(from[0], from[1], to[0], to[1], { el: '火', dur: 0.5, size: 26 });
        await wait(520);
        audio.sfx('firefx', { volume: 0.6 }); act.fx.fire(to[0], to[1]);
        act.blaze(SHEDS.map(([x, y]) => [x + dx * (act.tall ? 1.8 : 1), y + 0.006]), size, 1.5, up).then((s) => { const full = s.size; s.size = full * 0.2; act.stage.tween(s, { size: full }, 700, 'out'); });
      }
      act.stage.tween(sheds, { bright: 0.5 }, 900);
      await wait(1300);
    }),
  };
}

// 扇子指向哪里，风痕就画到哪里：指小火，停在小火；指山口，穿过火一直吹到草棚
export async function aimFan(act, set) {
  const at = { ember: () => { const p = act.mark(NEAR); return { x: p.x, y: p.y - 26 }; }, full: () => { const p = act.mark(MOUTH); return { x: p.x, y: p.y }; } };
  const hand = () => act.at('wukong', 1.02, 0.12), roof = () => { const p = act.mark(SHEDS); return { x: p.x + 10, y: p.y - (act.tall ? 46 : 90) }; };
  const show = (key) => {
    act.pose('wukong', key ? 'fanout' : 'fanup');
    act.gust(key ? [hand(), at[key](), ...(key === 'full' ? [roof()] : [])] : null);
    set.flutter(key === 'full');
    if (key) audio.sfx('fan1', { volume: key === 'full' ? 0.5 : 0.25 });
  };
  // 两处先各比一比再让他挑：小火那边风吹到就停，山口那边风一路刮到草棚
  await beat('weigh', async () => { await wait(300); show('ember'); await wait(1300); show('full'); await wait(2100); show(null); await wait(400); });
  const pick = await chooseHere({
    id: 'choice-fantrial', onSelect: show,
    pull: { pic: img(FAN.up.src), over: true, at: () => act.at('wukong', 1.06, -0.24) },
    options: CHOICES.fanTrial.options.map((o) => ({ ...o, spot: o.key === 'ember' ? [118, 100] : [Math.min(250, innerWidth * 0.42), 170], at: at[o.key] })),
  });
  show(pick);
  await wait(500);
  return pick;
}

// 封妖时已经扇过、知道是假的：他举起来又放下，说破了，火苗自己蹿了起来
export async function knownFake(act, set) {
  await beat('lower', async () => { await wait(300); await act.strike('wukong', 'idle'); await wait(300); });
  await say(STORY.trial.known);
  await beat('surge', async () => { audio.sfx('firefx'); set.after('ember'); await wait(900); });
}

// 土地从画右跑进来报信
export const tudiRuns = (act) => beat('tudi-runs', async () => { act.pose('wukong', 'idle'); act.U('tudi').alpha = 1; await act.walk('tudi', [[0.81, 0.92], [0.86, 0.9]], 760); await act.turn('tudi', -1); });

// ---------- 火妖去留 ----------
// 土地退下去；悟空牵着绳，那头拴着他
export async function bringCaught(act) {
  const imp = act.U('huobao');
  let lead = null;
  await beat('led-in', async () => {
    await act.walk('tudi', [[1.12, 0.84], [1.25, 0.76]], 900);
    act.U('tudi').alpha = 0;
    imp.alpha = 1; imp.X = imp.hx + 2.5;
    await act.strike('wukong', 'reach');
    lead = rope(act, () => [act.at('wukong', 0.44, 0.3), act.at('huobao', 0.6, 0.06)]);
    await act.walk('huobao', [[0.86, 0.83], [0.8, 0.72]], 1000);
    await act.turn('huobao', -1);
  });
  return lead;
}
// 往自己这边拉，收下；或把绳结扯开，放走
export async function askDeal(act) {
  const him = () => act.at('huobao', 0.6, 0.06), imp = act.U('huobao');
  const mid = () => { const a = act.at('wukong', 0.44, 0.3), b = him(); return { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + 6 }; };
  return chooseHere({
    id: 'choice-deal',
    onSelect: (key) => act.stage.tween(imp, { ox: key === 'keep' ? -0.5 : key ? 0.35 : 0, rot: key === 'keep' ? -0.06 : 0 }, 260, 'out'),
    pull: { pic: img(itemArt('buyaosheng')), at: mid },
    options: CHOICES.deal.options.map((o) => ({ ...o, ...(o.key === 'keep'
      ? { pic: disc('huobao', 'idle'), at: () => act.at('wukong', act.tall ? 1.28 : 1.1, act.tall ? 0.1 : 0.34) }
      : { pic: crossed(img(itemArt('buyaosheng'))), at: () => (innerHeight <= 420 ? act.at('huobao', 1.1, 1) : act.at('huobao', act.tall ? 1.66 : 1.5, 0)) }) })),
  });
}
export async function settleCaught(act, lead, pick) {
  await beat(pick === 'keep' ? 'led-off' : 'let-go', async () => {
    act.stage.tween(act.U('huobao'), { ox: 0, rot: 0 }, 160, 'out');
    if (pick === 'keep') { audio.sfx('quest'); await act.walk('huobao', [[0.54, 0.84], [0.52, 0.74]], 900); await wait(300); return; }
    audio.sfx('slash');
    await lead.cut();
    await act.stage.tween(act.U('huobao'), { sy: 0.86 }, 220, 'out'); await act.stage.tween(act.U('huobao'), { sy: 1 }, 200, 'io'); // 他弯腰一谢，跑远了
    await act.walk('huobao', [[1.12, 0.8], [1.25, 0.7]], 1000);
  });
  lead.remove();
}
