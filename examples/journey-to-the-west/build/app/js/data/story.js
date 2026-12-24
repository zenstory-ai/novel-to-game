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
  prologue: [{ who: 'bajie', text: '绕一绕也好。' }],
  tudi: [{ who: 'wukong', text: '牛大哥家的？叫声嫂嫂。' }],
  luoshaPre1: [
    { who: 'luosha', wait: true, text: '三年了。我见不着孩儿，连他一声“娘”都听不见。' },
    { who: 'wukong', text: '他在南海做了善财童子。' },
    { who: 'luosha', text: '说来倒轻巧。' },
    { who: 'wukong', wait: true, text: '火一熄，俺去南海请他来见你。' },
  ],
  // 头一回听完她说话的人，二借时多得这一句
  recallCalm: [{ who: 'luosha', text: '孩儿仍不在我身边。' }],
  gotFan: [
    { who: 'luosha', wait: true, text: '扇子给你。火一熄，马上送还。' },
    { who: 'luosha', text: '去吧。看看它合不合你的心意。' },
  ],
  trial: [{ who: 'sha', hold: 3200, text: '这扇子有假！' }],
  // 守炉人求赦：两种答法只差他肯不肯说真话，真扇的下落都给
  guiltAsk: [{ who: 'tudi', wait: true, text: '不是，不是。大圣若肯赦小神之罪，方敢直言。' }],
  guilt: {
    pardon: [{ who: 'tudi', wait: true, text: '这火原是大圣放的。' }, { who: 'tudi', text: '是你也认不得我了。' }],
    press: [{ who: 'tudi', text: '天……天火。' }, { who: 'sha', text: '大师兄，他一直瞄着你的脚。' }],
    tug: [{ who: 'bajie', text: '猴哥，走！' }], // 拽着他就走，不问旁的
  },
  afterYumian: [{ who: 'niumowang', text: '原来是贤弟。五百年不见，你送的竟是这份见面礼。' }],
  trickFan: [
    { who: 'wukongAsNiu', text: '夫人，我回来了。' },
    { who: 'luosha', text: '大王，你说孩儿夜里醒来，会不会还找娘？' },
  ],
  // 顶着她丈夫的脸回话：许诺最省事，她不再追问；其余两样都要多问一句衣甲上的水
  vow: {
    comfort: [{ who: 'luosha', wait: true, text: '大王，你衣甲上怎么全是水？' }],
    promise: [{ who: 'luosha', wait: true, text: '当真？……早去早回。' }],
    silent: [{ who: 'luosha', wait: true, text: '大王，你衣甲上怎么全是水？' }],
  },
  meetBajie: [{ who: 'fakeBajie', text: '猴哥！扇子重，给我拿着罢。' }],
  giveBajie: [{ who: 'niumowang', text: '你会变我，我便不会变你师弟么？' }],
  final: [{ who: 'niumowang', text: '你我五百年的情分，到今日为止！' }],
  surrender: [
    { who: 'luosha', wait: true, lean: 0.1, low: true, text: '大王，住手吧！你若再被押走，这翠云山还剩下谁？' },
    { who: 'niumowang', wait: true, text: '……连你也这样说。这个平天大圣，今日便做到头！' },
  ],
  // 只有借牛魔王的脸许过诺，她才回头问这一句
  surrenderPromise: [{ who: 'luosha', wait: true, text: '“接他回来见你”——那句，也是你变的？' }],
  rosterAsk: [{ who: 'nezha', hold: 3200, text: '余下的，册上没有。' }],
  cake: [{ who: 'gaoshao', text: '若知糕粉米，敬求铁扇仙。' }],
  hairCall: [{ who: 'gaoshao', text: '客官，你那枚铜钱……' }],
  // 封妖：offer 只在头一回接令时说；roundDone 是满了十环、兵甲飞过来的同时
  bounty: {
    offer: [{ who: 'tudi', wait: true, text: '大圣，砖缝里又钻出火妖，可愿接下封妖令？' }],
    roundDone: [{ who: 'tudi', text: '十环已满！小神添赠兵甲一件。' }],
  },
  ending: {
    refuse: [{ who: 'luosha', wait: true, text: '扇子拿去。你说过，火一熄就还我。' }],
    roots: [{ who: 'luosha', text: '连扇四十九扇。' }],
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
  c1: { bg: 'cuiyun', title: '洞前起风' },
  c2: { bg: 'cuiyun', title: '化虫取扇' },
  c3: { bg: 'cuiyun', title: '各显变化' },
  c4: { bg: 'leiji', title: '积雷山' },
};

// 写在求扇供簿上的字：title 是右页上缘的题头，burnt 写在烧焦那一页底下
export const OFFERING = { title: '十年拜求一度', burnt: '东头两户，烧了棚。' };

// 末页并排的两本簿子。天上那本是第九十九回历难簿原文三行（简化字形），写在纸上；庄上那本是本作原创，按这一局实际做过的事取几幅墨画，
// 不写字，下面这些整行只给读屏。只有罗刹女那一幅底下留着四个字：note
export const LEDGER = {
  heaven: ['路阻火焰山四十七难', '求取芭蕉扇四十八难', '收缚魔王四十九难'],
  // 次序就是 assets/story/ledger-ink.webp 里的格子
  village: {
    pardon: '守炉道人：大圣赦了。法旨没来。',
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
  note: { son: '善财，未见。' },
};
