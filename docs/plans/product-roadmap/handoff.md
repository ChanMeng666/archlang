# 恢复点

本文件是本计划的恢复点，按 RM-D15 也是全部开发排期的恢复点：其他计划的 handoff 顶部只留一行指向这里（RM0.1 已落地这些指针）。新会话从本节开始读，再按 `README.md` 的"如何使用本文"走。动手前重新读一次，状态可能已经变了。

## 1. 位置（读数时间见各小节）

§1.1–§1.2c、§11、§12（已合并的 PR、发布读数、事故与过程教训）已移到 `archlang-lab/plans/product-roadmap/handoff-history.md`；2026-12-09（CG26）又把 §1.4、§2 里 2026-12-06 之前的日期会话记录、§3 里已发布版本的行、§4 里已记录的受托裁定、§7 第一条、§9、§10 移到同一文件的 "Moved 2026-12-09" 一节（原样照录）。已裁定的事项以 `rulings.md` 为准；开着的卡在 `cards.md`，排期在 `v3.md` §3。

- **RM-D27 是所有者裁定（2026-11-11，`rulings.md` §6.5，原话照录在那里）：** 阶段日期与 11-24 → 12-01 的冻结期不再挡任何卡的开工或合并；卡在真实依赖满足时开工。仍然成立：铁律；每次发布要所有者对那一次的决定（1.59.0 已决定，1.60.0 起每次另要）；动铁律或 ADR 的设计裁定与主版本的依赖升级归所有者；CI 绿是合并证据；所有者 12-01 亲自发 Show HN，那之前 `main` 保持绿。
- 发布的措辞已由 #694 写进 `docs/agents/iron-laws.md` § Owner policies："once the owner has decided that release: no decision, no tag, and neither a schedule nor an earlier release's decision is one"。每次发布都要所有者对那一次的决定。

## 2. 下一步（按车道）

**2026-12-13 外部编辑器与交付。** 复测记录见相邻研究库的 Dated roadmap evidence 表（2026-12-12 Fork inventory）。[编辑器作者 #1146](https://github.com/ChanMeng666/archlang/pull/1146) 已用 `annotate` 和 Plan JSON 的 `dims`，在等 PS4.10。12 日基线中 `describe()` 读到 1 条约束，Plan JSON 报 `droppedKeeps: 1`。建议用同一幅图验证选中约束、定位两端和交接后辨认对象。斜墙反例见 [PS4.9、PS4.10](../plan-soundness/cards.md#fork-editor-evidence)。两条实验分支服务同一编辑器。

[墙端实验](https://github.com/LB-Mike/archlang/commit/f8b6be8a0ab5c28861a6de628eac3e3cee2bd6ed) 对父版本 `a35c42a5` 的 38 图均可编译，5 张 SVG 改变，`describe` 和 `lint` 各 38 份相同。中心线长 3000 mm、厚 200 mm 的自由墙外轮廓沿长向从 3200 变成 3000 mm。FS.1 按 RM-D143 处理 T 接头，其余见 [FS.4](../../backlog.md)。剖面下游请保留楼板缺测标记；地区化图元先分别核对用途和规则适用性。以上均为研究建议，排期见 v3 §3。

**接手时先分清问题。** [v3 §3](v3.md) 决定顺序，[卡片](cards.md) 给验收条件，[裁定](rulings.md) 给边界。用最新主线、在审分支与发布记录分别核对实现、待合并和已发版状态。按主题读本节，旧轮次的“下一步”可能已经完成。查创始人两批构想（A01–A12、B01–B14）时，在 archcanvas-growth 的 `repo-index.json` 搜 `26 founder ideas` 和 `product matrix`。其中的产品组合和试验门槛供研究参考，排期仍以本仓库为准。

**用户意图与改图。** 所有者希望人说清想要的结果后，代理能承担反复试画和修正的工作。先读[设计目标、修改与接手](design/intent-and-revisions.md)。分清使用目的、不能放宽的要求、偏好和建议做法。审查改图时同时看图改了什么、原要求有没有被删掉。内部研究可在 archcanvas-growth 的 `repo-index.json` 查 `intent handoff`，从那里找对照材料。跨工具保留意图、减少人工以及专业接图仍待验证。这个方向没有新增排期或裁定。

**先问人要做什么决定。** 让代理写图，让人无需读源码也能核对结果。要选方案时，检查各方案是否都守住约束、差异是否有用、人能否选出一个。要改已选方案时，保留改前版本，列出目标变化、连带变化和未能验证的条件。约束冲突时说明冲突并让人取舍。分别记录选用、再次委托修改和下游接图，避免把失败重试计作复用。

**首次使用（2026-12-11）。** [PS-F1](cards.md#ps-f1) 已有[入口清单、代理计时和真人记录表](../public-surfaces/first-use.md)。代理知道操作路径，12 条路径均能改尺寸、从错误恢复、重开分享链接并撤销。真人样本为 0。先核对入口是否变化，保留原对照。得到观察授权后，记录新访客第一次误读和卡住的位置，完成原任务后再做下段的读图追问。只有阻塞证据成立才按 [PS-F2](cards.md#ps-f2) 逐页复测。排期见 [v3](v3.md) §3。

**SVG 与改图解释（[RM-D195](rulings.md#rm-d195)）。** 下一步在原走查完成后问读者如何判断连带变化，并按 [SR7.66](../showcase-redesign/README.md#svg-isolation) 核对 ArchLive 普通图、配色图和旧图的实际隔离。先记录受影响的宿主，别从合成样例推断线上受影响。按 [v3 §3](v3.md#svg-work) 取卡。[RM9.46](cards.md#rm9-46) 的核心和 CLI 已提供结构化面积。[RM9.49](cards.md#rm9-49) 可直接复用，精确输入与改后读数仍待做，无须等 AF25 的 MCP 工具或 RM2.2。调序、换铰侧、移门和吸附的反例归 RM2.2。[RM9.49a](cards.md#rm9-49a) 仍需读者误判的证据。宣传卡沿用 RM-D187，通用动画语法和自动回放不排期。

**发布与所有者决定。** 1.74.0 已发布（§3）。下次发布等所有者另行决定。eval 暂不复测（RM-D185），ArchCanvas 的核心升级仍由所有者暂缓。

- 独立社区包 `archlang-mep` 的静态样图已上 README、文档首页、扩展页与 playground（#1373，RM-D184）。夜间兼容哨兵已落地（#1374，RM9.70、RM-D186）。发布检查读取提示性结果。只按包的最新发布版计算连续不兼容，超过 30 天或作者放弃维护时按 RM-D186 派生接管。
- #1323 的贡献者已确认放线、提供两房样图并接受原生 PDF 平涂。RM-D192 定了洞口铺板条件，见[地板纵缝设计稿](design/floor-boards.md)。#1369 为 RM9.68 在 spec 留了 150 个 UTF-16 码元，测试守住余量。贡献者的实现是 [PR #1381](https://github.com/ChanMeng666/archlang/pull/1381)（fork，可由维护者推送）。独立复核后已[要求修改](https://github.com/ChanMeng666/archlang/pull/1381#pullrequestreview-6290402345)六项：同一行两条语句的解析回退与 `fmt` 往返、原点和派生基点超出 `MODEL_RANGE_MM`、按各后端打印精度为零的节距、密度扫描未计步、DXF 图例样块可能无缝线、发布的 schema 未写 `floor` 与 `floor_boards` 互斥。洞口做法被接受：各房间铺满自己的轴线框，相同铺法在墙轴处相接，与所有地面填充现状一致。2026-12-13 核对：贡献分支已同步上游，PR #1381 仍开放（头部 `51645e39`）。第二轮确认前六项修复，仍要求修改一处 `archlang fmt` 行为，待新提交后复核。
- README 首图已换成主页同款动图（#1378，RM-D187），文件与 ChanMeng666 的 `public/cards/archlang.svg` 逐字节相同。主页卡片重新生成后，须把新文件复制到 `.github/readme/card.svg`，并同步 README 的 alt 文字。PS-D8 的 220 KB / 24 s 预算对这张图已取消，主页卡片自己的 619 KiB 上限仍然有效。
- #1370 坡屋顶已分诊（#1379、#1380、#1386）。所有者裁定 RM-D188 收窄修订了铁律：平面上的净高分界线和房间表的分段面积只在显式选用时出现，默认输出逐字节不变；RM-D189 定了 WoFlV 计入面积的来源。开发卡是 RM9.71–RM9.78，从 RM9.71 实测剖面开始，等报告人回复。
- `AGENTS.md` 与 `CLAUDE.md` 合计上限为 5,000 字节。新增内容前先删去等量字节，保留硬规则的全部含义，改后核对实际字节数。
- 夜间兼容哨兵已跑绿两次：手动触发的 48551608315 和定时的 48606144847。
- 阶段 1b 两条车道各前进一张（train #1393 → `e8b245904`）：文档车道 RM9.51（#1384；RM9.38 已由早先提交落地，卡已标 `done`），下一张 RM9.53 第一步；核心车道 backlog 3.20（#1385）编译器块减约 14.5 KB gzip，三条路径上限按文件规则往下重取为 328,000 / 313,000 / 435,000 B，下一张 RM9.41。余项：claude.ai 连接器步骤已按帮助中心现行文字改钉（RM-D193）；`describe()` 不载入 Plan JSON 导出器目前只由 playground e2e 守住，可补一条 vitest 级的反向断言；`test/tables/equivariance-known.ts` 引用的 `doors.ts` 行号已过期。
- 云 A 文档车道（2026-12-11）做完四张：RM9.53 第一步（#1403）、RM9.52（#1361 早已合并，Snyk 复扫 Pass，本轮只记录）、RM9.44（#1405）、RM9.27（#1409）。#1403、#1405 各经两轮 Opus 新上下文评审，#1409 一轮无阻塞；三者由本地列车合并，本记录随后上车。新 backlog：LS.1（组件重命名漏改 `place`）、LS.2（编辑器不解析 `import`）、SK.3（`archlang` 技能的 Snyk W012）、SK.4（brief 技能未答时的规则）。RM9.53 的第二、三步仍开着。

**派工表（RM-D194，云端与本地并行）。** 每条车道按顺序取卡，做完一张再取下一张；卡的验收以 `cards.md` 为准，开工前用 `gh pr list` 与 `git log origin/main` 核对是否已有人做。车道之间不碰同一个文件。

| 车道 | 在哪做 | 卡（按顺序） | 主要文件 | 合并 |
|---|---|---|---|---|
| 云 A 文档 | 云端 thread | RM9.53 第一步 → RM9.52 → RM9.44 → RM9.27（已做）→ 分发轨 [EMB.4](cards.md#emb-4) → EMB.1 → EMB.2 → EMB.3（RM-D201；新建仓库、提交目录、发新包前问所有者） | `editors/vscode/README.md`、`skills/`、公开文档、`playground/`、`packages/web-component/` | low 绿即合；medium 先评审，再按 `cloud.md` 用 REST 合 |
| 云 B 设计稿 | 云端 thread | RM9.23 → RM9.30 → RM9.34 → RM9.65 设计稿 → RM9.66 审计 | `docs/plans/**/design/` | 同上 |
| 云 C 小卡与安全 | 云端 thread | O.20（high，评审后交本地列车）→ HX.5（先出两个方案给所有者选）→ RM9.18（每个工具一张 PR） | `.github/workflows/`、`spec.llm.md`、`packages/mcp*/` | high 交本地列车 |
| 本地核心 | 本机，Codex 执行者 1 | RM9.41 → RM9.54 → RM9.42 → RM9.43 → RM9.45 → RM9.62(1) → RM9.67 阶段 A | `src/` | 列车 |
| 本地第二 | 本机，Codex 执行者 2 | RM9.81（外部 PR #1399）→ 余项（`describe()` 不载入 Plan JSON 导出器的 vitest 反向断言；`test/tables/equivariance-known.ts` 的过期行号）→ RM9.25（要用 Chrome 跑独立对话） | fork PR、`test/` | 列车或单独合并 |

**Cloud lane B result (2026-12-11).** All five cards landed as design notes, no source byte changed: RM9.23 [drawing-presentation-audit.md](design/drawing-presentation-audit.md) (#1404), RM9.30 [as-built-reading.md](design/as-built-reading.md) (#1407), RM9.34 [sheet-layout.md](design/sheet-layout.md) (#1410), RM9.65 [clear-dimensions.md](design/clear-dimensions.md) (#1412), RM9.66 audit [room-type-checks.md](design/room-type-checks.md) (#1415). Owner decisions they raise: a `record as-built` language form and whether `E_OPENING_NIB` stays a refusal in a record (RM9.30 §6); an `entry` row in the furnish table (RM9.23 C2). The follow-ups are tracked in RM9.82–RM9.92. The kitchen case belongs to RM9.82 and still requires the ADR 0025 amendment. The cards’ proposed positions do not set the order in v3.

**本地两条车道结果（2026-12-11 至 12-12）。** 两条车道的卡都已做完。核心车道：RM9.41（#1413，train #1422）、RM9.54（#1419）、RM9.42（#1424）、RM9.43（#1450）、RM9.45 第 1–3 项（#1454）与第 4 项（#1456，所有者裁定 RM-D203：标签默认印净面积，图上写明口径）、RM9.62 第 (1) 项（#1457）、RM9.67 阶段 A（#1458）。第二车道：RM9.81（#1417，收进外部 PR #1399，只标宽度，RM-D202）、余项（#1408）、RM9.25（#1418）。另替云端合并了 RM9.90（#1452）和两趟列车（#1423、#1448）。每个改代码的 PR 都由 Opus 新上下文评审（每个至多两轮）；两轮用完后，协调者用评审自己的复现脚本复核，再由 Sonnet 做一次机械核对。只有 CI 绿是合并证据。评审留下的余项立为 RM9.93–RM9.99。**卡之间的依赖：** RM9.62 的第 (2)(3) 项与 RM9.67 阶段 B（等所有者的 2.0 决定）仍开着；RM9.99 依赖 #1458，已满足。**经验：** 执行者在一轮修复里把 main 钉住的舍入规律改反了（#1456 第三轮），是 Sonnet 机械核对抓到的。之后的简报都写明“改了已有断言的，逐条列出并说明”。语料扫描只扫 `.arch` 文件会漏掉 `test/tables/*.ts` 里内联的平面（#1458 第一轮），扫描要连这些一起扫。

本地协调者另管：替云端跑列车（云端不能跑 `npm run train`）；约 2026-12-17 的 TR25 复测；约 2026-12-22 用 Chrome 检查插件申诉 CASE-E4AEBBE0。RM9.68（#1381，等贡献者推 `arch fmt` 修复，只核这两处与 CI）由本地两车道会话跟进，不在本表。

**本地两条车道第二轮（2026-12-12，BW15 与 RM9.100–RM9.103）。** 核心车道：RM9.101（#1471，train #1472）；BW15.1 `site datum`（#1476）；BW15.4 `retaining left|right`（#1479，train #1480）；BW15.2 `terrain { tri … }`（#1482，train #1484）；BW15.3 墙的地面事实（#1488，train #1489，#1106 的车库值逐位相符）；BW15.5 土壤带（#1490）。BW15 的五张实现卡都已合并，BW15.6 继续停放（RM-D208）。第二车道：RM9.102（#1474，train #1475）；RM9.100 图纸适配只算表带高度（#1473，train #1480，只动适配判定，SR-D10）；RM9.103 第 (2)(5) 项（#1481，新警告 `W_ROUTE_ZERO_LENGTH`）与第 (3)(4) 项（#1486，train #1487）。#1382、#1383 经 gerontec 用自己的平面验收后关闭，他提的三点见 RM9.114。按 RM-D57/RM-D165 各开一个 PR 重定路径预算：嵌入路径 313,000→321,000（#1477），编译器路径 328,000→336,000（#1478），首次使用路径 435,000→445,000（#1483）。余项见 RM9.107–RM9.114；RM9.113 第 (1) 项（弧边内角整条丢带）要在下次发布前做。

**本地第三轮（2026-12-13，RM9.113 与 RM9.114 第 (1) 项，发版 1.74.0）。** RM9.113 第 (1)(2)(3)(5) 项（#1497，train #1498；拆除的墙不画带，RM-D210）；评审后的余项：土壤带的射线工作量计入求值步数、每道墙只算一次（#1499，train #1501），嵌入路径预算 321,000→329,000（#1500，RM-D57/RM-D212）。RM9.114 第 (1) 项（#1495，train #1496）按受托裁定 RM-D215 取读法 B：图例保留材料词，改语言参考，不改行为；gerontec 的停车平面作测试夹具（RM-D214）。1.74.0 已发（#1502，train #1503，RM-D213）：tag `v1.74.0`；核心 1.74.0、`@chanmeng666/archlang-mcp` 0.2.61、`@chanmeng666/archlang-3d` 0.12.0 已带来源证明发到 npm；MCP 注册表显示 0.2.61；jsDelivr 返回 200；线上 arch-plan 演示的 @prod 检查通过；VS Code `ChanMeng.archlang` 0.60.0 已在 Marketplace（包内核对：Identity 0.60.0、`ARCHLANG_CORE_VERSION` 1.74.0）与 Open VSX 上线；OpenAI 插件目录 1.74.0 已 Published（六项声明，审核即批），已按 Rescan；ClawHub `archlang` 1.74.0 为 latest（扫描干净）；Docker MCP 目录 PR docker/mcp-registry#6704 仍开着，其分支的 `source.commit` 已改到 `d8ea90c5322fa2ee86588e97b806f624c52eaec3`。发布后 #1505（train #1506）修了 `scripts/compat-check.mjs` 的误报：下划线开头的 `unique symbol` 成员名（如 `__@AREA_BASIS_NOTE@5685`）带着 TypeScript 每个 program 各自的符号 id，使 `test/release-compat.test.ts` 在打 tag 后的每个 PR 上都失败；记录 PR #1504 随后合并。RM-D213 的批准已用完，下一次发布要所有者新的决定，ArchCanvas 升级仍暂缓。余项立为 RM9.115（普通弧带的填充弦垂）与 RM9.116（土壤带第二轮余项，含编译器路径余量约 962 B）；RM9.113 第 (4)(6) 项与 RM9.114 第 (2)(3) 项仍开着。

**首次使用与交付。** 按 [v3 §3](v3.md) 的阶段 0 记录一次从示例到第一次成功修改的路径。图纸辨识度查 RM9.23 已完成的审计，厨房缺件查 RM9.82，Codex 和聊天客户端的入口并入 RM9.25 的设计稿。实现仍按各卡在阶段 1b 和视觉轨的位置。核对新 issue 时先检查是否来自同一项目，再决定是否满足独立来源触发条件。

**从实测住宅接手一次修改。** 按 [v3 §3](v3.md) 的既有顺序，在 [RM9.65、RM9.66、AF13](cards.md) 分别验收卷尺净尺寸、房间实际使用和受保护元素；测量师 DXF 的读入留在 [BW16](../borrow-archify-section/README.md) 设计稿，依赖 BW15。各卡写有输入、反例和可观察结果。

**追溯研究依据。** 有内部研究库权限的接手者可在 archcanvas-growth 的 `repo-index.json` 查“general agents”（最初十二项）与“Mermaid”（追加十四项）。日本黑客松及社交平台竞品的实测、受阻项目和待裁定候选，见同一仓库的 `research/HANDOFF.md` 与 `research/research-state.json`。开发顺序以 [v3 §3](v3.md) 为准，哪些建议已经获准以 [所有者裁定](rulings.md) 为准。

**2026-12-10：吞吐与线束一轮（`cards.md` 的 TR 卡）。** 测得的结论：单次 CI 运行不长，贵的是每个改动要过几遍门。当天的裁定在 `rulings.md` §6.65–§6.71（RM-D164…RM-D178）；哪些是所有者亲口、哪些是受托，以本文件 § 4 为准，这里不重复。**下一步是 TR25：** 等合并记录覆盖满七天（约 2026-12-17）后复测，读运行再下结论；它还要按生成索引分别报漂移红的 PR 运行数（RM-D172 的反向条件），并按风险层级报评审产出（RM-D177 的反向条件）。**开着的余项（以 `cards.md` 为准）：** TR26、TR27、TR29–TR34、TR36–TR41；TR32、TR33 的依赖是触发条件，其余都写“依赖无（线下）”。**提议改 CI 或合并规则之前**，先读 `cards.md` 里 TR16 起的各卡，和私有记录 archlang-lab/plans/harness-and-throughput-2026-12-10.md：它列出了已按证据否决的方案与测得的数字。**协调者的建议，不是裁定：** TR25 报告之前不再开新一轮 CI 改动。

**DXF 交付（2026-12-06 加，12-07 更新）：** RM4.3（图层线宽）、RM4.3d、RM4.3b、RM4.3c 都已合并。实测发现 main 的 DXF 头写 AC1015 但正文是 R12 写法，AutoCAD（TrueView 自带的内核 `accoreconsole`）、ODA 与 Autodesk Viewer 整份拒读；RM4.3d（#1223）写成完整的 R2000 文件，RM4.3b（#1227）给图案填充写定义线（AutoCAD 与 ODA 此前默默丢掉它们），RM4.3c（#1222）把 ezdxf 读回放进 CI（`check:dxf`），ODA 往返与 AutoCAD 内核打开/打印只在本地跑（许可未确认；PyMuPDF 渲染也只在本地，AGPL）。现在全部示例 AutoCAD 内核能打开、ODA 往返完整。所有者 2026-12-07 在 DWG TrueView 屏幕上看过 studio：墙是粗线、墙内有斜线。2026-12-07：RM4.3e（#1248，train #1253）与 RM4.3f（#1250，train #1255）都已合并。RM4.3e：Viewer 实测单块图案填充约 10 万段（只算画出的短线）时被静默丢掉，上限取一半 5 万，超过时比例放大到最小整数倍（示例里只有 ferry-terminal 两层木地板与 health-centre 沙地 ×2）；卡里写的"Design is empty"没能复现。RM4.3f：结构律查指针类型、保留块改到 0 层（摘要钉移动由入库的撤销投影证明）、deck/paving 对齐 SVG、concrete 的 DXF 线宽改 hairline（所有者：只改 DXF）、PyMuPDF 不进 CI（所有者）。DXF 交付的卡已做完。实测证据、Viewer 截图、AutoCAD 打印件与二分用的脚本在 archlang-lab 的 `plans/product-roadmap/evidence/2026-12-06-cad-interop/`；RM4.3e 的 Viewer 密度实测（方法、各档段数、人工一轮截图、比对脚本）在同目录旁的 `2026-12-07-rm43e/`。DWG TrueView 2027（含可脚本化的 `accoreconsole`）、ODA File Converter、LibreCAD 与一套按 `e2e/requirements*.txt` 锁定版本的 ezdxf 环境已装在所有者的机器上；路径、版本、许可、重装方法与本地跑全量 `check:dxf` 的命令在 archlang-lab 的 `tools/cad-readers.md`（本仓公开文档不写本机路径）。ArchLang 1.71.1 及更早版本写出的 DXF AutoCAD 打不开；这些修复已随 1.72.0 发布，到 ArchCanvas 仍等所有者决定升级，archcanvas `docs/TODO.md` 已写明在那之前不给 CAD 试用者发 DXF。

**承重墙：所有者亲口批准纯标注的标记。** 所有者在对话里答“我选择批准”（`rulings.md` §6.64，RM-D163），答复了 RM-D161 留给所有者的问题。铁律 D25 改为：墙仍然没有结构属性、不做承重检查，唯一例外是墙上的纯标注 `load_bearing` 标记，只影响画法、图例和可选的 DXF 图层；编译器不从它推断、也不声称任何结构含义；文档和输出写明它是标注，不是结构校核；`shear`、`fire-rated` 仍然不做。`README.md` §4 的“不做”行相应收窄。RM9.63 从设计稿升为可排期的卡，在 `v3.md` §3 阶段 4，验收在 `cards.md`。只改了文档，没有改代码、spec 或 lint。发版和下游应用升级编译器的付费评测仍由所有者对每一次单独决定。

**房间重叠分两步。** 所有者把这件事委托给代理（"请你帮我做出最佳决策"），受托决定 RM-D162（`rulings.md` §6.63）：新卡 RM9.67。阶段 A 在 `v3.md` §3 阶段 1b 核心车道 6b：总数对重叠区域只算一次，strict 下重叠升为错误。阶段 B 在阶段 5：下一个大版本里默认错误，作者显式允许时才放行。

**竞品对照后补进路线的五项。** 所有者答“要进路线图”（`rulings.md` §6.62，RM-D160）：承重墙 RM9.63（当时只出设计稿；后来所有者亲口批准纯标注的标记，见上一段）、英制输入归已有的 RM9.8、光标高亮 RM9.64（backlog UF.2）、净尺寸写房间 RM9.65（UF.5，先设计稿）、按房间类型的检查 RM9.66（先审计）。排期在 `v3.md` §3 的阶段 0、2、4、5。没有改任何代码、spec 或 lint。

**2026-12-08（另一场）：开发搬到云端；目录与商店的发布路径收口。** 所有者把开发放到 Claude Projects（云端 thread）上，本地只留发版和要登录的事：规则在 `docs/agents/cloud.md`（云端缺什么、所有者专属的事、没有钩子时的本地门、REST 合并、云端准备发版 PR 而由所有者机器上的 thread 发版、用量约束；为什么不加 `v*` tag 规则集），裁定 RM-D153…RM-D159（`rulings.md` §6.61）。已合并：#1289（VS Code Marketplace 改 Trusted Publishing：一次 `gh workflow run publish-openvsx.yml --ref v<core>` 无 token 发 Marketplace 与 Open VSX，Chrome 上传只作后备；Marketplace 侧的策略已由协调者建好、状态 Active）；#1290（`docs/integrations.md` 的 OpenAI 第 6 步：发布后 OpenAI 自己重扫托管服务器，部署改了工具或说明后在门户按 Rescan）；#1291（Anthropic MCP 目录审核意见：服务器说明不再叫助手跑 `npx` 或 CLI；托管版 `compile` 去掉 `png` 与 `width`，npm 版保留；部署后从线上读回核对过，OpenAI 门户已 Rescan，O.11 因此关闭）。Claude 连接器目录已上线（https://claude.ai/directory/archlang，社区连接器）。Claude 插件目录仍未上线：申诉 CASE-E4AEBBE0 已发，约 2026-12-22 无回复就撤回重交（所有者已同意，§3）。新卡：HX.5（`spec.llm.md` 仍叫读者在 shell 里跑 `npx`，审核员可能再提）、O.20（`publish-openvsx.yml` 拉发布工具时开着安装脚本）。archcanvas 的 4 个停用云端定时任务已删除，提示词备份在 archcanvas-growth `ops/email-newsletter-stack.md`。目录与商店的现状以 `docs/seo.md` § 8 为准。

**2026-12-08：CV11 做完，UF.13 诊断，docs 站点等 npm。** `v3.md` §3 阶段 1b 核心车道第 0 项 CV11 已做：规则 `W_HOB_NO_LANDING`（#1092，`finish` 的点名例外是所有者裁定 RM-D150）与示例第二步（#1279，RM-D151）。issue #1273（backlog UF.13，英制字面量逐个舍入）按 RM-D149 只做诊断与文档（#1277），改语义挂在 RM9.8 下等所有者的 ADR。nightly #1282 的两个红：secrets 是 #1092 分支新提交的摘要行误报（指纹随 #1092 进了 `main`），e2e-prod 是 1.72.1 发布的时间差；后者由 #1284 根治（RM-D152）。三者经 train #1286 合并；合并后手动跑的 nightly（run 47840489322）全绿，#1282 已由它的报告任务关闭。教训写进了 `docs/agents/gotchas.md`（nightly 的 gitleaks 扫所有分支）与 `.claude/rules/docs-prose.md`（ADR 不写裁定号）。核心车道下一项是 backlog 3.20。

**v3（2026-11-18）：排期以 [`v3.md`](v3.md) §3 为准。** **ArchLang 已开工（RM-D65，所有者 2026-11-18，`rulings.md` §6.28）。** 按以下顺序做（阶段 0 的文档卡可以并行）：

**2026-12-02 规划一场（受托裁定 RM-D125…RM-D139，`rulings.md` §6.53、§6.54；不做开发，只裁定与排期）：** 等所有者的各问一并裁定：竞品第 3 轮 §5 与影片发现 §6 的八问、ADR 0036 第 1 至 3 条（采纳）、RM9.27 的措辞、backlog 的 3.1(b)/M.9/M.14/D.7/FW5b/VA.3、M.20 与 M.20a 的一次 bump、§4 里更早的 RM1.3c/MF-D7/MF-D3(b)/AF9 阶段 B/TP4/TR5，以及开着的 Dependabot PR。此前没有 v3 位置的卡（RM9.23–RM9.62 中未做的、backlog 3.20 与正确性余项）全部排进 `v3.md` §3 的阶段 1b。**下一轮从阶段 1b 的两条车道开始**：文档车道先 RM9.17，核心车道先把 #1092 做完、再 3.20、再 RM9.41。实施时顺手同步：backlog 的"Awaiting an owner decision"表与 M.9、M.14、D.7、M.20、M.20a、FW5b、VA.3 的状态（改完跑 `gen:backlog-index`），ADR 0036 的 Status，cards.md 里 RM9.55、RM9.57 的依赖行。1.70.0 已由所有者同意（RM-D140，§6.55）。

**2026-12-02 3D 接缝一场：** 3D 预览里同饰面地板之间的接缝线、接缝处漏出的侧面、地板被洞口切开后的内部线已修（#1114，关键帧按 CI 重钉）；余项记为 backlog FS.1–FS.3（#1115）。FS.1（厚墙端头凸出薄墙外侧，平面与 3D 都有）由受托裁定 RM-D143 定为要改（`rulings.md` §6.56），范围限定为 T 形（端头落在另一道墙连续段内部），排在 `v3.md` §3 阶段 1b 的核心车道、1.70.0 之后；L 角与多墙汇交处的同类凸出另记 FS.4（`decision`，FS.1 落地后再定）；FS.2、FS.3 是 `todo`，未排期。

**开着的 issue 与它们的卡（2026-12-11 读，以 `gh issue list` 为准）。** 12 月 13 日复查：同一地块的 [#1382](https://github.com/ChanMeng666/archlang/issues/1382#issuecomment-7649036771) 和 [#1383](https://github.com/ChanMeng666/archlang/issues/1383#issuecomment-7649037283) 已由报告人验收并关闭，详见 v3 §3。请求全部合并进 `main` 或明确不做并说明理由后，留言再关。部分交付时留言并保持开着。PR 写 `Closes #n` 的，合并时自动关。

| issue | 卡 | 状态与关闭条件 |
|---|---|---|
| [#1370 坡屋顶下的净高与可用面积](https://github.com/ChanMeng666/archlang/issues/1370) | 已分诊，RM-D188，RM9.71–RM9.78；[英文设计稿](design/sloped-ceilings.md)、[DS13](../drawing-set/cards.md#ds13--band-envelopearchlang3d-sectionelevation--todo--68-日--opus--依赖-ds12)、[DS15](../drawing-set/cards.md#ds15--楼梯进剖面--todo--45-日--opus--依赖-ds12ds13)、[3D.4](../../backlog.md#3d4--pitched-roofs-in-the-3d-preview-design-first--todo) | 已[回复](https://github.com/ChanMeng666/archlang/issues/1370#issuecomment-7589043361)报告人，请他提供同一房间改造前后的实测剖面，现在等报告人。WoFlV 计入面积由分析选项下的 `describe()` 提供（RM-D189）。先在上层和阁楼平面画 1 m、2 m 净高分界线，再按房间列分段面积和 WoFlV 计入面积。RM9.74 和 RM9.75 交付且报告人的实测样例通过验收后关闭。 |
| #1323 实尺地板纵缝 | RM9.68（RM-D180、RM-D192），贡献者 PR 驱动 | [PR #1381](https://github.com/ChanMeng666/archlang/pull/1381) 仍开放，分支已同步上游。等贡献者按[第二轮评审](https://github.com/ChanMeng666/archlang/pull/1381#pullrequestreview-6307646331)修复格式化往返。PR 合并（`Closes #1323`）时关闭。 |
| #1106 坡地车库（gerontec） | BW11、BW13（已做）、BW19、BW20（已做）；BW15 地形与挡土墙（RM-D204…RM-D209）；BW16 DXF 场地导入（设计稿，未开工） | BW15.1–BW15.5 已合并（#1476、#1479、#1482、#1488、#1490；BW15.3 的车库值与设计稿 §6 逐位相符），BW15.6 点高程停放（RM-D208）。BW16 落地或明确不做时关。 |
| #681 `walls from rooms` 的墙段 | CRF1 → RM7.2（阶段 4） | RM7.2 合并时关 |
| #405 德国图纸的缺口 | RM4.4（按触发），天窗见 RM9.78 | 清单其余项做完或逐项说明不做时关；按 Daniel 规则不再追问 |
| #344 从图片/PDF/分割图导入 | 阶段 5 的 RM3.3（按触发：第二个独立来源带样本来问） | 实验性导入的文档与工具已有；触发前保持开着 |

- 每次合并之前先看 `main` 最新一次 push 的运行：普通 PR 不跑 Windows、Node 18、Node 20，这几条腿只在 push 上才跑（#1045 之后 Windows 腿红了而没人看见）。

动编译器路径的卡在 PR 里写出 `npm run size:embed` 在 `main` 和分支上的数字；能放进惰性 chunk 的放进去。
抬上限是放松检查，要所有者对那个 PR 的批准（`REVIEW.md`）；唯一的例外是 `iron-laws.md` 允许的、按规则重取的 `embedPathBudget`。

**给执行者的简报加两行：** 状态文件按卡命名（`state-rm1.3a.md`，不叫 `state.md`）；scratchpad 里的其他文件（PR 正文等）也用唯一文件名（`pr-body.md` 在同一会话被两个代理互相覆盖过）。

## 3. 日历

**参考日期，不是门（RM-D27，所有者 2026-11-11，`rulings.md` §6.5）。** 日期按人的节奏写成，现在只用来排顺序和估量；任何一张卡都不因为某个日期没到而不开工或不合并。仍是真日期的只有两类：所有者 12-01 亲自发 Show HN（那之前 `main` 保持绿）；两个读数日（agent-reach、RM-D2），量的是外部信号的时间窗。发布日期是提给所有者的建议，每次发布仍要所有者对那一次的决定。

| 日期 | 事 | 规则 |
|---|---|---|
| 2026-12-13 | [1.74.0 已发布](https://github.com/ChanMeng666/archlang/releases/tag/v1.74.0)（`v1.74.0` → `d8ea90c53`） | 核心 1.74.0、MCP 0.2.61、`archlang-3d` 0.12.0、VS Code 0.60.0（Marketplace 与 Open VSX）。`arch-plan` 0.1.3、`archlang-font-cjk` 1.0.1 沿用 |
| 约 2026-12-22 | Claude 插件目录申诉 CASE-E4AEBBE0 的期限 | 先在 Chrome 里读案件页；仍无回复就撤回提交（Settings → Withdraw，会关闭申诉）并用同一仓库、路径 `plugins/archlang` 重交（RM-D154，所有者已同意） |
| 待定 | 1.74.0 之后的下一个版本 | 由所有者对那一次另行决定 |

| 2027-01-06 → 01-08 | RM1.1b 首次接触复测（第二次） | 版本照 `cards.md` RM1.1b（在别的版本上量要写明）；离线的部分（brief、计数、审计）代理可做；**付费的运行归所有者**（`eval:live` 等，iron-laws）；数字附在 01-09 的 agent-reach 读数里，结果记在 §6 |
| 2027-01-09 | agent-reach 读数（窗口到 01-05） | 附 RM7.3 的三项自检 |
| 2027-01-31 | RM-D2 读数（窗口到 01-28） | 附 RM7.3 的三项自检；不足两项时收缩到轨 1、4、7 |

## 4. 只有所有者能做的事，与仍等所有者的裁定

- **2026-12-11 所有者裁定：** README 首图换成主页同款动图，并取消该卡原有的 PS-D8 体积和时长限制。见 [RM-D187](rulings.md#rm-d187)（§6.76）。
- **2026-12-11 所有者亲口选择 “Narrow amendment, opt-in”（RM-D188）：** “One roof edit moves line and number together.” 平面净高线和房间表各自显式选用，完整原话见 `rulings.md` §6.77。
- **2026-12-11 所有者按推荐落档（RM-D189）：** “按照你的推荐进行落档。” WoFlV 计入面积和各区间面积由分析选项下的 `describe()` 提供，房间表只打印，见 `rulings.md` §6.78。
- **2026-12-10 所有者裁定：** 社区包展示、eval 与本次发布、兼容哨兵与接管条件见 `rulings.md` §6.73–§6.75（RM-D183…RM-D186）。
- 决定下一次发布是否、何时发（1.65.0 已由 RM-D67 决定并发布，见 §1.2c 末行；1.66.0 由所有者 2026-11-21 交协调者判断，RM-D76，§6.33；1.67.0 由所有者 2026-11-22 交协调者判断，RM-D84，§6.36）；#603：RM-D43（2026-11-15）之后由 RM5.4（#781）迁移完，#603 已关（原 RM-D34 的"Show HN 之后"作废）。决定之后 tag 与发布链由代理跑，只在 OTP/2FA、登录、账号或令牌的创建、条款与声明的确认、本机文件选择器处停下。

- **登录、2FA、站点权限授予、新账号、条款：** VS Code Marketplace 与 OpenAI 目录的发布已由 RM-D41 交给代理（含以后的版本），代理只在这些处停下；**新的或改变的声明先交所有者**。Cloudflare 控制台的改动（`docs/seo.md` § 8）。

- **仍是所有者的（2026-11-22 UTC 更新）：** 下一次发布的决定（§3）；放宽检查或往上抬体积上限（每个 PR 各问一次；只有三条路径上限按规则往下重取已由 RM-D83 交给协调者，`viewBudget`、`growthBudget` 不在内）；RM1.1b（2027-01-06 → 01-08）里付费的运行；NR.16 概念表那一半要的 `SYNONYMS_VERSION` bump（backlog M.20a）；AF9 的阶段 B（RM-D70）；2026-12-01 Show HN；登录/2FA/条款（见上）；Docker 的 docker/mcp-registry#6704 等 Docker 合并；关 #544（代理也可以关，那是所有者在 #532 的线程）。

- **2026-12-02 的受托裁定（RM-D125…RM-D139，`rulings.md` §6.53、§6.54；所有者请协调者对“需要我亲自做判断的”各项做最佳决策并排期，只对那些件，可一句话推翻）：** 所有者同日裁定（§6.55）：1.70.0 在 P1 四张合并后发（RM-D140），RM9.27 措辞已定（RM-D141），花钱与登录的事搁置（RM-D142）。仍是所有者的：1.70.0 之后的下一次发版、RM1.1b 付费的部分。
- **2026-11-30 的受托裁定（RM-D117、RM-D118，`rulings.md` §6.49；所有者说“请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。”，只对这两件，可一句话推翻；协调者代记）：** HX.1 做托管服务器的 DXF 下载地址 `GET /dxf/<payload>`（仿 `/svg/`，只出 DXF）；HX.4 的公开描述先改措辞，不等 HX.1。卡在第 11 轨，都是 `todo`、没排日期，顺序就是门（RM-D27）：RM9.38（HX.4 第一步，纯文档，0.5 日）→ RM9.39（HX.1，约 3 日）→ RM9.40（HX.2 的限时试验，0.5 日，时限 1 日，停止条件在计划 § 6）；HX.3 仍 `parked`。ADR 0036（`docs/adr/0036-no-local-bridge-agents-reach-archlang-through-text.md`，Proposed）的第 1 至 3 条仍是所有者没有裁定的提案；第 4 条按上面的裁定走，ADR 末尾有补记。计划全文在 `docs/plans/hosted-export.md`，backlog 条目是 HX.1 至 HX.4。仍是所有者的：发布（HX.4 第二步的 `server.json` 随下一次发布，经 `release:pin`）、DNS 与 Workers 计划、平台测量若要求改 `cpu_ms` 或体积上限、以及上面任何一条的推翻。
- **2026-12-10 受托裁定：** 仍可一句话推翻的是 RM-D164、RM-D167、RM-D168、RM-D172…RM-D174、RM-D177（`rulings.md` §6.65、§6.68–§6.70；RM-D177 是评审的产出先测再动层级）与 RM-D179…RM-D182（§6.72）；RM-D165、RM-D166、RM-D169、RM-D170 已批准（RM-D175），RM-D176（密钥扫描的摘要行形状例外）已批准（RM-D178，§6.71）。
- **2026-12-08 留给所有者的：** Claude 插件的“收集或传输用户数据”开关（门户说调用远程 MCP 的插件应选是并链接隐私政策；申诉有结果后再定）；在本地会话里输入 `/send-to-project` 建 Claude Project（云端 thread 的规则以 `docs/agents/cloud.md` 为准，项目指令只指向它）。

## 5. 怎样合并

- 串行合并（代码 PR 走列车，见下）：required checks 是 strict 的，一个 PR 合并后其余都会 `BEHIND`。按层级（`node scripts/risk-tier.mjs`；`docs/agents/commands.md` § Merging a PR）：low 在 CI 绿后合；medium 另要一次新上下文评审；high 还要主会话的判断（所有者 2026-11-09 的长期批准）。每个 PR 至多两轮红队。

- `BEHIND` 的分支用 `npm run sync:main -- --push` 同步（TP1，#754），不用 `gh pr update-branch`（它是 GitHub 的文本合并，会让 `test/INDEX.md`、`docs/agents/module-map.md` 等生成文件过期，`docs/agents/gotchas.md` § PRs & CI）。脚本解不了的冲突停下交给代理，解完 `-- --continue`。同步后的头仍然每次重新红队，它打印的重点清单随红队的简报一起给，然后再钉新头（RM-D37；`docs/agents/commands.md` § Merging a PR）。
- **记录少开 PR（RM-D37，P0-4）：** 默认一场会话结束时合成一个 `docs(plans)` 记录 PR；记录也可以随它所记录的代码 PR 一起走。每多一个 PR，就多一条会 `BEHIND` 的分支。
- **合并列车（FT2）：** 代码 PR 用 `npm run train -- <pr> …` 一次性上车（一次完整 CI），红队读列车头并贴 `reviewed <列车头>`，再 `npm run train -- --land <列车 PR> --wait`；被丢下的 PR 照旧 `sync:main`。步骤见 `docs/agents/commands.md` § Merging a PR 第 2 步。
- **合并任何东西之前（列车，或直接合并），先查有没有开着的 `train/*` PR：** `gh pr list --search "head:train/"`。各会话合起来一次只跑一列车，别在列车底下挪动 `main`（它在一次构建中被挪过三次）；手上有评审好的 PR，就交给跑列车的会话，或等它落地。
- **一次只同步一个（RM-D37）：** 只适用于不上列车的 PR（被列车丢下的，或单独合并的）；几个 `BEHIND` 的代码 PR 先一起上一趟列车，同步只留给上不了车的。几个这样的 PR 同时 `BEHIND` 时，只同步下一个要合的（最早评审过、CI 绿的那个），其余等它合并；每次同步都起一次完整的 CI，全同步只有一次不白跑。
- 3D 回放的改动：除了终帧与海报，还要比对升墙中途的帧（`cards.md` §0）。关键帧从 CI 打印的哈希重钉，`check-3d` 红着不合并（`.claude/rules/archlang-3d.md`）。
- 执行者可能长时间等待时，先写状态文件；机器忙时小改动先提交，报告"门禁未跑"（`cards.md` §0；`docs/agents/orchestration.md`）。本地跑不了指定的 vitest 文件（门禁钩子挡住），以 CI 为准；不用自制的替身代替 vitest。

## 6. 首次接触复测的测量表（RM1.1a、RM1.1b）

固定句（RM-D3）："六份 brief 写成的平面里有 N 个缺陷，最终 lint 报出 k 个。"不提模型名，不叫 benchmark。`../plan-soundness/handoff.md` §4 只留一行指针指向本表；该表里 2026-10-27 及更早的行原样保留。

RM1.1a 的兜底：1.59.0 到 2026-11-23 还没打 tag，就量当时 `main` 的提交，"量的版本"一栏写完整 SHA，"说明"一栏写第一个包含它的版本（CR10 的发布说明引这两样）。

| 卡 | 量的版本（或 SHA） | N 个缺陷 | lint 报出 k 个 | 日期 | 说明 |
|---|---|---|---|---|---|
| RM1.1a | 1.60.0 | 57（1 B / 21 N / 35 m；去掉 2 条面积口径的行为 55） | 8（+1 部分） | 2026-11-14 | 量的是 1.60.0 而非计划写的 1.59.0（跑的时候 1.60.0 是当前版本）；第 1 臂、冻结提示、六份 brief。证据（所有者本机）：`D:\github_repository\claude-kept\2026-11-15-archlang-session4-record\rm1.1a\`。固定句：六份 brief 写成的平面里有 57 个缺陷，最终 lint 报出 8 个（另有 1 个部分）。第二个提示臂见卡 RM1.1c |
| RM1.1b | 1.61.0（01-06 → 01-08，附在 01-09 读数里） | | | | |

## 7. 另一仓库（archcanvas-growth）

- **还欠 growth 的：** (1) #68 写的是 #694 当时还开着；#694 已于 2026-11-11T00:59Z 合并（`c5513950`），growth 的 `strategy/decisions/2026-11-12-archlang-rm-d27-and-1.59.0.md` 已补这一句（growth PR #69，开着，未合并）。(2) 读数日（2027-01-09、2027-01-31）附 RM7.3 的三项自检。(3) 所有者在 #532 承诺的 "I will post here when the section-line card has a PR" 还没有兑现：触发是**剖切符号那一半**（RM6.1 第二半）开 PR，不是 #721（#721 只是楼板与净高那一半）（这是本仓库的 issue，不在 growth）。
- 本仓库欠的：RM-D5 的 drawing-set D 记录随 RM1.2b 第 3 条的 PR 一起落。

## 8. 外部贡献者

- **gerontec**（#532、#533、#544）：PR #533（`winders`）已合并（`0617d272`）并随 1.58.0 发布。#544 的回复已发出（<https://github.com/ChanMeng666/archlang/issues/544#issuecomment-6782842533>，2026-11-11T00:06:55Z）：`winders` 已发布；两个事实排在 2027-01-10 起的批次首位，设计稿在 11 月最后一周，会在 #544 贴链接请他看；欢迎 ST.2 的 PR；`archlang-section` 列进 docs（随 #693 合并）。**承诺了要做的：** ~~设计稿 `slab-and-section.md` 写成后在 #544 贴链接~~（已于 2026-11-11T12:36:10Z 贴出：<https://github.com/ChanMeng666/archlang/issues/544#issuecomment-6795980962>）；RM6.1 的剖切符号那一半开 PR 时在 #532 留言（#721 不算）。他以 MIT 给的 `haus_winders.arch` 还没有当夹具用。跟进项 backlog ST.2（行走线画成弧）、ST.3（3D 把 winder 平台建成平的）。2026-11-13 他又报两件，所有者 2026-11-14 在 #532 答复（RM-D38、RM-D39，`rulings.md` §6.12）：到达 winder 平台进核心（卡 ST.4，**承诺：** 他不提 PR 就排进下一批并在 #532 贴链接）；`stair_check.py` 留在下游，docs 已链接（#767）。fork PR 的每次推送都要 `gh api -X POST .../actions/runs/<id>/approve` 才跑 CI。
- **gerontec #1381（RM9.68，fork PR）：** 不轮询。他推送后只核两处 `arch fmt` 修改与 CI，绿就合并，不做第三轮评审。若落后于 `main`，列车拒收 fork，按 `docs/agents/commands.md` 的 fork PR 流程同步。
- **bobsch-io（Daniel）**：#362 的事实说明已发出（<https://github.com/ChanMeng666/archlang/issues/362#issuecomment-6782843000>，00:06:56Z），没有提问。按 Daniel 规则不再发第二条，不向他提问，不按他的答复排期；RM4.4 的触发只有他的下一批 issue 或所有者一句话。
- **#405**：补记已发出（<https://github.com/ChanMeng666/archlang/issues/405#issuecomment-6784462072>，2026-11-11T01:40:06Z，01:45Z 读）：L 形洞口栏杆已在 1.55.0 交付；清单其余各项是卡 RM4.4。RM0.4 至此做完。
- **#344**：在等提问者给样本 mask 和类别名，不是欠。
- 开着的 issue（01:24Z）：#344、#405、#544、#680–#684。#683 由 RM0.2b 关闭；#684 由 RM1.8 回答；#680、#681、#682 分别是 RM1.6a/b、RM7.2、RM4.3。

§11、§12 已移走，见 §1 的指针。
