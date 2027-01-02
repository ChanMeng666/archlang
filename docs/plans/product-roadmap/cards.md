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
| ~~冻结期 11-24 → 12-01~~ | ~~只合 bug 修复、测量与文档；不发 minor~~ 已由所有者 2026-11-11 取消（RM-D27，`rulings.md` §6.5）：这一周照常合并，不再是门。仍然成立：Show HN（12-01）之前 `main` 保持绿；发布由协调者定（[RM-D470](rulings.md#rm-d470)） |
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

### RM2.1b · 旋钮拖动中途重载保留旧平面（2026-11-12 加，出自 #718 的 "Known residue"） — `done`（#2373） · 未估 · sonnet · 依赖无（线下）

#718 修了 gallery 选样例后的过期渲染覆盖旋钮编辑的竞态。残留：选样例后 250 ms 内的非最终旋钮移动，在松手前重载，草稿与 hash 仍是旧平面（被取消的保存要到松手才补做）。一个小的行为变化。内容：决定补做还是接受；补做则在被取消的保存处记待保存并在重载前冲刷。证明：一个把这个窗口钉死的 e2e（不靠重试，等过去抖窗口再断言）。不许：用重试掩盖竞态。

<a id="rm1-6c"></a>

### RM1.6c · `W_LEAF_TOO_WIDE` 的 explain 文字仍写 "2018 and earlier"（2026-11-12 加，出自 #713） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

#713 的出处表把 IBC 1219 mm 门扇的版本记为 "2018 and earlier"（iDigHardware 转引，2021 版删了这句；growth 的勘误 (1)），但 `W_LEAF_TOO_WIDE` 的 `arch explain` 文字仍沿用旧说法。内容：让文字与出处表一致（先读表，不重抄）。证明：`arch explain W_LEAF_TOO_WIDE` 与表一致的测试。不许：在 `message` 里引条文号；把 `S-secondary` 写成 `S-full`。

<a id="rm0-7b"></a>

### RM0.7b · 增长门重取基线（2026-11-12 加，出自 #727） — `todo`（1.80.0 上试量：余量 585 字节，不到要求的 2,000；等起始页再瘦一次，提交在 `codex/rm0.7b`） · 未估 · sonnet · 依赖无（线下）

现象：增长门（基线 438,980 + 20,000 = 458,980）现在比 `compilerPathBudget` 401,000 还松，永远不会先触发。内容：按实测大小重取增长门基线。证明：门的上限低于预算，且在人为加重的构建上先红。不许：抬 `compilerPathBudget`。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 两个 `gzip` 基线按发布版实测往下取，另开一个 PR；只许变小，门的上限要低于现行预算，并在加重的构建上先红。

**等下一次发布（2026-12-26）。** `compilerPathBudget` 已按规则降到 339,000（#2435 之后；下面的数是那之前量的）。基线照裁决要在发布版上量；1.78.0 早于这一波的瘦身，量出来门会高过预算。在 `3a5cb7132` 上试量：门为 338,463，实测 337,198，只剩 1,265 字节，普通的卡就会撞上，而往上取归所有者。提交留在 `claude/wave2-g-final-integration-62tuig`（7573f1900），下一次发布后重量。另记：门的断言排在三条预算之后，编译块里的泄漏总是预算先报；只有加在主页自己路径上的 4 KB 会让门单独先红。

<a id="rm0-7c"></a>

### RM0.7c · `explain("constructor")` 在库里抛 TypeError（2026-11-12 加，出自 #727） — `done`（#2118） · 未估 · sonnet · 依赖无（线下）

现象：库的 `explain("constructor")` 抛 `TypeError`（CLI 先拒绝了这个名字，所以只有库露出）。内容：对自有键做守卫。证明：`explain` 对 `constructor`、`__proto__`、`toString` 返回未知码的结果而不抛。不许：改已知码的输出文字。

<a id="rm8-5b"></a>

- RM8.5b · Plan JSON 丢掉用作洞盖的 `outdoor` → done （RM3.1 带上了 `outdoor`，`UNRESOLVED_WAY_BACK` 已空；2026-12-23 在已发布的 1.75.0 上复核 `examples/courtyard-family.arch` 往返，无错误）

<a id="rm8-5c"></a>

### RM8.5c · `test/visual.test.ts` 以 basename 为 garden-courtyard 金图取键（2026-11-12 加，出自 #719） — `dropped`（没有撞名的图；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

现象：金图按 basename 取键，将来同名的顶层示例会撞。内容：改成按相对路径取键。证明：同名两个示例不撞的测试，现有金图不动。不许：重蓝金图。

<a id="rm8-5d"></a>

### RM8.5d · `scripts/specimen.ts` 比较模式遇到 `--before` 检出不认识的家族就抛（2026-11-12 加，出自 #719） — `dropped`（前提不成立；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

现象：新增家族后无法跨增加做前后对照。内容：不认识的家族在 before 侧显示为缺失而不抛。证明：对一个缺家族的检出跑比较的测试。不许：改非比较模式的输出。

<a id="rm8-5e"></a>

### RM8.5e · 余项：3D 目录小图与 garden-courtyard 的文档提及（2026-11-12 加，出自 #719） — `done`（只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

内容：在主检出干净的 `npm run build` 之后重现 3D 目录小图并核对；为 garden-courtyard 在 docs 里加一处提及（用文字，不在围栏里写新家族词，见 `.claude/rules/docs-prose.md`）。证明：重生成的图与已提交的一致；`docs:build` 绿。不许：手修图。

<a id="rm0-8"></a>

### RM0.8 · Deploy mcp 的 smoke：对固定版本的副本，在一次 302 或非 immutable 的响应上重试几秒（2026-11-12 加，出自 run 43015163598） — `dropped`（并入既有验收，见正文） · 不再单计 · sonnet · 依赖无

与 [RM9.239](#rm9-239) 的故障相同，#1809 已改为遇重定向重新取固定地址。`packages/mcp-worker/test/smoke.test.ts` 要求非 immutable 的 200 立即失败，撤销对这种响应宽限重试的旧建议。剩余场景只走 [RM9.278](#rm9-278)。

- RM0.9 · 兼容检查器把带 `kind` 的联合当作枚举集合（2026-11-12 加，出自 RM-D33 的协调者裁定） → done (lab)

## 阶段 B · 冻结前（11-13 → 约 11-21 切 1.59.0）：~~不加语法~~（RM-D27 作废，`rulings.md` §6.5：`[语法]` 卡在 PS7.9 合并后就开工，不等阶段）

执行顺序以 `v3.md` §3 为准：RM1.3a → RM5.1 → RM1.4 → 发布 1.59.0，线（8 日 = 3 + 2 + 2 + 发布 1，9 个日历日）以下 RM2.1 → RM1.6a → PS7.9。RM0.2 是纯文档卡，也在线上，但由第二个（只做文档的）执行者并行，不计入 8 日。~~切点前合不完的进阶段 D，不挤进冻结期。~~ RM-D27 之后：切点前合不完的卡接着做、绿了就合并，进下一次发布；没有冻结期要躲。

- RM1.3a · 可达性盲点第一批 → done (lab)

<a id="rm1-3c"></a>

### RM1.3c · 双开门读成两扇窄门（6.11，从 RM1.3a 拆出） — `done`（#2388） · 未估 · opus · 依赖无（做法已由 RM-D137 选定：在分析里认出一对门扇）

内容：backlog 6.11：`describe()` 的到达图与 circulation 把双开门的每一扇当成一个门；`museum-wings.arch` 的主入口（两扇 1000 mm 门扇，各净宽 940 mm）因此算成两个 940 mm 门洞，而不是一个约 1940 mm 的洞口。backlog 把"分析要不要、以及怎样认出一对门扇"（同一门框、同一宿主、都铰在外侧门框上）记为开放的设计问题，并指出拟议的 egress 事实（M.16，最大流的门通行能力）会顺带解决它。所以先写一页设计（两种做法：在分析里认出一对门扇；或等 M.16），交主会话或所有者裁定，裁定之后才写代码。裁定已出：RM-D137（`rulings.md` §6.53）选在分析里认出一对门扇，不等 M.16。

证明：裁定的出处；若做，`museum-wings` 的 `bottleneckClearWidth` 前后对照写进 PR，语料上 `describe()` 的变化逐图列出并解释（分析修正，允许移动 `describe()`，但要列全）；SVG 与默认 `lint()` 零差。

不许：没有裁定就写代码；改 `door … double` 的画法（`doorLeaves`，`docs/agents/gotchas.md` § Core）；顺带改 `W_PATH_TOO_NARROW` 的阈值。

- RM5.1 · MCP 能力摘要 → done (lab)

<a id="rm5-1b"></a>

### RM5.1b · MCP 能力页的文字小项（出自 #703 的第二轮评审，报告没有保留） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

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

### RM1.4c · `W_GRID_SNAPPED` 没覆盖的几类（2026-11-11 加，出自 #704 的评审） — `done`（#2550；余项归 [RM9.664](#rm9-664)） · 未估 · opus · 依赖 #704 已合并（线下）

**状态（12:23Z）：** #704 已合并，本卡依赖满足，仍 `todo`。**下面那句 "只剩 145 B" 已过时：** 预算已被协调者在 #704 里重取为 458,980 B，之后 #713 +74 B，#721 超出 848 B，见 RM0.7。

`W_GRID_SNAPPED` 不报：门宽、窗、派生的门位（`on <wall> at …`、`centered`）、多边形顶点、圆半径。要不要报、报哪些，先在 PR 里按"哪些值真的会被吸附"逐类核对再加，只加 W。**另：** playground 的编译器路径预算只剩 145 B 余量（457,855 / 458,000 B），本卡或之后任何动核心的卡先削掉可证明的重复，不抬上限。

证明：每类一个最小夹具；不触发的图字节恒等。不许：改吸附行为本身（M.9/PS0.26 是所有者的）；抬预算。

**从 #2466（RM9.581）来。** 窗的 `W_GRID_SNAPPED` 现在标出整条语句，门只标 `at`。要标得一样窄，须在窗的语法节点上留下写出的位置；`test/clause-order-byte-identity.test.ts` 有 25 行会因此变动（那张表对语法树取哈希，图、事实和提示都不变）。和本卡一起做，锁定值先列后改。

<a id="rm7-4"></a>

### RM7.4 · `examples/clinic.svg` 没有生成器，已与编译器输出不一致 — `done`（#2415） · 未估 · sonnet · 依赖无（2026-11-11 加，出自 #695 的评审 L）

评审 L 发现 `compile examples/clinic.arch -o -` 与已提交的 `examples/clinic.svg` 字节不同。2026-11-11 复核：用 1.58.0 的 `dist/cli.js` 编译，第 20 行起不同；`scripts/gen-example-svgs.ts` 的 `README_SVGS` 列了 20 个示例，不含 `clinic`，`examples/` 下却有 21 个 `.svg`；`git grep "clinic.svg"` 没有任何引用。所以这张图没有生成器、`check:drift` 不守它，旧了也没人知道（那个生成器头注释写的正是这类"rot"）。

内容：二选一并在 PR 里写理由：删掉这张没人引用的图；或把 `clinic` 加进生成器的清单并有引用它的地方。再查一遍 `examples/` 与 `docs-site/public/` 下有没有同类没有生成器的图。

证明：`check:drift` 绿；若保留，生成器重生成后与编译器输出逐字节相同。

不许：手改 SVG；为了留下它而放宽 `test/example-svgs-drift.test.ts`。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 删掉 `examples/clinic.svg` 和指向它的几处；git 历史里有原件。

#### 第 8 轨（视觉）· 阶段 B

排法见 `README.md` §3 阶段 B：视觉车道 RM8.1 → RM8.2 → RM8.3，核心车道的线不变。三张卡都动 `packages/archlang-3d` 与 `docs-site/public/3d/`，不碰 `src/`。

- RM8.1 · 3D 假缝：按楼层、按平面求墙的特征线 → done (lab)
- RM8.2 · 海报与视频抗锯齿 → done (lab)
- RM8.1b · #691 的后续：分组切换的纯函数与没测到的情形 → done (lab)
- RM8.1d · 共线对接的两面墙，一面深度偏 1 µm 时，窗的位置改变墙的拓扑（2026-11-11 加，出自 #706 执行者的报告；先调查） → done (lab)

<a id="rm8-1e"></a>

### RM8.1e · 角接（L 形）的点落在边上的吸附（2026-11-12 加，出自 #711） — `done`（#2385） · 未估 · opus · 依赖无（线下）

#711 之后，在其模糊测试里，0.005–0.015 带内的 1,471 个平面中仍有 29 个不闭合（全是 L 形）：面在 `SNAP_MM` 之内而角在其外（距离 0.01525–0.0211 mm）。互操作器合并点，不把点吸到边上，所以这一步在 #711 的范围之外；CHANGELOG 已写明仍未解决。内容：设计"点吸到边上"的吸附（核心的 joinery），或记录为不可修的原因。证明：那 29 个用例的前后；语料上 SVG、`describe()`、`lint()`、Plan JSON、Mesh3D、GLB 逐字节不变。不许：把 `SNAP_MM` 放大来遮住；本地 bless 关键帧。

<a id="rm8-1c"></a>

### RM8.1c · 墙线通道 `linesOf` 在长而窗多的墙上占挂载耗时（2026-11-11 加，出自 #706 执行者的报告） — `dropped`（没有实际方案变慢；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖 #706 已合并（线下）

#706 的执行者报告（PR 正文里没有）：一面墙上有 80 扇窗时 `wallOutline` 要 173–265 ms，线通道（`linesOf`）占大头。先用合成的窗多的长墙量出耗时与内存，超出可接受范围才改算法；改了的话 `wall-lines` 在语料上的输出逐字节不变。

证明：量法与数字进 PR；关键帧、Mesh3D、GLB、事件表零差。不许：移动任何钉子；本地 bless 关键帧。

- RM8.3 · 3D 画出庭院（backlog VA.2） → done (lab)

<a id="rm8-3b"></a>

### RM8.3b · 庭院地面的深度精度与 `build --json` 的计数（2026-11-11 加，出自 #701 第二轮评审） — `done`（#2424） · 未估 · opus · 依赖无（线下）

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

### RM3.1 后半 · Plan JSON 无损：`place` 往返及其余 — `done`（#2431，余项随 RM9.595 的 #2475） · 3 日 · opus · 依赖 RM3.1 前半

- G.10/PS3.12：`place` 的图往返（投影半边已做，补回写半边）。
- PS3.13（每个 `place` 印回原处）：并入本卡，往返律就是证明；若证明写不出，`place` 在范围表里保持 `dropped`，不发有损声明（RM-D6）。
- PS0.20（`swing` 与 `swing_building` 矛盾）→ 一条 W，消息说明哪一个被画出（RM-D6）。
- U.7（导入产生两个 `MasterRoom`）→ 确定性改名加后缀（`MasterRoom`、`MasterRoom_2`）+ 一条 W 列出改名，与 `W_IMPORT_DROPPED` 同族（RM-D6）。
- 加一页"把识别结果写成 Plan JSON"：识别器输出 Plan JSON，再 `arch lint` 的路径；链接 `docs/from-an-image.md` 与 `docs/import.md`。

证明：往返律把 `place` 从 `dropped` 移进范围（或照实保持 `dropped`）；W 各一个最小夹具；`docs:build` 绿。

不许：给 Plan JSON 加任何 3D 字段；在页里写"checks other formats"或把 ArchLang 说成检查别家格式的工具（A3：OAS 发布且往返指标通过之前不说）；在核心里读像素。

第 8 轮竞品对标（2026-12-21，见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)）：推进往返与机器可读错误时，可对照 PlanDL 1.0 JSON 的 RFC 7396 Merge Patch 与 JSON Pointer 诊断体验；但必须保留 `.arch` 作为主语法（避免纯 JSON 约 1.83× 格式化 token 膨胀与 diff 退化），且任一既有基准样例往返出现偏差即停止。

**余下（#2431）。** `place` 的往返、`swing` 矛盾与重名改名两条警告、识别结果一页已做。余项在 [RM9.595](#rm9-595)。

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

### RM8.6c · RM8.6 的余项（2026-11-12 加，出自 #729、#732） — `done`（#2424） · 未估 · opus · 依赖无（线下）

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

### RM1.2d · `arch fmt` 总是打印 `north up`（2026-11-14 加，出自 #738） — `done`（#2405） · 未估 · opus · 依赖无（线下）

现象：`src/format.ts:309` 无条件输出 `north up`，悄悄回答了 drafting 的指北针提示。内容：只在源里写了 `north` 时才打印（格式输出变更）。证明：全语料字节同一性（写了 `north` 的图不变，没写的图的 `fmt` 输出变化逐个列出）。不许：改 `north` 的绘制。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 改：源里没写 `north` 就不打印；写了的照旧，不是从源码来的 AST 也照旧。

<a id="rm1-2e"></a>

### RM1.2e · 指北针提示压过 `W_GRID_SNAPPED` 的测试与文档（2026-11-14 加，出自 #738） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

内容：补测试，复现 `grid 100`、房间 4050x3000、无 `north`、`--stage drafting`；核对 `docs/analysis.md` 表中的行序与"gates"的措辞。证明：测试先红后绿或确认现状。不许：改排序。

<a id="rm1-2f"></a>

### RM1.2f · 级高提示的余项（2026-11-14 加，出自 #736） — `done`（#2415） · 未估 · opus · 依赖无（线下）

1. 270° 四梯段楼梯上，级高提示让第 1 与第 7 块重叠（`E_STAIR_PIECES`）：提示的增长若与别的块重叠就拒绝并回退（opus）。
2. 提示引用的是取整后的解算数，源为小数或表达式时不能原样粘贴。
3. 目录的 Fix 文字应提到已放置的楼梯会得到进深；Cause 对 winder 的说法自相矛盾。
4. `inline:stair-arrival` 的重钉没有写进 `byte-identity-baseline` 的 RM1.2a 一节。
5. 第三份 `rectOfPiece` 重复辅助函数，合并。
证明：每条一条测试或一处文字对账。不许：加新语法。

- RM1.2g · winder 与 3D 不一致（2026-11-14 加，出自 #736） → done (lab)

<a id="rm1-2h"></a>

### RM1.2h · ST.1 残余：三个示例没写高度（2026-11-14 加，出自 #736） — `dropped`（要改坡段，得不偿失；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

现象：townhouse、garden-house、hillside-villa 在默认 3000 层高上画出的隐含级高为 250/250/273 mm，但没写 `height`，规则跳过。内容：决定写高度（逐个列 digest 变化）还是保持。不许：为过规则而改梯段。

- RM8.8b · RM8.8 的余项（2026-11-14 加，出自 #737） → done (lab)
- RM8.7b · PDF 导出与图例不显示新材质的地面浅色（2026-11-14 加，出自 #744 评审 N2） → done (lab)
- RM0.7e · `pure()` 机制的守卫测试与误用检查（2026-11-14 加，出自 #747） → done (lab)
- RM0.7f · 核心 chunk 拆分：约 65 KB 只被惰性路径用到的代码还在编译器 chunk 里（2026-11-14 加，出自 #747） → done (lab)
- RM1.3d · RM1.3b 的余项（2026-11-14 加，出自 #742–#746） → done (lab)

<a id="rm1-3e"></a>

### RM1.3e · RM1.3d 的余项：走法与裁定（2026-11-15 加，出自 #771 与它的评审） — `done`（#2426、#2428） · 未估 · opus · 依赖无（线下；(b)(c) 已做）

1. 原第 2 项"花园小径算可走"拆成三件：(a) 室外走法图：每个相接的可走地面组一张，按步数计量；(b) 围栏当屏障、`garden_gate` 当开口（**先要一次裁定：夹具家族能不能带通行属性**）；(c) **先要一次裁定：** 通向没有连到街道的草坪的门，算不算"进来的路"。
2. Plan JSON 的 `edges` / `input_graph` 可达性忽略 `outdoor`（通向水面的门在那里算入口，在 `describe` 里不算）：并入 RM3.1 后半，或自成一卡。
3. `levelsEnteredFromBelow`（主入口命名）忽略扶梯方向。
4. `W_ROOM_VIA_PRIVATE` 的提示在没有地面层的上层也建议"从室外来一扇门，深度 1"。
证明：每条一条测试。不许：未量就改 digest 表。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** (b) 夹具家族可以带通行属性：`garden_gate` 可通行，围栏是屏障，在目录里声明，不写分支。(c) 图里画了街道或小径、而那块草坪走不到它时，才不算“进来的路”；没画街道的图照旧算。

**实现时的定义（2026-12-25，总指挥认可）。** 街道或小径 = `paving`、`driveway`、`gravel`；画了任何一块就算画了街道，院子里只有 `paving` 露台的图也算。封闭地面上有室外楼梯、扶梯或电梯时，按通着外面算。

**余下（#2388）。** (1) 的 (a) 室外走法图。(1) 的 (b)、(c) 已做：围栏当屏障、`garden_gate` 当开口、走不到街道的草坪不算“进来的路”。

<a id="rm1-3f"></a>

### RM1.3f · RM1.3d 的余项：计量与漂移（2026-11-15 加，出自 #771 评审） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

1. `separateBalconies` 的两两检查在每个竖井到达层上跑 3 遍（每条私密规则一遍），不计量：按层记忆化。
2. `quantities.ts:179` 先提供两两工作、后检查探针上限，超大层报 plan-budget 而不是 too-much-work：调换顺序。
3. `describe().access`（`describe.ts:663-667`）、`analyze/circulation.ts:256`、`lint/rules/circulation-facts.ts:322` 仍直接调 `separateBalconies`：改走 `storeyWalkDigraph`，免得漂移。
4. 工料的余量测试只钉 star30 与 clinic：扫所有已发布示例，或断言 clinic 最大。
5. 记一条抖动（不是缺陷）：`docs-site/e2e/homepage-links.spec.ts:240` "a sheet shows and opens the SAME plan" 在 #771（`60601be6`）上超时 2 次，`main` 上绿。再出现时按 §12 (h) 先把竞态钉住。
证明：每条一条测试；1–3 条的输出逐字节不变。

**余下（#2388）。** (2)：`wallFaceLengths`（`src/analyze/quantities.ts`）仍在查探针上限之前把逐对的工作交给 `admit`；(5)。

<a id="rm8-8c"></a>

### RM8.8c · RM8.8b 的余项（2026-11-15 加，出自 #772 评审） — `done`（#2541；第 8 项归 [RM9.666](#rm9-666)） · 未估 · opus · 依赖 #772（已合并，`bbdc374b`）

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

### RM8.8d · 门偏墙中线 1 mm 时 2D 把门洞画死（核心；2026-11-15 加，出自 #772 评审第 4 项） — `done`（#2385） · 未估 · opus · 依赖无（线下）

现象：门偏离墙中线 1 mm 时，`joinWallSet` 的切口留下 1 mm 的皮，2D SVG 把门洞画成关死的（外面直线穿过），也没有诊断。做法二选一：把开口投到中线上，或报警告。证明：2D 字节恒等测试（不用该形式的平面逐字节不变）。不许：在 3D 里补洞而 2D 不管。

<a id="st-4"></a>

### ST.4 · 块式楼梯可结束在带 `winders` 的四分之一转平台上（2026-11-14 加，RM-D38，#532） — `done`（#2204） · 未估 · opus · 依赖无（2026-11-14 邀请 gerontec，已过七天，由我们做，[RM-D393](rulings.md#rm-d393)）

裁定见 `rulings.md` §6.12 RM-D38，写法见 [RM-D408](rulings.md#rm-d408)：平台要写 `turn left` 或 `turn right`。现象：到 1.61.0，块式楼梯结束在带 `winders` 的平台上仍报 `E_STAIR_PIECES` "must end on a flight"。内容：放宽结尾判定，取最后一级 winder 的后缘作到达边；lint 不需要新概念（`winderGoings` 已把 winder 计为踏步）。若 gerontec 不提 PR，按所有者的话排进下一批，开 PR 时在 #532 贴链接。与 backlog ST.2（行走线画成弦、按弧计）不是同一件事。
证明：`haus_winders.arch` 去掉 560 mm 替身梯段、加上 `turn right` 后作夹具，编译不再报 `E_STAIR_PIECES`；不用此写法的平面 SVG、`describe()`、`lint()` 逐字节不变（字节恒等律钉值）。
不许：改 winder 的画法或几何；改 `winderGoings` 的计数。

<a id="rm8-10b"></a>

### RM8.10b · RM8.10 的小项（2026-11-15 加，出自 #760） — `done`（#2373） · 未估 · sonnet · 依赖无（线下）

1. 滚动路径的测试。2. 实时区域（live region）重复播报。3. 横屏布局。
证明：每条一条测试。

<a id="rm0-7g"></a>

### RM0.7g · RM0.7f 的小项（2026-11-15 加，出自 #753） — `done`（只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

1. 首次使用预算偏松：收紧。2. 索引页首次渲染。
证明：前后路径大小贴进 PR。不许：抬 `compilerPathBudget`。

<a id="rm8-7c"></a>

### RM8.7c · RM8.7b 的余项（2026-11-15 加，出自 #762；2026-12-06 更新，出自 #1198 / #1208） — `done`（只读核实于 1.76.0（2026-12-25）） · 未估 · opus · 依赖无（线下） · 不急，未排期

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

### RM1.2i · RM1.2c 的已知误报（2026-11-15 加，出自 #763） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

"标签点名了房间没有的家具"规则对这四个标签会误报："Painting Studio"、"Spa Suite"、"Table Tennis Room"、"Buffet Area"。内容：为每一个找出读法上的缺口（名词中心语 / 修饰语）并修，或写进豁免并说明。证明：每个标签一对夹具（报与不报）。不许：因此放松 RM-D35a 的读法。

<a id="rm1-1c"></a>

### RM1.1c · 首次接触复测的第二个提示臂（2026-11-15 加，出自 RM1.1a） — `todo` · 未估 · opus · 依赖 RM1.1a（已 `done`）

RM1.1a 只跑了第 1 臂（冻结提示，六份 brief）。内容：第二臂（另一份提示），在同一版本上量，记入 `handoff.md` §6。不许：改第 1 臂的提示或事后重算 N。

<a id="cr10b"></a>

### CR10b · CR10 的余项（2026-11-15 加，出自 #768 评审） — `done`（#2426） · 未估 · sonnet · 依赖无（线下）

1. `test/lint-report.test.ts` 部分同义反复（`cmdLint` 与 `lintReport` 共用 `lintFindings`）：加一条对 CR10 之前输出的字节恒等测试。
2. ~~`lintReport({profile: 拼错})` 静默回落到默认（`src/lint.ts:136` 的 `?? {}`）：库的调用者需要一个 `Diagnostic`。~~ 已做：返回 `E_UNKNOWN_PROFILE`，不跑任何规则（ADR 0032，2026-12-25 修订）；`test/lint-unknown-profile.test.ts` 钉住。
3. `../checker-reach/README.md:135` 的种子只写了一部分（3 个种子里 2 个，5 条 AECBench 检查）。
4. `joint` 标记只证明必要性与无引文：还要求另一把键使其沉默，或一份联合持有的代码清单。
5. ~~README 的"落下"清单（3 个代码）没有测试钉住。~~ 已做：`test/check-set.test.ts` 把清单与推导出的代码逐个比对。
6. ~~引文覆盖审计：凡读规则集数字却没调 `cite()` 的规则（默认列只和 `cite()` 覆盖一样干净；`W_STAIR_TOO_STEEP` 由 m5 发现）。~~ 已做：`test/cite-coverage.test.ts`、`test/cite-coverage-rooms.test.ts` 与它们的缺口清单（10 个代码；只列缺口，没有补引文）。
7. `W_BED_UNDERSIZED`、`W_EXIT_APPROACH_BLOCKED`、`W_LEAF_TOO_WIDE` 可加入检查集的 opt-in 列。
证明：每条一条测试。

<a id="rm3-1c"></a>

### RM3.1c · RM3.1 前半的余项（2026-11-15 加，出自 #769 评审） — `done`（#2403） · 未估 · opus · 依赖无（线下；与 RM3.1 后半一起做更省）

1. 往返缺口示例（`CANNOT_ROUND_TRIP`）：把每处不一致对到所报的被丢子句。
2. 先核 `dim diameter` 能否往返（要一个圆形房间的夹具）再按结果列入范围表。
3. Plan JSON 范围表对照语法的语句/元素关键字表（`src/grammar/tokens.ts`）核一遍。
4. `on <wall> at <pos>` 的 lint 提示在回程变了（`openings.ts:390-394`）而没有 dropped 行，与 `auto id` 不一致：报出或说明理由。
5. 标签摆放的重叠求和顺序（`label-placement.ts:310,344`）在室外重排时可能差 1 ulp：加夹具或对和排序（理论上的）。
证明：每条一条测试。

<a id="rm0-10"></a>

### RM0.10 · 小件：工具与 schema 的余项（2026-11-15 加，出自 #750、#758、#753 的报告） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

1. `OpenPlan3D` 的 id 映射。
2. ~~`scripts/backlog-archive.mjs` 改写了 10 个标题（缺陷；与 RM0.6 同源，先读那张卡）。~~ 已由 #1055 随 RM0.6 修好（已规范的 `note`/`decision` 标题原样保留）。
3. lint-rules schema 的 `v1` 声明。
4. ~~`Scene3D` 占位 `$id` 与镜像副本。~~ 已做：`$id` 为 `https://archlang.uk/schemas/scene3d/v0.schema.json`（`v0` 是草案），`test/schema-ids.test.ts` 钉住。
证明：每条一条测试或生成器的漂移检查。不许：手改生成物。

<a id="rm0-11"></a>

### RM0.11 · 发布链的三处小毛病（2026-11-15 加，出自 1.62.0 的发布与 #766、#776、#777、#778） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

1. 夜间的 `npm audit signatures` 在版本号提交上报 ETARGET（根包的版本还没上 npm），每次发布都开一张 ci-red（#766、#776）：根版本不在 npm 时把这一项记为"预期"，不算红。
2. ~~`check:quick` 在只改 `package-lock.json` 时 biome 报错（它只收到一个被忽略的文件）：没有可检查的文件时跳过 biome。~~ 由 backlog SR.8 做完（#1154，`--no-errors-on-unmatched`）。
3. 兼容检查只对比已发布版本，所以新导出的问题发布后才暴露（#778）：`release-check.md` 第 6 项加一步，在版本号 PR 上用本提交打的 tarball 当"旧"侧再跑一次 `compat-check`（应零发现）。
证明：每条一条测试或一次演示运行。不许：放宽兼容检查的规则或加豁免。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 第 1 条：只豁免“根包自己的版本还没上 npm”这一种 ETARGET，并在日志里写明；别的包、别的错误照旧算红。

#### 发布 1.61.0 · 约 01-05 · 1 日

线上合并项切一个 minor（发布由协调者定，RM-D470），步骤同 RM0.3。RM1.1b 量的就是它。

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

### CRF1 · 洞口旁的墙段合并（内容见 `../checker-reach/README.md`） — `done`（#2431） · 与 RM7.2 合计 6 日 · opus · 依赖无 · **线下首位**

赶得上就进 1.61.0，否则进下一个 minor。CR8 的网格单元切分让洞口旁的墙面碎成多段：合并共线相邻段，且保持转动不变。v1 把它放在 RM1.5a；v2 把它提到 RM7.2 之前，因为它会改变墙段的切分，RM7.2 公开的段要在它之后才稳定。若它改变 `describe().derived_walls`，按分析修正论证并逐图列出，不按绘图修正。

证明：等变预言机（D4 帧）在语料上零差；SVG 与 `describe()` 的字节变化逐图列出并解释。

不许：碰 M.9/PS0.26；为了合并而构建墙体接合。

<a id="rm7-2"></a>

### RM7.2 · `describe --facts walls`（#681） — `done`（#2426） · 与 CRF1 合计 6 日 · opus · 依赖 CRF1、冻结期的 `walls-facts.md` · 线下首位（紧接 CRF1）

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

### RM1.2b · 行家规则，有效性与声明 — `todo`（#2428、#2431 合了一部分） · 9+ 日 · opus · 依赖 RM1.2a、PS7.9、RM1.6a；`[语法]` 第 3、4 条

**本轮边界**　只调整未开工部分。第 2 条保持完成。路径、连通和输入有效性先单独验证，地区条款、偏好排序由外部解释。现行承诺照做，新增阈值、语法和默认警告要带独立缺口与既有授权。不以一种住宅偏好替所有项目决策。

1. **第二疏散口**：与 PS2.16（拟议的 `W_INNER_ROOM`，UK）合并为一张。先建 M.16 的 egress 事实为 opt-in `describe --facts egress`（支配点、门不相交的第二路径），这是该事实的第一个消费者；再加 advisory W，只对 `uses` 为居住且满足读过的条文条件的图。条文只取读过的文本：Approved Document B 第 1 卷（`S-full` 第三方全文副本可接受，写明版本）；读不到则本条 `parked`。`examples/studio.arch` 的内房读法（#683）在这里判。
2. **湿区叠放**：不做默认 W（不叠放是合法的，且语言没有"管道墙"事实）。做两件事：`score --taste` 加一条 `A_*` 建议行（跨 `level` 的湿房间投影不重叠）；`docs/edit-one-room.md` 或 keep 文档加 `keep stacked` 的配方。跨层墙检查只经 `keep stacked`（iron-laws）。
3. `[语法]` **作者自报的场地约束，走 `keep`**（RM-D5）：`keep site setback front 5m side 1.5m rear 3m`、`keep site coverage max 40%`、`keep site far max 1.2`。三个新的 `keep` 度量进 PS4.9 的卡位，默认 advisory 等级（作者可写 `hard`），触发现有 `W_KEEP_VIOLATED`，**不新开 W 码族，不给 `site` 加字段**。`front/side/rear` 按 `site.street` 给地块边分类；coverage 读外壳投影，FAR 读各 `level` 的毛面积（ADR 0027 口径，算不准的层省略并说明）。事实模块 `src/analyze/site-metrics.ts` 与 DS3 共用，谁先做谁建。同 PR 在 `../drawing-set/README.md` 加一条 D 记录：作者声明的 `keep` 不是 D5 说的"指标判限值"，D4 不动。
4. **（v2 加）**`[语法]` **作者写出的窗可开启值**：只收作者值，不按窗种猜（§4 不做）。写成毫米的净宽与净高，或比值，拼写由 `gen:*` 闭集定；不用 `m2`、`area`（T6）。`fixed` 窗写了可开启值要有诊断（E 或 W，在 PR 里论证）。它是逃生窗"通过"与豁免判断的前提（`DEFERRED_PROFILE_NUMBERS` 里的逃生窗数字），拟议的 `W_INNER_ROOM`（PS2.16，今天 `src/` 里没有这个码）报失败不需要它。

证明：§0 规则卡门禁；第 3、4 条另加各自的字节恒等律与 `gen:*`；`keep` 的 hard/soft/advisory 三档各一个夹具；第 4 条：不写可开启值的图字节不变。

不许：写"符合/不符合某规范"；第 3 条做任何求解或建议数值；给 `site` 加辖区名或新字段；第 4 条按窗种给默认值、用 `m2`/`area`、在没有作者值时给出"通过"。

**MF1 · 精确净宽**（卡与状态在 `../math-foundations/cards.md`；在本计划排在这里：3 日 · opus · 依赖 RM1.1a）

排在 RM1.1a 复测之后：它会移动 lint 的宽度结论，冻结期量的检查器不能刚变过。

**余下（#2428、#2431）。** 第 1 条的事实已做（`describe --facts egress`），advisory 警告仍等条文原文，暂停，`examples/studio.arch` 内房（#683）的措辞随它；第 3 条由 [RM9.9](#rm9-9) 交付（ADR 0038）；第 4 条（窗的可开启值）未做。

<a id="rm1-7"></a>

### RM1.7 · 转身空间检查 — `done`（#2424） · 未估（报告 A 估 M） · opus · 依赖 MF1、RM1.6a

**本轮边界**　先用外部脚本在净地面扣除障碍，分别测可用区域、缺件与不确定性。给两套假定直径做边界反例。可从公开事实可靠求得则止于样例。必须回核心的缺口只评估通用几何。新增地区规则另议。旧案的读原文、预算和不退化要求保留。

若外部实验证明缺口并另获批准，再评估在无障碍 profile 加转身空间检查。原设想为房间减家具的最大内切圆，对照核过的条文值。复议时先定三件事。
1. 条文读原文：ADA 304.3.1、AD M M4(3)（drawing-set D13；调研包标的 `[V]` 不算数，要自己读）。核实等级进 RM1.6a 的平行表。
2. `accessibility-advisory` 在 `finish` 的 never-worse 比较集里（`STRICTER_PROFILES` 只排除辖区 profile，`src/finish.ts`）：新规则要么让 `finish` 学会它，要么另开一个不进比较集的 profile。在 PR 里写明选哪一种，并列出 `finish` 输出在语料上的变化。
3. 步数记账：几何计算先向步数计量记账（`MAX_EVAL_STEPS`），并给出 `finish` 每个候选多出的成本（engineering-health 06-F3：`finish` 1,500 个房间已用 4.6 s）。

证明：§0 规则卡门禁；`finish` 的 never-worse 律在语料上仍成立；预算是计数不是时间。

不许：用时间做限制；把调研包目录里的数直接写进规则；让 `finish` 的输出在没有论证的情况下移动；写"合规"。

**结果（#2424）。** 止于核心以外的样例（`tools/`），不进 lint。

#### 其余（线下，有余量才做）

CR12、RM2.2、CR9（只在 OpenPlan3D 导入有使用迹象或有人来问时做）、RM1.3b、RM1.5a 余下部分、RM2.3、RM4.2、RM3.4、RM5.2、RM1.5b、MF5、MF8、MF10、RM4.4。CRF3 并入 RM1.5a；CRF12 并入 RM2.3。MF6、MF11、CRF7 是执行者空档时做的小件。

**CR9 · CR12**（卡在 `../checker-reach/README.md` §3"第 C 批"）：CR9：OAS 导入 + OpenPlan3D 导出，建在 RM3.1 上；只在 OpenPlan3D 导入有使用迹象或有人来问时做。CR12：conformance 语料 100 例，第一条法则就是 RM3.1 的往返律。

<a id="rm2-2"></a>

### RM2.2 · `arch diff` — `done`（#2434） · 2 日 · opus · 依赖 AF14 的编号对照，复用 RM9.46 的面积词表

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

### RM1.5a · 确定性泄漏第一批（余下部分） — `done`（#2431） · 未估（v1 含 CRF1 时估 3 日） · opus · 依赖无

CRF2（房间投票和依赖输入次序）、J16 的 `relocateLabels` 次序、CRF3（`W_FURNITURE_ON_VOID` 消息里的坐标随帧变化，改成相对房间的说法）。CRF1 已移到 RM7.2 之前（见上）。

证明：等变预言机（D4 帧）在语料上零差；打乱输入次序的 digest 零差；SVG 字节变化逐图列出。

不许：碰 M.9/PS0.26。

<a id="rm2-3"></a>

### RM2.3 · 编辑模型补全 — `done`（#2434、#2453） · 4 日 · opus · 依赖 RM2.2

PS4.6/4.7（impact 键控：重复语句里 `preview --review` 不画环；impact 解析绑定）、PS4.8（组件内 `keep`）、PS4.10（`keep` 过 Plan JSON 与 MCP：Plan JSON 带 `keeps`，MCP `validate` 报 `W_KEEP_VIOLATED`）、CRF12（`impact --lock --json` 的顶层 `ok` 与 `lock.ok` 不一致）。PS4.9、PS4.12 留在 plan-soundness。

**定位验收（PS4.6）。** 同一语句生成两份实例、两层有相似房间、删除旧构件各测一例。诊断只圈定正确楼层的正确实例，删除只查旧版。无法唯一定位时列出范围和原因，不圈错副本。`held` 仅指依赖已变而自身保持的对象，不能替代 AF13 的锁验证。

不许：`solve`（PS6.1 parked）；`keep locked`（B2）。

**已做（#2453）。** PS4.6 其余、PS4.7、PS4.8、PS4.10；CRF12 随 #2450。#2434 留下的四件小事也在内：室外块的自动 id 按编号配对；`coverage.elements.not_read` 漏了楼层的 `height`、`clear`、`slab`；两个实例推出来的外墙同名；两稿共有的错误 `impact` 只计数不列出。

<a id="rm4-2"></a>

### RM4.2 · 图纸第二批 — `todo`（#2429、#2472、#2476、#2489 合了一部分） · 8 日 · opus · 依赖 RM4.1、PS7.9；`[语法]` 仅 `schedule fixtures`

U.9（净尺寸：房间面对面尺寸作为 `dims auto rooms` 的可选项）、D.9（楼梯上的厚度标注）、PS2.39（自动尺寸落在房间地面）、J18（PDF 地面平涂；DXF 径向尺寸与带套开洞块）、D.5（DXF hatch 原点/缩放）、U.18（playground PDF 改矢量：**只允许浏览器内懒加载的矢量后端**；不许 Worker 端生成，那会上传每张图，违反 CR-D4/CR-D6 与托管法则）、`[语法]` `schedule fixtures`（按房间列家具/洁具家族、数量与作者给的 `label`，派生自 `describe().furniture`，与 `schedule rooms` 同格式；不含灯具；这是 U.4 的 label 在图纸上的唯一出口，RM-D6）。可拆成两张 PR。

不许：给 `schedule` 加手填列；改标题栏（D.7 之前）；playground Worker 加路径。

**余下。** 已做：DXF 的带套开洞块、演练场的矢量 PDF（#2429）。D.5、D.9 与 J18 的 PDF 地面在 `main` 上已不成立，#2472 补了测试；DXF 的径向尺寸照 J18 与 [RM9.370](#rm9-370) 保持现状，等有名有姓的接收方。未做：`schedule fixtures`、U.9、PS2.39；会动默认图的先列出再定。

**余下（#2476）。** `schedule fixtures` 已做；只剩 U.9 与 PS2.39。

**U.9 已合（#2489）。** `dims auto rooms clear` 在矩形房间的面积下印出净宽 × 净深，读不准的一律不印并报 `W_DIM_ROOM_CLEAR`。墙厚数字落在房间地面上的问题在 RM9.621。

<a id="rm3-4"></a>

### RM3.4 · 英尺英寸显示 — `dropped`（按 RM-D196 合入 RM9.8b，沿用其标注与格式化验收）

<a id="rm5-2"></a>

### RM5.2 · CLI 日常 — `done`（#2417） · 3 日 · sonnet · 依赖 RM5.1

U.15 `arch doctor`（Node 版本、可选依赖、字体、`arch` 别名 bin 的 U.19）、U.16 第二套起手模板（`arch new --template remodel`，与 CRF11 的起手同源）、U.8 `compile --json=brief` 可选瘦身（**不改默认**：`compile --json` 的形状是代理契约，ADR 0015）。VA.4 `--theme` 已于 2026-11-11 移到 RM8.4（第 8 轨，阶段 D），本卡不再做。同 PR 在 `docs/cli-reference.md` 顶部加一段"动词边界"（`validate` 对 `lint`、`describe` 对 `takeoff`），把 28 个动词按阶段分组列出；不设动词数上限。MCP 工具分组在阶段 F。

不许：改任何现有动词的默认输出。

<a id="rm1-5b"></a>

### RM1.5b · 确定性泄漏第二批 — `done`（#2431） · 2 日 · opus · 依赖无（M.9 已由 RM-D135 裁定：向远离零舍入，由本卡实施）

M.9/PS0.26（吸附舍入半值远离零，镜像等变）、E.11（浮点平移改事实）、PS0.27（`1e30` 词法为一个 token；它是词法形式，带字节恒等律）。

证明：等变预言机加平移轨道。会动输出，PR 列全。

<a id="rm4-4"></a>

### RM4.4 · Daniel 明说未做的项 — `todo` · 未估 · opus · 依赖无（触发见下）

**本轮边界**　保留原触发。先对照旧号与主线，已支持的不重复做。尺寸、遮挡、计数和丢失可独立复现就分诊，浴室家具组合、风格或作者简写先试外部方案，不能整包升入语言。

bobsch-io 在 #362–#370、#405 里明说未做的项（排序依据就是这些 issue 里已有的文字），可拆成多张 PR：
- #364：`place` 组件内的房间不被 `finish` 装家具；
- #367：小房间里的长房名没有引线，也不在词内断行；
- #369：`takeoff` 按窗类型计。窗扇开启弧先由 [RM9.412a](#rm9-412a)（与 #1575 C4 合并）做离线验证；默认出图要不要画这道弧，仍留在本卡，RM9.412a 完成不算关闭。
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
- RM8.11 · T0 部件工具：放样的补全与超椭圆截面（借鉴 sand3d 的思路） → done (lab)

<a id="rm8-12"></a>
- RM8.12 · 起居、卧室家具细部 → done (lab)

<a id="rm8-13"></a>
- RM8.13 · 厨卫家具细部 → done (lab)

<a id="rm8-14"></a>
- RM8.14 · 材质与明暗（RM-D94） → done (lab)

---

## 阶段 F · 批次 D（2027-01-10 起）：按证据重排

（RM-D27 之后 2027-01-10 是参考日期：本阶段的卡依赖满足就开工，不等这一天。）

- RM6.1 · 剖面所需的两个事实 → done (lab)

<a id="rm6-1c"></a>

### RM6.1c · `skills/archlang/SKILL.md:323` 仍写 "sliding-family-only"（2026-11-12 加，出自 #714） — `dropped`（前提不成立；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

#714 把 spec 的门行改成按种类的派生表（`DOOR_KIND_CLAUSES`）；`skills/archlang/SKILL.md` 第 323 行仍写 "`slide`/`open` are sliding-family-only"，而 barn 与 bifold 也接受它们。内容：照 `DOOR_KIND_CLAUSES` 改这句（用 `gen:*` 的真源，不手抄），生成的副本由生成器重生成。不许：手改生成副本。

<a id="rm6-1b"></a>
- RM6.1b · 3D 读 `slab` → done (lab)

<a id="rm6-1d"></a>

### RM6.1d · RM6.1 的评审余项（2026-11-12 加，出自 #721） — `done`（#2403） · 未估 · opus · 依赖无（线下）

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

### RM7.1 · 无障碍与性能 — `done`（#2429、#2467） · 4 日 · opus · 依赖无

A.6/A.7（CLI `--accessible --annotate` 与 MCP 对应参数）、A.1（`dims auto` 文本的朗读）、A.3（朗读标题不引 id）、PG.1（playground 房间键盘可达）、PG.2（按形状而非 bbox 命中，"shape, never bbox"）、PG.3（事实行不抖动布局）、4.1（拼接 3× 性能，字节零动）。

证明：axe 零新增；4.1 的 bench 在 CI 上跑，本地不跑。

**已做。** A.1、A.3、A.6、A.7（#2429），PG.1 到 PG.3 更早。4.1（#2467）字节不动，拼接只快 1.02 到 1.18 倍，**没有达到 3 倍**；剩下的开销在哪里写在 `docs/backlog.md` 4.1。没有新的证据不再追这个数。

#### 阶段 F 的其余候选（不排序）

波次 2′ 线下没做完的卡；剖面本体（DS12 → DS13，在 `archlang-3d`）与 MF17–MF19；MF12、MF14、MF15（等 MF-D3(b)）；NZ/AU advisory profile（带 RM1.6 的出处）；`lint --brief`；FLOORA 导入；Cron 巡检；Workers AI 读图探针设计；#344；DS3–DS9；CRF4、CRF6、CRF8；IFC 下游包（只在触发后）；MCP 工具分组（工具数到二十个以上再议，今天 11 个）。

第 8 轨的候选（不排序）：3D 坡屋顶（backlog 3D.4，先写设计）；窗帘与吊灯、吊扇等挂顶物（MF14、MF15，等 MF-D3(b)）；新家族第二批；家具转到斜墙（backlog 5.6）；预览图的 CJK 字体（CRF9，仍 parked，见下表）；实时查看器的抗锯齿（MP7 之后）。

---

## 第 9 轨 · CI 吞吐（RM-D37，2026-11-14 加；出处与重开条件见 `archlang-lab/plans/ci-throughput-research.md` §10）

不挡也不被任何产品卡挡。**不是第三个执行者：** TP 卡在核心车道两张卡之间占用核心执行者的位置（RM-D22 的两个执行者不变），一次一张。TP1、TP2 是 high 层级（脚本与工作流），评审后由协调者判断合并。

- TP1 · `npm run sync:main`：同步 `main` 时机械地解掉记录与生成物冲突 → done (lab)

<a id="tp1b"></a>

### TP1b · `sync:main` 的余项（2026-11-14 加，出自 #754 的评审） — `done`（#2541；(b) 归 [RM9.665](#rm9-665)） · 未估 · sonnet · 依赖无（线下）

(a) 重点清单的 import 关联看不到被删除或改名的模块（`scripts/nearest-tests.mjs` 只解析存在的文件）：main 删了 PR 引用的模块，或反过来，要列出来（CI 的 typecheck 会挡住，所以是线下）。(b) `test/sync-main.test.ts` 在 Windows 上约 22 s（每例 30 s 超时）；若 `Windows tests` 的某一片因它变成长杆，把集成用例并成更少的仓库。

**余下（#2376）。** (b)。另：`sync:main --json` 的清单不标 `[deleted]`；`check:quick` 挑最近的测试时不知道被删的文件。

- TP2 · Playground E2E 拆三个 job；Node 18、Node 20、Windows 在 `main` 上各分三片 → done (lab)
- TP6 · `test/sequencer.ts` 给记录为 0 秒的文件一个最小成本（2026-11-14 加，出自 #755） → done (lab)

<a id="tp3"></a>

### TP3 · E2E flaky 记账 — `done`（#2539；余项归 [RM9.665](#rm9-665)） · 0.5 日 · sonnet · 依赖 TP2（线下）

`scripts/playwright-flaky.mjs` 的结果在每次 E2E 运行上传为产物；夜间汇总近 14 天，一个用例在 14 天里重试才过 ≥3 次就开 issue（标签 `flaky`），附运行链接。证明：用一个重试才过的 JSON 夹具测汇总逻辑。不许：用重试或调大超时把它压掉。

<a id="tp4"></a>

### TP4 · `main` 因合并而红时自动开回滚 PR — `dropped`（RM-D137 撤销：分支保护 RM-D116 与列车已挡住红 `main`） · 1 日 · opus · 依赖所有者建一个 GitHub App 或细粒度令牌（`GITHUB_TOKEN` 开的 PR 不触发 CI）（线下）

只数**合并造成的事故**：重跑能过的、或红在安装步骤（如 apt 的 "Install Chromium system deps"）的不算。基线：2026-11-10 → 11-14 一起（#703 带进 Node 18 上的 `toReversed`，#701、#706 的推送也红在它上面，#705 报警、#708 修复）；同期 11-11 红在 apt 安装步骤上约 7 小时的那次不算。触发（`archlang-lab/plans/ci-throughput-research.md` §10）：连续两周每周超过两起，或一起事故让 `main` 红超过 2 小时。触发前不做；自动回滚只对"上一次绿到这次红之间只有一个合并"的情形。

<a id="tr1"></a>

### TR1 · 列车脚本加固（2026-11-15 加） — `done`（#2543） · 未估 · sonnet · 依赖无（线下）

`scripts/merge-train.mjs`：(a) 对幂等的读操作有界重试 `gh` 的瞬时错误（HTTP 5xx、超时）——`--land --wait` 曾因一次 502 退出，重跑即过；(b) 更安静的 `--wait`（现在每 30 s 打印所有未完成的检查）；(c) 撤回一个钉的办法（固定首行如 `withdrawn <sha>`，最新的算数）；(d) 在 Linux/macOS 上，工作树状态检查在 `node_modules` 链接被解除之前跑；(e) 一个 run 的 `pull_requests` 为空数组被读成"还没有 run"；(f) 仅低层级豁免是按成员分层，不是按列车自己的 diff；(g) "已评论"标记是纯前缀匹配；(h) `--sync`（把动过的 `main` 合进已有列车）对"放弃再重建"。不许：放宽 `--land` 的任何一项拒绝条件。

**余下（#2376）。** (d)、(f)、(h)。评审另记：写在列车上的 `withdrawn` 不算成员的撤回；`merge-train.mjs:284` 的 `forbidden` 漏 `-fbody=x`、`-Fbody=x` 和 `--input=file`；挂住不返回的 `gh` 调用没有时限。

<a id="tr2"></a>

### TR2 · 证明加固（2026-11-15 加） — `todo`（#2372 合了一部分） · 未估 · sonnet · 依赖无（线下）

(a) `commits/{sha}/pulls` 滞后时，按头分支查找兜底；(b) 守卫测试用子串匹配步骤的 `if`：改为精确白名单，并要求每个非聚合 job 要么是标记 job、要么没有步骤 `if`；(c) 已证明的 push 不会重填 `main` 作用域的 Playwright 缓存——由夜间任务预热；(d) `scripts/release-guard.sh` 只查 10 个必需名里的 7 个（缺 `3D package (check:3d)`）。不许：让证明在存疑时通过（保持 fail-open 即"存疑就全跑"）。

**余下（#2372）。** (c) 与 (d)。

- TR3 · 记录类合并在 `main` 上的判定（2026-11-15 加） → done (#1329)：记录类 push 略去平台腿，Node 22 一腿整条照跑（RM-D164）；条件 (d) 只对直接的 `before` 成立（见 TR26）

<a id="tr4"></a>

### TR4 · 守卫（2026-11-15 加） — `done`（#2407） · 未估 · sonnet · 依赖无（线下）

(a) 钩子漏掉 `npm --prefix … run e2e`、`npm run -w <ws> e2e`、`npm -ws run e2e`、`npx tsx …/scripts/e2e.ts`；(b) `test/e2e-shards.test.ts` 抓不到参数写错：每个 job 加一次 `--list` 计数检查，与不分片的 `--list` 对账；(c) 它的子串检查应把过滤器当正则。

<a id="tr5"></a>

### TR5 · 合并列车排队超过一分钟时，找出等待发生在哪一步 — `todo`（[RM-D137](rulings.md#rm-d137) 的触发已到） · 未估 · opus · 依赖无（线下只读）

**触发。** 一次列车运行中，作业排队中位数超过 60 秒。2026-12-30 UTC 的 [#2698](https://github.com/ChanMeng666/archlang/actions/runs/52667773027) 为 254 秒，[#2701](https://github.com/ChanMeng666/archlang/actions/runs/52676609603) 为 408 秒。两次各有 49 个成功作业，另有一个跳过。此前八次成功列车各为 7–8 秒。Windows 已分七片，不能再当作新方案。

**交付与验收。** 从 `ci.yml` 的 `pull_request` 运行取 `train/` 分支。用各次尝试自己的作业记录，按作业 `started_at - created_at` 逐次算中位数。跳过、取消、重试、缺时间和失败单列。先复算上述两次和[正常对照](https://github.com/ChanMeng666/archlang/actions/runs/52624727884)，再取最近十次完整列车。按运行器系统列样本数、超过一分钟的数量、峰值并发和重叠工作流。区别前置步骤未结束、排队和实际执行，指出哪段等待拖后了最后一项必需检查。

对照同等负载下合并小作业和错开运行的估算，保留各平台和测试覆盖。证据不足或没有可消除的等待就交复测记录。沿用 [TR25](#tr25) 的复核安排。这里只交分析，不改工作流、并发、合并规则或门禁。

- TR6 · 复测（2026-11-15 加，取代 TP5） → done (lab)
- TR7 · finish 拆分之后的文字（2026-11-15 加） → done (lab)

<a id="tr8"></a>

### TR8 · 本地门禁的残余（2026-11-15 加，出自 #795 的最后一轮评审） — `dropped`（旧门禁已不在；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

`docs/agents/commands.md` 里过时的算出来的数（19 个扫描器、7.5 秒）与 `scripts/check-quick.mjs` 头注释的笔误已由 #806 改好（已在 `origin/main` 上核对）。仍开着：

(a) 源码树扫描器的判定：数任何带引号的 `"src"`（误判 `dataset` 4.3 s、`docs-page-meta`、`docs-sync-list`），不跟随辅助函数（漏掉 `test/sync-main.test.ts`），没有 `packages/` 根（漏掉 `test/workspace-seams.test.ts`）；(b) `test/gate-select.test.ts:80` 拼出一个字符串，被 import 图的正则读成对 `src/index.js` 的 import（使 `module-map.md` 与 `test/INDEX.md` 的 importer 数各多 1）；(c) 额外文件总数加一个 25 的上限；(d) 在空闲的机器上做一次成对计时：同一个一行的 `src/` 改动，分别用 #795 之前与之后的 `origin/main` 的门禁（现有只有负载下的 136、319、119、252 s，估计 30–35 s，置信度低）。不许：把 `typecheck:all` 或构建放回门禁。选择重放的工具在私有 `archlang-lab/scripts-research/gate-replay/`（脚本与 17 份记录下来的改动集；2026-12-22 从本机 `claude-kept` 移入）。

- TR9 · 合并机器的风险层级（2026-11-16 加） → done (lab)
- TR10 · 列车与同步命令的许可（2026-11-16 加） → done (lab)

<a id="tr11"></a>

### TR11 · 发布与夜间机器的风险层级（2026-11-16 加，出自 #811 的评审） — `done`（#2237） · 不需所有者裁定（下一位协调者判断） · 依赖无（线下）

按 TR9 的同一逻辑，有意留在 medium 的候选，因为它们是发布或夜间的机器，不是合并机器：`scripts/release-guard.sh`（发布门；它只查 10 个必需名里的 7 个，那一项归 TR2）与 `scripts/playwright-flaky.mjs`（夜间用 `--fail-on-flaky` 卡门）。判断：要不要升成 high（改 `scripts/risk-tier.mjs` 的 `RULES`、`test/risk-tier.test.ts` 与 `docs/agents/commands.md` 第 0 步，高层级 PR）。

- TR12 · 推之前预看语料摘要（2026-11-19 加，出自 TR6） → done (lab)

<a id="tr13"></a>

### TR13 · 最后一次推之前先同步 `main`（2026-11-19 加，出自 TR6） — `done`（只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

TR6：生成物漂移与 backlog 索引过时的红（rr24、rr9、ev7、co1、rm9.2、af3）都是 `main` 在 PR 底下挪了。做法：执行者的简报与 `docs/agents/commands.md` 写明“最后一次推之前 `git merge origin/main` 并跑 `gen:all` 里改动涉及的生成器”；或者让 `check:quick` 在分支落后 `origin/main` 时提示。另记：§13.2 量到 2026-11-17 后 30 个合并只有 2 个走列车，直接合并让部署多等约 9 分钟（`main` 红率仍为 0）；要不要回到“代码 PR 走列车”，由下一位协调者判断。

<a id="tr14"></a>

### TR14 · Actions 缓存不超上限（2026-11-19 加，出自 #963 评审） — `todo`（#2423 合了一部分） · 未估 · sonnet · 依赖无（线下）

仓库缓存 10.46 GB / 10 GB，41 项；`main` 上 14 个 `codeql-overlay-*` 占 5.3 GB，挤掉 Playwright 与 apt 缓存（夜间的 `playwright-all` 已经被重建过一次）。做法：定时 job 用 `gh cache delete` 只留最新 1–2 个 overlay，或关掉 CodeQL 的 overlay 缓存。验收：一周后缓存总量低于 8 GB，`apt-debs-*` 四组都还在。

**余下（#2423）。** npm 缓存只在 `main` 上存，CodeQL 不存 TRAP。验收改为 2027-01-02 起读一次缓存总量。

**读数（2027-01-02）。** 共 9.98 GB、59 项，四组 `apt-debs-*` 都在。没有低于 8 GB，卡不关。

<a id="tr15"></a>

### TR15 · 分片平衡的残余（2026-11-19 加，出自 #965 第二轮评审） — `done`（#2541） · 未估 · sonnet · 依赖无（线下）

(SF1) `test/gate-select.test.ts` 的 ×1.3 钉只取 {1, 1.3} 两点，而 dataset 与 docs-fences 在 ×1.24–1.27 处不单调；五棵树的期望列表漏了 dataset；中位数刷新后 ×1.3 那行可能变红。(SF2) 低于 1 s 的免费扫描器在 `TREE_MAX_FILES=30` 的上限下能把 ≥1 s 的专门扫描器挤出去（五棵树已有 30 个候选）。(N1) 改 `examples/` 时漏选 `no-duplicate-helpers`，下次刷新表格前一直如此。(N2) 只改测试也会跑 `new-families-byte-identity`（19.7 s）。(N3) `scripts/gen-test-durations.mjs` 对 `--median` 只给一个运行、给父目录、`--drop` 用反斜杠、`-o` 与输入同名、缺一片，都不报错。(N4) 夜间的耗时上传没有 `continue-on-error`，失败会跳过漂移检查。(N5) 表头写 729 个文件，实为 684。(N6) `gate-select.test.ts` 在 describe 时做的工作（16.4 s，对比 8.5 s）。

注：#1328 把 ×1.3 那一组用例改为读冻结的夹具，SF1 里“刷新后那行变红”一项已除；其余仍开着。

**余下（#2372）。** SF1、SF2、N1、N2、N5、N6。

- TR16 · `main` 红时拒绝合并（2026-12-10 加） → done (#1326)：列车与 `gh pr merge` 钩子在 `main` 最新一次已完成的 push 运行失败时拒绝合并，须声明覆盖；读不到就放行（fail-open）
- TR17 · 本地门禁提速与执行者等待协议（2026-12-10 加） → done (#1327)：单进程 `check:drift`、感知测试的 `driftWanted`、`check:quick EXIT=` 行、重锁 5 s 重试、执行者等待协议
- TR18 · 生成索引稳定化（2026-12-10 加） → done (#1328)：三份生成索引每个输入一行、不含整树计数；`test/gate-select.test.ts` 的冻结夹具用例；刷新时的预算检查（TR19 把它接进 CI）

<a id="tr19"></a>

### TR19 · CI 里的耗时预算检查（2026-12-10 加，出自 #1328） — `done`（#2372） · 未估 · sonnet · 依赖无（线下）

在 `Node 22 checks` 里加一步仅供参考的 `node scripts/gen-test-durations.mjs --check`。现在它只在有人用该脚本刷新表格时才跑：两份播种行的文本合并、或没有行的新测试都会绕过它；失败时表格仍被写出。不许：让这一步挡合并。

<a id="tr20"></a>

### TR20 · `gen-test-index.ts` 的 import 扫描（2026-12-10 加，出自 #1328） — `done`（#2248） · 未估 · sonnet · 依赖无（线下）

注释/夹具过滤在同一行更早出现任何引号时就跳过匹配，于是 `it("x", async () => { await import("../src/a.js") })`、懒加载 import 的对象字面量、`/* c */ import … from` 会被丢掉。改为仅当更早的引号仍未闭合时才跳过，并在 `test/test-index.test.ts` 钉这三种形状。现有文件没有这些形状。

<a id="tr21"></a>

### TR21 · `gate-select.test.ts` 自带期望（2026-12-10 加，出自 #1328） — `done`（#2248） · 未估 · sonnet · 依赖无（线下）

该测试从被测脚本的 `BUDGET_PICKS` 读期望；给测试一份自己的副本，删掉脚本里的一个选择就会使测试变红。

<a id="tr22"></a>

### TR22 · `check-drift` 断言产物是文件（2026-12-10 加，出自 #1327） — `done`（#2248） · 未估 · sonnet · 依赖无（线下）

`scripts/check-drift.ts` 按名字精确比较产物；断言每个 `GENERATORS` 的产物都是文件（目录项或大小写之差现在永远不会报成漂移）。

<a id="tr23"></a>

### TR23 · `direct-run.ts` 进 high 层级（2026-12-10 加，出自 #1327） — `done`（#2237） · 未估 · sonnet · 依赖无（线下）

`scripts/risk-tier.mjs` 给 `scripts/direct-run.ts` 一条 high 规则：每个生成器的“导入即跑”守卫都靠它，`isDirectRun` 若返回 false，`gen:*` 会无声地什么都不做。改 `RULES` 与 `test/risk-tier.test.ts`。

<a id="tr24"></a>

### TR24 · 脚本注释的纠正（2026-12-10 加，出自 #1327） — `done`（#2248） · 未估 · sonnet · 依赖无（线下）

`scripts/gate-select.mjs` 与 `scripts/check-quick.mjs` 的注释把 `gen:test-index`、`gen:surface` 称为读测试代码的生成器；`gen:workspace-seams` 也读 `test/workspace-seams.allow.ts`；`GENERATOR_READS` 还匹配 `.cjs`/`.cts`，没有生成器读它们。只改注释与该匹配。

<a id="tr25"></a>

### TR25 · 吞吐改动之后的复测（2026-12-10 加） — `todo` · 未估 · sonnet · 依赖 TR16–TR24 合并后满七天的合并记录（线下）

对照协调者在这些改动之前取的基线（不在本仓库），读运行，读到之前不下任何结论：产品代码 PR 首次 CI 运行的红率（原 40%）；漂移红的 PR 运行数（原 25 天 32 次，多为 `module-map.md`、`backlog-index.md`、`test/INDEX.md`）；无关 PR 上 `test/gate-select.test.ts` 的红（原 8）；通过的 `check:quick` 的墙钟（中位 181 s；长杆是它的 vitest 一步，不是漂移）与代理对门禁日志的睡眠轮询；每个产品 PR 的与 `main` 同步合并数（原 1.25）；定律 3 的免读用了几次（没有对列车头新读一遍就落地的列车数）；`main` 上红连续的长度（曾一次 13 个 push、19 小时）。RM-D167 的触发数也在这里读：每个产品 PR 的同步仍多于一次，或有列车因记录合并挪了 `main` 而重建。另按基线同样的口径报漂移红的 PR 运行数（基线 32 次、32 个 PR）及其中该 PR 第一次运行的子集（基线 17），各按 `module-map.md`、`backlog-index.md`、`test/INDEX.md` 分开（基线 15、12、11；RM-D172 的触发数）。验收：数字，读自运行。 另按层级与种类（第一轮、后几轮、合并头重读）报评审产出，连同评审的模型（RM-D177）。

<a id="tr26"></a>

### TR26 · 记录类运行沿链回到最后一次完整运行（2026-12-10 加，出自 #1329） — `done`（#2829，收尾 #2831） · 未估 · sonnet · 依赖无（线下）

记录类运行在开头与结尾读最近的一个一阶父祖先（其 push 运行是完整运行或列车证明过的）的最新一次尝试，不只读直接的 `before`；`main-red.yml` 在该锚点运行仍红时，不应在记录类运行上关 issue（今天任何绿的 push 运行都关，不看是哪个提交）。不要改 `judgeMain` 来做这件事：撤回的那次尝试让 `gh run rerun <失败运行> --failed` 之后的每次合并都被拦。

**余下（#2423）。** 记录类运行与较旧提交的重跑不再关掉别的提交的红灯 issue。沿链回到最后一次完整运行的那一半未做。

**已做。** 记录类运行沿链读回最后一次完整运行，其间有一次不绿就不关红灯 issue；`judgeMain` 未改。收尾：结尾重读失败时重试，且必须走到开头找到的那次完整运行。

<a id="tr27"></a>

### TR27 · 可移植路径检查的缺口（2026-12-10 加，出自 #1329） — `done`（#2372） · 未估 · sonnet · 依赖无（线下）

`test/no-control-bytes.test.ts` 的 `unportablePaths`：保留设备名后跟空格再跟扩展名（`con .md`）、`CONIN$`/`CONOUT$`、只差大小写的一个文件与一个目录（`Readme` 与 `readme/x.md`）；另外 `scripts/release-ci-run.mjs` 缺 `greenBefore` 有的 `total_count === length` 检查。

- TR28 · 定律 3 的免读收窄（2026-12-10 加） → done (#1337)：合并头的树与评审所钉的树只在低档路径上不同才免读（RM-D166）

<a id="tr29"></a>

### TR29 · 受托裁定那个 PR 的余项（2026-12-10 加，出自 #1335） — `done`（#2415） · 未估 · sonnet · 依赖无（线下）

`iron-laws.md` 的 Dependabot 政策仍要求合并前 `@dependabot rebase`，而现在变基已关、列车在成员上车时同步：让两处一致；`REVIEW.md` 的预算那一句超出折行宽度。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 照现状改 `iron-laws.md` 的 Dependabot 一句：变基已关，由列车或同步带上最新的 `main`，CI 绿后合并；大版本升级仍归所有者。折行宽度不改。

<a id="tr30"></a>

### TR30 · CI 证明与发布守卫脚本的风险层级（2026-12-10 加，出自 #1337） — `done`（#2237） · 未估 · sonnet · 依赖无（线下）

`scripts/ci-push-range.mjs`、`scripts/release-ci-run.mjs`、`scripts/docs-leg.mjs`、`scripts/release-guard.sh` 不匹配 `scripts/risk-tier.mjs` 的任何规则，判为 medium，而合并规则把“合并与 CI 证明脚本”算 high：加进 high 规则（连同 `test/risk-tier.test.ts`；`release-guard.sh` 与 TR11 同题，一并判）。同一文件、同一类缺口：`.claude/rules/`、`.claude/commands/`、`.claude/agents/` 下每个文件无论类型都判 low，但 agent 文件配置工具、模型与权限，命令文件能跑 shell 行，那里的 `.mjs` 是代码：判哪些不是“内部散文”并相应升档（定律 3 的免读与低档合并都靠“low”）。高层级 PR。

<a id="tr31"></a>

### TR31 · 定律 3 改动的余项（2026-12-10 加，出自 #1337） — `dropped`（已有测试；只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

列车的单成员路径没有测试覆盖“与 `main` 的合并丢了 `main` 的代码”的成员（现靠列车丢弃任何有手工冲突的成员）；`sync:main` 从自己的状态文件读被测的 `main` 提交（由恰好两个父提交的检查把它系到该提交）。

<a id="tr32"></a>

### TR32 · 迁移 LSP 整组（2026-12-10 加，出自 RM-D169） — `parked`（等卡内触发） · 未估 · sonnet · 依赖触发（线下）

**2026-12-30 复核。** [AF19](#af19) 已交付诊断链接、版本与修正数据，[撤回行内补全](https://github.com/ChanMeng666/archlang/commit/e3a339f6)。[扩展声明](../../../editors/vscode/package.json)仍用 9.x 客户端和服务器、3.17.5 系列协议，下限仍为 1.75。迁移前还须核对行内补全触发值与上下文，避免给属性位置建议无关语句。

`vscode-languageclient`、`vscode-languageserver`、`vscode-languageserver-protocol`、`@types/vscode`、`editors/vscode` 的 `engines.vscode` 一起迁（目标 client 12：`engines.vscode ^1.91.0`、协议 3.18.7）；同时去掉 `dependabot.yml` 里对应的忽略。触发（任一）：扩展要用 LSP 3.18 的特性；9.x 线上出了安全公告；编辑器下限因别的原因要抬。先清一个今天就有的不一致：`vscode-languageclient@9.0.1` 自己声明 `engines.vscode ^1.82.0`，扩展声明 `^1.75.0`；没有 CI 作业在真实编辑器宿主里跑扩展，1.75–1.81 能不能用没人验过，迁移前先验或先把下限抬到 1.82。验收：stdio 测试绿，`vsce package` 通过，且两个 `engines` 一致。

<a id="tr33"></a>

### TR33 · 迁移 Playwright（2026-12-10 加，出自 RM-D170） — `parked`（等卡内触发） · 未估 · sonnet · 依赖触发（线下）

一个改动迁完：每个声明 `@playwright/test`、`playwright-core` 的工作区里两个包一起动，`packages/archlang-3d/package.json` 里的精确钉，`licences.json`（重读新版 `playwright-core` 里各 sidecar 许可证），`npm -w packages/archlang-3d run notices`，以及新 Chromium 的关键帧基线条目，由 CI `3D package suite pass` 作业打印的哈希钉（`packages/archlang-3d/e2e/fixtures/README.md`）。评审要拿新帧与旧 Chromium 的帧对比，不只看哈希。触发（任一）：本仓库需要的 Playwright 修复；安全公告（Dependabot 警报已开（RM-D173），会报；夜间审计 `--omit=dev` 仍看不到这两个开发依赖）；CI 运行器镜像不再跑被钉的 Chromium。完成后去掉 `dependabot.yml` 里对应的忽略。

<a id="tr34"></a>

### TR34 · backlog 的公告一节与 `npm audit` 不一致（2026-12-10 加，出自 RM-D170） — `done`（只读核实于 1.76.0（2026-12-25）） · 未估 · sonnet · 依赖无（线下）

`docs/backlog.md` 公告一节的标题写 2026-10-03 重测 13 条；2026-12-10 的 `npm audit` 给 12 条（3 critical、2 high、7 moderate）；两个 high 之一 `ws` 没有行；`glob`、`minimatch`、`test-exclude`、`tinypool` 没有各自的行。重测，用 audit 自己的输出重写这一节，每行写明为什么留着。`vitepress` 的行还在 `docs/backlog.md`，而 `npm audit` 已不再报它，一并清。另定：夜间审计要不要也读在 CI 与发布路径上跑的开发依赖（Playwright、`@vscode/vsce`），因为夜间审计 `--omit=dev` 今天不覆盖它们；Dependabot 警报（RM-D173 起开着）覆盖开发依赖，所以这一条只决定夜间审计要不要也读，不再是没有任何信号。

- TR35 · 安装浏览器系统依赖的步骤偶发失败（2026-12-10 加，出自 RM-D170） → done (#1351，列车 #1353，`b464a60b`)：原因是 AWS 托管运行器镜像 20261207.23.1 没有生效的 Ubuntu 源，`apt-get update` 只取了 `packages.microsoft.com`（上游 actions/runner-images#15501 仍开着，截至 2026-12-10 无维护者回复）；补救是 `.github/actions/apt-debs/action.yml` 恢复模式里的“Make the apt index sound”步骤：探测 `fonts-unifont` 是否有来自仓库的候选，否则打印源、没有生效源就写入标准 deb822 条目，最多再 `update` 3 次（健康路径约 4 秒，最坏 530 秒）。**余项：** (a) 修复路径只在一次性的 `ubuntu:26.04` 容器里跑过，没在坏运行器上跑过：第一个打印该步骤 `::warning::` 的作业才是证明，读它的日志；(b) `test/apt-debs-cache.test.ts` 的文本守卫发现不了 `exit 1` 变成 `exit 0` 或探测被改；(c) 原“完成”条件要的之后 30 次完整运行的失败率仍欠：数 b464a60b 之后在安装步骤失败的运行。

<a id="tr36"></a>

### TR36 · biome 2.6.9 升级后的新警告与过期 schema（2026-12-10 加，出自 #1349） — `done`（#2538） · 未估 · sonnet · 依赖无（线下）

升到 biome 2.6.9 后新增 18 条 `noDescendingSpecificity` 警告（lint 警告由 31 条变 49 条；文件 `playground/src/styles/chrome.css`、`panels.css`、`docs-site/public/arch-plan-demo.html`），而 `biome.jsonc` 的 `$schema` 仍指 2.6.4，biome 打印“schema version does not match”：跑 `biome migrate`，再修这些警告或写明为何留着；警告没有棘轮，定要不要加一个。

<a id="tr37"></a>

### TR37 · `release.yml` 里过期的版本注释（2026-12-10 加） — `done`（只读核实于 1.76.0（2026-12-25）） · 小 · sonnet · 依赖无（线下）

`.github/workflows/release.yml` 第 49 行附近的注释仍写 `actions/setup-node@v7.0.0`，而该文件每处使用都钉在 v7.2.0：改注释，最好写成不带版本。工作流文件是高层级：随下一次工作流改动一起走，不单独发。

<a id="tr38"></a>

### TR38 · 新 worktree 的就绪引导（2026-12-10 加，出自 RM-D174） — `todo` · 小 · sonnet · 依赖无（线下）

新的执行者 worktree 既没有 `node_modules` 也没有 `dist/`，每个执行者都要在 `check:quick` 之前付 `npm ci` 与 `npm run build`（近 30 天的对话记录里，命令文本匹配：`npm ci` 131、`npm run build` 595、`check:quick` 2,049）。做一个引导，让新 worktree 在安全时几秒就能过门：只有该 worktree 的 `package-lock.json` 哈希与已构建的输入都与主检出一致时才复用其安装与构建，否则退回今天的路径；用了目录连接（junction）的，删 worktree 之前必须先解除连接（仓库的删除规则）；worktree 绝不能写进主检出的安装或构建（复制，或没有东西会穿过去写的链接），复用的 `dist/` 在第一次改 `src/` 之后重新构建。在一个记录 PR 与一个代码 PR 上量前后的秒数。验收：数字写进本卡。

<a id="tr39"></a>

### TR39 · 密钥扫描形状例外（RM-D176）的后续（2026-12-10 加，出自 #1356 的第二次评审） — `done`（#2407） · 小 · sonnet · 依赖无（线下）

(a) `test/opaque-literal-guard.test.ts` 在键类被放宽（如 `access[\w.-]*`、`access[^"]*`、`acc[a-z0-9-]*`）、缩进或行尾变松时不会红，而第 213 行附近的注释说会红：补让这些变红的探针（在二进制上第一种还会藏住 `access_token` 行），并改正注释。
(b) `.gitleaks.toml` 第 21–22 行附近的注释说错了 gitleaks 的“行”从哪里开始：没有结尾换行的文件末行从字节 0 开始，会被报出（偏向报出）：改注释；`.gitleaksignore` 头部（第 8–9 行附近）的残余同样说轻了，改成与 RM-D176 一行相同的测得残余；下次改这个头时，也写明该例外已由所有者批准（RM-D178）（现在写的是在受托下采纳）。
(c) `scripts/risk-tier.mjs` 把 `scripts/gitleaks-selftest.sh` 归为 medium，但它守的是高层级例外：改为 high，并补层级测试。
(d) 已完成：夜间自测步骤合并时还没在 Linux CI 上跑过（下载、校验和、解包）；合并后在 `main` 的 db975776c7 上手动触发一次夜间运行（48449002254）：作业“Secret scan (gitleaks)”里的“Self-test the digest-row exception”成功，其后的 gitleaks 扫描步骤也成功（步骤结论读自 API；该运行的其余作业当时仍在跑）。完成条件只含 (a)–(c)。

<a id="tr40"></a>
- TR40 · 2026-12-10 线束审计的余项（2026-12-10 加，出自 RM-D177） → done (lab)

<a id="tr41"></a>

### TR41 · 2026-12-10 测量的余项（2026-12-10 加） — `todo` · 小 · sonnet · 依赖无（线下）

测得的数字记在这里，免得重测。
(a) 工作开始前的固定提示（30 天对话记录，第一次 API 调用的提示，中位数；主会话样本小，n=14）：主会话约 46k token；executor-senior 约 33k，executor-mechanical 约 37k，general-purpose 约 36k，redteam 约 16k。本仓库里一个新的无头会话，按 CLI 自己的上下文报告逐项：27.1k = 系统提示 4.1k + 内置工具定义 13.9k + 指令与记忆文件 7.9k（代理记忆索引 4.4k、`AGENTS.md` 2.1k、用户级指令文件 1.3k）+ 技能 0.7k + 自定义代理 0.4k；技能、插件、代理列表加起来不到 3 %。窗口内每次调用都重读的固定前缀，估计占缓存读取 token 的 14–15 %，其余是对话内容。
(b) 由此得出的试验：执行者声明“所有工具”，每次调用比 `redteam`（四个工具）多付约 17–20k token。给 `executor-mechanical` 一个明确的工具列表（一张卡所需：读、写、改、搜索、shell，以及它的后台门禁协议用到的），跑三张真实的卡，比较第一次调用的提示与结果；没有东西坏才扩到 `executor-senior`。验收：前后数字写进本卡。它改 `.claude/agents/`，所以是该文件所在层级的独立 PR。
(c) 本仓库的 CodeQL，同一窗口：2,219 次运行（其中 1,702 次在 PR 上），按 60 次运行的样本约 139 个运行器小时；历来 38 个不同的警报（16 个已修，22 个按测试代码关闭），`src/` 里没有，近 30 天没有新建，没有开着的。维持现状：它不在 PR 的关键路径上。只有作业并发成了瓶颈才重看。

<a id="tr42"></a>

### TR42 · `check:quick` 总是跑五组便宜的守卫（2026-12-23 加） — `done`（#2143，余项 [TR43](#tr43)） · 小 · opus · 依赖无

2026-12-22 和 23 日有 7 个分支只因这几组守卫在 CI 变红：`agent-text-hygiene`、`no-duplicate-helpers`、`workspace-seams`、`context-size`、`archlang-3d` 的 `package-meta`。让 `check:quick` 不看改了哪些文件，每次都跑它们，先量加了多少秒。另一处：合并 `main` 还没提交时运行，`main` 的改动会算成本分支的，占满名额，分支自己的测试反而没跑（#2088）；要么把 `MERGE_HEAD` 排除，要么报错停下。

**验收。** 写明改前改后的秒数；没改到相关文件时五组守卫也运行；合并未提交的情形有一条改前失败的测试。

<a id="tr43"></a>

### TR43 · 同步、列车与发版脚本的评审余项（#2130、#2137、#2143） — `done`（#2169） · P3 · 0.5–1 日 · opus · 依赖无

- 同步更新日志时，`main` 某条的续行可能落到 PR 那条的下面（`scripts/sync-main.mjs`）；推送一段没有自动测试（`scripts/sync-pr.mjs`）；冲突留言与 `commands.md` 没提包更新日志的 `changelog-exempt`；文件名未经处理就进日志；列车丢下 PR 时没提 `sync.yml`。
- **守卫的选择（#2143）：** `ALWAYS_GUARDS` 里改名或缺失的守卫会悄悄不跑（`scripts/gate-select.mjs:33-34`，CI 仍会红）；它们仍占一个名额（`:117`）；`:17-20` 的注释与 `test/gate-select.test.ts:635` 的标题说没有规则选到 `context-size`，其实有一条；`git merge --squash origin/main` 不留 `MERGE_HEAD`，`main` 的文件仍算成本分支的；停下时的提示应写 `npm run sync:main -- --continue`（`scripts/check-quick.mjs:97-101`）。
- 查 npm 版本时，注册表出错会被读成“还没发布”（`publish-arch-plan` 同样）；`verify` 可能比 `release:ship` 等的 60 分钟更久。

**验收。** 每条先有改前失败的测试；不放宽任何检查。

<a id="tr44"></a>

### TR44 · 3D 预览“看不见就不画”的测试不再靠固定等待（#2148） — `done`（#2152，[RM-D404](rulings.md#rm-d404)） · P2 · 0.25 日 · opus · 依赖无

`playground/e2e/preview3d.spec.ts:1771` 在 #2148 上连败两次，方向相反：一次关掉 Embed 后 1 秒内 0 帧（`:1816`），一次移出屏幕 300 毫秒后仍有 1 帧（`:1821`）。先轮询到状态稳定，再数帧。

**验收。** 等待最多 15 秒（RM-D404）；该停的仍是 0 帧，该动的至少 3 帧。故意去掉暂停时测试会红。同一提交上连跑 10 次全绿。

<a id="tr45"></a>

### TR45 · 3D 包的类型声明引用了旧核心没有的 `RoofValleys`（#2149） — `done`（#2159，[RM-D405](rulings.md#rm-d405)；#2149 等下一次夜间全绿再关） · P1 · 0.25–0.5 日 · opus · 依赖无

3D 包对外的类型声明用到 `RoofValleys`，而它的 peer 下限那一版核心还没有导出这个类型，夜间检查 `pack-3d` 因此红（运行 51298000008）。**下次 3D 发布之前必须修，不抬 peer 下限。** 同一 PR 把 `packages/archlang-3d/test/pins.ts:99` 的误报指纹加进 `.gitleaksignore`：那一行是 GLB 的校验值，不是密钥。只加这一个指纹，不放宽规则。

**验收。** `pack-3d` 在 peer 下限的核心上通过，密钥扫描通过。合并后下一次夜间检查全绿，才关 #2149。

<a id="tr46"></a>

### TR46 · 给 CI 里较慢的测试写明各自的超时 — `done`（#2184，更慢的五条见 [TR47](#tr47)） · P2 · 0.25 日 · sonnet · 依赖无

2026-12-23 有两条测试在慢的执行机上超过默认的 5 秒，断言都没有失败：`woflv-table.test.ts`（#2166 的分支上）和 `test/stair-under-roof.test.ts:1018`（列车 #2172，Node 18，重跑仍红）。两条都已由 #2166 写明超时。每红一次，整趟列车就要多等一轮。

**要做。** 从最近几次 CI 的 `test-durations-*` 构件里列出单条超过 2 秒的测试，给还没写超时的逐条写明，写法同旁边已有的。清单与实测时间写进 PR。明显比同类慢的，先看能不能变快。

**不许。** 改断言、减少用例，或抬全局 `testTimeout`（见 `docs/testing.md` §6）。只为防挂死的计数上限不动。

**验收。** 改动只有超时参数；清单里每条都有实测时间与新的超时。

<a id="tr47"></a>

### TR47 · 五条最慢的测试拆到不同分片 — `done`（#2198，量过，不做） · P2 · 0.5 日 · opus · 依赖 TR46（#2184）

每条都在一条测试里跑完整个语料。六次 CI 里 Node 18 的最长用时（#2184 正文）：`finish-sheet-degrade` 173 秒，`cli-validate-next` 91 秒，`keep-byte-identity` 87 秒，`lint-corridor-drawn-inside` 60 秒，`repair-no-worse` 60 秒。

**先量。** 算出拆开后最慢的分片能快多少。不到一分钟就不做，把数写在卡上关掉。

**要做。** 分片按文件分，所以拆成几个文件，各跑语料的一部分。

**不许。** 改断言，少跑一个方案，或让新加进语料的方案没有测试接住。

**验收。** 拆前拆后跑过的方案与变体清单相同，由测试保证；PR 写分片改前改后的用时。

**结果。** 五次列车运行的中位数：Node 18 最慢的分片会慢 10 秒，Node 22 快 16 秒，整次运行慢 56 秒，所以没有拆。[逐次的数](design/ci-slow-test-split.md)。只刷新用时表，按实际的机器快慢，Node 22 最慢的分片约快 31 秒，Node 18 慢 4 秒（假定机器一样快则是快 82 秒与 33 秒），见 [TR48](#tr48)。

<a id="tr48"></a>

### TR48 · 刷新 `test/.durations.json` — `done`（#2260，[RM-D417](rulings.md#rm-d417)） · P2 · 0.2 日 · sonnet · 依赖无

五次绿色运行（51460037531、51460247980、51460252570、51463658596、51465597780）的中位数：954 个文件约 6,220 秒，原表少 62 个文件。`NAMED_MAX_SECS` 35 → 50、`PIN_SECS` 30 → 35，该选的测试一条不漏（含 1.3 倍余量），`TREE_MAX_SECS` 不动。按分片规则推算，最慢的 Node 22 分片约从 359 秒降到 316 秒；实际用时写在 PR 里。每片改用四个测试进程没有收益（#2258），不用再试。

<a id="tr49"></a>

### TR49 · 3D 回放测试两个浏览器偶尔画出不同的一帧 — `todo`（#2423 合了一部分） · P3 · 0.5 日 · opus · 依赖无

`packages/archlang-3d/e2e/replay.e2e.ts:43` 在只改文档的 #2230 上红过一次（运行 51423957706 第一次尝试）：同一次运行里，两个浏览器给 `laneway-house` 的 `drawing` 帧（t 0.5）算出不同的 SHA-256，其余七帧相同。重跑即绿。翻最近 100 次红的 CI，没见它以前红过（有一次的日志没读到）。

**要做。** 先让失败时留下两帧的图与差异，再找画面何时还没稳定。**不许放宽相等断言**，也不加重试。

**余下（#2423）。** 失败时会留下两帧和差异图。原因未找到，等下一次红。

---

<a id="tr50"></a>

### TR50 · 合批 PR（`integration/`）跑全部平台，合并后主线不再重测 — `done`（#2798） · P1 · 未估 · 依赖无

2027-01-01 量到：13 次合并后，主线 CI 中位 17 分钟、上线 21 分钟；除列车和发版 PR 外，主线都把 PR 刚测过的同一份代码整个再测一遍。`scripts/ci-proven.mjs` 只认 `train/` 和 `release/`。让本仓的 `integration/` PR 也跑全部平台并能证明合并，其余条件一条不松。普通 PR 不变：每个 PR 都跑全部平台以前否决过，会占满队列。

**验收。** 下一次合批合并后，主线 CI 约 1 分钟；复刻的同名分支仍是普通 PR；两处前缀名单不一致时测试变红。

2027-01-01 首次使用：#2798 合并后，主线 CI 约 1 分钟全绿。

<a id="tr51"></a>

### TR51 · 最慢的几个测试文件去掉重复计算 — `done`（#2800） · P2 · 未估 · 依赖无

2027-01-01 量到：一轮测试合计约 11,600 秒，最慢的 25 个文件占约 2,400 秒。先分出导入、编译、规则、断言各占多少，再去掉同一个文件里反复做的编译与读盘。断言、样本、种子、时限都不变，改前改后的用例数与断言数相等。同一轮刷新了分片用的 `test/.ci.durations.json`：三次绿的 PR 运行（53052717422、53065588665、53065833468）的中位数，原表缺 142 个文件；按分片规则推算，最重的一片从 2,472 秒降到 2,075 秒。

<a id="tr52"></a>

### TR52 · Windows 和 Node 18 的测试分片按各自的时长来分 — `done`（#2829） · P1 · S · 依赖无

**背景。** 分片只读 Linux、Node 22 的时长表，Windows 上最慢的文件开始得晚，整片被它拖住。

**结果。** 两个平台各有一张表。合并后核对：Node 18、20、22 和 Windows 各跑 1,406 个测试文件，不漏不重。整轮时间还没有变短，当时另有一轮在抢机器。下次刷新时长表时补上 `test/no-argument-spread.test.ts`，本地表里还没有它。

<a id="tr54"></a>

### TR54 · 三个反复建 git 仓库的测试，准备工作只做一次 — `done`（#2829） · P2 · S · 依赖无

起始仓库只搭一次，每条测试拿一份副本（`test/helpers/git-template.ts`）。用例、断言和时限不变，仍用真的 git。

<a id="tr55"></a>

### TR55 · 本地门禁、夜间随机测试和更新记录的三件小事 — `done`（#2829） · P2 · S · 依赖无

一、`check:quick` 的文件清单太长时分几次启动，没能启动的写明 “did not start”。二、随机测试的时限随 `FC_SCALE` 放大，封顶 120 秒，只有 [RM-D308](rulings.md#rm-d308) 的三条例外。三、根 `CHANGELOG.md` 新加的行不许有相对链接，因为它原样成为 Release 正文。

<a id="tr56"></a>

### TR56 · 本地门禁选上扫描目录的测试 — `done`（#2831） · P2 · S · 依赖无

`test/no-argument-spread.test.ts` 这类测试把目录写在常量里，或先筛选再遍历，`check:quick` 没选到，到 CI 才红。现在都能认出，`packages/` 也算。各项上限未动。

<a id="tr57"></a>

### TR57 · 改了 `spec.llm.md`，本地就跑核对它句子的测试 — `done`（#2831） · P2 · S · 依赖 TR56

`test/llm-spec-drift.test.ts` 在三个分支上都是到 CI 才红。现在改 `spec.llm.md` 会选上它。

<a id="tr58"></a>

### TR58 · 可选依赖要容得下核心包的最低 Node 版本 — `done`（#2832） · P2 · S · 依赖无

**背景。** 可选依赖要求更高的 Node 时，npm 会不声不响地跳过它，CI 看不出来（见 [RM9.966](#rm9-966)）。

**范围。** 只读 `package-lock.json`：核心包的 `optionalDependencies` 和它们的传递依赖，`engines.node` 都要容得下核心包 `engines` 的最低版本。

**验收。** 换上 pdfkit 0.21 的锁文件会红，并写明是哪个包；现在的锁文件是绿的。

**不许。** 不装包、不上网，不抬核心包的最低版本。

<a id="tr59"></a>

### TR59 · 记录检查和本地门禁的四处小补（#2831 的审查） — `done`（#2851） · P3 · S · 依赖 TR26、TR56

一、`test/.durations.json` 补上 `keep-measures-handed`、`keep-site-entries`、`no-argument-spread` 三个测试的时长。二、`test/gate-select.test.ts` 里 “finds the other literal directory and filtered source walks within the real scanner budget” 改用写死的时长表，不随真表变动。三、那里读真实目录的四条测试，时限写 30 秒。四、`scripts/ci-push-range.mjs` 遇到 `ECONNRESET` 和 `EAI_AGAIN` 也重试，和 5xx、超时一样。

**验收。** 第二条在真表改动后仍绿；第四条两种错误各有测试，重试后仍失败就照旧判失败。

**不许。** 不抬门禁的总时长上限，不减断言。

<a id="tr60"></a>

### TR60 · TR52 没有省下时间的原因 — `done`（#2835） · P2 · S · 依赖 TR52

各次运行的机器快慢不同，分片表按旧数分得不均。分片表重新量过，四个测试文件里重复的工作去掉，断言不变。

<a id="tr61"></a>

### TR61 · 合并列车的测试在 Windows 上更省 — `done`（#2847） · P2 · S · 依赖 无

共用一份模板仓库，少起 git 进程。用例和断言不变。

<a id="tr62"></a>

### TR62 · 门禁按改动挑测试，夜间长测试拆开 — `done`（#2847） · P2 · S · 依赖 无

`check:quick` 会挑到改动目录或行对应的测试，例如 `test/plan-json-malformed.test.ts`；夜间的长测试拆成几条；`CHANGELOG.md` 最新一节的链接有检查。

<a id="tr63"></a>

### TR63 · 两条偶发失败的浏览器测试和一次密钥误报 — `done`（#2847） · P2 · S · 依赖 无

处理 #2844、#2845、#2846。测试等到页面真的画完再读，不加长时限。

<a id="tr64"></a>

### TR64 · `spec.llm.md` 腾出余量，不少一条规则 — `done`（#2851） · P2 · S · 依赖 无

只改写法。以后加新词前，先看余量。

<a id="tr65"></a>

### TR65 · Windows 上门禁的锁改名失败时，测试会红 — `doing`（`claude/tr66`，待合） · P3 · S · 依赖 无

**背景。** `test/gate-select.test.ts` 在 Windows 上，锁文件改名遇到 `EPERM` 时失败。2027-01-02 见过一次。

**验收。** 先写一条注入 `EPERM` 的测试，改前红、改后绿。短暂的占用会重试；一直占着仍报错，并写明是哪个文件。

**做法。** `scripts/dist-lock.mjs` 的两处改名都最多试 20 次，每次隔 0.1 秒。没有在 Windows 上跑过。

<a id="tr66"></a>

### TR66 · 发布时等新版本上 npm，两处都等得太短 — `doing`（`claude/tr66`，待合） · P2 · 未估 · 依赖 无

1.92.0 那次 npm 用了约 12 分钟。`release.yml` 的 MCP 作业里有两处等候，都不够：

- **等新核心：** 查 32 次、每次隔 15 秒，约 8 分钟（`packages/mcp/scripts/check-core-exports.ts`）。那次就败在这里。
- **等 MCP 包自己的新版本：** “Wait for npm to show the shim version” 每 20 秒查一次，最多 10 分钟（`scripts/check-npm-version.mjs --wait packages/mcp`）。等不到，就不会登记到 MCP 目录。原 backlog 4.7。

**先核清。** “Verify the packages are on npm” 也只等 10 分钟，等得和它一样久仍不够；它又排在 MCP 作业之后，所以不能改成等它。两处都要按 12 分钟以上另定，作业本身的时限一起看。

**验收。** 新核心晚 12 分钟出现，或 MCP 包晚 12 分钟出现，作业都仍通过；一直不出现就报错，并说明等的是哪一个。

**做法。** 长度只写一处：`scripts/check-npm-version.mjs` 的 `NPM_WAIT_MS`，20 分钟。上面两处、3D 作业等核心、“Verify the packages are on npm” 都用它；Verify 作业的时限从 12 分钟加到 25 分钟。MCP、3D 和 `redeploy` 三个作业没有自设时限。

**`redeploy` 也一样。** 它自己写的 10 分钟等候在 1.92.0 也没等到，只留了一条警告，网站没有重新部署。现在用同一个脚本和长度；等不到仍是绿的，但警告和运行摘要都写明网站没有更新、该运行哪条命令。

<a id="tr67"></a>

### TR67 · 重取 `test/.durations.json` — `todo` · P2 · 未估 · 依赖 无

#2856、#2861 已合，可以开工。不抬任何预算。

**先定。** `test/.durations.README.md` 写着：整张表重取要所有者决定，因为变贵的行会把别的测试挤出 `check:quick`。只补缺的和明显过时的行，不在此列；动手前先分清是哪一种。

**2027-01-02 量过，没有改表。** 云端会话下不到 CI 的 `test-durations`（存放它的 `*.blob.core.windows.net` 不在网络名单里），而这张表只收这种文件。下面借 `test/.ci.durations.json` 的价格估算，只供判断，不能当数据写进去：

| 怎么补 | 改几行 | 放不下的测试（倍率） |
|---|---|---|
| 不动 | 0 | `replay.test.ts`（1.3×） |
| 只补缺的行 | 374 | 同上，没有新的 |
| 再加明显过时的行（差 2 倍且 2 秒以上） | 410 | 另有 `site-ground.test.ts`（1× 和 1.3×） |
| 整张重取 | 全部 | 共五个：再加 `footprint-any-placement`、`roof-plan-drawing`、`nav-grid-residual`；`replay` 在 1× 也放不下 |

**已定：** 只补缺的行，不更新已有的行，不动预算。CI 的数字由能下载的机器取来，随后面的卡给出；取三次全绿运行的中位数。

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

### AF10 · 量纲：先管过大，再数维度 — `done`（#2429） · 第一步 1 日、第二步 3 日 · opus · 依赖无（第二步的警告也不依赖；升为错误要等 AF15）

第一步用 `new-lint-rule` skill，带规则卡的公开夹具；阈值要有 `V` 或 `S-full` 的出处（原则 10），否则只做提示、不进新规则。不许：自动换算单位。

<a id="af11"></a>

### AF11 · lint 的可信度类别（RM-D60） — `done`（#2429） · 1 日 · opus · 依赖无

归类表逐条写进 PR，经新上下文评审。不许：类别进入 `lint()` 的序列化。

<a id="af12"></a>

### AF12 · 源内的 `expect <CODE> reason "…"`（RM-D60） — `done`（ADR 0041 已合，AF12b 随本次集成，[RM-D457](rulings.md#rm-d457)） · ADR 1 日、代码 3 日 · opus · 代码依赖 AF11 与 ADR · `[语法]`

规则全按 RM-D60。不许：不带理由的 `allow`；删除被期望的诊断；让评测或评分少算一条被期望的警告。

#### C 波 · 编辑与变更

<a id="af13"></a>

### AF13 · `arch edit` 与 MCP `edit`：按元素修改，核对旧值 — `done`（设计 #2003；A #2004、B #2007、C #2202、D #2267、E #2350） · 5 日 · opus · 依赖 AF14、RM9.337

[设计](design/arch-edit.md)：一次只改一间矩形房的中线宽，先核对父稿与旧数，只交新稿，不写文件。分五步，各约一日：A 定位与单处替换 → B 点名的参数 → C 比较与三栏锁报告（[RM9.337](#rm9-337) 已合）→ D 两种 MCP（工具说明的字节上限按 [RM-D414](rulings.md#rm-d414)）→ E CLI（改 `spec.llm.md`，按 [RM-D369](rulings.md#rm-d369)）。

用 `new-cli-flag`、`new-mcp-tool` 两个 skill。不许：把编辑放进 `compile()`（它保持纯函数）。

**局部编辑验收。** 复用[改一间房](../../edit-one-room.md)的平面：先记下要加宽的房间、宽度按净面还是中线量，以及要保护的具名房间和窗。走 CLI 和 MCP 各做一次同样的修改，在修改前后核对所选口径的宽度、相邻房间让出的尺寸与 `archlang impact --lock` 的结果。再用已过期的旧值请求编辑，确认操作被拒、源码保持原样。锁验收使用底层显式 id，报告分列已核对、发生改变和无法核对的对象。 共享定义与实例对照由 [AF35](#af35) 验，勿在此重复实现。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把“可尝试”和“可写回”拆开验。允许共墙与内门联动，入口和窗固定。同一动作改成整间客厅锁定时应拒绝。对照两个父稿，即使旧数值相同也不能覆盖已换稿的对象。旧值或范围失败不消耗原件。

**第 8 轮竞品对标（2026-12-21，见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)）。** 参考 `floorplan-cad` v0.3.6 变更工具内联返回错误摘要与 PlanDL 1.0 JSON 的 Pointer 定位，评估在 MCP `edit` 回包中附带精简诊断摘要（例如前 5 条错误与行列号），压缩代理“修改→另调检查”的轮数（PlanDL 评测中 ArchLang 为 25 轮 vs 11 轮）；不放进 `compile()`，若未能显著减少轮数或单次响应膨胀超 2 KB 则停止。

<a id="af14"></a>
- AF14 · `impact` 报告 `id_deltas`（RM-D62） → done (lab)

<a id="af15"></a>

### AF15 · 源内语言版本头与 `fix --edition`（RM-D61） — `parked`（随 2.0） · 4 日 · opus · 依赖所有者的 2.0 发布决定 · `[语法]`

范围按 RM-D61：backlog 的 2.0 bucket 加两个已弃用形式，本卡不增不减。

<a id="af16"></a>

### AF16 · 保持意图的命名重构 — `done`（#2541） · 3 日 · opus · 依赖 AF13

不许：前后的 SVG、`describe()`、`lint()` 字节不同时仍然执行重构（这种情况必须拒绝）。

**余下（#2426）。** 已做 `inline-let` 与 `extract-let`。另外两种重构（绝对坐标改 `right-of`、手写墙改 `walls from rooms`）要用 AF17 的放置出处，未做。

<a id="af17"></a>

### AF17 · 放置出处，只走可选入口（RM-D62） — `done`（#2428） · 2 日 · opus · 依赖无

带字节恒等律。不许：改默认的 `describe()`。

#### D 波 · 上下文与编辑器

<a id="af18"></a>

### AF18 · 生成的类型化签名表与 `context --for` — `done`（#2379） · 3 日 · opus · 依赖 AF5、AF21

从现有签名、注册表、错误目录和可运行示例生成。按主题给必要参数、依赖、适用边界和正反例，未知主题返回可恢复提示。先覆盖门窗、家具、楼梯与楼层，保留完整入口；接入 AF34。带漂移测试。不许：手写第三份语言描述。

<a id="af19"></a>

### AF19 · VS Code 对齐 LSP 3.18 — `done`（#2539） · 2 日 · sonnet · 依赖 AF1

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

### AF21 · 外来语法按来源语言分类（离线） — `done`（#2539） · 1 日 · opus · 依赖无

输入：Hugging Face 上已发布的 model-authoring 行，以及 `eval-results-live` 的 workflow artifact（RM-D53）。**不读 `eval/live-runs/t3/`**：对 T3 两组的任何读数都是对 T3 结果的第二次表述，要所有者裁定（`docs/agents/iron-laws.md`）。报告写进 `../ai-first-language/`，写出方差，并分开报 26 张评测 brief 和 model-authoring 的 brief。不许：调用付费模型；把脚本放进 `src/`（脚本放 scratch 或 `archlang-lab`）。

**余下（#2424）。** 方法与离线部分已写。Hugging Face 上已发布的行（47 份无效答复）要一个连得上 huggingface.co 的会话来读，未做。

<a id="af22"></a>

### AF22 · 每张 brief 到达 lint 全过所需的 token 数（离线） — `done`（#2539） · 1 日 · sonnet · 依赖无

输入、排除和规则同 AF21。一次只读一组。不许：比较带反馈循环的一组与对照组。

<a id="af23"></a>

### AF23 · 付费的规格书消融（RM-D63） — `parked` · 未估 · opus · 重开条件见 RM-D63

花钱要所有者对那一次的明确同意。

<a id="af26"></a>

### AF26 · 语法规则的不规则处审计（2026-11-18 补档时加） — `done`（#2424） · 1 日 · opus · 依赖 AF21

逐条看调研记录 §6 列出的不规则规则：它占多少 spec 字节，AF21 的分类里模型有没有在它上面出错，规则化之后的写法是什么。产物是写进 `../ai-first-language/` 的报告。不许：在本卡里改语法（每一项改动各开一张卡，并经裁定；会让源码不再编译的，归入 2.0 bucket，按 RM-D61 处理）。

#### F 波 · 卫生与 MCP 对齐（2026-11-18 补档时加）

<a id="af24"></a>

### AF24 · 剩下的字符串字面量诊断迁到 `diag()` — `done`（#2538） · 每批 0.5 日 · sonnet · 依赖无（线下）

`src/` 里约 440 处 `code: "…"`。一批一个 PR，每批都用字节恒等载荷证明输出不动（迁移会改诊断 JSON 的键序，`src/diagnostics.ts:159-161`），移动了就停下报告。不许：一个 PR 迁完全部；重钉载荷。

<a id="af25"></a>

- AF25 · MCP 补上 `fmt`、`impact`、`ast`、`reroll` → done （四个工具都已上线：`impact` #1612；核心步数预算与导出 #1636；`describe` 邻接计量 #1638；`lint` 围合计量 #1643；`fmt`、`ast` #1642；`reroll` #1615，RM-D267。所有者 2026-12-15 定：不加 MCP 上限、不做仅 stdio；`ast` 的 4 MiB 回答上限见 RM-D257；`reroll` 对错误方案答 `ok:false` 是批准的例外，RM-D270，CLI 对齐归 RM9.179）

---

#### 从任务发现到第三方接手

[验收场景与接口边界](design/agent-design.md) · [取卡顺序](v3.md#agent-design)。同一问题只在下列卡或所引用的既有卡验收。未知结果要说明涉及对象和下一步。

<a id="af27"></a>
- AF27 · 扩展图元的依赖分析与改图预检 → done (lab)

<a id="af28"></a>
- AF28 · Plan JSON 明报扩展损失 → done (lab)

<a id="af29"></a>
- AF29 · 修正 starter 的停止条件与计量提示 → done (lab)

<a id="af30"></a>
- AF30 · 让直接连通建议先查共用边 → done (lab)

<a id="af31"></a>
- AF31 · 分开报告已检查范围与满足情况 → done (lab)

<a id="af32"></a>

### AF32 · 只支持工具调用的宿主也能起步 — `done`（#2306） · 1 日 · opus · 依赖AF29、AF25 的 impact 部分

**内容**　从现有 MCP `read_me`、工具描述与能力清单给出最小入口、版本来源、任务导航、降级路径和最终复查。分别模拟有、无 Resources 的客户端及旧工具。

**证明与边界**　不取 `archlang://spec` 也能完成最小创建和改图预检。缺功能明确提示，版本未知不猜。不得把工作树或 npm 版本当作服务端版本，不复制整份规格。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　给工具列表与完整目标，不提供人类转述或资源接口。完成一次可撤回的试改，指出所用版本、能查的要求和未知项。另一例缺必要口径，先查已给的记录，不重复问。只提供 lint 时不得宣称原约定满足。

<a id="af33"></a>

### AF33 · 按对象缩小 MCP 事实与诊断输出 — `done`（#2316） · 1.5 日 · opus · 依赖AF32

**内容**　从 `describe` 开始，复用 CLI 的房间、字段选择语义。保留诊断与截断说明，支持按需展开。核对两种 MCP 宿主与完整输出。

**证明与边界**　同一房间的单位、值、缺失项与完整结果一致。未知 ID、重名跨层、不支持字段均有明确结果。记录请求和返回字节及调用次数，不把字节当 token，不改变默认响应。

**诊断路径**　用 `W_ANNOTATION_OVERLAP` 和 `W_DOORWAY_BLOCKED` 同时出现的图，分别查标注和通道。只取房间时不能丢掉影响该房间的墙、相邻对象或全图检查缺口。无法归属的提示保留全局入口。错配楼层、截断与确实无发现必须可区分。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一局部请求对照完整响应，覆盖对象消失、跨房间诊断、截断和筛选为空。机器仍能判断比较是否执行、哪些项未查、下一次如何补取。记录整轮响应字节和调用次数，不用单次缩小代替任务成功。

<a id="af34"></a>

### AF34 · 按任务分层加载技能与示例 — `todo` · 2 日 · opus · 依赖AF18、AF32、AF33

**内容**　主技能只路由任务、确定验收和回退。四个专项入口按创建、改图、审阅、导出取生成的签名、依赖、最小正反例和诊断。按当前平面查询可用宿主、开口与参数，缺事实明示。

**证明与边界**　单卧室任务不预载楼梯屋面，多层任务能发现楼梯与洞口。验证示例可编译、错误可重现、全规格路径可用。按任务记录全程上下文和往返，禁止手写平行语法表或宣称模型收益。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把必须询问的步骤改成先恢复已知事实、再判断缺失项会否改变结果。失败候选可丢弃后换做法，真实矛盾不改硬条件。验完整资料、偏好无关、偏好影响结果和明确逐稿确认四例。遵守 RM-D322 的插件冻结，解冻前只做外部对照与设计。

**对照 Rattle 的技能布局**　解冻后参照[四处布局](design/borrow-rattle.md#skill)：按看到的现象排的症状表，照哪个例子起步的表，大图的作业顺序，交接用的便签。症状表的内容取 [AF126](#af126) 完成后的 `docs/common-mistakes.md`，[AF123](#af123) 的那句规则同时进技能。不另开卡，不手写第二份语法表。

<a id="af35"></a>

### AF35 · 共享实例的局部编辑与保护范围 — `done`（#2357） · 2 日 · opus · 依赖AF14、AF13、AF27

**内容**　用 Kit of Parts 明确命名可保护家具。先把主卧床实例 1600 改为 1800 mm，再改共享定义作反例。展示实际写入点、引用实例、无法归因的变化和保护对象。

**证明与边界**　局部只变两件，共享改法波及次卧且锁失败。房间锁不冒充内容锁，匿名 ID 拒锁，过期旧值或导入变化拒写。核对输入文件字节和回退，禁止按顺序强配。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一请求分别授予改一个实例、改共享定义两种范围。第三种只授权试算，不允许选定或覆盖。比对最终解析的所有实例、导入与未授权楼层，不从源码只改一行推断只动一个对象。越界时保留可行的局部替代。

<a id="af36"></a>

### AF36 · 用独立原约定复查所选方案 — `done`（#2424） · 2 日 · opus · 依赖AF31、AF35、EMB.11

**内容**　复用 EMB.11 的选择与回执，将原始条目、来源、理由、已接受取舍、未决条件和候选分开。按选中源、导入、规则与工具版本复查，产出可交接的差异示例。沿用[同图三稿](design/chat-replies.md#what-a-successful-call-proves)，分别解释本稿余量与相对原要求的差距。

**证明与边界**　同图删约束、降阈值、错选分支、迟到结果、只改导入文件都不能以旧回执通过。接受取舍后保留前值及确认依据。禁止静默重写原要求、写入用户数据或另造语言。

**旁路改动**　把房间名不变而墙厚改变、面积口径互换、改门后另一个房间新增警告分别放在同一对照中。原约定与候选各自可复查，保留被放弃方案的原因，不从最近一条对话反推选择。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把原清单和父稿交给独立读取方，候选无权改写。分别核对测量口径、缺失、未执行、未满足和已满足。重复加入同名但不同目的的要求，删掉一条也必须暴露。用 [AF52](#af52) 的数据作交叉复查，保留独立实现的原场景。

**等效方案的反例。** 沿用 [EMB.10](#emb-10) 的两稿和 [AF35](#af35) 的实例保护。独立读取方将所选稿换成另一份同样达标的稿，必须能分别报告“原目标满足”和“选稿不符”，拒绝沿错稿继续。另改共享定义，入口字节不变也须识别依赖变化。

<a id="af37"></a>

### AF37 · 有界候选比较的离线原型 — `done`（#2541） · 2 日 · opus · 依赖AF30、AF36

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 在有警告但保留衣柜与零警告却删衣柜之间，先查原清单及授权，再排序。

**补验（[RM-D444](rulings.md#rm-d444)）。** 删指定床只罚 5 分也要在排序前拒绝，不能胜过保留床但有 10 分软代价的合格稿。另测经授权拆改。换排序归 AF74，停滞、重复与重试仍归原卡。比较窗位三选一和玄关 51 项的预筛与逐个精算，记录总耗时、候选数、复算数、漏放和误删。不得错删合格项，未穷尽不能报无解，无净收益就保留直算。

增加一组独立离散扫描。位移 d 从 0 到 600 mm，步长 50 mm。净跨 4000 − d 至少 3600，13 点应过 9 点。逐点列方向、口径、单位、余量和原因，400 刚好，450 差 50。误用中心线 4150 − d 会多放 450、500、550。再禁中间一点，两个合格端点不能推出中间连续可行。求解残差与设计余量分列，不新增语法。

**本轮边界**　本卡只提供可替换的离线比较示例和拒绝依据。要求同一组事实可交给两个外部排序函数，不在核心拥有候选搜索、偏好权重、自动写回或持久状态。实际评分差异由 AF74 复用。

**内容**　在编译器外枚举窗位与玄关修改。逐项复查严格诊断、原需求、锁和连带代价，排除不可行项后展示有区别的候选。保留输入、顺序、次数、拒绝原因和停止条件。

**证明与边界**　窗位三选一和玄关 51 项分别有反例。固定输入可重放，穷尽、预算停止与无解可区分。读数变化要解释，不能硬编码胜者、静默落盘、调用付费模型或把搜索塞进 `compile()`。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　宿主可按委托自行选下一稿。先排除不可行与必需事实未知项，再比较优先级。分别跑单一排序、两种排序同解、两种排序分歧和逐稿确认。保留可解释的未选原因。优先级不能覆盖硬要求，选稿不产生写回权限。见[共墙对照](design/ai-native.md)。

<a id="af38"></a>

- AF38 · 外部贡献入口与公开 API 最小样例 → done （#1653；`src/index.ts` 未改，过时注释转 RM9.177）

<a id="af39"></a>
- AF39 · 扩展作者自检与能力发现 → done (lab)

<a id="af40"></a>

### AF40 · 可复用内容与反例贡献试点 — `done`（#2415） · 1.5 日 · opus · 依赖AF35、AF38

**本轮边界**　先交付一套不依赖执行社区代码的标准源和期望结果。把换配置、删除可选内容、撤回署名或停止维护的处理写入离线说明。不得把审核表变成强制人工参与每次运行的步骤。

**内容**　用自有合成卫生间和卧室组件给出净尺寸、原点、适用范围、入口、湿墙、镜像、可锁 ID、正确及错误输入。提供不要求 npm 开发经验的提交说明与人工审阅表。

**证明与边界**　另一项目能复用，镜像湿墙与错误尺寸可检查。来源、署名、许可和撤下渠道齐全。无人授权只留内部样例，私有诊断与公开投稿严格分离。外部投稿与独立复用前不建投稿界面。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把贡献样例补成可重放的任务。输入含起点、目标、可改范围、坏候选与预期拒绝依据。另一维护者不读聊天即可改一处并复查。禁用个人原图、私人标识与跨仓测试依赖。

<a id="af41"></a>

### AF41 · 接收端复用与跨版本验证 — `done`（#2573） · 1.5 日 · opus · 依赖AF39、AF40、EMB.12

**复用取证（[RM-D444](rulings.md#rm-d444)）。** 同一接收方记录初装、升级、可删和仍需维护的自写检查、第二次修改及撤出所需工作。下载、源码引用和脚本演练各自记，不能代替独立接手。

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
- AF47 · 宿主能分清画不出、未检查与无提示 → done (lab)

<a id="af48"></a>
- AF48 · 保留原稿的单参数编辑示例 → done (lab)

<a id="af49"></a>
- AF49 · 托管 HTTP 路由的机器可读契约 → done (lab)

<a id="af50"></a>
- AF50 · 调用方读得出 `/check` 只做了 lint → done (lab)

<a id="af51"></a>
- AF51 · intent 能写净跨要求 → done (lab)

#### 代理自主改图与独立接手

[产品原则与共墙反例](design/ai-native.md) · [RM-D349](rulings.md#rm-d349) · [取卡](v3.md#agent-design)。沿第 10 轨推进。先用本地示例和公开自造数据，交付物必须能从空进程复算。工时为估算，不构成预算或发布日期。

<a id="af52"></a>
- AF52 · 共墙改图的独立输入与手算对照 → done (lab)

<a id="af53"></a>
- AF53 · 把操作范围和选择权限从图纸中分离 → done (lab)

<a id="af54"></a>

### AF54 · 单个候选失败后继续搜索与准确停止 — `done`（#2740） · 1.5 日 · opus · 依赖 AF37、AF53

**新增反例。** [#2668](https://github.com/ChanMeng666/archlang/pull/2668) 已修正门位建议。沿用[折线墙](../../../test/suggest-host.test.ts)的第二段墙可用、第一段有窗的情况。为隔离外墙未闭合的警告，补闭外圈并补上凹入处房间。共墙单一区间的净宽不能说明下一段是否可用。

```text
plan "Interrupted" {
  room id=a at (0,0) size 9000x3000
  wall id=w exterior thickness 200 { (0,0) (2200,0) (2200,-1000) (7600,-1000) (7600,0) (9000,0) (9000,3000) (0,3000) close }
  room id=b at (2200,-1000) size 5400x1000
  wall partition thickness 100 { (2200,0) (7600,0) }
  door between a and b at center width 900 swing into a
  window on w at 1100 width 1200
}
```

每次从原稿重新插入 `door at (x,0) width 900 wall w`，把 x 换成下列毫米数。合并编译与 lint 的诊断，有警告也拒绝。新门的 `between` 还须恰好连接 `exterior` 和 a。500、1100 与窗重叠，4500 离开指定外墙，8300 才可用。用 [AF37 的搜索](../../../tools/candidate-comparison/compare.mjs) 重放，先记录未插门原稿的诊断。按上列顺序、预算 3 时为空且为 `budget-stop`，四点正序与逆序穷尽均为 `exhausted` 且只有 8300。另用同一测试文件的 200 mm 网格例，区分格点放不下和连续区间不够宽。

**只补剩余验证。** 复用已有枚举与计数。让一个候选的生成或核对失败，保留失败依据并尝试下一项。核对失败或取消留下未知项时不能断言无解。记录取消点、重放输入与已耗次数，恢复后不重领预算。保留直接脚本对照。不开核心搜索、不改 `suggest`，不提前做 AF55、AF56。

**N1、N2**　将生成候选和判定候选分成可替换函数。只读重放固定顺序，拒绝断路或越界后继续找其他做法。计入重复、无效与失败尝试，不改变核心或宿主上限。

**验收**　只试前三处、穷尽指定离散集合、可用净宽不足 50 mm 的连续区间证明各有不同结论。打乱顺序不得改变穷尽后的可行集合。注入重复和取消，验证有界、可回退。

<a id="af55"></a>

### AF55 · 用偏好是否改变答案决定是否求助 — `parked`（[RM-D396](rulings.md#rm-d396)：有更难的案例，或 2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF54

**复核。** AF37 已有外部排序与同分样例。等 AF54 交出可复核的合格集，再验两轮取舍和求助时机。

**N2、N8**　先用明确委托选择，偏好未定时分别按保留空间和减少位移排序。只比较已确认合格项。覆盖同分、完全相同和互有取舍的数据。

**验收**　第一轮选 3,950 或 4,200 mm，若必须唯一则问 250 mm 的取舍。第二轮从 3,950 起，两种排序都选 4,100。没有排名依据或要求逐稿确认时保留分支。同分无依据时不按返回顺序挑选。

<a id="af56"></a>

### AF56 · 已授权选择的版本切换与撤回 — `parked`（[RM-D396](rulings.md#rm-d396)：有更难的案例，或 2027-03-11 复核后再排） · 1.5 日 · opus · 依赖 AF55、AF57、EMB.10、AF35

**复核。** AF57 已有换进程复查。等 AF55 的选择依据，另验并发切换和未知结果读回。

**N2**　在本地受控宿主把选择绑定到任务、可恢复原文、导入、楼层、规则与父稿。写前重新读当前选择。仅允许切换本地示例的任务指针，与写文件、上传和分享分离。

**验收**　同一结果相对父稿向右 150、相对原稿向左 200 mm。迟到、并发改稿、只改导入、重复提交、撤回和写入结果未知各测。旧结果只能保留为分支，未知先读回，不能重复写。选择状态写进 AF57 的交接包，由第二进程再验一次。

<a id="af57"></a>

### AF57 · 无对话历史的第二进程接手改稿 — `done`（#2099，余项 [RM9.433](#rm9-433)） · 1.5 日 · opus · 依赖 AF52、AF53

**边界（[RM-D396](rulings.md#rm-d396)）**　父稿由第一进程指明，原要求用 AF52 的独立清单，权限沿用 AF53。不等选稿：切换与撤回归 AF56，独立约定的通用复查归 AF36。

**N2、N5**　第一进程只交付自包含材料和下一项任务。新进程无聊天记录、无全局缓存，按原要求重测后完成第二次改动。输出可复核来源、变化、未查项和恢复依据。

**验收**　正确稿可继续。分别错换父稿、楼层、单位、工具版本、权限与外部导入。缺一项不能无声接受。交接不转移权限，禁止从预览重建原件。另测一个允许人工接管的任务。

<a id="af58"></a>

### AF58 · 由依赖变更发起一轮局部复核 — `done`（#2424） · 1.5 日 · opus · 依赖 AF57、AF35

**N1、N2**　用离线事件清单模拟共享门型更新。先找受影响的实例，分别试局部修复和共享修复。只在允许的工作副本上计算，记录结果及未受影响部分。

**验收**　和全量重算逐项核对。无关变动不发起新任务，变更重复不重复选稿，循环引用有停止依据。无法证明受影响集合时退回全量检查。不开常驻服务、定时器或遥测。

<a id="af59"></a>

### AF59 · 让外部求解器和宿主保留自己的模型 — `done`（#2543） · 1.5 日 · opus · 依赖 AF53、AF39

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 独立读回单位、墙厚、洞的定位基准和可编辑尺寸，列出遗漏和替代值。

**补验（[RM-D444](rulings.md#rm-d444)）。** 增加保留原生对象加少量自写检查的对照。逐项核楼层、曲线、身份、单位与缺失字段，注明可逆、丢失、未读和退出办法。双模型维护更贵又无复查收益时保留原生路径。不启动全模型往返或有损投影。

**N5、N8**　用同一小任务分别由确定性脚本、已有源和宿主模型转换给出候选，复用同一独立复查。记录转换前后的对象、单位、口径、遗漏和验证来源。

**验收**　删除对象、掉换单位、混入不支持的对象或过期模型应被发现。若直接脚本已等价，写清何处可跳过 ArchLang。先做示例，不引入运行依赖、新语法、插件协议或包。

<a id="af60"></a>

### AF60 · 整次委托的正确交付与返工对照 — `todo` · 1 日 · opus · 依赖 AF57、AF41、EMB.12

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 分开原生编辑、重新打开和跨项目往返。故意保留标识只移墙，接收方须找出仍在旧位置的门和两室分界。

**[双门案例](design/agent-continuation.md#latest-width)的补验**　按最终交付原文重放，分别记实际调用稿与交付稿。替代包的说明均含墙厚覆盖方法与完整小例，保留无需专用运行器的脚本对照。缺权限导致的零执行另列。先交对照设计和手算，再供 [AF112](#af112) 自动核算。

**接收端反证（[RM-D444](rulings.md#rm-d444)）。** 用合成小住宅做三轮对照设计。先让代理自由选工具，再同预算指定原生工具加少量脚本、直接脚本或 ArchLang，最后移除 ArchLang 重做。允许 Cogram Studio 配脚本。记录转换、重试、未查、接手、人工返工与总成本。缺访问权单列，不当失利。若脚本胜，说明何时可绕过本工具。

接收方无聊天历史重新打开选中稿和文件，独立核单位、原件、要求与版本。正确稿通过，双方拿错同一父稿、降低阈值、交旧 DXF 分别拒绝。AF57 不重开，RM9.433 只收余项。仅定对照与离线反例，不做付费实跑或对外声称胜出。

**N2、N5**　复用接入记录表，对照现有工具、直接脚本与受托流程。固定任务、输入、预算和接收端，记录全部尝试、正确交付、误拒、错误接受、补问、重画和恢复成本。

**验收**　缺证组与可完成组分开。零交付不报单位收益。拒绝全部、只报成功、把主动改意算求助都要被识别。本卡仍仅作内部案例核查，不付费或设新门槛。[RM9.402](#rm9-402) 只借鉴分母、失败和返工的定义，另造样例，不转用案例与成绩。

<a id="af61"></a>

### AF61 · 独立于模型的最小入口和引导删减 — `todo` · 1 日 · opus · 依赖 AF32、AF33、AF34、AF55

**入口补验**　把从相关包找回核心、直接找到核心与在已配置宿主里看到工具分开。优先复用 [AF109](#af109) 的打包件走查，确认提示删掉后仍找得到量法、未检查项和下一步。原依赖与暂停条件不变。

**本轮边界**　承接 RM5.3 的首次接入检查。从现有单一入口给空会话一个 12 × 8 m 的任务，记录安装、编译和 lint，分开实测与模拟。先找缺失信息，不另建安装页。

**N8**　比较完整说明与按需引导的同一任务轨迹。为每条必须停下的指令指出缺失事实、获取途径和会改变的结果。类型、授权和测量条件始终保留。

**验收**　逐项拿掉提示做离线负例。能恢复的口径不再重复问，坏候选可继续，预算耗尽不误称无解。只报告可重放调用、字节和遗漏，不推断模型成功率。插件冻结期间不改其来源。

<a id="af62"></a>

### AF62 · 不同空间组织方案的独立分支 — `todo` · 1.5 日 · opus · 依赖 AF55、AF59

**N1、N3**　用固定外框与同一房间清单，自造两种不同通路和分区的方案，另做一份仅换家具的对照。代理可提出额外目标，独立记录它是否被接受。

**验收**　比较房间连接、入口路径、开口、共同约束和未来改动空间。外观变化不能计为新拓扑。没有现场依据的日照、造价或结构项标为未知。保持分支可再改，不强加统一审美分数。

<a id="af63"></a>

### AF63 · 用一条可运行的第二次修改验证产品入口 — `todo` · 1 日 · opus · 依赖 AF57、AF60、AF61

**接手补验**　拒绝一次冲突后，用新进程只靠收到的原文与独立委托再改一次。若已有 [AF113](#af113) 的第二个工程，直接取其接入记录。区分同任务续用、换工程复用和外部采用，沿用原复核条件。

**本轮边界**　复用 AF61 的单入口记录验证第二次修改。缺关键步骤只补原来源及其同步校验，不分叉成另一页手写技能。沿用 RM5.3 的活例、许可和术语限制。

**N5、N8**　基于前述已通过的本地示例拟一条开发者入口。先演示同稿对错父版、局部检查通过和恢复，再把新任务交给空进程。按程序、代理、宿主分别说明责任。

**验收**　对照完全离线与能力受限的宿主。无外部采用记录不宣称普遍偏好、自动接管或节省。发布前复核实际包和站点能力。无能力时只交内部示例，品牌、插件冻结与发布门禁照旧。

#### 已完成功能在组合使用时的后续验收

[设计与反例](design/extension-handoff.md) · [取卡顺序](v3.md#extension-work) · [RM-D350](rulings.md#rm-d350)。下列旧编号说明工作沿革，旧交付保持关闭。只做本地程序、案例与对照，不扩大官方运行权限。

<a id="af64"></a>

### AF64 · 同源、同名扩展的运行差异 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF27、AF28、AF38、RM9.287

**第三方实测**　两端另核实际解析到的核心与扩展制品。包名和版本相同也可能行为不同，摘要不同也不能单独判为几何不等价。

**N3、N8**　在 `tools/extend-without-fork` 旁复用测量标记。给两个独立进程相同源，一边把半径按原值解释，另一边取两倍。各自一次只装一个定义，编译成功也可能产生不同结果。复用 AF39 的单包自检结果（若已有），这张只处理两端一致性。

**验收**　原版、变体、未装、配置未知四路。按实际加载的实现、配置和基准图元探针判断能否复用。改变无关的绘制顺序不能单凭 SVG 字节差判错。读回实际半径，证据不足时拒绝沿用旧结论。不改注册覆盖规则。

<a id="af65"></a>

### AF65 · 带损失的投影不能成为完整改稿的起点 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF28、RM9.215、AF64

**第三方实测**　补一个旧接收者只列出自动编号损失的反例。即使 dropped 非空也须逐一核对自定义对象，不能由其他对象的记录推断已列全。

**N1、N5**　把含两枚测量标记的原稿分别交给只认 Plan JSON 与保有源及扩展的接收者。两边各提一次门宽修改。先查 `dropped` 里丢掉的对象，再试把变更施回源。

**验收**　只剩投影时允许读已保留的房间事实，不能确认整稿保真或提交替换。拿回匹配原稿后只改门，复算两枚标记的几何与身份。再删一枚、改名、换父稿、换扩展各失败一次。不发明通用往返格式。

<a id="af66"></a>

### AF66 · 合并不同检查者的结论时保留各自范围 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF31、AF47、AF50、RM9.283

**N1、N8**　离线宿主并列展示编译、原始约束、托管 lint 录制样例和独立规则结果。两个包用同一短码指代不同目标，其中一个只检查一层。区分任务中必需的检查和供参考的意见。

**验收**　同码不同来源不互相抵消。独立规则通过不能消掉核心错误，空 lint、缺层、过期输入、检查未跑和运行失败分别保留。可选项缺失不阻塞无关任务。对调顺序结果不变，不新增核心诊断码。

<a id="af67"></a>

### AF67 · 两个独立修改分别合格、合并后越界 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1.5 日 · opus · 依赖 AF30、AF48、RM9.215、AF53

**N1、N2**　给同一父稿两份分别合格的建议。一份移动门，另一份改变家具位置，写入对象不同，合并后占用同一块必须留空的区域。另设一对真正互不影响的修改。

**验收**　先从原稿独立验证两份，再在隔离分支试两种顺序。用给定矩形与非零交叠面积独立核算。重查整体要求及影响范围，有冲突保留分支和原稿，不凭对象 ID 不同直接合并。顺序改变答案时不得默选最后一份。

<a id="af68"></a>

### AF68 · 自主修复遇到相反建议时停止往返 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF5、AF8、AF30、AF54

**N1、N2**　两条自造策略交替要求门向左、向右移动。每次都能单独修掉一个问题。加入仅排版变化、真正的新证据和一条可行的第三种做法，复用 AF54 的计数与拒绝记录。

**验收**　同父稿、同权限、同目标和同组相关事实再次出现时识别往返，保留冲突对并试尚未尝试的动作。几何没变但硬约定改变时重新判断。证据不足时只按既有预算停，不能报全局无解。

<a id="af69"></a>

### AF69 · 从社区清单发现能力，拒绝把收录当授权 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 0.5 日 · opus · 依赖 RM9.231、RM9.241、RM9.250、RM9.221

**清单对照。** 分别识别同仓官方包、维护者独立建库的 [Kitchen](#af89) 与第三方工具。按来源和维护者区分，不以 GitHub 托管推断第三方，不按名称把 AF96 与同名社区领域合并。

**第三方实测**　区分社区页能发现、已安装环境可解析、当前入口肯执行和这个版本已验证。清单没有写的内容留未知。作者如何更正条目见 AF88。

**本轮边界**　与 RM9.205 分工，使用同一清单模拟下架、版本缺失与同名替换。说明文件里写的运行指令仅作数据处理。只读发现不得安装、执行或改变信任。

**N3、N8**　在离线示例只读现有 `site-shared/community.json`。输入三类任务，找潜在工具，指出匹配依据及缺失的版本、用途和许可信息。包含相近名称、条目缺图和描述中的指令式文本。

**验收**　能区分候选、已在本机核过的能力和无证据。描述、安装示例、图片和链接均只作数据。零下载、零外部执行、零外发。若现有清单已够用就交示例，不增字段、目录、搜索服务或背书。

<a id="af70"></a>

### AF70 · 缺少扩展时跨入口降级与恢复 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF29、AF49、AF50、RM9.221、AF64

**第三方实测**　加一个由作者显式绑定定义的本地命令作对照，分别给出宿主错误、图纸无效、检查未运行和有效无发现。不要把作者的退出码套给官方 CLI。

**N5、N8**　用 AF64 的标记稿和普通稿比较库、CLI 与托管契约。离线复用已有契约与固定响应，记录谁能执行、谁只能保留源、哪项必需结果仍缺。刻意将含私有条件的资料限制在本机。

**验收**　同一标记稿缺扩展时，库函数 `lint()` 可返回空数组，CLI 的 lint JSON 却报告解析失败。只报告实测现象，不把所有解析错都归为缺插件。本地能力恢复后从原件重放。无授权时不切换到联网入口、不删语句凑通过、不按清单自动安装。

<a id="af71"></a>

### AF71 · 升级一个依赖后重放整条扩展链并回退 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1.5 日 · opus · 依赖 RM9.70、AF39、AF64、AF66

**第三方实测**　把移除扩展后能打开普通稿与能复原专有稿分列。恢复时核实实际解析的 peer 与旧配置，离线复装须说明缓存前提。

**N3、N5**　用两个自造独立程序模拟读数与下游估算。固定核心，替换上游读数约定，让两个程序仍能各自成功，最终数量却变化。现有社区哨兵和 AF41 的真实采用调查均不改。

**验收**　在旧组合、单独升级、兼容升级、回退四路复核单位、数量、输入版本和丢失项。必需依赖缺失或成环时停止该链，可选依赖撤下只降级受影响项。回退复得旧数且不重用新缓存，不下载外包、不改 CI 或依赖锁。

<a id="af72"></a>

### AF72 · 用现有公开事实拼出两种独立的空间策略 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1.5 日 · opus · 依赖 AF38、RM9.193、RM9.217、AF66、AF67

**示范复用。** [Kitchen](#af89) 的移动量、接点偏移是同一程序的排序对照。第二个独立策略仍要更换实现，用 [Furnish](#af90) 的锁定件复核，不能拿三个按钮替代两位提供者。

**本轮边界**　沿用 AF74 或 AF77 已有夹具时只计一次成本。本卡只验两个独立策略能否替换与组合，不造正式优化器，二者未就绪也可用原样例。

**N1、N2**　沿用 `engine_facts.mjs` 和拆改对账样例。一个程序以可用前方净空为目标提议家具位置，另一个以保留原件和少拆改为目标。两者只读公开事实，返回有理由的候选，宿主可替换其中任一个。

**实例边界。** [#1682](https://github.com/ChanMeng666/archlang/issues/1682) 展示的地暖回路和穿墙点优化由外部程序完成。厨卫摆放沿用 [RM9.376](#rm9-376) 的同图反例，区分目录要求、声明值与实际阻挡。厨房用给排水点、烟道，卫浴用立管作外部输入，缺项明示。可选建议用源位置与替换文本或独立稿返回，未接受不改原图（RM-D272、RM-D273）。不要求先实现新规则，不做布管、结构校核或专用求解器（RM-D245、RM-D300、RM-D318）。

**验收**　固定小平面手算一个相交、一个恰好接触、一个未知前方的例子。两种偏好能选出不同合格稿。缺数据不得替换为零。用同题短脚本对照，工作量更小时保留简单路径。不将风格、地区规则或统一总分写进核心。

<a id="af73"></a>

### AF73 · 扩展作者交给另一个项目的第一次复用 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF38、RM9.222、EMB.9、AF40、AF69、AF70、AF72

**第三方实测**　从 AF86 的实际交付件接手，不借作者目录的类型声明和依赖。除了首次运行，还要独立改一个输出可测的参数。AF87 只提供模拟基线。

**N3、N8**　让一位作者或代理给出可公开的输入、适用范围、输出、反例、许可及撤下方法。接收端从干净目录复用其中一项策略，换一项要求，再移除它。不读上次对话，不依赖开发仓库内部导入。

**验收**　原作者自测、模拟接手、独立团队再次使用分别记录。删除策略后普通源仍可重开，专属语句交给 AF70。量首次成功、求助点、二次改动和升级返工，交 AF41 复用。没有独立需求就止于本地说明，不建设市场或发起外联。

#### 现有能力拆分前的交接实验

[分工表](design/extension-scope.md) · [取卡](v3.md#scope-work)。旧交付保持关闭。全部使用自造或仓库公开输入，只做本地示例、验证与缺口记录。每张先找已有交付，能复证则直接收口。

<a id="af74"></a>

### AF74 · 可替换评分与原要求分开验证 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 RM9.20、AF31、AF38

用 studio 的同一扇窗给出 1500 与 2400 mm 两稿。现有两种 taste 读数见[分工实验](design/extension-scope.md#scores)。外部排序器只读公开输出。分别给定同分时少改、优先提高所选评分、窗宽上限三项条件。

**验收**　先验证原条件，再排序。前两种偏好可选不同稿，有限宽时高分稿也会被拒。换掉排序器不改变原件、几何、诊断或已有分数。无覆盖、缺房间或分值不可比时明示未知。只做本地对照，不加内置风格或公开排名接口。

<a id="af75"></a>

### AF75 · 替换自动布置时保护原有对象和拒绝理由 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 RM9.11、RM9.56、AF35、AF53

**恢复时补验（[RM-D444](rulings.md#rm-d444)）。** 宿主保存原清单，按层和指定卧室查最低数量及明确留空房，不能取运行期间的最大数量。按层、实例路径、对象和来源认原件，查所在房间、宿主及相对偏移。锁房间轮廓不等于锁里面的床。可删、换、移及可改属性逐件授权，沿用 AF53 的操作与选稿分权。版本由宿主独立核对，AF56 恢复后复用它的检查。属性、功能另见 AF98、AF99。

两卧室的两床挤在一室、移到客厅、同款互换、删旧添新与跨层重名都要逐项判。无唯一映射待核，不能凭距离认领。获准合并卧室或门随墙且相对偏移不变的正例按新约定通过。本卡仍按 RM-D389 暂停。

**下游复核。** 把已锁定件、允许移动件和明确留空房分别作为 [Furnish](#af90) 的独立输入。此处只留最小反例，完整布局算法在外部仓库。

在同一父稿分别试用内置布置和宿主自写的单件放置。用两件同型家具、一件锁定、一件允许移动，另有一间明确要求留空。作一版暗换两件身份、警告总数没增的坏候选。

**验收**　对照对象、位置和留空要求独立复查。把内置结果也当候选，不能把内部“不更差”的有限保证外推至宿主约定。身份不明不自动写回，撤掉提供者仍可复算原件。不扩大内置家具算法或改变既有默认。

<a id="af76"></a>

### AF76 · 可拆除的图面符号与图纸事实分离 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF38、RM9.64、RM9.192

同一份标准源，在外部把百叶纹样与折断线分别当绘图层试画，复用 RM9.83、RM9.86 的反例。图案跨过墙与门，旋转、裁切并并排展示两份，故意把第二稿的图层套到第一稿。

**验收**　坐标、比例、楼层和原稿不符就拒绝套用。撤掉后默认图、净面积、洞口、诊断与原件一致。只给有证据的目标格式出图，缺图层须告知。若要求是可量取的百叶或真实截断，明确不能满足。不申请语言词、样式包或新加载器。

<a id="af77"></a>

### AF77 · 把拆改数量交给可替换的计价器 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 RM9.48、RM9.217、AF38

**下游复核。** 让 [Estimate](#af93) 的明细能够追回每个来源对象。规格、损耗、采购取整和外部价格属于该独立仓库。

沿用已对账的拆改稿。两个独立本地函数分别按件和按长度计自造点数。使一个输入漏单位、另一个把保留项当新增，再让两处相反错误恰好抵消总额。

**验收**　按对象、状态、单位、费率版本逐行回读，不能凭总额一致接受。缺单价与零单价分开。更换费率只使估算失效，图和原数量不变。记录公开输出确实缺什么，不接供应商、不写实际价格或计价 DSL。

<a id="af78"></a>

### AF78 · 同一测量供两种可选规则解释 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 RM9.71、RM9.284、AF66

**下游复核。** [Accessibility](#af94) 复用同一测量在两组阈值下结果不同的呈现办法。此处仍只核既有面积表，不扩大内置规则。

复用净高测量与既有面积表，读出可获得的原始分带。让两个外部策略按不同的自造权重计入同一带，另试恰在边界、跨层、缺分带和含洞的稿。独立手算一例。

**验收**　保留既有表和分带含义，区分实测输入、推导事实和外部结果。只有汇总值不能还原分带时，拒绝反推。写出最小缺口，外部结果不得覆盖内置名称，不加地方 profile、法规解释或合规声明。

<a id="af79"></a>

### AF79 · 未加载扩展的下一次调用是否仍独立 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · 1 日 · opus · 依赖 AF27、AF38、RM9.287、AF64

AF64 比两端解释，本卡查一个长期运行的宿主内前次调用的影响。交替调用默认、带自造主题或填充、缺定义、再默认。交错两个宿主，同名不同实现。对比全新进程，覆盖缓存命中和失败后的调用。

**验收**　同源同配置与干净进程等价，未知依赖不能借前一次的能力通过。读回实际可见差异，复算原件的事实与诊断。只测受信任的局部实现，明确区分按次接口、全局配置与任意代码副作用，不声称沙箱安全。若复现污染，独立缺陷卡附最小序列。

#### 第三方作者从空目录到交付

按[实测与复现步骤](design/extension-author.md)和[统一顺序](v3.md#scope-work)取卡。复用 AF38 的公开例子与 AF39 的能力表。使用自造输入，走发布包根导出。工具先做成独立于编译器的本地样例。新公共契约、修改铁律、外部执行或发布不随这些卡获批。

<a id="af80"></a>
- AF80 · 从已安装包找到可运行的扩展起点 → done (lab)

<a id="af81"></a>
- AF81 · 确认安装物具备主线已经修复的能力 → done (lab)

<a id="af82"></a>
- AF82 · 严格 TypeScript 写自定义图元的类型边界 → done (lab)

<a id="af83"></a>
- AF83 · 区分空结构差异和自定义对象未变 → done (lab)

<a id="af84"></a>

### AF84 · 作者可复用的图元正反例测试工具 — `done`（#2302） · 1.5 日 · opus · 依赖 AF39

**N1、N3**　把 AF39 的自检条目做成可复制的本地测试函数。作者给定义、输入和独立预期，工具逐例返回步骤、对象、实际值、期望与缺测原因。测量标记与矩形共用一次，结果可由进程退出码和 JSON 读取。

**验收**　覆盖单位、旋转、镜像、非法尺寸、中文定位、缺变换、漏算边界与绘制成本。故意交换轴或少报一个图元须在对应步骤失败。再用宽度参数 P，分别不声明读取、完整声明、漏报 P 和给出畸形声明。逐一改变 P，对照实际顶点、依赖事实和锁。声明合法但漏掉 P 时也须发现解释缺口。只对已知样例核算，无公开观测时明确缺测。区分编译失败和未执行检查，不改核心预算、不声称能约束任意 JS，不上新测试包。

<a id="af85"></a>
- AF85 · 本地调试一次改动并撤掉过时预览 → done (lab)

<a id="af86"></a>
- AF86 · 从实际压缩包验收接收端安装 → done (lab)

<a id="af87"></a>

### AF87 · 把同一份开发任务交给两种编程代理 — `done`（#2539；Codex 一侧已补） · 1 日 · opus · 依赖 AF80、AF86

**可直接接手的题目。** 选 [Kitchen](#af89) 的目标坐标偏好。给公开仓库和验收坐标，另存标准源，移除排名函数再用独立接点程序读回。两卡共用一份结果。

**N3、N8**　交一份工具无关的短任务，分别说明 Claude Code、Codex 如何显式读取。只给安装说明、例图和目标。第一轮写扩展并打包，第二轮去掉对话，只给交付件，改阈值、修一次错误再撤下。另用直接脚本作对照。

**验收**　留任务原文、可见材料、版本、独立断言、失败步骤、定位往返与额外求助。漏读说明、依赖原仓库或删掉专有语句都算失败。无已获准环境只做本地机械复演，逐工具标未测。模拟、真实会话和独立作者分列。不触发付费评测，不改用户配置、技能或审核冻结材料。

<a id="af88"></a>

### AF88 · 作者提交、修正和撤下社区条目的本地演练 — `done`（#2335） · 0.5 日 · opus · 依赖 AF38、RM9.231

**N3、N8**　按现有收录规则，以虚构的独立工具和包各走一次作者路径。对清单副本检查来源、许可、适用版本依据、用途、维护入口和停止维护时的说明。分清收录所需信息与作者自愿提供的兼容记录。

**验收**　演练来源失效、缺许可信息、更名和撤下请求。说明作者到哪里修正、维护者怎样核对、历史项目如何恢复。用现行流程可完成就只补缺失说明。AF69 负责读端。无真实提交、外联、目录变更或自动下载，不增加收录门槛。

<a id="af89"></a>
### AF89 · ArchLang Kitchen 厨房摆位与接手验证 — `done`（#2233；维护者自测，不算真人接手） · P0 · 余 0.5 日 · opus · 依赖 AF38、RM9.193、RM-D380

**交付。** [独立仓库](https://github.com/ChanMeng666/archlang-kitchen) 的[首个可重放版本](https://github.com/ChanMeng666/archlang-kitchen/tree/57fac24c27ee1f734886ddc593cc75b9bd1348bf)以公开安装包为唯一产品依赖。打开离线报告，比较少移动、靠近接点、最小化两者较大值。原图水槽前 750 mm，项目声明 1000 mm。沿对墙每 100 mm 一处，41 处中 28 处通过。折中稿只改洗碗机左缘 1500 → 2300，独立程序从 `.arch` 复读中心 2600，与项目指定接点 3100 相差 500 mm。沿墙偏移不代表管长。默认净空漏检仍归 RM9.376–377。

**余项。** 用 [AF87](#af87) 的无对话交接法，在编译器仓库之外只给公开仓库、说明和目标。记录第一次运行与第一次改写。新增偏好 3200 应选 3200，改成受阻的 1500 应选 900。复核恰够、少 1 mm、无解、越界、缺接点、不支持的布局和坏源。下载后移除示范代码，只用标准工具重开。对照原件字节、设备身份、唯一改动及独立读数。分别记录维护者自测、真实接手和 AF41 独立复用。公开展示归 RM9.205。

**测试（2026-12-24 补）。** 示例仓库自己的 CI 在同一提交 bec8fc2 上跑过 `npm test`，Node 22 与 24 都通过（[运行 50957673629](https://github.com/ChanMeng666/archlang-kitchen/actions/runs/50957673629)）。走查中发现的四处小问题见 [RM9.468](#rm9-468)。

<a id="af90"></a>
### AF90 · ArchLang Furnish 全屋家具布置 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 首例 3 日 · opus · 依赖 AF75 的保留物反例、RM9.192

独立开源仓库拟名 `archlang-furnish`。先在客卧各放一件家具，保留已有床和指定留空房，再把局部候选组合成全屋方案。读取房间净环、洞、门扇、柱、已占地和已声明使用带。允许移动的对象与偏好单独给。比较少移动和通道较宽两版，给出标准候选稿、拒绝理由和逐对象变化。沿用 AF72 的替换试验，搜索有候选上限。

**验收。** 锁定件未动，两件同型物不串号。单独合格但组合堵门时拒绝，洞内、柱前和跨层同坐标分别测。未覆盖的净空不能凭零警告放行，RM9.376–377 未落地时用局部独立检查或标未知。撤掉布置器后能重开候选。交一份只换排序的贡献示例。

<a id="af91"></a>
### AF91 · ArchLang Heating 地暖可铺范围与回路比较 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 首例 3–4 日 · opus · 依赖 RM9.192、项目提供的分集水器与禁铺区

独立开源仓库拟名 `archlang-heating`。从净地面扣除孔洞、固定件及外给退让区，先出覆盖图和面积账，再在给定间距、分集水器、可穿越点与长度上限下比较两组分区和回路路径。分别列服务连接段、铺设段、回路总长和未覆盖区域。注明 [#1682](https://github.com/ChanMeng666/archlang/issues/1682) 与 [gerontec 的实铺对照](https://github.com/gerontec/archlang-section/tree/main/human_design)，用自写平面复现取舍。

**验收。** 矩形手算面积，带洞凹室核路径全段。穿禁区、回路断开、长度超限必须指出具体段。连接最短和总长最短可选不同候选。无接点时只交面积，不猜穿墙点。教读者替换分区策略。未经热工、水力和安装核对不可写成施工方案。

<a id="af92"></a>
### AF92 · ArchLang Structure 墙柱对齐与屋架几何 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 首例 3 日 · opus · 依赖已解析的跨层坐标、公开屋面几何

独立开源仓库拟名 `archlang-structure`。按轴网对齐两层平面，在叠图上标明墙段重合长度、柱心偏移和洞口冲突。第二例读双坡面、开洞和项目另给的梁线、间距，画椽条与洞边构件的几何候选，给出可追溯的端点表。对照 [archlang-roof](https://github.com/gerontec/archlang-section/tree/main/roof) 的多层前提，优先复用可读成果，不复制求解器。

**验收。** 对齐、错 1 mm、悬挑、斜墙、跨洞与层号不同各一例。先直接核坐标，[J18](../preview-and-remodel/cards.md) 的墙柱叠合限制单列。缺坡面或支点就留空。可替换间距规则。RM9.63 只管显式标注，不从几何猜承重、截面选型、荷载或可拆性。

<a id="af93"></a>
### AF93 · ArchLang Estimate 工程量、材料与估价 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 首例 2 日 · opus · 依赖 RM9.48、RM9.217、AF77 的逐行对账

独立开源仓库拟名 `archlang-estimate`。把 `takeoff` 的面积、长度及计数与项目给出的规格、包装用量、损耗和带日期的单价表分开。示例用自造单价，交分层明细、来源对象、计量单位、取整前后数量及两稿差额。输出 CSV 和 JSON，给读者替换价目表。

**验收。** 保留、拆除、新增分列。核同一对象不重复、跨单位换算、按包装向上取整、相反错误抵消、换币种与缺价。换费率不能改变数量。无规格时停在工程量，缺价行不计作免费，不从墙长推断钉数、采购承诺或施工顺序。

<a id="af94"></a>
### AF94 · ArchLang Accessibility 无障碍动线与回转空间 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 首例 2–3 日 · opus · 依赖 AF66 的检查范围、公开通行及门扇事实

独立开源仓库拟名 `archlang-accessibility`。从入口到卫生间检查连续净宽、门扇扫掠、洁具前操作区与轮椅回转空间。由项目提供通行轮廓和阈值，输出瓶颈位置、实测净距、未检查段和可视化叠图。同一图换两组演示阈值，复用 AF78 的判定分离办法。

**验收。** 恰好通过与少 1 mm、可进不可转、柱子侵入、滑门与平开门、台阶信息缺失分别验证。门洞标宽不能直接代替实际通行净宽。缺关键量只报告已知段。读者可替换一条判据。RM9.91 仍按原裁定，不引入默认法规或合规结论。

<a id="af95"></a>
### AF95 · ArchLang Solar 屋面光伏排布 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 首例 2–3 日 · opus · 依赖 AF92 的坡面、开洞对照样例

独立开源仓库拟名 `archlang-solar`。在屋面局部坐标扣除天窗、烟囱、退距和检修通道。项目给板型、尺寸、间隙及是否允许旋转。输出两种朝向的组件编号、数量、覆盖面积、放不下的位置及原因。与 gerontec 的屋面工具交叉核对一张自写多层图。只依赖公开事实和可复制样例。

**验收。** 水平投影与坡面实长分算。边界刚好、差 1 mm、跨屋脊、斜边、穿孔与无可用面逐片验证。缺坡面方向或尺度就不推算。换板型可复算，组件数不推导年发电量、结构安全或接线方案。

<a id="af96"></a>
### AF96 · ArchLang MEP 给排水、电气与设备协调 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P3 · 首例 3 日 · opus · 依赖 AF89 的接点例、AF91 的禁穿区例及项目点表

独立开源仓库拟名 `archlang-services`。保留 [bytesCaleb 的 archlang-mep](https://github.com/bytesCaleb/archlang-mep) 的名称和署名。先用同一单层图对照已有服务图与设备表，补可独立复核的接点、设备及穿越冲突。读外给的立管、接线点、禁穿范围及系统归属，输出分系统叠图、待确认项和带对象编号的冲突表。无社区工具时仍可从标准图和自写点表运行。

**验收。** 缺接点、同名跨层、穿禁区、导入单位错和两系统投影相交但缺高度分别验证。区分投影冲突、已知实体相交和资料不足。给出替换一条设备配对规则的示例。不得冒充社区包、自动执行外部程序、臆测管径和回路或承诺合规。

#### 空间事实与局部修改（[RM-D444](rulings.md#rm-d444)，[对照与边界](design/spatial-review.md)）

下列七卡沿用当前手头工作与 [v3 的取卡顺序](v3.md#before-review)。先写可离线推翻的最小样例，用独立算式或原约定核对。已有接口足够就用反例和接入说明结卡。缺口另列影响和证据，本组不预批改语法、加依赖或改默认输出。

<a id="af97"></a>

### AF97 · 逐项说明跨层修改还没有查到什么 — `done`（#2541） · P1 · 未估 · opus · 依赖 AF36、RM9.215、RM9.498

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 过期绿灯、只解析成功、能保存和当前稿满足要求分开报。检查报告与实际交付物各自核版本。

把原约定、父稿、选中稿及版本固定在候选之外。逐项对照现有改动预览、锁、约定回执和交付文件。列出楼层、实例、来源、所读字段、实测值及口径，区分满足、违反和未核实。未核实要给原因和下一步。缺硬条件的证据就不能自动采用，保留原稿。

**验收。** 在首层相同、楼上少一件的两稿上只读首层，必须报漏查。普通差异为空时仍核显式锁，分别试换同名物件、削弱要求、预算截断、交错版本和无变化原件。拒绝要命中指定条款，不能靠无关语法错误。已有回执能回答时不另设协议。

<a id="af98"></a>

### AF98 · 把保留原件和准许替换分别验到属性 — `done`（#2555） · P1 · 未估 · opus · 依赖 AF97、AF53

宿主保管原对象、版本、可改属性、单位、允许操作和下限。用同件保持原尺寸、同类替换有下限、明确准许改宽三条独立约定，分别报告对象是否保留与操作是否获准。复用已有身份和锁，RM9.592 的缩放限制不代表授权。

**验收。** 一张 1500 mm 的床换成 1000 mm，数量合格也违反 1400 mm 下限。未授权换同款仍拒绝，明确允许换成 1500 mm 同类可通过，缺尺寸或身份不唯一待核。过期许可、候选自签、选稿权都不能代替当前稿的授权。不更改内置家具定义。

<a id="af99"></a>

### AF99 · 确认床还在时能否走到床边使用 — `done`（#2573） · P2 · 未估 · opus · 依赖 AF98

只选一个床边操作区，宿主显式给方向、门扇开启状态、所需净宽和入口。引用现有占地、间距及通行读数，分开列静态碰撞、开合干涉、操作区与到达路径。没有量到的扫掠或检修空间须单列，不能用静态间距代替。

**验收。** 同床同房，分别用空出、操作区被柜挡、门能开却走不到三种情形。补一个吊柜与台面平面相交但高度分离的反例，缺高度报未核实。只依原约定判断，不把建议性检查变成强制规则，不做通用运动仿真。

<a id="af100"></a>

### AF100 · 同层两房移墙后的净面积转移 — `done`（#2555） · P2 · 未估 · opus · 依赖 AF37

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 同层重叠只计一次，区分逐间总和与覆盖并集，以未取整尺寸独立核净转移。

在有唯一映射的同层相邻矩形上，固定外轮廓、墙厚和净面积口径。逐房列来源、单位、新增区域、减少区域与有符号差值。以原图和改图的实际边分别求差，不能只比较总数。

**验收。** 共墙有效长度 5000 mm，平移 300 mm，两房各增减 1.50 m²，总量守恒。反向改回须互换增减。只改标签、图纸朝向或线型应为空。跨层重名、曲线、凹形或映射缺失超出示例时交代缺口，禁止用包围盒或零面积顶替。

<a id="af101"></a>

### AF101 · 从入口到卧室逐段解释首先卡在哪里 — `done`（#2539） · P2 · 未估 · opus · 依赖 AF30、RM9.593

先用收敛后的出口与连通事实复盘指定路径，足够就只写读法。仍缺证据才做一个离线示例，分开共边、实际开口、通路、用户指定的净宽及障碍物。指出沿行进方向首个有证据的阻断点、对象与余量，前段未知时不可声称找到了首处。

**验收。** 有边无门、开口过窄、家具挡门、另一条路可走、仅相机能跳入和全程达标分别核验。指定路线失败不等于所有路线失败。不复制全路径表，不新增疏散合规结论。

<a id="af102"></a>

### AF102 · 追溯同一层的局部高度与绝对标高 — `done`（#2539） · P2 · 未估 · opus · 依赖 RM9.584 的楼梯核对

沿用同一楼梯对象，以毫米列楼层基准、局部原点、完成面、墙顶、平台、洞底顶、门头、窗台和宿主。对平面、检查、剖面与网格标注读数来源及坐标变换。分别列显式值、推导值、默认值、未知和预算省略。

**验收。** 只移动一个楼层基准，核关联对象的绝对标高、未动对象和不变的局部距离。含负层、错层或缺中间层例。独立手算可找出重复叠加或漏加层高。已有字段直接引用，禁止把渲染回填当成设计实测或把三维包引入核心。

<a id="af103"></a>

### AF103 · 翻转或拆分宿主后还能否认出原来的墙侧 — `done`（#2573） · P3 · 未估 · opus · 依赖 AF102、AF35

**[GR5 补验](design/gr5-replay.md)（[RM-D446](rulings.md#rm-d446)）。** 标识稳定仍须核宿主、侧别与洞中心。16 mm 的沿墙偏移和只改门扇开合分别判。

只做离线反例。先用现有层号、实例路径和标识，记录宿主、侧别、方向、相对偏移和映射依据。以门贴墙为主例，核同一办法能否解释洞边、楼梯平台或屋面引用。

**验收。** 同一宿主平移可追踪，翻转能解释侧别。拆墙后有两个候选、同名跨层或替换对象失去对应时须待确认，不按最近线段重新认领。若现有信息足够就停止，不增加接口、连接语法或通用几何内核。

#### 让另一位代理接着改同一张图

[同一户型的算例、职责与停止条件](design/agent-continuation.md) · [取卡](v3.md#agent-continuation)。只用独立合成输入和现有公开接口。以下各卡都须交可重复运行的正反例，报告漏查项。共用 §0 门禁。

<a id="af104"></a>

### AF104 · 移回隔墙，保留最近一次确认的门宽 — `done`（#2722） · P1 · 1.5 日 · opus · 依赖 AF57、AF98

**N1、N2**　在 `tools/editor-host/` 的接手示例旁加双门版本和独立进程测试。宿主从自己的记录给出当前父稿指纹、原要求、最近确认的改宽决定和本次可移动范围。接手进程只拿这些与源文件。输出接受或拒绝、逐项依据和下一次可编辑的原文。复用 AF57 的独立委托与 AF98 的属性核对，别让发送者同时给答案和标准。

**验收**　用[一毫米分支](design/agent-continuation.md#latest-width)从 5000 回到 4500。`entry` 与 `east` 不动，`inside` 西移 500 mm，仍连原两室、开向卧室、宽 1049 mm。让旧稿把宽度退回 900 mm，两把锁虽通过也拒绝。第三例把旧委托与旧稿成对交回，凭宿主的当前记录拦住。锁整扇内门会误拒合法移动，须有反例。

**边界**　提交前再核父稿。已过期、要求缺失或开向不可核时保留当前稿，指明待核字段。不得新造存档协议、替人确认改宽或把拒绝稿变成下一稿。

<a id="af105"></a>

### AF105 · 房宽由表达式决定时，让代理沿获准的参数继续改 — `done`（#2809） · P1 · 1 日 · opus · 依赖 AF13、AF104

**N2、N8**　在同一宿主补一个可调用的改稿函数和示例。先演示 `edit` 对 `size (split - 100)` 返回 `expression`。只在委托明确准许修改 `split` 且它是唯一顶层数字字面量时，调用 `applyLetOverride` 生成候选，用 `impact` 比较全部受影响对象，再走 AF104。对照直接绑定的房宽仍走 `edit`。多一层派生绑定出现 `unreported-read` 时保持拒绝。把拒绝后下一步写入示例用法。

**验收**　4500 → 5000 只替换一个数字，两室净面积各转移 3.80 m²，保留注释及原警告。9000 冲突后仍返回 5000 的原文。父稿仅多一个换行也要触发 `changed-draft` 或等价的宿主拒绝。另测参数被额外房间引用、目标未授权、同名遮蔽、绑定本身是公式。解释影响或停止，不能擅改额外对象。

**边界**　不得从房宽反推可写权限、通篇替换数字或放宽 `edit`。不做通用代数求解。最终交付块若和检查输入的字节不同，重新检查交付块并记录新指纹，否则只保留已验原文。

<a id="af106"></a>

### AF106 · 回答门净宽时交出量法、适用对象和缺证项 — `done`（#2809） · P1 · 1 日 · opus · 依赖 AF101

**N1、N3**　为现有入口通路示例补一份能由程序读取的逐门读数和人读输出，复用 `src/analyze/access-graph.ts` 现行规则与公开结果。每行保留门标识、扇数、名义宽、单扇扣减、估值、实测所需的角度和两侧基准。图上的最窄段与单扇分列。量不到的字段留空并解释。

**验收**　单扇 900、1049 mm 在默认扣减 60 mm 下各估 840、989 mm。另给合成剖面，开至 90° 的门扇面至止口正好 1000 mm，把手再占 45 mm。把手处、止口处、平面估值三列不能替换。去掉剖面后不能声称实际净宽达到 1000 mm。加入双扇和无门扇洞口，核扣减次数，不能把入口的瓶颈归到内门。

**边界**　测试从示例输出读数，禁止复制核心算法充当实测。若缺公开字段，先标缺证并给最小复例。不改默认余量、不发布合规判断、不从宽度承诺通行。

<a id="af107"></a>

### AF107 · 移墙失败时分别指出取整漂移、墙垛冲突和入口改属 — `done`（#2807） · P1 · 1.5 日 · opus · 依赖 AF104、AF103、AF37

**N1、N2、N3**　给双门示例加一张按候选返回的变更表和回归测试。读取 `impact` 的锁检查、两侧诊断、实际位置与宿主。显示请求位置、落地位置、受影响的开口、原因和仍可编辑的稿。保留未检查、检查发现变化、检查通过三种状态。

**验收**　在 [10 mm 网格](design/agent-continuation.md#grid)上跑 8400、8405、8410、9000 mm。依次看到通过、两项各东移 10 mm、后两者 `E_OPENING_NIB` 且锁未查。绝对坐标的对照在 9000 处即使位置未变也拦住入口改属。删除内门另测连通要求。交换探索次序，最后接受稿仍由委托决定。

**交付前检查**　用[门离墙和越界反例](design/agent-continuation.md#off-wall)核对门洞两端和宿主。保留核心现行警告。若委托明确要求可用入口，不能仅凭出图成功交付。

**给出选择**　对 9000 冲突，复用 AF37 离线核[三种改法](design/agent-continuation.md#alternatives)，逐行列出放宽哪条要求、仍不满足什么、能否恢复。不得把能出图的方案标成已获准。

**边界**　禁止把未查计作锁违规、跳过宿主核对或默认采用最近可行解。8400 只适用于所给门宽、网格、量距方法和墙厚，不许写成普遍极限。

<a id="af108"></a>

### AF108 · 在实际交付的 DXF 里核对门洞、铰链和开门弧一起走 — `done`（#2807） · P2 · 1.5 日 · opus · 依赖 AF104、AF103

**N5**　扩展 `scripts/dxf-receiver/door-change.ts` 及其 Python 回读和测试。现有改宽例保留，新增平移例。接收进程从发出的 DXF 还原单位、图层、洞边、门扇端点和开门弧几何，按源稿约定独立核方向与位移。给出可定位的失败实体和量差。

**验收**　隔墙与内门同移 500 mm，外门、东窗原地。分别注入只留旧弧、只留旧门扇、整份旧图和同名异层四个负例，重算文件摘要仍能发现。换单位或图纸比例先还原模型尺寸。弧若被离散，记录可证的误差范围。证据不唯一时返回无法判定。

**边界**　发件清单、标识相同或源稿正确不能代替回读。未输出的实体不得臆测，不要求第三方往返、不扩展格式或解除 AF42。

<a id="af109"></a>

### AF109 · 从 3D 包或网页组件找到核心包并完成第一次检查 — `done`（#2722） · P1 · 0.5 日 · sonnet · 依赖 AF32

**N8**　从 `packages/archlang-3d/README.md`、`packages/web-component/README.md` 和核心包各自打包后的可见说明起步。为前两者补齐到核心检查示例缺失的那一步，沿用现有链接和 `site-shared/doors.json` 的入口。用离线测试从实际包取说明，解析到同一个带版本依据的小例，空目录用本地打包件跑通。

**验收**　不要求事先知道核心包名。三路均能定位可编辑源、运行一次成功检查和一次冲突检查，区分仅预览与已检查。故意断链、错指同名包、只装预览包缺核心时须暴露缺口。记录所需步骤和首个失败位置，原入口足够就只补测试。

**边界**　不改品牌、插件镜像来源或包版本，不发布、不做实时排名测试。生成段落只从源头修改。AF61 的引导删减仍等原条件。

<a id="af110"></a>

### AF110 · 工具被客户端取消时，明确告诉接手者哪些检查没有运行 — `done`（#2809） · P1 · 1 日 · opus · 依赖 AF32、AF57

**N8、N2**　在宿主示例补一个离线可调用的执行记录器与假客户端。按请求关联客户端许可结果、是否送达、工具返回的候选指纹、诊断和核对范围。让调用方能拿到最后已验稿、待查稿和下一步。复用现有 MCP 工具，不从助手文本推断执行。

**验收**　发出前取消时服务端计数为零。已发出但无回执时标结果未知。服务端明确拒绝 9000 才算几何拒绝。成功时须对应当前输入。再测重复回执、旧稿回执迟到、仅给 SVG 及新会话获准后重试。把首次受阻与重试分开计，旧回执不覆盖新稿。

**边界**　无客户端事件时不得猜测缺权限。无回执不自动重发，不提升权限、改全局设置、保存对话或采集线上事件。服务端不能替宿主观察未送达的请求。

<a id="af111"></a>

### AF111 · 漫游小地图分开显示看过的房间和实际走完的路线 — `done`（#2809） · P2 · 1 日 · opus · 依赖 AF101

**N4、N3**　在 `playground/src/walk-map.ts`、`walk-follow.ts` 与调用处复查现有到达事件。保留房间浏览计数，明确其含义。为步行的寻找路线、行进、到达、停止与无路提供可读状态及无障碍文本。给 `playground/test/` 加状态测试和页面交互复例，复用 `docs/lessons/entry-route/`。

**验收**　无门时跳转能看全两室，步行仍无路。首次进入目标房间后、到达终点前按停止，浏览进度可满，路线未完成。真正走完才报告到达。改图移除门、切层或切稿后旧回调不更新新稿。键盘操作与按钮得到一致反馈。

**边界**　不重做现有漫游、不改 3D 几何或自行补门。相机到达不能证明净宽、无障碍或实际可通行。已能区分的状态只加回归。

<a id="af112"></a>

### AF112 · 从离线记录算出每次正确交付的接入和返工成本 — `todo` · P2 · 1 日 · opus · 依赖 EMB.12、AF60、AF110

**N5、N8**　把 EMB.12 的记录表和 AF60 的对照设计做成一个离线计数脚本、输入样例与自动测试。读取合成事件，输出按客户端、任务与条件拆分的明细和汇总。保留自选、指定搜索、给定名单三组，分开可见、选用、真正执行、同任务再用、新项目再用和独立接收。每项给分子、分母、缺测与失败原因。

**验收**　按[成本算例](design/agent-continuation.md#cost)核首次配置、适配维护、核对与返工，分别列时间与货币。重复尝试只算一个任务，成本累加。加入取消后重试、全部拒绝、漏掉一次错误接受、缺少用时、脚本更便宜与同一操作者换项目的反例。缺测不能算零，分母为零不得报收益，同一人第二次不算独立团队。

**边界**　不装遥测、不跑付费评测、不接入真实对话。不用合成数据推断转化、市场份额、节省或支付意愿。外部采用仍按原口径单列。

<a id="af113"></a>

### AF113 · 让接入者把同一套改稿检查带到第二个项目 — `done`（#2838） · P2 · 1.5 日 · opus · 依赖 AF105、AF107、AF110

**N2、N5、N8**　在 `tools/editor-host/` 交一个可复制的命令行接入示例、最小调用说明和黑盒测试。只依赖已打包的核心与宿主自己的当前稿、改稿、约束和授权。单次调用返回进程退出状态、可读差异和可解析结果。拒绝与未执行分开，源文件始终只读。记录接入者需要写的代码和可删除的步骤。

**验收**　从空项目 A 验双门移墙，再把同一入口交给无原聊天的新进程。项目 B 换房名、尺寸、开口方位和受保护属性，改数据即可复用。故意沿用 A 的父稿、缺工具、漏掉 B 的开口或换回旧宽度均不得通过。测试从包外运行，禁止读仓库内部模块。移除示例后两项目仍能用核心读取原稿。

**边界**　先检验已有公开命令是否足够，能组合就只交组合示例。若第二个项目必须重写检查逻辑，明确剩余适配量并停止抽象。不新建托管服务、工作流、公共协议或 SDK，不以两份内部工程冒充客户。

<a id="af114"></a>

### AF114 · 在演练场调完隔墙后，能从面积变化定位到那扇门 — `todo` · P2 · 1.5 日 · opus · 依赖 AF100、AF107、AF111

**N2、N3、N4**　从 `playground/src/knobs-panel.ts` 和 `knob-delta.ts` 已有的前后两份摘要起步。给双门例补一处可收起的改动说明，按需定位到平面上的内门或对应源码。沿用现有漫游入口查看同一稿。说明所比的两个值、内门位移、保留的警告、已知开口关系和未查项。沿用现有组件与键盘焦点规则。

**验收**　从 4500 拖到 5000，净面积变化各 3.80 m²，内门向东 500 mm。未提供坐标的关系式门窗只能说关系相同，不能显示锁已通过。改为 9000 失败，保留最后有效图并说明它属于哪一稿。换例、撤销、连续拖动和异步返回时，点击定位和漫游都不得落到过期对象。补 `playground/test/knobs-panel.test.ts` 同类测试和窄屏键盘复例。

**边界**　不给每次拖动加编译，不在首屏引入 `impact` 或 3D 包，不将楼层不明、同名对象或未查尺寸标为已保留。若已有摘要不足，先交可证字段及未知项，新增接口另议。

#### 向 Rattle 学：量代理闭环，说清一次通过说明了什么

[读了什么、差距在哪、哪些不借](design/borrow-rattle.md) · [取卡](v3.md#borrow-rattle)。每张卡先交量具和它的自测，量出来的问题各自开卡。全部离线、确定、可按种子重放，不调用付费模型，不谈模型表现。共用 §0 门禁。

<a id="af115"></a>

### AF115 · 找出不计步的工作：并排比较每步耗时 — `done`（#2722） · P1 · 1.5 日 · opus · 依赖无

**内容**　加 `scripts/time-per-step.mjs` 与自测。取 `bench/gen.ts` 已有的各族确定性平面，缺的补上（叠墙、长标注、多层），每族三档规模。对 `compile()`、`describe()`、`lint()` 各读本阶段自己的计数和耗时，算每单位耗时：求值步数用 `evaluationSteps`，绘图单位照 `test/helpers/work-counts.ts` 的读法，分析步数用 `src/analysis-steps.ts` 的 `countAnalysisSteps`。各例在同一次运行里交替跑，只互相比较。同一阶段里，某族最大一档的每单位耗时超过同族最小一档的 K 倍就点名（只看随规模的增长，不比各族之间的常数），K 写在脚本头，先取 3。报告按族与阶段列出比值，没有计数的阶段单列。[依据](design/borrow-rattle.md#instruments)。

**验收**　自测在夹具模块里种一段不计步的平方循环，量具点名它；把同一循环计上步后不再点名。在 `main` 上交一份报告：RM9.184 记着的未计步前置工作要么被点名，要么写明这几族为何触不到它。同一提交连跑三次，点名的集合相同。自测给量具传入假时钟，只断言点名的集合，不读真实时间（`test/no-clock-assertions.test.ts`）。

**边界**　不设墙钟阈值，不挡合并，不改任何预算或计数权重。量出的每处各自开卡，本卡不修。接进 `nightly.yml` 另算（高风险层，等 TR25 读数）。机器忙时结果作废重跑，不放宽比值。

<a id="af116"></a>

### AF116 · 往合格的图里种一处小错，看诊断指不指得到那里 — `done`（#2696） · P1 · 2 日 · opus · 依赖无

**内容**　加 `scripts/slip-sweep.ts` 与自测。输入是 `examples/` 里能编译且默认 lint 干净的平面。算子是一张封闭的表，每次只改一处：改一个被引用的 id 的一个字母，删一条语句，删一个子句，把一个毫米数除以 1000，把开口沿墙推到墙外，把房间尺寸改到与邻室重叠，交换 `hinge` 或 `swing`，把 `uses` 换成另一类。按种子取样，每个结果一行：有没有诊断，第一条诊断的 `span` 或 `related` 是否盖住改动处，一处改动引出几条诊断，`fix --dry-run` 是否把字节改回原样。报告按算子汇总成四类：指到了，报了但指错处，连锁过多（阈值写在脚本头），没报。

**验收**　自测用三份手写小图核对四类各至少一例，位置按字节判断。算子找不到可改的文本时报错，不悄悄跳过。同一种子两次运行的报告逐字节相同。在 `main` 上交一份全量报告，写进 `docs/plans/ai-first-language/`，“没报”的每个算子给出三例最小复现。

**边界**　只读 `examples/`，中间结果写到树外，不新增数据集，不动评测语料与金丝雀。“没报”不等于缺规则：先对 RM9.0 的判定表，已声明不查的归 [AF121](#af121)，其余各开一张规则卡走规则卡的门。

<a id="af117"></a>

### AF117 · 把工具打印的每段可粘贴文字贴回原处再编译 — `done`（#2809） · P1 · 1 日 · opus · 依赖 AF116

**内容**　在 AF116 的量具上加一遍清点。对种错后出现的每条诊断，取它打印的可粘贴内容：`fixes` 的编辑，`hints` 里反引号括住的整条语句，`suggest` 的语句，`validate --json` 的 `next.hint`。各自贴回它所指的位置再编译，记四种结果：原诊断消失且无新增，原诊断还在，消失但引出新的，贴上后不能解析。另记“给了建议但不适用”：建议里的宿主、房间或墙在这张图里不存在。

**已有的清点**　固定语料上已有几份贴回测试：`test/suggest.test.ts` 把每条建议的首个候选贴回全语料，`test/lint-hint-paste.test.ts` 在带种子的随机平面上贴洁具提示，`test/hint-paste-redraw.test.ts`、`hint-paste-review.test.ts`、`hint-paste-wall-sill.test.ts` 与 `test/opening-repairs.test.ts` 各管几条规则，`test/lint-fix-texts.test.ts` 逐条手写。其中 `hint-paste-redraw` 与 `suggest` 对个别规则断言过某条建议不该出现，`suggest` 也扫过手写缺陷的夹具。本卡补的是它们之外的两件事：在自动种错的平面上清点全部打印文字，以及对每条诊断统一记“给了建议但不适用”。

**验收**　自测含一条故意写坏的提示（引用不存在的墙），量具把它记为不适用。全量报告按诊断代码列出四种结果的计数，并与上面七份测试已覆盖的代码对照，只把七份都没覆盖的列为缺口。

**边界**　只报告。修提示文字逐条开卡，改了文字要过 `lint-fix-texts`。`maybe-incorrect` 的修复不算失败，单列。带占位符的修复按占位符未填处理，不强行填值。

<a id="af118"></a>

### AF118 · 变异样本可以轮到检查规则，种下的错写明该由哪个测试发现 — `done`（#2684） · P2 · 1.5 日 · opus · 依赖无

**内容**　`scripts/mutants.mjs` 默认只取 `src/num-format.ts` 与 `src/expr.ts`，夜间任务不带 `--files`，所以改默认值会在合并当晚生效。本卡不改默认值，加一个开关 `--rotate`：按日期种子在三组之间轮换（现有两文件、`src/lint/rules/`、`src/analyze/`），仍是 40 处、同一时间预算。报告按文件汇总：哪些变异被杀、先红的是哪个测试文件、哪些存活。脚本用 `--bail=1` 且只跑最近的 20 个测试，所以规则模块上的“存活”可能只是守住它的测试不在这 20 个里，报告对这类逐条标明。再加一张手写的预期表 `test/planted-faults.json`，先收 12 条：每条写明在哪条规则里种什么错（阈值放宽一倍、漏掉一类宿主、提前返回空）和应由哪个测试文件发现；`--planted` 只跑表里点名的那个文件。

**验收**　`--rotate --dry-run` 能列出任一日期的样本。不带 `--rotate` 时样本与今天逐条相同。预期表的自测不跑 vitest，只核对每条指向的规则与测试文件都存在。`--planted` 跑完后，应发现而没发现的一条在报告里标出。存活的变异按现行做法处理：补一份成对夹具，或进 `test/mutants.allow.json` 并写理由。

**边界**　仍只报告，不挡合并。夜间任务照旧：在 `nightly.yml` 里打开 `--rotate` 或 `--planted` 是另一件高风险层的改动，等 TR25 读数。脚本原地改写文件后逐字节还原的保证不变。不把杀死率写进任何公开页，[AF120](#af120) 只引用已提交文件里的计数。

<a id="af119"></a>

### AF119 · `src/` 里每个递归写明上界，新增的没登记就红 — `done`（#2692） · P2 · 1.5 日 · opus · 依赖无

**内容**　加 `scripts/recursion-audit.mjs` 和测试。用 TypeScript 编译器 API（`mutants.mjs` 已用）在 `src/` 内按名字解析建调用图，找出直接递归与互相递归的环。每个环在 `test/recursion.allow.json` 里登记一行：环上的函数，深度由什么界住（求值器的栈计量、输入嵌套上限、几何的固定层数），守住它的测试。环里多出或少了函数，登记行不再匹配，测试失败。

**验收**　在 `main` 上列出全部环并逐个登记。登记不出上界的环各开一张卡，不在本卡改成迭代。自测种一个未登记的递归和一个往已登记环里加函数的改动，两者都红。经回调和动态派发到达的递归列为“看不见”，清单里写明这一限制。

**边界**　只看 `src/`，不看 `packages/` 与测试。按名字解析会多报，多报的写进允许表并说明，不为消除多报引入全量类型检查。不改 `MAX_EVAL_STEPS` 或任何栈上限。

<a id="af120"></a>

### AF120 · 一页说清检查通过说明了什么、没说明什么 — `done`（#2835） · P1 · 2 日 · opus · 依赖 AF123

**内容**　写一页给使用者和代理读的声明，短，能搜。六节：`compile()` 保证什么（确定、有界、纯、输出只含白名单元素，各指向守住它的测试）；`validate --strict` 通过时每个 lint 家族读了什么；按设计不查什么，每条一个稳定编号，编号留空不重排；谁会让结论失真（恶意源文件、走捷径的作者代理、扩展图元、只给 SVG 不给判定的宿主、过期的文件）；“部件 · 这里的缺陷会造成什么”一张表（解析与解析后的模型、检查规则、绘图后端、修复生成、缓存，各自是画错、事实错、漏报还是改坏源文件）；怎么测过，计数由脚本从仓库里的夹具与表算出。末尾列出想自己复核的人该读的几个文件。[依据](design/borrow-rattle.md#claims)。

**与 RM9.6 的分工**　第三节就是 [RM9.6](#rm9-6) 要交的公开“不检查清单”，不另写一份。句子取 `design/rm9.0-coverage-classes.md` §3.2 的草稿，可以改字，不能改意思。这一节随 [AF121](#af121) 进页：没有小例、也不在它的免例表里的句子不进页，11 类一条不少。第四节用 [AF123](#af123) 的对照表作依据。

**验收**　家族一节与 `lint --json` 的 `coverage.families` 出自同一份家族表，新增家族没有对应行时生成器失败。页上的每个计数由脚本算出并进漂移核对。README 以 `Limits: ` 开头的那一行原句保留（`test/readme-3d.test.ts` 逐字核对），只在行后加一个指向本页的链接。页首给出原始 markdown 的地址。

**边界**　只写测试能复现的句子，措辞用“测试过，没有证明”，不写“首个”“唯一”“保证合规”。不写评测或模型表现。表只到部件一级，不逐模块标注。根 `SECURITY.md` 会被复制进插件包，在冻结范围内（RM-D279、RM-D322），本卡不动它；解冻后再把输出安全一节指向本页。进文档站要按 `.claude/rules/sites.md` 和图片规则，落点（新页或并入现有页）开工时定，写进 PR。区域规范数字沿用现有核实等级，不新增数字。

<a id="af121"></a>

### AF121 · “不查”与“不支持”的每一句配一份仍然成立的小例 — `done`（#2835） · P1 · 1.5 日 · opus · 依赖 AF120

**内容**　AF120 第三节的每条限制在 `test/claims/` 下有一份小平面，首行注释逐字重复那一句，第二行写期望：某个家族的检查不报，或得到某个代码，或 `describe --json` 的某个事实取某个值。一个测试双向核对：页上有句子而没有用例，用例的句子页上找不到，用例的实际结果与期望不符，三种都失败。第三种的失败信息写明下一步：限制已不成立，就同时删掉用例和那一句。只收一份平面就能示范、且限制解除后期望必然改变的条目，先从 RM9.0 判为“声明不查”的 11 类里取。单份平面示范不了的（例如 lint 不读 brief）仍留在页上，在测试里列进一张写明理由的免例表。

**验收**　故意删一句、改一句、让一份用例开始报警，各得到指明原因的失败。每份用例不超过 30 行，尺寸与布置按通用形状另行设计，不取自私有审计平面。句子所说的那个家族在用例上的 `coverage` 仍是 `ran`（别的家族可以因缺 `site` 之类而跳过）；该句没有对应的家族，或那个家族在这类平面上按设计跳过时，第二行写明期望的状态。页上用一句话说明“跑了”与“查得出”是两回事。

**边界**　不借机加规则。一条限制该不该变成规则仍走 RM9.0 的判定与规则卡的门。`docs/backlog.md` 里标为 `declared` 的制图约定（标注刻度、符号超出 `bounds()` 等）不收：干净的平面在约定改变后照样干净，配了例也不会红。夹具不进 `test/defect-corpus/`，那里只放成对的规则夹具。句子只在源头一处改。

<a id="af122"></a>

### AF122 · 编译和检查都过、意思却不是作者以为的写法 — `done`（#2815） · P2 · 1 日 · opus · 依赖 AF116、AF126

**内容**　在 `docs/common-mistakes.md` 加一节，逐行列出会被接受但读法出人意料的写法。来源两处：AF116 报告里“没报”的算子，和已知的几条（英制字面量各自取整后相加，带目录符号的家具忽略 `label`，`offset` 量的是中心，没写 `id=` 的元素在前面插入语句后编号后移）。每行三栏：写了什么，编译器怎么读，怎么写才是本意。每行归入三类之一：已有警告，候选规则（开卡），声明不查（进 AF121）。

**验收**　每行由 AF126 的夹具执行：出人意料的读法用 `describe --json` 的事实断言，不靠看图。“本意”一栏的写法编译后，事实与声称的一致。归为候选规则的每行有对应卡号。

**边界**　不改语言，不加警告。一节不超过 15 行，超出的按出现次数留前 15。不写进 `spec.llm.md`。

<a id="af123"></a>

### AF123 · 代理为了变绿走的捷径，各由哪道检查拦住 — `done`（#2685） · P1 · 1 日 · opus · 依赖无

**内容**　把作者代理当作会偷懒的一方，列出让 `validate --strict` 变绿而不满足要求的做法：删掉报警的房间或家具，给警告加 `expect … reason`，删掉或放宽 `keep`，换 `--profile` 或改 `uses` 躲开规则，把 brief 定的数改成能过的数，整稿重写绕开锁，只交通过的那一层。在 `tools/editor-host/` 的示例旁给每条一份可运行的对照：原稿，走捷径的稿，现有哪条命令把它认出来（`impact --against --lock`、`validate --intent` 的 `scope`、`diff`、`validate --json` 的 `keeps`、`score` 对 `expect` 的计数）。认不出来的单列。结果是 [AF120](#af120) “谁会让结论失真”一节的依据表，所以先于它交付。

**验收**　每条捷径的对照测试断言具体字段，不断言“有某种诊断”。今天认不出来的捷径如实列出并开卡，不为凑满表格改检查。给代理的一句规则写进 `docs/common-mistakes.md`：不靠删改要求通过，通不过就说哪条没过、差多少、最近的合法改法。

**边界**　这句规则进技能要等插件冻结解除，随 AF34。不新增公开接口，不把 `expect` 改成错误，不替用户判断哪条要求可以放弃。AF36 的独立复查不重做，只引用。

<a id="af124"></a>

### AF124 · 报告：诊断里哪些数字和对象只能从英文句子里读 — `done`（#2673） · P1 · 1 日 · opus · 依赖无

**内容**　只出报告，不改 `src/`。脚本对 `test/defect-corpus/` 与错误目录的例子跑 `lint`、`validate`、`compile` 的 `--json`，从每条诊断的 `message` 与 `hints` 里取出数字和带引号的 id，逐个查它是否也出现在结构化字段里（`rule`、`related`、`fixes`、`keeps` 的行、`overprint`），或同一平面的 `describe --facts` 里有对应行。按代码汇总：句子里独有的实测值、限值、差值、主体对象、对方对象各几处。报告写进 `docs/plans/ai-first-language/`，排出独有项最多的前十个代码。[依据](design/borrow-rattle.md#data)。

**验收**　报告里 `W_ACCESSIBLE_WC_SIDE_WALL` 一行应显示：限值在 `rule.value`；实测值与差值不在诊断的任何结构化字段里；洁具与墙的 id 不在诊断的字段里，但 `describe` 里有，记在单列的那一栏。随机抽 20 条人工核对，抽样方法和结果写进报告。脚本放 scratch 或 `archlang-lab`，不进 `src/`。

**边界**　不提字段设计，那是 [AF125](#af125)。“在 `describe` 里查得到”不算缺口，但单列一栏，因为调用方要多一次往返。不读评测运行。

<a id="af125"></a>

### AF125 · 给量得出的警告补机器可读的实测值、限值和对象 — `done`（#2840） · P2 · 2 日 · opus · 依赖 AF124

**内容**　按 AF124 的前十，先做净空与开口两个家族。错误目录的条目声明本代码带哪些字段及类型（`measured_mm`、`limit_mm`、`residual_mm`、`subject`、`other`），生成的 `error-codes.md` 列出它们。诊断在产生处带上这些值，`--json`、MCP 与 LSP 在调用方要求时输出，做法照 `rule` 与 `overprint`：不进 `lint()` 自己的返回值，不动字节恒等的载荷。

**验收**　对两个家族的每个代码，字段的值与句子里的数字来自同一个变量，测试断言两者相等。不要求输出时，全部现有摘要逐字节不变。`compat-check` 把字段名当只增不减的公开面。[AF106](#af106) 的逐门读数读字段而不解析句子，作为第一个使用方；它若已交付，在本卡里改过去。

**边界**　句子不删不改。`message` 不含 id 的规则照旧，id 只进字段与 `hints`。不一次迁完所有家族，其余按 AF124 的次序各开卡。带出的 id 若是指派的而非作者写的，字段里标明，不能当编辑句柄。

<a id="af126"></a>

### AF126 · `common-mistakes` 的每一行由测试重现 — `done`（#2722） · P1 · 1 日 · sonnet · 依赖无

**内容**　照 `scripts/says-no.ts` 与 `test/docs-says-no.test.ts` 的做法，给 `docs/common-mistakes.md` 的两张表配夹具。点名了代码的行各有一个例：一份写错的小平面和一份改对的，前者经与 `archlang` 相同的命令分发得到该行点名的代码，后者不再有这个代码。要靠开关、两个版本或哈希才出现的代码（`E_LOCK_UNNAMED`、`E_SET_OVERRIDE`、`E_STALE_SOURCE`），例是一串命令，不是单份平面。不点名代码的三行（跑错了程序、编译过了就停手、整稿重写后房间漂移）列进一张写明理由的免例表。退出码一节也各有一例。`docs-site/page-pictures.mjs` 已为配图重建了其中三行，夹具与它共用，不写第二份。

**验收**　改掉表里任一个代码名，或让某条规则不再触发，测试失败并指出是哪一行。表里新增一行而既没有例也不在免例表里，测试失败。讲曲线标注的那一小节的每个断言同样有例。页上“每个代码都用 CLI 重现过”一句改成指向这个测试。

**边界**　不改表的措辞与顺序，除非测试证明某行不实，那时改文字并在 PR 里列出。夹具用通用形状，不新增夹具家族名。

<a id="af127"></a>

### AF127 · 公开写明各部分借了谁的想法，以及还没解决的问题 — `done`（#2688） · P2 · 1 日 · opus · 依赖无

**内容**　加一份公开的相关工作页，按部件列：诊断（rustc、TypeScript），按元素修改与 id 变动（D2、KCL），冲突带出处（CUE、Nickel、Pkl），有界求值，等变检查，几何裁剪，规则数字的出处等级，以及本组卡对 Rattle 的借鉴。每行写取了哪个想法，读的是源码、论文、文档还是转述，哪些没读。素材从 `docs/plans/ai-first-language/README.md` 的对照表和各 ADR 取，逐条回到原出处核对后才写。页末加一节“还没解决的问题”，五到八条，每条一两句。

**验收**　每行的出处能点开，读法一栏只用上面四个词。没有回到原出处核对过的行不进页。README 加一行指向它。

**边界**　不写“首个”“唯一”，不比较优劣，论文只引 Zenodo 预印本。许可证文字仍在 `THIRD-PARTY-NOTICES.md`，本页不重复。“还没解决的问题”属于公开定位，按 [RM-D471](rulings.md#rm-d471) 不等所有者先看：每条必须对得上仓库里已经公开的一处（[AF120](#af120) 页上的一句限制、一张没做完的卡或 `docs/backlog.md` 的一条），不写新的主张、日期或承诺，不提评测结果。照中风险层独立评审后合并，合并后把清单原文报给所有者。清单要写仓库里没有公开过的事，仍先问所有者。

#### 一份双门户型的四张交付图

[十一项职责和查重](design/four-sheets.md#scope) · [三稿手算](design/four-sheets.md#revisions) · [取卡](v3.md#four-sheets)。只规划一份离线宿主示例。下面列的是拟用路径。每张卡交可单独重放的正反例、人读结果和可解析的逐项依据。共用 §0 门禁。先核已有公开入口，已覆盖的只留回归。缺证写明原因、影响和恢复办法。不改语法、核心、默认导出或站点，不启动任何暂停项。

<a id="af128"></a>

### AF128 · 给两扇门的洞口、门框、门扇和五金逐项标来源 — `done`（#2832） · P1 · 1 日 · opus · 依赖 AF104、AF106

**N1、N3**　在 `tools/editor-host/delivery/parts.mjs` 把双门源、AF106 逐门读数和[另给的构件资料](design/four-sheets.md#door)按层、实例、门和部件对应。分别列宿主、开向、洞边、框外缘、止口、面板尺寸、铰链、把手、完成面基准和未知项。逐值注明单位、证据版本、文件位置、量法及适用修订。

**验收**（`test/delivery-parts.test.ts`）　甲稿两门同为 900 mm 仍分两行。乙稿只给 `inside` 补合成横剖，框外宽 1039 mm、板厚 35 mm、把手突出 45 mm，`entry` 仍缺资料。只换五金资料，洞宽与扇厚不动。互换两门资料、重复部件 ID、基准冲突均能点名，撤资料后相应字段回到未知。

**边界**　不把符号、默认高度或名义宽当作实装尺寸，不从一个构件补出另一个，不做通用门型库或重写净宽规则。

<a id="af129"></a>

### AF129 · 在 D201 门详图上复量门扇、止口和把手间的距离 — `done`（#2847） · P1 · 1 日 · opus · 依赖 AF128

**N1、N4**　在 `tools/editor-host/delivery/detail.mjs` 只交一张 `inside` 的带尺寸局部详图和图内定位。沿用 AF106，标剖切位置、方向、开角、框扇及五金、相对完成面标高、比例、证据和回指 A101 的门号。保存实际量面与尺寸界线，供独立量取。

**验收**（`test/delivery-detail.test.ts`）　按[截面](design/four-sheets.md#door)从成图量回 90° 时扇面到止口 1000 mm、把手处 955 mm。平面估值 989 mm 和入口瓶颈 840 mm 分列。要求把手处至少 980 mm 时不能放行。换成外门、量到框外缘或误用结构面应指出错处。移除剖面或角度后撤下无依据的尺寸并列缺项。

**边界**　不凭预览图估厚，不把合成剖面写成现场读数、加工图或通行保证。无从确定量面时停止标数。

<a id="af130"></a>

### AF130 · 从 Q301 逐行追到房间净面、门槛覆盖和窗的子件 — `done`（#2832） · P1 · 1 日 · opus · 依赖 AF104、AF100、RM9.217

**N1、N5**　在 `tools/editor-host/delivery/quantities.mjs` 复用 `describe --facts quantities` 与现有 `takeoff` 口径。交人读表和逐行对账，列行号、修订、对象 ID、来源、单位、纳入范围、算式、原值、展示值与差额。把合成铺装约定及分格表另列。按[手算](design/four-sheets.md#quantities)验表，缺来源要能回到待核对象。

**验收**（`test/delivery-quantities.test.ts`）　甲到乙两室净和仍为 87.40 m²。只铺过内门时，带宽增加 149 mm，深 100 mm，覆盖多 14,900 mm²（0.0149 m²）。乙到丙两室各转移 3.80 m²，覆盖总量不变。两房重复加带、用中心线面积替净面、先舍入再求差均失败。东窗一樘，分格资料从两片变三片只改片数，撤资料后片数未知。

**边界**　缺铺装约定不默认计入。不做损耗、采购、报价或计价器，不解锁 AF77、AF93。

<a id="af131"></a>

### AF131 · 在 R401 逐条列出改了什么、保住什么和哪些还没查 — `done`（#2851） · P1 · 1 日 · opus · 依赖 AF107、AF110、AF130

**N2、N5**　在 `tools/editor-host/delivery/revision.mjs` 读取宿主的原要求、选定父子稿、逐对象变化、数量行和执行记录。交一张修订与复核表，每条有修订号、变动原因、前后值、单位、影响图号与对象、证据定位、已查范围和下一步。未执行、结果未知、失败与通过分开，保留最后可编辑稿。

**验收**（`test/delivery-revision.test.ts`）　[甲到乙](design/four-sheets.md#revisions)只改内门宽，列出门槛差额。乙到丙门西移 500 mm，宽仍为 1049 mm，外门与窗未动，分别列两室变化与 `W_BEDROOM_NO_WINDOW`。用相抵后的总数掩盖变化、漏一行、把取消写成通过或让迟到的旧回执覆盖丙都要失败。

**边界**　只呈现已有证据，最终 PDF 接收结论另存。不得替人批准修订、改写历史或把候选升为已选稿。

<a id="af132"></a>

### AF132 · 在宿主把 A101 平面与详图、数量、修订连成四页 PDF — `done`（#2856） · P2 · 1.5 日 · opus · 依赖 AF129、AF130、AF131、RM9.372、RM9.373

[四页的做法](../../../tools/editor-host/delivery/SHEETS.md)，跨页往返见[表](design/four-sheets.md#sheets)。

**验收**（`test/delivery-sheets.test.ts`）　A101 的内门到 D201、房间和窗到 Q301、变动到 R401 都能按对象返回。反序时图号不变，页码更新。重复图号或目标不唯一时停止组装。

**边界**　写出成功不等于接收通过。不开发渲染器，不把目录做成第五页，不复启 [DS19](../drawing-set/cards.md)。

<a id="af133"></a>

### AF133 · 从最终 PDF 字节独立量回四页的内容和链接落点 — `todo` · P1 · 2 日 · opus · 依赖 AF132、RM9.373

**N1、N5**　在 `tools/editor-host/delivery/read-pdf.mjs` 从磁盘重开实际交付文件。扩展 AF132 的两页试验，在独立进程试用固定版本的 PDF.js（`pdfjs-dist`），从 AF132 的两页小例核绘制指令、文字位置、可见范围与链接目的地。读取器若只能取文字或页号，记录未核项并停止。借鉴 `scripts/dxf-receiver/window-page-readback.ts` 的读写隔离。独立读取页树、可见图签和内容流、书签、链接热区和目的地。按[回读步骤](design/four-sheets.md#readback)还原纸面与模型坐标。交逐对象实读值、单位、精度、图号、页内证据与不可读项。

**验收**（`test/delivery-read-pdf.test.ts`）　从路径量 A101 外沿 120 mm、内门洞宽与位置，D201 止口段纸上 100 mm。从可见表行读 Q301 差额、R401 未查项。重排且正确重连要能还原同一对象。逐项破坏比例、裁切、可见文字、正确页内的目标框或返回链接，报出具体差异。只留隐藏文字或整页图片不能判通过。

**边界**　读取器不导入写出器，不读中间场景或发件清单代替文件。限定版式、版本和资源上限，缺独立解析能力或越界即标未核，不实现通用 PDF 引擎。

<a id="af134"></a>

### AF134 · 即使重排页序并重算摘要，也要拒收过期或混稿的四页 — `todo` · P1 · 1.5 日 · opus · 依赖 AF133、AF104、AF58

**N2、N5**　在 `tools/editor-host/delivery/verify.mjs` 把 AF133 实读结果与接收方独立持有的当前委托、源及依赖、构件证据、获准改动和图号对象集合逐项比对。分别判定文件完整性、修订身份与内容相符。回执绑定实收字节，列出差异、未核范围与最后已验稿。

**验收**（`test/delivery-verify.test.ts`）　[混稿矩阵](design/four-sheets.md#readback)中正确重连的 24 种页序均过。整套旧稿带旧委托、混入一张旧页、改签却留旧门洞、旧分房面积、重复图号顶掉另一页、只换依赖分别重算全部发件摘要再重排，仍须按相应证据拒收。只对上摘要、页数或自报版本不得通过。

**边界**　没有独立当前记录或读不清必验项时明确未能验收，不覆盖上次原件。不扩为任意项目详图齐套评测，不提前 RM9.409。

<a id="af135"></a>

### AF135 · 新进程断网接收四页和可编辑原件，再改一次 — `todo` · P2 · 1.5 日 · opus · 依赖 AF134、AF113、AF57

**N2、N5、N8**　在 `tools/editor-host/delivery/receive.mjs` 与同目录说明中交[离线交接例](design/four-sheets.md#receive)。复用 `tools/editor-host/handoff.mjs` 的独立委托和 AF113 包外调用。交原始源与导入、依赖和证据版本、工具与字体、复算办法、PDF、诊断、已查与未查清单及恢复路径。只用相对路径，列明必要的本地前置。

**验收**（`test/delivery-receive.test.ts`）　空目录、无网络、无原仓库和对话的新进程，先重验收到的丙稿，再凭另给的许可把隔墙移到 4600 mm。内门仍宽 1049 mm，两室转移 0.76 m²。新四页另验，原件可恢复。只交 PDF、缺少必要依赖、替换证据或抹掉未查项均不能签收。缺可选插图不挡平面复核。

**对照验收**　由本卡按 [AF60](#af60) 的口径跑[同一委托的三路对照](design/four-sheets.md#value)，交逐次耗时、误收、漏查、退回和重试记录，按 [AF112](#af112) 的手算例复核每次正确交付的成本。一次退回再成功只算一份委托，用时计两次。无成功样本时不给单位成本。AF112 脚本可用时以同一记录对账，否则附手算和待核项。若短脚本同样可靠且总耗时更少，记录停止投入的结论。

**边界**　不从预览反造源，不继承写权限，不联网补件或上传，不造通用封包协议。新进程演练不算外部采用。

<a id="af136"></a>

### AF136 · 可选实物标牌跟安装面走，图注跟图纸走 — `todo` · P3 · 0.5 日 · opus · 依赖 AF132

**N2、N5**　只为[实物对照](design/four-sheets.md#sheets)试用 `tools/editor-host/delivery/sign.mjs`。以另给的安装资料绑定唯一标牌、宿主面和完成面基准，实物与平面标签、详图引线、页内链接分开。缺资料就只保留图注。

**验收**（`test/delivery-sign.test.ts`）　从只有门号到另加一块标牌，实物行从零变一。乙到丙标牌随墙西移 500 mm，改图号位置或切换比例均不动实物。翻到错误墙面、拿相同文字当实物 ID 或多视图重复计件都要失败。撤掉标牌后，与加牌前的 AF132 宿主输出逐项比对图注、门宽、净面积和链接目标，均不变。本卡只比较组装输入与宿主记录，最终 PDF 的独立检查归 AF133。

**边界**　不阻塞基础四页。不做标牌目录、语法、安装校核或导视合规判断，不启动 AF76。

#### 算量修订后，哪些行还可以沿用

[公开需求与手算](design/quantity-review.md#evidence) · [分工和反例](design/quantity-review.md#cases) · [取卡](v3.md#quantity-review)。共用 §0。以下路径相对 `tools/editor-host/quantity-review/`，测试相对仓库根。只用合成资料和公开接口。每张卡交可离线重放的正例、反例、未查范围和失败定位。保留原稿，任何自动结果都不代表人工批准。

<a id="af137"></a>

### AF137 · 从两张画得一样的底图分辨窗为什么跟着墙走 — `done`（#2807） · P0 · 1 日 · opus · 依赖 AF59、AF103

**N2、N6**　在 `basis.mjs` 接两份宿主描线记录。保留原始单位、页与局部比例、楼层、坐标基准和尺寸依据。对比明确居中、明确距西端和仅有坐标三种输入。交可编辑的小图和未能恢复的约束表，复用 AF59 的原生脚本对照。

**验收**（`test/tools-quantity-review.test.ts`）　20 ft 的北墙上窗心在 10 ft，两种明确写法首稿 SVG 相同。只向东加宽至 25 ft，一扇东移 762 mm，另一扇不动，西墙和入口均不动。仅坐标不能认定居中。调换图例与详图比例、镜像西端、混入另一层同编号都应待核。保存英制原值与转换残差，不能用逐个取整的 12 个 1 in 替代整段 1 ft。

**边界**　[AF146](#af146) 复用定位依据核回写后的行为。不解码 PDF、训练模型、猜约束或自动修图。只将已有依据映射到现有语法。

<a id="af138"></a>

### AF138 · 几何差异为空时仍能列出需要复核的墙属性 — `done`（#2815） · P0 · 1 日 · opus · 依赖 AF97、AF103

**N2、N5**　在 `wall-changes.mjs` 读两稿 `impact().coverage` 和分层 `describe` 的墙、拆改状态、显式高度事实。按项目、层、实例和可核来源配对，分列值变、依据变、同值和查不到。换号只能给候选，不能据此认领旧审核。

**验收**（`test/quantity-review-wall-changes.test.ts`）　仅北墙 2700 → 3000 mm，平面未动也要定位 300 mm 增量。明写 3000 与未写且三维预览默认恰为 3000 分开。另试只改类别、拆改状态、调序换号和一拆二。两面候选同样合理、上层漏读或未解析均不得报无变化。验证同图自比与交换两稿。

**边界**　不改 `impact`、锁及默认输出。图案材料不能推导墙体构造。读不到的字段写出缺口。

<a id="af139"></a>

### AF139 · 详图换版后找出引用它的构件和互相矛盾的说明 — `done`（#2835） · P0 · 1.5 日 · opus · 依赖 AF137、AF138

**N5、N6**　在 `evidence.mjs` 接宿主提供的结构化断言。保留图号、修订、局部定位、适用对象、属性、量纲、证据种类与确认记录。把同一构件的多张图与同一详图指向的多件分开。输出待澄清事项，每项附相冲突的原值、出处、影响对象及解除条件。

**验收**（`test/quantity-review-evidence.test.ts`）　一条详图从单层改双层，仅其两处引用失效，第三处无关。换版撤销旧说明与两份现行说明互斥分别处理。平面和结构各画一次同一对象只计一次，两件同形仍为两件。只看见一页、缺适用范围、循环引用或旧确认迟到都不能默许。只改页码且映射已核时保留原值。

**边界**　[AF147](#af147) 检查读入是否符合独立原图量测，本卡只管证据归属和换版。不读自由文本作施工决定，不按图号臆定优先级，不把客户预设写成图纸事实。

<a id="af140"></a>

### AF140 · 把一面墙的毛面、扣洞和净面交给复核者 — `done`（#2835） · P1 · 1.5 日 · opus · 依赖 AF138、RM9.217

**N1、N5**　在 `face.mjs` 交一条有两端基准、指定侧、显式高度和矩形洞口的直墙明细。复用现有墙和宿主事实，按[单面算例](design/quantity-review.md#face)逐项回算平方毫米。展示中心线、墙面和宿主指定量法各自能回答什么。

**验收**（`test/quantity-review-face.test.ts`）　6000 × 2700 mm 的指定单面扣 1200 × 1500 mm 一次，净 14.40 m²。只增高 300 mm，净增 1.80 m²。两端各延伸 75 mm 的另一个基准单列。反向写墙仍指同一物理侧。双面误用、洞重复、交叠、默认高度、斜顶和不能确定端头的交接处均不得静默给净值。分开无洞与未查洞。

**边界**　不从分类汇总反推单面，不自建墙体求交内核，不改变 `takeoff` 口径或代定扣减规则。

<a id="af141"></a>

### AF141 · 人工补量在下一稿有了对应构件时不再重计 — `done`（#2847） · P1 · 1 日 · opus · 依赖 AF139、AF140

**N2、N5**　在 `supplement.mjs` 按宿主独立给定的应查清单，区分图上实测、人工补记、暂估、明确排除、缺证和确认为零。用项目、范围、部位、侧别、量法和单位确认覆盖对象，交历史行、当前纳入行与缺口。

**验收**（`test/quantity-review-supplement.test.ts`）　另一段墙先人工量 3.60 m²，后稿同段实测 3.60 m²，已确认替代后仍只纳入 3.60 m²。另段同值不得误删。部分覆盖、对象配错、单位混用、删回前稿与无清单分别验，未决处不得报完整总量。第二次重放不增加行。101 号墙预计、按图计算和竣工实测即使同值也要分别保留，未收到实测不得把预计量当竣工量。

**边界**　不覆盖原始人工记录，不把缺项补零，不自动提升暂估为确认。

<a id="af142"></a>

### AF142 · 增补文件要求分期后，重排原明细并核对不重不漏 — `done`（#2847） · P2 · 1 日 · opus · 依赖 AF141

**N5**　在 `allocation.mjs` 读取宿主明确提供的范围表，把一份数量按分期或工种分别投影到可回查的 CSV。原行不动，分别保留分配份额、未分配余量和修订。按量纲核守恒，输出可由普通表格重新汇总。

**验收**（`test/quantity-review-allocation.test.ts`）　14.40 m² 分为 9.60 与 4.80，另一个工种视图仍合计 14.40。换期只变归属。父子分区重叠、合计超额、漏分、把一樘窗拆成半樘、把两张视图相加均须指出具体行。调换顺序或重读 CSV 不丢行号、单位和小数。撤掉第二期后，原总量仍可追溯，当前范围只剩 9.60 m²，被撤的 4.80 m² 不得落到未分配或继续计入。

**边界**　不加分区语法、不猜分摊比例、不接 ERP。表格按原行号透视即可可靠解决时，交对照和适用条件即停。

<a id="af143"></a>

### AF143 · 把上一稿的人工复核逐项带到新稿，漏判时退回全查 — `done`（#2851） · P1 · 1.5 日 · opus · 依赖 AF58、AF131、AF141

**N2、N5**　在 `recheck.mjs` 复用原事件处理和 R401 行号。分别追踪几何、构造说明、量法、适用范围及审核依据。给每条旧结论列出可作参考、必须重核或无法判定及理由。新出现、已删除、曾排除和已补记的对象都进入对账。

**验收**（`test/quantity-review-recheck.test.ts`）　对窗位、只改墙高、只改详图、规则换版及两个相反变化逐行与独立全量重算核对。只换详图应保留长度证据、重核相关构造，未引用者不受牵连。身份冲突、截断、缺页或条件未知时扩大复核，范围也未知时全查。撤回、乱序和重复事件不可恢复过期确认。撤掉一个区段时，原行留在历史，只把仍属现行委托的量交给下游。

**边界**　可接 [AF151](#af151) 的已核改动，三稿冲突处理归该卡。不把历史结论视为新批准，不自动下单。AF142 的可选分组不挡本卡。未证明等价前不得跳过全查。

<a id="af144"></a>

### AF144 · 用一条离线命令交付两稿的待核行和来源 — `todo` · P1 · 1 日 · opus · 依赖 AF143

**N5、N8**　交 `review.mjs`、最小输入和英文使用说明。接收者在新进程给两份源与两份宿主资料，取得逐行 JSON、供表格筛选的 CSV 和待核清单。可从任一差额找回楼层、对象、量法、证据位置、新旧值和失败原因，经 AF143 取 AF131 的 R401 和 AF130 的 Q301 原记录。分期资料可选。

**验收**（`test/quantity-review-receive.test.ts`）　从干净目录断网重放。独立读导出的行，核正确稿、遗漏一行、混用旧说明、新旧文件颠倒、冲突、空变化和输入损坏。区分输入无效、完成但待核、已核范围内一致。无可选分期模块也能复核原行。相同输入和配置给相同字节，不泄露机器路径。只有汇总时标明无法逐行核对。明细与汇总冲突时同时交出两数和差额，禁止只看总数放行。

**边界**　先做仓库内可运行工具。不给核心 CLI 加命令、不给宿主文件承诺稳定协议，不做 PDF 阅读器。

<a id="af145"></a>

### AF145 · 对照原生表格、全量重算与逐项复核，决定保留哪条路径 — `todo` · P1 · 1.5 日 · opus · 依赖 AF112、AF144

**N5、N8**　在 `compare.mjs` 复用 AF112 的成本记录与 AF137 已有的 AF59 对照，按[对照设计](design/quantity-review.md#decision)重放两个独立合成项目。交按项目、行、错误种类和路径拆分的原始读数、失败清单和是否继续的建议。首轮只跑离线确定性样本。

**验收**（`test/quantity-review-compare.test.ts`）　核漏项、错项、误沿用、误重核、未查和单位错误。旧稿 11 件、新稿 22 件且长度不变的宿主样例，不能凭线条保留率接受。注入两行正负相抵、整层重画、零分母和缺用时。按行及按事件分别报分母。与全量结果不同就不放行局部路径。交第二项目中原生方案更省时应停止扩展的反例。

**边界**　[AF153](#af153) 另核收件方是否继续用源码，复用这里的成本明细。不采集真实客户资料、不跑付费评测、不推断工时节省或成交。发现公开接口缺口只交最小复现和接收者，不自行扩 API 或重启暂停项。

#### 收到一份图，怎样接着改

[八项分工](design/interop.md#owners) · [实测与反例](design/interop.md#probe) · [合并取卡顺序](v3.md#quantity-review)。共用 §0。路径相对 `tools/editor-host/interchange/`，测试相对仓库根。用公开接口、合成资料与可独立复核的输入，按[接收条件](design/interop.md#receipt)保留原件和未查范围。下列文件是拟交付物。

<a id="af146"></a>

### AF146 · 同图回读后再加宽，辨认跟随关系在哪里消失 — `done`（#2835） · P0 · 1 日 · opus · 依赖 AF137、AF138

**N2、N6**　在 `next-edit.mjs` 复用两张前置卡的定位依据和墙高判断。把原稿、Plan JSON 回写稿、只拿到图的接收者分开。逐属性列出保留关系、只剩数值、未表达和无法判断。用源稿另算下一次编辑的预期结果。

**验收**（`test/interchange-next-edit.test.ts`）　重放[五稿](design/interop.md#probe)。6000 改至 8000 mm，窗心应分别落在 4000 和 3000 mm。显式墙与房间边各测一次。只改墙高也要报告差异。没有比例或只有坐标时不得判定跟随。未装可选导出器时逐格式列未执行。

**边界**　不固化今天的损失为金样。若新版已能保留关系，验证实际保留的行为。近边语法修正归 [RM9.867](#rm9-867)，组件投影归 [RM3.1 后半](#rm3-1-后半)。

<a id="af147"></a>

### AF147 · 让导入草稿逐项对得上原图，也能反查漏项 — `done`（#2851） · P0 · 1.5 日 · opus · 依赖 AF139、AF146

**N5、N6**　在 `compare-input.mjs` 和英文说明中补[识别示例](../../recognition-to-plan-json.md)。接收独立给定的应查对象、原图量测和草稿。将 AF146 的损失分类与源页、视区、图层、单位、变换和原值接到 AF139 的记录，双向核对。附一个只保留底图的例子。

**验收**（`test/interchange-compare-input.test.ts`）　能编译但错位 300 mm、两扇窗少一扇、跨层同名、详图另有比例、标注与几何冲突都要定位。定标点不能兼作独立复核点。拆分、合并与未映射逐项列出。应查总数未知不报全覆盖，默认墙高不得流入已核数量。

**边界**　不另建跨图关系表，不把识别器的置信分数当作确认。无须改核心 JSON 或绑定模型。

<a id="af148"></a>

### AF148 · 自选随图交出源文件，收回目录后还能照原约定修改 — `done`（#2851） · P0 · 1.5 日 · opus · 依赖 AF135、AF146

**N2、N5**　在 `source-set.mjs` 沿用 AF135 的接收进程和 AF134 的包外版本记录。先试普通目录，列出准许带出的入口、递归导入、资源、字体、版本、选项、图层或楼层和成品。分开报告是否取回原件、能否重出同一图、下次编辑是否符合约定。

**验收**（`test/interchange-source-set.test.ts`）　单文件和两级导入各做断网重放。核对获准源码字节和 AF146 的下一次编辑。换成同图异源、漏模块、改字体、错层、改 DXF 后重算包内摘要、重复路径和目录越界都要分别定位。未授权的注释或楼层不能交出，无法安全分离时只交许可范围的成品并标缺。

**边界**　不重复生成四页，不改默认下载。目录足够就停。压缩、内嵌、托管和签署另议。

<a id="af149"></a>

### AF149 · 分开核对测绘 DXF 的三角网与平面 DXF 的窗块 — `done`（#2851） · P1 · 1.5 日 · opus · 依赖 AF108、AF147

**N5、N6**　交 `cad-cases.md` 和平面例 `cad-window.mjs`。测绘部分只对照[既有地形记录](design/terrain-and-retaining.md)和 [BW16](../borrow-archify-section/README.md) 列映射与未表达项。平面部分复用 AF108 的独立读回，按明确图层和块约定生成可再编译的四墙单窗草稿，交给 AF147 比对。

**验收**（`test/interchange-cad-window.test.ts`）　测绘核对原 271 面连接与高程基准，另列等高线和点高程。平面分别核毫米、米、模型与图纸空间、非中心插入点、嵌套镜像和同名块。单位不明、爆块、漏外参或只剩线段时给候选和残留，不能默补墙。无窗图不得新增窗。

**边界**　不重做移门检验，不接入真实外部模型。测绘只交设计依据，不实现 BW16、通用 DXF 读取器、DWG 或 IFC。

<a id="af150"></a>

### AF150 · 从矢量平面与详图恢复一处开口并保留矛盾尺寸 — `todo` · P1 · 2 日 · opus · 依赖 AF133、AF147

**N5、N6**　在 `pdf-opening.mjs` 接 AF133 可独立读出的路径和文字。另给一对脱离原源码的合成平面、详图与包外手量值。按视区还原坐标，生成开口与宿主候选及可编译草稿。用 AF147 分别列出可量、推断、矛盾和未查，确认后只更新受影响行。

**验收**（`test/interchange-pdf-opening.test.ts`）　同纸两比例、旋转裁切、毫米与英制、混合位图、隐藏文字、标注 1200 而几何 1120 mm、无窗和同名异层各重放。报告取整前残差和容差来源。未证实定位意图时只交当前数值。缺路径或比例时保留底图，阻止据此出已核尺寸。

**边界**　不重做四页签收，不要求先有 CAD 或图像识别。读取器只给文字时交最小反例即停。

<a id="af151"></a>

### AF151 · 对照发出稿、本地稿和 CAD 返回稿提出可撤销修改 — `todo` · P1 · 2 日 · opus · 依赖 AF143、AF148、AF149

**N2、N5**　在 `returned-edit.mjs` 以 AF148 的发出记录为共同起点，用 AF149 的已知映射比对外部窗块。分别列出本地独改、外部独改、双方同改、冲突及对象不明。只生成另存的候选补丁和撤回记录，向 AF143 交出受影响的审核项。

**验收**（`test/interchange-returned-edit.test.ts`）　另存改了文件字节而窗未动不提移窗。外部改窗宽与本地改注记可以合并。双方异值、墙移后窗锚点改变、换号、拆块、缺层和缺父稿要保留双方。区分删除与漏收，重复回传不重复应用。本地又改过要拒绝旧补丁，撤回后原件可逐字节复原。

**边界**　只测受控改稿，不覆盖工作文件。真实接收方的两轮核验仍归 [AF42](#af42)。

<a id="af152"></a>

### AF152 · 用有比例、无比例和无窗的图验证扫描草稿何时应停 — `parked`（第二个独立来源带获准样本后复议） · P2 · 未估 · opus · 依赖 AF147

**N5、N6**　沿用 [RM3.3](#rm3-3) 的样本条件，核对独立来源、用途、可用范围及参考尺寸。有标签图还须类别表。复议通过后在 `raster-cases.md` 与离线夹具中接外部识别结果，叠合原图、草稿与残差。分区标出可核和缺证部分。

**验收**（`test/interchange-raster-cases.test.ts`）　PNG、JPEG 与扫描 PDF 分组；斜拍、遮挡、低对比度、无窗、缺比例与错比例分别核对。用独立长度验证定标。窗比宿主墙还宽必须拦住，尺度未知时只给相对草稿。按项目分开调参与复验。

**边界**　[内部试件](design/interop.md#probe)和测绘图不算触发。只评估外部结果，不重开 mask 命令、不训练或内置模型，不挡其他卡。

<a id="af153"></a>

### AF153 · 第二个项目还会不会从收到的源码继续改 — `todo` · P2 · 1.5 日 · opus · 依赖 AF145、AF148、AF150

**N5、N8**　交 `reuse.mjs` 和独立接收者记录表。沿用 AF113 的换项目方法、AF145 的正确交付判据和 AF112 的成本记录。冻结首项目的计量与识别约定，用 AF150 的平面和 AF148 的原件交接，在第二项目比较手工、直接用识别结果和经 ArchLang 复核三路。首轮只做离线演练。

**验收**（`test/interchange-reuse.test.ts`）　分别记有下一稿的项目数、仍从源码起步、重画、放弃、无记录和接入返工成本。计入失败尝试；一个团队换项目不能算新客户。同项目两稿分组泄漏、缺工时、零分母、直连更省和收件人不能独立再改均有反例。交[是否继续的判据](design/interop.md#decision)。

**边界**　不等扫描或三方合并，不另造成本工具。实际团队使用记录另需授权，缺样本就写未验证。不采集遥测、不对外联络、不宣称节省或付费。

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

按 RM9.0 的判定逐类实施：加 lint 的那些类，每条规则一张小卡，带 §0 规则卡的门（公开的一对夹具，留出的一对放私有仓库，跑遍 `examples/**` 的报出数）；声明不查的那些类，写进一份公开的"不检查清单"（`docs/says-no.md` 或参考文档里；2026-12-29 起落点定为 [AF120](#af120) 的第三节，逐句的小例在 [AF121](#af121)，本卡不另写一份）。验收：RM1.1b 的报出数。不许：为了拉高报出数去放宽规则的误报标准；把留出集写进公开仓库。

<a id="rm9-7"></a>

### RM9.7 · 整图缩放或变换写成一句（N2） — `done`（#2431） · 3 日 · opus · 依赖 AF14

先做 CLI 版（`arch transform --scale <k> --keep <id>…`），输出改写后的源码和 `impact` 报告；是否再加语言形式（`place … scale`）要另开一张 `[语法]` 卡。证明：2026-11-18 试用的 H2 用一条命令做完，并且 `validate --strict` 干净。不许：改写源码时丢掉注释或 `let`；不经 `impact` 就静默移动被 `keep` 锁定的值。

**结果（#2431）。** 只交整图缩放；`--keep` 归 [RM9.592](#rm9-592)。38 个例子在 0.9 倍下有 24 个被拒绝并说明原因。

<a id="rm9-8"></a>

### RM9.8 · 英尺英寸作为真正的单位（N9） — `dropped`（按 RM-D196 拆为 RM9.8a、RM9.8b，需求保留）

<a id="rm9-8a"></a>
### RM9.8a · 把输入和输出换算隔开，先证明不影响公制（N9） — `done`（#2426） · 5–7 日 · opus · 依赖 RM-D196

核心。按[英制设计稿](design/adr-draft-feet-and-inches.md) §9 先完成第 1、2、5 项。列清参与几何运算的常数、精确性和计量依据。用测试因子验证入口和出口各换一次，中间几何不混用单位。逐处审查面积、三角形方向、极值、步数与绘制成本，植入一处遗漏的换算必须被发现。所有公制语料字节不变。

不开放新形式、不改范围。两步总量明显超过 15 日、精度证明失败或需抬预算，按 RM-D196 停下回报。

<a id="rm9-8b"></a>
### RM9.8b · 英制平面的相加、标注与交接（N9） — `done`（#2426） · 5–8 日 · opus · 依赖 RM9.8a、ADR 与 spec 字节核定 · `[语法]`

触发为前置证明齐全并满足 RM-D196 的实施门。按该裁定 D1–D7 收 UF.13、RM3.4、RM9.61。用两段 12 ft 与整段 24 ft 闭合，另验 12 ft 6 in、网格吸附、混用模块、标注与 `fmt` 往返。面积合计最后才舍入，核对图纸刻度、比例和 `W_DIM_TEXT_MISMATCH`。机器事实继续用 mm 与 m²，显示单位另标。原公制图含英制字面量时仍按原规则，完整字节恒等律不变。禁止靠增大容差通过。

**结果（#2426）。** ADR 0037：英尺英寸的读法与显示，不开语法。派工依据是所有者 2026-12-25 的话：“不要在意之前定的‘15 天停下线’，派出更多高难度任务卡给claude云端的fable”。

<a id="rm9-9"></a>

### RM9.9 · 场地包络，advisory（N7） — `done`（#2431） · 3 日 · opus · 依赖 PS4.9 的卡位 · `[语法]`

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

### RM9.12 · Plan JSON 带每层的楼梯、洞口、井道占地（N3、N5；下游请求 2） — `done`（#2417） · 2 日 · opus · 依赖 RM3.1 后半

只新增字段；schema 照 `design/schema-policy.md` 处理。不许：改已有字段。

<a id="rm9-13"></a>

### RM9.13 · `W_GRID_SNAPPED` 的数量（N8；下游请求 7） — `dropped`（合并会丢位置；并入 backlog NR.2；只读核实于 1.76.0（2026-12-25）） · 1 日 · opus · 依赖无

每张图聚合成一条（把各处列成相关位置），或者降为 info 级。先与 RM1.4c、CO.1（RM-D56）对齐。按 RM-D56 的方法证明。

**取舍**　优先在消费端按码展开，保留原始严重性、各处位置及吸附前后值。先拿同一位置重复、多个位置和真正的 1 mm 冲突做对照。若会改变严格检查或让接手者漏掉一处实际偏差，保留原输出。

<a id="rm9-14"></a>

### RM9.14 · 3D 查看器的钩子（N4；下游请求 9） — `done`（#2426） · 2 日 · opus · 依赖无（在 `packages/archlang-3d`）

**本轮边界**　先区分内部实现和公开入口。`packages/archlang-3d/src/replay/video.ts` 已有 renderStill，`packages/archlang-3d/src/node.ts` 的导出另查。只核对丢失上下文、切层和指定相机的可恢复行为，复用既有路径，避免重复实现渲染器或直接交出底层上下文。编辑器、镜头编排与录制服务归宿主。

原候选包括 `onContextLost`、暴露 `gl`、单层显示和 `renderStill`。先列出现有能力与缺失，给出不依赖内部模块的调用样例。只补能证明必要的最小行为。公开接口的选择另核，发布按原门禁。改动限于 3D 包。

<a id="rm9-15"></a>

### RM9.15 · 用户能读到的文字（N1） — `done`（#2543） · 2 日 · sonnet · 依赖无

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

### RM9.29 · 开放数据集转换器 → 带署名发布的 `.arch` 语料（先做 Modified Swiss Dwellings） — `todo`（#2424 合了一部分） · 4 日 · opus · 依赖 RM9.28（缺口清单决定转换范围）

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

**余下（#2424）。** 转换脚本、测试与抽样已合。原数据的许可原文还没有读到，读到之前不发布任何衍生数据。

<a id="rm9-30"></a>

- RM9.30 · 现状记录读法（as-built）：同样的规则，报告而不拒绝（只出设计稿） → done （2026-12-11, #1407, [设计稿](design/as-built-reading.md)）

<a id="rm9-33"></a>

### RM9.33 · 探针带出的诊断措辞与 spec 小修（出自 RM9.32） — `done`（#2383、#2856） · 1 日 · opus · 依赖无

每个依赖诊断保留自己的报告并指向根因（`test/root-cause-first.test.ts`），推翻要所有者裁定；残留归 `docs/backlog.md` SR.3。

<a id="rm9-34"></a>

- RM9.34 · 图纸排版设计稿：两层一张、自由引线、图纸级折断线、百叶墙（出自 RM9.32；只出设计稿） → done （2026-12-11, #1410, [设计稿](design/sheet-layout.md)）

<a id="rm9-35"></a>

### RM9.35 · 浅柜被当步入式的最小复现（出自 RM9.32；探针 §3 第 13 条） — `done`（#2428） · 0.5 日 · opus · 依赖无

**内容：** 探针说成排壁柜里放衣柜会触发通行受阻警告，"检查把浅柜当成步入式"。与 RM9.31 同法：先写最小平面复现；复现不了就关掉并记录原因；复现了就判定是规则缺陷还是建筑本身，再决定修、改文案或保留。

**证明：** 先红后绿的测试，或一份"复现不了 / 按设计如此"的说明；任何修复列明对示例语料 `lint()` 的影响。

**不许：** 没有复现就改规则；为了让探针平面通过而放宽规则。

<a id="rm9-36"></a>
- RM9.36 · 楼梯平台的地面种类与楼层（出自 RM9.32；RM9.31 第 3 条的残留） → done (lab)

#### 托管导出与公开描述带出的卡（RM-D117、RM-D118，2026-11-30；计划、清点与验收清单见 [`../hosted-export.md`](../hosted-export.md)）

所有者 2026-11-30 说“请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。”，协调者据此受托裁定两件事，每条可一句话推翻：托管服务器出 DXF 下载地址（HX.1），公开描述先改成真话（HX.4）。三张卡都是 `todo`，没排日期，顺序就是门（RM-D27）；ADR 0036 的第 1 至 3 条仍是所有者没有裁定的提案。

<a id="rm9-38"></a>

- RM9.38 · 公开描述先改成真话：不钉版本的几处（HX.4 第一步；RM-D118） → done (lab)

<a id="rm9-39"></a>

### RM9.39 · 托管服务器的 DXF 下载地址 `GET /dxf/<payload>`（HX.1；RM-D117） — `done`（#2424） · 3 日（±50%） · opus · 依赖 RM9.38 只在文档上（路由可先做）

**目的：** 只用托管服务器的用户拿到一个 DXF 文件，不经会话、不存平面。

**内容：** 仿 `/svg/<payload>`（`packages/mcp-worker/src/app.ts`，`handleSvg`）：同一 payload、同样的上限（88,406 个字符、解压至多 64 KiB）、固定版本路径与缓存与 ETag、未命中时按地址限流、有错的平面 422，只出 DXF（`toDxf`，已在打包里），响应是文件下载。URL 怎样告诉代理、层选择、内容类型与文件名、限流绑定、很长的 URL 在宿主里的表现，都是计划 § 2 的开放点，由这张卡的评审按所列证据定；`resource_link` 与 `downloadFile` 只在宿主支持查清后另开。

**证明（验收清单，全文在计划 § 3）：**
- 服务出的字节等于同一核心版本下 CLI 的 `toDxf`（金标测试，覆盖 `examples/` 和多层平面的每一层）。
- 上限、422、缓存头、ETag、固定版本路径的行为与 `/svg/` 一致：`/svg/` 的 describe 块（`worker.test.ts` 630–771）里的 14 个测试各有一个以它命名的 `/dxf/` 测试。
- 多层平面按层可达，结果说明共有几层。
- 在平台上量，不只在 Node：60 KB 合成平面的响应大小与 CPU 时间落在 `cpu_ms: 5000` 之内，记录示例与该平面的 p50、p95；打包大小的变化记下来（预期为零，要核实）。
- `scripts/compat-check.mjs` 通过（只增不改）；同一 PR 更新计划 § 3 列的十个带措辞的文件（含 `link` 描述所在的 `packages/mcp/src/tools.ts`，它两个服务器共用，托管专属的句子要逐服务器覆盖，仿 `pngUnavailable`）与 `CHANGELOG.md` 的 `[Unreleased]`。
- 垫片版本只经 `release:pin` 随发布变，发布由协调者定（`.claude/rules/mcp.md`）；托管 Worker 在推送 `main` 时自动部署。

**不许：**
- 给 stdio 服务器加 DXF 格式，或把 DXF 文本放进 `compile` 的结果。
- 存平面或让 `link` 联网；改 `toDxf` 的字节。
- 没有所有者的话就改 `cpu_ms` 或体积上限。

<a id="rm9-40"></a>

### RM9.40 · `pdfkit` 的浏览器构建加字体在 Worker 里能不能跑：限时试验（HX.2；RM-D117） — `done`（#2424） · 0.5 日（时限 1 日） · opus · 依赖 RM9.39

**问题：** `pdfkit` 的浏览器构建（`js/pdfkit.browser.mjs`，240,873 字节）加 `assets/fonts/Roboto-Regular.ttf`（515,100 字节），在 Worker 里能不能在 CPU 上限内出一份有效的 PDF，对打包大小有多大影响。现状：Worker 构建把 `pdfkit` 换成一个会抛错的模块（`packages/mcp-worker/scripts/build.mjs:71-72`）；其余未知。

**内容：** 一个不进产品的试验构建，在 `wrangler dev --local` 里，字体按字节传入，跑 `one-room`、`studio`、`courtyard-house`、`hillside-villa` 与 60 KB 合成平面。记录：PDF 是否有效（与 CLI 对同一平面出的字节比，CLI 的字节是确定的）；各平面的 CPU p50、p95；Worker 大小与 gzip 大小的变化。

**停止条件（协调者提议，可调）：** 满足任一条就停，并在 backlog HX.2 与 HX.4 的措辞里记下“PDF 只走 CLI 与 playground”：时限内浏览器构建出不了有效的示例 PDF；任一示例的 p95 CPU 超过 1,000 ms，或 60 KB 平面超过 2,500 ms（`cpu_ms: 5000` 的一半）；Worker 的 gzip 大小增加超过 1 MiB（仓库记录的平台上限是压缩后 10 MiB，ADR 0034）。通过了，下一步是另开一张像 HX.1 的 `/pdf/` 路由卡，并重看 playground 的栅格 PDF（backlog U.18）。

**不许：** 把试验构建合进 `main`；在没有通过之前写“托管服务器出 PDF”。

**结果（#2424）。** 试验通过，没有触发停止条件；产品里没有加任何东西，要不要开 `/pdf/` 路由另定。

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
- RM9.47 · DXF 每个房间一条闭合多段线（出自竞品试用第 3 轮；建议 P3） → done (lab)

<a id="rm9-48"></a>
- RM9.48 · `takeoff` 按拆改状态分行（拆除清单）（出自竞品试用第 3 轮；建议 P3） → done (lab)

<a id="rm9-49"></a>
- RM9.49 · Playground 旋钮可输入精确值，并显示面积增减 → done (lab)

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

### RM9.53 · 房间与墙 id 的定义跳转与安全改名（N2、N8） — `done`（#2429） · 3 日 · opus · 依赖 RM-D200

按[引用索引设计](design/rm9.53-id-navigation.md) §4–5，先列只覆盖标识符的引用位置，再建索引，最后连语言服务。跳转命中作用域内的定义，改名只改有解析依据的引用。重名、导入未解析与缺失定义时拒绝猜改。标签、标题、注释、同名普通词与其他作用域不变。覆盖无改名时的语料字节恒等。LS.1 的 `place` 和 LS.2 的导入解析单列，不等依赖大版本升级。

<a id="rm9-54"></a>

- RM9.54 · `repair` 的输出必须能编译，`fix`/`repair` 无事可做时说明原因（出自影片制作实测；建议 P1） → done （2026-12-11, #1419）

<a id="rm9-55"></a>

### RM9.55 · `compile -f txt|json` 不带 `-o` 的去向（出自影片制作实测；建议 P2） — `done`（只读核实于 1.76.0（2026-12-25）） · 0.5 日 · sonnet · 依赖无（方向已由 RM-D129 定：方案 A）

**现象（证据文档 §1 F4，今天已复现）：** `archlang compile studio.arch -f txt` 不输出到 stdout，而是写 `studio.txt` 到源文件旁边；`describe`/`lint` 等命令却输出到 stdout，用户（和代理）按管道用会扑空。

**内容：** 方案 A（不破坏）：支持 `-o -` 写到 stdout，帮助与消息写明默认写在源文件旁；方案 B（破坏性，进 2.0 桶）：文本类格式默认写 stdout。受托裁定 RM-D129（`rulings.md` §6.53）选方案 A；方案 B 进 2.0 一桶。

**证明：** 先红后绿的测试；`manifest.ts` 与 `docs/cli-reference.md` 同步；`compat-check` 通过（方案 A）。

**不许：** 不经所有者改默认行为。

<a id="rm9-56"></a>
- RM9.56 · 未命名家具跨版本配对（出自影片制作实测，建议 P2） → done (lab)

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

### RM9.62 · 小项：`finish` 的净面积表、playground Paths 无路线的说明、手机编辑器换行（出自影片制作实测；建议 P3） — `done`（#2543） · 0.5 日 · sonnet · 依赖 RM9.45（第一项）

**内容（证据文档 §1 F9、F12）：** (1) `finish` 在房间表已有净面积列时补 `schedule rooms` 还是 `schedule rooms net`，随 RM9.45 的口径决定；(2) playground 的 Paths 在没有任何路线能到达房间时显示一句原因，而不是空白；(3) 手机宽度下编辑器换行。

**证明：** (2)(3) 用 playground e2e；(1) 随 RM9.45 的证明。

**不许：** 改有路线的平面的 Paths 画法。

<a id="rm9-63"></a>

### RM9.63 · 承重墙：纯标注的 `load_bearing` 标记（竞品对照；建议 P2） — `done`（#2429） · 2 日 · opus · 依赖 spec 余量（RM9.17）；`[语法]`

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
- RM9.64 · 源码里的光标高亮预览里对应的图形（backlog UF.2；建议 P2） → done (lab)

<a id="rm9-65"></a>

- RM9.65 · 按卷尺量的净尺寸写房间：先出设计稿（backlog UF.5；建议 P2） → done （设计稿已做：2026-12-11, #1412, [设计稿](design/clear-dimensions.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定））

<a id="rm9-66"></a>

- RM9.66 · 按房间类型的检查：先审计，再补缺口（竞品对照；建议 P2） → done （审计已做：2026-12-11, #1415, [审计表](design/room-type-checks.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定））

<a id="rm9-67"></a>

### RM9.67 · 房间重叠分两步：总数只算一次、strict 下升为错误（阶段 A）；默认升为错误（阶段 B，下一个大版本）（竞品对照；建议 P2） — `parked`（阶段 A `done`：2026-12-12, #1458；只余阶段 B，等所有者的 2.0 决定）· 阶段 A 2 日 · opus · 依赖 RM9.45（面积口径）；`compile --strict` 依赖 RM9.43；阶段 B 依赖所有者的 2.0 发布决定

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
- RM9.70 · CP.5 · archlang-mep 兼容哨兵（RM-D186） → done (lab)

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
- RM9.76 · 门窗洞顶与坡面的提示 → done (lab)

<a id="rm9-77"></a>
- RM9.77 · 下游坡屋顶预览与山墙顶 → done (lab)

<a id="rm9-78"></a>
- RM9.78 · 组合屋面与穿透部件设计 → done (lab)

<a id="rm9-79"></a>

- RM9.79 · `route` 元素首片，可显式显示在平面图上（#1382，RM-D190） → done （2026-12-12, #1465）

<a id="rm9-80"></a>

- RM9.80 · `schedule outdoor`（#1383，RM-D191） → done （2026-12-12, #1464, train #1466）

<a id="rm9-80b"></a>

### RM9.80b · 给分区的室外面着色（#1383，RM-D191） — `done`（[设计稿](design/zone-fill.md) #2539，实施随本次集成） · 设计 0.5–1 日，实施另估 · 设计低档，实施另判 · 依赖 RM9.80

用 `zone id "Name" fill "#b9d9fa"` 给该区的室外面着色。嵌套时只看最内层分区。两区可用不同颜色，同一区多个着色的室外面共用一条图例。不写颜色时图面逐字节不变。余项见 [RM9.679](#rm9-679)。

不许：改房间填色或面积，把着色混入 RM9.80 的表格 PR，或从颜色推断停车位和用途。

<a id="rm9-81"></a>

- RM9.81 · 外部贡献 PR #1399：门窗编号旁的可选尺寸标注（#405 的一项） → done （2026-12-11, #1417，含 #1399 的提交）

#### 上一轮设计稿的后续卡（2026-12-11 加，云端车道 B；出自 RM9.23、RM9.34、RM9.65、RM9.66 四份设计稿）

下面十一张卡把四份已合并设计稿里提出、还没立卡的后续项写成卡，状态都是 `todo`。每张卡的"建议放在"只是建议，排期由本地协调者与所有者在 `v3.md` §3 定。卡内的现象与核对都引自设计稿，动手前在当时的 `main` 上重新确认。两项需要所有者决定的事不在卡里替所有者答，列在本节末尾的"待所有者决定"。RM9.23 的 C8（技能描述点名 `finish`）设计稿标为可选、且是发布项，不立卡。RM9.87 承接 RM9.65 标题里的"语法 `todo`"，RM9.88–RM9.92 承接 RM9.66 的"补缺口 `todo`"；两张旧卡的状态留给本地协调者的记录 PR 改。

**spec 余量**　RM9.68 已使用原先留给地板的空间。下面各卡按动手时的生成结果与 `test/llm-spec-drift.test.ts` 核算，删减沿用 RM-D124，不能重复支用旧预留。原稿估算 RM9.83–87 各需约 10、120、150、80、200 个 UTF-16 码元，无法按删减解决时把逐项差额交所有者。

<a id="rm9-82"></a>

### RM9.82 · `finish` 在 `walls from rooms` 下给厨房配家具：写 `against <room>.<edge> offset`（RM9.23 C1） — `done`（#2569，见 [RM-D458](rulings.md#rm-d458)，余项归 [RM9.665a](#rm9-665a)） · 1 日 · opus · 依赖无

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

### RM9.87 · 按卷尺净尺寸写房间：`clear <W>x<D>`（RM9.65 的语法部分） — `done`（#2429） · 2–3 日 · opus · 依赖 spec 余量（设计稿估约 200 个码元）、ADR 0027 修订或一份短 ADR · `[语法]`

**现象（[设计稿](design/clear-dimensions.md)）：** 测绘时卷尺量到的是净宽净深，房间却按中线写，作者得自己加减半墙厚（backlog UF.5）。RM9.65 的卡上已有算例：外墙 200、隔墙 100、外墙中线 8000 × 4000，隔墙右移 300 后两间净宽 4150 与 3550、净面积 15.77 与 13.49 m²。 2026-12-22 [cweiske 在讨论 #2060](https://github.com/ChanMeng666/archlang/discussions/2060) 遇到同一件事：量到 3 × 2 m 的房间，图上是 5.04 m²，门的位置也要自己加半墙厚。

**内容：** 矩形房间可写 `clear <W>x<D>` 代替 `size`，只作输入：由 resolver 换成中线矩形（不改记忆化的解析阶段 `PlanNode`），此后与写 `size` 的房间完全相同（`area_m2` 仍是中线口径，`net_area_m2` 仍是净口径）。每条边的墙厚在几何之前定：相对放置点名的边是隔墙，其余是外墙，可用 `faces <edge> partition|exterior` 改；`walls from rooms` 派生墙之后逐条核对假设，不符是点名该边与修法的错误，不移动任何东西。多边形、圆形房间与手写 `wall` 的平面第一步不接受（带区间的 `E_*`）。总宽与净宽矛盾时用 `keep fixed … at` 交还作者，报残差。

**证明：** 字节恒等律；RM9.65 的两组算例从净尺寸还原中线；矛盾测量给出 `W_KEEP_VIOLATED` 与残差；`describe()` 对 `clear` 与等价 `size` 写法逐字节相同（是否另报 `clear_input` 由实施 PR 决定，只出现在用了它的房间上）；`faces` 与 `dim faces` 无歧义解析，否则换词；推出的中线坐标与长度受 `MODEL_RANGE_MM` 约束（`E_OUT_OF_RANGE`），换算在分配前计步。

**不许：** 将 RM9.68 已用的余量再次分配；改 `size` 的含义；调和互相矛盾的测量（UF.5 明说不在范围内）；第一步从手写墙读厚度；迭代求解边的类别（ADR 0004）。

**建议放在：** 阶段 4，与 U.9（画出净尺寸）、RM9.30 的现状读法相邻；spec 余量放得下时。

<a id="rm9-88"></a>

### RM9.88 · 洗碗机门开着时与对面的冲突（RM9.66 后续 1；NKBA 1.4） — `done`（#2541） · 1.5 日 · opus · 依赖规则卡的门（§0）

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

### RM9.98 · Codex 路径：没装 CLI 的机器上第一次离线使用（RM9.25 后续） — `done`（#2415；没有 Codex 客户端的部分未测） · 0.5 日 · opus · 依赖无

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

### RM9.104 · `schedule outdoor` 的小余项 — `done`（#2378、#2658） · 0.5 日 · opus · 依赖无

**出自 RM9.80（#1464）。** (1) `describe()` 没有图上 SUBTOTAL/TOTAL 的数值：TOTAL 只计有名字的行，`totals.outdoor_area_m2` 计全部，两者口径不同，补一个明示口径的字段；(2) spec 里的那一行提到 `outdoor` 却没有解释，改写时遵守余量；(3) 弧边的室外区等 DS6。

**证明：** (1) 字段与图上数字一致的测试；未选用时语料哈希不动。

**不许：** 改 `totals.outdoor_area_m2` 的口径；重复使用 RM9.68 已花掉的空间。

**余下。** (3)，随 DS6 一起做。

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
- EMB.15 · 在同一份 README 里写源码、看图 → done (lab)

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

### EMB.10 · 沿用选定的方案开始下一轮 — `done`（#2224、#2276） · 1.5 日 · opus · 依赖 EMB.5、EMB.9

**内容**　在受控示例实现“沿用这版”，再接查看器可用的上下文接口。按会话、调用、版次、输入与出图选项保留可取回的来源、已确认要求与未知项。预览、缩放和重开不改选择。宿主不接受上下文时提供可复制的改图请求与原件。

**证明**　按设计稿先看 B 再选 A，B 迟到，改靠门书桌。核对所选图、复制、保存、下一轮父版本一致。重复测试取消、重连、无权取源和跨会话丢失。来源不明时请求确认。不默认选最后一张，不静默发送消息或持久化私人图纸。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　在受控示例分别让明确人工选择与已授权策略指定下一稿，保留选择来源、策略适用范围与父稿。普通预览没有此权。以 4,300 → 3,950 → 4,100 mm 的隔墙中线位置验证两次比较方向。不能恢复选中稿时先取已存来源，仍不明才请求补充。

**两稿都合格时。** 在上述 A、B 中让同一目标都成立，只改变目标以外一件可辨认的家具朝向。选定非默认稿后，取消下一步、重复确认、重载再继续，所选原件、依赖与家具方向须保持一致，重试不得多推进一版。交换默认顺序再做一次。没有选稿权限时只预览。

**第二部分（查看器）一并做。** 保存过的记录也要核对条件那几项：今天坏掉的记录会把规则显示成 `undefined`（#2224 的审查）。

<a id="emb-11"></a>

### EMB.11 · 对照原约定解释改图后果 — `done`（#2315） · 1–1.5 日 · opus · 依赖 EMB.10，托管比较另依赖 AF25 的 impact

**内容**　示例用 `describe`、严格检查和 `impact` 对比所选源及候选。区分出图、当前检查与原约定。首屏说清目标变化、连带影响及仍待核实的条件。托管端按能力调用，缺比较证据就标为未核实。用[接口对照](design/chat-replies.md#what-a-successful-call-proves)排除仅凭 lint 通过就接受的情况。

**证明**　四例覆盖 3,850、3,600、3,450 mm 与删除下限。末两例 SVG 相同，须分别报告差 150 mm、原约定缺失。另测下限变弱、改目标房间、主动撤销、沿长墙转向的有效方案、缺窗台信息。不能把短边净跨当任意方向的净宽，不从门窗符号推断实际可用性。新 MCP 工具只归 AF25。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　同一回执既能让程序恢复目标、口径、原件与未决项，也能让人看到为什么继续或停止。偏好同解无需额外确认，明确逐稿确认除外。允许生成两个有代价差异的分支，禁止用选稿证据授权分享。

**复用 [EMB.10](#emb-10) 的两稿。** 人读的说明与程序接手的记录须指向相同父稿并说清保留了哪一处差异。复用 [RM2.2](#rm2-2) 移门例，区分“面积不变”和“新增出口受阻”。新增、消除与未查的分类沿用 [RM9.215](#rm9-215)，不另做比较器。

<a id="emb-12"></a>

### EMB.12 · 核对第三方接入与接手改图的代价 — `done`（#2327） · 1 日 · sonnet · 依赖 EMB.9、EMB.11 的本地示例

**内容**　提供可复用的对照任务与空白记录表。相同验收条件下比较静态图加原件、已有网页组件、流式组件和常用 CAD 模板。区分初次配置与复用、提需求者与接收者。先做[新客户端接手的合成走查](design/chat-replies.md#what-a-successful-call-proves)，真实观察独立记录。

**证明**　报告主动用时、重复解释、无谓提问、错误接受、误拒可行方案、接收人重建工作与宿主维护量。外部采用按 RM-D201 原判据单列，未观察就留空。若简单接入同样可靠且省事，保留示例并停止扩大包的数量。不默认招募、加遥测、声称节省时间或把内部使用计入留用。 [AF41](#af41) 复用此表核对下游接手。

**受托验收（[RM-D349](rulings.md#rm-d349)）**　把下一项任务交给没有聊天历史的独立进程，核对能否定位所选父稿与原约定。把主动改意、必要补证、系统重复提问分列。全程无人参与属于一种验收场景，不能代替真实采用证据。

<a id="emb-13"></a>

### EMB.13 · 受限宿主中的 PNG 交付 — `parked` · 1 日 · opus · 依赖 EMB.6、EMB.8

[RM9.720](#rm9-720) 的[网页纯 PNG 下载](https://github.com/ChanMeng666/archlang/pull/2687)已合入。可直接复用现有导出对照。还须由 [EMB.8](#emb-8) 的实际接收端证明 SVG 受限、PNG 能保存。

**触发**　有接收端实际无法使用 SVG 且能保存 PNG 的记录。核对已有导出路径与限制后开工。

**内容与证明**　浏览器按既有像素与尺寸边界栅格化，检查字体、标注、透明背景、超限、失败回退和版本一致。核对导出前后无额外网络请求。无可用预算时保留 SVG。不得加 Worker 原生依赖、默认署名、后台上传或放宽上限。

<a id="emb-14"></a>

### EMB.14 · 出图成功后的下一步入口（只出设计稿） — `done` · 0.5 日 · sonnet · 依赖 EMB.12

[设计稿](design/playground-next-steps.md)的结论已接受（协调者，2027-01-02）：演练场不改。实现要另一次裁定（[RM-D304](rulings.md#rm-d304)）。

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
| IFC 下游包（archlang-3d M5，见 [RM9.350](#rm9-350)） | [RM-D300](rulings.md#rm-d300) 要三位独立外部用户明确提出需求，沿用 M5 试验判据与 RM7.2 前置条件 |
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

### RM9.107 · `describe --level N`（RM9.101）的余项 — `done`（只读核实于 1.76.0（2026-12-25）） · 0.5 日 · opus · 依赖无

RM9.101（#1471）只收了 `routes`、`outdoor`、`fences`。评审另见：(1) `zones` 在 `--level N` 下仍带出别的楼层的分区，与 [PS0.17](../plan-soundness/cards.md) 重叠，先读那张卡再定归属；(2) #1471 没有写 CHANGELOG 的 Fixed 行，补一行。

**证明：** 双层平面每层一个分区，`--level 1` 只见本层；不带 `--level` 的 `describe()` 对语料逐字节不变。

<a id="rm9-108"></a>

- RM9.108 · `schedule outdoor` 线性守卫（RM9.102）的盲区 → done （#1557，train #1561，`7469d5841`；计数补 Map/Set 迭代、`for…of`、`findLast` 等与 `slice`/`concat`/`join`/`toSorted`、`Object.keys` 等，含空区域的公式与实测同测；`for…in`、手写下标循环、字符串扫描写明为盲区）

<a id="rm9-109"></a>

### RM9.109 · 图纸适配（RM9.100）的余项 — `dropped`（只剩记录；只读核实于 1.76.0（2026-12-25）） · 0.5 日 · opus · 依赖无

(1) 房间名一栏的宽度上界在外门属于另一房间时仍略多报（实测 175.94 mm 对 175.41 mm），只会多报适配不足，不会漏报；收紧或写明。(2) `src/ir/checks.ts` 里有两个分支完全相同的 `if`，删掉死代码。(3) RM9.80（#1466）的 PR 没写路径字节数，补记到该卡。

**证明：** 5,040 例扫描与外墙扫描都不出现假阳性或假阴性；语料的 `describe()`/`lint()` 逐字节不变（适配判定按 SR-D10 可动，须列出）。

<a id="rm9-110"></a>

### RM9.110 · BW15.1 与 BW15.4 的余项 — `done`（#2543） · 0.5 日 · sonnet · 依赖 BW15.5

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

### RM9.119 · 社区兼容哨兵加入 `@webwriter/floor-plan` — `parked`（1.1.0 仍内置核心，等对方发布把核心作外部依赖的版本，或所有者批准下面的替代做法） · 0.5 日 · opus · 依赖无

**2026-12-30 复核。** [1.1.0 发布清单](https://registry.npmjs.org/@webwriter%2ffloor-plan/1.1.0) 只把核心列在开发依赖中。核过发布包完整性，`dist/chunks/chunk-62E7LF2M.js` 带 1.70.0 的许可头与编译器诊断，入口没有按包名导入核心。本次只读文件，未执行第三方代码。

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
- RM9.126 · 地形内墙判定（#1571 第二轮）与 RM9.94/RM9.95 的评审余项 → done (lab)

<a id="rm9-127"></a>
- RM9.127 · 给 RM9.72 腾出嵌入路径的字节（RM-D230） → done (lab)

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
### RM9.135 · 绘图计量的余项（RM9.128、RM9.130 评审） — `done`（#2428、#2863） · 0.5–1 日 · opus · 依赖无

最后一项由 [RM9.1065](#rm9-1065) 做完：拼接墙体时占用更少的内存，上限都没有动。[RM9.1129](#rm9-1129) 还没做。

<a id="rm9-136"></a>
### RM9.136 · 屋面子句的余项（RM9.131、RM9.132 评审） — `done`（#2415） · 0.5 日 · sonnet · 依赖无

(1) 单行块里的屋面（`level 1 "G" { roof … ceilng 800 }`）拿不到屋面词的提示：按语句起点判断是不是屋面行。(2) `eaves`/`ceiling`/`flat` 后跟括号表达式、作用域内恰有同名组件时被悄悄放置：要加语言形式还是警告，归所有者。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 第 (2) 条加警告，不加语言形式：说出被当成组件放置的名字，并给出不带括号的写法。同名组件是有意放在屋面行之外时不报。

**余下（#2383）。** (2)：做法见“已定”。

<a id="rm9-137"></a>
### RM9.137 · 地形与 MCP `fix` 的余项（RM9.126 评审） — `done`（#2415） · 0.5 日 · opus · 依赖无

(1) MCP `fix` 与 CLI 仍不对齐的三处：硬保留规则的回滚、`while` 循环的证明、`skipped` 字段。(2) `src/terrain.ts` 的 `ALONGSIDE_SIN` 与 `src/opening-junctions.ts` 的 `PARALLEL_SIN` 重复：改为引用，证明逐字节不变。

<a id="rm9-138"></a>
### RM9.138 · 阳台栏杆与 3D 栏杆的余项（RM9.133、RM9.134 评审） — `done`（#2415） · 0.5 日 · opus · 依赖无

(1) 选项 B：`deriveRail` 的贴墙判定加 `max(1, grid/2)` 的余量，让 `grid` 取整推离墙带的阳台仍识别贴墙边；这是核心默认规则的改动（`describe()` 会变），先问所有者。初次接触的平面会撞上这个取整陷阱。(2) `docs/language-reference.md` § Balconies 说外墙面两种约定都认，墙厚一半不在网格上时不成立：写明。(3) #1594 的小项：kit-of-parts 注释差 1 mm，CHANGELOG 的"中点"措辞。(4) 不带 `--only` 的 `gen:3d-assets` 会让无关的六个平面的 MP4 重新编码出不同字节：查清是否确定性。(5) 3D 洞口栏杆每条边都与所有楼梯求交，`buildMesh` 在 row-houses 上 61→75 ms：先按层过滤。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 第 (1) 条做：余量取 `max(1, grid/2)`，但不超过所贴墙厚的一半，免得隔着空隙也算贴墙。现有语料的 `describe()` 若有变动，逐项列出。

**余下（#2378）。** (1)、(3)、(4)、(5)。做 (1) 时，`test/outdoor.test.ts` 里两处四面栏杆的期望随之改。

<a id="rm9-139"></a>
### RM9.139 · 净高事实的余项（RM9.73 评审） — `done`（#2543；(2) 归 [RM9.664](#rm9-664)） · 0.5 日 · opus · 依赖无

(1) `describe()` 没给 `clear_height` 时（没写 `slab`/`clear`，或 `slab-above-too-thick`），上面有楼层的那层仍读整条内衬：有上层而无净高时按该层写的 `height` 封顶；`slab-above-too-thick` 时以原因略去该房间；CHANGELOG 那句"never more than the storey's clear height"按实改。只有层高不到 2 m 的构造输入受影响。(2) 嵌入路径余量约 900 B：RM9.74、RM9.75 之前先腾字节（RM-D230 的做法）；候选见 RM9.127。

<a id="rm9-140"></a>
- RM9.140 · `roof polygon` 的坡面：逐边类型推斜脊（#1603，gerontec） → done (lab)

<a id="rm9-141"></a>
### RM9.141 · `W_ROOM_UNREACHABLE` 的余项（gerontec #1600 评审） — `done`（#2381） · 0.5 日 · opus · 依赖无

(1) 厚墙（墙厚过 200 mm 的默认容差）一侧墙面处的门，门后有房间但门点没碰到它：仍只给通用提示"加一扇门"，而房间已经有门；真正的原因是门点的位置，给一条说明这点的提示。(2) `door … wall nosuch`（宿主墙不存在）在 `lint()` 里不报任何诊断，门没有宿主墙：查 `compile()` 是否报，没有就补一条。

<a id="rm9-142"></a>
- RM9.142 · `window … width 1200` 换行后接 `wall id=…` 报 `E_PARSE`（RM9.74 执行中发现） → done （#1614）

<a id="rm9-143"></a>
- RM9.143 · MCP `compile` 的 `overlay` 选项补上 `headroom`（RM9.74 评审） → done （#1617）

<a id="rm9-144"></a>
- RM9.144 · 双扇对开推拉门：`slide both` 或新门类（#1605 第 1 部分，gerontec） → done (lab)

<a id="rm9-145"></a>
### RM9.145 · 3D `--doors plan` 按 `open` 停开推拉门（#1605 第 2 部分） — `done`（#2096） · P1 · 0.5 日 · opus · 依赖 RM9.282 先合（同改 3D 网格）

`build --doors plan` 今天只转动平开与双开门，推拉门总是关着建在墙里。按 `open` 把门扇停在开口旁的墙面上（RM9.144 落地后也停开两扇）。只动 `packages/archlang-3d`，不改核心与 spec。2026-12-15 请报告人提 PR，第 1 部分他已交付，这一部分到 12-22 满七天没有动静，当天已告诉他改由我们做（[RM-D393](rulings.md#rm-d393)）。停法按 [RM-D246](rulings.md#rm-d246)。动手前再看一次有没有他的 PR，有就改为评审（RM-D243）。`barn` 的门扇停在墙面上，`pocket` 的停在墙里，`sliding` 照平面图的画法；按 3D 规则重生成受影响资产，比对升墙中途的帧，更新 `docs-site/3d.md` "门是关着的"那一句。

<a id="rm9-146"></a>
- RM9.146 · 斜屋面窗：`roof_window`（#1608 第 1 部分，gerontec；从 RM9.78 拆出） → done (lab)

<a id="rm9-147"></a>
- RM9.147 · `costedOverlapIndex` 的格子遍历少计约 20 倍 → done （#1655；格子遍历按 `rangeCells × 18` 计，`CELL_WALK_READS`）

<a id="rm9-148"></a>
- RM9.148 · 回退路径的列、行键排序未计步 → done （#1705，列车 #1708；余项并入 RM9.183）

<a id="rm9-149"></a>
- RM9.149 · `room-pairs` 的跳过措辞把预算耗在墙索引上算成房间的错 → done （#1704，列车 #1710）

<a id="rm9-150"></a>
- RM9.150 · 前缀与截断测试抓不到"计在工作之后"的计步 → done （#1712，列车 #1715；查到的晚计步并入 RM9.184）

<a id="rm9-151"></a>
### RM9.151 · 分析预算按层计，十层相加没有上界 — `done`（#2211，余项 [RM9.456](#rm9-456)） · 0.5–1 日 · opus · 依赖无

车道：本地核心；若要改预算则归所有者。类别：核心计量。观察：10 层、每层两排 300 间，合计 5000 万步、9.7 s、35.8 万条诊断。要做：定每方案总预算或 `lint` 诊断条数上限；抬预算归所有者，往下重取按常设规则。证明：上述构造输入在界内返回。

<a id="rm9-152"></a>
- RM9.152 · 标签挪位在 `lint` 与 `reroll` 里不计步 → done （#1663；上限 RM-D264；`compile()` 的标签挪位上限归 RM9.178）

<a id="rm9-153"></a>
### RM9.153 · 其余偏慢的 lint 规则 — `done`（#2382） · 1 日 · opus · 依赖无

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
### RM9.159 · stdio 的 `ast` 先建完整棵树再查 4 MiB 上限 — `done`（#2415） · 0.5 日 · opus · 依赖无

车道：本地核心（`packages/mcp`，可能要动 `src/plan-json/`；RM-D258）。类别：MCP。观察：11 MB 的源码要 1.6 GB、10 s；超过 V8 字符串上限时答 `internal`。要做：遍历时计数，超限即停并答明确的超限错误。证明：该输入快速返回、内存有界。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** stdio 的源码上限定为 4 MiB（UTF-8 字节，与 `ast` 回复的上限相同），解析之前就查，超了给明确的超限错误；核心 parser 不加预算。

<a id="rm9-160"></a>
- RM9.160 · MCP `compile` 工具的 `overlay` 枚举缺 `woflv` → done （#1652）

<a id="rm9-161"></a>
- RM9.161 · 托管服务器的 `E_RATE_LIMITED`、`E_INPUT_TOO_LARGE` 修复文本与 `explain` 仍写 npx → done （#1674；表在 `packages/mcp/src/hosted-fixes.ts`；其余托管措辞余项归 RM9.185）

<a id="rm9-162"></a>
- RM9.162 · 共享 skill 的命令式 CLI 步骤在托管上下文里要改写 → done （#1654；共享 skill 的 CLI 步骤在托管上下文里改写为 MCP 工具，生成 `llms-full.mcp.txt`）

<a id="rm9-163"></a>
### RM9.163 · `packages/mcp` 里补 Plan JSON 哈希，恢复查看器的 Plan JSON 复制 — `done`（#2375） · 0.5 日 · opus · 依赖无

车道：本地视觉（独占 `packages/mcp-worker/src/viewer/`）。类别：MCP。观察：查看器现在不提供 Plan JSON 复制。要做：在 `packages/mcp` 出 Plan JSON 的哈希，据此恢复查看器里的 Plan JSON 复制。证明：复制出的 Plan JSON 与哈希相符。

<a id="rm9-164"></a>
### RM9.164 · 部署冒烟的 `/v` 固定版本检查在 Worker 滚动发布时抖动 — `dropped`（并入既有验收，见正文） · 不再单计 · sonnet · 依赖无

滚动发布的 302 已由 [RM9.239](#rm9-239) 和 #1809 覆盖，含耗尽后的拒绝。其余重定向与版本对照并入 [RM9.278](#rm9-278)，不再单排查看器车道。

<a id="rm9-165"></a>
### RM9.165 · 查看器的真实浏览器（Playwright）测试 — `done`（#2375） · 1 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：RM9.50 接受的偏差：拖动、Fit 只靠单元测试。要做：加一条真实浏览器的查看器测试。证明：测试在 CI 里跑。

<a id="rm9-166"></a>
### RM9.166 · EMB.6 的余项：`downloadFile` 用 SDK 的 60 s 超时，净化器注释未计，无 Web Crypto 的名字 — `done`（#2375） · 0.5 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：三点：`downloadFile` 受 SDK 60 s 超时；净化器的注释没有计入；没有 Web Crypto 的宿主里文件名怎么取。要做：逐点定做法并写明。证明：各有测试。

<a id="rm9-167"></a>
- RM9.167 · 开洞语句之后的畸形墙语句被读成该开洞的 `wall` 子句，诊断变差 → done （#1685；余项归 RM9.189）

<a id="rm9-168"></a>
- RM9.168 · `compile()` 拒绝以 BOM 开头的源码，而 CLI 的 `source_hash` 相符 → done （#1656，RM-D261；词法器跳过开头的 U+FEFF，所有入口一致）

<a id="rm9-169"></a>
### RM9.169 · 屋面窗给 `W_BEDROOM_NO_WINDOW` 记入（RM9.146 的后续） — `done`（#2539；屋面窗已算数（#2428），[核对稿](design/bedroom-roof-window.md)建议照旧） · 0.5 日 · opus · 依赖RM9.146 的实现

车道：本地核心。类别：核心语言。观察：RM9.146 的后续：只有屋面窗的卧室是否算有窗。要做：按设计稿定是否记入。证明：`lint()` 的变化被列出。

<a id="rm9-170"></a>
### RM9.170 · 屋面窗在 `schedule openings` 中单独编号和列行 — `parked`（[设计稿](design/openings-bifolds-and-roof-pitch.md)建议先不做：现有写法已够用；有人给出做不到的例图再开） · 1 日 · opus · 依赖RM9.144、RM9.146 的设计

**2026-12-30 重放。** 设计稿的 Loft 已能列 D01、W01。`describe` 能读到 680 × 1180 mm 的屋面窗 rw，表里没有它。等实际交付要求独立编号，先验证上坡长度与墙窗高度不会混用。

车道：本地核心；spec 余量归所有者。类别：核心语言。观察：出自 RM9.144、RM9.146 的设计稿。要做：定形式，量 spec 字节后再问所有者。证明：新语言形式的字节同一律。

<a id="rm9-171"></a>
### RM9.171 · 一樘折叠门向两侧门框分别折叠 — `parked`（[设计稿](design/openings-bifolds-and-roof-pitch.md)建议先不做：现有写法已够用；有人给出做不到的例图再开） · 0.5 日 · opus · 依赖RM9.144 的实现

**2026-12-30 重放。** Loft 把 `barn` 改成 `bifold` 后写 `slide both` 报 `E_DOOR_KIND_CLAUSE`。已交付的双扇推拉门不能替代两侧折叠。等必须保留一樘门、一个编号的实稿，再核两侧折叠与净开口。

车道：本地核心。类别：核心语言。观察：出自 RM9.144 的设计稿：折叠门的"两扇都滑"。要做：定是否做及写法。证明：旧平面逐字节不变。

<a id="rm9-172"></a>
### RM9.172 · 外屋面坡度按升高量与水平进深的比值输入 — `parked`（[设计稿](design/openings-bifolds-and-roof-pitch.md)建议先不做：现有写法已够用；有人给出做不到的例图再开） · 0.5 日 · opus · 依赖RM9.140 的实现

**2026-12-30 重放。** RM9.131 处理顶棚。Loft 的外屋面 `pitch 500/4000` 与 `pitch 0.125` 都按度数计算。等角度换算无法满足的实稿，按设计稿核坡面与窗台高度，保留既有除法语义。

车道：本地核心。类别：核心语言。观察：出自 RM9.140 的设计稿：坡度的 rise/run 记法。要做：定是否做及写法。证明：旧平面逐字节不变。

<a id="rm9-173"></a>
### RM9.173 · WoFlV 表的标题与表头没有图纸文字键 — `done`（#2236） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：绘图。观察：RM9.75 的表标题与表头没有 sheet-text 键。要做：补键并走同一路径。证明：默认文字不变；选项关闭时页面逐字节不变。

<a id="rm9-174"></a>
### RM9.174 · 弧墙带在 WoFlV 里不是切割者 — `done`（#2236） · 0.5–1 日 · opus · 依赖无

车道：本地核心。类别：绘图。观察：弧墙带在 WoFlV 里不是切割者。要做：定是否让它切割，或在表里写明原因。证明：弧墙构造输入的表读数。

<a id="rm9-175"></a>
### RM9.175 · WoFlV 表超出 `MODEL_RANGE_MM` 时被悄悄丢弃 — `done`（#2084，余项 [RM9.435](#rm9-435)） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：绘图。观察：表的坐标越过范围时不印也不报。要做：按 `E_OUT_OF_RANGE` 的规矩报告。证明：构造输入得到诊断。

<a id="rm9-176"></a>
- RM9.176 · Dependabot 的 20 条开发与 CI 依赖告警 → done (lab)

<a id="rm9-177"></a>
- RM9.177 · 公开入口与图元模块的过时注释（AF38 #1653 报出） → done （#1683）

<a id="rm9-178"></a>
- RM9.178 · `compile()` 的标签挪位超限后停止挪位，不拒绝方案 → done （#1666，RM-D265；新目录码 `W_LABEL_LIMIT`；`NOT_REPRODUCED` 守卫 68 改 69，RM-D269）

<a id="rm9-179"></a>
- RM9.179 · CLI `reroll --json` 在有错误的方案上也答 `ok:true` → done （#1711，列车 #1713；不加 `error_kind`，同 `fmt`；余项 RM9.197）

<a id="rm9-180"></a>
### RM9.180 · 托管 `reroll` 的 `cpu_ms` 在 Cloudflare 上没量，README 的 `reroll` 行缺 `complete` — `todo`（#2415 合了一部分，普通示例已量） · 0.5 日 · sonnet · 依赖无

车道：本地核心（部署之后）。类别：MCP。观察：RM9.154 的 4 s 目标是本地实测，托管 `cpu_ms` 5000 没在 Cloudflare 上量过；`packages/mcp/README.md` 的 `reroll` 行没写 `complete`。要做：部署后用 `measure-cpu.mjs` 量单层各形状与最大语料；补 README 一行。证明：读数记在卡里；超出则回到 RM9.151。

README 一行随 #2415 补上。**读数（2026-12-30，托管服务，五张示例图各 3 次，从客户端量，含网络）：** `reroll` 中位 121 ms，最慢 1,861 ms（`library.arch`）；`fix` 中位 120 ms，最慢 886 ms；`/dxf/` 第一次 25 至 189 ms，之后 15 至 34 ms。这几次都在 4 s 目标之内，只说明这五张图。

**余下。** 用 `measure-cpu.mjs` 量单层各形状与最大语料（[RM-D255](rulings.md#rm-d255) 记过的最坏情形在这里），同时读 `/dxf/` 的大图（RM9.39）和托管 `fix`（RM9.537）的平台用时。

<a id="rm9-181"></a>
### RM9.181 · `reroll` 的基线 `lint()` 没有自己的"画得下"检查，方案自身的分析不计步，CHANGELOG 耗时互相矛盾 — `done`（#2209） · 0.5–1 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察（#1669 评审）：基线的 `lint()` 不先做 fit 检查；方案自身的 `describe()`、`lint()` 分析未计步；CHANGELOG Unreleased 里 `reroll` 的两条耗时不一致（旧 7–30 s，新 1–3.5 s）。要做：基线补 fit 检查并计步；CHANGELOG 两条合成一条实测。证明：构造输入在步数上限内返回；摘要不动。

<a id="rm9-182"></a>
### RM9.182 · 300 道重叠弧墙：`compile()` 约 5.8 s 才报错 — `done`（#2203） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察（#1669 评审）：300 道互相重叠的弧墙，`compile()` 约 5.8 s 后以错误返回；未查原因。要做：先定位哪一段不计步，再按先计后做补。证明：同一输入快速返回；语料摘要不动。

<a id="rm9-183"></a>
### RM9.183 · 格子索引与榫接的计量余项（RM9.147 评审） — `done`（#2415） · 0.5 日 · opus · 依赖RM9.147

车道：本地核心。类别：核心计量。观察：单轴反向的查询会走未付费的列（现不可达）；`joinery.ts:403` 的 `rangeCells` 每格只计一次；建索引对长而一行的盒子少计（每桶 261–880 ns，假定 160）。要做：三处按实测计，先计后做。证明：构造输入在界内返回；索引相关摘要不动。

RM9.148 评审另记：榫接 `splitAll` 的回退不计价（3.9 KB 的输入跑 5.6 s，无上限；可让键保持有序再二分，或按切分单位计价，抬上限归所有者）；回退最多可比格走贵约 9 倍；`src/geometry/grid-index.ts` 文档两处小项（N1、N2）。

**余下（#2222）。** 检查用的格子索引建列没有计步，房间标签的索引也是，回退仍未定价。补上前者要把 `MAX_LINT_PLAN_STEPS` 从 15,547,000 抬到 16,041,000（按它自己的十倍规则），归所有者。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** `MAX_LINT_PLAN_STEPS` 抬到 16,041,000，只此一次、只到这个数；先把两处索引的建列计入，抬的正是新计入的量。榫接回退：让键保持有序再二分，不抬上限。

<a id="rm9-184"></a>
### RM9.184 · 未付费的前置工作与偏慢的标签锚点（RM9.152 评审） — `done`（#2222、#2856） · 1 日 · opus · 依赖RM9.152

找标签位置和挪动标签的工作现在有上限（ADR 0022，[RM-D498](rulings.md#rm-d498)）。

<a id="rm9-185"></a>
### RM9.185 · 托管面仍留着只有 CLI 才有的步骤与 shell 修复（RM9.161、RM9.162 余项） — `done`（#2223） · 0.5–1 日 · sonnet · 依赖无

车道：本地核心。类别：MCP。观察：托管工作流仍写 CLI 才有的步骤（`validate --stage/--intent`、`score`、`preview --review`、`impact`、`describe --select/--room`、`context --section`、`compile plan.json`、`manifest --json`）；托管 `explain` 对 `E_PNG_DEPENDENCY`、`W_CJK_FONT_MISSING`、`E_IMPORT_OUTSIDE_ROOT` 仍回只有 shell 才能用的修复；`playground/worker/app.ts` 仍发 npx 修复；托管措辞可以点名包。要做：逐处改成托管能用的说法，CLI 字节不动。证明：托管面无只有 CLI 的步骤与 npx；CLI 输出逐字节不变。

<a id="rm9-186"></a>
### RM9.186 · 文档把 span 叫"字节偏移"，实际是 UTF-16 单位（RM9.168 余项） — `done`（#2415） · 0.5 日 · sonnet · 依赖无

**第三方实测**　补核 `scripts/templates/extend.md` 两处 span 和生成页。分别确认提议与诊断的偏移契约，用中文与代理对字符对照 UTF-16、UTF-8 和行列。切片必须指回原语句，不能套用一种单位到全部接口。若需改铁律措辞先提裁定。

车道：本地核心。类别：文档。观察：`docs/language-reference.md` 约 5036、5058 行与 `src/diagnostics.ts` 约 322、436、444 行说"byte offsets"，span 实为 UTF-16 单位，`offsetToLineCol` 的第 1 行规则也要写明；`diagnostics-volume` 生成器从不产出 U+FEFF；CHANGELOG 里 RM9.168 一句"同一幅图"与 `annotate` 的 `data-span` 平移不符。要做：三处按事实改；生成器加一条带 BOM 的输入。证明：文档与代码的单位一致；漂移绿。backlog NR.8（#946）的正文已记 #1656 完成；标题仍是 `todo`，因为 `gen:backlog-index` 不收 `done` 标题，要先跑 `backlog:archive`（需要相邻库）再搬走。

<a id="rm9-187"></a>
- RM9.187 · `W_LABEL_LIMIT` 的整方案提示没有 `compile()` 层测试 → done （#1714，列车 #1716）

<a id="rm9-188"></a>
### RM9.188 · `describe` 的 `adjacent_omitted` 余项（RM9.156 评审） — `done`（#2223） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 与演练场。观察：上层楼层的略去，不带 `--level` 就看不到（CLI 与演练场都是）；措辞没说下一步怎么做；CLI 与演练场的两条字符串之间没有同步测试。要做：给出下一步（`--level`），两处同一来源或加同步测试。证明：多层构造输入的文本输出含该事实与下一步；两串不同步时测试红。

<a id="rm9-189"></a>
### RM9.189 · RM9.167 的余项：语料里没有换行的 `wall <id>` 子句，插件关键字 `thickness` 的边界 — `done`（#2383） · 0.5 日 · opus · 依赖RM9.167

车道：本地核心。类别：核心语言。观察（#1685 评审）：语料里没有一个换行后的 `wall <id>` 子句，逐字节的扫描走不到这条路径；插件把关键字注册成 `thickness` 本身时的边界没有测试。要做：加一个夹具；补边界测试。证明：夹具使旧实现红。

<a id="rm9-190"></a>
### RM9.190 · 给本轮新增的测试文件补 `test/.durations.json` — `done`（随 [TR48](#tr48)，#2260） · 0.5 日 · sonnet · 依赖无

<a id="rm9-191"></a>
- RM9.191 · #1682 优化引擎所需事实的缺口核对与读数配方 → done （#1693；#1682 已回复并关闭）

<a id="rm9-192"></a>
- RM9.192 · `describe()` 给每个房间的净地面边界（RM9.191 缺口） → done (lab)

<a id="rm9-193"></a>
- RM9.193 · `describe()` 给每件家具目录里的前方净空（RM9.191 缺口） → done (lab)

<a id="rm9-194"></a>
### RM9.194 · AF43 的余项 — `done`（#2415） · 1 日 · opus · 依赖AF43

车道：本地核心；(2)(3) 动 `packages/mcp*/`，归云 M 或与之协调。观察：(1) AF43 证明里按 AF22 离线口径的成本对照没做；(2) 资源模板 `archlang://reference/{topic}` 的主题含字面 `/` 时要 `{+topic}`；(3) stdio 垫片的主题表与更新的核心不一致时怎么答；(4) `context --for --json` 的拒绝写到 stdout 还是 stderr，与 `usageErrorFor` 是否一致；(5) 措辞：CHANGELOG 的 "too long"、`withoutSeeKeys` 注释的 "wherever it stands"、`too_many` 原因文档缺 "distinct"。设计稿第 4 步（技能第 1 步那句）不在此卡，等插件审核结束（RM-D280）。证明：(1) 只报数，不宣称模型收益；其余各带一条会红的测试。

<a id="rm9-195"></a>
- RM9.195 · 无障碍图注为它不读的邻接付步数（RM9.155 查到） → done (lab)

<a id="rm9-196"></a>
### RM9.196 · `headroom` 的 `storeyOf` 先建后计（RM9.158 余项） — `done`（#2203） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：`src/analyze/headroom.ts` 的 `storeyOf` 为空洞各片建矩形与环（:211–214）、为屋面 `surfaces` 建 `patchOf`，都不先计步；RM9.158 只改了 woflv 那一处。另：RM9.158 的 CHANGELOG 一条漏了电梯、扶梯也是扣除候选（`docs/analysis.md` 写对了）。要做：先计后做，率与 woflv 一致；改 CHANGELOG 措辞。证明：计在工作之后的植入会红；语料字节不变。

<a id="rm9-197"></a>
### RM9.197 · CLI 拒绝的回答不一致（RM9.179 余项） — `done`（#2223） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 合约。观察：(1) CLI `suggest --json` 在有错误的方案上答 `ok:true`，MCP 答 `ok:false`；(2) `error_kind` 只在部分 CLI 拒绝里出现（RM9.179 的 `reroll` 按 `fmt` 先例不加）；(3) `docs/whats-new.md` 说 `repair` 在坏方案上退出码 0，只有带 `--json` 时才对。要做：(1) 与 MCP 对齐；(2) 定一个规则（全加或全不加）再改；(3) 改文字。改 CLI 信封字节要按 `test/tables/cli-envelopes.json` 的规矩走，不替金样本开绿灯。证明：合约表每条各一例。

<a id="rm9-198"></a>
- RM9.198 · 演练场旋钮拖动的长任务端到端测试时红时绿 → done （#1730，列车 #1735：量得长任务全是换图那一步，其中约三分之二是 SVG 消毒器快路径逐字符去空白与控制字符；改成一次正则替换，三份副本同改；测试的取样不变；同一提交各 75 次：超过 100 ms 由 11 次降到 0 次，最长由 138 ms 降到 86 ms，分布见 PR；连红三次的 `main` 推送运行没有别的原因，是修复前约 15% 的单次超限碰上重试也超限）

<a id="rm9-199"></a>
- RM9.199 · 坡屋面延续到上一层（#1370 反馈第 2 点） → done (lab)

<a id="rm9-200"></a>
- RM9.200 · 没有衬面的房间挨着有衬面的房间时不报（#1370 反馈第 3 点） → done (lab)

<a id="rm9-201"></a>
### RM9.201 · 有家具的房间里净高线标签丢失或压字（#1370 反馈第 4 点） — `done`（#2384） · 1 日 · opus · 依赖无

车道：本地核心。类别：出图。观察：找不到空位时线不带 "2.00 m" 标签（报告人上层三间带 2.00 m 线的房间都如此）；"1.00 m" 会落在门扇上；线会穿过房间名。要做：沿线取候选位，避开家具、门扇与房间名；都不行时改用引线或在房外标，不能悄悄不标（不行就报，措辞与 `W_LABEL_LIMIT` 一致）。只在选项开启时变化；关闭时字节不变。证明：报告人的带家具上层例子，每条线都有标签且不压门扇、房间名；植入"丢标签"会红。

**[十二项对照](design/tsdraft.md)补充验收。** 按真实等高线生成有限候选，先保留固定标注，再按可用位置从少到多、同数按稳定来源顺序试放。依次试本段、短直引线、折线和有限次邻居重排。计费在搜索前，按同一障碍规则重验最后结果。每个对象都有落点或原因。输入无效、无空间、预算耗尽、重验失败分开。补一对争同一空位、封死页面和预算中断样例，不能靠提高上限或等 RM9.85 过关。

<a id="rm9-202"></a>
### RM9.202 · 屋面输入的两处便利（#1370 反馈第 5 点） — `done`（[设计稿](design/roof-wall-ring.md)已合（#2539）；(a) 归 [RM9.202a](#rm9-202a)，(b) 搁置，[RM-D456](rulings.md#rm-d456)） · 设计 0.5 日 · opus · 依赖 RM9.72；语法归所有者

车道：本地核心。类别：语言形式（先出稿）。观察：(a) `roof overhang … wall <id>` 要一圈闭合的墙；外墙厚度不同（400、415、420 mm）只能写成几道墙，作者得重画成一圈；(b) 作者在房间里量得到的是 Abseite 墙处的净高（1.25 m），不是外墙处，`ceiling 308` 得自己反算。要做：设计稿给两处的写法（如多道墙围成的环；在离外墙某距离处给净高），写清与现有子句的关系、字节恒等与 spec 字节。语法与字节问所有者。证明：报告人的例子不用重画外墙、不用手算 308，结果与原写法逐字节相同。**12-17 报告人更正：** 他家没有 Abseite，膝墙就是外墙（内面净高 1.34 m），(b) 对他已不需要；本卡先只做 (a)，(b) 停放，有用户带来同类需求再议。

<a id="rm9-203"></a>
- RM9.203 · MCP `compile` 一次只能要一个 overlay（#1718 评审） → done (lab)

<a id="rm9-204"></a>
- RM9.204 · 维护者 spec PR：屋面坡面、双扇推拉门、屋面窗的 spec 文字与已批删减 → done (lab)

<a id="rm9-205"></a>
### RM9.205 · 完整展示基于 ArchLang 的外部包与工具（RM-D288） — `done`（#2539） · 1–1.5 日 · opus · 依赖无

**外部示范。** [首例与后续](v3.md#specialist-tools) 只在公开仓库可访问、有许可、可重放且有真图后加入。验证官方维护、仓外托管与第三方作者三个事实分开显示。学会发现工具不等于获得自动安装权限。

**第三方实测**　核对已安装的 context、manifest 与网站 llms.txt 能否分别找到扩展起点和社区清单。注明哪个版本、是否需要网络。AF80 管作者路径，本卡只核发现。

**现状复核**　保留 RM-D288、RM-D338 的完整收录和独立标注要求。以 `site-shared/community.json` 为准，核对生成的 README、/extend、机器清单与 llms.txt。首页已由 `docs-site/index.md` 的 BuiltWith 展示，演练场已有 community-link，不重做入口。原第 1、2 步与第 3 步的表和 JSON 已由 #1738 交付。

**余项**　用空目录确认 `archlang context` 所能指到的清单，列出没有该路径的宿主。先复用现有说明和只读链接，不复制第二份包表。核对来源、作者、许可、工具与包层级、维护状态和实际可读入口，分别报告发现与执行权限。缺少的核心输出和 spec 变动仍须按原门禁获批。只读选择由 AF69 验，真实复用归 AF41。

<a id="rm9-206"></a>
- RM9.206 · 3D 网格：部分在上层楼板下的墙不截短，与楼板重叠（DS12 评审） → done (lab)

<a id="rm9-210"></a>
- RM9.210 · #1370 报告人的实测剖面入库作测试样本 → done (lab)

<a id="rm9-207"></a>
### RM9.207 · 双坡屋面两侧不同的值与山墙挑出 `verge`（#1732，SunboX） — `done`（每侧的值 #2108；`verge` 原为 #2113，随 #2112 合；两坡逐一比较随 #2121；余下 #2136；余项 [RM9.435](#rm9-435)） · 设计 1 日 · opus · 依赖 RM9.72、RM9.204；语法按 RM-D292、RM-D295（受托），spec 字节只靠删减腾

车道：本地核心。类别：语言形式（先出稿）。观察：`roof overhang … ridge x|y` 两侧共用檐高、坡度与衬面；一侧有斜顶棚、一侧平顶棚的房间只能写成 `rise up`，室内对了，屋面却成了单坡（RM9.76、RM9.77 读坡面时会看到单坡）；两个 `roof polygon … rise` 各写一侧又不收 `ceiling`（`E_ROOF_CEILING`）。`overhang` 只有一个数，檐口与山墙挑出不同（约 0.40 / 0.50 m）写不出。要做：设计稿比较报告人的写法（方向词 `up|down|left|right` 之后的值覆盖该侧，`verge` 为山墙挑出；屋脊由两面相交得出，不另给位置；`ceiling` 等于 `flat` 表示该侧无斜顶棚）与其他写法（如 `roof polygon` 收 `ceiling`），写清与 RM9.78 `edges` 不等坡的分工、关闭时的字节恒等、spec 字节从哪里腾。先做每侧衬面，再做 `verge`，可分两步落地。**RM-D295 定：** 采用报告人的写法（`roof overhang … ridge x|y` 之后，方向词 `up|down|left|right` 后的 `pitch`/`eaves`/`ceiling` 覆盖该侧；`verge <mm>` 为山墙挑出，不写时等于 `overhang`；方向词只收与屋脊垂直的两侧，`ridge x` 收 `up|down`、`ridge y` 收 `left|right`，其他报一个新的目录内 `E_` 编码；`verge` 与 RM9.204 的 `edges` 边类型指同一种边，两者分别只出现在 `roof overhang` 与 `roof polygon`，不会在一句里同时出现，spec 用一行说明两处）；不让 `roof polygon` 收 `ceiling`（轮廓不再跟墙）。非矩形轮廓的不等坡仍走 RM9.78 的 `edges`，稿里写明同一个屋面不会有两种写法给出不同结果。spec 字节在 RM9.204 之后量，只靠可证明是重复的删减腾（RM-D206），不抬上限；删减不够就停下问所有者。稿里若发现这写法有实质问题（歧义、与已有子句冲突），改写法前问所有者。证明：#1732 的例子 1–2 m 带为 7.53 m²，屋面为两坡、屋脊离南面 3.85 m、高 4.15 m；不写方向词与 `verge` 的语料逐字节不变。

<a id="rm9-208"></a>
- RM9.208 · 同一圈墙上两个互相矛盾的屋面不报（#1732 复现） → done (lab)

## 从首次修改到下游复核

顺序与空档只看 [v3 §3](v3.md#next-work)。RM-D296–RM-D302。卡内提到的场景都用仓内样例或独立合成输入，不能从私有记录取夹具。每张卡随变更交付一个成功例和一个能推翻成功的反例。命令示例核对构建自当前提交的 CLI，外部安装另记解析到的包版本。若主线已经覆盖，补齐缺失的回归证明即可。

<a id="rm9-211"></a>
- RM9.211 · 用三次保存教会读者发现并修回一个断开的房间（N3、N8） → done (lab)

<a id="rm9-212"></a>
### RM9.212 · 从失败的编辑回到可交付的图（N2、N8） — `done`（#2370） · 1.5 日 · opus · 依赖无

Playground 的诊断面板复用现有跳转、解释与旧图标记。用 `room id r_living` 和一条没有共墙的开口分别走到出错行，显示当前能做的修复，注明仍在看哪一稿。提供键盘可达的本地复制操作，只复制已登记的代码、工具版本和入口类型，另给现有问题选择页入口。没有代码时给本地恢复步骤。与 RM9.185 的托管用词分开。

验收修回 `id=r_living` 后警告和预览属于同一次编译，不能把旧图标成修复结果。注入迟到响应、剪贴板拒绝、超预算与不含修复建议的诊断。检查复制内容和链接都没有原文、路径、位置、对象名、消息正文、分享值或自由文本。无自动发送、无新存储，保留 FW5b 的拒绝路径。无错误时不多加载编译器。

<a id="rm9-213"></a>
- RM9.213 · 让审图者能带着所选楼层重开（N2、N4） → done (lab)

<a id="rm9-214"></a>
### RM9.214 · 切层时用同一坐标看楼梯和墙（N2、N4） — `done`（#2426） · 1.5 日 · opus · 依赖 RM9.213

Playground 视口，收 UF.1、UF.4 的定位问题。`examples/showcase/riverside-house.arch` 的两张纸都是 297 × 420 mm，SVG 视框起点分别为 (−7650, −10390) 和 (−7762.5, −12850)。在同一文档、同一比例的切层中保住模型坐标和缩放。保留 Fit，键盘和触屏均能找回拖出屏幕的图纸。范围限预览变换。

验收以两处共用轴点投影比对，桌面及窄屏来回切十次各点累计漂移不超过一个 CSS 像素。不同纸幅、旋转或无法对齐时明确回到适配视图，不能用图框中心猜位置。下载图、尺寸、源、`describe` 与 `lint` 保持原值。

<a id="rm9-215"></a>
- RM9.215 · 预览改动时分开列出新问题、已修复和仍未查的项目（N1、N2） → done (lab)

<a id="rm9-216"></a>
- RM9.216 · 一把卷尺到两间房的可复算示例（N1、N2、N5） → done (lab)

<a id="rm9-217"></a>
- RM9.217 · 拆改前后按房间和墙对账（N1、N5） → done (lab)

<a id="rm9-218"></a>
### RM9.218 · 把一处改门传到 CAD 并由另一端读回（N2、N5） — `done`（#2429） · 2 日 · opus · 依赖 RM4.3c、RM9.47

用同一份小型两层源，导出修改前后的 DXF 和对应的可编辑原稿。接收者用独立本地读取器核对指定层的一扇门宽、未动门、墙层、房间闭环、非 ASCII 标签和模型单位。给出原始文件、具体读取器版本、实体到源的可证对应及无法恢复的字段，依照现有 CAD 读回流程，不把读入修复后的副本当原件。

改宽 100 mm 只改变目标和必需的相邻图元。保持外框不变，故意错调两扇等宽门的位置、删一环、换错单位、把另一层同名房间交来，都要分别检出。闭环按中线比，净面积独立核对。记录接收方还要重画什么。未实测的 CAD 与实际出纸留空。不上传文件、不新增格式、不承诺回写无损。

**[十二项对照](design/tsdraft.md)补充验收。** 接收者记录未修复原件的摘要和读写能力。层、实例路径、源 id 与稿件摘要配对，另一层放同宽同名门。验证过期摘要拒绝，量回误差与输出精度相符，读得出但无法无损回写单列。RM9.369 可用同一记录格式，两卡不互等。

**跨工具交接。** 为 [RM9.406](#rm9-406) 留一份可复用的读回步骤，分开原件丢失、适配器损失和读取器不支持。只复用方法，行业评测另造题。本卡不等评测项目。

<a id="rm9-219"></a>
### RM9.219 · 验证一盏灯在多张图中的绑定（N2、N5） — `todo` · 1 日 · sonnet · 依赖 SR7.66 的隔离核查

**重新限定**　承接 UF.14。官方在离线示例中只证明“同一灯具、同一层、同一稿、同一图实例”能找到正确的图元组。并排显示相同图纸，切换一处自造状态，无关文字重编后核对目标。缺失、歧义、错误父稿均拒绝，原图和另一份图不动，静态导出仍可读。

真实设备、Home Assistant 实体映射、网络和账号操作留给外部作者。只记离线结果，不新增插件，也不把脚本或凭据写入图纸。

<a id="rm9-220"></a>
### RM9.220 · 减少示例页首次修改的等待，保住退回和重开（N8） — `done`（#2565 已关闭，未改代码） · 1.5 日 · opus · 依赖无

实测 64 对，候选方案有 62 对更慢，已撤回。

文档站。按 `.claude/rules/docs-perf.md` 在当前主线先复现站内导航后的首改退化。定位初次输入、编译、`describe` 与显示的等待。若仍由未激活编辑器抢占，试只唤醒当前编辑器并保留静态图和可复制原文。若瓶颈不在此，停止该方案，只修有配对证据的那一处。

验收以同一提交两构建交替，手机与桌面分别报告进入、首改、错稿恢复、前进重开。保留单对、失败、缓存状态及尾部，检查输入不丢、焦点与 SVG 对应、旧图不冒充新图。依规则交 CI 验证。首改可重复变慢、异常率升高或无可辨收益就撤回候选，不以压缩字节折算速度，不动基线。

<a id="rm9-221"></a>
- RM9.221 · 从代理工具入口跑通一次带限制的交付（N5、N8） → done (lab)

<a id="rm9-222"></a>
- RM9.222 · 让外部开发者用一个反例完成第一次贡献（N3、N8） → done (lab)

<a id="rm9-223"></a>
### RM9.223 · 分开验证入口、首次编辑和再次使用（N2、N8） — `doing`（对照表与回放 #2208 已合；余 growth 的周读数） · 0.5 日 · opus · 依赖 RM9.117、RM9.120

协调者用已有计数路径的合成回放，给 `playground` 遥测测试补一张从事件到可回答问题的对照。验证示例、分享、空白或草稿、同页换文档、失败后修好、撤销、隐私退出各自发什么。分别算来源可比的加载比，排除没有打开分母的 `blank`，零分母标缺失。故意把两次独立加载拼成回访、把首次打开后切换来源当同一条漏斗、把点击落点算交付，都必须能指出失真的一步。

不增加事件、标识或关联。RM-D216 的 L4 加载比与 L5 分享来源代理按期读，不等真人观察。实际周读数和另行授权的观察仅在原有私有记录里分列（RM-D297）。没有分母就保留缺口。结果决定优先修入口、编辑失败还是接收端，不能凭下载数决定加功能。

**读数时注意（#2208）。** 按来源分的 `example` 比值可能大于 1：打开分享链接后再选例图的那次加载，编辑算进 `example`。周报用 `example` 与 `share` 合并的比值；分开的比值要写明这一点。

<a id="rm9-224"></a>
### RM9.224 · 现状记录保留实测几何并解释未通过的项（N1、N3、N6） — `parked` · 未估 · opus · 依赖 RM9.29、RM-D198、ADR 与 spec 余量 · `[语法]`

接 RM9.30。以转换器首个真实使用案例、删减后可放入且获准的 spec 文字、所有者的 ADR 裁定三项齐备为触发。实现范围限[现状读法](design/as-built-reading.md) §1 与 RM-D198。将已有门洞造成的收窄和后来家具造成的收窄放在同图，确认观察与完整性判断分开，前者仍可见，后者仍由严格检查拦住。

跨度重叠和 `E_OPENING_NIB` 仍拒绝。未选择此读法的图保住完整字节恒等律。转换器若保不住原几何，逐项记录未转换原因，不为图能过关而挪门。没有首个使用者就停在设计稿。

<a id="rm9-225"></a>
### RM9.225 · 区分 3D 预览缺件、被遮挡和显示故障（N4） — `done`（#2426） · 0.5 日 · sonnet · 依赖无

接 UF.3。选 Riverside House 一扇窗和一扇门，对照同层源、网格清单、GLB 与浏览器固定相机，依次核对外框、玻璃或门扇、剖切楼层和相机方向。在场景缺件、透明材质不可见、加载失败三种合成情形中分别给出定位步骤。若能重现，只修首次不一致的那层并加回归；超过本卡规模则附最小复现拆卡。

无法复现就保留设备、视角与渲染器条件，补现有排障入口，关闭推测性美术改动。不能仅凭有网格判可见，也不能凭截图重做模型。守住 RM-D182 与 3D 回放门禁。

**结果（#2426）。** 没有复现缺件；补了逐层定位的检查和排障步骤。

<a id="rm9-226"></a>
- RM9.226 · 连续楼层的直跑楼梯能否实际接上（N3、N5） → done (lab)

<a id="rm9-227"></a>
- RM9.227 · 320 px 下首次改动后读得出新尺寸（N8） → done (lab)

<a id="rm9-228"></a>
- RM9.228 · 入门页：每个入口先看短片，教程带章节 → done (lab)

<a id="rm9-229"></a>
- RM9.229 · 文档站首页先看图 → done (lab)

<a id="rm9-230"></a>
- RM9.230 · README 第一屏与图片拼图 → done (lab)

<a id="rm9-231"></a>
- RM9.231 · 社区包页前置社区包，导航与侧栏按访客的话分组 → done (lab)

<a id="rm9-232"></a>
- RM9.232 · 演练场：首次打开、创建面板与出错时先说人话 → done (lab)

<a id="rm9-233"></a>
- RM9.233 · README 动图：故事占满画面，去掉看不懂的编号 → done (lab)

<a id="rm9-234"></a>
- RM9.234 · `finish` 的 furnish 阶段在餐厅房间上不收敛（列车 #1771 Windows 分片的反例） → done (lab)

<a id="rm9-235"></a>
- RM9.235 · “看图识词”页：约十个词，一词一图一句 → done (lab)

<a id="rm9-236"></a>
- RM9.236 · 首页与 README 改版的评审余项 → done (lab)

<a id="rm9-237"></a>
- RM9.237 · 首页补全“收录与报道”一行，并把步骤段与画廊排紧 → done (lab)

<a id="rm9-238"></a>
- RM9.238 · 演练场首次打开时指向可拖数字的提示 → done (lab)

<a id="rm9-239"></a>
- RM9.239 · mcp 部署后冒烟在渲染版本变化时读到未固定副本 → done (lab)

<a id="rm9-240"></a>
### RM9.240 · 演练场两轮改动的评审余项，与墙语句的高亮 — `todo`（#2543、#2851 合了一部分；余 (7)、(11)） · 1.5 日 · opus · 依赖无

Playground 前端；第 (7) 项要动核心。#1777（[RM9.232](cards.md#rm9-232)）第二轮评审留下的：(1)–(3) 已由 #2025（`84f061db`，[RM9.354](cards.md#rm9-354)）收掉。(4) 画廊选图取景测试的最后一步太松。(5) 两条启动测试每次都被跳过。(6) 没有测试钉住重新取景与换图之间的接线。

(11) 手机宽度下的描边在火狐里读出 0 px（WebKit 没单独试），先查是画错还是读错，再让那条测试在各浏览器都跑。#1784（[RM9.64](cards.md#rm9-64)）留下的，下一轮再做：(7) 墙语句不标。先在核心给墙图形加 `data-span`（墙由 `walls from rooms` 一条语句生成多段，区间怎么给要先出方案；编译输出会变，走黄金文件与字节同一性的规矩），再让演练场标出。(8) `src/types.ts` 里 `data-span` 的注释写“字节偏移”，实际是 UTF-16 码元。(9) 带 `import` 的图点导入图形时，光标仍按库文件的偏移跳（旧行为）。(10) 首次打开后的第一次点击量到过一次 279 ms 才描边，原因未查明，之后是 27 ms 与 4 ms。(11) 390 px 版面、Firefox 与 WebKit 上的高亮没有核对。(12) `compilerPath` 现余 29 B（`npm run size:embed`：350,971 / 351,000）；下一个动到这条路径的改动先量体积，不抬上限（[RM-D373](rulings.md#rm-d373)）。

**余下。** (7)：墙语句不标，先出方案。(11)：火狐里描边读出 0 px。

<a id="rm9-241"></a>
- RM9.241 · 社区包每个一张真实成果图，出处只登记一次 → done (lab)

<a id="rm9-242"></a>
- RM9.242 · 各个包的 npm 页首图 → done (lab)

<a id="rm9-243"></a>
- RM9.243 · “功能图鉴”页：一个功能一格，一张图加一句话 → done (lab)

<a id="rm9-244"></a>
- RM9.244 · 三个仿真演示：在聊天里用、在编辑器里写、在命令行里跑 → done (lab)

<a id="rm9-245"></a>
- RM9.245 · 零图页逐页补首屏图 → done (lab)

<a id="rm9-246"></a>
- RM9.246 · 语言参考逐节“源码｜图”对照 → done (lab)

<a id="rm9-247"></a>
- RM9.247 · 目录与商店页的截图 → done (lab)

<a id="rm9-248"></a>
- RM9.248 · 守卫：每个公开页面的图片数 → done (lab)

<a id="rm9-249"></a>
- RM9.249 · 演练场端到端用例“worker 与页面逐字节一致”偶发失败 → done (lab)

<a id="rm9-250"></a>
- RM9.250 · 社区包成果图的评审余项 → done (lab)

<a id="rm9-251"></a>
- RM9.251 · vitest 3 下 `test/gate-select.test.ts` 的 “caps own + guards + nearest” 只有默认 5 s → done (lab)
<a id="rm9-261"></a>
- RM9.261 · 字体包 README 的对比图：同一张图，有字体与没字体 → done (lab)

<a id="rm9-262"></a>
- RM9.262 · 功能图鉴与包页首图的评审余项 → done (lab)

<a id="rm9-263"></a>
- RM9.263 · 页面配图的评审余项（RM9.245 第一批） → done (lab)

<a id="rm9-264"></a>
- RM9.264 · 仿真演示的评审余项（RM9.244） → done (lab)

<a id="rm9-265"></a>
- RM9.265 · 演练场换图的淡入在“减少动效”下不摘类 → done (lab)

<a id="rm9-266"></a>
- RM9.266 · 语言参考配图的评审余项（RM9.246） → done (lab)

<a id="rm9-267"></a>
### RM9.267 · 语言参考的实时图：不开脚本时的静态回退（先定做不做） — `dropped`（所有者 2026-12-19 同意不做：35 个实时代码块的图原始共 164.5 KB、gzip 约 42 KB，只帮到不开脚本的读者，不值得为它加机制） · 1 日 · opus · 依赖无

文档站。[RM9.246](cards.md#rm9-246) 的测量：`/reference` 的 34 个实时图在不开脚本时只显示代码；开脚本的读者几乎看不到挂载前的样子，所以回退只帮到不开脚本的读者（爬虫与代理）。估计代价是约 34 张懒加载的图，gzip 后合计 50–150 KB（估计，未实测）。先定值不值：给代理读的已有 Markdown 副本与 `llms.txt`。要做的话，图在构建时由同一段代码画出，挂载后被实时图替换，不得引入布局偏移，首屏请求数不增加。

<a id="rm9-268"></a>
- RM9.268 · 演示页：检查列表重渲染会收起已展开的 Details → done (lab)

<a id="rm9-269"></a>
- RM9.269 · 可视化一轮的剩余小项 → done (lab)

<a id="rm9-270"></a>
### RM9.270 · `garden-house` 的栅栏注释与图不符 — `todo` · 0.5 日 · sonnet · 无依赖

`examples/garden-house.arch` 里 `f_street` 上方的注释说栅栏停在小路与车道 “either side”，实际只有一段；`/examples.md` 会带出这份源码。图没有错，文档正文已改对（#1872）。

#1882 试过只改注释、长度不变：`test/clause-order-byte-identity.test.ts`、`test/repair-fix-corpus.test.ts`（两处）与 `test/finish-furnish.test.ts` 的摘要把源文也算进去，因此变红，改动已撤回。下次因别的原因改这个示例时一起改，随那次逐条说明钉值；不为一句注释单独重钉。

第二项（`docs-site/page-pictures.mjs` 判断“一间房同时是两者”只看最低一层）已由 #1882 做完，有测试。

<a id="rm9-271"></a>
### RM9.271 · `impact` 未命名家具配对的评审余项（RM9.56） — `done`（#2417） · 1 日 · opus · 依赖 RM9.56

核心。观察（#1813 评审）：(1) 一个循环拆成“单件 + 余下循环”时，未改动的重叠仍会报一条修好、一条新增：发现只记语句，不记是哪一件。`table` 在 (0,0)，`for i in 0..4 { furniture chair at (i*1000,0) … }` 的第一把拆成独立语句即可复现，`main` 旧版计为未变。可试的改法：按键配对之后，让剩下的旧发现匹配其语句各件所去的任一语句上的剩余新发现。(2) 删掉标签 A 的一件、把 B 移到它的位置时，按位置配成 A 与 B。(3) 没有测试的分支：新自动编号与旧手写 id 同名时的换键、位置与外观互不争议的一对、标签不同时不配最后一对、放置的组件实例。证明：每条先红后绿；`test/keep-byte-identity.test.ts` 的 K1 不动。不许：按自动编号猜配对。

<a id="rm9-272"></a>
### RM9.272 · DXF 房间面积环的余项（RM9.47） — `done`（#2355） · 0.5 日 · sonnet · 依赖 RM9.47

测试与导出。观察（#1817 评审）：(1) 标签含 `^J` 时，AutoCAD 可能按控制字符解码，破坏 XDATA 里的 JSON，未实测。(2) `test/headroom-drawing.test.ts` 较严的“叠加层不改已有实体”定律仍不带 `roomAreas` 运行。(3) `toDxf(scene, { roomAreas: true })` 收到复制的 Scene 或超出步数预算时不画也不说明。要做：(1) 用 ezdxf 与一个 CAD 读取器实测后再决定是否转义；(2) 加一遍带选项的运行；(3) 在类型注释或返回路径写明。不许：改默认 `toDxf(scene)` 的字节。

**[十二项对照](design/tsdraft.md)补充验收。** 用[四种传递](design/tsdraft.md#area-probe)分别记录真尺寸、房间环和面积图注。查 `src/scene-build.ts` 的弱映射和不可枚举的 `parts`，以及 `src/scene.ts` 的符号键。验证原件、关选项、复制、预算中止和合法空图。写清从原件导出或从源重编的方法。跨对象的接收报告归 RM9.369。

<a id="rm9-273"></a>
### RM9.273 · 净地面边界的余项（RM9.192） — `done`（#2359） · 0.5 日 · opus · 依赖 RM9.192

核心测试与文档。观察（#1818 评审）：(1) 整圆房间、短弧碎边没有测试；(2) 0.015 mm 内的点会合并，文档没写；(3) 取整后可能出现 `inconsistent` 的环，孔接触外环、预算用尽与 `inconsistent` 两条路径没有测试；(4) 同一条边被拆成几段，没有并成整边。要做：补测试与文档；(4) 先看 RM9.193 是否需要整边再决定。

<a id="rm9-274"></a>
### RM9.274 · 平面屋脊线的余项（#1734 第 1 点） — `done`（#2378，第 (3) 项随 RM9.201 的 #2384） · 0.5 日 · sonnet · 依赖无

叠加层与文档。观察（#1823 评审）：(1) `--overlay` 的帮助文字没提 `headroom` 也画屋脊；(2) DXF、PDF 没有“只有屋脊”与“headroom 加 woflv”的测试；(3) 屋脊线会穿过居中的房间名，同 RM9.201 一起处理。(4) `docs/analysis.md` 讲 `headroom` 叠加层的那句把屋脊写得像也有标签，断句改清楚。不许：改默认图。

**余下（#2378）。** (3) 归 [RM9.201](#rm9-201)（#2384）。

<a id="rm9-275"></a>
### RM9.275 · 夜间覆盖率分片的余项（RM-D308） — `done`（只读核实于 1.76.0（2026-12-25）） · 0.5 日 · sonnet · 依赖无

工作流。观察（#1831 评审）：(1) 少一片时仍发布偏低的总数，`coverage-summary` 工件里看不出缺片，`coverage-zero-report.mjs` 还会说某模块从未进入；(2) 注释把 istanbul 映射写成原始覆盖率，`reportOnFailure` 在合并时不起作用；(3) `.vitest-reports/` 未忽略；(4) 分片按未插桩的时长平衡，三片可能差很多。要做：把片数写进工件，不足三片时不出零覆盖报告；改注释；加忽略；读第一次运行的三个时长再决定是否调平衡。分片后的分支覆盖率另起基线，不与旧值比。

**第一次分片运行（2026-12-19，run 50441284990）：** 三片都合并，行 98.35%、分支 94.68%、函数 99.11%，以此为新基线。三片用时 25.5、30.4、34.1 分钟，都在 90 分钟的上限以内，暂不必调平衡。红在一个 5.08 s 的默认超时与一个同步 72 s 的用例（worker 超时）；#1844 给前者写了时限，给后者等五个长测试在开头调 `settleWorkerRpc()`；2026-12-19 的夜间 run 50451302880（bb16a0d0b）证实有效：三片与合并、深度模糊、Node 18／20／22、Windows、生产 E2E 全绿，只有密钥扫描把未合并分支里的两行三列摘要误报成密钥（#1852，测试已改成两列，随 #1853 合入）。第一次运行里 `fuzz-deep`（FC_SCALE=10）、Node 18／20／22、Windows 与跨引擎摘要都是绿的（RM9.176 要读的那次夜间）；生产 E2E 红，因为它在网站部署完成前读到旧页面，之后核对哈希一致。三片共 153 个文件各有用例在 2.5–5.2 s 之间，其中没写时限的再慢一点就会轮流超时；所有者已批只给 `test:coverage` 抬到 30 s（RM-D308 的延伸，#1844）。

<a id="rm9-276"></a>
### RM9.276 · 外部两张 PR 的评审余项：`slide both` 与 `roof_window`（RM9.144、RM9.146） — `done`（#2426） · 1 日 · opus · 依赖 #1783、#1787 合并

核心与文档。`slide both`：设计稿对字节恒等与到达距离（k ≤ 1，实为 1.05）写得过宽；明细标记避让只到 ±W；镜像证明的是形状，不是次序；3D 把一对当一块板归 [RM9.145](cards.md#rm9-145)。`roof_window`：同一行 `roof` 后接 `overhang` 或 `polygon` 的歧义；`roof` 在行尾会吃掉下一行的词；同行规则没写进文档；窗台高的浮点噪声被拒；放置文件里的屋顶报错文字误导；GBNF 没有对应规则；3D 台账缺一行；两处“as written”注释不准。每条先复现再改；改语法或 spec 字节先问所有者。

<a id="rm9-277"></a>
### RM9.277 · 改门宽示例宿主的余项（AF48） — `done`（#2229） · 0.5 日 · sonnet · 依赖无

`tools/editor-host`。观察（#1830 评审）：(1) 进程测试在本机有 `dist/` 且钩子失效时仍会通过，应断言实际加载的是 `src/index.ts`；(2) 它不证明包的 `exports` 能解析，注释别这样说；(3) README 说 `impact()` 对门自己的 `head` 没有行，实际并入 `resized`；(4) 组件里的门或没写 id 的门一律拒绝，README 没写；(5) 只有一个 `level` 的方案的措辞、伪造候选的 `stale`、BOM 与文末换行没有测试。

<a id="rm9-278"></a>
### RM9.278 · 部署后冒烟与夜间门选择的零星余项 — `done`（#2415） · 0.5 日 · sonnet · 依赖无

**本轮边界**　已核对 RM0.8、RM9.164、RM9.239。保留现有 302、耗尽与错误缓存头测试。只补未覆盖的拒绝与版本对照，不再为旧的竞态开第二套重试。

工具与测试。观察：(1) #1809 合并后，未固定副本读到不同正文时不重试，固定副本不与已部署版本比对，非 302 的重定向没有测试；(2) #1808 后 `test/check-drift.test.ts` 与 `test/gate-select.test.ts` 仍有只靠 5 s 默认的用例，先在 `main` 上重数。

<a id="rm9-279"></a>
### RM9.279 · DXF 从哪里来：能力表与 MCP 页的说法补全（RM9.221） — `done`（#2362） · 0.25 日 · sonnet · 依赖无

生成器与文档站。观察（#1833 评审）：`packages/mcp/capabilities.md` 的导出表仍写 DXF、PDF 只来自 CLI，`docs-site/mcp.md` 也只提 CLI；库的 `toDxf()` 与演练场的下载菜单也能出 DXF。要做：改 `gen-capabilities.ts` 的源文字（说清是“不由 `compile` 工具给出，来自 CLI、库或演练场”）并重生成，`docs-site/mcp.md` 同步；PDF 先核实演练场是否提供再写。`packages/mcp/test/lockstep.test.ts` 的断言照事实改，不放宽。

<a id="rm9-280"></a>
### RM9.280 · 3D 坡屋面的评审余项（RM9.77 单层部分，已交付） — `done`（#2424） · 1 日 · opus · 依赖无

3D 包。观察（两轮评审）：(1) 高低不同的两个屋顶重叠时，墙跟先写的那个；把两行 `roof` 对调，墙就变，高的在前时墙会穿过低的屋面而台账没有记录：加一行台账，或写明归 [RM9.78](cards.md#rm9-78)。(2) 小于 1 cm² 的墙片找不到屋面，保持层高，可能从低屋面里冒出一条窄片；`nearest` 这时返回 `undefined`，类型却说总有面。(3) `areaUnder` 对多边轮廓按每条边整线切割，约 n²/2 个片，估计 2000 点的锯齿轮廓旁有一个坡屋面就会很慢，未实测：先量再定上限。(4) 宽洞口处 `grown()` 仍不到窗套外面。(5) 盖住房子 40% 的坡屋面，显示屋顶时有整块平屋面穿过它。(6) 设计稿要求的小屋固定哈希没有加。

<a id="rm9-281"></a>
### RM9.281 · 洞顶与坡面检查的评审余项（RM9.76） — `done`（#2179，余项 [RM9.450](#rm9-450)） · 1 日 · opus · 依赖 RM9.76

核心 lint。观察（#1838 两轮评审）：(1) 两个单坡在同一条线上相接，线上的隔墙里开门，两侧屋面都太低时记为 `roof-junction`，而两侧其实都已声明，应当报警。(2) 房间有凸窗伸出 `roof polygon` 轮廓时，主墙上真正超高的窗被记为无法判断；`overhang` 写法会报。(3) 落在墙厚之内的天沟不读（45 度、200 mm 墙时最多差 100 mm）。(4) `flat` 建议没有对照上方屋面，衬面坡度比屋面陡时照做会报 `E_ROOF_CEILING`。(5) 手写的 `opening_1` 这类 id 被当成自动编号。(6) 没画房间时，从屋面块自己的墙开进连廊的门仍会报警（已用测试钉住），应否记为 `roof-junction` 待定。证明：每条一个先红后绿的样例；语料 0 变动。

<a id="rm9-282"></a>
### RM9.282 · 屋面窗的 3D 洞、框和玻璃（#1608 第 1 部分的余下） — `done`（#2111，余项 [RM9.440](#rm9-440)） · 1 日 · opus · 依赖无

只在 `packages/archlang-3d`。观察：`roof_window` 的平面画法、`describe()` 与报错已由 #1787 交付，3D 里屋面仍是整块。要做：按 [roof-window.md](design/roof-window.md) 的 3D 一节在坡面上开洞、装框和玻璃，随屋面一起隐藏与显示。证明：洞的四角落在声明的坡面上，没有屋面窗的模型逐字节不变，关键帧不动。#1608 交付后关；动手前看一眼 #1608 和开放 PR，报告人没有提 PR 就由我们做（[RM-D393](rulings.md#rm-d393)）。

<a id="rm9-283"></a>
- RM9.283 · 预览诊断清单的评审余项（RM9.215） → done (lab)

<a id="rm9-284"></a>
- RM9.284 · 净高与 WoFlV 的按需计算移出演示页的编译器块（RM9.199 设计稿的备选卡） → done (lab)

<a id="rm9-285"></a>
### RM9.285 · `describe()` 移出嵌入页的首载路径（#1788，gerontec） — `done`（#2078，余项 [RM9.434](#rm9-434)） · 1 日 · opus · 依赖 RM9.284

观察（已复核）：`embed.html` 只用 `compile`、`THEMES` 与 `makeVirtualWorld`，却因 `playground/src/compiler.ts` 一扇门而载入 `describe()` 和只有它用的分析。用 esbuild 打包 `src/compile-path.ts` 的导出，去掉 `describe`、`describeLevel` 后 gzip 少 22,752 B（main 7111e6979，报告人当时量得 22,670 B）；其中净高与 WoFlV 两个读取器由 RM9.284 先移走，余下约 18 KB。**主页省不了：** 每次首次渲染，编译 worker 都调 `describe()`（`playground/src/compile-worker.ts:225`），页面调 `describeLevel()`（`main.ts:822`），所以这些字节仍要计入 `compilerPathBudget` 与 `firstUsePathBudget`。

要做：把门分成两扇，`compiler.ts` 留编译，另一扇给 `describe`、`describeLevel`，各有构建入口与块；改 `core-files.mjs`、`vite.config.js` 的分组和 `test/core-files.test.ts`。量体积的脚本与门禁须把新块算进主页的两条路径，不能因为换了块名就漏算。`compile` 自己也用的 `analyze` 模块不动。公开包的导出不变。

证明：`npm run size:embed` 三条路径前后实测；嵌入路径的导入图到不了 `describe.ts`，放回去测试就红；主页首次渲染前的请求数与总字节不明显增加，有实测；嵌入页与主页的 e2e 绿。落地后由协调者按 RM-D83 往下重取 `embedPathBudget`。2026-12-19 已在 #1788 告知 RM9.284 合入（#1850），报告人答复由我们来做，可以派执行者。

<a id="rm9-286"></a>
- RM9.286 · 净高读取器的评审余项（RM9.284、RM9.199 的 #1853） → done (lab)

<a id="rm9-287"></a>
- RM9.287 · 插件替换内置元素时 `lint`、`impact`、`compile` 会抛异常 → done (lab)

<a id="rm9-288"></a>
### RM9.288 · 3D：楼梯栏杆伸进上层楼板 — `done`（#2349） · 0.5 日 · opus · 依赖 RM9.206

观察（RM9.206 时从网格量出，改动前后相同）：15 处栏杆与上层楼板的实体重叠，每处 300–1285 cm³：garden-house、hillside-villa、townhouse（两处）、turning-stair、two-storey，以及 showcase 的 ferry-terminal（两处）、library-pavilion、riverside-house、row-houses（五处）。要做：先逐处看是顶端扶手、立柱还是栏板越界，再决定止于楼板底还是楼板洞边。顺带：拆除墙的虚影、部分在楼板下的柱仍按全高画，目前没有示例。证明：重叠归零，其余 3D 摘要不动。

<a id="rm9-289"></a>
### RM9.289 · Codex 批次的评审余项（列车 #1851、#1854） — `done`（#2541） · 0.5 日 · sonnet · 依赖无

一、RM9.47：DXF 严格读回只看带房间面积环的输出，默认单参数输出不再经过它；读回要两种都看。`wrong-bulge` 反例取第一个带弧的示例，新示例可能让它失效，应指定示例。二、RM9.217：`test/tools-remodel.test.ts` 两个用例在 Windows 上共 105 s（各限 120 s），先分别量再决定是否收窄。三、RM9.56：同一组件的两次裸调用共用一条语句，配对会跨调用（main 早就如此）。四、RM9.36：草地比下层较低屋顶高出一整层时仍算可踩；落脚面计步没有预算测试；坡地楼层可能误报。

**处理（云 R）：** 一、`check:dxf` 的严格读回现在也读默认单参数输出（每个示例页多一份 `(default)`，示例、用例与展示页都两种都读，并为默认输出单设一个反例；本地 ezdxf 1.4.5 全过）；`wrong-bulge` 等三个房间环反例固定取 `aquarium.arch`，它没有圆弧边时直接报错。二、已量：`main` 两次推送（7c788a5、40b7763）的 Windows 分片里，两个用例各约 28 s 与 55 s（限 120 s），不收窄。三、只记为限制，不改 `impact.ts`：`docs/analysis.md` 与 `src/impact.ts` 文件头写明不带 `place` 的两次调用共用语句、配对跨调用，并给出实测例（删 `wing(0)`、`w` 移 200 mm，报成第一张床移 5,200 mm、第二张删除）；要按实例区分需给裸调用实例身份，另开卡由协调者定。四、未做：落在楼梯 lint 规则（`src/lint/rules/stairs.ts`、`src/lint/stair-facts.ts`，本地车道）。

<a id="rm9-290"></a>
### RM9.290 · 阁楼门窗洞顶与下层屋面比较（RM9.199 的第 2 张 PR 不做的一项） — `done`（#2360） · 1 日 · opus · 依赖 RM9.199

观察：`W_OPENING_ABOVE_LINING` 与 `W_OPENING_ABOVE_ROOF`（RM9.76）只看门窗自己楼层的屋面。阁楼窗洞顶 1400、下层屋面在窗侧只高出地面约 564 mm，没有提示，覆盖报告仍写 `openings: ran`。只把延续屋面的记录交给规则不够：规则按编号在门窗自己的楼层找屋面所依的墙，提示文字也读下层衬面的高度。要做：规则认得延续屋面；`unlined` 时只报屋面一条，有衬面时只报衬面一条；没比较的要在覆盖报告里说明。证明：上例报、降到线下不报；自有屋面的楼层不变；新的跳过原因同时进 `test/tools-editor-host-changes.test.ts` 的名单。

<a id="rm9-291"></a>
### RM9.291 · 3D：部分在楼板下的墙的评审余项（RM9.206） — `done`（#2344） · 1 日 · opus · 依赖 RM9.206

一、楼板只压墙 1 mm 也算“在楼板下”，高窗会因此被省去或压低洞顶：楼板下的窄条也要有下限，与墙的做法一致。二、`slab.ts` 的细条上限固定 2 mm，不读 `--curve-tol`：容差 10 mm 时弧墙旁仍可留全高细条，应传入 `scene.params.curveTolMm`。三、屋面下的门套腿按 110 mm 的范围取最低点，上坡一侧也被截短，应按实际 70 mm 宽、两侧分开取；补测试与 CHANGELOG。四、`openings.ts` 把窗台两端被截一律记成“上层楼板”，屋面造成的要写屋面。五、墙只有一面碰到楼板时两面的门套都被压低，应分面；窗台板主段没有与楼板比较。六、两条 2 µm 断言的上限比按比例放大的值宽（`storey-joint.test.ts`，应为 12e6 与 8e6），收回；该测试在 1–2 µm 时可能只靠细条规则通过。七、`sharedVolumes` 在斜顶下每对三角形只取一点，角上的重叠可能漏。八、`openings.ts` 文件头仍写门套腿“从不截短”。

<a id="rm9-292"></a>
### RM9.292 · `/check` 范围说明的评审余项（AF50） — `done`（#2229） · 0.5 日 · sonnet · 依赖 AF50

一、补一个备注超行数的方案：`/check` 干净，MCP `validate` 报 `E_DRAWING_LIMIT`；现在只核对契约里有这个词。二、文字让人用 `validate` 查设计要求，但缺邻接、缺可达只是提示，不算失败：要写明还得读 `intent.violations`。三、建议级（advisory）的 `keep` 也不被 `validate` 报出，文字只提了软性的，且没有测试。四、契约生成器读不懂包在模板串、加号或条件里的响应头常量时仍不出声。五、`keep-short.ts` 的注释把 `W_ROOM_OVERLAP` 叫作错误，它是警告，只在严格模式下按错误算。

<a id="rm9-293"></a>
- RM9.293 · 房间越过屋顶线的评审余项（RM9.199） → done (lab)

<a id="rm9-294"></a>
- RM9.294 · 家具前方净空的评审余项（RM9.193） → done (lab)

<a id="rm9-295"></a>
### RM9.295 · 剖面几何的评审余项（DS13 第 1 张 PR） — `done`（#2426） · 0.5 日 · opus · 依赖 DS13

原来的六条已随 #1879 做完：坡屋面下的墙、柱、门窗都只画到檐口，图上写明；三份坡屋面夹具进了剖面测试；断点移动的界写进了注释；射线检验断言跳过数为零。余下一条：射线核对器（`section-oracle.ts`）只认每层一片坡屋面，每层两片的方案只有手算测试，没有射线检验。

<a id="rm9-296"></a>
- RM9.296 · 屋面封住外墙环的评审余项（RM9.199） → done (lab)

<a id="rm9-297"></a>
### RM9.297 · 剖面与立面出图的评审余项（DS13 第 2 张 PR） — `done`（#2346） · 1 日 · opus · 依赖 DS13 第 2 张 PR

一、室外地面低于首层时，屋外的柱、围栏和室外铺面悬在地坪线上方，没有说明（`veranda` 加 `site { ground -150 }`）：现在只看楼板。二、`A|B:open` 的通道没有门套，也就没有节点；只被视图截短时不计入“截短的洞口”。三、`aquarium` 南立面右端屋檐下多一条细线：弧墙与屋面把同一段弧分成了不同的小面，相差约 2 mm；放宽齐平容差会牵动 `hillside-villa` 与 `s5-door-on-arc`，要另想办法。四、立面与剖面没有 `--scale` 选项，比例自动选：有人要了再加。五、坡屋面下只少了门套顶边、洞口本身完整的门，仍被计入“截短的洞口”。

<a id="rm9-298"></a>
- RM9.298 · 通往阁楼的楼梯与下层屋面比较（#1878，SunboX） → done (lab)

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
- RM9.300 · 屋面报告人实测后的小项（#1733、#1734，SunboX） → done (lab)

<a id="rm9-301"></a>
### RM9.301 · T0 放样工具的评审余项（RM8.11） — `parked`（RM-D370） · 0.5 日 · opus · 依赖 RM8.11

只在 `packages/archlang-3d/src/mesh/t0*.ts` 与它的测试。重开时先复测第一项。一、放样环的毫米偏移（`dx`、`dz`）在占地裁剪之后才加，小尺寸家具上会伸出占地，`buildMesh` 就抛异常：改成按比例给，或给每个用到偏移的家族加一遍小尺寸扫描（450×500、600×600）。二、场景里的顶高没有下限。三、单件的 `initial` 三角形数只作记录，没有断言与实测相等。四、退化的放样表（少于两行、高度不增）整件消失，不出诊断。五、`flipZ`、`longFrame.part` 不镜像新加的放样字段。六、公开的 `Part` 用到未导出的 `LoftRing`。

评审时核过（#1886）：61 份能出网格的示例与 468 个“家族×尺寸”的网格摘要，在合并基点与 PR 头上逐个相同；18 个单件的三角形数与所钉读数一致。

第一项的抛错在 `8c3fb8d95` 上复现不出，见 [RM-D370](rulings.md#rm-d370)；本卡随之暂缓，不是不做。重开时先用该处的扫法复测。

<a id="rm9-302"></a>
- RM9.302 · 楼梯与下层屋面比较的评审余项（RM9.298） → done (lab)

<a id="rm9-303"></a>
- RM9.303 · 本轮列车与测试的余项 → done (lab)

<a id="rm9-304"></a>
- RM9.304 · 楼梯进剖面的评审余项（DS15，#1907） → done (lab)

<a id="rm9-305"></a>
### RM9.305 · 阁楼页屋脊的评审余项（RM9.300，#1908） — `done`（#2626，余下第四条已改好） · 0.5–1 日 · opus · 依赖 RM9.300

第四条里的夹具已按 2570 写。

一、屋脊线穿过文字：`A-ROOF` 的线对文字没有任何避让，屋面本层自 #1823 起就如此；对称的双坡阁楼里房间名正落在屋脊线上，看起来像删除线，楼梯的走向箭头也会被压住。在两种页上都绕开已占的文字框（`taken` 已经收集），并考虑阁楼页的屋脊止于墙内皮而不是墙中线。二、阁楼房间的一条边正好在屋脊线上、且只有较小一侧的房间读在屋面下时，屋脊不画（已复现：`at (0,1552) size 9000x1948`）。三、`describe --facts stairs` 的说明有两处还没提 `under_roof`：`src/manifest.ts` 约 338 行那一句（进 `llms-full*.txt`：动之前核对会不会带动 `plugins/`、`skills/`）和 `docs/analysis.md` 约 2176 行。四、`test/tables/roof-storeys-plans.ts` 的 `SECTION_ATTIC` 仍按 `D` 2550 写，设计稿已改成 2570；改它会动已钉的摘要，要所有者同意。五、翼部的屋面被带到一个没有房间的楼层时那里不画屋脊；翼部屋脊伸进主屋面的那一段等 RM9.78。

<a id="rm9-306"></a>
- RM9.306 · `roof` 与 `roof_window` 的 `status`（gerontec 的 #1906） → done (lab)

<a id="rm9-307"></a>
- RM9.307 · 屋面的读取者认 `status`（RM9.306 的余项） → done (lab)

<a id="rm9-308"></a>
### RM9.308 · 比较两份图时覆盖屋面与屋面窗（#1909，RM-D334） — `done`（#2093，余项 [RM9.436](#rm9-436)） · 1.5–2 日 · opus · 依赖 RM9.306

**已改。** 每一层的屋面与屋面窗都比，见 [RM-D398](rulings.md#rm-d398) 第五项；下文“只比最低一层”对它们不再适用。

**观察。** `diffPlans` 与 `impact --against` 比较房间、门窗、墙和家具，不读屋面。报告人的改建里，旧脊檩正在新屋面下 24 mm，手写的状态把它标成新建，比较两份图才发现。他的两份图里屋面都没写 `id`，各三片，书写顺序相同；保留的两片改了外轮廓（一片北边从 y = −1340 移到 0，另一片南边从 −140 移到 0），第三片没动。

**要做。** `PlanDiff` 追加 `roofs`，比较外轮廓、坡向、坡度、檐口与屋脊高度；屋面窗比较宿主、位置与尺寸。只追加字段，已有字段不改（冻结的公开形状）。按几何配对，自动编号变了不算构件变了；一条外边移动一米多的屋面仍应配成一对、报轮廓变化，所以轮廓不能只按比较容差要求相等，配对规则先写明再写代码。容差只用来判断配上的一对有没有变。配不出唯一一对时如实报增删，不硬配。`impact` 用同一套词报告。只比最低一层的限制照旧写明，跨层归 RM2.3；屋面多在顶层，开工先用报告人那样的多层方案核对这条限制会不会让屋面根本比不到，比不到就停下，把依赖改成 RM2.3 再排。不加语法，不动 spec。

**证明。** `diff(a,a)` 为空，两个方向互为反向；坡度、檐高、轮廓、平移、增删各一例；上面报告人的三片屋面配成三对，报两处轮廓变化；在前面插入一片屋面不误报其余屋面；没有屋面的方案输出只多一个空列表或不多，按现有追加字段的惯例定。

**不许。** 报告构件级的结论（椽、檩、利用率归社区包，RM-D245）；输出建议。

<a id="rm9-309"></a>
### RM9.309 · 设计稿：由现状图推导 `status`（#1909，RM-D334） — `done`（#2100；第一步已合：#2114） · 设计 1 日 · opus · 依赖 RM9.308

**本轮边界**　按 RM-D334 只出设计稿。加入基线方案，宿主从配对证据推导状态、保存容差和反例，原稿只保留显式声明。必须给出此法失效的最小例子，才把核心方案交审。

只写设计稿，不写代码，写完交所有者定。要答的问题：推导结果放在哪里，是比较报告的一栏，还是进 `compile`、`describe()` 与 Plan JSON 并标明 `declared`／`derived`；`compile()` 纯函数下第二份源怎么传入；只在现状图里的构件怎样画进新图，它的编号与尺寸链归谁；移动在容差内的构件算“现状，已调整”还是只报位移，容差取多少（报告人的例子是 24 mm，现有边界容差是 10 mm，他的 `archlang-roof` 配构件时高度方向默认放 50 mm，平面两个方向是 60 与 40 mm）；手写 `status` 与比较结果矛盾时的警告，怎样避免对故意的声明反复报；多楼层；spec 字节。每种做法给出代价，并列一个“不做推导、由下游读 RM9.308 的结果”的选项。已知事实（报告人在 #1909 的答复）：新建图是从现状图的副本改出来的，两边各由三个同名文件组成，现状图里手写的 `id` 在新建图里全部保留、没有挪用，新增的只有两根柱；屋面没有 `id`；`walls from rooms` 推出的墙只有由房间对得来的内部名，房间改名它们就跟着变。所以有 `id` 的构件可先按 `id` 配，屋面与推出的墙只能按几何。稿成后在 #1909 贴链接。

<a id="rm9-310"></a>
- RM9.310 · 跨层屋面进 3D 预览的评审余项（RM9.77，#1914） → done (lab)

<a id="rm9-311"></a>
### RM9.311 · 插件形状诊断的评审余项（RM9.287，#1921） — `done`（#2232） · 1 日 · opus · 依赖 RM9.287

云端线程自评所列，未在 #1921 里做：被拒绝的房间若被别的语句点名，报成 unknown；冻结的插件元素仍被核心写上逐元素字段（主干原本如此）；`column`、`dim`、`route`、`roof_window` 四种没有校验；数组与宿主的校验只下一层；`E_PLUGIN_SHAPE` 每个实例各报一次；实例内被拒绝的编号，祖先的 `keep` 看不到；一堵插件墙被拒绝之后，第二个读了墙的畸形插件元素被丢掉而没有自己的报告；`test/plugins.test.ts` 的圆形家具现在带全了形状，要换到一个不校验的种类才保得住它原来要证的性质。

<a id="rm9-312"></a>
- RM9.312 · 烟囱穿屋面：屋面开洞与占地不计面积（RM9.78 §8，RM-D345，#1731） → done (lab)

<a id="rm9-313"></a>
- RM9.313 · 四坡屋面：`roof overhang` 接受 `edges`（RM9.78 §4，RM-D341） → done (lab)

<a id="rm9-314"></a>
### RM9.314 · 主屋与翼部的谷线（RM9.78 §5，RM-D343，#1731、#1734） — `done`（核心 #2079，3D 与屋顶图 #2115；余项 [RM9.435](#rm9-435)、[RM9.439](#rm9-439)） · 3–4 日 · opus · 依赖 RM9.313 的非矩形衬面块、RM9.208、DS23 第二张 PR；第二个 PR（3D 与屋顶图）另依赖 RM9.145、RM9.378 先合

设计稿 §5。核心对两片已声明的坡面求交：翼部的坡面延到谷线，主屋面去掉两条谷线之间的那块，建筑内翼部条带里的顶面取两片衬面中高的一片。3D、屋顶平面图、净高读同一个结果；核心加增量导出 `valleys`（ADR 0031）。今天量到的（设计稿 §3）：#1731 的方案里翼部侧墙在交接处被切到主屋面，两侧各留 1.28–1.74 m 高的口子，翼部与主屋之间的门头被压到 1100 mm；#1734 的方案里门厅 4.721 m² 被按主屋面读成 1–2 m。独立核对：#1731 方案的谷脚在主屋北墙以南 1581.5 mm，翼部屋脊止于主屋脊以北 574.65 mm（手算）。带翼部的现有方案的净高、检查、3D、屋顶平面图钉值会变，只限这些方案，逐条写旧值与原因（RM-D343）；不带翼部的逐字节不变。不求交的：两个墙环相同或重叠的屋面（RM9.208 的矛盾）、带上一层的谷线、三面相交。做完后问所有者：带翼部的屋顶平面图能否对外（RM-D335 第 3 项）。

**[报告人复测](https://github.com/ChanMeng666/archlang/issues/1731#issuecomment-7902695047)。** 另取 #1731 中翼屋坡度 22° 的例子，勿与 #1734 的 20° 混用。核对报告人的手算值，翼脊由 y 4550 延到约 7039 mm，两处谷脚约在 y 5404 mm。沿接缝取截面验证不透空，原烟囱、山墙和无翼对照不退步。楼板和饰层穿出另见 [RM9.380](#rm9-380)。

<a id="rm9-315"></a>
### RM9.315 · 屋面窗与检修口的洞壁画进剖面（RM9.78 §7） — `done`（#2387） · 0.5–1 日 · opus · 依赖 RM9.282、剖面画坡屋面（先看 [RM9.383](#rm9-383) 的设计结论，实际截线可用才开工）

设计稿 §7。洞壁垂直于屋面，归下面的房间；净高照旧把衬面当作连续的。不加写法。只在剖面里画。

<a id="rm9-316"></a>
- RM9.316 · 起居与卧室家具细部的评审余项（RM8.12，#1916） → done (lab)

<a id="rm9-317"></a>
- RM9.317 · 屋顶平面图几何的评审余项（DS23 第一张，#1929） → done (lab)

<a id="rm9-318"></a>
### RM9.318 · 重画符号的评审余项（RM9.299，#1917 坐浴盆） — `parked`（RM-D370） · 0.5 日 · opus · 依赖 RM9.299

一、`drawBidet` 的头注释说“坐浴盆在坐便器的座圈开口处是一条喷水线”，其实两者同一位置都有内圈椭圆，喷水线对应的是坐便器的铰链短线；“内缩 3.5%”要写明是短边的 3.5%。二、结构测试的题目说喷水线“通到排水口”，断言的却是排水口在喷水线末端之外：改题目。三、已随 #1918 改完。四、五张表（`opening-head`、`roof-status`、`roof-window`、`slide-both`、`stair-under-roof`）的逐行理由已随 #1918 补上，表头仍说每一行都量自旧提交：补一句重取说明。五、给“平背”钉一条测试（机身上沿至少一半宽是直线），免得以后画回坐便器那样的椭圆；结构测试现在只在 400×700 上跑，改成扫几种占地。六、`playground/public/community/furnished-flat-mep.webp` 是对照图的 720 像素缩略图，没有随符号重出。七、给 `tools/compose-mep-example.mjs` 加一个只重出 ArchLang 那一格的用法，免得每次手写拼接脚本。

<a id="rm9-319"></a>
### RM9.319 · 自行车符号的评审余项（RM9.299，#1918） — `parked`（RM-D370） · 0.5–1 日 · opus · 依赖 RM9.299

只在 `src/elements/glyphs-outdoor.ts` 与它的测试；动到的摘要逐行写理由和旧值。一、车把的内缘是外弧整体后移一个厚度，垂直于边量，两端只剩约 0.78 个厚度，端头方切、转角约 51°：内缘改成同心弧（半径减一个厚度），端头收圆。二、脚踏没有与曲柄分开，脚踏内缘正落在曲柄端点（±0.2S）；[评审稿](design/symbol-review.md)第 24 项要求分开。三、评审稿第 24 项的成对后叉这次没画：1:100 下 600 mm 宽的车只有 6 mm，两根并成一条线并在后轴处出尖。定一下是保留单根上管并改评审稿，还是换一种画得清的画法。四、鞍座后缘的圆弧没有测试：把 `sign` 翻过来后缘变凹，现有断言仍过。五、结构测试注释里的“厚度均匀”只在沿走向量时成立，随第一项改；600×600 的用例与长条走同一分支，换成看得出长宽比的断言或删掉。

<a id="rm9-320"></a>
- RM9.320 · 厨卫家具细部的评审余项（RM8.13，#1936） → done (lab)

<a id="rm9-321"></a>
### RM9.321 · 烟囱穿屋面的评审余项（RM9.312，#1947、#1949） — `done`（#2402） · 1–1.5 日 · opus · 依赖 RM9.312

一、先定：贴着山墙的烟囱要不要让屋面开洞。今天共用的那一边归房子的墙，烟囱没有内圈，屋面照旧连着，只记 `wall-through-roof`；例：山墙上的 (7400,1200)–(7900,1800)。贴山墙是常见做法。二、三个烟道并排时，第三个没有说明为什么没开洞；两个烟道夹着一个房间时误报 `roof-chimney-closed`，`build.ts` 的面积判断还会取到内圈（700×600 的双烟道）。三、`slab.ts` 的相交次数上限没有测试，删掉也不红。四、写在一层、穿过洞口再穿出二层自己屋面的烟道不开洞。五、带盖的烟囱（`roof … wall ch`）把内部算进面积又不说明（报 56.50/46.80，应为 56.31/46.61）；两个重合的矮墙环互相遮住。六、“烟囱”在核心和 3D 预览里条件不同：核心不要求写明高度、也认 `exterior`，3D 预览只给写了高度且高出屋面的开洞。在 `docs/analysis.md` 用一句话说清。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 第 1 条：贴着山墙的烟囱也开洞，按烟囱的外轮廓切屋面，与外墙共用的那一边不例外；`wall-through-roof` 只留给真正没开成洞的情形。

<a id="rm9-322"></a>
### RM9.322 · 四坡屋面的评审余项（RM9.313，#1957、#1960） — `done`（#2417） · 1–1.5 日 · opus · 依赖 RM9.313

一、`roof overhang … edges` 的一条直边上先写 `wall` 再写 `verge` 时，核心把它们并成一条（`roof-edges.ts`），3D 取正中间那个词用于全长：墙环 (0,0)(2000,0)(6000,0)(6000,2000)(0,2000)、`edges wall verge verge eave verge` 的后边 7000 mm 全读成 `verge`，靠房子的 2500 mm 上多出一块封檐板。在词变的地方断开。二、四坡屋面不带到上一层（台账说 `roof-not-carried`）；墙在直线中间多一点时，用 `edges` 写的单坡也不带上去（`carried-roof.ts` 只认四个点）。3D 文档没说四坡屋面上的阁楼没有带上来的屋面。三、斜墙上算出的坐标（10000/3 的小数）仍可能被当成天沟拒绝，今天只写明规则。四、支承环的内缩没记进计步器（`roof.ts`，线性，量小）。五、缺测试：一个四坡屋面下两个房间；烟囱压在折角边上；四个坡面各一个屋面窗；直线中间的点落在 `verge`、`high` 边上；带点与不带点的屋顶平面图相等。

<a id="rm9-323"></a>
### RM9.323 · 3D 明暗与家具的评审余项（RM8.14 #1943，RM9.316 #1958） — `parked`（RM-D370） · 1 日 · opus · 依赖 RM9.316、RM9.320

只在 `packages/archlang-3d`；关键帧照 CI 打印的哈希重钉。一、深色主题下木地板偏蓝灰、瓷砖偏暖灰，冷暖与以前相反（对比度合格，属于观感）。二、瓷砖与普通地面的对比只有 1.085，既没有测试，也没有写成有名字的例外。三、两片三角形的顶盖不参加平整处理（`materials.ts`）：凉亭 144 mm 的顶（坡度 16°）四角法线仍约斜 15°，左右不对称（评审手算，未核实）；“三片以上才算平顶”这条规则没有直接测试。四、进深小于 140 mm 的书桌，显示器支柱悬出底座 3–6 mm；进深 200 时键盘只剩 13 mm 一条：给一个最小可用进深。五、懒人沙发顶上可能有一小块平面，重画时看图。六、其他光照模式不在对比度规则之内；弧墙在门窗洞边有台阶。

<a id="rm9-324"></a>
### RM9.324 · 矛盾屋面警告的评审余项（RM9.208） — `done`（#2091，随 #2121 合；余项 [RM9.435](#rm9-435)） · 0.5 日 · sonnet · 依赖 RM9.208

一、两道重合的墙上各写一个挑出不同的屋面，认不出是同一圈。二、同一圈墙上 20 个屋面报 190 条：改成每个后写的屋面报一条，写明第一个矛盾和总数。三、`existing` 与 `new` 并存不报是有意的；施工后两个都在，文档里说明要把旧的标成 `demolish`。

<a id="rm9-325"></a>
- RM9.325 · 卧室与厨房符号的评审余项（RM9.299，#1934、#1950） → done (lab)

<a id="rm9-326"></a>
### RM9.326 · 阁楼平屋面与烟囱交接的评审余项（#1731，#1964） — `done`（#2402） · 1 日 · opus · 依赖 #1964

只在 `packages/archlang-3d`。一、一层里有一处屋面切割失败时，这层所有交接都退回旧样，台账只点一道墙：墙 `s` 画成半径 100000 的弧时，烟囱只剩 168,101 mm²（应为 187,200）。只退回失败的那一处，并补“释放失败”的测试（`roof-joints.ts`）。二、交接处还立着一部分、又有第三道墙时，警告把第三道墙的面积也算进去（报 43,200，至多 24,000 mm²；评审手算，未核实）。三、被切的墙剩下不足 1 cm² 的碎块按整层高立着（半径 1000000 时 179.2 mm²）。四、宽度下限只认单独的直条：连在主板上的 0.5 mm L 形窄边和 0.5 mm 的环会留下（评审手算）。五、`followsRoof` 没有写坏值的 schema 测试。六、默认平屋面放在本层最高的声明高度上，有烟囱时就浮在翼部墙顶之上 600 mm：定它该放多高。七、写了 `height` 的隔墙挨着跟随屋面的山墙时，轮廓会长进交接处，屋顶平面图的墙顶与计数随之变，没有测试钉住（列车 #1969 的通读）。八、`roofJoints` 在图纸的步数上限之前跑，它的工作量没有计入任何预算。九、3D 包文档三处不准：CHANGELOG 里 RM9.77 那条仍写“不到一半的墙”，DS23 那条写“每片一个箭头”，README 写“在方案的右花括号之前”。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 第 6 条：默认平屋面放在本层最高的、不属于烟囱的墙顶上；没写高度时照旧。先列出会变的 3D 图。

<a id="rm9-327"></a>
### RM9.327 · 屋顶平面图几何的第二批余项（RM9.317，#1965） — `done`（#2377） · 0.5 日 · opus · 依赖 #1965

只在 `packages/archlang-3d/src/roofplan/` 与它的测试。一、斜的共用檐口，端点取整后略微离线时不再切段，整条边由一个中点决定：较平屋面的箭头移到较陡屋面上方，而不是空着的一端；例：檐口 (0,0)–(12000,5000) 与 (3100,1291.667)–(9100,3791.667)（评审手算，未核实）。二、三道写了 `height` 的外墙围成 U 形、没有屋面时，被当成有屋面，不出“没有写屋面”的说明；主干上原本也如此。三、三处测试没有写明时限（`roof-plan-drawing.test.ts` 两处、`roof-plan.test.ts` 一处）：在 CI 上量过再定。四、设计稿 [§5](../drawing-set/design/roof-plan.md) 补一句：“同一平面”指在整个共有部分上相差不超过 1 µm。

<a id="rm9-328"></a>
### RM9.328 · 房间越过屋顶线的第二批余项（RM9.293，#1967） — `done`（#2091，随 #2121 合；余项 [RM9.435](#rm9-435)） · 0.5 日 · opus · 依赖 #1967

一、老虎窗对面那一侧的修复，可能把已分配的比例从 95.3% 压到 94.6%，引出 `W_FLOOR_UNASSIGNED`：给修复前连同已有的空地一起算（评审手算，未核实）。二、有一处裸调用组件时，没人调用的组件里一条读法不明的插件语句也会让修复不给：只看真正用到的组件。三、盖在线外的另一片屋面按轮廓算，不看它自己是否也低于地板，两条规则都如此：下层老虎窗写 `rise down pitch 37 eaves 1900` 时，“Bay”有 2.67 m² 没有净高却不报；中间层写 `pitch 1 eaves 50` 也是。只减去高出地板的那一部分。四、`past` 里缺一条，既可能是“更近的屋面已定”，也可能是“没能证明”，现在都当成已盖住：前者写明，后者当作越线。五、补测试：盖住的屋面自己带坡面，以及第四项的两种含义。（三、四项为评审按代码推算，未运行。）

<a id="rm9-329"></a>
### RM9.329 · 矛盾屋面与楼梯净高警告的评审余项（RM9.208 的 #1962，RM9.302 的 #1968） — `done`（#2091，随 #2121 合；余项 [RM9.435](#rm9-435)） · 0.5–1 日 · opus · 依赖 #1962、#1968

一、两道重合的外墙各带一片挑檐不同的屋面，认不出是同一圈墙。二、一圈墙上 20 片屋面报 190 条警告：改成每片后写的屋面一条，写第一处冲突与条数（会改 RM9.208 的“一对一条”）。三、`src/lint/context.ts` 仍说楼梯的读数只取一次：现在每张到达表一次。四、`describe` 的 `head_at_most_mm` 取到最近的微米，可能低 0.0005 mm；四处文字说警告印的就是这个数，实际可差百分之一毫米，或不印数（`docs/analysis.md`、`src/error-catalog/vertical.ts`、`src/lint/stair-step-facts.ts`、`stair-under-roof.ts` 的文件头）。五、覆盖理由 `stair-budget` 与 `no-storey-height` 不在 `docs/analysis.md` 的表里。六、补两条测试：步数用尽的结果只读一次；`1306.00001` 向上取整印 `1306.01`。

<a id="rm9-330"></a>
### RM9.330 · 测试与宿主示例的评审余项（RM9.303 的 #1971，RM9.304 的 #1970，AF52 的 #1976） — `todo`（余第七、八条，第七条先请所有者定；其余 #2229） · 0.5–1 日 · opus · 依赖 #1970、#1971、#1976

一、`packages/archlang-3d/test/section-oracle.ts`：可见区后端附近，前面的踏步远高于读数时，画错的深度仍不被追问就放过（算例 135 mm）。改成拒绝被剖切的格子，或同一部楼梯的板底差 35 mm 以上就报。二、同一文件：扇步下方 35 mm 以内的门、窗或围栏剖面会被判错，因为只问结构一类；一条射线上有两个分开的扇面时，由列表里的第一个决定；转角附近踏步高超过 140 mm 时，图没错也可能被判错（已写进注释）。三、`scripts/check-dxf.ts`：自检直接调用配对函数，主流程漏调时仍绿；只有一份文件、重名、多出文件三支没有反例。四、`test/local-gate-hook.test.ts` 约 97 行在读不到仓库标识时也会过。五、`test/tools-editor-host-shared-wall.test.ts`：断言诊断里没有 `W_ROOM_DISCONNECTED` 的那一行永远成立，因为它查的是 `compile()` 的诊断，而这个代码由 lint 给出：改查 `impact()` 的结果。重复限值、总面积缺失、低于原限值三道保护没有反例。六、共墙一节的 README 只说“墙停在房间里”，实际弧墙与斜墙也不计入读数；“不限制候选还改了什么”应写明只有不影响读数的改动才会漏过。七、RM9.304 的第六、七项没有做：去掉 0.005 mm 的墙面细条、只点名看得见的楼梯，都会移动已钉的值，动手前先请所有者定。八、RM9.303 第三项没有做：云端线程在列车组车前后自行同步或合并自己的 PR，会让列车作废；要改 `cloud.md` 与列车脚本，等所有者读过 TR25 再动。

<a id="rm9-331"></a>
- RM9.331 · 3D 跨层屋面与台面转角的评审余项（RM9.310 的 #1973，RM9.320 的 #1975） → done (lab)

<a id="rm9-332"></a>
### RM9.332 · 屋面封环与改图权限的评审余项（RM9.296 的 #1979，AF53 的 #1978） — `done`（#2428） · 0.5–1 日 · opus · 依赖 #1978、#1979

一、L 形阁楼的转角露台落在内横墙的延长线上时，环已封住、警告仍在（与改前相同）：能证明露台不通向缺口时再放。二、`scripts/probe-ring-by-roof.ts` 与规则共用四条假设（100 mm 让距、半个墙厚加 100 mm 的搭接、0.1 m² 门槛、矮翼旁的屋檐线整条算实），网格 25 mm，所以查不出这四条本身的错；露台图只有一种形状，也不画“内横墙缺口上压露台”。三、`src/lint/ring-by-roof.ts` 有三道保护没有测试：弧墙不算交点、交点须在屋面范围内、新增的步数计费。四、`tools/editor-host/grant.mjs`：位移不足 10 mm 的改动被拒成“房间超出范围”，理由不对；多楼层、限值不明、量不出、比较不全四条退路，以及奇怪的 `choose`、`tries` 值没有测试；`imports` 只读一次没有测试；候选稿的读取函数抛错时，次数已计而函数抛出，改成返回 `unknown`；“返回的错误是副本”那条断言去掉保护也不会红。

<a id="rm9-333"></a>
### RM9.333 · 拆除屋面与净跨要求的评审余项（RM9.307 的 #1982，AF51） — `todo`（余第 4 条，做法已定；其余 #2229、#2835） · 0.5 日 · sonnet · 依赖 #1982、AF51 的 PR

一、只有一片拆除屋面时，净高答 `no-lining` 而不说原因，净高图层既不画线也不提示：与“拆除的屋面怎么画”一起定。二、`roof overhang … wall <id> status demolish` 所指的墙也标了拆除时，报 `E_ROOF_WALL`，旧墙旧檐因此写不到一起（早已如此）。三、补一条拆除的 `edges` 屋面的测试。四、画到墙内侧的房间，净跨一概不答（理由已写明）：要不要接受，另定。五、绕过 `intentFromJson` 直接传 `{ min: NaN, max: 5000 }` 时，误报“超出 1550 mm”。六、净跨的阶段测试没有断言 `held_back`、`at_stage` 与 `clean`。七、净跨的步数超限没有测试。八、`tools/editor-host/shared-wall.mjs` 与它的 README、测试还写着“净跨要求：未检查”：改用 `clearSpanMm`。

**2027-01-02。** 第 1、2 条随 #2835 做完：只剩拆除的屋面时写明 `roof-demolished`；拆除的屋面可以跟拆除的墙。

**已定（协调者，2027-01-02）。** 第 4 条要量：画到墙内侧的房间，也给出净跨。`describe()` 对两种画法已经给出同一个净面积。

<a id="rm9-334"></a>
### RM9.334 · 3D 与屋顶平面图认天窗的 `status demolish`（RM9.307 第二部分的评审余项） — `done`（#2145，余项 [RM9.439](#rm9-439)） · 0.5 日 · opus · 依赖 RM9.307、RM9.282（#2111，已合）

**次序（协调会话，2026-12-23）。** 下次 3D 发布之前要合：RM9.282 让屋面在天窗处开洞，标为拆除的天窗也会开洞。

屋面保留、只拆一扇 `roof window` 时，3D 与屋顶平面图仍把它画成正常的天窗（`packages/archlang-3d/src/scene3d/build.ts` 不读天窗的 `status`；在 RM9.307 之前就是这样）。做法与拆除的屋面一致：不画，账本与图上各说一次。先定一点：拆掉天窗后屋面板是封上还是留洞；写了替换的新天窗时，以新的为准。没有写 `status` 的图逐字节不变。

<a id="rm9-335"></a>
### RM9.335 · 自动编号变化的评审余项（AF14 的 #1995） — `done`（#2194） · 0.5 日 · opus · 依赖 #1995

一、插件元素的值带循环引用、又在上层时，`impact()` 抛 `RangeError`（`src/id-deltas.ts` 的 `reserveValue` 不查循环，最低层在 AF14 之前就这样）：改成有界的拒答。二、重读组件调用时，参数名每个只扣一步，却比较整串：按长度扣。三、以下几种是宁可多报的“未定”，要收窄先证明不会漏：组件里只有普通语句的 `place` 被移动；不同作用域里同名的 `let`；同一文件换一个整份导入的别名。收窄不得让任何一例反例（`test/tables/id-deltas.ts` 的 `disputes`、`imported`）变成不提示。

**结果。** 值带循环引用或深过 256 层时，`impact()` 拒答这次比较并写进 `coverage`，锁记为“没有核对”。参数名先按长度计费再比较。第三点的三种情形都留作“未定”，各有一条测试。

<a id="rm9-336"></a>
### RM9.336 · 净高提示与扩展起点的评审余项（RM9.200 的 #1993，AF80 的 #1997） — `done`（#2213，余项 [RM9.457](#rm9-457)） · 0.5 日 · sonnet · 依赖 #1993、#1997

一、`W_HEADROOM_NOT_DRAWN` 的说明里“That room can lie entirely within one height band”紧跟在露天房间后面，容易读错：改成“A measured room counts even when it lies entirely within one height band”，再重新生成。二、前面的房间用完本层的计步预算时，没有衬面的房间不再提示，文档没说：写明，或改成提示“没量完”。三、露天的判断只看标签，“Winter garden”会被当成露天而不提示。四、扩展起点页面上的改图步骤没有测试钉住；打包测试最坏约 55 秒，离 60 秒上限很近：拆开，不抬上限。五、`window.mjs` 有一个没用到的 `statement` 参数。六、`test/mutants-sampler.test.ts` 的“a runner failure midway …”在 Windows 分片上超时过一次（列车 #1998，5.28 秒，上限 5 秒）：临时 git 仓库里的步骤太多，减步骤或共用仓库，不抬上限。

另（#2196 的审查）：`outdoor` 没写 `id=` 时，`compile -f json` 的 `auto id` 说明不提它（`src/plan-json/to-json.ts` 的 `ID_AUTHORED_KINDS`）。先有改前失败的测试。

<a id="rm9-337"></a>
- RM9.337 · 锁定的墙挪动 10 mm 以内也要报 → done (lab)

<a id="rm9-338"></a>
### RM9.338 · 两处表达式没进依赖清单 — `done`（#2212） · 0.5 日 · opus · 依赖 无

`src/cursor.ts` 的 `statementExprs` 漏了房间多边形圆弧的 `radius` 和屋面 `edges` 子句的 `slope`、`flat`，所以 `describe --facts depends` 与 `impact` 的依赖行都看不见读这两处的参数（AF13 第二步评审时发现，那边已改成漏一处就拒绝）。补进表里，并加一条守卫：每种语句里存成表达式的字段都要在表中，新字段漏了就红。依赖清单会多出这些行，先列出变动的钉值再问。

<a id="rm9-339"></a>
### RM9.339 · 室内与露台交界处有没有围护 — `done`（#2217，量过，不加提示） · 0.5 日 · opus · 依赖 无

[RM-D363](rulings.md#rm-d363)：退进屋檐线、四周无墙的露台不按距离报。改查室内房间与露台相邻的边上有没有墙、门或窗；没有就提示一次，指出那条边。先用实例图量一遍误报，再定是否进 lint。

**结果。** 31 处没有围护的交界里，27 处若提示都是打扰，而且交界本身说不出墙该修多长。检查维持原样。[测量记录](design/room-terrace-boundaries.md)。

<a id="rm9-340"></a>
### RM9.340 · 工业提升门的设计稿（#1980） — `done`（设计稿 #2089；子句与平面 #2457、净空 #2469、3D #2470，[RM-D448](rulings.md#rm-d448)） · 0.5 日 · opus · 依赖 无

**设计稿已合（#2089），[RM-D397](rulings.md#rm-d397) 已定其中问题。本卡余下的是实施：** 照[稿](design/sectional-door-lift.md)做，分三个 PR：子句与平面、净空、3D。

[RM-D367](rulings.md#rm-d367)：写设计稿并贴到 #1980，定这几件事：子句的词和三个取值，`high <mm>` 从哪量起；每个取值的投影深度，碰到对面墙怎么办；`describe()` 报什么，含门上方有屋面、门头高过檐口的山墙门；净空只报事实还是另有可设的提示（先只报事实）；3D 里开启的门板停在哪。不写子句的门逐字节不变。定稿后欢迎报告人提 PR。

<a id="rm9-341"></a>
### RM9.341 · 按房间改宽度的评审余项（AF13 第一、二步） — `done`（#2218） · 0.5 日 · opus · 依赖 #2004 及第二步

一、两次 `place cell() as a` 生成重复的 `a.r` 时报 `room-id`，不重复时报 `not-root`：理由不一致。二、`unsupported-field` 在定位前拒绝，不带侧别和诊断。三、编辑内的编译在编辑的计步表下画图，接近上限时可能误报 `step-limit`（未找到实例）。四、缺的表行：`while`、`if … else`、`3000x 4000`、英制后缀、调用方已开计步表。五、挪动不超过 10 mm 的墙标成 `reported:true` 而 `impact` 没有行：RM9.337 已由 #2002 合入，现在可以在第三步复查。六、诊断条数封顶时报 `ambiguous-parameter`，原因说错。七、同名的词（关键字 `width`、墙 id、组件名、`place … as p`）一律按“未知读取”拒绝：方向安全，但理由应点出那个词。

**已知未改（#2202 起）。** 墙移动不超过 10 mm 又同时改厚度时，`impact` 的那一行只写厚度，改动因此被接受。并入 [RM9.458](#rm9-458)。

<a id="rm9-342"></a>
### RM9.342 · 扩展作者工具的评审余项（AF39、AF82、AF85、AF86） — `done`（#2232） · 0.5 日 · sonnet · 依赖 各自的 PR

AF39：SVG 行只看有没有同点的多边形，不看是不是这个元素画的；锁的过滤没有测试；`reads` 只比一个名字；一次拒绝报两个错误、替换内置种类后的“省略插件”、`survey_marker` 的十字都会误报失败；`installation()` 抛错时 JSON 少 `resolved`。AF82：只查包根导入的守卫没覆盖 `strict/**/*.mts`；README 在别的项目里 `npm install` 会装到上层。AF85：删旧图也失败时旧图仍在；包根守卫没覆盖 `preview.mjs`；锁与跨进程路径没有测试；FAT 的 2 秒时间戳会漏同长度的保存；被杀的运行留下 `.tmp`。AF86：测试只覆盖缺 `tsc` 一种故障；未在 Node 18 的分片上跑过；只演练了缺 `bin` 键，没演练缺可执行文件。

AF85 第二轮：替换失败后的删除在锁外进行（Windows 的 EPERM/EBUSY），可能删掉另一次运行的卡片，再跑一次即可恢复；锁也可能由 `rmdir` 失败的运行留下，不只是被杀的运行，README 要改说法；新测试要到列车才第一次在 Windows 上跑，发布步骤的锁错误没有测试。AF86 补充：链接、宿主重复、命令行与卸载几项检查都没有会失败的测试；本地没在 vitest 下跑过，Windows 与 Node 18 分片要到列车才第一次跑（`import.meta.resolve` 要 Node 18.19+），`spawnSync` 在 60 秒上限内同步跑 `npm install`；缺可执行文件时报的是原始的 ENOENT。`tools/extend-without-fork/README.md` 两句已过时，已随本卡的记录提交改正：开头说只有 `author_check.mjs` 导入同目录文件，而 `preview.mjs` 也导入 `./survey_marker.mjs`；“The three commands that take a plan file”现在是四个。

<a id="rm9-343"></a>
### RM9.343 · 本地门禁用的 vitest 与锁文件不符 — `done`（#2389） · 0.5 日 · sonnet · 依赖 无

各工作树的 `node_modules` 都链到主检出，那里从 12-10 起是 vitest 2.1.9，而锁文件自 12-18 起是 3.2.7；主检出按规定不装。本地 `check:quick` 因此用旧版跑，`test/digest-preview.test.ts` 这类依赖新版比较语义的测试在本地红、在 CI 绿（AF85 的门禁撞上）。可选：新建工作树时自带安装、或在空闲时由所有者更新主检出；先量安装耗时与磁盘。CI 仍是唯一合并证据。

<a id="rm9-344"></a>
### RM9.344 · RM9.305 屋脊线的收尾 — `done`（#2324） · 0.5 日 · opus · 依赖 无

分支 `fix/rm9-305-attic-ridge-residue`（头 `05c052eaf`，未合）做了 RM9.305 的屋脊避让文字、止于墙内皮；第二轮（最后一轮）评审判“改后合并”，评审轮数已满，停在这里。两处比主干退步，必须改：一、沿屋脊只走一段的隔墙会删掉那一段屋脊（`headroom.ts` 555、570–571 行）。`GABLE_ATTIC` 加房间 attic (0,1552) 4500x1948、loft (0,3500) 4500x1948、store (4500,1552) 4500x3896 与 `wall id=sp partition thickness 100 { (0,3500) (4500,3500) }`：带 -50..4550 只在端头 4550 处相交，首末都是 4550，起点探针 2275 在带内，于是起点取 4550，屋脊只剩 4550..8800，左半没了；主干画全。只在与屋脊横交的交点处截断，从平行墙面进入的带一律不截。二、一道开口 U 形外墙 `wall id=shell exterior thickness 400 { (0,0) (0,5000) (8000,5000) (8000,0) }` 上盖 `roof polygon (-600,-600) … ridge x`：`wallBand` 只返回一个环（`band.ts` 613 行），交点为 -200、200、7800、8200，内起点 8200 大于内终点 -200，于是挑出的多边形屋脊 -600..8600 不截。同一条带内取第二个交点为起点、倒数第二个为终点。余项：接近图纸预算时，多出的屋脊段可能让主干能编译的图被拒（归所有者；退回 `pieces=[ridge]` 可保持能编译），文件头 46–47 行没写这一点；屋脊搜索先用掉标注额度，再轮到等高线标注；主干字节一致的文件头第 11–14 行被改写，而不是保留。重取仍按 [RM-D362](rulings.md#rm-d362)：实测的 44 行，加上同一原因移动的同类图层行（另行列出），每行写理由和旧值；别的行一动就停下来问所有者。

<a id="rm9-345"></a>
### RM9.345 · 符号圆弧、3D 山墙与整层净高提示的评审余项（RM9.325 的 #2011，RM9.331 的 #2013，RM9.200 的 #2012） — `done`（#2424） · 0.5–1 日 · opus · 依赖 无

RM9.325 第一项：一、`bandSagitta` 上限里 |cx| 那一半只在草稿的 `validate.mts` 里查过，没有提交的旋转例：在 x 上限附近加 `crib … rotate 90`。二、`bandSagitta` 的前提（水平、弦居中、顶点在 h/2 以内）没写明，`glyph-lib.test.ts` 没有直接的单元测试。三、画法取决于离范围边缘的位置（|cx| 项）：阈值上镜像的一对可能画得不同，DXF 会多出第二个块；DXF 按块内坐标，用不着位置项。四、退回直线是一跳，不像 `ovalPath` 那样连续收口。五、圆心在占地之外的其他符号圆弧（自行车）在平面导出里也可能超出范围。RM9.331 第一项（只在 `packages/archlang-3d`）：六、`byRoom` 让有遮罩楼层上其后的每道墙都改用网格单元，墙顶取网格最低的顶（封顶并吸附），而不是屋面底面；没有一张图在有遮罩的阁楼上面还有楼层（62 个示例都没有遮罩楼层）。七、跨两间房的窗整扇被截短，全高山墙上留下一个空洞（台账有报）。八、混合墙每个 earcut 三角形一个实体：有弧墙的遮罩楼层送进 `MAX_VIEW_LOOKS` 的量更大。九、空的过梁登记（`[[]]`）会跳过拆分退路（`solids.ts:273` 的 `??`）。RM9.200 的 #2012：十、楼板下的底层，若唯一的屋面平面是一片不相干的门廊屋面，这一层每间没有衬面的房间（现在连每间圆形房间）都被提示去声明屋面：问所有者，一片够不着任何房间的平面算不算。

第 23 趟列车（#2017）合并读出的两处旧注释：`test/lint-furniture-on-void.test.ts` 第 249 行的注释漏了 `roof-conflict`；`src/lint/rules/index.ts` 里 `stairUnderRoof` 上方仍写“Appended LAST”，后面已有 `roofConflict`、`stairNoTransfer`，给这两条各加一行注释。

<a id="rm9-346"></a>
### RM9.346 · 多楼层合并预览图可选参数（出自竞品调研第 8 轮；PlanDL 对比评测） — `done`（#2417） · 1 日 · opus · 依赖无

**归档说明（2026-12-21）：** 以下 RM9.346–RM9.351 经所有者于 2026-12-21 裁定采纳（未改动 `v3.md` §3 排期）。起草时暂用 RM9.338–RM9.343，后避让 `origin/main` `baad873e8`（RM9.338–RM9.343）与开放 PR `#2018`（RM9.344–RM9.345）定号为 RM9.346–RM9.351；编号对照与 `origin/main` `62f4eb5f1` 源码复核见 [competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md)。

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** PlanDL 2026-12-18《PlanDL or ArchLang》实测指出，ArchLang 对多楼层计划固定按层输出单张图（`<stem>.L<level>.<ext>`），导致代理在完成两层住宅后被迫自行安装第三方库拼图；PlanDL 则由单条 `plandl png` 直接把两层绘在同一张图上。

**目标：** 在 CLI 渲染/预览路径（`src/cli/commands-render.ts` / `preview`）新增 opt-in 参数（例如 `--combine-levels` 或 `--all-levels-sheet`，具体旗标按 `new-cli-flag` 规范定），单条命令将多楼层方案的各层平面并排或按网格拼成一张预览 SVG/PNG（带楼层标题与比例一致），供代理与用户一次看全上下层关系。

**反例与边界：** 默认单层施工图输出必须逐字节保持不变，绝不默认把所有楼层强行拼成一张图纸（会破坏单层施工图习惯与既有金标）；不进 `compile()` 纯核心，也不影响 `describe()`/`lint()`。

**最小验证：** 对 10×10 m 两层住宅样例执行单条 CLI 命令，验证输出为单张包含 L0 与 L1 的 SVG/PNG，代理无需安装任何外部拼图库；不传该参数时多楼层输出与现有文件逐字节一致。

**停止条件：** 若合并预览被迫引入完整多页排版引擎，或导致单层图面文字/尺寸标注可读性下降，则停止并退回简单等比拼接。

<a id="rm9-347"></a>
### RM9.347 · 床头靠窗检查（出自竞品调研第 8 轮；PlanDL 对比评测） — `done`（#2550；`finish` 的点名例外见 [RM-D455](rulings.md#rm-d455)） · 0.5–1 日 · opus · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** 《PlanDL or ArchLang》评测任务明确要求“No bed has its head against a window”；PlanDL 事后新增了 `BED_HEAD_AT_WINDOW` 检查。核查 ArchLang 主线：`W_FURNITURE_OVER_WINDOW`（`src/error-catalog/furniture-checks.ts`）仅检查 `tall` 类家具或 `sill 0` 落地窗，普通床（`bed`/`double_bed`）贴靠默认 `sill 900` 窗台时完全不告警。

**目标：** 在家具检查中补齐床头靠窗告警（例如 `W_BED_HEAD_AT_WINDOW`，或扩展窗前家具规则并单列明确诊断码与修复提示），利用床符号已知的床头边（`head`）与窗洞投影几何直接判定（不取包围盒），在床头紧贴含窗外墙且与窗洞横向重叠时发出警告。

**反例与边界：** 窗台高度不低于高窗阈值（如 `sill >= 1500`，床头上方高窗）或床仅侧边靠窗而非床头靠窗时不得误报；不把该规则升级为硬错误，保持顾问/警告层；不突破 `spec.llm.md` 字节上限。

**最小验证：** 新增最小正反夹具（床头正对 `sill 900` 窗触发警告；床头对实墙、床侧靠窗、床头对 `sill 1600` 高窗均不触发），并对现有全部示例跑一遍确认无意外误报。

**停止条件：** 若该规则在现有合法住宅示例上触发误报且无法用窗台高度/床头朝向干净区分，或需要改动既有家具语法，则停止并收窄判定条件。

<a id="rm9-348"></a>
### RM9.348 · 代理终稿收尾引导 `score --taste` 与角房双面采光评估（出自竞品调研第 8 轮；PlanDL 对比评测） — `done`（#2541） · 0.5 日 · sonnet · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §1）：** 《PlanDL or ArchLang》实测中，ArchLang 主线已具备 `score --taste`（含 R20 卫浴叠放 `A_WET_UNSTACKED` 与 R7 采光比），但代理全程未调用该命令，导致未叠放卫浴（0/1）与单面采光问题在终稿中未被发现。

**目标：** （1）在不违反 `PS7.5`（D20，taste 移出写作主循环）与 `spec.llm.md` 字节上限的前提下，于 `context --for rules,start` 的终稿交付自检步骤及 `skills/archlang/SKILL.md` 中明确写出一行按需收尾建议（在 `lint` 清零后、最终交付前对多楼层或住宅方案跑一次 `archlang score --taste`）；（2）评估是否在 `src/taste/criteria.ts` 增加角房卧室双面采光（拥有两面外墙却仅开一面窗）的顾问项。

**反例与边界：** 绝不把 `score --taste` 塞回 `compile()` 或默认 `lint()` 主循环（避免拖慢修错循环或破坏已有 digest 稳定性）；若改写任何既有 taste 提示文案会大面积移动 digest 行，必须先评估收益再动。

**最小验证：** 核查 `context --for rules,start` 输出与 `llm-spec-drift` 全绿；用 10×10 m 两层样例验证 `score --taste` 能直接报告卫浴未叠放（R20）并给出可操作提示。

**停止条件：** 若引入新味觉项导致 `spec.llm.md` 超限或破坏既有 taste-digest 基准且无明显收益，则仅保留收尾步骤引导并停止扩展规则。

<a id="rm9-349"></a>
### RM9.349 · DXF 真标注与中性面积口径图签的显式回读断言（出自竞品调研第 8 轮；`floorplan-cad` 对标） — `done`（#2355） · 0.5–1 日 · sonnet · 依赖 RM9.47

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §2）：** `floorplan-cad` v0.3.6 实测输出带 12 个真 `DIMENSION` 与清晰净面积图签的 AC1032 DXF。核查 ArchLang `src/export/dxf.ts` 确认主线已输出真 `DIMENSION`（`AcDbDimension`）、`$INSUNITS=4`、`HATCH`、`A-AREA` 闭环与 `AREA_BASIS_NOTE`（格式 `AC1015`），但 `e2e/dxf_readback.py` 尚未把真 `DIMENSION` 实体数量、`$INSUNITS` 有效值与图签面积口径一致性写成显式断言。

**目标。** 在 `scripts/check-dxf.ts` 与 `e2e/dxf_readback.py` 用独立预期逐层比对模型空间 `DIMENSION` 的种类、位置、测量和重数，包含应为零的样本。核 `$INSUNITS=4`（mm）及 AC1015 与 AC1027+ 兼容边界。开 `roomAreas` 时将闭合 `A-AREA` 逐房按单位还原，与 `describe().rooms[].area_m2` 同口径相对误差 < 0.1%（正面积直边基准）。面积说明核文字、单位和口径，数字标签另按显示精度核。见[对账基准](design/tsdraft.md#area-probe)。

**反例与边界：** 不盲目把默认 DXF 版本从 `AC1015` 抬到 `AC1032`（避免破坏旧版 CAD/LibreCAD 兼容）；绝不照搬 `floorplan-cad` 在图签里硬编码地区 FSI/覆盖率法规公式，图签只写中性几何事实；不改默认 `toDxf(scene)` 字节。

**最小验证。** 12×8 m 两房、曲线、零标注与现有示例。逐个注入少一条、多一条、等数错层、错单位、缺环、面积偏差和过期图注。针对短边、镜像与弧端检查写出精度下的退化，无法量回的对象记未核查。独立预期不得由写出器自身生成。`check:dxf` 证据由 CI 提供，本地沿用仓库门禁。

**停止条件：** 若抬高 DXF 版本会破坏 AutoCAD/QCAD/LibreCAD 既有版面或需要硬编码地区法规公式，则保持 `AC1015` 仅保留回读断言与中性图签校验。

<a id="rm9-350"></a>
### RM9.350 · IFC4 最小交付 Spike 与边界评估（出自竞品调研第 8 轮；`floorplan-cad` 对标） — `parked`（[RM-D300](rulings.md#rm-d300)，已有 2 人，等第 3 人） · 2–3 日 · opus · 依赖 RM7.2

**2026-12-30 重计。** 10 月 29 日的反馈归档中有一位明确要求转成 IFC 的使用者。另一位在[讨论 #1575 D2](https://github.com/ChanMeng666/archlang/discussions/1575)说明从 GLB 到 Bonsai 时洞口关系丢失，明确希望导出 IFC，也接受先补可读的关系。两人各计一次。读取既有 IFC 制作信息图、泛谈 BIM 和转述均不计。Show HN 也按人去重，无单条豁免。[RM7.2](#rm7-2) 已交付。达到三人后仍先核 M5 判据，实际接收方回读另见 [AF42](#af42)。

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §2）：** `floorplan-cad` v0.3.6 实测证明开源 MCP 工具可直接输出 `IFC4 DesignTransferView`（`IFCWALL`、`IFCPROPERTYSET`、`IFCEXTRUDEDAREASOLID`），抬高了开源 CAD/BIM 交付底线；而 ArchLang 当前核心与 `packages/archlang-3d` 均无 IFC 导出能力。

**目标：** 当触发条件满足后，在下游包（`packages/archlang-3d` 或独立导出包）完成 IFC4 最小 Spike：以 `describe()` / 3D 几何 IR 为输入，导出包含单/双层墙体（`IFCWALL`）、楼板（`IFCSLAB`）、门窗洞口（`IFCOPENINGELEMENT`/`IFCDOOR`/`IFCWINDOW`）与房间空间（`IFCSPACE`）的合法 `IFC4` STEP 文件，并用独立校验器（`IfcOpenShell`）读回验证。

**反例与边界：** IFC 导出绝不进入零依赖纯核心 `@chanmeng666/archlang`，也不改动 `compile()` 纯函数边界；在触发条件满足前保持 `parked`，不抢占 `v3.md` 主线排期。

**最小验证：** 对 12×8 m 两房样例导出 `.ifc`，由 `IfcOpenShell` 无报错加载，断言 `IFCWALL`、`IFCDOOR`、`IFCSPACE` 数量与 `describe()` 100% 匹配，且外轮廓尺寸误差 < 1 mm。

**停止条件：** 若零/轻依赖 STEP 写出无法通过 `IfcOpenShell` 严格校验，或外部需求仍集中在 DXF/SVG/GLB，则保持 `parked` 或转向社区下游包模式。

**2027-01-02 的结果，不算新的一票。** gerontec 用自己的下游包 `archlang-ifc` 0.3.0 做了本卡的最小验证（[讨论 #1575](https://github.com/ChanMeng666/archlang/discussions/1575#discussioncomment-21016286)）：12×8 m 两房一张图，一个校验器。IfcOpenShell 读得开 IFC4，房间、门、窗各 2，洞口 4，外轮廓 12,200×8,200 mm，都和 `describe()` 一致；没有在设计软件里打开过。他已计入两人，仍等第 3 人。[已答复](https://github.com/ChanMeng666/archlang/discussions/1575#discussioncomment-21028585)：社区包是可以接受的答案；第三人来时，先看这个包够不够用。

<a id="rm9-351"></a>
### RM9.351 · 非法几何硬拦截与跨格式改图一致性回归探针（出自竞品调研第 8 轮） — `done`（#2359） · 0.5–1 日 · sonnet · 依赖无

**背景与来源（[competitor-cycle8-2026-12-21.md](design/competitor-cycle8-2026-12-21.md) §3）：** 第 8 轮实测暴露三类高频竞品失效模式：（1）PlanDL 1.0 JSON 静默接受负坐标（P3）；（2）DrawFloor 与 OpenPlan3D 将超长门宽或越界坐标静默夹值/放行（P2/P3）；（3）OpenPlan3D 在 5.0 m 单墙改图后，DXF 面积更新为 40/56 m²，但导出 JSON 仍残留旧缓存 36/60 m²。

**目标。** 覆盖 P2 超大洞口和 P3 真正越过模型范围的坐标。要求有适用的错误或警告及可定位的 Diagnostic，无静默夹值、无未捕获异常。合法负坐标必须能过。改隔墙后按稿、层、房间身份比较[两种面积](design/tsdraft.md#area-probe)。轮廓数值互差 < 0.01 m²，净面积文字按现有显示精度比较，轮廓回退须有口径依据。

**反例与边界：** 仅在编译与导出层保证严格校验；未来交互式前端（如 ArchCanvas）在拖拽光标预览阶段可做 UI 视觉限位，但提交到底层编译器的源码与数据绝不静默改写用户数值。

**最小验证。** 对 T1 → T2 → T1 分别核对 describe、Plan JSON、SVG 和 DXF。单独替换旧 JSON、旧标注、旧环及相互调换房间，均能查出并定位。覆盖 P2/P3 诊断码和合法反例。保持既有金标。

**停止条件：** 若严格校验误伤任何几何无缺陷的合法既有示例，则停止并收窄校验边界，不放宽“禁止静默夹值”原则。

<a id="rm9-352"></a>
### RM9.352 · 短链与地址栏刷新都保留所选楼层（延伸并修订 RM9.213） — `done`（#2081，余项 [RM9.434](#rm9-434)） · 1 日 · sonnet · 依赖 RM9.213

**背景与来源：** RM9.213（#1757，train #1766）让“Copy full link”复制的完整 `#z=` 链接带上 `&level=N`，在新标签页打开时停在所选楼层；但它有意在打开后把 `level=` 从地址栏去掉，并写明“普通地址不保证恢复”，所以刷新地址栏会回到最低层（`playground/src/main.ts` 首次加载时调用 `withLinkLevel(location.href, null)`；`playground/e2e/levels.spec.ts` 的用例名写着 “without pinning a reload”）。短链 `/s/<id>` 只按方案源码寻址（ADR 0034），`playground/src/actions.ts` 生成短链时不带楼层，`playground/worker/share-core.ts` 让它落地到 `/#z=<payload>`，也不带楼层。外部用户在 X 上反馈：在 Riverside House 选中 First floor 后，刷新会回到 Ground floor，并建议把所选楼层留在 URL 里，这样重新打开审阅时仍停在刚才看的那一层。所有者于 2026-12-21 决定延伸这一能力。

**目标：** （1）地址栏刷新：多层图中切换楼层后，地址栏保留当前所选楼层（沿用 RM9.213 的 `level=` 写法），刷新后仍停在该层；修订 RM9.213 “打开后去掉 `level=`、刷新不钉住楼层”的做法。（2）短链：从多层图复制短链时带上当前所选楼层，`/s/<id>` 落地时把它带到 `/#z=<payload>&level=N`。同步更新分享菜单里“完整链接会打开哪一层”的说明，以及 RM9.213 留下的“A plain URL may reset the storey”提示。

**反例与边界：** 已有的完整链接和已发出的短链打开结果不变；单层图的链接逐字不变；3D 的 All 视图沿用 RM9.213 的语义；指定楼层不存在时仍退到有效页并如实提示。不自动往地址栏写源码，不用全局存储把旧楼层带给另一份图（替换文档时仍回到最低层）；短链 id 仍只由方案源码决定，同一方案的不同楼层不产生不同 id，也不改服务器存储格式，除非实现时证明别无他法。不进 `compile()` 纯核心，不改 `describe()`/`lint()`。

**最小验证：** 以 Riverside House 为例，选 L2 后刷新地址栏仍显示 L2 与 Reading room；从 L2 复制短链并打开，停在 L2；从 L1 或不选层复制的短链与今天一致；旧短链、单层链接、缺层链接、3D All 各一例回归。更新 `levels.spec.ts` 中钉住“刷新不保留楼层”的断言，并新增短链用例；不改编译器金标。

**停止条件：** 若保留地址栏楼层必须把源码写进原本没有源码的地址，或短链带楼层必须改变内容寻址 id 或已存短链的落地结果，则停止并回报所有者，不绕过 RM9.213 的这两条边界。

<a id="rm9-353"></a>
- RM9.353 · 3D 面的 UX 与动效统一（Inspect、Present、Walk） → done (lab)

<a id="rm9-354"></a>
- RM9.354 · 2D 演练场、静态示例与文档 live 小窗的 UX/动效收尾 → done (lab)

<a id="rm9-355"></a>
### RM9.355 · 阁楼楼梯检查的四处提示（#1878 余项，SunboX） — `done`（#2074，随 #2083 合，余项 [RM9.435](#rm9-435)） · 1 日 · opus · 依赖 无

报告者在 #1878（2026-12-19、12-20 两条评论）与 #1908 里提出，本卡四项都在 `daff9557e` 上用 #1878 的方案复现过。一、阁楼自己那层写了无坡面的 `roof polygon`（只为檐线）时，楼梯不再与下层屋面比较：`W_STAIR_PAST_ROOF`、`W_STAIR_HEADROOM_LOW` 都不报，`describe --facts stairs` 没有 `under_roof`，覆盖仍说 `stairs` 族 `ran`。复现：#1878 的方案在 level 3 加 `roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600)`，原方案报两条，加后零条。`headroom` 已给出理由 `roof-outline`（RM9.300，#1908）：楼梯事实与覆盖也要给同一理由，而不是静默。二、整层都低于限值的阁楼（屋脊离地板不足 `stairHeadroomMm`），`W_STAIR_HEADROOM_LOW` 的修法仍叫人把楼梯挪到屋面更高处，而这样的位置不存在：这种情形要换一句话。三、`W_STAIR_PAST_ROOF` 只印线的位置，不印越过多少（#1878 的楼梯 `c` 越过 407.61 mm，输出与 `under_roof` 里都没有）：消息或事实给出这个距离。四、`stairHeadroomMm` 只能经库调用设（`lint(source, { ruleset: { stairHeadroomMm: null } })`），`archlang lint` 没有对应参数，而警告的说明叫人去设它：要么给 CLI 一条路，要么说明里写清只有库能设。每项改动前读 [RM9.329](#rm9-329)，避免与它的文字改动打架。

<a id="rm9-356"></a>
### RM9.356 · 二维 Checks 与主图读取同一套组件库 — `done`（#2087） · P1 · 0.5 日 · 依赖无

**复现（[RM-D375](rulings.md#rm-d375)）。** 演练场打开 `examples/showcase/kit-of-parts.arch`。主图编译等候内置库，`playground/src/checks-panel.ts` 调用 `reviewSheetAndWarnings` 只传楼层，三个导入均会报 `E_IMPORT_NOT_FOUND`。视图模式与编辑模式各做一次先失败再通过的验证。复用 `lib-world.ts` 与当前渲染的库和楼层，参照 `inspect-checks.ts`。比对同一份默认检查，排除 3D 专属提示和自选 lint 配置。

**验收。** 原例画得出、检查完成且无警告。仅删 `r_bed2.top` 的窗，须圈中次卧并列出 `W_BEDROOM_NO_WINDOW`，还原即消失。故意把浴室库改成不存在的路径，保留真实导入错误，不能显示为已查无问题。无导入的 `studio.arch` 前后结果相同。换图、切层、加载失败再重试时不能把上一稿或上一套依赖的结果当作当前结果；同一源码重试也要能恢复。检查状态不改变下载内容，不扩大导入来源，不为无导入的首屏预载组件库。导入对象点击后的源码偏移仍归 [RM9.240](#rm9-240) 第 (9) 项。

**[十二项对照](design/tsdraft.md)补充验收。** 同一段文字换库内容、编辑期间迟到的旧库、编译失败、换层分别验证。主图与检查结果须同源、同依赖快照和同层，未齐时不展示旧成功，不复用旧定位。

<a id="rm9-357"></a>
### RM9.357 · 选中 Checks 条目后看得见相关部位 — `done`（#2088） · P1 · 1 日 · 依赖 [RM9.356](cards.md#rm9-356)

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
### RM9.367 · 手写和自动的同一曲线标注只画一次 — `done`（#2073，余项 [RM9.436](#rm9-436)） · P0 · 1 日 · opus · 依赖无

在 `examples/library.arch`、`examples/hexagon-pavilion.arch` 和合成圆房间对照[四种开关](design/tsdraft.md#curve-probe)。查 `src/elements/dim.ts` 的 `synthCurveDims`、`src/scene-build.ts` 和 `src/ir/sheet.ts`。保留手写尺寸，只抑制同层、同实例、同目标与量法、同方向/端点、同偏移与文字的自动副本。统一图幅试排与绘图的判据，先计费，避免两两扫描。现有自动弧去重规则保留。不要按显示字符串或整个图的圆心和半径全局去重。

**验收。** 两种来源同开、仅自动、仅手写、都关的每种目标文字及对应 CAD 实体数从 2/1/1/0 变为 1/1/1/0。比对 SVG、PDF、DXF、图幅与语义读数。保留手写两条、同半径异圆、异层、镜像、另一弧段不同方向、定制文字及偏移。无法唯一匹配则保留并说明。禁改示例绕过，列出变化的图元与摘要，金标更新已获准，只限重复标注消失带来的变化（[RM-D390](rulings.md#rm-d390)），逐个列出。和第二条 `dims auto` 覆盖第一条的 AL7 分开。

<a id="rm9-368"></a>
### RM9.368 · 墙改短后复核仍指向旧外角的自由尺寸 — `done`（#2138，只出离线比较脚本，余项 [RM9.441](#rm9-441)） · P0 · 1.5 日 · opus · 依赖无，先限显式同层唯一 id

**结论（#2138）。** 只有没连着别的墙的墙端才能判断，L 形转角与 T 形接头一律“未判”；38 张例图里没有一处可判，所以不宜在它上面再做 lint 规则。

先做离线改前/改后对照，沿用 RM2.2 的配对原则。读 `src/elements/dim.ts`、`src/lint/rules/dims.ts`、实际墙带与端帽。区分数字与坐标矛盾、墙面投影失败和原关联丢失。只对修改前唯一可归属且修改后同一墙端已离开的手写尺寸给复核建议，指出源区间、层、实例、端点、原值、现值、差额与局部范围。没有证据时说明未判，禁止把最近线当成原对象。

**验收。** [短墙三稿](design/tsdraft.md#wall-probe) 依次无提示、仅右端 600 mm、修正后消失。无关线穿过旧点不能抹掉证据。合法中心线、轴网、预留空间、门洞、弧段、跨层同名、坐标相同的不同实例、交换两端均不可误吸附。无基稿、无唯一配对、超预算分别记录，不能报已通过。不自动改源，不新增默认 lint、跨稿协议或语法。若无法区分意图，停在人工复核示例。

<a id="rm9-369"></a>
### RM9.369 · 接收端列明 DXF 可编辑对象与损失 — `done`（#2135，余项 [RM9.441](#rm9-441)） · P0 · 1 日 · opus · 依赖无

参照 RM9.218 的读回要求，尚无两层样例时用下列两房样例独立验证，先给集成方一份离线对账示例。用源稿摘要、依赖、层、导出选项和单位区分原件，逐类列应有、实得、缺失、未请求、未核查与重建方法。分别核对尺寸类型、门窗块、房间环、面积图注。用两种独立读取器交叉核对，分列可读、可改与文字可保真。跨进程先从原对象导出，或传源和依赖后重编。禁止仅据读取器能打开文件或零诊断断言可编辑。

**验收。** [四种传递](design/tsdraft.md#area-probe) 识别原件 18/2 与三种副本 0/0，区分展开仍有图注和另外两种没有。缺环、错层、错单位、尺寸退化成散线分别检出。不得把未请求环、纯图形、无房间或无标注算作丢失。若上游已修复则以故障副本验证，不锁死旧损失。只需文档与接收端脚本即可满足时停止，不改默认字节、Scene 可枚举性、CLI 或 MCP 契约。

<a id="rm9-370"></a>
### RM9.370 · 核对 CAD 半径和直径的原生类型与可编辑性 — `done`（#2176，见[报告](design/cad-curve-dimensions.md)：有具名接收方需要编辑这类标注之前，写出不改） · P1 · 1 日 · opus · 依赖 RM9.367、RM9.349

先按 [DXF 类型对照](design/tsdraft.md#curve-probe) 记录曲线出处、组码 70 的类型位、量值、文字覆盖、图块和子类。半径 8000、直径 16000 必须分别核对。将类型换回线性而文字不变，读回须识别语义差异。普通直线自定义文字含 R 或 φ 仍应是直线，禁止从字形猜类型。

**验收。** 在隔离样例中比较原输出与原生子类，检查镜像、旋转、非整值、单位、重生成和显式文字。按现有 CAD 流程列每个可用读取器的识别、编辑与重开结果，未测留空。只有具名接收方确有编辑需求且兼容性验证通过，才另评写出变更。不可宣称自动关联，不抬 DXF 版本，不在本卡改变默认导出。

<a id="rm9-371"></a>
### RM9.371 · 按实际纸面距离验证文字可读性 — `done`（#2171，见[报告](design/paper-text.md)：现在不加默认提示） · P1 · 1 日 · opus · 依赖无

先核 `src/sheet.ts`、`src/text-metrics.ts`、`src/lint/rules/annotations.ts` 和 AL2a/AL2c。固定 35 mm 模型空隙，核 1:20、1:50、1:100、1:200 分别为 1.75、0.70、0.35、0.175 mm。1:20 可作换算对照，不要求语言支持新比例。无实际纸张比例则标未测。分开记文字互压、文字压线、仅接近、遮罩和允许穿越，按实际字形与输出核查。

**验收。** 重放[带纸张的样例](design/tsdraft.md#paper-probe)，人工分类每一处候选，含密集尺寸、旋转、中文与替代字体。补同布局的明确干净和冲突对照。报告位置、纸上缺口、漏报和误报。大量合理穿越、字体或尺度不可确认时不推广。不得把外部阈值当通用规范、把 36 条候选记为缺陷或改变无纸默认图。

<a id="rm9-372"></a>
### RM9.372 · 一扇窗改宽后逐视图核对同一洞口 — `done`（#2429） · P1 · 1.5 日 · opus · 依赖 DS13、RM9.218 的接收端配对样例

外部组合现有平面、看得到该窗的立面及门窗表。先确认三者实际能提供的标识、尺寸和投影。复用 RM9.219 的隔离反例，不要求设备集成。源稿摘要、楼层、实例路径、对象及视图共同定位。平面坐标、立面投影、纸面位置分开记录。投影边界只从真实形状和可见区间求。

**验收。** 两扇原本等宽的窗，只改一扇 100 mm。逐视图独立量回目标、未动窗和表行，保留另一层同名对象。交换等宽对象、交旧表、漏一个洞口、镜像方向错分别失败。视图外、被挡、剖切和歧义单列，缺稳定事实就写最小缺口，不靠最近坐标猜配。核心不引入 3D，不扩张为工程验算。

<a id="rm9-373"></a>
### RM9.373 · 宿主验证三页目录与跨页跳转 — `done`（#2541） · P2 · 1 日 · opus · 依赖 RM9.372

在 RM9.372 的同一组三页上，由宿主给出目录、页签、可读图号和从平面到立面、门窗表及返回的链接。记录页序、图号、单位、比例、视口裁切和目标矩形。独立解析最终文件的页对象与落点，再实际打开核对对象，区分“目标页存在”和“跳到正确位置”。

**验收。** 换页序后仍命中同一对象。错误页、同页错框、重复图号、陈旧视窗与越界链接逐项检出，禁链接时纸面仍能按图号查找。可见对象无法对应就停。沿用 [DS19](../drawing-set/cards.md) 的宿主边界，不复启 DS17–20，不承诺核心装订接口。

<a id="rm9-374"></a>
### RM9.374 · 两套外部制图标准核对同一交付物 — `done`（#2424） · P2 · 1 日 · opus · 依赖 RM9.369、RM9.371

宿主用两份具名、带版本的合成事务所约定，分别读同一份图的图层、线宽、纸面字高和图签。复用 AF76 的隔离原则与 AF78 的事实和解释分工。报告文件损坏、偏好不符、缺少可核对字段三类结果，保存实测量、依据和规则版本。

**验收。** 同一项在甲通过、乙提示，换序与撤掉约定后均不污染下一次调用。错单位、缺字高、缺图层有独立证据，原稿、原图和建筑检查不变。无两方独立复用证据就停在外部示例，不加通用配置框架、地方合规宣称或核心样式包。

<a id="rm9-375"></a>
### RM9.375 · 从空白区提出图例位置并按真实边界复核 — `done`（#2424） · P2 · 0.5 日 · opus · 依赖 RM9.371

在宿主取有图幅的输出，以有限网格筛候选空矩形，再按真实文字、笔宽、图签、禁放区、裁切和已有图例逐项排除。比较稀疏与密集页、两种栅格分辨率和不同长宽比。候选以纸面坐标与单位返回，记录可放的实际尺寸。网格只用于筛选，不决定建筑对象位置。

**验收。** 细线穿越、低对比文字、图框、缺外部参照、满页与预算耗尽均不能误报可放。候选须经几何复核，复核不了就说明原因。无候选可用时保留原页，不挪已有标注、不补画、不将空白率计入审美或质量评分。

## 厨卫净空与外部反馈的后续工作

按[取卡顺序](v3.md#fixture-feedback)做。新例接新号，已完成的记录保留（[RM-D350](rulings.md#rm-d350)）。下列验收只约束相应任务，不能用来改裁定、ADR、语法、预算或金标。

<a id="rm9-376"></a>
### RM9.376 · 水槽和马桶前的落地家具、家电与其他洁具挡住使用空间 — `done`（#2119，余项 [RM9.438](#rm9-438)） · P1 · 1.5–2 日 · opus · 依赖 RM9.193、RM9.294

**范围收窄（协调会话，2026-12-23）。** 本卡只报家电挡在水槽、洗手盆、马桶前面，不动任何金样。洁具互挡、台面或柜子挡水槽见 [RM9.438](#rm9-438)。

**复现。** 在两道相对的墙内皮各放一件，正面相向，横向重叠，前沿相距 300 mm。`kitchen_sink` 对 `dishwasher`（目录 550，少 250 mm），`wc` 对 `washer`（450，少 150 mm）。换成椅子会报 `W_FURN_CLEARANCE`，换回电器不报。`src/lint/rules/furniture.ts` 的 `furnClearance` 对阻挡物跳过全部 `requiresWall`，连落地设备也跳过。加 `clear front 550` 或 `450` 能报 `W_FURN_CLEAR_FRONT`，只写 100 又漏掉。`catalogue_front_mm` 只给目录值，#1682 的布置程序不能凭它认定可用。

**要做。** 先覆盖 `sink`、`kitchen_sink`、`basin`、`lavatory`、`wc`、`toilet`，从目录取深度，按解析后的实际朝向在整个前沿留出使用带。按实体占地与带内正面积相交判断。对面落地柜、洗衣机、洗碗机、冰箱、另一件洁具与独立家具都要核对。共用现有净空几何，核实最近障碍、剩余深度与差额，次序变换不改变结论。按 ADR 0029 §4 分清目录和声明，较浅声明不能抹掉目录下限，等深或更深时只按声明检查。`finish` 与建议方案重跑同一检查，不能新增此类遮挡或擅自移物。

**验收。** 上述两组分别测遮挡、差 1 mm、恰好够、侧边擦过、只挡一角、旋转四向、镜像、跨层同坐标与多个障碍。沿墙并排、仅两片使用带相交、地毯、镜子、吊柜和已确认的嵌入组合不报。保留 `test/furniture-lint.test.ts` 的灶台与台柜例，禁止直接删掉整类豁免。按 §0 交成对夹具与全例报数，逐条解释增量。既有约定不允许的变动先交裁定。不得另定法规阈值、默认检查所有门扇（见 RM9.91）、改变其他品类或把警告升为编译拒绝。

<a id="rm9-377"></a>
### RM9.377 · 柱子占用洁具正前方的地面 — `done`（#2269） · P1 · 设计 0.5 日 · opus · 依赖 RM9.376 的成对样例

设计稿 [column-in-front-of-fixture.md](design/column-in-front-of-fixture.md)（#2175）；按 [RM-D410](rulings.md#rm-d410) 把柱列入，其他检查见 [RM9.469](#rm9-469)。

把 [RM9.376](#rm9-376) 的电器换成 `column`。即使声明了足够的 `clear front`，两种净空提示也都不报。`clearWorldOf` 接收家具、墙与门，ADR 0029 §4 的障碍物表未列柱。与柱的承重性质无关。

**验收。** 先写明当前漏测范围，对照已有公开几何能做的外部复核与扩充现有测量两案。用同层柱伸进 1 mm、只接触、不同楼层、多个障碍与转向验证。说明 `lint` 与 `describe` 的读数如何一致、计量上界与未检查的表示。列出其他已建模固定物件的证据和缺失事实，未知不算通过。先交设计，不改 ADR、现有字段或规则，不从柱的位置判断承重。

<a id="rm9-378"></a>
### RM9.378 · 屋顶平面图因地下室矮墙被拒（#1734） — `done`（#2072） · P1 · 1–1.5 日 · opus · 依赖 DS23

[报告人的小图](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-7902695387)只有两片坡面。`roofPlan` 在地下室有 0、19、20 道写了 `height 900` 的矮墙时分别计 2,418、1,956,242、2,135,030 次，最后一张超过 2,000,000，`E3D_VIEW_TOO_LARGE` 却只建议改屋面。不同于 [RM9.327](#rm9-327) 的共檐切段。

**验收。** 在 `packages/archlang-3d/src/roofplan/plan.ts` 先给筛选工作计费，只在证明整块墙顶必被遮住时排除其无用比较。保留墙参与外轮廓等其他计算。20 墙例在原上限内出图，与无矮墙对照逐项比对可见线、遮挡、屋脊与檐口标高。保留穿出屋面的烟囱、局部露出、洞口、平齐、斜边与不确定的墙顶。确实超限时仍拒绝，给出与实际计数有关的下层和显式墙高提示。禁止抬预算或先算后扣。原住宅的数值由报告人复核，不从小图外推。他在 `8b4e80a05` 上的[对照数](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-7914353787)：两片双坡 5,440,793 次，加入口上的单坡 7,297,794 次，都被拒；去掉地下室两种都能出图。

<a id="rm9-379"></a>
### RM9.379 · 屋顶图的零点如何从地下室换到首层（#1734） — `done`（#2080） · P2 · 0.5 日 · 依赖 DS23

[同一反馈](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-7902695387)的第二问已有 `datum level <n>`。在 3D 包屋顶图用法里从标高说明链接到现有语言参考，补一组带地下室的回归。用小图去掉最后一道矮墙，`level 0` 是地下室，`level 1` 是首层。默认屋脊与檐口为 +8.115、+4.950 m，加 `datum level 1` 后为 +5.665、+2.500 m。单改 `site { ground -280 }` 不换零点。

**验收。** 图上文字、`roof-plan-datum` 与剖面、立面的楼层基准一致，换零点不动相对几何。覆盖负层号。不得新加语法、参数或推断哪一层是首层。

<a id="rm9-380"></a>
### RM9.380 · 阁楼楼板和地面饰层穿出坡屋面（#1731） — `done`（#2123，余项 [RM9.439](#rm9-439)） · P1 · 先核形状与接口，工时未估 · opus · 依赖 RM9.310、RM9.331，RM9.314 先合（同改 3D 网格）

[复测](https://github.com/ChanMeng666/archlang/issues/1731#issuecomment-7902695047)将两种穿出分开了。四角楼板最多高出 150 mm，沿交线还有 5 mm 厚的饰层高出至多 4 mm（报告人读数）。[#1973](https://github.com/ChanMeng666/archlang/pull/1973)只接了 [RM9.310](#rm9-310) 第 1、3、6 项。第 2 项的适用范围与第 4 项的楼板仍需核对。`mesh/build.ts` 仍记 `slab-not-cut-under-carried-roof`。谷线走 [RM9.314](#rm9-314)。

**验收。** 先核对哪一层的哪一片屋面实际生效，排除被上层自有屋面取代的记录。分别求楼板与饰层实体在各自高度和屋面相交的范围。核主屋、局部覆盖、有翼楼、烟囱孔、阁楼自有轮廓与无跨层屋面。以网格层高、截面和封闭性证明既不突出也不丢失室内地面，不靠缩短墙、挪房或隐藏表面。无法求出时明确记账。只用公开事实，确缺字段再按 ADR 0031 提案。不得改变房间面积、净高、结构语义或重启暂停的画质工作。

<a id="rm9-381"></a>
### RM9.381 · `impact` 明说哪些楼层没有比较（#1909） — `done`（#2121，余项 [RM9.436](#rm9-436)） · P1 · 0.5–1 日 · opus · 依赖无

[报告人缩短 18 个阳台](https://github.com/ChanMeng666/archlang/issues/1909#issuecomment-7886887547)，地下室未变，结果仍是 `Changed (0): none`。在 `examples/garden-house.arch` 仅把上层 `g_balcony` 的 4200×1800 改成 4200×1200 可复现。逐层完整配对归 [PS4.6](../plan-soundness/cards.md)，屋面比较归 RM9.308，先补现有报告的边界。

**验收。** 区分已比较且相同、未比较、无法解析。人读摘要与机器读取方能判定两边实际覆盖的楼层，元素、诊断、`keeps`、`id_deltas` 和面积各按实际覆盖说明。补仅改上层、仅改最低层、两边最低层号不同、同名跨层、完全相同的多层图及单层对照。若 PS4.6 已落地，改验 18 个对象逐层列全。不把未比较记成未变，不承诺全楼已核，不靠解析提示文字。

<a id="rm9-382"></a>
### RM9.382 · 整面山墙缺失时外环检查能说明什么（#1733） — `done`（#2083） · P2 · 0.5 日 · 依赖 RM9.199

[复测](https://github.com/ChanMeng666/archlang/issues/1733#issuecomment-7872442827)指出 `docs/analysis.md` 的 “keeps every warning” 容易读成“一定会报”。取原帖第二份图，保留两道山墙时，无屋面有 2 条 `W_EXTERIOR_RING_OPEN`，加回屋面为 0。删整道 `ge` 后，两种都为 0。

**验收。** 把四格与局部缺口、缩短一端并排，核实基础外环检查是否产生候选，再核实屋面豁免是否消去候选。用文档与测试说明无候选不证明房子封闭。需要扩充规则时先给出与有意敞开的单墙方案可区分的证据。不得为使示例报警而删掉合法豁免。

<a id="rm9-383"></a>
### RM9.383 · 坡屋面在剖面和立面里的截线与缺件说明 — `done`（[设计稿](design/sloped-roof-in-sections.md) #2185，实施见 [RM9.451](#rm9-451)、[RM9.452](#rm9-452)、[RM9.453](#rm9-453)） · 设计 1 日 · opus · 依赖 DS13、RM9.77、RM9.310

[#1973](https://github.com/ChanMeng666/archlang/pull/1973)留下的 [RM9.310](#rm9-310) 第 5 项也是 [RM9.315](#rm9-315) 的前置。先用 #1731 的方案复核剖面、立面、屋顶图和网格，区分已画、明确略去与真正画错。RM9.295 的核对器和 RM9.345 的山墙余项照原卡处理。

**验收。** 以切过屋脊、只切一坡、跨层山墙窗与穿屋面烟囱各一例，对齐截线端点、檐高、楼层与遮挡。定出能从同一份已解析几何可靠绘制的最小范围、不能画时的说明及有界成本。只出设计，若不足以支撑洞壁，列明缺项。不得把 3D 依赖放入核心，或新增屋架、结构计算。

<a id="rm9-384"></a>
### RM9.384 · 核实贡献者在不同工具版本遇到的失败（#533、#1586、#1657） — `done`（#2424） · P2 · 0.5 日 · 依赖无

[#533](https://github.com/ChanMeng666/archlang/pull/533#issuecomment-6684068647) 提及 npm 12 的 `npm pack --dry-run --json` 输出形状，`test/npm-tarball.test.ts` 仍按单元素数组读取。#1586、#1657、#1783、#1787 提到压缩字节或 WoFlV 表格 PDF 相关失败。先区分报告人推测、安装不完整、支持矩阵内的真实回归和已修项。共享安装的 vitest 版本归 RM9.343。

**验收。** 对照未改基线、同一提交的已执行 CI 步骤与环境，分别记录 npm、Node、zlib、平台和具体失败断言。能证实才提兼容修复，保留包名、唯一根包、文件清单、编码互通与 PDF 内容的原检查。无法复现就记录所缺证据。不改 CI 门禁、不松断言、不重取金标。

<a id="rm9-385"></a>
### RM9.385 · 木地板端缝、错缝和连续铺设超过备料长度（#1323） — `parked` · 未估 · 依赖 RM9.68、实际排板样例

[原帖](https://github.com/ChanMeng666/archlang/issues/1323)将端缝和超长提示列为后续。[RM-D180](rulings.md#rm-d180) 只批准纵缝，图例里的长度是备料长度。#1381 没有承诺端缝位置。等有明确起铺点、错缝约定与跨门槛连续范围的样例，再用外部读数先核对。

**验收。** 连续一段恰好一块、长 1 mm、穿相同规格的门槛、相邻房间换方向、凹室同排断开分别核对。缺起铺或错缝约定时只报已知连续长度和未知项。不得凭备料长度臆造端缝位置、采购量或默认施工警告，不改原纵缝与 DXF。

<a id="rm9-410"></a>
### RM9.410 · 设计稿：室外入口台阶（discussion #1587，RM-D385） — `done`（#2094，实施 [RM9.432](#rm9-432)） · P2 · 设计 1 日 · opus · 依赖无

[gerontec 的实例](https://github.com/ChanMeng666/archlang/discussions/1587)：入户门外一块 1500 × 1200 mm 的平台，顶面 ±0，室外地面低 310–350 mm，两级约 170 mm 的踏步，一块 300 mm 深的踏面。今天只能写成两块 `outdoor … paving`，高度只在注释里：`stair` 连接两层，多层图里只画在一层的梯段报 `W_STAIR_UNMATCHED`（单层图不报），报告人说 3D 里会升满一层。[RM-D385](rulings.md#rm-d385) 定在范围内，先出稿。

**稿里要定。** 一、写法：比较单独的 `steps`、止于地面的 `stair`、`outdoor` 上的子句，各写出上面的实例、歧义与 spec 字节。二、图面：踏步线与 `UP`/`DN` 箭头，不印高程数字（RM-D207、RM-D188）。三、`describe()` 报级数、级高、踏面深与总高差；有 `site { ground }` 或 `terrain` 时，是否核对末级与地面。四、门开到平台上时，出入口与可达性规则怎样读。五、3D 建实心踏步，平台不悬空；栏杆是否沿用 `outdoor` 的 `rail`。六、分步落地的顺序。

**验收。** 稿里用原例手算级高与踏面。覆盖向上与向下、贴墙与独立、无高差声明、与 `terrain` 不符各一例。不写新形式的方案逐字节不变。只出稿，稿成后在 #1587 贴链接。语法与 `spec.llm.md` 字节由所有者定，不抬上限。

<a id="rm9-411"></a>
### RM9.411 · `archlang3d build` 只导出一层或一间（discussion #1575 D3） — `done`（#2086，余项 [RM9.433](#rm9-433)） · P3 · 1 日 · opus · 依赖无

[报告人](https://github.com/ChanMeng666/archlang/discussions/1575)只要厨房，却得导入整栋再在 Blender 里裁。`archlang3d view` 已有 `--storey`，`build` 没有；GLB 的节点已归在 `level:L<n>` 下。

**要做。** 先给 `build` 加与 `view` 同名同义的 `--storey <n|all>`（`n` 是从最低层数起的序号，不是 `level` 的编号）。按房间导出先写清边界再动手：共用墙归谁、门窗与家具怎样取、留边多少、切口是否封闭。写不清就只交楼层。

**验收。** 单层输出与整栋输出里同一层的节点逐项相同；序号超出范围时报错；地下室可选；不给选项时逐字节不变。只动 `packages/archlang-3d`。

<a id="rm9-412"></a>
### RM9.412 · 真实住宅缺口清单的余项（discussion #1575） — `parked`（C4 已转 RM9.412a，余项逐项等实例） · 未估 · 依赖第二位用户的同类实例，或报告人指出最痛的一项

[清单](https://github.com/ChanMeng666/archlang/discussions/1575)于 2026-12-30 重新核对。报告人说六项都有变通办法，未指定优先项。C4 另有一位使用者的实例。

| 项 | 现状 |
|---|---|
| A1–A4、D4 供暖、穿墙、风管、嵌墙设备 | 核心不做，归独立工具 [AF91](#af91)、[AF96](#af96)（[RM-D380](rulings.md#rm-d380)、#1682 的回复） |
| B1 隐藏某件家具 | [RM7.1](#rm7-1) 已让 CLI 的 `--annotate` 与库的 `annotate: true` 均能给 SVG 标记家具身份，见[测试](../../../test/cli-annotate.test.ts)。默认不标记。宿主可据此筛选，未内置隐藏开关 |
| B2 同层多张专题图 | 未做，留在本卡 |
| C1 木地板 | 纵缝已做（#1381）；端缝见 [RM9.385](#rm9-385) |
| C2 烟囱 | 无元素，不计划（#1682 的回复）；用闭合墙环写的烟囱，屋面开洞与净高已认（#1947、#1949） |
| C3 拱形洞口，C5 转角柜，C6 一排吊柜，C9 栏杆高度 | 留在本卡 |
| C4 窗扇开启弧 | 与 [#369](https://github.com/ChanMeng666/archlang/issues/369) 合在 [RM9.412a](#rm9-412a)，不再从本卡取 |
| C7 楼梯止于扇形踏步 | [ST.4](#st-4) 已交付（#2204） |
| C8 扇形踏步的施工核对 | 留在 `archlang-section`（RM-D38、RM-D39） |
| C10 剖面 | `archlang3d section`、`elevation` 已做；楼面构造层次未做 |
| D1 地下室 | 已做（#1573） |
| D2 IFC | [RM9.350](#rm9-350)，按触发，不承诺 |
| D3 只导出一层或一间 | [RM9.411](#rm9-411) 与 [RM9.433](#rm9-433) 已覆盖单层 GLB。单间仍须界定共墙、门窗归属与切口 |

**重开。** 触发到了就把那一项拆成自己的卡，不整批开工。新语法与 spec 字节归所有者。

<a id="rm9-412a"></a>

### RM9.412a · 在平面图上核对平开窗向哪一侧打开 — `done`（#2740） · P2 · 未估 · 依赖无（先做绘图验证）

**触发。** [#369](https://github.com/ChanMeng666/archlang/issues/369) 要给平开和内开内倒窗画铰侧虚线弧。[#1575 C4](https://github.com/ChanMeng666/archlang/discussions/1575) 的另一位作者用两条标了 45° 的尺寸线查看窗扇会不会碰到水龙头。承接 [RM4.4](#rm4-4) 和 [RM9.412](#rm9-412) 的这一项，按 RM9.412 的触发（第二位外部用户）开工。窗型计量另归 RM4.4。沿用该卡的联系限制，不向 #369 的报告人追问，也不等其答复。

```text
plan "W" {
  room id=r at (0,0) size 4000x3000
  walls from rooms exterior 200 partition 100
  door on r.bottom at center width 900 swing in
  window id=w casement on r.top at center width 1200 hinge left
}
```

**复现与交付。** 用 `archlang compile w.arch --annotate -o w.svg` 定位 w 的图元。对照 [window.ts](../../../src/elements/window.ts) 与[窗型测试](../../../test/window-kinds.test.ts)。平面图已有铰侧尖角。Plan JSON 保留显式铰侧，但原稿没有给开启面和角度。先用现有几何做可关闭的离线 SVG 叠图和重放测试。宿主明确提供开启面、转角、窗扇宽度和转轴依据，逐项列来源。若现有事实不够，交最小反例、缺项和设计选择。

**验收。** 平开与内开内倒的平开状态各试左右铰、反向墙和镜像。在给定扇宽与转轴的直墙例核 45°、90° 端点与半径。面朝相反方向须能区分。铰侧、开启面或角度未知不猜。固定、仅内倒、推拉窗不画平开弧。弧墙玻璃线和下方门弧不计作窗弧。转角、样式不支持或身份不唯一时标明未核实。

**边界。** 默认 SVG、`describe()`、`lint()` 保持原样。二维弧不能判定水龙头碰撞或可用净空。输入或绘图契约需变时先交设计复议，不在本卡加语法、诊断或改变默认出图。

<a id="rm9-413"></a>
### RM9.413 · 社区清单里 hausverwaltung 的配图（#1985） — `done`（#2077） · P3 · 0.2 日 · sonnet · 依赖无

[作者给的图](https://github.com/ChanMeng666/archlang/issues/1985#issuecomment-7894974826)是自造演示数据的界面，`site-shared/community.json` 里这一条仍是 `"picture": null`。

**验收。** 先打开原图核对没有真实个人信息，再按现有社区图片的尺寸与格式入库，写 alt，浏览器里看过社区页。图不合用就在 #1985 说明缺什么。

<a id="rm9-415"></a>
### RM9.415 · 连续改图交接的最小实验（N2、N5） — `done`（结果在内部记录） · P0 · 1.5–2 日 · opus · 依赖无（AF14、AF52、AF53、RM9.217 已合）

**为什么现在做。** 主线要先证明：代理连续改一份图，另一个程序不看对话也能接着改，而且比直接写脚本画图更少出错、更少返工。完整验证在 [AF57](#af57)、[AF60](#af60)，AF60 前面还有多张未完成的卡，赶不上 2027-03-11 复核（[RM-D389](rulings.md#rm-d389)）。本卡只用已发布版本的命令先得到第一次读数，不替代那两张卡。

**内容。** 自造一份住宅小图和书面原约定（要改的尺寸及量法、受保护的房间与窗、楼层与单位）。连改三次：移一面共墙，改一扇门，换一处布置。每次用 `impact --lock`、`validate --intent`、`lint` 核对。第三稿交给一个无对话记录的新进程，只给所选稿、原约定、工具版本和下一项任务，由它完成第四次修改。对照组用同一任务、同样的尝试上限，直接写脚本画 SVG 或 DXF。两组由同一个不读各自自报结果的独立核对脚本判定。

**验收。** 逐次记录正确交付、错误接受、误拒、误动对象、补问、重画、失败尝试与核查用时，失败和放弃不删。反例至少五个：换错父稿、错楼层、错单位、悄悄放宽一条约定、只改上层（[RM9.381](#rm9-381) 未修时须记为已知漏报）。结果只写在内部记录：样本是自造的单例，不当作 L4、L5 读数，不作对外效果声明，不与竞品比较。

**停止条件。** 若脚本组同样正确且总成本更低，如实记录，并在复核前交所有者重看 AF54–AF57 的投入。

**不许。** 付费评测或模型 API 调用；改核心、语法、spec 或预算；用 `eval:live` 或其语料；为让结果好看而改任务。

<a id="rm9-416"></a>
### RM9.416 · 让外部用户装得上嵌入入口：发布 Markdown 插件（L2） — `done`（#2076、#2130；0.1.0 由所有者手动发布，0.1.1 于 2026-12-25 随 1.77.0 经可信发布者发布，带来源证明） · P0 · 准备 0.5 日 · opus · 依赖无；首版发布归所有者

所有者已同意把 `@chanmeng666/archlang-markdown` 发布到 npm（[RM-D389](rulings.md#rm-d389)）。L2 要一个无关的公开仓库用上嵌入入口，并在下一次发布后仍在用。开卡时这个包标着 `private`，npm 上没有（首版已于 2026-12-23 发布）；GitHub Action（EMB.1）能从本仓库用，但公开代码搜索没有找到外部使用者。

**第一个 PR（首版发布之前合）。** 去掉 `private`，改掉 README 的 “Not published yet” 和随它走的说明；核 `files`、peer 范围和许可。用 `npm pack` 的成品在仓库之外的空目录各装一次 markdown-it 和 remark，只装所需的一个宿主，画出一张图，坏输入与缺宿主有明确报错。所有者从合并后的 `main` 手动发首版。

**第二个 PR（首版在 npm 上能装到之后才合）。** `release.yml` 加一个只在新版本时发布的独立作业，仿 `publish-arch-plan`，并同步守护它的测试与 `release-check.md`。文档站 `/embed` 与根 README 各给一段可照抄的安装写法，并让 Action 的入口能从根 README 找到。安装写法不得早于 npm 上能装到。

**所有者的一步。** 全新的包不能先登记可信发布者：首版由所有者本人登录并以 2FA 手动发布。**可信发布者等到核心马上要发布时再登记**：登记后 2 天内没有一次经它的发布就会失效，届时先升这个包的版本再打标签（步骤见 `.claude/commands/release-check.md` 的 A new npm package）。`release.yml` 的新作业在首版上 npm 之前不合并，否则下一个标签会去发布一个不存在的包。代理不代登录，不建令牌。

**验收。** 从 npm 装首版重跑上面两个空目录。记下发布日期：L2 看的是采用之后还跨过一次发布，下一次发布的时点要把它算进去，发布由协调者定（RM-D470）。包的独立维护演练仍归 [RM9.397](#rm9-397)，不在本卡。

**不许。** 向第三方目录或 Marketplace 提交 Action；新建仓库；联系外部作者；把下载数当采用。

**结果（2026-12-25）。** 登记已由 0.1.1 的发布生效，以后不用再做。L2 的读数归 [RM9.397](#rm9-397) 与测量：要在 1.77.0 之后的下一次发布还看得到无关仓库在用，才算数。

<a id="rm9-417"></a>
### RM9.417 · 3D：平屋面落在承它的墙上，不落在本层最高的墙上（#2062） — `done`（#2106） · P0 · 1 日 · opus · 依赖无

[SunboX 的报告](https://github.com/ChanMeng666/archlang/issues/2062)，2026-12-23 在已发布的 3D 包 0.13.0 上复现：外墙 2600、烟囱 `height 4200` 时，平屋面在 4200–4350 mm；不写 `roof` 时假定的平屋面同样如此；2600 mm 的车棚柱旁有一座 6000 mm 的车库时，车棚顶在 6000–6150 mm。原因是 `packages/archlang-3d/src/mesh/build.ts` 的 `tallest`。

**要做。** `roof overhang` 落在它的墙环上；无坡度的 `roof polygon` 落在轮廓下承它的墙上，没有墙时取层高；假定的平屋面取层高。带自己 `height` 的更高的墙穿过屋面，沿用坡屋面已有的开洞（RM9.312）。文件头的说明、台账与 README 的说法一起改。

**验收。** 两份原例加无 `roof` 一例的网格高度钉住；没有更高墙的方案 Mesh3D 与 GLB 零差，会变的逐个写旧值与原因。墙高不一致的墙环、轮廓只压到一段高墙、屋面上方另有楼层各一例。轮廓下的墙高不唯一时写明取法并记账，不猜。

**不许。** 改核心、语法或 `describe()`；本地 bless 关键帧。同文件的 [RM9.418](#rm9-418)、[RM9.420](#rm9-420) 排在它后面。

<a id="rm9-418"></a>
### RM9.418 · 3D：上层只盖住一部分时，其余的墙仍要接到屋面（#2063） — `done`（#2107，余项 [RM9.439](#rm9-439)、[RM9.440](#rm9-440)） · P0 · 1–1.5 日 · opus · 依赖 RM9.417 先合（同改 `mesh/build.ts`）

[报告](https://github.com/ChanMeng666/archlang/issues/2063)，2026-12-23 在 0.13.0 上复现：8 × 5 m 的单层双坡屋，左侧 3.5 m 上有阁楼。`shell` 整圈止于 2600 mm；删掉第二层后同一道墙到 5071 mm。檐边留出 650 mm 的空隙，山墙敞开，也没有任何提示。`followOf` 只要墙的任一部分在上层之下，就把整道墙压在自身高度。

**要做。** 按已有的分段（`part-stops-under-slab-above`）逐段判断：上层之下的段照旧止于楼板下，其余段接到屋面底。柱同理。

**验收。** 原例里阁楼以外的墙与山墙接到屋面底，阁楼下的墙不变。阁楼边界不落在墙端、斜墙与弧墙、墙自带 `height`、上层只搭一角、无上层对照各一例；沿檐口与山墙取截面证明不透空、不穿出。其余方案零差，变的逐条写原因。

**不许。** 改核心；把墙画到两层里来补口子；与 #1731 的两片屋面之间的谷线（[RM9.314](#rm9-314)）混在一个 PR。

<a id="rm9-419"></a>
### RM9.419 · 3D 预览：重叠的 `outdoor` 面拉近后出现条纹，或整块被盖住（#2064） — `done`（#2120，余项 [RM9.437](#rm9-437)） · P0 · 0.5 日 · opus · 依赖无

[报告](https://github.com/ChanMeng666/archlang/issues/2064)：相机离目标比场景半径近时，近平面降到 10 mm（`packages/archlang-3d/src/replay/mount.ts` 两处 `Math.max(10, dist - r)`）。按 24 位深度估算，40 m 处的分辨率约 9.5 mm，而上层面只抬高 0.5 mm。

**已在公开的演练场出现。** 2026-12-23 所有者在 Riverside House 的 3D 里看到栈桥 `g_jetty` 与河面 `g_river` 交错成条纹。协调者用 `examples/showcase/riverside-house.arch` 和 0.13.0 在 Windows 的 Chrome（硬件显卡，24 位深度）上复现：从南面平移到河边再拉近，整座栈桥被河面盖住；改成 `Math.max(10, dist / 50, dist - r)` 后，同样三个视角都完整。软件渲染和道路例的几个视角看不出来，所以没看到不等于没有。

**要做。** 比较两种修法并在 PR 里写理由：近平面随距离增大；重叠的室外面按先后给不同的 `polygonOffsetUnits`。两处近平面共用一个函数，预览页与演练场都生效。行走模式另有固定的近平面 `persp.near = 25`，按同样的估算，约 14.5 m 以外的分辨率就粗于 0.5 mm，一并核对。

**验收。** 用栈桥与河面做一个改前失败、改后通过的检查，不依赖某一种显卡（例如由相机参数算出的深度分辨率要小于抬高量）。报告人的道路例同测。拉到最近时，近处的墙不被切掉。默认视角的关键帧不变，会变的按 CI 打印的值处理。GLB 在别的查看器里的闪烁仍归 [RM8.3b](#rm8-3b)。

<a id="rm9-420"></a>
### RM9.420 · 3D：带坡度的 `roof polygon` 也作用于上一层（#2065） — `done`（设计稿 #2085，实施 #2170，余项 [RM9.448](#rm9-448)） · P2 · 先出稿 0.5 日，实施 1–2 日 · opus · 依赖 RM9.417、RM9.418，RM9.380 先合（同改 3D 网格）

[请求](https://github.com/ChanMeng666/archlang/issues/2065)，2026-12-23 核对属实：同样的坡面，`roof overhang` 时阁楼山墙被裁到 4633 mm，也没有多余的平屋面；`roof polygon` 时山墙止于 4500 mm，顶上再压一片 4500–4650 mm 的假定平屋面。这是写明的现状（`roof-over-storey-above-not-read`；[跨层屋面设计稿](design/roof-across-storeys.md)定的第一版只有 `roof overhang` 承上层，因为多边形可能是雨棚，也不指明墙环）。

**稿里要定。** 只在 3D 内、只在轮廓内、只对有坡面的多边形：不带 `height` 的墙裁到屋面底，坡面盖住处不再放假定的平屋面。写清与上层自有屋面、雨棚、两片重叠多边形的关系。净高线、`describe()` 与平面图照旧，报告人也说明这部分可以不做。

**验收。** 报告人的两份方案给出同样的山墙与屋面；无坡度的雨棚不变；翼部、退台各一例。

<a id="rm9-421"></a>
### RM9.421 · 楼梯可以不画栏杆，或只画一侧（#2066） — `done`（设计稿 #2092，[RM-D397](rulings.md#rm-d397)；语法 #2112，3D #2134 随 #2136 合） · P3 · 设计 0.5 日 · opus · 依赖 spec 余量；`[语法]`

[请求](https://github.com/ChanMeng666/archlang/issues/2066)，已核对：`stair … rail none` 今天是 `E_PARSE`；上层 `void … rail none` 与不写逐字节产出同一个 GLB。老房子的陡阁楼梯常常没有栏杆或只有一侧。

**稿里要定。** 一、`stair` 上的 `rail none|left|right`（按上行方向看），`none` 与 `void`、`balcony` 同义；它们的 `left`、`right` 指平面上的边，楼梯按行进方向会同词异义，稿里要选定或换词。写出 spec 字节从哪里腾。二、不加语法：上层洞口明写的 `rail none` 也作用于从它上来的楼梯。说明这会不会改变已经这样写的方案。比较后给建议，语法归所有者。不写时逐字节不变；不对“没有栏杆”作安全或法规判断。

<a id="rm9-422"></a>
### RM9.422 · 文档站：安装页与右侧目录的第二级（#2057、#2061） — `done`（#2075，余项 [RM9.434](#rm9-434)） · P1 · 0.5 日 · opus · 依赖无

cweiske 想装命令行、用自己的编辑器写图、不用 AI，[没有找到安装说明](https://github.com/ChanMeng666/archlang/issues/2057)。命令其实在 `/cli` 开头的代码块和 `/guide` 的 “Install & use” 里，但导航里没有一项叫安装，`/start` 只讲怎样让 AI 画。他[查 `room` 的写法](https://github.com/ChanMeng666/archlang/issues/2061)时，`/reference` 右侧目录只有 “Elements” 一级，Wall、Room、Door 都看不到。

**要做。** 一、一页简短的安装说明：Node 版本、`npx` 与全局安装、`arch` 别名的注意、第一张图从写到编译到打开、`watch`（先核实命令是否存在）、VS Code 扩展、PNG 与 PDF 的可选依赖。给不用 AI 的人看。Docs 菜单、侧栏、`/start` 与 `/cli` 都能到。命令从现有来源生成或由测试钉住，不重抄一份会过期的。二、`/reference` 的右侧目录显示到第三级标题；其他页是否一起改，看过长页的实际效果再定。

**验收。** 桌面与手机宽度下看过；从首页两次点击内到安装页；站内搜 install 能找到；从 `/reference` 的目录一次点到 Room。守护页面元数据、同步清单和导航分组的测试都过。`npm run docs:build` 通过。

**不许。** 改 `skills/`（插件申诉未结）；把安装页写成 AI 接入页；手改生成的 `docs/cli-reference.md`。

<a id="rm9-423"></a>
### RM9.423 · 把 gerontec 的真实房子作为例子链接（讨论 #1924） — `done`（#2157，已在讨论里告诉对方） · P2 · 0.3 日 · sonnet · 依赖无

2026-12-22 [作者同意](https://github.com/ChanMeng666/archlang/discussions/1924#discussioncomment-20638416)我们链接他的房子，并另给一处公寓楼（三个老虎窗的屋架）。两处都由他自己发布。

**验收。** 链接前打开两页各看一遍，确认内容与说法相符。在已有的社区或示例页上放链接与一句说明，写明作者，照他的话写“初步设计，不是结构证明”。不复制图片与数据，不写住址，不说成 ArchLang 的背书或客户。落地后在讨论里告诉他。

<a id="rm9-424"></a>
### RM9.424 · 两道墙的 L 形转角按斜接画（FS.4，#2058） — `done`（#2103；余项 [RM9.460](#rm9-460)） · P2 · 2 日 · opus · 依赖无（[RM-D390](rulings.md#rm-d390) 已同意修订 ADR 0027）

[RM-D299](rulings.md#rm-d299) 要的“可复算的内外轮廓与量差”，[LB-Mike 给了三例](https://github.com/ChanMeng666/archlang/issues/2058)。2026-12-23 用他的脚本在 1.75.0 上跑出同样的数：300 与 100 mm 的墙直角相接时，每个角多画 100 × 300 mm；同厚 135° 时，分开画的墙环是 4,172,548 mm²，写成一道折墙是 4,165,685 mm²；45° 时是 3,529,949 与 3,531,371 mm²。多出的那块占到角外房间的地面，净面积 5.84，按预期轮廓应为 5.85 m²（后一数是他的，未另算）。

**范围。** 只有恰好两个直墙端头相接：外侧面接外侧面，内侧面接内侧面，沿用折墙的 `MITER_LIMIT`。自由端、T 形、共线变厚、弧墙、三个以上端头都不动。他愿意先只做这一种并提 PR。

**评审。** 2026-12-23 已请他提 PR；到 2026-12-30 没有动静就由我们做（[RM-D393](rulings.md#rm-d393)）。按 [RM-D143](rulings.md#rm-d143) 的门禁审：`wallBand` 的六个使用者拿到同一个墙体；示例逐个报告变化；他分支上未过的 DXF 与拆除墙测试、`joinerySplitTests` 的增长先解决，上限不抬。同一 PR 修订 ADR 0027。

**不再等（2026-12-23）。** LB-Mike 在 [#2103](https://github.com/ChanMeng666/archlang/pull/2103) 说两边在常见角度上轮廓一致、三个转角的数相同，请我们直接用自己的这份，不必等到 12 月 30 日。余项 [RM9.460](#rm9-460)。

<a id="rm9-425"></a>
### RM9.425 · 3D：靠墙的楼梯不因墙上有窗而多出栏杆（#2068） — `done`（#2109，余项 [RM9.440](#rm9-440)） · P1 · 0.5 日 · opus · 依赖 RM9.418 先合（同改 `mesh/build.ts`）

[报告](https://github.com/ChanMeng666/archlang/issues/2068)，2026-12-23 在 0.13.0 上复现：靠外墙的梯段，墙上有 `sill 900 head 2200` 的窗时，`stair-balustrade-side` 左侧读作 `"open"`，沿整段立一道栏杆；删掉窗后读作 `"wall"`。`solidAt` 只看梯段中点旁的一个点，并把任何洞口都当作敞开。

**要做。** 窗下有墙，仍算靠墙；门和无门的过道仍算敞开。落地窗、窗台低于该处踏步或栏杆高度的窗，写清取法并记账。按楼层高度与踏步高度比较，不只看平面。先看 RM8.6b 的分段栏杆能否让敞开的只是洞口那一段。

**验收。** 报告人的两份方案都读作 `"wall"`；同一位置换成门仍为 `"open"`；窗偏离中点、一段有两扇窗、转角楼梯、镜像各一例。其余方案零差，变的逐条写原因。不给楼梯加语法（那是 [RM9.421](#rm9-421)）。

<a id="rm9-426"></a>
### RM9.426 · 斜墙的 `keep align` 与 `keep offset`（#2059） — `done`（#2207） · P2 · 1–1.5 日 · opus · 依赖无（[RM-D390](rulings.md#rm-d390) 已同意修订 ADR 0033）

[LB-Mike 的请求](https://github.com/ChanMeng666/archlang/issues/2059)，2026-12-23 在 1.75.0 上核对属实：斜墙写 `keep align` 或 `keep offset` 会被拒。他有一条写好的分支，2026-12-23 已请他提 PR。到 2026-12-30 没有动静就由我们做（[RM-D393](rulings.md#rm-d393)）。从 [PS4.9](../plan-soundness/cards.md#fork-editor-evidence) 拆出，那张卡的其余项不变。

**范围。** `align`、`offset` 按墙的法线读，两墙须精确平行。`fixed` 与 `on axis` 照旧拒绝。只核对，不移动墙。同一 PR 修订 ADR 0033。

**验收。** 任一道墙倒过来写，结论相同（PS4.9 记的反例）。差一点不平行的两道墙被拒，不取近似。D4 八种变换结论一致。横平竖直的墙与不写 `keep` 的方案逐字节不变。

**不许。** 加容差角、加 `keep angle`、抬 spec 上限。

<a id="rm9-427"></a>
### RM9.427 · 3D：写了 `ground` 时，室外面与围栏落到室外地面（#2071 第一步） — `done`（设计稿 #2090，实施 #2116；坡地归 [RM9.428](#rm9-428)） · P2 · 先出稿 0.5 日，实施 0.5–1 日 · opus · 依赖 RM9.417、RM9.418、RM9.425、RM9.282、RM9.145、RM9.314、RM9.380、RM9.420 先合（同改 3D 网格）

[请求](https://github.com/ChanMeng666/archlang/issues/2071)，2026-12-23 用已发布的 1.75.0 与 3D 0.13.0 核对属实：报告人的坡地住宅，带 `terrain`、改成 `ground -600`、删掉 `site`，三份 GLB 逐字节相同，室外面顶都在 2300 mm，围栏脚也在 2300 mm。`meta.groundZ` 已读 `ground`（DS12），网格没有用它。

**稿里先定，[RM9.428](#rm9-428) 共用。** 一、哪些面跟着地面走，哪些留在楼层地面：`balcony` 与 `deck` 报告人认为留下，室外楼梯的平台怎样认。二、哪一层的室外面算在地面上，上层的露台不能掉下去。三、门前铺地降到 `ground` 后与门槛的高差照实显示，不补台阶（台阶归 [RM9.410](#rm9-410)）。四、围栏、室外的柱和家具从哪个高度起。五、查看器自带的地面与声明的地面怎样不重叠（条纹见 [RM9.419](#rm9-419)）。

**验收。** 报告人的方案（`datum level 1`，地下室层高 2300，首层地面因此在 2300 mm）改成 `ground -600` 时，跟地面走的面顶在 1700 mm，围栏脚同高，阳台与平台不动。覆盖 `datum level`、地下室、正值 `ground`、上层阳台、重叠的室外面各一例。没有写 `ground` 的方案 GLB 逐字节不变。

**不许。** 改核心、语法、`describe()` 或平面图；为假定的地面补画台阶或挡土墙。

<a id="rm9-428"></a>
### RM9.428 · 3D：画出 `terrain`，室外面和围栏贴着坡走（#2071） — `done`（#2163，余项归 [RM9.440](#rm9-440)） · P2 · 2–3 日 · opus · 依赖 RM9.427

同一请求的主体。今天 `terrain` 只进 `describe()` 的墙埋深，Scene3D 记 `ground-z-terrain-not-read`。坡地上，地下室门前的院子浮在高一层的位置，盖住门。

**要做。** 一、把作者写的三角形照原样画成地面，不重新剖分，有房子的地方开洞，地下室内部不被土填满。二、跟地面走的室外面在三角形的边上切开，再贴到坡面，不能只抬四角。三、围栏、室外的柱与家具从脚下的地面起。四、落在地形之外的部分给出明确的取法，并记账，不外推。五、先算三角形与面的求交次数再动手，设上限并给出可读的拒绝。核心若缺公开字段，按 ADR 0031 提案，不自行读内部模块。

**验收。** 报告人的 `slope.arch`：地下室门露出来，院子与围栏随坡，车道跨折线处取截面不穿出也不悬空，洞口与房子外轮廓一致。平地形、陡坡、部分在地形外、阳台、多边形洞口各一例。不写 `terrain` 的方案逐字节不变。报告人愿意用自家 182 个三角形、约 12% 坡度的车道、挡土墙与室外楼梯试分支。

**不许。** 改语法与 spec；推算挡土墙或土方；把 3D 依赖放进核心。

<a id="rm9-429"></a>
### RM9.429 · 给屋面的新写法腾出 spec 位置：可删文字清单（#1732、#2067） — `done`（#2097，清单已批，见 [RM-D398](rulings.md#rm-d398)） · P2 · 0.5–1 日 · opus · 依赖无

2026-12-23 量得 `spec.llm.md` 为 29,983 个 UTF-16 码元，上限是小于 30,000，只能再加 16 个。[RM9.430](#rm9-430) 的 `dormer` 约需 131。[RM9.207](#rm9-207) 的逐侧值与 `verge` 由已获准的删减 G1–G6 抵付（[RM-D395](rulings.md#rm-d395)），落地后为 29,995，只能再加 4 个。所以这里只替 `dormer` 找位置，从 29,995 算起至少净删 127，不再计 G1–G6。

**要做。** 逐条列出能删的文字：原句、删后的句子、省几个码元、同一事实还写在哪里。只收可证明重复的，或只说怎样画、不影响作者写对的（[RM-D206](rulings.md#rm-d206)）。在 `gen:*` 的模板或来源上试改后量出实数，不手改生成文件。另给 `dormer` 一两种更短的说法，并量数。

**验收。** 清单按风险从低到高排，写明做到第几条够 `dormer` 用。`test/spec-forms.test.ts` 与 spec 漂移测试守着的事实一条不丢。不够就如实说差多少。只交清单与试算，不合并删减，由所有者批准。

**不许。** 抬上限；删掉只在 spec 里写着的规则；运行付费评测。

<a id="rm9-430"></a>
### RM9.430 · 墙身老虎窗：`roof overhang` 的 `dormer` 子句（#2067） — `done`（核心 #2144，3D #2161，余项归 [RM9.440](#rm9-440)） · P2 · 3–4 日 · opus · 依赖无（RM9.314、RM9.207 已合，RM9.429 的清单已批）；`[语法]`

[请求](https://github.com/ChanMeng666/archlang/issues/2067)。今天只能用两片 `roof polygon` 手拼：报告人的四间房，净高一间也量不出，交线要自己算，改一次坡度重算一次。写法、读法和各读者的分工见[设计稿 §6](design/rm9.78-combined-roofs.md)，开卡依据是 [RM-D394](rulings.md#rm-d394)。

**范围。** 只做正面站在外墙上的单坡老虎窗。分两个 PR：一、核心的子句、求交、净高、检查与导出的面，沿用 RM9.314 的求交，方向词与 RM9.207 一致；二、3D 的屋面、侧壁与正面墙，以及屋顶平面图。上一层的 3D 屋面归 [RM9.420](#rm9-420)。

**验收。** 报告人给的数（已复算）：`overhang 500 ridge x pitch 40 eaves 1720 dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2400`，两片屋面在外墙外皮以内 1328 mm、高 2834 mm 处相交。带内净高取两片衬面中较高的一片，与手算一致；故意换成主屋衬面，测试会红。四间房都量得出净高。坐标越界、两数反序、交线落在屋面外、两个老虎窗重叠，都有带位置的诊断。镜像与旋转一致。不写 `dormer` 的方案逐字节不变。报告人愿意用自家实测高度试分支。

**评审余项（#2144，核心）。** 房子同时移动又加长时，沿屋面滑动的老虎窗不被列出（`src/diff-roofs.ts:270-295`；外壳 x 0–9000 变成 1000–10100，`dormer up 2000 6000`，`atMm` 2150 → 1150）：应要求墙有一端没动。`dormersBefore` 与 `dormersAfter` 的说明没提位置不变的老虎窗不列。**3D 部分先做：** 老虎窗侧墙用到 `cheekBoards` 之前，把它的 `cuts` 参数改成必填（`mesh/roof.ts:696`，#2154）。

**不许。** 正面后退的老虎窗、双坡老虎窗、三面相交；抬 spec 上限；未获批准就改 spec。

<a id="rm9-431"></a>
### RM9.431 · 3D：关着的 `slide both` 门是两扇，走看时各退过自己的门边 — `done`（#2125，随 #2116 合） · P2 · 0.5 日 · opus · 依赖 RM9.145（#2096）先合（同改 `mesh/build.ts`）

[#2096](https://github.com/ChanMeng666/archlang/pull/2096) 的卡外发现，2026-12-23 读代码核对：`barn`、`pocket` 写 `slide both` 时，`--doors plan` 建两扇，默认的关门却仍是一整块门板（`packages/archlang-3d/src/mesh/build.ts`）；`leafMotion`（`packages/archlang-3d/src/replay/leaves.ts`）没有 `both` 的分支，走看时整块滑向一侧。

**要做。** 关着的门建成两扇，各宽 `width/2`，在门洞中点相接，厚度、高度与墙内位置不变。`leafMotion` 按扇号让第一扇退过起点门边，第二扇退过终点门边，各走 `width/2`。只动 `packages/archlang-3d`。与 [RM9.417](#rm9-417)、[RM9.418](#rm9-418)、[RM9.425](#rm9-425) 同改 `mesh/build.ts`，错开做。

**验收。** 两种门各一例：关着是两扇、中点相接、合起来与原门板同宽；全开时门洞净空。斜墙与镜像各一例。单扇 `slide left|right`、`double`、`sliding`、`garage` 的动作不变。不含 `slide both` 的方案，Mesh3D 与 GLB 逐字节不变。列出受影响的已发布资产：开卡时仓库里没有 `.arch` 用 `slide both`，预计为零，用 `npm run gen:3d-assets -- --check` 证实。更新 3D 包 CHANGELOG。

**不许。** 改核心、语法或 `describe()`；改 `--doors plan` 的结果；为过关更新关键帧基线。

<a id="rm9-432"></a>

### RM9.432 · 室外入口台阶：`outdoor` 的 `steps` 子句（discussion #1587） — `done`（#2174、#2190、#2200；余项 [RM9.454](#rm9-454)） · P2 · 3 个 PR，共 3.5–4 日 · opus · 依赖无；`[语法]`

按[设计稿](design/entrance-steps.md)与 [RM-D397](rulings.md#rm-d397) 实施。先查重：删减 C1、C2 与[老虎窗清单](design/roof-spec-trims.md)的第 13、10 条是同两处文字，不能算两次。

**要做。** 按稿中 Pull requests 一节分三个 PR：一、子句与平面图；二、高差事实；三、3D 踏步。`rail` 等 spec 有余量再做。稿里“`rail` belongs to `balcony`”一句改为“在各种 `outdoor` 面里只有 `balcony` 收 `rail`”。

**第二个 PR（#2190）** 已连同 #2174 的六条评审余项做完。平台落在另一段台阶脚下时不猜起点高度，写平台自己的标高另开 [RM9.454](#rm9-454)。

**验收。** 稿中每个 PR 的 Accept 一行。不写 `steps` 的方案逐字节不变。PR 里写 `npm run size:embed` 前后的数，不抬任何上限。

<a id="rm9-433"></a>

### RM9.433 · 单层导出与第二进程接手的评审余项（#2086、#2099） — `done`（#2541） · P3 · 0.5–1 日 · sonnet · 依赖无

- `archlang3d build` 单层导出：清单里没写 `--out` 时的文件名；只剩隐藏屋面的一层；楼层序号写成 `Infinity`。
- 编辑器宿主接手：读到结尾的原因与退出码不一致；工具没有输出时 `JSON.parse` 直接抛错；格式检查的先后；`tries` 的说法；补一条“墙没有量”的测试。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。

**余下（#2377）。** 只剩隐藏屋面的一层、读到结尾的原因与退出码、格式检查的先后、`tries` 的说法。

<a id="rm9-434"></a>

### RM9.434 · 安装页、Markdown 插件与演练场的评审余项（#2075、#2076、#2078、#2081） — `done`（#2165） · P3 · 1 日 · sonnet · 依赖无

- 安装页：Windows 换盘符要 `cd /d`；说明 `npx`；macOS 上 `code` 命令要先装；长页目录少测一种情形。
- Markdown 插件：Docusaurus 与 Astro 的说明各补一句；首页到 `/embed` 的链接随 RM9.416 第二个 PR。
- 嵌入页：全语料核对 `<desc>` 等于 `describe().caption`；清理几处已过时的注释；e2e 只挡住 `describe` 那一块。
- 楼层记忆：短链按钮补 `aria-describedby`；从 3D 链接和读不出的链接回来时不丢楼层；两处行为补测试；说法与文档对齐。

**验收。** 每条有测试或改前改后的页面；不成立的写明证据后划掉。演练场三个体积上限不抬。

<a id="rm9-435"></a>

### RM9.435 · 屋面、楼梯与 WoFlV 的评审余项（#2074、#2079、#2084、#2091、#2108、#2113） — `done`（核心 #2166，谷线的 3D 归 [RM9.440](#rm9-440)，新余项归 [RM9.446](#rm9-446)） · P2 · 1–1.5 日 · opus · 依赖无

- **谷线（#2079）：** 1 mm 容差会盖住压在交接处的第三片屋面；单坡翼部的衬面在 y 5533 处穿过主屋（`rise down pitch 10 eaves 2000 ceiling 1100` 对 `ceiling 1340 flat 2240`）；`roof-valleys.ts` 文件头注释。
- **每侧的值（#2108、#2136）：** 两坡衬面相交在墙厚里时，门头提示只说一侧，照做后另一侧仍低（`opening-head.ts:586`；墙厚 400、外框 9000 × 4000、`ridge x pitch 37 eaves 1250 ceiling 1200 up pitch 25 eaves 1400 ceiling 1400`，y 2260 处 200 隔墙上的门写 `head 2350`）；只抬翼部的 `flat` 会让两片衬面不再相接，读数反而更低（`WING_ATTIC`，y 5200 的门写 `head 2300`），提示要说主屋的也得抬；某侧重写公共值；注释过时。
- **`verge`（#2113）：** `roof-sides.test.ts` 里共线点那条测试不会失败；`verge (500)` 没有提示；写错位置只得到通用错误，修法文字没说清只限 `roof overhang … ridge`；`ROOF_CLAUSE_WORDS` 缺 `verge`，编辑器不上色；两处注释过时。
- **阁楼楼梯提示（#2074）：** 告诉读者该改什么；补外框其余三边；诊断条数封顶会盖住真错误；楼梯正在脊下时“挪动”的提示没用；目录漏写衬面开关。
- **矛盾屋面（#2091）：** 只有挑檐的单坡屋面仍被当成交接处（`carried-roof.ts`），约 4.33 m² 没有净高的地面因此被报成未分配。
- **WoFlV（#2084）：** “检查会警告”一句有例外，写明。

**验收。** 每条先有改前失败的测试，不成立的写明证据后划掉。不改语法，不动 spec。

<a id="rm9-436"></a>

### RM9.436 · 比较、锁定与命令行的评审余项（#2073、#2093、#2112、#2118） — `done`（#2147；曲线标注一条归 [RM9.446](#rm9-446)） · P2 · 1 日 · opus · 依赖无

- 构件同时改名和移动时，`impact --lock` 正着报 `moved`、反着报 `vanished`：先看编号是否只在一边。
- 同一编号在两层都有、只有上层变了时，`--lock` 仍算没动（`src/impact.ts`），应说明只查了最低一层。
- 屋面一分为二时，天窗印成 `re-hosted: roof roof_1 → roof roof_1`，应说明旧屋面已没有。
- 屋面比较的内存测试在旧代码上也会过；`withoutImpactRoofs` 没有测试；随机方案里没有屋面。
- `diffPlans` 不比较楼梯，`impact` 只说 `changed`：先量影响，再定要不要比。
- `edges` 屋面的 `slope`、`flat` 用了参数时，编辑器跟不到参数（`src/cursor.ts`）。
- `archlang context --section constructor` 会抛错，加 `--json` 则谎报成功（`src/cli/commands-meta.ts`）。
- 锁定的同一编号只在上层变了的情形见 `src/impact.ts:692`。
- `void … rail` 的边列表不计步，`rail` 后面没写边时错误指到下一行（与楼梯同一写法）。

**验收。** 每条先有改前失败的测试，不成立的写明证据后划掉。没有相关构件的方案逐字节不变。

<a id="rm9-437"></a>

### RM9.437 · 3D：大场地与楼上走看时，重叠的室外面仍可能出条纹 — `done`（#2246；回放的末帧见 [RM9.467](#rm9-467)） · P3 · 0.5–1 日 · opus · 依赖无

审查 #2120 时按相机算出、未在显卡上看过：两面相差 0.5 mm，自由视角在约 85 m 处只剩 2 个深度级，170 m 处剩 1 个；走看时人在楼上（眼高 4.6 m），50 m 外不足 1 个。

**要做。** 先在显卡上复现，看不到就写明后关卡。看得到再在两种做法里选：按重叠次序给每面一个偏移，或把走看的近裁面从 25 mm 提到 50 mm（先证明贴墙时不切掉墙）。

**另有（#2116、#2120）。** 走看的近裁面没有测试；`viewer-camera`、`replay-depth` 两份测试的注释说得比证明的多；场地低于全部构件时，确认地面仍在远裁面以内。

**验收。** 200 × 120 m 场地与楼上视角各一例。默认关键帧与 GLB 不变。

<a id="rm9-438"></a>

### RM9.438 · 洁具互相挡、台面或柜子挡水槽时的净空提示 — `done`（#2160，[RM-D406](rulings.md#rm-d406)，余项 [RM9.446](#rm9-446)） · P2 · 1–1.5 日 · opus · 依赖无

RM9.376 只报家电挡在水槽、洗手盆、马桶前面。其余两类是对紧凑卫生间和 L 形厨房的布置判断，从那张卡拆出来。

**要做。** 先逐张看 #2119 正文表里的 12 处和 `tiny-house` 的 L 形台面，分清真问题和紧凑布置的正常做法，写成表。再定规则。真问题先在公开示例里调整布置，让示例零警告。

**验收。** 新提示不减少现有的摆放建议。金样变动逐项列出，交所有者。改前失败的测试与合格的对照例各一组。

<a id="rm9-439"></a>

### RM9.439 · 3D：阁楼楼板与上层墙端的评审余项，下次 3D 发布之前合（#2107、#2123） — `done`（#2154，余项 [RM9.440](#rm9-440)） · P1 · 0.5–1 日 · opus · 依赖无（RM9.334 已合）

**#2145 已做：** 跨楼板边的烟囱残段；`partOf` 加了索引与计步。

- **（先做，#2107）** 上层墙的端头正对下层墙时，被当成一段搁板：阁楼房间加一道 (3500,0) 到 (3500,5000) 的隔墙，外壳留下约 120 mm 宽、40 mm 深、直到屋面的槽，账本没有记录（`mesh/slab.ts:600`）。跳过上层墙的端边。
- **（先做，#2145）计步没算全：** `pays` 只计墙附近的边（`mesh/slab-cuts.ts:77-90`），`cutUnder` 却拿整个 `slabAbove` 逐边走（`mesh/build.ts:1208`、`slab.ts:483-489`、`:523-528`）。复现设想：二层无墙，一个梳形房间有 300 个高低不同的齿；一层 300 段短墙，`height 4000`，各跨房间下边。估约 100 秒且不拒绝，没有实跑。照 `mesh/proud.ts:209-226` 只传附近的多边形，留吸附余量，框的扫描也计步。改好以前，`packages/archlang-3d/CHANGELOG.md:54` 的“The work has a limit now”说过头，一并改正。
- 上限的测试只问恒真的事（`test/slab-cut.test.ts`），改为数 `cutUnder` 收到的边。账本行没说是因为上限（`build.ts:1221-1231`）。`coveredBy`（`:1202`）与 `clearOf`（`:1309`）没有上限。天窗写 `status existing` 时的行为没有测试固定。
- 两个相连烟道的第二个可能只有三面；沿同一条线的边不计为交叉（`mesh/slab.ts:414`）；`slabHere` 读的是声明的楼板。
- 封板每块都把整道主墙切一次，随转角数平方增长且不计费（`mesh/roof.ts:750`）；切割被拒时读成“什么也没有”，`left_open` 不增加（#2115 审查交给 #2123，先核对是否已修）。
- 未证实：两片 `roof polygon` 合起来才盖住上层房间、同层另有轮廓屋面时，楼板可能不切。只有一片时 `main` 上也这样。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。没有相关构件的方案 GLB 逐字节不变。

<a id="rm9-440"></a>

### RM9.440 · 3D：墙顶、屋面窗、老虎窗与楼梯栏杆的评审余项（#2107、#2109、#2111、#2154、#2161、#2163） — `done`（#2181、#2195；余下四条与新发现见 [RM9.467](#rm9-467)） · P2 · 1 日 · opus · 依赖无（RM9.439 已合）；与 RM9.420（#2170）同改 `mesh/`，在它之后

- **第一部分（#2181，已合）：** 墙顶四条；转角细柱；相连的烟道；计步；超过上限时的账本；包更新日志的说法。
- **仍没有上限：** 把墙的外轮廓切成矩形（`rectsOf`），随轮廓自身转角数的平方增长。
- **#2181 顺带发现：** 缺了共用一侧的烟囱，只在点正好落在相邻烟囱的边上时才认得出，转了非直角时可能认不出（推测，没有实跑）；上层之下拆除的墙伸进楼板 200 mm，与以前相同。
- **没有上限（#2200 的审查，`main` 上也这样）：** `mesh/site-ground.ts` 的 `dugUnder`，2,000 个室外面要 5.4 秒。
- **屋面窗（#2111）：** 烟囱立在窗里却没有在屋面开洞时，框与玻璃仍在，账本没有这扇窗，更新日志的说法相反；窗没有做出来时，默认框的记录还在；因重叠省略的窗，另一扇去掉后不恢复；README 没有列全省略的情形；两处缺测试。
- **栏杆（#2109）：** 墙写的 `height` 等于层高时，最后几级旁仍可能多出栏杆；矮墙没有洞口时一律算墙，有洞口时算敞开；判断洞口时没用被屋面切过的墙顶；扇形踏步平台只按最低一级判断。
- **转角的细柱（#2181 余下）：** 两段厚度不同的上层墙以 90 度以外的角相接时，细柱可能还在。
- 据 #2154 的说明（#2181 没有重跑）：两片 `roof polygon` 合起来才盖住上层房间时，楼板不切。
- **谷线的 3D（#2115）：** 主屋转角落在翼部檐口线与翼墙之间时，矮主墙（`height 1250`，墙环自 x 3700）在封板旁敞着，账本没有记录；封板先于墙结束时，矮墙上留下最多 100 mm 的三角；`CarriedRoof.planes` 的注释过时；翼部没有带到上层时的阁楼烟囱。（#2115 的几条先核对 #2161 是否已顺带修好）
- **老虎窗（#2161）：** 侧面止在翼部檐口线上、而**翼部**屋面较高时，侧面敞着且账本没有记录：`mesh/roof.ts` 的 `sidesLeft` 把翼部当成较低的一片。外框 9000 x 7000，翼部 `(6000,7000) (9000,7000) (9000,10000) (6000,10000)`，墙都厚 300；`roof overhang 500 wall shell ridge x pitch 40 eaves 1720 dormer down 1000 5350 eaves 2100 pitch 10` 与 `roof overhang 500 wall wg ridge y pitch 40 eaves 3000`；x 5350、y 约 6577 至 6850 处有约 230 至 280 mm 高的缝。应对调两者，在两片相交处分开；做不出封板时计入 `left_open`。
- 老虎窗其余：`dormerWork` 只数切口上方的老虎窗，洞口装饰条还要多出约 110 mm；封闭烟囱的烟道里有一块 25 mm 侧板；房间有轮廓后，`mesh/solids.ts` 的 `under-slope` 范围可能报大。
- **坡地（#2163，推测，早于该 PR）：** 长围栏穿过有几千个转角的露台时，每道横杆的工作量约为转角数的平方。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。

<a id="rm9-441"></a>

### RM9.441 · DXF 收件方与自由尺寸两份脚本的评审余项（#2135、#2138） — `done`（#2162） · P3 · 0.5 日 · sonnet · 依赖无

- **网页说法：** `docs-site/text-to-dxf-floor-plan.md` 里“收件方能在内存里改”要写成 ezdxf 能改，并说明没有查过在 CAD 软件里保存。
- **DXF 脚本：** 改动后读回的是同一个对象，应当先存盘、重读再比；没有拿损坏的文件试过交叉核对；传文件的模式没有测试；README 的命令只适用于 POSIX；没有块名的尺寸可能抛错。
- **自由尺寸脚本：** 柱中心没算作另一个可能的对象；改前文件的路径写错时，只说“没有改前稿”，没说是哪个路径。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。

<a id="rm9-442"></a>

### RM9.442 · 演练场部署后，`/` 或 `/embed.html` 有一段时间是 404 — `done`（#2146） · P1 · 0.5 日 · opus · 依赖无

2026-12-16 到 23 日的部署检查里有六次因此变红（Deploy 运行 49788607488、50260749184、50500459545、50653919074、50671785294、51296924647）：六次尝试、前后约 30 秒都是 404，其余路径同时正常。2026-12-23 那次约 70 秒后已恢复，没有人动过。`/embed.html` 嵌在别人的网页里，访客这时会看到空框。

**原因（#2146，由 953 次部署的日志推断，未在失败当时抓到）。** 缺的多半是页面点名的脚本：每个版本只带自己的脚本，部署后几秒里新旧两版同时应答，旧页面会向新版要已经没有的文件。检查读页面后也取这个脚本，报错却只写了页面地址。脚本没变的部署从未因此失败。

**要做。** 先找原因，不先加长重试：部署期间逐秒记下两个地址的状态、`cf-cache-status`、`age` 与 `cf-ray`，分清是新版本还没传到、改写规则晚到，还是 404 被缓存。再选能让访客看不到 404 的做法，例如分步放量，或入口不靠改写规则。

**合并之后。** 下一次换了脚本的部署，全程运行 `scripts/probe-deploy.mjs`；连续几次没有 404 才关卡。回滚要退两个版本。

**第一次（2026-12-23，Deploy 运行 51316708355，两个页面的脚本都换了）。** 过渡版本铺开时，`settle` 有 13 次读到缺文件，96 秒后才算稳定，也就是约 50 秒内仍有缺失，比日志里最长的 26.5 秒更久，离 120 秒的上限不远。随后新页面 3 秒到位，检查全过。从新西兰节点每秒记录一次，没有一次非 200。

**第二次（同日，运行 51319338060，脚本也都换了）。** `settle` 只有 1 次读到缺文件，检查全过；七分钟 1,680 次请求没有一次非 200。再看几次用时，若碰到上限，先查上限后会怎样，再定数。

**再一次（同日，运行 51387659658，#2199）。** `settle` 有 5 次读到缺文件，用时 68 秒；随后两个页面与新版一致，脚本都是 200。下一次（运行 51391892543，#2201）2 次、54 秒，也全过。再下一次（运行 51405589361，#2214）6 次、78 秒，也全过。此后三次（运行 51412048219、51416506186、51421046966）也全过，最后一次用时 50 秒。用时最长 96 秒，没有碰到 120 秒的上限，关卡。

**验收。** 有部署期间改前与改后的记录。连续几次部署没有 404；检查的次数与判断不放宽。`/embed.html` 仍直接返回 200，不跳转。

<a id="rm9-443"></a>

### RM9.443 · 演练场缺失的 `/assets/*` 回 404 时不许浏览器保存 — `done`（#2150） · P1 · 0.5 日 · opus · 依赖 RM9.442（#2146）先合

今天这种 404 带着 `cache-control: public, max-age=31536000, immutable`：`_headers` 只看路径，不看状态。浏览器碰上一次，网站恢复后仍可能一直用它。按 [RM-D403](rulings.md#rm-d403) 改，ADR 0034 的修订写在同一个 PR。

**验收。** 缺失的 `/assets/*` 仍是 404，带 `no-store`；存在的文件，状态、响应头与内容逐项不变；短链接与其余路径不变。每条都有改前失败或两边对照的测试。

<a id="rm9-444"></a>

### RM9.444 · 文档站部署后也可能缺脚本，而检查看不到（#2146） — `done`（#2189、#2205；缓存头见 [RM9.459](#rm9-459)） · P1 · 0.5 日 · opus · 依赖 RM9.442 合并并看过几次部署

文档站的脚本同样带哈希，部署同样一步完成，检查却一个脚本也不取。先从部署期间的记录证明有没有同样的缺口；有再套用 RM9.442 的两步部署，没有就只给检查补上取脚本。

**同一份评审的其余余项（演练场）：** 只改网页、Worker 或例图页的部署，分不清新旧两版；新版迟迟不出现时，后面的检查整个跳过；`playground/public/_headers:88` 的策略哪天从只报告改为强制时，要记得两步部署。

**第一次（2026-12-23，运行 51387659658）。** 文档站取页面与脚本共 12 次，都是第一次就 200。演练场的新检查也通过。

**第二次抓到缺口（同日，运行 51391892543，#2201）。** 部署后检查先读到旧版首页，它点名的 `app.ZKakIM__.js` 六次、前后约 25 秒都是 404，`index.md.B013GC15.lean.js` 到第五次才 200；30 秒后 `/showcase` 已是新版，全部 200。约五分钟后再看，两个页面和它们的脚本都是 200。所以文档站也有旧页面找不到旧脚本的一段时间，这次部署因此变红。

**做法（#2205）。** 两步部署：过渡版本同时带新旧两版的脚本，确认新文件都到位后才换页面。检查的次数与判断没有放宽。

**验收。** 有部署期间的记录；检查会取页面点名的脚本；次数与判断不放宽。演练场两条各有一条改前失败的测试：只改网页的部署分得清新旧；新版不出现时，检查照跑并报红。

**第三次（同日，运行 51405589361，#2214，仍是一步部署）。** 又先读到旧版首页（缓存命中）。它点名的旧 `theme` 脚本前两次、旧 `app` 脚本第一次是 404，5 到 10 秒后都是 200，检查通过。`/showcase` 已是新版，脚本都是 200。

**第四次（同日，运行 51412048219，#2216，最后一次一步部署）。** 这次先读到的是新版首页，它点名的两个新脚本（本次刚上传）5 到 10 秒内是 404，随后恢复。所以两种缺口都有：旧页面找不到旧脚本，新页面的脚本也可能还没到。

**两步部署之后。** 头两次（运行 51416506186、51421046966）各带上 26 与 16 个旧脚本，等 66 与 56 秒，随后 12 次读取都是第一次就 200，没有 404。

<a id="rm9-445"></a>

### RM9.445 · 演练场：房间卡片与视图动画的评审余项（#2088、#2150） — `done`（#2242） · P3 · 0.25 日 · sonnet · 依赖无

- **已修（2026-12-24，#2167；静态比对脚本由 #2177 修：说明改正，清单补上缺失的 `/assets/` 文件，比对没有实跑）：** 动画没完就切走图；倍数已到头再按 + 或 −；动画刚开始就被折返。三种情况浏览器都不报“结束”，动画的类留在舞台上，画面本身是对的。现在设定位置后就问浏览器有没有在动，被取消时也收尾（`playground/src/pan-zoom.ts`）。
- 房间卡片没有 `max-height` 和 `overflow`（`playground/src/styles/panels.css:332`）：手机横放、编辑状态、多层方案时，估计最后一个按钮够不到（#2167 评审，按样式推算，没有实测）。`playground/src/pan-zoom.ts:145` 的注释仍写 `overflow:hidden`。

**验收。** 横放的手机上能按到房间卡片的最后一个按钮。

<a id="rm9-446"></a>

### RM9.446 · 净空、净高、楼梯提示与曲线标注的评审余项（#2160、#2166、#2147） — `done`（#2182，余项 [RM9.449](#rm9-449)、[RM9.450](#rm9-450)） · P2 · 0.5–1 日 · opus · 依赖无（RM9.435、RM9.438 已合）

- **工作量：** `src/lint/clearance-measure.ts:490-493` 对每个坐便器都重建一次 `wcWorld`，洁具很多时按四次方长。做法见 #2160 第二轮评审：每个正面只算一次并合起来的遮挡，把 `basin` 换成 `wc`。先给绘图预算允许的最坏一张图计时：要跑几分钟就升为 P1。
- **净高档：** 单坡翼部的 `ceiling` 写 1253 会接上主屋，写 1254 不会，约 4.7 m² 因此换净高档；双坡翼部也这样。先定应有的读法，再改。例图与数见 #2166 评审末段。
- **楼梯提示（#2166）：** `levelReach` 量到墙中线，说“转得下”的楼梯可能伸进墙里半个墙厚；L 形楼梯的“挪动”只查了梯段顶端的宽度（推测）。
- **门头提示（#2166，推测）：** `W_OPENING_ABOVE_ROOF` 没说，把相连翼部的 `eaves` 抬到主屋脊高会让两片屋面分开。
- 曲线标注：文档写明只在同一构件里配对、镜像时两条都留；小数逗号时手写与自动的不相配；文件头注释。

**验收。** 工作量有计数测试：洁具加倍，工作量不超过四倍。净高一条有改前失败的测试，手算写进 PR；`describe()` 对语料的输出若会动，先停下问。其余各条也先有改前失败的测试；不成立的写明证据后划掉。

<a id="rm9-447"></a>

### RM9.447 · 给语言说明和演练场首次加载腾地方 — `done`（#2187、#2191） · P2 · 0.5–1 日 · opus · 依赖无

开卡时 `spec.llm.md` 有 29,998 个字符，须少于 30,000；演练场首次加载约剩 1.6 KB（#2174 评审）。#2187 之后，前者为 29,252，后者余 3,188 字节。入口台阶余下的 PR 都要用。

**要做。** `spec.llm.md` 只删重复的说法，逐条列出删了什么、规则还写在哪里；先查[老虎窗清单](design/roof-spec-trims.md)和[台阶稿](design/entrance-steps.md)的 C1、C2，不把同一处算两次。首次加载先量各模块的大小，再挑能晚些载入的。

**第二部分（单独 PR）。** 修法文字那一块（约 24.9 KB gzip，只有“Copy for LLM”和聊天链接改为复制时用到）等首次绘图完成、浏览器空闲时再载入；省流量或 2g 时，等悬停、聚焦或按下再载入。载入后仍能离线使用。按得早于载入完成时，仍须能写剪贴板，要有 Safari 引擎的测试。做法见 #2187 的说明，选项 1。

**不许。** 抬任何上限；删规则或例子里唯一的写法；改 `compile()`、`describe()`、`lint()` 的输出。

**结果。** `firstUsePathBudget` 按 [RM-D83](rulings.md#rm-d83) 从 459,000 降到 443,000 字节，其余上限没动。

**验收。** PR 里写两处改前改后的数。删减清单先交协调会话看过再合。

<a id="rm9-448"></a>

### RM9.448 · 3D：带坡度的 `roof polygon` 作用于上一层的评审余项（#2170） — `done`（#2283、#2296） · P3 · 0.5–1 日 · opus · 依赖无（RM9.440 已合）

- `roof overhang` 与多边形屋面相邻时，`givesWay` 只比较多边形，约 750 mm 敞着（#2170 之前也这样）。
- 两道 900 mm 长矮墙与较短山墙之间、没画 `room` 的阁楼地面，被当成露台。
- 屋顶露台没写 `outdoor` 时的读法。
- 同一道墙上有两片脊向不同的屋面。
- 山墙由两片 `rise` 多边形拼成、哪片都没有盖住整个房间时，两片都不起作用。
- 屋面与墙搭接的窄条里，楼板与多边形相交。
- 规律测试里的 `MOVED` 只用 `not.toBe`，应写明移到了哪里。
- 上限偏谨慎：900 个房间配 200 片屋面时多边形不再起作用，账本有记录。先看能不能省工作量，不抬上限。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。没有相关构件的方案 GLB 逐字节不变。

**余项**见 [RM9.493](#rm9-493)。

<a id="rm9-449"></a>

### RM9.449 · 洁具与家具检查里没有计费的循环 — `done`（#2197） · P1 · 0.5–1 日 · opus · 依赖 RM9.446（#2182）先合

`compile()` 与 `lint()` 对任何输入都要有界，这两处的工作量还没有计步：`collisionHint`（`src/lint/rules/furniture.ts:433`）随件数的三次方增长，`wcSideClearance`（`src/lint/rules/clearances.ts:86`）随平方增长。#2182 正文的两张图改后仍要约 20 秒和 15 秒。

**要做。** 先在 `main` 上重放那两张图，再给两处计费，或只看附近的件。计费要在动手算之前。

**不许。** 抬 `MAX_EVAL_STEPS` 或绘图预算；让现有公开示例的 `lint()` 结果变动。

**验收。** 用计数测试证明工作量，不用时间断言；两张图改前改后的用时写进 PR。

**余下（归所有者）。** 两条洁具规则的步数没有计入 `reroll()` 的预算（量到一个候选最多约 610 万步）；计入会移动锁定的步数。

<a id="rm9-450"></a>

### RM9.450 · 楼梯、翼部衬面与门头提示的评审余项（#2182、#2179、#2166） — `done`（#2196） · P2 · 0.5–1 日 · opus · 依赖 RM9.446（#2182）先合

- **转向提示：** 单坡屋面下（26 度例，见 #2182 评审）照“转向”做，会没有平台的位置（`W_STAIR_NO_LANDING`，`main` 上也这样）。
- **翼部衬面：** 单坡翼部的 `ceiling` 写 1254 就接不上主屋，没有任何说明。读数已定不改（[RM-D407](rulings.md#rm-d407)），只补解释；算式见 #2182 正文。
- **门头提示（#2166，推测）：** 没说把相连翼部的 `eaves` 抬到主屋脊高会让两片屋面分开。
- `plan-json/to-json.ts` 的 `ID_AUTHORED_KINDS` 没有列 `opening`（#2179）。`outdoor` 同样没有列，移到 [RM9.336](#rm9-336)。
- 缺一条“墙是次近障碍”的测试（#2182）。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。净高读数不变。

**已知局限（#2196）。** `ceiling` 的提示只复核门窗；衬面降得多时可能碰到别的规则，例如那一翼下面楼梯的净高。

<a id="rm9-451"></a>

### RM9.451 · 坡屋面剖面与立面（一）：图上的说明说真话 — `done`（#2274） · P1 · 0.5 日 · opus · 依赖无（RM9.440 已合）

按[设计稿](design/sloped-roof-in-sections.md)的 PR 1，只改文字，W3 先做。

- **W3：** 屋面窗没有画，图上和命令行都不说。这是读者自己看不出来的一处。
- **W1：** 墙被截到屋面最低处，图上却说它止在屋面；要写成“止在坡屋面或上面的楼板”，不写没有东西止住的高度。
- **W2：** 山墙写成“没有画”，不写“在屋面里面”。

**锁定结果（[RM-D411](rulings.md#rm-d411)，所有者 2026-12-24）。** `gable-cottage`、`veranda`、`mono-canopy` 三张图可因画屋面而更新，新旧值写进 PR。本卡只因改文字动前两张的图纸结果，[RM9.452](#rm9-452) 会动三张。

**验收。** W1 至 W3 的方案各有改前失败的测试；没有坡屋面的方案逐字节不变。

<a id="rm9-452"></a>

### RM9.452 · 坡屋面剖面与立面（二）：画出屋面和屋面下的墙 — `done`（#2280） · P2 · 2–3 日 · opus · 依赖 RM9.451

按[设计稿](design/sloped-roof-in-sections.md)的 PR 2：墙顶随坡、从网格取带烟囱与窗洞的屋面、判断两件斜的实体是否真的相交、把断开的截线接上，并在图上写明假定的 150 mm 屋面厚度。超过 `MAX_VIEW_LOOKS` 时照今天的样子画并多写一句，上限不抬（[RM-D407](rulings.md#rm-d407)）。W1 的画法与 W4 在此了结，[RM9.295](#rm9-295) 的射线核对一并做。

**验收。** 稿中 PR 2 的 Accept 各行。今天能画的方案不会变成拒绝；没有坡屋面的方案两种视图 SHA-256 不变；计入的工作量不少于实际做的。

<a id="rm9-453"></a>

### RM9.453 · 坡屋面剖面与立面（三）：老虎窗侧面、楼板斜边与屋面窗 — `done`（#2309） · P2 · 1 日 · opus · 依赖 RM9.452

按[设计稿](design/sloped-roof-in-sections.md)的 PR 3。衬面在剖面里画成一条细线（[RM-D412](rulings.md#rm-d412)），不在本卡；它是 [RM9.315](#rm9-315) 的前置，随那张卡做。

**验收。** 方案 D 在北立面里两侧封闭；方案 H 的楼板止在 1552；屋面窗四角落在坡面上。

<a id="rm9-454"></a>

### RM9.454 · 室外平台自己的标高（#2190、#2200 余项） — `parked`（设计稿已写，等有人要） · P2 · 先出设计稿，0.5 日 · opus · 依赖 RM9.432；`[语法]`

**2026-12-30 复核。** [#2693](https://github.com/ChanMeng666/archlang/issues/2693) 要的是同层室内高差，已归 [RM9.796](#rm9-796)。[室外台阶测试](../../../test/outdoor-steps-height.test.ts) 仍保留 `start-unknown`。等室外连续两跑或独立低平台的实稿。

两段台阶中间的平台不在楼层地面上，语言里没有办法写它的标高。现在这种台阶没有 `drop` 时报 `drop_omitted: "start-unknown"`，写了 `drop` 也没有 `foot_level`；没有别的台阶碰到的低平台仍按楼层地面算，要作者写 `drop`。3D 里，连着两段台阶时第二个平台因此画得偏高（#2200）。

**先查有没有人要用。** 没有外部用户提过，就停在设计稿。先量 `spec.llm.md` 的余量。

**验收。** 稿里有两段台阶的例子，手算每一级的标高；不写新词的方案逐字节不变。

**设计稿（[#2235](https://github.com/ChanMeng666/archlang/pull/2235)）。** 没有外部用户提过连着的两段台阶。两段台阶相连的情况不必加新词：标高可以从落在平台上的那段台阶所写的 `drop` 推出来；没有台阶碰到的低平台仍要新词。按本卡停在设计稿。稿外还发现两处，重开时一并看：没写 `steps` 的低一级平台读不到标高；带 `steps up` 通向露台的平台，`foot_level` 读得过高。

<a id="rm9-455"></a>

### RM9.455 · 房间锁漏掉与标签同时发生的变化（#2202 的审查） — `done`（#2215，取代 #2206） · P1 · 0.5 日 · opus · 依赖无

房间同时改了标签和地面的 `origin` 时，`impact --lock` 报“未变”；去掉标签就正确报“改变”。`main`（`b6e28c323`）上复现，`p` 由 3000 改为 3200，锁 `b`：

```
plan "E" {
  let p = 3000
  room id=r at (0,0) size p x 4000
  room id=b at (0,5000) size 6000x6000 label "{p}" floor boards 100 x 2000 origin (p,5000)
}
```

**原因。** `changed[]` 里这一行是 `relabeled`，`src/lock.ts:195` 遇到它就只再比房间边界，别的变化都放过。

**验收。** 标签变不变都不影响锁对其余变化的结论，每类可锁的元素各一例；只改标签时锁的结论不变。没有标签变化的比较逐字节不变。修好后，`EditRequest.lock` 的说明“its outline only”要写上地面也算在内（#2202 的审查）。

<a id="rm9-456"></a>

### RM9.456 · `describe()` 的房间相邻计量只按楼层封顶（#2211 余项） — `done`（#2227） · P2 · 0.5 日 · opus · 依赖无

六层、每层 91 间圆房用 28,321,020 步、约 3.3 秒：每层各有上限，整张图没有总数，楼层越多越久。

**要做。** 照 #2211 给分析加总数的做法，给相邻计量也加整张图的总数。上限不抬；定新的总数前先量现有例图用多少。同样只按楼层封顶的还有标注、楼梯与墙面（`MAX_ANNOTATION_WORK`、`MAX_STAIR_WORK` 等，#2211 的说明），一并量，值得才改。

**验收。** 楼层加倍时工作量不再随之加倍，由计数测试保证；语料的 `describe()` 逐字节不变；超过总数时写明没有量完。

**余项（评审 #2223、#2227 时发现）。** 整张图超限时，提示仍建议“选这一层看”，其实选了也是空的。改这句提示即可，记在 [RM9.458](#rm9-458)。

<a id="rm9-457"></a>

### RM9.457 · 净高图层给大量没写标签的同样房间起名太慢（#2213 余项） — `done`（#2227） · P2 · 0.5 日 · opus · 依赖无

十层、每层 4,999 间没有标签的同样房间要 65 秒：起名时按名次互相比较，而提示的条数上限在起名之后才生效。

**要做。** 先截断再起名，或把比较计入步数。

**验收。** 房间数加倍，工作量不超过约两倍，由计数测试保证；现有例图的提示逐字节不变。

<a id="rm9-458"></a>

### RM9.458 · 改图与依赖工具的评审余项（#2204、#2212、#2215） — `done`（#2226、#2231、#2286） · P2 · 0.5–1 日 · opus · 依赖无

- **编辑器改名（#2204）：** `let n = 4` 与 `winders n`，改 `n` 的名字只改到 `let`，方案随即编译不过。
- **`strip` 里的房间（#2212）：** `depends` 里它的 `on` 与 `params` 总是空的，`size` 读到的参数也不列；`impact` 说不出原因，`edit` 拒绝那个参数。
- **`impact` 的改动清单（#2215）：** 房间同时换了标签和地面时，`changed[]` 只写 `relabeled`，依赖它的元素也不会标成 `held`。锁已由 RM9.455 修好，这里没有。会改报告文字，写进更新日志。
- **墙的小位移（#2218）：** 墙移动不超过 10 mm 又同时改厚度，`impact` 的那一行只写厚度，`edit` 因此接受。
- **`W_STAIR_TOO_STEEP`（#2204，推测）：** 中间有扇形踏步平台、几段梯段都太短时，信息里的数没有算平台上的踏面，写得偏高。

**验收。** 每条先有改前失败的测试；不成立的写明证据后划掉。

**余下（2026-12-24）。** (1) `strip` 里的房间依赖谁：已由 #2231 补上，锁定值按 [RM-D415](rulings.md#rm-d415) 更新。(2) 整张图超限（`plan-budget`，#2227）时，提示不再建议“选这一层看”（#2223）。(3) 移动或改尺寸的房间同时改了标签时，`impact` 不提标签（#2226）。(4) 5,000 个房间用 `right-of` 连成一串时，`impact` 约 13 秒（#2226）。(5) 共用的说明对演练场读者讲 `--level`，对命令行读者讲演练场（#2223 的审查）。(2)–(5) 已随 #2286 做完。

**线上核对（2026-12-24）。** 托管端的 `edit` 读 61,731 字节、1,390 间房用 `right-of` 连成一串的方案，1.76 秒答复；之前同类方案会被 Cloudflare 中止（1102）。`impact` 的回复不设上限（[RM-D427](rulings.md#rm-d427)）。

<a id="rm9-459"></a>

### RM9.459 · 文档站取不到脚本的 404 会被浏览器保存一年 — `done`（#2287） · P2 · 0.5 日 · opus · 依赖 RM9.444

静态的文档站 Worker 对缺失的脚本也回一年的 `immutable` 缓存头，碰上一次的访客可能一直取到这个失败。演练场已按 [RM-D403](rulings.md#rm-d403) 改掉。有了两步部署，碰上的机会已经很小。

**已批准（[RM-D413](rulings.md#rm-d413)）。** 给文档站的 Worker 加一小段脚本，只处理脚本找不到的回应（[#2205 的选项 A](https://github.com/ChanMeng666/archlang/pull/2205#issuecomment-8002223418)）；根指令、ADR 0019 与 ADR 0034 的相应文字同一个 PR 改。

**验收。** 缺失的脚本仍是 404，带 `no-store`；存在的文件，状态、响应头与内容不变。

<a id="rm9-460"></a>

### RM9.460 · `bbox_outer` 与斜接后的墙角对不上（#2103 余项） — `done`（#2271） · P2 · 0.5 日 · opus · 依赖无（RM9.424 已合）

两道墙的转角按斜接画之后，`bbox_outer` 仍按方头的墙端算，与画出来的轮廓对不上：直角时每个转角差两墙厚度差的一半（#2103 的例子：300 与 200、300 与 230 两角合计 85 mm）。

**要做。** 按 #2103 正文列出的读数逐条核对，改成从画出的轮廓取。先查谁在读 `bbox_outer`；会动现有例图的 `describe()` 就先停下问。

**验收。** 直角、锐角与两墙不同厚各一例，手算写进 PR。

<a id="rm9-461"></a>

### RM9.461 · 老虎窗止于翼楼屋面下时，天沟全部消失且没有提示（#2067） — `done`（#2238） · P1 · 1 日 · opus · 依赖无

[SunboX 复测](https://github.com/ChanMeng666/archlang/issues/2067#issuecomment-8007616843)的第 1 例（`main` 7edd65b6）。老虎窗写到 x 4850，末端 200 mm 落在翼楼屋面下，翼楼与主屋面之间一条天沟都不建：翼楼屋面停在 y 4325（写到 4645 时是 6172），浴室 2 m 以上读 10.28 m²（写到 4645 时 12.54），门 `d3` 被截到 1570 mm。`lint` 与 `assumptions` 都没说。

**要做。** 老虎窗的末端可以落在翼楼屋面下，其余天沟照建，相交处取两片屋面较高者。确实建不出的相交必须有提示，不许静默给出错的净高。

**验收。** 报告里的表逐行对上；翼楼在左、在右、老虎窗穿过整个翼楼、两侧各一个翼楼、镜像与旋转各一例；没有老虎窗的方案输出逐字节不变。二维与 3D 读数一致。

<a id="rm9-462"></a>

### RM9.462 · 屋顶平面图：按每条边比较，并画出不碰任何东西的外墙（#1734） — `done`（#2240） · P1 · 1 日 · opus · 依赖无

[SunboX 复测](https://github.com/ChanMeng666/archlang/issues/1734#issuecomment-8007598529)并附补丁，说可以随意使用；采用它的提交要给对方署名。

1. **画错，先修。** 外墙的一条边什么都不碰时不画：没写屋面的独立棚屋整个从图上消失，也没有说明。1.75.0 就这样。
2. **仍被拒。** 对方的整栋房子要 5,716,486 次比较，上限 2,000,000。约 87 % 来自外墙每条边都和整圈外框碰到的东西比。只和这条边自己的范围碰到的比，对方量得 808,106 次。上限不动。

**验收。** 报告里的方案都在上限内（对方的房子没有原文，用近似例子并写明）；仓库里带屋面的方案，除补画的外墙外逐字节不变；“超限就拒绝”另找一个仍超限的方案守住。变了的计数逐条列原因。测试方案“Narrow strip”补画后要从 1:50 改到 1:100，标签 +3.000 放不下：先看图、提办法，写 NEED-DECISION，不自行改断言。

<a id="rm9-463"></a>

### RM9.463 · 老虎窗高过阁楼地面时，整个阁楼不再读主屋面（#2067） — `done`（#2239） · P2 · 1.5 日 · opus · 依赖无，与 [RM9.461](#rm9-461) 可能碰同一处

同一条评论的第 2 例。老虎窗屋面到 2926 mm，阁楼地面在 2600 mm：阁楼山墙直上到 4500 mm、穿出屋面，顶上多一片平屋面，净高不量（`roof-not-carried`）。没有老虎窗时山墙止于 4633 mm，净高 3.79 / 20.74 / 10.27 m²。`assumptions` 说明了这一点，但对方认为会常碰到。

**要做。** 阁楼在老虎窗以外读主屋面，以内读老虎窗的屋面。先查清要动哪些文件，超过约 1.5 日先出拆分说明。

**验收。** 报告里的第 2 张表逐行对上；老虎窗低于、恰在阁楼地面、两个老虎窗各一例；没有老虎窗的方案逐字节不变。

<a id="rm9-464"></a>

### RM9.464 · 平屋面写不了高度，整层平顶的写法被拒（#2062、#1732） — `done`（#2247、#2301） · P3 · 1–2 日 · opus · 依赖无；`[语法]`

SunboX 复测时提的两处。(1) [#2062](https://github.com/ChanMeng666/archlang/issues/2062#issuecomment-8007601540)：女儿墙后的平屋面落在层高处，写不了别的高度；对方现在用 `rise up pitch 1 eaves 3700`。这是文档写明的行为，不是缺陷。(2) [#1732](https://github.com/ChanMeng666/archlang/issues/1732)：`ceiling 2240 flat 2240` 被 `E_ROOF_CEILING` 拒绝，写 2239 就可以；对方说这条不重要。

**要做。** 设计稿比较写法，算好 `spec.llm.md` 的字数；第 (2) 处若只是放宽相等，可单独先做。新语法等所有者看过再实施。

**所有者已定（[RM-D416](rulings.md#rm-d416)）。** 写法 A：`roof polygon … eaves <mm>`，高度是屋面板的顶面。实施照设计稿的 “Who must change”，并去掉设计稿里 “For the owner” 的两问。

<a id="rm9-465"></a>

### RM9.465 · 几片 `roof polygon` 合起来盖住一个房间时也应算数（#2065） — `done`（#2283） · P2 · 1 日 · opus · 依赖无（RM9.440 已合），与 RM9.448 同组

[SunboX 复测](https://github.com/ChanMeng666/archlang/issues/2065)：阁楼一个房间在两片 `roof polygon` 下，哪一片都没盖满它，山墙就止于 4500 mm，顶上多一片平屋面；每片下各画一个房间则止于 3889 mm，与 `roof overhang` 一致。README 写明了要盖满一个房间，对方可以拆房间，但希望能合起来算。

**验收。** 对方附的 `attic-two-polygons.arch` 不拆房间时，读数与拆开时一致；两片之间留缝、相互重叠各一例；只有一片的方案不变。

<a id="rm9-466"></a>

### RM9.466 · 3D 里裸地与查看器地面颜色太近（#2071） — `done`（#2249） · P3 · 0.5 日 · sonnet · 依赖无

[SunboX 复测坡地](https://github.com/ChanMeng666/archlang/issues/2071)时说整体很好，只是裸地与查看器的地面几乎同色，看不出地块到哪里为止。对方说不重要。

**要做。** 渲染两三种办法（换一点颜色、边界一条细线）并看过图再选。会动 3D 关键帧基线，按 `.claude/rules/archlang-3d.md` 的规则做。

<a id="rm9-467"></a>

### RM9.467 · 收尾批次的评审余项（各条后注明来源 PR） — `done`（#2312，DXF 说明一条在 #2341） · P3 · 1–1.5 日 · opus · 依赖无

- **翼楼与主屋一样高时（#2195）：** 核心不把两片屋面接上；主墙矮时，3D 会留下最高 186 mm 的口子，账本没有记录。
- **屋面按写法各读各的（#2238）：** 翼楼屋脊与主屋一样高、交界处还有第三片屋面、几个翼楼互相重叠，这三种都不接，`describe` 也不说；目前只写在 `docs/analysis.md`。
- **RM9.440 留下的四条：** 墙的外轮廓切矩形（`rectsOf`）与 `mesh/site-ground.ts` 的 `dugUnder` 没有上限，后者 2,000 个室外面要 5.4 秒；转了非直角、又缺共用一侧的烟囱可能认不出；上层之下拆除的墙伸进楼板 200 mm。
- **坡屋面（#2195）：** `wall-through-roof` 指错屋面的底面；翼楼坡度大约超过 52° 时没有封板（读代码所得）。
- **回放（#2246）：** 不到 60 m 的普通场地，回放末帧会藏住较低的室外面；改不改要先定。
- **墙轮廓（#2253）：** 整圈墙画了两遍时仍不对，少数方案的总面积读成 0。
- **DXF（#2103）：** 复制过的 `Scene` 在 DXF 里丢了“房间面积按净面算”的说明。
- **探针与参照（#2229）：** `scripts/probe-ring-by-roof.ts` 在 `main` 上就失败，因为敞着一边的阁楼得不到 `W_EXTERIOR_RING_OPEN`；剖面参照遇到两个交错的扇面会误报。
- **栏杆（#2195）：** 探测距离正好 100 mm，100 mm 厚的墙左右两侧可能读得不一样。
- **插件（#2232）：** 因 `E_INSTANCE_NO_TRANSFORM` 去掉的房间，祖先点名时仍说“不认识”；新元素的 `yieldsWalls`、`yieldsElements` 与插件 `transform` 返回的东西没有查形状。固定词表的字符串字段只查是不是字符串。
- **作者工具（#2232）：** 发布之后锁删不掉时退出码是 1；`retire` 可能把另一次运行的卡留在 `.aside`。
- **没有实测（#2242、#2249）：** 房间卡片在更宽的楼层条与真的 iPhone 上没有试过；`doors-slide.test.ts:387` 在本机超过一次 5 秒。

**验收。** 每条先写改前失败的例子；没有这些情形的方案逐字节不变。

<a id="rm9-468"></a>

### RM9.468 · 厨房示例仓库的四处小问题（AF89 走查） — `done`（archlang-kitchen #2） · P3 · 0.25 日 · sonnet · 依赖无

[走查记录](design/kitchen-handover.md)列出四处说明或报错文字的问题，各有位置、重现与建议。改在公开的 `archlang-kitchen` 仓库，不改本仓库。

**验收。** 四处逐条改好或写明不改的理由；示例仓库的 `npm test` 通过。

<a id="rm9-469"></a>

### RM9.469 · 其他检查也看不见柱子（RM9.377 的余项） — `done`（#2310、#2336） · P3 · 1 日 · opus · 依赖 RM9.377

[设计稿](design/column-in-front-of-fixture.md) § 6 与第 8 节第 3 问：柱子站在门扇的开启范围里、马桶旁边、水槽自己的轮廓里，今天都不报；挡在通行路线上也不报，这一条只读过代码，没有实测。`studio-office` 示例的服务器机柜有 200 × 50 mm 画进了柱子里，也没有检查报。

**要做。** 逐项决定要不要把柱算进去，各给一个改前不报的例子。重叠一项会让 `studio-office` 出现新提示，先列出全部会动的例图与锁定值，再决定改图还是改规则。电梯、楼梯等固定物先只列证据。

**验收。** 没有柱的方案逐字节不变；每项有接触不报、伸进 1 mm 才报的成对例子。

<a id="rm9-470"></a>

### RM9.470 · 收尾核对找到的核心余项：误报、漏锁与没有上限的检查 — `done`（#2269、#2286、#2292） · P1 · 1.5 日 · opus · 依赖无

2026-12-24 把 #2069 至 #2259 的 PR 正文与评审重读一遍，下面几条当时写了，却没有落卡。

**已重现：**

1. **隔墙不算遮挡（#2119）：** 水槽与冰箱分在两间房，中间有 100 mm 隔墙，`W_FURN_CLEARANCE` 仍说冰箱只留了 350 mm。改 `src/lint/fixture-paste.ts` 的 `inFront`：对冰箱这类靠墙电器，先判为遮挡，后面才查中间有没有墙。与 [RM9.377](#rm9-377)（柱子）同一处，宜同一个 PR。
2. **锁住的墙换了材质或填充比例仍算没变（#2202）：** `impact --lock` 给出 `ok: true, checked: true`，只在 `coverage.not_read` 里提到 `wall.material`。先定是比较材质，还是不说“已检查”。与 RM9.458 (4) 同改 `src/lock.ts`。
3. **报错看不懂（#2097）：** `door on w1 at 10% width 800 wall w1` 报 `Expected "thickness" but found "}"`，没有说这里多写了一个 `wall`。

**只读过代码或 PR 文字，先重现：**

4. **工作量不计量（#2197）：** 只有元素总数的上限（5,000）兜底。`furnitureOverlap` 逐对比较、每对一条警告，最多仍有一千多万条；`furnClearance`、`fixtureFloating`、`fixtureBackToRoom` 同类。上限用计数，不用时间。
5. **多边形房间（#2160）：** 被拒的摆放建议直接不给，没有沿墙另找位置。
6. **版本比较（#2093、#2114）：** 屋面轮廓变了时 `id_deltas` 仍答 `undecided`；房间改名后它的 `open between` 仍读成一删一加；插入没有编号的隔墙会让后面的重新编号。
7. **计量（#2253）：** 墙轮廓的修补计入绘图预算，离上限不到 1,000,000 单位的方案可能被拒。

**验收。** 每条先写改前失败的例子；不能重现的写明后划掉。没有这些情形的方案逐字节不变。

**第 (7) 条划掉：** 不成立，墙轮廓的修补是少计而不是多计。余项见 [RM9.491](#rm9-491)。

<a id="rm9-471"></a>

### RM9.471 · 收尾核对找到的 3D 余项 — `done`（#2320） · P2 · 1.5 日 · opus · 依赖无，与 RM9.467 同组

来源同 [RM9.470](#rm9-470)。都来自 PR 文字或读代码，动手前先各自重现。改在 `packages/archlang-3d`。

1. **草地盖住露台（#2163）：** 有 `site { ground }` 高出楼面、没有 `terrain` 时仍会盖住；只改了有地形的一路（`mesh/site-ground.ts`）。
2. **屋面下的墙（#2115、#2107）：** 只比上层墙低几毫米的墙，其余厚度仍是整层高，可能低于屋面；只盖单层部分的低屋面遮住不到半道墙时，墙仍偏矮（`wall-below-roof` 有记录）。
3. **室外楼梯悬空（#2116）：** 楼梯脚在首层、室外地面更低时悬在空中，记录为 `outdoor-on-ground-at-stair`、`end: "foot"`。没有卡决定过该怎么画。
4. **栏杆（#2195）：** 每段只在中间一级探测，墙顶刚过中间一级时，上面几级没有栏杆（`mesh/stair.ts`）。
5. **细柱（#2181、#2195）：** 上层两道不等厚的墙斜交处，以及夹角约 173° 以上的凸起条带，仍可能留下细柱（`mesh/slab.ts`）。
6. **局部挑檐（#2085、#2170）：** 只盖一部分楼层的 `roof overhang` 会去掉其余房间假定的平屋面，见 [设计稿](design/polygon-roof-across-storeys-3d.md)“Trap 1”。
7. **没有计量的几何（#2154、#2116、#2200、#2115）：** `topAt` 与室外抬升里的 `overlapArea`、`flue` 的 `coveredBy`、平地的 `cutUnder`、逐对比较的重叠 `outdoor`（2,000 块叠放的草地当时要 15.6 秒）；200 个翼的方案当时要约 25 秒。
8. **回放页（#2111、#2116、#2246）：** 屋面窗没有玻璃（有意为之：画上会像封住的屋面，见 `replay/payload.ts`；只核对说明够不够）；地面平面挖不开时不画，也不留记录；下层场地面的轮廓透过上层显示。
9. **缺测试（#2116）：** `stairsOnGround` 的接缝没有测试。

**验收。** 每条先写改前失败的例子；不能重现的写明后划掉。语料里不涉及的方案网格逐字节不变。

<a id="rm9-472"></a>

### RM9.472 · 收尾核对找到的工具、文字与测试余项 — `done`（#2289） · P3 · 0.5 日 · sonnet · 依赖无

来源同 [RM9.470](#rm9-470)。

- **演练场（#2111）：** 点选屋面窗时标题写的是“Roof”（`playground/src/inspect-data.ts`）。
- **文档（#2115、#2124）：** `docs-site/3d.md` 没有提屋面天沟；`docs/agents/cloud.md` 没有写明 `release-check.md` 里的 `@prod` 命令，`local-gate.mjs` 的提示只说发布检查。
- **更新日志检查（#2137）：** `check-changelog-unreleased.mjs` 在 CI 里是否也该查各包自己的 `CHANGELOG.md`，先核对再改。
- **合并列车（#2137）：** 成员的 `gen:all` 与 `TRAIN_TOKEN` 在同一台机器上运行，`train.yml` 文件头写明了这个风险。评估拆成两个作业；改动合并规则前先问所有者。
- **测试（#2224）：** 选中的回复所带方案含有导入文件时，没有测试。
- **计数（#2208）：** 演练场的 `example` 比值可以大于 1，要定报哪一个；与 [RM9.223](#rm9-223) 的读数一起定。
- **依赖告警（2026-12-22）：** `hono` 4.13.18 有一条低危公告（GHSA-fchq-xxfc-3c5m，4.13.26 修复），随 MCP SDK 进来，只影响 AWS Lambda 适配器，我们没有用。升一个锁定的补丁版本，让 `npm audit --omit=dev` 回到 0。
- **小处（#2236、#2174、#2161）：** 注释里 `sheet text` 的 267 个键已过时；`isClause` 在 `outdoor-steps.ts` 与 `roof.ts` 各有一份（直接引用会成环，要改只能移到 `src/clause-order.ts`）；`biome.jsonc` 的格式版本 2.6.4 落后于所装的 2.6.9。

**验收。** 逐条改好，或写明不改的理由。

**留下两条：** `example` 比值大于 1 归 [RM9.223](#rm9-223)；合并列车拆成两个作业只是建议，要所有者定，因为动的是合并规则。`isClause` 已在 #2301 合成一份。

<a id="rm9-473"></a>

### RM9.473 · `describe` 说出楼梯平台的标高（#2261 第一部分） — `done`（#2264，gerontec） · P2 · 0.25 日 · sonnet · 依赖无

[gerontec](https://github.com/ChanMeng666/archlang/issues/2261) 看不出平台落在第几级之后。`describe --facts stairs` 已给出每段的踏步数、级数和总级数（`src/lint/stair-step-facts.ts`，与 3D 同一算法），只缺平台的标高和它下面有几级。字段是 `after_riser`、`level_mm`，没有标高时 `level_omitted` 写明原因。

**做法。** 在这份 `stairs` 事实里，给 `landings[]` 每项追加这两个值；不在 `verticals[]` 里另算一份。没有楼层高度时写明省略的原因。不加语法。

**验收。** 该 issue 的楼梯（两段各长 1560 mm、层高 2350）读出平台下 7 级、比下层楼面高 1175 mm，与 3D 相同；旋转踏步、`dir down` 各一例；已有的值逐字节不变。

<a id="rm9-474"></a>

### RM9.474 · 设计稿：门开在两层之间的楼梯平台上（#2261 第二部分） — `done`（设计 #2268） · P2 · 设计 1 日 · opus · 依赖无；`[语法]`

德国常见的错层入口：前门开在地下室与一层之间的平台上，真实标高 −1270。今天门只能写在某一层的楼面，写在一层会高出 1270 mm，`W_SWING_OVER_STAIR` 还会误报扫到上一跑的平台，进出关系也从错的楼层算起。

**2026-12-24 实测。** 报告人以为平台标高能从“6 级上到平台”推出来，其实不能：级数按每段长度画出的踏步分，两段等长就各 7 级，平台在 −1175，差 95 mm。所以要两样写法：每段有几级；门站在哪个平台上（报告人建议 `on st6.landing`）。

**稿里要定。** 两样写法各怎么写，`spec.llm.md` 腾哪几个字节；门的标高在平面、3D、剖面、立面、`describe` 里怎么读；平台算不算入口（`access`、通行、`W_NO_ENTRANCE`）；门画在哪一层的平面上；哪些楼梯检查要跟着改；能否与 [RM9.454](#rm9-454)（室外平台的标高）共用写法。

**验收。** 以报告人的楼梯为例，手算每个数。注意 13 级平分 2350 mm 时，第 6 级在 −1265.4；他的 −1270 是下段每级 180、上段约 181 得来的，稿里要定标高由级数推出还是可以直接写；稿贴到 issue 请他按真楼梯核对；不写新词的方案逐字节不变。

**报告人的答复（2026-12-24）。** 下段其实长 1300，不是 1560：今天的画法已是 6 + 7 级，平台在 −1265.4，差 4.6 mm 可以接受。所以[稿](design/door-on-stair-landing.md)里的卡 A（`risers`）与 H（直接写标高）等有人要；B 至 F 照做，即 [RM9.478](#rm9-478) 至 [RM9.482](#rm9-482)。门画在下层平面他认可；上层用虚线表示是可选项。门高按 2100。稿中平台的 `level` 以 `describe` 的 `level_mm` 为准。

<a id="rm9-475"></a>

### RM9.475 · 阁楼的净高也读翼部屋面（#2067、#1731） — `done`（#2270） · P2 · 1–2 日 · opus · 依赖无（[RM9.314](#rm9-314) 已合）

下层的主屋面与翼部屋面带到阁楼时，核心仍只读主屋面：翼部更高的那块记成 `roof-junction`，不算进净高（`docs/analysis.md` 写明了这个缺口）。[SunboX 的例子](https://github.com/ChanMeng666/archlang/issues/2067#issuecomment-8026518336)两坡都是 45°，手算与 `main`（2026-12-24 重跑，读数相同）：

| | 手算 | `main` |
|---|---|---|
| 2 m 以上 | 24.01 m² | 20.37 m² |
| 1 至 2 m | 21.70 m² | 19.40 m² |
| 1 m 以下 | 17.70 m² | 19.40 m² |
| `uncovered_m2` | 0 | 4.24 m² |

**验收。** 上表四个数与手算相差不超过 0.02 m²；`woflv`、楼梯净高读同一个面；3D 不变；没有翼部的阁楼逐字节不变。先查 `carried-roof.ts` 与 `roof-valleys.ts` 能否复用同层的接法。做完在 #2067 告诉他。

<a id="rm9-476"></a>

### RM9.476 · 3D：旋转踏步画成板，不再挡住楼梯下的门（#2262） — `done`（#2272） · P2 · 0.5 日 · opus · 依赖无

旋转踏步在 3D 里是从地面到踏面的实心块，会挡住上段踏步下面的门；平的平台自 #1583 起已是板，剖面也早有底面。[SunboX](https://github.com/ChanMeng666/archlang/issues/2262) 试过一行改法：每块的底面取 `max(z0, 踏面 − STAIR_DETAIL.below)`（`packages/archlang-3d/src/mesh/stair.ts`），两张自家房子只有楼梯变。

**验收。** 他的 `winder-door.arch`：门前两块踏步的底面在 2108、2260 mm，2100 mm 高的门完全露出；实体都封闭；每级高于 250 mm 时相邻两块之间不漏缝，漏就加厚；`stair-landing-solid` 与每个平台一行的 `stair-winders-solid` 的说明改对，`design/visual-language.md` §2.3 同步。`riverside-house` 与 `row-houses` 的 GLB、海报和前者的影片会变，用 `gen-3d-assets.ts` 重新生成并逐张看过。

**锁定值要所有者的话。** `roof-polygon-identity.test.ts` 里五张带旋转踏步的图会变，它们是写死的摘要（`.claude/rules/tests.md`；RM-D400 把这类留给所有者）。执行者先列出旧值、新值与原因，写 `NEED-DECISION`；别的图变了就停。所有者已同意这五项（[RM-D421](rulings.md#rm-d421)）。

<a id="rm9-477"></a>

### RM9.477 · 夜间运行的两处红：覆盖率三组与密钥扫描 — `doing`（#2275、#2282 已合；等夜间运行变绿） · P2 · 0.5 日 · opus · 依赖无

[2026-12-24 的夜间运行](https://github.com/ChanMeng666/archlang/actions/runs/51558464396)里，上一次还绿的三组覆盖率都红了，都是 vitest 的 `Timeout calling "onTaskUpdate"`：测试连续占住工作线程太久，与主进程失去联系。第一组另有 `test/cli-describe-adjacent-omitted.test.ts` 一例在覆盖率下超过 30 秒，普通 CI 不超。最慢的是 `drawing-meter`（654 秒）、`net-area-oracle-corpus`（602 秒）、`lint-fix-texts`（390 秒）。两次之间合了两百多次改动，未定位到哪一次。

密钥扫描把 `packages/archlang-3d/test/pins.ts` 里的摘要行当成密钥，已两次误报，各放行一行（#2275）。每次更新摘要都可能再来一次。

**做法。** 先找出连续占住超过一分钟的测试，拆开或中途让出（仓库里若已有 `settleWorkerRpc` 一类做法就沿用）。密钥扫描只写出建议：放宽规则属于放松检查，要所有者同意。

**验收。** 夜间运行全绿，#2149 随之关闭。不删测试，不抬时限，不少跑一条。

<a id="rm9-478"></a>

### RM9.478 · 门站在楼梯平台上（一）：写法与读数（#2261） — `done`（#2279） · P1 · 1 日 · opus · 依赖 RM9.474（已合）；`[语法]`

[设计稿](design/door-on-stair-landing.md)的卡 B：`door … on <楼梯>.landing [<n>]`、`E_DOOR_LANDING`、`sill` 与 `head`、`describe` 的门、改楼梯 id 时引用跟着改、Plan JSON 说明装不下。`spec.llm.md` 的字节按稿第 4 节，嵌入页余量先量，放不下就停。

**验收。** 稿第 5 节“每张卡都要证明”各行。门的标高与 `describe --facts stairs` 的 `level_mm` 逐值相等。例子改用报告人的真尺寸：下段 1300、上段 1560，平台 −1265.385。3D 还不会画这扇门（[RM9.481](#rm9-481)），清单里要有一行说明，并有测试。

<a id="rm9-479"></a>

### RM9.479 · 门站在楼梯平台上（二）：进出 — `done`（#2295） · P1 · 1 日 · opus · 依赖 RM9.478；与它同一个版本发布

稿的卡 C：门接到楼梯出发的房间、`access.edges[].on`、步行从楼梯脚算起。

**验收。** 稿 3.6 节的数；两层都不报 `W_NO_ENTRANCE`；平台下另有储藏间时不错接。

<a id="rm9-480"></a>

### RM9.480 · 门站在楼梯平台上（三）：检查 — `done`（#2294） · P1 · 0.5 日 · opus · 依赖 RM9.478；与它同一个版本发布

稿的卡 D，即 3.7 节与门有关的各行。`W_SWING_OVER_STAIR` 不再误报自己的平台，扫到相接的两跑仍报。

**验收。** 每行一条改前失败的测试，正反例都有。

<a id="rm9-481"></a>

### RM9.481 · 门站在楼梯平台上（四）：3D 开洞 — `done`（#2308） · P2 · 1 日 · opus · 依赖 RM9.478；避开同改 3D 楼梯与洞口的卡

稿的卡 E：两层墙各开一段，门框和门扇只建一次，三种清单行。没赶上与 RM9.478 同一版本时，3D 必须在清单里说明这扇门。

**验收。** 稿 3.5 节 3D 一行的数；上层没有墙、另有窗、楼板盖住平台各一例。

<a id="rm9-482"></a>

### RM9.482 · 门站在楼梯平台上（五）：剖面、立面与 `--view` — `done`（#2322；`--view` 不做，见 [RM-D433](rulings.md#rm-d433)） · P2 · 0.5 日 · opus · 依赖 RM9.481

稿的卡 F：楼层线与楼板边不穿过门，核心的立体图同样开洞。

**验收。** 稿 3.5 节剖面、立面两行；没有这种门的方案逐字节不变。

<a id="rm9-483"></a>

### RM9.483 · `edit` 工具的评审余项（#2267） — `done`（#2281） · P2 · 0.5 日 · opus · 依赖 #2267（已合）

- **说明没有锁住：** 改正后的那句“坏掉的 `keep` 要看 `impact.keeps`”没有测试；测试里要求说明含 `impact.keeps`。
- **README 少列拒绝原因：** “改完的方案编译不过”与只在托管端有的 `source-too-large`。
- **旧核心的回复没有 `reason`**（`packages/mcp/src/tools.ts` 的 `environment` 一路）。
- **位置检查只看点名的字段：** 改成走遍整份被拒的回复，只放行已知的改前位置；[RM9.458](#rm9-458) 与 AF32 都要改同一份报告，宜先做。
- **线上耗时没量过：** 部署后量 `edit` 与 `impact` 在最大源码下的 CPU，托管端的上限是 5 秒。

**验收。** 前四条各有改前失败的测试；第五条把读数写进 PR。工具说明的字节上限不抬。

<a id="rm9-484"></a>

### RM9.484 · 3D 走看：平台下的门看得见却走不过去（#2272 余项） — `done`（#2298） · P3 · 0.5 日 · opus · 依赖 RM9.476（已合）

`packages/archlang-3d/src/replay/walk.ts` 把整块平台轮廓当成障碍。踏步改成板以后门露出来了，人仍停在轮廓外。按板底净高决定能不能过，净高不够的仍挡住。

**验收。** SunboX 的 `winder-door.arch` 能走到门前；净高不足的踏步下仍过不去。

<a id="rm9-485"></a>

### RM9.485 · 阁楼净高接上翼部后的余项（#2270） — `done`（#2299） · P3 · 0.5–1 日 · opus · 依赖 RM9.475

- 净高图层只画主屋面的屋脊，不画翼部伸进来的那段。
- `W_ROOM_PAST_ROOF` 与 `W_FLOOR_UNASSIGNED` 仍把翼部那段当作相接处，过了翼部自己的 0 m 线也不说。
- 与翼部共用的那道墙上，翼部一侧低于阁楼地面时不画 0 m 与 1 m 线（`main` 也这样，面积没错）。
- 每个跨两片屋面的房间都把两片屋面的边重新逐对比一遍，翼部很多时会提前报 `budget`；只留共用那条线上的边。

**验收。** 每条先写改前失败的例子；没有翼部的阁楼逐字节不变。

<a id="rm9-486"></a>

### RM9.486 · 外包尺寸、楼梯事实与弧墙的评审余项（#2271、#2264、#2266） — `done`（#2304） · P3 · 0.5–1 日 · opus · 依赖 RM9.460

- **`W_SCALE_OVERFLOW` 与 `bbox_outer` 都说“外墙面”，数却不同：** 图纸能否放下仍按方头算。改消息，或让它也按画出的墙角算（改适配算法会让一些方案不再报警，又不是绘图改动，[SR-D10](../showcase-redesign/README.md) 不包括这种情形，要先得到所有者同意）。
- **`bbox_outer` 的例外列得太宽：** T 接头、三道墙以上的交点、同一直线的墙与太短的墙只与 `dims auto` 不同，与画出的轮廓相同；另要写明房间矩形也算在内。
- **`open-shell.ts` 仍跳过只有两点的 `close` 墙。**
- **`examples/materials.arch` 与它在 `test/recovery-corpus/` 的副本，注释里还写着 16300。** 改注释会动源码摘要，先列出来。
- **`level_omitted: "no-height"` 的说明不准：** 图里写了任何一种高度（墙高、门头、窗台）就会有 `level_mm`，没写的层高按默认 3000。最下层的 `dir down` 没有“下面那一层”可指。另补一例两段不等长的 `dir down`，并更新 `docs/analysis.md` 的汇总行。
- **`lint` 与图上读的平台高不同**（`src/lint/stair-facts.ts`，#2264 评审）。
- **弧墙（#2266）：** 两个方向都比墙窄的环会留下假洞；连续两段转角接近半个墙厚的弧，在补丁里仍有误差。

**验收。** 每条先写改前失败的例子；不能重现的写明后划掉。写死的摘要不改，先问。

**没有做：** 图纸放不下时那句“外墙面”（文字与适配算法都归所有者）；`examples/materials.arch` 的注释（会动五个源码摘要，见 [RM-D428](rulings.md#rm-d428)）。余项见 [RM9.495](#rm9-495)。

<a id="rm9-487"></a>

### RM9.487 · 查看器“用这一版”的评审余项（#2276） — `done`（#2297） · P3 · 0.5 日 · opus · 依赖 EMB.10

- 在一个对话里选过后，同一标签页里别的对话也会显示“另一版已被选中”；在那里取消，会删掉前一个对话的记录，却没有告诉它的宿主。
- 宿主重用同一张卡片而不给新的调用编号时，说明里写的是上一次调用。
- `read_me` 与查看器资源的说明还没有提到这个按钮（字节上限不抬）。
- 没有在真的聊天产品里试过，并入 EMB.8。

**验收。** 前两条各有改前失败的测试。

<a id="rm9-488"></a>

### RM9.488 · 示例页变轻后的评审余项（#2273） — `done`（#2305） · P3 · 0.5 日 · sonnet · 依赖 DE.2

- 页内查找会不会因为换成编辑器而丢掉命中，要在 Chrome 里手工核对。
- 直接打开时没有控制台错误，这一点没有测试。
- 体积上限是固定的字节数，再加约四个例子就会超；到时减内容，不抬上限（抬上限归所有者）。
- 站内跳转进来的读者，远处的图没有图中文字；后退再前进会重新取约 0.7 MB 的图。先定要不要改。

**验收。** 逐条改好，或写明不改的理由。页面外观不变。

<a id="rm9-489"></a>

### RM9.489 · 嵌入页：图元说明不进首次加载 — `done`（#2291） · P2 · 0.25 日 · opus · 依赖无

嵌入页离体积上限只剩 155 字节，[RM9.478](#rm9-478) 放不下。把图元与参数的说明文字移出首次加载，319,845 → 315,578 字节，上限不动（[RM-D426](rulings.md#rm-d426)）。

**验收。** 嵌入页的画面与行为不变；体积检查变绿。

<a id="rm9-490"></a>

### RM9.490 · 测试耗时与偶发失败的余项（#2282、列车 #2307） — `doing`（#2317 已合；等夜间连续两次变绿） · P2 · 0.5 日 · opus · 依赖 RM9.477（#2275、#2282 已合）

- **没有真正让出线程：** `fixable-codes.test.ts:321-347`、`cli-plan-json-roundtrip.test.ts:101-108`、`drawing-meter` 的 326–379 行；夜间覆盖率下可能超时。把夜间运行里超过 45 秒的用例全部列出来。
- **`lint-plan-budget.test.ts:411-414`** 要有自己的一次“停下来”的运行，并给 60 秒。
- **文字：** `event-loop.ts:31-34` 与 `.claude/rules/tests.md` 要提到 `annotate`。
- **`test/tools-extension-preview-faults.test.ts:239`** 在 Windows 上四个进程同时改名时，一个得到 `EPERM` 而不是 `Superseded`；随 [RM9.467](#rm9-467) 查。

**验收。** 夜间覆盖率三组连续两次变绿，没有用例离超时不足 15 秒。不放宽断言，不抬上限。

**余项（2026-12-25）。** 网站测试写死了收录项目的名字（`site-community.test.ts:335,582,587`、`site-markdown.test.ts:93-124`），撤下一个项目会让 CI 变红；更正与撤下的演练步骤没有测试跑过。Windows 上 `vitest-worker` 仍偶发 `onTaskUpdate` 超时（列车 #2328），测试本身全过。

<a id="rm9-491"></a>

### RM9.491 · 检查的计量与家具提示的余项（#2292、#2294、#2286） — `done`（#2352、#2353） · P2 · 1 日 · opus · 依赖 RM9.469

- **没有计量的循环：** `seatFacingAway`、`seatDrawnTwice`、`fixtureWrongRoom`；`describe()` 里声明的净空区对家具、墙和门扇没有上限；墙轮廓的修补比计入的多两三倍。
- **摆满家具的高层更早用完整张图的步数：** `lint-plan-budget` 的参照楼没有家具，补一例并读数。
- **平台上的门：** 摆放建议仍把它当成落地的门（`fixture-paste.ts`、`furniture.ts`、`doorway-move.ts`），“沿墙移动”会越过平台的边。
- **改门宽后重算通行时，** 楼梯仍按旧宽度挡路（`circulation-facts.ts`）；算通行会穿过梯段的格子。
- **锁：** 不读墙的 `category`、`status`、`retaining`；没有编号的门按次序配对。
- **`W_FURNITURE_ON_STAIR`** 仍按梯段长度分摊层高（`src/lint/rules/stairs.ts:185-201`），与画出的平台差一两百毫米。

**验收。** 每条先写改前失败的例子；新的计量在做之前先记账。没有这些情形的方案逐字节不变。

<a id="rm9-492"></a>

### RM9.492 · 平台上的门：3D 与通行的余项（#2308、#2295） — `done`（#2333） · P3 · 0.5–1 日 · opus · 依赖 RM9.481、RM9.482

- **上层墙较薄、外面齐平，或上层墙多写了一个折点：** 找不到要开洞的墙，门仍画矮。
- **三层楼时** 门扇可能伸进第三层的楼板。
- **`Opening.on`** 在 `validate.ts` 里没有核对它指的楼梯与平台是否存在。
- **楼梯间紧贴梯段时** 量不出步行距离；厚 400 mm 以上外墙后的平台内门会被读成入口。

**验收。** 每条先写改前失败的例子；没有这种门的方案逐字节不变。

<a id="rm9-493"></a>

### RM9.493 · 3D 屋面的余项（#2283、#2296、#2301） — `done`（#2320，余项 [RM9.499](#rm9-499)） · P3 · 1 日 · opus · 依赖无，与 RM9.471 同组

- 几片屋面合起来算时比真正切开时严 2 µm，会留缝。
- 露台与矮墙相接处，转角可差 1 mm；三片相连的屋面落在同一格墙上时读错。
- 高度范围不再重叠的那一刻，屋面会跳 1.7 m。
- 单独不起作用的挑檐没有参加比较；清单里 `omitted_mm2`、“没算完”的行与 README 的列表不全。
- 平屋面的 `eaves` 低于自己的楼面时没有提示。
- `settle` 的第二次合并会移动锁定的 `comb(145/146)`：**归所有者**，不在本卡。

**验收。** 每条先写改前失败的例子；语料里不涉及的方案网格逐字节不变。

<a id="rm9-494"></a>

### RM9.494 · 查看器、作者工具与演练场的余项（#2297、#2302、#2289） — `done`（#2319） · P3 · 0.5–1 日 · opus · 依赖无

- **查看器：** 时钟往回拨、记录的时间在将来、编号晚到的几种次序；在别处又选了一版之后，旧卡片上的建议过时。
- **作者工具：** 正反例按输出的精度比较；自动编号的读取检查；省略清单；JSON 里写宿主版本。
- **演练场：** `if` 的 `then` 与 `else` 里的元素点选后没有源码链接（`inspect-data.ts:100-111`）。

**验收。** 每条先写改前失败的例子；体积上限不抬。

<a id="rm9-495"></a>

### RM9.495 · 墙环、两点墙与老虎窗提示的余项（#2304、#2299） — `done`（#2341） · P3 · 0.5–1 日 · opus · 依赖 RM9.467

- **塌掉的墙环：** 转了角度的方形、三角形仍会留下假洞（`src/geometry/band.ts`）。
- **两点的 `close` 墙：** `nav-grid.ts:453`、`:1048`，`elements/roof.ts:247`、`:263`，`wall-lowering.ts:332`、`:415` 仍只看 `closed`。
- **一条线对着两段屋面的端头时** 被说两次，也没有修法；`enclosure.ts` 的面缓存键；翼部放不下时先花掉 500 万步才退回主屋面。
- **老虎窗的提示** 在房间伸进翼部自己的房子时，会列出老虎窗以外的线。

**验收。** 每条先写改前失败的例子；没有这些情形的方案逐字节不变，写死的摘要不改。

<a id="rm9-496"></a>

### RM9.496 · 门扇碰不到、只是进了净空的家具，提示说清楚（#2314） — `done`（#2337） · P2 · 0.25 日 · opus · 依赖无

LB-Mike 报告：`accessibility-advisory` 下，床头柜离开足的门扇 60 mm，`W_SWING_OBSTRUCTED` 却说“需要 1050 mm，差 925 mm”，读起来像门会撞上。该报的仍报（这个配置要求扫过的范围外留 150 mm）；错的是文字，它从铰链量起。

**要做。** 门扇真的碰到时文字不变。碰不到、只是进了净空时，说出家具离门扇多远、配置要多少，并写明门扇碰不到它。`sectorIntersectsRect` 把矩形放大来加净空，四角会偏严：改成到扇形的真实距离前，先列出语料里会动的结果。`repair`、`finish` 与摆放建议用的是同一个判断，要保持一致。

**验收。** 报告里 60、120、170 mm 三例逐一对上；镜像、旋转与双扇门各一例；默认配置（净空 0）的输出逐字节不变。合并后告诉他。

<a id="rm9-497"></a>

### RM9.497 · 可选分析的工作量要计入上限（#2316） — `done`（#2323） · P2 · 0.5 日 · opus · 依赖 AF33

`symmetry`、`syntax`、`stairs` 与 `depends` 的算法会随房间数平方增长而没有计量。计量之后，MCP 的 `describe` 才可以开放 `facts`；开放本身另开卡。

<a id="rm9-498"></a>

### RM9.498 · 对照原约定的收据：评审余项（#2315） — `done`（#2326） · P2 · 0.5 日 · opus · 依赖 EMB.11

删掉的 `keep`、改了标签的房间、经 MCP 被拒的 brief，收据里都要说清楚。

<a id="rm9-499"></a>

### RM9.499 · 3D 屋面与墙的评审余项（#2320） — `done`（#2329，余项 [RM9.502](#rm9-502)） · P3 · 0.5–1 日 · opus · 依赖 RM9.493

止于房间边线的两片屋面、栏杆探测的次数、成排房屋的上限、缓坡露台，以及草地下漏记的一行。

<a id="rm9-500"></a>

### RM9.500 · 嵌入页首次加载再腾出空间 — `done`（#2331） · P1 · 0.5 日 · opus · 依赖无

#2312 与 #2323 之后只剩 8 B。上限不抬。

<a id="rm9-501"></a>

### RM9.501 · `flight … risers <n>`：写明一段梯段有几级（#2261、#2262） — `done`（#2339，实测尺寸的测试 #2347） · P1 · 1 日 · opus · 依赖 RM9.478

[设计稿](design/door-on-stair-landing.md) 的 A 卡。[RM-D423](rulings.md#rm-d423) 说等有人要；SunboX 的楼梯是 11 + 2 + 2 级，正好需要。对方用自己两份房子的文件复测，级数与手算全部一致。

<a id="rm9-502"></a>

### RM9.502 · 3D 与剖面的评审余项（#2320 至 #2356） — `done`（#2417） · P3 · 1.5 日 · opus · 依赖无

**先做会画错的：**
- 贴着外墙内侧的通高衬墙，会把楼板从外墙上移开（`roof-beside.ts:151-159`）；近侧被挡住、自己的房间又退后半个墙厚以上的墙，得不到楼板，也没有记录。
- 平台上的门：衬墙自己有洞时仍被拒（`landing-doors.ts:242`）；被拒的门仍画门扇（`leaves.ts:119`）。
- 凹弧立面留下一条不存在的通高缝（`draw.ts:852`，`drawing.test.ts:977-979` 锁住了它）；没有编号的通道所在的墙在另一片屋面下时，读不出它（`draw.ts:632-652`）；弧墙楼层相接处的缝（`slab.ts:1303`）。
- 烟囱穿过关着的上层屋面却没有记录：同一洞口里的第二根、外墙类的一圈、洞口差 1 mm、隔一层的屋面（`build.ts:2182-2191`，#2361 审查）。
- 坡屋面的檐口在选定画法之后才计费，超出时直接拒绝，应退回原画法（`draw.ts:896-914`）。

**记录与精度：** `slab-cut-under-carried-roof` 写两遍（`build.ts:1047,1052`）；弧墙的点没有传给上层（`build.ts:1634,1669`）；`site-ground.ts:190,359`、`steps-place.ts:67` 固定 2 mm，应读曲线容差；栏杆的 1 mm 缝（`stair.ts:740,901,908`）；`roof polygon` 差几毫米没到房间边时没有记录，核心的平面检查也不说。

**太慢：** 一片楼板下 4,998 扇门要 62 秒，4,995 道花园墙要 93 秒（`storeyTrim` 逐对比较，没有计量）。

**没有决定画法：** 室外楼梯的脚悬空。建议画普通基座，并在账本与图注里写明是假定的（#2320 列了三种）。

**验收。** 每条先写改前失败的例子；不涉及的方案网格逐字节不变。

**余下（#2387）。** 室外楼梯悬空的脚：画普通基座到地面，账本与图注写明是假定的（协调者定，见 #2387 的评论），另开 PR。其余各条已修，或在 `main` 上已不成立。

<a id="rm9-503"></a>

### RM9.503 · 检查与修法提示的评审余项（柱子、门、楼梯；#2336 至 #2360） — `done`（#2543；`lint()` 单独跑时不报没有宿主墙的门，归 [RM9.664](#rm9-664)） · P2 · 1 日 · opus · 依赖 RM9.491

- **漏报：** 斜墙上净空为 0 的门扇检查漏掉真的重叠（45° 楔形，半径 1000，方框 (200,-100) 1800×1400）；没写尺寸的短梯段从不被说太陡，逐段检查也没有读用途的坡度上限（9/2/2 级、层高 2745、`uk:` 为 43.8°）；阁楼里照提示给一扇窗加了自己的屋面后，同层别的窗的警告变成“没有检查”（`opening-head.ts:1315`）；沙发底部有缝时占满检查不响（`occupancy.ts:339`）。
- **误报或误导：** 门边贴着柱子时读到的净宽偏大；马桶画进柱子时，话和移动建议都不对；沙发后留 100 mm 时占满检查误报；U 形楼梯平台与梯段同深时与 `W_STAIR_NO_LANDING` 冲突。
- **按画出的级数读：** 从侧面上楼梯的入口与门扇仍按梯段长度读标高。
- **提示：** 地毯上的家具得不到移动距离；墙碰撞的旧提示不看楼板洞与楼梯（`fixture-paste.ts:791`）；双扇门一扇碰门、一扇碰柱时只说一样；`nav-grid.ts:1246-1258` 在梯脚封死时仍放开最后一行。

**验收。** 每条先写改前失败的例子，并把报告里的每个数各改一次与 `main` 比较；没有这些情形的方案逐字节不变。

**余下（#2381）。** 门边贴着柱子时读到的净宽偏大。另：没有宿主墙的门只有 `compile()` 会报，`lint()` 单独跑时不报。

<a id="rm9-504"></a>

### RM9.504 · `impact` 逐层比较，MCP `validate` 给出量到的数（#2326） — `done`（#2351） · P1 · 1 日 · opus · 依赖 RM9.498

`other_storeys` 写出最低一层以外各层的改变；收据不再替没有核对的事作保。

<a id="rm9-505"></a>

### RM9.505 · 同一房间上两片屋面之间的窄缝要说出名字（#2065） — `done`（#2356） · P2 · 0.5 日 · opus · 依赖 RM9.465

3D 的假定清单写出缝的宽度与位置。自动合上几毫米的缝没有做：需要时另开卡，在传给上层的那一步合一次，上限 5 mm，并留记录。

<a id="rm9-506"></a>

### RM9.506 · 引用表的大小上限（#2323） — `done`（#2365） · P3 · 0.5 日 · opus · 依赖 RM9.497

154 kB 的源文可以让 `describe` 的 `depends` 长到 47.5 MB，`impact` 读的是同一张表。写不下的行标 `omitted: "budget"`，`impact` 把它们列为没查，不说没变。认领用的 #2363 是空的，被 GitHub 记为已合，没有任何改动。

<a id="rm9-507"></a>

### RM9.507 · DXF 读回再严一点（#2355、#2359） — `done`（#2362） · P2 · 0.5 日 · opus · 依赖 RM9.349

46 份改坏的文件各因自己那一条被拒；判定用的四个文件改动时按高风险审查。

<a id="rm9-508"></a>

### RM9.508 · 很大的房间不应让程序抛错 — `done`（#2374） · P2 · 0.5 日 · opus · 依赖无

#2362 的作者发现：299,997 个顶点的房间抛 `RangeError`，因为 `Math.min(...ring)` 把整圈当参数（`src/analyze/net-area.ts:441`）。源文引起的错误应是诊断，不能抛出。

**要做。** `src/` 里这种写法约 155 处，先分出长度由用户决定的，换成循环；加一条守卫，不让新的进来。

**验收。** 例子改前失败；其余方案逐字节不变；体积上限不抬。

<a id="rm9-509"></a>

### RM9.509 · `impact`、锁、收据与 MCP 说明的评审余项 — `done`（#2415） · P2 · 1 日 · opus · 依赖 RM9.504

- **锁：** `impact --lock` 不保护写明的 `clear front|sides`（`id-deltas.ts:52`）；只改标签应不应通过，要在文档写明（今天通过，`lock.ts:131-161`）。
- **配对：** 没有编号的门窗改为按墙上的位置配对，与 `id_deltas` 一致（今天按次序，标 `by_number`；两边次序相同时不标）。会动 `test/id-deltas.test.ts` 的锁定值，先列出来。
- **收据：** 互相矛盾的收据给“拒绝”，应先问；另一份方案量不出时差异不说；接手示例会丢掉没有量法的条件和别处坏了的 `keep`（`receive.mjs`）；不能比较的输入太大时读成拒绝（`agreement.ts:218,231`）。
- **报告：** 加一层时，整份的剖面说成被删（`ir.ts:483-495`）；`describe` 不标默认窗台高（要标会动语料，归所有者）。
- **说明：** 平台下的查看器横幅、`read_me` 与资源说明的同步，只测了一处（#2276、#2267）。

**验收。** 每条先写改前失败的例子；没有这些情形的回复逐字节不变。

**已定（2026-12-25，[RM-D438](rulings.md#rm-d438)）：** 没有编号的门窗，在 `id_deltas` 说 `matched` 时按位置配对，其余照旧按次序并标 `by_number`；三处写死的期望随之改写，在 #2380 之后另开 PR。这一条收窄 [RM-D433](rulings.md#rm-d433) 里“照旧按次序配对”。

**余下（#2380）。** 没有编号的门窗按位置配对（做法见“已定”），不标默认窗台高归 [RM9.516](#rm9-516)。

<a id="rm9-510"></a>

### RM9.510 · 墙的自由端止于写下的端点（#2332） — `done`（#2435，[RM-D430](rulings.md#rm-d430)） · P1 · 1 日 · opus · 依赖无；作者是 LB-Mike

所有者已同意。每份方案都这样，不设开关；端头落在下层檐墙上时保留方头；`wallGapMm` 仍从方头原来的位置量。对方提交 PR，我们审。会动 46 份方案、549 个锁定值，按清单逐行写旧值与原因，多动一行就停。同一个 PR 改 ADR 0027 § 1。

**已合（#2435，2026-12-26）。** 作者改完评审的五处；接上 main、重取锁定值、再审的几处小改由我们做在作者的提交之上。动的方案都有自由端（1,878 份比过，38 份的图变了；`polygon-terrace` 是清单漏列的）。上限见 [RM-D443](rulings.md#rm-d443)。余下在 [RM9.600](#rm9-600)。

**验收。** 清单之外逐字节不变；`W_WALL_END_SHORT` 的结果不变。

<a id="rm9-511"></a>

### RM9.511 · DXF 读回与导出说法的余项（#2362） — `done`（#2417） · P3 · 0.25 日 · sonnet · 依赖 RM9.507

接近半圆、不在 0.001 mm 格点上的弧可能被误拒（`dxf_readback.py:375`）；“describe 里多出的弧”没有改坏的样本；两页文档没说 DXF 也能由库导出（`docs-site/floor-plan-with-a-coding-agent.md:154`、`text-to-dxf-floor-plan.md:122`）。

<a id="rm9-512"></a>

### RM9.512 · 本地检查先跑便宜的、不漏该跑的、不与文档构建相撞 — `done`（#2389） · **P1，下一阶段先做** · 0.5–1 日 · opus · 依赖无

2026-12-24 至 25 的 66 条“哪里费了时间”里，下面几条重复最多（两天约 25 条）。只改本地的 `check:quick`、`digest:preview` 与 `docs:build` 的入口，不改 CI，不放宽、不抬上限。

1. **`docs:build` 与 `check:quick` 同时跑会互相弄坏 `dist/`（9 条）。** 写在规则里没有用。让后到的那个发现锁就退出，并说明在等谁。
2. **没有 `git add` 的新文件或没有重新生成，要等几分钟才失败（7 条）。** 生成物与文字守卫排在测试之前，出错时写出该跑哪条命令。
3. **漏选（5 条）：** 改 `src/manifest.ts` 要叫醒命令行合同与 `spec.llm.md` 长度的测试；改 `src/error-catalog/` 或检查规则要叫醒 `visual.test.ts` 与逐字节的规律；改楼梯读数要叫醒 `block-stair*.test.ts`。`digest:preview` 加上 `packages/archlang-3d/test`。
4. **分支里含列车的头时** 会连列车的测试一起选，要 5 到 10 分钟，还可能挤掉本卡自己的测试：改动的测试文件永远先跑，并提示用 `--base`。

**验收。** 用这两天真实 PR 的改动清单重放：上面每一条都在推送前被抓到；选中的总时长不超过今天。

<a id="rm9-513"></a>

### RM9.513 · `impact` 的回复要随改动长，不随重复的文字长 — `done`（#2380） · **P1** · 0.5 日 · opus · 依赖 RM9.506

#2365 的审查按代码推算：改了一个 `let` 时，每一步都抄一遍它改前改后的全文，摘要里再抄一遍（`src/impact.ts:411-416,1507-1512`）。很小的源文也能让回复极大，MCP 的 `impact` 与 `edit` 走同一条路。`main` 上早已如此，普通方案不受影响。

**要做。** 全文只写一次，各步引用它的名字；写进回复的字数计入现有的步数上限。[RM-D427](rulings.md#rm-d427) 定过不给回复另设上限，这里不改它。顺带：`keep` 指着引用表里“没查”的插件元素时，不得说 `locked`（`keep-facts.ts:494`）。

**验收。** 例子改前改后的字节数写进 PR；普通方案的回复逐字节不变，做不到就先列出差别。

**#2365 第二轮评审的余项：** 省略的行仍印 `hostWallId`，一面长 id 的墙上约 4,900 扇窗按推算可到 98 MB（`depends.ts:380-383`），`keep` 的 `targets` 也没有计量；屋面的那一项要留给 3D 预览。`unread` 只看走过的那条链（`impact.ts:1560-1568,1640`）；文字输出只数最低一层省略的行（`commands-analyze.ts:344`）。`author_check.mjs:352` 没有测试。

<a id="rm9-514"></a>

### RM9.514 · 墙角实心的评审余项（#2330） — `done`（#2374） · P3 · 0.25 日 · sonnet · 依赖无

- 同一点重复写几遍时，`headroom.ts:315` 的捷径按写下的点数判断，仍取普通面积：厚 100 的台阶形烟囱把 `(200,0)` 写三遍，得 102,200 而不是 99,700 mm²。去掉捷径即可，319 行已处理没有重叠的情形。
- `woflv.ts:222` 又把重叠处减了一次：厚 30 的 `(0,0) (30,0) (30,20) (40,20) (40,46) (0,46) close` 占地 5,120，读成 4,895，低于 5,000 的门槛。
- `joinery.test.ts:592` 的三角形与五边形两向都窄于墙厚，`main` 本来就画成实心；换成直角边 400 mm 的三角形。
- 第一轮留下的两条：几段近乎折返的极短直线会画出 `main` 没有的小洞；两段近整圆相接时，从两端写仍不一样。

<a id="rm9-515"></a>

### RM9.515 · 少排队、少重跑：旧提交的检查及时停，便宜的检查更早报 — `done`（#2400） · **P1** · 0.5 日 · opus · 依赖 RM9.512

2026-12-25 的 13 个 PR 里，`Friction:` 行和运行记录重复指出的几件事。只让同样的检查更早失败、更少重跑，不放宽、不删检查。

1. **推了新提交，旧提交上的 CodeQL、插件校验和两个自测还在跑**，占着共用的机器（`ci.yml` 会取消，这四个工作流没有 `concurrency`）。照 `ci.yml` 的写法加上：只在 PR 事件上取消，`main`、定时与手动运行永不取消；并加一条守卫测试，凡由 `pull_request` 触发的工作流都要有。
2. **文档的字节上限在几分钟的测试之后才报**（#2375、#2376、#2378）：`check:quick` 一开始就查，并打印还剩多少字节。
3. **`digest:preview` 跑约 7 分钟，结束前什么都不打印**（#2381）：每个文件完成就打印一行。
4. **新会话的 `dist/` 比 `HEAD` 旧，类型检查报假错误**（#2377）：`cloud-setup.sh` 与 3D 的类型检查发现落后就先构建，或明说该构建。
5. **首次加载只剩 215 字节，每量一次要构建两分钟**（#2370、#2383）：给一个只打包一个入口的快速估算命令，注明它是估算，预算仍由 CI 判。
6. **`gen:all` 新增生成文件时，`.ignore` 要手动加一行**（#2379）：由生成器写，或在出错信息里给出那一行。

**验收。** 每条有测试或一次演示；第 1 条用真实的两次连推证明旧运行被取消，必需检查在新提交上照常齐全。

<a id="rm9-516"></a>

### RM9.516 · 所有者交给协调者定的两件小事 — `done`（#2415、#2431） · P3 · 0.5 日 · opus · 依赖 RM9.509

[RM-D438](rulings.md#rm-d438) 定下、原来没有卡的两件。

- **`describe()` 标出默认窗台高：** 图里写了高度、而这扇窗没写 `sill` 时，加一个字段说明它是默认值；写了的窗不变。先列出语料里变动的摘要，只许多出这个字段。`docs/analysis.md` 与 schema 同步。
- **`examples/materials.arch` 与 `test/recovery-corpus/` 里的副本：** 把注释里的 16300 改成实测的外包尺寸，更新随之变动的五个源码摘要；图与事实不得变。

**验收。** 两件各自一个提交，逐项列出旧值、新值和原因。

<a id="rm9-517"></a>

### RM9.517 · 合并列车：构建和有写权限的步骤分在两台机器上 — `done`（#2407） · P2 · 0.5–1 日 · opus · 依赖 TR1

[RM9.472](#rm9-472) 留下的安全建议，由 [RM-D438](rulings.md#rm-d438) 定为要做。成员的 `gen:all` 现在与 `TRAIN_TOKEN` 在同一台机器上运行。拆成两个作业：第一个没有令牌，合并并生成，交出一个 git bundle；第二个持令牌，不运行成员的代码，只核对树与父提交后推送、开 PR。

**验收。** 构建作业的环境里读不到令牌（测试钉住工作流的写法）；用两个真实的低风险 PR 走一趟；合并的条件一条不放宽，列车总时长不多于今天加两分钟。

<a id="rm9-518"></a>

### RM9.518 · 只在列车上才红的测试，提前在自己的 PR 上报 — `done`（#2400、#2417） · **P1** · 0.5 日 · opus · 依赖无

2026-12-25 四班列车各因一个测试退回，每次多花一轮。那些 PR 自己的 CI 都是绿的：一次是工作流测试没见过同车另一个 PR 加的步骤（#2390）；一次是测试同步跑了 62.7 秒，超过 vitest 工作进程 60 秒的通信时限（#2391）；一次是只在 Windows 上成立的进程行为（#2393）；一次是刚合并的 #2374 带来一条扫描源码的守卫，另有五个开着的 PR 用了它拒绝的写法（#2394）。

1. **启动进程、调用 git 或删除临时目录的测试文件，被 PR 改动时在自己的 CI 里也跑一次 Windows**，只跑这些文件。平台腿照旧在列车上全跑。
2. **单个测试同步运行过久时，在本文件里就报**：给出用时，并指到 `test/helpers/event-loop.ts` 的 `settleWorkerRpc()`。时限只用于提示和自检，`compile()` 的预算仍按计数。
3. **列车建好后，先跑只读文件的守卫**（扫描 `src/`、读工作流文件的那些），几十秒内就知道成员之间是否冲突，再开全套；红了要列出全部命中的行，并说出各属于哪个成员。
4. **带来新守卫的 PR 合并后，对开着的 PR 各跑一次这条守卫**（与 `main` 合并后的树），命中的立刻退回，不等它们上车。

**验收。** 用上面四个旧提交各演示一次：都在自己的 PR 上或建车时报出。必需检查一项不少，平常的 PR 不多占机器。

<a id="rm9-519"></a>

### RM9.519 · 一扇门有多宽：双扇门只探一扇宽，不等宽的一对只读宽的一扇 — `done`（#2399） · P2 · 0.5 日 · opus · 依赖 RM1.3c

#2388 修了两扇 `door` 组成的一对，留下的同类问题。(1) `door double` 的门口只在正中探一扇宽，家具挡住那里就算封死，哪怕有一扇是通的。(2) 不等宽的一对，家具只留下窄扇可走时，仍报宽扇的净宽。(3) backlog 6.11 仍是 `todo`，它的措辞按“净宽是一扇的净宽”改。

**验收。** 前两条先写改前失败的例子；没有这些情形的方案逐字节不变。

<a id="rm9-520"></a>

### RM9.520 · 门窗的符号、`describe()` 与检查都读墙线上的同一点 — `done`（#2417） · P2 · 1 日 · opus · 依赖 RM8.8d

#2385 让墙上的洞落在墙线上，但符号、`describe()` 与 `lint()` 仍读取整后的点：有名字的洞口超出容差时，墙上切了洞，通行图却当它不在墙上；`on <wall> at …` 在斜墙上最多偏半格；弧墙上的切洞没有距离上限，报为“不在墙上”的洞照样切墙。先写设计，列出语料里会变的图与事实，再动手。

**不许。** 顺手放宽 `lint` 的容差。

<a id="rm9-521"></a>

### RM9.521 · 一面墙上门窗极多时，两条检查太慢 — `done`（#2415） · P3 · 0.5 日 · opus · 依赖 RM9.153

1,980 个房间、一面墙上叠 300 扇门：`opening-overlap` 要 12 到 16 秒（44,850 条，每条都读遍所有房间来称呼洞口），`leaf-across-doorway` 要 1.2 秒（#2382）。称呼只算一次，按洞口存下。

**验收。** 该方案在一秒上下返回，报告逐字节不变，步数上限不动。

<a id="rm9-522"></a>

### RM9.522 · Playground 与查看器的评审余项（#2370、#2375） — `done`（#2417） · P3 · 0.5 日 · sonnet · 依赖无

- Playground：诊断行跳到源码靠点 `div`，键盘到不了；提示里的 Markdown 反引号原样显示；`compileFailed` 没有页面测试；320×568 竖屏时 3D 警告仍盖住顶部按钮组。
- 查看器：下载的十分钟时限没有测试；调用编号丢失时的情形（`page.ts:340`）。

**验收。** 每条先有改前失败的测试；首次加载的预算不动。

<a id="rm9-523"></a>

### RM9.523 · 3D 与屋顶平面的评审余项（#2374、#2377、#2387） — `done`（#2417） · P3 · 0.5–1 日 · opus · 依赖 RM9.502

- `packages/archlang-3d/src` 约 179 行还用会在大房间上抛错的展开写法；核心已清（RM9.508），把守卫也用到这里。
- `cutOff` 分轮处理时会放弃本可保留的墙角（`band.ts:574-593`）。
- 房间离外墙超过墙厚时，缝上没有楼板也没有记录；4,000 个被完全盖住的屋面里有 18 个没报为隐藏。
- `storeyTrim` 没有计数上限，剩下的时间多在 `splitTJunctions`：先量，要设上限时归所有者。

**验收。** 每条先有改前失败的例子；没有这些情形的模型逐字节不变。

**完成记录（2026-12-25，读数）。** `storeyTrim` 暂不设上限：元素数已封顶。4 核云端机器上，4,900 扇门、每墙 50 扇时 `buildMesh` 1.3 秒，其中 `storeyTrim` 0.9 秒；2,498 扇同在一面墙上 1.1 秒和 0.7 秒，4,996 扇 5.3 秒和 4.6 秒；4,995 道花园墙 1.0 秒和 8 毫秒。`splitTJunctions` 随单个房间的角点数平方增长：5,000 角点 0.78 秒里占 0.68 秒，10,000 角点 2.4 秒里占 2.1 秒。后续由 RM9.570 做。

<a id="rm9-524"></a>

### RM9.524 · `fix` 把循环或组件里的每扇门窗叠到同一处 — `done`（#2405） · **P1** · 0.5 日 · opus · 依赖无

一条语句代表多扇门窗时（在 `for` 里，或在放了多次的组件里），`offWallFix`（`src/fix-producers.ts:218-240`）仍给出一个固定位置，`arch fix` 照改并报告成功，几扇窗就叠在一处。回滚只看错误，不看新增的 `W_OPENING_OVERLAP`。

**做法。** 语句代表不止一个元素，或它的 `at` 不是字面数字时，不给这条修复；不能只降为 `maybe-incorrect`，`--unsafe` 仍会叠。其他修复逐个核对同一问题。

**验收。** 循环、组件各一例，改前失败；`repair` 的结果不变。

<a id="rm9-525"></a>

### RM9.525 · `fmt` 和 `repair` 会重复或删掉注释 — `done`（#2405） · **P1** · 0.5–1 日 · opus · 依赖无

(1) `if … else` 里的注释每跑一次 `fmt` 就翻倍，还抄进另一支（`src/format.ts:131-133`，两支用了整条语句的跨度）。(2) `title { }`、`axes { }` 里的注释被删掉（`src/format.ts:404,406`）。(3) `strip`、`site`、`theme` 和墙的点列里的注释会移出原来的块：修起来不大就一起修。

**验收。** 每条注释恰好出现一次，仍在原来的块里；`fmt` 跑两次结果相同；没有这些情形的文件逐字节不变。

<a id="rm9-526"></a>

### RM9.526 · TXT 输出把 L 形房间写成邻居的名字 — `done`（#2417） · P2 · 0.5 日 · opus · 依赖无

`src/backends/ascii.ts:395` 取外接框里的第一个标签，L 形房间就可能得到缺口里那间的名字；`:382` 跳过 `path`，带弧边的房间没有名字。`examples/courtyard-family.arch`、`examples/aquarium.arch` 都有。按 `elementId` 配对，写在标签自己的位置。

**验收。** L 形、弧边各一例，改前失败；会变的 TXT 示例逐个列出新旧结果。

<a id="rm9-527"></a>

### RM9.527 · DXF 文字没有转义 CAD 控制码 — `done`（#2417） · P3 · 0.5 日 · opus · 依赖无

`src/export/dxf.ts:317,354`：文字里的 `%%d` 会被读成度数符号，尺寸文字里的 `<>` 会被换成量得的数。先在 CI 的 ezdxf 里确认哪种写法读回原文，再改。

**验收。** 两种文字经 ezdxf 读回与原文相同；没有这些字符的 DXF 逐字节不变。

<a id="rm9-528"></a>

### RM9.528 · 五条检查对单间公寓、玻璃门、天窗和阁楼误报 — `done`（#2428） · P2 · 0.5–1 日 · opus · 依赖 RM9.519、RM9.521

(1) `uses living bedroom` 的单间，卫生间被说成“只能穿过卧室到达”（`isBedroomId`，`src/lint/rules/reachability.ts`；`src/suggest.ts:674`）。与 `privacy.ts:18-22` 共用一个判断：有公共用途的不算卧室。`docs/from-an-image.md:90-93` 说这条警告是对的，一并改。(2) 通向室外的 `glazed_sliding` 门不算采光（`roomHasWindow`，`per-room.ts:106`），同一块玻璃写成窗就算。(3) 只有楼梯通到的阁楼或地下室被说成进不去（`hasWayIn`）；`describe()` 说能到。楼梯和电梯停靠也算入口。(4) 斜屋面窗 `roof_window` 不算采光，提示还说图上画不了天窗：中心落在房间上、又不是 `demolish` 的算一扇窗，归屋面下最高的那一层；提示保留“天窗”，因为平屋顶上的仍画不了，坡屋面用 `roof_window` 写进参考文档。(5) `W_ROOM_NOT_EQUATOR_FACING`（`src/lint/rules/site.ts`）同样漏读玻璃门。

**验收。** 每条先有改前误报的例子，也各有一个仍须报告的反例；语料报告的变化逐条列出。

<a id="rm9-529"></a>

### RM9.529 · 家具提示给出做不到的建议 — `done`（#2428） · P2 · 0.5–1 日 · opus · 依赖 RM9.519、RM9.521

(1) `W_FURNITURE_OVER_WINDOW`、`W_HOB_UNDER_WINDOW` 的“沿墙移 N 毫米”会把衣柜或灶台移出墙外（`clearances.ts:392-400`、`:475-484`）；同一文件的 `lowUnitSlide` 已会查两个方向，两处都用它。(2) `W_ROOM_NO_FIXTURE` 说“没有一面墙有空位”，其实有整面空墙：`pasteFixture`（`src/lint/fixture-paste.ts:918`）只试墙角和边的中点。灶台一组也用 `landingRun` 找；没找到时只说“试过的位置都不空”。

**验收。** 照提示改后警告消失，也不出现新的；工作量仍由现有上限管住，上限不动。

<a id="rm9-530"></a>

### RM9.530 · L 形房子缺口里的尺寸线被说成画在屋内 — `done`（#2428） · P3 · 0.5 日 · opus · 依赖 RM9.521

`dimReadsInside`（`src/geometry.ts:113`）读整栋的外接框（`src/lint/rules/dims.ts:69-73`）。改为尺寸线的中点还要落在某间房的地面或墙里；`dimSwapFix` 同样处理。

**验收。** L 形缺口一例改前误报；真正画在屋内的仍报告。

<a id="rm9-531"></a>

### RM9.531 · 提前检查的评审余项（#2400） — `done`（#2541；三处小余项归 [RM9.665](#rm9-665)） · P3 · 0.25 日 · sonnet · 依赖 RM9.518

- 长测试提示的测试从文件收集时就开始记录输出，Windows 很慢时会把真的提示也算进去：那条测试开头先清空（`test/early-tests.test.ts:570-587`）。
- 有文件与 `main` 冲突时，守卫读的是 `main` 的版本，评论却可能改成“现在通过”（`scripts/new-guards.mjs:212-216`）：有冲突就不改评论。
- 只差大小写的两个文件，报告只查第一个路径的作者，可能把成员的问题算到 `main` 头上（`scripts/early-tests.mjs:299-304`）：两个路径都查。

另两处（#2410 评审）：`test/ci-push-range.test.ts:334-420` 在 bash 里跑的用例仍用默认 5 秒；`test/dist-fresh.test.ts:23-30` 的 `beforeEach` 跑 `git init`，不受 `describe` 的时限管。

**验收。** 每条先有改前失败的测试。

<a id="rm9-532"></a>

### RM9.532 · 从楼下来的人：屋顶露台的门和靠墙的电梯都读错了入口 — `done`（#2426） · P2 · 0.5–1 日 · opus · 依赖 RM9.519

(1) 楼上卧室有门通向屋顶露台。`W_EXTERIOR_DOOR_ONTO_ROOF` 建议画 `outdoor deck`，照做后那扇门却成了“正门”，报 `W_ENTRANCE_INTO_PRIVATE`，楼梯口的步行距离也从 2,000 变成 12,100 mm。原因：`src/analyze.ts:1005-1006` 见到任何 `outdoor` 就当作从地面进来，`privacy.ts:908-909` 又没读 `building.enteredFromBelow`。那层有楼梯通上来、门外是下层屋面时，不把它当正门。(2) 电梯总从 `bottom` 边进（`src/vertical.ts:227`）；那一边贴着墙时，楼上的通行检查不声不响地停了，覆盖率仍说查过。改用前面有地面的那一边；都没有时写进覆盖率。

**验收。** 两例改前都失败；露台例照提示改后没有新警告；电梯例的镜像给出同样的结果。

<a id="rm9-533"></a>

### RM9.533 · 楼梯检查会被写反的 `dir` 和阁楼自己的屋面关掉 — `done`（#2426） · P2 · 0.5–1 日 · opus · 依赖无

(1) 下层的楼梯写成 `dir down`，图被当作没问题，还关掉了陡度和洞口两条检查（`src/lint/rules/stairs.ts:630`、`:712`、`:1177` 只读 `dir up`）：相邻两层的下一站写着 `down` 时要报告，自动扶梯除外。(2) 阁楼自己写 `roof … ceiling` 时，楼梯口净高不查（`src/analyze/stair-headroom.ts:551` 只读从下层带上来的屋面）。同一座房子把屋面写在下层会报 1,539 mm；提示还建议把屋面写到本层，照做警告就没了。

**验收。** 两例改前没有报告，改后有；两种屋面写法给出同一个净高；语料报告的变化逐条列出。

<a id="rm9-534"></a>

### RM9.534 · 门一开就是楼板上的洞，没有警告 — `done`（#2426） · P2 · 0.5 日 · opus · 依赖 RM9.533

二层的门后面整片是 `void`（挑空），`lint` 一声不响，`describe()` 还说那间房走得到。门或门洞外侧、与洞口同宽、进深 300 mm 的一条，如果落在同一层的 `void` 里，就给一条警告。

**验收。** 门外整片是洞、只有一半是洞、洞在 300 mm 以外各一例；楼梯自己的洞口不误报；语料里不新增报告，有就逐条列出。

<a id="rm9-535"></a>

### RM9.535 · PDF 把要拆的墙画成实线，还在每个门口画一个框 — `done`（#2417） · **P1** · 0.5 日 · opus · 依赖无

1.77.0 的 PDF 与 SVG、PNG 不一致，也没有提示。(1) `status demolish` 的墙和它的图例应是虚线，PDF 画成实线；轴线、用地边界的线型也丢了。原因：`applyPaint`（`src/export/pdf.ts:127`）只读 `paint.dash`，SVG 以 `node.lineType` 为准（`effDash`，`src/backends/svg.ts:106`）。两处共用一个函数。(2) 门和门洞的遮盖形状没有填充也没有描边，PDF 仍照上一支笔描了出来（`pdf.ts:141` 的最后一个 `else`），门口像被墙封住。结束路径而不画。(3) 没写 `paper` 时 1 mm 当作 1 pt，大于 14.4 m 的图超过 PDF 单边 14,400 pt 的上限：超过才缩小，其余图逐字节不变。

**验收。** 每条先有改前失败的测试，读 PDF 里的绘图指令，不只看文件生成；会变的 PDF 锁定值逐个列出，SVG 不动。

<a id="rm9-536"></a>

### RM9.536 · DXF 在门口画封闭的框，打开时只看到图的一角 — `done`（#2417） · P2 · 0.5 日 · opus · 依赖 RM9.527

(1) 同一个看不见的遮盖形状在 `A-DOOR` 上成了四条线，没有门扇的洞口像被封住（`src/export/dxf.ts:1528`、`:1541` 不看 `paint`）。`doors`、`openings` 里没有填充也没有描边的形状不输出；`A-FLOR` 的房间轮廓照旧。`src/elements/opening.ts:46`、`door.ts:343` 的注释说 DXF 靠它找门口，一并改正：两侧的墙头已经标出位置。(2) 当前视图固定在 (0,0)、高 1,000 mm，也不写 `$EXTMIN`、`$EXTMAX`（`:1129-1146`、`:1060`）：按图的范围写。

**验收。** ezdxf 读回：洞口处没有横线，范围与图一致；会变的 DXF 锁定值逐个列出。

<a id="rm9-537"></a>

### RM9.537 · 托管 `fix` 的预算看不到两条家具检查的工作量（#2404 评审余项） — `done`（#2428） · P3 · 0.5 日 · opus · 依赖 RM9.137

`lint()` 的撞墙检查和坐便器侧距检查不记步数（`src/lint/fixture-paste.ts:90`、`:111-113`），证明 `while` 改写的预算因此少算。先量：一面长墙、约 300 道密隔墙、约 40 件靠墙家具、七个计数 `while`，按估算约 6 秒，而服务上限是 5 秒。慢就用单独的计数交给这个预算；`reroll()` 的计数和锁定值不动。

同一次评审的两件小事：一个请求里的几次 `fix` 共用预算，“没有试”的理由要说明这一点，并提示单独再调一次（`packages/mcp/src/tools.ts:456`）；回滚时改前的错误数含 `lint()` 的，改后只数编译的（`:1529-1533`，命令行 `commands-author.ts:342-345` 相同），两处一起改成同口径。

**验收。** 该方案在托管服务里的实测时间写进 PR；超出时先停下证明并返回结果。

<a id="rm9-538"></a>

### RM9.538 · 检查规则给出的修复也会改坏循环里的其他元素 — `done`（#2417） · **P1** · 0.5–1 日 · opus · 依赖 RM9.524、RM9.528

与 RM9.524 同一个毛病，出在 `lint()` 的修复上，而且 `arch fix` 不加 `--unsafe` 就会用。已重现：`W_FIXTURE_BACK_TO_ROOM`（循环里两面对墙的坐便器在 180 与 0 之间来回翻，直到轮数用完，最后总有一个是错的）、`W_POCKET_RUN`、`W_DIM_INSIDE`。只读过代码的：`W_SWING_OBSTRUCTED`、`W_DIM_OVERLAP`、`W_DIM_TEXT_MISMATCH`、`W_ALIAS_MATCH`、`W_ROOM_PAST_ROOF`，以及 `doorway-move.ts`、`furniture-relations.ts`、`footprint.ts` 里的移动。

`reconcileSharedFixes`（`src/lint.ts:271-333`）已会处理 `place` 两次的组件，让它也认得循环和直接调用的组件，不另写一套。各元素要同一个改法时可以保留。

**验收。** 每个代码一例循环、一例组件：要么没有修复，要么改完全部元素都对；只画一个元素的语句，修复逐字节不变。

<a id="rm9-539"></a>

### RM9.539 · Plan JSON 的 `opening host` 余项（#2403） — `done`（#2539） · P3 · 0.25 日 · opus · 依赖 RM3.1c

- 要拆的墙的 id 恰好是 `exterior` 这类类别词时（`walls from rooms … status demolish` 的外圈总是），门在往返后被拒绝，却没有报告（`src/plan-json/to-json.ts:165-169`）：留下拆除后的宿主，两者的墙不同、写出的词又正是被拆墙的 id 时也报告。
- `GAP_REPORTS` 只钉住子句名：`examples/library.arch` 再钉住三扇门的 id。
- `docs/language-reference.md:4496` 与更新日志补一句：被拆的墙换成另一类别的墙时也会报告。

**验收。** 第一条有改前不报的例子（`wall id=exterior … status demolish` 加一面新墙）；没有拆除的方案输出不变。

<a id="rm9-540"></a>

### RM9.540 · 给下游读取方的说明：从公开输出推出墙、洞口与坐标 — `done`（#2415） · P3 · 0.5 日 · sonnet · 依赖 RM9.414

只动文档。语言参考“Plan JSON 是出口”一节补上：坐标怎样换成公制、Z 轴向上；用 `describe --facts depends` 的 `hostWallId` 找宿主墙；推导墙的方向规则；交接怎样归类；自动 id 会重排，不要保存。同一节说推导墙可从 `derived_walls` 读到，而那里没有几何，一并改正。依据与核对过的脚本见[核对稿](design/blender-reader-facts.md)。

**验收。** 每句都能用当前命令行重现；不承诺新字段。

<a id="rm9-541"></a>

### RM9.541 · `W_ROOM_NO_CLEAR_PATH` 每个入口都读遍整间房的网格（#2399 评审余项） — `done`（#2428） · P3 · 0.25 日 · opus · 依赖 RM9.519

`src/analyze/occupancy.ts:321-329` 为每个入口扫两遍房间网格，双扇门现在扫三次，已经慢的图最多慢三倍。只看够得着的那几格（341 mm 内）。同时把 `W_PATH_TOO_NARROW` 的提示在只剩窄扇时也指出是哪扇门（`src/lint/rules/circulation-facts.ts:636`、`:692-694`）。

**验收。** 结果逐字节不变，只有第二条的提示变；大房间多门的方案给出前后时间。

<a id="rm9-542"></a>

### RM9.542 · 文档里九处与 1.77.0 实际不符的说法 — `done`（#2417） · P2 · 0.5 日 · opus · 依赖无

2026-12-25 用发布版跑遍 174 个完整示例、320 个诊断条目和约 130 条命令找到，每条都重现过：

1. `compile -f txt` 会写出 `plan.txt`，不会把文字平面图打到标准输出（`docs-site/guide.md:60`、`docs-site/agents.md:106-107`）：改成 `-f txt -o -` 或 `preview --ascii`；多层图还要 `--level <n>`。`skills/` 与 `plugins/` 里的同一句等 Claude 目录申诉结束后再改，记在这里。
2. `docs/language-reference.md:1939-1941` 说 `room polygon` 的弧边不支持，其实支持（同文件 1802 行起）：删掉那句。
3. 从北或西进入的楼梯：`:2787-2789` 教人对调尺寸，结果是 `E_VERT_SIZE`；改成放进组件再 `mirror y`（横跑用 `mirror x`），与 `spec.llm.md:83` 一致。
4. `docs-site/examples.md:719-720` 说教室示例通过无障碍检查，实际有 `W_WC_SIDE_CLEARANCE`（425，需 450 mm）：把 `examples/classroom-block.arch:101` 的坐便器移 25 mm，锁定值先列出。
5. `docs/analysis.md:65`、`:345`、`:348`、`:353` 的 studio 数字过时：窗朝 W，浴室 4200 mm / 2.04，卧室到浴室 4600 mm / 1.3。
6. `docs-site/examples.md:593-594` 图书馆：公共区 10 间 973.06 m²，员工区 2 间 197.5 m²。
7. 花园住宅的地面：15 块，11 种里的 9 种（`docs/language-reference.md:3709`、`docs-site/examples.md:208-209`）。
8. `docs/analysis.md:1208` 应为 25 of 27；`docs-site/examples.md:357` 应为 41 件家具。
9. `docs-site/agents.md:139-140` 与 `llms.txt:123-124` 缺退出码 4（源码已变，重读再改）。`skills/`、`plugins/`、`llms-full.txt` 与 `scripts/gen-llms-full.ts:128` 也漏了它，等 Claude 目录申诉结束后一起改，记在这里。

**验收。** 每处用当前 `main` 的命令行重跑一次再写。能从真源取的数字加一条守卫测试，免得再过时；不为每个数字造新机制。

<a id="rm9-543"></a>

### RM9.543 · 改造方案：拆掉的墙留下的通道算错 — `done`（#2428） · P1 · 1 日 · opus · 依赖无

用 1.77.0 重现（2026-12-25）。都出自 `src/analyze.ts:583-630` 的 `openRunsOf`：

- **新墙补在原位，仍算 4 米宽的通道。** 拆旧隔墙、在同一条线上砌新墙、没有门：卧室其实封死了，`describe()` 却说能到，`validate --strict` 通过。每段要减去同一条线上还立着的墙。
- **净宽从中线量到中线。** 900 mm 宽的走道两侧墙厚 300，实际只剩 600，报 900，`W_PATH_TOO_NARROW` 不出。量到仍立着的墙面。
- **拆掉的弧墙仍把两间房隔开**（`:591` 跳过弧）：报 `W_ROOM_DISCONNECTED`。弧墙也给一条连接。

**验收。** 每条先有改前失败的例子；没有 `status demolish` 的方案逐字节不变；语料里变动的行先列出。

<a id="rm9-544"></a>

### RM9.544 · `dims auto` 量到了拆掉的墙 — `done`（#2428） · P1 · 0.5 日 · opus · 依赖无

400 mm 的旧外墙换成 200 mm：总尺寸标 8300，应为 8200（同一张图上的 `dim faces` 与 `bbox_outer` 都是 8200），门窗链也跟着错；`dims auto walls` 会在拆掉的隔墙处断开。语言参考写的是“图纸量的是拆除之后的方案”。`src/scene-build.ts:1334` 的 `drawnView(plan)` 传给了 `synthDims`（`:1611`），应传只含现存与新墙的方案；拆掉的墙的墙厚标注单独判断并写明。

**验收。** 总尺寸与 `bbox_outer`、`dim faces` 相等的测试；没有拆除的方案逐字节不变。

<a id="rm9-545"></a>

### RM9.545 · 弧墙旁的两处误报：门的墙垛、靠墙的洁具 — `done`（#2417） · P2 · 1 日 · opus · 依赖无

- 弧墙两端碰到一面墙，中间离它很远，两端之间的门却被拒（`E_OPENING_NIB`，没有图），用墙编号写的门得到假的 `W_OPENING_AT_JUNCTION`。`src/opening-junctions.ts:119-141` 把弧的两端合成一段，应每端各一段。
- 圆形卫生间里没有一个位置能让洁具算“靠墙”：`isAgainstWall`（`src/analyze.ts:1277`）用了跳过弧的查找（`src/fixture-orientation.ts:218`）。后面两角都在弧墙面的容差内就算靠墙；推导朝向的规则不变。先查 backlog 5.6 与 3.15。

**验收。** 真的站在门洞里的弧端仍报；直墙方案逐字节不变。

<a id="rm9-546"></a>

### RM9.546 · `impact` 对镜像和 `clear` 的改动说“没有变化” — `done`（#2417） · P2 · 0.25 日 · opus · 依赖 RM9.509

家具加上 `mirror` 或改 `clear front`，`impact` 报 `Changed (0): none`，带 `--lock` 时同一份报告却说锁定的家具变了。`src/id-deltas.ts:59` 的 `keyOf` 去掉了所有带下划线的字段，这两项正好存成 `_mirror`、`_clear`。把它们加进家具的指纹，再查一遍别的元素有没有同类字段被漏掉。

**验收。** 每个作者能写的子句改一次，`impact` 都有一行，或在 `coverage.not_read` 里写明。

<a id="rm9-547"></a>

### RM9.547 · 3D 给敞开的庭院和围墙花园盖上了屋顶 — `done`（#2417） · P1 · 1 日 · opus · 依赖 RM9.326

用发布版 `archlang-3d` 0.15.0 重现（2026-12-25），方案没有写 `roof` 时：

- `examples/courtyard-family.arch` 的 `outdoor id=court patio` 上方有一整片屋面（3000 至 3150 mm），`section` 也画成封闭的房间。
- 房子后面 1800 mm 高的花园围墙，被算进屋面范围：整块草坪在 2800 mm 处被盖住；一道直的花园墙上方悬着 200 mm 宽的屋面。没有任何警告，账本只写 `roof-default-footprint`。

`packages/archlang-3d/src/walls/ownership.ts:129-130` 只留外圈、丢掉洞；`mesh/build.ts:533` 在每圈上铺假定的屋面。

**要做。** 假定的屋面避开 `outdoor`；写明的高度低于层高、又不围着任何房间的墙不算屋面范围；墙圈里没有房间也没有 `outdoor` 的洞照旧盖住，但在账本里写明。阳台、门廊这类有顶的 `outdoor` 按现有规则，先查清哪几种该露天。

**验收。** 写明 `roof` 的方案网格逐字节不变；会变的 GLB 锁定值先列出；剖面与 3D 一致。

<a id="rm9-548"></a>

### RM9.548 · Plan JSON 与 MCP 的参数：不认识的键、两种输入同时给、说不清的拒绝 — `done`（#2417） · P1 · 1 日 · opus · 依赖 RM9.137、RM3.1c

- **不认识的键被无声丢掉。** `plan_json` 里写 `doors`、`windows` 或房间的 `name`，回复 `ok:true`、没有诊断、图上没有门窗。schema 写着 `additionalProperties:false`，`src/plan-json/from-json.ts:186-243` 却不查。**已定（协调者）：** 给警告，不改成错误，免得存着多余键的旧文件打不开；每个键一行，写明被忽略和最像的正确键（`doors` → `openings`）；只在输出里有的键不报。
- **`source` 与 `plan_json` 同时给时，`source` 被无声丢掉**（`packages/mcp/src/tools.ts:643-653`、`:978`），回复还带着它的 `source_hash`。按说明“二选一”，两个都有就以 `arguments` 拒绝。
- **`edit` 对相对定位的房间只回一个 `unsupported-shape`。** 命令行有完整的一句话（`src/cli/commands-edit.ts:41`），MCP 也给出，并写进工具说明。

**验收。** 每条先有改前失败的测试；不涉及的输入回复逐字节不变；警告有总数上限。

<a id="rm9-549"></a>

### RM9.549 · `validate` 的房间关系图在两层有同名房间时判错 — `done`（#2417） · P1 · 0.5 日 · opus · 依赖无

房间编号只要求在一层里唯一。两层都有 `hall` 和 `bath`、楼上的卫生间没有门时，`{"hall":["bath"]}` 仍通过；按标签写时又说楼上的房间不存在。`src/plan-json/check-graph.ts:64-70` 跳过了见过的编号，边也只按编号记。改成按楼层加编号；标签在全部房间里找；编号有歧义时说明并给出写法。楼梯也算一条连接，`docs-site/cli.md` 与工具说明却写“室内门的相邻关系”：写清楚。

**验收。** 编号不重复的方案结果逐字节不变。

<a id="rm9-550"></a>

### RM9.550 · Markdown 插件只画最底一层，不说还有别的层 — `done`（#2415） · P2 · 0.5 日 · opus · 依赖无

`arch` 代码块里写两层的方案，只出一张图，没有提示（`packages/markdown/src/render.ts` 的 `renderArchFence` 用 `result.svg`，不看 `pages`；`remark.ts` 同样）。

**要做。** 代码块的信息行可以写 `level=2`，做法与 `<arch-plan>` 的 `level` 一致；没写时照旧画最底层（已有页面不变），并在 README 与插件说明里写明；写了不存在的层，给出已有的错误样式。

**验收。** 单层与没写 `level` 的输出逐字节不变；三个入口都有测试。

<a id="rm9-551"></a>

### RM9.551 · 照提示改会改坏：补墙的那行让方案画不出来，窗台的修复删掉作者的数字 — `done`（#2431） · P1 · 0.75 日 · opus · 依赖 RM9.524

用 1.77.0 逐字照提示做过（2026-12-25）：

- `W_BOUNDARY_NO_WALL` 给出一行新的 `wall`，但那条线上已有半道墙：照贴后 `E_OPENING_HOST_AMBIGUOUS`，没有图（`src/lint/rules/enclosure.ts:724`、`:730`）。缺口接着一道墙的末端时，提示改成把那道墙延长到某点；整条线上没有墙时才给新的一行。
- `E_SILL_ABOVE_HEAD` 的安全修复删掉 `sill`：上下写反时（`sill 2100 head 900`）错误还在，2100 却没了；高窗（`sill 2200`）悄悄变成 900 的普通窗（`src/datum.ts:296-306`）。两个数都写了、对调后成立，就提议对调；默认窗台不低于窗头时不给修复；其余降为 `maybe-incorrect`。

**验收。** 每条把提示贴回去再检查一遍，原来的发现消失，也没有新的。

<a id="rm9-552"></a>

### RM9.552 · 门扇的提示来回打架，或推荐放不下的门 — `done`（#2428） · P1 · 1 日 · opus · 依赖 RM9.521

- `W_SWING_OBSTRUCTED` 说换铰链一侧就好，修复照做后出现 `W_LEAF_ACROSS_DOORWAY`，它又让人换回去（`src/lint/rules/doors.ts:204`、`:737`）。
- 明知换铰链没用，仍把它排在第一条（`:228`）；另一个开向从不试（`:229`）；推荐的推拉入墙门放不下（`:242`），贴的那行还丢了编号。随机方案里，换铰链的提示约十次有九次没解决，入墙门约一半带来新的发现。

**要做。** 两条规则共用一个“换过之后是否干净”的判断，查家具、柱、全部门扇和全部门洞的通行区；只说查过成立的办法；入墙放得下才说 `pocket`，否则 `sliding`；保留编号。都不成立就如实说，不给修复。

**验收。** 随机方案里照第一条提示做，不出现新的门扇发现；写出改前改后的比例。计算量记账，不抬上限。

<a id="rm9-553"></a>

### RM9.553 · 四条照做没用或做不到的提示 — `done`（#2431） · P1 · 1 日 · opus · 依赖 RM9.519

- `W_STAIR_RISER_TOO_HIGH`：加长总往一头加，正好占掉落地前的空位，出现 `W_STAIR_NO_LANDING`（`src/lint/rules/stairs.ts` 的 `freeEdge`、`redrawFor`）。试另一头，并提到楼上的 `void`；两头都不行就说明。`W_STAIR_TOO_STEEP` 用同一处。
- `W_DOORWAY_BLOCKED`、`W_FURN_CLEARANCE`：让人把 300 深的柜子缩 300（`doorway.ts:77`、`:116`，`furniture.ts:358`）。剩下的尺寸不合理，或是有目录尺寸的洁具，就不提缩小。
- `W_LEAF_TOO_WIDE`：1220 到 1399 宽的门改成双扇，每扇又不到 700（`doors.ts:942`）。取 `max(宽, 2 × 最小门宽)`。
- `W_PATH_TOO_NARROW`：窄处是家具，提示却说把门加宽（`circulation-facts.ts:324-328`）；路上的门都够宽时去掉这句，先说是哪几件家具。

**验收。** 每条把提示照做一遍，原来的发现消失，也没有新的；做不到就不写。

<a id="rm9-554"></a>

### RM9.554 · `repair` 把组件里的家具移到错的地方，还说成功 — `done`（#2417） · P1 · 0.75 日 · opus · 依赖无

用 1.77.0 重现（2026-12-25）。组件放在 (1000,500)，里面的床离墙 50 mm：`repair` 把平面坐标 (1150,1500) 写进组件的局部位置，床移开约 1.2 m，检查却干净。转 90° 的组件里，浴缸的朝向也写错。`src/repair.ts:2829`（`applyWrite`）和约 2253 行从没用过组件的逆变换；朝向那一半是 backlog SR.29 第 1 条。

**要做。** 位置和朝向都先换回组件坐标再写，做法与 `src/lint/rules/furniture.ts:511` 一致。一条语句画几件（组件放了几次、循环）时，不写只对其中一件成立的位置，按 RM9.524 的办法如实说没有解决。

**验收。** 八种转向与镜像各一条：修复后图上的家具与直接写在平面里的方案修复后位置相同；平面里没有组件的结果逐字节不变。

<a id="rm9-555"></a>

### RM9.555 · `set` 被无声忽略：导入时丢掉，写不认识的键没有提示 — `done`（#2429） · P1 · 1 日 · opus · 依赖无

- 文件里写了 `set door(swing: out)`，单独编译门朝外开，被别的方案 `import` 后朝里开，没有诊断（`src/ir/expand.ts:502`、`:545`，`src/import.ts` 的 `bindingsOf` 只带 `let`）。参考写着“画了一翼的文件就是那个组件”，所以这是错：组件用它自己文件顶层的 `set`。
- 反过来，主方案的 `set` 也影响导入文件里没写的门：改不改属于语言规则，**归所有者**；这张卡只在参考里写明现状。
- `set furniture(rotate: 90)`、`set dim(offset: 900)`、`set door(head: 2400)` 都没有作用，也不说（`src/parser.ts:2961` 的警告只管裸词）。任何元素不读的键都给同一个警告，写明能用的是哪两个；`spec` 那一行也写明。
- `against wall … side right` 站到了画面上墙的左边（`src/elements/furniture.ts:782-788`），与 `retaining right`、`swing in` 相反。不改行为，在 `docs/furniture.md`、参考与 `spec` 里写明哪一边是哪一边。

**验收。** 没有 `set` 的导入逐字节不变；语料里变动的行先列出。

<a id="rm9-556"></a>

### RM9.556 · 中文和日文盖住表格里的数字、伸出标题栏，没有警告 — `done`（#2429） · P1 · 0.75 日 · opus · 依赖无

门窗表里门宽 900 被房间名盖住看不清，十九个字的房间名压到面积数字，十八个字的项目名伸出标题栏左边，检查一条不报。`src/text-metrics.ts:133` 的 `textWidth` 每个字都按 0.62 em 算，中文实际约 1 em；`src/sheet-tables.ts:790`、`src/chrome-layout.ts:65`、`src/lint/rules/annotations.ts:1189` 都用它。同文件的 `inkWidth` 已经区分。

**要做。** 这三处用区分中日韩字宽的算法；表格按现有办法截断或换行，标题栏放不下时出 `W_TITLE_OVERFLOW`。先查 backlog N.6（只管 NOTES 表），能一起做就一起做。

**验收。** 只有拉丁字母的图逐字节不变；中文、日文、混排、全角标点各一条；渲染成图看过。

<a id="rm9-557"></a>

### RM9.557 · 3D：花园墙悬空、门槛上长草、剖面不再说漏画了地形 — `done`（#2424） · P1 · 1 日 · opus · 依赖 RM9.547

用发布版 `archlang-3d` 0.15.0 重现并看过成图（2026-12-25）：

- 室外地面低于室内时，花园墙和挡土墙仍立在室内地面的高度：`ground -600` 时墙脚悬空 400 mm，墙下还留着一条悬空的草；有地形时挡土墙下空 1400 mm。`mesh/site-ground.ts:33`（`plateOf`）、`:187` 把每道墙都当成房子的一部分。
- 草坪画满整块地时，草露在每扇外门的门槛上；地面更低时，房子四周还有一圈与楼板同面的绿线（`mesh/build.ts:3464` 的 `down.under`）。
- `ground` 和 `terrain` 都写了，剖面和立面不再说“没有画地形”（`scene3d/ground.ts:81-91`、`section/draw.ts:746`）。

**已定（受托，2026-12-25）。** 不围着任何房间的墙不算房子的底板，墙脚落到所在的地面；写明的高度从那里量，与花园里的柱子一致。草坪、种植、土、碎石、沙和水面压在封闭楼板上的部分不画；露台与平台照旧。漏画地形的说明只看有没有 `terrain`。

**验收。** 没有室外地面差、草坪不压房子的方案，GLB 逐字节不变；会变的锁定值先列出；`3d.md` 写明墙也随地面。

<a id="rm9-558"></a>

### RM9.558 · 3D：楼上露台下面的房间没有楼板 — `done`（#2424） · P1 · 0.75 日 · opus · 依赖 RM9.547

楼下客厅上方是楼上的露台（`outdoor deck`）时，200 mm 的楼板到房间边就停了，露台下只有 50 mm 的面层，剖面里客厅像是露天的；去掉露台反而会提示“没有写屋面”（`mesh/slab.ts:210`、`section/draw.ts:390`）。加一圈矮墙，楼板就正常。

**已定（受托，2026-12-25）。** 楼上的 `outdoor` 面，下面一层是房间的那部分，铺该层的楼板，并在账本里写一行；下面没有房间的部分照旧。

另：主屋山墙旁有单坡侧翼时，山墙端头与挡板外面同平面，板上透出一块墙（`cheekBoards`）；墙收在板后面。

**验收。** 楼上没有 `outdoor` 的方案逐字节不变；剖面、3D 和账本一致；会变的锁定值先列出。

<a id="rm9-559"></a>

### RM9.559 · 3D 楼梯：扇形踏步的扶手断成几截，折返梯的高处没有栏杆 — `done`（#2417） · P2 · 0.75 日 · opus · 依赖 RM8.6c

- 扇形踏步外侧的扶手每级一段，中间空 125 mm，像是断的（`mesh/stair.ts:844-858`、约 `:905`）。分级是有意的（RM1.2g）；在每次变高处加一根立柱，从低的一段接到高的一段。
- 折返梯上面一跑的内侧没有栏杆，近顶处落差约 2.4 m；`3d.md` 却写每个没有墙的侧边都有栏杆（`mesh/stair.ts:698-703`，`test/stair.test.ts:550` 锁着）。先查那条断言出自哪张卡、哪条裁定：没有裁定要求不画，就在邻跑低出三级以上的那段加栏杆；有裁定就只把 `3d.md` 的话改准。

**验收。** 没有扇形踏步和折返的楼梯逐字节不变；两跑之间不留穿插的构件；左右镜像各一条。

<a id="rm9-560"></a>

### RM9.560 · 编辑器里的“重命名”会改坏文件 — `done`（#2417） · **P1** · 1 日 · opus · 依赖无

用 1.77.0 重现（2026-12-25），其中三种没有任何报错：

- 字符串里调用的函数不改名，文件里后面同名的房间或家具反而被改（`src/lsp.ts:223` 的 `findNameSpan`，`:119`；字符串是一个整词，查找越过它往后找）。`examples/parametric.arch` 里给 `aream2` 改名就会坏。
- 不同块里的同名变量当成一个：`if` 与 `else`、两层的分区、内层遮住外层（`:160`、`:202-203`：算出最内层却返回第一个）。
- 函数自己的参数当成外面的同名变量（`:139` 不记参数）。
- 内层名字出现之前读到的是外层，却算到内层：`let n = n + i`、`for i in 0..i`（`:153`、`:190`）。
- 新名字不检查：`if`、`my width` 也给出改动（`:776`）。

跳转、悬停用同一套绑定，一起错。另：光标在 `room id=bath` 上改名会改到 `let bath`；悬停在名为 `constructor` 的 id 上显示 JavaScript 内部内容。改成已在用的名字有测试允许，不动。

**要做。** 绑定按编译器的规则算（最内层、先后次序、参数、各块各自的作用域）；字符串里 `{…}` 中的调用按它自己的位置找。不能是名字的新名字拒绝并说原因。

**验收。** 全部示例里每个可改的名字改一遍：编译结果除名字外逐字节相同。上面每条一条测试，先红。12 万字节的文件单次不比现在慢。

<a id="rm9-561"></a>

### RM9.561 · 编辑器小错：补全写重名字、注释里也弹补全、关掉文件后问题还在 — `done`（#2417） · P2 · 0.5 日 · opus · 依赖 RM9.560

- `on s1.l` 接受唯一的建议得到 `on s1.s1.landing`：建议是整个 `s1.landing`，编辑器只替换点后面的词（`src/lsp.ts` 的 `referenceItems`、`playground/src/arch-completion.ts`、VS Code 没有替换范围）。
- 注释和普通标签里也给 49 条建议，空格还会触发；`{…}` 里才该给（`:721`）。
- VS Code 的服务端没有 `onDidClose`：关掉文件后问题列表不清（`editors/vscode/src/server.ts`）。
- 参数提示把数组里的逗号也算上（`:920`）。

**验收。** 每条一条测试；VS Code 与 Playground 都测；体积预算不抬。

<a id="rm9-562"></a>

### RM9.562 · 有 `grid` 时 `strip` 的房间之间留缝或重叠 — `done`（#2417） · **P1** · 1 日 · fable · 依赖无

用 1.77.0 重现（2026-12-25）：`grid 100`、`strip right … gap 0`、三间 `size 1840`，得到 `E_ROOMS_NOT_TILING`，不出图，也不提网格；1860 时重叠；`strip left` 的第一间越过自己的原点 100 mm。随机 300 条里 132 条有缝或重叠。同样的房间用 `right-of` 写就对。参考写着“首尾相接”。

`src/ir/expand.ts:859` 的 `stripRooms` 先把没取整的尺寸加起来，每间房之后才各自取整。

**要做。** 每间房从前一间取整后的边开始，与 `right-of` 用同一套算法，不另写一套。四个方向、`gap`、嵌套在组件里、转向与镜像都一致。

**验收。** 随机方案里 `strip` 与逐间写 `right-of` 的结果相同；尺寸都落在网格上的方案逐字节不变；会变的语料行先列出。

<a id="rm9-563"></a>

### RM9.563 · `fmt` 去掉必要的括号，Plan JSON 导出读不回来的位置 — `done`（#2417） · **P1** · 0.75 日 · opus · 依赖 RM9.525

- `door … at (17000 % bay)`：`fmt --write` 写成 `at 17000 % bay`，方案从此 `E_PARSE`，命令却返回 0。`(k%2) * 1500 from start`、`1500 + (k%2)`、`((k%2)*30)%` 同样（`src/statement-print.ts:111` 的 `attachPosStr`）。
- Plan JSON 把 `at (p - 4000) from start` 原样写成 `"p - 4000 from start"`，文档里没有 `p`：读回来 `E_UNKNOWN_REF`，也不说丢了什么；组件参数同样（`src/opening-relation.ts:145` 起的 `posText`、`relationOf`）。导出算好的值；`describe` 的 `relation` 照旧写原文。

**验收。** 位置表达式随机生成：`fmt` 前后编译结果逐字节相同；Plan JSON 往返后图相同。加进 `fmt` 的语料律。

<a id="rm9-564"></a>

### RM9.564 · 摆放报错说错原因，照做放错地方 — `done`（#2426） · P2 · 1 日 · opus · 依赖 RM9.551

- 两个 `place` 的单元之间开门：`E_OPENING_HOST_AMBIGUOUS` 说墙断成几段、叫人删掉没写过的墙。点名两个实例，给出能用的写法 `on p.exterior at …` 或 `at (x,y)`（`src/opening-relation.ts:1660`、`:1669`）。
- `E_FURN_AGAINST` 让人写 `side left|right`，照做马桶进了卧室或到了屋外。默认中点不在这间房旁边时，直说并建议 `offset`（`src/elements/furniture.ts:814`）。
- `E_ATTACH_POS_RANGE` 的安全修复把门移到墙的端点，门穿过外墙（`src/attach.ts` 的 `attachClampFix`，约 50 行，有金样锁着）。移到门放得下的最近位置；放不下就不给修复。会动的金样先列出。
- `w[1.9]` 当成 `w[1]`、`w[-0.9]` 当成 `w[0]`，没有提示（`src/expr.ts:1096`）。改行为会让能编译的方案报错，**归所有者**；这张卡只在参考里写明现状。

**验收。** 每条把提示照做一遍，原来的错误消失，也没有新的。

**结果（#2426）。** `E_ATTACH_POS_RANGE` 的修复在 524 个随机位置里有 7 个会新添 `W_SWING_OBSTRUCTED`；原来的错误都消失，按 ADR 0011 仍标为可自动应用。

<a id="rm9-565"></a>

### RM9.565 · 合并列车、冒烟与报警的评审余项（#2407、TR26、RM9.278） — `done`（#2543；余项归 [RM9.665](#rm9-665)） · P3 · 0.5–1 日 · opus · 依赖 RM9.517

都不比现在的 `main` 差：

1. 漂移检查会运行重新生成的 `src/*.ts`（`src/manifest.ts:17`、`:20` 引入的两份），所以“漂移会判断内容”对它们不成立：在审查重点和 PR 正文里也点名，并改 `train.yml:54-56`。
2. 收窄的允许清单只在第二个任务里查：构建任务里也查一遍，试运行才看得出。
3. 本地门的钩子：`npx -w … tsx`、`cmd /c npx tsx`、`pnpm tsx` 等漏过；路径里带 `node` 的 `--prefix` 被误拒（`local-gate.mjs:116`）；`npm run check -- --prefix ../other` 仍漏过。修，或写成已知限制。
4. 损坏的 bundle 以 1 退出而不是 2；`test/local-gate-hook.test.ts:35`、`:332` 仍用 5 秒时限。
5. 旧的代码运行重跑变绿，会关掉更新一次红的 issue（`main-red.yml`）；排队慢的旧运行晚于新的红结束时也会。两次报警同时跑时，新写的“仍然红”会被另一次关掉；读接口偶尔 502 时不开 issue。
6. MCP 冒烟只认得核心版本：部署后 Worker 自己的改动分辨不出，要一个整个 Worker 的构建编号。

<a id="rm9-566"></a>

### RM9.566 · 第二波里顺带发现的小事 — `done`（#2543；余项归 [RM9.664](#rm9-664)） · P3 · 0.5 日 · opus · 依赖无

- `archlang md` 和文档站的 `<ArchLive>` 对多层方案只画最底层，不读 `level=`（RM9.550 只改了两个插件）。
- `open between` 的洞也给待拆的墙让位：300 厚的待拆墙让洞从 2900 变 2750，拆完留一小段墙垛。
- PDF 缺 `pdfkit` 时 `fix` 却叫人装 `@resvg/resvg-js`（`src/error-catalog-fixes.ts:115`）。
- 两处代码注释仍说墙在 `derived_walls` 里（`src/plan-json/types.ts:466`、`tools/plan-to-geojson/plan_to_geojson.mjs:148`）。
- `W_DIM_OVERLAP` 的修复只避开一条别的尺寸线（`dims.ts:541`）。
- `W_FIXTURE_FLOATING` 在离墙 100 mm 时不报；`keep` 点不到组件里的家具。先查是不是有意的。
- 封闭地面的计算超过上限时退回旧读法却不说（RM1.3e）：`access` 里写原因，`lint` 给一条覆盖说明。

<a id="rm9-567"></a>

### RM9.567 · 楼梯上来到哪间房算错，整层就被说成走不到 — `done`（#2428） · **P1** · 1–1.5 日 · fable · 依赖 RM9.532、RM9.533

用 1.77.0 重现（2026-12-25）：

- 二楼卧室盖在楼梯低的那一头，楼梯口在过道：算成从卧室上来，过道被误报“只能穿过卧室到达”，两间房的走动都量不出来。隔墙移 200 mm 就全对。楼梯下的封闭储物间会让整个二楼变成走不到。`src/vertical.ts:337` 的 `roomOfVertical` 取占地的中心；折返梯已经按下梯的那条边读（`steps_off`）。文档 `docs/analysis.md:717` 写着中心，约 811、872 行又写从下梯的边走。
- 同一位置上下两跑用两个 id（参考允许）时，中间那层的走动检查全部关掉，也不说；同样的方案用一个 id 就会报 500 mm 的窄处（`src/analyze/nav-grid.ts:528` 的 `withArrivalEdges` 只给到达的那部梯让出 300 mm）。
- `W_NO_ENTRANCE` 点错楼层：断开的是第二层，提示却叫人给第一层开门（`src/lint/rules/entrance.ts:97` 的 `stopElsewhere`）。

预览与改造的卡 H9 记着第一条的原因，但只说了反方向的一种后果。

**要做。** 起步和下梯各取那条边外面的房间，直跑、转角、折返、旋梯、放置过的组件一致；`describe`、走动、隐私深度与提示读同一处。先列出语料里会变的事实。

**验收。** 随机两层方案在八种转向镜像下一致；起步与下梯在同一间房的方案逐字节不变。

<a id="rm9-568"></a>

### RM9.568 · 楼梯事实的五处小错 — `done`（#2426） · P2 · 1 日 · opus · 依赖 RM9.533

- 上下两层对“哪头是上”说法相反（组件一层镜像、一层没有），没有警告（`src/lint/rules/vertical.ts` 的 `shaftFootprintMismatch` 只比轴向与重叠）。
- 顶层写 `dir up`：画出通向空处的 `UP`，还按不存在的一跑报太陡、叫人加长好楼梯（`stairTooSteep`）。直说上面没有楼层，问是不是 `dir down`。
- 绕方井一直左转的楼梯写成 `turn: "right"`（`src/vertical.ts:275` 只比首尾两跑）。
- 跳过一层的楼梯，踏步高只有真实的一半（`src/lint/stair-step-facts.ts`）：用整段爬升，或写省略原因。
- 井道里的电梯四周 0.88 m² 空隙被报 `W_FLOOR_UNASSIGNED`，叫人画已经画了的电梯。

**验收。** 每条照提示改一遍，原来的发现消失，也没有新的。语料里新增或变动的报告先列出。

<a id="rm9-569"></a>

### RM9.569 · 采光的两处读法不一致 — `done`（#2428） · P2 · 0.5–1 日 · opus · 依赖 RM9.528

RM9.528 之后，检查把通往室外的玻璃推拉门和房间上方的屋顶窗算作采光，别处还没有：

- `E_INTENT_NO_WINDOW` 与 taste 的采光评分仍只看普通窗。
- `status demolish` 的窗和玻璃门仍算采光。

**要做。** 这几处都读 `src/analyze/daylight.ts` 同一个答案。taste 若有锁定的分数，先列旧新值，不自己改。

**验收。** 同一方案在 lint、intent、taste、describe 里对“有没有窗”说法一致；只有普通窗的方案逐字节不变。

<a id="rm9-570"></a>

### RM9.570 · 3D 在大图上的两处平方级工作 — `done`（#2431） · P2 · 1–1.5 日 · fable · 依赖 RM9.523

实测（RM9.523，2026-12-25）：`splitTJunctions` 在一个 10,000 角点的房间上占 2.4 秒里的 2.1 秒，没有计数上限，130,000 角点 100 秒没跑完；`adaptPlan` 在 2,400 个独立附属房上要 13 秒；4,996 扇门在同一面墙上时 `storeyTrim` 占 4.6 秒。

**要做。** 先量出各自慢在哪一步，再用已有的索引或排序降到近线性；剩下的先计数再做，超出就记账、不静默丢。不抬上限，不按时间计。

**验收。** 672 份语料的场景、网格、剖面、立面逐字节不变；三种大图各给改前改后的时间；随机小图上新旧结果一致。

<a id="rm9-571"></a>

### RM9.571 · 待拆的墙还影响图纸大小和开口 — `done`（#2428） · P2 · 0.5–1 日 · opus · 依赖 RM9.544

- 选图纸比例的外轮廓（`src/ir.ts` 的 `outerExtent`）把待拆的墙也算进去。它们仍要画出来，所以**先查清**：虚线墙必须留在图面内，不许因此画出界；只有不影响画全时才改，否则写明原因、关掉这一条。
- `open between` 的洞给待拆的墙让位：300 厚的待拆墙让洞从 2900 变 2750，拆完留一小段墙垛。改成按留下的墙算。

**验收。** 没有待拆墙的方案逐字节不变；图纸判定以外的 `describe()`、`lint()` 不变。

<a id="rm9-572"></a>

### RM9.572 · 楼梯净高、入口和灶台提示的余项 — `done`（#2426） · P2 · 1 日 · opus · 依赖 RM9.532、RM9.533

- 四坡屋面或 `roof polygon` 下的楼梯没有净高读数，覆盖报告也不说；只有阁楼一层、楼梯写 `dir down` 时同样。能读就读，读不了要写原因。
- 楼层自己有落地的门时，走动仍会从屋顶露台的门开始算。
- `W_HOB_FRIDGE_GAP` 会盖住 `W_HOB_NO_LANDING`，挪走冰箱后才出现第二条。两条都报。
- 两个组件里同名的家具在 `repair` 的改动记录里并成一条，起点和终点来自不同的家具（源文件是对的）。

**验收。** 每条有例子和反例；语料里新增的报告先列出。

**结果（#2426）。** 第 1、3 条在这里；第 2 条由 [RM9.532](#rm9-532)、第 4 条由 [RM9.554](#rm9-554)（#2417）做完。

<a id="rm9-573"></a>

### RM9.573 · 会话检查工具漏选和多等 — `done`（#2424） · P2 · 1 日 · opus · 依赖无

2026-12-25 的会话反复遇到：

- `check:quick` 在第一组失败后停下，锁定值一动，后面真正相关的测试就没有跑，要再跑一遍才看到。改成各组跑完再一起报，退出码照旧是红。
- 改 `src/repair.ts` 时不选 `test/repair*.test.ts`，`--max 150` 也不选。查选取规则，列出还有哪些源文件选不到同名测试。
- `digest:preview` 要 7 到 12 分钟，只改注释或文档字样时也一样。能证明结果不会动时跳过并说明；证明不了就照跑。

- 改动会让手写的旧期望变红，会话里却看不到，到审查或 CI 才发现：#2405、#2399 和 RM7.1（`accessible-svg` 的快照、`acc-metadata`、`playground/test/embed-caption`）。`digest:preview` 不含手写期望、快照和 `playground/`。让 `check:quick` 按改动的源文件选到这些测试；选不到的在末尾列出名字。
- 新测试「修复前会红」没法在会话里证明（#2403、#2405）。加 `check:quick -- --only <测试文件>`：只跑点名的文件，同样串行、同样受锁；它不算通过门禁，输出里要写明。
- 会起进程或调用 git 的新测试没写时限，在 Linux 上不到一秒，在 Windows 上超过默认 5 秒而让 `main` 变红（#2410）。加一条守卫：这类测试必须写明时限，列出现有的例外。
- `.gitignore` 的 `node_modules/` 不匹配符号链接，`git add -A` 会把链接提交进去（#2408）。

**已定。** 只许多选、多报，不许少跑或放宽。

<a id="rm9-574"></a>

### RM9.574 · 屋面写了一部分时，平板不该穿过坡屋面，也不该盖住花园 — `done`（#2424） · P2 · 1–1.5 日 · fable · 依赖 RM9.547、RM9.280

三处都在“该不该给整层补平屋面”的同一个判断里（`packages/archlang-3d/src/mesh/build.ts`、`open-air.ts`、`roof-beside.ts`）：

- 坡屋面盖住四成房子时，整层的平板仍从它中间穿过（RM9.280 第 5 条，未做）。
- 写了坡屋面、又有大花园时，花园上会出现平板：占比把花园也算进去了。
- 室内一圈封闭的墙，在没有露天区域时会得到第二块重合的平板。
- 围墙花园里仍有楼板。先查清它是不是有意的地面，再决定。

**要做。** 先写清一条规则：平板只补“有房间、又没有写屋面”的部分。照它改，账本写明补了哪里、哪里没补。

**验收。** 每条的例子改前错、改后对；写满屋面和一点没写屋面的方案逐字节不变；变动的锁定值先列出。

<a id="rm9-575"></a>

### RM9.575 · `impact` 与 `diff` 在上层和按编号处仍会认错门 — `done`（#2428） · P2 · 1 日 · opus · 依赖 RM9.509

- 最低层以外的检查结果仍按名字对应，家具和门窗都是。
- `diffPlans`（`arch diff`）仍按编号对应没写编号的门窗：前面插一扇门，后面的都算移动。
- Streamdown 示例把行名当成上一版的编号（`packages/web-component/examples/streamdown/src/agreement.ts:634` 的 `was: name`）。

**要做。** 用 RM9.509 的按位置对应。`arch diff` 的输出形状不变；标 `by_number` 的写法与 `impact` 一致。

**验收。** 前面插门、删门、换次序三种改动，两层的方案里 `impact` 与 `diff` 说法一致；写了编号的方案输出逐字节不变。

<a id="rm9-576"></a>

### RM9.576 · 跨层楼梯在平面、检查与 3D 里要按同一段爬升读 — `done`（#2431） · P1 · 1 日 · opus · 依赖 RM9.568

RM9.568 让 lint 与 `describe()` 把跳过一层的楼梯读成一整段爬升，另外两处还按一层算：`src/elements/door-landing.ts` 判断平台上的门用一层层高（2800 加 2800、中间平台，门槛画在 1400，lint 说平台在 2800）；`packages/archlang-3d` 的 `mesh/build.ts` 把它建成两段各一层。

**验收。** 三处从同一份事实读爬升，平台标高逐一相等；跳一层、跳两层、负楼层、转向与镜像、中间层画了与没画各有例子。没有跳层楼梯的语料图面、`describe()`、`lint()` 与网格逐字节不变，会动的先列出。

<a id="rm9-577"></a>

### RM9.577 · 3D：三跑并排时中间一跑的外侧没有栏杆 — `done`（#2431） · P2 · 0.5 日 · opus · 依赖 RM9.559、RM8.6c

RM9.559 给折返楼梯上跑的内侧补了栏杆。三跑并排时，中间一跑挨着的另一跑可能高过它，也可能低过它，现在有一侧漏掉。逐个踏步按旁边那一跑的高差判断，两侧各自成立。

**验收。** 三跑、四跑并排，左右起步、转向与镜像、中间有墙与墙上开洞；落差不到三级的不加；端柱不插进墙和别的梯段；已有折返楼梯的网格不变。

<a id="rm9-578"></a>

### RM9.578 · 3D：两层高的天井上方是空洞，屋面仍盖住它 — `done`（#2424） · P2 · 0.75 日 · opus · 依赖 RM9.547

一层是露天天井，二层在同一处画了 `void`，没写屋面时默认平屋面仍把它盖住。RM9.547 只看同一层的院子。空洞下面最终落在露天面上的，屋面应在那里敞开；落在室内两层高空间上的仍要盖住。

**验收。** 两层、三层、空洞只盖住天井一部分、旁边另有室内挑空、中间层有露台各一例；屋面、剖面与账本一致；写了屋面的方案不变。

<a id="rm9-579"></a>

### RM9.579 · 语料的锁定摘要只写一份，各条规律引用它 — `done`（#2436） · P1 · 1–1.5 日 · opus · 依赖无

2026-12-25 在 `main` 上数过：`test/` 里写了 6,621 个 64 位摘要，不同的只有 3,157 个，3,464 个是重复抄写，最多的一个写了 59 处。许多 `*-byte-identity` 测试用同一个摘要函数（如 `allStoreysDigestWithDiagnostics`）对同一批图，各抄一份。于是一处已同意的改动要在 14 到 16 个文件里改同一个值（#2399、RM1.3e），两条分支只要各动一张图就互相冲突，重取锁定值也成了合并最慢的一步。

**做法。** 先写半页说明：哪些测试用的摘要函数、载荷和图完全相同。只有完全相同的才合成一份共用表（按摘要函数加图名），各测试引用自己的那些行；载荷不同的不动。`digest:preview` 和重取工具跟着读共用表。

**验收。** 改前改后各列一次「测试、图、摘要函数、期望值」的全集，两份逐行相同，一行不少。故意弄坏一张图的输出，原来会红的每条规律仍然红，并报出图名。同一处改动现在只改一行。每行旁边的历史原因保留在共用表里。两条各动一张不同图的分支能合并而不冲突，实测一次。

**边界。** 不改任何摘要的值，不删、不合并任何一条规律，不把几张图并成一个总摘要。做不到「一行不少」就停下，写明是哪一类。

<a id="rm9-580"></a>

### RM9.580 · 一张「难缠输入」表，让每个公开函数、事实和选项都跑一遍 — `done`（#2429） · P1 · 1.5–2 日 · fable · 依赖无

已有随机测试（`test/fuzz.test.ts`）和旋转镜像测试（`test/equivariance-*.test.ts`），但按需开启的 `describe --facts` 不在里面，新选项和 MCP 参数也不在。2026-12-25 的审查里，同一类毛病反复靠人读出来：出口事实按审查估算会印出约 370 MB，`acc_id_prefix` 约 520 MB，`label ""` 读成空名字，组件里 `id=north` 的墙被当成房间的边，四面围住的院子被当成室外。

**做法。** 在 `test/tables/` 放一张难缠输入表，每行一张小图和它为什么难缠：空标签、中文名、同名、同一组件放两次并一次镜像、`for` 里的元素、第二层、只有一层出现的楼梯、围住的院子、边上多一个顶点的多边形、与边名同名的 id、墙端没接上；再加几张按数量生成的：长链、一圈、许多重叠、超长的参数。

再写一条通用规律，对象从源头取，不手抄：`src/index.ts` 的公开函数、`describe` 的每个 fact、CLI 清单里的旗标、MCP 工具的参数。新增一个就自动进来；不适用的必须写进例外表并说明原因。每个都断言：不抛异常；同样的输入两次结果相同；结果里的每个 id 都在解析后的方案里；印出的字节数随图的大小有上限；整图平移后只差平移。

**验收。** 在 `main` 上先跑，把发现的真毛病逐条列出：小的在本卡修，大的写进「卡外发现」，暂时登记为已知，修好一条就必须删一条。把上面提到的毛病各种回去一次，证明会红（分支还没合并的，用等价的小改动代替）。写明整套多跑多少秒；超过 60 秒就分到几个文件并行。

**边界。** 不改预算和上限，不为通过而放宽断言，不改输出格式。

<a id="rm9-581"></a>

### RM9.581 · 检查与报告的小错：`taste` 的配置名、`demolished-runs`、两扇门的修法相撞 — `done`（#2466） · P2 · 0.75 日 · opus · 依赖 RM9.543、RM9.552

- `taste(src, { profile: "constructor" })` 能绕过配置名检查（`src/taste/index.ts`，查的是对象的继承属性）。改成按名单查，与 `lint()` 一致。
- 两扇门各自的开门修法单独都成立，一起照做会相撞（RM9.552 评审第 4 条）。一次只给能同时成立的一组，或写明只能改一扇。
- `src/analyze/demolished-runs.ts` 的 `joined()` 与别处的接头判断各写了一份：合成一份，或说明为什么不同。
- `pasteLandingCounters` 没有计费，2,400 个灶台要约 12 秒（评审推算，先实测）。
- 循环画的一排窗被 `grid` 挪动时没有 `W_GRID_SNAPPED`；被拒绝的屋面让窗户报「没有屋面」。

**验收。** 每条先复现，复现不了写明并划掉；各有例子与反例；默认语料的提示不变，变了先列出。

**余下。** 窗的 `W_GRID_SNAPPED` 只标 `at`：归 RM1.4c。

<a id="rm9-582"></a>

### RM9.582 · 命令行小错：静默丢弃的警告、文件名与退出码 — `done`（#2450） · P2 · 0.5 日 · sonnet · 依赖 RM5.2

- `compile -o -` 不打印普通警告。
- `validate --graph` 静默丢掉不是字符串的邻居：改成报错或警告。
- `new -o newdir/` 写出一个名叫 `newdir` 的文件：结尾是斜线时当目录。
- 自带模板跑 `validate --strict` 会因 `W_SCALE_WITHOUT_PAPER` 失败：改模板。
- `export` 的说明把三座楼梯写成「3 stairs: st」。
- CLI 与 MCP 的 `lock` 顶层 `ok` 含义不同：定为两边都能解析且 `lock.ok`（CRF12 选项 A，要随 MCP 版本发）。

**验收。** 每条有命令行测试；`--json` 的键不减；退出码的改动写进 CHANGELOG。

**已做（CRF12）。** `impact --lock` 顶层 `ok` 随 `lock.ok`，见 #2450。

<a id="rm9-583"></a>

### RM9.583 · 编辑器补全的两处小错 — `done`（#2450） · P3 · 0.25 日 · sonnet · 依赖 RM9.561

- 补全会给出写在后面的 `let`（声明之前不能用）。
- 演练场里减号后的补全把前后两个词当成一个。

**验收。** VS Code 与演练场各有测试；`compilerPath` 上限不抬。

<a id="rm9-584"></a>

### RM9.584 · 3D 与剖面的余项（RM9.557、RM9.558、RM9.568、RM9.305、RM9.280 评审） — `done`（#2448） · P3 · 1.5 日 · opus · 依赖 RM9.557、RM9.558

- **先核对同一楼梯（[RM-D444](rulings.md#rm-d444)）。** 原列的一层爬升和平台门错高已由 [RM9.576](#rm9-576)（#2431）修复，先复用其测试，足够的逐项核销。两段各 2800 mm，累计 5600，中点 2800。按层号与实例对照平面门槛、`describe`、`lint`、剖面、网格和实际步行，记录各自可读的爬升、平台、楼板洞口、沿程净高或未覆盖原因。分别查有无中间层、负楼层、镜像、删洞和错门槛。切视图不能改变建筑读数。只追新增失败，版本下限仍归 RM9.595。
- 老虎窗侧墙的墙端、翼屋檐口 25 mm 以内的补片、漫游走不上露台（RM9.558）。
- RM9.305 第 3–5 条，RM9.280 第 5 条。
- 大花园的坡屋面方案可能被配上平屋面；横向图的 3D 台面太短。
- 房间边与两片屋面夹角小于 0.3° 时，两种判断不一致。按同一截线独立手算两侧净高与低区面积，含屋脊、翼屋面、老虎窗边界和缺内衬。缺值与零分开，RM9.139、RM9.333 的口径不在本卡改。
- 露台例从同一门槛两侧试走，分开上下台阶、负落差、坡地、缺台阶标高与省略地形。相机跳到终点不算走通，缺设计信息不自动补写。独立平台标高仍按 RM9.454。

**验收。** 逐条先复现并放新旧图片；写了屋面的方案逐字节不变，变的列出原因。

<a id="rm9-585"></a>

### RM9.585 · 导出与坐标轴的余项 — `done`（#2456，随 #2457 合入） · P3 · 0.75 日 · opus · 依赖 RM4.2

- 净尺寸标注 `dims auto <mode> clear`（U.9）：先出一页设计稿，写清量到哪一面、与面积口径的关系，再决定做不做。
- 中文房名在 TXT 平面里把墙推开一格。
- `barn` 门的 `measures()` 漏了推开的门扇，超出模型范围时不报。
- `route` 没有 GBNF 规则；删掉 `roof` 从句的歧义要改语法，与净尺寸一起评估。
- 两层共用一个标签时只取最低一层（RM9.549 评审）。

**验收。** 净尺寸只交设计稿，不改语法；其余各有测试。

<a id="rm9-586"></a>

### RM9.586 · 英制书写的换算步骤 — `parked`（等有读者提出需要） · P2 · 0.5–1 日 · opus · 依赖 RM9.8b

所有者 2026-12-25 取消了 RM-D196 的十五天停止线。做 RM9.8 剩下的一步：把一张公制源文件整体换成英制写法（或反过来），图面、`describe()` 与 `lint()` 逐字节不变，换不准的数保留原单位并列出。

**验收。** 语料全部往返一次；体积、规格字数与模型范围三条停止线仍有效。

**已定（协调者，2027-01-02）。** 本卡的改写源文件，和 ADR 0037 最后一步的换算编译器常数，现在都不做：还没有读者提出过要哪一个。

<a id="rm9-587"></a>

### RM9.587 · 流程：MCP 垫片冒烟、列车预演、锁定值与 `ci.yml` 的对照表 — `done`（#2541） · P3 · 0.5–1 日 · sonnet · 依赖 RM9.573、RM9.579

来自会话的 Friction 行：stdio 垫片没有冒烟测试；列车失败前没有办法先在本地预演；改 `ci.yml` 时不知道哪条测试钉着哪一段。先查 RM9.573 与 RM9.579 做完后还缺哪条，只做缺的。列车日志把只读守卫的名字也写出来，不只写数量。

**验收。** 每条用一次真实失败验收；不新增必跑的检查，不放宽现有的。

<a id="rm9-588"></a>

### RM9.588 · 净高线在房名处断开时，标签不站在断口上 — `done`（#2428） · P2 · 0.5 日 · opus · 依赖无

来自 #1370（SunboX，2026-12-25，附例子和建议的改法）。`--overlay headroom` 的线在房名处断开，标签却按整条线找位置，会正好站在断口上，看着像房名的一部分。标签旁边至少有半个标签长的画出来的线才算可用的位置，否则换位置；都不行照旧用引线或报 `W_HEADROOM_NOT_DRAWN`。

**验收。** #1370 的例子成为测试；线没有断口的方案逐字节不变；`examples/` 里标签移动的列出并看图；新的扫描计费；提交写明建议来自 SunboX。

<a id="rm9-589"></a>

### RM9.589 · 导出 DXF 时墙体只连接一次 — `done`（#2447） · P2 · 0.5–1 日 · opus · 依赖 RM9.39

`toDxf` 按图层归档时把墙体连接再做一遍（`src/export/dxf.ts` 的 `wallRefiling`），绘图额度只管 `compile()` 与 `lint()`，第二遍不计。RM9.39 在本地 workerd 量到：206 字节的源文件，`/svg/` 719 ms，`/dxf/` 1,777 ms；最贵的约 2.1 秒（`docs/plans/hosted-export.md` §3.1），托管上限是 5 秒，平台上的 CPU 还没量。

先试：让 `compile()` 把已经连接好的结果留给导出用，不再做第二遍。做不到再把第二遍计入同一份额度，并写明哪些现在能导出的方案会被拒绝；那一步要所有者决定，这里只写方案。

**验收。** 语料每层的 DXF 逐字节不变；§3.1 的五个极端方案在同一台机器上重量，`/dxf/` 接近 `/svg/`；内嵌页体积不超上限；不抬任何上限。

<a id="rm9-590"></a>

### RM9.590 · 恶意输入表找出的产品毛病 — `done`（#2462） · P3 · 1–2 日 · opus · 依赖 RM9.580

RM9.580 的测试把它们记成已知；修好一处，就删掉 `test/tables/hostile-known.ts` 里那一行。每处先复现。

1. 墙面坐标的位数一变（99900 对 100100），墙体轮廓就换起点和走向：`chainLoops`（`src/geometry/joinery.ts`）按文字给顶点排序。形状不变，字节变。改了会动全部 SVG 锁定值，所以先写方案和要动的行，再定做不做。
2. `accessibility-advisory` 的路线警告在正文、提示和修法里各引一遍房间全名：6 万字符的名字带来 77 kB 输出。MCP 会截短（`echoName`），`lint()` 不会。
3. 开向围墙院子的门被 `describe().access` 算成入口，`lint()` 却说那块院子不属于任何房间。`exterior` 指什么是设计问题：先看 RM1.2b 怎样认围住的院子，再写建议。
4. 空标签 `""` 有的地方当成没有标签，有的用 `??` 原样读：`labelOf`（`src/lint/context.ts`）、`sheet-tables.ts`、`diff.ts`、`suggest.ts`。统一成一种读法。

另有三处（第五批评审）：`toIso([])` 与 `takeoffCsv(takeoffSummary(<编译不过的源码>))` 抛 `TypeError`；`cmdPreviewAscii` 把错误丢掉不说；约 70 m 宽的方案用默认倍率导出 PNG 会耗尽内存而中止。

**已定（2026-12-26，协调者受托）。** 第 1 条不做：图面完全一样，却要动 2,167 行锁定值；留在 `hostile-known.ts`，等有别的改动本来就要动这些行时一起做。第 3 条另开 [RM9.613](#rm9-613)。

<a id="rm9-591"></a>

### RM9.591 · 夜间检查：覆盖率分片超时，摘要行被当成密钥 — `done`（#2429） · P2 · 0.5–1 日 · opus · 依赖无

运行 51765424164（2026-12-25）红了两处。

1. 覆盖率三个分片都红，12-21 起几乎每晚如此。原因是带覆盖率时测试更慢，超过各自写死的时限：`test/lint-plan-budget.test.ts`（24 层，30 秒）、`packages/mcp/test/fix-cli-parity.test.ts`（60 秒）、`test/impact-reply-size.test.ts`（30 秒）。先量每条带与不带覆盖率的秒数；能减重复工作就减，减不了再只为覆盖率运行放宽时限。平常 CI 的时限不动，用例不删。
2. 密钥扫描把 `test/tables/dxf-before-extents.ts` 里 `examples/accessible.arch` 的 SHA-256 当成密钥（名字里有 access）。这一行已按惯例写进 `.gitleaksignore`。另一处是一条未合并分支上的草稿清单，备份后已删；全部分支重扫 0 条（2026-12-25）。余下的是第 1 条和下面的提前报出。还要让人在推送前就看到：`check:quick` 对新增的、`.gitleaks.toml` 不放行的这类行报出文件和行号，并提示怎样写。不放宽扫描规则。

<a id="rm9-592"></a>

### RM9.592 · `transform --keep`：缩放时让指定的房间或家具保持原尺寸 — `done`（#2481，结论：不做） · P3 · 1–2 日 · opus · 依赖 RM9.7

RM9.7 只交了整图缩放；`--keep` 写过一版，评审后拿掉了，留在分支 `wip/claude/rm9.7-keep`。难处：被保留的东西和其余的图之间，凡是写成关系的（`right-of`、`on w1`、`against`、共用的 `let`、`strip` 的份额）都会跟着变。

**要做。** 缩放前后把保留的部分与其余部分之间的每条关系都比一遍，包括保留部分读到的 `let`；有一条变了就默认拒绝，并说出是哪一条。

**验收。** 语料逐个跑：成功的，保留部分尺寸不变、关系不变；拒绝的，点名关系和行号。先看 0.9 倍下 38 个例子有多少能用（RM9.7 不带 `--keep` 时拒绝 24 个），能用的太少就只留设计稿。

**已量。** 示例的 49 间房按 0.9 倍缩放，没有一间能单独保持原尺寸，所以不加 `--keep`；重开的条件写在 #2481 合入的文档里。

<a id="rm9-593"></a>

### RM9.593 · `describe --facts egress` 的输出随房间数平方增长 — `done`（#2449） · **P1** · 0.5 日 · opus · 依赖 RM1.2b

**下一次发布之前做**：这个事实还没有随任何版本发布，字段现在还能改，发布后就不能。n 间房排成一串时，每间房的 `must_pass` 都列出全部前面的房间，路线里又写一遍，输出约 n² 项。它有步数预算，不会失控，但大图上又长又难读。

**要做。** `must_pass` 改成指向下一处必经之地，读的人顺着走；路线只写一遍。写明怎样从新写法读回旧的意思。

**验收。** `test/tables/hostile-known.ts` 里归在本卡名下的行删掉，`long-chain` 与 `ring` 的输出随房间数线性增长；`docs/analysis.md` 与 CHANGELOG 一起改；默认的 `describe()` 逐字节不变。

<a id="rm9-594"></a>

### RM9.594 · 第二波的检查与读图余项 — `done`（#2465） · P3 · 1–2 日 · opus · 依赖 RM9.551、RM9.567、RM9.35、RM9.87

合并时协调者记下的小事，每条先在 `main` 上复现，不成立的划掉。

- `gapsBetween` 在缺口朝外的 L 形阁楼里配错一对墙；浅于 300 mm 的柜子被隔壁房间的家具挡住（RM9.35）。
- 只有一间房、由楼梯上来的楼层报 `W_ROOM_DISCONNECTED`；自动扶梯按梯段中点读到达位置（RM9.567）。
- `W_DOORWAY_BLOCKED` 的“挪开”在有两件家具挡着时只点名一件（RM9.551）。
- 超过 `E_ELEMENT_LIMIT` 后，每间写了 `clear` 的房间还各报一次 `E_ROOM_CLEAR`；`fmt` 去掉尺寸里和式外面的括号（RM9.87）。
- 新墙与原有墙相接处的承重斜线有一段空白；图例行数是估算的（RM9.63）。
- `areasBeside` 与 `openAir` 仍是墙数乘轮廓数；超过约 17,000 个角之后，斜的细条不读（RM9.570）。
- 楼梯顶端紧贴一面墙时 `circulation` 量不到（RM9.567，已知限制）；花园墙上的楼梯脚下方地面更低时读不对（整合 D，已知限制）。

**验收。** 修一条配一条测试；只有这些形状的图会变，会动的锁定值先列出。

**余下。** 阁楼外圈缺口的配对归 [RM9.615](#rm9-615)。一间房由楼梯上来的那条在 `main` 上复现不了，已有测试守着。

<a id="rm9-595"></a>

### RM9.595 · Plan JSON 与镜像规律的余项 — `done`（#2475） · P3 · 1–2 日 · opus · 依赖 RM3.1 后半、RM1.5

- 往返一次后，`compile().diagnostics` 里的 `W_GRID_SNAPPED` 与 `W_UNKNOWN_MATERIAL` 不见了；`walls from rooms` 在源文件里的位置没有字段记（RM3.1）。
- 门窗与墙的书写顺序会影响 `circulation.entranceId`、`dims auto all` 和推出来的名字（RM1.5）。
- `strip left` 或 `strip up` 带小数尺寸时报 `E_ROOMS_NOT_TILING`；3D 对负的一半用 `Math.round`，正负不对称（RM1.5）。
- 3D 包声明的核心最低版本要跟上 RM9.576 改的爬升读法（m7）。
- 有台阶的围栏环，十字线仍按每格一条画（CRF1）。

**验收。** 每条先写出会失败的例子；改了会动锁定值的，先列行数再定做不做。

**已做（#2475）。** `walls_from_rooms.after_openings`；`dropped` 多报两类，`snap warnings` 与 `unknown materials`。书写顺序带来的三处差别保留原样（协调者定）。小数尺寸归 [RM9.616](#rm9-616)，3D 两条归 [RM9.617](#rm9-617)。

<a id="rm9-596"></a>

### RM9.596 · 写给代理的说明要补的句子（等插件申诉结案） — `parked`（CASE-341598A0 结案后做） · P3 · 0.5 日 · sonnet · 依赖无

申诉期间不改会进 `plugins/archlang/` 的文件（RM-D322）。结案后一次补完，字数上限不变：`clear`、`faces`、`load_bearing` 的用法；`scripts/gen-llms-full.ts` 的退出码说明仍缺 4，[主技能](../../../skills/archlang/SKILL.md) 已在 `--expected-hash` 处说明 4，只核对其余入口；`skills/archlang/SKILL.md:456` 的 “interior-door”；`skills/archlang-export/SKILL.md:72-73` 与第 5 步的 `--combine-levels` 和托管 DXF 地址；`plugins/archlang/README.md:26`。

**验收。** 每句对着当时的 CLI 跑一遍。

另有：[RM9.832](#rm9-832)、[RM9.915](#rm9-915)、[RM9.916](#rm9-916) 的 skill 文字；`skills/archlang/SKILL.md` 说 `--select` 的结果带 `filtered: true`，其实只有 `--level`、`--zone`、`--room` 带；同一文件里 220 KB 应为 241 KB；根 `SECURITY.md` 的 SVG 元素清单缺 `tspan`、`mask`、`title`、`desc`。

还有：`skills/archlang/SKILL.md` 和插件里的副本仍建议窄房间用 `sliding`，而它的净宽只有一半；`.claude-plugin/marketplace.json` 的署名。

<a id="rm9-597"></a>

### RM9.597 · 慢机器上的测试时限，和一次报全的会话门 — `done`（#2451） · P3 · 0.5–1 日 · opus · 依赖 RM9.591

2026-12-25 `main` 红过一次、夜间检查红过三次，都是没写时限或时限太紧的测试。Windows 上超过一半时限的测试现在会被点名（#2432）；覆盖率运行没有这样的提醒。

- 覆盖率的三个分片也列出用到时限一半以上的测试和钩子，不等它变红。
- `check:quick` 遇到第一个红的廉价守卫就停，改成把廉价守卫一次报全。

**验收。** 故意加一条带覆盖率时用掉六成时限的测试能被点名；两处廉价守卫同时红时一次看到两条。不改全局时限，不放宽任何检查。

<a id="rm9-598"></a>

### RM9.598 · 嵌入页的体积再腾出地方 — `done`（#2445） · P2 · 0.5 日 · opus · 依赖无

**大半已由 #2435 做掉（2026-12-26）：** 可读图的标题与通行图移出嵌入页，实测 319,930 → 312,425 字节，上限 320,000，余 7,575。编译路径 329,901、首次使用 412,244，上限按规则降到 339,000 与 423,000。余下是嵌入页再让出一些，并降它的上限。上限不抬。

做法照这一波用过的：把画图用不到的函数移到自己的文件，让嵌入页不加载；先用 `npm run size:estimate` 找最大的几块。

**验收。** 嵌入页再让出 3,000 字节以上，然后按规则（实测 × 1.025，取整到千）降上限；全部方案的 SVG、`describe()`、`lint()` 逐字节不变。

<a id="rm9-599"></a>

### RM9.599 · 测试工具升到 vitest 4（三条安全提醒） — `todo` · P2 · 1 日 · opus · 依赖无

GitHub 的提醒 6、7、15（2026-12-10，中等）：vitest 与 `@vitest/mocker` 在 4.1.12 之前有路径穿越和代码注入。只在开发时用到，不进 npm 包、网站和编辑器扩展；修复只在 4.x，本仓库在 3.2.7，是大版本升级。提醒 25（Pillow 的 `ImageMath`，`e2e/requirements-render.txt`，只在本机用）还没有修好的版本，代码里也没有用 `ImageMath`：核实后写明原因再关。

**验收。** 升级满 7 天的版本；测试条数与升级前相同，没有新的 skip；分片时间不变慢；`test/sequencer.ts`、覆盖率上限与 `settleWorkerRpc()` 照旧起作用。

**先等（2026-12-26，协调者建议）。** vitest 4.1.12 的 `engines` 要 Node 20，而 CI 在 Node 18 上跑全套；升级就得减少 Node 18 上的检查，归所有者定。建议与 2.0 放弃 Node 18 一起做。

**已定（[RM-D453](rulings.md#rm-d453)，2026-12-27）：** 现在不升，与 2.0 放弃 Node 18 一起做。3.x 最新的 3.2.7 没有修复；若 3.x 出了修复版，先升那个。

**2.0 一起做的还有：** 公开的 JSON schema 里，`allow` 的写法收紧，不认识的代号算错。v1 的 schema 按 [GOVERNANCE.md](../../../GOVERNANCE.md) 在同一个大版本里只增不收，所以现在保持宽松（[RM9.865](#rm9-865)）。

<a id="rm9-600"></a>

### RM9.600 · 墙的自由端缩短之后的读法（#2435） — `done`（#2452） · P2 · 0.5–1 日 · opus · 依赖 RM9.510

审查 #2435 时读出、没有复现的几处，先写出会失败的方案，写不出就关掉那一条。

- 走道宽度仍按端头多出半个墙厚来挡（`src/analyze/nav-grid.ts:1093`、`:494`），`src/analyze/column-parts.ts:65` 同样；`test/helpers/wall-solid.ts:45` 把端点周围排除在外，所以测试看不见。
- 折角附近，端头碰到的是没有画出来的尖角，也算碰到。
- 屋顶线提示里的“画出的端头”（`src/lint/rules/enclosure.ts:1839`）。
- 仍按多出半个墙厚读墙端：`label-placement.ts` 的 `wallQuads`（标签多避开半个墙厚）、`facade.ts:133`（曲墙的范围）、`elements/wall.ts:318`（没有轮廓时）。
- 接着站立墙往前的拆除墙，虚线画进站立墙半个墙厚；ADR 0027 现在这样写，改画法要先改说法。
- `examples/hexagon-pavilion.arch` 两侧的隔墙没有写到圆墙上，缝由 50 毫米变成 150 毫米：改示例的坐标。
- `playground/test/compile-worker.test.ts` 的限时测试没有上界，去掉限时也会过。

**验收。** 每条有先红后绿的测试，或写明为什么不成立。

<a id="rm9-601"></a>

### RM9.601 · 锁定值共用表的余项 — `done`（#2463） · P3 · 0.5 日 · sonnet · 依赖 RM9.579

- 三对方案读同一份源码却各有一行（`plans:studio-twin`、`plans:two-bed-twin`、`plans:widen-4000` 与 `test/walls-from-rooms/` 的三个）。
- 只有一条规律用的私有表没有空行规则，两条分支各动相邻的方案仍会冲突：`load-bearing`、`impact`、`opening-head`、`headroom`、`stair-under-roof`、`woflv`、`reroll-budget`、`rendered-theme`。

**验收。** 摘要的不同值一个不少、一个不多；守卫覆盖私有表。

<a id="rm9-602"></a>

### RM9.602 · 会话门提前量体积和 3D 锁定值 — `done`（#2438） · P1 · 0.5 日 · opus · 依赖 RM9.573

三天里打开体积超限在 13 个分支上红过，3D 锁定值在 5 个分支上红过，都要等 CI 跑到那一步。现在 `check:quick` 在推送前就量、就跑。耗时表的刷新移到 [RM9.603](#rm9-603)。

<a id="rm9-603"></a>

### RM9.603 · 会话门怎样挑锁定值测试，和耗时表的刷新 — `done`（#2451） · P2 · 0.5–1 日 · opus · 依赖 RM9.602

按九次绿色运行的中位数刷新 `test/.durations.json`，会让 `keep-digests`、`nav-grid-residual`、`browser-safety`、`block-stair-frames` 四个排不进 `PIN_SECS`：它们各只要 3 到 4 秒，是更便宜的锁定值测试多了，从便宜的取起就轮不到。抬到 80 秒也不够，所以没有抬（[RM-D445](rulings.md#rm-d445)）。

- 挑测试先看各盖住什么，再看价钱；`gen-test-durations.mjs --check` 打印每一项要多少秒，请人抬上限之前先有这个数。
- `clause-order-byte-identity` 要 36 到 56 秒，先减它的活。
- 然后刷新耗时表；仍不够时，按 RM-D445 最多抬到 67 与 47。
- `scripts/dist-fresh.mjs` 的构建记录加上根目录的 `tsconfig.json`；`scripts/import-closure.mjs:13` 的注释对反引号不成立。

**验收。** 五项都选得上，各有会变红的测试；七个分片的耗时相差 40 秒以内。

**余下。** 耗时表的刷新没做；`scripts/check-quick.mjs:75-76` 的文件头要写「`EXIT=1`，已记下拒绝时为 2」。都归 [RM9.612](#rm9-612)。

<a id="rm9-604"></a>

### RM9.604 · 构件放在负坐标时 `repair` 少挪一件家具 — `done`（#2442） · **P1** · 0.5 日 · opus · 依赖无

2026-12-26 主线的随机测试抽到（#2440；`test/fuzz.test.ts` “writes, when the component is only moved, what it writes at the root”，种子 1994802414）。在 bf1f64944 上可复现：

```
component body() {
  wall id=w_shell exterior thickness 100 { (0,0) (2000,0) (2000,2000) (0,2000) close }
  room id=r0 at (0,0) size 2000x2000
  furniture id=f0 wc at (0,56) size 1000x1200
  furniture id=f1 wc in r0 anchor top-left flush inset 300 size 800x500
  furniture id=f2 wc at (660,459) size 500x300
}
place body() as g at (-400,0)
```

写在根上，或放在 (0,0)、(400,0)、(-100,0)、(0,-400)、(5000,5000)，`f2` 都挪到 (700,1600)；放在 (-400,0)、(-2000,0)、(-5000,-5000) 时 `f2` 原地不动，仍与别的家具重叠。图没有画错，是少修了一处。把家具推回所属房间时，最近半格按整图原点取整。平移跨过零点后同一个半格会向另一侧舍入。#2442 在构件自己的坐标系中处理这一步。

**验收。** 上面八个位置写出同样的结果，这份方案钉成回归用例；随机测试不改松；没有放构件的方案，`repair` 的输出逐字节不变。

<a id="rm9-605"></a>

### RM9.605 · 各房间取整后的误差会让净面积提示判反 — `done`（#2446） · **P1** · 未估 · opus · 依赖 AF31、RM9.67 阶段 A

[RM-D446](rulings.md#rm-d446) 先立卡，另行实施。[两份四房输入及手算](design/gr5-replay.md)均无诊断。四间净宽各 2801 mm，净深 7760，精确合计 86.94304 m²，逐间取两位再加为 86.96。下限 86.95 时，净面积提示为 `within`。净宽改成 2806 时精确合计 87.09824，表内 87.08，下限 87.09 却报 `outside`。主断言 `totalAreaM2` 按轴线检查，两次均通过是预期行为。

**核查。** `src/analyze/room-union.ts` 对重叠部分量并集，对分离房间加已取整的行。追踪各个独立取整项、跨层累计和缺数路径。核 `src/intent.ts` 的 `net_total.verdict`、`holds` 及各读取方能否用单次半步 0.005 m² 判断多项合计。保留 ADR 0027 的表内对账、原面积断言与公开输出口径，不改默认分数或扩大语法。

**验收。** 用独立整数面积作对照。若可取得可信的未取整面积，首例不足、次例达标。若只有取整值，累计保守误差界，跨界给 `undetermined`，缺测给 `unmeasured`，均不可据此宣告全部满足。另测远离阈值的正反例、刚好在界、单房、跨层、重叠组件、与不重叠房间混合、上限、预算省略。保留中心线判定，独立核净值提示和覆盖结论。不得靠统一放宽容差或全部拒绝过关。

<a id="rm9-606"></a>
### RM9.606 · 由外部脚本按现状图推导状态的示范（#1909） — `done`（#2455） · P2 · 0.5–1 日 · opus · 依赖 RM9.309

[设计稿](design/status-from-as-built.md)选定的方案 B 的最后一步：核心不改，`tools/remodel/` 加一个脚本，从 `diffPlans` 或 `impact --json` 写出设计稿「The host's record」那种记录。容差由使用者给；手写 `status` 与比较矛盾的单独列出，不改写源文件；没比较到的都进 `not_compared`，空的变化列表不能当成「全是现状」。逐层比较已随 1.78.0 发布。

**验收。** 设计稿那张表每行一例，另加多层、屋面、矛盾、解析失败各一例，期望值手写。公开输出缺字段的行列成已知限制。合入后贴到 #1909 并关闭它。

<a id="rm9-607"></a>
### RM9.607 · 净面积判断的余项（#2446 评审） — `done`（#2491） · P3 · 0.5 日 · opus · 依赖 RM9.605

- `src/intent.ts` 的 `boxPairs` 把全部房间对一次放进内存：约 500 万对仍在步数之内。改成在循环里逐对处理。
- 没有测试走到「合计减去每对共用面积」这个下界、`!pairs` 和 `both === undefined`；斜墙房间与弧形房间重叠 1 mm 也没有测试。
- 有任何 `W_ROOM_OVERLAP` 时，轴线口径的 `totalAreaM2` 退回已取整的印出合计；`src/lint/rules/per-room.ts` 的 `netAreaM2` 对净面积规则先取整到 0.01 m² 再比。先写出判反的例子，写不出就划掉。

**验收。** 每条先红后绿；印出的合计一个不变。

<a id="rm9-608"></a>
### RM9.608 · 3D 与漫游的余项（#2448 评审） — `done`（#2490，余项 RM9.623） · P3 · 1–1.5 日 · opus · 依赖 RM9.584

- 老虎窗侧板与屋面之间有一处取整的缝，西立面多出一小段杂线：`packages/archlang-3d/test/fixtures/roofs/dormer-attic.arch`，`main` 上 144 个变体里有 3 个这样。
- 老虎窗的侧边正好在翼屋檐口线上时，墙的补片仍在。
- 没有 `room` 的走廊下面有水面时，漫游走不过去；`main` 上可以走。
- 包的 README 与 CHANGELOG 说低处院子的那一句，改成「预览把它铺在楼层地面，漫游照着走」。
- 两条测试没有守住要守的事：`walk-outdoors.test.ts` 的「at the floor and below」，`behind-boards.test.ts` 的切割额度。`test/headroom-ridge-byte-identity.test.ts` 那行的注释过时。
- `W_STAIR_NO_VOID` 只看楼梯到达的那层，爬升途中经过的楼层缺洞口不报（`src/lint/rules/stairs.ts`）。
- 尚无复现、要先写出例子：横向图的 3D 台面太短；夹角小于 0.3° 的两种读法；下方没有房间的翼屋不画屋脊线（会动写了 `headroom` 的图，先出方案）。

**验收。** 每条先复现；会动的网格与图先列出。

<a id="rm9-609"></a>
### RM9.609 · 示例 `hexagon-pavilion` 的两道缝 — `done`（#2477、#2482） · P3 · 0.25 日 · opus · 依赖 RM9.600

东西两面隔墙离圆墙 150 mm，图上看得见缝。改法、新旧图与会动的 28 行锁定值在 #2452 正文，协调者已同意另开 PR 更新。四条手写的检查要手算新值，不从输出抄。

示例之外还有三处余项（#2452 第二轮评审），另开一个 PR：

- 曲率半径小于半个墙厚的弧墙，端头半径线上的格子被当成墙：`thickness 600 { (3050,3050) arc (3200,3200) radius 150 cw }`，格子 (3050,3250)（`src/analyze/nav-grid.ts`）。
- `TOUCH_READS = 32`（`src/geometry/free-ends.ts`）没数全新加的三角形，按最坏情形重算。
- ADR 0027 那句没说保留墙的端头要是自由端：下层有连续外墙时，两边都保留端帽。改 ADR 的字要所有者同意，先写进代码注释。

**验收。** 示例那个 PR 只动这一个示例；没列出的锁定值动了就停下。余项各有一例手写期望值的测试。

**余下。** 圆墙与门洞处各切各的弧，归 [RM9.617](#rm9-617)。

<a id="rm9-610"></a>
### RM9.610 · 3D 事实行把房间和其他空间分开数（#2458） — `done`（#2460、#2492） · P3 · 0.5 日 · sonnet · 依赖 无

3D 图下那行字把每个 `room` 都叫房间：报告人的房子显示 25 间，其中 15 间是门厅、地窖、柴棚。口径已在 [#2458](https://github.com/ChanMeng666/archlang/issues/2458#issuecomment-8090672864) 上定好。

- 读 `describe()` 给的 `uses`。其他空间是 `circulation`、`hall`、`entry`、`storage`、`utility`、`garage`；有几种用途的，全在这几种里才算；没有用途的仍算房间。
- 括号里只列图里有的，顺序固定。有其他空间时，两个面积都写明是全部空间。
- 报告人的 PR [#2460](https://github.com/ChanMeng666/archlang/pull/2460) 只改 3D 回放的那一行（`packages/archlang-3d/src/replay/facts.ts` 与 `strip.ts`）。
- 余下由我们做：playground 自己那行（`playground/src/room-facts.ts`）也把它们都叫房间，用同一口径。

**验收。** 没有其他空间的方案逐字节不变；报告人的房子、多种用途、没有用途、只有其他空间、单层各一例，期望值手写。

**余下。** 只剩 playground 那一行（`playground/src/room-facts.ts` 的 `factsLine`），口径照 #2460。

<a id="rm9-611"></a>
### RM9.611 · 门的范围检查、同层重名与 GBNF 的余项（#2456） — `done`（#2478） · P3 · 1 日 · opus · 依赖 RM9.585

- `measures()` 也漏了别的门画出来的部分：`hinged` 的门扇、`pocket` 的墙内空腔、`garage` 的投影，都能画过模型范围而不报（已实测）；`bifold` 和 `double` 看代码相同，先复现。位置一律按移到墙上之后的点算，做法照 #2456 的 `barn`。
- 同一层两个房间同名时，`checkGraph` 不声不响取第一个。
- GBNF 拒绝合法的 `route` 与 `show route`（依据见 [净尺寸设计稿](design/clear-size-dimensions.md)）；`roof` 的歧义不动。

**验收。** 每种门各有一例刚好在界内、一例刚好在界外，期望值手写；合法方案不多报；GBNF 新规则对语料里的 `route` 行逐条通过。

<a id="rm9-612"></a>

### RM9.612 · 第三阶段第一波的余项（#2446、#2448、#2450、#2451、#2453、#2455、#2462） — `done`（#2541） · P3 · 1–2 日 · opus · 依赖无

每条先复现；复现不了就写明证据划掉。

- 有任何 `W_ROOM_OVERLAP` 时，中心线的 `totalAreaM2` 检查退回印出的总数，仍带取整误差（#2446）。
- `src/lint/rules/per-room.ts` 的 `netAreaM2` 按 0.01 m² 取整，刚好差一点的房间可能算合格（#2446，读代码所得）。
- `W_STAIR_NO_VOID` 只看楼梯到达的那层：中间层缺洞口不报，漫游却停在那里（#2448）。
- 老虎窗侧板在翼楼檐口线上留下一块墙；从下层起坡的屋面旁，穿过侧板的阁楼墙仍没处理（#2448）。
- 3D 剖面里，斜板与上方屋面之间的取整缝会画成一条多余的线（#2448，`packages/archlang-3d/src/section/`）。
- 演练场的漫游小地图只画房间，走到露台上就出了地图（#2448）。
- `idList`（`src/cli/serialize.ts`）里插件构件的 id 会跨层重复（#2450）。
- 刷新 `test/.durations.json`，七个分片相差 40 秒以内；改正 `scripts/check-quick.mjs:75-76` 的退出码说明（RM9.603 余下）。
- `tools/remodel/derive_status.py` 的 2° 限度在短墙上怎么取（#2455，现状见 `tools/remodel/README.md`）。
- 地面被切成两半时，`impact` 读成治好一处、坏了两处；两个文件里同名的两个组件仍可能混（#2453）。
- 没有 `paper` 的图按每毫米一像素出 PNG：23 m 见方就要约 8 GB 内存。先出一个默认尺寸的方案，不改现在能出的图（#2462）。
- `test/stair-under-roof-byte-identity.test.ts` 的私有表加上空行规则的注释与空行，`test/corpus-digests.test.ts` 的下限从 8 提到 9（RM9.601 余下）。

**不在内。** 翼楼屋面下没有房间时不画屋脊（RM9.305 第 5 项前半）：画了会动净高叠加图，要先有裁定。

**验收。** 每条各有会失败的例子；改了会动锁定值的，先列行数再定做不做。

**余下（#2479）。** 已做五条，见该 PR 正文；评审余项归 [RM9.619](#rm9-619)，CI 耗时表归 [RM9.618](#rm9-618)。

<a id="rm9-613"></a>

### RM9.613 · 开向围墙院子的门不算入口 — `done`（#2474） · P2 · 0.5–1 日 · opus · 依赖 RM9.590

协调者受托定（[#2462 的决定](https://github.com/ChanMeng666/archlang/pull/2462#issuecomment-8092925294)）：门外是本层墙体围死的露天，就不是入口。现在 `describe().access` 把它算进 `entrances`，`describe --facts egress` 却不算出口，同一次调用两个答案。

- `access` 用 `egressWalk` 用的同一批 `wallFaces` 洞来判断；某层因上限被拒时，保持现在的答案。
- 已量：564 份 `.arch` 里只有 `examples/courtyard-family.arch` 变，`entrances` 少 `d_l_court`、`d_h_court`，`mainEntrance` 不变。

**验收。** 先列出要动的 `describe()` 锁定行（旧值、新值、原因），再写 NEED-DECISION；逐条核对读入口数目的提醒（`W_NO_ENTRANCE`、`W_ROOM_UNREACHABLE` 等）与图注；画着街道或小路的方案（RM1.3e）结果不变。

<a id="rm9-614"></a>

### RM9.614 · 给子句加新词的清单，和 `digest:preview` 的首处差异 — `done`（#2471） · P2 · 0.5 日 · sonnet · 依赖无

第三阶段第一波的两条摩擦记录：#2457 加 `lift` 时，必须列出新词的几张表（签名样例、子句顺序律、词表测试、`llms.txt` 体积）是一次门禁发现一张，每次 7 到 10 分钟；#2453 的摘要对整份 `impact` 报告取哈希，句子改了和语料真变了看上去一样。

- 照 `.claude/commands/new-fixture-family.md` 写一份「给子句加新词」的清单，从 #2457 的改动里逐文件核出来，不凭记忆。
- `digest:preview` 对每个变了的行，印出旧、新输出第一处不同的那一行；取不到旧输出的写明原因。

**验收。** 用一个假的新词照清单走一遍，`check:quick` 最多红一次；首处差异有一条会失败的测试；不改任何锁定值。

<a id="rm9-414"></a>
### RM9.414 · 设计核对：下游 Blender 读取方要的导出事实（X，3drwny 与 zeffii） — `done` · P3 · 设计 1 日 · opus · 依赖无

两位在 Blender 里读 ArchLang 输出的下游作者，公开提出了希望中间表示带上的事实：3drwny 把自己的 [bt_arch 桥接](https://x.com/3drwny/status/2135017631933689856)接到 Blender Geometry Nodes 与 Lapin BIM，并在 [gist](https://gist.github.com/rwny/303cbc15e58d0dfd18f3f8715f1dbd28) 里列了五个接口；[zeffii 在 Sverchok 一侧](https://x.com/zeffii/status/2134961713719980400)问了墙、楼板、屋面的构造层，通用门窗规格，墙体交接与端头包边。[我们的公开回复](https://x.com/chanmeng666/status/2135318585694130395)说 Plan JSON 已有房间多边形、明写的墙、洞口和稳定的 `id=` 名称，墙体交接拓扑、多层构造和独立楼板还没有，并表示把这五个接口留作设计输入。按 [RM-D300](rulings.md#rm-d300)，只有真实读取方缺少可验证的事实时才开上游字段卡；这里是具名的下游读取方。台账编号见 [社交平台反馈水位线](feedback-social.json)。

**稿里逐项核对。** 对每个接口写出 1.74.1 的 Plan JSON 与 `describe()` 今天给什么、缺什么、下游能否自己推出：

| 接口 | 先核对 |
|---|---|
| 1 中心线墙图、交接类型（斜接、对接、T 形、端头）、洞口按墙上区间 | 明写墙的 `points`、`thickness`；`walls from rooms` 推出的墙不在 Plan JSON 的 `walls` 里：Plan JSON 只有语句本身（`walls_from_rooms` 的外墙、隔墙厚度与例外），`describe().derived_walls` 只有名字和相邻房间，都没有中心线，下游要从房间重推。交接拓扑今天没有；不为回答 `describe()` 的问题去做墙体交接（铁律） |
| 2 墙、楼板、屋面的多层构造 | 图里写了 `slab` 或 `clear` 时，`describe()` 的 `heights` 给出每层楼板厚与净高；Plan JSON 是单层投影，两样都没有。多层构造没有。[RM9.412](#rm9-412) 的 C10 也记着楼面构造层次未做，两处结论要一致 |
| 3 通用门窗规格：框深、扇数、开启方向、毛洞偏移 | 洞口已有 `hinge`、`swing`、`door_kind`、`window_kind`、`slide`、`sill`、`head`；扇数核对能否由 `door_kind`、`window_kind` 推出；框深、毛洞偏移没有 |
| 4 空间房间与实体楼板分开 | 房间有 `floor_polygon`；独立的楼板对象没有 |
| 5 稳定元素 id，可选公制 Z 轴向上 | 作者写的 `id=` 保留，自动 id 会重排（已公开答复）；坐标系与轴向写成读取说明即可，不改输出 |

**验收。** 每个接口一行结论：已有（指出字段）、下游可推出（写出推法）、缺失（写明缺的事实与一个最小例子）、不在范围内（写明裁定）。同一讨论里的柱、梁、板、材料明细表按 [RM-D245](rulings.md#rm-d245) 与 RM-D300 留在下游；冷桥没有对应裁定，稿里写明。都只记一行。只出核对稿：不新增语法、不承诺 IFC（[RM9.350](#rm9-350) 按触发）、不改 Plan JSON。要不要加字段、加在哪里，稿成后交所有者定。

**核对稿：** [design/blender-reader-facts.md](design/blender-reader-facts.md)。§4 的四问由协调者按稿中建议定（2026-12-25，[RM-D437](rulings.md#rm-d437)）：写读取说明（[RM9.540](#rm9-540)）；3drwny 的桥接记为 RM7.2 的具名读者，不提前；多层构造、扇数、框深、独立楼板都不开卡，等有人拿出因此画错的图。

#### 外联反馈复核（2026-12-29）

逐条结论见[反馈台账](feedback.md#social-review-1229)。下列场景用于验收，原图缺失时只用自拟对照。

<a id="rm9-718"></a>

### RM9.718 · 客厅有推拉门，为什么仍报无窗 — `done`（#2661） · 未估 · 依赖无

**来源与现状。** `x:2135722100853748153`，公开回复 `x:2137386454074482823`。只有归档摘要，没有用户源码、门型或连接关系，无法复现原图。[RM9.528](#rm9-528)、[RM9.569](#rm9-569) 的修正已随 #2428 进入 v1.79.0。`src/analyze/daylight.ts` 已认通向室外、露台或阳台的 `glazed_sliding`。`src/error-catalog/rooms.ts` 中 `W_HABITABLE_NO_WINDOW` 的原因已写到玻璃门和屋顶窗，改法和 `src/lint/rules/room-contents.ts` 的第二条提示却仍把 roof light 笼统列为画不出来。

**范围。** 先从用户看到的 `archlang lint --json` 提示走到 `archlang explain W_HABITABLE_NO_WINDOW`、诊断手册和 `docs/language-reference.md`。让读者能对照源码和 `describe` 的 `doors[].kind`、`between` 核实门型与另一侧，区分实心推拉门和实际有玻璃的门。指出有坡面的屋顶可用 `roof_window`，核对落在哪一片坡面、窗心下是哪层哪间房。改正陈旧帮助，手册从源生成。不得自动换门型、放宽判定、改采光计分或按标签猜玻璃。厚墙归属和外墙提示归 [RM9.691](#rm9-691)。

**验收与反例。** 对照 `test/lint-light-and-way-in.test.ts` 和 `test/one-reading-of-daylight.test.ts`，用同一间无其他采光的客厅逐项替换，按诊断码断言，并查提示与解释能否指导下一步。

- 普通外门、`sliding` 外门仍报。`glazed_sliding` 通室外、露台、阳台分别不报，改通内厅或封闭冬园仍报。普通外窗作不报警对照。
- 唯一光源换成客厅上方有效的坡屋顶窗，不报。移到隔壁、标 `status demolish` 或窗下隔着阁楼房间，客厅仍报。无有效坡面不能靠写一个窗名消警。测试通过也不能认定原图门型。

<a id="rm9-719"></a>

### RM9.719 · 从安装页找到本机、自托管与托管 MCP 的实现 — `done`（#2639） · 未估 · 依赖无

**来源与现状。** Product Hunt `forum:syn:2026-12-23-producthunt-rana-zain:02` 问自托管，`github:AlexMili/Awesome-MCP#issuecomment-7992233717` 问 MCP 源码。`docs-site/install.md` 先教本机 CLI，`docs-site/mcp.md` 分列 stdio 和托管 HTTP。读者仍要自己从安装方式猜对应目录。

**范围与验收。** 从安装页一次点击内能回答下列问题，并从 MCP 页反查源码。逐个核对构建后的链接、仓库中的入口与隐私说明。

- 在自己电脑上编译选什么，客户端拉起的 stdio 服务在哪里？指到 `packages/mcp/src/server.ts`，说明首次取包可能联网。
- 想自己运行演练场或服务，要看哪份源码、自己准备哪些运行条件？分开标出 `playground/`、`packages/mcp-worker/` 和本机包，不把装 CLI 写成已部署站点。
- 连接官方托管端时谁收到图纸？对照 `packages/mcp-worker/src/worker.ts` 与 `https://mcp.archlang.uk/mcp`。区分浏览器本地编译、完整链接的片段和主动生成短链时的服务端存储。

**反例与边界。** 不能把本机 stdio 指到托管端，把自托管页面等同于所有分享服务也在本机，或承诺完全离线。不加部署、端点或新包。`:01` 的价格疑问已有首页 `CompileSeam.vue` 的免费、MIT 和演练场免账号说明。后续目录换链属收录工作，不改外部仓库。

<a id="rm9-720"></a>

### RM9.720 · 第一次用演练场就能找到纯 PNG 下载 — `done`（#2687） · 未估 · 依赖无

**来源与现状。** `x:2120806127726149762` 后来找到了 PNG，首次寻找仍有障碍。`playground/index.html` 把下载放在 Share 的导出组，附近有复制、可带署名的分享图片和复制短链。同一消息的内墙问题另见[反馈台账](feedback.md#social-review-1229)。

**范围。** 沿用 PG-D5 的单一 Share 菜单。先在未展开菜单、无操作历史的桌面和手机上记录可见文字、可访问名称、焦点顺序和所需操作。指出哪里会误选，再决定是否调整入口提示、分组或措辞。若现状已满足验收，记录证据即可。不开第二个菜单，不加常驻按钮、上传或埋点。

**验收与反例。** 首次打开可出图的示例，从收起状态分别用鼠标、窄屏触摸、只用键盘和读屏定位下载。入口能预告导出，读屏可区分下载与复制，焦点可进出。窄屏不挤走编辑、选图等控件，无横向溢出，下载项可达。实际得到当前楼层的纯 PNG，无署名，不上传图纸，不创建短链。误进带可选署名的图片预览、只复制到剪贴板或生成分享链接都算失败。浏览器回归只能证明路径和结果，真人能否首次找到须另有观察证据。

<a id="rm9-721"></a>

### RM9.721 · 需求里的地方说法会改变露台楼层或外廊覆盖吗 — `todo` · 未估 · 依赖 `skills/` 解冻后才可改技能文件

**来源与现状。** `x:2129976449570320617` 反映代理误读屋顶露台与半覆盖外廊。`x:2129983443320901957` 仅佐证澄清后改善，属同一例。`skills/archlang-brief-to-plan/SKILL.md` 已要求列出明示条件和假设，需核对地方用词会改变画法的情形。

**范围。** 只在 brief 与技能说明层做离线回归。为每份自拟简报列出原要求、歧义引起的具体差别、允许的提问或假设、澄清后应保留的楼层和覆盖范围。已有明确条件优先。仅当不同读法会改变结果时，落图前标明采用的假设或问一个能区分两者的问题。不能提问时把假设带入交接。

**验收与反例。** 同一称呼分别给足上下文和删去关键条件。明确在顶层屋面且露天，或外廊只有靠屋一半有顶时，照画，不追加确认。只差楼层时可问“露台在首层院边还是在屋顶？”，只差覆盖时可问“廊顶覆盖靠墙一半还是全宽？”。得到澄清后重核，只改受影响的部分，不能悄悄将外廊封成室内、把露台移到地面或再次追问已知条件。换地区或同义词不应覆盖明示要求。不向编译器写入地方别名，不推断地方规范，不跑付费评测。

<a id="rm9-722"></a>

### RM9.722 · 斜列停车位与车道还缺哪些证据 — `parked`（仅一例，不排期） · 未估 · 依赖第二个独立需求与可复核样图

**来源与现状。** `linkedin:syn:2026-11-11-linkedin-dominic-seah:01` 只有一例。另一子项是 Jev 集成询问，不立实现卡。[backlog 5.6](../../backlog.md) 讨论家具足迹旋转。#1383 的停车图可核对 [RM9.80](#rm9-80) 的室外面积表和 [RM9.80b](#rm9-80b) 的分区着色，`test/site-parking-fixture.test.ts` 固定的是分区小计、总面积和沟长。都不能据此推出车位朝向、数量或车道。

**复查与验收。** 同时有第二个独立需求和可复核的样图才复议。记录车位相对车道的角度、宽深、排列与预期数量，标明通道边界、宽度和行驶方向。对照现有画法逐项指出能画什么、能读出什么、哪里无法核对，分清只需转动符号、按位计数和检查车道的需求，再决定有无独立开发项。

**反例与边界。** 同一人追问、仅换颜色、只需旋转家具或只有面积汇总均不能触发。两排面积相同而方向相反，或留出通道后少一个车位，应能从样图区分。未触发只留证据，不新增语法，不做排布求解器或转弯校核，不作合规承诺。

## 3D 包独立维护的工程准备

[三层生态架构](design/extension-scope.md#ecosystem-layers) · [取卡顺序](v3.md#3d-package-work) · [RM-D381](rulings.md#rm-d381)。以下各卡服务 N4（同图的 3D 预览和衍生图纸）与 N5（下游交付）。目标是让使用者和维护者都能离开主仓库工作，同时保留主仓库的联调与回归检查。每一步都能单独合入、单独撤回。不得放宽现有门禁、上调预算、重取金标或改变标准图语义。

<a id="rm9-386"></a>
### RM9.386 · 核对五个官方扩展与主仓库互用的文件并防止新增越界 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 1 日 · opus · 依赖无

从 `test/workspace-seams.allow.ts`、`test/workspace-seams.test.ts` 和 `test/core-no-3d.test.ts` 出发。分开列宿主读包源码、包借用主仓库文件或工具、仅联调需要的测试与发布步骤。逐项标明调用者、公开替代入口、对应卡和删除条件。检查现有扫描未覆盖的测试、脚本、类型声明与构建产物。已有说明把 `writeGlb` 写成仅由 Node 入口提供，核对 `packages/archlang-3d/package.json` 与 `packages/archlang-3d/src/glb.ts` 后从允许清单源头修正，重新生成 `docs/agents/workspace-seams.md`。

**验收。** 用临时反例证明新加的相对深导入、指向包源码的别名或测试对仓外文件的隐式依赖会被查出，合法公开导入仍通过。守住核心不能加载 3D 或 Three.js 的反向检查。逐项迁移后删除过期例外，不把整个目录加入白名单。只补现有检查的盲区，不另建一份手抄清单。

**共用清单。** 同时覆盖 MCP 与 Worker、VS Code、Web Component、Markdown 的跨目录读取、生成资源、宿主构建、测试工具和发布关系。按[五包分工](design/extension-scope.md#extension-isolation)指向 RM9.393–399。保留公开 API、必要的联调与锁步约定。这里只补清单和防新增检查，各包迁移另做。

<a id="rm9-387"></a>
### RM9.387 · Playground 经公开入口导出 GLB — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 1 日 · opus · 依赖 RM9.386

将 `playground/src/glb-export.ts` 对 `packages/archlang-3d/src/glb/write.js` 的直接读取改为 `@chanmeng666/archlang-3d/glb`。先确认所用安装物带该入口，验证 Vite、TypeScript 与测试解析到同一实现，排除根别名截获子路径。移除对应例外并再生索引。无需另加核心导出。

**验收。** 在相同包、输入和生成器标记下，复用 `playground/test/glb-export.test.ts` 比较网页、公开库与 CLI 的 GLB 字节，覆盖多层和坡屋面。浏览器路径没有 Node 内建模块，首次打开二维图不加载 3D。缺入口要在构建或兼容检查中明确失败，不回退到私有路径。保留原有下载和错误行为。

<a id="rm9-388"></a>
### RM9.388 · Playground 和文档站只读 3D 包的公开成品 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 2 日 · opus · 依赖 RM9.387

先保证全新检出时能按顺序取得核心和 3D 成品，避免读到上次构建或别的工作区。逐一收回 `playground/vite.config.js`、`playground/tsconfig.json`、`vitest.config.ts` 的 3D 源码别名和内部声明文件引用。让 `docs-site/three-d.mjs` 从同一包的公开 `./browser` 常量或据此生成的资料取得预览标记与限制说明。保留宿主自己拥有的分享参数。将宿主侧联调测试也改为经公开入口取值，包内白盒测试仍可读本包源码。同步收紧对应检查。

**验收。** 在看不到 3D 源码的宿主环境，用实际压缩包完成类型检查、浏览器构建和文档生成。核对直达预览、切层、导出、说明文字、分享和返回二维图。核查最终模块来源，无第二份核心或 Three.js，二维启动包不增载 3D。与改前同图同设备比较首次加载和交互，守 [RM-D377](rulings.md#rm-d377)。不得复制常量、改读内部 `dist` 文件或依赖预先手工构建。

<a id="rm9-389"></a>
### RM9.389 · 让 3D 包能在主仓库之外构建和自测 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 2 日 · opus · 依赖 RM9.386

只带该包、声明的依赖和有来源的测试输入，在无父级工作区的新目录构建。清理 `packages/archlang-3d/scripts/e2e.ts` 中对根目录 Vitest 的定位、对根测试助手和示例相对路径的依赖。包自测用最小可再现样例，记录授权、来源与校验值。整库示例、宿主页面、共享材质和两端文件读取限制的一致性仍由主仓库做集成验证。给每一项旧断言标明新的执行位置。

**验收。** 屏蔽父目录依赖与全局工具后，仅按包内说明安装即可生成成品、打包并运行单测和两组重测试。故意缺少夹具或依赖时明确报缺，不能跳过即通过。网格、GLB、回放关键帧和许可证检查沿用现有依据。保留主仓库 `check:3d`、全量示例和 `World` 同步检查，不复制核心实现，不把测试资源塞进运行时包。

<a id="rm9-390"></a>
### RM9.390 · 用真实安装物交叉验证核心、3D 与宿主 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 1.5 日 · opus · 依赖 RM9.388、RM9.389

复用 `packages/archlang-3d/scripts/prove-pack.ts` 和 `packages/archlang-3d/e2e/pack.e2e.ts`。让同一套验证既能由包维护者单独复跑，也能由主仓库 CI 调用。在隔离目录比较已发布组合、候选 3D 配其声明支持的最低与当前已发布核心、候选核心配已发布 3D、两个候选包一起使用。核实实际解析路径、版本、包摘要、Node 版本和 CI 已执行步骤。区分候选包与 npm 成品，不能用同仓联调替代任一安装验证。 验证结果可映射到 [RM9.393](#rm9-393) 的共用记录，由 RM9.398 汇总。共用记录尚未就绪时保留原始输出，本卡不等其他扩展。

**验收。** 验证根入口、`./browser`、`./glb`、`./node`、类型、CLI 和无可选浏览器依赖时的离线回放。用同一组输入复查预览、GLB、剖面及屋顶图，比较语义和已有固定基准。故意装入不支持的核心、删去导出或误用工作区链接，能指出具体组合与失败原因。失败要可单独复跑并阻止该组合放行，不得静默提高兼容下限、修改发布工作流或要求用户试装未发布版本。

<a id="rm9-391"></a>
### RM9.391 · 离线演练 3D 独立维护、交付和回退 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P3 · 1 日 · opus · 依赖 RM9.390

用隔离目录和已核验的包模拟独立检出。让第二位维护者按说明完成一次只改 3D 的修复、构建、验证、宿主升级和回退。另试核心先升级、3D 延后升级。与当前核心标签触发的发布流程对照，列清各方 CI、变更记录、可信发布、包名与权限、来源链接、历史与问题迁移、失败恢复的责任。 为 [RM9.399](#rm9-399) 保留可复用的演练步骤与恢复证据，3D 特有的检查单列。

**验收。** 仅换安装物即可还原上一个可用组合。记录等待发布、重复测试、跨仓修改和维护成本，给出继续同仓也能解决的反例。若演练仍需读取未声明的主仓文件，返回对应前卡。保留现有发布机制，不建远端仓库、不推标签、不配置发布凭据、不实际发布或部署。

<a id="rm9-392"></a>
### RM9.392 · 复议现有 3D 包是否需要独立仓库 — `parked` · P3 · 未估 · opus · 依赖 RM9.391 与可核实的独立维护需求

触发信号为独立发版需求反复受核心节奏阻塞、形成专门维护团队，或测得共享构建及测试显著拖慢主线。用工单、发布等待或同条件 CI 记录证明至少一项。先排除改进同仓构建或分配维护权限即可解决的情况。缺少收益证据时继续同仓。

**验收。** 在公开成品可替换、独立自测与回退均通过后，比较继续同仓和独立仓库的收益、兼容风险、维护责任与迁移成本。提交建议及反证给所有者。此卡只作决策依据，实际拆仓须另获明确批准并另开迁移卡。与 [RM9.365](#rm9-365) 的新展示消费者无依赖。

## 四个官方基础扩展的工程解耦（[RM-D382](rulings.md#rm-d382)）

<a id="rm9-393"></a>
### RM9.393 · 五个扩展共用隔离安装与来源核验 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 1 日 · opus · 依赖 RM9.386

从 3D 已有的打包验证提取最小输入与结果格式，供维护者在仓外复现。记录产物种类、版本、摘要、构建输入、解析到的实际文件、宿主与可选依赖。包内自测和主仓库联调分开，标出原有断言去向。在没有父目录依赖、全局命令、缓存和工作区链接的目录试跑一个正常组合和一个故障组合。

**验收。** 同版本错误来源、漏带声明或资源、意外回读根源码均能定位。正常的公开依赖和有校验的资源允许通过。复用已有包验证与清单，禁止为此引入核心运行时依赖或要求所有扩展都发布 npm 包。

<a id="rm9-394"></a>
### RM9.394 · MCP 与 Worker 共用工具定义，分别验证两种传输 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 2 日 · opus · 依赖 RM9.393

收回 `packages/mcp-worker/src/server.ts` 对 MCP 私有源码的读取，以及 `packages/mcp/scripts/gen-capabilities.ts` 反向读取 Worker 与核心私有定义的路径。工具注册、诊断能力和可复制的 schema、语法、规范资源各有唯一来源，记录资源版本与摘要。分别用装好的 stdio 包和本地 Worker 验证。保留各自限额、缓存失效及部署配置。

**验收。** 两边按公开契约列出工具、读取资源、处理同一成功和失败输入，逐项核对有意差异。故意混入旧资源、缺一个工具、改错渲染版本或在 Worker 引入 Node 专用依赖都要失败。不得复制两套注册表、降低限额检查、改锁步发版或实际部署。

<a id="rm9-395"></a>
### RM9.395 · VS Code 从可核验输入构建可离线安装的 VSIX — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 2 日 · opus · 依赖 RM9.393

核对 `editors/vscode/resolve-core.mjs`、`copy-assets.mjs`、`esbuild.mjs`。保留同仓按检出版本构建的保证，为独立构建声明可核验的核心、语法、语言配置和许可证来源。检查最终 VSIX 内容、语言服务启动与宿主实际加载路径。

**验收。** 空白用户目录离线安装后，语法高亮、诊断位置、编辑后刷新与预览符合既有测试。错用同版本另一检出、缺资产、重复打入核心、偷偷向父目录解析都应拒绝。不得放松原锁步或来源断言，不发到扩展市场。

<a id="rm9-396"></a>
### RM9.396 · Web Component 三种交付形式与文档宿主分开构建 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 1.5 日 · opus · 依赖 RM9.393

在 `packages/web-component/scripts/build.ts` 区分模块按需引入的 peer、CDN 固定版本与独立脚本内联的核心。用可核验的成品替代依赖根源码时间戳和目录布局的检查。文档站从成品接入，保留同仓集成覆盖。

**验收。** 同一输入在三种形式下给出一致的图和诊断。核对实际加载次数、样式隔离与缺失 peer 的既定行为。用本地替身验证 CDN 请求版本，独立脚本断网仍可用。混入旧内联核心、错误版本或重复核心会被发现。禁止以联网兜底或让文档首屏增载。

<a id="rm9-397"></a>
### RM9.397 · Markdown 插件脱离文档站验证两种宿主 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 1 日 · opus · 依赖 RM9.393

npm 发布由 [RM9.416](#rm9-416) 做（RM-D389），本卡不再保留私有标记，只验证能否脱离文档站维护。用本地成品分别接入 markdown-it 和 remark，验证只装所需的可选 peer、按约定注入 `compile` 以及文档站消费同一成品。核实是否需要独立仓库，列出留在同仓的成本。

**验收。** 正常围栏、无关围栏、坏输入、转义和缺失宿主的结果逐一复核。移走仓库根和另一套宿主仍能工作，隐藏的全局依赖会失败。不得复制编译器、强制同时安装两个宿主或把内部构建当成已公开发行。

<a id="rm9-398"></a>
### RM9.398 · 汇总五个扩展的兼容范围与失败归因 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 1.5 日 · opus · 依赖 RM9.390、RM9.394、RM9.395、RM9.396、RM9.397

以 RM9.390 的证据为 3D 行，合并各包已有结果。按实际交付形式核对已发布组合、候选核心配旧扩展、候选扩展配支持的最低及当前核心、双候选。锁步组合验证精确版本，私有或未发行组合写明不适用原因并用已知本地成品作回归对照。

**验收。** 每行可单独重跑，区分不支持、未测、解析错误与行为回归。用不支持的版本和破损资源验证失败定位。不得把跳过计为通过、扩大兼容承诺或因汇总未齐阻塞单包修复。

<a id="rm9-399"></a>
### RM9.399 · 逐项演练四个扩展的独立维护与回退 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P3 · 2 日 · opus · 依赖 RM9.391、RM9.398

复用 3D 演练步骤。由第二位维护者分别在隔离目录模拟只修扩展、只升核心、恢复上个可用组合。记录需要联动修改的文件、等待、权限与维护成本。单列 Worker 部署责任、VSIX 分发、CDN 缓存和 Markdown 留在同仓的方案。

**验收。** 四份记录均含失败注入、可回退产物和恢复后复查。缺来源则返回对应前卡，不靠复制主仓目录通过。不联网发布、迁移凭据、修改工作流或解除锁步。

<a id="rm9-400"></a>
### RM9.400 · 按实际需求逐项复议四个扩展的仓库归属 — `parked` · P3 · 未估 · opus · 依赖 RM9.399 与单项维护证据

某一扩展有反复可复现的发版阻塞、独立维护者或实测构建负担时，只复议该项。列出同仓优化能否解决、跨仓变更和安全维护成本、负责人及回退依据。Markdown 先核实是否需要对外分发，MCP 和 Worker 不预设必须分仓。

**验收。** 每项给出保留或迁移建议、反证和复查条件。无收益证据维持现状。不以 3D 的决定代替其他项，不实际建仓、迁移或发布。

## 独立开放的行业 Benchmark

[RM-D383](rulings.md#rm-d383) · [排期](v3.md#open-benchmark) · [立项和首轮设计](design/open-benchmark.md)。服务 N2（局部修改）、N5（可交接）和 N8（代理理解委托并操作工具）的独立验证。ArchLang 记录项目进度和接入条件，标准、样例与判定器在独立项目维护。下列依赖约束验收，允许用同一批微型样例提前试错。全程不运行付费评测、不重启既有模型实验、不占用外部额度。

<a id="rm9-401"></a>
### RM9.401 · 核对现有评测覆盖和跨工具缺口 — `done`（#2193） · P0 · 1 日 · opus · 依赖无

分清空间问答、约束生成、存量模型修改、专业工作流和交付后独立复核。按来源核验可下载性、任务输入、评判者、运行依赖、许可、利益冲突和复现成本。再用至少两种不同工具链的公开读写约定检验共同任务是否可表达。

**验收。** 每项给出可复用部分、不可比原因和出处，未知权利标为待核。若既有项目已可承载同一任务与独立验收，优先给出贡献或复用路径。不得以未查到断言首创，不搬运语料或产品文件。

**结论（协调会话接受）。** 继续做，范围收窄到跨格式的交接约定与读回判定；IFC 之内沿用 IfcGym 的分工并署名，不另建 IFC 语料或只判 IFC 的评判器。全文与逐项出处见[设计稿](design/open-benchmark.md)。小数的容差等有真实导出文件再定。

<a id="rm9-402"></a>
### RM9.402 · 制定工具无关的任务、提交与报告草案 — `done`（plan-handoff-bench #4） · P0 · 1.5 日 · opus · 依赖 RM9.401

为同一委托写明已知信息、可改范围、保留对象、单位与容差、产物、判定理由和缺证处理。按人工、确定性程序、代理分轨，登记版本、环境、预算、重试与人工接手。区分能力与性能，逐题报分母、未支持、失败和未测。制定规则变更、复核与异议流程。

**验收。** 两名实现者仅看说明就能分别给出等价结果与反例。用两种单位、跨层重名、多种可行解、漏报和伪造成功检验歧义。不得要求 `.arch`、指定厂商命令、以参评者自报作判据或预设综合权重。

<a id="rm9-403"></a>
### RM9.403 · 离线跑通任务到独立判定的最小闭环 — `done`（plan-handoff-bench #5） · P0 · 1.5 日 · opus · 依赖 RM9.402

从[首版固定提交与复跑说明](design/open-benchmark.md)开始。自造局部改门、净空放置和分层清点样例。独立项目只读冻结任务与声明式提交，输出每题证据与失败原因。将标准中的正例、等价解、最小反例和缺件写成回归测试。记录命令和预期结果。

**验收。** 第二个干净环境无需 ArchLang、密钥、联网或安装第三方库即能重跑。错层、漏改、误动、侵入 1 mm、错单位和少交题分别被发现。缺件不能缩小分母，换序不能改变判断。不运行参评代码，不把样例通过率写成产品成绩。

**余下。** 两个判定器读法相同的四点，在协议下次改动时写进该仓库的 `SPEC.md`（其 #5 的说明）。

<a id="rm9-404"></a>
### RM9.404 · 用另一种实现核查判定器与误判 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 2 日 · opus · 依赖 RM9.403

从题意独立推导预期，另写不共享判定逻辑的读取和校验路径。由独立复核者盲查成对反例，比较相同物理结果的不同表达，分开判定器、适配器与工具错误。

**验收。** 按题留下误收、误拒、分歧复现与处理记录。换序、换单位应等价，丢对象或改变一项约束必须报出。未解决的歧义题隔离并记录原因，规则变更升版后全部重放。禁止直接复用 ArchLang 的几何或诊断作真值。

**停工时的草稿（2026-12-23）。** 在分支 `claude/rm9404-patch`（`a1d888a`），未开 PR。核对脚本跑了 240 个单项方案与 9,197 个组合，没有误收或误拒；8 条测试里有 1 条没过：去掉“名称没读到的记录只能替代相符的对象”后检查不变红，还缺一个反例。没做：误判记录文件、三类错误的区分、CI、盲审。分支里的 `PR.md` 列了三个要定的问题。**不要删这个分支。**

<a id="rm9-405"></a>
### RM9.405 · 准备首批 20–30 道有出处的跨工具任务 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P1 · 3 日 · opus · 依赖 RM9.403

按调研结果分层覆盖创建、修改、检查、交换、交接。每题附原始委托、可再分发依据、难度、适用轨、允许变化、独立读回方法、正确样本与最小错误样本。覆盖可行多解、证据不足和不应改动的情形。

**验收。** 提交任务清单与去重记录。仅换尺寸的变体不充当新任务，公开题始终标为公开。未清权、缺读回依据或含个人资料的题不入选。不得将既有 eval、用户案例或专有图纸转作隐藏测试。

**停工时的草稿（2026-12-23）。** 在分支 `claude/rm9405-patch`（`ddbfc53`），未开 PR：27 题（创建 5、修改 7、检查 5、交换 5、交接 5）。没做：去重对照、检查脚本、正确与最小错误结果的复核、出处（格式说法一律按未核实看待）、许可范围。重开前先在云端环境放行 ezdxf、IFC 4.3 与 IDS 的官方文档站。**不要删这个分支。**

<a id="rm9-406"></a>
### RM9.406 · 两条不同工具链做同条件离线试交付 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 2 日 · opus · 依赖 RM9.404、RM9.405

一条可为 ArchLang 外置适配器，另一条须能独立生成和读回真实产物，无需 ArchLang。冻结版本、任务、资源上限与失败处理，保留原件摘要、转换损失、独立复核记录及每次尝试。只使用有权本地免费运行的实现。

**验收。** 两条路径完成同题同轨复现，对照适配前后结果，区分启动、转换、执行、复核耗时与峰值内存。不可比或不可测的格子留空并说明。若只有手写提交，不算工具链接入。不得调用付费服务、拼接不同轨成绩或公开排名。

<a id="rm9-407"></a>
### RM9.407 · 准备独立开放协作与版本治理 — `parked`（[RM-D389](rulings.md#rm-d389)：2027-03-11 复核后再排） · P2 · 1 日 · opus · 依赖 RM9.406

列明代码、标准文本和题库各自授权，公开发起方关系，给出第三方提题、适配、回避、申诉、撤题、更正与历史重放流程。检查干净环境能否只凭候选资料完成一次外部贡献。

**验收。** 模拟一条对发起方不利的有效反例和一次评分争议，记录独立裁决与各工具同版重跑办法。准备可审阅的开放材料和未决事项。独立仓库的公开已获授权。不得自行选择最终许可、上传参评成绩或宣称行业认可。

<a id="rm9-408"></a>
### RM9.408 · 复议是否公开跨工具比较 — `parked` · P3 · 未估 · opus · 依赖 RM9.407、独立复核与所有者批准

仅当有外部维护者可复现、利益冲突已回避、版本与覆盖可比并取得公开比较许可时复议。抽查含失败在内的原始结果和可复跑证据，按任务与轨道审查不确定性及措辞。

**验收。** 缺证维持暂停。只提交审查意见，不发布榜单。付费评测不列入本卡，若将来需要须另定范围、费用上限与授权。

<a id="rm9-409"></a>
### RM9.409 · 局部详图齐全时，整套交付仍能查出漏件 — `parked`（RM9.405 选题时先查重） · 未估 · 依赖 RM9.403

[FRAMECAD 的详图检查演示](https://www.youtube.com/watch?v=7I_rZHmjJxE&t=50s)区分选中对象和全局。只借用这个问题。为 RM9.405 自拟一题，独立读回每张详图对应的对象，不能用页数或提交者自报的清单代替。与 RM9.373 的跳转检查、RM9.381 的楼层比较分别判定。

**验收。** 委托要求 A、B 各一份详图，C 仅出现在总览。交 A、B 或 B、A 均通过。把 B 换成另一份 A，局部只查 A 是否有详图时要说清 B 未查。整套检查须同时指出 A 重复、B 缺失，不因总数相同而通过，不报 C 缺失。没有约定必交范围时，不能断言整套齐全。

**停止条件。** 现有题已区分上述情况就并入并去重。若接收端无法独立识别对象，记录缺证，暂不入选。不复用厂商图纸，不新增语言、导出格式或结构校核，不改排期。

<a id="rm9-615"></a>

### RM9.615 · 阁楼外圈缺口配对到真的那一段 — `done`（#2487，余项 RM9.624） · P2 · 1 日 · opus · 依赖 RM9.594

从 RM9.594 拆出。L 形阁楼里 `W_EXTERIOR_RING_OPEN` 把两段本来填满墙的地方配成一对（复现的方案里报 2048 mm，真的缺口是 900 mm）。修法已写好，在 `wip/claude/rm9594-check-reading-items-78cxby` 的 `3d18ce783`；没有随 #2465 合，因为 `test/tables/ring-by-roof-plans.ts` 有 9 个 `open`、28 个 `bare` 计数要变，其中两行仍各配错一对（9807 mm 的对角线、压在一道墙上的 3896 mm）。逐行的旧值新值在 #2465 的 NEED-DECISION 里。

- 先修掉两行配错的，再谈锁定值：每个新增的警告都要对得上一个真的缺口，一个缺口一条。
- 没画完的阁楼不许因此多出一串警告：同一个缺口的几段写成一条。

**验收。** 复现的方案报 900 mm 那一段；表中每一行的新计数都写明是哪个缺口；屋顶完整的行仍是 0；锁定值先列后改。

<a id="rm9-616"></a>

### RM9.616 · 向左、向上排的小数尺寸房间对得上边 — `done`（#2495） · P2 · 1–2 日 · opus · 依赖 RM9.595

`strip left`、`strip up`、`left-of`、`above` 用小数尺寸时会报 `E_ROOMS_NOT_TILING`：双精度里 `x - w + w` 不总等于 `x`。[#2475](https://github.com/ChanMeng666/archlang/pull/2475) 试过把相差 1e-6 mm 的边当成一条，已撤下：ADR 0037 与 ADR 0028 要求精确判断、不设容差。那份代码和测试在 `wip/claude/rm9595-edge-key`，测试可以沿用。

- 先量，再写代码：让房间定位用的坐标落在一套二进制细格上（例如 2^-20 mm），范围内的加减就都精确，相等仍是相等。量语料里会动多少行锁定值、`describe()` 与 Plan JSON 印出的数字变不变。
- 所有比较边的地方得到同一个答案：拼合、共用边、`clear` 房间、`against`、`segment containing`、Plan JSON 转回、旋转与镜像的 `place`。
- 若会动锁定值，或仍需改 ADR，就停在测量结果上，交所有者。

**验收。** 四个方向结果一致；`main` 上能编译的方案没有一份被拒；没有容差。

**做法（与上面第一条不同）。** 坐标不换格子：编译不过、又有这种边的方案，才用精确十进制（到百万分之一毫米）再读一遍；原来能编译的方案一个字节不变，没有容差，ADR 没改。

<a id="rm9-617"></a>

### RM9.617 · 3D 的余项（#2475、#2477） — `done`（#2512） · P3 · 1 日 · opus · 依赖 RM9.609

- 下次发版的 PR 里，3D 包的最低核心版本提一次：`MIN_CORE`、README 与 `e2e/fixtures/core-floor-exports.json` 一起改（协调者已定，2026-12-26）。
- 负坐标的半微米取整方向与正坐标不同：`packages/archlang-3d/src/mesh/stack.ts` 的 `toCentre`，100.001 mm 厚的墙与它的镜像差 1 µm。
- 拆除的墙接到保留的圆墙上，以及门洞处另有墙接进来时，两边仍各切各的弧（`src/scene3d/build.ts:516`、`:588`）。
- 台阶形洞口的十字线怎么画，先出两种画法再定（`src/elements/void.ts`）。

**验收。** 每条先复现；会动的网格与图先列出。

**已定（协调者，2026-12-26）。** 台阶形洞口的十字线照旧：每一块都有标记；另一种画法会有几块没有标记。真有难读的图再重开。余项归 [RM9.631](#rm9-631)。

<a id="rm9-618"></a>

### RM9.618 · CI 分组用自己的一张耗时表 — `done`（#2496） · P2 · 0.5 日 · sonnet · 依赖无

Node 22 的七组相差 85 秒，因为 `test/.durations.json` 缺 233 个文件、旧行偏低。直接刷新不行：`check:quick` 也按这张表挑测试，补上真实耗时会挤掉一部分（[#2485](https://github.com/ChanMeng666/archlang/pull/2485) 因此关闭）。

- `test/sequencer.ts` 改读另一张完整刷新的表；`check:quick` 照旧读现在这张，内容不动。
- 用现成的 `scripts/gen-test-durations.mjs` 生成，三次绿色运行取中位数；`check:quick` 那张表的刷新会超出预算，归所有者定。

**验收。** `check:quick` 对同样的改动挑出同样的测试；新表推算的各组差在 40 秒内，再用合并后的三次 CI 实测核对。

**余下。** 合并后三次 CI 的实测由协调者读。四处旧注释：`test/.durations.README.md` 漏写 `scripts/early-tests.mjs` 也读旧表；`test/net-area-oracle-corpus.test.ts:10` 与 `ci.yml:468` 仍说旧表管分组；旧命令仍会改到 `check:quick` 的表，只有 README 提醒。

**三次实测（2026-12-26）。** Node 22 七组相差 201、244、236 秒，改之前 283、239、254 秒。推算的条件达到了，实测没有。#2506 上每组分到 1,572–1,574 秒的活，实际是推算的 0.78–1.22 倍，而且每组里中间那个文件也按同样的倍数快慢：差别来自 GitHub 各台机器的快慢，再怎么分组也拉不平。所以不再为此改分组。

<a id="rm9-619"></a>

### RM9.619 · 影响分析与漫游地图的余项（#2479 评审） — `done`（#2499） · P3 · 0.5 日 · opus · 依赖 RM9.612

- 同一个文件被导入两次，`impact` 的 `lets` 只列一行（`src/impact-bindings.ts`）。
- 加墙把一块空地分成两半，又把其中一半放进房间：报成一条新增加一条消失。
- 漫游地图把露台上的水池画成露台（`packages/archlang-3d/src/replay/walk-outdoors.ts`）。
- `WalkFloor.outdoorFaces` 没有写进 3D 包的 CHANGELOG。
- 缺的测试：分成三块、斜墙与弧墙的外壳、旋转的方案。

**验收。** 每条先红后绿。

**余下** 归 [RM9.631](#rm9-631)。

<a id="rm9-620"></a>

### RM9.620 · 围墙院子的余项（#2474 评审） — `done`（#2507） · P3 · 0.5–1 日 · opus · 依赖 RM9.613

- 下层的墙比上层厚时，院子边上压着一条窄带，院子被当成屋顶：不超过墙厚的窄带不算。
- 图里有一间敞开的露台 `room` 时，院子的门仍算入口，尽管另有正门通到每一间：没有房间要靠那间敞开的才到得了时，院子就该算关着。
- 一圈 200 条边的外墙里有约 150 间房就超出工作上限，答案退回旧的：看能否先按框排除，少算一些。
- 上限按楼层计，层数很多时总量成倍：改成整栋共用一份。

**验收。** 每条先写出例子；没有院子的方案一个字节不变。

**已知的边界。** 超过自己那份工作量后，提示可能建议把门开到关着的院子里；文档写明了，也有测试钉住。

<a id="rm9-621"></a>

### RM9.621 · 墙厚数字不再落在房间地面上（PS2.39） — `done`（#2498） · P2 · 1–2 日 · opus · 依赖 RM4.2 第二份（#2489）

`dims auto walls` 与 `dims auto all` 把每种墙厚标在墙边，119 个里有 112 个落在房间里（49 页、40 张示例，清单在 [#2489](https://github.com/ChanMeng666/archlang/pull/2489) 正文）。两次首次读图记录里，6 张图都被指出这一点。

已定（协调者，2026-12-26）：走方案 A，把落在房间里的墙厚移到外面的尺寸带里并写明是墙厚；已在外面的 7 个、尺寸链、半径与直径标注不动。

- 先做一份只出图的稿：两种带内写法各画 5 张示例（小户型、大平面、多楼层、小纸张、曲墙），前后并排，看过再动锁定值。
- 尺寸带变宽会不会挤出纸张：列出每张示例的纸面余量变化，不许新增 `W_SHEET_OVERFLOW`。
- 默认图会动：锁定值逐行列旧值、新值、原因。`describe()` 不变，`lint()` 只有纸张放不放得下可以变。

**验收。** 房间里没有墙厚数字；`W_DIM_THICKNESS_UNPLACED` 不增加；不写 `dims auto` 的图一个字节不变。

<a id="rm9-622"></a>

### RM9.622 · 演练场事实行的余项（#2492 评审） — `done`（#2509） · P3 · 0.5 日 · sonnet · 依赖 RM9.610

- 等事实时占位的那行没有分开数时的宽度：页面宽约 1100 px 时，事实到了，旁边的介绍可能折行，图跟着缩一下。先在这个宽度上量。
- 宽约 1120–1260 px 的桌面上，面积收进「…」，要点一下才见：宽度够就直接写出来。
- `scripts/smoke.mjs` 与 `playground/e2e/boot.spec.ts` 有两处只认没有其他空间的写法，默认方案加一间门厅就会报错。
- 预先生成的那行与运行时的那行，没有测试比较两者的结构；可聚焦的那行缺 role。

**验收。** 320 到 1440 px 逐档量，图的位置在事实到达前后不变；没有其他空间的方案不变。

<a id="rm9-623"></a>

### RM9.623 · 翼屋屋脊与楼梯洞口的余项（#2490 评审） — `done`（#2515） · P3 · 1 日 · opus · 依赖 RM9.608

- 上层阁楼的房间没盖住翼屋时，翼屋的屋脊线不画（`WING_ATTIC` 的房间从 y 7500 起，屋脊 x 8700、y 6200–7369 就没了）。已定要画（协调者，2026-12-26）：画到这层外墙的内面为止。只动写了 `headroom` 的图，先列出会动哪几张，前后对照。
- `W_STAIR_NO_VOID` 目录里的 `fix` 仍写「在楼梯顶端开洞」，对途中经过的楼层不对；改这句会动锁定值，先列。
- 坡度不到约 1.1° 时，2 µm 的封缝会把边界移动超过 `DOT_UM`，小点可能再出现。
- 楼梯改法的重画检查只看画了这部楼梯的楼层，更长的楼梯经过的楼层没查。

**验收。** 每条先复现；不写 `headroom` 的图一个字节不变。

**余下。** 翼屋屋脊（第一条）两轮评审都找到穿墙的形状，拆到 [RM9.631](#rm9-631)；`main` 不变。

<a id="rm9-624"></a>

### RM9.624 · 外圈缺口的余项（#2487 评审） — `done`（#2513） · P3 · 0.5–1 日 · opus · 依赖 RM9.615

- 山墙上有一个洞时，除了洞，屋檐也报两条，尽管屋顶盖得住屋檐（RM9.199 的规则）。看能否只报洞；会动哪些计数先列，旧规则为什么那样定要先查清。
- 整面东山墙缺着时，停在 (9000,3000) 的那个墙端从来不报（`main` 也一样）。

**验收。** 一个缺口一条警告；真的缺口一条不少。

**余下** 归 [RM9.631](#rm9-631)。

<a id="rm9-625"></a>

### RM9.625 · 弧墙上的门：径向门框还是平行门框（#2500，LB-Mike） — `done`（测量，#2503；[RM-D451](rulings.md#rm-d451) 已同意，实现在 [RM9.630](#rm9-630)） · P2 · 1 日测量 · opus · 依赖无

- 弧墙上的洞两边沿半径走，`width` 是中心线弧长：半径 2900、墙厚 300 时，900 的门在内侧面只有 850.0，外侧面 942.8（协调者核对过公式）。直的门框装不进去。
- 径向门框写在 ADR 0018 里，改它由 owner 决定。先只测量：三种画法并排、会动哪些图与读数、边界、不改 ADR 的替代写法，写明 ADR 要改的原句与新句。

**验收。** 材料齐到 owner 看图就能定；默认图不变。

**已量（2026-12-26）。** [稿子](design/curved-wall-doorways.md)。建议：门与没有门扇的门洞改成平行门框，窗仍沿半径；宽到两边够不着弧墙时报错，并写出最宽能做多少。21 份图、61 行锁定值会动，`describe()` 不动。owner 同意改 ADR 0018 之后另开实现卡：3D 包要改认弧墙洞口的办法，三条检查的墙垛要按窄的一面量。没有同意之前画法不变。

<a id="rm9-626"></a>

### RM9.626 · 一条测试在慢机器上超过客户端的 60 秒 — `done`（#2505） · P2 · 0.5 小时 · sonnet · 依赖无

`packages/mcp/test/fix-cli-parity.test.ts`「keeps an error that only lint raises, after the fourth」在 CI 上用了 63.6 秒，MCP 客户端默认 60 秒就放弃请求，测试自己的上限是 120 秒（#2490 与 #2487 各见过一次，与两个 PR 都无关）。先看 1,200 件重叠家具能否换成更小而仍证明同一件事的图；不靠放宽时限。

**验收。** 同一断言仍会在修法拿掉时失败；CI 上远低于 60 秒。

<a id="rm9-627"></a>

### RM9.627 · 嵌入页首次加载再让出 4,000 字节 — `done`（#2510） · P1 · 0.5 日 · opus · 依赖无

`main`（a647d5efa）的嵌入页是 317,474 字节，上限 318,000；第三阶段一天长了 8,000 多。已批准的 #2495 要 597，#2498 约 570。上限不抬。

做法照 RM9.598（#2445）：先用 `npm run size:estimate` 列出最大的几块，把画图用不到的移到自己的文件，优先纯搬移。不靠改短文字、删检查来省。

**验收。** 让出 4,000 字节以上；全部方案的 SVG、`describe()`、`lint()` 逐字节不变；公开导出名字不变；移走的模块再被引回来就红。

**量得。** 317,524 → 310,274 字节，让出 7,250。

<a id="rm9-628"></a>

### RM9.628 · 弧墙洞口与改法测试的余项（#2503、#2505） — `done`（#2518，第一条并入 RM9.630） · P3 · 0.5 日 · opus · 依赖无

- 门洞跨过两段半径不同的弧墙时，洞里会留下一层薄墙，`main` 今天就这样（[图](https://github.com/ChanMeng666/archlang/blob/dcfb056a19b7b495f309d7fb244486a890193380/scripts/rm9625/pictures/8-two-arcs.png)）。
- `packages/mcp/test/fix-cli-parity.test.ts` 里 RM9.537 那条测试没有先确认错误真是 `lint` 报的。
- `docs/agents/gotchas.md` 加一句：解析结果按源文本缓存，比较编译器的两种写法之前要 `clearCache()`。

**验收。** 前两条先写出会失败的例子；不跨两段弧的图一个字节不变。

**余下。** 门洞跨两段弧的切口写好了，两轮评审都找到比 `main` 差的形状，协调者没有再要一轮：它沿着径向门框走，3D 包又要从洞的轮廓反推门框，两样都是 [RM9.630](#rm9-630) 要换掉的。代码、测试与逐点对比的脚本在 `wip/claude/rm9628-two-arc-cut`。

<a id="rm9-629"></a>

### RM9.629 · 会话门禁补漏 — `done`（#2520） · P2 · 0.5 日 · opus · 依赖无

出自第三阶段的复盘。

- 改到的文件里，测试用掉自己时限的一半以上，`check:quick` 就红。以前写了时限的测试不看，#2507 的一条因此到列车的 Windows 上才超时（#2516 作废）。
- `dist/` 是别的源码构建的，一开始就停下，并说出要跑的命令。
- 只改 `packages/archlang-3d/src/` 时，也挑中引用它的 3D 锁定值测试。`digest:preview` 本来就含 3D，卡里的说法不对。

<a id="rm9-630"></a>

### RM9.630 · 弧墙上的门与门洞用平行门框（#2500，LB-Mike） — `done`（#2550） · P2 · 2–3 日 · opus · 依赖 RM9.628

按 [RM-D451](rulings.md#rm-d451) 实现[稿子](design/curved-wall-doorways.md)里的 1(a)、2 与 3。

- 直门扇的门（平开、双开）和没有门扇的门洞：两边平行，相距 `width`，在洞口中心处垂直于墙。窗仍沿半径。
- 宽到两边够不着弧墙的窄面时报错，写出最宽能做多少。
- 同一个 PR 改 ADR 0018 § Decision 里 `openingCut` 那句，用稿子末尾的新句，但写「a door with a straight leaf」，给以后的弧形门扇留余地；`docs/language-reference.md` 里说到径向的句子一起改。
- 3D 包按标明的形式认洞口，不再靠两条门框线的交点：`hexagon-pavilion` 的六个洞不能丢衬板。
- `W_DOOR_NEAR_CORNER`、`W_OPENING_AT_JUNCTION`、`W_OPENING_OVERLAP` 对平行洞口量窄的一面。
- 门洞跨过两段不同半径的弧时，洞里不留薄墙（[RM9.628](#rm9-628) 的第一条）：从 `wip/claude/rm9628-two-arc-cut` 接着做，那里有测试和与 `main` 逐点对比的脚本。[#2518](https://github.com/ChanMeng666/archlang/pull/2518) 两轮评审列出的墙每面都要有测试：直角转弯、短弧接直墙、绕一圈的圆塔、转 50° 处的窗玻璃、急弯内角。
- `Scene.walls` 带上门框形式，否则由它重新拼接的 DXF 会画成径向。
- `test/arc-openings.test.ts` 与 `test/joinery-pipeline.test.ts` 里写着径向规则的两条改写，不是重钉。

**验收。** 会动的是稿子列的 21 份图、61 行锁定值，逐行核对，多动一行就停；`describe()` 不动；洞、门扇、门表与源码是同一个数。发布后告诉 LB-Mike 并关闭 #2500。

<a id="rm9-631"></a>

### RM9.631 · 第三阶段评审的余项（#2499、#2510、#2512、#2513、#2515、#2518） — `done`（#2541；不动墙体几何的几条；翼屋屋脊、门洞跨弧墙与直墙归 [RM9.666](#rm9-666)） · P3 · 1 日 · opus · 依赖无

每条先复现；复现不了就写明证据划掉。

- 漫游地图：裁剪的配额用完后，露台不声不响地消失，地图范围也缩小（`packages/archlang-3d/src/replay/walk-outdoors.ts:166`、`:179`）；每次显示楼层都重新裁剪，没有缓存；补一条两块干地面重叠处的绕数测试（(2800,4950) 一带，旋转与镜像）（#2499）。
- `src/impact.ts` 的 `warnsOnPart` 把没读到的一块当成「不会警告」（#2499）。
- 门洞互相重叠、越过上限或落在地形上时，3D 仍有不超过 2 mm 的细条；屋面、楼板、楼梯与地形里的 `Math.round` 还没查负坐标（#2512）。
- 山墙洞口旁是弧墙时，端头配错（(0,1552)–(0,3900)）；侧边斜 1 mm 就不报东端（#2513）。
- 坡度不到约 0.2° 时，屋脊小点仍可能出现（#2515）。
- 翼屋屋脊画过没有房间的楼面，到外墙内面为止（#2515 拆出）。从 `wip/claude/rm9623-wing-ridge` 起步；验收先收两轮评审的图：退后一米的前墙、环外的墙垛、环里四段墙围的凹廊和天井、压在墙线上的屋脊、斜墙。`main` 不画的地方，画错比不画差。
- `W_STAIR_NO_VOID` 目录里的 `fix` 换成 #2515 上已批准的那句（途中经过的楼层，洞开在穿过楼板的地方）。锁定值 4 + 21 行已同意动，在当天的 `main` 上重取，每行都只因这一句而变（[清单](https://github.com/ChanMeng666/archlang/pull/2515#issuecomment-8107003879)）。
- 门洞从弧墙跨到直墙，或跨到另一道弧墙上时，洞里仍留一层薄墙；窗线过了接缝仍沿原来的圆画，稍离墙面（#2518，与 RM9.630 一起看）。
- 可以再让嵌入页少约 1,765 字节：`src/import.ts` 的链接器（#2510，不急）。
- `src/geometry/free-ends.ts:23` 的注释说 ADR 0027 没写到，现在写到了：改注释。

**验收。** 每条先红后绿；其余方案一个字节不变。

<a id="rm9-632"></a>

### RM9.632 · 格式化与解析：`fmt` 会改变四类方案，另有解析小错 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-633"></a>

### RM9.633 · 图纸比例与数值范围：`scale 1:0`、无穷大毫米与误拒 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-634"></a>

### RM9.634 · 净面积、面积取整与重叠检查；`describe` 的行 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-635"></a>

### RM9.635 · 组件、导入与表达式报错的七处错误 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-636"></a>

### RM9.636 · 读 Plan JSON：写了的要么照办，要么拒绝 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-638"></a>

### RM9.638 · 墙、房间与窗头检查：修了也没好的提示 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-639"></a>

### RM9.639 · CLI 参数：漏写的值、坏数字、丢字节 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-640"></a>

### RM9.640 · CLI 出图：批量失败却算通过、丢警告、输出混杂 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-641"></a>

### RM9.641 · PDF、PNG、DXF：比例错、丢字、墙缝 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-642"></a>

### RM9.642 · 编辑器核心：改名、补全、签名与悬停 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-643"></a>

### RM9.643 · MCP 与分享链接：结论和 CLI 不同 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-644"></a>

### RM9.644 · 3D 网格：丢楼板、洞没挖穿、GLB 面朝反 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-645"></a>

### RM9.645 · 楼梯与井道检查：照提示改反而坏、刚好到限值却不过 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-646"></a>

### RM9.646 · 语言参考与分析指南的十四句错话 — `done`（#2543） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-647"></a>

### RM9.647 · 错误目录的例子、CLI 参考文字与网站页面 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-648"></a>

### RM9.648 · 导出 Plan JSON：转角、宿主、尺寸与分区不声不响地丢了 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-649"></a>

### RM9.649 · VS Code 服务：编辑、快速修复与换行 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-650"></a>

### RM9.650 · 楼梯平台、屋面出挑与推拉入墙门的提示 — `done`（#2553） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-653"></a>

### RM9.653 · `check:quick` 挑上 `release-compat` 与演练场启动块的内容检查 — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-654"></a>

### RM9.654 · 墙厚一行把 `interior` 与 `partition` 合成一组（#2544，SunboX） — `done`（#2550） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-655"></a>

### RM9.655 · 3D 立面与剖面：完全看不见的楼梯不再让小房子超限（#2545，SunboX） — `done`（#2558） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-656"></a>

### RM9.656 · 本地门：能改动公开接口与已发布样例的改动，挑上对应测试 — `done`（#2555） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-658"></a>

### RM9.658 · 墙厚一行可在长组里换行；两处示例注释改对 — `done`（#2555） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-659"></a>

### RM9.659 · 楼层内院：Markdown 预览、审图页与演练场给同一个答案 — `done`（#2555） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-660"></a>

### RM9.660 · 四处报错指错了地方 — `done`（#2555） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-661"></a>

### RM9.661 · 兼容检查看得见以前漏掉的规则；导出的比例不丢位数 — `done`（#2558） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-662"></a>

### RM9.662 · 嵌入页只加载用得到的代码：少约 5.6 KB，画面不变 — `done`（#2558） · P2 · opus · 依赖无

**内容。** 见该 PR 与 `CHANGELOG.md` 的 [Unreleased]。

<a id="rm9-202a"></a>

### RM9.202a · 一圈屋檐可由多道外墙围成：`wall (wn,we,ws,ww)`（#1370 第 5 点 a） — `done`（随本次集成） · P2 · 2 日 · opus · 依赖 RM9.202

按[设计稿](design/roof-wall-ring.md)的 A 案（[RM-D456](rulings.md#rm-d456)）。平屋顶的高度跟 `roof polygon` 同一条规则。

<a id="rm9-657"></a>

### RM9.657 · 门窗报错时给出能直接用的写法 — `done`（#2576） · P2 · 1 日 · opus · 依赖无

房间边上只写了距离时，`E_OPENING_DATUM` 给出放得下的起算端。原宽度放不下时，`E_OPENING_NIB` 给出窄一些的写法前，先核对交接墙和相邻洞口。

**文档建议。** `spec.llm.md` 的 `<pos>` 一行可把房间边上要写 `from start` 提到表达式之前。本次未改。

<a id="rm9-637"></a>

### RM9.637 · 自动修复、`repair` 与 `finish`：会弄坏方案的改动 — `done`（#2573） · P1 · 1 日 · opus · 依赖无

把门窗移到墙上前，先核对洞口两端、交接墙和已有洞口。恢复了带套门洞贴齐交接墙、两扇门共用闭合点和使用已放置组件的墙等修法。墙角和房间分界处的提示归 [RM9.675](#rm9-675)。

<a id="rm9-651"></a>

### RM9.651 · 所有印出的面积用同一条取整规则 — `done`（#2576） · P2 · 0.5 日 · opus · 依赖无

规则见 [RM-D463](rulings.md#rm-d463)。面积从实测的平方毫米直接取整到显示位数。房间差一点不够大时，提示保留能看出差别的位数（如 5.002 平方米对 5.003 平方米）。

<a id="rm9-652"></a>

### RM9.652 · `describe` 的窗与门洞也写明来自哪个组件实例 — `done`（#2603） · P3 · 0.5 日 · opus · 依赖 RM9.651

证明：去掉新字段后，旧的锁定值全部回来。`legend-all-byte-identity` 会动，先列行数。

<a id="rm9-663"></a>

### RM9.663 · 演练场：带地形的图首次显示前多下载约 70 KB — `done`（#2573） · P3 · 0.5 日 · opus · 依赖 RM9.662

- `site-keeps-core.ts` 引入整个 `describe`：给地形单独的入口。
- 地形那块没加载成功时，导出要拦住或注明没有检查过。
- 说明也加载失败时，两条提示都要显示。

<a id="rm9-664"></a>

### RM9.664 · 检查与提示的余项（第四阶段） — `done`（#2663） · P3 · 1–2 日 · opus · 依赖无

每条先复现；复现不了就写明证据划掉。

- 柱子贴着带套门洞时的净宽。
- 由中心线派生的位置被吸附时不报；外墙与隔墙的吸附说明在 `impact` 里没有子句名（RM1.4c）。
- `open between` 给待拆的墙让位后，拆完留一小段墙垛；封闭地面退回旧读法时，`compile --review` 与品味检查不说（RM9.566）。
- 有阁楼时刚好到限的净高（RM9.139 (2)、`lift-headroom.ts`）。
- 净面积、墙面、共用地面与内院里 0.015 mm 的固定探针（RM9.634）。
- 床靠窗检查的搜索顺序（RM9.347）；挡土墙子句顺序（RM9.110）；弧墙平行门框的接口超过 45°（RM9.630）；图纸比例写到极大时导出 PDF 会抛错（RM9.633）。
- 旧的 `errors` 按入口文件算行列；`E_UNKNOWN_REF` 会推荐函数名（RM9.635）。
- 编辑器和 Markdown 预览见 [RM9.664a](#rm9-664a)。
- 没有宿主墙的窗和洞口，`lint()` 单独跑时仍不报（门已由 #2600 补上）。
- 删掉重复座椅后，自动编号可能与名叫 `chair_4` 的柱子相撞（#2600 评审）。

<a id="rm9-664a"></a>

### RM9.664a · 编辑器补全房间名、保留 CR 换行和 Markdown 预览选层（RM9.664 的编辑器部分） — `done`（随本次集成） · 未估 · 依赖无

- 补全房间名时保留有效的边名，去掉无效后缀。只有 CR 换行的文件格式化后保留换行和注释（RM9.649）。
- VS Code 的 Markdown 预览已按 `level=` 选层（RM9.566，见 [RM9.659](#rm9-659)），本次复核没有重现。

<a id="rm9-665"></a>

### RM9.665 · 流程与测试脚本的余项（第四阶段） — `done`（#2576） · P3 · 1 日 · opus · 依赖无

- 改了示例源码（哪怕只改注释）而它有 3D 素材时，`check:quick` 要指出跑 `npm run gen:3d-assets`（#2554 因此红过一次）。
- `gate-select` 漏看：数组绑定里的 `lint`、`docs/lessons/`、任意位置的 `.filter(`、带类型的常量、`await`（RM9.656）；只按 `.ts` 过滤（RM9.653）。
- 本地门漏过用续行符写的命令；RM9.565、RM9.531、TP3 各自 PR 里列出的小项。
- `test/sync-main.test.ts` 在 Windows 上慢（TP1b (b)）。
- 演练场语料的漂移行取决于 zlib 版本（RM9.643）。
- `sloped.ts` 的计价测试经得起改坏：补一例（RM9.655）。
- `release:ship` 只认 `reviewed <sha>`，看不到之后的 `withdrawn <sha>`：撤回后要拒绝（RM-D470 的审查）。

其余三项见 [RM9.678](#rm9-678)。

<a id="rm9-665a"></a>

### RM9.665a · 派生墙旁的厨房家具说明（#2569 评审余项） — `todo` · 未估 · 依赖 RM9.82

- 在 `src/furnish.ts` 的 `upgradeOf` 上方补一句注释。
- 在 `docs/furniture.md` 补一行，说明 `finish` 如何把厨房家具放在没有可写标识的墙边。

<a id="rm9-666"></a>

### RM9.666 · 3D 的余项（第四阶段） — `done`（#2626，第三项核对过） · P3 · 1–2 日 · opus · 依赖 RM9.630

- 翼屋屋脊画过没有房间的楼面：#2626 已做，画到外墙以外的一小段归 [RM9.726](#rm9-726)。
- 门洞从弧墙跨到直墙已由 #2595 补上；转角超过 45° 或门框斜得太厉害时仍留薄墙，说明里已写明。
- `examples/hexagon-pavilion.arch` 两根辐条离鼓墙约 51.9 mm（RM8.8c 第 8 项）：先核对作者意图。

<a id="rm9-667"></a>

### RM9.667 · 扣掉墙体的房间标注只取整一次 — `done`（随本次集成） · P2 · 0.5 日 · opus · 依赖 RM9.651

规则见 [RM-D469](rulings.md#rm-d469)。

- 标注直接从量出的面积取到一位小数，不经过两位小数那一步；表格的两位小数、没有扣墙的标注和 `describe()` 都不变。
- 同一个 PR 改 ADR 0027 “A deducted figure is rounded…” 那一句。
- 验收：9.4473 印 9.4；示例图上 14 处；测试用的平面按同一条规则变，见提交说明。两者均逐处用独立算法核对后才更新黄金文件。

<a id="rm9-668"></a>

### RM9.668 · 3D 立面与剖面：坡屋顶和斜放的栅栏让真实的房子超限（#2545，SunboX） — `done`（随本次集成） · P2 · 1–2 日 · opus · 依赖无

[RM9.655](#rm9-655) 修好了帖子里的样例，他自己的房子仍超限：[他的四面实测](https://github.com/ChanMeng666/archlang/issues/2545#issuecomment-8131249944)里，带坡屋顶时去掉楼梯和全部栅栏，每面仍要 650 万到 790 万次，上限是 200 万；左右两面里斜放的尖桩栅栏占去楼梯以外的一半以上。

- 先造一栋同类的公开样例（两层、坡屋顶、斜放的尖桩栅栏），量出各部分占多少，再改计价与复用。
- 每张现在能画的图逐字节不变；上限不抬。
- 做不到 200 万以内就写明还差多少，由此决定下一步。

<a id="rm9-669"></a>

### RM9.669 · 屋顶平面图有五处画错或标错 — `done`（随本次集成） · 未估 · 依赖无

逐处对照屋顶的写法和图上的线条、标注，给五处各留一个能复查的例子。

<a id="rm9-670"></a>

### RM9.670 · 3D 立面、剖面与平面对照发现四处不一致 — `done`（随本次集成） · 未估 · 依赖 RM9.668

对照同一份方案的立面、剖面和屋顶平面图，核对通高洞口的顶标高、截短的洞口、地下构件的说明、剖切线两端的距离和女儿墙缺口的线型。

<a id="rm9-671"></a>

### RM9.671 · 按要求核对（`intent`）有八处判断与规则不符 — `done`（随本次集成） · 未估 · 依赖 RM9.651

按实际分配的房间核对净面积，按整栋楼统计可达房间，并修正面积、尺寸和总量的判断。沿用主线的房间分配和计数规则。分配方案的设计见 [RM9.684](#rm9-684)。

<a id="rm9-672"></a>

### RM9.672 · 改前改后对比（`impact`、`keep`）有四处漏报或误报 — `done`（随本次集成） · 未估 · 依赖 RM9.651

对照改前、改后的方案，核对洞口两端的位置和方向、派生墙与同名房间、约束强弱的变化和差值的取整。余项见 [RM9.683](#rm9-683)。

**[RM9.673](#rm9-673) 评审余项。**

- 用 `walls from rooms` 时，派生外墙的编号也叫 `exterior`。删除名叫 `exterior` 的房间或给它改名时，`impact` 会漏报。两种改动分别核对。
- 在文档里写明，读 `diffPlans` 结果里的 `"exterior"` 时，`betweenBefore` 查改前那层的通行图。已删除洞口的 `between` 也查改前的图，其余 `between` 查改后的图。
- 去掉 `src/analyze/entrance.ts` 按每条边多记的一步，连同专门核对这一步的测试一起去掉。

<a id="rm9-673"></a>

### RM9.673 · 名叫 `exterior` 的房间、弧墙的审图圈注和带注释的 SVG — `done`（#2576） · 未估 · 依赖无

- 区分名叫 `exterior` 的房间与室外。派生墙同名等余项见 [RM9.672](#rm9-672)。
- 核对弧墙上的审图圈注位置。
- 给 SVG 加注释时保留原来的房间文字。

<a id="rm9-674"></a>

### RM9.674 · 文档站示例页先让第一张图能改，再在空闲时唤醒旁边的图 — `done`（#2571） · 未估 · 依赖无

第一张图能编辑后，等浏览器空闲再唤醒相邻的图。核对首改和切到旁边一张图时的编辑。

<a id="rm9-675"></a>

### RM9.675 · 门窗离墙时，说明为何在墙角或房间分界处不给修法 — `done`（随本次集成） · 未估 · 依赖 RM9.637

最近点正好落在墙角或两个房间的分界处时，分别说明原因。九个锁定值的新旧值和反向核对见 `6e49da097` 的提交说明。余项见 [RM9.682](#rm9-682)。

<a id="rm9-676"></a>

### RM9.676 · `E_ROOF_AMBIGUOUS` 的提示说清可以列出几面墙 — `done`（随本次集成） · 未估 · 依赖 RM9.202a

能推断出一圈外墙时，提示列出按顺序排列的墙号。把提示插在 `overhang` 和可选的 `verge` 后，改动挑檐尺寸再编译。余项见 [RM9.685](#rm9-685)。

<a id="rm9-677"></a>

### RM9.677 · 改正 dataset 里家具穿墙的样本 — `done`（随本次集成） · 未估 · 依赖无

原样本把家具的中心放到了外墙外。改为让家具的一边穿过外墙，中心仍在房间内。修复后核对整件家具都在墙的内侧。不重新生成 canary。

<a id="rm9-678"></a>

### RM9.678 · 撤回审查后的发布提示与 PowerShell 块注释（RM9.665 评审余项） — `done`（随本次集成） · 未估 · 依赖 RM9.665（#2576）

- 改过的 `withdrawn` 评论挡住发布时，提示里说明怎样解除。
- 打标签前撤回审查会阻止发布。打标签后撤回会暂停向 ClawHub 发布，仍核对发布渠道并给出 ZIP 操作说明。
- PowerShell 块注释里的撇号不应改变对注释后命令的判断。补一例核对。

<a id="rm9-679"></a>

### RM9.679 · 分区着色的提示和编辑器补全（RM9.80b 余项） — `done`（#2603） · 未估 · 依赖 RM9.80b

- 写成 `zone fill "#b9d9fa"`，分区名看起来像颜色时，提示可能少写了编号，给出 `zone west fill "#b9d9fa"` 的写法。
- 在 `place … as west` 后写 `zone west fill`，着色对放入的组件不起作用时，说明哪些室外面会着色。
- 编辑器在分区头里补全 `fill`，说明颜色的写法和作用范围。

<a id="rm9-680"></a>

### RM9.680 · 快检按改动选跑工具的离线检查 — `done`（随本次集成） · 未估 · 依赖无

`check:quick` 按改动的源码和样例列出相关的工具离线检查，在原有时限内选跑，列明留给 CI 的检查。用相关和无关改动核对选择，覆盖已从磁盘删除但仍在 Git 索引里的文件。

<a id="rm9-681"></a>

### RM9.681 · 分开显示预期提醒和理由，补全代号提示（AF12b 余项） — `done`（#2591，`skills/` 一项等解冻） · 未估 · 依赖 AF12

- `preview --review --json` 把预期的理由放进单独的字段，`marks[].message` 保留原文，不再拼入 `Expected (理由)`。
- 界面显示理由前去掉双向控制字符。
- 提醒代号正确、但写在不适用的构件上时，提示点出那个代号。
- `skills/` 解冻后，把「strict 会因提醒失败」改成「strict 会因预期之外的提醒失败」。

<a id="rm9-682"></a>

### RM9.682 · 门窗离墙时的墙角提示（RM9.675 余项） — `done`（#2655） · 未估 · 依赖 RM9.675

- 点名的墙与另一面墙一样近时，提示随两面墙的声明次序改变。
- 一面墙带有弧段时，直线段相交的直角处没有提示。
- 重复首点来闭合的墙仍提示可用的墙长不够。

<a id="rm9-683"></a>

### RM9.683 · 约束的差值提示和换成派生墙后的变化原因（RM9.672 余项） — `done`（#2646） · 未估 · 依赖 RM9.672

- `keep align`、`keep offset` 和 `keep equal` 的提示可能说相差 0.001 mm，却把两边印成同一个数。
- `keep min clear` 先把两边分别取整再比较。
- 把手写的 `wall id=exterior` 换成 `walls from rooms` 后，`impact` 可能找不到变化的根因（`unexplained`）。

<a id="rm9-684"></a>

### RM9.684 · 需求单里的房间怎样分配给画出的房间 — `done`（#2603） · 未估 · 依赖无

先写设计，再实现。允许留空过厅，按净面积挑房。调换房间或需求的次序，结论不变。主线能判定的项目不能变成「没有量到」。工作量要有上限。

<a id="rm9-685"></a>

### RM9.685 · 屋顶提示里的外墙编号和步数（RM9.676 余项） — `done`（#2635） · 未估 · 依赖 RM9.676

- 几面外墙围成一圈，有一面没写 `id=` 时，`E_ROOF_AMBIGUOUS` 消息只给出 `wall (<id>,<id>,…)`，没说为什么。说明先给墙写编号，补齐后按提示列出墙号，再编译核对。
- 四面墙的例子里，试算屋顶提示多用约 8,200 步。方案接近步数上限时，可能先报 `E_STEP_LIMIT`。用同一份方案核对临界点两侧，让提示在余量不足时让位给原来的错误。保留计步，不抬上限。

<a id="rm9-686"></a>

### RM9.686 · 夜间覆盖率第一片的工作线程超时（2026-12-27） — `done`（#2619，余项 [RM9.723](#rm9-723)） · 未估 · 依赖无

[第一片第 6 步](https://github.com/ChanMeng666/archlang/actions/runs/52089924030/job/161066063223)里 17,402 条测试通过、9 条跳过。Vitest 报一条未处理的 `[vitest-worker]: Timeout calling "onTaskUpdate"`，退出码 1。[合并三片](https://github.com/ChanMeng666/archlang/actions/runs/52089924030/job/161085785286)时也报了这条错。

异常栈没点名用例。第一片唯一超过 60 秒的同步段警告来自 `test/suggest.test.ts` 里逐个贴回首条建议的用例，连续 66.1 秒没有让出线程。它已经在开头等过消息、每个文件后让出过线程。先在带覆盖率时逐个输入定位这段耗时，再拆分或让出线程，核对第一片和合并报告都不再超时。保留样例、断言和时限。此前其他用例的处理见 [RM9.477](#rm9-477) 和 [RM9.490](#rm9-490)。 2026-12-28 夜间又红：深度随机测试里 `test/escape-fuzz.test.ts` 有八条不随 `FC_SCALE` 放宽时限，其中四条只有默认 5 秒；覆盖率第二片停在 `test/tools-dishwasher-door.test.ts`（[#2602](https://github.com/ChanMeng666/archlang/issues/2602)）。时限按次数写，和本卡一起改。

<a id="rm9-687"></a>

### RM9.687 · 3D 视图画得下时保留坡屋顶（#2545） — `done`（#2603） · 未估 · 依赖 RM9.668

第一次点数放不下、第二次放得下的立面和剖面，先留坡屋顶。报告者的五张图发布后应都有屋顶，等对方确认。余下：带屋顶的视图会少画细部，说明写得不够清楚。

<a id="rm9-688"></a>

### RM9.688 · 一面墙挨着很多房间和门时，`lint` 的工作量要有上限 — `done`（#2640） · 未估 · 依赖无

来自 RM9.664b 的评审。先量再改，步数和提示不变；验收写成次数，不写时间。读数在协调台账。

<a id="rm9-689"></a>

### RM9.689 · 按需求核对房间的余项（RM9.684） — `done`（#2621） · 未估 · 依赖 RM9.684

- 原来就不通过的需求单，满足的条数可能比以前少。反例已找到，算法不改：改回去，结果又会随房间的书写次序变。`docs/intent.md` 写明了这个局限。
- `eval/rubric.md` 第 79 行写的「贪心分配」与现在的做法不符。所有者同意后已改成「bounded matching」（[RM-D475](rulings.md#rm-d475)），规则不变，不影响任何结果。

<a id="rm9-690"></a>

### RM9.690 · 1.83.0 评审余项 — `done`（#2638） · 未估 · 依赖无

- `docs/cli-reference.md` 的 `complete` 一节没提 `insertText`。
- 外墙围成一圈时，离墙门窗的提示；L 形挑空的说法。
- 分区编号写在行首时，编辑器没有补全。
- `upgradeOf` 上方的注释和 `docs/furniture.md` 一行还没跟上 RM9.82。

<a id="rm9-691"></a>

### RM9.691 · 外墙厚过 400 mm 时，门窗找不到自己的房间（#2608） — `done`（#2630） · 未估 · 依赖无

房间画到墙的内侧面时，墙厚 400 正常，410 就误报 `W_NO_ENTRANCE` 和 `W_ROOM_DISCONNECTED`；`describe` 里这扇门只连 `exterior`，可达、门、流线、私密四组检查都跳过。报告者的外墙厚 720。

- 起因：`connectorConnection`（`src/analyze/connectors.ts`）只在离墙中线 `tol` 以内找房间。落在楼梯平台的门已按半墙厚放宽，普通门没有。
- 门、窗、洞口一起核对，也查 `W_HABITABLE_NO_WINDOW` 说「没有外墙沿着房间」的那条提示，以及门的提示里「opens between the outside」后面缺了房间名。
- 证明：墙厚 200、400、410、720 各一例，房间分别画到内侧面和中线，结论一致；内墙、弧墙和一墙挨三间房各一例。语料的 `describe()` 与 `lint()` 逐字节不动，会动就停下报告。
- 不许：抬高全局的 `tol`；让离墙很远的门认到房间。

<a id="rm9-692"></a>

### RM9.692 · 演练场里点到墙，图上标出那面墙（#2607） — `done`（#2620，余项 [RM9.725](#rm9-725)） · 未估 · 依赖 RM9.64

光标在 `room`、`door`、家具上都会标出图形，在 `wall` 上没有反应：各面墙合并成一个轮廓来画，图形不带来源位置（`src/scene-build.ts` 的 `annotate` 一段，`playground/test/mark-span.test.ts` 钉着现状）。报告者想用它看墙是否对齐、是否重叠。

- 标出光标所在那条墙语句自己的范围（中线加厚度，弧墙按弧），重叠处也看得出是哪一面。先定从哪里取轮廓，再写。
- 反过来点墙，跳到对应的语句；几面墙重叠的地方要有确定的选法。`walls from rooms` 说明标哪些。
- 证明：斜墙、弧墙、闭合一圈、导入的组件、多层各一例。不带 `annotate` 的图逐字节不变；已有的 `annotate` 输出只许增加，并核对无障碍朗读没有多出控件。
- 体积：代码随编辑模式懒加载，不抬上限。

<a id="rm9-693"></a>

### RM9.693 · 墙的中线端点差几厘米时，`dims auto walls` 漏掉一段（#2607） — `done`（#2637） · 未估 · 依赖无

报告者的横墙止于 x 7160，右墙中线在 x 7190，画出来严丝合缝。上方尺寸线却给出 2790，没有在内侧面分成 2130 和 660，660 另标在墙身上；下方同样给出 6800。把端点改到 7190 就对。

- 尺寸链先按中线判断。未命中时，只看角墙宽度内比中线处的墙更靠外的墙段，避免隔墙或对面外墙遮住短墙。横墙写出的端点须到达角墙内侧面，画出的端帽不延长这段范围。
- 例：右墙厚 660，内侧面在 x 6860。横墙端点距右墙中线 330 mm 时，链上读 720、6140、660。横墙厚 720，端帽还能伸出 360 mm，所以距离大于 330 mm 且不超过 690 mm 时，图上仍可相接，尺寸链却保留 720、6800（例如差 331 mm）。
- 证明：这份图改端点前后，尺寸链的数字相同。端点未到内侧面时不补出一段。语料里会动的图逐张解释。

<a id="rm9-694"></a>

### RM9.694 · 让人在看到警告时就知道可以写 `expect`（#2608） — `done`（#2622，余项 [RM9.724](#rm9-724)） · 未估 · 依赖 AF12

1.83.0 已有 `expect <CODE> reason "…"`，报告者没有找到，另提了一个 `@ignore`。写法不变（[RM-D60](rulings.md#rm-d60)），只补入口。

- `lint` 的文字输出里，有可以预期的警告时，末尾用一行给出写法；`correctness` 类和不属于单个构件的警告不提示。`--json` 不变。
- `docs/error-codes.md` 与 `explain` 里，可用的代号写明能否预期；安装与编辑器页各加一句。
- 预期的警告在命令行和编辑器里怎样显示，归 [RM9.697](#rm9-697)；默认输出不缩短。
- `skills/` 与 `plugins/archlang/` 解冻前不动。

<a id="rm9-695"></a>

### RM9.695 · 给一个点，由四周的墙定出房间（#2613） — `done`（#2799） · 未估 · 依赖无；`[语法]`

报告者画一栋老房子，外墙厚薄不一，用不了 `walls from rooms`，只好先画墙，再手写房间的每个顶点，还要各加减 1 cm 让房间压进墙里。多边形房间最费事。他希望写 `room at (x,y)`，由墙围出房间。

- 设计稿已合并（#2615）：[写法与规则](design/rooms-and-walls-by-face.md)。实现归 [RM9.701](#rm9-701)、[RM9.702](#rm9-702)、[RM9.703](#rm9-703)，本卡随它们关。
- **先出设计稿（和 [RM9.696](#rm9-696) 一起），合并后再实现。** 稿子定下：写法；房间的边取在墙的中线还是墙面，才能让净面积、门窗归属和尺寸链与手写的房间一致；门洞、`open between`、弧墙、柱子、要拆的墙怎样算；没有围合、点落在墙里、点落在内院时报什么错、指到哪里；步数怎样计、上限多大。
- 边界从墙的形状算出，不用网格近似，不从点或外框猜。
- 证明：报告者的图用新写法，与他手写的多边形面积相差不超过墙面误差；旋转、镜像后不变；不用新写法的图逐字节不变。

<a id="rm9-696"></a>

### RM9.696 · 按墙面而不是中线写墙的位置（讨论 #2060） — `done`（#2799） · 未估 · 依赖无；`[语法]`

同一位报告者：墙的坐标在中线上，卷尺量的却是墙面，每个坐标都要加减半个墙厚；四面外墙有 72 和 66 两种厚度时最易写错（#2607 就错在这里）。

- 设计稿已合并（#2615）：[写法与规则](design/rooms-and-walls-by-face.md)。实现归 [RM9.700](#rm9-700)、[RM9.703](#rm9-703)，本卡随它们关。
- **先出设计稿。** 至少比较三种写法：整面墙声明坐标落在哪一侧的墙面；一圈墙各段厚度不同、按外轮廓写；只在编辑器里换算。写明转角两段厚度不同怎样接、弧墙怎样算、`describe` 与 `edit` 读到的是哪条线、门窗的 `at` 从哪里量。
- 证明：报告者的四面外墙用新写法，与现在正确的写法出图逐字节相同；不用新写法的图逐字节不变。

<a id="rm9-697"></a>

### RM9.697 · 作者可以选择不看已写明 `expect` 的警告（#2608） — `done`（#2622） · 未估 · 依赖 AF12

报告者写了 `expect` 之后，Emacs 里仍看到整条警告。做法见 [RM-D472](rulings.md#rm-d472)。

- `lint`、`validate`、`compile` 加一个开关：文字输出里预期的警告不逐条印，末尾一行写条数；与 `--json` 同用时 `diagnostics` 里也不含它们，另有一个字段写条数（报告者的编辑器跑 `validate - --json --quiet`）。它只筛显示：汇总行和警告总数照旧把它们算在内。不带开关时两种输出都不变，照 ADR 0041 列出并带标记。
- MCP、`score`、`review`、退出码与 `--strict` 不变。
- VS Code 扩展与语言服务：预期的警告降为最轻的一级，带标记和理由；`expect` 已不需要的提示照旧显示。
- 把不列出改成默认会改 ADR 0041，归所有者；本卡不做。
- 和 [RM9.694](#rm9-694) 改同一批文件，一起做。

<a id="rm9-698"></a>

### RM9.698 · 文档站过渡版本没铺开时，日志里要写明缺哪几个文件 — `todo` · 未估 · 依赖无

部署在 `Wait for the docs bridge to reach the edge` 停过两次：运行 52266833352（12-28）和 52486776644（12-29）。后一次 239 个文件、17 轮读数都有缺，两分钟到限，日志没说缺哪个、答的是什么。期间网站照常答 200，过渡版本仍在线。

- 到限时列出仍缺的文件、状态码和类型（最多十条，写明总数），每轮缺几个也留一行。
- 日志已随 #2616 写上。本卡只等下一次停住时，凭它查出原因再关。
- 用这份日志和 `docs-bridge.mjs` 自己的测试查原因：是同一个文件一直缺，还是每轮缺的不同。能证明是读法的错才改读法。
- 不许：放宽 200 与内容类型的要求，抬高时限，减少核对的文件。

<a id="rm9-699"></a>

### RM9.699 · 没装依赖时，`gate-select` 的测试直接说明 — `done`（#2619） · 未估 · 依赖无

嵌套的 worktree 没有自己的 `node_modules` 时，`test/gate-select.test.ts` 的真 vitest 用例把一个不存在的目录链进临时目录，`npx` 随后取了另一个版本，报 `Unknown option --poolOptions`，白跑六分钟。改成开头就查，并写出要跑的命令。断言不变。

<a id="rm9-700"></a>

### RM9.700 · 按墙面写墙：`wall … face left/right`（讨论 #2060） — `done`（#2649） · 未估 · 依赖无（设计稿 #2615）；`[语法]`

[设计稿](design/rooms-and-walls-by-face.md)的 B1 与 B2，一个 PR。

- B1 是纯函数：由量到的面和厚度算出中线与墙角。B2 接上语法、诊断、文档和生成的语法文件。
- 证明：设计稿里四面外墙用新写法，与手算中线的写法 SVG、`describe()`、`lint()` 逐字节相同；不用新写法的语料逐字节不变。
- 1 mm 没对上的墙角、写反的边、同一面上厚度改变各有测试。

<a id="rm9-701"></a>

### RM9.701 · 由墙找出一间房的纯函数（#2613） — `done`（#2629） · 未估 · 依赖无（设计稿 #2615）

[设计稿](design/rooms-and-walls-by-face.md)的 A1，不接语法。结果与 `src/analyze/wall-faces.ts` 的独立读法互相核对，旋转和镜像后找到的面数不变。工作量要有上限。

<a id="rm9-702"></a>

### RM9.702 · 给一个点得出房间：`room … from walls at (x,y)`（#2613） — `done`（#2748） · 未估 · 依赖 RM9.701；`[语法]`

[设计稿](design/rooms-and-walls-by-face.md)的 A2。所有者同意作为可选写法、默认不变，ADR 0028 的修订随本 PR 提交（[RM-D473](rulings.md#rm-d473)）。

- 两个点落在同一片地面时报错，指出可能少了一面墙；围不起来、点落在墙里、绕着内院时各有诊断。
- 不用新写法的语料逐字节不变，求值步数也不变。

<a id="rm9-703"></a>

### RM9.703 · 外部用户的整层平面作固定用例（#2060、#2613） — `done`（#2799） · 未估 · 依赖 RM9.700、RM9.702

[设计稿](design/rooms-and-walls-by-face.md)的 AB：同一层用新写法和手算写法各画一次，比较点、面积、四条尺寸链、门窗归属、Plan JSON 往返和 3D 轮廓。发版后在 #2613 与讨论 #2060 回复。

<a id="rm9-704"></a>

### RM9.704 · 门洞里的墙没有报出来 — `done`（#2815） · 未估 · 依赖 RM9.691

复现见 [找错第 17 轮](https://github.com/ChanMeng666/archlang/blob/2b39f94a1bcf25abbee22a11aa8376dbc6866622/REPORT.md)第 1、2 条，另有一条判断。

- 丁字接头的墙端靠端帽碰到主墙时，`W_OPENING_AT_JUNCTION` 漏报，`fix` 还会把门自动贴到隔墙上。判断要算上保留的端帽。
- 弧墙从中段穿过直墙上的门洞时没有警告；在交点处加一个顶点就有。两种写法要一致。
- 门前有柱子挡住时，`fix` 不再自动贴墙，改为要人确认的建议。

<a id="rm9-705"></a>

### RM9.705 · 窗算给了隔墙另一边的房间 — `done`（#2815） · 未估 · 依赖 RM9.691

复现见 [找错第 17 轮](https://github.com/ChanMeng666/archlang/blob/2b39f94a1bcf25abbee22a11aa8376dbc6866622/REPORT.md)第 3、5 条。

- 窗整个在隔墙那一侧，卧室仍算有窗，`W_BEDROOM_NO_WINDOW` 不报；`describe` 的归属还随房间的声明次序改变。
- 横墙上靠近转角的窗，朝向写成了西。朝向先看它所在的墙。
- `describe`、`lint`、门窗表三处一起核对。

<a id="rm9-706"></a>

### RM9.706 · 外墙有浅台阶时，总尺寸少一截 — `done`（#2807） · 未估 · 依赖 RM9.693

复现见 [找错第 17 轮](https://github.com/ChanMeng666/archlang/blob/2b39f94a1bcf25abbee22a11aa8376dbc6866622/REPORT.md)第 4 条，旧账是 `docs/backlog.md` 的 SR.41。端点完全对上，总高应为 4800，图上写 4450，房间那条也少一段。`src/facade.ts` 只认了较近的长墙。语料里会动的尺寸逐图列出。

<a id="rm9-707"></a>

### RM9.707 · 湿区有没有围合：弧墙的弦和厚墙的内侧面 — `done`（#2636） · 未估 · 依赖无

复现见 [找错第 17 轮](https://github.com/ChanMeng666/archlang/blob/2b39f94a1bcf25abbee22a11aa8376dbc6866622/REPORT.md)第 6、7 条，旧账是 `docs/backlog.md` 的 ARC2b 与 M.15。

- 弧墙只在两端碰到房间的直边，却算把整条边挡住了，`W_ROOM_NOT_ENCLOSED` 漏报。
- 房间画到厚墙的内侧面，四面都贴着墙，却说有约 3400 mm 没有墙。

<a id="rm9-708"></a>

### RM9.708 · `finish` 写回文件时保住每个字节 — `done`（#2631） · 未估 · 依赖无

复现见 [找错第 18 轮](https://github.com/ChanMeng666/archlang/blob/e14d556d588a42b0d3cc437d0a110fce2b414028/REPORT.md)H1、H11。

- 只用 CR 换行的文件写回后，注释会吞掉下一行，柱子从图里消失。插入的内容要用文件自己的换行。
- 左大括号后面的制表符被吃掉。
- 证明：LF、CRLF、CR 与混用各一例，去掉插入的内容后逐字节还原，写回后的图与写回前的构件一致。

<a id="rm9-709"></a>

### RM9.709 · 自动布置的家具挡路、穿墙 — `done`（#2745） · 未估 · 依赖 RM9.664

复现见 [找错第 18 轮](https://github.com/ChanMeng666/archlang/blob/e14d556d588a42b0d3cc437d0a110fce2b414028/REPORT.md)H2、H3、H4。

- 餐桌把去另一间房的唯一通路完全挡住，因为检查只比警告的条数，原来那条窄路警告换成了挡死，条数没变。
- 餐桌横跨整面 30 mm 的隔墙；也会横穿窗台下面的实墙。放置检查要用墙的实际范围，门洞才算空。
- 只收紧放置，不改 `lint` 的阈值。要改 ADR 0025 正文才做得到时，停下写明。

<a id="rm9-710"></a>

### RM9.710 · 自动布置没放下时，理由要说对 — `done`（#2745） · 未估 · 依赖 RM9.709

复现见 [找错第 18 轮](https://github.com/ChanMeng666/archlang/blob/e14d556d588a42b0d3cc437d0a110fce2b414028/REPORT.md)H5 至 H10。

- 试了三次就说没有位置，其实还有；说法改成试过多少。要多试，也不能超过 ADR 0025 第 6 节的编译次数。
- 有墙可靠却说没有墙；柱子挡住却说墙、门或前面的家具；水槽放得下、是整排放不下时要说整排。
- 一间房有几种用途时，漏掉的每一种都写出来，第一次运行就写；一种用途的失败不能借用另一种的警告代号。
- 原来就有的警告多了一条，不说成原来没有。

<a id="rm9-711"></a>

### RM9.711 · 小数尺寸刚好相等时误判 — `done`（#2683） · 未估 · 依赖无

复现见 [找错第 19 轮](https://github.com/ChanMeng666/archlang/blob/67f8185825b6d67da2f384df86628c6fce2b4cd1/REPORT.md)F1、F2、F3。

- 开口正好等于净跨时，平移一下就从通过变成 `E_WALL_BETWEEN_WIDTH`，或丢掉「整段打开」的标记，使旁边合法的窗报 `E_OPENING_NIB`；共享边正好等于隔墙厚度时报太短。比较按十进制的写法来，不加宽容差。
- `grid` 较粗时，正的净尺寸先被取整成 0 而报错；应先加上半墙再取整。

<a id="rm9-712"></a>

### RM9.712 · 房间叫 `exterior`、`center`、`end` 时说不清改动 — `done`（#2809） · 未估 · 依赖 RM9.683

复现见 [找错第 19 轮](https://github.com/ChanMeng666/archlang/blob/67f8185825b6d67da2f384df86628c6fce2b4cd1/REPORT.md)F4、F5、F6，另有一条判断。

- 房间叫 `exterior` 时，依赖它的房间少了这条依赖，`impact` 写成找不到原因；`diff` 少算一面没变的墙。
- 房间名与位置词同名时改名被拒。
- 房间轮廓没变而净面积因为墙变了，`impact` 和 `diff` 要说出净面积的变化。只增加字段，已有的行不变。

<a id="rm9-713"></a>

### RM9.713 · 门窗编号、尺寸数字和墙厚数字互相盖住 — `done`（#2824） · 未估 · 依赖 RM4.1

复现见 [找错第 20 轮](https://github.com/ChanMeng666/archlang/blob/6724c9123f9fceb62dc1e375516e15fdbe2779ec/REPORT.md)F01、F02、F03，旧账是 `docs/backlog.md` 的 N.3。

- 门窗编号的白底盖掉尺寸、房间名和别的编号，文档却保证编号之间不重叠。
- 一条链上隔一个的数字仍然压在一起；墙厚数字印在旁边那面墙上。
- 先找空位；真的没有空位时要有警告，不能一声不响。会动的图逐张列出。

<a id="rm9-714"></a>

### RM9.714 · 图纸表格里的字跑出格子 — `done`（#2815） · 未估 · 依赖 RM4.1

复现见 [找错第 20 轮](https://github.com/ChanMeng666/archlang/blob/6724c9123f9fceb62dc1e375516e15fdbe2779ec/REPORT.md)F04、F05、F13、F15。拉丁字母的房间名和说明正文归 RM4.1 的 N.6，和本卡一起核对。

- 门窗、室外、图例三处的宽字母名盖住旁边的数值或伸出外框。
- 门窗表的宽度是 `1001.05` 这样的数时，第一位印进了旁边一列。
- 说明编号到两位数、自定的说明标题较长时，伸出表框。
- 很小的正宽度印成 0，改为 `<0.01`。

<a id="rm9-715"></a>

### RM9.715 · 图纸边缘：比例尺、标题栏和长文字 — `done`（#2815） · 未估 · 依赖 RM4.1

复现见 [找错第 20 轮](https://github.com/ChanMeng666/archlang/blob/6724c9123f9fceb62dc1e375516e15fdbe2779ec/REPORT.md)F06 至 F12。

- 1:1 的图上比例尺只画出一半多；比例尺与标题栏叠在一起；指北针压住自己的字。
- 很长的手写尺寸、房间名和室外名被纸边裁掉，却报告放得下。`W_DRAWING_OVERFLOW` 要算上它们。
- 楼层名和宽字母的项目名超出标题栏时没有 `W_TITLE_OVERFLOW`。

<a id="rm9-716"></a>

### RM9.716 · PDF 里连续的空格，和一处文档 — `done`（#2624） · 未估 · 依赖无

复现见 [找错第 20 轮](https://github.com/ChanMeng666/archlang/blob/6724c9123f9fceb62dc1e375516e15fdbe2779ec/REPORT.md)F14、D01。PDF 照 SVG 和 PNG 折叠连续空格，SVG 逐字节不变。`docs/language-reference.md` 说 1001.05 mm 印成 `100.1`，实际和测试都是 `100.11`，改文档。

<a id="rm9-717"></a>

### RM9.717 · 托管 MCP 不退回旧版（#2616）的评审余项 — `done`（#2645） · 未估 · 依赖 RM9.698

#2616 随 RM9.698 一起改了 `deploy.yml`：比线上旧的提交不再上传 MCP。

- 查不到最后一次上传时，那一行日志改成警告。
- 「remains live」改成「最后一次记录的上传」：在 Cloudflare 手动退回旧版，工作流看不到。
- ADR 0026 里描述部署方式的两句跟上现在的做法，不动决定。

<a id="rm9-723"></a>

### RM9.723 · 单条测试时限的余项（RM9.686） — `done`（#2645） · 未估 · 依赖 RM9.686

- 先核对 #2619 之后的夜间检查：覆盖率第一片与合并报告都不再超时。仍红就从那次日志查起。
- `test/digest-preview.test.ts` 里核对本仓库的那一条，单独跑就用掉时限的一半以上，和别的检查一起跑时超时过一次。先看它为什么要读那么多，再减少；不抬时限。
- `test/no-clock-assertions.test.ts` 认不出 `{ timeout }`、`"timeout":` 和 `options.timeout =` 三种写法，补上，各配一个反例。

<a id="rm9-724"></a>

### RM9.724 · `expect` 写法提示的余项（RM9.694） — `done`（#2634） · 未估 · 依赖 RM9.694

- 门从要拆的墙挪到保留的墙时，`src/ir/groups.ts` 复制了构件，「已有前缀」的记号留在原来那份上。这扇门已写了一个 `expect`、又有另一条警告时，`lint` 仍提示再写一个，而写上去会被拒绝。
- 由别的构件推出来的墙和洞口不提示，这一条没有测试钉住：去掉判断，现有测试仍通过。

<a id="rm9-725"></a>

### RM9.725 · 演练场标墙的余项（RM9.692） — `done`（#2695） · 未估 · 依赖 RM9.692

- 房间标签挪开后带的引线和圆点落在拆除墙的虚线框里时，点它选中的是墙。`playground/src/interact.ts` 只认房间的底色和花纹，不认引线。
- 后台计算到时限后改在页面上重算，页面会停住，换一张图又来一遍。像 `compile-worker.ts` 那样记住失败，不再重算。
- 取计算程序的那一步不在时限内：一直取不回来时，标墙停用到取完为止。

<a id="rm9-726"></a>

### RM9.726 · 阁楼屋脊画到外墙以外的一小段（RM9.666） — `done`（#2657） · 未估 · 依赖无（#2626 已含前半）

房间画过真正的外墙时，屋脊会在墙外留下一小段，和 1.83.0 一样。#2626 试过按墙裁掉，三种图里连屋内的线也被裁，于是整段删去。先写清哪些情形能从墙的形状证明在外面，证明不了的不裁；反例就用 #2626 的三条测试。

## 找错第 21 至 33 轮的修复卡（2026-12-29）

卡里的编号（A1、F4 等）是各轮报告里的条目。RM9.756 至 758 来自外部用户。共同要求：语料的 SVG、`describe()`、`lint()` 不变，真有改变的逐个写明原因；旋转镜像后结论相同；预算上限不改。

<a id="rm9-730"></a>

### RM9.730 · GitHub Action 出图：同名文件互相覆盖，带空格和井号的路径 — `done`（#2650） · 未估 · 依赖无

复现见[找错第 29 轮](https://github.com/ChanMeng666/archlang/blob/b282f95ce/REPORT.md)。

- A1（最重要）：两份源文件的输出落到同一个 SVG 时，现在静默覆盖还报成功。先算出全部输出路径，有重复就在写任何文件之前明确失败，说出哪两份源文件和哪个路径；大小写不敏感的磁盘上只差大小写的也算重复。
- A2：任务摘要里的 Markdown 图片与链接，路径按 URL 规则转义（空格、井号、括号、百分号、非 ASCII），与命令行写 Markdown 时用的同一套转义；先找仓库里已有的函数。
- A3：`arch-render` 的通配符匹配到带空格的文件名时不能丢；带换行的文件名明确拒绝。

<a id="rm9-731"></a>

### RM9.731 · MCP 图纸查看器：长文字撑宽页面，大图缩不到全貌 — `done`（#2647） · 未估 · 依赖无

复现见[找错第 29 轮](https://github.com/ChanMeng666/archlang/blob/b282f95ce/REPORT.md)。

- W1：报错与「手动保存」里的长串文字在 320 px 宽时把按钮挤出屏幕：让这些文字能折行，复制出来的内容一个字符不变。
- W2：很大的图按 Fit 仍看不到两边（缩放下限 0.0005）：下限按图的大小算，Fit 与 Zoom out 都能看到全图；小图的手感不变。

<a id="rm9-732"></a>

### RM9.732 · Markdown 插件与网页组件：改了图上的字、丢了名字、撑宽页面 — `done`（#2679） · 未估 · 依赖无

复现见[找错第 29 轮](https://github.com/ChanMeng666/archlang/blob/b282f95ce/REPORT.md)。

- M1：加前缀只改真正的 id 与引用（属性里的 `url(#…)`、`href`、`aria-*`），不改文字节点。
- M2：图名的转义引号照核心的读法取，不自己写正则；M3：行列用核心已有的换行规则；M6：带引号的值按原样交给钩子。
- M4：没有样式的页面上不撑宽正文：给插件的输出一个自带的容器限制（图不放大、可在块内滚动、报错文字折行）；不改 SVG 里的物理尺寸，已有主题的站点外观不变，写明对比。
- E1：说明里推荐的写法在没有脚本时是空白：改推荐的写法或如实写明限制，嵌入指南与 README 一致。E2：署名链接在深色页面上对比度不够：让它在深浅两种底上都过 4.5:1，不加底色块；做不到就跟随页面文字色。
- M5（分段渲染时 id 重复）：不改默认行为，在 README 写清「多段拼成一页时各传一个 `idPrefix` 或共用 env」，加一个测试证明照做就不冲突。

<a id="rm9-733"></a>

### RM9.733 · 演练场的完整链接：太长时别说已复制，开头的 BOM 别丢 — `done`（#2680） · 未估 · 依赖无

复现见[找错第 29 轮](https://github.com/ChanMeng666/archlang/blob/b282f95ce/REPORT.md)。

- S1：源码超过读取一侧的上限（1 MiB）时，Copy full link 要明说太长、没有复制可用的链接，并指出能用的办法（下载源码文件）；不超过的逐字节不变。上限只写在一处，读写两侧共用。
- S2：开头的 BOM 往返后不丢（`playground/src/share.ts` 与 `playground/worker/share-core.ts`），旧链接照样能开。
- S3：核心与演练场的读取一侧，对不是 base64url 的字符与短链一侧给同样的回答。旧链接里若可能出现标准 base64 字符，就保持接受并把说明改准，写明依据；不许让已经发出去的链接打不开。
- 只动分享链接的编码、解码与它们的测试；菜单归 [RM9.720](#rm9-720)，文字提示放在现有的提示位置。写明 `npm run size:embed` 的前后数字，嵌入页只剩几百字节。

<a id="rm9-734"></a>

### RM9.734 · 院子的门、水面与阳台：四处误判 — `done`（#2706） · 未估 · 依赖无

复现见[找错第 26 轮](https://github.com/ChanMeng666/archlang/blob/9741d9605/REPORT.md)。

- F1（`src/analyze/ground-walk.ts` 的 `outsideGate`）：院门只在它的门扇线上开口，不是整个开启范围。拿 `leafOf` 的后沿那条线，前后各 1 mm；沿门扇方向仍取整个门宽。斜栅栏与门扇平行度的判断不变。`offFence` 的提示随之对：离得远的门现在会报「没有开在栅栏上」。
- F2（同文件 `closedRegions`）：量窄缝前，先去掉被后画的地面整段盖住的水边；只露出一部分的，留下露出的那段。用后面已经在用的「最上面是哪一层」的判断，不新写一套；多出的工作量照旧先记账（`spend`）。
- F5（`src/lint/rules/outdoor.ts` 的 `balconyNoDoor`）：离阳台多远算「挨着」，用这扇门窗自己所在墙的厚度，不用全层最厚的墙；没有所在墙的按原来的办法。
- F7：指北针的转角按写的数输出（小数超过两位时不再舍到两位），两位以内的字节不变。
- 只改文字：F8（标签先放形心，形心在外才用最深点）、F9（两个点的栅栏没有可闭合的一段）、U1（室外面与弧形房间重叠按弦判断）。U2 不做，现状不变。

<a id="rm9-735"></a>

### RM9.735 · 图上铺地的先后：水面、草地、栅栏被盖错 — `done`（#2724） · 未估 · 依赖无

复现见[找错第 26 轮](https://github.com/ChanMeng666/archlang/blob/9741d9605/REPORT.md)。

- F6：`src/backends/svg.ts` 按 CAD 图层归组，后画的东西会被放进早已打开的组里，于是草地盖住水面、栅栏整条看不见。
- 只对「室外铺地」与「栅栏」这两类节点改。它们要放进已有的组 G 时，如果 G 之后打开的组里，已有与它包围盒相交的铺地填充，就另开一个同图层的新组接在后面；不相交的仍进原来的组，字节不变。
- 新组的 `id` 不能重复：第二个写 `L-SITE-2`，`inkscape:label` 仍是 `L-SITE`。先查谁按这个 id 读图（演示页、网页组件、测试、文档），写在提交里。
- 相交只比包围盒，用每组铺地盒子的列表；工作量先记账，大图不得超出现有的画图预算。
- PDF、DXF、PNG 走不走同一条路，逐个查清写明；同样有错的一起改对。
- 测试：报告里的 wet、dry、hidden-fence 三张图，加旋转镜像；没有重叠的图字节不变（跑全部语料）；一张上千块铺地的图仍在预算内。

<a id="rm9-736"></a>

### RM9.736 · 多边形面积的末位舍入，斜边地面铺天井的说明 — `done`（#2675） · 未估 · 依赖无

复现见[找错第 26 轮](https://github.com/ChanMeng666/archlang/blob/9741d9605/REPORT.md)、[找错第 31 轮](https://github.com/ChanMeng666/archlang/blob/709c35507/REPORT.md)。

- F4 与 O1（`src/geometry/room-ring.ts` 的 `roomAreaMm2`，多边形那条路）：各顶点都落在 0.0001 mm 的格上时（与格点差不到 1e-6 mm 就算），用整数算两倍面积，最后只除一次；不在格上的保持现在的算法。只改这一个函数，不动 `polygonSignedArea2` 的其他用户。矩形的那条特例如果能并进来又省体积，就并。声明「按精确鞋带公式」的其他面积（宅基地、洞口）查一遍，同样会丢末位的一起改。
- F3（`src/room-tiling.ts` 的 `holeCover`）：不扩大支持范围。报错里点名：某块地面因为有斜边，没有计入覆盖，天井要用横平竖直的地面铺满；语言参考里同样写明这条限制。
- 测试：报告里的几张图、八种旋转镜像、随机小数多边形与整数算法对照零差异。

<a id="rm9-737"></a>

### RM9.737 · 尺寸：量到了旁边的墙，圆墙圆房间多出假尺寸 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 31 轮](https://github.com/ChanMeng666/archlang/blob/709c35507/REPORT.md)。

- D3（`src/geometry.ts` 的 `projectToWallFace`）：先在「量线真的穿过」的墙里找最近的（端点沿墙方向落在这段墙的范围内，转角处各加半个墙厚）；一段都没有，才按现在的办法找。已经在墙面上的端点不动。
- U-open：整段敞开的隔墙（`open between`）图上没有墙，手写的 `dim clear`、`dim faces` 不再从它扣半个厚度，按「没有墙」处理并给已有的 `W_DIM_NO_WALL`。自动尺寸已经是这样排除的，用同一个判断。
- C1（`src/scene-build.ts` 的 `synthGbChains`）：圆形房间不给隔墙刻度，它没有写出来的顶点（`roomCorners`）。
- C2：外圈全是弧、没有一段直墙的建筑，不画总尺寸；半径或直径照画。只有部分弧墙的图，字节不变。
- 只改文字：完全敞开的隔墙不列入门窗表（表里只有门和窗；`docs/language-reference.md` 里写错的那句改正）；落在建筑外的轴线不进尺寸链；`dims auto walls` 不标弧墙半径。

<a id="rm9-738"></a>

### RM9.738 · 印出来的数字：半数进位与说明不全 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 31 轮](https://github.com/ChanMeng666/archlang/blob/709c35507/REPORT.md)。

- D1、D2：同一扇窗，尺寸链写 900.05，门窗表写 900.06，镜像后又变。只改「印在图上的长度」这一条路（尺寸数字、门窗表的宽高）：离半个百分位不到 1e-6 mm 的，当成正好一半，按现有规则远离零进位。写成一个小函数，几处共用。SVG 坐标用的 `fmt` 不改。
- T1（`src/analyze/quantities.ts` 的 `withWaste`）：损耗后的数量用同样的办法判断正好一半。
- T2：损耗率按写的数字印出来（10.004 不再印成 10），CSV、Markdown、JSON 三处一致。
- L1（`src/sheet-tables.ts` 的 `hatchName`）：两种图例缩放后写成同一个名字时，按原数写全；不撞名的字节不变。

<a id="rm9-739"></a>

### RM9.739 · 收尾写到别的目录，导入的文件悄悄换了一份 — `done`（#2704） · 未估 · 依赖无

复现见[找错第 24 轮](https://github.com/ChanMeng666/archlang/blob/6c0c73e5f/REPORT.md)。

- F1：`archlang finish main.arch -o out/main.arch` 把相对导入原样写过去，新位置读到的是另一个文件，墙从 5 m 变 50 m，退出码仍是 0。
- 改法：写之前先判断。目标文件与输入不在同一目录、源里有导入时，从目标目录把整条导入链再解析一遍；每个导入得到的文件内容都与原来相同，照常写；有一个不同或找不到，就什么都不写，退出码按该命令「拒绝写入」的惯例，报错点名哪一条导入、原来指哪里、现在指哪里，并给两条出路：写在源文件旁边，或把被导入的文件一起放过去。不自动改写导入路径。
- 同类命令全查一遍：`src/cli/commands-author.ts` 与 `commands-transform.ts` 里所有带 `-o` 又调用 `writeBack` 的（fix、repair、transform、finish 等），用一个共用的函数，都一样处理；写到标准输出的不拦。`--dry-run` 与 `--json` 也要给出同样的结论。`docs/cli-reference.md`（或它的生成源）与 CHANGELOG 写一句。
- 测试：目标目录没有该文件、有不同内容、有相同内容、嵌套导入、没有导入，各一条。

<a id="rm9-740"></a>

### RM9.740 · 多文件图纸：提示指错文件 — `done`（#2681） · 未估 · 依赖无

复现见[找错第 24 轮](https://github.com/ChanMeng666/archlang/blob/6c0c73e5f/REPORT.md)。

- D1（`src/ir/groups.ts` 的 `assignId`）、D2（`src/ir/checks.ts` 的 `checkRoomOverlaps`）、D3（同文件 `checkFurnitureRooms`）：诊断带上语句所在的文件。然后把 `src/ir/`、`src/elements/`、`src/lint/` 里所有「取了某个元素的 `span` 却没带 `_file`」的地方全搜一遍，列清单写进提交；同样有错的一起改，用已有的盖文件名的办法，不新写一套。
- D5（`src/ir.ts` 的 `inRootKeep`）、L1（`src/lint/rules/dims.ts` 的 `band`）、L2（`src/lint/shrink-hint.ts` 的 `placedSmaller`）：不同文件的偏移量不能互相比较。比较「是不是同一处」要连文件名一起比；比较先后的（L1），按展开后的次序，不按偏移，单文件的结果逐字节不变。`span.start` 的其他比较也搜一遍。
- D4（`src/import.ts`、`src/cli/io.ts`）：命令行知道入口文件的路径，把它作为起点放进导入栈，绕回入口时就在那一条导入上报循环，不再把入口自己的组件当成冲突。纯文本调用者不给路径的，行为不变；`World` 的公开类型只许加可选项。
- 测试：报告里的例子，各配一份「合成单文件」的对照。

<a id="rm9-741"></a>

### RM9.741 · 弧边房间：自交判断与净周长 — `done`（#2676） · 未估 · 依赖无

复现见[找错第 27 轮](https://github.com/ChanMeng666/archlang/blob/d0f47e38e/REPORT.md)。

- R1（`src/elements/room.ts` 的 `resolvePolygon`）：带弧边的房间，自交与退化用真实的边判断，不用折线。直线与弧、弧与弧的相交仓库里已有求交函数，先找来用；相邻两边共用的端点不算相交，相切处要写明怎么算。有弧的退化条件：真实面积为零或少于两个顶点。没有弧的房间一条路径都不动。工作量先记账再算；这些检查要在步数预算内。报错代码与文字不变。
- P1（`src/analyze/quantities.ts` 的 `roomNetPerimeter` 与 `regionBoundary`）：两条靠得很近的不同圆弧被当成同一条。判断重复时连圆心、半径一起比，不能只比端点与中点。面积那条路已经多查了一步，先看能否共用。
- 只改文字：两点的弧墙写了 `close` 也没有回来的那一段（C1），语言参考、分析文档里说「接回起点」的地方写清至少要三个点。沿弧墙法线量 `dim clear` 不做。
- 测试：报告里的例子加旋转镜像；随机弧边房间用密采样的折线对照自交结论，零差异（贴边相切的除外，写明）。

<a id="rm9-742"></a>

### RM9.742 · 弧墙上的门：开向与家具碰撞 — `done`（#2667） · 未估 · 依赖无

复现见[找错第 27 轮](https://github.com/ChanMeng666/archlang/blob/d0f47e38e/REPORT.md)。

- D1（`src/elements/door.ts` 的 `swingInto`）：矩形房间、宿主是弧墙时，走多边形那条路（按门所在处的法线两侧各探一点）；直墙的矩形路径逐字节不变。`docs/backlog.md` 的 P.2 写着已了结，实际仍会错，改正那一行。同样拿整条弦的法线当门处法线的地方搜一遍。
- F1（`src/geometry/wall-intrusion.ts` 的 `arcIntrusionDepth`）：平行门框的洞在每个半径处的角度不同（asin(半宽/半径)），不能只按中线的角度扣。先按家具与弧墙重叠的径向范围取：洞的两侧是两条平行线，直接判断「家具与弧带的重叠，去掉两条平行线之间的部分后，是否还有剩余」；阈值与现在相同（1 mm、30 mm）。径向门框与直墙不变。工作量照旧记账（`pay`）。
- 错误目录里说「弧边从不检查」的那句是旧话，按现状改（改 `src/error-catalog*` 的源，不改生成物）。
- 测试：报告里的 turn、chair、in-wall、in-cut，八种旋转镜像，门在弧上不同位置；与密采样对照。

<a id="rm9-743"></a>

### RM9.743 · 很厚的墙：误判大门、丢掉大门（发版前必须修好） — `done`（#2666） · 未估 · 依赖无

复现见[找错第 32 轮](https://github.com/ChanMeng666/archlang/blob/59947ba1d/REPORT.md)。

- 只在厚墙（`openingFloors` 生效的条件：厚度不小于两倍容差、开口在墙上）起作用，薄墙一条路径都不动。
- G1、G2（`src/analyze/connectors.ts`）：`connectorFaces` 的探点在离中线一个墙厚处，也就是墙面外再走半个墙厚，浅房间会被越过，后排房间的缝会被当真。厚墙改成紧贴墙面读：离中线「半个墙厚加 1 mm」。中心与两侧门框处的探点、`holders`、`cover`、`straddles` 都用这个距离，于是房间对、是否含糊、采光、门窗表一起跟着对。画到中线的房间在这个距离处仍在地面上。弧墙的径向同理。
- G3：某一面的中心探点落空、但门洞净宽在这一面只盖到一间房，而且这间房在原容差内挨着开口：这一面就算这间房。盖到两间以上的仍按现有规则。窗与门、`describe`、通路图、门窗表要给出同一个答案。
- G4（`src/lint/rules/room-contents.ts` 的 `outsideWallsAlong`）：墙要真的沿着这条边：取样点投影到墙段上，超出墙端不得多于原容差；按它的建议加窗之后，再跑 `describe`，窗必须归这间房（写成测试）。
- 第 U1 条（两间房各占一半）：维持「按声明先后」，在文档里写明；不改。
- 测试：报告里的 27 张图、随附的 2,217 张扫描（抽样进测试，全量在提交里写结果）、旋转镜像；RM9.691 原来的测试一条不许放宽。

<a id="rm9-744"></a>

### RM9.744 · 自动改循环写法时删掉了注释；重排时换行符跑位 — `done`（#2660） · 未估 · 依赖无

复现见[找错第 32 轮](https://github.com/ChanMeng666/archlang/blob/59947ba1d/REPORT.md)。

- W1（`src/while-fix.ts` 的 `buildCandidateEdit`）：自增语句之后、循环的右括号之前还有注释或空行时，逐字留在新循环的末尾（自增那一整行去掉，其余一个字节不变）；留不住的情形就不给改法。四种换行各测，两次运行结果相同。文件头说明里「拒绝而不是悄悄丢掉」这条不变量要有一条通用测试：改写前后注释的多重集合相等。`src/` 里其他自动改写（extract-let、inline-let、relative-room、reroll）用同一条测试查一遍，有丢的一起修。
- W2（`src/diagnostics.ts` 的 `sourceReprint`）：相同的行要按次序对上：先对没有变的行（最长公共子序列，或从两端向中间对齐），剩下的才按现在的办法。工作量不得随行数平方增长：先对齐两端与唯一的行，再在剩下的小段里配。混用换行之外的输入逐字节不变。

<a id="rm9-745"></a>

### RM9.745 · 表达式：悄悄算错与多余的报错 — `done`（#2654） · 未估 · 依赖无

复现见[找错第 33 轮](https://github.com/ChanMeng666/archlang/blob/9a4cec624/REPORT.md)。

- F1：`let`、参数、循环变量、别名不许叫 `true` 或 `false`：在声明处报已有的语法错误，指着那个词；拼写建议里也不再出现。
- F5（`src/expr.ts` 的区间）：下限加序号来取每一项；两端任一超出 2 的 53 次方时，若下一项等于这一项，在区间处报错（用已有的非有限或越界一类的代码，先查目录里哪条合适），不悄悄少一项。常见区间的结果与计步不变。
- F2：给内置常量、函数名赋值而没有 `let`，报 `E_ASSIGN_UNDEF`。
- F6：插值与 `str()` 印整数时不先乘 1000：整数原样印。
- F7：`1mx1/2in` 第二格粘连的英寸分数报 `E_IMPERIAL_FORM`，指着 `1/2in`。
- F10：组件里 `let a.x` 的提示改成「局部名字不带点，直接用 x」。
- F11、F12：数组相等比较里有一项已经出错、`if` 的条件类型不对，都不再接着算出第二个错误，也不展开 else。
- 其余「未确认」的几条（U1–U4、插值内的引号）行为不变，不做。

<a id="rm9-746"></a>

### RM9.746 · 语法报错指对地方，建议能用 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 33 轮](https://github.com/ChanMeng666/archlang/blob/9a4cec624/REPORT.md)。

- F3：数字、布尔字面量也带位置，`E_TYPE` 指着写错的那个词；坐标、尺寸里写 `true` 同理。字面量节点很多，注意内存与计时：只加必要的字段，解析结果的公开形状不变。
- F4：字符串里的语法错误（没转义的括号、插值里的坏字符、缺操作数）指着字符串里面的那个位置，按 UTF-16 偏移，含中文与转义符的各测。
- F8：`top-left` 这类带连字符的关键字当房间编号时，`top-left.cx` 也要读得到（`src/lexer.ts` 在出关键字之前先看后面有没有点和名字）；原来当关键字用的写法一个字节不变。
- F9：拼错函数名时，只建议参数个数对得上的；`len` 这类参数类型明显不对的变量不建议；没有合适的就不建议。

<a id="rm9-747"></a>

### RM9.747 · 剖面：天窗近边的内衬与墙顶多出的粗线 — `done`（#2652） · 未估 · 依赖无

复现见[找错第 22 轮](https://github.com/ChanMeng666/archlang/blob/026f68298/REPORT.md)。

- S1（`packages/archlang-3d/src/section/lining.ts` 的 `cutLining`）：剖切面正好在天窗近边上时，内衬按「朝观看者挪动无穷小」的规则判断在不在井道里，与 `crossed`、`envelope.ts` 的 `prepare` 用同一个判断。
- J1（同目录 `sloped.ts`、`lines.ts`）：剖切面在外墙远面、屋面坡度 30° 时，墙顶与屋面之间多出一条贯穿的粗线。先查清数值上的原因再改（报告没有查到根），写进提交；四坡屋顶那一例一起过。不许只对 30° 打补丁：10° 到 50° 每 1° 各测，远面前后各 1 mm 也测。
- 第 U1 条：没写 `head` 的通道遇到升高的山墙，行为不变，在该包的 README 写清洞口高按墙的名义高度算。

<a id="rm9-748"></a>

### RM9.748 · 要求被改松，不能算「已修好」 — `done`（#2705） · 未估 · 依赖无

来自 [AF123](#af123) 的审查，不是找错轮次。

- `archlang impact`（`src/impact.ts` 的 `keepDelta`）现在有两处会把「要求改松」说成「修好了」：
- a. `keep ... hard` 改成 `soft`，仍不满足：放在 `healed`，差值前后都是 −100。
- b. 上限写在 `let w = 2900`，`keep min clear main w hard`，只把 `let` 改成 2800：`keep` 的文字没变，放进 `healed`。
- `healed` 只收「原来不满足、现在满足」的。hard 变 soft 而仍不满足的，改放 `broke`，带 `grade: {before, after}`；原来那条说明「W_KEEP_VIOLATED 不会无声消失」仍要成立，注释与文档同步。
- 每条 `keep` 比较两边解析后的数值上限（`KeepResult` 里已有的或求值时已算出的那个数）。上限变了，就在这一行加一个可选字段 `limit_mm: {before, after}`，文字摘要里同时写出两个数；分类不变。没变的不写，已有输出逐字节不变。没有数值上限的 `keep` 不写。
- `--against` 的文字摘要、`docs/analysis.md`、`docs/cli-reference.md` 或它们的生成源、JSON 的类型说明一起更新；CHANGELOG 写一句。
- 测试：两种情形、同一要求改紧、`for` 里重复的 `keep`、多楼层、`stacked` 这类没有数值的。旋转镜像结论相同。预算上限不改，写明 `npm run size:embed` 三个数字。AF123 的分支里有这两种情形的材料，那边的测试由它自己改，不要动。

<a id="rm9-749"></a>

### RM9.749 · 屋顶：合法坡度被拒，天窗跨在屋谷上，内墙重叠仍出吊顶 — `done`（#2727） · 未估 · 依赖无

复现见[找错第 21 轮](https://github.com/ChanMeng666/archlang/blob/30d8f5a68/REPORT.md)。

- S1（`src/elements/roof.ts` 的 `planesOf`）：吊顶是否高过屋面，不能拿「最薄的檐」配「最长的内跨」去比，那个平面不存在。有各边自己的面时（`deriveEdgeFaces`），逐面比：吊顶的每个角点都低于实际屋面。算不出各边面的，按现在的办法。仍要拒绝的一个都不能放过：用密采样对照随机 L、T 形。
- V1（`src/elements/roof-window.ts`）：窗洞跨过两片屋面相接算出来的谷线或脊线（`roofValleys`、`meetRoofs`）时，照文档报 `E_ROOF_WINDOW_FACE`。窗边正好贴着谷线不算跨。求谷线的工作量先记账，没有天窗的图不多算；`src/analyze/roof-valleys.ts` 里「天窗只读声明的面」那句说明同步。
- R1（`src/elements/roof-edges.ts` 约 444 行）：叉积与零的精确比较改成按边长归一的容差；坐标平移 0.3 mm 后屋脊字段仍在。
- C1（`src/elements/roof.ts`）：一圈闭合的墙内墙面互相越过时，与分段写法一样报 `E_ROOF_CEILING`。
- D1（`src/analyze/carried-roof.ts`、`src/overlays/headroom.ts`）：主屋没写吊顶、老虎窗写了的，提示不能再说「没有吊顶」；老虎窗范围内的净高按它自己的吊顶量（文档说「声明了的吊顶高过上层地面处按吊顶」），范围外仍按屋面上限。

<a id="rm9-750"></a>

### RM9.750 · 命令写回文件：看不懂的字节不许悄悄换掉 — `done`（#2677） · 未估 · 依赖无

复现见[找错第 28 轮](https://github.com/ChanMeng666/archlang/blob/d094a34cb/REPORT.md)。

- F6：`fix --refactor inline-let`、`extract-let` 与 `reroll --write` 读到非 UTF-8 的文件时，把别处的字节换成了问号字符。拒绝写入，用 `transform` 已有的 `invalid-text` 答法。把判断放进 `src/cli/source-hash.ts` 的 `readGuarded` 或 `writeBack` 一处，所有会写回的命令（fmt、fix、finish、repair、reroll、transform、edit、md --in-place）都经过它；逐个命令写测试。带 BOM 的合法 UTF-8 不算坏。只读命令行为不变。
- F5：`transform` 只在数值真的变了才改写那个数字，`0.00` 乘 2 仍是 `0.00`；`rounded` 只数真正改写的；全都没变就不写文件，`changed:false`。

<a id="rm9-751"></a>

### RM9.751 · 两稿对照：没动的说动了，动了的没说 — `done`（#2724） · 未估 · 依赖无

复现见[找错第 28 轮](https://github.com/ChanMeng666/archlang/blob/d094a34cb/REPORT.md)。

- F1（`src/impact.ts` 的 `buildChanges`、`src/diff-report.ts` 的 `groupsOf`）：已经认出是同一间的房间（`matchRooms`），自动编号变了不能再各算一次新增或删除；`diff` 与 `impact` 的行、合计、`unchanged` 三处要对得上，正反两个方向都测。其他种类的元素查一遍有没有同样的错。
- F3（`src/id-deltas.ts` 的 `keyOf`、`src/impact.ts`、`src/lock.ts`）：坐标差不到 1e-6 mm 的算没动，指纹与比较用同一个判断；锁不再被算术误差触发。真的挪 0.001 mm 仍要报。
- F4（`src/impact.ts` 的 `openingDetail`）：门宽变了、中心也挪了，两件事都写出来，锁与 `edit` 的报告跟着有。只变宽的字节不变。
- 第 U1 条：写法从 `on w at 2000` 换成 `on a.top at center`、实际位置没变：锁仍然拦住，文字改成「定位写法变了」，不再说 `re-hosted`；换了墙或换了相连的空间才说 re-hosted。JSON 的枚举若要加值，写进文档与 CHANGELOG。

<a id="rm9-752"></a>

### RM9.752 · 建议的大门开进了别的房间 — `done`（#2668） · 未估 · 依赖无

复现见[找错第 28 轮](https://github.com/ChanMeng666/archlang/blob/d094a34cb/REPORT.md)。

- F2（`src/suggest.ts` 的 `suggestStorey`、`hostWallForEdge`，`src/fix-producers.ts` 的 `projectPointOntoWall`）：建议的位置算出来后，投影必须仍在这间房这条边对着的那一段墙上，门洞整个宽度都要靠着这间房；墙只挡住边的一部分时，在挡住的那部分里另找位置，找不到就不建议。窗的建议走同一条路，一起改。
- 通用的保证：每条建议贴回去再编译，`doors[].between` 必须含它说的那间房。写成测试：全部语料里会给建议的图，加随机折线墙 200 张。这一步只在测试里做，不在产品里多编译一次。

<a id="rm9-753"></a>

### RM9.753 · 演练场：补全改坏源码，几种图上点不回源码 — `done`（#2651） · 未估 · 依赖无

复现见[找错第 30 轮](https://github.com/ChanMeng666/archlang/blob/cc853696e/REPORT.md)。

- F01（`playground/src/arch-completion.ts`）：光标在单词中间时，补全替换整个单词，不只替换到光标处。
- F02（`playground/src/mark-span.ts` 的 `hasImport`）：编号或变量叫 `import` 时不能当成有导入。用解析结果或词法判断真的导入语句，不用文字搜索。
- F07（`playground/src/inspect3d.ts` 的 `source`）：CRLF 的分享链接，位置要先换算成编辑器里的位置，用 `mark-span.ts` 已有的换算。
- F09（`playground/src/inspect-data.ts`）：`strip` 里的房间也要编进索引，两个方向都能找到。其他会包着语句的写法（zone、if、for、level、component）逐个核对。

<a id="rm9-754"></a>

### RM9.754 · 演练场：楼梯能到的楼层、窄屏楼层按钮、键盘 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 30 轮](https://github.com/ChanMeng666/archlang/blob/cc853696e/REPORT.md)。

- F03（`playground/src/describe-panel.ts` 的 `renderAccessGraph`）：楼上没有自己的大门、但楼梯能到时，照画可达的房间与深度，不再劝人加外门；两样都没有时才说没有入口。
- F04（`playground/src/level-switcher.ts`、`playground/src/styles/chrome.css`）：390 px 宽、十层以上时，楼层按钮换行或在自己的框里横向滚动，页面不出现横向滚动；当前楼层始终看得见；3D 视图同样。
- F05（`playground/src/main.ts` 的标签页）：左右方向键在标签之间移动，Home、End 到两头，Tab 离开标签组（只有选中的那个可用 Tab 聚焦）。
- F06（`playground/src/styles/panels.css`）：分享提示的 Dismiss 在窄屏至少 44 × 44 px。
- F08（`playground/src/preview3d.ts` 的 `refuse`、`playground/src/inspect3d.ts`）：没有 3D 模型时 Inspect 不可用。
- D02（`playground/src/describe-panel.ts`、用料表）：空名字的房间用编号，与 `room-facts.ts` 的 `roomName` 用同一个函数。

<a id="rm9-755"></a>

### RM9.755 · 走不走得到：柜子封门、院门通向水面、孤立阳台、过窄的宽度 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 25 轮](https://github.com/ChanMeng666/archlang/blob/2c428a587/REPORT.md)。

- 柜子封死门口（`src/analyze/nav-grid.ts` 的 `buildNav`、`seedCells`、`walkInward`）：从外门起步的格子要在家具腐蚀之后的地面上；从门的内侧往里走，碰到障碍就停，不能跨过去。门口全堵时没有走线，给出 `widestWayInMm: 0` 与 `W_PATH_TOO_NARROW`。从旁边绕得过去的不受影响。
- 院门通向水面（`src/analyze/egress-walk.ts` 的 `openAir`、`src/analyze/access-graph.ts` 的 `unwalkableGroundAt`）：没有房间的院门，朝外那一面是水、上面没有桥面的，不算出口，按已有的 `onto-unwalkable-ground` 记为跳过。
- 孤立阳台上的无门洞口（`src/analyze/storey-walk.ts` 的 `storeyGrounded`、`slabNodes`）：洞口与门按同一条规则判断到不到得了地面，不能顶替楼梯作为到达处；洞口照旧列在这一层。
- 堵住的房间报的最大宽度（`src/analyze/circulation.ts` 的 `measureWaysIn`）：不得大于必经之门的宽度；半径 50 mm 过不去时再试一个点能不能过，能过就不说「一点缝也没有」，文字写「不到 100 mm」一类如实的话。新的扫描先记账。
- 只改文字：`docs/analysis.md` 两处对分开的阳台说法相反，按现状统一（分开的阳台不相通）。

<a id="rm9-756"></a>

### RM9.756 · 高亮的墙要盖住画出来的全长，并看得见写的那条线 — `done`（#2700） · 未估 · 依赖无

- 现在标墙只画到源码里写的两个端点。图上，接着别的墙的那一头会多画半个墙厚，于是转角处的墙看着短了一截。
- 高亮盖住这面墙实际画出来的身体：接着别的墙的端头多出的那一段、转角的斜接都算；没有接任何墙的端头仍停在最后一个点（ADR 0027）。用编译器画墙时同一个判断（`src/geometry.ts` 的 `capReach`、`src/geometry/free-ends.ts` 一带），不在演练场里另写一套；两个端头分开算。`playground/src/wall-paths.ts` 给出结果，`wall-overlay.ts` 只管画。
- 高亮上面再画一条细的中线，两头和每个转折点各一个小圆点，标出源码里写的坐标。这样两面墙差 3 cm 时一眼看得出：两个圆点不在一起。线宽按屏幕像素，缩放时不变粗；浅色主题下对比够；不拦点击。
- 点选（`wallAt`）仍与图上画的墨迹一致：现在靠「方头」补的那段改用同一份身体。点中房间标签引线的规则在 RM9.725 里改，不要动。
- 测试：issue 2607 里那张图（aussenflur 高亮到外墙外表面，圆点停在 7160；flurbad 从 720 起，另一头停在 2900）；没接墙的端头、斜角、弧墙、闭合的一圈、拆除墙、旋转镜像的组件；一处 e2e 截图对照由 CI 跑。

<a id="rm9-757"></a>

### RM9.757 · 设计稿：门窗的位置按「从墙面到洞口近边」写（外部用户，issue 2613 的留言） — `done`（#2672） · 未估 · 依赖无

- 缘由：报告者量的是「从墙到窗的起点」再量「窗宽」。现在每个位置都指洞口中点，他只好写 `at (244cm +36cm +84cm/2) width 84cm`：量到的 244，加半个墙厚，再加半个门宽。
- 至少比较三种写法（例如给现有的 `at … from …` 加一个说明近边的词；另起一个子句；只在编辑器里换算），各写出他的那扇门、一扇窗、一扇 `between` 两个房间的门。选一种并说明理由。
- 从哪里量：墙的净面（不是中线）、房间的边、墙的起点、另一扇洞口的边。墙按中线写和按墙面写（RM9.700 的 `face`）结果都要对；两端各种接法（丁字、转角、厚薄不同、没接墙的端头）各算一例。
- 与现有的 `center`、`from start|end`、`from <room>.<edge>`、`axis`、百分比怎样并存；旧图一个字节不变；没有新的保留字问题。
- 写错时报什么：量的那面墙不存在、有两面都符合、洞口放不下、墙端太近（`E_OPENING_NIB`）。提示里的数字用同一种量法说。
- 弧墙、斜墙、旋转镜像的组件：支持还是明确拒绝。
- 下游：`describe`、`edit`、`repair`、`diff`、LSP、门窗表、尺寸链、`spec.llm.md` 的字数余量（上限不抬，按最新 main 重算）、嵌入页体积的估计。
- 是否要改哪篇 ADR；要改就给出原样可贴的一段，注明须所有者同意。
- 拆成能单独合并的卡，写清先后和每张的证明。

<a id="rm9-758"></a>

### RM9.758 · 把「墙端什么时候多画半个墙厚」讲给第一次写墙的人（外部用户，issue 2607） — `done`（#2662） · 未估 · 依赖无

- 在讲墙的入门处写清（先找到读者第一次学写墙的那几页：`docs-site/guide.md`、`docs-site/start.md`、`docs-site/terms.md`、`docs/common-mistakes.md`，选一处写全，其余各一句加链接）：两条规则各一句；一张图把两种端头并排画出，图上标出写的端点；一句说明为什么（转角和丁字口才不会缺一角）；一句说明怎样判断「接着」（多出的半个墙厚碰到另一面墙就算）。
- 语言参考那一段把这两条提到最前面，细节放后面；说法与 ADR 0027 和 `src/geometry/free-ends.ts` 一致，不改规则。
- 图用编译器自己画的 `.arch`，按仓库已有的配图方式生成，不手画；有替代文字；两条规则各有一条测试或沿用已有的文档围栏检查。
- `docs/common-mistakes.md` 加一条：量到的是墙的内侧，坐标却写在中线上；给出现在的写法。`face` 写法还没发布，不提。

## 找错第 34 至 41 轮与审查留下的卡（2026-12-30）

卡里的编号（S1、F1 等）是各轮报告里的条目。共同要求同上一节：语料的 SVG、`describe()`、`lint()` 不变，真有改变的逐个写明原因；旋转镜像后结论相同；预算上限不改。

<a id="rm9-759"></a>

### RM9.759 · 很深的输入也要按规矩给出诊断 — `done`（#2724） · 未估 · 依赖 AF119

AF119 核对各处遍历有没有深度上限，清单在它的 PR 里。没有上限的，改成循环或加上写明的上限，深的输入也按规矩给出诊断；浅的输入，诊断的条数、位置和次序不变。

<a id="rm9-760"></a>

### RM9.760 · 两段厚度不同的直墙相接，不该盖住真的超出 — `done`（#2815） · 未估 · 依赖 RM9.700

RM9.700 加的 `W_WALL_FACE_OVERRUN` 检查墙端有没有越过另一道墙的远面。两段墙直着相接时它跳过相接的那一头，两段厚度不同就会漏报。改成：对接的那段至少一样厚时才跳过。

<a id="rm9-761"></a>

### RM9.761 · 厚墙围好的卫生间被说成「没围好」（issue 2642） — `done`（#2702） · 未估 · 依赖 RM9.752

- 原因已查明：房间的边算不算有墙，看的是墙的**中线**离边是否在 `tolMm`（200 mm）以内，不看墙有多厚。图里上边那段 450 mm 厚的墙，中线离边 215 mm；右边 660 mm 厚的墙，中线离边 314 mm。两处房间边都落在墙体里面，却都算「没有墙」。右边那条同样错，只是报的是最差的一条。
- 每段墙的容差改为「`tolMm` 与它自己半个厚度，两者取大」，也就是边落在墙体里或贴着墙面都算有墙。薄墙（400 mm 及以下）一条路径都不变。三处一起改：`src/analyze/perimeter-gap.ts` 的 `largestPerimeterGap`（矩形）、`largestPerimeterGapRing`（多边形），`src/analyze/edge-cover.ts` 的 `largestPerimeterGapEdges`（带弧边，直边与弧边都要）；圆房间 `largestPerimeterGapCircle` 的半径差同理，圆心的容差不变。`WallSegment` 自带 `thickness`。浮点边界（房间正好画到墙面）要算有墙：看 `WALL_BODY_SLACK_MM` 怎么用，沿用它。
- `edgeWallCover` 已有按墙体判断的 `body` 参数（`W_BOUNDARY_NO_WALL` 在用）；能共用就共用，但那条规则的结果不许变。
- 反面要守住：厚墙离房间边还有真缝（比半厚多出 200 mm 以上）仍要报；墙只盖住半条边仍要报；与边平行、但不在旁边的厚墙不能算。旋转、镜像、墙的书写次序、英制都测。

<a id="rm9-762"></a>

### RM9.762 · 小数尺寸下，硬约束与面积判定差半个单位就翻面 — `done`（#2722） · 未估 · 依赖 RM9.736

复现见[找错第 23 轮](https://github.com/ChanMeng666/archlang/blob/cd5ffec18/REPORT.md)。

- D：房间平移 0.1 mm，面积判定就翻面。`src/describe/rooms.ts` 由 x + 宽 得到的右边带浮点噪声，`src/intent.ts` 的 `ringAreaMm2` 等再照这个噪声做十进制计算。矩形房间直接用写下的宽 × 高；多边形房间用写下的顶点。`describe()` 的输出逐字节不变。
- F：`src/keep-site.ts` 的 `measureSiteKeeps`、`ratioQ`：覆盖率与容积率先除后乘，正好一半时舍错。改成先按整数格算再除，一次舍入，规则照 ADR 0038。
- G：同处 `d - w.mm` 先丢了半格才舍入：用写下的十进制值相减，再舍入一次。
- H：`src/keep-measure.ts` 的 `readLine`、`measureFixed`：右边、下边由 x + 宽 得出时先带噪声。用原来的两个数一起进十进制相减。
- 每条的期望值用整数或有理数独立算出，不用被测函数；正负两侧、旋转镜像、关网格与开网格都测。报告同一分支的 `report/geometry.mjs`、`report/keeps.mjs` 用原来的种子重跑，写明还剩几张。

<a id="rm9-763"></a>

### RM9.763 · 需求单核对：错误的「不可能」证明，和照做也修不好的建议 — `done`（#2656） · 未估 · 依赖无

复现见[找错第 23 轮](https://github.com/ChanMeng666/archlang/blob/cd5ffec18/REPORT.md)。

- A（最要紧，`src/intent-feasibility.ts` 的 `proveInfeasible`、`conceptsMayOverlap`）：一间房的标签可以同时是「Bedroom Kitchen」，直接调用时不能把两条最低面积相加。直接调用的接口只在能证明两类房间必然不同的情况下才相加；命令行那条路（一间房只算一类）的证明保持不变，用一个参数或两个入口分清，写进注释。
- B：证明的余量比较改用整数格（平方毫米或 0.0001 m²），正好等于余量时不报证明。
- N：证明只对「房间互不重叠」成立时，建议里说清这个条件，不说「怎么改都不行」。
- C（`feedbackForViolation`）：房间多了时说「多了几间，减到几间」，不说「再加一间」。
- J：窗的示范语句补上 `width`；示范语句一律用测试代入真实房间编译一遍，门、窗、洞口都查。
- M：整层没有到达路径时，先建议给这一层一个入口（外门、楼梯、电梯），再说内门。
- K：图没有解析成功时，`rooms: 0` 不得分，列进 `unmeasured`，与总面积那条的做法一致。
- E（`src/repair.ts` 的 `cycleNote`）：来回两个位置时只说「这两步都解不开，请手动移」，不说「无处可放」；不新增搜索。
- 只改文档（`docs/intent.md`），行为不变：L，`rooms` 与 `labels` 两项没有要求时是 1，照实写；`uses kitchen hall` 按现行规则算走道，说明一句；`E_INTENT_NO_SITE` 出现在 `unmet`、不在 `unmeasured`，说明一句。

<a id="rm9-764"></a>

### RM9.764 · 两道弧墙面对面很近时，墙面长度少算一面 — `done`（#2742） · 未估 · 依赖 RM9.741

`src/analyze/quantities.ts:191-199` 把距离小于合并间距的两道同心弧面并成一面，`length_face_mm` 少一面。两面各算各的。

<a id="rm9-765"></a>

### RM9.765 · L 形屋顶上，天窗内衬在剖面正好经过洞边时仍画成打开 — `done`（#2741） · 未估 · 依赖 RM9.747

余下的小屋面有舍入噪声，越过 `sloped-pieces.ts:26` 的 1e-7。上坡方向改从天窗自己的四角算。例子在 `section-wall-joint.test.ts` 的 “Wing” 图上：主墙从 x = 4000 起，主坡 42，翼坡 22，檐高 2553，`roof_window id=rw at (4750,5200) width 680 length 1000`，剖面 x = 5090 与 4410 向西看。

<a id="rm9-766"></a>

### RM9.766 · 需求单里「最多 0 个」的几处含糊 — `done`（#2743） · 未估 · 依赖 RM9.763

同时写了 `rooms` 时，`count {max: 0}` 在有该房间的图上也通过；`windows {max: 0}` 先说去掉再说加上；图解析失败时，相邻与可达应算没量到。

<a id="rm9-767"></a>

### RM9.767 · 多文件的图：几处仍按位置、不按文件比对 — `done`（#2740） · 未估 · 依赖 RM9.740

`src/cli/review.ts:441-443、509`、`src/ir/side-tables.ts:96-107`、`src/ir/checks.ts:188-195`、`packages/mcp/src/tools.ts:1643-1649`；`test/workspace-seams.test.ts` 的对照表补 `isEntry`（RM9.740 新加的）与文件别名。

<a id="rm9-768"></a>

### RM9.768 · 有弧边的房间：很近的直边仍被并掉 — `done`（#2742） · 未估 · 依赖 RM9.741

例：`polygon (0,-100.00005) (6000,-100.00005) arc (6000,3000) radius 4000 cw (0,3000) arc (0,-100.00005) radius 4000 cw`，墙厚 200、从 (0,0) 到 (6000,0)，净周长应为 30,767，现在 24,767。圆形房间离墙面不到 0.015 mm 时同理。

<a id="rm9-769"></a>

### RM9.769 · 算式里类型不对时，指到那一个操作数 — `done`（#2807） · 未估 · 依赖 RM9.746

`1 + "2"` 与 `sqrt("4")` 应指到字符串；标点落在 emoji 上时，要盖住整个字符。

<a id="rm9-770"></a>

### RM9.770 · 修一处时，别处写下的数被舍入，图悄悄变了 — `done`（#2703） · 未估 · 依赖无

复现见[找错第 37 轮](https://github.com/ChanMeng666/archlang/blob/8c671aedd/REPORT.md)、[找错第 41 轮](https://github.com/ChanMeng666/archlang/blob/c460a2685/REPORT.md)。

- 规则：改写源码的命令只许动它要改的那几个字，别处写下的数一个字都不变；自己算出来的数才按现在的规矩舍入。
- R1a：`repair` 整张重印时按三位小数舍入（`src/repair.ts` 的 `repairPass`，`src/format.ts` 的 `checkedPlan`、`sameTree`）：`if 0.0004 > 0` 变成 `if 0 > 0`，房间没了，还报成功。整张重印时原有的数逐字保留（`fmt` 已有不丢精度的路，用同一条）；读回来比对时也不许按三位小数放过原有的数。
- R1b：把离墙的门接到墙上时（`src/fix-producers.ts` 的 `offWallFix`、`emitOpening`），宽 `1/0.00125` 被印成 `1 / 0.001`，门从 800 变成 1000。没改的子句一律照抄源码原文，不重新印。
- F5：`src/datum.ts` 的 `resolveOpeningHeights` 给的机器修复写出 `1e-7`。所有往源码里写数的地方都走同一个不出指数、不丢精度的写法；写不出就不给修复。
- 同类查找：凡用 `exprToSource`、`numLiteral`、`literalPrinter`、`fmtSource` 重印用户原文的地方（`fix`、`suggest`、`edit`、`transform`、`finish`、`reroll`、`extract-let`、`inline-let`、`relative-room`、plan JSON），在提交说明里逐个写明会不会改到没打算改的数。
- 守则测试：随机计划里的数带很多位小数、除法、极小值，跑每个改写命令，除被改的那几处外，源码词元逐个相同，`describe()` 里不相干的元素逐字节相同。

<a id="rm9-771"></a>

### RM9.771 · 机器修复：不许缩短合法的门，不许带来新的错误，不许丢注释 — `done`（#2727） · 未估 · 依赖无

复现见[找错第 41 轮](https://github.com/ChanMeng666/archlang/blob/c460a2685/REPORT.md)。

- F1：门接墙的位置写错时，宿主墙没定下来，高度就按计划默认值判，另给一条「太高」的机器修复，把合法的 3500 门高改成 3000。位置有错、但墙是写明的，就用那面墙的高度；墙定不下来就不给高度的结论。涉及 `src/attach.ts`（`resolveAttachment`、`attachPosFix`）与 `src/datum.ts`（`hostWallHeight`、`resolveOpeningHeights`）。反过来的例子（墙高 1800）：改位置会换来一条新错误，这种不标成可自动套用。
- F2：改弧半径后推拉门变成不能放在弧墙上（`src/elements/wall.ts` 的 `resolveArcs`）。墙上有这种门时，这条修复不标成可自动套用。
- 命令行的守卫（`src/cli/commands-author.ts` 的 `cmdFix`）现在只比错误条数。同一条修复触到的元素上出现了新的错误代号时，退回这一步并写明；原来就有、被挡住才露出来的错误不算（ADR 0011 第 4 节允许），两种各一条测试。ADR 不改。
- F3：被换掉的区间里有注释，而换上去的文字里没有时，注释要逐字留住，留不住就不标成可自动套用。`src/elements/dim.ts` 的 `emitSwapped`、`src/lint-fix-producers.ts` 的 `dimSwapFix`、`pocketRunFix`、`src/datum.ts`、`src/attach.ts` 都有。最好在出修复的共同出口查一次，别每处各写一份。`src/while-fix.ts` 与 `src/reroll.ts` 归 RM9.744，不在本卡。
- F4：`src/lint/rules/alias-match.ts` 插入 ` uses entry` 时后面紧跟下一条语句，会粘成一个词。按后一个字符决定要不要补空格；其他往语句末尾插入的修复一并查。
- C3：文件末尾没有换行时，`src/unified-diff.ts` 的差异套不上去，补 `\ No newline at end of file` 标记，用 `git apply --check` 证明。C4：`fix - --json` 没写任何东西却报 `wrote:true`，改成 `false`。

<a id="rm9-772"></a>

### RM9.772 · repair：门扇还被挡着却说没事可修；有 import 就不修；预览与写入的换行不同 — `done`（#2703） · 未估 · 依赖无

复现见[找错第 41 轮](https://github.com/ChanMeng666/archlang/blob/c460a2685/REPORT.md)。

- R1：没写 `grid` 时，桌子挡住门扇，`repair` 说「没有要修的」。`src/repair.ts` 的 `computeSwingPush` 没有网格就返回空，`nextFix` 当成没挡。没有网格时用 1 mm 的步子（或解析算出刚好让开的距离）给出移动；算不出就写进 `unresolved`，决不说没事。
- C1：文件有合法的 `import` 时也要能修：`repair()` 收一个可选的 World，命令行传文件系统的那个。
- 搜索的工作量有上限。
- C2：`repair --json` 给的文本与真正写进文件的换行符不同，散列也不同。两条路用同一个出口（`src/diagnostics.ts` 的 `sourceReprint`）。
- 套用之后再查一遍：`changed:false` 且 `unresolved` 为空时，`W_SWING_OBSTRUCTED`、`W_FURNITURE_WALL_COLLISION` 等 `repair` 自称能处理的警告必须一条不剩，做成随机守则测试。

<a id="rm9-773"></a>

### RM9.773 · suggest：给的门窗太高、墙名有歧义、绕开卧室的门仍通向卧室 — `done`（#2752） · 未估 · 依赖 RM9.752、RM9.761

复现见[找错第 41 轮](https://github.com/ChanMeng666/archlang/blob/c460a2685/REPORT.md)。

- S1：建议的门窗高过墙（`src/suggest.ts` 的 `suggestStorey`、`composeOpening`）。放得下就写明 `head`，放不下就不建议。
- S2：写的墙编号正好和墙的类别同名时，`on partition` 指到两面墙。只有唯一指到那面墙时才用名字，否则用类别或坐标；判断用 `src/attach.ts` 的同一个函数。
- S3：建议里说通向 a，门却开在 b 对面。候选位置只在两个房间真正相接的那一段里找（用不可达房间那条路已有的 `neighbourRunsOnEdge`）。
- 每条建议在给出之前，按贴进去之后的样子查：能编译、两侧房间就是说的那两个、那条警告没了。查不起就不给。
- 守则测试：随机图上每条建议贴进去，上面三条都成立。

<a id="rm9-774"></a>

### RM9.774 · fmt：注释跟错了语句，写错的设置被悄悄抹掉 — `done`（#2741） · 未估 · 依赖无

复现见[找错第 37 轮](https://github.com/ChanMeng666/archlang/blob/8c671aedd/REPORT.md)。

- 全在 `src/format.ts`。
- F1：写在一个表达式中间的注释跑到前一条语句后面（`weaveSlots`）。它属于它所在的那条语句。
- F2：`let a=1 north up # N` 的注释留在 `let` 后面，应跟着 `north up`。查所有被提到前面印的设置。
- F3：右括号之后的注释被搬进括号里。应留在右括号之后；多行的也一样。
- F4：墙的两个点之间的空行没了，有注释时却留着。两种情形一致，留一行。
- F6：`north up north down`、`theme { foo: "x" }`、`style wall { strok: "x" }` 格式化后，重复的和写错名字的被抹掉，对应的警告也没了。逐字保留；留不住就拒绝格式化并说明，像已有的拒绝那样。
- 守则测试：随机计划加随机注释、空行、重复设置、写错的键，格式化两次等于一次，注释按「前一个词元」归属不变，诊断的代号多重集不变。

<a id="rm9-775"></a>

### RM9.775 · JSON 来回、Markdown 与缩放：悄悄丢掉的东西 — `done`（#2708） · 未估 · 依赖无

复现见[找错第 37 轮](https://github.com/ChanMeng666/archlang/blob/8c671aedd/REPORT.md)。

- J1：写明的 `north up` 经 plan JSON 来回后没了，制图阶段又来问北向（`src/plan-json/to-json.ts` 的 `resolvedToJson`、`northIsDefault`，`src/plan-json/emit.ts`）。写了就带上。旧的 JSON 仍能读，结果不变；schema 有变就重新生成并写进 CHANGELOG。
- J2：读 plan JSON 时，类型对、图用不上的字段要报 `W_JSON_IGNORED_FIELD`（`src/plan-json/from-json.ts` 的 `validateOpening`、`validateFurniture`、`validateWall`）。四个例子之外把每种元素的每个字段过一遍，列成表。
- M1：`md --in-place` 遇到只用回车换行的文件报成功却一块也没处理（`src/cli/commands-render.ts` 的 `mdInPlace`、`src/markdown.ts` 的 `extractArchBlocks`）。按三种换行都认，写回时保持原来的换行。
- T1：`transform --scale` 对带单位的、负的、按点写的门窗位置不给「没写在网格上」的余量（`src/cli/transform-check.ts` 的 `compareScaled`、`writtenAt`、`plain`、`wroteOffGrid`）。按数值判断，不按写法；两个坐标分开判。
- T2：网格是 0.5 或 2.5 时，写出来的数被舍到整毫米（`src/cli/transform.ts` 的 `scaleSource`）。写成能精确落在网格上的位数。

<a id="rm9-776"></a>

### RM9.776 · 净宽标注：圆形建筑与开口边的三处 — `done`（#2815） · 未估 · 依赖 RM9.737

圆形建筑里的直隔墙仍标 6000，应为 6200；`dim clear` 在开口边会借用旁边墙的端点；`inline:curve-call-outs` 的 3850.5 停在房间边，没到墙面。

<a id="rm9-777"></a>

### RM9.777 · 被挡住一部分的大门：量出真正剩下的宽度 — `done`（#2824） · 未估 · 依赖 RM9.755

剩 550 mm 时应提醒；楼梯封住大门时要说明；唯一的院门通向水面时，通路与疏散的说法要一致。

<a id="rm9-778"></a>

### RM9.778 · 编辑器：改名多改了别的楼层，补全给了不能用的词 — `done`（#2724） · 未估 · 依赖无

复现见[找错第 35 轮](https://github.com/ChanMeng666/archlang/blob/3fd17c3c5/REPORT.md)。

- F01：组件里的变量属于叫它的那一层。只有第 1 层叫了组件时，跳转和改名不许碰第 0 层同名的变量（`src/lsp-scope.ts` 的 `resolveNames`，`src/lsp.ts` 的 `definition`、`renameBinding`）。
- F07、F08、F10：字符串 `{…}` 里已能认出的编号也能跳转和改名；没写完的行不许跳到后面才定义的名字；右括号之后不再给组件的参数。
- F02、F03、F09、F06、F12：`against` 后换行时仍给房间并保留 `.top`；永远不成立的 `if false` 里的房间不给；变量叫 `furniture` 时下一行不当作家具名；`{…}` 里的注释不给补全；`strip`、`zone` 语句的补全与悬停说明补上。
- F04、F05：混合换行时的行号与跳转一致；房间编号叫 `abs` 时悬停不说它是函数。

<a id="rm9-779"></a>

### RM9.779 · MCP 与命令行：拼错的锁被悄悄忽略，连自己的要求被放过 — `done`（#2746） · 未估 · 依赖无

复现见[找错第 36 轮](https://github.com/ChanMeng666/archlang/blob/124bd1a8a/REPORT.md)。

- G2：顶层参数名和认识的只差一点（按命令行「did you mean」的同一个函数）时，拒绝，`error_kind:"arguments"`，写明应为什么；其他多出来的键照常执行，在结果里列出 `ignored_arguments`。18 个工具一处实现，别每个写一遍。发布的 schema 若因此变了，重新生成并写进 CHANGELOG。
- **G2 的漏检回归。** 用 [两房稿](#rm9-802) 作 `source`。在 stdio 和本地 Worker 分别经 `tools/list`、`tools/call` 核对服务端实际收到的键和解析后的键。曾实测 stdio 把 `intents: {rooms: 99}` 丢掉，回复与没传要求完全相同。近似误写 `intents` 必须按 G2 拒绝并提示 `intent`。正确的 `intent: {rooms: 99}` 必须检查一项且失败，改成 2 才通过。嵌套的 `roomz` 仍指明错键。省略约定和合法请求元数据照旧。对 `describe` 传 `facts: "walls"` 时也按 G2 处理，不能无提示地只给普通摘要。另测一个不相近的多余键，确认 `ignored_arguments` 列出键名且不回显值。不要只在参数已被剥除的处理器里测，不借此开放墙线。
- C7：命令行与 MCP 一致，拆分之后一个名字也没有就按用法错误退出（3）。
- G1：`graph` 里两端解析到同一个房间的连接，判失败并写明原因（`src/plan-json/check-graph.ts` 的 `checkGraph`）。
- G3：`schedule_fixtures` 按房间过滤时计入 `scope.omitted`。G4：越过末尾的位置按末尾算，MCP 与命令行一处改。
- C1：`accessible` 对 txt、png 不起作用时照文档拒绝，命令行同样处理。C2、C3、C5、C6 照报告改说明或补字段。

<a id="rm9-780"></a>

### RM9.780 · 楼梯与电梯：平台穿墙、楼板没开洞、换乘判错却不报 — `done`（#2724） · 未估 · 依赖无

复现见[找错第 40 轮](https://github.com/ChanMeng666/archlang/blob/31c462ac3/REPORT.md)。

- turn：低于平台的门洞不该把平台高度上的墙也抹掉。`src/lint/stair-facts.ts` 的 `wallBodies` 切洞时带上洞的高度，`landingBlock` 按平台标高判断。
- return：第一次到达的房间不是「折返」。`src/vertical-links.ts` 的 `arrivalRuns` 用 `cutAt` 把整层切掉了，改成只排除真的走过的那个房间；`egress`、`reachable_levels`、`circulation.rooms` 三处说法一致，加一条测试互相核对。
- probe：`src/lint/rules/stairs.ts` 的 `arrivesUnderFloor` 只探三个点。换成沿整个宽度求区间（房间轮廓与那条线的交段），不加密探点。
- wide：下一段比上一层画的宽时，平台按到达的那一段的宽算（`landingsOf`、`stairHeadVoid.check`）。
- edge：`src/lift-sides.ts` 的 `hasFloor` 只探 1 与 600 两处。同样换成求区间：整个 600 深、600 宽的地方都有楼板才算。
- 都要在旋转、镜像下成立。先付步数再求交；工作量用计数写明上限。会多出的警告逐张列出（语料里若有）。

<a id="rm9-781"></a>

### RM9.781 · 楼梯、扶梯、竖井的提示照做没用或指错层 — `done`（#2746） · 未估 · 依赖 RM9.780

复现见[找错第 40 轮](https://github.com/ChanMeng666/archlang/blob/31c462ac3/REPORT.md)。

- near：两个洞时报最近的，与书写次序无关；两个都要处理才行时都写出来。
- entry：三站扶梯时指出第一段走不通的那一层，不说「站在走不到的房间里」。
- mismatch：范围一样而种类或方向不同时，提示就说改种类或方向，不再把同样的数写两遍。
- counts：改踏步的提示要连上层写明的踏步数一起改，照做之后没有新警告；做不到就写明要改哪几处。
- car：给 `elevator` 的提示不许用它不接受的写法。
- 守则测试：随机竖向计划上，每条能照抄的提示贴进去，那条警告消失且没有新的警告。

<a id="rm9-782"></a>

### RM9.782 · 三维：楼板洞互相堵住，窗顶高 1 毫米整扇窗消失，转角重复生成墙体 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 39 轮](https://github.com/ChanMeng666/archlang/blob/498092189/REPORT.md)。

- 全在 `packages/archlang-3d`，读 `.claude/rules/archlang-3d.md`。核心不改。
- S1：非矩形楼板上两个不相接的洞互相堵住，结果随书写次序变（`mesh/slab.ts` 的 `voidPieces` 把外接矩形当成占用）。按洞的真实形状判断。
- W3：转角成对的窗，下墙与过梁在转角处只生成一次。
- W2：窗顶被楼板截短时也走「窄窗缩边框」那条路，不删整扇窗。
- W1：弧墙上的窗框不突出墙面。
- F1：地面抬高时家具跟着抬。

<a id="rm9-783"></a>

### RM9.783 · `md -o`：不合法的文字编码也要拒绝 — `done`（#2743） · 未估 · 依赖 RM9.750

默认的 `.out.md` 同样处理；预览写明 `lossless: false`；`relative-room` 在预演里也给 `invalid-text`；`lets.scaled` 只列真改过的名字。

<a id="rm9-784"></a>

### RM9.784 · 弧墙接直墙处的门铰链离开门框，以及四处导出差别 — `done`（#2722） · 未估 · 依赖无

复现见[找错第 34 轮](https://github.com/ChanMeng666/archlang/blob/48d00c5b6/REPORT.md)。

- G1：门开在弧墙与直墙相接处时，墙洞顺着相邻的直墙切，门扇和铰链却仍按整圆算，离门框 100 mm。`src/geometry.ts` 的 `arcCutJambs`、`doorSwing`、`doorLeaves` 与 `src/geometry/band.ts` 的 `openingCut` 用同一组门框端点。所有依赖门扇范围的检查（挡住、净宽、双扇、家具）跟着一起对；单纯在一个圆上的门逐字节不变。
- D1：`--overlay circulation` 的虚线在 DXF 里变成实线（`src/overlays/circulation.ts` 给出线型，`src/export/dxf.ts` 照用）。
- D2：一个房间的扩展数据超过 16 KB 时，按整个对象的上限截断并报告丢了什么，不写坏文件（`src/export/dxf.ts` 的 `roomArea`）。
- F1：有图幅而内容超出时，PDF 页也不许超过 14,400 点（`src/export/pdf.ts` 的 `MAX_PAGE_PT`）；做法与没有图幅那条一致，并在警告里说比例变了。
- F2：线宽为 0 时 PDF 不画线（现在画成一根发丝线）。
- 投影图（V1）已冻结，不动。DXF 视口（U1）维持现状。

<a id="rm9-785"></a>

### RM9.785 · 面积：扣掉墙体之后的正好一半，八个方向要一致 — `done`（#2744） · 未估 · 依赖 RM9.736

例：房间 (0,0) (3300,0) (0,4400)、墙厚 100，`describe()` 的 `net_area_m2` 应为 6.62。另有 `src/diff-roofs.ts`（3.21 印成 3.2）、`src/cli/transform.ts`、`src/geometry/band.ts`、`src/analyze/room-union.ts`，与 `src/intent.ts` 用同一个算法。围不满的提示遇到斜边的 `void` 时，也写出它的名字。

另外两处来自 #2678 的审查：

- 两间房重叠时，各行与合计差 0.01：`grid 0`、`schedule rooms`，两间都是 `polygon (100.4,0) (2101.2,0) (2101.2,6250) (100.4,6250)`，每行 12.51，`totals.floor_area_m2` 却是 12.5。写成矩形 `at (100.4,0) size 2000.8x6250` 也要一起测。
- `docs/adr/0027-net-internal-area.md` 说直边房间的面积按「相对第一个顶点的乘积」算，现在只有不在网格上的和带弧边的房间才这样。改准这句说明；裁定本身不动。

<a id="rm9-786"></a>

### RM9.786 · 文档与提示里照做不成的地方 — `done`（#2747） · 未估 · 依赖无

复现见[找错第 38 轮](https://github.com/ChanMeng666/archlang/blob/8d6066a0a/REPORT.md)。

- M1、M5、M6、M7、L2、L3、L5、L6、L7、L8、L9、L10：照实际行为改文档、`explain` 与命令帮助的文字，每种说法的所有副本一起改（语言参考、`spec.llm.md`、错误目录、命令帮助、站点页面）。
- M2：`height` 写在 `level` 里时，仍是 `E_PARSE`，提示写明应写在 `level` 那一行上；文档改准。
- M3：写明墙名之后，三条「没落在墙上」的警告仍在。行为由 RM9.682 改；本卡只核对它没改到的那几处文字。
- M4：文法写明只有 `window` 能省 `at`；`E_INTENT_NOT_ADJACENT` 的例子改成能照抄的 `door between a and b at center width 900`。
- L1：索引里「依赖」一列的链接少了 `cards.md`，点开停在索引页（`scripts/gen-roadmap-index.ts` 的 `renderCardsIndex`）。
- M8：剩下所有把 UTF-16 位置说成「byte」的地方一起改；`src/` 注释里的也改；ADR 与旧计划不动。

<a id="rm9-787"></a>

### RM9.787 · 厚墙：其余几处仍用旧的取样距离 — `done`（#2743） · 未估 · 依赖 RM9.743

`connector-checks.ts` 的两处提示、`door.ts`、`window.ts`、`src/site.ts`、`opening-schedule.ts`；文档写明拆除的厚墙怎么算。

<a id="rm9-788"></a>

### RM9.788 · 逐字节对照表：一次列出全部不同的行 — `done`（#2741） · 未估 · 依赖无

例如 `test/intent-all-storeys.test.ts` 现在停在第一处不同，要跑几轮才知道有几处。改成全部比完，列出旧值与新值。

<a id="rm9-789"></a>

### RM9.789 · 弧墙：门前空位、门头和粘贴的提示仍按弦算 — `done`（#2747） · 未估 · 依赖 RM9.742

`src/geometry/door-rects.ts:29`、`src/lint/rules/opening-head.ts:441`、`src/lint/fixture-paste.ts:341`；跨接头的门；`src/geometry/wall-intrusion.ts`（RM9.742 的新代码）里几段剩余各算各的深度；补镜像与圆心非整数的深度测试。

<a id="rm9-790"></a>

### RM9.790 · 厚墙：落在房间里的点不算室外；深凸窗的加窗建议 — `done`（#2743） · 未估 · 依赖 RM9.743

例一：`wall id=w exterior thickness 1000 { (0,0) (6000,0) }`，a 在 (0,500)、b 在 (0,-3510)，都是 6000x3000，门在 3000：疏散把通向 b 的门当出口。例二：同厚的弧墙 `(1200,3000) arc (4800,3000) radius 3000 cw`，living 在 (1200,3000)、3600x3000，不再得到加窗建议。弧上两段一样长时，「先写的算」也要成立。

<a id="rm9-791"></a>

### RM9.791 · 洁具放在没写成卫生间的房间里，要提醒 — `parked`（等误报的数） · 未估 · 依赖 AF116

马桶、淋浴或浴缸所在的房间没有写成 `bath` 或 `wc`：图自己就矛盾，现在一声不响。先量误报，再定默认开不开。与 PS2.30 一起看。

<a id="rm9-792"></a>

### RM9.792 · 墙围好、家具摆好，却一个房间都没写 — `parked`（等误报的数） · 未估 · 依赖 AF116

按房间做的检查这时全部不响。给一条提示；先量误报，早期草图常是这样。

<a id="rm9-793"></a>

### RM9.793 · 写错的墙名、房间名，给出最接近的那个 — `done`（#2815） · 未估 · 依赖无

`E_ATTACH_WALL_REF`（`src/attach.ts:513-525`）与 `E_FURN_ROOM`（`src/ir/checks.ts:626-631`）现在只说找不到。

<a id="rm9-794"></a>

### RM9.794 · repair：两层楼里的同一件家具，挪了又说没动 — `done`（#2744） · 未估 · 依赖 RM9.772

```arch
plan "P" {
  units mm
  component body() {
    wall id=w_shell exterior thickness 100 { (0,0) (4000,0) (4000,2000) (0,2000) close }
    wall id=w_v1 partition thickness 80 { (2000,0) (2000,2000) }
    room id=r0 at (0,0) size 2000x2000
    room id=r1 at (2000,0) size 2000x2000
    furniture id=f0 wc at (1632,0) size 800x600
    furniture id=f1 wc in r1 centered size 1200x1000
    furniture id=f2 wc at (1275,800) size 1500x400
  }
  level 0 {
    place body() as g at (0,0)
    wall id=own partition thickness 100 { (100,0) (100,4000) }
  }
  level 1 { place body() as h at (0,0) mirror x }
}
```

- 现在：`changes` 说 `h.f1` 从 (-3600,500) 挪到 (-3950,500)，成稿里也确实挪了；`unresolved` 又说 `h.f1`「its position is left as written」。前几轮的拒绝在后面一轮改成功后没有收回。
- 要做：`src/repair.ts` 里跨轮汇总时，后来真的挪了的那件，撤掉它早先的拒绝；仍有别的原因没解决的，理由要照最后的位置写。旋转（`kind: rotated`）同样处理。
- 验收：上图写成固定测试，先红后绿；`test/fuzz.test.ts` 的 “drawn on two storeys” 一条用 seed 919702891 跑过，再跑 20 个新 seed；不放宽断言。`repair` 对语料的成稿逐字节不变，只有自相矛盾的那条报告会少。
- 和 RM9.772 改同一个文件：等它合并后再开始。

<a id="rm9-795"></a>

### RM9.795 · 只有两个角的弧边房间：说明和叫法要跟上 — `done`（#2741） · 未估 · 依赖 RM9.741

RM9.741 之后，两个角加弧边也能围成房间，两处还照三个角说：

- `E_ROOM_POLY_DEGENERATE` 的标题与修法（`src/error-catalog/rooms.ts`、`src/error-catalog-fixes.ts`）仍要求至少三个有效的角。对 `polygon (-1000,0) arc (1000,0) radius 1000 cw arc (-1000,0) radius 1000 ccw`，`explain` 叫人补第三个角，真正的毛病是面积为零。按直边、弧边分开写；`docs/error-codes.md` 由脚本生成。
- `src/naming.ts` 的 `nameableOf` 只看角的个数，把 `polygon (0,0) arc (6000,400) radius 100000 cw` 当成矩形，说成 6 × 0.4 m，而 `area_m2` 是 0.18。改按有没有弧边判断；同类判断（`poly.length >= 3`）在全仓查一遍。
- 语料的输出逐字节不变。

<a id="rm9-796"></a>

### RM9.796 · 设计稿：同一层里各房间的地面可以高低不同（外部用户，issue 2693） — `done`（[#2733](https://github.com/ChanMeng666/archlang/pull/2733)） · 依赖无；`[语法]`

luhtfiimanal 写的[设计稿](design/room-floor-offset.md)已定稿，评审改动列在稿末。写法是 `room … floor_offset <mm>` 与通道上的 `steps risers <n> going <mm>`（2 到 64 级）；第一版的平面图不画任何新东西（[RM-D475](rulings.md#rm-d475)）。实施分三步，由他先做：

1. 房间的写法、检查与 `describe()` 里的事实；定下两个房间重叠时以哪个地面为准。
2. 通道上的台阶、通行图与 lint。
3. 3D。

核心包的下载大小有上限，每一步合入前按当天的 `main` 量 `size:embed`。

<a id="rm9-797"></a>

### RM9.797 · 近边写法第一步：在一段直墙上量到洞口近边的纯函数（外部用户，issue 2613） — `done`（#2709） · 未估 · 依赖无

按[设计稿](design/opening-by-near-edge.md) § Independently mergeable cards 的 A。只加纯函数和测试，不加语法，不接进编译，所以三个体积数字不变。稿中 A 行列出的每一种情形各一条测试；去掉换算到墙面的那一步，中线对照必须失败。

<a id="rm9-798"></a>

### RM9.798 · `[语法]` 近边写法第二步：`at <长度> from … to jamb`（外部用户，issue 2613） — `done`（#2742） · 未估 · 依赖 RM9.797

稿中的 B 与 B (continued)：[ADR 0028](../../adr/0028-rooms-primary-derived-walls.md) § 5 的修订（所有者已同意，[RM-D475](rulings.md#rm-d475)）随本卡的 PR 落地，最后一段留给 RM9.799。写法可选，已有的图逐字节不变。`spec.llm.md` 先按稿里两处删减腾位，上限不抬；体积不够就等瘦身卡。不必等 RM9.700：先合入时，在本卡里钉住「不加载」的几种情形，RM9.700 接入时再收窄（见稿）。

<a id="rm9-799"></a>

### RM9.799 · `[语法]` 近边写法第三步：从已放好的门窗量起（外部用户，issue 2613） — `done`（#2806） · 未估 · 依赖 RM9.798

稿中的 C：第二行语法和 ADR 的最后一段。放置次序表的每一格各测两种书写次序。

<a id="rm9-800"></a>

### RM9.800 · 近边写法第四步：把实测的那所房子钉成测试（外部用户，issue 2613） — `done`（#2799） · 未估 · 依赖 RM9.798、RM9.700

稿中的 D：两种外墙写法与两种厨房读法，都和写明中点的对照图比。合入并发版后在 issue 2613 告诉报告者。

## 从改图和核对结果里发现的缺口（2026-12-30）

[取卡顺序与触发条件](v3.md#audit-cases)。同一批的 MCP 顶层参数误写归 [RM9.779](#rm9-779) 的 G2。以下使用合成输入。改图、方位、楼梯和 MCP 的复现版本为 [62640ea9a](https://github.com/ChanMeng666/archlang/commit/62640ea9aa81815cc47bacb2db24495ae0bbd8df)。先在开工时的主线重放，若已有修复，附能覆盖本例的测试和合并记录即可核销。

<a id="rm9-801"></a>

### RM9.801 · 删除第一次组件调用后，改图报告把后一张床的位移算给了前一张 — `done`（#2800） · P1 · 未估 · 依赖无

[RM9.289](#rm9-289) 第三项只记了限制。这里要判断两件家具是否同一件。[RM9.751](#rm9-751) F1 核对认出对象以后的计数，[RM9.794](#rm9-794) 管多轮修复的旧消息。

```text
plan "P" {
  units mm
  let w = 5000
  component wing(x) {
    furniture bed at (x,0) size 1500x2000
  }
  wing(0)
  wing(w)
}
```

**复现。** 另存一稿，删掉 `wing(0)` 一行，把 `w` 改成 5200。跑 `archlang impact after.arch --against before.arch --json`。现在报删掉 `bed_2`、`bed_1` 右移 5200 mm。命名对照把原稿的两次调用改成下面两行，再删 a、改 w。应删掉 `a.bed_1`，`b.bed_1` 右移 200 mm。

```text
place wing(0) as a at (0,0)
place wing(w) as b at (0,0)
```

**交付。** 在 `src/impact.ts` 的 `alignFurniture` 和相应用例中复查同一语句多次展开的身份。能唯一追溯到保留的调用才报 200 mm。证据不足时分列删除和新增，明确不能认定移位。禁止仅凭展开次序、自动编号或最近距离配对。

**验收。** 两稿正反向都查，文本与 JSON 的对象、位移和合计一致。再测循环拆分、同款重叠、删旧添新和跨层同名。歧义不能报确定移动，唯一可辨的移动不能漏。核对相同输入的自动编号、SVG、`describe()` 和 `lint()` 不动。不增语法，不改实例命名，不放宽预算。同步更新 [已知限制](../../analysis.md) 中仍适用的部分。

<a id="rm9-802"></a>

### RM9.802 · 卧室和书房互换后，按原要求核对哪间在东侧 — `todo` · P2 · 未估 · 依赖 AF36、RM9.689

**复现。** 以下两房稿也供 [RM9.779](#rm9-779) 和 [RM9.804](#rm9-804) 单独使用。只交换 b 与 s 的起点 x，保留门窗和标签。用两稿各跑一次 `archlang validate plan.arch --intent intent.json --json`。

```text
plan "P" {
  units mm
  north up
  room id=b at (4000,0) size 4000x3000 label "Bedroom"
  room id=s at (0,0) size 4000x3000 label "Study"
  walls from rooms exterior 200 partition 100
  door between b and s at center width 900 swing into b
  door on s.bottom at center width 900 swing into s
  window on b.top at center width 1200
}
```

```json
{
  "rooms": 2,
  "roomsInclude": [
    {"concept":"bedroom","count":{"min":1,"max":1},"areaM2":{"min":10,"max":12,"source":"10–12 m²"}},
    {"concept":"study","count":{"min":1,"max":1},"areaM2":{"min":10,"max":12,"source":"10–12 m²"}}
  ],
  "adjacency":{"requiredEdges":{"bedroom":["study"]},"source":"door"}
}
```

两稿都过 6 项，`coverage` 仍为 `unknown`。两稿的卧室都有朝北的窗，窗朝向检查分不出卧室在哪一侧。原要求另有一句「卧室整间在书房东侧，可共墙」，单独留在宿主，不能让改稿者改写它。当前 `roomsInclude` 不接受 `eastOf`。

**交付与验收。** 按 [AF36](#af36) 做离线样例、可重跑的核对脚本和逐项结果。用公开的房间几何，先将图面方向按 `north` 换成地理方向，再比较完整房间边界在东西轴上的投影。卧室最西端与书房最东端重合或在其以东才满足，不拿中心点代替。原稿满足，交换后仅此项违反。补转向、投影重叠、凹形、同名不同层和对象缺失的对照，身份或方向无法确定时列未核实。结果指明楼层、两对象和使用的方向依据。

现有接口够用就保留宿主示例。缺事实时列最小缺口和反例。不加 `eastOf`、新协议、自动转向或付费评测。

<a id="rm9-803"></a>

### RM9.803 · 楼梯口草坪比正下方平屋面高出一层，能否确认落脚面 — `done`（#2807） · P2 · 未估 · 依赖无

**来源。** [RM9.289](#rm9-289) 第四项。[RM9.780](#rm9-780) 核对平台与墙、洞口和宽度，这里核对的是草坪标高。`src/lint/storeys.ts` 的 `lawnInAir` 查所有更低楼层的平面投影。[原测试](../../../test/lint-stairs.test.ts) 在未写层高时接受隔层投影，保留作对照。

```text
plan "P" {
  units mm
  datum level 0
  level 0 "L0" height 3000 clear 2700 {
    room id=wide at (0,0) size 3000x4000 label "Hall" uses hall
    roof polygon (0,0) (3000,0) (3000,4000) (0,4000) eaves 3000
  }
  level 1 "L1" height 2400 {
    room id=r at (2000,0) size 3000x4000 label "Hall" uses hall
    outdoor paving at (0,3800) size 1000x1500
    stair id=s at (0,1000) size 1000x2800 dir up
  }
  level 2 "L2" height 3000 {
    room id=r at (2000,0) size 3000x4000 label "Hall" uses hall
    outdoor lawn at (0,0) size 1000x1000
    stair id=s at (0,1000) size 1000x2800 dir down
  }
}
```

**复现。** 分别跑 `archlang describe plan.arch --json` 与 `archlang lint plan.arch --json`。核对三层标高 0、3000、5400 mm。A 稿的平屋面在 3000 mm，与草坪差 2400 mm，楼梯检查已运行，顶端无 `W_STAIR_NO_LANDING`。B 将零层大厅和屋面同时右移 2000 mm，顶端报缺 1000 mm。C 在 B 上把一层大厅改为起点 (0,0)、尺寸 3000×1000，顶端不报缺。其他入口告警单列。

**交付与验收。** 先交可重放的对照和判断表，区分明确同高、明确错高、缺高度、坡地、地下室上方花园和多片候选面。逐例写明投影、已知高度、落脚范围和检查是否运行。只凭隔层投影不能说已核实同高。用计数用例证明落脚面检查超限会明确跳过，不能算通过。若要改既有判定，先列原测试、语料差异与建议，另开修正卡。若输入不足，写清检查边界。不推断承重，不改锁定结果。

<a id="rm9-804"></a>

### RM9.804 · 只用 MCP 的接收方能否核对墙线和墙厚 — `parked`（等实际量墙流程） · P2 · 未估 · 依赖 RM9.497

**触发。** 收到一份可复做的接收任务，说明为什么只能用 MCP，以及哪一步需要墙线或墙厚。普通的工具差异不触发。[RM9.497](#rm9-497) 只做了计量。`facts` 被误当顶层参数另见 [RM9.779](#rm9-779)。

**对照。** 用 [两房稿](#rm9-802)，`archlang describe plan.arch --facts walls --json` 给出 200 mm 外环和从 (4000,0) 到 (4000,3000) 的 100 mm 共墙。MCP 的 `select:"derived_walls"` 只给来源等信息。`select:"walls"` 明确拒绝并转介 CLI，见 [现有测试](../../../packages/mcp/test/describe-room.test.ts)。

**验收。** 在同一份接收任务上对照现有工具组合与离线的单项墙线结果。手写墙、派生墙、错层、大图各一例。交接收端能否量回、坐标与单位、步数、返回字节和截断或拒绝的记录。现状够用或无法守住预算就停。若缺口仍在且成本有界，再附最小样例另开实现卡。本卡不改默认响应，不开放其他分析。

<a id="rm9-805"></a>

### RM9.805 · 在打印图上按编号逐件找回家具和尺寸 — `parked`（等逐件核对场景） · P2 · 未估 · 依赖无

**触发。** [讨论 #1632](https://github.com/ChanMeng666/archlang/discussions/1632) 有作者自行制作的编号图。等另一份独立的逐件核对需求，或有可复用的生成方法可供验证。只借问题，不复制用户附件。[RM4.2](#rm4-2) 的 [分组表](../../analysis.md#the-fixture-schedule) 会合并同类项。[RM9.85](#rm9-85) 管手写引线。

**交付。** 用自制两房稿，放入同房同名同款椅子、不同尺寸的同类物件、重复组件和未声明房间的物件。先用带注释的 SVG 和公开数据，交一个离线脚本、一张编号图和一张逐件索引，列编号、原对象、种类、房间、尺寸、单位与各项来源。

**验收。** 从图到表、从表到图都只命中一件。同房同名的两把同款椅子仍在分组表合成一行、数量为二，逐件索引必须分行。缺尺寸或归属、遮挡和摆不下均列出，不能静默漏件或猜值。移动、删除后重出图，不用纸面序号跨稿认物。脚本够用就保留示例，缺公开事实就列最小反例。不改内置符号、标签、语言、默认图或分组表。

## 复核与找错留下的卡（2026-12-30 第二批）

出处写在每张卡里。找错报告只在分支上，按提交号读。

<a id="rm9-806"></a>

### RM9.806 · 圆形房间贴着圆墙时，没分配的地面偶尔漏报 — `done`（#2742） · 未估 · 依赖无

出自 [RM9.664](#rm9-664) 的合并审查。读地面用的容差是 1e-8，合并圆弧用的是 1e-6，两者之间的极小偏差会让 `W_FLOOR_UNASSIGNED` 消失。照周长的做法，按 `PROBE_MM` 再试一次（`src/analyze/net-area.ts`）。

<a id="rm9-807"></a>

### RM9.807 · `repair` 与 `suggest` 的随机图审计 — `done`（#2831） · 未估 · 依赖 RM9.771、RM9.773

出自 [RM9.771](#rm9-771) 的随机图对照。先按最新主线重跑，扣掉 RM9.770 至 773 已修的，再看剩下的归哪几类，每类另列改法。

**结果。** [审计报告](repair-suggest-audit.md)列出十五类：`suggest` 的五类归 [RM9.986](#rm9-986)，`repair` 的十类归 [RM9.987](#rm9-987)。

<a id="rm9-808"></a>

### RM9.808 · 插件语句的输入校验 — `done`（#2745） · 未估 · 依赖 RM9.759

出自 [RM9.759](#rm9-759) 的第二轮审查。细节由协调者写进派工，不写在这里。

<a id="rm9-809"></a>

### RM9.809 · 用英寸写的墙：窗、围合、采光和建议也按墙面判断 — `done`（#2743） · 未估 · 依赖 RM9.761

出自 [RM9.761](#rm9-761) 的第二轮审查。英寸换算后的极小尾数，在窗、围合、采光与建议里仍会让紧贴墙面的房间差一点点够不着。四处共用一个「够不够得着墙面」的函数（`src/analyze/rooms.ts`、`edge-cover.ts`、`connectors.ts`）。用 issue 2642 的图改成英寸写法作测试。

<a id="rm9-810"></a>

### RM9.810 · 名字叫 `true` 或 `false` 的旧图继续能编译，只给弃用警告 — `done`（#2722） · 未估 · 依赖无（1.84.0 发版等它）

[RM9.745](#rm9-745) 把这类名字改成了错误，而 1.83.0 能编译。按 [GOVERNANCE.md](../../../GOVERNANCE.md) 的兼容规则，1.x 只能给弃用警告，2.0 才移除。

<a id="rm9-811"></a>

### RM9.811 · 任务书：同一间房既当必需的又当多余的 — `done`（#2724） · 未估 · 依赖无

[第 47 轮找错](https://github.com/ChanMeng666/archlang/blob/9d8e05832/REPORT.md)的 B2、B1。交通用房先扣掉任务书点了名的，剩下的才算允许多出的；差一间时说差几间，不说一间都没有。

<a id="rm9-812"></a>

### RM9.812 · 平移、镜像、换书写次序或换写法后，评分与合规结论不变 — `done`（#2724） · 未估 · 依赖无

同一份报告的 W1、G1 至 G3、L1 至 L3、A1、T1。U1 已定：15 m² 的门槛维持按印出来的面积比，文档补一句。

<a id="rm9-813"></a>

### RM9.813 · 建议的大门开在水面上，或编号和已有的重复 — `done`（#2752） · 未估 · 依赖 RM9.739、RM9.780

同一份报告的 S1、S2。给出的每条建议贴回去都要能编译，并让那条警告消失。

<a id="rm9-814"></a>

### RM9.814 · 有弧边的墙按朝向选错墙段；平移后楼板洞换了房间 — `done`（#2724） · 未估 · 依赖无

[第 42 轮找错](https://github.com/ChanMeng666/archlang/blob/4f9aad7ab/REPORT.md)的 S1、V1。转向按真实轮廓的有向面积定；洞归哪间按真正重叠的面积算。

<a id="rm9-815"></a>

### RM9.815 · 正好在网格半格上的位置，换一种写法就吸到另一格 — `done`（#2722） · 未估 · 依赖无

同一份报告的 G1、G2、F1。在 `snapToGrid` 一处处理浮点尾数，规则仍是「正好一半时远离零」。栅栏的柱数按图纸精度取整。

<a id="rm9-816"></a>

### RM9.816 · 发版前补上的三处兼容 — `done`（#2722） · 未估 · 依赖无（1.84.0 发版等它）

[第 43 轮找错](https://github.com/ChanMeng666/archlang/blob/6142162ef/REPORT.md)拿 1.83.0 与候选版对比，4,211 份输入没有一份从能编译变成不能编译。另外补三处：有弧边、角点很多的房间；`formatChecked` 的类型（T1）；房间多出时建议删几间（B1）。

<a id="rm9-817"></a>

### RM9.817 · 只有合并后的全套测试才看见的毛病，改在分支上就看见 — `done`（#2740） · 未估 · 依赖无

**现状。** 1.84.0 前的一次合并里，六条测试同时变红，来源是两张卡。每张卡在自己的分支上只跑过 `check:quick`，它按改动选测试，没有选到这几条（`test/equivariance-corpus.test.ts`、`test/reader-text.test.ts`、`test/dataset-model-authoring.test.ts`、`test/room-clear-byte-identity.test.ts`）。

**要做。** 找出 `gate-select` 为什么没选到：它们经 `src/index.ts` 间接用到改动的模块，还是被归进了「只在 CI 跑」的一类。能便宜地选到就选到；太慢的，让命令最后一行写出「没有跑、CI 会跑」的文件名。不增加默认时长的上限。

**验收。** 拿 RM9.755 与 RM9.737 的改动各重放一次：要么选到这几条，要么在最后一行点名。

<a id="rm9-818"></a>

### RM9.818 · 两张最慢的测试压到各自时限的一半以下 — `done`（#2741） · 未估 · 依赖无

**现状。** `test/tools-stair-elevations.test.ts` 在云端容器里跑 13 至 15 秒，时限 15 秒，几乎每个会话的 `check:quick` 都因此多跑一轮。`test/stair-climb.test.ts`、`test/import-closure.test.ts` 偶尔也这样。Windows 上 `packages/mcp/test/tools.test.ts` 里的 `ast returns the CLI's span-bearing tree` 到过 30 秒时限，main 因此红过一次（2026-12-30，重跑即绿），一起看。

**要做。** 减少测试自己的重复工作（重复编译同一张图、重复起进程）。不放宽时限，不减少被检查的东西，逐条列出改前改后断言数。

**验收。** 四个文件在四核容器里各自低于时限的一半，连跑五次。

<a id="rm9-819"></a>

### RM9.819 · 朝天井的窗不该算成第二个朝向 — `done`（#2744） · 未估 · 依赖 RM9.812

**现状。** 评分的双向采光一项（R12）把开在室内墙上的窗也算作一个朝向，房间因此可能被夸成两面采光。RM9.812 的评审里看到，本来就这样，没有随那张卡改。

**要做。** 先用两张最小的图证明（窗开向走廊、窗开向另一间卧室），再查 `eval/rubric.md` 与 ADR 0032 对「朝向」的写法。写法有歧义就停下写清，不改评分标准。

**验收。** 两张图只算一个朝向，开向天井和室外的照旧。分数固定值的变化逐条列出。

<a id="rm9-820"></a>

### RM9.820 · 整图宽度带着浮点尾数 — `done`（#2847） · 未估 · 依赖 RM9.812

**现状。** 平移到小数坐标后，`describe()` 的整图 `bbox.w` 可能印出很长的尾数，同一张图在原点没有。只影响读数，不影响图。

**要做。** 与其他尺寸走同一个取整口（`src/num-format.ts`）。先查还有哪些整图层面的数没有走，一起改。

**验收。** 语料平移 0.1 mm 后各整图数字与原图一致。固定值的变化逐条列出。

**2027-01-02 核对。** 主线上尾数仍在（四边各移 0.1 mm，`bbox.w` 印 4000.0000000000005）。改法和测试停在分支 `wip/codex/rm9.820`，没有合入。

<a id="rm9-821"></a>

### RM9.821 · 编辑器与演练场的两处小余项 — `done`（#2740） · 未估 · 依赖 RM9.778

1. 演练场的补全替换范围丢了 `.top` 一类的后缀（`playground/src/arch-completion.ts:47`），选中建议后原来的后缀还在。
2. RM9.778 修过的改名规则，演练场里没有对应的测试。

**验收。** 两条各有一条在改动前会红的测试。首次加载的体积写进 PR，上限不动。

<a id="rm9-822"></a>

### RM9.822 · 修复建议拆出画图路径后的三处小余项 — `done`（#2835、#2862） · 未估 · 依赖 RM9.771

一次回答里的几条首选建议不再占同一段墙；没有别的位置时照给，并在 `rationale` 里说明。

<a id="rm9-823"></a>

### RM9.823 · 普通的 Vite 应用加载不了核心包（外部用户，issue 2728） — `done`（[#2732](https://github.com/ChanMeng666/archlang/pull/2732)） · P1 · 依赖无

LB-Mike 报告并修好：三个可选包的名字改为常量，集中在 `src/optional-import.ts`，构建产物里的 `import()` 不再带普通字符串。他用 Vite 8 与 6 的新项目实测，开发与构建都能出图；`test/optional-import-bundlers.test.ts` 守着构建产物。用 esbuild 把核心包打进 Node 应用的人，今后要另装 `pdfkit` 才能导出 PDF，已写进更新说明。随 1.84.0 之后的版本发布。

<a id="rm9-824"></a>

### RM9.824 · 线与弧几乎相切时，另外三种情形的净面积（PR 2730 的余项） — `done`（#2742） · P3 · 未估 · 依赖无

**现状。** LB-Mike 在 [#2730](https://github.com/ChanMeng666/archlang/pull/2730) 修好了弧端差一点到切点的情形。审查只读代码，指出 `src/analyze/net-area.ts` 的 `curveCrossings` 还有三种没有同样的处理，预计读数会缺，不会错；都没有实测。

1. 线的端点差一点到切点，被 `s` 的范围检查先跳过。
2. 弧与线浅浅相交而不相切，弧端差一点到交点。
3. 两段弧相切，端点差一点到切点。

**要做。** 先各写一个最小平面图，量出 `net_area_m2` 在不在；在的那几种关掉，写明量过。缺的才修，尽量沿用 `overlapEnds`。

**验收。** 正、反、镜像三种写法读数相同，并与 `test/helpers/net-area-oracle.ts` 相符；全语料输出不变。

<a id="rm9-825"></a>

### RM9.825 · 夜间检查的四项测试拆开并行跑 — `done`（#2740） · P1 · 未估 · 依赖无

**现状。** 发版前要看最新一次夜间检查，四项 `Test …` 必须全过。`nightly.yml` 的 `full-matrix` 每个平台只用一台机器跑完整套测试，2026-12-25 至 12-29 各项用时 51 至 98 分钟。`ci.yml` 把同一套测试每个平台拆成 7 份，1.84.0 的发版 PR 约 20 分钟跑完全部平台。1.84.0 的 PR 全绿之后，只剩这一项在等。

**要做。** `full-matrix` 按 `ci.yml` 的办法分片，每个平台另有一份跑 `check:drift`。测试、平台、Node 版本一个不少，`fail-fast: false` 不变。接近时限的测试报告与用时报告改为各片合并后再写。`report` 的 `needs`、发版清单里按 `Test ` 开头认名字的那条命令一并核对，任何一片红都要认得出来。同时运行的任务有上限，先算好占几个，不挤掉白天的 PR。

**验收。** 手动触发一次：各平台跑到的测试文件总数与拆分前相同，两份报告齐全，四项测试 25 分钟内全部结束。故意弄红一片，整次运行与发版前的检查都判为红。

<a id="rm9-826"></a>

### RM9.826 · 床边净空：只管一侧，并允许床头柜（外部用户，issue 2731） — `done`（#2739、#2753） · P1 · 未估 · 依赖无

**现状。** LB-Mike 提议，已在 1.84.0 的候选版上核实。床两侧写 `clear sides 750` 又放了床头柜，`W_FURN_CLEAR_SIDES` 只报床头柜挡 750 mm，真正离床太近的衣柜一字不提；这条警告又不许写 `expect`。单人床靠墙角时，也没法只要求敞开的那一侧。

**已定（2026-12-30）。** LB-Mike 写了设计稿 [#2736](https://github.com/ChanMeng666/archlang/pull/2736)，等他改完评审的几处再合。

1. 第一版只做 `allow <kind> [within <mm>]`，然后是 `clear left <mm>` 与 `clear right <mm>`。`allow any`、`allow door` 和 `reason` 以后再说，在那以前前两种写法报错。
2. `allow` 不用写理由，条件见 [RM-D476](rulings.md#rm-d476)。
3. 左右是家具自己的左右；`clear sides` 与 `clear left` 或 `clear right` 同写时拒绝；边与前方之间的方角另开一张卡。
4. 目录自带的净空检查照常跑，[ADR 0029](../../adr/0029-furniture-relations.md) 第 4 节随实现的 PR 修订。

**进度。** `allow <kind> [within <mm>]` 已由 LB-Mike 做完（#2739），收尾在 [RM9.859](#rm9-859)。余下是第 1 点里的左右两侧。

**验收。** 设计稿定稿后另开实现卡。没用新写法的平面图，SVG、`describe()`、`lint()` 逐字节不变。

**进展（2026-12-30）。** 设计稿 #2736 已合。第一步 `allow <kind> [within <mm>]` 由 LB-Mike 写（[#2739](https://github.com/ChanMeng666/archlang/pull/2739)），收尾 [RM9.859](#rm9-859) 随 #2747 合入，已随 1.85.0 发布。第二步 `clear left` 与 `clear right` 也由他写完（[#2753](https://github.com/ChanMeng666/archlang/pull/2753)），已随 1.86.0 发布。补一条测试：单侧的件数上限（`left_omitted`、`right_omitted`），并入 [RM9.865](#rm9-865)。

## 找错与审查留下的卡（2026-12-30 第三批）

来自三轮找错（首次使用、换写法、站点与文字）和本批的审查。没有另写的，都要求：没用到的图逐字节不变，修之前先有会红的测试。

<a id="rm9-827"></a>

### RM9.827 · 去掉的隔墙仍挡住门窗 — `done`（#2799） · P1 · 未估 · 依赖 RM9.798

一段隔墙被 `remove` 去掉后，留下那面墙上的门窗仍被当作撞上它，图编译不过（`src/opening-junctions.ts`、`src/opening-relation.ts`）。去掉的墙不参与洞口的判断；仍在的墙照旧。没有 `remove` 的图逐字节不变。

<a id="rm9-828"></a>

### RM9.828 · 窗整个落在墙的自由端之外，严格检查也放过 — `done`（#2805） · 未估 · 依赖 RM9.790

窗的整段都在墙尽头以外，`lint --strict` 一声不响（`src/lint/rules/openings.ts`）。要报错，正反书写与镜像的结论相同。

<a id="rm9-829"></a>

### RM9.829 · 面积上限：矩形房间和带弧的房间漏判 — `done`（#2805） · 未估 · 依赖 RM9.785、RM9.766

超过上限的矩形房间通过；带弧的房间挪到远处后也通过（`src/geometry/room-ring.ts`、`src/intent.ts`）。与 [RM9.860](#rm9-860) 一起定用哪个数去比。

<a id="rm9-830"></a>

### RM9.830 · 两点墙写了 `close` 时长度多算一遍，另两处读数差一点 — `done`（#2741） · 未估 · 依赖无

长度按画出来的一段算；3D 检视面板与门窗表的数一致；演练场的行数不多一行。

<a id="rm9-831"></a>

### RM9.831 · 只在一角相碰或相切的圆，被列成相邻 — `done`（#2805） · 未估 · 依赖 RM9.790

两间圆形房间只有一个点相碰，`describe()` 说它们相邻。相邻要有一段共用的边。

<a id="rm9-832"></a>

### RM9.832 · 改法提示：照做之后问题还在的几处 — `done`（#2815） · 未估 · 依赖 RM9.786

首次使用的找错里，四条提示和两处文字照做后仍不对。每条先写成会红的回贴测试再改。

<a id="rm9-833"></a>

### RM9.833 · 十三个写了两遍的小函数并成一个 — `done`（#2748） · 未估 · 依赖无

同一个算法在几处各写了一遍。逐对核对边界情形后合并，输出逐字节不变，省下的字节写进 PR。和 [RM9.845](#rm9-845) 同一个会话。

<a id="rm9-834"></a>

### RM9.834 · 三位数的主题色和六位数的画得一样 — `done`（#2800） · 未估 · 依赖无

`theme from "#abc"` 的墙色应与 `"#aabbcc"` 完全相同。六位数的写法逐字节不变。

<a id="rm9-835"></a>

### RM9.835 · 站点键盘操作：看不见的焦点，提示盖住按钮 — `done`（#2741） · 未估 · 依赖无

关着的侧栏里没有能停留的焦点；首次提示不再盖住工具按钮。余项见 [RM9.847](#rm9-847)。

<a id="rm9-836"></a>

### RM9.836 · 读屏：两张图放在同一页时名称串图，净尺寸读不到 — `done`（#2740） · 未估 · 依赖无

每张图的名称互不相同，净尺寸能读到。

<a id="rm9-837"></a>

### RM9.837 · 组合字符与从右到左的文字，换行和对齐都按整字算 — `done`（#2744） · 未估 · 依赖无

换行不拆开一个字，文字版图对得齐，左右房名不互换。余项见 [RM9.846](#rm9-846)。

<a id="rm9-838"></a>

### RM9.838 · 图上的面积数字颜色偏浅 — `todo` · 未估 · 依赖 RM4.1

对比度略低于正文要求的 4.5 比 1。改它会动每一张默认图，所以和 [RM4.1](#rm4-1) 一起做，只换一次图。

<a id="rm9-839"></a>

### RM9.839 · 用英寸写的墙和房间，各自取整后差 1 mm — `done`（#2807） · 未估 · 依赖 RM9.790

例如 16in 的墙在 8ft 处，房间写到 8ft8in。判断贴不贴墙时按写下的长度算，不按取整后的数算。

<a id="rm9-840"></a>

### RM9.840 · 很厚的凸窗：提示误说外面没有外墙 — `done`（#2815） · 未估 · 依赖 RM9.786

`No exterior wall runs along` 在深凸窗上不成立。同时核对 `src/suggest.ts` 里旧的计步。

<a id="rm9-841"></a>

### RM9.841 · 几次复核留下的小处 — `done`（#2807） · 未估 · 依赖无

AF54：没有位置的门报错、位置过滤缺直接的测试、README 一句。RM9.817：时长表有一处写死，价格下限只升不降。RM9.825：文件总数不全或对不上时要提醒。

<a id="rm9-842"></a>

### RM9.842 · 画成房间的天井和阳台，只认英文词 — `done`（#2806） · 未估 · 依赖 RM9.819

`天井`、`庭院`、`阳台`、`露台` 和 `Court`、`Light well`、`Porch` 都被当成室内（`src/vocabulary-match.ts`）。先查清还有谁读这张词表，再扩。

<a id="rm9-843"></a>

### RM9.843 · 不是 UTF-8 的文字：余下两处 — `done`（#2800） · 未估 · 依赖 RM9.783

导入 OpenPlan3D 文件时把乱码写进结果，应拒绝。`fix --refactor --unsafe` 对这种文件真写和 `--dry-run` 的退出码不同。

<a id="rm9-844"></a>

### RM9.844 · 3D 楼梯标高的计算提速 — `dropped`（前提不再成立） · 未估 · 依赖无

`test/tools-stair-elevations.test.ts` 贴着时限。先量时间花在哪里，再改 3D 的计算；输入、断言和时限都不变。

2027-01-01 量过：这个测试在 CI 上只要 5 到 7 秒，不再贴着时限。试做的提速输出不变，整体却量不出变快，没有合入。大图的 3D 预览真的慢了再看。

<a id="rm9-845"></a>

### RM9.845 · 近边量法的计算用到才加载 — `done`（#2748） · P1 · 未估 · 依赖 RM9.798

演练场首次加载和嵌入页的余量很小。从墙端量到洞口近边的计算只有写了 `to jamb` 的图才用得到，改成用到才加载。错的图、慢的网络和编辑模式都要给出和现在一样的结果。上限不动。

<a id="rm9-846"></a>

### RM9.846 · 剪短文字的地方都按整字切 — `done`（#2805） · 未估 · 依赖 RM9.837

`finish.ts`、`title-fit.ts`、`clip/zone-fill.ts`、`combine-levels.ts` 各有一套切法，会切开带附标的泰文、阿拉伯文和希伯来文。改用 RM9.837 的那一个函数。

<a id="rm9-847"></a>

### RM9.847 · 很小的屏幕上，首次提示被切掉一截 — `done`（#2766） · 未估 · 依赖 RM9.835

例如 390×260 与 427×217：放不下就不显示。另补两处测试：放大到 200% 时提示的位置，提示加载前焦点已在工具栏。

<a id="rm9-848"></a>

### RM9.848 · 弧与弧正好相切时的净面积 — `done`（#2838） · P3 · 未估 · 依赖 RM9.806

两道弧的切点没有共用同一个数，取整后可能少算一段弧（`src/net-area.ts`）。包括很浅的相交，和离原点很远的相切。

<a id="rm9-849"></a>

### RM9.849 · `fmt --scale` 改了哪些 `let`，清单要写全 — `done`（#2800） · 未估 · 依赖 RM9.783

写成函数的 `let` 和 `zone` 里的 `let` 被改了，却不在任何清单里。另：`arch-render` 的自测在 `md` 命令变动时也要跑。

<a id="rm9-850"></a>

### RM9.850 · 厚弧墙：3D 漏画窗台，两处提示不准 — `done`（#2809） · 未估 · 依赖 RM9.790

很窄的弧形房间里，平面画了窗台，3D 没画。薄墙上的深凸窗，加窗提示仍可能不成立。

<a id="rm9-851"></a>

### RM9.851 · 扶梯上方没有洞时要提醒 — `done`（#2805） · 未估 · 依赖 RM9.781

同样的图，楼梯会警告，扶梯不会。头顶净高和坡度也要查。和 [RM9.863](#rm9-863) 一起做。

<a id="rm9-852"></a>

### RM9.852 · 按墙面写的墙，厚度变化处停在写的那一点（外部用户，issue 2613） — `done`（#2799） · P1 · 未估 · 依赖 RM9.798

厚 72 cm 的外墙写到 5 m，接 45 cm 的一段，厚墙画到了 5.36 m。按墙面量的人要它停在 5 m。只改两段都写 `face`、同一写点、同侧平齐的接头；按中线写的图逐字节不变，用旧办法减去半个墙厚的图结果也不变。另：`W_WALL_FACE_OVERRUN` 的提示直接写出改好的终点。

<a id="rm9-853"></a>

### RM9.853 · 朝没画出来的天井，玻璃门和窗的采光结论要一样 — `done`（#2806） · 未估 · 依赖 RM9.819

隔墙上的玻璃门不算采光，同一位置的窗算。默认规则的说明清单另漏了两条（`src/taste/index.ts`）。

<a id="rm9-854"></a>

### RM9.854 · 写了第二条 `expect` 时，报错说清楚（外部用户，issue 2608） — `done`（#2761） · P1 · 未估 · 依赖无

现在只说「Expected a valid target」。改成一个构件只能写一条 `expect`，位置指向第二条。允许写多条是另一件事，当时按 [RM-D457](rulings.md#rm-d457) 不做；后来所有者同意最多四条（[RM-D478](rulings.md#rm-d478)，[RM9.885](#rm9-885)）。

<a id="rm9-855"></a>

### RM9.855 · `repair` 的说明和复查 — `done`（#2847） · 未估 · 依赖 RM9.794

撤销一次挪动后，剩下的问题要说对是哪面墙或哪件家具挡着。复查的范围要和 `lint` 一致，比如椅面朝墙、与后面的家具重叠。随机测试补到两层以上。

<a id="rm9-856"></a>

### RM9.856 · 近边写法的几处小余项（外部用户，issue 2613） — `done`（#2806） · P1 · 未估 · 依赖 RM9.798

和 [RM9.799](#rm9-799) 一起。带小数的网格加 `face` 时，正确的图仍被拒。两处拒绝说错了原因。错误目录的改法漏写 `face` 和网格。

<a id="rm9-857"></a>

### RM9.857 · 随机对照测试要抽到「最多 0 个」 — `done`（#2762） · 未估 · 依赖 RM9.766

`test/helpers/intent-matching.ts` 从不抽到 `max: 0`，两处默认值也还是旧的。`src/intent-feasibility.ts` 有一句注释过时。

<a id="rm9-858"></a>

### RM9.858 · 自动布置：没查过墙的家具要说明 — `done`（#2847） · 未估 · 依赖 RM9.709

有的家具放下时还没有核对墙，结果里没写。每间房的检查次数，文字和代码差一，补测试。

<a id="rm9-859"></a>

### RM9.859 · `allow` 首次发布前的收尾（外部用户，issue 2731） — `done`（#2747） · P1 · 未估 · 依赖 RM9.826

提示要指明改哪一条并给出能消除警告的数；被拒的词在各处一致；`describe()` 列出的件数有上限，其余给总数；没用 `allow` 的图逐字节不变。

<a id="rm9-860"></a>

### RM9.860 · 同一块地写成矩形或多边形，面积结论要相同 — `done`（#2805） · 未估 · 依赖 RM9.785

一种按未取整的数比，一种按印出来的数比。先定一个，再改测试里固定的那几处，写明理由。补很细长、离原点远的房间。

<a id="rm9-861"></a>

### RM9.861 · 弧墙和斜墙上门窗的余项 — `done`（#2856） · 未估 · 依赖 RM9.789

很弯的墙上开很宽的口，说明没有量出，不说畅通。斜墙的门口前不再建议摆家具。“没有位置”只在成立时说。

<a id="rm9-862"></a>

### RM9.862 · 插件输入的检查补齐 — `done`（#2815） · 未估 · 依赖 RM9.808

编辑器、改名和依赖报告读插件给的语句时，统一先经过同一道检查。普通图纸的输出逐字节不变。

<a id="rm9-863"></a>

### RM9.863 · 扶梯方向的提示，上层镜像时也要成立 — `done`（#2805） · 未估 · 依赖 RM9.781

照提示改完会多出另一条警告：要同时说明和下一站同位置、同朝向。回贴测试补组件和镜像。

<a id="rm9-864"></a>

### RM9.864 · `suggest` 要按用户自己的规则排序 — `done`（#2840） · 未估 · 依赖 RM9.773

现在只按默认规则。另有一批照 `repair` 或挪动提示改完仍有警告的样例，先判断哪些是真问题。

<a id="rm9-865"></a>

### RM9.865 · `allow` 的编辑器补全和 JSON schema — `done`（#2800） · 未估 · 依赖 RM9.859

编辑器在 `allow` 后面应给家具种类，不给会被拒的 `wall`、`column`、`door`。JSON schema 现在写明它们会被拒，到 2.0 才收紧（[RM9.599](#rm9-599)）。`W_FURN_CLEAR_SIDES` 说的「差多少」要往上取整，照它挪了警告就消失。再补一条测试：`clear left`、`clear right` 的 `left_omitted` 与 `right_omitted`。

<a id="rm9-866"></a>

### RM9.866 · 用到才加载的部分，每处保护都要有测试 — `done`（#2835） · 未估 · 依赖 RM9.845

部分没加载好时，编辑器的建议、量算、3D 面板、导出、修复和复制提示词各有一处保护。逐处拿掉保护，要有测试变红。

<a id="rm9-867"></a>

### RM9.867 · 写在墙上的 `to jamb`，Plan JSON 里要看得出来 — `done`（#2815） · 未估 · 依赖 RM9.798

**现状（1.85.0 实测）。** `door on a.bottom at 900 from start to jamb width 900` 在 Plan JSON 里带 `relation`，写成 `on p at 900 from start to jamb`（`p` 是一面有编号的墙）就只剩算好的坐标。从 Plan JSON 转回 `.arch` 后，改门宽时近边不再停在量好的位置。

**要做。** 有编号的墙也写出这段关系，读回时原样还原；没有编号的墙维持现状。先看 [ADR 0028](../../adr/0028-rooms-primary-derived-walls.md) 对这种写法的约定。

**验收。** 来回一次后改 `width`，近边不动；没有用这种写法的图，Plan JSON 逐字节不变。

<a id="rm9-868"></a>

### RM9.868 · 床侧和床尾之间的方角也要能查（外部用户，issue 2731） — `done`（#2806） · 未估 · 依赖 RM9.826

**现状。** 写了 `clear front 750 clear sides 750` 的床，方角里放一把椅子没有警告，绕床走的人却要经过那里。所有者在 #2736 定了另开一张卡：默认就算进去会改变已有的图。

**要做。** 先出一页设计：用什么写法打开它、只写一侧时算哪个角、`allow` 归哪个区域。不默认打开。

**验收。** 设计稿定稿后另开实现卡。没用新写法的图逐字节不变。

<a id="rm9-869"></a>

### RM9.869 · 警告里的冠词：`a exterior wall` 应是 `an exterior wall` — `done`（#2807） · 未估 · 依赖无

1.85.0 与 1.86.0 都有：`W_FURN_CLEAR_SIDES` 说 “but a exterior wall leaves 50 mm”。所有把墙的类别接在冠词后面的句子都要对，逐条列出并各有一条测试。

#### 先讲清给谁用、有什么用（2026-12-31）

所有者同意（[RM-D477](rulings.md#rm-d477)）。依据、文案、受影响的旧裁定与判断办法都在[计划](../public-surfaces/value-first.md)，各卡只写要点。

<a id="rm9-870"></a>

### RM9.870 · 统一公共页面的文案与五件事 — `done`（#2758） · P1 · 未估 · 依赖无

**要做。** `site-shared/doors.json` 加 `headline`，换规范句，加“为什么做”；首页 h1 的文字与 README 首句一并换；新建 `site-shared/jobs.json` 记五件事。修订 ADR 0010，改钉相应测试。各页和生成器都从这两份文件读。

**验收。** 没有一处重打这些句子；测试能抓住走样。

<a id="rm9-871"></a>

### RM9.871 · 五件事各一张前后对比图 — `done`（#2758） · P1 · 未估 · 依赖 RM9.870

**要做。** 由真实编译器在构建时画，做法照 `docs-site/page-pictures.mjs`。社区作品的图取自 `community.json`。

**验收。** 遮住说明也看得懂，390 px 宽也一样。

<a id="rm9-872"></a>

### RM9.872 · 文档站主页：可操作的第一屏，再讲五件事 — `done`（#2764） · P1 · 未估 · 依赖 RM9.870、RM9.871

**要做。** 第一屏放新主句和一张能改宽度、能去掉门的图，仍由真实编译器现场画。页脚加品牌标语。其后依次是五件事、步骤、三个证明、3D、社区、图库、限制。“Reads its own plans”和“Built for agents”两段并入第一件事。

**验收。** 关掉 JS 时第一屏仍完整正确；首页与 `/javascript` 的加载预算不变。

<a id="rm9-873"></a>

### RM9.873 · README 先给人看，再请人动手 — `done`（#2767） · P1 · 未估 · 依赖 RM9.870、RM9.871

**要做。** 顺序见计划 § 4。参考细节移到 `/features` 与 `/reference`；离线扩展代码移到 `examples/` 下随 npm 包发布的文件，README 只留链接。

**验收。** 可见文字不超过现在的一半；移走的两段程序仍由原测试运行。

<a id="rm9-874"></a>

### RM9.874 · 新增“用途”页 `/use-cases` — `done`（#2769） · P2 · 未估 · 依赖 RM9.871

**要做。** 五件事各一节：图、得到什么、真实例子、从哪开始、限制。顶部导航放在图库之前；实测 1152 px 起一行放得下，更窄时六项都在菜单按钮里。

**验收。** 进入 sitemap、`PAGE_META` 与 `llms.txt`。

<a id="rm9-875"></a>

### RM9.875 · 演练场告诉人先试什么 — `done`（#2766） · P2 · 未估 · 依赖 RM9.870

**要做。** 主句移到图名旁边。打开时改显示自带滑块的 `knob-flat`，不改任何示例。首次提示只说一个动作，在这张图上就能做。

**验收。** 不打开 Source 也能改当前的图；启动体积不抬上限。

<a id="rm9-876"></a>

### RM9.876 · 社区展示按用途分组，先讲做出了什么 — `done`（#2765） · P2 · 未估 · 依赖 RM9.870

**要做。** 每张图下的简短署名与独立声明照旧（RM-D317）；卡片上重复的长说明改为每组一次。真实住宅经作者同意后配图。由脚本生成已合并外部 PR 的名单：谁、能做什么、链接。

**验收。** “独立、未经审查、不是合规检查”在每组旁边都看得见；不出现星标、fork、下载数。

<a id="rm9-877"></a>

### RM9.877 · 各目录的简介统一用主句 — `doing`（余两处等平台） · P2 · 未估 · 依赖 RM9.870

**要做。** GitHub、npm、VS Code、ChatGPT、Claude 目录与 YouTube 的简介。

**已做（2027-01-01）。** GitHub、npm、YouTube 已换成主句，growth 的收录记录已更新。**余：** Claude 连接器目录等截图修改审核完；两个插件目录等申诉结案。

**验收。** growth 的收录记录已更新。插件申诉（RM-D322）结案前，不动会进 `plugins/archlang/` 的源。

<a id="rm9-878"></a>

### RM9.878 · README 顶部动画：头五秒只讲一个故事 — `done` · P2 · 未估 · 依赖 RM9.873

**要做。** 文字变成图，改一个数字，发现一个问题。整体缩短。与个人主页的卡片保持逐字节相同（RM-D187），两边同一步换。末帧保留标语与许可证（RM-D319）。

**验收。** 单看静止的第一帧也知道产品是什么。

**已做（2027-01-01）。** 故事讲十秒：五秒内读不完字又看不完图。整段 27 秒，原来 43 秒。静止画面、首帧和末帧是同一张图。

<a id="rm9-879"></a>

### RM9.879 · 演练场：底部只留一个面积、名字与图一致、按钮说得懂 — `done`（#2772） · P2 · 未估 · 依赖 RM9.875

线上冷读发现：两个面积分不清、“hall” 与图上的 “Entry” 对不上、“Checks”“Paths” 看不懂。上线后重读，按钮都猜对了。

<a id="rm9-880"></a>

### RM9.880 · 主页在手机上缩短，garden-loft 的注释改成真话 — `done`（#2774） · P2 · 未估 · 依赖 RM9.872、RM9.874

390 像素宽从 22 屏到 14 屏（与 RM9.872 刚上线时比）。`/use-cases` 里房东一节改为先把尺寸交给 AI；那段文字试画过一次，四个净面积与所给尺寸一致。

<a id="rm9-881"></a>

### RM9.881 · 给 AI 的复制指令取最新版 — `done`（#2776） · 未估 · 依赖 RM9.870

不写版本时，`npx` 会用电脑上已有的旧全局安装。三处读命令的测试都认 `@latest`。MCP 登记处的简介一并换成主句。

<a id="rm9-882"></a>

### RM9.882 · 库调用方可跳过用不到的检查（外部用户，issue 2771） — `done`（#2775） · P2 · 未估 · 依赖无

`lint(source, { skip })`，由 LB-Mike 写（#2775）。只给库用，不进 CLI 与 MCP；不写时逐字节不变；覆盖说明列出跳过的码。

<a id="rm9-883"></a>

### RM9.883 · 规则集可以给出设备前方的净深（外部用户，issue 2773） — `done`（#2815） · P2 · 未估 · 依赖无

`frontClearanceByCategoryMm`，由 LB-Mike 写。只给库用。美国规则集的 533 mm 另行决定。

<a id="rm9-884"></a>

### RM9.884 · 演练场冷读留下的三处小疑问 — `done`（#2785） · P3 · 未估 · 依赖 RM9.879

“Knobs” 看不懂；同一个数在滑块旁和输入框里各出现一次；没有写明 Entry 为什么不算房间。加载预算照旧。

<a id="rm9-885"></a>

### RM9.885 · 一个构件最多写四条 `expect`（外部用户，issue 2608） — `done`（#2788） · P1 · 未估 · 依赖 RM9.854

所有者同意（[RM-D478](rulings.md#rm-d478)）。旧房子的大门有两条有意保留的警告，只能写一条就过不了 `--strict`。

**要做。** 每条各写警告码和理由，各自判断：对上的只标自己那条警告，对不上的只报自己那条，次序不影响结果。同一个码写两次、写到第五条都报错，位置指向多出来的那处，后面的内容照常读。`ast --json` 里第一条仍在 `expectation`，其余放进新字段。

**验收。** 没写或只写一条的图逐字节不变；用户那扇大门通过 `validate --strict`；循环、组件、多层、成组的尺寸和成对的门各有测试。

<a id="rm9-886"></a>

### RM9.886 · 3D 里 `hob`、`cooktop` 下面不画烤箱（外部用户，issue 2781） — `done`（#2786） · P2 · 未估 · 依赖无

立在普通地柜上；`stove` 不变。平面图、读数与检查不变。

<a id="rm9-887"></a>

### RM9.887 · 家具可以写成多边形（外部用户，issue 2778） — `done`（#2815） · P1 · 未估 · 依赖无

`furniture <kind> polygon (x,y) …`，由 bemky 写（#2783）。检查按轮廓而不是外接矩形；没有多边形的图逐字节不变；`repair` 与门口检查对轮廓的计算有上限。嵌入播放器的体积上限不提高。四个角的岛台就是没有水槽的岛台（issue 2779）。

**接手（2027-01-01）。** PR #2783 的作者没空时，由我们在他的提交上补完，署名不变。

<a id="rm9-888"></a>

### RM9.888 · 多边形家具留下的小处 — `todo`（#2851 合了一部分；余第三条） · P2 · 未估 · 依赖 RM9.887

一、轮廓两臂夹住墙端时，量出的入墙深度偏大，会误报。二、门口提示给出多边形不能用的 `at … size …` 改法。三、`repair` 把别的家具推出外接矩形，挪得过远。四、对称与房间归属仍用外接矩形。

**余下。** 第一条已修，第二、四条核对时已不存在。第三条和 [HUNT-59](#hunt-59) 的第 10 条（多边形岛台和柱子正好相碰时，`repair` 说不出是哪一件）都在 `src/repair.ts`，[RM9.987](#rm9-987) 合后可做。

2027-01-02 实测（[hunt-69.md](hunt-69.md)）：压住 L 形一臂 50 mm，被挪 1,350 mm；只压住 2 mm，也挪 1,000 mm。应按轮廓退出，不按外框。

<a id="rm9-889"></a>

### RM9.889 · 曲线沿切线离开一条边时，房间轮廓应当收下（外部用户的 PR 2784） — `done`（#2815） · P2 · 未估 · 依赖无

LB-Mike 写。待改：三条边原路折回、近乎整圆带尖刺这两种，`main` 拒绝而它收下。另查：这类房间约四十分之一缺净面积。

**接手（2027-01-01）。** PR #2784 同样处理。

<a id="rm9-890"></a>

### RM9.890 · 岛台按边写座位与台面外挑（外部用户，issue 2780） — `todo`（第一步已合，#2835；余第二步） · P3 · 未估 · 依赖 RM9.887

先出稿：轮廓的边怎样命名，加一个角才不会挪走凳子；外挑算在尺寸内还是外；凳子后面的净空怎么量。稿子贴到 issue 请他看。

[稿子](design/island-edge-seating.md)他已看过并同意：尺寸是台面外缘，每人 600 mm。第一步（一条坐人的边）是 [RM9.957](#rm9-957)，已合；余下第二步是几条边，拿他现在的厨房作例子。

<a id="rm9-891"></a>

### RM9.891 · 高柜里上下叠放的电器（外部用户，issue 2782） — `done`（设计稿，#2798） · P3 · 未估 · 依赖 RM9.887

先出稿。两条路：一种分段的高柜，或给任何家具写高度与离地高度；先看前者，平面上只是一个轮廓。稿子贴到 issue 请他看。

[稿子](design/stacked-appliances.md)他已看过并同意，暖盘抽屉不做。3D 的样子和 `sections` 语法都在 [RM9.958](#rm9-958)。

<a id="rm9-892"></a>

### RM9.892 · 一个商店停机时，`release:ship` 把其余步骤做完 — `done`（#2799） · P2 · 未估 · 依赖无

1.87.0 时 Open VSX 停机，`scripts/release-ship.mjs` 在等工作流那一步就结束，没有读回其他渠道、没有发 ClawHub、没有取 OpenAI 的 ZIP，都由人手补做。

**要做。** `publish-openvsx.yml` 失败时记下来，继续做后面各步，最后仍以失败结束，并列出欠哪个商店、重跑哪条命令。`release.yml` 失败仍立即停。

**验收。** `test/` 里用假的 `IO` 走这两种失败：商店失败时后面三步都跑过、退出码为 1、报告写着欠什么；npm 失败时一步也不再做。

<a id="rm9-893"></a>

### RM9.893 · 墙围好了的房间，仍被说没有封闭 — `done`（#2807） · P2 · 未估 · 依赖无

按位置和尺寸写的房间，边落在横过来的墙体里的那一段被当成敞开，于是报 `W_ROOM_NOT_ENCLOSED`；同一间由四周的墙得出就没有这条警告，Plan JSON 回读后又有。来自外部用户那层楼的浴室（issue 2613，RM9.703）：隔墙到 6790 时说约 400 mm，到 6860 时约 360 mm，实际净轮廓是闭合的。

**要做。** `edgeWallCover` 只数平行的墙和共端点的墙，把横过来的墙体盖住的那段也算进去。真有缺口的房间照旧报，旋转、镜像和倒写结论相同。

**验收。** 两种写法对同一间浴室结论相同；语料里每一条消失或变化的警告逐条列出并核对；`test/rooms-by-face.test.ts` 里钉住误报的那几条改成零条。

<a id="rm9-894"></a>

### RM9.894 · `release:ship` 续跑留下的两处小毛病 — `done`（#2806） · P3 · 未估 · 依赖 RM9.892

`release.yml` 在等商店时失败，会多印一句 `The operation was aborted`：自己中止的等待不该再报。下载 ZIP 用的临时文件夹不清掉；目标文件被占用时，`--out` 里留下 `.archlang-openai-*.zip`，说明却写没有 ZIP。

**验收。** 两种情形各一条测试，现在都会红。

<a id="rm9-895"></a>

### RM9.895 · 嵌入页第六轮瘦身：老虎窗用到才加载 — `done`（#2799） · P1 · 未估 · 依赖无

嵌入页离上限只剩十几字节，下一个核心改动就放不下。老虎窗的语法和计算改为用到才下载，不抬上限。

**验收。** 嵌入页小约 2 KB；npm 包、CLI、MCP 不受影响；预检漏判时自动加载再做一次，用户看不到假的“没有加载”。

<a id="rm9-896"></a>

### RM9.896 · 厚度变化处的墙角：三个小余项 — `done`（#2815） · P3 · 未估 · 依赖 RM9.852

[RM9.852](#rm9-852) 的审查留下三处：

- 斜着横过来的墙已经和量出的台阶配对成墙角（差在 0.015 mm 以内），`free-ends.ts` 却又把厚墙的斜接盖成平头，留下约 83 mm 的楔形缺口。例：斜墙写作 {(5000.01,360) (6000,3000)}。差得更多的本来就不配对，保持现状，不新增吸附距离（2027-01-01 定）。
- 接点上的墙标为不画（`void`）时，邻墙仍保留多出的那一段。
- 写了 `grid` 时，照斜坡提示改完可能又被吸附，再报一次。

**验收。** 三种情形各有一条现在会红的测试；没有这些写法的图逐字节不变。

<a id="rm9-897"></a>

### RM9.897 · 改图报告：原稿说得清的几种改动，不再说“无法判断” — `done`（#2815） · P3 · 未估 · 依赖 RM9.801

[RM9.801](#rm9-801) 宁可说无法判断，也不猜。这几种其实判断得出：只有一处的 `wing(W+300)` 改成 `wing(W+500)`；`wing(X[i+1]+D)` 或 `X[i][0]` 只改了 `D`；同一层里两个写着具体数的 `for x in [...]`，只改其中一个数；`transform --scale` 同时改了 `wing(3000)` 和 `wing(5000)`，缩放已经证明每张床去了哪里。另查一种：改写了 `pos(i)`，同时循环也变短，现在仍按第 `i` 次配对，是否可靠。

**验收。** 每种正反两个方向各一条测试；已有的报告不变，变了的逐条说明。

<a id="rm9-898"></a>

### RM9.898 · 老虎窗按需加载之后的三处小毛病 — `done`（#2807） · P3 · 未估 · 依赖 RM9.895

- 加载真的失败时，3D 面板还留着旧模型（`playground/src/preview3d.ts`）；应清掉并说明没有加载。
- `test/helpers/dormer-preflight.ts` 在单独跑一条没有老虎窗的测试时，收尾会报错。
- `playground/test/keep-measures.test.ts` 里“dormer law corpus”的各行其实没有老虎窗。

**验收。** 三处各有测试，第一处先红后绿。

<a id="rm9-899"></a>

### RM9.899 · PDF 里带透明度的颜色，余下三处 — `done`（#2807） · P3 · 未估 · 依赖 RM9.834

[RM9.834](#rm9-834) 的审查留下三处：判断要不要用新版文件头时只看主题里的 `pocheHatch`，所以带 `legend` 的图写 `style wall { hatch: "#11223380" }`（或 `fill`）时，文件头仍是 1.3，里面却用了透明度；`paintPath` 在画好路径和上色之间写了保存与恢复状态的指令，PDF 规范不允许；去掉文字或图案墨色的透明度时，没有测试变红。

**验收。** 三处各有测试；不带透明度的图逐字节不变。

<a id="rm9-900"></a>

### RM9.900 · 网页和 MCP 里剪短文字，也只切整字 — `done`（#2807） · P3 · 未估 · 依赖 RM9.846

[RM9.846](#rm9-846) 只管编译器里的剪短，做完后再开这张。还有几处会把表情或带附标的字切成半个：`playground/worker/share-core.ts`、`playground/worker/preview.ts`、`playground/src/facts-line.js`、`playground/src/viewpoints.ts`、`packages/mcp/src/tools.ts`。

**验收。** 每处用同一组文字测试（表情、国旗、泰文、带附标的字母）；拉丁字母和中文的结果不变。

<a id="rm9-901"></a>

### RM9.901 · 意思明确的露天名称，面积和围合也要算室外 — `done`（#2809） · P3 · 未估 · 依赖 RM9.842

[RM9.842](#rm9-842) 合并之后，`庭院`、`天井`、`露台` 只在判断采光时算露天；算楼面面积、`keep` 和 `W_EXTERIOR_RING_OPEN` 时仍算室内，而 `Courtyard` 已经扣除。同一间房有两种读法，用户会困惑。

**验收。** 要么统一，并逐条列出语料里变化的数字；要么把不统一的理由写进文档。

<a id="rm9-902"></a>

### RM9.902 · 房间相邻：两种少见的情形 — `done`（#2815） · P3 · 未估 · 依赖 RM9.831

[RM9.831](#rm9-831) 的审查留下两处：半径 2100 的 48 边形套着半径 2000 的圆，以前算相邻，现在不算（`src/geometry/rings-adjacent.ts` 开头的说明也要跟着改）；半径 2000 和 1950 的两个圆，圆心相距 49 mm、51 mm 算相邻，恰好 50 mm 却不算。

**验收。** 两种情形各一条测试，结论随距离连续，不跳变；语料不变。

**余下。** `src/lint/rules/privacy.ts` 有三处，曲线上的共用边不看门宽。

<a id="rm9-903"></a>

### RM9.903 · 门窗超出墙端：三种没报的情形 — `done`（#2815） · P3 · 未估 · 依赖 RM9.828

[RM9.828](#rm9-828) 的审查留下三处：弧墙上的窗，圆心超出弧端，又有隔墙接在那里；一面墙自己的转角（厚 400，窗宽 200，超出转角 500 mm），换成两面墙就会报；墙端是 `open between` 的边界时，文字说成“另一面墙”。

**验收。** 三种各有一条先红后绿的测试；旋转、镜像后不变。

<a id="rm9-904"></a>

### RM9.904 · 扶梯：平台长度、楼板边缘、头顶净高和坡度 — `done`（#2809） · P3 · 未估 · 依赖 RM9.851

[RM9.851](#rm9-851) 的审查留下两处：层高已写明时，穿过楼板的位置按整段算，没扣掉两端平台，长扶梯会误报；上层楼板只在脚下留出最后 500 mm 时漏报，文档只提到 `void` 的情形。平台多长，仓库里没有出处，不编数。RM9.851 原要的头顶净高和坡度也没做：先找到有出处的数，找不到就写明不查。

**验收。** 误报的那张图不再报，漏报的写进文档；楼梯的结论不变。

<a id="rm9-905"></a>

### RM9.905 · 起居室无窗的提示，说到天井 — `done`（#2847） · P3 · 未估 · 依赖 RM9.842

`W_HABITABLE_NO_WINDOW` 的提示没提朝天井的玻璃门，还说有天井采光就接受警告，其实现在已经不报。改它会动 33 条存好的结果，所以和下一次统一改提示文字一起做。

**验收。** 33 条的变化只有这句文字，逐条证明。

**已定（协调者，2027-01-02）。** 225 条存值只因这句提示更新。不透光的玻璃门，墙前有 300 mm 空隙是界线。**未做。** 399 mm 厚的斜墙，结论仍随角度变。

<a id="rm9-906"></a>

### RM9.906 · 玻璃门和窗的采光还有三处不一致 — `done`（#2847） · P3 · 未估 · 依赖 RM9.853

都是多报警告：门的中心正对两块露天的交界，或天井只盖住不到一半，例如卧室 (0,0) 6000x3000、天井 (0,-3000) 2700x3000、门在 3000；两间卧室对着一半天井、一半室内；外墙上两间共用的玻璃门，画了天井时两间都不亮，留空时只亮一间。另有几个名字要定：`Glazed court`、`主卧带阳台`、`未封闭阳台`、`中庭`。

**验收。** 每种和同位置的窗结论相同；语料里变化的警告逐条列出。

<a id="rm9-907"></a>

### RM9.907 · 两个网页测试要重试才过 — `done`（#2806） · P3 · 未估 · 依赖 RM9.895

系统开的 #2802（`playground/e2e/embed.spec.ts`，空闲时预载读数）和 #2803（`playground/e2e/actions.spec.ts`，示例的 Markdown 显示托管图）：14 天里分别有 4 次和 3 次重试才过。

**验收。** 从留下的记录查出原因，改测试或改页面；不放宽等待时间，不增加重试次数；改后连跑 20 次全过。

<a id="rm9-908"></a>

### RM9.908 · 一个读 Git 路径的测试在 Windows 上超时 — `done`（#2806） · P3 · 未估 · 依赖无

只有它用默认的 5 秒；改为少起进程。

<a id="rm9-909"></a>

### RM9.909 · 很厚的端墙，两条规则量法不同 — `done`（#2847） · P3 · 未估 · 依赖 RM9.893

端墙厚过 1200 mm 时，浴缸规则量到墙面，`W_BOUNDARY_NO_WALL` 量到中线：1400 厚的墙、隔墙离墙面 240，一条不报，另一条说差 940。**验收。** 两条用同一种量法，语料不变或逐条说明。

量法见 [RM-D500](rulings.md#rm-d500)。

<a id="rm9-910"></a>

### RM9.910 · 总尺寸还有两种浅台阶量不准 — `done`（#2835） · P3 · 未估 · 依赖 RM9.706

没有房间的浅凸出（印 4450，`bbox_outer` 说 4800）；斜墙上的浅台阶（北墙 600 厚 `(0,0) (4000,0) (6000,-250)`，东墙 500 厚：读 -300，画出的角约 -584）。另：网格 25.4 时浮点误差丢掉台阶尺寸，网格 250 时 75 mm 的真缝被并掉。**验收。** 四种都和画出的外形一致，或不印总尺寸。

**2027-01-02 收窄（[RM-D93](rulings.md#rm-d93) 照旧）。** 直墙上鼓出去的凸窗和弧墙不算进总尺寸；弧只在那一侧没有平行直边时才定外缘。

<a id="rm9-911"></a>

### RM9.911 · 从另一个门窗量起：挪动、改名和提示都说清连带关系 — `done`（#2809） · P2 · 未估 · 依赖 RM9.799

别的门窗从它量起时，提示说明会一起动；改名、补全和入门上下文认识这种写法。余项：组件放两次时只点名一份；基准在楼梯平台上时不查被带动的门扇。

<a id="rm9-912"></a>

### RM9.912 · 床侧和床尾之间的方角：`clear corners` — `done`（#2809） · P1 · 未估 · 依赖 RM9.868

照[设计](design/bed-corner-clearance.md) §6 的第 1、2 步。余项：`columnMoves` 在旋转的组件里给页面方向。

<a id="rm9-913"></a>

### RM9.913 · 多边形的床也能查方角 — `parked`（有人要时再开，[RM-D495](rulings.md#rm-d495)） · P3 · 未估 · 依赖 RM9.887、RM9.912

同一设计的第 3 步，有人要时再做。

**已定（协调者，2027-01-02，[RM-D495](rulings.md#rm-d495)）。** 保持不开，等有人要。理由：多边形家具不接受 `clear`，也没有"前面"；斜脚或切角的床，角在哪里要先定，而目前没有人要这项检查。RM9.962 那一批没有做它。

<a id="rm9-914"></a>

### RM9.914 · 不透明的 PDF，颜色指令也夹在路径和上色之间 — `done`（#2832，收尾 #2835） · P3 · 未估 · 依赖 RM9.899

来自 pdfkit，规范不允许，读取器都照画。改它会动所有 PDF 的存值，一次做完。另：家具描边读不了带透明度的颜色（`src/elements/glyph-lib.ts`）。

**已定（协调者，2027-01-02）。** 约 80 个 PDF 存值可以随这张卡更新：只有指令次序变，三种读取器画出的像素相同。

<a id="rm9-915"></a>

### RM9.915 · 离开墙的门窗，`fix` 贴到它点名的那面墙 — `done`（#2815） · P2 · 未估 · 依赖 RM9.704

墙的一面跨两间房、或看不到房间时，只给待确认的修法，不自动贴。**验收。** 旋转、镜像、反向书写都不换房间。

<a id="rm9-916"></a>

### RM9.916 · `suggest` 给的窗和提示说的是同一面墙、同一位置 — `doing`（`claude/rm9.916`，要先合最新主线） · P2 · 未估 · 依赖 RM9.832

**验收。** 照任何一边做，警告都消失。

<a id="rm9-917"></a>

### RM9.917 · 改图报告说清位置是按哪条规则定的 — `done`（#2815） · P2 · 未估 · 依赖 RM9.712

位置没动、写法换了也有一行；锁定的件换了规则就算不通过。余项：元素换分区没有行，也没写进 `not_read`。

<a id="rm9-918"></a>

### RM9.918 · 弧形挡土墙的土体带在接头处变窄 — `done`（#2809） · P3 · 未估 · 依赖无

余项：弧接弧、直墙接小半径弧的拐角仍最差短 125 mm；1e-6 mm 的容差对 200 mm 的墙不起作用，可改成按厚度算。

<a id="rm9-919"></a>

### RM9.919 · 检查界限写明，并和代码一致 — `done`（#2809） · P3 · 未估 · 依赖无

相邻容差、净宽等界限在文档里写出默认值。

<a id="rm9-920"></a>

### RM9.920 · 几条提示照做没有用 — `done`（#2815） · P2 · 未估 · 依赖无

双层隔墙、吧台、图例颜色、写了两次的设置。余项：内衬离外墙的空隙超过自身厚度一半时仍报 `interior`；`title` 写两次时 `W_TITLE_OVERFLOW` 标在后一块上。

<a id="rm9-921"></a>

### RM9.921 · 文档里和程序不符的几句 — `done`（#2809） · P3 · 未估 · 依赖无

只改文字。

<a id="rm9-922"></a>

### RM9.922 · 墙变厚度处误报没有合拢（1.88.0 的回退） — `done`（#2809） · P1 · 未估 · 依赖无

余项：不用 `face`、按中线写的 450/200 厚薄墙相接，隔墙离台阶 280、330 mm 时仍误报；`on w at` 的墙延长起点会带走门窗。

<a id="rm9-923"></a>

### RM9.923 · 过道变窄的地方没有报 — `doing`（并入 `claude/rm9.984`） · P2 · 未估 · 依赖无

**验收。** 门口、斜放的家具和两间房之间都按真实留下的宽度报；语料里变化的警告逐条手算。

**已定（[RM-D488](rulings.md#rm-d488)）。** 存值更新；绕行比两边都从门的墙面量起。

<a id="rm9-924"></a>

### RM9.924 · 直墙中间多写一个点，结论不该变 — `doing`（`claude/rm9.924`，要先合最新主线） · P2 · 未估 · 依赖 RM9.704

推拉门误报；五条规则在界限上翻转。**验收。** 插点前后结论逐条相同。

**已定（协调者，2027-01-02）。** 家具碰到门扇仍算挡，不放宽；只修同一张图转个方向答案会变。

<a id="rm9-925"></a>

### RM9.925 · 余下直接按长度剪断文字的地方 — `done`（#2815） · P3 · 未估 · 依赖 RM9.900

核心、3D、命令行和 MCP 都按整字剪，扫描测试挡住新的直接剪法。

<a id="rm9-926"></a>

### RM9.926 · 演练场首次打开少下载 12 KB — `done`（#2815） · P1 · 未估 · 依赖无

量尺寸、表格和修改建议的代码用到才加载。**验收。** 不缺件、不丢诊断，导出等的是被导出那张图；上限不动。

<a id="rm9-927"></a>

### RM9.927 · 家具尺寸写成米时也提醒 — `done`（#2815） · P2 · 未估 · 依赖 AF122

`sofa … size 1.8x0.9` 画出来不到 2 mm。**验收。** 语料里没有误报，提示照抄就对。

<a id="rm9-928"></a>

### RM9.928 · 按墙面写的厚薄墙，经 Plan JSON 来回后变形 — `done`（#2815） · P1 · 未估 · 依赖 RM9.852

**验收。** 来回一次图形不变；写不回去的给出说明。

<a id="rm9-929"></a>

### RM9.929 · 导入 openPLAN3D 报成功，结果却编译不过 — `done`（#2815） · P2 · 未估 · 依赖无

**验收。** 报成功的都能编译，其余说明原因。

<a id="rm9-930"></a>

### RM9.930 · 首选的拼写修法可能改坏整栋楼 — `done`（#2815） · P1 · 未估 · 依赖 RM9.793

**验收。** 不用确认的修法套用后，不多出错误，也不悄悄改变别处。

<a id="rm9-931"></a>

### RM9.931 · 补全和悬停有几处不对 — `done`（#2815） · P3 · 未估 · 依赖无

来自一次只读查错；逐条先写会红的测试。

<a id="rm9-932"></a>

### RM9.932 · 一边解析失败时，改图报告仍说警告消失了 — `done`（#2815） · P2 · 未估 · 依赖 RM9.917

**验收。** 读不出的一边写明无法判断，不算治好。

<a id="rm9-933"></a>

### RM9.933 · `finish` 和 `lint` 说法不一 — `done`（#2815） · P3 · 未估 · 依赖无

**验收。** 同一张图两边结论一致。

<a id="rm9-934"></a>

### RM9.934 · 3D 里的餐桌和带座位的家具，和平面画的不一样 — `done`（#2815） · P2 · 未估 · 依赖无

**验收。** 座位数、朝向和位置都和平面相同，旋转和镜像也一样。

<a id="rm9-935"></a>

### RM9.935 · 导入的组件找不到同一文件里的组件 — `todo`（#2840 合了主体；余审查余项） · P1 · 未估 · 依赖无

**验收。** 按名字导入一个，它用到的同文件组件照常可用，也不漏进导入方。

**审查余项。** `src/diff.ts` 不看语句索引是否读全，只读了一部分的图会当成完整的来比。另一条（`depends.keeps` 算不完时不说明）用 1 至 900 条 `keep` 都没有复现，划掉（[hunt-69.md](hunt-69.md)）。

<a id="rm9-936"></a>

### RM9.936 · 车库净宽和朝向室内的窗 — `done`（#2847） · P2 · 未估 · 依赖无

两处判断漏报。**验收。** 各有一张会红的图，语料变化逐条说明。

存值的更新见 [RM-D487](rulings.md#rm-d487)。

<a id="rm9-937"></a>

### RM9.937 · 一次查错找到的过时文档句子 — `todo`（#2847 合了主体；余 `core-compiler.md` 一句） · P3 · 未估 · 依赖无

只改文字。

另：`.claude/rules/core-compiler.md` 说屋顶子句的检查在 `src/elements/roof.ts`，实际已搬到 `src/elements/roof-body.ts`；改时留意字节上限。

<a id="rm9-940"></a>

### RM9.940 · PDF 丢掉 `rgb()`、`hsl()` 颜色，文字偏低 — `done`（#2829） · P2 · 未估 · 依赖无

PNG 是红墙，PDF 成了黑墙，也没有提示；所有文字约低 0.2 个字高，中文会碰到尺寸线。**验收。** 两种输出的颜色相同、文字位置一致。

<a id="rm9-941"></a>

### RM9.941 · DXF 里补上指北针和图签 — `done`（#2829） · P3 · 未估 · 依赖 RM9.940

参考文档说它们能导出，实际没有。比例尺仍不画，文档写明原因。**验收。** 用独立工具读回，量取不受影响。

<a id="rm9-942"></a>

### RM9.942 · 接头处要拆的墙仍被当成墙 — `done`（#2847） · P3 · 未估 · 依赖 RM9.893

400 厚的 L 形拆除墙把 500 mm 的缺口算成 300，不报（`src/analyze/edge-cover.ts`）。**验收。** 按真实缺口报。

<a id="rm9-943"></a>

### RM9.943 · 薄弧墙上，3D 可能多画窗台 — `done`（#2840） · P3 · 未估 · 依赖 RM9.850

墙厚 300、弧半径 3000、窗在 51%，平面没有，3D 却有（`scene3d/build.ts`）；整段半圆的窗仍走直窗台的画法。

<a id="rm9-944"></a>

### RM9.944 · 弧形房间的自动尺寸还有两处 — `done`（#2835） · P3 · 未估 · 依赖 RM9.776

`dims auto walls` 止于 3750.5；半圆外墙仍印 5000/2600；弧旁有倒角时停在倒角。**验收。** 印到画出的外缘，或不印。

**2027-01-02 收窄（[RM-D93](rulings.md#rm-d93) 照旧）。** “印到画出的外缘”只用于那一侧没有平行直边的情形，和 [RM9.910](#rm9-910) 一起做。

<a id="rm9-945"></a>

### RM9.945 · 英制厚墙图，编译期仍按整毫米判断 — `done`（#2838） · P3 · 未估 · 依赖 RM9.839

齐平、家具朝向、门开向、门窗表的房间列；弧边和共用的边也是。三段 `if` 的图能骗过取整的中点判断。

<a id="rm9-946"></a>

### RM9.946 · 采光余下的几处 — `done`（#2847） · P3 · 未估 · 依赖 RM9.705

玻璃门对面相距 300 mm 的房间，缝里有墙也算透光；比墙厚还浅的房间不进门窗表；533 mm 斜墙旋转后结论可能变；`Bedroom with balcony` 仍算露天，可封闭名称缺 `verandah`。

<a id="rm9-947"></a>

### RM9.947 · 平屋面低于草坪时，楼梯平台报错高度 — `done`（#2835） · P3 · 未估 · 依赖 RM9.803

先消掉只有屋面正好同高的误报，见[设计](design/lawn-landing-height.md)。另：楼梯检查超限时 `furnish` 当作没有禁放范围，也不说明。

<a id="rm9-948"></a>

### RM9.948 · 核对 DXF 门洞的脚本，六处余项 — `done`（#2831） · P3 · 未估 · 依赖 AF108

两扇同宽的门、并排的门、旧弧的容差、弧墙的近邻、整圆的说明、合并重复启动（`scripts/dxf-receiver/door-move.ts`）。

**余下。** 坐标不是有限数的点会进轮廓索引，归 [RM9.998](#rm9-998)。

<a id="rm9-949"></a>

### RM9.949 · 错开的推拉门，净宽按整个门洞估 — `done`（#2847） · P3 · 未估 · 依赖 AF106

1500 mm 估 1440，实际约一半。先看[两扇推拉门的读法](design/two-leaf-sliding-door.md)再定。

**已定（[RM-D486](rulings.md#rm-d486)）。** 两扇的 `sliding` 按一扇算，是门洞的一半，和 `glazed_sliding` 一样。

<a id="rm9-950"></a>

### RM9.950 · 长名字和长尺寸文字超出纸边 — `done`（#2838） · P3 · 未估 · 依赖 RM9.715

撑大页面并报 `W_DRAWING_OVERFLOW`。半成品在 `wip/claude/rm9715-page-edge`，约 500 字节，等嵌入页有余量。

<a id="rm9-951"></a>

### RM9.951 · `E_OPENING_NIB` 看不见的隔墙 — `done`（#2840） · P3 · 未估 · 依赖 RM9.704

只靠端帽碰到的隔墙、从中段穿过的弧墙，按房间关系写的门窗能编译到它们上面，只有 `lint` 报；组件画的柱子，修法看不到。

<a id="rm9-952"></a>

### RM9.952 · 贴回可粘贴文字时发现的六处 — `done`（#2838） · P3 · 未估 · 依赖 AF117

见[报告](../ai-first-language/paste-sweep.md)：墙只画到门边、无障碍马桶的提示引出新警告、房间已删时猜错、`keep` 猜到自己、重叠警告只标一扇、`suggest` 把有警告的排在前面（归 RM9.864）。

<a id="rm9-953"></a>

### RM9.953 · 改 Plan JSON 里的坐标，有时不起作用也不提示 — `done`（#2847） · P3 · 未估 · 依赖 RM9.928

按关系定位的门、居中的家具改了 `x`、`y` 没有反应；循环写的尺寸线来回后多出重叠警告；`W_DIM_NO_WALL` 来回后消失。

**已定（[RM-D499](rulings.md#rm-d499)）。** 只警告，不改写成坐标。余下的来回差别归 [RM9.1024](#rm9-1024) 至 [RM9.1027](#rm9-1027)。

<a id="rm9-954"></a>

### RM9.954 · 3D 窗下的地面，按网页读到的和按完整解析读到的不同 — `done`（#2840） · P3 · 未估 · 依赖 RM9.850

`windowFloorSide` 读一个 `compile()` 没有的字段，厚的英制墙上窗台可能不同。

## 找错与复核留下的卡（2027-01-02）

<a id="hunt-59"></a>

### HUNT-59 · 找错：按轮廓画的家具，每条检查读的是不是真的形状 — `done`（只有报告） · P2 · M · 依赖 RM9.887

[报告](https://github.com/ChanMeng666/archlang/blob/wip/codex/hunt-59/REPORT.md)十三条，另有一条画法待定。第 1、8、9 条归 [RM9.959](#rm9-959)，第 6、7 条归 [RM9.960](#rm9-960)，第 3、4、11 条归 [RM9.961](#rm9-961)，其余归 [RM9.962](#rm9-962)。

<a id="hunt-60"></a>

### HUNT-60 · 找错：几个改图命令接连跑，没让改的地方变没变 — `done`（只有报告） · P2 · M · 依赖无

[报告](https://github.com/ChanMeng666/archlang/blob/wip/codex/hunt-60/REPORT.md)十条（F1 至 F10），另有三个要定的问题，答案是 [RM-D483](rulings.md#rm-d483)。F1、F2、F10 归 [RM9.963](#rm9-963)，F3、F4、F5、F8 归 [RM9.964](#rm9-964)，F6、F7、F9 归 [RM9.965](#rm9-965)。

<a id="hunt-61"></a>

### HUNT-61 · 找错：3D 和平面图是不是说同一件事 — `done`（只有报告） · P2 · M · 依赖无

[报告](https://github.com/ChanMeng666/archlang/blob/claude/hunt-61/HUNT-61-report.md)对照了 619 张图和 80 张生成的图，六条。F1 归 [RM9.968](#rm9-968)，F2 归 [RM9.969](#rm9-969)，F5 归 [RM9.982](#rm9-982)，F3、F4、F6 归 [RM9.983](#rm9-983)。

<a id="hunt-62"></a>

### HUNT-62 · 找错：一套图纸自己对不对得上 — `done`（只有报告） · P3 · M · 依赖无

[报告](https://github.com/ChanMeng666/archlang/blob/claude/hunt-62/report/REPORT.md)：约 1,300 张生成的图上，平面、剖面、立面、屋顶平面和各张表彼此一致；四条小处都归 [RM9.967](#rm9-967)。

<a id="rm9-939"></a>

### RM9.939 · 多边形家具的收尾（补完外部 PR 2783） — `done`（#2815） · P1 · M · 依赖 RM9.887

各条检查按轮廓读。审查留下的几处归 [RM9.990](#rm9-990)。

<a id="rm9-955"></a>

### RM9.955 · 设备前方净深的收尾（补完外部 PR 2812） — `done`（#2815） · P2 · S · 依赖 RM9.883

净深加大以后，后面的墙也要读到。审查时另发现一处原有的误报，归 [RM9.991](#rm9-991)。

<a id="rm9-956"></a>

### RM9.956 · 设计稿：三道以上厚薄不同的墙交于一点（外部用户，issue 2822） — `done`（#2829） · P1 · S · 依赖无

[设计稿](design/wall-junction-of-three.md)量了仓库里的 31 个交点，只给数字和建议。裁定是 [RM-D479](rulings.md#rm-d479)，实现是 [RM9.994](#rm9-994)。

<a id="rm9-957"></a>

### RM9.957 · 岛台沿一条边放凳子，台面外挑（外部用户，issue 2780） — `done`（#2835） · P1 · M · 依赖 RM9.890

**背景。** 提需求的人已同意[设计稿](design/island-edge-seating.md)。

**范围。** 第一步只做一条边：矩形写 `seating bottom`，多边形写 `seating edge from (x,y) to (x,y)`，后接 `stools <n> overhang <mm>`，可选 `clear behind <mm>`。平面、检查、`repair`、Plan JSON 和 3D 都读它。

**验收。** 设计稿的 “Acceptance checks” 逐条有测试，含他的五边形岛台、镜像和旋转；写第二条 `seating` 有明确的错误；没写 `seating` 的图逐字节不变。

**不许。** 不做几条边、凹的轮廓和自动张数。

<a id="rm9-958"></a>

### RM9.958 · 高柜里从下到上的四段电器（外部用户，issue 2782） — `done`（#2829、#2861） · P1 · M · 依赖 RM9.891、RM9.957

`sections` 语法和 3D 的四段都已合，照[设计稿](design/stacked-appliances.md)。发布后在 #2782 告诉对方。

**验收。** 四段高 300、600、450、1050 mm，分界正好在写下的高度；没写 `sections` 的高柜，图和 GLB 逐字节不变。

**不许。** 不做暖盘抽屉。

<a id="rm9-959"></a>

### RM9.959 · 多边形家具相叠的漏报、误报，和叫人删掉唯一电视的提示 — `done`（#2835） · P1 · M · 依赖 HUNT-59

**背景。** 两件 L 形岛台共用一大块台面却不报；不到 1 mm 的接触反而报；多边形的电视柜不画电视，提示却叫人删掉唯一的电视。

**范围。** `src/geometry/polygon.ts` 的相叠判断、`src/lint/rules/furniture.ts`。相叠由内部是否相交得出，不加特例。

**验收。** 结论和同形状的矩形拼法一致，旋转、镜像、倒着写都一样；语料里多出和少掉的警告逐条列出。

**不许。** 不抬计步上限。

<a id="rm9-960"></a>

### RM9.960 · 台阶形家具旁的门洞净宽、落地窗前的遮挡，按局部量 — `done`（#2838） · P2 · M · 依赖 HUNT-59

**背景。** 一段只伸进 1 mm 的台面沿用了另一段的深度，1900 mm 的通道读成 200；离窗很远的一段贴着墙，就算成贴着整扇窗。

**范围。** `src/lint/outline-steps.ts`、`src/lint/clearance-measure.ts`，出口前的提示一并核对。

**验收。** 直角、斜角和圆角的轮廓都按门前、窗前那一段量；提示给的移动距离照做就够；八种摆放结果一样。

<a id="rm9-961"></a>

### RM9.961 · 家具四周留空的三处误判 — `done`（#2840） · P2 · S · 依赖 HUNT-59

**背景。** 见 [ADR 0029](../../adr/0029-furniture-relations.md)。`within` 用了整件家具的伸出，没有只看留空带里的那部分；建议移动时轮廓没有跟着移，照做反而挡住另一件；正好沿桌边的椅子，矩形报、多边形不报。

**验收。** 三例和同形状的矩形结论一致，移动建议照做后不出新警告。

<a id="rm9-962"></a>

### RM9.962 · 多边形家具余下的六处 — `done`（#2851） · P2 · M · 依赖 RM9.957、RM9.855、RM9.858、RM9.942、RM9.909

**范围。** [HUNT-59](#hunt-59) 的第 2、5、10、12、13、14 条：岛台空角里的椅子编译不过；短短一截岛台让整条缺墙的边界不报；和柱子正好相碰时，`repair` 说不出是哪一件；没有标签的拼错种类不提示；Plan JSON 的尺寸写成文字不报；多边形的抽油烟机盖住灶台。

**验收。** 每条先写改前会红的测试。抽油烟机照 [RM-D482](rulings.md#rm-d482)：虚线、不填色。

第 10 条（和柱子正好相碰）在 `src/repair.ts`，归 [RM9.888](#rm9-888)；审查余项归 [RM9.1077](#rm9-1077)。

<a id="rm9-963"></a>

### RM9.963 · `fix` 和 `transform` 不再悄悄破坏原本成立的硬约束 — `done`（#2847） · P1 · M · 依赖 HUNT-60

**背景。** `fix` 只比违规的总数，修好一条就能抵掉弄坏的另一条；缩放后另一条分支里新出现的坏约束没有算进去；只输出 JSON 时却说写了文件。

**范围。** `src/fix-pass.ts`、`src/cli/commands-transform.ts`。另按 [RM-D483](rulings.md#rm-d483)，`fix` 不做会让原本放得下的图纸溢出的改动，并说明原因。

**验收。** 原来成立的硬约束改后都成立，否则不写入；原图本来就坏的、`--force` 和软约束不误拒。

<a id="rm9-964"></a>

### RM9.964 · 改图报告里的四处不实 — `done`（#2851） · P2 · M · 依赖 RM9.957、RM9.959、RM9.855、RM9.858

**范围。** [HUNT-60](#hunt-60) 的 F3、F4、F5、F8：缩放后两间房新叠了一条窄边却写入；尺寸线端点差 100 mm，报告说误差为零；`furnish` 的说明指到了别的文件；照常编译的组件参数被说成没有编译。

**验收。** 每条走真正的命令行，改前会红。缩放后家具又碰到墙，照 [RM-D483](rulings.md#rm-d483) 只报告，不拦。

<a id="rm9-965"></a>

### RM9.965 · `finish` 插入的位置写准，`repair` 的文字记录带上楼层 — `done`（#2840） · P3 · S · 依赖 HUNT-60

**背景。** `paper` 插到了 `scale` 和它的注释之间；标题记录的位置和真正插入的不同；两层各有同名家具时，文字记录分不清是哪一层。

**验收。** 按记录逐条重放，结果和输出逐字节相同；单层图的文字不变；`fix` 结束时若还能再改，文字和 JSON 都说明（[RM-D483](rulings.md#rm-d483)），JSON 只加字段。

<a id="rm9-966"></a>

### RM9.966 · pdfkit 升到 0.21 — `parked`（等 2.0，[RM-D481](rulings.md#rm-d481)） · P3 · S · 依赖 RM9.67 阶段 B

**背景。** 0.21 的依赖要 Node 20.17 以上。在 Node 18 上，npm 会不声不响地跳过它，PDF 就导不出来。现在留在 0.20.2。

**验收。** 2.0 放弃 Node 18 时再升；升级前后 PDF 的内容逐项对照。

<a id="rm9-967"></a>

### RM9.967 · 屋顶平面漏标的三处标高，和各张图的小数点写法 — `done`（#2835） · P3 · S · 依赖 HUNT-62

**背景。** 用 `edges` 写的单坡屋顶不标高的一侧；屋脊中点旁有天窗时不标屋脊；厚女儿墙不标顶高。`sheet text { decimal }` 只管平面图。

**范围。** 在 `packages/archlang-3d/`。小数点照 [RM-D484](rulings.md#rm-d484) 管到剖面、立面和屋顶平面。

**验收。** 标高和立面上的一致；没写 `decimal` 的图，数字写法逐字节不变。

<a id="rm9-968"></a>

### RM9.968 · 3D：同一段墙上下叠放的洞口被墙填实 — `done`（#2840） · P1 · M · 依赖 HUNT-61

**背景。** 上下两扇窗，或洞口上方的高窗，在 3D 里整段是实墙，平面却是通的；部分重叠时门洞里留着窗下墙。

**范围。** 共用的那一段，填高度范围减去各洞的并集。

**验收。** 洞口体积由手算写死，含三个洞、高低不同、弧墙、门和窗；没有重叠洞的图，网格逐字节不变。

<a id="rm9-969"></a>

### RM9.969 · 3D：两条 `roof overhang` 的先后让山墙开了口 — `done`（#2840） · P1 · M · 依赖 HUNT-61

**背景。** 两个屋顶共用一道墙时，换个书写次序，山墙上就多出一个洞。多边形翼房也有一例，原因要查清。

**验收。** 先后不影响结果。

**不许。** 不违反已有的屋顶裁定，拿不准的先问。

**已定（[RM-D502](rulings.md#rm-d502)）。** 共用的墙升到较高的屋面，和书写次序无关。

<a id="rm9-982"></a>

### RM9.982 · 3D：家具穿出坡屋面或高过矮墙时说一声 — `done`（#2840） · P3 · S · 依赖 HUNT-61

**背景。** 判断用的是整层最高的墙，不是家具上方的屋面或它挂的那面墙，所以坡下的衣柜穿出屋面也没有说明。

**验收。** 两例各多一行说明。

**不许。** 不动几何。

<a id="rm9-983"></a>

### RM9.983 · 3D 文件的检查补齐，标题和墙材料的两处说明 — `done`（#2835） · P2 · M · 依赖 HUNT-61

**背景。** `archlang3d check` 会放过缺墙、内外翻转和被清空的模型；标题里有像路径的文字时生成失败；墙的 `material` 在 GLB 里丢了也不说。

**验收。** 三类坏模型都判失败，全部示例仍通过；没跑的检查在 JSON 里写明。真的本机路径仍拦住。墙材料多一行说明。

**不许。** 正常模型的 GLB 字节不变；坏文件给诊断，不抛异常。

<a id="rm9-984"></a>

### RM9.984 · 走廊窄于要求却没有报 — `doing`（`claude/rm9.984`，含 RM9.923） · P2 · M · 依赖无

**背景。** 净宽 750 mm 的走廊，默认规则不报，无障碍建议配置（最低 900）也不报，`describe()` 说最窄处是门。相关：[RM9.923](#rm9-923)。

**验收。** 低于所选规则写明的数就报，给出量到的宽和要求；正好相等不报；直的、L 形、局部变窄、斜墙和弧墙各有例，八个方向一样。

**不许。** 不改默认规则集的数值，不误报合理的房子。

**已定（[RM-D485](rulings.md#rm-d485)）。** 照[设计稿](https://github.com/ChanMeng666/archlang/blob/4b31a39c93a59656e58744a45736175eb174d0e4/docs/plans/product-roadmap/design/passage-clear-width.md)的方案 A：量通道两侧的墙和柱，数值不变。ADR 0008 加一段带日期的补充，更新记录写 **Behaviour change**；会变的警告和存值逐行列出。靠墙的家具归 [RM9.1000](#rm9-1000)。

另把 [hunt-64.md](hunt-64.md) 第 6 条的图作测试：325 mm 的缝，转个方向就读成 700 mm。

<a id="rm9-985"></a>

### RM9.985 · 接待台正面朝来客，不该说它背对房间 — `done`（#2835） · P3 · S · 依赖无

**背景。** `reception_desk` 面向来访者摆放，得到 `W_FIXTURE_BACK_TO_ROOM`。

**范围。** 吧台、收银台、讲台这类人在后面工作的家具一并核对，列出各自的正面。

**验收。** 朝来客不报，正面贴着墙仍报；八个方向一样；图形不变。

**不许。** 不按房间名猜。

**已定（[RM-D501](rulings.md#rm-d501)）。** 不高于 1200 mm 的墙可以隔着接待。**余下。** `anchor`、`against` 没写朝向时，仍把来客一侧放在墙边；多边形房间不判断。

<a id="rm9-986"></a>

### RM9.986 · `suggest`：建议要看墙的另一侧、别的门扇和墙角 — `done`（#2847） · P2 · M · 依赖 RM9.807

**范围。** [审计报告](repair-suggest-audit.md)的第 7、8、9、13、14 类。

**验收。** 每类用报告里的最小图作测试；建议贴回后，所说的警告消失，也不带来新警告；没有合适位置就说没有；八个方向一样。用同一批种子改前改后各跑一遍，按类列数。

<a id="rm9-987"></a>

### RM9.987 · `repair`：十类移错、停错和说不清的情形 — `done`（#2851） · P2 · L · 依赖 RM9.807、RM9.957

**范围。** [审计报告](repair-suggest-audit.md)的第 1 至 6、10、11、12、15 类，都在 `src/repair.ts`。

**验收。** 不把家具停进隔壁房间；移动的距离够用；停下时说明真正的原因。每类用报告里的最小图作测试。

**不许。** 不移动被保护或已固定的东西。

审查余项归 [RM9.1051](#rm9-1051)，另见 [RM9.1074](#rm9-1074)。

<a id="rm9-988"></a>

### RM9.988 · 开发和发布工具的依赖更新 — `done`（#2832） · P1 · S · 依赖无

**背景。** 安全提醒涉及的包只在开发或发布时用到，不在已发布的包里。

**范围。** 只动锁文件，必要时用最小的 `overrides`；版本发布满七天才取。vitest 等 2.0（[RM-D453](rulings.md#rm-d453)）。

**验收。** 每个包都来自官方 registry，没有顺带改动别的包；余下的提醒写明原因。

**进度（2027-01-02）。** 改动在分支 `claude/rm9.988`，审查中。`glob` 留在 14.0.9：`test-exclude` 还不许更高的大版本。

<a id="rm9-989"></a>

### RM9.989 · 圆房间经 Plan JSON 来回，净面积会变 — `done`（#2861） · P3 · S · 依赖 RM9.928

有 `grid` 时，Plan JSON 带上圆的圆心和半径。没有 `grid` 的圆房间归 [RM9.1025](#rm9-1025)。

**验收。** 来回一次，轮廓和净面积都不变；已对齐的图输出不变。

<a id="rm9-990"></a>

### RM9.990 · 轮廓家具和多边形房间，仍按外框读的几处 — `done`（#2851） · P3 · M · 依赖 RM9.939、RM9.962

**范围。** `src/analyze/contacts.ts`、`src/suggest.ts`、`src/lint/rules/room-past-roof.ts`、`src/lint/stair-redraw.ts`、`W_BED_UNDERSIZED`、`src/lint/fixture-paste.ts`（U 形台面中间空着，仍报 `W_FURN_CLEARANCE`）。另：多边形房间的外框取自清理前的点（`src/elements/room.ts`）。先扣掉 HUNT-59 各卡已修的。

**验收。** 每处和同形状的矩形拼法结论相同；矩形家具的输出不变。

<a id="rm9-991"></a>

### RM9.991 · 隔着墙的家具不该算挡住马桶 — `todo` · P3 · S · 依赖 RM9.955

**背景。** 默认设置下，WC 前 250 mm 处是墙，墙后有一把扶手椅，仍报 `W_FURN_CLEARANCE`。是原有的行为。

**验收。** 墙后的家具不算；墙前的照报；语料里少掉的警告逐条列出。

<a id="rm9-992"></a>

### RM9.992 · 一次 `fix` 里，墙还没读对就把窗贴到另一面墙 — `done`（#2851） · P2 · S · 依赖 RM9.915

**背景。** 墙语句拼错时，`wall exterior` 只剩另一面匹配；同一次 `fix` 改好拼写，又把窗贴了过去。

**范围。** 图里还有 `E_PARSE` 时，离开墙的门窗只给待确认的修法。

**验收。** 例图里窗仍在原来的墙上；没有解析错误的图，`fix` 结果不变。

<a id="rm9-993"></a>

### RM9.993 · 夜间在 Windows 上超时的 `test/tools-remodel.test.ts` — `done`（#2847） · P3 · S · 依赖 TR55

**背景。** 2027-01-01 的夜间，“check_status.py derives every hand-written record” 到了 120 秒的时限，没有断言失败。

**范围。** 先量，再把这一条拆开或去掉重复的启动。

**不许。** 不减断言；不抬时限，要抬先问（[RM-D308](rulings.md#rm-d308)）。

`check_status.py` 的用例分成四条测试，用例、时限和断言不变（TR62）。

<a id="rm9-994"></a>

### RM9.994 · 三个直墙端头交于一点，厚的一端停在写下的那一点（外部用户，issue 2822） — `done`（LB-Mike 的 #2837，随 #2861 合） · P1 · M · 依赖 RM9.956

按 [RM-D479](rulings.md#rm-d479)，数字见[设计稿](design/wall-junction-of-three.md)，ADR 0027 已修订。只限三个直墙端头、两个相对、一个垂直、点上没有别的。

**不许。** 不扩到四个以上端头或别的角度。

余项归 [RM9.1018](#rm9-1018)。

<a id="rm9-995"></a>

### RM9.995 · Plan JSON 分不清作者写的数和默认值 — `done`（#2861） · P2 · M · 依赖 RM3.1 后半

作者没写的高度和 id 记在 `defaults`，读回时不补写；`on <墙> at …` 原样写回，写不回的列进 `dropped`。

**不许。** 已有字段的含义不变，只加字段。

<a id="rm9-996"></a>

### RM9.996 · 组件里放的门，要查得到它在哪面墙上 — `done`（#2861） · P2 · S · 依赖无

放置之后按位置找外层的墙（[RM-D504](rulings.md#rm-d504)，ADR 0016）。

**验收。** 组件里的门窗和直接写的一样给出宿主墙；旋转、镜像和放两次都对；没有组件的图输出不变。

<a id="rm9-997"></a>

### RM9.997 · 正好叠 1 mm 时，`repair` 和 `lint` 说法不一 — `todo` · P3 · S · 依赖 RM9.957、RM9.959

**背景。** 一件多边形家具压进另一件正好 1 mm，`repair` 列为没解决，`lint` 不报。

**验收。** 两边用同一条界线；1 mm 两侧各一例，矩形和多边形一样。

**并入 [RM9.1006](#rm9-1006)。** 实际接触不到 1 mm 而外框相叠超过 1 mm 的，也照同一条界线。另两处：步数用完后不再查后面的设备，要说明；圆凳那条测试离界线太远。在 `src/repair.ts` 和 `furniture-relations.ts` 的 `onPlacedStool`。

<a id="rm9-998"></a>

### RM9.998 · 两处小事：跳过了哪些检查要说明，DXF 脚本要拒收坏坐标 — `done`（#2851） · P3 · S · 依赖 RM9.948

一、`validate --strict --json` 不说哪些规则族没有跑。二、`scripts/dxf-receiver/door-move.ts` 把坐标不是有限数的点放进了轮廓索引。

**验收。** JSON 只加字段，写明跳过的规则族；坏坐标给出说明，不影响其余的比较。

<a id="rm9-999"></a>

### RM9.999 · `rendered` 主题读不了带透明度的地面颜色 — `done`（#2851） · P3 · S · 依赖 RM9.914

**背景。** `src/elements/room.ts` 的 `roomFloorFill` 不认带透明度位数的颜色。

**验收。** 带和不带透明度的写法都画对，SVG 和 PDF 一致；现有的图不变。

<a id="rm9-1000"></a>

### RM9.1000 · 通道净宽把靠墙的家具也算进去 — `todo` · P3 · M · 依赖 RM9.984

**背景。** [RM-D485](rulings.md#rm-d485) 的第二步。柜子把 1900 mm 的走廊占到只剩 600 mm，现在不报。

**范围。** 先改正会因此报警的示例图（[设计稿](https://github.com/ChanMeng666/archlang/blob/4b31a39c93a59656e58744a45736175eb174d0e4/docs/plans/product-roadmap/design/passage-clear-width.md)估约 13 张，以实现时量到的为准），再把家具计入。

**验收。** 量到的宽和要求都写进提示；改正后的示例没有新警告；语料里变化的警告逐条列出。

**不许。** 不改要求的数值；只管通道，不管别的房间。

<a id="hunt-63"></a>

### HUNT-63 · 找错：岛台座位、几个包的命令，和 `suggest` — `done`（#2847） · P3 · M · 依赖 无

[报告](hunt-63.md)，8 条，归 [RM9.1038](#rm9-1038)、[RM9.1039](#rm9-1039)、[RM9.1040](#rm9-1040)、[RM9.1041](#rm9-1041)、[RM9.1042](#rm9-1042)。

<a id="hunt-64"></a>

### HUNT-64 · 找错：尺寸、围合和走得通的提示 — `done`（#2851） · P3 · M · 依赖 无

[报告](hunt-64.md)，6 条，归 [RM9.1052](#rm9-1052)、[RM9.1053](#rm9-1053)、[RM9.1054](#rm9-1054)、[RM9.1055](#rm9-1055)；第 6 条是 [RM9.984](#rm9-984) 和 [RM9.1000](#rm9-1000) 的测试。

<a id="hunt-65"></a>

### HUNT-65 · 找错：按文档使用已发布的包 — `done`（#2851） · P3 · M · 依赖 无

[报告](hunt-65.md)，9 条，归 [RM9.1067](#rm9-1067)、[RM9.1068](#rm9-1068)。

<a id="hunt-66"></a>

### HUNT-66 · 找错：别的程序读我们的文件 — `done`（#2851） · P3 · M · 依赖 无

[报告](hunt-66.md)，3 条，归 [RM9.1069](#rm9-1069)、[RM9.1070](#rm9-1070)、[RM9.1071](#rm9-1071)。没有一份文件是坏的。

<a id="hunt-67"></a>

### HUNT-67 · 找错：家具与自动布置 — `done`（#2851） · P3 · M · 依赖 无

[报告](hunt-67.md)，7 条，归 [RM9.1073](#rm9-1073)、[RM9.1074](#rm9-1074)、[RM9.1075](#rm9-1075)、[RM9.1076](#rm9-1076)。

<a id="hunt-68"></a>

### HUNT-68 · 找错：还没发布的改动合在一起对不对 — `done`（#2856） · P3 · M · 依赖 无

[报告](hunt-68.md)，5 条，归 [RM9.1096](#rm9-1096) 至 [RM9.1100](#rm9-1100)。两句更新记录说得过头，已改。图、DXF 和 `describe` 没有发现错。

<a id="hunt-69"></a>

### HUNT-69 · 核对：旧卡哪些还成立，先做哪些 — `done`（#2856） · P3 · M · 依赖 无

[报告](hunt-69.md)，查了 55 张卡和 163 条 backlog。建议的改动已照做，做的次序见 [handoff.md](handoff.md) §2。

<a id="rm9-1001"></a>

### RM9.1001 · 楼梯口下面只有屋面、高度又没写时，不下结论 — `done`（#2851） · P2 · S · 依赖 RM9.947

坡屋面、没写 `eaves` 的屋面，或下层没写 `height`，`W_STAIR_NO_LANDING` 都不再说没有地面。

<a id="rm9-1002"></a>

### RM9.1002 · `repair` 挪岛台时，把凳子往对面墙里推得更深 — `dropped`（并入 RM9.1076） · P2 · S · 依赖 RM9.957、RM9.855、RM9.987

验收和背景都在 [RM9.1076](#rm9-1076)。

<a id="rm9-1003"></a>

### RM9.1003 · 几个房间都被同一扇门限制，警告只说最先写的那间 — `done`（#2856） · P2 · S · 依赖 无

**验收。** 受影响的房间都说到；房间换书写次序、图转向或镜像，说的一样。

<a id="rm9-1004"></a>

### RM9.1004 · `plugins` 写错形状时不出声；插件自建的环境少一项 — `done`（#2861） · P2 · S · 依赖 无

错形状报 `E_PLUGIN_SHAPE`；插件自建的环境里，`from … to jamb` 也量得出来。

<a id="rm9-1005"></a>

### RM9.1005 · 要拆的墙后面接着保留的墙，通道量得太宽 — `done`（#2851） · P2 · S · 依赖 RM9.942

原来读成 700 mm，实际 300 mm。改为量到保留的墙画出来的面。

<a id="rm9-1006"></a>

### RM9.1006 · `repair` 和座位重画的检查，与 `lint` 用的不是同一条重叠界线 — `dropped`（并入 RM9.997） · P3 · S · 依赖 无

内容都写进了 [RM9.997](#rm9-997)，一张卡做完。

<a id="rm9-1007"></a>

### RM9.1007 · 单坡屋面的高边写成 `wall` 时，屋顶平面漏标高 — `done`（#2847） · P2 · S · 依赖 RM9.967

补上标高，和写成坐标时一样。

<a id="rm9-1008"></a>

### RM9.1008 · 分成三段写的环形墙，和一段写的读法一样 — `done`（#2847） · P2 · S · 依赖 无

房间、尺寸和检查不再随分段变化。余项归 [RM9.1028](#rm9-1028)。

<a id="rm9-1009"></a>

### RM9.1009 · “往回挪”的提示不看别的家具和岛台后面要留的空 — `done`（#2856，与 RM9.1022 一起做） · P2 · S · 依赖 RM9.957

**验收。** 照提示改了以后，不出现新的警告；没有这样的位置就不给数。

<a id="rm9-1010"></a>

### RM9.1010 · 门洞前的多边形家具，提示给的挪法真能让开 — `done`（#2847） · P2 · S · 依赖 无

给最短的、不会撞进别的墙的挪法；穿过墙的家具往墙外挪，不沿墙推。

<a id="rm9-1011"></a>

### RM9.1011 · 薄弧墙上窗台板的余项 — `done`（#2847） · P2 · S · 依赖 RM9.943

窗台和窗台板按墙的实际厚度画。

<a id="rm9-1012"></a>

### RM9.1012 · MCP 的 `fix` 做了四轮就停，没说还能接着做 — `done`（#2851） · P2 · S · 依赖 无

**验收。** 还有可改的地方时，回答写明没做完，可以再调用一次；做完了就不说。

<a id="rm9-1013"></a>

### RM9.1013 · `sofa_l` 按画出来的 L 形查重叠 — `done`（#2856） · P2 · S · 依赖 RM9.887

空着的那个角可以放茶几（#2836）。门扇仍按整个外框查。

<a id="rm9-1014"></a>

### RM9.1014 · 门扇扫过旁边推拉门的轨道或门板，没有报；门扇比开进去的房间还长，也没有报 — `todo` · P2 · S · 依赖 无

**背景。** 平开门的门扇打开时，扫过相邻 `barn` 或 `sliding` 门的门板或轨道，`lint` 不说。在 `examples/riverside-house.arch` 里看到。

**验收。** 一张只有两扇门的小图先红后绿；门扇擦不到轨道时不报；图转向、镜像结论不变。示例新出的警告逐条列出。

**门扇太长。** [hunt-69.md](hunt-69.md#groups) 的新发现：走廊两墙之间 600 mm，门扇 850 mm，打开会穿过对面的墙，`compile` 和 `lint` 都不说。400 和 800 mm 也一样。测试图在那份报告的 “New, on no card” 一节。门扇刚好放得下时不报。

<a id="rm9-1015"></a>

### RM9.1015 · 外墙分两句写、首尾相接时，交界处仍算整堵墙 — `done`（#2851） · P2 · S · 依赖 无

`W_BOUNDARY_NO_WALL`、`W_ROOM_NOT_ENCLOSED` 不再多报缺口。两堵墙厚薄不同的归 [RM9.1057](#rm9-1057)。

<a id="rm9-1016"></a>

### RM9.1016 · 朝敞廊开的窗，房间仍被说没有采光 — `done`（#2861） · P2 · S · 依赖 RM9.905

朝敞廊开的窗，房间改说“没有检查采光”，不再说没有采光。围起来的门廊照旧。West Gwinnett 那张图的 Room C 仍有警告，归 [RM9.1083](#rm9-1083)。

<a id="rm9-1017"></a>

### RM9.1017 · 演练场的 Suggest 按钮和 Lint 列表跟上当前的图 — `done`（#2851） · P2 · S · 依赖 无

`W_ROOM_DISCONNECTED`、`W_NO_ENTRANCE`、`W_BATH_VIA_BEDROOM` 都会带出按钮；换规则后列表立刻更新；没读到的水院子会说明。

<a id="rm9-1018"></a>

### RM9.1018 · 三墙交点改好后，还有三处按旧的方头读 — `todo` · P2 · S · 依赖 RM9.994（已合）

**背景。** 步行网格、标签位置和柱子的部件，仍把第三道墙的端头当成完整的方头。

**范围。** 三处都读新的端头；找交点的扫描计入步数；ADR 0027 写明，线上多写一个点时端头保留。

**验收。** 每处一张三墙交点的小图，改前红、改后绿。没有这种交点的图不变。

<a id="rm9-1019"></a>

### RM9.1019 · 社区作品页收录 beijbom 的 `archlang-studio` — `done`（#2843） · P2 · S · 依赖 无

查看器仍是他的项目（#2834，[RM-D489](rulings.md#rm-d489)）。

<a id="rm9-1020"></a>

### RM9.1020 · `glazed_sliding` 可以写 `slide both`（外部用户，issue 2842） — `done`（beijbom 的 #2848，随 #2861 合） · P2 · S · 依赖 RM9.949

活动的两扇在室内一侧，净宽是一半，只用于 `glazed_sliding`（[RM-D492](rulings.md#rm-d492)）。发布后在 #2842 告诉对方，写明哪个版本带上。3D 里四扇还不会开，见 [RM9.1108](#rm9-1108)。

<a id="rm9-1021"></a>

### RM9.1021 · 60 至 62 mm 的薄弧墙，窗台和窗台板画全 — `done`（#2847） · P2 · S · 依赖 无

随 RM9.1011 一起做完，RM9.666 的第三项也核对过。

<a id="rm9-1022"></a>

### RM9.1022 · 带轮廓的家具陷进墙里，读成 0，提示又少说 300 mm — `done`（#2856，与 RM9.1009 一起做） · P2 · S · 依赖 RM9.939

**验收。** 陷入的深度量得对；照提示挪动后不再报；`repair` 挪不了的，提示不提它。

<a id="rm9-1023"></a>

### RM9.1023 · 浅的多边形房间里，门的开向词读对房间 — `done`（#2851） · P2 · S · 依赖 无

`swing inward`、`outward` 按门所在的那一边判断。长方形房间归 [RM9.1066](#rm9-1066)。

<a id="rm9-1024"></a>

### RM9.1024 · Plan JSON 带上楼梯、洞口和楼层的关系 — `todo`（#2861 合了一部分；余楼梯、电梯、楼板洞和楼层关系） · P1 · M · 依赖 RM9.995

**已做（#2861）。** 门窗回到写下的那面墙，没写的 id 和默认高度读回后仍是没写。

**余下。** 见[清单](exchange-gaps.md)的 J1。2027-01-02 在 `main` 上核对：楼梯、电梯和楼板洞仍只供读取，读回后没有了；楼层的编号和名字也没有。导出时有提示。楼层的关系和 [RM9.1059](#rm9-1059) 一起做。

**验收。** 导出再读回，这些都还在；读不回的字段有提示。

<a id="rm9-1025"></a>

### RM9.1025 · 圆房间经 Plan JSON 来回，仍是圆 — `todo` · P2 · S · 依赖 RM9.995（已合）

**背景。** 见[清单](exchange-gaps.md)的 J2：圆房间回来成了多边形，有 `grid` 时每个角还会再取整。

**验收。** 来回一次后仍写成 `circle`，图、面积和检查都不变。

**已做一部分。** 有 `grid` 时，圆心和半径已经带上（[RM9.989](#rm9-989)，#2861）。没有 `grid` 的圆房间仍写成 48 边形。

<a id="rm9-1026"></a>

### RM9.1026 · 房间名的位置经 Plan JSON 来回不丢 — `todo` · P3 · S · 依赖 RM9.995（已合）

**背景。** 见[清单](exchange-gaps.md)的 J3：`label … at` 只在 `dropped` 里提到，读回后没有了。

**验收。** 写过的位置来回不变；没写的不补一个。

<a id="rm9-1027"></a>

### RM9.1027 · 带点的 id 从 Plan JSON 读得回来 — `todo` · P2 · S · 依赖 RM9.995（已合）

**背景。** 见[清单](exchange-gaps.md)的 J4：组件展开后的 id 带点，读回时被拒，而错误文字仍说可以带点。`museum-wings` 和 `kit-of-parts` 两个示例读不回来（原 RM9.1060）。

**验收。** 两个示例能读回，改图后 id 不变；拒收的 id，文字和实际一致。

<a id="rm9-1028"></a>

### RM9.1028 · 凸窗后的单个房间量到了凸窗尖；向内的弧分段后端头变方 — `done`（#2861） · P2 · S · 依赖 RM9.1008

**验收。** 房间尺寸量到墙，不量到凸窗的尖；同一条弧分几段写，端头一样。

<a id="rm9-1029"></a>

### RM9.1029 · `npm i -g archlang-mcp` 装好后一启动就退出 — `done`（#2847） · P2 · S · 依赖 RM9.972

短名包从全局安装也能正常启动，有测试。

<a id="rm9-1030"></a>

### RM9.1030 · 帮助文字的包腾出余量 — `done`（#2847） · P2 · S · 依赖 无

重复的参数说明只印一次，内容不少。

<a id="rm9-1031"></a>

### RM9.1031 · 蹲便器 `squat_wc` 和 `W_ACCESSIBLE_WC_NO_SEAT` — `done`（#2851） · P2 · S · 依赖 RM9.979

移植自 huqiaohaoufo 的分支，已署名。无障碍卫生间只有蹲便器时警告，能读「无障碍」。尺寸是惯例，不引用标准。见[评审](design/regional-fixtures.md)。

<a id="rm9-1032"></a>

### RM9.1032 · 从官方原文读蹲便器要留的空间 — `parked`（有人能打开中国、印度、日本的官方原文时） · P3 · S · 依赖 RM9.1031

只做文档，见[评审](design/regional-fixtures.md)的卡 B。没读到原文的数不写进规则。

<a id="rm9-1033"></a>

### RM9.1033 · 每个元素可以带上源文件里的位置 — `done`（#2851） · P2 · S · 依赖 RM9.978

可选开关，见[清单](exchange-gaps.md)的 S1、S2。

<a id="rm9-1034"></a>

### RM9.1034 · 目录里的家具尺寸可以当数据读 — `done`（#2851） · P2 · S · 依赖 RM9.978

见[清单](exchange-gaps.md)的 S3。

<a id="rm9-1035"></a>

### RM9.1035 · 结构说明写明 `offset` 量到家具中心 — `done`（#2851） · P3 · S · 依赖 RM9.978

见[清单](exchange-gaps.md)的 S4。连同 `tools/extend-without-fork/README.md` 里一句过时的话。

<a id="rm9-1036"></a>

### RM9.1036 · 每件家具说明是落地、垫在下面还是挂在上方 — `done`（#2852） · P3 · S · 依赖 RM9.978

见[清单](exchange-gaps.md)的 S6。

**验收。** 和 `lint` 用的是同一个判断；固定还是可移动不由我们说。

<a id="rm9-1037"></a>

### RM9.1037 · `describe()` 的墙带上 `load_bearing` — `dropped`（铁律 D25 不许；Plan JSON 那半还没做，见清单 J11） · P3 · S · 依赖 RM9.978

见[清单](exchange-gaps.md)的 S9。

**验收。** 作者写了才有这一项；没写的不说成不承重。

<a id="rm9-1038"></a>

### RM9.1038 · 粗网格下，`suggest` 先给被衣柜挡住的窗 — `done`（#2847 修好，测试随 #2862） · P2 · S · 依赖 无

[hunt-63.md](hunt-63.md) 第 1 条。测试和 [RM9.1073](#rm9-1073) 一起加。

**验收。** 第一条建议照贴后没有新的警告；建议里的宽度和画出的一样。

<a id="rm9-1039"></a>

### RM9.1039 · 岛台的灶台留在柜体上，座位警告说出是哪个岛台 — `done`（#2851） · P2 · S · 依赖 RM9.957

[hunt-63.md](hunt-63.md) 第 2、6 条。

<a id="rm9-1040"></a>

### RM9.1040 · 缺厨房设备的提示，不看你要求留出的空 — `todo` · P3 · S · 依赖 无

**背景。** [hunt-63.md](hunt-63.md) 第 3 条：照 `W_ROOM_MISSING_DEFINING` 的提示放台面，岛台 `clear behind` 要的 900 mm 只剩 700。

**验收。** 提示的位置不占写明的 `clear front`、`clear behind`；没有合适的位置就不给坐标。

<a id="rm9-1041"></a>

### RM9.1041 · 一扇被挡的门有时报两次，`repair` 又说出 `lint` 没给的警告 — `todo` · P3 · S · 依赖 RM9.984

**背景。** [hunt-63.md](hunt-63.md) 第 4、5 条：报一次还是两次，只看岛台放在哪里。

**验收。** 同一个原因只报一次；`repair` 提到的警告，`lint` 里都有。

<a id="rm9-1042"></a>

### RM9.1042 · 3D 包和 MCP 包的 `--help`，以及 Python 包的错误文字 — `done`（#2851） · P2 · S · 依赖 无

[hunt-63.md](hunt-63.md) 第 7、8 条。Python 里改说 `level=1`。

<a id="rm9-1043"></a>

### RM9.1043 · 短名 MCP 包的启动问题 — `dropped`（与 RM9.1029 重复） · P2 · S · 依赖 无

已由 [RM9.1029](#rm9-1029) 做完，余下的文字在 [RM9.1042](#rm9-1042)。

<a id="rm9-1044"></a>

### RM9.1044 · `repair` 把家具推进原本畅通的宽门洞，又去推另一件 — `todo` · P2 · S · 依赖 RM9.987

**背景。** 房间 6000x5000，外墙 200：`opening id=o at (1907,5000) width 1891 wall w`，`furniture bench id=q at (2166,2940) size 2368x1767`，`furniture desk id=z at (2221,4141) size 500x500`。没有一条规则说 `q` 有问题，它却被挪动。

**验收。** `q` 不动；原本走得通的宽门洞，修完仍走得通。

<a id="rm9-1045"></a>

### RM9.1045 · 把「无障碍」读成无障碍房间 — `done`（#2851） · P2 · S · 依赖 无

「非无障碍」不算。在 [RM9.1031](#rm9-1031) 里一起做完。

<a id="rm9-1046"></a>

### RM9.1046 · 多层图里，`describe()` 读到的楼层，`lint` 可能没读 — `doing` · P2 · S · 依赖 RM9.984

**背景。** `lint` 为了给提示，会按加宽的门再量一遍，占掉了后面楼层的份额。现在只用 `plan-budget` 说明。

**验收。** 两边读到的楼层一样；仍读不完的照旧说明。

**另两处。** 一、“从最近的入口看”那一遍沿用主路线的网格，线较短（`nav-grid.ts`）。二、`passage-storeys.test.ts` 有一例不可能失败，要改到会失败。

<a id="rm9-1047"></a>

### RM9.1047 · 只写了 `site { boundary … }` 的图也报 `W_EMPTY_PLAN` — `done`（#2856） · P3 · S · 依赖 无

做法见 [RM-D494](rulings.md#rm-d494)。

**验收。** 警告的文字说清图上有什么、少的是什么。

<a id="rm9-1048"></a>

### RM9.1048 · 文档站 `/reference` 的例图，滚到才编译 — `done`（#2851） · P2 · S · 依赖 无

图和文字不变，打开更快。

<a id="rm9-1049"></a>

### RM9.1049 · 3D 场景里的家具总量有界限 — `done`（#2851） · P2 · S · 依赖 无

超过以后用灰盒代替，并写进 `assumptions`；墙、楼板和门窗照常。

<a id="rm9-1050"></a>

### RM9.1050 · 岛台上挪过的灶台，没查端头留的台面 — `todo` · P3 · S · 依赖 RM9.1039

**背景。** 灶台为避开坐人的一边会换位置，两端剩多少台面没有再查。

**验收。** 按画出来的位置查；一张端头不够、一张刚好够的图。

**2027-01-02。** 没有找到台面不够的图：294 个带灶台的岛台，较近的一端至少留 370 mm，要求是 305（[hunt-69.md](hunt-69.md)）。先证明够不够得着；够不着就关掉本卡。

<a id="rm9-1051"></a>

### RM9.1051 · `repair` 余下的两处 — `todo` · P3 · S · 依赖 RM9.987

一、有的椅子修完后背对桌子。二、两条短路一样长又都空着，较长的一条也空着，结果一件也不动。

**验收。** 每处一张小图，改前红、改后绿；没有合适的去处就不动，并说明原因。

原来还有一处（“只能把过道收窄”的说明会丢），没有复现，划掉（[hunt-69.md](hunt-69.md)）。

<a id="rm9-1052"></a>

### RM9.1052 · 凸窗画成单独的房间，平直外墙就少了总尺寸 — `done`（#2852） · P2 · S · 依赖 RM9.910

见 [hunt-64.md](hunt-64.md) 第 1 条。

**验收。** 那张图的总尺寸是 6200；凸窗写成房间还是不写，总尺寸一样。

余项归 [RM9.1133](#rm9-1133)。

<a id="rm9-1053"></a>

### RM9.1053 · 墙正好停在边界线上，两条围合规则看不见它 — `done`（#2851） · P2 · S · 依赖 无

见 [hunt-64.md](hunt-64.md) 第 2 条。做法见 [RM-D497](rulings.md#rm-d497)。

**验收。** 那张图不再报 `W_BOUNDARY_NO_WALL` 和 `W_ROOM_NOT_ENCLOSED`；真有缺口的照报。

余项归 [RM9.1132](#rm9-1132)。

<a id="rm9-1054"></a>

### RM9.1054 · “把门加宽”的提示，没看旁边的墙，也没看别的原因 — `todo` · P2 · S · 依赖 RM9.984

**背景。** [hunt-64.md](hunt-64.md) 第 3、5 条：房间 6000x4000，外墙 250，门 `at 620 width 700`，提示加宽到 760，照做得到 `E_OPENING_NIB`。另一种情形是加宽后仍是同一条警告，只是换了原因。

**验收。** 照提示改完，图画得出来，那条警告也消失；做不到就不给数。

<a id="rm9-1055"></a>

### RM9.1055 · L 形台面算进哪间房，随图的朝向变 — `done`（#2851） · P2 · S · 依赖 RM9.990

见 [hunt-64.md](hunt-64.md) 第 4 条。

**验收。** 图转向、镜像，归属不变。

<a id="rm9-1056"></a>

### RM9.1056 · 演练场替员工室、咖啡馆选了住宅规则 — `done`（#2856） · P3 · S · 依赖 RM9.1017

连同文字大小和几个脚本的 `--help`。

**验收。** 房间名说明不是住宅时，不预选 `residential-basic`；手机宽度下文字读得清。

<a id="rm9-1057"></a>

### RM9.1057 · 两堵厚薄不同、一面齐平的墙，没有当成一条线 — `todo` · P2 · S · 依赖 RM9.1005、RM9.1015

**背景。** 1400 mm 厚的墙接一段较薄的墙，一面齐平，仍报缺口 940 mm，实际只有 240 mm。在 `src/lint/walls-in-line.ts`。

**验收。** 左齐平、右齐平各一张图都读对；两面都不齐的照旧。

**条件。** 两段墙的接头不在房间线上才会这样：偏开 40 mm 时仍报 940，实际 240。接头在线上时不报（[hunt-69.md](hunt-69.md)）。

<a id="rm9-1058"></a>

### RM9.1058 · 组件里的门有三处说错或不说 — `done`（#2861，在 RM9.996 里做） · P3 · S · 依赖 RM9.996

一、窄门的构件表写 `head: true`。二、组件里的 `wall w1` 找不到墙时不出声。三、后来才找到墙的门，组件里的 `keep` 不起作用。

**验收。** 三处各一条测试。

<a id="rm9-1059"></a>

### RM9.1059 · 单层的 Plan JSON 也带上整栋楼的楼层、标高和楼梯 — `todo` · P2 · S · 依赖 RM9.995（已合）；和 RM9.1024 的余下一起做

**背景。** 一次只导出一层，就不知道它在哪一层、上下各是什么。来回一次后的差别，这一类最多。

**验收。** 读回一层后，楼层名、标高和楼梯的上下都在。

<a id="rm9-1060"></a>

### RM9.1060 · 组件实例的 id 带点时读不回来 — `dropped`（并入 RM9.1027） · P2 · S · 依赖 无

见 [RM9.1027](#rm9-1027)。

<a id="rm9-1061"></a>

### RM9.1061 · 几个脚本的 `--help` 和门禁的余项 — `todo`（第一条已做，#2856；余二、三） · P3 · S · 依赖 TR59、RM9.1056

一、已做：长脚本加 `--help` 只印说明，不跑。二、`check:quick` 不认识的参数不提示。三、改 Plan JSON 时，门禁不挑固定摘要的那几组测试。

**验收。** 每处一条测试。

2027-01-02 核对：第二条仍在，只有和 `--only` 一起写时才会拒绝。第三条只做了一半：改 `src/plan-json/` 会跑名叫 `plan-json-*` 的测试，固定摘要的那几组还要核对。

<a id="rm9-1062"></a>

### RM9.1062 · 3D 围栏的部件也算进模型的总量 — `todo` · P2 · S · 依赖 RM9.1049

照家具的做法（[RM9.1049](#rm9-1049)）。

**验收。** 超过以后用简单的形状代替，并写进 `assumptions`；平常的围栏不变。文字只说“有上限”。

<a id="rm9-1063"></a>

### RM9.1063 · 收尾 beijbom 的 PR #2848 — `done`（#2848，随 #2861 合） · P2 · S · 依赖 RM9.1020

在他的提交上收尾，保留了他的署名。

<a id="rm9-1064"></a>

### RM9.1064 · 收尾 LB-Mike 的 PR #2849：家具画成普通方框 — `done`（#2849，随 #2861 合） · P2 · S · 依赖 无

编译选项 `plainFurniture`，来自 #2836，见 [RM-D490](rulings.md#rm-d490)。保留了他的署名。

<a id="rm9-1065"></a>

### RM9.1065 · 绘图索引的内存占用 — `done`（#2863） · P2 · S · 依赖 RM9.135

拼接墙体时占用更少的内存；输出、步数和上限都没有动。[RM9.135](#rm9-135) 的余项，后续归 [RM9.1129](#rm9-1129)。

**验收。** 占用有界；正常的图逐字节不变。对外只写“有上限”。

<a id="rm9-1066"></a>

### RM9.1066 · 很浅的长方形房间，`swing inward` 报 `E_SWING_SIDE` — `done`（#2862） · P2 · S · 依赖 RM9.1023

**背景。** [RM9.1023](#rm9-1023) 只改了多边形房间。

**验收。** 浅的长方形房间四边各放一扇门，`inward`、`outward` 都画得出来，朝向正确；一般的房间不变。

<a id="rm9-1067"></a>

### RM9.1067 · MCP 说清跳过了什么，也不再提对方没有的命令 — `done`（#2863） · P2 · S · 依赖 无

见 [hunt-65.md](hunt-65.md) 第 1、4、8 条。

**验收。** `lint` 写明跳过的检查；`edit` 拒绝时给一句话；提示里没有命令行命令。

<a id="rm9-1068"></a>

### RM9.1068 · 按文档使用各个包时的六处 — `done`（#2863） · P2 · S · 依赖 无

见 [hunt-65.md](hunt-65.md) 第 2、3、5、6、7、9 条：Worker 的做法、3D 命令的错误带行号、编译选项写错要说、已装 `pdfkit` 时不再叫人装、嵌入包的大小，和 `.ts` 里的例子。

<a id="rm9-1069"></a>

### RM9.1069 · 另一个 `void` 写在前面时，楼梯上方的洞口被楼梯盖住 — `done`（#2862） · P2 · S · 依赖 无

见 [hunt-66.md](hunt-66.md) 第 1 条。SVG 和 PNG 都这样。

**验收。** 两个 `void` 换次序，洞口都看得见。

SVG、PNG 和 PDF 现在按同一个次序叠放；存值见 [RM-D508](rulings.md#rm-d508)，地面的一处留给 [RM9.1105](#rm9-1105)。

<a id="rm9-1070"></a>

### RM9.1070 · PDF 里没有画墙的材料，图例里却有 — `done`（#2861） · P2 · S · 依赖 无

见 [hunt-66.md](hunt-66.md) 第 2 条。

**验收。** PDF 和 SVG 的墙材料一样。

<a id="rm9-1071"></a>

### RM9.1071 · DXF 里的面积说明写在向外开的门上 — `done`（#2861） · P3 · S · 依赖 无

见 [hunt-66.md](hunt-66.md) 第 3 条。

**验收。** 说明避开门扇和门弧。

<a id="rm9-1072"></a>

### RM9.1072 · `E_OPENING_NIB` 建议的推拉门宽度，仍然太窄 — `done`（#2862） · P2 · S · 依赖 RM9.951、RM9.949

**验收。** 建议的宽度照贴后两条都不报；墙放不下就不建议推拉门。

<a id="rm9-1073"></a>

### RM9.1073 · 先写哪间房，会改变 `suggest` 的第一条建议 — `done`（#2862） · P1 · S · 依赖 RM9.986

[hunt-67.md](hunt-67.md) 第 1 条。窄门按它自己认，不按警告里的房间名认。

**验收。** 两种次序的第一条建议一样；真正新增的警告仍会排除建议。

余项归 [RM9.1125](#rm9-1125)。

<a id="rm9-1074"></a>

### RM9.1074 · `repair` 留下挡着出口的家具，说没有可修的；镜像后又给了不实的理由 — `todo` · P2 · S · 依赖 RM9.987

**背景。** [hunt-67.md](hunt-67.md) 第 2、3 条：沙发在 `(700,500)`，只挪到 901，要 1014 才让开出口，报告却说没有可修的。镜像的图则说找不到位置，其实有。

**范围。** 和 `grid` 有关的一半等 [RM9.984](#rm9-984) 合入后再核对。

**验收。** 一次修到位；做不到就说还差多少。原图和镜像的结果对应。

<a id="rm9-1075"></a>

### RM9.1075 · `finish` 和 `fix` 的结果随朝向和书写次序变 — `todo` · P2 · S · 依赖 RM9.987

**背景。** [hunt-67.md](hunt-67.md) 第 4、5、7 条：同一间浴室，转个方向就不布置；`finish` 只试房间正中，却说都试过；`fix` 只在那扇门写在最前面时才改开向。

**范围。** 第 5、7 条现在就能做。第 4 条和 `grid` 有关，等 [RM9.984](#rm9-984) 和 [RM9.1000](#rm9-1000)。

**验收。** 转向、镜像、换次序后结果对应；“没有位置”只在试过之后说。

<a id="rm9-1076"></a>

### RM9.1076 · `repair` 挪岛台时，当凳子不存在，还会把凳子往对面墙里推得更深 — `todo` · P2 · S · 依赖 RM9.987

**背景。** [hunt-67.md](hunt-67.md) 第 6 条，并入原 RM9.1002。在 `src/repair.ts`。岛台离开一面墙 50 mm，原来插进对面墙 100、150、200 mm 的凳子，各又深了 50 mm。有放得下岛台和凳子的位置，也说没有。普通家具没有复现。

**范围。** 找位置时把凳子的轮廓算进岛台的轮廓。原有的冲突变深，也算变差。

**验收。** 挪动后，凳子和后面要留的空都放得下，没有一处插得更深；做不到就不动，并说明。

<a id="rm9-1077"></a>

### RM9.1077 · 多边形家具的三处余项 — `todo` · P3 · S · 依赖 RM9.962

一、切片窄于 1 mm 时会丢一条警告。二、轮廓总沿图的横向切，转个方向结果会变。三、是不是挂起来的家具，看的是作者写的词，别名读不到。

**验收。** 每处一张小图；转向、镜像、换成别名，结论不变。

<a id="rm9-1078"></a>

### RM9.1078 · 需求文件的说明，仍说窗算给它碰到的每间房 — `todo` · P3 · S · 依赖 RM9.946

**背景。** `intent.schema.json` 的文字没有跟上采光规则。

**验收。** 文字和 `validate` 的实际做法一致，从源头生成。

<a id="rm9-1079"></a>

### RM9.1079 · 设计稿：家具按背线来画（外部用户，issue 2836） — `done`（#2856） · P2 · 未估 · 依赖 无

[设计稿](design/worktop-back-line.md)，LB-Mike 2027-01-02 同意。第一步（给嵌入页的体积腾出地方，看不见变化）随 #2856 合；余下各步是 [RM9.1115](#rm9-1115) 至 [RM9.1118](#rm9-1118)，次序见 [RM-D511](rulings.md#rm-d511)。

<a id="rm9-1080"></a>

### RM9.1080 · 两个示例的注释把标注偏移的方向写反 — `todo` · P3 · 未估 · 依赖 无

`examples/tiny-house.arch` 和 `examples/hexagon-pavilion.arch` 的注释说偏移沿左法线；画出来在右边。改注释会动六条锁定的源码摘要。

**验收。** 注释和画出的一致；动的六条逐行列出，图不变。

<a id="rm9-1081"></a>

### RM9.1081 · Plan JSON 带上 `load_bearing` 和 `retaining` — `todo` · P3 · 未估 · 依赖 RM9.995（已合）

见[清单](exchange-gaps.md)的 J11：现在列在 `dropped` 里。

**验收。** 来回一次两者都在；没写的不补。

<a id="rm9-1082"></a>

### RM9.1082 · 算量复核按房间自己的地面读窗台和洞口顶 — `todo` · P3 · 未估 · 依赖 RM9.975 第一步（已合）

`tools/quantity-review/face.mjs` 从楼层的地面读 `sill` 和 `head`；旁边的房间写了 `floor_offset` 时，要从那间的地面算。

**一起做（RM9.975 第一步的余项）。** `floor-offset-heights.test.ts` 里一条 `impact` 断言不可能失败；`daylight.ts` 和 `datum.ts` 读门的 `head` 时没算偏移。

**验收。** 每处一条测试，改前红、改后绿。

<a id="rm9-1083"></a>

### RM9.1083 · West Gwinnett 的 Room C 仍报没有采光 — `todo` · P3 · 未估 · 依赖 RM9.1016

那张图把门廊写成四面墙。把玻璃写进图里。

**验收。** 警告消失，别的房间不变。

<a id="rm9-1084"></a>

### RM9.1084 · 凸窗弦线上的薄外墙，让总高少了 50 mm — `doing`（与 RM9.1120 一起做） · P3 · 未估 · 依赖 RM9.1028

标了 `exterior` 的薄墙站在凸窗的弦线上，总高读成 4150，应为 4200。

**验收。** 读到 4200；没有这道墙的图不变。

<a id="rm9-1085"></a>

### RM9.1085 · 淋浴写明排水沟在哪一边（外部用户，#2855） — `todo` · P2 · 未估 · 依赖 无

`drain channel <edge> [offset <mm>] [length <mm>]`，见 [RM-D506](rulings.md#rm-d506) 和 gerontec 的[设计稿](design/shower-channel.md)（#2861）。可以开工，做完告诉他。

**验收。** 设计稿的八种情形逐条有测试；没写的图逐字节不变。

<a id="rm9-1086"></a>

### RM9.1086 · `sofa_l` 横穿门口时，提示只给差多少，不给挪法 — `todo` · P3 · 未估 · 依赖 RM9.1013

同样的 L 用多边形写，会给出算好的挪法（`outline-move.ts`）。

**验收。** 两种写法的提示一样；照做后不再报。

<a id="rm9-1087"></a>

### RM9.1087 · 嵌套或导入的 `place` 展平后，Plan JSON 丢了门的 `wall exterior` — `todo` · P2 · 未估 · 依赖 RM9.995（已合）

**验收。** 展平后的门仍写着 `wall exterior`，读回后入口不变。

<a id="rm9-1088"></a>

### RM9.1088 · 直墙停在另一道墙的半路上，不再从背面伸出来 — `todo` · P2 · 未估 · 依赖 RM9.994（已合）

[`lb-build` 对照](design/lb-build-walls.md)的主题 A，即 backlog FS.1，[RM-D143](rulings.md#rm-d143)。先问 LB-Mike 做不做，他不做就我们做。

**验收。** 面积和画出的一致；会变的 12 张图（对照里有名单）逐张列出，ADR 0027 在同一个 PR 里修订。

<a id="rm9-1089"></a>

### RM9.1089 · 同一种接法，其中一道是弧墙 — `todo` · P3 · 未估 · 依赖 RM9.1088

[对照](design/lb-build-walls.md)的主题 B。同样先问 LB-Mike。仓库里没有这种图，要自带测试。

<a id="rm9-1090"></a>

### RM9.1090 · 外墙把外壳隔开时，也给总内部面积 — `todo` · P3 · 未估 · 依赖 无

[对照](design/lb-build-walls.md)的主题 C，做法见 [RM-D507](rulings.md#rm-d507)。同样先问 LB-Mike。

**验收。** 只把现在拒答的数填上；已经印出的数一个不动。

<a id="rm9-1091"></a>

### RM9.1091 · 两条警告的改法说明，写清 `repair` 不挪多边形家具 — `todo` · P3 · S · 依赖 RM9.1022

`W_DOORWAY_BLOCKED` 和 `W_SWING_OBSTRUCTED` 的 `fix` 文字。会动 21 行存值，逐行列出。

<a id="rm9-1092"></a>

### RM9.1092 · 一条大弧分成几小段写，同一处窄口可能报两次 — `todo` · P3 · 未估 · 依赖 RM9.984

各段圆心相差超过 2 mm 时，被当成几条通道。在 `passage-sides.ts` 按切线和半径把相邻的段连起来。

**验收。** 一条弧写成一段还是几段，警告一样。

<a id="rm9-1093"></a>

### RM9.1093 · 门窗洞口的宽度和多边形房间用米写时，要说出来 — `done`（#2862） · P2 · S · 依赖 RM9.927

原 backlog U.2a。

**已定（协调者，2027-01-02）。** 和家具一样报 `W_LENGTH_IN_METRES`，是警告，不是错误。

<a id="rm9-1094"></a>

### RM9.1094 · 略微歪斜的房子，标注的引线不再拉得很远 — `done`（#2862） · P2 · 未估 · 依赖 无

原 backlog SR.41 的引线部分。偏离超过 10 度的归 [RM9.1120](#rm9-1120)。

<a id="rm9-1095"></a>

### RM9.1095 · `fix --unsafe` 先取挪得近的，不取字数少的 — `todo` · P2 · 未估 · 依赖 无

原 backlog SR.21，情形写在那里。例：给了 950 和 2050 两个位置，它取 950，其实 2050 更近。

**验收。** 先按距离排，再按改动大小；命令行和 MCP 的 `fix` 一样。

<a id="rm9-1096"></a>

### RM9.1096 · 3D 剖面和立面说明哪些房间的地面高低没有画 — `done`（#2863） · P2 · 未估 · 依赖 RM9.975 第一步（已合）

[hunt-68.md](hunt-68.md) 第 1 条。

**验收。** 图纸、命令的说明和 `--json` 说的一样；偏移为 0 时不说。

<a id="rm9-1097"></a>

### RM9.1097 · 两层地面之间的窗，按家具所站的地面读窗台 — `done`（#2863） · P3 · 未估 · 依赖 RM9.975 第一步（已合）

[hunt-68.md](hunt-68.md) 第 2 条。

**验收。** 报告里的图不再误报；改成 `-1500` 时仍报，并写 1800 mm。

<a id="rm9-1098"></a>

### RM9.1098 · `repair` 只转动家具时，也说出新带来的警告 — `todo` · P2 · 未估 · 依赖 RM9.984

[hunt-68.md](hunt-68.md) 第 3 条：马桶从 90 转到 0，新增 `W_WC_SIDE_CLEARANCE`，报告里一字不提。和 `src/repair.ts` 的那一组一起做。

**验收。** 报告里的两张图都说出新警告；没有新警告时不说。

<a id="rm9-1099"></a>

### RM9.1099 · 「未设」「不设」「不适合」无障碍，被当成无障碍 — `doing`（与 RM9.1111 一起做） · P3 · 未估 · 依赖 无

[hunt-68.md](hunt-68.md) 第 4 条：「未设无障碍卫生间」「不设无障碍卫生间」「不适合无障碍」。

**验收。** 三种说法都不报；「无障碍卫生间」照报。

<a id="rm9-1100"></a>

### RM9.1100 · `floor_offset 0` 和不写，当成同一个地面 — `done`（#2863） · P3 · 未估 · 依赖 RM9.975 第一步（已合）

[hunt-68.md](hunt-68.md) 第 5 条。

**验收。** `diff`、`impact` 和 `--lock` 都不把它当成改动。

<a id="rm9-1101"></a>

### RM9.1101 · 墙没写材料又有图例时，PDF 的墙和图例不一样 — `todo` · P3 · 未估 · 依赖 RM9.1070

backlog RR.21 第 1 条的一部分：没写 `material` 的墙，图例里有斜线，PDF 的墙是平涂。每份 PDF 都会变，要先裁定再做。

<a id="rm9-1102"></a>

### RM9.1102 · `diff` 和算量读到新的门和台面字段 — `dropped`（并入 #2863 和 RM9.1131） · P3 · 未估 · 依赖 无

`diff` 的部分已随 #2863 做完，算量的部分归 [RM9.1131](#rm9-1131)。

<a id="rm9-1103"></a>

### RM9.1103 · 两条检查把推拉门的整个洞口当成能走的 — `doing`（`claude/rm9.1103`） · P2 · 未估 · 依赖 RM9.949

固定的那扇前面放沙发，被说成挡路；5000 mm 的 `slide both` 门，离墙 400 mm 的家具挡住中间 2500 mm，却不报。做法见 [RM-D512](rulings.md#rm-d512)。

另改 `W_PATH_TOO_NARROW` 目录里的一句：“one panel of a … one” 改成 “the panels that move of a … one”。存值会动，要证明换回旧句就得到旧摘要。

**验收。** 两张图都读对；没写 `slide` 时，提示说明指的是哪一半；变化的警告和存值逐行列出。

<a id="rm9-1104"></a>

### RM9.1104 · `from walls at` 可以另起一行（外部用户，#2613） — `done`（#2862） · P1 · 未估 · 依赖 无

cweiske 提的，存值见 [RM-D509](rulings.md#rm-d509)。发布后在 #2613 告诉他。

<a id="rm9-1105"></a>

### RM9.1105 · 写在草地之后的房间，SVG 画在下面，PDF 画在上面 — `todo` · P3 · 未估 · 依赖 RM9.1069

草地的名字压在房间上时也一样。[RM-D508](rulings.md#rm-d508) 留下的两处都归本卡。

**验收。** SVG、PNG 和 PDF 的叠放一样；会变的图逐张列出。

<a id="rm9-1106"></a>

### RM9.1106 · 按墙面写的衬墙，停在写下的点上（外部用户，#2858） — `done`（#2862） · P1 · 未估 · 依赖 无

cweiske 的图里，衬墙的起点从 5413 改到 5493，就是他写下的点。发布后在 #2858 告诉他。

**已定（协调者，2027-01-02）。** `face` 墙的端头，若多出的那一截只沿着墙身本来就贴着的一面碰到别的墙，就算自由端，停在那一点。按中线写的墙照文档的老规则。

楼上的一处余项归 [RM9.1121](#rm9-1121)。

<a id="rm9-1107"></a>

### RM9.1107 · 比较两次评测时，同义词表换了版本也要提醒 — `todo` · P3 · 未估 · 依赖 无

`eval/run.ts` 在评判模型换了时会提醒，`SYNONYMS_VERSION` 换了时不说。只做离线部分，不跑付费评测。

<a id="rm9-1108"></a>

### RM9.1108 · 3D 漫游里，四扇推拉门有“打开”却不动 — `todo` · P3 · 未估 · 依赖 RM9.1020

门扇不动，人直接穿过去。[RM9.431](#rm9-431) 只做了 `barn` 和 `pocket`。

**验收。** 中间两扇滑开再通行；做不到就不给“打开”。

<a id="rm9-1109"></a>

### RM9.1109 · 设计稿：门窗站在墙厚里的哪个位置（外部用户，#2859） — `done`（#2862） · P2 · 未估 · 依赖 无

[设计稿](design/opening-depth.md)，写法见 [RM-D510](rulings.md#rm-d510)。窗是 [RM9.1112](#rm9-1112)，门是 [RM9.1113](#rm9-1113)，3D 和剖面是 [RM9.1114](#rm9-1114)。

<a id="rm9-1110"></a>

### RM9.1110 · 转角沙发一臂被挡、一臂没量到时，`repair` 一概不挪 — `todo` · P3 · 未估 · 依赖 RM9.861

在急弯的弧墙前，它说 “cannot rule out”；同样位置的普通方框可以挪。偏保守，不会挪错。

**验收。** 能证明安全的那一种可以挪；证明不了的照旧不动。

<a id="rm9-1111"></a>

### RM9.1111 · 只因换行就失败的子句 — `doing`（`claude/rm9.1111`） · P2 · 未估 · 依赖 无

没有写明不许换行的：先做 `floor_offset`（GBNF 允许），再是 `floor boards` 的尺寸、家具的 `mirror`、平台的 `turn`，以及房间或 `strip` 的 `floor`（若不改就写进文档）。

**验收。** 每个子句换行前后画出的一样；保留的限制在参考里写明。

<a id="rm9-1112"></a>

### RM9.1112 · 窗可以写 `reveal` 和 `frame`（外部用户，#2859） — `done`（#2862） · P2 · 未估 · 依赖 RM9.1109

按 [RM-D510](rulings.md#rm-d510)。发布后在 #2859 告诉对方。

<a id="rm9-1113"></a>

### RM9.1113 · 门可以写 `reveal` 和 `frame` — `doing`（`claude/rm9.1113`） · P2 · 未估 · 依赖 RM9.1112、#2857（已合，#2863）

按[设计稿](design/opening-depth.md)。门扇和开启弧跟着门框走。没写的图不变。

<a id="rm9-1114"></a>

### RM9.1114 · 3D 和剖面画出 `reveal` 和 `frame` — `doing`（`claude/rm9.1113`） · P2 · 未估 · 依赖 RM9.1113

按[设计稿](design/opening-depth.md)。没写的图，GLB 逐字节不变。

<a id="rm9-1115"></a>

### RM9.1115 · 台面按背线来画：写法、轮廓、正面和 `clear front`（外部用户，#2836） — `done`（#2863） · P2 · 未估 · 依赖 RM9.1079

[设计稿](design/worktop-back-line.md) 第 7 节的第二、三步一起做（[RM-D511](rulings.md#rm-d511)）。发布后在 #2836 告诉对方。

<a id="rm9-1116"></a>

### RM9.1116 · 水槽和灶台嵌进按背线画的台面 — `todo` · P2 · 未估 · 依赖 RM9.1115

[设计稿](design/worktop-back-line.md) 的第四步。

**验收。** 嵌进去的不报重叠，正面跟着台面走。

<a id="rm9-1117"></a>

### RM9.1117 · 沙发按背线来画 — `todo` · P3 · 未估 · 依赖 RM9.1115

[设计稿](design/worktop-back-line.md) 的第五步。

<a id="rm9-1118"></a>

### RM9.1118 · 按背线画的家具进 3D — `todo` · P3 · 未估 · 依赖 RM9.1117、RM9.1130

[设计稿](design/worktop-back-line.md) 的第六步。台面由 [RM9.1130](#rm9-1130) 先做。

<a id="rm9-1119"></a>

### RM9.1119 · 没有碰到外墙的隔墙，也被 `dims auto walls` 标了刻度 — `doing`（与 RM9.1103 一起做） · P2 · 未估 · 依赖 无

外墙一圈 `(0,0) (9000,0) (9000,4000) (5007,4000) (5000,8000) (0,8000)`，隔墙 `(5003,0) (5003,1500)`：远处的那面也有它的刻度。在 `src/facade.ts` 的 `wallsMeetingFacade`。

**验收。** 只标真正碰到的那一面；别的图不变。

<a id="rm9-1120"></a>

### RM9.1120 · 偏离直角超过 10 度时，标注的引线离墙角很远 — `doing`（`wip/claude/rm9.1120`） · P2 · 未估 · 依赖 RM9.1094

刻度离墙越远，空得越多。一道墙偏 12 度、房间边离开 3 m、房间宽 6 m：整张图约 29 m 高。

**验收。** 引线从墙角附近开始，数字不变；正交的图逐字节不变。

<a id="rm9-1121"></a>

### RM9.1121 · 楼上的衬墙站在楼下更厚的墙上方，仍伸出半个墙厚 — `todo` · P3 · 未估 · 依赖 RM9.1106

在 `src/geometry/free-ends.ts` 的 `meetsBelow`。RM9.1106 已写明这一条限制。

**验收。** 停在写下的点上；更新记录里的限制同时划掉。

<a id="rm9-1122"></a>

### RM9.1122 · 普通门和双扇门建议的宽度，照贴后又太窄 — `doing`（与 RM9.1103 一起做） · P3 · 未估 · 依赖 无

建议按每扇 700 mm 算，净宽只有 640，照贴可能报 `W_PATH_TOO_NARROW`。改为每扇 760。

**验收。** 照贴后两条都不报。

<a id="rm9-1123"></a>

### RM9.1123 · `walls from rooms` 里 `open between … width` 用米写，不出声 — `todo` · P3 · 未估 · 依赖 RM9.1093

**验收。** 和别的洞口一样报 `W_LENGTH_IN_METRES`；带单位的不报。

<a id="rm9-1124"></a>

### RM9.1124 · 整栋房子转 0.01 度，`dims auto walls` 就没有尺寸链 — `todo` · P3 · 未估 · 依赖 无

2027-01-02 用 8×6 m 的一间房核对：`walls` 没有尺寸，`lint` 也不说；`overall` 仍有。

**验收。** 画出尺寸链，或由 `lint` 说明为什么没有。

<a id="rm9-1125"></a>

### RM9.1125 · `suggest` 首选建议的余项 — `todo` · P3 · 未估 · 依赖 RM9.1073

先在 `main` 上逐条核对。一、第二遍提前停下时，可能把旧位置说成“没有同样好的了”。二、房间已因柱子报过警告，再有路线警告时，没有测试证明它记下自己的位置。三、`impact` 按整组位置配对，一处窄口分成两处，就读成一条新增、一条消失。四、`src/repair.ts` 的 `noteAdded` 和家具造成的窄处，仍按房间比。

**验收。** 仍成立的各有一条测试；不成立的划掉。

<a id="rm9-1126"></a>

### RM9.1126 · `reveal` 和 `frame` 用米写，不出声 — `doing`（与 RM9.1111 一起做） · P2 · S · 依赖 RM9.1112

480 mm 的墙里写 `reveal outside 0.1 frame 0.07`，画出 0.07 mm 深的窗框，没有提示。

**验收。** 两个数和 `width` 一样读：报 `W_LENGTH_IN_METRES`，改法用毫米；带单位的不报。

<a id="rm9-1127"></a>

### RM9.1127 · 步行网格和“挪门”的改法，仍读推拉门的整个洞口 — `todo` · P2 · S · 依赖 RM9.1103

在 `nav-grid.ts`。改法可能挪得太远，或者不给。

**验收。** 按开的那一半读；照改后不再报。

<a id="rm9-1128"></a>

### RM9.1128 · `W_DOOR_CLEARANCE` 建议的门宽，改完又太窄 — `todo` · P2 · S · 依赖 RM9.1103、RM9.1122

它建议 700 或 1400 mm，这样的门又报 `W_PATH_TOO_NARROW`。用 [RM9.1122](#rm9-1122) 的那个常数。

**验收。** 照建议改完，两条都不报。

<a id="rm9-1129"></a>

### RM9.1129 · 墙体拆分留存的数据有上限 — `todo` · P3 · 未估 · 依赖 RM9.1065

工作量有界；正常的图逐字节不变。

<a id="rm9-1130"></a>

### RM9.1130 · 3D 里带转角的背线台面是一整块 — `doing`（`wip/claude/rm9.1130`；1.93.0 之前做完） · P1 · 未估 · 依赖 RM9.1115（已合，#2863）

**验收。** L 形和 U 形台面按轮廓画，空的角是空的；矩形台面的 GLB 逐字节不变。

<a id="rm9-1131"></a>

### RM9.1131 · `diff`、`impact` 和算量读新的台面和门字段 — `doing`（与 RM9.1130 一起做） · P2 · 未估 · 依赖 RM9.1115（已合，#2863）

台面的 `depth` 变了，`diff` 和 `impact` 不给数；`quantities` 把 `leaf` 不同的门算成一种。

**验收。** 给出前后的数；`leaf` 不同就分开列。

<a id="rm9-1132"></a>

### RM9.1132 · 墙停在边界线上的余项（RM9.1053） — `todo` · P3 · 未估 · 依赖 RM9.1053

一、斜度的界限是一个跳变。二、弧墙的端头停在线上，`W_BOUNDARY_NO_WALL` 不算它。三、只看一侧的条件没有限定要接近直角（`enclosure.ts`）。四、两条测试的名字和里面的数不一致。

**验收。** 每处一条测试，或在文档里写明是限制。

<a id="rm9-1133"></a>

### RM9.1133 · 凸窗总尺寸的余项（RM9.1052） — `todo` · P3 · 未估 · 依赖 RM9.1052

一、从屋角起的两个凸窗被当成建筑的端头。二、一个凸窗在隔墙两面断开。三、`grid 200` 时看不见墙垛。

**验收。** 每处一张小图，总尺寸量到直的那道外墙。

<a id="rm9-1134"></a>

### RM9.1134 · GBNF 允许、解析器却拒绝的换行；带空格的连字符被读成否定 — `todo` · P3 · 未估 · 依赖 RM9.1111

一、GBNF 允许 `faces`、`lift`、`reveal` 和 `hidden` 在换行后接着写，解析器拒绝。二、“no - accessible shower” 里带空格的连字符，被读成否定的一部分。

**验收。** GBNF 允许的换行，解析器都接受，或两边都不许；“no - accessible shower” 不再读成否定，原有的否定说法照旧。

## 影响力调研建议的卡片与排期（2027-01-02）

所有者 2027-01-02 要求把近期影响力调研里建议 ArchLang 做的事落成卡片并排期。这里只写公开可以说的理由，不写私有读数。

排期按一位维护者估算，从 2027-01-04 那一周开始。日期是参考日期，不是门（RM-D27）。本组不改变 [v3 §3](v3.md#before-review) 与 [handoff.md](handoff.md) §2 的取卡顺序：外部用户在等的卡仍在先。已有卡覆盖的事项不另开卡，只在下表列出。

| 周 | 卡 | 说明 |
|---|---|---|
| 2027-01-04 → 01-10 | [RM9.970](#rm9-970)、[RM9.971](#rm9-971)、[RM9.973](#rm9-973) | 署名和区分说明已合（#2847）；5xx 排查未做 |
| 2027-01-04 → 01-10 | [RM9.972](#rm9-972)、[RM9.974](#rm9-974) | 短名包已发布；面板设置等所有者 |
| 2027-01-11 → 01-24 | [RM9.975](#rm9-975) | 第一步已合（#2852），再做第二、三步 |
| 2027-01-18 → 01-31 | [RM9.890](#rm9-890)、[RM9.891](#rm9-891) | 厨房：bemky 已同意两份设计稿；岛台第一步和高柜（[RM9.958](#rm9-958)）已合 |
| 2027-01-25 → 02-14 | [RM9.976](#rm9-976) | 改造几何：#2837 和对照都已合，余 [RM9.1088](#rm9-1088) 至 [RM9.1090](#rm9-1090) |
| 2027-02-15 → 02-21 | [RM9.978](#rm9-978)、[RM9.979](#rm9-979) | 已合（#2847） |
| 2027-02-22 → 02-28 | [RM9.980](#rm9-980)、[RM9.981](#rm9-981) | 已合（#2847） |
| 2027-03-11 复核后 | [RM9.977](#rm9-977) | IFC4：沿用 RM9.350 的触发，不提前 |

<a id="rm9-970"></a>

### RM9.970 · 公开署名统一为 “ArchLang by Chan Meng”，并链到 archlang.uk — `done`（#2847） · P1 · S（约 0.5 日） · 依赖无

**背景。** 同名项目增多，统一署名并指向 archlang.uk，便于读者和搜索、问答引擎认出这一个 ArchLang。现状：README 末尾写 “Maintained by Chan Meng”；各包 `package.json` 的 `author` 是 Chan Meng，`homepage` 指向 archlang.uk；站点 JSON-LD 已有 `SoftwareApplication`、`SoftwareSourceCode`、作者 `Person` 与 `sameAs`（`site-shared/identity.json`）。

**范围。** 列出 README、文档站首页与页脚、各已发布包的 npm 描述、MCP registry 与插件清单里的署名写法；不一致处改成 “ArchLang by Chan Meng” 并链到 archlang.uk。结构化数据只补缺的字段，不重复已有节点。

**验收。** 一张对照表列出每处署名的原文与改后文字；改动后的页面与包描述都出现同一署名和 archlang.uk 链接；`docs/seo.md` 的措辞规则不被破坏。

**不许。** 不改 CITATION.cff 的作者字段；不动会进 `plugins/archlang/` 的文件（插件审查申诉未结，见 handoff §2）；不写下载量、星数之类的读数。

<a id="rm9-971"></a>

### RM9.971 · README 与网站写明与其他同名项目无关 — `done`（#2847） · P1 · S（约 0.5 日） · 依赖 RM9.970

**背景。** 站点结构化数据已有一句区分说明：“The floor-plan language and compiler at archlang.uk, by Chan Meng; not related to other projects named ArchLang.”（`site-shared/identity.json`）。README 和页面正文没有读者看得见的区分说明。

**范围。** 在 README 的 Limits 或末尾、文档站首页或 related-work 页加一两句可见说明：ArchLang（archlang.uk）是 Chan Meng 做的开源平面图语言，与 archlang.dev、archlang.org 以及其他名为 ArchLang 或 ArchLang 3D 的项目无关。

**验收。** README 与站点各有一处可见说明；语气中性，不评价其他项目；链接只指向对方首页或不链接。

**不许。** 不指控任何项目抄袭；不在 issue 或社交平台联系对方。

<a id="rm9-972"></a>

### RM9.972 · 准备指向正式包的占位包 — `done`（#2835、#2847） · P2 · S（约 0.5 日） · 依赖所有者同意

**背景。** 读者按项目名直接安装时，可能装不到我们的包。具体名字与当时的占用情况记在私有仓库，不写在公开文件里。

**范围。** 只准备：每个指针包的 `package.json` 草稿（依赖对应的 `@chanmeng666/*` 包，README 写明正式包名）、其他包仓库的占位说明草稿，以及发布步骤清单。npm 可能拒绝与已有名字过于相似的名字，发布前先查。

**验收。** 草稿与步骤清单放在 PR 里供所有者看；没有发布任何包。

**不许。** 不发布；不申请争议取得未加作用域的 `archlang`；不新建账号。

**已发布（2027-01-02，[RM-D503](rulings.md#rm-d503)）。** npm 的 `archlang-mcp`、`archlang-3d` 和 PyPI 的 `archlang` 是能用的短名包，源码在本仓库。npm 不收 `arch-lang`，因为和 `archlang` 太像。 `archlang` 这个名字不去申请（[RM-D505](rulings.md#rm-d505)）。

<a id="rm9-973"></a>

### RM9.973 · 查清 archlang.uk 一次 5xx 集中出现的主机、路径与原因 — `todo` · P1 · S（约 0.5–1 日） · 依赖无；读 Cloudflare 面板需所有者登录

**背景。** 出错的主机、路径和原因还没有确定。

**范围。** 按主机、路径、状态码和时间拆分这段 5xx；对照同期部署与依赖变更；写出原因或写明仍不能确定的部分。

**验收。** 一份记录写明受影响的主机与路径、起止时间、原因或排除的原因，以及是否需要修复卡。

**不许。** 代理不改 Cloudflare 面板设置（`docs/seo.md` §8，面板编辑归所有者）；不在公开记录里贴账号数据以外不必要的细节。

<a id="rm9-974"></a>

### RM9.974 · 为 archlang-mcp 与 archlang-docs 打开 Workers 可观测性 — `parked`（等所有者决定；面板设置归所有者） · P2 · S（约 0.25 日） · 依赖所有者同意

**背景。** 这两个 Worker 没有打开可观测性，所以没有请求日志，也看不到按工具分的 MCP 调用。打开后才能分辨真实的多轮使用与目录健康检查。

**范围。** 所有者同意后，写出打开步骤（采样率、保留期、费用影响），由所有者在面板执行，之后核对日志可读。

**验收。** 两个 Worker 能查到近期请求日志；记录写明采样率。

**不许。** 不记录请求正文或用户内容；不付费升级套餐。

<a id="rm9-975"></a>

### RM9.975 · 评审 luhtfiimanal 分支上的 `floor_offset` 三步实现，按步上游（#2693，接 RM9.796） — `doing`（第一步已合，#2852；余第二、三步） · P1 · M（约 2–3 日） · 依赖 RM9.796（设计稿已定）

**背景。** [#2693](https://github.com/ChanMeng666/archlang/issues/2693) 要求同一层里各房间地面可以高低不同。[RM9.796](#rm9-796) 的设计稿已定，实施分三步，由报告人先做。他的 fork 上已有三条叠加分支：[`feat/floor-offset-1-room`](https://github.com/luhtfiimanal/archlang/tree/feat/floor-offset-1-room)、[`feat/floor-offset-2-steps`](https://github.com/luhtfiimanal/archlang/tree/feat/floor-offset-2-steps)、[`feat/floor-offset-3-3d`](https://github.com/luhtfiimanal/archlang/tree/feat/floor-offset-3-3d)（合计 19 个提交，最后提交 2026-12-30），尚未提交 PR。面向错层住宅、坡地住宅与下沉客厅。

**范围。** 按设计稿逐步评审三条分支：第一步房间写法、检查与 `describe()` 事实；第二步通道台阶、通行图与 lint；第三步 3D 分块楼板。分支落后 main 较多，先在本地合并 main 再看冲突。

**验收。** 每一步对照设计稿逐条核对；不写 `floor_offset` 的图输出逐字节不变；每步合入前按当天 main 量 `size:embed`；三步都合入后在 #2693 说明并关闭。

**不许。** 不替他在他的 fork 上推送；不在 #2693 留言催促（对外回复由协调会话按台账处理）；第一版不在平面图上画新东西（RM-D475）。

**余下。** 第一步已合，2027-01-02 已在 #2693 说明；第二步（台阶、通行）和第三步（3D）先由报告人接着做。五个决定见 [RM-D496](rulings.md#rm-d496)。

<a id="rm9-976"></a>

### RM9.976 · 改造几何：评审 LB-Mike `lb-build` 上未上游的墙体接合，按 #2822 的裁定拆分上游 — `todo`（第一步已合，#2856；余下是 RM9.1088 至 RM9.1090） · P1 · L（约 4–6 日） · 依赖 RM9.994（已合）；共墙部分归 PS2.14

**已做。** [`lb-build` 对照](design/lb-build-walls.md)：逐个列出 LB-Mike 的 [`lb-build`](https://github.com/LB-Mike/archlang/tree/lb-build) 每个提交的去向，按主题分为 A 至 F。

**余下。** 主题 A 是 [RM9.1088](#rm9-1088)，B 是 [RM9.1089](#rm9-1089)，C 是 [RM9.1090](#rm9-1090)（[RM-D507](rulings.md#rm-d507)）。共墙归 PS2.14（[#2823](https://github.com/ChanMeng666/archlang/issues/2823)）。

**已定（协调者，2027-01-02）。** 主题 D（两种厚度在一条直线上相接、端头落在别的墙的折点上、直墙接着变成弧墙）照 [RM-D390](rulings.md#rm-d390) 不变；要改归所有者。

**验收。** 每个上游 PR 附改动前后的图纸对照与面积差；会变的图在 PR 与 CHANGELOG 里列出。

**不许。** 不整支合并 `lb-build`；不替 LB-Mike 决定他分支的去留。

<a id="rm9-977"></a>

### RM9.977 · IFC4 交付与下游插件 SDK：记录新证据，沿用 RM9.350 的触发 — `parked`（RM9.350 按 RM-D300 等第三位明确要求 IFC 的独立使用者） · P2 · L（Spike 2–3 日，SDK 另估） · 依赖 RM9.350

**背景。** 社区已有下游 IFC 包 `archlang-ifc`（gerontec，2026-12-31 发布）以及 `archlang-section`、`archlang-mep`，说明 BIM、预制与 CNC 下游有人在接。核心不做 IFC 导出（RM-D300、RM-D318）。

**范围。** 不新开工。把下游 IFC 包的公开情况补记到 [RM9.350](#rm9-350) 的证据里，由协调者判断它是否算一位明确要求的使用者；插件 SDK 只在 IFC Spike 之后再议，形式参照已有的下游包。

**验收。** RM9.350 的计数说明写明下游包是否计入及理由。

**不许。** 不把 IFC 放进零依赖核心；不因下载量解除 parked。

<a id="rm9-978"></a>

### RM9.978 · 优化回路：核对外部求解器需要的事实是否齐全 — `done`（#2847） · P2 · S（约 1 日） · 依赖无

**背景。** [#1682](https://github.com/ChanMeng666/archlang/issues/1682) 提出外部优化程序读取平面事实、返回布置建议；该 issue 已回复并关闭，事实缺口核对见 RM9.191。独立工具 AF90–AF96 按 RM-D389 等 2027-03-11 复核。

**范围。** 只做核对：以 #1682 的地暖例子和一个家具布置例子，检查 `describe()` 与 Plan JSON 是否给出外部求解器需要的事实，建议能否以源位置加替换文本或独立稿返回而不改原图。缺的事实列成清单。

**验收。** 一份清单列出已有事实、缺少的事实与建议返回方式；缺项各自指向已有卡或新卡。

**不许。** 核心不做求解器或优化器（RM-D300、RM-D318）；不提前启动 AF90–AF96。

[清单](exchange-gaps.md)第 1 节。

<a id="rm9-979"></a>

### RM9.979 · 地区规则集与地区洁具：评审 huqiaohaoufo 的蹲便器分支 — `done`（#2847） · P2 · M（约 1.5–2 日） · 依赖无

**背景。** 规则集已能给出设备前方净深（#2812、RM9.883）和按调用方跳过检查（#2775）。huqiaohaoufo 的 [`feat/squat-wc-fixture`](https://github.com/huqiaohaoufo/archlang/tree/feat/squat-wc-fixture) 有 3 个提交（2026-11-03）：蹲便器图例、侧向净空测试与洁具类别计数，从未提交 PR。面向英国、德国、波兰与亚洲的使用者。

**范围。** 评审该分支与当前洁具目录、图例和净空规则是否一致；判断蹲便器作为目录洁具还是地区规则集的一部分。规则集按地区分组的做法先写成短设计说明。

**验收。** 评审结论写明接受、修改后接受或不接受及理由；若接受，列出要补的测试与文档。

**不许。** 不把某一地区的偏好写成默认规则（原则：文化或偏好走 `score --taste` 或规则集）；不联系分支作者。

[评审和规则集分组](design/regional-fixtures.md)。蹲便器是 [RM9.1031](#rm9-1031)。

<a id="rm9-980"></a>

### RM9.980 · 测量师 DXF 导入：按 BW16 先出设计稿 — `done`（#2847） · P2 · M（设计稿 2 日） · 依赖 BW15 设计稿

**背景。** #1106（坡地与测量师 DXF，已关闭，BW16 记为以后有需求再开）与 #2071（地形，已完成）提出读入测量图。BW16 在 `docs/plans/borrow-archify-section/README.md` 已有范围：只收场地图需要的部分，零依赖 ASCII DXF 读取器。扫描图转草稿另见 AF147、AF149、AF152。

**范围。** 只写 BW16 设计稿，不实现。用 #1106 附的匿名测量图做夹具。

**验收。** 按 BW16 的设计稿验收：控制点与宗地边可独立核对，映射、待确认、略过三类能与输入对账。

**不许。** 不实现导入器；不做 DWG 或 IFC 导入。

[设计稿](design/surveyor-dxf-import.md)。只有设计稿，导入器没有开卡。

<a id="rm9-981"></a>

### RM9.981 · JSON 交换：核对 Plan JSON 的剩余缺口与网页打包说明 — `done`（#2847） · P2 · S（约 0.5–1 日） · 依赖无

**背景。** Plan JSON 往返已多次修补（RM9.928、RM9.953 等），RM3.1 后半仍有 `todo`。Vite 打包问题已由 #2732 修复（RM9.823）。有使用者在 Reddit 问过能否输出 DCjson，当时答复是只导出 Plan JSON；这是单次请求。`@webwriter/floor-plan` 是网页编辑器下游。

**范围。** 列出第三方编辑器与 SaaS 接入时 Plan JSON 仍会丢失或变形的字段，对照 RM3.1 后半与 RM9.953；检查网页打包说明是否覆盖 Vite 以外的常见打包器。DCjson 只记录，不承诺。

**验收。** 一份缺口清单，每项指向已有卡或写明不做的理由。

**不许。** 不新增 DCjson 导出；不重复 RM3.1 后半的工作。

[清单](exchange-gaps.md)第 2 节。

## 社区作品

#### 网友创意画廊（2026-12-29）

所有者重提了让网友公开自己设计的画廊。作者希望用一条网址分发自己的完整设计，访客希望一次浏览多套作品。在[阶段 5](v3.md#community-gallery)沿用原有的征集条件。现有 `docs-site/gallery.md` 展示代理示例，[AF40](#af40) 试过组件复用，均不能证明有人愿意公开自己的整套图。

<a id="rm9-727"></a>

### RM9.727 · 用一套自愿公开的完整设计走通投稿、审核与撤下 — `todo` · 未估 · 依赖 AF40

**先验证。** 准备一份普通作者读得懂的投稿说明和一张审核表。先用一套有明确授权的合成 `.arch` 设计走人工流程。作者能预览将公开的平面、标题、说明和署名，单独决定是否公开源码、允许改作及相应许可。审核者用受限的编译流程从源码重建预览，核对来源、公开范围、地址、批注和可识别资料。不能确认权利、有敏感内容或无法稳定渲染的稿件退回。不得把普通分享短链、[RM-D87](rulings.md#rm-d87) 的诊断投稿、私有语料或历史反馈拿来征集。

**验收与停手。** 另一位维护者按说明重放同意、退回、改稿重审和撤下，记录每步耗时及遗漏。联系和撤下凭据保持私密。无外部授权只做内部演练，不发邀请、不公开。完成离线演练即可结卡。对外征集需另经所有者同意。后续复议时再核对独立作者投稿、另一人实际复用的证据及审核负担。自制样例、点击和同人重开不算复用。没有外部投稿、独立复用或持续审核能力就保留人工流程，后两卡不启动。

<a id="rm9-728"></a>

### RM9.728 · 在网站成批浏览网友作品并分享单件设计 — `parked`（等投稿与复用） · 未估 · 依赖 RM9.727

**访客与作者。** 有外部投稿、独立复用和可持续的审核后再评估。网站有区别于官方示例的网友创意画廊。访客免登录看缩略图、标题和署名，按户型或层数筛选，翻页或加载更多。作者能复制单件作品的固定链接。直接访问可看完整预览、说明、来源、许可及举报和撤下入口。只有明确获准的源码才提供相应的下载或在 Playground 打开副本的操作，保留来源，保护访客未保存的草稿。

**验收。** 用超过两页的合成作品覆盖手机、桌面和键盘。从第二页打开单件、复制网址、换浏览器直达，返回列表时保留筛选、位置和焦点。空结果、失效预览、重复标题都能继续浏览。列表只按需加载预览，不逐件编译或下载源码。只准展示的作品在响应、静态资源和分享信息中均不含源码。待审、拒绝和撤下的作品不出现在列表、搜索和站点地图。撤下时同步失效详情、预览、下载和站点缓存，并说明无法召回外部副本。

<a id="rm9-729"></a>

### RM9.729 · 作者从演练场或本机文件轻松投稿到画廊 — `parked`（先验证人工流程） · 未估 · 依赖 RM9.727、RM9.728

**作者。** 在画廊选取本机 `.arch` 文件，或从 Playground 送入当前设计。提交前在本机预检和预览，填标题、简述与公开署名，分清展示、源码和改作许可。无需操作 Git 或开 PR。把“投稿待审”和“复制分享链接”分开。逐次确认才上传，能凭私密回执查状态、修订、取消或申请下架，审核通过才获得可分发的作品网址。

**验收。** 同一份图分别从两个入口投稿，预览与公开结果一致。取消、普通分享、编译失败和缺少许可均不提交。断网重试不重复刊登。服务端重新校验大小、编译预算和内容，不执行投稿者代码，不信任上传的预览。核对超限、恶意标记、他人越权修改、撤回后迟到的审核结果。修订需重新审核。与人工流程比较完成步骤、退回原因和审核工时，未减轻负担就不扩建。首轮不做关注、点赞、评论、推荐排名或交易。
