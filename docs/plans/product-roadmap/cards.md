# 产品规划卡片（RM），v2

从 `handoff.md` §2 恢复，按 `v3.md` §3 取依赖已满足的卡。**阶段标题里的日期是参考日期，不是门（RM-D27，所有者 2026-11-11，`rulings.md` §6.5）：** 卡在真实依赖满足时开工、CI 绿了就合并，不等某个日期或某个阶段"开放"，冻结期也不挡。规模是 AI 协作日，±50%，是估算不是测量；没有估算的写"未估"。"模型"是建议执行者，主会话可改。每张卡都写明不许做什么。

**状态只写在卡片标题里**，汇总见生成的 [`cards-index.md`](cards-index.md)（裁定见 [`rulings-index.md`](rulings-index.md)）；顺序以 `v3.md` §3 为准。标题格式：

- 卡：上一行是 `<a id="<id>"></a>`（id 小写，非字母数字换成 `-`），标题 ``### <id> · <标题> — `<状态>`（可选的说明） · 规模 · 模型 · 依赖 …``。
- 状态词是封闭词表：`todo`（没开工，或部分已做而余下没人在做，说明里写已做的部分）、`doing`（在做）、`done`（做完；之后裁成一行墓碑 `- <id> · <标题> → done …`）、`parked`（等写明的触发或所有者一句话）、`dropped`（不做就关闭：撤销，或并入别的卡，说明里写依据的裁定或卡）。
- 每个 `### ` 都按卡解析；分组标题写成 `#### `。裁短已完成卡时保留原锚点，仍作验收或操作依据的正文留在这里。改了标题后跑 `npm run gen:roadmap-index`，新卡缺锚点时加 `-- --anchors`。

大多数 RM 卡是对 backlog / 各计划已有卡的**打包与排序**。打包卡 `done` 时，被打包的原卡同一 PR 裁掉，并在原处留一行"由 RMx.y 完成，PR #n"。`[语法]` 标记的卡新增语言形式：依赖 PS7.9（spec 腾空）先完成；遵守 `AGENTS.md` 硬规则与 `docs/agents/iron-laws.md`"每个新形式带字节恒等律"；`gen:*` 的闭集从源头派生。由 profile 数字驱动的新规则还依赖 RM1.6a（`README.md` 原则 10）。

卡内 `file:line` 和 id 是写卡时的位置，动手前重新确认（v1 的报告 C 与 v2 的报告 D 都发现过记录漂移，见 RM0.1）。

## 0. 每张卡都跑的门禁

| 何时 | 命令 |
|---|---|
| 本地，永远 | `npm run check:quick`（文档另加 `npm run docs:build`），别的都不跑（`AGENTS.md` § How to work） |
| 只在 CI 跑 | `check`、`check:drift`、`typecheck:all`、e2e、`check:3d`、bench |
| 执行者 | 两条车道（RM-D22，所有者 2026-11-11 批准）：一个核心执行者、一个视觉执行者（第 8 轨），外加纯文档卡；每张卡一个 worktree（`docs/agents/orchestration.md`）；一次一个重命令对整台机器生效，重的门禁交给 CI |
| 每个 PR | 从 `main` 建 worktree，分支 `feat/<card>-<slug>`（文档卡 `docs/<card>-<slug>`）；红队最多两轮；代码 PR 经 `npm run train` 上车，其余按层级直接合并（`docs/agents/commands.md` § Merging a PR） |
| 规则卡（RM1.2a/b、RM1.7） | 另加：每条规则一对公开夹具（合法图零报、缺陷图必报）进 `test/defect-corpus/`；留出的一对只写进私有 `archlang-lab`，PR 只报它的计数；PR 里写出该规则用 `arch lint --json` 跑过全部 `examples/**` 的报出数 |
| ~~冻结期 11-24 → 12-01~~ | ~~只合 bug 修复、测量与文档；不发 minor~~ 已由所有者 2026-11-11 取消（RM-D27，`rulings.md` §6.5）：这一周照常合并，不再是门。仍然成立：Show HN（12-01）之前 `main` 保持绿；任何一次发布（minor 或 patch）都要所有者对那一次的决定 |
| 3D 回放的改动（2026-11-11 加） | 除终帧与海报外，还要比对墙升起过程中的帧（例如回放的 6.75 s、6.80 s 处）。#691 的终帧与海报都对，透缝只在升墙中途出现，是第一轮评审逐帧比对视频时抓到的（`docs/agents/gotchas.md` § PRs & CI） |
| 执行者的长等待（2026-11-11 加） | 简报写明：可能长时间等待（等资产生成、等机器空闲）之前，先在自己的 scratchpad 写一个状态文件（已做什么、还剩什么），文件按卡命名（例如 `state-rm1.3a.md`，不叫 `state.md`：同一会话的代理共用 scratchpad，2026-11-11 有两个代理互相覆盖过）；机器忙时，小改动先提交，报告写"门禁未跑"，不在长循环里等。两个执行者在长等待中丢过任务卡（`docs/agents/orchestration.md`） |

**字节恒等载荷：** SVG + `describe()` + `lint()` + `compile().diagnostics`。
**消息规则：** lint 的 `message` 不含 id；id 只在 `hint`。条文出处的结构化字段（RM1.6a/b）只增不替：已有的 hint 文本不删，新字段不进 `lint()` 的序列化。
**核实等级：** 规则数字的出处取五值之一：`V`（读过官方原文）、`S-full`（读过全文第三方副本）、`S-secondary`（转述、摘要、讲义）、`M`（杂志）、`convention`（无文献的约定）。只有 `V` 和 `S-full` 能进新规则或公开夹具（drawing-set D13；`README.md` 原则 10）。
**证明方式：** 走 CLI 和 digest，不靠看图（`AGENTS.md`）。PNG 只作说明附件。

---

## 阶段 A · 立刻（11-10 → 11-12）：发布与对账

执行顺序以 `v3.md` §3 为准：RM0.3 → RM0.1 → RM0.4 → RM0.5。RM0.4、RM0.5 中的纯文档部分可以由第二个执行者并行。

- RM0.3 · 发布 1.58.0 → done (lab)
- RM0.1 · 记录修正（扩大） → done (lab)
- RM0.4 · 欠外部的跟进 → done (lab)
- RM0.5 · 依赖与悬空状态 → done (lab)
- RM0.6 · 工具：`scripts/backlog-archive.mjs` 的两处缺陷（2026-11-11 加，出自 RM0.1 余项的真实运行） → done (lab)
- RM0.7 · playground 编译器路径预算用尽，结构性腾出余量（2026-11-12 加，出自 #721 与 #704、#713） → done (lab)

<a id="rm2-1b"></a>

### RM2.1b · 旋钮拖动中途重载保留旧平面（2026-11-12 加，出自 #718 的 "Known residue"） — `todo` · 未估 · sonnet · 依赖无（线下）

#718 修了 gallery 选样例后的过期渲染覆盖旋钮编辑的竞态。残留：选样例后 250 ms 内的非最终旋钮移动，在松手前重载，草稿与 hash 仍是旧平面（被取消的保存要到松手才补做）。一个小的行为变化。内容：决定补做还是接受；补做则在被取消的保存处记待保存并在重载前冲刷。证明：一个把这个窗口钉死的 e2e（不靠重试，等过去抖窗口再断言）。不许：用重试掩盖竞态。

<a id="rm1-6c"></a>

### RM1.6c · `W_LEAF_TOO_WIDE` 的 explain 文字仍写 "2018 and earlier"（2026-11-12 加，出自 #713） — `todo` · 未估 · sonnet · 依赖无（线下）

#713 的出处表把 IBC 1219 mm 门扇的版本记为 "2018 and earlier"（iDigHardware 转引，2021 版删了这句；growth 的勘误 (1)），但 `W_LEAF_TOO_WIDE` 的 `arch explain` 文字仍沿用旧说法。内容：让文字与出处表一致（先读表，不重抄）。证明：`arch explain W_LEAF_TOO_WIDE` 与表一致的测试。不许：在 `message` 里引条文号；把 `S-secondary` 写成 `S-full`。

<a id="rm0-7b"></a>

### RM0.7b · 增长门重取基线（2026-11-12 加，出自 #727） — `todo` · 未估 · sonnet · 依赖无（线下）

现象：增长门（基线 438,980 + 20,000 = 458,980）现在比 `compilerPathBudget` 401,000 还松，永远不会先触发。内容：按实测大小重取增长门基线。证明：门的上限低于预算，且在人为加重的构建上先红。不许：抬 `compilerPathBudget`。

<a id="rm0-7c"></a>

### RM0.7c · `explain("constructor")` 在库里抛 TypeError（2026-11-12 加，出自 #727） — `todo` · 未估 · sonnet · 依赖无（线下）

现象：库的 `explain("constructor")` 抛 `TypeError`（CLI 先拒绝了这个名字，所以只有库露出）。内容：对自有键做守卫。证明：`explain` 对 `constructor`、`__proto__`、`toString` 返回未知码的结果而不抛。不许：改已知码的输出文字。


<a id="rm8-5b"></a>

### RM8.5b · Plan JSON 丢掉用作洞盖的 `outdoor`（2026-11-12 加，出自 #719） — `todo` · 未估 · opus · 依赖无（线下）

现象：`outdoor` 用作洞盖时 Plan JSON 把它丢了，`examples/courtyard-family.arch` 经 JSON 回来后无法编译（`E_ROOMS_NOT_TILING`）。内容：让 JSON 带上它，或由 `planToJson` 明说该文档不能还原；修好后删掉 `UNRESOLVED_WAY_BACK` 里的那一条。证明：该示例的 JSON 往返测试。不许：只删名单不修。

<a id="rm8-5c"></a>

### RM8.5c · `test/visual.test.ts` 以 basename 为 garden-courtyard 金图取键（2026-11-12 加，出自 #719） — `todo` · 未估 · sonnet · 依赖无（线下）

现象：金图按 basename 取键，将来同名的顶层示例会撞。内容：改成按相对路径取键。证明：同名两个示例不撞的测试，现有金图不动。不许：重蓝金图。

<a id="rm8-5d"></a>

### RM8.5d · `scripts/specimen.ts` 比较模式遇到 `--before` 检出不认识的家族就抛（2026-11-12 加，出自 #719） — `todo` · 未估 · sonnet · 依赖无（线下）

现象：新增家族后无法跨增加做前后对照。内容：不认识的家族在 before 侧显示为缺失而不抛。证明：对一个缺家族的检出跑比较的测试。不许：改非比较模式的输出。

<a id="rm8-5e"></a>

### RM8.5e · 余项：3D 目录小图与 garden-courtyard 的文档提及（2026-11-12 加，出自 #719） — `todo` · 未估 · sonnet · 依赖无（线下）

内容：在主检出干净的 `npm run build` 之后重现 3D 目录小图并核对；为 garden-courtyard 在 docs 里加一处提及（用文字，不在围栏里写新家族词，见 `.claude/rules/docs-prose.md`）。证明：重生成的图与已提交的一致；`docs:build` 绿。不许：手修图。

<a id="rm0-8"></a>

### RM0.8 · Deploy mcp 的 smoke：对固定版本的副本，在一次 302 或非 immutable 的响应上重试几秒（2026-11-12 加，出自 run 43015163598） — `dropped`（并入既有验收，见正文） · 不再单计 · sonnet · 依赖无

与 [RM9.239](#rm9-239) 的故障相同，#1809 已改为遇重定向重新取固定地址。`packages/mcp-worker/test/smoke.test.ts` 要求非 immutable 的 200 立即失败，撤销对这种响应宽限重试的旧建议。剩余场景只走 [RM9.278](#rm9-278)。

- RM0.9 · 兼容检查器把带 `kind` 的联合当作枚举集合（2026-11-12 加，出自 RM-D33 的协调者裁定） → done (lab)

## 阶段 B · 冻结前（11-13 → 约 11-21 切 1.59.0）：~~不加语法~~（RM-D27 作废，`rulings.md` §6.5：`[语法]` 卡在 PS7.9 合并后就开工，不等阶段）

执行顺序以 `v3.md` §3 为准：RM1.3a → RM5.1 → RM1.4 → 发布 1.59.0，线（8 日 = 3 + 2 + 2 + 发布 1，9 个日历日）以下 RM2.1 → RM1.6a → PS7.9。RM0.2 是纯文档卡，也在线上，但由第二个（只做文档的）执行者并行，不计入 8 日。~~切点前合不完的进阶段 D，不挤进冻结期。~~ RM-D27 之后：切点前合不完的卡接着做、绿了就合并，进下一次所有者决定的发布；没有冻结期要躲。

- RM1.3a · 可达性盲点第一批 → done (lab)

<a id="rm1-3c"></a>

### RM1.3c · 双开门读成两扇窄门（6.11，从 RM1.3a 拆出） — `todo` · 未估 · opus · 依赖无（做法已由 RM-D137 选定：在分析里认出一对门扇）

内容：backlog 6.11：`describe()` 的到达图与 circulation 把双开门的每一扇当成一个门；`museum-wings.arch` 的主入口（两扇 1000 mm 门扇，各净宽 940 mm）因此算成两个 940 mm 门洞，而不是一个约 1940 mm 的洞口。backlog 把"分析要不要、以及怎样认出一对门扇"（同一门框、同一宿主、都铰在外侧门框上）记为开放的设计问题，并指出拟议的 egress 事实（M.16，最大流的门通行能力）会顺带解决它。所以先写一页设计（两种做法：在分析里认出一对门扇；或等 M.16），交主会话或所有者裁定，裁定之后才写代码。裁定已出：RM-D137（`rulings.md` §6.53）选在分析里认出一对门扇，不等 M.16。

证明：裁定的出处；若做，`museum-wings` 的 `bottleneckClearWidth` 前后对照写进 PR，语料上 `describe()` 的变化逐图列出并解释（分析修正，允许移动 `describe()`，但要列全）；SVG 与默认 `lint()` 零差。

不许：没有裁定就写代码；改 `door … double` 的画法（`doorLeaves`，`docs/agents/gotchas.md` § Core）；顺带改 `W_PATH_TOO_NARROW` 的阈值。

- RM5.1 · MCP 能力摘要 → done (lab)

<a id="rm5-1b"></a>

### RM5.1b · MCP 能力页的文字小项（出自 #703 的第二轮评审，报告没有保留） — `todo` · 未估 · sonnet · 依赖无（线下）

- `archlang manifest` 的摘要 "this document: the whole CLI API"（在 `src/manifest.ts`）读起来像是能力页本身，改成只指 CLI 清单。
- 生成器里手写了 `npx -y @chanmeng666/archlang`，应当从真源派生，不重抄。
- 托管端的 CPU 上限没有在能力页里点名。

证明：能力页由生成器出，drift 绿；`INSTRUCTIONS.length` 上限测试不变。

不许：手写清单；在摘要里加能力承诺（`../public-surfaces/3d.md` §2）。

- RM1.4 · 静默接受改出声（只加 W） → done (lab)
- RM0.2 · "编译器说不、并说为什么" → done (lab)
- RM0.2b · `examples/studio.arch` 头注释改正（#683，从 RM0.2 拆出） → done (lab)

#### ── 线（8 日）──

- RM1.6a · 出处成为数据（#680 前半） → done (lab)
- PS7.9 · spec 腾空 → done (lab)
- RM1.4b · 写错大小写的主题名静默无效 → done (lab)

<a id="rm1-4c"></a>

### RM1.4c · `W_GRID_SNAPPED` 没覆盖的几类（2026-11-11 加，出自 #704 的评审） — `todo` · 未估 · opus · 依赖 #704 已合并（线下）

**状态（12:23Z）：** #704 已合并，本卡依赖满足，仍 `todo`。**下面那句 "只剩 145 B" 已过时：** 预算已被协调者在 #704 里重取为 458,980 B，之后 #713 +74 B，#721 超出 848 B，见 RM0.7。

`W_GRID_SNAPPED` 不报：门宽、窗、派生的门位（`on <wall> at …`、`centered`）、多边形顶点、圆半径。要不要报、报哪些，先在 PR 里按"哪些值真的会被吸附"逐类核对再加，只加 W。**另：** playground 的编译器路径预算只剩 145 B 余量（457,855 / 458,000 B），本卡或之后任何动核心的卡先削掉可证明的重复，不抬上限。

证明：每类一个最小夹具；不触发的图字节恒等。不许：改吸附行为本身（M.9/PS0.26 是所有者的）；抬预算。

<a id="rm7-4"></a>

### RM7.4 · `examples/clinic.svg` 没有生成器，已与编译器输出不一致 — `todo` · 未估 · sonnet · 依赖无（2026-11-11 加，出自 #695 的评审 L）

评审 L 发现 `compile examples/clinic.arch -o -` 与已提交的 `examples/clinic.svg` 字节不同。2026-11-11 复核：用 1.58.0 的 `dist/cli.js` 编译，第 20 行起不同；`scripts/gen-example-svgs.ts` 的 `README_SVGS` 列了 20 个示例，不含 `clinic`，`examples/` 下却有 21 个 `.svg`；`git grep "clinic.svg"` 没有任何引用。所以这张图没有生成器、`check:drift` 不守它，旧了也没人知道（那个生成器头注释写的正是这类"rot"）。

内容：二选一并在 PR 里写理由：删掉这张没人引用的图；或把 `clinic` 加进生成器的清单并有引用它的地方。再查一遍 `examples/` 与 `docs-site/public/` 下有没有同类没有生成器的图。

证明：`check:drift` 绿；若保留，生成器重生成后与编译器输出逐字节相同。

不许：手改 SVG；为了留下它而放宽 `test/example-svgs-drift.test.ts`。

#### 第 8 轨（视觉）· 阶段 B

排法见 `README.md` §3 阶段 B：视觉车道 RM8.1 → RM8.2 → RM8.3，核心车道的线不变。三张卡都动 `packages/archlang-3d` 与 `docs-site/public/3d/`，不碰 `src/`。

- RM8.1 · 3D 假缝：按楼层、按平面求墙的特征线 → done (lab)
- RM8.2 · 海报与视频抗锯齿 → done (lab)
- RM8.1b · #691 的后续：分组切换的纯函数与没测到的情形 → done (lab)
- RM8.1d · 共线对接的两面墙，一面深度偏 1 µm 时，窗的位置改变墙的拓扑（2026-11-11 加，出自 #706 执行者的报告；先调查） → done (lab)

<a id="rm8-1e"></a>

### RM8.1e · 角接（L 形）的点落在边上的吸附（2026-11-12 加，出自 #711） — `todo` · 未估 · opus · 依赖无（线下）

#711 之后，在其模糊测试里，0.005–0.015 带内的 1,471 个平面中仍有 29 个不闭合（全是 L 形）：面在 `SNAP_MM` 之内而角在其外（距离 0.01525–0.0211 mm）。互操作器合并点，不把点吸到边上，所以这一步在 #711 的范围之外；CHANGELOG 已写明仍未解决。内容：设计"点吸到边上"的吸附（核心的 joinery），或记录为不可修的原因。证明：那 29 个用例的前后；语料上 SVG、`describe()`、`lint()`、Plan JSON、Mesh3D、GLB 逐字节不变。不许：把 `SNAP_MM` 放大来遮住；本地 bless 关键帧。

<a id="rm8-1c"></a>

### RM8.1c · 墙线通道 `linesOf` 在长而窗多的墙上占挂载耗时（2026-11-11 加，出自 #706 执行者的报告） — `todo` · 未估 · sonnet · 依赖 #706 已合并（线下）

#706 的执行者报告（PR 正文里没有）：一面墙上有 80 扇窗时 `wallOutline` 要 173–265 ms，线通道（`linesOf`）占大头。先用合成的窗多的长墙量出耗时与内存，超出可接受范围才改算法；改了的话 `wall-lines` 在语料上的输出逐字节不变。

证明：量法与数字进 PR；关键帧、Mesh3D、GLB、事件表零差。不许：移动任何钉子；本地 bless 关键帧。

- RM8.3 · 3D 画出庭院（backlog VA.2） → done (lab)

<a id="rm8-3b"></a>

### RM8.3b · 庭院地面的深度精度与 `build --json` 的计数（2026-11-11 加，出自 #701 第二轮评审） — `todo` · 未估 · opus · 依赖无（线下）

- 0.5 mm 的抬高小于 Blender 视口与其他 GLB 查看器在建筑尺度下的深度精度，庭院的 patio 在那里仍可能闪烁。三选一并在 PR 里论证：开放天空的地面之下不放楼板进 GLB；室外地面比楼板抬更大一点；或在 `docs-site/3d.md` 写明 GLB 的这条限制。
- `build --json` 每层的计数不含 outdoor 与 fence 节点，补上或写明。

证明：按所选做法的最小夹具；其余图的 Mesh3D 与 GLB 零差（或钉子带理由移动）。不许：本地 bless 关键帧；改核心。

---

## 阶段 C · 原"冻结期"（11-24 → 12-01，日期现为参考）：测量与文档

~~不合任何功能代码。~~ RM-D27（所有者 2026-11-11，`rulings.md` §6.5）取消了冻结期：本阶段的卡依赖满足就开工，功能代码在这一周也照常合并，只要 `main` 在 Show HN（12-01）之前保持绿。

- RM1.1a · 首次接触复测（第一次） → done (lab)

**X9 · Show HN 回答稿**（卡与状态在 `../public-surfaces/3d.md`）：本计划只加一项：growth 仓库里过期的 Show HN 物料另开 PR（`marketing/launches/show-hn/anticipated-comments.md` 还写 "no winders"，`marketing/launches/runbook-2026-09.md` 对 "It does 3D now." 还答 "It does not"，日期还是 09-16，`marketing/launches/show-hn/draft.md` 还写 "Not scheduled"）。回答稿只写 1.59.0 里已发布的事实。

<a id="rm5-3"></a>

### RM5.3 · 代理入门一条 URL — `dropped`（并入既有验收，见正文） · 不再单计 · sonnet · 依赖无

停止另建生成页和并行安装说明。[RM9.221](#rm9-221) 已有工具入口，保留原来的单一 URL、空会话和可运行 12 × 8 平面验收，纳入 [AF61](#af61) 与 [AF63](#af63)。不能据此宣称所有客户端都已通过。

#### 冻结期设计稿（五份，纯文档，可由第二个执行者并行；第五份 `visual-language.md` 于 2026-11-11 随第 8 轨加入）

放 `design/`（本目录下；原定冻结期才建，RM-D27 之后提前建了）。每份是对应卡开工前要读的设计，不是实现。**2026-11-11 已写成四份**：`design/schema-policy.md`、`design/walls-facts.md`、`design/slab-and-section.md`、`design/plan-json-scope.md`；各卡的依赖行已注明。原来的要求：
- `schema-policy.md` → CR11a：`$id` 与变更、弃用政策草案。
- `walls-facts.md` → RM7.2：字段按 `_derivedWalls` 的真实形状（`points[]`、`closed`、`between` 或 `ring`、厚度、类别、状态，`src/elements/walls-from-rooms.ts`）；按墙 `id`（即 piece 名）与 `heights.walls[]`（`src/describe.ts` 的 `{ id, height }`）、`describe --facts quantities`（`src/analyze/quantities.ts` 按 `id`）对齐；已有的 `describe().derived_walls[].name` 是 spec 名，CR8 切分后一个 spec 对应多个 piece，设计稿要交代新事实与默认 `derived_walls` 的关系；写明"段的粒度在 CRF1 之后才稳定"；新事实进 `engineProbeParts`（`test/helpers/byte-identity-payload.ts`）；消费者一栏照实写。
- `slab-and-section.md` → RM6.1：DS11 并入时的四件事（拼写取 DS11 的 `section A (x,y)->(x,y)` 还是 #544 的 `from … to …`；进 `describe` 主体还是 opt-in 事实；多层平面上剖切符号画在哪一页；`section` 写进日后 DS5 的 `level a..b` 时 id 怎么不重复，定不下来就保留对 DS5 的依赖）；净高子句的拼写，按 RM-D17（MF-D11 的受托裁定，`rulings.md` §6.2）。
- `plan-json-scope.md` → RM3.1：范围表，逐个顶层语句对 `src/plan-json*`；列出 J16（每扇窗写 `sill`）与 PS0.18（Hall 往返成 `uses entry`，~~待所有者裁定，未裁则标 `dropped`~~ 设计稿读到它已由 `78e0b7f9` 修掉，`uses` 一行是"往返"；PS0.18 已由 RM-D31 于 2026-11-12 关闭）。RM8.7 的"3D 读 `floor`"在这张表里一起定（`floor` 今天在 `PlanJsonDroppedClause` 里，`src/plan-json/to-json.ts`）。
- `visual-language.md` → 第 8 轨（RM8.5–RM8.9）。写明：
  - RM8.8：接触阴影与环境遮蔽怎样从几何确定性地烘焙（不用实时阴影图）；帧时间预算的数字与量法（backlog VA.5 的条件；V9 的阴影图实测在 SwiftShader 上多约 55% 帧时间，超过当时约 30% 的预算，`mount.ts` 灯光处的注释）；它进 Mesh3D 与 GLB 还是只在查看器里。
  - RM8.6：门框与门套、窗台板、楼梯踏步与栏杆的默认尺寸（每个都进账本），各取墙厚或洞口的哪个比例。
  - RM8.7：新地面词与 `outdoor` 种类的名字与图案（裸图案，线色跟主题，不重画墙材料的图案：`.claude/rules/glyphs.md`）；`carpet` 今天是 `rug` 家族的别名，`stone` 是 `NEAR_WORDS` 里的词，也是 `FIXTURE_MATERIALS` 的材质名，取名时逐个说明会不会混淆；每个词的 `spec.llm.md` 成本。
  - RM8.9：新家族清单、canonical 名与别名（避开 `test/helpers/new-families-law.ts` 的 `NEAR_WORDS`：`rack`、`lamp`、`table_lamp`、`stand`、`trunk`、`planter_box`、`stone`；`screen` 已是材质名；"院门"与 `fence` 头注释按名字推迟的 gate 怎样不冲突）；哪些有目录占地（决定 spec 成本）；挂墙物的默认挂高。
  - RM8.5：展示示例怎样合法进入 `test/new-families-byte-identity.test.ts` 扫描的语料（它扫描所有已发布平面与 `docs/` 的 Markdown 围栏）：一份带理由的名单，法则本身不放宽；新示例对其他字节恒等律语料的影响。

- RM1.8 · GB 55038-2025 sources → done (#684 answered and closed). [MOHURD repeal notice](https://www.mohurd.gov.cn/gongkai/zc/wjk/art/2025/art_66adac27fa2144bb86f98fe4c297efd6.html), [GB 55038-2025 §4.1.6, p. 12](https://zjj.pingliang.gov.cn/cms_files/filemanager/1987368902/attach/20253/06629d2ef6434202ae298af85e382441.pdf#page=12), [GB 50096-2011 §5.4.2 mirror](https://gf.cabr-fire.com/m/article-7232.htm).
- RM1.8b · Bathroom citations and Chinese residential advisory thresholds → done in #1368 (train #1371, issue #684, RM-D181).

**Open separately.** GB 55038-2025 §4.1.1(2) gives 9 m² for a bedroom that doubles as a living room. The profile still applies the 10 m² living-room floor to `uses bedroom living`.

#### 第 8 轨（视觉）· 冻结期

RM8.1 是查看器缺陷修复，冻结期允许合并；但海报要在 Show HN（12-01）前部署，关键帧重钉还要一轮 CI，所以目标是冻结前合并。（2026-11-11：RM8.1 与 RM8.2 已由 #691 合并，`main` 推送即部署了新海报；Deploy run 42937898404 success。）~~RM8.2、RM8.3 不是缺陷修复，冻结期不合。~~（RM-D27 之后不再有冻结期；两张卡都已合并。）`visual-language.md` 见上面的设计稿列表。

---

## 阶段 D · 批次 C′（12-02 → 12-16；1.60.0 约 12-21 切）：契约、出处、公开检查集、无损

执行顺序以 `v3.md` §3 为准：CR11a → RM1.6a（若阶段 B 没做完）→ RM1.6b → CR10 → RM3.1 前半 → 发布 1.60.0，线（12–14.5 日 = 11–13.5 + 发布 1）以下 RM3.1 后半 → PS7.9（若没做完）→ CR11b + RM3.2 → RM4.3。CR9、CR12、RM2.2 在阶段 E 线下。1.60.0 避开 Product Hunt 那一周。RM3.1 按 RM-D10 拆成两半。RM5.4 在线下，~~12-02 之后才开工~~（RM-D27 作废了这个日期；主版本升级仍等所有者）。

- CR11a · schema `$id` 与变更政策 → done (lab)
- RM1.6b · 诊断带结构化 `rule`（#680 后半） → done (lab)
- CR10 · 公开检查集 + `POST /check` → done (lab)
- RM3.1 前半 · Plan JSON 无损：范围表、往返律、`outdoor` 与 `fence` → done (lab)

#### ── 线（12–14.5 日）──

<a id="rm3-1-后半"></a>

### RM3.1 后半 · Plan JSON 无损：`place` 往返及其余 — `todo` · 3 日 · opus · 依赖 RM3.1 前半

- G.10/PS3.12：`place` 的图往返（投影半边已做，补回写半边）。
- PS3.13（每个 `place` 印回原处）：并入本卡，往返律就是证明；若证明写不出，`place` 在范围表里保持 `dropped`，不发有损声明（RM-D6）。
- PS0.20（`swing` 与 `swing_building` 矛盾）→ 一条 W，消息说明哪一个被画出（RM-D6）。
- U.7（导入产生两个 `MasterRoom`）→ 确定性改名加后缀（`MasterRoom`、`MasterRoom_2`）+ 一条 W 列出改名，与 `W_IMPORT_DROPPED` 同族（RM-D6）。
- 加一页"把识别结果写成 Plan JSON"：识别器输出 Plan JSON，再 `arch lint` 的路径；链接 `docs/from-an-image.md` 与 `docs/import.md`。

证明：往返律把 `place` 从 `dropped` 移进范围（或照实保持 `dropped`）；W 各一个最小夹具；`docs:build` 绿。

不许：给 Plan JSON 加任何 3D 字段；在页里写"checks other formats"或把 ArchLang 说成检查别家格式的工具（A3：OAS 发布且往返指标通过之前不说）；在核心里读像素。

第 8 轮竞品对标（2026-12-21，见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)）：推进往返与机器可读错误时，可对照 PlanDL 1.0 JSON 的 RFC 7396 Merge Patch 与 JSON Pointer 诊断体验；但必须保留 `.arch` 作为主语法（避免纯 JSON 约 1.83× 格式化 token 膨胀与 diff 退化），且任一既有基准样例往返出现偏差即停止。

<a id="cr11b-rm3-2"></a>

### CR11b + RM3.2 · `lang-1.0`、SBOM、继任 — `todo` · 2 日 · sonnet · 依赖 CR11a

CR11 的其余一半：语言规范独立版本 `lang-1.0`。RM3.2：SBOM（CycloneDX）进 `release.yml`；`GOVERNANCE.md` 加继任/第二维护者一行（11-04 专业度清单仅剩的两项 N）。

证明：一次 dry-run 的发布工作流产出 SBOM 文件（CI 跑）；`docs:build` 绿。

不许：改 tag 与 OIDC 发布流程的权限；在 `GOVERNANCE.md` 里写具体的人名而所有者没有同意。

- RM4.3 · DXF 图层线宽（#682） → done (lab)

- RM4.3d · DXF 写成完整的 AutoCAD 2000 文件（出自 RM4.3b/c 前的实测） → done (lab)
- RM4.3b · DXF 填充图案的比例与定义线 → done (lab)
- RM4.3c · CAD 读回检查：ezdxf、ODA、AutoCAD 内核 → done (lab)

- RM4.3e · DXF 图案填充的密度上限（网页查看器） → done (lab)
- RM4.3f · CAD 交付的小尾巴（出自 RM4.3b/c/d 的复核） → done (lab)

- RM5.4 · `@modelcontextprotocol/ext-apps` 2.x 迁移（#603） → done (lab)

#### 第 8 轨（视觉）· 阶段 D

视觉车道 RM8.3（若阶段 B 没做完）→ RM8.4 → RM8.5 → RM8.6，合计 8.5 日（RM8.3 顺延过来时 12.5 日）（`README.md` §3 阶段 D）。

- RM8.4 · 把色彩主题亮出来 → done (lab)
- RM8.4b · 示例页与 gallery 的 `rendered` 版本（RM8.4 的后半） → done (lab)
- RM8.5 · 把词表亮出来 → done (lab)
- RM8.6 · 门窗与楼梯的 3D 细部 → done (lab)
- RM8.6b · 3D 门窗套的顺序无关与分段栏杆（2026-11-12 加，出自 RM8.6 评审） → done (lab)

<a id="rm8-6c"></a>

### RM8.6c · RM8.6 的余项（2026-11-12 加，出自 #729、#732） — `todo` · 未估 · opus · 依赖无（线下）

1. 梯段边没有在墙的端点处分开。复现：`wall id=p interior thickness 100 { (2000,0) (2000,2500) }` 加 `stair id=s at (2050,500) size 1000x3000 dir up width 1000`，左侧读作墙，1000 mm 的敞边没有栏杆；`main` 上本来就有。
2. 栏杆终点落在梯段内时没有柱头。
3. 中等墩（c < 墩 < 2c）两条腿都省了；考虑改为一条居中的共用腿。
4. 自动命名的洞口 id 含 `:` 时没有门窗套；需要对 GLB 安全的节点名。
5. 3D 的窗台侧规则对语料外的核心边界情形（多边形洞口接缝、圆房间的细分）未验证。
6. 推拉门（barn）的门扇面跟随墙的绘制方向，镜像不对称。
证明：每件各一条测试，复现用例先红后绿。不许：改 `main` 上已有的 3D 默认尺寸而不进账本。

- RM8.10 · 在回放 HTML 与 playground 的 3D 页签里显示 `W3D_MIXED_HEIGHT_JOINT` → done (lab)

## 阶段 E · 波次 2′（12-17 → 2027-01-09；1.61.0 约 01-05 切）：深度

~~先按 Show HN 评论重排（`README.md` §5）。~~ RM-D43：不等评论，按默认顺序开工。RM1.1b 量的工作必须在 1.61.0 里，所以有效窗口是 12-17 → 约 01-05，19 个日历日，跨圣诞与新年。默认顺序：RM3.1 后半（若没做完）→ PS7.9（若没做完）→ RM1.2a → 发布 1.61.0 → RM1.1b（01-06 → 01-08），线（9.5 日 = 3 + 1.5 + 3 + 1 + 1，前两项只在没做完时计）以下 CRF1 → RM7.2（线下首位）→ RM4.1 → RM1.2b → MF1 → RM1.7 → 其余。RM7.3 在读数日做，不计入线。

- RM1.2a · 行家规则，不加语法的三条 → done (lab)
- RM1.2c · "Desk Nook" 不触发任何规则（2026-11-14 加，出自 #733） → done (lab)

<a id="rm1-2d"></a>

### RM1.2d · `arch fmt` 总是打印 `north up`（2026-11-14 加，出自 #738） — `todo` · 未估 · opus · 依赖无（线下）

现象：`src/format.ts:309` 无条件输出 `north up`，悄悄回答了 drafting 的指北针提示。内容：只在源里写了 `north` 时才打印（格式输出变更）。证明：全语料字节同一性（写了 `north` 的图不变，没写的图的 `fmt` 输出变化逐个列出）。不许：改 `north` 的绘制。

<a id="rm1-2e"></a>

### RM1.2e · 指北针提示压过 `W_GRID_SNAPPED` 的测试与文档（2026-11-14 加，出自 #738） — `todo` · 未估 · sonnet · 依赖无（线下）

内容：补测试，复现 `grid 100`、房间 4050x3000、无 `north`、`--stage drafting`；核对 `docs/analysis.md` 表中的行序与"gates"的措辞。证明：测试先红后绿或确认现状。不许：改排序。

<a id="rm1-2f"></a>

### RM1.2f · 级高提示的余项（2026-11-14 加，出自 #736） — `todo` · 未估 · opus · 依赖无（线下）

1. 270° 四梯段楼梯上，级高提示让第 1 与第 7 块重叠（`E_STAIR_PIECES`）：提示的增长若与别的块重叠就拒绝并回退（opus）。
2. 提示引用的是取整后的解算数，源为小数或表达式时不能原样粘贴。
3. 目录的 Fix 文字应提到已放置的楼梯会得到进深；Cause 对 winder 的说法自相矛盾。
4. `inline:stair-arrival` 的重钉没有写进 `byte-identity-baseline` 的 RM1.2a 一节。
5. 第三份 `rectOfPiece` 重复辅助函数，合并。
证明：每条一条测试或一处文字对账。不许：加新语法。

- RM1.2g · winder 与 3D 不一致（2026-11-14 加，出自 #736） → done (lab)

<a id="rm1-2h"></a>

### RM1.2h · ST.1 残余：三个示例没写高度（2026-11-14 加，出自 #736） — `todo` · 未估 · sonnet · 依赖无（线下）

现象：townhouse、garden-house、hillside-villa 在默认 3000 层高上画出的隐含级高为 250/250/273 mm，但没写 `height`，规则跳过。内容：决定写高度（逐个列 digest 变化）还是保持。不许：为过规则而改梯段。

- RM8.8b · RM8.8 的余项（2026-11-14 加，出自 #737） → done (lab)
- RM8.7b · PDF 导出与图例不显示新材质的地面浅色（2026-11-14 加，出自 #744 评审 N2） → done (lab)
- RM0.7e · `pure()` 机制的守卫测试与误用检查（2026-11-14 加，出自 #747） → done (lab)
- RM0.7f · 核心 chunk 拆分：约 65 KB 只被惰性路径用到的代码还在编译器 chunk 里（2026-11-14 加，出自 #747） → done (lab)
- RM1.3d · RM1.3b 的余项（2026-11-14 加，出自 #742–#746） → done (lab)

<a id="rm1-3e"></a>

### RM1.3e · RM1.3d 的余项：走法与裁定（2026-11-15 加，出自 #771 与它的评审） — `todo` · 未估 · opus · 依赖无（线下；(b)(c) 先要裁定）

1. 原第 2 项"花园小径算可走"拆成三件：(a) 室外走法图：每个相接的可走地面组一张，按步数计量；(b) 围栏当屏障、`garden_gate` 当开口（**先要一次裁定：夹具家族能不能带通行属性**）；(c) **先要一次裁定：** 通向没有连到街道的草坪的门，算不算"进来的路"。
2. Plan JSON 的 `edges` / `input_graph` 可达性忽略 `outdoor`（通向水面的门在那里算入口，在 `describe` 里不算）：并入 RM3.1 后半，或自成一卡。
3. `levelsEnteredFromBelow`（主入口命名）忽略扶梯方向。
4. `W_ROOM_VIA_PRIVATE` 的提示在没有地面层的上层也建议"从室外来一扇门，深度 1"。
证明：每条一条测试。不许：未量就改 digest 表。

<a id="rm1-3f"></a>

### RM1.3f · RM1.3d 的余项：计量与漂移（2026-11-15 加，出自 #771 评审） — `todo` · 未估 · sonnet · 依赖无（线下）

1. `separateBalconies` 的两两检查在每个竖井到达层上跑 3 遍（每条私密规则一遍），不计量：按层记忆化。
2. `quantities.ts:179` 先提供两两工作、后检查探针上限，超大层报 plan-budget 而不是 too-much-work：调换顺序。
3. `describe().access`（`describe.ts:663-667`）、`analyze/circulation.ts:256`、`lint/rules/circulation-facts.ts:322` 仍直接调 `separateBalconies`：改走 `storeyWalkDigraph`，免得漂移。
4. 工料的余量测试只钉 star30 与 clinic：扫所有已发布示例，或断言 clinic 最大。
5. 记一条抖动（不是缺陷）：`docs-site/e2e/homepage-links.spec.ts:240` "a sheet shows and opens the SAME plan" 在 #771（`60601be6`）上超时 2 次，`main` 上绿。再出现时按 §12 (h) 先把竞态钉住。
证明：每条一条测试；1–3 条的输出逐字节不变。

<a id="rm8-8c"></a>

### RM8.8c · RM8.8b 的余项（2026-11-15 加，出自 #772 评审） — `todo` · 未估 · opus · 依赖 #772（已合并，`bbdc374b`）

1. 设计裁定：多边形房间的内角带随半径变化（12 边形 r3000→4 条，r3001→6 条；13/14 边形没有）。(a) 在墙节点上标出曲线弦的接点（会移动曲线平面的 Mesh3D/GLB）；(b) 只在查看器里按转角平滑过渡。
2. 53 条带仍跨过墙或柱（不平行的：短曲线弦上的内角、沿墙面的 80 mm 带、斜楔）：通用的裁剪。
3. 多边形房间的每次探针测试数现在约为 sqrt(n)，不是常数：记入计量表。
4. 第二轮评审 m3：负宽度测试不可能红（它接受 `w === undefined`，旧公式也从不出负数）：改成能红的测试，或只记为说明。
5. 第二轮评审 m4：间隙的 0 夹紧从不触发；同一墙节点内的亚微米间隙产出零面积四边形而不是不出带：不出带，并加一条测试。
6. 第一轮评审 m4：阴影网格最坏的内存是 N × 65,536 个条目（许多大的、互相重叠的三角形，例如叠起来的房间）：给条目总数设上限。
7. 第一轮评审 m6：`packages/archlang-3d/scripts/e2e.ts` 把 `-t <名字>` 的值当成文件过滤；从仓库根传的部分路径被拒：分开处理两种参数。
8. 附带（示例，不是 3D 缺陷）：`examples/hexagon-pavilion.arch` 东西两根辐条离鼓墙约 51.9 mm 就停了（像是写错，3D 的收窄把它遮住了）：核对作者意图；改示例要按 digest 规则列出变化。
证明：每条一条测试。不许：抬帧时间预算。

<a id="rm8-8d"></a>

### RM8.8d · 门偏墙中线 1 mm 时 2D 把门洞画死（核心；2026-11-15 加，出自 #772 评审第 4 项） — `todo` · 未估 · opus · 依赖无（线下）

现象：门偏离墙中线 1 mm 时，`joinWallSet` 的切口留下 1 mm 的皮，2D SVG 把门洞画成关死的（外面直线穿过），也没有诊断。做法二选一：把开口投到中线上，或报警告。证明：2D 字节恒等测试（不用该形式的平面逐字节不变）。不许：在 3D 里补洞而 2D 不管。

<a id="st-4"></a>

### ST.4 · 块式楼梯可结束在带 `winders` 的四分之一转平台上（2026-11-14 加，RM-D38，#532） — `todo` · 未估 · opus · 依赖无（线下；外部邀请 gerontec，先等他回复）

裁定见 `rulings.md` §6.12 RM-D38。现象：到 1.61.0，块式楼梯结束在带 `winders` 的平台上仍报 `E_STAIR_PIECES` "must end on a flight"。内容：放宽结尾判定，取最后一级 winder 的后缘作到达边；lint 不需要新概念（`winderGoings` 已把 winder 计为踏步）。若 gerontec 不提 PR，按所有者的话排进下一批，开 PR 时在 #532 贴链接。与 backlog ST.2（行走线画成弦、按弧计）不是同一件事。
证明：`haus_winders.arch` 去掉 560 mm 替身梯段后作夹具，编译不再报 `E_STAIR_PIECES`；不用此写法的平面 SVG、`describe()`、`lint()` 逐字节不变（字节恒等律钉值）。
不许：改 winder 的画法或几何；改 `winderGoings` 的计数。

<a id="rm8-10b"></a>

### RM8.10b · RM8.10 的小项（2026-11-15 加，出自 #760） — `todo` · 未估 · sonnet · 依赖无（线下）

1. 滚动路径的测试。2. 实时区域（live region）重复播报。3. 横屏布局。
证明：每条一条测试。

<a id="rm0-7g"></a>

### RM0.7g · RM0.7f 的小项（2026-11-15 加，出自 #753） — `todo` · 未估 · sonnet · 依赖无（线下）

1. 首次使用预算偏松：收紧。2. 索引页首次渲染。
证明：前后路径大小贴进 PR。不许：抬 `compilerPathBudget`。

<a id="rm8-7c"></a>

### RM8.7c · RM8.7b 的余项（2026-11-15 加，出自 #762；2026-12-06 更新，出自 #1198 / #1208） — `todo`（1a 已做） · 未估 · opus · 依赖无（线下） · 不急，未排期

1a. ~~PDF 平面图上，更早的地面种类（`lawn`、`planting`、`paving`、`deck`、`gravel`、`water`、`driveway`、`patio`）的浅色被 poché 底色盖住~~ → done（#1208，关 #1198）。`isGroundSurfacePattern`（`src/elements/outdoor.ts`）认出平面上地面自己的图案，`src/export/pdf.ts` 不画它的填充。SVG、PNG、DXF、`describe()`、`lint()` 在 138 张语料图上逐字节不变。

1b. **余下：PDF 与 SVG 的图例色块。**
   - 现象：带 `legend` 的图上，PDF 平面里草地已是绿色（`#eef3e7`），图例里 `grass` 色块仍是 poché 底色（`#e9e4db`）；`paving`、`tarmac` 等同理，读者按颜色对不上图例。SVG 的色块是白底上的图案，平面是浅色底上的图案，也对不上，只是不那么显眼。`sand`、`soil` 两种不受影响（RM8.7b）。
   - 原因：色块的浅色只来自 `tintUnderPattern`（`src/sheet-tables.ts`），其中地面一半是 `groundTintUnder`（`src/elements/outdoor.ts`），只对带 `keepsTint` 的种类（`sand`、`soil`）给出颜色；其余种类的色块在 SVG 里没有浅色底框，在 PDF 里被 `fillColor` 换成 `pocheBase`。
   - 为什么不能简单做完：(i) `paving` 和 `deck` 同时是房间 `floor` 的图案词，一行图例可能代表房间地面、室外地面或两者，而房间地面在 PDF 里保持 poché 底色（#1208 有测试钉住；#1560 起房间地面在 PDF 里也画图案，(i) 的前提要重核），所以色块取哪种颜色要先定规则；(ii) 去掉 `keepsTint`、让所有地面种类都给出浅色，会改动 SVG：#1208 时在 `main@f90ce079` 上量过，138 张语料图里有 25 张的 SVG 会变（只有图例；`describe()`、`lint()` 不变），涉及的写死字节恒等 digest 要逐条带理由重取，不能整批重新认可；(iii) 只改 PDF（在 `annotations` 层把地面图案换成浅色）可以不动 SVG，但需要一个不看 `keepsTint` 的地面浅色查询，要对照"不许另设颜色表"检查，而且仍要先解决 (i)。
   - 会变的 25 张：`examples/` 下的 `courtyard-family`、`courtyard-house`、`garden-house`、`hillside-villa`；`examples/showcase/` 下的 `drafting-sheets` 及其 `.blueprint`、`.dark`、`.materials`、`.mono`、`.presentation`、`.rendered`、`.theme-from`、`.theme-override` 八个变体，以及 `ferry-terminal`、`garden-courtyard`；`test/fixtures/` 下的 `gaps`、`sheet-text`；archlang-showcase 仓库的 `fire-station`、`monticello`、`mountain-hut`、`pantheon`、`railroad-apartment`、`tea-pavilion`、`tempietto`、`villa-rotonda`（其 docs 站 `/showcase` 图是同步来的副本，要随之重新同步）。
   - 证明：每个地面种类一条 PDF 测试，色块颜色等于平面上同一种类的浅色；房间 `floor paving` / `floor deck` 的色块单独一条测试，说明按 (i) 定下的规则；SVG 若变，列出每张变动的图和理由。
   - 已知边界（#1208 评审）：`isGroundSurfacePattern` 看节点的形状（`floor` 层、地面 CAD 层、地面图案），不看是哪个元素画的；扩展元素在地面层画地面图案时必须自己在下面画浅色，否则 PDF 里什么都不填。改这张卡时一并确认这一点仍成立。

2. 地面色块对比度低于 2.0:1（RM-D28 的门槛只管了图案线）。
3. PDF 用页面主题而不是计划主题：`src/export/pdf.ts` 把 `scene.theme` 传给 `tintUnderPattern` 的 `room` 与 `outdoor` 两半，而 `style room { … }` / `style outdoor { … }` 给元素各自的主题（`scene-build.ts`），所以 PDF 的色块与平面可能取不同颜色。1b 与 3 动的是同一处，宜一起做。

证明：每条一条 PDF/对比测试。不许：另设一份颜色表。

<a id="rm1-2i"></a>

### RM1.2i · RM1.2c 的已知误报（2026-11-15 加，出自 #763） — `todo` · 未估 · sonnet · 依赖无（线下）

"标签点名了房间没有的家具"规则对这四个标签会误报："Painting Studio"、"Spa Suite"、"Table Tennis Room"、"Buffet Area"。内容：为每一个找出读法上的缺口（名词中心语 / 修饰语）并修，或写进豁免并说明。证明：每个标签一对夹具（报与不报）。不许：因此放松 RM-D35a 的读法。

<a id="rm1-1c"></a>

### RM1.1c · 首次接触复测的第二个提示臂（2026-11-15 加，出自 RM1.1a） — `todo` · 未估 · opus · 依赖 RM1.1a（已 `done`）

RM1.1a 只跑了第 1 臂（冻结提示，六份 brief）。内容：第二臂（另一份提示），在同一版本上量，记入 `handoff.md` §6。不许：改第 1 臂的提示或事后重算 N。

<a id="cr10b"></a>

### CR10b · CR10 的余项（2026-11-15 加，出自 #768 评审） — `todo` · 未估 · sonnet · 依赖无（线下）

1. `test/lint-report.test.ts` 部分同义反复（`cmdLint` 与 `lintReport` 共用 `lintFindings`）：加一条对 CR10 之前输出的字节恒等测试。
2. `lintReport({profile: 拼错})` 静默回落到默认（`src/lint.ts:136` 的 `?? {}`）：库的调用者需要一个 `Diagnostic`。
3. `../checker-reach/README.md:135` 的种子只写了一部分（3 个种子里 2 个，5 条 AECBench 检查）。
4. `joint` 标记只证明必要性与无引文：还要求另一把键使其沉默，或一份联合持有的代码清单。
5. README 的"落下"清单（3 个代码）没有测试钉住。
6. 引文覆盖审计：凡读规则集数字却没调 `cite()` 的规则（默认列只和 `cite()` 覆盖一样干净；`W_STAIR_TOO_STEEP` 由 m5 发现）。
7. `W_BED_UNDERSIZED`、`W_EXIT_APPROACH_BLOCKED`、`W_LEAF_TOO_WIDE` 可加入检查集的 opt-in 列。
证明：每条一条测试。

<a id="rm3-1c"></a>

### RM3.1c · RM3.1 前半的余项（2026-11-15 加，出自 #769 评审） — `todo` · 未估 · opus · 依赖无（线下；与 RM3.1 后半一起做更省）

1. 往返缺口示例（`CANNOT_ROUND_TRIP`）：把每处不一致对到所报的被丢子句。
2. 先核 `dim diameter` 能否往返（要一个圆形房间的夹具）再按结果列入范围表。
3. Plan JSON 范围表对照语法的语句/元素关键字表（`src/grammar/tokens.ts`）核一遍。
4. `on <wall> at <pos>` 的 lint 提示在回程变了（`openings.ts:390-394`）而没有 dropped 行，与 `auto id` 不一致：报出或说明理由。
5. 标签摆放的重叠求和顺序（`label-placement.ts:310,344`）在室外重排时可能差 1 ulp：加夹具或对和排序（理论上的）。
证明：每条一条测试。

<a id="rm0-10"></a>

### RM0.10 · 小件：工具与 schema 的余项（2026-11-15 加，出自 #750、#758、#753 的报告） — `todo` · 未估 · sonnet · 依赖无（线下）

1. `OpenPlan3D` 的 id 映射。
2. ~~`scripts/backlog-archive.mjs` 改写了 10 个标题（缺陷；与 RM0.6 同源，先读那张卡）。~~ 已由 #1055 随 RM0.6 修好（已规范的 `note`/`decision` 标题原样保留）。
3. lint-rules schema 的 `v1` 声明。
4. `Scene3D` 占位 `$id` 与镜像副本。
证明：每条一条测试或生成器的漂移检查。不许：手改生成物。

<a id="rm0-11"></a>

### RM0.11 · 发布链的三处小毛病（2026-11-15 加，出自 1.62.0 的发布与 #766、#776、#777、#778） — `todo` · 未估 · sonnet · 依赖无（线下）

1. 夜间的 `npm audit signatures` 在版本号提交上报 ETARGET（根包的版本还没上 npm），每次发布都开一张 ci-red（#766、#776）：根版本不在 npm 时把这一项记为"预期"，不算红。
2. ~~`check:quick` 在只改 `package-lock.json` 时 biome 报错（它只收到一个被忽略的文件）：没有可检查的文件时跳过 biome。~~ 由 backlog SR.8 做完（#1154，`--no-errors-on-unmatched`）。
3. 兼容检查只对比已发布版本，所以新导出的问题发布后才暴露（#778）：`release-check.md` 第 6 项加一步，在版本号 PR 上用本提交打的 tarball 当"旧"侧再跑一次 `compat-check`（应零发现）。
证明：每条一条测试或一次演示运行。不许：放宽兼容检查的规则或加豁免。

#### 发布 1.61.0 · 约 01-05 · 1 日

线上合并项切一个 minor（发布由所有者决定，发布链含 tag 由代理跑），步骤同 RM0.3。RM1.1b 量的就是它。

<a id="rm1-1b"></a>

### RM1.1b · 首次接触复测（第二次） — `todo` · 1 日 · opus · 依赖 1.61.0 发布、RM1.2a

同 RM1.1a，2027-01-06 → 01-08 在 1.61.0 上量，数字附在 01-09 的 agent-reach 读数里。RM1.2b 没合就只量 RM1.2a 与 RM1.3a 的效果，并在测量表里照实写明。结果记在本计划 `handoff.md` 的测量表。报出数不高于 RM1.1a 时，`README.md` §5 的对应行生效：轨 1 停止加规则，转向对账与"跳过了什么"。

不许：改提示或 brief；把数字叫 benchmark；在 1.61.0 以外的版本上量而不写明。

<a id="rm7-3"></a>

### RM7.3 · 读数的三项自检 — `todo` · 未估（读数日做，不计入线） · sonnet · 依赖 RM1.1a、RM1.1b；读数日 2027-01-09、2027-01-31

agent-reach 读数（01-09，窗口到 01-05）与 RM-D2 读数（01-31，窗口到 01-28）时一并写出三项：
1. Worker 调用的来源分布（若 Analytics Engine 有；没有就写"没有来源拆分"）；
2. 外部仓库清单及链接（RM-D2 信号 1）；
3. RM1.1a 与 RM1.1b 的"N 个缺陷、lint 报出 k 个"。

来源集中在一两个时，写明"读数不能当独立使用的证据"。门槛与后果不改：后果按 RM-D2 与 agent-reach 决策 6 执行。读数本体写在 growth 仓库（另一仓库）；本仓库只在 `handoff.md` 记一行结论与链接。

证明：两次读数的记录里三项都在，每项有链接或"没有数据"的说明。

不许：改门槛；把下载量或安装量写成 traction；把一周的数当窗口的数；跳过一项而不写明。

#### ── 线（9.5 日）──

<a id="crf1"></a>

### CRF1 · 洞口旁的墙段合并（内容见 `../checker-reach/README.md`） — `todo` · 与 RM7.2 合计 6 日 · opus · 依赖无 · **线下首位**

赶得上就进 1.61.0，否则进下一个 minor。CR8 的网格单元切分让洞口旁的墙面碎成多段：合并共线相邻段，且保持转动不变。v1 把它放在 RM1.5a；v2 把它提到 RM7.2 之前，因为它会改变墙段的切分，RM7.2 公开的段要在它之后才稳定。若它改变 `describe().derived_walls`，按分析修正论证并逐图列出，不按绘图修正。

证明：等变预言机（D4 帧）在语料上零差；SVG 与 `describe()` 的字节变化逐图列出并解释。

不许：碰 M.9/PS0.26；为了合并而构建墙体接合。

<a id="rm7-2"></a>

### RM7.2 · `describe --facts walls`（#681） — `todo` · 与 CRF1 合计 6 日 · opus · 依赖 CRF1、冻结期的 `walls-facts.md` · 线下首位（紧接 CRF1）

**设计稿已写（2026-11-11）：** `design/walls-facts.md`，设计稿一项的依赖满足（仍依赖 CRF1）。设计稿的发现：`describe --facts quantities` 的墙是按 `category` 汇总的行，不按 `id`（`src/analyze/quantities.ts:236-256`），所以与 quantities 只能按类别对齐，下面"按墙 `id` 与 … `describe --facts quantities` 对齐"一句按设计稿 §2.4 读。它建议新事实列每面绘出的墙（与 `heights.walls[]` 同集合、同顺序），推导段另带 `spec` 指回 `derived_walls[].name`；只列推导段（本卡原文）是备选。

赶得上就进 1.61.0，否则进下一个 minor。

opt-in 的 `describe --facts walls`（加进 `DESCRIBE_FACTS`，`src/describe.ts`）：输出 `walls from rooms` 推导的墙段。字段按 `_derivedWalls` 的真实形状：`points[]`、`closed`、`between` 或 `ring`（外圈只带 `ring`）、厚度、类别、状态；按墙 `id`（即 piece 名）与 `heights.walls[]`、`describe --facts quantities` 对齐。已有的 `describe().derived_walls[].name` 是 spec 名，一个 spec 对应多个 piece，两者不是一一对应；新事实与默认 `derived_walls` 的关系按设计稿写明。算第 7 轨（RM-D12，所有者 2026-11-11 批准；这样归类会让它不受 RM-D2 收缩的约束）。

- 设计时的读者：`archlang-section` 自己从 `walls_from_rooms` 的厚度重建墙，是可能的读者；此卡是 IFC 下游包的前置。
- **2026-12-10 证据（#1263，RM-D179）：** 仍没有具名读者。#1263 的 MEP 包现在从 `resolvePlan` 取得数据来布管线，issue 未请求墙段事实。沿墙布管线是推测的第二个用途，排期照旧。
- 新事实进 `engineProbeParts`（`test/helpers/byte-identity-payload.ts`），让跨引擎探针读到它。
- 工程量已有 `describe --facts quantities` 与 `arch takeoff`（`src/analyze/quantities.ts`），本卡不重复它们。
- PR 动 `src/` 超过约 500 行就停下，回到主会话重划范围（growth 决策的规模门）。

证明：默认 `describe()` 在语料上一字不变（字节恒等律）；没有 `walls from rooms` 的图，`--facts walls` 输出为空并说明；一条测试断言段的并集与绘出的墙芯一致（从同一份 `_derivedWalls` 派生，不重算）；`arch describe examples/two-bed.arch --facts walls --json` 贴进 PR。

不许：构建墙体接合来回答这个问题（铁律）；改默认 `describe()`；给 Plan JSON 加只出不进的字段；加语法；写任何 IFC 承诺或"IFC-ready"。

<a id="rm4-1"></a>

### RM4.1 · 图纸第一批 — `todo` · 2 日 · opus · 依赖无

U.11（10 m 图上 0–1 m 比例尺 → 按图幅与比例选 2/5/10 m 档）、U.10（图例按墙类别出多个样例）、N.6（宽字形溢出 NOTES）、M.23（大图 PNG 超 2000 px → 按图幅定像素上限）。D.7（一种细线）等所有者裁定，裁定后并入。

证明：digest 差异逐图列出 + drafting 层 lint 的变化（ADR 0032 允许动）；`describe()` 零差；`W_DRAWING_OVERFLOW` 不新增。PNG 只作说明附件。

不许：改标题栏布局（D.7 之前）；改默认主题颜色。

<a id="rm1-2b"></a>

### RM1.2b · 行家规则，有效性与声明 — `doing`（第 2 条已由 #1007 `4b161800` 做完：taste 的 R20 `A_WET_UNSTACKED`，按 RM-D82 计分，加 `keep stacked` 配方；余项 SR.28；第 1、3、4 条未开工） · 9+ 日 · opus · 依赖 RM1.2a、PS7.9、RM1.6a；`[语法]` 第 3、4 条

**本轮边界**　只调整未开工部分。第 2 条保持完成。路径、连通和输入有效性先单独验证，地区条款、偏好排序由外部解释。现行承诺照做，新增阈值、语法和默认警告要带独立缺口与既有授权。不以一种住宅偏好替所有项目决策。

1. **第二疏散口**：与 PS2.16（拟议的 `W_INNER_ROOM`，UK）合并为一张。先建 M.16 的 egress 事实为 opt-in `describe --facts egress`（支配点、门不相交的第二路径），这是该事实的第一个消费者；再加 advisory W，只对 `uses` 为居住且满足读过的条文条件的图。条文只取读过的文本：Approved Document B 第 1 卷（`S-full` 第三方全文副本可接受，写明版本）；读不到则本条 `parked`。`examples/studio.arch` 的内房读法（#683）在这里判。
2. **湿区叠放**：不做默认 W（不叠放是合法的，且语言没有"管道墙"事实）。做两件事：`score --taste` 加一条 `A_*` 建议行（跨 `level` 的湿房间投影不重叠）；`docs/edit-one-room.md` 或 keep 文档加 `keep stacked` 的配方。跨层墙检查只经 `keep stacked`（iron-laws）。
3. `[语法]` **作者自报的场地约束，走 `keep`**（RM-D5）：`keep site setback front 5m side 1.5m rear 3m`、`keep site coverage max 40%`、`keep site far max 1.2`。三个新的 `keep` 度量进 PS4.9 的卡位，默认 advisory 等级（作者可写 `hard`），触发现有 `W_KEEP_VIOLATED`，**不新开 W 码族，不给 `site` 加字段**。`front/side/rear` 按 `site.street` 给地块边分类；coverage 读外壳投影，FAR 读各 `level` 的毛面积（ADR 0027 口径，算不准的层省略并说明）。事实模块 `src/analyze/site-metrics.ts` 与 DS3 共用，谁先做谁建。同 PR 在 `../drawing-set/README.md` 加一条 D 记录：作者声明的 `keep` 不是 D5 说的"指标判限值"，D4 不动。
4. **（v2 加）**`[语法]` **作者写出的窗可开启值**：只收作者值，不按窗种猜（§4 不做）。写成毫米的净宽与净高，或比值，拼写由 `gen:*` 闭集定；不用 `m2`、`area`（T6）。`fixed` 窗写了可开启值要有诊断（E 或 W，在 PR 里论证）。它是逃生窗"通过"与豁免判断的前提（`DEFERRED_PROFILE_NUMBERS` 里的逃生窗数字），拟议的 `W_INNER_ROOM`（PS2.16，今天 `src/` 里没有这个码）报失败不需要它。

证明：§0 规则卡门禁；第 3、4 条另加各自的字节恒等律与 `gen:*`；`keep` 的 hard/soft/advisory 三档各一个夹具；第 4 条：不写可开启值的图字节不变。

不许：写"符合/不符合某规范"；第 3 条做任何求解或建议数值；给 `site` 加辖区名或新字段；第 4 条按窗种给默认值、用 `m2`/`area`、在没有作者值时给出"通过"。

**MF1 · 精确净宽**（卡与状态在 `../math-foundations/cards.md`；在本计划排在这里：3 日 · opus · 依赖 RM1.1a）

排在 RM1.1a 复测之后：它会移动 lint 的宽度结论，冻结期量的检查器不能刚变过。

<a id="rm1-7"></a>

### RM1.7 · 转身空间检查 — `todo` · 未估（报告 A 估 M） · opus · 依赖 MF1、RM1.6a

**本轮边界**　先用外部脚本在净地面扣除障碍，分别测可用区域、缺件与不确定性。给两套假定直径做边界反例。可从公开事实可靠求得则止于样例。必须回核心的缺口只评估通用几何。新增地区规则另议。旧案的读原文、预算和不退化要求保留。

若外部实验证明缺口并另获批准，再评估在无障碍 profile 加转身空间检查。原设想为房间减家具的最大内切圆，对照核过的条文值。复议时先定三件事。
1. 条文读原文：ADA 304.3.1、AD M M4(3)（drawing-set D13；调研包标的 `[V]` 不算数，要自己读）。核实等级进 RM1.6a 的平行表。
2. `accessibility-advisory` 在 `finish` 的 never-worse 比较集里（`STRICTER_PROFILES` 只排除辖区 profile，`src/finish.ts`）：新规则要么让 `finish` 学会它，要么另开一个不进比较集的 profile。在 PR 里写明选哪一种，并列出 `finish` 输出在语料上的变化。
3. 步数记账：几何计算先向步数计量记账（`MAX_EVAL_STEPS`），并给出 `finish` 每个候选多出的成本（engineering-health 06-F3：`finish` 1,500 个房间已用 4.6 s）。

证明：§0 规则卡门禁；`finish` 的 never-worse 律在语料上仍成立；预算是计数不是时间。

不许：用时间做限制；把调研包目录里的数直接写进规则；让 `finish` 的输出在没有论证的情况下移动；写"合规"。

#### 其余（线下，有余量才做）

CR12、RM2.2、CR9（只在 OpenPlan3D 导入有使用迹象或有人来问时做）、RM1.3b、RM1.5a 余下部分、RM2.3、RM4.2、RM3.4、RM5.2、RM1.5b、MF5、MF8、MF10、RM4.4。CRF3 并入 RM1.5a；CRF12 并入 RM2.3。MF6、MF11、CRF7 是执行者空档时做的小件。

**CR9 · CR12**（卡在 `../checker-reach/README.md` §3"第 C 批"）：CR9：OAS 导入 + OpenPlan3D 导出，建在 RM3.1 上；只在 OpenPlan3D 导入有使用迹象或有人来问时做。CR12：conformance 语料 100 例，第一条法则就是 RM3.1 的往返律。

<a id="rm2-2"></a>

### RM2.2 · `arch diff` — `todo` · 2 日 · opus · 依赖 AF14 的编号对照，复用 RM9.46 的面积词表

先修 `diffPlans`：PS0.22（同框内重塑漏报）、PS0.23（位置自动 id 配错）。再加动词 `arch diff <a.arch> <b.arch> [--json]`，输出按房间/门窗/家具分组的"动了什么、没动什么"，与 `impact` 共用词表。进 `manifest.ts`，生成 `docs/cli-reference.md`。

证明：`diff(a,a)` 为空；`diff(a,b)` 与 `impact` 对同一编辑的结论一致（测试）；MCP 不加工具（ADR 0012，先看 CLI 使用）。

**反例（RM-D195）。** 从 `examples/studio.arch` 分别做以下单项改动，保留 PS0.22 的同面积同外框 L 形重塑。用解析后的构件和检查结果核对，不从 SVG 字节推断建筑变化。

| 输入 | 必须能区分的结果 |
|---|---|
| 互换 y = 3000、4400 的两条匿名隔墙声明 | 可报编号对照，不报两墙移动 1400 mm 或两门换墙。另移一堵墙，仍须报真实位移 |
| `d_main` 只换铰侧 | 两个接口均能指出这扇门有改动，不能因宽度与宿主未变而报整图未变。无可靠字段时不猜方向 |
| `d_main` 沿原墙从 x = 3000 改为 2700 mm | 门左移 300 mm，不能只报通行距离。`impact` 另报新增 `W_EXIT_APPROACH_BLOCKED` |
| 同一门 x 改为 3005 mm，保留 50 mm 网格 | 吸附后无位移，`impact` 保留新增 `W_GRID_SNAPPED`。只改墙填充色也不得报几何移动 |

不许：输出里带坐标以外的"建议"；给 diff 配色主题。

- RM1.3b · 可达性盲点第二批 → done (lab)

<a id="rm1-5a"></a>

### RM1.5a · 确定性泄漏第一批（余下部分） — `todo` · 未估（v1 含 CRF1 时估 3 日） · opus · 依赖无

CRF2（房间投票和依赖输入次序）、J16 的 `relocateLabels` 次序、CRF3（`W_FURNITURE_ON_VOID` 消息里的坐标随帧变化，改成相对房间的说法）。CRF1 已移到 RM7.2 之前（见上）。

证明：等变预言机（D4 帧）在语料上零差；打乱输入次序的 digest 零差；SVG 字节变化逐图列出。

不许：碰 M.9/PS0.26。

<a id="rm2-3"></a>

### RM2.3 · 编辑模型补全 — `todo` · 4 日 · opus · 依赖 RM2.2

PS4.6/4.7（impact 键控：重复语句里 `preview --review` 不画环；impact 解析绑定）、PS4.8（组件内 `keep`）、PS4.10（`keep` 过 Plan JSON 与 MCP：Plan JSON 带 `keeps`，MCP `validate` 报 `W_KEEP_VIOLATED`）、CRF12（`impact --lock --json` 的顶层 `ok` 与 `lock.ok` 不一致）。PS4.9、PS4.12 留在 plan-soundness。

**定位验收（PS4.6）。** 同一语句生成两份实例、两层有相似房间、删除旧构件各测一例。诊断只圈定正确楼层的正确实例，删除只查旧版。无法唯一定位时列出范围和原因，不圈错副本。`held` 仅指依赖已变而自身保持的对象，不能替代 AF13 的锁验证。

不许：`solve`（PS6.1 parked）；`keep locked`（B2）。

<a id="rm4-2"></a>

### RM4.2 · 图纸第二批 — `todo` · 8 日 · opus · 依赖 RM4.1、PS7.9；`[语法]` 仅 `schedule fixtures`

U.9（净尺寸：房间面对面尺寸作为 `dims auto rooms` 的可选项）、D.9（楼梯上的厚度标注）、PS2.39（自动尺寸落在房间地面）、J18（PDF 地面平涂；DXF 径向尺寸与带套开洞块）、D.5（DXF hatch 原点/缩放）、U.18（playground PDF 改矢量：**只允许浏览器内懒加载的矢量后端**；不许 Worker 端生成，那会上传每张图，违反 CR-D4/CR-D6 与托管法则）、`[语法]` `schedule fixtures`（按房间列家具/洁具家族、数量与作者给的 `label`，派生自 `describe().furniture`，与 `schedule rooms` 同格式；不含灯具；这是 U.4 的 label 在图纸上的唯一出口，RM-D6）。可拆成两张 PR。

不许：给 `schedule` 加手填列；改标题栏（D.7 之前）；playground Worker 加路径。

<a id="rm3-4"></a>

### RM3.4 · 英尺英寸显示 — `dropped`（按 RM-D196 合入 RM9.8b，沿用其标注与格式化验收）

<a id="rm5-2"></a>

### RM5.2 · CLI 日常 — `todo` · 3 日 · sonnet · 依赖 RM5.1

U.15 `arch doctor`（Node 版本、可选依赖、字体、`arch` 别名 bin 的 U.19）、U.16 第二套起手模板（`arch new --template remodel`，与 CRF11 的起手同源）、U.8 `compile --json=brief` 可选瘦身（**不改默认**：`compile --json` 的形状是代理契约，ADR 0015）。VA.4 `--theme` 已于 2026-11-11 移到 RM8.4（第 8 轨，阶段 D），本卡不再做。同 PR 在 `docs/cli-reference.md` 顶部加一段"动词边界"（`validate` 对 `lint`、`describe` 对 `takeoff`），把 28 个动词按阶段分组列出；不设动词数上限。MCP 工具分组在阶段 F。

不许：改任何现有动词的默认输出。

<a id="rm1-5b"></a>

### RM1.5b · 确定性泄漏第二批 — `todo` · 2 日 · opus · 依赖无（M.9 已由 RM-D135 裁定：向远离零舍入，由本卡实施）

M.9/PS0.26（吸附舍入半值远离零，镜像等变）、E.11（浮点平移改事实）、PS0.27（`1e30` 词法为一个 token；它是词法形式，带字节恒等律）。

证明：等变预言机加平移轨道。会动输出，PR 列全。

<a id="rm4-4"></a>

### RM4.4 · Daniel 明说未做的项 — `todo` · 未估 · opus · 依赖无（触发见下）

**本轮边界**　保留原触发。先对照旧号与主线，已支持的不重复做。尺寸、遮挡、计数和丢失可独立复现就分诊，浴室家具组合、风格或作者简写先试外部方案，不能整包升入语言。

bobsch-io 在 #362–#370、#405 里明说未做的项（排序依据就是这些 issue 里已有的文字），可拆成多张 PR：
- #364：`place` 组件内的房间不被 `finish` 装家具；
- #367：小房间里的长房名没有引线，也不在词内断行；
- #369：窗扇开启弧；`takeoff` 按窗类型计；
- #362：`shape quarter-turn` 一类的楼梯简写；
- #405 余下的：`fence`、`outdoor` 高度；洞口宽高标注；玻璃栏杆；天窗（见 RM9.146）；`finish` 同时给浴缸和淋浴。

本卡默认在波次 2′ 线下。提到当期线上的触发只有两个：他的下一批 issue 到来，或所有者说一句（`README.md` §5）。不向他提问，也不按他的答复排期：growth `AGENTS.md` 第 44 行的 Daniel 规则（"The founder holds the follow-up question; do not post it or plan on its answer."）。加语法的项标 `[语法]` 并依赖 PS7.9；绘图项不得移动语料的 `describe()`/`lint()`。

证明：每项一个最小夹具；绘图项列 SVG 字节变化，`describe()`/`lint()` 零差；语法项带字节恒等律。

不许：为本卡向 bobsch-io 提问或等他的答复（Daniel 规则）；`paper auto`（ADR 0024 已拒）；为一项而改变不用它的图的输出；`finish` 被说成 "designs"、"arranges"。

#### 第 8 轨（视觉）· 阶段 E

视觉车道 RM8.7 → RM8.8 → RM8.9，合计 13 日（`README.md` §3 阶段 E）。要进 1.61.0 的，在约 01-05 的切点前合并。

**词表卡的 spec 成本**（RM8.7、RM8.9 共用，2026-11-11 对 `scripts/gen-llm-spec.ts` 核过）：`spec.llm.md` 今天 29,856 UTF-16 单位，`test/llm-spec-drift.test.ts` 要求 `< 30_000`，余量 143。`room` 行用 `FLOOR_MATERIALS.join("|")` 列出地面词，`outdoor` 行用 `OUTDOOR_KINDS.join("|")` 列出地面种类，所以每个新词花"词长 + 1"。家族词只有一条路进 spec：`furniture` 行的 `SIZE_OPTIONAL_FIXTURES`（`CANONICAL_FIXTURES` 中有目录占地的，用 `/` 连接），所以**只有带目录占地的 canonical 家族**花"词长 + 1"，别名和没有占地的家族花 0。RM8.7 按暂定名的六个词花 39 单位；RM8.9 的十二个家族若都带占地，按平均词长约 9–10 计约 120 单位。两张合起来超过余量，所以 PS7.9 的目标要先算进它们。

- RM8.7 · 地面材质 → done (lab)
- RM8.8 · 接触阴影与环境遮蔽 → done (lab)
  - 2026-12-02 业主要求去掉：接触阴影在 3D 预览里是家具下与墙脚一圈的硬边方框，整项删除（PR `fix/3d-remove-contact-shadows`，不留开关），地面保留。
- RM8.9 · 新家族首批 → done (lab)

#### 第 8 轨（视觉）· 阶段 G：家具细部与明暗（RM-D94，2026-11-27 加；同日按 #1034 的评审改写）

所有者 2026-11-27 批准（`rulings.md` §6.40）：把最常见的家具做得更精致，并调整材质与光照。建模思路借鉴 sand3d（Apache-2.0，Python 加 Blender `bpy`）的 `programs/tufted_chair.py`：截面是超椭圆；坐垫由逐层内收的截面放样而成（`upholstered_seat` 的 `crown` 表）；腿有收分。只借思路，不逐行移植代码，不加依赖，也不引入任何第三方模型。ADR 0030 决定 9 的 CC0 资源包现在不做。

**本阶段已完成。** [RM-D330](rulings.md#rm-d330) 的四张 3D 卡已按顺序合入主干，放样工具 #1886、起居与卧室 #1916、厨卫 #1936、材质与明暗 #1943。两轮细部修正也已合入，见 [RM9.316](#rm9-316)（#1958）和 [RM9.320](#rm9-320)（#1975）。

按 [RM-D370](rulings.md#rm-d370) 暂缓[放样工具余项](#rm9-301)与[明暗、家具余项](#rm9-323)。台面多件交接、取整和接缝测试留在 [RM9.331](#rm9-331) 第四、五、七项。2D 进度和候选图见 [RM9.299](#rm9-299)。

以下保留原验收要求。每张卡依赖前一张，一张卡一个 PR。3D 代码限于 `packages/archlang-3d`，包外只更新站点生成资产及 `PREVIEW_LIMITS` 如有变动时的公开说明。站点资源、视频和关键帧由本地补跑。同一家族的 2D 和 3D 改动分开做，避免重复更新目录小图。

**RM8.12…RM8.14 共用的门槛**（RM8.11 不移动任何钉子，见它自己的律）
- 不改的：占地贴合、四分之一转、整数 µm、每个壳体封闭（V-GEO-02）。对称跟核心走（`T0_HANDED`、`handedAt`），只由一个细节决定方向的家族不画那个细节。高度不改。
- 账本：沿用现在的做法（`t0-kit.ts` 里 `T0Family` 的注释）。高度、挂高、材质与 `defaults` 进账本，部件尺寸不进账本。新增的 `defaults` 项照这个规则进账本。
- 钉子：laneway 的 Mesh3D 与 GLB SHA-256 按 V-D5 带理由移动，提交与测试注释都写理由。关键帧按 CI 打印的哈希重钉（`.claude/rules/archlang-3d.md` § Traps）。资产用 `npm run gen:3d-assets -- --videos` 重生成。
- 代价，用确定的计数，不计时：现有的 `3D package frame-budget pass` 只比较同一棵树上阴影开与关，没有拿分支和 `main` 比（`packages/archlang-3d/e2e/frame-budget.e2e.ts` 头注释），所以不拿它作门。RM8.11 加一条纯单测（它自己的证明里也列了这一条）：数出 laneway 与 two-storey 的 Mesh3D 三角形总数，上限是一个固定的数，三张卡合起来用，不随每张卡的 `main` 重算。2026-11-27 的读数是 laneway 7,992、two-storey 7,668，上限取 1.25 倍，即 9,990 与 9,585。这两张图里没有 `desk`、`bench`、`armchair`、`loveseat`、`sofa_l`、`bathtub`、`dishwasher`，所以同一条单测另外为每个改到的家族数一件的三角形数，上限取 RM8.11 合并时读数的 2 倍。尺寸固定写在测试里。有目录占地的用目录占地；`sofa`、`armchair`、`chair`、`table`、`desk`、`bench` 没有目录占地（`src/fixtures-catalog.ts` 里这几行没有 `footprint`），用下面的尺寸。部分读数已在 2026-11-27 量过（#1035 的评审）：

| 家族 | 尺寸（宽 × 深，mm） | 2026-11-27 的三角形数 |
|---|---|---|
| `bed` | 1500 × 2000（目录） | 640 |
| `wardrobe` | 1800 × 600（目录） | 344 |
| `loveseat` | 1500 × 850（目录） | 472 |
| `sofa_l` | 2600 × 1600（目录） | 820 |
| `wc` | 400 × 700（目录） | 588 |
| `bathtub` | 1700 × 700（目录） | 536 |
| `dishwasher` | 600 × 600（目录） | 184 |
| `sofa` | 2000 × 900 | RM8.11 量 |
| `armchair` | 900 × 850 | RM8.11 量 |
| `chair` | 450 × 500 | RM8.11 量 |
| `table` | 1600 × 900 | RM8.11 量 |
| `desk` | 1400 × 700 | RM8.11 量 |
| `bench` | 1200 × 400 | RM8.11 量 |
| 其余改到的家族 | 目录占地 | RM8.11 量 |

卡改回 `todo` 时，若 laneway 或 two-storey 的源文件在此之后改过，先在 RM8.11 里重读这两个总数，再按 1.25 倍定上限，并在 PR 里写明。每张卡在 PR 里列出前后对比和 laneway 的 GLB 文件大小。
- PR 里放同一视角的前后关键帧对照图。

<a id="rm8-11"></a>

### RM8.11 · T0 部件工具：放样的补全与超椭圆截面（借鉴 sand3d 的思路） — `done`（#1886，余项 RM9.301） · 2 日（主会话估） · opus · 依赖无

今天已有的（不要再造第二套）：`Part.loft` 可以放样 `round`、`radius` 或方框截面（`t0.ts` 的 `loftShell`，`t0-kit.ts` 里 `Part.loft` 的注释）。凉亭顶已用方框截面做出收分放样（`t0-outdoor.ts` 的 `GAZEBO_ROOF`）。放样表每行是"高度比例、尺寸比例"。

缺的：
1. 每一圈只有一个比例，宽与深同比缩放（`loftShell` 的 `rings`）。所以做不出 sand3d `crown` 那样两侧与前后内收不同、并向后偏移的隆起。
2. `radius` 不随圈缩放，原样传给每一圈。
3. 最底一圈总是重复表里第一行的比例。所以两行的表不是一个从底到顶的直线收分（凉亭顶靠"底部一行比例为 1"绕开）。
4. `profile` 不能放样（`partShell` 遇到 `profile` 加 `loft` 会抛错）。没有超椭圆截面。
5. 放样只做竖直、不带孔的部件：横向部件（`axis`）或带孔的部件加 `loft` 都会抛错（`partShell` 开头两行）。坐垫、靠垫、被子今天大多是横向部件（例外：`sofa_l` 转角处的座垫是竖直的）。

做：
- 放样表的每行可分别给宽、深的比例，并给宽、深两个方向的偏移。旧的两元组写法照旧有效，结果逐字节不变。偏移后的每一圈必须仍在部件的盒子之内：占地裁剪只认盒子（`t0LocalParts`），越出就抛错。
- `radius` 按每圈的比例缩放。今天没有带 `radius` 的放样部件（凉亭顶是方框，豆袋、树冠、灌木、竹冠都是 `round`），所以直接改，不分新旧写法，也不动字节。
- 可选择直线收分：只给顶面比例，底面取部件自己的截面。用于腿。
- 超椭圆截面：`SectionShape` 加方度。点从预计算的定点表来，像 `C16`/`S16` 那样，运行时不算 `Math.pow` 或三角函数。点落在 1/64 的格上，镜像后与对侧的点重合。三处都能用：竖直部件、横向部件的截面（坐垫的鼓起就是这样做的，不靠放样），以及孔（`holes` 的截面）。超椭圆可以放样。
- `profile` 的放样不做，第 4 条缺口照旧。
- 阶段 G 的三角形计数单测（见上面的共用门槛）在本卡里加，并钉住 2026-11-27 的读数。
- `t0-kit.ts` 头注释写明思路的出处（sand3d `programs/tufted_chair.py`，Apache-2.0）。

证明：每种新写法一条单测：封闭壳、关于宽度镜像对称、整数 µm、恰好贴合占地；偏移越出盒子时抛错。旧写法的所有放样部件（凉亭顶、豆袋、树冠、灌木的土丘与叶团、竹冠）逐字节不变。本卡不改任何家族，所以每张示例的 Mesh3D 逐字节不变，laneway 的钉子不动（本卡的律）。三角形计数单测绿。`t0.test.ts` 绿。

不许：逐行移植 sand3d 的代码（许可门 `licences.json` 只管装进来的 npm 包，记不了移植的代码；RM-D94 是"只借思路"）；在运行时算三角函数或幂；做任意角度旋转；改任何家族的外形；加运行时依赖；在 `Part.loft` 之外另造一套放样；让放样接受横向或带孔的部件（要那样的形状，就把部件拆开）。

<a id="rm8-12"></a>

### RM8.12 · 起居、卧室家具细部 — `done`（#1916，余项 RM9.316） · 3 日（主会话估） · opus · 依赖 RM8.11

挑选依据：`examples/**/*.arch` 里 `furniture` 行的家族词，`id=` 写在前面的也算，别名分开计（2026-11-27 统计）：`table` 33、`bed` 31、`chair` 29、`desk` 28、`sofa` 21、`bench` 21、`wardrobe` 18。

今天已有、本卡不做的：床头板顶边已是圆的（`t0.ts` 的 `bed`）。衣柜的门缝 4 mm 与退进的踢脚已有（`wardrobe`）。床头柜的抽屉缝和居中拉手已有，所以床头柜不在本卡里。

两种做法（RM8.11）：横向部件（坐垫、靠垫、被子、枕头，`axis`）的鼓起用超椭圆截面做；竖直、不带孔的部件（床垫、椅垫、桌面、腿）用放样做隆起、倒角或收分。

做（具体尺寸在 PR 里定）：
- 共用的 `upholstered`（`t0-kit.ts`），用的家族有 `sofa`、`armchair`、`loveseat`，三个一起改：座垫改为超椭圆截面，读作鼓起；扶手改为超椭圆截面；木腿收分。靠垫已有后仰的轮廓（`profile: BACK_CUSHION`），保留不改。
- `sofa_l`（`t0-living.ts`）的部件是自己建的，不走 `upholstered`。它两段上的横向座垫（沿 `x` 和沿 `z` 的）同样改为超椭圆截面；转角处的座垫是竖直、不带孔的部件，用放样做隆起，高度与鼓起程度和两侧一致。这样它和 `sofa` 摆在一起时不会一个平、一个鼓。靠垫同样保留 `BACK_CUSHION`。
- `bed`：床垫用放样做顶面隆起；被子与枕头改为超椭圆截面。
- `chair`：腿收分；椅垫用放样做隆起。
- `table`（`dining_table` 是它的别名）：腿收分；桌面边缘一道倒角，用两圈放样。
- `desk`：它立在两块侧板和一块挡板上，没有腿可收分。只做桌面边缘的倒角。
- `bench`：座板边缘一道倒角。侧板不改：它的上沿压在座板下面，看不见。
- `wardrobe`：顶部加一道线脚。

证明：上面的共用门槛；每个改到的家族一个最小夹具。夹具断言的是性质，不只是"部件存在"：例如隆起的部件顶圈比底圈窄、收分的腿顶面比底面小、超椭圆截面的点数与方度对得上；全部贴合占地。PR 列出改到的家族名单，名单与本卡一致（含 `armchair`、`loveseat`、`sofa_l`）。

不许：改高度；新增手性；用位图纹理或 UV；改名单之外的家族。

<a id="rm8-13"></a>

### RM8.13 · 厨卫家具细部 — `done`（#1936，余项 RM9.320） · 3 日（主会话估） · opus · 依赖 RM8.12

挑选依据同上：`wc` 49、`basin` 47、`counter` 40、`stove` 22、`kitchen_sink` 22、`fridge` 21、`shower` 18、`bathtub` 7。

今天已有、本卡不做的：`cabinet()`（`t0-kit.ts`）的柜门缝 4 mm 和退进的踢脚已有。洗手盆的柜门缝与台面圆角已有。冰箱两扇门的 12 mm 缝和圆把手已有，所以冰箱不在本卡里。

放样只做竖直、不带孔的部件（RM8.11），所以带孔的台面、浴缸壁、托盘不做放样：要倒角的，把不带孔的一条拆成单独的部件再放样；只要平面圆角的，用截面形状（`radius` 或超椭圆）。孔碰到外轮廓时，`prism` 建不出来，`partShell` 会退回不带孔的实体，只记一个丢掉的孔数（`extrude.ts` 的 `holesApart`、`t0.ts` 的 `partShell`），所以每个夹具都断言丢掉的孔数为 0。

做：
- `wc`：碗身（竖直的 `round` 部件，0…300 mm）由圆柱改为收分放样，上大下小；水箱改为超椭圆截面。
- `basin`：看得见的是台面上的盆口（台面部件的 `hole`）。盆口与下面的盆体一起改为同一个超椭圆，盆体在每个方向都比盆口大 10 mm（今天的差值），从上面看不露出柜体。
- `bathtub`：外壁的两个部件改为超椭圆截面（平面形状，可以带孔）。上沿不做圆角：它带着浴缸的孔，放样做不了。
- 共用的 `cabinet()`，用的家族有 `counter`、`kitchen_sink`、`stove` 和 `dishwasher`，四个一起改：台面前沿拆出一条不带孔的部件，用两圈放样做倒角。这一条的深度小于 60 mm：`kitchen_sink` 只保证水槽孔前面留 60 mm 的石材（`t0.ts` 的 `kitchen_sink`）。台面其余部分（水槽孔在这里）不变。拆开后台面成了两个同材质的网格，查看器按网格描边（`mount.ts` 的 `EdgesGeometry(geo, 30)`），可能在接缝处出一条线；PR 的前后对照图要看这一处。
- `shower`：托盘外沿在平面上改为圆角（`radius`），托盘的孔不变。

证明：上面的共用门槛；每个改到的家族一个最小夹具，断言的是性质（如碗身顶圈大于底圈、盆体在每个方向都比盆口大）。PR 列出改到的家族名单（含 `dishwasher`）。

不许：加偏离中线的龙头、插头等决定方向的细节（今天居中的龙头保持不动）；改高度；改名单之外的家族。

<a id="rm8-14"></a>

### RM8.14 · 材质与明暗（RM-D94） — `done`（#1943，余项 RM9.323） · 3 日（主会话估） · opus · 依赖 RM8.13

在 #1943 之前，查看器的实体网格用 `MeshLambertMaterial` 加 `flatShading: true`（`src/replay/mount.ts`），所以圆的、放样的部件看起来是一圈棱面。接触阴影层是 `MeshBasicMaterial`。灯是三盏：半球光、主光、补光（`mount.ts` 里模块私有的 `LIGHT`），加 `NeutralToneMapping`。颜色的来源：
- `materials.ts` 的表：`PALETTE`（材质槽）、`KIND_PALETTE`（墙、楼板等种类）、`FINISH_PALETTE`（楼面饰面）、`SITE_PALETTE`、`FENCE_PALETTE`、`GROUND_SPLITS`（六种室外地面），GLB 与查看器都读。另有只给查看器的 `GROUND_PLANE`（背景地面）与 `WALL_CAP_SRGB`（墙顶；GLB 不画墙顶）。
- 草坪、铺地、水面、露台、阳台等其余室外地面：取核心 `DEFAULT_THEME` 的色调，按 `GROUND_WASH`（`materials.ts`，一个记账的默认值）淡化（`mesh/outdoor.ts` 的 `groundColour`、`outdoorColour`）。`test/finish.test.ts` 钉住 `FINISH_PALETTE.paving` 必须等于 `groundColour("paving")`，所以这两个只能一起动。不碰 `src/`，所以这些地面能动的只有 `GROUND_WASH` 和新增的 `GROUND_SPLITS` 行。
- 查看器自己的字面量：`mount.ts` 里两种主题的背景色与描边色，以及暗主题的墙顶色。
- 暗主题：种类的暗色是 `mount.ts` 里写死的字面量；材质槽、饰面与室外的暗色由 `materials.ts` 的 `slotColour`、`finishColour`、`siteColour` 从亮色按比例混出来；`GROUND_PLANE.dark` 是字面量。GLB 今天只写 `POSITION`（`glb/write.ts`）。

做：
- 平滑法线：圆的、放样的、超椭圆的部件按折痕角算法线，平面仍然平直。
  - 法线按角点（每个三角形的每个顶点）给出，只存在 GLB 写出器与查看器里。`Shell` 的顶点仍然共用，V-GEO-02 按顶点编号判断封闭（`src/check/verify.ts` 的 `openEdges`），所以不受影响。
  - 由本包计算，不用 three.js 的 `computeVertexNormals`。只用加减乘除与 `Math.sqrt`（IEEE 754 要求这几种运算正确舍入，所以各引擎结果相同），再落到定点格上。GLB 写 `NORMAL` 属性，查看器读同一份。GLB 的钉子在所有环境下是同一个哈希（`test/pins.ts`），所以这一条是硬要求。
  - 格要足够细，使单位长度的误差在 glTF-Validator 的容差之内：V-GLTF-01 要求零错误、零警告（`verify.ts`）。PR 写明容差的出处和实测的最大误差。
- 调色：复核上面所有的表，让木与布、陶瓷与金属、墙与楼面、楼面与室外地面、室外地面与围栏在默认光下分得开。不另设第二份表。改亮色会经混色带动暗主题；PR 同时列出暗主题前后的颜色，`mount.ts` 里种类的暗色字面量按需一起调。
- 光照：先把 `LIGHT` 移到一个不依赖 three.js 与 DOM 的纯模块里，`mount.ts` 改为从那里读；然后调三盏灯的方向与强度。不加灯，不用实时阴影图。
- 对比的律，两条，都是纯函数，按 Lambert 模型与 `LIGHT` 计算。比值取色调映射之前的线性值；PR 另报经 `NeutralToneMapping` 之后的值，因为浅色在屏幕上会被压缩：
  1. 同一材质的朝上面、主光侧面、背光侧面之间的亮度比，钉下限。这一条会随灯的改动而变，体块的明暗层次靠它守。
  2. 常相邻的几对材质（上面调色一条列出的各对）在同一朝向的面上的亮度比，钉下限。同一朝向的两个面受到的光照相同，所以这一条测的其实是颜色表。
- 公开的那句话：如果 `PREVIEW_LIMITS` 的措辞需要改，同一个 PR 改所有的面（RM8.8 卡列的测试与文件）。新句子仍用"3D preview"。

证明：上面的共用门槛；两条对比律绿；GLB 钉子在 CI 的各环境下一致。

不许（RM-D21、RM-D23、RM-D94）：换 PBR 着色（`MeshStandardMaterial`）、位图纹理、HDR 天空或昼夜、照片级、实时阴影图、让任何物体发光（MF-D2）。换 PBR 着色要所有者另行裁定，本卡不做。

---

## 阶段 F · 批次 D（2027-01-10 起）：按证据重排

（RM-D27 之后 2027-01-10 是参考日期：本阶段的卡依赖满足就开工，不等这一天。）

- RM6.1 · 剖面所需的两个事实 → done (lab)

<a id="rm6-1c"></a>

### RM6.1c · `skills/archlang/SKILL.md:323` 仍写 "sliding-family-only"（2026-11-12 加，出自 #714） — `todo` · 未估 · sonnet · 依赖无（线下）

#714 把 spec 的门行改成按种类的派生表（`DOOR_KIND_CLAUSES`）；`skills/archlang/SKILL.md` 第 323 行仍写 "`slide`/`open` are sliding-family-only"，而 barn 与 bifold 也接受它们。内容：照 `DOOR_KIND_CLAUSES` 改这句（用 `gen:*` 的真源，不手抄），生成的副本由生成器重生成。不许：手改生成副本。

<a id="rm6-1b"></a>

### RM6.1b · 3D 读 `slab` — `done` · 未估 · opus · 依赖无（线下）

现象：RM6.1 的 `slab` 只进 `describe().heights`，`archlang-3d` 的楼板仍按旧厚度。内容：`packages/archlang-3d` 读 `level` 的 `slab`，楼板厚度取作者值，没写时不变。证明：用了 `slab` 的图 3D 楼板厚度随之变；没写的图 Mesh3D 与 GLB 逐字节不变。不许：让核心依赖 3D；给没写的图猜板厚。

**完成：** #1759，train #1766；适配器只在 `levelBlocks` 显示 slab 时读公开 `describe().heights.slab`，未加核心字段（设计稿 §3.3 已注明）。**评审余项：** 楼板被截到下层标高时，下层地面饰面、家具、楼梯埋在板内；被截为 0 高的构件以 `shell-degenerate-or-touching-hole` 入账，原因误导；`describe()` 只为读一个数跑完整摘要，下次核心发版时考虑公开字段；`validate.ts` 里 `treadCount` 的文档注释错位。

<a id="rm6-1d"></a>

### RM6.1d · RM6.1 的评审余项（2026-11-12 加，出自 #721） — `todo` · 未估 · opus · 依赖无（线下）

六件小事，可拆：
1. `clear` 大于层高、`slab` 不小于层高，现在都不报诊断。内容：设计一条 W，并量编译器路径字节（#721 后为 393,692 B / 401,000 B）。不许：不量字节就加。
2. `import … as` 会静默丢掉模块里的 `section`。内容：报一条警告。
3. 编辑器高亮器把 section、slab、look 在 id 位置上着了关键字色（`sheet` 已处理过）。内容：照 `sheet` 的做法修。
4. OpenPlan3D 的 `UNRESERVED_KEYWORDS` 过滤没有测试。内容：补测试。
5. `levelPlanFor` 的缓存键不含注册表（只因每注册表一份解析备忘才安全）。内容：键里加上注册表，或在注释与测试里钉住这一前提。
6. `droppedFromStorey` 用 `BUILTIN_REGISTRY` 做 `nameOf`，没用平面自己的注册表或 `KIND_FACETS`。内容：改用后者。（已由 AF28 做：用平面自己的注册表。）
证明：每件各一条测试；字节恒等律不变。不许：顺手改别的。

<a id="rm3-3"></a>

### RM3.3 · mask 导入 — `parked`（社区优先，原估算不排期） · 3 日 · opus · **触发：第二个独立来源带样本**

**复议条件**　分割、图像推断、特定 mask 适配归外部。保留第二个独立来源带样本的触发，先用已有导入路径比较丢失的房间、洞口、单位和人工修复。复现共同缺口才评估通用读入事实。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

`docs/import.md` 已提到一个把分割 mask 变成 Plan JSON 的实验工具；`docs/from-an-image.md` 已是 CR7 ① 的工作流页。本卡把实验工具推进为 `archlang import --from mask`，输出可 lint 的 `.arch`，丢弃物进 `W_IMPORT_DROPPED`（与 OpenPlan3D 导入同路）。工作流页只加一段"有 mask 时"。

不许：在核心里读像素；任何视觉模型依赖；重写 `from-an-image.md`。

</details>

<a id="rm7-1"></a>

### RM7.1 · 无障碍与性能 — `todo` · 4 日 · opus · 依赖无

A.6/A.7（CLI `--accessible --annotate` 与 MCP 对应参数）、A.1（`dims auto` 文本的朗读）、A.3（朗读标题不引 id）、PG.1（playground 房间键盘可达）、PG.2（按形状而非 bbox 命中，"shape, never bbox"）、PG.3（事实行不抖动布局）、4.1（拼接 3× 性能，字节零动）。

证明：axe 零新增；4.1 的 bench 在 CI 上跑，本地不跑。

#### 阶段 F 的其余候选（不排序）

波次 2′ 线下没做完的卡；剖面本体（DS12 → DS13，在 `archlang-3d`）与 MF17–MF19；MF12、MF14、MF15（等 MF-D3(b)）；NZ/AU advisory profile（带 RM1.6 的出处）；`lint --brief`；FLOORA 导入；Cron 巡检；Workers AI 读图探针设计；#344；DS3–DS9；CRF4、CRF6、CRF8；IFC 下游包（只在触发后）；MCP 工具分组（工具数到二十个以上再议，今天 11 个）。

第 8 轨的候选（不排序）：3D 坡屋顶（backlog 3D.4，先写设计）；窗帘与吊灯、吊扇等挂顶物（MF14、MF15，等 MF-D3(b)）；新家族第二批；家具转到斜墙（backlog 5.6）；预览图的 CJK 字体（CRF9，仍 parked，见下表）；实时查看器的抗锯齿（MP7 之后）。

---

## 第 9 轨 · CI 吞吐（RM-D37，2026-11-14 加；出处与重开条件见 `archlang-lab/plans/ci-throughput-research.md` §10）

不挡也不被任何产品卡挡。**不是第三个执行者：** TP 卡在核心车道两张卡之间占用核心执行者的位置（RM-D22 的两个执行者不变），一次一张。TP1、TP2 是 high 层级（脚本与工作流），评审后由协调者判断合并。

- TP1 · `npm run sync:main`：同步 `main` 时机械地解掉记录与生成物冲突 → done (lab)

<a id="tp1b"></a>

### TP1b · `sync:main` 的余项（2026-11-14 加，出自 #754 的评审） — `todo` · 未估 · sonnet · 依赖无（线下）

(a) 重点清单的 import 关联看不到被删除或改名的模块（`scripts/nearest-tests.mjs` 只解析存在的文件）：main 删了 PR 引用的模块，或反过来，要列出来（CI 的 typecheck 会挡住，所以是线下）。(b) `test/sync-main.test.ts` 在 Windows 上约 22 s（每例 30 s 超时）；若 `Windows tests` 的某一片因它变成长杆，把集成用例并成更少的仓库。

- TP2 · Playground E2E 拆三个 job；Node 18、Node 20、Windows 在 `main` 上各分三片 → done (lab)
- TP6 · `test/sequencer.ts` 给记录为 0 秒的文件一个最小成本（2026-11-14 加，出自 #755） → done (lab)

<a id="tp3"></a>

### TP3 · E2E flaky 记账 — `todo` · 0.5 日 · sonnet · 依赖 TP2（线下）

`scripts/playwright-flaky.mjs` 的结果在每次 E2E 运行上传为产物；夜间汇总近 14 天，一个用例在 14 天里重试才过 ≥3 次就开 issue（标签 `flaky`），附运行链接。证明：用一个重试才过的 JSON 夹具测汇总逻辑。不许：用重试或调大超时把它压掉。

<a id="tp4"></a>

### TP4 · `main` 因合并而红时自动开回滚 PR — `dropped`（RM-D137 撤销：分支保护 RM-D116 与列车已挡住红 `main`） · 1 日 · opus · 依赖所有者建一个 GitHub App 或细粒度令牌（`GITHUB_TOKEN` 开的 PR 不触发 CI）（线下）

只数**合并造成的事故**：重跑能过的、或红在安装步骤（如 apt 的 "Install Chromium system deps"）的不算。基线：2026-11-10 → 11-14 一起（#703 带进 Node 18 上的 `toReversed`，#701、#706 的推送也红在它上面，#705 报警、#708 修复）；同期 11-11 红在 apt 安装步骤上约 7 小时的那次不算。触发（`archlang-lab/plans/ci-throughput-research.md` §10）：连续两周每周超过两起，或一起事故让 `main` 红超过 2 小时。触发前不做；自动回滚只对"上一次绿到这次红之间只有一个合并"的情形。

<a id="tr1"></a>

### TR1 · 列车脚本加固（2026-11-15 加） — `todo` · 未估 · sonnet · 依赖无（线下）

`scripts/merge-train.mjs`：(a) 对幂等的读操作有界重试 `gh` 的瞬时错误（HTTP 5xx、超时）——`--land --wait` 曾因一次 502 退出，重跑即过；(b) 更安静的 `--wait`（现在每 30 s 打印所有未完成的检查）；(c) 撤回一个钉的办法（固定首行如 `withdrawn <sha>`，最新的算数）；(d) 在 Linux/macOS 上，工作树状态检查在 `node_modules` 链接被解除之前跑；(e) 一个 run 的 `pull_requests` 为空数组被读成"还没有 run"；(f) 仅低层级豁免是按成员分层，不是按列车自己的 diff；(g) "已评论"标记是纯前缀匹配；(h) `--sync`（把动过的 `main` 合进已有列车）对"放弃再重建"。不许：放宽 `--land` 的任何一项拒绝条件。

<a id="tr2"></a>

### TR2 · 证明加固（2026-11-15 加） — `todo` · 未估 · sonnet · 依赖无（线下）

(a) `commits/{sha}/pulls` 滞后时，按头分支查找兜底；(b) 守卫测试用子串匹配步骤的 `if`：改为精确白名单，并要求每个非聚合 job 要么是标记 job、要么没有步骤 `if`；(c) 已证明的 push 不会重填 `main` 作用域的 Playwright 缓存——由夜间任务预热；(d) `scripts/release-guard.sh` 只查 10 个必需名里的 7 个（缺 `3D package (check:3d)`）。不许：让证明在存疑时通过（保持 fail-open 即"存疑就全跑"）。

- TR3 · 记录类合并在 `main` 上的判定（2026-11-15 加） → done (#1329)：记录类 push 略去平台腿，Node 22 一腿整条照跑（RM-D164）；条件 (d) 只对直接的 `before` 成立（见 TR26）

<a id="tr4"></a>

### TR4 · 守卫（2026-11-15 加） — `todo` · 未估 · sonnet · 依赖无（线下）

(a) 钩子漏掉 `npm --prefix … run e2e`、`npm run -w <ws> e2e`、`npm -ws run e2e`、`npx tsx …/scripts/e2e.ts`；(b) `test/e2e-shards.test.ts` 抓不到参数写错：每个 job 加一次 `--list` 计数检查，与不分片的 `--list` 对账；(c) 它的子串检查应把过滤器当正则。

<a id="tr5"></a>

### TR5 · 40 个 job 的上限（2026-11-15 加） — `parked`（RM-D137：继续等触发；一个选项都没选） · 未估 · opus · 依赖触发（线下）

选项：每次运行的 job 更少（合并很小的 job）；Windows 分 7 片（峰值 40）；把仅 `main` 的一条腿移出列车（削弱门禁：需所有者裁定）。触发：列车运行上 job 排队时间的中位数超过 1 分钟。

- TR6 · 复测（2026-11-15 加，取代 TP5） → done (lab)
- TR7 · finish 拆分之后的文字（2026-11-15 加） → done (lab)

<a id="tr8"></a>

### TR8 · 本地门禁的残余（2026-11-15 加，出自 #795 的最后一轮评审） — `todo` · 未估 · sonnet · 依赖无（线下）

`docs/agents/commands.md` 里过时的算出来的数（19 个扫描器、7.5 秒）与 `scripts/check-quick.mjs` 头注释的笔误已由 #806 改好（已在 `origin/main` 上核对）。仍开着：

(a) 源码树扫描器的判定：数任何带引号的 `"src"`（误判 `dataset` 4.3 s、`docs-page-meta`、`docs-sync-list`），不跟随辅助函数（漏掉 `test/sync-main.test.ts`），没有 `packages/` 根（漏掉 `test/workspace-seams.test.ts`）；(b) `test/gate-select.test.ts:80` 拼出一个字符串，被 import 图的正则读成对 `src/index.js` 的 import（使 `module-map.md` 与 `test/INDEX.md` 的 importer 数各多 1）；(c) 额外文件总数加一个 25 的上限；(d) 在空闲的机器上做一次成对计时：同一个一行的 `src/` 改动，分别用 #795 之前与之后的 `origin/main` 的门禁（现有只有负载下的 136、319、119、252 s，估计 30–35 s，置信度低）。不许：把 `typecheck:all` 或构建放回门禁。选择重放的工具在 `claude-kept` 里的 `2026-11-15-archlang-ci-speedup/gate-replay/`（脚本与 17 份记录下来的改动集）。

- TR9 · 合并机器的风险层级（2026-11-16 加） → done (lab)
- TR10 · 列车与同步命令的许可（2026-11-16 加） → done (lab)

<a id="tr11"></a>

### TR11 · 发布与夜间机器的风险层级（2026-11-16 加，出自 #811 的评审） — `todo` · 不需所有者裁定（下一位协调者判断） · 依赖无（线下）

按 TR9 的同一逻辑，有意留在 medium 的候选，因为它们是发布或夜间的机器，不是合并机器：`scripts/release-guard.sh`（发布门；它只查 10 个必需名里的 7 个，那一项归 TR2）与 `scripts/playwright-flaky.mjs`（夜间用 `--fail-on-flaky` 卡门）。判断：要不要升成 high（改 `scripts/risk-tier.mjs` 的 `RULES`、`test/risk-tier.test.ts` 与 `docs/agents/commands.md` 第 0 步，高层级 PR）。

- TR12 · 推之前预看语料摘要（2026-11-19 加，出自 TR6） → done (lab)

<a id="tr13"></a>

### TR13 · 最后一次推之前先同步 `main`（2026-11-19 加，出自 TR6） — `todo` · 未估 · sonnet · 依赖无（线下）

TR6：生成物漂移与 backlog 索引过时的红（rr24、rr9、ev7、co1、rm9.2、af3）都是 `main` 在 PR 底下挪了。做法：执行者的简报与 `docs/agents/commands.md` 写明“最后一次推之前 `git merge origin/main` 并跑 `gen:all` 里改动涉及的生成器”；或者让 `check:quick` 在分支落后 `origin/main` 时提示。另记：§13.2 量到 2026-11-17 后 30 个合并只有 2 个走列车，直接合并让部署多等约 9 分钟（`main` 红率仍为 0）；要不要回到“代码 PR 走列车”，由下一位协调者判断。

<a id="tr14"></a>

### TR14 · Actions 缓存不超上限（2026-11-19 加，出自 #963 评审） — `todo`（实现已合并：#982，列车 #984，`0d9e27c7`，2026-11-19T19:40Z UTC；`main` 的 push 与定时运行裁掉旧的 CodeQL overlay 缓存；2026-11-20 UTC 读数 39 项、6.96 GB。余下只有验收：一周后的读数，约 2026-11-26 到期，卡里没有记录读数；读到并满足才改 `done`） · 未估 · sonnet · 依赖无（线下）

仓库缓存 10.46 GB / 10 GB，41 项；`main` 上 14 个 `codeql-overlay-*` 占 5.3 GB，挤掉 Playwright 与 apt 缓存（夜间的 `playwright-all` 已经被重建过一次）。做法：定时 job 用 `gh cache delete` 只留最新 1–2 个 overlay，或关掉 CodeQL 的 overlay 缓存。验收：一周后缓存总量低于 8 GB，`apt-debs-*` 四组都还在。

<a id="tr15"></a>

### TR15 · 分片平衡的残余（2026-11-19 加，出自 #965 第二轮评审） — `todo` · 未估 · sonnet · 依赖无（线下）

(SF1) `test/gate-select.test.ts` 的 ×1.3 钉只取 {1, 1.3} 两点，而 dataset 与 docs-fences 在 ×1.24–1.27 处不单调；五棵树的期望列表漏了 dataset；中位数刷新后 ×1.3 那行可能变红。(SF2) 低于 1 s 的免费扫描器在 `TREE_MAX_FILES=30` 的上限下能把 ≥1 s 的专门扫描器挤出去（五棵树已有 30 个候选）。(N1) 改 `examples/` 时漏选 `no-duplicate-helpers`，下次刷新表格前一直如此。(N2) 只改测试也会跑 `new-families-byte-identity`（19.7 s）。(N3) `scripts/gen-test-durations.mjs` 对 `--median` 只给一个运行、给父目录、`--drop` 用反斜杠、`-o` 与输入同名、缺一片，都不报错。(N4) 夜间的耗时上传没有 `continue-on-error`，失败会跳过漂移检查。(N5) 表头写 729 个文件，实为 684。(N6) `gate-select.test.ts` 在 describe 时做的工作（16.4 s，对比 8.5 s）。

注：#1328 把 ×1.3 那一组用例改为读冻结的夹具，SF1 里“刷新后那行变红”一项已除；其余仍开着。

- TR16 · `main` 红时拒绝合并（2026-12-10 加） → done (#1326)：列车与 `gh pr merge` 钩子在 `main` 最新一次已完成的 push 运行失败时拒绝合并，须声明覆盖；读不到就放行（fail-open）
- TR17 · 本地门禁提速与执行者等待协议（2026-12-10 加） → done (#1327)：单进程 `check:drift`、感知测试的 `driftWanted`、`check:quick EXIT=` 行、重锁 5 s 重试、执行者等待协议
- TR18 · 生成索引稳定化（2026-12-10 加） → done (#1328)：三份生成索引每个输入一行、不含整树计数；`test/gate-select.test.ts` 的冻结夹具用例；刷新时的预算检查（TR19 把它接进 CI）

<a id="tr19"></a>

### TR19 · CI 里的耗时预算检查（2026-12-10 加，出自 #1328） — `todo` · 未估 · sonnet · 依赖无（线下）

在 `Node 22 checks` 里加一步仅供参考的 `node scripts/gen-test-durations.mjs --check`。现在它只在有人用该脚本刷新表格时才跑：两份播种行的文本合并、或没有行的新测试都会绕过它；失败时表格仍被写出。不许：让这一步挡合并。

<a id="tr20"></a>

### TR20 · `gen-test-index.ts` 的 import 扫描（2026-12-10 加，出自 #1328） — `todo` · 未估 · sonnet · 依赖无（线下）

注释/夹具过滤在同一行更早出现任何引号时就跳过匹配，于是 `it("x", async () => { await import("../src/a.js") })`、懒加载 import 的对象字面量、`/* c */ import … from` 会被丢掉。改为仅当更早的引号仍未闭合时才跳过，并在 `test/test-index.test.ts` 钉这三种形状。现有文件没有这些形状。

<a id="tr21"></a>

### TR21 · `gate-select.test.ts` 自带期望（2026-12-10 加，出自 #1328） — `todo` · 未估 · sonnet · 依赖无（线下）

该测试从被测脚本的 `BUDGET_PICKS` 读期望；给测试一份自己的副本，删掉脚本里的一个选择就会使测试变红。

<a id="tr22"></a>

### TR22 · `check-drift` 断言产物是文件（2026-12-10 加，出自 #1327） — `todo` · 未估 · sonnet · 依赖无（线下）

`scripts/check-drift.ts` 按名字精确比较产物；断言每个 `GENERATORS` 的产物都是文件（目录项或大小写之差现在永远不会报成漂移）。

<a id="tr23"></a>

### TR23 · `direct-run.ts` 进 high 层级（2026-12-10 加，出自 #1327） — `todo` · 未估 · sonnet · 依赖无（线下）

`scripts/risk-tier.mjs` 给 `scripts/direct-run.ts` 一条 high 规则：每个生成器的“导入即跑”守卫都靠它，`isDirectRun` 若返回 false，`gen:*` 会无声地什么都不做。改 `RULES` 与 `test/risk-tier.test.ts`。

<a id="tr24"></a>

### TR24 · 脚本注释的纠正（2026-12-10 加，出自 #1327） — `todo` · 未估 · sonnet · 依赖无（线下）

`scripts/gate-select.mjs` 与 `scripts/check-quick.mjs` 的注释把 `gen:test-index`、`gen:surface` 称为读测试代码的生成器；`gen:workspace-seams` 也读 `test/workspace-seams.allow.ts`；`GENERATOR_READS` 还匹配 `.cjs`/`.cts`，没有生成器读它们。只改注释与该匹配。

<a id="tr25"></a>

### TR25 · 吞吐改动之后的复测（2026-12-10 加） — `todo` · 未估 · sonnet · 依赖 TR16–TR24 合并后满七天的合并记录（线下）

对照协调者在这些改动之前取的基线（不在本仓库），读运行，读到之前不下任何结论：产品代码 PR 首次 CI 运行的红率（原 40%）；漂移红的 PR 运行数（原 25 天 32 次，多为 `module-map.md`、`backlog-index.md`、`test/INDEX.md`）；无关 PR 上 `test/gate-select.test.ts` 的红（原 8）；通过的 `check:quick` 的墙钟（中位 181 s；长杆是它的 vitest 一步，不是漂移）与代理对门禁日志的睡眠轮询；每个产品 PR 的与 `main` 同步合并数（原 1.25）；定律 3 的免读用了几次（没有对列车头新读一遍就落地的列车数）；`main` 上红连续的长度（曾一次 13 个 push、19 小时）。RM-D167 的触发数也在这里读：每个产品 PR 的同步仍多于一次，或有列车因记录合并挪了 `main` 而重建。另按基线同样的口径报漂移红的 PR 运行数（基线 32 次、32 个 PR）及其中该 PR 第一次运行的子集（基线 17），各按 `module-map.md`、`backlog-index.md`、`test/INDEX.md` 分开（基线 15、12、11；RM-D172 的触发数）。验收：数字，读自运行。 另按层级与种类（第一轮、后几轮、合并头重读）报评审产出，连同评审的模型（RM-D177）。

<a id="tr26"></a>

### TR26 · 记录类运行沿链回到最后一次完整运行（2026-12-10 加，出自 #1329） — `todo` · 未估 · sonnet · 依赖无（线下）

记录类运行在开头与结尾读最近的一个一阶父祖先（其 push 运行是完整运行或列车证明过的）的最新一次尝试，不只读直接的 `before`；`main-red.yml` 在该锚点运行仍红时，不应在记录类运行上关 issue（今天任何绿的 push 运行都关，不看是哪个提交）。不要改 `judgeMain` 来做这件事：撤回的那次尝试让 `gh run rerun <失败运行> --failed` 之后的每次合并都被拦。

<a id="tr27"></a>

### TR27 · 可移植路径检查的缺口（2026-12-10 加，出自 #1329） — `todo` · 未估 · sonnet · 依赖无（线下）

`test/no-control-bytes.test.ts` 的 `unportablePaths`：保留设备名后跟空格再跟扩展名（`con .md`）、`CONIN$`/`CONOUT$`、只差大小写的一个文件与一个目录（`Readme` 与 `readme/x.md`）；另外 `scripts/release-ci-run.mjs` 缺 `greenBefore` 有的 `total_count === length` 检查。

- TR28 · 定律 3 的免读收窄（2026-12-10 加） → done (#1337)：合并头的树与评审所钉的树只在低档路径上不同才免读（RM-D166）

<a id="tr29"></a>

### TR29 · 受托裁定那个 PR 的余项（2026-12-10 加，出自 #1335） — `todo` · 未估 · sonnet · 依赖无（线下）

`iron-laws.md` 的 Dependabot 政策仍要求合并前 `@dependabot rebase`，而现在变基已关、列车在成员上车时同步：让两处一致；`REVIEW.md` 的预算那一句超出折行宽度。

<a id="tr30"></a>

### TR30 · CI 证明与发布守卫脚本的风险层级（2026-12-10 加，出自 #1337） — `todo` · 未估 · sonnet · 依赖无（线下）

`scripts/ci-push-range.mjs`、`scripts/release-ci-run.mjs`、`scripts/docs-leg.mjs`、`scripts/release-guard.sh` 不匹配 `scripts/risk-tier.mjs` 的任何规则，判为 medium，而合并规则把“合并与 CI 证明脚本”算 high：加进 high 规则（连同 `test/risk-tier.test.ts`；`release-guard.sh` 与 TR11 同题，一并判）。同一文件、同一类缺口：`.claude/rules/`、`.claude/commands/`、`.claude/agents/` 下每个文件无论类型都判 low，但 agent 文件配置工具、模型与权限，命令文件能跑 shell 行，那里的 `.mjs` 是代码：判哪些不是“内部散文”并相应升档（定律 3 的免读与低档合并都靠“low”）。高层级 PR。

<a id="tr31"></a>

### TR31 · 定律 3 改动的余项（2026-12-10 加，出自 #1337） — `todo` · 未估 · sonnet · 依赖无（线下）

列车的单成员路径没有测试覆盖“与 `main` 的合并丢了 `main` 的代码”的成员（现靠列车丢弃任何有手工冲突的成员）；`sync:main` 从自己的状态文件读被测的 `main` 提交（由恰好两个父提交的检查把它系到该提交）。

<a id="tr32"></a>

### TR32 · 迁移 LSP 整组（2026-12-10 加，出自 RM-D169） — `todo` · 未估 · sonnet · 依赖触发（线下）

`vscode-languageclient`、`vscode-languageserver`、`vscode-languageserver-protocol`、`@types/vscode`、`editors/vscode` 的 `engines.vscode` 一起迁（目标 client 12：`engines.vscode ^1.91.0`、协议 3.18.7）；同时去掉 `dependabot.yml` 里对应的忽略。触发（任一）：扩展要用 LSP 3.18 的特性；9.x 线上出了安全公告；编辑器下限因别的原因要抬。先清一个今天就有的不一致：`vscode-languageclient@9.0.1` 自己声明 `engines.vscode ^1.82.0`，扩展声明 `^1.75.0`；没有 CI 作业在真实编辑器宿主里跑扩展，1.75–1.81 能不能用没人验过，迁移前先验或先把下限抬到 1.82。验收：stdio 测试绿，`vsce package` 通过，且两个 `engines` 一致。

<a id="tr33"></a>

### TR33 · 迁移 Playwright（2026-12-10 加，出自 RM-D170） — `todo` · 未估 · sonnet · 依赖触发（线下）

一个改动迁完：每个声明 `@playwright/test`、`playwright-core` 的工作区里两个包一起动，`packages/archlang-3d/package.json` 里的精确钉，`licences.json`（重读新版 `playwright-core` 里各 sidecar 许可证），`npm -w packages/archlang-3d run notices`，以及新 Chromium 的关键帧基线条目，由 CI `3D package suite pass` 作业打印的哈希钉（`packages/archlang-3d/e2e/fixtures/README.md`）。评审要拿新帧与旧 Chromium 的帧对比，不只看哈希。触发（任一）：本仓库需要的 Playwright 修复；安全公告（Dependabot 警报已开（RM-D173），会报；夜间审计 `--omit=dev` 仍看不到这两个开发依赖）；CI 运行器镜像不再跑被钉的 Chromium。完成后去掉 `dependabot.yml` 里对应的忽略。

<a id="tr34"></a>

### TR34 · backlog 的公告一节与 `npm audit` 不一致（2026-12-10 加，出自 RM-D170） — `todo` · 未估 · sonnet · 依赖无（线下）

`docs/backlog.md` 公告一节的标题写 2026-10-03 重测 13 条；2026-12-10 的 `npm audit` 给 12 条（3 critical、2 high、7 moderate）；两个 high 之一 `ws` 没有行；`glob`、`minimatch`、`test-exclude`、`tinypool` 没有各自的行。重测，用 audit 自己的输出重写这一节，每行写明为什么留着。`vitepress` 的行还在 `docs/backlog.md`，而 `npm audit` 已不再报它，一并清。另定：夜间审计要不要也读在 CI 与发布路径上跑的开发依赖（Playwright、`@vscode/vsce`），因为夜间审计 `--omit=dev` 今天不覆盖它们；Dependabot 警报（RM-D173 起开着）覆盖开发依赖，所以这一条只决定夜间审计要不要也读，不再是没有任何信号。

- TR35 · 安装浏览器系统依赖的步骤偶发失败（2026-12-10 加，出自 RM-D170） → done (#1351，列车 #1353，`b464a60b`)：原因是 AWS 托管运行器镜像 20261207.23.1 没有生效的 Ubuntu 源，`apt-get update` 只取了 `packages.microsoft.com`（上游 actions/runner-images#15501 仍开着，截至 2026-12-10 无维护者回复）；补救是 `.github/actions/apt-debs/action.yml` 恢复模式里的“Make the apt index sound”步骤：探测 `fonts-unifont` 是否有来自仓库的候选，否则打印源、没有生效源就写入标准 deb822 条目，最多再 `update` 3 次（健康路径约 4 秒，最坏 530 秒）。**余项：** (a) 修复路径只在一次性的 `ubuntu:26.04` 容器里跑过，没在坏运行器上跑过：第一个打印该步骤 `::warning::` 的作业才是证明，读它的日志；(b) `test/apt-debs-cache.test.ts` 的文本守卫发现不了 `exit 1` 变成 `exit 0` 或探测被改；(c) 原“完成”条件要的之后 30 次完整运行的失败率仍欠：数 b464a60b 之后在安装步骤失败的运行。

<a id="tr36"></a>

### TR36 · biome 2.6.9 升级后的新警告与过期 schema（2026-12-10 加，出自 #1349） — `todo` · 未估 · sonnet · 依赖无（线下）

升到 biome 2.6.9 后新增 18 条 `noDescendingSpecificity` 警告（lint 警告由 31 条变 49 条；文件 `playground/src/styles/chrome.css`、`panels.css`、`docs-site/public/arch-plan-demo.html`），而 `biome.jsonc` 的 `$schema` 仍指 2.6.4，biome 打印“schema version does not match”：跑 `biome migrate`，再修这些警告或写明为何留着；警告没有棘轮，定要不要加一个。

<a id="tr37"></a>

### TR37 · `release.yml` 里过期的版本注释（2026-12-10 加） — `todo` · 小 · sonnet · 依赖无（线下）

`.github/workflows/release.yml` 第 49 行附近的注释仍写 `actions/setup-node@v7.0.0`，而该文件每处使用都钉在 v7.2.0：改注释，最好写成不带版本。工作流文件是高层级：随下一次工作流改动一起走，不单独发。

<a id="tr38"></a>

### TR38 · 新 worktree 的就绪引导（2026-12-10 加，出自 RM-D174） — `todo` · 小 · sonnet · 依赖无（线下）

新的执行者 worktree 既没有 `node_modules` 也没有 `dist/`，每个执行者都要在 `check:quick` 之前付 `npm ci` 与 `npm run build`（近 30 天的对话记录里，命令文本匹配：`npm ci` 131、`npm run build` 595、`check:quick` 2,049）。做一个引导，让新 worktree 在安全时几秒就能过门：只有该 worktree 的 `package-lock.json` 哈希与已构建的输入都与主检出一致时才复用其安装与构建，否则退回今天的路径；用了目录连接（junction）的，删 worktree 之前必须先解除连接（仓库的删除规则）；worktree 绝不能写进主检出的安装或构建（复制，或没有东西会穿过去写的链接），复用的 `dist/` 在第一次改 `src/` 之后重新构建。在一个记录 PR 与一个代码 PR 上量前后的秒数。验收：数字写进本卡。

<a id="tr39"></a>

### TR39 · 密钥扫描形状例外（RM-D176）的后续（2026-12-10 加，出自 #1356 的第二次评审） — `todo` · 小 · sonnet · 依赖无（线下）

(a) `test/opaque-literal-guard.test.ts` 在键类被放宽（如 `access[\w.-]*`、`access[^"]*`、`acc[a-z0-9-]*`）、缩进或行尾变松时不会红，而第 213 行附近的注释说会红：补让这些变红的探针（在二进制上第一种还会藏住 `access_token` 行），并改正注释。
(b) `.gitleaks.toml` 第 21–22 行附近的注释说错了 gitleaks 的“行”从哪里开始：没有结尾换行的文件末行从字节 0 开始，会被报出（偏向报出）：改注释；`.gitleaksignore` 头部（第 8–9 行附近）的残余同样说轻了，改成与 RM-D176 一行相同的测得残余；下次改这个头时，也写明该例外已由所有者批准（RM-D178）（现在写的是在受托下采纳）。
(c) `scripts/risk-tier.mjs` 把 `scripts/gitleaks-selftest.sh` 归为 medium，但它守的是高层级例外：改为 high，并补层级测试。
(d) 已完成：夜间自测步骤合并时还没在 Linux CI 上跑过（下载、校验和、解包）；合并后在 `main` 的 db975776c7 上手动触发一次夜间运行（48449002254）：作业“Secret scan (gitleaks)”里的“Self-test the digest-row exception”成功，其后的 gitleaks 扫描步骤也成功（步骤结论读自 API；该运行的其余作业当时仍在跑）。完成条件只含 (a)–(c)。

<a id="tr40"></a>

### TR40 · 2026-12-10 线束审计的余项（2026-12-10 加，出自 RM-D177） — `done`（上下文治理第 4 轮删除 `.claude/commands/verify-loop.md`；前提更正：删除时它有 3 处引用，即 `docs/agents/orchestration.md` 执行者契约、`new-element.md` 第 6 步与 `test/docs-flags.test.ts` 的扫描清单，证据要求并进执行者契约一句，另两处删去；代理 `verifier.md` 已在 `24455d883` 删除） · 小 · sonnet · 依赖无（线下）

留给下一轮清理，免得重推：近 30 天对话记录里没用过也不需要的两处。命令 `.claude/commands/verify-loop.md`（0 次调用，`.claude/commands` 之外没有文件引用：`git grep -l -F verify-loop -- AGENTS.md docs .claude ':!.claude/commands'` 核实）；代理 `.claude/agents/verifier.md`（窗口里 0 次派发，只有 `.claude/commands/release-check.md` 点名：`git grep -l verifier -- AGENTS.md docs/agents .claude` 核实），要删只能连同改发布检查，而每次打标签前都按那份检查走。**不是候选**，虽然审计的原始计数列了它们：`release-check`（AGENTS.md 要求打标签前走它，是读，不是调用）；`new-cli-flag`、`new-element`、`new-fixture-family`（少见工作的清单，窗口里没有这类工作）；npm 脚本 `prepublishOnly`（`npm publish` 跑的生命周期脚本）；`test:watch`、`bench:json`、`build:workspaces`（便利脚本，没有代理成本）。验收：两个候选删除，或带理由保留，在一个层级对的 PR 里。

<a id="tr41"></a>

### TR41 · 2026-12-10 测量的余项（2026-12-10 加） — `todo` · 小 · sonnet · 依赖无（线下）

测得的数字记在这里，免得重测。
(a) 工作开始前的固定提示（30 天对话记录，第一次 API 调用的提示，中位数；主会话样本小，n=14）：主会话约 46k token；executor-senior 约 33k，executor-mechanical 约 37k，general-purpose 约 36k，redteam 约 16k。本仓库里一个新的无头会话，按 CLI 自己的上下文报告逐项：27.1k = 系统提示 4.1k + 内置工具定义 13.9k + 指令与记忆文件 7.9k（代理记忆索引 4.4k、`AGENTS.md` 2.1k、用户级指令文件 1.3k）+ 技能 0.7k + 自定义代理 0.4k；技能、插件、代理列表加起来不到 3 %。窗口内每次调用都重读的固定前缀，估计占缓存读取 token 的 14–15 %，其余是对话内容。
(b) 由此得出的试验：执行者声明“所有工具”，每次调用比 `redteam`（四个工具）多付约 17–20k token。给 `executor-mechanical` 一个明确的工具列表（一张卡所需：读、写、改、搜索、shell，以及它的后台门禁协议用到的），跑三张真实的卡，比较第一次调用的提示与结果；没有东西坏才扩到 `executor-senior`。验收：前后数字写进本卡。它改 `.claude/agents/`，所以是该文件所在层级的独立 PR。
(c) 本仓库的 CodeQL，同一窗口：2,219 次运行（其中 1,702 次在 PR 上），按 60 次运行的样本约 139 个运行器小时；历来 38 个不同的警报（16 个已修，22 个按测试代码关闭），`src/` 里没有，近 30 天没有新建，没有开着的。维持现状：它不在 PR 的关键路径上。只有作业并发成了瓶颈才重看。

---

## 第 10 轨 · AI 优先语言（2026-11-18 加；设计与证据见 `../ai-first-language/README.md` §7，裁定 RM-D60…D64 见 `rulings.md` §6.27）

**已开工（RM-D65，2026-11-18）：** 本轨标着 `todo`（RM-D64 的 blocked 已由 RM-D65 解除）的卡，按 `v3.md` §3 的顺序解锁。下面这句是 RM-D64 原来的范围，留作记录：现在只能做 AF21、AF22（离线测量）、AF26（语法审计，只出文档）、AF9 的设计稿和 AF12 的 ADR 草稿；这两张卡的代码部分，以及其余 `blocked` 的卡，都等所有者一句"开工"。开工之后按下面的顺序做：先 A 波（便宜、纯增量），再做 AF9，然后按 AF21、AF22 的结果定 D 波的形态。这一轨不是新车道：它的卡在核心车道两张卡之间占用核心执行者的位置，一次一张（RM-D22 的两个执行者不变）。

**每张卡做什么写在调研记录 §7 的同号一行；这里只写状态、规模、依赖、门和不许做什么。** 所有卡都跑 `cards.md` §0 的门禁。**动 `describe()`、`lint()`、`compile().diagnostics` 的卡：** 先用字节恒等载荷证明语料不动；会动就停下报告，不重钉（AGENTS.md "Never bless a golden to green a suite"）。**`[语法]` 卡**（AF12、AF15）：带字节恒等律，并且先确认 spec 的余量（2026-11-18：29,629 个 UTF-16 单位，上限 30,000，`test/llm-spec-drift.test.ts:87`）。

#### A 波 · 诊断的信息密度

- AF0 · 记录对账：两条过期的测试注释，U.2 与 U.5 的实际状态 → done (lab)
- AF1 · `relatedSpans`、`instance`、`component` 进 `--json`、MCP 与 LSP → done (lab)
- AF2 · 一个 did-you-mean 生产者，词级 span 加修复 → done (lab)
- AF3 · 未知名字求值为错误值，不再引出连带错误 → done (lab)
- AF4 · `E_PARSE` 带结构化的 `expected[]` 和建议 → done (lab)
- AF5 · 错误目录的错例与正例成对，`explain` 进 MCP → done (lab)
- AF6 · `fmt --json` 拒绝时要说出来（并入 M.8） → done (lab)
- AF7 · 冲突带上每条有贡献的语句 → done (lab)
- AF8 · capabilities 公布 `fix` 能解决哪些码 → done (lab)

#### B 波 · 修复推进到语义失分

- AF9 · 被拒的开口与门道堵塞：带占位符的修复（并入 EV.5） → done (lab)

<a id="af10"></a>

### AF10 · 量纲：先管过大，再数维度 — `doing`（第一步按 RM-D81 关闭：没有 `V`/`S-full` 的尺寸上限出处，也没有可挂提示的现有诊断；第二步的第一片 `W_AREA_AS_LENGTH` 已由 #1006 `fe43738d` 做完，其余见 backlog SR.27） · 第一步 1 日、第二步 3 日 · opus · 依赖无（第二步的警告也不依赖；升为错误要等 AF15）

第一步用 `new-lint-rule` skill，带规则卡的公开夹具；阈值要有 `V` 或 `S-full` 的出处（原则 10），否则只做提示、不进新规则。不许：自动换算单位。

<a id="af11"></a>

### AF11 · lint 的可信度类别（RM-D60） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 1 日 · opus · 依赖无

归类表逐条写进 PR，经新上下文评审。不许：类别进入 `lint()` 的序列化。

<a id="af12"></a>

### AF12 · 源内的 `expect <CODE> reason "…"`（RM-D60） — `todo`（调研阶段只做 ADR 草稿；代码等 RM-D64） · ADR 1 日、代码 3 日 · opus · 代码依赖 AF11 与 ADR · `[语法]`

规则全按 RM-D60。不许：不带理由的 `allow`；删除被期望的诊断；让评测或评分少算一条被期望的警告。

#### C 波 · 编辑与变更

<a id="af13"></a>

### AF13 · `arch edit` 与 MCP `edit`：按元素修改，核对旧值 — `doing`（设计 #2003；A 步 #2004、B 步 #2007 已合，余项 [RM9.341](#rm9-341)；C–E 未做） · 5 日 · opus · 依赖 AF14、RM9.337

[设计](design/arch-edit.md)：一次只改一间矩形房的中线宽，先核对父稿与旧数，只交新稿，不写文件。分五步，各约一日：A 定位与单处替换 → B 点名的参数 → C 比较与三栏锁报告（[RM9.337](#rm9-337) 已合）→ D 两种 MCP（工具说明的字节数等所有者批准）→ E CLI（改 `spec.llm.md`，等所有者批准）。

用 `new-cli-flag`、`new-mcp-tool` 两个 skill。不许：把编辑放进 `compile()`（它保持纯函数）。

**局部编辑验收。** 复用[改一间房](../../edit-one-room.md)的平面：先记下要加宽的房间、宽度按净面还是中线量，以及要保护的具名房间和窗。走 CLI 和 MCP 各做一次同样的修改，在修改前后核对所选口径的宽度、相邻房间让出的尺寸与 `archlang impact --lock` 的结果。再用已过期的旧值请求编辑，确认操作被拒、源码保持原样。锁验收使用底层显式 id，报告分列已核对、发生改变和无法核对的对象。 共享定义与实例对照由 [AF35](#af35) 验，勿在此重复实现。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把“可尝试”和“可写回”拆开验。允许共墙与内门联动，入口和窗固定。同一动作改成整间客厅锁定时应拒绝。对照两个父稿，即使旧数值相同也不能覆盖已换稿的对象。旧值或范围失败不消耗原件。

**第 8 轮竞品对标（2026-12-21，见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)）。** 参考 `floorplan-cad` v0.3.6 变更工具内联返回错误摘要与 PlanDL 1.0 JSON 的 Pointer 定位，评估在 MCP `edit` 回包中附带精简诊断摘要（例如前 5 条错误与行列号），压缩代理“修改→另调检查”的轮数（PlanDL 评测中 ArchLang 为 25 轮 vs 11 轮）；不放进 `compile()`，若未能显著减少轮数或单次响应膨胀超 2 KB 则停止。

<a id="af14"></a>

### AF14 · `impact` 报告 `id_deltas`（RM-D62） — `done`（#1995；余项 [RM9.335](#rm9-335)） · 1 日 · sonnet · 依赖无

**边界与证明。** 先在 `impact` 和共享比较层验证编号对照。`arch diff` 由 RM2.2 接入，不是本卡的前置条件。匿名构件前插、删除、调序各测一例，显式 id 保持原值。对重复且无法唯一配对的对象保留不确定性，不能按序号硬配。编号对照不证明几何没变。家具配对归 RM9.56，墙与洞口误配归 RM2.2 的 PS0.23，不在这里再写一套。

不许：改自动 id 的生成方式。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　让第二个进程只读前后两份输入和编号变化。相同标签换层、改名加调序、删除后重用同名分别验证。配对证据不足时返回无法唯一对应，不能把新对象继承成旧授权。

<a id="af15"></a>

### AF15 · 源内语言版本头与 `fix --edition`（RM-D61） — `parked`（随 2.0） · 4 日 · opus · 依赖所有者的 2.0 发布决定 · `[语法]`

范围按 RM-D61：backlog 的 2.0 bucket 加两个已弃用形式，本卡不增不减。

<a id="af16"></a>

### AF16 · 保持意图的命名重构 — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 AF13

不许：前后的 SVG、`describe()`、`lint()` 字节不同时仍然执行重构（这种情况必须拒绝）。

<a id="af17"></a>

### AF17 · 放置出处，只走可选入口（RM-D62） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · opus · 依赖无

带字节恒等律。不许：改默认的 `describe()`。

#### D 波 · 上下文与编辑器

<a id="af18"></a>

### AF18 · 生成的类型化签名表与 `context --for` — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 AF5、AF21

从现有签名、注册表、错误目录和可运行示例生成。按主题给必要参数、依赖、适用边界和正反例，未知主题返回可恢复提示。先覆盖门窗、家具、楼梯与楼层，保留完整入口；接入 AF34。带漂移测试。不许：手写第三份语言描述。

<a id="af19"></a>

### AF19 · VS Code 对齐 LSP 3.18 — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · sonnet · 依赖 AF1

只改 `editors/vscode`。

<a id="af20"></a>

### AF20 · Lark 语法与"每个文件一处违例"的语料 — `parked`（社区优先，原估算不排期） · 2 日 · sonnet · 依赖无

**复议条件**　模型特定的约束解码器交接入者。两个独立工具在同一处无法从现有资料构造语法并提交最小正反例，才评估同源生成。保留单违例案例价值，不维护第二套手写语法。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

不许：手写语法（与 GBNF 从同一张 token 表生成）。

</details>

#### E 波 · 测量

<a id="af21"></a>

### AF21 · 外来语法按来源语言分类（离线） — `todo`（调研阶段可做） · 1 日 · opus · 依赖无

输入：Hugging Face 上已发布的 model-authoring 行，以及 `eval-results-live` 的 workflow artifact（RM-D53）。**不读 `eval/live-runs/t3/`**：对 T3 两组的任何读数都是对 T3 结果的第二次表述，要所有者裁定（`docs/agents/iron-laws.md`）。报告写进 `../ai-first-language/`，写出方差，并分开报 26 张评测 brief 和 model-authoring 的 brief。不许：调用付费模型；把脚本放进 `src/`（脚本放 scratch 或 `archlang-lab`）。

<a id="af22"></a>

### AF22 · 每张 brief 到达 lint 全过所需的 token 数（离线） — `todo`（调研阶段可做） · 1 日 · sonnet · 依赖无

输入、排除和规则同 AF21。一次只读一组。不许：比较带反馈循环的一组与对照组。

<a id="af23"></a>

### AF23 · 付费的规格书消融（RM-D63） — `parked` · 未估 · opus · 重开条件见 RM-D63

花钱要所有者对那一次的明确同意。

<a id="af26"></a>

### AF26 · 语法规则的不规则处审计（2026-11-18 补档时加） — `todo`（调研阶段可做，只出文档） · 1 日 · opus · 依赖 AF21

逐条看调研记录 §6 列出的不规则规则：它占多少 spec 字节，AF21 的分类里模型有没有在它上面出错，规则化之后的写法是什么。产物是写进 `../ai-first-language/` 的报告。不许：在本卡里改语法（每一项改动各开一张卡，并经裁定；会让源码不再编译的，归入 2.0 bucket，按 RM-D61 处理）。

#### F 波 · 卫生与 MCP 对齐（2026-11-18 补档时加）

<a id="af24"></a>

### AF24 · 剩下的字符串字面量诊断迁到 `diag()` — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 每批 0.5 日 · sonnet · 依赖无（线下）

`src/` 里约 440 处 `code: "…"`。一批一个 PR，每批都用字节恒等载荷证明输出不动（迁移会改诊断 JSON 的键序，`src/diagnostics.ts:159-161`），移动了就停下报告。不许：一个 PR 迁完全部；重钉载荷。

<a id="af25"></a>

- AF25 · MCP 补上 `fmt`、`impact`、`ast`、`reroll` → done （四个工具都已上线：`impact` #1612；核心步数预算与导出 #1636；`describe` 邻接计量 #1638；`lint` 围合计量 #1643；`fmt`、`ast` #1642；`reroll` #1615，RM-D267。所有者 2026-12-15 定：不加 MCP 上限、不做仅 stdio；`ast` 的 4 MiB 回答上限见 RM-D257；`reroll` 对错误方案答 `ok:false` 是批准的例外，RM-D270，CLI 对齐归 RM9.179）

---

#### 从任务发现到第三方接手

[验收场景与接口边界](design/agent-design.md) · [取卡顺序](v3.md#agent-design)。同一问题只在下列卡或所引用的既有卡验收。未知结果要说明涉及对象和下一步。

<a id="af27"></a>

### AF27 · 扩展图元的依赖分析与改图预检 — `done`（#1824，列车 #1868；余项 [RM9.287](#rm9-287)） · 1.5 日 · opus · 依赖无

**内容**　用 `test/plugins.test.ts` 的 tree 分别改半径、插入引用参数和只改房间。贯通 `statementExprs`、`dependsFacts` 与 `impact`。先处理未声明读取能力的旧插件，只有能证明时才列出依赖。

**证明与边界**　普通 `describe`、依赖查询、比较及锁均不抛异常。未知对象有具名诊断和范围，不能让保护检查误通过。无插件对照、原生诊断与输出保持。禁止用空数组假装没有依赖。

<a id="af28"></a>

### AF28 · Plan JSON 明报扩展损失 — `done`（#1885） · 1 日 · opus · 依赖AF27

**内容**　用同一张图加减 tree，再用显式命名的自定义图元重复。复核 RM6.1d 第 6 项对注册表的假设，按层记录无法投影的种类、对象与数量，复用 `dropped` 或明确拒绝。读者为 JSON 导出调用者。

**证明与边界**　两个结果可区分，保留其他损失行，重复实例和多层不漏报或重复计数。无扩展输出不变。不能把所有图元当成家具，不能承诺无损往返。

**评审余项（#1885）**　替换已投影内置种类（如 `furniture`）且自带 `resolve` 的插件（`pluginDefOf` 非空）仍按内置种类投影：字段不同时静默写出内置行，缺 `size` 等字段时 `planToJson` 抛异常。应报 `extension` 并不投影，或用编目诊断拒绝；新诊断码会动 `llms-full.txt`，未在本卡做。CLI 不加载插件，`extension` 目前只在 API 出现。

<a id="af29"></a>

### AF29 · 修正 starter 的停止条件与计量提示 — `done`（#1890） · 0.5 日 · sonnet · 依赖无

**内容**　由 `src/cli/context-starter.ts` 改生成入口。无卧室窗案例分开报告普通检查、严格检查、未满足意图及人工待核。给净面积读数和外轮廓各写明口径。

**证明与边界**　删窗应看到 `W_BEDROOM_NO_WINDOW` 并继续处理，恢复窗后仍查原需求。普通警告语义与工具退出码不变。禁止扩大上限或顺改规格书。

**评审余项（#1890）**　(1) starter 没说 `brief.json` 从哪来、写什么；没给简报时照抄 `--intent brief.json` 得用法错误（退出 3）。(2) starter 正好 60 行，行数余量为 0，AF31、AF32 再加一行就要先腾位。(3) 净面积超预算时 `net_area_m2` 缺省（`src/analyze/net-area.ts`），starter 没提。

<a id="af30"></a>

### AF30 · 让直接连通建议先查共用边 — `done`（#1896） · 1 日 · opus · 依赖无

**内容**　走 `living → hall → bedroom`、仅角点相接、有共边但无开口、已有合格开口四例。复用真实房间几何分清相邻与可通行，给出涉及对象、前提与下一步。

**证明与边界**　隔厅时不再推荐不可执行的门。可执行建议回放后不引入 `E_WALL_BETWEEN_NOT_ADJACENT`，已有连通不重复加门。禁止包围盒推断、静默改布局或提升 advisory 等级。

**评审余项（#1896）**　只试第一对共墙房间：它被拒时不再试同概念的其他对，可能漏掉一扇可用的门（只会少给，不会给错）。每次调用最多试 4 次，超出的边只给不带语句的提示。插件、`import` 世界、试验上限各缺一条测试。

<a id="af31"></a>

### AF31 · 分开报告已检查范围与满足情况 — `done`（#1903） · 1.5 日 · opus · 依赖AF29、AF30

**内容**　在现有 intent 与 `score` 消费入口标出分母、未满足项、未映射要求和计量口径。空对象、只映射部分、未知字段、advisory 失败及净面积例各一项。用[中心线与净跨对照](design/chat-replies.md#what-a-successful-call-proves)核对同一个数值换了口径不能算满足。读者为 CLI 和 MCP 调用者。

**证明与边界**　空集合不宣称完成，11.97 m² 净面积面对 12 m² 下限仍未达标。没有原清单时覆盖率未知。保留原分数定义及字段兼容性，不擅改 `areaM2` 或添加新语法。

**余项（#1903）**　`holds` 要求面积带按净面积也成立：房间面积带需有 `count.min` 间读作 `within`（`undetermined`、未测量不算），总面积带的净总面积读作 `within`（协调者受托取最稳妥的一项：同一数值换口径不算满足）；毛内面积与房间尺寸带不按净读，只在 `reads` 写明口径。MCP `score` 的工具描述仍未提 `scope`（改描述会动工具字节，留给 AF32）。净面积用 `describe()` 舍入到 0.01 m² 的值（未舍入值不对外），离界值 0.005 m² 内判 `undetermined`；`net` 列出该概念在各层的全部房间，不是判定实际分配的那几间；人读输出（`✓ ok … intent satisfied`、`score 0/0 (100%)`）不显示 `scope`；`--stage` 下不给 `scope`；无从传入原清单，覆盖率一律 `unknown`；`packages/mcp` 的改动随下次发布的 lockstep 版本号发出。

<a id="af32"></a>

### AF32 · 只支持工具调用的宿主也能起步 — `todo` · 1 日 · opus · 依赖AF29、AF25 的 impact 部分

**内容**　从现有 MCP `read_me`、工具描述与能力清单给出最小入口、版本来源、任务导航、降级路径和最终复查。分别模拟有、无 Resources 的客户端及旧工具。

**证明与边界**　不取 `archlang://spec` 也能完成最小创建和改图预检。缺功能明确提示，版本未知不猜。不得把工作树或 npm 版本当作服务端版本，不复制整份规格。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　给工具列表与完整目标，不提供人类转述或资源接口。完成一次可撤回的试改，指出所用版本、能查的要求和未知项。另一例缺必要口径，先查已给的记录，不重复问。只提供 lint 时不得宣称原约定满足。

<a id="af33"></a>

### AF33 · 按对象缩小 MCP 事实与诊断输出 — `todo` · 1.5 日 · opus · 依赖AF32

**内容**　从 `describe` 开始，复用 CLI 的房间、字段选择语义。保留诊断与截断说明，支持按需展开。核对两种 MCP 宿主与完整输出。

**证明与边界**　同一房间的单位、值、缺失项与完整结果一致。未知 ID、重名跨层、不支持字段均有明确结果。记录请求和返回字节及调用次数，不把字节当 token，不改变默认响应。

**诊断路径**　用 `W_ANNOTATION_OVERLAP` 和 `W_DOORWAY_BLOCKED` 同时出现的图，分别查标注和通道。只取房间时不能丢掉影响该房间的墙、相邻对象或全图检查缺口。无法归属的提示保留全局入口。错配楼层、截断与确实无发现必须可区分。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一局部请求对照完整响应，覆盖对象消失、跨房间诊断、截断和筛选为空。机器仍能判断比较是否执行、哪些项未查、下一次如何补取。记录整轮响应字节和调用次数，不用单次缩小代替任务成功。

<a id="af34"></a>

### AF34 · 按任务分层加载技能与示例 — `todo` · 2 日 · opus · 依赖AF18、AF32、AF33

**内容**　主技能只路由任务、确定验收和回退。四个专项入口按创建、改图、审阅、导出取生成的签名、依赖、最小正反例和诊断。按当前平面查询可用宿主、开口与参数，缺事实明示。

**证明与边界**　单卧室任务不预载楼梯屋面，多层任务能发现楼梯与洞口。验证示例可编译、错误可重现、全规格路径可用。按任务记录全程上下文和往返，禁止手写平行语法表或宣称模型收益。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把必须询问的步骤改成先恢复已知事实、再判断缺失项会否改变结果。失败候选可丢弃后换做法，真实矛盾不改硬条件。验完整资料、偏好无关、偏好影响结果和明确逐稿确认四例。遵守 RM-D322 的插件冻结，解冻前只做外部对照与设计。

<a id="af35"></a>

### AF35 · 共享实例的局部编辑与保护范围 — `todo` · 2 日 · opus · 依赖AF14、AF13、AF27

**内容**　用 Kit of Parts 明确命名可保护家具。先把主卧床实例 1600 改为 1800 mm，再改共享定义作反例。展示实际写入点、引用实例、无法归因的变化和保护对象。

**证明与边界**　局部只变两件，共享改法波及次卧且锁失败。房间锁不冒充内容锁，匿名 ID 拒锁，过期旧值或导入变化拒写。核对输入文件字节和回退，禁止按顺序强配。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一请求分别授予改一个实例、改共享定义两种范围。第三种只授权试算，不允许选定或覆盖。比对最终解析的所有实例、导入与未授权楼层，不从源码只改一行推断只动一个对象。越界时保留可行的局部替代。

<a id="af36"></a>

### AF36 · 用独立原约定复查所选方案 — `todo` · 2 日 · opus · 依赖AF31、AF35、EMB.11

**内容**　复用 EMB.11 的选择与回执，将原始条目、来源、理由、已接受取舍、未决条件和候选分开。按选中源、导入、规则与工具版本复查，产出可交接的差异示例。沿用[同图三稿](design/chat-replies.md#what-a-successful-call-proves)，分别解释本稿余量与相对原要求的差距。

**证明与边界**　同图删约束、降阈值、错选分支、迟到结果、只改导入文件都不能以旧回执通过。接受取舍后保留前值及确认依据。禁止静默重写原要求、写入用户数据或另造语言。

**旁路改动**　把房间名不变而墙厚改变、面积口径互换、改门后另一个房间新增警告分别放在同一对照中。原约定与候选各自可复查，保留被放弃方案的原因，不从最近一条对话反推选择。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把原清单和父稿交给独立读取方，候选无权改写。分别核对测量口径、缺失、未执行、未满足和已满足。重复加入同名但不同目的的要求，删掉一条也必须暴露。用 [AF52](#af52) 的数据作交叉复查，保留独立实现的原场景。

**等效方案的反例。** 沿用 [EMB.10](#emb-10) 的两稿和 [AF35](#af35) 的实例保护。独立读取方将所选稿换成另一份同样达标的稿，必须能分别报告“原目标满足”和“选稿不符”，拒绝沿错稿继续。另改共享定义，入口字节不变也须识别依赖变化。

<a id="af37"></a>

### AF37 · 有界候选比较的离线原型 — `todo` · 2 日 · opus · 依赖AF30、AF36

**本轮边界**　本卡只提供可替换的离线比较示例和拒绝依据。要求同一组事实可交给两个外部排序函数，不在核心拥有候选搜索、偏好权重、自动写回或持久状态。实际评分差异由 AF74 复用。

**内容**　在编译器外枚举窗位与玄关修改。逐项复查严格诊断、原需求、锁和连带代价，排除不可行项后展示有区别的候选。保留输入、顺序、次数、拒绝原因和停止条件。

**证明与边界**　窗位三选一和玄关 51 项分别有反例。固定输入可重放，穷尽、预算停止与无解可区分。读数变化要解释，不能硬编码胜者、静默落盘、调用付费模型或把搜索塞进 `compile()`。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　宿主可按委托自行选下一稿。先排除不可行与必需事实未知项，再比较优先级。分别跑单一排序、两种排序同解、两种排序分歧和逐稿确认。保留可解释的未选原因。优先级不能覆盖硬要求，选稿不产生写回权限。见[共墙对照](design/ai-native.md)。

<a id="af38"></a>

- AF38 · 外部贡献入口与公开 API 最小样例 → done （#1653；`src/index.ts` 未改，过时注释转 RM9.177）

<a id="af39"></a>

### AF39 · 扩展作者自检与能力发现 — `done`（#2005，余项 [RM9.342](#rm9-342)） · 2 日 · opus · 依赖AF27、AF28、AF38

**第三方实测**　把“有接口、作者声明、实际跑过”分列。先编译，再判断 lint 是否执行。作者功能表交 AF84 复用，类型边界交 AF82，不能用 JS 成功替代严格类型验证。

**本轮边界**　先试公开的图元、主题和填充入口。作者提供最小成功例、最小拒绝例、版本对、许可和卸载结果。新包或托管加载器都不在范围内。调用间串扰另看 AF79。

**内容**　以 tree 和带参数图元提供作者本地可运行的兼容样例。按解析、绘制、变换、依赖、锁、导出列出已声明、已验证、不支持。反转同关键词不同种类的注册顺序，区分冲突与有意替换。

**证明与边界**　漏 `transform`、关键词冲突、静默丢失和错误依赖能被发现。能力信息与运行样例一致，注明版本对和未测项。不能破坏已有显式替换、自动加载第三方代码或新增包。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　让外部脚本只凭已发布入口识别可查事实、版本、缺失项和降级路径。允许它保留自己的主模型。检查器缺席与运行后无发现必须可区分。缺能力先提供最小反例，不能假定需新增公共工具。

<a id="af40"></a>

### AF40 · 可复用内容与反例贡献试点 — `todo` · 1.5 日 · opus · 依赖AF35、AF38

**本轮边界**　先交付一套不依赖执行社区代码的标准源和期望结果。把换配置、删除可选内容、撤回署名或停止维护的处理写入离线说明。不得把审核表变成强制人工参与每次运行的步骤。

**内容**　用自有合成卫生间和卧室组件给出净尺寸、原点、适用范围、入口、湿墙、镜像、可锁 ID、正确及错误输入。提供不要求 npm 开发经验的提交说明与人工审阅表。

**证明与边界**　另一项目能复用，镜像湿墙与错误尺寸可检查。来源、署名、许可和撤下渠道齐全。无人授权只留内部样例，私有诊断与公开投稿严格分离。外部投稿与独立复用前不建投稿界面。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把贡献样例补成可重放的任务。输入含起点、目标、可改范围、坏候选与预期拒绝依据。另一维护者不读聊天即可改一处并复查。禁用个人原图、私人标识与跨仓测试依赖。

<a id="af41"></a>

### AF41 · 接收端复用与跨版本验证 — `todo` · 1.5 日 · opus · 依赖AF39、AF40、EMB.12

**第三方实测**　用 AF81 的安装物来源区分标签、已发布包与同号候选。AF86 的本机重装和 AF87 的代理复演均不计作独立项目复用。

**本轮边界**　独立使用者、作者自测和内部模拟分开计数。记录第二次改动后是否继续采用以及选择、升级、退出成本。无独立复用不推动市场建设。两个互不相关的团队跨改动复用且遇到同一发现障碍，才研究共用发现服务。不替代既有分发标准。

**内容**　在已有任务上补家具估算、独立检查规则、Python 数据读取三条小样，与 AF38、AF40 共六类。按已打包版本对记录事实、损失和重建工作。比较固定版本冒烟检查与人工语义核对。在已有检查规则样例中加[灶台提示的版本对照](design/agent-design.md#editor-host)，记录规则缺失与无发现的区别。

**证明与边界**　同一输入对照对象、单位、数量及损失，故意错配应被发现。内部回放与真实外部留用分列。遵守社区包固定版本审查，不自动更新依赖、不修改 CI 或收录标准。

**升级决策**　保留一对相同输入下旧包、新包与宿主降级路径的运行记录。加入“警告键被移除后宿主仍按旧名字阻断”的反例。分别核对工具是否运行、事实是否一致、宿主最终准许或拒绝什么。若固定旧版与少量本地回归已足够，停止扩建服务。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　验证第二个进程不读对话即可从所选稿继续。分别保留首次接入、一次再改、跨版本重放和实际复用证据。对照直接脚本，计算失败尝试、核查及恢复代价。与 [AF60](#af60) 分工，本卡只验证接收端兼容性。

<a id="af42"></a>

### AF42 · 外部模型事实回读与复查 — `parked` · 未估 · opus · 依赖具名接收方提供获准样例与具体阻碍

**内容**　只读限定楼层、空间、墙、开口、单位、稳定标识和已知缺失。将原约定对照下游修改，列出不能匹配或无法判断的对象。

**证明与边界**　在真实接收工具核对两轮，记录重画量、丢失项与误配。没有样例就停。反向读取不计 IFC 导出需求，禁止启动 IFC 包、完整往返或 IDS、BCF 集成。

<a id="af43"></a>

- AF43 · 按主题查阅语言参考（AF18 的先行切片） → done （#1697，列车 #1706；设计稿第 4 步技能那句按 RM-D280 等插件审核结束；AF22 口径的成本对照未做，归 RM9.194）

<a id="af44"></a>

- AF44 · MCP 工具描述与回答的字节 → done （RM-D259；第 1、2 步 #1721，示例与互指保留，RM-D289；第 3 步按 RM-D290 受托改紧凑 JSON）

<a id="af45"></a>

- AF45 · 非技能宿主入口与技能体积棘轮 → done （RM-D259：云 M；#1719）

<a id="af46"></a>

- AF46 · 诊断帮助覆盖率报告 → done （只出报告；#1696）

<a id="af47"></a>

### AF47 · 宿主能分清画不出、未检查与无提示 — `done` · 1 日 · opus · 依赖 AF38

车道：云 D。为嵌入编辑器的开发者给出可运行的最小示例和同仓测试，只用公开的 `compile`、`lint` 和返回的诊断。输入原文、所选版本与每一步结果一起保留。按[宿主用例](design/agent-design.md#editor-host)分别说明能否显示、检查是否完成、还有什么要处理。空图与有警告的图均不得报错丢稿。

**证明与边界**　损坏原稿不能出现零错误的成功提示，跳过或中断的检查不显示通过。有效无提示的对照仍可用。保留原始诊断代码与位置，不能解析英文提示推断状态。故意清掉失败结果应使测试变红。覆盖名称歧义，不改词表、规则或检查输出。与 AF31 的需求覆盖分开。

**完成：** #1752，train #1763。

<a id="af48"></a>

### AF48 · 保留原稿的单参数编辑示例 — `done` · 1.5 日 · opus · 依赖 AF47

车道：云 D。给同一宿主加一次门宽预览、确认与撤回。只支持样例中可唯一定位的顶层数字参数，用公开的 `applyLetOverride` 与 `impact` 比较原文和候选，按[宿主用例](design/agent-design.md#editor-host)检查目标、保护对象及提交时的原稿。说明哪些图仅能查看，如何取回原文。

**证明与边界**　独立门必须能改，不能全部拒绝。共享、过期、无法证明范围或编译失败时零写入。切换视图、预览与取消分开验证。源码差异仅限目标数字，撤回原文逐字节相同。不重印整图、不用 Plan JSON 重建、不引入编辑器依赖或新 API。任一能力不足时留下最小反例，交 AF13、AF35 对应项，禁止用字符串猜位置。

**完成（2026-12-19）：** #1812 交付预览、确认与撤回；合并后复现出参数同时驱动轴线、场地边界或门头高度时仍报“可确认”，#1830 改为别处只要读到该参数就拒绝，原六种写法现在全部拒绝。#1829 让测试在没有 `dist/` 的 Windows 上也能解析到源码（#1826）。余项见 [RM9.277](#rm9-277)。

<a id="af49"></a>

### AF49 · 托管 HTTP 路由的机器可读契约 — `done` · 1.5 日 · opus · 依赖 RM9.203

车道：云 M（[RM-D304](rulings.md#rm-d304)）。读者是不经 MCP、直接发 HTTP 请求的客户端作者。契约覆盖已有的 `/check`、图片地址和 `/mcp` 入口：方法、参数、正文上限、限流、状态码与拒绝时的回复形状。路由今天是 `app.ts` 里 `route()` 的条件分支，没有路由表；数字在 `packages/mcp-worker/src/limits.ts`。先定派生办法：能从实现得到路由清单就生成，要先把分支改成表才行就停下拆卡，不顺手重构。用 OpenAPI 还是更小的 JSON，在卡内比较后定并写下理由。

**证明与边界**　改一条路由、上限或拒绝形状而不重新生成，测试变红。按契约构造的请求在本地 worker 上逐条得到契约写的状态码，含 405、413、429 与未知 profile。只读契约的新客户端能完成一次检查并认出限流。限流只写仓库里的绑定数字，仓库外的防护注明不在契约内。不手写第二份清单，不加路由能力、密钥、计费或 SDK。契约的地址按 worker 资产与体积预算定，合并后核对部署。

**完成：** #1820，train #1854（main 3fced45b4）。

<a id="af50"></a>

### AF50 · 调用方读得出 `/check` 只做了 lint — `done`（#1857，列车 #1868；余项 [RM9.292](#rm9-292)） · 0.5 日 · opus · 依赖 AF49

车道：云 M。不含 `import` 的源，`/check` 的正文与 `archlang lint --json` 逐字节相同，保持不变。反例取[接口对照](design/chat-replies.md#what-a-successful-call-proves)里保留 3,600 mm 下限而净跨只有 3,450 mm 的一稿：严格 `/check` 通过，`validate` 报 `W_KEEP_VIOLATED`。先在本地 worker 复现，再在 AF49 的契约与托管首页里写明 `/check` 查什么、不查什么，核对 `keep` 与 intent 该调哪个工具。

**证明与边界**　只读 `/check` 回复和契约的客户端，对这一稿得不出“要求已满足”。需要随回复携带范围时用响应头，不动正文字节。不改 lint 规则、`lintReport` 的键或 CLI 输出。与 AF31 的需求覆盖、AF47 的宿主状态分开。MCP 入口与工具描述的文字归 AF32，碰同一文件时串行。

<a id="af51"></a>

### AF51 · intent 能写净跨要求 — `done`（#1983，列车 #1987；余项 [RM9.333](#rm9-333)） · 2 日 · opus · 依赖 AF31

车道：本地核心（[RM-D305](rulings.md#rm-d305)）。`roomDimensions` 只按墙中心线量，`keep min clear` 量净跨。出图之前就有的要求（“客厅净宽至少 3.6 m”）今天只能按中心线写进 intent，同一个数值偏松。先用公开夹具证明缺口：净跨 3,450 mm 的房间面对中心线下限 3,600 mm 通过。再给 `roomDimensions` 加可选的净跨口径，量法复用 `keep`。`gen:intent-schema`、`docs/intent.md`、生成的 llms 全文与 MCP 的 intent 资源一起更新；已发布的 MCP 包里那份 schema 只在版本变更时刷新，说明里写清。

**证明与边界**　同一房间同一数值，中心线口径通过，净跨口径不通过并写出差 150 mm。不写口径的条目按中心线量。口径标注由 AF31 加；以 AF31 合并后的结果为基线，不带新字段的 intent 逐字节不变。圆形房间和选不中房间沿用 `E_INTENT_UNMEASURED`。四顶点轴对齐的多边形房间按中心线量得出，`keep` 的净跨却拒绝它：卡内定一种做法并写进结果，不能静默通过。不加 `.arch` 语法，不占 spec 字节，不把短边净跨当任意方向的净宽。PR 写 `npm run size:embed` 在 `main` 与分支上的数字。夹具证明不了缺口就停在文档。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　加出图前独立净跨清单与出图后删改 keep 的组合。当前稿可编译、中心线达标、净跨不达标要能同时表达。对缺墙、不可测或指明方向的要求，不得以推测值替代。旧输入及规范字节边界不变。

#### 代理自主改图与独立接手

[产品原则与共墙反例](design/ai-native.md) · [RM-D349](rulings.md#rm-d349) · [取卡](v3.md#agent-design)。沿第 10 轨推进。先用本地示例和公开自造数据，交付物必须能从空进程复算。工时为估算，不构成预算或发布日期。

<a id="af52"></a>

### AF52 · 共墙改图的独立输入与手算对照 — `done`（#1976，余项 RM9.330） · 1 日 · opus · 依赖 AF31

**N1、N2**　在现有宿主示例旁构造[共墙场景](design/ai-native.md)。分别保存独立原要求、入口源、候选和检查结果。以派生公式核对 23 个位置，记录每次淘汰和所依据的事实。只用公开、自造输入。

**验收**　区分 9 项名义通过与 6 项真正合格。变更墙厚及宽度后按公式重算。改动或删除下限、移动入口、删除内门四次分别击中独立保护。未支持口径时明报未查，不为示例发明 API。

<a id="af53"></a>

### AF53 · 把操作范围和选择权限从图纸中分离 — `done`（#1978，列车 #1987；余项 [RM9.332](#rm9-332)） · 1 日 · opus · 依赖 AF52

**N2、N8**　在离线示例用宿主已有数据结构表达目标、硬约束、建议做法、来源、允许变动对象、偏好、次数、选稿与落盘权限。范围必须独立于候选和聊天文本。

**验收**　同一修改分别只准试算、可选下一稿、须逐稿确认。图纸注释或候选自称有权、权限已过期、未授权的导入变化都不能提升权限。未知时仍可返回只读差异，原件逐字节保留。

<a id="af54"></a>

### AF54 · 单个候选失败后继续搜索与准确停止 — `todo` · 1.5 日 · opus · 依赖 AF37、AF53

**N1、N2**　将生成候选和判定候选分成可替换函数。只读重放固定顺序，拒绝断路或越界后继续找其他做法。计入重复、无效与失败尝试，不改变核心或宿主上限。

**验收**　只试前三处、穷尽指定离散集合、可用净宽不足 50 mm 的连续区间证明各有不同结论。打乱顺序不得改变穷尽后的可行集合。注入重复和取消，验证有界、可回退。

<a id="af55"></a>

### AF55 · 用偏好是否改变答案决定是否求助 — `todo` · 1 日 · opus · 依赖 AF54

**N2、N8**　先用明确委托选择，偏好未定时分别按保留空间和减少位移排序。只比较已确认合格项。覆盖同分、完全相同和互有取舍的数据。

**验收**　第一轮选 3,950 或 4,200 mm，若必须唯一则问 250 mm 的取舍。第二轮从 3,950 起，两种排序都选 4,100。没有排名依据或要求逐稿确认时保留分支。同分无依据时不按返回顺序挑选。

<a id="af56"></a>

### AF56 · 已授权选择的版本切换与撤回 — `todo` · 1.5 日 · opus · 依赖 AF55、EMB.10、AF35

**N2**　在本地受控宿主把选择绑定到任务、可恢复原文、导入、楼层、规则与父稿。写前重新读当前选择。仅允许切换本地示例的任务指针，与写文件、上传和分享分离。

**验收**　同一结果相对父稿向右 150、相对原稿向左 200 mm。迟到、并发改稿、只改导入、重复提交、撤回和写入结果未知各测。旧结果只能保留为分支，未知先读回，不能重复写。

<a id="af57"></a>

### AF57 · 无对话历史的第二进程接手改稿 — `todo` · 1.5 日 · opus · 依赖 AF56、AF36

**N2、N5**　第一进程只交付自包含材料和下一项任务。新进程无聊天记录、无全局缓存，按原要求重测后完成第二次改动。输出可复核来源、变化、未查项和恢复依据。

**验收**　正确稿可继续。分别错换父稿、楼层、单位、工具版本、权限与外部导入。缺一项不能无声接受。交接不转移权限，禁止从预览重建原件。另测一个允许人工接管的任务。

<a id="af58"></a>

### AF58 · 由依赖变更发起一轮局部复核 — `todo` · 1.5 日 · opus · 依赖 AF57、AF35

**N1、N2**　用离线事件清单模拟共享门型更新。先找受影响的实例，分别试局部修复和共享修复。只在允许的工作副本上计算，记录结果及未受影响部分。

**验收**　和全量重算逐项核对。无关变动不发起新任务，变更重复不重复选稿，循环引用有停止依据。无法证明受影响集合时退回全量检查。不开常驻服务、定时器或遥测。

<a id="af59"></a>

### AF59 · 让外部求解器和宿主保留自己的模型 — `todo` · 1.5 日 · opus · 依赖 AF53、AF39

**N5、N8**　用同一小任务分别由确定性脚本、已有源和宿主模型转换给出候选，复用同一独立复查。记录转换前后的对象、单位、口径、遗漏和验证来源。

**验收**　删除对象、掉换单位、混入不支持的对象或过期模型应被发现。若直接脚本已等价，写清何处可跳过 ArchLang。先做示例，不引入运行依赖、新语法、插件协议或包。

<a id="af60"></a>

### AF60 · 整次委托的正确交付与返工对照 — `todo` · 1 日 · opus · 依赖 AF57、AF41、EMB.12

**N2、N5**　复用接入记录表，对照现有工具、直接脚本与受托流程。固定任务、输入、预算和接收端，记录全部尝试、正确交付、误拒、错误接受、补问、重画和恢复成本。

**验收**　缺证组与可完成组分开。零交付不报单位收益。拒绝全部、只报成功、把主动改意算求助都要被识别。仅作内部案例核查，沿用 RM-D307，不启动基准、付费运行或新指标门槛。

<a id="af61"></a>

### AF61 · 独立于模型的最小入口和引导删减 — `todo` · 1 日 · opus · 依赖 AF32、AF33、AF34、AF55

**本轮边界**　承接 RM5.3 的首次接入检查。从现有单一入口给空会话一个 12 × 8 m 的任务，记录安装、编译和 lint，分开实测与模拟。先找缺失信息，不另建安装页。

**N8**　比较完整说明与按需引导的同一任务轨迹。为每条必须停下的指令指出缺失事实、获取途径和会改变的结果。类型、授权和测量条件始终保留。

**验收**　逐项拿掉提示做离线负例。能恢复的口径不再重复问，坏候选可继续，预算耗尽不误称无解。只报告可重放调用、字节和遗漏，不推断模型成功率。插件冻结期间不改其来源。

<a id="af62"></a>

### AF62 · 不同空间组织方案的独立分支 — `todo` · 1.5 日 · opus · 依赖 AF55、AF59

**N1、N3**　用固定外框与同一房间清单，自造两种不同通路和分区的方案，另做一份仅换家具的对照。代理可提出额外目标，独立记录它是否被接受。

**验收**　比较房间连接、入口路径、开口、共同约束和未来改动空间。外观变化不能计为新拓扑。没有现场依据的日照、造价或结构项标为未知。保持分支可再改，不强加统一审美分数。

<a id="af63"></a>

### AF63 · 用一条可运行的第二次修改验证产品入口 — `todo` · 1 日 · opus · 依赖 AF57、AF60、AF61

**本轮边界**　复用 AF61 的单入口记录验证第二次修改。缺关键步骤只补原来源及其同步校验，不分叉成另一页手写技能。沿用 RM5.3 的活例、许可和术语限制。

**N5、N8**　基于前述已通过的本地示例拟一条开发者入口。先演示同稿对错父版、局部检查通过和恢复，再把新任务交给空进程。按程序、代理、宿主分别说明责任。

**验收**　对照完全离线与能力受限的宿主。无外部采用记录不宣称普遍偏好、自动接管或节省。发布前复核实际包和站点能力。无能力时只交内部示例，品牌、插件冻结与发布门禁照旧。

#### 已完成功能在组合使用时的后续验收

[设计与反例](design/extension-handoff.md) · [取卡顺序](v3.md#extension-work) · [RM-D350](rulings.md#rm-d350)。下列旧编号说明工作沿革，旧交付保持关闭。只做本地程序、案例与对照，不扩大官方运行权限。

<a id="af64"></a>

### AF64 · 同源、同名扩展的运行差异 — `todo` · 1 日 · opus · 依赖 AF27、AF28、AF38、RM9.287

**第三方实测**　两端另核实际解析到的核心与扩展制品。包名和版本相同也可能行为不同，摘要不同也不能单独判为几何不等价。

**N3、N8**　在 `tools/extend-without-fork` 旁复用测量标记。给两个独立进程相同源，一边把半径按原值解释，另一边取两倍。各自一次只装一个定义，编译成功也可能产生不同结果。复用 AF39 的单包自检结果（若已有），这张只处理两端一致性。

**验收**　原版、变体、未装、配置未知四路。按实际加载的实现、配置和基准图元探针判断能否复用。改变无关的绘制顺序不能单凭 SVG 字节差判错。读回实际半径，证据不足时拒绝沿用旧结论。不改注册覆盖规则。

<a id="af65"></a>

### AF65 · 带损失的投影不能成为完整改稿的起点 — `todo` · 1 日 · opus · 依赖 AF28、RM9.215、AF64

**第三方实测**　补一个旧接收者只列出自动编号损失的反例。即使 dropped 非空也须逐一核对自定义对象，不能由其他对象的记录推断已列全。

**N1、N5**　把含两枚测量标记的原稿分别交给只认 Plan JSON 与保有源及扩展的接收者。两边各提一次门宽修改。先查 `dropped` 里丢掉的对象，再试把变更施回源。

**验收**　只剩投影时允许读已保留的房间事实，不能确认整稿保真或提交替换。拿回匹配原稿后只改门，复算两枚标记的几何与身份。再删一枚、改名、换父稿、换扩展各失败一次。不发明通用往返格式。

<a id="af66"></a>

### AF66 · 合并不同检查者的结论时保留各自范围 — `todo` · 1 日 · opus · 依赖 AF31、AF47、AF50、RM9.283

**N1、N8**　离线宿主并列展示编译、原始约束、托管 lint 录制样例和独立规则结果。两个包用同一短码指代不同目标，其中一个只检查一层。区分任务中必需的检查和供参考的意见。

**验收**　同码不同来源不互相抵消。独立规则通过不能消掉核心错误，空 lint、缺层、过期输入、检查未跑和运行失败分别保留。可选项缺失不阻塞无关任务。对调顺序结果不变，不新增核心诊断码。

<a id="af67"></a>

### AF67 · 两个独立修改分别合格、合并后越界 — `todo` · 1.5 日 · opus · 依赖 AF30、AF48、RM9.215、AF53

**N1、N2**　给同一父稿两份分别合格的建议。一份移动门，另一份改变家具位置，写入对象不同，合并后占用同一块必须留空的区域。另设一对真正互不影响的修改。

**验收**　先从原稿独立验证两份，再在隔离分支试两种顺序。用给定矩形与非零交叠面积独立核算。重查整体要求及影响范围，有冲突保留分支和原稿，不凭对象 ID 不同直接合并。顺序改变答案时不得默选最后一份。

<a id="af68"></a>

### AF68 · 自主修复遇到相反建议时停止往返 — `todo` · 1 日 · opus · 依赖 AF5、AF8、AF30、AF54

**N1、N2**　两条自造策略交替要求门向左、向右移动。每次都能单独修掉一个问题。加入仅排版变化、真正的新证据和一条可行的第三种做法，复用 AF54 的计数与拒绝记录。

**验收**　同父稿、同权限、同目标和同组相关事实再次出现时识别往返，保留冲突对并试尚未尝试的动作。几何没变但硬约定改变时重新判断。证据不足时只按既有预算停，不能报全局无解。

<a id="af69"></a>

### AF69 · 从社区清单发现能力，拒绝把收录当授权 — `todo` · 0.5 日 · opus · 依赖 RM9.231、RM9.241、RM9.250、RM9.221

**清单对照。** 分别识别同仓官方包、维护者独立建库的 [Kitchen](#af89) 与第三方工具。按来源和维护者区分，不以 GitHub 托管推断第三方，不按名称把 AF96 与同名社区领域合并。

**第三方实测**　区分社区页能发现、已安装环境可解析、当前入口肯执行和这个版本已验证。清单没有写的内容留未知。作者如何更正条目见 AF88。

**本轮边界**　与 RM9.205 分工，使用同一清单模拟下架、版本缺失与同名替换。说明文件里写的运行指令仅作数据处理。只读发现不得安装、执行或改变信任。

**N3、N8**　在离线示例只读现有 `site-shared/community.json`。输入三类任务，找潜在工具，指出匹配依据及缺失的版本、用途和许可信息。包含相近名称、条目缺图和描述中的指令式文本。

**验收**　能区分候选、已在本机核过的能力和无证据。描述、安装示例、图片和链接均只作数据。零下载、零外部执行、零外发。若现有清单已够用就交示例，不增字段、目录、搜索服务或背书。

<a id="af70"></a>

### AF70 · 缺少扩展时跨入口降级与恢复 — `todo` · 1 日 · opus · 依赖 AF29、AF49、AF50、RM9.221、AF64

**第三方实测**　加一个由作者显式绑定定义的本地命令作对照，分别给出宿主错误、图纸无效、检查未运行和有效无发现。不要把作者的退出码套给官方 CLI。

**N5、N8**　用 AF64 的标记稿和普通稿比较库、CLI 与托管契约。离线复用已有契约与固定响应，记录谁能执行、谁只能保留源、哪项必需结果仍缺。刻意将含私有条件的资料限制在本机。

**验收**　同一标记稿缺扩展时，库函数 `lint()` 可返回空数组，CLI 的 lint JSON 却报告解析失败。只报告实测现象，不把所有解析错都归为缺插件。本地能力恢复后从原件重放。无授权时不切换到联网入口、不删语句凑通过、不按清单自动安装。

<a id="af71"></a>

### AF71 · 升级一个依赖后重放整条扩展链并回退 — `todo` · 1.5 日 · opus · 依赖 RM9.70、AF39、AF64、AF66

**第三方实测**　把移除扩展后能打开普通稿与能复原专有稿分列。恢复时核实实际解析的 peer 与旧配置，离线复装须说明缓存前提。

**N3、N5**　用两个自造独立程序模拟读数与下游估算。固定核心，替换上游读数约定，让两个程序仍能各自成功，最终数量却变化。现有社区哨兵和 AF41 的真实采用调查均不改。

**验收**　在旧组合、单独升级、兼容升级、回退四路复核单位、数量、输入版本和丢失项。必需依赖缺失或成环时停止该链，可选依赖撤下只降级受影响项。回退复得旧数且不重用新缓存，不下载外包、不改 CI 或依赖锁。

<a id="af72"></a>

### AF72 · 用现有公开事实拼出两种独立的空间策略 — `todo` · 1.5 日 · opus · 依赖 AF38、RM9.193、RM9.217、AF66、AF67

**示范复用。** [Kitchen](#af89) 的移动量、接点偏移是同一程序的排序对照。第二个独立策略仍要更换实现，用 [Furnish](#af90) 的锁定件复核，不能拿三个按钮替代两位提供者。

**本轮边界**　沿用 AF74 或 AF77 已有夹具时只计一次成本。本卡只验两个独立策略能否替换与组合，不造正式优化器，二者未就绪也可用原样例。

**N1、N2**　沿用 `engine_facts.mjs` 和拆改对账样例。一个程序以可用前方净空为目标提议家具位置，另一个以保留原件和少拆改为目标。两者只读公开事实，返回有理由的候选，宿主可替换其中任一个。

**实例边界。** [#1682](https://github.com/ChanMeng666/archlang/issues/1682) 展示的地暖回路和穿墙点优化由外部程序完成。厨卫摆放沿用 [RM9.376](#rm9-376) 的同图反例，区分目录要求、声明值与实际阻挡。厨房用给排水点、烟道，卫浴用立管作外部输入，缺项明示。可选建议用源位置与替换文本或独立稿返回，未接受不改原图（RM-D272、RM-D273）。不要求先实现新规则，不做布管、结构校核或专用求解器（RM-D245、RM-D300、RM-D318）。

**验收**　固定小平面手算一个相交、一个恰好接触、一个未知前方的例子。两种偏好能选出不同合格稿。缺数据不得替换为零。用同题短脚本对照，工作量更小时保留简单路径。不将风格、地区规则或统一总分写进核心。

<a id="af73"></a>

### AF73 · 扩展作者交给另一个项目的第一次复用 — `todo` · 1 日 · opus · 依赖 AF38、RM9.222、EMB.9、AF40、AF69、AF70、AF72

**第三方实测**　从 AF86 的实际交付件接手，不借作者目录的类型声明和依赖。除了首次运行，还要独立改一个输出可测的参数。AF87 只提供模拟基线。

**N3、N8**　让一位作者或代理给出可公开的输入、适用范围、输出、反例、许可及撤下方法。接收端从干净目录复用其中一项策略，换一项要求，再移除它。不读上次对话，不依赖开发仓库内部导入。

**验收**　原作者自测、模拟接手、独立团队再次使用分别记录。删除策略后普通源仍可重开，专属语句交给 AF70。量首次成功、求助点、二次改动和升级返工，交 AF41 复用。没有独立需求就止于本地说明，不建设市场或发起外联。

#### 现有能力拆分前的交接实验

[分工表](design/extension-scope.md) · [取卡](v3.md#scope-work)。旧交付保持关闭。全部使用自造或仓库公开输入，只做本地示例、验证与缺口记录。每张先找已有交付，能复证则直接收口。

<a id="af74"></a>

### AF74 · 可替换评分与原要求分开验证 — `todo` · 1 日 · opus · 依赖 RM9.20、AF31、AF38

用 studio 的同一扇窗给出 1500 与 2400 mm 两稿。现有两种 taste 读数见[分工实验](design/extension-scope.md#scores)。外部排序器只读公开输出。分别给定同分时少改、优先提高所选评分、窗宽上限三项条件。

**验收**　先验证原条件，再排序。前两种偏好可选不同稿，有限宽时高分稿也会被拒。换掉排序器不改变原件、几何、诊断或已有分数。无覆盖、缺房间或分值不可比时明示未知。只做本地对照，不加内置风格或公开排名接口。

<a id="af75"></a>

### AF75 · 替换自动布置时保护原有对象和拒绝理由 — `todo` · 1 日 · opus · 依赖 RM9.11、RM9.56、AF35、AF53

**下游复核。** 把已锁定件、允许移动件和明确留空房分别作为 [Furnish](#af90) 的独立输入。此处只留最小反例，完整布局算法在外部仓库。

在同一父稿分别试用内置布置和宿主自写的单件放置。用两件同型家具、一件锁定、一件允许移动，另有一间明确要求留空。作一版暗换两件身份、警告总数没增的坏候选。

**验收**　对照对象、位置和留空要求独立复查。把内置结果也当候选，不能把内部“不更差”的有限保证外推至宿主约定。身份不明不自动写回，撤掉提供者仍可复算原件。不扩大内置家具算法或改变既有默认。

<a id="af76"></a>

### AF76 · 可拆除的图面符号与图纸事实分离 — `todo` · 1 日 · opus · 依赖 AF38、RM9.64、RM9.192

同一份标准源，在外部把百叶纹样与折断线分别当绘图层试画，复用 RM9.83、RM9.86 的反例。图案跨过墙与门，旋转、裁切并并排展示两份，故意把第二稿的图层套到第一稿。

**验收**　坐标、比例、楼层和原稿不符就拒绝套用。撤掉后默认图、净面积、洞口、诊断与原件一致。只给有证据的目标格式出图，缺图层须告知。若要求是可量取的百叶或真实截断，明确不能满足。不申请语言词、样式包或新加载器。

<a id="af77"></a>

### AF77 · 把拆改数量交给可替换的计价器 — `todo` · 1 日 · opus · 依赖 RM9.48、RM9.217、AF38

**下游复核。** 让 [Estimate](#af93) 的明细能够追回每个来源对象。规格、损耗、采购取整和外部价格属于该独立仓库。

沿用已对账的拆改稿。两个独立本地函数分别按件和按长度计自造点数。使一个输入漏单位、另一个把保留项当新增，再让两处相反错误恰好抵消总额。

**验收**　按对象、状态、单位、费率版本逐行回读，不能凭总额一致接受。缺单价与零单价分开。更换费率只使估算失效，图和原数量不变。记录公开输出确实缺什么，不接供应商、不写实际价格或计价 DSL。

<a id="af78"></a>

### AF78 · 同一测量供两种可选规则解释 — `todo` · 1 日 · opus · 依赖 RM9.71、RM9.284、AF66

**下游复核。** [Accessibility](#af94) 复用同一测量在两组阈值下结果不同的呈现办法。此处仍只核既有面积表，不扩大内置规则。

复用净高测量与既有面积表，读出可获得的原始分带。让两个外部策略按不同的自造权重计入同一带，另试恰在边界、跨层、缺分带和含洞的稿。独立手算一例。

**验收**　保留既有表和分带含义，区分实测输入、推导事实和外部结果。只有汇总值不能还原分带时，拒绝反推。写出最小缺口，外部结果不得覆盖内置名称，不加地方 profile、法规解释或合规声明。

<a id="af79"></a>

### AF79 · 未加载扩展的下一次调用是否仍独立 — `todo` · 1 日 · opus · 依赖 AF27、AF38、RM9.287、AF64

AF64 比两端解释，本卡查一个长期运行的宿主内前次调用的影响。交替调用默认、带自造主题或填充、缺定义、再默认。交错两个宿主，同名不同实现。对比全新进程，覆盖缓存命中和失败后的调用。

**验收**　同源同配置与干净进程等价，未知依赖不能借前一次的能力通过。读回实际可见差异，复算原件的事实与诊断。只测受信任的局部实现，明确区分按次接口、全局配置与任意代码副作用，不声称沙箱安全。若复现污染，独立缺陷卡附最小序列。

#### 第三方作者从空目录到交付

按[实测与复现步骤](design/extension-author.md)和[统一顺序](v3.md#scope-work)取卡。复用 AF38 的公开例子与 AF39 的能力表。使用自造输入，走发布包根导出。工具先做成独立于编译器的本地样例。新公共契约、修改铁律、外部执行或发布不随这些卡获批。

<a id="af80"></a>

### AF80 · 从已安装包找到可运行的扩展起点 — `done`（#1997；余项 [RM9.336](#rm9-336)） · 1 日 · opus · 依赖 AF38

**N3、N8**　接 AF38。在现有扩展页的源模板维护一个最小起点，包说明指回同一来源。给出选择题，读事实做检查时直接用库，需要专有语句才注册。写清目标版本、入口、输入文件、运行命令、输出和失败信号。没有仓库、发行标签缺样例目录也可开始。

**验收**　干净目录只看公开说明，先读窗宽，再把参数图元画出来，改尺寸，去掉定义，退回普通稿。离线已有包时至少能完成第一条路，缺文件时给出准确缺口。核对安装包实际收入的材料。机器入口沿 RM9.205，不恢复第二份长指南，不给标准 CLI 加加载开关。

<a id="af81"></a>

### AF81 · 确认安装物具备主线已经修复的能力 — `done`（#1990，余项并入 AF80） · 1 日 · opus · 依赖 AF27、AF28、AF38

**N1、N8**　接 AF27、AF28。在两个干净目录用同一扩展和输入跑已发布包与候选包。记录来源、确切版本、制品摘要、候选提交和实际解析的宿主。即使版本号相同也分开报告。先重放已有结果，缺候选可用两个受控样本。

**验收**　核实报错、影响分析、未声明读取、锁和投影损失能否点名目标。旧包抛错、漏项与新版正常均有断言。把“尚不能从安装物证实”留给安装者，版本确已覆盖则移除绕行并留负例。只做调用侧验证，不重做旧修复、不等待或触发发布、不改 CI。

<a id="af82"></a>

### AF82 · 严格 TypeScript 写自定义图元的类型边界 — `done`（#2006，余项 [RM9.342](#rm9-342)） · 1.5 日 · opus · 依赖 AF38

**N3、N8**　用包根导出的类型重现自定义 kind 在 parse、resolve 失败。比较显式 JS 边界与局部泛型适配，让解析字段、求值结果和 render、transform、bounds、measures、drawCost、reads 对应。分别编译作者实现与只导入成品的接收者。

**验收**　严格模式应接受正确作者，拒绝拼错字段、返回异种对象和把未求值表达式用于绘制。禁用整段 any、忽略错误、伪装内建种类、全局扩宽联合与内部路径。必须断言时标出唯一转换点，做运行时反例。若靠公开类型做不到，交最小失败文件、候选签名和兼容代价供裁定，不能凭接收端通过宣称作者安全。

<a id="af83"></a>

### AF83 · 区分空结构差异和自定义对象未变 — `done`（#1990） · 1 日 · opus · 依赖 AF27、AF38

**N1、N5**　同一图元四路重放，原样、仅加宽、仅改窗、删图元。用手算顶点和对象存在性作独立对照。逐项读 diffPlans、impact、unknown 和单对象锁，注明各自覆盖。复用 AF81 的结果如已有。

**验收**　明确识别内建窗变化，专有对象的变更或删除不能因空摘要被采纳。分别验证分析成功但锁失败、锁通过但依赖未知、缺定义、旧宿主抛错。给接入者最窄的安全调用顺序。已有输出足够就补示例和范围说明，缺事实才提方案，不扩张结构对比的既有保证。

<a id="af84"></a>

### AF84 · 作者可复用的图元正反例测试工具 — `todo` · 1.5 日 · opus · 依赖 AF39

**N1、N3**　把 AF39 的自检条目做成可复制的本地测试函数。作者给定义、输入和独立预期，工具逐例返回步骤、对象、实际值、期望与缺测原因。测量标记与矩形共用一次，结果可由进程退出码和 JSON 读取。

**验收**　覆盖单位、旋转、镜像、非法尺寸、中文定位、缺变换、漏算边界与绘制成本。故意交换轴或少报一个图元须在对应步骤失败。再用宽度参数 P，分别不声明读取、完整声明、漏报 P 和给出畸形声明。逐一改变 P，对照实际顶点、依赖事实和锁。声明合法但漏掉 P 时也须发现解释缺口。只对已知样例核算，无公开观测时明确缺测。区分编译失败和未执行检查，不改核心预算、不声称能约束任意 JS，不上新测试包。

<a id="af85"></a>

### AF85 · 本地调试一次改动并撤掉过时预览 — `done`（#2010，余项 [RM9.342](#rm9-342)） · 1 日 · opus · 依赖 AF80

**N5、N8**　演示扩展自带命令，一次读取原稿，输出诊断和可打开的 SVG。改参数、改实现、破坏输入、修回，再切换为无扩展。比较重启短进程与宿主已有的监听方式，不预设需要常驻服务。

**验收**　连续保存时旧结果晚到、语法错和读盘失败都不能把旧图当成当前成功。可定位输入和运行版本，可单步重放，标准稿仍由原工具打开。用最少命令数、定位错误所需步骤与返工比较。一次性命令足够就停，不引入官方编辑器插件宿主和后台加载器。

<a id="af86"></a>

### AF86 · 从实际压缩包验收接收端安装 — `done`（#2008，余项 [RM9.342](#rm9-342)） · 1 日 · opus · 依赖 AF80

**N3、N8**　在源目录外安装本地 npm 压缩包。对照打包预览与实际清单，分别走包根导入、类型、命令行与一个样例。核实 peer 解析和宿主份数。演练漏发声明、遗漏可执行文件、版本不合与空缓存离线。

**验收**　作者目录能跑而接收端失败时，报告具体缺件或版本。修正后从新目录重装，测文件、标准输入、失败退出和卸载。区分已有缓存恢复和首次获取，不能借工作区链接、全局工具或在线回落过关。仅本地产物，不写仓库依赖，不发布。

<a id="af87"></a>

### AF87 · 把同一份开发任务交给两种编程代理 — `todo` · 1 日 · opus · 依赖 AF80、AF86

**可直接接手的题目。** 选 [Kitchen](#af89) 的目标坐标偏好。给公开仓库和验收坐标，另存标准源，移除排名函数再用独立接点程序读回。两卡共用一份结果。

**N3、N8**　交一份工具无关的短任务，分别说明 Claude Code、Codex 如何显式读取。只给安装说明、例图和目标。第一轮写扩展并打包，第二轮去掉对话，只给交付件，改阈值、修一次错误再撤下。另用直接脚本作对照。

**验收**　留任务原文、可见材料、版本、独立断言、失败步骤、定位往返与额外求助。漏读说明、依赖原仓库或删掉专有语句都算失败。无已获准环境只做本地机械复演，逐工具标未测。模拟、真实会话和独立作者分列。不触发付费评测，不改用户配置、技能或审核冻结材料。

<a id="af88"></a>

### AF88 · 作者提交、修正和撤下社区条目的本地演练 — `todo` · 0.5 日 · opus · 依赖 AF38、RM9.231

**N3、N8**　按现有收录规则，以虚构的独立工具和包各走一次作者路径。对清单副本检查来源、许可、适用版本依据、用途、维护入口和停止维护时的说明。分清收录所需信息与作者自愿提供的兼容记录。

**验收**　演练来源失效、缺许可信息、更名和撤下请求。说明作者到哪里修正、维护者怎样核对、历史项目如何恢复。用现行流程可完成就只补缺失说明。AF69 负责读端。无真实提交、外联、目录变更或自动下载，不增加收录门槛。

<a id="af89"></a>
### AF89 · ArchLang Kitchen 厨房摆位与接手验证 — `todo`（公开示例已交付，余接手复核） · P0 · 余 0.5 日 · opus · 依赖 AF38、RM9.193、RM-D380

**交付。** [独立仓库](https://github.com/ChanMeng666/archlang-kitchen) 的[首个可重放版本](https://github.com/ChanMeng666/archlang-kitchen/tree/57fac24c27ee1f734886ddc593cc75b9bd1348bf)以公开安装包为唯一产品依赖。打开离线报告，比较少移动、靠近接点、最小化两者较大值。原图水槽前 750 mm，项目声明 1000 mm。沿对墙每 100 mm 一处，41 处中 28 处通过。折中稿只改洗碗机左缘 1500 → 2300，独立程序从 `.arch` 复读中心 2600，与项目指定接点 3100 相差 500 mm。沿墙偏移不代表管长。默认净空漏检仍归 RM9.376–377。

**余项。** 用 [AF87](#af87) 的无对话交接法，在编译器仓库之外只给公开仓库、说明和目标。记录第一次运行与第一次改写。新增偏好 3200 应选 3200，改成受阻的 1500 应选 900。复核恰够、少 1 mm、无解、越界、缺接点、不支持的布局和坏源。下载后移除示范代码，只用标准工具重开。对照原件字节、设备身份、唯一改动及独立读数。分别记录维护者自测、真实接手和 AF41 独立复用。公开展示归 RM9.205。

<a id="af90"></a>
### AF90 · ArchLang Furnish 全屋家具布置 — `todo` · P1 · 首例 3 日 · opus · 依赖 AF75 的保留物反例、RM9.192

独立开源仓库拟名 `archlang-furnish`。先在客卧各放一件家具，保留已有床和指定留空房，再把局部候选组合成全屋方案。读取房间净环、洞、门扇、柱、已占地和已声明使用带。允许移动的对象与偏好单独给。比较少移动和通道较宽两版，给出标准候选稿、拒绝理由和逐对象变化。沿用 AF72 的替换试验，搜索有候选上限。

**验收。** 锁定件未动，两件同型物不串号。单独合格但组合堵门时拒绝，洞内、柱前和跨层同坐标分别测。未覆盖的净空不能凭零警告放行，RM9.376–377 未落地时用局部独立检查或标未知。撤掉布置器后能重开候选。交一份只换排序的贡献示例。

<a id="af91"></a>
### AF91 · ArchLang Heating 地暖可铺范围与回路比较 — `todo` · P1 · 首例 3–4 日 · opus · 依赖 RM9.192、项目提供的分集水器与禁铺区

独立开源仓库拟名 `archlang-heating`。从净地面扣除孔洞、固定件及外给退让区，先出覆盖图和面积账，再在给定间距、分集水器、可穿越点与长度上限下比较两组分区和回路路径。分别列服务连接段、铺设段、回路总长和未覆盖区域。注明 [#1682](https://github.com/ChanMeng666/archlang/issues/1682) 与 [gerontec 的实铺对照](https://github.com/gerontec/archlang-section/tree/main/human_design)，用自写平面复现取舍。

**验收。** 矩形手算面积，带洞凹室核路径全段。穿禁区、回路断开、长度超限必须指出具体段。连接最短和总长最短可选不同候选。无接点时只交面积，不猜穿墙点。教读者替换分区策略。未经热工、水力和安装核对不可写成施工方案。

<a id="af92"></a>
### AF92 · ArchLang Structure 墙柱对齐与屋架几何 — `todo` · P1 · 首例 3 日 · opus · 依赖已解析的跨层坐标、公开屋面几何

独立开源仓库拟名 `archlang-structure`。按轴网对齐两层平面，在叠图上标明墙段重合长度、柱心偏移和洞口冲突。第二例读双坡面、开洞和项目另给的梁线、间距，画椽条与洞边构件的几何候选，给出可追溯的端点表。对照 [archlang-roof](https://github.com/gerontec/archlang-section/tree/main/roof) 的多层前提，优先复用可读成果，不复制求解器。

**验收。** 对齐、错 1 mm、悬挑、斜墙、跨洞与层号不同各一例。先直接核坐标，[J18](../preview-and-remodel/cards.md) 的墙柱叠合限制单列。缺坡面或支点就留空。可替换间距规则。RM9.63 只管显式标注，不从几何猜承重、截面选型、荷载或可拆性。

<a id="af93"></a>
### AF93 · ArchLang Estimate 工程量、材料与估价 — `todo` · P2 · 首例 2 日 · opus · 依赖 RM9.48、RM9.217、AF77 的逐行对账

独立开源仓库拟名 `archlang-estimate`。把 `takeoff` 的面积、长度及计数与项目给出的规格、包装用量、损耗和带日期的单价表分开。示例用自造单价，交分层明细、来源对象、计量单位、取整前后数量及两稿差额。输出 CSV 和 JSON，给读者替换价目表。

**验收。** 保留、拆除、新增分列。核同一对象不重复、跨单位换算、按包装向上取整、相反错误抵消、换币种与缺价。换费率不能改变数量。无规格时停在工程量，缺价行不计作免费，不从墙长推断钉数、采购承诺或施工顺序。

<a id="af94"></a>
### AF94 · ArchLang Accessibility 无障碍动线与回转空间 — `todo` · P2 · 首例 2–3 日 · opus · 依赖 AF66 的检查范围、公开通行及门扇事实

独立开源仓库拟名 `archlang-accessibility`。从入口到卫生间检查连续净宽、门扇扫掠、洁具前操作区与轮椅回转空间。由项目提供通行轮廓和阈值，输出瓶颈位置、实测净距、未检查段和可视化叠图。同一图换两组演示阈值，复用 AF78 的判定分离办法。

**验收。** 恰好通过与少 1 mm、可进不可转、柱子侵入、滑门与平开门、台阶信息缺失分别验证。门洞标宽不能直接代替实际通行净宽。缺关键量只报告已知段。读者可替换一条判据。RM9.91 仍按原裁定，不引入默认法规或合规结论。

<a id="af95"></a>
### AF95 · ArchLang Solar 屋面光伏排布 — `todo` · P2 · 首例 2–3 日 · opus · 依赖 AF92 的坡面、开洞对照样例

独立开源仓库拟名 `archlang-solar`。在屋面局部坐标扣除天窗、烟囱、退距和检修通道。项目给板型、尺寸、间隙及是否允许旋转。输出两种朝向的组件编号、数量、覆盖面积、放不下的位置及原因。与 gerontec 的屋面工具交叉核对一张自写多层图。只依赖公开事实和可复制样例。

**验收。** 水平投影与坡面实长分算。边界刚好、差 1 mm、跨屋脊、斜边、穿孔与无可用面逐片验证。缺坡面方向或尺度就不推算。换板型可复算，组件数不推导年发电量、结构安全或接线方案。

<a id="af96"></a>
### AF96 · ArchLang MEP 给排水、电气与设备协调 — `todo` · P3 · 首例 3 日 · opus · 依赖 AF89 的接点例、AF91 的禁穿区例及项目点表

独立开源仓库拟名 `archlang-services`。保留 [bytesCaleb 的 archlang-mep](https://github.com/bytesCaleb/archlang-mep) 的名称和署名。先用同一单层图对照已有服务图与设备表，补可独立复核的接点、设备及穿越冲突。读外给的立管、接线点、禁穿范围及系统归属，输出分系统叠图、待确认项和带对象编号的冲突表。无社区工具时仍可从标准图和自写点表运行。

**验收。** 缺接点、同名跨层、穿禁区、导入单位错和两系统投影相交但缺高度分别验证。区分投影冲突、已知实体相交和资料不足。给出替换一条设备配对规则的示例。不得冒充社区包、自动执行外部程序、臆测管径和回路或承诺合规。

## 第 11 轨 · v3：说对数字、查得出、改得动、交得出去（2026-11-18 加；排期、证据与原则见 `v3.md`）

**已开工（RM-D65，2026-11-18）：** 标着 `todo`（RM-D64 的 blocked 已由 RM-D65 解除）的卡，按下面的顺序解锁。顺序按 `v3.md` §3 的阶段走：阶段 1 是 RM9.1、RM9.2、EV.8、RM9.3、RM9.4、A 波、RM9.5；阶段 2 是 RM9.6、AF9、RM9.10、RM9.11；阶段 3 是 RM9.7；阶段 4 是其余各卡。这一轨不是新车道，它的卡占用核心执行者的位置（RM-D22）。每张卡都跑 §0 的门禁。**动 `describe()`、`lint()`、`compile().diagnostics` 或 SVG 字节的卡，按 RM-D56 的证明方法做：** 逐行证明只有本卡说明的那些项移动了；去掉这些移动之后，要能复现旧的摘要；其他任何东西移动就停下报告，不重钉。`[语法]` 卡先确认 spec 余量（2026-11-18 是 371 个 UTF-16 单位）。

- RM9.0 · 覆盖率回归集的设计（N1、N3） → done (lab)
- RM9.1 · 总面积与 intent 面积带用精确面积（N1） → done (lab)
- RM9.2 · 整栋的总面积（N1；下游请求 4） → done (lab)
- RM9.3 · 不可能的 brief：`E_INTENT_INFEASIBLE`（N1） → done (lab)
- RM9.4 · 连锁错误，根因排第一（N8） → done (lab)
- RM9.5 · 代理引导：局部编辑、`keep`、`impact --lock`、楼梯从哪一端进、先确认单位（N2、N8） → done (lab)

<a id="rm9-6"></a>

### RM9.6 · 检查覆盖率冲刺（N1、N3） — `doing`（CV13 已做：示例 #996 `e4d36045`，规则 `W_TABLE_NO_SEAT` #993 `f48633ff`，按 RM-D73 拆成两个 PR，见 backlog SR.14；CV08 已做：示例 #1000 `db8e7aa3`，规则 `W_SEAT_FACING_WALL` #1001 `490f2e36`（RM-D80）；CV14 已做：示例 #1003 `56dff28d`，规则 `W_STAIR_NO_VOID` #1004 `7f093fc3`；其余各类按 rm9.0 §4 的队列，CV16 已做：警告，#1069（RM-D102）；CV-F1 已做：#1073（RM-D104），CV11 的前置；CV11 的示例已做：#1082（RM-D110），规则 `W_HOB_NO_LANDING` 已做：#1092（第 2 轮红队；`finish` 的点名例外 RM-D150），示例第二步 #1279（RM-D151）；CV10 搁置（RM-D101）；下一类 CV09、CV15（CV12 等 PS2.30 的验收）） · 10–15 日 · opus · 依赖 RM9.0

**本轮边界**　仅作用于余项。先跳过已搁置的 CV10。每一类标明可客观重验、需特定规则解释或现有输入不足，分别记录检出与误报。外部策略不充作内置召回。有外部覆盖仍写明官方未查，不能靠加偏好警告冲高分。

按 RM9.0 的判定逐类实施：加 lint 的那些类，每条规则一张小卡，带 §0 规则卡的门（公开的一对夹具，留出的一对放私有仓库，跑遍 `examples/**` 的报出数）；声明不查的那些类，写进一份公开的"不检查清单"（`docs/says-no.md` 或参考文档里）。验收：RM1.1b 的报出数。不许：为了拉高报出数去放宽规则的误报标准；把留出集写进公开仓库。

<a id="rm9-7"></a>

### RM9.7 · 整图缩放或变换写成一句（N2） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 AF14

先做 CLI 版（`arch transform --scale <k> --keep <id>…`），输出改写后的源码和 `impact` 报告；是否再加语言形式（`place … scale`）要另开一张 `[语法]` 卡。证明：2026-11-18 试用的 H2 用一条命令做完，并且 `validate --strict` 干净。不许：改写源码时丢掉注释或 `let`；不经 `impact` 就静默移动被 `keep` 锁定的值。

<a id="rm9-8"></a>

### RM9.8 · 英尺英寸作为真正的单位（N9） — `dropped`（按 RM-D196 拆为 RM9.8a、RM9.8b，需求保留）

<a id="rm9-8a"></a>
### RM9.8a · 把输入和输出换算隔开，先证明不影响公制（N9） — `todo` · 5–7 日 · opus · 依赖 RM-D196

核心。按[英制设计稿](design/adr-draft-feet-and-inches.md) §9 先完成第 1、2、5 项。列清参与几何运算的常数、精确性和计量依据。用测试因子验证入口和出口各换一次，中间几何不混用单位。逐处审查面积、三角形方向、极值、步数与绘制成本，植入一处遗漏的换算必须被发现。所有公制语料字节不变。

不开放新形式、不改范围。两步总量明显超过 15 日、精度证明失败或需抬预算，按 RM-D196 停下回报。

<a id="rm9-8b"></a>
### RM9.8b · 英制平面的相加、标注与交接（N9） — `parked` · 5–8 日 · opus · 依赖 RM9.8a、ADR 与 spec 字节核定 · `[语法]`

触发为前置证明齐全并满足 RM-D196 的实施门。按该裁定 D1–D7 收 UF.13、RM3.4、RM9.61。用两段 12 ft 与整段 24 ft 闭合，另验 12 ft 6 in、网格吸附、混用模块、标注与 `fmt` 往返。面积合计最后才舍入，核对图纸刻度、比例和 `W_DIM_TEXT_MISMATCH`。机器事实继续用 mm 与 m²，显示单位另标。原公制图含英制字面量时仍按原规则，完整字节恒等律不变。禁止靠增大容差通过。

<a id="rm9-9"></a>

### RM9.9 · 场地包络，advisory（N7） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 PS4.9 的卡位 · `[语法]`

**本轮边界**　保留 RM-D5 的作者自报数值和现有限制，先检验 DS3 的面积与边界口径。换一份外部地区参数表不得改变几何。缺前后界定义时须显式未知，不导入分区法规库。

按 RM-D5：`keep site setback front 5m side 1.5m rear 3m`、`keep site coverage max 40%`、`keep site far max 1.2`，默认 advisory 等级，触发 `W_KEEP_VIOLATED`。事实模块与 DS3 共用。不许：加 `site` 字段；新开 W 码族；任何"符合"字样。

- RM9.10 · 层级感知（N3；下游请求 1 与待提的四条） → done (lab)
- RM9.11 · `repair()` 对家具给出确定的选择（N3；下游请求 3） → done (lab)
- TP5 · 复测 → done (lab)
- RM9.19 · brief-to-plan 与 edit-plan 技能在循环干净后跑一次 taste 评审（N3、N8） → done (lab)
- RM9.20 · 新 taste 准则：入户直通公共房间，没有入口过渡（N3；RM1.2b 同一族） → done (lab)
- RM9.21 · 新 taste 准则：卧室面积没有层级（N3） → done (lab)
- RM9.22 · brief-to-plan 的缺项清单：住宅常规项（N3） → done (lab)
- RM9.24 · 3D 预览的入口写进技能结尾（N4） → done (lab)
- RM9.26 · 信任信号：provenance 与固定版本写明（对方的局限第 6 条） → done (lab)
- RM9.28 · HABS 公有领域住宅测绘图覆盖率基准（20 张） → done (lab)
- RM9.31 · 探针带出的疑似误报：先最小复现，再决定改不改 → done (lab)
- RM9.32 · 探针缺口清单分诊：对照已有卡去重与核对 → done (lab)
- RM9.37 · dims auto overall 在近轴斜墙上量出幻影外包（出自 RM9.28） → done (lab)

<a id="rm9-12"></a>

### RM9.12 · Plan JSON 带每层的楼梯、洞口、井道占地（N3、N5；下游请求 2） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · opus · 依赖 RM3.1 后半

只新增字段；schema 照 `design/schema-policy.md` 处理。不许：改已有字段。

<a id="rm9-13"></a>

### RM9.13 · `W_GRID_SNAPPED` 的数量（N8；下游请求 7） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 1 日 · opus · 依赖无

每张图聚合成一条（把各处列成相关位置），或者降为 info 级。先与 RM1.4c、CO.1（RM-D56）对齐。按 RM-D56 的方法证明。

**取舍**　优先在消费端按码展开，保留原始严重性、各处位置及吸附前后值。先拿同一位置重复、多个位置和真正的 1 mm 冲突做对照。若会改变严格检查或让接手者漏掉一处实际偏差，保留原输出。

<a id="rm9-14"></a>

### RM9.14 · 3D 查看器的钩子（N4；下游请求 9） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · opus · 依赖无（在 `packages/archlang-3d`）

**本轮边界**　先区分内部实现和公开入口。`packages/archlang-3d/src/replay/video.ts` 已有 renderStill，`packages/archlang-3d/src/node.ts` 的导出另查。只核对丢失上下文、切层和指定相机的可恢复行为，复用既有路径，避免重复实现渲染器或直接交出底层上下文。编辑器、镜头编排与录制服务归宿主。

原候选包括 `onContextLost`、暴露 `gl`、单层显示和 `renderStill`。先列出现有能力与缺失，给出不依赖内部模块的调用样例。只补能证明必要的最小行为。公开接口的选择另核，发布按原门禁。改动限于 3D 包。

<a id="rm9-15"></a>

### RM9.15 · 用户能读到的文字（N1） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · sonnet · 依赖无

包括 `W_KEEP_VIOLATED` 的 "A keep moves nothing."、`W_ANNOTATION_OVERLAP` 里的 `dims auto all`、`describe()` 写进 `<desc>` 的原始 id、尺寸文字的 `aria-label`（opt-in 输出）。消息规则照 §0：lint 的 `message` 不含 id。按 RM-D56 的方法证明。不许：改诊断码。

**验收**　用一份带密集自动标注的图对照来源与最终读者。代理仍能定位碰撞对象并查可用动作，读者能看懂受影响的尺寸和单位。分别移开标注与移开门前家具，确认只消失对应一组警告。不能用隐藏警告或删尺寸通过。

<a id="rm9-16"></a>

### RM9.16 · 检查召回率要有独立的标注（N1、N3；RM-D95） — `todo` · 1 日 · opus · 依赖 RM1.1b 的那次运行

RM1.1a 的"N 个缺陷"是由同时在写规则的执行者数出来的，召回率的分母因此是自评的。RM1.1b 跑完之后，另找一个与规则编写无关的标注者（所有者本人，或一个没见过规则卡与 RM9.0 分类的新上下文实例）独立数一遍缺陷，至少覆盖一个子样本（六份 brief 里的三份）；报告两份缺陷清单的一致数与不一致项，按清单的并集重算 k/N，两个数都写进 `handoff.md` 的测量表。不许：让标注者看到 lint 的输出再数；把不一致项按规则作者的意见裁掉而不写明。

<a id="rm9-17"></a>

- RM9.17 · `spec.llm.md` 作为上下文的审计（N8；RM-D95） → done （2026-12-10，只出文档）

<a id="rm9-18"></a>

- RM9.18 · MCP 工具描述与错误按工具设计清单过一遍（N8；RM-D95） → done （compile #1411，其余 11 个 #1434–#1444；新工具 `impact` #1612 带上同样的描述与 `error_kind`）

#### 第三方实测（MeltFlex，2026-11-15）带出的卡（2026-11-28 加；证据、核对与读法见 `archlang-lab/plans/product-roadmap/evidence/2026-11-meltflex-review.md`）

对方在 Claude Code 里用 1.62.0 的五个技能端到端跑了一个两室一卫约 80 m² 的 brief：技能被自动选中，验证器抓到门扇碰浴缸（差 25 mm）并被修正，尺寸链闭合；同一 brief 的图像模型方案数字全部不闭合。批评集中在"有效不等于好"：入户直通起居、两卧等大、起居呈带状、没有壁柜与洗衣；另有公制优先、3D 交给了别家、Codex 贵且要开网络、单一维护者宜固定版本。下列卡都是 `todo`，排期由所有者定（审阅稿 §5 有建议的先后）。

<a id="rm9-23"></a>

- RM9.23 · 图纸表现审计：`finish` 与默认图纸 vs 图像方案的元素（只出设计稿） → done （2026-12-11, #1404, [设计稿](design/drawing-presentation-audit.md)）

<a id="rm9-25"></a>

- RM9.25 · Codex 路径：断网可用与上下文成本（N8；与 RM9.17 同一处）（只出设计稿） → done （2026-12-11, #1418）

<a id="rm9-27"></a>

- RM9.27 · 公开页面引用这篇第三方实测（措辞律之内） → done （2026-12-11，#1409）

#### 真实专业平面图复刻探针（HABS，2026-11-28）带出的卡（RM-D96；证据与读法见 `archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md`）

一个代理只用公开 spec 与 CLI，约 16 分钟把一张公有领域的 HABS 测绘图（Breuer Exhibition House，1949）写成 `.arch`。11 个房间的净面积与印刷值相差都在 3.1 % 以内，其中 7 个在 0.5 % 以内。缺口集中在三处：墙体（混厚、独立建筑、百叶）、英尺英寸、图纸排版。`E_OPENING_NIB` 拒绝了 8 扇真实存在的贴角门，严格校验对这栋住了七十多年的房子留下 13 条警告。下列卡都是 `todo`，排期按 `handoff.md` §2 与 `v3.md` §3，所有者决定；先后建议：RM9.31 与 RM9.32 是小卡，先做；RM9.28 接着做；RM9.29 依赖 RM9.28；RM9.30 只出设计稿，可与 RM9.28 并行。

<a id="rm9-29"></a>

### RM9.29 · 开放数据集转换器 → 带署名发布的 `.arch` 语料（先做 Modified Swiss Dwellings） — `todo` · 4 日 · opus · 依赖 RM9.28（缺口清单决定转换范围）

**本轮边界**　依 RM-D96 保留首个许可证核查与有界转换基准，按原要求核对损失。每种新数据源的字段映射、模型清洗和分发交给数据作者，官方不扩成长尾适配器组。后文发布步骤只是原方案，本卡不授权发布。

**目的：** 公开数据集里出现真实的 `.arch` 文本，是"模型越强越会写 ArchLang"最具体的机制。程序化转换可以规模化，逐张让模型复刻做不到。

**内容：**
1. **先核许可**（不通过就停，写明原因）。
   - Modified Swiss Dwellings：4TU 记录（DOI 10.4121/e1d89cb5-6872-48fc-be63-aadd687ee6f9）第 2 版标注 CC BY 4.0，约 5,300 份；核对原始 Swiss Dwellings 的许可与衍生条款。
   - ResPlan（约 17,000 份矢量平面）：许可尚未核实，只在许可允许再发布衍生作品时才进第二步。
2. 写一个转换脚本，放在核心以外（`dataset/` 或 `scripts/`；核心零运行时依赖不动）：矢量几何 → `room … polygon` / `walls from rooms` / 门窗；每份输出都跑 `validate --strict --json`，记录通过率与失败原因分布。
3. 带署名发布到现有的 Hugging Face 数据集，作为单独的 split 或配置，数据卡写明来源、许可、转换版本和"这是转换，不是测绘"。
4. 报告可转换比例与主要失败原因，喂回 RM9.32。

**证明：** 转换脚本的单元测试；10 份抽样的人工核对（转换前后房间数、面积、邻接对照）；数据卡。

**不许：**
- 在许可未核实时发布任何衍生数据；动 dataset canary（`AGENTS.md`：canary 永不重生成）。
- 把转换数据混进评测语料（评测语料是公开夹具，不是留出集）。
- 宣称转换结果是"真实建筑的准确记录"。

<a id="rm9-30"></a>

- RM9.30 · 现状记录读法（as-built）：同样的规则，报告而不拒绝（只出设计稿） → done （2026-12-11, #1407, [设计稿](design/as-built-reading.md)）

<a id="rm9-33"></a>

### RM9.33 · 探针带出的诊断措辞与 spec 小修（出自 RM9.32） — `todo` · 1 日 · opus · 依赖无

**现象：** (1) `walls from rooms` 遇到不连通楼面时，根因 `E_ROOMS_NOT_TILING` 已点名第二栋，每个开洞的 `E_OPENING_NO_SHARED_WALL` 也已指回根因（RM9.4，done），但根因的提示没有提 `{ except <room> }` 加 `wall … around […]` 这条探针里实际走通的路。(2) `units ft` 的 `E_PARSE` 只说 "only mm"，没指向 `12ft6in` 这类长度字面量；紧接着的 `W_LENGTH_IN_METRES` 提示"若是米，写 `size 12000x10000`"，对想写英尺的人是错路。(3) `spec.llm.md` 第 54 行 `north` 只列四个词，漏了 `|<deg>`（探针 §8 表第 5 行留下）。

**内容：** (1) 给 `E_ROOMS_NOT_TILING` 加一条提示，指向 `except <room>` 加 `wall … around […]`；(2) `E_PARSE` 的提示与 `W_LENGTH_IN_METRES` 在平面写过 `units ft` 时的提示都指向长度字面量；(3) 补 `|<deg>`。

**证明：** 先红后绿的测试；(1)(2) 加提示会移动语料里恰有这些诊断处的 `compile()` 诊断输出，逐个列出；`compile()`/`describe()`/`lint()` 对有效平面的字节不动；(3) 一改 `spec.llm.md` 就连带 `llms-full.txt`、技能包与 spec 字数上限（现在 29,909 个 UTF-16 单位，上限低于 30,000），按 RM-D99 记录的口径处理，且 ArchCanvas 跟进新版时的付费定价跑不能再省。

**不许：** 删掉或合并依赖诊断：每个依赖保留自己的报告并指向根因，是 RM9.4 的设计（`test/root-cause-first.test.ts`、`CHANGELOG.md` 钉着"不丢掉任何一条"），推翻它要所有者裁定，残留归 `docs/backlog.md` SR.3；改 `E_ROOMS_NOT_TILING` 里"点名第二部分"的措辞（只许加提示）；为了少报而吞掉真错。

<a id="rm9-34"></a>

- RM9.34 · 图纸排版设计稿：两层一张、自由引线、图纸级折断线、百叶墙（出自 RM9.32；只出设计稿） → done （2026-12-11, #1410, [设计稿](design/sheet-layout.md)）

<a id="rm9-35"></a>

### RM9.35 · 浅柜被当步入式的最小复现（出自 RM9.32；探针 §3 第 13 条） — `todo` · 0.5 日 · opus · 依赖无

**内容：** 探针说成排壁柜里放衣柜会触发通行受阻警告，"检查把浅柜当成步入式"。与 RM9.31 同法：先写最小平面复现；复现不了就关掉并记录原因；复现了就判定是规则缺陷还是建筑本身，再决定修、改文案或保留。

**证明：** 先红后绿的测试，或一份"复现不了 / 按设计如此"的说明；任何修复列明对示例语料 `lint()` 的影响。

**不许：** 没有复现就改规则；为了让探针平面通过而放宽规则。

<a id="rm9-36"></a>

### RM9.36 · 楼梯平台的地面种类与楼层（出自 RM9.32；RM9.31 第 3 条的残留） — `done`（#1810，列车 #1851） · 1 日 · opus · 依赖无

**现象：** RM9.31 第 3 条的修法不看地面种类与楼层的关系：二层的 `outdoor lawn` 也算楼面（屋顶花园可以，草地悬在半空不行），种植床 `planting` 也算能踩（探针 §8 "留下的事"）。

**内容：** 先复现，再决定：让地面种类知道自己在哪一层，或给楼梯平台单独一张可踩表。

**证明：** 先红后绿的测试；对示例语料 `lint()`/`describe()` 的影响逐个列出（RM9.31 量过为 0 份移动，须重量）。

**不许：** 没有复现就改规则；放宽任何现有检查。

#### 托管导出与公开描述带出的卡（RM-D117、RM-D118，2026-11-30；计划、清点与验收清单见 [`../hosted-export.md`](../hosted-export.md)）

所有者 2026-11-30 说“请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。”，协调者据此受托裁定两件事，每条可一句话推翻：托管服务器出 DXF 下载地址（HX.1），公开描述先改成真话（HX.4）。三张卡都是 `todo`，没排日期，顺序就是门（RM-D27）；ADR 0036 的第 1 至 3 条仍是所有者没有裁定的提案。

<a id="rm9-38"></a>

- RM9.38 · 公开描述先改成真话：不钉版本的几处（HX.4 第一步；RM-D118） → done (lab)

<a id="rm9-39"></a>

### RM9.39 · 托管服务器的 DXF 下载地址 `GET /dxf/<payload>`（HX.1；RM-D117） — `todo` · 3 日（±50%） · opus · 依赖 RM9.38 只在文档上（路由可先做）

**目的：** 只用托管服务器的用户拿到一个 DXF 文件，不经会话、不存平面。

**内容：** 仿 `/svg/<payload>`（`packages/mcp-worker/src/app.ts`，`handleSvg`）：同一 payload、同样的上限（88,406 个字符、解压至多 64 KiB）、固定版本路径与缓存与 ETag、未命中时按地址限流、有错的平面 422，只出 DXF（`toDxf`，已在打包里），响应是文件下载。URL 怎样告诉代理、层选择、内容类型与文件名、限流绑定、很长的 URL 在宿主里的表现，都是计划 § 2 的开放点，由这张卡的评审按所列证据定；`resource_link` 与 `downloadFile` 只在宿主支持查清后另开。

**证明（验收清单，全文在计划 § 3）：**
- 服务出的字节等于同一核心版本下 CLI 的 `toDxf`（金标测试，覆盖 `examples/` 和多层平面的每一层）。
- 上限、422、缓存头、ETag、固定版本路径的行为与 `/svg/` 一致：`/svg/` 的 describe 块（`worker.test.ts` 630–771）里的 14 个测试各有一个以它命名的 `/dxf/` 测试。
- 多层平面按层可达，结果说明共有几层。
- 在平台上量，不只在 Node：60 KB 合成平面的响应大小与 CPU 时间落在 `cpu_ms: 5000` 之内，记录示例与该平面的 p50、p95；打包大小的变化记下来（预期为零，要核实）。
- `scripts/compat-check.mjs` 通过（只增不改）；同一 PR 更新计划 § 3 列的十个带措辞的文件（含 `link` 描述所在的 `packages/mcp/src/tools.ts`，它两个服务器共用，托管专属的句子要逐服务器覆盖，仿 `pngUnavailable`）与 `CHANGELOG.md` 的 `[Unreleased]`。
- 垫片版本只经 `release:pin` 随发布变，发布由所有者决定（`.claude/rules/mcp.md`）；托管 Worker 在推送 `main` 时自动部署。

**不许：**
- 给 stdio 服务器加 DXF 格式，或把 DXF 文本放进 `compile` 的结果。
- 存平面或让 `link` 联网；改 `toDxf` 的字节。
- 没有所有者的话就改 `cpu_ms` 或体积上限。

<a id="rm9-40"></a>

### RM9.40 · `pdfkit` 的浏览器构建加字体在 Worker 里能不能跑：限时试验（HX.2；RM-D117） — `todo` · 0.5 日（时限 1 日） · opus · 依赖 RM9.39

**问题：** `pdfkit` 的浏览器构建（`js/pdfkit.browser.mjs`，240,873 字节）加 `assets/fonts/Roboto-Regular.ttf`（515,100 字节），在 Worker 里能不能在 CPU 上限内出一份有效的 PDF，对打包大小有多大影响。现状：Worker 构建把 `pdfkit` 换成一个会抛错的模块（`packages/mcp-worker/scripts/build.mjs:71-72`）；其余未知。

**内容：** 一个不进产品的试验构建，在 `wrangler dev --local` 里，字体按字节传入，跑 `one-room`、`studio`、`courtyard-house`、`hillside-villa` 与 60 KB 合成平面。记录：PDF 是否有效（与 CLI 对同一平面出的字节比，CLI 的字节是确定的）；各平面的 CPU p50、p95；Worker 大小与 gzip 大小的变化。

**停止条件（协调者提议，可调）：** 满足任一条就停，并在 backlog HX.2 与 HX.4 的措辞里记下“PDF 只走 CLI 与 playground”：时限内浏览器构建出不了有效的示例 PDF；任一示例的 p95 CPU 超过 1,000 ms，或 60 KB 平面超过 2,500 ms（`cpu_ms: 5000` 的一半）；Worker 的 gzip 大小增加超过 1 MiB（仓库记录的平台上限是压缩后 10 MiB，ADR 0034）。通过了，下一步是另开一张像 HX.1 的 `/pdf/` 路由卡，并重看 playground 的栅格 PDF（backlog U.18）。

**不许：** 把试验构建合进 `main`；在没有通过之前写“托管服务器出 PDF”。

#### 竞品试用第 3 轮带出的卡（2026-11-30 加；证据、对照今天代码的核对与读法见 `archlang-lab/plans/product-roadmap/evidence/2026-11-competitor-trials-cycle3.md`）

九张卡都是 `todo`，没排期；排期按 `handoff.md` §2 与 `v3.md` §3，所有者决定。"建议优先级"是协调者的建议，不是裁定；需要所有者先定的点列在那份文档的 §5。复现都在 npm 1.69.0 与 `main@30c6019c` 上做过。

<a id="rm9-41"></a>

- RM9.41 · 没有 `paper` 时不印假比例（出自竞品试用第 3 轮；建议 P1） → done （2026-12-11, #1413, train #1422）

<a id="rm9-42"></a>

- RM9.42 · 墙越出建筑、门洞比宿主墙长：点名的诊断（出自竞品试用第 3 轮；建议 P1） → done （2026-12-11, #1424）

<a id="rm9-43"></a>

- RM9.43 · 改之前先查：编辑技能在检查不过时停下，`compile --strict`（出自竞品试用第 3 轮；建议 P1） → done （2026-12-11, #1450）

<a id="rm9-44"></a>

- RM9.44 · 用户跳过矛盾时什么都不改（出自竞品试用第 3 轮；建议 P2） → done （2026-12-11，#1405）

<a id="rm9-45"></a>

- RM9.45 · 面积口径写在标签、`takeoff`、DXF 与摘要上（出自竞品试用第 3 轮；建议 P2） → done （2026-12-12, #1454 第 1–3 项，#1456 第 4 项）

<a id="rm9-46"></a>

- RM9.46 · `impact` 的结构化面积增减，作为可审提案的数据（出自竞品试用第 3 轮；建议 P2） → done （核心与 CLI：[#1428](https://github.com/ChanMeng666/archlang/pull/1428)，合并提交 `69e140cd`；MCP 部分随 AF25）

<a id="rm9-47"></a>

### RM9.47 · DXF 每个房间一条闭合多段线（出自竞品试用第 3 轮；建议 P3） — `done`（#1817，列车 #1851） · 1 日 · opus · 依赖无

**现象（证据文档 §2.6）：** 标准 brief 的 DXF 把两个房间的边界画成 `A-FLOR` 层上 8 条散的 `LINE`，没有闭合多段线；量测工具与估算软件要逐条拼才能得到房间面积。

**内容：** 每个房间加一条闭合 `LWPOLYLINE`（轴线边界，另一层放净边界可选），放在单独的层（按 AIA 层名取一个面积层，例如 `A-AREA`，层名由评审定），图元带房间 id 与名称（XDATA 或同层文字）；现有的 `A-FLOR` 线保留。

**证明：** ezdxf 读回的测试：每个房间恰好一条闭合多段线，面积等于 `describe()` 的 `area_m2`（与 `net_area_m2`，若出净边界）；DXF 的其余图元字节不动；`toDxf` 的金标按新增图元重取并在 PR 里说明。

**不许：** 删除或改动现有的 `A-FLOR` 线与其他层；改 `describe()`。

**接收端验收**　RM9.218 要能读回独立闭环。先用单一中线层，按对象排除已有散线与闭环重复相加。曲线或几何无法无损表达时须列损失，不偷偷改弦。

<a id="rm9-48"></a>

### RM9.48 · `takeoff` 按拆改状态分行（拆除清单）（出自竞品试用第 3 轮；建议 P3） — `done` · 0.5 日 · sonnet · 依赖无

**现象（证据文档 §2.7）：** 墙写了 `status demolish` 后，`takeoff` 的 walls 表把它整行丢掉，拆除的长度不出现在任何地方；`status existing|new` 也不分行。

**内容：** walls 表在平面写过 `status` 时加一列 `status`（或按状态分组），拆除的墙单独成行；没有写 `status` 的平面输出字节不变。

**证明：** 先红后绿的测试（标准 brief 的隔墙改成 `status demolish`：多出一行 partition、demolish、8000）；示例语料里没写 `status` 的平面 `takeoff` 字节不动，`remodel.arch` 的变化列出。

**不许：** 改墙长的量法；让拆除的墙重新进入 `describe()` 的墙列表或面积。

**接收端验收**　RM9.217 读取输出。保留未声明状态的历史输入作为对照，不能为了分组把它推断为新建。

**完成：** #1756，train #1766；CLI 与 Playground 共用 `takeoffSummary`，status 列放最后。**评审余项：** (N1) 多层图 `describe()` 顶层 `quantities` 与 `levels[0].quantities` 是同一对象（应像 headroom 一样 structuredClone，或写明）；按类别汇总看不到 `x_kitchen` 单独的 7600 mm，RM9.217 需按 id 分项或读 `describe`。

<a id="rm9-49"></a>

### RM9.49 · Playground 旋钮可输入精确值，并显示面积增减 — `done`（#1525，train #1530，`3191d9e9e`；编译器路径 +183 B，RM-D219；余项见 RM9.121） · P2 · 1 日 · sonnet · [RM9.46](#rm9-46) 核心依赖已满足

**现象（证据文档 §2.8）：** 旋钮只有 `input type="range"` 加读数，不能直接输入一个精确值；读数显示旋钮的值，不显示这次改动让各房间的面积变了多少。

**内容：** 每个旋钮旁加一个数字输入（同样的 `min`/`max`/`step`，越界时显示边界并拒绝，不夹值）；拖动或输入后，在读数里显示受影响房间的面积增减（来自 RM9.46 的字段）。

**证明：** playground e2e：输入 4500 后与拖到 4500 的平面字节相同；越界值被拒并显示边界；面积增减与 `impact --set` 的结果一致；启动 chunk 预算不变（`e2e/startup-chunks.baseline.json`）。

**读数验收（RM-D195）。** 用 `examples/knob-flat.arch` 将 `LIVING` 从 4500 改为 5000 mm。客厅与玄关轴线面积分别增加 2.70、1.05 m²，卧室仍为 17.82 m²。用两次 `describe` 交叉核对房间轴线合计 58.50 → 62.25 m²、净面积合计 54.00 → 57.60 m²。显示的数都要注明口径，缺少净值时不能填零。总量用来核对，无须另加总量面板。

**口径与范围。** 从 `impact` 的房间变化和 `totals` 取数，字段约定见 `src/impact.ts` 的 `ImpactAreaDelta` 和 `test/impact.test.ts`。新增或删除房间时保留缺失的一侧，区分面积不变、净面积未知与无法比较。图上房名标签经过舍入，重叠房间的面积也不能直接相加。用有重叠的方案核对总量，再用只改上层的方案确认不会把最低层的零增量说成全楼没变。超出比较范围时明确说明。

**交互验收。** 一次拖动以开始前的有效版本为基准，松手或确认输入后再取差值。快速连续修改、切换示例、撤销及编译失败都不能让迟到的响应覆盖新图或把旧读数当作当前结果。保留键盘操作与窄屏读数，比较修改前后启动字节和松手到结果可读的耗时。复用现有编译路径，不逐帧重复比较。

**不许：** 静默夹值；把编辑器或编译器搬进启动 chunk；控件数超过 view mode 的上限（`.claude/rules/sites.md`）。

<a id="rm9-49a"></a>

### RM9.49a · 解释一次参数修改的连带变化 — `parked` · P3 · 未估 · 阶段 5 按证据触发

**何时启动。** [RM9.49](#rm9-49) 完成后，沿 [PS-F1](#ps-f1) 观察到读者能改对、能读数，仍误判谁跟着动或漏掉新增检查，才对照试验。先排除入口和字号问题（PS-F2）。可靠配对依赖 AF14、RM2.2。重复实例或跨层定位依赖 RM2.3 的 PS4.6，未覆盖时明示范围。同树并排内联才要求通过 [SR7.66](../showcase-redesign/README.md#sr7-66) 的隔离验收。

**最小范围。** 在已有房间卡和检查入口对照“只给前后值”与“再给一句原因和同取景前后切换”。只用同一文档、同一楼层、同一依赖快照的两次成功编译，单位与坐标系一致。优先展示新增问题。`knob-flat` 中 `d_front` 右移 250 mm，因玄关随客厅加宽且门在底边居中。卧室右移 500 mm，面积没变。原因须能回查 `why` 和放置关系。不能唯一对应、没有原因或存在多个可能来源时，标出已知事实和未知项，不猜测、不中途插值、不把空列表说成其余都没变。

**去留。** 用等难度的不同例子轮换顺序，桌面键盘和窄屏分开记答对数、误报、漏警、耗时与能否恢复。只给数值就能答对时停在 RM9.49。解释既未提高正确率也未缩短定位时间，就不推广。即使更快，只要新增关键误判、漏警或恢复失败，也退回数值方案。样本不足时保持现状。静态对照通过后若仍难定位，才单独比较一次可关闭的定位提示。减少运动时保留全部信息。无额外收益即去掉提示。

**不许。** 不改默认导出，不在分享链接携带旧图，不加首屏常驻控件、自动回放、额外模型调用或新追踪。

<a id="rm9-50"></a>

- RM9.50 · 托管查看器：拖动不选中文字，连接后按平面 Fit（出自影片制作实测；建议 P1） → done （#1611）

<a id="rm9-51"></a>

- RM9.51 · 文档漂移一扫（出自影片制作实测；建议 P1） → done （2026-12-11）

<a id="rm9-52"></a>

- RM9.52 · `archlang-export` 技能的 Snyk "Critical Risk"（出自影片制作实测；建议 P1） → done （2026-12-11，#1361）

<a id="rm9-53"></a>

### RM9.53 · 房间与墙 id 的定义跳转与安全改名（N2、N8） — `todo`（README #1403，lint、补全和建议 #1429，评估 #1432，余第三步实现） · 3 日 · opus · 依赖 RM-D200

按[引用索引设计](design/rm9.53-id-navigation.md) §4–5，先列只覆盖标识符的引用位置，再建索引，最后连语言服务。跳转命中作用域内的定义，改名只改有解析依据的引用。重名、导入未解析与缺失定义时拒绝猜改。标签、标题、注释、同名普通词与其他作用域不变。覆盖无改名时的语料字节恒等。LS.1 的 `place` 和 LS.2 的导入解析单列，不等依赖大版本升级。

<a id="rm9-54"></a>

- RM9.54 · `repair` 的输出必须能编译，`fix`/`repair` 无事可做时说明原因（出自影片制作实测；建议 P1） → done （2026-12-11, #1419）

<a id="rm9-55"></a>

### RM9.55 · `compile -f txt|json` 不带 `-o` 的去向（出自影片制作实测；建议 P2） — `todo` · 0.5 日 · sonnet · 依赖无（方向已由 RM-D129 定：方案 A）

**现象（证据文档 §1 F4，今天已复现）：** `archlang compile studio.arch -f txt` 不输出到 stdout，而是写 `studio.txt` 到源文件旁边；`describe`/`lint` 等命令却输出到 stdout，用户（和代理）按管道用会扑空。

**内容：** 方案 A（不破坏）：支持 `-o -` 写到 stdout，帮助与消息写明默认写在源文件旁；方案 B（破坏性，进 2.0 桶）：文本类格式默认写 stdout。受托裁定 RM-D129（`rulings.md` §6.53）选方案 A；方案 B 进 2.0 一桶。

**证明：** 先红后绿的测试；`manifest.ts` 与 `docs/cli-reference.md` 同步；`compat-check` 通过（方案 A）。

**不许：** 不经所有者改默认行为。

<a id="rm9-56"></a>

### RM9.56 · 未命名家具跨版本配对（出自影片制作实测，建议 P2） — `done` · 1 日 · opus · 依赖无

**现象（证据文档 §1 F5）：** 删掉一条语句后，后面没有 id 的家具全部重新编号，`impact` 把它们都报成变化（两居室变体 41 处；起了 id 后 12 处）。

**内容：** 在比较时先核对未命名家具的类型与几何，验证唯一对应后再判移动。重复家具无法区分时不强配。保持现有自动编号和 `describe()`，供 AF14 复用已确认的配对（RM-D62、RM-D195）。

**证明：** 先红后绿地验证，删除一条语句时 `impact` 只报真实改动，另移动一件可唯一配对的家具时仍报位移。对每份相同输入，用 RM-D56 的方法核对实现前后的自动编号、`describe()` 与 SVG 字节均不变。

**不许：** 让 `impact` 漏报真实的家具移动。

**完成：** #1813，train #1854（main 3fced45b4）。

<a id="rm9-57"></a>

### RM9.57 · 接受一条有意保留的警告（出自影片制作实测；建议 P2） — `dropped`（RM-D131：不另起语法，作为证据并入 AF12，本卡关闭） · 1 日 · opus · 依赖无

**现象（证据文档 §1 F11）：** brief 本来就要求三间房朝北，`validate --strict` 因 3 条 `W_ROOM_NOT_EQUATOR_FACING` 永远是红的，代理与 CI 都无法表达"这是故意的"。

**内容：** 先确认今天有没有现成的抑制或豁免写法（lint 配置、profile、注释）；没有的话设计一种带理由的接受（按规则码 + 对象 id，必须写理由，`lint --json` 里仍列出、标为已接受，严格校验不再因它失败）。语法卡走 `[语法]` 门禁与 spec 余量。

**证明：** 先红后绿的测试；被接受的警告仍出现在 JSON 输出里；没有写理由时报错。

**不许：** 静默吞掉警告；全局关规则。

<a id="rm9-58"></a>

### RM9.58 · Codex 真实跑一遍，补 ChatGPT 桌面应用与 Copilot 的接入说明（出自影片制作实测；建议 P2） — `todo` · 0.5 日 · sonnet · 依赖所有者登录 Codex 与 ChatGPT 桌面应用

**现象（证据文档 §3 D7、D8）：** `docs/integrations.md` 写着 Codex 未测；实测只到 `codex mcp add` 写入配置（Auth 列 "Unsupported"），`codex exec` 未登录 401；Codex 现已在 ChatGPT 桌面应用里，仓库没有对应内容；Copilot 没有一行安装命令。

**内容：** 所有者登录后，用 CLI 跑一次完整的 brief → compile → validate → finish，记录工具调用与耗时；读 ChatGPT 桌面应用里 Codex 的 MCP 设置并写进 `docs/integrations.md`；Copilot 按其当前文档给一行安装。跑通前文档继续写"未测"。

**证明：** 会话原样记录（去掉账户信息）放进 archlang-lab；文档只写看到的步骤。

**不许：** 代理代为登录；把未测写成已测。

<a id="rm9-59"></a>

- RM9.59 · 缺少等号的房间 id 提示（N8） → done （#1427，`9dfeb825c`）

<a id="rm9-60"></a>

- RM9.60 · Markdown 保留源码与 3D CLI 版本（N5、N8） → done （#1445，`56b1717c6`）

<a id="rm9-61"></a>

### RM9.61 · 英制输入的图面标注 — `dropped`（半毫米和网格吸附反例并入 RM9.8b，RM-D196）

<a id="rm9-62"></a>

### RM9.62 · 小项：`finish` 的净面积表、playground Paths 无路线的说明、手机编辑器换行（出自影片制作实测；建议 P3） — `todo`（第 (1) 项 `done`：2026-12-12, #1457；第 (2)(3) 项未做） · 0.5 日 · sonnet · 依赖 RM9.45（第一项）

**内容（证据文档 §1 F9、F12）：** (1) `finish` 在房间表已有净面积列时补 `schedule rooms` 还是 `schedule rooms net`，随 RM9.45 的口径决定；(2) playground 的 Paths 在没有任何路线能到达房间时显示一句原因，而不是空白；(3) 手机宽度下编辑器换行。

**证明：** (2)(3) 用 playground e2e；(1) 随 RM9.45 的证明。

**不许：** 改有路线的平面的 Paths 画法。

<a id="rm9-63"></a>

### RM9.63 · 承重墙：纯标注的 `load_bearing` 标记（竞品对照；建议 P2） — `todo` · 2 日 · opus · 依赖 spec 余量（RM9.17）；`[语法]`

**依据：** 所有者亲口批准墙上的纯标注承重墙标记（RM-D163，原话“我选择批准”）。铁律 D25 已改为：墙仍然没有结构属性、不做承重检查，唯一例外是这个只影响画法、图例和可选 DXF 图层的标注（`docs/agents/iron-laws.md`）。

**内容：** 给 `wall` 语句加一个可选的词 `load_bearing`，与 `material`、`height`、`status` 并列。它只是作者写下的标注：带标记的墙换一种画法，图例多一行，DXF 可以把它放进单独的图层。编译器不从它推断任何东西，不检查，不声明。原先设计稿里的两项（拆掉承重墙时报什么、上层的墙下面没有墙承托时报什么）不在批准范围内，不做。

**验收：**
1. **写法：** `wall [id=…] <category> thickness <mm> … [load_bearing] { … }`，与 `material`、`height`、`status` 的先后不限、只写一次；写两次或拼成别的词（如 `loadbearing`）是带修复提示的诊断。`shear`、`fire-rated` 仍然不接受。`walls from rooms` 生成的墙怎么逐面标记，设计时先答；答不出就不加，只支持逐面写的 `wall`。spec、参考文档和 skill 各加一句，并且都写明这是标注。
2. **画法：** 带标记的墙在 SVG 和 PDF 里与普通墙可区分（例如加粗的轮廓或另一种墙内填充）；与 `status new`/`demolish` 同时出现时，两种意思都读得出来。具体画法由视觉车道定。
3. **图例：** 图上有带标记的墙、且平面写了 `legend` 时，图例多一行，文字写成“load-bearing (annotation only)”一类；没有带标记的墙时，图例与今天相同。
4. **可选的 DXF 图层：** 默认仍放在墙原来的图层（`A-WALL-EXTR`/`A-WALL-INTR`，或状态图层），默认 DXF 字节不变。只有显式打开时（导出选项，或作者的写法，设计时先答），带标记的墙才进单独的图层；该图层只在有实体落在上面时才声明，做法同 `A-WALL-NEWW`/`A-WALL-DEMO`。
5. **措辞：** spec、参考文档、图例行、DXF 图层说明里凡是提到这个标记的地方，都写明它是标注，不是结构校核，也不表示这面墙真的承重。不写合规、受力或“可拆/不可拆”。
6. **测试：** 先红后绿。没写 `load_bearing` 的平面，SVG、PDF、DXF、`describe()`、`lint()` 与 `compile().diagnostics` 的字节与今天相同（新语言形式的字节恒等律，§0）。写了的平面：只多出画法、图例行和（打开时）DXF 图层这几处差别，逐行证明（RM-D56）；`describe()` 与 `lint()` 的数字不变；lint 不为这个标记报任何东西。
7. **不做结构推断：** 没有新的 lint 或 `keep` 读这个标记；lint 不判断一堵墙“真的”承不承重；拆除带标记的墙、上层带标记的墙下面没有墙，都不报。`keep stacked` 仍只管几何。

**不许：** 加 `shear`、`fire-rated` 或其他墙上的结构标签；把标记写成结构属性、结构计算或合规声明；让 lint、`describe()` 或文档从标记推出任何结构结论；为这个标记改没写它的平面的字节。发版，以及下游应用升级编译器要不要付费评测，仍由所有者对每一次单独决定。

<a id="rm9-64"></a>

### RM9.64 · 源码里的光标高亮预览里对应的图形（backlog UF.2；建议 P2） — `done` · 2 日 · opus · 依赖无

**内容：** 选区变化时，在 playground 的预览里找出 `[data-span]` 区间包含光标的节点并描边。墙没有锚点（reference § Source anchors），墙语句要单独的做法，设计时先答。VS Code 预览是第二步，到时另立。今天只有反方向：点图形，光标跳到源码。

**证明：** playground e2e：光标落在一行 `furniture` 上，那件家具被描边；光标在注释或空行上，没有描边。编译产物字节不变。

**完成：** #1784，train #1789（main db6f0537a）。所有者 2026-12-18 转述 Show HN 读者的三条意见后提前做：点源码看不到图上对应物件；点图后源码高亮太淡、不居中；被点的物件没有选中样式。交付：光标所在语句画的图形描 3 屏幕像素的边；点图形后语句整行加底色与左侧色条并滚到编辑器中间；被标的房间另有淡底色与加粗名称。只读模式下点图形只描边、不移动焦点，之后打开源码时语句已标出并居中。`src/` 没有改动，标记不进下载、分享链接与嵌入页。

与本卡原文的偏差与未定项的处理：(1) 墙语句不标：65 个能编译的示例里没有一个墙图形带 `data-span`，无法确定对应关系，要核心先给墙加锚点，见 [RM9.240](cards.md#rm9-240) 第 (7) 项。(2) 带 `import` 的图不标（导入图形的区间指向库文件）。(3) 源码不能编译或编译在途时不标。(4) 点在图形之外保留当前标记；文本一变（含拖滑块）标记即撤，文本改回已画出的那份时按光标重新标。(5) 从带 CRLF 的分享链接打开的图，区间按行尾换算，换算不了就不标。启动体积：`compilerPath` 343,779 / 344,000（改前 343,652），预算没有调高，基线没有重取。没有核对：390 px 版面在最后两轮修改后的样子、Firefox 与 WebKit、编辑模式下 CRLF 图首次重绘前的那一下点击（换算本身有单元测试）。评审余项并入 [RM9.240](cards.md#rm9-240)。

**不许：** 为了高亮改默认的 `compile` 输出；给默认 SVG 加属性。

**联动验收**　从 RM9.212 的诊断跳入，中文和非 BMP 字符之前的偏移依 RM9.186 核实。跨层同名、编译失败留有旧图、注释或没有可证对应的墙都不高亮错误对象。

<a id="rm9-65"></a>

- RM9.65 · 按卷尺量的净尺寸写房间：先出设计稿（backlog UF.5；建议 P2） → done （设计稿已做：2026-12-11, #1412, [设计稿](design/clear-dimensions.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定））

<a id="rm9-66"></a>

- RM9.66 · 按房间类型的检查：先审计，再补缺口（竞品对照；建议 P2） → done （审计已做：2026-12-11, #1415, [审计表](design/room-type-checks.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定））

<a id="rm9-67"></a>

### RM9.67 · 房间重叠分两步：总数只算一次、strict 下升为错误（阶段 A）；默认升为错误（阶段 B，下一个大版本）（竞品对照；建议 P2） — `todo`（阶段 A `done`：2026-12-12, #1458；阶段 B 未做）· 阶段 A 2 日 · opus · 依赖 RM9.45（面积口径）；`compile --strict` 依赖 RM9.43；阶段 B 依赖所有者的 2.0 发布决定

**现象：** 两个房间重叠时，今天只报警告 `W_ROOM_OVERLAP`，`compile` 照样出图（退出 0），caption 把重叠的区域各算一遍：12 × 8 m 里重叠 1 m 的两间房，写"104 m² total"，占地是 96 m²。

**阶段 A（近期，`v3.md` §3 阶段 1b 核心车道 6b）：**
1. 面积总数（caption、`describe()` 的总数，以及 RM9.2 的整栋总数）对重叠的区域只算一次，所以总数不能大于占地。各房间自己的面积和口径不动（RM9.45）。
2. strict 模式下（`validate --strict`，以及 RM9.43 的 `compile --strict`），重叠升为错误：退出 2，不写文件。默认仍是警告，默认输出的字节不变。

**阶段 B（下一个大版本，`v3.md` §3 阶段 5）：** 重叠默认是错误；作者要保留重叠，得显式打开（一个开关或源内写法，设计时先答）。理由：不让已有的下游应用用户文件突然编译不过。升大版本、以及编译器升级要不要付费评测，都由所有者对那一次发布决定。

**证明：** 先红后绿：重叠 1 m 的两间房，总数等于并集面积；strict 退出 2 且不写文件；不加 strict 时的默认输出字节与今天相同；相邻只共一条边的房间不报重叠。阶段 B 另写迁移说明，与 2.0 bucket（RM-D61）一起定。

**不许：** 在 minor 版本里把重叠改成默认错误；改单个房间的面积定义；把重叠写成合规问题。

<a id="rm9-68"></a>

- RM9.68 · 按实尺画地板纵缝，穿过洞口对缝（#1323，RM-D180） → done （#1381，`d1ec18b14`，收 FB.1）

<a id="rm9-69"></a>

- RM9.69 · 先删 spec 里的两处重复，为 RM9.68 留余量 → done （2026-12-10, #1369, train #1371）

<a id="rm9-70"></a>

### RM9.70 · CP.5 · archlang-mep 兼容哨兵（RM-D186） — `done` · 0.5 日

夜间报告给出独立包 `archlang-mep` 的命令行能否在检出的核心上运行；结果只作提示，不让夜间变红。[发布检查](../../../.claude/commands/release-check.md)读 `main` 上最近一次完成的夜间运行。

计算连续失败之前，先用 `npm view archlang-mep version` 对照所测的固定版本：npm 上有更新的版本，旧的连续记录作废；等新版发布满七天，重读发布的包内容，再按[手动升级固定版本](../../../test/community-canary/README.md)的步骤升级。

在此记下最新版本，以及它这一段确认不兼容的连续失败从哪天开始；通过一次即中断。连续超过 30 天，或作者放弃维护，即按 RM-D186 保留 MIT 署名派生到 `@chanmeng666` 名下（新 npm 包的首次发布与 trusted publisher 注册由所有者操作）。

<a id="rm9-71"></a>

- RM9.71 · 净高测量口径与实测样例（#1370，RM-D188） → done （#1581，`dc1626a11`；按 RM-D231 不等报告人的实测剖面就开工；约定 C1–C10、构造剖面与 6 × 4 m 核对见[设计稿](design/sloped-ceilings.md)）

<a id="rm9-72"></a>

- RM9.72 · 声明屋面与顶棚完成面 → done （#1588，`8ba3a21ac`；已披露的范围：顶棚面与屋面平行、坡度只写度数，偏离设计稿 C7，转 RM9.131；评审余项见 RM9.132；嵌入路径超预算由 RM-D230 经 RM9.127 先腾字节）

<a id="rm9-73"></a>

- RM9.73 · 净高分段面积与分界线事实 → done （#1602，`54be6a641`；`describe --facts headroom`，不开时逐字节不变（RM-D189）；内隔墙按 C2 扣除（RM-D236）；余项见 RM9.139）

<a id="rm9-74"></a>

- RM9.74 · 在楼层平面画净高线（所有者批准的窄范围显式选用修订，RM-D188） → done （#1604，`7da606dea`；`--overlay headroom`；开启时字节读法 RM-D241，测不了的房间报 `W_HEADROOM_NOT_DRAWN`（RM-D242）；spec 29,995 / 30,000；余项见 RM9.143）

<a id="rm9-75"></a>

- RM9.75 · 房间表净高分栏与德国 WoFlV 选项 → done （事实 #1624、印刷 #1629，以 RM-D250、RM-D251 的独立表及允许变化为准）

<a id="rm9-76"></a>

### RM9.76 · 门窗洞顶与坡面的提示 — `done`（#1838，列车 #1848；余项 [RM9.281](#rm9-281)） · 2–3 日 · 中档 · 依赖 RM9.72、已知洞顶和所属坡面

沿整个洞宽比较原始洞顶与室内衬面、外屋面，含两侧门窗框和跨坡面交点。验收一侧过高、合法山墙高窗、真正穿屋面、老虎窗及未解析的翼部；分别报告衬面冲突、屋面冲突与覆盖不足。既有墙高截断不能掩盖冲突。

<a id="rm9-77"></a>

### RM9.77 · 下游坡屋顶预览与山墙顶 — `done`（单层部分 #1839，余项 [RM9.280](#rm9-280)；跨层部分 #1914，余项 [RM9.310](#rm9-310)） · 4–7 日 · 中档 · 依赖 RM9.72、RM9.199（只对 #1731 第 1 点）、[3D.4 设计门](../../backlog.md#3d4--pitched-roofs-in-the-3d-preview-design-first--todo)

在下游以声明的坡面生成双坡和单坡屋顶，裁出山墙顶，验证隐藏屋顶、回放和数据来源。逐项解释 GLB 摘要变化。剖面扩展待 [DS12、DS13](../drawing-set/cards.md) 后另估；平面净高线不等剖面。

**#1731 加（RM-D291）：** (1) 屋面越过上一层地面时，也是上一层的屋面：裁上一层的山墙，上一层被覆盖处不再加默认平屋顶。哪一层被覆盖由核心按 RM9.199 导出，3D 只读，不自己算坡面。(2) 写了 `height` 的墙高出屋面时保持全高，台账记 `wall-through-roof`，不报警告；屋面开洞归 RM9.78（设计稿 §4 已改）。(3) "Roof" 按钮也进演练场 3D 页；`archlang3d view` 加一个起始显示屋顶的选项，入台账。证明：#1731 的两层例子，阁楼山墙随坡面、烟囱顶在 2.10 m、阁楼没有第二块平屋顶。

<a id="rm9-78"></a>

### RM9.78 · 组合屋面与穿透部件设计 — `done`（设计稿 #1931，五项已定 [RM-D341](rulings.md#rm-d341)–[RM-D345](rulings.md#rm-d345)；实施卡 [RM9.312](#rm9-312)–[RM9.315](#rm9-315)；老虎窗与半四坡的逐边檐高等 spec 腾位） · 设计 3–5 日，实施另估 · 设计低档，实施中档 · 依赖 RM9.72

逐项画出四坡与半四坡、不同檐高的翼部双谷、老虎窗侧壁与墙身、斜屋窗及检修口的洞壁、烟囱穿屋面与顶标高。记录每处室内完成面的归属和覆盖，单独判断烟囱的地面扣除。验收时逐项给测量输入和实施卡；#405 的屋顶窗归此卡。M.16 的推断屋脊不作前置。屋面窗（含 #405 的）已拆到 RM9.146（RM-D244），此卡不再含它。

**12-17 新证据（#1370）：** 主屋坡度 37° 已由室内照片（衬面）与室外照片互证；翼部的约 20° 仍只来自室外照片，没有衬面高度。报告人的实测剖面见 RM9.210。

**12-19 新证据（#1731）：** 主屋与翼部两片屋面都建出来、互相穿过；主屋挑檐盖住的最后 400 mm 里，翼部侧墙被裁到主屋面而不是自己的屋面，两侧各留一个口子。

**设计稿见 [design/rm9.78-combined-roofs.md](design/rm9.78-combined-roofs.md)，已定（rulings.md § 6.127）。**

<a id="rm9-79"></a>

- RM9.79 · `route` 元素首片，可显式显示在平面图上（#1382，RM-D190） → done （2026-12-12, #1465）

<a id="rm9-80"></a>

- RM9.80 · `schedule outdoor`（#1383，RM-D191） → done （2026-12-12, #1464, train #1466）

<a id="rm9-80b"></a>

### RM9.80b · 给分区的室外面着色（#1383，RM-D191） — `todo` · 设计 0.5–1 日，实施另估 · 设计低档，实施另判 · 依赖 RM9.80

先出设计，再单独交 PR。拟用 `zone id "Name" fill <colour>` 给该区的室外面着色，每个着色分区占一条图例。设计须定清嵌套分区的着色归属，并给出两区不同色、同一区多个室外面共用一条图例、无着色声明时输出逐字节不变的验收用例。

不许：改房间填色或面积，把着色混入 RM9.80 的表格 PR，或从颜色推断停车位和用途。

<a id="rm9-81"></a>

- RM9.81 · 外部贡献 PR #1399：门窗编号旁的可选尺寸标注（#405 的一项） → done （2026-12-11, #1417，含 #1399 的提交）

#### 上一轮设计稿的后续卡（2026-12-11 加，云端车道 B；出自 RM9.23、RM9.34、RM9.65、RM9.66 四份设计稿）

下面十一张卡把四份已合并设计稿里提出、还没立卡的后续项写成卡，状态都是 `todo`。每张卡的"建议放在"只是建议，排期由本地协调者与所有者在 `v3.md` §3 定。卡内的现象与核对都引自设计稿，动手前在当时的 `main` 上重新确认。两项需要所有者决定的事不在卡里替所有者答，列在本节末尾的"待所有者决定"。RM9.23 的 C8（技能描述点名 `finish`）设计稿标为可选、且是发布项，不立卡。RM9.87 承接 RM9.65 标题里的"语法 `todo`"，RM9.88–RM9.92 承接 RM9.66 的"补缺口 `todo`"；两张旧卡的状态留给本地协调者的记录 PR 改。

**spec 余量**　RM9.68 已使用原先留给地板的空间。下面各卡按动手时的生成结果与 `test/llm-spec-drift.test.ts` 核算，删减沿用 RM-D124，不能重复支用旧预留。原稿估算 RM9.83–87 各需约 10、120、150、80、200 个 UTF-16 码元，无法按删减解决时把逐项差额交所有者。

<a id="rm9-82"></a>

### RM9.82 · `finish` 在 `walls from rooms` 下给厨房配家具：写 `against <room>.<edge> offset`（RM9.23 C1） — `todo` · 1 日 · opus · 依赖无；需 ADR 0025 修订

**现象（[设计稿 §4 C1](design/drawing-presentation-audit.md)）：** 推荐的写法 `walls from rooms` 派生的墙没有 id，ADR 0025 第 5 条只允许 `against wall <id> … offset` 与 `in <room> anchor`，所以 `finish` 给这类平面留下一间空厨房。`against <room>.<edge> offset <mm>`（#1301）在 ADR 0025 之后才落地；设计稿手工核对过：四件厨房家具写成 `against r_living.left offset …` 在 `bare.arch` 上编译零诊断，`describe --select furniture` 报 `relation: "against r_living.left offset 7400"`。

**内容：** ADR 0025 第 5 条修订：墙没有 id 时，服务类家具写 `against <room>.<edge> offset <mm>`；候选顺序、"只填空房间"和"不变差"三条不变。`finish` 的 furnish 阶段按修订实施。

**证明：** 先红后绿的 `finish` 测试：`walls from rooms` 下的空厨房得到家具，`validate --strict` 不变差；finish 的各条定律（`test/finish-furnish-laws.test.ts`、`test/finish-corpus-laws.test.ts`）跑遍语料；语料的 SVG、`describe()`、`lint()` 哈希不动（只有 `finish()` 的结果对"派生墙旁的空厨房"移动，逐个列出）。

**不许：** 改家具表（入户门厅一行是所有者的问题，见本节末尾）；为厨房写 `at (x,y)`；改 `against <room>.<edge>` 的语义；在 ADR 修订合并前合入代码。

**建议放在：** 阶段 1b 核心车道的空档（小卡，与 RM9.62(1) 同属 `finish`）。

<a id="rm9-83"></a>

### RM9.83 · 百叶隔断：`fence louvre`（RM9.34 §4） — `parked`（社区优先，原估算不排期） · 1 日 · opus · 依赖 spec 余量 · `[语法]`

**复议条件**　百叶样式先由绘图层试作，见 AF76。若多个接收者要识别可量取的百叶且无法保留语义，再审原提案。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象（[设计稿 §4](design/sheet-layout.md)）：** HABS 探针把立着的百叶隔断画成 `fence panel`；没有百叶样式。

**内容：** fence 加一个样式词 `louvre`，画成沿线的一排短板条。它仍是 fence：不围合房间、不承载门洞、不进 `describe().walls` 与可达图；`describe().fences[]` 只多 `style: "louvre"`。板条节距照 `POST_PITCH` 的做法按每段长度派生，不给语言加新数字。图例不加 fence 行。字形沿线对称，不带手性。

**证明：** 新语言形式的字节恒等律（没写 `louvre` 的语料 SVG、`describe()`、`lint()` SHA-256 不动）；`drawCost` 与 `bounds()` 覆盖每条板条；`test/glyph-chirality.test.ts` 过；spec 增量实测（设计稿估约 10 个 UTF-16 码元）。

**不许：** 把百叶做成墙；画"已不存在的原有墙"（那是现状记录的问题，见本节末尾的 record as-built）；将 RM9.68 已用的余量再次分配。

**建议放在：** 设计稿 §5 推荐的第一项（最小，一个词）；阶段 4 的 `[语法]` 卡之间，spec 余量允许时。

</details>

<a id="rm9-84"></a>

### RM9.84 · 两层画在一张图上：`sheet levels row`（RM9.34 §1） — `todo` · 2–3 日 · opus · 依赖 spec 余量；与 DS19 的先后要先商定 · `[语法]`

**现象（[设计稿 §1](design/sheet-layout.md)）：** 有 `level` 的平面每层出一页（`two.L0.svg`、`two.L1.svg`，PDF 同），每页各带图签与表；小住宅的测绘图通常两层并排一张。

**spec 成本：** 设计稿估约 120 个码元，超过今天的可用余量（见本节开头）。

**内容：** 平面级设置 `sheet levels row`：各层按升序从左到右、同一比例、固定图上间距；每层保留自己的坐标原点；每层一条图名；全图一个图签、一张房间表（按层分组）、一个图例；`paper` 与自动比例按整排适配。不写时仍是一层一个文件；`--level <n>` 仍只出一层。

**证明：** 字节恒等律；`describe()` 仍是每层一项，不知道排法；`W_SCALE_OVERFLOW` 读整排（图纸适配判定，SR-D10 允许移动）；绘制预算是各层 `drawCost` 之和加每层一条图名；`--level` 的输出逐字节不变。

**不许：** 从包围盒派生任何模型位置（排版只用包围盒排页）；把它做成 DS19 的图纸集；重复使用 RM9.68 已花掉的空间。

**建议放在：** 设计稿 §5 的第二项；阶段 4，与 DS19 商定先后之后。

<a id="rm9-85"></a>

### RM9.85 · 自由引线：`callout "<text>" on <id> [at (x,y)]`（RM9.34 §2） — `todo` · 2 日 · opus · 依赖 backlog E.20（或复用它的修法）、spec 余量 · `[语法]`

**现象（[设计稿 §2](design/sheet-layout.md)）：** 引线今天只给放不下的房间名用（ADR 0035）；`notes` 的编号表不指向图上任何东西；探针写不出"原窗框"指向那扇窗。

**spec 成本：** 设计稿估约 150 个码元，超过今天的可用余量（见本节开头）。

**内容：** 只画图的标注：引线端点从目标的形状取（开洞取宿主墙轴线上的中点，墙取 `at <pos>` 的点，家具取锚点，房间取标签点），永不取包围盒或形心；不写 `at` 时文字走 ADR 0035 的放置器。未知目标是带字节区间的 `E_*`。

**证明：** 字节恒等律；`describe()` 与有效性层 `lint()` 不见它，起草层的 `W_ANNOTATION_OVERLAP` 照常读它（ADR 0032）；`bounds()` 覆盖文字框与整条引线；`drawCost` 是一段文字、一条折线、一个点；（建议加）旋转与镜像的 `place` 下端点仍落在目标的形状上；`at (x,y)` 与引线端点受 `MODEL_RANGE_MM` 约束，越界为带区间的 `E_OUT_OF_RANGE`；新增求值在分配前向步数计量器记账。

**不许：** 将 RM9.68 已用的余量再次分配；在 E.20 的引线点问题没修（或没复用其修法）前合并；让编译器决定写什么字；读窗型（设计稿明说不做）。

**建议放在：** 设计稿 §5 的第三项，排在 E.20 之后。

**[十二项对照](design/tsdraft.md)补充验收。** 沿用 RM9.201 已验证的避让和失败分类，固定的文字与指向点不能被移动。改目标、删除目标、重复实例与无位置分别说明。保留既有语法和预算前置，自动放置试验无需先开本卡。

<a id="rm9-86"></a>

### RM9.86 · 图纸级折断线：`break (x,y)->(x,y)`（RM9.34 §3，第一步） — `parked`（社区优先，原估算不排期） · 1 日 · opus · 依赖 spec 余量 · `[语法]`

**复议条件**　交外部图层，见 AF76。装饰性折口不值得单独加语句。真实截断关系或跨格式定位反复丢失才重审。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象（[设计稿 §3](design/sheet-layout.md)）：** 只有楼梯画折断线（`src/elements/stair.ts`、`vertical-glyphs.ts` 的 `breakLineEnds`）；没有图纸级的折断线。

**spec 成本：** 设计稿估约 80 个码元。

**内容：** 只画图的符号：一条直线，中点一个折口，叠画在它跨过的东西上；不隐藏、不截短任何东西（截短长墙是第二步，等真实图纸需要再说）。折口由两个端点构造，所以 `place … mirror` 像镜像门扇一样镜像整个符号。

**证明：** 字节恒等律；`test/glyph-chirality.test.ts` 过（字形本身不带手性）；`bounds()` 覆盖两端与折口；`drawCost` 是一条折线；两个端点受 `MODEL_RANGE_MM` 约束（`E_OUT_OF_RANGE`）；`describe()`、`lint()`、Plan JSON 不见它。

**不许：** 将 RM9.68 已用的余量再次分配；第一步就截短墙或任何图形；让 `describe()` 知道它。

**建议放在：** 设计稿 §5 的第四项。

</details>

<a id="rm9-87"></a>

### RM9.87 · 按卷尺净尺寸写房间：`clear <W>x<D>`（RM9.65 的语法部分） — `todo` · 2–3 日 · opus · 依赖 spec 余量（设计稿估约 200 个码元）、ADR 0027 修订或一份短 ADR · `[语法]`

**现象（[设计稿](design/clear-dimensions.md)）：** 测绘时卷尺量到的是净宽净深，房间却按中线写，作者得自己加减半墙厚（backlog UF.5）。RM9.65 的卡上已有算例：外墙 200、隔墙 100、外墙中线 8000 × 4000，隔墙右移 300 后两间净宽 4150 与 3550、净面积 15.77 与 13.49 m²。

**内容：** 矩形房间可写 `clear <W>x<D>` 代替 `size`，只作输入：由 resolver 换成中线矩形（不改记忆化的解析阶段 `PlanNode`），此后与写 `size` 的房间完全相同（`area_m2` 仍是中线口径，`net_area_m2` 仍是净口径）。每条边的墙厚在几何之前定：相对放置点名的边是隔墙，其余是外墙，可用 `faces <edge> partition|exterior` 改；`walls from rooms` 派生墙之后逐条核对假设，不符是点名该边与修法的错误，不移动任何东西。多边形、圆形房间与手写 `wall` 的平面第一步不接受（带区间的 `E_*`）。总宽与净宽矛盾时用 `keep fixed … at` 交还作者，报残差。

**证明：** 字节恒等律；RM9.65 的两组算例从净尺寸还原中线；矛盾测量给出 `W_KEEP_VIOLATED` 与残差；`describe()` 对 `clear` 与等价 `size` 写法逐字节相同（是否另报 `clear_input` 由实施 PR 决定，只出现在用了它的房间上）；`faces` 与 `dim faces` 无歧义解析，否则换词；推出的中线坐标与长度受 `MODEL_RANGE_MM` 约束（`E_OUT_OF_RANGE`），换算在分配前计步。

**不许：** 将 RM9.68 已用的余量再次分配；改 `size` 的含义；调和互相矛盾的测量（UF.5 明说不在范围内）；第一步从手写墙读厚度；迭代求解边的类别（ADR 0004）。

**建议放在：** 阶段 4，与 U.9（画出净尺寸）、RM9.30 的现状读法相邻；spec 余量放得下时。

<a id="rm9-88"></a>

### RM9.88 · 洗碗机门开着时与对面的冲突（RM9.66 后续 1；NKBA 1.4） — `todo` · 1.5 日 · opus · 依赖规则卡的门（§0）

**本轮边界**　把旧案拆成事实与策略两步。先用合成设备在宿主试算同一扇门关闭、开启和未知深度，保留来源和范围。默认目录没有型号行程，不能按品牌猜。扩展能算则止于反例。只有独立接入都缺相同扫掠事实才按下述门禁再议内置规则。

**现象（[审计 §2 第三例](design/room-type-checks.md)）：** `W_FURN_CLEARANCE` 只看自由摆放的家具，路线规则读的是关着的占地；目录里洗碗机是 600 × 600，没有门。

**外部原型**　比较洗碗机开启范围与对面家具、房门和路线的交集。用已知行程、位置与对照反例，不猜深度，不默认增加 lint。任何专业解释都要标明出处与适用范围。下面是将来提议内置时的附加条件。

**证明：** §0 规则卡的门：公开一对夹具（合法零报、缺陷必报）进 `test/defect-corpus/`，留出的一对只进私有仓库并只报计数；`arch lint --json` 跑遍 `examples/**` 的报出数写进 PR；出处等级写明（NKBA 指南本身的等级先核）。

**不许：** 顺手加 NKBA 1.7 的通道宽度（是数字，归 RM9.89）；为门深编一个默认值；写成合规。

**建议放在：** 阶段 2 的覆盖率冲刺（RM9.6 的队列里，与 CV09、CV15 同列）。

<a id="rm9-89"></a>

### RM9.89 · 给 NKBA 1.6、1.7 的通道宽度定出处等级（RM9.66 后续 2；只出文档） — `parked`（社区优先，原估算不排期） · 0.5 日 · opus · 依赖无

**复议条件**　厨房通道的行业阈值先由规则作者维护。只有官方已作承诺或出现可重现的共同测量歧义，才按旧卡核原文。未核实不得换用通用路径宽度。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象（[审计 §3](design/room-type-checks.md)）：** 厨房工作通道 48–52 in（1.6）与通行通道 36 in（1.7）都是数字，今天没有按 `V`/`S-full` 读过；它们与 `W_PATH_TOO_NARROW`（量的是路线，不是两排柜之间的通道）有重叠。

**内容：** 先核对 NKBA 的编号体系（审计表里厨房规则另引 "guideline 17/20"，与 1.4/1.6/1.7 不是同一套编号）与数字，再读原文，给两条定出处等级；写清与 `W_PATH_TOO_NARROW` 的分工；结论是"可立规则卡"或写进"不检查"清单。

**证明：** 一份引原文页码的短记录（放 `design/` 或补进审计表）。

**不许：** 在出处等级定下前写任何阈值进代码；把 `S-secondary` 写成 `S-full`。

**建议放在：** 阶段 2 的空档，RM9.88 之后。

</details>

<a id="rm9-90"></a>

- RM9.90 · intent 文件加 `fixtures` 数量（RM9.66 后续 3） → done （2026-12-12, #1452）

<a id="rm9-91"></a>

### RM9.91 · 门扇扫进洁具净空：只在无障碍 profile 下（RM9.66 后续 4；ADA §603.2.3） — `parked`（社区优先，原估算不排期） · 1 日 · opus · 依赖规则卡的门（§0）

**复议条件**　特定地区、用途和例外由外部规则处理。复用 RM9.88 区分开启范围与未知输入。独立实现都取不到必要扫掠或余量时先补事实，保留旧卡出处与例外要求。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象（[审计 §3](design/room-type-checks.md)）：** ADA 2010 §603.2.3：门扇不得扫进洁具所需的净地面空间，但单人卫生间在门扇弧线外另有 30 × 48 in 净空时例外。住宅卫生间是单人用，默认应保持安静。

**内容：** 一条只在无障碍 profile 下报的规则，带单人例外；默认 profile 不报。

**证明：** §0 规则卡的门；默认 profile 下语料的 `lint()` 逐字节不动；出处读到 `V` 才用。

**不许：** 在默认 profile 下报；漏掉单人例外；写成合规或升为错误。

**建议放在：** 阶段 2，与 RM9.88 同批或其后。

</details>

<a id="rm9-92"></a>

### RM9.92 · 读 NDSS 表 1 的储藏量与床边通行的出处（RM9.66 后续 5；先读再定） — `parked`（社区优先，原估算不排期） · 0.5 日 · opus · 依赖无

**复议条件**　地区储藏要求和床边通行偏好先交规则作者。公开资料中出现具体误导须立即纠正，反复缺少储藏量等基础读数再复议。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象（[审计 §3](design/room-type-checks.md)）：** 每个床位的内置储藏（NDSS 表 1）还没读；床边通行宽度今天没有 `V`/`S-full` 的出处。

**内容：** 读 NDSS 表 1 与床边通行的候选出处，给出等级；能立规则的另开规则卡（储藏只在 `uk` profile 下），读不到的写进"不检查"清单。

**证明：** 一份引原文的短记录。

**不许：** 用没有出处的阈值；在读完前开规则卡。

**建议放在：** 阶段 2 的空档。

</details>

<a id="rm9-93"></a>

- RM9.93 · 尺寸标注（#1399/RM9.81）的余项 → done （#1558，train #1563，`c0f01658f`；(1) sheet 阶段放标注先记后做，独立计步，超限时只不写 `paper`/`scale`，其余照写；(2) 数据移到旁表 `openingTagsOf`，类型上的 `_openingTags` 标 deprecated、下个主版本删（删掉会被 compat-check 判为破坏性）；(3) 极小宽度印 `<0.01`；(4) `extrasKey` 含标签框；编译器路径 +51 B；余项见 RM9.124）

<a id="rm9-94"></a>

### RM9.94 · `repair`/`fix`（RM9.54）的余项 — `todo`（(2)(3)(4) 已做：#1574，`5216c4cb8`；余 (1)：托管 worker 上 `repair` 回放的 CPU，归协调者，与 RM9.118 的 `cpu_ms` 读数一起做；MCP `fix` 与 CLI 的 lint 修复对齐见 RM9.126） · 0.5 日 · opus · 依赖无

**出自 #1419 的评审。** (1) 托管 worker 上 `repair` 回放的 CPU 时间没有实测，测一次并记录；(2) `unresolvedLevel` 现在不走缓存，确认是否需要；(3) 输入错误的基线按代码屏蔽，同代码的新错误会被掩盖，改为按代码与区间；(4) MCP 的 `fix` 与 CLI 的“无事可做时说明原因”对齐。

<a id="rm9-95"></a>

- RM9.95 · 墙越出建筑、门洞比墙长（RM9.42）的余项 → done （#1576，`81bff6e03`；评审余项见 RM9.126）

<a id="rm9-96"></a>

- RM9.96 · `compile --strict`（RM9.43）的余项 → done （#1562，train #1563，`c0f01658f`；(1) MCP 先查楼层号再查 strict；(2) 协调者定：`--strict` 失败照写 `--error-svg` 错误卡，只有警告时不写，帮助文字与 CHANGELOG 写明）

<a id="rm9-97"></a>

- RM9.97 · 小余项合集 → done （#1562，train #1563，`c0f01658f`；(1) 41 行 RM9.41 钉子补 "was …" 注，提示措辞与 spec 示例未做：`validate --json` 带出提示，动 `KEEP_WEAK_BASELINE`，转 RM9.124；(2) 锚定内联对象数组形；(3) main 上已经过 helper，无需改；(4)(5) 做完）

<a id="rm9-98"></a>

### RM9.98 · Codex 路径：没装 CLI 的机器上第一次离线使用（RM9.25 后续） — `todo` · 0.5 日 · opus · 依赖无

**出自 RM9.25（#1418）。** 两种沙箱设置都用了预装的全局 ArchLang 1.72.1，没有走 `npx`，所以“没装 CLI 的机器第一次离线使用”仍未验证。在干净的环境（无全局安装、无 npm 缓存）各跑一次断网与联网，记录失败点与恢复办法，补进 [codex-path.md](design/codex-path.md)。

<a id="rm9-99"></a>

- RM9.99 · 房间重叠总数（RM9.67 阶段 A）的余项 → done （#1564，`6b08423a3`；(1) 协调者定取代码方案（不改 ADR 0027）：`roomSchedule()` 收层数，按图上同一份额计量，配对测试另用自己的计步器（与解析器同形，不抬上限，计数测试钉住）；(2) `strictDiagnostics` 合成一处，由核心导出；(3)–(5) 做完，1.74.0 已发布段落的说法在 `[Unreleased]` 加更正；余项见 RM9.124 (6)）

<a id="rm9-100"></a>

- RM9.100 · 图纸适配没算并排表带的宽度 → done （2026-12-12, #1473, train #1480）

<a id="rm9-101"></a>

- RM9.101 · `describe --level N` 漏出别的楼层的 `routes`、`outdoor`、`fences` → done （2026-12-12, #1471, train #1472）

<a id="rm9-102"></a>

- RM9.102 · `schedule outdoor` 的线性测试查的是步数公式，不是代码 → done （2026-12-12, #1474, train #1475）

<a id="rm9-103"></a>

- RM9.103 · `route` 的余项 → done （2026-12-12, 第 (2)(5) 项 #1481，第 (3)(4) 项 #1486 train #1487；第 (1)(6)(7) 项先出设计）

<a id="rm9-104"></a>

### RM9.104 · `schedule outdoor` 的小余项 — `todo` · 0.5 日 · opus · 依赖无

**出自 RM9.80（#1464）。** (1) `describe()` 没有图上 SUBTOTAL/TOTAL 的数值：TOTAL 只计有名字的行，`totals.outdoor_area_m2` 计全部，两者口径不同，补一个明示口径的字段；(2) spec 里的那一行提到 `outdoor` 却没有解释，改写时遵守余量；(3) 弧边的室外区等 DS6。

**证明：** (1) 字段与图上数字一致的测试；未选用时语料哈希不动。

**不许：** 改 `totals.outdoor_area_m2` 的口径；重复使用 RM9.68 已花掉的空间。

<a id="rm9-105"></a>

- RM9.105 · spec 几乎满了：开放的所有者问题 → done （RM-D206）

<a id="rm9-106"></a>

- RM9.106 · 第二轮删 spec 里能证明重复的文字，为 BW15 留余量（RM-D206） → done （2026-12-12, #1469, train #1470）

<a id="emb"></a>

#### 分发轨 · 让图出现在别人写文档的地方（RM-D201）

四张卡都不改 `compile()` 的输出，也不加语法。共同的验收：三个月内（到 2027-03-11）至少一个与本项目无关的公开仓库或笔记库用上其中一个入口，并且在 ArchLang 的下一个版本发布后仍在用。达不到就停在已做的卡，不再往下做（`v3.md` §5）。新建公开仓库、向第三方目录提交、发布新的 npm 包或插件，每一次都先停下问所有者。

<a id="emb-4"></a>

- EMB.4 · 分享出去的图带克制署名与"打开编辑" → done （#1613；分享页本已有品牌、Source 与 Make your own，未改；新增 `<arch-plan credit>` 与 Share → Image to share；嵌入页不改，嵌入路径只余约 190 B 且留给 RM9.75）

<a id="emb-1"></a>

- EMB.1 · README 里放 `.arch`，自动生成 SVG：GitHub Action 配方 → done （#1620，仓内 Action 配方，未含独立上架；"README 里的图在 GitHub 桌面与手机网页上都显示"已在 Chrome 1280 px 与 657 px 窄视口核对，5 张编译器 SVG 均加载并缩放）

<a id="emb-15"></a>

### EMB.15 · 在同一份 README 里写源码、看图 — `done`（#1887，余项在卡内） · 1–1.5 日 · opus · 依赖 EMB.1

**现象：** 所有者 2026-12-20 点名要在 GitHub README 里直接看到图。GitHub 只内置渲染 Mermaid 等少数几种代码块，`arch` 代码块会显示成源码，别人的插件改不了这一点，所以只能把图写进 README。今天三条路各差一步：`archlang md` 与 `arch-render` 把结果写进另一份 `README.out.md`，不是读者看到的那份；`actions/compile` 把 `.arch` 文件变成 SVG，图要自己引用；演练场的 Copy Markdown 给出带图的链接，源码一改就要重新复制。

**内容：** 给 `archlang md` 加原地更新：README 里留着 `arch` 代码块，上方放图，源码沿用 `--keep-source` 的折叠写法；再跑一次只换图，不重复插入，其余字节不动。写回沿用已有的原地写入保护（`src/cli/source-hash.ts`）。`arch-render` 加同样的开关，推送后自动提交更新的图。图的文件名不随内容变，源码没变就不产生提交。刷新 `arch-render` README 里过时的版本示例。文档给一段可以整段复制的工作流。

**证明：** 连跑两次，第二次零改动；改一处源码只动那一张图；多个代码块、编译失败的代码块、已折叠的代码块、CRLF 文件各一例；缩进和列表里的代码块不被弄坏。不加新开关时输出逐字节不变。在一个测试分支的 README 上用 GitHub 网页看过，桌面与手机宽度各一次。

**不许：** 改 `compile()` 输出或语法；默认覆盖用户的文件；声称 GitHub 原生支持 `arch` 代码块。上架 GitHub Marketplace、发布 npm 包和发版另问所有者：固定到版本号的写法要等下一次发布才对外可用。

**评审余项（#1887 两轮红队，未在该 PR 做）：** (1) 同一目录下主名相同的两份文档（`README.md` 与 `README.markdown`、`x.md` 与 `x.mdx`）写同名图，互相覆盖，带 `commit` 时每次推送都提交；要么在 action 里查重，要么在文档写明。(2) action 的提交路径在 CI 里没跑过：自测只用 `commit: "false"`；游离 HEAD 的拒绝、`git add` 绝对路径、仓库忽略了 `*.svg` 时 `git add` 以 git 的报错退出，都未覆盖；推送前不 rebase，两次快速推送时后一个非快进失败。(3) `--expected-hash` 只测了读时已过期；渲染与写之间的复查（`writeGuardSeam`）没有进程内测试。(4) 行尾混用的文件，折叠行写成 LF；以四格缩进代码块展示的 ```` ```arch ```` 示例也被当作代码块折叠（`extractArchBlocks` 原有行为）；带标题的图片行或 `<img>` 不认作本块的图，会在其下另插一行（之后稳定）；`--keep-source` 与 `--in-place` 同用时被默默隐含。

**评审余项（#1887 同步后复评，未推）：** `md --help` 里 `--expected-hash` 沿用共用文案，提到 `md` 没有的 `--dry-run`，而带 `-o` 时 `md` 会拒绝该参数；action README 示例的 `actions/checkout`、`actions/setup-node` 用 `@v5`，自测钉的是 `@v7`。

<a id="emb-2"></a>

- EMB.2 · Markdown 站点插件：`arch` 代码块渲染成图 → done （#1625，仓内 Markdown 插件，发包另决）

<a id="emb-3"></a>

### EMB.3 · Obsidian 社区插件 — `parked`（社区优先，原估算不排期） · 2 日 · opus · 依赖 EMB.2（复用渲染）及 EMB.4 或 EMB.1 的外部采用

**复议条件**　Obsidian 工作流、设置和分发开放给社区。官方保留 EMB.2 及兼容验证。沿用 EMB.4 或 EMB.1 有外部采用的前置条件，再看现有渲染接口是否确有缺口。提交目录、建仓或发包仍分别获批。

<details>
<summary>原提案存档，仅供复议时核对，以下排期已撤回</summary>

**现象：** 不少人用 Obsidian 记装修和自建笔记，它的社区插件目录免费，面向的多半不是开发者。

**内容：** `arch` 代码块在阅读视图与实时预览里渲染成户型图，显示诊断；打包核心，离线可用，不发网络请求；可关的"在 playground 打开"链接。按 Obsidian 的提交要求准备单独仓库、README、`manifest.json` 与 release 资产（`main.js`、可选 `styles.css`）；提交走 Obsidian 的社区目录网页（community.obsidian.md），要所有者的 Obsidian 账号关联 GitHub，提交后有自动审核。开工前重读现行要求（docs.obsidian.md 的 submission requirements 与 developer policies）。新建仓库和提交前问所有者。

**证明：** Obsidian 桌面版手动走查（截图存私有证据库）；插件体积；网络面板里没有请求。

**不许：** 遥测；改写用户的笔记。

**建议放在：** EMB.2 之后，并且要等 EMB.4 或 EMB.1 先有外部采用。它面向的多半不是开发者，而 growth 2026-12-13 定位裁定 1 把做代理和工具的开发者定为主要受众；L2 有一个入口被采用就够了。

</details>

#### 对话中的图纸

按 [v3 §3](v3.md#chat-replies) 取卡。[交互约定与四个样例](design/chat-replies.md)定义选择、来源和受限宿主的行为。以下各卡沿用 §0，测试用本仓库的合成输入，不依赖外部服务或私有归档。不新增语法，不提高现有上限。工作量仅计实现与核对。取证时的源码、回放和对照数据在 archlang-lab 的索引中搜 `chat-embed`。

<a id="emb-5"></a>

- EMB.5 · 把回复与原稿配对，复制当前方案 → done （#1621）

<a id="emb-6"></a>

- EMB.6 · 下载当前图纸与可编辑原件 → done （#1634）

<a id="emb-7"></a>

- EMB.7 · 全屏、缩放与返回对话 → done （#1639；真实客户端交接另验 EMB.8）

<a id="emb-8"></a>

### EMB.8 · 用真实客户端核对一次完整交接 — `todo` · 0.5 日 · sonnet · 依赖 EMB.6、EMB.7 和可访问的匹配构建

**内容**　本地核对至少一个支持 MCP Apps 的真实宿主及一个纯文字回退。记录宿主、构建、工具、输入类型、权限、原始结果类型，走完生成、重开、改一次、复制、导出和返回。区分工具返回、看见图、操作成功。

**证明**　保存脱敏观察与失败项。若只有文本，核对摘要、源码与可用附件。若只能模拟，保留缺口并继续不依赖实机的卡。模拟握手、工具列表和静态截图不能替代实机记录。不得为验证自行发布、付费、联系用户或提交目录。

<a id="emb-9"></a>

- EMB.9 · 流式 Markdown 回复的可运行接入示例 → done （#1628）

<a id="emb-10"></a>

### EMB.10 · 沿用选定的方案开始下一轮 — `todo` · 1.5 日 · opus · 依赖 EMB.5、EMB.9

**内容**　在受控示例实现“沿用这版”，再接查看器可用的上下文接口。按会话、调用、版次、输入与出图选项保留可取回的来源、已确认要求与未知项。预览、缩放和重开不改选择。宿主不接受上下文时提供可复制的改图请求与原件。

**证明**　按设计稿先看 B 再选 A，B 迟到，改靠门书桌。核对所选图、复制、保存、下一轮父版本一致。重复测试取消、重连、无权取源和跨会话丢失。来源不明时请求确认。不默认选最后一张，不静默发送消息或持久化私人图纸。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　在受控示例分别让明确人工选择与已授权策略指定下一稿，保留选择来源、策略适用范围与父稿。普通预览没有此权。以 4,300 → 3,950 → 4,100 mm 的隔墙中线位置验证两次比较方向。不能恢复选中稿时先取已存来源，仍不明才请求补充。

**两稿都合格时。** 在上述 A、B 中让同一目标都成立，只改变目标以外一件可辨认的家具朝向。选定非默认稿后，取消下一步、重复确认、重载再继续，所选原件、依赖与家具方向须保持一致，重试不得多推进一版。交换默认顺序再做一次。没有选稿权限时只预览。

<a id="emb-11"></a>

### EMB.11 · 对照原约定解释改图后果 — `todo` · 1–1.5 日 · opus · 依赖 EMB.10，托管比较另依赖 AF25 的 impact

**内容**　示例用 `describe`、严格检查和 `impact` 对比所选源及候选。区分出图、当前检查与原约定。首屏说清目标变化、连带影响及仍待核实的条件。托管端按能力调用，缺比较证据就标为未核实。用[接口对照](design/chat-replies.md#what-a-successful-call-proves)排除仅凭 lint 通过就接受的情况。

**证明**　四例覆盖 3,850、3,600、3,450 mm 与删除下限。末两例 SVG 相同，须分别报告差 150 mm、原约定缺失。另测下限变弱、改目标房间、主动撤销、沿长墙转向的有效方案、缺窗台信息。不能把短边净跨当任意方向的净宽，不从门窗符号推断实际可用性。新 MCP 工具只归 AF25。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一回执既能让程序恢复目标、口径、原件与未决项，也能让人看到为什么继续或停止。偏好同解无需额外确认，明确逐稿确认除外。允许生成两个有代价差异的分支，禁止用选稿证据授权分享。

**复用 [EMB.10](#emb-10) 的两稿。** 人读的说明与程序接手的记录须指向相同父稿并说清保留了哪一处差异。复用 [RM2.2](#rm2-2) 移门例，区分“面积不变”和“新增出口受阻”。新增、消除与未查的分类沿用 [RM9.215](#rm9-215)，不另做比较器。

<a id="emb-12"></a>

### EMB.12 · 核对第三方接入与接手改图的代价 — `todo` · 1 日 · sonnet · 依赖 EMB.9、EMB.11 的本地示例

**内容**　提供可复用的对照任务与空白记录表。相同验收条件下比较静态图加原件、已有网页组件、流式组件和常用 CAD 模板。区分初次配置与复用、提需求者与接收者。先做[新客户端接手的合成走查](design/chat-replies.md#what-a-successful-call-proves)，真实观察独立记录。

**证明**　报告主动用时、重复解释、无谓提问、错误接受、误拒可行方案、接收人重建工作与宿主维护量。外部采用按 RM-D201 原判据单列，未观察就留空。若简单接入同样可靠且省事，保留示例并停止扩大包的数量。不默认招募、加遥测、声称节省时间或把内部使用计入留用。 [AF41](#af41) 复用此表核对下游接手。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把下一项任务交给没有聊天历史的独立进程，核对能否定位所选父稿与原约定。把主动改意、必要补证、系统重复提问分列。全程无人参与属于一种验收场景，不能代替真实采用证据。

<a id="emb-13"></a>

### EMB.13 · 受限宿主中的 PNG 交付 — `parked` · 1 日 · opus · 依赖 EMB.6、EMB.8

**触发**　有接收端实际无法使用 SVG 且能保存 PNG 的记录。核对已有导出路径与限制后开工。

**内容与证明**　浏览器按既有像素与尺寸边界栅格化，检查字体、标注、透明背景、超限、失败回退和版本一致。核对导出前后无额外网络请求。无可用预算时保留 SVG。不得加 Worker 原生依赖、默认署名、后台上传或放宽上限。

<a id="emb-14"></a>

### EMB.14 · 出图成功后的下一步入口（只出设计稿） — `todo` · 0.5 日 · sonnet · 依赖 EMB.12

**内容**　设计稿放 `design/`，列出 Playground 出图成功后可以给的下一步：放进 Markdown（EMB.2）、README 自动出图（EMB.1）、交给代理工具、在编辑器里继续。每项写读者是谁、落到哪一页、离开时带走什么。用 EMB.12 的记录判断接手者实际卡在哪一步，没有记录的入口标为未验证。

**证明与边界**　稿内每个入口都指向已有的页面和可运行示例。不上传或转存当前图，不加追踪参数，计数沿用 RM9.117、RM9.118。不改页面。EMB.12 若显示接手者不缺入口，在稿里写明并停。实现要另一次裁定（[RM-D304](rulings.md#rm-d304)）。

#### 待所有者决定（不替所有者答）

1. **现状记录的写法（RM9.30，[设计稿 §6](design/as-built-reading.md)）：** 是否加 `record as-built` 这一语言形式（设计稿推荐，需要 ADR）；§1 的"观察"一列分法是否对；`E_OPENING_NIB` 在记录里是否仍是拒绝（设计稿推荐仍拒绝），还是走 §4 的选项。答复前不开实施卡；RM9.83 的"已不存在的原有墙"也等这一项。
2. **`finish` 的家具表加入户门厅一行（RM9.23 C2，[设计稿 §4](design/drawing-presentation-audit.md)）：** 给 `entry` 加 `coat_rack`、`shoe_cabinet` 一行。它改公开的家具表（`docs/furniture.md` 印着它，有测试守着两者一致）；设计稿建议随 RM9.82 的 PR 一起交所有者看。

---

<a id="ps-f1"></a>

### PS-F1 · 零基础访客能读懂每个公共入口并完成一次操作 — `parked`（等观察授权；基线已记录） · 阶段 0 文档走查 · 依赖无

**接续走查。** 先读[首次使用记录](../public-surfaces/first-use.md)。50 个静态示例的编辑链接都不带编辑标志，手机上直接打开 Source 无需滚动创建面板，320 px 初始视图中改后尺寸的文字框高 5 px。这些是观察线索。保留新访客自己选的第一条路，再对照另一条路。尚未观察到真人在哪一步受阻。

**输入与范围。** 从公开路由、导航、README、包及编辑器列表生成入口清单。逐项标出页面用途、读者要回答的问题、下一步和代表 URL。覆盖文档首页、入门与专题页、语言参考、示例与展示、Playground 的查看/编辑/分享/出错状态，以及贡献与反馈。共用模板可以共测，逐条列出覆盖的 URL；不同的任务或空态、错态单列。参考页的任务是查到答案，贡献页的任务是找到能认领且有验收条件的工作。

**走查。** 让没写过代码也没用过本产品的人从一个入口开始，先用自己的话说出「这里能做什么、我接下来该做什么、会得到什么」。不给操作提示。用示例改一间房、看到新尺寸，再故意输错、找回原稿、找到反馈。手机窄屏和桌面键盘分别走。已有的首次接触测试见[公开入口设计 §7](../public-surfaces/README.md)。自动检查、代理走查和真人观察分别标注；没有真人观察时保留「待验证」。

**产物与验收。** 每个入口在清单中有对应走查或待验原因。记下第一次误读的原文、卡住的控件、是否求助、能否恢复和完成所用时间。优先把妨碍第一次操作的误读交给 PS-F2，附可复现的入口、任务和预期结果。只看过教程或点开首页不能算完成修改。

**可复测的对照。** 从首页和直接打开 Playground 各做一次，分开记录首次看清房间名、找到编辑入口、改对尺寸、从错误恢复所需的时间。窄屏要分别走直接打开源文和从创建入口进入两条路，记录需要滚动几屏。页面上的距离说明该测什么，只有实际观察才能说明访客在哪一步改走别处。

**读图追问。** 保留首次改尺寸的原任务与计时，完成后另问“哪里变了，哪里没变，你怎么判断”。分别记找不到入口、看不清数值、误读面积口径、误判连带变化和漏看检查。入口或可读性问题交 PS-F2，用已有房间列表、选中卡和局部放大复测。改后数值归 [RM9.49](#rm9-49)。自动走通或文字较小都不能单独触发 [RM9.49a](#rm9-49a)。

<a id="ps-f2"></a>

### PS-F2 · 简化首次操作时读不懂的页面 — `todo` · 分页修订 · 依赖 PS-F1 定位的阻塞

**实施。** 先处理文档首页，再按 PS-F1 的失误处理同类页面。按访客做事的顺序写：先看成品、选与自己有关的入口、动手做一件小事、看懂结果。一屏只解释当前选择；用具体的动词和示例，首次出现的必要术语就地解释。重复段落删去，安装细节、参数和完整参考留在可找到的下一层。遵守首页既有的两个免安装入口、固定标题、社区署名及稳定链接。教程取与本步相符的已核实章节，旁边给出能直接照做的文字步骤。

**验收。** 用同一任务在旧版和修订版走查，记录是否能不靠提示完成以及哪里仍会选错。检查窄屏、键盘、无脚本链接、错误恢复和反馈可达；核对公开分享内容可预览，反馈无需附私人图纸。把修订范围记到具体 URL 或模板，余下的页保留在 PS-F1 清单中。一次首页改版或新增视频链接只结清已复测的路径。

**防止把等待挪到下一步。** 在相同设备和网络下分别量冷开、首次打开示例、第一次有效修改和再次打开。核对直达链接、跨页返回、键盘焦点和减少动态效果设置。首屏更快但第一次改图更慢，仍需查明原因。

## 等待触发（不排期）

| 卡 | 触发 |
|---|---|
| IFC 下游包（archlang-3d M5，见 [RM9.350](#rm9-350)） | 三个外部用户在格式之前先要它，或 Show HN 评论要它；先过 M5 spike 判据；RM7.2 先于它 |
| DS10–DS15 剖面立面 | N10 读过（记为受干扰即可；D3）。~~+ Show HN 之后~~（RM-D43 作废） |
| 3D 能力 M2+ | 由 `packages/archlang-3d` 的维护自定节奏（`../archlang-3d/` 计划已归档）；N10 读数的结论不挡它 |
| RM3.3 mask 导入 | 第二个独立样本 |
| NZ/AU profile、`lint --brief`、FLOORA、MCP 工具分组 | 阶段 F 候选；不等 Show HN（RM-D43），评论与读数只给没开工的重排 |
| 组件接缝单一所有者规则 | 两个 `place` 实例在共享边上对门洞冲突的真实用例 |
| 占用分类、喷淋、地理锚点等建筑标志 | 非住宅疏散或室内地图的外部请求；届时单独提所有者裁定（`README.md` §4，挂起） |
| 电气布置 overlay | 2027-01-31 前 Floorcraft 的电气功能显出用户反响（`README.md` §4）；#1263 的社区包已覆盖初步电气布置，后续先核对尚缺的用例。MEP 留在核心之外（RM-D147、RM-D179） |
| 文档里的社区包列表，先链 #1263 的 MEP 叠加包 | 已完成（RM-D179）：文档站 [/extend](../../../docs-site/extend.md#community-packages) 收录已在 npm 发布的 `archlang-mep`。语言参考 § Community packages 保留收录条件和列表链接。 |
| PS0.16 升 E、无宿主门洞升 E | 2.0 major（与 V.5、V.6、6.7 同桶；RM-D16） |
| CRF9 预览图 CJK 字体 | parked（Worker 体积，ADR 0034 的已知缺口） |
| RM8.1 后的同类位置（楼梯梯段与平台、地面在门洞下的交界） | RM8.1 合并后仍有人指出 3D 的线或缝（`README.md` §5） |

残留卡（CRF3–CRF13、RM4.4、v1 波次 3 的既定项）的去向表在 `README.md` §7.1。

<a id="rm9-107"></a>

### RM9.107 · `describe --level N`（RM9.101）的余项 — `todo` · 0.5 日 · opus · 依赖无

RM9.101（#1471）只收了 `routes`、`outdoor`、`fences`。评审另见：(1) `zones` 在 `--level N` 下仍带出别的楼层的分区，与 [PS0.17](../plan-soundness/cards.md) 重叠，先读那张卡再定归属；(2) #1471 没有写 CHANGELOG 的 Fixed 行，补一行。

**证明：** 双层平面每层一个分区，`--level 1` 只见本层；不带 `--level` 的 `describe()` 对语料逐字节不变。

<a id="rm9-108"></a>

- RM9.108 · `schedule outdoor` 线性守卫（RM9.102）的盲区 → done （#1557，train #1561，`7469d5841`；计数补 Map/Set 迭代、`for…of`、`findLast` 等与 `slice`/`concat`/`join`/`toSorted`、`Object.keys` 等，含空区域的公式与实测同测；`for…in`、手写下标循环、字符串扫描写明为盲区）

<a id="rm9-109"></a>

### RM9.109 · 图纸适配（RM9.100）的余项 — `todo`（(1) 已做：#1579，`2d0f6a2e3`；(2) 关闭：没找到那两个分支相同的 `if`，前提不成立；余 (3)：补记 RM9.80 的路径字节数） · 0.5 日 · opus · 依赖无

(1) 房间名一栏的宽度上界在外门属于另一房间时仍略多报（实测 175.94 mm 对 175.41 mm），只会多报适配不足，不会漏报；收紧或写明。(2) `src/ir/checks.ts` 里有两个分支完全相同的 `if`，删掉死代码。(3) RM9.80（#1466）的 PR 没写路径字节数，补记到该卡。

**证明：** 5,040 例扫描与外墙扫描都不出现假阳性或假阴性；语料的 `describe()`/`lint()` 逐字节不变（适配判定按 SR-D10 可动，须列出）。

<a id="rm9-110"></a>

### RM9.110 · BW15.1 与 BW15.4 的余项 — `todo` · 0.5 日 · sonnet · 依赖 BW15.5

(1) `test/.durations.json` 补上 BW15.1、BW15.4 新测试文件的行（等它们在 CI 跑过一次后用生成器写）。(2) 缺侧向或写错词的 `retaining` 补一条断言：诊断不带提示（hints-free）。(3) `test/retaining.test.ts` 第 57 行的标题还写 "in source order"，改成实际断言的内容。(4) CHANGELOG、语言参考和 `E_RETAINING_SIDE` 的原因文字里"什么都不画"的说法，在 BW15.5 画土壤带时一并改。(5) `retaining` 子句只能写在 `status` 之后、点之前；评估是否放宽顺序（放宽是语法改动，先量 spec）。

**证明：** 每一项一条测试或一处可指的文字改动。

<a id="rm9-111"></a>

- RM9.111 · `terrain`（BW15.2）的余项 → done （(2)(3)：#1556，`752cb14c9`；超上限后至多建 2×(MAX_DIAGNOSTICS+1) 个报告对象，计步照旧；`datum`、`ground`、`sheet`、`status` 进 `UNRESERVED_KEYWORDS`，导入器不再改名；(4)(5)：#1567，`c96c984b1`）

<a id="rm9-112"></a>

- RM9.112 · 墙的地面事实（BW15.3）的余项 → done （#1559，`f06f508d9`；(1)–(3) 做完；(4) 实测见 RM9.123：密集重叠的 200 墙×50 点编译 150.9 s，97% 在墙体接合分类，超线性且不计步）

<a id="rm9-113"></a>

- RM9.113 · 土壤带（BW15.5）的余项 → done （第 (1)(2)(3)(5) 项：#1497，train #1498，`45c6fea8e`；评审后工作量余项 #1499，train #1501，`2549c8f77`；第 (7) 项随记录 PR 改设计稿；第 (4)(6) 项：#1524，`39d859868`）

<a id="rm9-114"></a>

- RM9.114 · gerontec 在 #1382、#1383 验收时的三点 → done （(1) #1495，train #1496，RM-D215 读法 B；设计稿 #1536，`design/small-scale-legibility.md`，RM-D222…D224；(2) PDF 画出地面与图例的填充图案，#1539，train #1542，`d27687d42`；(3) 路线标签自动避开墙与名字，#1549，train #1550，`a8e7fbe4a`；编译器路径 +578 B；余项见 RM9.122）

<a id="rm9-115"></a>

- RM9.115 · 普通弧墙土壤带的填充弦垂（RM9.113 评审余项） → done （#1538，train #1540，`5b4d2ae9a`；弦数取 `max(弧步数, ⌈|扫角|·√(r/8h)⌉)`，上限 4096，每条多出的弦先计 16 步；N3 拆除状态的墙不再计；N1、N2 写明并钉住；编译器路径 +78 B）

<a id="rm9-116"></a>

- RM9.116 · 土壤带（RM9.113）的第二轮余项 → done （(1)(2)(5) 写明并钉住：#1543，train #1545，`fd9744c9d`；(4) 按 RM-D165 重定编译器路径 336,000→344,000，字节逐卡归因：#1544，train #1546，`63ac17950`；(3) `E_STEP_LIMIT` 点名实例与组件、指向 `place` 行：#1547，train #1548，`36652e1df`；余项见 RM9.122）

#### 量得出首次编辑与采用（2026-12-13 插入）

archcanvas-growth 的 `strategy/viability.md` 给 ArchLang 定了五条判据（L1–L5，2027-03-11 复核）。L4 首次成功编辑、L5 二次编辑要在 2027-01-28 前量到基线，否则读作"测量缺口"。页面加载的行为与真人任务分列（RM-D297）。PS-F1 的真人观察等授权。分发计划的 R8 要求"每个投放各带 `ref`，在能计数的落点计数"，而文档站是没有 `main` 脚本的静态 Worker（`docs-site/public/_redirects` 头注）。下面三张卡补这三处。前两张新增数据收集，所有者已批准（RM-D216、RM-D217）；隐私页在同一个 PR 里改。

<a id="rm9-117"></a>

- RM9.117 · Playground 计数"打开示例"与"首次编辑编译通过"（按加载计） → done （RM-D216；#1526，train #1528，`5ad53c558`；编译器路径 +41 B，RM-D218；余项见 RM9.120；合并后第一个整周 2026-12-14…12-20 的计数按 RM-D216 作为 L4 加载比与 L5 代理基线）
  **不许：** 记任何能把两次加载连成同一个人的东西；为 L5 加 id 或本地存储的标识。L5（二次编辑）只用不带 id 的代理：上面来源为 `share` 的 `edit_ok`，加上 issue 与仓库作者的回访（分发手册的口径），在报告里写明是代理。

<a id="rm9-118"></a>

- RM9.118 · 文档站带 `ref` 的落点计数（R8） → done （RM-D217；按 RM-D220 取方案 B：playground Worker 的 `GET /api/r/<ref>`；#1529，train #1532，`e19bff661`；部署前 `cpu_ms` 读数在 #1529，部署后读数已补（#1529）；余项见 RM9.121）

<a id="rm9-119"></a>

### RM9.119 · 社区兼容哨兵加入 `@webwriter/floor-plan` — `parked`（2026-12-13 按本卡停下条件停：1.0.1 把 ArchLang 1.70.0 打进自己的 `dist/`，打包的核心换不进去；触发：对方发布把核心作外部依赖的版本，或所有者批准下面的替代做法） · 0.5 日 · opus · 依赖无

**现象：** L2 要求外部宿主"在下一个版本发布后仍在用"。目前夜间哨兵只装 `archlang-mep`（`test/community-canary/package.json`）。WebWriter 发布了一个以 ArchLang 为构建依赖的户型图组件（growth 的公开足迹研究，`@webwriter/floor-plan` 1.0.1），它是主要受众（做工具的开发者）的现成样本。

**内容：** 先读它的许可与构建脚本，确认在 CI 里装它不跑安装脚本（`--ignore-scripts`）、不需要秘密；再把它加进哨兵，用打包出的核心替换它锁定的版本，跑它自己导出的入口。

**证明：** 哨兵在当前 `main` 上绿；故意改坏一个公开导出时变红。

**不许：** 在哨兵里执行第三方的安装脚本；替对方修代码（RM-D186 的接管规则只适用于 `archlang-mep`）。

**2026-12-13 读到的（未提交任何代码）：** MIT；没有 `preinstall`/`install`/`postinstall`/`prepare`，`--ignore-scripts` 安全、不需要秘密。`@chanmeng666/archlang` 1.70.0 只是 `devDependencies`，运行时依赖只有 `@webwriter/widget`；`dist/webwriter-floor-plan.js` 头注 "includes ArchLang 1.70.0"，编译器在 `dist/chunks/` 里，`dist/` 不按名导入核心，所以哨兵装它测到的是 1.70.0，不是我们的代码。入口是自定义元素（`customElements.define`、CSS 与 `.ts` 导入），在 Node 里要 DOM 与打包。它随包发的 `src/` 按名导入 `compile`、`lint`；替代做法是在哨兵里用 esbuild 把它的纯模块对打包出的核心重打，要动对方的构建，未做，归所有者定。

<a id="rm9-120"></a>

- RM9.120 · 首次编辑事件（RM9.117）的评审余项 → done （#1531，train #1533，`a8233c81d`；七项都做，新生成器 `gen:plan-names`；注释切换 `Mod-/` 不发用户事件，仍不算编辑）

<a id="rm9-121"></a>

- RM9.121 · 旋钮读数（RM9.49）与落点计数（RM9.118）的评审余项 → done （#1535，train #1537，`dc4249c10`；十项都做，(1) 改注释，(6) "Unchanged" 至多 8 行；编译器路径 −3 B）

<a id="rm9-122"></a>

- RM9.122 · 小比例可读性（RM9.114）与 RM9.116 的评审余项 → done （(1)–(3)：#1560，train #1561，`7469d5841`；PDF 房间 `floor` 画图案；组件框原件与子孙副本记帧；移动的标签避开别的路线的箭头翼，计入 `MAX_ROUTE_LABEL_WORK`；(4) RM-D225 关闭；编译器路径 +166 B）

<a id="rm9-123"></a>

- RM9.123 · 绘图阶段不计步的超线性工作 → done （第一张 #1569，`0afa777fc`：墙体接合提速；第二张 #1578，`ef5168a71`：按 RM-D227 把每层的计数上限记进 `E_DRAWING_LIMIT`，ADR 0022 第三条补记按 RM-D229；余项见 RM9.128、RM9.129、RM9.130）

<a id="rm9-124"></a>

- RM9.124 · 本轮（RM9.93/108/111/112/122/96/97/99）的评审余项 → done （(1)(2)(3)(5)(6)：#1568，`39b3e0a4f`；(4) 按 RM-D228 分两张：提示措辞 #1570，`6c0b352a3`，spec 示例 #1577，`504351f61`）

<a id="rm9-125"></a>

- RM9.125 · #1106 坡地车库的余项（地形内墙判定） → done （#1571，`51c56153d`；#1106 已关：BW16 是"本期不做、以后有需求再开"，不是不做，见 RM-D231 与 #1106 上的更正留言，RM-D123 仍成立；评审余项见 RM9.126）

<a id="rm9-126"></a>

### RM9.126 · 地形内墙判定（#1571 第二轮）与 RM9.94/RM9.95 的评审余项 — `done`（#1596，`9cf98d7a9`；余项见 RM9.137） · 0.5–1 日 · opus · 依赖无

出自 #1571 第二轮评审，每项先写在 `main` 上会红的测试。(1) 近平行容差：`parallel()` 用 `PARALLEL_SIN` 1e-12，取整到毫米的衬墙（如外壳边 (0,0)-(7000,2000)、衬墙 (1000,286)-(6000,1714)，或 (0,0)-(8000,1)）把外壳算作遮盖，误判 `interior`；改用与覆盖挂钩的容差（夹角 × 长度 < 墙厚）。(2) 同心弧：同圆心的曲衬墙落在曲外壳上被判 `interior`（`main` 判 `arc`）；同圆心的弧按平行处理。(3) 折墙：一面墙 `p {(4000,0)(4000,3000)(8000,3000)}` 仍保留嵌入，同一路线拆成两面墙则是 `interior`；把这面墙自己的非平行边也算遮盖。(4) 成本：`interiorWalls` 的 JSDoc（成本模型）已过时；按 min(网格遍历, C) 计步，退路为线性（200/400/800 条平行 100 m 斜线：44.5 万 / 230 万 / `E_STEP_LIMIT`）；`covered()` 在遍历格子之前先计步。(5) 测 `status demolish` 的过滤：拆除的交叉墙加四个房间的隔墙（`terrain-ground.test.ts:517` 现有的测试不会红）。

出自 #1576（RM9.95）第二轮评审：(6) 间隙 2 的厚墙探针有假阴性（半墙厚 + 2 mm 的探针在真实间隙对面落进隔墙）；同厚度合并丢掉第 0 轮的真阳性（th4）与较薄墙更长的情形。这两项是已知限度，修好或写成文档化的限度都可以。(7) MCP `fix` 只列出并应用编译警告，`archlang fix` 还列出 lint 警告并应用 lint 修复（如 `W_ALIAS_MATCH`）；这是 #1574 之前就有的差距，MCP 与 CLI 对齐。(8) `scripts/gen-surface.ts` 看不到经类型转换读核心命名空间的使用方（`packages/mcp` 的 `explainUnfixed`、`strictDiagnostics`）。

**证明：** 每项一条测试或一处可指的文字改动；语料的 SVG、`describe()`、`lint()` 逐字节不变。

<a id="rm9-127"></a>

### RM9.127 · 给 RM9.72 腾出嵌入路径的字节（RM-D230） — `done`（#1584，`cbbd89dd1`；楼梯事实移到 `src/lint/stair-facts.ts`，嵌入路径 −7,441 B；候选未做：把 `sameBlock`/`blockDiffers` 从 `lint/rules/vertical.ts` 拆出，约 850 B） · 1 日 · opus · 依赖无

按 RM-D230 在不改行为、不抬预算的前提下，从嵌入路径腾出不少于 1,400 B（gzip），让 RM9.72 在现有预算下合并。

<a id="rm9-128"></a>

- RM9.128 · 墙体接合索引插入按所占格子计步 → done （#1593，`1b6b30996`；每条边按 max(40, 所占格子) 计步，语料最大值不变；余项见 RM9.135）

<a id="rm9-129"></a>

- RM9.129 · 绘图工作的整次编译上限 → done （#1595，`d836db32e`；整次上限 34,913,000 / 2,960,000，所有者按 10 倍收（RM-D233））

<a id="rm9-130"></a>

- RM9.130 · 墙体接合的拆分阶段计步，`lint()` 自己的绘图计量 → done （#1598，`d75279e1a`；拆分上限每层与整次各 3,374,000；网格回退扫描按读取量先计；余项见 RM9.135）

<a id="rm9-131"></a>

- RM9.131 · 声明屋面的独立顶棚坡度（rise/run 或顶棚坡度） → done （#1597，`868bd3e7b`；`slope <rise/run>`，spec 用 77/93 单位（RM-D235）；余项见 RM9.136）

<a id="rm9-132"></a>

- RM9.132 · 屋面的评审余项（#1588 第二轮） → done （#1592，`9641da6d3`；m1 的同名组件被悄悄放置仍开着，见 RM9.136）

<a id="rm9-133"></a>
- RM9.133 · 阳台栏杆画在了有门的那一边（gerontec #1586 评审中发现） → done （#1594，`4f4e1b59c`；核心规则没错，是示例几何偏离外墙面；示例显式写 `rail` 三边（RM-D234）；余项见 RM9.138）

<a id="rm9-134"></a>
- RM9.134 · 3D 预览补上洞口栏杆，`prism` 的常见路径提速（gerontec #1586、#1580 评审余项） → done （#1599，`79f93e503`；楼梯段只省立柱与下横杆、顶扶手连续（RM-D237）；(2) 未做：前提不成立，earcut 用到全部顶点仍会出 T 形接点；余项见 RM9.138）

<a id="rm9-135"></a>
### RM9.135 · 绘图计量的余项（RM9.128、RM9.130 评审） — `todo` · 0.5–1 日 · opus · 依赖无

(1) 接合分类的开洞索引（`cutIndex`）插入仍不计步；以开洞为盒，上界是开洞数 × `MAX_CELLS_PER_BOX`；按格子计且不设下限会让 `offWall300` 越过 10 倍余量，先量再定权重。(2) 拆分阶段一个查询与同一条目共享几个格子就访问几次，只计一次：600 面相同的 1000 mm 墙计 3,034,650（上限内），约 3.6 s。(3) `W_OPENING_OVERLAP` 的 lint 在 300 扇叠放的窗上约 5.2 s。(4) 上限处的内存高于 ADR 0022 写的 512 MB（拆分约 0.6–0.8 GB，分类约 3.3 GB）：下调上限按常设规则，抬归所有者。

<a id="rm9-136"></a>
### RM9.136 · 屋面子句的余项（RM9.131、RM9.132 评审） — `todo` · 0.5 日 · sonnet · 依赖无

(1) 单行块里的屋面（`level 1 "G" { roof … ceilng 800 }`）拿不到屋面词的提示：按语句起点判断是不是屋面行。(2) `eaves`/`ceiling`/`flat` 后跟括号表达式、作用域内恰有同名组件时被悄悄放置：要加语言形式还是警告，归所有者。

<a id="rm9-137"></a>
### RM9.137 · 地形与 MCP `fix` 的余项（RM9.126 评审） — `todo` · 0.5 日 · opus · 依赖无

(1) MCP `fix` 与 CLI 仍不对齐的三处：硬保留规则的回滚、`while` 循环的证明、`skipped` 字段。(2) `src/terrain.ts` 的 `ALONGSIDE_SIN` 与 `src/opening-junctions.ts` 的 `PARALLEL_SIN` 重复：改为引用，证明逐字节不变。

<a id="rm9-138"></a>
### RM9.138 · 阳台栏杆与 3D 栏杆的余项（RM9.133、RM9.134 评审） — `todo` · 0.5 日 · opus · 依赖无

(1) 选项 B：`deriveRail` 的贴墙判定加 `max(1, grid/2)` 的余量，让 `grid` 取整推离墙带的阳台仍识别贴墙边；这是核心默认规则的改动（`describe()` 会变），先问所有者。初次接触的平面会撞上这个取整陷阱。(2) `docs/language-reference.md` § Balconies 说外墙面两种约定都认，墙厚一半不在网格上时不成立：写明。(3) #1594 的小项：kit-of-parts 注释差 1 mm，CHANGELOG 的"中点"措辞。(4) 不带 `--only` 的 `gen:3d-assets` 会让无关的六个平面的 MP4 重新编码出不同字节：查清是否确定性。(5) 3D 洞口栏杆每条边都与所有楼梯求交，`buildMesh` 在 row-houses 上 61→75 ms：先按层过滤。

<a id="rm9-139"></a>
### RM9.139 · 净高事实的余项（RM9.73 评审） — `todo` · 0.5 日 · opus · 依赖无

(1) `describe()` 没给 `clear_height` 时（没写 `slab`/`clear`，或 `slab-above-too-thick`），上面有楼层的那层仍读整条内衬：有上层而无净高时按该层写的 `height` 封顶；`slab-above-too-thick` 时以原因略去该房间；CHANGELOG 那句"never more than the storey's clear height"按实改。只有层高不到 2 m 的构造输入受影响。(2) 嵌入路径余量约 900 B：RM9.74、RM9.75 之前先腾字节（RM-D230 的做法）；候选见 RM9.127。

<a id="rm9-140"></a>
### RM9.140 · `roof polygon` 的坡面：逐边类型推斜脊（#1603，gerontec） — `done`（2D 坡面由外部 #1657 交付；#1734 第 1 点的屋脊线由 #1823、3D 坡面由 #1839 交付，#1603 已关） · 设计 1 日 · opus · 依赖 RM9.72、RM-D240；实现依赖 spec 余量

#1603：转角外廊的单坡屋面绕过一个外角，三片坡面，两条斜脊；今天 `roof polygon` 只画轮廓，3D 只建一块平板并隐藏。先出设计稿（`docs/plans/product-roadmap/design/`），不写代码：复用 RM9.72 的屋面模型（`top`、`pitch`、高度与 `MODEL_RANGE_MM`），比较报告人提的逐边 `wall`/`eave`/`verge` 与其他写法，写明斜脊与天沟怎样由直骨架（等坡时为角平分线）得出、精确判定与有界计步、2D 画法（斜脊虚线，按 RM-D188 是否需显式选用）、3D 在所声明楼层建坡面（RM9.77）、与 RM9.78 斜脊/歇山的分工、`describe()` 是否出事实。量 spec 字节（现余约 16 单位），定语法前问所有者。报告人愿意出 PR：设计稿定了再请他开。外部 PR #1657（gerontec，实现）的评审余项记在这里，不另开卡：mn1 单条檐线的费用是平方级；mn2 `tidy()` 未计步；嵌入路径多约 533 B 先请贡献者削字节（RM-D266）；spec 的 `edges` 文字另由维护者 PR 补。

**#1734 第 1 点加：** 斜脊画出来之后，`roof overhang … ridge x|y` 的屋脊用同一线型、同一图层（`A-ROOF`）画出，不让同一个屋面因写法不同而一个有脊、一个没脊。两侧不等坡时（RM9.207）屋脊位置由高度推出，所以屋脊只在 RM-D188 的选用开启时画；关闭时逐字节不变，设计稿 `roof-polygon-pitches.md` 的"没有 `edges` 的方案逐字节不变"照旧成立。若要默认画，先改设计稿并问所有者。可以随此卡实现，也可以在它合并后另开小 PR；`describe()`/`lint()` 不动。

**2026-12-18 余项：** #1657 在 `f26051f` 只修了 12-16 评审第 1 条；12-18 再评后在 PR 上列出余项（hips 规范顺序与方向、`E_ROOF_PITCH` 修复文字、`E_ROOF_EDGES` 原因补 doubles back 与 no face of its own、`dropFolds` 对非精确交点、按 RM-D303 自带 `edges` spec 文字、嵌入字节）。嵌入超限先请贡献者削减，再按实测问所有者（RM-D311）。我方小项：`tidy`/`dropFolds` 在计步之前分配。

**完成（2026-12-19）：** 外部 PR #1657（gerontec）直接合并为 `39bccb91c`（fork PR 不上列车，合并前 main 冻结，CI 37 项全绿即合并结果）。贡献者在 `e7e9d78`、`3662658` 交了 12-18 的六项：hips 排序并定向，坡面按规范环序（最小点起、单一绕向）裁切再把边号映回；`E_ROOF_PITCH` 指向 `edges`；`E_ROOF_EDGES` 原因补 doubles back 与 no face of its own；`dropFolds` 并入 `tidy()`，与 `simple()` 共用容差的 `folds()`；`edges` 的 spec 行随 PR（RM-D303）。我方在其分支上：两次合并 main（生成文件重生成，`test/roof-edges-byte-identity.test.ts` 加 `30_000` 逐测试超时）；修评审 M1（只沿墙来回折返的轮廓躲过只在檐口角做的折回检查，`tidy()` 未计步，3 万点 `lint` 19.9 s 不报 `E_STEP_LIMIT`）：任何角的折回都拒，`tidy()` 每次调用前按 `ceil(m²/RING_READS_PER_STEP)` 计步，同一输入 2.2 s 报 `E_ROOF_EDGES`。体积按 [RM-D320](rulings.md#rm-d320) 另由 #1796 重取：embed 331,891 / 332,500，compilerPath 346,681 / 347,500；spec.llm.md 29,830 / 30,000。**余项（评审，不阻断）：** (1) 没有只在去掉第 2 项修复时才失败的测试：带小数坐标的斜向近折回躲过精确的折回检查，只靠 `tidy` 的计步兜住，加一个必须停在 `E_STEP_LIMIT` 的用例。(2) `tidyCost` 只是近似：每轮实读约 3m，而 m²/14 只付 m；不删点也付 m²，单檐线接近自交上限（约 2,900 点）时可能多出约 29% 而提前触发 `E_STEP_LIMIT`；改为在 `tidy()` 每轮重扫前计步最准。(3) 头注释说准入检查对整毫米点精确，小数点构成的近折回会被接受并清理，写明或加容差拒绝。(4) `docs/language-reference.md` 与 `CHANGELOG.md` 的拒绝清单缺 doubles back 与 no face of its own。(5) 规范环序测试只比 hips，不比 `surfaces` 与 `z`，且直角矩形坐标精确，可能证明不了规范环序的必要；加逐面比较或一个去掉 `cring` 就失败的用例。(6) “no face of its own” 拒绝没有测试（可能只由浮点误差触发，若不可达写明）。(7) `E_ROOF_EDGES` 修复文字里 “(valleys are a later card)” 是内部用语。

<a id="rm9-141"></a>
### RM9.141 · `W_ROOM_UNREACHABLE` 的余项（gerontec #1600 评审） — `todo` · 0.5 日 · opus · 依赖无

(1) 厚墙（墙厚过 200 mm 的默认容差）一侧墙面处的门，门后有房间但门点没碰到它：仍只给通用提示"加一扇门"，而房间已经有门；真正的原因是门点的位置，给一条说明这点的提示。(2) `door … wall nosuch`（宿主墙不存在）在 `lint()` 里不报任何诊断，门没有宿主墙：查 `compile()` 是否报，没有就补一条。

<a id="rm9-142"></a>
- RM9.142 · `window … width 1200` 换行后接 `wall id=…` 报 `E_PARSE`（RM9.74 执行中发现） → done （#1614）

<a id="rm9-143"></a>
- RM9.143 · MCP `compile` 的 `overlay` 选项补上 `headroom`（RM9.74 评审） → done （#1617）

<a id="rm9-144"></a>
### RM9.144 · 双扇对开推拉门：`slide both` 或新门类（#1605 第 1 部分，gerontec） — `done`（外部 #1783 交付，2026-12-19；RM-D246 取选项 A） · 设计 0.5 日 · opus · 依赖 RM-D243；实现依赖 spec 余量

#1605：2000 mm 推拉门两扇各 1000 mm，分别滑向两侧，中间开敞；今天 `sliding` 只有一整扇，`double` 是平开，`glazed_sliding` 一固一动。先出设计稿，不写代码：比较 `slide both`（`sliding`/`pocket` 的第三个方向，两扇各 `width/2`）与新门类（如 `sliding_double`）；平面画两扇及各自滑轨，`W_POCKET_RUN` 两侧都查；`describe()` 的门事实怎么表达；按 iron laws 证明旧平面逐字节不变，新门形不带手性。spec 余量约 5 单位：先删可证明的重复腾位，量出缺口再问所有者。设计定了在 #1605 贴链接，请报告人开 PR。

<a id="rm9-145"></a>
### RM9.145 · 3D `--doors plan` 按 `open` 停开推拉门（#1605 第 2 部分，gerontec 的 PR） — `todo` · 0.5 日 · 外部贡献者 · 依赖无

`build --doors plan` 今天只转动平开与双开门，推拉门总是关着建在墙里。按 `open` 把门扇停在开口旁的墙面上（RM9.144 落地后也停开两扇）。只动 `packages/archlang-3d`，不改核心与 spec。报告人开 PR：一次新上下文评审，可直接推修复到他的分支（RM-D243）；按 3D 规则重生成受影响资产，比对升墙中途的帧，更新 `docs-site/3d.md` "门是关着的"那一句。

<a id="rm9-146"></a>
### RM9.146 · 斜屋面窗：`roof_window`（#1608 第 1 部分，gerontec；从 RM9.78 拆出） — `done`（平面部分由外部 #1787 交付，2026-12-19；3D 的洞与框转 [RM9.282](#rm9-282)；RM-D248 取选项 A） · 设计 1 日 · opus · 依赖 RM9.72、RM-D244；实现依赖 spec 余量

#1608：屋面上的窗（宽、长、所在屋面），平面上在屋面下一层画虚线，3D 里在屋面开洞、装窗框和玻璃。先出设计稿，不写代码：语法（报告人提议 `roof_window at (x, y) width <mm> length <mm> [roof <id>]`）、平面画法与图例、对净高事实（RM9.73）和净高线（RM9.74）有无影响、3D 的洞与框、`describe()` 报什么、spec 字节从哪里腾。#405 的屋顶窗也归此卡。椽子、脊檩、`Wechsel` 不在此卡（RM-D245）。RM9.78 余下的组合屋面与其他穿透件仍按其触发条件停放。设计稿出来后在 #1608 贴链接；定语法与 spec 字节时问所有者，之后请报告人开 PR。

<a id="rm9-147"></a>
- RM9.147 · `costedOverlapIndex` 的格子遍历少计约 20 倍 → done （#1655；格子遍历按 `rangeCells × 18` 计，`CELL_WALK_READS`）

<a id="rm9-148"></a>
- RM9.148 · 回退路径的列、行键排序未计步 → done （#1705，列车 #1708；余项并入 RM9.183）

<a id="rm9-149"></a>
- RM9.149 · `room-pairs` 的跳过措辞把预算耗在墙索引上算成房间的错 → done （#1704，列车 #1710）

<a id="rm9-150"></a>
- RM9.150 · 前缀与截断测试抓不到"计在工作之后"的计步 → done （#1712，列车 #1715；查到的晚计步并入 RM9.184）

<a id="rm9-151"></a>
### RM9.151 · 分析预算按层计，十层相加没有上界 — `todo` · 0.5–1 日 · opus · 依赖无

车道：本地核心；若要改预算则归所有者。类别：核心计量。观察：10 层、每层两排 300 间，合计 5000 万步、9.7 s、35.8 万条诊断。要做：定每方案总预算或 `lint` 诊断条数上限；抬预算归所有者，往下重取按常设规则。证明：上述构造输入在界内返回。

<a id="rm9-152"></a>
- RM9.152 · 标签挪位在 `lint` 与 `reroll` 里不计步 → done （#1663；上限 RM-D264；`compile()` 的标签挪位上限归 RM9.178）

<a id="rm9-153"></a>
### RM9.153 · 其余偏慢的 lint 规则 — `todo` · 1 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：annotation-overlap 2.2 s、wall-end-short 0.8 s、floor-unassigned 0.55–1.6 s，房间命名约 n^1.5。要做：逐条量、计步、必要时降复杂度。证明：构造输入时间与步数读数前后对照，语料摘要不动。

<a id="rm9-154"></a>
- RM9.154 · `reroll` 的步数对齐耗时，核心预算本身就够托管用 → done （#1669；RM-D260 的停止条件未触发，riverside-house 25,847,019 步、3 条建议、`complete`；#1615 随后合并）

<a id="rm9-155"></a>
- RM9.155 · 无障碍图注里的房间邻接不计步 → done （#1638 已做：图注与 `describe()` 同走 `meteredAdjacency`；图注不读邻接却付步数，归 RM9.195）

<a id="rm9-156"></a>
- RM9.156 · CLI 文本版 `describe` 与演练场忽略 `adjacent_omitted` → done （#1676；余项归 RM9.188）

<a id="rm9-157"></a>
- RM9.157 · CLI `archlang reroll` 应报告 `complete` → done （#1659）

<a id="rm9-158"></a>
- RM9.158 · #1624 的余项：N1、N3 → done （#1709，列车 #1715；N3 取 0.005 m²、按物件各片求和；余项 RM9.196）

<a id="rm9-159"></a>
### RM9.159 · stdio 的 `ast` 先建完整棵树再查 4 MiB 上限 — `todo`（#1664 已合并，只做了一半：stdio 的 `ast` 遍历时计数，超 4 MiB 即停；余下 11 MB 输入的解析阶段仍要约 5.7 s、1.5 GB，界限要么核心 parser 的节点或步数预算，要么 stdio 源码上限，后者是新上限，归所有者） · 0.5 日 · opus · 依赖无

车道：本地核心（`packages/mcp`，可能要动 `src/plan-json/`；RM-D258）。类别：MCP。观察：11 MB 的源码要 1.6 GB、10 s；超过 V8 字符串上限时答 `internal`。要做：遍历时计数，超限即停并答明确的超限错误。证明：该输入快速返回、内存有界。

<a id="rm9-160"></a>
- RM9.160 · MCP `compile` 工具的 `overlay` 枚举缺 `woflv` → done （#1652）

<a id="rm9-161"></a>
- RM9.161 · 托管服务器的 `E_RATE_LIMITED`、`E_INPUT_TOO_LARGE` 修复文本与 `explain` 仍写 npx → done （#1674；表在 `packages/mcp/src/hosted-fixes.ts`；其余托管措辞余项归 RM9.185）

<a id="rm9-162"></a>
- RM9.162 · 共享 skill 的命令式 CLI 步骤在托管上下文里要改写 → done （#1654；共享 skill 的 CLI 步骤在托管上下文里改写为 MCP 工具，生成 `llms-full.mcp.txt`）

<a id="rm9-163"></a>
### RM9.163 · `packages/mcp` 里补 Plan JSON 哈希，恢复查看器的 Plan JSON 复制 — `todo` · 0.5 日 · opus · 依赖无

车道：本地视觉（独占 `packages/mcp-worker/src/viewer/`）。类别：MCP。观察：查看器现在不提供 Plan JSON 复制。要做：在 `packages/mcp` 出 Plan JSON 的哈希，据此恢复查看器里的 Plan JSON 复制。证明：复制出的 Plan JSON 与哈希相符。

<a id="rm9-164"></a>
### RM9.164 · 部署冒烟的 `/v` 固定版本检查在 Worker 滚动发布时抖动 — `dropped`（并入既有验收，见正文） · 不再单计 · sonnet · 依赖无

滚动发布的 302 已由 [RM9.239](#rm9-239) 和 #1809 覆盖，含耗尽后的拒绝。其余重定向与版本对照并入 [RM9.278](#rm9-278)，不再单排查看器车道。

<a id="rm9-165"></a>
### RM9.165 · 查看器的真实浏览器（Playwright）测试 — `todo` · 1 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：RM9.50 接受的偏差：拖动、Fit 只靠单元测试。要做：加一条真实浏览器的查看器测试。证明：测试在 CI 里跑。

<a id="rm9-166"></a>
### RM9.166 · EMB.6 的余项：`downloadFile` 用 SDK 的 60 s 超时，净化器注释未计，无 Web Crypto 的名字 — `todo` · 0.5 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：三点：`downloadFile` 受 SDK 60 s 超时；净化器的注释没有计入；没有 Web Crypto 的宿主里文件名怎么取。要做：逐点定做法并写明。证明：各有测试。

<a id="rm9-167"></a>
- RM9.167 · 开洞语句之后的畸形墙语句被读成该开洞的 `wall` 子句，诊断变差 → done （#1685；余项归 RM9.189）

<a id="rm9-168"></a>
- RM9.168 · `compile()` 拒绝以 BOM 开头的源码，而 CLI 的 `source_hash` 相符 → done （#1656，RM-D261；词法器跳过开头的 U+FEFF，所有入口一致）

<a id="rm9-169"></a>
### RM9.169 · 屋面窗给 `W_BEDROOM_NO_WINDOW` 记入（RM9.146 的后续） — `todo` · 0.5 日 · opus · 依赖RM9.146 的实现

车道：本地核心。类别：核心语言。观察：RM9.146 的后续：只有屋面窗的卧室是否算有窗。要做：按设计稿定是否记入。证明：`lint()` 的变化被列出。

<a id="rm9-170"></a>
### RM9.170 · `schedule openings`（出自设计稿） — `todo` · 1 日 · opus · 依赖RM9.144、RM9.146 的设计

车道：本地核心；spec 余量归所有者。类别：核心语言。观察：出自 RM9.144、RM9.146 的设计稿。要做：定形式，量 spec 字节后再问所有者。证明：新语言形式的字节同一律。

<a id="rm9-171"></a>
### RM9.171 · 折叠门的"两扇都滑"（出自 RM9.144 设计） — `todo` · 0.5 日 · opus · 依赖RM9.144 的实现

车道：本地核心。类别：核心语言。观察：出自 RM9.144 的设计稿：折叠门的"两扇都滑"。要做：定是否做及写法。证明：旧平面逐字节不变。

<a id="rm9-172"></a>
### RM9.172 · 坡度的 rise/run 记法（出自 RM9.140 设计） — `todo` · 0.5 日 · opus · 依赖RM9.140 的实现

车道：本地核心。类别：核心语言。观察：出自 RM9.140 的设计稿：坡度的 rise/run 记法。要做：定是否做及写法。证明：旧平面逐字节不变。

<a id="rm9-173"></a>
### RM9.173 · WoFlV 表的标题与表头没有图纸文字键 — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：绘图。观察：RM9.75 的表标题与表头没有 sheet-text 键。要做：补键并走同一路径。证明：默认文字不变；选项关闭时页面逐字节不变。

<a id="rm9-174"></a>
### RM9.174 · 弧墙带在 WoFlV 里不是切割者 — `todo` · 0.5–1 日 · opus · 依赖无

车道：本地核心。类别：绘图。观察：弧墙带在 WoFlV 里不是切割者。要做：定是否让它切割，或在表里写明原因。证明：弧墙构造输入的表读数。

<a id="rm9-175"></a>
### RM9.175 · WoFlV 表超出 `MODEL_RANGE_MM` 时被悄悄丢弃 — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：绘图。观察：表的坐标越过范围时不印也不报。要做：按 `E_OUT_OF_RANGE` 的规矩报告。证明：构造输入得到诊断。

<a id="rm9-176"></a>
### RM9.176 · Dependabot 的 20 条开发与 CI 依赖告警 — `done`（RM-D308） · M · opus · 依赖无

车道：本地，不是核心改动。观察：20 条开放告警，都在开发与 CI 依赖：vitest 2.1.9 与 tinypool 1.1.1（严重：UI 服务器读文件；tinypool 原型污染）、vite 5.4.21/6.4.5、esbuild 0.21.5/0.25.12、glob 10.5.0、minimatch（含 `.github/publish-tools` 的锁文件）。要做：vitest 升大版本并带上 vite、esbuild，手工升级并守 7 天冷却（`--before`），单独上一趟列车；`publish-tools` 的 minimatch 另升。证明：CI 绿，告警清零或余下写明原因。所有者 RM-D262：这一轮做、单独一趟列车；本轮没做到，下一阶段排在本地核心车道最前，单独一趟列车。

**2026-12-17 一轮（RM-D281–RM-D283）：** #1694（草稿）把 vitest 2.1.9 升到 3.2.7、vite 6.4.6，`publish-tools` 的 minimatch 用 11 覆盖，并改 `scripts/digest-preview/vitest-shim.ts` 的 Error 比较以对齐 vitest 3（RM-D281）。CI 红，暂停（RM-D283）：vitest 3 让跑过 5 s 的同步测试失败（42 个，要逐个给超时，不许抬全局 `testTimeout`）；Linux 上从 `/tmp` 导入模块失败（`test/helpers/tmp.ts:49`）。另：垫片的 Error 规则缺测试，符号键、自引用 `cause` 未处理；仍开 8 条告警（#6–#9、#15、#16、#18、#20）。保留 Node 18（RM-D282）；去掉 Node 18 或上 vitest 4 归所有者。重做时按 7 天冷却重取版本，单独一趟列车。

**2026-12-18 重做（#1761）：** 版本按冷却重取（vitest 3.2.7、vite 6.4.6）；逐测试超时；`/tmp` 导入由 `vitest.config.ts` 的 `server.fs.allow` 修复；vitest 3 工作进程 60 s 固定 RPC 超时由测试间让步与长测试内让步解决（RM-D308）。评审后余：夜间 `fuzz-deep` 在 FC_SCALE=10 下的超时、Dependabot 告警逐条说明、publish-tools 的 minimatch 11 冒烟、冷却日期证据。

**完成：** #1761（#1694 的重做），train #1781（合入 b223a5b8d）；此前列车 #1772、#1775、#1779 因 Windows 计时与一次 Playground 3D e2e 等待被关闭。版本 vitest 3.2.7、vite 6.4.6、minimatch 覆盖 11.0.12（publish-tools 冒烟通过）。测试侧让步（RM-D308）：逐测试超时（字面量；超过 120 s 的列在 `SLOW_ALLOWED`）；`yieldToEventLoop` 在测试之间让出（setup 文件经 `test/setup/fast-check.ts` 引入）；24 个长同步测试开头调 `settleWorkerRpc()`（`test/helpers/event-loop.ts`）；根 `test/` 下 21 个性质改为带让步的 `fc.asyncProperty`；`SLOW_ALLOWED` 为 `test/fuzz.test.ts` 加一行，三个测试 300 s（RM-D308 延伸，所有者 2026-12-18）。**余项：** (1) 合并后第一次定时夜间是 `fuzz-deep`（FC_SCALE=10）、`full-matrix` 与 `coverage` 的证据，要读；仍为 30 s 的 fuzz 性质与未定种子的最可能红。(2) 四个测试在 Windows 上用到超时的 54–66%（sheet-annotations reissue 79.8 s/120 s、merge-train 构建 73.1 s/120 s、repair-no-worse 普查 64.6 s/120 s、finish-sheet-degrade 156 s/240 s）：在那里超时须加 `SLOW_ALLOWED` 行（所有者）。(3) 8 条 Dependabot 告警仍开，各自只能由 vitest 4 修复（RM-D282；表在 #1761 正文）。(4) `taste-invisible` 的收集很重（Node 22 上约 39 s），未动。(5) `lint-messages-id-free` 把清扫的 promise 记住，首次失败会让第二个测试一并失败。

<a id="rm9-177"></a>
- RM9.177 · 公开入口与图元模块的过时注释（AF38 #1653 报出） → done （#1683）

<a id="rm9-178"></a>
- RM9.178 · `compile()` 的标签挪位超限后停止挪位，不拒绝方案 → done （#1666，RM-D265；新目录码 `W_LABEL_LIMIT`；`NOT_REPRODUCED` 守卫 68 改 69，RM-D269）

<a id="rm9-179"></a>
- RM9.179 · CLI `reroll --json` 在有错误的方案上也答 `ok:true` → done （#1711，列车 #1713；不加 `error_kind`，同 `fmt`；余项 RM9.197）

<a id="rm9-180"></a>
### RM9.180 · 托管 `reroll` 的 `cpu_ms` 在 Cloudflare 上没量，README 的 `reroll` 行缺 `complete` — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心（部署之后）。类别：MCP。观察：RM9.154 的 4 s 目标是本地实测，托管 `cpu_ms` 5000 没在 Cloudflare 上量过；`packages/mcp/README.md` 的 `reroll` 行没写 `complete`。要做：部署后用 `measure-cpu.mjs` 量单层各形状与最大语料；补 README 一行。证明：读数记在卡里；超出则回到 RM9.151。

<a id="rm9-181"></a>
### RM9.181 · `reroll` 的基线 `lint()` 没有自己的"画得下"检查，方案自身的分析不计步，CHANGELOG 耗时互相矛盾 — `todo` · 0.5–1 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察（#1669 评审）：基线的 `lint()` 不先做 fit 检查；方案自身的 `describe()`、`lint()` 分析未计步；CHANGELOG Unreleased 里 `reroll` 的两条耗时不一致（旧 7–30 s，新 1–3.5 s）。要做：基线补 fit 检查并计步；CHANGELOG 两条合成一条实测。证明：构造输入在步数上限内返回；摘要不动。

<a id="rm9-182"></a>
### RM9.182 · 300 道重叠弧墙：`compile()` 约 5.8 s 才报错 — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察（#1669 评审）：300 道互相重叠的弧墙，`compile()` 约 5.8 s 后以错误返回；未查原因。要做：先定位哪一段不计步，再按先计后做补。证明：同一输入快速返回；语料摘要不动。

<a id="rm9-183"></a>
### RM9.183 · 格子索引与榫接的计量余项（RM9.147 评审） — `todo` · 0.5 日 · opus · 依赖RM9.147

车道：本地核心。类别：核心计量。观察：单轴反向的查询会走未付费的列（现不可达）；`joinery.ts:403` 的 `rangeCells` 每格只计一次；建索引对长而一行的盒子少计（每桶 261–880 ns，假定 160）。要做：三处按实测计，先计后做。证明：构造输入在界内返回；索引相关摘要不动。

RM9.148 评审另记：榫接 `splitAll` 的回退不计价（3.9 KB 的输入跑 5.6 s，无上限；可让键保持有序再二分，或按切分单位计价，抬上限归所有者）；回退最多可比格走贵约 9 倍；`src/geometry/grid-index.ts` 文档两处小项（N1、N2）。

<a id="rm9-184"></a>
### RM9.184 · 未付费的前置工作与偏慢的标签锚点（RM9.152 评审） — `todo` · 1 日 · opus · 依赖RM9.152

车道：本地核心。类别：核心计量。观察：`strokeLines`、`wallBands`、`meanExtent`、`BoxSums` 的建立不计步；`outdoorLabelAnchor`/`polygonLabelPoint` 在 65,000 顶点的室外多边形上，每次 `lint` 图要 2.3–4.5 s；`test/drawing-meter.test.ts` 单文件约 154 s。要做：逐项计步，必要时降复杂度；测试按需拆开。证明：前后读数对照；摘要不动。

RM9.150 的计步顺序测试另查到四处计在工作之后：`src/label-placement.ts` 的 `BoxSums.sum`（:484–485）、`relocate`（:1061–1062）、`meanExtent`（:1085、:1097）、`wallBands`（:1071）。做时给 `test/charge-order.test.ts` 各加一处植入，证明先计后做。

<a id="rm9-185"></a>
### RM9.185 · 托管面仍留着只有 CLI 才有的步骤与 shell 修复（RM9.161、RM9.162 余项） — `todo` · 0.5–1 日 · sonnet · 依赖无

车道：本地核心。类别：MCP。观察：托管工作流仍写 CLI 才有的步骤（`validate --stage/--intent`、`score`、`preview --review`、`impact`、`describe --select/--room`、`context --section`、`compile plan.json`、`manifest --json`）；托管 `explain` 对 `E_PNG_DEPENDENCY`、`W_CJK_FONT_MISSING`、`E_IMPORT_OUTSIDE_ROOT` 仍回只有 shell 才能用的修复；`playground/worker/app.ts` 仍发 npx 修复；托管措辞可以点名包。要做：逐处改成托管能用的说法，CLI 字节不动。证明：托管面无只有 CLI 的步骤与 npx；CLI 输出逐字节不变。

<a id="rm9-186"></a>
### RM9.186 · 文档把 span 叫"字节偏移"，实际是 UTF-16 单位（RM9.168 余项） — `todo` · 0.5 日 · sonnet · 依赖无

**第三方实测**　补核 `scripts/templates/extend.md` 两处 span 和生成页。分别确认提议与诊断的偏移契约，用中文与代理对字符对照 UTF-16、UTF-8 和行列。切片必须指回原语句，不能套用一种单位到全部接口。若需改铁律措辞先提裁定。

车道：本地核心。类别：文档。观察：`docs/language-reference.md` 约 5036、5058 行与 `src/diagnostics.ts` 约 322、436、444 行说"byte offsets"，span 实为 UTF-16 单位，`offsetToLineCol` 的第 1 行规则也要写明；`diagnostics-volume` 生成器从不产出 U+FEFF；CHANGELOG 里 RM9.168 一句"同一幅图"与 `annotate` 的 `data-span` 平移不符。要做：三处按事实改；生成器加一条带 BOM 的输入。证明：文档与代码的单位一致；漂移绿。backlog NR.8（#946）的正文已记 #1656 完成；标题仍是 `todo`，因为 `gen:backlog-index` 不收 `done` 标题，要先跑 `backlog:archive`（需要相邻库）再搬走。

<a id="rm9-187"></a>
- RM9.187 · `W_LABEL_LIMIT` 的整方案提示没有 `compile()` 层测试 → done （#1714，列车 #1716）

<a id="rm9-188"></a>
### RM9.188 · `describe` 的 `adjacent_omitted` 余项（RM9.156 评审） — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 与演练场。观察：上层楼层的略去，不带 `--level` 就看不到（CLI 与演练场都是）；措辞没说下一步怎么做；CLI 与演练场的两条字符串之间没有同步测试。要做：给出下一步（`--level`），两处同一来源或加同步测试。证明：多层构造输入的文本输出含该事实与下一步；两串不同步时测试红。

<a id="rm9-189"></a>
### RM9.189 · RM9.167 的余项：语料里没有换行的 `wall <id>` 子句，插件关键字 `thickness` 的边界 — `todo` · 0.5 日 · opus · 依赖RM9.167

车道：本地核心。类别：核心语言。观察（#1685 评审）：语料里没有一个换行后的 `wall <id>` 子句，逐字节的扫描走不到这条路径；插件把关键字注册成 `thickness` 本身时的边界没有测试。要做：加一个夹具；补边界测试。证明：夹具使旧实现红。

<a id="rm9-190"></a>
### RM9.190 · 给本轮新增的测试文件补 `test/.durations.json` — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CI。观察：新测试文件（如 `test/cli-reroll-complete.test.ts`、`test/cli-describe-adjacent-omitted.test.ts`）没有时长，分片只能猜。要做：按 `docs/agents/commands.md` 取三次运行的中位数，用 `gen-test-durations.mjs` 重生成。证明：新文件都有时长；分片仍平衡。

<a id="rm9-191"></a>
- RM9.191 · #1682 优化引擎所需事实的缺口核对与读数配方 → done （#1693；#1682 已回复并关闭）

<a id="rm9-192"></a>
### RM9.192 · `describe()` 给每个房间的净地面边界（RM9.191 缺口） — `done`（#1818，列车 #1851） · 1 日 · opus · 依赖无

车道：本地核心。类别：扩展面（#1682，RM-D272）。观察：`describe().rooms[].floor_polygon` 是到墙中线的环，净面积有 `net_area_m2`，但墙面以内的净地面边界没有任何公开输出；`joinWallSet` 的外轮廓被门洞切通，不是一房一环（`tools/extend-without-fork/README.md` 的事实表）。净面积不建环：`src/analyze/net-area.ts` 按格林公式对 `room ∩ ⋃ bands` 的边界分段求和，唯一走边界的是 `regionBoundary`（`perimeter_net_mm` 用它，`src/analyze/quantities.ts`）；一道穿过房间的墙会把净区域分成几个环，弧墙带来真弧。要做：只加字段，给出净区域边界的环列表（每环可含弧边，取自 `regionBoundary`，不另写一套求法）；`net_area_m2` 省略时（`MAX_NET_PLAN_WORK` 等预算）它也省略；新工作先记到同一个计量器再分配。放默认输出还是 `--facts quantities` 之下由执行者按字节账定（倾向后者，默认负载不动）。不许：新命令、新语法；动已有字段的字节。证明：各环有向面积之和（不取整）与净面积取整前的同一个量（`gross − covered`，`src/analyze/net-area.ts`）相差在 ε 内，不拿 2 位小数的 `net_area_m2` 比；穿墙房间给出多环；语料 `describe()` 默认字节不变，或按 RM-D56 逐项列出。

**消费者**　让 RM9.216 两房样例和一间凹房分别核对净地面环与 `net_area_m2`，容差取已有输出精度。洞和多个分量不能合成外包矩形。信息不全沿用不报数并明说原因的路径。

<a id="rm9-193"></a>
### RM9.193 · `describe()` 给每件家具目录里的前方净空（RM9.191 缺口） — `done`（#1860，列车 #1868；余项 [RM9.294](#rm9-294)） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：扩展面（#1682，RM-D272）。观察：目录里每种器具的前方活动净空（`FixtureSpec.clearanceMm`，`src/fixtures-catalog.ts`）只以文字出现：编辑器悬停（`src/lsp.ts`）与 `W_FURN_CLEARANCE` 的消息（`src/lint/rules/furniture.ts`，经 `frontClearanceMm`）；没有结构化字段，引擎排家具要它。要做：只加字段，放在 `describe --facts clearances` 之下（如每件家具一行 `catalogue_front_mm`，目录没有时不写），默认 `describe()` 字节不动；值取 lint 所读的同一个 `frontClearanceMm`。不许：新命令、新语法；改目录数值。证明：字段值等于 lint 规则所用的值；没有该值的家具不多出字段；默认 `describe()` 语料字节不变（RM-D56）。

**消费者**　接 RM9.192 的凹房案例，分别旋转家具、镜像组件、去掉目录净空。能读到数值与能证明放得下分列。未定义不作零，不能把目录值解释为施工标准。

<a id="rm9-194"></a>
### RM9.194 · AF43 的余项 — `todo` · 1 日 · opus · 依赖AF43

车道：本地核心；(2)(3) 动 `packages/mcp*/`，归云 M 或与之协调。观察：(1) AF43 证明里按 AF22 离线口径的成本对照没做；(2) 资源模板 `archlang://reference/{topic}` 的主题含字面 `/` 时要 `{+topic}`；(3) stdio 垫片的主题表与更新的核心不一致时怎么答；(4) `context --for --json` 的拒绝写到 stdout 还是 stderr，与 `usageErrorFor` 是否一致；(5) 措辞：CHANGELOG 的 "too long"、`withoutSeeKeys` 注释的 "wherever it stands"、`too_many` 原因文档缺 "distinct"。设计稿第 4 步（技能第 1 步那句）不在此卡，等插件审核结束（RM-D280）。证明：(1) 只报数，不宣称模型收益；其余各带一条会红的测试。

<a id="rm9-195"></a>
### RM9.195 · 无障碍图注为它不读的邻接付步数（RM9.155 查到） — `done` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：`compile({ accessible })` 经 `summarizeStorey` 跑 `meteredAdjacency`，而 `buildCaption` 不读邻接；300 个重叠圆形房间上带图注的 `compile` 约 3.4 s，不带约 1.9 s。原型：`summarizeStorey` 在图注路径（`withGrossArea === false`）跳过邻接，开销消失、SVG 字节不变，嵌入路径多约 17 B。要做：跳过，先确认嵌入余量（腾字节优先，抬上限归所有者）。证明：构造输入的步数前后对照；语料 SVG、`describe()`、`lint()` 字节不变，并用植入证明摘要会红。

**完成：** #1755，train #1760，嵌入路径 +7 B。**评审余项：** (m1) 图注路径的房间带 `adjacent_omitted: "budget"`，并非真的超预算，日后复用 `summarize(…, false)` 会误导；(m2) `withGrossArea` 一个参数同时关掉两件事；(m3) 前后步数只写在注释里，没有断言。

<a id="rm9-196"></a>
### RM9.196 · `headroom` 的 `storeyOf` 先建后计（RM9.158 余项） — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：`src/analyze/headroom.ts` 的 `storeyOf` 为空洞各片建矩形与环（:211–214）、为屋面 `surfaces` 建 `patchOf`，都不先计步；RM9.158 只改了 woflv 那一处。另：RM9.158 的 CHANGELOG 一条漏了电梯、扶梯也是扣除候选（`docs/analysis.md` 写对了）。要做：先计后做，率与 woflv 一致；改 CHANGELOG 措辞。证明：计在工作之后的植入会红；语料字节不变。

<a id="rm9-197"></a>
### RM9.197 · CLI 拒绝的回答不一致（RM9.179 余项） — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 合约。观察：(1) CLI `suggest --json` 在有错误的方案上答 `ok:true`，MCP 答 `ok:false`；(2) `error_kind` 只在部分 CLI 拒绝里出现（RM9.179 的 `reroll` 按 `fmt` 先例不加）；(3) `docs/whats-new.md` 说 `repair` 在坏方案上退出码 0，只有带 `--json` 时才对。要做：(1) 与 MCP 对齐；(2) 定一个规则（全加或全不加）再改；(3) 改文字。改 CLI 信封字节要按 `test/tables/cli-envelopes.json` 的规矩走，不替金样本开绿灯。证明：合约表每条各一例。

<a id="rm9-198"></a>
- RM9.198 · 演练场旋钮拖动的长任务端到端测试时红时绿 → done （#1730，列车 #1735：量得长任务全是换图那一步，其中约三分之二是 SVG 消毒器快路径逐字符去空白与控制字符；改成一次正则替换，三份副本同改；测试的取样不变；同一提交各 75 次：超过 100 ms 由 11 次降到 0 次，最长由 138 ms 降到 86 ms，分布见 PR；连红三次的 `main` 推送运行没有别的原因，是修复前约 15% 的单次超限碰上重试也超限）

<a id="rm9-199"></a>
### RM9.199 · 坡屋面延续到上一层（#1370 反馈第 2 点） — `done`（#1853、#1858、#1874；余项 [RM9.286](#rm9-286)、[RM9.293](#rm9-293)、[RM9.296](#rm9-296)；设计稿 #1842，四个问题已定 RM-D326、RM-D327、RM-D328、RM-D329：不加语法，不占 spec 字节；分三张实现 PR） · 设计 1 日 · opus · 依赖 RM9.72、RM9.284

车道：本地核心。类别：语言形式（先出稿）。观察：屋面从膝墙层起坡时，阁楼层的外墙处屋面线低于阁楼地面（报告人的房子约低 1.3 m；12-17 他按实测剖面从 1.6 m 更正）；在阁楼层声明同一屋面要写负的 `eaves`，报 `E_HEIGHT_RANGE`；不声明则阁楼报 `no-lining`。要做：设计稿比较两种做法：(a) 在下层声明的屋面自动成为上一层的衬面；(b) 允许 `eaves` 低于本层地面。写清 `describe --facts headroom`/`woflv` 与平面净高线的变化、关闭时的字节恒等、spec 字节从哪里腾。语法与 spec 字节问所有者。证明：报告人 #1370 的例子加一层阁楼，阁楼的净高带与手算一致。

**#1733 加（同一份设计稿；做法按 RM-D294，不改铁律）：** (1) 前提是本卡先让下层声明的屋面成为上一层的衬面（做法 (a) 不需新语法；若稿选 (b) 或任何新写法，按 RM-D284 问所有者）。之后屋面（有衬面时是衬面）落到上一层完成地面的线，就是净高 0 m 的等高线：作为 `headroom` 叠加层的一条等高线画出，带标签，只在选用时画（RM-D188 已允许，关闭时逐字节不变）；不作为默认的房间边线。(2) 房间轮廓仍由作者写，不随屋面自动变。`describe --facts headroom` 给出每个房间 0 m 线的坐标；房间伸到 0 m 线以外超过 1 mm（屋面下没有净高的地面）时报一条警告，附可机器应用的 fix 把房间边改到这条线上，坐标向房间内取整到整毫米，fix 之后再跑 `lint` 不再报（测试里跑一遍 fix 再 lint）；作者不用自己算 1552/5448，屋面改了会再报。这是从声明数据读出的分析结果，同楼梯净空规则（`src/lint/rules/stairs.ts`），不是出图选项。(3) 一层的外墙两端都落在下层屋面的 0 m 线上时，`W_EXTERIOR_RING_OPEN` 视为由屋面围合，不再报；面积仍按作者写的房间与外墙轮廓算，默认的 `describe()` 面积不随屋面变（按净高分段的面积与 WoFlV 计入面积照 RM-D189，只在显式分析选项下由 `describe()` 给出）。证明：#1733 两个例子：开叠加层时有 0 m 线、关时逐字节不变；房间写成真实大小时不报、写成下层外墙大小时报一条并且 fix 后阁楼约 33.2 m²；第二个例子不再报 `W_EXTERIOR_RING_OPEN`；语料的 `describe()`/`lint()` 不动。3D 一侧见 RM9.77 的 #1731 补充。

<a id="rm9-200"></a>
### RM9.200 · 没有衬面的房间挨着有衬面的房间时不报（#1370 反馈第 3 点） — `done`（较窄的一半 #1993，列车 #1998，余项 [RM9.336](#rm9-336)；整层都没量出净高时也报 #2012，余项 [RM9.345](#rm9-345)） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：诊断。观察：`--overlay headroom` 开启时，同一层只声明了主屋面，翼部房间既不画线也不报 `W_HEADROOM_NOT_DRAWN`，看上去像全高；WoFlV 表倒是用 `(c)` 标了它。要做：同一层有声明的屋面而某房间 `no-lining` 时，按 RM-D242 只在选项开启时报一条带房间与原因的 `W_HEADROOM_NOT_DRAWN`；关闭时诊断不变，`describe()`/`lint()` 不受影响。证明：报告人的主屋加翼部例子报一条；没有屋面的语料不多报。

<a id="rm9-201"></a>
### RM9.201 · 有家具的房间里净高线标签丢失或压字（#1370 反馈第 4 点） — `todo` · 1 日 · opus · 依赖无

车道：本地核心。类别：出图。观察：找不到空位时线不带 "2.00 m" 标签（报告人上层三间带 2.00 m 线的房间都如此）；"1.00 m" 会落在门扇上；线会穿过房间名。要做：沿线取候选位，避开家具、门扇与房间名；都不行时改用引线或在房外标，不能悄悄不标（不行就报，措辞与 `W_LABEL_LIMIT` 一致）。只在选项开启时变化；关闭时字节不变。证明：报告人的带家具上层例子，每条线都有标签且不压门扇、房间名；植入"丢标签"会红。

**[十二项对照](design/tsdraft.md)补充验收。** 按真实等高线生成有限候选，先保留固定标注，再按可用位置从少到多、同数按稳定来源顺序试放。依次试本段、短直引线、折线和有限次邻居重排。计费在搜索前，按同一障碍规则重验最后结果。每个对象都有落点或原因。输入无效、无空间、预算耗尽、重验失败分开。补一对争同一空位、封死页面和预算中断样例，不能靠提高上限或等 RM9.85 过关。

<a id="rm9-202"></a>
### RM9.202 · 屋面输入的两处便利（#1370 反馈第 5 点） — `todo` · 设计 0.5 日 · opus · 依赖 RM9.72；语法归所有者

车道：本地核心。类别：语言形式（先出稿）。观察：(a) `roof overhang … wall <id>` 要一圈闭合的墙；外墙厚度不同（400、415、420 mm）只能写成几道墙，作者得重画成一圈；(b) 作者在房间里量得到的是 Abseite 墙处的净高（1.25 m），不是外墙处，`ceiling 308` 得自己反算。要做：设计稿给两处的写法（如多道墙围成的环；在离外墙某距离处给净高），写清与现有子句的关系、字节恒等与 spec 字节。语法与字节问所有者。证明：报告人的例子不用重画外墙、不用手算 308，结果与原写法逐字节相同。**12-17 报告人更正：** 他家没有 Abseite，膝墙就是外墙（内面净高 1.34 m），(b) 对他已不需要；本卡先只做 (a)，(b) 停放，有用户带来同类需求再议。

<a id="rm9-203"></a>
### RM9.203 · MCP `compile` 一次只能要一个 overlay（#1718 评审） — `done` · 0.5 日 · sonnet · 依赖 #1718

车道：云 M（动 `packages/mcp*/`）。类别：MCP 与 CLI 对齐。观察：#1718 之后 CLI 的 `--overlay` 可以列多个；MCP `compile` 的 `overlay` 仍是单值枚举（`packages/mcp/src/tools.ts`），改它的类型算破坏性变更。另：`--view` 拒绝 `--overlay` 时原样回显用户写的值，措辞漏了 `woflv`（`src/cli/io.ts`）。要做：加一个可选的 `overlays` 数组参数（只增不改），两者都给时以拒绝作答；重生成能力清单（`gen:mcp-capabilities`）；`--view` 的拒绝回显解析后的名字并列全三种。证明：工具带 `overlays: ["headroom","woflv"]` 的 SVG 与 CLI 的列表写法逐字节相同；生成后无漂移。

**完成：** #1753，train #1763；MCP 工具字节基线各 +180 B（RM-D309）。

<a id="rm9-204"></a>
### RM9.204 · 维护者 spec PR：屋面坡面、双扇推拉门、屋面窗的 spec 文字与已批删减 — `done`（RM-D303：删减已随 #1630 合入，三段文字随各贡献 PR） · 0.5–1 日 · opus · 依赖 RM-D247、RM-D248、RM-D249（都已批）

车道：本地核心，排最前（RM-D287）。类别：spec 字节。观察：RM9.140、RM9.144、RM9.146 的设计稿都写"先由维护者合 spec 文字与删减"，#1608 与 #1603 已公开这样说；这张 PR 没做，#1657（RM9.140，gerontec）在等它，屋面窗的贡献 PR 也开不了。要做：照三份设计稿的原文加 `edges`、`slide both`、`roof_window` 的 spec 行，并只用已批的删减 C1、C2、C3、C6a–c（`design/roof-window.md` 按卡序量得余 13 个码元）；不改已批的语法与删减；spec 加了尚未实现的形式时，`test/spec-forms.test.ts` 的处理照设计稿。证明：`spec.llm.md` 渲染量不超上限，按卡序的余量与设计稿的测量一致；语料字节不变。合并后在 #1603、#1605、#1608 各留一次言。

<a id="rm9-205"></a>
### RM9.205 · 完整展示基于 ArchLang 的外部包与工具（RM-D288） — `todo`（#1738 已合并，余只读发现与上下文） · 1–1.5 日 · opus · 依赖无

**外部示范。** [首例与后续](v3.md#specialist-tools) 只在公开仓库可访问、有许可、可重放且有真图后加入。验证官方维护、仓外托管与第三方作者三个事实分开显示。学会发现工具不等于获得自动安装权限。

**第三方实测**　核对已安装的 context、manifest 与网站 llms.txt 能否分别找到扩展起点和社区清单。注明哪个版本、是否需要网络。AF80 管作者路径，本卡只核发现。

**现状复核**　保留 RM-D288、RM-D338 的完整收录和独立标注要求。以 `site-shared/community.json` 为准，核对生成的 README、/extend、机器清单与 llms.txt。首页已由 `docs-site/index.md` 的 BuiltWith 展示，演练场已有 community-link，不重做入口。原第 1、2 步与第 3 步的表和 JSON 已由 #1738 交付。

**余项**　用空目录确认 `archlang context` 所能指到的清单，列出没有该路径的宿主。先复用现有说明和只读链接，不复制第二份包表。核对来源、作者、许可、工具与包层级、维护状态和实际可读入口，分别报告发现与执行权限。缺少的核心输出和 spec 变动仍须按原门禁获批。只读选择由 AF69 验，真实复用归 AF41。

<a id="rm9-206"></a>
### RM9.206 · 3D 网格：部分在上层楼板下的墙不截短，与楼板重叠（DS12 评审） — `done` · 1 日 · opus · 依赖无

车道：本地（3D 包，`packages/archlang-3d/`）。类别：3D 几何。观察：楼层接缝（`packages/archlang-3d/src/mesh/build.ts`，`stops-under-slab-above`）只在墙的整个平面（墙体各片与开洞）都落在上层楼板内（`coveredBy`）时，把墙截到楼板底；部分在楼板下的墙保持全高，伸进上层楼板 `[上层标高 − 200 mm, 上层标高]`，两个实体重叠。复现：语料 `examples/garden-house.arch` 一层 `shell`、`examples/hillside-villa.arch` 一层 `shell`，墙高 3000 mm，楼板底 2800 mm，未截、未入台账；`hillside-villa` 一层 `w_wing_n`、`w_wing_s`、`w_util` 也超过楼板底且未截，各有 1–2 个顶点在上层轮廓内，先量是否真有重叠。要做：把墙按上层楼板（减去空洞）切成在板下与不在板下两部分，板下部分截到楼板底，其余保持原高；台账写明截短的是哪一段；开洞的处理照现有 `head-at-slab-above`。不许：改 Scene3D；为对上固定哈希而改别的几何。证明：这几道墙与上层楼板的体积交为 0（可用逐壳的包围盒与截面面积测）；其余方案的 Mesh3D 与 GLB 摘要逐字节不变；`garden-house`、`hillside-villa` 的 Mesh3D 摘要会动，PR 与提交里逐节点写明原因（laneway 不在其中，固定哈希不动）；`gen:3d-assets -- --videos`。

**完成：** #1855，train #1859（main 426204010）。

<a id="rm9-210"></a>
### RM9.210 · #1370 报告人的实测剖面入库作测试样本 — `done`（#1834，列车 #1848） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：测试样本。观察：SunboX 12-17 在 #1370 贴了起居室改造前后的剖面和一房间方案源码（level 1 现状、level 2 改造；`roof overhang 400 wall … rise up pitch 37 eaves 1250 ceiling 1340 flat 2240`），并同意作测试样本，条件是写明高度来自照片。宽、深、墙厚是首层卷尺实测；高度、坡度与平顶起点是按房间宽度从七张照片算出的（膝墙 ±5 cm，坡度 ±1°，2.00 m 线 ±7 cm）。他手算与 `describe --facts woflv` 一致：现状 25.38 / 3.56 / 0.00 m²，计入 27.16 m²；改造 17.86 / 3.56 / 0.00 m²，计入 19.64 m²；2.00 m 线距外墙内面 0.876 m。要做：源码原样入 `test/fixtures/`（文件头写出处的 issue 评论链接、"heights from photos" 与各项误差），加一条测试钉住这四组数与 2.00 m 线位置（值取自报告人的手算，不取编译器输出）；按 `.claude/rules/core-compiler.md`，新夹具要加进每条枚举语料的定律，并处理 tiling 探针的层数。证明：去掉衬面或改坡度，测试会红；语料其余字节不变。

<a id="rm9-207"></a>
### RM9.207 · 双坡屋面两侧不同的值与山墙挑出 `verge`（#1732，SunboX） — `todo` · 设计 1 日 · opus · 依赖 RM9.72、RM9.204；语法按 RM-D292、RM-D295（受托），spec 字节只靠删减腾

车道：本地核心。类别：语言形式（先出稿）。观察：`roof overhang … ridge x|y` 两侧共用檐高、坡度与衬面；一侧有斜顶棚、一侧平顶棚的房间只能写成 `rise up`，室内对了，屋面却成了单坡（RM9.76、RM9.77 读坡面时会看到单坡）；两个 `roof polygon … rise` 各写一侧又不收 `ceiling`（`E_ROOF_CEILING`）。`overhang` 只有一个数，檐口与山墙挑出不同（约 0.40 / 0.50 m）写不出。要做：设计稿比较报告人的写法（方向词 `up|down|left|right` 之后的值覆盖该侧，`verge` 为山墙挑出；屋脊由两面相交得出，不另给位置；`ceiling` 等于 `flat` 表示该侧无斜顶棚）与其他写法（如 `roof polygon` 收 `ceiling`），写清与 RM9.78 `edges` 不等坡的分工、关闭时的字节恒等、spec 字节从哪里腾。先做每侧衬面，再做 `verge`，可分两步落地。**RM-D295 定：** 采用报告人的写法（`roof overhang … ridge x|y` 之后，方向词 `up|down|left|right` 后的 `pitch`/`eaves`/`ceiling` 覆盖该侧；`verge <mm>` 为山墙挑出，不写时等于 `overhang`；方向词只收与屋脊垂直的两侧，`ridge x` 收 `up|down`、`ridge y` 收 `left|right`，其他报一个新的目录内 `E_` 编码；`verge` 与 RM9.204 的 `edges` 边类型指同一种边，两者分别只出现在 `roof overhang` 与 `roof polygon`，不会在一句里同时出现，spec 用一行说明两处）；不让 `roof polygon` 收 `ceiling`（轮廓不再跟墙）。非矩形轮廓的不等坡仍走 RM9.78 的 `edges`，稿里写明同一个屋面不会有两种写法给出不同结果。spec 字节在 RM9.204 之后量，只靠可证明是重复的删减腾（RM-D206），不抬上限；删减不够就停下问所有者。稿里若发现这写法有实质问题（歧义、与已有子句冲突），改写法前问所有者。证明：#1732 的例子 1–2 m 带为 7.53 m²，屋面为两坡、屋脊离南面 3.85 m、高 4.15 m；不写方向词与 `verge` 的语料逐字节不变。

<a id="rm9-208"></a>
### RM9.208 · 同一圈墙上两个互相矛盾的屋面不报（#1732 复现） — `done`（#1962，余项 RM9.324、RM9.329） · 0.5–1 日 · opus · 依赖 RM9.72

车道：本地核心。类别：诊断。观察：在 #1732 的例子里把屋面写成 `roof overhang 400 wall main ridge x pitch 37 eaves 1250` 与 `roof overhang 400 wall main rise up pitch 37 eaves 1250 ceiling 1340 flat 2240` 两句，`archlang lint` 报 `✓ ok`；两组坡面在同一处给出不同高度。要做：同一楼层两个 `roof overhang … wall <id>` 指向同一道墙（或两个屋面的外轮廓相同）、且坡面高度在任何一处不同时，报一条带两个屋面 id 的警告。只是轮廓部分重叠的屋面（主屋与翼部）不报，那是 RM9.78 的组合屋面（新编码进诊断目录；措辞写明哪一个用于净高）。不许：动没有重叠屋面的语料的 `describe()`/`lint()`；把有意的组合屋面（翼部与主屋只在交接处相接、RM9.78 的谷线）误报。证明：上述两句报一条；语料与 #1370、#1733 的主屋加翼部例子不多报；植入"只比外框不比高度"会红。

## 从首次修改到下游复核

顺序与空档只看 [v3 §3](v3.md#next-work)。RM-D296–RM-D302。卡内提到的场景都用仓内样例或独立合成输入，不能从私有记录取夹具。每张卡随变更交付一个成功例和一个能推翻成功的反例。命令示例核对构建自当前提交的 CLI，外部安装另记解析到的包版本。若主线已经覆盖，补齐缺失的回归证明即可。

<a id="rm9-211"></a>
### RM9.211 · 用三次保存教会读者发现并修回一个断开的房间（N3、N8） — `done` · 1 日 · sonnet · 依赖无

文档与示例，收 backlog CP.2。`examples/studio.arch` 的注释声称默认无警告，实际 `archlang lint examples/studio.arch --json` 在 `scale 1:50` 没有图幅时给 `W_SCALE_WITHOUT_PAPER`。先校正注释及引用这条结论的入门文字。用它派生三份可独立打开的教学输入，依次添加 `paper A3`、移除 `d_bed` 所在的门语句、恢复该门。从现有入门页进入，每一步都有源文件、图、与上一步的差异、可定位的诊断和下一步。

验收按次核对默认 lint 码集合为空、仅 `W_ROOM_DISCONNECTED`、再为空。第二次仍能画，第三次卧室确实连回走廊，不能靠删房间消警。图和结果从输入生成，修改任一教学输入使预期失效必须被发现。保留原样例的出图语义，不改默认规则、不把通过等同于符合需求。

**完成：** train #1763；studio 注释更正的回显摘要重钉经所有者批准（RM-D310）。

<a id="rm9-212"></a>
### RM9.212 · 从失败的编辑回到可交付的图（N2、N8） — `todo` · 1.5 日 · opus · 依赖无

Playground 的诊断面板复用现有跳转、解释与旧图标记。用 `room id r_living` 和一条没有共墙的开口分别走到出错行，显示当前能做的修复，注明仍在看哪一稿。提供键盘可达的本地复制操作，只复制已登记的代码、工具版本和入口类型，另给现有问题选择页入口。没有代码时给本地恢复步骤。与 RM9.185 的托管用词分开。

验收修回 `id=r_living` 后警告和预览属于同一次编译，不能把旧图标成修复结果。注入迟到响应、剪贴板拒绝、超预算与不含修复建议的诊断。检查复制内容和链接都没有原文、路径、位置、对象名、消息正文、分享值或自由文本。无自动发送、无新存储，保留 FW5b 的拒绝路径。无错误时不多加载编译器。

<a id="rm9-213"></a>
### RM9.213 · 让审图者能带着所选楼层重开（N2、N4） — `done` · 0.5 日 · sonnet · 依赖无

Playground 的楼层选择与分享。`main.ts` 在替换文档时主动重置楼层。先固定 Riverside House 的对照，验证普通地址刷新、Plan 与 3D preview 来回切换、复制完整链接到新标签页这三种行为。仅在多层图的现有分享菜单里点明完整链接会携带哪层或全部楼层，普通地址不保证恢复。复用现有编码。

验收 L2 重开能定位 Reading room，切回 L1 后链接跟着变。另测地下层、指定层被删除、换成单层与全楼预览，缺失时退到有效页并如实显示。已有链接正确就不改协议。不自动往地址写源、不新建短链、不用全局记忆把旧楼层带给另一份图。

**完成：** #1757，train #1766。**余项：** 缺层提示用句号而非裁定里的冒号（接受）；源码编译失败时换层，说明与复制链接可能不一致；手工跨浏览器检查（WebKit、Firefox、地下层、读屏）未做。`playground/e2e/preview3d.spec.ts:264`（“All” → `data-view="all"`）现等 15 s（#1761）：CI 的软件 GL 上 Riverside 两层合并重建在页面线程约 5.5 s；更快的 3D 重建是产品工作，不在此卡。

<a id="rm9-214"></a>
### RM9.214 · 切层时用同一坐标看楼梯和墙（N2、N4） — `todo` · 1.5 日 · opus · 依赖 RM9.213

Playground 视口，收 UF.1、UF.4 的定位问题。`examples/showcase/riverside-house.arch` 的两张纸都是 297 × 420 mm，SVG 视框起点分别为 (−7650, −10390) 和 (−7762.5, −12850)。在同一文档、同一比例的切层中保住模型坐标和缩放。保留 Fit，键盘和触屏均能找回拖出屏幕的图纸。范围限预览变换。

验收以两处共用轴点投影比对，桌面及窄屏来回切十次各点累计漂移不超过一个 CSS 像素。不同纸幅、旋转或无法对齐时明确回到适配视图，不能用图框中心猜位置。下载图、尺寸、源、`describe` 与 `lint` 保持原值。

<a id="rm9-215"></a>
### RM9.215 · 预览改动时分开列出新问题、已修复和仍未查的项目（N1、N2） — `done`（#1827；合并后才修的两处误报见 #1845；余项转 [RM9.283](#rm9-283)） · 1.5 日 · opus · 依赖 AF47、AF48

先给可运行的编辑宿主示例增加确认前的诊断清单。复用 `impact` 的 `diagnostics.broke`、`healed`、`unchanged_count` 和两稿的检查覆盖，不写第二套比较器。每项能回到对应稿和受影响对象。若只拿到数量，未变项就只显示数量。无法配对、检查跳过、候选不解析、规则版本不同分别说明。接口不足时保留两份原结果，拒绝把差异解释为修好。

用同一警告在甲房消失、乙房出现，总数不变的反例验收。再试仅加注释、已有警告保留、检查被截断、预览后源变化和撤销。不能按代码总数抵消，不能据空列表放行。跨层无法定位的反例归 RM2.3。此卡不改 CLI 返回或默认门禁，也不启动 RM9.49a。

<a id="rm9-216"></a>
### RM9.216 · 一把卷尺到两间房的可复算示例（N1、N2、N5） — `done` · 1 日 · opus · 依赖无

复用[净尺寸设计稿](design/clear-dimensions.md)，给接手实测住宅的开发者一份无需新语法的配方。输入两间矩形房的墙面净宽、两侧外墙厚和共墙厚，单列读数来源、单位、未确认项与作者选取的定位基准。以 200 mm 外墙和 100 mm 共墙为例，净宽 2850 mm 对应中线宽 3000 mm。交付可运行的 `.arch` 与读数对照，用 `describe --json` 和 `impact` 验算。

移动共墙 100 mm，两侧净宽应一增一减，外缘不动。换一侧墙厚、输入互相矛盾的总长、去掉一处厚度分别验收。不能把缺数当零，不能为凑数缩放。斜墙、墙厚变化与非矩形明确不套用该式。保留原读数供 AF36 复查，禁止自动修改测量值或提前使用 RM9.87。

**完成：** #1758，train #1766（配方在 `docs/edit-one-room.md`，示例 `docs-site/public/recipes/measured-pair.arch`）。**余项：** 东墙试算 `Held (1)` 的说法待对照实际输出；`_headers` 手写注释仍只列 examples/gallery；文档表格与 .arch 没有自动关联。

<a id="rm9-217"></a>
### RM9.217 · 拆改前后按房间和墙对账（N1、N5） — `done`（#1815，列车 #1851） · 1.5 日 · opus · 依赖 RM9.48、RM9.216

交给估算工具的可运行示例，复用 `examples/remodel.arch`、`archlang takeoff` 的 CSV 和 `describe --facts quantities --json`。独立列出现有、新建、拆除的墙长，标中线或墙面、层和单位，另列房间净面积变化。输入无稳定对象键时只按共同维度汇总，明报不可对齐项。保留原始测量、修订、来源与约定，接收方可用自己的单价表重算。

用 `x_kitchen` 的 7600 mm 拆除中线作人工核对。调换声明顺序总数不变，重复 id 跨层不能串项。把拆除量算作新建、毫米错当米、漏行、面积口径错配都应使核对失败。旧版无拆除分组不能报拆除为零。不推断库存、损耗、造价、承重或施工顺序。

<a id="rm9-218"></a>
### RM9.218 · 把一处改门传到 CAD 并由另一端读回（N2、N5） — `todo` · 2 日 · opus · 依赖 RM4.3c、RM9.47

用同一份小型两层源，导出修改前后的 DXF 和对应的可编辑原稿。接收者用独立本地读取器核对指定层的一扇门宽、未动门、墙层、房间闭环、非 ASCII 标签和模型单位。给出原始文件、具体读取器版本、实体到源的可证对应及无法恢复的字段，依照现有 CAD 读回流程，不把读入修复后的副本当原件。

改宽 100 mm 只改变目标和必需的相邻图元。保持外框不变，故意错调两扇等宽门的位置、删一环、换错单位、把另一层同名房间交来，都要分别检出。闭环按中线比，净面积独立核对。记录接收方还要重画什么。未实测的 CAD 与实际出纸留空。不上传文件、不新增格式、不承诺回写无损。

**[十二项对照](design/tsdraft.md)补充验收。** 接收者记录未修复原件的摘要和读写能力。层、实例路径、源 id 与稿件摘要配对，另一层放同宽同名门。验证过期摘要拒绝，量回误差与输出精度相符，读得出但无法无损回写单列。RM9.369 可用同一记录格式，两卡不互等。

<a id="rm9-219"></a>
### RM9.219 · 验证一盏灯在多张图中的绑定（N2、N5） — `todo` · 1 日 · sonnet · 依赖 SR7.66 的隔离核查

**重新限定**　承接 UF.14。官方在离线示例中只证明“同一灯具、同一层、同一稿、同一图实例”能找到正确的图元组。并排显示相同图纸，切换一处自造状态，无关文字重编后核对目标。缺失、歧义、错误父稿均拒绝，原图和另一份图不动，静态导出仍可读。

真实设备、Home Assistant 实体映射、网络和账号操作留给外部作者。只记离线结果，不新增插件，也不把脚本或凭据写入图纸。

<a id="rm9-220"></a>
### RM9.220 · 减少示例页首次修改的等待，保住退回和重开（N8） — `todo` · 1.5 日 · opus · 依赖无

文档站。按 `.claude/rules/docs-perf.md` 在当前主线先复现站内导航后的首改退化。定位初次输入、编译、`describe` 与显示的等待。若仍由未激活编辑器抢占，试只唤醒当前编辑器并保留静态图和可复制原文。若瓶颈不在此，停止该方案，只修有配对证据的那一处。

验收以同一提交两构建交替，手机与桌面分别报告进入、首改、错稿恢复、前进重开。保留单对、失败、缓存状态及尾部，检查输入不丢、焦点与 SVG 对应、旧图不冒充新图。依规则交 CI 验证。首改可重复变慢、异常率升高或无可辨收益就撤回候选，不以压缩字节折算速度，不动基线。

<a id="rm9-221"></a>
### RM9.221 · 从代理工具入口跑通一次带限制的交付（N5、N8） — `done` · 1 日 · sonnet · 依赖 RM9.211、AF38

在现有代理工具页与扩展页之间给出同一份任务的两条实路。以空目录、无历史对话为起点，托管工具与本地库各得到 RM9.211 的中间稿、诊断与可改源。明确画图、运行检查、核实原需求和导出格式各由谁做。只引用生成的能力表、`site-shared/doors.json` 和社区清单。RM9.205 的首页入口独立交付。

验收从无品牌问题“怎样检查一份平面再给 CAD 同事”落到一份能重开的原稿和一项实际发现。禁用本地命令复跑托管路径，缺工具时指出具体缺口并保留原稿，不能假装已经交付 DXF。验证链接、键盘、窄屏与禁脚本时的静态正文。版本变更后重跑示例，不抄安装地址、不新增比较页、追踪参数或未经核实的竞品断言。

**完成（2026-12-19）：** #1819 写出托管工具与本地库两条路；#1833 更正 DXF 的来处：托管链接打开的演练场能自己导出 DXF，一次一层。余项见 [RM9.279](#rm9-279)。

<a id="rm9-222"></a>
### RM9.222 · 让外部开发者用一个反例完成第一次贡献（N3、N8） — `done` · 0.5 日 · sonnet · 依赖 AF38、RM9.211

在现有贡献入口提供一次从选择未被认领的工作到本地复现的演练。使用 RM9.211 同类合成输入，列清预期、实际、CLI 版本、最小差异与公开许可。用已有 issues、开放 PR 和卡片锚点检查占用情况，已有 PR 则指向它，不复制一份待办。解释 fork 等待 CI 审核与测试失败的区别。

从干净目录验证读者能找到接收位置、判断重复、跑出相同代码并知道怎样撤下样例。放入含真实地址或不能公开的输入时流程必须允许只交错误码。与 AF40 的可复用内容试点分开。不开机器人、不收集源、不代发、不改 CI 权限。

**完成（2026-12-19）：** #1811，从搜索到报告走一遍第一个反例。

<a id="rm9-223"></a>
### RM9.223 · 分开验证入口、首次编辑和再次使用（N2、N8） — `todo` · 0.5 日 · opus · 依赖 RM9.117、RM9.120

协调者用已有计数路径的合成回放，给 `playground` 遥测测试补一张从事件到可回答问题的对照。验证示例、分享、空白或草稿、同页换文档、失败后修好、撤销、隐私退出各自发什么。分别算来源可比的加载比，排除没有打开分母的 `blank`，零分母标缺失。故意把两次独立加载拼成回访、把首次打开后切换来源当同一条漏斗、把点击落点算交付，都必须能指出失真的一步。

不增加事件、标识或关联。RM-D216 的 L4 加载比与 L5 分享来源代理按期读，不等真人观察。实际周读数和另行授权的观察仅在原有私有记录里分列（RM-D297）。没有分母就保留缺口。结果决定优先修入口、编辑失败还是接收端，不能凭下载数决定加功能。

<a id="rm9-224"></a>
### RM9.224 · 现状记录保留实测几何并解释未通过的项（N1、N3、N6） — `parked` · 未估 · opus · 依赖 RM9.29、RM-D198、ADR 与 spec 余量 · `[语法]`

接 RM9.30。以转换器首个真实使用案例、删减后可放入且获准的 spec 文字、所有者的 ADR 裁定三项齐备为触发。实现范围限[现状读法](design/as-built-reading.md) §1 与 RM-D198。将已有门洞造成的收窄和后来家具造成的收窄放在同图，确认观察与完整性判断分开，前者仍可见，后者仍由严格检查拦住。

跨度重叠和 `E_OPENING_NIB` 仍拒绝。未选择此读法的图保住完整字节恒等律。转换器若保不住原几何，逐项记录未转换原因，不为图能过关而挪门。没有首个使用者就停在设计稿。

<a id="rm9-225"></a>
### RM9.225 · 区分 3D 预览缺件、被遮挡和显示故障（N4） — `todo` · 0.5 日 · sonnet · 依赖无

接 UF.3。选 Riverside House 一扇窗和一扇门，对照同层源、网格清单、GLB 与浏览器固定相机，依次核对外框、玻璃或门扇、剖切楼层和相机方向。在场景缺件、透明材质不可见、加载失败三种合成情形中分别给出定位步骤。若能重现，只修首次不一致的那层并加回归；超过本卡规模则附最小复现拆卡。

无法复现就保留设备、视角与渲染器条件，补现有排障入口，关闭推测性美术改动。不能仅凭有网格判可见，也不能凭截图重做模型。守住 RM-D182 与 3D 回放门禁。

<a id="rm9-226"></a>
### RM9.226 · 连续楼层的直跑楼梯能否实际接上（N3、N5） — `done`（#1999） · 1 日 · opus · 依赖 RM9.10

先用仓内三层合成图对照楼梯走向、到达端、平台和上一层的下一跑。保持矩形投影相同，一例允许经平台回转，另一例在到达端无可达路径。对照 `describe` 的楼层连通与现有楼梯诊断，明确几何重叠和通行中断的区别。

若已有规则区分两例，只补回归并给下游可读的字段对照。若漏报且事实充分，按 §0 的规则卡门禁补最窄的可达性检查；信息不足则说明未查边界并停。地下层、换向、同层多梯、合法上下重叠和不同层同名都要保留，不按相同矩形直接报警，不推断结构安全。

<a id="rm9-227"></a>
### RM9.227 · 320 px 下首次改动后读得出新尺寸（N8） — `done` · 0.5 日 · sonnet · 依赖无

接[首次使用记录](../public-surfaces/first-use.md)的一条观察线索：320 px 初始视图里，改后尺寸在图内的文字框高 5 px。记录没有量可读性，本卡也不据此判页面不合格。先核对 RM9.49 的精确值与面积读数在同一视口是否已把新值写成页面文字，已有就补回归并结卡。没有，就复用那处读数，让改动的那一个数值不用缩放也能以正文字号出现在视口内。

320 与 390 px 各改一次房间宽度，新值是页面文字，键盘和读屏可达。图内标注、编译输出与分享链接的字节不变，仍可双指缩放，启动 chunk 预算不变（`playground/e2e/startup-chunks.baseline.json`）。只动 Playground 前端。超出复用已有读数就停，交 PS-F2。不等 PS-F1，也不替代它（[RM-D306](rulings.md#rm-d306)）：读者是否读懂仍由真人走查回答，本卡不触发 RM9.49a 或 PS-F2 的改版。

**完成：** Priority 3 UX PR。RM9.49 的 `.knobs-delta` / number 输入已是页面文字；补 320 px 回归（读数 ≥14 px、数字框 ≥16 px、在视口内），并收紧 ≤360 px 下读数字号。图内标注字节未改。

<a id="rm9-228"></a>
### RM9.228 · 入门页：每个入口先看短片，教程带章节 — `done` · 1 日 · opus · 依赖无

文档站。依 [RM-D312](rulings.md#rm-d312)、[RM-D316](rulings.md#rm-d316)。`/start` 的每个入口先放对应的入门短片，再放一两句话和入口本身；教程正片旁列 17 章，点章节从该处播放；三条按任务的短片各链到同任务的页面。影片数据只在 `site-shared/films.json`，由测试把住不重敲编号、点击前不向 YouTube 发请求。入口文案改成没有技术背景也读得懂。网址、入口顺序（PS-D2）与 `/start.md` 副本的内容不少。

结果（#1768，列车 #1771）：线上 `/start` 实测九张封面都由本站提供，播放前没有发往 YouTube 的请求，17 章可点；页面从 5.8 屏、1 个画面变为 8 屏、9 个画面，字数基本不变（696 → 687 词）。入口标题前的序号沿用改版前的写法，与教程里的分组编号不同，未改。

<a id="rm9-229"></a>
### RM9.229 · 文档站首页先看图 — `done` · 1.5 日 · opus · 依赖 RM9.228

文档站。依 [RM-D312](rulings.md#rm-d312)–[RM-D315](rulings.md#rm-d315)。首页从八个小节收成五屏：主视觉、四步画面（RM-D313 的图注）、三个可操作的理由、别人用它做了什么、选一个入口。三个理由各是一个由真实编译器在构建时生成的小演示，配一句话；`describe()`、`impact --lock`、诊断代码移到“想看细节”的下一层，原有页面保留并链接。“别人用它做了什么”读 `site-shared/community.json` 出图卡，下方一行放 RM-D315 允许的收录与报道链接；这同时完成 [RM9.205](cards.md#rm9-205) 的首页入口。新增一页约十个词的图解（一词一图一句），进侧栏与页面元数据。被钉住的 h1、`<title>`、规范句和禁语测试不动；首页的预加载与体积按 `.claude/rules/docs-perf.md` 量，超出现有预算就停下问所有者。

结果（#1774，列车 #1776）：三张理由卡各成一个演示（五帧滑块读出房间面积；两处两态开关），PS-D1 的三句原文一字未动、收进卡下的折叠；“How it works”成四格图；新增 “Built with ArchLang” 读 `community.json`、`identity.json` 与 `doors.json`；是/不是表、事实表与代理段的细节收进折叠。构建页同法计数：可见 2,278 → 1,698 词，另 801 词在折叠里。

与本卡原文的偏差：(1) 没有收成五屏，页面仍约 11 屏：PS §4、PS-D11/12 与测试钉住了八个小节及其顺序（3D 段紧跟主视觉、理由在步骤之前），本卡不改那些裁定，只改每屏的呈现。(2) “看图识词”页没有做，拆到 [RM9.235](cards.md#rm9-235)。(3) 收录一行只有 ChatGPT、Visual Studio Marketplace、Open VSX；报道链接、Show HN 讨论帖、Claude 目录与 MCP Registry 的可读页面没有放，见 [RM9.237](cards.md#rm9-237)。(4) 滑块用的展示图从 garden-cottage 换成 kit-of-parts（带可调数字的最小一张）。评审余项见 [RM9.236](cards.md#rm9-236)。

<a id="rm9-230"></a>
### RM9.230 · README 第一屏与图片拼图 — `done` · 1 日 · sonnet · 依赖无

仓库根。依 [RM-D312](rulings.md#rm-d312)、[RM-D315](rulings.md#rm-d315)。第一屏只留一句话、动图和三个入口（ChatGPT、演练场、教程）；给编码代理的提示词收进折叠块；“What you get”的图片从逐张堆叠改成一张 2×3 拼图；社区包上移到理由之后。入口与包清单仍只由 `npm run gen:doors` 写，不手改生成块；PS-D7 的小节顺序若要动，在 `docs/plans/public-surfaces/README.md` 同步记下。README 的小节在 GitHub 上一屏内到达“Try it”（PS §7）。

结果（#1770，列车 #1776）：GitHub 上实测（1280×665）从 16 屏减到 11.4 屏，社区包从第 10.7 屏提前到第 6.1 屏；390 px 宽度下两张表都不溢出；npm 页面能渲染 `<details>`（在一个现有包的页面上看到）。

与本卡原文的偏差：(1) 七张图排不成 2×3，做成 2×2（平面图配 3D）加一行三张。(2) 第一屏的药丸与三个入口没有动：药丸是转成轮廓的一次性 SVG，仓库里没有生成器，留给 [RM9.233](cards.md#rm9-233) 一并处理。(3) 社区包本来就在理由之后，没有移动，只是随图片墙收短而提前。(4) 教程多了一张带播放标记的封面图，放在 “Try it” 与图片之间；PS-D7 把视频列在第 10 项，已在该裁定下补记。评审余项见 [RM9.236](cards.md#rm9-236)。

<a id="rm9-231"></a>
### RM9.231 · 社区包页前置社区包，导航与侧栏按访客的话分组 — `done` · 1.5 日 · opus · 依赖 RM9.229

文档站。依 [RM-D312](rulings.md#rm-d312)、RM-D288、RM-D297。`/extend` 先放社区包的图卡，编程接口移到下半页，锚点不变。导航下拉与侧栏按“试一下、让 AI 画、改一张图、放进网站、查手册”分组，侧栏默认只展开当前一组；PS-D6 的五个顶层槽不变，网址与重定向不变。先记下改版前各入口的链接数，改后同表对照。

**完成：** #1785，train #1789（main db6f0537a）。`/extend` 由 9.1 屏减到 7.3 屏，第一个社区包从第 5.0 屏提到第 0.4 屏（a6116496d 上量得，之后改过首段与卡片一行，未重量）；导航下拉与侧栏可达的页面集合前后相同，对照表在 PR 正文。

与本卡原文的偏差：(1) `docs-site/extend.md` 原先半手写半生成，本地钩子不许手改；改成整页由 `gen:doors` 从 `scripts/templates/extend.md` 写出，第一次提交是逐字节不变的搬迁。连带把 `.claude/hooks/generated-artifacts.json` 的 `partial` 里去掉该页与 `docs-site/public/community.json`（两者现在都是整写），`artifacts` 不变，钩子照旧拒绝手改，因此本 PR 按高风险档合并。(2) 第一组叫 “Get started”，不叫“试一下”的直译，以免与顶层的 “Try it” 混淆。(3) 侧栏覆盖了 VitePress 的 `VPSidebarItem`：页面离开一组时把它重新折起（上游不折）。(4) 卡片一行写 “Free to use (MIT licence)”，由一条测试把社区条目的许可证限定在一份 OSI 清单里。(5) 自读守卫 `test/helpers/self-read-artifacts.ts` 现在沿生成器的相对导入扫描。评审余项并入 [RM9.236](cards.md#rm9-236)。

<a id="rm9-232"></a>
### RM9.232 · 演练场：首次打开、创建面板与出错时先说人话 — `done` · 2 日 · opus · 依赖无

Playground 前端。依 [RM-D312](rulings.md#rm-d312)、[RM-D314](rulings.md#rm-d314)。(1) 首次打开换成一个三间房的小示例，并有一行指向可拖数字的提示；分享链接、已存草稿与 `/examples/*` 的行为不变。(2) “Make your own” 面板里“在这里改”提到第一位，其余入口各露一行、展开看步骤；入口内容仍读 `site-shared/doors.json`。(3) 出错时第一行是给人看的一句话和“撤销这次改动”，写给代理的修复说明收进详情；诊断代码、位置与编译输出的字节不变。顶栏仍不超过五个控件，启动 chunk 预算不变（`playground/e2e/startup-chunks.baseline.json`），超了就停。与 [RM9.227](cards.md#rm9-227)、[RM9.220](cards.md#rm9-220) 同区域，串行做。

**完成：** #1777，train #1780（main 725f278a1）。首次打开是三间房的 Laneway House；创建面板把“在这里改”放第一位；出错时第一行是给人看的一句话和“撤销这次改动”。与本卡原文的偏差：第 (1) 项里“指向可拖数字的提示”没有交付，见 [RM9.238](cards.md#rm9-238)。评审余项见 [RM9.240](cards.md#rm9-240)。

<a id="rm9-233"></a>
### RM9.233 · README 动图：故事占满画面，去掉看不懂的编号 — `done` · 1.5 日 · opus · 依赖 RM9.230

跨库（生成器在所有者个人资料库，产物逐字节同步到本仓，RM-D187、PS-D8）。依 [RM-D312](rulings.md#rm-d312)。现状实测：README 里高 228 px，代码行约 6 px；左侧约三成宽度的标识栏全程静止；43 s 里 12 s 停在 3D 校验的四个内部编号上。要做：标识缩到角上，故事占满画面；把那 12 s 的右栏文字换成访客读得懂的一句，3D 画面保留；字号放大到在 README 宽度下可读。仍由真实编译器在构建时生成，619 KiB 上限、静止末帧与减少动效的行为不变，两处文件保持逐字节一致。

**进度：** 本仓 #1782 已合并（main 622febf71）：`.github/readme/card.svg` 623,158 字节，README 宽度下卡片文字最小约 10 px（改前 5.7 px）。动图由当时的主干 b223a5b8d、archlang-3d 0.12.0 与 archlang-mep 0.2.2 重新生成，3D 帧重渲。3D 只在自己那一幕出现，旁边是同一张图的平面图与 `PREVIEW_LABEL`、`PREVIEW_LIMITS` 两句；静止末帧与减少动效的画面是平面图；水电两幕的底栏写明作者与“不是合规检查”，取自 `site-shared/community.json`。README 的替代文字逐句核对后不需要改。

**待所有者确认：** 个人资料库的指南规定每张卡片有一块身份面板；这张卡片按 [RM-D312](rulings.md#rm-d312)（受托裁定）把画面让给故事，只在末帧底栏留标语与许可证。个人资料库的同内容 PR 在所有者确认这一处破例之前不合并；若不同意，两处动图都重做。第一屏的药丸没有动：个人资料库的药丸生成器画的是那边的品牌，本仓的药丸怎么改要所有者定。评审余项并入 [RM9.236](cards.md#rm9-236)。

**个人资料库一侧：** 不带身份面板的破例由 [RM-D319](rulings.md#rm-d319) 定下（受托，只限这一张卡片），生成器与指南随所有者个人资料库的 #89 合并。

<a id="rm9-234"></a>
### RM9.234 · `finish` 的 furnish 阶段在餐厅房间上不收敛（列车 #1771 Windows 分片的反例） — `done` · 0.5 日 · opus · 依赖无

核心 `src/furnish.ts`。列车 #1771 只改了 docs-site，Windows 4/5 分片上 `test/fuzz.test.ts` 的 `finish — round-trip › is a fixpoint` 却红了（seed -326787002，收缩 52 次）。这是主线上一直存在的缺陷。反例是四间房，r2、r3 都 `uses dining`，入口 `o1` 开向 r2，r3 只能经 r0、r1 绕到。第一遍跑 `finish` 时，r2 被判“会引出 W_CIRCUITOUS_PATH”而留空，再跑一遍却把 r2 也摆上了；自检于是报 “the `furnish` stage did not settle”，原样退回源。

根因：furnish 按房间顺序逐间判，每间只对照“之前已摆好的那些房间”，可 lint 对家具不单调。r3 空着时，r2 的餐桌让走到 r3 的路线绕开桌子，绕行比从 2.96 升到 3.57（上限 3）。r3 自己摆上餐桌后，走到 r3 的终点（`roomRep`）随之移动，绕行比降到 2.36；两张桌都在时是 2.89。所以对 r2 的拒绝是在一张后来被 r3 改掉的图上做的，第二遍换了基线，判出了不同结果。

修法：房间的判定改成按楼层登记的闭包。凡是留空的房间，若它被判之后又有房间摆上家具，就按房间顺序在最新的图上重判，直到没有这样的房间为止。每一轮重判只要摆上一间，空房就少一间，所以一定会停。停下时，每间留空的房间都是对着最终输出判的，行插入的位置也正是第二遍会插入的位置（最后一条 `furniture` 之后），所以第二遍什么都不改。重判一轮之前，先确认剩余的检查次数够给这一轮的每间都付一整份 `MAX_CHECKS_PER_ROOM`。上界开头的那个 1 留给开头对原图的那次测量（`checks` 不计它），所以各轮合用 `rooms × MAX_CHECKS_PER_ROOM`；付不起就不开这一轮，`furnishCheckBound` 照旧成立，连同开头那次测量在内（ADR 0025 的 Bounded 律不动）。付不起时不开这一轮：第二遍不会再改的，保留前几轮摆好的家具；否则由自检原样退回。备注按房间只保留最后一次判定的，顺序仍是楼层、房间顺序。只判一轮的图，输出与检查次数都不变；被拒的房间排在一间摆上家具的房间之前时，输出可能多出这间房的家具，或带上第二次判定的备注，检查次数也会更多。

回归：`test/finish-furnish-laws.test.ts` 钉住收缩后的反例。断言 `finish(finish(x)) == finish(x)`、不出现 did not settle、两种 reissue 都要满足；阶段在自身输出上不再改动，检查次数在上界内；另有一个非空验证：单放 r2 的餐桌会引出 W_CIRCUITOUS_PATH，与 r3 的餐桌同放则不会。fuzz 性质本身不改。

**完成：** #1773，train #1776（main f40d99cd4）。**余项：** (1) 守卫是全有或全无：一轮里的每间都要付得起一整份 18 次检查才开这一轮，付不起就整轮不开（例如两间被拒的厨房排在一间摆上家具的房间之前），这时仍会报 did not settle。可选做法：只重判付得起的前缀（逐间各付 18 次），或由所有者修订 ADR 0025 第 6 条的上界（最坏情况是房间数的平方）。(2) 1,500 个生成图与 105 个语料文件的对照都没走到新路径，新路径只由收缩后的反例与 `test/finish-furnish-bounds.test.ts` 的两个桩测量用例覆盖。(3) ADR 0025 第 6 条与 Bounded 律那一行写的是 `1 + 17 × rooms`，代码是 18（13 + 1 + 4），另开文档修正。(4) CHANGELOG 与本卡写的“付不起这一轮时 `finish` 像以前一样原样退回源”说重了：若留空的房间在最终图上仍被拒，`finish` 返回的是已摆家具的结果（桩测试 (a) 即此情形）。

<a id="rm9-235"></a>
### RM9.235 · “看图识词”页：约十个词，一词一图一句 — `done` · 1 日 · opus · 依赖无

文档站。依 [RM-D312](rulings.md#rm-d312)、[RM-D314](rulings.md#rm-d314)。从 [RM9.229](cards.md#rm9-229) 拆出。新增一页，约十个词（平面图、房间、墙、门、窗、尺寸、源文本、编译、检查、导出），每个词一张由真实编译器在构建时生成的小图和一句没有技术背景也读得懂的话。进 `sync-docs.mjs` 的页面表、侧栏、页面元数据与 Markdown 副本；首页与 `/start` 各留一个入口。不新增语法，不改任何现有页面的网址。

**完成：** #1792，train #1793（main 05930ce53）。页面在 `/words`，十个词都画在同一座两间房的小房子上（`docs/lessons/words/house.arch`），每词一句不超过 18 个词；1280×800 下 3.9 屏，390 px 下 7.0 屏，无横向滚动。被强调的部分是编译器自己画出的元素的原样副本，叠在淡化的平面图上：房间、门、窗按 `compile(…, { annotate: true })` 写上的标签找，墙与尺寸按图层组 `A-WALL`、`A-ANNO-DIMS` 找；找不到就构建失败。“检查”一张引用真实 `lint()` 的原话，“导出”读核心的 `EXPORT_FORMATS`。

与本卡原文的偏差：(1) 图片目录是 `/word-pictures`，不占 `/words` 的地址。(2) 小房子放在 `docs/lessons/words/`，不进示例语料，隐藏了比例尺与指北针。(3) 两条端到端用例加在已有的 `docs-site/e2e/routes.spec.ts` 里，没有新开文件。(4) “编译”一张里的源文本是缩略图，读屏跳过它，可读的文本在“源文本”一张。没有核对：悬停与焦点样式、移动端冷启动耗时、零基础读者实际读不读得懂。余项并入 [RM9.236](cards.md#rm9-236)。

<a id="rm9-236"></a>
### RM9.236 · 首页与 README 改版的评审余项 — `done` · 0.5 日 · sonnet · 依赖无

文档站与仓库根。#1774、#1770 两轮评审留下、都不影响页面的小项。(1) `docs/plans/public-surfaces/README.md` §4 的修订说明把第三步正文写成“重写”，实际是移进了小字；其上编号清单的第 2、3 项仍描述旧页面。(2) `BuiltWith.vue` 的新标签页箭头前用了普通空格，站内其余处用不换行空格。(3) `test/site-markdown.test.ts` 只核对四步的标题，不核对正文。(4) `sync-docs.mjs` 的滑块守卫比较净面积，应比较页面上显示的那串文字。(5) README 里教程的视频编号手写了两处：让 `test/site-films.test.ts` 核对 README 里每个 `youtu.be/<id>` 都在 `site-shared/films.json`，或改由 `gen:doors` 从该文件写出教程一行。(6) `.github/readme/tutorial.webp` 是站点教程封面叠加播放标记的一次性文件，没有生成器：在同目录写明来源帧与做法，或做成生成物。(7) README 的教程图片链接与其下的文字链接指向同一地址，读屏会连读两次。

#1785（[RM9.231](cards.md#rm9-231)）留下的：(8) `test/sync-main.test.ts` 对真实仓库的那条断言本身不证明“沿导入扫描”，只有植入的用例证明。(9) `moduleClosure` 不跟计算出的 `import()` 与单引号写法的导入，今天没有生成器这样写。(10) Windows 本地构建的文档站丢失两处内部组件覆盖的 scoped CSS（主干同样如此），CI 与线上不受影响；先查因。(11) `/extend` 的屏数与词数在最后两轮改字之后没有重量。

#1792（[RM9.235](cards.md#rm9-235)）留下的：(16) 只改 `docs/lessons/words/house.arch` 时本地门禁不选任何 vitest 文件，只有 `docs:build` 拦得住。(17) `docs-site/link-rewrite.mjs` 的 `headingIds` 会把 frontmatter 的一行读成标题，`docs-site/words.md` 靠结尾 `---` 前的一个空行绕开。

#1782（[RM9.233](cards.md#rm9-233)）留下的，改在所有者个人资料库的生成器里：(12) 3D 帧的过期检查只比对图的哈希与 3D 包版本，不比对核心版本。(13) 代码行截断时可能把 `5800x4200` 这样的尺寸从中间切开。(14) 3D 那一幕左栏约 80 个词，停 12 秒，偏多。(15) 把“字号下限”一条移植到技能仓的指南；`GlyphSet.measure` 的回退参数也要同步到该技能仓。

**完成：** #2026（`8b4e80a05`）。本仓可做项：(1) §4 编号清单与修订说明对齐；(2) `↗` 前改用不换行空格；(3) How 正文进 markdown 测试；(4) 滑块守卫比 `areaText` 串；(6) `.github/readme/README.md` 写明 tutorial.webp 出处；(7) 图片改为装饰、只留文字链。(5) 已有 films 测试覆盖，未改 gen:doors。**下一轮再做：** 本仓余项 (8)–(11)、(16)–(17)；个人资料库余项 (12)–(15)。

<a id="rm9-237"></a>
### RM9.237 · 首页补全“收录与报道”一行，并把步骤段与画廊排紧 — `done` · 1 日 · opus · 依赖无

文档站。依 [RM-D315](rulings.md#rm-d315)。(1) “Also listed in” 现在只有三项。补上 RM-D315 允许、但公开数据文件里还没有可读地址的几项：Claude 目录页、MCP Registry 面向人的页面（`identity.json` 里的是接口地址，打开是 JSON）、Show HN 讨论帖（只放链接，不放分数）与报道。地址进一个单一数据源并由测试把住不重敲；每个地址先核实能打开、标签与内容相符，核实不了的不放。(2) 首页实测仍约 11 屏：步骤、入口卡与影片叠成 1.9 屏，画廊 1.5 屏。在不动 PS §4 小节顺序的前提下排紧（例如影片与入口卡并排、画廊收成一行），改前改后各量一次屏数与可见词数。

**完成：** #2026（`8b4e80a05`）。`site-shared/listings.json` 为单一数据源：ChatGPT、Claude 目录、Marketplace、Open VSX、Glama（面向人的 MCP 页）、Show HN、Zenodo 预印本（注明未经同行评审）；报道 URL 未核实故未放；PulseMCP 对爬虫 403 未放。How 宽屏下入口卡与影片并排；线上 `archlang.uk` 桌面画廊已是单行六卡，上下边距已收紧。

<a id="rm9-238"></a>
### RM9.238 · 演练场首次打开时指向可拖数字的提示 — `done` · 1 日 · opus · 依赖 RM9.232

Playground 前端。[RM9.232](cards.md#rm9-232) 第 (1) 项没有交付的一半。现状：`gen-static` 拒绝带顶层 `let` 的默认示例，所以首次打开的图（Laneway House）没有滑块；改过文案的提示仍在第三次切换示例时才出现，且多个启动测试要求普通访问时不显示提示条。先出方案再动手，二选一或另提：(a) 允许默认示例带一个滑块，并说明预渲染页如何在不编译的前提下画出它；(b) 在预渲染 HTML 里放一行不依赖脚本的静态提示。两种都要先量启动 chunk：`compilerPath` 在 #1777 后是 343,612 / 344,000，只剩 388 字节，调高预算须所有者决定。

**完成：** #2026（`8b4e80a05`），选 (b)：`index.html` 里静态 tip（不经 `#status`），Try 打开 Resizable Flat；滑块加 drag 提示与 `ew-resize`。未改默认示例 / `gen-static`（避与 #2025 冲突）。`npm run size:embed` 量得 `compilerPath` 350,971 / 351,000（余 29 B），仍在上限内。

<a id="rm9-239"></a>
### RM9.239 · mcp 部署后冒烟在渲染版本变化时读到未固定副本 — `done` · 0.5 日 · sonnet · 依赖无

部署与冒烟脚本。观察：Deploy (Cloudflare) 运行 50295891637，main f40d99cd4：只有 “Deploy mcp (scripted Worker)” 的部署后冒烟红，`/svg/<studio.arch 载荷>` 报 “the pinned copy is not immutable: public, max-age=300, stale-while-revalidate=86400”。docs 与 playground 部署绿；随后在同一棵树上本地跑 `node scripts/smoke.mjs --site mcp --base https://mcp.archlang.uk` 4/4 通过。读法（未证实）：#1773 改了 `src/`，渲染版本随之变；冒烟先取未固定的 `/svg/`，再跟它的 content-location 到 `/v/<渲染版本>/…`；若两次请求在传播期间落在新旧两个 Worker 版本上，或未固定的回答是边缘的 stale-while-revalidate 副本，固定段就对不上，`app.ts` 302 回未固定地址（max-age=300）。任何一次渲染版本变化都会复现。做法：在 `scripts/smoke.mjs` 的 mcp 站点，取部署刚发布的渲染版本（或从 Worker 报告的版本取固定路径）再取图，或对固定路径的取用做有界次数、短间隔的重试；不削弱不可变检查。验收：渲染版本变化的部署上冒烟通过；一个测试钉住重试与顺序。

**完成（2026-12-19）：** #1809，Worker 重定向后重新读取渲染版本的固定地址。余项见 [RM9.278](#rm9-278)。

<a id="rm9-240"></a>
### RM9.240 · 演练场两轮改动的评审余项，与墙语句的高亮 — `todo` · 1.5 日 · opus · 依赖无

Playground 前端；第 (7) 项要动核心。#1777（[RM9.232](cards.md#rm9-232)）第二轮评审留下的：(1)–(3) 已由 #2025（`84f061db`，[RM9.354](cards.md#rm9-354)）收掉。(4) 画廊选图取景测试的最后一步太松。(5) 两条启动测试每次都被跳过。(6) 没有测试钉住重新取景与换图之间的接线。

#1784（[RM9.64](cards.md#rm9-64)）留下的，下一轮再做：(7) 墙语句不标。先在核心给墙图形加 `data-span`（墙由 `walls from rooms` 一条语句生成多段，区间怎么给要先出方案；编译输出会变，走黄金文件与字节同一性的规矩），再让演练场标出。(8) `src/types.ts` 里 `data-span` 的注释写“字节偏移”，实际是 UTF-16 码元。(9) 带 `import` 的图点导入图形时，光标仍按库文件的偏移跳（旧行为）。(10) 首次打开后的第一次点击量到过一次 279 ms 才描边，原因未查明，之后是 27 ms 与 4 ms。(11) 390 px 版面、Firefox 与 WebKit 上的高亮没有核对。(12) `compilerPath` 现余 29 B（`npm run size:embed`：350,971 / 351,000）；下一个动到这条路径的改动先量体积，不抬上限（[RM-D373](rulings.md#rm-d373)）。

<a id="rm9-241"></a>
### RM9.241 · 社区包每个一张真实成果图，出处只登记一次 — `done` · 1.5 日 · opus · 依赖无

文档站、README 与生成器。依 [RM-D317](rulings.md#rm-d317)、[RM-D288](rulings.md#rm-d288)。现状：四个社区条目里只有 `archlang-mep` 有图，另外三个只有名字。(1) `site-shared/community.json` 的每个社区条目加图片、替代文字与出处（仓库、提交或 npm 版本、输入示例、命令、对输出动过什么）。(2) `gen:doors` 把图写到 README、`/extend` 的包卡片与给 AI 读的清单；首页的社区一栏每个条目一张图。(3) 每张图下写作者、许可与独立声明；3D 规则不变。(4) 收录条件加一条“附一张成果图，或给出我们能照跑的示例”；没有图的条目在页面上写明。(5) 测试：每个社区条目要么有图、图文件存在且有替代文字与出处，要么明确标为无图；图片不含本机路径。图由协调者在本机按钉住的版本生成后提交，执行者不下载、不运行社区代码。

**完成：** #1797，train #1799（main 8716d9231）。四个社区条目各有一张图：水电沿用原图，剖面与屋架由 `examples/two-storey.arch` 生成，编辑器是它自带示例的截图；出处在 `site-shared/community.json` 每个条目的 `picture.made`。README 改为整份由 `scripts/templates/README.md` 生成（第一步是纯搬移，只多一行生成说明）。图出现在 README、`/extend`、首页的社区一栏、语言参考的社区一节与 `llms.txt`。两轮评审无阻塞项。

与本卡原文的偏差：四个条目都有图，“无图”的写法只有测试走到。没有核对：GitHub 与 npm 页面上图片表格的实际显示。余项见 [RM9.250](cards.md#rm9-250)。

<a id="rm9-242"></a>
### RM9.242 · 各个包的 npm 页首图 — `done` · 1 日 · sonnet · 依赖无

`packages/*/README.md`。实测：3D 包、网页组件、Markdown 插件、字体包的 README 都是 0 图。每个 README 第一屏放一张图：3D 包用现成的重放画面并带 `PREVIEW_LABEL` 与 `PREVIEW_LIMITS` 两行、放在其平面图旁；网页组件用嵌入效果；Markdown 插件用渲染前后对比；字体包用同一张图换字体前后。图用绝对地址（npm 页不解析相对路径），来源是本站已经提供的文件或由真实编译器生成。先查这些 README 是否由生成器写出。npm 页要到下一次发布才更新，发布归所有者；GitHub 上的包页合并即更新。

**完成：** #1803，train #1804（main fbf317f45）。3D 包、网页组件、Markdown 插件三个 README 的第一屏各有一张图，地址是图鉴页已经在线上提供的文件：3D 包是平面图与 3D 预览并排，原有的两行说明留在图下；网页组件是嵌入效果；Markdown 插件是画出来的图，图下接着画出它的那段围栏源文本。守卫 `test/readme-package-pictures.test.ts` 把每张图的地址和替代文字绑到 `featuresPage()` 的卡片上，3D 的海报另核对 3D 清单。四个 README 都不是生成的。

与本卡原文的偏差：(1) 字体包没有加图，写成测试里带理由的明确例外，转 [RM9.261](cards.md#rm9-261)。(2) 网页组件与 Markdown 插件的替代文字取图鉴卡片冒号之后的半句，因为 README 里图在代码之前。(3) npm 页不是“下一次发布”就更新：`arch-plan` 与 3D 包只在各自版本号变化时重新发布，Markdown 插件是私有包、没有 npm 页。没有核对：GitHub 与 npm 上的实际显示（3D 包两张 380 px 的图在窄栏里可能上下叠）。余项见 [RM9.262](cards.md#rm9-262)。

<a id="rm9-243"></a>
### RM9.243 · “功能图鉴”页：一个功能一格，一张图加一句话 — `done` · 2 日 · opus · 依赖无

文档站。依 [RM-D312](rulings.md#rm-d312)、[RM-D314](rulings.md#rm-d314)。新增一页，一个功能一格：尺寸、家具、多层、关系定位、读数、主题、检查前后、自动修复前后、图纸页、四种导出格式并排、嵌入网页、Markdown 插件、3D 预览（放在它的平面图旁，带 `PREVIEW_LABEL` 与 `PREVIEW_LIMITS` 两行）。每格一张由真实编译器在构建时生成的图（做法照 `/words`）、一句话、一个去详细页的链接。不放轴测：`--view` 已弃用，铁律规定不在任何地方推介。“从图片导入”出不了编译器生成的图，归 [RM9.244](cards.md#rm9-244)。图片放在 `/feature-pictures/<key>.<ext>`，地址稳定，供 [RM9.242](cards.md#rm9-242) 引用。

**完成：** #1798（main d12f7a430）。页面在 `/features`，十三格，`docs-site/features.mjs` 的 `featuresPage()` 在构建时用真实编译器出图，图片在 `/feature-pictures/`；要找的元素不在图里、或某个 API 没有东西可展示时构建失败。“修复”一格在构建时按家具轮廓核对修复前在房间外、修复后在房间内。端到端用例比对每张图派生后的地址与替代文字。两轮评审，第二轮的阻塞项（用例拿模板原文比页面）已修；合并主干后的提交另做了机械核对。

与本卡原文的偏差：Markdown 一格用核心的 `extractArchBlocks` 加 `compile`，不经插件包（构建顺序在它之后）；“修复”用新的课程小图 `docs/lessons/features/repair.arch`。没有核对：零基础读者实际读不读得懂。余项见 [RM9.262](cards.md#rm9-262)。进 `sync-docs.mjs` 的页面表、侧栏与 Markdown 副本；首页留一个入口。不新增语法，不改现有网址。

<a id="rm9-244"></a>
### RM9.244 · 三个仿真演示：在聊天里用、在编辑器里写、在命令行里跑 — `done` · 2 日 · opus · 依赖 RM9.243

文档站。出不了图的功能用代码做的仿真组件演示（沿用入门短片“界面是代码做的仿真”的做法，RM-D316）：在聊天里通过 MCP 让 AI 画图、在 VS Code 里写并看到诊断、在命令行里编译与检查。输出都取自真实编译器与真实工具回答，不手敲；标明“演示”；尊重减少动效的系统设置，静止帧就是结果。放进图鉴页与各自的详细页。“从图片画图”（原列在 RM9.243）也在这里：一格演示或静止帧。

**完成：** #1816，train #1848（main bb16a0d0b）。`docs-site/demos.mjs` 的脚本表加 `SimDemo.vue`，四个演示：在聊天里（MCP 的 `compile`、`lint`、`compile strict`）、在编辑器里（打错一个词、`E_PARSE`、一键修复）、在命令行里（构建时真的运行 `dist/cli.js`）、从图片画图（静止帧）。输出都在构建时取自真实编译器与真实工具回答；标明“演示”；减少动效时直接显示最后一帧；有重放按钮。出现在 `/mcp`、`/cli`、`/agents`、`/from-an-image`、`/features`（四格）和新页面 `/vs-code`。两轮评审：第一轮的阻塞项是编辑器演示看起来像 VS Code 里有实时预览，改为图画在编辑器外的虚线框里，并写明 “The editor does not draw .arch files.”。

与本卡原文的偏差：新增一页 `/vs-code`（原先没有编辑器的详细页）；因此生成的 `_headers` 多一条规则，PR 按 high 档评审。上线后在 Chromium 里 1280 宽看过一次六个页面的演示，正常播放与减少动效两种，最后一帧相同、内容对。没有核对：390 宽与其他浏览器；读屏软件下的体验。余项见 [RM9.264](cards.md#rm9-264)。

<a id="rm9-245"></a>
### RM9.245 · 零图页逐页补首屏图 — `done`（#1807、#1867） · 2 日 · opus · 依赖 RM9.243

文档站。重数（2026-12-19，线上，浏览器渲染后滚动到底，1280×800；36 个 ADR 页不计）：40 个页面里 13 个没有任何图：`/agents`、`/analysis`、`/cli`、`/common-mistakes`、`/edit-one-room`、`/embed`、`/errors`、`/furniture`、`/intent`、`/says-no`、`/adr`、`/privacy`、`/terms`；另有 16 个有图但第一屏没有：`/3d`、`/check-a-floor-plan`、`/examples`、`/floor-plan-tools-for-ai-agents`、`/floor-plan-with-a-coding-agent`、`/from-an-image`、`/gallery`、`/import`、`/javascript`、`/mcp`、`/reference`、`/relational`、`/repair-a-room`、`/spec`、`/vs-mermaid`、`/whats-new`。本卡先前写的“37 个页面里 25 个没有图”只数了静态 HTML，漏了挂载后才出现的实时图，作废。每页第一屏放一张图或一个小演示，能复用图鉴的就复用；先做没有任何图的内容页（家具目录 `/furniture` 约一万两千词、零图，排第一），法律页与 `/adr`、`/errors` 列入允许清单并写理由。“第一屏”按图的上沿在 800 px 以内算，执行时再按页核对。

**第一批完成：** #1807，train #1840（main 02e318422）。`docs-site/page-pictures.mjs` 是一张“哪页放哪张图”的表：图在构建时由真实编译器画出，按页面里一行文字定位，插进文档站的副本（规范文档的字节不变）；找不到那一行、要标的元素不在图里、或诊断指向的形状上标不出颜色，构建失败。七个原先没有任何图的页面有了图：`/furniture`、`/says-no`、`/analysis`、`/common-mistakes`、`/edit-one-room`、`/embed`、`/intent`（15 组、20 张）。`/furniture` 沿用已有的 119 张目录小图，目录表格改为可横向滚动，并改正了 `docs/furniture.md` 里两处与实现不符的说法（`offset` 是中心、`rotate` 与 `size` 的关系）。两轮评审之后的机械核对才发现“隔墙”那张图什么也没标出来：两轮评审都只读了代码。此后评审一律先把图渲染出来看。余项见 [RM9.263](cards.md#rm9-263)。

**余下（2026-12-19 在 #1807、#1816 上线后重数，同一口径，只数宽 120、高 60 像素以上的图）：** 41 个页面里没有任何图的剩 4 个：`/adr`、`/errors`、`/privacy`、`/terms`，按原文列入 [RM9.248](cards.md#rm9-248) 的允许清单并写理由。有图但第一屏没有的剩 14 个，其中 `/reference` 已由 [RM9.246](cards.md#rm9-246) 补上（其后没有重数），其余 13 个是本卡余下的范围：`/3d`、`/check-a-floor-plan`、`/examples`、`/floor-plan-tools-for-ai-agents`、`/floor-plan-with-a-coding-agent`、`/gallery`、`/import`、`/javascript`、`/relational`、`/repair-a-room`、`/spec`、`/vs-mermaid`、`/whats-new`。做法照第一批：在 `page-pictures.mjs` 的表里加行，或把页面已有的第一张图挪进第一屏；能复用图鉴与演示的就复用。上面“13 个没有任何图、16 个第一屏没有”是改前的数。

<a id="rm9-246"></a>
### RM9.246 · 语言参考逐节“源码｜图”对照 — `done` · 2 日 · opus · 依赖无

文档站。更正（2026-12-19 重数）：本卡先前写“0 张图”不对。语言参考的 33 个 `arch` 代码块在浏览器里已经是可编辑的实时图（进入视口才挂载；不开脚本时只有代码），15 个 `arch static` 代码块没有图，第一屏没有图。范围改为：(1) 列出没有任何图的元素小节，给它们配一张由真实编译器在构建时从该节代码生成的图；`arch static` 的块逐个判断，能编译的配图，片段与故意出错的例子不配并列出清单。(2) 第一屏放一张总览图。(3) 量一次：实时图挂载前与不开脚本时读者看到什么，是否该用构建时的静态图作回退；页面首屏的字节与请求数改前改后各量一次。规范文本（`spec.md` 的字节）不动，图只进文档站的渲染。

**完成：** #1846，train #1859（main 426204010）。两轮评审无阻塞项，第二轮的两处必改已改，最后两个提交另做了机械核对。第一屏一张总览图（`examples/studio.arch`，房间、家具、墙、门、窗、尺寸各一种颜色，图例写明每种长什么样）；另在 11 个小节放 12 组图（图纸与比例、用地线、改造墙、挡土墙、条带、开口、剖切符号、弧线标注、柱、围栏、楼层、主题）。34 个讲“画出来的东西”的小节里 19 个本来就有实时图；留下没配的两个是 Route（小节与示例里都没有可画的代码）与 Per-element styles（颜色接近默认，画出来看不出区别）。图注里的数量与方位由构建核对；代码块按它含有的一行来选，不按序号。带出两处范围外的改动：所有内容页的图不高于 480 px（#1807 已上线的 8 组图因此多了一个 `max-width`，`/analysis` 的动线图例外）；`.claude/rules/docs-prose.md` 加一条，说明图是按页面里的一行文字定位的。

测量（第一轮时量的，同一台机器、同一脚本，1280×800）：第一屏多 1 个请求、约 8 KB；字体加载时的布局偏移从 0.19 降到 0.02。不开脚本时 34 个实时图只显示代码；开脚本时没有一个在第一屏附近，读者几乎看不到挂载前的样子。是否加构建时的静态回退见 [RM9.267](cards.md#rm9-267)。没有核对：线上的显示；Chromium 之外的浏览器；#1807 已上线的 8 组图加限宽后在浏览器里的样子。余项见 [RM9.266](cards.md#rm9-266)。

<a id="rm9-247"></a>
### RM9.247 · 目录与商店页的截图 — `done`（#1873；Claude 目录的改动在审核中） · 1 日 · sonnet · 依赖 RM9.243

ChatGPT 应用目录、Claude 目录、VS Code Marketplace、Open VSX、MCP Registry 的图。

- **Claude 目录：** 已有条目加了三张图（`docs-site/public/claude-directory/`）、各一条提示词，并勾上 Has an MCP App；2026-12-19（UTC）送审，通过前线上条目不变。表单只收自己域名的 https 网址，提示词上限 300 字符，所以那三个文件不能挪。图是托管查看器页面加真实编译结果，不是 Claude 应用内截图。再提交一次会替换掉在审的这次。条目现状记在 growth 的 `ops/listings-record.md`。
- **ChatGPT 目录：** 所有者同意先不做图。
- **VS Code Marketplace、Open VSX：** 扩展 README 的三张真实图片显示正常，缺一张“在编辑器里看到诊断”的画面，随下次扩展发布再做。
- MCP Registry、PulseMCP、skills.sh 没有图位。

<a id="rm9-248"></a>
### RM9.248 · 守卫：每个公开页面的图片数 — `done`（#1867） · 0.5 日 · sonnet · 依赖 RM9.245

测试。统计文档站每个页面的图片数；0 图的页面必须写进允许清单并说明理由，清单只减不增（新页面默认要有图）。社区条目的图由 RM9.241 的测试把住，不在这里重复。

补充（2026-12-19）：按图片实际显示的大小来数，不按 HTML 里有没有 `<img>`。两次清点各错一次：只数静态 HTML 漏了挂载后才出现的实时图；按大小过滤又把 `/furniture` 的 119 张目录小图（当时显示为 59×22 px）算成没有图。守卫要在浏览器里渲染后数，并把“算作一张图”的最小尺寸写成常量；第一屏按图的上沿在 800 px 以内算。允许清单的起点是 `/adr`、`/errors`、`/privacy`、`/terms`。

<a id="rm9-249"></a>
### RM9.249 · 演练场端到端用例“worker 与页面逐字节一致”偶发失败 — `done` · 0.5 日 · sonnet · 依赖无

测试。反例：train #1799 的 CI 第一次跑，`playground/e2e/editing.spec.ts` 的 “the worker draws what the page draws, byte for byte” 连同重试都失败。两边的 SVG 只差根元素的 `class`：一边是 `pg-fade-in`，一边为空。该列车没有改演练场源码，重跑通过。原因：换图后 `playground/src/preview.ts` 给新图加 `pg-fade-in`，动画结束才摘掉，用例在动画中途读了 `outerHTML`。改法：读取前等 `.pg-fade-in` 清零（`panels.spec.ts` 已有同样的等待）；不改比较内容，不改产品代码。验收：把动画拉长后用例仍过；去掉等待能复现失败。

**完成：** #1836，train #1848（main bb16a0d0b）。`playground/e2e/editing.spec.ts` 的 `capture` 在读页面前等 `.pz-stage svg.pg-fade-in` 清零（15 s）。只改测试。

没有核对：本卡验收写的两个探针（把动画拉长后仍过、去掉等待能复现失败）没有跑，证据只有 CI 上该用例通过。评审所见的产品侧问题另记 [RM9.265](cards.md#rm9-265)。

<a id="rm9-250"></a>
### RM9.250 · 社区包成果图的评审余项 — `done`（#1870；余项 [RM9.269](#rm9-269)） · 1 日 · sonnet · 依赖无

生成器、测试与文档站。[RM9.241](cards.md#rm9-241) 两轮评审留下的：(1) `test/helpers/self-read-artifacts.ts` 新加的对象字面量形式读不到时返回空数组，会盖住旧的回退；模板文件缺失的报错没有测试。(2) SVG 署名的测试在文件任意位置匹配即过，应限定到署名行。(3) `@webwriter/floor-plan` 的替代文字写 “project”，图注写 “tool”，统一。(4) 本机路径守卫漏 `/tmp/`、`/mnt/`、`~/` 与 UNC 路径，且可能误伤网址里的 `/home/`。(5) 首页 Markdown 副本的图注没有转义 `_` 与 `*`。(6) `scripts/templates/README.md` 里约 30 KB 的 `#z=` 链接；“Made with / Input / Command / Changes” 的措辞写了三处；首页格子里名称与作者出现两次。(7) `.claude/rules/docs-prose.md` 仍指向 README 而不是模板；`llms.txt` 生成块之外还有一处手写的水电图说明；`/extend` 两折之间的空隙偏松。(8) 在 GitHub 与 npm 页面上看一次图片表格的实际显示。

<a id="rm9-251"></a>
### RM9.251 · vitest 3 下 `test/gate-select.test.ts` 的 “caps own + guards + nearest” 只有默认 5 s — `done` · 0.25 日 · sonnet · 依赖无

测试。观察：2026-12-19 在 #1657 的同步树上跑 `check:quick`，可用内存降到 1.9 GB 时，`test/gate-select.test.ts` 的 “caps own + guards + nearest at --max…” 跑了 6,478 ms，超过 vitest 3 的 5 s 默认而红；内存回到 4.3 GB 后同一测试 1,382 ms。同文件更重的兄弟用例已带 `30_000`。要做：给这一条加字面量逐测试超时（30 s，RM-D308 允许），不动断言；顺带用 `.claude/rules/tests.md` 的标准（Windows 上能过 2 s）扫一遍 `test/gate-select.test.ts` 与 `scripts/` 相关测试里其余只靠默认超时的用例。证明：`check:quick` 绿，`no-clock-assertions` 绿。

**完成（2026-12-19）：** #1808，Windows 上的扫描与漂移用例各自给时限。余项见 [RM9.278](#rm9-278)。
<a id="rm9-261"></a>
### RM9.261 · 字体包 README 的对比图：同一张图，有字体与没字体 — `done`（#1870；npm 页要等文档站部署与该包下次发布才显示） · 1 日 · opus · 依赖无

`packages/font-cjk/README.md` 与出图脚本。[RM9.242](cards.md#rm9-242) 的余项。SVG 里的中文标注由读者自己的字体显示，放 SVG 不能如实展示这个包；这个包管的是 `-f pdf` 与 `-f png` 导出。做法：同一张带中文房间名的小图，用真实编译器导出两张 PNG（不带字体是空框，带字体是正常标注），并排放在 README 第一屏。先定图从哪里来：构建时派生并由文档站提供（要看 PNG 导出在构建环境里是否可用、是否确定），还是出图后提交成品并登记出处（做法照 RM-D317）。完成后删掉 `test/readme-package-pictures.test.ts` 里的 `NO_PICTURE_YET`，把这个 README 纳入同一守卫。

<a id="rm9-262"></a>
### RM9.262 · 功能图鉴与包页首图的评审余项 — `done`（#1870；余项 [RM9.269](#rm9-269)） · 1 日 · sonnet · 依赖无

文档站与测试。[RM9.243](cards.md#rm9-243)、[RM9.242](cards.md#rm9-242) 评审留下的：(1) “读数”一格的“全部房间”合计与逐间一位小数之和可能差 0.1，先算清再决定显示口径。(2) `features.mjs` 给 arch 与 html 两个代码块设的标签不再被断言，模板也不用，删掉或用上。(3) “修复”失败路径的测试靠替换字面坐标 `(5300, -800)`，课程图改了坐标会静默失效，改成替换不到就失败。(4) `test/docs-features.test.ts` 把 `<pre>` 的个数写死为 3。(5) 网页组件 README 的那几行 HTML 没有像 Markdown 插件那样绑到图鉴卡片的代码上。(6) 守卫只认 `<img>` 与 `![]()`，`<picture>` 会漏过字体包的例外检查。(7) 在 GitHub 与 npm 页面上看一次三个包页的实际显示。(8) `/3d/…` 文件的“已提供”判断在 `featuresPage()` 之外只看文件存在。

<a id="rm9-263"></a>
### RM9.263 · 页面配图的评审余项（RM9.245 第一批） — `done`（#1872；取舍见下） · 1 日 · sonnet · 依赖无

[RM9.245](cards.md#rm9-245) 第一批的评审余项。#1872 已做：“一间房同时是两者”由编译器自己的 `roomsMatchingConcept` 判断；没标出来的诊断只豁免一处，而且图要有图注；标记是否真的画得出来，在 `words.mjs` 的样式旁边判断；同步清单的测试。390 px 宽时在 Chromium 与 WebKit 里看过全部图，标记看得见，页面不横向滚动。

动线图的替代文字由测试核对（每间房一条路、一个入口、一条日常路线）。

不做：`no-sideways.spec.ts` 里现在走不到的 `overflowX` 分支留着，样式一改坏它就会报；“逐字节相同”在代码注释里已写明不计 `data-span`；`rotate` 与 `against wall` 各自成条，正文不改；红色轮廓压住比例尺（那个洞口本来就有 20 m 宽，画的是实情）；不支持 `:has()` 的旧浏览器的回退。

<a id="rm9-264"></a>
### RM9.264 · 仿真演示的评审余项（RM9.244） — `done`（#1872、#1882；取舍见下） · 1 日 · opus · 依赖无

[RM9.244](cards.md#rm9-244) 的评审余项。已做：白话守卫读图注与编辑器旁的说明；临时目录的清理有测试；`/vs-code` 的描述与正文一致；播放时读屏软件一直读到同一份完整结果（有浏览器用例）；不开脚本时不显示重放按钮。390 px 宽时看过 `/vs-code`、`/mcp`、`/features` 的第一屏。

不做：演示框随网页字体换入的重排；`/features` 重复的标题；`/mcp` 演示的高度（图和回答都要看得清）。构建时 “fs/url externalized” 的警告来自核心的 Node 分支，浏览器走不到。

<a id="rm9-265"></a>
### RM9.265 · 演练场换图的淡入在“减少动效”下不摘类 — `done`（#1864，列车 #1868） · 0.5 日 · sonnet · 依赖无

演练场。[RM9.249](cards.md#rm9-249) 评审所见：`playground/src/preview.ts` 给新图加 `pg-fade-in`，靠 `animationend` 摘掉；系统设了减少动效时动画不跑，类一直留着，也没有听 `animationcancel`。先用反例确认（减少动效下换一次图，读根元素的 `class`），再改成不依赖动画事件（减少动效时不加，或加一个超时兜底）。同一个类也是那条端到端用例等待的对象，改后那条用例与 `panels.spec.ts` 的等待都要仍然成立。

<a id="rm9-266"></a>
### RM9.266 · 语言参考配图的评审余项（RM9.246） — `done`（#1872；取舍见下） · 1 日 · sonnet · 依赖无

[RM9.246](cards.md#rm9-246) 的评审余项。#1872 已做：限高的图居中；窄于 200 px 就构建失败；用 `end` 定位的行出错时，提示写明位置从哪里来；页面末尾的代码块不再漏掉；“不高于 480 px”的测试覆盖所有页面；五个主题改为两列；栅栏的正文与示例一致。线上 1280 与 390 px 宽都看过。

不做：给柱子另找一间房（图注写明是展厅中段）；比例框的取法加构建期检查（测试里的面积上限已经把住）。

<a id="rm9-267"></a>
### RM9.267 · 语言参考的实时图：不开脚本时的静态回退（先定做不做） — `dropped`（所有者 2026-12-19 同意不做：35 个实时代码块的图原始共 164.5 KB、gzip 约 42 KB，只帮到不开脚本的读者，不值得为它加机制） · 1 日 · opus · 依赖无

文档站。[RM9.246](cards.md#rm9-246) 的测量：`/reference` 的 34 个实时图在不开脚本时只显示代码；开脚本的读者几乎看不到挂载前的样子，所以回退只帮到不开脚本的读者（爬虫与代理）。估计代价是约 34 张懒加载的图，gzip 后合计 50–150 KB（估计，未实测）。先定值不值：给代理读的已有 Markdown 副本与 `llms.txt`。要做的话，图在构建时由同一段代码画出，挂载后被实时图替换，不得引入布局偏移，首屏请求数不增加。

<a id="rm9-268"></a>
### RM9.268 · 演示页：检查列表重渲染会收起已展开的 Details — `done`（#1882） · 0.5 日 · sonnet · 无依赖

`playground/src/diagnostics-panel.ts`。检查列表每次重渲染都重写整段标记，晚到的一次编译会把读者刚展开的一条收起来。现在按严重程度、代码、文字、提示和同类里的次序认出同一条诊断，它还在就保持展开；诊断消失后不再记得。`playground/test/diagnostics-panel.test.ts` 用两次渲染复现。`playground/e2e/layout.spec.ts` 的断言没有放松。

<a id="rm9-269"></a>
### RM9.269 · 可视化一轮的剩余小项 — `done`（#1882；取舍见下） · 1 日 · sonnet · 无依赖

可视化一轮的剩余小项。已做：README 在表里没有模板时的报错有测试；`/extend` 两折之间的空隙收紧；去网址的正则在括号与反引号处停，紧跟在后的本机路径能查出来；`/features` 每个链接页各自一条端到端用例，不再共用一个时限。GitHub 上的社区图片表格与包页在浏览器里看过，显示正常。

没有核对：npm 包页（npm 拒绝自动浏览器，返回 403）。

不做：README 里的 `#z=` 长链接（链接就是图纸本身，缩短要存到服务器）；“Made with / Input” 的措辞写在三处（`PackageCards.vue`、`docs-site/site-markdown.mjs`、`scripts/community-list.ts`），改一处要同改另两处，眼下不合并；README 守卫单列 `<picture>`（里面的 `<img>` 已经会数到，现在也没有用）；`/3d/` 文件只核对存在（`gen:3d-assets` 与它的漂移检查管内容）。

<a id="rm9-270"></a>
### RM9.270 · `garden-house` 的栅栏注释与图不符 — `todo` · 0.5 日 · sonnet · 无依赖

`examples/garden-house.arch` 里 `f_street` 上方的注释说栅栏停在小路与车道 “either side”，实际只有一段；`/examples.md` 会带出这份源码。图没有错，文档正文已改对（#1872）。

#1882 试过只改注释、长度不变：`test/clause-order-byte-identity.test.ts`、`test/repair-fix-corpus.test.ts`（两处）与 `test/finish-furnish.test.ts` 的摘要把源文也算进去，因此变红，改动已撤回。下次因别的原因改这个示例时一起改，随那次逐条说明钉值；不为一句注释单独重钉。

第二项（`docs-site/page-pictures.mjs` 判断“一间房同时是两者”只看最低一层）已由 #1882 做完，有测试。

<a id="rm9-271"></a>
### RM9.271 · `impact` 未命名家具配对的评审余项（RM9.56） — `todo` · 1 日 · opus · 依赖 RM9.56

核心。观察（#1813 评审）：(1) 一个循环拆成“单件 + 余下循环”时，未改动的重叠仍会报一条修好、一条新增：发现只记语句，不记是哪一件。`table` 在 (0,0)，`for i in 0..4 { furniture chair at (i*1000,0) … }` 的第一把拆成独立语句即可复现，`main` 旧版计为未变。可试的改法：按键配对之后，让剩下的旧发现匹配其语句各件所去的任一语句上的剩余新发现。(2) 删掉标签 A 的一件、把 B 移到它的位置时，按位置配成 A 与 B。(3) 没有测试的分支：新自动编号与旧手写 id 同名时的换键、位置与外观互不争议的一对、标签不同时不配最后一对、放置的组件实例。证明：每条先红后绿；`test/keep-byte-identity.test.ts` 的 K1 不动。不许：按自动编号猜配对。

<a id="rm9-272"></a>
### RM9.272 · DXF 房间面积环的余项（RM9.47） — `todo` · 0.5 日 · sonnet · 依赖 RM9.47

测试与导出。观察（#1817 评审）：(1) 标签含 `^J` 时，AutoCAD 可能按控制字符解码，破坏 XDATA 里的 JSON，未实测。(2) `test/headroom-drawing.test.ts` 较严的“叠加层不改已有实体”定律仍不带 `roomAreas` 运行。(3) `toDxf(scene, { roomAreas: true })` 收到复制的 Scene 或超出步数预算时不画也不说明。要做：(1) 用 ezdxf 与一个 CAD 读取器实测后再决定是否转义；(2) 加一遍带选项的运行；(3) 在类型注释或返回路径写明。不许：改默认 `toDxf(scene)` 的字节。

**[十二项对照](design/tsdraft.md)补充验收。** 用[四种传递](design/tsdraft.md#area-probe)分别记录真尺寸、房间环和面积图注。查 `src/scene-build.ts` 的弱映射和不可枚举的 `parts`，以及 `src/scene.ts` 的符号键。验证原件、关选项、复制、预算中止和合法空图。写清从原件导出或从源重编的方法。跨对象的接收报告归 RM9.369。

<a id="rm9-273"></a>
### RM9.273 · 净地面边界的余项（RM9.192） — `todo` · 0.5 日 · opus · 依赖 RM9.192

核心测试与文档。观察（#1818 评审）：(1) 整圆房间、短弧碎边没有测试；(2) 0.015 mm 内的点会合并，文档没写；(3) 取整后可能出现 `inconsistent` 的环，孔接触外环、预算用尽与 `inconsistent` 两条路径没有测试；(4) 同一条边被拆成几段，没有并成整边。要做：补测试与文档；(4) 先看 RM9.193 是否需要整边再决定。

<a id="rm9-274"></a>
### RM9.274 · 平面屋脊线的余项（#1734 第 1 点） — `todo` · 0.5 日 · sonnet · 依赖无

叠加层与文档。观察（#1823 评审）：(1) `--overlay` 的帮助文字没提 `headroom` 也画屋脊；(2) DXF、PDF 没有“只有屋脊”与“headroom 加 woflv”的测试；(3) 屋脊线会穿过居中的房间名，同 RM9.201 一起处理。(4) `docs/analysis.md` 讲 `headroom` 叠加层的那句把屋脊写得像也有标签，断句改清楚。不许：改默认图。

<a id="rm9-275"></a>
### RM9.275 · 夜间覆盖率分片的余项（RM-D308） — `todo` · 0.5 日 · sonnet · 依赖无

工作流。观察（#1831 评审）：(1) 少一片时仍发布偏低的总数，`coverage-summary` 工件里看不出缺片，`coverage-zero-report.mjs` 还会说某模块从未进入；(2) 注释把 istanbul 映射写成原始覆盖率，`reportOnFailure` 在合并时不起作用；(3) `.vitest-reports/` 未忽略；(4) 分片按未插桩的时长平衡，三片可能差很多。要做：把片数写进工件，不足三片时不出零覆盖报告；改注释；加忽略；读第一次运行的三个时长再决定是否调平衡。分片后的分支覆盖率另起基线，不与旧值比。

**第一次分片运行（2026-12-19，run 50441284990）：** 三片都合并，行 98.35%、分支 94.68%、函数 99.11%，以此为新基线。三片用时 25.5、30.4、34.1 分钟，都在 90 分钟的上限以内，暂不必调平衡。红在一个 5.08 s 的默认超时与一个同步 72 s 的用例（worker 超时）；#1844 给前者写了时限，给后者等五个长测试在开头调 `settleWorkerRpc()`；2026-12-19 的夜间 run 50451302880（bb16a0d0b）证实有效：三片与合并、深度模糊、Node 18／20／22、Windows、生产 E2E 全绿，只有密钥扫描把未合并分支里的两行三列摘要误报成密钥（#1852，测试已改成两列，随 #1853 合入）。第一次运行里 `fuzz-deep`（FC_SCALE=10）、Node 18／20／22、Windows 与跨引擎摘要都是绿的（RM9.176 要读的那次夜间）；生产 E2E 红，因为它在网站部署完成前读到旧页面，之后核对哈希一致。三片共 153 个文件各有用例在 2.5–5.2 s 之间，其中没写时限的再慢一点就会轮流超时；所有者已批只给 `test:coverage` 抬到 30 s（RM-D308 的延伸，#1844）。

<a id="rm9-276"></a>
### RM9.276 · 外部两张 PR 的评审余项：`slide both` 与 `roof_window`（RM9.144、RM9.146） — `todo` · 1 日 · opus · 依赖 #1783、#1787 合并

核心与文档。`slide both`：设计稿对字节恒等与到达距离（k ≤ 1，实为 1.05）写得过宽；明细标记避让只到 ±W；镜像证明的是形状，不是次序；3D 把一对当一块板归 [RM9.145](cards.md#rm9-145)。`roof_window`：同一行 `roof` 后接 `overhang` 或 `polygon` 的歧义；`roof` 在行尾会吃掉下一行的词；同行规则没写进文档；窗台高的浮点噪声被拒；放置文件里的屋顶报错文字误导；GBNF 没有对应规则；3D 台账缺一行；两处“as written”注释不准。每条先复现再改；改语法或 spec 字节先问所有者。

<a id="rm9-277"></a>
### RM9.277 · 改门宽示例宿主的余项（AF48） — `todo` · 0.5 日 · sonnet · 依赖无

`tools/editor-host`。观察（#1830 评审）：(1) 进程测试在本机有 `dist/` 且钩子失效时仍会通过，应断言实际加载的是 `src/index.ts`；(2) 它不证明包的 `exports` 能解析，注释别这样说；(3) README 说 `impact()` 对门自己的 `head` 没有行，实际并入 `resized`；(4) 组件里的门或没写 id 的门一律拒绝，README 没写；(5) 只有一个 `level` 的方案的措辞、伪造候选的 `stale`、BOM 与文末换行没有测试。

<a id="rm9-278"></a>
### RM9.278 · 部署后冒烟与夜间门选择的零星余项 — `todo` · 0.5 日 · sonnet · 依赖无

**本轮边界**　已核对 RM0.8、RM9.164、RM9.239。保留现有 302、耗尽与错误缓存头测试。只补未覆盖的拒绝与版本对照，不再为旧的竞态开第二套重试。

工具与测试。观察：(1) #1809 合并后，未固定副本读到不同正文时不重试，固定副本不与已部署版本比对，非 302 的重定向没有测试；(2) #1808 后 `test/check-drift.test.ts` 与 `test/gate-select.test.ts` 仍有只靠 5 s 默认的用例，先在 `main` 上重数。

<a id="rm9-279"></a>
### RM9.279 · DXF 从哪里来：能力表与 MCP 页的说法补全（RM9.221） — `todo` · 0.25 日 · sonnet · 依赖无

生成器与文档站。观察（#1833 评审）：`packages/mcp/capabilities.md` 的导出表仍写 DXF、PDF 只来自 CLI，`docs-site/mcp.md` 也只提 CLI；库的 `toDxf()` 与演练场的下载菜单也能出 DXF。要做：改 `gen-capabilities.ts` 的源文字（说清是“不由 `compile` 工具给出，来自 CLI、库或演练场”）并重生成，`docs-site/mcp.md` 同步；PDF 先核实演练场是否提供再写。`packages/mcp/test/lockstep.test.ts` 的断言照事实改，不放宽。

<a id="rm9-280"></a>
### RM9.280 · 3D 坡屋面的评审余项（RM9.77 单层部分，已交付） — `todo` · 1 日 · opus · 依赖无

3D 包。观察（两轮评审）：(1) 高低不同的两个屋顶重叠时，墙跟先写的那个；把两行 `roof` 对调，墙就变，高的在前时墙会穿过低的屋面而台账没有记录：加一行台账，或写明归 [RM9.78](cards.md#rm9-78)。(2) 小于 1 cm² 的墙片找不到屋面，保持层高，可能从低屋面里冒出一条窄片；`nearest` 这时返回 `undefined`，类型却说总有面。(3) `areaUnder` 对多边轮廓按每条边整线切割，约 n²/2 个片，估计 2000 点的锯齿轮廓旁有一个坡屋面就会很慢，未实测：先量再定上限。(4) 宽洞口处 `grown()` 仍不到窗套外面。(5) 盖住房子 40% 的坡屋面，显示屋顶时有整块平屋面穿过它。(6) 设计稿要求的小屋固定哈希没有加。

<a id="rm9-281"></a>
### RM9.281 · 洞顶与坡面检查的评审余项（RM9.76） — `todo` · 1 日 · opus · 依赖 RM9.76

核心 lint。观察（#1838 两轮评审）：(1) 两个单坡在同一条线上相接，线上的隔墙里开门，两侧屋面都太低时记为 `roof-junction`，而两侧其实都已声明，应当报警。(2) 房间有凸窗伸出 `roof polygon` 轮廓时，主墙上真正超高的窗被记为无法判断；`overhang` 写法会报。(3) 落在墙厚之内的天沟不读（45 度、200 mm 墙时最多差 100 mm）。(4) `flat` 建议没有对照上方屋面，衬面坡度比屋面陡时照做会报 `E_ROOF_CEILING`。(5) 手写的 `opening_1` 这类 id 被当成自动编号。(6) 没画房间时，从屋面块自己的墙开进连廊的门仍会报警（已用测试钉住），应否记为 `roof-junction` 待定。证明：每条一个先红后绿的样例；语料 0 变动。

<a id="rm9-282"></a>
### RM9.282 · 屋面窗的 3D 洞、框和玻璃（#1608 第 1 部分的余下） — `todo` · 1 日 · opus · 依赖无

只在 `packages/archlang-3d`。观察：`roof_window` 的平面画法、`describe()` 与报错已由 #1787 交付，3D 里屋面仍是整块。要做：按 [roof-window.md](design/roof-window.md) 的 3D 一节在坡面上开洞、装框和玻璃，随屋面一起隐藏与显示。证明：洞的四角落在声明的坡面上，没有屋面窗的模型逐字节不变，关键帧不动。#1608 交付后关；先与报告人确认是否愿意提 PR。

<a id="rm9-283"></a>
### RM9.283 · 预览诊断清单的评审余项（RM9.215） — `done`（#1884、#1919，余项在卡内） · 0.5 日 · opus · 依赖 RM9.215

只在 `tools/editor-host` 与它的测试。一、原本就不满足的 `keep` 在改动后又多一扇门不满足：`impact` 只把它计入 `keeps.unchanged_count`，预览不提示且仍可确认。例：`independent.arch` 加一扇 1400 的 `d_back` 和 `keep equal width d_inner d_front d_back soft`，`front_w` 由 900 改 1000。先写会失败的测试，再拦下。二、文字没变而问题变重（门扇又碰到第二件家具，警告只写第一件）仍算未变；要先让规则报出全部碰到的物件，不能在宿主里猜。三、由房间推出的开口，`impact` 的名字与宿主用的编号不同，可能多拒一次。四、已写明编号的元素不再查重编号；`E_OUT_OF_RANGE` 也被说成检查中途停下。

进展（云 D 分支 `claude/rm9-283-editor-host-residue`）：一、三、四在宿主里做完，先提交会失败的测试。一用 `describe()` 的 `keeps[].residuals` 逐目标比两稿，原本就不满足且残差变动即 `keep-still-broken`；三按 `impact()` 的命名（`opening between a and b`）认对象；四对写明的编号按语句位置跨改动窗口比对，`E_OUT_OF_RANGE` 改记 `out-of-range`（数值被拒，不是计数截断）。**二停下没做**：`W_SWING_OBSTRUCTED`（`src/lint/rules/doors.ts`）只写第一件碰到的物件；在语料（`corpusFiles()` 808 份加文档代码块）上插桩实测，56 次碰到家具，其中 1 次碰到不止一件：`examples/showcase/city-apartment.arch` 的 `d_bath` 在第 4 层碰到 3 件，`--profile accessibility-advisory` 下报出（默认规则集不报）。让规则写出全部物件会移动这条 `lint()` 语料输出，按规定交所有者裁定后再做。**裁定（[RM-D332](rulings.md#rm-d332)）：批准写全**，只碰一件时消息不变，宿主随后把问题变重算作变化。评审余项：一个编号在一稿由作者写明、另一稿由解析器分配（如作者写 `id=room_3` 与分配的 `room_3` 相撞），两种重编号检查都不看它。

**第二项（[RM-D332](rulings.md#rm-d332)，#1919）的评审余项：** 双扇门只列第一扇受阻门扇碰到的物件；门对门只列一扇；消息没有长度上限（加上限与“全部列出”相冲，要改先问所有者）；keep 基线的文件头写“只有 `lint()` 移动”，实际 `validate --json` 同移。钉值随 #1919 按 RM-D332 重取：`legend-all` REST 7b806852→29f061ca（city-apartment `d_bath`，a11y），keep 弱律两行（first-contact `rerun-row6/2-house` 5c042dda、`rerun-arm1/2-house` a899cb33，默认 lint，不在 808 份语料内）；协调者认定三处同属这条规则的直接后果。

<a id="rm9-284"></a>
### RM9.284 · 净高与 WoFlV 的按需计算移出演示页的编译器块（RM9.199 设计稿的备选卡） — `done` · 0.5 日 · opus · 依赖无

触发：RM9.199 第 1 张 PR 实测嵌入路径余 5 B、编译器路径余 214 B，低于稿里要求的 300 B。演示页从不要 `facts`，这两个读取器只因 `describe()` 导入而在首载路径上。做法照 `compileWithoutErrorCard`（卡 3.19）：给演示页一个不带它们的 `describe`，公开接口与结果不变。证明：三条路径的实测降幅；编译路径的导入图到不了这两个模块，放回去测试就红；语料上两个 `describe` 逐字节相同。不抬预算。

**完成：** #1850，train #1854（main 3fced45b4）。

<a id="rm9-285"></a>
### RM9.285 · `describe()` 移出嵌入页的首载路径（#1788，gerontec） — `todo` · 1 日 · opus · 依赖 RM9.284

观察（已复核）：`embed.html` 只用 `compile`、`THEMES` 与 `makeVirtualWorld`，却因 `playground/src/compiler.ts` 一扇门而载入 `describe()` 和只有它用的分析。用 esbuild 打包 `src/compile-path.ts` 的导出，去掉 `describe`、`describeLevel` 后 gzip 少 22,752 B（main 7111e6979，报告人当时量得 22,670 B）；其中净高与 WoFlV 两个读取器由 RM9.284 先移走，余下约 18 KB。**主页省不了：** 每次首次渲染，编译 worker 都调 `describe()`（`playground/src/compile-worker.ts:225`），页面调 `describeLevel()`（`main.ts:822`），所以这些字节仍要计入 `compilerPathBudget` 与 `firstUsePathBudget`。

要做：把门分成两扇，`compiler.ts` 留编译，另一扇给 `describe`、`describeLevel`，各有构建入口与块；改 `core-files.mjs`、`vite.config.js` 的分组和 `test/core-files.test.ts`。量体积的脚本与门禁须把新块算进主页的两条路径，不能因为换了块名就漏算。`compile` 自己也用的 `analyze` 模块不动。公开包的导出不变。

证明：`npm run size:embed` 三条路径前后实测；嵌入路径的导入图到不了 `describe.ts`，放回去测试就红；主页首次渲染前的请求数与总字节不明显增加，有实测；嵌入页与主页的 e2e 绿。落地后由协调者按 RM-D83 往下重取 `embedPathBudget`。2026-12-19 已在 #1788 问报告人是否愿意提 PR，并答应 RM9.284 合入后在那里告知；未答应前不派执行者。

<a id="rm9-286"></a>
### RM9.286 · 净高读取器的评审余项（RM9.284、RM9.199 的 #1853） — `done`（#1986，列车 #1989） · 0.5 日 · sonnet · 依赖 RM9.199（改同几个文件，等它的后两张 PR 合完）

（第一、四条与第五条的名单已随 #1858、#1874 做完。）二、`carriedRoofs()` 分不清“超出预算”和“没有屋面”。三、`uncovered_reason` 有两个原因时不分各占多少面积。五、`playground/e2e/preview3d.spec.ts` 的块内标记加上净地面环的读取器。六、CHANGELOG 里 #1850 的体积数是合并前量的，低 366–588 B；#1813（RM9.56）没有 CHANGELOG 条目。

<a id="rm9-287"></a>
### RM9.287 · 插件替换内置元素时 `lint`、`impact`、`compile` 会抛异常 — `done`（主项 #1921，按 [RM-D331](rulings.md#rm-d331) 上限抬到 70；AF27 两条余项 #1898；余项 [RM9.311](#rm9-311)） · 1 日 · opus · 依赖 AF27

观察（main ca3b3b8bf 上已复现）：插件用自己的 `resolve` 替换 `furniture`、结果没有 `size` 时，`lint()` 与 `impact()` 在 `src/analyze/rooms.ts:22` 抛 `TypeError`；替换 `wall`、结果没有 `points` 时，`compile()` 在 `src/ir.ts:1562` 抛。用户源码的错误应以 `Diagnostic` 返回；插件作者的错误也不该以读不到字段的异常出现。先定界线：核心读内置形状的规则不看插件解析的同名元素，或在注册、解析时校验形状并给出诊断。AF27 的 PR（#1824）评审还留下两条，AF27 合入后在本卡做，不归云端那张：没有源位置、却解析成内置种类的元素得到空行；插件的 `ids`、`exprs` 不计步。不许：默认输出移动一个字节。

进展（云 D，#1898）：主项停下，界线两条都走不通。给诊断要新的目录码：没有现成码合用（`E_INSTANCE_NO_TRANSFORM` 是现成的模板，`src/frame.ts` 与 `src/ir.ts` 在沿用的内置动作读不了插件形状时 try 住并拒绝，但它的名字只说 `place` 的实例，平面级借用会贴错标签）；插件才触发的码进不了 `.arch` 例子，只能进 `test/error-catalog-examples.test.ts` 的 `NOT_REPRODUCED`，该表已 69 条、上限 69。所有者可选：抬到 70，或让某条 `FRAGMENT` 例子能复现、换出一个位置（这也可能算放宽，归所有者）。只跳过形状不符的同名元素而不报，是静默吞掉作者的错；整类都不看，会破坏依赖形状正确的插件墙和柱的现有测试（`retaining-band`、`plugins`、`transform-seam`）。实测：把每种内置种类换成 `resolve` 只返回 `{ kind, id, span }` 的插件，在 `examples/`、`examples/showcase/` 里写了该关键字的例子上，`compile`、`lint`、`describe` 对 15 种全抛（wall、walls、room、door、window、opening、furniture、stair、roof、void、outdoor、fence、section、elevator、escalator）；一类是核心解析器读形状（墙的 `points`、房间的 `size`），一类是插件沿用的内置 `bounds`、`measures` 在范围与绘制预算检查里读不到自己的形状。AF27 两条余项在 #1898 做完：插件 `reads` 声明的 `ids`、表达式节点、字符串的 `parts` 与函数字面量的 `params` 都先计步再读（各 5,000,001 条由过放变为 `E_STEP_LIMIT`），`walkExprs` 不再在每层函数字面量复制已绑定的名字；新种类插件解析成内置种类且无源位置的元素，`describe --facts depends` 由空行改列 `unknown`（`no-statement`），靠解析时盖上的 `_plugin`。评审余项：插件自己的 `transform` 若新建对象（不展开 `el`），`place` 后的元素丢了 `_plugin`，无源位置时又出空行（`src/ir.ts` 在 `tryTransformElement` 后可补盖）；插件冻结或封住的结果不盖 `_plugin`（写入会抛），同样可能出空行，没有测试钉住。

**主项（[RM-D331](rulings.md#rm-d331)，#1921）的评审余项（三轮红队，超出两轮上限一轮，第三轮修掉嵌套 `place` 抛异常）：** 被拒房间被别的语句引用时报 unknown；冻结插件元素仍会被核心写 `_zone`、`_file`、`_placement`（main 原有）；`column`、`dim`、`route`、`roof_window` 不检查（无 `size` 的圆柱是已测用法）；数组与 `host` 只查一层；`E_PLUGIN_SHAPE` 按实例重复报；实例内被拒 id 的祖先 `keep` 看不见；被拒插件墙之后读墙的第二个坏插件元素被静默丢弃；`test/plugins.test.ts` 的圆家具测试现带完整形状，应换到不检查的种类以保住原性质。

<a id="rm9-288"></a>
### RM9.288 · 3D：楼梯栏杆伸进上层楼板 — `todo` · 0.5 日 · opus · 依赖 RM9.206

观察（RM9.206 时从网格量出，改动前后相同）：15 处栏杆与上层楼板的实体重叠，每处 300–1285 cm³：garden-house、hillside-villa、townhouse（两处）、turning-stair、two-storey，以及 showcase 的 ferry-terminal（两处）、library-pavilion、riverside-house、row-houses（五处）。要做：先逐处看是顶端扶手、立柱还是栏板越界，再决定止于楼板底还是楼板洞边。顺带：拆除墙的虚影、部分在楼板下的柱仍按全高画，目前没有示例。证明：重叠归零，其余 3D 摘要不动。

<a id="rm9-289"></a>
### RM9.289 · Codex 批次的评审余项（列车 #1851、#1854） — `todo` · 0.5 日 · sonnet · 依赖无

一、RM9.47：DXF 严格读回只看带房间面积环的输出，默认单参数输出不再经过它；读回要两种都看。`wrong-bulge` 反例取第一个带弧的示例，新示例可能让它失效，应指定示例。二、RM9.217：`test/tools-remodel.test.ts` 两个用例在 Windows 上共 105 s（各限 120 s），先分别量再决定是否收窄。三、RM9.56：同一组件的两次裸调用共用一条语句，配对会跨调用（main 早就如此）。四、RM9.36：草地比下层较低屋顶高出一整层时仍算可踩；落脚面计步没有预算测试；坡地楼层可能误报。

**处理（云 R）：** 一、`check:dxf` 的严格读回现在也读默认单参数输出（每个示例页多一份 `(default)`，示例、用例与展示页都两种都读，并为默认输出单设一个反例；本地 ezdxf 1.4.5 全过）；`wrong-bulge` 等三个房间环反例固定取 `aquarium.arch`，它没有圆弧边时直接报错。二、已量：`main` 两次推送（7c788a5、40b7763）的 Windows 分片里，两个用例各约 28 s 与 55 s（限 120 s），不收窄。三、只记为限制，不改 `impact.ts`：`docs/analysis.md` 与 `src/impact.ts` 文件头写明不带 `place` 的两次调用共用语句、配对跨调用，并给出实测例（删 `wing(0)`、`w` 移 200 mm，报成第一张床移 5,200 mm、第二张删除）；要按实例区分需给裸调用实例身份，另开卡由协调者定。四、未做：落在楼梯 lint 规则（`src/lint/rules/stairs.ts`、`src/lint/stair-facts.ts`，本地车道）。

<a id="rm9-290"></a>
### RM9.290 · 阁楼门窗洞顶与下层屋面比较（RM9.199 的第 2 张 PR 不做的一项） — `todo` · 1 日 · opus · 依赖 RM9.199

观察：`W_OPENING_ABOVE_LINING` 与 `W_OPENING_ABOVE_ROOF`（RM9.76）只看门窗自己楼层的屋面。阁楼窗洞顶 1400、下层屋面在窗侧只高出地面约 564 mm，没有提示，覆盖报告仍写 `openings: ran`。只把延续屋面的记录交给规则不够：规则按编号在门窗自己的楼层找屋面所依的墙，提示文字也读下层衬面的高度。要做：规则认得延续屋面；`unlined` 时只报屋面一条，有衬面时只报衬面一条；没比较的要在覆盖报告里说明。证明：上例报、降到线下不报；自有屋面的楼层不变；新的跳过原因同时进 `test/tools-editor-host-changes.test.ts` 的名单。

<a id="rm9-291"></a>
### RM9.291 · 3D：部分在楼板下的墙的评审余项（RM9.206） — `todo` · 1 日 · opus · 依赖 RM9.206

一、楼板只压墙 1 mm 也算“在楼板下”，高窗会因此被省去或压低洞顶：楼板下的窄条也要有下限，与墙的做法一致。二、`slab.ts` 的细条上限固定 2 mm，不读 `--curve-tol`：容差 10 mm 时弧墙旁仍可留全高细条，应传入 `scene.params.curveTolMm`。三、屋面下的门套腿按 110 mm 的范围取最低点，上坡一侧也被截短，应按实际 70 mm 宽、两侧分开取；补测试与 CHANGELOG。四、`openings.ts` 把窗台两端被截一律记成“上层楼板”，屋面造成的要写屋面。五、墙只有一面碰到楼板时两面的门套都被压低，应分面；窗台板主段没有与楼板比较。六、两条 2 µm 断言的上限比按比例放大的值宽（`storey-joint.test.ts`，应为 12e6 与 8e6），收回；该测试在 1–2 µm 时可能只靠细条规则通过。七、`sharedVolumes` 在斜顶下每对三角形只取一点，角上的重叠可能漏。八、`openings.ts` 文件头仍写门套腿“从不截短”。

<a id="rm9-292"></a>
### RM9.292 · `/check` 范围说明的评审余项（AF50） — `todo` · 0.5 日 · sonnet · 依赖 AF50

一、补一个备注超行数的方案：`/check` 干净，MCP `validate` 报 `E_DRAWING_LIMIT`；现在只核对契约里有这个词。二、文字让人用 `validate` 查设计要求，但缺邻接、缺可达只是提示，不算失败：要写明还得读 `intent.violations`。三、建议级（advisory）的 `keep` 也不被 `validate` 报出，文字只提了软性的，且没有测试。四、契约生成器读不懂包在模板串、加号或条件里的响应头常量时仍不出声。五、`keep-short.ts` 的注释把 `W_ROOM_OVERLAP` 叫作错误，它是警告，只在严格模式下按错误算。

<a id="rm9-293"></a>
### RM9.293 · 房间越过屋顶线的评审余项（RM9.199） — `done`（#1967，余项 RM9.328） · 1–1.5 日 · opus · 依赖 RM9.199 第 2 张 PR

一、被另一片屋顶部分盖住的条带现在整条不算“已分配”，所以照提示把老虎窗下的楼板另画成一间后，`W_FLOOR_UNASSIGNED` 仍报旁边两块必定没有净高的楼板，照它的提示扩房间又会引回 `W_ROOM_PAST_ROOF`，不合 RM-D328：只剔除真正重叠的部分，并改 `W_FLOOR_UNASSIGNED` 的成因文字。二、老虎窗只盖一侧时，另一侧的修复也不给，且没说原因：只看该房间越过的条带，或在文档写明。三、整间在线外、但大半在老虎窗下的房间，消息说那里可能有净高，提示却说“整间都不在屋顶下，删掉它”。四、步数用尽时，`roofed` 的计费在推出警告之前，仍可能丢掉一条已证实的警告（覆盖说明仍会记录）。五、测试：预算那行只要求少于两条，零条也能过，要补“恰好一条”；补一行整文件导入、裸调用的私有组件点名该房间。六、插件元素若没写出房间名、也没声明 `reads`，却按房间位置解析，修复看不出来：遇到读法不明的插件语句应不给修复。

<a id="rm9-294"></a>
### RM9.294 · 家具前方净空的评审余项（RM9.193） — `done`（#1895，列车 #1899；检查范围另见 [RM9.376](#rm9-376)） · 0.5 日 · sonnet · 依赖 RM9.193

一、`docs/analysis.md` 与 `tools/extend-without-fork/README.md` 说 `W_FURN_CLEARANCE` 能告诉你前方是否空着，说得太满：它只报落在那里的独立家具，不看靠墙件、地毯类、墙和门扇，没有警告不等于空着。二、“警告或没有警告都能在这里核对”对家具行不成立，那些行没有实测深度（`docs/analysis.md`、`src/describe/types.ts`）。三、`test/describe-clearances-catalogue-front.test.ts` 的文件头把 `blocked_by` 说成判断家具前方，它属于 `doorways[].approach`。四、`headroom-law.ts`、`woflv-law.ts` 的文件头没提比对前剔除的新行。五、不带 `--json` 的摘要没提家具行。六、CHANGELOG 没写新导出的类型 `FurnitureFact`。

<a id="rm9-295"></a>
### RM9.295 · 剖面几何的评审余项（DS13 第 1 张 PR） — `todo` · 0.5 日 · opus · 依赖 DS13

原来的六条已随 #1879 做完：坡屋面下的墙、柱、门窗都只画到檐口，图上写明；三份坡屋面夹具进了剖面测试；断点移动的界写进了注释；射线检验断言跳过数为零。余下一条：射线核对器（`section-oracle.ts`）只认每层一片坡屋面，每层两片的方案只有手算测试，没有射线检验。

<a id="rm9-296"></a>
### RM9.296 · 屋面封住外墙环的评审余项（RM9.199） — `done`（#1979，余项 RM9.332） · 1 日 · opus · 依赖 RM9.199 第 3 张 PR

一、露天地面若是凹形（两翼压在屋檐线上、中间是有墙的房间），线会从一翼断到另一翼，环其实已封住，警告仍在：按真实区间断开，不取两端（`openAirOver`，`src/lint/ring-by-roof.ts`）。二、离屋檐线 100 mm 以外的露台不断开这条线，四周没有墙也不报：定要不要管。三、随机检验 4,500 张里有 156 张环其实已封住、警告仍在（通宽山墙带短折返、内横墙、斜山墙）：看能否不放松“只有证明了才不报”而收窄。四、随机检验的生成器里没有露台，补上。

<a id="rm9-297"></a>
### RM9.297 · 剖面与立面出图的评审余项（DS13 第 2 张 PR） — `todo` · 1 日 · opus · 依赖 DS13 第 2 张 PR

一、室外地面低于首层时，屋外的柱、围栏和室外铺面悬在地坪线上方，没有说明（`veranda` 加 `site { ground -150 }`）：现在只看楼板。二、`A|B:open` 的通道没有门套，也就没有节点；只被视图截短时不计入“截短的洞口”。三、`aquarium` 南立面右端屋檐下多一条细线：弧墙与屋面把同一段弧分成了不同的小面，相差约 2 mm；放宽齐平容差会牵动 `hillside-villa` 与 `s5-door-on-arc`，要另想办法。四、立面与剖面没有 `--scale` 选项，比例自动选：有人要了再加。五、坡屋面下只少了门套顶边、洞口本身完整的门，仍被计入“截短的洞口”。

<a id="rm9-298"></a>
### RM9.298 · 通往阁楼的楼梯与下层屋面比较（#1878，SunboX） — `done`（#1891，余项 RM9.302） · 2–3 日 · opus · 依赖 RM9.199

2026-12-20 在 `main` 上复现：issue 里三部楼梯，一部越过 0 m 线、一部到达处最高只有 1.30 m，`lint` 都没有提到楼梯。

**做：** 一、楼梯或它的 `void` 在到达层越过 0 m 线时警告，读 `W_ROOM_PAST_ROOF` 用的同一份记录（`src/analyze/carried-roof.ts`），同一条线；同一处楼梯与洞口只报一次。不给自动修改：楼梯挪到哪是设计决定。二、`describe --facts stairs` 加到达处与梯段上方在到达层的最低净高；没有声明内衬的屋面，数是上限，要照实标明。三、到达处净高低于限值时警告：屋面没有内衬时量到的是上限，低于限值就一定低于，所以不会误报；高于限值时不能说够。限值先核对官方原文（issue 给的 DIN 18065 2.00 m、Approved Document K 2.0 m 与阁楼放宽值、IRC 2032 mm，作者自己说没读过标准），核不到的不引用；默认开还是放进 advisory 配置，定稿时按现有楼梯规则的先例。

**不做：** 出发层自己斜顶下的梯段净高（issue 未测，另立）；两片屋面都盖到的楼梯报 coverage skip，不猜。

**证明：** issue 的方案：`a` 不报，`b` 报净高，`c` 报越线；手算 y 907.61 与 6092.39；八个方位同一结论；没有楼梯到达屋面下的例子逐字节不变。

**交付（#1891）：** `W_STAIR_PAST_ROOF`、`W_STAIR_HEADROOM_LOW`，`describe --facts stairs` 的 `under_roof`，规则集键 `stairHeadroomMm`。issue 的方案：`a` 屋面最高 2553.20 mm 不报，`b` 最高 229.28 mm 报净高，`c` 越线 407.61 mm。限值读过原文才引用（受托）：默认 2000 mm 出自 Approved Document K（2013）1.11 与图 1.3；`us-residential-advisory` 用 2032 mm，出自 IRC 2021 R311.7.2；阁楼改建的 1.9 m、1.8 m（1.13 与图 1.4）只记出处不启用；DIN 18065 读不到原文，不引用。默认开，照 `stairDrawnMaxRiseMm` 的先例。规则判的是屋面自己在梯口的高度，层高封顶另归净高规则。

<a id="rm9-299"></a>
### RM9.299 · 2D 家具、家电与物件符号的审美复查与重画 — `parked`（24 个家族已合 10 个，余下 14 个按 RM-D370 暂缓） · 设计 1–2 日，重画每批 1–2 日 · 依赖无

所有者 2026-12-20 点名要做，派给 Codex 云端（[RM-D330](rulings.md#rm-d330)）。3D 那一半是 RM8.11–RM8.14。画法以 [ADR 0023](../../adr/0023-plan-symbol-drawing-language.md) 和 `.claude/rules/glyphs.md` 为准，本卡不改画法，只把画得粗糙、难认、比例不对的符号画好。

**第一步：只看不改，一张 PR。** 把 `FIXTURE_FAMILIES` 的全部家族按 `glyphs-*.ts` 分组，用 `npx tsx scripts/specimen.ts sheets` 画出对照图（1:50 与 1:100，各主题）。按“认得出、主次分明、比例合乎实物、与同组一致、缩小后不糊”五项打分，列出最该重画的 20–30 个，每个给现状与建议的并排图和一句理由。所有者看图点头后才进第二步。

**第一步已合（#1888）：** [评审稿](design/symbol-review.md)列出 24 个建议；对照图已整理成挑图页交所有者；所有者全选了 24 项（[RM-D346](rulings.md#rm-d346)）。

**第二步已合 10 个家族。** #1917 的 `bidet`、#1918 的 `bicycle`、#1934 的 `crib`、`bunk_bed`、`vanity`，以及 #1950 的 `dishwasher`、`fridge`、`dryer`、`condenser`、`laundry_sink`。

**余下 14 个按 [RM-D370](rulings.md#rm-d370) 暂缓。** 后续阶段重开时，从当时的主干取基点，按下表顺序一个文件一张 PR，前一张合并后再开下一张。

| 绘制文件 | 评审稿编号与家族 | 交接 |
|---|---|---|
| `glyphs-living.ts` | 06–11 · `chair`、`sofa`、`armchair`、`loveseat`、`daybed`、`bench` | #2014 只归档。保留[候选代码与测试](https://github.com/ChanMeng666/archlang/commit/a02bf22ff923678ba5197db40be1fe8c0c10be20)和[六主题对照图](https://github.com/ChanMeng666/archlang/tree/233780de64845417762ca0a0b9d744a2a1f6b7ad)，主干沿用原图。 |
| `glyphs-misc.ts` | 04、12、16–20 · `desk`、`office_chair`、`bookshelf`、`locker`、`server_rack`、`treadmill`、`printer` | 仅有评审稿。 |
| `glyphs-bedroom.ts` | 03 · `wardrobe` | #1934 未重画衣柜。 |

**起居批次先处理两处结构断言。** 基点 `8c3fb8d95` 与候选 `a02bf22ff` 的实测如下。重取摘要的许可不涵盖 `test/glyphs-living.test.ts` 的结构断言，重开时先确认画法与断言如何兼容。

- 450 × 450 mm 的单椅靠背厚度仍为 54 mm。弯木中线弓高 62.55 mm，前后总深 116.55 mm。原测试要求总深 54 mm，全部圆弧半径 27 mm。候选只有端帽满足该半径，内外弧半径分别约为 317.66 和 371.66 mm。
- 1500 × 400 mm 的长凳原有三条 1500 mm 通缝。候选的三块长板由两条 1236 mm 板缝分开，接到两条 400 mm 横档，图元从 4 个变为 5 个。原测试还限制竖放时的方向和极端比例下的根数。

候选在当时的 68 份示例上有 53 份 SVG 变化，`check:quick` 在 24 份生成图的漂移检查处退出。重开时重新量受影响的方案、图元和导出摘要。每行保留旧理由，在前面写本次家族、原因和主干旧值。图片和导出按 [RM-D348](rulings.md#rm-d348)、[RM-D358](rulings.md#rm-d358) 核对。涉及 `examples/furnished-flat.arch` 时，用 `tools/compose-mep-example.mjs` 的 `composePanel` 只重出 `docs-site/public/community/furnished-flat-mep.svg` 的 ArchLang 格。PR 附 1:50、1:100 同视角前后图。目录小图和回放留给本地。

24 项之后还有[坐浴盆](#rm9-318)、[自行车](#rm9-319)和[卧室、厨房](#rm9-325)第二至五项。婴儿床的长宽比修复已合入 #2011，后续范围检查见 [RM9.345](#rm9-345)。[RM-D347](rulings.md#rm-d347) 允许的名单外重画同样暂缓。

**不变：** `describe()`、`lint()`、诊断逐字节不变；符号不新增左右手性，去掉手性要进 `LOST_HANDEDNESS` 并写理由；墨线不出占地；不加阴影、底色、位图，不加主题键；`furnitureStroke`、`furnitureFill` 默认值不动；`test/fixture-byte-identity.test.ts` 第 1 组永不重取。重画的家族重取 `docs-site/public/catalogue/<family>.png`。

<a id="rm9-300"></a>
### RM9.300 · 屋面报告人实测后的小项（#1733、#1734，SunboX） — `done`（#1908，余项 RM9.305） · 1 日 · opus · 依赖 RM9.199

一、阁楼那一页有 0 m 线，却没有屋脊：开着 `--overlay headroom` 时，屋脊应画在屋面盖到的每一层（#1734）。二、阁楼自己写了一条不带坡面的 `roof polygon` 时，`describe --facts headroom` 仍只说 `no-lining`，看不出是这条外轮廓挡住了下层屋面：给一个单独的原因，点名那条语句（#1733）。三、[跨层设计稿](design/roof-across-storeys.md)的表里，“#1370 house”一列的 `D` 应是 2570，不是 2550，重核该列其余的数。关着这些选项时逐字节不变。

<a id="rm9-301"></a>
### RM9.301 · T0 放样工具的评审余项（RM8.11） — `parked`（RM-D370） · 0.5 日 · opus · 依赖 RM8.11

只在 `packages/archlang-3d/src/mesh/t0*.ts` 与它的测试。重开时先复测第一项。一、放样环的毫米偏移（`dx`、`dz`）在占地裁剪之后才加，小尺寸家具上会伸出占地，`buildMesh` 就抛异常：改成按比例给，或给每个用到偏移的家族加一遍小尺寸扫描（450×500、600×600）。二、场景里的顶高没有下限。三、单件的 `initial` 三角形数只作记录，没有断言与实测相等。四、退化的放样表（少于两行、高度不增）整件消失，不出诊断。五、`flipZ`、`longFrame.part` 不镜像新加的放样字段。六、公开的 `Part` 用到未导出的 `LoftRing`。

评审时核过（#1886）：61 份能出网格的示例与 468 个“家族×尺寸”的网格摘要，在合并基点与 PR 头上逐个相同；18 个单件的三角形数与所钉读数一致。

第一项的抛错在 `8c3fb8d95` 上复现不出，见 [RM-D370](rulings.md#rm-d370)；本卡随之暂缓，不是不做。重开时先用该处的扫法复测。

<a id="rm9-302"></a>
### RM9.302 · 楼梯与下层屋面比较的评审余项（RM9.298） — `done`（#1968，余项 RM9.329） · 0.5 日 · opus · 依赖 RM9.298

一、覆盖文档里，一份没有楼梯到达屋面下的方案，`stairs` 一族由 `skipped` 变成 `partial`（多了一条什么都不报的规则；#1891 用测试钉住并写明原因）。覆盖只有“跳过”和“跑了”，没有“这一层不适用”：要么加这个概念，要么在文档里说明 `partial` 的这一种读法。二、`heightWords` 先取到 0.001 mm 再向下取两位，印出的“至多”可能比读到的上限低 0.006 mm。三、`roofs-above.ts` 的记忆只认第一次调用给的到达表（今天只有一个调用者，`context.ts` 写了）。规则文件头与 `describe/types.ts`、`manifest.ts` 里没提 `under_roof` 的三处文字归 RM9.300。

<a id="rm9-303"></a>
### RM9.303 · 本轮列车与测试的余项 — `done`（#1971，余项 RM9.330） · 0.5 日 · sonnet · 依赖无

一、`test/local-gate-hook.test.ts` 的 `beforeAll` 在 Windows 上建临时仓库与工作树，一次超过默认的 10 秒（列车 #1897 的 Windows 1/5，重跑即绿）：给这个钩子写明时限（不超过 120 秒，见 `.claude/rules/tests.md`），或把建库移进用到它的用例。二、`scripts/check-dxf.ts` 的成对检查只数名字：一页的两种输出同时丢失时等式仍成立，改成按页配对。三、云端线程在列车组车前后同步或合并自己的 PR，列车两次作废重组（#1894 因 #1890 自行合并，#1901 因 #1896 再次同步）：本地会话给不了云端线程消息。可选做法：线程同步前先查开着的 `train/*` PR 的成员表；或列车组好后在成员 PR 上留一行说明。改 `cloud.md` 与列车脚本前先读 TR16 起各卡。四、RM9.283 的 CHANGELOG 写“更糟”，代码是残差一变就拒，改字。

<a id="rm9-304"></a>
### RM9.304 · 楼梯进剖面的评审余项（DS15，#1907） — `done`（#1970，余项 RM9.330） · 1 日 · opus · 依赖 DS15

只在 `packages/archlang-3d`。一、射线检验在扇步处仍信图纸：`test/section-oracle.ts` 放过一个点的条件之一是“图纸把它画在这部楼梯的格子里”；更要紧的是板底在两次读数之间画高了它看不出来（那里的点无论图对不对都被放过），现在只靠 `section-foot.test.ts` 的合成扇面与 `haus_winders` 的两个面兜着。改成只放过离真实扇面（`footHeight`）不超过 35 mm 的点，不看图纸。二、三分之一毫米那个测试只断言“没有错点”，没有样本数下限，也没有放过数的上限；两例是同一个转向，补另一手。三、§ 9.3 的两个面的测试在一个点都没量到时也会过：断言量到的点数大于 0。四、检验器找扇步内角的办法在一、两个扇步时仍靠踏步环的顺序。五、用时：接入楼梯后 `section.test.ts` 在列车的 Node 20 机器上共 47 秒，`haus_winders` 的 T2 6.5 秒、T3 5.2 秒（Node 22 上 2.8、2.5 秒）；T2、T7 与扇步台账那条已写 60 秒时限（列车 #1912 因 T2 超默认 5 秒而红）。先量每个视图的计数与用时，再看能不能少算。六、移动的带里，剖到的墙写成四角多边形，偶有 0.005 mm 的细条：像素相同，SVG 多了碎片。七、不合条件而没画的楼梯在每张图上都点名，立面里本来看不见的也是。

**已定（[RM-D336](rulings.md#rm-d336)）：** 扇步板底在剖切面紧贴扇步与梯段的交线时差 34.1 mm（1:50 上 0.68 mm），离交线超过 20 mm 的所测面最多 9.3 mm（[§ 9.3](../drawing-set/design/section.md)，已由测试钉住上界）。画法不改，不加第五次读数；`showcase/ferry-terminal` 的数量余量是 1.60 倍（上限 200 万不变）。

<a id="rm9-305"></a>
### RM9.305 · 阁楼页屋脊的评审余项（RM9.300，#1908） — `todo` · 0.5–1 日 · opus · 依赖 RM9.300

一、屋脊线穿过文字：`A-ROOF` 的线对文字没有任何避让，屋面本层自 #1823 起就如此；对称的双坡阁楼里房间名正落在屋脊线上，看起来像删除线，楼梯的走向箭头也会被压住。在两种页上都绕开已占的文字框（`taken` 已经收集），并考虑阁楼页的屋脊止于墙内皮而不是墙中线。二、阁楼房间的一条边正好在屋脊线上、且只有较小一侧的房间读在屋面下时，屋脊不画（已复现：`at (0,1552) size 9000x1948`）。三、`describe --facts stairs` 的说明有两处还没提 `under_roof`：`src/manifest.ts` 约 338 行那一句（进 `llms-full*.txt`：动之前核对会不会带动 `plugins/`、`skills/`）和 `docs/analysis.md` 约 2176 行。四、`test/tables/roof-storeys-plans.ts` 的 `SECTION_ATTIC` 仍按 `D` 2550 写，设计稿已改成 2570；改它会动已钉的摘要，要所有者同意。五、翼部的屋面被带到一个没有房间的楼层时那里不画屋脊；翼部屋脊伸进主屋面的那一段等 RM9.78。

<a id="rm9-306"></a>
### RM9.306 · `roof` 与 `roof_window` 的 `status`（gerontec 的 #1906） — `done`（#1906，RM-D333；余项 RM9.307） · 评审 0.5 日 · opus · 依赖无

外部 PR，给 `roof`、`roof_window` 加 `status existing|demolish|new`，供下游按现状与新建分别出屋架。只是数据：画法、尺寸、边界都不变，不写 `status` 的方案逐字节不变。维护者在作者分支上补了三处：GBNF 语法与对照表收这个子句；拆除的屋面只收拆除的窗，随旧屋面拆掉的天窗按旧坡面算窗台与窗头，也不会落进新建的屋面；spec 的屋面行从 `main` 原文重新删减，保留“1 m/2 m”。

<a id="rm9-307"></a>
### RM9.307 · 屋面的读取者认 `status`（RM9.306 的余项） — `done`（第一部分 #1982，第二部分 #1988，余项 RM9.334） · 1–1.5 日 · opus · 依赖 RM9.306、RM9.77 的跨层部分（改同几个文件）

**观察（在 #1906 上实测）。** 26° 拆、30° 建，两片都写 `ceiling 900`：`describe --facts headroom` 对阁楼答 `overlapping-ceilings`，单写新屋面时有 7.72 m² 在 2 m 以上。只写一片 `status demolish` 的屋面，净高照样按它算。

**要做。** 照墙的做法逐个读者处理：净高与净高线、`carriedRoofs()`、`W_ROOM_PAST_ROOF`、洞口高出屋面的规则、WoFlV 表、3D 预览、屋顶平面图（DS23：今天把拆除的屋面照常画，一拆一建时每一点画较高的那片，新旧的线混在一起，还会报两片“相交”），都不把拆除的屋面当作顶面。先列出全部读者，每个写明读或不读及理由。拆除的屋面在平面上怎么画（墙是虚线空心）是画法问题，先出对照图问所有者。

**3D 预览在 #1988 之前怎么读（#1914 第二轮评审读代码所得；现在待拆的屋面不建，图上与 stderr 写明）。** 核心把 `status` 当数据留着，`carried-roof.ts` 的 `roofsOn` 取每一片屋面；3D 包的 `levelOf`、`roofOf` 也不看它，Scene3D 的 `Roof` 没有这个字段。所以写了 `status demolish` 的屋面照常建成本层的屋面节点（默认隐藏）、把本层的墙切到它的坡面，被带到上层后同样把上层的墙切到坡面，台账记 `roof-over-storey-above` 而不提 `status`，剖面立面也把它算作“写了屋面”。同一轮廓上再写一片 `status new`，两片都建；每一点先到先得：先本层自己的屋面，再按核心带上来的次序。

**证明。** 一拆一建与只写新屋面的净高、检查结果相同；不写 `status` 的方案逐字节不变。语言参考 “Status in a remodel” 里“还没读”的那一段随本卡删去。

<a id="rm9-308"></a>
### RM9.308 · 比较两份图时覆盖屋面与屋面窗（#1909，RM-D334） — `todo` · 1.5–2 日 · opus · 依赖 RM9.306

**观察。** `diffPlans` 与 `impact --against` 比较房间、门窗、墙和家具，不读屋面。报告人的改建里，旧脊檩正在新屋面下 24 mm，手写的状态把它标成新建，比较两份图才发现。他的两份图里屋面都没写 `id`，各三片，书写顺序相同；保留的两片改了外轮廓（一片北边从 y = −1340 移到 0，另一片南边从 −140 移到 0），第三片没动。

**要做。** `PlanDiff` 追加 `roofs`，比较外轮廓、坡向、坡度、檐口与屋脊高度；屋面窗比较宿主、位置与尺寸。只追加字段，已有字段不改（冻结的公开形状）。按几何配对，自动编号变了不算构件变了；一条外边移动一米多的屋面仍应配成一对、报轮廓变化，所以轮廓不能只按比较容差要求相等，配对规则先写明再写代码。容差只用来判断配上的一对有没有变。配不出唯一一对时如实报增删，不硬配。`impact` 用同一套词报告。只比最低一层的限制照旧写明，跨层归 RM2.3；屋面多在顶层，开工先用报告人那样的多层方案核对这条限制会不会让屋面根本比不到，比不到就停下，把依赖改成 RM2.3 再排。不加语法，不动 spec。

**证明。** `diff(a,a)` 为空，两个方向互为反向；坡度、檐高、轮廓、平移、增删各一例；上面报告人的三片屋面配成三对，报两处轮廓变化；在前面插入一片屋面不误报其余屋面；没有屋面的方案输出只多一个空列表或不多，按现有追加字段的惯例定。

**不许。** 报告构件级的结论（椽、檩、利用率归社区包，RM-D245）；输出建议。

<a id="rm9-309"></a>
### RM9.309 · 设计稿：由现状图推导 `status`（#1909，RM-D334） — `todo` · 设计 1 日 · opus · 依赖 RM9.308

**本轮边界**　按 RM-D334 只出设计稿。加入基线方案，宿主从配对证据推导状态、保存容差和反例，原稿只保留显式声明。必须给出此法失效的最小例子，才把核心方案交审。

只写设计稿，不写代码，写完交所有者定。要答的问题：推导结果放在哪里，是比较报告的一栏，还是进 `compile`、`describe()` 与 Plan JSON 并标明 `declared`／`derived`；`compile()` 纯函数下第二份源怎么传入；只在现状图里的构件怎样画进新图，它的编号与尺寸链归谁；移动在容差内的构件算“现状，已调整”还是只报位移，容差取多少（报告人的例子是 24 mm，现有边界容差是 10 mm，他的 `archlang-roof` 配构件时高度方向默认放 50 mm，平面两个方向是 60 与 40 mm）；手写 `status` 与比较结果矛盾时的警告，怎样避免对故意的声明反复报；多楼层；spec 字节。每种做法给出代价，并列一个“不做推导、由下游读 RM9.308 的结果”的选项。已知事实（报告人在 #1909 的答复）：新建图是从现状图的副本改出来的，两边各由三个同名文件组成，现状图里手写的 `id` 在新建图里全部保留、没有挪用，新增的只有两根柱；屋面没有 `id`；`walls from rooms` 推出的墙只有由房间对得来的内部名，房间改名它们就跟着变。所以有 `id` 的构件可先按 `id` 配，屋面与推出的墙只能按几何。稿成后在 #1909 贴链接。

<a id="rm9-310"></a>
### RM9.310 · 跨层屋面进 3D 预览的评审余项（RM9.77，#1914） — `done`（#1973，余项 RM9.331） · 1–1.5 日 · opus · 依赖 RM9.77

只在 `packages/archlang-3d`，除第二项要核心加一个导出。一、上层自己写了没有坡面的屋面（`roof polygon`）时，3D 包按整层放弃带上来的屋面；核心是按房间读的（`overOf`：轮廓屋面只定住它完全盖住的房间）。轮廓只盖住一部分的楼层因此整层退回旧画法。坡面全部退化的屋面在 3D 里也被当作轮廓，核心仍当它有坡面。二、3D 包会收下核心定读后并不适用的带上来的记录：`measured-living-room` 的二层整个在自己的屋面下，几何没错，但台账多出 `roof_1 over(L2)` 与 `slab cut(L2)`；两层之间隔着一片有坡面的屋面时完全没查。要核心把定读后的结果作为增量导出（ADR 0031）。三、屋面带过两层、而最上层因轮廓屋面退回旧画法时，`roof-over-storey-above-not-read` 只写给紧挨的上一层，最上层没有任何台账行（例：测试里“三层”的方案给第三层加 `roof polygon (0,500) (8000,500) (8000,5500) (0,5500)`，下层屋面穿过它的墙和它自己的平屋面，无记录）。四、被屋面盖住的楼层的楼板没有按屋面切：#1731 的方案在檐口两端各露出一小块，最多高出屋面上皮 150 mm（台账已记 `slab-not-cut-under-carried-roof`）。切它要核心给出 0 m 线与条带，3D 包不自己求平面。五、剖面与立面不画坡屋面（已知），带上来的屋面下的阁楼只画楼板与穿出屋面的烟囱，山墙与其中的窗按“一个高度”规则略去并写明；楼板因此悬在下层墙顶之上。六、测试：`roof-storeys.test.ts` 从 3D 包的测试里引了仓库根的 `test/helpers/digest.js`，而 `test/no-duplicate-helpers.test.ts` 的理由写着工作区包的测试引不了它（另有六个 3D 测试文件因此在允许清单里）：二选一，把这份也列进清单，或改掉那句理由并把那六个迁过去。第三项用的网格摘要 `b0c88f97…` 是在本地把 `carriedRoofs` 藏起来取的，仓库里复现不了：改成在 `roof-storeys-older-core.test.ts` 的旧核心模拟下建同一份源，直接比两份网格。

<a id="rm9-311"></a>
### RM9.311 · 插件形状诊断的评审余项（RM9.287，#1921） — `todo` · 1 日 · opus · 依赖 RM9.287

云端线程自评所列，未在 #1921 里做：被拒绝的房间若被别的语句点名，报成 unknown；冻结的插件元素仍被核心写上逐元素字段（主干原本如此）；`column`、`dim`、`route`、`roof_window` 四种没有校验；数组与宿主的校验只下一层；`E_PLUGIN_SHAPE` 每个实例各报一次；实例内被拒绝的编号，祖先的 `keep` 看不到；一堵插件墙被拒绝之后，第二个读了墙的畸形插件元素被丢掉而没有自己的报告；`test/plugins.test.ts` 的圆形家具现在带全了形状，要换到一个不校验的种类才保得住它原来要证的性质。

<a id="rm9-312"></a>
### RM9.312 · 烟囱穿屋面：屋面开洞与占地不计面积（RM9.78 §8，RM-D345，#1731） — `done`（#1947、#1949，余项 RM9.321） · 1–1.5 日 · opus · 依赖 RM9.77

设计稿 [rm9.78-combined-roofs.md](design/rm9.78-combined-roofs.md) §8。两部分，可以分两张 PR。一、3D 包在写了 `height` 的封闭墙环处把屋面切开（今天屋面板在烟道里照常连着）；顶标高就是所写的高度；台账记一行。二、封闭墙环之内不算地面：WoFlV 表照 §3(3) 第 1 项扣，高过 1.50 m 且大于 0.1 m² 的整块扣掉，小的扣留（今天只扣墙身，烟道内的 0.1824 m² 算进了面积）。第二部分动 `describe()` 与 WoFlV 表的数：只动含封闭墙环的方案，逐份列出旧数、新数；字节恒等律一条。报告人的数字会变：做完后对 #1731 的英文回复先给所有者看。做完后 #1731 可以关。

<a id="rm9-313"></a>
### RM9.313 · 四坡屋面：`roof overhang` 接受 `edges`（RM9.78 §4，RM-D341） — `done`（#1957、#1960，余项 RM9.322） · 2–3 日 · opus · 依赖 RM9.72、RM9.140

设计稿 §4。`roof overhang` 接受已有的 `edges eave|verge|wall`，衬面按面读；净高要能读非矩形的衬面块（谷线卡也用它）。同一屋面两种写法并存时 `edges eave verge eave verge` 必须给出与 `ridge` 相同的面（设计稿 §4 的证明，写成测试）。spec 文字随 PR（RM-D303；设计稿量的是省 12 个码元，动手前重量）；字节恒等律一条；不写 `edges` 的方案逐字节不变。半四坡的逐边檐高不在本卡（RM-D342：等 spec 腾位）。3D 与屋顶平面图（DS23 第三张）照读这些面。

<a id="rm9-314"></a>
### RM9.314 · 主屋与翼部的谷线（RM9.78 §5，RM-D343，#1731、#1734） — `todo` · 3–4 日 · opus · 依赖 RM9.313 的非矩形衬面块、RM9.208、DS23 第二张 PR

设计稿 §5。核心对两片已声明的坡面求交：翼部的坡面延到谷线，主屋面去掉两条谷线之间的那块，建筑内翼部条带里的顶面取两片衬面中高的一片。3D、屋顶平面图、净高读同一个结果；核心加增量导出 `valleys`（ADR 0031）。今天量到的（设计稿 §3）：#1731 的方案里翼部侧墙在交接处被切到主屋面，两侧各留 1.28–1.74 m 高的口子，翼部与主屋之间的门头被压到 1100 mm；#1734 的方案里门厅 4.721 m² 被按主屋面读成 1–2 m。独立核对：#1731 方案的谷脚在主屋北墙以南 1581.5 mm，翼部屋脊止于主屋脊以北 574.65 mm（手算）。带翼部的现有方案的净高、检查、3D、屋顶平面图钉值会变，只限这些方案，逐条写旧值与原因（RM-D343）；不带翼部的逐字节不变。不求交的：两个墙环相同或重叠的屋面（RM9.208 的矛盾）、带上一层的谷线、三面相交。做完后问所有者：带翼部的屋顶平面图能否对外（RM-D335 第 3 项）。

**[报告人复测](https://github.com/ChanMeng666/archlang/issues/1731#issuecomment-7902695047)。** 另取 #1731 中翼屋坡度 22° 的例子，勿与 #1734 的 20° 混用。核对报告人的手算值，翼脊由 y 4550 延到约 7039 mm，两处谷脚约在 y 5404 mm。沿接缝取截面验证不透空，原烟囱、山墙和无翼对照不退步。楼板和饰层穿出另见 [RM9.380](#rm9-380)。

<a id="rm9-315"></a>
### RM9.315 · 屋面窗与检修口的洞壁画进剖面（RM9.78 §7） — `todo` · 0.5–1 日 · opus · 依赖 RM9.282、剖面画坡屋面（先看 [RM9.383](#rm9-383) 的设计结论，实际截线可用才开工）

设计稿 §7。洞壁垂直于屋面，归下面的房间；净高照旧把衬面当作连续的。不加写法。只在剖面里画。

<a id="rm9-316"></a>
### RM9.316 · 起居与卧室家具细部的评审余项（RM8.12，#1916） — `done`（#1958，余项 RM9.323） · 0.5–1 日 · opus · 依赖 RM8.12

只在 `packages/archlang-3d`，家具高度不变；动到的 Mesh3D 与 GLB 钉值逐条写旧值与原因，关键帧照 CI 打印的哈希重钉。一、`sofa_l` 的转角垫顶面是平的，两侧坐垫在高 427.19–430 之间收到 0，转角处留下约 283.52 mm 见方的浅坑：让转角垫与两侧用同一截面收顶。二、椅子横撑的外侧面（`x = -hw+4`）比收分后的前腿外缘凸出约 2 mm，现有测试只量中心线的端点：横撑让进腿内，测试改量外侧面。三、`seatedFeet` 缺 64–100 mm 宽扶手的用例。四、`t0-kit.ts` 里木脚处的注释写死了 540 mm 的扶手高。五、进深小于 447 mm（显示器）或 349 mm（键盘）的书桌，显示器底座与键盘悬出桌面倒角最多 7 mm（`t0-living.ts`）。六、`DEVELOPMENT.md` 列截面种类时漏了超椭圆（RM8.11 的遗漏）。

<a id="rm9-317"></a>
### RM9.317 · 屋顶平面图几何的评审余项（DS23 第一张，#1929） — `done`（#1965，余项 RM9.327） · 1 日 · opus · 依赖 DS23 第二张 PR（改同几个文件）

只在 `packages/archlang-3d/src/roofplan/` 与它的测试。一、退路箭头的起点被亚微米取整盖住：`headOf` 落在穿越线上时 `pointAt` 的取整可把箭头头部移到被盖一侧不到 1 µm，于是报 `no-depth-seen`；照同函数另一处的写法容许这一小段，并加一个只从穿越线看得见的坡面夹具。二、两片完全等高、重叠的屋面（同一个 `roof polygon` 写两遍）会把后写的记成全遮，与设计稿 §5“等高不遮”不符：给沿边的规则加上内部规则的 1 µm 余量，或写明并加夹具。三、`headOf` 与最长段的并列按书写顺序定，换两个 `roof` 的顺序箭头会动：改由形状定。四、平齐屋面的分界点从坐标较小的一端算，镜像后可能差 1 µm；合并过的段与逐边的段也可能各算出差 1 µm 的分界点：改成与端点次序无关。五、坡度的数字经 `Math.atan`，各引擎只保证近似：定一下要修还是只写明。六、`noRoofWritten` 只看画出来的外墙段，外墙全被看得见的墙顶替掉（女儿墙）时读成 `false`：改看屋面对建筑的覆盖。七、测试：镜像检查加上 `veranda`（那里出现过 1 µm 的移动），并故意把 `pointAt` 换回 `Math.round` 证明它会红；新加的几组把 `built()` 挪进 `beforeAll` 并写字面时限，在 Windows 分片上看耗时。

<a id="rm9-318"></a>
### RM9.318 · 重画符号的评审余项（RM9.299，#1917 坐浴盆） — `parked`（RM-D370） · 0.5 日 · opus · 依赖 RM9.299

一、`drawBidet` 的头注释说“坐浴盆在坐便器的座圈开口处是一条喷水线”，其实两者同一位置都有内圈椭圆，喷水线对应的是坐便器的铰链短线；“内缩 3.5%”要写明是短边的 3.5%。二、结构测试的题目说喷水线“通到排水口”，断言的却是排水口在喷水线末端之外：改题目。三、已随 #1918 改完。四、五张表（`opening-head`、`roof-status`、`roof-window`、`slide-both`、`stair-under-roof`）的逐行理由已随 #1918 补上，表头仍说每一行都量自旧提交：补一句重取说明。五、给“平背”钉一条测试（机身上沿至少一半宽是直线），免得以后画回坐便器那样的椭圆；结构测试现在只在 400×700 上跑，改成扫几种占地。六、`playground/public/community/furnished-flat-mep.webp` 是对照图的 720 像素缩略图，没有随符号重出。七、给 `tools/compose-mep-example.mjs` 加一个只重出 ArchLang 那一格的用法，免得每次手写拼接脚本。

<a id="rm9-319"></a>
### RM9.319 · 自行车符号的评审余项（RM9.299，#1918） — `parked`（RM-D370） · 0.5–1 日 · opus · 依赖 RM9.299

只在 `src/elements/glyphs-outdoor.ts` 与它的测试；动到的摘要逐行写理由和旧值。一、车把的内缘是外弧整体后移一个厚度，垂直于边量，两端只剩约 0.78 个厚度，端头方切、转角约 51°：内缘改成同心弧（半径减一个厚度），端头收圆。二、脚踏没有与曲柄分开，脚踏内缘正落在曲柄端点（±0.2S）；[评审稿](design/symbol-review.md)第 24 项要求分开。三、评审稿第 24 项的成对后叉这次没画：1:100 下 600 mm 宽的车只有 6 mm，两根并成一条线并在后轴处出尖。定一下是保留单根上管并改评审稿，还是换一种画得清的画法。四、鞍座后缘的圆弧没有测试：把 `sign` 翻过来后缘变凹，现有断言仍过。五、结构测试注释里的“厚度均匀”只在沿走向量时成立，随第一项改；600×600 的用例与长条走同一分支，换成看得出长宽比的断言或删掉。

<a id="rm9-320"></a>
### RM9.320 · 厨卫家具细部的评审余项（RM8.13，#1936） — `done`（#1975，余项 RM9.331） · 0.5–1 日 · opus · 依赖 RM8.13

只在 `packages/archlang-3d`，家具高度不变；动到的 Mesh3D 与 GLB 钉值逐条写旧值与原因，关键帧照 CI 打印的哈希重钉。一、浴缸外壁在 `Math.max(W, D) <= 8 * Math.min(s, 1000)` 处换形（`t0-utility.ts`），门槛只在一侧有测试，`s > 1000` 那一支从未测过：在门槛两侧各加一对尺寸，量外壁轮廓断言得到的是哪种形状，不重算模块自己的条件。二、台面是一块板加一条带倒角的前沿，接缝只在进深 600 上钉了值；进深为奇数微米时两边各自取整可能差 1 µm（评审未核实）：扫几种进深，有差就改成同一次取整。三、洗手盆的盆体比开口大出的量，卡上写每个方向 10 mm，两条超椭圆只在轴上做得到，离轴最小 9.905 mm：按现状接受；现有测试比的是外接尺寸，补一条“开口轮廓的每个顶点都在盆体轮廓内至少 9.9 mm”。四、接缝在端面与底面的样子没有出图看过：各渲染一张。五、每件台面各自给整条前沿倒角，不知道相邻的件：L 形转角处，转过来那件的端头顶着带倒角的前沿，沿接缝留下一道 6×6 mm 的 V 形槽，旁边还露出一个倒角端头的三角。示例里有没有这样的转角，评审未核实：先找一个或写一个夹具看图，再定怎么收。六、评审时的尺寸扫查只留在临时目录，没有进测试；有几条断言只是重述常量，换成量几何的断言。

<a id="rm9-321"></a>
### RM9.321 · 烟囱穿屋面的评审余项（RM9.312，#1947、#1949） — `todo` · 1–1.5 日 · opus · 依赖 RM9.312

一、先定：贴着山墙的烟囱要不要让屋面开洞。今天共用的那一边归房子的墙，烟囱没有内圈，屋面照旧连着，只记 `wall-through-roof`；例：山墙上的 (7400,1200)–(7900,1800)。贴山墙是常见做法。二、三个烟道并排时，第三个没有说明为什么没开洞；两个烟道夹着一个房间时误报 `roof-chimney-closed`，`build.ts` 的面积判断还会取到内圈（700×600 的双烟道）。三、`slab.ts` 的相交次数上限没有测试，删掉也不红。四、写在一层、穿过洞口再穿出二层自己屋面的烟道不开洞。五、带盖的烟囱（`roof … wall ch`）把内部算进面积又不说明（报 56.50/46.80，应为 56.31/46.61）；两个重合的矮墙环互相遮住。六、“烟囱”在核心和 3D 预览里条件不同：核心不要求写明高度、也认 `exterior`，3D 预览只给写了高度且高出屋面的开洞。在 `docs/analysis.md` 用一句话说清。

<a id="rm9-322"></a>
### RM9.322 · 四坡屋面的评审余项（RM9.313，#1957、#1960） — `todo` · 1–1.5 日 · opus · 依赖 RM9.313

一、`roof overhang … edges` 的一条直边上先写 `wall` 再写 `verge` 时，核心把它们并成一条（`roof-edges.ts`），3D 取正中间那个词用于全长：墙环 (0,0)(2000,0)(6000,0)(6000,2000)(0,2000)、`edges wall verge verge eave verge` 的后边 7000 mm 全读成 `verge`，靠房子的 2500 mm 上多出一块封檐板。在词变的地方断开。二、四坡屋面不带到上一层（台账说 `roof-not-carried`）；墙在直线中间多一点时，用 `edges` 写的单坡也不带上去（`carried-roof.ts` 只认四个点）。3D 文档没说四坡屋面上的阁楼没有带上来的屋面。三、斜墙上算出的坐标（10000/3 的小数）仍可能被当成天沟拒绝，今天只写明规则。四、支承环的内缩没记进计步器（`roof.ts`，线性，量小）。五、缺测试：一个四坡屋面下两个房间；烟囱压在折角边上；四个坡面各一个屋面窗；直线中间的点落在 `verge`、`high` 边上；带点与不带点的屋顶平面图相等。

<a id="rm9-323"></a>
### RM9.323 · 3D 明暗与家具的评审余项（RM8.14 #1943，RM9.316 #1958） — `parked`（RM-D370） · 1 日 · opus · 依赖 RM9.316、RM9.320

只在 `packages/archlang-3d`；关键帧照 CI 打印的哈希重钉。一、深色主题下木地板偏蓝灰、瓷砖偏暖灰，冷暖与以前相反（对比度合格，属于观感）。二、瓷砖与普通地面的对比只有 1.085，既没有测试，也没有写成有名字的例外。三、两片三角形的顶盖不参加平整处理（`materials.ts`）：凉亭 144 mm 的顶（坡度 16°）四角法线仍约斜 15°，左右不对称（评审手算，未核实）；“三片以上才算平顶”这条规则没有直接测试。四、进深小于 140 mm 的书桌，显示器支柱悬出底座 3–6 mm；进深 200 时键盘只剩 13 mm 一条：给一个最小可用进深。五、懒人沙发顶上可能有一小块平面，重画时看图。六、其他光照模式不在对比度规则之内；弧墙在门窗洞边有台阶。

<a id="rm9-324"></a>
### RM9.324 · 矛盾屋面警告的评审余项（RM9.208） — `todo` · 0.5 日 · sonnet · 依赖 RM9.208

一、两道重合的墙上各写一个挑出不同的屋面，认不出是同一圈。二、同一圈墙上 20 个屋面报 190 条：改成每个后写的屋面报一条，写明第一个矛盾和总数。三、`existing` 与 `new` 并存不报是有意的；施工后两个都在，文档里说明要把旧的标成 `demolish`。

<a id="rm9-325"></a>
### RM9.325 · 卧室与厨房符号的评审余项（RM9.299，#1934、#1950） — `done`（第一项 #2011，余项 [RM9.345](#rm9-345)；第二至五项按 [RM-D370](rulings.md#rm-d370) 暂缓） · 0.5–1 日 · opus · 依赖 RM9.299 的厨房一批

动到的摘要逐行写理由和旧值（RM-D347、[RM-D358](rulings.md#rm-d358)）。一、婴儿床的被边与梳妆镜按短边取弧高，`crib size 10000x10` 的半径约 35,697,000 mm，超过 `MODEL_RANGE_MM`，DXF 的弧端也会偏：长宽比过一定值就画直线，做法同 `ovalPath`。二、婴儿床栏杆数的下限 3 已经到不了。三、梳妆镜两端 45 mm 的线比一个虚线段还短，在 1:100 下长短不齐：只画两道虚线弧。四、洗碗机叶片的间距没有测试。五、短于 591 mm 的小冰箱与进深 450 的洗碗机，缝隙不足一个笔宽。

<a id="rm9-326"></a>
### RM9.326 · 阁楼平屋面与烟囱交接的评审余项（#1731，#1964） — `todo` · 1 日 · opus · 依赖 #1964

只在 `packages/archlang-3d`。一、一层里有一处屋面切割失败时，这层所有交接都退回旧样，台账只点一道墙：墙 `s` 画成半径 100000 的弧时，烟囱只剩 168,101 mm²（应为 187,200）。只退回失败的那一处，并补“释放失败”的测试（`roof-joints.ts`）。二、交接处还立着一部分、又有第三道墙时，警告把第三道墙的面积也算进去（报 43,200，至多 24,000 mm²；评审手算，未核实）。三、被切的墙剩下不足 1 cm² 的碎块按整层高立着（半径 1000000 时 179.2 mm²）。四、宽度下限只认单独的直条：连在主板上的 0.5 mm L 形窄边和 0.5 mm 的环会留下（评审手算）。五、`followsRoof` 没有写坏值的 schema 测试。六、默认平屋面放在本层最高的声明高度上，有烟囱时就浮在翼部墙顶之上 600 mm：定它该放多高。七、写了 `height` 的隔墙挨着跟随屋面的山墙时，轮廓会长进交接处，屋顶平面图的墙顶与计数随之变，没有测试钉住（列车 #1969 的通读）。八、`roofJoints` 在图纸的步数上限之前跑，它的工作量没有计入任何预算。九、3D 包文档三处不准：CHANGELOG 里 RM9.77 那条仍写“不到一半的墙”，DS23 那条写“每片一个箭头”，README 写“在方案的右花括号之前”。

<a id="rm9-327"></a>
### RM9.327 · 屋顶平面图几何的第二批余项（RM9.317，#1965） — `todo` · 0.5 日 · opus · 依赖 #1965

只在 `packages/archlang-3d/src/roofplan/` 与它的测试。一、斜的共用檐口，端点取整后略微离线时不再切段，整条边由一个中点决定：较平屋面的箭头移到较陡屋面上方，而不是空着的一端；例：檐口 (0,0)–(12000,5000) 与 (3100,1291.667)–(9100,3791.667)（评审手算，未核实）。二、三道写了 `height` 的外墙围成 U 形、没有屋面时，被当成有屋面，不出“没有写屋面”的说明；主干上原本也如此。三、三处测试没有写明时限（`roof-plan-drawing.test.ts` 两处、`roof-plan.test.ts` 一处）：在 CI 上量过再定。四、设计稿 [§5](../drawing-set/design/roof-plan.md) 补一句：“同一平面”指在整个共有部分上相差不超过 1 µm。

<a id="rm9-328"></a>
### RM9.328 · 房间越过屋顶线的第二批余项（RM9.293，#1967） — `todo` · 0.5 日 · opus · 依赖 #1967

一、老虎窗对面那一侧的修复，可能把已分配的比例从 95.3% 压到 94.6%，引出 `W_FLOOR_UNASSIGNED`：给修复前连同已有的空地一起算（评审手算，未核实）。二、有一处裸调用组件时，没人调用的组件里一条读法不明的插件语句也会让修复不给：只看真正用到的组件。三、盖在线外的另一片屋面按轮廓算，不看它自己是否也低于地板，两条规则都如此：下层老虎窗写 `rise down pitch 37 eaves 1900` 时，“Bay”有 2.67 m² 没有净高却不报；中间层写 `pitch 1 eaves 50` 也是。只减去高出地板的那一部分。四、`past` 里缺一条，既可能是“更近的屋面已定”，也可能是“没能证明”，现在都当成已盖住：前者写明，后者当作越线。五、补测试：盖住的屋面自己带坡面，以及第四项的两种含义。（三、四项为评审按代码推算，未运行。）

<a id="rm9-329"></a>
### RM9.329 · 矛盾屋面与楼梯净高警告的评审余项（RM9.208 的 #1962，RM9.302 的 #1968） — `todo` · 0.5–1 日 · opus · 依赖 #1962、#1968

一、两道重合的外墙各带一片挑檐不同的屋面，认不出是同一圈墙。二、一圈墙上 20 片屋面报 190 条警告：改成每片后写的屋面一条，写第一处冲突与条数（会改 RM9.208 的“一对一条”）。三、`src/lint/context.ts` 仍说楼梯的读数只取一次：现在每张到达表一次。四、`describe` 的 `head_at_most_mm` 取到最近的微米，可能低 0.0005 mm；四处文字说警告印的就是这个数，实际可差百分之一毫米，或不印数（`docs/analysis.md`、`src/error-catalog/vertical.ts`、`src/lint/stair-step-facts.ts`、`stair-under-roof.ts` 的文件头）。五、覆盖理由 `stair-budget` 与 `no-storey-height` 不在 `docs/analysis.md` 的表里。六、补两条测试：步数用尽的结果只读一次；`1306.00001` 向上取整印 `1306.01`。

<a id="rm9-330"></a>
### RM9.330 · 测试与宿主示例的评审余项（RM9.303 的 #1971，RM9.304 的 #1970，AF52 的 #1976） — `todo` · 0.5–1 日 · opus · 依赖 #1970、#1971、#1976

一、`packages/archlang-3d/test/section-oracle.ts`：可见区后端附近，前面的踏步远高于读数时，画错的深度仍不被追问就放过（算例 135 mm）。改成拒绝被剖切的格子，或同一部楼梯的板底差 35 mm 以上就报。二、同一文件：扇步下方 35 mm 以内的门、窗或围栏剖面会被判错，因为只问结构一类；一条射线上有两个分开的扇面时，由列表里的第一个决定；转角附近踏步高超过 140 mm 时，图没错也可能被判错（已写进注释）。三、`scripts/check-dxf.ts`：自检直接调用配对函数，主流程漏调时仍绿；只有一份文件、重名、多出文件三支没有反例。四、`test/local-gate-hook.test.ts` 约 97 行在读不到仓库标识时也会过。五、`test/tools-editor-host-shared-wall.test.ts`：断言诊断里没有 `W_ROOM_DISCONNECTED` 的那一行永远成立，因为它查的是 `compile()` 的诊断，而这个代码由 lint 给出：改查 `impact()` 的结果。重复限值、总面积缺失、低于原限值三道保护没有反例。六、共墙一节的 README 只说“墙停在房间里”，实际弧墙与斜墙也不计入读数；“不限制候选还改了什么”应写明只有不影响读数的改动才会漏过。七、RM9.304 的第六、七项没有做：去掉 0.005 mm 的墙面细条、只点名看得见的楼梯，都会移动已钉的值，动手前先请所有者定。八、RM9.303 第三项没有做：云端线程在列车组车前后自行同步或合并自己的 PR，会让列车作废；要改 `cloud.md` 与列车脚本，等所有者读过 TR25 再动。

<a id="rm9-331"></a>
### RM9.331 · 3D 跨层屋面与台面转角的评审余项（RM9.310 的 #1973，RM9.320 的 #1975） — `done`（第一项 #2013，余项 [RM9.345](#rm9-345)；其余各项等待） · 0.5–1 日 · opus · 依赖 #1973、#1975

只在 `packages/archlang-3d`。一、一面墙同时围着有轮廓屋面的房间和被坡面切到的房间时，立面按屋面区域切，不按房间切（`solids.ts`）：前一间的山墙和窗会消失，说明文字却归因于坡屋面。二、`adapt.ts` 里 `describe` 又解析一次原稿，写了 `slab` 时两次：能复用就复用。三、旁边有一间量不出的房间时，整层退回旧画法（文档已写明）：按现状接受。四、三件台面碰在一个转角时，交接处留下最高 6 mm 的小三角台阶（C 为 0..600 × −600..0 朝 +z，N 为 0..600 × 0..600 朝 −x，M 为 −600..0 × 0..600 朝 +z）。五、进深带奇数微米（600.001、530.007 mm）时，因各自取整而认不出转角，退回旧样子。六、只贴住一段的 L 形仍留槽：按现状接受。七、补两条测试：成对转角里柜门与踢脚不变；接缝同侧重叠的件不配对。八、一面隔墙恰好一半在坡下时，按“过半才跟坡”保持全高并记 `wall-through-roof`，挪动 20 mm 就跟坡：临界值由取整决定，改成总是同一种答法。

<a id="rm9-332"></a>
### RM9.332 · 屋面封环与改图权限的评审余项（RM9.296 的 #1979，AF53 的 #1978） — `todo` · 0.5–1 日 · opus · 依赖 #1978、#1979

一、L 形阁楼的转角露台落在内横墙的延长线上时，环已封住、警告仍在（与改前相同）：能证明露台不通向缺口时再放。二、`scripts/probe-ring-by-roof.ts` 与规则共用四条假设（100 mm 让距、半个墙厚加 100 mm 的搭接、0.1 m² 门槛、矮翼旁的屋檐线整条算实），网格 25 mm，所以查不出这四条本身的错；露台图只有一种形状，也不画“内横墙缺口上压露台”。三、`src/lint/ring-by-roof.ts` 有三道保护没有测试：弧墙不算交点、交点须在屋面范围内、新增的步数计费。四、`tools/editor-host/grant.mjs`：位移不足 10 mm 的改动被拒成“房间超出范围”，理由不对；多楼层、限值不明、量不出、比较不全四条退路，以及奇怪的 `choose`、`tries` 值没有测试；`imports` 只读一次没有测试；候选稿的读取函数抛错时，次数已计而函数抛出，改成返回 `unknown`；“返回的错误是副本”那条断言去掉保护也不会红。

<a id="rm9-333"></a>
### RM9.333 · 拆除屋面与净跨要求的评审余项（RM9.307 的 #1982，AF51） — `todo` · 0.5 日 · sonnet · 依赖 #1982、AF51 的 PR

一、只有一片拆除屋面时，净高答 `no-lining` 而不说原因，净高图层既不画线也不提示：与“拆除的屋面怎么画”一起定。二、`roof overhang … wall <id> status demolish` 所指的墙也标了拆除时，报 `E_ROOF_WALL`，旧墙旧檐因此写不到一起（早已如此）。三、补一条拆除的 `edges` 屋面的测试。四、画到墙内侧的房间，净跨一概不答（理由已写明）：要不要接受，另定。五、绕过 `intentFromJson` 直接传 `{ min: NaN, max: 5000 }` 时，误报“超出 1550 mm”。六、净跨的阶段测试没有断言 `held_back`、`at_stage` 与 `clean`。七、净跨的步数超限没有测试。八、`tools/editor-host/shared-wall.mjs` 与它的 README、测试还写着“净跨要求：未检查”：改用 `clearSpanMm`。

<a id="rm9-334"></a>
### RM9.334 · 3D 与屋顶平面图认天窗的 `status demolish`（RM9.307 第二部分的评审余项） — `todo` · 0.5 日 · opus · 依赖 RM9.307

屋面保留、只拆一扇 `roof window` 时，3D 与屋顶平面图仍把它画成正常的天窗（`packages/archlang-3d/src/scene3d/build.ts` 不读天窗的 `status`；在 RM9.307 之前就是这样）。做法与拆除的屋面一致：不画，账本与图上各说一次。先定一点：拆掉天窗后屋面板是封上还是留洞；写了替换的新天窗时，以新的为准。没有写 `status` 的图逐字节不变。

<a id="rm9-335"></a>
### RM9.335 · 自动编号变化的评审余项（AF14 的 #1995） — `todo` · 0.5 日 · opus · 依赖 #1995

一、插件元素的值带循环引用、又在上层时，`impact()` 抛 `RangeError`（`src/id-deltas.ts` 的 `reserveValue` 不查循环，最低层在 AF14 之前就这样）：改成有界的拒答。二、重读组件调用时，参数名每个只扣一步，却比较整串：按长度扣。三、以下几种是宁可多报的“未定”，要收窄先证明不会漏：组件里只有普通语句的 `place` 被移动；不同作用域里同名的 `let`；同一文件换一个整份导入的别名。收窄不得让任何一例反例（`test/tables/id-deltas.ts` 的 `disputes`、`imported`）变成不提示。

<a id="rm9-336"></a>
### RM9.336 · 净高提示与扩展起点的评审余项（RM9.200 的 #1993，AF80 的 #1997） — `todo` · 0.5 日 · sonnet · 依赖 #1993、#1997

一、`W_HEADROOM_NOT_DRAWN` 的说明里“That room can lie entirely within one height band”紧跟在露天房间后面，容易读错：改成“A measured room counts even when it lies entirely within one height band”，再重新生成。二、前面的房间用完本层的计步预算时，没有衬面的房间不再提示，文档没说：写明，或改成提示“没量完”。三、露天的判断只看标签，“Winter garden”会被当成露天而不提示。四、扩展起点页面上的改图步骤没有测试钉住；打包测试最坏约 55 秒，离 60 秒上限很近：拆开，不抬上限。五、`window.mjs` 有一个没用到的 `statement` 参数。六、`test/mutants-sampler.test.ts` 的“a runner failure midway …”在 Windows 分片上超时过一次（列车 #1998，5.28 秒，上限 5 秒）：临时 git 仓库里的步骤太多，减步骤或共用仓库，不抬上限。

<a id="rm9-337"></a>
### RM9.337 · 锁定的墙挪动 10 mm 以内也要报 — `done`（#2002） · 0.5 日 · opus · 依赖无

`impact --lock` 把挪动不超过 10 mm 的锁定墙说成没变：`diffPlans` 的容差让这面墙没有一行变化，`src/lock.ts` 只读变化行。实测墙跟着参数移 5 mm 和 10 mm 时 `lock.ok` 为真，11 mm 才报。改成锁定的墙另比端点、厚度与弧，不相等就报 `E_LOCKED_ELEMENT_CHANGED`，信息写实际位移。`changed`、`held` 与 `diff` 的容差不动，没有锁的报告逐字节不变。`src/lock.ts` 文件头说容差以下的挪动也会报，对墙不成立，一并改对。CLI、库和两种 MCP 各验一次。AF13 的 C 步等它。

<a id="rm9-338"></a>
### RM9.338 · 两处表达式没进依赖清单 — `todo` · 0.5 日 · opus · 依赖 无

`src/cursor.ts` 的 `statementExprs` 漏了房间多边形圆弧的 `radius` 和屋面 `edges` 子句的 `slope`、`flat`，所以 `describe --facts depends` 与 `impact` 的依赖行都看不见读这两处的参数（AF13 第二步评审时发现，那边已改成漏一处就拒绝）。补进表里，并加一条守卫：每种语句里存成表达式的字段都要在表中，新字段漏了就红。依赖清单会多出这些行，先列出变动的钉值再问。

<a id="rm9-339"></a>
### RM9.339 · 室内与露台交界处有没有围护 — `todo` · 0.5 日 · opus · 依赖 无

[RM-D363](rulings.md#rm-d363)：退进屋檐线、四周无墙的露台不按距离报。改查室内房间与露台相邻的边上有没有墙、门或窗；没有就提示一次，指出那条边。先用实例图量一遍误报，再定是否进 lint。

<a id="rm9-340"></a>
### RM9.340 · 工业提升门的设计稿（#1980） — `todo` · 0.5 日 · opus · 依赖 无

[RM-D367](rulings.md#rm-d367)：写设计稿并贴到 #1980，定这几件事：子句的词和三个取值，`high <mm>` 从哪量起；每个取值的投影深度，碰到对面墙怎么办；`describe()` 报什么，含门上方有屋面、门头高过檐口的山墙门；净空只报事实还是另有可设的提示（先只报事实）；3D 里开启的门板停在哪。不写子句的门逐字节不变。定稿后欢迎报告人提 PR。

<a id="rm9-341"></a>
### RM9.341 · 按房间改宽度的评审余项（AF13 第一、二步） — `todo` · 0.5 日 · opus · 依赖 #2004 及第二步

一、两次 `place cell() as a` 生成重复的 `a.r` 时报 `room-id`，不重复时报 `not-root`：理由不一致。二、`unsupported-field` 在定位前拒绝，不带侧别和诊断。三、编辑内的编译在编辑的计步表下画图，接近上限时可能误报 `step-limit`（未找到实例）。四、缺的表行：`while`、`if … else`、`3000x 4000`、英制后缀、调用方已开计步表。五、挪动不超过 10 mm 的墙标成 `reported:true` 而 `impact` 没有行：RM9.337 已由 #2002 合入，现在可以在第三步复查。六、诊断条数封顶时报 `ambiguous-parameter`，原因说错。七、同名的词（关键字 `width`、墙 id、组件名、`place … as p`）一律按“未知读取”拒绝：方向安全，但理由应点出那个词。

<a id="rm9-342"></a>
### RM9.342 · 扩展作者工具的评审余项（AF39、AF82、AF85、AF86） — `todo` · 0.5 日 · sonnet · 依赖 各自的 PR

AF39：SVG 行只看有没有同点的多边形，不看是不是这个元素画的；锁的过滤没有测试；`reads` 只比一个名字；一次拒绝报两个错误、替换内置种类后的“省略插件”、`survey_marker` 的十字都会误报失败；`installation()` 抛错时 JSON 少 `resolved`。AF82：只查包根导入的守卫没覆盖 `strict/**/*.mts`；README 在别的项目里 `npm install` 会装到上层。AF85：删旧图也失败时旧图仍在；包根守卫没覆盖 `preview.mjs`；锁与跨进程路径没有测试；FAT 的 2 秒时间戳会漏同长度的保存；被杀的运行留下 `.tmp`。AF86：测试只覆盖缺 `tsc` 一种故障；未在 Node 18 的分片上跑过；只演练了缺 `bin` 键，没演练缺可执行文件。

AF85 第二轮：替换失败后的删除在锁外进行（Windows 的 EPERM/EBUSY），可能删掉另一次运行的卡片，再跑一次即可恢复；锁也可能由 `rmdir` 失败的运行留下，不只是被杀的运行，README 要改说法；新测试要到列车才第一次在 Windows 上跑，发布步骤的锁错误没有测试。AF86 补充：链接、宿主重复、命令行与卸载几项检查都没有会失败的测试；本地没在 vitest 下跑过，Windows 与 Node 18 分片要到列车才第一次跑（`import.meta.resolve` 要 Node 18.19+），`spawnSync` 在 60 秒上限内同步跑 `npm install`；缺可执行文件时报的是原始的 ENOENT。`tools/extend-without-fork/README.md` 两句已过时，已随本卡的记录提交改正：开头说只有 `author_check.mjs` 导入同目录文件，而 `preview.mjs` 也导入 `./survey_marker.mjs`；“The three commands that take a plan file”现在是四个。

<a id="rm9-343"></a>
### RM9.343 · 本地门禁用的 vitest 与锁文件不符 — `todo` · 0.5 日 · sonnet · 依赖 无

各工作树的 `node_modules` 都链到主检出，那里从 12-10 起是 vitest 2.1.9，而锁文件自 12-18 起是 3.2.7；主检出按规定不装。本地 `check:quick` 因此用旧版跑，`test/digest-preview.test.ts` 这类依赖新版比较语义的测试在本地红、在 CI 绿（AF85 的门禁撞上）。可选：新建工作树时自带安装、或在空闲时由所有者更新主检出；先量安装耗时与磁盘。CI 仍是唯一合并证据。

<a id="rm9-344"></a>
### RM9.344 · RM9.305 屋脊线的收尾 — `todo` · 0.5 日 · opus · 依赖 无

分支 `fix/rm9-305-attic-ridge-residue`（头 `05c052eaf`，未合）做了 RM9.305 的屋脊避让文字、止于墙内皮；第二轮（最后一轮）评审判“改后合并”，评审轮数已满，停在这里。两处比主干退步，必须改：一、沿屋脊只走一段的隔墙会删掉那一段屋脊（`headroom.ts` 555、570–571 行）。`GABLE_ATTIC` 加房间 attic (0,1552) 4500x1948、loft (0,3500) 4500x1948、store (4500,1552) 4500x3896 与 `wall id=sp partition thickness 100 { (0,3500) (4500,3500) }`：带 -50..4550 只在端头 4550 处相交，首末都是 4550，起点探针 2275 在带内，于是起点取 4550，屋脊只剩 4550..8800，左半没了；主干画全。只在与屋脊横交的交点处截断，从平行墙面进入的带一律不截。二、一道开口 U 形外墙 `wall id=shell exterior thickness 400 { (0,0) (0,5000) (8000,5000) (8000,0) }` 上盖 `roof polygon (-600,-600) … ridge x`：`wallBand` 只返回一个环（`band.ts` 613 行），交点为 -200、200、7800、8200，内起点 8200 大于内终点 -200，于是挑出的多边形屋脊 -600..8600 不截。同一条带内取第二个交点为起点、倒数第二个为终点。余项：接近图纸预算时，多出的屋脊段可能让主干能编译的图被拒（归所有者；退回 `pieces=[ridge]` 可保持能编译），文件头 46–47 行没写这一点；屋脊搜索先用掉标注额度，再轮到等高线标注；主干字节一致的文件头第 11–14 行被改写，而不是保留。重取仍按 [RM-D362](rulings.md#rm-d362)：实测的 44 行，加上同一原因移动的同类图层行（另行列出），每行写理由和旧值；别的行一动就停下来问所有者。

<a id="rm9-345"></a>
### RM9.345 · 符号圆弧、3D 山墙与整层净高提示的评审余项（RM9.325 的 #2011，RM9.331 的 #2013，RM9.200 的 #2012） — `todo` · 0.5–1 日 · opus · 依赖 无

RM9.325 第一项：一、`bandSagitta` 上限里 |cx| 那一半只在草稿的 `validate.mts` 里查过，没有提交的旋转例：在 x 上限附近加 `crib … rotate 90`。二、`bandSagitta` 的前提（水平、弦居中、顶点在 h/2 以内）没写明，`glyph-lib.test.ts` 没有直接的单元测试。三、画法取决于离范围边缘的位置（|cx| 项）：阈值上镜像的一对可能画得不同，DXF 会多出第二个块；DXF 按块内坐标，用不着位置项。四、退回直线是一跳，不像 `ovalPath` 那样连续收口。五、圆心在占地之外的其他符号圆弧（自行车）在平面导出里也可能超出范围。RM9.331 第一项（只在 `packages/archlang-3d`）：六、`byRoom` 让有遮罩楼层上其后的每道墙都改用网格单元，墙顶取网格最低的顶（封顶并吸附），而不是屋面底面；没有一张图在有遮罩的阁楼上面还有楼层（62 个示例都没有遮罩楼层）。七、跨两间房的窗整扇被截短，全高山墙上留下一个空洞（台账有报）。八、混合墙每个 earcut 三角形一个实体：有弧墙的遮罩楼层送进 `MAX_VIEW_LOOKS` 的量更大。九、空的过梁登记（`[[]]`）会跳过拆分退路（`solids.ts:273` 的 `??`）。RM9.200 的 #2012：十、楼板下的底层，若唯一的屋面平面是一片不相干的门廊屋面，这一层每间没有衬面的房间（现在连每间圆形房间）都被提示去声明屋面：问所有者，一片够不着任何房间的平面算不算。

第 23 趟列车（#2017）合并读出的两处旧注释：`test/lint-furniture-on-void.test.ts` 第 249 行的注释漏了 `roof-conflict`；`src/lint/rules/index.ts` 里 `stairUnderRoof` 上方仍写“Appended LAST”，后面已有 `roofConflict`、`stairNoTransfer`，给这两条各加一行注释。

<a id="rm9-346"></a>
### RM9.346 · 多楼层合并预览图可选参数（出自竞品调研第 8 轮；PlanDL 对比评测） — `todo` · 1 日 · opus · 依赖无

**归档说明（2026-12-21）：** 以下 RM9.346–RM9.351 经所有者于 2026-12-21 裁定采纳（未改动 `v3.md` §3 排期）。起草时暂用 RM9.338–RM9.343，后避让 `origin/main` `baad873e8`（RM9.338–RM9.343）与开放 PR `#2018`（RM9.344–RM9.345）定号为 RM9.346–RM9.351；编号对照与 `origin/main` `62f4eb5f1` 源码复核见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)。

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** PlanDL 2026-12-18《PlanDL or ArchLang》实测指出，ArchLang 对多楼层计划固定按层输出单张图（`<stem>.L<level>.<ext>`），导致代理在完成两层住宅后被迫自行安装第三方库拼图；PlanDL 则由单条 `plandl png` 直接把两层绘在同一张图上。

**目标：** 在 CLI 渲染/预览路径（`src/cli/commands-render.ts` / `preview`）新增 opt-in 参数（例如 `--combine-levels` 或 `--all-levels-sheet`，具体旗标按 `new-cli-flag` 规范定），单条命令将多楼层方案的各层平面并排或按网格拼成一张预览 SVG/PNG（带楼层标题与比例一致），供代理与用户一次看全上下层关系。

**反例与边界：** 默认单层施工图输出必须逐字节保持不变，绝不默认把所有楼层强行拼成一张图纸（会破坏单层施工图习惯与既有金标）；不进 `compile()` 纯核心，也不影响 `describe()`/`lint()`。

**最小验证：** 对 10×10 m 两层住宅样例执行单条 CLI 命令，验证输出为单张包含 L0 与 L1 的 SVG/PNG，代理无需安装任何外部拼图库；不传该参数时多楼层输出与现有文件逐字节一致。

**停止条件：** 若合并预览被迫引入完整多页排版引擎，或导致单层图面文字/尺寸标注可读性下降，则停止并退回简单等比拼接。

<a id="rm9-347"></a>
### RM9.347 · 床头靠窗检查（出自竞品调研第 8 轮；PlanDL 对比评测） — `todo` · 0.5–1 日 · opus · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** 《PlanDL or ArchLang》评测任务明确要求“No bed has its head against a window”；PlanDL 事后新增了 `BED_HEAD_AT_WINDOW` 检查。核查 ArchLang 主线：`W_FURNITURE_OVER_WINDOW`（`src/error-catalog/furniture-checks.ts`）仅检查 `tall` 类家具或 `sill 0` 落地窗，普通床（`bed`/`double_bed`）贴靠默认 `sill 900` 窗台时完全不告警。

**目标：** 在家具检查中补齐床头靠窗告警（例如 `W_BED_HEAD_AT_WINDOW`，或扩展窗前家具规则并单列明确诊断码与修复提示），利用床符号已知的床头边（`head`）与窗洞投影几何直接判定（不取包围盒），在床头紧贴含窗外墙且与窗洞横向重叠时发出警告。

**反例与边界：** 窗台高度不低于高窗阈值（如 `sill >= 1500`，床头上方高窗）或床仅侧边靠窗而非床头靠窗时不得误报；不把该规则升级为硬错误，保持顾问/警告层；不突破 `spec.llm.md` 字节上限。

**最小验证：** 新增最小正反夹具（床头正对 `sill 900` 窗触发警告；床头对实墙、床侧靠窗、床头对 `sill 1600` 高窗均不触发），并对现有全部示例跑一遍确认无意外误报。

**停止条件：** 若该规则在现有合法住宅示例上触发误报且无法用窗台高度/床头朝向干净区分，或需要改动既有家具语法，则停止并收窄判定条件。

<a id="rm9-348"></a>
### RM9.348 · 代理终稿收尾引导 `score --taste` 与角房双面采光评估（出自竞品调研第 8 轮；PlanDL 对比评测） — `todo` · 0.5 日 · sonnet · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** 《PlanDL or ArchLang》实测中，ArchLang 主线已具备 `score --taste`（含 R20 卫浴叠放 `A_WET_UNSTACKED` 与 R7 采光比），但代理全程未调用该命令，导致未叠放卫浴（0/1）与单面采光问题在终稿中未被发现。

**目标：** （1）在不违反 `PS7.5`（D20，taste 移出写作主循环）与 `spec.llm.md` 字节上限的前提下，于 `context --for rules,start` 的终稿交付自检步骤及 `skills/archlang/SKILL.md` 中明确写出一行按需收尾建议（在 `lint` 清零后、最终交付前对多楼层或住宅方案跑一次 `archlang score --taste`）；（2）评估是否在 `src/taste/criteria.ts` 增加角房卧室双面采光（拥有两面外墙却仅开一面窗）的顾问项。

**反例与边界：** 绝不把 `score --taste` 塞回 `compile()` 或默认 `lint()` 主循环（避免拖慢修错循环或破坏已有 digest 稳定性）；若改写任何既有 taste 提示文案会大面积移动 digest 行，必须先评估收益再动。

**最小验证：** 核查 `context --for rules,start` 输出与 `llm-spec-drift` 全绿；用 10×10 m 两层样例验证 `score --taste` 能直接报告卫浴未叠放（R20）并给出可操作提示。

**停止条件：** 若引入新味觉项导致 `spec.llm.md` 超限或破坏既有 taste-digest 基准且无明显收益，则仅保留收尾步骤引导并停止扩展规则。

<a id="rm9-349"></a>
### RM9.349 · DXF 真标注与中性面积口径图签的显式回读断言（出自竞品调研第 8 轮；`floorplan-cad` 对标） — `todo` · 0.5–1 日 · sonnet · 依赖 RM9.47

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §2）：** `floorplan-cad` v0.3.6 实测输出带 12 个真 `DIMENSION` 与清晰净面积图签的 AC1032 DXF。核查 ArchLang `src/export/dxf.ts` 确认主线已输出真 `DIMENSION`（`AcDbDimension`）、`$INSUNITS=4`、`HATCH`、`A-AREA` 闭环与 `AREA_BASIS_NOTE`（格式 `AC1015`），但 `e2e/dxf_readback.py` 尚未把真 `DIMENSION` 实体数量、`$INSUNITS` 有效值与图签面积口径一致性写成显式断言。

**目标。** 在 `scripts/check-dxf.ts` 与 `e2e/dxf_readback.py` 用独立预期逐层比对模型空间 `DIMENSION` 的种类、位置、测量和重数，包含应为零的样本。核 `$INSUNITS=4`（mm）及 AC1015 与 AC1027+ 兼容边界。开 `roomAreas` 时将闭合 `A-AREA` 逐房按单位还原，与 `describe().rooms[].area_m2` 同口径相对误差 < 0.1%（正面积直边基准）。面积说明核文字、单位和口径，数字标签另按显示精度核。见[对账基准](design/tsdraft.md#area-probe)。

**反例与边界：** 不盲目把默认 DXF 版本从 `AC1015` 抬到 `AC1032`（避免破坏旧版 CAD/LibreCAD 兼容）；绝不照搬 `floorplan-cad` 在图签里硬编码地区 FSI/覆盖率法规公式，图签只写中性几何事实；不改默认 `toDxf(scene)` 字节。

**最小验证。** 12×8 m 两房、曲线、零标注与现有示例。逐个注入少一条、多一条、等数错层、错单位、缺环、面积偏差和过期图注。针对短边、镜像与弧端检查写出精度下的退化，无法量回的对象记未核查。独立预期不得由写出器自身生成。`check:dxf` 证据由 CI 提供，本地沿用仓库门禁。

**停止条件：** 若抬高 DXF 版本会破坏 AutoCAD/QCAD/LibreCAD 既有版面或需要硬编码地区法规公式，则保持 `AC1015` 仅保留回读断言与中性图签校验。

<a id="rm9-350"></a>
### RM9.350 · IFC4 最小交付 Spike 与边界评估（出自竞品调研第 8 轮；`floorplan-cad` 对标） — `parked`（遵循“等待触发”表：三个外部用户先要或 Show HN 评论要，且 RM7.2 先于它） · 2–3 日 · opus · 依赖 RM7.2

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §2）：** `floorplan-cad` v0.3.6 实测证明开源 MCP 工具可直接输出 `IFC4 DesignTransferView`（`IFCWALL`、`IFCPROPERTYSET`、`IFCEXTRUDEDAREASOLID`），抬高了开源 CAD/BIM 交付底线；而 ArchLang 当前核心与 `packages/archlang-3d` 均无 IFC 导出能力。

**目标：** 当触发条件满足后，在下游包（`packages/archlang-3d` 或独立导出包）完成 IFC4 最小 Spike：以 `describe()` / 3D 几何 IR 为输入，导出包含单/双层墙体（`IFCWALL`）、楼板（`IFCSLAB`）、门窗洞口（`IFCOPENINGELEMENT`/`IFCDOOR`/`IFCWINDOW`）与房间空间（`IFCSPACE`）的合法 `IFC4` STEP 文件，并用独立校验器（`IfcOpenShell`）读回验证。

**反例与边界：** IFC 导出绝不进入零依赖纯核心 `@chanmeng666/archlang`，也不改动 `compile()` 纯函数边界；在触发条件满足前保持 `parked`，不抢占 `v3.md` 主线排期。

**最小验证：** 对 12×8 m 两房样例导出 `.ifc`，由 `IfcOpenShell` 无报错加载，断言 `IFCWALL`、`IFCDOOR`、`IFCSPACE` 数量与 `describe()` 100% 匹配，且外轮廓尺寸误差 < 1 mm。

**停止条件：** 若零/轻依赖 STEP 写出无法通过 `IfcOpenShell` 严格校验，或外部需求仍集中在 DXF/SVG/GLB，则保持 `parked` 或转向社区下游包模式。

<a id="rm9-351"></a>
### RM9.351 · 非法几何硬拦截与跨格式改图一致性回归探针（出自竞品调研第 8 轮） — `todo` · 0.5–1 日 · sonnet · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §3）：** 第 8 轮实测暴露三类高频竞品失效模式：（1）PlanDL 1.0 JSON 静默接受负坐标（P3）；（2）DrawFloor 与 OpenPlan3D 将超长门宽或越界坐标静默夹值/放行（P2/P3）；（3）OpenPlan3D 在 5.0 m 单墙改图后，DXF 面积更新为 40/56 m²，但导出 JSON 仍残留旧缓存 36/60 m²。

**目标。** 覆盖 P2 超大洞口和 P3 真正越过模型范围的坐标。要求有适用的错误或警告及可定位的 Diagnostic，无静默夹值、无未捕获异常。合法负坐标必须能过。改隔墙后按稿、层、房间身份比较[两种面积](design/tsdraft.md#area-probe)。轮廓数值互差 < 0.01 m²，净面积文字按现有显示精度比较，轮廓回退须有口径依据。

**反例与边界：** 仅在编译与导出层保证严格校验；未来交互式前端（如 ArchCanvas）在拖拽光标预览阶段可做 UI 视觉限位，但提交到底层编译器的源码与数据绝不静默改写用户数值。

**最小验证。** 对 T1 → T2 → T1 分别核对 describe、Plan JSON、SVG 和 DXF。单独替换旧 JSON、旧标注、旧环及相互调换房间，均能查出并定位。覆盖 P2/P3 诊断码和合法反例。保持既有金标。

**停止条件：** 若严格校验误伤任何几何无缺陷的合法既有示例，则停止并收窄校验边界，不放宽“禁止静默夹值”原则。

<a id="rm9-352"></a>
### RM9.352 · 短链与地址栏刷新都保留所选楼层（延伸并修订 RM9.213） — `todo` · 1 日 · sonnet · 依赖 RM9.213

**背景与来源：** RM9.213（#1757，train #1766）让“Copy full link”复制的完整 `#z=` 链接带上 `&level=N`，在新标签页打开时停在所选楼层；但它有意在打开后把 `level=` 从地址栏去掉，并写明“普通地址不保证恢复”，所以刷新地址栏会回到最低层（`playground/src/main.ts` 首次加载时调用 `withLinkLevel(location.href, null)`；`playground/e2e/levels.spec.ts` 的用例名写着 “without pinning a reload”）。短链 `/s/<id>` 只按方案源码寻址（ADR 0034），`playground/src/actions.ts` 生成短链时不带楼层，`playground/worker/share-core.ts` 让它落地到 `/#z=<payload>`，也不带楼层。外部用户在 X 上反馈：在 Riverside House 选中 First floor 后，刷新会回到 Ground floor，并建议把所选楼层留在 URL 里，这样重新打开审阅时仍停在刚才看的那一层。所有者于 2026-12-21 决定延伸这一能力。

**目标：** （1）地址栏刷新：多层图中切换楼层后，地址栏保留当前所选楼层（沿用 RM9.213 的 `level=` 写法），刷新后仍停在该层；修订 RM9.213 “打开后去掉 `level=`、刷新不钉住楼层”的做法。（2）短链：从多层图复制短链时带上当前所选楼层，`/s/<id>` 落地时把它带到 `/#z=<payload>&level=N`。同步更新分享菜单里“完整链接会打开哪一层”的说明，以及 RM9.213 留下的“A plain URL may reset the storey”提示。

**反例与边界：** 已有的完整链接和已发出的短链打开结果不变；单层图的链接逐字不变；3D 的 All 视图沿用 RM9.213 的语义；指定楼层不存在时仍退到有效页并如实提示。不自动往地址栏写源码，不用全局存储把旧楼层带给另一份图（替换文档时仍回到最低层）；短链 id 仍只由方案源码决定，同一方案的不同楼层不产生不同 id，也不改服务器存储格式，除非实现时证明别无他法。不进 `compile()` 纯核心，不改 `describe()`/`lint()`。

**最小验证：** 以 Riverside House 为例，选 L2 后刷新地址栏仍显示 L2 与 Reading room；从 L2 复制短链并打开，停在 L2；从 L1 或不选层复制的短链与今天一致；旧短链、单层链接、缺层链接、3D All 各一例回归。更新 `levels.spec.ts` 中钉住“刷新不保留楼层”的断言，并新增短链用例；不改编译器金标。

**停止条件：** 若保留地址栏楼层必须把源码写进原本没有源码的地址，或短链带楼层必须改变内容寻址 id 或已存短链的落地结果，则停止并回报所有者，不绕过 RM9.213 的这两条边界。

<a id="rm9-353"></a>
### RM9.353 · 3D 面的 UX 与动效统一（Inspect、Present、Walk） — `done` · 2–2.5 日 · opus · 依赖无

Playground 前端（3D 子模块）。依 [RM-D371](rulings.md#rm-d371)–[RM-D374](rulings.md#rm-d374)。接 #1041 已统一的 2D 动效令牌，覆盖 12-18–20 落地的 3D 面。与 [RM9.240](cards.md#rm9-240)、[RM9.238](cards.md#rm9-238)、[RM9.227](cards.md#rm9-227) 同区，串行；不重复已开卡的项。本卡是本轮 Priority 1 / 第一张独立 PR。

**(1) Inspect 与 Present 的呈现与用词。** 打开 Inspect 时去掉画布突然被挤窄的跳变（改成叠层或预留宽度，避免整栏重排硬切）；Present 在 `Look / Views / Export` 之间切换时面板高度稳定；3D 工具栏的「Reset」（复位相机）与 Inspect 头上的「Reset」分清文案与职责；关闭按钮的语义与文案两边一致；Section 轴标（现为 `X / Height / Z`）改成非技术访客也读得懂的说法。

**(2) 把 3D 面接入统一动效令牌（`playground/src/styles/tokens.css`）。** Present、Inspect、Walk 的选项/地图/钉住（现有约 4.2 s 隐藏）去掉 `panel.hidden` 硬切，改用 `@starting-style` + `opacity`/`translate`，时长与曲线用 `--dur-base` / `--dur-base-out` / `--dur-fast-out` 与 `--ease-out` / `--ease-in`，并尊重 `prefers-reduced-motion: reduce`。Present 与 Inspect 里 `replaceChildren()` 换页要平滑。`present.css`、`inspect.css`、`walk-map.css`、`walk3d.css` 的悬停/按下补上 `--dur-press`，按钮圆角统一（现状混用 4px / 3px / 2px）。`stage3d.ts` 的 420 ms / 320 ms、`walk3d.css` 的 180 ms / 110 ms、`preview3d.ts` 的 400 ms 计时与共享节奏对齐，并保留现有 `reducedMotion()` 路径。

**(3) Walk 底栏与入口。** 底栏那一行密密的快捷键说明改成按情境逐步出现的提示；查看模式与编辑模式下进入 3D / Walk 的入口位置与文案对齐。

**边界：** 只动 Playground 的 3D/前端；不改 `compile()`、`describe()`、`lint()` 与语料金标；不抬启动体积（[RM-D373](rulings.md#rm-d373)）；不加暗色主题（[RM-D372](rulings.md#rm-d372)）。合并前按 [RM-D374](rulings.md#rm-d374) 做独立 UX/Motion 评审与真浏览器手测。

**完成：** #2023（`d295a439`）交付 Inspect/Present/Walk 的 UX 与动效统一；#2027（`322f71de`）把 3D HUD 圆角统一为 3px。已在 `playground.archlang.uk` 真浏览器核过。

<a id="rm9-354"></a>
### RM9.354 · 2D 演练场、静态示例与文档 live 小窗的 UX/动效收尾 — `done` · 2 日 · opus · 依赖 RM9.353

Playground 前端与文档站。依 [RM-D371](rulings.md#rm-d371)–[RM-D374](rulings.md#rm-d374)。本卡是本轮 Priority 2 / 第二张独立 PR；与 [RM9.236](cards.md#rm9-236)、[RM9.237](cards.md#rm9-237)、[RM9.238](cards.md#rm9-238)、[RM9.240](cards.md#rm9-240)、[RM9.227](cards.md#rm9-227) 交叉处只引用不重开，能并进本卡的 undo/错误条动效在本卡做完并在 [RM9.240](cards.md#rm9-240) 相应项旁注明。

**(1) Share 与 More 去杂。** Share：链接与导出格式分组；CLI 的 `npx … glTF validator` 说明收进信息展开，不占主菜单。More：高频编辑动作与约十条外链分开。顶栏仍不超过五个控件（`.claude/rules/sites.md`）。

**(2) 静态示例（`playground/scripts/gen-static.mjs`）。** 「Open in the editor」落到编辑模式（`&edit`）；去掉卡片 2px 上浮与阴影（`.2s` 字面量），悬停改成与文档 `/examples` 一样的描边色变化（`--dur-press`）；Source 编辑器约 0.5 s 空白与哈希导航后画布约 1 s 空白，用轻量加载/淡入消掉。

**(3) 编辑模式的错误与撤销。** `Ctrl+Z` 撤销后清掉错误抽屉里过期的行高亮；错误横幅/抽屉进出加平滑动效。能并进本卡的 undo 边角（[RM9.240](cards.md#rm9-240) 第 (1)–(3) 项）一并收掉并在原卡注明；墙语句 `data-span` 等要动核心的项仍留在 [RM9.240](cards.md#rm9-240)。

**(4) 文档 `/examples` 的 live 小窗。** 窄栏（约 325 px）里 `SOURCE / .ARCH` 徽章不再盖住滚上去的源码；出错时与演练场对齐：淡化上一份有效平面，并写清“正在显示上一份平面”。

**边界：** 不抬启动体积（[RM-D373](rulings.md#rm-d373)）；不加暗色主题（[RM-D372](rulings.md#rm-d372)）；网址契约与门数不变。合并前按 [RM-D374](rulings.md#rm-d374) 评审与真浏览器手测；动到 docs 时本地加跑 `npm run docs:build`。

**完成：** #2025（`84f061db`）交付 Share/More、静态示例、错误/撤销与 ArchLive；#2027（`322f71de`）给无图的 `BuiltWith` 卡片加 drafting-grid 预览。已在 `playground.archlang.uk` 与 `archlang.uk` 真浏览器核过。

<a id="rm9-355"></a>
### RM9.355 · 阁楼楼梯检查的四处提示（#1878 余项，SunboX） — `todo` · 1 日 · opus · 依赖 无

报告者在 #1878（2026-12-19、12-20 两条评论）与 #1908 里提出，本卡四项都在 `daff9557e` 上用 #1878 的方案复现过。一、阁楼自己那层写了无坡面的 `roof polygon`（只为檐线）时，楼梯不再与下层屋面比较：`W_STAIR_PAST_ROOF`、`W_STAIR_HEADROOM_LOW` 都不报，`describe --facts stairs` 没有 `under_roof`，覆盖仍说 `stairs` 族 `ran`。复现：#1878 的方案在 level 3 加 `roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600)`，原方案报两条，加后零条。`headroom` 已给出理由 `roof-outline`（RM9.300，#1908）：楼梯事实与覆盖也要给同一理由，而不是静默。二、整层都低于限值的阁楼（屋脊离地板不足 `stairHeadroomMm`），`W_STAIR_HEADROOM_LOW` 的修法仍叫人把楼梯挪到屋面更高处，而这样的位置不存在：这种情形要换一句话。三、`W_STAIR_PAST_ROOF` 只印线的位置，不印越过多少（#1878 的楼梯 `c` 越过 407.61 mm，输出与 `under_roof` 里都没有）：消息或事实给出这个距离。四、`stairHeadroomMm` 只能经库调用设（`lint(source, { ruleset: { stairHeadroomMm: null } })`），`archlang lint` 没有对应参数，而警告的说明叫人去设它：要么给 CLI 一条路，要么说明里写清只有库能设。每项改动前读 [RM9.329](#rm9-329)，避免与它的文字改动打架。

<a id="rm9-356"></a>
### RM9.356 · 二维 Checks 与主图读取同一套组件库 — `todo` · P1 · 0.5 日 · 依赖无

**复现（[RM-D375](rulings.md#rm-d375)）。** 演练场打开 `examples/showcase/kit-of-parts.arch`。主图编译等候内置库，`playground/src/checks-panel.ts` 调用 `reviewSheetAndWarnings` 只传楼层，三个导入均会报 `E_IMPORT_NOT_FOUND`。视图模式与编辑模式各做一次先失败再通过的验证。复用 `lib-world.ts` 与当前渲染的库和楼层，参照 `inspect-checks.ts`。比对同一份默认检查，排除 3D 专属提示和自选 lint 配置。

**验收。** 原例画得出、检查完成且无警告。仅删 `r_bed2.top` 的窗，须圈中次卧并列出 `W_BEDROOM_NO_WINDOW`，还原即消失。故意把浴室库改成不存在的路径，保留真实导入错误，不能显示为已查无问题。无导入的 `studio.arch` 前后结果相同。换图、切层、加载失败再重试时不能把上一稿或上一套依赖的结果当作当前结果；同一源码重试也要能恢复。检查状态不改变下载内容，不扩大导入来源，不为无导入的首屏预载组件库。导入对象点击后的源码偏移仍归 [RM9.240](#rm9-240) 第 (9) 项。

**[十二项对照](design/tsdraft.md)补充验收。** 同一段文字换库内容、编辑期间迟到的旧库、编译失败、换层分别验证。主图与检查结果须同源、同依赖快照和同层，未齐时不展示旧成功，不复用旧定位。

<a id="rm9-357"></a>
### RM9.357 · 选中 Checks 条目后看得见相关部位 — `todo` · P1 · 1 日 · 依赖 [RM9.356](cards.md#rm9-356)

**先证实缺口（[RM-D375](rulings.md#rm-d375)）。** 用 “Flat with one thing to fix” 将卧室移出视口或移到面板下，再用指针和键盘选缺窗项，量检查环在可见区域内的范围。若以下场景均已通过，补回归证据即可。复用现有检查环、`pan-zoom.ts` 的矩形取景和变换，扣除实际遮挡的工具栏、浮窗和旋钮。只在明确选中且目标被遮挡或在屏外时移图，保留周边外墙。能平移解决就保持比例。

**验收。** 桌面、320 和 390 CSS px、默认与减少动效下，选后能看到目标环、编号和外墙，检查列表与标记编号一致，条目的可访问名称也能读出编号，键盘仍可继续选项，保留编辑模式原有跳转。多个确定目标一起取景；无环、重复实例无法分辨或属于别层时说明范围，不猜位置、不自动换层。目标已可见时视角不变。用户拖动或缩放时立即停止自动移图；取消选择或关闭时仅在同稿同层且未手调时还原原视角。切换示例、迟到结果、编译失败不触发旧定位。减少动效直接到位。复用 [RM9.240](#rm9-240) 的设备检查，画廊取景、墙语句与源码跳转仍归原卡。

**[十二项对照](design/tsdraft.md)补充验收。** 先给一条可行动问题及剩余数，可展开核对全量。用同稿、同层和同实例的源区间与局部范围连接检查项、取景与编辑跳转。测试镜像、缩放和同名副本。外部 DXF 的 Y 轴先转换再定位。无可证对应就解释缺哪项，不能回退成整图高亮。现有输出足够就不扩协议，不要求 RM9.368 或新 MCP 工具，RM9.358 仍暂停。

<a id="rm9-358"></a>
### RM9.358 · 在出口受阻的检查项中说明哪里被挡 — `parked` · P2 · 未估 · 依赖 [RM9.357](cards.md#rm9-357)、PS-F1 误判证据与可核对的规则几何

**触发（[RM-D375](rulings.md#rm-d375)）。** 复用 [PS-F1](#ps-f1) 的获准观察。能找到门、读到提示，仍指错阻挡物或混淆宽度与进深时，才在现有 Checks 上对照“圈与文字”和“再加几何示意”。定位失败归 RM9.357，字太小归 PS-F2。先查 `src/lint/rules/doors.ts` 是否能提供同次检查的门、障碍物、测量范围与规则参数。缺证据时只保留文字和可靠的环，记录缺项，禁止解析文案、按邻近猜物件或另算一遍规则。

**验收。** 复用 [RM2.2](#rm2-2) 的 `studio.arch` 移门反例。门左移 300 mm 后，轴线与净面积增量均为零，新增 `W_EXIT_APPROACH_BLOCKED`。核对门宽 1,000 mm、剩余宽度 850 mm、沙发距门内侧 700 mm 与默认要求的全宽进深 914 mm，避免把宽度与进深相减。回退后示意消失。文字独立可读，图示仅限屏幕，开关前后导出字节一致。比较指认正确率、误判与恢复；无改善、误判增加或样本不足则保留原方案。跨稿解释仍归 [RM9.49a](#rm9-49a)。

#### 3D 预览 · 可选展示（[RM-D376](rulings.md#rm-d376)、[RM-D377](rulings.md#rm-d377)）

共用[设计、实验依据与验收](design/3d-presentation.md)。只规划，所有卡都等所有者明确开工，依赖满足本身不开工。顺序只看 [v3 §3](v3.md#presentation-3d)。按[性能前提](design/3d-presentation.md#performance)逐步验收，缺低端电脑或手机实机证据不扩大范围。不恢复 RM-D370 所停各卡，不增加核心依赖，不动默认预览、标准导出与回放钉子。

<a id="rm9-359"></a>
### RM9.359 · 复核实际使用的 3D 版本与同机位对照 — `parked` · 未估 · opus · 依赖 所有者明确开工

分开记录宿主实际锁定的包、npm 成品、最新主线与部署证据。先在相同设备、网络和输入上量网站启动与首改、点击或直达 3D、首次可操控、首次拖动、切换展示和持续查看，冷、热路径分开。按[取样表](design/3d-presentation.md#matrix)保存输入、依赖、镜头、开关、读图错误及基准帧。先把缺件、遮挡和故障分流给 [RM9.225](cards.md#rm9-225)，只处理确认存在而难以读清的对象。核对现有 Present、剖切、光照、RM8.11–14、RM9.323、RM9.353 与待合 PR，列出仍可复现的差距。

**验收。** 两个已测户型能复查，补多层坡屋顶与弧墙或凹室。单独改变沙发朝向验证输入影响，保留原件。若问题只在旧包或输入，交还对应流程，停止加效果。禁止自动转向、改写示例、以版本号推断能力或顺手发包。

<a id="rm9-360"></a>
### RM9.360 · 让整户与房间看得清又保留边界 — `parked` · 未估 · opus · 依赖 RM9.359 的遮挡证据与 RM9.366 的轻量路径验证

在可选展示中先试取景，再试有封口的近侧低墙。沿用楼层、屋顶、剖切、洞口归属和构件键。给出镜头正反向、降墙前后、复位与拒绝降墙的对照。

**验收。** 凹室视点在可用空间内，多层不串层，开门与墙端不悬空，透明窗、选取和阴影一致。迎面整墙消失只作反例。房间指认没有改善或读者误判开口就回退。不得改墙高、净空、测量或导出。

<a id="rm9-361"></a>
### RM9.361 · 修复展示中的灰影分层与运动闪烁 — `parked` · 未估 · opus · 依赖 RM9.360 选定机位或保留原取景的结论

按[光照对照](design/3d-presentation.md#light)拆开日光阴影、环境遮蔽和接触暗部。锁定材质与相机，记录沙发靠背、钢琴、墙角、玻璃、细腿的静止局部和运动往返。先试现有路径的参数与深度处理。

**验收。** 近远景和透视、正交均无明显阶梯、漏光、脱地、双重压暗或残影。正交无可靠深度时保留跳过策略。关掉效果及不支持深度纹理时可用。不得借此引入指定依赖、改默认灯或作日照分析。

<a id="rm9-362"></a>
### RM9.362 · 在展示中逐项验证 PBR 和位图纹理 — `parked` · 未估 · opus · 依赖 RM9.361 后仍有表面辨认问题

先用现有材质槽与固定环境做同引擎着色对照，再分步试木地板、织物与硬表面。按[材质约定](design/3d-presentation.md#surface)交付来源清单、坐标与色彩处理、按需载入及逐级回退证据。

**验收。** 地面连续，旋转镜像和开门不滑纹，未知饰面不冒充作者指定。缺图、错误图、切换与销毁均无泄漏或串图。关闭增强不取图，不修改 GLB 或给核心补 UV，不搬入第三方资产。无法证明许可或收益就停在上一档。

<a id="rm9-363"></a>
### RM9.363 · 近景部件细节的几何一致性评审 — `parked` · 未估 · opus · 依赖 RM9.361 后独立存在的造型问题与暂缓范围复核

先对比同色同光的原件、低细节与高细节。仅评估沙发，再按证据看床品与柜门。按[几何契约](design/3d-presentation.md#shape)给出部件映射、极端尺寸、镜像、遮挡、精度与成本报告。

**验收。** 识别共享网格方案会移动的钉子、显示替身会产生的几何分歧，逐项列出是否需另案裁定。缺一一对应、远景无益或超过预算就保留原件。本卡不批准重画、改共享网格、增加替身、改 ADR 或重取基准。

<a id="rm9-364"></a>
### RM9.364 · 每轮验证读图、速度与回退 — `parked` · 未估 · opus · 依赖 RM9.359 的对照记录，逐步复用

从基线开始，每步按[性能取样表](design/3d-presentation.md#performance)和[验收矩阵](design/3d-presentation.md#acceptance)复测，覆盖低端集显电脑、入门 Android 和较旧的受支持 iPhone。按设备、入口、缓存状态分别交付原始配对记录、最慢样本、首个可操作画面、首次输入反馈、持续帧间隔、降级动作及恢复。先过事实与性能，再看偏好。

**验收。** 每步交付保留、降级或停止的理由，标明未测项，证据不够不扩大范围。禁用时默认输出、启动路径和请求无变化。不得加遥测、擅自联络用户、放宽预算或用试验数字替代 CI。

<a id="rm9-365"></a>
### RM9.365 · 复议独立的下游展示消费者 — `parked` · 未估 · opus · 依赖 RM9.364 的记录和独立需求触发

按[拆分条件](design/3d-presentation.md#split)比较包内按需加载、外部工具读取 GLB、只读下游模块。列出可用公有接口、缺失的部件信息、许可证、兼容与维护成本，给出反对拆分的证据。

**验收。** 有真实宿主反复使用或已复现的依赖、发布隔离需要，才提交架构选择给所有者。即使拆分仍由同一套几何供给。不得再写解析器、墙体拼接和第二套几何，不建新包、不发布。

<a id="rm9-366"></a>
### RM9.366 · 先让 3D 在低端电脑和手机上快速可用 — `parked` · 未估 · opus · 依赖 所有者明确开工及 RM9.359 的分段基线

**[RM-D377](rulings.md#rm-d377)。** 在画质实验前验证[轻量路径](design/3d-presentation.md#performance)。分开查启动依赖、包下载、场景与网格构建、上传、着色器首次编译、首个可操作画面与首次反馈。已有措施足够时只留验证结果。基础预览本身过慢时，先定位瓶颈并按原契约单项解决，暂停叠加效果。不能把等待转移到进入编辑、首次拖动或选中展示。

**验收。** 按 [RM-D377](rulings.md#rm-d377) 的六项目标，逐设备对照普通进入、直达 3D、首次打开和重开。在增强资源被阻断、带宽低、连续转动、触摸缩放、发热降速及中途换图时，仍可操作基础画面或立即回到可用平面。无效结果不覆盖新稿，弱设备不会在高低档之间反复跳动。不能把只有占位、播放动画或返回 2D 计为 3D 可用。不得修改默认回放钉子、预取增强包、以设备名称硬判能力或抬高上限。

## 专业制图与交付（[RM-D378](rulings.md#rm-d378)）

[十二项对照与公开复现步骤](design/tsdraft.md) · [唯一顺序](v3.md#drafting-delivery)。每卡先重现并记录当前基线，已解决就交回归证据。产品测试不得依赖外部仓库、私有数据或未锁定的读取器。沿用 §0 与当前仓库门禁。

<a id="rm9-367"></a>
### RM9.367 · 手写和自动的同一曲线标注只画一次 — `todo` · P0 · 1 日 · opus · 依赖无

在 `examples/library.arch`、`examples/hexagon-pavilion.arch` 和合成圆房间对照[四种开关](design/tsdraft.md#curve-probe)。查 `src/elements/dim.ts` 的 `synthCurveDims`、`src/scene-build.ts` 和 `src/ir/sheet.ts`。保留手写尺寸，只抑制同层、同实例、同目标与量法、同方向/端点、同偏移与文字的自动副本。统一图幅试排与绘图的判据，先计费，避免两两扫描。现有自动弧去重规则保留。不要按显示字符串或整个图的圆心和半径全局去重。

**验收。** 两种来源同开、仅自动、仅手写、都关的每种目标文字及对应 CAD 实体数从 2/1/1/0 变为 1/1/1/0。比对 SVG、PDF、DXF、图幅与语义读数。保留手写两条、同半径异圆、异层、镜像、另一弧段不同方向、定制文字及偏移。无法唯一匹配则保留并说明。禁改示例绕过，列出变化的图元与摘要，适用的金标授权另取。和第二条 `dims auto` 覆盖第一条的 AL7 分开。

<a id="rm9-368"></a>
### RM9.368 · 墙改短后复核仍指向旧外角的自由尺寸 — `todo` · P0 · 1.5 日 · opus · 依赖无，先限显式同层唯一 id

先做离线改前/改后对照，沿用 RM2.2 的配对原则。读 `src/elements/dim.ts`、`src/lint/rules/dims.ts`、实际墙带与端帽。区分数字与坐标矛盾、墙面投影失败和原关联丢失。只对修改前唯一可归属且修改后同一墙端已离开的手写尺寸给复核建议，指出源区间、层、实例、端点、原值、现值、差额与局部范围。没有证据时说明未判，禁止把最近线当成原对象。

**验收。** [短墙三稿](design/tsdraft.md#wall-probe) 依次无提示、仅右端 600 mm、修正后消失。无关线穿过旧点不能抹掉证据。合法中心线、轴网、预留空间、门洞、弧段、跨层同名、坐标相同的不同实例、交换两端均不可误吸附。无基稿、无唯一配对、超预算分别记录，不能报已通过。不自动改源，不新增默认 lint、跨稿协议或语法。若无法区分意图，停在人工复核示例。

<a id="rm9-369"></a>
### RM9.369 · 接收端列明 DXF 可编辑对象与损失 — `todo` · P0 · 1 日 · opus · 依赖 RM9.272、RM9.349

参照 RM9.218 的读回要求，尚无两层样例时用下列两房样例独立验证，先给集成方一份离线对账示例。用源稿摘要、依赖、层、导出选项和单位区分原件，逐类列应有、实得、缺失、未请求、未核查与重建方法。分别核对尺寸类型、门窗块、房间环、面积图注。用两种独立读取器交叉核对，分列可读、可改与文字可保真。跨进程先从原对象导出，或传源和依赖后重编。禁止仅据读取器能打开文件或零诊断断言可编辑。

**验收。** [四种传递](design/tsdraft.md#area-probe) 识别原件 18/2 与三种副本 0/0，区分展开仍有图注和另外两种没有。缺环、错层、错单位、尺寸退化成散线分别检出。不得把未请求环、纯图形、无房间或无标注算作丢失。若上游已修复则以故障副本验证，不锁死旧损失。只需文档与接收端脚本即可满足时停止，不改默认字节、Scene 可枚举性、CLI 或 MCP 契约。

<a id="rm9-370"></a>
### RM9.370 · 核对 CAD 半径和直径的原生类型与可编辑性 — `todo` · P1 · 1 日 · opus · 依赖 RM9.367、RM9.349

先按 [DXF 类型对照](design/tsdraft.md#curve-probe) 记录曲线出处、组码 70 的类型位、量值、文字覆盖、图块和子类。半径 8000、直径 16000 必须分别核对。将类型换回线性而文字不变，读回须识别语义差异。普通直线自定义文字含 R 或 φ 仍应是直线，禁止从字形猜类型。

**验收。** 在隔离样例中比较原输出与原生子类，检查镜像、旋转、非整值、单位、重生成和显式文字。按现有 CAD 流程列每个可用读取器的识别、编辑与重开结果，未测留空。只有具名接收方确有编辑需求且兼容性验证通过，才另评写出变更。不可宣称自动关联，不抬 DXF 版本，不在本卡改变默认导出。

<a id="rm9-371"></a>
### RM9.371 · 按实际纸面距离验证文字可读性 — `todo` · P1 · 1 日 · opus · 依赖无

先核 `src/sheet.ts`、`src/text-metrics.ts`、`src/lint/rules/annotations.ts` 和 AL2a/AL2c。固定 35 mm 模型空隙，核 1:20、1:50、1:100、1:200 分别为 1.75、0.70、0.35、0.175 mm。1:20 可作换算对照，不要求语言支持新比例。无实际纸张比例则标未测。分开记文字互压、文字压线、仅接近、遮罩和允许穿越，按实际字形与输出核查。

**验收。** 重放[带纸张的样例](design/tsdraft.md#paper-probe)，人工分类每一处候选，含密集尺寸、旋转、中文与替代字体。补同布局的明确干净和冲突对照。报告位置、纸上缺口、漏报和误报。大量合理穿越、字体或尺度不可确认时不推广。不得把外部阈值当通用规范、把 36 条候选记为缺陷或改变无纸默认图。

<a id="rm9-372"></a>
### RM9.372 · 一扇窗改宽后逐视图核对同一洞口 — `todo` · P1 · 1.5 日 · opus · 依赖 DS13、RM9.218 的接收端配对样例

外部组合现有平面、看得到该窗的立面及门窗表。先确认三者实际能提供的标识、尺寸和投影。复用 RM9.219 的隔离反例，不要求设备集成。源稿摘要、楼层、实例路径、对象及视图共同定位。平面坐标、立面投影、纸面位置分开记录。投影边界只从真实形状和可见区间求。

**验收。** 两扇原本等宽的窗，只改一扇 100 mm。逐视图独立量回目标、未动窗和表行，保留另一层同名对象。交换等宽对象、交旧表、漏一个洞口、镜像方向错分别失败。视图外、被挡、剖切和歧义单列，缺稳定事实就写最小缺口，不靠最近坐标猜配。核心不引入 3D，不扩张为工程验算。

<a id="rm9-373"></a>
### RM9.373 · 宿主验证三页目录与跨页跳转 — `todo` · P2 · 1 日 · opus · 依赖 RM9.372

在 RM9.372 的同一组三页上，由宿主给出目录、页签、可读图号和从平面到立面、门窗表及返回的链接。记录页序、图号、单位、比例、视口裁切和目标矩形。独立解析最终文件的页对象与落点，再实际打开核对对象，区分“目标页存在”和“跳到正确位置”。

**验收。** 换页序后仍命中同一对象。错误页、同页错框、重复图号、陈旧视窗与越界链接逐项检出，禁链接时纸面仍能按图号查找。可见对象无法对应就停。沿用 [DS19](../drawing-set/cards.md) 的宿主边界，不复启 DS17–20，不承诺核心装订接口。

<a id="rm9-374"></a>
### RM9.374 · 两套外部制图标准核对同一交付物 — `todo` · P2 · 1 日 · opus · 依赖 RM9.369、RM9.371

宿主用两份具名、带版本的合成事务所约定，分别读同一份图的图层、线宽、纸面字高和图签。复用 AF76 的隔离原则与 AF78 的事实和解释分工。报告文件损坏、偏好不符、缺少可核对字段三类结果，保存实测量、依据和规则版本。

**验收。** 同一项在甲通过、乙提示，换序与撤掉约定后均不污染下一次调用。错单位、缺字高、缺图层有独立证据，原稿、原图和建筑检查不变。无两方独立复用证据就停在外部示例，不加通用配置框架、地方合规宣称或核心样式包。

<a id="rm9-375"></a>
### RM9.375 · 从空白区提出图例位置并按真实边界复核 — `todo` · P2 · 0.5 日 · opus · 依赖 RM9.371

在宿主取有图幅的输出，以有限网格筛候选空矩形，再按真实文字、笔宽、图签、禁放区、裁切和已有图例逐项排除。比较稀疏与密集页、两种栅格分辨率和不同长宽比。候选以纸面坐标与单位返回，记录可放的实际尺寸。网格只用于筛选，不决定建筑对象位置。

**验收。** 细线穿越、低对比文字、图框、缺外部参照、满页与预算耗尽均不能误报可放。候选须经几何复核，复核不了就说明原因。无候选可用时保留原页，不挪已有标注、不补画、不将空白率计入审美或质量评分。

## 厨卫净空与外部反馈的后续工作

按[取卡顺序](v3.md#fixture-feedback)做。新例接新号，已完成的记录保留（[RM-D350](rulings.md#rm-d350)）。下列验收只约束相应任务，不能用来改裁定、ADR、语法、预算或金标。

<a id="rm9-376"></a>
### RM9.376 · 水槽和马桶前的落地家具、家电与其他洁具挡住使用空间 — `todo` · P1 · 1.5–2 日 · opus · 依赖 RM9.193、RM9.294

**复现。** 在两道相对的墙内皮各放一件，正面相向，横向重叠，前沿相距 300 mm。`kitchen_sink` 对 `dishwasher`（目录 550，少 250 mm），`wc` 对 `washer`（450，少 150 mm）。换成椅子会报 `W_FURN_CLEARANCE`，换回电器不报。`src/lint/rules/furniture.ts` 的 `furnClearance` 对阻挡物跳过全部 `requiresWall`，连落地设备也跳过。加 `clear front 550` 或 `450` 能报 `W_FURN_CLEAR_FRONT`，只写 100 又漏掉。`catalogue_front_mm` 只给目录值，#1682 的布置程序不能凭它认定可用。

**要做。** 先覆盖 `sink`、`kitchen_sink`、`basin`、`lavatory`、`wc`、`toilet`，从目录取深度，按解析后的实际朝向在整个前沿留出使用带。按实体占地与带内正面积相交判断。对面落地柜、洗衣机、洗碗机、冰箱、另一件洁具与独立家具都要核对。共用现有净空几何，核实最近障碍、剩余深度与差额，次序变换不改变结论。按 ADR 0029 §4 分清目录和声明，较浅声明不能抹掉目录下限，等深或更深时只按声明检查。`finish` 与建议方案重跑同一检查，不能新增此类遮挡或擅自移物。

**验收。** 上述两组分别测遮挡、差 1 mm、恰好够、侧边擦过、只挡一角、旋转四向、镜像、跨层同坐标与多个障碍。沿墙并排、仅两片使用带相交、地毯、镜子、吊柜和已确认的嵌入组合不报。保留 `test/furniture-lint.test.ts` 的灶台与台柜例，禁止直接删掉整类豁免。按 §0 交成对夹具与全例报数，逐条解释增量。既有约定不允许的变动先交裁定。不得另定法规阈值、默认检查所有门扇（见 RM9.91）、改变其他品类或把警告升为编译拒绝。

<a id="rm9-377"></a>
### RM9.377 · 柱子占用洁具正前方的地面 — `todo` · P1 · 设计 0.5 日 · opus · 依赖 RM9.376 的成对样例

把 [RM9.376](#rm9-376) 的电器换成 `column`。即使声明了足够的 `clear front`，两种净空提示也都不报。`clearWorldOf` 接收家具、墙与门，ADR 0029 §4 的障碍物表未列柱。与柱的承重性质无关。

**验收。** 先写明当前漏测范围，对照已有公开几何能做的外部复核与扩充现有测量两案。用同层柱伸进 1 mm、只接触、不同楼层、多个障碍与转向验证。说明 `lint` 与 `describe` 的读数如何一致、计量上界与未检查的表示。列出其他已建模固定物件的证据和缺失事实，未知不算通过。先交设计，不改 ADR、现有字段或规则，不从柱的位置判断承重。

<a id="rm9-378"></a>
### RM9.378 · 屋顶平面图因地下室矮墙被拒（#1734） — `todo` · P1 · 1–1.5 日 · opus · 依赖 DS23

[报告人的小图](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-7902695387)只有两片坡面。`roofPlan` 在地下室有 0、19、20 道写了 `height 900` 的矮墙时分别计 2,418、1,956,242、2,135,030 次，最后一张超过 2,000,000，`E3D_VIEW_TOO_LARGE` 却只建议改屋面。不同于 [RM9.327](#rm9-327) 的共檐切段。

**验收。** 在 `packages/archlang-3d/src/roofplan/plan.ts` 先给筛选工作计费，只在证明整块墙顶必被遮住时排除其无用比较。保留墙参与外轮廓等其他计算。20 墙例在原上限内出图，与无矮墙对照逐项比对可见线、遮挡、屋脊与檐口标高。保留穿出屋面的烟囱、局部露出、洞口、平齐、斜边与不确定的墙顶。确实超限时仍拒绝，给出与实际计数有关的下层和显式墙高提示。禁止抬预算或先算后扣。原住宅的数值由报告人复核，不从小图外推。

<a id="rm9-379"></a>
### RM9.379 · 屋顶图的零点如何从地下室换到首层（#1734） — `todo` · P2 · 0.5 日 · 依赖 DS23

[同一反馈](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-7902695387)的第二问已有 `datum level <n>`。在 3D 包屋顶图用法里从标高说明链接到现有语言参考，补一组带地下室的回归。用小图去掉最后一道矮墙，`level 0` 是地下室，`level 1` 是首层。默认屋脊与檐口为 +8.115、+4.950 m，加 `datum level 1` 后为 +5.665、+2.500 m。单改 `site { ground -280 }` 不换零点。

**验收。** 图上文字、`roof-plan-datum` 与剖面、立面的楼层基准一致，换零点不动相对几何。覆盖负层号。不得新加语法、参数或推断哪一层是首层。

<a id="rm9-380"></a>
### RM9.380 · 阁楼楼板和地面饰层穿出坡屋面（#1731） — `todo` · P1 · 先核形状与接口，工时未估 · opus · 依赖 RM9.310、RM9.331

[复测](https://github.com/ChanMeng666/archlang/issues/1731#issuecomment-7902695047)将两种穿出分开了。四角楼板最多高出 150 mm，沿交线还有 5 mm 厚的饰层高出至多 4 mm（报告人读数）。[#1973](https://github.com/ChanMeng666/archlang/pull/1973)只接了 [RM9.310](#rm9-310) 第 1、3、6 项。第 2 项的适用范围与第 4 项的楼板仍需核对。`mesh/build.ts` 仍记 `slab-not-cut-under-carried-roof`。谷线走 [RM9.314](#rm9-314)。

**验收。** 先核对哪一层的哪一片屋面实际生效，排除被上层自有屋面取代的记录。分别求楼板与饰层实体在各自高度和屋面相交的范围。核主屋、局部覆盖、有翼楼、烟囱孔、阁楼自有轮廓与无跨层屋面。以网格层高、截面和封闭性证明既不突出也不丢失室内地面，不靠缩短墙、挪房或隐藏表面。无法求出时明确记账。只用公开事实，确缺字段再按 ADR 0031 提案。不得改变房间面积、净高、结构语义或重启暂停的画质工作。

<a id="rm9-381"></a>
### RM9.381 · `impact` 明说哪些楼层没有比较（#1909） — `todo` · P1 · 0.5–1 日 · opus · 依赖无

[报告人缩短 18 个阳台](https://github.com/ChanMeng666/archlang/issues/1909#issuecomment-7886887547)，地下室未变，结果仍是 `Changed (0): none`。在 `examples/garden-house.arch` 仅把上层 `g_balcony` 的 4200×1800 改成 4200×1200 可复现。逐层完整配对归 [PS4.6](../plan-soundness/cards.md)，屋面比较归 RM9.308，先补现有报告的边界。

**验收。** 区分已比较且相同、未比较、无法解析。人读摘要与机器读取方能判定两边实际覆盖的楼层，元素、诊断、`keeps`、`id_deltas` 和面积各按实际覆盖说明。补仅改上层、仅改最低层、两边最低层号不同、同名跨层、完全相同的多层图及单层对照。若 PS4.6 已落地，改验 18 个对象逐层列全。不把未比较记成未变，不承诺全楼已核，不靠解析提示文字。

<a id="rm9-382"></a>
### RM9.382 · 整面山墙缺失时外环检查能说明什么（#1733） — `todo` · P2 · 0.5 日 · 依赖 RM9.199

[复测](https://github.com/ChanMeng666/archlang/issues/1733#issuecomment-7872442827)指出 `docs/analysis.md` 的 “keeps every warning” 容易读成“一定会报”。取原帖第二份图，保留两道山墙时，无屋面有 2 条 `W_EXTERIOR_RING_OPEN`，加回屋面为 0。删整道 `ge` 后，两种都为 0。

**验收。** 把四格与局部缺口、缩短一端并排，核实基础外环检查是否产生候选，再核实屋面豁免是否消去候选。用文档与测试说明无候选不证明房子封闭。需要扩充规则时先给出与有意敞开的单墙方案可区分的证据。不得为使示例报警而删掉合法豁免。

<a id="rm9-383"></a>
### RM9.383 · 坡屋面在剖面和立面里的截线与缺件说明 — `todo` · 设计 1 日 · opus · 依赖 DS13、RM9.77、RM9.310

[#1973](https://github.com/ChanMeng666/archlang/pull/1973)留下的 [RM9.310](#rm9-310) 第 5 项也是 [RM9.315](#rm9-315) 的前置。先用 #1731 的方案复核剖面、立面、屋顶图和网格，区分已画、明确略去与真正画错。RM9.295 的核对器和 RM9.345 的山墙余项照原卡处理。

**验收。** 以切过屋脊、只切一坡、跨层山墙窗与穿屋面烟囱各一例，对齐截线端点、檐高、楼层与遮挡。定出能从同一份已解析几何可靠绘制的最小范围、不能画时的说明及有界成本。只出设计，若不足以支撑洞壁，列明缺项。不得把 3D 依赖放入核心，或新增屋架、结构计算。

<a id="rm9-384"></a>
### RM9.384 · 核实贡献者在不同工具版本遇到的失败（#533、#1586、#1657） — `todo` · P2 · 0.5 日 · 依赖无

[#533](https://github.com/ChanMeng666/archlang/pull/533#issuecomment-6684068647) 提及 npm 12 的 `npm pack --dry-run --json` 输出形状，`test/npm-tarball.test.ts` 仍按单元素数组读取。#1586、#1657、#1783、#1787 提到压缩字节或 WoFlV 表格 PDF 相关失败。先区分报告人推测、安装不完整、支持矩阵内的真实回归和已修项。共享安装的 vitest 版本归 RM9.343。

**验收。** 对照未改基线、同一提交的已执行 CI 步骤与环境，分别记录 npm、Node、zlib、平台和具体失败断言。能证实才提兼容修复，保留包名、唯一根包、文件清单、编码互通与 PDF 内容的原检查。无法复现就记录所缺证据。不改 CI 门禁、不松断言、不重取金标。

<a id="rm9-385"></a>
### RM9.385 · 木地板端缝、错缝和连续铺设超过备料长度（#1323） — `parked` · 未估 · 依赖 RM9.68、实际排板样例

[原帖](https://github.com/ChanMeng666/archlang/issues/1323)将端缝和超长提示列为后续。[RM-D180](rulings.md#rm-d180) 只批准纵缝，图例里的长度是备料长度。#1381 没有承诺端缝位置。等有明确起铺点、错缝约定与跨门槛连续范围的样例，再用外部读数先核对。

**验收。** 连续一段恰好一块、长 1 mm、穿相同规格的门槛、相邻房间换方向、凹室同排断开分别核对。缺起铺或错缝约定时只报已知连续长度和未知项。不得凭备料长度臆造端缝位置、采购量或默认施工警告，不改原纵缝与 DXF。

## 3D 包独立维护的工程准备

[三层生态架构](design/extension-scope.md#ecosystem-layers) · [取卡顺序](v3.md#3d-package-work) · [RM-D381](rulings.md#rm-d381)。以下各卡服务 N4（同图的 3D 预览和衍生图纸）与 N5（下游交付）。目标是让使用者和维护者都能离开主仓库工作，同时保留主仓库的联调与回归检查。每一步都能单独合入、单独撤回。不得放宽现有门禁、上调预算、重取金标或改变标准图语义。

<a id="rm9-386"></a>
### RM9.386 · 核对 3D 包与主仓库互用的文件并防止新增越界 — `todo` · P1 · 0.5 日 · opus · 依赖无

从 `test/workspace-seams.allow.ts`、`test/workspace-seams.test.ts` 和 `test/core-no-3d.test.ts` 出发。分开列宿主读包源码、包借用主仓库文件或工具、仅联调需要的测试与发布步骤。逐项标明调用者、公开替代入口、对应卡和删除条件。检查现有扫描未覆盖的测试、脚本、类型声明与构建产物。已有说明把 `writeGlb` 写成仅由 Node 入口提供，核对 `packages/archlang-3d/package.json` 与 `packages/archlang-3d/src/glb.ts` 后从允许清单源头修正，重新生成 `docs/agents/workspace-seams.md`。

**验收。** 用临时反例证明新加的相对深导入、指向包源码的别名或测试对仓外文件的隐式依赖会被查出，合法公开导入仍通过。守住核心不能加载 3D 或 Three.js 的反向检查。逐项迁移后删除过期例外，不把整个目录加入白名单。只补现有检查的盲区，不另建一份手抄清单。

<a id="rm9-387"></a>
### RM9.387 · Playground 经公开入口导出 GLB — `todo` · P1 · 1 日 · opus · 依赖 RM9.386

将 `playground/src/glb-export.ts` 对 `packages/archlang-3d/src/glb/write.js` 的直接读取改为 `@chanmeng666/archlang-3d/glb`。先确认所用安装物带该入口，验证 Vite、TypeScript 与测试解析到同一实现，排除根别名截获子路径。移除对应例外并再生索引。无需另加核心导出。

**验收。** 在相同包、输入和生成器标记下，复用 `playground/test/glb-export.test.ts` 比较网页、公开库与 CLI 的 GLB 字节，覆盖多层和坡屋面。浏览器路径没有 Node 内建模块，首次打开二维图不加载 3D。缺入口要在构建或兼容检查中明确失败，不回退到私有路径。保留原有下载和错误行为。

<a id="rm9-388"></a>
### RM9.388 · Playground 和文档站只读 3D 包的公开成品 — `todo` · P2 · 2 日 · opus · 依赖 RM9.387

先保证全新检出时能按顺序取得核心和 3D 成品，避免读到上次构建或别的工作区。逐一收回 `playground/vite.config.js`、`playground/tsconfig.json`、`vitest.config.ts` 的 3D 源码别名和内部声明文件引用。让 `docs-site/three-d.mjs` 从同一包的公开 `./browser` 常量或据此生成的资料取得预览标记与限制说明。保留宿主自己拥有的分享参数。将宿主侧联调测试也改为经公开入口取值，包内白盒测试仍可读本包源码。同步收紧对应检查。

**验收。** 在看不到 3D 源码的宿主环境，用实际压缩包完成类型检查、浏览器构建和文档生成。核对直达预览、切层、导出、说明文字、分享和返回二维图。核查最终模块来源，无第二份核心或 Three.js，二维启动包不增载 3D。与改前同图同设备比较首次加载和交互，守 [RM-D377](rulings.md#rm-d377)。不得复制常量、改读内部 `dist` 文件或依赖预先手工构建。

<a id="rm9-389"></a>
### RM9.389 · 让 3D 包能在主仓库之外构建和自测 — `todo` · P2 · 2 日 · opus · 依赖 RM9.386

只带该包、声明的依赖和有来源的测试输入，在无父级工作区的新目录构建。清理 `packages/archlang-3d/scripts/e2e.ts` 中对根目录 Vitest 的定位、对根测试助手和示例相对路径的依赖。包自测用最小可再现样例，记录授权、来源与校验值。整库示例、宿主页面、共享材质和两端文件读取限制的一致性仍由主仓库做集成验证。给每一项旧断言标明新的执行位置。

**验收。** 屏蔽父目录依赖与全局工具后，仅按包内说明安装即可生成成品、打包并运行单测和两组重测试。故意缺少夹具或依赖时明确报缺，不能跳过即通过。网格、GLB、回放关键帧和许可证检查沿用现有依据。保留主仓库 `check:3d`、全量示例和 `World` 同步检查，不复制核心实现，不把测试资源塞进运行时包。

<a id="rm9-390"></a>
### RM9.390 · 用真实安装物交叉验证核心、3D 与宿主 — `todo` · P2 · 1.5 日 · opus · 依赖 RM9.388、RM9.389

复用 `packages/archlang-3d/scripts/prove-pack.ts` 和 `packages/archlang-3d/e2e/pack.e2e.ts`。让同一套验证既能由包维护者单独复跑，也能由主仓库 CI 调用。在隔离目录比较已发布组合、候选 3D 配其声明支持的最低与当前已发布核心、候选核心配已发布 3D、两个候选包一起使用。核实实际解析路径、版本、包摘要、Node 版本和 CI 已执行步骤。区分候选包与 npm 成品，不能用同仓联调替代任一安装验证。

**验收。** 验证根入口、`./browser`、`./glb`、`./node`、类型、CLI 和无可选浏览器依赖时的离线回放。用同一组输入复查预览、GLB、剖面及屋顶图，比较语义和已有固定基准。故意装入不支持的核心、删去导出或误用工作区链接，能指出具体组合与失败原因。失败要可单独复跑并阻止该组合放行，不得静默提高兼容下限、修改发布工作流或要求用户试装未发布版本。

<a id="rm9-391"></a>
### RM9.391 · 离线演练 3D 独立维护、交付和回退 — `todo` · P3 · 1 日 · opus · 依赖 RM9.390

用隔离目录和已核验的包模拟独立检出。让第二位维护者按说明完成一次只改 3D 的修复、构建、验证、宿主升级和回退。另试核心先升级、3D 延后升级。与当前核心标签触发的发布流程对照，列清各方 CI、变更记录、可信发布、包名与权限、来源链接、历史与问题迁移、失败恢复的责任。

**验收。** 仅换安装物即可还原上一个可用组合。记录等待发布、重复测试、跨仓修改和维护成本，给出继续同仓也能解决的反例。若演练仍需读取未声明的主仓文件，返回对应前卡。保留现有发布机制，不建远端仓库、不推标签、不配置发布凭据、不实际发布或部署。

<a id="rm9-392"></a>
### RM9.392 · 复议现有 3D 包是否需要独立仓库 — `parked` · P3 · 未估 · opus · 依赖 RM9.391 与可核实的独立维护需求

触发信号为独立发版需求反复受核心节奏阻塞、形成专门维护团队，或测得共享构建及测试显著拖慢主线。用工单、发布等待或同条件 CI 记录证明至少一项。先排除改进同仓构建或分配维护权限即可解决的情况。缺少收益证据时继续同仓。

**验收。** 在公开成品可替换、独立自测与回退均通过后，比较继续同仓和独立仓库的收益、兼容风险、维护责任与迁移成本。提交建议及反证给所有者。此卡只作决策依据，实际拆仓须另获明确批准并另开迁移卡。与 [RM9.365](#rm9-365) 的新展示消费者无依赖。
