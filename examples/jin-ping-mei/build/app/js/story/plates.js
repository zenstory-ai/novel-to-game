// 三张要逐处点灯的画，灯与门在图上的位置（比例，0…1，左上为原点）。换图时在这里重量一遍。
// 院门：门扇的框 [x0,y0,x1,y1]、门缝 x、灯笼 [x,y,半径]、地界（这扇门的灯照得到的一块：灯笼、窗、门前的地）、lattice 门上半是格窗纸
// 横屏一幅、竖屏一幅；safe 是任何宽高比下都要露全的一块；label 是字摆在哪（横屏摆在门前的石板上，竖屏摆在门的对侧）
export const COURT = {
  wide: {
    dark: 'assets/ui/court_wide.webp', lit: 'assets/ui/court_wide_lit.webp', size: [1672, 941], safe: [0.045, 0.03, 0.955, 0.97],
    doors: {
      pan: { rect: [0.0515, 0.349, 0.143, 0.717], seam: 0.098, lamp: [0.18, 0.404, 0.05], zone: [0, 0.27, 0.2, 1], label: 0.112 },
      meng: { rect: [0.2786, 0.404, 0.35, 0.632], seam: 0.3145, lamp: [0.367, 0.4416, 0.036], zone: [0.232, 0.38, 0.385, 0.95], label: 0.306, lattice: 1 },
      yue: { rect: [0.459, 0.4036, 0.543, 0.552], seam: 0.5007, lamp: [0.443, 0.4036, 0.034], zone: [0.4, 0.37, 0.6, 0.9], label: 0.5, lattice: 1 },
      pinger: { rect: [0.6464, 0.4086, 0.7043, 0.6345], seam: 0.675, lamp: [0.629, 0.44, 0.036], zone: [0.615, 0.38, 0.765, 0.95], label: 0.694 },
      xuee: { rect: [0.832, 0.362, 0.9286, 0.704], seam: 0.88, lamp: [0.8007, 0.4036, 0.05], zone: [0.79, 0.27, 1, 1], label: 0.888 },
    },
  },
  tall: {
    dark: 'assets/ui/court_tall.webp', lit: 'assets/ui/court_tall_lit.webp', size: [941, 1672], safe: [0.1, 0.07, 0.9, 0.955],
    doors: {
      yue: { rect: [0.237, 0.1486, 0.387, 0.243], seam: 0.312, lamp: [0.1865, 0.157, 0.026], zone: [0.08, 0.13, 0.5, 0.3], label: [0.64, 0.2], lattice: 1 },
      pinger: { rect: [0.627, 0.309, 0.782, 0.418], seam: 0.704, lamp: [0.802, 0.315, 0.026], zone: [0.55, 0.28, 0.97, 0.47], label: [0.31, 0.352] },
      meng: { rect: [0.162, 0.457, 0.344, 0.586], seam: 0.2538, lamp: [0.127, 0.463, 0.028], zone: [0.06, 0.43, 0.42, 0.65], label: [0.66, 0.508], lattice: 1 },
      pan: { rect: [0.637, 0.6036, 0.802, 0.7214], seam: 0.7195, lamp: [0.826, 0.611, 0.028], zone: [0.58, 0.58, 0.9, 0.86], label: [0.33, 0.655] },
      xuee: { rect: [0.197, 0.7536, 0.421, 0.9086], seam: 0.3046, lamp: [0.174, 0.757, 0.032], zone: [0.08, 0.73, 0.5, 1], label: [0.7, 0.83] },
    },
  },
};

// 序章开头：暮色里五处灯依次亮起。[x, y, 照到多远, 第几秒点着, 小字摆在灯的哪一侧]
export const DUSK = {
  src: 'assets/bg/compound_dusk.webp',
  sites: [
    { name: '西厢', at: [0.215, 0.37], reach: 0.3, t: 0.9 },
    { name: '正院', at: [0.53, 0.27], reach: 0.36, t: 2.0 },
    { name: '东院', at: [0.81, 0.32], reach: 0.2, t: 3.0 },
    { name: '灶上', at: [0.835, 0.53], reach: 0.24, t: 3.9 },
    { name: '花园角门', at: [0.862, 0.8], reach: 0.3, t: 4.8 },
  ],
  lineAt: 5.7, // 那句话浮出来
  seconds: 8.8,
};

export const CORRIDOR = 'assets/ui/corridor.webp';
export const LANTERN = { lamp: 'assets/ui/lamp.webp', pole: 'assets/ui/lamp_pole.webp', sleeve: 'assets/ui/lamp_sleeve.webp' };
