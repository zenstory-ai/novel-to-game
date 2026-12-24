// 战斗舞台数据：每张底景怎样取景、地面从哪里开始、光从哪里来；每个单位多高、脚踩在图上哪一点；站位。
// 只有数字，不碰 DOM，Node 自测直接读。
//
// 舞台坐标：X 米（左负右正）、d 米（离相机的纵深）、z 米（离地高度）。
// 相机水平放置、只上下移动地平线，所以竖直线不收束，平面立绘放进去不变形：
//   屏幕 x = cx + F·X/d，屏幕 y = HZ + F·(CH − z)/d（逻辑像素）
//
// 底景按「地面远沿」一分为二：远沿以上等比缩放；远沿以下是地面，纵向另乘 stretch。
// 水平相机下，地面的纵向拉伸严格等于把机位抬高，不会破坏透视。

// 横屏：宽 1280 为基准，机高 3.1 米。竖屏：宽 390 为基准，机位抬到 6 米，敌远我近。
export const RIGS = {
  wide: { W: 1280, F: 1476, CH: 3.1, HZ: 60, cx: 640 },
  short: { W: 1280, F: 1476, CH: 4.4, HZ: 60, cx: 640 }, // 手机横屏：机位抬高，站位不变，人小三成
  tall: { W: 390, F: 900, CH: 6.0, HZ: -26, cx: 195 },
};

const LIGHT = {
  // shadow：每 1 米身高的影子在地面偏 [右, 靠近镜头]；rim：边缘光从哪一侧来 [左右, 上]（屏幕方向，左为负）
  cuiyun: { shadow: [0.56, 0.32], shadowCol: [0.16, 0.30, 0.34], shadowA: 0.62, rim: [-0.7, 0.8], rimCol: [1.0, 0.95, 0.76], rimA: 0.62, top: [1.03, 1.02, 0.96], foot: [0.72, 0.87, 0.86], bg: [1.0, 1.02, 1.0], sat: 1.04 },
  huoyan: { shadow: [0.72, 0.42], shadowCol: [0.30, 0.09, 0.15], shadowA: 0.72, rim: [-0.8, 0.7], rimCol: [1.0, 0.62, 0.24], rimA: 0.9, top: [1.06, 0.98, 0.9], foot: [0.92, 0.66, 0.62], bg: [0.84, 0.80, 0.86], sat: 0.84 },
  moyundong: { shadow: [-0.62, 0.34], shadowCol: [0.31, 0.22, 0.34], shadowA: 0.6, rim: [0.8, 0.75], rimCol: [1.0, 0.88, 0.78], rimA: 0.6, top: [1.03, 1.0, 0.97], foot: [0.86, 0.79, 0.86], bg: [1.0, 0.97, 0.99], sat: 1.06 },
  leiji: { shadow: [-0.72, 0.42], shadowCol: [0.10, 0.08, 0.19], shadowA: 0.74, rim: [0.85, 0.65], rimCol: [1.0, 0.86, 0.62], rimA: 0.78, top: [0.98, 0.97, 1.02], foot: [0.66, 0.65, 0.82], bg: [1.0, 0.99, 1.02], sat: 1 },
  bibotan: { shadow: [0.2, 0.2], shadowCol: [0.03, 0.22, 0.3], shadowA: 0.5, rim: [-0.4, 0.9], rimCol: [0.7, 1.0, 1.0], rimA: 0.7, top: [0.86, 1.02, 1.06], foot: [0.5, 0.84, 0.9], bg: [1.0, 1.0, 1.0], sat: 1 },
  xumi: { shadow: [0.5, 0.3], shadowCol: [0.3, 0.26, 0.24], shadowA: 0.5, rim: [0.6, 0.8], rimCol: [1.0, 0.95, 0.76], rimA: 0.5, top: [1.03, 1.02, 0.98], foot: [0.9, 0.86, 0.8], bg: [1.0, 1.0, 1.0], sat: 1 },
};

// floor：底景图里地面远沿的行（图高 1024）；y：远沿落在屏幕逻辑坐标的哪一行；s：每图像像素多少逻辑像素；
// ax：底景图里对准画面中线的列（图宽 1536）；bottom：图底边落在哪一行
export const STAGES = {
  cuiyun: {
    light: LIGHT.cuiyun, ambient: 'leaf', floor: 738,
    wide: { y: 424, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 250, s: 0.70, ax: 800, bottom: 1010 },
  },
  huoyan: {
    light: LIGHT.huoyan, ambient: 'ember', floor: 702,
    wide: { y: 420, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 250, s: 0.70, ax: 640, bottom: 1010 },
  },
  moyundong: {
    light: LIGHT.moyundong, ambient: 'mist', floor: 612,
    wide: { y: 412, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 250, s: 0.70, ax: 560, bottom: 1010 },
  },
  leiji: {
    light: LIGHT.leiji, ambient: 'mist', floor: 668,
    wide: { y: 416, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 250, s: 0.70, ax: 520, bottom: 1010 },
  },
  // 只演剧情、不开打的几处
  bibotan: {
    light: LIGHT.bibotan, ambient: null, floor: 520,
    wide: { y: 420, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 330, s: 0.70, ax: 1010, bottom: 1010 },
  },
  xumi: {
    light: LIGHT.xumi, ambient: null, floor: 690,
    wide: { y: 424, s: 0.9167, ax: 768, bottom: 836 },
    tall: { y: 300, s: 0.70, ax: 1010, bottom: 1010 },
  },
};

// 站位：脚点的屏幕逻辑坐标（两种取景各一套），由它反解出地面坐标、缩放与前后遮挡。
// 敌我各成一条斜线，中间留一块空地：两队之间要比队内宽得多，一眼分得出谁跟谁一边。
// 我方第五格给来助阵的（土地、哪吒），站在悟空斜后方，不压坐骑。
export const SLOTS = {
  wide: {
    enemy: [[250, 512], [128, 586], [424, 450], [330, 610], [96, 448]],
    party: [[806, 592], [1060, 526], [926, 484], [1182, 606], [752, 458]],
  },
  tall: {
    enemy: [[195, 336], [66, 326], [326, 318], [118, 296], [272, 294]],
    party: [[84, 614], [330, 542], [196, 546], [276, 698], [58, 500]],
  },
};

// 单位：m 是图里 900 像素高对应多少米；foot 是两脚之间的着地点（图像像素）；
// stand 是正常站直的身高（米），关键姿势按它对齐体量；w 是身体半宽（米），给选中圈和点击区用。
// shift 只在横屏用：身子太长的往后让几步，别挡住身后同伴的脸。
const body = (m, foot, stand, w = 0.55, extra = {}) => ({ m, foot, stand, w, ...extra });
export const BODIES = {
  wukong: body(1.86, [285, 838], 1.72, 0.6), bajie: body(2.02, [275, 868], 1.84, 0.62), sha: body(2.12, [345, 862], 1.98, 0.56), pixie: body(1.52, [320, 842], 1.4, 0.72, { beast: true }),
  huobao: body(1.86, [310, 868], 1.78, 0.5),
  luosha: body(1.98, [350, 878], 1.78, 0.6), shibi: body(1.88, [345, 878], 1.72, 0.55),
  mob_fire1: body(1.92, [310, 868], 1.86, 0.5), mob_fire2: body(2.18, [280, 868], 2.02, 0.66),
  yumian: body(1.96, [345, 868], 1.8, 0.6), yaojiang: body(2.12, [320, 862], 1.98, 0.62),
  niumowang: body(2.78, [330, 862], 2.52, 0.86), whitebull: body(3.9, [330, 812], 2.45, 1.5, { beast: true, shift: -0.55 }),
  form_chongzi: body(1.5, [300, 860], 1.4, 0.45, { fly: true }), form_lieyuan: body(2.0, [330, 850], 1.8, 0.62),
  form_shenjiang: body(2.0, [300, 868], 1.86, 0.62), form_xuangui: body(1.98, [290, 868], 1.82, 0.7),
  crab: body(1.6, [300, 880], 1.0, 0.8), nezha: body(1.9, [240, 880], 1.7, 0.5), tudi: body(1.7, [330, 862], 1.55, 0.5),
  lingji: body(2.0, [290, 878], 1.9, 0.5), patrol: body(1.9, [260, 545], 1.55, 0.8), pixie_ride: body(1.9, [500, 532], 1.72, 1.2, { beast: true }),
};
export const bodyOf = (art) => BODIES[art] ?? body(1.9, [300, 868], 1.75);

// 哪一位占用上缘的首领血条
export const BOSS_KEYS = { luosha1: ['luosha'], luosha: ['luosha'], yumian: ['yumian'], niu1: ['niumowang'], niumowang: ['whitebull', 'niumowang'] };

export const isTall = (w, h) => w / h < (w < 700 ? 1.2 : 0.86); // 窄而横的小手机仍算横屏，不然对面的人全在画外

// 取景：视口像素 → 逻辑画布。返回每逻辑像素多少 CSS 像素、画面左上角的逻辑坐标
export function fitView(w, h) {
  const tall = isTall(w, h);
  const rig = RIGS[tall ? 'tall' : h <= 440 ? 'short' : 'wide'];
  let k;
  if (tall) k = Math.max(w / 430, Math.min(w / 390, h / 760)); // 矮屏手机略缩，竖屏平板按宽铺满
  else if (h <= 440) k = w / 1400; // 手机横屏：退到底景的边，顶条与指令台之间才装得下两排人
  else k = Math.max(w / 1400, Math.min(Math.max(w / 1280, h / 800), h / 720)); // 比 16:9 还扁的窗口按高收，别把最高的首领顶出画面
  const LW = w / k, LH = h / k;
  const top = tall ? 0 : 720 + (LH - 720) * 0.4 - LH;
  return { tall, rig, k, LW, LH, left: rig.cx - LW / 2, top };
}

export const ground = (rig, x, y) => { const d = (rig.F * rig.CH) / (y - rig.HZ); return { X: ((x - rig.cx) * d) / rig.F, d }; };
export const project = (rig, X, d, z = 0, camX = 0) => ({ x: rig.cx + (rig.F * (X - camX)) / d, y: rig.HZ + (rig.F * (rig.CH - z)) / d, s: rig.F / d });

export function slotOf(tall, side, slot) {
  const table = SLOTS[tall ? 'tall' : 'wide'][side];
  return table[Math.min(slot, table.length - 1)];
}
