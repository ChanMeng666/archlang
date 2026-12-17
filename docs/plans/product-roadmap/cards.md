# 产品规划卡片（RM），v2

规则同 `../drawing-set/cards.md`：选依赖已完成的第一张 `todo` 卡（按阶段的先后排）；同一阶段先做"线"以上的卡。**阶段标题里的日期是参考日期，不是门（RM-D27，所有者 2026-11-11，`rulings.md` §6.5）：** 卡在真实依赖满足时开工、CI 绿了就合并，不等某个日期或某个阶段"开放"，冻结期也不挡。规模是 AI 协作日，±50%，是估算不是测量；没有估算的写"未估"。"模型"是建议执行者，主会话可改。每张卡都写明不许做什么。

**状态只写在卡片标题里**，汇总见生成的 [`cards-index.md`](cards-index.md)（裁定见 [`rulings-index.md`](rulings-index.md)）；顺序以 `v3.md` §3 为准。标题格式：

- 卡：上一行是 `<a id="<id>"></a>`（id 小写，非字母数字换成 `-`），标题 ``### <id> · <标题> — `<状态>`（可选的说明） · 规模 · 模型 · 依赖 …``。
- 状态词是封闭词表：`todo`（没开工，或部分已做而余下没人在做，说明里写已做的部分）、`doing`（在做）、`done`（做完；之后裁成一行墓碑 `- <id> · <标题> → done …`）、`parked`（等写明的触发或所有者一句话）、`dropped`（不做就关闭：撤销，或并入别的卡，说明里写依据的裁定或卡）。
- 每个 `### ` 都按卡解析；分组标题写成 `#### `。改了标题后跑 `npm run gen:roadmap-index`，新卡缺锚点时加 `-- --anchors`。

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

### RM0.8 · Deploy mcp 的 smoke：对固定版本的副本，在一次 302 或非 immutable 的响应上重试几秒（2026-11-12 加，出自 run 43015163598） — `todo` · 未估 · sonnet · 依赖无（线下）

run 43015163598（`9a3be392`，11:49:49Z）的 `Deploy mcp (scripted Worker)` smoke 报 `/svg/<studio.arch payload>: the pinned copy is not immutable: public, max-age=300, stale-while-revalidate=86400`。协调者的判断：版本传播的竞态，部署后一秒固定版本的 URL 落到了旧的 isolate，不是配置缺口；之后的 Deploy run 43025136172 全部 success。内容：让 `scripts/smoke.mjs` 在固定版本的取副本上遇到 302 或非 immutable 的头时重试几秒（有上限、有最后一次的真实错误），其余检查不放宽。证明：一个测试用假服务器先返回旧头再返回 immutable 头；真正的缺陷（一直不 immutable）仍然失败。不许：放宽 immutable 的断言；无上限地重试。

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

### RM5.3 · 代理入门一条 URL — `todo` · 未估（报告 B 引来源估 2–4 日） · sonnet · 依赖 RM5.1

它含一个生成器和一条 drift 测试，还要改 `sync-docs.mjs` 的 PAGES，所以不是纯文档卡：由主执行者做，不由第二个执行者并行；~~冻结期只合 bug 修复、测量与文档，合不了就顺延到阶段 D。~~ RM-D27 之后：依赖 RM5.1 已合并（#703），按核心车道的顺序做，绿了就合并。

docs 站一页（名字可改，进 `sync-docs.mjs` 的 PAGES）：一个代理从这一个 URL 出发就能装好、写一张平面、编译、lint。内容由 `skills/archlang/SKILL.md` 与 `llms-install.md` 同步生成（生成器从这两个源派生，不重抄），带 drift 测试。

证明：全新会话只给这个 URL，能编译并 lint 一张 12×8 的平面（记录会话的输入与 `arch lint --json` 的输出，放 PR 说明，不进测试）；drift 测试绿；`docs:build` 绿。

不许：手抄 SKILL 或安装说明；页里出现"first/only"、合规、IFC 或 3D 能力承诺；加 `.mcp.json`；示例 fence 用活编译的 `arch`（片段用 `arch static`）；示例里出现新的 fixture 家族名（`.claude/rules/docs-prose.md`）。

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

无障碍 profile 加转身空间检查：房间减家具的最大内切圆，对照读过的条文值。开工前要先定三件事：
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

### RM3.4 · 英尺英寸显示 — `todo` · 2 日 · opus · 依赖 PS7.9 · `[语法]`

P2-10：`dimension_units standard` 或等价词（由 `gen:*` 的闭集决定），图上尺寸以 `12'-6"` 格式显示；`describe()` 仍是毫米（ADR 0027 口径不动）。英尺英寸**长度字面量**输入已存在（`12ft6in`）；`units ft` 不存在，今天是 `E_PARSE`（证据见 RM9.8 与 `archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md` §9.1）。

证明：不用它的图字节不变；`fmt` 往返；`W_DIM_TEXT_MISMATCH` 仍读得懂。

不许：改内部单位；在 `describe()` 输出英制。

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

**状态：四张卡都是 `parked`。** 所有者 2026-11-27 的原话是"目前先确保开发计划已经准确完整地落档，暂时不实施"。按本文件的选卡规则，`parked` 的卡不会被挑中。所有者说开工时，协调者把四张卡改回 `todo`，并在 `rulings.md` §6.40 记下那句原话。

顺序：RM8.11 → RM8.12 → RM8.13 → RM8.14，每张卡依赖前一张，一张卡一个 PR。RM8.12 与 RM8.13 都会移动钉子和关键帧，依次做可以避免两个 PR 互相冲掉对方的重钉。RM8.14 在定下来的几何上调明暗。代码只改 `packages/archlang-3d`。包外会动的只有重生成的资产（`docs-site/public/3d/`），以及 RM8.14 若改 `PREVIEW_LIMITS` 时的各个公开面。不碰 `src/` 或 2D 符号，所以 SVG、`describe()`、`lint()` 逐字节不变。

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

### RM8.11 · T0 部件工具：放样的补全与超椭圆截面（借鉴 sand3d 的思路） — `parked` · 2 日（主会话估） · opus · 依赖无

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

### RM8.12 · 起居、卧室家具细部 — `parked` · 3 日（主会话估） · opus · 依赖 RM8.11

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

### RM8.13 · 厨卫家具细部 — `parked` · 3 日（主会话估） · opus · 依赖 RM8.12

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

### RM8.14 · 材质与明暗（RM-D94） — `parked` · 3 日（主会话估） · opus · 依赖 RM8.13

今天：查看器的实体网格用 `MeshLambertMaterial` 加 `flatShading: true`（`src/replay/mount.ts`），所以圆的、放样的部件看起来是一圈棱面。接触阴影层是 `MeshBasicMaterial`。灯是三盏：半球光、主光、补光（`mount.ts` 里模块私有的 `LIGHT`），加 `NeutralToneMapping`。颜色的来源：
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

### RM6.1b · 3D 读 `slab` — `todo` · 未估 · opus · 依赖无（线下）

现象：RM6.1 的 `slab` 只进 `describe().heights`，`archlang-3d` 的楼板仍按旧厚度。内容：`packages/archlang-3d` 读 `level` 的 `slab`，楼板厚度取作者值，没写时不变。证明：用了 `slab` 的图 3D 楼板厚度随之变；没写的图 Mesh3D 与 GLB 逐字节不变。不许：让核心依赖 3D；给没写的图猜板厚。

<a id="rm6-1d"></a>

### RM6.1d · RM6.1 的评审余项（2026-11-12 加，出自 #721） — `todo` · 未估 · opus · 依赖无（线下）

六件小事，可拆：
1. `clear` 大于层高、`slab` 不小于层高，现在都不报诊断。内容：设计一条 W，并量编译器路径字节（#721 后为 393,692 B / 401,000 B）。不许：不量字节就加。
2. `import … as` 会静默丢掉模块里的 `section`。内容：报一条警告。
3. 编辑器高亮器把 section、slab、look 在 id 位置上着了关键字色（`sheet` 已处理过）。内容：照 `sheet` 的做法修。
4. OpenPlan3D 的 `UNRESERVED_KEYWORDS` 过滤没有测试。内容：补测试。
5. `levelPlanFor` 的缓存键不含注册表（只因每注册表一份解析备忘才安全）。内容：键里加上注册表，或在注释与测试里钉住这一前提。
6. `droppedFromStorey` 用 `BUILTIN_REGISTRY` 做 `nameOf`，没用平面自己的注册表或 `KIND_FACETS`。内容：改用后者。
证明：每件各一条测试；字节恒等律不变。不许：顺手改别的。

<a id="rm3-3"></a>

### RM3.3 · mask 导入 — `todo` · 3 日 · opus · **触发：第二个独立来源带样本**

`docs/import.md` 已提到一个把分割 mask 变成 Plan JSON 的实验工具；`docs/from-an-image.md` 已是 CR7 ① 的工作流页。本卡把实验工具推进为 `archlang import --from mask`，输出可 lint 的 `.arch`，丢弃物进 `W_IMPORT_DROPPED`（与 OpenPlan3D 导入同路）。工作流页只加一段"有 mask 时"。

不许：在核心里读像素；任何视觉模型依赖；重写 `from-an-image.md`。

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

### TR40 · 2026-12-10 线束审计的余项（2026-12-10 加，出自 RM-D177） — `todo` · 小 · sonnet · 依赖无（线下）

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

### AF13 · `arch edit` 与 MCP `edit`：按元素修改，核对旧值 — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 5 日 · opus · 依赖 AF14

用 `new-cli-flag`、`new-mcp-tool` 两个 skill。不许：把编辑放进 `compile()`（它保持纯函数）。

**局部编辑验收。** 复用[改一间房](../../edit-one-room.md)的平面：先记下要加宽的房间、宽度按净面还是中线量，以及要保护的具名房间和窗。走 CLI 和 MCP 各做一次同样的修改，在修改前后核对所选口径的宽度、相邻房间让出的尺寸与 `archlang impact --lock` 的结果。再用已过期的旧值请求编辑，确认操作被拒、源码保持原样。锁验收使用底层显式 id，报告分列已核对、发生改变和无法核对的对象。 共享定义与实例对照由 [AF35](#af35) 验，勿在此重复实现。

<a id="af14"></a>

### AF14 · `impact`/`diff` 报告 `id_deltas`（RM-D62） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 1 日 · sonnet · 依赖无

**边界与证明。** 先在 `impact` 和共享比较层验证编号对照。`arch diff` 由 RM2.2 接入，不是本卡的前置条件。匿名构件前插、删除、调序各测一例，显式 id 保持原值。对重复且无法唯一配对的对象保留不确定性，不能按序号硬配。编号对照不证明几何没变。家具配对归 RM9.56，墙与洞口误配归 RM2.2 的 PS0.23，不在这里再写一套。

不许：改自动 id 的生成方式。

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

### AF20 · Lark 语法与"每个文件一处违例"的语料 — `todo`（RM-D64 的 blocked 已由 RM-D65 解除；低优先） · 2 日 · sonnet · 依赖无

不许：手写语法（与 GBNF 从同一张 token 表生成）。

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

### AF25 · MCP 补上 `fmt`、`impact`、`ast`、`reroll` — `done`（四个工具都已上线：`impact` #1612；核心步数预算与导出 #1636；`describe` 邻接计量 #1638；`lint` 围合计量 #1643；`fmt`、`ast` #1642；`reroll` #1615，RM-D267。所有者 2026-12-15 定：不加 MCP 上限、不做仅 stdio；`ast` 的 4 MiB 回答上限见 RM-D257；`reroll` 对错误方案答 `ok:false` 是批准的例外，RM-D270，CLI 对齐归 RM9.179） · 每个工具 1 日 · sonnet · 依赖无

`impact` 复用 [RM9.46](#rm9-46) 的结构化房间面积和最低层总量，保留缺值与零的区别。工具是否可用查 `packages/mcp/capabilities.md` 的工具列表，CLI 命令另列。`explain` 归 AF5。一个工具一个 PR，用 `new-mcp-tool` skill，stdio shim 和托管 Worker 一起改。不许：新工具的行为与 CLI 不同。

---

#### 从任务发现到第三方接手

[验收场景与接口边界](design/agent-design.md) · [取卡顺序](v3.md#agent-design)。同一问题只在下列卡或所引用的既有卡验收。未知结果要说明涉及对象和下一步。

<a id="af27"></a>

### AF27 · 扩展图元的依赖分析与改图预检 — `todo` · 1.5 日 · opus · 依赖无

**内容**　用 `test/plugins.test.ts` 的 tree 分别改半径、插入引用参数和只改房间。贯通 `statementExprs`、`dependsFacts` 与 `impact`。先处理未声明读取能力的旧插件，只有能证明时才列出依赖。

**证明与边界**　普通 `describe`、依赖查询、比较及锁均不抛异常。未知对象有具名诊断和范围，不能让保护检查误通过。无插件对照、原生诊断与输出保持。禁止用空数组假装没有依赖。

<a id="af28"></a>

### AF28 · Plan JSON 明报扩展损失 — `todo` · 1 日 · opus · 依赖AF27

**内容**　用同一张图加减 tree，再用显式命名的自定义图元重复。复核 RM6.1d 第 6 项对注册表的假设，按层记录无法投影的种类、对象与数量，复用 `dropped` 或明确拒绝。读者为 JSON 导出调用者。

**证明与边界**　两个结果可区分，保留其他损失行，重复实例和多层不漏报或重复计数。无扩展输出不变。不能把所有图元当成家具，不能承诺无损往返。

<a id="af29"></a>

### AF29 · 修正 starter 的停止条件与计量提示 — `todo` · 0.5 日 · sonnet · 依赖无

**内容**　由 `src/cli/context-starter.ts` 改生成入口。无卧室窗案例分开报告普通检查、严格检查、未满足意图及人工待核。给净面积读数和外轮廓各写明口径。

**证明与边界**　删窗应看到 `W_BEDROOM_NO_WINDOW` 并继续处理，恢复窗后仍查原需求。普通警告语义与工具退出码不变。禁止扩大上限或顺改规格书。

<a id="af30"></a>

### AF30 · 让直接连通建议先查共用边 — `todo` · 1 日 · opus · 依赖无

**内容**　走 `living → hall → bedroom`、仅角点相接、有共边但无开口、已有合格开口四例。复用真实房间几何分清相邻与可通行，给出涉及对象、前提与下一步。

**证明与边界**　隔厅时不再推荐不可执行的门。可执行建议回放后不引入 `E_WALL_BETWEEN_NOT_ADJACENT`，已有连通不重复加门。禁止包围盒推断、静默改布局或提升 advisory 等级。

<a id="af31"></a>

### AF31 · 分开报告已检查范围与满足情况 — `todo` · 1.5 日 · opus · 依赖AF29、AF30

**内容**　在现有 intent 与 `score` 消费入口标出分母、未满足项、未映射要求和计量口径。空对象、只映射部分、未知字段、advisory 失败及净面积例各一项。用[中心线与净跨对照](design/chat-replies.md#what-a-successful-call-proves)核对同一个数值换了口径不能算满足。读者为 CLI 和 MCP 调用者。

**证明与边界**　空集合不宣称完成，11.97 m² 净面积面对 12 m² 下限仍未达标。没有原清单时覆盖率未知。保留原分数定义及字段兼容性，不擅改 `areaM2` 或添加新语法。

<a id="af32"></a>

### AF32 · 只支持工具调用的宿主也能起步 — `todo` · 1 日 · opus · 依赖AF29、AF25 的 impact 部分

**内容**　从现有 MCP `read_me`、工具描述与能力清单给出最小入口、版本来源、任务导航、降级路径和最终复查。分别模拟有、无 Resources 的客户端及旧工具。

**证明与边界**　不取 `archlang://spec` 也能完成最小创建和改图预检。缺功能明确提示，版本未知不猜。不得把工作树或 npm 版本当作服务端版本，不复制整份规格。

<a id="af33"></a>

### AF33 · 按对象缩小 MCP 事实与诊断输出 — `todo` · 1.5 日 · opus · 依赖AF32

**内容**　从 `describe` 开始，复用 CLI 的房间、字段选择语义。保留诊断与截断说明，支持按需展开。核对两种 MCP 宿主与完整输出。

**证明与边界**　同一房间的单位、值、缺失项与完整结果一致。未知 ID、重名跨层、不支持字段均有明确结果。记录请求和返回字节及调用次数，不把字节当 token，不改变默认响应。

<a id="af34"></a>

### AF34 · 按任务分层加载技能与示例 — `todo` · 2 日 · opus · 依赖AF18、AF32、AF33

**内容**　主技能只路由任务、确定验收和回退。四个专项入口按创建、改图、审阅、导出取生成的签名、依赖、最小正反例和诊断。按当前平面查询可用宿主、开口与参数，缺事实明示。

**证明与边界**　单卧室任务不预载楼梯屋面，多层任务能发现楼梯与洞口。验证示例可编译、错误可重现、全规格路径可用。按任务记录全程上下文和往返，禁止手写平行语法表或宣称模型收益。

<a id="af35"></a>

### AF35 · 共享实例的局部编辑与保护范围 — `todo` · 2 日 · opus · 依赖AF14、AF13、AF27

**内容**　用 Kit of Parts 明确命名可保护家具。先把主卧床实例 1600 改为 1800 mm，再改共享定义作反例。展示实际写入点、引用实例、无法归因的变化和保护对象。

**证明与边界**　局部只变两件，共享改法波及次卧且锁失败。房间锁不冒充内容锁，匿名 ID 拒锁，过期旧值或导入变化拒写。核对输入文件字节和回退，禁止按顺序强配。

<a id="af36"></a>

### AF36 · 用独立原约定复查所选方案 — `todo` · 2 日 · opus · 依赖AF31、AF35、EMB.11

**内容**　复用 EMB.11 的选择与回执，将原始条目、来源、理由、已接受取舍、未决条件和候选分开。按选中源、导入、规则与工具版本复查，产出可交接的差异示例。沿用[同图三稿](design/chat-replies.md#what-a-successful-call-proves)，分别解释本稿余量与相对原要求的差距。

**证明与边界**　同图删约束、降阈值、错选分支、迟到结果、只改导入文件都不能以旧回执通过。接受取舍后保留前值及确认依据。禁止静默重写原要求、写入用户数据或另造语言。

<a id="af37"></a>

### AF37 · 有界候选比较的离线原型 — `todo` · 2 日 · opus · 依赖AF30、AF36

**内容**　在编译器外枚举窗位与玄关修改。逐项复查严格诊断、原需求、锁和连带代价，排除不可行项后展示有区别的候选。保留输入、顺序、次数、拒绝原因和停止条件。

**证明与边界**　窗位三选一和玄关 51 项分别有反例。固定输入可重放，穷尽、预算停止与无解可区分。读数变化要解释，不能硬编码胜者、静默落盘、调用付费模型或把搜索塞进 `compile()`。

<a id="af38"></a>

### AF38 · 外部贡献入口与公开 API 最小样例 — `done`（#1653；`src/index.ts` 未改，过时注释转 RM9.177） · 1 日 · opus · 依赖无

车道：云 D（RM-D258）；不改 `src/index.ts`，要改的状态注释报给本地核心车道。

**内容**　拆开内置 `defs.ts` 和外部按次 `plugins` 的说明，核对 `src/index.ts` 状态注释。先给无需 fork 的房间统计和图元样例，再给内容贡献路径。只从已发布公开入口导入。

**证明与边界**　干净消费者可运行，错误输入有诊断，第二次无插件调用不泄漏。标明版本和不支持项。禁止深导入、引导改内部注册表、要求上传用户项目或偷偷安装扩展。

<a id="af39"></a>

### AF39 · 扩展作者自检与能力发现 — `todo` · 2 日 · opus · 依赖AF27、AF28、AF38

**内容**　以 tree 和带参数图元提供作者本地可运行的兼容样例。按解析、绘制、变换、依赖、锁、导出列出已声明、已验证、不支持。反转同关键词不同种类的注册顺序，区分冲突与有意替换。

**证明与边界**　漏 `transform`、关键词冲突、静默丢失和错误依赖能被发现。能力信息与运行样例一致，注明版本对和未测项。不能破坏已有显式替换、自动加载第三方代码或新增包。

<a id="af40"></a>

### AF40 · 可复用内容与反例贡献试点 — `todo` · 1.5 日 · opus · 依赖AF35、AF38

**内容**　用自有合成卫生间和卧室组件给出净尺寸、原点、适用范围、入口、湿墙、镜像、可锁 ID、正确及错误输入。提供不要求 npm 开发经验的提交说明与人工审阅表。

**证明与边界**　另一项目能复用，镜像湿墙与错误尺寸可检查。来源、署名、许可和撤下渠道齐全。无人授权只留内部样例，私有诊断与公开投稿严格分离。外部投稿与独立复用前不建投稿界面。

<a id="af41"></a>

### AF41 · 接收端复用与跨版本验证 — `todo` · 1.5 日 · opus · 依赖AF39、AF40、EMB.12

**内容**　在已有任务上补家具估算、独立检查规则、Python 数据读取三条小样，与 AF38、AF40 共六类。按已打包版本对记录事实、损失和重建工作。比较固定版本冒烟检查与人工语义核对。在已有检查规则样例中加[灶台提示的版本对照](design/agent-design.md#editor-host)，记录规则缺失与无发现的区别。

**证明与边界**　同一输入对照对象、单位、数量及损失，故意错配应被发现。内部回放与真实外部留用分列。遵守社区包固定版本审查，不自动更新依赖、不修改 CI 或收录标准。

<a id="af42"></a>

### AF42 · 外部模型事实回读与复查 — `parked` · 未估 · opus · 依赖具名接收方提供获准样例与具体阻碍

**内容**　只读限定楼层、空间、墙、开口、单位、稳定标识和已知缺失。将原约定对照下游修改，列出不能匹配或无法判断的对象。

**证明与边界**　在真实接收工具核对两轮，记录重画量、丢失项与误配。没有样例就停。反向读取不计 IFC 导出需求，禁止启动 IFC 包、完整往返或 IDS、BCF 集成。

<a id="af43"></a>

### AF43 · 按主题查阅语言参考（AF18 的先行切片） — `done`（#1697，列车 #1706；设计稿第 4 步技能那句按 RM-D280 等插件审核结束；AF22 口径的成本对照未做，归 RM9.194） · 1.5 日 · opus · 依赖无

**内容**　设计稿见 [design/reference-on-demand.md](design/reference-on-demand.md)。`gen:spec` 同时产出主题表；CLI `context --for <topics>`、MCP `reference` 工具与 `archlang://reference/{topic}` 按主题给规格书切片。MCP 说明与技能第 1 步改为入门版优先、按需取主题，完整规格书留作回退。`validate` 的 `next` 按错误目录的元素映射加 `see`。

**证明与边界**　漂移测试证明主题拼回规格书正文，未知主题给可恢复提示。规格书字节与上限不动，不加语法，不写第三份语言描述。`see` 先确认不落在字节恒等律摘要里。成本对照只按 AF22 离线口径报数，不宣称模型收益。

<a id="af44"></a>

### AF44 · MCP 工具描述与回答的字节 — `done`（RM-D259；第 1、2 步 #1721，示例与互指保留，RM-D289；第 3 步按 RM-D290 受托改紧凑 JSON） · 1.5 日 · opus · 依赖无

**内容**　1）生成两台服务器（本地与托管）每会话下发的工具描述与输入模式总字节报告，加只降不升的棘轮测试；删去描述里与 `capabilities.md` 重复的示例和互指。2）`compile` 加可选的只回诊断不回 SVG，说明里写明 `validate` 是不出图的检查。3）量 `describe`、`lint`、`validate`、`impact` 改紧凑 JSON 的节省，再决定。

**证明与边界**　前后字节数；mcpb 清单与 lockstep 测试照过。第 1、2 步默认回答不变，不改工具名与模式，`source_hash` 等不受影响。说明仍守 900 字符上限与不写 shell 的目录规则。不宣称模型收益。

<a id="af45"></a>

### AF45 · 非技能宿主入口与技能体积棘轮 — `done`（RM-D259：云 M；#1719） · 1 日 · sonnet · 依赖 AF43（入门版优先的措辞随它）

**内容**　Cursor 规则、Copilot 与 Gemini 的上下文文件、`.claude/agents/arch-author.md` 改为先读入门版、按需取主题，并教 `describe --select`、`--room`。`llms.txt` 给 `llms-full.txt` 标出体积，指向按主题入口。核对每个宿主只装一份技能（`skills/` 与两个插件里的副本）。

**证明与边界**　每个 `SKILL.md`、`.mdc`、Copilot 文件加字节棘轮测试；生成文件仍由 `gen:*` 产出，漂移绿。技能内容的按任务拆分仍归 AF34，本卡不搬章节。

<a id="af46"></a>

### AF46 · 诊断帮助覆盖率报告 — `done`（只出报告；#1696） · 0.5 日 · sonnet · 依赖无

**内容**　生成报告：每个 `E_*`/`W_*` 是否带 `fix`、`hints`、`explain` 条目与正反例，按出现频率排序（语料与评测 brief 的离线编译）。缺帮助的高频码开后续卡。

**证明与边界**　报告可重放、由脚本生成；不改诊断文本、不动 `lint()`/`describe()` 字节；不读 `eval/live-runs/t3/`。

<a id="af47"></a>

### AF47 · 宿主能分清画不出、未检查与无提示 — `todo` · 1 日 · opus · 依赖 AF38

车道：云 D。为嵌入编辑器的开发者给出可运行的最小示例和同仓测试，只用公开的 `compile`、`lint` 和返回的诊断。输入原文、所选版本与每一步结果一起保留。按[宿主用例](design/agent-design.md#editor-host)分别说明能否显示、检查是否完成、还有什么要处理。空图与有警告的图均不得报错丢稿。

**证明与边界**　损坏原稿不能出现零错误的成功提示，跳过或中断的检查不显示通过。有效无提示的对照仍可用。保留原始诊断代码与位置，不能解析英文提示推断状态。故意清掉失败结果应使测试变红。覆盖名称歧义，不改词表、规则或检查输出。与 AF31 的需求覆盖分开。

<a id="af48"></a>

### AF48 · 保留原稿的单参数编辑示例 — `todo` · 1.5 日 · opus · 依赖 AF47

车道：云 D。给同一宿主加一次门宽预览、确认与撤回。只支持样例中可唯一定位的顶层数字参数，用公开的 `applyLetOverride` 与 `impact` 比较原文和候选，按[宿主用例](design/agent-design.md#editor-host)检查目标、保护对象及提交时的原稿。说明哪些图仅能查看，如何取回原文。

**证明与边界**　独立门必须能改，不能全部拒绝。共享、过期、无法证明范围或编译失败时零写入。切换视图、预览与取消分开验证。源码差异仅限目标数字，撤回原文逐字节相同。不重印整图、不用 Plan JSON 重建、不引入编辑器依赖或新 API。任一能力不足时留下最小反例，交 AF13、AF35 对应项，禁止用字符串猜位置。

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

按 RM9.0 的判定逐类实施：加 lint 的那些类，每条规则一张小卡，带 §0 规则卡的门（公开的一对夹具，留出的一对放私有仓库，跑遍 `examples/**` 的报出数）；声明不查的那些类，写进一份公开的"不检查清单"（`docs/says-no.md` 或参考文档里）。验收：RM1.1b 的报出数。不许：为了拉高报出数去放宽规则的误报标准；把留出集写进公开仓库。

<a id="rm9-7"></a>

### RM9.7 · 整图缩放或变换写成一句（N2） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 AF14

先做 CLI 版（`arch transform --scale <k> --keep <id>…`），输出改写后的源码和 `impact` 报告；是否再加语言形式（`place … scale`）要另开一张 `[语法]` 卡。证明：2026-11-18 试用的 H2 用一条命令做完，并且 `validate --strict` 干净。不许：改写源码时丢掉注释或 `let`；不经 `impact` 就静默移动被 `keep` 锁定的值。

<a id="rm9-8"></a>

### RM9.8 · 英尺英寸作为真正的单位（N9；并入 RM3.4；下游请求 5） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 4 日 · opus · 依赖 PS7.9 已做、spec 余量 · `[语法]`

`units ft-in`（或 RM3.4 原定的形式）：内部用 1/16 in 的整数表示，相加精确，尺寸以英尺英寸显示，面积用 sq ft，比例尺（英制/双单位：英尺与米两条刻度，RM9.32 分诊的探针 §3 第 28 条）一并做。公制平面字节不动。做完时 RM3.4 在同一 PR 里裁掉。**证据更新（2026-11-28）：** 第三方实测（`archlang-lab/plans/product-roadmap/evidence/2026-11-meltflex-review.md` §2.3 第 3 条）把"公制优先，美国用户的平方英尺来自换算"列为局限之一。**证据更新（2026-11-29，RM9.32，`main` `8794a555`）：** `units ft` 今天是 `E_PARSE: Unsupported units "ft" (only "mm" is supported)`；英尺英寸只作长度字面量输入：`size 12ft6in x 10ft` 与 `10ft9.125in` 编译通过，后者存成 3280（3279.775 舍入），输出仍是毫米（`archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md` §9.1）。RM3.4 的"`units ft` 输入已存在"应读作"字面量输入已存在"。不许：把英尺换算成毫米再舍入后存储（这正是今天的缺陷）。
**待定的设计问题（RM-D149，backlog UF.13，#1273）：** 每个英制字面量各自舍入到整毫米，`12ft` + `12ft` = 7316 而 `24ft` = 7315；改成在 resolve 时只舍入一次（选项 3）会移动每个英制平面的字节、改掉成文的规则，要所有者的 ADR，归本卡一并定；今天只做了诊断提示与文档（RM-D149）。

**路线位置：** 英制输入留在路线上（RM-D160）。做法与门不变：字面量输入已有，缺的是精确的内部表示、英尺英寸显示与 sq ft；UF.13 的一次舍入要所有者的 ADR，归本卡一并定。不许：为这张卡另立第二张英制卡。

<a id="rm9-9"></a>

### RM9.9 · 场地包络，advisory（N7） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 3 日 · opus · 依赖 PS4.9 的卡位 · `[语法]`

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

<a id="rm9-14"></a>

### RM9.14 · 3D 查看器的钩子（N4；下游请求 9） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · opus · 依赖无（在 `packages/archlang-3d`）

包括 `onContextLost` 选项或句柄上的 `gl` 字段、单独显示一层、导出 `renderStill`。只改 archlang-3d，随下一次核心 tag 发布。不许：核心依赖 3D 包。

<a id="rm9-15"></a>

### RM9.15 · 用户能读到的文字（N1） — `todo`（RM-D64 的 blocked 已由 RM-D65 解除） · 2 日 · sonnet · 依赖无

包括 `W_KEEP_VIOLATED` 的 "A keep moves nothing."、`W_ANNOTATION_OVERLAP` 里的 `dims auto all`、`describe()` 写进 `<desc>` 的原始 id、尺寸文字的 `aria-label`（opt-in 输出）。消息规则照 §0：lint 的 `message` 不含 id。按 RM-D56 的方法证明。不许：改诊断码。

<a id="rm9-16"></a>

### RM9.16 · 检查召回率要有独立的标注（N1、N3；RM-D95） — `todo` · 1 日 · opus · 依赖 RM1.1b 的那次运行

RM1.1a 的"N 个缺陷"是由同时在写规则的执行者数出来的，召回率的分母因此是自评的。RM1.1b 跑完之后，另找一个与规则编写无关的标注者（所有者本人，或一个没见过规则卡与 RM9.0 分类的新上下文实例）独立数一遍缺陷，至少覆盖一个子样本（六份 brief 里的三份）；报告两份缺陷清单的一致数与不一致项，按清单的并集重算 k/N，两个数都写进 `handoff.md` 的测量表。不许：让标注者看到 lint 的输出再数；把不一致项按规则作者的意见裁掉而不写明。

<a id="rm9-17"></a>

### RM9.17 · `spec.llm.md` 作为上下文的审计（N8；RM-D95） — `done`（2026-12-10，只出文档） · 1 日 · opus · 依赖无

逐节判定、基线计量和保留入口见[设计稿](design/spec-context-audit.md)。基线为 29,995 个 UTF-16 码元，首批两处重复可省 347 个。RM9.69 已在 #1369 删掉，评审后补回 57 个码元的家具放置建议。

<a id="rm9-18"></a>

### RM9.18 · MCP 工具描述与错误按工具设计清单过一遍（N8；RM-D95） — `done`（compile #1411，其余 11 个 #1434–#1444；新工具 `impact` #1612 带上同样的描述与 `error_kind`） · 每个工具 0.5 日 · sonnet · 依赖无（与 AF25 同一处，先后都可）

对 `registerTools`（`packages/mcp/src/tools.ts`）里的每个工具核对：描述是否写明用途、何时用它而不是相邻的工具（例如 `validate` 对 `lint`、`describe` 对 `compile`）、输入输出格式、一个例子；错误结果能否区分"参数错"、"源码有诊断"、"超时或内部失败"和"结果为空"，并说明可否重试。改动只是描述文字与错误结果的结构时，照 `.claude/rules/mcp.md` 的加法约定（模式只增不删）。不许：为此改工具名或删参数。

#### 第三方实测（MeltFlex，2026-11-15）带出的卡（2026-11-28 加；证据、核对与读法见 `archlang-lab/plans/product-roadmap/evidence/2026-11-meltflex-review.md`）

对方在 Claude Code 里用 1.62.0 的五个技能端到端跑了一个两室一卫约 80 m² 的 brief：技能被自动选中，验证器抓到门扇碰浴缸（差 25 mm）并被修正，尺寸链闭合；同一 brief 的图像模型方案数字全部不闭合。批评集中在"有效不等于好"：入户直通起居、两卧等大、起居呈带状、没有壁柜与洗衣；另有公制优先、3D 交给了别家、Codex 贵且要开网络、单一维护者宜固定版本。下列卡都是 `todo`，排期由所有者定（审阅稿 §5 有建议的先后）。

<a id="rm9-23"></a>

### RM9.23 · 图纸表现审计：`finish` 与默认图纸 vs 图像方案的元素（只出设计稿） — `done`（2026-12-11, #1404, [设计稿](design/drawing-presentation-audit.md)） · 1 日 · opus · 依赖无

对方说图像方案"看起来更专业"（家具符号、填充、指北针），读者不核对数字时更有说服力。内容：在 `design/` 下出一份审计：(1) `brief-to-plan` 技能描述说"finishes it as a sheet"，核对它是否总跑 `archlang finish`、跑了之后图纸多了什么；(2) 逐项列出默认图纸已有与没有的表现元素（指北针、比例尺、墙体填充/剖切填充、家具符号、房间名与面积、图框），对照 `docs/agents/iron-laws.md` 的绘图律（绘图改动不移动 `describe()`/`lint()`，字形不得新增手性）判定哪些可以作为默认、哪些只能作为选项；(3) 给出候选改动的清单与各自的字节影响预估。与 RM9.34（探针带出的图纸排版设计稿：两层一张、自由引线、折断线、百叶墙）互相引用，不重复对方的清单。证明：设计稿本身；不改任何源码字节。不许：本卡里改绘图；为了"好看"画出没有依据的东西（虚构家具、虚构门）。

家具样图验收用同一套带尺寸的布局：分别看印在纸上的 2D 图和固定视角的 3D preview，记下误认的物件、朝向、走道是否被误读和资源增量。第三方模型的候选入口按 RM-D182 放在查看器侧。

<a id="rm9-25"></a>

### RM9.25 · Codex 路径：断网可用与上下文成本（N8；与 RM9.17 同一处）（只出设计稿） — `done`（2026-12-11, #1418） · 1 日 · opus · 依赖无

本卡的客户端记录按入口填写：本地 CLI、托管工具、独立聊天窗口各记录版本来源、同一份 brief、原图、一次保留房间的改动和失败步骤。使用已存在的工具做通路检查；正式效果比较仍走已有评测裁定。

对方同一 brief 在 Codex 里约 $2.07（Claude Code $0.73），且要先打开网络权限，因为技能经 `npx` 调 CLI。内容：在 `design/` 下出一份调查：(1) Codex 沙箱默认断网时技能的哪一步失败、失败时的报错是否告诉代理怎么办；(2) 断网可用的选项（插件里随带固定版本的 CLI、全局安装的说明、只读 `spec.llm.md` 的降级路径），各自的体积、更新与 provenance 代价（核心零运行时依赖）；(3) 上下文成本：两次运行的差别里哪些可能来自 spec 与技能的长度，与 RM9.17 的逐节判定对齐；只用离线手段（字节数、token 估算），不跑付费评测。证明：设计稿。不许：跑 `eval:live` 等付费评测（所有者专属）；本卡改技能或插件。

<a id="rm9-27"></a>

### RM9.27 · 公开页面引用这篇第三方实测（措辞律之内） — `done`（2026-12-11，#1409） · 0.5 日 · sonnet · 依赖所有者看过措辞（RM-D141 已定）

这是至今第一篇与维护者无关的第三方实测，结论是 ArchLang 画出的平面数字闭合而图像方案不闭合。内容：在 README 或文档首页的合适位置加一行引用与链接，照 `docs/seo.md` §4 的措辞律：写"一篇独立的测试（MeltFlex，2026-11）在同一个 brief 上运行了…"，注明对方销售 3D 工具、与本项目无关；不转述对方的星数与费用；不用"best""first""only"。证明：`test/docs-page-meta.test.ts` 等公开文字守卫全绿；`docs:build`。不许：转载原文段落；把对方的时间与费用写成我们的基准；暗示认证或背书。

#### 真实专业平面图复刻探针（HABS，2026-11-28）带出的卡（RM-D96；证据与读法见 `archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md`）

一个代理只用公开 spec 与 CLI，约 16 分钟把一张公有领域的 HABS 测绘图（Breuer Exhibition House，1949）写成 `.arch`。11 个房间的净面积与印刷值相差都在 3.1 % 以内，其中 7 个在 0.5 % 以内。缺口集中在三处：墙体（混厚、独立建筑、百叶）、英尺英寸、图纸排版。`E_OPENING_NIB` 拒绝了 8 扇真实存在的贴角门，严格校验对这栋住了七十多年的房子留下 13 条警告。下列卡都是 `todo`，排期按 `handoff.md` §2 与 `v3.md` §3，所有者决定；先后建议：RM9.31 与 RM9.32 是小卡，先做；RM9.28 接着做；RM9.29 依赖 RM9.28；RM9.30 只出设计稿，可与 RM9.28 并行。

<a id="rm9-29"></a>

### RM9.29 · 开放数据集转换器 → 带署名发布的 `.arch` 语料（先做 Modified Swiss Dwellings） — `todo` · 4 日 · opus · 依赖 RM9.28（缺口清单决定转换范围）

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

### RM9.30 · 现状记录读法（as-built）：同样的规则，报告而不拒绝（只出设计稿） — `done`（2026-12-11, #1407, [设计稿](design/as-built-reading.md)） · 1.5 日 · opus · 依赖无

**目的：** ArchLang 拒绝不合理的东西，这对设计是对的；但把一栋已建成的房子写下来时，规则会逼作者改掉真实几何。探针中 7 扇门移了位置，`E_OPENING_NIB` 拒绝 8 次。

**内容：** 在 `design/` 下出一份设计稿，回答四个问题：
1. 哪些拒绝与警告在"记录"语境下应当降为报告。逐个列出代码：至少 `E_OPENING_NIB`、`W_DOOR_CLEARANCE`、`W_STAIR_TOO_STEEP`、窗间墙下限。
2. 怎样声明这种读法：语句、lint profile，或 `--profile-file`（与 MX2 的关系）。
3. 输出如何标明"这是记录，数值 X 是假定的"（例如层高）。
4. 与 ADR 0004/0005 的边界：派生位置永不滑动，记录模式只改变是否拒绝，不改变放在哪里；`compile()` 不读 lint profile（`E_OPENING_NIB` 目录说明）这一点是否要动，动的话需要什么 ADR。

还要给出字节影响预估：对现有示例应为零。

**证明：** 设计稿本身；不改任何源码字节。

**不许：** 本卡改编译器或规则；为通过而滑动门洞；动 iron law（若设计需要，写成提案交所有者）。

下面四张卡出自 RM9.32 的分诊（`archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md` §9），状态都是 `todo`，排期按 `handoff.md` §2，所有者决定。

<a id="rm9-33"></a>

### RM9.33 · 探针带出的诊断措辞与 spec 小修（出自 RM9.32） — `todo` · 1 日 · opus · 依赖无

**现象：** (1) `walls from rooms` 遇到不连通楼面时，根因 `E_ROOMS_NOT_TILING` 已点名第二栋，每个开洞的 `E_OPENING_NO_SHARED_WALL` 也已指回根因（RM9.4，done），但根因的提示没有提 `{ except <room> }` 加 `wall … around […]` 这条探针里实际走通的路。(2) `units ft` 的 `E_PARSE` 只说 "only mm"，没指向 `12ft6in` 这类长度字面量；紧接着的 `W_LENGTH_IN_METRES` 提示"若是米，写 `size 12000x10000`"，对想写英尺的人是错路。(3) `spec.llm.md` 第 54 行 `north` 只列四个词，漏了 `|<deg>`（探针 §8 表第 5 行留下）。

**内容：** (1) 给 `E_ROOMS_NOT_TILING` 加一条提示，指向 `except <room>` 加 `wall … around […]`；(2) `E_PARSE` 的提示与 `W_LENGTH_IN_METRES` 在平面写过 `units ft` 时的提示都指向长度字面量；(3) 补 `|<deg>`。

**证明：** 先红后绿的测试；(1)(2) 加提示会移动语料里恰有这些诊断处的 `compile()` 诊断输出，逐个列出；`compile()`/`describe()`/`lint()` 对有效平面的字节不动；(3) 一改 `spec.llm.md` 就连带 `llms-full.txt`、技能包与 spec 字数上限（现在 29,909 个 UTF-16 单位，上限低于 30,000），按 RM-D99 记录的口径处理，且 ArchCanvas 跟进新版时的付费定价跑不能再省。

**不许：** 删掉或合并依赖诊断：每个依赖保留自己的报告并指向根因，是 RM9.4 的设计（`test/root-cause-first.test.ts`、`CHANGELOG.md` 钉着"不丢掉任何一条"），推翻它要所有者裁定，残留归 `docs/backlog.md` SR.3；改 `E_ROOMS_NOT_TILING` 里"点名第二部分"的措辞（只许加提示）；为了少报而吞掉真错。

<a id="rm9-34"></a>

### RM9.34 · 图纸排版设计稿：两层一张、自由引线、图纸级折断线、百叶墙（出自 RM9.32；只出设计稿） — `done`（2026-12-11, #1410, [设计稿](design/sheet-layout.md)） · 1.5 日 · opus · 依赖无

**内容：** 在 `design/` 下出设计稿，对 `archlang-lab/plans/product-roadmap/evidence/2026-11-habs-probe.md` §3 第 4、9、29、30 条各回答：今天的最近写法（多层每层一页、ADR 0035 只有房名引线、楼梯梯段折断线、`fence panel` 不是墙）、新增什么、是否碰 iron laws 的绘图律（绘图改动不移动 `describe()`/`lint()`，字形不得新增手性）、字节影响预估。与 RM9.23（图纸表现审计）互相引用，不重复它的清单。

**证明：** 设计稿本身；不改任何源码字节。

**不许：** 本卡里改绘图或加语言形式；为"像图纸"画出没有依据的东西。

<a id="rm9-35"></a>

### RM9.35 · 浅柜被当步入式的最小复现（出自 RM9.32；探针 §3 第 13 条） — `todo` · 0.5 日 · opus · 依赖无

**内容：** 探针说成排壁柜里放衣柜会触发通行受阻警告，"检查把浅柜当成步入式"。与 RM9.31 同法：先写最小平面复现；复现不了就关掉并记录原因；复现了就判定是规则缺陷还是建筑本身，再决定修、改文案或保留。

**证明：** 先红后绿的测试，或一份"复现不了 / 按设计如此"的说明；任何修复列明对示例语料 `lint()` 的影响。

**不许：** 没有复现就改规则；为了让探针平面通过而放宽规则。

<a id="rm9-36"></a>

### RM9.36 · 楼梯平台的地面种类与楼层（出自 RM9.32；RM9.31 第 3 条的残留） — `todo` · 1 日 · opus · 依赖无

**现象：** RM9.31 第 3 条的修法不看地面种类与楼层的关系：二层的 `outdoor lawn` 也算楼面（屋顶花园可以，草地悬在半空不行），种植床 `planting` 也算能踩（探针 §8 "留下的事"）。

**内容：** 先复现，再决定：让地面种类知道自己在哪一层，或给楼梯平台单独一张可踩表。

**证明：** 先红后绿的测试；对示例语料 `lint()`/`describe()` 的影响逐个列出（RM9.31 量过为 0 份移动，须重量）。

**不许：** 没有复现就改规则；放宽任何现有检查。

#### 托管导出与公开描述带出的卡（RM-D117、RM-D118，2026-11-30；计划、清点与验收清单见 [`../hosted-export.md`](../hosted-export.md)）

所有者 2026-11-30 说“请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。”，协调者据此受托裁定两件事，每条可一句话推翻：托管服务器出 DXF 下载地址（HX.1），公开描述先改成真话（HX.4）。三张卡都是 `todo`，没排日期，顺序就是门（RM-D27）；ADR 0036 的第 1 至 3 条仍是所有者没有裁定的提案。

<a id="rm9-38"></a>

### RM9.38 · 公开描述先改成真话：不钉版本的几处（HX.4 第一步；RM-D118） — `done` · 0.5 日 · sonnet · 依赖无（只出文档）

**现象：** 几处公开描述读起来像是 MCP 工具能出 DXF 和 PDF，而两个 MCP 服务器的 `compile` 只出 `svg`、`txt`、`json`，本地的还有 `png`（2026-11-30，核心 1.69.0）。逐处清单（行号、原句、判定）在 `docs/plans/hosted-export.md` § 4.1：`packages/mcp/server.json:5`、`docs-site/mcp.md:3-5`、`.claude-plugin/marketplace.json:12`、`llms-install.md:3-4` 读起来像是；`plugins/archlang/README.md:3-4` 与 `docs-site/floor-plan-tools-for-ai-agents.md:19` 准确但含糊。

**内容：**
- 只改不钉版本的面：`docs-site/mcp.md` 第 3–5 行、`llms-install.md` 第 3–4 行，以及可选的另外两处；用计划 § 4.2 里“今天为真”那一列的措辞。
- `.claude-plugin/marketplace.json` 第 12 行单独一个小 PR（`scripts/risk-tier.mjs` 判为高层级）。
- 第二步不在本卡：钉版本的 `packages/mcp/server.json` 与从它复制描述的 `.mcpb` 清单随下一次发布，经 `release:pin`，发布由所有者决定；措辞已备好（计划 § 4.2 第 1 行）：只有一版，今天与 HX.1 之后都为真（97 个字符），因为 `.mcpb` 包跑的是本地 stdio 服务器，没有 DXF 链接；只讲托管服务器的事实写在只描述托管服务器的面上。

**证明：** `npm run check:quick` 加 `npm run docs:build`；PR 里把每一处改前改后的句子并排写出，逐句对照计划的清点表。

**不许：**
- 在 HX.1 发出之前写“有 DXF 下载地址”。
- 改 `server.json`、任何版本号或生成文件。
- 把讲语言与 CLI 的页面里的“SVG、DXF 或 PDF”删掉：那些句子是真的。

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

### RM9.41 · 没有 `paper` 时不印假比例（出自竞品试用第 3 轮；建议 P1） — `done`（2026-12-11, #1413, train #1422） · 1 日 · opus · 依赖无

**现象：** 写了 `scale 1:50`、没写 `paper` 的平面，PDF 按 1 mm 对 1 pt 出页（标准 12 × 8 m brief 是 16,348 × 12,348 pt，真实比例约 1:2.835），页面上却印着 `SCALE 1:50`；SVG 同样（没有 `width`/`height`，`viewBox` 以毫米计）。没有任何诊断，`summary.scale` 报 `"1:50"`，`describe().sheet` 为 `null`。下游的量测工具与 AI 导入读图上的比例：按 1:50 去量，长度错约 17.6 倍，面积错约 311 倍（证据文档 §1 第 1 条、§2.1）。

**复现：** 标准 brief（证据文档 §2 开头）`archlang compile brief.arch -f pdf -o brief.pdf --json`；读 PDF 的 MediaBox 与文字层。加 `paper A3 landscape` 后页面是 A3、比例为真。

**机理：** `src/chrome-layout.ts` 的 `titleRows()` 只要有 `scale` 就推 SCALE 行，不看 `paper`；`src/export/pdf.ts` 第 16–18 行没有图幅时 1 mm 当 1 pt。

**内容（建议做法，所有者可改）：**
- 没有 `paper` 时，SCALE 行的值印 "NOT TO SCALE"（走 `src/sheet-text.ts` 的词表），比例尺照旧（它按模型单位画，自洽）。
- 一条起草层警告（ADR 0032 允许起草层 lint 读图纸），例如 `W_SCALE_WITHOUT_PAPER`：说明写了 `scale` 却没有 `paper`，图纸不是按这个比例画的；`fix` 指向 `paper A3`（或 `archlang finish`，它会补 `paper`）。入错误目录，`explain` 能查。
- `compile --json` 的 `summary` 增加一个只增不改的字段说明比例是否为真（例如 `scale_true: false`），或在 `summary.scale` 旁说明；以 `compat-check` 为准。
- 备选（不在本卡）：没有 `paper` 时按比例自动选最小能放下的标准图幅。字节影响更大，要所有者决定。

**证明：**
- 先红后绿的测试：对每个写了 `scale 1:N` 的示例，PDF 上若印 `1:N`，则页面的 pt/mm 等于 72 ÷ 25.4 ÷ N（误差 0.1 % 以内）；否则印 "NOT TO SCALE"。
- 字节同一性扫描（`docs/testing.md` §5）：只有写了 `scale`、没写 `paper` 的平面移动（今天的示例是 9 个：garden-loft、hexagon-pavilion、imports、parametric、relational、remodel、studio、themed、two-bed），只动 SVG/PDF 与新警告；`describe()` 不动，`lint()` 只多出这条起草层警告。
- 技能与 spec 第 65 行的说法同步（"Without it `scale` is just a title-block row" 改成与新行为一致），按 RM-D99 的口径处理 spec 字数上限。

**不许：** 没有 `paper` 时悄悄换比例或缩放图形；删掉比例尺；把新警告设成 `E_*`；改有 `paper` 的平面的任何字节。

<a id="rm9-42"></a>

### RM9.42 · 墙越出建筑、门洞比宿主墙长：点名的诊断（出自竞品试用第 3 轮；建议 P1） — `done`（2026-12-11, #1424） · 1.5 日 · opus · 依赖无

**现象（证据文档 §2.2）：**
- 隔墙与门移到 x = −4000（建筑外 4 m）：`ok: true`，诊断只报后果（`W_ROOM_DISCONNECTED` ×2、`W_BOUNDARY_NO_WALL`），没有一条说这道墙在建筑外，也没有一条说门开在建筑外的墙上。房间越出外墙已经有 `W_ROOM_OUTSIDE_SHELL`（P1 里报了 7.2 m²、最多 900 mm），墙没有对应的规则。
- 20000 mm 的门开在 8000 mm 的隔墙上：`ok: true`，只有 `W_LEAF_TOO_WIDE` 与 `W_OPENING_AT_JUNCTION`；没有一条说门洞比宿主墙长、最多能开多宽。

**内容：**
- 先确认今天的规则确实不覆盖（对照 `W_ROOM_OUTSIDE_SHELL`、`W_DOOR_OFF_WALL`、`W_OPENING_OFF_WALL`、`E_OPENING_NIB`），再加两条 `W_*`：一道墙（或它的一段）完全在建筑外壳以外且不属于 `outdoor`/`fence`/`site` 这类本来就在外面的东西；一个门洞的跨度超出宿主墙段的长度。消息带数字：墙离外壳多远；门洞多宽、宿主墙多长、按 `E_OPENING_NIB` 的规则最多能开多宽（"最近的有效值"）。
- 走规则卡门禁（`README.md` 原则 10 与语料 `lint()` 影响清单）。

**证明：** 先红后绿的测试（两个探针平面）；示例语料与 HABS 基准的 `lint()` 影响逐个列出，零误报才合并；`compile()`/`describe()` 字节不动。

**不许：** 设成 `E_*`（今天能编译的平面会失败，属于 RM-D16 的 2.0 一桶，要所有者定）；夹值或自动改尺寸；为外面本来就该有的东西（围栏、室外地面、场地边界）报警。

<a id="rm9-43"></a>

### RM9.43 · 改之前先查：编辑技能在检查不过时停下，`compile --strict`（出自竞品试用第 3 轮；建议 P1） — `done`（2026-12-11, #1450） · 1 日 · sonnet · 依赖 RM9.42 只在措辞上；MCP 一半依赖 AF25

**现象（证据文档 §2.2、§2.3）：** CLI 已能在落盘前比较（`impact --against`、`--lock`、`--expected-hash`），编辑技能第 2、8 步也用它们；但 (1) 技能没说检查显示新增的有效性警告时该怎么办；(2) MCP 没有 `impact`（AF25 `todo`），只用托管服务器的代理没法先查；(3) `compile` 遇到警告照样退出 0 并写出 SVG/DXF/PDF，没有 `--strict`（`compile --strict` 退出 3），只有 `validate` 有。

**内容：**
- `skills/archlang-edit-plan/SKILL.md`：在第 2 步与第 8 步之间写明，如果 `impact` 的 `broke` 里有因这次编辑新增的有效性警告（房间进不去、越出建筑、门洞超长、无主楼面），就不要把副本写回 `plan.arch`；告诉用户数字（哪一条、差多少）和最近的有效改法，由用户决定。总技能 `skills/archlang/SKILL.md` 的编辑段落指向同一条。
- `compile` 加 `--strict`（与 `validate --strict` 同义：有警告就退出 2 且不写文件），MCP `compile` 加可选的 `strict`；默认不变。
- AF25 做 `impact` 时，MCP 工具描述里写明"先查后落盘"的用法；本卡不加 MCP 工具。

**证明：** 技能改动按 RM9.19/RM9.24 的做法跑技能测试（技能文字的钉子）；`compile --strict` 的先红后绿测试（P3 探针退出 2、不写文件；干净的平面退出 0、字节与不加时相同）；`manifest.ts` 与生成的 `docs/cli-reference.md` 同步；`compat-check` 通过（只增不改）。

**不许：** 改 `compile` 的默认退出码；让技能自己挑一个"最近的有效改法"去落盘；放宽任何诊断。

<a id="rm9-44"></a>

### RM9.44 · 用户跳过矛盾时什么都不改（出自竞品试用第 3 轮；建议 P2） — `done`（2026-12-11，#1405） · 0.5 日 · sonnet · 依赖无（只改技能文字）

**现象（证据文档 §1 第 3 条、§2.4）：** brief-to-plan 技能第 31 行已有"两个要求不能同时满足时停下来说明是哪两个"；编辑技能没有。竞品的反例是：问了"6 m + 7 m 放不进 12 m，改哪个"，用户点跳过后仍按推荐项把建筑加长到 13 m。

**内容：** 在 `skills/archlang-edit-plan/SKILL.md` 加一条：编辑请求与平面矛盾（数字加不起来、越出外包、门洞放不下）时，停下，说明是哪两个数、差多少，给出选项；用户不选、跳过或没有回答时，不改任何东西，在报告里把这个矛盾列为未决。总技能的相应段落一致。

**证明：** 技能测试钉住这条措辞；技能字数上限按现行规则。

**不许：** 替用户选默认项；把矛盾静默地"修好"。

<a id="rm9-45"></a>

### RM9.45 · 面积口径写在标签、`takeoff`、DXF 与摘要上（出自竞品试用第 3 轮；建议 P2） — `done`（2026-12-12, #1454 第 1–3 项，#1456 第 4 项） · 1.5 日 · opus · 依赖无

**现象（证据文档 §2.5）：** 默认的房间标签印 `36.0 m²`（轴线面积），不写口径；`takeoff` 的 rooms 表只有 `area_net_m2` 33.93，没有轴线面积列；DXF 文字 `36.0 m²` 不写口径；`compile --json` 的 `summary.caption` 写 "Bedroom (36 m²)"。只有写了 `schedule rooms net`（标签印 "33.9 m² net"）或房间表（表头写 CENTRELINE / NET）时才有口径。同一张图，图上 36.0、`takeoff` 33.93，读者看不出为什么。

**内容（分开做，前三项只增不改）：**
1. `takeoff` 的 rooms 表加 `area_centreline_m2` 列（csv 与 md 一起），与图上的默认标签对得上。
2. `summary.caption` 与 MCP 的结果文字在面积后写口径（"36 m² to wall centrelines"），以 `compat-check` 为准。
3. DXF 的房间面积文字写口径，或在 DXF 里加一行图纸说明。
4. 图纸上：默认标签印轴线面积时，在图纸说明或标题栏写一行"Areas to wall centrelines"，或者让默认标签带后缀。这一项会移动大多数示例的 SVG，默认怎么印要所有者定。

**证明：** 每一项先红后绿的测试；1–3 项对示例语料的 SVG 字节不动；第 4 项按字节同一性扫描列出移动的文件。`describe()` 不动（它已经给两种口径）。

**不许：** 改面积的算法或 `area_m2`/`net_area_m2` 的含义；改 ADR 0027 的口径；把默认标签悄悄换成净面积。

<a id="rm9-46"></a>

### RM9.46 · `impact` 的结构化面积增减，作为可审提案的数据（出自竞品试用第 3 轮；建议 P2） — `done`（核心与 CLI：[#1428](https://github.com/ChanMeng666/archlang/pull/1428)，合并提交 `69e140cd`；MCP 部分随 AF25）

**合并前现象（证据文档 §1 第 5 条、§2.3）：** `impact` 已在文字里说 "room r_bed resized (36 m² → 48 m²; right edge +1500 mm)"，但 `changed[]` 的 JSON 只有 `detail` 字符串，没有结构化的面积前后值与净面积；下游（playground、代理、编辑器里的"接受 / 拒绝"）只能解析文字。

**内容：** `impact --json` 的每个变化的房间加只增不改的字段：`area_m2 { before, after, delta }` 与 `net_area_m2 { before, after, delta }`，以及 `totals` 的前后值；RM2.2（`arch diff`）做时共用同一词表。出处（是人还是代理改的）不进 `.arch`，属于下游应用。

**证明：** 先红后绿的测试（P1 探针：卧室 36 → 48、起居 60 → 56）；`impact` 的文字输出字节不动；`manifest.ts` 的输出说明与 `docs/cli-reference.md` 同步；`compat-check` 通过。

**不许：** 改 `impact` 现有字段；在 `.arch` 里加作者或时间。

<a id="rm9-47"></a>

### RM9.47 · DXF 每个房间一条闭合多段线（出自竞品试用第 3 轮；建议 P3） — `todo` · 1 日 · opus · 依赖无

**现象（证据文档 §2.6）：** 标准 brief 的 DXF 把两个房间的边界画成 `A-FLOR` 层上 8 条散的 `LINE`，没有闭合多段线；量测工具与估算软件要逐条拼才能得到房间面积。

**内容：** 每个房间加一条闭合 `LWPOLYLINE`（轴线边界，另一层放净边界可选），放在单独的层（按 AIA 层名取一个面积层，例如 `A-AREA`，层名由评审定），图元带房间 id 与名称（XDATA 或同层文字）；现有的 `A-FLOR` 线保留。

**证明：** ezdxf 读回的测试：每个房间恰好一条闭合多段线，面积等于 `describe()` 的 `area_m2`（与 `net_area_m2`，若出净边界）；DXF 的其余图元字节不动；`toDxf` 的金标按新增图元重取并在 PR 里说明。

**不许：** 删除或改动现有的 `A-FLOR` 线与其他层；改 `describe()`。

<a id="rm9-48"></a>

### RM9.48 · `takeoff` 按拆改状态分行（拆除清单）（出自竞品试用第 3 轮；建议 P3） — `todo` · 0.5 日 · sonnet · 依赖无

**现象（证据文档 §2.7）：** 墙写了 `status demolish` 后，`takeoff` 的 walls 表把它整行丢掉，拆除的长度不出现在任何地方；`status existing|new` 也不分行。

**内容：** walls 表在平面写过 `status` 时加一列 `status`（或按状态分组），拆除的墙单独成行；没有写 `status` 的平面输出字节不变。

**证明：** 先红后绿的测试（标准 brief 的隔墙改成 `status demolish`：多出一行 partition、demolish、8000）；示例语料里没写 `status` 的平面 `takeoff` 字节不动，`remodel.arch` 的变化列出。

**不许：** 改墙长的量法；让拆除的墙重新进入 `describe()` 的墙列表或面积。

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

### RM9.50 · 托管查看器：拖动不选中文字，连接后按平面 Fit（出自影片制作实测；建议 P1） — `done`（#1611）

**现象（`archlang-lab/plans/product-roadmap/evidence/2026-12-film-production-findings.md` §1 F1）：** claude.ai 里的 "ArchLang · compile" 卡片（`packages/mcp-worker/src/viewer/viewer.html`）拖动平移时会选中图上的文字标注，Fit 之后高亮还在；刷新对话后卡片停在 "Connecting to ArchLang..." 直到滚进视野，加载后显示整张 A3 图幅而不是按平面 Fit。

**内容：** 平移手势期间禁止选中（图形区 `user-select: none`，或在 pointerdown 时阻止默认选择）；首次连接与重新连接后执行一次与 Fit 按钮相同的取景。复制标注文字如果有人要，留一个显式入口，不靠拖选。

**证明**　查看器浏览器测试覆盖首次连接、重新连接、先收结果后有尺寸，以及容器从 760 缩至 420 px。自动取景下等于手动 Fit，用户平移或缩放后保留自选视角，点 Fit 恢复自动。拖动后 `getSelection()` 为空。不得用定时器猜布局完成，不提高 Worker 包体预算。见[对话验收](design/chat-replies.md)。

**不许：** 改编译输出；去掉滚轮缩放或拖动。

<a id="rm9-51"></a>

### RM9.51 · 文档漂移一扫（出自影片制作实测；建议 P1） — `done`（2026-12-11） · 0.5 日 · sonnet · 依赖无（纯文档）

**内容（证据文档 §3）：** `docs/overview.md:33` 与 `docs-site/agents.md:47` 的示例 brief 改为 52 m²（或写明约 54 m² 是外轮廓）；`docs/seo.md` §8 的插件版本按市场现读（今天 0.56.3）；`docs-site/guide.md:69` 的 "20 commands" 改成从 `manifest` 来的数，或去掉数字；`site-shared/doors.json` 的 claude.ai 步骤先对照 Anthropic 帮助中心的当前文字（所有者账户的入口叫 "Plugins"），有出入再改；`playground/README.md:78` 的主题数；`docs/whats-new.md` 补到 1.69；`docs/integrations.md` 的 Codex 一段写明 Codex 已在 ChatGPT 桌面应用里、仍未实测；`docs/seo.md:316` 的插件目录状态现读；`editors/vscode/README.md:5` 的 "25 rooms" 重测并避免与 25 条警告混读。

**结果：** 已修正 `agents.md` 的示例面积、`guide.md` 的命令数、`doors.json` 的 claude.ai 步骤、Playground README 的主题数、`whats-new.md` 的版本范围和示例、`integrations.md` 的 Codex 段；`overview.md` 的示例 brief、`seo.md` §8 的版本表和插件目录状态行、VS Code README 的 “25 rooms” 在 `main` 上均已移除。

**证明：** `npm run docs:build`；版本与数字都写读取的来源与日期，不凭记忆。

**不许：** 写 "first"/"only"；在本卡里改代码。

<a id="rm9-52"></a>

### RM9.52 · `archlang-export` 技能的 Snyk "Critical Risk"（出自影片制作实测；建议 P1） — `done`（2026-12-11，#1361） · 0.5 日 · sonnet · 依赖无

**现象（证据文档 §3 D12）：** `npx -y skills add ChanMeng666/archlang --yes` 的输出里，`archlang-export` 被第三方扫描标为 "Critical Risk"，`archlang` 为 "Med Risk"。照文档安装的每个新用户都会看到。

**内容：** 查到评分页上的具体理由（`skills/archlang-export/SKILL.md` 里哪条指令或命令触发）；能改的改（例如去掉不必要的 shell 管道、写明不联网、不写用户目录），不能改的在 README 安装段写一句说明。与 2026-11-29 的 buildwithclaude#871 一类反馈（`docs/backlog.md`）对照，别重复开卡。

**证明：** 改后重跑 `skills add`，贴出前后评分；技能测试的钉子不变或按改动更新。

**不许：** 为了评分删掉技能的有效能力；在任何文档里否认评分存在。

**结果（2026-12-11，云 A）：** #1361（2026-12-10 合并）按 Snyk 的 E004 理由改了 `archlang-export` 第 2 步（先预览、问过再写副本）。skills.sh 的 Snyk 页（页面显示 "Dec 10, 2026, 03:46 PM"，未注时区）复扫：`archlang-export`、`archlang-edit-plan`、`archlang-brief-to-plan` 为 Pass / LOW（"No issues detected"），`archlang-review-plan` 为 Pass（12-03）；`archlang` 仍是 Warn / MEDIUM，理由是 W012（#1361 之前已是）（技能叫本地模型用 archlang.uk 上的 GBNF 文法约束解码，该 URL 无摘要或签名），另记 backlog SK.3。卡里要的“重跑 `skills add` 贴前后评分”以 skills.sh 的 Snyk 页代替，“前”取本卡现象段。

<a id="rm9-53"></a>

### RM9.53 · VS Code 插件：README 与实测对齐，再补两项（出自影片制作实测；建议 P1） — `todo`（第一步已做：2026-12-11，#1403；第二、三步未做） · 1.5 日 · opus · 依赖无

**现象（证据文档 §2）：** 0.56.3 的语言服务：lint 警告不进 Problems；`door between ` 之后只补关键字，不补房间 id；跳转定义与重命名只对 `let` 名称有效；`E_UNKNOWN_REF` 没有 "did you mean"；诊断上没有悬停。README 第 30–37 行写的是"编译错误与警告""上下文补全""id 的跳转与重命名"。

**内容（分两步）：** (1) 当天：README 改成实测范围（写明 lint 警告在哪里看、重命名作用于什么）；(2) 再补 lint 警告进 Problems（与 CLI `validate` 同一组规则、可按设置关）与 `door between`/`window on` 等位置补全房间 id、墙 id，`E_UNKNOWN_REF` 带与 CLI 相同的建议。房间 id 的跳转与重命名作为第三步，单独评估。

**证明：** 语言服务的 stdio 测试：一个带 lint 警告的平面发布 `W_*` 诊断；`door between ` 补全列表含该文件的房间 id；`E_UNKNOWN_REF` 消息与 CLI 一致。插件包体预算不变。

**不许：** 在 README 里写实测没有的能力；加预览面板（不在本卡）。

**第一步结果（2026-12-11，#1403）：** README 的功能列表按核心 1.73.0 实测改写：Problems 只有编译诊断，lint 警告不在其中（指向 `npx … lint` 与 playground 检查面板）；`help` 行（含 did-you-mean）不显示；编辑器不解析 `import`，有 `import` 的平面会多出未解析与未知组件的错误；补全、跳转、重命名只对 `let`、参数、循环变量与本文件的组件有效，房间与墙的 id 不在内。实测另发现组件重命名不改 `place` 处的用法（backlog LS.1），编辑器不解析 `import`（LS.2）。第二步时 README 相应各句一并改回。

<a id="rm9-54"></a>

### RM9.54 · `repair` 的输出必须能编译，`fix`/`repair` 无事可做时说明原因（出自影片制作实测；建议 P1） — `done`（2026-12-11, #1419） · 1 日 · opus · 依赖无

**现象（证据文档 §1 F2、F3）：** 咖啡馆平面上 `repair` 不移动 `against` 靠墙的家具，写出的平面再编译不过；`fix` 对 9 条警告一条也没应用，也不说为什么。

**内容：** 先用影片仓库 `data/captures/cafe/` 的原样输入做最小复现；`repair` 在写出前自己编译一次，编译不过就不写，退出非 0 并报告是哪一步造成的；`against` 家具要么按宿主墙一起移动，要么列为"未处理"。`fix` 在没有可应用修复时列出每条警告为什么不能自动修（只有提示、需要人决定）。

**证明：** 先红后绿的测试（咖啡馆复现：`repair` 的输出能编译，或退出非 0 且不写文件）；示例语料上 `repair`/`fix` 的现有输出字节不动，除非本卡说明的那几项。

**不许：** 写出编译不过的文件；为了"修好"而删除家具或房间。

<a id="rm9-55"></a>

### RM9.55 · `compile -f txt|json` 不带 `-o` 的去向（出自影片制作实测；建议 P2） — `todo` · 0.5 日 · sonnet · 依赖无（方向已由 RM-D129 定：方案 A）

**现象（证据文档 §1 F4，今天已复现）：** `archlang compile studio.arch -f txt` 不输出到 stdout，而是写 `studio.txt` 到源文件旁边；`describe`/`lint` 等命令却输出到 stdout，用户（和代理）按管道用会扑空。

**内容：** 方案 A（不破坏）：支持 `-o -` 写到 stdout，帮助与消息写明默认写在源文件旁；方案 B（破坏性，进 2.0 桶）：文本类格式默认写 stdout。受托裁定 RM-D129（`rulings.md` §6.53）选方案 A；方案 B 进 2.0 一桶。

**证明：** 先红后绿的测试；`manifest.ts` 与 `docs/cli-reference.md` 同步；`compat-check` 通过（方案 A）。

**不许：** 不经所有者改默认行为。

<a id="rm9-56"></a>

### RM9.56 · 未命名家具跨版本配对（出自影片制作实测，建议 P2） — `todo` · 1 日 · opus · 依赖无

**现象（证据文档 §1 F5）：** 删掉一条语句后，后面没有 id 的家具全部重新编号，`impact` 把它们都报成变化（两居室变体 41 处；起了 id 后 12 处）。

**内容：** 在比较时先核对未命名家具的类型与几何，验证唯一对应后再判移动。重复家具无法区分时不强配。保持现有自动编号和 `describe()`，供 AF14 复用已确认的配对（RM-D62、RM-D195）。

**证明：** 先红后绿地验证，删除一条语句时 `impact` 只报真实改动，另移动一件可唯一配对的家具时仍报位移。对每份相同输入，用 RM-D56 的方法核对实现前后的自动编号、`describe()` 与 SVG 字节均不变。

**不许：** 让 `impact` 漏报真实的家具移动。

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

### RM9.59 · 常见笔误 `room id <name>` 的解析提示（出自影片制作实测；建议 P3） — `todo` · 0.5 日 · sonnet · 依赖无

**现象（证据文档 §1 F10）：** 代理把房间写成 `room id living …` 时，三次得到的 `E_PARSE` 都没指出"`id` 是多余的"。

**内容：** 在解析器的 `room` 分支识别 `id` 关键字紧跟名字的写法，给出带修复的诊断（删掉 `id`）。

**证明：** 先红后绿的测试；合法语料的 `compile()` 字节不动。

**不许：** 接受这种写法为合法语法。

<a id="rm9-60"></a>

### RM9.60 · `archlang md --keep-source`；`archlang3d --version`（出自影片制作实测；建议 P3） — `todo` · 0.5 日 · sonnet · 依赖无

**内容（证据文档 §1 F7、F8）：** `archlang md` 加可选的保留源代码块（图片在前、可折叠的源码在后），默认输出不变；`archlang3d` 加 `--version`（与核心 CLI 相同的格式）。按 `new-cli-flag` 技能登记。

**证明：** 先红后绿的测试；`manifest` 与生成的参考文档同步。

**不许：** 改 `archlang md` 的默认输出。

<a id="rm9-61"></a>

### RM9.61 · 英制输入的图面标注不出半毫米（出自影片制作实测；建议 P3） — `todo` · 归入 RM9.8 · 依赖 RM9.8

**现象（证据文档 §1 F6）：** `12ft6in` 这类输入的平面按毫米标注，出现 1524.5；`grid 50` 吸附掉英制尺寸。RM9.8 做英尺英寸时把这两条作为验收用例，不单独做。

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

### RM9.64 · 源码里的光标高亮预览里对应的图形（backlog UF.2；建议 P2） — `todo` · 2 日 · opus · 依赖无

**内容：** 选区变化时，在 playground 的预览里找出 `[data-span]` 区间包含光标的节点并描边。墙没有锚点（reference § Source anchors），墙语句要单独的做法，设计时先答。VS Code 预览是第二步，到时另立。今天只有反方向：点图形，光标跳到源码。

**证明：** playground e2e：光标落在一行 `furniture` 上，那件家具被描边；光标在注释或空行上，没有描边。编译产物字节不变。

**不许：** 为了高亮改默认的 `compile` 输出；给默认 SVG 加属性。

<a id="rm9-65"></a>

### RM9.65 · 按卷尺量的净尺寸写房间：先出设计稿（backlog UF.5；建议 P2） — `done`（设计稿已做：2026-12-11, #1412, [设计稿](design/clear-dimensions.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定）） · 1 日（设计稿） · opus · 依赖无；语法落地依赖 spec 余量（RM9.17）

**内容：** 设计稿回答：一种写净宽、净深的房间形式，由墙厚推出中线框；与 `walls from rooms` 怎么组合；两种墙厚的房间怎么算；与 ADR 0027（房间是中线形状）的关系；与 U.9（画出净尺寸）和 RM9.30（按建成现状读规则）怎么分工。动手前先读 UF.5 的证据。

**不许：** 改房间默认的中线含义；替作者调和互相矛盾的测量值（不在范围内）。

**设计稿的算例。** 两间矩形房共用厚 100 mm 的隔墙，外墙厚 200 mm；外墙中线围成 8000 × 4000 mm。隔墙中线距左侧外墙中线 4000 mm 时，两间净宽均为 3850 mm、净深均为 3800 mm。隔墙向右移 300 mm 后，左右净宽应为 4150 和 3550 mm，净面积为 15.77 和 13.49 m²。设计稿须能从卷尺净尺寸还原这两组中线，并说明总宽与两间净宽互相矛盾时，哪一项要交还作者确认。

<a id="rm9-66"></a>

### RM9.66 · 按房间类型的检查：先审计，再补缺口（竞品对照；建议 P2） — `done`（审计已做：2026-12-11, #1415, [审计表](design/room-type-checks.md)；余下部分由 RM9.87、RM9.88–RM9.92 跟踪（所有者授权协调者决定）） · 1.5 日 · opus · 依赖 RM9.0 的分类、规则卡的门

**内容：** 把现有规则（面积与宽度下限、窗、家具与洁具、床与净空、可达性等）按 `uses` 类型逐类列出：每类房间今天查什么、阈值多少、出处是什么。再与外部清单（每类房间的需求与净空，引公开标准）逐项对照，列出缺口；每个缺口判"加 lint"或写进"不检查"清单，做法同 RM9.6。

**证明：** 审计表进 `design/`；每条新规则过规则卡的门：阈值要有出处，公开一对夹具，留出的一对放私有仓库，跑遍语料报出数。

**先核对三个容易误判的例子。** 单人住宅卫生间出现两个坐便器时，先查 brief 的数量要求，并保留公共多厕位的反例。客厅把沙发正面贴墙交给已有的 `W_SEAT_FACING_WALL`，会客或观电视线要读使用者的偏好。厨房分别看洗碗机关上和打开时通道是否可用，缺机型或开启尺寸时记为未知。每行注明现有检查、适用房型、可测条件、反例和缺失信息；交给代理询问或给出方案的偏好写进“不检查”列。可对照[家具布局研究](https://graphics.stanford.edu/projects/furniture/)、[厨房门扇与设备干涉指南](https://kb-media.nkba.org/wp-content/uploads/2024/05/2024-DC-Guidelines.pdf#page=9)和[无障碍卫生间指南的门扇例外](https://www.access-board.gov/ada/guides/chapter-6-toilet-rooms/)。

**不许：** 把任何检查写成合规；采用没有出处的阈值；把 advisory 的净空升成错误。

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

### RM9.68 · 按实尺画地板纵缝，穿过洞口对缝（#1323，RM-D180） — `todo` · 3–5 日 · opus（独立评审） · `[语法]` · 依赖贡献者确认放线并提供两房夹具、PS7.9（已完成）、RM9.69 腾出 spec 余量（已满足）

[地板设计稿与给贡献者的问题](design/floor-boards.md)（英文，给 #1323 的贡献者读）

**贡献者 PR 驱动，中档。** 开工前请确认原点在板中心、240 mm 板宽另加 1 mm 缝，请给出含 1800 mm 洞口的两房小图，并说明原生 PDF 是否必须印缝线。欢迎从 fork 提交，来稿时评审，不占 v3 §3 已排卡的位置。

沿用 `floor boards <w>x<l> [joint <mm>] [along x|y|<deg>] [origin (x,y)]`。节距为板宽加缝宽，每条纵缝画一条线。长度只作图例的备料长度，端缝与错缝留到后续卡。两房规格与原点相同即对缝。SVG/PNG 按模型尺寸铺纹；DXF 原生 `HATCH` 用 `LINE` 写节距、角度与基点，过密时报带源码区间的诊断，不抽稀。原生 PDF 平涂，3D 用木地板饰面。

`spec.llm.md` 的房间行 `floor` 列表新增 `boards …` 形式。需要至少 150 个 UTF-16 码元的可用余量，已由 RM9.69 腾出，并由 `test/llm-spec-drift.test.ts` 守住。合并后按该测试的口径重测。若按 RM-D124 先删可证明的重复后仍不足，逐项列出新语法的码元成本，由所有者决定是否提高上限。

**证明：**

- 用两房夹具验证 1800 mm 洞口两侧对缝。沿 y 铺设时，原点 x = 1845 mm，节距 241 mm，两侧纵缝在 x = 1724.5 与 1965.5 mm。换出图比例，实距不变。
- 读回 DXF 的图案定义，按模型坐标比对缝线基点、角度与节距。用过密夹具核对拒绝位置。
- 用旋转和镜像的 `place` 验证 `transform` 同时变换原点和方向。在输入和变换后都核对 `origin` 的两个坐标受 `MODEL_RANGE_MM` 限制，越界返回带源码区间的 `E_OUT_OF_RANGE`。只供绘图的坐标纳入 `measures()`。
- 在新增求值和分配前先向步数计量器记账，验证 `drawCost` 覆盖新增的全部绘制工作。
- 扩展 `src/statement-print.ts`（现在只输出 `floor.word`），用 `arch fmt` 往返验证保留 `boards` 及各参数。用 Plan JSON 导出、读回并重新编译，验证地板参数与放线相同。
- 用关闭图例、有无 `boards` 的同图验证 `describe()`、`lint()` 字节相同。图例新增行时，按 SR-D10 核对 `describe().sheet` 与图纸适配判定允许的变化。对没有新写法的示例钉住 SVG、`describe()`、`lint()` 的 SHA-256 字节恒等律。

<a id="rm9-69"></a>

### RM9.69 · 先删 spec 里的两处重复，为 RM9.68 留余量 — `done`（2026-12-10, #1369, train #1371） · 0.5 日 · sonnet · 依赖 RM9.17（已完成）

生成器删去 `Common mistakes` 整节和重复的 `suggest` 命令表行。评审发现，只读取 spec 的读者少了优先使用房间锚点的建议。协调者在 `Elements` 的家具行补回短句，提醒读者不要猜 `at` 坐标或按墙厚算 `inset`。CLI 和两套 MCP 服务仍提供家具工作流和 `suggest` 的完整参考。

spec 从 29,995 降至 29,705 个 UTF-16 码元，严格上限内还可写 294 个。其中 150 个由测试守住，留给 RM9.68，其余可用 144 个。合并其他改动后重测。详见[审计第 3 节](design/spec-context-audit.md)。

RM-D180 授权腾出“这段语法所需的余量”。删减先于 RM9.68 完成，免得贡献者的 PR 等余量。评测提示的哈希已变，质量影响由所有者决定是否付费重测。分数比较遵循[提示漂移规则](../../../eval/README.md)。

<a id="rm9-70"></a>

### RM9.70 · CP.5 · archlang-mep 兼容哨兵（RM-D186） — `done` · 0.5 日

夜间报告给出独立包 `archlang-mep` 的命令行能否在检出的核心上运行；结果只作提示，不让夜间变红。[发布检查](../../../.claude/commands/release-check.md)读 `main` 上最近一次完成的夜间运行。

计算连续失败之前，先用 `npm view archlang-mep version` 对照所测的固定版本：npm 上有更新的版本，旧的连续记录作废；等新版发布满七天，重读发布的包内容，再按[手动升级固定版本](../../../test/community-canary/README.md)的步骤升级。

在此记下最新版本，以及它这一段确认不兼容的连续失败从哪天开始；通过一次即中断。连续超过 30 天，或作者放弃维护，即按 RM-D186 保留 MIT 署名派生到 `@chanmeng666` 名下（新 npm 包的首次发布与 trusted publisher 注册由所有者操作）。

<a id="rm9-71"></a>

### RM9.71 · 净高测量口径与实测样例（#1370，RM-D188） — `done`（#1581，`dc1626a11`；按 RM-D231 不等报告人的实测剖面就开工；约定 C1–C10、构造剖面与 6 × 4 m 核对见[设计稿](design/sloped-ceilings.md)） · 1–2 日 · 低档 · 依赖无

本次 PR 合并时，协调者在 #1370 请报告人提供同一房间改造前后的实测剖面。按[设计稿](design/sloped-ceilings.md)标出同一房间改造前后的完成地面、内墙面、膝墙、屋脊、上一层楼板及斜顶与平顶交线。给出顶棚斜面两点，或一点加坡度，标明哪些尺寸来自照片。用这张剖面独立验算净高线和面积；6 × 4 m 的算例另作对照。

<a id="rm9-72"></a>

### RM9.72 · 声明屋面与顶棚完成面 — `done`（#1588，`8ba3a21ac`；已披露的范围：顶棚面与屋面平行、坡度只写度数，偏离设计稿 C7，转 RM9.131；评审余项见 RM9.132；嵌入路径超预算由 RM-D230 经 RM9.127 先腾字节） · 4–6 日 · 中档 · `[语法]` · 依赖 RM9.71、spec 余量

矩形对称双坡给定两条支承线和脊向，单坡给定上升方向。屋面和室内顶棚各记基准、边界和来源。验收举例为双坡房间与入口单坡雨棚；雨棚不贡献居室面积。查验旧屋檐轮廓、墙引用、旋转镜像、格式化往返、公开解析结果与 Plan JSON 覆盖。显式屋脊不依赖 M.16。

<a id="rm9-73"></a>

### RM9.73 · 净高分段面积与分界线事实 — `done`（#1602，`54be6a641`；`describe --facts headroom`，不开时逐字节不变（RM-D189）；内隔墙按 C2 扣除（RM-D236）；余项见 RM9.139） · 4–6 日 · 中档 · 依赖 RM9.72

同一次有预算的裁切产出线段、各段水平面积和覆盖范围。按楼层与房间 ID 验证上层、阁楼、跨脊房间、恰等于阈值的平顶与未覆盖区域。重复运行结果一致；测不全的房间给原因，缺失值不得写成零。

<a id="rm9-74"></a>

### RM9.74 · 在楼层平面画净高线（所有者批准的窄范围显式选用修订，RM-D188） — `done`（#1604，`7da606dea`；`--overlay headroom`；开启时字节读法 RM-D241，测不了的房间报 `W_HEADROOM_NOT_DRAWN`（RM-D242）；spec 29,995 / 30,000；余项见 RM9.143） · 3–5 日 · 高档 · 依赖 RM9.73、RM-D188

显式选用后，在所选楼层的 Scene 内画有标注的细虚线。用改造前后两图在印刷比例下读回 SVG、DXF、PDF 的 1.00 m 与 2.00 m 线，核对线型、裁切、标签与屋檐线可辨。此卡落实出图铁律的修订并同交字节恒等测试：关闭时守住原高度律和示例摘要，开启时只有获准的净高线及其标注可变，其余输出逐字节恒等。移动既有标注、尺寸线或改变纸张大小等额外排版变化须由所有者另行裁定。出图开关不改分析事实。交付时同步更新 `REVIEW.md`、`docs/agents/architecture.md`、`docs/language-reference.md` 和 `spec.llm.md`（生成文件，用 `npm run gen:spec` 更新，不手改）。

<a id="rm9-75"></a>

### RM9.75 · 房间表净高分栏与德国 WoFlV 选项 — `done`（事实 #1624、印刷 #1629，以 RM-D250、RM-D251 的独立表及允许变化为准）

表列“from 2 m”“1–2 m”“under 1 m”“counted (WoFlV)”。按层和房间 ID 对齐改造前后两份文件，逐项核对 JSON 与印刷表的单位、舍入、总计、列宽和扣除位置。6 × 4 m 算例从 12/8/4/16 变为 16/8/0/20 m²。用途、扣除或覆盖不明时保留已知几何量，法定值及受影响的总计留空并说明。此卡落实修订的房间表部分，须以字节恒等测试证明：关闭时输出不变，开启时仅所选单元格可变。出图开关不改分析事实。

已裁定（RM-D189，所有者 2026-12-11）：各区间面积和具名规则的计入面积均作为显式分析选项下的 `describe()` 事实，房间表只负责打印；未选该选项时 `describe()` 逐字节不变。

<a id="rm9-76"></a>

### RM9.76 · 门窗洞顶与坡面的提示 — `todo` · 2–3 日 · 中档 · 依赖 RM9.72、已知洞顶和所属坡面

沿整个洞宽比较原始洞顶与室内衬面、外屋面，含两侧门窗框和跨坡面交点。验收一侧过高、合法山墙高窗、真正穿屋面、老虎窗及未解析的翼部；分别报告衬面冲突、屋面冲突与覆盖不足。既有墙高截断不能掩盖冲突。

<a id="rm9-77"></a>

### RM9.77 · 下游坡屋顶预览与山墙顶 — `todo` · 4–7 日 · 中档 · 依赖 RM9.72、RM9.199（只对 #1731 第 1 点）、[3D.4 设计门](../../backlog.md#3d4--pitched-roofs-in-the-3d-preview-design-first--todo)

在下游以声明的坡面生成双坡和单坡屋顶，裁出山墙顶，验证隐藏屋顶、回放和数据来源。逐项解释 GLB 摘要变化。剖面扩展待 [DS12、DS13](../drawing-set/cards.md) 后另估；平面净高线不等剖面。

**#1731 加（RM-D291）：** (1) 屋面越过上一层地面时，也是上一层的屋面：裁上一层的山墙，上一层被覆盖处不再加默认平屋顶。哪一层被覆盖由核心按 RM9.199 导出，3D 只读，不自己算坡面。(2) 写了 `height` 的墙高出屋面时保持全高，台账记 `wall-through-roof`，不报警告；屋面开洞归 RM9.78（设计稿 §4 已改）。(3) "Roof" 按钮也进演练场 3D 页；`archlang3d view` 加一个起始显示屋顶的选项，入台账。证明：#1731 的两层例子，阁楼山墙随坡面、烟囱顶在 2.10 m、阁楼没有第二块平屋顶。

<a id="rm9-78"></a>

### RM9.78 · 组合屋面与穿透部件设计 — `todo`（RM-D285：不等实测剖面，先出设计稿，默认口径用 #1370 正文的照片尺寸并标明来源） · 设计 3–5 日，实施另估 · 设计低档，实施中档 · 依赖 RM9.72

逐项画出四坡与半四坡、不同檐高的翼部双谷、老虎窗侧壁与墙身、斜屋窗及检修口的洞壁、烟囱穿屋面与顶标高。记录每处室内完成面的归属和覆盖，单独判断烟囱的地面扣除。验收时逐项给测量输入和实施卡；#405 的屋顶窗归此卡。M.16 的推断屋脊不作前置。屋面窗（含 #405 的）已拆到 RM9.146（RM-D244），此卡不再含它。

**12-17 新证据（#1370）：** 主屋坡度 37° 已由室内照片（衬面）与室外照片互证；翼部的约 20° 仍只来自室外照片，没有衬面高度。报告人的实测剖面见 RM9.210。

<a id="rm9-79"></a>

### RM9.79 · `route` 元素首片，可显式显示在平面图上（#1382，RM-D190） — `done`（2026-12-12, #1465）· 2–3 日 · 高档 · `[语法]` · 依赖 spec 余量

照 `src/elements/fence.ts` 把 DS16 的首片做成一个注册在 `defs.ts` 的元素模块。写法是 `route id=… <ped|veh|fire|service> (x,y) (x,y) … [label "…"]`。默认不画，也不进 `drawingBounds`。平面级 `show route <kind>` 在普通图纸上画所选种类，DS17 在 `diagram` 内复用同一写法。

按平面的毫米坐标画折线，按种类定线型。`service` 用虚线，无箭头。其余种类沿折线段画箭头，遵循 DS16。标签沿最长段排布，等长时取第一段。每个显示的种类有一条图例。DXF 按既有大写连字符的专业、主体与修饰符命名规则，每种一层，沿用场地层前缀（实际层名为 `L-SITE-PEDS`、`L-SITE-VEHS`、`L-SITE-FIRE`、`L-SITE-SERV`：仓库的层名规则 `^[ACL]-[A-Z]{4}(-[A-Z]{4})?$` 要求四个字母，由协调者裁定保留规则）。`service` 用现有的 `DASHED` 线型。

有路线时，`describe().routes[]` 给出 `id`、`kind`、可选 `label`、`points`、`length_mm`，含未显示的路线。验收用报告人的管线沟样例和含多种路线的对照图，核对启闭选项、等长段标签、图例、DXF 独立图层与虚线。核对 `drawCost` 和图纸适配，切换显示时 `describe()` 与 `lint()` 的事实相同，仅图纸适配判定可变（SR-D10）。无 `route` 的示例语料用字节恒等测试守住。spec 语法行已写入，余量现为 15 个 UTF-16 码元（另有 RM9.68 的 150 个预留，不得占用；卡里原写的 144 个有误，实测为 85）。

不许：从路线推断地役权等法律权利、容量或其他事实，或加入 `diagram` 与底图降调（归 DS17）。

<a id="rm9-80"></a>

### RM9.80 · `schedule outdoor`（#1383，RM-D191） — `done`（2026-12-12, #1464, train #1466）· 1.5–2 日 · 中档 · `[语法]` · 依赖 spec 余量

在 `SCHEDULE_SUBJECTS` 加 `outdoor`，沿用 `schedule openings` 的独立开关做法。`schedule rooms` 与 `schedule openings` 已可共存，同一平面也可同时列室外表、房间表和开口表，顺序和重复声明不改变选中的表。`describe().schedule` 继续只载房间表行。只有显式选用 `schedule outdoor` 才单列室外表行。

每个带作者所写 id 或标签的 `outdoor` 对应一行。列为 NAME（有标签用标签，否则用 id）、KIND、AREA（实形面积，口径与 `describe().outdoor[].area_m2` 相同）。保留显式 id 的来源，过滤只有自动 id 的无名区域。从 IR 的 `_zone` 取最内层作者声明的区，沿用 `schedule rooms` 的分组与 `SUBTOTAL` 规则，末尾加 `TOTAL`。表的所有行计入图纸适配与绘图预算。

验收用报告人的停车区与车道样例，覆盖标签优先、仅显式 id、无名区、内嵌分区、无分区以及多表共存。核对图纸与 `describe()` 的行、面积、小计和总计，验证表行参与图纸适配且未选用时示例语料逐字节不变。

不许：把室外面积计入 `totals.floor_area_m2` 或房间表；推断停车位（沿用 DS3）。

<a id="rm9-80b"></a>

### RM9.80b · 给分区的室外面着色（#1383，RM-D191） — `todo` · 设计 0.5–1 日，实施另估 · 设计低档，实施另判 · 依赖 RM9.80

先出设计，再单独交 PR。拟用 `zone id "Name" fill <colour>` 给该区的室外面着色，每个着色分区占一条图例。设计须定清嵌套分区的着色归属，并给出两区不同色、同一区多个室外面共用一条图例、无着色声明时输出逐字节不变的验收用例。

不许：改房间填色或面积，把着色混入 RM9.80 的表格 PR，或从颜色推断停车位和用途。

<a id="rm9-81"></a>

### RM9.81 · 外部贡献 PR #1399：门窗编号旁的可选尺寸标注（#405 的一项） — `done`（2026-12-11, #1417，含 #1399 的提交） · 评审 0.5 日，修订另估 · 高档 · 本地 · `[语法]` · 依赖无

**输入。** 外部贡献者从 fork 提交的 #1399 新增 `schedule openings sizes` 写法：门窗编号旁标出宽/高（厘米，例 `W01 151/123.5`），默认输出不变。它对应 #405 清单里的开口尺寸标注；#405 的其余项仍按 RM4.4，并照 Daniel 规则不向 #405 的报告人追问。

**评审要点。** 按 `REVIEW.md` 与 `AGENTS.md` 的新语言形式要求逐条核对：
- 字节一致律：不写 `sizes` 时，全部示例的 SVG、`describe()`、`lint()` 逐字节不变，并由测试钉住。
- 文档与生成物齐全：spec 条目在 spec 余量之内，与 RM9.68 预留的 150 个 UTF-16 码元不冲突；语法高亮、`gen:*` 生成物与 `docs/language-reference.md` 一致。
- 数字一律经 `src/num-format.ts` 输出；标注文字算进 `bounds()`，并计入绘制预算。
- 不得改变 `describe()`/`lint()`；只改图面的变化，按图纸层例外的规则判定。
- 厘米与舍入口径写清，并说明它与英制输入的关系。
- 同一次合并前，用 CLI 加实际例图（`compile` 与 `describe --json`）证明效果。

**处理。** fork 的每次推送都要先批准 CI 运行（`gh api -X POST repos/ChanMeng666/archlang/actions/runs/<id>/approve`）。列车拒收 fork PR，同步也不推到 fork（`docs/agents/gotchas.md` § PRs & CI）。缺口能由维护者补上时，补在维护者自己的分支上，或礼貌请贡献者改，二选一并在 PR 上说明。评审结论用英文写在 PR 上，语气感谢贡献；合并或关闭都写明理由。动 `src/` 的部分要有新上下文的 Opus 评审。

**不许。** 替贡献者重写成另一个功能；在 #405 上追问报告人；为过测试改黄金文件。

#### 上一轮设计稿的后续卡（2026-12-11 加，云端车道 B；出自 RM9.23、RM9.34、RM9.65、RM9.66 四份设计稿）

下面十一张卡把四份已合并设计稿里提出、还没立卡的后续项写成卡，状态都是 `todo`。每张卡的"建议放在"只是建议，排期由本地协调者与所有者在 `v3.md` §3 定。卡内的现象与核对都引自设计稿，动手前在当时的 `main` 上重新确认。两项需要所有者决定的事不在卡里替所有者答，列在本节末尾的"待所有者决定"。RM9.23 的 C8（技能描述点名 `finish`）设计稿标为可选、且是发布项，不立卡。RM9.87 承接 RM9.65 标题里的"语法 `todo`"，RM9.88–RM9.92 承接 RM9.66 的"补缺口 `todo`"；两张旧卡的状态留给本地协调者的记录 PR 改。

**spec 余量（2026-12-11 在 `main` `8c9f537` 上量）：** `spec.llm.md` 渲染后 29,758 个 UTF-16 码元，`test/llm-spec-drift.test.ts` 的 `30_000 - 1 - 150` 界限下可用约 91 个，RM9.68 的 150 个预留不能动。五张 `[语法]` 卡按设计稿的估算合计约 560 个（RM9.83 约 10、RM9.84 约 120、RM9.85 约 150、RM9.86 约 80、RM9.87 约 200），单张看只有 RM9.83 与 RM9.86 放得下，两张合计约 90，恰在边上，后落地的一张要按当时的余量重量。其余三张要先有一张按 RM-D124 删可证明重复的 spec 卡腾出余量；删不出时逐项列码元成本，由所有者决定是否抬上限（不由执行者抬）。RM9.17 已 `done`，它不再是余量的来源。

<a id="rm9-82"></a>

### RM9.82 · `finish` 在 `walls from rooms` 下给厨房配家具：写 `against <room>.<edge> offset`（RM9.23 C1） — `todo` · 1 日 · opus · 依赖无；需 ADR 0025 修订

**现象（[设计稿 §4 C1](design/drawing-presentation-audit.md)）：** 推荐的写法 `walls from rooms` 派生的墙没有 id，ADR 0025 第 5 条只允许 `against wall <id> … offset` 与 `in <room> anchor`，所以 `finish` 给这类平面留下一间空厨房。`against <room>.<edge> offset <mm>`（#1301）在 ADR 0025 之后才落地；设计稿手工核对过：四件厨房家具写成 `against r_living.left offset …` 在 `bare.arch` 上编译零诊断，`describe --select furniture` 报 `relation: "against r_living.left offset 7400"`。

**内容：** ADR 0025 第 5 条修订：墙没有 id 时，服务类家具写 `against <room>.<edge> offset <mm>`；候选顺序、"只填空房间"和"不变差"三条不变。`finish` 的 furnish 阶段按修订实施。

**证明：** 先红后绿的 `finish` 测试：`walls from rooms` 下的空厨房得到家具，`validate --strict` 不变差；finish 的各条定律（`test/finish-furnish-laws.test.ts`、`test/finish-corpus-laws.test.ts`）跑遍语料；语料的 SVG、`describe()`、`lint()` 哈希不动（只有 `finish()` 的结果对"派生墙旁的空厨房"移动，逐个列出）。

**不许：** 改家具表（入户门厅一行是所有者的问题，见本节末尾）；为厨房写 `at (x,y)`；改 `against <room>.<edge>` 的语义；在 ADR 修订合并前合入代码。

**建议放在：** 阶段 1b 核心车道的空档（小卡，与 RM9.62(1) 同属 `finish`）。

<a id="rm9-83"></a>

### RM9.83 · 百叶隔断：`fence louvre`（RM9.34 §4） — `todo` · 1 日 · opus · 依赖 spec 余量 · `[语法]`

**现象（[设计稿 §4](design/sheet-layout.md)）：** HABS 探针把立着的百叶隔断画成 `fence panel`；没有百叶样式。

**内容：** fence 加一个样式词 `louvre`，画成沿线的一排短板条。它仍是 fence：不围合房间、不承载门洞、不进 `describe().walls` 与可达图；`describe().fences[]` 只多 `style: "louvre"`。板条节距照 `POST_PITCH` 的做法按每段长度派生，不给语言加新数字。图例不加 fence 行。字形沿线对称，不带手性。

**证明：** 新语言形式的字节恒等律（没写 `louvre` 的语料 SVG、`describe()`、`lint()` SHA-256 不动）；`drawCost` 与 `bounds()` 覆盖每条板条；`test/glyph-chirality.test.ts` 过；spec 增量实测（设计稿估约 10 个 UTF-16 码元）。

**不许：** 把百叶做成墙；画"已不存在的原有墙"（那是现状记录的问题，见本节末尾的 record as-built）；占用 RM9.68 预留的 150 个码元。

**建议放在：** 设计稿 §5 推荐的第一项（最小，一个词）；阶段 4 的 `[语法]` 卡之间，spec 余量允许时。

<a id="rm9-84"></a>

### RM9.84 · 两层画在一张图上：`sheet levels row`（RM9.34 §1） — `todo` · 2–3 日 · opus · 依赖 spec 余量；与 DS19 的先后要先商定 · `[语法]`

**现象（[设计稿 §1](design/sheet-layout.md)）：** 有 `level` 的平面每层出一页（`two.L0.svg`、`two.L1.svg`，PDF 同），每页各带图签与表；小住宅的测绘图通常两层并排一张。

**spec 成本：** 设计稿估约 120 个码元，超过今天的可用余量（见本节开头）。

**内容：** 平面级设置 `sheet levels row`：各层按升序从左到右、同一比例、固定图上间距；每层保留自己的坐标原点；每层一条图名；全图一个图签、一张房间表（按层分组）、一个图例；`paper` 与自动比例按整排适配。不写时仍是一层一个文件；`--level <n>` 仍只出一层。

**证明：** 字节恒等律；`describe()` 仍是每层一项，不知道排法；`W_SCALE_OVERFLOW` 读整排（图纸适配判定，SR-D10 允许移动）；绘制预算是各层 `drawCost` 之和加每层一条图名；`--level` 的输出逐字节不变。

**不许：** 从包围盒派生任何模型位置（排版只用包围盒排页）；把它做成 DS19 的图纸集；占用 RM9.68 的预留。

**建议放在：** 设计稿 §5 的第二项；阶段 4，与 DS19 商定先后之后。

<a id="rm9-85"></a>

### RM9.85 · 自由引线：`callout "<text>" on <id> [at (x,y)]`（RM9.34 §2） — `todo` · 2 日 · opus · 依赖 backlog E.20（或复用它的修法）、spec 余量 · `[语法]`

**现象（[设计稿 §2](design/sheet-layout.md)）：** 引线今天只给放不下的房间名用（ADR 0035）；`notes` 的编号表不指向图上任何东西；探针写不出"原窗框"指向那扇窗。

**spec 成本：** 设计稿估约 150 个码元，超过今天的可用余量（见本节开头）。

**内容：** 只画图的标注：引线端点从目标的形状取（开洞取宿主墙轴线上的中点，墙取 `at <pos>` 的点，家具取锚点，房间取标签点），永不取包围盒或形心；不写 `at` 时文字走 ADR 0035 的放置器。未知目标是带字节区间的 `E_*`。

**证明：** 字节恒等律；`describe()` 与有效性层 `lint()` 不见它，起草层的 `W_ANNOTATION_OVERLAP` 照常读它（ADR 0032）；`bounds()` 覆盖文字框与整条引线；`drawCost` 是一段文字、一条折线、一个点；（建议加）旋转与镜像的 `place` 下端点仍落在目标的形状上；`at (x,y)` 与引线端点受 `MODEL_RANGE_MM` 约束，越界为带区间的 `E_OUT_OF_RANGE`；新增求值在分配前向步数计量器记账。

**不许：** 占用 RM9.68 预留的 150 个码元；在 E.20 的引线点问题没修（或没复用其修法）前合并；让编译器决定写什么字；读窗型（设计稿明说不做）。

**建议放在：** 设计稿 §5 的第三项，排在 E.20 之后。

<a id="rm9-86"></a>

### RM9.86 · 图纸级折断线：`break (x,y)->(x,y)`（RM9.34 §3，第一步） — `todo` · 1 日 · opus · 依赖 spec 余量 · `[语法]`

**现象（[设计稿 §3](design/sheet-layout.md)）：** 只有楼梯画折断线（`src/elements/stair.ts`、`vertical-glyphs.ts` 的 `breakLineEnds`）；没有图纸级的折断线。

**spec 成本：** 设计稿估约 80 个码元。

**内容：** 只画图的符号：一条直线，中点一个折口，叠画在它跨过的东西上；不隐藏、不截短任何东西（截短长墙是第二步，等真实图纸需要再说）。折口由两个端点构造，所以 `place … mirror` 像镜像门扇一样镜像整个符号。

**证明：** 字节恒等律；`test/glyph-chirality.test.ts` 过（字形本身不带手性）；`bounds()` 覆盖两端与折口；`drawCost` 是一条折线；两个端点受 `MODEL_RANGE_MM` 约束（`E_OUT_OF_RANGE`）；`describe()`、`lint()`、Plan JSON 不见它。

**不许：** 占用 RM9.68 预留的 150 个码元；第一步就截短墙或任何图形；让 `describe()` 知道它。

**建议放在：** 设计稿 §5 的第四项。

<a id="rm9-87"></a>

### RM9.87 · 按卷尺净尺寸写房间：`clear <W>x<D>`（RM9.65 的语法部分） — `todo` · 2–3 日 · opus · 依赖 spec 余量（设计稿估约 200 个码元）、ADR 0027 修订或一份短 ADR · `[语法]`

**现象（[设计稿](design/clear-dimensions.md)）：** 测绘时卷尺量到的是净宽净深，房间却按中线写，作者得自己加减半墙厚（backlog UF.5）。RM9.65 的卡上已有算例：外墙 200、隔墙 100、外墙中线 8000 × 4000，隔墙右移 300 后两间净宽 4150 与 3550、净面积 15.77 与 13.49 m²。

**内容：** 矩形房间可写 `clear <W>x<D>` 代替 `size`，只作输入：由 resolver 换成中线矩形（不改记忆化的解析阶段 `PlanNode`），此后与写 `size` 的房间完全相同（`area_m2` 仍是中线口径，`net_area_m2` 仍是净口径）。每条边的墙厚在几何之前定：相对放置点名的边是隔墙，其余是外墙，可用 `faces <edge> partition|exterior` 改；`walls from rooms` 派生墙之后逐条核对假设，不符是点名该边与修法的错误，不移动任何东西。多边形、圆形房间与手写 `wall` 的平面第一步不接受（带区间的 `E_*`）。总宽与净宽矛盾时用 `keep fixed … at` 交还作者，报残差。

**证明：** 字节恒等律；RM9.65 的两组算例从净尺寸还原中线；矛盾测量给出 `W_KEEP_VIOLATED` 与残差；`describe()` 对 `clear` 与等价 `size` 写法逐字节相同（是否另报 `clear_input` 由实施 PR 决定，只出现在用了它的房间上）；`faces` 与 `dim faces` 无歧义解析，否则换词；推出的中线坐标与长度受 `MODEL_RANGE_MM` 约束（`E_OUT_OF_RANGE`），换算在分配前计步。

**不许：** 占用 RM9.68 预留的 150 个码元；改 `size` 的含义；调和互相矛盾的测量（UF.5 明说不在范围内）；第一步从手写墙读厚度；迭代求解边的类别（ADR 0004）。

**建议放在：** 阶段 4，与 U.9（画出净尺寸）、RM9.30 的现状读法相邻；spec 余量放得下时。

<a id="rm9-88"></a>

### RM9.88 · 洗碗机门开着时与对面的冲突（RM9.66 后续 1；NKBA 1.4） — `todo` · 1.5 日 · opus · 依赖规则卡的门（§0）

**现象（[审计 §2 第三例](design/room-type-checks.md)）：** `W_FURN_CLEARANCE` 只看自由摆放的家具，路线规则读的是关着的占地；目录里洗碗机是 600 × 600，没有门。

**内容：** 新 lint：洗碗机门开着时的扫掠，与对面的家具、门扇扫掠或路线比较。NKBA 1.4 是几何条件（"No door or drawer, including equipment doors, should collide with any adjacent work surface or obstacle"），不引入新数字。门深未知时报"未知"，不猜。

**证明：** §0 规则卡的门：公开一对夹具（合法零报、缺陷必报）进 `test/defect-corpus/`，留出的一对只进私有仓库并只报计数；`arch lint --json` 跑遍 `examples/**` 的报出数写进 PR；出处等级写明（NKBA 指南本身的等级先核）。

**不许：** 顺手加 NKBA 1.7 的通道宽度（是数字，归 RM9.89）；为门深编一个默认值；写成合规。

**建议放在：** 阶段 2 的覆盖率冲刺（RM9.6 的队列里，与 CV09、CV15 同列）。

<a id="rm9-89"></a>

### RM9.89 · 给 NKBA 1.6、1.7 的通道宽度定出处等级（RM9.66 后续 2；只出文档） — `todo` · 0.5 日 · opus · 依赖无

**现象（[审计 §3](design/room-type-checks.md)）：** 厨房工作通道 48–52 in（1.6）与通行通道 36 in（1.7）都是数字，今天没有按 `V`/`S-full` 读过；它们与 `W_PATH_TOO_NARROW`（量的是路线，不是两排柜之间的通道）有重叠。

**内容：** 先核对 NKBA 的编号体系（审计表里厨房规则另引 "guideline 17/20"，与 1.4/1.6/1.7 不是同一套编号）与数字，再读原文，给两条定出处等级；写清与 `W_PATH_TOO_NARROW` 的分工；结论是"可立规则卡"或写进"不检查"清单。

**证明：** 一份引原文页码的短记录（放 `design/` 或补进审计表）。

**不许：** 在出处等级定下前写任何阈值进代码；把 `S-secondary` 写成 `S-full`。

**建议放在：** 阶段 2 的空档，RM9.88 之后。

<a id="rm9-90"></a>

### RM9.90 · intent 文件加 `fixtures` 数量（RM9.66 后续 3） — `done`（2026-12-12, #1452） · 1 日 · opus · 依赖无

**现象（[审计 §2 第一例](design/room-type-checks.md)）：** 单户卫生间画了两个坐便器，lint 不该判（公共卫生间有多厕位的反例）；数量属于 brief，但 intent（`validate --intent`）能断言房间、数量、面积、窗，没有洁具数量。

**内容：** intent schema 加一项只增不改的 `fixtures` 数量断言（粒度建议按房间或房型、按家具类别，由实施 PR 定）；不写时 `validate --intent` 的输出逐字节不变。

**证明：** 先红后绿；schema 的生成物用 `gen:*` 同步；没有 `fixtures` 的 intent 文件结果字节不动；两个坐便器对"要一个"报出、对"要两个"不报。

**不许：** 让 lint 自己判断洁具数量；改已有 intent 字段的含义。

**建议放在：** 阶段 3（"改得动"），与 AF13/AF14 同属 brief 与编辑一侧。

<a id="rm9-91"></a>

### RM9.91 · 门扇扫进洁具净空：只在无障碍 profile 下（RM9.66 后续 4；ADA §603.2.3） — `todo` · 1 日 · opus · 依赖规则卡的门（§0）

**现象（[审计 §3](design/room-type-checks.md)）：** ADA 2010 §603.2.3：门扇不得扫进洁具所需的净地面空间，但单人卫生间在门扇弧线外另有 30 × 48 in 净空时例外。住宅卫生间是单人用，默认应保持安静。

**内容：** 一条只在无障碍 profile 下报的规则，带单人例外；默认 profile 不报。

**证明：** §0 规则卡的门；默认 profile 下语料的 `lint()` 逐字节不动；出处读到 `V` 才用。

**不许：** 在默认 profile 下报；漏掉单人例外；写成合规或升为错误。

**建议放在：** 阶段 2，与 RM9.88 同批或其后。

<a id="rm9-92"></a>

### RM9.92 · 读 NDSS 表 1 的储藏量与床边通行的出处（RM9.66 后续 5；先读再定） — `todo` · 0.5 日 · opus · 依赖无

**现象（[审计 §3](design/room-type-checks.md)）：** 每个床位的内置储藏（NDSS 表 1）还没读；床边通行宽度今天没有 `V`/`S-full` 的出处。

**内容：** 读 NDSS 表 1 与床边通行的候选出处，给出等级；能立规则的另开规则卡（储藏只在 `uk` profile 下），读不到的写进"不检查"清单。

**证明：** 一份引原文的短记录。

**不许：** 用没有出处的阈值；在读完前开规则卡。

**建议放在：** 阶段 2 的空档。

<a id="rm9-93"></a>

### RM9.93 · 尺寸标注（#1399/RM9.81）的余项 — `done`（#1558，train #1563，`c0f01658f`；(1) sheet 阶段放标注先记后做，独立计步，超限时只不写 `paper`/`scale`，其余照写；(2) 数据移到旁表 `openingTagsOf`，类型上的 `_openingTags` 标 deprecated、下个主版本删（删掉会被 compat-check 判为破坏性）；(3) 极小宽度印 `<0.01`；(4) `extrasKey` 含标签框；编译器路径 +51 B；余项见 RM9.124） · 0.5 日 · opus · 依赖无

**出自 #1417 的两轮评审。** (1) `finish` 放置标注时，按分母计的工作量没有记账，补上计量（先记后做）；(2) `_openingTags` 出现在公开类型上，收回为内部字段或写进公开面清单；(3) 极小的宽度印成 `0`，改为拒绝或给出可读的最小值；(4) 缓存键没有包含标注开关，补上并加一条“开关不同、缓存不串”的测试。

**不许：** 改没写标注的平面的字节。

<a id="rm9-94"></a>

### RM9.94 · `repair`/`fix`（RM9.54）的余项 — `todo`（(2)(3)(4) 已做：#1574，`5216c4cb8`；余 (1)：托管 worker 上 `repair` 回放的 CPU，归协调者，与 RM9.118 的 `cpu_ms` 读数一起做；MCP `fix` 与 CLI 的 lint 修复对齐见 RM9.126） · 0.5 日 · opus · 依赖无

**出自 #1419 的评审。** (1) 托管 worker 上 `repair` 回放的 CPU 时间没有实测，测一次并记录；(2) `unresolvedLevel` 现在不走缓存，确认是否需要；(3) 输入错误的基线按代码屏蔽，同代码的新错误会被掩盖，改为按代码与区间；(4) MCP 的 `fix` 与 CLI 的“无事可做时说明原因”对齐。

<a id="rm9-95"></a>

### RM9.95 · 墙越出建筑、门洞比墙长（RM9.42）的余项 — `done`（#1576，`81bff6e03`；评审余项见 RM9.126） · 0.5 日 · opus · 依赖无

**出自 #1424 的评审。** (1) 交接规则只看自己那一段，看不到同一直线上相邻的段；(2) 门洞挂出墙的自由端时没有点名的诊断；(3) 文档里“standing exterior wall”的措辞与代码的判定不完全一致。每项先红后绿；语料上的触发数照 RM9.42 的做法列出。

<a id="rm9-96"></a>

### RM9.96 · `compile --strict`（RM9.43）的余项 — `done`（#1562，train #1563，`c0f01658f`；(1) MCP 先查楼层号再查 strict；(2) 协调者定：`--strict` 失败照写 `--error-svg` 错误卡，只有警告时不写，帮助文字与 CHANGELOG 写明） · 0.5 日 · sonnet · 依赖无

**出自 #1450 的评审。** (1) MCP 的 `compile` 在楼层号无效之前先查 strict，错误顺序与 CLI 不同；(2) `--strict` 失败时也不写 `--error-svg` 的错误卡，决定并写明哪一种是对的。

<a id="rm9-97"></a>

### RM9.97 · 小余项合集 — `done`（#1562，train #1563，`c0f01658f`；(1) 41 行 RM9.41 钉子补 "was …" 注，提示措辞与 spec 示例未做：`validate --json` 带出提示，动 `KEEP_WEAK_BASELINE`，转 RM9.124；(2) 锚定内联对象数组形；(3) main 上已经过 helper，无需改；(4)(5) 做完） · 0.5 日 · sonnet · 依赖无

(1) RM9.41（#1413）：修复提示的措辞、spec 的示例、几处钉子缺“was …”来历；(2) `scripts/compat-check.mjs` 对 `X & {…}[]` 的正则没有锚定；(3) `test/finish.test.ts` 把半进位的印数写成字面量（`"9.5 m²"`、`"11.2 m²"`），不经被测的 helper；(4) `test/net-area-stamp.test.ts:171` 的标题仍写“centreline stamp keeps toFixed”，改成现在的意思；(5) `docs/language-reference.md` 里 `finish` 那句补上 `*` 与 `drawingOnly` 两种情况。

<a id="rm9-98"></a>

### RM9.98 · Codex 路径：没装 CLI 的机器上第一次离线使用（RM9.25 后续） — `todo` · 0.5 日 · opus · 依赖无

**出自 RM9.25（#1418）。** 两种沙箱设置都用了预装的全局 ArchLang 1.72.1，没有走 `npx`，所以“没装 CLI 的机器第一次离线使用”仍未验证。在干净的环境（无全局安装、无 npm 缓存）各跑一次断网与联网，记录失败点与恢复办法，补进 [codex-path.md](design/codex-path.md)。

<a id="rm9-99"></a>

### RM9.99 · 房间重叠总数（RM9.67 阶段 A）的余项 — `done`（#1564，`6b08423a3`；(1) 协调者定取代码方案（不改 ADR 0027）：`roomSchedule()` 收层数，按图上同一份额计量，配对测试另用自己的计步器（与解析器同形，不抬上限，计数测试钉住）；(2) `strictDiagnostics` 合成一处，由核心导出；(3)–(5) 做完，1.74.0 已发布段落的说法在 `[Unreleased]` 加更正；余项见 RM9.124 (6)） · 0.5 日 · opus · 依赖无

**出自 #1458 的第二轮评审。** (1) 公开的 `roomSchedule()` 按单层给计量，图上的表按层数分摊，多层平面里同一层的总数可能不同（250 间的斜叠堆加一层 1 m² 的房间：图上 3000，`roomSchedule` 13.74）；让包装函数接受层数，或在 ADR 0027 写明；(2) strict 升级的映射在 `packages/mcp/src/tools.ts` 与 `src/cli/io.ts` 各写一份，合成一处，并补 MCP `strict:true` 报 `error`、`validate --strict` 下 `--taste` 仍打分的测试；(3) `test/schedule.test.ts:206-207` 恢复 main 的单行断言（`total_m2` 又是 `number`）；(4) CHANGELOG 写成“只改了严重度标签”（strict 原本就退出 2）；(5) `src/lint/rules/outdoor.ts:117-118` 的注释已过时（现在有 `src/analyze/room-union.ts`）。

<a id="rm9-100"></a>

### RM9.100 · 图纸适配没算并排表带的宽度 — `done`（2026-12-12, #1473, train #1480） · 1 日 · opus · 依赖无

**现象（已在 `main`）：** `planTableRows`（`src/sheet-tables.ts`）只预留表带的高度，`chrome-layout` 却把边距加宽，适配判定看不到宽度。复现 1：A4 竖放、1:50，`schedule rooms` + `schedule openings` + `legend` 再加 `schedule outdoor`，宽 219.32 mm，`fits:true`，无警告。复现 2：同样不带 outdoor、带 `notes`，宽 247.5 mm。

**内容：** 让适配判定把并排表带加宽的边距算进去，超出图纸时按现有判定报出。判定属图纸适配，可随绘图变（SR-D10）。

**证明：** 两个复现各一条测试，先红后绿；语料的 `describe()`、`lint()` 哈希不动，SVG 只允许原本放不下的图纸变；每个变动的图逐个解释。

**不许：** 为过测试改黄金文件；动 `describe()` 的事实。

<a id="rm9-101"></a>

### RM9.101 · `describe --level N` 漏出别的楼层的 `routes`、`outdoor`、`fences` — `done`（2026-12-12, #1471, train #1472） · 0.5 日 · opus · 依赖无

**现象：** 这三个键不在 `src/describe.ts` 的 `PER_STOREY_OPTIONAL_KEYS` 里，按层取 `describe` 时带出其他楼层的内容。

**内容：** 把三键加入该表。扩展 `test/cli-levels.test.ts` 与 `test/describe-level.test.ts` 的夹具，使每个键在两层上各有一项。

**证明：** 夹具先红后绿；无这三个键的平面，`describe()` 逐字节不变。

**不许：** 只补键而不扩夹具。

<a id="rm9-102"></a>

### RM9.102 · `schedule outdoor` 的线性测试查的是步数公式，不是代码 — `done`（2026-12-12, #1474, train #1475） · 0.5 日 · opus · 依赖无

**现象：** 线性测试核对的是步数的公式。`groupRoomsByZone` 若退化成分区数 × 面数，测试仍然绿。

**内容：** 改为数实际计步：分区数与室外面数各自加倍，计步随之线性变，不是乘积变。

**证明：** 把 `groupRoomsByZone` 临时改成二次，测试变红；改回后变绿。

**不许：** 放宽现有预算。

<a id="rm9-103"></a>

### RM9.103 · `route` 的余项 — `done`（2026-12-12, 第 (2)(5) 项 #1481，第 (3)(4) 项 #1486 train #1487；第 (1)(6)(7) 项先出设计） · 1.5 日 · opus · 依赖无

**出自 RM9.79（#1465）。** (1) 指北针可能压住落在边距里的路线标签：`northArrowBox` 的 `clearOf` 不看 `marginInk` 节点；(2) 图例样块的测试没有钉翼部的边界；(3) 语言参考写着切换 `show` 不改变图纸所说的内容，但图纸适配判定可以变（SR-D10），补上这句；(4) 有 `show route` 而没有路线的平面，Plan JSON 里悄悄丢掉这一行；(5) 零长度路线被默默接受；(6) 路线标签越界或被压住没有 lint：任何 lint 都要守住"切换 `show` 时 `lint()` 不变"的卡规则，需要先出设计，再动手；(7) 用 `route` 写一张展示平面，关掉 KNOWN_GAPS 里的 `element:route` 条目。

**证明：** (1)–(5) 各一条先红后绿的测试；无 `route` 的语料哈希不动；(6) 先出设计；(7) 展示平面通过 `check:quick`。

**不许：** 让切换 `show` 改变 `lint()`；(6) 未设计就加规则。

<a id="rm9-104"></a>

### RM9.104 · `schedule outdoor` 的小余项 — `todo` · 0.5 日 · opus · 依赖无

**出自 RM9.80（#1464）。** (1) `describe()` 没有图上 SUBTOTAL/TOTAL 的数值：TOTAL 只计有名字的行，`totals.outdoor_area_m2` 计全部，两者口径不同，补一个明示口径的字段；(2) spec 里的那一行提到 `outdoor` 却没有解释，改写时遵守余量；(3) 弧边的室外区等 DS6。

**证明：** (1) 字段与图上数字一致的测试；未选用时语料哈希不动。

**不许：** 改 `totals.outdoor_area_m2` 的口径；占用 RM9.68 的 150 个预留。

<a id="rm9-105"></a>

### RM9.105 · spec 几乎满了：开放的所有者问题 — `done`（RM-D206） · 决策

`spec.llm.md` 渲染后还余 15 个 UTF-16 码元（另有 RM9.68 的 150 个预留）。BW15 的实施约需 325 个（设计稿 §7 以 `main@879997dc9` 为基线量得可用 85、差约 240；见 [terrain-and-retaining.md](design/terrain-and-retaining.md)）。两条路：按 RM9.69 的做法再删减 spec 文字，或提高上限（上限属所有者）。本卡记录这个问题；答复见 [RM-D206](rulings.md)：现在不抬上限，先做 RM9.106 的第二轮删减，BW15 的 spec 行写紧凑，BW15.2 实测仍有缺口时再带数字问所有者。

**证明：** RM-D206 已写入 `rulings.md`；实施卡是 RM9.106。

**不许：** 未经所有者提高上限；占用 RM9.68 的预留。

<a id="rm9-106"></a>

### RM9.106 · 第二轮删 spec 里能证明重复的文字，为 BW15 留余量（RM-D206） — `done`（2026-12-12, #1469, train #1470） · 0.5 日 · sonnet · 依赖 RM9.69（已完成）

按 RM9.69 的做法再删一轮 `spec.llm.md` 里能证明重复的文字，为 BW15.2 腾出余量。实施：#1469。

**证明：** 删前后各量一次渲染后的 UTF-16 码元数并写进 PR；每处删除都指出另一处保留了同一信息；SVG、`describe()`、`lint()` 的 SHA-256 不动。

**不许：** 提高上限；占用 RM9.68 的 150 个预留；删掉唯一的一处说明。

<a id="emb"></a>

#### 分发轨 · 让图出现在别人写文档的地方（RM-D201）

四张卡都不改 `compile()` 的输出，也不加语法。共同的验收：三个月内（到 2027-03-11）至少一个与本项目无关的公开仓库或笔记库用上其中一个入口，并且在 ArchLang 的下一个版本发布后仍在用。达不到就停在已做的卡，不再往下做（`v3.md` §5）。新建公开仓库、向第三方目录提交、发布新的 npm 包或插件，每一次都先停下问所有者。

<a id="emb-4"></a>

### EMB.4 · 分享出去的图带克制署名与"打开编辑" — `done`（#1613；分享页本已有品牌、Source 与 Make your own，未改；新增 `<arch-plan credit>` 与 Share → Image to share；嵌入页不改，嵌入路径只余约 190 B 且留给 RM9.75） · 1 日 · sonnet · 依赖无

**现象：** 别人收到一张分享的户型图时，能直接打开编辑才算多了一个入口。今天的嵌入（`playground/src/styles/embed.css` 的 `.embed-brand`）已有品牌元素；Playground 的分享页和用户另存的 PNG 都还没有。

**内容：** Playground 分享页加一个小的 ArchLang 署名和"打开编辑"（remix）入口；用户明确选择导出社交 PNG 时，保存前先预览署名，可关。`<arch-plan>` 加一个可选的 `credit` 属性，默认不显示。分享前写明分享链接公开了什么（沿用 ADR 0034 的分享链接设计）。

**证明：** 语料的 SVG、`describe()`、`lint()` 哈希不动（只改 playground 前端与 web component）；e2e 覆盖：分享页出现署名与编辑入口、PNG 保存前可预览可关、`credit` 不写时元素输出不变。

**不许：** 在 CLI、库、PDF、DXF 的默认输出里加任何品牌或推广；在 DXF 模型空间放 logo；把公开平面变成默认行为。

**建议放在：** 云 A 文档车道当前卡做完后的第一张。

<a id="emb-1"></a>

### EMB.1 · README 里放 `.arch`，自动生成 SVG：GitHub Action 配方 — `done`（#1620，仓内 Action 配方，未含独立上架；"README 里的图在 GitHub 桌面与手机网页上都显示"已在 Chrome 1280 px 与 657 px 窄视口核对，5 张编译器 SVG 均加载并缩放）

**现象：** 作者在 GitHub 写文档时，想放一张户型图就得在本地跑 `archlang compile` 再提交 SVG。Mermaid 的分发优势正是作者在写文档时顺手就能放一张图。

**内容：** 一个 composite action：用固定版本的 `@chanmeng666/archlang` 把匹配到的 `.arch` 编译成同名 SVG，可选地提交回分支（默认只生成并作为工作流产物上传）。加一页文档配方：源文件、生成的 SVG、指向 playground 的编辑链接，三者放在 README 里怎么写。先核对 GitHub Marketplace 的上架要求，再定 action 放本仓库还是单独的公开仓库；单独仓库要所有者同意新建。

**证明：** 一个测试工作流：改 `.arch` 后 action 生成的 SVG 与本地 CLI 输出逐字节相同；编译出错时把诊断写进工作流日志并以非零退出；README 里的图在 GitHub 桌面与手机网页上都显示。

**不许：** 改核心或 CLI 的输出；默认推送提交；在 action 里读写 `GITHUB_TOKEN` 以外的秘密。

**建议放在：** EMB.4 之后，同一车道。

<a id="emb-2"></a>

### EMB.2 · Markdown 站点插件：`arch` 代码块渲染成图 — `done`（#1625，仓内 Markdown 插件，发包另决）

**现象：** 文档站（`docs-site/.vitepress/config.ts`）已把普通的 `arch` 代码块改写成实时组件，`arch static` 保持静态；这套做法只在本站可用，别的 VitePress、Docusaurus、Astro 站拿不到。

**内容：** 把代码块改写抽成可复用的包：一个 markdown-it 插件（VitePress）、一个 remark 插件（Docusaurus、Astro 等）。构建时把 `arch` 代码块编译成内联 SVG，可选输出 `<arch-plan>` 元素；编译出错时显示诊断，是否让构建失败可配置。本站先改用这个包（dogfood）。

**证明：** 本站改用后构建出的页面与现在相同（快照比对）；两个插件各有单测；包体积有上限测试；构建期间不联网。

**不许：** 进入核心的依赖；在构建时联网取编译器。发布新包先问所有者。

**建议放在：** EMB.1 之后。

<a id="emb-3"></a>

### EMB.3 · Obsidian 社区插件 — `todo` · 2 日 · opus · 依赖 EMB.2（复用渲染）及 EMB.4 或 EMB.1 的外部采用

**现象：** 不少人用 Obsidian 记装修和自建笔记，它的社区插件目录免费，面向的多半不是开发者。

**内容：** `arch` 代码块在阅读视图与实时预览里渲染成户型图，显示诊断；打包核心，离线可用，不发网络请求；可关的"在 playground 打开"链接。按 Obsidian 的提交要求准备单独仓库、README、`manifest.json` 与 release 资产（`main.js`、可选 `styles.css`）；提交走 Obsidian 的社区目录网页（community.obsidian.md），要所有者的 Obsidian 账号关联 GitHub，提交后有自动审核。开工前重读现行要求（docs.obsidian.md 的 submission requirements 与 developer policies）。新建仓库和提交前问所有者。

**证明：** Obsidian 桌面版手动走查（截图存私有证据库）；插件体积；网络面板里没有请求。

**不许：** 遥测；改写用户的笔记。

**建议放在：** EMB.2 之后，并且要等 EMB.4 或 EMB.1 先有外部采用。它面向的多半不是开发者，而 growth 2026-12-13 定位裁定 1 把做代理和工具的开发者定为主要受众；L2 有一个入口被采用就够了。

#### 对话中的图纸

按 [v3 §3](v3.md#chat-replies) 取卡。[交互约定与四个样例](design/chat-replies.md)定义选择、来源和受限宿主的行为。以下各卡沿用 §0，测试用本仓库的合成输入，不依赖外部服务或私有归档。不新增语法，不提高现有上限。工作量仅计实现与核对。取证时的源码、回放和对照数据在 archlang-lab 的索引中搜 `chat-embed`。

<a id="emb-5"></a>

### EMB.5 · 把回复与原稿配对，复制当前方案 — `done`（#1621）

**内容**　在 `packages/mcp-worker/src/viewer/` 按本次调用关联完整输入和结果。源码带 `source_hash` 时按原始 UTF-8 校验。新输入、错误和重连清空旧操作的引用。能确认来源才给“复制为代码”，JSON 输入标明格式，拒绝剪贴板权限时选中原文。

**证明**　两次返回倒序、同源不同楼层、缺输入、错哈希、拒绝权限、错误后重试分别覆盖。复制保留注释与 `keep`，规范换行后相等，剪贴板原文按同一选项重编译得到同一 SVG。不从图逆推源码，不把哈希当访问凭据。

<a id="emb-6"></a>

### EMB.6 · 下载当前图纸与可编辑原件 — `done`（#1634）

**内容**　查看器给 SVG 和有来源的原件分别命名。检测宿主的文件能力，普通网页走本地保存，受限时说明可行的另存方式。保留未解决警告与草稿状态。

**证明**　A/B 快切、下载中切图、两张图并列、无权限和严格失败。对照点击时的版本、名称与文件字节，失败不能留下可误取的旧图。只发起请求时不声称已保存。不调用外部转图服务，不把带源码的 URL 当默认附件。

<a id="emb-7"></a>

### EMB.7 · 全屏、缩放与返回对话 — `done`（#1639；真实客户端交接另验 EMB.8）

**内容**　查看器声明支持的模式，核对宿主实际返回的模式。普通网页按能力进入全屏，受限时保留框内缩放、平移和 Fit。恢复焦点、当前方案和手动视角。

**证明**　覆盖拒绝、Esc、键盘、窄栏、旋转和返回。自动模式适配可用尺寸，手动模式不跳回原点，滚动消息不抢焦点。无能力时不显示空操作，不把框内放大称为全屏。

<a id="emb-8"></a>

### EMB.8 · 用真实客户端核对一次完整交接 — `todo` · 0.5 日 · sonnet · 依赖 EMB.6、EMB.7 和可访问的匹配构建

**内容**　本地核对至少一个支持 MCP Apps 的真实宿主及一个纯文字回退。记录宿主、构建、工具、输入类型、权限、原始结果类型，走完生成、重开、改一次、复制、导出和返回。区分工具返回、看见图、操作成功。

**证明**　保存脱敏观察与失败项。若只有文本，核对摘要、源码与可用附件。若只能模拟，保留缺口并继续不依赖实机的卡。模拟握手、工具列表和静态截图不能替代实机记录。不得为验证自行发布、付费、联系用户或提交目录。

<a id="emb-9"></a>

### EMB.9 · 流式 Markdown 回复的可运行接入示例 — `done`（#1628） · 1.5 日 · opus · 依赖 EMB.2 的块约定

**内容**　提供锁版本的 Streamdown 示例和最小接线说明。沿用 `arch` 与 `arch static`，由组件接管操作栏。复用现有隔离和编译路径，按需导入只转出所需函数的浏览器模块。说明原生后端隔离配置，普通回复不拉编译器。框架留在示例内。

**证明**　从空项目照说明运行。半块零编译，闭合一次，续写正文不重编。静态块与未注册时可读，解析失败清旧图并显示诊断，双图不串色或串操作。核对 320、390、740 px 宽度和复制、下载、全屏的受限路径。分别记录无图与首图的实际模块请求及压缩量，不把示例读数当产品预算。不 fork 宿主，不发布新包。

<a id="emb-10"></a>

### EMB.10 · 沿用选定的方案开始下一轮 — `todo` · 1.5 日 · opus · 依赖 EMB.5、EMB.9

**内容**　在受控示例实现“沿用这版”，再接查看器可用的上下文接口。按会话、调用、版次、输入与出图选项保留可取回的来源、已确认要求与未知项。预览、缩放和重开不改选择。宿主不接受上下文时提供可复制的改图请求与原件。

**证明**　按设计稿先看 B 再选 A，B 迟到，改靠门书桌。核对所选图、复制、保存、下一轮父版本一致。重复测试取消、重连、无权取源和跨会话丢失。来源不明时请求确认。不默认选最后一张，不静默发送消息或持久化私人图纸。

<a id="emb-11"></a>

### EMB.11 · 对照原约定解释改图后果 — `todo` · 1–1.5 日 · opus · 依赖 EMB.10，托管比较另依赖 AF25 的 impact

**内容**　示例用 `describe`、严格检查和 `impact` 对比所选源及候选。区分出图、当前检查与原约定。首屏说清目标变化、连带影响及仍待核实的条件。托管端按能力调用，缺比较证据就标为未核实。用[接口对照](design/chat-replies.md#what-a-successful-call-proves)排除仅凭 lint 通过就接受的情况。

**证明**　四例覆盖 3,850、3,600、3,450 mm 与删除下限。末两例 SVG 相同，须分别报告差 150 mm、原约定缺失。另测下限变弱、改目标房间、主动撤销、沿长墙转向的有效方案、缺窗台信息。不能把短边净跨当任意方向的净宽，不从门窗符号推断实际可用性。新 MCP 工具只归 AF25。

<a id="emb-12"></a>

### EMB.12 · 核对第三方接入与接手改图的代价 — `todo` · 1 日 · sonnet · 依赖 EMB.9、EMB.11 的本地示例

**内容**　提供可复用的对照任务与空白记录表。相同验收条件下比较静态图加原件、已有网页组件、流式组件和常用 CAD 模板。区分初次配置与复用、提需求者与接收者。先做[新客户端接手的合成走查](design/chat-replies.md#what-a-successful-call-proves)，真实观察独立记录。

**证明**　报告主动用时、重复解释、无谓提问、错误接受、误拒可行方案、接收人重建工作与宿主维护量。外部采用按 RM-D201 原判据单列，未观察就留空。若简单接入同样可靠且省事，保留示例并停止扩大包的数量。不默认招募、加遥测、声称节省时间或把内部使用计入留用。 [AF41](#af41) 复用此表核对下游接手。

<a id="emb-13"></a>

### EMB.13 · 受限宿主中的 PNG 交付 — `parked` · 1 日 · opus · 依赖 EMB.6、EMB.8

**触发**　有接收端实际无法使用 SVG 且能保存 PNG 的记录。核对已有导出路径与限制后开工。

**内容与证明**　浏览器按既有像素与尺寸边界栅格化，检查字体、标注、透明背景、超限、失败回退和版本一致。核对导出前后无额外网络请求。无可用预算时保留 SVG。不得加 Worker 原生依赖、默认署名、后台上传或放宽上限。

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
| IFC 下游包（archlang-3d M5） | 三个外部用户在格式之前先要它，或 Show HN 评论要它；先过 M5 spike 判据；RM7.2 先于它 |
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

### RM9.108 · `schedule outdoor` 线性守卫（RM9.102）的盲区 — `done`（#1557，train #1561，`7469d5841`；计数补 Map/Set 迭代、`for…of`、`findLast` 等与 `slice`/`concat`/`join`/`toSorted`、`Object.keys` 等，含空区域的公式与实测同测；`for…in`、手写下标循环、字符串扫描写明为盲区） · 0.5 日 · opus · 依赖无

#1474 的守卫数 `Array.prototype` 的扫描和排序比较，看不见 `Map`/`for…of` 迭代，也看不见 `findLast`、`findLastIndex`、`lastIndexOf`、`reduceRight`。把这些纳入计数，并把 `outdoorScheduleSteps` 的公式和实测工作量绑在一起（同一测试里两者成比例）。

**证明：** 用这几种写法各做一次平方级改写，守卫都变红；当前代码绿。

<a id="rm9-109"></a>

### RM9.109 · 图纸适配（RM9.100）的余项 — `todo`（(1) 已做：#1579，`2d0f6a2e3`；(2) 关闭：没找到那两个分支相同的 `if`，前提不成立；余 (3)：补记 RM9.80 的路径字节数） · 0.5 日 · opus · 依赖无

(1) 房间名一栏的宽度上界在外门属于另一房间时仍略多报（实测 175.94 mm 对 175.41 mm），只会多报适配不足，不会漏报；收紧或写明。(2) `src/ir/checks.ts` 里有两个分支完全相同的 `if`，删掉死代码。(3) RM9.80（#1466）的 PR 没写路径字节数，补记到该卡。

**证明：** 5,040 例扫描与外墙扫描都不出现假阳性或假阴性；语料的 `describe()`/`lint()` 逐字节不变（适配判定按 SR-D10 可动，须列出）。

<a id="rm9-110"></a>

### RM9.110 · BW15.1 与 BW15.4 的余项 — `todo` · 0.5 日 · sonnet · 依赖 BW15.5

(1) `test/.durations.json` 补上 BW15.1、BW15.4 新测试文件的行（等它们在 CI 跑过一次后用生成器写）。(2) 缺侧向或写错词的 `retaining` 补一条断言：诊断不带提示（hints-free）。(3) `test/retaining.test.ts` 第 57 行的标题还写 "in source order"，改成实际断言的内容。(4) CHANGELOG、语言参考和 `E_RETAINING_SIDE` 的原因文字里"什么都不画"的说法，在 BW15.5 画土壤带时一并改。(5) `retaining` 子句只能写在 `status` 之后、点之前；评估是否放宽顺序（放宽是语法改动，先量 spec）。

**证明：** 每一项一条测试或一处可指的文字改动。

<a id="rm9-111"></a>

### RM9.111 · `terrain`（BW15.2）的余项 — `done`（(2)(3)：#1556，`752cb14c9`；超上限后至多建 2×(MAX_DIAGNOSTICS+1) 个报告对象，计步照旧；`datum`、`ground`、`sheet`、`status` 进 `UNRESERVED_KEYWORDS`，导入器不再改名；(4)(5)：#1567，`c96c984b1`） · 0.5 日 · opus · 依赖无

(1) 〔已随 BW15.3 改，#1488〕`src/terrain.ts` 头注释说全部互相重叠的三角形"约 3,000 个"才到 `E_STEP_LIMIT`；改为每对都报以后，每对另记 `DIAGNOSTIC_STEPS`（64），实测约 400 个就到。改注释，写成"重叠对数 × 65"。(2) 报告数过了 `MAX_DIAGNOSTICS` 以后不再生成报告对象（现在最多约 77k 个对象生成、排序后才截到 500）；是否同时停止计步要先想清楚：停止计步会让判定依赖上限。(3) 缺 `=` 的 `id` 修复：`datum`、`ground`、`sheet`、`status` 也是可作名字的上下文词，却不在 `UNRESERVED_KEYWORDS` 里，仍没有修复；`slab`、`look`、`show` 的新修复没有测试，也没有 CHANGELOG 行。(4) 地形检查后恢复步数计量的当前位置（`src/ir.ts`）没有测试。(5) 两个 `tri` 写在同一行时，重叠消息只说"第 N 行"，指不出是哪一个；改为同时给列，或给三角形的序号。

**证明：** 每项一条测试；没有 `terrain` 的语料逐字节不变。

<a id="rm9-112"></a>

### RM9.112 · 墙的地面事实（BW15.3）的余项 — `done`（#1559，`f06f508d9`；(1)–(3) 做完；(4) 实测见 RM9.123：密集重叠的 200 墙×50 点编译 150.9 s，97% 在墙体接合分类，超线性且不计步） · 0.5 日 · opus · 依赖无

(1) `W_TERRAIN_MISSES_PLAN` 只在解析阶段之后的错误面前让路：一个解析错误丢掉了测区内唯一的墙（`(100,100) (200 100)`），仍会报这条警告；改为看全部诊断（解析错误在内），并补一个 `E_PARSE` 的测试，同时把语言参考与目录原因里的说法改回"已有错误就不报"。(2) 闭合墙重复写首点两次以上时，`ground_at` 仍多出一个点（`{ … (1000,1000) (1000,1000) close }`）。(3) 设计稿 §6 的"忘了乘 1000"一例写错：小数坐标会被 BW15.2 以 `E_TERRAIN_POINT` 拒收，到不了这条警告；改设计稿，换成"整数但按米写"的例子。(4) 200 道墙 × 50 个极小坐标点的平面，不带 `terrain` 也要编译约 3.2 s，不是地形的开销；先量是哪一段，再定是否要计步。

**证明：** 每项一条测试或可指的文字改动；没有 `terrain` 的语料逐字节不变。

<a id="rm9-113"></a>

### RM9.113 · 土壤带（BW15.5）的余项 — `done`（第 (1)(2)(3)(5) 项：#1497，train #1498，`45c6fea8e`；评审后工作量余项 #1499，train #1501，`2549c8f77`；第 (7) 项随记录 PR 改设计稿；第 (4)(6) 项：#1524，`39d859868`） · 1 日 · opus · 依赖无 · 先于下次发布

(1) **先做。** 弧边在内角处与相邻边相接、两条 1.5 倍墙厚的外偏移线不相交时（`src/elements/wall-soil-band.ts` 的 `null` 分支），两侧的带整条都不画。例：`retaining right { (0,0) (4000,0) arc (2761,391) radius 3000 cw }` 一条都不画；t=300、R=3 m 时阈值约 45.6°，46° 又画出 3.6 m。改为用内偏移线的交点把带收成尖角（直边相接时已经这样做），至少只去掉相邻边够得着的那一段；把 `test/retaining-band.test.ts` 里锁住这一缺陷的期望改掉，语言参考与 CHANGELOG 的"已知限制"一句删去。(2) 弧带外边被裁光、内边还在时什么都不画，直带同样情形画一个三角形，两者应一致。(3) 第 3 条律的语料扫描只查"画了不止 0 条带"，不比对每条标了的边是否都画了带；加上这一比对。(4) 同一墙原路折返（`(0,0) (4000,0) (1000,0)`）时方切，带落到另一边的无土一侧 450 mm；退化输入，至少写明。(5) 拆除状态的墙也画带，样式不随状态变；画不画、怎么画是所有者的问题，先问。(6) `spec.llm.md` 说默认弧"bulging left of travel"，语言参考说圆心在左侧；实测默认弧向右鼓。按语言参考核对后改 spec（先量长度，不抬上限）。(7) 设计稿 §3.4 说每条墙边一个图元，代码画两个（轮廓加填充），`drawCost` 两个都计；改设计稿的措辞。

**已做：** (1)(2) 弧边内角改为沿边逐条法线切（`byRays`），两侧都画，收到内偏移线交点；(3) 第 3 条律扫描改为比对每条标了的、立着的墙边都有带；(5) 按 RM-D210，拆除状态的墙不画带（`describe()` 照报侧向）。#1499：每次距离测试计一步计入求值步数表，每道墙只算一次（`WeakMap` 记忆），`E_STEP_LIMIT` 的文字点名弧角处的 `retaining` 土壤带；构造的 1000 墙平面从 175 s 降到约 1.4 s（报 `E_STEP_LIMIT`）；嵌入路径预算 321,000→329,000 另由 #1500 重定（RM-D57、RM-D212）。余项见 RM9.115、RM9.116。第 (7) 项：设计稿 §3.4 改为每条墙边两个节点（轮廓加填充）。#1524：(6) 实测默认弧向行进方向右侧鼓、圆心在左（y 轴向下），改 `scripts/gen-llm-spec.ts` 后重新生成 `spec.llm.md`（长度不变，29,543 / 29,849）与 `llms-full.txt`，语言参考的默认弧一行同改，CHANGELOG 记 Fixed；(4) 原路折返写进语言参考 Retaining 一节与 CHANGELOG 的已知限制，并给"无论转角多尖"一句加上"恰好 180° 折返除外"。评审余项（近共线折返不画带）进 RM9.116 (5)。

**证明：** 第 (1) 项用评审的探针（密集采样，任何一边的无土一侧零越界）加上阈值两侧的例子；其余每项一条测试或可指的文字改动；没有 `retaining` 的语料逐字节不变。

<a id="rm9-114"></a>

### RM9.114 · gerontec 在 #1382、#1383 验收时的三点 — `done`（(1) #1495，train #1496，RM-D215 读法 B；设计稿 #1536，`design/small-scale-legibility.md`，RM-D222…D224；(2) PDF 画出地面与图例的填充图案，#1539，train #1542，`d27687d42`；(3) 路线标签自动避开墙与名字，#1549，train #1550，`a8e7fbe4a`；编译器路径 +578 B；余项见 RM9.122） · 1 日 · opus · 依赖无

验收通过、两个 issue 已关（2026-12-12）。(1) **图例用词（像是缺陷，先用 CLI 复现）：** 车道的图例行用材料词 `tarmac`，进度表的 KIND 栏用类别词 `driveway`；语言参考说类别词也替换图例里的词，所以只翻译 `driveway` 的平面图例里仍是 "tarmac"。(2) 1:500 时铺装、墙体填充和沥青三种图例色块看起来一样；小比例下要能区分。(3) 管线的标签在 1:500 时可长过线段、压到墙和房间名上；标签居中在线段上时首字落在墙下。可选做法：标签避开墙，或让作者选线段（如 `label "…" at 2`）。另：作者把完整的场地停车平面公开在 gerontec/archlang-section 的 `example/site_parking`，愿意给我们作测试或示例；用前先查该仓库的许可。

**证明：** (1) 〔已做，RM-D215〕图例以材料命名、不随类别词变；改的是语言参考，加四条测试钉住既有行为，gerontec 的平面进 `test/site-fixtures/parking-1383.arch`；(2)(3) 先出设计再动手。

<a id="rm9-115"></a>

### RM9.115 · 普通弧墙土壤带的填充弦垂（RM9.113 评审余项） — `done`（#1538，train #1540，`5b4d2ae9a`；弦数取 `max(弧步数, ⌈|扫角|·√(r/8h)⌉)`，上限 4096，每条多出的弦先计 16 步；N3 拆除状态的墙不再计；N1、N2 写明并钉住；编译器路径 +78 B） · 0.5 日 · opus · 依赖无

`main` 上普通弧带的土壤填充环用共享的 `arcTessellate`（7.5° 一段），半径大时弦垂会陷进墙里，只在填充环里，真弧轮廓是对的：R 100 m、60°、t 200、`left` 陷入墙 114.3 mm；R 50 m、t 100 陷入 57.2 mm。早于 RM9.113。局部修法（该调用处取 `max(弧步数, 弦垂步数)`，试过的普通弧都逐字节不变）把两例降为 0，但嵌入路径量到 +41 B，当时撞 321,000，故拿掉（预算现为 329,000，见 #1500）。需要曲面细分层面的改动（会动别的图元），或者算好字节。另有 #1497 评审的 N1—N3：N1 自交的墙把带画在错的一侧；N2 既有的斜接规则对短邻边把转角线当作无限长；N3 拆除状态的墙仍计入 `measures`/`drawCost`。

**证明：** 上面两例用 4 mm 采样的轮廓与填充环测试，零越界；没有 `retaining` 的语料与普通弧带逐字节不变；列出路径字节。

<a id="rm9-116"></a>

### RM9.116 · 土壤带（RM9.113）的第二轮余项 — `done`（(1)(2)(5) 写明并钉住：#1543，train #1545，`fd9744c9d`；(4) 按 RM-D165 重定编译器路径 336,000→344,000，字节逐卡归因：#1544，train #1546，`63ac17950`；(3) `E_STEP_LIMIT` 点名实例与组件、指向 `place` 行：#1547，train #1548，`36652e1df`；余项见 RM9.122） · 1 日 · opus · 依赖无

出自 #1497 第 2 轮与 #1499 的评审：(1) 墙自己的两条边相碰时只画第一段连续的带，有一例画出 0.006 m² 的碎片、却没画 43 m 的一段（`main` 一条也不画）：改选规则或写明。(2) 两道墙身重叠时，新带会越过另一条边的无土一侧（1,500 道随机墙里 5 道；退化输入）：至少写明。(3) 组件内部的 `E_STEP_LIMIT` 不点名被放置的实例，与 `src/ir/checks.ts:354` 的房间重叠同一个毛病。(4) 编译器路径预算余量只剩约 962 B（335,038 / 336,000）：下一张动编译器路径的卡要先按 RM-D165 单开一个 PR 重定。(5) 出自 #1524 评审：近共线的折返（`retaining right { (0,0) (4000,0) (1000,10) }`）一条带也不画，恰好共线时两条都画（落在错的一侧）；行为在 10 mm 内跳变，至少写明。

**证明：** 每项一条测试或可指的文字改动；没有 `retaining` 的语料逐字节不变。

#### 量得出首次编辑与采用（2026-12-13 插入）

archcanvas-growth 的 `strategy/viability.md` 给 ArchLang 定了五条判据（L1–L5，2027-03-11 复核）。L4 首次成功编辑、L5 二次编辑要在 2027-01-28 前量到基线，否则读作"测量缺口"。今天没有一样东西能量它们：playground 的事件（RM-D86）不记"打开示例"，没有分母；PS-F1 的真人观察等授权。分发计划的 R8 要求"每个投放各带 `ref`，在能计数的落点计数"，而文档站是没有 `main` 脚本的静态 Worker（`docs-site/public/_redirects` 头注）。下面三张卡补这三处。前两张新增数据收集，所有者已批准（RM-D216、RM-D217）；隐私页在同一个 PR 里改。

<a id="rm9-117"></a>

### RM9.117 · Playground 计数"打开示例"与"首次编辑编译通过"（L4 的分母） — `done`（RM-D216；#1526，train #1528，`5ad53c558`；编译器路径 +41 B，RM-D218；余项见 RM9.120；合并后第一个整周 2026-12-14…12-20 的计数待写进 growth 的 L4 基线） · 0.5 日 · sonnet · 依赖无

**内容：** 在 RM-D86 的封闭列表里加两个事件名：`example_open`（从示例或分享链接打开编辑器，带示例的 slug，分享链接只记 `share` 一个词）与 `edit_ok`（同一次页面加载里，用户第一次改动源码后的第一次编译通过，每次加载最多一次；带一个来源词 `example`、`share` 或 `blank`）。来源为 `share` 的 `edit_ok` 是"别人分享的文件又被改了一次"，作 L5 的不带 id 的代理。沿用现有规则：不带 id、源码、标签、cookie；`globalPrivacyControl`、`doNotTrack`、`webdriver` 时不发；只在 `main.ts` 懒加载的路径上，`embed.html` 不加载。两个计数之比就是 L4 要的首次编辑完成率（按页面加载计，不是按人）。

**证明：** 单测：一次合成的会话恰好发出一个 `example_open` 和一个 `edit_ok`；未改动直接编译不发 `edit_ok`；负载里没有源码、标签和分享 token；退出时什么也不发。`playground/test/telemetry.test.ts` 的导入图检查仍绿。语料 SVG、`describe()`、`lint()` 哈希不动。隐私页同 PR 改。合并后第一个整周的计数由协调者写进 archcanvas-growth 的 `data/metrics-log-notes.md`，作为 L4 基线（带日期）。

**不许：** 记任何能把两次加载连成同一个人的东西；为 L5 加 id 或本地存储的标识。L5（二次编辑）只用不带 id 的代理：上面来源为 `share` 的 `edit_ok`，加上 issue 与仓库作者的回访（分发手册的口径），在报告里写明是代理。

<a id="rm9-118"></a>

### RM9.118 · 文档站带 `ref` 的落点计数（R8） — `done`（RM-D217；按 RM-D220 取方案 B：playground Worker 的 `GET /api/r/<ref>`；#1529，train #1532，`e19bff661`；部署前 `cpu_ms` 读数在 #1529，部署后读数已补（#1529）；余项见 RM9.121） · 1 日 · opus · 依赖无

**内容：** 给 archlang.uk 加一个 Worker 入口（或复用 playground Worker 的路由，先比较两者），只在 URL 带白名单里的 `ref` 值时按日累计一次，然后照常返回静态资源；不在白名单的 `ref` 丢弃。不写 cookie，不存 IP；疑似机器人单独计。白名单写在仓库里，加一个值走一个 PR。

**证明：** 每个静态路径的响应与现在逐字节相同（抽样全部路由）；未知 `ref` 不计；有隐私页的改动；部署前后 `cpu_ms` 的读数写进 PR。

**不许：** 改 DNS、Workers 计划或 `cpu_ms` 上限（归所有者）；把计数结果写进公开页面。

**建议放在：** 下一次集中投放（R4，不早于 2027-01-05）之前就位。

**2026-12-13 比较（未写代码）：** `assets.run_worker_first` 只按路径匹配，脚本不能只为 `?ref=` 运行。(A1/A2) 脚本挡在每页或所有页面前：实测经脚本转回 `ASSETS` 的响应没有 `CF-Cache-Status` 头（文档 404 今天是 `HIT`），过不了"逐字节相同"；且要改铁律。(A3，推荐) 文档 Worker 只对 `/r/*` 运行脚本：投放链接用 `archlang.uk/r/<ref>`，白名单 `{ref, to}` 指定落点，计一次后 302；未知 `ref` 不计、302 到 `/`；没有 `to` 参数，不会开放重定向；现有路径都不经过脚本，逐字节不变；新数据集 `archlang_landing`（ref、`human`/`bot`、UTC 日），机器人按 UA 与请求头分（Free 区没有 Bot Management），IP 只作限流键。不改 DNS、计划或 `cpu_ms`（账号已是 Workers Paid，量为每日几十到几百）；部署前读数为零次调用。但要改 `iron-laws.md` 所有者亲口的"文档 Worker 没有 `main` 脚本"（`packages/mcp-worker/test/worker.test.ts` 钉住）为"只对 `/r/*`"，并加 ADR。(B) 复用 playground Worker 的 `/api/*`：`playground.archlang.uk/api/r/<ref>` 计数后跳到文档站，不动任何铁律，但链接难看、多一跳。受托裁定 RM-D220 取 B（受托不能改铁律）；所有者亲口批准改铁律时可改为 A3。

<a id="rm9-119"></a>

### RM9.119 · 社区兼容哨兵加入 `@webwriter/floor-plan` — `parked`（2026-12-13 按本卡停下条件停：1.0.1 把 ArchLang 1.70.0 打进自己的 `dist/`，打包的核心换不进去；触发：对方发布把核心作外部依赖的版本，或所有者批准下面的替代做法） · 0.5 日 · opus · 依赖无

**现象：** L2 要求外部宿主"在下一个版本发布后仍在用"。目前夜间哨兵只装 `archlang-mep`（`test/community-canary/package.json`）。WebWriter 发布了一个以 ArchLang 为构建依赖的户型图组件（growth 的公开足迹研究，`@webwriter/floor-plan` 1.0.1），它是主要受众（做工具的开发者）的现成样本。

**内容：** 先读它的许可与构建脚本，确认在 CI 里装它不跑安装脚本（`--ignore-scripts`）、不需要秘密；再把它加进哨兵，用打包出的核心替换它锁定的版本，跑它自己导出的入口。

**证明：** 哨兵在当前 `main` 上绿；故意改坏一个公开导出时变红。

**不许：** 在哨兵里执行第三方的安装脚本；替对方修代码（RM-D186 的接管规则只适用于 `archlang-mep`）。

**2026-12-13 读到的（未提交任何代码）：** MIT；没有 `preinstall`/`install`/`postinstall`/`prepare`，`--ignore-scripts` 安全、不需要秘密。`@chanmeng666/archlang` 1.70.0 只是 `devDependencies`，运行时依赖只有 `@webwriter/widget`；`dist/webwriter-floor-plan.js` 头注 "includes ArchLang 1.70.0"，编译器在 `dist/chunks/` 里，`dist/` 不按名导入核心，所以哨兵装它测到的是 1.70.0，不是我们的代码。入口是自定义元素（`customElements.define`、CSS 与 `.ts` 导入），在 Node 里要 DOM 与打包。它随包发的 `src/` 按名导入 `compile`、`lint`；替代做法是在哨兵里用 esbuild 把它的纯模块对打包出的核心重打，要动对方的构建，未做，归所有者定。

<a id="rm9-120"></a>

### RM9.120 · 首次编辑事件（RM9.117）的评审余项 — `done`（#1531，train #1533，`a8233c81d`；七项都做，新生成器 `gen:plan-names`；注释切换 `Mod-/` 不发用户事件，仍不算编辑） · 0.5 日 · opus · 依赖 RM9.117

出自 #1526 两轮评审，都只影响计数的准确，不泄露任何内容。(1) **先做：** 打开分享的方案 S、换成示例 Y、敲一个字、连按两次撤销，编辑器回到 S 且编译通过，就发出 `edit_ok`（来源记为 `example`），虚增 L4 的分子；撤销或重做越过最后一次外部替换时，应按替换处理（`playground/src/first-edits.ts` 把撤销与重做既不当编辑也不当替换）。(2) 编辑后编译已通过、来源查询还没回来时发生外部替换，这次首次编辑不计（只会少计）。(3) Worker 只按样式检查示例名（`playground/worker/event-core.ts`），改为从示例与样例生成的封闭名单（RM-D86 要的是封闭列表）。(4) 每次按键都复制整篇源码，发出 `edit_ok` 之后、GPC/DNT 时也照做。(5) 来源查询一直不返回时，这次加载的 `example_open` 永远发不出去。(6) 隐私页"每个计数都记到达时间"一句把 Web Analytics 的页面浏览也包进去了。(7) CodeMirror 的 `indent` 用户事件不算编辑。

**证明：** (1)(2) 用真实的 CodeMirror 历史与 `firstEdits` 各一条测试；(3) 名单由生成器产出并进 `check:drift`，未列名的名字被拒；其余各一条测试或可指的文字改动；编译器路径不增长。

<a id="rm9-121"></a>

### RM9.121 · 旋钮读数（RM9.49）与落点计数（RM9.118）的评审余项 — `done`（#1535，train #1537，`dc4249c10`；十项都做，(1) 改注释，(6) "Unchanged" 至多 8 行；编译器路径 −3 B） · 0.5 日 · sonnet · 依赖 RM9.118

出自 #1525、#1529 的两轮评审，都不影响已合并的行为是否正确，只是测试咬不住或文字不实。**旋钮（#1525）：** (1) `knob-extras` 块在没有旋钮的方案上也会加载（`knobs-panel.ts` 的 `build()` 无条件调 `loadExtras()`），而 `knob-extras.ts` 头注、模块地图与 PR 说明都说"没有旋钮不加载"：改注释（零字节），或在编译器路径余量允许时加判断。(2) 一个值编译失败后，下一次拖动显示"Areas not compared"，其实可以比（`ref = whole`）。(3) S2 超集测试的第二个方向从不执行：加 `PART` 墙厚旋钮的方案（只改净面积）。(4) S3 竞态（块未到时两次 `build()`）没有测试；jsdom 已在用。(5) 手机字号只靠读 CSS：面板在手机上默认收起，布局测试看不到。(6) "Unchanged" 一行不限长度。**落点（#1529）：** (7) 失败写入的断言在没有排程时也通过（加 `expect(later).toHaveLength(1)`）；(8) 测试表的行数没钉；(9) 带 `ctx` 时 HEAD、GPC/DNT、未知 ref 不排程没有测试；(10) `makeShareWorker` 的第三个参数不经 `landingTable` 校验。

**证明：** 每项一条会因回退而变红的测试，或可指的文字改动；编译器路径不增长。

<a id="rm9-122"></a>

### RM9.122 · 小比例可读性（RM9.114）与 RM9.116 的评审余项 — `done`（(1)–(3)：#1560，train #1561，`7469d5841`；PDF 房间 `floor` 画图案；组件框原件与子孙副本记帧；移动的标签避开别的路线的箭头翼，计入 `MAX_ROUTE_LABEL_WORK`；(4) RM-D225 关闭；编译器路径 +166 B） · 0.5 日 · opus · 依赖无

出自 #1539、#1547、#1549 的评审，都不影响已合并的行为是否正确。(1) PDF 已画地面与图例的填充图案，房间的 `floor` 图案仍画成纯色。(2) `E_STEP_LIMIT` 点名实例只记平面坐标的副本，嵌套组件的子孙副本不归因（`elementSite`）。(3) 移动后的路线标签离别的路线的线留 ¼ 字高，但箭头翼伸出 ½ 字高，最多压翼 ¼ 字高。(4) 标签找不到空位时不报 `W_ANNOTATION_OVERLAP`：`show route` 钉为纯画图开关，`lint()` 显示与隐藏都相同（`test/route-byte-identity.test.ts`）；要报须先放宽这条钉住的断言。〔RM-D225：不报，断言不放宽；本项关闭。〕

**证明：** (1)–(3) 每项一条会因回退而变红的测试，或写明并钉住。

<a id="rm9-123"></a>

### RM9.123 · 绘图阶段不计步的超线性工作 — `done`（第一张 #1569，`0afa777fc`：墙体接合提速；第二张 #1578，`ef5168a71`：按 RM-D227 把每层的计数上限记进 `E_DRAWING_LIMIT`，ADR 0022 第三条补记按 RM-D229；余项见 RM9.128、RM9.129、RM9.130） · 1 日 · opus · 依赖无

出自 RM9.112 (4) 与 #1558 的评审。(1) 墙体接合（`src/geometry/joinery.ts` 的 `joinWalls` → `contextAt` → `edgeDist`）的分类读次数 = 子边数 × 带边数，密集重叠时超线性：200 墙×50 点编译 150.9 s，50×50 约 3.2 s；同样 200 墙间隔 300 mm 只要 179 万次读。绘图时步数表不在运行，`MAX_DRAW_UNITS` 只估图元与点数，两者都管不到它。(2) `compile()` 内放置开口标签（`scene-build.ts` → `openingTagFrames`，含 `addFrame` 的名义重放）不计步；每次查询有 `MAX_PROBE` 封顶，线性，但 1500 扇窗的 `finish --only sheet` 在 main 上约 100 s。

**做法（按序）：** (a) 先做输出逐字节不变的更快算法（空间索引剪枝），不动任何预算；(b) 在 `CompileWork` 加分类读计数并钉进工作量表，回退会变红；(c) 〔RM-D227：记进现有绘图预算 `E_DRAWING_LIMIT` 的新计数项，做之前记；上限取 (a) 之后全语料实测最大值的至少 10 倍；新报错的只能是构造的病态输入，逐个列出。〕

**证明：** 计数型测试（不计时）；语料 SVG、`describe()`、`lint()` 逐字节不变。

<a id="rm9-124"></a>

### RM9.124 · 本轮（RM9.93/108/111/112/122/96/97/99）的评审余项 — `done`（(1)(2)(3)(5)(6)：#1568，`39b3e0a4f`；(4) 按 RM-D228 分两张：提示措辞 #1570，`6c0b352a3`，spec 示例 #1577，`504351f61`） · 0.5 日 · sonnet · 依赖无

都不影响已合并的行为是否正确。(1) #1559：`compile()` 自身的错误（如 `E_OUT_OF_RANGE`、`E_DRAWING_LIMIT`）也压掉 `W_TERRAIN_MISSES_PLAN`，与 `resolvePlan()` 不一致，CHANGELOG 只写了解析与导入错误，`src/cli/commands-analyze.ts:902` 的注释随之不准；导入错误一例无测试；AST 层的 `resolve()`/`resolveAll()` 在调用方自己的 `parse()` 有错时仍报；闭合墙开头重复首点时 `ground_at` 仍多一点。(2) #1560：`src/export/pdf.ts:353` `PatternCtx.holes` 注释、`test/export-pdf.test.ts` 约 985–988 与 1057 两处注释仍说只有地面；`docs/backlog.md` D.5 说 PDF 把每个图案填成 poché 底色，#1539 起已不对。(3) #1558：作者写了 `paper` 时停止提示仍说"没加 `paper`"，作者的 `scale` 丢了 span；CHANGELOG 与语言参考说 `paper`、`scale` "named in `unresolved`"，实为一条 `paper` 提示；新测试名里的 "stops" 已不准；`[Unreleased]` 有两个 `### Fixed` 小标题、`### Changed` 前缺空行。(4) #1562：`W_SCALE_WITHOUT_PAPER` 的提示措辞（"删掉 `scale` 行"、`paper A3` 可能溢出）会动 `KEEP_WEAK_BASELINE`（`validate --json` 带出提示），〔RM-D228：允许按理由重取，只限这两处带动的行，逐行说明，各一张 PR〕；`examples/parametric.arch` 的 spec 示例同样动摘要；strict 升级的 `W_ROOM_OVERLAP` 印成错误却不写错误卡，帮助文字已改为"compile errors"。(5) #1557：`for…in`、手写下标循环、字符串扫描仍看不见（已写明）。(6) #1564：MCP 的 `compile` 在 `strict:true` 下不把 `W_ROOM_OVERLAP` 改标为错误（`validate` 与 CLI 会）；`packages/mcp/src/tools.ts` 手写的 `StrictLabel` 类型不随核心签名检查；低于声明下限的旧核心上 strict 不再改标签，CHANGELOG 未写；1.74.0 已发布段落里 strict 的说法只在 `[Unreleased]` 加了更正。

**证明：** 每项一条测试或可指的文字改动；(4) 按 RM-D228 先证明每行载荷差异只来自该处改动。

<a id="rm9-125"></a>

### RM9.125 · #1106 坡地车库的余项（地形内墙判定） — `done`（#1571，`51c56153d`；#1106 已关：BW16 是"本期不做、以后有需求再开"，不是不做，见 RM-D231 与 #1106 上的更正留言，RM-D123 仍成立；评审余项见 RM9.126） · 1 日 · opus · 依赖无

按 RM-D231 本轮开卡、做完关 #1106；改动在 #1571，评审余项归 RM9.126。

<a id="rm9-126"></a>

### RM9.126 · 地形内墙判定（#1571 第二轮）与 RM9.94/RM9.95 的评审余项 — `done`（#1596，`9cf98d7a9`；余项见 RM9.137） · 0.5–1 日 · opus · 依赖无

出自 #1571 第二轮评审，每项先写在 `main` 上会红的测试。(1) 近平行容差：`parallel()` 用 `PARALLEL_SIN` 1e-12，取整到毫米的衬墙（如外壳边 (0,0)-(7000,2000)、衬墙 (1000,286)-(6000,1714)，或 (0,0)-(8000,1)）把外壳算作遮盖，误判 `interior`；改用与覆盖挂钩的容差（夹角 × 长度 < 墙厚）。(2) 同心弧：同圆心的曲衬墙落在曲外壳上被判 `interior`（`main` 判 `arc`）；同圆心的弧按平行处理。(3) 折墙：一面墙 `p {(4000,0)(4000,3000)(8000,3000)}` 仍保留嵌入，同一路线拆成两面墙则是 `interior`；把这面墙自己的非平行边也算遮盖。(4) 成本：`interiorWalls` 的 JSDoc（成本模型）已过时；按 min(网格遍历, C) 计步，退路为线性（200/400/800 条平行 100 m 斜线：44.5 万 / 230 万 / `E_STEP_LIMIT`）；`covered()` 在遍历格子之前先计步。(5) 测 `status demolish` 的过滤：拆除的交叉墙加四个房间的隔墙（`terrain-ground.test.ts:517` 现有的测试不会红）。

出自 #1576（RM9.95）第二轮评审：(6) 间隙 2 的厚墙探针有假阴性（半墙厚 + 2 mm 的探针在真实间隙对面落进隔墙）；同厚度合并丢掉第 0 轮的真阳性（th4）与较薄墙更长的情形。这两项是已知限度，修好或写成文档化的限度都可以。(7) MCP `fix` 只列出并应用编译警告，`archlang fix` 还列出 lint 警告并应用 lint 修复（如 `W_ALIAS_MATCH`）；这是 #1574 之前就有的差距，MCP 与 CLI 对齐。(8) `scripts/gen-surface.ts` 看不到经类型转换读核心命名空间的使用方（`packages/mcp` 的 `explainUnfixed`、`strictDiagnostics`）。

**证明：** 每项一条测试或一处可指的文字改动；语料的 SVG、`describe()`、`lint()` 逐字节不变。

<a id="rm9-127"></a>

### RM9.127 · 给 RM9.72 腾出嵌入路径的字节（RM-D230） — `done`（#1584，`cbbd89dd1`；楼梯事实移到 `src/lint/stair-facts.ts`，嵌入路径 −7,441 B；候选未做：把 `sameBlock`/`blockDiffers` 从 `lint/rules/vertical.ts` 拆出，约 850 B） · 1 日 · opus · 依赖无

按 RM-D230 在不改行为、不抬预算的前提下，从嵌入路径腾出不少于 1,400 B（gzip），让 RM9.72 在现有预算下合并。

<a id="rm9-128"></a>

### RM9.128 · 墙体接合索引插入按所占格子计步 — `done`（#1593，`1b6b30996`；每条边按 max(40, 所占格子) 计步，语料最大值不变；余项见 RM9.135） · 0.5 日 · opus · 依赖无

出自 #1578 第二轮评审。在 `GridIndex.insert` 之前，每条边按 min(所跨格子数, `MAX_CELLS_PER_BOX`) 计步。复现 `diag(2000)`：2,000 条互相平行的 1 mm 斜墙，88.4 万单位，5 s，1 GB；每单位约 12,000 ns，别处是 70–100 ns。修好后重测全语料最大值，上限仍须不低于 10 倍。

<a id="rm9-129"></a>

### RM9.129 · 绘图工作的整次编译上限 — `done`（#1595，`d836db32e`；整次上限 34,913,000 / 2,960,000，所有者按 10 倍收（RM-D233）） · 0.5–1 日 · opus · 依赖无

出自 #1578 第二轮评审。每层的上限只管得住"层数 × 上限"：24 层 `pile(100,30)` 要 65.6 s，120 层外推约 220 s、2.4 GB。提议整次编译再设一个上限，取全语料最大整张平面（约 350 万）的至少 10 倍（约 3,500 万）。这属于下调型改动，协调者可定，但先对照 RM-D227；抬任何上限都归所有者。

<a id="rm9-130"></a>

### RM9.130 · 墙体接合的拆分阶段计步，`lint()` 自己的绘图计量 — `done`（#1598，`d75279e1a`；拆分上限每层与整次各 3,374,000；网格回退扫描按读取量先计；余项见 RM9.135） · 0.5 日 · opus · 依赖无

出自 #1578 的评审。(1) 接合的拆分阶段不计步，且先分配后记：1000×50 的堆要 25 s、1 GB，外推 5,000 面墙约 2 分钟、5 GB，这超过托管 isolate 的 128 MB 与 ADR 0022 "不超过 512 MB"的说法。在 `src/geometry/joinery.ts:355`（`candidates.length`）分配之前先计步；它之前的网格收集仍不计。(2) `lint()` 自己的绘图没有计量（叠放 300 扇窗约 5 s）。

**RM-D227 反向观察：** 一面约 5,000 点的描迹墙（环）现在被拒，`main` 上能编译（2–6 s）。若有真实用户平面撞上，交所有者定。

<a id="rm9-131"></a>

### RM9.131 · 声明屋面的独立顶棚坡度（rise/run 或顶棚坡度） — `done`（#1597，`868bd3e7b`；`slope <rise/run>`，spec 用 77/93 单位（RM-D235）；余项见 RM9.136） · 1–2 日 · opus · `[语法]` · 依赖所有者给 spec 余量（RM-D206）

出自 RM9.72 的评审。设计稿 C7 说，除非声明了构造层，顶棚坡度独立于屋面；RM9.72 却把顶棚面强制与屋面平行，坡度只写度数。构造剖面要求坡度 36.86989764584402。补一条顶棚坡度子句（rise/run，或独立的顶棚坡度）。RM9.72 之后 spec 余量剩 93 单位，给不给归所有者。RM9.73 的净高线可能先要它：RM9.73 开工时先决定要不要。另有一条小项：spec 那一行没有说明 `ridge x` 与 `rise up` 各是什么意思，语言参考里有。

<a id="rm9-132"></a>

### RM9.132 · 屋面的评审余项（#1588 第二轮） — `done`（#1592，`9641da6d3`；m1 的同名组件被悄悄放置仍开着，见 RM9.136） · 0.5 日 · sonnet · 依赖无

(m1) `eaves (expr)`、`ceiling (…)`、`flat (…)` 被读成组件调用：没有这个组件时报泛泛的 `E_UNKNOWN_COMPONENT`；作用域内恰有同名组件时被悄悄放置，屋面改用楼层高。补一条屋面子句的提示，余量够再补 spec 一句。(m2) 推导出的高度没有下界（`overhang 20000 pitch 89` 得 z = −1.1 km）；与地形一样下界取 −100 m。(m3) `E_HEIGHT_RANGE` 的目录条目已过时（没列出屋面子句）；各子句的 span 不一致（`eaves`/`ceiling`/`flat` 取整条屋面语句）。(m4) 子句分两行写（`ridge` 换行 `x pitch 30`）时给出误导的"`ridge` 只接 `x` 或 `y`"。

<a id="rm9-133"></a>
### RM9.133 · 阳台栏杆画在了有门的那一边（gerontec #1586 评审中发现） — `done`（#1594，`4f4e1b59c`；核心规则没错，是示例几何偏离外墙面；示例显式写 `rail` 三边（RM-D234）；余项见 RM9.138） · 0.5 日 · opus · 依赖无

核心沿阳台的四边都画了栏杆（`describe --json` 的 `rail` 是 `[top,bottom,left,right]`），连阳台门所在的那一边也画了。受影响的有 kit-of-parts 和 garden-house，而 `examples/garden-house.arch:227` 写的是"三条自由边"。#1586 之后，3D 预览也在 `d_balcony` 前立起一道 1.1 m 的栏杆，已发布的海报和 GLB 里都能看到。先查清楚：是示例写错了（应写 `rail` 三边），还是默认规则应把贴墙或有门的边排除掉。若改核心的默认规则，绘图会变，`describe()` 也会变，那就要按 iron laws 走，问所有者。只改示例的话，按 3D 资产规则重新生成受影响的资产。

<a id="rm9-134"></a>
### RM9.134 · 3D 预览补上洞口栏杆，`prism` 的常见路径提速（gerontec #1586、#1580 评审余项） — `done`（#1599，`79f93e503`；楼梯段只省立柱与下横杆、顶扶手连续（RM-D237）；(2) 未做：前提不成立，earcut 用到全部顶点仍会出 T 形接点；余项见 RM9.138） · 0.5–1 日 · opus · 依赖无

(1) 核心在楼板洞口四周画栏杆（riverside-house 的 `v_stair`、`v_living`），3D 预览既不建，也不记进 ledger。`docs-site/3d.md` 已经写明"洞口栏杆尚未建"。补上它，或至少在 ledger 里记一行。限制说明那一句要不要提到这个缺口，措辞由所有者定。(2) #1580 让每个 `prism` 的盖面都逐个三角形扫一遍顶点，全语料 3D 构建慢了约 30%（1.2 s → 1.6 s）。可选的优化：earcut 用到了每个顶点时跳过这次分割，因为在没有重叠的三角剖分里，被三角形用到的顶点不会落在别的三角形的边内。改完要证明 Mesh3D 和 GLB 的字节不变。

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
### RM9.140 · `roof polygon` 的坡面：逐边类型推斜脊（#1603，gerontec） — `todo`（设计稿 #1616 已合并并已贴回原 issue；RM-D247 取选项 A 加 H1，余实现） · 设计 1 日 · opus · 依赖 RM9.72、RM-D240；实现依赖 spec 余量

#1603：转角外廊的单坡屋面绕过一个外角，三片坡面，两条斜脊；今天 `roof polygon` 只画轮廓，3D 只建一块平板并隐藏。先出设计稿（`docs/plans/product-roadmap/design/`），不写代码：复用 RM9.72 的屋面模型（`top`、`pitch`、高度与 `MODEL_RANGE_MM`），比较报告人提的逐边 `wall`/`eave`/`verge` 与其他写法，写明斜脊与天沟怎样由直骨架（等坡时为角平分线）得出、精确判定与有界计步、2D 画法（斜脊虚线，按 RM-D188 是否需显式选用）、3D 在所声明楼层建坡面（RM9.77）、与 RM9.78 斜脊/歇山的分工、`describe()` 是否出事实。量 spec 字节（现余约 16 单位），定语法前问所有者。报告人愿意出 PR：设计稿定了再请他开。外部 PR #1657（gerontec，实现）的评审余项记在这里，不另开卡：mn1 单条檐线的费用是平方级；mn2 `tidy()` 未计步；嵌入路径多约 533 B 先请贡献者削字节（RM-D266）；spec 的 `edges` 文字另由维护者 PR 补。

**#1734 第 1 点加：** 斜脊画出来之后，`roof overhang … ridge x|y` 的屋脊用同一线型、同一图层（`A-ROOF`）画出，不让同一个屋面因写法不同而一个有脊、一个没脊。两侧不等坡时（RM9.207）屋脊位置由高度推出，所以屋脊只在 RM-D188 的选用开启时画；关闭时逐字节不变，设计稿 `roof-polygon-pitches.md` 的"没有 `edges` 的方案逐字节不变"照旧成立。若要默认画，先改设计稿并问所有者。可以随此卡实现，也可以在它合并后另开小 PR；`describe()`/`lint()` 不动。

<a id="rm9-141"></a>
### RM9.141 · `W_ROOM_UNREACHABLE` 的余项（gerontec #1600 评审） — `todo` · 0.5 日 · opus · 依赖无

(1) 厚墙（墙厚过 200 mm 的默认容差）一侧墙面处的门，门后有房间但门点没碰到它：仍只给通用提示"加一扇门"，而房间已经有门；真正的原因是门点的位置，给一条说明这点的提示。(2) `door … wall nosuch`（宿主墙不存在）在 `lint()` 里不报任何诊断，门没有宿主墙：查 `compile()` 是否报，没有就补一条。

<a id="rm9-142"></a>
### RM9.142 · `window … width 1200` 换行后接 `wall id=…` 报 `E_PARSE`（RM9.74 执行中发现） — `done`（#1614）

`main` 上：一行 `window … width 1200`，下一行 `wall id=stub …`，报 `E_PARSE Expected a statement but found "="`。看来窗语句跨行读了可选的 `wall` 子句，违反 `.claude/rules/core-compiler.md`（子句不跨行）。修好并补测试；查其他带可选 `wall` 子句的开洞语句是否同病。

<a id="rm9-143"></a>
### RM9.143 · MCP `compile` 的 `overlay` 选项补上 `headroom`（RM9.74 评审） — `done`（#1617） · 0.5 日 · sonnet · 依赖 RM9.74

`packages/mcp/src/tools.ts` 的 `compile` 工具 `overlay` 只列 `circulation`；补 `headroom`，与 CLI `--overlay headroom` 一致，更新生成的 MCP 能力清单（`gen:mcp-capabilities`）。另记：净高线画在每一层，`--level` 只选输出页；阈值固定 1.00/2.00 m（RM-D188 写"所选分段"，要可选阈值时另开卡）。

<a id="rm9-144"></a>
### RM9.144 · 双扇对开推拉门：`slide both` 或新门类（#1605 第 1 部分，gerontec） — `todo`（设计稿 #1616 已合并并已贴回原 issue；RM-D246 取选项 A，两扇都滑，余实现） · 设计 0.5 日 · opus · 依赖 RM-D243；实现依赖 spec 余量

#1605：2000 mm 推拉门两扇各 1000 mm，分别滑向两侧，中间开敞；今天 `sliding` 只有一整扇，`double` 是平开，`glazed_sliding` 一固一动。先出设计稿，不写代码：比较 `slide both`（`sliding`/`pocket` 的第三个方向，两扇各 `width/2`）与新门类（如 `sliding_double`）；平面画两扇及各自滑轨，`W_POCKET_RUN` 两侧都查；`describe()` 的门事实怎么表达；按 iron laws 证明旧平面逐字节不变，新门形不带手性。spec 余量约 5 单位：先删可证明的重复腾位，量出缺口再问所有者。设计定了在 #1605 贴链接，请报告人开 PR。

<a id="rm9-145"></a>
### RM9.145 · 3D `--doors plan` 按 `open` 停开推拉门（#1605 第 2 部分，gerontec 的 PR） — `todo` · 0.5 日 · 外部贡献者 · 依赖无

`build --doors plan` 今天只转动平开与双开门，推拉门总是关着建在墙里。按 `open` 把门扇停在开口旁的墙面上（RM9.144 落地后也停开两扇）。只动 `packages/archlang-3d`，不改核心与 spec。报告人开 PR：一次新上下文评审，可直接推修复到他的分支（RM-D243）；按 3D 规则重生成受影响资产，比对升墙中途的帧，更新 `docs-site/3d.md` "门是关着的"那一句。

<a id="rm9-146"></a>
### RM9.146 · 斜屋面窗：`roof_window`（#1608 第 1 部分，gerontec；从 RM9.78 拆出） — `todo`（设计稿 #1616 已合并并已贴回原 issue；RM-D248 取选项 A，余实现） · 设计 1 日 · opus · 依赖 RM9.72、RM-D244；实现依赖 spec 余量

#1608：屋面上的窗（宽、长、所在屋面），平面上在屋面下一层画虚线，3D 里在屋面开洞、装窗框和玻璃。先出设计稿，不写代码：语法（报告人提议 `roof_window at (x, y) width <mm> length <mm> [roof <id>]`）、平面画法与图例、对净高事实（RM9.73）和净高线（RM9.74）有无影响、3D 的洞与框、`describe()` 报什么、spec 字节从哪里腾。#405 的屋顶窗也归此卡。椽子、脊檩、`Wechsel` 不在此卡（RM-D245）。RM9.78 余下的组合屋面与其他穿透件仍按其触发条件停放。设计稿出来后在 #1608 贴链接；定语法与 spec 字节时问所有者，之后请报告人开 PR。

<a id="rm9-147"></a>
### RM9.147 · `costedOverlapIndex` 的格子遍历少计约 20 倍 — `done`（#1655；格子遍历按 `rangeCells × 18` 计，`CELL_WALK_READS`） · 0.5 日 · opus · 依赖无

车道：本地核心（第 1 位）。类别：核心计量。观察：遍历每个格子只计 1 次读取，约少计 20 倍；319 字节的方案每层要 8.5 s。要做：按 `rangeCells × 约 16` 计，与建索引一致。证明：该方案在步数上限内返回；语料 `describe()`/`lint()`/SVG 摘要不动。

<a id="rm9-148"></a>
### RM9.148 · 回退路径的列、行键排序未计步 — `done`（#1705，列车 #1708；余项并入 RM9.183） · 0.5 日 · opus · 依赖RM9.147

车道：本地核心。类别：核心计量。观察：回退路径对列键、行键排序（c·log c）不付步数。要做：排序前按 c·log c 计步；另（RM9.147 评审）回退路径 `populated` 对每列的键复制加排序约少计 10 倍，一并按实测计。证明：构造输入在步数上限内返回。

<a id="rm9-149"></a>
### RM9.149 · `room-pairs` 的跳过措辞把预算耗在墙索引上算成房间的错 — `done`（#1704，列车 #1710） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：核心计量。观察：墙索引已花光预算时，跳过原因仍写成房间的问题。要做：另设一个原因词，或改措辞。证明：两种原因的构造输入各得其词。

<a id="rm9-150"></a>
### RM9.150 · 前缀与截断测试抓不到"计在工作之后"的计步 — `done`（#1712，列车 #1715；查到的晚计步并入 RM9.184） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：前缀/截断测试只证明工作被计了，不证明先计后做。要做：加一个植入顺序的测试，故意把计步放在工作之后必须失败。证明：该测试对错误顺序红、对现状绿。

<a id="rm9-151"></a>
### RM9.151 · 分析预算按层计，十层相加没有上界 — `todo` · 0.5–1 日 · opus · 依赖无

车道：本地核心；若要改预算则归所有者。类别：核心计量。观察：10 层、每层两排 300 间，合计 5000 万步、9.7 s、35.8 万条诊断。要做：定每方案总预算或 `lint` 诊断条数上限；抬预算归所有者，往下重取按常设规则。证明：上述构造输入在界内返回。

<a id="rm9-152"></a>
### RM9.152 · 标签挪位在 `lint` 与 `reroll` 里不计步 — `done`（#1663；上限 RM-D264；`compile()` 的标签挪位上限归 RM9.178） · 1 日 · opus · 依赖RM9.147

车道：本地核心（第 2 位）。类别：核心计量。观察：`lint`（重跑标注规则）与 `reroll` 的标签挪位不计步：2,000 个带标签房间，编译 8.3 s、`lint` 8.2 s、`reroll` 32 s。要做：先计后分配，按挪位工作量计。证明：同一输入在界内返回；语料摘要不动。

<a id="rm9-153"></a>
### RM9.153 · 其余偏慢的 lint 规则 — `todo` · 1 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：annotation-overlap 2.2 s、wall-end-short 0.8 s、floor-unassigned 0.55–1.6 s，房间命名约 n^1.5。要做：逐条量、计步、必要时降复杂度。证明：构造输入时间与步数读数前后对照，语料摘要不动。

<a id="rm9-154"></a>
### RM9.154 · `reroll` 的步数对齐耗时，核心预算本身就够托管用 — `done`（#1669；RM-D260 的停止条件未触发，riverside-house 25,847,019 步、3 条建议、`complete`；#1615 随后合并） · 1 日 · opus · 依赖RM9.152

车道：本地核心（第 3 位）。类别：核心计量。裁定：RM-D256（作废 RM-D255 的只降选项）。观察（#1615 接手时走 MCP 工具路径实测，同一台机器）：riverside-house 用约 2,400 万步、0.94 s（约 40 ns/步）；300 个重叠圆 12.5 s、3,000 个矩形 7.5 s、2,000 个带标签小房间 4.4 s，都在 4,000 万步内跑完（圆约 300 ns/步）；#1643 在 Node 里直接调 `reroll()` 量得 3,000 个矩形 9.6 s。托管 `cpu_ms` 5000。所有者 2026-12-15 定 AF25：不加 MCP 上限、不做仅 stdio，所以界限只能来自核心。要做：把圆、弧与其余偏低的计费按实测调高，使 `MAX_REROLL_PROOF_STEPS` 用满时各形状都在约 4 s 内；不给 MCP 另设上限。核心上限的步数预算不在 RM-D83（只管三项体积预算）之内：降到约 2,400 万步以下会删掉 riverside-house 的建议、动 68 行 reroll 律，须所有者另定，不许重签金样。证明：走工具路径实测上述四种形状、RM9.147 的格子遍历形状（319 字节，每层 8.5 s）与语料最大值，都在约 4 s 内；riverside-house 仍 `complete`、建议不变；语料摘要不动。此项与 RM9.152 完成后合 #1615。

<a id="rm9-155"></a>
### RM9.155 · 无障碍图注里的房间邻接不计步 — `done`（#1638 已做：图注与 `describe()` 同走 `meteredAdjacency`；图注不读邻接却付步数，归 RM9.195） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：可访问图注运行房间邻接而不计步。要做：计入步数预算，与 `describe` 的邻接计量（#1638）一致。证明：构造输入在界内返回，语料摘要不动。

<a id="rm9-156"></a>
### RM9.156 · CLI 文本版 `describe` 与演练场忽略 `adjacent_omitted` — `done`（#1676；余项归 RM9.188） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 与演练场。观察：邻接被略去时，文本输出与演练场不告诉读者。要做：两处都读 `adjacent_omitted`。证明：构造输入的文本输出含该事实。

<a id="rm9-157"></a>
### RM9.157 · CLI `archlang reroll` 应报告 `complete` — `done`（#1659） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI。观察：核心 `reroll` 已带预算（#1636），CLI 没报是否跑完。要做：输出 `complete`，与核心 `reroll` 的返回一致。证明：触顶的输入得 `complete: false`。

<a id="rm9-158"></a>
### RM9.158 · #1624 的余项：N1、N3 — `done`（#1709，列车 #1715；N3 取 0.005 m²、按物件各片求和；余项 RM9.196） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：(N1) `storeyOf` 为 `piecesOf` 与洞部分的分配不计步；(N3) 同一处有两个不同的阈值。要做：先计后分配；统一阈值并写明取哪个。证明：语料摘要不动。

<a id="rm9-159"></a>
### RM9.159 · stdio 的 `ast` 先建完整棵树再查 4 MiB 上限 — `todo`（#1664 已合并，只做了一半：stdio 的 `ast` 遍历时计数，超 4 MiB 即停；余下 11 MB 输入的解析阶段仍要约 5.7 s、1.5 GB，界限要么核心 parser 的节点或步数预算，要么 stdio 源码上限，后者是新上限，归所有者） · 0.5 日 · opus · 依赖无

车道：本地核心（`packages/mcp`，可能要动 `src/plan-json/`；RM-D258）。类别：MCP。观察：11 MB 的源码要 1.6 GB、10 s；超过 V8 字符串上限时答 `internal`。要做：遍历时计数，超限即停并答明确的超限错误。证明：该输入快速返回、内存有界。

<a id="rm9-160"></a>
### RM9.160 · MCP `compile` 工具的 `overlay` 枚举缺 `woflv` — `done`（#1652） · 0.5 日 · sonnet · 依赖无

车道：云 M（RM-D258）。类别：MCP。观察：CLI 有 `--overlay woflv`（RM9.75），MCP 的枚举只到 `headroom`。要做：补上并重生成能力清单（`gen:mcp-capabilities`）。证明：生成后无漂移，工具带 `woflv` 出表。

<a id="rm9-161"></a>
### RM9.161 · 托管服务器的 `E_RATE_LIMITED`、`E_INPUT_TOO_LARGE` 修复文本与 `explain` 仍写 npx — `done`（#1674；表在 `packages/mcp/src/hosted-fixes.ts`；其余托管措辞余项归 RM9.185） · 0.5 日 · sonnet · 依赖 HX.6（已合并）

车道：本地核心。类别：MCP。观察：HX.6 只处理了 `archlang://context`，这两条修复文本与 `explain` 在托管面仍指向 npx。要做：按面分别措辞，不动 CLI 诊断字节。证明：托管面无 npx，CLI 输出逐字节不变。

<a id="rm9-162"></a>
### RM9.162 · 共享 skill 的命令式 CLI 步骤在托管上下文里要改写 — `done`（#1654；共享 skill 的 CLI 步骤在托管上下文里改写为 MCP 工具，生成 `llms-full.mcp.txt`） · 0.5 日 · sonnet · 依赖 HX.6（已合并）

车道：本地核心（动 `scripts/gen-llms-full.ts`、`test/llm-spec-drift.test.ts`；RM-D258）。类别：MCP。观察："运行 `archlang spec`/fix/finish/link"和 `E_IMPORT_OUTSIDE_ROOT` 的修复仍在托管服务的上下文里。要做：为 MCP 读者改写，CLI 读者保留。证明：托管上下文不含这些命令式步骤，skill 原文在 CLI 面不变。

<a id="rm9-163"></a>
### RM9.163 · `packages/mcp` 里补 Plan JSON 哈希，恢复查看器的 Plan JSON 复制 — `todo` · 0.5 日 · opus · 依赖无

车道：本地视觉（独占 `packages/mcp-worker/src/viewer/`）。类别：MCP。观察：查看器现在不提供 Plan JSON 复制。要做：在 `packages/mcp` 出 Plan JSON 的哈希，据此恢复查看器里的 Plan JSON 复制。证明：复制出的 Plan JSON 与哈希相符。

<a id="rm9-164"></a>
### RM9.164 · 部署冒烟的 `/v` 固定版本检查在 Worker 滚动发布时抖动 — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地视觉。类别：部署。观察：滚动发布期间旧版本对新固定版本回 302，冒烟误红。要做：重试到收敛或超时。证明：模拟滚动发布时检查通过；真失败仍红。

<a id="rm9-165"></a>
### RM9.165 · 查看器的真实浏览器（Playwright）测试 — `todo` · 1 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：RM9.50 接受的偏差：拖动、Fit 只靠单元测试。要做：加一条真实浏览器的查看器测试。证明：测试在 CI 里跑。

<a id="rm9-166"></a>
### RM9.166 · EMB.6 的余项：`downloadFile` 用 SDK 的 60 s 超时，净化器注释未计，无 Web Crypto 的名字 — `todo` · 0.5 日 · opus · 依赖无

车道：本地视觉。类别：查看器。观察：三点：`downloadFile` 受 SDK 60 s 超时；净化器的注释没有计入；没有 Web Crypto 的宿主里文件名怎么取。要做：逐点定做法并写明。证明：各有测试。

<a id="rm9-167"></a>
### RM9.167 · 开洞语句之后的畸形墙语句被读成该开洞的 `wall` 子句，诊断变差 — `done`（#1685；余项归 RM9.189） · 0.5–1 日 · opus · 依赖无

车道：本地核心。类别：核心语言。观察：笔误 `thicknes`、重复 `id=`、`wall id stub` 这类写法落在上一个开洞的 `wall` 子句里，报错位置与措辞都偏。要做：子句不跨行（`.claude/rules/core-compiler.md`），按语句边界改判。证明：这些输入得更准的诊断；既有合法输入逐字节不变。

<a id="rm9-168"></a>
### RM9.168 · `compile()` 拒绝以 BOM 开头的源码，而 CLI 的 `source_hash` 相符 — `done`（#1656，RM-D261；词法器跳过开头的 U+FEFF，所有入口一致） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心语言。观察：开头的 BOM 让 `compile()` 报 `E_PARSE`，CLI 读文件时已能算出同一哈希。要做：定是否接受并统一。证明：带 BOM 与不带的源码结果相同或明确拒绝，哈希一致。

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
### RM9.176 · Dependabot 的 20 条开发与 CI 依赖告警 — `parked`（RM-D283 暂停；#1694 草稿，vitest 3 下 CI 红，见卡末） · M · opus · 依赖无

车道：本地，不是核心改动。观察：20 条开放告警，都在开发与 CI 依赖：vitest 2.1.9 与 tinypool 1.1.1（严重：UI 服务器读文件；tinypool 原型污染）、vite 5.4.21/6.4.5、esbuild 0.21.5/0.25.12、glob 10.5.0、minimatch（含 `.github/publish-tools` 的锁文件）。要做：vitest 升大版本并带上 vite、esbuild，手工升级并守 7 天冷却（`--before`），单独上一趟列车；`publish-tools` 的 minimatch 另升。证明：CI 绿，告警清零或余下写明原因。所有者 RM-D262：这一轮做、单独一趟列车；本轮没做到，下一阶段排在本地核心车道最前，单独一趟列车。

**2026-12-17 一轮（RM-D281–RM-D283）：** #1694（草稿）把 vitest 2.1.9 升到 3.2.7、vite 6.4.6，`publish-tools` 的 minimatch 用 11 覆盖，并改 `scripts/digest-preview/vitest-shim.ts` 的 Error 比较以对齐 vitest 3（RM-D281）。CI 红，暂停（RM-D283）：vitest 3 让跑过 5 s 的同步测试失败（42 个，要逐个给超时，不许抬全局 `testTimeout`）；Linux 上从 `/tmp` 导入模块失败（`test/helpers/tmp.ts:49`）。另：垫片的 Error 规则缺测试，符号键、自引用 `cause` 未处理；仍开 8 条告警（#6–#9、#15、#16、#18、#20）。保留 Node 18（RM-D282）；去掉 Node 18 或上 vitest 4 归所有者。重做时按 7 天冷却重取版本，单独一趟列车。

<a id="rm9-177"></a>
### RM9.177 · 公开入口与图元模块的过时注释（AF38 #1653 报出） — `done`（#1683） · 0.5 日 · sonnet · 依赖无

车道：本地核心（`src/` 归核心车道，RM-D258 不许云 D 改 `src/index.ts`）。观察：`src/index.ts:24-26` 说 `registerElement`、`registerTheme`、`registerHatch`、`registerBackend` “改进程级状态”，而 `src/registry.ts:557-615` 只校验并返回；`src/elements/column.ts:4-5` 仍说在 `index.ts` 加 `register` 行，实际清单是 `src/elements/defs.ts` 的 `BUILTIN_DEFS`。要做：两处注释照实改写，只动注释。证明：`check:quick` 绿，`describe`/`lint`/SVG 逐字节不变。

<a id="rm9-178"></a>
### RM9.178 · `compile()` 的标签挪位超限后停止挪位，不拒绝方案 — `done`（#1666，RM-D265；新目录码 `W_LABEL_LIMIT`；`NOT_REPRODUCED` 守卫 68 改 69，RM-D269） · 1 日 · opus · 依赖RM9.152

车道：本地核心。类别：核心计量。观察（#1663 评审）：RM9.152 只给 `lint` 与 `reroll` 的标签挪位设了上限，`compile()` 仍无界：2,000 个带标签房间要约 5 s，让 `reroll` 的基线也要 7.6 s。要做：`compile()` 与 `lint()` 用同一个上限（RM-D264），`compile()` 超限后其余标签留在默认位置并给 `W_LABEL_LIMIT` 提示，不拒绝。证明：该输入约 2 s 内返回、恰一条提示；未超限的语料 SVG、`describe()`、`lint()` 摘要逐字节不变。已知：六层各塞满的方案 `compile` 仍约 8 s，其中约 6 s 是上限（RM-D264）之内的标签挪位（#1666 实测：运行总量 742,112,000 时 8.2 s，147,002,000 时 2.1 s）；只有 `lint` 13 s、`reroll` 25 s 的余量归 RM9.151。

<a id="rm9-179"></a>
### RM9.179 · CLI `reroll --json` 在有错误的方案上也答 `ok:true` — `done`（#1711，列车 #1713；不加 `error_kind`，同 `fmt`；余项 RM9.197） · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI。观察：MCP `reroll` 对带错误的方案答 `ok:false`、`error_kind` "source"（RM-D270 批准的例外），CLI 同一输入答 `ok:true` 与 `[]`，像"没有可压缩的重复"。要做：CLI 对齐，改 JSON 信封的约定，先查有没有依赖旧形状的调用方，`docs/cli-reference.md` 与清单随之重生成。证明：带错误的方案在 CLI 与 MCP 得同一结论；无错误的方案逐字节不变。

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

车道：本地核心。类别：文档。观察：`docs/language-reference.md` 约 5036、5058 行与 `src/diagnostics.ts` 约 322、436、444 行说"byte offsets"，span 实为 UTF-16 单位，`offsetToLineCol` 的第 1 行规则也要写明；`diagnostics-volume` 生成器从不产出 U+FEFF；CHANGELOG 里 RM9.168 一句"同一幅图"与 `annotate` 的 `data-span` 平移不符。要做：三处按事实改；生成器加一条带 BOM 的输入。证明：文档与代码的单位一致；漂移绿。backlog NR.8（#946）的正文已记 #1656 完成；标题仍是 `todo`，因为 `gen:backlog-index` 不收 `done` 标题，要先跑 `backlog:archive`（需要相邻库）再搬走。

<a id="rm9-187"></a>
### RM9.187 · `W_LABEL_LIMIT` 的整方案提示没有 `compile()` 层测试 — `done`（#1714，列车 #1716） · 0.5 日 · opus · 依赖RM9.178

车道：本地核心。类别：测试。观察：整方案（运行总量）停下的那条提示只有 meter 层测试；`compile()` 层要约 5 层塞满的楼层、约 8 s。要做：量出最小输入，放进只在 CI 跑的慢测试，或用注入的小上限。证明：测试对"整方案不提示"的错实现红。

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
### RM9.191 · #1682 优化引擎所需事实的缺口核对与读数配方 — `done`（#1693；#1682 已回复并关闭） · 1 日 · sonnet · 依赖无

车道：云 D（改文档、`tools/extend-without-fork/` 与其测试 `test/tools-extend-without-fork.test.ts`，重生成 `test/INDEX.md`；不改 `src/`、`packages/mcp*/`）。类别：扩展面。观察：#1682 想要各层房间多边形、墙（厚度、类别）、门的开向、窗台高、家具占地与间距区、管井与烟囱等事实，供社区引擎读取（RM-D272）。要做：逐项对照 `describe --json`（含 `--facts clearances` 等）与 `resolvePlan`，写一份只从包根导入的读数配方（AF38 的 `tools/extend-without-fork/` 同类样例），列出每项"已有（字段路径）/ 缺口"；缺口另开本地核心卡，只加字段。回复草稿交协调者核对，措辞守 RM-D272、RM-D273，再贴到 #1682。不许：新命令、新语法、深导入。证明：配方在干净消费者里可运行；缺口表每行有字段路径或"缺"。

<a id="rm9-192"></a>
### RM9.192 · `describe()` 给每个房间的净地面边界（RM9.191 缺口） — `todo` · 1 日 · opus · 依赖无

车道：本地核心。类别：扩展面（#1682，RM-D272）。观察：`describe().rooms[].floor_polygon` 是到墙中线的环，净面积有 `net_area_m2`，但墙面以内的净地面边界没有任何公开输出；`joinWallSet` 的外轮廓被门洞切通，不是一房一环（`tools/extend-without-fork/README.md` 的事实表）。净面积不建环：`src/analyze/net-area.ts` 按格林公式对 `room ∩ ⋃ bands` 的边界分段求和，唯一走边界的是 `regionBoundary`（`perimeter_net_mm` 用它，`src/analyze/quantities.ts`）；一道穿过房间的墙会把净区域分成几个环，弧墙带来真弧。要做：只加字段，给出净区域边界的环列表（每环可含弧边，取自 `regionBoundary`，不另写一套求法）；`net_area_m2` 省略时（`MAX_NET_PLAN_WORK` 等预算）它也省略；新工作先记到同一个计量器再分配。放默认输出还是 `--facts quantities` 之下由执行者按字节账定（倾向后者，默认负载不动）。不许：新命令、新语法；动已有字段的字节。证明：各环有向面积之和（不取整）与净面积取整前的同一个量（`gross − covered`，`src/analyze/net-area.ts`）相差在 ε 内，不拿 2 位小数的 `net_area_m2` 比；穿墙房间给出多环；语料 `describe()` 默认字节不变，或按 RM-D56 逐项列出。

<a id="rm9-193"></a>
### RM9.193 · `describe()` 给每件家具目录里的前方净空（RM9.191 缺口） — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：扩展面（#1682，RM-D272）。观察：目录里每种器具的前方活动净空（`FixtureSpec.clearanceMm`，`src/fixtures-catalog.ts`）只以文字出现：编辑器悬停（`src/lsp.ts`）与 `W_FURN_CLEARANCE` 的消息（`src/lint/rules/furniture.ts`，经 `frontClearanceMm`）；没有结构化字段，引擎排家具要它。要做：只加字段，放在 `describe --facts clearances` 之下（如每件家具一行 `catalogue_front_mm`，目录没有时不写），默认 `describe()` 字节不动；值取 lint 所读的同一个 `frontClearanceMm`。不许：新命令、新语法；改目录数值。证明：字段值等于 lint 规则所用的值；没有该值的家具不多出字段；默认 `describe()` 语料字节不变（RM-D56）。

<a id="rm9-194"></a>
### RM9.194 · AF43 的余项 — `todo` · 1 日 · opus · 依赖AF43

车道：本地核心；(2)(3) 动 `packages/mcp*/`，归云 M 或与之协调。观察：(1) AF43 证明里按 AF22 离线口径的成本对照没做；(2) 资源模板 `archlang://reference/{topic}` 的主题含字面 `/` 时要 `{+topic}`；(3) stdio 垫片的主题表与更新的核心不一致时怎么答；(4) `context --for --json` 的拒绝写到 stdout 还是 stderr，与 `usageErrorFor` 是否一致；(5) 措辞：CHANGELOG 的 "too long"、`withoutSeeKeys` 注释的 "wherever it stands"、`too_many` 原因文档缺 "distinct"。设计稿第 4 步（技能第 1 步那句）不在此卡，等插件审核结束（RM-D280）。证明：(1) 只报数，不宣称模型收益；其余各带一条会红的测试。

<a id="rm9-195"></a>
### RM9.195 · 无障碍图注为它不读的邻接付步数（RM9.155 查到） — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：`compile({ accessible })` 经 `summarizeStorey` 跑 `meteredAdjacency`，而 `buildCaption` 不读邻接；300 个重叠圆形房间上带图注的 `compile` 约 3.4 s，不带约 1.9 s。原型：`summarizeStorey` 在图注路径（`withGrossArea === false`）跳过邻接，开销消失、SVG 字节不变，嵌入路径多约 17 B。要做：跳过，先确认嵌入余量（腾字节优先，抬上限归所有者）。证明：构造输入的步数前后对照；语料 SVG、`describe()`、`lint()` 字节不变，并用植入证明摘要会红。

<a id="rm9-196"></a>
### RM9.196 · `headroom` 的 `storeyOf` 先建后计（RM9.158 余项） — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：核心计量。观察：`src/analyze/headroom.ts` 的 `storeyOf` 为空洞各片建矩形与环（:211–214）、为屋面 `surfaces` 建 `patchOf`，都不先计步；RM9.158 只改了 woflv 那一处。另：RM9.158 的 CHANGELOG 一条漏了电梯、扶梯也是扣除候选（`docs/analysis.md` 写对了）。要做：先计后做，率与 woflv 一致；改 CHANGELOG 措辞。证明：计在工作之后的植入会红；语料字节不变。

<a id="rm9-197"></a>
### RM9.197 · CLI 拒绝的回答不一致（RM9.179 余项） — `todo` · 0.5 日 · sonnet · 依赖无

车道：本地核心。类别：CLI 合约。观察：(1) CLI `suggest --json` 在有错误的方案上答 `ok:true`，MCP 答 `ok:false`；(2) `error_kind` 只在部分 CLI 拒绝里出现（RM9.179 的 `reroll` 按 `fmt` 先例不加）；(3) `docs/whats-new.md` 说 `repair` 在坏方案上退出码 0，只有带 `--json` 时才对。要做：(1) 与 MCP 对齐；(2) 定一个规则（全加或全不加）再改；(3) 改文字。改 CLI 信封字节要按 `test/tables/cli-envelopes.json` 的规矩走，不替金样本开绿灯。证明：合约表每条各一例。

<a id="rm9-198"></a>
### RM9.198 · 演练场旋钮拖动的长任务端到端测试时红时绿 — `done`（#1730，列车 #1735：量得长任务全是换图那一步，其中约三分之二是 SVG 消毒器快路径逐字符去空白与控制字符；改成一次正则替换，三份副本同改；测试的取样不变；同一提交各 75 次：超过 100 ms 由 11 次降到 0 次，最长由 138 ms 降到 86 ms，分布见 PR；连红三次的 `main` 推送运行没有别的原因，是修复前约 15% 的单次超限碰上重试也超限） · 0.5 日 · opus · 依赖无

车道：本地核心。类别：CI 稳定。观察：`playground/e2e/knobs.spec.ts:183`（Hillside Villa、4 倍 CPU 节流、单个长任务不超过 100 ms）2026-12-17 一天在四次运行里红：RM9.149 分支（124 ms）、列车 #1708（108、126 ms）、只加测试的 #1714（102 ms）、列车 #1715（108、119 ms）；重跑失败的作业即绿。只加测试的 PR 也红，所以不是被测改动造成的。同日 `main` 的 #1724 推送运行（`ff1cc5f0a`，只动 3D 包，拖旋钮不走它的代码）连红三次（136、113；106、103；153、123 ms），第四次重跑同一提交即绿；对照重跑前一提交 `53cd4eec4` 的同一作业也绿。同一提交时红时绿，但不是纯噪声：#1730 量得长任务是真实的换图开销（见标题行），超限的比例随机器浮动。要做：先量（同一提交多次运行的长任务分布，与 `main` 的推送运行对照），再定是 CI 机器的噪声还是编译变慢；修测试的取样方式而不放宽检查。不许：抬 100 ms 门槛、降节流倍数或加重试，这些是更弱的检查，归所有者。证明：同一提交连跑多次的分布表，改后不再偶发红。

<a id="rm9-199"></a>
### RM9.199 · 坡屋面延续到上一层（#1370 反馈第 2 点） — `todo` · 设计 1 日 · opus · 依赖 RM9.72

车道：本地核心。类别：语言形式（先出稿）。观察：屋面从膝墙层起坡时，阁楼层的外墙处屋面线低于阁楼地面（报告人的房子约低 1.3 m；12-17 他按实测剖面从 1.6 m 更正）；在阁楼层声明同一屋面要写负的 `eaves`，报 `E_HEIGHT_RANGE`；不声明则阁楼报 `no-lining`。要做：设计稿比较两种做法：(a) 在下层声明的屋面自动成为上一层的衬面；(b) 允许 `eaves` 低于本层地面。写清 `describe --facts headroom`/`woflv` 与平面净高线的变化、关闭时的字节恒等、spec 字节从哪里腾。语法与 spec 字节问所有者。证明：报告人 #1370 的例子加一层阁楼，阁楼的净高带与手算一致。

**#1733 加（同一份设计稿；做法按 RM-D294，不改铁律）：** (1) 前提是本卡先让下层声明的屋面成为上一层的衬面（做法 (a) 不需新语法；若稿选 (b) 或任何新写法，按 RM-D284 问所有者）。之后屋面（有衬面时是衬面）落到上一层完成地面的线，就是净高 0 m 的等高线：作为 `headroom` 叠加层的一条等高线画出，带标签，只在选用时画（RM-D188 已允许，关闭时逐字节不变）；不作为默认的房间边线。(2) 房间轮廓仍由作者写，不随屋面自动变。`describe --facts headroom` 给出每个房间 0 m 线的坐标；房间伸到 0 m 线以外超过 1 mm（屋面下没有净高的地面）时报一条警告，附可机器应用的 fix 把房间边改到这条线上，坐标向房间内取整到整毫米，fix 之后再跑 `lint` 不再报（测试里跑一遍 fix 再 lint）；作者不用自己算 1552/5448，屋面改了会再报。这是从声明数据读出的分析结果，同楼梯净空规则（`src/lint/rules/stairs.ts`），不是出图选项。(3) 一层的外墙两端都落在下层屋面的 0 m 线上时，`W_EXTERIOR_RING_OPEN` 视为由屋面围合，不再报；面积仍按作者写的房间与外墙轮廓算，默认的 `describe()` 面积不随屋面变（按净高分段的面积与 WoFlV 计入面积照 RM-D189，只在显式分析选项下由 `describe()` 给出）。证明：#1733 两个例子：开叠加层时有 0 m 线、关时逐字节不变；房间写成真实大小时不报、写成下层外墙大小时报一条并且 fix 后阁楼约 33.2 m²；第二个例子不再报 `W_EXTERIOR_RING_OPEN`；语料的 `describe()`/`lint()` 不动。3D 一侧见 RM9.77 的 #1731 补充。

<a id="rm9-200"></a>
### RM9.200 · 没有衬面的房间挨着有衬面的房间时不报（#1370 反馈第 3 点） — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：诊断。观察：`--overlay headroom` 开启时，同一层只声明了主屋面，翼部房间既不画线也不报 `W_HEADROOM_NOT_DRAWN`，看上去像全高；WoFlV 表倒是用 `(c)` 标了它。要做：同一层有声明的屋面而某房间 `no-lining` 时，按 RM-D242 只在选项开启时报一条带房间与原因的 `W_HEADROOM_NOT_DRAWN`；关闭时诊断不变，`describe()`/`lint()` 不受影响。证明：报告人的主屋加翼部例子报一条；没有屋面的语料不多报。

<a id="rm9-201"></a>
### RM9.201 · 有家具的房间里净高线标签丢失或压字（#1370 反馈第 4 点） — `todo` · 1 日 · opus · 依赖无

车道：本地核心。类别：出图。观察：找不到空位时线不带 "2.00 m" 标签（报告人上层三间带 2.00 m 线的房间都如此）；"1.00 m" 会落在门扇上；线会穿过房间名。要做：沿线取候选位，避开家具、门扇与房间名；都不行时改用引线或在房外标，不能悄悄不标（不行就报，措辞与 `W_LABEL_LIMIT` 一致）。只在选项开启时变化；关闭时字节不变。证明：报告人的带家具上层例子，每条线都有标签且不压门扇、房间名；植入"丢标签"会红。

<a id="rm9-202"></a>
### RM9.202 · 屋面输入的两处便利（#1370 反馈第 5 点） — `todo` · 设计 0.5 日 · opus · 依赖 RM9.72；语法归所有者

车道：本地核心。类别：语言形式（先出稿）。观察：(a) `roof overhang … wall <id>` 要一圈闭合的墙；外墙厚度不同（400、415、420 mm）只能写成几道墙，作者得重画成一圈；(b) 作者在房间里量得到的是 Abseite 墙处的净高（1.25 m），不是外墙处，`ceiling 308` 得自己反算。要做：设计稿给两处的写法（如多道墙围成的环；在离外墙某距离处给净高），写清与现有子句的关系、字节恒等与 spec 字节。语法与字节问所有者。证明：报告人的例子不用重画外墙、不用手算 308，结果与原写法逐字节相同。**12-17 报告人更正：** 他家没有 Abseite，膝墙就是外墙（内面净高 1.34 m），(b) 对他已不需要；本卡先只做 (a)，(b) 停放，有用户带来同类需求再议。

<a id="rm9-203"></a>
### RM9.203 · MCP `compile` 一次只能要一个 overlay（#1718 评审） — `todo` · 0.5 日 · sonnet · 依赖 #1718

车道：云 M（动 `packages/mcp*/`）。类别：MCP 与 CLI 对齐。观察：#1718 之后 CLI 的 `--overlay` 可以列多个；MCP `compile` 的 `overlay` 仍是单值枚举（`packages/mcp/src/tools.ts`），改它的类型算破坏性变更。另：`--view` 拒绝 `--overlay` 时原样回显用户写的值，措辞漏了 `woflv`（`src/cli/io.ts`）。要做：加一个可选的 `overlays` 数组参数（只增不改），两者都给时以拒绝作答；重生成能力清单（`gen:mcp-capabilities`）；`--view` 的拒绝回显解析后的名字并列全三种。证明：工具带 `overlays: ["headroom","woflv"]` 的 SVG 与 CLI 的列表写法逐字节相同；生成后无漂移。

<a id="rm9-204"></a>
### RM9.204 · 维护者 spec PR：屋面坡面、双扇推拉门、屋面窗的 spec 文字与已批删减 — `todo` · 0.5–1 日 · opus · 依赖 RM-D247、RM-D248、RM-D249（都已批）

车道：本地核心，排最前（RM-D287）。类别：spec 字节。观察：RM9.140、RM9.144、RM9.146 的设计稿都写"先由维护者合 spec 文字与删减"，#1608 与 #1603 已公开这样说；这张 PR 没做，#1657（RM9.140，gerontec）在等它，屋面窗的贡献 PR 也开不了。要做：照三份设计稿的原文加 `edges`、`slide both`、`roof_window` 的 spec 行，并只用已批的删减 C1、C2、C3、C6a–c（`design/roof-window.md` 按卡序量得余 13 个码元）；不改已批的语法与删减；spec 加了尚未实现的形式时，`test/spec-forms.test.ts` 的处理照设计稿。证明：`spec.llm.md` 渲染量不超上限，按卡序的余量与设计稿的测量一致；语料字节不变。合并后在 #1603、#1605、#1608 各留一次言。

<a id="rm9-205"></a>
### RM9.205 · 完整展示基于 ArchLang 的外部包与工具（RM-D288） — `doing` · 1–1.5 日 · opus · 依赖无

车道：本地文档（不碰核心车道的文件）。类别：公开入口。观察：只有 `archlang-mep` 列在 README、文档站 /extend 与 `llms.txt`；`gerontec/archlang-section`（Python 剖面、楼梯检查，MIT，只在 GitHub）、`archlang-roof`（木屋架、光伏排布，gerontec；npm 上只有 `0.0.0-stage`，源在 archlang-section 的 `roof/`）、`@webwriter/floor-plan`（WebWriter 的平面编辑组件，MIT，npm 1.0.1）都没列。AI 读仓库也找不到它们。要做：(1) 逐个核对许可、维护者、最近更新、README 的独立声明、所依赖的 ArchLang 版本；(2) 收录条件改成两层（RM-D288），写在语言参考 § Community packages；(3) 文档站 /extend 与 README 各加一张醒目的表（名称、作者、做什么、安装或链接、许可、标注），`llms.txt` 与 `archlang context` 能读到的一处列出，再给一个由单一来源生成的机器可读清单（如 `community.json`；生成器从清单派生各处，不重打）；(4) 演练场或文档站首页给一个入口。木屋架照 RM-D245 不进核心，此处只链接。不写"首个/唯一"，不写对方没说过的功能。证明：生成后无漂移；每条都带独立标注；`docs:build` 通过；链接全部可达。

已做（第 1、2 步与第 3 步的表和 JSON）：单一来源 `site-shared/community.json`（官方 6 项、社区 4 项，社区每条带作者与层级），`npm run gen:doors` 写进 README、`docs-site/extend.md`、`llms.txt` 的 `community` 标记块，并输出 `docs-site/public/community.json`（`https://archlang.uk/community.json`）；`test/site-community.test.ts` 钉住。语言参考 § Community packages 改两层：`package`（npm，原条件）与 `tool`（公开仓库 + OSI 许可，由我们的列表写独立标注）。`@webwriter/floor-plan` 虽在 npm，README 没写独立声明，故列为 `tool`（RM-D288 补充）。入口：文档站导航与侧栏原已链到 /extend。余项：第 3 步 `archlang context` 能读到的一处（核心输出与 spec 字节，先问所有者）；第 4 步演练场或文档站首页的入口（导航已链 /extend，不算）。

<a id="rm9-206"></a>
### RM9.206 · 3D 网格：部分在上层楼板下的墙不截短，与楼板重叠（DS12 评审） — `todo` · 1 日 · opus · 依赖无

车道：本地（3D 包，`packages/archlang-3d/`）。类别：3D 几何。观察：楼层接缝（`packages/archlang-3d/src/mesh/build.ts`，`stops-under-slab-above`）只在墙的整个平面（墙体各片与开洞）都落在上层楼板内（`coveredBy`）时，把墙截到楼板底；部分在楼板下的墙保持全高，伸进上层楼板 `[上层标高 − 200 mm, 上层标高]`，两个实体重叠。复现：语料 `examples/garden-house.arch` 一层 `shell`、`examples/hillside-villa.arch` 一层 `shell`，墙高 3000 mm，楼板底 2800 mm，未截、未入台账；`hillside-villa` 一层 `w_wing_n`、`w_wing_s`、`w_util` 也超过楼板底且未截，各有 1–2 个顶点在上层轮廓内，先量是否真有重叠。要做：把墙按上层楼板（减去空洞）切成在板下与不在板下两部分，板下部分截到楼板底，其余保持原高；台账写明截短的是哪一段；开洞的处理照现有 `head-at-slab-above`。不许：改 Scene3D；为对上固定哈希而改别的几何。证明：这几道墙与上层楼板的体积交为 0（可用逐壳的包围盒与截面面积测）；其余方案的 Mesh3D 与 GLB 摘要逐字节不变；`garden-house`、`hillside-villa` 的 Mesh3D 摘要会动，PR 与提交里逐节点写明原因（laneway 不在其中，固定哈希不动）；`gen:3d-assets -- --videos`。

<a id="rm9-210"></a>
### RM9.210 · #1370 报告人的实测剖面入库作测试样本 — `todo` · 0.5 日 · opus · 依赖无

车道：本地核心。类别：测试样本。观察：SunboX 12-17 在 #1370 贴了起居室改造前后的剖面和一房间方案源码（level 1 现状、level 2 改造；`roof overhang 400 wall … rise up pitch 37 eaves 1250 ceiling 1340 flat 2240`），并同意作测试样本，条件是写明高度来自照片。宽、深、墙厚是首层卷尺实测；高度、坡度与平顶起点是按房间宽度从七张照片算出的（膝墙 ±5 cm，坡度 ±1°，2.00 m 线 ±7 cm）。他手算与 `describe --facts woflv` 一致：现状 25.38 / 3.56 / 0.00 m²，计入 27.16 m²；改造 17.86 / 3.56 / 0.00 m²，计入 19.64 m²；2.00 m 线距外墙内面 0.876 m。要做：源码原样入 `test/fixtures/`（文件头写出处的 issue 评论链接、"heights from photos" 与各项误差），加一条测试钉住这四组数与 2.00 m 线位置（值取自报告人的手算，不取编译器输出）；按 `.claude/rules/core-compiler.md`，新夹具要加进每条枚举语料的定律，并处理 tiling 探针的层数。证明：去掉衬面或改坡度，测试会红；语料其余字节不变。

<a id="rm9-207"></a>
### RM9.207 · 双坡屋面两侧不同的值与山墙挑出 `verge`（#1732，SunboX） — `todo` · 设计 1 日 · opus · 依赖 RM9.72、RM9.204；语法按 RM-D292、RM-D295（受托），spec 字节只靠删减腾

车道：本地核心。类别：语言形式（先出稿）。观察：`roof overhang … ridge x|y` 两侧共用檐高、坡度与衬面；一侧有斜顶棚、一侧平顶棚的房间只能写成 `rise up`，室内对了，屋面却成了单坡（RM9.76、RM9.77 读坡面时会看到单坡）；两个 `roof polygon … rise` 各写一侧又不收 `ceiling`（`E_ROOF_CEILING`）。`overhang` 只有一个数，檐口与山墙挑出不同（约 0.40 / 0.50 m）写不出。要做：设计稿比较报告人的写法（方向词 `up|down|left|right` 之后的值覆盖该侧，`verge` 为山墙挑出；屋脊由两面相交得出，不另给位置；`ceiling` 等于 `flat` 表示该侧无斜顶棚）与其他写法（如 `roof polygon` 收 `ceiling`），写清与 RM9.78 `edges` 不等坡的分工、关闭时的字节恒等、spec 字节从哪里腾。先做每侧衬面，再做 `verge`，可分两步落地。**RM-D295 定：** 采用报告人的写法（`roof overhang … ridge x|y` 之后，方向词 `up|down|left|right` 后的 `pitch`/`eaves`/`ceiling` 覆盖该侧；`verge <mm>` 为山墙挑出，不写时等于 `overhang`；方向词只收与屋脊垂直的两侧，`ridge x` 收 `up|down`、`ridge y` 收 `left|right`，其他报一个新的目录内 `E_` 编码；`verge` 与 RM9.204 的 `edges` 边类型指同一种边，两者分别只出现在 `roof overhang` 与 `roof polygon`，不会在一句里同时出现，spec 用一行说明两处）；不让 `roof polygon` 收 `ceiling`（轮廓不再跟墙）。非矩形轮廓的不等坡仍走 RM9.78 的 `edges`，稿里写明同一个屋面不会有两种写法给出不同结果。spec 字节在 RM9.204 之后量，只靠可证明是重复的删减腾（RM-D206），不抬上限；删减不够就停下问所有者。稿里若发现这写法有实质问题（歧义、与已有子句冲突），改写法前问所有者。证明：#1732 的例子 1–2 m 带为 7.53 m²，屋面为两坡、屋脊离南面 3.85 m、高 4.15 m；不写方向词与 `verge` 的语料逐字节不变。

<a id="rm9-208"></a>
### RM9.208 · 同一圈墙上两个互相矛盾的屋面不报（#1732 复现） — `todo` · 0.5–1 日 · opus · 依赖 RM9.72

车道：本地核心。类别：诊断。观察：在 #1732 的例子里把屋面写成 `roof overhang 400 wall main ridge x pitch 37 eaves 1250` 与 `roof overhang 400 wall main rise up pitch 37 eaves 1250 ceiling 1340 flat 2240` 两句，`archlang lint` 报 `✓ ok`；两组坡面在同一处给出不同高度。要做：同一楼层两个 `roof overhang … wall <id>` 指向同一道墙（或两个屋面的外轮廓相同）、且坡面高度在任何一处不同时，报一条带两个屋面 id 的警告。只是轮廓部分重叠的屋面（主屋与翼部）不报，那是 RM9.78 的组合屋面（新编码进诊断目录；措辞写明哪一个用于净高）。不许：动没有重叠屋面的语料的 `describe()`/`lint()`；把有意的组合屋面（翼部与主屋只在交接处相接、RM9.78 的谷线）误报。证明：上述两句报一条；语料与 #1370、#1733 的主屋加翼部例子不多报；植入"只比外框不比高度"会红。
