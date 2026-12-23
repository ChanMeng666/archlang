# 按房间改一个数，先核对原稿（AF13）

**设计提案，第一、二步（A、B）已实现（#2004、#2007）。** 建议给接入设计工具的开发者一项只读操作。代理指定房间、宽度、原文和父稿，
ArchLang 给出改在何处、谁跟着动、哪些锁没守住。宿主保存委托、原稿和写回权。
依据为[卡片](../cards.md#af13)第 1177–1195 行、[取卡顺序](../v3.md)第 169、178 行及
[裁定](../rulings.md)第 1116–1121、1318、1326–1328、1345 行。下文行号据 `29dbc4079`（含 AF14），实测在 `38a54df22` 上做。

## 先改一次玄关

[改一间房](../../../edit-one-room.md)第 10–81 行的原稿在 `docs/from-an-image.md:63–88`。
记录目标为玄关 `r_hall` 东西向墙中线宽，保护 `r_main,w_main`。入口是否也固定，必须先分清。

1. 保存父稿。用 `archlang fmt old.arch --json` 取 `source_hash`，只读原文，丢弃规范化的 `formatted`。
   `describe --json` 读两间房的 `bbox.w`，本次 describe 输出没有摘要（`src/cli/commands-author.ts:119–162`）。
2. `archlang impact old.arch --set split=3200 --lock r_main,w_main --json` 退出 0，7 项变化，3 项牵连但未变。
   用 `applyLetOverride` 在副本改 `split`，对新旧稿各跑 `describe --json` 和 `validate --strict --json`。
   玄关 3000 → 3200，浴室 2400 → 2200，起居室 5400 → 5400 mm。两稿严格检查都过。
3. `archlang impact new.arch --against old.arch --lock r_main,w_main,d_front,door_2 --json` 退出 2。
   实测三栏为 **已核对不变** `r_main,w_main`，**改变** `d_front` 随居中位置右移 100 mm，
   **无法核对** `door_2` 为自动编号。另试 `hall_d=1700`，锁住的 `r_main` 下边上移 200 mm，也退出 2。
   两种 MCP 服务器在内存中复算同样的加宽，比较成功仍可同时有 `ok:true` 和 `lock.ok:false`，均不交回新稿。
   见 `src/cli/commands-analyze.ts:1454–1505`、`packages/mcp/src/tools.ts:1355–1375,1422–1426`。

容易出错的是从试算回到原文。把房间那行的 `split` 换成常数，浴室仍从旧坐标起算。搜第一个 3000 会误改同值、
标签或注释。`applyLetOverride` 换整个右式，不报落点，实测连 `3200 # comment` 都接受。
门宽宿主已为找回落点和验证可撤销另写一遍检查（`src/impact.ts:1612–1670`、`tools/editor-host/edit.mjs:235–266,298–323`）。

## 一次只改矩形房间的中线宽

拟议用法（`H` 代表选定父稿的完整 SHA-256）：

```text
archlang edit old.arch --room r_hall --set size.w=3200 --old 3000 --via split --expected-hash H --lock r_main,w_main --json
edit({source, expected_hash:H, room:"r_hall", set:"size.w=3200", old:"3000", via:"split", lock:["r_main","w_main"]})
```

`set` 只收 `size.w`。旧、新字面量均限无后缀十进制正整数毫米，不收空白、注释、符号、算式或单位换写。
新值须在 `MODEL_RANGE_MM` 内且与旧值不同。拒绝移动、增删、批改、净跨反算、自动改门位和通用字段路径。
移动要选基准，增删涉及引用、编号与注释归属，另需证明（`src/ast.ts:366–399`、`src/impact.ts:84–101`）。
AF18 负责按需签名，AF35 负责实例与共享定义，均不在此重做（`cards.md:1217–1219,1366–1372`）。

| 写法或目标 | 代理看到的处理结果 |
|---|---|
| 无 `level` 的单层平面，入口文件根语句，唯一手写 `room id=` | 按种类、层域、区分大小写的 id、声明 span 对上唯一解析对象。前后均核对。显式写成 `room_3` 也按声明认 |
| 匿名、同名冲突、缺失、只凭标签或序号 | “找不到唯一的手写房间编号，请先在原稿写明 id。”保留已有解析诊断 |
| 组件体、内联调用、`place` 实例、循环、条件、区域内声明 | “只支持直接写在根部的房间。展开的一处可能产生多件，不能按实例回写。”不剥去实例前缀 |
| 有导入，或有任何 `level` 块（即使只指底层） | “入口摘要不覆盖导入文件。”或“锁只比较最低层，无法保护其他楼层。”不读外部文件，不默认选同名底层 |
| `strip` 子房、圆、多边形、相对放置 | “此处的宽度或位置由另一条规则生成。首版只收独立的 at + size 矩形。”即使相对房有字面宽也暂拒 |
| `size 3000x4000` 或 `size 3000 x h` | 只换第一个数，保留分隔符、高、空格和注释。不得指定 `via` |
| `size split x hall_d` | 缺 `via` 就提示“宽度读 split。若同意改参数和检查其他使用处，请点名 split。”仅接受同名直接引用 |
| `size (w - split) x h`、嵌套引用、函数、带括号的值或计算所得的 `let` | “没有唯一可替换的数字，请另选直接读取参数的房间。”不反解，不把表达式折成常数 |

判断凭 `src/id-deltas.ts:60–71`、`src/ir/expand.ts:1–10,433–463`、`src/ast.ts:1137–1170`、
`src/impact.ts:635–662`。点名参数时限声明在前、唯一且右式为一个数字的根 `let`，遍查嵌套赋值与遮蔽，
不能排除异义即拒。允许其他读者，但每一处读取都要随结果列出（位置、所在语句、`impact` 会不会为它报一行）。
`impact` 只为房间、墙和构件报变化。轴网、场地边界、拆除的墙、条件和循环读了这个参数，它一行也不报：
实测 `axes { x at 0, split }` 随 `split` 移了 200 mm，`changed` 里只有玄关。有这样的读取就拒，
理由写“这个参数还决定了比较查不到的东西”，并指出在哪一行。门宽宿主已有同样的保护（`tools/editor-host/edit.mjs:391–397`），
本操作不得更松。禁止从 `why` 推断唯一读者（`src/impact.ts:10–25,94–101`）。

## 两道核对与一个替换

1. **核对父稿。** 宿主把选定原文和当前原文分开保管。纯函数 `edit(current, expectedSource, request)`
   先逐字比较两份有效文本。CLI 以 `readGuarded` 核对文件原字节，拒绝 stdin、缺摘要和 UTF-8 不能无损往返的输入。
   MCP 对传入文本的 UTF-8 重算，必须在处理前比对，按原样包括 BOM、CRLF。含孤立代理项的文本先拒，否则两份不同的稿会得到同一个摘要。两端在摘要通过后把同一已验快照传给库。
   摘要来自上次选择，不能临时对新稿自签。只改注释仍换稿；字节相同的不同文档或撤销后重现的版本由宿主再核文档键和版本号。
   实测原稿前加 `# 换稿 🏠` 和 CRLF，旧数仍为 3000，`fmt --expected-hash` 退出 4，`E_STALE_SOURCE`。
   见 `src/cli/source-hash.ts:121–168`、`packages/mcp/src/tools.ts:280–327`。
2. **核对旧值。** 只读解析树，在 `sizeSpan` 或被点名的 `let` 语句范围内用原词法流定位。
   `dimension` 是一个词，按其原文中唯一的 `x` 分出左端，分词形式要求宽度恰为一词且后接 `x`。
   参数只取等号后的数字词。词界和语法树须一致，拒绝重复子句、越界或不唯一的落点。逐字符比 `old`，
   不相等报“原数已变，请重读”，即使求值相等。重新解析候选，确认仍指向原声明（计入替换造成的偏移），核对两侧实际宽与各自输入。
   实测网格 100 时 3201 会吸附到 3200，须拒绝（`src/parser.ts:2101–2113`、`src/lexer.ts:553–560`、
   `src/elements/room.ts:339–347,734–747`、`src/num-format.ts:30`）。
3. **只拼一次。** 成功交回 `{ok:true,span:{start,end},span_unit:"utf8-byte",replacement,source,impact,locks,written:false}`
   和写点、被替换的原文、两侧中线宽。CLI 和 MCP 另给 `source_hash,output_hash`。沿用 `reroll` 的半开范围与替换文本形状，
   明定本次 span 是父稿 UTF-8 字节。内部 JS 切片用 UTF-16 下标，按两端前缀计字节后才对外报数，已有诊断与
   `impact` 内部坐标保持原约定。换稿例中数字是 JS [363,367)，字节 [369,373)。不能把字节下标直接传给 `applyFixes`。
   逆替换用新字节长度，须还原全部字节（`src/reroll.ts:86–90`、`src/fix-apply.ts:82–99`、`src/input-limit.ts:19–35`）。

沿用 lint 单点替换的做法（`src/lint/rules/dims.ts:203`、`src/fix-producers.ts:450–473`、
`src/diagnostics.ts:39–64`），不自动应用其他修复。不走重印路径（`src/repair.ts:1880–1895,1940`、
`src/format.ts:75–83`）。原稿、候选各自检查解析、求值、绘图预算和编译错误，参照 `src/repair-check.ts:10–25`。
操作拒绝时只交 `ok:false,written:false,reason`、可用诊断与已算出的比较，绝无补丁、新稿或输出摘要。候选错误标明侧别，
不把其坐标当原稿坐标。文件摘要检查在操作前失败时沿用现有 CLI 错误格式（见 `src/cli/source-hash.ts:99–111`）。

## 能试、能选、能写

- 宿主先查试算权、有效期、次数和指定写点。库对这一对文本调用一次 `impact(before,after,{lock})`，
  在结果中保留原报告。省略锁则标明未请求，空列表报错。比较失败、任一保护对象改变或未查即拒。
  三栏按去重请求顺序，从 `violations`、`refused` 分出改变和无法核对，余下才算查过未变。
  “未变”只指几何，改了文字标签不算。**锁定的墙要另比端点与厚度，逐位相等才算未变。** `impact` 认为墙挪动不超过
  10 mm 就不算变化：实测墙跟着房宽移 5 mm 或 10 mm，`lock.ok` 仍为真，11 mm 才报。这是现有 `--lock` 的漏报，
  由 [RM9.337](../cards.md#rm9-337) 先修，C 步依赖它，不在本操作里另写一份比较。
  `checked:false` 全列未查。实测将副本的 `split` 右式改为未定义名，三个显式 id 都未查，两个失败列表却都为空。
  若定位或编译先失败，也把请求的锁全列未查。房间锁不保护房内物件，`held` 不算验锁（`src/lock.ts:7–20,121–196`）。
- 原样保留 AF14 的 `id_deltas`（空时省略）。配对、重用、移除均不转授权。`undecided`（含整表超限）、
  `unknown`、截断或覆盖不足，宿主禁止选稿和写回。逐项核对允许的变动、原约定、删除或放宽的 keep、门的连通性和严格检查结果。
  见 `src/impact.ts:731–797`、`src/id-deltas.ts:324–339,877–924`、`tools/editor-host/changes.mjs:486–505`。
- 共墙试算点名 **living** 的 `wall_x` 4300 → 4050，目标是加宽 **study**。外墙 200、隔墙 100 mm，
  本例两室的短边净跨均为中线宽减 150。实测客厅 4150 → 3900，书房 3550 → 3800 mm，独立下限 3800、3650 均满足。
  只许两室改宽、隔墙与 `inner` 左移 250 mm。锁 `entry,west,east` 退出 0，加锁整间 `living` 退出 2。
  原稿书房自带下限仅 3300，不能顶替委托（`tools/editor-host/shared-wall.mjs:6–36,62–99`、`by-hand.mjs:2–19`）。
- `try-only`、可选下一稿、逐稿确认分别测。实测自动选稿但无写权返回 `next-draft, mayWrite:false`。
  写回另需宿主明确授权，按文档、版本、原字节和获准候选做原子条件替换，冲突则保留原件。无此能力只交副本。
  撤销也须匹配当前候选。CLI 无落盘开关，MCP 不写文件（`tools/editor-host/grant.mjs:124–167`、`edit.mjs:445–482`）。

## 入口、开销和冻结

`src/edit.ts` 由 `src/index.ts` 导出，单向调用现有能力。解析器、注册表、编译和首用入口均不得依赖它。
不加语法、依赖或诊断码，前提不满足时返回结构化原因，源码错误保留目录诊断。新增目录修复文案会经
`src/diagnostic-json.ts:17–18` 进入首用。按任务给的约 400 / 700 B 余量，实施时对照主线和分支的静态依赖与三条 gzip
路径，出现编辑代码即退回（`src/compile-path.ts:2–16`、`src/first-use-path.ts:2–17`、`scripts/embed-path-size.mjs:56–82`）。

建议一次编辑另用 `withStepMeter(0)`，按每趟扫描或复制的码元数预扣，对每个节点、词、锁及索引项先扣步数再访问或分配。
先看长度再建表，线性遍历，禁止逐锁重扫。两次编译与一次比较内部各保留原预算，不能假定外层计数器会累计嵌套调用的开销。
编辑或编译超限整次拒绝，不重试（`src/expr.ts:796,832–844,887–901`、`src/reroll.ts:832–883`）。

CLI 在 `src/cli/commands-author.ts` 走 `CliIo`，`run.ts` 分派。退出 0 表示交付候选，1 为内部错误或读取失败，2 为旧数、
目标、图纸或锁被拒，3 为用法错误，4 为文件换稿。拒绝重复的单值参数，避免后一项覆盖前一项。
MCP 在 `registerTools` 走 `hashingGuarded`，请求错误（含换稿）归 `arguments`，原稿错误归 `source`，
旧核心缺导出归 `environment`。传输层或参数模式先拦截时没有编辑结果。
见 `src/cli/io.ts:32,321–359`、`src/cli/run.ts:118–160`、`packages/mcp/src/tools.ts:100–107,228–268,329–331`。

本地与托管服务器共用 17 个 MCP 工具和六项资源，另有按主题读取。托管多 `read_me` 和查看器，无 PNG。CLI、stdio 无托管输入和频率上限。
托管逐参数 64 KiB、请求 256 KiB、深度 64、每批 8、每地址每 60 秒 600 条。托管端也拒绝超过单参数上限的候选，避免无法再交验。
建议两种 MCP 对编辑完整紧凑回复新增 4 MiB 检查，超限整份拒绝，现有 4 MiB 仅限 AST 字段。
见 `packages/mcp/src/tools.ts:221–225,519–568`、`src/share.ts:45`、`packages/mcp-worker/src/` 下
`server.ts:76–103`、`app.ts:137–156,329–363`、`limits.ts:13–52`。

## 取舍和拆卡

只补手改教程最省，仍须猜落点。宿主示例可管授权，解析和字节换算会在每个接入端重复。
只给库适合能引入 JS 的宿主，纯命令行和 MCP 接入者仍需适配。建议三端共用上述窄操作，先验库再接两端。
若同等正确性下原脚本返工更少，按 AF60 暂停增加入口，记录误拒和错放，不宣称收益（`cards.md:1586–1590`）。

下表为提议工时，每步一天。生成物列只列内容变化，假定新增根测试各一份（D 只改包内测试），沿用已有命令和工具模块。

| 步骤和前置 | 交付、证明及禁区 | 生成物 |
|---|---|---|
| A 依赖 AF14 | 内部定位与单处替换。验证尺寸连写和分写、同值注释、中文、BOM、CRLF、撤销，分别拒绝同稿旧值错误和换稿旧值相同。逐项验证拒绝原因，不改解析器 | `docs/agents/module-map.md`、`test/INDEX.md` |
| B 依赖 A | 点名直接参数，复算玄关与浴室。验证嵌套重赋值（含组件体与区域体）、算式、注释注入和网格吸附。逐处列出读取，轴网、边界、拆除的墙、条件、循环读了它就拒。保留所有引用原文 | `test/INDEX.md` |
| C 依赖 B、AF52、AF53、RM9.337 | 导出库函数，接入比较与宿主复验。验证三栏（含锁定的墙移 5 mm）、共墙、锁整间客厅被拒、权限切换、预览后换稿及预算耗尽时零写入。不建事务协议 | `docs/agents/public-surface.md`、`test/INDEX.md` |
| D 依赖 C、所有者准许工具说明的字节数 | 一处注册 MCP，在两种服务器重放 A–C，验证无效参数、旧核心、边界值。更新工具表和固定名单，不动技能、版本、握手或路由 | `packages/mcp/capabilities.md`、`docs/agents/public-surface.md` |
| E 依赖 D、规格书留量复核 | 接 CLI，逐例对照 MCP 及独立 `impact --against --lock`。核对退出码、摘要和零写入。不加写开关，不提高上限 | `test/INDEX.md`、`docs/agents/public-surface.md`、`docs/cli-reference.md`、`spec.llm.md`、`llms-full.txt`、`llms-full.mcp.txt`、`src/context-size.ts`（跨舍入档时） |

依据为 `scripts/` 下 `gen-module-map.ts:28–36,123–135`、`gen-test-index.ts:144–174`、
`gen-surface.ts:95–109,219–245`、`gen-cli-reference.ts:128–146`、`gen-llms-full.ts:445–450,476–519`。
D 先登记工具，E 同名命令不再进纯 CLI 列表（`packages/mcp/scripts/gen-capabilities.ts:168–174,229–231,281–285`）。
`scripts/gen-llm-spec.ts:768–795,956–966,1050–1058` 的简表加八单位，不动 `src/spec-topics.ts`。
本次在内存中生成的规格书长 29983 个 UTF-16 码元，门槛严格小于 30000。按任务给出的四个码元余量设计，改用 `Key flags` 并注明 edit 只收文件，净增三单位。
用拟议命令行条目在内存试排，两份全文各增 1275 字节，取整后的全文 199 → 200、CLI 43 → 44 kB，预计会更新大小表。
保留 `each in` 句与全部断言（`test/llm-spec-drift.test.ts:124–130,238–274`）。

**须由所有者决定。** 建议维持申诉冻结，不发版、不改技能。RM-D280 仅容许生成后插件逐字节不动的清单修改。
E 只增命令，不动七条摘要，实施时整树比较，有差异即等结案。技能正文会复制到两个插件，另案处理
（`rulings.md:1057,1065,1194`、`scripts/gen-agent-manifests.ts:88–93,120–121,273–283`、`scripts/gen-plugin.ts:35–67`）。
D 会新增一个 MCP 工具，而 `packages/mcp/test/tool-bytes.test.ts:19–39` 把工具数和说明字节钉死（stdio 17 个、35,047 B，
hosted 18 个、35,100 B），抬高要所有者批准。现有工具每个占 1,189–4,806 B，`impact` 占 3,703 B。C 步合入后先写出说明草稿、
量出确切字节，再去请示。未获准时只交库函数，不改这两个数。
AF35 要改的是家具实例（`cards.md:1366–1368`），本设计没有家具或实例的定位方法，须由 AF35 自己写。
建议维持宿主独占写权，任何生产覆盖、放宽铁律、发布或付费评测均另议。本提案不申请这些权限。

## 第四、五步（D、E）动手之前：说明草稿与字节数

编写中：本节将给出 MCP 工具说明草稿、CLI 条目草稿和各项实测字节数，供所有者批准。
