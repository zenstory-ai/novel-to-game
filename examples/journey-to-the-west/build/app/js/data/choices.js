// 抉择都在场上选：选项贴在人与东西旁边，怎么摆在 game/ 各处。name 写在圆画底下；note 是再下一行：选了会怎样，数目与 combat.js 对得上。
// 做人的选择（扶、放、骗）只写做什么，不写后果，所以没有 note。label 给读屏；say 是贴在嘴边的话，不另写名字
export const CHOICES = {
  approach: { options: [{ key: 'calm', name: '收棒，先守', note: '头两回合，全队少挨打', label: '把棒拄住，听她说完：头两回合少挨打' }, { key: 'rush', name: '提棒就上', note: '头两回合，悟空打得重', label: '提棒就上：头两回合悟空打得重' }] },
  treasure: { options: [{ key: 'dingfengdan', name: '定风丹', note: '不怕风拖慢，速度 +6', label: '定风丹' }, { key: 'bihuojin', name: '避火锦', note: '全队受火伤，少四分之一', label: '避火锦' }] },
  fanTrial: { options: [{ key: 'ember', name: '扇路边小火', note: '慢些，看火头怎么走', label: '先扇路边小火' }, { key: 'full', name: '直扇山口大火', note: '快，风正对着庄东头', label: '直扇山口大火，风正对着庄东头的草棚' }] },
  guilt: { options: [{ key: 'pardon', name: '扶他起来', label: '扶他起来' }, { key: 'press', name: '顿棒逼问', label: '把棒往地上一顿' }] },
  cake: { options: [{ key: 'pay', name: '付十两，买块糕', label: '付十两银子，买块糕' }, { key: 'hair', name: '拔毛变个铜钱', label: '拔根毫毛，变个铜钱' }] },
  hair: { options: [{ key: 'pay', name: '补他糕钱', label: '补他糕钱' }, { key: 'take', name: '收回毫毛', label: '收回毫毛' }] },
  vow: { options: [{ key: 'comfort', say: '他不会受苦。' }, { key: 'promise', say: '我去南海，接他回来见你。' }, { key: 'silent', name: '不答，去拿扇子', label: '不答，伸手去拿扇子' }] },
  roster: { options: [{ key: 'free', name: '放他们回洞', label: '放他们回洞去' }, { key: 'leave', name: '不管，转身走', label: '不管，转身就走' }] },
  deal: { options: [{ key: 'keep', name: '收在队中', note: '带它上阵', label: '牵过来，收在队中' }, { key: 'release', name: '解绳放走', note: '挖残图时，帮你一回', label: '解开绳子，放他走' }] },
  niu: { options: [{ key: 'fight', name: '迎棍就打', label: '迎棍就打' }, { key: 'ready', name: '退开，备好再来', note: '先加点、换兵甲', label: '先退开几步，整顿行装' }] },
  loot: { options: [{ key: 'ruyibang_jing', name: '点钢棒箍', note: '攻击 +12，暴击 +5%', label: '点钢棒箍' }, { key: 'suozijia', name: '锁子黄金甲', note: '防御 +12，气血 +40', label: '锁子黄金甲' }, { key: 'fengchiguan', name: '凤翅紫金冠', note: '速度 +8，暴击 +3%', label: '凤翅紫金冠' }] },
  pond1: { options: [{ key: 'insect', name: '变蟭蟟虫', label: '变蟭蟟虫' }, { key: 'crab', name: '变螃蟹', label: '变螃蟹' }] },
  bajie: { options: [{ key: 'check', name: '不给，盯住他', label: '不给，先盯住他这个人' }, { key: 'give', name: '把扇子给他', label: '把扇子递给他' }] },
};
