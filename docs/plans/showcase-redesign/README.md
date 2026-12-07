# 公开示例与 3D 预览重做计划

所有者的要求（2026-12-02，原话大意）：去掉 3D 预览里每件家具、每段墙脚下的"阴影方框"；两个网站所有公共页面、公开 GitHub 仓库里的所有设计图和 3D 预览，由 Claude Code 调用 ArchLang 最新版及其 CLI 与技能重新设计，更合理、更美观、更专业、更能引起访客试用；修掉其他设计不合理的地方；让访客在示例里看全 ArchLang 的功能、特性、样式和物件。

本文是计划，不是实现。证据是 2026-12-02 在 `main@40e66a97` 上做的一次只读盘点（公开图片、可打开的 `.arch`、钉住示例的测试、功能覆盖、生成器），每条事实都给出处。

## 0. 先读的事实

| 事实 | 出处 |
|---|---|
| "阴影方框"就是 RM8.8 的接触阴影：每件立放家具一圈硬边矩形带，每段墙脚一条带；在 `furnished-flat` 上测得带内像素 226,198,162，地面 233,205,167，四角是直角，外缘是硬边 | `packages/archlang-3d/src/replay/shadows.ts`；`src/replay/mount.ts` 约 L506–575 |
| 加一个顶层 `examples/*.arch` 会动至少十处钉子（各逐字节律的 `BASELINE` 必须等于 `exampleNames()`、`taste-digests` 的全表、`rooms-tiling-probe` 的计数、3D `adapter-corpus` 的 `toBe(38)` 等） | `test/height-byte-identity.test.ts:116`；`test/helpers/rectilinear-rooms-law.ts:25`；`test/taste-digests.test.ts:4955`；`packages/archlang-3d/test/adapter-corpus.test.ts:7` |
| 改一个已有示例会动这个示例在每条律里的行、它的 golden 和快照、README 的 `#z=` 链接；如果改的是 laneway-house，还会动 3D 的网格与 GLB 钉子 | `test/visual.test.ts:41`；`test/snapshot.test.ts:14`；`test/readme-permalink.test.ts`；`packages/archlang-3d/test/pins.ts:57` |
| 第 84–119 个家具家族只准出现在 `examples/showcase/` | `test/helpers/new-families-law.ts:36`；`test/helpers/showcase-plans.ts:13` |
| `examples/showcase/` 现在只有 `garden-courtyard.arch`，它不进 playground，也不进文档站的示例页；`sync-docs.mjs` 只读 `examples/` 顶层 | `docs-site/sync-docs.mjs:269` |
| 公开图片的来源：`gen:example-svgs`（README 与 overview 用的 20 张 SVG）、`gen:3d-assets`（11 个 3D 方案的海报、平面图 PNG、GLB；其中 6 个带 MP4）、`sync-docs.mjs`（/examples、/gallery、首页卡片）、playground 的 `gen-static.mjs`、展示仓库的 `scripts/*.mjs`；`/showcase` 的 11 张 PNG 是手工逐字节复制的 | `scripts/gen-example-svgs.ts:46`；`packages/archlang-3d/scripts/gen-3d-assets.ts:104`；`docs/showcase.md:1` |
| 任何公开方案里都没有出现：`section`、`void … rail`、窗的种类（fixed、casement、tilt、tilt_turn、sliding）、房间地面材料、`glazed_sliding` 门、`post` 围栏、`sand` 与 `soil` 地面、`mono` 与 `dark` 主题、`while`、`keep`/`equal`/`min`/`clear`、梯段的 winders；以下约 20 个家具家族也一个都没出现：wall_ac、condenser、chest_freezer、wine_fridge、display_cabinet、folding_screen、daybed、pool、garden_gate、gazebo、greenhouse、wall_art、climber、bamboo、potted_tree、stepping_stones、filing_cabinet、locker、urinal、fireplace | 盘点 §D；`src/elements/defs.ts:32`；`src/ast.ts:888`、`:963`；`src/grammar/tokens.ts:429`、`:504`；`src/hatches.ts:84`；`src/theme.ts:117` |
| 展示仓库依赖 `@chanmeng666/archlang ^1.55.0`，最新是 1.69.0；它的 11 个方案都是单层 | `archlang-showcase/package.json:22` |
| npm 上的版本：`@chanmeng666/archlang` 1.69.0，`@chanmeng666/archlang-3d` 0.10.0 | 2026-12-02 读 `npm view` |

## 1. 裁定

- **SR-D1（协调者定）：去掉接触阴影，不做"优化"。** 平带烘焙的阴影就算改成圆角、二次衰减，在长方形家具下仍然是一个方框。关掉后画面干净，和描边的制图风格一致。地面平面保留（卡 SR0）。
- **SR-D2（协调者定）：新建一套"展示集"放在 `examples/showcase/`，公开面全部改指向它；顶层 `examples/*.arch` 退回为测试语料，不改。** 理由是 §0 第 2、3、4 行：改顶层示例要动几十个钉子，而且每次重新取钉都容易变成"为了变绿去认可 golden"；`examples/showcase/` 是唯一允许全部 119 个家族出现的目录，而"看全所有物件"正需要这一点。代价是要让 `sync-docs.mjs`、playground、`gen:3d-assets`、`gen:example-svgs` 读这个目录（卡 SR2）。
- **SR-D3（协调者定）：展示集有一条覆盖测试守着。** 新测试断言，展示集合起来用到了 `defs.ts` 的每个元素、全部 `FIXTURE_FAMILIES`、每种门窗、每种 `outdoor`、每种围栏、每种地面与墙材料、每个主题，以及 `level`/flights/winders/`void rail`/`section`/`component`/`place`/`mirror`/`for`/`if`/`import`/关系式/`keep`/`status`。`while` 不在其中：1.69.0 起它报 `W_WHILE_DEPRECATED`，过不了 `--strict`，展示集不写它。以后加一个词而不加展示，CI 就会红。
- **SR-D4（所有者 2026-12-03 交给协调者决定，原话"请你帮我做出最佳决策，然后实施"；这一次的委托，不是长期委托）：展示仓库换成原创与公有领域题材。** 退役 8 个影视、游戏场景的复刻方案（bag-end、dunder-mifflin、dust2、evergreen-terrace、friends-apartments、mccallister-house、skeld、west-wing）：复刻受版权保护的布景不是本计划要的专业形象，dust2 与 skeld 又是现成游戏的关卡布局，不再重画。保留 `villa-rotonda`（帕拉第奥，公有领域）、`railroad-apartment`（通用类型）、`tweet-house`（原创），用最新版重画并补 3D；另加原创方案与公有领域的历史建筑。退役的方案从公开画廊撤下，留在 git 历史里。
- **SR-D5（同一次委托）：发版。** SR0b 合并之后，发核心 1.70.0 与 `@chanmeng666/archlang-3d` 0.11.0（3D 包只随核心的 `v*` tag 发布，`.claude/commands/release-check.md:74`；去掉导出是破坏性改动，0.x 上走 minor）。按 `release-check.md` 全程走，tag 前的证明在版本号 PR 的分支头上跑完。ArchCanvas 升级是另一个决定，不在本计划内。
- **SR-D6（所有者 2026-12-03 原话裁定，只管这一次）：3D 预览旁边那张 2D 平面 PNG 只画图本身。** 不带房间表、图例、注释和标题栏；改 3D 资源生成器，宽度不变。（原话里"`BUDGET.planPng` 仍是 300,000 B，不许调高"这一句已被 SR-D8 取代；只画图本身这一条仍然有效。）做法是核心的 `compile(…, { drawingOnly: true })`（可选项，默认输出逐字节不变），由 `gen:3d-assets` 的 `PLANS` 按行选用，已有方案的 `plan.png` 不动（卡 SR2b）。
- **SR-D7（同一次裁定）：playground 缩略图上限 `THUMB_MAX_BYTES` 从 10,240 B 提到 16,384 B。** 卡 SR2 因缩略图超限留下的四个方案（courtyard-home、library-pavilion、health-centre、row-houses）进 `EXAMPLE_ROWS`，`THUMB_OVER_BUDGET` 清空（卡 SR2b）。
- **SR-D8（所有者 2026-12-03 自己的选择，只管这一次调高）：`BUDGET.planPng` 从 300,000 B 提到 1,250,000 B，GLB 上限从 1,000,000 B 提到 2,000,000 B。** 这样展示集的 12 个方案都有 3D 资源，`library-pavilion` 不在这 12 个里，等 SR8.1 修好再加；3D 旁边的平面 PNG 仍只画图本身（SR-D6），每一行都选用 `drawingOnly`（卡 SR2b）。
- **SR-D10（所有者 2026-12-05 自己的选择，改铁律，长期有效）：图纸适配的结论可以随绘图改动而动。** 绘图改动改变了图纸上画的东西（表格、图例的行数）时，`describe().sheet` 的 `fits`、`drawing_fits`，没写 `scale` 时自动选的比例，以及 `W_SCALE_OVERFLOW`、`W_DRAWING_OVERFLOW` 可以动，与绘图层 lint 规则同理；PR 逐条列出。`scale_auto`、`paper`、`orientation` 与其他模型事实、非绘图层的 lint、其他诊断都不许动。起因是 SR7.34：图例变短后 `test/recovery-corpus/materials.arch` 的 A3 放得下了。文字在 `docs/agents/iron-laws.md`（卡 SR7.34，#1145）。
- **SR-D9（所有者 2026-12-03 自己的选择，只管这一次调高）：`BUDGET.planPng` 从 1,250,000 B 提到 1,300,000 B。** 理由：SR7.37 的文字底衬改成给地面图案加遮罩（每个房间的图案在标签周围挖空）后，`kit-of-parts` 的平面 PNG 变成 1,280,143 B（原来 1,214,172 B），超出 SR-D8 的上限（卡 SR7.37，#1135）。
- **SR-D11（所有者 2026-12-07 交给协调者决定，原话"请你帮我做出最佳决策，按照你的建议实施。"；只管这一次重取，不是长期授权）：为 SR7.1b（并 SR7.1e，#1224）按 `playground/e2e/startup-chunks.baseline.json` 自己的规则重取一次路径上限。** 协调者的建议是：图纸适配修好且不漏报真实超页后，嵌入包实测超出上限，按"实测 × 1.025、进到千位"重取一次。#1224 头 `3f735a99`（并入 main `d765c034`）上实测嵌入路径 315,572 B（上限 315,000 → 324,000 B）、首次使用路径 434,244 B（也超了，上限 434,000 → 446,000 B，同一规则、同一裁定）；编译器路径 329,830 B 没超，不动（早先 `974d048a` 上量的是 315,573 / 434,241 B，算出的上限相同）。按 `docs/agents/iron-laws.md` 的嵌入上限条，调高单独成重取 PR #1232（评审通过，合并 `569733cf`），先于 #1224 合并。评审记下：归给 SR7.1e 页边距规则的约 197 B 是总增长减去实测两段推出来的，不是逐段实测；超出上限的那部分代码没试过更省的写法（PR 正文写明）。
- **SR-D12（所有者 2026-12-07 交给协调者决定，原话"请你帮我做出最佳决策"；只管这一次，不是长期授权）：SR7.74b 的编译器路径上限按同一规则重取一次，不去省字节。** SR7.74b 让编译器块 +937 B（标签放置把尺寸链线当障碍），在 `fee8649f` 上编译器路径 330,019 B，超上限约 19 B。协调者的理由：超出的就是修复本身的成本；从不相干的编译器代码里省 19 B 要动与本卡无关的代码，省完余量近零，下一张绘图卡（SR7.1c、SR7.1a）马上又撞上。做法：#1224 合并后把 SR7.74b 并入 main、在最终头上实测，`compilerPathBudget` = 实测 × 1.025 进到千位；嵌入与首次使用只在仍超时才一并重取。单独成重取 PR（分支 `test/budget-retake-sr-d12`），全新上下文评审后先于 SR7.74b 合并；执行者要先试更省的写法并记下字节数。结果：并入 main（`9cd8ca0d`，编译器路径 329,825 B）后最终头上编译器块 +890 B、编译器路径 330,716 B（CI 量 330,718 B），超 716 B（main 自己也涨了）；330,716 × 1.025 → 339,000 B，余 8,284 B；嵌入与首次使用没超，不动。重取 #1234（合并 `79b1c330`），SR7.74b #1235（合并 `da38d71f`）。更省的写法：两处各省 21 B、44 B，都回不到上限内，没采用。
- **SR-D13（所有者 2026-12-07，看过 SR7.1a 的前后图后定）：studio-office 纸张 A3 → A2；library-pavilion 每张阅读桌 3 把椅子。** 原话："1. studio-office 纸张： 改用 A2 2. library-pavilion 阅读桌：（a） 接受现在每桌 3 把椅子。" A3 上凡带总尺寸的 `dims auto` 写法都报 `W_SCALE_OVERFLOW`，只有 `walls` 干净但没有总尺寸；R4500 的数字原本无论落在哪都压椅子，减为 3 把后不再压椅子，引线仍擦过三处角（SR7.1r）。
- **SR-D14（所有者 2026-12-07 交给协调者决定，原话"请你帮我做出最佳决策，然后实施"；只管 SR4c.11 这一张）：撤掉 5 张没有页面嵌入的整张图纸 SVG（riverside-house、city-apartment、courtyard-home、garden-cottage、row-houses 的 `examples/showcase/<plan>.svg`），只留 `.drawing.svg`。** 理由：本仓库、archlang-showcase 与 GitHub 代码搜索都没有引用它们，却让 npm 包多约 0.9 MB；整张图纸用 `arch compile` 就能得到（每层一个 `<plan>.L<level>.svg`，第一个与撤掉的文件逐字节相同）。守卫改成按文件比：生成的每个 SVG 都要被页面嵌入，嵌入的每个都要由生成器写出。已做 #1267。
- **SR-D15（同一次授权，只管 SR7.1j 这一张）：自动适配仍只量建筑的外墙面，不把地面、栅栏、檐口算进去；编译器不改。** 理由：`src/sheet.ts` 的 `drawingFits` 说明早已写明，把地面算进适配范围会改动每张场地图自动选出的比例，并在今天能正常出图的图上报 `W_SCALE_OVERFLOW`；超出的部分由 `W_DRAWING_OVERFLOW` 报，它的修复说明写明没有站得住的默认做法（ADR 0005）。h07 的 1:50 加向下超出 711 mm 正是这条警告该做的事，基准方案不改。`src/elements/outdoor.ts`、`src/elements/roof.ts` 与 `docs/language-reference.md` 里说自动比例包含地面或檐口的错话已改正。已做 #1267。

## 2. 展示集（`examples/showcase/`）

每个方案都是一张能上首页的图：尺寸真实（`describe` 读出的面积对得上题目），`validate --strict` 和 `lint` 都干净，跑过 `finish`，图纸带标题栏和比例尺，3D 预览里家具摆放合理。下表的"必含"把 §0 第 7 行列的空白分给各方案；`garden-courtyard` 保留，并入展示集。

| 方案 | 题目 | 必含（新增的覆盖） | 用在哪里 |
|---|---|---|---|
| `riverside-house` | 两层家庭住宅，主打图 | 两层 `level`、带平台的转角梯与 winders、`void … rail` 的挑空、`section`、五种窗、`glazed_sliding`、房间地面材料、屋顶、场地与指北针、`pool`、`stepping_stones`、`post` 围栏与 `garden_gate`、`fireplace`、`wall_art` | 首页主图、README 第一格、3D 页首图、playground 默认方案 |
| `city-apartment` | 一居室精装公寓（替代 studio） | `daybed`、`folding_screen`、`display_cabinet`、`wine_fridge`、`wall_ac`、`condenser`（阳台）、厨卫满配 | README、首页、3D（带 MP4） |
| `courtyard-home` | 单层合院 | 多边形房间、弧墙、带洞的庭院、`water`、`potted_tree`、`bamboo`、`climber` | 首页、/examples、3D |
| `garden-cottage` | 小屋与菜园 | `greenhouse`、`gazebo`、`raised_bed`、`sand`、`soil`、`chest_freezer`（工具棚）、各种 `outdoor` | /examples、3D |
| `cafe-bakery` | 街角咖啡烘焙店 | 商用厨房、座位、`schedule`、`legend`、`brick` 墙 | /examples、3D |
| `studio-office` | 小型设计事务所 | `filing_cabinet`、`locker`、`urinal`、`server_rack`、`printer`、`whiteboard`、`workstation`、`zone`、`axes` | /examples、3D |
| `health-centre` | 社区诊所 | `hospital_bed`、无障碍卫生间、`component` + `place` 诊室、`accTitle` | /examples |
| `library-pavilion` | 圆形阅览厅的小图书馆 | 圆形房间、弧墙、柱子、电梯、自动扶梯、墙材料 `style` | /examples、3D |
| `row-houses` | 参数化联排 | `let` 旋钮、`for`、`while`、`if`、`component`/`mirror`、`keep`/`equal`/`min`/`clear` | /examples、首页"改一个数"卡片 |
| `renovation` | 改造前后 | `status demolish/new` | /examples |
| `drafting-sheets` | 同一方案的五种主题 | `blueprint`、`mono`、`dark`、`presentation`、`rendered`，A1 图纸、`notes`、`tags` | /examples、首页样式卡片 |
| `kit-of-parts` | `import` 与 `examples/showcase/lib/` | `import` 一个自家的门窗、家具库 | /examples |
| `first-room` | 入门：十行以内的一个房间 | 最小方案 | playground "从这里开始" |
| `ferry-terminal` | 两层渡轮站（SR2c 补，#1195） | `escalator`（一对，首层 5 m）、房间地面 `paving` 与 `deck`、墙材料 `none`（玻璃栏板）；两部独立疏散梯 | /examples、playground；没有 /3d 资源（SR2c.3） |

各方案分到的家族加起来必须覆盖全部 119 个（SR-D3 的测试会核对）。分配表由 SR1 的作者在开工时根据 `FIXTURE_FAMILIES` 生成，不手抄。

**写成的结果（2026-12-03）。** 13 个方案都已写完。图号按写成的先后编：`riverside-house` SR-01、`city-apartment` SR-02、`courtyard-home` SR-03、`garden-cottage` SR-04、`studio-office` SR-05、`cafe-bakery` SR-06、`health-centre` SR-07、`row-houses` SR-08、`library-pavilion` SR-09、`renovation` SR-10、`drafting-sheets` SR-11、`first-room` SR-12、`kit-of-parts` SR-13。和上表不一样的地方有四处：

- `row-houses` 不用 `while`，原因见 SR-D3。
- `library-pavilion` 不用自动扶梯：3.5 m 的层高配自动扶梯不合理。
- `drafting-sheets` 是 1 个主文件加 8 个变体：5 个主题各一个，再加 `theme from`、`theme … { }` 覆盖、墙材料 `style` 各一个。图纸是 A3，不是 A1。
- `kit-of-parts` 另有一个把库内联进来的 `kit-of-parts.inline.arch`，画出的 SVG 与 `describe` 和原文件逐字节相同。

22 个文件（13 个主文件、8 个主题变体、1 个内联版）都用 `@chanmeng666/archlang@1.69.0` 跑过 `validate --strict`，全部没有诊断。按名称匹配，119 个家族全部出现；准确的数由 SR-D3 的测试给出。

**有两个方案暂时不能完整公开展示，由 SR8 解决。**

- `library-pavilion` 的 3D 预览原先在画面下方报 `W3D_FLOOR_OVERLAP`：圆形阅览厅和贴着它的弧边房间各重叠约 4250 mm²。**SR8.1（#1130）已修好**：圆和同一个圆上的弧现在共用全部折点，重叠为 0；这个方案已进 `gen:3d-assets`，有完整的 3D 资源。它源码第 258–260 行说圆形房间里的阶梯形、十字形挑空在 3D 里切错，这句已经过时，SR4 里改掉（会动它在逐文件摘要里的行，理由照记）。
- `kit-of-parts` 用了 `import`，playground 原先打不开：编译 worker 调 `compile()` 时不传 `World`。**SR8.2（#1131）已修好**：playground 随示例懒加载 `examples/showcase/lib/` 的库，用虚拟 `World` 编译；playground 的行改用真文件，`arch link` 对它不再警告。`kit-of-parts.inline.arch` 还留着，因为文档站编译时不给 `World`（/examples 的源码块、`ArchLive` 小部件、`.md` 副本都读它）。

## 3. 卡

一张卡一个 PR。执行者可以并行，前提是内存安全：派新执行者前空闲内存至少 4 GB，低于 2.5 GB 不再派；改同一批文件或要重钉同一批 golden 的卡（绘图改动）仍然串行；重任务（`check:quick`、`docs:build`、构建、渲染）跨执行者一次一个，走重任务锁（`docs/agents/orchestration.md` § Heavy lock）。

- **SR0：去掉接触阴影。** 已在 `fix/3d-remove-contact-shadows` 上做：删 `shadows.ts` 和它的导出、测试、ledger 条目，改 `PREVIEW_LIMITS`、README 与替代文字；laneway 的 Mesh3D 钉子按理由重新取（GLB 钉子不应该动），关键帧按 CI 打印的哈希钉。
- **SR1：美术方向与作者简报。** 先做一个试点方案（`riverside-house`），用它定下风格：图纸尺寸、主题、标注密度、3D 机位，以及家具的密度和间距。协调者看过它的 SVG、PNG 和 3D 海报以后，把这些写成其余方案的作者简报。
- **SR2：管线。** `examples/showcase/` 进入 `sync-docs.mjs` 的 /examples、playground 的 `EXAMPLE_ROWS`（按组）、`gen:3d-assets` 的方案表、`gen:example-svgs`；加 SR-D3 的覆盖测试，先用 `garden-courtyard` 加上试点跑通。顶层语料从公开示例页撤下（留在仓库里），`test/playground-examples-rows.test.ts` 的 `EXCLUDED_EXAMPLES` 记下原因。
- **SR3：写完展示集。** 每次一到两个方案，由 `arch-author` 子代理走完整的 `compile → describe → validate --strict → lint → finish` 循环，协调者逐张看渲染图和 3D 截图后才收。覆盖测试变绿，SR3 才算完成。
- **SR2b：展示集进 3D 资源与 playground。** 按 SR-D6、SR-D7：`gen:3d-assets` 的 `PLANS` 加上展示集（13 个主文件里除 `library-pavilion` 外的 12 个，主题变体不加），平面 PNG 只画图本身；四个缩略图超限的方案进 `EXAMPLE_ROWS`。
  - 已做：核心的 `drawingOnly`、生成器按行选用的开关、四行 `EXAMPLE_ROWS` 与 16,384 B 的缩略图上限。
  - 原先卡在预算上（1600 px 宽下 12 个只画图的平面 PNG 有 11 个超过 300,000 B，3 个 GLB 超过 1,000,000 B），按 SR-D8 调高预算后，`feat/showcase-3d-assets` 把 12 行加进 `PLANS` 并生成资源；同一个 PR 先修了 city-apartment 屏风的占地方向（SR7.54）。
- **SR2c：给展示集补上还没用到的三样。** 在某个展示方案里加上自动扶梯（`escalator`）、房间地面 `paving` 与 `deck`、墙材料 `none`，然后从 `test/showcase-coverage.test.ts` 的 `KNOWN_GAPS` 删掉对应的四条。自动扶梯要放在层高合理的方案里（`library-pavilion` 的 3.5 m 层高放不下，见 §2）。
- **SR4：换公开面。** 首页（`HomeGallery.vue`、`SameSource.vue` 的 `HOME_3D_PLAN`、`SheetGrid`、`WhyCards`、首屏图）、/3d、/examples、playground 的默认方案与缩略图、README 的图表与 `#z=` 链接（`scripts/gen-permalink.mjs`；`test/readme-permalink.test.ts` 与 `test/readme-3d.test.ts` 守着）、`packages/mcp/README.md`、`editors/vscode/README.md`、`/gallery` 的代理画廊（`docs/gallery/*.arch`：按原题目用最新版重新写，这个目录没有逐字节钉子）。
- **SR5：展示仓库。** 依赖升到最新版，按 SR-D4 保留的 3 个方案重画，退役 8 个，新增原创与公有领域方案，每个都补上 3D 海报，`render`、`overlay`、`social`、`preview3d`、`gallery` 全部重跑；然后把 `docs-site/public/showcase/*.png` 与 `docs/showcase.md` 的 `#z=` 同步过来（今天是手工复制的，顺手给它加一个同步脚本）。
- **SR6：逐页查不合理之处。** 在浏览器里打开两个站的每一个公开页面，截图，记下排版、文案、过时的图和死链，一条问题一张卡；只修代码能证明的问题。
- **SR8.1：3D 里圆形房间不再和贴着它的弧边房间重叠。** 就是 §4a 的 SR7.27。
  - 先查重叠从哪来：是弧边房间的弦与圆形房间的分段不一致，还是两块楼板各自按房间轮廓挤出。
  - 修法：两边用同一条弧的同一组折点，重叠为 0，不再出现 `W3D_FLOOR_OVERLAP`。
  - 证明：`library-pavilion` 的 3D 不再报警，`archlang3d check` 通过；加一个最小复现的单测，一个圆形房间加一个弧边房间。
  - 钉子：laneway 的 Mesh3D 与 GLB 钉子、关键帧按 `.claude/rules/archlang-3d.md` 处理，没有理由不许动。
  - 顺带查 SR7.28、SR7.29（圆形房间里的挑空），能一起修就一起修，修不了就留卡。
- **SR8.2：playground 能打开带 `import` 的方案。** 就是 SR7.41。
  - 修法：给 playground 的编译 worker 一个虚拟 `World`（`makeVirtualWorld`），把示例导入的库文件随示例一起打包。
  - 链接里的 `import` 找不到文件时，用现有的诊断报，不新增诊断；不新增网络访问，playground 不从网上拉文件。
  - 证明：`kit-of-parts` 在 playground 里 0 错误；加一条 playground e2e，断言它画出了房间；`arch link` 对这个方案不再警告"不能编译"。
  - 范围：代码只改 playground，必要时加核心的公开导出；核心的 `compile()` 仍然纯、同步、无 I/O。

## 4. 每个方案的验收

1. `arch validate --strict --json` 没有任何诊断；`arch lint --json` 是空的。
2. `arch describe --json`：房间面积在题目的合理范围内，每个房间都能从门进入，楼梯在两层之间能对上。
3. `arch finish` 跑过以后，`arch score` 不低于试点方案。
4. 协调者看过平面 SVG（默认主题与 `rendered`）和 3D 海报的截图：标签不重叠，家具不压门的开启扇，也不压墙。
5. 3D 用 `archlang3d check` 检查通过。

## 4a. 写方案时发现的产品问题

SR3 的 13 个作者各自报告了写方案时撞上的问题。协调者合并、去重后列在这里，编号接着已合并的 SR7.1–SR7.9 往下排；跳过的号是合并时并进别的卡的。

**核实**一栏有三种：

- **看图**：协调者在渲染图或 3D 截图里亲眼看到。
- **复现**：协调者或执行者用最小复现跑过。
- **作者报**：作者给了复现，还没有人重跑。执行者开工第一步先复现；复现不了就关卡，写明原因。

**层级**有四级：

- **P0**：挡着公开展示。
- **P1**：在公开示例里看得见。
- **P2**：写方案时绊脚，但图上看不见。
- **P3**：文字或小事。

### 绘图（SVG）

| 卡 | 问题 | 复现或证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.1 | `dims auto` 的四种模式（`all`、`overall`、`rooms`、`walls`）都按整张图的外缘排尺寸链，室外地面也算进去，引出线穿过草坪、泳池和河。`walls` 模式只剩两条零散的短尺寸 | 任何带 `site` 与 `outdoor` 的方案 | riverside-house | 看图 | P1 |
| SR7.2 | 多层方案的上层图纸沿用底层的场地框：虚线框里什么也没有，页面六成空白 | 任何两层方案的 L2 页 | riverside-house | 看图 | P1 |
| SR7.32 | `status new` 的墙在 SVG 里和现有墙画得一样，只有 DXF 把它放进单独的图层，改造图上看不出哪些是新建 | `wall … status new` 与 `walls from rooms` 推出的墙并排 | renovation | 看图 | P1 |
| SR7.37 | 地面图案压在房间名、面积、门窗编号上，文字没有底衬。`mono` 主题里木地板人字纹与墙同色同粗，盖住 Corridor、Entrance 等处的面积和 D03–D08；`rendered` 主题里 `floor timber` 盖住面积 | `drafting-sheets.mono.arch`；`first-room` 加 `floor timber` 后用 `compile --theme rendered -f png` 出图 | drafting-sheets、first-room | 看图 | P1 |
| SR7.34 | `legend` 把用到的每一种家具都列进去（约 40 行），占去半张图；改造图真正要讲的状态图例只占其中三行 | `renovation.arch` 的 `legend` | renovation、drafting-sheets | 看图 | P1 |
| SR7.38 | `dims auto` 把 200 mm 的墙厚尺寸写在房间里面靠角处，不在墙外 | `first-room.arch` | first-room | 看图 | P2 |
| SR7.20 | 轴线穿过房间名与面积，lint 不报 | `studio-office` 的 IT 间（轴 3） | studio-office | 看图 | P2 |
| SR7.48 | 门窗编号 D06 画在西外墙线上，离它的门很远，lint 不报 | `drafting-sheets.arch` 里走廊到卧室 1 的门 | drafting-sheets | 看图 | P2 |
| SR7.45 | 1:100 下 100 mm 墙的材料填充看不出来：砖的砌缝很淡，保温与混凝土完全看不见。150 mm 以上的墙才看得清 | `drafting-sheets.materials.arch` 的瓷砖隔墙 | drafting-sheets、renovation | 看图 | P2 |
| SR7.36 | 房间表的名称栏放不下长名字："Kitchen / Dining / Living" 顶到面积栏 | `renovation.arch` | renovation | 看图 | P2 |
| SR7.23 | 室外地面按图层出图，不按源码次序。`lawn`、`planting`、`soil` 同在 `L-PLNT` 层，`gravel`、`paving` 在 `L-SITE` 层，两层谁先画取决于哪一种先在源码里出现。写在碎石之后、叠在碎石上的 `soil` 连同文字被盖住，lint 不报 | 作者给的 8 行复现：先写 `lawn`，再写 `gravel` 和叠在它上面的 `soil` | garden-cottage | 作者报 | P2 |
| SR7.3 | 1:100 下有些家具符号认不出：`daybed` 与 `treadmill` 像浴缸，`couch` 像沙发，`raised_bed` 与 `flower_bed` 几乎一样 | 每个家族各放一件在 1:100 的图上 | riverside-house、studio-office、health-centre、garden-cottage | 看图（daybed） | P2 |
| SR7.46 | PNG 输出不认主题的 `font`：SVG 根节点写的是 `Georgia, serif`，PNG 出来是无衬线字 | `drafting-sheets.theme-override.arch` 出 PNG | drafting-sheets | 作者报 | P3 |
| SR7.49 | 整张图的尺度上，`presentation`、`rendered` 主题和默认主题几乎分不出来，放进展示里像是重复 | `drafting-sheets` 的三张图对比 | drafting-sheets | 看图 | P3 |

### lint 与家具规则

| 卡 | 问题 | 复现或证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.35 | `island` 自己画一个水槽（短岛台）或灶台（长度 ≥ 1.8 × 进深），但 lint 只认单独的 `kitchen_sink` 与 `stove`：去掉墙边的那件就报 `W_ROOM_MISSING_DEFINING`，留着就画出两个水槽或两个灶台，所以 lint 干净的岛台厨房一定重复。独立放的 `counter` 又报 `W_FIXTURE_FLOATING`，没有不带设备的岛台可用 | 墙边已有 `stove` 与 `kitchen_sink` 的厨房里加 `furniture island at (…) size 1400x900` | renovation；riverside-house、courtyard-home 已改用 `bar_counter` | 看图；两个作者各自复现 | P1 |
| SR7.8 | 带座位的家族自己画椅子或凳子：`dining_table`、`workstation`（按占地每边 1–4 个工位）、`meeting_table`、`reception_desk`、`bar_counter`。再放 `chair`、`office_chair` 或 `barstool` 就画成双份，lint 不报，spec 也没写 | 餐桌加四把 `chair`；`bar_counter` 加 `barstool` | courtyard-home、studio-office、cafe-bakery | 看图 | P1 |
| SR7.4 | 挂墙的 `tv` 装在 `tv_unit` 上方，报 `W_FURNITURE_OVERLAP`，最常见的客厅布置过不了 lint | `furniture tv_unit against r.left offset 2200 size 1800x450` 加 `furniture tv against r.left offset 2200 size 1400x100` | city-apartment | 作者报 | P1 |
| SR7.6 | `pergola`、`umbrella` 下面放东西就报重叠，`pergola` 还被当成门口障碍；它们应当按顶棚处理 | `furniture pergola at (0,0) size 3000x3000`，下面放一张 `outdoor_table` | courtyard-home、garden-cottage | 作者报 | P2 |
| SR7.5 | 非矩形房间整间跳过家具检查（覆盖记为 `furniture: partial, non-rectangular-room`），L 形开放式客厅一条家具检查都没有 | 在 L 形 `room polygon` 里放家具 | city-apartment | 作者报 | P2 |
| SR7.7 | `W_ROOM_NOT_EQUATOR_FACING` 只数窗，不数玻璃门：南面只有一樘 1.8 m 折叠玻璃门的客厅照样报警 | 南墙只开 `bifold` 玻璃门的客厅 | courtyard-home | 作者报 | P2 |
| SR7.33 | `E_OPENING_NIB` 把 `status demolish` 的墙也算进去，已经拆掉的墙还挡着旁边的新门窗 | 作者给的 5 行复现（一道拆除墙加一樘新门） | renovation | 作者报 | P2 |
| SR7.17 | lint 把后厨的送货门当成入口，从它量 `W_CIRCUITOUS_PATH` | 店铺后墙开一樘外门 | cafe-bakery | 作者报 | P2 |
| SR7.18 | `uses` 没有员工休息室、图书馆一类的用途。`finish` 说员工休息室"缺一张桌子"；圆形阅览厅只能写成 `uses hall`，儿童图书馆只能写成 `uses office` | 用 `uses office` 写员工休息室 | cafe-bakery、library-pavilion | 作者报 | P2 |
| SR7.16 | `bar_counter` 的凳子画在哪一边取决于 `rotate`，spec 没写。照岛台的写法写 `size 1000x2400` 会报 `W_FOOTPRINT_TRANSPOSED` | 不旋转的 `bar_counter` | cafe-bakery、riverside-house | 作者报 | P3 |
| SR7.53 | 北向卧室永远过不了 `--strict`（`W_ROOM_NOT_EQUATOR_FACING`），联排和平房只能把卧室全放南边。规则是不是太严，要先读这条规则的来由再判 | 只有北窗的卧室 | row-houses、drafting-sheets | 作者报 | P3（先判） |
| SR7.54 | `folding_screen` 的进深大于长度时（`size 300x1500`，不写 `rotate`），画成一道只有 300 mm 长、两扇斜跨 1500 mm 的屏风，3D 里是一块斜立的灰板；lint 不报。占地框是平面上的框，`rotate 90` 才让屏风沿长边立起来 | `furniture folding_screen at (7950,3900) size 300x1500 in r_live` | city-apartment（卡 SR2b 已改成 `rotate 90`） | 看图 | P2 |

### 语言、组件与导入

| 卡 | 问题 | 复现或证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.41 | playground 打不开带 `import` 的方案：编译 worker 不传 `World`，报 `E_IMPORT_NOT_FOUND`；`arch link` 也警告链接"不能编译" | `kit-of-parts.arch` 在 playground 里打开 | kit-of-parts | 复现：作者用不传 `World` 的 `compile()` 与 `makeVirtualWorld` 对照过 | P0，由 SR8.2 修 |
| SR7.10 | `walls from rooms` 不管 `place` 进来的房间：两个相邻实例之间没有墙（`W_BOUNDARY_NO_WALL`）。组件里落在推导墙上的门，`describe` 数得到，图上却不画，也不报 | `repro/component-door.arch` | health-centre、kit-of-parts | 作者报 | P2 |
| SR7.11 | 组件里写 `swing into main`，`main` 不解析成实例的房间，报 `W_SWING_ROOM_NOT_ADJACENT` | 同上 | health-centre | 作者报 | P2 |
| SR7.12 | 组件里写 `against main.right`，家具落在墙的中线上（那道墙属于相邻实例），压进墙 50–100 mm | 两个相邻实例 | health-centre、kit-of-parts | 作者报 | P2 |
| SR7.42 | 被导入文件里的 `set`、`theme`、`style` 被丢掉，没有诊断；`W_IMPORT_EMPTY_FILE` 只管整文件导入 | 在模块里写 `theme blueprint` | kit-of-parts | 作者报 | P2 |
| SR7.21 | 循环里不能拼出名字：`id="ws_{i}"` 与 `place … as h{i}` 都报 `E_PARSE`，所以参数化的联排只能展开写六个 `place`，每个包一层 `if` | `for i in 1..3 { place … as h{i} }` | row-houses、studio-office | 作者报 | P2 |
| SR7.24 | `paper` 不能写在 `if` 里，参数化方案没法按参数选图纸，只能用一张够大的固定图纸。`row-houses` 因此用 A2，只填满约 55 % | `if HOUSES > 4 { paper A2 landscape }` | row-houses | 作者报 | P2 |
| SR7.44 | 带材料的 `wall … between A and P` 或 `around [... P ...]`，P 是多边形房间时报 `E_ROOM_NOT_RECTANGLE`，L 形房间的墙上不了材料 | 任一 `room polygon`，加 `wall partition thickness 100 material tile between r_a and r_poly` | drafting-sheets | 作者报 | P2 |
| SR7.25 | 房间表没有按实例分组的一栏；改用 `zone` 分组，又要多占 2.7 m 图面 | `row-houses` 的房间表 | row-houses | 看图 | P3 |
| SR7.22 | 没有玻璃隔断墙，只能用 `window fixed … sill 0` 代替 | 会议室与工作区之间的玻璃隔断 | studio-office | 作者报 | P3 |
| SR7.40 | 只有一个房间时，`walls from rooms` 也必须写 `partition`，初学者会问它是干什么的 | `first-room.arch` 第 11 行 | first-room | 作者报 | P3 |
| SR7.43 | `label name`（裸参数）是解析错误，在模块里只显示成 `E_IMPORT_PARSE …:5:44`；写成 `label "{name}"` 可以 | 在模块里写 `label name` | kit-of-parts | 作者报 | P3 |

### 3D 预览

| 卡 | 问题 | 复现或证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.27 | 圆形房间与贴着它的弧边房间在 3D 里重叠约 4250 mm²，预览画面下方报两条 `W3D_FLOOR_OVERLAP`，lint 不报 | `library-pavilion.arch` | library-pavilion | 看图 | P0，由 SR8.1 修 |
| SR7.28 | 圆形房间里的多折点挑空（20 或 28 个折点的阶梯形）让楼板 `V-GEO-02` 失败，24 条边里 12 条开放；同样的挑空放在方形房间里就通过 | `repro/circ.arch` 对照 `repro/square.arch` | library-pavilion | 作者报 | P2，随 SR8.1 查 |
| SR7.29 | 圆形房间里的十字形挑空（12 个折点）`check` 通过，但只挖掉南北两臂，中间和东西两臂还有楼板 | `repro/cross.arch` | library-pavilion | 作者报 | P2，随 SR8.1 查 |
| SR7.30 | 柱子在回放里不画 | `library-pavilion` 的 8 根柱 | library-pavilion | 作者报 | P2 |
| SR7.14 | `fence panel` 在 3D 里是一道一人高的实墙，又没有高度子句，挡住了整个露台 | 在 `fence panel { (0,0) (8000,0) }` 旁边放矮的东西 | cafe-bakery | 看图 | P2 |
| SR7.39 | 默认机位从西南看，只有一个房间时，近处的墙挡住家具；源码不能选机位，只有 Top 视图好看 | `first-room` 的 3D | first-room、city-apartment | 看图 | P2 |
| SR7.15 | 3D 的 N/E/S/W 按钮按图纸的上边定方向，不按真北；`north down` 时按 "N" 看到的是南面 | `cafe-bakery`（`north down`） | cafe-bakery | 作者报 | P3 |

### 命令行与文字

| 卡 | 问题 | 复现或证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.9 | Windows 上 `-o /dev/null` 写出真文件：多层方案写出 `nul.L1`、`nul.L2`，单层写出 `nul` | `compile <多层>.arch -o /dev/null` | city-apartment、row-houses、drafting-sheets | 作者报（三处） | P3 |
| SR7.19 | spec 没写 `door between A and B at N from start` 的 "start" 指整段宿主墙的起点，不是两个房间共用边的起点 | 12 m 长的走廊墙上开门 | studio-office | 作者报 | P3 |
| SR7.47 | 源码里写了未知主题，只报 `W_UNKNOWN_THEME`，不列出可用的名字；命令行 `--theme` 的错误会列 | `theme sepia` | drafting-sheets | 作者报 | P3 |

### 评审带出的后续（SR8.1、SR8.2 的独立评审）

| 卡 | 问题 | 证据 | 出自 | 核实 | 层级 |
|---|---|---|---|---|---|
| SR7.55 | 不在 2^-20 mm 格点上的圆心（没有 `grid` 时），圆形房间的 48 个环点在 Plan JSON 里都会移动不到 0.5 µm；CHANGELOG 说"只动一个坐标"，只对语料成立 | `room circle at (1000.3,2000) radius 500` | #1130 评审 | 评审者算过 | P3（改 CHANGELOG 措辞或钉一个格点外的例子） |
| SR7.56 | 3D 楼板每整圈最多切 720 段，半径约 210 m 以上（容差 2 mm）的弧超出文件头写的弦高上限；每段弧至少 4 段的下限也去掉了 | `packages/archlang-3d/src/curves.ts` 的 `floorDivisions` | #1130 评审 | 评审者读码 | P3 |
| SR7.57 | 一个凹形挑空按外包框登记，排在它后面、落在它凹口里的矩形挑空会被判为不分开，退回逐格切或记 `void-not-cut-non-rect`；结果依赖次序，但会记日志 | `mesh/build.ts` 的分组循环 | #1130 评审 | 评审者读码 | P3 |
| SR7.58 | MCP 的 `link` 工具仍不带 `World` 编译，对 `kit-of-parts` 报 `ok:false`，与命令行、playground 不一致；要等发版带上 `playgroundLibs()` 后再改，改 MCP 要锁步升版本 | `packages/mcp/src/tools.ts:877` | #1131 评审 | 评审者读码 | P2 |
| SR7.59 | `repair()` 不接受 `World`，带 `import` 的方案里，lint 报出与导入件相撞的家具、给出"修复"按钮，修复却看不到导入件，可能说"无需修复" | `src/repair.ts` 的 `resolvePlan(source)` | #1131 评审 | 评审者读码 | P2 |
| SR7.60 | 点导入件跳到源码时，位置是模块文件里的偏移，playground 却在方案自己的文本里跳，落到别的行 | `kit-of-parts` 里点一个从 `lib/` 放进来的衣柜 | SR8.2 执行者 | 执行者看到 | P2 |
| SR7.61 | 分享链接里 `import "lib/…"` 读部署时打包的库：改名或删掉 `examples/showcase/lib/*.arch` 里的组件，旧链接会静默变成 `E_UNKNOWN_COMPONENT`；测试只钉三个文件名，不钉导出的组件名 | `playground/test/playground-imports.test.ts` | #1131 评审 | 评审者读码 | P2 |
| SR7.62 | 库加载期间用户又改了源码的竞态（`compile-worker.ts` 的 `req.seq < latest` 丢弃）没有单测 | `playground/src/compile-worker.ts` | #1131 评审 | 评审者读码 | P3 |
| SR7.63 | 库的懒加载块加载失败（例如部署错位 404）时，用户看到的是"找不到导入的模块"，指向源码而不是网络 | `compile-worker.ts`、`embed.ts` | #1131 评审 | 评审者读码 | P3 |
| SR7.64 | 文字底衬按标签的锚点选地面图案：锚点落在哪个房间（或室外地面）的环内，就只挖那一块的图案。所以被 `label-fit` 引线引到别的房间的标签，挖的是邻居的图案；反过来，名字比房间宽、伸进邻居的标签，伸出去的那段不挖邻居的图案 | `src/backends/svg.ts` 的 `knockoutMasks`；700×700 的房间写 "Store cupboard"（约 800 mm 宽，伸出房间），挨着 `floor timber` 的 Hall：遮罩只挂在 Hall 的图案上，只有 Hall 自己两行字的两个洞 | SR7.37 执行者 | 执行者跑过 | P3 |
| SR7.65 | 文字底衬只挖地面图案，轴线画在图案之上，所以轴线仍从房间名与面积中间穿过（lint 不报是 SR7.20） | `studio-office` 的 IT 间（轴 3） | SR7.37 执行者 | 执行者读码 | P3 |
| SR7.66 | 填充图案的 id 每张图都一样（`poche`、`hatch-timber` 等，`src/hatches.ts` 的 `patternId`）：同一 HTML 页面内联几张图时，`url(#…)` 指向页面里第一个同名的 `<pattern>`，后面的图会用前一张图的填充（格距与颜色随它）。底衬遮罩的 id 已按图区分（SR7.37）；图案 id 一改就动全部语料的 SVG，另开卡 | `docs-site/examples.md` 的 15 个 ArchLive 小部件（v-html）；`patternId` | #1135 第 1 轮评审 | 评审者在 Chromium 复现了遮罩同类问题；图案 id 为执行者读码 | P2 |
| SR7.67 | 墙的连接计算（joinery）不受绘图预算与步数预算约束：基线上 400 道墙的星形要 40 秒，2,000 道墙的网格内存耗尽；SR7.32 的 `remodelJoints` 在新墙与现有墙之间也是逐对比较 | 评审在 #1136 测得（基线 `660e48c4`） | #1136 评审 | 评审者测过 | P2 |
| SR7.68 | 新墙接到弧形墙上时，填充总面积比不写 `status` 的同一方案小（672484.090 对 675178.874 mm²），外轮廓不变；原因未查 | #1136 评审的弧墙探针 | #1136 评审 | 评审者测过 | P3（先查原因） |
| SR7.69 | Playground E2E 的 "the worker draws what the page draws" 与 180 ms 的 `pg-fade-in` 类竞态，偶发失败 | #1135 的 CI | #1135 | 看到 | P3 |
| SR7.70 | `walls` 模式里，立在外墙之外的独立墙（如花园围墙）会让那一面的墙体尺寸链整条消失，引出线也改从花园围墙的墙面起：`wallChainTicks` 用 `outlineLineAt` 取那一点最外的墙线，独立墙比外墙更靠外，外墙上的墙就都不算"碰到这一面" | `src/facade.ts` 的 `wallChainTicks`；一个方盒子外 2 m 处加一道平行的独立墙 | #1138 第 1 轮评审 | 评审者读码 | P3 |
| SR7.71 | 尺寸链贴着房子画以后，会压到剖切符号和室外地面的标签，`W_ANNOTATION_OVERLAP` 两样都不查：`riverside-house` 改用 `dims auto all` 时，B 剖切线的粗线穿过左侧链的 1400。这也是展示集没有一个方案能改回 `dims auto` 的原因之一（另一个是链上数字压到室外家具，lint 会报） | `examples/showcase/riverside-house.arch` 换成 `dims auto all` | #1138 执行者与评审 | 看图 | P2（已做 #1206） |
| SR7.71a | `W_ANNOTATION_OVERLAP` 目录里的 Fix 文字没写剖切符号与室外标签两种情况该怎么改（只有逐条提示写了）；改这段文字会动 K1、K3 两张 keep 摘要表，要逐行写理由重取 | `src/error-catalog/drafting.ts` 的 Fix | SR7.71 评审 | 评审读源码 | P3（已做 #1212） |
| SR7.71c | Fix 文字与逐条提示都说"把室外标签改短"，但 `dims auto` 数字压在室外面的**面积数字**上时改短名字没用（面积数字宽度固定）：评审用 `DECK` 夹具复现，改名后仍报。要把名字与面积两种情况分开写（例如面积的情况只给挪或改室外面），提示与 Fix 一起改，并逐行写理由重取 K1（23 行）与 K3（2 行）。顺带：Fix 里"an `outdoor` surface's name or area figure, which has no `label … at`"语法上指的是名字没有 `at`，改成"(which takes no `label … at`)"；CHANGELOG 的括号把数字与线的补救混在一起 | `src/lint/rules/annotations.ts:821`、`src/error-catalog/drafting.ts:144` | SR7.71a 评审 | 评审复现过 | P3（已做 #1259） |
| SR7.71b | SR7.71 的小余项：提示里"把剖切线两端移开这个数字"只移过一个数字会压到总尺寸链，应写成两端越过尺寸链；`OverprintKind` 的 TSDoc 与 `src/label-placement.ts:33-34` 的注释过时；没有测室外标签面积数字（`parts: ["area"]`）的用例 | `src/lint/rules/annotations.ts`、`src/diagnostic-json.ts`、`src/label-placement.ts`、`test/annotation-marks-ground.test.ts` | SR7.71 评审 | 评审探过 | P3（并进 SR7.74） |
| SR7.72 | 墙体很密的 `walls` 模式方案里，新增的墙体尺寸链会用光 `W_ANNOTATION_OVERLAP` 自己的计数：600 道墙×4 层的方案，报出的数从 1,420 降到 0（整层跳过，覆盖率里写 `annotation-budget`）。#1138 改了那个测试方案绕开；该钉一个真实规模的例子，看计数是否该按尺寸链另算 | `test/lint-thickness-unplaced.test.ts` 的 "past the label passes' count" | #1138 执行者 | 执行者测过 | P3 |
| SR7.73 | `sun_lounger` 写成长×窄（如 `size 1900x700`）而不写 `rotate` 时，符号把高度分成靠背、座、搁脚三段，于是 1.9 m 长的三条横带叠在 700 mm 的宽度里，靠垫画反了；符号的注释与 `docs/furniture.md` 都说要用 `rotate 90` | `src/elements/glyphs-misc.ts` 的 `panel(0.035, 0.31)` 一段；`examples/garden-house.arch:175–176`、`examples/hillside-villa.arch:188–189`、`examples/showcase/riverside-house.arch:168–170`、`examples/showcase/garden-cottage.arch:180`、`drafting-sheets` 各变体。评审试过 `size 1900x700 rotate 90`：同一占地，靠垫顺长，编译与 lint 都干净 | #1138 第 2 轮评审 | 评审者渲染过 | P3（改各方案并按理由重取钉子；可以再考虑 lint 提示） |
| SR7.74 | `W_ANNOTATION_OVERLAP` 只查尺寸数字压到什么，不查尺寸线：`garden-house` 的总尺寸链（y 15050）从露台的 `outdoor_table` 与 `umbrella` 中间穿过，lint 不报。语料外的 `docs/plans/product-roadmap/habs-benchmark/h12-durst-house.arch` 在 #1138 后报数字 6680 压在楼梯上，是 SR7.71 的又一例 | `examples/garden-house.arch:171–172`；#1138 第 2 轮评审的渲染 | #1138 第 2 轮评审 | 评审者渲染过 | P3（已做 #1209） |
| SR7.74a | 把 `garden-house`、`garden-courtyard`、`courtyard-family` 花园里的物件挪离总尺寸链，再把示例页的两句说法改回（Garden House 没有警告、展示集每个方案 `validate --strict` 都干净）；这会动这几个示例的绘图。顺带改两处过时的测试注释（`test/showcase-coverage.test.ts:11`、`test/footprint-any-placement.test.ts:52`）。在这之前 `garden-courtyard` 不满足 §4 第 1 条（严格校验无诊断） | 三个方案；`docs-site/examples.md` | SR7.74 执行者与评审 | 执行者渲染过 | P2（已做 #1213） |
| SR7.74h | SR7.74a 之后两处布置偏挤：`garden-house` 的室外餐桌（y 15900–16800）贴着露台南边（17000），南侧椅子后只剩 200 mm；`courtyard-family` 的凉棚（3000×2000，南边 19750）离露台边 50 mm，下面没有座位（挪之前也没有）。可以重排露台，但要动绘图、重取钉子，并保持不压尺寸链 | `examples/garden-house.arch:171`、`examples/courtyard-family.arch:145` | SR7.74a 评审 | 评审看过渲染 | P3（已做 #1275：两张图椅后留 600 mm，凉棚离露台边 550 mm；凉棚下放座位要先做 SR7.6） |
| SR7.74b | 阳台的标签压在尺寸链线上：新报的 20 条里 11 条是阳台，首次接触的方案里有 7 条（1200 深的阳台就会报）。标签放置只避开链上数字、不避开链线；要么把链线当障碍，要么让链跨过阳台。`outdoor` 没有 `label … at`，作者只能挪或改阳台 | `src/label-placement.ts`；`test/finish-fixtures/agent-ux-prefinish.arch` | SR7.74 执行者与评审 | 评审探过 | P2（已做 #1235，合并 `da38d71f`；编译器路径上限重取 #1234，裁定 SR-D12；一轮评审；余项 SR7.74i–SR7.74k） |
| SR7.74i | 工作量计数没算进 SR7.74b 新加的找位：`src/compile-work.ts` 的 `labelRelocations` 仍写"原位与每个格点"，现在还数链间空隙的位置；`ChainLines.through` 每个字每个位置扫全部链段，没有索引、没有计数，退化时 `work-counts.json` 不会红。现在有界（评审测过：2000 个地面 3117 → 3507 ms，线性） | `src/compile-work.ts`；`src/label-placement.ts` | #1235 评审 | 评审测过 | P3（已做 #1271：链线读取按段计数、先计后读，并用网格索引；网格与全扫描对照的测试） |
| SR7.74j | 链间空隙的找位用地面的外包矩形而不是轮廓（注释却说"轮廓的边"）：L 形地面（h07 的门廊）居中的位置可能落进缺口被 `pointInPolygon` 丢掉；`MAX_CHAIN_GAPS = 8` 只留一条带上前 8 段，长阳台上只试左边或上边的几段。评审的 L 形探针两边都没报，没证实；至少改注释 | `src/label-placement.ts` | #1235 评审 | 评审探过 | P3（已做 #1271，只改注释，搜索不变） |
| SR7.74k | 地面自己的边线仍会碰到它的标签：1-apartment 的"5.9 m²"压在阳台内边线上，agent-ux-prefinish 的"Balcony"的 y 碰到内铺装边。地面自己的线不算障碍（SR7.74b 之前就这样），没有规则报 | `src/label-placement.ts` | #1235 评审 | 评审看图 | P3（已做 #1271：地面标签在有不更挤的空位时离开自己的边线；"不更挤"一条有专门测试） |
| SR7.74l | 标题栏换行判断里没有字宽表的字按 1 em 计，但 Roboto 有 48 个字比 1 em 宽（最宽 2.13 em，如两倍、三倍长的破折号），全由这些字组成的值仍可能压到标题 | `src/chrome-layout.ts`、`src/text-metrics.ts` | #1275 评审 | 执行者读过字体表 | P3 |
| SR7.74c | `h23-pearlman-cabin` 的 `R` 标注线穿过房间的面积数字；这条规则不读零偏移的标注 | `docs/plans/product-roadmap/habs-benchmark/h23-pearlman-cabin.arch` | SR7.74 执行者 | 执行者渲染过 | P3（已做 #1275：`W_ANNOTATION_OVERLAP` 读 R/φ 标注线与端头；语料只多 h23 与一张缺陷图各 1 条） |
| SR7.74d | `h15` 标题栏里 "DRAWN BY" 标题压在值上 | `docs/plans/product-roadmap/habs-benchmark/` 的 h15 | SR7.74 执行者 | 执行者渲染过 | P3（已做 #1275：放不下的行把值放到下一行，按两种字体中较宽的量；没有字宽表的字按 1 em 计，比 1 em 还宽的字见 SR7.74l） |
| SR7.74e | 尺寸链线正好贴着物件的边走时，报不报取决于四分点（0.25、0.5、0.75）是否落在边上：同样 1000 mm 贴边，桌子放在 2500 报、放在 3200 不报。要让贴边的判定一致并用测试钉住 | `src/label-fit.ts` 的 `segmentEntersRing`；`pointInPolygon` 把边上的点算在里面 | SR7.74 评审 | 评审探过 | P3（已做 #1259） |
| SR7.74f | 没有测试覆盖只有端头短斜线穿过的情况，也没有测试覆盖新加的计数项 `lines × (syms + markParts)` | `src/lint/rules/annotations.ts` | SR7.74 评审 | 评审读源码 | P3（已做 #1259） |
| SR7.74g | 新的链线配对与原有检查共用一层的 `MAX_ANNOTATION_WORK`，接近上限的一层现在可能整层跳过，连原有的报告也丢；该分开计数，或钉一个真实规模的例子（与 SR7.72 相关） | 同上 | SR7.74 评审 | 评审读源码 | P3（已做 #1259） |
| SR7.1a | 展示集改回 `dims auto`（§4b 第 8 行的收尾）。第一次尝试（草稿 #1220，已搁置）只改成 3 个：riverside-house（`walls`，B 剖切加长到 (-2500,2400)->(16500,2400)）、courtyard-home（`walls`，露台桌椅南移 300）、row-houses（`all`，自行车挪 100）；其余 10 个在任何 `dims auto` 写法下都报 `W_DRAWING_OVERFLOW` 或 `W_SCALE_OVERFLOW`，页面却没有变大（SR7.1b）。所有者看过前后图后选"先修编译器，再一次改回全部 13 个"：riverside 用 `walls` 丢了总尺寸 14700/8300 与河边立面的门窗洞链，还多出房间里的零散数字（SR7.1c） | `examples/showcase/*.arch`；草稿 #1220 的前后图 | 协调者 | 看图 | P2（已做 #1242，合并 `09d7517e`；所有者看过前后图；两轮评审） |
| SR7.1b | 图纸适配把 `dims auto` 的尺寸带扣了两次：有画出的地面时，带已在量到的范围内，适配又在四边各扣一次。修法按边只扣地面没盖住的部分；评审第 1 轮查出旧写法靠运气盖住的漏洞（手写 `dim` 的偏移线与数字撑大页面边距，适配却只量端点，页面变大不报）与多层时只引第一层的错误数字，修好后嵌入包超出上限。并入 SR7.1e | `src/sheet.ts` `drawingOverrun`；`src/ir/sheet.ts` `sheetExtents`；`playground/e2e/startup-chunks.baseline.json` | SR7.1a 执行者 | 复现（cafe-bakery 18800×15600 对 35350×11990） | P2（已做 #1224，合并 `9cd8ca0d`；上限重取 #1232，裁定 SR-D11；两轮评审） |
| SR7.1c | `dims auto walls` 的质量：没有总尺寸链；在房间里打出零散的小数字（riverside-house 厨房地面上的 "100"、杂物间里的 "300"，courtyard-home 门厅与起居室边上也有）。改回展示集前要修：要么 `walls` 带上总尺寸，要么给出 `overall` 与 `walls` 合写的形式，并查清那些数字量的是什么 | `src/`（`dims auto` 链）；草稿 #1220 的 `riverside-house.after.L1.png` | 协调者看图 | 看图 | P2（已做 #1240，合并 `aea46386`：`open between` 整段打通的边界不再有 walls 链端头与墙厚数字；`walls` 下链已读出的厚度不再另标；`walls` 不带总尺寸是规定行为，没改；两轮评审；余项 SR7.1m–SR7.1q） |
| SR7.1d | README 的 playground `#z=` 链接由 `gen:doors` 重新生成，改展示方案后不必再开特殊会话改 README | `scripts/readme-permalinks.ts` | 协调者 | — | P2（已做 #1225） |
| SR7.1e | 适配规则扣的边距比版面实际用的多（版面每边取 `max(边距, 尺寸带 + 间隙)`，规则扣"边距 + 尺寸带"，底边还按标题栏与表格多扣），所以 cafe-bakery、city-apartment 页面正好是图纸大小仍报，kit-of-parts、renovation、studio-office 报 `W_SCALE_OVERFLOW` | 同 SR7.1b | SR7.1b 执行者 | 执行者量过 | P2（已做，并入 SR7.1b #1224） |
| SR7.1f | 适配不给轴线编号圈留带：`studio-office` 页面向下长 110 mm，`main` 与 SR7.1b 都不报（底边编号圈伸出 1675，尺寸只到 875） | `src/sheet.ts`；`examples/showcase/studio-office.arch` | SR7.1b 执行者 | 执行者量过 | P3（适配一半已做 #1224：适配给轴线编号圈留带，studio-office 现在报 `W_DRAWING_OVERFLOW`，`docs-site/examples.md` 暂时写明它例外；改方案让它装下归 SR7.1a，改好后去掉那句例外。已做：SR7.1a（#1242）改好方案后，`docs-site/examples.md` 的例外句已删） |
| SR7.1h | 超页警告的提示文字过时：`W_DRAWING_OVERFLOW` 只把地面、围栏、场地边界、檐线算作超出（studio-office 超出的是轴线编号圈），并说"先让出预留的页边距、不够才长页面"，而按新规则页面直接长出整段超出；`W_SCALE_OVERFLOW` 的"页边距先让"（`src/ir/sheet.ts:240` 与 `:226` 的注释）也不对了。改短改真；会动哈希这条消息的摘要（夹具、studio-office、渡轮双胞胎、h07），且动编译器块 | `src/ir/sheet.ts` | #1224 第 2 轮评审 | 评审跑过 studio-office | P2（已做 #1239，合并 `beb16f98`；两轮评审；余项 SR7.1k、SR7.1l） |
| SR7.1i | 轴线设在图外时页面悄悄变大不报：`dims auto overall` 加 `axes { x at 0, 8000, 20000 }`，A4 竖 1:100，页面 23150×29700 变大却没有诊断；不写尺寸、`x at …, 21000` 时页面 23325 也不报。`main` 上本来如此，不是回退 | `src/sheet.ts`（适配不量图外的轴线） | #1224 第 2 轮评审 | 评审探过 | P3（已做 #1276：画在建筑外的轴线计入画出范围，页面长出时报 `W_DRAWING_OVERFLOW`；有错误时不计轴线（AF3）；自动比例不变；空楼层与只有轴线的方案见 SR7.1w） |
| SR7.1j | h07 自动适配选 1:50，同时警告向下超出 711 mm：自动适配只量建筑、不量地面（ADR 0005 方案 b），选出的比例装不下画出的地面。决定是否让自动适配把地面算进去，或者改这个方案 | `src/sheet.ts` `chooseScaleDenominator`；h07 | #1224 执行者 | 执行者量过 | P3（已做 #1267，裁定 SR-D15：不改编译器，只改注释与文档） |
| SR7.1k | 没有建筑的方案（只有一大块地面）报 `W_DRAWING_OVERFLOW` 时仍说"The BUILDING fits …"与"超出来自建筑外墙面以外画出的东西"，前提不成立 | `src/ir/sheet.ts` `drawingOverflowDiagnostic` | #1239 评审 | 评审探过（A4 上只画草坪） | P3（已做 #1265） |
| SR7.1l | `docs/language-reference.md:144-146` 仍无条件地说报 `W_SCALE_OVERFLOW` 时"页面长出纸外，不裁切"；页面也可能不长（尺寸带没有链、其他层的表格更深） | `docs/language-reference.md` | #1239 第 2 轮评审 | 评审探过 | P3（已做 #1265） |
| SR7.1m | 标签放置只在与别的字相撞时才挪房名，房名压在洁具上不挪：E.18 的方案在 SR7.1c 去掉重复墙厚后"Living"留在卫生间洁具上（`all` 下 `main` 本来如此）；测试改名中间房间才重新得到引线 | `src/label-placement.ts` | #1240 评审 | 评审跑过 | P3（延后：评审确认前提只错一半，触发确实读家具，但离开格点的空位要改 `fitLabels` 的搜索，另开 SR7.1v） |
| SR7.1n | walls 链跳过内部弧墙所跨位置上的隔墙：`facade.ts` `outlineLineAt` 只要有弧跨过该位置就放弃（`if (spanGap(c, v) === 0) return null`），library-pavilion 两道通高 100 隔墙因中间的圆筒不进链，墙厚"100"因而仍单独标出 | `src/facade.ts` | #1240 评审 | 评审探过（drum.arch） | P3（已做 #1275：弧墙只在它的带在该位置确实退在立面之后、且最外直墙不碰到它时才不挡；本卡举的 library-pavilion 用 `dims auto all`，图不动；开间尺寸链也随之补回被丢的窗） |
| SR7.1o | E.18 的两个测试里，"平移后 lint 相同"那个在中间房间命名后抓不到点位读法的回退（只有按偏移 × 写法的那个还能抓，22 处）；找一个两边都抓得到的方案，或在注释里说明 | `test/equivariance-fuzz.test.ts` | #1240 第 2 轮评审 | 评审跑过 | P3（已做 #1265） |
| SR7.1p | 墙厚标注只落在横平竖直的墙段上（`src/scene-build.ts:869`，弧段跳过），只有斜墙或弧墙的厚度永远没有标注，文档却说"最长的直墙"；另 `test/lint-thickness-unplaced.test.ts` 的头注释"600 种厚度"与断言的 599 不符；`test/dim-thickness-callout.test.ts:125` 的注释说 `walls`，读的方案用 `all` | `src/scene-build.ts`；`docs/language-reference.md`；两个测试 | #1240 两轮评审 | 评审读码 | P3（已做 #1265） |
| SR7.1q | cafe-bakery 的注释与说明里的方位词和它声明的 `north down` 对不上：文件头说"高街沿北面"，新注释说 `dims auto rooms` 链在西面与南面，而按 `north down` 自动链在页面左、下，即东面与北面。自展示集加入时就矛盾，SR7.1a 新注释沿用；让文件头、说明与注释都按 `north down` 说 | `examples/showcase/cafe-bakery.arch` | #1242 第 2 轮评审 | 评审读码 | P3（已做 #1265；图上说明与标识符的方位余项见 SR7.1u） |
| SR7.1r | library-pavilion 的圆弧半径标注 R4500 的引线仍擦过三处角（东北阅读桌、该桌内端的椅子、东侧北边的柱子 50 mm）；所有者 2026-12-07 接受每桌 3 把椅子的现状。日后若半径标注能避开家具或自选落点，再回头看 | `src/`（`dim radius` 落点）；`examples/showcase/library-pavilion.arch` | #1242 两轮评审 | 评审算过引线 | P3 |
| SR7.1g | `gen:doors` 链接生成的余项：手改 README 时把一格链接改错、之后它的目标方案又变了，与它共用这个 hash 的文字链接会被悄悄改指；只有文字、不在图格里的链接在其方案变动后让生成失败；没有测试钉住"仍对的 hash 原样保留"；`test/readme-3d.test.ts:20` 又手抄一份 README 清单；围栏代码块里的链接也被改写；`POSTER_CELL` 只认双引号 | `scripts/readme-permalinks.ts`、`test/readme-3d.test.ts` | SR7.1d 两轮评审（#1225） | 评审探过 | P3（已做 #1257） |
| SR7.78 | 本地闸门钩子看不见包在脚本里的 vitest：执行者用 `Invoke-Expression` 或 `cmd /c` 的包装脚本跑了 vitest，`verdict()` 返回 null（钩子的 `bareOf` 把单引号里的命令清空后再匹配）。两个执行者都这样做过（#1219、#1221 的 PR 正文已说明）。简报已明令禁止；钩子要么认出常见包装，要么在文档里写明这是靠简报守的 | `.claude/hooks/local-gate.mjs` | #1219、#1221 评审 | 评审调过 `verdict()` | P3（已做 #1257） |
| SR7.78a | 本地闸门钩子的解析（`shellCommands`、`runs`、`hereStrings`）没有线性时间的守卫：唯一的计时测试因 `no-clock-assertions` 规则删掉了；平方级回退 CI 抓不到。可改成按步数计的测试 | `.claude/hooks/local-gate.mjs`；`test/local-gate-hook.test.ts` | #1257 第 2 轮评审 | 评审测过（20k–200k 字符 ≤35 ms） | P3 |
| SR7.1s | 没有建筑的方案报 `W_DRAWING_OVERFLOW` 时，消息已说"没有画建筑"（SR7.1k），但目录里的修复说明（JSON 的 `fix`、CLI 的 `= fix:` 行）仍说"都会把建筑缩小……或少画建筑以外的东西"。改它会动 K1、K3 的固定哈希，要重取并写理由 | `src/error-catalog/drafting.ts` 的 `W_DRAWING_OVERFLOW` | #1265 第 1 轮评审 | 评审跑过（两层只有草坪的方案） | P3 |
| SR7.1t | lint 输出仍有"最长的直墙""唯一一段直墙"的说法：`nextLongestRun` 跳过斜墙与弧墙，一种墙厚只有一段横平竖直的墙加一段斜墙时会说"唯一一段直墙"，不对。改它会动 `lint()` 与 K1、K3 | `src/lint/rules/annotations.ts`（约 879、1096–1097 行）；`src/error-catalog/drafting.ts` 的 `W_ANNOTATION_OVERLAP` 修复说明 | #1265 第 1 轮评审 | 评审读码 | P3 |
| SR7.1u | cafe-bakery 在 `north down` 下，图上画出的说明仍写"west wall is the party wall"（实际是东墙）；标识符 `let NORTH`、`g_pave_n`、`g_pave_e` 仍按旧方位命名。改说明会动 SVG（展示图、3D 海报） | `examples/showcase/cafe-bakery.arch` | #1265 第 1 轮评审 | 评审跑过 `describe()` | P3 |
| SR7.1v | 房名压在洁具上时，离开格点的空位放不到：E.18 的"Living"下方有空地，但 `fitLabels` 只在格点上找位。要改搜索，会动绘图 | `src/label-fit.ts` `fitLabels` | #1271 评审 | 评审看过渲染 | P3 |
| SR7.1w | 只画轴线的楼层（空楼层，或只有轴线的方案）不量轴线：`axes { x at 10000, 27800 }`、第 2 层 `level 2 { }` 时第 2 页 30025 宽，不报；只有轴线的方案页面长 31225/33485 mm 也不报 | `src/ir/sheet.ts`（`Number.isFinite(db.minX)` 时才量） | #1276 评审 | 评审探过 | P3 |
| SR7.75 | SR7.70 的范围比那一行写的大：花园围墙不只影响 `walls` 模式和它所在的那一面。`dims auto all` 下（`main` 上本来就这样）以及对面的立面，转角的引出线也从花园围墙的墙面起，穿过整座房子；原因在 `facadeAt`（`src/facade.ts` 约 178–181 行：那一点只有围墙这一段跨过），与 `wallChainTicks` 无关。`docs/language-reference.md` 约 2421–2425 行的说法偏窄 | 第 1 轮评审的 `gardenwall.arch`：北立面两条引出线 `-150,8900 → -150,-538.8` | #1138 第 2 轮评审 | 评审者渲染过 | P3（与 SR7.70 一起做） |
| SR7.2a | 楼层的 `keep` 越过步数预算时，这一层的墙填充超范围报错（`E_OUT_OF_RANGE`）被丢掉，只剩 `E_STEP_LIMIT`；SR7.2 把这项检查移到 `resolveLevelsImpl`，在步数用尽的楼层上提前返回 | `src/ir.ts` 的 `checkStoreyDrawnSizes`；30 km 场地、L2 有草坪、`material brick scale 30000` 的墙和吃满预算的循环加 `keep`：`main` 报两条，分支只报 `E_STEP_LIMIT` | #1141 第 2 轮评审 | 评审者跑过 | P3 |
| SR7.2b | 同一处：填充报错插在本层末尾的 `W_KEEP_VIOLATED` 之前，所以 `keep` 一步报的 `E_KEEP_*`、`E_DATUM_COMPASS` 现在排在它前面，原来排在后面。修法：记下第 7 步在 `resolveBody` 里结束的位置，在那里插入（SR7.2a 一起修） | 评审探针：`main` 是 `E_OUT_OF_RANGE@L2, E_KEEP_TARGET@L2`，分支相反 | #1141 第 2 轮评审 | 评审者跑过 | P3 |
| SR7.2c | 线宽检查（`heaviestPen`）改按本层画出的场地红线量，报错从地下室移到画地面的楼层，没有测试钉住 | `src/ir/checks.ts` 约 209 行；`level -1` 加 `level 1` 有草坪 | #1141 第 2 轮评审 | 评审者跑过 | P3 |
| SR5a.1 | 放进来的组件里写 `against <房间>.<边>`，不认组件外声明的墙：家具落在房间中线上，报 `W_FURNITURE_WALL_COLLISION`（"压进 400 mm 厚外墙 200 mm"）；同一句写在方案顶层就干净 | 展示仓库 SR5a 的 `exp/rep1.arch` 对照 `rep1b.arch` | SR5a（villa-rotonda） | 执行者复现 | P2 |
| SR5a.2 | 厚墙止于薄墙中线时穿出薄墙的另一面：800 mm 墙止于 500 mm 墙的中线，伸进房间 150 mm，房间净面积从 30.25 降到 30.13 m²（与 backlog FS.1 同类，那条是 3D） | `exp/rep8.arch` | SR5a | 执行者复现 | P2 |
| SR5a.3 | 多边形里一段 `arc (0,3000) radius R (0,0)` 报 "Unknown function "R""，提示却是"did you mean "R"?"；写成 `R * 1` 才行 | `exp/rep3.arch` | SR5a | 执行者复现 | P2 |
| SR5a.4 | 采光井立面上的窗：`dims auto all` 报 `W_OPENING_NOT_DIMENSIONED`，照提示手写的尺寸又报 `W_DIM_INSIDE` 与 `W_DIM_OVERLAP`（175 mm 的一段），两边都干净不了 | `exp/rep4.arch`、`rep4b.arch` | SR5a（railroad-apartment） | 执行者复现 | P2 |
| SR5a.5 | `dims auto overall` 仍给每段弧画半径引线：villa 的 24 根柱子各一条 R178.5 | `exp/rep7.arch` | SR5a | 执行者复现 | P2 |
| SR5a.6 | `dim clear` 量不了穿过圆形房间的对角线，报 `W_DIM_NO_WALL` | villa 的鼓形墙之间 | SR5a | 执行者报 | P3 |
| SR5a.7 | `set wall(height: NAME)` 把名字当文字，报 `W_SET_VALUE_WORD` 且不生效，只能写数字 | `set wall(height: H)`，`let H = 3000` | SR5a | 执行者报 | P3 |
| SR5a.8 | 没有螺旋楼梯：villa 角上的服务梯一旦写了 3000 mm 层高就报 `W_STAIR_TOO_STEEP`（差 457 mm），所以方案不写层高，lint 跳过楼梯检查 | villa-rotonda 的 `Scala` | SR5a | 执行者报 | P3（先判是否加 `spiral`） |
| SR5b.1 | `outdoor … polygon` 不收弧边（`room polygon` 收），报的 `E_PARSE` 却说"An outdoor … polygon needs at least 3 points"，误导；弧形的台阶环、铺地带只能写成折线 | archlang-showcase#8 正文 | SR5b（tempietto、pantheon） | 执行者复现 | P2 |
| SR5b.2 | 墙的自由端沿弧的切线方向切成方头：厚弧墙的 t/2 端头出了圆，接壁龛或凹室时多出或留缝；`describe` 的 `bbox_outer` 不算端头：`wall exterior thickness 1000 { (0,0) arc (3000,0) radius 3000 }` 的墨迹 x −683..3683，`bbox_outer.w` 3500 | archlang-showcase#8 正文 | SR5b | 执行者复现 | P2 |
| SR5b.3 | 两端相距 2–5 mm 的开口弧环，墙体填充画成弦多边形而不是环；写成闭合环才对 | archlang-showcase#8 正文 | SR5b | 执行者报 | P2 |
| SR5b.4 | 一段弧墙的面与另一段相切处，墙体填充的并集留白缝（pantheon 凹室墙 9 ft 时；tempietto 墩与壁龛交接处的楔形白缝仍在图上）；还没有最小复现 | pantheon、tempietto 的 `plan.png` | SR5b 与两轮评审 | 执行者与评审报 | P2 |
| SR5b.5 | `place` 只能转四分之一圈，也没有 `sin`/`cos`：圆形建筑的斜向构件要手算三角（tempietto 的正弦表 `Q`） | archlang-showcase#8 正文 | SR5b | 执行者报 | P3 |
| SR5b.6 | `north down` 把 N 字画在箭头下方，压到顶边的尺寸线上 | archlang-showcase#8 正文的复现 | SR5b（pantheon） | 执行者复现 | P2 |
| SR5b.7 | `finish` 给历史建筑的房间摆现代家具（床、衣柜、餐桌）；只能 `finish --only sheet` | archlang-showcase#8 正文 | SR5b（monticello、faun） | 执行者报 | P3 |
| SR5b.8 | `dims auto all` 给闭合环的每根柱子都画半径（faun 列柱 R125 ×44），并引出 `W_SCALE_OVERFLOW`；与 SR5a.5 同源，一起修 | archlang-showcase#8 正文 | SR5b | 执行者复现 | P2 |
| SR5b.9 | 把组件命名为 `column`：`column(1, 2)` 只报 `E_PARSE Expected "at" but found "("`，不提示 `column` 是保留的元素词 | archlang-showcase#8 正文 | SR5b | 执行者复现 | P2 |
| SR5b.10 | 现代的采光与洁具 lint 套在历史房间上（经门厅采光的卧室、没有坐便器的 privy、浴室），只能改 `uses` 绕开；faun 有 39 间房不分类、跳过房间检查。要判是否加"历史/示意"模式或"由庭院采光"的事实 | archlang-showcase#8 正文 | SR5b | 执行者报 | P3 |
| SR5b.11 | 厚弧墙不能开壁龛或凹室，只能拆成几段加壁龛弧，再手算端头补偿（SR5b.2）；要判是否加 `niche`/`recess` | archlang-showcase#8 正文 | SR5b | 执行者报 | P3 |
| SR5b.12 | pantheon 内墙面在放置的墙段方头与凹室墙相接处有小折角；多半与 SR5b.2 同源，没有确认 | pantheon `plan.png` 左上的凹室 | SR5b 第 1 轮评审 | 评审报 | P3 |
| SR5b.13 | 房间地面一直画到墙面就过不了门的判断（`W_ROOM_DISCONNECTED`、`W_NO_ENTRANCE`），地面要离墙面约 150 mm，门槛处留下白带；现用一小块 `outdoor paving` 门槛补上 | archlang-showcase#8 正文 | SR5b（tempietto） | 执行者复现 | P2 |
| SR5b.14 | 展示仓库：tempietto 的叠加标签 2、3 压在台阶环与一根柱子上，文字底衬抹掉下面的线 | tempietto `plan-annotated.png` | SR5b 第 2 轮评审 | 评审报 | P3（展示仓库） |
| SR5b.15 | 展示仓库：faun 的 n、w、v 三间房面积字压墙 | faun `plan.png` | SR5b 第 2 轮评审 | 评审报 | P3（展示仓库） |
| SR5b.16 | 展示仓库：monticello 封面的裁切在顶边留下孤零零的"108 ft 7 in"尺寸字 | monticello `cover.png` | SR5b 第 2 轮评审 | 评审报 | P3（展示仓库） |
| SR5c.1 | 没有大型车辆家族：消防站、公交场站、装卸区没有可放的车；`furniture car … size 2500x9000` 画成拉长的轿车 | archlang-showcase#9 正文 | SR5c（fire-station） | 执行者复现 | P3 |
| SR5c.2 | 楼上只由共用楼梯到达的楼层，lint 的覆盖行说"the storey has no way in"，像是缺陷 | 两个 `level`、同一 `stair id`、只有一层有外门 | SR5c（mountain-hut） | 执行者复现 | P2 |
| SR5c.3 | 没有 `site` 时，多一个后门就认不出主入口（`mainEntrance` 平局，`door: null`），环路与私密检查只以覆盖行跳过、不报警告 | archlang-showcase#9 正文 | SR5c（fire-station） | 执行者复现 | P2 |
| SR5c.4 | `treadmill` 的字形看起来像浴缸 | fire-station 第 1 轮评审的放大图 | SR5c 第 1 轮评审 | 评审复现 | P2 |
| SR5c.5 | 室外地面的标签在图纸比例下太淡（Apron、Return lane、Drill yard 几乎看不见） | 三个方案的 `plan.png` | SR5c 第 1 轮评审 | 评审报 | P3 |
| SR5c.6 | 展示仓库：hut 的储藏间在楼上、餐桌间距偏紧 | mountain-hut | SR5c 第 1 轮评审 | 评审报 | P3（展示仓库） |
| SR5c.7 | 展示仓库：消防站公众一侧没有厕所、办公与培训合一、没有器材与呼吸器库（与 SR5c.14 合并） | fire-station | SR5c 两轮评审 | 评审报 | P3（展示仓库） |
| SR5c.8 | 室外地面只能写折线多边形，池塘是多棱的（与 SR5b.1 同类） | tea-pavilion | SR5c | 执行者报 | P3 |
| SR5c.9 | 3D 预览里竹子画成一排杆子 | tea-pavilion 的 3D 海报 | SR5c 第 1 轮评审 | 评审报 | P3（archlang-3d） |
| SR5c.10 | 展示仓库：多层方案的封面只画最低一层 | mountain-hut `cover.png` | SR5c 第 1 轮评审 | 评审报 | P3（展示仓库） |
| SR5c.11 | 展示仓库：`preview3d:check` 只比字节数，不比哈希 | `scripts/preview3d.mjs` | SR5c 两轮评审 | 评审报 | P3（展示仓库） |
| SR5c.12 | `walls from rooms { except … }` 加 `wall … around [room]` 单独砌一间房后，`describe` 不给 `gross_internal_area_m2`（`exterior-ring-subdivided`）；至少在 spec 里写明 | fire-station 的车库 | SR5c | 执行者报 | P3 |
| SR5c.13 | 展示仓库：hut 西侧尺寸的引出线压在疏散梯的落脚铺地与平台边上 | mountain-hut `plan.L1.png`、`plan.L2.png` | SR5c 第 2 轮评审 | 评审报 | P3（展示仓库） |
| SR5c.15 | 展示仓库：tea 叠加标记 3、4 碰到南窗与准备间的角 | tea-pavilion `plan-annotated.png` | SR5c 第 2 轮评审 | 评审报 | P3（展示仓库） |
| SR5d.1 | /showcase 的清单只自证：`docs/showcase.json` 与图片可以一起手改而测试全绿（评审把 pantheon 与 tempietto 的链接、图片对调后 31 项全过）。要一个 CI 任务按 `manifest.commit` 克隆展示仓库、重跑 `sync:showcase` 并逐字节比对，并让钩子也守住 `showcase.json` 与图片 | #1183 评审的植入 D、G | SR5d 评审 | 评审复现 | P2 |
| SR5d.2 | 展示仓库：railroad-apartment 的 `overlay.json` 与标注图仍写 "Only the street and rear walls can hold glass"（/showcase 用 `plan.png`，不受影响） | 展示仓库 | SR5d | 执行者报 | P3（展示仓库） |
| SR5d.3 | mountain-hut 在 /showcase 的图只画一层，说明却讲两层（与 SR5c.10 同源） | /showcase | SR5d | 执行者报 | P3 |
| SR4b.1 | `finish` 不给相对定位的房间（`room id=b right-of a …`）摆家具，理由说"关系房间没有固定的 `at`"，还建议改用坐标；手写 `furniture … in b anchor …` 在这种房间里 `--strict` 干净。`src/furnish.ts:507-518` 的判断与 `src/elements/furniture.ts:863-864` 的注释都过时；`skills/archlang/SKILL.md:188-198` 推荐的正是这种写法 | 评审复现 | #1175 执行者与第 1 轮评审 | 复现 | P2 |
| SR4b.2 | `finish` 加的 `title { project "<方案名>" }` 在方案名超过约 25 个字符时报 `W_TITLE_OVERFLOW`，lint 干净的方案经 `finish` 后过不了 `--strict` | `plan "Twenty-six chars plan name"` 跑 `finish` 再 `validate --strict` | #1175 执行者与第 1 轮评审 | 复现 | P2 |
| SR6.8 | playground 的 `/examples/*.html` 把中线面积标成楼面面积，别处都是净面积 | `playground/scripts/gen-static.mjs` 的面积行 | SR6 巡检 | 逐页看 | P3 |
| SR6.9 | playground 选图器的 "Showcase" 组只有 riverside，"Showpiece" 是旧的 hillside villa，展示集散在别的组 | `playground/src/examples.ts` 的分组 | SR6 巡检 | 逐页看 | P3（动 e2e 的组名） |
| SR6.12 | `examples/showcase/garden-courtyard.arch` 开头的注释是内部话（"visual-assets tranche"、测试路径），源码在 /examples 公开 | 该文件 1–6 行 | SR6 巡检 | 逐页看 | P3（动摘要钉子） |
| SR6.1a | `githubSlug` 不处理 `_` 强调，标题里有 `_x_` 时锚点算错 | `docs-site/link-rewrite.mjs` | SR6.1 评审 | 评审报 | P3 |
| SR6.1b | 同页链接改写找不到目标时静默放过，不让构建失败 | `docs-site/link-rewrite.mjs` | SR6.1 评审 | 评审报 | P3 |
| SR6.1c | 链接守卫只扫 Markdown，不扫 HTML 与 Vue 里写死的 `href` | `test/docs-site-links.test.ts` | SR6.1 评审 | 评审报 | P3 |
| SR6.1d | 隐私页链接 `PRIVACY_URL` 没有守卫 | 同上 | SR6.1 评审 | 评审报 | P3 |
| SR6.1e | 跨页链接仍先按 VitePress 再按 GitHub 的次序查锚点，与同页链接相反 | `docs-site/link-rewrite.mjs` | SR6.1 评审 | 评审报 | P3 |
| SR6.1f | `dropEmphasis` 有两种情形与 GitHub 不同：`_` 紧挨符号（`×`、`€`）时 GitHub 不当强调、markdown-it 当；转义的反斜杠后的 `_`（`\_x_`）被当成已转义。仓库里现在没有这样的标题 | `docs-site/link-rewrite.mjs` | SR6.1a–e 评审（#1202） | 评审跑过 `gh api markdown` | P3（已做 #1219） |
| SR6.1g | 同页死链的报错注释说"死链"，其实 `<a id>`、setext 标题、引用块与列表里的标题、`#top`、注释与缩进代码里的链接也会报；注释应写"没有对应的 ATX 标题" | `docs-site/link-rewrite.mjs` | SR6.1a–e 评审（#1202） | 评审跑过 | P3（已做 #1219） |
| SR6.1h | SR6.1c 的 href 扫描漏掉绑定到常量的链接：`IsIsntTable.vue` 的 `LIMITS.link`（"/from-an-image"）、`.vitepress/config.ts` 的 `href: "/brand/…"` | `test/docs-site-links.test.ts` | SR6.1a–e 评审（#1202） | 评审读代码 | P3（已做 #1219） |
| SR6.2a | 侧滑巡检 spec 里关于 trace 的注释与配置不符 | `docs-site/e2e/no-sideways.spec.ts` | SR6.2 评审 | 评审报 | P3 |
| SR6.2b | 侧滑巡检不检查页面返回 200 | 同上 | SR6.2 评审 | 评审报 | P3 |
| SR6.2c | `settle()` 等隐藏的小部件时可能一直等到超时 | 同上 | SR6.2 评审 | 评审报 | P3 |
| SR6.2d | `fixtures.ts` 里 ADR 的路由过滤是手抄的，不从源头派生 | `docs-site/e2e/fixtures.ts` | SR6.2 评审 | 评审报 | P3 |
| SR6.2f | 侧滑巡检给 `/examples` 每次 `settle` 限 30 s（测试预算的三分之一），没有 CI 上导航与两次 settle 各用多少时间的分项数据：CI 上整条测试 48.3 s，若一次 settle 占去大半，余量只剩约 4 s；`retries: 1` 会把偶发失败藏住 | `docs-site/e2e/no-sideways.spec.ts` 的 `settle` | SR6.2a–d 评审 | 评审读 CI 日志 | P3 |
| SR6.2g | `settle` 改用 `expect.poll` 后，回调里 `page.evaluate` 抛错（例如执行上下文被销毁）会立刻让测试失败，不再重试（Playwright 1.64.1 的 `invokePollMatcher` 只重试失败的匹配） | 同上 | SR6.2a–d 评审 | 评审读源码 | P3 |
| SR6.2h | 四个测试仍手抄 ADR 文件过滤，应从 `docs-site/adr-pages.mjs` 引 `adrFiles` | `test/docs-indented-code.test.ts:29`、`test/docs-page-meta.test.ts:162`、`test/docs-site-links.test.ts:36`、`test/docs-sync-list.test.ts:159` | SR6.2a–d 执行者 | 执行者报 | P3 |
| SR6.2i | 侧滑巡检的 `[timing]` 行把 `fonts.ready` 的等待也算进 settle，而上限只管轮询；轮询中途抛错被越过时只记日志、不断言，自己重载的页面会悄悄通过。要单独计时轮询，并决定是断言没有越过的错误还是写明这个取舍 | `docs-site/e2e/no-sideways.spec.ts` | SR6.2f–h 评审 | 评审读源码与 CI 日志 | P3（已做 #1219） |
| SR6.1i | 同页死链报错的新说法（#1219）说"列表项里的标题不算"，代码其实接受单独缩进成行的列表项标题（GitHub 也把它渲染成 `<h2>`），只有 `- ## Roof` 这种写法报；另一面，`<details>` 里的 `## 标题` 被当成标题，GitHub 却按原文渲染，死链能过构建（`main` 上本来就这样） | `docs-site/link-rewrite.mjs` | SR6.1f–h 第 2 轮评审（#1219） | 评审跑过 `gh api markdown` | P3（已做 #1257） |
| SR6.3a | 纯文本的 `/3d.md` 仍放整张图纸，页面已换成只画图本身 | `docs-site/site-markdown.mjs` | SR6.3 评审 | 评审报 | P3 |
| SR6.3b | /3d 海报"只画第 1 层"的检查靠两种排序一致，可改用清单里的 `plan.level` 直接比 | `docs-site/sync-docs.mjs` | SR6.3 评审 | 评审报 | P3 |
| SR6.3c | 缩略图测试里"超过 10 个有图纸的方案"的下限依赖测试次序，单跑会假红 | `test/playground-examples-rows.test.ts` | SR6.3 评审 | 评审报 | P3 |
| SR6.3d | 首次访问时 Share 菜单的按钮在第一次渲染前都是 disabled，键盘用户按一次 Tab 就离开菜单 | `playground/src/main.ts`、`index.html` | SR6.3 评审 | 评审读代码 | P3（无障碍） |
| SR6.3e | 场地大的方案（riverside-house、garden-cottage 等）缩略图里房子很小，框的是整个图而不是建筑 | playground 缩略图 | SR6.3 执行者 | 执行者报 | P3 |
| SR6.5a | /examples 的样张网格只用容器查询，不支持容器查询的旧浏览器在手机上排成 3 列 | `SheetGrid.vue` | SR6 CSS 包评审 | 评审读 CSS | P3 |
| SR6.17a | 舞台阴影的守卫只读 CSS 文本，换个选择器（`.pz-viewport svg`）或 `-webkit-` 前缀就绕过；应在 e2e 里查计算样式 | `playground/test/stage-paint.test.ts` | SR6.17 评审 | 评审复现 | P3 |
| SR6.18 | README 有三处仍说 "3D view"（第 45、50、54 行），公开名是 "3D preview"；README 是生成文件 | `README.md`（`gen:doors`） | SR6 文案包评审 | 评审 grep | P3 |
| SR6.19 | archlang-3d 的无障碍名仍是 "3D view"，读屏会念 | `packages/archlang-3d/src/replay/view-dom.ts:30,59` | SR6 文案包评审 | 评审 grep | P3（archlang-3d） |
| SR6.20 | README 第 104 行把 ArchCanvas 说成 "a hosted app built on ArchLang"，没用 "AI architectural designer" | `README.md` | SR6 文案包评审 | 评审 grep | P3 |
| SR6.21 | SR6.11、SR6.13、SR6.16 没有回退守卫：`BANS_3D` 不禁 "3D view"，页脚的 ArchCanvas 文字没人钉 | `test/docs-home-copy.test.ts` | SR6 文案包评审 | 评审读测试 | P3 |
| SR6.22 | 退役的影视地址仍在测试与缺陷语料里（不进 npm 包、不上站） | `test/annotation-collisions.test.ts`、`test/defect-corpus/annotation-collisions/title-overflow*.arch` | SR6 文案包评审 | 评审 grep | P3 |
| SR6.23 | `spec.llm.md` 离 30,000 字符上限只剩 5 个字符，下一次加内容必须先删 | `test/llm-spec-drift.test.ts` | SR6 文案包 | 执行者报 | P3（调高上限归所有者） |
| SR6.4a | ADR 守卫的卡号前缀 `CARD_PREFIXES` 是手抄的，应从 `docs/plans/**/cards.md` 派生；去掉了"波号"模式（会误报窗号 W1、W2），波号不再受守 | `test/adr-public-copy.test.ts` | SR6.4 评审 | 评审读测试 | P3 |
| SR6.4b | `docs/plans/product-roadmap/rulings.md` 约第 520 行仍逐字引用所有者的聊天原话（ADR 0036 已改为转述） | 该文件 | SR6.4 评审 | 评审 grep | P3（要不要改由所有者定） |
| SR4b.4 | `furnish` 的 `nowhere()` 理由仍说"墙没有自己的 `id=` 给 `against wall` 指名"，SR4b.1 之后没名字的墙也能用锚定写法，这句理由不再成立 | `src/furnish.ts` | SR4b.1 评审 | 评审复现 | P3（已做 #1221） |
| SR4b.5 | ADR 0025 第 157–161 行"放不下的房间由编译检查拒绝"不准：房间放不下是 `E_LAYOUT_*` 错误，`finish` 整个方案都不改 | `docs/adr/0025-furnish-as-explicit-transform.md` | SR4b.1 评审 | 评审读文档 | P3（已做 #1221） |
| SR4b.6 | `src/lint/fixture-paste.ts` 文件头与第 205 行的注释过时（说 `at (x,y)` 路径覆盖关系房间） | 该文件 | SR4b.1 评审 | 评审读代码 | P3（已做 #1221） |
| SR4b.10 | 用 `walls from rooms` 的方案里，`finish` 给厨房的说明让作者去给墙起 `id=`，可这种墙没有可写的名字（`docs/language-reference.md:1225`）：h08-grant-kohrs、haus_winders、mask-to-plan 的例子里厨房永远摆不上。说明要换成作者写得出来的补救，或 `furnish` 给推导出的墙一个可引用的名字 | `src/furnish.ts` `wallRef` | SR4b.4 评审（#1221） | 评审探过 | P3（已做 #1256） |
| SR4b.7 | `finish` 缩短标题时按码点切，会切开组合字符（`Cafe\u0301` 丢重音）与 ZWJ 表情；改用字素切分前要先确认 `Intl.Segmenter` 在 Node 18/20/22 上结果一致（`compile()` 必须确定） | `src/finish.ts` `fittedProject` | SR4b.2 评审 | 评审复现 | P3（已做 #1256） |
| SR4b.8 | 退回到最后一个整词会几乎什么都不剩（`"A Supercalifragilistic… house"` → `"A…"`），并让两个 fidelity 方案得到同一个标题；退回丢掉超过约一半时应在词中切 | 同上 | SR4b.2 评审 | 评审复现 | P3（已做 #1256） |
| SR4b.9 | 没有测试能抓到 `fittedProject` 里手抄的上限（测试用 `titleValueFits` 自己找边界） | `test/finish.test.ts` | SR4b.2 评审 | 评审读测试 | P3（已做 #1256） |
| SR4b.11 | 两个 fidelity 方案仍得到同一个标题："Min Bedroom Flat (faithful)" 与 "(laundered)" 都缩成 `Min Bedroom Flat…`（整词保留 16/24 个字符，超过一半，按 SR4b.8 的规则不在词中切）；分开它们要约三分之一的门槛，或读别的方案（`finish` 做不到） | `src/finish.ts` `fittedProject` | #1256 执行者与评审 | 执行者跑过 | P3 |
| SR4b.12 | 标题切分仍会切开几类字素：韩文组合字母（ᄀ+ᅡ+ᆨ）、泰文 SARA AM（U+0E33）、天城文 virama 连写、阿拉伯文前置符（U+0600）、CR LF；`\p{M}` 跟运行时的 Unicode 表（U+1E5EE 在 Node 26 算记号、Node 18 不算）。CHANGELOG 已照实写；要彻底，需手写这些范围并在 Node 18/20/22 上钉住 | `src/finish.ts` | #1256 两轮评审 | 评审对照 `Intl.Segmenter` | P3 |
| SR2c.1 | 材料 `none` 在图例里的字就是 "none"，旁边的色块却是实心（`none` 是实心填充）；ferry-terminal 用 `sheet text { none "glass balustrade" }` 绕过，核心应给它一个有意义的默认字（会动 `materials.arch` 的图，要钉子与理由） | `src/sheet-tables.ts:349-350`、`src/hatches.ts:471-481` | SR2c 评审 | 评审复现 | P3 |
| SR2c.2 | 自动扶梯在下层平面里整段画人字纹，上端落地（高于剖切面）应画虚线；下层的 "DN" 写在上端，那一层上不去 | `src/elements/vertical-glyphs.ts:173-188` | SR2c 评审 | 评审看图 | P3 |
| SR2c.3 | archlang-3d 不画自动扶梯与电梯（`v0-omits-vertical-transport`），ferry-terminal 没有 /3d 资源；CHANGELOG 的"3D 预览画了除扶梯以外的部分"漏了电梯 | `packages/archlang-3d/src/scene3d/build.ts:517-528` | SR2c 评审 | 评审读代码 | P2（archlang-3d） |
| SR2c.4 | `describe()` 不知道 ferry-terminal 的柱廊对码头敞开（开口必须落在墙上），第二条疏散路线在 `circulation` 里绕回大厅 | `examples/showcase/ferry-terminal.arch` 的 `r_loggia` | SR2c 第 2 轮评审 | 评审读 describe | P3（语言） |
| SR2c.5 | ferry-terminal 楼梯间的外门宽 1000（净宽 940），比 1400 的楼梯窄，且开向种植池 | 同上第 103 行 | SR2c 第 2 轮评审 | 评审量过 | P3 |
| SR4b.3 | L 形外轮廓上 `dims auto rooms`/`all` 量到空着的角，`overall` 的引出线也穿过缺口，lint 不报 | `l-shape` 方案 | #1175 执行者与第 1 轮评审 | 复现 | P3 |
| SR4c.6 | README 的 5 张展示图仍是整张 A3 图纸，图太小；`llms.txt` 第 45 行仍是 `studio.arch` 的 `<arch-plan>` 示例。两处都是生成文件钩子守着的文件，要在用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动的会话里改：`gen:example-svgs` 另写 `examples/showcase/<plan>.drawing.svg`（`<plan>.svg` 仍等于 `arch compile`），README 指向它 | #1171 第 1 轮评审 | 评审者读码 | P2（已做 #1230：特殊会话写成，修正轮由普通执行者做，两轮评审） |
| SR4c.10 | 只画图本身之后，README 里的方案图仍然小：图格是 `width="100%"`，图本身只放大 1.02×（garden-cottage）到 1.59×（city-apartment），房间名在 280 px 宽的格子里约 2–4 px。要另想办法：减少列数、裁成局部、或单独为 README 出一套更大字号的图 | `README.md` 的展示图格；`scripts/gen-example-svgs.ts` | SR4c.6 评审（#1230） | 评审量过 | P2（已做 #1266，所有者开的特殊会话） |
| SR4c.11 | 5 张整张图纸的 `examples/showcase/<plan>.svg` 现在没有任何地方嵌入，测试"每个生成的 SVG 都被 README 嵌入"因为把 `.drawing.svg` 折回方案名而仍然通过；这 5 个文件（约 800 KB）照样随 npm 包发布（`package.json` 的 `files` 含 `examples`）。决定留还是撤，并让守卫说实话 | `scripts/gen-example-svgs.ts` `README_SVGS`；`test/example-svgs-drift.test.ts` | SR4c.6 评审（#1230） | 评审读码 | P3（已做 #1267，裁定 SR-D14） |
| SR4c.12 | `test/example-svgs-drift.test.ts` 的 `SVG_REF` 把 README 与 `docs/overview.md` 里任何裸的 `examples/…svg` 文字都算"嵌入"，也没有结尾边界（`examples/x.svgz` 读成 `x.svg`）：正文或代码块里提到 `examples/house.svg` 会误红，反引号里提到某个 `.drawing.svg` 会让"生成了却没人嵌入"误绿。现在的 25 处引用都对。要锚定在 `src=`、`](`、`href=` 上，并在 `.svg` 后加边界 | `test/example-svgs-drift.test.ts` | SR4c.6 第 2 轮评审（#1230） | 评审探过 | P3（已做 #1257） |
| SR4c.13 | 示例 SVG 的守卫只比生成器的清单与页面嵌入的文件，两边都不在的手提交 SVG 看不见（今天是 `examples/clinic.svg`，没有生成器，见 RM7.4）；`<img srcset>`、`<picture><source>`、`raw.githubusercontent.com` 的绝对链接也不算嵌入 | `test/example-svgs-drift.test.ts`；`scripts/gen-example-svgs.ts` | #1267 第 1 轮评审 | 评审探过 | P3 |
| SR4c.7 | "It checks itself"两张图共用一个 viewBox，白底却大小不同（6010.4 对 6124.8 宽），外圈露出 `--paper` 米色条；#1171 起底边也多一条。照"改一个数"那对的 `framed()` 做法统一 | 构建后的 `public/home/first-room.W_BEDROOM_NO_WINDOW.*.svg` | #1171 第 2 轮评审 | 评审者渲染过 | P3 |
| SR4c.8 | README 格子守卫（`test/helpers/readme-plan-cells.ts` 的 `PLAN_SRC`）只认引号里的 `./examples/…svg`：不带引号、根路径、带查询串、尖括号或引用式 Markdown、raw.githubusercontent 的地址都静默跳过。应宽松匹配后要求严格写法 | 评审用 tsx 重放 | #1171 第 2 轮评审 | 评审者跑过 | P3 |
| SR4c.9 | 首页画廊表（`HomeGallery.vue` 的 PLANS）靠一条正则读：多一个空格那行就被漏掉，构建只在总数掉出 6–8 时才失败，否则要到 e2e 才发现 | 评审植入探针 | #1171 第 2 轮评审 | 评审者跑过 | P3 |
| SR4c.1 | CI 的 3D 端到端测试在软件模拟显卡（SwiftShader）下，带 `paper` 的方案首屏框住图后要重画的阴影线多得多，每个测试多花约 10 个显卡进程 CPU 秒，3D 用例时长翻倍（22 s 对 10.3 s），等待只好放到 15 s。真实显卡上只慢约 0.25 s。修法：3D 视图打开时跳过滑入，或让 3D 用例打开不带 `paper` 的方案 | `pan-zoom.ts` 的 `setFrame`，`main.ts` 的 `framePlan` | #1159 第 2 轮评审 | 评审者量过 | P3 |
| SR4c.2 | 事实行改成一行后，窄手机上看不到面积口径：默认方案在 360 px 只显示到 "(n"，320 px 只显示到 "105.61"；Two-bed 在 320 px 只显示到 "72.48 m"。`panels.css` 注释说"末尾是楼层"，在这些宽度不对 | 360、320 px 的探针 | #1159 第 2 轮评审 | 评审者量过 | P3 |
| SR4c.3 | 手机首屏框住图以后，riverside 的房间名仍只有 5.78 px（390 × 844）；"看得清"的断言（≥ 8 px）只在 1280 × 720 跑 | 390 × 844 的探针 | #1159 第 2 轮评审 | 评审者量过 | P3 |
| SR4c.4 | `rerasterAfterGlide` 不会被 `settle()` 或被取消的过渡清掉（例如滑入途中打开 3D），之后无关的滑入会重绘一次；在 frames 回复到达前切楼层也会丢掉这次框选（`main.ts:1098` 的 `show()` 重置 `framing`）。无害，没有测试 | `playground/src/main.ts` | #1159 第 2 轮评审 | 评审者读码 | P3 |
| SR4c.5 | 编辑模式开机（`/#edit`）因默认方案变大而变慢：0.97–1.09 s 对 0.61–0.63 s，riverside 编译 372–399 ms 对 179–186 ms | 评审探针 | #1159 第 2 轮评审 | 评审者量过 | P3（先判是否接受） |
| SR7.76 | 岛台的灶台符号画在离岛台端头约 6 % 长度处（`src/elements/glyphs-kitchen.ts:438`）：2.4 m 的岛台上灶板离北端只有 144 mm，短于 `furnish` 自己用的 305 mm 灶台落锅位（`src/furnish.ts:662`）；短于约 5.1 m 的岛台都这样。lint 只把 `stove` 当灶台（`isCookingSurface`，`src/lint/clearance-measure.ts:46`），岛台上的灶台没有任何检查 | `riverside-house` 的岛台（#1152） | #1152 第 1 轮评审 | 评审者量过 | P2 |
| SR7.77 | 没法画岛台上方的吸油烟机：`range_hood` 在目录里只能靠墙（`src/fixtures-catalog.ts:655`），放在岛台上方报 `W_FIXTURE_FLOATING`，所以灶台在岛台上的厨房图上没有排烟 | 三个探针都报 | #1152 第 1 轮评审 | 评审者跑过 | P3 |
| SR7.76a | SR7.76 只做了绘图一半：岛台画的灶台仍不算灶台（`W_HOB_UNDER_WINDOW`、`W_HOB_FRIDGE_GAP` 与灶台事实、`clearancesClear`、`isLowUnit`、`furnish` 次序都只认 `stove` 一词，且量整个台面）。要一个绘图与 lint 共用的"灶板矩形"，让这些读者量灶板，逐条列出语料变化；不碰 `W_HOB_NO_LANDING`（#1092） | `src/elements/glyphs-kitchen.ts`、`src/lint/clearance-measure.ts` | SR7.76 执行者（#1203） | 执行者读代码 | P2（已做 #1247，合并 `e70fc84e`；两轮评审） |
| SR7.76b | 刚过 305 mm 门槛时灶板几乎居中（866×371：端头 305、另一侧 305.01），手性只靠四位小数保住；没有测试钉住严格的 `>`（886×400 等处改成 `>=` 就正好居中）。补一条断言，考虑留出余量 | `src/elements/glyphs-kitchen.ts` `hobEndGap`、`test/glyphs-kitchen.test.ts` | SR7.76 评审（#1203） | 评审量过 | P3（已做 #1221） |
| SR7.76c | hillside-villa 的灶板（x 9505–10117）现在正对两张吧凳（9500–9900、10100–10500），原来只对一张；像 riverside 那样把吧凳挪到没灶台的一半 | `examples/hillside-villa.arch:173-175` | SR7.76 评审（#1203） | 评审量过 | P3（语料示例，钉子会动） |
| SR7.4a | `repair` 的挪动只绕开会相撞的件（SR7.4 起与 lint 一致）以后，偶尔留下 `main` 原来顺带清掉的重叠：`main` 把电视挪离斗柜时顺带分开了两台电视，现在电视留在斗柜上方（对），第二台电视却放不下，报"在两个位置之间循环"。输出不比输入差，也都报了出来；语料里没有这种方案 | 评审的随机方案里 1,600 个有 11 个；复现：起居室里 `armchair`、`dresser at (1000,3300) 1900x800`、`tv at (1900,3000) 1400x1000`、`tv at (1300,3300) 1700x900 rotate 270` | #1149 第 2 轮评审 | 评审者跑过 | P3（先判是否接受为限制） |
| SR7.4b | 3D 包的守卫测试 `low-under-tv.test.ts` 逐行读核心目录的源码找 `low`：写成共享常量（`buffet: SIDEBOARD_SPEC,`）的词会被静默跳过；带引号的键会记到前一个词名下。改成经公开的 `lint()` 枚举，或核对读到的键数与目录一致 | `packages/archlang-3d/test/low-under-tv.test.ts:28-42` | #1149 第 2 轮评审 | 评审者改源码试过 | P3 |
| SR7.4c | lint 层的测试只覆盖 7 个 `low` 词里的 2 个（sideboard、dresser），语句先后只测了 `tv_unit`；`test/repair-no-worse.test.ts:72` 的注释里写了 PR 编号 | `test/clear-of-floor-furniture.test.ts:120-126` | #1149 第 2 轮评审 | 评审者读码 | P3 |
| SR7.2d | 场地红线在 `relocateLabels`、`fitLabels` 里算作障碍：画红线的页面上房间名被挤小或换行（`library-pavilion` 的 L2 在 SR7.2 之前两处 "Accessible WC" 缩到 200 字号）。#1141 之前就是这样 | `src/label-placement.ts` 的 `underLabels` 不排除 `C-PROP` | #1141 执行者与第 1 轮评审 | 评审者读码 | P2 |

**已知的限制，不开卡：**

- 3D 不画阳台和挑空的栏杆，`PREVIEW_LIMITS` 已写明。
- `section` 只画两端的剖切符号，不出剖面图：核心与 3D 包都不出剖面，这是铁律。
- `while` 已弃用。
- 图纸自动排版在图下留白，归 RM9.34 的图纸排版设计稿，这里不重复。

## 4b. 排期

排期的规则：

- 执行者可以并行，前提是内存安全：派新执行者前空闲内存至少 4 GB，低于 2.5 GB 不再派；改同一批文件或要重钉同一批 golden 的卡（绘图改动）仍然串行；重任务（`check:quick`、`docs:build`、构建、渲染）跨执行者一次一个，走重任务锁（`docs/agents/orchestration.md` § Heavy lock）。
- 绘图改动先过绘图铁律（`docs/agents/iron-laws.md`）：绘图不移动语料的 `describe()` 与 `lint()`，字形不新增手性。动到 SVG 字节的卡，由执行者给出语料改动前后的对比，不为变绿去认可 golden。
- 动 lint 的卡按 `new-lint-rule` 技能走。
- 每张卡开工前，先复现"作者报"一栏的问题。

| 波 | 次序 | 卡 | 依赖 | 为什么排在这里 |
|---|---|---|---|---|
| 0 | 1 | SR-D5 发版（core 1.70.0、archlang-3d 0.11.0） | SR0b | 已做（#1121） |
| A | 2 | SR2：管线与覆盖测试 | 发版 | 其余一切的前提。已做（#1123） |
| A | 3 | SR8.1（SR7.27，顺带查 SR7.28、SR7.29） | 无 | P0：放开 `library-pavilion` 的 3D。已做（#1130） |
| A | 4 | SR8.2（SR7.41） | 无 | P0：放开 `kit-of-parts` 的 playground。已做（#1131） |
| B | 5 | SR7.35 岛台加 SR7.8 自带座位，合成一张卡：lint 认得家族自己画的设备与座位 | 无 | P1：公开示例的厨房、餐桌不再重复。已做（#1134） |
| B | 6 | SR7.37 文字底衬（`mono` 与 `rendered` 的地面图案） | 无 | P1：主题样张能看清。已做（#1135） |
| B | 7 | SR7.32 `status new` 的绘法 | 无 | P1：改造方案读得懂。已做（#1136） |
| B | 8 | SR7.1 `dims auto` 只量建筑，顺带修 SR7.38 | 无 | P1：展示集能改回 `dims auto`。已做（#1138）；展示集还没改回，前置的 SR7.71（#1206）、SR7.74（#1209）、SR7.71a（#1212）、SR7.74a（#1213）都已做；改回时 riverside-house、library-pavilion 要把剖切线加长（SR7.71 执行者量过：riverside 的 B 剖切改到 (-2500,2400)->(16500,2400) 就不报），带阳台的方案先看 SR7.74b。2026-12-06 试改（草稿 #1220，搁置）查出 10 个方案被图纸适配的误报挡住、`dims auto walls` 丢总尺寸并打出零散数字；所有者选先修编译器：SR7.1b（并 SR7.1e，#1224 等嵌入包上限的决定）、SR7.1c，然后 SR7.1a 一次改回全部方案；README 链接已由 `gen:doors` 生成（SR7.1d，#1225） |
| B | 9 | SR7.2 上层图纸的框 | 无 | P1：两层方案的 L2 页。已做（#1141）；评审余项开卡 SR7.2a–SR7.2d |
| B | 10 | SR7.34 图例只列必要项 | 无 | P1。已做（#1145）；所有者裁定 SR-D10 |
| B | 11 | SR7.4 电视与电视柜 | 无 | P1。已做（#1149）；评审余项开卡 SR7.4a–SR7.4c |
| C | 12 | SR4：换公开面 | SR2、SR8.1、SR8.2；B 波已做完的卡顺带用上 | 公开面一次换到位。SR4a 已做（#1155）；SR4c 已做（#1159、#1171）；SR4b 已做（#1175）。SR4 完成 |
| C | 13 | SR5：展示仓库 | SR4 | 依赖 SR4。拆成 SR5a（已做，archlang-showcase#7）、SR5b 公有领域历史建筑（已做，archlang-showcase#8）、SR5c 原创（已做，archlang-showcase#9）、SR5d 同步回主仓库（已做，#1183） |
| C | 14 | SR6：逐页检查 | SR4、SR5 | 依赖 SR4、SR5。巡检出 SR6.1–SR6.16；已做 SR6.1（#1186）、SR6.2（#1187）、SR6.3（#1188）、文案包 SR6.7、SR6.10、SR6.11、SR6.13、SR6.16（#1190）、SR6.17（#1191，计划外：WebKit e2e 超时）；CSS 包 SR6.5、SR6.6、SR6.14、SR6.15（#1192）、SR6.4（#1194，ADR 去掉私有路径、PR 号、卡号与聊天原话）。SR6 完成；SR6.8、SR6.9、SR6.12 与评审余项进 D 波 |
| D | 之后 | SR2c：自动扶梯、地面 `paving`/`deck`、墙材料 `none` 进展示集 | 无 | 已做（#1195：新方案 `ferry-terminal`，两层、第二部疏散梯；`KNOWN_GAPS` 已空） |
| D | 之后 | P2：SR7.3、SR7.5、SR7.6、SR7.7、SR7.10、SR7.11、SR7.12、SR7.14、SR7.17、SR7.18、SR7.20、SR7.21、SR7.23、SR7.24、SR7.28、SR7.29、SR7.30、SR7.33、SR7.36、SR7.39、SR7.42、SR7.44、SR7.45、SR7.48、SR7.54、SR7.58、SR7.59、SR7.60、SR7.61、SR7.66、SR7.67、SR7.71、SR7.2d、SR7.76（已做 #1203）、SR7.76a、SR7.74a（已做 #1213）、SR7.74b、SR4c.6、SR4b.1（已做 #1196）、SR4b.2（已做 #1197）、SR2c.3、SR5a.1–SR5a.5、SR5b.1–SR5b.4、SR5b.6、SR5b.8、SR5b.9、SR5b.13、SR5c.2–SR5c.4、SR5d.1、SR7.1a（已做 #1242）、SR7.1b（并 SR7.1e，已做 #1224）、SR7.1h（已做 #1239）、SR7.1c（已做 #1240）、SR7.1d（已做 #1225）、SR4c.10 | 无 | 按卡的大小与风险排，一张卡一个 PR |
| D | 之后 | P3：SR7.9、SR7.15、SR7.16、SR7.19、SR7.22、SR7.25、SR7.40、SR7.43、SR7.46、SR7.47、SR7.49、SR7.53、SR7.55、SR7.56、SR7.57、SR7.62、SR7.63、SR7.64、SR7.65、SR7.68、SR7.69、SR7.70、SR7.72、SR7.73、SR7.74、SR7.75、SR7.2a–SR7.2c、SR7.4a–SR7.4c、SR7.77、SR4c.1–SR4c.5、SR4c.7–SR4c.9、SR4b.3、SR5a.6–SR5a.8、SR5b.5、SR5b.7、SR5b.10–SR5b.12、SR5b.14–SR5b.16、SR5c.1、SR5c.5–SR5c.13、SR5c.15、SR5d.2、SR5d.3、SR6.8、SR6.9、SR6.12、SR6.1a–SR6.1e（已做 #1202）、SR6.1f–SR6.1h（已做 #1219）、SR7.76b（已做 #1221）、SR7.76c、SR6.2a–SR6.2d（已做 #1205）、SR6.2f–SR6.2h（已做 #1210）、SR6.2i（已做 #1219）、SR6.1i、SR7.71a（已做 #1212）、SR7.71b（并进 #1209）、SR7.71c、SR7.74c–SR7.74h、SR6.3a–SR6.3e、SR6.5a、SR6.17a、SR6.18–SR6.23、SR6.4a、SR6.4b、SR4b.4–SR4b.6（已做 #1221）、SR4b.7–SR4b.10、SR7.1f、SR7.1g、SR7.1i、SR7.1j、SR7.1k–SR7.1r、SR7.74i–SR7.74k、SR7.78、SR4c.11、SR4c.12、SR2c.1、SR2c.2、SR2c.4、SR2c.5 | 无 | 小卡可以几张拼一个 PR |

B 波每做完一张卡，就把展示集里受影响的方案改回正常写法：例如 `dims auto` 修好后，手写的尺寸换回 `dims auto`；岛台修好后，厨房用回 `island`。覆盖测试与 §4 的验收照常跑。

## 5. 现在的状态

新会话从 [`handoff.md`](handoff.md) 读起：那里有已合并的 PR、剩下的任务与次序、这个计划里验证过的做法。

- 已做完：SR0、SR0b、SR2、SR2b、SR8.1、SR8.2、B 波（SR7.1、SR7.2、SR7.4、SR7.8、SR7.32、SR7.34、SR7.35、SR7.37、SR7.38）、展示集改回正常写法（#1152）、SR4（SR4a #1155、SR4c #1159 与 #1171、SR4b #1175）。
- 已发版：1.70.0（#1121）、1.71.0（#1177，tag `v1.71.0`）、1.71.1（#1201，tag `v1.71.1`）：core 1.71.1、archlang-mcp 0.2.57、VS Code 0.57.1（Marketplace 与 Open VSX）、ClawHub 技能 1.71.1（审核 CLEAN）、MCP 注册表 0.2.57、Docker MCP Catalog 的 PR docker/mcp-registry#6704 的 `source.commit` 改到 `96883ee0`；archlang-3d 0.11.1、arch-plan 0.1.3 没变不发。OpenAI 插件目录：草稿 1.71.1 已上传、五个技能扫描通过、元数据无问题，提交时的六项声明被权限分类器拦下，所有者 2026-12-06 手动提交并发布了 1.71.1。ArchCanvas 升级由所有者决定暂缓。再下一次发版仍要所有者点头。
- SR5a 已做（archlang-showcase#7）。SR5b 已做（archlang-showcase#8，合并 `d2996b9e`）：pantheon、monticello、tempietto、house-of-the-faun 四个公有领域历史建筑，各自 drawn after 一份署名的公有领域图版或文献，都有 3D 预览；两轮评审；余项开卡 SR5b.1–SR5b.16。SR5c 已做（archlang-showcase#9，合并 `cfc1c56`）：三个原创方案 mountain-hut（两层、两部楼梯）、fire-station（4.3 m 车库门、回车道、洗消间）、tea-pavilion（园中茶亭）；两轮评审；余项开卡 SR5c.1–SR5c.15（SR5c.14 并入 SR5c.7）。SR5d 已做（#1183，合并 `609f057f`）：`npm run sync:showcase` 从展示仓库的已发布提交同步 /showcase 的图片、说明与 `#z=` 链接，写 `docs/showcase.json` 清单；`gen:showcase` 由清单生成页面并进 `check:drift`；退役的 8 个方案撤下；拒用的文案让同步失败，在展示仓库里改（archlang-showcase#10）。SR5 完成。
- SR6 在做：巡检两个站的全部公开页面，记成 SR6.1–SR6.16；已合并 SR6.1（#1186，/errors 等页约 300 个同页死链）、SR6.2（#1187，ADR 页缩进代码块在手机上侧滑，加全站侧滑巡检）、SR6.3（#1188，/3d 与 playground 缩略图只画图本身）、文案包（#1190：SR6.7、SR6.10、SR6.11、SR6.13、SR6.16）、SR6.17（#1191，计划外：playground 舞台上 8,192 px 图的模糊阴影让 WebKit 每次重绘 2–6 s，e2e 反复超时，去掉阴影）。CSS 包（#1192：SR6.5、SR6.6、SR6.14、SR6.15）、SR6.4（#1194：ADR 去掉私有仓库路径、PR 号、卡号，所有者的三处聊天原话改为转述；决策文字与日期不动；还没做的工作写成"计划中，未做"；协调者按所有者 2026-12-06 的授权裁定，只管这一张卡）。SR6 完成。余项开卡 SR6.1a–SR6.23、SR6.4a、SR6.4b。
- SR2c 已做（#1195）：新展示方案 `examples/showcase/ferry-terminal.arch`（渡轮站，两层，首层 5 m；一对 13.6 m 自动扶梯；铺地的码头柱廊、木平台的观景台、`none` 材料的玻璃栏板；两轮评审后加了第二部疏散梯，从观景台下到码头）；展示集 15 个方案，`KNOWN_GAPS` 已空；没有 /3d 资源（SR2c.3）。余项 SR2c.1–SR2c.5。
- SR4b.1 已做（#1196：`finish` 给相对定位的房间摆家具，写成 `in <房间> anchor …`）；SR4b.2 已做（#1197：`finish` 写的标题按标题栏的行宽缩短，加 `…`，与 `W_TITLE_OVERFLOW` 用同一个量法）。余项 SR4b.4–SR4b.9。
- 还没开始：D 波的其余 P2 与 P3 卡；SR4c.6 只能在用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动的会话里做；nightly 密钥扫描的误报记在 `docs/backlog.md` 3.1。
- D 波：SR7.76 已做（#1203：岛台的灶板离端头至少留 305 mm 落锅位，`HOB_LANDING_MM` 绘图与 lint 同源；三个方案的 SVG 动，`describe()`/`lint()` 不动；lint 一半开卡 SR7.76a，评审余项 SR7.76b、SR7.76c）；SR6.1a–SR6.1e 已做（#1202：GitHub 锚点优先、同页死链让构建失败、守卫扫 `.vue`/`.html` 与 `PRIVACY_URL`；站点页面逐字节不变；余项 SR6.1f–SR6.1h）。
- D 波又做完：SR6.2a–SR6.2d（#1205：侧滑巡检要求页面答 200 且不是 404 页，404 用例跑同一个函数；隐藏的小部件不等；每次 settle 有上限；ADR 路由从 `sync-docs` 用的同一函数派生；余项 SR6.2f–SR6.2h）；SR7.71（#1206：`W_ANNOTATION_OVERLAP` 也报 `dims auto` 数字被剖切符号的线或名字压住、压在室外标签上；只动 lint，SVG 与 `describe()` 全语料不动，语料里只有 `h03-manges-cabin` 多报一条，看图属实；余项 SR7.71a、SR7.71b）。
- 又做完：SR7.74（#1209，并进 SR7.71b：`dims auto` 链的尺寸线或端头短斜线穿过物件、剖切符号或室外标签时也报；只动 lint，全语料 SVG 与 `describe()` 不动，16 个方案多报 20 条，看图属实；24 个摘要钉子逐行写理由重取；示例页两句说法改成实情；余项 SR7.74a–SR7.74g）；SR6.2f–SR6.2h（#1210：巡检记下每页导航与每次 settle 的耗时，CI 上 `/examples` 两次 settle 共 3.6 s、上限各 30 s；轮询中 `page.evaluate` 抛错会重试；四个测试从 `adrFiles` 取 ADR 列表；余项 SR6.2i）。
- 又做完：SR7.71a（#1212：`W_ANNOTATION_OVERLAP` 的 Fix 文字补上剖切符号、室外标签与尺寸线三种情况；只动 `fix` 文字，全语料去掉 `fix` 字段后 0 变动；K1 的 23 行与 K3 的 2 行逐行写理由重取，换回旧文字能复现旧钉子；余项 SR7.71c）；SR7.74a（#1213：`garden-house` 的室外餐桌与伞、`garden-courtyard` 的花池与滑梯（滑梯在平面里转了 90°）、`courtyard-family` 的凉棚（改成 3000×2000）、火盆与椅子、秋千、沙坑都挪离总尺寸链；三个方案 `validate --strict` 干净，示例页两句说法与 SR7.74 之前一字不差；`courtyard-family` 在无障碍档顺带不再报 `W_DOORWAY_BLOCKED`；`docs/overview.md` 里 garden-house 的 playground 链接重新生成；余项 SR7.74h）。
- 2026-12-06 至 07 又做完：SR6.1f–SR6.1h 与 SR6.2i（#1219：GitHub 锚点的强调规则对上 `gh api markdown`，去掉的链接与标签按 ASCII 标点算；同页报错说"没有对应的 ATX 标题"；常量里的链接也扫；侧滑巡检把轮询与字体等待分开计时，轮询中越过的抛错让 settle 失败，并有反例测试；两轮评审；余项 SR6.1i）；SR4b.4–SR4b.6 与 SR7.76b（#1221：`finish` 只在厨房的连排件上才怪墙没名字；ADR 0025 说放不下的房间是编译错误（`E_LAYOUT_*` 或 `E_PLACE_POLY`）；`fixture-paste.ts` 注释写对 `poly`；岛台灶板严格 `>` 钉住；全语料只有 10 个文件的 12 条厨房说明多一句理由；余项 SR4b.10）；SR7.1d（#1225：README 的 playground 链接由 `gen:doors` 重新生成，认不出或指向另一个现有方案就报错；两轮评审；余项 SR7.1g）。
- 展示集改回 `dims auto`（SR7.1a）：试改草稿 #1220 搁置，见 §4a 的 SR7.1a–SR7.1j。上限重取 #1232 已合并（`569733cf`，裁定 SR-D11：嵌入路径 315,572 → 上限 324,000 B、首次使用路径 434,244 → 上限 446,000 B）。SR7.1b（并 SR7.1e）#1224 已合并（`9cd8ca0d`）：适配按边只扣画出范围没盖住的尺寸带，手写 `dim` 的线与数字、轴线编号圈计入画出范围，多层时按超得最多的那层报；两轮评审。第 2 轮评审让等变测试的收窄缩回最小：只有"图能否装进纸"（`drawing_fits`、`W_DRAWING_OVERFLOW`）只在原样与平移下比较，因为版面不对称（图签在下，尺寸链在下、左）；纸张、比例与比例溢出照旧在保轴的变换下比较。余项 SR7.1h–SR7.1j。合并后编译器路径 329,825 B，离上限只剩 175 B。
- SR4c.6 已做（#1230，合并 `329f5345`）：所有者用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 开的特殊会话写成（README 5 个展示图格指向 `<plan>.drawing.svg`，`llms.txt` 的 `<arch-plan>` 换成 `first-room.arch`）；修正轮由普通执行者做（只需生成器、测试与 CHANGELOG），两轮评审；余项 SR4c.10、SR4c.11、SR4c.12。
- SR7.74b：分支 `fix/sr7.74b-labels-off-chain-lines` 已推送（头 `fee8649f`），还没开 PR。标签放置把 `dims auto` 链的线与端头短斜线当障碍（与 lint 同源的 `chainStrokes`/`chainReadBox`/`strokesEnter`），全语料 9 个文件的 SVG 与 lint 动（h17、h22、agent-ux-prefinish、6 个 `1-apartment`），`describe()` 与诊断不动，没有展示方案动。编译器块多 937 B：在 `main` 上三个路径上限都超（嵌入 315,770/315,000、编译器 330,019/330,000、首次使用 434,430/434,000）。SR-D11 的重取落地后，嵌入与首次使用还有余量，**编译器路径（上限 330,000 B，SR-D11 不管）会超，要所有者决定**。
- SR7.74b 已做（#1235，合并 `da38d71f`）：标签放置把 `dims auto` 链的线与端头短斜线当障碍，找不到格点时也试两条链之间的空隙；全语料 604 个方案里 10 个的 SVG 与 `W_ANNOTATION_OVERLAP` 动，`describe()` 与诊断不动；编译器路径上限按 SR-D12 重取到 339,000 B（#1234）。余项 SR7.74i–SR7.74k。
- SR7.1h 已做（#1239）：两条超页警告的提示文字改短改真，不再列会过时的元素清单，不再说"先让出页边距"；图与 lint 全语料不动，只有 3 个方案的诊断文字动。SR7.1c 已做（#1240）：见 §4a。
- SR7.1a 已做（#1242，合并 `09d7517e`）：13 个展示方案全部改回 `dims auto`（9 个 `all`；cafe-bakery、courtyard-home、garden-cottage 用 `rooms`，city-apartment 用 `walls`，这 4 个保留手写总尺寸或门窗洞链，因为 `all` 的链会穿过露台座位或阳台）；为让链干净挪了部分家具、树与剖切线；24 个展示文件 `validate --strict` 全干净，`docs-site/examples.md` 的例外句已删。所有者 2026-12-07 看过前后图后定：studio-office 纸张 A3 → A2；library-pavilion 每张阅读桌 3 把椅子（R4500 引线仍擦过三处角，SR7.1r）。草稿 #1220 已关闭。
- SR7.76a 已做（#1247，合并 `e70fc84e`）：岛台画出的灶板就是 lint 读的灶板（共用一个矩形，含镜像与转向）；`W_HOB_UNDER_WINDOW`、`W_HOB_FRIDGE_GAP`、`hobs[]` 事实与 `clearancesClear` 量灶板；靠落地窗的岛台仍按整个外轮廓报 `W_FURNITURE_OVER_WINDOW`（第 1 轮评审抓到一版会丢这条警告，已改回）。语料 SVG、`describe()`、`lint()` 0 变化，3 个方案的 `hobs[]` 多一行长岛台。卡里的 `furnish` 次序一项不做：补齐表从不含 `island`，补齐只填空房间，改了是死代码；`isLowUnit` 不动。`W_HOB_NO_LANDING` 不在 main 上，未碰。
- 2026-12-07 阶段收尾：本阶段的 D 波主线（SR7.1a–e、SR7.1h、SR7.74b、SR7.76a）全部合并；所有者同意下一次发版（handoff §3.7），在新会话里做。
- 下一步：发版（handoff §3.7），然后 P3。动绘图或语料 lint 的卡彼此串行。可并行的 P3：SR7.71c（重取 K1、K3，等串行卡空档）、SR7.74c–SR7.74h、SR6.1i、SR4b.7–SR4b.10、SR7.1g、SR7.78。ArchCanvas 升级继续暂缓。
- 2026-12-07（会话 archlang-00）：**发版 1.72.0 已做**（所有者 2026-12-07 同意的那一次，已用完）：#1254（合并 `d228def1`，tag `v1.72.0`）；core 1.72.0（minor：导出的 `OverprintKind` 多了 `dim-line`、`section-mark`、`outdoor-label`；`compat-check` 对 1.71.1 全部"只增不减"）、archlang-mcp 0.2.58、VS Code 0.58.0（Marketplace 与 Open VSX）、MCP 注册表 0.2.58、`.mcpb` 附在 GitHub Release、ClawHub 技能 1.72.0（已提交，等安全扫描）、OpenAI 插件目录草稿 1.72.0 已上传（**所有者提交声明并发布**）；archlang-3d 0.11.1、arch-plan 0.1.3、font-cjk 1.0.0 没变不发。Docker MCP Catalog 的 `source.commit` 跟进没做（对外 PR，等所有者）。发版 PR 一轮评审抓到 CHANGELOG 里 Studio Office 的两处说法互相矛盾（适配一条写于展示集改回 `dims auto` 之前），已改。下一次发版仍要所有者点头；ArchCanvas 升级继续暂缓。
- P3 卡包（2026-12-07）：SR7.71c、SR7.74e–SR7.74g 已做（#1259，合并 `7a636184`，两轮评审：室外标签的名字与面积数字分开给补救；链线贴边的判定改成精确切段，角点也切；链线配对有自己的工作量计数与覆盖说明 `chain-line-budget`；全语料 SVG、`describe()`、`lint()` 0 变动，K1 的 15 行与 K3 的 2 行因 Fix 文字重取）。SR4b.7–SR4b.10 两轮评审后协调者亲自核对通过（#1256，合并 `1c418bb7`）：标题按字素切、整词剩太少就在词中切、测试经 `lint()` 找上限、`walls from rooms` 下厨房说明给出作者写得出的墙；余项 SR4b.11、SR4b.12。SR7.78、SR6.1i、SR7.1g、SR4c.12 在 #1257 做第 2 轮修正（CodeQL 误报的正则、here-string 只在词首开、`-Command` 后只读首词等）；余项 SR7.78a。SR7.1f 已由 SR7.1a 做完。文字包 SR7.1k、SR7.1l、SR7.1o、SR7.1p、SR7.1q 已派执行者。下一张串行卡：标签放置包 SR7.74i–SR7.74k 与 SR7.1m（简报已写，等内存），之后 SR7.74c、SR7.74d、SR7.74h、SR7.1n，再 SR7.1i。要所有者或特殊会话：SR4c.10（README 是生成文件）、SR4c.11（npm 包里 5 张没人嵌入的整张图纸 SVG 留还是撤）、SR7.1j（自动适配是否算地面，牵涉 ADR 0005）。SR7.1r 按卡上说法暂放。
- 2026-12-07 深夜（会话 archlang-00，压缩后）：P3 串行卡全部合并。#1271（SR7.74i–SR7.74k，合并 `78a17c61`；两轮评审，第 2 轮由协调者核对：补了"不更挤"规则与网格索引的测试；SR7.1m 延后为 SR7.1v）。#1275（SR7.74c、SR7.74d、SR7.74h、SR7.1n，合并 `04846c82`；第 1 轮评审抓到 aquarium 的转角引出线被一段伸过弧墙的隔墙头带走、撞了 `witness-lines` 的守卫，协调者裁定不要这个变化、收窄规则，aquarium 回到与 `main` 逐字节相同；最终 24 张图动：20 张 HABS 与 2 张画廊的标题栏、garden-house 与 courtyard-family 的露台）。#1276（SR7.1i，合并 `4364e7ac`；第 1 轮评审抓到报错后的连带警告（AF3）与等变性测试的包装没平移轴线，修法是有错误时不量轴线、包装随楼层平移轴线，均未重取钉子；`finish` 的理由文字在 7 个方案里改为含轴线的真实尺寸，并在轴线伸出时选更大的纸）。新余项 SR7.1v、SR7.1w、SR7.74l。所有者 2026-12-07 通知：这些做完后由所有者另行发版，协调者不发版；下次发版要把 `@chanmeng666/archlang-font-cjk` 1.0.1 列进范围（#1262 的修复，train #1270，`9b36a6f0`），按 `.claude/commands/release-check.md` 走。
- 2026-12-07 晚（会话 archlang-00，续）：#1257（SR7.78、SR6.1i、SR7.1g、SR4c.12；两轮评审，第 2 轮由协调者用评审探针核对：here-string、启动器首词、pwsh 选项前缀都挡住，模糊测试 0 不一致）、#1265（SR7.1k、SR7.1l、SR7.1o、SR7.1p、SR7.1q；两轮评审，cafe-bakery 的语法树哈希因注释改字重取）、#1266（SR4c.10：README 展示图每张独占一行，房间名约 5 px → 11 px；所有者开的特殊会话写成）、#1267（SR4c.11 与 SR7.1j，裁定 SR-D14、SR-D15；npm 包解包 19,123,888 → 18,215,011 B）都已合并。标签放置包 #1271（SR7.74i–SR7.74k，SR7.1m 放下）在评审：全语料 1,191 个方案只动 1-apartment 与 agent-ux-prefinish 两张测试图，`describe()` 不变，lint 只动 prefinish 一条 `W_ANNOTATION_OVERLAP` 的数字。新余项 SR7.1s、SR7.1t、SR7.1u、SR4c.13。下一步：#1271 合并后串行做 SR7.74c、SR7.74d、SR7.74h 与 SR7.1n，再 SR7.1i。Docker MCP Catalog 的 `source.commit` 已改到 1.72.0 的发版提交；OpenAI 插件目录 1.72.0 由所有者发布。
