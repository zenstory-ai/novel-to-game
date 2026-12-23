// 绘景里的动静：水流、熔岩明灭、烟、炉火、旗。每样只在画面里看得见的小块上画，
// 水面与旗面取自底图本身，不另画一层；玩家系统设了减弱动效就一概不动。
import { MAP_PX_PER_UNIT as K } from '../data/maps.js';
import { image } from '../core/assets.js';
import { MOTION, layerArt } from './scenery.js';

const FLOW_GAP = 1 / 14; // 水面一秒换十四次就够顺
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

function puffSprite(rgb) {
  const c = canvasOf(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.45, `rgba(${rgb},.5)`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return c;
}

export async function createMotion(sceneId, map) {
  const spec = MOTION[sceneId] ?? {};
  const needFlow = (spec.flow?.length ?? 0) + (spec.glow?.length ?? 0) > 0;
  const [mask, flagMasks] = await Promise.all([
    needFlow ? image(layerArt(sceneId, 'flow')) : null,
    Promise.all((spec.flags ?? []).map((f) => image(layerArt(sceneId, f.id)))),
  ]);
  const px = ([x0, y0, x1, y1]) => [x0, y0, x1 - x0, y1 - y0].map((v) => Math.round(v * K));
  const maskPart = ([x, y, w, h], k) => { const c = canvasOf(w * k, h * k); c.getContext('2d').drawImage(mask, x / 2, y / 2, w / 2, h / 2, 0, 0, c.width, c.height); return c; };

  const flows = (spec.flow ?? []).map((f, i) => { const p = px(f.box); return { ...f, p, mask: maskPart(p, 1), work: canvasOf(p[2], p[3]), at: -1, seed: i * 0.37 }; });
  const glows = (spec.glow ?? []).map((box, i) => {
    const p = px(box), c = maskPart(p, 0.5), x = c.getContext('2d');
    x.globalCompositeOperation = 'source-in'; x.drawImage(map, ...p, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(255,96,20,.45)'; x.fillRect(0, 0, c.width, c.height);
    return { box, p, img: c, seed: i * 1.9 };
  });
  const flags = (spec.flags ?? []).map((f, i) => {
    const c = canvasOf(f.px[2], f.px[3]), x = c.getContext('2d');
    x.drawImage(flagMasks[i], 0, 0); x.globalCompositeOperation = 'source-in'; x.drawImage(map, ...f.px, 0, 0, f.px[2], f.px[3]);
    return { ...f, img: c, seed: i * 1.31 };
  });
  const smoke = spec.smoke?.length ? puffSprite(sceneId === 'huokou' ? '150,132,124' : '226,214,200') : null;
  const flame = spec.fire?.length ? puffSprite('255,176,72') : null;

  // 两份错开半轮的水面交替淡入淡出：看着一直在流，又不会越推越远
  function stepFlow(f, t) {
    if (t - f.at < FLOW_GAP && f.at >= 0) return;
    f.at = t;
    const x = f.work.getContext('2d'), [px0, py0, w, h] = f.p, n = Math.hypot(...f.dir) * 1;
    const at = (p) => { const d = (p - 0.5) * f.reach * K; return [(f.dir[0] / n) * d, (f.dir[1] / n) * d]; };
    const a = (t / f.secs + f.seed) % 1, b = (a + 0.5) % 1, [ax, ay] = at(a), [bx, by] = at(b);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    x.clearRect(0, 0, w, h);
    x.drawImage(map, px0 - ax, py0 - ay, w, h, 0, 0, w, h);
    x.globalAlpha = Math.abs(2 * a - 1);
    x.drawImage(map, px0 - bx, py0 - by, w, h, 0, 0, w, h);
    x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in';
    x.drawImage(f.mask, 0, 0, w, h);
  }

  return {
    // 坐标系已按地图单位摆好；sees(x0,y0,x1,y1) 判断这一块在不在画面里
    draw(ctx, t, sees) {
      for (const f of flows) {
        if (!sees(...f.box)) continue;
        stepFlow(f, t);
        ctx.drawImage(f.work, f.p[0] / K, f.p[1] / K, f.p[2] / K, f.p[3] / K);
      }
      if (glows.length || flame) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const g of glows) {
          if (!sees(...g.box)) continue;
          ctx.globalAlpha = 0.3 + 0.17 * Math.sin(t * 1.5 + g.seed) + 0.09 * Math.sin(t * 3.7 + g.seed * 2);
          ctx.drawImage(g.img, g.p[0] / K + Math.sin(t * 0.7 + g.seed) * 1.1, g.p[1] / K, g.p[2] / K, g.p[3] / K);
        }
        for (const f of spec.fire ?? []) {
          const [x, y] = f.at, r = f.r;
          if (!sees(x - r, y - r, x + r, y + r)) continue;
          ctx.globalAlpha = 0.34 + 0.12 * Math.sin(t * 9) + 0.08 * Math.sin(t * 23.1);
          ctx.drawImage(flame, x - r, y - r, r * 2, r * 2);
          for (let i = 0; i < 4; i += 1) {
            const p = (t * 1.5 + i / 4) % 1, s = r * 0.42 * (1 - p * 0.7);
            ctx.globalAlpha = 0.5 * (1 - p);
            ctx.drawImage(flame, x - s / 2 + Math.sin(i * 2.6 + t * 5) * r * 0.16, y + r * 0.12 - p * r * 0.55 - s / 2, s, s * 1.4);
          }
        }
        ctx.restore();
      }
      for (const f of flags) {
        const [x, y, w, h] = f.px.map((v) => v / K);
        if (!sees(x, y, x + w, y + h)) continue;
        // 越往下摆得越开，一浪一浪往下走
        const n = 9, sh = f.px[3] / n;
        for (let i = 0; i < n; i += 1) {
          const d = (i / n) ** 1.3 * (2.6 * Math.sin(t * 2.6 + f.seed - i * 0.55) + 1.2 * Math.sin(t * 4.3 + f.seed * 3 - i * 0.8) - 1.4 * f.pole);
          ctx.drawImage(f.img, 0, i * sh, f.px[2], sh + (i < n - 1 ? 1 : 0), x + d, y + (i * h) / n, w, h / n + (i < n - 1 ? 1 / K : 0));
        }
      }
    },
    // 烟在人和树之后画
    drawSmoke(ctx, t, sees) {
      for (const [x, y, r, rise, a] of spec.smoke ?? []) {
        if (!sees(x - r * 3, y - rise - r * 2, x + r * 3 + 30, y + r)) continue;
        for (let i = 0; i < 5; i += 1) {
          const p = (t * 0.16 + i / 5 + x * 0.013) % 1, s = r * (0.8 + p * 2.1);
          ctx.globalAlpha = a * Math.sin(p * Math.PI);
          ctx.drawImage(smoke, x + p * p * 26 + Math.sin(i * 2.2 + t * 0.8) * r * 0.35 - s, y - p * rise - s, s * 2, s * 2);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
