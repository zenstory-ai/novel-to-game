// 极小的 DOM 工具：h() 建节点，其余是事件与等待。

export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = `${el.className} ${v}`.trim();
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, x); else el.style[p] = x; }
    else if (k === 'data') for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const clear = (el) => { el.replaceChildren(); return el; };

// 全局节奏：?fast=1 或设置里的「加速」会缩短所有等待与演出
export const pace = { base: 1, speed: 1, get factor() { return this.base / this.speed; } };
export const ms = (t) => Math.max(0, t * pace.factor);
export const wait = (t) => new Promise((resolve) => setTimeout(resolve, ms(t)));
// 字幕、横幅、提示条的停留：按字数给足阅读时间（约每秒 6–7 字再加 0.8 秒），
// 只随测试用的 fast 参数压缩，不随玩家的「演出加速」缩短——加速演出不该让字来不及读
export const readMs = (text) => 800 + [...String(text ?? '').replace(/\s/g, '')].length * 150;
export const holdFor = (hold, text) => Math.max(ms(hold), readMs(text) * pace.base);
export const waitReal = (t) => new Promise((resolve) => setTimeout(resolve, t));
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches; // 玩家要求减弱动效
// 高刷新率屏上也只按约 60 帧画。同一帧里问几次答案都一样，几块画布共用一个就同帧落笔
export function pacer(step = 1000 / 60) {
  let due = 0, seen = -1, go = true;
  return (now) => {
    if (now === seen) return go;
    seen = now; go = now >= due - 2;
    if (go) due = now > due + step ? now + step : due + step;
    return go;
  };
}
export const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

export function icon(src, cls = '') {
  return h(`img.icon${cls ? `.${cls}` : ''}`, { src, alt: '', draggable: false });
}

// 线描小图标，不拿单个字符顶替
const GLYPH = {
  close: 'M5 5l14 14M19 5L5 19', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', prev: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  up: 'M12 20V5M5.5 11.5L12 5l6.5 6.5', down: 'M12 4v15M5.5 12.5L12 19l6.5-6.5', check: 'M4.5 12.5l5 5L19.5 7',
  loop: 'M19.5 9A8 8 0 0 0 5.2 7.6M4.6 3.8v4.4H9M4.5 15a8 8 0 0 0 14.3 1.4M19.4 20.2v-4.4H15',
  play: 'M8 5l10 7-10 7z', fast: 'M4 6l7 6-7 6zM12.5 6l7 6-7 6z', skip: 'M5 5.5l8.5 6.5L5 18.5zM18.5 5.5v13',
  speaker: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.2a4 4 0 0 1 0 5.6M18 6.5a7.8 7.8 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5', note: 'M9 17.5V5.5l10-2v12M9 17.5a2.6 2.6 0 1 1-1.2-2.2M19 15.5a2.6 2.6 0 1 1-1.2-2.2',
  home: 'M3.5 11.5L12 4l8.5 7.5M6 9.8V20h12V9.8M10 20v-5.5h4V20', crack: 'M13.5 2.5l-3.6 6.2 3.8 3-3.6 4.6 2.2 5.2M13.7 11.7l4.3 1.4M10.1 16.3L6.4 15',
  shake: 'M8 5h8v14H8zM4.5 8.5l-2 3.5 2 3.5M19.5 8.5l2 3.5-2 3.5', save: 'M6.5 3.5h11V20L12 15.8 6.5 20zM9.5 8h5', keys: 'M9 3.5h6v6H9zM2.5 13h6v6h-6zM9 13h6v6H9zM15.5 13h6v6h-6z',
  arrows: 'M10.5 12H3.5M7 8.5L3.5 12 7 15.5M13.5 12h7M17 8.5l3.5 3.5-3.5 3.5',
  ask: 'M8 8.6a4.2 4.2 0 1 1 6 3.8c-1.4.8-2 1.5-2 3.2M12 19.4v.2',
  flag: 'M6 21V3.5M6 4.5h11l-2.8 3.6L17 11.7H6', enter: 'M19 5v7H6M10 8l-4 4 4 4',
};
export const glyph = (name) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('class', 'ico'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', GLYPH[name]); s.append(p); return s; };

// 一百以内的中文数字，与正文里的「二十两」同一写法
const DIGITS = '零一二三四五六七八九';
export const han = (n) => (n < 10 ? DIGITS[n] : `${n >= 20 ? DIGITS[Math.floor(n / 10)] : ''}十${n % 10 ? DIGITS[n % 10] : ''}`);

const fmt = (n) => (n >= 0 ? `+${n}` : `${n}`);
export { fmt };

// 新出现的可点层（战斗指令台、结算卡、章节卡）：刚出现的一小会儿不认点击与回车；
// 指针点击还要求「按下」发生在可点之后——连点上一句话的那一下，落不到新出现的按钮上。
export function armGuard(el, delay) {
  const at = performance.now() + delay;
  let downOk = false;
  el.dataset.armed = '0';
  const timer = setTimeout(() => { el.dataset.armed = '1'; }, delay);
  const down = () => { downOk = performance.now() >= at; };
  const click = (e) => { if (performance.now() < at || (e.detail > 0 && !downOk)) { e.stopPropagation(); e.preventDefault(); } };
  el.addEventListener('pointerdown', down, true);
  el.addEventListener('click', click, true);
  return {
    ready: () => performance.now() >= at,
    off() { clearTimeout(timer); el.removeEventListener('pointerdown', down, true); el.removeEventListener('click', click, true); delete el.dataset.armed; },
  };
}
