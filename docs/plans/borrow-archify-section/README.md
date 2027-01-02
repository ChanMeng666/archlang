# 借鉴计划：从 archify 与 archlang-section 学什么（BW 卡）

**状态：** 只做了规划，代码零改动；§5 的四问已裁定（RM-D119…RM-D122，`../product-roadmap/rulings.md` §6.50）。规划于 2026-12-02，基线 `main@a35c42a5`（core 1.69.0，以 `npm view` 为准）。
排期不在这里：唯一排期仍是 `docs/plans/product-roadmap/v3.md` §3，BW 卡已按 RM-D123 排进去。

**卡的状态：** BW1 `doing`（#1108）；BW1 `done`（#1108）；BW2 `done`（`llms-install.md` 的技能安装一节，`llms.txt` 指向它）；BW3 `done`，不改：`archlang-brief-to-plan` 的 Scope 已规定只写一个平面文件、图纸在旁边、同名先问，另设隐藏目录反而与它冲突；BW4 `done`，缩小为 `docs/analysis.md` 的一张表（读哪个键、多层读 `levels[]`），不另开页面，表里的键用 CLI 在测试平面上逐个核对过，没有取 `examples/` 的数字；BW8 `done`（#1110）（只新增 `package-lock.json` 工作区条目对各 `package.json` 的核对：`scripts/check-version-identity.ts` + `test/version-identity.test.ts`，其余各对已有测试覆盖，表在脚本头注释）；BW13 `done`（#1156，`describe --facts stairs`）；BW11 `done`（#1158，`datum level <n>` 与 `site { … ground <mm> }`，设计记在 BW11 卡末）；BW19 `done`（#1163）、BW20 `done`（#1164），由 RM-D144、RM-D145 裁定（`../product-roadmap/rulings.md` §6.57）；BW21 `todo`（RM-D146）；BW15 设计稿 `done`（[`terrain-and-retaining.md`](../product-roadmap/design/terrain-and-retaining.md)，RM-D204），四问已答（RM-D205…RM-D208），实现卡按 RM-D209 进阶段 4 的空档；其余 `todo`，或照 §5.1 并入、撤销、暂缓。排期以 RM-D123 为准，它取代 RM-D122 里的先后。

**一句话：** archlang-section 是一位真实用户在 ArchLang 输出之上补出来的下游工具。它用注释指令补齐了核心缺的数据，所以它的每条 `# @…` 指令都是一张"上游该给的事实"卡。archify 是同类的"代理生成 + 编译器校验"产品，README 徽章自报 skills.sh 安装 130K+。值得借的是它的**交付闭环**：一条命令过完所有门，输出带哈希回执，安装有自检，有升级提醒。它的渲染器、视频与代码分析和平面图无关，不借。

**评审后的更正（第 1 轮红队）：** 初稿把两件下游缺口当成了核心缺口（作者墙、踢面数），又把两张已有的卡（`arch diff`、`arch doctor`）当成了新卡。下面各节已改；裁定见 `rulings.md` §6.50。

**只借思路，不搬代码。** archify 是 Apache-2.0，archlang-section 是 MIT 的 Python；核心零运行时依赖（AGENTS.md）。任何一行都不复制。

---

## 1. 证据（只写读过的）

### 1.1 archlang-section（gerontec，MIT，pin `^1.60.0`，末次提交 2026-11-13）

它读 `describe --json` 与 `compile -f json`（`arch_section.py:60-89`），输出 SVG/PNG/DXF 剖面。核心没有的数据全部写在 `.arch` 注释里（README "Directives" 表）：

| 指令 | 含义 | 核心今天 |
|---|---|---|
| `# @section A x=4300 look east` | 剖切线 | **已有**：`section A (x,y)->(x,y) look east`（RM6.1，#721）。下游没迁移 |
| `# @floor 0 Fliesen:15 Estrich:65 … Stahlbeton:180 Putz:15` | 楼板**分层**构造，带材料；画 OK FFB 与 OK RFB（结构层顶） | 只有一个总数 `slab <mm>`。设计稿 `design/slab-and-section.md` 预留了"一个数不够就加 `finish <mm>`" |
| `# @datum 0` | 哪一层的完成面是 ±0,00 | 没有。`heights.elevation` 从最低层累加（spec 第 95 行），有地下室时 ±0 落在地下室 |
| `# @ground -300` | 室外地坪 | 没有（#1106 要的是整片地形） |
| `# @stairwell closed` | 剖到的楼梯上方留板 | 没有（`void` 是另一回事） |
| `# @stair tr goings 9 1` | 每段梯段的踏步数 | 核心已经按每 280 mm 一个踏步画梯段，`W_STAIR_RISER_TOO_HIGH` 按画出的踏步数检查踢面（`drawnRisers`，`src/lint/rules/stairs.ts`）；`W_STAIR_TOO_STEEP` 不数画出的踏步（`src/error-catalog/vertical.ts`）。这些数都没进 `describe()` |

README "Limits" 写明：**authored `wall` 语句读不到**，只能从 `walls from rooms` 的厚度自己重建墙。这是**下游的缺口，不是核心的**：作者墙已在 Plan JSON 的 `walls[]` 里（`src/plan-json/types.ts`；`design/walls-facts.md` 第 48 行），而它本来就读 `compile -f json`。`walls from rooms` 推导出的各段墙才是 RM7.2 要给的。

另外两样下游自己补的东西：
- `arch_export.py`：一次导出所有层的 SVG/PNG/PDF/DXF 加所有剖面；每张图底部印**生成它的那条命令**（"created by: <command> → <sheet>"），打印件能说明怎么重建。
- `stair_check.py`：踢面数默认按每级不超过 180 mm 取；告警的是扇步区不够长、内侧踏步不足 100 mm、2h + a 不在 590–650。`docs/analysis.md:1725-1735` 写明内侧最小踏步这一条留在下游，因为它要引一个规范数字。

**新开的 #1106（gerontec，2026-12-01，OPEN）：** 坡地车库。要地形（点高程 / TIN）、挡土墙、部分埋地的层、测量员 DXF 导入、地理参照与旋转的指北。issue 里写 "`north` only accepts up/down/left/right"。**这句不对**：`NorthDir` 已有 `{ deg }`（`src/ast.ts:48`），`north 15` 能编译（2026-12-02 实测）。但 spec 第 54 行只写了四个词。所以这是文档缺口，不是功能缺口。

### 1.2 archify（tt-a1i，Apache-2.0，读的是 v3.3.3）

代理技能，从 JSON IR 生成十类图的离线交互 HTML。与本仓同构的部分：

| archify 的做法 | 出处 | ArchLang 今天 |
|---|---|---|
| **`finalize` 一条命令**：validate → deliver → strict check → 真浏览器检查，停在第一道没过的门，stdout 只给一个紧凑 JSON 摘要，完整回执另存为 `<stem>.finalize.json` | `archify/SKILL.md` 第 4 步；`references/delivery-contract.md:289-299` | 循环分散在 `compile`/`validate --strict`/`lint`/`finish` 几个命令里；RM9.43 要加 `compile --strict` |
| **回执带哈希**：输入规格与产物各自的 SHA-256 和字节数；先写同目录快照，全部检查过了才替换目标（原子输出） | `delivery-contract.md:278` | `compile` 直接写文件，没有回执 |
| **升级提醒**：回执里带一个有界、可缓存、离线也不阻塞的 `update` 块；技能在最终回复里提一次；snooze/ignore 只在用户要求时做；发布说明当不可信数据 | `references/update-awareness.md` | 没有。唯一会联网的 CLI 动作是显式的 `--install`（`src/cli/serialize.ts`） |
| **`llms.txt` 的"Install for the user"**：先 `--list` 发现，确认范围（全局/项目、哪个代理），保留冲突文件，最后跑 `doctor` 自检，按目标逐个报告 | `archify/llms.txt` | `llms.txt` 只列入口；`llms-install.md` 有 MCP 服务器的安装步骤，没有技能的，也没有装完自检；`arch doctor` 是已有的卡 U.15（RM5.2） |
| **每次请求一个输出目录** `.archify/<type>-<slug>-<ts>/`，候选与产物放一起，修复时复用 | `SKILL.md` 开头 | 技能没约定，产物散落在工作目录 |
| **`guide "<scenario>"`** 把场景路由到图类型 | `SKILL.md` Type router | `new` 只出模板，路由写在技能文字里 |
| **archify-pr**：读真实 diff，出**带变更标记的合并超集视图**，`pr attach` 贴到 PR；"只说改了什么，不打分" | `references/pr-review.md` | 有 `impact`，并导出了 `diffPlans`；`arch diff` 是已有的卡 RM2.2（U.14），它明令"不给 diff 配色主题" |
| **离线交互 HTML** 是默认交付物；"静态含义必须完整，交互只是增强"；导出干净 | `PRODUCT.md` Design Principles 4–5 | 有 `arch-plan.standalone.js` web component，没有"一个文件发给别人"的输出 |
| 每类规格有 `--check` 生成校验；`check:release-identity` 核对各处版本号一致 | `archify/package.json` scripts | 有 `check:drift`；版本号散在插件、技能 ZIP、VS Code、MCP `server.json` 等处，没有一处断言它们一致（RM9.51 实测到的是 `docs/seo.md` 里写死的旧版本号） |

**不借：** Story / 1080p 视频（要浏览器与编码器依赖，影片另有仓库）；Code Analysis；品牌图标库；四语 README（是增长侧的决定，不是工程卡）；archify 的 proactive explainer 模式（不请自来地出页面，和我们"代理只做被要求的事"相反）。

---

## 2. 原则（照搬铁律，只列本计划会碰到的）

1. 新形式都是加法，带字节恒等律：不用它的计划，SVG、`describe()`、`lint()` 字节不变。
2. 高度一笔不画。地坪、楼板分层、datum 只进 `describe()`；剖面只在 `packages/archlang-3d`。
3. 网络、时间、文件系统只在 `src/cli.ts` + `src/cli/`；`compile()` 不认识回执、不认识升级检查。
4. 代码规则引规范数字要有 `[V]`（读过原文）。读不到原文的规则留在下游，或进 advisory profile。
5. 下游工具是读者，不是依赖。不为某一个下游改默认输出。

---

## 3. 卡片

估时是单人日，`±50%`。门禁：本地只跑 `npm run check:quick`，改 docs 加 `npm run docs:build`。其余交给 CI。

### 波次 A · 只改文字（便宜，互不依赖）

**BW1 · spec 写明 `north <deg>`，并在 #1106 更正** — 0.5 日 · sonnet
spec 第 54 行补上方位角写法与 `northQuarterTurns` 的取整规则（先读 `src/algebra/d4.ts` 确认，不凭本文）。#1106 的回复已发（RM-D121），回复里说了 "we will fix that"，所以本卡排第一。
门：`spec.llm.md` 长度上限照旧；`docs:build`。

**BW2 · 给代理的技能安装步骤** — 0.5 日 · sonnet · 软依赖 U.15
扩写已有的 `llms-install.md`（今天只讲 MCP 服务器），`llms.txt` 指向它。照 archify 的结构写：先确认范围，`npx -y skills add ChanMeng666/archlang --list` 发现，保留冲突文件，装完自检（U.15 的 `doctor` 落地前，用 `archlang --version` 加一次 `validate` 冒烟）。`llms.txt` 是生成物的话，改生成器（`gen:*`），不手改。
门：drift 绿；docs 的 SEO 用词律。

**BW3 · 技能约定每次请求一个输出目录** — 0.5 日 · sonnet
`skills/archlang*/SKILL.md`：新请求放到 `.archlang/<slug>-<YYYYMMDD-HHMMSS>/`，里面是源文件、产物、回执（BW5），修复时复用同一目录。技能 ZIP 与插件副本若是生成的，走生成器。
门：技能字节上限；`check:quick`。

**BW4 · 文档："写给下游读者"一页，并更新 `docs/analysis.md` 的下游段** — 0.5 日 · sonnet
把 archlang-section 用到的事实对上今天的原生写法：`section` 标记、`level … slab … clear`、`describe().sections`、`heights`，以及作者墙在 `compile -f json` 的 Plan JSON `walls[]` 里。示例从 `examples/` 里取，不编数字。要不要主动去 gerontec/archlang-section 开 issue 或 PR 帮他迁移，属于对外动作，归所有者（§5 Q3）。
门：`docs:build`。

### 波次 B · 交付闭环（借 archify）

**BW5 · `archlang deliver`：一条命令，带哈希回执** — 2.5 日 · opus · 依赖无（`--strict` 复用已有的 `validate --strict` 语义，不改 `compile` 的默认，所以不等 RM9.43 的所有者问题；RM9.43 落地后两者共用一处实现）
`deliver plan.arch -o <dir> [--format svg,pdf,dxf] [--strict] --json`：
解析 → 解析错就停 → `validate --strict`（警告是否算失败，看 RM9.43 的所有者裁定）→ 每一层、每种格式写到同目录临时名 → 全部成功才改名到位 → 打回执。
回执写在 `<stem>.receipt.json`，包含：CLI 版本，源文件 SHA-256 与字节数，每个产物的路径、SHA-256、字节，过了哪几道门，诊断计数。stdout 只给紧凑摘要。
`compile()` 不动；回执与原子写都在 `src/cli/`。新命令要在每个列出命令的地方登记（用 `new-cli-flag` 一类的登记清单；manifest、`--help`、`docs/cli.md`、MCP 是否跟进单独写明）。
门：一条字节恒等测试（同输入两次 `deliver`，回执除路径外逐字相同）；失败时目标文件不被改动的测试。

**BW6 · （并入 U.15 / RM5.2）** — `arch doctor` 已经是卡 U.15，排在 RM5.2。本计划只给它加一项：技能或插件声明的版本对 CLI 版本的本地比对。

**BW7 · （并入 U.15，RM-D119）** — 不做自动的升级检查。`doctor --check-updates` 只在用户自己调用时查一次 npm 上的最新版本，有超时，离线时报 "unknown" 而不报错；发布说明当不可信数据。这样 CLI 会联网的动作仍然都是显式的（与 `--install` 同类）。

**BW8 · 版本一致性检查（release identity）** — 1 日 · sonnet
独立的卡（不并入纯文档的 RM9.51）。一个脚本列出每一个写了版本号的表面（根 `package.json`、各 workspace、Claude 插件清单、技能 ZIP、`editors/vscode`、MCP `server.json`、`llms.txt` 等），断言它们与源头一致，或在声明的规则内（例如 3D 包自有版本）。接进 `check:drift` 或 `release-check.md`。表面以实际找到的为准。
门：在一个故意错开的版本上变红。

**BW9 · 图纸上的生成命令戳（opt-in）** — 1 日 · opus
借 `arch_export.py` 的页脚：`compile|deliver --stamp` 在图框下沿印一行 `archlang <version> · <源文件名> · sha256:<前 12 位>`。命令行与时间都不进图：时间破坏确定性，绝对路径泄露本机路径。这要一处新的接口：`sheet text` 只能改写内置文字，不收自由文字。核心只收 CLI 传入的一个字符串（编译选项，不是新语法），不新开 I/O。不加 `--stamp` 时字节不变。
门：字节恒等律；DXF 是否跟进单独定。

### 波次 C · 给下游的事实（借 archlang-section 的注释指令）

**BW10 · RM7.2 不提前（RM-D122 更正）** — 0 日
作者墙已在 Plan JSON `walls[]`；archlang-section 缺的是去读它，这一条写进 BW4 的文档（见 BW4）。RM7.2 给的是 `walls from rooms` 推导出的各段墙，archlang-section 今天自己重建它们，所以 RM7.2 对它有用，但不是急需。RM7.2 还依赖 CRF1。它留在 v3 原来的位置。

**BW11 · `datum` 与 `ground`：两个只进 `describe()` 的数** — 1.5 日 · opus · 先出设计稿
`datum level <n>`：哪一层的完成面是 ±0（默认最低层，与今天的累加一致，所以不写就字节不变）。
`site … ground <mm>`：一个常数的室外地坪，相对 datum。
两者都只进 `describe().heights`，核心不画。这一张是 #1106 地形的第一步，也就是"常数地坪"；点高程与 TIN 是 BW15。
门：字节恒等律。拼写已问过：gerontec 在 #1106 答“没有偏好，由你们定”，按设计稿的默认拼写做（见 §5 Q3 之后的答复）。

*BW11 设计稿（随实现落库，协调者与代码一并审）：*
1. **拼写与位置。** `datum level <n>`：计划级设置，与 `height` 同列，写在 `level` 块旁边；`<n>` 是整数，可为负，读法同 `level <n>` 的表头。`datum` 是上下文词（同 `sheet text`）：只有后面紧跟 `level` 和数字时才是语句，所以 `let datum = 1`、`room id=datum`、宏调用 `datum()` 照旧。写在 `level`、组件或控制块里时报 `E_PARSE`（"plan-level statement"）。`ground <mm>`：`site { … }` 块的第四个字段（与 `street`、`hemisphere`、`boundary` 同级，顺序不限），带符号的字面数，不收表达式（全计划只有一个，`let` 换不来什么；以后放宽为表达式是向上兼容的）。`site` 仍然必须写 `street`（`E_SITE_NO_STREET` 不变）。
2. **datum 怎么移高程。** 内部的累加不变：每层的 `ResolvedPlan.elevation` 仍从最低层量起（3D 预览与 `--view` 读它，所以二者一字不动）。`describe().heights.elevation` 改为从 datum 层量起：datum 层为 `0`，往上为它与本层之间各层 `storey_height` 之和，往下为负的同一个和（`datum level 1` 时 `level 0` 报 `-storey_height(0)`）。求和顺序与 `elevationOf` 相同，所以 datum 写在最低层时每层的数与不写时逐字节相同。不新增 `datum` 键：报 `0` 的那一层就是 datum（层高恒正，唯一）。
3. **符号约定。** 向上为正。`ground` 相对 datum 层的完成面，通常为负（`ground -450` 即室外地坪在 ±0 以下 450 mm）。
4. **`ground` 每层报什么。** 每一层的 `heights` 块都报同一个 `ground`，紧跟 `elevation`。不报"本层高出地面多少"：那是 `elevation - ground`，消费者自己减。
5. **与 `level 0`、地下室的关系。** 层号只是名字，datum 不看层号是否为 0：不写 `datum` 时 datum 仍是最低层（地下室也算），这就是今天的行为；要让首层为 ±0，写 `datum level 0`，地下室便报负高程。单层计划没有 `level` 块，它的唯一一层就是 datum，所以写 `datum` 报错（见 7）；`ground` 在单层计划里照常报。
6. **不写时 `describe()` 的键。** 两者都不写：一个字节都不动（字节恒等律，`test/datum-ground-byte-identity.test.ts`）。写了其一：像 `slab`/`clear` 一样打开 `heights` 块（即使全计划没写任何 `height`），但不碰 `_heightsAuthored`，所以门窗的 `head`/`sill`、lint、Plan JSON 的 `storey_height` 与工程量都不变。`ground` 键只在写了时出现。图纸、`lint()`、3D 都不读这两个数。
7. **错误。** `E_DATUM_LEVEL`：`datum level <n>` 指向计划没有声明的层（消息列出已有层号），或计划根本没有 `level` 块；span 落在整行 `datum level <n>` 上。`E_GROUND_RANGE`：`|ground|` 超过 100 m（`MAX_HEIGHT`，即 100 000 mm），span 落在 `ground <mm>` 子句上。两者都在解析阶段返回诊断，不抛出；和其他错误一样，编译停在修好之前。重复的 `datum level` 不报错，后写的生效，与 `height` 一致（`site` 是块，重复报 `E_SITE_DUP`；`datum` 是单行设置）。小数层号沿用 `level` 的解析错误。
8. **其他表面。** `fmt` 把 `datum level <n>` 印在 `height` 之后、`north` 之前，把 `ground` 印在 `site` 块最后一行，二次格式化不变。Plan JSON 没有这两个字段：`dropped` 新增 `datum`（全计划一行，`text: "datum level <n>"`）与 `site ground`（`text: "ground <mm>"`）两类。语法 GBNF、`spec.llm.md`、编辑器高亮由生成器从源头生成。

**BW12 · 楼板分层的设计稿（不写代码）** — 0.5 日 · opus · 排进剖面车道，与 RM6.1b 并行（RM-D286）
回答 `slab-and-section.md` 留下的问题：一个总数够不够？证据是 archlang-section 的 `@floor` 用到了逐层材料、OK RFB（结构层顶）和按材料的填充。候选有三种：(a) `slab <mm> finish <mm>`；(b) `slab { <material> <mm> … }`，材料词沿用 `wall material` 的封闭集合；(c) 保持一个数，分层留在下游。每种都要说清字节恒等、spec 增量和 3D（RM6.1b）怎么读。推荐和理由写进稿，由所有者定。

**BW13 · 楼梯踢面/踏步事实** — 1 日 · opus
核心画梯段时已经按每 280 mm 一个踏步排踏步，`W_STAIR_RISER_TOO_HIGH` 用画出的踏步数（`drawnTreads`/`drawnRisers`）检查踢面高。本卡只把这组**已有的**数报进 `describe()`：每段梯段的踏步数、踢面数、踢面高，扇步在行走线上的踏步宽。图、3D 预览、`W_STAIR_RISER_TOO_HIGH` 与 `describe()` 读同一个来源。`W_STAIR_TOO_STEEP` 按规则算最短梯段长，不数画出的踏步，所以它与这些数可以不一致（`vertical.ts` 的例子：2900 mm 的梯段在 2700 mm 层高下画 10 个踏步、11 个约 245 mm 的踢面）；不要写断言两者一致的测试。
**不加** `risers <n>` 一类的覆盖子句：只改 `describe()` 的数会和图上的踏步、lint 的结论、3D 预览矛盾。要让作者定踏步数，就得同时改画法与 lint，那是另一张卡，要先出稿。
内侧最小踏步留在下游（`analysis.md:1729-1731`）；2h + a 同样要引规范数字，本卡也不做。
门：字节恒等。这些字段只在 opt-in 的 `--facts stairs` 里出现（默认 `describe()` 不变；示例里 `two-storey`、`turning-stair` 都写了 `height` 又有楼梯，按 `height` 开闸会动它们的摘要）。

**BW19 · `site` 的字段都可选** — `done`（#1163；RM-D144：至少写一个；朝向由 `street` 或 `hemisphere` 写出）· 0.5 日 · opus
原来 `site` 必须写 `street`，只想写室外地坪或宗地线的作者也得编一个朝向。规则、`describe().site` 的形状、Plan JSON 的处理与门禁都按 `../product-roadmap/rulings.md` §6.57 的 RM-D144。#1106 的作者有测量图，所以这不挡他，但没有朝向的场地是真实情形。

**BW20 · 重复的整图设置给一条 `W_` 警告** — `done`（#1164；RM-D145：`W_SETTING_REPEATED`，后写的照旧生效，`DELETION_IS_THE_FIX` 上限 4 → 5 只为它）· 1 日 · opus · 在 BW19 之后
第二个 `datum` 静默取代第一个，`height`、`north`、`grid`、`paper` 以及 `site` 块里重复的字段也一样（BW11 评审用 CLI 逐个核过）；`datum level 9` 后面再写 `datum level 0` 什么都不报。`E_SITE_DUP` 的理由（静默保留最后一个会藏住作者的错）对这些设置同样成立。范围、诊断目录与门禁按 RM-D145。

**BW21 · 同一个 `theme { }` 或 `style` 块里重复的键** — `todo`（RM-D146）· 0.5 日 · opus · BW20 已合并（#1164），可以开工
BW20 的评审发现：同一块里重复的键一字不报（`theme { wall: "#111111" wall: "#222222" }`、`style wall { stroke: … stroke: … }`，后写的生效），而 BW20 之后 `title { project "A" project "B" }` 会报 `W_SETTING_REPEATED`。RM-D146（`../product-roadmap/rulings.md` §6.57，同一委托）定为也报：同一块里重复的键报 `W_SETTING_REPEATED`（不新开代码，后写的照旧生效）；两个块之间的合并照旧不报。要改的地方：`src/ast.ts` 里 `REPEATED_SETTING_SLOTS` 的说明（今天写着"会合并的键表"不在名单里）；`test/tables/setting-repeats.ts` 里加同一块重复键的行（`theme`/`style` 已有的 `notRepeat` 行测的是两个块之间的合并，照旧保留）；`style <kind> { <prop> }` 的槽位在这个导出、被测试钉住的封闭名单里怎么命名。门禁同 BW20：没有这种重复的图字节不变，语料里有的逐个列出。

**BW14 · 剖面车道重新排期的建议** — 0 日（只写建议） · `done`：所有者按此开工（RM-D286），DS12 已合并（#1724）
DS12（Scene3D 补缺）→ RM6.1b（3D 读 slab）→ DS13（Band Envelope `archlang3d section`）→ DS15（楼梯进剖面）。这条车道在等"有没有人要剖面"的证据。archlang-section 加 #1106 就是证据：真实用户，真实房子，跑了一个月。验收夹具用 `haus_winders.arch`（作者已同意，见 §5 Q3 之后的答复）。排期由所有者定。

### 波次 D · 大件，先出设计稿

**BW15 · 地形与挡土墙（#1106）设计稿** — 2 日 · opus · 依赖 BW11 · `done`：[设计稿](../product-roadmap/design/terrain-and-retaining.md)（RM-D204）；所有者的问题由 RM-D205…RM-D208 回答，实施卡 BW15.1–BW15.5 见设计稿 §9
`site ground (x,y,z) …` 点高程，Delaunay 用整数/有理数精确实现，或只收作者给的三角网（量级：#1106 的样例约 270 个 3DFACE）。`describe()` 报每面墙两端的地面高、埋深、哪面墙挡土，挖填方暂不报（要体积就要实体模型）。`wall … retaining <side>` 只能是作者写的显式标记，**连同土在哪一侧**（例如 `retaining left|right`，按墙的画向），可以画那一侧的土壤填充，因为那是作者写下的平面事实；侧向不写就不画填充（已由 RM-D205 收紧：侧向必填，只写 `retaining` 报错）。**不从地形推导任何画出的东西**：哪面墙埋了多深，只进 `describe()`，与"高度一笔不画"（`docs/agents/iron-laws.md`）一致。步数预算与 `MODEL_RANGE_MM` 要先算清楚。

**BW16 · `archlang import --from dxf`（测量图子集）设计稿** — 2 日 · opus · 依赖 BW15 · [设计稿](../product-roadmap/design/surveyor-dxf-import.md)（RM9.980，草案）

只收场地图需要的部分：闭合的宗地多段线 → `site boundary`；建筑外轮廓 → `wall … status existing`；`3DFACE` 与点高程块 → 地形；图层名做参数。其余报 `W_IMPORT_DROPPED`（与 OpenPlan3D 导入同一套）。地理参照写成一行原点（E/N）加旋转，配合 `north <deg>`（BW1）。手写 ASCII DXF 读取器，零依赖。#1106 附的匿名 gist 可作夹具（作者已同意，见 §5 Q3 之后的答复）。

**设计稿验收。** 用该测量图选两个可独立核对的控制点和一条宗地边，记录源单位、原点、轴向、旋转及允许误差，给出转换后的毫米坐标和边长。按输入实体或块记录已映射、含义待确认和已略过的数量及原因，三类合计能与输入对账。另举一个无单位或图层含义不明的输入，写明需要作者确认的信息。CAD 读回导出图的既有证据另算，接收人在 CAD 里能否继续编辑需要实际接手记录。

**BW17 · （撤销）** — `arch diff` 是已有的卡 RM2.2（U.14，建在导出的 `diffPlans` 上）。RM2.2 明令不给 diff 配色主题，所以 archify-pr 那种带颜色的变更图不借。RM2.2 照原样做。

**BW18 · 单文件离线 HTML 交付物（设计稿）** — 1.5 日 · opus
借 archify 的"一个文件就能看、能交"：`deliver -f html` 内联 SVG、层切换、悬停房间显示面积（取自 `describe`）、检查结果列表、嵌入的源码。零网络请求，字节确定。静态 SVG 本身含义完整，交互只做增强。复用 `arch-plan.standalone.js`，不另写查看器。先出稿，因为它是新的公开输出格式，要所有者点头（§5 Q2）。

---

## 4. 建议顺序

1. 波次 A（BW1–BW4）随时可做，互不依赖，适合穿插在 v3 的卡之间。
2. RM9.43 之后做 BW5，然后做 BW8。
3. BW11、BW13 先给 gerontec 看形状。BW12 只出稿。
4. 波次 D 只出稿，等所有者看过再排（BW17 已撤销，BW18 暂缓）；BW15 的实现卡已由 RM-D209 排进阶段 4 的空档。

## 5. 要所有者先定的事

1. **Q1：CLI 能不能主动联网查新版本**（BW7）？默认开、可关；还是默认关？
2. **Q2：单文件 HTML 交付物**（BW18）算不算新的公开输出格式，进不进核心 CLI？
3. **Q3：要不要主动联系 gerontec**：在 #1106 回复（含 `north <deg>` 的更正），请他看 BW11 与 BW13 的拼写，问 `haus_winders.arch` 与 DXF gist 能否作夹具，以及要不要帮他迁移到原生 `section`/`slab`。这些都是以本仓名义的对外发言。
4. **Q4：排期**。这些卡进不进 v3 §3，排在哪里？尤其是 BW14（剖面车道提前）和 BW10（RM7.2 提前）。

### 5.1 裁定（RM-D119…RM-D122，2026-12-02，受托；只此一次，不是常设委托）

- **Q1 → 否。** CLI 不主动联网。BW7 并入 U.15，做成显式的 `doctor --check-updates`，只在用户自己调用时联网；再加上技能版本对 `archlang --version` 的本地比对。理由：CLI 跑在 CI、沙箱和代理里，静默联网有超时、隐私和确定性上的代价；`npx -y` 本来就取最新版。
- **Q2 → 暂缓。** BW18 不进核心 CLI，也不出稿。2026-12-21 读需求证据时，如果用户要"能发给别人看的一个文件"，再出稿。BW5 的回执先做。
- **Q3 → 是，只发一条（已发）。** 在 #1106 回复一次：致谢，更正 `north <deg>`，指出原生 `section`/`slab`/`clear` 已有，请他看 BW11 与 BW13 的形状，问两个文件能否作测试样例。不承诺日期，不主动给他的仓库发 PR。
- **作者的答复（#1106，2026-12-02）：** 先只给 `describe()` 加事实（`datum` 层、`site` 的常数地坪，再是逐梯段的踏步与踢面）合他的工具；点高程、挡土墙与 DXF 场地导入等设计定了再做。拼写没有偏好，由本仓定。他的所有文件都可以作测试夹具，包括 `haus_winders.arch` 与 gist 里的匿名 DXF（署名，按各自许可）。所以 BW11、BW13 不必再等拼写，按设计稿默认开工；BW16（DXF 场地导入）与 DS13 的夹具前提已满足。不需要再回复：下一条对外消息是 BW11 或 BW13 合并后的交付说明。
- **Q4 → 排期（RM-D122，第 1 轮红队后更正）：**
  1. 随时可以穿插做：BW1 排第一（回复里说了会改 spec），再 BW3、BW4、BW2。
  2. BW5 排在 RM9.43 之后，复用 `compile --strict`；BW8 是独立的卡，不并入纯文档的 RM9.51。BW6、BW7 并入 U.15（RM5.2），BW17 撤销，RM2.2 照原样做。
  3. RM7.2 **不提前**：它对 archlang-section 不是急需（作者墙已在 Plan JSON），而且还依赖 CRF1。
  4. BW11、BW13 等 gerontec 回复后再定形状；两周不回，按设计稿的默认做。
  5. （已由 RM-D286 取代：剖面车道现在开工，BW12 随车道出稿。）剖面车道 DS12/DS13/DS15 **不提前**：要 10 天以上，而下游已经能画剖面。先把事实给齐（BW11、BW13），收到反馈后再评。
  6. BW12、BW15、BW16 只出设计稿，排在以上各项之后；BW18 暂缓（RM-D120）。BW15 的设计稿已提前出（RM-D204），实现卡见 RM-D209。

## 6. 落库

本文、`rulings.md` §6.50、`docs/backlog.md` 的计划索引行与 `product-roadmap/handoff.md` §2 的一条记录同一个 docs PR 落库。卡进 v3 §3 之前，排期仍以 v3 为准。
