# 恢复点

全项目恢复点（RM-D15）。先读本文与 `README.md`。
[卡片](cards-index.md) · [裁定](rulings.md)及[索引](rulings-index.md) · 顺序见 [v3 §3](v3.md)。
历史见相邻库 `archlang-lab/plans/product-roadmap/` 下的 `handoff-history.md` 和 `evidence/2026-12-13-handoff-history-2/`。

## 1. 位置

- **RM-D27（所有者）：** 阶段日期不挡任何卡的开工或合并，卡在真实依赖满足时开工。仍成立：铁律；每次发布要所有者对那一次的决定（`docs/agents/iron-laws.md` § Owner policies）；动铁律或 ADR 的设计裁定与主版本的依赖升级归所有者；CI 绿是合并证据。
- 1.77.0 已发布（[RM-D439](rulings.md#rm-d439)，已用完）：**下次发布要所有者新的决定**，按 RM-D386 的流程走（`npm run release:ship`）。 eval 暂不复测（RM-D185）；ArchCanvas 的核心升级由所有者暂缓。

## 2. 下一步

**先读[复核前的取卡顺序](v3.md#before-review)（[RM-D389](rulings.md#rm-d389)），与下文冲突时以它为准。** Markdown 插件从 0.1.1 起随核心自动发布（[RM9.416](cards.md#rm9-416)）；采用情况等下一次发布之后再看。

[3D 可选展示](v3.md#presentation-3d)（RM-D376、377）暂缓。先保加载、低端电脑与手机流畅。

核主线和 PR。[取卡与分工](v3.md#scope-work) · [AI 本位](design/ai-native.md) · [AF52–63](v3.md#agent-design) · [AF64–79](design/extension-scope.md) · [第三方模组开发 AF80–88](design/extension-author.md)。已完成只另开卡。

**下一阶段已开工（2026-12-25，[RM-D436](rulings.md#rm-d436)：只用 Claude）。** 第一波 18 个会话的 PR 已合并，余项在各卡“余下”行；第二波由新窗口派出，谁在做哪张卡以协调者的台账为准；协调者当所有者不在来推进（[RM-D437](rulings.md#rm-d437)）；派工前先查开着的 PR 排重（草稿 PR 即认领）。同一行排队，各行同时做（RM-D194）。合并见 `cloud.md` § Merging。旧卡已按 1.76.0 核实过一遍，不成立的已关；1.77.0 又合了 20 个 PR，动手前先看卡上“余下”一行。

| 车道 | 卡（按序） | 主要文件 |
|---|---|---|
| 核心 | [RM9.510](cards.md#rm9-510)（#2332，LB-Mike 开 PR）→ [RM6.1d](cards.md#rm6-1d) 与 [RM3.1c](cards.md#rm3-1c) | `src/geometry/`、`src/plan-json/` |
| 检查 | [RM9.519](cards.md#rm9-519)、[RM9.520](cards.md#rm9-520)、[RM9.521](cards.md#rm9-521)；[RM9.516](cards.md#rm9-516)、[RM9.183](cards.md#rm9-183)；[RM1.6c](cards.md#rm1-6c)、[RM1.2f](cards.md#rm1-2f)、[RM1.2i](cards.md#rm1-2i)；[CR10b](cards.md#cr10b) 与 [RM0.10](cards.md#rm0-10) | `src/lint/`、`src/error-catalog/` |
| 3D | [RM8.6c](cards.md#rm8-6c)、[RM8.3b](cards.md#rm8-3b)、[RM9.280](cards.md#rm9-280)、[RM9.345](cards.md#rm9-345)；[RM9.321](cards.md#rm9-321)、[RM9.326](cards.md#rm9-326)、[RM9.523](cards.md#rm9-523) | `mesh/` |
| MCP | [RM9.137](cards.md#rm9-137)、[RM9.194](cards.md#rm9-194)；[RM9.180](cards.md#rm9-180)、[RM9.278](cards.md#rm9-278) | `packages/mcp/` |
| DXF 与文档 | [RM9.511](cards.md#rm9-511)；[RM9.186](cards.md#rm9-186) | `e2e/dxf_*.py`、`docs/` |
| 流程 | [RM9.515](cards.md#rm9-515) 与 [RM9.518](cards.md#rm9-518) 先做，[RM9.517](cards.md#rm9-517)；[TR39](cards.md#tr39)、[TR4](cards.md#tr4)；[TR14](cards.md#tr14)、[TR49](cards.md#tr49) | `scripts/`、`.github/` |
| 测试耗时 | [RM9.490](cards.md#rm9-490)：看夜间连续两次 | `test/` |
| 代理交接 | [AF40](cards.md#af40)；[AF87](cards.md#af87) 的 Codex 一侧等用 Codex 时 | `design/kitchen-two-agents/` |
| 到期再做 | [RM9.340](cards.md#rm9-340)（2026-12-30 起） | `src/geometry/` |

**协调者：** Claude 插件审查被拒，已申诉（RM-D322，CASE-341598A0）：由 Grok Bot 或所有者在浏览器查看；结案前各车道都不改会进 `plugins/archlang/` 的源（`skills/`、版本号等，见 `docs/integrations.md`）。镜像工作流 `plugin-branch-mirror.yml` 已停用（RM-D387），结案后 `gh workflow enable` 恢复。

**核心车道（云端）**　先看开着的 PR。依次：上表各卡 → 问所有者 [RM-D335](rulings.md#rm-d335) 第三项（带翼的图能否公开）。已到期：growth 需求读数、测量、插件申诉。评审余项见 v3 的分组表。`spec.llm.md` 余量很小，加语法先腾位；spec 文字随 PR（[RM-D303](rulings.md#rm-d303)）。再按 v3 §3 取卡。AF43 第 4 步等审核。原归所有者的小事已定，见各卡“已定”行。RM9.94 (1)、RM9.109 (3) 另余。

**剖面车道（云端）**　DS13、DS15、RM9.77 已合。[DS23](../drawing-set/design/roof-plan.md) 已合；BW12 另出稿（RM-D286、RM-D293）。楼梯画好前不在公共页面宣传剖面立面。

**演练场**　依次 RM9.240 (4)–(11)、RM9.236、RM9.270、RM9.247，懒加载，不抬上限（RM-D373，`compilerPath` 余 29 B）。

**查看器（独占 `packages/mcp-worker/src/viewer/`）：** 先 EMB.8 与 [RM9.522](cards.md#rm9-522)，EMB.13 只按触发；合并即部署托管 worker。

**开着的技术余项（按 v3 §3 取，卡内有验收）：**
- **测量**　已到期：按 [RM9.223](cards.md#rm9-223) 在 growth `data/metrics-log-notes.md` 记录 RM-D216 的 L4 加载比与 L5 分享编辑代理，不等 PS-F1。真人研究另列。RM9.118 沿用白名单，RM9.119 依触发。
- 核心车道另有：RM9.62 (2)(3)；RM9.67 阶段 B 等所有者的 2.0 决定；RM9.98、RM9.107、RM9.110。
- 设计稿余项 RM9.82–RM9.92（厨房缺件归 RM9.82，需 ADR 0025 修订）。现状记录接 RM9.224，`E_OPENING_NIB` 仍拒绝，门厅不添默认摆设（RM-D198、RM-D199）。英制先做 RM9.8a，房间和墙改名只改已解析引用（RM-D200）。
- **TR25：** 已复测，数交所有者读；读过前不开新一轮 CI 改动（协调者建议，非裁定）。提议改 CI 或合并规则前，先读 `cards.md` TR16 起各卡与私有记录 `archlang-lab/plans/harness-and-throughput-2026-12-10.md`。
- **首次使用：** [PS-F1](cards.md#ps-f1)（[记录表](../public-surfaces/first-use.md)）真人样本为 0；获授权后记新访客的误读与卡住处，阻塞证据成立才按 [PS-F2](cards.md#ps-f2) 复测。
- **SVG 与改图解释（RM-D195）：** 在读者走查后问如何判断连带变化；按 [SR7.66](../showcase-redesign/README.md#svg-isolation) 核对 ArchLive 隔离，先记录受影响的宿主。精确输入与面积读数复用 [RM9.49](cards.md#rm9-49)。RM9.49a 需读者误判的证据；反例归 RM2.2。
- **外部编辑器：** [编辑器作者 #1146](https://github.com/ChanMeng666/archlang/pull/1146) 用 `annotate` 与 Plan JSON 的 `dims`（都已有），等 PS4.10 的 `keep`；斜墙反例见 [PS4.9、PS4.10](../plan-soundness/cards.md#fork-editor-evidence)。墙端实验是研究建议：FS.1 按 RM-D143 处理 T 接头，其余 FS.4。
- **用户意图与改图**　[设计目标与接手](design/intent-and-revisions.md) → [对话中的图纸](design/chat-replies.md)。托管比较复用云 C 的 AF25。交接与后续顺序见 [v3 §3](v3.md#chat-replies)。两稿都达标仍须核对所选原件和原约定（EMB.10–11、AF36）。AF31 后接 AF51（RM-D305）。
- **代理与扩展**　[v3 §3](v3.md#agent-design) · [合成反例](design/agent-design.md) · [宿主升级](design/agent-design.md#host-upgrade)。`archlang-lab/index.json` 搜 `agent-design`、`webwriter`。产品测试自带夹具。
- 实测住宅接手改图：卷尺净尺寸、房间实际使用、受保护元素分别在 RM9.65、RM9.66、AF13 验收；测量师 DXF 读入见 [BW16](../borrow-archify-section/README.md)；本地 DXF 读取器（`check:dxf`）见 archlang-lab 的 `tools/cad-readers.md`。

**常设做法：**
- README 首图是主页同款动图（RM-D187，与 ChanMeng666 `public/cards/archlang.svg` 逐字节相同）；主页卡片重新生成后，把新文件复制到 `.github/readme/card.svg` 并同步 README alt。
- 社区包 `archlang-mep`：夜间兼容哨兵只按最新发布版计连续不兼容，超过 30 天或作者放弃维护按 RM-D186 接管。
- 动编译器路径的卡在 PR 里写 `npm run size:embed` 在 `main` 与分支上的数字；抬上限要所有者对那个 PR 的批准（`REVIEW.md`，例外见 `iron-laws.md`）。
- 合并前看 `main` 最新一次 push 的运行（Windows、Node 18/20 只在 push 上跑）。

**外部沟通：** [台账 `feedback.md`](feedback.md) 记水位线、每个外部线程欠什么、对应的卡和关闭条件。GitHub 以外的社交平台反馈另有[水位线](feedback.md#社交平台与邮件)，逐条结论在 [feedback-social.json](feedback-social.json)。每场会话开始先按它核对一遍；读过的都有去处才抬水位线。GitHub 上的回复由协调会话自定（[RM-D418](rulings.md#rm-d418)），部分交付保持开着。

## 3. 日历

参考日期，不是门（RM-D27）。

| 日期 | 事 | 规则 |
|---|---|---|
| 2027-01-06 → 01-08 | RM1.1b 首次接触复测（第二次） | 版本照 `cards.md` RM1.1b（别的版本要写明）；离线部分代理可做，**付费运行归所有者**；结果记 §6 |
| 2027-01-09 | agent-reach 读数 | 附 RM7.3 的三项自检 |
| 2027-01-31 | RM-D2 读数；另：L4、L5 基线期限 01-28，L1–L5 与分发轨复核 03-11（growth `strategy/viability.md`） | 附三项自检；不足两项时收缩到轨 1、4、7；L 行的读法见 v3 §5 |

## 4. 只有所有者能做的事，与仍等所有者的裁定

- 下一次发布的决定（每次一决）；放宽检查或抬体积上限（每个 PR 各问一次；只有三条路径上限按规则往下重取已由 RM-D83 交协调者，`viewBudget`、`growthBudget` 不在内）；RM1.1b 付费运行；AF9 阶段 B（RM-D70）；RM9.67 阶段 B 的 2.0 决定；登录/2FA、站点权限、新账号、条款（Marketplace 与 OpenAI 目录的发布归代理，RM-D41，新声明先交所有者；Cloudflare 见 `docs/seo.md` § 8）。
- ADR 0036 正文仍为提案，执行见 [RM-D352](rulings.md#rm-d352)；HX.4 第二步的 `server.json` 随下一次发布经 `release:pin`；DNS、Workers 计划、`cpu_ms` 或体积上限的改动仍归所有者。
- 留给所有者：Claude 插件"收集或传输用户数据"开关（审核后再定）；审核员问本地 CLI 时的回答（RM-D277）。
- 所有者已裁定这四件：[RM-D361](rulings.md#rm-d361)–[RM-D363](rulings.md#rm-d363)、[RM-D368](rulings.md#rm-d368)。
- `rulings.md` 里标着“受托”的裁定都可由所有者一句话推翻。

## 5. 怎样合并

步骤、层级与列车见 `docs/agents/commands.md` § Merging a PR，陷阱见 `docs/agents/gotchas.md` § PRs & CI，执行者规则见 `docs/agents/orchestration.md`。本计划另有：合并前先查有没有开着的 `train/*` PR（查法见 `commands.md`），各会话合起来一次只跑一列车；`BEHIND` 用 `npm run sync:main -- --push`，不用 `gh pr update-branch`，同步后的头重新红队再钉新头（RM-D37）；3D 回放改动另比对升墙中途的帧（`cards.md` §0）。

- **记录少开 PR（RM-D37，P0-4）：** 默认一场会话结束时合成一个 `docs(plans)` 记录 PR；记录也可以随它所记录的代码 PR 一起走。

## 6. 首次接触复测（RM1.1）

固定句："六份 brief 写成的平面里有 N 个缺陷，最终 lint 报出 k 个。"不提模型名，不叫 benchmark。RM1.1a 已量：1.60.0，N = 57，k = 8（另有 1 个部分）；第二臂见卡 RM1.1c。RM1.1b（1.61.0）待量，见 §3。

## 7. 另一仓库（archcanvas-growth）

- 读数日（2027-01-09、2027-01-31）附 RM7.3 的三项自检。
- RM-D5 的 drawing-set D 记录随 RM1.2b 第 3 条的 PR 一起落。

## 8. 外部贡献者

- **gerontec 的 fork PR：** 按所有者"评审后合并"：每张 PR 一次新上下文评审；fork 允许维护者修改时，由我们把修复推到他的分支（`npm run sync:main` 不加 `--push`，再按 URL 推），绿了就合并，留言写清改了什么。
- **gerontec 的承诺：** 到达 winder 平台已进核心（ST.4，#2204），已在 #532 告知；`stair_check.py` 留在下游（RM-D38、RM-D39）；跟进 backlog ST.2、ST.3。
- **bobsch-io（Daniel）：** 事实说明已发（#362），不再发第二条，不向他提问，不按他的答复排期；RM4.4 的触发只有他的下一批 issue 或所有者一句话。
