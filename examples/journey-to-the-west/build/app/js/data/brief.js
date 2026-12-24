// 选中那一样时底下的一行，长按牌上也是它：至多十个字。完整说明仍在 combat.js 的 desc，给读屏用。
export const BRIEF = {
  attack: '打一个', skill: '耗法力', defend: '减伤回蓝；拖给人是保护', item: '用行囊里的东西', special: '变化，或耗愤怒',
  repeat: '再来一次', repeatAll: '再来一次；按住，全队自动', flee: '按住，退出这一战', speed: '演得快一倍', sound: '开关声音', formation: '每回合可换一次',
  tiangang: '打得重，也挨得重', liuding: '挨得轻，出手慢些',
  ruyibang: '重打一个', huoyan: '一个，防御大降', hengsao: '横扫全体', qitian: '重打一个，易暴击', zhenhai: '重扫全体', douzhan: '自己攻击提高',
  jiuchipaba: '横扫全体', gongdi: '打一个，多半震晕', hengpa: '重扫全体', tunshan: '打一个，自己回血', gangtie: '自己防御提高',
  xiangyaozhang: '打一个，自己回血', luohanjinshen: '全队减伤三回合', liusha: '重打一个，难落空', hufa: '全队减伤两回合', guiyuan: '全队回血',
  pishuijue: '水打全体', jinjing: '全队更容易打中', jinglang: '大水打全体', bingfeng: '重打一个，或冻住',
  huolian: '火烧一个', fenye: '火烧全体', chiyan: '重打一个',
  shenjiang_sao: '横扫全体', lieyan_quan: '火拳打一个', xuanbing_ji: '寒冰重打一个',
  poxue: '舍身重打一个', luohan: '全队减伤两回合', sihai: '全队回血两成',
  shenjiang: '攻击大涨', lieyuan: '火身，法术更强', xuangui: '水身，不怕火', chongzi: '身法快；能钻肚子',
  jinchuang: '一人回血一半', dahuandan: '一人回满气血', falidan: '一人回法力', wubaodan: '一人回满法力', xingshi: '一人减伤两回合', bihuofu: '一人挡一次火', huihun: '救起倒下的一人', buyaosheng: '火妖血少时能捆走',
  hp: '到零就倒下', mp: '放法术要用', atk: '兵器打得更重', def: '挨打更轻', spd: '高的先出手', mag: '法术更重，回血更多', crit: '偶尔打出重击',
  dingfengdan: '速度 +6，不怕迟滞', bihuojin: '全队少受四分之一火伤',
  fakefan: '一扇熄火？', truefan1: '灭火，压住对面', truefan2: '起风，全队加快', truefan3: '落雨，敌人破绽',
};

// 火脉残图：砖面上那行字，说底下可能是什么，与 rules/treasure.js 的两层砖对得上
export const BRICKS = {
  outer: { 金: '残简', 木: '盘根', 水: '药', 火: '药或妖穴', 土: '石匣或空' },
  deep: { 金: '残简或妖穴', 木: '盘根', 火: '药或妖穴', 土: '石匣' },
};
// 三个人各有一手
export const KNACK = { wukong: '看得见深处的妖穴', bajie: '每层头一块，多开一块', sha: '头一个妖穴，他压得住' };
