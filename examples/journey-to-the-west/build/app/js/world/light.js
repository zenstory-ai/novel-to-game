// 场景的光：从绘景里算出一张低分辨率的明暗与火光表，人站到哪里就取哪里的光。
// 这里是纯计算（Node 可测）；给人物上色的那一步在 figures.js，只在换档时做一次。

export const LIGHT_CELL = 20; // 地图单位
const SHADE_STEPS = [0.62, 0.74, 0.86, 1];
const WARM_STEPS = [0, 0.3, 0.6, 1];

function spread(src, cols, rows, r) {
  // 沿两轴各做三遍盒式平滑，近似高斯；边上按最近的格子延伸
  let a = src;
  for (let pass = 0; pass < 3; pass += 1) {
    for (const along of [1, cols]) {
      const out = new Float32Array(a.length);
      const n = along === 1 ? cols : rows, lines = along === 1 ? rows : cols, step = along === 1 ? cols : 1;
      for (let l = 0; l < lines; l += 1) {
        for (let i = 0; i < n; i += 1) {
          let s = 0;
          for (let k = -r; k <= r; k += 1) s += a[l * step + Math.max(0, Math.min(n - 1, i + k)) * along];
          out[l * step + i * along] = s / (2 * r + 1);
        }
      }
      a = out;
    }
  }
  return a;
}

// data 是缩小后的绘景像素（RGBA，cols*2 × rows*2），open(cx, cy) 说明这一格走不走得到。
// shade：这块地比全场路面暗多少（树荫、屋影、焦土）；warm：离熔岩与灯火多近
export function lightTable(data, cols, rows, { open = () => true, hot = false, lamps = [], ambient = 0.3 } = {}) {
  const lum = new Float32Array(cols * rows), fire = new Float32Array(cols * rows), mask = new Float32Array(cols * rows);
  const mean = [0, 0, 0];
  for (let y = 0; y < rows * 2; y += 1) {
    for (let x = 0; x < cols * 2; x += 1) {
      const i = (y * cols * 2 + x) * 4, c = (y >> 1) * cols + (x >> 1);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      lum[c] += (r * 0.3 + g * 0.59 + b * 0.11) / 4;
      mean[0] += r; mean[1] += g; mean[2] += b;
      // 熔岩红得发暗、几乎没有蓝；残窑的红砖蓝色分量高，不算火
      if (hot && r > 85 && g < r * 0.46 && b < r * 0.27) fire[c] += 0.25 * Math.min(1, (r - 60) / 90);
    }
  }
  const ground = [];
  for (let c = 0; c < lum.length; c += 1) { mask[c] = open(c % cols, Math.floor(c / cols)) ? 1 : 0; if (mask[c]) ground.push(lum[c]); }
  ground.sort((a, b) => a - b);
  const ref = ground[Math.floor(ground.length * 0.6)] || 128;
  // 只在走得到的地面上取平均，别让屋顶和树冠的颜色混进来
  const weighted = spread(lum.map((v, i) => v * mask[i]), cols, rows, 1), weight = spread(mask, cols, rows, 1);
  const shade = new Float32Array(lum.length);
  for (let i = 0; i < shade.length; i += 1) shade[i] = weight[i] > 0.02 ? Math.max(0.55, Math.min(1.08, weighted[i] / weight[i] / ref)) : 1;
  const warm = spread(fire, cols, rows, 4).map((v) => Math.min(1, v * 24));
  for (const [lx, ly, lr, power] of lamps) {
    for (let y = 0; y < rows; y += 1) for (let x = 0; x < cols; x += 1) {
      const d = Math.hypot((x + 0.5) * LIGHT_CELL - lx, ((y + 0.5) * LIGHT_CELL - ly) * 1.4) / lr;
      if (d < 1) warm[y * cols + x] = Math.min(1, warm[y * cols + x] + power * (1 - d) * (1 - d) * (1 + 2 * d));
    }
  }
  // 环境色：整幅画的平均色相，按 ambient 的分量掺进人物
  const top = Math.max(...mean) || 1;
  const tone = mean.map((v) => 1 - ambient * (1 - v / top));
  return { cols, rows, shade, warm, tone };
}

function bilinear(a, cols, rows, x, y) {
  const fx = Math.max(0, Math.min(cols - 1.001, x / LIGHT_CELL - 0.5)), fy = Math.max(0, Math.min(rows - 1.001, y / LIGHT_CELL - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0, i = y0 * cols + x0;
  return (a[i] * (1 - u) + a[i + 1] * u) * (1 - v) + (a[i + cols] * (1 - u) + a[i + cols + 1] * u) * v;
}
export const lightAt = (t, x, y) => ({ shade: bilinear(t.shade, t.cols, t.rows, x, y), warm: bilinear(t.warm, t.cols, t.rows, x, y) });

const step = (v, steps, was) => {
  let best = 0;
  for (let i = 1; i < steps.length; i += 1) if (Math.abs(steps[i] - v) < Math.abs(steps[best] - v)) best = i;
  // 站在两档交界处时留在原来那一档，不来回跳
  if (was != null && Math.abs(best - was) === 1 && Math.abs(v - steps[was]) < Math.abs(steps[best] - steps[was]) * 0.62) return was;
  return best;
};
// 归到几档，人物按档缓存上过色的图；was 是上一次的档
export function lightStep(l, was = null) {
  const shade = step(l.shade, SHADE_STEPS, was?.shade), warm = step(l.warm, WARM_STEPS, was?.warm);
  return was && was.shade === shade && was.warm === warm ? was : { shade, warm, key: `${shade}${warm}` };
}
// 这一档往人物上乘的颜色（受光处与脚下）和火光的强度
export function tintOf(tone, s) {
  const k = SHADE_STEPS[s.shade], w = WARM_STEPS[s.warm];
  const cool = (1 - k) * 0.22; // 背光处偏冷一点
  const mul = tone.map((v, i) => Math.min(1, v * (k + (1 - k) * 0.32) * [1 - cool, 1 - cool * 0.35, 1][i]));
  return { mul, foot: mul.map((v, i) => v * [0.84, 0.78, 0.74][i]), warm: w };
}
