// 分岔夜的夜院：五扇门立在同一座院子里，亮灯的灯笼一盏盏点着、门掩着漏一线光，熄灯的留在月色里。
// 画与光在 fx/plate-gl.js，门在图上的位置在 story/plates.js；这里管按钮摆在哪、焦点落到哪扇门、走进去那一下。
import { CAST } from '../story/registry.js';
import { COURT } from '../story/plates.js';
import { PlateGL, DOORS_FS } from '../fx/plate-gl.js';
import { Particles } from '../fx/particles.js';
import { calm, isPortrait } from '../stage.js';

const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export const courtSources = () => { const c = isPortrait() ? COURT.tall : COURT.wide; return [c.dark, c.lit]; };

// options：[{ i, who, enabled }]。返回 { ready, enter(i), dispose() }；按钮写进 root，data-i 仍是选项序号
export function openCourt(root, options) {
  let kind = isPortrait() ? 'tall' : 'wide';
  let court = COURT[kind];
  // 按钮的先后就是眼睛看过去的先后：横屏从左到右，竖屏从上到下。数字键与 Tab 都跟着它
  const list = Object.keys(court.doors).map((who) => options.find((o) => o.who === who)).filter(Boolean);
  root.innerHTML = `
    <div class="court">
      <canvas class="court-gl" aria-hidden="true"></canvas>
      <canvas class="court-petals" aria-hidden="true"></canvas>
      <div class="court-shade"></div>
      <div class="court-bloom"></div>
    </div>
    <p class="doors-title">今夜往哪扇门去</p>
    <div class="doors">${list.map((o) => {
      const c = CAST[o.who];
      return `<button type="button" class="door ${o.enabled ? 'lit' : 'dark'}" data-i="${o.i}" data-who="${o.who}" ${o.enabled ? '' : 'disabled'} style="--c:${c.color};--glow:${c.glow}">
        <span class="door-info"><b>${c.house}</b><em>${c.full}</em><span class="door-lamp">${o.enabled ? '灯亮着' : '灯已熄'}</span>${o.enabled ? `<q>${c.line}</q>` : ''}</span>
      </button>`;
    }).join('')}</div>`;
  const holder = root.querySelector('.court');
  let canvas = root.querySelector('.court-gl');
  const buttons = [...root.querySelectorAll('.door')];
  const still = calm();
  const st = Object.fromEntries(options.map((o, n) => [o.who, { on: o.enabled, level: 0, open: 0, at: 0.25 + n * 0.2 }]));
  let hot = null;
  let going = null; // { who, t }
  let plate = null;
  let layout = null;

  const uniforms = (time) => {
    const order = Object.keys(court.doors);
    const pick = (fn) => order.flatMap(fn);
    return {
      uRect: pick((w) => court.doors[w].rect),
      uZone: pick((w) => court.doors[w].zone),
      uDoor: pick((w) => { const d = court.doors[w]; return [d.seam, ...d.lamp]; }),
      uState: pick((w) => {
        const s = st[w];
        const t = time + order.indexOf(w) * 7.3;
        const fl = still ? 0 : Math.sin(t * 1.9) * 0.4 + Math.sin(t * 3.7 + 1) * 0.3 + Math.sin(t * 9.1) * 0.16;
        return [s.level, s.open, fl, court.doors[w].lattice ?? 0];
      }),
    };
  };

  // 每帧：灯依次点亮，焦点落到的那扇门开一道缝，走进去时两扇门推开、镜头跟过去
  const frame = (p, dt) => {
    const safe = court.safe;
    p.scale = p.base(safe);
    const base = p.clampView({ x: (safe[0] + safe[2]) / 2, y: 0.5, z: 1 });
    let moving = Boolean(going) || !still;
    for (const [who, s] of Object.entries(st)) {
      const lead = going ? going.who === who : hot === who;
      const other = !lead && (going || hot);
      const level = !s.on || p.time < s.at && !still ? 0 : going ? (lead ? 1.12 : 0.3) : other ? 0.74 : lead ? 1.12 : 0.96;
      const open = going && lead ? ease(clamp01(going.t / 0.72)) : lead && s.on ? 0.24 : 0;
      if (still) { moving ||= s.level !== level || s.open !== open; s.level = level; s.open = open; continue; }
      s.level += (level - s.level) * (1 - Math.exp(-dt * (going ? 6 : 5)));
      s.open += (open - s.open) * (1 - Math.exp(-dt * (going ? 30 : 5)));
      // 刚点着的那一下，火头跳两跳
      if (s.on && !going) { const k = p.time - s.at; if (k > 0 && k < 0.5) s.level *= 0.86 + 0.14 * Math.sin(k * 40); }
    }
    let view = base;
    let bloom = [0, 0, 0, 0];
    if (going) {
      going.t += dt;
      const d = court.doors[going.who];
      const cy = (d.rect[1] + d.rect[3]) / 2;
      const z = Math.min(5.2, (p.H * 0.98) / ((d.rect[3] - d.rect[1]) * p.ih * p.scale));
      const k = clamp01(going.t / 1) ** 2.1;
      const kz = Math.exp(Math.log(z) * k);
      const slide = clamp01((1 - 1 / kz) / (1 - 1 / z)); // 门始终朝画面正中来，不先甩出去
      view = p.clampView({ x: base.x + (d.seam - base.x) * slide, y: base.y + (cy - base.y) * slide, z: kz });
      bloom = [d.seam, cy, clamp01((going.t - 0.4) / 0.58), 0];
    } else if (!still) {
      const t = p.time;
      view = p.clampView({ x: base.x + Math.sin(t * 0.21) * 0.0016, y: base.y + Math.sin(t * 0.17 + 1) * 0.0014, z: 1.012 + 0.006 * Math.sin(t * 0.13) });
    }
    p.view = view;
    p.uniforms = { ...uniforms(p.time), uBloom: bloom };
    const key = `${p.W}x${p.H}`;
    if (layout !== key) { layout = key; place(p.project.bind(p), p.W, p.H); }
    return moving;
  };

  // 按钮罩住门与门边的字：横屏是一根竖条，字落在门前的石板上；竖屏是一条横带，字在门的对侧
  function place(at, W, H) {
    for (const btn of buttons) {
      const d = court.doors[btn.dataset.who];
      if (kind === 'wide') {
        const [cx] = at(d.label, 0);
        const w = Math.min(W * 0.19, 290);
        const top = at(0, d.rect[1] - 0.07)[1];
        const left = Math.min(W - w - 4, Math.max(4, cx - w / 2));
        // 从竖屏转过来的：竖屏那套摆字的位置要收干净，不然字还压在门上
        btn.classList.remove('toward-right');
        for (const k of ['--ix', '--lead']) btn.style.removeProperty(k);
        btn.querySelector('.door-info').style.top = '';
        Object.assign(btn.style, { left: `${left}px`, width: `${w}px`, top: `${top}px`, height: `${Math.min(H * 0.965, at(0, 0.965)[1]) - top}px` });
      } else {
        const ys = Object.values(court.doors).map((v) => at(0, (v.rect[1] + v.rect[3]) / 2)[1]);
        const mid = at(0, (d.rect[1] + d.rect[3]) / 2)[1];
        const h = Math.min(...ys.slice(1).map((y, n) => y - ys[n]), 170) - 4;
        const top = Math.max(2, Math.min(H - h - 2, mid - h / 2));
        const [ix, iy] = at(...d.label);
        Object.assign(btn.style, { left: '0', width: '100%', top: `${top}px`, height: `${h}px` });
        const at0 = Math.min(W * 0.76, Math.max(W * 0.24, ix));
        btn.style.setProperty('--ix', `${at0}px`);
        // 字在门的对侧，靠门的那边对齐，再牵一根细线到门框上，免得被当成下面那扇门的名字
        const right = d.label[0] < d.seam;
        const edge = at(right ? d.rect[0] : d.rect[2], 0)[0];
        btn.classList.toggle('toward-right', right);
        btn.style.setProperty('--lead', `${Math.max(0, (right ? edge - at0 : at0 - edge) - W * 0.225 - 6)}px`);
        btn.querySelector('.door-info').style.top = `${iy - top}px`;
      }
    }
  }

  // 没有 WebGL：熄灯图铺底，掌灯图用遮罩只在亮着的门那里透出来
  function fallback() {
    holder.classList.remove('gl');
    holder.querySelectorAll('.court-still').forEach((el) => el.remove());
    const [iw, ih] = court.size;
    const [sx, sy] = [court.safe[2] - court.safe[0], court.safe[3] - court.safe[1]];
    const fit = () => {
      const W = root.clientWidth;
      const H = root.clientHeight;
      const s = Math.min(Math.max(W / iw, H / ih), W / (iw * sx), H / (ih * sy));
      const [w, h] = [iw * s, ih * s];
      const cx = (court.safe[0] + court.safe[2]) / 2;
      const left = W / 2 - cx * w;
      const top = H / 2 - h / 2;
      for (const [k, v] of Object.entries({ l: left, t: top, w, h })) holder.style.setProperty(`--${k}`, `${v}px`);
      place((x, y) => [left + x * w, top + y * h], W, H);
    };
    const holes = Object.entries(court.doors).filter(([w]) => st[w].on).map(([, d]) => `radial-gradient(ellipse ${(d.zone[2] - d.zone[0]) * 62}% ${(d.zone[3] - d.zone[1]) * 56}% at ${(d.zone[0] + d.zone[2]) * 50}% ${(d.zone[1] + d.zone[3]) * 50}%, #000 56%, transparent)`).join(', ');
    holder.insertAdjacentHTML('afterbegin', `<img class="court-still" alt="" src="${court.dark}" style="filter:brightness(0.8)"><img class="court-still" alt="" src="${court.lit}" style="-webkit-mask-image:${holes};mask-image:${holes}">`);
    fit();
    session.refit = fit;
  }

  const session = { buttons, refit: null };
  // 开场与转方向都从这里建画布：丢了显卡上下文、图没取到，都退回静帧
  const make = () => {
    session.refit = null;
    holder.querySelectorAll('.court-still').forEach((el) => el.remove());
    plate = PlateGL.create(canvas, DOORS_FS, [court.dark, court.lit], frame);
    holder.classList.toggle('gl', Boolean(plate));
    if (!plate) { fallback(); return Promise.resolve(); }
    const mine = plate;
    mine.onLost = fallback;
    return mine.ready.catch(() => { mine.dispose(); if (plate === mine) fallback(); });
  };
  session.ready = make();

  const petals = still ? null : new Particles(root.querySelector('.court-petals'));
  petals?.set('petals');

  const point = (e) => { hot = e.type === 'pointerleave' || e.type === 'blur' ? null : (e.currentTarget.classList.contains('lit') ? e.currentTarget.dataset.who : null); if (plate) plate.dirty = true; };
  for (const btn of buttons) {
    for (const type of ['pointerenter', 'pointerleave', 'focus', 'blur']) btn.addEventListener(type, (e) => { if (!(type === 'pointerenter' && e.pointerType === 'touch')) point(e); });
  }
  // 手机转个方向：换另一幅构图，按钮次序不变
  const onResize = () => {
    petals?.resize();
    const next = isPortrait() ? 'tall' : 'wide';
    layout = null;
    if (next === kind) { session.refit?.(); return; }
    kind = next;
    court = COURT[kind];
    if (!plate || plate.dead) { fallback(); return; }
    plate.dispose();
    const fresh = canvas.cloneNode();
    canvas.replaceWith(fresh);
    canvas = fresh;
    make();
  };
  window.addEventListener('resize', onResize);

  // 走进 who 的门。光漫满之后画布交给盖在上面的那一层，章节卡从它上面淡进来
  session.enter = (who) => {
    if (still) return;
    if (plate && !plate.dead) { going = { who, t: 0 }; return; }
    const d = court.doors[who];
    const [ox, oy] = [d.seam * holder.clientWidth, ((d.rect[1] + d.rect[3]) / 2) * holder.clientHeight];
    holder.style.transformOrigin = `${ox}px ${oy}px`;
    holder.classList.add('walk');
    holder.style.transform = 'scale(3.4)';
  };
  session.lift = () => {
    const cover = document.createElement('div');
    cover.className = 'door-cover';
    cover.append(holder);
    root.after(cover);
    setTimeout(() => { cover.remove(); session.dispose(); }, 700); // 等章节卡盖满了再撤，庭院不会漏出来一瞬
  };
  session.dispose = () => { petals?.set(null); plate?.dispose(); plate = null; window.removeEventListener('resize', onResize); };
  return session;
}
