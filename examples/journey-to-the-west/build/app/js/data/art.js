// 美术资源路径与立绘的头像取景框（归一化：中心 x、中心 y、边长相对图高）。

export const FACES = {
  bajie: [0.47, 0.15, 0.25], crab: [0.5, 0.75, 0.42], form_chongzi: [0.5, 0.58, 0.42], form_lieyuan: [0.5, 0.15, 0.26],
  form_shenjiang: [0.46, 0.14, 0.25], form_xuangui: [0.5, 0.2, 0.24], gaoshao: [0.5, 0.19, 0.24], laozhe: [0.52, 0.14, 0.25],
  lingji: [0.52, 0.13, 0.25], luosha: [0.5, 0.14, 0.25], luosha_home: [0.53, 0.15, 0.25], mob_fire1: [0.52, 0.15, 0.25], huobao: [0.52, 0.15, 0.25],
  mob_fire2: [0.5, 0.15, 0.25], nezha: [0.5, 0.15, 0.25], niumowang: [0.52, 0.17, 0.26], pixie: [0.72, 0.2, 0.3],
  sha: [0.55, 0.14, 0.25], shibi: [0.47, 0.14, 0.25], tang: [0.45, 0.13, 0.25], tudi: [0.56, 0.18, 0.25],
  whitebull: [0.72, 0.5, 0.3], wukong: [0.47, 0.14, 0.25], yaojiang: [0.55, 0.14, 0.25], yumian: [0.55, 0.13, 0.25],
};

// 上线后换过画面的图：文件名带版次，老玩家的浏览器才不会拿缓存里的旧图。再换就改这里的数字并重命名文件，旧名不再用
export const REVISED = { 'bg/ending': 2, 'treasure/bihuojin': 2, 'treasure/dingfengdan': 2, 'units/bajie': 2, 'walk/bajie_front': 2, 'world/bajie': 2 };
const asset = (name, ext) => `assets/${name}${REVISED[name] ? `-v${REVISED[name]}` : ''}.${ext}`;
export const unitArt = (key) => asset(`units/${key}`, 'webp');
export const walkArt = (key) => asset(`world/${key}`, 'webp');
export const walkSheet = (key, dir) => asset(`walk/${key}_${dir}`, 'webp');
export const itemArt = (key) => asset(`items/${key}`, 'webp');
export const uiArt = (key) => asset(`ui/${key}`, 'webp');
export const placeArt = (scene) => uiArt(`place-${scene}`); // 四处地方各一枚圆画：过阵、标题、目标牌都用它
export const treasureArt = (key) => asset(`treasure/${key}`, 'jpg');
export const bgArt = (key) => asset(`bg/${key}`, 'jpg');
export const mapArt = (scene) => asset(`terrain/${scene}`, 'webp');
// 普攻图标各随兵器
export const attackArt = (key) => uiArt({ bajie: 'attack-rake', sha: 'attack-spade', pixie: 'attack-claw', huobao: 'attack-spear' }[key] ?? 'attack');
// 招式画：各人一张横排的图，每格一招，次序见 js/data/combat.js。七十二变的四张用形体立绘
const SHEETS = {
  'skill-wukong': ['ruyibang', 'huoyan', 'hengsao', 'qitian', 'zhenhai', 'douzhan'],
  'skill-bajie': ['jiuchipaba', 'gongdi', 'hengpa', 'tunshan', 'gangtie'],
  'skill-sha': ['xiangyaozhang', 'luohanjinshen', 'liusha', 'hufa', 'guiyuan'],
  'skill-pets': ['pishuijue', 'jinjing', 'jinglang', 'bingfeng', 'huolian', 'fenye', 'chiyan'],
  'skill-forms': ['shenjiang_sao', 'lieyan_quan', 'xuanbing_ji', 'poxue', 'luohan', 'sihai'],
};
const CELL = new Map(Object.entries(SHEETS).flatMap(([sheet, ids]) => ids.map((id, i) => [id, { src: uiArt(sheet), at: i / (ids.length - 1), n: ids.length }])));
export const skillSheet = (id) => CELL.get(id)?.src ?? null;
// 裁出一格，直接赋给 style
export function skillStyle(id) {
  const c = CELL.get(id);
  return c ? { backgroundImage: `url(${c.src})`, backgroundSize: `${c.n * 100}% 100%`, backgroundPosition: `${c.at * 100}% 0`, backgroundRepeat: 'no-repeat' } : {};
}
export const ELEMENT_ICON = { 金: 'element-metal', 木: 'element-wood', 水: 'element-water', 火: 'element-fire', 土: 'element-earth' };
// 残图砖面：画的是底下大概压着什么；火那块说不准，只刻一团火
export const TILE_ICON = { 金: 'tile-relic', 木: 'tile-vein', 水: 'tile-pouch', 火: ELEMENT_ICON.火, 土: 'tile-casket' };

// 用 CSS 背景把立绘裁成头像：返回可直接赋给 style 的对象。立绘原图 600×900。
export function faceStyle(key) {
  const [cx, cy, s] = FACES[key] ?? [0.5, 0.15, 0.25];
  const ratio = 600 / 900; // 宽/高
  const sizeX = 100 / (s / ratio); // 背景宽度占头像框的百分比
  const posX = ((cx - s / ratio / 2) / (1 - s / ratio)) * 100;
  const posY = ((cy - s / 2) / (1 - s)) * 100;
  return {
    backgroundImage: `url(${unitArt(key)})`,
    backgroundSize: `${sizeX.toFixed(1)}% auto`,
    backgroundPosition: `${Math.max(0, Math.min(100, posX)).toFixed(1)}% ${Math.max(0, Math.min(100, posY)).toFixed(1)}%`,
    backgroundRepeat: 'no-repeat',
  };
}
