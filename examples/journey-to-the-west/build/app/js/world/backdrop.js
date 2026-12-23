// 绘景的底图与景深：合成整幅底图、盖上修补、算出光表、备好前景层与会动的小块。
import { MAP_SIZE, MAP_PX_PER_UNIT as K } from '../data/maps.js';
import { mapArt } from '../data/art.js';
import { image } from '../core/assets.js';
import { LAYERS, LIGHT, layerArt, patchesFor } from './scenery.js';
import { lightTable, LIGHT_CELL } from './light.js';
import { createMotion } from './motion.js';

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// 用蒙版从底图上裁出一块：颜色与底图同源，盖回原处严丝合缝
export function cutOut(source, mask, [x, y, w, h]) {
  const c = canvasOf(w, h), g = c.getContext('2d');
  g.drawImage(mask, 0, 0, w, h);
  g.globalCompositeOperation = 'source-in';
  g.drawImage(source, x, y, w, h, 0, 0, w, h);
  return c;
}

// facts：地图上看得见的后果（见 scenery.js 的 when）
export async function composeMap(sceneId, nav, facts = []) {
  const layers = LAYERS[sceneId] ?? [], patches = patchesFor(sceneId, facts), light = LIGHT[sceneId];
  const [art, patchArt, masks] = await Promise.all([
    image(mapArt(sceneId)),
    Promise.all(patches.map((p) => image(layerArt(sceneId, p.id)))),
    Promise.all(layers.map((l) => image(layerArt(sceneId, l.id)))),
  ]);
  const canvas = canvasOf(MAP_SIZE[0] * K, MAP_SIZE[1] * K), g = canvas.getContext('2d');
  g.drawImage(art, 0, 0, canvas.width, canvas.height);
  patches.forEach((p, i) => g.drawImage(patchArt[i], ...p.px));
  const mini = canvasOf(300, 200);
  mini.getContext('2d').drawImage(canvas, 0, 0, 300, 200);

  const cols = MAP_SIZE[0] / LIGHT_CELL, rows = MAP_SIZE[1] / LIGHT_CELL, small = canvasOf(cols * 2, rows * 2);
  const s = small.getContext('2d', { willReadFrequently: true });
  s.imageSmoothingQuality = 'high'; s.drawImage(canvas, 0, 0, small.width, small.height);
  const table = lightTable(s.getImageData(0, 0, small.width, small.height).data, cols, rows, { ...light, open: (cx, cy) => nav.grid[cy * nav.cols + cx] === 1 });

  return {
    canvas, mini, table, sun: light.sun, ink: light.ink,
    // u 是地图单位里的框，画的时候整个坐标系都按地图单位走
    layers: layers.map((l, i) => ({ ...l, u: l.px.map((v) => v / K), img: cutOut(canvas, masks[i], l.px), seen: 1, seed: i * 1.7 })),
    motion: await createMotion(sceneId, canvas),
  };
}
