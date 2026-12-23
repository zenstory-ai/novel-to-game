// 对话的座次：每一句的说话人与听话人总在两边，同一段话里谁也不换边。
import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY, SPEAKERS, CHOICES } from '../js/data/story.js';
import { TALK_POSES } from '../js/data/poses.js';
import { seatOf, listenerOf } from '../js/ui/talk.js';

const talks = [];
const collect = (x, path) => { if (Array.isArray(x) && x[0]?.text) { if (path !== 'ending') talks.push([path, x]); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) collect(v, path ? `${path}.${k}` : k); };
collect(STORY, '');

test('说话的与听着的分在两边', () => {
  assert.ok(talks.length > 40);
  for (const [path, lines] of talks) {
    const cast = lines.map((l) => l.who).filter(Boolean);
    lines.forEach((l, i) => {
      if (!l.who) return;
      const ear = listenerOf(lines, i, cast);
      if (!ear) return;
      assert.ok(SPEAKERS[ear], `${path} 第 ${i + 1} 句的听话人 ${ear} 没有立绘`);
      assert.notEqual(seatOf(ear, [...cast, ear]), seatOf(l.who, cast), `${path} 第 ${i + 1} 句：${l.who} 与 ${ear} 挤在一边`);
      assert.notEqual(SPEAKERS[ear].name, SPEAKERS[l.who].name);
    });
  }
});

test('悟空总在左；变作牛魔王时，对面的罗刹女听的是「牛魔王」，不露本相', () => {
  assert.equal(seatOf('wukong', ['wukong', 'tang']), 'left');
  assert.equal(seatOf('tang', ['wukong', 'tang']), 'right');
  for (const [path, lines] of talks) lines.forEach((l, i) => { if (l.who === 'luoshaHome') assert.equal(listenerOf(lines, i), 'wukongAsNiu', path); });
  assert.equal(listenerOf([{ who: 'wukong', text: '' }], 0), null, '独白没有听话人');
});

test('写明姿势的话，说话人确有那张图', () => {
  const posed = [...talks.flatMap(([, lines]) => lines), ...Object.values(CHOICES).map((c) => c.figure)].filter((l) => l?.pose);
  assert.ok(posed.length >= 4);
  for (const l of posed) assert.ok(TALK_POSES[SPEAKERS[l.who].art]?.[l.pose]?.src, `${l.who} 没有 ${l.pose} 的图`);
  assert.ok(TALK_POSES.tudi.low.src, '赦了以后土地站着低头');
  // 听话人的身段也要落在真坐在对面的那一位身上
  for (const [path, lines] of talks) lines.forEach((l, i) => { if (l.ear) assert.ok(TALK_POSES[SPEAKERS[listenerOf(lines, i)]?.art]?.[l.ear], `${path} 第 ${i + 1} 句：听的人没有 ${l.ear} 的图`); });
});

test('身段跟着话走：认输、求情、交扇的话不配持剑站着的立绘', () => {
  const say = (text) => talks.flatMap(([, lines]) => lines).find((l) => l.text.startsWith(text));
  for (const [text, pose] of [['疼死我了', 'down'], ['罢了，罢了', 'hit'], ['大王，住手吧', 'home'], ['他要扇子，这回我肯借', 'home'], ['……连你也这样说', 'down'], ['“接他回来见你”', 'home'], ['猴哥，火不曾低', 'hit'], ['这是假的', 'low'], ['你回来就好。扇子在这里', 'give']]) assert.equal(say(text)?.pose, pose, text);
  // 旁白说到手上动作时，那个人也站在台面上；扇子交出去之后她手里就空了
  assert.deepEqual(say('她的手指仍扣着扇柄').figure, { who: 'luoshaHome', pose: 'give' });
  assert.deepEqual(say('罗刹女把真扇交到').figure, { who: 'luoshaHome' });
  for (const [path, lines] of talks) for (const l of lines) if (l.figure) assert.ok(!l.who && SPEAKERS[l.figure.who] && (!l.figure.pose || TALK_POSES[SPEAKERS[l.figure.who].art]?.[l.figure.pose]), path);
});

test('识破假八戒：旁白说破之前对面站的是八戒的脸，说到那一句当面变成牛魔王', () => {
  const lines = STORY.checkBajie, turn = lines.findIndex((l) => l.reveal);
  assert.ok(turn > 0);
  assert.equal(listenerOf(lines, 1), 'fakeBajie');
  for (const l of [lines[turn], STORY.giveBajie[0]]) { assert.equal(l.who, null); assert.deepEqual(l.reveal, ['fakeBajie', 'niumowang']); }
  assert.equal(listenerOf([...lines, { who: 'wukong', text: '' }], lines.length), 'niumowang');
  assert.equal(listenerOf(STORY.giveBajie, 2), 'niumowang');
});

test('先说后动：罢战与挥扇的话在人还在场时说，走后只剩悟空开口', () => {
  assert.equal(STORY.blowDare.at(-1).who, 'luosha');
  assert.deepEqual([STORY.niuCalled[0].who, STORY.niuCalled.at(-1).who], [null, 'niumowang']);
  for (const after of [STORY.blowAway, STORY.niuLeaves]) assert.ok(after.every((l) => l.who === 'wukong'));
});
