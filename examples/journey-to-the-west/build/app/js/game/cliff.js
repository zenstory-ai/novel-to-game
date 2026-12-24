// 积雷山崖边：悟空先把棒放下，牛魔王的棍才跟着松；册子上没有的那几个，是带回洞里，还是由他们站在那儿。
// 底景左边画着洞门与石阶，洞口与阶脚的位置按底景图像素量

import { h, wait, calm } from '../core/dom.js';
import { CHOICES } from '../data/story.js';
import { chooseHere } from '../ui/dialogue.js';
import { gesture } from '../ui/gesture.js';
import { beat, disc, rope } from './acts.js';
import { audio } from '../core/audio.js';

const MOUTH = [330, 490], STEPS = [[0.29, 0.62], [0.42, 0.33]];
export const CLIFF_CAST = (asked) => [
  { id: 'yaojiang', art: 'yaojiang', at: [[0.045, 0.75], [0.08, 0.6]], face: 1 },
  { id: 'yumian', art: 'yumian', at: [[0.115, 0.79], [0.33, 0.61]], face: 1 },
  // 打到末了是头伏地的白牛：接着那一眼演，当面变回人形
  !asked && { id: 'whitebull', art: 'whitebull', at: [[0.38, 0.88], [0.27, 0.84]], face: 1, pose: 'down', poses: ['down'] },
  { id: 'niumowang', art: 'niumowang', at: [[0.38, 0.88], [0.27, 0.84]], face: 1, pose: asked ? 'down' : 'windup', poses: ['down', 'hit', 'windup'], alpha: asked ? 1 : 0 },
  { id: 'luosha', art: 'luosha', at: [[0.54, 0.88], [0.55, 0.84]], face: 1, pose: asked ? 'home' : 'plead', poses: ['plead', 'home'], alpha: asked ? 1 : 0 },
  { id: 'wukong', art: 'wukong', at: [[0.82, 0.88], [0.8, 0.86]], face: -1, pose: asked ? 'idle' : 'windup', poses: ['away', 'windup', 'cast'] },
  { id: 'nezha', art: 'nezha', at: [[0.51, 0.68], [0.54, 0.55]], face: -1, poses: ['book'], alpha: 0 },
].filter(Boolean);

// 白牛撑不住了，一寸寸变回牛魔王；他还要抡棍再打，悟空的棒也举起来了
export const standAgain = (act) => beat('stand-again', async () => { await wait(500); await act.morph('whitebull', 'niumowang', 1500); audio.sfx('step'); await wait(400); });
// 她挡在中间，一手按着那根铁棍，一手朝悟空拦着。把金箍棒按到底，对面才肯松手
export async function lowerStaff(act) {
  const u = act.U('wukong');
  let at = '';
  const pose = (name) => { if (name !== at) { at = name; act.pose('wukong', name); } };
  await gesture({
    name: 'staff', label: '把金箍棒往下放', near: 0, weight: (k) => 1.2 - 0.3 * k,
    path: () => { const p = act.head('wukong'), tall = p.bottom - p.y, x = p.x + tall * 0.12; return [[x, p.y + tall * 0.12], [x, p.y + tall * 0.12 + Math.max(150, tall * 0.62)]]; },
    onMove(k) { pose(k < 0.45 ? 'windup' : k < 0.97 ? 'idle' : 'cast'); if (!calm()) { u.sy = 1 - Math.sin(k * Math.PI) * 0.045; u.rot = 0.05 * (1 - k); } },
  }).done;
  pose('cast');
  Object.assign(u, { sy: 1, rot: 0 });
  await beat('staff-down', async () => { audio.sfx('heavy', { volume: 0.5 }); const p = act.stage.pt('wukong', 'feet'); act.fx.dust(p.x, p.y); await wait(420); await act.strike('niumowang', 'idle'); await wait(500); });
}
// 铁棍落地，他坐倒，她的手搭在他肩上，好一会儿没人动
export const yieldDown = (act) => beat('yield', async () => {
  audio.sfx('heavy');
  act.pose('niumowang', 'down');
  const p = act.stage.pt('niumowang', 'feet'); act.fx.dust(p.x, p.y, { count: 18 });
  act.pose('luosha', 'home');
  await act.walk('luosha', [[0.6, 0.885], [0.6, 0.845]], 620); // 站到他身前半步，不挤在他背后
  await act.turn('luosha', -1);
  await wait(1500);
});
// 索套上牛角：绳那头在哪吒手里
export async function leash(act) {
  const n = act.U('nezha');
  await beat('roll', async () => {
    n.alpha = 1; n.z = 3;
    await act.stage.tween(n, { z: act.tall ? 0.5 : 1.05 }, 520, 'out');
    rope(act, () => [act.at('nezha', 0.42, 0.12), act.at('niumowang', act.tall ? 0.8 : 0.88, act.tall ? 0.3 : 0.5)]);
    audio.sfx('slash', { volume: 0.5 });
    // 绳子一紧，他挣了一下，又伏回去
    const u = act.U('niumowang');
    await act.stage.tween(u, { ox: 0.3 }, 160, 'out'); await act.stage.tween(u, { ox: -0.12, rot: -0.05 }, 420, 'io'); await wait(500); await act.stage.tween(u, { ox: 0, rot: 0 }, 420, 'io');
    await act.strike('nezha', 'book');
    await wait(400);
  });
}

// 光只落在那两个身上
const PAIR = ['yumian', 'yaojiang'];
function light(act) { const [a, b] = PAIR.map((id) => act.stage.pt(id)), v = act.stage.camera.view; Object.assign(act.stage.spot, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, rx: v.LW * (act.tall ? 0.34 : 0.16), ry: v.LH * 0.26 }); }
// 册子念完了，镜头移到没被点名的那两个身上；哪吒还在画里
export const turnToPair = (act) => { light(act); return act.stage.focus(PAIR, act.tall ? 1.22 : 1.05, 1100, { dolly: 0 }); }; // 横屏推近了，他头顶就没地方放话
// 没人点名的两个缩在崖边。指着洞口，里头亮起灯，他们往那边挪一步；指着下山的路，悟空转过身去，崖上跟着暗一截
export async function askRoster(act) {
  const lamp = h('i.cave-lamp');
  const seat = () => { const p = act.spot(...MOUTH), r = act.root.getBoundingClientRect(); Object.assign(lamp.style, { left: `${p.x - r.left}px`, top: `${p.y - r.top}px` }); };
  act.root.append(lamp); seat(); light(act);
  addEventListener('resize', seat);
  const pick = await chooseHere({
    id: 'choice-roster',
    onSelect: (key) => {
      lamp.classList.toggle('on', key === 'free');
      act.pose('wukong', key === 'leave' ? 'away' : 'idle');
      act.stage.tween(act.stage.env, { dim: key === 'leave' ? 0.45 : 0 }, 400);
      PAIR.forEach((id, i) => act.stage.tween(act.U(id), { ox: key === 'free' ? 0.28 : 0, sy: key === 'leave' ? 0.94 : 1 }, 260 + i * 80, 'out'));
    },
    options: CHOICES.roster.options.map((o) => ({ ...o, ...(o.key === 'free'
      ? { spot: act.tall ? [104, 120] : [130, 150], at: () => act.spot(...MOUTH) }
      : { pic: disc('wukong', 'away'), at: () => { const p = act.head('wukong'), tall = p.bottom - p.y; return { x: Math.min(innerWidth - 62, p.x + tall * 0.42), y: p.y + tall * 0.7 }; } }) })),
  });
  removeEventListener('resize', seat);
  return pick;
}
// 一步三回头，上了石阶，进洞去
export const goHome = (act) => beat('home', async () => {
  act.root.querySelector('.cave-lamp')?.classList.add('on');
  act.pose('wukong', 'idle');
  const climb = async (id, late) => {
    const u = act.U(id);
    await wait(late);
    await act.walk(id, STEPS, 1300);
    await act.turn(id, 1); await wait(320); await act.turn(id, -1);
    const { view } = act.stage.camera, s = act.stage.info[view.tall ? 'tall' : 'wide'].s, m = u.d / view.rig.F; // 阶脚到洞口在底景上差多少，折成台上的米
    await act.stage.tween(u, { X: u.X - 135 * s * m, z: 118 * s * m, size: u.size * 0.8 }, 1300, 'lin', { step: (_, k) => { u.alpha = 1 - Math.max(0, (k - 0.72) / 0.28); } });
    u.alpha = 0;
  };
  act.stage.tween(act.stage.env, { dim: 0 }, 300);
  await Promise.all([climb('yumian', 0), climb('yaojiang', 750)]);
  await wait(400);
});
// 他转身就走，哪吒牵着人也走了。那两个往前追了半步，没人回头；洞里没有灯，天黑下来，崖上越来越小的两个影子
export const walkOff = (act) => beat('left', async () => {
  const { stage } = act;
  for (const id of PAIR) Object.assign(act.U(id), { ox: 0, sy: 1 });
  act.pose('wukong', 'away');
  await wait(300);
  act.walk('wukong', [[1.15, 0.9], [1.3, 0.88]], 1700, { back: true });
  act.root.querySelector('.rope')?.classList.add('gone');
  stage.tween(act.U('nezha'), { z: 3.4, X: act.U('nezha').hx + 2, alpha: 0 }, 1300, 'in2');
  await wait(500);
  // 两个小妖追上来，伸着脖子望
  await Promise.all(PAIR.map((id, i) => stage.tween(act.U(id), { ox: act.tall ? 0.35 : 0.8 }, 620 + i * 160, 'io', { step: (_, k) => { act.U(id).z = Math.abs(Math.sin(k * 3 * Math.PI)) * 0.06; } })));
  act.turn('luosha', -1);
  stage.focus(PAIR, 1.75, 900, { dolly: 0 });
  await wait(1300);
  // 没有人回头。肩膀塌下去，天也黑了
  light(act);
  for (const id of ['luosha', 'niumowang']) act.U(id).lit = false;
  stage.tween(stage.env, { dim: 0.78 }, 1500);
  act.fx.drift('leaf', -1, 18); audio.sfx('fan1', { volume: 0.18 });
  await Promise.all(PAIR.map((id, i) => stage.tween(act.U(id), { sy: 0.8, sx: 1.05, gray: 0.55, rot: 0.06 }, 900 + i * 200, 'io')));
  await wait(1100);
  await stage.wide(2400, 'io');
  await wait(900);
});
