# 恢复点

本文件只写三件事：现在在发生什么、下一步（按序）、等所有者什么。它是全部开发排期的恢复点（RM-D15）；其他计划的 handoff 顶部只留一行指向这里。新会话先读本文，再按 `README.md` 的"如何使用本文"走。动手前重读一次，状态会变。
卡的状态只看卡片标题与生成的 [`cards-index.md`](cards-index.md)，决定只看 [`rulings.md`](rulings.md)（索引 [`rulings-index.md`](rulings-index.md)），顺序只看 [`v3.md`](v3.md) §3；本文不复述它们。
历史（已合并的 PR、发布读数、各轮会话记录、旧章节）在私有研究库 archlang-lab（相邻目录，纯文本路径，不链接）的 `plans/product-roadmap/` 下：`handoff-history.md` 与 `evidence/2026-12-13-handoff-history-2/`。

## 1. 位置

- **RM-D27（所有者）：** 阶段日期不挡任何卡的开工或合并，卡在真实依赖满足时开工。仍成立：铁律；每次发布要所有者对那一次的决定（`docs/agents/iron-laws.md` § Owner policies）；动铁律或 ADR 的设计裁定与主版本的依赖升级归所有者；CI 绿是合并证据。
- 1.74.0 已发布，RM-D213 的批准已用完：**下次发布要所有者新的决定。** eval 暂不复测（RM-D185）；ArchCanvas 的核心升级由所有者暂缓。

## 2. 下一步

接手先分清问题：用最新 `main`、在审分支、发布记录分别核对实现、待合并与已发版。创始人构想（A01–A12、B01–B14）与内部研究在 archcanvas-growth 的 `repo-index.json` 查（仅供参考）。

**派工（RM-D194；按序取卡，开工前用 `gh pr list` 与 `git log origin/main` 核对；做完就删那一行）：**

| 车道 | 在哪做 | 卡（按序） | 合并 |
|---|---|---|---|
| 云 A 文档 | 云端 thread | EMB.4 → EMB.1 → EMB.2 → EMB.3（RM-D201；新建仓库、提交目录、发新包前问所有者） | low 绿即合；medium 先评审，按 `cloud.md` 用 REST 合 |
| 云 C 小卡与安全 | 云端 thread | O.20（high，评审后交本地列车）→ HX.5（先出两个方案给所有者选）→ RM9.18（每个工具一张 PR） | high 交本地列车 |

**本地协调者：** 替云端跑列车（云端不能跑 `npm run train`）；约 12-17 做 TR25；约 12-22 用 Chrome 查 Claude 插件申诉 CASE-E4AEBBE0（§3）。

**开着的技术余项（按 v3 §3 取，卡内有验收）：**
- 核心车道：RM9.113 剩 (4)(6)；RM9.114 剩 (2)(3)；RM9.115、RM9.116（含编译器路径余量约 962 B）；RM9.62 (2)(3)；RM9.67 阶段 B 等所有者的 2.0 决定；RM9.93–RM9.99、RM9.107–RM9.112。
- 设计稿余项 RM9.82–RM9.92（厨房缺件归 RM9.82，需 ADR 0025 修订）。所有者待决：`record as-built` 语言形式、`E_OPENING_NIB` 在 record 里是否仍拒绝（RM9.30 §6）、furnish 表的 `entry` 行（RM9.23 C2）。
- **TR25：** 合并记录满七天（约 12-17）后复测，读运行再下结论；另按生成索引分别报漂移红的 PR 运行数（RM-D172 反向条件），按风险层级报评审产出（RM-D177 反向条件）。TR25 报告前不开新一轮 CI 改动（协调者建议，非裁定）。提议改 CI 或合并规则前，先读 `cards.md` 里 TR16 起各卡与私有记录 `archlang-lab/plans/harness-and-throughput-2026-12-10.md`（已按证据否决的方案）。
- **首次使用：** [PS-F1](cards.md#ps-f1) 有入口清单与真人记录表（[first-use.md](../public-surfaces/first-use.md)），真人样本为 0；得到观察授权后记新访客第一次误读与卡住处；只有阻塞证据成立才按 [PS-F2](cards.md#ps-f2) 逐页复测。
- **SVG 与改图解释（RM-D195）：** 在读者走查后问如何判断连带变化；按 [SR7.66](../showcase-redesign/README.md#svg-isolation) 核对 ArchLive 隔离，先记录受影响的宿主，不从合成样例推断线上受影响。[RM9.49](cards.md#rm9-49) 可直接复用 RM9.46 的结构化面积，不等 AF25 或 RM2.2；RM9.49a 需读者误判的证据；调序、换铰侧、移门、吸附的反例归 RM2.2。
- **外部编辑器：** [编辑器作者 #1146](https://github.com/ChanMeng666/archlang/pull/1146) 用 `annotate` 与 Plan JSON 的 `dims`，等 PS4.10；斜墙反例见 [PS4.9、PS4.10](../plan-soundness/cards.md#fork-editor-evidence)。墙端实验是研究建议：FS.1 按 RM-D143 处理 T 接头，其余 FS.4；剖面下游保留楼板缺测标记；地区化图元先核对用途与规则适用性。
- **用户意图与改图：** 先读[设计目标、修改与接手](design/intent-and-revisions.md)；分清使用目的、不能放宽的要求、偏好与建议做法；审查改图时同时看改了什么、原要求是否被删。改已选方案时保留改前版本，列出目标变化、连带变化与未验证条件；约束冲突让人取舍。无新增排期。
- 实测住宅接手改图：卷尺净尺寸、房间实际使用、受保护元素分别在 RM9.65、RM9.66、AF13 验收；测量师 DXF 读入留在 [BW16](../borrow-archify-section/README.md) 设计稿，依赖 BW15。

**常设做法：**
- README 首图是主页同款动图（RM-D187，与 ChanMeng666 `public/cards/archlang.svg` 逐字节相同）；主页卡片重新生成后，把新文件复制到 `.github/readme/card.svg` 并同步 README alt。
- 社区包 `archlang-mep`：夜间兼容哨兵（RM-D186）只按包的最新发布版计连续不兼容，超过 30 天或作者放弃维护时按 RM-D186 派生接管。
- 动编译器路径的卡在 PR 里写 `npm run size:embed` 在 `main` 与分支上的数字，能进惰性 chunk 的进去；抬上限是放松检查，要所有者对那个 PR 的批准（`REVIEW.md`），唯一例外是 `iron-laws.md` 允许的按规则重取的 `embedPathBudget`。
- 合并前先看 `main` 最新一次 push 的运行：普通 PR 不跑 Windows、Node 18、Node 20，这几条腿只在 push 上跑。
- 执行者简报：状态文件按卡命名（`state-rm1.3a.md`），scratchpad 里其他文件也用唯一文件名。

**开着的 issue 与卡（以 `gh issue list` 为准；请求全部合并或明确不做并说明理由后留言再关，部分交付留言并保持开着）：**

| issue | 卡 | 关闭条件 |
|---|---|---|
| [#1370 坡屋顶净高](https://github.com/ChanMeng666/archlang/issues/1370) | RM-D188、RM-D189，RM9.71–RM9.78；[设计稿](design/sloped-ceilings.md) | 等报告人给同一房间改造前后的实测剖面；RM9.74、RM9.75 交付且其样例通过验收后关 |
| #1323 实尺地板纵缝 | RM9.68（RM-D180、RM-D192） | 贡献者 [PR #1381](https://github.com/ChanMeng666/archlang/pull/1381)（fork，开放）合并（`Closes #1323`）时关；处理见 §8 |
| #1106 坡地车库 | BW11、BW19、BW15.6（点高程停放，RM-D208）、BW16 设计稿未开工 | BW16 落地或明确不做时关 |
| #681 | RM7.2 | RM7.2 合并时关 |
| #405 德国图纸 | RM4.4（按触发），天窗见 RM9.78 | 清单余项做完或逐项说明不做时关 |
| #344 图片/PDF 导入 | RM3.3（触发：第二个独立来源带样本来问） | 触发前保持开着；在等提问者给样本 mask 与类别名，不是欠 |

## 3. 日历

参考日期，不是门（RM-D27）；真日期只有两个读数日。

| 日期 | 事 | 规则 |
|---|---|---|
| 约 2026-12-17 | TR25 复测 | 见 §2 |
| 约 2026-12-22 | Claude 插件目录申诉 CASE-E4AEBBE0 期限 | 先在 Chrome 读案件页；仍无回复就撤回并用同一仓库、路径 `plugins/archlang` 重交（RM-D154，已获同意） |
| 2027-01-06 → 01-08 | RM1.1b 首次接触复测（第二次） | 版本照 `cards.md` RM1.1b（别的版本要写明）；离线部分代理可做，**付费运行归所有者**；结果记 §6 |
| 2027-01-09 | agent-reach 读数 | 附 RM7.3 的三项自检 |
| 2027-01-31 | RM-D2 读数 | 附三项自检；不足两项时收缩到轨 1、4、7 |

## 4. 只有所有者能做的事，与仍等所有者的裁定

- 下一次发布的决定（每次一决）；放宽检查或抬体积上限（每个 PR 各问一次；只有三条路径上限按规则往下重取已由 RM-D83 交协调者，`viewBudget`、`growthBudget` 不在内）；RM1.1b 付费运行；NR.16 概念表那一半要的 `SYNONYMS_VERSION` bump（backlog M.20a）；AF9 阶段 B（RM-D70）；RM9.67 阶段 B 的 2.0 决定；登录/2FA、站点权限、新账号、条款（VS Code Marketplace 与 OpenAI 目录的发布已由 RM-D41 交代理，新的或改变的声明先交所有者；Cloudflare 控制台改动见 `docs/seo.md` § 8）；Docker 的 docker/mcp-registry#6704 等 Docker 合并。
- ADR 0036（`docs/adr/0036-no-local-bridge-agents-reach-archlang-through-text.md`，Proposed）的第 1 至 3 条仍是所有者没裁定的提案；HX.4 第二步的 `server.json` 随下一次发布经 `release:pin`；DNS 与 Workers 计划、平台测量若要求改 `cpu_ms` 或体积上限，仍归所有者。
- 留给所有者：Claude 插件"收集或传输用户数据"开关（申诉有结果后再定）；在本地会话输入 `/send-to-project` 建 Claude Project（云端规则以 `docs/agents/cloud.md` 为准）。
- 受托裁定仍可由所有者一句话推翻：RM-D117、RM-D118、RM-D125…RM-D139、RM-D162、RM-D164、RM-D167、RM-D168、RM-D172…RM-D174、RM-D177、RM-D179…RM-D182、RM-D215。

## 5. 怎样合并

- 串行合并，required checks 是 strict 的：按层级（`node scripts/risk-tier.mjs`；`docs/agents/commands.md` § Merging a PR）low 在 CI 绿后合，medium 另要一次新上下文评审，high 还要主会话判断。
- 代码 PR 走列车 `npm run train -- <pr> …`；合并任何东西前先查有没有开着的 `train/*` PR（`gh pr list --search "head:train/"`），各会话合起来一次只跑一列车。`BEHIND` 用 `npm run sync:main -- --push`，不用 `gh pr update-branch`（`docs/agents/gotchas.md` § PRs & CI）；一次只同步一个不上车的 PR。同步后的头每次重新红队，再钉新头（RM-D37）。
- 3D 回放改动：另比对升墙中途的帧；关键帧从 CI 哈希重钉，`check-3d` 红着不合并（`.claude/rules/archlang-3d.md`）。
- 执行者可能长时间等待时先写状态文件；机器忙时小改动先提交并报告"门禁未跑"（`docs/agents/orchestration.md`）。

## 6. 首次接触复测的测量表（RM1.1a、RM1.1b）

固定句："六份 brief 写成的平面里有 N 个缺陷，最终 lint 报出 k 个。"不提模型名，不叫 benchmark。

| 卡 | 量的版本 | N 个缺陷 | lint 报出 k 个 | 日期 | 说明 |
|---|---|---|---|---|---|
| RM1.1a | 1.60.0 | 57 | 8（+1 部分） | 2026-11-14 | 第 1 臂、冻结提示、六份 brief；第二臂见卡 RM1.1c |
| RM1.1b | 1.61.0（01-06 → 01-08，附在 01-09 读数里） | | | | |

## 7. 另一仓库（archcanvas-growth）

- 还欠 growth：growth PR #69（补 #694 已合并这一句）开着、未合并；读数日（2027-01-09、2027-01-31）附 RM7.3 的三项自检。
- 本仓库欠：所有者在 #532 承诺的 "I will post here when the section-line card has a PR"：触发是**剖切符号那一半**（RM6.1 第二半）开 PR，不是 #721。RM-D5 的 drawing-set D 记录随 RM1.2b 第 3 条的 PR 一起落。

## 8. 外部贡献者

- **gerontec #1381（RM9.68，fork PR）：** 不轮询。独立复核第二轮后仍要求修改一处 `archlang fmt` 行为（头 `51645e39`）；他推送后只核这处与 CI，绿就合并，不做第三轮评审。落后于 `main` 时列车拒收 fork，按 `docs/agents/commands.md` 的 fork PR 流程同步；fork PR 每次推送都要 `gh api -X POST .../actions/runs/<id>/approve` 才跑 CI。
- **gerontec 的承诺：** RM6.1 剖切符号那一半开 PR 时在 #532 留言；到达 winder 平台进核心（卡 ST.4）：他不提 PR 就排进下一批并在 #532 贴链接；`stair_check.py` 留在下游（RM-D38、RM-D39）；他以 MIT 给的 `haus_winders.arch` 还没当夹具用；跟进 backlog ST.2、ST.3。#1382、#1383 已验收关闭。
- **bobsch-io（Daniel）：** 事实说明已发（#362），不再发第二条，不向他提问，不按他的答复排期；RM4.4 的触发只有他的下一批 issue 或所有者一句话。
