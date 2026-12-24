// 战役与战外规则回归：主线落账、成长、封妖令、探索、寻宝、存档往返。
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newCampaign, story, STAGES, mainQuest, portalLocked, npcPresent, followers, portalToward, levelCap, grantExp, expToNext,
  addPoint, recommendPoints, trainSkill, studySkill, recommendSkills, skillRank, equip, unequip, gearOf, buy, itemLabel, addPet, activePet,
  releasePet, battleParty, battleItems, battleSeed, battleSetup, settleBattle, bountyOpen, acceptBounty, winBounty, reportBounty, bountyQuest,
  explore, ledger, debts, unheard, heard, pendingScene, fireQuenched, cakeOpen, hairOwed, barksFor, npcLook, landmarkLook, pendingTeam, addLoot, TEAM,
} from '../js/rules/campaign.js';
import { createBattle, beginRound, resolveRound, alive, learnedSkills } from '../js/rules/battle.js';
import { GROWTH, ECONOMY, PARTY, EQUIPS, SHOPS } from '../js/data/combat.js';
import { createHunt, dig, atFork, settleSafe, goDeep, deepDone, finishDeep, view, HUNT } from '../js/rules/treasure.js';
import { FANS, ROOTS, createFanning, fansLeft, fansDone, press, release, step, rootHeat } from '../js/rules/fans.js';
import { LANDMARKS, SCENES, TUDI_PARDONED } from '../js/data/maps.js';
import { LEDGER } from '../js/data/story.js';

// 不经界面把主线走到指定阶段
function advance(c, to) {
  const steps = {
    ask: () => story.askedTudi(c),
    borrow1: () => { story.setApproach(c, 'calm'); story.blownAway(c); story.chooseTreasure(c, 'dingfengdan'); },
    borrow2: () => story.gotFan(c),
    tryfan: () => { story.setFanTrial(c, 'ember'); story.firemobsWon(c, false); },
    firemap: () => story.huntDone(c, { guide: 'wukong', items: { jinchuang: 1 }, relics: 1, potential: 1, skillPoint: 0, deepened: false, forced: false, clueUsed: false }),
    moyun: () => { story.yumianWon(c); story.chooseLoot(c, 'suozijia'); },
    niu: () => { story.niuLeft(c); story.gotTrueFan(c); },
    descend: () => { story.setFooled(c, false); story.finalWon(c); },
  };
  while (c.stage !== to) steps[c.stage]();
  return c;
}

test('主线九个阶段依次推进，决战前恰好升到六级，法术全部解锁', () => {
  const c = newCampaign(42);
  const seen = [c.stage];
  while (c.stage !== 'done') { advance(c, STAGES[STAGES.indexOf(c.stage) + 1]); seen.push(c.stage); }
  assert.deepEqual(seen, STAGES);
  assert.equal(c.levels.wukong, 6);
  assert.equal(c.storyLevel, 6);
  assert.equal(c.wins, 4);
  assert.deepEqual(learnedSkills(PARTY.wukong, 6), ['ruyibang', 'huoyan', 'hengsao', 'qitian', 'zhenhai', 'douzhan']);
  assert.equal(activePet(c).key, 'pixie');
  assert.equal(c.levels.pixie, 6);
  assert.equal(c.items.truefan, 3);
});

test('开局空手，问过土地才得丹药与捕妖绳；任务文案在目的地换成就地的说法', () => {
  const c = newCampaign(1);
  assert.deepEqual(c.items, {});
  assert.equal(mainQuest(c).npc, 'tudi');
  story.askedTudi(c);
  assert.deepEqual(c.items, { jinchuang: 2, falidan: 1, buyaosheng: 2 });
  assert.equal(mainQuest(c).scene, 'cuiyun');
  assert.notEqual(mainQuest(c, 'cuiyun').text, mainQuest(c, 'village').text);
});

test('左上那行目标：每一段都说得出找谁或去哪，至多十三个字；下山那一段不许提八戒', () => {
  const han = (t) => [...t.matchAll(/\p{Script=Han}/gu)].length, c = newCampaign(1);
  for (const stage of STAGES.filter((k) => k !== 'done')) {
    c.stage = stage;
    for (const here of [null, mainQuest(c).scene]) {
      const { text } = mainQuest(c, here);
      assert.ok(text && han(text) <= 13, `${stage}：${text}`);
      assert.match(text, /土地|罗刹女|扇|牛魔王/, `${stage}：看不出找谁、为什么`);
    }
  }
  c.stage = 'descend';
  assert.ok(!/八戒/.test(mainQuest(c).text + mainQuest(c, 'cuiyun').text), '路上那个是假的，写了等于叫人把扇子给他');
  c.flags.fooled = 'yes';
  assert.match(mainQuest(c, 'cuiyun').text, /牛魔王/);
});

test('没到时候的路走不通：火口要先借到扇，积雷山要先了结火口', () => {
  const c = newCampaign(1);
  assert.match(portalLocked(c, 'huokou'), /扇子/, '写在地名底下，要说得出还差哪一件');
  assert.match(portalLocked(c, 'jilei'), /火口/);
  assert.equal(portalLocked(c, 'cuiyun'), null);
  advance(c, 'tryfan');
  assert.equal(portalLocked(c, 'huokou'), null);
  assert.ok(portalLocked(c, 'jilei'));
  advance(c, 'moyun');
  assert.equal(portalLocked(c, 'jilei'), null);
  assert.equal(portalToward('cuiyun', 'jilei'), 'village');
  assert.equal(portalToward('village', 'jilei'), 'jilei');
});

test('谁在场：牛魔王在玉面公主败后才出洞；下山时真八戒不跟着，山道上站着另一个「八戒」', () => {
  const c = advance(newCampaign(1), 'moyun');
  assert.equal(npcPresent(c, 'jilei', 'yumian'), true);
  assert.equal(npcPresent(c, 'jilei', 'niumowang'), false);
  advance(c, 'niu');
  assert.equal(npcPresent(c, 'jilei', 'niumowang'), true);
  assert.deepEqual(followers(c), ['tang', 'bajie', 'sha']);
  advance(c, 'descend');
  assert.deepEqual(followers(c), []);
  assert.equal(npcPresent(c, 'cuiyun', 'fakeBajie'), true);
  assert.equal(npcPresent(c, 'cuiyun', 'luosha'), false);
});

test('成长：每级五点潜力一点修炼；加点可退；修炼与研习同受三重上限', () => {
  const c = advance(newCampaign(1), 'borrow2');
  assert.equal(c.points.wukong, GROWTH.pointsPerLevel);
  assert.equal(c.skillPoints.wukong, 1);
  assert.equal(pendingTeam(c), 18);
  assert.equal(addPoint(c, 'wukong', '攻'), true);
  assert.equal(addPoint(c, 'wukong', '攻', -1), true);
  assert.equal(addPoint(c, 'wukong', '攻', -1), false);
  assert.equal(recommendPoints(c, 'wukong'), 5);
  assert.equal(c.points.wukong, 0);
  assert.deepEqual(c.alloc.wukong, { 攻: 2, 速: 1, 体: 1, 灵: 1 });
  assert.equal(trainSkill(c, 'wukong', 'zhenhai'), false, '没学会的不能修');
  assert.equal(trainSkill(c, 'wukong', 'ruyibang'), true);
  assert.equal(trainSkill(c, 'wukong', 'ruyibang'), false, '点数用完');
  c.money = 2000;
  assert.equal(studySkill(c, 'wukong', 'ruyibang'), true);
  assert.equal(c.money, 2000 - ECONOMY.studyCost[3]);
  assert.equal(skillRank(c, 'wukong', 'ruyibang'), 3);
  assert.equal(studySkill(c, 'wukong', 'ruyibang'), false, '三重封顶');
  c.skillPoints.bajie = 3;
  assert.equal(recommendSkills(c, 'bajie'), 2, '只有一门法术，修到三重为止');
});

test('封妖令：借过一回扇才开；历练最多领先剧情一级；十环另赠二阶兵甲', () => {
  const c = advance(newCampaign(9), 'borrow1');
  assert.equal(bountyOpen(c), false);
  advance(c, 'borrow2');
  assert.equal(bountyOpen(c), true);
  assert.equal(bountyQuest(c).npc, 'tudi');
  const cap = levelCap(c);
  let equips = 0;
  for (let i = 0; i < 12; i += 1) {
    const demon = acceptBounty(c);
    assert.ok(demon, `第 ${i + 1} 环应能接下`);
    assert.equal(demon.scene, 'village');
    assert.equal(acceptBounty(c), null, '手上有令时不能再接');
    assert.equal(bountyQuest(c).npc, demon.id);
    for (const here of [null, demon.scene]) assert.ok(bountyQuest(c, here).text.includes(demon.name) && bountyQuest(c, here).text.length <= 14, bountyQuest(c, here).text);
    assert.match(bountyQuest(c).title, new RegExp(`${c.bounty.ring}/`), '还没打的不算进度');
    const out = winBounty(c);
    equips += out.reward.equips.length;
    if (i === 9) { assert.equal(out.roundDone, true); assert.ok(out.reward.equips.length >= 1); }
    assert.equal(c.bounty.state, 'report');
    assert.equal(reportBounty(c), true);
  }
  assert.equal(c.levels.wukong, cap);
  assert.equal(c.exp, expToNext(cap), '封顶后历练停在满条');
  assert.equal(c.bounty.round, 2);
  assert.ok(equips >= 1);
  advance(c, 'tryfan');
  assert.equal(acceptBounty(c).scene, 'huokou');
  assert.equal(c.levels.wukong, cap + 1, '剧情战照样再升一级');
});

test('装备与商店：钱不够买不成；专属装只有悟空能穿；换装时旧件回背囊', () => {
  const c = advance(newCampaign(1), 'borrow2');
  const sword = SHOPS.laozhe.goods[0];
  c.money = sword.price - 1;
  assert.equal(buy(c, sword), false);
  c.money = 1000;
  assert.equal(buy(c, sword), true);
  assert.equal(equip(c, 'bajie', 'jingtie'), true);
  assert.deepEqual(gearOf(c, 'bajie'), ['jingtie']);
  addLoot(c, { equips: ['bintie', 'suozijia'] });
  assert.equal(equip(c, 'bajie', 'suozijia'), false);
  assert.equal(equip(c, 'wukong', 'suozijia'), true);
  assert.equal(equip(c, 'bajie', 'bintie'), true);
  assert.equal(c.equipBag.jingtie, 1);
  assert.equal(unequip(c, 'bajie', 'weapon'), true);
  assert.deepEqual(gearOf(c, 'bajie'), []);
  const party = battleParty(c);
  assert.deepEqual(party.find((p) => p.key === 'wukong').equip, ['suozijia']);
  assert.ok(EQUIPS.suozijia.only);
});

test('假扇：识破之前背囊里只叫芭蕉扇；真扇只带进决战', () => {
  const c = advance(newCampaign(1), 'tryfan');
  assert.equal(c.items.fakefan, 1);
  assert.equal(itemLabel(c, 'fakefan').name, '芭蕉扇');
  assert.ok(!/假|伪/.test(itemLabel(c, 'fakefan').desc));
  const st = createBattle({ battleId: 'bounty_a', party: battleParty(c), items: battleItems(c, 'bounty_a'), seed: 3, enemyLevel: 2 });
  beginRound(st);
  resolveRound(st, { p0: { type: 'item', itemId: 'fakefan' } });
  settleBattle(c, st);
  assert.equal(c.flags.fakeFanKnown, true);
  assert.equal(itemLabel(c, 'fakefan').name, '假芭蕉扇');
  assert.equal(c.items.fakefan, 1, '剧情道具不因战斗增减');
  advance(c, 'descend');
  assert.equal(battleItems(c, 'bounty_a').truefan, undefined);
  assert.equal(battleItems(c, 'niumowang').truefan, 3);
});

test('战后落账：败北不扣药、换种子；得胜扣掉用过的药并带回收服的火妖', () => {
  const c = advance(newCampaign(5), 'tryfan');
  story.setFanTrial(c, 'ember');
  const seed1 = battleSeed(c, 'firemobs');
  const lost = createBattle({ battleId: 'firemobs', party: battleParty(c), items: battleItems(c, 'firemobs'), seed: seed1 });
  lost.items.jinchuang = 0; lost.over = true; lost.winner = 'enemy';
  settleBattle(c, lost);
  assert.equal(c.items.jinchuang, 3);
  assert.notEqual(battleSeed(c, 'firemobs'), seed1);
  const won = createBattle({ battleId: 'firemobs', party: battleParty(c), items: battleItems(c, 'firemobs'), seed: 2 });
  won.items.jinchuang = 1; won.caught = ['huobao']; won.over = true; won.winner = 'party'; won.formation = 'liuding';
  assert.deepEqual(settleBattle(c, won), ['huobao']);
  assert.equal(c.items.jinchuang, 1);
  assert.equal(c.formation, 'liuding');
  assert.equal(activePet(c).key, 'huobao');
  assert.equal(battleParty(c).length, 4);
  assert.deepEqual(battleSetup(c, 'firemobs'), { fanTrial: 'ember' });
});

test('火妖留放：放归则离队、装备退回，并换得残图外层的一次避险；封妖先收过火妖也不跳过留放', () => {
  const c = advance(newCampaign(1), 'tryfan');
  addPet(c, 'huobao');
  addLoot(c, { equips: ['jingtie'] });
  equip(c, 'huobao', 'jingtie');
  story.setFanTrial(c, 'full');
  // 队里已有封妖收来的火妖时，主线火兵战再次捕获：joined 为空，但本场 state.caught 仍含 huobao
  const won = createBattle({ battleId: 'firemobs', party: battleParty(c), items: battleItems(c, 'firemobs'), seed: 2 });
  won.caught = ['huobao']; won.over = true; won.winner = 'party';
  const joined = settleBattle(c, won);
  assert.deepEqual(joined, []);
  story.firemobsWon(c, won.caught.includes('huobao'));
  assert.equal(c.flags.dealPending, true);
  story.setDeal(c, 'release');
  assert.equal(c.pets.length, 0);
  assert.equal(c.equipBag.jingtie, 1);
  assert.equal(releasePet(c, 'huobao'), false);
  const hunt = createHunt(7, 'bajie', { clue: true });
  assert.equal(view(hunt).clueReady, true);
});

test('支路去处：每处只落账一次，换图或乱填都不算', () => {
  const c = newCampaign(1);
  assert.equal(Object.keys(LANDMARKS).length, 8);
  assert.equal(explore(c, 'cuiyun', 'village_well', 'jinchuang'), null);
  assert.equal(explore(c, 'village', 'village_well', 'nope'), null);
  assert.ok(explore(c, 'village', 'village_well', 'jinchuang'));
  assert.equal(c.items.jinchuang, 1);
  assert.equal(explore(c, 'village', 'village_well', 'falidan'), null);
  assert.ok(explore(c, 'jilei', 'jilei_camp', 'money'));
  assert.equal(c.money, 120);
});

test('火脉残图：同种子同地脉；收手得避火符，深入成功得大还丹与修炼，妖气满格只丢深处所得', () => {
  const a = createHunt(260, 'wukong'), b = createHunt(260, 'wukong');
  assert.deepEqual(a.tiles, b.tiles);
  assert.equal(view(a).tiles.every((t) => !t.open && t.kind === null), true, '未掘只露五行');

  const safe = createHunt(260, 'sha');
  let i = 0;
  while (!atFork(safe)) { dig(safe, i); i += 1; }
  assert.equal(safe.digs.outer, HUNT.outerDigs);
  const r1 = settleSafe(safe);
  assert.equal(r1.items.bihuofu, 1);
  assert.equal(r1.items.dahuandan, undefined);
  assert.equal(r1.skillPoint, 0);

  // 悟空探路：避开火眼金睛标出的两处妖穴。四十个种子里既要见到深探成功，也要见到被逼退
  let deepWins = 0, retreats = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const h = createHunt(seed, seed % 2 ? 'wukong' : 'bajie');
    for (let k = 0; k < 9 && !atFork(h); k += 1) dig(h, k);
    const kept = { ...h.carried };
    const keptRelics = h.carriedRelics;
    goDeep(h);
    const v = view(h);
    if (h.guide === 'wukong') assert.equal(v.tiles.filter((t) => t.marked).length, 2, '火眼金睛认出两处妖穴');
    else assert.equal(v.tiles.filter((t) => t.marked).length, 0);
    for (const t of v.tiles.filter((x) => !x.marked)) if (h.status === 'playing' && !deepDone(h)) dig(h, t.index);
    if (h.status === 'playing' && deepDone(h)) {
      const r = finishDeep(h);
      deepWins += 1;
      assert.equal(r.items.dahuandan, 1);
      assert.equal(r.items.bihuofu, undefined);
      assert.equal(r.skillPoint, 1);
      for (const k of Object.keys(kept)) assert.ok(r.items[k] >= kept[k]);
    } else if (h.result?.forced) {
      retreats += 1;
      assert.deepEqual(h.result.items, kept, '外层所得原样保住');
      assert.equal(h.result.relics, keptRelics);
      assert.equal(h.result.skillPoint, 0);
    }
  }
  assert.ok(deepWins >= 10, `深探成功 ${deepWins} 次`);
  assert.ok(retreats >= 1, `被逼退 ${retreats} 次`);
  // 沙僧只挡一次；外层永不逼退
  for (let seed = 1; seed <= 40; seed += 1) {
    const h = createHunt(seed, 'sha');
    for (let k = 0; k < 9 && !atFork(h); k += 1) dig(h, k);
    assert.equal(h.status, 'playing');
    assert.ok(h.threat <= 2);
  }
});

test('末页两本簿子：天上三行固定，庄上只写这一局做过的事、没了结的排前、至多五幅；存档经 JSON 往返不走样', () => {
  const c = newCampaign(77);
  c.money = 500;
  explore(c, 'village', 'village_fields', 'sheep');
  debts.cake(c, 'hair');
  advance(c, 'moyun');
  debts.guilt(c, 'pardon'); debts.hair(c, 'pay');
  advance(c, 'done');
  debts.roster(c, 'free');
  const book = ledger(c);
  assert.deepEqual(book.heaven, ['路阻火焰山四十七难', '求取芭蕉扇四十八难', '收缚魔王四十九难']);
  assert.deepEqual(book.village, ['pardon', 'son', 'free', 'sheep', 'hairPaid']);
  assert.ok(!/定风丹|避火锦|识破|残图/.test(Object.values(LEDGER.village).join('')), '不回读法宝、寻宝路线与识破假八戒');
  // 每一幅都有给读屏的整行，写在纸上的只有罗刹女那四个字；添过羊的那一幅说的是四只
  for (const k of [...book.village, 'press', 'leave', 'burnt', 'hair', 'hairTaken', 'hairShort', 'dealKeep', 'dealRelease']) assert.ok(LEDGER.village[k], k);
  assert.deepEqual(LEDGER.note, { son: '善财，未见。' });
  assert.match(LEDGER.village.sheep, /四只/);
  const copy = JSON.parse(JSON.stringify(c));
  assert.deepEqual(copy, c);
  assert.deepEqual(ledger(copy), book);
  assert.equal(TEAM.length, 3);

  // 处处图省事的一局：六笔没了结的账只画五幅
  const d = newCampaign(78);
  debts.cake(d, 'hair'); debts.guilt(d, 'press'); story.setFanTrial(d, 'full'); story.setDeal(d, 'keep'); debts.roster(d, 'leave');
  assert.deepEqual(ledger(d).village, ['press', 'son', 'leave', 'burnt', 'hair']);
});

test('求赦：赦了头衔与闲话都改，举棒只改口天火；选定后不能改，回应没演完读档还接得上', () => {
  for (const [pick, title] of [['pardon', TUDI_PARDONED], ['press', '火焰山土地']]) {
    const c = advance(newCampaign(3), 'firemap');
    assert.equal(c.flags.guilt, undefined, '进残图前先问，读档看标记');
    assert.ok(!/炉/.test(barksFor(c, 'tudi').join('')));
    assert.equal(debts.guilt(c, pick), true);
    assert.equal(debts.guilt(c, pick === 'pardon' ? 'press' : 'pardon'), false, '不重问');
    const saved = JSON.parse(JSON.stringify(c));
    assert.equal(saved.flags.guilt, pick);
    assert.equal(unheard(saved, 'guilt'), true, '回应还没演完');
    heard(saved, 'guilt');
    assert.equal(unheard(saved, 'guilt'), false);
    assert.equal(saved.flags.unheard, undefined);
    assert.equal(npcLook(c, 'huokou', 'tudi').title, title);
    assert.equal(npcLook(c, 'village', 'tudi').title, title);
    assert.equal(/天火/.test(barksFor(c, 'tudi').join('')), pick === 'press');
  }
});

test('铜钱：十两当场付清；毫毛要等假扇败露后再进庄子才现形，补钱有多少补多少', () => {
  const c = newCampaign(1);
  c.money = 9;
  assert.equal(cakeOpen(c), false);
  assert.equal(debts.cake(c, 'pay'), false, '钱不够买不成');
  c.money = 100;
  assert.equal(debts.cake(c, 'pay'), true);
  assert.equal(c.money, 90);
  assert.equal(hairOwed(advance(c, 'moyun')), false);

  const d = newCampaign(1);
  debts.cake(d, 'hair');
  assert.equal(d.money, 100, '当场没有代价');
  for (const s of STAGES.slice(1, 5)) { advance(d, s); assert.equal(hairOwed(d), false, `${s} 还没败露`); }
  advance(d, 'moyun');
  heard(d, 'cake');
  assert.equal(hairOwed(d), true);
  const e = JSON.parse(JSON.stringify(d));
  e.money = 15;
  debts.hair(e, 'pay');
  assert.equal(e.money, 0);
  assert.equal(hairOwed(e), true, '他的回话没听完，读档还会叫住');
  heard(e, 'hair');
  assert.equal(hairOwed(e), false);
  const f = JSON.parse(JSON.stringify(d));
  f.money = 3;
  debts.hair(f, 'pay');
  assert.equal(f.flags.hair, 'short', '不到糕价不算补上');
  assert.equal(f.money, 0);
  assert.ok(ledger(f).village.includes('hairShort'));
  // 从哪条路进庄子，他都迎在落脚处跟前
  for (const [x, y] of Object.values(SCENES.village.arrivals)) {
    d.world = { scene: 'village', x, y };
    const at = npcLook(d, 'village', 'gaoshao').at;
    assert.ok(Math.hypot(at[0] - x, at[1] - y) < 260, `从 (${x},${y}) 进庄，他在 ${at}`);
  }
  const home = npcLook(newCampaign(1), 'village', 'gaoshao').at;
  debts.hair(d, 'take'); heard(d, 'hair');
  assert.notDeepEqual(npcLook(d, 'village', 'gaoshao').at, home, '担子挪到了阴处');
});

test('供簿：不足六十两添不了羊也不落账；直扇火口后簿子焦角、改名、重新亮起，铁匠改口', () => {
  const c = newCampaign(1);
  c.money = 59;
  assert.equal(explore(c, 'village', 'village_fields', 'sheep'), null);
  assert.equal(c.explored.village_fields, undefined);
  assert.equal(c.money, 59);
  c.money = 60;
  assert.ok(explore(c, 'village', 'village_fields', 'sheep'));
  assert.equal(c.money, 0);
  assert.equal(c.explored.village_fields, 'sheep');
  story.setFanTrial(c, 'ember');
  assert.equal(landmarkLook(c, 'village', 'village_fields').done, true);
  story.setFanTrial(c, 'full');
  const look = landmarkLook(c, 'village', 'village_fields');
  assert.equal(look.done, false);
  assert.match(look.name, /焦角/);
  assert.match(barksFor(c, 'laozhe')[0], /东头两户/);
});

test('骗扇与收场演到一半退出：读档从那一段接着演；四十九扇没扇完不算重温', () => {
  const c = advance(newCampaign(1), 'niu');
  assert.equal(pendingScene(c), null);
  advance(c, 'descend');
  assert.equal(pendingScene(c), 'trick');
  assert.equal(c.flags.vow, undefined);
  debts.vow(c, 'promise');
  assert.equal(pendingScene(c), 'trick', '回话之后还有交扇一段');
  heard(c, 'vow'); story.trickDone(c);
  assert.equal(pendingScene(c), null);
  advance(c, 'done');
  assert.equal(pendingScene(c), 'aftermath');
  assert.equal(fireQuenched(c), false);
  debts.roster(c, 'leave'); heard(c, 'roster'); story.aftermathDone(c);
  assert.equal(pendingScene(c), null);
  assert.equal(fireQuenched(c), false, '扇到一半退出，再来还得亲手扇');
  story.quenched(c);
  assert.equal(fireQuenched(c), true);
});

test('败给牛魔王再回来：路上站的是牛魔王本人，任务改叫再战；旧存档里的封妖令按现名显示', () => {
  const c = advance(newCampaign(1), 'descend');
  assert.equal(npcLook(c, 'cuiyun', 'fakeBajie').name, undefined);
  assert.match(mainQuest(c, 'cuiyun').text, /带真扇下山/);
  story.setFooled(c, false);
  assert.equal(npcLook(c, 'cuiyun', 'fakeBajie').name, '牛魔王');
  assert.match(mainQuest(c, 'cuiyun').text, /再战牛魔王/);
  const o = advance(newCampaign(1), 'tryfan');
  acceptBounty(o);
  o.bounty.demon.name = '炉砖火妖';
  assert.ok(!/炉砖/.test(bountyQuest(o).text));
});

test('旧存档没有新标记：不补问、不补演、不编造账目，也不因缺标记报错', () => {
  const c = advance(newCampaign(5), 'done');
  c.flags = { approach: 'calm', fanTrial: 'ember', fooled: 'no', loot: 'suozijia', fakeFanKnown: true };
  c.explored = { village_fields: 'look', huokou_bricks: 'look' };
  assert.equal(pendingScene(c), null);
  assert.equal(fireQuenched(c), true);
  assert.equal(hairOwed(c), false);
  assert.deepEqual(ledger(c).village, ['son']);
  assert.equal(npcLook(c, 'village', 'tudi').title, '火焰山土地');
  const look = landmarkLook(c, 'village', 'village_fields');
  assert.equal(look.done, true);
  assert.equal(look.name, '求扇供簿');
});

test('连扇四十九扇：按住约十八秒扇完，每七扇熄一处火根，越扇越慢；一下一下按同样算数', () => {
  assert.equal(ROOTS, 7);
  const f = createFanning();
  assert.equal(step(f, 0), null, '不按不扇');
  press(f);
  const beats = [], outs = [];
  let now = 0;
  for (; now < 60000 && !fansDone(f); now += 16) {
    const e = step(f, now);
    if (!e) continue;
    beats.push(e.beat);
    if (e.out) { outs.push(e.n); assert.equal(rootHeat(f, e.root), 0); if (e.root < 6) assert.equal(rootHeat(f, e.root + 1), 1); }
  }
  assert.equal(beats.length, FANS.total);
  assert.deepEqual(outs, [7, 14, 21, 28, 35, 42, 49]);
  assert.ok(beats.every((b, i) => i === 0 || b >= beats[i - 1]) && beats.at(-1) > beats[0] * 2, '间隔只增不减');
  assert.ok(now >= 15000 && now <= 20000, `按住用时 ${now} 毫秒`);
  assert.equal(step(f, now + 9999), null, '扇完即止');

  const g = createFanning();
  press(g); release(g);
  assert.equal(step(g, 0).n, 1);
  press(g); release(g); press(g); release(g);
  assert.equal(step(g, 50), null, '收势里先记着');
  assert.equal(step(g, 300).n, 2);
  assert.equal(step(g, 900), null, '收势里连点只补一扇');
  assert.equal(fansLeft(g), 47);
});

test('五场剧情战按规则实打：对症指令能一路打到决战', () => {
  const c = newCampaign(42);
  advance(c, 'borrow1');
  const fightOnce = (id) => {
    const st = createBattle({ battleId: id, party: battleParty(c), formation: c.formation, items: battleItems(c, id), seed: battleSeed(c, id), treasure: c.treasure, setup: battleSetup(c, id) });
    for (let n = 0; n < 40 && !st.over; n += 1) {
      beginRound(st);
      if (st.over) break;
      const cmds = {};
      for (const u of alive(st, 'party')) cmds[u.id] = { type: 'auto' };
      resolveRound(st, cmds);
    }
    return st;
  };
  story.setApproach(c, 'rush');
  const first = fightOnce('luosha1');
  assert.equal(first.winner, 'story');
  assert.ok(first.units.find((u) => u.key === 'wukong').buffs !== undefined);
});

test('灵吉授宝的底景是小须弥山专图，不借任何一场战斗的背景', async () => {
  const { BATTLES } = await import('../js/data/combat.js');
  const { bgArt } = await import('../js/data/art.js');
  const [, key] = readFileSync(new URL('../js/game/gate.js', import.meta.url), 'utf8').match(/const openXumi = [\s\S]*?openAct\(host, '(\w+)'/);
  assert.equal(key, 'xumi');
  assert.ok(existsSync(new URL(`../${bgArt(key)}`, import.meta.url)), '底图文件要在');
  assert.ok(!Object.values(BATTLES).some((b) => b.bg === key), `小须弥山不能和战斗共用 ${key}`);
});

test('二借交扇：变没变虫，罗刹女说的都是同一段，不提入腹；伏笔只在她最后那一句', async () => {
  const { STORY } = await import('../js/data/story.js');
  const text = STORY.gotFan.map((l) => l.text).join('');
  assert.ok(!/出来|肚|腹|疼|虫/.test(text), text);
  assert.ok(STORY.gotFan.every((l) => l.who === 'luosha'));
  assert.match(STORY.gotFan[0].text, /马上送还/);
  assert.match(STORY.gotFan.at(-1).text, /合不合你的心意/);
  assert.ok(!/假/.test(text));
});
