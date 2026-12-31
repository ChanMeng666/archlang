# 产品开发规划 v2：会说不、说得出出处、事实读得出来、改一处不动全局（2026-11-10 修订）

[空间事实与局部修改的分工](design/spatial-review.md)（[RM-D444](rulings.md#rm-d444)） · [取卡顺序](v3.md#before-review) · [恢复点](handoff.md)

**一句话：** v1 的判断"先可信，再可达"不变。v2 加一条：已经有人把 ArchLang 接进自己的工具，11-10 的调研也指出专业度的缺口"更多在可追溯与数据，而不在新规则"。所以把排期从"多补规则"挪向"出处、读得出来的事实、契约、按时发布"，并把四份互相过期的 handoff 并成一个队列。

**起因：** 所有者 2026-11-06 要求"按 archcanvas-growth 的调研、分析、思考、策略，做 archlang 后续的产品开发规划，目标是有竞争力、吸引用户、满足痛点、有独特优势、设计上专业优雅且克制"。v2 是 2026-11-10 按六份只读报告（A 专业化包与影响力审计、B 竞品、C 需求与战略、D 仓库计划状态、E issue 与采用、F 红队）做的修订，出处见 `archlang-lab/plans/product-roadmap/evidence.md` §G。

## 如何使用本文（给新会话）

专业制图与交付先看[十二项对照](design/tsdraft.md)，按[下一轮取卡](v3.md#drafting-delivery)和卡头依赖执行。

当前[AI 本位的产品原则](design/ai-native.md)与[受托范围](rulings.md#rm-d349)适用于全部新工作。下列历史计划中的人工选择是可用路径之一。已完成卡保留原交付，见[增量验收与社区扩展](design/extension-handoff.md)及[新卡](v3.md#extension-work)。

> **v3（2026-11-18）：** 本文 §3 里还没做的排期，已由 [`v3.md`](v3.md) 替代。v3 的依据是两场调研：AI 优先语言调研和 growth 的用户需求调研。v3 新增第 11 轨（RM9.0…RM9.15；2026-11-27 RM-D95 又加 RM9.16…RM9.18），开工要所有者一句话（RM-D64）。本文的裁定、§4 和 §5 保留，v3 另有补充。

1. 先读 `handoff.md`，确认当前位置。按 RM-D15，全部开发排期的恢复点都在这里，其他计划的 handoff 只留一行指向它（RM0.1 落地这些指针）。
   涉及 SVG 组合或改图反馈时，从 [RM-D195](rulings.md#rm-d195) 分清宿主隔离、跨版本配对与读者理解，再查 [v3 排期](v3.md#svg-work) 和 [面积读数验收](cards.md#rm9-49)。
   对话里展示和继续改图时，看[方案选择与回退](design/chat-replies.md)和[分工](v3.md#chat-replies)。
   代理学习语言、保留原需求、共享组件和第三方扩展，先读[场景与验收](design/agent-design.md)，取卡看 [v3 §3](v3.md#agent-design)。
   代理改图后换进程接手、量净宽与跨项目复用，见[两份可重放委托](design/agent-continuation.md)和[开发顺序](v3.md#agent-continuation)。
   量诊断与守卫、写明一次通过说明了什么，见[向 Rattle 学什么](design/borrow-rattle.md)和[开发顺序](v3.md#borrow-rattle)。
   双门改稿后怎样对照平面、详图、数量和修订，见[四页交付的十一项职责](design/four-sheets.md#scope)、[独立回读与离线接手](design/four-sheets.md#readback)及[AF128–AF136 顺序](v3.md#four-sheets)。
   收图、改稿与算量怎样共用证据，见[回读与交接的分工](design/interop.md#owners)、[算量依据](design/quantity-review.md#evidence)和[AF137–AF153 顺序](v3.md#quantity-review)。
2. 取卡从 `npm run -s lookup -- next`（`handoff.md` §2）开始，顺序只按 `npm run -s lookup -- order`（`v3.md` §3）。遇到依赖，先核对已合并的 PR。旧阶段日期不挡开工（RM-D27）。
3. 按编号读当前工作树原文，例如 `npm run -s lookup -- RM9.211 RM-D195 UF.6`。找不到编号时先查[前缀表](../../agents/ids.md)。按主题查[卡片索引](cards-index.md)或[裁定索引](rulings-index.md)，脚本和代理用同内容的 `cards-index.json`、`rulings-index.json`（例如 `jq '.cards[]|select(.status=="todo")' cards-index.json`），再按需读 §2、§4 和卡内出处。已裁短的卡保留锚点和结项说明，旧批次见 `archlang-lab/plans/product-roadmap/cards-done.md`，后续批次从同库 `index.json` 按 `closed-cards` 找包，在包内按原编号查。
4. 本计划的卡大多是**对已有卡的排序和打包**。打包卡落地时，被打包的原卡（backlog 的 `U.*`、`PS*`、`CRF*` 等）同时裁掉，不要留两份记录。
5. 门禁见 `cards.md` §0，执行与并行规则见 `AGENTS.md` 和 `docs/agents/orchestration.md`。

---

## 0–1. 已移走

§0（这次修订改了什么）与 §1（证据一页纸）已移到 `archlang-lab/plans/product-roadmap/readme-v2-evidence.md`，原样；§2 以后留在这里。

## 2. 原则（在已有计划的原则之上）

1. **先可信，再可达。** 每条新规则按层归位：**有效性**规则在合法图语料上零报、在私有留出缺陷上必报，否则不合并；**图纸完整性**（如没画指北针）走 `finish sheet` 的填充和 `validate --stage drafting` 的提示，不是默认 W；**文化或偏好**（如湿区叠放）走 `score --taste` 的 `A_*` 行或作者自报的 `keep`（ADR 0032）。公开的覆盖数字是首次接触复测的"N 个缺陷、lint 报出 k 个"，不是对着夹具写出来的通过率。
2. **克制的工具会说话。** 凡是改了作者输入的地方（单位猜测、网格吸附、默认值、丢弃的标签）都要出声；凡是算不准的地方省略并说明（ADR 0027）。本计划把所有"静默接受"当缺陷，但 Show HN 前只加 W，不把今天能编译的图变成 E（那是 2.0 的事）。
3. **一个编辑原语。** `keep` / `impact --lock` / `status` / `diff` 是同一件事的四个面：改一处、其余不动、看得见什么动了。它们在 README、docs、playground 起手、技能循环、MCP 说明里以同一组词出现。
4. **互操作去除反对意见，不做标题。** 导入导出是功能事实。IFC 不承诺，只定触发。读图永远不进语言，只进工作流和一个输出可 lint 文本的导入工具。
5. **语法只在非做不可时加。** 每张加语法的卡都标 `[语法]`，依赖 PS7.9（spec 腾空）先完成，带字节恒等律。本计划排到的 `[语法]` 形式：RM6.1 两个（剖切符号、楼板 datum）、RM-D17（MF-D11）定下的净高子句一个、RM1.2b 的 `keep site …` 度量与窗的可开启值两个（PS7.9 按这五个算）；线下另有 RM4.2 的 `schedule fixtures`、RM3.4 的尺寸单位显示。都可拒。~~阶段 A、B、C（冻结前与冻结期）不加任何语法。~~ 2026-11-11 起（RM-D27，§6.5）：`[语法]` 卡不等日期，只等它的真实依赖（PS7.9 先合并、设计稿已写、字节恒等律成立）。
6. **图纸先像图纸。** 比例尺、图例、细线、净尺寸这些小而可见的缺陷，排在任何新能力之前。~~但会动金样的绘图修正不排在 Show HN 截图之前。~~（RM-D43 作废，§6.14）
7. **记录不说谎。** 卡片状态、whats-new、README 里的数字与代码一致，不一致先改记录；红的 nightly（#497）先分诊。
8. **不做的事写明。** §4 的"不做"清单与"做"清单同等重要，这是"克制"的定义。
9. **每个事实要有具名消费者。** 新的 `describe` 事实、导出字段、数据子句，卡里写出谁在读它（一个仓库、一个工具、一条规则）；只有推断的读者时照实写"可能的读者"，并排在有具名消费者的卡之后（backlog M.16 的既有规则，提升为排序依据）。
10. **出处先于规则。** 出处的数据结构（RM1.6a）落地之前，不新增由 profile 数字驱动的规则。出处的核实等级取五值之一：`V`（读过官方原文）、`S-full`（读过全文第三方副本）、`S-secondary`（转述、摘要、讲义）、`M`（杂志）、`convention`（无文献的约定）。进新规则或公开夹具的只有 `V` 和 `S-full`（drawing-set D13）。
11. **合并不等于交付。** 外部贡献或安全修复在 `main` 上停留超过七天，就发布。建议节奏（发布由协调者定，[RM-D470](rulings.md#rm-d470)；见 `docs/agents/iron-laws.md` § Owner policies）：1.58.0 立刻、1.59.0 约 11-21、1.60.0 约 12-21（避开 Product Hunt 那一周）、1.61.0 约 2027-01-05。这些日期是发布的建议，不是卡的门（RM-D27，§6.5）：卡做完就合并，不为等一个切点而停；合并了的卡进下一次发布。
12. **一个队列（RM-D15）。** 排期和恢复点只在本计划；其他计划的 README 留作设计和裁定的出处。
13. **好看建在画得对之上，而且同源。** 每个 3D 画面和每张图都由编译器从 `.arch` 源文件产出，不用 AI 图像（PS-D11 的"compiler output only"）；3D 只画平面里写了的东西，每个默认值进 `assumptions[]` 账本（ADR 0030 决定 5，V-D4）。视觉卡不得让 `describe()`、`lint()` 在语料上移动（铁律；绘图层 lint 规则的例外按 ADR 0032 逐图列出）。
14. **先修、再显、后加。** 顺序是：修可见缺陷（RM8.1、RM8.2）→ 让 3D 画出已有的词和已有构件的细部（RM8.3、RM8.6、RM8.7 的 3D 一半）→ 把已有的丰富度展示出来（RM8.4、RM8.5）→ 才加新词（RM8.7 的新地面词、RM8.9）。RM8.8 的接触阴影不是新词，排在展示之后（RM-D23 已批准）。新词每个都要有 2D 符号和 3D 生成器同卡交付（visual-assets V-D6）。

---

## 3. 排期

排期以 [`v3.md`](v3.md) §3 为准。原来的 §3"排期 v2"已移到 `archlang-lab/plans/product-roadmap/schedule-v2.md`。

## 4. 不做（本计划的克制）

| 不做 | 为什么 | 出处 |
|---|---|---|
| 第三方 3D 家具资源包 | glTF 家具包由下游查看器自行选择。核心与 `archlang-3d` 继续用平面自带的目录绘制家具。展示着色许可不授权引进外部模型或资产包 | RM-D182、[RM-D376](rulings.md#rm-d376) |
| 超出授权的 3D 能力 | **仅主动选择的展示模式**可用 PBR、位图纹理、实时阴影（[RM-D376](rulings.md#rm-d376)，[只规划，暂不实施](design/3d-presentation.md)）。不把三项带入默认预览或标准导出。既有 Walk 与可选投影见 #1930、#2023，未授权扩展漫游。仍不做照片级承诺、AI 图像、物体发光或新增照明（MF-D2）、提前剖面立面（D3，N10，RM-D43）。继续允许表达已有室外地面、围栏与地面材质，完善已有构件和家具细部、平滑法线、抗锯齿、调色调灯与确定性烘焙接触阴影和环境遮蔽。美观项仍按 RM-D370 暂缓。Day 90 STOP 和 PS-D11 不变，书签量不能单独立项。产品词只用“3D 预览”，与平面并列，不用 render、walkthrough、photoreal、model 作卖点 | 2026-11-01、C6 实施 7、drawing-set D3、RM-D21、RM-D23、RM-D94、RM-D330、RM-D370、RM-D376 |
| 把读图做成语言的一部分 | 读图是幻觉陷阱（"照片是它开始猜的地方"）；语言只接可 lint 的文本 | N4 想法 1；C6 实施 8 |
| IFC 导出的任何承诺 | 一个用户问过；所有者已取消跟进；"not close, never promise it" | DD 2026-11-03；2026-10-31 |
| 在 `compile()` 里放求解器 / CP-SAT / 辖区条文库 | ADR 0004/0005/0006；`arch solve` 等 `keep` 有真实使用 | PS6.1 |
| 合规、报批、"符合某规范" | 五个 profile 全是 advisory；禁用词 | positioning 规则 3 |
| 托管付费层（11-04 P2-3） | 与"收入其次"、无遥测冲突；路线图自己要求先写决策备忘 | 2026-10-09 |
| 灯具/照明图层、luminaire schedule、照度与发光（**改写于 2026-11-10，MF-D2**：吊灯、吊扇等挂顶物和窗帘允许**作为物体**进入，即占地、高度区间、碰撞、3D 几何，见 `../math-foundations/` §6.2；照明专业本身仍然不做） | 一条回复的诉求；核心不画灯光；`schedule fixtures` 已够 | C6 floorcraft-chiro；MF-D2 |
| 拖拽画布 GUI | 代码即产物；playground 的 knobs 是边界（public-surfaces）；code-is-cheap 的教训是"画布与代码合并"，那是 playground 的事，不是语言的 | public-surfaces README |
| "门浮在空中、没有台阶"的检查 | 立面层面；核心只画平面（ADR 0021） | B §B |
| 阳台所需的"墙高" | `height` 已存在，核心不画它；3D 预览已显示它 | spec |
| "关着的门却画了开启弧"的检查 | 不适用：ArchLang 的门扇由 `door` 的种类与 `swing` 画出，不存在"关着却画弧"的状态；这是像素生成器的缺陷类 | B §B；HO 03 |
| playground 里"输入精确长度、面积标签"（11-06 实施 7） | 已有：顶层 `let` 的 knobs 就是精确长度输入，房间卡片显示面积（public-surfaces 阶段 0–4） | C6 实施 7 |
| 任意角度旋转、`area`/`m2` 语法、轴测修复 | 已明确 parked / won't fix | P3-7、T6、V.1–V.4 |
| 面向不想学 CAD 的业主的易用系统 | 那是 ChatGPT app 的入口；语言不为此改 | N4 A8 |
| Pattern Language 层、"按建成现状"的真值、游戏关卡/DCjson 导出 | 各一个人的提问；G6 等所有者回复，N10 后无回复即关 | N4 A10；preview-and-remodel G6 |
| 组件接缝的"单一所有者"规则（城堡启发） | 证据极低（他领域一条评论）；记为触发：两个 `place` 实例在共享边上对门洞冲突的真实用例出现时再议 | N5 |
| AECBench 提交、OAS/OpenPlan3D 上游联络（11-04 P2-2/P2-4） | 前者未发布；后者是所有者的对外动作，代理起草 issue 文本即可 | 11-04 路线图 |
| 把 OAS 叫"行业标准"、把下载量叫 traction、"first/only"、"唯一" | 禁用 | positioning |
| 墙上的结构标签 `shear`、`fire-rated`，以及除纯标注 `load_bearing` 以外的承重标签 | 铁律 D25：墙没有结构属性、不做承重检查。唯一例外是所有者亲口批准（原话“我选择批准”）的纯标注 `load_bearing`：只影响画法、图例和可选的 DXF 图层；编译器不从它推断、也不声称任何结构含义；文档和输出写明它是标注，不是结构校核（RM-D163；卡片 RM9.63） | 专业化包 P2-B；A §D1 |
| 按窗种猜可开启比例 | "精确或省略"（ADR 0005/0027）；只收作者写出的值（RM1.2b） | 专业化包 P1-F；A §D2 |
| 把拼接后的墙几何放进默认 `describe()` 或 Plan JSON | 铁律：不为回答 `describe()` 的问题去构建墙体接合；默认输出被语料 digest 钉住；Plan JSON 是往返格式 | #681 原文；A §D4 |
| 占用分类、喷淋、地理锚点等建筑标志（挂起，不是永拒） | 与 RM-D5（不扩 `site` 字段）方向相反；没有非住宅疏散或室内地图的外部请求。出现请求时单独提裁定 | 专业化包 P1-B；A §D3 |
| Wi-Fi 覆盖、电气布置、通风量表、IMDF/IndoorGML/ROS 导出进核心 | 都是 overlay；核心不放辖区条文库。电气按调研包自己的门：2027-01-31 前 Floorcraft 的电气功能显出用户反响再议。RM-D147 确认：电气、给排水、暖通都不进核心，社区包可从文档链接 | 专业化包 use-case；A §F |
| 任何 IFC "保证"措辞、IDS 文件 | "不承诺 IFC"不变；触发前不写 | 专业化包 P1-G；A §D8 |
| `--layers iso13567` | 没读到原文，没有需求 | 专业化包 P1-C |
| 公开的 ResPlan 指标报告、把旧内部评测改称行业基准 | RM-D3 与 A2 仍约束旧材料。另起的[独立开放行业评测](v3.md#open-benchmark)按 [RM-D383](rulings.md#rm-d383) 启动 | 专业化包 P2-E；A §D7 |
| PyPI 包装、付费目录、中文社区推广 | 前者等真实的 Python 用户；后两者是所有者的决定，2026-10-22 的政策是不做中文社区营销 | 影响力审计；C §E.2 |

---

## 5. 信号与反证（何时改排期）

| 信号 | 动作 |
|---|---|
| Show HN 评论要图纸集 / 剖面 / IFC | 批次 D 把对应项提前（checker-reach §5 既定） |
| **已触发（2026-11-06，#532）：** 外部用户 gerontec（GitHub 账号与 #362 的 bobsch-io 不同，是否同一人未确认；若不是，这就是 D24/D41 等的"第二个人的提问"）用 `describe --json` 和 `compile -f json` 的公开输出，在自己的 MIT 工具（`gerontec/archlang-section`）里画出了剖面，并提出两件 `describe()` 缺的事：楼板构造层（层高是唯一竖向基准）、平面上的剖切线元素 | 这是 D24 "a landing cannot stand in for" 和 M.16 "每个能力要有消费者" 的触发。动作：RM6.1 进批次 D 首位（DS11 剖切符号 + 楼板构造 datum 只进 `describe()`）；DS13 自己的剖面仍按 D3 等 N10 已读（~~Show HN 之后~~，RM-D43 作废）；`archlang-section` 作为下游读者进 docs 的生态一行（ADR 0031；落在 RM0.4） |
| 第二个独立来源带 mask 或 PDF 样本来问导入 | RM3.3 从"等待"变"开工" |
| 三个外部用户在格式之前先要 IFC | 11-04 的交换触发：IFC 以下游包形式进入批次 D 第一位，先过 archlang-3d M5 的 spike 判据；RM7.2 先于它（growth 2026-11-10 决策） |
| N10 读数 | 照读，记为受干扰（PS-D11）；N10 只作为"已读"的门（drawing-set D3），读数的结论不挡任何 ArchLang 卡；CR-D2 的 Tier B 与 D29 的 wave 4、6 仍等它；3D 能力的节奏由 `packages/archlang-3d` 的维护自定 |
| RM1.2 某条有效性规则在合法图上误报或在私有留出集上漏报 | 该条不合并 |
| RM1.1b 复测的报出数没有比 RM1.1a 高 | 轨 1 从"补规则"转向"对账与说明跳过了什么"，不再加规则 |
| OpenPlan3D 导入 8 周无人用（issue、Worker 调用、无遥测的来源） | OAS 降级（既定） |
| check suite 到 2027-03-31 无外部运行 | 留作内部测试，不再推广（既定） |
| agent-reach 四项 2027-01-09 有两项动 | 继续；否则 2026-10-09 反向条件 4："(c) 是一句话不是战略"，阶段 F 收缩到轨 1 与轨 4 |
| 前沿模型连续多次运行近零可检错误 | 轨 1 转向公开覆盖数字 + 对账，仍不停 |
| Show HN 评论明确要剖面 | 按 v1 既有规则，RM6.1 提前到波次 2′：占 CRF1 → RM7.2 在线下首位的位置；所有者说一句，就放到线上 |
| **读数的三项自检（RM7.3，新）**：Worker 调用的来源分布（若 Analytics Engine 有）；外部仓库清单及链接；RM1.1a 与 RM1.1b 的"N 个缺陷、lint 报出 k 个" | 01-09 与 01-31 读数时一并写出。门槛与后果不改。来源集中在一两个时，写明"读数不能当独立使用的证据" |
| `compile` 调用连续四周多于 `validate` + `lint`（RM-D1 自带的证伪条件；11-09 那周是 430 对 673，未触发；但 RM-D1 当初引的 "validate 114 > compile 88" 已倒过来） | 触发时把 RM-D1 的证明句交所有者重议 |
| `describe --facts walls` 发布八周内没有外部读者（issue、仓库、对话） | 留着不删；IFC 下游包不再以它为由提前 |
| Daniel 的下一批 issue 到了，或所有者说一句（不向他提问，也不等他的答复：growth `AGENTS.md` 的 Daniel 规则） | RM4.4 提到当期线上 |
| 第三个外部仓库出现 | 记进读数（RM-D2 信号 1）；不改排期 |
| 批次 C′ 到 12-09 还没合完前三张 | RM3.1 前半移到波次 2′ 首位，不等 12-16 |
| RM8.1 合并后，Show HN 或外联里仍有人指出 3D 的线或缝 | 把剩下的同类位置（楼梯梯段与平台、地面在门洞下的交界）提到当期 |
| 视觉卡让某张图的 `describe()` 或 `lint()` 动了 | 该卡不合并（铁律） |
| 公开面的海报更新后四周，3D 相关页面的访问与 playground 3D 页的打开没有变化（Cloudflare Web Analytics） | 视觉轨停在已排的卡，不再追加新家族批次；记为"视觉不是瓶颈，受众才是" |
| 有人贴出 ArchLang 的图并指出它画错了 | 先修那个错（第 1 轨），不用视觉卡盖过去 |

---

## 6. 需要所有者裁定的事

全部所有者裁定与受托裁定（RM-D1 起，§6.1–§6.49，编号不变）在 [`rulings.md`](rulings.md)。

## 7. 与已有计划的关系

RM-D15（所有者 2026-11-11 批准）之后，下面各条成立。其他计划文件里的记录由 RM0.1 落地（`docs/plans/README.md` 状态列、各计划 handoff 顶部的指针）。

- **product-roadmap（本计划）**：排期表和 handoff 都只在这里。
- **checker-reach**：CR10、CR11a 在批次 C′ 线上，CR11b 线下；CR9、CR12 在波次 2′ 线下；CRF1 在波次 2′ 线下首位（RM7.2 之前），CRF2 留在 RM1.5a；它 handoff 里"冻结前先做 CRF1"一句作废；批次 D 的候选并入阶段 F。CR-D2 不动。
- **math-foundations**：MF1 在波次 2′ 线下；MF5、MF8、MF10 同；MF6、MF11 是文档，执行者空档时做；MF12、MF14、MF15、MF16 等各自的裁定，在阶段 F。MF-D1、MF-D2 原样有效，RM6.1 的排期不变；MF-D11 由 RM-D17 受托裁定（§6.2）。
- **drawing-set**：搁置。门不变（D3）。DS11 是否并入 RM6.1，由 `slab-and-section.md` 定。
- **plan-soundness**：作为计划搁置；卡留作规则池，按首次接触复测的证据取用；PS7.9 在本计划排期；§7 第 7 行与 PS6.1 仍 parked。
- **preview-and-remodel**：搁置，门不变（wave 4、6 等 N10，不早于 11-27 读）。J16–J18 的残留已拆进 RM1.5a、RM4.2 和 RM3.1 的范围表。
- **public-surfaces、playground-minimal、playground-mobile-perf、visual-assets、ci-throughput**：按 RM-D15 关闭。**engineering-health、archlang-3d**：已关闭或已归档（`docs/plans/README.md`），不在 RM-D15 的名单里；3D 能力的节奏交给 `packages/archlang-3d` 的维护。残留：VA.1–VA.5、PG.1–PG.3 在 `docs/backlog.md`（CI throughput 的待裁行已由 RM-D37 裁定并移除，§6.9）（VA.1、VA.2、VA.4、VA.5 自 2026-11-11 由第 8 轨的卡承接，见下）；MP7 仍记在 `archlang-lab/plans/playground-mobile-perf/README.md` §5（deferred）；engineering-health 的在 `../engineering-health/closing-audit.md` §1。
- **ai-first-language（2026-11-18）**：调研记录，不是第二个队列。卡在 `cards.md` 第 10 轨，裁定 RM-D60…D64（§6.27）。它带走 backlog 的 EV.5（并入 AF9）、M.8（并入 AF6）和 M.15 的第一条（并入 AF1）；打包卡做完时，原卡在同一 PR 裁掉。
- **geo-seo**：运营节奏，不是开发队列；下次面板 2026-12-01 与 Show HN 同日，建议挪到 12-02。
- **第 8 轨（2026-11-11）与其他卡、backlog 的关系：**
  - RM5.2 的 `--theme`（VA.4）移到 RM8.4；RM5.2 其余不变。
  - backlog 的去向：VA.1 → RM8.6；VA.2 → RM8.3；VA.4 → RM8.4；VA.5 → RM8.8；D.8 → RM8.5；3D.4、5.6、CRF9、MF14、MF15 在阶段 F 候选。VA.3（无 `uses` 的房间是否读标签）仍是所有者的 `decision`，RM8.7 读的是作者写的 `floor`，不是标签，不替它裁。
  - RM8.7 的"3D 读 `floor`"与 RM3.1 的范围表（`floor` 今天是 `dropped`）一起定。
  - DS13（剖面，在 `archlang-3d`）：RM8.1 的"共面不出线"与它的 Band Envelope 规则是同一条，RM8.1 的算法和测试用例是 DS13 `lines.ts` 的参照；RM8.1 不碰 `mesh/build.ts`，DS13 在 `prism` 外加旁路的前提保持。
  - 1.59.0 需要 `archlang-3d` 的版本 bump（RM8.1、RM8.2）。
  - visual-assets（已按 RM-D15 关闭）的裁定 V-D1…V-D7 原样有效，第 8 轨的卡逐条引用。

### 7.1 移入本队列的残留卡

| 卡 | 内容 | 去向 |
|---|---|---|
| CRF3 | `W_FURNITURE_ON_VOID` 消息里的坐标随帧变化 | 波次 2′ 线下，并入 RM1.5a |
| CRF4 | 3D 多段洞口编号与 2D 对齐 | 阶段 F，随 `archlang-3d` 的下一次发布 |
| CRF5 | 楼梯井同时报两条警告 | 波次 2′ 线下，并入 RM1.2a 的同一 PR 若碰到，否则阶段 F |
| CRF6 | `r.left + 500` 类偏移写法的语义 | 阶段 F，先写成一条说明 |
| CRF7 | `schedule openings` 缺直接测试 | 执行者空档时做 |
| CRF8 | MCP 可选工具 `short_link` | 阶段 F，搭下一次 MCP bump |
| CRF9 | 预览图的 CJK 字体 | parked（Worker 体积，ADR 0034 的已知缺口） |
| CRF12 | `impact --lock --json` 的 `ok` 与 `lock.ok` 不一致 | 并入 RM2.3 |
| CRF13 | `src/ir.ts` 一条过时注释 | RM0.1 里重新核对，过时则关 |
| RM4.4（新） | Daniel 明说未做的项：#364 组件内的房间不被 `finish` 装家具；#367 引线；#369 窗扇开启弧与 `takeoff` 按类型计；#362 的 `shape quarter-turn`；#405 余下的（`fence`、`outdoor` 高度，洞口宽高，玻璃栏杆，天窗，浴缸加淋浴） | 波次 2′ 线下；他答复或下一批 issue 到来时提到线上（§5） |
| v1 波次 3 的既定项 | NZ/AU advisory、`lint --brief`、FLOORA 导入、Cron 巡检、Workers AI 读图探针设计、#344、DS3–DS9、3D M2+ | 阶段 F 候选，原样保留 |

退出条件：波次 2′ 结束（2027-01-09）时，v1 `archlang-lab/plans/product-roadmap/evidence.md` §A 的每条用户诉求、§1.1b 的每个事实、§1.1d 的每个视觉事实、#680–#684 每个 issue，都能指向一张 `done` 卡、一条等待中的触发，或一条写明理由的"不做"。
