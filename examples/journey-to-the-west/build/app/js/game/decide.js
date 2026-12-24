// 一次抉择分三步：选定即存、演后果、演完销账。中途退出再读档，不重问，也不漏掉后果。

import { debts, unheard, heard } from '../rules/campaign.js';
import { say } from '../ui/dialogue.js';

// ask 是怎么问，给回选中的 key；reply 是后果：几句话、按 key 分的几句话，或一段演出 (pick) => Promise
export async function decide(game, key, reply, { ask, onPick = null }) {
  const c = game.c;
  if (!c.flags[key]) {
    debts[key](c, await ask());
    game.save();
    onPick?.(c.flags[key]);
  }
  if (unheard(c, key)) {
    if (typeof reply === 'function') await reply(c.flags[key]); else await say(Array.isArray(reply) ? reply : reply?.[c.flags[key]]);
    heard(c, key);
    game.save();
  }
  return c.flags[key];
}
