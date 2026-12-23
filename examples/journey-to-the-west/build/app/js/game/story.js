// 主线剧情与交战流程：对白 → 抉择 → 战斗 → 落账 → 回到场景。每一步的状态变化都调用 rules/campaign.js。

import { h, wait } from '../core/dom.js';
import { STORY, CHOICES, CHAPTERS, STORY_BG, fanHandover } from '../data/story.js';
import { BATTLES, PARTY, SKILLS, ITEMS, EQUIPS, TREASURES, ECONOMY } from '../data/combat.js';
import { SCENES } from '../data/maps.js';
import { bgArt, unitArt } from '../data/art.js';
import { POSES, FAN } from '../data/poses.js';
import { createBattle } from '../rules/battle.js';
import {
  story as S, battleParty, battleItems, battleSeed, battleSetup, settleBattle, itemLabel, winBounty, levelCap, retryTip, activePet,
} from '../rules/campaign.js';
import { runBattleView, resultCard } from '../battle/view.js';
import { inkClose, inkOpen } from '../battle/ink.js';
import { say, choose, toast, banner, chapterCard, wipe } from '../ui/dialogue.js';
import { decide } from './decide.js';
import { runHunt } from './hunt.js';
import { playTrial } from './trial.js';
import { setTalkBattle } from '../ui/talk.js';
import { audio } from '../core/audio.js';

export function createStory(game) {
  const C = () => game.c;
  const hub = () => game.hub;
  setTalkBattle(() => game.battle?.view);

  function backdrop(bg, cls = '') {
    const el = h(`div.screen.backdrop${cls ? `.${cls}` : ''}`, { data: { ui: 'backdrop' }, style: { backgroundImage: `url(${bgArt(bg)})` } });
    game.stage.append(el);
    return el;
  }

  // 立在底景上的人：各姿势按同一身量摆，left 是两脚之间落在画面的哪里（%），high 是站直时的身高（vh）
  function actor(art, pose, left, high) {
    const el = h('div.prop.actor');
    const strike = (name) => {
      const p = POSES[art][name];
      // 握扇的姿势手里只留一截柄，扇叶接在柄口（与战斗里同一套量法，扇叶约九成身高）
      const leaf = FAN.up, k = (0.9 * p.h) / leaf.h;
      el.replaceChildren(...(name === 'fanup' ? [h('i', { style: {
        position: 'absolute', background: `url(${leaf.src}) center / 100% 100%`, zIndex: -1, height: '90%', aspectRatio: `${leaf.w} / ${leaf.h}`,
        left: `${(100 * (p.gripX - leaf.gripX * k)) / p.w}%`, top: `${(100 * (p.gripY - leaf.gripY * k)) / p.h}%`,
        transformOrigin: `${(100 * leaf.gripX) / leaf.w}% ${(100 * leaf.gripY) / leaf.h}%`, rotate: `${-p.gripTilt}deg` } })] : []));
      Object.assign(el.style, { backgroundImage: `url(${p.src})`, height: `calc(var(--k, 1) * ${((high * p.h) / p.bodyH).toFixed(2)}vh)`, aspectRatio: `${p.w} / ${p.h}`, translate: `${(-100 * p.footX) / p.w}% ${(100 * (p.h - p.footY)) / p.h}%` });
    };
    el.style.left = `${left}%`;
    strike(pose);
    return { el, pose: strike, to: (x) => { el.style.left = `${x}%`; } };
  }

  const levelLines = (ups) => {
    const lines = [];
    const lv = Object.values(ups)[0]?.level;
    if (lv) lines.push(['升级', `全队升到 Lv.${lv}，每人得 5 点潜力、1 点修炼`]);
    for (const [key, up] of Object.entries(ups)) if (up.newSkills.length) lines.push(['新法术', `${PARTY[key].name}习得「${up.newSkills.map((s) => SKILLS[s].name).join('」「')}」`]);
    return lines;
  };
  const growthHint = (ups) => (Object.keys(ups).length ? '已得潜力与修炼点，可在【角色】分配。' : null);

  // 打一场。败北可再战或回场景整顿；得胜时先落账再出结算卡。返回 { winner, state, close }
  async function fight(battleId, { tutorial = false, enemyLevel = null, salt = 0, onWin = null, onBeat = null } = {}) {
    const c = C();
    const def = BATTLES[battleId];
    for (;;) {
      await inkClose();
      hub().leave();
      game.stage.querySelectorAll('.backdrop').forEach((n) => n.remove());
      const state = createBattle({
        battleId, party: battleParty(c), formation: c.formation, items: battleItems(c, battleId), seed: battleSeed(c, battleId, salt),
        treasure: c.treasure, setup: battleSetup(c, battleId), enemyLevel,
      });
      const view = runBattleView(game.stage, { state, labels: (k) => itemLabel(c, k), tutorial, canAutoAll: !def.boss && !def.storyExit, onBeat });
      game.battle = { state, view };
      audio.music(def.music);
      await view.ready;
      await inkOpen();
      view.begin();
      await view.done;
      const joined = settleBattle(c, state);
      const close = () => { view.destroy(); game.battle = null; };
      if (state.winner === 'enemy') {
        const pick = await resultCard({ title: '败北', lost: true, hint: retryTip(state), buttons: [{ key: 'retry', label: '重整旗鼓，再战' }, { key: 'back', label: '先回去整顿' }] });
        close();
        if (pick === 'retry') continue;
        return { winner: 'enemy', state, close: () => {} };
      }
      if (state.winner === 'party') {
        const extra = onWin ? onWin(state, joined) : { lines: [] };
        const lines = [...(extra.lines ?? [])];
        for (const key of joined) lines.push(['收服', activePet(c)?.key === key ? `${PARTY[key].name}入队，已上阵` : `${PARTY[key].name}入队，可在【召唤兽】里让它上阵`]);
        game.save();
        await resultCard({ title: '此战得胜', foeDown: view.root.dataset.foeDown === '1', lines, hint: extra.hint ?? null, buttons: [{ key: 'ok', label: '继续' }] });
      }
      return { winner: state.winner, state, close, joined };
    }
  }

  // 回到场景：先合上墨圈，再撤掉战场或底景
  const back = async (sceneId, at = null, r = null, hold = false) => { await wipe('close'); r?.close(); game.stage.querySelectorAll('.backdrop').forEach((n) => n.remove()); await hub().enter(sceneId, { at, fade: true, hold }); };
  const first = (battleId) => !(C().attempts[battleId] > 0);

  // ---------- 各段 ----------
  async function askTudi() {
    const c = C();
    await say(STORY.tudi);
    S.askedTudi(c);
    audio.sfx('quest');
    toast('土地相赠：金疮药 ×2、法力丹 ×1、捕妖绳 ×2', 'good');
    game.log('土地相赠：金疮药 ×2、法力丹 ×1、捕妖绳 ×2。', true);
    game.save();
    banner('一借芭蕉扇', '从庄南的山路上翠云山', 1400);
  }

  async function borrow1() {
    const c = C();
    if (first('luosha1')) {
      await chapterCard(CHAPTERS.c1);
      await say(STORY.luoshaPre1);
    }
    if (!c.flags.approach) {
      S.setApproach(c, await choose({ ...CHOICES.approach, id: 'choice-approach' }));
      game.save();
      await say(c.flags.approach === 'calm' ? STORY.approachCalm : STORY.approachRush);
    }
    const r = await fight('luosha1', { tutorial: true, onBeat: async (kind) => { if (kind === 'blow') await say(STORY.blowDare); } });
    if (r.winner !== 'story') { await back('cuiyun', null, r); return; }
    const ups = S.blownAway(c);
    await say(STORY.blowAway);
    await wipe('close');
    r.close();
    backdrop(STORY_BG.lingji, 'cloud');
    audio.music('title');
    await wipe('open');
    await say(STORY.lingji);
    const pick = await choose({ ...CHOICES.treasure, cols: true, id: 'choice-treasure' });
    S.chooseTreasure(c, pick);
    game.save();
    audio.sfx('levelup');
    await banner('虽未取胜，也有所得', `全队升到 Lv.${ups.wukong.level} · 得法宝${TREASURES[pick].name}`, 1700);
    await back('cuiyun', SCENES.cuiyun.arrivals.village);
    game.log(`灵吉菩萨授${TREASURES[pick].name}。升级得了潜力与修炼点，可在【角色】里分配。`, true);
    game.log('土地开始发封妖令了（可选）：收服火妖，得历练与银两。', true);
    toast('已得潜力与修炼点，点【角色】可加点', 'good');
  }

  async function borrow2() {
    const c = C();
    if (first('luosha')) {
      await chapterCard(CHAPTERS.c2);
      await say(STORY.luoshaPre2[c.treasure] ?? STORY.luoshaPre2.dingfengdan);
      if (c.flags.approach) await say(c.flags.approach === 'calm' ? STORY.recallCalm : STORY.recallRush);
      await say(STORY.wukongPlan);
    }
    let ups = {};
    const r = await fight('luosha', { onWin: () => { ups = S.gotFan(c); return { lines: [...levelLines(ups), ['银两', `+${ECONOMY.storyMoney}`], ['所得', '金疮药 ×1']], hint: growthHint(ups) }; } });
    if (r.winner !== 'party') { await back('cuiyun', null, r); return; }
    await say(fanHandover(r.state.finished));
    toast('得芭蕉扇一把', 'good'); // 她松了手才算到手
    await back('village', SCENES.village.arrivals.cuiyun, r);
    game.log('借到芭蕉扇。去东北的火口试扇。', true);
    banner('火焰山试扇', '庄子东北，过传送阵便是火口', 1400);
  }

  async function tryFan() {
    const c = C();
    if (!c.flags.fanTrial) {
      if (c.flags.fakeFanKnown) { S.setFanTrial(c, 'known'); await say(STORY.trialKnown); } else {
        S.setFanTrial(c, await choose({ ...CHOICES.fanTrial, id: 'choice-fantrial' }));
        // 悟空先开口，再动手；火怎么回他，看过了旁人才说话
        const [first, ...rest] = c.flags.fanTrial === 'ember' ? STORY.trialEmber : STORY.trialFull;
        await say([first]);
        await trial(c.flags.fanTrial);
        await say(rest);
      }
      game.save();
    }
    let ups = {};
    const r = await fight('firemobs', { onWin: (state) => { ups = S.firemobsWon(c, state.caught.includes('huobao')); return { lines: [...levelLines(ups), ['银两', `+${ECONOMY.storyMoney}`]], hint: growthHint(ups) }; } });
    if (r.winner !== 'party') { await back('huokou', null, r); return; }
    await fireMap(r);
  }

  async function trial(kind) {
    await wipe('close');
    hub().leave();
    const t = playTrial(game.stage, kind);
    await Promise.race([t.loaded, wait(4000)]);
    await wipe('open');
    t.begin();
    await t.done;
  }

  const BRICKS = [1560, 735]; // 火口残砖跟前：听完来历回到场上，抬眼就是那只脚印
  async function fireMap(r = null) {
    const c = C();
    await wipe('close');
    r?.close();
    hub().leave();
    game.stage.querySelectorAll('.backdrop').forEach((n) => n.remove());
    backdrop('huoyan');
    audio.music('overworld');
    await wipe('open');
    if (!c.flags.guilt) await say(STORY.guiltAsk);
    await decide(game, 'guilt', STORY.guilt);
    // 没赦他，他就一直伏着说话；赦了，站起来仍低着头
    const pose = c.flags.guilt === 'press' ? 'bow' : 'low', posed = (l) => (l.who === 'tudi' ? { ...l, pose } : { ...l, ear: pose });
    await say([...STORY.huntLead[c.flags.guilt], ...STORY.fanWhere].map(posed));
    // 来历到此说完。换到火口残砖边，再论火妖与残图
    await back('huokou', BRICKS, null, true);
    if (c.flags.dealPending) {
      const pick = await choose({ ...CHOICES.deal, id: 'choice-deal' });
      S.setDeal(c, pick);
      game.save();
      await say(pick === 'keep' ? STORY.dealKeep : STORY.dealRelease);
    }
    await say(STORY.huntIntro.map((l) => (l.who === 'tudi' ? posed(l) : l)));
    await wipe('close');
    hub().leave();
    const hunt = runHunt(game.stage, { seed: (c.seed + 260) >>> 0, clue: c.flags.deal === 'release' });
    await wipe('open');
    const result = await hunt.done;
    S.huntDone(c, result);
    game.save();
    await back('huokou', BRICKS, hunt, true);
    await say([...(result.forced ? STORY.huntForced : result.deepened ? STORY.huntDeep : STORY.huntSafe),
      { who: null, text: `带回的东西都进了背囊；${result.relics ? `${result.relics} 卷残简化作${PARTY[result.guide].name}的 ${result.potential} 点潜力` : '这一趟没翻到残简'}${result.skillPoint ? '，深处另得一重修炼心得。' : '。'}` }]);
    if (c.flags.guilt === 'press' && !c.explored.huokou_bricks) await say(STORY.footHint);
    game.log('火脉旧藏已探。上积雷山摩云洞找牛魔王。', true);
    banner('上积雷山', '从火焰山庄东边的山道上去', 1400);
  }

  async function moyun() {
    const c = C();
    if (first('yumian')) await say(STORY.preYumian);
    let ups = {};
    const r = await fight('yumian', { onWin: () => { ups = S.yumianWon(c); return { lines: [...levelLines(ups), ['银两', `+${ECONOMY.storyMoney}`]], hint: growthHint(ups) }; } });
    if (r.winner !== 'party') { await back('jilei', null, r); return; }
    const pick = await choose({ ...CHOICES.loot, cols: true, id: 'choice-loot' });
    S.chooseLoot(c, pick);
    game.save();
    toast(`悟空换上${EQUIPS[pick].name}（${EQUIPS[pick].desc}）`, 'good');
    await say(STORY.afterYumian);
    game.log(`摩云洞前得${EQUIPS[pick].name}。牛魔王出洞了。`, true);
    // 话说到要算账，便当场开打；想先换装加点的，自己退开
    if (await choose({ ...CHOICES.niu, id: 'choice-niu' }) === 'fight') { await wipe('close'); r.close(); await niu(); return; }
    await back('jilei', null, r);
  }

  async function niu() {
    const c = C();
    const r = await fight('niu1', { onBeat: async (kind) => { if (kind === 'retreat') await say(STORY.niuCalled); } });
    if (r.winner !== 'story') { await back('jilei', null, r); return; }
    S.niuLeft(c);
    await say(STORY.niuLeaves);
    await wipe('close');
    r.close();
    await pond();
    S.gotTrueFan(c);
    game.save();
    await trick();
  }

  // 变牛魔王骗扇。真扇已记账，这段话没说完就退出的话，读档从这里接着演
  async function trick() {
    const c = C();
    await wipe('close');
    hub().leave();
    game.stage.querySelectorAll('.backdrop').forEach((n) => n.remove());
    backdrop('cuiyun');
    await wipe('open');
    if (!c.flags.vow) {
      await chapterCard(CHAPTERS.c3);
      await say(STORY.trickFan);
    }
    await decide(game, 'vow', STORY.vow);
    await say(STORY.trickDone);
    S.trickDone(c);
    game.save();
    audio.sfx('levelup');
    await banner('真扇到手', `全队升到 Lv.${c.levels.wukong} · 辟水金睛兽入队`, 1700);
    await back('cuiyun', SCENES.cuiyun.arrivals.cave);
    game.log('辟水金睛兽入队（已上阵）。真芭蕉扇到手，决战时在【道具】里用。', true);
    toast('全队与金睛兽有新点数可分配', 'good');
  }

  // 碧波潭：两个短判断，错的那条只演一次，悟空自己改主意
  async function pond() {
    const el = backdrop('bibotan');
    audio.music('title');
    // 各人站位随 data-beat 走（css/world.css）：shore 潭边、crab 潜下去、patrol 撞上巡守、near 摸到廊下、ride 骑着冲出来、away 去远
    const prop = (cls, art) => h(`div.prop.${cls}`, { data: { ui: `pond-${cls}` }, style: { backgroundImage: `url(${unitArt(art)})` } });
    const beat = (name) => { el.dataset.beat = name; };
    el.classList.add('pond');
    beat('shore');
    el.append(h('div.bubbles', { 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) => h('i', { style: { left: `${(i * 37) % 104}%`, top: `${8 + ((i * 53) % 78)}%`, width: `${10 + ((i * 7) % 5) * 6}px`, animationDelay: `${-((i * 0.17) % 1.1).toFixed(2)}s` } }))),
      prop('beast', 'pixie'), prop('crab', 'crab'), prop('wukong', 'wukong'), prop('patrol', 'patrol'), prop('ride', 'pixie_ride'));
    await wipe('open');
    await say(STORY.pondIntro);
    const a = await choose({ ...CHOICES.pond1, id: 'choice-pond1' });
    if (a !== 'crab') { audio.sfx('thud'); await say(STORY.pondInsect); }
    audio.sfx('transform');
    beat('crab'); await wait(420); // 变化先让人看见，再说话
    await say(STORY.pondCrab);
    const b = await choose({ ...CHOICES.pond2, id: 'choice-pond2' });
    if (b !== 'shift') { audio.sfx('thud'); beat('patrol'); await wait(520); await say(STORY.pondRush); }
    beat('near'); await wait(420);
    await say(STORY.pondShift);
    audio.sfx('levelup');
    beat('ride'); await wait(620);
    await say(STORY.pondSteal);
    beat('away');
    await wait(620);
    await say(STORY.pondAway);
  }

  async function finalBattle() {
    const c = C();
    if (!c.flags.fooled) {
      await say(STORY.meetBajie);
      const pick = await choose({ ...CHOICES.bajie, id: 'choice-bajie' });
      S.setFooled(c, pick === 'give');
      game.save();
      await say(pick === 'give' ? STORY.giveBajie : STORY.checkBajie);
      // 一路斗回积雷山：章节卡盖严了才换山景，翠云山与那张假脸不再露一眼
      let hill = null;
      await chapterCard(CHAPTERS.c4, () => { hub().leave(); hill = backdrop('leiji', 'skirmish'); });
      const [first, ...rest] = c.flags.fooled === 'yes' ? STORY.finalFooled : STORY.finalKept;
      const clash = skirmish(hill, c.flags.fooled === 'yes');
      await say([first]);
      clash.end();
      await say(rest);
    } else await say([{ who: 'niumowang', text: '泼猴，又来！这回看你还有什么手段！' }]);
    const r = await fight('niumowang', {
      onBeat: (kind) => say(kind === 'phase' ? STORY.phase2 : STORY.assist),
      onWin: () => { S.finalWon(c); return { lines: [['降伏', '白牛伏地，牛魔王罢手']] }; },
    });
    if (r.winner !== 'party') { await back('cuiyun', null, r); return; }
    await aftermath(r);
  }

  // 斗回积雷山：真扇在谁手里，画面上先看得见。被骗走的一棒挑回来，护住的就一直在悟空手里
  function skirmish(el, fooled) {
    const bull = actor('niumowang', fooled ? 'idle' : 'windup', 30, 46), edge = window.innerWidth < 700 ? 64 : 74, monkey = actor('wukong', fooled ? 'windup' : 'fanup', fooled ? 88 : edge - 2, 34);
    const fan = fooled && h('img.duel-fan', { src: FAN.up.src, alt: '', data: { at: 'bull' } });
    el.append(bull.el, monkey.el, ...(fan ? [fan] : []));
    let on = true;
    (async () => {
      await wait(420); if (!on) return;
      const [hitter, other] = fooled ? [monkey, bull] : [bull, monkey];
      hitter.pose('strike'); hitter.to(fooled ? 54 : 44);
      audio.sfx('heavy', { volume: 0.5 });
      await wait(260); if (!on) return;
      if (fooled) { bull.pose('hit'); fan.dataset.at = 'monkey'; }
      other.to(fooled ? 26 : edge + 5);
      await wait(620); if (!on) return;
      bull.pose('idle'); bull.to(28); monkey.to(edge);
      if (fooled) { monkey.pose('fanup'); fan.remove(); }
    })();
    return { end() { on = false; el.classList.add('parted'); } };
  }

  // 收场：罗刹女劝降、摩云洞一众去留，再接结局。读档从没定下的那一步接着演
  async function aftermath(r = null) {
    const c = C();
    if (r && !c.flags.roster) await say(surrenderLines(c));
    await wipe('close');
    r?.close();
    hub().leave();
    game.stage.querySelectorAll('.backdrop').forEach((n) => n.remove());
    // 被点名与没被点名的都站在崖边
    const cliff = backdrop('leiji', 'cliff');
    const left = ['yumian', 'yaojiang'].map((k) => h(`div.prop.${k}`, { data: { ui: `cliff-${k}` }, style: { backgroundImage: `url(${unitArt(k)})` } }));
    cliff.append(...left);
    audio.music('title');
    await wipe('open');
    if (!r && !c.flags.roster) await say(surrenderLines(c));
    if (!c.flags.roster) await say(STORY.rosterAsk);
    cliff.dataset.roster = c.flags.roster ?? 'open';
    await decide(game, 'roster', STORY.roster, undefined, (pick) => { cliff.dataset.roster = pick; });
    S.aftermathDone(c);
    game.save();
    await wipe('close');
    cliff.remove();
    await game.ending();
  }
  const surrenderLines = (c) => [...STORY.surrender, ...(c.flags.vow === 'promise' ? STORY.surrenderPromise : [])];

  // 日常封妖：点明处的火妖开打
  async function bountyFight() {
    const c = C();
    const demon = c.bounty.demon;
    if (!demon) return;
    const scene = hub().sceneId;
    let out = null;
    const r = await fight(demon.battle, {
      enemyLevel: c.levels.wukong, salt: c.bounty.total + 1,
      onWin: () => {
        out = winBounty(c);
        const lines = [['历练', out.capped ? `已满上限（Lv.${levelCap(c)}）` : `+${out.reward.exp}`], ['银两', `+${out.reward.money}`]];
        const drops = [...Object.entries(out.reward.items).map(([k, n]) => `${ITEMS[k].name} ×${n}`), ...out.reward.equips.map((k) => EQUIPS[k].name)];
        if (drops.length) lines.push(['掉落', drops.join('、')]);
        lines.push(...levelLines(out.ups));
        if (out.roundDone) lines.push(['十环已满', '土地另赠兵甲一件，已放进背囊']);
        return { lines, hint: growthHint(out.ups) ?? '回报土地，可领下一环。' };
      },
    });
    await back(scene, null, r);
    if (r.winner === 'party') game.log(`封妖得胜：银两 +${out.reward.money}。回报土地可领下一环。`, true);
  }

  const MAIN = { ask: askTudi, borrow1, borrow2, tryfan: tryFan, firemap: fireMap, moyun, niu, descend: finalBattle };
  return {
    main: () => MAIN[C().stage]?.(),
    bountyFight,
    trick,
    aftermath,
    async opening() {
      await say(STORY.prologue);
      hub().firstMinute();
    },
  };
}
