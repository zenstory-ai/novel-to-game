// 一次抉择分三步：选定即存、演回应、演完销账。中途退出再读档，不重问，也不漏掉回应。

import { CHOICES } from '../data/story.js';
import { debts, unheard, heard } from '../rules/campaign.js';
import { choose, say } from '../ui/dialogue.js';

export async function decide(game, key, reply, options = CHOICES[key].options, onPick = null) {
  const c = game.c;
  if (!c.flags[key]) {
    debts[key](c, await choose({ ...CHOICES[key], options, id: `choice-${key}` }));
    game.save();
    onPick?.(c.flags[key]);
  }
  if (unheard(c, key)) {
    await say(Array.isArray(reply) ? reply : reply[c.flags[key]]);
    heard(c, key);
    game.save();
  }
  return c.flags[key];
}
