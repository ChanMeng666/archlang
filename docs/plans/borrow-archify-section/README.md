# 借鉴计划：从 archify 与 archlang-section 学什么（BW 卡）

**状态：** 只做了规划，代码零改动；§5 的四问已裁定（RM-D119…RM-D122，`../product-roadmap/rulings.md` §6.50）。规划于 2026-12-02，基线 `main@a35c42a5`（core 1.69.0，以 `npm view` 为准）。
排期不在这里：唯一排期仍是 `docs/plans/product-roadmap/v3.md` §3。本文的卡全部 `todo`、**未排期**，等所有者排。

**一句话：** archlang-section 是一位真实用户在 ArchLang 输出之上补出来的下游工具。它用注释指令补齐了核心缺的数据，所以它的每条 `# @…` 指令都是一张"上游该给的事实"卡。archify 是同类"代理生成 + 编译器校验"产品里分发最成功的一个（README 自报 skills.sh 130K+ 安装）。值得借的是它的**交付闭环**：一条命令过完所有门，输出带哈希回执，安装有自检，有升级提醒。它的渲染器、视频与代码分析和平面图无关，不借。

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
| `# @stair tr goings 9 1` | 每段梯段的踏步数 | 没有。踢面数由下游自己推 |

README "Limits" 写明：**authored `wall` 语句读不到**，只能从 `walls from rooms` 的厚度自己重建墙。这正是没开工的 RM7.2（`design/walls-facts.md` 第 95 行把 archlang-section 列为可能的读者）。

另外两样下游自己补的东西：
- `arch_export.py`：一次导出所有层的 SVG/PNG/PDF/DXF 加所有剖面；每张图底部印**生成它的那条命令**（"created by: <command> → <sheet>"），打印件能说明怎么重建。
- `stair_check.py`：踢面 ≤ 180 且全等、2h + a 在 590–650、扇步内侧最小踏步 ≥ 100。`docs/analysis.md:1725-1735` 已写明这类规则留在下游，因为要引一个规范数字。

**新开的 #1106（gerontec，2026-12-01，OPEN）：** 坡地车库。要地形（点高程 / TIN）、挡土墙、部分埋地的层、测量员 DXF 导入、地理参照与旋转的指北。issue 里写 "`north` only accepts up/down/left/right"。**这句不对**：`NorthDir` 已有 `{ deg }`（`src/ast.ts:48`），`north 15` 能编译（2026-12-02 实测）。但 spec 第 54 行只写了四个词。所以这是文档缺口，不是功能缺口。

### 1.2 archify（tt-a1i，Apache-2.0，v3.3.3）

代理技能，从 JSON IR 生成十类图的离线交互 HTML。与本仓同构的部分：

| archify 的做法 | 出处 | ArchLang 今天 |
|---|---|---|
| **`finalize` 一条命令**：validate → deliver → strict check → 真浏览器检查，停在第一道没过的门，stdout 只给一个紧凑 JSON 摘要，完整回执另存为 `<stem>.finalize.json` | `archify/SKILL.md` 第 4 步；`references/delivery-contract.md:289-299` | 循环分散在 `compile`/`validate --strict`/`lint`/`finish` 几个命令里；RM9.43 要加 `compile --strict` |
| **回执带哈希**：输入规格与产物各自的 SHA-256 和字节数；先写同目录快照，全部检查过了才替换目标（原子输出） | `delivery-contract.md:278` | `compile` 直接写文件，没有回执 |
| **升级提醒**：回执里带一个有界、可缓存、离线也不阻塞的 `update` 块；技能在最终回复里提一次；snooze/ignore 只在用户要求时做；发布说明当不可信数据 | `references/update-awareness.md` | 没有。技能与 CLI 的版本错位只能靠人发现（RM9.51 实测到插件版本漂移） |
| **`llms.txt` 的"Install for the user"**：先 `--list` 发现，确认范围（全局/项目、哪个代理），保留冲突文件，最后跑 `doctor` 自检，按目标逐个报告 | `archify/llms.txt` | 本仓 `llms.txt` 有入口列表，但没有给代理的安装步骤，也没有 `doctor` |
| **每次请求一个输出目录** `.archify/<type>-<slug>-<ts>/`，候选与产物放一起，修复时复用 | `SKILL.md` 开头 | 技能没约定，产物散落在工作目录 |
| **`guide "<scenario>"`** 把场景路由到图类型 | `SKILL.md` Type router | `new` 只出模板，路由写在技能文字里 |
| **archify-pr**：读真实 diff，出**带变更标记的合并超集视图**，`pr attach` 贴到 PR；"只说改了什么，不打分" | `references/pr-review.md` | 有 `impact`（改一个数），没有两版平面的对比图 |
| **离线交互 HTML** 是默认交付物；"静态含义必须完整，交互只是增强"；导出干净 | `PRODUCT.md` Design Principles 4–5 | 有 `arch-plan.standalone.js` web component，没有"一个文件发给别人"的输出 |
| 每类规格有 `--check` 生成校验；`check:release-identity` 核对各处版本号一致 | `archify/package.json` scripts | 有 `check:drift`；版本号散在插件、技能 ZIP、VS Code、MCP `server.json` 等处，RM9.51 实测到漂移 |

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
spec 第 54 行补上方位角写法与 `northQuarterTurns` 的取整规则（先读 `src/algebra/d4.ts` 确认，不凭本文）。#1106 的回复已于 2026-12-02 经所有者批准发出（RM-D121），回复里说了"we will fix that"，所以本卡先做。
门：`spec.llm.md` 长度上限照旧；`docs:build`。

**BW2 · `llms.txt` 加"Install for the user"段** — 0.5 日 · sonnet · 软依赖 BW6
照 archify 的结构写：先确认范围，`npx -y skills add ChanMeng666/archlang --list` 发现，保留冲突文件，装完自检（BW6 合并前用 `archlang --version` 加一次 `validate` 冒烟）。`llms.txt` 是生成物的话，改生成器（`gen:*`），不手改。
门：drift 绿；docs 的 SEO 用词律。

**BW3 · 技能约定每次请求一个输出目录** — 0.5 日 · sonnet
`skills/archlang*/SKILL.md`：新请求放到 `.archlang/<slug>-<YYYYMMDD-HHMMSS>/`，里面是源文件、产物、回执（BW5），修复时复用同一目录。技能 ZIP 与插件副本若是生成的，走生成器。
门：技能字节上限；`check:quick`。

**BW4 · 文档："写给下游读者"一页，并更新 `docs/analysis.md` 的下游段** — 0.5 日 · sonnet
把 archlang-section 用到的事实对上今天的原生写法：`section` 标记、`level … slab … clear`、`describe().sections`、`heights`。示例从 `examples/` 里取，不编数字。要不要主动去 gerontec/archlang-section 开 issue 或 PR 帮他迁移，属于对外动作，归所有者（§5 Q3）。
门：`docs:build`。

### 波次 B · 交付闭环（借 archify）

**BW5 · `archlang deliver`：一条命令，带哈希回执** — 2.5 日 · opus · 与 RM9.43 合做或先后做
`deliver plan.arch -o <dir> [--format svg,pdf,dxf] [--strict] --json`：
解析 → 解析错就停 → `validate --strict`（警告是否算失败，看 RM9.43 的所有者裁定）→ 每一层、每种格式写到同目录临时名 → 全部成功才改名到位 → 打回执。
回执写在 `<stem>.receipt.json`，包含：CLI 版本，源文件 SHA-256 与字节数，每个产物的路径、SHA-256、字节，过了哪几道门，诊断计数。stdout 只给紧凑摘要。
`compile()` 不动；回执与原子写都在 `src/cli/`。新命令要在每个列出命令的地方登记（用 `new-cli-flag` 一类的登记清单；manifest、`--help`、`docs/cli.md`、MCP 是否跟进单独写明）。
门：一条字节恒等测试（同输入两次 `deliver`，回执除路径外逐字相同）；失败时目标文件不被改动的测试。

**BW6 · `archlang doctor`** — 1 日 · sonnet
只读自检：Node 版本；可选依赖（pdfkit、`@resvg/resvg-js`）在不在；装了的技能/插件声明的版本与 CLI 版本是否一致；`--mcp` 时探一次托管 MCP。每项 ok/warn/fail 带修法。不装、不改任何东西。
门：`check:quick`；输出进 manifest。

**BW7 · 回执里的升级提醒（opt-out，离线不阻塞）** — 1.5 日 · opus · 依赖 BW5 · **先要所有者裁定（§5 Q1）**
照 archify：有界超时、结果缓存（放用户缓存目录，不放项目里）、离线或失败时静默；`ARCHLANG_NO_UPDATE_CHECK=1` 关掉；CI 环境默认关。技能在最终回复里最多提一次，给出 CHANGELOG 链接，不自动升级。发布说明当不可信数据。
这是 CLI 第一次主动联网，所以先要所有者说可以。

**BW8 · 版本一致性检查（release identity）** — 1 日 · sonnet
一个脚本列出每一个写了版本号的表面（根 `package.json`、各 workspace、Claude 插件清单、技能 ZIP、`editors/vscode`、MCP `server.json`、`llms.txt` 等），断言它们与源头一致，或在声明的规则内（例如 3D 包自有版本）。接进 `check:drift` 或 `release-check.md`。动手前先读 RM9.51 证据里的漂移清单，表面以实际找到的为准。
门：在一个故意错开的版本上变红。

**BW9 · 图纸上的生成命令戳（opt-in）** — 1 日 · opus
借 `arch_export.py` 的页脚：`compile|deliver --stamp` 在图框下沿印一行 `archlang <version> · <源文件名> · sha256:<前 12 位>`。命令行与时间都不进图：时间破坏确定性，绝对路径泄露本机路径。核心只收一个由 CLI 传入的字符串，走已有的 `sheet text` 或 `World` 缝，不新开 I/O。不加 `--stamp` 时字节不变。
门：字节恒等律；DXF 是否跟进单独定。

### 波次 C · 给下游的事实（借 archlang-section 的注释指令）

**BW10 · RM7.2 `describe --facts walls` 提前** — 按 RM7.2 原估 · opus
不新开卡，只建议把 RM7.2 排前：它直接消掉 archlang-section 的头号限制（authored 墙读不到）。设计稿已有。

**BW11 · `datum` 与 `ground`：两个只进 `describe()` 的数** — 1.5 日 · opus · 先出设计稿
`datum level <n>`：哪一层的完成面是 ±0（默认最低层，与今天的累加一致，所以不写就字节不变）。
`site … ground <mm>`：一个常数的室外地坪，相对 datum。
两者都只进 `describe().heights`，核心不画。这一张是 #1106 地形的第一步，也就是"常数地坪"；点高程与 TIN 是 BW15。
门：字节恒等律；先在 #1106 或 #544 征求 gerontec 对拼写的意见（对外，§5 Q3）。

**BW12 · 楼板分层的设计稿（不写代码）** — 0.5 日 · opus
回答 `slab-and-section.md` 留下的问题：一个总数够不够？证据是 archlang-section 的 `@floor` 用到了逐层材料、OK RFB（结构层顶）和按材料的填充。候选有三种：(a) `slab <mm> finish <mm>`；(b) `slab { <material> <mm> … }`，材料词沿用 `wall material` 的封闭集合；(c) 保持一个数，分层留在下游。每种都要说清字节恒等、spec 增量和 3D（RM6.1b）怎么读。推荐和理由写进稿，由所有者定。

**BW13 · 楼梯踢面/踏步事实** — 1.5 日 · opus
在 `describe().verticals[]` 加上派生值：层高、踢面数、踢面高、每段梯段的踏步数，以及每个扇步在行走线上的内外踏步宽。可以加一个 `risers <n>` 子句，覆盖默认推导（对应 `@stair goings`）。规则不进核心：2h + a 和扇步内侧最小值要规范数字，按 `analysis.md` 的立场留在下游。下游 `stair_check.py` 能直接读这些数，不必再算一遍。
门：字节恒等（不写 `risers` 时默认 `describe` 不变，或这些字段只在 opt-in 的 `--facts stairs` 里出现，设计时二选一）。

**BW14 · 剖面车道重新排期的建议** — 0 日（只写建议）
DS12（Scene3D 补缺）→ RM6.1b（3D 读 slab）→ DS13（Band Envelope `archlang3d section`）→ DS15（楼梯进剖面）。这条车道在等"有没有人要剖面"的证据。archlang-section 加 #1106 就是证据：真实用户，真实房子，跑了一个月。验收夹具用 `haus_winders.arch`，前提是作者同意（§5 Q3）。排期由所有者定。

### 波次 D · 大件，先出设计稿

**BW15 · 地形与挡土墙（#1106）设计稿** — 2 日 · opus · 依赖 BW11
`site ground (x,y,z) …` 点高程，Delaunay 用整数/有理数精确实现，或只收作者给的三角网（量级：#1106 的样例约 270 个 3DFACE）。`describe()` 报每面墙两端的地面高、埋深、哪面墙挡土，挖填方暂不报（要体积就要实体模型）。`wall … retaining` 写成显式标记还是从地形推导，在稿里对比。画什么：挡土一侧的土壤填充算平面图元素，可以画；高度不画。步数预算与 `MODEL_RANGE_MM` 要先算清楚。

**BW16 · `archlang import --from dxf`（测量图子集）设计稿** — 2 日 · opus · 依赖 BW15
只收场地图需要的部分：闭合的宗地多段线 → `site boundary`；建筑外轮廓 → `wall … status existing`；`3DFACE` 与点高程块 → 地形；图层名做参数。其余报 `W_IMPORT_DROPPED`（与 OpenPlan3D 导入同一套）。地理参照写成一行原点（E/N）加旋转，配合 `north <deg>`（BW1）。手写 ASCII DXF 读取器，零依赖。用 #1106 附的匿名 gist 做夹具前，先问作者（§5 Q3）。

**BW17 · `archlang diff`：两版平面的变更图** — 3 日 · opus · 依赖 RM9.46
借 archify-pr 的"合并超集 + 变更标记"：一张 SVG，新增、删除、移动的房间、墙、门窗用颜色和图例标出，加上结构化的面积增减（复用 RM9.46）。用途是 `.arch` 的 PR 审阅、改造前后对照，以及 ArchCanvas 的交付层。它是新输出，不改 `compile` 的图，所以"绘图改动不动 describe/lint"这条不受影响。GitHub Action 贴评论属于以后的事。

**BW18 · 单文件离线 HTML 交付物（设计稿）** — 1.5 日 · opus
借 archify 的"一个文件就能看、能交"：`deliver -f html` 内联 SVG、层切换、悬停房间显示面积（取自 `describe`）、检查结果列表、嵌入的源码。零网络请求，字节确定。静态 SVG 本身含义完整，交互只做增强。复用 `arch-plan.standalone.js`，不另写查看器。先出稿，因为它是新的公开输出格式，要所有者点头（§5 Q2）。

---

## 4. 建议顺序

1. 波次 A（BW1–BW4）随时可做，互不依赖，适合穿插在 v3 的卡之间。
2. BW5 与 RM9.43 一起设计，因为两张卡都在回答"警告算不算失败"。然后做 BW6、BW8。BW7 等所有者裁定。
3. BW10 提前做 RM7.2；BW11、BW13 先给 gerontec 看拼写。BW12 只出稿。
4. 波次 D 全部先出稿，等所有者看过再排。

## 5. 要所有者先定的事

1. **Q1：CLI 能不能主动联网查新版本**（BW7）？默认开、可关；还是默认关？
2. **Q2：单文件 HTML 交付物**（BW18）算不算新的公开输出格式，进不进核心 CLI？
3. **Q3：要不要主动联系 gerontec**：在 #1106 回复（含 `north <deg>` 的更正），请他看 BW11 与 BW13 的拼写，问 `haus_winders.arch` 与 DXF gist 能否作夹具，以及要不要帮他迁移到原生 `section`/`slab`。这些都是以本仓名义的对外发言。
4. **Q4：排期**。这些卡进不进 v3 §3，排在哪里？尤其是 BW14（剖面车道提前）和 BW10（RM7.2 提前）。

### 5.1 裁定（RM-D119…RM-D122，2026-12-02，受托；只此一次，不是常设委托）

- **Q1 → 否。** CLI 不主动联网。BW7 改成显式的 `archlang doctor --check-updates`，只有用户自己调用时才联网，再加上技能里的本地版本比对（技能声明的版本对 `archlang --version`）。理由：CLI 跑在 CI、沙箱和代理里，静默联网有超时、隐私和确定性上的代价；`npx -y` 本来就取最新版。
- **Q2 → 暂缓。** BW18 不进核心 CLI，也不出稿。2026-12-21 读需求证据时，如果用户要"能发给别人看的一个文件"，再出稿。BW5 的回执先做。
- **Q3 → 是，只发一条。** 在 #1106 回复一次：致谢，更正 `north <deg>`，指出原生 `section`/`slab`/`clear` 已有，请他看 BW11 与 BW13 的拼写，问两个文件能否作测试样例。不承诺日期，不主动给他的仓库发 PR。措辞经所有者看过再发。
- **Q4 → 排期：**
  1. 现在就可以穿插做：BW1（先于回复合并或同时合并）、BW3、BW4、BW2。
  2. BW5 并入 RM9.43；BW8 与 RM9.51 一起做。两张原卡都是 P1。
  3. RM7.2 提前，排在当前 P1 卡之后、RM9.6 的 CV 队列之前。BW11、BW13 等 gerontec 回复后再定拼写；他两周不回，就按设计稿的默认做。
  4. 剖面车道（DS12/DS13/DS15）**不提前**：要 10 天以上，而下游已经能画剖面。先把事实给齐（BW10/11/13），收到他的反馈后再评。
  5. BW15–BW17 只出设计稿，排在以上各项之后；BW12 同样只出稿。

## 6. 落库

本文、`rulings.md` §6.50、`docs/backlog.md` 的计划索引行与 `product-roadmap/handoff.md` §2 的一条记录同一个 docs PR 落库。卡进 v3 §3 之前，排期仍以 v3 为准。
