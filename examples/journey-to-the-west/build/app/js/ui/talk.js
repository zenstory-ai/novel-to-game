// 对话的台面：身后的世界停住，换成一张推近、压暗、化软的静帧；对话的两人分立左右，说话的亮，听的暗。
// 一问一答之间台面不拆，前一段的人接着站；空了一小会儿没人再开口才撤。

import { h } from '../core/dom.js';
import { image } from '../core/assets.js';
import { SPEAKERS } from '../data/story.js';
import { unitArt, mapArt } from '../data/art.js';
import { TALK_POSES } from '../data/poses.js';
import { MAP_SIZE, MAP_PX_PER_UNIT } from '../data/maps.js';
import { patchesFor, layerArt } from '../world/scenery.js';

// 对面的人在右。FACES_LEFT 是原图朝左的那几张
const RIGHT = ['luosha', 'luoshaHome', 'niumowang', 'yumian', 'yaojiang', 'shibi', 'fakeBajie', 'lingji', 'nezha', 'huobao'];
const SELF = ['wukong', 'wukongAsNiu'];
const FACES_LEFT = ['wukong', 'tang', 'sha', 'lingji', 'nezha', 'yaojiang'];
const other = { left: 'right', right: 'left' };

export function seatOf(who, cast) {
  if (SELF.includes(who)) return 'left';
  if (RIGHT.includes(who)) return 'right';
  return cast.some((w) => RIGHT.includes(w)) && !cast.some((w) => SELF.includes(w)) ? 'left' : 'right';
}
// 第 i 句开口时，对面坐的是谁：先看往后谁会在那头接话，再看前面谁说过，都没有就是悟空在听
export function listenerOf(lines, i, cast = lines.map((l) => l.who).filter(Boolean)) {
  const who = lines[i].who, side = other[seatOf(who, cast)];
  const there = (l) => l.who && seatOf(l.who, cast) === side;
  // 当面变脸之前，对面还是那张假脸；变了以后就是真身
  const turn = lines.findIndex((l, k) => k > i && l.reveal), turned = lines.slice(0, i).findLastIndex((l) => l.reveal);
  const found = lines.slice(i + 1, turn < 0 ? undefined : turn).find(there) ?? lines.slice(turned + 1, i).reverse().find(there);
  if (found) return found.who;
  if (turned >= 0 && seatOf(lines[turned].reveal[1], cast) === side) return lines[turned].reveal[1];
  return side === 'left' ? (who === 'luoshaHome' ? 'wukongAsNiu' : 'wukong') : null;
}

let world = null; // hub 给的：{ root, scene, canvas, at, pause, resume }
export const setTalkWorld = (fn) => { world = fn; };
let battle = null; // 仗打到一半或打完了还没撤场时，story 给的战斗画面：aside(arts) 让出台面，aside(null) 还回去
export const setTalkBattle = (fn) => { battle = fn; };
let live = null, closing = 0;

const canvasOf = (w, hgt) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hgt)); return c; };
// 先缩小再放大，得一张软了的画面；只做一次，往后就是张死图
function soften(w, hgt, k, dim, paint) {
  const small = canvasOf(w * k, hgt * k), g = small.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.scale(small.width / w, small.height / hgt); paint(g);
  const out = canvasOf(w / 2, hgt / 2), o = out.getContext('2d');
  o.imageSmoothingQuality = 'high'; o.drawImage(small, 0, 0, out.width, out.height);
  o.fillStyle = `rgba(26, 12, 8, ${dim})`; o.fillRect(0, 0, out.width, out.height);
  const edge = o.createRadialGradient(out.width / 2, out.height * 0.42, out.height * 0.2, out.width / 2, out.height * 0.5, Math.hypot(out.width, out.height) * 0.55);
  edge.addColorStop(0, 'rgba(18, 8, 5, 0)'); edge.addColorStop(1, 'rgba(18, 8, 5, 0.62)');
  o.fillStyle = edge; o.fillRect(0, 0, out.width, out.height);
  return out;
}

function openStage() {
  const at = world?.(), drop = [...document.querySelectorAll('#stage > .backdrop')].pop();
  const s = { still: null, host: null, resume: null, left: null, right: null, pose: {} };
  if (drop) {
    const src = drop.style.backgroundImage.match(/url\(["']?(.+?)["']?\)/)?.[1], w = drop.clientWidth, hgt = drop.clientHeight;
    s.host = drop; s.still = h('div.talk-still'); drop.prepend(s.still);
    image(src).then((img) => { const r = Math.max(w / img.naturalWidth, hgt / img.naturalHeight), iw = img.naturalWidth * r, ih = img.naturalHeight * r; s.still?.append(soften(w, hgt, 0.3, 0.3, (g) => g.drawImage(img, (w - iw) / 2, (hgt - ih) / 2, iw, ih))); }).catch(() => {});
  } else if (at) {
    // 两张：旁白时连人带景只略略压暗；有人开口就换成没有人的景，立绘和场上的小人不同时出现
    const w = at.canvas.clientWidth, hgt = at.canvas.clientHeight, [x0, y0] = at.at(0, 0), zoom = at.at(1, 0)[0] - x0;
    s.host = at.root; s.resume = at.resume;
    s.still = h('div.talk-still');
    const crowd = soften(w, hgt, 0.62, 0.2, (g) => g.drawImage(at.canvas, 0, 0, w, hgt)); crowd.className = 'crowd';
    s.still.append(crowd);
    at.canvas.after(s.still);
    const patches = patchesFor(at.scene, at.facts), K = MAP_PX_PER_UNIT;
    Promise.all([image(mapArt(at.scene)), ...patches.map((p) => image(layerArt(at.scene, p.id)))]).then(([art, ...fix]) => {
      s.still?.append(soften(w, hgt, 0.3, 0.4, (g) => {
        g.translate(x0, y0); g.scale(zoom, zoom); g.drawImage(art, 0, 0, MAP_SIZE[0], MAP_SIZE[1]);
        patches.forEach((p, i) => g.drawImage(fix[i], ...p.px.map((v) => v / K)));
      }));
    }).catch(() => {});
    at.pause();
  }
  if (s.still) { void s.still.offsetWidth; s.host.classList.add('talking'); }
  return s;
}
function closeStage() {
  const s = live; live = null;
  if (!s) return;
  s.host?.classList.remove('talking', 'peopled');
  hideDoubles([]);
  battle?.()?.aside(null);
  const still = s.still; s.still = null;
  if (still) { still.classList.add('off'); setTimeout(() => still.remove(), 260); }
  s.resume?.();
}
function hideDoubles(arts) {
  document.querySelectorAll('#stage .backdrop .prop').forEach((p) => p.classList.toggle('offstage', arts.some((a) => p.style.backgroundImage.includes(a))));
}

// 紧跟着要盖上整幅画面的（章节卡）：台面先别撤，盖严了再由它来撤，底下的世界一眼也不露
export function lingerTalk() { clearTimeout(closing); return closeStage; }

// 伏着、跪坐的姿势垫高了摆，不叫对话框埋住
const LOW = ['bow', 'down'];
// 开一段话。返回的台面上：speak 换人与亮暗，hush 旁白时两人都暗下
export function openTalk(layer, cast) {
  clearTimeout(closing);
  // 上一段的台面还没收、景却已经换掉：收了重搭
  if (live?.host && (!live.host.isConnected || live.host.classList.contains('hidden'))) closeStage();
  live ??= openStage();
  // 后面才开口的人先载好，连同他另画的几张姿势
  for (const who of new Set(cast)) { const art = SPEAKERS[who].art; for (const src of [unitArt(art), ...Object.values(TALK_POSES[art] ?? {}).map((p) => p.src)]) image(src).catch(() => {}); }
  const s = live, slots = {};
  for (const side of ['left', 'right']) { slots[side] = h(`div.dlg-figure.${side}`); layer.append(slots[side]); }
  function put(side, who, { lit, pose = '' }) {
    const el = slots[side], before = s[side];
    if (!who) { s[side] = null; el.className = `dlg-figure ${side}`; delete el.dataset.who; return; }
    const art = SPEAKERS[who].art, here = el.dataset.who === who, drawn = TALK_POSES[art]?.[pose] ?? null;
    el.style.backgroundImage = `url(${drawn?.src ?? unitArt(art)})`;
    for (const [k, v] of [['--ph', drawn ? drawn.h / 900 : 1], ['--ar', drawn ? drawn.w / drawn.h : 2 / 3]]) el.style.setProperty(k, v);
    el.style.setProperty('--flip', (side === 'left') === FACES_LEFT.includes(art) ? -1 : 1);
    el.className = `dlg-figure ${side} on ${lit ? 'lit' : 'dim'}${drawn ? ` posed${LOW.includes(pose) ? ' bow' : ''}` : ''}${here && el.classList.contains('enter') ? ' enter' : ''}`;
    if (!here && before !== who) { void el.offsetWidth; el.classList.add('enter'); }
    el.dataset.who = who; s[side] = who; s.pose[side] = pose;
  }
  const settle = (shown = true) => {
    const on = shown ? ['left', 'right'].map((k) => s[k]).filter(Boolean) : [];
    s.host?.classList.toggle('peopled', on.length > 0);
    hideDoubles(on.map((w) => unitArt(SPEAKERS[w].art)));
    battle?.()?.aside(on.map((w) => SPEAKERS[w].art));
  };
  return {
    speak(who, { listener = null, pose = '', ear = '', narrated = false } = {}) {
      const side = seatOf(who, cast);
      put(side, who, { lit: !narrated, pose });
      put(other[side], listener, { lit: false, pose: ear });
      settle();
    },
    hush() { for (const side of ['left', 'right']) if (slots[side].dataset.who) { slots[side].classList.add('dim'); slots[side].classList.remove('lit'); } settle(); },
    // 旁白里当面变脸：前一位的位置上换成后一位，亮着
    reveal([, to]) { put(seatOf(to, cast), to, { lit: true }); settle(); },
    // 抉择弹出时没指定谁等着：刚才说话的两人都退到暗处候着；画面里另站着人时不挡他们
    keep() { if (s.host?.querySelector('.prop')) { settle(false); return; } for (const side of ['left', 'right']) if (s[side]) put(side, s[side], { lit: false, pose: s.pose[side] }); settle(); },
    // 层撤下后先留一会儿：紧跟着的下一段接着用这台面
    close() { closing = setTimeout(closeStage, 180); },
  };
}
