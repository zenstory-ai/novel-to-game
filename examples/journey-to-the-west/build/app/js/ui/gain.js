// 得了什么：一样一行「物名 +几」，挂在它落进去的那枚图旁边，停一停自己收。至多三行，后来的顶掉最早的。

import { h, readMs, pace } from '../core/dom.js';

// host 是背囊、钱袋那样的图（样式给它定好位置），lines 是 [{ name, n }]，或写好的一整句。返回最长那一行读完要多久
export function gains(host, lines) {
  if (!host || !lines.length) return 0;
  const box = host.querySelector(':scope > .gains') ?? host.appendChild(h('div.gains', { role: 'status' }));
  let most = 0;
  for (const line of lines) {
    const row = h('b', {}, typeof line === 'string' ? line : `${line.name} +${line.n}`), stay = Math.max(2200, readMs(row.textContent)) * pace.base;
    most = Math.max(most, stay);
    box.append(row);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { row.remove(); if (!box.children.length) box.remove(); }, stay);
  }
  return most;
}
