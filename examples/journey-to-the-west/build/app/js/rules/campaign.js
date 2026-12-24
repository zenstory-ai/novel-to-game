// 战役状态与战斗之外的规则：主线阶段、成长、银两、封妖令、探索落账。纯逻辑，Node 可测。

import { PARTY, GROWTH, POINT_GAINS, SKILLS, EQUIPS, ITEMS, ECONOMY, TREASURES, BATTLES } from '../data/combat.js';
import { SCENES, LANDMARKS, BARKS, BARKS_AFTER, TUDI_PARDONED } from '../data/maps.js';
import { LEDGER } from '../data/story.js';
import { learnedSkills } from './battle.js';
import { createRNG, chance } from '../core/rng.js';

export const SAVE_VERSION = 1;
export const STAGES = ['ask', 'borrow1', 'borrow2', 'tryfan', 'firemap', 'moyun', 'niu', 'descend', 'done'];
export const TEAM = ['wukong', 'bajie', 'sha'];
const stageIndex = (c) => STAGES.indexOf(c.stage);
export const reached = (c, stage) => stageIndex(c) >= STAGES.indexOf(stage);

export function newCampaign(seed) {
  return {
    version: SAVE_VERSION, seed: seed >>> 0, stage: 'ask', flags: {},
    levels: { wukong: 1, bajie: 1, sha: 1 }, storyLevel: 1, exp: 0, money: 100,
    alloc: {}, skillLevels: {}, points: {}, skillPoints: {},
    gear: {}, equipBag: {}, treasure: null, pets: [], formation: 'tiangang',
    items: {},
    bounty: { round: 1, ring: 0, state: 'idle', demon: null, total: 0 },
    explored: {}, hunt: null, wins: 0, attempts: {},
    world: { scene: 'village', x: null, y: null },
  };
}

// ---------- 主线 ----------
// text 是左上那行目标，至多十三个字：找谁、为了什么；here 是人已经在那张图上时换的说法。下山迎面来的八戒是假的，这里不提他
const QUESTS = {
  ask: { title: '问路土地', text: '找土地，问过山的路', scene: 'village', npc: 'tudi' },
  borrow1: { title: '一借芭蕉扇', text: '去翠云山，向罗刹女借扇', here: '到芭蕉洞，向罗刹女借扇', scene: 'cuiyun', npc: 'luosha' },
  borrow2: { title: '二借芭蕉扇', text: '再上翠云山，把扇子借到手', here: '到芭蕉洞，再会罗刹女', scene: 'cuiyun', npc: 'luosha' },
  tryfan: { title: '火焰山试扇', text: '去火口，把山火扇灭', here: '到火口边，把山火扇灭', scene: 'huokou', npc: 'tudi' },
  firemap: { title: '火脉残图', text: '去火口找土地，看残图', here: '找土地，看火脉残图', scene: 'huokou', npc: 'tudi' },
  moyun: { title: '上积雷山', text: '去积雷山，找牛魔王要真扇', here: '到摩云洞，找牛魔王要真扇', scene: 'jilei', npc: 'yumian' },
  niu: { title: '与老牛算账', text: '回积雷山，会牛魔王', here: '摩云洞前，会牛魔王', scene: 'jilei', npc: 'niumowang' },
  descend: { title: '携扇下山', text: '带真扇下山，回火焰山', scene: 'cuiyun', npc: 'fakeBajie' },
  done: { title: '火息路开', text: '火灭雨落，继续西行', scene: 'village', npc: null },
};

// 假八戒已经揭穿、交过手：路上等着的是牛魔王本人
export const bullUnmasked = (c) => c.stage === 'descend' && !!c.flags.fooled;
const REMATCH = { ...QUESTS.descend, title: '再战牛魔王', text: '山道前，再战牛魔王' };

export function mainQuest(c, hereScene = null) {
  const q = bullUnmasked(c) ? REMATCH : QUESTS[c.stage];
  return { ...q, text: hereScene === q.scene && q.here ? q.here : q.text };
}

// 过不去的，给还差哪一件：写在那处地名底下
export function portalLocked(c, to) {
  if (to === 'huokou' && !reached(c, 'tryfan')) return '先借到扇子';
  if (to === 'jilei' && !reached(c, 'moyun')) return '先办完火口的事';
  return null;
}

export function npcPresent(c, sceneId, id) {
  if (sceneId === 'cuiyun' && id === 'luosha') return c.stage !== 'descend' && c.stage !== 'done';
  if (sceneId === 'cuiyun' && id === 'fakeBajie') return c.stage === 'descend';
  if (sceneId === 'huokou' && id === 'tudi') return reached(c, 'tryfan');
  if (sceneId === 'jilei' && id === 'yumian') return c.stage === 'moyun';
  if (sceneId === 'jilei' && id === 'niumowang') return c.stage === 'niu';
  // 把门的两名妖将在摩云洞前一战已被打退；会牛魔王时随他出洞的是另一名（在战斗里登场）
  if (sceneId === 'jilei' && id.startsWith('guard')) return c.stage === 'moyun';
  return true;
}

// 下山遇「八戒」时，真八戒留在师父身边
export const followers = (c) => (c.stage === 'descend' ? [] : ['tang', 'bajie', 'sha']);

// 去另一张图该走哪个传送阵：村子是枢纽
export function portalToward(from, to) {
  if (from === to) return null;
  const portals = SCENES[from].portals;
  return portals[to] ? to : 'village';
}

// ---------- 成长 ----------
export const expToNext = (level) => ECONOMY.expBase * level;
export const levelCap = (c) => c.storyLevel + 1;
const members = (c) => [...TEAM, ...c.pets.map((p) => p.key)];

function levelUp(c, keys) {
  const ups = {};
  for (const key of keys) {
    const def = PARTY[key];
    const before = c.levels[key] ?? 1;
    c.levels[key] = before + 1;
    c.points[key] = (c.points[key] ?? 0) + GROWTH.pointsPerLevel;
    c.skillPoints[key] = (c.skillPoints[key] ?? 0) + GROWTH.skillPointsPerLevel;
    const had = learnedSkills(def, before);
    ups[key] = { level: before + 1, newSkills: learnedSkills(def, before + 1).filter((s) => !had.includes(s)) };
  }
  return ups;
}

// 剧情战：全队升一级，封妖的等级上限随之放开
export function storyLevelUp(c) {
  c.storyLevel += 1;
  c.money += ECONOMY.storyMoney;
  return levelUp(c, members(c));
}

// 封妖历练：满条升级，但不超过剧情等级 +1
export function grantExp(c, amount) {
  const ups = {};
  c.exp += Math.max(0, Math.round(amount));
  for (;;) {
    const lv = c.levels.wukong;
    const need = expToNext(lv);
    if (lv >= levelCap(c)) { c.exp = Math.min(c.exp, need); return { ups, capped: true }; }
    if (c.exp < need) return { ups, capped: false };
    c.exp -= need;
    Object.assign(ups, levelUp(c, members(c).filter((k) => (c.levels[k] ?? 1) < levelCap(c))));
  }
}

export const pendingGrowth = (c, key) => (c.points[key] ?? 0) + (c.skillPoints[key] ?? 0);
export const pendingTeam = (c) => TEAM.reduce((n, k) => n + pendingGrowth(c, k), 0);
export const pendingPets = (c) => c.pets.reduce((n, p) => n + pendingGrowth(c, p.key), 0);

export function addPoint(c, key, stat, delta = 1) {
  const cur = c.alloc[key]?.[stat] ?? 0;
  if (!POINT_GAINS[stat]) return false;
  if (delta > 0 && ((c.points[key] ?? 0) <= 0 || cur >= GROWTH.statCap)) return false;
  if (delta < 0 && cur <= 0) return false;
  c.alloc[key] = { ...c.alloc[key], [stat]: cur + delta };
  c.points[key] = (c.points[key] ?? 0) - delta;
  return true;
}

export function recommendPoints(c, key) {
  const weights = Object.entries(PARTY[key].recommend ?? { 攻: 1 }).sort((a, b) => b[1] - a[1]);
  const total = weights.reduce((n, [, w]) => n + w, 0);
  let used = 0;
  for (let guard = 0; (c.points[key] ?? 0) > 0 && guard < 200; guard += 1) {
    // 每次补给「离目标比例差得最多」的那一项，结果确定
    const spent = weights.reduce((n, [s]) => n + (c.alloc[key]?.[s] ?? 0), 0) + 1;
    const [stat] = weights.reduce((best, w) => {
      const gap = (w[1] / total) * spent - (c.alloc[key]?.[w[0]] ?? 0);
      return gap > best[2] ? [w[0], w[1], gap] : best;
    }, [weights[0][0], weights[0][1], -Infinity]);
    if (!addPoint(c, key, stat)) break;
    used += 1;
  }
  return used;
}

export const skillRank = (c, key, skillId) => c.skillLevels[key]?.[skillId] ?? 1;

function raiseSkill(c, key, skillId) {
  if (!learnedSkills(PARTY[key], c.levels[key] ?? 1).includes(skillId)) return false;
  const cur = skillRank(c, key, skillId);
  if (cur >= GROWTH.skillRankCap) return false;
  c.skillLevels[key] = { ...c.skillLevels[key], [skillId]: cur + 1 };
  return true;
}

export function trainSkill(c, key, skillId) {
  if ((c.skillPoints[key] ?? 0) <= 0 || !raiseSkill(c, key, skillId)) return false;
  c.skillPoints[key] -= 1;
  return true;
}

export const studyCost = (rank) => ECONOMY.studyCost[rank + 1] ?? null;
export function studySkill(c, key, skillId) {
  const cost = studyCost(skillRank(c, key, skillId));
  if (cost == null || c.money < cost || !raiseSkill(c, key, skillId)) return false;
  c.money -= cost;
  return true;
}

export function recommendSkills(c, key) {
  const def = PARTY[key];
  const prefer = (def.recommend?.灵 ?? 0) > (def.recommend?.攻 ?? 0) ? 'mag' : 'phy';
  const score = (id) => (SKILLS[id].kind === prefer ? 1000 : 0) + (SKILLS[id].mul ?? 0) * 100 + (SKILLS[id].heal ?? 0) * 50;
  let used = 0;
  while ((c.skillPoints[key] ?? 0) > 0) {
    const pool = learnedSkills(def, c.levels[key] ?? 1).filter((id) => skillRank(c, key, id) < GROWTH.skillRankCap);
    if (!pool.length) break;
    pool.sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1));
    if (!trainSkill(c, key, pool[0])) break;
    used += 1;
  }
  return used;
}

// ---------- 物品、装备、商店 ----------
export function addLoot(c, { money = 0, items = {}, equips = [] } = {}) {
  c.money += money;
  for (const [k, n] of Object.entries(items)) c.items[k] = (c.items[k] ?? 0) + n;
  for (const k of equips) c.equipBag[k] = (c.equipBag[k] ?? 0) + 1;
}

export function buy(c, good) {
  if (c.money < good.price) return false;
  c.money -= good.price;
  addLoot(c, good.item ? { items: { [good.item]: 1 } } : { equips: [good.equip] });
  return true;
}

export const gearOf = (c, key) => [c.gear[key]?.weapon, c.gear[key]?.armor].filter(Boolean);

export function equip(c, key, equipKey) {
  const eq = EQUIPS[equipKey];
  if (!eq || !(c.equipBag[equipKey] > 0) || (eq.only && eq.only !== key)) return false;
  const old = c.gear[key]?.[eq.slot];
  c.equipBag[equipKey] -= 1;
  if (old) c.equipBag[old] = (c.equipBag[old] ?? 0) + 1;
  c.gear[key] = { ...c.gear[key], [eq.slot]: equipKey };
  return true;
}

export function unequip(c, key, slot) {
  const old = c.gear[key]?.[slot];
  if (!old) return false;
  c.equipBag[old] = (c.equipBag[old] ?? 0) + 1;
  c.gear[key] = { ...c.gear[key], [slot]: null };
  return true;
}

// 道具在界面上的名字：假扇没被识破前只叫「芭蕉扇」
// spare：手里已经有了，再捆来也不添什么
export function itemLabel(c, key) {
  const item = ITEMS[key];
  if (item.type === 'catch') return { name: item.name, desc: item.desc, spare: c.pets.some((p) => p.key === 'huobao') };
  if (key === 'fakefan' && c.flags.fakeFanKnown) return { name: item.knownName, desc: item.knownDesc };
  return { name: item.name, desc: item.desc };
}

// ---------- 召唤兽 ----------
export const activePet = (c) => c.pets.find((p) => p.active) ?? null;

export function addPet(c, key, { activate = false } = {}) {
  if (c.pets.some((p) => p.key === key)) return false;
  c.levels[key] = Math.max(1, c.levels.wukong - (key === 'pixie' ? 0 : 1));
  c.pets.push({ key, active: false });
  if (activate || c.pets.length === 1) setActivePet(c, key);
  return true;
}

export function setActivePet(c, key) {
  for (const p of c.pets) p.active = p.key === key;
}

export function releasePet(c, key) {
  const i = c.pets.findIndex((p) => p.key === key);
  if (i < 0) return false;
  for (const slot of ['weapon', 'armor']) unequip(c, key, slot);
  const wasActive = c.pets[i].active;
  c.pets.splice(i, 1);
  if (wasActive && c.pets[0]) c.pets[0].active = true;
  return true;
}

// ---------- 进战斗 ----------
export function battleParty(c) {
  const keys = [...TEAM];
  const pet = activePet(c);
  if (pet) keys.push(pet.key);
  return keys.map((key) => ({ key, level: c.levels[key] ?? 1, alloc: c.alloc[key], equip: gearOf(c, key), skillLevels: c.skillLevels[key] }));
}

export function battleItems(c, battleId) {
  const items = { ...c.items };
  delete items.truefan;
  if (BATTLES[battleId].boss) items.truefan = 3;
  return items;
}

export function battleSeed(c, battleId, salt = 0) {
  const n = c.attempts[battleId] ?? 0;
  let h = c.seed ^ (salt * 2654435761);
  for (const ch of battleId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h + n * 7919) >>> 0;
}

// 战后把用掉的消耗品记回行囊；芭蕉扇由剧情管，不在这里增减
export function settleBattle(c, state) {
  c.attempts[state.battleId] = (c.attempts[state.battleId] ?? 0) + 1;
  if (state.fakeFanUsed) c.flags.fakeFanKnown = true;
  if (state.winner === 'enemy') return [];
  for (const [k, n] of Object.entries(state.items)) {
    if (k === 'fakefan' || k === 'truefan') continue;
    c.items[k] = n;
  }
  c.formation = state.formation;
  const joined = [];
  if (state.winner === 'party') for (const key of state.caught) if (addPet(c, key)) joined.push(key);
  return joined;
}

// ---------- 封妖令 ----------
export const bountyOpen = (c) => reached(c, 'borrow2') && c.stage !== 'done';
const bountyScene = (c) => (reached(c, 'tryfan') ? 'huokou' : 'village');

// 妖名按强弱现查，不读存档里写下的旧名
export const demonName = (demon) => (demon.strong ? '火炎小校' : '砖缝火妖');

export function acceptBounty(c) {
  const b = c.bounty;
  if (!bountyOpen(c) || b.state !== 'idle') return null;
  const sceneId = bountyScene(c);
  const rng = createRNG((c.seed + 7000 + b.round * 97 + b.ring * 13 + b.total * 31) >>> 0);
  const spots = SCENES[sceneId].demonSpawns;
  const [x, y] = spots[Math.floor(rng() * spots.length)];
  const strong = b.ring % 3 === 2;
  b.demon = {
    id: `demon-${b.total}`, scene: sceneId, x, y, strong,
    battle: strong ? 'bounty_b' : 'bounty_a', art: strong ? 'mob_fire2' : 'mob_fire1', name: demonName({ strong }),
    seed: Math.floor(rng() * 1e9),
  };
  b.state = 'hunt';
  return b.demon;
}

export function bountyReward(c) {
  const b = c.bounty;
  const rng = createRNG(b.demon.seed);
  const ring = b.ring + 1;
  const reward = { exp: Math.round(expToNext(c.levels.wukong) * ECONOMY.bountyExpPct), money: ECONOMY.bountyMoney[0] + ECONOMY.bountyMoney[1] * ring, items: {}, equips: [] };
  for (const drop of ECONOMY.bountyDrops) {
    if (!chance(rng, drop.p)) continue;
    if (drop.item) reward.items[drop.item] = (reward.items[drop.item] ?? 0) + 1; else reward.equips.push(drop.equip);
  }
  if (ring >= ECONOMY.bountyRing && !reward.equips.length) reward.equips.push(b.round % 2 ? 'bintie' : 'xipijia');
  return reward;
}

// 打赢明雷：当场落账，等回报土地再领下一环
export function winBounty(c) {
  const b = c.bounty;
  if (b.state !== 'hunt') return null;
  const reward = bountyReward(c);
  const { ups, capped } = grantExp(c, reward.exp);
  addLoot(c, reward);
  b.ring += 1; b.total += 1; b.demon = null; b.state = 'report';
  const roundDone = b.ring >= ECONOMY.bountyRing;
  if (roundDone) { b.ring = 0; b.round += 1; }
  return { reward, ups, capped, roundDone };
}

export function reportBounty(c) {
  if (c.bounty.state !== 'report') return false;
  c.bounty.state = 'idle';
  return true;
}

export function bountyQuest(c, hereScene = null) {
  if (!bountyOpen(c)) return null;
  const b = c.bounty;
  const count = `${b.ring}/${ECONOMY.bountyRing}`; // 已降伏几处，手上这处还没打不算
  if (b.state === 'hunt') return { title: `封妖 ${count}`, text: hereScene === b.demon.scene ? `除${demonName(b.demon)}，就在这里` : `去${SCENES[b.demon.scene].name}，除${demonName(b.demon)}`, scene: b.demon.scene, npc: b.demon.id };
  if (b.state === 'report') return { title: '封妖 · 复命', text: '回土地庙复命', scene: bountyScene(c), npc: 'tudi' };
  return { title: '封妖令', text: '找土地，领封妖令', scene: bountyScene(c), npc: 'tudi' };
}

// ---------- 支路探索 ----------
export function explore(c, sceneId, id, choiceKey) {
  const def = LANDMARKS[id];
  if (!def || def.scene !== sceneId || c.explored[id]) return null;
  const choice = def.options.find((o) => o.key === choiceKey);
  if (!choice || c.money < (choice.cost ?? 0)) return null;
  c.money -= choice.cost ?? 0;
  c.explored[id] = choiceKey;
  addLoot(c, choice.reward);
  return choice;
}

// ---------- 主线各节点的落账 ----------
export const story = {
  // 问过土地：得他相赠的丹药与捕妖绳
  askedTudi(c) {
    if (c.stage !== 'ask') return;
    addLoot(c, { items: { jinchuang: 2, falidan: 1, buyaosheng: 2 } });
    c.stage = 'borrow1';
  },
  setApproach(c, key) { c.flags.approach = key; },
  // 一借被吹飞：虽未取胜也有所得，随后灵吉授宝
  blownAway(c) { return storyLevelUp(c); },
  chooseTreasure(c, key) {
    if (!TREASURES[key]) return false;
    c.treasure = key;
    if (c.stage === 'borrow1') c.stage = 'borrow2';
    return true;
  },
  // 二借得手：拿到的其实是假扇
  gotFan(c) {
    const ups = storyLevelUp(c);
    c.wins += 1;
    addLoot(c, { items: { fakefan: 1, jinchuang: 1 } });
    c.stage = 'tryfan';
    return ups;
  },
  setFanTrial(c, key) { c.flags.fanTrial = key; delete c.items.fakefan; c.flags.fakeFanKnown = true; },
  firemobsWon(c, caughtNow) {
    const ups = storyLevelUp(c);
    c.wins += 1;
    delete c.items.fakefan;
    if (caughtNow) c.flags.dealPending = true;
    c.stage = 'firemap';
    return ups;
  },
  setDeal(c, key) {
    c.flags.deal = key;
    delete c.flags.dealPending;
    if (key === 'release') releasePet(c, 'huobao');
  },
  huntDone(c, result) {
    addLoot(c, { items: result.items });
    c.points[result.guide] = (c.points[result.guide] ?? 0) + result.potential;
    c.skillPoints[result.guide] = (c.skillPoints[result.guide] ?? 0) + result.skillPoint;
    c.hunt = { guide: result.guide, deepened: result.deepened, forced: result.forced, clueUsed: result.clueUsed, relics: result.relics };
    c.stage = 'moyun';
  },
  yumianWon(c) { c.wins += 1; return storyLevelUp(c); },
  chooseLoot(c, key) {
    if (c.flags.loot || !EQUIPS[key]) return false;
    c.flags.loot = key;
    addLoot(c, { equips: [key] });
    equip(c, 'wukong', key);
    c.stage = 'niu';
    return true;
  },
  niuLeft(c) { return storyLevelUp(c); },
  // 碧波潭盗兽、变牛魔王骗得真扇。骗扇那段话还没说完，先记着
  gotTrueFan(c) {
    addPet(c, 'pixie', { activate: true });
    c.levels.pixie = Math.max(c.levels.pixie ?? 1, c.levels.wukong);
    c.items.truefan = 3;
    c.flags.trickPending = true;
    c.stage = 'descend';
  },
  setFooled(c, fooled) { c.flags.fooled = fooled ? 'yes' : 'no'; },
  trickDone(c) { delete c.flags.trickPending; },
  finalWon(c) { c.wins += 1; c.stage = 'done'; c.flags.rosterPending = true; c.flags.fansPending = true; },
  aftermathDone(c) { delete c.flags.rosterPending; },
  quenched(c) { delete c.flags.fansPending; },
};

// 带进战斗的剧情开场效果
export function battleSetup(c, battleId) {
  const setup = {};
  if (battleId === 'luosha1' && c.flags.approach) setup.approach = c.flags.approach;
  if (battleId === 'firemobs' && c.flags.fanTrial) setup.fanTrial = c.flags.fanTrial;
  if (battleId === 'niumowang' && c.flags.fooled) setup.fooled = c.flags.fooled;
  return setup;
}

// ---------- 谁付的账 ----------
// 抉择选定即存档（读档不重问），回应没演完先记在 unheard 里（读档接着演），演完销掉。旧存档没有这些标记，一律当作没发生
function settle(c, key, value) {
  if (c.flags[key]) return false;
  c.flags[key] = value;
  c.flags.unheard = { ...c.flags.unheard, [key]: true };
  return true;
}
export const unheard = (c, key) => !!c.flags.unheard?.[key];
export function heard(c, key) {
  if (!c.flags.unheard) return;
  delete c.flags.unheard[key];
  if (!Object.keys(c.flags.unheard).length) delete c.flags.unheard;
}

export const CAKE_PRICE = 10;
export const HAIR_PRICE = 20;
export const debts = {
  // 守炉人求赦：pardon 他说出火的来历，press 他改口天火
  guilt: (c, key) => settle(c, 'guilt', key),
  cake(c, key) {
    if (key === 'pay' && c.money < CAKE_PRICE) return false;
    if (!settle(c, 'cake', key)) return false;
    if (key === 'pay') c.money -= CAKE_PRICE;
    return true;
  },
  // 补钱时手头不足二十两，有多少补多少；连糕价都不够，记作没补足
  hair(c, key) {
    const paid = Math.min(HAIR_PRICE, c.money);
    if (!settle(c, 'hair', key === 'pay' && paid < CAKE_PRICE ? 'short' : key)) return false;
    if (key === 'pay') c.money -= paid;
    return true;
  },
  vow: (c, key) => settle(c, 'vow', key),
  roster: (c, key) => settle(c, 'roster', key),
};

// 首次找卖糕少年先买糕；连十两都没有就先不问，等有钱再说
export const cakeOpen = (c) => !c.flags.cake && c.money >= CAKE_PRICE;
// 假扇败露之后再进庄子，毫毛变的铜钱也现了形
export const hairOwed = (c) => (c.flags.cake === 'hair' && reached(c, 'moyun') && c.stage !== 'done' && !c.flags.hair && c.money > 0) || unheard(c, 'hair');
export const shedsBurnt = (c) => c.flags.fanTrial === 'full';

// 败北时的提点照这一场实际打成什么样来写：真扇没扇完才提扇子，扇完了还输就说别的；没见过白牛，不提克它的五行
// 纸卡上那一行：只说眼下最要紧的一件
export function retryLine(state) {
  const left = 3 - (state.fanStage ?? 0);
  if (state.battleId === 'niumowang' && left > 0) return `真扇还有${['', '一', '两', '三'][left]}扇没扇，在道具里。`;
  return state.def.retryHint ?? '血少的人先防御，或者吃药。';
}
export function retryTip(state) {
  if (state.battleId !== 'niumowang') return state.def.retryHint ?? '换个打法再来：看清五行，血少的人先防御或吃药。';
  const bull = state.units.some((u) => u.side === 'enemy' && u.key === 'whitebull'), left = 3 - state.fanStage;
  return [
    state.def.retryHint,
    left > 0 && `真扇还有${['', '一', '两', '三'][left]}扇没扇，在【道具】里。`,
    left <= 0 && '三扇已尽：落雨那几回合敌人受伤最重，重手留到那时。',
    bull && '木克白牛。',
  ].filter(Boolean).join('');
}

// 读档时有一段戏演到一半：骗扇（真扇已到手、话还没回）与决战后的收场
export function pendingScene(c) {
  if (c.flags.trickPending) return 'trick';
  if (c.stage === 'done' && c.flags.rosterPending) return 'aftermath';
  return null;
}
// 四十九扇亲手扇完过，重温时才可跳过。旧存档看过老结局，也可跳
export const fireQuenched = (c) => !c.flags.fansPending;

export function barksFor(c, id) {
  const base = BARKS[id] ?? [];
  if (id === 'tudi' && c.flags.guilt) return [...BARKS_AFTER[c.flags.guilt], ...base.slice(1)];
  if (id === 'laozhe' && shedsBurnt(c)) return [...BARKS_AFTER.burnt, ...base];
  return base;
}
export function npcLook(c, sceneId, id) {
  const n = SCENES[sceneId].npcs[id];
  if (id === 'tudi' && c.flags.guilt === 'pardon') return { title: TUDI_PARDONED, at: n.at };
  // 他找上门来：迎在这回进庄子的落脚处跟前，从哪条路来都看得见。庄南进来时镜头贴着图底，站到前头去才不被抉择卡挡住
  if (id === 'gaoshao' && hairOwed(c) && c.world.scene === sceneId && c.world.x != null) return { title: n.title, at: c.world.y > 1200 ? [c.world.x - 60, c.world.y - 230] : [c.world.x - 125, c.world.y + 80] };
  if (id === 'gaoshao' && c.flags.hair === 'take') return { title: n.title, at: n.shade };
  if (id === 'fakeBajie' && bullUnmasked(c)) { const bull = SCENES.jilei.npcs.niumowang; return { title: bull.title, at: n.at, art: bull.art, name: bull.name, h: bull.h }; }
  return { title: n.title, at: n.at };
}
// 支路去处此刻的样子：供簿会添羊、会焦角；焦了而还没翻过，光点重新亮起
export function landmarkLook(c, sceneId, id) {
  const def = LANDMARKS[id];
  const picked = c.explored[id];
  const burnt = !!def.burntName && shedsBurnt(c);
  return {
    name: burnt ? def.burntName : SCENES[sceneId].landmarks[id].name,
    done: !!picked && !(burnt && !c.flags.burntSeen),
  };
}

// 末页两本簿子。庄上那本至多五幅（给的是 LEDGER.village 的键），没了结的排在前头
export function ledger(c) {
  const f = c.flags;
  const open = [
    f.guilt,
    'son',
    f.roster === 'leave' && 'leave',
    shedsBurnt(c) && 'burnt',
    f.cake === 'hair' && ({ take: 'hairTaken', short: 'hairShort' }[f.hair] ?? (!f.hair && 'hair')),
    f.deal === 'keep' && 'dealKeep',
  ];
  const closed = [
    f.roster === 'free' && 'free',
    c.explored.village_fields === 'sheep' && 'sheep',
    f.hair === 'pay' && 'hairPaid',
    f.deal === 'release' && 'dealRelease',
  ];
  const keys = [...open, ...closed].filter(Boolean).slice(0, 5);
  return { heaven: LEDGER.heaven, village: keys };
}
