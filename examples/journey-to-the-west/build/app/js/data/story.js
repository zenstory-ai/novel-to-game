// 玩家读到的全部剧情文字（简体中文）。能演的都演了，这里只剩非说不可的话：一句一个气泡，who 是说话人；
// wait 的要点一下才走，其余读完自己收。谁做什么、什么时候说，在 game/story.js 与 game/ending.js。

// art 是他的立绘与头像；masked 的顶着别人的脸，名字只给读屏，上屏就说破了
export const SPEAKERS = {
  wukong: { name: '孙悟空', art: 'wukong' }, bajie: { name: '猪八戒', art: 'bajie' }, sha: { name: '沙悟净', art: 'sha' },
  tudi: { name: '土地', art: 'tudi' }, luosha: { name: '罗刹女', art: 'luosha' }, niumowang: { name: '牛魔王', art: 'niumowang' },
  nezha: { name: '哪吒三太子', art: 'nezha' }, gaoshao: { name: '卖糕少年', art: 'gaoshao' },
  tang: { name: '唐僧', art: 'tang' }, lingji: { name: '灵吉菩萨', art: 'lingji' }, yumian: { name: '玉面公主', art: 'yumian' },
  fakeBajie: { name: '猪八戒', art: 'bajie', masked: true },
  wukongAsNiu: { name: '「牛魔王」（悟空所变）', art: 'niumowang', masked: true },
};

export const STORY = {
  prologue: [
    { who: 'tang', text: '悟空，这片火海，该从哪里过去？' },
    { who: 'bajie', low: 'any', text: '依老猪看，绕一绕也好。' },
    { who: 'sha', low: 'any', text: '有经处有火，无火处无经，诚是进退两难。' },
    { who: 'wukong', text: '前面有座土地庙，俺去问个明白。' },
  ],
  // open 在画卷出来之前，fan 是整卷亮着的时候，family 是只剩一家三口亮着的时候
  tudi: {
    open: [{ who: 'tudi', wait: true, text: '大圣要开西路，得去翠云山芭蕉洞借扇。' }],
    fan: [{ who: 'tudi', text: '那扇一扇息火，二扇生风，三扇落雨。' }],
    family: [
      { who: 'tudi', text: '主人是铁扇公主，也叫罗刹女——牛魔王的夫人，红孩儿的母亲。' },
      { who: 'wukong', text: '牛大哥家的？叫声嫂嫂。' },
      { who: 'tudi', wait: true, text: '红孩儿被观音收去以后，她只怕不会给大圣好脸色。' },
    ],
  },
  // 她恨什么，他求什么、许了什么。全剧三个许诺都从 beg 里那一句来
  luoshaPre1: {
    grief: [
      { who: 'luosha', text: '你这泼猴！既有兄弟之亲，如何坑陷我子？' },
      { who: 'wukong', wait: true, lean: 0.2, low: true, text: '你令郎因是捉了师父，要蒸要煮，幸亏了观音菩萨收他去，救出我师。' },
      { who: 'luosha', wait: true, lean: 0.62, text: '三年了。我见不着孩儿，连他一声“娘”都听不见。' },
    ],
    beg: [
      { who: 'wukong', text: '他在南海做了善财童子。' },
      { who: 'luosha', text: '说来倒轻巧。' },
      { who: 'wukong', wait: true, low: true, text: '扇子先借俺三日，火一熄，俺去南海请他来见你，扇子一并奉还。' },
      { who: 'luosha', text: '三日？我连一个字也不信。' },
    ],
  },
  lingji: [
    { who: 'lingji', text: '大圣想必已经见识过芭蕉扇的风了。' },
    { who: 'lingji', text: '两件都交给你，只是上阵时只能带一件，阵外可随时换。' },
  ],
  again: [{ who: 'luosha', text: '一扇没叫你长记性，还敢回来？' }],
  // 二借时她记得上回是听她说完的，还是提棒就上的
  recall: {
    calm: [{ who: 'luosha', wait: true, text: '上回来，你肯站着听完我的话；可听过便算了么？孩儿仍不在我身边。' }],
    rush: [{ who: 'luosha', text: '上回来只顾抢先挥棒，今日又来逞强。' }],
  },
  // 顶着风走到她跟前：定风丹是站得住，避火锦是退了又爬回来
  windDone: { dingfengdan: [{ who: 'luosha', text: '竟定得住我的风……' }], bihuojin: [{ who: 'luosha', text: '甩也甩不掉……' }] },
  belly: [{ who: 'luosha', text: '疼死我了！叔叔快住手……' }],
  yield: [{ who: 'luosha', text: '罢了，罢了……再打下去，这洞门也要叫你拆了。' }], // 没变虫、硬打赢的
  gotFan: [
    { who: 'luosha', wait: true, text: '扇子给你。火一熄，马上送还。' },
    { who: 'luosha', text: '去吧。看看它合不合你的心意。' },
  ],
  fanHome: [{ who: 'wukong', text: '师父，扇子借到了！' }],
  // ember、full 是火兵为什么这就来了；known 是封妖时已经扇过的，换掉沙僧那句
  trial: {
    sha: [{ who: 'sha', hold: 3200, text: '这扇子有假！' }],
    known: [{ who: 'wukong', text: '这扇子俺在路上试过了，越扇火越旺，是把假货。' }],
    ember: [{ who: 'tudi', wait: true, low: 'any', text: '砖缝里的火兵也闻风醒了！' }],
    full: [{ who: 'tudi', wait: true, low: 'any', text: '这一扇催旺了地火，火兵借着火势，更凶了！' }],
  },
  // 守炉人求赦：两种答法只差他肯不肯说真话，真扇的下落都给
  guiltAsk: [{ who: 'wukong', text: '土地，这火莫不是老牛放的？' }, { who: 'tudi', wait: true, low: true, text: '不是，不是。大圣若肯赦小神之罪，方敢直言。' }],
  guilt: {
    // furnace 写在那幅画的下缘；keeper 是看炉人从画里落到他身上之后
    pardon: {
      said: [{ who: 'tudi', wait: true, low: true, text: '这火原是大圣放的。' }],
      furnace: [{ who: 'tudi', wait: true, text: '当年你蹬倒丹炉，落下几块砖，砖里有余火。' }],
      keeper: [{ who: 'tudi', wait: true, low: true, text: '小神那时在炉边当值。老君怪我失守，贬来守这山。' }, { who: 'tudi', low: true, text: '是你也认不得我了。' }],
    },
    press: [{ who: 'tudi', low: true, text: '天……天火。' }, { who: 'sha', text: '大师兄，他一直瞄着你的脚。' }],
    tug: [{ who: 'bajie', text: '猴哥，走罢。真扇在哪儿，你倒是问呀。' }],
  },
  fanWhere: [{ who: 'tudi', low: true, text: '还在罗刹女手里，她只听牛魔王的。' }, { who: 'tudi', wait: true, low: true, text: '他这向撇了罗刹，现在积雷山摩云洞。' }],
  huntIntro: [{ who: 'tudi', low: true, text: '火炎校尉掉下一角残图，像是巨砖压住的一处旧藏。' }],
  preYumian: [
    { who: 'wukong', lean: 0.85, text: '俺是孙悟空，来找牛魔王借一样东西。你叫他出来。' },
    { who: 'yumian', wait: true, text: '大王如今是我夫君，哪容你呼来喝去？来人，把这无礼的猴子赶下山去！' },
  ],
  // 末一句留在他头上，等玩家迎棍或退开
  afterYumian: [
    { who: 'niumowang', text: '原来是贤弟。五百年不见，你送的竟是这份见面礼。' },
    { who: 'wukong', lean: 0.85, fold: true, text: '俺去翠云山借扇，你夫人闭门便打。俺只为过山。' },
    { who: 'niumowang', text: '先欺我夫人，又闯我洞府？今日先算清这笔账！' },
  ],
  niuCalled: [{ who: 'niumowang', text: '贤弟，这一棒先记着！把辟水金睛兽牵来，本王赴碧波潭吃酒去！' }],
  pondPlan: [{ who: 'wukong', wait: true, text: '不如偷了他的金睛兽，变做牛魔王，去哄那罗刹女，骗他扇子，送我师父过山为妙。' }],
  pondInsect: [{ who: 'wukong', text: '身子太轻，得变个水里的东西。' }], // 先挑了变虫的，为什么又成了蟹
  trickFan: {
    home: [
      { who: 'wukongAsNiu', text: '夫人，我回来了。那猴子纠缠半日，总算叫我赶走。扇子还在么？' },
      { who: 'luosha', wait: true, low: true, text: '你回来就好。与他的是假扇，但哄他去了。真扇在这里，你亲自收着吧。' },
    ],
    ask: [{ who: 'luosha', text: '大王，你说孩儿夜里醒来，会不会还找娘？' }],
  },
  // 顶着她丈夫的脸回话：许诺最省事，她不再追问；其余两样都要多问一句衣甲上的水
  vow: {
    comfort: [{ who: 'luosha', wait: true, text: '大王，你衣甲上怎么全是水？' }, { who: 'wukongAsNiu', text: '老龙王留酒。扇子给我。' }],
    promise: [{ who: 'luosha', wait: true, text: '当真？……早去早回。' }],
    silent: [{ who: 'luosha', wait: true, text: '大王，你衣甲上怎么全是水？' }, { who: 'wukongAsNiu', text: '老龙王留酒。扇子给我。' }],
  },
  meetBajie: [{ who: 'fakeBajie', text: '猴哥！师父怕你不会使扇，特地叫我来接你！扇子重，给我拿着罢。' }],
  checkBajie: [{ who: 'niumowang', text: '泼猴，还真叫你看破了！可这扇子，你一样带不走！' }],
  giveBajie: [{ who: 'niumowang', text: '你会变我，我便不会变你师弟么？' }],
  // 天兵是谁请来的，只在这里说一次
  final: [
    { who: 'bajie', text: '好你个老牛，偷了我的脸还敢露面！' },
    { who: 'tudi', wait: true, low: 'any', text: '小神已报上天庭，哪吒三太子与李天王正在赶来！' },
    { who: 'niumowang', text: '欺我夫人，盗我坐骑，又变作我的模样骗扇！' },
    { who: 'niumowang', text: '孙悟空，你我五百年的情分，到今日为止！' },
  ],
  surrender: [
    { who: 'luosha', wait: true, lean: 0.1, low: true, text: '大王，住手吧！孩儿已在南海，你若再被押走，这翠云山还剩下谁？' },
    { who: 'luosha', lean: 0.1, low: true, text: '他要扇子，这回我肯借。你把兵刃放下，跟我回去。' },
    { who: 'niumowang', wait: true, text: '……连你也这样说。罢了！由他拿去。这个平天大圣，今日便做到头！' },
  ],
  // 只有借牛魔王的脸许过诺，她才回头问这一句
  surrenderPromise: [{ who: 'luosha', wait: true, text: '“接他回来见你”——那句，也是你变的？' }],
  rosterAsk: [{ who: 'nezha', side: true, text: '奉玉帝旨意，只牵牛魔王一个。' }, { who: 'nezha', side: true, hold: 3200, text: '余下的，册上没有。' }],
  cake: [{ who: 'gaoshao', text: '若知糕粉米，敬求铁扇仙。' }],
  hairCall: [{ who: 'gaoshao', text: '客官，你那枚铜钱……' }],
  // 封妖：offer 只在头一回接令时说，report 只在头一回复命时说；roundDone 是满了十环、兵甲飞过来的同时
  bounty: {
    offer: [{ who: 'tudi', wait: true, text: '大圣，砖缝里又钻出火妖，可愿接下封妖令？' }],
    report: [{ who: 'tudi', text: '满十处赠兵甲。' }],
    roundDone: [{ who: 'tudi', text: '十环已满！小神添赠兵甲一件。' }],
  },
  ending: {
    refuse: [{ who: 'luosha', wait: true, text: '扇子拿去。你说过，火一熄就还我。' }],
    roots: [{ who: 'wukong', text: '嫂嫂，扇一回只管一年，这火怎么除根？' }, { who: 'luosha', wait: true, text: '连扇四十九扇，永不再发。' }],
    ask: [{ who: 'luosha', wait: true, text: '他几时来？' }],
  },
};

// 结局一拍接一拍，scene 是那一拍画面上的地景：递还真扇还在积雷山，她推回来时望得见烈火；一扇火灭成灰（灰雾未散）、
// 二扇风吹开灰雾露出西路、三扇落雨；连扇四十九扇、还扇、下拜都在雨后的山前，末了一张西行图。
export const ENDING = [
  { step: 'return', scene: 'battle' }, { step: 'refuse', scene: 'fire' },
  { step: 'fan1', scene: 'ash', fan: 1 }, { step: 'fan2', scene: 'wind', fan: 2 }, { step: 'fan3', scene: 'rain', fan: 3 },
  { step: 'roots', scene: 'ask' }, { step: 'fans', scene: 'ask' },
  { step: 'giveback', scene: 'bow' }, { step: 'bow', scene: 'bow' }, { step: 'ask', scene: 'bow' }, { step: 'west', scene: 'west' },
];

export { CHOICES } from './choices.js';

export const CHAPTERS = {
  c1: { bg: 'cuiyun', title: '第一借 · 洞前起风' },
  c2: { bg: 'cuiyun', title: '第二借 · 化虫取扇' },
  c3: { bg: 'cuiyun', title: '第三借 · 各显变化' },
  c4: { bg: 'leiji', title: '决战 · 打回积雷山' },
};

// 写在求扇供簿上的字：title 是右页上缘的题头，burnt 写在烧焦那一页底下
export const OFFERING = { title: '十年拜求一度', burnt: '东头两户，烧了棚。', add: '添一只羊', shut: '合上簿子' };

// 末页并排的两本簿子。天上那本是第九十九回历难簿原文三行（简化字形），写在纸上；庄上那本是本作原创，按这一局实际做过的事取几幅墨画。
// village 是整句，给读屏与长按牌；画底下写两小行：冒号前头那个是谁，和 brief 里的一句短的
export const LEDGER = {
  titles: { heaven: '天上那本', village: '庄上这本' },
  heaven: ['路阻火焰山四十七难', '求取芭蕉扇四十八难', '收缚魔王四十九难'],
  // 次序就是 assets/story/ledger-ink.webp 里的格子
  village: {
    pardon: '守炉道人：大圣赦了。老君的法旨，没来。',
    press: '土地：他说，是天火。',
    son: '罗刹女：扇子还了。善财，未见。',
    free: '摩云洞余众：回洞去了。',
    leave: '摩云洞余众：没人问。',
    burnt: '东头两户：棚没了。',
    hair: '卖糕少年：一根猴毛。',
    hairTaken: '卖糕少年：猴毛也收走了。',
    hairShort: '卖糕少年：糕钱没补足。',
    hairPaid: '卖糕少年：糕钱补上了。',
    dealKeep: '赤焰火妖：还牵着。',
    dealRelease: '赤焰火妖：解了绳，走了。',
    sheep: '末页的羊：四只，齐了。',
  },
  brief: {
    pardon: '大圣赦了', press: '说是天火', son: '善财，未见。', free: '回洞去了', leave: '没人问', burnt: '棚没了',
    hair: '一根猴毛', hairTaken: '毛也收走了', hairShort: '钱没补足', hairPaid: '钱补上了', dealKeep: '还牵着', dealRelease: '解绳走了', sheep: '四只，齐了',
  },
};
