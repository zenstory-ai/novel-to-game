// 人物贴图的缓存：按屏上大小精缩、按光的档位上色、把轮廓压成地上的影子。全都只在第一次用到时做一次。
import { tintOf } from './light.js';

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

export function createFigureCache() {
  let store = new Map();
  // 逐帧用高质量缩放很贵（视网膜屏走路会掉到 24 帧）：人物按屏上大小精缩一次存起来，之后每帧直接贴
  function cached(img, tag, make) {
    if (!store.has(img)) store.set(img, new Map());
    const m = store.get(img);
    if (!m.has(tag)) m.set(tag, make());
    return m.get(tag);
  }
  function fit(img, scale) {
    if (scale >= 1) return { img, k: 1 };
    return cached(img, `fit ${scale.toFixed(3)}`, () => {
      const c = canvasOf(img.width * scale, img.height * scale), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
      return { img: c, k: scale };
    });
  }
  // 受光：上半身吃环境色，脚下沾地面的暗与尘；近火处自下而上补一层火光
  function lit(img, scale, light, tone) {
    const f = fit(img, scale);
    return cached(img, `lit ${scale.toFixed(3)} ${light.key}`, () => {
      const { mul, foot, warm } = tintOf(tone, light), c = canvasOf(f.img.width, f.img.height), x = c.getContext('2d');
      const css = (v, a = 1) => `rgba(${v.map((n) => Math.round(n * 255)).join(',')},${a})`;
      x.drawImage(f.img, 0, 0);
      const g = x.createLinearGradient(0, c.height * 0.1, 0, c.height * 0.9);
      g.addColorStop(0, css(mul)); g.addColorStop(0.62, css(mul)); g.addColorStop(1, css(foot));
      // 立绘比绘景鲜：先收一点饱和，再垫一层薄薄的空气色，黑线不至于死黑
      x.globalCompositeOperation = 'saturation'; x.fillStyle = 'rgba(128,128,128,.2)'; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'lighten'; x.fillStyle = css(tone.map((v) => v * 0.17)); x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'multiply'; x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      if (warm > 0) {
        const w = x.createLinearGradient(0, c.height * 0.12, 0, c.height * 0.9);
        w.addColorStop(0, `rgba(255,120,50,${0.1 * warm})`); w.addColorStop(1, `rgba(255,104,34,${0.5 * warm})`);
        x.globalCompositeOperation = 'overlay'; x.fillStyle = w; x.fillRect(0, 0, c.width, c.height);
      }
      x.globalCompositeOperation = 'destination-in'; x.drawImage(f.img, 0, 0);
      return { img: c, k: f.k };
    });
  }
  // 影子：轮廓填成地影色，先缩小再放大，边缘自然虚开
  function shade(img, scale, ink) {
    const f = fit(img, scale), k = f.k * 0.3;
    return cached(img, `shade ${scale.toFixed(3)} ${ink}`, () => {
      const c = canvasOf(img.width * k, img.height * k), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.drawImage(f.img, 0, 0, c.width, c.height);
      x.globalCompositeOperation = 'source-in'; x.fillStyle = ink; x.fillRect(0, 0, c.width, c.height);
      return { img: c, k };
    });
  }
  // 人物轮廓光同样只模糊一次
  function glow(img, scale, color, dpr) {
    return cached(img, `glow ${scale.toFixed(3)} ${color}`, () => {
      const pad = Math.ceil(28 * dpr), c = canvasOf(img.width * scale + pad * 2, img.height * scale + pad * 2), x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.shadowColor = color; x.shadowBlur = 16 * dpr;
      x.drawImage(img, pad, pad, c.width - pad * 2, c.height - pad * 2);
      return { img: c, pad: pad / scale, k: scale };
    });
  }
  return { fit, lit, shade, glow, clear() { store = new Map(); } };
}
