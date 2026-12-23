// 背景的底色：图还没到、或怎么也取不来时，先铺这层糊开的色，人不站在一片黑里。色块在 story/tones.js。
import { TONES, TONE_SIZE } from '../story/tones.js';

const made = new Map();
export function toneCanvas(id) {
  if (!TONES[id]) return null;
  if (made.has(id)) return made.get(id);
  const [w, h] = TONE_SIZE;
  const raw = atob(TONES[id][1]);
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i += 1) for (let k = 0; k < 3; k += 1) px[i * 4 + k] = raw.charCodeAt(i * 3 + k);
  const small = document.createElement('canvas');
  Object.assign(small, { width: w, height: h });
  small.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  const c = document.createElement('canvas');
  Object.assign(c, { width: 160, height: 90 });
  const g = c.getContext('2d');
  g.drawImage(small, 0, 0, 160, 90);
  g.filter = 'blur(9px)'; // 不支持 filter 的浏览器只是糊得粗一点
  g.drawImage(c, 0, 0);
  made.set(id, c);
  return c;
}
export const toneUrl = (id) => { const c = toneCanvas(id); return c ? `url("${c.toDataURL('image/jpeg', 0.8)}")` : ''; };

// 图没取到就隔一会儿再要，前后四次；还不行才算失败（done 收到 false）
export const RETRY_MS = [800, 2500, 6000];
export function fetchImage(img, src, done = () => {}) {
  let n = 0;
  const wanted = () => img.dataset.want === src;
  img.dataset.want = src;
  img.onload = () => { if (wanted()) done(true); };
  img.onerror = () => {
    if (!wanted()) return;
    if (n === RETRY_MS.length) { done(false); return; }
    setTimeout(() => { if (wanted()) img.src = src; }, RETRY_MS[n]);
    n += 1;
  };
  img.src = src;
}
