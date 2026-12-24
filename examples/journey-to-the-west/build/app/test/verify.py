#!/usr/bin/env python3
"""浏览器端到端完整路径验证：真实浏览器、真实点击与按键，从干净初态走到结局再重开。

    python3 test/verify.py            # 在 build/app 下运行；自己起本地服务，结束后关掉
    python3 test/verify.py --slow     # 不带 fast 参数，按常速演出（很慢，排障用）
    python3 test/verify.py --out DIR  # 记录与截图写到 DIR（自测用），不动 qa/

不注入存档、不调内部接口：只点界面、按空格，读取 window.xiyou.snapshot() 这份只读快照做判断与留证。
无论成败都整份重写 qa/verification.json 与 qa/evidence/run.json（给了 --out 则写到那个目录）。
"""
from __future__ import annotations

import argparse
import base64
import functools
import http.server
import json
import socket
import sys
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parents[1]
EXAMPLE = APP.parents[1]
QA = EXAMPLE / "qa"
EVIDENCE = QA / "evidence"
COMMAND = "cd examples/journey-to-the-west/build/app && python3 test/verify.py"
RUN_ID = "three-fans-main-path"
# 每屏至多多少个汉字（气泡与两秒地名不算），五种视口同一上限
HAN_MAX = {"map": 60, "choice": 45, "stats": 45, "skills": 75, "gear": 60, "formation": 45, "bag": 100, "settings": 35, "shop": 55, "guide": 60, "board": 55, "ways": 70, "tally": 30,
           "main": 60, "target": 60, "skill": 85, "won": 50, "lost": 35, "ledger": 110}
VIEWPORTS = ((1280, 800), (1280, 720), (390, 844), (844, 390), (360, 640))
# 量字的几样共用的办法：看得见没有、多少个汉字、一批名字出没出画与叠没叠。keep 是两个名字之间不算叠的余量
WORDS_JS = """
  const BOX = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const SEEN = (n) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && n.getBoundingClientRect().width > 0;
  const HAN_ON = (root) => { let n = 0; const w = document.createTreeWalker(root, 4);
    while (w.nextNode()) { const el = w.currentNode.parentElement, b = BOX(el); if (!el.closest('.sr-only, .bubble, .place-name') && SEEN(el) && b.r > 0 && b.l < innerWidth && b.b > 0 && b.t < innerHeight) n += (w.currentNode.data.match(/\\p{Script=Han}/gu) ?? []).length; }
    return n; };
  const NAMES = (list, bad, least = 13) => { const all = list.filter((n) => n.textContent.trim() && SEEN(n)).map((n) => ({ s: n.textContent.trim(), px: parseFloat(getComputedStyle(n).fontSize), ...BOX(n) }));
    all.forEach((a, i) => {
      if (a.px < least) bad.push(`「${a.s}」只有 ${a.px}px`);
      if (a.l < 0 || a.t < 0 || a.r > innerWidth + 1 || a.b > innerHeight + 1) bad.push(`「${a.s}」伸出画面`);
      for (const c of all.slice(i + 1)) if (a.l < c.r - 1 && a.r > c.l + 1 && a.t < c.b - 2 && a.b > c.t + 2) bad.push(`「${a.s}」压着「${c.s}」`);
    });
    return all.map((a) => a.s); };
"""
# 战斗舞台的几条硬线：脚不高过底景地面线；头顶的小画不压别人的血条；圆牌与画不挤不出画、不盖自己人的血条；上边那条不挡首领的头；题字留在画面内、不落到圆牌上
STAGE_LAYOUT_JS = "() => {" + WORDS_JS + """
  const root = document.querySelector('[data-ui="battle"]'); if (!root) return null;
  const box = (n) => { const r = n.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const line = box(root.querySelector('[data-ui="floor-line"]')).t, bad = [];
  const units = [...root.querySelectorAll('.unit')].filter((n) => !n.classList.contains('dead') && !n.classList.contains('gone'));
  const plates = units.map((n) => ({ id: n.dataset.id, ...box(n.querySelector('.unit-plate')) })).filter((p) => p.w && p.h);
  let pins = 0;
  for (const n of units) {
    if (box(n).t < line - 1) bad.push(`${n.dataset.id} 的脚高过地面线 ${Math.round(line - box(n).t)}px`);
    for (const pin of n.querySelectorAll('.unit-pin .order-pin, .unit-sign > *')) {
      const b = box(pin); if (!b.w || getComputedStyle(pin.parentNode).opacity === '0') continue; pins += 1;
      if (b.l < 0 || b.r > innerWidth || b.t < 0) bad.push(`${n.dataset.id} 头顶的小画伸出画面`);
      for (const p of plates) if (p.id !== n.dataset.id && b.l < p.r - 1 && b.r > p.l + 1 && b.t < p.b - 1 && b.b > p.t + 1) bad.push(`${n.dataset.id} 头顶的「${pin.className} ${pin.textContent}」压住 ${p.id} 的血条`);
    }
  }
  // 圆牌、招式画与它们的名字：在画面内、彼此不压、大小点得准；自己人的血条露在它们之上。换层时人不许跟着挪（由 stage_check 比对 anchor）
  const shown = (n) => { const b = box(n), c = getComputedStyle(n); return b.w > 0 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  const discs = [...root.querySelectorAll('[data-ui="commands"] :is(.disc, .op)')].filter(shown), least = innerHeight <= 440 ? 40 : 44;
  discs.forEach((n, i) => {
    const b = box(n), key = n.dataset.cmd ?? n.getAttribute('aria-label');
    if (Math.min(b.w, b.h) < least - 1) bad.push(`圆牌「${key}」只有 ${Math.round(b.w)}px`);
    if (b.l < 0 || b.r > innerWidth || b.b > innerHeight) bad.push(`圆牌「${key}」伸出画面`);
    for (const m of discs.slice(i + 1)) { const c = box(m); if (Math.hypot((b.l + b.r - c.l - c.r) / 2, (b.t + b.b - c.t - c.b) / 2) < (b.w + c.w) / 2 - 3) bad.push(`圆牌「${key}」与「${m.dataset.cmd ?? m.getAttribute('aria-label')}」叠在一起`); }
    for (const u of units) { const p = u.dataset.side === 'party' && u.querySelector('.unit-plate .bar.hp'), c = p && box(p); if (c && c.w && b.l < c.r && b.r > c.l && b.t < c.b - 1 && b.b > c.t) bad.push(`${u.dataset.id} 的血条被圆牌「${key}」盖住 ${Math.round(c.b - b.t)}px`); }
  });
  // 每枚圆牌、招式画、阵型与齿轮不用指着就写着名字（挑人时只留按下的那枚）；名字、那一行效果、首领名与战场上的人名都在画面内，互不相叠
  for (const n of root.querySelectorAll('[data-ui="commands"] :is(.disc, .op:not(.back)), .battle-tools > .tool')) if (shown(n) && !n.matches('.deck:is([data-mode="target"], [data-mode="ally"]) .disc:not(.sel)') && !(n.querySelector('b') && SEEN(n.querySelector('b')) && n.querySelector('b').textContent)) bad.push(`「${n.dataset.cmd ?? n.getAttribute('aria-label')}」没写名字`);
  const names = NAMES([...root.querySelectorAll('.disc > b, .op-name, .pic-line, .tool-name, .boss-name, .unit-name')], bad, 12);
  if (root.dataset.pick === 'target') for (const u of units) if (u.matches('.targetable[data-side="enemy"]:not(.boss)') && !SEEN(u.querySelector('.unit-name'))) bad.push(`挑目标时没亮出 ${u.dataset.id} 的名字`);
  if (units.some((n) => n.classList.contains('boss')) && !SEEN(root.querySelector('.boss-name'))) bad.push('首领血条旁没写他是谁');
  // 首领的头（身子点击区的上三成，角尖在内）不许被上边那条的任何一件挡着
  const boss = units.find((n) => n.classList.contains('boss')), hit = boss && box(boss.querySelector('.unit-hit')); let bossHead = null;
  if (hit) {
    const head = { l: hit.l, r: hit.r, t: hit.t, b: hit.t + hit.h * 0.3 };
    bossHead = Math.round(head.t);
    for (const [name, sel] of [['出手先后', '.order-item'], ['首领血条', '.boss-bar .bar.hp'], ['阵型与齿轮', '.battle-tools > .tool']]) for (const n of root.querySelectorAll(sel)) {
      const b = box(n);
      if (b.w && b.l < head.r && b.r > head.l && b.t < head.b && b.b > head.t) bad.push(`${boss.dataset.id} 的头被「${name}」挡住 ${Math.round(b.b - head.t)}px`);
    }
  }
  const anchor = units.map((n) => [n.dataset.id, Math.round(box(n).l), Math.round(box(n).t)]);
  return { viewport: `${innerWidth}x${innerHeight}`, anchor, han: HAN_ON(root), names, units: units.length, pins, bossHead, floorLine: Math.round(line), highestFeet: Math.round(Math.min(...units.map((n) => box(n).t))), bad };
}"""
# 试扇那一幕只有几秒：记下它演没演、演的哪一种、有没有画布
TRIAL_WATCH_JS = """(() => { new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) {
  if (n.nodeType === 1 && n.matches?.('[data-ui="trial"]')) setTimeout(() => sessionStorage.setItem('verify.trials', JSON.stringify([...JSON.parse(sessionStorage.getItem('verify.trials') ?? '[]'), { kind: n.dataset.kind, canvas: !!n.querySelector('canvas') }])), 0);
} }).observe(document, { childList: true, subtree: true }); })()"""
BANNER_WATCH_JS = """(() => { window.__banners = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) {
  if (n.nodeType !== 1 || !n.matches?.('.battle :is(.nameplate, .fan-card)')) continue;
  const rec = { text: n.textContent, low: n.matches('.fan-card') ? 0.66 : 0.36, viewport: `${innerWidth}x${innerHeight}`, l: 1e9, r: -1e9, t: 1e9, b: -1e9, w: innerWidth, h: innerHeight }; window.__banners.push(rec);
  const look = () => { if (!n.isConnected) return; const q = n.getBoundingClientRect(); rec.l = Math.min(rec.l, q.left); rec.r = Math.max(rec.r, q.right); rec.t = Math.min(rec.t, q.top); rec.b = Math.max(rec.b, q.bottom); requestAnimationFrame(look); };
  look();
} }).observe(document, { childList: true, subtree: true }); })()"""

# 开场演完、人站在庄口：那一句话加速时一闪就收，不拿它当信号
OPENED_JS = "() => { const s = window.xiyou?.snapshot(); return s?.screen === 'world' && !!s.world?.mapReady && !document.querySelector('.opening'); }"
# 结局每换一拍，记下那一拍与当时画面上的地景
ENDING_WATCH_JS = """(() => { window.__ending = []; new MutationObserver(() => { const r = document.querySelector('[data-ui=ending]'), last = window.__ending.at(-1);
  if (r && r.dataset.step !== 'end' && last?.[0] !== r.dataset.step) window.__ending.push([r.dataset.step, r.dataset.scene]);
}).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-step'] }); })()"""

CHECKS = ("launch", "render", "input", "coreLoop", "outcome", "restart")

# 剧情抉择：一条有代表性的路线
CHOICES = {
    "choice-approach": "calm", "choice-treasure": "dingfengdan", "choice-fantrial": "ember", "choice-deal": "keep",
    "choice-loot": "ruyibang_jing", "choice-niu": "fight", "choice-pond1": "crab", "choice-bajie": "check",
    "choice-cake": "hair", "choice-guilt": "pardon", "choice-hair": "pay", "choice-vow": "promise", "choice-roster": "free",
}
# 问到一半刷新的抉择：读档后还得问（没替玩家定），选完刷新则不许再问
RELOAD_OPEN = {"choice-guilt": "guilt", "choice-vow": "vow", "choice-roster": "roster"}
RELOAD_PICKED = {"choice-guilt": "guilt", "choice-roster": "roster"}
# 气泡、动手、演出这三样正占着场面：等玩家点掉、等他做完、或等它演完
STAGED = '[data-ui="bubble"], [data-ui="gesture"], [data-ui="acted"], [data-ui="chapter"]'
# 动手的几处各怎么拖：鼠标按下后依次朝哪几个方向走（画面的几分之几）；没列的（碰一下就松手的那次扇柄、碧波潭）只按不拖，敲鼓是点三下
DRAGS = {"scroll": [(0.45, 0)], "wind": [(-0.42, 0.01)], "staff": [(0, 0.4)], "belly": [(0, 0.5), (0, -0.7)], "grip": [(-0.5, 0.02)], "step": [(0.4, -0.3)], "rein": [(0.4, -0.05)],
         "fan1": [(-0.2, -0.05), (-0.25, 0.3)], "fan2": [(-0.2, -0.05), (-0.25, 0.3)], "fan3": [(-0.2, -0.05), (-0.25, 0.3)], "giveback": [(0.4, -0.02)]}
# 首通一路上该动手的次序。放棒那一下有两回：余众去留还没选就刷新，读档从她跑进来拦住那一刻接，要再放一次
GESTURES = ["scroll", "wind", "belly", "grip", "step", "drum", "pond", "rein", "grip", "staff", "staff", "fan1", "fan2", "fan3", "fan49", "giveback"]
# 结局一拍接一拍：哪一拍、画面上是哪处地景
ENDING_STEPS = [("return", "battle"), ("refuse", "fire"), ("fan1", "fire"), ("fan2", "ash"), ("fan3", "wind"), ("roots", "ask"), ("fans", "ask"),
                ("giveback", "bow"), ("bow", "bow"), ("ask", "bow"), ("west", "west")]
FAST_PACE = 0.12  # 与 main.js 里 fast=1 的那一档相同
LEDGER_VIEWPORTS = ((1440, 900), *VIEWPORTS, (667, 375))
# 面板的几条硬线：不出滚动条、不出画、按钮手指点得准（矮屏 40）；页签、属性、招、货、物、旋钮都写着名字，不用指着，互不相叠；han 是屏上看得见的汉字数
PANEL_JS = "() => {" + WORDS_JS + """
  const root = document.querySelector('[data-ui="panel"]'), bad = [], least = innerHeight <= 440 ? 40 : 44;
  const seen = (n) => { const b = n.getBoundingClientRect(); return b.width > 0 && getComputedStyle(n).visibility !== 'hidden' ? b : null; };
  for (const n of [root, ...root.querySelectorAll('*')]) {
    const c = getComputedStyle(n);
    if (/auto|scroll/.test(c.overflowX + c.overflowY) && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)) bad.push(`${n.className} 出了滚动条`);
  }
  for (const n of root.querySelectorAll('button, input')) {
    const b = seen(n), key = n.getAttribute('aria-label') ?? n.className; if (!b) continue;
    if (b.left < 0 || b.top < 0 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) bad.push(`「${key}」伸出画面`);
    if (n.tagName === 'BUTTON' && Math.min(b.width, b.height) < least - 1) bad.push(`「${key}」只有 ${Math.round(Math.min(b.width, b.height))}px`);
  }
  const names = NAMES([...root.querySelectorAll('.tab-pic > b, .stat-name, .tag, .ware-line > b:not(.price), .ware-note, .cell > b, .set-name > b, .who-name, .worn-seat b, .spare-gear b, .form-text > b')], bad, 12);
  for (const n of root.querySelectorAll('.tab-pic, .cell[data-item], .ware, .skill-tile, .spare-gear, .form-card')) if (SEEN(n) && ![...n.querySelectorAll('b')].some((b) => SEEN(b) && /\\p{Script=Han}/u.test(b.textContent))) bad.push(`「${n.getAttribute('aria-label')}」没写名字`);
  return { han: HAN_ON(root), names, bad };
}"""
# 场上的抉择：每一样不用指着就写着名字（贴在嘴边的话算它自己），名与注在画面内，不压别的选项、别的字和留在头顶的话
CHOICE_JS = "() => {" + WORDS_JS + """
  const root = [...document.querySelectorAll('.mask.here')].pop(), bad = []; if (!root) return null;
  const opts = [...root.querySelectorAll('.opt:not(.backdrop)')], words = opts.map((n) => (n.matches('.words') ? n : n.querySelector('.opt-text')));
  opts.forEach((n, i) => { const w = words[i]; if (!w || !SEEN(w) || !(n.matches('.words') ? n : n.querySelector('.opt-name')).textContent) { bad.push(`选项 ${n.dataset.key} 没写名字`); return; }
    const a = BOX(w); for (const o of opts) { const c = BOX(o); if (o !== n && a.l < c.r - 4 && a.r > c.l + 4 && a.t < c.b - 4 && a.b > c.t + 4) bad.push(`${n.dataset.key} 的字压着 ${o.dataset.key}`); } });
  const names = NAMES([...words.filter((w) => w?.matches('.words')), ...root.querySelectorAll('.opt-name, .opt-note')], bad);
  for (const w of words.filter(Boolean)) for (const b of document.querySelectorAll('.bubble')) { const a = BOX(w), c = BOX(b); if (a.l < c.r - 2 && a.r > c.l + 2 && a.t < c.b - 2 && a.b > c.t + 2) bad.push(`「${w.textContent}」压着留在头顶的话`); }
  return { viewport: `${innerWidth}x${innerHeight}`, han: HAN_ON(root), names, bad };
}"""
# 残图：砖面上写着底下可能是什么，字不出砖；还能挖几块、妖气几分写成数，与撬棍、火一致；三个人与两条去路都有名有注；清点那一屏，得了什么都在画面里
HUNT_JS = "() => {" + WORDS_JS + """
  const root = document.querySelector('[data-ui="hunt"]'), step = root.dataset.step, bad = [];
  const names = NAMES([...root.querySelectorAll('.brick-name, .hunt-count, .guides-ask, .guide-text > *, .way > b, .way-note > span, .tally em')], bad, 12);
  for (const n of root.querySelectorAll('.tally-loot > *, .tally-grow > *, .tally .hunt-sack')) { const b = BOX(n); if (b.l < 0 || b.t < 0 || b.r > innerWidth + 1 || b.b > innerHeight + 1) bad.push(`清点那一屏「${n.textContent || n.className}」伸出画面`); }
  for (const t of root.querySelectorAll('.tile:not(.open)')) { const n = t.querySelector('.brick-name'), a = n && BOX(n), b = BOX(t); if (!n?.textContent || !SEEN(n)) bad.push(`第 ${t.dataset.tile} 块砖没写底下是什么`); else if (a.l < b.l - 1 || a.r > b.r + 1 || a.b > b.b + 1) bad.push(`「${n.textContent}」伸出砖面`); }
  for (const t of root.querySelectorAll('.tile:not(:disabled)')) { const b = BOX(t); if (!t.contains(document.elementFromPoint((b.l + b.r) / 2, (b.t + b.b) / 2))) bad.push(`残图第 ${+t.dataset.tile + 1} 块砖的正中点不到`); }
  if (step === 'outer' || step === 'deep') { const left = root.querySelectorAll('.stick:not(.used)').length, lit = root.querySelectorAll('.flame.on').length, all = root.querySelectorAll('.flame').length, said = [...root.querySelectorAll('.hunt-count')].map((n) => n.textContent).join('|');
    if (said !== `还能挖 ${left} 块|妖气 ${lit}/${all}`) bad.push(`数对不上：${said}，撬棍 ${left}，火 ${lit}/${all}`); }
  for (const [sel, n] of step === 'guide' ? [['.guide', 3]] : step === 'ways' ? [['.way', 2]] : []) { const all = [...root.querySelectorAll(sel)]; if (all.length !== n || !all.every((e) => e.querySelector('b')?.textContent && e.querySelector('.guide-text > span, .way-note > span')?.textContent)) bad.push(`${step} 有一样没写名或注`); }
  return { viewport: `${innerWidth}x${innerHeight}`, step, han: HAN_ON(root), names, bad };
}"""
# 地图上该写的名字：眼下在画面里的路口与有名姓的人
SIGNS = {"village": "火焰山庄", "cuiyun": "翠云山", "huokou": "火口", "jilei": "积雷山"}
FOLKS = {"tudi": ("土地", "旧日守炉道人"), "gaoshao": ("卖糕少年",), "laozhe": ("庄上老者",), "luosha": ("罗刹女",), "niumowang": ("牛魔王",), "yumian": ("玉面公主",)}
UNSAID = ("孙悟空", "唐僧", "猪八戒", "沙悟净")  # 师徒与那个假八戒，指着才报名
# 台词一泡接一泡：中间有动手、演出、换画、收画、挑选、打斗或自己走路才算断开。刷新不丢，记在 sessionStorage
SAY_WATCH_JS = """(() => { const KEY = 'verify.says', load = () => JSON.parse(sessionStorage.getItem(KEY) ?? '[[]]'); let teach = 0;
  const cut = '[data-ui="gesture"], [data-ui="acted"], [data-ui="chapter"], [data-ui="battle"], .mask, .closeup, .scroll-open, .ink';
  const split = window.__split = () => { const all = load(); if (all.at(-1).length) { all.push([]); sessionStorage.setItem(KEY, JSON.stringify(all)); } };
  new MutationObserver((ms) => { for (const m of ms) { for (const n of m.removedNodes) if (n.nodeType === 1 && n.matches(cut)) split(); for (const n of m.addedNodes) { if (n.nodeType !== 1) continue;
    const b = n.matches('[data-ui="bubble"]') ? n : n.querySelector?.('[data-ui="bubble"]');
    if (b?.querySelector('p')) { const all = load(); all.at(-1).push(b.querySelector('p').textContent); sessionStorage.setItem(KEY, JSON.stringify(all)); }
    else if (n.matches(cut)) split();
    if (n.matches('[data-ui="teach"]')) { teach = document.querySelectorAll('[data-ui="teach"]').length; if (teach > 1) sessionStorage.setItem('verify.teach', teach); } } }
  }).observe(document, { childList: true, subtree: true }); })()"""
# 得胜那一刻记下是哪一场、第几回合、写了哪几行
WIN_WATCH_JS = """new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const v = n.nodeType === 1 && (n.matches('[data-ui="victory"]') ? n : n.querySelector('[data-ui="victory"]')), b = v && window.xiyou?.snapshot().battle; if (!b) continue;
  const lines = [...v.querySelectorAll('.spoils-lines b')].map((x) => x.textContent), all = JSON.parse(sessionStorage.getItem('verify.wins') ?? '[]');
  all.push({ id: b.id, winner: b.winner, round: b.round, says: v.getAttribute('aria-label') ?? '', lines, han: (v.textContent.match(/\\p{Script=Han}/gu) ?? []).length }); sessionStorage.setItem('verify.wins', JSON.stringify(all)); } }).observe(document, { childList: true, subtree: true })"""
BEATS = {"金": "木", "木": "土", "土": "水", "水": "火", "火": "金"}
SKILLS = {  # 技能键 -> (耗法, 目标)
    "ruyibang": (16, "enemy"), "qitian": (24, "enemy"), "hengsao": (20, "enemies"), "zhenhai": (26, "enemies"),
    "jiuchipaba": (16, "enemies"), "hengpa": (18, "enemies"), "tunshan": (20, "enemy"), "gongdi": (18, "enemy"),
    "xiangyaozhang": (14, "enemy"), "liusha": (18, "enemy"), "luohanjinshen": (30, "party"),
    "pishuijue": (24, "enemies"), "jinglang": (28, "enemies"), "bingfeng": (24, "enemy"),
    "huolian": (14, "enemy"), "fenye": (20, "enemies"), "chiyan": (16, "enemy"), "xuanbing_ji": (0, "enemy"),
}
SINGLE_PREF = ["qitian", "ruyibang", "tunshan", "liusha", "xiangyaozhang", "bingfeng", "chiyan", "huolian"]
AREA_PREF = ["zhenhai", "hengsao", "hengpa", "jiuchipaba", "jinglang", "pishuijue", "fenye"]


class Failure(Exception):
    pass


class Run:
    def __init__(self, page, fast: bool):
        self.page = page
        self.fast = fast
        self.trace: list[str] = []
        self.console: list[str] = []
        self.observations: dict[str, dict] = {}
        self.battles: list[dict] = []
        self.started = time.time()
        self.catch_tried = False
        self.shopped = False
        self.bounty_done = False
        self.reloaded = False
        self.formation_set = False
        self.fan_checks: list[dict] = []   # 决战每次下令时真扇提示在不在
        self.stage_checks: list[dict] = []      # 每场战斗几种画面里的站位、标记与首领的头
        self.staged: set[tuple] = set()
        self.inks: dict[str, int] = {}          # 标题、战场、结局三块画布各取到多少种颜色
        self.pins_seen = 0                      # 下令途中量过多少个头顶标记
        self.banner_seen = 0                    # 看过多少条战斗题字（首领与哪吒报名、三扇）
        self.lettering: list[str] = []          # 题的是哪几个字
        self.ending_steps: dict[str, list] = {}  # 结局走过的每一拍与当时的地景
        self.ending_holds: list[dict] = []  # 结局等玩家的地方（她的话、每一处动手）不操作时停住没有
        self.gestures: list[dict] = []      # 每一处动手：用什么做的、做之前停着等了没有
        self.choice_guard: dict | None = None  # 剧情抉择弹出后连按空格/回车，不该替玩家定分支
        self.lingji_bg: str | None = None       # 灵吉授宝那一幕的底景
        self.bull_goals: list[str] = []         # 白牛在场时血条上有没有白旗、五行图翻没翻
        self.bull_down_open = False             # 白牛已伏地而战斗还没结束
        self.demon_click: dict | None = None    # 直接点游走火妖是否开战
        self.relief_watch = False
        self.relief: list[dict] = []
        self.charge_checks: list[dict] = []     # 决战蓄力时准星落在谁脚下，与锁定目标是否一致
        self.cmd_guard: dict | None = None      # 指令台一亮就点下去（连点气泡的余波）不该替人下令
        self.repeat_labels: list[str] = []      # 「沿用」圆牌上画的是哪一招
        self.picked: set[str] = set()           # 已选定的抉择：再弹出来就是重问
        self.choice_reloads: list[dict] = []    # 抉择中途刷新的结果
        self.fans: list[dict] = []              # 连扇四十九扇：输入方式与火根逐处熄灭的读数
        self.ledgers: list[dict] = []           # 两本簿子在两种视口下的排布
        self.hunts: dict[str, list] = {}        # 残图挑人、两层砖、去留各在五种视口下的字
        self.panels: list[dict] = []            # 各面板在五种视口下的排布与字数
        self.maps: dict[str, list] = {}         # 每张图头一回站定时，五种视口下画布上写着的名字
        self.choices: dict[str, list] = {}      # 每道抉择在五种视口下的名与注
        self.clues: list[str] = []              # 败北卡上那一句
        self.finisher_goal: dict | None = None  # 二借罗刹女露疲态时：站姿、刻痕上的小虫、发光的「特技」与虫变
        page.on("console", lambda m: self.console.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: self.console.append(f"pageerror: {e}"))
        page.on("requestfailed", lambda r: self.console.append(f"requestfailed: {r.url}"))

    # ---------- 基础 ----------
    def snap(self) -> dict:
        return self.page.evaluate("window.xiyou.snapshot()")

    def step(self, text: str) -> None:
        self.trace.append(text)

    def vis(self, sel: str) -> bool:
        loc = self.page.locator(sel)
        return loc.count() > 0 and loc.first.is_visible()

    def click(self, sel: str, note: str | None = None) -> None:
        # 新弹出的层（指令台、结算卡、抉择、确认框）刚出现的一小会儿不认点击：像玩家一样等它亮起再点
        self.page.wait_for_function(
            "(sel) => { const el = document.querySelector(sel); const g = el && el.closest('[data-armed]'); return !g || g.dataset.armed !== '0'; }",
            arg=sel, timeout=5000)
        self.page.locator(sel).first.click(timeout=10000)
        if note:
            self.step(note)

    def pick(self, uid: str, note: str | None = None) -> None:
        """点场上的人。前后站着会叠在一处：像玩家一样点他露在外面的地方，露得太少就是站位出了错。"""
        seen = self.page.evaluate("""(id) => { const n = document.querySelector(`[data-target="${id}"]`); if (!n) return null; const r = n.getBoundingClientRect(), on = [];
            for (let i = 1; i < 12; i += 1) for (let j = 1; j < 12; j += 1) if (document.elementFromPoint(r.x + r.width * i / 12, r.y + r.height * j / 12) === n) on.push([i, j]);
            const off = ([i, j]) => Math.hypot(i - 6, j - 6), p = on.sort((a, b) => off(a) - off(b))[0];
            return { share: on.length / 121, at: p && { x: r.width * p[0] / 12, y: r.height * p[1] / 12 } }; }""", uid)
        if seen and seen["share"] < 0.4:
            raise Failure(f"{uid} 能点到的地方只剩 {seen['share']:.0%}")
        self.page.locator(f'[data-target="{uid}"]').first.click(timeout=10000, position=seen["at"] if seen else None)
        if note:
            self.step(note)

    def key(self, key: str) -> None:
        self.page.keyboard.press(key)

    def wait(self, ms: int) -> None:
        self.page.wait_for_timeout(ms)

    def shot(self, name: str, folder: Path | None = None) -> str:
        folder = folder or EVIDENCE
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"{name}.jpg"
        self.page.screenshot(path=str(path), type="jpeg", quality=80)
        return path.relative_to(EXAMPLE).as_posix() if path.is_relative_to(EXAMPLE) else path.as_posix()

    def observe(self, check: str, oid: str, inputs: list[str], state: dict, visual: str | None = None) -> None:
        entry = {"id": oid, "inputs": inputs, "state": state}
        if visual:
            entry["visual"] = visual
        self.observations[check] = entry

    def canvas_ink(self) -> int:
        """场景画布上取样点里有多少种颜色：全黑或单色说明没画出来。"""
        return self.page.evaluate(
            """() => { const c = document.querySelector('.world-canvas'); if (!c) return 0;
            const x = c.getContext('2d'); const seen = new Set();
            for (let i = 1; i < 9; i++) for (let j = 1; j < 9; j++) { const d = x.getImageData(c.width * i / 9, c.height * j / 9, 1, 1).data; seen.add(d[0] + ',' + d[1] + ',' + d[2]); }
            return seen.size; }"""
        )

    def screen_ink(self, sel: str) -> int:
        """只留下这一块画布截一张图，数取样点里有多少种颜色。WebGL 画布读不回像素，所以走截图。"""
        self.page.wait_for_selector(sel, timeout=15000)
        hide = self.page.add_style_tag(content=f"*{{visibility:hidden !important}} {sel}{{visibility:visible !important}}")
        try:
            data = base64.b64encode(self.page.screenshot(type="png")).decode()
        finally:
            hide.evaluate("(n) => n.remove()")
        return self.page.evaluate("""async (data) => {
            const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
            const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, 32, 32);
            const d = x.getImageData(0, 0, 32, 32).data, seen = new Set();
            for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4));
            return seen.size; }""", data)

    def must_ink(self, sel: str, what: str) -> None:
        ink = self.screen_ink(sel)
        self.inks[what] = ink
        if ink < 40:
            raise Failure(f"{what}的画布没有画出内容（取样颜色 {ink} 种）")

    # ---------- 交战 ----------
    def command(self, s: dict, uid: str) -> None:
        b = s["battle"]
        units = {u["id"]: u for u in b["units"]}
        me = units[uid]
        foes = [u for u in b["units"] if u["side"] == "enemy" and u["alive"]]
        allies = [u for u in b["units"] if u["side"] == "party" and u["alive"]]
        bid = b["id"]
        items = b["items"]
        boss_charging = next((u for u in foes if u["charging"]), None)
        locked = units.get(boss_charging["chargeTarget"]) if boss_charging and boss_charging.get("chargeTarget") else None
        lowest = locked if locked and locked["alive"] else min(allies, key=lambda u: u["hp"])
        has = lambda sel: self.vis(sel)

        def target(pref_keys=()):
            for k in pref_keys:
                for f in foes:
                    if f["key"] == k:
                        return f
            ke = [f for f in foes if BEATS.get(me["element"]) == f["element"]]
            return (ke or sorted(foes, key=lambda f: f["hp"]))[0]

        def do_attack(t):
            # 首战第一下不点圆牌，直接点场上的人；其余先点「攻击」再点人，两种入口都走到
            if bid == "luosha1" and b["round"] == 1:
                self.pick(t["id"], f'{me["name"]}：直接点场上的{t["name"]}')
            else:
                self.click('[data-cmd="attack"]')
                self.pick(t["id"], f'{me["name"]}：攻击 {t["name"]}')

        def do_skill(key, t=None):
            self.click('[data-cmd="skill"]')
            self.click(f'[data-skill="{key}"]')
            if SKILLS[key][1] == "enemy":
                self.pick(t["id"])
            self.step(f'{me["name"]}：法术 {key}' + (f' → {t["name"]}' if t else ''))

        def do_item(key, tid=None, note=""):
            self.click('[data-cmd="item"]')
            self.click(f'[data-item="{key}"]')
            if tid:
                self.pick(tid)
            self.step(f'{me["name"]}：道具 {key} {note}')

        def do_form(form):
            self.click('[data-cmd="special"]')
            self.click(f'[data-form="{form}"]', f'{me["name"]}：七十二变 {form}')

        def best(pool, kind):
            for k in pool:
                if k in me_skills and SKILLS[k][0] <= me["mp"] and SKILLS[k][1] == kind:
                    return k
            return None

        me_skills = ["xuanbing_ji"] if me["form"] == "xuangui" else ([] if me["form"] else me["skills"])

        # 首战照着指点走一遍：攻击、法术、防御三种入口
        if bid == "luosha1" and b["round"] == 1:
            if me["key"] == "wukong":
                return do_attack(target(("luosha",)))
            if me["key"] == "bajie":
                return do_skill("jiuchipaba")
            return self.click('[data-cmd="defend"]', f'{me["name"]}：防御')
        # 老牛蓄力：被盯上的人防御
        if boss_charging and lowest["id"] == uid:
            return self.click('[data-cmd="defend"]', f'{me["name"]}：防御（被蓄力盯上）')
        # 血少先吃药
        if me["hp"] / me["maxHp"] < 0.38 and items.get("jinchuang", 0) > 0 and not getattr(self, "_potion_round", None) == (b["round"], uid):
            self._potion_round = (b["round"], uid)
            return do_item("jinchuang", uid, "给自己")
        if me["key"] == "wukong":
            luosha = next((f for f in foes if f["key"] == "luosha"), None)
            if bid == "luosha" and luosha and luosha["hp"] / luosha["maxHp"] <= 0.45:
                return do_form("chongzi")
            if bid == "firemobs" and not me["form"]:
                return do_form("xuangui")
        # 火兵气血低于四成时试一次捕妖绳
        if bid == "firemobs" and me["key"] == "sha" and not self.catch_tried and items.get("buyaosheng", 0) > 0:
            weak = next((f for f in foes if f["catchKey"] and f["hp"] / f["maxHp"] <= 0.4), None)
            if weak:
                self.catch_tried = True
                return do_item("buyaosheng", weak["id"], f'捆 {weak["name"]}')
        # 决战：沙僧执扇，三扇依次扇出
        if bid == "niumowang" and me["key"] == "sha" and b["fanStage"] < 3 and items.get("truefan", 0) > 0:
            bull = next((f for f in foes if f["key"] == "whitebull"), None)
            if (b["fanStage"] == 0 and b["round"] >= 2) or (b["fanStage"] >= 1 and bull):
                self.fan_queued = (b["round"], b["fanStage"])
                return do_item("truefan", None, f'第 {b["fanStage"] + 1} 扇')
        prefer = {"luosha": ("luosha",), "firemobs": ("firemob2",), "yumian": ("yaojiang",), "niumowang": ("whitebull", "niumowang")}.get(bid, ())
        t = target(prefer)
        single = best(SINGLE_PREF, "enemy")
        area = best(AREA_PREF, "enemies")
        if single and (len(foes) < 3 or bid in ("luosha", "niumowang", "yumian", "firemobs")):
            return do_skill(single, t)
        if area and len(foes) >= 2:
            return do_skill(area)
        if single:
            return do_skill(single, t)
        return do_attack(t)

    def battle_tick(self, s: dict) -> None:
        b = s["battle"]
        root = self.page.locator('[data-ui="battle"]').first
        if self.cmd_guard is None and b["id"] == "luosha1":
            # 像连点气泡的玩家：首战圆牌一亮起就点到「防御」的位置（这一下不该替悟空下令）
            self.page.wait_for_selector('[data-ui="battle"][data-phase="command"] [data-ui="commands"][data-mode="main"][data-armed="0"] [data-cmd="defend"]', timeout=30000)
            box = self.page.locator('[data-cmd="defend"]').bounding_box()
            self.page.mouse.click(box["x"] + 12, box["y"] + 12)
            queued = self.page.evaluate("[...document.querySelectorAll('[data-ui=order-pin]')].map(n => n.dataset.op)")
            self.cmd_guard = {"queuedAfterInstantClick": queued}
            self.step("首战圆牌刚亮起就点「防御」的位置（连点余波）")
            if queued:
                raise Failure(f"圆牌刚亮起的那一下点击被当成了下令：{queued}")
            return
        phase = root.get_attribute("data-phase")
        if phase != "command":
            return
        self.stage_check(b)
        self.banner_check()  # 每回合收一次：中途刷新页面会清掉记录
        if b["id"] == "niumowang" and not self.relief_watch:
            # 白牛现形时土地接力：记下他有没有上场、在场时各人头上冒出多少回血的数
            self.relief_watch = True
            self.page.evaluate("""() => { window.__relief = window.__relief || []; const root = document.querySelector('[data-ui=battle]');
                new MutationObserver((ms) => { for (const m of ms) {
                    if (m.type === 'attributes' && root.dataset.guest) window.__relief.push({ guest: root.dataset.guest });
                    for (const n of m.addedNodes) if (n.nodeType === 1 && root.dataset.guest && n.matches?.('.float.heal')) window.__relief.push({ heal: n.textContent });
                } }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-guest'] }); }""")
        if b["id"] == "niumowang" and not self.formation_set and b["formation"] != "liuding":
            self.formation_set = True
            self.click('[data-ui="formation"]', "决战：摊开另一阵")
            if self.snap()["battle"]["formation"] == "liuding":
                raise Failure("只点了阵型图标就换了阵，没让人先看清")
            self.click('.form-pop', "决战：换六丁阵")
            self.wait(80)
            return
        uid = root.get_attribute("data-turn")
        if not uid:
            return
        units = {u["id"]: u for u in b["units"]}
        if self.page.locator('[data-ui="commands"][data-armed="1"]').count() == 0:
            return  # 圆牌还在防误触的那一小会儿里
        main = '[data-ui="commands"][data-mode="main"]'
        if self.vis(f'{main} [data-cmd="repeat"]'):
            label = self.page.evaluate("() => { const n = document.querySelector('[data-cmd=repeat]'); return n.querySelector('.op-pic') ? `${n.dataset.what} ${n.getAttribute('aria-label')}` : ''; }")
            if len(self.repeat_labels) < 12 and label not in self.repeat_labels:
                self.repeat_labels.append(label)
            if "沿用：" not in label:
                raise Failure(f"「沿用」圆牌上没画将沿用哪一招：{label!r}")
        if b["id"] == "luosha" and self.finisher_goal is None and units.get(uid, {}).get("key") == "wukong" and any(u["key"] == "luosha" and u["alive"] and u["hp"] / u["maxHp"] <= 0.45 for u in b["units"]):
            try:  # 小虫从血条刻痕飞进「特技」，圆牌随即发光；点开，虫变那张也发光
                self.page.wait_for_selector(f'{main} [data-cmd="special"].glow', timeout=4000)
                self.click('[data-cmd="special"]')
                self.finisher_goal = self.page.evaluate("() => ({ stance: document.querySelector('.unit.boss').dataset.stance, bug: !!document.querySelector('.boss-bar.weary [data-ui=weary]'), notch: !!document.querySelector('.boss-hp .notch'), glow: !!document.querySelector('[data-form=chongzi].glow') })")
                self.click('[data-cmd="back"]')
            except Exception as error:
                raise Failure(f"罗刹女已露疲态，「特技」没有发光：{type(error).__name__}")
            if self.finisher_goal != {"stance": "weary", "bug": True, "notch": True, "glow": True}:
                raise Failure(f"罗刹女已露疲态，画面没有跟上：{self.finisher_goal}")
        if b["id"] == "niumowang" and self.vis(main):
            glow = self.vis(f'{main} [data-cmd="item"].glow')
            queued = getattr(self, "fan_queued", None) == (b["round"], b["fanStage"])  # 这回合已有人领扇
            if any(u["key"] == "whitebull" and u["alive"] for u in b["units"]):
                g = self.page.evaluate("() => `${document.querySelector('[data-ui=yield-flag]') ? '白旗' : ''} ${document.querySelector('.boss-bar > .el').dataset.el}`")
                if g not in self.bull_goals:
                    self.bull_goals.append(g)
            charger = next((u for u in b["units"] if u["side"] == "enemy" and u["alive"] and u["charging"]), None)
            if charger:
                marked = self.page.evaluate("[...document.querySelectorAll('.unit[data-marked]')].map((n) => n.dataset.id)")
                locked = next((u for u in b["units"] if u["id"] == charger.get("chargeTarget")), None)
                self.charge_checks.append({"round": b["round"], "turn": uid, "marked": marked, "locked": locked["id"] if locked else None,
                                           "aimsLocked": bool(locked and locked["alive"] and marked == [locked["id"]])})
            self.fan_checks.append({"round": b["round"], "turn": uid, "fanStage": b["fanStage"], "queuedThisRound": queued, "itemGlow": glow})
        try:
            self.command(self.snap(), uid)
        except Failure:
            raise
        except Exception as error:  # 面板在演出与下令之间切换时可能点空，下一拍重读状态
            self.trace.append(f"（重读状态：{type(error).__name__}）")
            if self.vis('[data-cmd="back"]'):
                try:
                    self.click('[data-cmd="back"]')
                except Exception:
                    pass
        self.wait(40)

    # ---------- 五种视口各看一眼 ----------
    def look(self, what: str, js: str, limit: int, settle: int = 420) -> list[dict]:
        """同一刻在五种视口下各量一回：名字不用指着就看得见、不出画、不相叠，汉字不过上限。"""
        home, rows = self.page.viewport_size, []
        for w, h in VIEWPORTS:
            self.page.set_viewport_size({"width": w, "height": h})
            self.wait(settle)
            got = self.page.evaluate(js)
            rows.append(got)
            if got["bad"] or got["han"] > limit:
                self.shot("words-failure")
                raise Failure(f"{what} {w}x{h}：{got['bad'][:4]}，汉字 {got['han']}（至多 {limit}）")
        self.page.set_viewport_size(home)
        self.wait(settle)
        return rows

    def map_check(self, scene: str) -> None:
        """画面里的路口与有名姓的人都写着名字；师徒与假八戒不写；名字互不相叠、不出画，目标那一行写着去哪。"""
        home, rows = self.page.viewport_size, []
        for w, h in VIEWPORTS:
            self.page.set_viewport_size({"width": w, "height": h})
            self.wait(900)  # 名字浓起来要半秒
            world = self.snap()["world"]
            labels, words = world["labels"], [n["s"] for n in world["labels"]]
            hud = self.page.evaluate("() => {" + WORDS_JS + """ const bad = [], root = document.querySelector('.hud'); const names = NAMES([...root.querySelectorAll('.goal-line, .hud-name')], bad);
                for (const n of root.querySelectorAll('.goal-line')) if ([...n.textContent].length > 13) bad.push(`目标行太长：${n.textContent}`);
                for (const n of root.querySelectorAll('.hud-icon')) if (SEEN(n) && !SEEN(n.querySelector('.hud-name'))) bad.push(`${n.dataset.icon} 没写名字`);
                return { han: HAN_ON(root), names, bad, panels: [...root.querySelectorAll('.hud-hero, .goal-disc, .goal-line, .minimap, .hud-icons, .place-name')].filter(SEEN).map(BOX) }; }""")
            bad = hud["bad"]
            han = hud["han"] + sum("\u4e00" <= c <= "\u9fff" for s in words for c in s)
            clear = lambda x, y: 50 < x < w - 50 and 90 < y < h - 60 and not any(p["l"] - 60 < x < p["r"] + 60 and p["t"] - 70 < y < p["b"] + 90 for p in hud["panels"])
            crowd = lambda x, y, own: any(abs(n["x"] + n["w"] / 2 - x) < 110 and abs(n["y"] - y) < 90 for n in labels if n["s"] not in own)  # 两个名字相撞，远的那个让开
            expect = [((SIGNS[p["to"]],), p["sx"], p["sy"] - 40) for p in world["portals"]] + [(FOLKS[a["id"]], a["sx"], a["sy"]) for a in world["actors"] if a["id"] in FOLKS]
            for own, x, y in expect:
                if clear(x, y) and not crowd(x, y, own) and not any(n in words for n in own):
                    bad.append(f"画面里的「{own[0]}」没写名字")
            bad += [f"不该写的名字：{n}" for n in words if n in UNSAID]
            for i, a in enumerate(labels):
                if a["x"] < 0 or a["x"] + a["w"] > w or a["y"] < 0 or a["y"] > h:
                    bad.append(f"「{a['s']}」伸出画面")
                for b in labels[i + 1:]:
                    if a["x"] < b["x"] + b["w"] - 2 and a["x"] + a["w"] > b["x"] + 2 and abs(a["y"] - b["y"]) < 14:
                        bad.append(f"「{a['s']}」压着「{b['s']}」")
            rows.append({"viewport": f"{w}x{h}", "han": han, "labels": words, "goals": hud["names"]})
            if bad or han > HAN_MAX["map"]:
                self.shot("words-failure")
                raise Failure(f"地图 {scene} {w}x{h}：{bad[:4]}，汉字 {han}（至多 {HAN_MAX['map']}）")
        self.maps[scene] = rows
        self.page.set_viewport_size(home)
        self.wait(500)

    # ---------- 舞台布局 ----------
    def stage_check(self, b: dict) -> None:
        """每场第一次下令，以及白牛现形后，竖屏、手机横屏、桌面矮屏与本来的画面各量一回；下令与选目标两种状态都量。"""
        form = "whitebull" if any("白牛" in u["name"] for u in b["units"]) else ""
        if self.vis('[data-ui="commands"][data-armed="0"]'):  # 圆牌刚亮起、还点不动的那一瞬镜头正收回来，等它收住再量
            self.page.wait_for_selector('[data-ui="commands"][data-armed="1"]', timeout=5000)
        if (b["id"], form) in self.staged:  # 之后每次下令都再看一眼：这时头顶多出已下的指令、被盯上等标记
            got = self.page.evaluate(STAGE_LAYOUT_JS)
            self.pins_seen += got["pins"] if got else 0
            if got and got["bad"]:
                raise Failure(f"{b['id']} 第 {b['round']} 回合站位或标记出错：{got['bad'][:4]}")
            return
        if not self.vis('[data-ui="commands"][data-mode="main"][data-armed="1"]'):
            return
        self.staged.add((b["id"], form))
        self.must_ink(".battle-stage", f"战场 {b['id']}{form}")
        home = self.page.viewport_size
        for size in ({"width": 390, "height": 844}, {"width": 844, "height": 390}, {"width": 1280, "height": 720}, home):
            self.page.set_viewport_size(size)
            self.wait(420)
            anchor = None
            for mode, key in (("main", None), ("target", "attack"), ("skill", "skill")):
                if key:
                    self.click(f'[data-cmd="{key}"]')
                    self.wait(420)
                got = self.page.evaluate(STAGE_LAYOUT_JS)
                self.stage_checks.append({"battle": b["id"], "form": form, "mode": mode, **got})
                if got["bad"] or got["han"] > HAN_MAX[mode]:
                    self.shot("stage-failure")
                    raise Failure(f"{b['id']} {got['viewport']} {mode} 站位、标记或名字出错：{got['bad'][:4]}，汉字 {got['han']}")
                anchor = anchor or got["anchor"]
                moved = [(a, z) for a, z in zip(anchor, got["anchor"]) if abs(a[1] - z[1]) > 2 or abs(a[2] - z[2]) > 2]
                if moved:
                    raise Failure(f"{b['id']} {got['viewport']} 换到 {mode} 那层时画面跟着挪了：{moved[:3]}")
                if key:
                    self.key("Escape")
                    self.wait(120)

    def banner_check(self) -> None:
        if self.vis('.battle :is(.nameplate, .fan-card)'):
            return
        seen = self.page.evaluate("window.__banners || []")
        for n in seen:
            if n["l"] < 0 or n["t"] < 0 or n["r"] > n["w"] or n["b"] > n["h"]:
                raise Failure(f"战斗题字伸出画面：{n}")
            if n["b"] > n["h"] * n["low"]:  # 报名只在上缘；真扇那张画可以占到画面中段，都不许压到圆牌
                raise Failure(f"战斗题字落得太低：{n}")
        self.banner_seen += len(seen)
        self.lettering += [n["text"] for n in seen]
        self.page.evaluate("window.__banners = []")

    # ---------- 寻宝 ----------
    def pace(self, base: float) -> None:
        self.page.evaluate("async (base) => { (await import('./js/core/dom.js')).pace.base = base; }", base)

    def hunt_tick(self) -> None:
        if self.vis('[data-guide="wukong"]'):
            self.wait(400)
            self.hunts["guide"] = self.look("残图挑人", HUNT_JS, HAN_MAX["guide"])
            return self.click('[data-guide="wukong"]', "火脉残图：悟空探路")
        if self.vis('[data-ui="hunt"] .tally'):
            self.wait(300)  # 袋子落定，加点与修炼一起写着
            self.hunts["tally"] = self.look("残图清点", HUNT_JS, HAN_MAX["tally"])
            self.shot("hunt-tally")
            if self.fast:
                self.pace(FAST_PACE)
            self.click('[data-ui="hunt"] .tally', "火脉残图：看过清点，点一下收起")
            return self.page.wait_for_selector('[data-ui="hunt"] .tally', state="detached", timeout=8000)
        if self.vis(".way.taken"):
            return self.wait(100)  # 选定的那一处正推近
        if self.vis('[data-act="deep"]'):
            self.wait(600)  # 两处去路淡入完再留证
            self.hunts["ways"] = self.look("残图去留", HUNT_JS, HAN_MAX["ways"])
            self.shot("hunt-ways")
            return self.click('[data-act="deep"]', "火脉残图：走进通火光的那一处")
        tiles = self.page.locator(".tile:not(:disabled):not(.marked)")
        if tiles.count() > 0:
            layer = self.page.locator(".hunt").get_attribute("data-step")
            if layer not in self.hunts:
                self.wait(400)
                self.hunts[layer] = self.look(f"残图 {layer}", HUNT_JS, HAN_MAX["board"])
            if layer == "deep" and self.fast:
                self.pace(3)  # 清点那一屏快放时只停半秒，放慢了才量得完五种视口
            idx = tiles.first.get_attribute("data-tile")
            return self.click(f'.tile[data-tile="{idx}"]', f"火脉残图：掘第 {idx} 块")

    # ---------- 场景 ----------
    def world_tick(self, s: dict) -> None:
        w = s["world"]
        c = s["campaign"]
        if w and not (w["hidden"] or w["busy"]) and w["moving"] and w["mapReady"] and w["scene"] not in self.maps:
            self.page.keyboard.press("ArrowLeft", delay=60)  # 一路寻路过来的：头一回到这张图，先站住看一眼名字
            return
        if not w or w["hidden"] or w["busy"] or w["moving"] or not w["mapReady"]:
            return
        self.page.evaluate("window.__split()")  # 轮到他自己走了：前后两段台词不算连着
        # 转场时整层在放大：画布按放大后的样子量了尺寸，点地面就会偏出去
        size = self.page.evaluate("() => { const c = document.querySelector('.world-canvas'); return [c.width, c.height, Math.round(innerWidth * Math.min(devicePixelRatio, 2)), Math.round(innerHeight * Math.min(devicePixelRatio, 2))]; }")
        if abs(size[0] - size[2]) > 2 or abs(size[1] - size[3]) > 2:
            raise Failure(f"场景画布与窗口不一样大，点哪走哪会错位：{size}")
        self.page.mouse.move(30, 30)  # 指针挪到头像上：没指着人，写出来的只该是常写着的那几样
        self.wait(150)
        if any(n["s"] in UNSAID for n in self.snap()["world"]["labels"]):
            raise Failure("没指着谁，地图上却写出了师徒的名字")
        if w["scene"] not in self.maps:
            return self.map_check(w["scene"])
        # 借过一回扇之后：买一贴药、分配一次成长、做一环封妖，再接主线
        if c["stage"] == "borrow2" and not self.bounty_done:
            if sum(c["points"].values()) > 0 and not getattr(self, "_grown", False):
                self._grown = True
                self.click('[data-icon="hero"]', "打开【角色】")
                for member in ("wukong", "bajie", "sha"):
                    self.click(f'[data-member="{member}"]')
                    self.click('[data-act="recommend"]', f"{member}：推荐加点")
                    if self.page.locator('[data-act="recommend"]').count():
                        raise Failure(f"{member} 的点数用完了，推荐加点却还在")
                    self.click('[data-tab="skills"]')
                    self.click('[data-act="recommend"]', f"{member}：推荐修炼")
                    self.click('[data-tab="stats"]')
                self.click('[data-ui="panel"] [data-act="close"]', "关闭面板")
                return
            b = c["bounty"]
            if b["state"] == "hunt" and self.demon_click is None and any(a["id"].startswith("demon") for a in w["actors"]):
                return self.click_demon()
            if b["state"] == "idle" or b["state"] == "hunt":
                return self.click('[data-quest="bounty"]', "点封妖令圆牌：自动寻路")
        if c["stage"] == "borrow2" and self.bounty_done and not self.shopped and c["money"] >= 40 and w["scene"] == "village":
            self.shopped = True
            return self.shop()
        # 之后每次升级都把点数用掉
        if sum(c["points"].values()) + sum(c["skillPoints"].values()) > 0 and c["stage"] not in ("ask", "borrow1", "borrow2"):
            self.click('[data-icon="hero"]', "打开【角色】分配成长")
            for member in ("wukong", "bajie", "sha"):
                self.click(f'[data-member="{member}"]')
                if self.page.locator('[data-act="recommend"]').count():
                    self.click('[data-act="recommend"]')
                self.click('[data-tab="skills"]')
                if self.page.locator('[data-act="recommend"]').count():
                    self.click('[data-act="recommend"]')
                self.click('[data-tab="stats"]')
            self.click('[data-ui="panel"] [data-act="close"]')
            if c["pets"]:
                self.click('[data-icon="pet"]', "打开【召唤兽】分配成长")
                for pet in c["pets"]:
                    self.click(f'[data-member="{pet["key"]}"]')
                    if self.page.locator('[data-act="recommend"]').count():
                        self.click('[data-act="recommend"]')
                    self.click('[data-tab="skills"]')
                    if self.page.locator('[data-act="recommend"]').count():
                        self.click('[data-act="recommend"]')
                    self.click('[data-tab="stats"]')
                self.click('[data-ui="panel"] [data-act="close"]')
            return
        self.click('[data-quest="main"]', f'点主线圆牌（{c["stage"]}）：自动寻路')
        self.wait(250)

    def click_demon(self) -> None:
        """封妖令：不点圆牌，直接点场上游走的火妖；点下去前停一拍（像玩家看准再点），它挪开也该追上去开打。"""
        canvas = self.page.locator(".world-canvas").bounding_box()
        for _ in range(12):
            demon = next((a for a in self.snap()["world"]["actors"] if a["id"].startswith("demon")), None)
            if not demon:
                return
            if 80 < demon["sx"] < canvas["width"] - 80 and 80 < demon["sy"] < canvas["height"] - 120:
                break
            self.page.mouse.click(canvas["x"] + min(canvas["width"] - 120, max(120, demon["sx"])), canvas["y"] + min(canvas["height"] - 160, max(140, demon["sy"])))
            self.step("点地面：朝游走的火妖走近")
            for _ in range(60):
                self.wait(100)
                if not self.snap()["world"]["moving"]:
                    break
        self.wait(1000)
        self.page.mouse.click(canvas["x"] + demon["sx"], canvas["y"] + demon["sy"] + 30)
        self.step("停一拍后直接点场上的火妖（点在身子下半）")
        started = time.time()
        while time.time() - started < 15:
            self.wait(150)
            if self.snap()["battle"] or self.vis('[data-ui="battle"]'):
                break
        battle = self.snap()["battle"]
        self.demon_click = {"clickedAt": [demon["sx"], demon["sy"] + 30], "battle": battle["id"] if battle else None, "seconds": round(time.time() - started, 1)}
        if not battle or not battle["id"].startswith("bounty"):
            raise Failure(f"直接点游走的火妖没有开战：{self.demon_click}")

    def shop(self) -> None:
        """走到卖糕少年跟前买一贴金疮药：点小地图走近，再直接点场上的人。"""
        money = self.snap()["campaign"]["money"]
        self.walk_to(760, 1000, "点小地图：走到卖糕少年附近")
        npc = next((a for a in self.snap()["world"]["actors"] if a["id"] == "gaoshao"), None)
        if not npc:
            raise Failure("场景里找不到卖糕少年")
        canvas = self.page.locator(".world-canvas").bounding_box()
        self.page.mouse.click(canvas["x"] + npc["sx"], canvas["y"] + npc["sy"])
        self.step("点场上的卖糕少年")
        # 头一回搭话先问糕钱：拔毛变钱，当场没有代价
        self.page.wait_for_selector('[data-ui="choice-cake"]', timeout=15000)
        self.wait(700)
        self.choices["choice-cake"] = self.look("抉择 choice-cake", CHOICE_JS, HAN_MAX["choice"])
        self.pick_choice("choice-cake")
        self.read_until('[data-ui="shop"]')
        if self.snap()["campaign"]["money"] != money:
            raise Failure("拔毛变钱却扣了银两")
        before = self.snap()["campaign"]["items"].get("jinchuang", 0)
        self.panels += [{"panel": f"shop {r['viewport']}", **r} for r in self.look("商店", PANEL_JS.replace("return { han", "return { viewport: `${innerWidth}x${innerHeight}`, han"), HAN_MAX["shop"])]
        self.click('[data-buy="jinchuang"]', "买金疮药一贴")
        after = self.snap()["campaign"]["items"].get("jinchuang", 0)
        if after != before + 1:
            raise Failure("买药后金疮药数量没有 +1")
        self.click('[data-ui="panel"] [data-act="close"]')
        self.check_panels()
        self.offering_book()

    def check_panels(self) -> None:
        """各面板在五种视口下：没有滚动条、不出画、按钮够手指点，每样都写着名字，字不过上限。"""
        home = self.page.viewport_size
        for w, h in VIEWPORTS:
            self.page.set_viewport_size({"width": w, "height": h})
            for icon, tabs in (("hero", ("stats", "skills", "gear", "formation")), ("bag", (None,)), ("settings", (None,))):
                self.wait(250)
                self.click(f'[data-icon="{icon}"]')
                for tab in tabs:
                    if tab:
                        self.click(f'[data-tab="{tab}"]')
                    self.wait(260)
                    facts = self.page.evaluate(PANEL_JS)
                    name = f"{icon}{'-' + tab if tab else ''} {w}x{h}"
                    if facts["bad"] or facts["han"] > HAN_MAX[tab or icon]:
                        self.shot("panel-failure")
                        raise Failure(f"面板 {name} 有问题：{facts}")
                    self.panels.append({"panel": name, **facts})
                self.click('[data-ui="panel"] [data-act="close"]')
        self.page.set_viewport_size(home)
        self.wait(400)

    def walk_to(self, x: int, y: int, note: str) -> None:
        self.step(note)
        box = self.page.locator('[data-ui="minimap"] canvas').bounding_box()
        self.page.mouse.click(box["x"] + box["width"] * x / 2400, box["y"] + box["height"] * y / 1600)
        # 先等他迈步、再等他站住：画面卡一拍时第一眼还没动，不能当作已经走到，去点还在画外的人
        for started in (True, False):
            for _ in range(25 if started else 100):
                self.wait(120)
                if self.snap()["world"]["moving"] == started:
                    break
        # 人站住了镜头还在缓跟：等画面也停稳，再按读到的位置去点人，否则点在他刚才在的地方
        seen = None
        for _ in range(25):
            w = self.snap()["world"]
            now = [(p["sx"], p["sy"]) for p in w["portals"] + w["spots"]]
            if now == seen:
                break
            seen = now
            self.wait(120)

    def offering_book(self) -> None:
        """翻一次庄上的求扇供簿：添一只羊，当场扣六十两。"""
        self.walk_to(1640, 880, "点小地图：走到田头")
        spot = next((s for s in self.snap()["world"]["spots"] if s["id"] == "village_fields"), None)
        if not spot or spot["done"]:
            raise Failure(f"田头没有还没翻过的供簿：{spot}")
        # 小地图点在去处附近，走到就翻开，不用再点一次场上的光圈
        self.page.wait_for_selector('[data-ui="landmark"]', timeout=15000)
        money = self.snap()["campaign"]["money"]
        page = self.page.locator(".closeup.book").inner_text()
        if not all(t in page for t in ("十年拜求一度", "添一只羊", "60 两", "合上簿子")):
            raise Failure(f"供簿上没写清能做什么、要多少：{page!r}")
        self.shot("07-offering-book")
        self.click('[data-ui="landmark"] [data-key="sheep"]', "供簿：添一只羊")
        try:  # 铜钱落到纸上，空着的那一格当场画出第四只
            self.page.wait_for_selector('[data-beat="fourth-sheep"]', state="attached", timeout=6000)
            self.page.wait_for_selector('.closeup.book .sheep:not(.none, .ghost)', timeout=4000)
        except Exception:
            raise Failure("添羊后没有当场给他看簿子上的第四只羊")
        self.page.wait_for_selector('.closeup.book', state="detached", timeout=8000)
        c = self.snap()["campaign"]
        if c["money"] != money - 60 or c["explored"].get("village_fields") != "sheep":
            raise Failure(f"添羊没有扣六十两或没有落账：{money} → {c['money']}，{c['explored']}")

    # ---------- 抉择中途刷新 ----------
    def pick_choice(self, k: str) -> None:
        if k in self.picked:
            raise Failure(f"选定过的抉择又问了一遍：{k}")
        self.picked.add(k)
        self.click(f'[data-ui="{k}"] [data-key="{CHOICES[k]}"]', f"抉择 {k} = {CHOICES[k]}")

    def read_until(self, sel: str) -> None:
        for _ in range(200):
            if self.vis(sel):
                return
            self.advance()
            self.wait(80)
        raise Failure(f"等不到 {sel}")

    # ---------- 气泡、动手与演出 ----------
    def advance(self) -> bool:
        """场面正被气泡、动手、演出占着：该点的点掉，该动手的动手，会自己过去的就等。"""
        name = self.gesture_name()
        if name == "fan49":
            return False  # 连扇另有一套量法，见 fan_all
        if name:
            self.do_gesture(name)
            return True
        if self.vis('[data-ui="bubble"][data-wait]') or self.vis('[data-ui="chapter"]'):
            self.key("Space")
            return True
        return self.vis(STAGED)

    def gesture_name(self) -> str | None:
        return self.page.evaluate("document.querySelector('[data-ui=\"gesture\"]')?.dataset.gesture ?? null")

    def do_gesture(self, name: str) -> None:
        """先停一会儿，它不许自己做完；再换着用鼠标、空格连点、读屏的单次点击做。"""
        k = lambda: self.page.evaluate("(n) => { const g = document.querySelector(`[data-gesture=\"${n}\"]`); return g ? +(g.dataset.k ?? 0) : null; }", name)
        before = k()
        self.wait(500 if self.fast else 1500)
        waited = k() == before
        if not waited:
            raise Failure(f"动手「{name}」没人动就自己走了：{before} → {k()}")
        ways = ("鼠标", "空格", "单击")
        how = "按住空格" if name == "pond" else ways[len(self.gestures) % len(ways)]
        if how == "鼠标":
            home = self.page.viewport_size
            x, y = home["width"] * 0.5, home["height"] * 0.5
            self.page.mouse.move(x, y)
            for _ in range(2 if name == "drum" else 0):  # 敲鼓：前两下在这里，第三下是下面那次按下
                self.page.mouse.click(x, y)
                self.wait(240)
            self.page.mouse.down()
            for dx, dy in DRAGS.get(name, []):
                x0, y0 = x, y
                for i in range(1, 31):  # 拖到做完为止；抓着往后带的那几下手感沉，多拖一点
                    if k() is None or (name == "giveback" and k() >= 0.985):
                        break
                    x, y = x0 + dx * home["width"] * i / 15, y0 + dy * home["height"] * i / 15
                    self.page.mouse.move(x, y)
                    self.wait(16)
            if name == "giveback":  # 另一根手指碰一下抬起来，不算这只手松开了
                self.page.evaluate("() => { for (const t of ['pointerup', 'pointercancel']) window.dispatchEvent(new PointerEvent(t, { pointerId: 99 })); }")
                self.wait(300)
            if name == "giveback" and k() is None:
                raise Failure("还没松开手指，扇子就算还了")
            self.page.mouse.up()
        elif how == "按住空格":
            self.page.keyboard.down("Space")
            self.page.wait_for_selector(f'[data-gesture="{name}"]', state="detached", timeout=60000)
            self.page.keyboard.up("Space")
        elif how == "空格":
            for _ in range(4):  # 连点四下必到头
                self.key("Space")
                self.wait(60 if self.fast else 320)
        else:
            self.page.locator(f'[data-gesture="{name}"]').evaluate("(n) => n.click()")
        self.page.wait_for_selector(f'[data-gesture="{name}"]', state="detached", timeout=8000)
        self.gestures.append({"gesture": name, "by": how, "waitedForPlayer": waited})
        self.step(f"动手 {name}：{how}")

    def reload_continue(self, note: str) -> None:
        self.relief += self.page.evaluate("window.__relief || []")  # 页面里记的事随刷新清空，先收下来
        self.page.reload()
        self.page.wait_for_selector('[data-act="continue"]', timeout=30000)
        label = self.page.locator('[data-act="continue"]').get_attribute("aria-label")
        if "接着西行" not in label:
            raise Failure(f"{note}：火还没断根，标题却是「{label}」")
        self.click('[data-act="continue"]', note)
        self.wait(400)

    def choice(self, k: str) -> None:
        if k not in self.choices:
            self.wait(700)  # 等选项摆定
            self.choices[k] = self.look(f"抉择 {k}", CHOICE_JS, HAN_MAX["choice"])
        flag = RELOAD_OPEN.get(k)
        if flag and not any(r["choice"] == k and r["when"] == "open" for r in self.choice_reloads):
            self.shot(k)
            self.choice_reloads.append({"choice": k, "when": "open"})
            self.reload_continue(f"抉择 {k} 弹出时刷新，再点「继续」")
            if flag in self.snap()["campaign"]["flags"]:
                raise Failure(f"抉择 {k} 没选就刷新，读档却已定下")
            return  # 主循环接着走，回到同一处再问
        self.pick_choice(k)
        if k in RELOAD_PICKED:
            self.page.wait_for_function(f"window.xiyou.snapshot().campaign.flags['{RELOAD_PICKED[k]}']", timeout=5000)
            self.reload_continue(f"抉择 {k} 选定后立刻刷新，再点「继续」")
            flags = self.snap()["campaign"]["flags"]
            self.choice_reloads.append({"choice": k, "when": "picked", "kept": flags.get(RELOAD_PICKED[k]), "replyStillOwed": bool((flags.get("unheard") or {}).get(RELOAD_PICKED[k]))})
            if flags.get(RELOAD_PICKED[k]) != CHOICES[k]:
                raise Failure(f"抉择 {k} 选定后刷新丢了：{flags}")

    # ---------- 连扇四十九扇 ----------
    def fan_left(self) -> int:
        v = self.page.locator('[data-ui="ending"]').get_attribute("data-left")
        return 0 if v is None else int(v)

    def lit_roots(self) -> int:
        return self.page.locator('.fire-root:not(.out)').count()

    def fan_all(self, label: str, skippable: bool) -> None:
        """不按就不扇；鼠标按住、空格连按、空格按住三种输入接力扇完。重温时改点「跳过」。"""
        self.wait(1200)
        rec = {"run": label, "idleLeft": self.fan_left(), "skipOffered": self.vis('[data-act="skip-fans"]')}
        self.fans.append(rec)
        if rec["idleLeft"] != 49:
            raise Failure(f"没有动手扇，扇数自己少了：剩 {rec['idleLeft']}")
        if rec["skipOffered"] != skippable:
            raise Failure(f"{label}：「跳过」该{'有' if skippable else '没有'}却相反")
        if skippable:
            self.click('[data-act="skip-fans"]', f"{label}：点「跳过」")
        else:
            seen = []
            note = lambda how: seen.append({"by": how, "left": self.fan_left(), "litRoots": self.lit_roots()})
            box = self.page.locator('[data-ui="ending"]').bounding_box()
            self.page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            self.page.mouse.down()
            self.page.wait_for_function("+document.querySelector('[data-ui=ending]').dataset.left <= 34", timeout=30000)
            self.page.mouse.up()
            self.wait(700)
            note("鼠标按住")
            self.step("按住鼠标连扇，松手")
            before = self.fan_left()
            self.wait(700)
            if self.fan_left() != before:
                raise Failure("松手之后还在自己扇")
            self.shot("08-fans")
            presses = 0
            while self.fan_left() > 20 and presses < 200:
                self.key("Space")
                presses += 1
                self.wait(60)
            note(f"空格连按 {presses} 下")
            self.step(f"空格连按 {presses} 下")
            self.page.keyboard.down("Space")
            self.page.wait_for_function("document.querySelector('[data-ui=ending]').dataset.step === 'giveback'", timeout=40000)
            self.page.wait_for_selector('[data-gesture="giveback"]', timeout=8000)
            self.wait(900)
            still = self.gesture_name(), float(self.page.locator('[data-gesture="giveback"]').get_attribute("data-k") or 0)
            self.page.keyboard.up("Space")
            self.step("按住空格扇到第四十九扇，仍按着：不该顺手把扇子也还了")
            note("空格按住")
            rec["readings"] = seen
            if still != ("giveback", 0):
                raise Failure(f"按住的余波替玩家把扇子还了：{still}")
            for r in seen:
                if r["litRoots"] != -(-r["left"] // 7):
                    raise Failure(f"火根与扇数对不上：{r}")
        self.page.wait_for_function("document.querySelector('[data-ui=ending]').dataset.step !== 'fans'", timeout=10000)
        if self.snap()["campaign"]["flags"].get("fansPending"):
            raise Failure("四十九扇扇完没有落账")

    def check_ledgers(self) -> None:
        """两本簿子在桌面与窄屏都要一屏放下：不滚动、不裁字、按钮在屏内。"""
        home = self.page.viewport_size
        for w, h in LEDGER_VIEWPORTS:
            self.page.set_viewport_size({"width": w, "height": h})
            self.wait(400)
            facts = self.page.evaluate("() => {" + WORDS_JS + """
                const out = [...document.querySelectorAll('.ledger p, .sketch, .sketch figcaption, .ending-end button')].filter((el) => { const r = el.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight; }).map((el) => el.dataset.ink ?? el.textContent);
                const cut = [...document.querySelectorAll('.ledger p, .sketch, .sketch figcaption')].filter((el) => { const r = el.getBoundingClientRect(), b = el.closest('.ledger').getBoundingClientRect(); return r.left < b.left || r.right > b.right || r.top < b.top || r.bottom > b.bottom || (el.tagName === 'P' && el.scrollHeight > el.clientHeight + 1); }).map((el) => el.dataset.ink ?? el.textContent);
                const scrolls = [...document.querySelectorAll('.ending-end, .ledger')].filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => el.className);
                const piled = [...document.querySelectorAll('.sketch')].filter((a, i, all) => all.slice(i + 1).some((b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return p.left < q.right - 2 && p.right > q.left + 2 && p.top < q.bottom - 2 && p.bottom > q.top + 2; })).map((el) => el.dataset.ink);
                return { out, cut, scrolls, piled, heaven: [...document.querySelectorAll('[data-ui=ledger-heaven] p')].map((el) => el.textContent), titles: [...document.querySelectorAll('.ledger h2')].map((el) => el.textContent), han: HAN_ON(document.querySelector('.ending-end')), small: [...document.querySelectorAll('.ledger :is(p, h2, span, b)')].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 12).map((el) => el.textContent),
                    village: [...document.querySelectorAll('[data-ui=ledger-village] .sketch')].map((el) => ({ ink: el.dataset.ink, says: el.getAttribute('aria-label'), who: el.querySelector('figcaption span')?.textContent ?? '', did: el.querySelector('figcaption b')?.textContent ?? '' })) }; }""")
            self.ledgers.append({"viewport": f"{w}x{h}", **facts})
            self.shot(f"09-ledgers-{w}x{h}")
            if facts["out"] or facts["cut"] or facts["scrolls"] or facts["piled"]:
                raise Failure(f"{w}x{h} 下两本簿子没有一屏放下：{facts}")
            if len(facts["heaven"]) != 3 or not 1 <= len(facts["village"]) <= 5 or not all(v["says"] for v in facts["village"]):
                raise Failure(f"簿子上的行数或墨画幅数不对，或有一幅读屏听不到：{facts}")
            if facts["titles"] != ["天上那本", "庄上这本"] or facts["small"] or facts["han"] > HAN_MAX["ledger"]:
                raise Failure(f"{w}x{h} 两本簿子没写书名，或字太小、太多：{facts['titles']} {facts['small']} {facts['han']}")
            if not all(v["who"] and len(v["who"]) <= 5 and v["did"] and len(v["did"]) <= 6 and v["says"].startswith(v["who"]) for v in facts["village"]):
                raise Failure(f"庄上的簿子每幅画底下该写是谁、怎样了：{facts['village']}")
            if not any(v["did"] == "善财，未见。" for v in facts["village"]):
                raise Failure(f"庄上的簿子少了善财那一笔：{facts['village']}")
        self.page.set_viewport_size(home)

    # ---------- 结局 ----------
    def read_ending(self, label: str) -> None:
        """一拍接一拍走到末页。她说话、要玩家动手的地方，不操作就得停住；每一拍的地景要对得上演到哪里。重温时不再要他动手。"""
        self.page.wait_for_selector('[data-ui="ending"]', timeout=30000)
        where = lambda: self.page.evaluate("(() => { const r = document.querySelector('[data-ui=ending]'); return r ? [r.dataset.step, r.dataset.scene] : null; })()")
        hands = len(self.gestures)
        deadline = time.time() + 240
        while not self.vis('[data-ui="ending-end"]'):
            if time.time() > deadline:
                raise Failure(f"{label}：结局停在 {where()}")
            name = self.gesture_name()
            if name == "fan49":
                self.must_ink(".ending-stage", f"结局连扇 {label}")
                self.fan_all(label, skippable=label == "重温")
                continue
            if name:
                self.hold_ending(label, name)
                self.do_gesture(name)
            elif self.vis('[data-ui="bubble"][data-wait]'):
                said = self.page.locator('[data-ui="bubble"] p').inner_text().strip()
                self.hold_ending(label, said)
                self.key("Space")
                self.step(f"{label}：听完「{said}」，按空格")
            self.wait(40)
        seen = self.ending_steps[label] = self.page.evaluate("window.__ending")
        if [tuple(x) for x in seen] != ENDING_STEPS:
            raise Failure(f"{label}：结局的次序或地景不对：{seen}")
        done = [g["gesture"] for g in self.gestures[hands:]]
        if done != ([] if label == "重温" else ["fan1", "fan2", "fan3", "giveback"]):
            raise Failure(f"{label}：结局里动手的次数不对：{done}")

    def hold_ending(self, label: str, what: str) -> None:
        """什么都不按，停上几秒：这一拍不许自己过去。"""
        state = "(() => [document.querySelector('[data-ui=ending]').dataset.step, document.querySelector('[data-gesture]')?.dataset.k ?? '', document.querySelector('[data-ui=bubble]')?.textContent ?? ''].join('|'))()"
        before = self.page.evaluate(state)
        hold = max(3.0, len(what) / 6 + 1)
        self.wait(int(hold * 1000))
        after = self.page.evaluate(state)
        self.ending_holds.append({"run": label, "at": before.split("|")[0], "what": what, "heldSeconds": round(hold, 1), "held": before == after})
        if before != after:
            raise Failure(f"结局没等玩家就自己走了：{before} → {after}")

    # ---------- 主循环 ----------
    def collect_wins(self) -> None:
        """得胜那几行两秒就散，机器一忙轮询会错过，所以由页面自己记下；这里收进来并核对写了得什么、字有多少。"""
        for w in self.page.evaluate("(() => { const all = JSON.parse(sessionStorage.getItem('verify.wins') ?? '[]'); sessionStorage.removeItem('verify.wins'); return all; })()"):
            self.battles.append({"id": w["id"], "winner": w["winner"], "rounds": w["round"] - 1})
            if w["id"].startswith("bounty"):
                self.bounty_done = True
            if w["han"] > HAN_MAX["won"] or any(line not in w["says"] or not line.strip("+0123456789 ") for line in w["lines"]):
                raise Failure(f"得胜那几行没写清得了什么，或字太多：{w}")

    def drive(self, until, limit_s: int = 900, label: str = "") -> dict:
        deadline = time.time() + limit_s
        last_battle = None
        while time.time() < deadline:
            s = self.snap()
            if s["battle"]:
                if last_battle != s["battle"]["id"]:
                    last_battle = s["battle"]["id"]
                    self.step(f'进入战斗：{last_battle}')
            elif last_battle:
                last_battle = None
                self.collect_wins()
            if until(s):
                return s
            if self.vis('[data-ui="victory"]:not(.off)'):
                self.collect_wins()
                b = s["battle"]
                if b and b["id"] == "niumowang" and "final" not in self.observations:
                    self.observations["final"] = {"shot": self.shot("final-victory")}
                self.page.wait_for_selector('[data-ui="victory"]', state="detached", timeout=12000)  # 不点它，自己散
                self.step("得胜：众人欢呼，自己散场")
            elif self.vis('[data-ui="result"]'):
                if not self.vis('[data-ui="result"][data-armed="1"]'):
                    self.wait(60)
                    continue  # 败北的两枚去处刚出来的那一小会儿不认点击
                b = s["battle"]
                if b:
                    self.battles.append({"id": b["id"], "winner": b["winner"], "rounds": b["round"] - 1})
                line = self.page.locator('[data-ui="clue"] .clue-line')
                if self.page.locator('[data-ui="clue"] > :not(.clue-line)').count() < 2 or line.count() != 1 or not 4 <= len(line.inner_text()) <= 22:
                    raise Failure("败北没有画出下回怎么打，或底下没有那一句")
                self.clues.append(line.inner_text())
                self.click('[data-ui="result"] [data-act="retry"]', "败北：再战")
            elif self.vis('[data-ui="confirm"]'):
                self.click('[data-ui="confirm"] [data-act="yes"]')
            elif self.vis('[data-ui="landmark"]'):
                self.click('[data-ui="landmark"] .opt')
            elif self.vis('[data-ui="title"]'):
                raise Failure("中途退回了标题")
            elif any(self.vis(f'[data-ui="{k}"]') for k in CHOICES):
                if until(self.snap()):
                    continue  # 就在这一拍里弹出来的，正是要停下的那一道：别替它选了
                if self.choice_guard is None:
                    k0 = next(k for k in CHOICES if self.vis(f'[data-ui="{k}"]'))
                    focused = self.page.evaluate("document.activeElement?.classList.contains('opt') ?? false")
                    for k in ("Space", "Space", "Enter"):
                        self.key(k)
                        self.wait(60)
                    self.choice_guard = {"choice": k0, "optionFocusedOnOpen": focused, "stillOpenAfterSpaceSpaceEnter": self.vis(f'[data-ui="{k0}"]'), "flags": self.snap()["campaign"]["flags"]}
                    self.step(f"抉择 {k0} 弹出后连按空格、空格、回车（不该替玩家选）")
                    if focused or not self.choice_guard["stillOpenAfterSpaceSpaceEnter"]:
                        raise Failure(f"剧情抉择被空格/回车直接确认了：{self.choice_guard}")
                if self.lingji_bg is None and self.vis('[data-ui="choice-treasure"]'):
                    self.lingji_bg = self.page.evaluate("document.querySelector('[data-ui=backdrop]')?.dataset.bg ?? ''")
                    self.observations.setdefault("lingji", {"bg": self.lingji_bg, "shot": self.shot("lingji-xumi")})
                    if self.lingji_bg != "xumi":
                        raise Failure(f"灵吉菩萨在小须弥山授宝，底景却是 {self.lingji_bg!r}")
                self.choice(next(k for k in CHOICES if self.vis(f'[data-ui="{k}"]')))
            elif self.advance():
                pass
            elif self.vis('[data-ui="hunt"]'):
                self.hunt_tick()
            elif s["battle"] and not s["battle"]["over"]:
                if s["battle"]["id"] == "niumowang" and any(u["key"] == "whitebull" and not u["alive"] for u in s["battle"]["units"]):
                    self.bull_down_open = True
                    raise Failure("白牛真身已伏地，决战却没有结束")
                self.battle_tick(s)
            elif self.vis('[data-ui="ending"]'):
                # 首通结局要逐句读、亲手扇：走到这里却不是在等结局，说明前面某一段没停住，不许替玩家一路按过去
                if until(self.snap()):
                    continue  # 就在这一拍里进的结局，下一圈开头交回去
                raise Failure(f"还没到读结局的时候就进了结局：{label}")
            elif s["screen"] == "world":
                self.world_tick(s)
            self.wait(60 if self.fast else 250)
        raise Failure(f"超时：{label}（阶段 {self.snap()['campaign']}）")


def touch_fans(browser, context, url: str, run: Run) -> None:
    """390×844 触屏：带着本次通关的存档重温结局，用手指按住扇完四十九扇。"""
    phone = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, storage_state=context.storage_state())
    page = phone.new_page()
    page.on("pageerror", lambda e: run.console.append(f"touch pageerror: {e}"))
    try:
        page.goto(url)
        page.locator('[data-act="continue"]').tap(timeout=30000)
        at = "document.querySelector('[data-ui=ending]')?.dataset"
        for _ in range(400):  # 她的话点掉，其余等它自己演；一直到要连扇的那一处
            if page.locator('[data-gesture="fan49"]').count():
                break
            if page.locator('[data-ui="bubble"][data-wait]').count():
                page.touchscreen.tap(195, 620)
            page.wait_for_timeout(120)
        finger = phone.new_cdp_session(page)
        finger.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 195, "y": 480}]})
        page.wait_for_function(f"+{at}.left <= 24", timeout=30000)
        page.screenshot(path=str(EVIDENCE / "10-fans-touch.jpg"), type="jpeg", quality=80)
        page.wait_for_function(f"{at}.step !== 'fans'", timeout=40000)
        page.wait_for_selector('[data-ui="bubble"][data-wait]', timeout=30000)
        finger.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_timeout(300)
        if page.locator('[data-ui="bubble"][data-wait]').count() != 1:
            raise Failure("手指抬起的那一下把她问的话点掉了")
        run.fans.append({"run": "触屏 390x844", "by": "手指按住", "left": 0})
        run.step("390×844 触屏：重温结局，手指按住扇完四十九扇")
    finally:
        phone.close()


def lost_title(browser, url: str, run: Run) -> None:
    """点「开始」后镜头正往前推，显卡把画布收走了：照样得走到第一句话，不能停在没有按钮的标题上。"""
    context = browser.new_context(viewport={"width": 1280, "height": 800})
    page = context.new_page()
    page.on("pageerror", lambda e: run.console.append(f"lost-title pageerror: {e}"))
    try:
        page.goto(url.replace("&fast=1", ""))
        page.wait_for_selector("canvas.title-scene", timeout=30000)
        page.wait_for_timeout(600)
        page.locator('[data-act="new"]').click()
        page.wait_for_timeout(350)
        lost = page.evaluate("(() => { const g = document.querySelector('canvas.title-scene')?.getContext('webgl2'); g?.getExtension('WEBGL_lose_context').loseContext(); return !!g; })()")
        if not lost:
            raise Failure("推镜途中没有取到标题画布，丢上下文这一项没验到")
        page.wait_for_selector('[data-ui="bubble"]', timeout=20000)
        run.step("标题推镜途中丢掉画布：开场照走，见到第一句话")
    finally:
        context.close()


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def serve() -> tuple[http.server.ThreadingHTTPServer, int]:
    port = free_port()
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):  # 不把每个请求打到终端
            pass

    handler = functools.partial(Quiet, directory=str(APP))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, port


def evidence_ref() -> str:
    path = EVIDENCE / "run.json"
    return path.relative_to(EXAMPLE).as_posix() if path.is_relative_to(EXAMPLE) else path.as_posix()


def write_result(run: Run | None, status: dict[str, str], exit_code: int, environment: dict, error: str | None) -> None:
    QA.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    observations = {}
    for check in CHECKS:
        o = (run.observations.get(check) if run else None) or {"id": f"{check}-not-reached", "inputs": ["未执行到这一步"], "state": {"reached": False}}
        observations[check] = o
    evidence = {
        "schemaVersion": 1, "runId": RUN_ID, "environment": environment,
        "inputTrace": (run.trace if run and run.trace else ["未产生输入"]),
        "observations": observations,
    }
    (EVIDENCE / "run.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    ok = all(v == "PASS" for v in status.values())
    limitations = [
        {"scope": "路径覆盖", "reason": "浏览器只走一条路线：稳阵、定风丹、拔毛变钱后补钱、供簿添羊、先试边火、赦土地、留用火妖、悟空探路并深入、点钢棒箍、许诺接红孩儿、识破假八戒、放摩云洞一众回洞；其余抉择分支与寻宝随机局面由 npm test 的规则回归覆盖，未逐一在浏览器渲染。"},
        {"scope": "演出速度", "reason": "为缩短时长使用公开的 ?fast=1&seed=42 参数：演出与行走被压缩，规则与随机序列不变；常速下的节奏与手感未在本次运行中计时。动手的几处轮流用鼠标、空格与单击完成，触屏拖动只走了连扇。"},
        {"scope": "视口与浏览器", "reason": "全程只在 1280×800 的 Chromium（无头）中运行；每场战斗第一次下令、每张图头一回站定、每道抉择、残图各屏、商店与各面板另在 1280×720、390×844 与 844×390 量过站位、名字与遮挡，除了战斗又都在 360×640 量过，末页两本簿子再加 1440×900 与 667×375 量过排布，390×844 触屏另走了一遍结局与连扇，其余画面的窄屏与其他浏览器未纳入这条命令。收妖那一问（要先捆住火妖）不在这条路线上，没有量。"},
        {"scope": "声音", "reason": "无头浏览器不出声：只确认音频文件请求没有失败，不判断听感。"},
        {"scope": "体验判断", "reason": "这条命令只证明能启动、渲染、输入、打通主线并重开，不判断是否好玩、数值是否平衡。"},
        {"scope": "真机与其他浏览器", "reason": "未在任何手机真机、Safari 或 Firefox 上运行。390×844 窄屏由本命令走结局与触屏连扇；整局的窄屏通关不在这条命令里。"},
        {"scope": "帧率", "reason": "这条命令不量帧率。开发机上的读数见 qa/playtest-report.md，都在无头 Chromium 里量得，上限就是 60 帧；手机真机与高刷新率屏没有量过。"},
        {"scope": "盲玩", "reason": "见 qa/playtest-report.md（2026-12-24，第 9 轮，三位各玩一遍）。前两位的意见改过之后请了第三位横屏玩一遍；照第三位的意见又改了几处排布，那几处没有再请人盲玩。"},
    ]
    if error:
        limitations.insert(0, {"scope": "本次运行失败", "reason": error[:400]})
    verification = {
        "schemaVersion": 3,
        "status": "PASS" if ok else "FAIL",
        "verify": {"command": COMMAND, "exitCode": exit_code},
        "completeRun": {"id": RUN_ID, "cleanContext": True, "terminal": "done", "restart": "ask", "evidence": evidence_ref()},
        "checks": status,
        "limitations": limitations,
    }
    (QA / "verification.json").write_text(json.dumps(verification, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--slow", action="store_true", help="不带 fast 参数")
    parser.add_argument("--headed", action="store_true")
    parser.add_argument("--out", type=Path, help="记录与截图写到这个目录（默认 qa/，供正式验收）")
    args = parser.parse_args()
    if args.out:
        global QA, EVIDENCE
        QA = args.out.resolve()
        EVIDENCE = QA / "evidence"
    status = {c: "NOT_RUN" for c in CHECKS}
    run: Run | None = None
    error: str | None = None
    server, port = serve()
    url = f"http://127.0.0.1:{port}/index.html?seed=42" + ("" if args.slow else "&fast=1")
    environment = {"runtime": "Chromium (Playwright, headless)", "viewport": "1280x800", "url": url.replace(str(port), "<port>"), "os": sys.platform}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not args.headed)
        environment["browserVersion"] = browser.version
        context = browser.new_context(viewport={"width": 1280, "height": 800})  # 全新上下文：没有任何存档
        context.add_init_script(BANNER_WATCH_JS)
        context.add_init_script(TRIAL_WATCH_JS)
        context.add_init_script(ENDING_WATCH_JS)
        context.add_init_script(SAY_WATCH_JS)
        context.add_init_script(WIN_WATCH_JS)
        page = context.new_page()
        run = Run(page, fast=not args.slow)
        try:
            # launch
            status["launch"] = "FAIL"
            page.goto(url)
            page.wait_for_selector('[data-ui="title"]', timeout=30000)
            run.wait(600)
            had_save = page.evaluate("Object.keys(localStorage).length")
            if had_save:
                raise Failure("初态不干净：localStorage 非空")
            if run.vis('[data-act="continue"]'):
                raise Failure("干净初态不该出现「继续」")
            run.observe("launch", "title-screen", ["打开页面，等待标题画面"], {"screen": run.snap()["screen"], "localStorageKeys": had_save, "consoleErrors": len(run.console)}, run.shot("01-title"))
            if run.console:
                raise Failure(f"启动时控制台报错：{run.console[:3]}")
            run.must_ink(".title-scene", "标题")
            lost_title(browser, url, run)
            status["launch"] = "PASS"

            # render + input
            status["render"] = status["input"] = "FAIL"
            run.click('[data-act="new"]', "点「开始」")
            page.wait_for_function(OPENED_JS, timeout=30000)
            run.drive(lambda s: s["world"] and not s["world"]["busy"] and not run.vis('[data-ui="bubble"]'), 60, "序幕")
            run.wait(400)
            ink = run.canvas_ink()
            first = run.snap()
            if ink < 12:
                raise Failure(f"场景画布没有画出内容（取样颜色 {ink} 种）")
            box = page.locator(".world-canvas").bounding_box()
            page.mouse.click(box["x"] + box["width"] * 0.36, box["y"] + box["height"] * 0.56)
            run.step("点地面：向左下走几步")
            run.wait(700)
            moved = run.snap()
            page.keyboard.down("ArrowRight"); run.wait(350); page.keyboard.up("ArrowRight")
            run.step("按住方向键右")
            run.wait(200)
            moved2 = run.snap()
            visual = run.shot("02-village")
            run.observe("render", "village-scene", ["点「开始」", "等序幕那一句说完"], {"scene": first["world"]["scene"], "mapReady": first["world"]["mapReady"], "sampledColors": ink}, visual)
            if (first["world"]["x"], first["world"]["y"]) == (moved["world"]["x"], moved["world"]["y"]):
                raise Failure("点地面后悟空没有移动")
            if moved2["world"]["x"] <= moved["world"]["x"] and (moved2["world"]["x"], moved2["world"]["y"]) == (moved["world"]["x"], moved["world"]["y"]):
                raise Failure("方向键没有移动悟空")
            run.observe("input", "walk-by-click-and-keys", ["点地面", "按住方向键右"], {"before": [first["world"]["x"], first["world"]["y"]], "afterClick": [moved["world"]["x"], moved["world"]["y"]], "afterKey": [moved2["world"]["x"], moved2["world"]["y"]]})
            status["render"] = status["input"] = "PASS"

            # coreLoop：问路 → 一借（教学战）→ 授宝 → 成长 → 封妖一环 → 买药 → 二借化虫 → 火兵 → 残图 → 摩云洞
            status["coreLoop"] = "FAIL"
            run.drive(lambda s: s["campaign"]["stage"] == "borrow2" and s["screen"] == "world" and not s["world"]["busy"], 300, "一借与授宝")
            run.shot("03-after-first-borrow")
            run.drive(lambda s: s["campaign"]["stage"] == "tryfan" and s["screen"] == "world" and not s["world"]["busy"] and not s["battle"], 600, "封妖、买药、二借")
            mid = run.snap()
            run.banner_check()
            # 刷新页面：从存档接着走，证明存读真的恢复了进度
            page.reload()
            page.wait_for_selector('[data-ui="title"]', timeout=30000)
            run.click('[data-act="continue"]', "刷新页面后点「继续」")
            page.wait_for_function("window.xiyou.snapshot().world && window.xiyou.snapshot().world.mapReady", timeout=30000)
            run.wait(300)
            again = run.snap()
            for k in ("stage", "levels", "money", "treasure"):
                if again["campaign"][k] != mid["campaign"][k]:
                    raise Failure(f"读档后 {k} 与存档前不一致")
            run.reloaded = True
            # 玉面公主战后牛魔王挡在洞前：停在这道抉择上取证，接棍留给下一段
            run.drive(lambda s: run.vis('[data-ui="choice-niu"]'), 900, "火兵、残图、摩云洞")
            run.wait(400)
            core = run.snap()
            if core["campaign"]["stage"] != "niu":
                raise Failure(f"核心循环没有停在会牛魔王之前：{core['campaign']['stage']}")
            trials = page.evaluate("JSON.parse(sessionStorage.getItem('verify.trials') ?? '[]')")
            if [t["kind"] for t in trials] != [CHOICES["choice-fantrial"]] or not trials[0]["canvas"]:
                raise Failure(f"试假扇没有演出来：{trials}")
            run.collect_wins()
            won = [b for b in run.battles if b["winner"] == "party"]
            if len(won) < 4:
                raise Failure(f"核心循环没打够：只赢了 {len(won)} 场")
            if not run.cmd_guard or run.cmd_guard["queuedAfterInstantClick"]:
                raise Failure(f"没有验到圆牌防误触：{run.cmd_guard}")
            if not run.repeat_labels or not run.finisher_goal:
                raise Failure(f"没看到「沿用」画着上一招，或二借疲态时的那一串画面：{run.repeat_labels} {run.finisher_goal!r}")
            if len(run.panels) != 7 * len(VIEWPORTS) or set(run.hunts) != {"guide", "outer", "ways", "deep", "tally"}:
                raise Failure(f"面板、商店或残图没有逐个看到：{len(run.panels)} {list(run.hunts)}")
            if not run.demon_click or not run.demon_click.get("battle"):
                raise Failure(f"封妖令没有通过直接点火妖开战：{run.demon_click}")
            run.observe("coreLoop", "walk-talk-battle-grow", ["点目标圆牌寻路", "首战圆牌刚亮起就点一下（不该下令）", "逐个伙伴下令", "「沿用」圆牌画着将沿用哪一招", "二借罗刹女露疲态：弯腰喘气、小虫飞进「特技」、虫变发光", "【角色】推荐加点", "封妖一环（直接点游走的火妖开打）", "买药", "刷新后读档", "火脉残图：挑人、两层砖、两处去路都写着名与注，清点时加点与修炼写全，五种视口各量一回", "角色四页、背囊、设置、商店在五种视口各量一回：无滚动、不出画、按钮够大、每样有名、字不过上限", "四张图头一回站定：路口与有名姓的人写着名字，师徒不写，互不相叠"],
                        {"demonClick": run.demon_click, "cmdGuard": run.cmd_guard, "repeatLabels": run.repeat_labels, "finisherGoal": run.finisher_goal, "stage": core["campaign"]["stage"], "level": core["campaign"]["levels"]["wukong"], "battles": run.battles, "panels": run.panels, "huntWords": run.hunts, "maps": run.maps, "clues": run.clues, "bountyRings": core["campaign"]["bounty"]["total"], "reloadRestored": run.reloaded, "hunt": core["campaign"]["hunt"], "pets": core["campaign"]["pets"]},
                        run.shot("04-jilei"))
            status["coreLoop"] = "PASS"

            # outcome：老牛赴宴 → 碧波潭 → 骗扇 → 识破假八戒 → 决战 → 结局
            status["outcome"] = "FAIL"
            run.drive(lambda s: run.vis('[data-ui="ending"]') or run.vis('[data-ui="ending-end"]'), 900, "决战")
            prompts = [f for f in run.fan_checks if f["fanStage"] == 0 and not f["queuedThisRound"]]
            if not prompts or not all(f["itemGlow"] for f in prompts):
                raise Failure(f"决战真扇一扇未出时，「道具」没有一直发光：{run.fan_checks[:6]}")
            if not any(f["round"] >= 2 for f in prompts):
                raise Failure("决战第 2 回合起真扇提示没有留住")
            if any(f["itemGlow"] for f in run.fan_checks if f["fanStage"] >= 1 or f["queuedThisRound"]):
                raise Failure("真扇已领或已扇过，「道具」还在发光")
            relief = run.relief + page.evaluate("window.__relief || []")
            if not any(r.get("guest") == "tudi" for r in relief) or sum(1 for r in relief if r.get("heal")) < 2:
                raise Failure(f"白牛现形时土地没有上场，或在场伙伴没有逐个回血：{relief}")
            run.relief = relief
            if not run.charge_checks:
                raise Failure("决战里没有遇到蓄力预警")
            if not all(c["aimsLocked"] for c in run.charge_checks):
                raise Failure(f"准星没有落在实际锁定的人脚下：{[c for c in run.charge_checks if not c['aimsLocked']][:3]}")
            if run.bull_goals != ["白旗 土"]:
                raise Failure(f"白牛真身在场时血条上没有白旗，或五行图没翻成土：{run.bull_goals}")
            run.banner_check()
            # 哪吒要白牛掉到半血还没倒才来，一个回合打穿就不来
            if sorted(t for t in run.lettering if t != "哪吒") != sorted(["罗刹女", "玉面公主", "牛魔王", "一扇息火", "二扇生风", "三扇落雨"]) or run.lettering.count("哪吒") > 1:
                raise Failure(f"战斗里的题字不是首领与哪吒各报一次名加三扇：{run.lettering}")
            if run.pins_seen < 20 or len({c["battle"] for c in run.stage_checks}) < 6 or not any(c["form"] for c in run.stage_checks):
                raise Failure(f"舞台布局没有逐场量到：题字 {run.banner_seen} 条，{[(c['battle'], c['form'], c['viewport']) for c in run.stage_checks]}")
            if run.lingji_bg is None:
                raise Failure("没有看到灵吉菩萨授宝")
            run.read_ending("首通")
            end = run.snap()
            if end["campaign"]["stage"] != "done":
                raise Failure("结局画面出现时战役阶段不是 done")
            run.collect_wins()
            final = next((b for b in run.battles if b["id"] == "niumowang" and b["winner"] == "party"), None)
            if not final:
                raise Failure("没有决战得胜的记录")
            first = next((f for f in run.fans if f["run"] == "首通"), None)
            if not first or len(first.get("readings", [])) != 3 or sum(e["run"] == "首通" for e in run.ending_holds) != 7:
                raise Failure(f"首通的结局没有处处停住等他，或四十九扇没有三种输入接力扇完：{run.fans}")
            says = [p for p in page.evaluate("JSON.parse(sessionStorage.getItem('verify.says'))") if p]
            long = [p for p in says if len(p) > 4 or sum(map(len, p)) > 100 or any(len(t) > 38 for t in p)]
            if long or not says:
                raise Failure(f"台词连着说得太多（至多四泡、一百字，一泡三十八字）：{long[:3]}")
            if page.evaluate("sessionStorage.getItem('verify.teach')"):
                raise Failure("同一时刻亮了不止一条提示")
            if set(run.maps) != set(SIGNS):
                raise Failure(f"四张图没有逐张看过名字：{list(run.maps)}")
            asked = set(CHOICES) - {"choice-deal"}  # 收妖那一问要先用捕妖绳捆住火妖，这条路线不捆
            if not asked <= set(run.choices):
                raise Failure(f"有抉择没在五种视口下量过名字：{asked - set(run.choices)}")
            run.wait(5000)  # 墨画一幅幅画完
            run.check_ledgers()
            hands = [g["gesture"] for g in run.gestures]
            if [g for g in hands if g != "fan49"] != [g for g in GESTURES if g != "fan49"] or len({g["by"] for g in run.gestures}) < 4:
                raise Failure(f"一路上该动手的地方没有逐个做到，或没有换着输入做：{run.gestures}")
            flags = end["campaign"]["flags"]
            missing = [k for k in ("cake", "guilt", "hair", "vow", "roster") if flags.get(k) != CHOICES[f"choice-{k}"]]
            if missing or flags.get("unheard"):
                raise Failure(f"抉择没有如实落账：{missing} {flags}")
            if len(run.choice_reloads) != len(RELOAD_OPEN) + len(RELOAD_PICKED):
                raise Failure(f"抉择中途刷新没有验全：{run.choice_reloads}")
            run.observe("outcome", "ending-reached", ["首个抉择弹出后连按空格、空格、回车，抉择仍在", "灵吉授宝的底景为小须弥山", "每一处动手先停着不动，再换着用鼠标、空格与读屏的单次点击做完", "决战中真扇未出时「道具」一直发光，三扇依次扇出", "白牛在场时血条插着白旗、五行图翻成土，白牛伏地战斗即结束", "准星落在重击锁定的人脚下", "白牛现形时土地上场，在场伙伴逐个回血", "战斗里只题这几回字：三位首领与赶来的哪吒各报一次名、三扇各一次", "每场战斗在 1280×800、1280×720、390×844 与 844×390 各量一回：脚不高过地面线、头顶的小画不压别人血条、圆牌不挤不出画不盖血条、上边那条不挡首领的头、换层时画面不挪、题字在画面内", "结局里她说话、要他动手的地方不操作就停住，每一拍的地景对得上演到哪里", "抉择弹出时与选定后各刷新一次，不跳过也不重问", "鼠标按住、空格连按、空格按住接力扇完四十九扇", "每道抉择在五种视口各量一回：不用指着就写着名字，名与注不出画、不相叠、不压着留在头顶的话", "台词连着不过四泡", "末页两本簿子在六种视口一屏放下，每幅墨画底下写着是谁、怎样了"], {"choiceWords": run.choices, "speech": {"runs": len(says), "longestRun": max(map(len, says)), "longestLine": max(len(t) for p in says for t in p)}, "choiceReloads": run.choice_reloads, "fans": run.fans, "ledgers": run.ledgers, "stage": end["campaign"]["stage"], "terminal": "done", "endingSteps": run.ending_steps, "gestures": run.gestures, "finalBattle": final, "wins": end["campaign"]["wins"], "flags": end["campaign"]["flags"], "fanPrompts": run.fan_checks, "endingHolds": run.ending_holds, "choiceGuard": run.choice_guard, "lingjiBackdrop": run.lingji_bg, "bullGoals": run.bull_goals, "chargeChecks": run.charge_checks, "relief": run.relief, "stageLayout": [{k: v for k, v in c.items() if k != "anchor"} for c in run.stage_checks], "canvasColors": run.inks, "trial": trials, "bannersMeasured": run.banner_seen, "pinsMeasured": run.pins_seen}, run.shot("05-ending"))
            status["outcome"] = "PASS"

            # restart：刷新后从标题「重温结局」再走一遍（她说话处同样要等他），再重走这一难 → 回到初态
            status["restart"] = "FAIL"
            page.reload()
            page.wait_for_selector('[data-ui="title"]', timeout=30000)
            label = page.locator('[data-act="continue"]').get_attribute("aria-label") if run.vis('[data-act="continue"]') else ""
            if "重温结局" not in label:
                raise Failure(f"通关后刷新，标题上的「继续」不是重温结局：{label!r}")
            run.click('[data-act="continue"]', "刷新后点「继续」，重温结局")
            run.read_ending("重温")
            touch_fans(browser, context, url, run)
            run.click('[data-ui="ending-end"] [data-act="restart"]', "点「重走这一难」")
            page.wait_for_selector('[data-ui="confirm"]', timeout=5000)
            if run.snap()["campaign"]["stage"] != "done":
                raise Failure("「重走这一难」没等玩家确认就清了存档")
            run.click('[data-ui="confirm"] [data-act="yes"]', "确认盖掉存档")
            page.wait_for_function(OPENED_JS, timeout=30000)
            fresh = run.snap()
            c = fresh["campaign"]
            if not (c["stage"] == "ask" and c["levels"]["wukong"] == 1 and c["money"] == 100 and not c["items"] and not c["pets"] and c["wins"] == 0 and not c["flags"]):
                raise Failure(f"重开后不是初态：{c}")
            run.observe("restart", "fresh-campaign", ["刷新", "点「继续」重温结局，连扇处点「跳过」，走完", "390×844 触屏重温：手指按住扇完四十九扇", "点「重走这一难」"], {"fans": run.fans, "stage": c["stage"], "restart": "ask", "level": c["levels"]["wukong"], "money": c["money"], "items": c["items"], "pets": c["pets"], "wins": c["wins"]}, run.shot("06-restart"))
            status["restart"] = "PASS"
            if run.console:
                raise Failure(f"全程控制台报错 {len(run.console)} 条：{run.console[:3]}")
        except Exception as exc:  # noqa: BLE001 —— 任何失败都要落成 FAIL 记录
            error = f"{type(exc).__name__}: {exc}"
            try:
                run.shot("failure")
            except Exception:
                pass
        finally:
            environment["seconds"] = round(time.time() - run.started)
            environment["consoleErrors"] = run.console[:10]
            browser.close()
            server.shutdown()
    exit_code = 0 if error is None and all(v == "PASS" for v in status.values()) else 1
    write_result(run, status, exit_code, environment, error)
    print(json.dumps({"status": "PASS" if exit_code == 0 else "FAIL", "checks": status, "error": error, "battles": run.battles if run else [], "seconds": environment.get("seconds")}, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
