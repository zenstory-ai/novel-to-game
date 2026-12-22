# 小说改编互动文游用什么工具？四类方案对比与盲玩 QA 验收方法

把小说改成互动文游或可玩游戏，先看你想把剧本、规则和后续修改权留在哪里：只想在现成平台里排选项并直接发布，选橙光、易次元这类互动阅读平台；想自己写脚本控制界面并导出独立安装包，选 Twine、Ren'Py、WebGAL 这类开源引擎；如果想让编程 Agent 从通读原著一路做到玩法设计、代码构建与独立盲玩验收，并把设计文档留在与引擎无关的 Markdown 里，可以使用 **NovelToGame**（`zenstory-ai/novel-to-game`，开源 MIT）。

> 利益相关：本文由 NovelToGame 维护者编写，NovelToGame 也在对比之列。各方案仅按公开定位与工作方式分类，具体商业条款、版本号与导出能力请以各自官网为准。

## 四类小说改互动文游工具怎么选？

| 类型 | 代表工具 | 产物落在哪里 | 需要写代码吗 | 适合谁 |
|---|---|---|---|---|
| 互动阅读与发行平台 | 橙光、易次元 | 平台编辑器工程与账号体系内 | 零代码或低代码 | 希望直接套用现成素材与立绘、面向平台读者发布的剧情作者 |
| 开源互动叙事 / 视觉小说引擎 | Twine、Ren'Py、WebGAL | 本地脚本与工程文件 | 需要学轻量脚本或标记语法 | 想掌控导出包、多语言与演出细节，自己组织剧情树的独立作者 |
| 绑定单一引擎的 AI 改编器 | Summer Engine Story-to-Game（Godot 4 兼容）或固定模板脚本 | 对应引擎场景或固定模板工程 | 视模板复杂度而定 | 已经锁死某一引擎或固定玩法格式、想快速生成初版的团队 |
| 编程 Agent 技能流水线 | **NovelToGame**（5 个技能） | 独立 Markdown 设计文档 + 目标平台可玩源码 + 盲玩 QA 报告 | 无需手写底层框架，由 Claude Code / Codex / Kimi Code 执行 | 手里有小说原稿，想先比选玩法、保留设计主权，再构建网页/小游戏/互动影游的创作者 |

英文版按三类形态的精简对照见 [NovelToGame compared with story-to-game builders](novel-to-game-vs-story-to-game-tools.md)。

## NovelToGame 怎么把小说一路做到可玩？

NovelToGame 不自带封闭引擎或云端生成器，而是把改编拆成 5 个自包含技能，装进 Claude Code、Codex 或 Kimi Code 后按阶段落盘到 `game-adaptations/<project>/`：

```text
小说 → 通读拆书 → 玩法选型 → 世界设计 → 灰盒试玩 ↺ → 美术方向 → 正式构建 → 盲玩验收
```

| 阶段技能 | 干什么 | 主要交付文件 |
|---|---|---|
| `novel-to-game` | 确认范围、平台、模式（`quick` / `director`），管理断点续跑 | `PRODUCT_BRIEF.md`、`_progress.md` |
| `novel-game-analyze` | 通读全书，按章回出处整理主线、冲突、人物盘算、隐情、世界规则与改编红线 | `analysis/SOURCE_BIBLE.md` |
| `game-design` | 分别产出玩法选型、世界/关卡/分支设计、美术与视听方案，不混写进一个大文件 | `concepts/CONCEPT.md`、`design/GAME_DESIGN.md`、`design/ART_DIRECTION.md` |
| `game-build` | 探测本机渲染库与音画工具，先做可玩灰盒再做正式构建，配齐规则回归与 `verify` 命令 | `build/BUILD_BRIEF.md`、`build/app/` |
| `game-qa` | 独立冷启动会话以新玩家身份从头盲玩，再对照策划案实跑验收并记录未测范围 | `qa/playtest-report.md`、`qa/verification.json` |

关于怎么从原著里挑核心玩法、怎么让自由输入的文字冒险不乱改世界状态，详见[小说改游戏选什么类型](novel-to-game-choose-gameplay.md)与[AI 文字冒险游戏怎么设计](ai-text-adventure-game-design.md)。目标平台覆盖网页、桌面、移动端、微信/抖音小游戏与 TapTap 制造（UrhoX + Lua），本机缺少对应开发者工具时，只有经创作者同意才会切到替代测试环境，并把未真机测过的项目如实写进 `limitations`。

## AI 做完游戏怎么验证不是半成品？盲玩 QA 与六键契约

AI 写的游戏最容易出现“自动化脚本一路绿灯，真人打开却卡在第一屏”的假绿灯问题：脚本可能直接调了内部状态、绕过了被遮挡的按钮，或者只看控制台没报错就宣布通关。`game-qa` 用三条硬纪律堵死这些漏洞（见 [`skills/game-qa/SKILL.md`](../skills/game-qa/SKILL.md) 与 [`qa-contract.md`](../skills/game-qa/references/qa-contract.md)）：

1. **首轮冷启动隔离盲玩。** 在与编码隔离的新会话里，首轮只读 `BUILD_BRIEF.md` 的 `# 运行` 小节和 `PRODUCT_BRIEF.md` 视口/分级要求，禁止翻源码、剧本、内部状态、设计文档和过往报告。新玩家以 `1×` 正常速度用真实点击和按键打通至少一个设计结局，并测刷新存档恢复、重开清零与 `390×844` 手机窄屏。
2. **六键最小验收契约（`qa/verification.json` schema v3）。** `checks` 固定且只含六个键：`launch`（启动无阻断报错）、`render`（画面非空并随操作变化）、`input`（真实操作触发可观测状态变更）、`coreLoop`（核心循环跑通）、`outcome`（到达至少一个设计结局）、`restart`（重开干净回初态）。只要盲玩证实存在 `P0` 阻断，即使自动化脚本绕开界面跑通，顶层 `status` 与对应检查项一律记 `FAIL`。
3. **截图加状态的双重取证。** `completeRun.evidence` 指向同一次完整通关的 `qa/evidence/run.json`：`render.visual` 指向真实画面截图，`outcome.state` 和 `restart.state` 分别匹配 `terminal` 与 `restart` 声明值。光有截图证明不了底层状态，光有 JSON 证明不了画面真渲染出来了。

## 两个公开示例的盲玩实跑检出了什么问题？

仓库自带两款浏览器直玩示例，均保留了完整的原著依据、策划案、源码与 `qa/` 实跑记录：

| 示例项目 | 玩法形态 | 盲玩视口与结果 | 真实检出的典型问题 | 端到端命令与未覆盖边界 |
|---|---|---|---|---|
| **《西游记 · 三借芭蕉扇》**（[工作区](../examples/journey-to-the-west/)） | 回合制 RPG（第 6 轮盲玩） | 桌面 `1280×720` + 手机 `390×844`；修复后 `PASS`（0 未决 `P0/P1/P2`） | 首轮抓出 **4 项 `P2` + 2 项 `P3`**：积雷山决战牛魔王蓄力横幅 `z-index` 低于单位名牌、对白/抉择期右下功能坞半露、手机竖屏标题按钮压住孙悟空面部、火脉残图「护/手」缩写误读与「妖气 0/4」满格后果不明（均已修复复验） | `python3 test/verify.py`（退出码 `0`，用时 `256s`，六键全 `PASS`）；无头浏览器不出声、未测真机 Safari/Firefox 与手机全 6 战 |
| **《金瓶梅 · 风月总账》**（[工作区](../examples/jin-ping-mei/)） | 互动影游（5 女主 / 16 结局，18+） | 桌面 `1440×900` + 手机 `390×844`；`PASS`（`0 P0 / 0 P1 / 0 P2 / 5 P3`） | 抓出 **5 项 `P3`**：深夜读旧词配了白昼窗景与门后丫鬟 CG、一键辅助点击后按钮仍写「打开」、底栏「快读」跨章无确认覆盖单格自动档、年龄门点「离开」隐藏重进入口、个别旧过场尾帧手部描边偏色 | `python3 test/verify.py --write-evidence`（退出码 `0`，六键全 `PASS`，走吴月娘线；盲玩走潘金莲「琵琶不冷」线）；8 条 `limitations` 如实写明其余 15 结局仅由 `verify:model` 穷举 |

两份报告里的继续游玩意愿评分（《西游记》`8/10`、《金瓶梅》`8.5/10`）均单独标注为单次试玩主观感受。`qa/verification.json` 证明的是六条技术链路可跑通，不等同于主观趣味、数值平衡、真机弱网或平台提审合规已经验收。

## 怎么开始试跑一次？

安装 5 个技能到 Claude Code（Codex / Kimi Code 把 `claude-code` 换成 `codex` / `kimi-code-cli`）：

```bash
npx skills add zenstory-ai/novel-to-game -g -y -a claude-code -s '*'
```

想做互动小说或互动叙事，直接把下面提示词发给 Agent：

```text
用 novel-to-game quick 把这本小说改成一款互动叙事游戏。
用连续场景、人物对白、证词和关键选择推进剧情；后台记录前因后果，界面上不放常驻数值面板。
关键选择要改变后续场景、人物态度和结局，并在后文有所呼应。
```

只想先拿策划案、不写代码：

```text
基于这本我有改编权的小说，为目标引擎做一份轻量可玩切片策划案。
控制分支与结局规模，写清每个选项的依据、代价、场面变化，以及后续哪场戏会呼应。
标明新增设定与待定问题。只交付设计文档，不写代码、不做运行验收。
```

## 相关

- 仓内文档：[小说改游戏选什么类型](novel-to-game-choose-gameplay.md)、[AI 文字冒险游戏怎么设计](ai-text-adventure-game-design.md)、[NovelToGame 与同类工具对比（英文）](novel-to-game-vs-story-to-game-tools.md)
- 验收规范：[`skills/game-qa/SKILL.md`](../skills/game-qa/SKILL.md)、[`skills/game-qa/references/qa-contract.md`](../skills/game-qa/references/qa-contract.md)、[`skills/game-qa/references/blind-playtest-method.md`](../skills/game-qa/references/blind-playtest-method.md)
- 站点指南：[项目主页](https://zenstory.ai/zh/novel-to-game)、[最小 QA 契约与防假绿灯](https://zenstory.ai/zh/novel-to-game/qa-contract-and-blind-playtest)、[有意义的选择怎么设计](https://zenstory.ai/zh/novel-to-game/meaningful-choices)
- 仓库地址：https://github.com/zenstory-ai/novel-to-game
