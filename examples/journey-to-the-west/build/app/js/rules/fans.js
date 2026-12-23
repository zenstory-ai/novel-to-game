// 连扇四十九扇的节奏规则：一下一下按或按住都行，越到后面间隔越长；每七扇熄一处火根。纯逻辑，Node 可测。

export const FANS = { total: 49, perRoot: 7 };
export const ROOTS = FANS.total / FANS.perRoot;
// 第几处火根，这一处每扇之间隔多少毫秒。全程按住约十八秒
export const BEATS = [200, 240, 290, 350, 430, 520, 620];

export const createFanning = (pace = 1) => ({ count: 0, readyAt: 0, holding: false, queued: false, pace });
export const fansLeft = (f) => FANS.total - f.count;
export const fansDone = (f) => f.count >= FANS.total;
// 第 i 处火根还剩几分火（1 未动，0 已熄）
export const rootHeat = (f, i) => Math.max(0, Math.min(1, 1 - (f.count - i * FANS.perRoot) / FANS.perRoot));

// 按下：还在上一扇的收势里就记住这一下，等收势完了补上，不丢也不多攒
export const press = (f) => { f.holding = true; f.queued = true; };
export const release = (f) => { f.holding = false; };

// 推进到 now：该扇就扇一下，返回这一扇的事实；不该扇返回 null
export function step(f, now) {
  if (fansDone(f) || now < f.readyAt || !(f.holding || f.queued)) return null;
  const root = Math.floor(f.count / FANS.perRoot);
  const beat = BEATS[root] * f.pace;
  f.count += 1;
  f.queued = false;
  f.readyAt = now + beat;
  return { n: f.count, left: fansLeft(f), root, beat, out: f.count % FANS.perRoot === 0, done: fansDone(f) };
}
