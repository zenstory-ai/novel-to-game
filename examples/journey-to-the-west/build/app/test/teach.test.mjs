// 「教」的规矩：一回一条，要紧的先说，读得完才收，说过的不再说，让下来的下回还说。
import test from 'node:test';
import assert from 'node:assert/strict';

// 只够挂一枚泡的假页面：帧由测试一格一格往前拨
class Node {
  constructor() { this.nodeType = 1; this.kids = []; this.dataset = {}; this.className = ''; this.style = { setProperty() {} }; this.classList = { toggle() {} }; this.offsetWidth = 200; this.offsetHeight = 34; this.shown = true; }
  append(...k) { for (const c of k) { this.kids.push(c); c.up = this; } }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this); this.up = null; }
  setAttribute(k, v) { this[k] = v; }
  get isConnected() { return !!this.up; }
  getClientRects() { return this.shown ? [1] : []; }
  getBoundingClientRect() { return { left: 100, top: 300, bottom: 360, width: 60, height: 60 }; }
}
const overlay = new Node(), frames = new Map(), kept = new Map();
let clock = 0, ids = 0;
Object.assign(globalThis, {
  Element: Node, innerWidth: 1280, innerHeight: 800,
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  window: { addEventListener() {}, removeEventListener() {} },
  document: { createElement: () => new Node(), createTextNode: (text) => ({ nodeType: 3, text }), getElementById: () => overlay },
  localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  requestAnimationFrame: (fn) => { ids += 1; frames.set(ids, fn); return ids; },
  cancelAnimationFrame: (id) => frames.delete(id),
});
performance.now = () => clock;
const run = (ms) => { for (let t = 0; t < ms; t += 20) { clock += 20; const due = [...frames.values()]; frames.clear(); for (const fn of due) fn(clock); } };
const { teach } = await import('../js/ui/teach.js');
const { settings } = await import('../js/core/store.js');
const { readMs } = await import('../js/core/dom.js');
const showing = () => overlay.kids.map((k) => k.dataset.teach);
const HERE = { x: 400, y: 300, bottom: 360 };
const LONG = '地火每回合都烧，防御挡不住';

test('读得完才收，收了就记下，同一台机器上不再说', async () => {
  const t = teach('burn', HERE, LONG);
  assert.deepEqual(showing(), ['burn']);
  run(Math.max(2200, readMs(LONG)) - 60);
  assert.deepEqual(showing(), ['burn'], '还没读完');
  run(100);
  assert.deepEqual(showing(), []);
  assert.equal(await t.done, true);
  assert.equal(settings.seen['teach-burn'], true);
  assert.match(kept.get('xiyou-fan.settings'), /teach-burn/);
  assert.equal(teach('burn', HERE, LONG), null);
});

test('事情没办到就一直指着；他动了手可以立刻收', async () => {
  let bought = false;
  teach('points', HERE, '升级得了点数，点这里加', { until: () => bought });
  run(9000);
  assert.deepEqual(showing(), ['points']);
  bought = true; run(40);
  assert.deepEqual(showing(), []);
  const t = teach('twice', HERE, '再点一下，就定了');
  run(200); t.stop(true);
  assert.equal(await t.done, true);
  assert.equal(teach('twice', HERE, '再点一下，就定了'), null);
});

test('同时只亮一条：更要紧的顶掉它，让下来的下回还说', async () => {
  const ke = teach('ke', HERE, '金克木，打得更重');
  run(300);
  assert.equal(teach('rope', HERE, '血少了，用捕妖绳捆它'), null, '一样要紧的，先来的先说');
  const belly = teach('belly', HERE, '她气喘了！点特技，变蟭蟟虫', { each: true });
  assert.deepEqual(showing(), ['belly']);
  assert.equal(await ke.done, false);
  assert.ok(teach('guard', HERE, '点防御，少挨一半'));
  assert.deepEqual(showing(), ['guard']);
  assert.equal(await belly.done, false);
  run(3000);
  assert.ok(teach('ke', HERE, '金克木，打得更重'), '没读完就让开的不算说过');
  run(3000);
});

test('each：对这一场只说一回，换一场再说；给 true 每次都说', () => {
  const one = {}, two = {}, say = (each) => { const t = teach('lamp', HERE, '灯来了就松手', { each }); run(3000); return !!t; };
  assert.deepEqual([say(one), say(one), say(two), say(true), say(true)], [true, false, true, true, true]);
  assert.equal(settings.seen['teach-lamp'], undefined);
});

test('指着的东西不在了，话跟着收，也不算说过', async () => {
  const el = new Node();
  const t = teach('wear', el, '去角色的兵甲里穿上');
  run(200); el.shown = false; run(40);
  assert.deepEqual(showing(), []);
  assert.equal(await t.done, false);
  assert.equal(teach('wear', () => null, '去角色的兵甲里穿上'), null, '没处可指就不说');
});
