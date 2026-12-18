# 恢复点

全项目恢复点（RM-D15）。开工前重读本文及 `README.md` 的使用说明。其他计划只留指针。
状态查卡片标题与[生成索引](cards-index.md)，决定查[裁定](rulings.md)和[索引](rulings-index.md)，顺序只看 [v3 §3](v3.md)。
历史见相邻库 `archlang-lab/plans/product-roadmap/` 下的 `handoff-history.md` 和 `evidence/2026-12-13-handoff-history-2/`。

## 1. 位置

- **RM-D27（所有者）：** 阶段日期不挡任何卡的开工或合并，卡在真实依赖满足时开工。仍成立：铁律；每次发布要所有者对那一次的决定（`docs/agents/iron-laws.md` § Owner policies）；动铁律或 ADR 的设计裁定与主版本的依赖升级归所有者；CI 绿是合并证据。
- 1.74.1 已发布（RM-D226，已用完）：**下次发布要所有者新的决定。** eval 暂不复测（RM-D185）；ArchCanvas 的核心升级由所有者暂缓。

## 2. 下一步

核对 `main`、开放 PR 与已发布版本。[取卡顺序](v3.md#next-work) · [取舍](rulings.md#rm-d296) · 证据在 archlang-lab 索引搜 `roadmap-coverage`。

**派工**　先用 `gh pr list` 排重，文件互斥（RM-D194）。

| 车道 | 在哪做 | 卡（按序） | 主要文件 | 合并 |
|---|---|---|---|---|
| 云 M、云 D（RM-D258） | 云端 thread | M 下一张 [AF49](cards.md#af49) → AF50，D 下一张 [AF48](cards.md#af48)，文档线程下一张 [RM9.222](cards.md#rm9-222)。AF32 等 AF29。EMB.3 等外部触发 | M 负责 MCP，D 负责[宿主示例](design/agent-design.md#editor-host) | 见 `cloud.md`，high 交本地列车 |

**本地协调者：** 读 TR25 的运行出报告；Claude 插件已重交，等审核（RM-D274–RM-D279）：用 Chrome 看插件页；审核结束前各车道都不改会进 `plugins/archlang/` 的源（`skills/`、版本号等，见 `docs/integrations.md`）。

**本地核心**　RM9.204 按 [RM-D303](rulings.md#rm-d303) 以已合删减交付，`edges`、`slide both`、`roof_window` 的 spec 文字随各贡献 PR，#1657 不再等维护者 PR。RM9.176 已落地（vitest 3，合并后第一次夜间待读）；RM9.239 开着。按 v3 §3 接有界性、实测剖面和跨层事实，再给 #1682 的读取方补 RM9.192、RM9.193。AF43 第 4 步等审核，RM9.159 的 stdio 源码上限、RM9.136 (2) 与 RM9.138 (1) 归所有者。RM9.94 (1)、RM9.109 (3) 另余。

**本地剖面**　BW12 稿，接 [RM9.206](cards.md#rm9-206)、DS13、DS15、DS23（RM-D286、RM-D293）。只在 `packages/archlang-3d` 画剖面，屋顶线等 RM9.77，跨层延续先看 RM9.199。

**第二执行位的空档**　可视化展示（[RM-D317](rulings.md#rm-d317)）余下按 [RM9.244](cards.md#rm9-244)–[RM9.246](cards.md#rm9-246) → [RM9.247](cards.md#rm9-247)、[RM9.248](cards.md#rm9-248) 走（[RM9.241](cards.md#rm9-241)–[RM9.243](cards.md#rm9-243) 已完成），是所有者点名要做的一轮；其后先接剖面线（[RM-D318](rulings.md#rm-d318)、[RM-D321](rulings.md#rm-d321)）。公共页面改版（RM-D312）余下 [RM9.236](cards.md#rm9-236)–[RM9.238](cards.md#rm9-238)、[RM9.240](cards.md#rm9-240)、[RM9.249](cards.md#rm9-249)、[RM9.250](cards.md#rm9-250)、[RM9.261](cards.md#rm9-261)、[RM9.262](cards.md#rm9-262) → RM9.223 → [RM9.227](cards.md#rm9-227)；RM9.222 归云端文档线程。不与剖面、查看器各开一组。

**本地视觉车道（独占 `packages/mcp-worker/src/viewer/`）：** EMB.8、EMB.10–12 与 RM9.163–166 按依赖开，EMB.13 只按触发；合并即部署托管 worker。

**开着的技术余项（按 v3 §3 取，卡内有验收）：**
- **测量**　首个完整 UTC 周后按 [RM9.223](cards.md#rm9-223) 在 growth `data/metrics-log-notes.md` 记录 RM-D216 的 L4 加载比与 L5 分享编辑代理，不等 PS-F1。真人研究另列。RM9.118 沿用白名单，RM9.119 依触发。
- 核心车道另有：RM9.62 (2)(3)；RM9.67 阶段 B 等所有者的 2.0 决定；RM9.98、RM9.107、RM9.110。
- 设计稿余项 RM9.82–RM9.92（厨房缺件归 RM9.82，需 ADR 0025 修订）。现状记录接 RM9.224，`E_OPENING_NIB` 仍拒绝，门厅不添默认摆设（RM-D198、RM-D199）。英制先做 RM9.8a，房间和墙改名只改已解析引用（RM-D200）。
- **TR25：** 合并记录满七天（约 12-17）后复测，读运行再下结论；另按生成索引分别报漂移红的 PR 运行数（RM-D172 反向条件），按风险层级报评审产出（RM-D177 反向条件）。TR25 报告前不开新一轮 CI 改动（协调者建议，非裁定）。提议改 CI 或合并规则前，先读 `cards.md` TR16 起各卡与私有记录 `archlang-lab/plans/harness-and-throughput-2026-12-10.md`。
- **首次使用：** [PS-F1](cards.md#ps-f1)（[记录表](../public-surfaces/first-use.md)）真人样本为 0；获授权后记新访客的误读与卡住处，阻塞证据成立才按 [PS-F2](cards.md#ps-f2) 复测。
- **SVG 与改图解释（RM-D195）：** 在读者走查后问如何判断连带变化；按 [SR7.66](../showcase-redesign/README.md#svg-isolation) 核对 ArchLive 隔离，先记录受影响的宿主。精确输入与面积读数复用 [RM9.49](cards.md#rm9-49)。RM9.49a 需读者误判的证据；反例归 RM2.2。
- **外部编辑器：** [编辑器作者 #1146](https://github.com/ChanMeng666/archlang/pull/1146) 用 `annotate` 与 Plan JSON 的 `dims`，等 PS4.10；斜墙反例见 [PS4.9、PS4.10](../plan-soundness/cards.md#fork-editor-evidence)。墙端实验是研究建议：FS.1 按 RM-D143 处理 T 接头，其余 FS.4。
- **用户意图与改图**　[设计目标与接手](design/intent-and-revisions.md) → [对话中的图纸](design/chat-replies.md)。托管比较复用云 C 的 AF25。交接与后续顺序见 [v3 §3](v3.md#chat-replies)。核对所选版本与原约定，不能只看当前图是否通过检查。AF31 后接 AF51（RM-D305）。
- **代理与扩展**　[v3 §3](v3.md#agent-design) · [合成反例](design/agent-design.md) · [宿主升级](design/agent-design.md#host-upgrade)。`archlang-lab/index.json` 搜 `agent-design`、`webwriter`。产品测试自带夹具。
- 实测住宅接手改图：卷尺净尺寸、房间实际使用、受保护元素分别在 RM9.65、RM9.66、AF13 验收；测量师 DXF 读入见 [BW16](../borrow-archify-section/README.md)；本地 DXF 读取器（`check:dxf`）见 archlang-lab 的 `tools/cad-readers.md`。

**常设做法：**
- README 首图是主页同款动图（RM-D187，与 ChanMeng666 `public/cards/archlang.svg` 逐字节相同）；主页卡片重新生成后，把新文件复制到 `.github/readme/card.svg` 并同步 README alt。
- 社区包 `archlang-mep`：夜间兼容哨兵只按最新发布版计连续不兼容，超过 30 天或作者放弃维护按 RM-D186 接管。
- 动编译器路径的卡在 PR 里写 `npm run size:embed` 在 `main` 与分支上的数字；抬上限要所有者对那个 PR 的批准（`REVIEW.md`，例外见 `iron-laws.md`）。
- 合并前看 `main` 最新一次 push 的运行（Windows、Node 18/20 只在 push 上跑）。

**开着的 issue 与卡（先核对 `gh issue list` 与外部 PR，公开沟通另按授权，部分交付保持开着）：**

| issue | 卡 | 关闭条件 |
|---|---|---|
| [#1603 `roof polygon` 坡面](https://github.com/ChanMeng666/archlang/issues/1603) | RM9.140、RM-D240 | #1657 按 RM-D303 自带 spec 文字，核 RM-D247 的实现后关 |
| [#1605 双扇推拉门、3D 停开推拉门](https://github.com/ChanMeng666/archlang/issues/1605) | RM9.144、RM9.145、RM-D243 | RM-D246 选双扇都滑，文字随贡献 PR（RM-D303）。3D 先查报告人 PR，两部分合并后关 |
| [#1608 斜屋面窗、木屋架](https://github.com/ChanMeng666/archlang/issues/1608) | RM9.146、RM-D244、RM-D245 | 屋面窗按 RM-D287，RM-D303 后一周无外部 PR 由本地接回，交付后关。屋架留社区 |
| #1731 跨层屋面与烟囱 | RM9.199、RM9.77、RM9.78 | 核跨层预览和显式墙高，穿透开洞单列，按原请求逐项验收 |
| #1732 不对称双坡 | RM9.207、RM9.208 | 依 RM-D292、RM-D295 核两侧、山墙挑出与矛盾输入 |
| #1733 阁楼边界 | RM9.199 | 按 RM-D294 核零净高线、围合与修复，面积仍按作者轮廓 |
| #1734 屋脊与屋顶平面 | RM9.140、DS23 | 两种图分别验收，核对天沟是否还依赖 RM9.78 |

## 3. 日历

参考日期，不是门（RM-D27）。

| 日期 | 事 | 规则 |
|---|---|---|
| 约 2026-12-17 | TR25 复测 | 见 §2 |
| 2027-01-06 → 01-08 | RM1.1b 首次接触复测（第二次） | 版本照 `cards.md` RM1.1b（别的版本要写明）；离线部分代理可做，**付费运行归所有者**；结果记 §6 |
| 2027-01-09 | agent-reach 读数 | 附 RM7.3 的三项自检 |
| 2027-01-31 | RM-D2 读数；另：L4、L5 基线期限 01-28，L1–L5 与分发轨复核 03-11（growth `strategy/viability.md`） | 附三项自检；不足两项时收缩到轨 1、4、7；L 行的读法见 v3 §5 |

## 4. 只有所有者能做的事，与仍等所有者的裁定

- 下一次发布的决定（每次一决）；放宽检查或抬体积上限（每个 PR 各问一次；只有三条路径上限按规则往下重取已由 RM-D83 交协调者，`viewBudget`、`growthBudget` 不在内）；RM1.1b 付费运行；AF9 阶段 B（RM-D70）；RM9.67 阶段 B 的 2.0 决定；登录/2FA、站点权限、新账号、条款（Marketplace 与 OpenAI 目录的发布归代理，RM-D41，新声明先交所有者；Cloudflare 见 `docs/seo.md` § 8）；Docker 的 docker/mcp-registry#6704 等 Docker 合并。
- ADR 0036（Proposed）的第 1 至 3 条仍是所有者没裁定的提案；HX.4 第二步的 `server.json` 随下一次发布经 `release:pin`；DNS、Workers 计划、`cpu_ms` 或体积上限的改动仍归所有者。
- 留给所有者：Claude 插件"收集或传输用户数据"开关（审核后再定）；审核员问本地 CLI 时的回答（RM-D277）。
- `rulings.md` 里标着“受托”的裁定都可由所有者一句话推翻。

## 5. 怎样合并

步骤、层级与列车见 `docs/agents/commands.md` § Merging a PR，陷阱见 `docs/agents/gotchas.md` § PRs & CI，执行者规则见 `docs/agents/orchestration.md`。本计划另有：合并前先查有没有开着的 `train/*` PR（查法见 `commands.md`），各会话合起来一次只跑一列车；`BEHIND` 用 `npm run sync:main -- --push`，不用 `gh pr update-branch`，同步后的头重新红队再钉新头（RM-D37）；3D 回放改动另比对升墙中途的帧（`cards.md` §0）。

- **记录少开 PR（RM-D37，P0-4）：** 默认一场会话结束时合成一个 `docs(plans)` 记录 PR；记录也可以随它所记录的代码 PR 一起走。

## 6. 首次接触复测（RM1.1）

固定句："六份 brief 写成的平面里有 N 个缺陷，最终 lint 报出 k 个。"不提模型名，不叫 benchmark。RM1.1a 已量：1.60.0，N = 57，k = 8（另有 1 个部分）；第二臂见卡 RM1.1c。RM1.1b（1.61.0）待量，见 §3。

## 7. 另一仓库（archcanvas-growth）

- 读数日（2027-01-09、2027-01-31）附 RM7.3 的三项自检。
- 本仓库欠：所有者在 #532 承诺的 "I will post here when the section-line card has a PR"：触发是**剖切符号那一半**（RM6.1 第二半）开 PR，不是 #721。RM-D5 的 drawing-set D 记录随 RM1.2b 第 3 条的 PR 一起落。

## 8. 外部贡献者

- **gerontec 的 fork PR：** 他直接开 3D 包的修复 PR（已合并 #1573、#1580、#1583、#1586）。按所有者"评审后合并"：每张 PR 一次新上下文评审；fork 允许维护者修改时，由我们把修复推到他的分支（`npm run sync:main` 不加 `--push`，再按 URL 推），绿了就合并，留言写清改了什么。
- **gerontec 的承诺：** RM6.1 剖切符号那一半开 PR 时在 #532 留言；到达 winder 平台进核心（卡 ST.4）：他不提 PR 就排进下一批并在 #532 贴链接；`stair_check.py` 留在下游（RM-D38、RM-D39）；他以 MIT 给的 `haus_winders.arch` 还没当夹具用；跟进 backlog ST.2、ST.3。#1382、#1383 已验收关闭。
- **bobsch-io（Daniel）：** 事实说明已发（#362），不再发第二条，不向他提问，不按他的答复排期；RM4.4 的触发只有他的下一批 issue 或所有者一句话。
