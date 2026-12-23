// 场景里的排布：徒弟站哪里、名字与气泡落在哪里。纯计算，Node 可测。

const BODY = 74, HEAD = 88; // 两人并排或前后站，差这么多就不叠身子（地图单位）
// 先左右、再斜后斜前，最后站远一步
const SEATS = [[-84, -14], [86, 12], [-46, 92], [58, 96], [-168, 10], [170, -8], [50, -96], [-60, -96], [-130, 96], [140, 100], [-250, 4], [252, 8], [0, 178], [-170, -96], [170, -96]];

export const apart = (ax, ay, bx, by) => Math.abs(ax - bx) >= BODY || Math.abs(ay - by) >= HEAD;

// i 是第几个徒弟：各人先挑自己那一侧
export function restSpots(hero, i, taken, { open }) {
  for (let k = 0; k < SEATS.length; k += 1) {
    const [dx, dy] = SEATS[(k + i) % SEATS.length], x = hero.x + dx, y = hero.y + dy;
    if (taken.every((t) => apart(x, y, t.x, t.y)) && open(x, y)) return [x, y];
  }
  // 窄处一格格往外找
  for (let r = 80; r <= 400; r += 20) {
    for (let k = 0; k < 24; k += 1) {
      const t = (k + i * 8) * (Math.PI / 12), x = hero.x + Math.cos(t) * r, y = hero.y + Math.sin(t) * r;
      if (taken.every((o) => apart(x, y, o.x, o.y)) && open(x, y)) return [x, y];
    }
  }
  return null;
}

const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

// seats 是候选位置（框的上边中点），挑第一个谁也不压的；都压就挑压得最少的。
// was 是上一帧坐的位置：更靠前的候选要宽裕出几个像素才换过去，免得名字来回跳
export function placeBox(seats, w, h, blocked, view, was = 0) {
  let best = null;
  for (let index = 0; index < seats.length; index += 1) {
    const [cx, top] = seats[index];
    const x = Math.max(6, Math.min(view.w - w - 6, cx - w / 2)), y = Math.max(6, Math.min(view.h - h - 6, top));
    const box = [x, y, x + w, y + h], room = index < was ? 8 : 0, wide = [x - room, y - room, x + w + room, y + h + room];
    let cost = Math.abs(x - (cx - w / 2)) * 4 + Math.abs(y - top) * 4;
    for (const b of blocked) cost += overlap(wide, b);
    if (cost < 1) return { box, index };
    if (!best || cost < best.cost) best = { box, index, cost };
  }
  return best;
}

// 有人或阵压在界面卡片底下时，镜头该挪多少（屏幕像素）让它露出来。
// boxes 按要紧的先后排好；can(dx, dy) 判断镜头挪不挪得动（到了图边就不行）
export function clearOf(boxes, panels, can, max = 170) {
  for (const b of boxes) {
    const hit = panels.filter((p) => overlap(b, p) > 0);
    if (!hit.length) continue;
    const moves = [
      [0, Math.max(...hit.map((p) => p[3])) - b[1]], [0, Math.min(...hit.map((p) => p[1])) - b[3]],
      [Math.min(...hit.map((p) => p[0])) - b[2], 0], [Math.max(...hit.map((p) => p[2])) - b[0], 0],
    ].sort((m, n) => Math.abs(m[0] + m[1]) - Math.abs(n[0] + n[1]));
    for (const [dx, dy] of moves) {
      const to = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy];
      if (Math.abs(dx + dy) <= max && !panels.some((p) => overlap(to, p) > 0) && can(dx, dy)) return [dx, dy];
    }
  }
  return [0, 0];
}
