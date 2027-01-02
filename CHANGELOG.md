# Changelog

All notable changes to NovelToGame are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html);
release dates use YYYY-MM-DD.

Sections use the six Keep a Changelog categories. A change that starts refusing
input which previously passed belongs under `Changed`, not `Fixed`.

## [Unreleased]

### Fixed

- 对齐两款示例的策划与构建说明同 v0.10.1 实机表现：《西游记》的 `BUILD_BRIEF.md`、`ART_DIRECTION.md` 与 `PRODUCT_BRIEF.md` 同步现行四角圆牌 HUD、脚下圆牌战斗交互、无名签伪装演出、亲手挥扇结局与民乐录音边界，清理两款示例设计及构建文档中的内部源码路径与旧返工流水账，`source/STORY_RESEARCH.md` 移除本地语料库表名与数字编号；`.clawhub/README.md` 同步每周对账周期。

## [0.10.1] - 2026-12-30

新增 2D 角色序列帧与发光特效的生产参考，灰盒试玩过关后锁定手感参数再换美术；两款示例画面重做，《西游记》改成先用画面和动作讲故事。两款示例的既有浏览器存档保持兼容，无需迁移。

### Added

- **《西游记 · 三借芭蕉扇》补上「这笔账算在谁头上」一条线**：火焰山的火是悟空当年蹬倒丹炉落下的，这件事从资料底稿走进玩法——土地要先求赦才敢说出实情，一根毫毛变的铜钱、直接扇火口的后果、变作牛魔王时许下的话都会在后面找回来；末尾由玩家亲手扇完四十九扇，天上与庄上两本账并排落幕。战斗规则与数值不变（[决策笔记](.agents/notes/implemented/feature/2026-12-22-xiyou-who-pays-kernel.md)）。

- **2D 角色序列帧与发光特效的生产参考**：`game-build` 新增按需读取的 [`sprite-and-vfx.md`](skills/game-build/references/sprite-and-vfx.md)，写明图生视频源片的四条硬约束（固定机位、纯色无影底、原地动作且首尾相接、四肢兵刃全程入画不叠光效）、按脚底中点与共享地面线对齐拼图集，以及火焰、刀光用纯黑底单独生成再叠加，避免角色左右抖动、脚步打滑和特效黑边（[决策笔记](.agents/notes/implemented/feature/2026-12-29-sprite-graybox-and-ui-kit-pipeline.md)）。

### Changed

- **`game-build` 灰盒过关后锁定手感参数，再换正式美术**：动作、RPG 与平台类须在灰盒阶段跑通操作手感、关卡连通性与 Boss 节奏；试玩过关后锁定碰撞箱、移动速度、跳跃高度、平台间距与攻防节奏，换美术时不得为迁就贴图尺寸改动，`BUILD_BRIEF.md` 按需记录锁定值（[决策笔记](.agents/notes/implemented/feature/2026-12-29-sprite-graybox-and-ui-kit-pipeline.md)）。
- **美术量产前先试通一件**：`game-build` 与 `game-design` 要求先拿单个角色、一段小动作或一张 UI 组件套图试通画风、朝向与去背边缘，把参考图、提示词与后处理参数记入资产台账后再批量生产；古风、奇幻等强题材界面可先出一张同风格组件套图，切片后跨界面复用。
- **`game-qa` 按目标设备的像素比量帧率**：第二轮验收新增一句，要求在目标像素比下量静置、移动与重演出时的帧率，没量就记入 `limitations`。依据是《西游记》行走地图在 1 倍像素比下满帧、2 倍下不到 30 帧，历次验收都没有发现（[决策笔记](.agents/notes/implemented/testing/2026-12-22-frame-rate-at-device-pixel-ratio.md)）。
- **《西游记 · 三借芭蕉扇》画面重做**：
  - 战斗改为有统一机位、地面投影与受光的彩绘舞台，主要角色各有蓄力、出手、受击、倒地等姿势，芭蕉扇真的挥得动（[决策笔记](.agents/notes/implemented/feature/2026-12-22-xiyou-painted-stage.md)）。
  - 行走地图里的人物按场景受光，能走到树和屋檐后面，水、火与旗会动（[决策笔记](.agents/notes/implemented/feature/2026-12-22-xiyou-figures-in-painting.md)）。
  - 标题、开场、对白、假扇试火与结局重新设计，横竖屏各自构图（[决策笔记](.agents/notes/implemented/feature/2026-12-22-xiyou-front-of-house.md)）。
- **《西游记 · 三借芭蕉扇》改成先用画面和动作讲故事，画面答不出的才写字**（决策笔记：[用画代替字](.agents/notes/implemented/feature/2026-12-22-xiyou-pictures-for-words.md)、[把必要的字补回来](.agents/notes/implemented/feature/2026-12-24-xiyou-words-back.md)）：
  - 对话框、选择卡、旁白、战斗指令台、任务与阵型面板全部取消。人物站在画里演，话是头顶的一句气泡，选项贴在人与东西旁边。
  - 不用指着或按住，就写着接下来去哪、路口与要紧人物的名字、每个选项叫什么、影响数值的有什么效果、得了什么；台词把她恨什么、他许了什么、真扇在谁手里说清。
  - 一局有 15 处由玩家亲手做：拉画卷、合脚印、敲鼓、割缰绳、拖扇柄、放下金箍棒等，鼠标、触屏、键盘都行，不限时；看不出该怎么动手的，停一停会写一句。
  - 一局剧情要读的字由 3876 减到 1305，点着翻页与挑选由 128 次减到 38 次。规则、数值与抉择的后果不变。
- **《金瓶梅 · 风月总账》画面重做**：立绘会呼吸、眨眼并受场景光影响，选门是一座真的夜院，护灯的进度就是光；手机上画面铺满竖屏且同框不挤脸；雨夜、夜谈、西厢、宴席等与正文相反的画面逐句改对。年龄确认与分级开关不变（[决策笔记](.agents/notes/implemented/feature/2026-12-22-jin-ping-mei-living-stage.md)）。
- **示例站点静态资源分级缓存**：两款示例中没有版本号的素材、脚本与样式缓存 7 天，过期后 30 天内先用旧文件、后台更新；文件名或地址带版本号的缓存一年；页面本身仍每次校验（[决策笔记](.agents/notes/implemented/architecture/2026-12-27-example-cdn-cache-headers.md)）。
- README 与对比文档中的 Oh Story 链接改为新仓库地址 [zenstory-ai/oh-story](https://github.com/zenstory-ai/oh-story)。
- 本版 ClawHub 技能包版本：`game-build` 1.9.0、`game-design` 1.4.0、`game-qa` 1.4.1、`novel-to-game` 1.6.0；`novel-game-analyze` 仍为 1.3.0。

### Fixed

- **《西游记》行走地图在高分屏上掉帧**：地图与人物不再每帧高质量重缩放，1440×900、2 倍像素比下行走由约 25 帧升到 60 帧（开发机无头浏览器实测，未测真机）。
- **《西游记》小手机上有的地方打不了、点不动**：宽不到 700 像素的手机横着拿时，战斗按竖屏取景，对面的人全在画外；屏幕矮的手机上，火脉残图右下两块砖被行囊挡住；平板竖着拿时，末页右边那本簿子被切掉一半。都已改正（无头浏览器实测，未测真机）。
- **示例更新后老玩家可能看到旧图**：换过内容的素材改用新文件名，绕开浏览器里已存的旧图（[决策笔记](.agents/notes/implemented/bug-fix/2026-12-22-example-asset-cache.md)）；没有版本号的素材不再缓存一年，现行缓存时长见上文「示例站点静态资源分级缓存」。
- 《金瓶梅》示例自带的两个浏览器验证脚本（`verify.py`、`verify_audio.py`）恢复可用：不再把带版本号的门面图当成提前加载，也会先翻过新加的开场卡。

## [0.10.0] - 2026-12-19

本版新增微信小游戏、抖音小游戏与 TapTap 制造（TapTap Maker）全流程适配，收紧「视觉先于文字、控字密度、防剪过头」与双视口盲玩验收标准，将中文 `README.md` 设为默认入口并全面润色文档去 AI 味，同时重构《西游记》与《金瓶梅》双示例音频引擎与设置面板。除旧书签指向 `README_ZH.md` 需改链至 `README.md` 外，无需额外迁移操作，两款示例的既有浏览器存档保持兼容。

### Added

- **微信/抖音小游戏与 TapTap 制造（TapTap Maker）全流程适配**：新增两份按需加载的平台构建参考（[`wechat-and-douyin-minigame.md`](skills/game-build/references/wechat-and-douyin-minigame.md)、[`taptap-maker.md`](skills/game-build/references/taptap-maker.md)）与案例调研（[`docs/research/minigame-and-taptap-cases.md`](docs/research/minigame-and-taptap-cases.md)），覆盖个人主体免费或激励广告变现（免版号、零内购）的完整闭环（[决策笔记](.agents/notes/implemented/feature/2026-11-17-minigame-and-taptap-platform-adaptation.md)）：
  - **需求锁定与选型**：`novel-to-game` 在简报阶段锁定目标平台、包形态、体积上限、个人主体边界、付费生成扣费授权及替代测试环境许可；`game-design` 针对个人开发者优先轻量单机与 1–3 分钟短局（首 30 秒进入冲突、附可分享结算卡），支持激励广告用于重来、提示、体力或番外，未满微信 500 UV 开通门槛时隐藏空广告按钮，并规范右上角胶囊避让（`getMenuButtonBoundingClientRect()`）、抖音侧边栏复访与 4 MB 主包拆分。
  - **双栈构建与实测**：微信/抖音侧覆盖无 DOM 单画布 `game.js` 与分平台 `game.json`、纯本地 `Storage` 加分包、磁盘体积实测、`wx.getWindowInfo()` 与 macOS 微信开发者工具探测；TapTap 制造侧覆盖 UrhoX + Lua 5.4（`main.lua`、`.ui.json`、官方 24 位 UUID `.meta`）、`taptap-maker` CLI 与 Maker MCP、仅以工程内 `CLAUDE.md` / `urhox-libs/` / `engine-docs/` 为接口依据、本地预览与云端 `main` 构建分离、消耗积分前确认及 `sdk:ShowRewardVideoAd` 0 分成激励广告。
  - **生成产物与假分支拦截**：`game-build` 入包前剔除棋盘格假透明底、白边锯齿、多指畸变、牌匾乱码字及出戏的霓虹毛玻璃悬浮卡，文案审校扩展至结算卡、分享语与提示弹窗；`game-qa` 盲玩同步核查假选项、胶囊遮挡、无广告位降级与侧边栏复访，并将未执行的真机预览、云构建、真实广告位与资质备案记入 `limitations`。

### Changed

- **视觉优先、控字密度与双向盲玩验收护栏**：在全部 5 个技能中收紧防堆字与防剪过头约束（[决策笔记](.agents/notes/implemented/feature/2026-11-24-visual-first-ui-and-text-density-guardrails.md)）：
  - `novel-game-analyze` 明确 `SOURCE_BIBLE.md` 为事实底稿而非直接搬上屏的设定百科；`game-design` 一票否决披着立绘外壳的密集规则表单方案，确立主视野保护区、常驻区上限（主屏一般不超过 4 块）、2–6 字清晰短词（禁不可读单字缩写、风险条旁留 4–6 字后果签）、对白期隐藏功能坞、桌面内联键帽与触屏双态适配；`game-build` 灰盒阶段加入实机「去字可玩检验」并严守常驻短目标不剧透。
  - `game-qa` 盲玩覆盖 `1280×720` 桌面短屏与 `390×844` 手机窄屏双视口，新增三秒扫视、动态层级穿插与按钮压脸检查，并确立**双向 `P1`/`P2` 红线**——文字墙与遮挡主舞台/血条，以及去字过猛导致桌面操作不可发现均升格为 `P1`，面板过密、跨控件复述、单字怪缩写与短目标剧透定为 `P2`。
  - *升级*：收紧盲玩定级后，先前仅作轻微提示的文字墙、血条遮挡或桌面键位缺失将无法通过 `game-qa` 验收。
- **《西游记 · 三借芭蕉扇》按新规瘦身并复验通过**：移除 291 字标题说明书，全包可见中文减少 2,518 字（完整保留文学对白），行走场景 HUD 收束至 4 块 / 57 字（主视野无遮挡率 90.1%），战斗提示与血条重叠及窄屏名牌叠压归零，通过第 6 轮独立双视口盲玩验收（`qa/verification.json` 6/6 `PASS`）。
- **中文设为默认 README 并全面润色文档去 AI 味**：与组织其余主力仓库统一，将简体中文升格为默认入口 [`README.md`](README.md)、英文镜像迁至 [`README_EN.md`](README_EN.md)，压缩冗余章节与重复 FAQ 并对齐 ZenStory AI 项目表（[决策笔记](.agents/notes/implemented/architecture/2026-11-19-chinese-default-slim-readme.md)）；同步润色 5 个技能、12 份参考文档、4 份插件清单与公开文档的中英文行文，清理直译腔与工程黑话，并在插件描述中补齐小游戏支持说明。
- **技能字符预算与工程化改进**：`scripts/validate_repo.py` 总字符预算由 `26,000` 上调至 `32,000`（单份 `SKILL.md ≤ 3,600` 与参考文件 `≤ 2,000` 上限不变），以容纳按需平台参考与视觉/控字护栏；CI 工作流补充超时、PR 并发取消、最小发布权限与每周 ClawHub 对账计划；《金瓶梅》穷举模型补齐活跃好感剪枝提速约 5.5 倍（821,762 → 126,269 状态，16 结局校验等价）。
- 本版 ClawHub 技能包版本：`game-build` 1.8.0、`game-design` 1.3.0、`game-qa` 1.4.0、`novel-game-analyze` 1.3.0、`novel-to-game` 1.5.0。

### Removed

- 移除 `README_ZH.md`（简体中文内容已升格为默认入口 [`README.md`](README.md)，英文版本位于 [`README_EN.md`](README_EN.md)）。

### Fixed

- **修复《西游记 · 三借芭蕉扇》配乐叠音与音量失控**：重构音频引擎为单轨代际状态机，解决首点切图异步竞态叠音、淡入中途调音被覆盖、静音切场景或切回标签页偷跑 BGM 及群攻音效削波问题；声音设置面板新增音乐/音效独立开关、实时百分比与总静音联动，并清洗旧存档脏值；补齐 8 组音频单测与无头浏览器端到端音频验收。
- **修复《金瓶梅 · 风月总账》配乐、过场人声与设置控制缺陷**：统一纳管在播曲目、交叉淡出旧轨、合成器与过场视频人声，修复静音与切后台漏声、iOS/Safari 静音失效、拒播后无法恢复、菜单暂停过场未解除 BGM 压低及鉴赏「春庭」无法暂停的问题；设置页新增总静音、三通道独立开关与拖动音效试听，同步补齐 6 组音频单测（纳入 `validate.yml` 执行）与 7 组端到端音频验收。
- **修复部署回执与仓库校验边界**：`scripts/deployment_receipt.py` 按生产环境名称过滤 `/deployments` 避免 PR Preview 覆盖生产记录，工作流补齐 `fetch-depth: 0` 与非空产物上传守卫；`scripts/validate_repo.py` 修复缺失关键路径时的异常抛出并支持单引号 frontmatter。

## [0.9.0] - 2026-11-14

### Changed

- Rebuilt both example games from scratch with their product briefs, source bibles, story content and number tables kept: Journey to the West goes from 27 scripts, 10 stylesheets and a dozen special-purpose QA scripts to one layered codebase (data, rules, orchestration, presentation) with three rule regressions and one end-to-end browser verification script, and gains a painted title screen and six-frame walk cycles for the four pilgrims; Jin Ping Mei gets a new engine, stage and menu book around the unchanged script and its 58 voiced cutscenes ([decision note](.agents/notes/implemented/feature/2026-11-14-examples-rebuilt-from-scratch.md)).
- Both examples were reworked after the owner played them: no single Chinese character stands in for an icon any more (character portraits on Jin Ping Mei's name plates and memory stamps, painted five-element icons and a scroll marker in Journey to the West); nothing in either game scrolls (battle sub-menus are fixed grids with a detail pane and paging, panels and the menu book paginate by measured height, settings are split into four tabs); Jin Ping Mei's age gate is a painted mansion gate with a door-opening transition and still requests no game media before confirmation; and Journey to the West's four scene maps are stitched offline into single seamless images along minimum-cost seams with multi-band blending (`build/art/compose_maps.py`).
- `art-direction-method.md` now carries those playtest rules: icons are shapes or portraits with a short label, never a lone character or emoji; interfaces do not scroll, they paginate or use a grid with a detail pane; and gate pages such as the title and age confirmation need real artwork.
- Slimmed every skill for frontier models: instructions are kept only when they carry a product or adaptation decision, a stage handoff format, or a lesson learned from a real run, and generic craft tutorials (Blender and sprite pipelines, debugging loops, UI detail rules, browser-tool walkthroughs) are gone. The bundle shrinks from 24 Markdown files and about 39.8k characters to 15 files and about 24.3k. `novel-to-game` and `novel-game-analyze` are now a single `SKILL.md` each, `numeric-design-method.md` is folded into `world-design-method.md`, and `game-build`'s media references are merged into `generative-media.md` ([decision note](.agents/notes/implemented/simplification/2026-11-14-frontier-model-skill-slimming.md)).
- The whitebox stage is now simply the first step of `game-build`: it takes the core loop to a graybox that plays from start to an ending with the real controls and space, an isolated session plays it from scratch, the story and level volume are revised around what players actually chase, and when `targetFinish` is `graybox` the approved graybox goes straight to QA without `ART_DIRECTION.md`; otherwise art direction is set and art produced in bulk. `director` stops after the graybox playtest instead of the whitebox one, and the two fixed budget reviews become a signal-triggered rule: when cost keeps climbing, cut scope before the budget is gone and record the cut as a non-goal, never lower the bar.
- `BUILD_BRIEF.md` uses a shorter four-section skeleton (goal, core fidelity, run, limits) without `buildStage`, `buildPath`, or `modelCheck`; `game-qa` reads only its `# 运行` section before the blind playtest, and the official `qa/verification.json` is produced only by `game-qa` after that playtest.
- The skill attention budget in `scripts/validate_repo.py` now counts characters instead of lines (26,000 total, 3,600 per `SKILL.md`, 2,000 per reference), because long lines had made the line budget meaningless.
- Swept all skills, plugin manifests, guides, and example planning/build/art/QA documents to replace remaining AI buzzwords, corporate jargon, and literal translation calques with direct, natural phrasing while keeping established game and film/TV terms.
- ClawHub packages in this release: `game-build` 1.6.0, `game-design` 1.1.0, `game-qa` 1.2.0, `novel-game-analyze` 1.2.0, `novel-to-game` 1.3.0.

### Removed

- Jin Ping Mei's idle loop for the compound establishing shot (36 loops remain): the script says dusk with lamps lit and the loop was a daytime frame, so the scene now uses a repainted dusk still.
- Journey to the West's sixteen overlapping terrain tiles from the deployed app (moved to `build/art/terrain-tiles/` as the source of the stitched maps), its per-topic QA scripts and their evidence folders, and `qa/first-run-audit.md`.
- `skills/novel-to-game/references/` (`intake-method.md`, `pipeline-contract.md`), `skills/novel-game-analyze/references/gameability-protocol.md`, `skills/game-design/references/numeric-design-method.md`, and `skills/game-build/references/` `baked-sprite-workflow.md`, `blender-asset-workflow.md`, `cutscene-production.md`, `generative-media-pipeline.md`, `playable-model-contract.md` and `tts-production-contract.md`; what still matters from them lives in the files named above.

### Fixed

- Aligned `novel-to-game/SKILL.md` and `scripts/validate_repo.py` with `game-build` for `targetFinish: graybox` projects so approved grayboxes hand off directly to `game-qa` without requiring `design/ART_DIRECTION.md`.
- Fixed three interaction races in Jin Ping Mei (`choices.js`, `look.js`, `hold.js`, `cards.js`, `game.js`): quick-loading during the 460 ms choice-closing animation no longer wipes the newly rendered choices, loading or restarting mid-interaction tears down active inspection/lamp-hold/card sessions and listeners, and fast-forward pauses while the menu book is open and resumes on close.
- Fixed Journey to the West's main-story fire-soldier capture check (`game/story.js`) so catching `huobao` again after an earlier bounty capture still triggers the keep-or-release choice and its fire-vein clue reward.
- Polished player-facing in-game copy in both examples to remove modern workplace phrasing, fourth-wall meta-notes, and mobile-game abbreviations, and verified Jin Ping Mei end to end in a fresh isolated `game-qa` blind playtest (`PASS`).

## [0.8.0] - 2026-11-12

### Added

- Added player-facing in-game copy polishing and AI-slop removal (`skills/game-build/references/player-copy-polish.md`) as a mandatory `game-build` production pass (with matching blind-playtest checks in `game-qa`), stripping fourth-wall meta-commentary, leaked designer shorthand and hidden state names, telegraphic fragments, and stock AI phrasing while preserving approved rules and pre-rendered cutscene timing ([decision note](.agents/notes/implemented/feature/2026-11-11-story-grounded-novel-game-analyze.md)).

### Changed

- Rewrote `novel-game-analyze` in plain story-first language so `SOURCE_BIBLE.md` extracts full-book causal story arcs, standout conflict scenes (distinguishing playable slice/level candidates from one-off dramatic set-pieces), one-entity-per-character profiles with alias unification and directed relationship shifts, dual-timeline secrets and disclosure paths, world rules with counterexamples, and cited adaptation boundaries — with single-pass chapter-block extraction and cross-batch state continuity ([decision note](.agents/notes/implemented/feature/2026-11-11-story-grounded-novel-game-analyze.md)).
- Consolidated the three planning skills (`game-concept`, `game-world-design`, `game-art-direction`) into a unified `game-design` skill (reducing the bundle from 7 skills to 5) while keeping `concepts/CONCEPT.md`, `design/GAME_DESIGN.md`, and `design/ART_DIRECTION.md` as separate stage-owned specifications with `director` checkpoints and self-contained references ([decision note](.agents/notes/implemented/architecture/2026-11-11-game-design-consolidation-blind-qa-and-host-build.md)).
- Reworked `game-qa` around two-round first-time-player blind playtesting: Round 1 runs an isolated cold-start playthrough without reading source code or design specs (recording the 5-second title test, first-minute onboarding, think-aloud friction scores, real-coordinate route walking, reload/restart checks, and mobile viewport checks in `qa/playtest-report.md`); Round 2 reconciles findings against `GAME_DESIGN.md` and `ART_DIRECTION.md` and runs the authoritative `verify` command to write `qa/verification.json`, while rule assertions move to `game-build`.
- Updated `game-build` to probe host-available rendering stacks (such as Three.js, 2D Canvas/WebGL, or installed native Godot/Unity toolchains), 3D generation models/services (such as Hunyuan3D), Blender CLI/Python/MCP workflows, and 2D/audio/video tools before choosing a build route within the approved platform, with procedural or 2.5D spatial fallbacks when external 3D tools are unavailable.
- Swept all Chinese skill prose and documentation to replace remaining academic coinages and awkward translation calques with direct, natural phrasing.
- Reject YAML block-scalar `description` indicators in `scripts/validate_repo.py` so every skill description stays a single-line English-first string.
- ClawHub packages in this release: `game-build` 1.5.0, `game-design` 1.0.1, `game-qa` 1.1.1, `novel-game-analyze` 1.1.0, `novel-to-game` 1.2.1.

### Removed

- Standalone `skills/game-concept`, `skills/game-world-design`, and `skills/game-art-direction` skill directories and `skills/game-qa/references/test-design-method.md` (superseded by `skills/game-design` and `skills/game-qa/references/blind-playtest-method.md`).

## [0.7.1] - 2026-11-07

### Changed

- Consolidated the seven runtime skills and their seventeen reference documents from 994 lines to 585 lines while keeping every artifact schema, handoff rule, QA gate, and adaptation boundary intact ([decision note](.agents/notes/implemented/simplification/2026-11-07-skill-instruction-review-cleanup.md)):
  - Removed repeated cross-skill handoff boilerplate, introductory essays, and duplicate audio, UI, spatial-navigation, and interactive-film checks so each rule lives with a single owner.
  - Replaced rigid checklists and fixed numeric quotas with concise rules focused on adaptation fidelity, build execution, and runtime verification.
  - Polished the Chinese phrasing across the skills, plugin manifests, and Chinese documentation so adaptation and QA rules read in natural Chinese without awkward calques or invented jargon.
- ClawHub packages in this release: `game-art-direction` 1.2.9, `game-build` 1.3.3, `game-concept` 1.2.5, `game-qa` 1.0.10, `game-world-design` 1.2.4, `novel-game-analyze` 1.0.5, `novel-to-game` 1.1.7.

### Fixed

- Both example games were played end to end by an agent acting as a new player, and the issues it found are fixed ([decision note](.agents/notes/implemented/bug-fix/2026-11-05-example-new-player-audit-fixes.md)).
  - Jin Ping Mei:
    - every clue in the picture can be clicked, even where it sits under the caption bar, and clues show their names without hovering;
    - once all looks are used, the usual click or space continues;
    - the story tree lists each route's chapters in the order they are played;
    - cutscene subtitles stay up long enough to read, and the "click to continue" mark only shows when a click is needed;
    - long choices on phones no longer run under their badges;
    - saves can be deleted on touch screens;
    - the title screen no longer promises a click it does not handle.
  - Journey to the West:
    - seven lines where a bad batch replacement had turned the speaker's "I" into "I'll go too" now read in each character's own voice;
    - the moment to turn into an insect is pointed out on the command bar, and every battle submenu fits on phones and desktops;
    - the battle log can be opened while giving orders;
    - several panel texts now match what the game does;
    - dialogue portraits are half-length so they no longer duplicate the walking sprite;
    - only party members who are actually present chat;
    - panels can be switched directly from the icon bar.

## [0.7.0] - 2026-11-05

### Added

- Interactive film is a supported format. In an interactive film, each choice that matters later is followed by a short plot cutscene that acts out what the choice changed, and the story continues over the cutscene's last frame; animating a still image does not count. `game-world-design` has a new reference on designing one: which choices get cutscenes (every option gets its own), how to write a cutscene, and where timed choices, picture clues, hold actions, "she will remember" marks and a story tree belong. `game-concept` budgets cutscenes per choice and option. `game-art-direction` sets how cutscenes look and sound. `game-qa` checks that each option plays its own cutscene and that the game still plays without video ([decision note](.agents/notes/implemented/architecture/2026-11-04-interactive-film-skill-guidance.md)).
- `game-build` has a new reference on producing cutscenes:
  - prompts that say who each reference image is and keep one voice description per character;
  - fixing common faults at their cause;
  - reviewing every clip as a frame sheet;
  - timing subtitles to the spoken lines;
  - the playback behaviour players rely on;
  - keeping file size within hosting limits.

  Cutscenes are generated through a ledger that names no provider, and only after the rest of the game is finished. The README, the plugin listings and the `novel-to-game` entry skill now name interactive film, so a request such as "make this novel an interactive film" reaches the workflow.
- The Jin Ping Mei example is now an interactive film ([decision note](.agents/notes/implemented/feature/2026-11-04-jin-ping-mei-interactive-film.md)):
  - 58 voiced cutscenes cover every option at the choices that matter later, the turning point of each route, and all 16 endings. A gallery tab lets players rewatch them.
  - Four public quarrels are timed, and staying silent leads to its own written branch.
  - Two scenes let you study the picture for a clue that unlocks a line, and the rainy night has a hold action to shield the lamp.
  - Key choices are stamped with who will remember them, and a story tree replays any chapter you have reached.
  - The script was edited to remove a machine-made tone, melodramatic one-liners and awkward phrasing.
- The Jin Ping Mei music was regenerated in the Jiangnan sizhu style, led by flutes, bowed strings and sheng. The first version relied on plucked strings and sounded sharp, choppy and close to Japanese koto music. The click and choice sounds are no longer plucked notes either.

### Changed

- Music that plays while the player reads should be built on sustained instruments, because dense plucking interrupts reading (`game-art-direction`, `game-build`). If a style is easy to confuse with a neighbouring one, the prompt says what to leave out. Several takes are generated and the softest is kept.
- Build and QA guidance from the Journey to the West polish rounds:
  - Characters and ground share one camera angle, scale and light.
  - A larger map is regrouped into zones rather than stretched.
  - Map sharpness is judged by source pixels against display size.
  - Walkable paths and collision share one geometry.
  - Panels share one shell before their contents differ.
  - Warnings stay up until the player has acted on them.
  - QA walks whole routes from the player's real position and opens every panel.
  - QA checks that every way of cancelling behaves the same and that battle feedback matches what actually happened.
  - When branches merge, QA checks who holds each key item.
- The build uses the environment's image generation for new bitmaps. When there is no way to implement the game, it reports the block and hands over build notes instead of claiming a candidate exists.
- The Journey to the West example has larger painted maps, shared map navigation, unified panels, and clearer battle feedback and dialogue.
- A new guide explains how to choose a gameplay type for a novel and is linked from the README. The README logo now loads from GitHub.
- Both example games play generated folk-instrument scores and recorded-style sound effects instead of synthesized tones, and fall back to the old synthesis when a file cannot play. Each example lists its audio in `build/art/audio-assets.json`.
- ClawHub packages in this release: `game-art-direction` 1.2.7, `game-build` 1.3.0, `game-concept` 1.2.2, `game-qa` 1.0.7, `game-world-design` 1.2.1, `novel-game-analyze` 1.0.2, `novel-to-game` 1.1.4.

### Removed

- Removed the Project Plateau / The Lost World example, including its source text, planning documents, game code, assets and QA evidence. The two remaining examples are Journey to the West and Jin Ping Mei; README showcases, CI and deployment observation no longer include the removed example ([decision note](.agents/notes/implemented/simplification/2026-11-04-remove-3d-example.md)).

## [0.6.1] - 2026-10-20

### Changed

- `novel-to-game` now says exactly where `director` stops: the concept, what to cut after the whitebox playtest (where a target player can be brought in), and the visual targets only when a target pack is made.
- Each rule now appears once inside its skill. game-build keeps its design boundary in `SKILL.md` and its required-asset failure rule in the build brief contract, and the Blender, sprite, media, voice and playable-model references no longer repeat them. game-qa keeps "exactly six checks" and the evidence-layer rule only in the QA contract. novel-game-analyze states the full-coverage rule four times instead of six; its cast roster and per-fact table are now described as lookups for later stages, not as "handoff gate" baselines that no skill defines. The orchestrator states the low-risk/high-risk intake rule three times instead of five, and its pipeline contract drops three paragraphs that game-build already owns or that no longer apply. Six negations of rules that never existed are gone. Skills shrink from 1126 to 1106 lines with no intended behaviour change ([decision note](.agents/notes/implemented/simplification/2026-10-20-skill-intra-duplication-cleanup.md)). No blind A/B (maintainer decision, 2026-10-20).
- The three example games drop defensive code that could never fire: fallbacks on state that is always initialised, nested runtime freezes, eleven copies of one GLB loader, explanation strings nobody reads, and empty catches around Web Audio synthesis. Storage, save, network and browser-capability boundaries are unchanged ([decision note](.agents/notes/implemented/simplification/2026-10-20-example-code-defensive-cleanup.md)).
- ClawHub packages in this release: `game-art-direction` 1.2.1, `game-build` 1.2.1, `game-concept` 1.2.1, `game-qa` 1.0.2, `novel-game-analyze` 1.0.1, `novel-to-game` 1.1.2; `game-world-design` stays at 1.1.1.

### Removed

- The example planning docs and both READMEs say each caveat once: the "no modern adaptations" rule stays in each source note and art direction, what automation cannot judge stays in `qa/verification.json` and the README FAQ, and revision logs are gone from the Journey to the West build brief and the Jin Ping Mei and Project Plateau briefs ([decision note](.agents/notes/implemented/simplification/2026-10-20-example-docs-drop-repeats-and-revision-logs.md)).
- Removed the data-source section from the Jin Ping Mei game design appendix (internal database, collection names and book IDs); its writing rules and character voices are unchanged ([decision note](.agents/notes/implemented/bug-fix/2026-10-20-example-docs-match-code-and-drop-corpus-sources.md)).

### Fixed

- Example docs now agree with each other and with the games: Journey to the West counts ten story segments, rejects its second direction against the 45–90 minute brief, and records which brief values the user decided and how each image batch was made; Jin Ping Mei names the no-lamp ending as the game does and calls itself a romance ADV throughout; Project Plateau names one brook, describes the compatibility message small screens actually get, and drops undefined internal codes. README's install heading now matches its `npx skills` commands, and `quick`'s stopping rule is stated once. `docs/production-delivery.md` explains how to run the deployment observation and `docs/source-release.md` how to verify a ClawHub release ([decision note](.agents/notes/implemented/simplification/2026-10-20-example-docs-drop-repeats-and-revision-logs.md)).
- The Journey to the West game design no longer contains function names, data keys, storage keys or test paths, and now matches the game: repeating a command retargets the nearest living enemy, the boss's charged strike always hits the lowest-HP ally, the second Rakshasi fight totals 2070 enemy HP, skill names match the data, the menus sit in the bottom-right bar and Settings, the final battle has one demon general, and auto-battle only basic-attacks in boss fights. Its second pillar is the command-turn feel chosen in the concept again. Art direction now describes the battle lines as they render.
- Decision notes now state current facts: the 1300-line skill budget, the removed README link-order check, which score belonged to which arm in the design-drift A/B, and links from superseded deployment notes to the note that replaced them. The 2026-10-19 notes no longer list skipping the A/B as a design alternative, and the 0.6.0 changelog marks the four untested changes in their own entries.
- The release policy now checks `kimi.plugin.json`, so its version can no longer drift from `VERSION` unnoticed.

## [0.6.0] - 2026-10-19

### Added

- game-build gains an opt-in route for 2.5D characters that need consistent multi-direction, multi-action sprites: generate a 3D model from the approved character target, auto-rig it, render every direction and action through the game's own camera and light, then pack an atlas and check turns, foot sliding and pivot jitter in the real game view ([decision note](.agents/notes/implemented/feature/2026-10-19-baked-sprite-workflow.md)). Shipped without blind A/B.
- A source-bound release workflow: a stable `vX.Y.Z` tag on green `main` publishes an append-only source archive, verifies it anonymously, and hands the exact tag and commit to the ClawHub workflow; pull requests and manual runs only validate ([docs/source-release.md](docs/source-release.md)).
- A read-only, manually triggered deployment observation that ties the exact `main` commit's CI to the latest Vercel production deployment of each example and to its public origin, without deployment credentials ([docs/production-delivery.md](docs/production-delivery.md)).
- `CLAUDE.md` imports `AGENTS.md`, so Claude Code loads the repository contract.

### Changed

- game-build now hands a factual mismatch between the built candidate and GAME_DESIGN or ART_DIRECTION back to the owning stage, or marks it as a conflict in BUILD_BRIEF, instead of leaving documents that describe play, presentation or sound that no longer exists. A companion sentence restoring the on-screen-text rule for narrative-led designs lost its blind A/B (7.33 vs 6.92, eight samples per arm) and was not shipped; see the [decision note](.agents/notes/implemented/process/2026-10-03-build-writes-back-design-drift.md).
- The brief now records a production budget, and the pipeline reviews remaining budget against remaining scope twice, after the whitebox playtest and once about half the production must-haves are done. Rising per-task cost or parallel agents repeatedly editing the same files mean the project is near its ceiling: stop adding content, cut by what the player actually sees, and polish the always-on-screen interface and player character before scenes. The whitebox playtest now asks what players keep coming back to, and the story, dialogue and level budget set during concept and design is revised against that answer; `director` mode can pause there for a real target player. Concept selection also weighs content cost, favouring content that scales by recombination over a bespoke scene per chapter ([decision note](.agents/notes/implemented/process/2026-10-19-budget-rescope-and-whitebox-fun-check.md)). Shipped without blind A/B.
- Visual targets come as about three distinct original candidates per identity anchor, key moment and main screen; `director` mode pauses for the user's pick, `quick` mode picks against the written criteria, and batch asset production starts only after the pick. In production, game-build compares runtime screenshots side by side with each approved target, fixes the listed differences, and stops after two rounds without improvement, recording what remains in BUILD_BRIEF ([decision note](.agents/notes/implemented/feature/2026-10-19-visual-target-pick-and-runtime-match.md)). Shipped without blind A/B.
- When the same feel or presentation problem survives two fixes, game-build stops trying new variations and first looks up how shipped games solved it in public talks, postmortems or open-source code ([decision note](.agents/notes/implemented/process/2026-10-19-build-stuck-research-escalation.md)). Shipped without blind A/B.
- ClawHub pull-request validation runs offline against pinned central controls, and remote writers fail closed.
- ClawHub packages in this release: `game-art-direction` 1.2.0, `game-build` 1.2.0, `game-concept` 1.2.0, `game-qa` 1.0.1, `game-world-design` 1.1.1, `novel-to-game` 1.1.0; `novel-game-analyze` stays at 1.0.0.

### Removed

- Removed the Actions CLI deployer (`deploy.yml`); native Vercel Git integration is now the single production producer for the three examples, gated on the `repository` and ClawHub inventory checks.

### Fixed

- Polished all seven skills and the current docs, clarifying the scope of requirements intake and source evidence; both READMEs now describe capability in terms of actual hardware, cost and six-check QA records. The Jin Ping Mei example's copy rules and character voices moved unchanged into its game design, its source notes keep only facts and accurate links, and its established 18+ display boundary was corrected; Journey to the West's cited chapters, battle order and counts were fixed against the source text and the current implementation. All bad cases, paired examples, source texts, game code and real QA records are kept.
- The `game-world-design` description and Codex default prompt now promise a `GAME_DESIGN` with a buildable slice specification; the prototype itself stays with `game-build`.
- Journey to the West's concept and build brief now list the white-bull phase before the gods' gated assist, matching the game design and the build.

## [0.5.0] - 2026-10-02

### Changed

- Inherited the genre shell along with a borrowed genre: the concept method no longer lets a "not borrowed" list drop the parts players use to recognise the genre (entering the world, objective guidance, progression and reasons to return, reading and control conveniences), and system-led or hybrid world designs now carry a short shell table (implemented / degraded / not done, with reasons) plus what the first minute shows. Art direction gains a genre-quality bar measured against mainstream screenshots of the same genre (not applied at `targetFinish: graybox`), with 3D finish built in the order light → materials and ground → geometry. Narrative-led designs are exempt from the shell table after blind A/B showed it crowding out their buildability; the evidence is in the decision note.
- Character routes in narrative design now aim each key choice at that character's own wound or agenda rather than a reply that would please anyone, and show relationship progress through reactions, forms of address, places that open and things entrusted instead of on-screen numbers. Blind A/B on an ADV fixture scored 7.40 vs 7.18 for the previous wording (four samples per arm); the evidence is in the [decision note](.agents/notes/implemented/feature/2026-10-02-genre-shell-and-first-minute.md).
- Rebuilt Journey to the West as a Fantasy Westward Journey-style RPG: the command-turn battles now sit inside four painted click-to-walk scene maps with NPC quests marked "!" and "?", a quest tracker with auto-path, a minimap, chat channels, a repeatable demon-bounty daily, experience, silver, shops, gear, skill study, a pet panel, rage stunts and form sprites for the seventy-two transformations.
- Rebuilt Jin Ping Mei from a 20-day household-ledger simulation into a galgame-style romance ADV: a common route, an affection-gated door choice, five heroine routes with 16 endings, standing sprites with expressions, auto / read-only skip / backlog / hide / quick save / thumbnail saves / rollback, a CG gallery, scene replay, music room, ending flowchart and a fixed page of each heroine's fate in the novel. Age gating and adult-CG consent gating are kept.
- Overhauled the Project Plateau look (a low western sun, AgX tone mapping, ambient occlusion, bloom and a colour grade, Blender-baked ground textures, dense grass, a 1.8 m eye height and a distant cliff ring) and deepened its photo loop: a thorn-arch cover band with a blind, plates graded from what the live camera framed with stamps and a line from Summerlee, a long lens, a pterodactyl that circles before it dives, an optional stegosaurus at the brook, and 300 seconds of light for a 5–10 minute visit.
- ClawHub packages for the three changed skills move to 1.1.0 (`game-art-direction`, `game-concept`, `game-world-design`) with refreshed `packageDigest` locks, and `novel-to-game` 1.0.1 pins those companions at 1.1.0.
- The README shows the rebuilt examples with new screenshots, a new 15-second gameplay video captured from the Project Plateau build, and fresh excerpts.

### Removed

- Removed the Journey to the West design contract (`qa/design-contract.json`) and its checker (`qa/verify_design_contract.mjs`): a duplicate numeric source of truth beside the game's own data files.
- Removed the Jin Ping Mei playable-model contract (`qa/playable-model.json`) and its checker (`qa/verify_playable_model.mjs`) together with the 20-day engine they described, and its `visual-reconstruction-*` evidence images; `npm run verify:model` now runs the script linter (`test/lint_script.mjs`), which proves every ending reachable.
- Removed the Project Plateau overhead cloud field (`src/overhead-cloud-field.js`) with `overhead-cloud-field.test.js` and `atmosphere.test.js`; the painted sky and low sun replace it.

## [0.4.0] - 2026-09-21

### Added

- Added an opt-in Blender asset route to game-build: a short reference covering isolated scene export, target-loader semantic checks and in-game feedback, with a research note on the cases it draws from. Blender is not the runtime and the MCP server stays optional ([#49](https://github.com/zenstory-ai/novel-to-game/pull/49)).

### Changed

- Polished all three examples together: Jin Ping Mei rebuilt its title, opening and night-visit presentation and rewrote route copy; Journey to the West replaced 17 character assets with transparent illustrations and refreshed six environments; Project Plateau added river terraces, bars and canopy layers and waits for loaded assets before reporting readiness. Gameplay rules, save contracts and age gating are unchanged, and the QA evidence was re-recorded ([#46](https://github.com/zenstory-ai/novel-to-game/pull/46)).
- Simplified all seven skills by removing generic tutorials, fixed quotas and duplicate instructions, and separated causal reenactment from strategic trade-offs and source-level verification from player-visible discoverability testing ([#48](https://github.com/zenstory-ai/novel-to-game/pull/48)).
- Trimmed the hedges that game-qa, game-art-direction, game-build and the orchestrator each repeated inside one skill ("subjective fun is not a machine PASS" stated up to four times per skill, "do not stitch old PASSes" twice), and dropped two negations of rules that no longer exist ("do not mandate mid-high brightness or forbid scrolling", "do not allot each screen a fixed number of signature moments"). Each surviving rule lives once, in the file that owns it. The same trim was tried on game-world-design and reverted: blind A/B scored it 6.38 vs 6.84 with the slimmed arm winning 6 of 27 pairings, so those hedges stay.
- Removed the rules that each skill stated twice, once in its `SKILL.md` and again in the reference that skill already reads (29 lines across six skills), and made the art-direction identity calibration rule live only in its method file, where the two copies had drifted into different wordings. Blind A/B on an invented novel (three samples per arm for `game-concept` and `game-art-direction`, three judges: Opus, Sonnet, Codex) scored the slimmed skills 7.13 vs 6.87 and 7.27 vs 7.00, winning 34 of 54 pairwise placements; no regression detected at this sample size.
- Lowered the skills line budget from 1900 to 1300 so the current package size (about 1120 lines) becomes the ceiling instead of a distant target; the budget is the forcing function and a wide gap lets rules accumulate unnoticed.
- The Journey to the West example now records normal-speed cinematics, mobile viewports and reduced motion as a plain limitation of its one authoritative run instead of pointing at a second browser harness.
- Restored the bright title screen of the Jin Ping Mei example: the title-screen override added in [#46](https://github.com/zenstory-ai/novel-to-game/pull/46) for a since-withdrawn group portrait was still dimming the original cover on desktop and, on phones, still pinning the copy to the bottom and hiding the five-woman cast strip. Both the desktop and the mobile parts of that override were removed, the title screen is back on its original light rules at every breakpoint, and the README and QA title screenshots were re-recorded.

### Removed

- Removed the second QA harnesses that had grown beside each example's one authoritative command: the Jin Ping Mei readability checker and its unit test, the Journey to the West visual-refresh browser script, and the `test:complete-run` alias that duplicated `npm run verify` in Project Plateau.
- Removed historical evidence that described superseded candidates rather than the current run: the Jin Ping Mei visual-review and readability screenshots with their README section, and the Journey to the West visual-refresh screenshot set.
- Removed the README example-link-order check and the Vercel workflow test from the repository validator; both measured delivery rather than whether a game plays.
- Removed dead code from the example apps: twelve exports nothing imported (including three Project Plateau terrain profile constants that only described themselves), 31 Jin Ping Mei CSS rules for class names no script or markup emits, and a Project Plateau test that asserted the app shell carried no promotional media, which is a delivery check.
- Removed 22 Project Plateau unit tests and the constant-echo assertions inside 24 more (204 → 182 tests): asset size and SHA-256 fingerprints, budgets recomputed from their own constants, frozen profiles compared with the literals they were copied from, and a grep for remote URLs. Each remaining test fails only when behaviour changes. The `sha256` fields nothing read and two helpers only tests called went with them.
- Removed 73 optional-chaining and nullish-coalescing guards in the Jin Ping Mei engine where the save validator or the engine's own factories already make the value total; a differential replay over 14 seeded playthroughs produced identical state digests before and after. One guard that turned a bad heroine id into state corruption when removed was kept.
- Repository contracts now live only in `AGENTS.md`; `CONTRIBUTING.md` points there instead of restating them, and the pull request checklist shrinks from ten items to three.

## [0.3.1] - 2026-09-04

### Added

- Added default-brightness adjudication and historical-style calibration to art direction, with the matching production rules in the build brief ([#41](https://github.com/zenstory-ai/novel-to-game/pull/41)).

### Changed

- Refreshed both Chinese examples with a brighter neo-guofeng presentation, separated illustration from narrative UI, preserved authored character proportions on portrait mobile viewports, and updated the README screenshots ([#41](https://github.com/zenstory-ai/novel-to-game/pull/41)).
- Migrated the repository namespace to `zenstory-ai`; marketplace and install commands from earlier documentation no longer resolve.
- Collapsed the repository validator's QA schema checks into shared object and field helpers, folded the duplicated `targetFinish` inheritance and JSON-loading paths, and moved the English-first check for plugin manifest descriptions into the validator ([#44](https://github.com/zenstory-ai/novel-to-game/pull/44)).
- Plugin manifests must now declare `skills` as the `./skills` string; the single-element list form is no longer accepted. Example manifests and planning directories accept additional project-owned metadata, and chapter coverage may span multiple source text files ([#44](https://github.com/zenstory-ai/novel-to-game/pull/44)).
- Trimmed within-skill restatements so each rule lives once per skill, in either its `SKILL.md` or the reference that skill already reads, and tightened the prompt line budgets to the resulting package size ([#44](https://github.com/zenstory-ai/novel-to-game/pull/44)).

### Fixed

- Fixed Vercel deployments failing before upload: the CLI ran from each app directory and appended an already-applied Root Directory a second time. Deploys now run from the repository root ([#42](https://github.com/zenstory-ai/novel-to-game/pull/42)).

### Removed

- Removed dead validator code: an unused constant, unreachable regex defaults, the Reasonix guard, the repository-wide JSON scan, and argument parsing with no arguments ([#44](https://github.com/zenstory-ai/novel-to-game/pull/44)).
- Removed the tests that locked example-app internals or re-ran checks already covered by the validator's authoritative command. The minimal evidence fixture owns one executable path, and the Jin Ping Mei playable-model verifier runs in CI from its own example lane ([#44](https://github.com/zenstory-ai/novel-to-game/pull/44)).

## [0.3.0] - 2026-08-23

### Added

- Added a risk-matched whitebox stage and handoff contract between world design and art production, with replayable snapshots, event logs, knowledge boundaries, callbacks, and local patch verification ([#38](https://github.com/zenstory-ai/novel-to-game/pull/38)).
- Added an optional identity-specific `signature_command` contract. Concepts now state the player's job, recurring work loop, resistance chain, and advancement ladder; when adopted, the contract requires finite intents to pass deterministic validation and commit rules instead of granting generated text state authority ([#38](https://github.com/zenstory-ai/novel-to-game/pull/38)).
- Added a lightweight executable-model oracle for the Jin Ping Mei example, covering two distinct openings, three aftermath beats, knowledge provenance, deterministic replay, valid save reconstruction, and branch-pollution rejection ([#38](https://github.com/zenstory-ai/novel-to-game/pull/38)).
- Added the Journey to the West fire-vein treasure route and made tactical choices affect later combat state and outcomes ([#29](https://github.com/zenstory-ai/novel-to-game/pull/29), [#36](https://github.com/zenstory-ai/novel-to-game/pull/36)).
- Expanded the adult Jin Ping Mei example into a five-heroine, twenty-day relationship and household-management route with cross-courtyard cooperation, evidence, delayed reckonings, and explicit refusal boundaries ([#30](https://github.com/zenstory-ai/novel-to-game/pull/30), [#34](https://github.com/zenstory-ai/novel-to-game/pull/34), [#35](https://github.com/zenstory-ai/novel-to-game/pull/35)).
- Added player-led field observation and a field journal to Project Plateau, alongside stronger environment, threat, and evidence feedback ([#31](https://github.com/zenstory-ai/novel-to-game/pull/31), [#37](https://github.com/zenstory-ai/novel-to-game/pull/37)).

### Changed

- Made interactive fiction a first-class adaptation track while preserving the same agency and consequence requirements as system-led games ([#19](https://github.com/zenstory-ai/novel-to-game/pull/19)).
- Reduced QA to one evidence-backed path with exactly six player-visible checks; capability-specific regressions stay inside that path instead of creating parallel release gates ([#15](https://github.com/zenstory-ai/novel-to-game/pull/15), [#20](https://github.com/zenstory-ai/novel-to-game/pull/20)).
- Slimmed skill entry points, moved conditional depth into one-level references, added size budgets, and split oversized example modules by responsibility ([#27](https://github.com/zenstory-ai/novel-to-game/pull/27), [#28](https://github.com/zenstory-ai/novel-to-game/pull/28)).
- Strengthened all three playable examples so choices change concrete state, available actions, evidence, or later outcomes rather than only presentation ([#24](https://github.com/zenstory-ai/novel-to-game/pull/24), [#36](https://github.com/zenstory-ai/novel-to-game/pull/36), [#37](https://github.com/zenstory-ai/novel-to-game/pull/37)).

### Fixed

- Fixed Project Plateau exposure settlement and improved route readability without presenting deterministic automation as proof of subjective visual quality ([#32](https://github.com/zenstory-ai/novel-to-game/pull/32)).
- Removed duplicated QA reports, stale evidence surfaces, and redundant generated artifacts while retaining the authoritative runnable evidence path ([#15](https://github.com/zenstory-ai/novel-to-game/pull/15), [#25](https://github.com/zenstory-ai/novel-to-game/pull/25), [#28](https://github.com/zenstory-ai/novel-to-game/pull/28)).

### Validation boundaries

- The repository validator and 47 unit tests cover package, language, skill-budget, evidence, and example contracts.
- The Jin Ping Mei lightweight model verifier proves non-empty callback payloads but does not invoke all downstream callback consumers.
- No current example ships a runtime `signature_command` parser in v0.3.0; it is an adaptation and implementation contract, not a bundled universal parser or a requirement for every game.
- Automated checks do not prove subjective fun, long-term balance, broad device compatibility, commercial value, or rights beyond the recorded source and asset provenance.

## [0.2.0] - 2026-08-05

- Published Project Plateau as the complete English source-to-design-to-build-to-QA example.
- Established target-runtime delivery and the Minimal Evidence contract.
- Kept explicit limitations for native pointer lock, first-time human play, and subjective visual review.

## [0.1.0] - 2026-07-31

- Published the seven-skill source-grounded adaptation pipeline.
- Shipped the first playable Journey to the West and Jin Ping Mei examples.
- Added native plugin manifests and Agent Skills installation for the supported coding-agent surfaces.

[Unreleased]: https://github.com/zenstory-ai/novel-to-game/compare/v0.10.1...HEAD
[0.10.1]: https://github.com/zenstory-ai/novel-to-game/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/zenstory-ai/novel-to-game/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/zenstory-ai/novel-to-game/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.3.1...v0.4.0
[0.3.1]: https://github.com/zenstory-ai/novel-to-game/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/zenstory-ai/novel-to-game/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/zenstory-ai/novel-to-game/releases/tag/v0.1.0
