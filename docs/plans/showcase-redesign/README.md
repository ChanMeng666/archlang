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
- **SR-D3（协调者定）：展示集有一条覆盖测试守着。** 新测试断言，展示集合起来用到了 `defs.ts` 的每个元素、全部 `FIXTURE_FAMILIES`、每种门窗、每种 `outdoor`、每种围栏、每种地面与墙材料、每个主题，以及 `level`/flights/winders/`void rail`/`section`/`component`/`place`/`mirror`/`for`/`while`/`if`/`import`/关系式/`status`。以后加一个词而不加展示，CI 就会红。
- **SR-D4（所有者 2026-12-03 交给协调者决定，原话"请你帮我做出最佳决策，然后实施"；这一次的委托，不是长期委托）：展示仓库换成原创与公有领域题材。** 退役 8 个影视、游戏场景的复刻方案（bag-end、dunder-mifflin、dust2、evergreen-terrace、friends-apartments、mccallister-house、skeld、west-wing）：复刻受版权保护的布景不是本计划要的专业形象，dust2 与 skeld 又是现成游戏的关卡布局，不再重画。保留 `villa-rotonda`（帕拉第奥，公有领域）、`railroad-apartment`（通用类型）、`tweet-house`（原创），用最新版重画并补 3D；另加原创方案与公有领域的历史建筑。退役的方案从公开画廊撤下，留在 git 历史里。
- **SR-D5（同一次委托）：发版。** SR0b 合并之后，发核心 1.70.0 与 `@chanmeng666/archlang-3d` 0.11.0（3D 包只随核心的 `v*` tag 发布，`.claude/commands/release-check.md:74`；去掉导出是破坏性改动，0.x 上走 minor）。按 `release-check.md` 全程走，tag 前的证明在版本号 PR 的分支头上跑完。ArchCanvas 升级是另一个决定，不在本计划内。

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

各方案分到的家族加起来必须覆盖全部 119 个（SR-D3 的测试会核对）。分配表由 SR1 的作者在开工时根据 `FIXTURE_FAMILIES` 生成，不手抄。

## 3. 卡

一张卡一个 PR，每次只开一个执行者（重任务一次一个）。

- **SR0：去掉接触阴影。** 已在 `fix/3d-remove-contact-shadows` 上做：删 `shadows.ts` 和它的导出、测试、ledger 条目，改 `PREVIEW_LIMITS`、README 与替代文字；laneway 的 Mesh3D 钉子按理由重新取（GLB 钉子不应该动），关键帧按 CI 打印的哈希钉。
- **SR1：美术方向与作者简报。** 先做一个试点方案（`riverside-house`），用它定下风格：图纸尺寸、主题、标注密度、3D 机位，以及家具的密度和间距。协调者看过它的 SVG、PNG 和 3D 海报以后，把这些写成其余方案的作者简报。
- **SR2：管线。** `examples/showcase/` 进入 `sync-docs.mjs` 的 /examples、playground 的 `EXAMPLE_ROWS`（按组）、`gen:3d-assets` 的方案表、`gen:example-svgs`；加 SR-D3 的覆盖测试，先用 `garden-courtyard` 加上试点跑通。顶层语料从公开示例页撤下（留在仓库里），`test/playground-examples-rows.test.ts` 的 `EXCLUDED_EXAMPLES` 记下原因。
- **SR3：写完展示集。** 每次一到两个方案，由 `arch-author` 子代理走完整的 `compile → describe → validate --strict → lint → finish` 循环，协调者逐张看渲染图和 3D 截图后才收。覆盖测试变绿，SR3 才算完成。
- **SR4：换公开面。** 首页（`HomeGallery.vue`、`SameSource.vue` 的 `HOME_3D_PLAN`、`SheetGrid`、`WhyCards`、首屏图）、/3d、/examples、playground 的默认方案与缩略图、README 的图表与 `#z=` 链接（`scripts/gen-permalink.mjs`；`test/readme-permalink.test.ts` 与 `test/readme-3d.test.ts` 守着）、`packages/mcp/README.md`、`editors/vscode/README.md`、`/gallery` 的代理画廊（`docs/gallery/*.arch`：按原题目用最新版重新写，这个目录没有逐字节钉子）。
- **SR5：展示仓库。** 依赖升到最新版，按 SR-D4 保留的 3 个方案重画，退役 8 个，新增原创与公有领域方案，每个都补上 3D 海报，`render`、`overlay`、`social`、`preview3d`、`gallery` 全部重跑；然后把 `docs-site/public/showcase/*.png` 与 `docs/showcase.md` 的 `#z=` 同步过来（今天是手工复制的，顺手给它加一个同步脚本）。
- **SR6：逐页查不合理之处。** 在浏览器里打开两个站的每一个公开页面，截图，记下排版、文案、过时的图和死链，一条问题一张卡；只修代码能证明的问题。

## 4. 每个方案的验收

1. `arch validate --strict --json` 没有任何诊断；`arch lint --json` 是空的。
2. `arch describe --json`：房间面积在题目的合理范围内，每个房间都能从门进入，楼梯在两层之间能对上。
3. `arch finish` 跑过以后，`arch score` 不低于试点方案。
4. 协调者看过平面 SVG（默认主题与 `rendered`）和 3D 海报的截图：标签不重叠，家具不压门的开启扇，也不压墙。
5. 3D 用 `archlang3d check` 检查通过。

## 4a. 写方案时发现的产品问题（各开一张卡，未排期）

| 卡 | 问题 | 最小复现或出处 |
|---|---|---|
| SR0b | 3D 里 `glazed_sliding` 门是不透明门扇 | `packages/archlang-3d/src/mesh/openings.ts:574` 不分辨这个种类 |
| SR7.1 | `dims auto` 的每种模式都按整张图（含室外地面）的外缘排尺寸线，线穿过花园 | 任何带 `site` 与 `outdoor` 的方案 |
| SR7.2 | 上层的图纸沿用底层的场地框，页面大半空白 | 两层方案的 L2 页 |
| SR7.3 | 1:100 下 `daybed` 的符号像浴缸 | `furniture daybed` 在 1:100 |
| SR7.4 | 挂墙的 `tv` 在 `tv_unit` 上方报 `W_FURNITURE_OVERLAP` | `furniture tv_unit against r.left offset 2200 size 1800x450` 加 `furniture tv against r.left offset 2200 size 1400x100` |
| SR7.5 | 非矩形房间整间跳过家具检查（coverage 记 `non-rectangular-room`） | L 形开放式客厅 |
| SR7.6 | `pergola`、`umbrella` 下面放东西报重叠 | `furniture pergola at (0,0) size 3000x3000` 加其下的 `outdoor_table` |
| SR7.7 | `W_ROOM_NOT_EQUATOR_FACING` 只数窗，不数玻璃门 | 南向只有折叠玻璃门的客厅 |
| SR7.8 | `dining_table` 自带椅子，再放 `chair` 会画双份，lint 不报 | 餐桌加四把 `chair` |
| SR7.9 | Windows 上 `-o /dev/null` 遇多层方案写出真文件 `nul.L4` | `compile <多层>.arch -o /dev/null` |

## 5. 现在的状态

- SR0：#1118 已合并。SR0b：执行者在做。
- SR3：`riverside-house`、`city-apartment`、`courtyard-home` 已写完并经协调者看图收下；`garden-cottage`、`studio-office`、`cafe-bakery`、`health-centre` 在写。
- SR1：试点 `riverside-house` 已收下，作者简报定稿。SR2、SR4–SR6：`todo`（SR2 在 SR0b 合并之后开工）。SR-D5 的发版在 SR0b 合并之后。
