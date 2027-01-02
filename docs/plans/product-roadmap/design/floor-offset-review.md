# `floor_offset` 三步实现的评审（RM9.975，第一步）

评审对象是 luhtfiimanal 为 [issue #2693](https://github.com/ChanMeng666/archlang/issues/2693) 写的三条叠加分支，对照已定的[设计稿](room-floor-offset.md)（RM9.796，RM-D475）。只评审，不改实现。比较基准是 `main` 1.91.0，`d1e49ed76`。

| 步 | 内容 | 头提交 |
|---|---|---|
| 1 | 房间写法、检查、`describe()` 事实 | `0188b3d32` |
| 2 | 通道台阶、通行图、lint | `ca876751e` |
| 3 | 3D 分块楼板 | `8901bd797` |

三条分支都从 `74fc16e34` 分出，落后 `main` 约 2,200 个提交。最后一次提交早于设计稿定稿约一小时，所以下面不少「不符」是旧稿的写法，不是他看漏了定稿。

## 结论

- **方向对，底子可用。** 语法、Plan JSON、`fmt`、通行图、3D 分块楼板都成形，代码里没有网络访问、安装脚本或工作流改动。
- **现在不能直接合。** 三步各有与定稿不符之处。最要紧的四条：写了 `steps` 就在平面图上画台阶；楼梯总高跟着房间变；`describe()` 的窗台和门窗顶没有加偏移；净高与 WoFlV 把抬高的房间照旧算进去。
- **不写 `floor_offset` 的图不变。** 仓库里 758 份 `.arch`，每一步合上 `main` 后，SVG、诊断、`describe()`、`lint()` 都与 `main` 逐字节相同。
- **冲突多，但多数不是这个功能带来的。** 第一步的源码冲突主要来自顺手搬动 `schedule openings`；`main` 已经自己做完这件事，去掉即可。

## 怎么查的

先读完三条分支的代码，再在本地临时工作树里逐步合上 `main`，编译并运行。合并时 `schedule openings` 的搬动、生成文件和游乐场文件都取 `main` 的，只留功能本身；新示例和为它重取的摘要没有带入。下文「合并版」指这个结果，没有推送。

| 检查 | 结果 |
|---|---|
| 分支原样，他新写的 5 个测试文件 | 179 项全过 |
| 合并版，同样 5 个文件 | 177 项里 1 项失败，见[存档摘要](#需要改的存档摘要) |
| 758 份 `.arch`，合并后的第 1、2、3 步各比一次 `main` | 全部相同 |
| `examples/`、`test/fixtures/`、`packages/archlang-3d` 下 165 份的 3D 场景、网格、Plan JSON、`fmt` | 与 `main` 全部相同 |
| `steps` 与 `floor_offset` 经 `fmt`、Plan JSON 来回 | 5 份例子事实不变 |
| 核心、3D 包的类型检查 | 通过 |
| 合并版的 `npm run check:quick`（补了 C1 到 C4 和规则登记后） | 11 步里 4 步失败，原因见下 |

合并版门禁的失败，逐项来源：

- `recursion-audit`：`src/floor-offset.ts` 里两个互相调用的函数没有登记到 `test/recursion.allow.json`。功能本身要补。
- `context-size`：`skills/archlang/SKILL.md` 写的打包文档约 220 KB，合并后是 245 KB，超出一成的容差。合入时要改这句话。
- `floor-offset-byte-identity`：一项摘要，见[存档摘要](#需要改的存档摘要)。
- `outdoor-steps-byte-identity` 十项：我合并时把 `floor_offset` 排在 `uses` 后面，他排在前面，报错里「可以写什么」的顺序因此不同。是我的合并造成的；他的分支上这份测试的改动见[存档摘要](#需要改的存档摘要)。
- `compile-path-off` 四项：他的测试检查的是 `schedule openings` 的搬动，我没有带入搬动。去掉搬动时取 `main` 的测试即可。
- 生成文件 `docs/cli-reference.md` 要再生成一次。

没有跑：全量测试、e2e、bench、DXF 与 PDF 的逐字节比较。

## 第一步：房间写法、检查、事实

| 设计稿 | 判定 | 说明 |
|---|---|---|
| 矩形、相对定位、多边形、圆形、`strip` 里的房间都能写；值是表达式，带正负号 | 符合 | 英尺英寸也行，`1ft6in` 得 457 |
| `room … from walls at (x,y)` 也是一种房间写法 | **不符** | 这个写法在他分支的起点之后才有。合上 `main` 后，`floor_offset` 被**悄悄丢掉**，没有诊断 |
| 只在本行有效，`=` 或 `(` 前仍是名字 | 符合 | `let floor_offset`、`id=floor_offset`、`id=steps` 都可用 |
| 下沉房间不受层高限制 | **不符** | 层高 3000 时 `-3000` 报 `E_ROOM_FLOOR_OFFSET`；目录文字和语言参考也这样写 |
| 上下限为 ±100,000，与其他高度相同 | **不符** | 用的是建模范围，不是高度的上限 |
| 没写层高时按 3000 判断，并在消息里说明 | **不符** | 判断对，消息没说 3000 是默认值 |
| 本层有房间写了，才列出本层全部房间 | **不符** | 按整张图判断：没写偏移的楼层也多出 `heights.rooms`；只定义、没放置的组件里写了，也会打开 `heights` |
| `clear_height` 只在楼层自己报告时给出 | **不符** | 楼层没有报告时，退回用层高减偏移 |
| 平面图不多画 | 符合 | 错层、下沉、坡地、两层、组件放置五份例子，单写 `floor_offset` 的 SVG 与不写时相同 |
| 两个重叠房间算哪个地面，由实现定 | 可接受 | 定为报错 `E_ROOM_FLOOR_OFFSET_OVERLAP`。外圈大房间里套一个下沉区也会报，下沉客厅要写成互不重叠的房间，语言参考里应举例 |
| 规格删减 C1、C2、C4 | **未做** | 合并版的 `spec.llm.md` 是 30,039 字符，上限 29,999。补上 C1 到 C4 后 29,918（`main` 现为 29,959） |
| 净高与 WoFlV 略去有偏移的房间并给理由 | **未做** | 坡屋顶下把一间抬高 600，两项结果与不抬高时完全相同，数字是错的 |
| 逐字节不变的测试 | 符合 | 有，一项摘要要重取 |

另有两处，设计稿没写，但要改：

- 重叠检查逐对比较房间，偏移相同的一对在计步之前就跳过，重复报告也没有封顶。应先计步，再像 `W_ROOM_OVERLAP` 那样封顶。
- `archlang transform --scale` 遇到 `floor_offset` 会拒绝并说明没有规则。不会写错文件，但要登记这个数。

## 第二步：通道台阶、通行图、lint

| 设计稿 | 判定 | 说明 |
|---|---|---|
| `door`、`opening`、`open between` 可写 `steps`，2 到 64 级 | 符合 | 1 级、`going` 不为正、两侧同高、外门，都报 `E_PASSAGE_STEPS` |
| 不写 `steps` 就是一道门槛 | 符合 | 通行图里记为 `threshold` |
| 第一版不画台阶 | **不符** | 画出踏步线、两侧边线、箭头和 `UP`；画图预算、范围检查、目录、CHANGELOG、语言参考也都按「画」写 |
| 通行图记录门槛或台阶、高差、级数 | 符合 | 组件旋转、镜像后仍对 |
| `W_STAIR_RISER_TOO_HIGH` 也管通道台阶；`W_PASSAGE_NO_STEPS` | 符合 | 差 300、320、450 报，差 20 不报 |
| `W_ROOM_NO_STEP_FREE_ROUTE` 已删去 | **不符** | 规则、目录条目和 `stepFreeRoute` 选项都还在，`accessibility-advisory` 下会报 |
| `W_PASSAGE_STEPS_NO_FIT` | **部分** | 只查四个角，而且比的是墙中线围出的轮廓：凹角切进台阶、末级越过对面墙面，都不报 |
| `W_PASSAGE_STEPS_CLASH` 查家具与另一段台阶 | **部分** | 不查另一段台阶，两段交叉不报。用的是外接矩形：斜墙上的台阶，旁边没碰到的椅子也报。地毯也算碰撞 |
| 规格删减 C3 | **未按稿** | 换了另一处删减 |

另有一处要改：为每个通道找两侧房间时要看遍本层房间，计步却只加了两者之和，应按乘积计。

## 窗台、门窗顶与墙的检查

设计稿「Walls, sills and heads」一节，三步里只有 3D 做了，核心没有：

| 例子 | 现在 | 应为 |
|---|---|---|
| 抬高 1200 的房间，窗 `sill 900 head 2100`，`describe()` | 900、2100 | 2100、3300 |
| 同一扇窗，层高与墙高都是 3000 | 没有诊断；3D 里窗被悄悄截到 3000 | 高出墙顶，应报 |

设计稿没有说这一节归哪一步，见[已定](#已定)。

## 第三步：3D

| 设计稿 | 判定 | 说明 |
|---|---|---|
| 每个房间的楼板在自己的地面 | 符合 | 所有例子的网格都闭合 |
| 墙顶不动，墙脚到两侧较低的地面 | **部分** | 直角房间对。斜边房间用**外接矩形**判断墙在哪间旁边：两个三角形房间，外墙整圈都落到低的一侧。项目规则不许从外接矩形推位置 |
| 门、通道从较高的地面量起 | 符合 | 通道抬高 300，门高 2400；没写 `head` 的通道止于墙顶 |
| 两室之间的窗从较高的地面量起 | **不符** | 只取先找到的一侧。两间互换偏移，同一扇窗一次 900 到 2100，一次 1200 到 2400；两次都应是后者 |
| 楼梯保持层高，不随房间变 | **不符** | 层高 3000，上层落脚房间抬高 300，楼梯做成总高 3300；下层再下沉 300，就成 3600 |
| 家具站在房间地面上；下沉时地面跟着降 | 符合 | 写了 `site { ground }` 的图仍用写下的地面 |
| 通道踏步 | 符合 | 站在较低房间里，级数与深度对 |

另外：

- 网格代码按「每堵墙乘每个房间」和「每两个房间」循环，没有计步。
- 剖面的标高文字把同高房间的 id 全部连起来，没有上限。
- 示例页文字还在说「用细线标出高差」和 `--overlay floor-levels`，这两样都没有。
- 上层整层抬高时，下层墙顶与上层楼板之间空出一条缝（例子里是 2800 到 3100）。代码是照设计稿做的，是设计稿没想到，见[已定](#已定)。

## 我的例子

| 例子 | 得到什么 | 错在哪 |
|---|---|---|
| 错层：客厅 0，厨房 +600，4 级 | 事实、通行图、3D 都对 | 平面图多画台阶；厨房窗仍报 900、2100 |
| 下沉客厅：-400，2 级 | 每级 200，楼板在 -400 | 同样多画台阶；客厅窗的高度没有减 400 |
| 坡地：三间依次降 0、-450、-900 | 事实对；差 450 没写台阶的通道有提醒 | 写了台阶的通道多画台阶 |
| 两室共用一道门：差 300 与差 20 | 差 300 的门从高的一侧量；差 20 是门槛，不提醒 | 无 |
| 两层与楼梯 | 每层各自列出房间 | 3D 楼梯总高 3300，应为 3000 |
| 组件旋转、镜像 | 台阶、楼板、通行图跟着转 | 无 |
| 英尺英寸 | 正常 | 无 |

## 与 main 冲突的文件

按 `git merge-tree`，分支原样合 `main`，累计数：第一步 46 个，第二步 54 个，第三步 65 个。

| 步 | 类别 | 文件 |
|---|---|---|
| 1 | 功能本身碰到的 | `src/`：`ast.ts`、`parser.ts`、`elements/room.ts`、`error-catalog-fixes.ts`、`spec-topics.ts`；`scripts/`：`gen-grammars.ts`、`gen-llm-spec.ts`；`docs/language-reference.md`、`CHANGELOG.md`；`test/helpers/clause-order-law.ts` |
| 1 | 主要来自搬动 `schedule openings`，取 `main` 的 | `src/`：`compile-drawing.ts`、`compile-memo.ts`、`compile-uncached.ts`、`context-size.ts`、`opening-schedule.ts`、`pipeline.ts`、`resolve-full.ts`、`scene-build.ts`、`scene-plain.ts`、`sheet-tables.ts`、`to-scene.ts`；`tsup.config.ts`、`vitest.config.ts`、`package.json`；`playground/`：`scripts/core-files.mjs`、`src/actions.ts`、`src/compile-worker.ts`、`src/embed.ts`、`src/main.ts`、`src/preview3d.ts`、`tsconfig.json`、`vite.config.js` |
| 1 | 生成的，重新生成 | `arch-highlight.js`、`arch-language.js`、`archlang.tmLanguage.json`、`module-map.md`、`workspace-seams.md`、`cli-reference.md`、`error-codes.md`、`llms-full.txt`、`llms-full.mcp.txt`、`spec.llm.md`、`test/INDEX.md` |
| 1 | 测试的登记表 | `test/keep-measures-handed.test.ts`、`test/recursion.allow.json`、`test/workspace-seams.allow.ts` |
| 2 | 新增 8 个 | `docs/analysis.md`、`packages/mcp/capabilities.md`、`scripts/gen-error-codes.ts`、`src/elements/door.ts`、`src/elements/opening.ts`、`src/error-catalog/vertical.ts`、`src/expectation-targets.ts`、`test/stages.test.ts` |
| 3 | 新增 11 个 | `packages/archlang-3d/CHANGELOG.md`、`packages/archlang-3d/src/mesh/build.ts`、`playground/src/examples.ts`、`playground/test/examples-lazy.test.ts`、`playground/test/source-digest.test.ts`，以及 `test/` 下 `legend-all-byte-identity`、`load-bearing-byte-identity`、`roof-storeys-byte-identity`、`woflv-table-byte-identity`、`plan-json-footprints`、`repair-fix-corpus` 六个测试 |

第三步在约 70 个测试文件里加了摘要，都因为新示例 `split-level-house.arch`，与功能无关。

`main` 还新增了一张表，`scripts/gen-passed-check.ts` 里每条 lint 规则都要归类；第二步的新规则没有登记，`npm run gen:all` 会停在那里。

## 体积

`npm run size:embed`，gzip 字节，逐步合上 `main` 后的合并版（代码照他的，只去掉 `schedule openings` 的搬动）：

| | 嵌入页 | 编译器 | 首次使用 |
|---|---:|---:|---:|
| 预算 | 318,000 | 339,000 | 423,000 |
| `main` `d1e49ed76` | 311,673 | 332,292 | 404,961 |
| 第一步 | 312,496（+823） | 333,113（+821） | 405,787（+826） |
| 第二步 | 314,442（+2,769） | 335,060（+2,768） | 407,737（+2,776） |
| 第三步 | 314,440（+2,767） | 335,063（+2,771） | 407,744（+2,783） |

都在预算内。每步合入当天还要重量。

## 需要改的存档摘要

`test/floor-offset-byte-identity.test.ts` 里「every room form」一项，合上 `main` 后失败：

| 旧值 | 新值 | 为什么 |
|---|---|---|
| `e64fdc1c7074548ca035741d962d1d92aadc813153deb8a2d96dfb9429ef1401` | `91b21a9bd89b127660b9f5c5099fe78945791b76654d92e0f55fd3beb4d59686` | 旧值取自他的分支起点；这份图没有写 `floor_offset`，`main` 自己后来的改动让它变了。没有这项功能的 `main` 也得新值 |

另外，`test/outdoor-steps-byte-identity.test.ts` 有十个值，他已在分支里改过。原因相同：房间一行写错时，`E_PARSE` 的 `expected` 里多了 `floor_offset`。所以「不写就不变」对能编译的图成立；房间行写错的图，诊断会多这一个词，这是预期的。

| 行 | `main` 的值 | 他的值 |
|---|---|---|
| a slip near steps on a room | `e1aa78eb7e8a1d08d12e2f5acf329a8ee83c198654c51c18ff48fe76bdc98850` | `6da6b3961592712584b9514d5aa4f1fc7a7333f23c3ccb72848d06e29e0d013d` |
| a slip near risers on a room | `426b5fe4d7031aa6d8ee834f6b54cbeaf10bc01674c0f776c27040d5bc8a492c` | `1d7ab66bf96ed3598e579a2e5b0d27ac02d46197493f2cc00929d4ab29598af4` |
| a slip near going on a room | `a0b5d39537782f5543d05db9dbc0ed05cc6f12fd0b620d2b2f1cd7dd0fa4976a` | `187412be218af40aeda2b1527714099ac5396419bc06dc1696fc988e713052e6` |
| a slip near drop on a room | `e3a3976ff8564c3d68797b30aefa55965c5ad7529c05953d582b5157ba9466ff` | `60a27a1e16c0639dc545c30d26dc1a87b2aab168d00cc5318411a250425b4f40` |
| a malformed room line | `943f718f073bd68f01797c85e1804d07a37c614e66aea2d63b697cdcc73ad57f` | `3d604910fd288414bf4ec36fc90410c492406f27bf162d37590a79b3751205aa` |
| steps，去掉 `expect` 后 | `530bba5779e5ab0410285c57f545ba1474614aa91dca94ef75c3d9889761c3bd` | `a5fef6a354a998ccf1cbbe605405b7f57cc45d5d044256136360a63b8625b342` |
| risers，去掉 `expect` 后 | `6500922ee3b49b45af75a84daa93d02ed1eabf3f13497a880bc780302dd88381` | `76dc7964491b9788ca6c4c33989140d4dbaf8a89ca544444753af4dd09bbb08e` |
| going，去掉 `expect` 后 | `a9edd688f325706af1cd8d28fa10f48051b19f3839a05f1e3c1ce5b9b70b7342` | `d2003806e8b479276b8cb742337cac92200b6f7e0da8e1bda095007cdd5f13de` |
| drop，去掉 `expect` 后 | `96fd87a5e361790e81828f1f64b8bf8e481edaeea4999b96b660d383e5219c7f` | `238a8dc8d9ab4e0f9705394ffcd83f0da213926094eeae8c61bc9d6d2400a39a` |
| 写错的房间行，去掉 `expect` 后 | `9a3ad42ab6d351933e1b0d2ec5bfb14b6e8bc70479419cd1e06fd0ae0d009a87` | `2699acb70465c2f699533e17140cb13ebe7f44edfc9fa4b77f66db717674d184` |

这些都没有改。实现合入时由改的人重取并写明理由。

## 请他改的（可直接粘贴）

> Hi, and thank you for these three branches. The clause, the access-graph facts and the split slabs already work well together, and every plan in the repository that writes no `floor_offset` stays byte-identical. I know your last commits came just before the design note was settled, so several points below are simply places where the note moved afterwards. File and rule names are from your branches.
>
> **All three steps**
>
> 1. Please merge the current `main`. When you do, please drop the `schedule openings` move (`opening-schedule-hook.ts`, `opening-schedule-path.ts`, `scope-trace-hook.ts` and the playground and build files that go with it). `main` has since taken that table off the first-use path in its own way, and most of the source conflicts in step 1 go away with it.
> 2. Please apply the spec cuts C1 to C4 as the note lists them, in place of the other shortening in step 2. Without them `spec.llm.md` is over its cap after the merge.
>
> **Step 1: the room clause**
>
> 3. `main` now has one more form of room, `room … from walls at (x,y)`. After a merge it drops `floor_offset` without a diagnostic. Could it accept the clause like the other forms?
> 4. A sunken room should have no storey limit: `floor_offset -3000` under a 3000 storey is valid. Only a raised room is limited. The catalog entry and the language reference need the same change.
> 5. The range should be ±100,000, the limit of every other height (`MAX_HEIGHT`), not the modelling range. When the plan writes no height, please let the message say that 3000 is the default.
> 6. `heights.rooms[]` should appear only on a storey where a placed room wrote the clause. Today another storey of the same plan gets it too, and so does a plan whose only `floor_offset` is in a component that is never placed.
> 7. `clear_height` should appear only when the storey reports its own, less the offset. Please remove the fallback to the storey height.
> 8. In `checkFloorOffsetOverlaps`, please charge the step meter before skipping a pair with equal offsets, and cap the repeated reports as `W_ROOM_OVERLAP` does. A short example in the reference of a sunken area written as rooms that do not overlap would help readers.
> 9. `headroom` and `woflv` should leave out a room whose offset is not 0 and give the reason. Today a raised room under a pitched roof gets the same figures as a room on the storey floor.
> 10. `archlang transform --scale` refuses a plan with `floor_offset` because it has no rule for the number. Could you register it, with the other heights?
>
> **Step 2: passage steps**
>
> 11. The settled note draws nothing for `steps` in the first version. Please remove `passageStepsNodes` and its draw-budget and bounds entries, and reword the changelog, catalog and reference where they say "draws". The facts and the lint stay.
> 12. Please remove `W_ROOM_NO_STEP_FREE_ROUTE` and the `stepFreeRoute` setting. The note dropped it, because it would warn on a correct house.
> 13. `W_PASSAGE_STEPS_NO_FIT` tests only the four corners, against the ring on the wall centrelines. Please test the whole flight against the room's clear floor, so that a concave corner inside the flight and a flight that runs into the far wall are both reported.
> 14. `W_PASSAGE_STEPS_CLASH` should also report another flight. Please test the flight's own shape, not its bounding box: on a slanted wall a chair beside the steps is reported today. A rug should not count as an obstacle.
> 15. In `settlePassages`, each passage looks through all rooms, so the charge should be passages times rooms, not their sum.
> 16. `main` now asks for every lint rule to be listed in `scripts/gen-passed-check.ts`; `npm run gen:all` stops until the new rules are there. The two functions in `src/floor-offset.ts` that call each other also need a row in `test/recursion.allow.json`.
>
> **Sills and heads**
>
> 17. `describe()` should give `sill` and `head` above the storey floor, and the checks against a wall, a roof and a lining should add the offset. For example, a window with `sill 900 head 2100` in a room raised by 1200 still reads 900 and 2100, and nothing says that it stands above a 3000 wall.
>
> **Step 3: 3D**
>
> 18. A stair should keep the storey height as its rise. Today a landing room raised by 300 makes a 3300 stair on a 3000 storey.
> 19. A window on a wall between two rooms should be measured from the higher floor. `openingFloorOf` takes the first room it finds, so swapping the two offsets changes the result.
> 20. `besideRoom` uses the bounding box of a room that is not rectilinear, so the whole outer wall beside two triangular rooms drops to the lower floor. Please take it from the room's own outline. `roomsBesideWall` has a similar weakness: it probes only the average point and the middle of each edge.
> 21. Please charge the loops over walls and rooms, and limit how many room ids one section level mark joins.
> 22. The example page still mentions a thin line at the change of level and `--overlay floor-levels`. Neither exists any more.
> 23. Could the new example be a separate change? It adds digests to about 70 test files, and the feature is much easier to read without them.
>
> If any of these looks wrong to you, or the note itself is unclear, please say so. And if you would rather leave some of them to us, that is completely fine too.

## 哪些由我们补更快

在他的提交之上加提交，保留他的署名。

| 事 | 谁更快 | 为什么 |
|---|---|---|
| 合 `main`、去掉 `schedule openings` 的搬动（1） | 我们 | 本地已经试合一遍，知道每处取哪边 |
| C1 到 C4、`gen-passed-check` 登记、重新生成（2、16） | 我们 | 机械改动，已试过，结果在上限内 |
| `from walls at` 写法（3） | 我们 | `main` 的新代码，他没见过 |
| 下沉上限、高度范围、消息、按层列出、`clear_height`（4 到 7） | 我们 | 每处几行 |
| 不画台阶、删无台阶路线规则（11、12） | 我们 | 以删除为主 |
| 计步与封顶、`transform` 登记（8、10、15、21） | 我们 | 依赖本仓库的规矩 |
| 楼梯总高、两室之间的窗（18、19） | 都可以 | 改动小，但要手算期望值 |
| 台阶放不放得下、碰不碰得到（13、14） | 他 | 要重想几何，他最熟 |
| 斜边房间旁的墙（20） | 他 | 同上 |
| 净高与 WoFlV 略去（9）、窗台与门窗顶（17） | 我们 | 牵涉多处已有检查，他的分支还没碰过 |
| 示例单独成一步（22、23） | 他 | 示例是他家的房子 |

## 已定

五件都按建议定了：

1. 窗台、门窗顶（17）和净高、WoFlV（9）归第一步。
2. 分工：表中标「我们」的由我们补，几何留给他。先问他愿不愿意。
3. 新示例在功能合入后单独一个 PR。
4. 存档摘要接受新值，合入当天重取。
5. 上层外墙的墙脚往下接到下层墙顶，内墙照原稿。[设计稿](room-floor-offset.md)已补一句。

## 我们这一半：第一步

在他的提交之上加提交，保留他的署名，从集成分支 `83c2a56d7` 起。上面各节写的是评审当时的状态，这里写补完以后的。

| 条 | 补了什么 |
|---|---|
| 1、2 | 合并，去掉 `schedule openings` 的搬动；规格删减 C1、C2、C4，`spec.llm.md` 为 29,945 字符 |
| 3 | `room … from walls at` 读 `floor_offset` |
| 4、5 | 下沉不受层高限制；上下限 ±100,000；消息说明 3000 是默认值 |
| 6、7 | 只在有房间写了的楼层列 `heights.rooms`；`clear_height` 只由楼层自己的数减出来 |
| 8 | 重叠检查先计步，列满 200 对后只计数；语言参考里有下沉区的例子 |
| 9 | 净高与 WoFlV 略去有偏移的房间，理由是 `floor-offset`；图上的提醒和表格脚注也写明 |
| 10 | `transform --scale` 认得这个数，保持原样 |
| 16 | 第一步里两个互相调用的函数已经不需要，删去 |
| 17 | 门、窗、通道从两侧较高的地面量起；`describe()`、墙顶、屋面、内衬、卷帘门净空、楼梯旁的门都加上偏移 |

第 17 条的两处细节：没写 `head` 的通道仍止于墙顶；写出来高过墙、但房间下沉后其实在墙顶以下的 `head`，不再误报。`--view` 与 3D 还没有抬高地面，语言参考里写明了。

发布前又补了一轮：Plan JSON 不再给没写 `head` 的通道写出 `head`；两间房重叠与否和 `W_ROOM_OVERLAP` 用同一个判断
（`src/ir/room-overlap.ts`），不到 1 mm 不报；组件里的门窗等整层房间都定了再查高度，自动改法从所站的地面算；下沉房间的洞口
在墙里保持自己的高度，拆除的墙也一样；`archlang impact` 报出偏移的变化；3D 的 `assumptions` 列出没有抬高的房间。

### 几何上要他来改的，没有动

第二步：13（台阶放不放得下）、14（台阶碰到什么）。

第三步：18（楼梯总高）、19（两室之间的窗）、20（斜边房间旁的墙、`roomsBesideWall` 的取点），加上已定的第 5 件，上层外墙的墙脚。第 19 条可以直接用第一步算好的地面（`src/opening-floor.ts`）。
