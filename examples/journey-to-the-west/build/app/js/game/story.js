// 主线剧情与交战流程：演 → 抉择 → 战斗 → 落账 → 回到场景。每一步的状态变化都调用 rules/campaign.js。
// 戏演在三处：地图上、战场上、幕里（acts.js）。能做给人看的不写字，话在 data/story.js。

import { h, wait } from '../core/dom.js';
import { STORY, CHOICES, CHAPTERS } from '../data/story.js';
import { BATTLES, ECONOMY, PARTY, SKILLS } from '../data/combat.js';
import { SCENES } from '../data/maps.js';
import { itemArt, uiArt } from '../data/art.js';
import { FAN as LEAF } from '../data/poses.js';
import { createBattle, learnedSkills } from '../rules/battle.js';
import {
  story as S, battleParty, battleItems, battleSeed, battleSetup, settleBattle, itemLabel, winBounty, retryTip, explore, TEAM,
} from '../rules/campaign.js';
import { runBattleView, resultCard, clueOf } from '../battle/view.js';
import { inkClose, inkOpen } from '../battle/ink.js';
import { say, chooseHere, chapterCard, wipe, room } from '../ui/dialogue.js';
import { fly, hush } from '../ui/kit.js';
import { gesture } from '../ui/gesture.js';
import { decide } from './decide.js';
import { openAct, onStage, clearActs, beat, disc } from './acts.js';
import { gripFan, furnaceFalls, stepPrint } from './closeups.js';
import { gate, griefAtGate, askApproach, flyAway, openXumi, placeName, tumbleDown, greetLingji, pickTreasure, wearTreasure, againstWind } from './gate.js';
import { FAN_TRIAL_CAST, dressFireMouth, aimFan, knownFake, tudiRuns, bringCaught, askDeal, settleCaught } from './firemouth.js';
import { CLIFF_CAST, standAgain, lowerStaff, yieldDown, leash, turnToPair, askRoster, goHome, walkOff } from './cliff.js';
import { burntRoad, askWithScroll, beatDrum, meetBajie, unmask, askLoot, lootAt, askNiu } from './field.js';
import { playPond } from './pond.js';
import { runHunt } from './hunt.js';
import { playTrial } from './trial.js';
import { audio } from '../core/audio.js';

const FAN = itemArt('truefan'), FAN_LEAF = LEAF.up.src;

export function createStory(game) {
  const C = () => game.c;
  const hub = () => game.hub;

  // 打一场。败北可再战或回场景整顿；得胜时先落账再演。onWin 给出这一战所得，见 battle/finale.js；onSpoils 是落了账、欢呼之前就地演的一段，onExit 见 battle/view.js。
  // 返回 { winner, state, view, close }
  async function fight(battleId, { tutorial = false, enemyLevel = null, salt = 0, onWin = null, onBelly = null, onSpoils = null, onExit = null } = {}) {
    const c = C();
    const def = BATTLES[battleId];
    for (;;) {
      await inkClose();
      hub().leave();
      clearActs();
      const state = createBattle({
        battleId, party: battleParty(c), formation: c.formation, items: battleItems(c, battleId), seed: battleSeed(c, battleId, salt),
        treasure: c.treasure, setup: battleSetup(c, battleId), enemyLevel,
      });
      const view = runBattleView(game.stage, { state, labels: (k) => itemLabel(c, k), tutorial, canAutoAll: !def.boss && !def.storyExit, onBelly, onExit });
      const leaveRoom = room((who) => view.head(who));
      game.battle = { state, view };
      audio.music(def.music);
      await view.ready;
      await inkOpen();
      view.begin();
      await view.done;
      const joined = settleBattle(c, state);
      const close = () => { leaveRoom(); view.destroy(); game.battle = null; };
      if (state.winner === 'enemy') {
        const pick = await resultCard({ hint: retryTip(state), clue: clueOf(state) });
        close();
        if (pick === 'retry') continue;
        return { winner: 'enemy', state, view, close: () => {} };
      }
      if (state.winner === 'party') {
        const gain = { ...(onWin?.(state) ?? {}), joined };
        game.save();
        await onSpoils?.(view);
        await view.victory(gain);
      }
      return { winner: state.winner, state, view, close, joined };
    }
  }

  // 回到场景：先合上墨圈，再撤掉战场或幕
  const back = async (sceneId, at = null, r = null, hold = false) => { await wipe('close'); r?.close(); clearActs(); await hub().enter(sceneId, { at, fade: true, hold }); };
  // 换一幕：墨圈合上再撤旧的，人都站好了才展开
  async function stageAct(bg, cast, opt) {
    await wipe('close');
    hub().leave();
    clearActs();
    const act = openAct(game.stage, bg, cast, opt);
    await act.ready;
    return act;
  }
  // 没分胜负就收场的两仗（被扇走、老牛赴宴）没有得胜那一幕，得的回到场上再报。从战役状态里算；报完之前退出，得的都在，只是不再报
  function rise() {
    const c = C(), lv = c.levels.wukong, learnt = TEAM.flatMap((k) => { const had = learnedSkills(PARTY[k], c.levels[k] - 1); return learnedSkills(PARTY[k], c.levels[k]).filter((s) => !had.includes(s)); });
    return [`银两 +${ECONOMY.storyMoney}`, `${TEAM.every((k) => c.levels[k] === lv) ? '全队' : '悟空'}升到 ${lv} 级`, learnt.length > 0 && `学会${learnt.map((s) => SKILLS[s].name).join('、')}`].filter(Boolean);
  }
  const first = (battleId) => !(C().attempts[battleId] > 0);

  // ---------- 各段 ----------
  async function askTudi() {
    const c = C();
    await hub().film(askWithScroll);
    S.askedTudi(c);
    audio.sfx('quest');
    game.save();
    await hub().gift('tudi', ['jinchuang', 'falidan', 'buyaosheng']);
  }

  // 一借：洞门前她先说孩儿，再拔剑
  async function borrow1() {
    const c = C();
    // 选过怎么上去的，门前的话与题名都不重来，直接开打
    if (!c.flags.approach) {
      const act = await gate(game, CHAPTERS.c1, { away: true });
      await griefAtGate(act);
      S.setApproach(c, await askApproach(act));
      game.save();
    }
    const r = await fight('luosha1', { tutorial: true });
    if (r.winner !== 'story') { await back('cuiyun', null, r); return; }
    S.blownAway(c);
    await lingji(r);
    await back('cuiyun', SCENES.cuiyun.arrivals.village, null, true);
    await hub().earned(rise());
  }

  // 一扇吹出去：翻过群山和海，一头栽在小须弥山；灵吉托出两件法宝，带上一件，另一件收进背囊
  async function lingji(r) {
    const c = C();
    await wipe('close');
    r.close();
    hub().leave();
    const sky = await flyAway(game.stage);
    const act = openXumi(game.stage);
    await act.ready;
    audio.music('title');
    sky.close();
    await wipe('open');
    placeName(act, '小须弥山', 0.4);
    await Promise.all([tumbleDown(act), wait(2200)]); // 地名收了他再开口
    await greetLingji();
    const pick = await pickTreasure(act);
    S.chooseTreasure(c, pick);
    game.save();
    await wearTreasure(act, pick);
  }

  // 二借：她记得上回，说完就扇。顶着风走到她跟前才动得了手
  async function borrow2() {
    const c = C();
    if (first('luosha')) {
      const act = await gate(game, CHAPTERS.c2);
      await say([...STORY.again, ...(STORY.recall[c.flags.approach] ?? [])]);
      await againstWind(act, c.treasure);
    }
    let inside = false; // 是不是钻进肚里赢的
    const r = await fight('luosha', {
      // 里头由玩家亲手翻腾：往下一蹬，再往上一顶
      onBelly: async (kick, where) => {
        let low = false;
        await gesture({
          name: 'belly', label: '往下一蹬，往上一顶', near: 0, knock: true, enough: 0.6, weight: () => 0.8, onMove: (k) => { kick.push(k); if (k > 0.4 && !low) { low = true; kick.thud(1.2); } },
          path: () => { const p = where(), tall = Math.max(260, p.bottom - p.y); return [[p.x, p.cy], [p.x, p.cy + tall * 0.34], [p.x, p.cy - tall * 0.16]]; },
        }).done;
        inside = true;
        await say(STORY.belly);
      },
      onWin: () => ({ ups: S.gotFan(c), money: ECONOMY.storyMoney, items: [['jinchuang', 1]] }),
      onSpoils: async () => { if (!inside) await say(STORY.yield); await gripFan({ fake: true }); await say(STORY.gotFan); },
    });
    if (r.winner !== 'party') { await back('cuiyun', null, r); return; }
    await back('village', SCENES.village.arrivals.cuiyun, r);
    await hub().gift('hero', ['truefan']); // 她松了手才算到手：扇子落进背囊
    await hub().film(async (world) => { const [x, y] = world.at('hero'); world.look(x, y - 30, { zoom: 1.35, oy: 0.6 }); await wait(400); await say(STORY.fanHome); });
  }

  // 试扇：扇子指向哪里就扇哪里。封妖战里已经用过、知道是假的，就不再问，扇子自己露了底
  async function tryFan() {
    const c = C();
    if (!c.flags.fanTrial) {
      const act = await stageAct('huoyan', FAN_TRIAL_CAST, { flames: true }), set = await dressFireMouth(act);
      audio.music('overworld');
      await wipe('open');
      if (c.flags.fakeFanKnown) { S.setFanTrial(c, 'known'); await knownFake(act, set); } else {
        S.setFanTrial(c, await aimFan(act, set));
        await trial(act, set, c.flags.fanTrial);
        await act.strike('wukong', 'idle'); // 扇子放下来，不挡着身后的沙僧
        await say(STORY.trial.sha);
      }
      await tudiRuns(act);
      await say(c.flags.fanTrial === 'full' ? STORY.trial.full : STORY.trial.ember);
      game.save();
    }
    const r = await fight('firemobs', { onWin: (state) => ({ ups: S.firemobsWon(c, state.caught.includes('huobao')), money: ECONOMY.storyMoney }) });
    if (r.winner !== 'party') { await back('huokou', null, r); return; }
    await wipe('close');
    r.close();
    await fireMap();
  }

  // 推近看这一扇：盖在幕上演，演完撤掉，底下已是扇过之后的样子
  async function trial(act, set, kind) {
    await wipe('close');
    const t = playTrial(game.stage, kind);
    onStage(t);
    act.doze(true);
    await Promise.race([t.loaded, wait(4000)]);
    await wipe('open');
    t.begin();
    await t.done;
    await wipe('close');
    t.close();
    act.doze(false);
    set.after(kind);
    await wipe('open');
    if (kind === 'full') await set.catchFire(); // 火是在眼前烧过去的
  }

  const BRICKS = [1560, 735]; // 火口残砖跟前：演完回到场上，抬眼就是那只脚印
  // 求赦：土地伏在地上不敢抬头。扶他，或把棒一顿；两条路都把脚踩进那只脚印里
  async function fireMap() {
    const c = C();
    const told = !!c.flags.guilt; // 问过了再接着演的，他已经伏在那里
    const act = await stageAct('huoyan', [
      { id: 'sha', art: 'sha', at: [[0.13, 0.78], [0.14, 0.63]], face: 1 },
      { id: 'bajie', art: 'bajie', at: [[0.25, 0.83], [0.38, 0.61]], face: 1 },
      { id: 'wukong', art: 'wukong', at: [[0.43, 0.88], [0.32, 0.82]], face: 1, poses: ['windup', 'strike', 'reach', 'cast'] },
      { id: 'tudi', art: 'tudi', at: [[0.68, 0.87], [0.74, 0.82]], face: -1, pose: told ? 'bow' : 'idle', poses: ['bow', 'low'] },
      { id: 'huobao', art: 'huobao', at: [[0.86, 0.83], [0.8, 0.72]], face: -1, alpha: 0 },
    ], { flames: true });
    audio.music('overworld');
    await wipe('open');
    if (!told) {
      await act.strike('wukong', 'cast');
      await say(STORY.guiltAsk.slice(0, 1));
      act.pose('wukong', 'idle');
      await beat('kneel', async () => { act.stage.tween(act.U('tudi'), { sy: 0.8 }, 200, 'in2'); await wait(180); act.U('tudi').sy = 1; await act.strike('tudi', 'bow'); audio.sfx('thud', { volume: 0.5 }); await wait(700); });
      await say(STORY.guiltAsk.slice(1));
    }
    await decide(game, 'guilt', async (pick) => { await (pick === 'pardon' ? pardon : press)(act); }, {
      ask: () => chooseHere({
        id: 'choice-guilt',
        onSelect: (key) => act.pose('wukong', key === 'pardon' ? 'reach' : key === 'press' ? 'windup' : 'idle'),
        options: CHOICES.guilt.options.map((o) => ({ ...o, pic: disc('wukong', o.key === 'pardon' ? 'reach' : 'windup'), at: () => (o.key === 'pardon' ? act.at('tudi', act.tall ? 1.75 : 1.5, act.tall ? 0.3 : 0.7) : act.at('wukong', act.tall ? 1.24 : 1.2, 0)) })),
      }),
    });
    if (!c.explored.huokou_bricks && await stepPrint({ told: c.flags.guilt === 'pardon' }) === 'done') { explore(c, 'huokou', 'huokou_bricks', 'look'); game.save(); }
    // 八戒拽着他就走，催他问真扇的下落；土地在背后把话交代完
    await beat('tug', async () => {
      await act.walk('bajie', [[0.37, 0.86], [0.2, 0.78]], 420, { hop: 0.03 });
      act.stage.tween(act.U('wukong'), { rot: -0.12 }, 300, 'io');
    });
    await say(STORY.guilt.tug, { stay: true }); // 泡挂在他头顶，一路拽着走
    await beat('tugged', async () => {
      await Promise.all([act.walk('bajie', [[0.3, 0.83], [0.12, 0.74]], 760), act.walk('wukong', [[0.42, 0.86], [0.34, 0.79]], 760, { back: true })]);
      act.turn('bajie', 1);
    });
    await say(STORY.fanWhere);
    const lead = say(STORY.huntIntro);
    await beat('relic', async () => { act.pose('tudi', 'low'); await fly(uiArt('tile-relic'), () => act.at('tudi', 0.4), () => act.at('wukong', 0.6), { size: 68 }); audio.sfx('quest'); await wait(300); });
    await lead;
    if (c.flags.dealPending) {
      const cord = await bringCaught(act), pick = await askDeal(act);
      S.setDeal(c, pick);
      game.save();
      await settleCaught(act, cord, pick);
    }
    await wipe('close');
    clearActs();
    const hunt = runHunt(game.stage, { seed: (c.seed + 260) >>> 0, clue: c.flags.deal === 'release' });
    await wipe('open');
    const result = await hunt.done;
    S.huntDone(c, result);
    game.save();
    await back('huokou', BRICKS, hunt);
  }

  // 赦：一把将他拉起来。他说出火的来历，画里跌下来那个看炉人，就是眼前这一个
  async function pardon(act) {
    await act.walk('wukong', [[0.55, 0.88], [0.5, 0.82]], 520);
    await act.strike('wukong', 'reach');
    await beat('raise', async () => { await wait(260); await act.stage.tween(act.U('tudi'), { sy: 1.1, sx: 0.97 }, 420, 'io'); act.U('tudi').sy = 1; await act.strike('tudi', 'low'); await wait(500); });
    act.pose('wukong', 'cast'); // 棒拄在地上，不再指着他
    await say(STORY.guilt.pardon.said);
    await furnaceFalls(() => { const p = act.head('tudi'), tall = p.bottom - p.y; return { x: p.x, y: p.y + tall * 0.44, h: tall * 1.02 }; }, STORY.guilt.pardon.furnace[0]);
    await say(STORY.guilt.pardon.keeper);
  }
  // 逼：棒往地上一顿。他不抬头，拐杖尖一直朝着悟空脚边那块砖
  async function press(act) {
    act.pose('wukong', 'windup');
    await beat('stamp', async () => {
      const w = act.U('wukong'), t = act.U('tudi');
      await act.stage.tween(w, { z: 0.26, rot: -0.05 }, 240, 'out'); await act.stage.tween(w, { z: 0, rot: 0 }, 120, 'in2');
      act.pose('wukong', 'strike');
      const p = act.stage.pt('wukong', 'feet'); act.fx.smash(p.x + 40, p.y, { el: '土', big: true }); audio.sfx('heavy');
      await act.stage.tween(t, { ox: 0.14, sy: 0.93 }, 120, 'out');
      for (let i = 0; i < 3; i += 1) { await act.stage.tween(t, { ox: 0.1 }, 60, 'io'); await act.stage.tween(t, { ox: 0.16 }, 60, 'io'); }
      await wait(420);
      act.pose('wukong', 'idle');
    });
    await say(STORY.guilt.press);
  }

  // 战利品没拿、或水潭还没下就退出的，读档不必把那一仗重打：升过的那一级就是打过的凭据
  const WON = { moyun: 5, niu: 6 };
  const beaten = () => C().storyLevel >= WON[C().stage];

  async function moyun() {
    const c = C();
    let r = null;
    if (beaten()) r = await afterFight(); else {
      if (first('yumian')) await hub().film(beatDrum, { hold: true });
      r = await fight('yumian', { onWin: () => ({ ups: S.yumianWon(c), money: ECONOMY.storyMoney }) });
      if (r.winner !== 'party') { await back('jilei', null, r); return; }
    }
    const loot = await askLoot(r.view);
    S.chooseLoot(c, loot);
    game.save();
    await fly(itemArt(loot), lootAt(r.view, CHOICES.loot.options.findIndex((o) => o.key === loot)), () => { const p = r.view.head('wukong'); return { x: p.x, y: p.y + (p.bottom - p.y) * 0.4 }; }, { size: 84 });
    await beat('bull-comes', () => r.view.arrive('niumowang'));
    await say(STORY.afterYumian.slice(0, 2));
    // 话说到要算账，便当场开打；想先换装加点的，自己退开
    say(STORY.afterYumian.slice(2), { stay: true });
    await wait(900);
    const way = await askNiu(r.view);
    hush();
    if (way === 'fight') { await wipe('close'); r.close(); await niu(); return; }
    await beat('step-back', () => r.view.retire());
    await back('jilei', null, r);
  }
  // 打完那一刻的场面照样摆一遍，给读档的人接着选
  async function afterFight() {
    const act = await stageAct('moyundong', [
      { id: 'yumian', art: 'yumian', at: [[0.27, 0.8], [0.24, 0.66]], face: 1, pose: 'hit', poses: ['hit'] },
      { id: 'niumowang', art: 'niumowang', at: [[-0.2, 0.86], [-0.3, 0.74]], face: 1, alpha: 0 },
      ...['wukong', 'bajie', 'sha'].map((id, i) => ({ id, art: id, at: [[0.62 + i * 0.12, 0.88 - i * 0.03], [0.56 + i * 0.17, 0.84 - i * 0.05]], face: -1 })),
    ]);
    await wipe('open');
    return { close: () => act.close(), view: {
      head: (who) => (act.U(who) ? act.head(who) : null),
      async arrive(id) { act.U(id).alpha = 1; act.pose('yumian', 'idle'); await Promise.all([act.walk(id, [[0.32, 0.86], [0.3, 0.74]], 1100), act.walk('yumian', [[0.12, 0.76], [0.1, 0.62]], 900)]); await act.turn('yumian', 1); },
      retire: () => Promise.all(['wukong', 'bajie', 'sha'].map((id, i) => act.walk(id, [[1.2 + i * 0.1, 0.88], [1.3 + i * 0.1, 0.84]], 700))),
    } };
  }

  async function niu() {
    const c = C();
    if (!beaten()) {
      // 请帖收进手里，还没跨上坐骑：去哪、骑什么走，下一场全靠这句
      const r = await fight('niu1', { onExit: (kind) => (kind === 'retreat' ? say(STORY.niuCalled) : null) });
      if (r.winner !== 'story') { await back('jilei', null, r); return; }
      S.niuLeft(c);
      game.save();
      await wipe('close');
      r.close();
    } else { await wipe('close'); hub().leave(); }
    await playPond(game.stage, c);
    S.gotTrueFan(c);
    game.save();
    await trick({ fresh: true });
  }

  // 变牛魔王骗扇。真扇已记账，这段没演完就退出的话，读档从她捧着扇那一拍接；话已经回过的，从她答话接
  async function trick({ fresh = false } = {}) {
    const c = C();
    await wipe('close');
    hub().leave();
    clearActs();
    let act = null;
    const niuAt = [[0.38, 0.88], [0.33, 0.82]];
    const open = () => { act = openAct(game.stage, 'cuiyun', [
      { id: 'monkey', art: 'wukong', at: niuAt, face: 1, alpha: fresh ? 1 : 0, poses: ['cast'] },
      { id: 'niu', art: 'niumowang', who: 'wukongAsNiu', at: niuAt, face: 1, alpha: fresh ? 0 : 1, poses: ['cast'] },
      { id: 'luosha', art: 'luosha', at: [[0.68, 0.87], [0.78, 0.82]], face: -1, alpha: fresh ? 0 : 1, pose: fresh ? 'idle' : 'give', poses: ['home', 'give'] },
    ]); act.tail('niu'); };
    if (fresh) { await wipe('open'); await chapterCard(CHAPTERS.c3, open); } else open();
    await act.ready;
    if (!fresh) await wipe('open'); else {
      await act.strike('monkey', 'cast');
      await beat('morph', () => act.morph('monkey', 'niu', 2100));
      // 她收了双剑迎出来，捧出那把真扇
      await beat('welcome', async () => {
        const u = act.U('luosha'); u.alpha = 1; u.X = u.hx + 4;
        await act.walk('luosha', [[0.68, 0.87], [0.78, 0.82]], 1000);
        await act.turn('luosha', -1); await act.strike('luosha', 'home');
      });
      await say(STORY.trickFan.home.slice(0, 1));
      await act.strike('luosha', 'give');
      await say(STORY.trickFan.home.slice(1));
    }
    await decide(game, 'vow', async (pick) => {
      if (pick === 'comfort') await beat('unsaid', async () => { act.pose('luosha', 'home'); await act.walk('luosha', [[0.77, 0.86], [0.88, 0.81]], 900); await wait(1100); await act.walk('luosha', [[0.68, 0.87], [0.78, 0.82]], 700); }); // 她没接话，走开几步，好一会儿才走回来
      if (pick !== 'promise') await drip(act);
      await say(STORY.vow[pick]);
    }, {
      ask: async () => {
        await say(STORY.trickFan.ask, { stay: true }); // 话留在头顶，等他答
        const key = await chooseHere({
          id: 'choice-vow',
          onSelect: (k) => act.pose('niu', k === 'silent' ? 'cast' : 'idle'),
          options: CHOICES.vow.options.map((o, i) => ({ ...o, pic: o.say ? null : h('img', { src: FAN, alt: '' }), at: () => { const p = act.head('niu'); return !o.say ? act.at('luosha', 0.5, 0.24) : act.tall ? { x: innerWidth * 0.42, y: Math.min(p.bottom + 44, innerHeight - 98) + i * 60 } : { x: p.x - (p.bottom - p.y) * 0.5, y: p.y + (p.bottom - p.y) * 0.24 + i * Math.max(56, (p.bottom - p.y) * 0.13) }; } })),
        });
        hush(); act.pose('niu', 'idle');
        return key;
      },
    });
    await act.walk('niu', [[0.5, 0.88], [0.46, 0.82]], 700);
    await gripFan({ touch: true });
    act.pose('luosha', 'home');
    await fly(FAN, () => act.at('luosha', 0.5, 0.2), () => act.at('niu', 0.5), { size: 84 });
    await beat('off', () => act.walk('niu', [[-0.3, 0.88], [-0.6, 0.82]], 1000));
    S.trickDone(c);
    game.save();
    audio.sfx('levelup');
    await back('cuiyun', SCENES.cuiyun.arrivals.cave, null, true);
    await hub().earned(rise());
    await hub().recruit('pixie'); // 骑来的那头金睛兽，跟着他了
  }
  // 从潭里出来的人，衣甲上还往下滴水
  const drip = (act) => beat('drip', async () => {
    for (let i = 0; i < 6; i += 1) { const p = act.at('niu', 0.5 - (i % 3) * 0.12, ((i % 2) - 0.5) * 0.24), m = act.stage.camera.matrix(); act.fx.burst((p.x - m.tx) / m.z, (p.y - m.ty) / m.z, { colors: ['#dff6ff', '#8fd4ee', '#ffffff'], count: 7, speed: 60, g: 900, life: 0.6, size: 6, shape: 'drop' }); await wait(200); }
  });

  async function finalBattle() {
    const c = C();
    if (!c.flags.fooled) await hub().film(async (world) => {
      const pick = await meetBajie(world);
      S.setFooled(c, pick === 'give');
      game.save();
      await unmask(world, pick === 'give', () => hub().refresh());
    }, { hold: true });
    // 一路斗回积雷山：章节卡盖严了才换山景，翠云山与那张假脸不再露一眼。输过一回再来的不重说，他横着棍已经等在路上
    const fooled = c.flags.fooled === 'yes', fresh = first('niumowang');
    const cast = [
      { id: 'niumowang', art: 'niumowang', at: [[0.34, 0.86], [0.27, 0.8]], face: 1, pose: fooled && fresh ? 'idle' : 'windup', poses: ['windup', 'strike', 'hit'] },
      { id: 'wukong', art: 'wukong', at: [[0.76, 0.87], [0.78, 0.8]], face: -1, pose: fooled ? 'windup' : 'fanup', poses: ['windup', 'strike', 'fanup'] },
      { id: 'bajie', art: 'bajie', at: [[1.12, 0.84], [1.25, 0.7]], face: -1, alpha: 0 },
      { id: 'tudi', art: 'tudi', at: [[1.12, 0.94], [1.25, 0.93]], face: -1, alpha: 0 },
    ];
    if (fresh) {
      let act = null;
      await chapterCard(CHAPTERS.c4, () => { hub().leave(); clearActs(); act = openAct(game.stage, 'leiji', cast); });
      await act.ready;
      await beat('clash', () => skirmish(act, fooled));
      // 八戒、土地先后从画右赶来；牛魔王一顿棍，把话说绝
      const run = (id, at) => beat(`${id}-runs`, () => { act.U(id).alpha = 1; return act.walk(id, at, 760); });
      act.pose('wukong', 'idle'); // 扇子收了，身后来的人才露得出脸
      await run('bajie', [[0.89, 0.66], [0.88, 0.66]]);
      await say(STORY.final.slice(0, 1));
      await run('tudi', [[0.95, 0.84], [0.86, 0.9]]);
      await say(STORY.final.slice(1, 2));
      act.pose('niumowang', 'windup');
      await beat('barred', () => barTheWay(act));
      await say(STORY.final.slice(2));
    } else {
      const act = await stageAct('leiji', cast);
      await wipe('open');
      await beat('barred', () => barTheWay(act));
    }
    const r = await fight('niumowang', { onWin: () => { S.finalWon(c); return {}; } });
    if (r.winner !== 'party') { await back('cuiyun', null, r); return; }
    await aftermath(r);
  }
  // 他往前踏一步，棍尾往地上一顿，横在路当中
  async function barTheWay(act) {
    const u = act.U('niumowang');
    await wait(260);
    await act.stage.tween(u, { ox: act.tall ? 0.3 : 0.9, z: 0.24 }, 300, 'out'); await act.stage.tween(u, { z: 0 }, 130, 'in2');
    const p = act.stage.pt('niumowang', 'feet'); act.fx.smash(p.x + 30, p.y, { el: '土', big: true }); audio.sfx('heavy');
    act.stage.tween(act.U('wukong'), { ox: 0.3 }, 160, 'out').then(() => act.stage.tween(act.U('wukong'), { ox: 0 }, 260, 'io'));
    await wait(700);
  }

  // 斗回积雷山：真扇在谁手里，画面上先看得见。被骗走的一棒挑回来，护住的就一直在悟空手里
  async function skirmish(act, fooled) {
    act.fan('wukong'); // 只有举扇那一姿手里才画得出扇叶
    const stolen = fooled ? await act.prop(FAN_LEAF, { at: [[0.42, 0.86], [0.42, 0.8]], h: 1, z: 0.5, rot: 0.5 }) : null;
    await wait(300);
    const [hitter, other, dir] = fooled ? ['wukong', 'niumowang', -1] : ['niumowang', 'wukong', 1];
    act.pose(hitter, 'strike'); audio.sfx('heavy', { volume: 0.5 });
    await act.stage.tween(act.U(hitter), { ox: dir * (act.tall ? 0.5 : 1.4) }, 240, 'in2');
    const p = act.stage.pt(other); act.fx.smash(p.x, p.y, { el: '金' });
    if (fooled) {
      act.pose('niumowang', 'hit');
      const u = act.U('wukong');
      act.stage.tween(stolen, { X: u.hx, z: 1.6, rot: 0.5 + 12.5 }, 620, 'io').then(() => { stolen.remove(); act.pose('wukong', 'fanup'); });
    }
    await act.stage.tween(act.U(other), { ox: dir * 0.4 }, 200, 'out');
    await wait(620);
    act.pose('niumowang', 'idle');
    await Promise.all([act.stage.tween(act.U(hitter), { ox: 0 }, 260, 'io'), act.stage.tween(act.U(other), { ox: 0 }, 260, 'io')]);
    await wait(260);
  }

  // 收场：罗刹女劝降、摩云洞一众去留，再接结局。读档从没定下的那一步接着演
  async function aftermath(r = null) {
    const c = C(), asked = !!c.flags.roster;
    await wipe('close');
    r?.close();
    hub().leave();
    clearActs();
    // 被点名与没被点名的都站在崖边
    const act = openAct(game.stage, 'leiji', CLIFF_CAST(asked));
    act.root.dataset.roster = c.flags.roster ?? 'open';
    await act.ready;
    audio.music('title');
    await wipe('open');
    if (!asked) {
      await standAgain(act);
      // 她跑进来，挡在两人中间，一手按着他的铁棍，一手朝悟空拦着
      await beat('between', async () => { const u = act.U('luosha'); u.alpha = 1; u.X = u.hx + 1; u.z = 0; await act.stage.tween(u, { X: u.hx }, 420, 'out'); await wait(420); });
      await say(STORY.surrender.slice(0, 1));
      await lowerStaff(act);
      await say(STORY.surrender.slice(1));
      await yieldDown(act);
      if (c.flags.vow === 'promise') {
        await act.turn('luosha', 1);
        await say(STORY.surrenderPromise);
        await beat('no-answer', async () => { await act.strike('wukong', 'away'); await wait(2000); act.pose('wukong', 'idle'); await act.turn('luosha', -1); });
      }
      await leash(act);
      await say(STORY.rosterAsk.slice(0, 1));
      turnToPair(act);
      await say(STORY.rosterAsk.slice(1));
      await act.stage.wide(700);
    }
    await decide(game, 'roster', async (pick) => { act.root.dataset.roster = pick; await (pick === 'free' ? goHome : walkOff)(act); }, { ask: () => askRoster(act) });
    S.aftermathDone(c);
    game.save();
    await wipe('close');
    act.close();
    await game.ending();
  }

  // 日常封妖：点明处的火妖开打
  async function bountyFight() {
    const c = C();
    const demon = c.bounty.demon;
    if (!demon) return;
    const scene = hub().sceneId;
    const r = await fight(demon.battle, {
      enemyLevel: c.levels.wukong, salt: c.bounty.total + 1,
      onWin: () => {
        const out = winBounty(c);
        if (out.roundDone) hub().owe(out.reward.equips); // 满十环的谢礼已入账，等土地亲手抛过来才演
        return { ups: out.ups, money: out.reward.money, items: Object.entries(out.reward.items), equips: out.roundDone ? [] : out.reward.equips };
      },
    });
    await back(scene, null, r);
  }

  const MAIN = { ask: askTudi, borrow1, borrow2, tryfan: tryFan, firemap: fireMap, moyun, niu, descend: finalBattle };
  return {
    main: () => MAIN[C().stage]?.(),
    bountyFight,
    trick,
    aftermath,
    async opening() {
      await hub().film(burntRoad);
      hub().firstMinute();
    },
  };
}
