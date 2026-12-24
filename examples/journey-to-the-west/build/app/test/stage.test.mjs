// 战斗舞台的站位、比例与图片清单：不开浏览器就能查的部分。
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, SLOTS, RIGS, BODIES, BOSS_KEYS, bodyOf, ground, isTall, project, slotOf } from '../js/data/stages.js';
import { POSES, FAN, FX_SHEETS, TROOPS } from '../js/data/poses.js';
import { BATTLES, SKILLS, PARTY, ENEMIES } from '../js/data/combat.js';
import { attackArt, uiArt, unitArt, bgArt, TILE_ICON } from '../js/data/art.js';
import { FLY, LOOK, fanHolder } from '../js/battle/show.js';
import { createBattle } from '../js/rules/battle.js';
import { framing } from '../js/game/ending-stage.js';
import { coverCut } from '../js/ui/opening.js';
import { ROOTS } from '../js/rules/fans.js';
import { TRIAL } from '../js/game/trial.js';
import { pacer } from '../js/core/dom.js';
import { createCamera } from '../js/battle/camera.js';

const APP = new URL('../', import.meta.url);
const VIEWS = [[1280, 720], [1280, 800], [1440, 900], [1920, 1080], [390, 844], [360, 740], [430, 932], [667, 375], [568, 320]];

test('每场战斗的底景都有舞台参数，站位都踩在底景的地面上', () => {
  for (const [id, b] of Object.entries(BATTLES)) {
    const st = STAGES[b.bg];
    assert.ok(st, `${id} 的底景 ${b.bg} 没有舞台参数`);
    for (const mode of ['wide', 'tall']) for (const side of ['party', 'enemy']) for (const [x, y] of SLOTS[mode][side]) {
      assert.ok(y >= st[mode].y + 8, `${id} ${mode} ${side} (${x},${y}) 的脚高过地面远缘 ${st[mode].y}`);
      assert.ok(y <= st[mode].bottom, `${id} ${mode} ${side} (${x},${y}) 掉出底景下缘`);
    }
  }
});

test('地面换算可逆，越往前越大', () => {
  for (const rig of Object.values(RIGS)) for (const [x, y] of [[200, 460], [640, 520], [1100, 600]]) {
    const g = ground(rig, x, y), p = project(rig, g.X, g.d);
    assert.ok(Math.abs(p.x - x) < 1e-6 && Math.abs(p.y - y) < 1e-6);
    assert.ok(project(rig, 0, g.d - 1).s > p.s);
  }
});

test('竖屏：敌阵在上且小，我方在下且大', () => {
  const rig = RIGS.tall, scale = ([x, y]) => project(rig, 0, ground(rig, x, y).d).s;
  const foes = SLOTS.tall.enemy.map(scale), ours = SLOTS.tall.party.map(scale);
  assert.ok(Math.max(...foes) < Math.min(...ours));
  assert.ok(Math.max(...SLOTS.tall.enemy.map((s) => s[1])) < Math.min(...SLOTS.tall.party.map((s) => s[1])));
});

test('敌我分成两边：两队之间的空地明显宽过队内的间距', () => {
  const xs = (side, n) => SLOTS.wide[side].slice(0, n).map((p) => p[0]).sort((a, b) => a - b);
  const foes = xs('enemy', 4), ours = xs('party', 4), step = (list) => Math.max(...list.slice(1).map((x, i) => x - list[i]));
  const gap = ours[0] - foes[foes.length - 1];
  assert.ok(gap > 2 * Math.max(step(foes), step(ours)), `两队只隔 ${gap}，队内最宽 ${Math.max(step(foes), step(ours))}`);
  // 竖屏敌上我下：我方最靠后的人，头顶也不碰敌人的脚
  const rig = RIGS.tall, low = Math.max(...SLOTS.tall.enemy.map((p) => p[1]));
  for (const [i, k] of ['wukong', 'bajie', 'sha', 'pixie'].entries()) {
    const [x, y] = SLOTS.tall.party[i], g = ground(rig, x, y);
    assert.ok(project(rig, g.X, g.d, bodyOf(k).stand).y > low + 20, `${k} 的头顶到敌人脚下`);
  }
});

test('首领比例：牛魔王约为常人 1.35 倍；白牛四蹄着地高约 1.4 倍，身长两倍有余', () => {
  const man = ['bajie', 'sha', 'luosha', 'wukong'].reduce((n, k) => n + bodyOf(k).stand, 0) / 4;
  assert.ok(Math.abs(bodyOf('niumowang').stand / man - 1.35) < 0.12);
  assert.ok(Math.abs(bodyOf('whitebull').stand / man - 1.35) < 0.1);
  const { stand, idle } = POSES.whitebull, long = (stand.w * bodyOf('whitebull').m * idle.bodyH) / (900 * stand.bodyH);
  assert.ok(long / man > 2 && long / man < 2.3, `白牛身长 ${long.toFixed(2)} 米`);
});

test('首领血条只认真在场的单位', () => {
  for (const [id, keys] of Object.entries(BOSS_KEYS)) {
    assert.ok(BATTLES[id], id);
    for (const k of keys) assert.ok(BODIES[k], k);
  }
});

test('小手机横着拿是横屏，竖着拿才换竖屏的取景', () => {
  for (const [w, h] of [[667, 375], [640, 360], [568, 320], [844, 390], [1280, 800]]) assert.equal(isTall(w, h), false, `${w}x${h}`);
  for (const [w, h] of [[360, 640], [375, 667], [390, 844], [768, 1024]]) assert.equal(isTall(w, h), true, `${w}x${h}`);
});

test('镜头不论怎么推，都不会露出底景以外', () => {
  for (const bg of Object.keys(STAGES)) for (const [w, h] of VIEWS) {
    const cam = createCamera(bg), v = cam.resize(w, h), st = STAGES[bg][v.tall ? 'tall' : 'wide'];
    const left = v.rig.cx - st.ax * st.s, right = left + 1536 * st.s, top = st.y - STAGES[bg].floor * st.s;
    for (const [x, y, z] of [[0, 0, 1], [9999, 9999, 1.2], [-9999, -9999, 1.6], [9999, -9999, 2]]) {
      const c = cam.clampTo({ x, y, z, dolly: 0, roll: 0 });
      const hw = v.LW / 2 / c.z, hh = v.LH / 2 / c.z, at = `${bg} ${w}x${h} z${z}`;
      assert.ok(c.x - hw >= left - 0.5 && c.x + hw <= right + 0.5, `${at} 露出左右边`);
      assert.ok(c.y - hh >= top - 0.5 && c.y + hh <= st.bottom + 0.5, `${at} 露出上下边`);
    }
    for (const side of ['party', 'enemy']) for (let i = 0; i < 4; i += 1) {
      const [x] = slotOf(v.tall, side, i);
      assert.ok(x > v.left && x < v.left + v.LW, `${bg} ${w}x${h} ${side}${i} 站到画面外`);
    }
  }
});

test('姿势与特效清单：文件都在，着地点与格数对得上', () => {
  const file = (src) => new URL(src, APP);
  for (const [key, poses] of Object.entries(POSES)) for (const [pose, p] of Object.entries(poses)) {
    assert.ok(existsSync(file(p.src)), p.src);
    if (pose.startsWith('fan')) assert.ok(p.gripX > 0 && p.gripY > 0 && Number.isFinite(p.gripTilt), `${key}/${pose} 没有握柄处`);
    assert.ok(p.footX > 0 && p.footX < p.w && p.footY > 0 && p.footY <= p.h && p.bodyH > 0, `${key}/${pose}`);
    if (pose !== 'idle') { const [w, h] = webpSize(readFileSync(file(p.src))); assert.deepEqual([w, h], [p.w, p.h], p.src); }
  }
  for (const s of Object.values(FAN)) { assert.deepEqual(webpSize(readFileSync(file(s.src))), [s.w, s.h], s.src); assert.ok(s.gripX > 0 && s.gripX < s.w && s.gripY <= s.h, s.src); }
  for (const s of Object.values(FX_SHEETS)) {
    const [w, h] = webpSize(readFileSync(file(s.src)));
    assert.ok(s.cols * s.fw <= w + 1 && s.rows * s.fh <= h + 1 && s.frames <= s.cols * s.rows, s.src);
  }
});

test('打向敌人的法术都有彩绘弹道，各取各的贴图', () => {
  for (const [key, k] of Object.entries(SKILLS)) if (k.kind === 'mag' && ['enemy', 'enemies'].includes(k.target)) assert.ok(FLY[LOOK[k.fx]], `${key} 的 ${k.fx} 没有弹道贴图`);
  for (const [key, f] of Object.entries(FLY)) { const s = FX_SHEETS[f.sheet]; assert.ok(s, key); assert.ok(f.from >= 0 && f.to > f.from && f.to <= s.frames, key); }
});

test('高刷新率屏也只画约 60 帧；同一帧里几块画布得到同一个答案', () => {
  for (const hz of [30, 60, 75, 90, 120, 144, 165, 240]) {
    const due = pacer(); let n = 0;
    for (let i = 0; i < hz * 10; i += 1) { const now = 5000 + (i * 1000) / hz + (i % 3) * 0.2, a = due(now); assert.equal(due(now), a); n += a; }
    const fps = n / 10, want = Math.min(hz, 60);
    assert.ok(Math.abs(fps - want) < 1.5, `${hz} 赫兹画了 ${fps} 帧`);
  }
});

// 从 WebP 头里读宽高（VP8X / VP8L / VP8 三种）
function webpSize(b) {
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test('一扇吹出五万里：哪怕罗刹女先被打倒，扇扇子的也是她，不是替她记账的侍婢', () => {
  const state = createBattle({ battleId: 'luosha1', party: [{ key: 'wukong', level: 1 }], items: {}, seed: 7 });
  const [luosha, maid] = ['luosha', 'shibi'].map((key) => state.units.find((u) => u.key === key));
  assert.equal(fanHolder(state, luosha.id), luosha);
  Object.assign(luosha, { hp: 0, alive: false });
  assert.equal(fanHolder(state, maid.id), luosha);
});

test('连扇四十九扇：横竖画面里火线都在悟空身前，火退也退不到他背后', () => {
  for (const [w, h] of [[1440, 900], [1280, 800], [390, 844], [430, 932]]) {
    const F = framing(w, h), cut = coverCut(w, h, F.cx, 0.5, 1.02), x = (u) => (u - cut[0]) / cut[2];
    const right = F.hearth ? F.hearth[1] : x(F.far);
    assert.ok(right < F.fan.x, `${w}x${h}：火线右端 ${right.toFixed(2)} 越过了他的脚 ${F.fan.x}`);
    if (F.hearth) {
      const [x0, x1, y] = F.hearth, mid = (F.order.length - 1) / 2;
      assert.ok(x0 >= 0 && x0 < x1 && Math.abs(y - F.fan.y) < 0.03, `${w}x${h}：火要坐在他站的那块地上`);
      assert.deepEqual([...F.order].sort(), Array.from({ length: ROOTS }, (_, i) => i), '七处火根各占一段');
      F.order.reduce((far, slot) => { const d = Math.abs(slot - mid); assert.ok(d <= far, '由外往里熄，末了剩正中一团'); return d; }, Infinity);
    }
  }
});

test('试假扇：先扫出去，火才蹿；蹿到顶之后还留一段给人看清', () => {
  assert.ok(TRIAL.swing < TRIAL.turn && TRIAL.turn < TRIAL.peak && TRIAL.end - TRIAL.peak > 1);
});

test('手机横屏：同一站位，人比桌面画面矮，最高的牛魔王也不顶进上边那条', () => {
  const lift = (rig, [x, y], tall) => { const g = ground(rig, x, y); return y - project(rig, g.X, g.d, tall).y; };
  const at = SLOTS.wide.enemy[0];
  assert.ok(lift(RIGS.short, at, 2.78) < lift(RIGS.wide, at, 2.78) * 0.75);
});

test('按画面分的图都在包里，尺寸对得上：各人的普攻图标、残图砖面、骑兽、巡守、天兵与竖屏西行图', () => {
  const file = (src) => readFileSync(new URL(`../${src}`, import.meta.url));
  const icons = [...['wukong', 'bajie', 'sha', 'pixie', 'huobao'].map(attackArt), ...Object.values(TILE_ICON).map(uiArt)];
  for (const src of icons) assert.deepEqual(webpSize(file(src)), [192, 192], src);
  assert.equal(new Set(['wukong', 'bajie', 'sha', 'pixie', 'huobao'].map(attackArt)).size, 5, '五个人五样兵器');
  assert.equal(new Set(Object.values(TILE_ICON)).size, 5);
  for (const [src, size] of [[unitArt('pixie_ride'), [1000, 618]], [unitArt('patrol'), [1000, 619]], [TROOPS.src, [TROOPS.fw, TROOPS.fh]]]) assert.deepEqual(webpSize(file(src)), size, src);
  assert.ok(file(bgArt('ending-west-tall')).length > 1e5);
  assert.notEqual(PARTY.huobao.art, ENEMIES.firemob1.art, '收来的火妖与对面的火兵看得出不是一个');
});
