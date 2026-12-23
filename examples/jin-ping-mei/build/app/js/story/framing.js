// 竖屏取景：一屏只看得见横构图的三分之一左右，所以每张画登记「该看哪里」。数是图宽的百分比，落在屏幕正中。
// 成人画面不在这里：它们竖屏时仍完整显示（stage.js 的 bare 一路），test/verify_model.mjs 核对全年龄的 CG 与过场一张不漏。

// CG：数字是焦点；多人的画写成 { at 没人开口时看哪, 人物 id: 她在哪 }，谁说话镜头横移到谁；没有立绘的人用名牌上的名字登记
export const CG_FOCUS = {
  title: 56,
  shop_boy: 56,
  dinner: { at: 48, pan: 26, yue: 41, pinger: 58, meng: 69, xuee: 81 },
  intro_yue: 68, intro_pan: 64, intro_pinger: 62, intro_meng: 66, intro_xuee: 66,
  kitchen_maid: { at: 32, 春梅: 32, xuee: 66 },
  kitchen_quarrel: { at: 38, pan: 36, xuee: 60 },
  garden_chest: { at: 62, pan: 33, pinger: 66 },
  goods: { at: 43, yue: 37, meng: 66 },
  gate: { at: 34 },
  rain_hall: { at: 52, yue: 42, pinger: 62 },
  pan_yue: { at: 34, yue: 30, pan: 74 },
  qingming: { at: 56, pan: 16, yue: 32, pinger: 49, meng: 65, xuee: 79, 应伯爵: 89 },
  qingming_hush: { at: 53, pan: 14, yue: 32, pinger: 49, meng: 72, xuee: 90, 应伯爵: 56 },
  qingming_night: { at: 44, pan: 18, yue: 38, pinger: 56, meng: 72, xuee: 84 },
  moon_five: { at: 46, pan: 22, yue: 45, pinger: 58, meng: 74, xuee: 86 },
  pan_rain: 60, pan_rain_in: 57, pan_window: 58, pan_unpin: 58, pan_pin: 53,
  meng_lute: 61, meng_wine: 53, meng_broker: { at: 54, 媒婆: 28, meng: 54, 应伯爵: 77 },
  yue_mid: 73, pan_mid: 60, pinger_mid: 71, meng_mid: 68, xuee_mid: 62,
  pinger_key: 51, pinger_trellis: 57, pinger_sachet: 50, xuee_bowl: 61, xuee_fire: 52, xuee_market: 48,
  yue_moon: 47, yue_turn: 59, yue_unpin: 68, yue_end: 66, pan_end: 66, pinger_end: 68, meng_end: 66, xuee_end: 66,
  fate: 66,
};

// 过场：[第几秒, 焦点]，到点直接切（与片子里的切镜同一刻）；第三项写 1 表示从上一处慢慢横移过来、在这一秒到位
export const CUT_FOCUS = {
  b2_aside: [[0, 42], [2.04, 45], [4.88, 53]],
  b2_hurt: [[0, 50], [3, 60], [7, 50]],
  b2_trust: [[0, 55], [1.96, 38], [5.4, 60, 1], [5.62, 47], [8.79, 57]],
  d_pan: [[0, 70], [1.92, 50], [5.08, 32], [7.2, 34], [8.2, 64, 1]],
  d_silent: [[0, 38], [3.6, 48, 1], [5, 54], [7, 74], [9.29, 50]],
  d_xuee: [[0, 50], [5.79, 55]],
  d_yue: [[0, 48], [10, 32], [11.3, 68, 1]],
  g_guard: [[0, 52], [5.17, 54]],
  g_key: [[0, 50], [3.38, 46], [7.71, 24], [10.6, 24], [12, 58, 1]],
  g_pan: [[0, 34], [2.8, 34], [3.7, 66, 1], [5.33, 64]],
  g_silent: [[0, 55], [2.42, 55], [6.67, 50]],
  k_fair: [[0, 62], [3.6, 44, 1], [4.83, 58], [7.29, 40], [10.21, 40], [11.3, 68, 1]],
  k_pan: [[0, 66], [2.71, 80], [3.7, 48, 1], [5.75, 54], [8.25, 62]],
  k_silent: [[0, 40], [2.6, 58, 1], [4.79, 50], [9.4, 50], [10.2, 52, 1]],
  k_xuee: [[0, 44], [5.67, 50]],
  lonely_end: [[0, 34], [6, 62, 1], [8.3, 46]],
  m2_half: [[0, 42], [2.96, 58], [5.71, 52]],
  m2_hurt: [[0, 52], [2.21, 54], [5.33, 64], [8.71, 55]],
  m2_trust: [[0, 50], [4.54, 48], [7.79, 48]],
  meng_bad_end: [[0, 50], [7.88, 50]],
  meng_good_end: [[0, 48], [3, 66], [5.88, 52]],
  meng_normal_end: [[0, 42], [2.04, 50], [5.9, 72, 1], [8.92, 48]],
  p2_cold: [[0, 50]],
  p2_scheme: [[0, 40], [2, 50], [5.04, 50], [7.46, 56]],
  p2_trust: [[0, 52], [5.67, 50]],
  p_meng: [[0, 48], [5.8, 58, 1], [6.96, 50]],
  p_pan: [[0, 50], [2.4, 52, 1]],
  p_pinger: [[0, 52], [2.67, 48], [4.5, 60], [6.6, 46, 1]],
  p_xuee: [[0, 50], [3, 54, 1], [6.5, 50]],
  p_yue: [[0, 50], [5.58, 55]],
  pan_bad_end: [[0, 46], [4.42, 58], [7.4, 50, 1], [11, 46]],
  pan_good_end: [[0, 66], [4.6, 72, 1], [6.4, 56, 1], [8.6, 50, 1]],
  pan_normal_end: [[0, 52], [3.88, 58]],
  pinger_bad_end: [[0, 48], [3.21, 40]],
  pinger_good_end: [[0, 38], [2.4, 38], [3.4, 66, 1], [6.92, 34], [9, 34], [10, 68, 1]],
  pinger_normal_end: [[0, 42], [7.25, 50]],
  q_defend: [[0, 50], [3, 56], [5.38, 56]],
  q_laugh: [[0, 74], [4.58, 48], [6, 56]],
  q_silent: [[0, 34], [1.6, 34], [2.6, 62, 1], [4.25, 50], [7.67, 50]],
  r_lamp_miss: [[0, 45], [4.4, 45], [6.2, 51, 1]],
  r_lamp_ok: [[0, 46]],
  s_force: [[0, 50], [2.1, 42], [5.5, 50]],
  s_jiaoer: [[0, 50], [2.2, 60, 1], [3, 72], [5.62, 52]],
  s_meng: [[0, 50], [3.71, 66], [7.67, 54], [9.04, 42], [10.6, 62, 1]],
  s_read: [[0, 50], [4.79, 50], [6.79, 50], [8.62, 40], [9.6, 66, 1]],
  s_yue: [[0, 50], [2.92, 54], [6, 50], [8.46, 50]],
  x2_hurt: [[0, 50], [4.42, 56], [5.29, 56]],
  x2_mud: [[0, 58], [2.54, 50], [5.67, 50]],
  x2_trust: [[0, 50], [3.75, 50], [6.46, 69], [7.6, 69], [8.6, 36, 1], [9.63, 46]],
  xuee_bad_end: [[0, 62], [3.17, 50], [9.79, 50]],
  xuee_good_end: [[0, 52], [1.67, 54], [5.71, 48], [7.79, 50]],
  xuee_normal_end: [[0, 52], [3, 45], [5.25, 48]],
  y2_back: [[0, 56], [3.4, 50, 1], [6.79, 50]],
  y2_dodge: [[0, 58], [2.54, 38], [4.6, 46, 1], [5.17, 50]],
  y2_over: [[0, 50], [6.04, 50]],
  yue_bad_end: [[0, 42], [3.5, 62], [7.21, 50]],
  yue_good_end: [[0, 48], [3.29, 66], [6.96, 54]],
  yue_normal_end: [[0, 48], [2.62, 52], [7.42, 50]],
};

// 旁白或画里没有的人开口时返回 undefined：镜头留在原处，不来回晃
export const cgFocus = (id, speaker) => { const f = CG_FOCUS[id] ?? 50; return typeof f === 'number' ? f : f[speaker]; };
export const cgRest = (id) => { const f = CG_FOCUS[id] ?? 50; return typeof f === 'number' ? f : f.at; };
// 多人的画里每个人坐在哪
export const cgSeats = (id) => { const f = CG_FOCUS[id]; return f && typeof f === 'object' ? Object.entries(f).filter(([k]) => k !== 'at').map(([, x]) => x) : []; };

// 第 t 秒看哪：直切取最后一个到了点的；慢移的那一段按时间插值
export function cutFocus(id, t) {
  const keys = CUT_FOCUS[id] ?? [[0, 50]];
  let i = keys.length - 1;
  while (i > 0 && keys[i][0] > t) i -= 1;
  const next = keys[i + 1];
  if (!next?.[2]) return keys[i][1];
  const k = (t - keys[i][0]) / (next[0] - keys[i][0]);
  return keys[i][1] + (next[1] - keys[i][1]) * k * k * (3 - 2 * k);
}
