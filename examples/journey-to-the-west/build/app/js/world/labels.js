// 地图画布上的字与小图：名字、头顶记号、圆画先在离屏画布上画好，每帧只贴图，不再逐帧描边写字。
// 同一帧贴了哪些字、几枚小图，记在 report() 里给 snapshot()，好让量具知道画布上有什么。

const SERIF = '"Songti SC", "Noto Serif SC", "Source Han Serif SC", serif', KAI = `"XiYou WenKai", "Kaiti SC", STKaiti, KaiTi, ${SERIF}`;

export function createLabels({ dpr = Math.min(window.devicePixelRatio || 1, 2) } = {}) {
  const cache = new Map(), pics = new Map();
  let texts = [], count = 0, view = null;
  const pen = document.createElement('canvas').getContext('2d');

  function sheet(key, w, hgt, draw) {
    let t = cache.get(key);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr); c.height = Math.ceil(hgt * dpr);
    const x = c.getContext('2d');
    x.scale(dpr, dpr);
    draw(x);
    t = { img: c, w: c.width / dpr, h: c.height / dpr };
    cache.set(key, t);
    if (cache.size > 160) cache.delete(cache.keys().next().value); // 换了缩放会有新字号，旧的先让出来
    return t;
  }

  // 小图进图前先解码，走路时不掉帧。读好之前 pic() 返回 null，先不画
  function pic(src) {
    if (!pics.has(src)) { pics.set(src, null); const i = new Image(); i.src = src; i.decode().then(() => pics.set(src, i)).catch(() => {}); }
    return pics.get(src);
  }

  // 名字：文楷带墨边；note 是底下垫着暗条的一行注（还差哪一件）。两行烙在同一张图里，每帧只贴一回
  function sign(name, { size = 16, color = '#fff3d8', note = '' } = {}) {
    const key = `t|${name}|${note}|${size}|${color}`, hit = cache.get(key);
    if (hit) return hit;
    const big = `800 ${size}px ${KAI}`, small = `600 ${Math.max(13, size - 2)}px ${SERIF}`, pad = Math.ceil(size * 0.3), top = Math.round(size * 1.5), low = note ? size + 8 : 0;
    const wide = (font, s) => { pen.font = font; return pen.measureText(s).width; };
    const a = wide(big, name), b = note ? wide(small, note) : 0, w = Math.max(a + pad * 2, b + 16);
    return Object.assign(sheet(key, w, top + low, (x) => {
      x.textBaseline = 'middle'; x.lineJoin = 'round';
      x.font = big; x.lineWidth = Math.max(3.4, size * 0.28);
      x.strokeStyle = 'rgba(24,16,10,.92)'; x.strokeText(name, (w - a) / 2, top / 2); x.fillStyle = color; x.fillText(name, (w - a) / 2, top / 2);
      if (!note) return;
      x.fillStyle = 'rgba(28,15,10,.72)'; x.beginPath(); x.roundRect((w - b) / 2 - 7, top - 1, b + 14, low - 1, 6); x.fill();
      x.font = small; x.fillStyle = '#e9d7ae'; x.fillText(note, (w - b) / 2, top + low / 2 - 1);
    }), { lines: [{ s: name, w: a, y: top / 2 }, note && { s: note, w: b, y: top + low / 2 }].filter(Boolean) });
  }

  // 圆画：漆边金圈里一张图。locked 时褪成灰，右下挂一把锁
  function medal(src, { size = 60, locked = false, zoom = 1 } = {}) {
    const img = pic(src);
    if (!img) return null;
    const r = size / 2, box = size + 14;
    return Object.assign(sheet(`o|${src}|${size}|${locked}`, box, box, (x) => {
      x.translate(box / 2, box / 2);
      const disc = (rad, fill) => { x.fillStyle = fill; x.beginPath(); x.arc(0, 0, rad, 0, 6.284); x.fill(); };
      x.shadowColor = 'rgba(20,10,4,.65)'; x.shadowBlur = 6; x.shadowOffsetY = 2;
      disc(r, '#1b0d07');
      x.shadowColor = 'transparent';
      disc(r - 1, locked ? '#8d8578' : '#e0b566'); disc(r - 3.4, '#2a1712');
      x.save(); x.beginPath(); x.arc(0, 0, r - 4, 0, 6.284); x.clip();
      if (locked) x.filter = 'grayscale(.9) brightness(1.5) contrast(.8)';
      const w = size * zoom; x.drawImage(img, -w / 2, -w / 2, w, w);
      x.restore();
      if (!locked) return;
      const u = size / 60;
      x.translate(r * 0.62, r * 0.62);
      disc(12.5 * u, '#1b0d07'); disc(11 * u, '#6b4a26');
      x.fillStyle = '#ffe9bd'; x.strokeStyle = '#ffe9bd'; x.lineWidth = 2.6 * u;
      x.beginPath(); x.arc(0, -2.5 * u, 3.8 * u, Math.PI, 0); x.lineTo(3.8 * u, 1 * u); x.moveTo(-3.8 * u, -2.5 * u); x.lineTo(-3.8 * u, 1 * u); x.stroke();
      x.beginPath(); x.roundRect(-6.2 * u, -0.6 * u, 12.4 * u, 8.6 * u, 2 * u); x.fill();
    }), { pics: 1 });
  }

  // 头顶记号：圆牌里一枚惊叹号、勾或事由小图。main 是金色大牌，side 是小一号的青牌
  function mark(kind, { tone = 'main', src = null } = {}) {
    const img = src ? pic(src) : null;
    if (src && !img) return null;
    const r = tone === 'main' ? 17 : 14, box = (r + 7) * 2;
    return Object.assign(sheet(`m|${kind}|${tone}|${src}`, box, box, (x) => {
      x.translate(box / 2, box / 2);
      const g = x.createRadialGradient(-r * 0.3, -r * 0.4, 1, 0, 0, r);
      for (const [k, c] of tone === 'main' ? [[0, '#fff6cf'], [0.6, '#f6c94b'], [1, '#c98a1e']] : [[0, '#e8fffa'], [0.6, '#7fd0c4'], [1, '#2f7d77']]) g.addColorStop(k, c);
      x.shadowColor = 'rgba(20,10,4,.6)'; x.shadowBlur = 6; x.shadowOffsetY = 2;
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 6.284); x.fill();
      x.shadowColor = 'transparent'; x.strokeStyle = tone === 'main' ? '#6d3f06' : '#0b3f3a'; x.lineWidth = 1.6; x.stroke();
      x.fillStyle = x.strokeStyle; x.lineCap = 'round'; x.lineJoin = 'round';
      if (img) { x.drawImage(img, -r * 0.78, -r * 0.78, r * 1.56, r * 1.56); return; }
      if (kind === 'check') { x.lineWidth = 3.4; x.beginPath(); x.moveTo(-r * 0.42, 0); x.lineTo(-r * 0.1, r * 0.34); x.lineTo(r * 0.46, -r * 0.36); x.stroke(); return; }
      x.beginPath(); x.roundRect(-r * 0.16, -r * 0.62, r * 0.32, r * 0.78, r * 0.14); x.fill();
      x.beginPath(); x.arc(0, r * 0.46, r * 0.18, 0, 6.284); x.fill();
    }), { pics: 1 });
  }

  return {
    sign, mark, medal, pic,
    // 每帧开头清一次账；v 是画面大小 { w, h }，落在外头的不贴也不记
    begin(v) { texts = []; count = 0; view = v; },
    // 中心对齐贴上去；名字那张图上写着的字也一并记账
    put(x, tag, cx, cy, { alpha = 1, scale = 1 } = {}) {
      const w = tag.w * scale, hgt = tag.h * scale;
      if (cx + w / 2 < 0 || cx - w / 2 > view.w || cy + hgt / 2 < 0 || cy - hgt / 2 > view.h) return;
      x.save(); x.globalAlpha *= alpha;
      x.drawImage(tag.img, cx - w / 2, cy - hgt / 2, w, hgt);
      x.restore();
      if (alpha <= 0.12) return;
      for (const l of tag.lines ?? []) texts.push({ s: l.s, x: Math.round(cx - l.w / 2), y: Math.round(cy - hgt / 2 + l.y), w: Math.round(l.w) });
      if (tag.pics) count += tag.pics;
    },
    report: () => ({ labels: texts, pics: count }),
  };
}
