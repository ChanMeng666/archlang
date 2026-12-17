# 恢复点

全项目恢复点（RM-D15）。开工前重读本文及 `README.md` 的使用说明。其他计划只留指针。
状态查卡片标题与[生成索引](cards-index.md)，决定查[裁定](rulings.md)和[索引](rulings-index.md)，顺序只看 [v3 §3](v3.md)。
历史见相邻库 `archlang-lab/plans/product-roadmap/` 下的 `handoff-history.md` 和 `evidence/2026-12-13-handoff-history-2/`。

## 1. 位置

- **RM-D27（所有者）：** 阶段日期不挡任何卡的开工或合并，卡在真实依赖满足时开工。仍成立：铁律；每次发布要所有者对那一次的决定（`docs/agents/iron-laws.md` § Owner policies）；动铁律或 ADR 的设计裁定与主版本的依赖升级归所有者；CI 绿是合并证据。
- 1.74.1 已发布（RM-D226，已用完）：**下次发布要所有者新的决定。** eval 暂不复测（RM-D185）；ArchCanvas 的核心升级由所有者暂缓。

## 2. 下一步

接手先用最新 `main`、在审分支、发布记录分别核对实现、待合并与已发版。创始人构想（A01–A12、B01–B14）见 archcanvas-growth 的 `repo-index.json`（仅供参考）。

**派工（RM-D194；按序取卡，开工前用 `gh pr list` 核对；做完就删那一行；车道之间不碰同一个文件）：**

| 车道 | 在哪做 | 卡（按序） | 主要文件 | 合并 |
|---|---|---|---|---|
| 云 M、云 D（RM-D258） | 云端 thread | 云 D 取 [RM9.191](cards.md#rm9-191) → AF46（所有者要本地与云端同时开发；不碰 AF43 独占的 `packages/mcp*/`）；云 M 取 AF45 → AF44 第 1、2 步（AF43 已合并，#1706）。余下都在等依赖：AF32 等 AF29（本地核心）→ AF33 → AF34（另等 AF18），EMB.3 等外部触发（RM-D201，新建仓库、发新包前问所有者）；依赖满足再开 thread | `editors/vscode/README.md`、`skills/`、公开文档、`playground/`、`packages/web-component/`；`.github/workflows/`、`spec.llm.md`、`packages/mcp*/` | low 绿即合；medium 先评审，按 `cloud.md` 用 REST 合；high 交本地列车 |

**本地协调者：** 读 TR25 的运行出报告；Claude 插件已重交，等审核（RM-D274–RM-D279）：用 Chrome 看插件页；审核结束前各车道都不改会进 `plugins/archlang/` 的源（`skills/`、版本号等，见 `docs/integrations.md`）。

**本地核心车道（按序）：** 上一轮（12-17 第二轮，RM-D280–RM-D283）：AF43（第 4 步按 RM-D280 等插件审核）、RM9.148、149、150、158、179、187 已合并（列车 #1706、#1708、#1710、#1713、#1715、#1716）；RM9.155 由 #1638 已做（余项 RM9.195）；RM9.176 暂停（RM-D283，#1694 草稿）。下一阶段：RM9.176 重做（单独列车，卡末清单）与 RM9.195 并行 → RM9.151、153、173–175、180–186、188–190、194、196–198 按依赖 → RM9.76、RM9.77、RM9.146（RM-D263；spec 余量不够先问）→ RM9.159（余半；stdio 源码上限归所有者）、RM9.169–172 按依赖；然后 [AF27](cards.md#af27) → AF28 → AF29 → AF30 → AF31 → RM9.135–RM9.139、RM9.141（RM9.136 (2)、RM9.138 (1) 归所有者）；RM9.94 (1)、RM9.109 (3) 另余。

**本地视觉车道（独占 `packages/mcp-worker/src/viewer/`）：** 空闲；EMB.8、EMB.10–13 与 RM9.163–166 按依赖开；合并即部署托管 worker。

**开着的技术余项（按 v3 §3 取，卡内有验收）：**
- **量得出的轨（已落地）：** RM9.117 已上线，合并后第一个整周的计数写进 growth `data/metrics-log-notes.md`（L4 基线，`example_open`、`edit_ok`）；RM9.118 投放链接用 `playground.archlang.uk/api/r/<ref>`，新 ref 一个 PR 一个；RM9.119 停放（卡内原因）。构建余量按当前基线复核（RM-D165、RM-D230、RM-D232）。
- 核心车道另有：RM9.62 (2)(3)；RM9.67 阶段 B 等所有者的 2.0 决定；RM9.98、RM9.107、RM9.110。
- 设计稿余项 RM9.82–RM9.92（厨房缺件归 RM9.82，需 ADR 0025 修订）。所有者待决：`record as-built` 语言形式与 `E_OPENING_NIB`（RM9.30 §6）、furnish 表 `entry` 行（RM9.23 C2）。
- **TR25：** 合并记录满七天（约 12-17）后复测，读运行再下结论；另按生成索引分别报漂移红的 PR 运行数（RM-D172 反向条件），按风险层级报评审产出（RM-D177 反向条件）。TR25 报告前不开新一轮 CI 改动（协调者建议，非裁定）。提议改 CI 或合并规则前，先读 `cards.md` TR16 起各卡与私有记录 `archlang-lab/plans/harness-and-throughput-2026-12-10.md`。
- **首次使用：** [PS-F1](cards.md#ps-f1)（[记录表](../public-surfaces/first-use.md)）真人样本为 0；获授权后记新访客的误读与卡住处，阻塞证据成立才按 [PS-F2](cards.md#ps-f2) 复测。
- **SVG 与改图解释（RM-D195）：** 在读者走查后问如何判断连带变化；按 [SR7.66](../showcase-redesign/README.md#svg-isolation) 核对 ArchLive 隔离，先记录受影响的宿主。[RM9.49](cards.md#rm9-49) 可直接复用 RM9.46 的结构化面积，不等 AF25 或 RM2.2；RM9.49a 需读者误判的证据；反例归 RM2.2。
- **外部编辑器：** [编辑器作者 #1146](https://github.com/ChanMeng666/archlang/pull/1146) 用 `annotate` 与 Plan JSON 的 `dims`，等 PS4.10；斜墙反例见 [PS4.9、PS4.10](../plan-soundness/cards.md#fork-editor-evidence)。墙端实验是研究建议：FS.1 按 RM-D143 处理 T 接头，其余 FS.4。
- **用户意图与改图**　[设计目标与接手](design/intent-and-revisions.md) → [对话中的图纸](design/chat-replies.md)。托管比较复用云 C 的 AF25。交接与后续顺序见 [v3 §3](v3.md#chat-replies)。核对所选版本与原约定，不能只看当前图是否通过检查。
- **代理与扩展**　[v3 §3](v3.md#agent-design) · [合成反例](design/agent-design.md) · 相邻库 `archlang-lab/index.json` 搜 `agent-design`。产品测试自带夹具。
- 实测住宅接手改图：卷尺净尺寸、房间实际使用、受保护元素分别在 RM9.65、RM9.66、AF13 验收；测量师 DXF 读入见 [BW16](../borrow-archify-section/README.md)；本地 DXF 读取器（`check:dxf`）见 archlang-lab 的 `tools/cad-readers.md`。

**常设做法：**
- README 首图是主页同款动图（RM-D187，与 ChanMeng666 `public/cards/archlang.svg` 逐字节相同）；主页卡片重新生成后，把新文件复制到 `.github/readme/card.svg` 并同步 README alt。
- 社区包 `archlang-mep`：夜间兼容哨兵只按最新发布版计连续不兼容，超过 30 天或作者放弃维护按 RM-D186 接管。
- 动编译器路径的卡在 PR 里写 `npm run size:embed` 在 `main` 与分支上的数字；抬上限要所有者对那个 PR 的批准（`REVIEW.md`，例外见 `iron-laws.md`）。
- 合并前看 `main` 最新一次 push 的运行（Windows、Node 18/20 只在 push 上跑）。

**开着的 issue 与卡（以 `gh issue list` 为准；请求全部合并或明确不做并说明理由后留言再关，部分交付留言并保持开着）：**

| issue | 卡 | 关闭条件 |
|---|---|---|
| [#1682 优化引擎](https://github.com/ChanMeng666/archlang/issues/1682) | RM9.191、RM-D272/D273 | 配方合并、回复后关 |
| [#1370 坡屋顶净高](https://github.com/ChanMeng666/archlang/issues/1370) | RM-D188、RM-D189、RM-D231，RM9.71–RM9.78；[设计稿](design/sloped-ceilings.md) | RM9.75 已合并（#1622、#1624、#1629）；RM9.76、RM9.77、RM9.146 开着，RM9.78 停放：全部交付或明确不做后再关 |
| [#1603 `roof polygon` 坡面](https://github.com/ChanMeng666/archlang/issues/1603) | RM9.140、RM-D240 | 设计稿 #1616 已贴回，查外部 PR 与语法裁定，实现合并后关 |
| [#1605 双扇推拉门、3D 停开推拉门](https://github.com/ChanMeng666/archlang/issues/1605) | RM9.144、RM9.145、RM-D243 | 3D 部分由报告人开 PR、评审后合并；设计稿 #1616 已贴回，语法部分等所有者定 spec；两部分都合并后关 |
| [#1608 斜屋面窗、木屋架](https://github.com/ChanMeng666/archlang/issues/1608) | RM9.146、RM-D244、RM-D245 | 屋面窗设计稿 #1616 已贴回，查外部 PR 与语法裁定，合并后关；屋架不进核心（社区包） |

## 3. 日历

参考日期，不是门（RM-D27）。

| 日期 | 事 | 规则 |
|---|---|---|
| 约 2026-12-17 | TR25 复测 | 见 §2 |
| 2027-01-06 → 01-08 | RM1.1b 首次接触复测（第二次） | 版本照 `cards.md` RM1.1b（别的版本要写明）；离线部分代理可做，**付费运行归所有者**；结果记 §6 |
| 2027-01-09 | agent-reach 读数 | 附 RM7.3 的三项自检 |
| 2027-01-31 | RM-D2 读数；另：L4、L5 基线期限 01-28，L1–L5 与分发轨复核 03-11（growth `strategy/viability.md`） | 附三项自检；不足两项时收缩到轨 1、4、7；L 行的读法见 v3 §5 |

## 4. 只有所有者能做的事，与仍等所有者的裁定

- 下一次发布的决定（每次一决）；放宽检查或抬体积上限（每个 PR 各问一次；只有三条路径上限按规则往下重取已由 RM-D83 交协调者，`viewBudget`、`growthBudget` 不在内）；RM1.1b 付费运行；NR.16 概念表那一半要的 `SYNONYMS_VERSION` bump（backlog M.20a）；AF9 阶段 B（RM-D70）；RM9.67 阶段 B 的 2.0 决定；登录/2FA、站点权限、新账号、条款（Marketplace 与 OpenAI 目录的发布归代理，RM-D41，新声明先交所有者；Cloudflare 见 `docs/seo.md` § 8）；Docker 的 docker/mcp-registry#6704 等 Docker 合并。
- ADR 0036（Proposed）的第 1 至 3 条仍是所有者没裁定的提案；HX.4 第二步的 `server.json` 随下一次发布经 `release:pin`；DNS、Workers 计划、`cpu_ms` 或体积上限的改动仍归所有者。
- 留给所有者：Claude 插件"收集或传输用户数据"开关（审核后再定）；审核员问本地 CLI 时的回答（RM-D277）。
- `rulings.md` 里标着“受托”的裁定都可由所有者一句话推翻（最近一例 RM-D215）。

## 5. 怎样合并

步骤、层级与列车见 `docs/agents/commands.md` § Merging a PR，陷阱见 `docs/agents/gotchas.md` § PRs & CI，执行者规则见 `docs/agents/orchestration.md`。本计划另有：合并前先查有没有开着的 `train/*` PR（查法见 `commands.md`），各会话合起来一次只跑一列车；`BEHIND` 用 `npm run sync:main -- --push`，不用 `gh pr update-branch`，同步后的头重新红队再钉新头（RM-D37）；3D 回放改动另比对升墙中途的帧（`cards.md` §0）。

- **记录少开 PR（RM-D37，P0-4）：** 默认一场会话结束时合成一个 `docs(plans)` 记录 PR；记录也可以随它所记录的代码 PR 一起走。

## 6. 首次接触复测（RM1.1）

固定句："六份 brief 写成的平面里有 N 个缺陷，最终 lint 报出 k 个。"不提模型名，不叫 benchmark。RM1.1a 已量：1.60.0，N = 57，k = 8（另有 1 个部分）；第二臂见卡 RM1.1c。RM1.1b（1.61.0）待量，见 §3。

## 7. 另一仓库（archcanvas-growth）

- 还欠 growth：growth PR #69（补 #694 已合并这一句）开着、未合并；读数日（2027-01-09、2027-01-31）附 RM7.3 的三项自检。
- 本仓库欠：所有者在 #532 承诺的 "I will post here when the section-line card has a PR"：触发是**剖切符号那一半**（RM6.1 第二半）开 PR，不是 #721。RM-D5 的 drawing-set D 记录随 RM1.2b 第 3 条的 PR 一起落。

## 8. 外部贡献者

- **gerontec 的 fork PR：** 他直接开 3D 包的修复 PR（已合并 #1573、#1580、#1583、#1586）。按所有者"评审后合并"：每张 PR 一次新上下文评审；fork 允许维护者修改时，由我们把修复推到他的分支（`npm run sync:main` 不加 `--push`，再按 URL 推），绿了就合并，留言写清改了什么。
- **gerontec 的承诺：** RM6.1 剖切符号那一半开 PR 时在 #532 留言；到达 winder 平台进核心（卡 ST.4）：他不提 PR 就排进下一批并在 #532 贴链接；`stair_check.py` 留在下游（RM-D38、RM-D39）；他以 MIT 给的 `haus_winders.arch` 还没当夹具用；跟进 backlog ST.2、ST.3。#1382、#1383 已验收关闭。
- **bobsch-io（Daniel）：** 事实说明已发（#362），不再发第二条，不向他提问，不按他的答复排期；RM4.4 的触发只有他的下一批 issue 或所有者一句话。
