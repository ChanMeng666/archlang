# 恢复点：公开示例与 3D 预览重做

新会话从这里开始读：先读本文，再读 [`README.md`](README.md)（§1 裁定、§4a 全部问题卡、§4b 排期）。动手前用 `gh pr list`、`git log origin/main` 核对状态，本文写完后状态可能已经变了。全部开发排期的总恢复点仍是 [`../product-roadmap/handoff.md`](../product-roadmap/handoff.md)，那里有一行指向本文。

## 1. 现在在哪

| 部分 | 状态 |
|---|---|
| 去掉 3D 的接触阴影（所有者的第一个要求） | 已做（SR0，#1118），已随 core 1.70.0、archlang-3d 0.11.0 发布 |
| 展示集 `examples/showcase/` 的 13 个方案 | 已写完并进仓库：/examples、playground、覆盖测试（SR2，#1123） |
| 展示集的 3D 资源 | 13 个方案都有海报、平面 PNG、GLB（#1125、#1128、#1130） |
| 两个方案的展示限制 | 都已解除：`library-pavilion` 有 3D（SR8.1，#1130），`kit-of-parts` 能在 playground 打开（SR8.2，#1131） |
| §4a 的产品问题卡 | 已修：SR7.1、SR7.2、SR7.8、SR7.27–SR7.29、SR7.4、SR7.32、SR7.34、SR7.35、SR7.37、SR7.38、SR7.41、SR7.54（见 §2） |
| 公开页面换成新方案（SR4） | SR4a 已做（#1155）：首页、/3d 次序、/examples 样式卡、README 与 npm、VS Code 的 README；SR4c 第 1 部分已做（#1159：playground 默认 riverside-house、"从这里开始" first-room、首屏框住图本身、图面上限 8,192 px）；SR4c 第 2 部分已做（#1171：首页卡片只画图本身、三条守卫、嵌入示例改用 first-room）；SR4b 已做（#1175：/gallery 的 11 个方案用最新版重写）。SR4 完成 |
| 展示仓库 `archlang-showcase`（SR5） | 没开始 |
| 两个站逐页检查（SR6） | 没开始 |

首页、/3d、README 与两个包的 README 已换成展示集（#1155）。playground 默认方案已换成 riverside-house（#1159）。**还在用旧图的：** /showcase（SR5）、/examples 与 /3d 里展示集之后的旧方案。

## 2. 已合并的 PR

| PR | 卡 | 内容 |
|---|---|---|
| #1117、#1119、#1122、#1132 | 规划 | 计划、裁定 SR-D4/D5、问题卡与排期、状态更新 |
| #1118 | SR0 | 删掉接触阴影 |
| #1120 | SR0b | `glazed_sliding` 在 3D 里画成框里的玻璃 |
| #1121 | SR-D5 | 发版 core 1.70.0、archlang-3d 0.11.0、archlang-mcp 0.2.55、VS Code 0.56.4 |
| #1123 | SR2 | 展示集进仓库、/examples、playground，覆盖测试 `test/showcase-coverage.test.ts` |
| #1125 | SR2b | `compile(…, { drawingOnly: true })`；缩略图上限 16,384 B（SR-D7） |
| #1128 | SR2b、SR7.54 | 12 个方案的 3D 资源（SR-D8 调高预算）；city-apartment 屏风方向 |
| #1130 | SR8.1、SR7.27–29 | 圆形房间与弧边房间在 3D 里共用折点；圆形房间里的挑空 |
| #1131 | SR8.2、SR7.41 | playground 用虚拟 World 打开带 `import` 的方案 |
| #1134 | SR7.35、SR7.8 | lint 认得岛台自带的水槽或灶台；新警告 `W_SEAT_DRAWN_TWICE` |
| #1135 | SR7.37 | 地面图案在文字下留白（逐图案的 `<mask>`，id 按图区分，有数量上限）；门窗编号气泡填底色；SR-D9 |
| #1136 | SR7.32 | `status new` 的墙画成实心；方形 T 接头由贯通的墙拥有；DXF 保留材料填充 |
| #1138 | SR7.1、SR7.38 | `dims auto` 的尺寸链贴着建筑，不再按室外地面外移；`walls` 模式每个立面一条链；没有链的立面上墙厚写在墙外 |
| #1175 | SR4b | /gallery 的 11 个方案由一个 Claude Opus 5.5 会话只凭需求重写，各跑一次 `archlang finish`；页面只写能核实的来源（同一会话动笔前复制并渲染过旧方案、与旧方案零重合、与 `examples/` 恰有两行重合，由测试钉住）；family-of-four 在 CI 后改过一次、revision 的第一版不公开，都写明；首页首屏标签与 `/index.md` 注明 `finish` 补全 |
| #1171 | SR4c 第 2 部分 | 首页画廊、3D 栏、"Exact."卡、"改一个数"对图与 city-apartment 栏只画图本身（`/home/<name>.drawing.svg`，按首页实际引用生成 8 个）；首屏方案数 49，与 playground 同源，两边不一致时构建失败；首页命令示例的数字由测试对 `describe --json` 核对；README 每格链接须打开图上的方案；网页组件 README、嵌入页、代理页的示例改用 first-room（不带 `paper`） |
| #1159 | SR4c 第 1 部分 | playground 打开 riverside-house，"从这里开始"打开 first-room；静态首屏接受多层方案与带 `paper` 的方案；带 `paper` 的方案首屏框住 `drawingOnly` 的范围（FIT 仍是整张图纸）；分享链接按源码指纹认出展示方案；事实行一行；图面最长边上限 8,192 px（WebKit 在 CI 上因 29,700 × 42,000 px 的图层内存耗尽） |
| #1155 | SR4a | 首页 3D 栏换成 riverside-house，三张"为什么用它"卡换成 garden-cottage、row-houses（`HOUSES=4` 的影响）、去掉窗的 first-room，画廊换成 6 个展示方案，"读得懂自己的方案"一栏换成 city-apartment；/3d 展示方案在前；/examples 底部换成 drafting-sheets 的 6 个主题；README 与 MCP、VS Code 的 README 换成展示方案（随下次发版发出） |
| #1152 | §3.2、SR7.73 | 展示集改回正常写法：`riverside-house` 的厨房用 `island`（灶台在岛台北端，两张凳子在南半段，墙边留水槽），`KNOWN_GAPS` 删掉 `family:island`；17 张躺椅加 `rotate 90`（展示集与顶层 garden-house、hillside-villa）；riverside 的尺寸注释与 library-pavilion 的挑空注释按现状改正 |
| #1149 | SR7.4 | 新的目录标记 `low`（bench、radiator、sideboard、console_table、dresser，3D 高度都低于挂墙电视下沿 940 mm，由 3D 包的守卫测试核对）：挂墙 `tv` 在这些矮件上方不再报 `W_FURNITURE_OVERLAP`；`tv` 在 `tv_unit` 上方仍报，提示柜子已画了电视；`repair` 的挪动与 lint 用同一个判断（`collidesInPlan`），不再把沙发推离地毯 |
| #1145 | SR7.34、SR-D10 | 普通 `legend` 只列地面与墙的填充、拆除与新建墙、窗的种类与推拉玻璃门，家具不进；`legend all` 保留原来的全部行（逐字节律 `test/legend-all-byte-identity.test.ts`）；`finish` 只在图例有行可画时才加 `legend`；铁律加 SR-D10 的图纸适配例外 |
| #1141 | SR7.2 | 场地红线只画在画地面的楼层（有 `fence` 或除 `balcony` 外的 `outdoor`）；没有这样的楼层时画在最低层。上层图纸不再有空的场地框；尺寸检查按本层画出的内容量 |

**1.71.0 已发版**（#1177，tag `v1.71.0`）：core 1.71.0、archlang-3d 0.11.1、archlang-mcp 0.2.56、arch-plan 0.1.3、VS Code 0.57.0（Marketplace 与 Open VSX）、ClawHub 技能 1.71.0；见 §3.8。发版的总规则见`docs/agents/iron-laws.md` § Owner policies）。

## 3. 剩下的任务（按这个顺序）

### 3.1 B 波（已做完）

SR7.2（#1141）、SR7.34（#1145）、SR7.4（#1149）都已合并。下面三条留作记录。

SR7.2 已做（#1141）。纸张与比例仍是整套共用的，所以上层图纸的建筑四周仍有留白（框没了，页面没填满）；按本层另取图纸或比例归 RM9.34 的图纸排版。

1. ~~**SR7.2 上层图纸的框。**~~ 已做（#1141）。 多层方案的上层（L2）图纸沿用底层的场地框，虚线框里什么都没有，页面六成空白。证据：`riverside-house` 的 L2 页。目标：上层图纸按本层的内容取框与版面（场地只在底层画，或上层只画建筑），不空出大片白。它是绘图改动：`describe()`/`lint()` 不能动（绘图层 lint 规则除外，要逐条说明错在方案还是渲染器），单层方案 SVG 逐字节不变。
2. ~~**SR7.34 图例只列必要项。**~~ 已做（#1145）。 `legend` 把用到的每一种家具都列进去（约 40 行），占去半张图；改造图真正要讲的状态图例只占三行。证据：`renovation.arch`、`drafting-sheets`。先看 `legend` 现在列什么、语言有没有按类挑选的写法，再定：默认只列墙材料、状态、地面图案这类图面上要解释的符号，家具不进（或有显式选项才进）。改默认会动所有带 `legend` 的方案，逐条记理由。
3. ~~**SR7.4 电视与电视柜。**~~ 已做（#1149）。卡的原话不准：`tv_unit` 的符号自己就画了一台电视，复现里的 `tv` 叠在上面是真的画了两台，所以这一对仍然报警；修的是挂墙 `tv` 在矮柜上方。 挂墙的 `tv` 装在 `tv_unit` 上方，报 `W_FURNITURE_OVERLAP`，最常见的客厅布置过不了 lint。复现：`furniture tv_unit against r.left offset 2200 size 1800x450` 加 `furniture tv against r.left offset 2200 size 1400x100`。修法方向：挂墙件（`tv`、`wall_art`、`wall_ac` 等有"装在墙上、离地"的家族）与落地柜可以在平面上叠放；按 `new-lint-rule` 技能改规则，lint 的变化要有测试。

### 3.2 B 波之后，把展示集改回正常写法（已做，#1152；`dims auto` 一条仍等 SR7.71、SR7.74）

- **岛台：** SR7.35 已修，但还没有展示方案用 `island`（覆盖测试 `KNOWN_GAPS` 里的 `family:island`）。在一个厨房合适的方案里（`city-apartment` 或 `riverside-house`）用上 `island`，从 `KNOWN_GAPS` 删掉这一条。
- **`dims auto`：** SR7.1 修好了尺寸链的位置，但展示方案仍是手写尺寸。#1138 的执行者试过：9 个方案改成 `dims auto all` 后报 `W_ANNOTATION_OVERLAP`（链上的数字压在车、露台椅、树上），courtyard-home 还多 9 条 `W_OPENING_NOT_DIMENSIONED`。要先做 SR7.71 与 SR7.74（链的数字与线压到剖切符号、室外标签、室外家具，lint 不报或只报一半），再逐个方案判断。`riverside-house` 源码第 60–61 行说"每种 `dims auto` 模式都把链放到整个场地之外"，#1138 之后已经不对，改它会动它的钉子，随 SR4 一起改。
- **躺椅：** `sun_lounger` 在 `riverside-house`、`garden-cottage`、`drafting-sheets` 各变体里写成长×窄却没写 `rotate 90`，靠垫画反了（SR7.73，顶层语料的 `garden-house`、`hillside-villa` 也一样）。展示集里的这几处随本节一起改，顶层语料的两处按理由重取钉子。
- **`library-pavilion`：** 源码第 258–260 行说圆形房间里的挑空在 3D 里切错，SR8.1 后已不成立，随 SR4 改掉（会动它在逐文件摘要里的行，理由照记）。

### 3.3 SR4：换公开面（拆成 SR4a、SR4c、SR4b）

- **SR4a 已做（#1155）。** 评审余项转入 SR4c。执行者为绕开 README 的生成文件钩子用了脚本；正当的做法是 `ARCHLANG_ALLOW_GENERATED_EDIT=1`（`.claude/rules/generated-artifacts.md`），以后的简报写明。
- **SR4c 第 1 部分已做（#1159）：** playground 的静态首屏接受多层方案与带 `paper` 的方案，默认方案 riverside-house、"从这里开始" first-room，首屏框住图本身。
- **SR4c 第 2 部分已做（#1171）。** README 的展示图仍是整张图纸（`examples/showcase/<plan>.svg` 必须等于 `arch compile` 的输出）；README 换成只画图的图（改名 `<plan>.drawing.svg`）与 `llms.txt` 第 45 行的旧示例，要在用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动的会话里改（卡 SR4c.6）。3D 包 README 的 laneway-house 路径等发版后（已发布的核心没有 showcase 目录）。原清单：首页与 README 的卡片图改用 `drawingOnly`（整张 A3 里图太小、半张是表格，SR4a 后首页画廊的图从约 595 KB 涨到 896 KB）；`docs-site/index.md` 里手写的 city-apartment 数字由构建或测试核对；README 平面格的链接与图对上；首屏"N 个示例方案"的数与页面一致；3D 包、网页组件、嵌入页、代理页、`llms.txt` 里仍指向 laneway-house、studio 的代码示例。
- **SR4b 已做（#1175）。** 两轮评审都查到来源说法写过头（"没看过旧方案"无法证实；"与示例零重合"其实有两行），都改成可核实的写法并用测试钉住。以后凡是公开页面写"代理如何写成"，执行者开工前不要复制或渲染旧方案，要做前后对比就在另一个会话里做。

原清单：

全部改指向 `examples/showcase/`：
- 首页：`HomeGallery.vue`、`SameSource.vue` 的 `HOME_3D_PLAN`（换成 `riverside-house`）、`SheetGrid`（用 `drafting-sheets` 的主题变体）、`WhyCards`、首屏图；
- /3d 页的首图；/examples 已在 SR2 换好，核对一遍；
- playground 的默认方案（`riverside-house`）与"从这里开始"（`first-room`）；
- README 的图表与 `#z=` 链接（`scripts/gen-permalink.mjs`；`test/readme-permalink.test.ts`、`test/readme-3d.test.ts` 守着）；
- `packages/mcp/README.md`、`editors/vscode/README.md` 的图（这两个随包发布，改了要在下次发版时带上）；
- `/gallery` 的代理画廊：`docs/gallery/*.arch` 按原题目用最新版重写（这个目录没有逐字节钉子）。

验收：两个站构建后，所有公开图片都出自展示集或新写的画廊方案；`docs:build`、e2e（CI）绿。

### 3.4 SR5：展示仓库 `ChanMeng666/archlang-showcase`（公开仓库）

按 SR-D4：
- 依赖 `@chanmeng666/archlang` 升到最新发布版（现在 `^1.55.0`）；
- 保留并用最新版重画 `villa-rotonda`、`railroad-apartment`、`tweet-house`，每个补 3D 海报；
- 退役 8 个影视、游戏复刻（bag-end、dunder-mifflin、dust2、evergreen-terrace、friends-apartments、mccallister-house、skeld、west-wing）：从公开画廊撤下，留在 git 历史里；
- 新增原创方案与公有领域的历史建筑（先列候选、逐个用 `arch-author` 写、协调者逐张看图）；
- 重跑仓库的 `render`、`overlay`、`social`、`preview3d`、`gallery` 脚本；
- 把 `docs-site/public/showcase/*.png` 与 `docs/showcase.md` 的 `#z=` 同步回本仓（今天是手工逐字节复制的，顺手加一个同步脚本）。

### 3.5 SR6：两个站逐页检查

在浏览器里打开 archlang.uk 与 playground.archlang.uk 的每一个公开页面，截图，记下排版、文案、过时的图、死链；一条问题一张卡，只修代码能证明的问题。SR4、SR5 之后做。

### 3.6 SR2c：展示集补上还没用到的三样

自动扶梯（`escalator`，要放在层高合理的方案里，`library-pavilion` 的 3.5 m 层高不行）、房间地面 `paving` 与 `deck`、墙材料 `none`；做完从 `KNOWN_GAPS` 删掉对应条目。可以和 §3.2 的岛台合成一个 PR。

### 3.7 D 波：P2、P3 卡

清单与证据在 `README.md` §4a，次序在 §4b。P2 一张卡一个 PR；P3 小卡可以几张拼一个 PR。动 MCP 的卡（SR7.58）要锁步升 MCP 的版本，等发版。§4a 的卡号有空缺（没有 SR7.13、SR7.26、SR7.31、SR7.50–SR7.52），不是漏卡。

### 3.8 发版（1.71.0 已做）

- 版本号 PR #1177（archlang-3d 按它自己的惯例只升补丁：0.11.1；arch-plan 因清洗表加了 `<mask>` 升 0.1.3）。tag 前在主检出跑完 release-check 第 6 项：核心与 MCP 构建、VS Code 构建与 62 个测试、lockstep 与 version-identity、3D 的 notices、`check:3d`、两次 `prove:pack`（npm 最新核心与下限 1.61.0）。
- `v1.71.0` 的 release.yml 全绿；npm 四个包、jsDelivr、GitHub Release（带 MCPB）、MCP 注册表 0.2.56、线上 `arch-plan.js` 的 `@prod` 用例都核对过。
- 还没做完：OpenAI 插件目录的 1.71.0 草稿已上传，等技能扫描后"Submit for review"与"Publish"（浏览器在该页三次卡死，停下）；Docker MCP Catalog 的 `source.commit` 跟进 PR 等所有者决定；ArchCanvas 升到 1.71.0 是另一个决定。

原来的安排：

**所有者 2026-12-04 已同意发这一版，时机选的是"B 波与 SR4 之后"**（不是"B 波做完就发"，也不是"现在就发"）：SR7.4、展示集改回正常写法、SR4 都合并后，发 core minor（有新的 lint 警告与绘图变化；SR7.34 新增 `legend all`），archlang-3d、MCP、VS Code 跟着，npm 与 VS Code 的 README 带上 SR4 的新图。按 `.claude/commands/release-check.md` 全程走，tag 前的证明在版本号 PR 的分支头上跑完。这个同意只管这一版。ArchCanvas 升级到新版本是另一个决定。

## 4. 做法（这个计划里验证过的）

- **一张卡一个执行者、一个 PR。** 执行者（`executor-senior` 子代理）在独立工作树里做；协调者不写代码，只看图、派评审、合并。重任务一次一个。
- **绘图改动的证据：**
  - 全语料对比：在 `main` 的归档与分支上对全部约 1,026 个方案（`examples/`、`docs/` 里的方案块、测试夹具）各算 SVG、`describe()`、`lint()`（默认与 accessibility-advisory 两个档）、`compile().diagnostics` 的哈希，列出动了的；先植入一个已知改动证明对比会失败。
  - 换回证明（swap-back）：把改动的源文件换回 `main` 的版本，被重新取的钉子必须全部回到旧值。
  - 每一行重新取的钉子（digest、golden、快照、示例 SVG、3D 平面 PNG）都在行旁写理由；不为变绿去认可 golden。
- **本地只跑 `npm run check:quick`（加文档时 `npm run docs:build`）。** 钩子挡住 vitest；逐字节律的钉子用 `npm run digest:preview` 看。其余交给 CI。
- **`gen:3d-assets` 要用工作树自己的编译器：** 工作树的 `node_modules` 通常是指向主检出的链接，主检出的构建可能是旧的。生成前把 `@chanmeng666/archlang` 指向工作树（临时链接，用完删掉），否则会生成错的平面 PNG。
- **评审：** 每个代码 PR 一次全新上下文的红队评审，最多两轮；第二轮之后的修改由协调者用评审者的探针亲自核对，余项开卡。
- **合并：** `gh pr merge N --merge --match-head-commit <完整 SHA>`；PR 落后时 `npm run sync:main -- --push`（只 merge，不 rebase，不用 `git stash`）。合并后删工作树前先拆掉 `node_modules` 的链接。
- **子代理会无声地停下：** 用量上限、网络错误、后台监视进程死掉都会让执行者停在"等待"。超过半小时没有消息就用 `ListAgents` 看它还在不在，用 `gh pr view` 看 PR 的真实状态；停了就用 SendMessage 唤回，唤不回就接手它的分支。
- **预算只能由所有者调高**（SR-D6…SR-D9 都是所有者对那一次的选择）。`BUDGET.planPng` 现在是 1,300,000 B，GLB 2,000,000 B，缩略图 16,384 B。

## 5. 裁定

SR-D1…SR-D10 在 `README.md` §1。其中 SR-D4（展示仓库换成原创与公有领域题材）、SR-D5（发 1.70.0）是所有者那一次交给协调者决定的；SR-D6…SR-D9 是所有者自己的选择，每一条都只管那一次，不是长期委托。SR-D10 是所有者改的铁律，长期有效，文字在 `docs/agents/iron-laws.md`。
