// 姿势、芭蕉扇、笔绘特效、标题分层与结尾前景人物的图片清单。由美术侧工具量出，不手改。
//
// footX/footY 是着地点（图内像素）；bodyH 是该单位平常站姿从头顶到脚底在这张图里的高度，
// 不含兵器与犄角以外的飘带。绘制高度 = h * 目标身高 / bodyH，各姿势身量因此一致。
// 待机图仍是原图。想让画面大小与现状相同，目标身高取 现有图高 * idle.bodyH / 900。

// 原图朝向。悟空的原图朝左，其余朝右：站在画面右侧、要面向左边敌人的队伍里，
// 只有悟空不需要镜像。
export const FACING = { wukong: 'left', bajie: 'right', sha: 'right', luosha: 'right', niumowang: 'right', whitebull: 'right', mob_fire1: 'right', huobao: 'right', mob_fire2: 'right', yaojiang: 'right', yumian: 'right', tudi: 'right', patrol: 'left' };

export const POSES = {
  wukong: {
    idle: { src: 'assets/units/wukong.webp', w: 600, h: 900, footX: 270, footY: 862, bodyH: 820 },
    windup: { src: 'assets/units/wukong_windup.webp', w: 564, h: 749, footX: 311, footY: 730, bodyH: 820 },
    strike: { src: 'assets/units/wukong_strike.webp', w: 989, h: 536, footX: 547, footY: 522, bodyH: 820 },
    hit: { src: 'assets/units/wukong_hit.webp', w: 594, h: 689, footX: 499, footY: 677, bodyH: 820 },
    down: { src: 'assets/units/wukong_down.webp', w: 823, h: 329, footX: 396, footY: 317, bodyH: 820 },
    cast: { src: 'assets/units/wukong_cast.webp', w: 498, h: 872, footX: 271, footY: 860, bodyH: 820 },
    fanup: { src: 'assets/units/wukong_fanup.webp', w: 933, h: 997, footX: 374, footY: 975, bodyH: 1065, gripX: 535, gripY: 8, gripTilt: -28.8 },
    fanout: { src: 'assets/units/wukong_fanout.webp', w: 1162, h: 894, footX: 652, footY: 874, bodyH: 1065, gripX: 200, gripY: 250, gripTilt: 80 },
    cheer: { src: 'assets/units/wukong_cheer.webp', w: 651, h: 946, footX: 365, footY: 933, bodyH: 820 },
    low: { src: 'assets/units/wukong_low.webp', w: 600, h: 900, footX: 280, footY: 856, bodyH: 820 },
    reach: { src: 'assets/units/wukong_reach.webp', w: 537, h: 621, footX: 251, footY: 607, bodyH: 820 }, // 弯腰伸手扶人
    away: { src: 'assets/units/wukong_away.webp', w: 269, h: 791, footX: 144, footY: 780, bodyH: 820 }, // 背影，头扭向右
  },
  bajie: {
    cheer: { src: 'assets/units/bajie_cheer.webp', w: 609, h: 920, footX: 308, footY: 906, bodyH: 802 },
    idle: { src: 'assets/units/bajie-v2.webp', w: 600, h: 900, footX: 300, footY: 872, bodyH: 802 },
    windup: { src: 'assets/units/bajie_windup.webp', w: 583, h: 894, footX: 285, footY: 878, bodyH: 802 },
    strike: { src: 'assets/units/bajie_strike.webp', w: 899, h: 511, footX: 327, footY: 496, bodyH: 802 },
    hit: { src: 'assets/units/bajie_hit.webp', w: 592, h: 881, footX: 260, footY: 866, bodyH: 802 },
    down: { src: 'assets/units/bajie_down.webp', w: 734, h: 430, footX: 405, footY: 420, bodyH: 802 },
    cast: { src: 'assets/units/bajie_cast.webp', w: 626, h: 918, footX: 285, footY: 902, bodyH: 802 },
    reach: { src: 'assets/units/bajie_reach.webp', w: 581, h: 711, footX: 366, footY: 702, bodyH: 802 }, // 伸手要扇，身上没有钉耙：只给假的那个用
  },
  sha: {
    cheer: { src: 'assets/units/sha_cheer.webp', w: 562, h: 1049, footX: 290, footY: 1033, bodyH: 827 },
    idle: { src: 'assets/units/sha.webp', w: 600, h: 900, footX: 330, footY: 862, bodyH: 827 },
    windup: { src: 'assets/units/sha_windup.webp', w: 584, h: 724, footX: 327, footY: 709, bodyH: 827 },
    strike: { src: 'assets/units/sha_strike.webp', w: 924, h: 489, footX: 502, footY: 474, bodyH: 827 },
    hit: { src: 'assets/units/sha_hit.webp', w: 612, h: 782, footX: 251, footY: 762, bodyH: 827 },
    down: { src: 'assets/units/sha_down.webp', w: 825, h: 475, footX: 366, footY: 464, bodyH: 827 },
    cast: { src: 'assets/units/sha_cast.webp', w: 554, h: 881, footX: 231, footY: 868, bodyH: 827 },
  },
  luosha: {
    idle: { src: 'assets/units/luosha.webp', w: 600, h: 900, footX: 300, footY: 872, bodyH: 882 },
    windup: { src: 'assets/units/luosha_windup.webp', w: 527, h: 797, footX: 279, footY: 782, bodyH: 882 },
    strike: { src: 'assets/units/luosha_strike.webp', w: 945, h: 521, footX: 484, footY: 506, bodyH: 882 },
    hit: { src: 'assets/units/luosha_hit.webp', w: 646, h: 745, footX: 301, footY: 728, bodyH: 882 },
    down: { src: 'assets/units/luosha_down.webp', w: 705, h: 424, footX: 342, footY: 414, bodyH: 882 },
    cast: { src: 'assets/units/luosha_cast.webp', w: 738, h: 1085, footX: 270, footY: 1069, bodyH: 882 },
    fanup: { src: 'assets/units/luosha_fanup.webp', w: 719, h: 875, footX: 266, footY: 862, bodyH: 882, gripX: 519, gripY: 126, gripTilt: 17.5 },
    weary: { src: 'assets/units/luosha_weary.webp', w: 538, h: 718, footX: 235, footY: 706, bodyH: 882 }, // 扇子已画在图里，不再接扇叶
    home: { src: 'assets/units/luosha_home.webp', w: 600, h: 900, footX: 300, footY: 876, bodyH: 872 }, // 收了双剑，两手空着
    give: { src: 'assets/units/luosha_give.webp', w: 600, h: 900, footX: 300, footY: 880, bodyH: 872 }, // 两手空着的那身，扇子捧在手里
    bow: { src: 'assets/units/luosha_bow.webp', w: 784, h: 562, footX: 349, footY: 548, bodyH: 882 },
    plead: { src: 'assets/units/luosha_plead.webp', w: 667, h: 888, footX: 330, footY: 872, bodyH: 882 }, // 左手往下按住铁棍，右手朝前拦着
  },
  niumowang: {
    idle: { src: 'assets/units/niumowang.webp', w: 600, h: 900, footX: 300, footY: 880, bodyH: 845 },
    windup: { src: 'assets/units/niumowang_windup.webp', w: 596, h: 884, footX: 289, footY: 867, bodyH: 845 },
    strike: { src: 'assets/units/niumowang_strike.webp', w: 922, h: 586, footX: 459, footY: 572, bodyH: 845 },
    hit: { src: 'assets/units/niumowang_hit.webp', w: 602, h: 764, footX: 231, footY: 752, bodyH: 845 },
    down: { src: 'assets/units/niumowang_down.webp', w: 771, h: 433, footX: 395, footY: 422, bodyH: 845 },
    cast: { src: 'assets/units/niumowang_cast.webp', w: 676, h: 912, footX: 341, footY: 899, bodyH: 845 },
    ride: { src: 'assets/units/niumowang_ride.webp', w: 1062, h: 792, footX: 516, footY: 776, bodyH: 650 },
  },
  whitebull: {
    idle: { src: 'assets/units/whitebull.webp', w: 600, h: 900, footX: 320, footY: 838, bodyH: 833 },
    stand: { src: 'assets/units/whitebull_idle.webp', w: 1058, h: 688, footX: 422, footY: 668, bodyH: 1041 }, // 上阵时的站姿；idle 那张正面像只用来裁头像
    windup: { src: 'assets/units/whitebull_windup.webp', w: 1127, h: 737, footX: 502, footY: 717, bodyH: 1041 },
    strike: { src: 'assets/units/whitebull_strike.webp', w: 1166, h: 538, footX: 647, footY: 522, bodyH: 1041 },
    hit: { src: 'assets/units/whitebull_hit.webp', w: 1038, h: 769, footX: 384, footY: 757, bodyH: 1041 },
    down: { src: 'assets/units/whitebull_down.webp', w: 1016, h: 479, footX: 510, footY: 464, bodyH: 1041 },
  },
  mob_fire1: {
    idle: { src: 'assets/units/mob_fire1.webp', w: 600, h: 900, footX: 310, footY: 868, bodyH: 872 },
    strike: { src: 'assets/units/mob_fire1_strike.webp', w: 934, h: 471, footX: 393, footY: 462, bodyH: 872 },
    hit: { src: 'assets/units/mob_fire1_hit.webp', w: 618, h: 713, footX: 222, footY: 701, bodyH: 872 },
  },
  // 收作召唤兽的火妖：同一副身子，换成靛蓝裤，免得与对面的火兵混成一样
  huobao: {
    idle: { src: 'assets/units/huobao.webp', w: 600, h: 900, footX: 310, footY: 868, bodyH: 872 },
    strike: { src: 'assets/units/huobao_strike.webp', w: 934, h: 471, footX: 393, footY: 462, bodyH: 872 },
    hit: { src: 'assets/units/huobao_hit.webp', w: 618, h: 713, footX: 222, footY: 701, bodyH: 872 },
  },
  mob_fire2: {
    idle: { src: 'assets/units/mob_fire2.webp', w: 600, h: 900, footX: 280, footY: 868, bodyH: 834 },
    strike: { src: 'assets/units/mob_fire2_strike.webp', w: 889, h: 573, footX: 370, footY: 559, bodyH: 834 },
    hit: { src: 'assets/units/mob_fire2_hit.webp', w: 589, h: 732, footX: 222, footY: 716, bodyH: 834 },
  },
  yaojiang: {
    idle: { src: 'assets/units/yaojiang.webp', w: 600, h: 900, footX: 320, footY: 862, bodyH: 841 },
    strike: { src: 'assets/units/yaojiang_strike.webp', w: 894, h: 561, footX: 315, footY: 548, bodyH: 841 },
    hit: { src: 'assets/units/yaojiang_hit.webp', w: 592, h: 836, footX: 212, footY: 824, bodyH: 841 },
    down: { src: 'assets/units/yaojiang_down.webp', w: 754, h: 409, footX: 302, footY: 337, bodyH: 841 },
  },
  yumian: {
    idle: { src: 'assets/units/yumian.webp', w: 600, h: 900, footX: 345, footY: 868, bodyH: 827 },
    strike: { src: 'assets/units/yumian_strike.webp', w: 926, h: 534, footX: 411, footY: 518, bodyH: 827 },
    hit: { src: 'assets/units/yumian_hit.webp', w: 618, h: 768, footX: 344, footY: 751, bodyH: 827 },
  },
  // 土地不上阵：伏地与垂首两张给剧情用，按待机图的比例摆
  tudi: {
    idle: { src: 'assets/units/tudi.webp', w: 600, h: 900, footX: 330, footY: 862, bodyH: 821 },
    bow: { src: 'assets/units/tudi_bow.webp', w: 832, h: 498, footX: 392, footY: 460, bodyH: 821 },
    low: { src: 'assets/units/tudi_low.webp', w: 600, h: 900, footX: 342, footY: 850, bodyH: 821 },
  },
  nezha: {
    idle: { src: 'assets/units/nezha.webp', w: 600, h: 900, footX: 240, footY: 880, bodyH: 805 },
    book: { src: 'assets/units/nezha_book.webp', w: 581, h: 927, footX: 290, footY: 921, bodyH: 892 }, // 摊着一本册子
  },
  // 碧波潭的两张横图，不是 600×900 的立绘，按 stand 这一格摆
  patrol: { stand: { src: 'assets/units/patrol.webp', w: 1000, h: 619, footX: 260, footY: 545, bodyH: 500 } },
  pixie: { down: { src: 'assets/units/pixie_down.webp', w: 868, h: 291, footX: 428, footY: 255, bodyH: 833 } }, // 只有倒下这一姿另画，待机还是原图
  pixie_ride: { stand: { src: 'assets/units/pixie_ride.webp', w: 1000, h: 618, footX: 500, footY: 532, bodyH: 500 } },
};

// 芭蕉扇：扇叶单独一层，柄朝下、面向右，gripX/gripY 是柄与手相接处。人物举扇的姿势（fanup、fanout）
// 手里只留一截柄，gripX/gripY 是柄口，gripTilt 是柄的指向（度，相对竖直，向身前为正），扇叶接在那里长大、转动、挥出。
// up 是举起时的平叶，out 是挥出时被风压弯的叶。
export const FAN = {
  up: { src: 'assets/fx/fan_leaf.webp', w: 374, h: 575, gripX: 216, gripY: 569 },
  out: { src: 'assets/fx/fan_leaf_bent.webp', w: 374, h: 534, gripX: 254, gripY: 528 },
};

// 穿在身上的状态：静图八格，按格取。x、y 是中心离脚点多远（身前为正、向上为正），k 是整格画多大，都以身高计；
// back 是垫在人后头；flip 是原图朝向与「朝右的人」相反，跟着人翻。a 是全显时的浓度。
export const WEAR = {
  src: 'assets/fx/wear.webp', cols: 4, rows: 2, fw: 256, fh: 256,
  cells: {
    dome: { cell: 0, x: 0, y: 0.5, k: 1.2, a: 0.36 },
    shell: { cell: 1, x: -0.13, y: 0.66, k: 0.52, back: true },
    crack: { cell: 2, x: 0.03, y: 0.62, k: 0.55 },
    crack2: { cell: 2, x: -0.05, y: 0.5, k: 0.42, turn: true },
    silk: { cell: 3, x: 0, y: 0.12, k: 0.36 },
    talisman: { cell: 4, at: 'eyes', y: -0.035, k: 0.2 },
    heel: { cell: 5, x: -0.28, y: 0.06, k: 0.42, back: true, flip: true },
    rain: { cell: 7, x: 0, y: 1.16, k: 0.5 },
    // 水圈一拆两半：后半圈垫在人后，前半圈挡在脚前，正好套住
    wardBack: { cell: 10, half: 'top', x: 0, y: 0.03, k: 0.95, back: true },
    wardFront: { cell: 14, half: 'low', x: 0, y: 0.03, k: 0.95 },
  },
};
// 眼睛在哪（眼里金光、额上的符），兵器从哪到哪（兵器泛光、发乌），都是待机图里的像素。没有兵器的取角与爪。
export const EYES = {
  wukong: [[236, 155], [261, 146]], bajie: [[304, 156], [350, 166]], sha: [[373, 104], [393, 102]], luosha: [[326, 113], [351, 110]], shibi: [[328, 134], [352, 132]],
  niumowang: [[373, 116]], whitebull: [[777, 216], [840, 222]], mob_fire1: [[394, 136], [415, 140]], huobao: [[394, 136], [415, 140]], mob_fire2: [[359, 142], [382, 137]],
  yaojiang: [[310, 156], [333, 154]], yumian: [[374, 90], [397, 95]], pixie: [[495, 242]],
  form_shenjiang: [[240, 168], [262, 160]], form_lieyuan: [[222, 200], [241, 190]], form_xuangui: [[227, 172], [250, 164]], form_chongzi: [[178, 548]],
};
export const BLADES = {
  wukong: [[36, 742, 576, 22]], bajie: [[60, 120, 210, 40], [150, 100, 580, 350]], sha: [[60, 70, 170, 60], [106, 120, 212, 800]],
  luosha: [[14, 456, 166, 334], [476, 384, 592, 624]], shibi: [[170, 304, 580, 474]], niumowang: [[60, 100, 560, 722]], whitebull: [[640, 120, 760, 70], [860, 110, 1046, 40]],
  mob_fire1: [[94, 180, 322, 780]], huobao: [[94, 180, 322, 780]], mob_fire2: [[76, 340, 390, 640]], yaojiang: [[24, 606, 470, 150], [500, 160, 580, 30]], yumian: [[430, 150, 486, 80]],
  pixie: [[330, 60, 540, 260], [440, 850, 580, 820]], form_shenjiang: [[24, 800, 570, 30]], form_lieyuan: [[320, 60, 440, 110]], form_xuangui: [[14, 206, 160, 390]], form_chongzi: [[130, 500, 430, 640]],
};

// 12 帧一次性播放，偶数帧是关键画。ax/ay 是格内定位点（比例）：火与浪贴地，雨花落在水面，其余居中。
// wind 从右往左吹，water 向左拍；反向使用时水平镜像。
export const FX_SHEETS = {
  fire: { src: 'assets/fx/fire.webp', cols: 4, rows: 3, frames: 12, fw: 512, fh: 512, ax: 0.5, ay: 0.9 },
  wind: { src: 'assets/fx/wind.webp', cols: 4, rows: 3, frames: 12, fw: 512, fh: 512, ax: 0.5, ay: 0.5 },
  'ink-hit': { src: 'assets/fx/ink-hit.webp', cols: 4, rows: 3, frames: 12, fw: 512, fh: 512, ax: 0.5, ay: 0.5 },
  gold: { src: 'assets/fx/gold.webp', cols: 4, rows: 3, frames: 12, fw: 512, fh: 512, ax: 0.5, ay: 0.5 },
  water: { src: 'assets/fx/water.webp', cols: 4, rows: 3, frames: 12, fw: 512, fh: 512, ax: 0.5, ay: 0.84 },
};

// 合围的天兵：一整队立在云上，只有哪吒会来的那一战才载
export const TROOPS = { src: 'assets/fx/troops.webp', cols: 1, rows: 1, frames: 1, fw: 1200, fh: 782, ax: 0.5, ay: 0.97 };

// 标题分层，坐标以 1536x1024 原图为准，按数组次序自下而上叠放。depth 是视差系数，
// 位移总量不要超过 40 像素；移动时整体放大 1.06 以免露边。
export const TITLE_LAYERS = {
  w: 1536, h: 1024,
  layers: [
    { key: 'far', src: 'assets/title/far.webp', x: 0, y: 0, w: 1536, h: 1024, depth: 0.0 },
    { key: 'fire', src: 'assets/title/fire.webp', x: 481, y: 0, w: 1055, h: 479, depth: 0.05 },
    { key: 'cloud', src: 'assets/title/cloud.webp', x: 0, y: 304, w: 1536, h: 720, depth: 0.3 },
    { key: 'road', src: 'assets/title/road.webp', x: 0, y: 766, w: 752, h: 258, depth: 0.6 },
    { key: 'party', src: 'assets/title/party.webp', x: 140, y: 598, w: 509, h: 311, depth: 0.6 },
    { key: 'fore', src: 'assets/title/fore.webp', x: 669, y: 751, w: 867, h: 273, depth: 1.0 },
    { key: 'wukong', src: 'assets/title/wukong.webp', x: 837, y: 218, w: 671, h: 726, depth: 1.0 },
  ],
};

export const TITLE_LETTERING = {
  main: { src: 'assets/title/lettering-main.webp', w: 1367, h: 453 },
  sub: { src: 'assets/title/lettering-sub.webp', w: 1403, h: 292 },
};

// 火焰山前扇扇子的近景悟空：raise 举扇，sweep 扇落（试扇、三扇、连扇共用）；give 双手把扇递还，footX/footY 是两脚之间，k 是图中一像素合待机图多少像素。
export const ENDING_FIGURE = {
  raise: { src: 'assets/ending/wukong_fan_raise.webp', w: 945, h: 1468, footX: 300, footY: 1440, gripX: 512, gripY: 545 },
  sweep: { src: 'assets/ending/wukong_fan_sweep.webp', w: 1476, h: 976, footX: 950, footY: 950, gripX: 590, gripY: 345 },
  give: { src: 'assets/units/wukong_give.webp', w: 645, h: 976, footX: 523, footY: 969, k: 1 },
};
