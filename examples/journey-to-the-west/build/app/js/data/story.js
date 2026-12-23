// 玩家读到的剧情与提示文案（简体中文）。who 为 null 是旁白；pose、ear 是说话人与听话人的身段（见 data/poses.js 的 TALK_POSES）；
// figure：旁白说的是谁手上的动作，就让谁站着；reveal：旁白说到这一句，头一位当面变成后一位。

export const SPEAKERS = {
  wukong: { name: '孙悟空', art: 'wukong' }, tang: { name: '唐僧', art: 'tang' }, bajie: { name: '猪八戒', art: 'bajie' },
  sha: { name: '沙悟净', art: 'sha' }, tudi: { name: '土地', art: 'tudi' }, luosha: { name: '罗刹女', art: 'luosha' },
  niumowang: { name: '牛魔王', art: 'niumowang' }, lingji: { name: '灵吉菩萨', art: 'lingji' }, shibi: { name: '侍婢', art: 'shibi' },
  huobao: { name: '赤焰火妖', art: 'huobao' }, yumian: { name: '玉面公主', art: 'yumian' }, yaojiang: { name: '摩云洞妖将', art: 'yaojiang' },
  fakeBajie: { name: '猪八戒', art: 'bajie' }, nezha: { name: '哪吒三太子', art: 'nezha' }, gaoshao: { name: '卖糕少年', art: 'gaoshao' },
  laozhe: { name: '庄上老者', art: 'laozhe' },
  luoshaHome: { name: '罗刹女', art: 'luosha_home' }, // 以为是丈夫回来：收了双剑，两手空着相迎；说到扇子才取出来捧着（give）
  // 悟空变作牛魔王骗扇：名牌与立绘都按变出来的模样，免得画面上还是悟空本相
  wukongAsNiu: { name: '「牛魔王」（悟空所变）', art: 'niumowang' },
};

const FINAL_COMMON = [
  { who: 'bajie', text: '好你个老牛，偷了我的脸还敢露面！猴哥闪开，看老猪筑他九个窟窿！' },
  { who: 'tudi', text: '大圣，莫让他拖住！小神已报上天庭，哪吒三太子与李天王正在赶来！' },
  { who: 'niumowang', text: '欺我夫人，盗我坐骑，又变作我的模样骗扇！孙悟空，你我五百年的情分，到今日为止！' },
];

export const STORY = {
  prologue: [
    { who: null, text: '师徒一路西行，来到八百里火焰山。热风卷着火星扑面，前路已叫烈焰封死。' },
    { who: 'tang', text: '悟空，还没到山脚，衣裳便湿透了。这片火海，该从哪里过去？' },
    { who: 'bajie', text: '师父，这火可不认人。依老猪看，绕一绕也好，总强过连人带行李一并烤了。' },
    { who: 'wukong', text: '又说泄气话！前面有座土地庙，俺去问个明白。' },
  ],
  tudi: [
    { who: 'tudi', text: '大圣留步！小神正是此山土地。这火烧了整整八百里，便是铁打的身子也挨不住。' },
    { who: 'tudi', text: '要开西路，得去翠云山芭蕉洞借扇。那扇一扇息火，二扇生风，三扇落雨；这里的百姓十年求得一扇，扇一回也只收一年五谷。' },
    { who: 'wukong', text: '这扇子在谁手里？俺去借来。' },
    { who: 'tudi', text: '主人是铁扇仙，也叫罗刹女——牛魔王的夫人，红孩儿的母亲。红孩儿被观音收去以后，她见不着孩子，只怕不会给大圣好脸色。' },
    { who: 'wukong', text: '原来是牛大哥家里。俺与他五百年前拜过把子，叫一声嫂嫂，借三日也就是了。' },
    { who: 'tudi', text: '大圣莫急。庄南那条山路通翠云山。见了罗刹女，先把话说软些；她若举起扇子，可千万小心。' },
  ],
  tudiAgain: [{ who: 'tudi', text: '芭蕉洞从庄南的山路上去。大圣记着，先开口借，莫一上来便动棒。' }],
  luoshaPre1: [
    { who: 'luosha', text: '孙悟空？你竟敢走到我门前来。' },
    { who: 'luosha', ear: 'low', text: '三年了。我见不着孩儿，连他一声“娘”都听不见——这笔账，我日日都记着。' },
    { who: 'wukong', text: '嫂嫂，红孩儿如今在观音座前做善财童子，总好过守着火云洞做妖王。' },
    { who: 'luosha', ear: 'low', text: '“善财童子”四个字，说来倒轻巧。你得了正果的名，我却没了膝前的孩子。今日还想来借我的扇？' },
    { who: 'wukong', text: '嫂嫂要见令郎，有何难处？扇子先借俺三日，火一熄，俺去南海请他来见你，扇子一并奉还。' },
    { who: 'luosha', text: '三日？我连一个字也不信。想拿扇子，先过了我这双剑！' },
  ],
  approachCalm: [
    { who: 'wukong', pose: 'low', text: '嫂嫂这三年如何熬过，俺听明白了。沙师弟，先把阵脚站稳！' },
    { who: 'sha', text: '大师兄只管应敌。我守中路，二师兄照看两翼。' },
  ],
  approachRush: [
    { who: 'wukong', text: '话已说尽，嫂嫂仍要动剑，俺便先试试这洞门前的剑法！' },
    { who: 'bajie', text: '猴哥又抢在头里！后头的师父行李，还得老猪去顾。' },
  ],
  // 一扇出手之前她先开口；扇起来的样子场上演着，不再用旁白说一遍
  blowDare: [{ who: 'luosha', text: '齐天大圣，也站稳了再说大话！' }],
  blowAway: [
    { who: 'wukong', text: '好扇子！这不是寻常风，顶着回去只会再吃一扇。' },
    { who: 'wukong', text: '对了，灵吉菩萨手里有颗定风丹。俺去小须弥山借来，再同她分说！' },
  ],
  lingji: [
    { who: 'lingji', text: '大圣匆匆而来，想必已经见识过芭蕉扇的风了。' },
    { who: 'wukong', text: '正是！一扇把俺送出五万里。菩萨，把定风丹借俺一用。' },
    { who: 'lingji', text: '我这里有定风丹，也有一幅避火锦。丹能定住身形，不受神风妖丝迟滞；锦能隔去烈焰，护你们穿行火海。' },
    { who: 'lingji', text: '两件都交给你，只是上阵时只能带一件，阵外可随时换。眼前是罗刹女的扇，前面是八百里火焰山——大圣自己掂量。' },
  ],
  luoshaPre2: {
    dingfengdan: [
      { who: 'luosha', text: '一扇没叫你长记性，还敢回来？' },
      { who: 'wukong', text: '嫂嫂，俺又来借扇了。你只管扇，看今日吹不吹得动！' },
      { who: null, text: '罗刹女连挥数扇，阴风卷得山石乱滚。悟空含着定风丹，钉在洞前，半步未退。' },
      { who: 'luosha', text: '竟定得住我的风……侍婢，随我上！' },
    ],
    bihuojin: [
      { who: 'luosha', text: '一扇没叫你长记性，还敢回来？' },
      { who: 'wukong', text: '嫂嫂，俺又来借扇了。今日便再领教几回！' },
      { who: null, text: '阴风接连压来，悟空翻着筋斗跌出老远。他裹紧避火锦，爬起又冲回洞前。' },
      { who: 'luosha', text: '甩也甩不掉……侍婢，随我上！' },
    ],
  },
  recallCalm: [
    { who: 'luosha', ear: 'low', text: '上回来，你肯站着听完我的话；可听过便算了么？孩儿仍不在我身边。' },
    { who: 'wukong', pose: 'low', text: '俺应过的话，俺记着。扇子先借来。' },
  ],
  recallRush: [
    { who: 'luosha', text: '上回来只顾抢先挥棒，今日又来逞强。你纵快过双剑，可快不过我的扇风。' },
    { who: 'wukong', text: '嫂嫂骂完了，扇子还是要借。' },
  ],
  wukongPlan: [{ who: 'wukong', text: '（扇子硬抢不来。等她斗得气喘，俺老孙变个蟭蟟虫，钻进她肚里去！）' }],
  intoBelly: [
    { who: null, text: '罗刹女气息一乱，悟空已化作蟭蟟虫，趁她张口换气钻入腹中。' },
    { who: 'luosha', pose: 'down', text: '疼死我了！叔叔快住手……我把扇子给你！' },
    { who: 'wukong', ear: 'down', text: '早借不就省事了？俺熄了火，立刻回来还你！' },
    { who: 'luosha', pose: 'give', text: '出来！扇子给你。火一熄，马上送还。' },
  ],
  // 没变虫、硬打到她认输：没有「出来」可喊
  luoshaYield: [
    { who: 'luosha', pose: 'hit', text: '罢了，罢了……再打下去，这洞门也要叫你拆了。' },
    { who: 'luosha', pose: 'give', text: '扇子拿去。火一熄，马上送还。' },
  ],
  gotFan: [
    { who: 'wukong', ear: 'give', text: '俺老孙说到做到。' },
    { who: null, text: '罗刹女递来芭蕉扇，手指仍扣着扇柄。她看了悟空一眼，这才松开。' },
    { who: 'luosha', pose: 'home', text: '去吧。看看它合不合你的心意。' },
    { who: 'wukong', text: '师父，扇子借到了！且看俺去火口，开出一条西路！' },
  ],
  trialEmber: [
    { who: 'wukong', text: '且慢。先拿路旁这簇小火试一试，莫把整座山都惊动了。' },
    { who: 'sha', text: '火苗迎风反涨——这扇子有假。大师兄快收手，山口的地火已经翻动了。' },
    { who: 'tudi', pose: 'low', text: '虽未催旺大火，砖缝里的火兵也闻风醒了！大圣，先护住西路！' },
  ],
  trialFull: [
    { who: 'wukong', text: '师父且看，俺老孙一扇开出西路！' },
    { who: 'bajie', pose: 'hit', text: '猴哥，火不曾低，怎么反往咱们脚边蹿？快收了扇子！' },
    { who: 'tudi', pose: 'low', text: '这是假的！这一扇催旺了地火，火兵借着火势，更凶了！' },
  ],
  trialKnown: [
    { who: 'wukong', text: '这扇子俺在路上试过了，越扇火越旺，是把假货。罗刹女松手前那一眼，原来是这个意思。' },
    { who: 'tudi', text: '大圣既已识破，便莫再扇。只是方才那阵火气，已把砖缝里的火兵惊出来了！' },
  ],
  // 守炉人求赦：两种答法只差他肯不肯说真话，真扇的下落都给
  guiltAsk: [
    { who: 'wukong', text: '火兵退了。土地，这火莫不是老牛放的？' },
    { who: 'tudi', pose: 'bow', text: '不是，不是。大圣若肯赦小神之罪，方敢直言。' },
  ],
  guilt: {
    pardon: [
      { who: 'tudi', pose: 'bow', text: '这火原是大圣放的。当年你蹬倒丹炉，落下几块砖，砖里有余火。' },
      { who: 'tudi', pose: 'bow', ear: 'low', text: '小神那时在炉边当值。老君怪我失守，贬来守这山。大圣认不得我了。' },
      { who: null, text: '悟空半信不信，低头看了看自己的脚。' },
    ],
    press: [
      { who: 'tudi', pose: 'bow', text: '天……天火。小神也不知是谁放的。' },
      { who: null, text: '土地的头伏得更低了。' },
    ],
  },
  dealKeep: [{ who: 'wukong', text: '既肯收住野性，便随俺们走。往后出力，不许再借火伤人。' }],
  dealRelease: [
    { who: 'huobao', text: '火脉外头有条旧退路。若撞上巡穴的妖气，贴着冷砖走，能避过一回。' },
    { who: 'wukong', text: '这条路俺记下了。去吧，莫再替妖王守火。' },
  ],
  // 真扇的下落两路都给；接话的人不同：赦了，悟空还没作声，八戒岔开；举棒，悟空自己接着赶路
  huntLead: {
    pardon: [{ who: 'bajie', text: '猴哥，走罢。真扇在哪儿，你倒是问呀。' }],
    press: [{ who: 'wukong', text: '不知便罢。真扇在谁手里？' }],
  },
  fanWhere: [{ who: 'tudi', text: '还在罗刹女手里，她只听牛魔王的。老牛如今住在积雷山摩云洞。' }],
  huntIntro: [
    { who: 'tudi', text: '大圣再看这个。火炎校尉掉下一角残图，上面五脉交错，像是那些巨砖落地时压住的一处旧藏。' },
    { who: 'sha', text: '图上只画地脉，没画凶险。拿够了就走，别等妖气把退路封住。' },
  ],
  huntSafe: [{ who: 'bajie', text: '够了够了，袋子都沉了！再挖下去惊动妖穴，眼前这些也保不住。猴哥，走吧。' }],
  huntDeep: [{ who: 'wukong', text: '外面的收好了，深处也看了个遍。妖气还没围上来——收棒，走！' }],
  // 举棒问不出实话的，动身前由沙僧指一指那几块残砖；说破仍留给脚印
  footHint: [{ who: 'sha', text: '大师兄，土地方才回话，眼角一直瞄着你的脚。旁边那几块残砖，走之前不如去看一眼。' }],
  huntForced: [{ who: 'sha', text: '退路要合了！外层的行囊我护住了，深处的不要了。人先出去。' }],
  preYumian: [
    { who: null, text: '摩云洞外怪石交错，低云里不时传出兵刃碰响。' },
    { who: 'wukong', text: '牛大哥！五百年不见，老朋友到门前了！' },
    { who: 'yumian', text: '谁在洞外嚷？也不看看这里是什么地方。' },
    { who: 'wukong', text: '俺是孙悟空，来找牛魔王借一样东西。你叫他出来。' },
    { who: 'yumian', text: '大王正在歇息。你空着手上门，张口便要借东西，哪来的规矩？来人，把这无礼的猴子赶下山去！' },
    { who: 'yaojiang', text: '护住洞门！拿下他！' },
  ],
  afterYumian: [
    { who: 'yumian', text: '大王！这猴子一路打到洞门，你还不管么？' },
    { who: 'niumowang', text: '谁敢动我的人？……原来是贤弟。五百年不见，你送的竟是这份见面礼。' },
    { who: 'wukong', text: '牛哥，俺去翠云山借扇，你夫人闭门便打；到这里，又是你的人先动手。俺只为过山。' },
    { who: 'niumowang', text: '先欺我夫人，又闯我洞府，还把“借”字挂在嘴边？贤弟，今日先算清这笔账！' },
  ],
  // 小妖传话、老牛撂话都在他转身之前；人走了，悟空才自己打主意
  niuCalled: [
    { who: null, text: '棍棒正紧，一名小妖奔来传话：碧波潭老龙王已摆好酒席，催大王赴宴。' },
    { who: 'niumowang', text: '今日有客相候，没工夫与你耗。贤弟，这一棒先记着！把辟水金睛兽牵来，本王赴碧波潭吃酒去！' },
  ],
  niuLeaves: [
    { who: 'wukong', text: '碧波潭……他那头金睛兽倒能避水。老牛，你去吃酒，俺便跟去看看！' },
  ],
  pondIntro: [
    { who: null, text: '碧波潭下宴灯层层。牛魔王的坐骑拴在龙宫外廊。' },
    { who: 'wukong', text: '水深守严，得换个不起眼的模样摸进去。' },
  ],
  pondInsect: [
    { who: null, text: '蟭蟟虫刚入水便被暗流卷回岸边。' },
    { who: 'wukong', text: '身子太轻，得变个水里的东西。' },
  ],
  pondCrab: [{ who: null, text: '悟空化作螃蟹沉入潭底，沿途巡兵未加盘问。' }],
  pondRush: [
    { who: null, text: '老鼋喝问生面孔，巡守围来，悟空缩回暗处。' },
    { who: 'wukong', text: '差点露馅，等他们换岗再过。' },
  ],
  pondShift: [
    { who: null, text: '巡守交班，螃蟹贴影横至廊下——辟水金睛兽正拴在石柱旁，无人看守。' },
  ],
  pondSteal: [{ who: null, text: '蟹钳挑落缰绳。悟空现回本相，翻身上鞍冲破水门！' }],
  pondAway: [
    { who: 'wukong', text: '好坐骑，随俺走一趟！' },
  ],
  trickFan: [
    { who: null, text: '悟空骑着金睛兽赶回翠云山，变作牛魔王的模样，压低声音叫开芭蕉洞。' },
    { who: 'wukongAsNiu', text: '夫人，我回来了。那猴子纠缠半日，总算叫我赶走。扇子还在么？' },
    { who: 'luoshaHome', pose: 'give', text: '你回来就好。扇子在这里，你亲自收着吧，我再不想看见那猴子。' },
    { who: 'luoshaHome', pose: 'give', text: '他说孩儿在南海做善财童子……大王，你说他夜里醒来，会不会还找娘？' },
  ],
  // 顶着她丈夫的脸回话：许诺最省事，她不再追问；其余两样都要多问一句衣甲上的水
  vow: {
    comfort: [
      { who: 'luoshaHome', pose: 'give', text: '大王，你衣甲上怎么全是水？' },
      { who: 'wukongAsNiu', ear: 'give', text: '老龙王留酒。扇子给我。' },
    ],
    promise: [{ who: 'luoshaHome', pose: 'give', text: '当真？……扇子你拿着，早去早回。' }],
    silent: [
      { who: null, figure: { who: 'luoshaHome', pose: 'give' }, text: '她的手指仍扣着扇柄。' },
      { who: 'luoshaHome', pose: 'give', text: '大王，你衣甲上怎么全是水？' },
      { who: 'wukongAsNiu', ear: 'give', text: '老龙王留酒。扇子给我。' },
    ],
  },
  trickDone: [{ who: null, figure: { who: 'luoshaHome' }, text: '罗刹女把真扇交到“夫君”手里。悟空攥住扇柄，转身便走。' }],
  meetBajie: [
    { who: null, text: '悟空独自带着真扇下山。走不多远，却见八戒气喘吁吁地迎面跑来。' },
    { who: 'fakeBajie', text: '猴哥！师父怕你不会使扇，特地叫我来接你！扇子重，给我拿着罢。' },
    { who: 'wukong', text: '这呆子来得倒快……' },
  ],
  checkBajie: [
    { who: 'fakeBajie', text: '师父说……叫你拿到扇子，快些回去。' },
    { who: 'wukong', text: '不对。师父若打发八戒来，少不得先嘱咐他看好行李。你这呆子，是哪一头变的？' },
    { who: null, reveal: ['fakeBajie', 'niumowang'], text: '来人脸色一沉，翻身现出牛魔王本相。那老牛果然也会七十二变。' },
    { who: 'niumowang', text: '泼猴，还真叫你看破了！可这扇子，你一样带不走！' },
  ],
  giveBajie: [
    { who: null, reveal: ['fakeBajie', 'niumowang'], text: '悟空顺手递出扇子。来人一把攥住，笑声骤然变粗，翻身现出牛魔王本相。' },
    { who: 'niumowang', text: '泼猴，你会变我，我便不会变你师弟么？扇子归我了！' },
    { who: 'wukong', text: '只顾着扇子，倒让老牛钻了空子。哪里走！' },
  ],
  // 头一句由场上两人演着：护住的是他自己手里的扇子，丢了的是一棒挑回来的
  finalKept: [
    { who: null, text: '悟空护住真扇，与老牛一路斗回积雷山前。土地领着八戒、沙僧从山下赶来，师父留在后方。' },
    ...FINAL_COMMON,
  ],
  finalFooled: [
    { who: null, text: '悟空一路追到积雷山前，趁老牛转身迎战，一棒挑回真扇，心神却还未定。土地领着八戒、沙僧从山下赶来，师父留在后方。' },
    ...FINAL_COMMON,
  ],
  phase2: [{ who: null, text: '牛魔王伏地一吼，现出白牛真身。巨角挑开云层，四蹄踏裂山石。阵后的土地把拐杖往地上一顿，引来一口山间地气，要替众人稳住阵脚。' }],
  assist: [
    { who: null, text: '云头炮响。哪吒踏风火轮落阵，天兵四面合围封住山口。' },
    { who: 'nezha', text: '牛魔王，四路天罗已封，白牛休想脱身！' },
  ],
  surrender: [
    { who: 'luosha', pose: 'home', ear: 'low', text: '大王，住手吧！孩儿已在南海，你若再被押走，这翠云山还剩下谁？' },
    { who: 'luosha', pose: 'home', ear: 'low', text: '他要扇子，这回我肯借。你把兵刃放下，跟我回去。' },
    { who: 'niumowang', pose: 'down', ear: 'low', text: '……连你也这样说。罢了！由他拿去。这个平天大圣，今日便做到头！' },
  ],
  // 只有借牛魔王的脸许过诺，她才回头问这一句
  surrenderPromise: [
    { who: 'luosha', pose: 'home', ear: 'low', text: '“接他回来见你”——那句，也是你变的？' },
    { who: null, text: '悟空没有答。' },
  ],
  rosterAsk: [{ who: 'nezha', text: '奉玉帝旨意，只牵牛魔王一个。余下的，册上没有。' }],
  roster: {
    free: [{ who: null, text: '玉面公主扶着妖将，一步三回头。' }],
    leave: [{ who: null, text: '天兵收了阵。那些人还站在崖边。' }],
  },
  cake: [{ who: 'gaoshao', text: '若知糕粉米，敬求铁扇仙。客官慢用，烫。' }],
  hairCall: '客官，你那枚铜钱……',
  hair: {
    pay: [{ who: 'gaoshao', text: '多了，多了。糕粉也不值这些。' }],
    short: [{ who: null, text: '他把碎银数了一遍，揣进围裙。' }],
    take: [{ who: null, text: '他在围裙上擦了擦手，把担子往阴处挪了挪。' }],
  },
  ending: [
    { scene: 'battle', text: '白牛伏地收角。悟空把方才用过的真扇递还罗刹女。' },
    { who: 'luosha', text: '扇子拿去。你说过，火一熄就还我。' },
    { fan: 1, text: '悟空登上高坡，朝火焰山挥出第一扇。烈焰齐齐低头，八百里火光顷刻退去。' },
    { fan: 2, text: '第二扇生风。清风卷走灰烬，烧断的西路重新露了出来。' },
    { fan: 3, text: '第三扇落雨。雨脚越过山脊，焦黑的土缝里慢慢透出青色。' },
    // roots：这句之后由玩家亲手连扇四十九扇，扇完无字
    { who: 'wukong', text: '砖缝里又冒出火来。嫂嫂，扇一回只管一年，这火怎么除根？', roots: { who: 'luosha', text: '连扇四十九扇，永不再发。' } },
    { text: '次日清晨，悟空把扇子还到翠云山。罗刹女接过扇子，拜谢了他，又问：“他几时来？”' },
    { text: '师徒沿着雨后新开的山路继续西行。土地送到山脚，便不能再往前了。', scene: 'west' },
  ],
};

export const CHOICES = {
  approach: {
    title: '罗刹女双剑出鞘，如何迎战？',
    options: [
      { key: 'calm', label: '听完怨话，稳住阵脚', note: '前两回合全队减伤 15%' },
      { key: 'rush', label: '先试剑法，强攻破势', note: '前两回合悟空攻 +15%' },
    ],
  },
  treasure: {
    title: '灵吉授宝 · 择一随行',
    options: [
      { key: 'dingfengdan', label: '定风丹', art: 'dingfengdan', note: '全队速 +6 · 免疫迟滞' },
      { key: 'bihuojin', label: '避火锦', art: 'bihuojin', note: '全队火伤 -25%' },
    ],
  },
  fanTrial: {
    title: '借来的扇子，先往哪里试？',
    options: [
      { key: 'ember', label: '先试路边小火', note: '慢些，先看火头怎么走' },
      { key: 'full', label: '直扇火焰山口', note: '快，风正对着庄东头' },
    ],
  },
  guilt: {
    title: '土地伏在地上，不抬头', figure: { who: 'tudi', pose: 'bow' },
    options: [{ key: 'pardon', label: '“赦你，直说。”' }, { key: 'press', label: '举棒：“少啰嗦！”' }],
  },
  cake: {
    title: '热糕！刚出笼的热糕！', sub: '笼盖揭开一角，热气扑脸。',
    options: [{ key: 'pay', label: '付十两银子' }, { key: 'hair', label: '拔根毫毛，变个铜钱' }],
  },
  hair: {
    title: '他摊开手，掌心是一根猴毛',
    options: [{ key: 'pay', label: '补他二十两' }, { key: 'take', label: '收回毫毛' }],
  },
  vow: {
    title: '罗刹女等着“大王”回话', figure: { who: 'luoshaHome', pose: 'give' },
    options: [{ key: 'comfort', label: '“他不会受苦。”' }, { key: 'promise', label: '“我去南海，接他回来见你。”' }, { key: 'silent', label: '不答，只伸手要扇' }],
  },
  roster: {
    title: '摩云洞一众退到崖边，没人点他们的名',
    options: [{ key: 'free', label: '“都回洞去，门不拆你们的。”' }, { key: 'leave', label: '不接话，转身就走' }],
  },
  deal: {
    title: '被缚的火妖收住烈焰', figure: { who: 'huobao' },
    options: [
      { key: 'keep', label: '留在队中', note: '收作召唤兽参战' },
      { key: 'release', label: '解绳放归', note: '残图外层首避妖气' },
    ],
  },
  niu: {
    title: '牛魔王横过混铁棍，挡在洞前',
    options: [{ key: 'fight', label: '“牛哥，得罪了。”接棍', note: '当下就打' }, { key: 'ready', label: '先退开几步', note: '整顿行装，再来会他' }],
  },
  loot: {
    title: '摩云洞兵架 · 悟空择一',
    options: [
      { key: 'ruyibang_jing', item: 'ruyibang_jing', label: '点钢棒箍', note: '攻 +12 · 暴击 +5%' },
      { key: 'suozijia', item: 'suozijia', label: '锁子黄金甲', note: '防 +12 · 气血 +40' },
      { key: 'fengchiguan', item: 'fengchiguan', label: '凤翅紫金冠', note: '速 +8 · 暴击 +3%' },
    ],
  },
  pond1: {
    title: '如何潜进碧波潭？',
    options: [{ key: 'insect', label: '变蟭蟟虫' }, { key: 'crab', label: '变螃蟹' }],
  },
  pond2: {
    title: '宴席在即，怎么靠近？',
    options: [{ key: 'shift', label: '等换岗贴影潜行' }, { key: 'rush', label: '径直游进宴席' }],
  },
  bajie: {
    title: '八戒伸手来接扇子——',
    options: [{ key: 'check', label: '先问：师父原话怎么说？' }, { key: 'give', label: '把扇子递给师弟' }],
  },
};

// 战外对白的底景：说话的地方是哪里，就用哪里的图（灵吉在小须弥山，不在罗刹女洞府外）
export const STORY_BG = { lingji: 'xumi' };

// 二借交扇：化虫入腹得手与硬打到认输，各走各的台词，再接同一段交扇
export const fanHandover = (intoBelly) => [...(intoBelly ? STORY.intoBelly : STORY.luoshaYield), ...STORY.gotFan];

export const CHAPTERS = {
  c1: { bg: 'cuiyun', title: '第一借 · 洞前起风', sub: '第五十九回　唐三藏路阻火焰山　孙行者一调芭蕉扇' },
  c2: { bg: 'cuiyun', title: '第二借 · 化虫取扇', sub: '硬借不成，便钻进她肚里去借' },
  c3: { bg: 'huoyan', title: '第三借 · 各显变化', sub: '第六十回　牛魔王罢战赴华筵　孙行者二调芭蕉扇' },
  c4: { bg: 'leiji', title: '积雷山 · 决战', sub: '第六十一回　猪八戒助力败魔王　孙行者三调芭蕉扇' },
};

// 土地的封妖令
export const BOUNTY = {
  offer: '大圣，砖缝里又钻出火妖，可愿接下封妖令？',
  hunting: '火妖正在明处游走，大圣过去点它便是。',
  report: '大圣辛苦。还有一处火妖，接着去么？',
  roundDone: '十环已满！小神添赠兵甲一件，已入行囊。',
};

// 末页并排的两本簿子。天上那本是第九十九回历难簿原文三行（简化字形）；庄上那本是本作原创，按这一局实际做过的事取行
export const LEDGER = {
  heaven: { title: '天上那本', lines: ['路阻火焰山四十七难', '求取芭蕉扇四十八难', '收缚魔王四十九难'] },
  village: {
    title: '庄上这本',
    lines: {
      pardon: '守炉道人：大圣赦了。老君的法旨，没来。',
      press: '土地：他说，是天火。',
      son: '罗刹女：扇子还了。善财，未见。',
      leave: '摩云洞余众：没人问。',
      burnt: '东头两户：棚没了。',
      hair: '卖糕少年：一根猴毛。',
      hairTaken: '卖糕少年：猴毛也收走了。',
      dealKeep: '赤焰火妖：还牵着。',
      free: '摩云洞余众：回洞去了。',
      sheep: '末页的羊：四只，齐了。',
      hairShort: '卖糕少年：糕钱没补足。',
      hairPaid: '卖糕少年：糕钱补上了。',
      dealRelease: '赤焰火妖：解了绳，走了。',
    },
  },
};

export const SHOP_LINES = { gaoshao: '糕管饱，药管用，客官挑哪样？', laozhe: '兵器护甲，自家炉里打的。' };

// 战中精简指点：贴靠指令台顶栏，绝不遮挡主战场
export const COACH = {
  wukong1: '金克木：点【攻击】击罗刹女',
  bajie1: '点【法术】→「钉耙乱筑」',
  sha1: '点【防御】：减伤回蓝',
  ke: '金克木 ×1.5',
  round2: '上方为出手序，指令全开',
  weary: '罗刹女疲态：点【特技】变蟭蟟虫',
  burn: '地火伤非水：点【特技】变玄甲龟将',
  fan: '土地传音：真扇在【道具】（息火→生风→落雨）',
  heavy: '蓄力已锁定目标，请防御或保护',
};

// 结局第 i 句（从 0 数）时画面上是哪一层地景：头一句还在积雷山战场，罗刹女交扇那句看见烈火，一扇火灭成灰（灰雾未散）、二扇风吹开灰雾露出西路、三扇落雨，末两句一张还扇图、一张西行图；连扇四十九扇时仍在雨后地景里熄火根。
// 结局页按这条规则换图，回归据此核对字幕写到的火势与画面一致。
export function endingScene(i, lines = STORY.ending) {
  if (lines[i]?.scene) return lines[i].scene;
  if (i >= lines.length - 2) return 'farewell';
  const fan = Math.max(0, ...lines.slice(0, i + 1).map((l) => l.fan ?? 0));
  return ['fire', 'ash', 'wind', 'rain'][fan];
}
