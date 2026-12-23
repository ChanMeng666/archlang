# 独立开放的平面设计与交接评测

[所有者决定 RM-D383](../rulings.md#rm-d383) · [取卡与投入](../v3.md#open-benchmark) · [首卡 RM9.401](../cards.md#rm9-401)

## 首先验证哪一个问题

不同工具面对相同的修改委托，能否把正确且只改了指定部分的结果交给下一位使用者？先验收可独立读取的结果。界面好不好用、回答是否流畅、出图是否漂亮，不能替代对交付物的检查。首轮只核对平面图的一小部分事实。若不同工具无法表达同一个任务，先修订任务或分轨。

独立公开仓库为 [Plan Handoff Bench](https://github.com/ChanMeng666/plan-handoff-bench)。标准草案、题目、判定器和复跑说明由独立项目维护。这里仅存立项、研究依据和开发接口。发起人与 ArchLang 的关系须明示。ArchLang 的适配器和其他工具遵守同一规则，判定器不加载 ArchLang。独立维护不代表已获行业认可或已有第三方背书。

## 首轮调研

| 公开材料 | 已覆盖的问题 | 这次设计如何处理 |
|---|---|---|
| [FloorplanQA](https://proceedings.mlr.press/v306/rodionov26a.html) | 在结构化场景中做空间推理 | 把答对问题与交回正确模型分开报告 |
| [DStruct2Design](https://arxiv.org/abs/2407.15723) | 按数值约束生成布局 | 可行的多种布局都应通过，避免只认一幅参考图 |
| [BIM-Edit](https://arxiv.org/abs/2606.20146) | 对既有 IFC 模型做自然语言修改 | 优先核实能否复用受保护对象和关系的检查方法，先不限定交换格式 |
| [FloorPlanBench](https://floorplanbench.vercel.app/benchmark) | 多目标布局优化 | 回避重名，按同题保留多次尝试的分布 |
| [AECBench](https://www.snaptrude.com/blog/aecbench-measuring-ai-on-real-architectural-work) | 厂商对真实建筑工作阶段的划分 | 分开看阶段交接，避免让某一宿主决定可参赛范围 |

以上是立项时的初查。许可、依赖与可复用部分见[覆盖核对](#覆盖核对rm9401)。

**两条候选读写路径。** 先核 [IfcOpenShell 的项目单位](https://docs.ifcopenshell.org/autoapi/ifcopenshell/util/unit/index.html)和 [ezdxf 的块与模型单位](https://ezdxf.readthedocs.io/en/stable/concepts/units.html)。后者不隐式换算块单位。[DXF 块引用](https://ezdxf.readthedocs.io/en/stable/blocks/insert.html)可以带属性，但不能假设每份文件都包含楼层、阶段与对象标识。先冻结映射与比例，再读回。缺少信息记为缺证，禁止从预期答案补齐。自造样例的读回结果见[覆盖核对](#覆盖核对rm9401)，尚未用真实设计软件跑题。

## 覆盖核对（RM9.401）

全部条目查看于 2026-12-23。**待核**＝没有亲眼看到，不作推断。〔文〕论文原文，〔库〕仓库页或许可文件，〔摘〕只见搜索摘要。未下载任何题库或产品文件，未跑任何模型。Hugging Face 与各项目网站在本次环境打不开，凡指向那里的下载都只核到“作者给了地址”。

| 类别 | 已有 | 对本项目的问题还缺什么 |
|---|---|---|
| 空间问答 | FloorplanQA、IFC-Bench | 交回的是答案，没有可复核的图 |
| 约束生成 | DStruct2Design、FloorPlanBench | 从零生成，没有“必须保持不变”的对象 |
| 存量模型修改 | IfcGym、BIM-Edit、BIBIMBAP、HouseMind | 前三个已不同程度地检查改动以外的部分，但只收 IFC；HouseMind 比的是像素布局 |
| 专业工作流 | AEC-Bench、AECbench（Snaptrude）、CivilCADBench、AECBench（同济） | 多为找错、出图、设计或知识题；CivilCADBench 有 DXF 改版题，比的是一份参考图 |
| 交付后独立复核 | GeoBIM 2019、buildingSMART Validate 与 IDS、IfcDiff | 查再导出、格式合规、信息要求或两版差异；公开说明里没有“委托做对且别处未动”的判定 |

### 逐项

| 项目（类别） | 能否下载 | 任务输入 → 产物 | 谁来判 | 运行依赖 | 许可 | 利益冲突 | 复现成本 | 能复用什么 | 为何不可比 | 出处 |
|---|---|---|---|---|---|---|---|---|---|---|
| FloorplanQA（问答） | 代码可；布局在 HF，待核 | JSON 布局加问题 → 答案；1.6 万题 | 程序算真值，一般容差 2%，部分题更宽 | Python 3.10；被测模型接口 | 代码 MIT，数据 CC BY-NC 4.0 | KAUST 等；获 Google 捐赠，布局多由 Gemini 生成，也测 Gemini | 论文自报全部实验约 1,160 美元 | 确定性真值与容差的写法 | 不交回模型 | [文](https://arxiv.org/abs/2507.07644) [库](https://github.com/OldDeLorean/FloorplanQA) |
| IFC-Bench v2（问答） | 作者给了 HF 地址，待核 | IFC 加问题 → 答案；1,027 题、37 个模型 | LLM | IfcOpenShell、LLM 接口 | 作者标 CC BY 4.0；IfcGym 论文记其中模型另有 MIT、GPL v3 与 KIT 条款，逐件待核 | 慕尼黑工大；声明无冲突，由 Georg Nemetschek Institute 等资助 | 待核 | 真实导出差异的案例描述 | 只读取，不修改 | [文](https://arxiv.org/abs/2605.01698) [库](https://github.com/sylvainHellin/cobbie) |
| DStruct2Design（生成） | 代码可；ProcTHOR 转换数据待核；RPLAN 须申请 | 数值约束 → JSON 布局 | 程序，查自洽与合约束 | Llama 3 8B、GPU | 代码 Apache-2.0；RPLAN 不许再分发 | Mila 等；声明待核 | 每组训练单张 RTX 8000 不到一天 | 按约束判，不认唯一答案 | 没有既有图与保留对象 | [文](https://arxiv.org/abs/2407.15723) [库](https://github.com/plstory/ds2d) |
| FloorPlanBench（生成） | 代码、题目、结果都在仓库 | 房间任务书 → 布局 | 程序，先过硬约束再看多目标 | Node、pnpm；LLM 可选 | 代码 MIT；数据许可待核（自述程序生成） | 作者身份与利益待核 | 待核 | 硬约束与目标分开，每题 10 个种子 | 同上 | [库](https://github.com/Gariyuuu/floorplanbench) |
| **IfcGym / IfcEditBench**（修改） | 代码可；题库在 HF，待核 | IFC 加指令 → IFC；1,990 题、13 个真实项目 | 程序四关：有效、意图、联动、保留；不比参考答案 | Python 3.12、IfcOpenShell；被测模型接口 | 代码 Apache-2.0；题目说明 CC BY 4.0；模型各随原许可；合成训练集 CC BY-NC 4.0 | 南昌大学等；同一作者用它训练并报告自己的模型 | 判定时间待核；训练用 8–32 张 H100，判题不需训练 | **题目写法：目标、可改集合、意图、联动对象** | 只收 IFC，按 GlobalId 认对象；论文写明“等价几何换一种结构写出也算改动”；读写判都靠 IfcOpenShell | [文](https://arxiv.org/abs/2611.22307) [库](https://github.com/wbw520/ifcgym) |
| BIM-Edit（修改） | 作者给了 HF 地址，待核 | IFC 加指令 → IFC；324 题 | 程序，与一份人工参考模型比几何、语义、拓扑 | Python 3.13、IfcOpenShell 0.8 | 论文称代码 MIT、数据 CC BY 4.0；许可文件待核 | 罗斯托克、克劳斯塔尔工大；声明待核 | 判题只用 CPU，全套不到 2 小时 | 身份变了时的对象匹配；多处改动计入得分 | 单一参考答案，作者承认会误罚合理的另一种改法；连续分数不等于“别处未动” | [文](https://arxiv.org/abs/2606.20146) |
| BIBIMBAP（修改） | 代码可；数据由脚本下载，待核 | IFC 加指令 → IFC 或答案；100 题 | 程序测试，含非目标构件不变 | IfcOpenShell、LangChain、模型接口 | 代码 MIT；数据待核 | 与 BIM-Edit 作者重叠 | 待核 | 按题写的完整性检查 | 作者写明不查修改后非几何属性是否保留 | [文](https://arxiv.org/abs/2611.09933) [库](https://github.com/nbharathik/bibimbap) |
| HouseMind 编辑子集（修改） | 待核 | RPLAN 布局加指令 → 布局 | 程序，与改后真值比 IoU、像素误差和图编辑距离 | GPU、作者模型 | 待核；源数据 RPLAN 不许再分发 | 作者同时报告自己的模型 | 推理用单张 RTX 3090 | 无 | 比的是像素布局，以增删房间为主，没有构件身份与毫米尺寸 | [文](https://arxiv.org/abs/2603.11640) |
| AEC-Bench（工作流） | 任务可；图纸由清单指向外部地址，未下载 | 施工图 PDF 加指令 → JSONL 发现；196 题 | 论文称程序比对；看到的一例用 `grep` 找图号 | Docker、Harbor、模型接口 | 论文称代码与数据 Apache-2.0；原图权利待核 | 主要作者来自 Nomic，仓库带其需申请的代理接口 | 待核 | 隔离环境与任务打包 | 找错，不交回改后的图 | [文](https://arxiv.org/abs/2603.29199) [库](https://github.com/nomic-ai/aec-bench) |
| AECbench（Snaptrude，工作流） | 仓库可；已上线门窗一部分 20 例 | 设计要求 → Snaptrude 里的模型 | 程序量事实，LLM 评设计 | 在 Snaptrude 里设计；费用待核 | CC BY-NC 4.0 | 厂商自办，宿主是自家产品，并比较自家代理〔摘〕 | 待核 | 事实与设计评价分开 | 绑定一个宿主，判的是设计 | [库](https://github.com/SnaptrudeDraft/AECbench) |
| CivilCADBench（工作流） | 代码与小样在仓库；全量约 5.7 GB 在 HF，待核 | 图纸 → 答案或 DXF；L3 由相邻图改参数出新图，19 题 | 程序，与设计者源文件比几何、图层、文字、尺寸 | Python 3.12、Docker、ezdxf | 代码 MIT，数据 CC BY-NC 4.0；图纸来源授权待核 | 高校作者；声明待核 | 每题限时 2 或 6 小时 | 图层也计分；“照抄原图”作对照；改动值单独计 | 土木图；与单一参考比相似度；论文自报照抄原图的页分高于其中两个模型，所以另报改动值的召回率 | [文](https://arxiv.org/abs/2611.28853) [库](https://github.com/AgentiCivil/CivilCADBench) |
| AECBench（同济等，工作流） | 仓库可 | 文字题 → 答案或文档；4,800 题 | 程序，加 LLM 评长文 | OpenCompass、模型接口 | CC BY-NC | 华东建筑设计院参与并由其集团资助 | 待核 | 无 | 考知识，与 Snaptrude 的同名项目无关联说明 | [文](https://arxiv.org/abs/2509.18776) [库](https://github.com/ArchiAI-LAB/AECBench) |
| GeoBIM 2019（复核） | 结果在 [Zenodo](https://doi.org/10.5281/zenodo.3964368)，待核 | 给定 IFC → 各软件再导出的 IFC 与问卷 | 志愿者填报；NIST 分析器数实体，加人工查看 | 各商业软件 | 待核 | 由 ISPRS、EuroSDR 资助；作者含一名软件商员工 | 高：须有各软件与操作者 | “导入再导出能否不变”的问法 | 没有修改委托；按类型计数，看不出哪个对象变了 | [文](https://arxiv.org/abs/2007.10951) |
| buildingSMART Validate 与 IDS（复核） | 可 | 一份 IFC（IDS 为要求文件） | 程序查语法、模式与规则；IDS 是标准，本身不判 | 服务要 Docker；规则可用 pytest 单独跑 | Validate 与规则库 MIT；IDS 标准 CC BY-ND 4.0 | 标准组织；会员厂商影响待核 | 待核 | 交付物的前置格式检查 | 没有改前改后两份输入 | [库](https://github.com/buildingSMART/validate) [规则](https://github.com/buildingSMART/ifc-gherkin-rules) [IDS](https://github.com/buildingSMART/IDS) |
| IfcDiff（复核） | 可，PyPI 0.9.0，本次已跑 | 改前、改后两份 IFC → 差异表 | 只列差异，不判对错 | IfcOpenShell | 包内未标，待核（IfcOpenShell 为 LGPL-3.0-or-later） | 与 IfcOpenShell 同一项目 | 自造小样例为秒级 | IFC 侧的旁证 | 不知道委托；只认 GlobalId，见下 | [库](https://github.com/IfcOpenShell/IfcOpenShell/tree/v0.8.0/src/ifcdiff) |

### 共同任务能否表达：改一扇窗宽，别处不变

自造两层平面，每层一面 6 m 的 `W1` 和两扇 900 mm 的窗 `A1`、`A2`，两层重名。委托：只把 L1 的 `A1` 改为 1200，起始边不动。写、读用互不依赖的实现；判定只看读回的事实。所有文件由脚本写出，**没有经过任何设计软件**，所以这里证明的是约定能否承载，不是产品表现。脚本与原始输出在 [PR #2193](https://github.com/ChanMeng666/archlang/pull/2193)。

| | IFC4 | DXF R2018 |
|---|---|---|
| 写 → 独立读回 | IfcOpenShell 0.9.0 → web-ifc 0.0.81 | ezdxf 1.4.5 → dxf 5.3.1，另用 dxf-parser 1.1.2 对照 |
| 正确结果，毫米与米各一份 | 都通过 | 都通过 |
| 改错楼层、另一扇窗多 1 mm、另一层墙多 1 mm、按中心加宽 | 都查出 | 都查出 |
| 声明宽度与几何只改一个 | 查出两者矛盾 | 查出两者矛盾 |
| 改了共用定义 | 本次未测（样例不用窗类型） | 查出：改一次块，四扇窗都变宽 |
| 内容相同但重写（新 GlobalId、改用 Brep） | 按“楼层＋名称”通过；IfcDiff 报 9 删 9 增 | 未测 |
| 只换单位 | 通过；IfcDiff 报 6 处改动 | 通过 |

**表达不了、必须先约定的步骤：**

| 步骤 | IFC | DXF |
|---|---|---|
| 认出是哪扇窗 | 有楼层归属与 GlobalId；重写后 GlobalId 可全换，名称又可为空，两者都没有就只能记缺证 | 格式没有楼层、墙、窗的概念；靠图层名和块属性约定，没有属性就无法判 |
| 墙“没变” | 墙与洞口是两个对象，墙可以不动 | 墙线在窗边断开，改窗必然改两条墙线；“别处不变”按图元比会误报，要先列出允许联动的部分 |
| 起始边 | 洞口位置相对墙的放置点，要约定从哪端量 | 只有坐标，起点与方向都要约定 |
| 单位 | 有项目单位 | `$INSUNITS` 为 0 时只能记缺证；块可另有单位且[不自动换算](https://github.com/mozman/ezdxf/blob/master/docs/source/concepts/units.rst)，两个 JS 读回工具都没给出块单位 |
| 共同字段以外 | 防火等级等属性可读回 | 本次约定里没有位置，只能声明“不在检查范围” |
| 读回工具本身 | 本次未见丢失 | dxf-parser 读到 4 个块、0 个属性，且不报错；同一文件 dxf 读到 16 个 |

结论：楼层、编号、所在墙、起始边、宽度、单位这六项，两条路径都能承载，前提是先冻结上表的约定。窗高、窗台高、墙体阶段与真实软件的导出没有测。

### 结论与 RM9.402 要改的点

**继续自建，但只做跨格式的交接约定与读回判定；IFC 内的题目写法沿用 IfcGym 的四项划分并注明来源，不另建 IFC 题库或 IFC 专用判定器。** 理由：查到的项目里 IfcGym 最接近，但它以 GlobalId 和 IFC 内部结构认定“没变”，换工具重写或改用 DXF 都接不住；贡献过去等于改它的前提。以后若它接受按语义认对象，再重估贡献。

以下是给 [Plan Handoff Bench](https://github.com/ChanMeng666/plan-handoff-bench) 草案的清单（对照提交 `44db157`，其 16 项测试与三组样例本次复跑结果与说明一致），本卡没有改那个仓库：

1. 每题写明四项：目标、可改集合、意图、允许联动的对象（如 DXF 里被窗断开的墙线）。现稿只有目标，其余一律不许变。
2. 对象身份定为“楼层＋类别＋编号”，不用 GlobalId 或 DXF 句柄。现稿只有“楼层＋编号”，加入窗以后，门窗重号会混。
3. 增加“缺证”状态，与参评者自己申报的 `unsupported` 分开：读回时没有楼层、编号或单位就记缺证，不许补。
4. 宽度分“几何”和“声明”两项读回；不一致单列为一类问题。
5. 写明偏移从墙的哪端、沿哪个方向、量到窗的哪条边。
6. 写明单位的来源；DXF 无单位、块单位与图纸不同各配一个反例。
7. 增加“改了共用块或窗类型，几扇一起变”和“内容相同但重写”两个样例：前者应失败，后者应通过。
8. 规定读回工具先过已知样例才能用，并记录名称与版本；与写出工具不得同源。
9. 报告列出检查了哪些字段、哪些没查；“别处不变”只对列出的字段成立。
10. 现稿不接受换算后有小数毫米的值。真实文件是否需要读回容差，等有真实导出再定，先写成待定项。
11. 增加改窗宽一题，更新 `RESEARCH.md`：补 IfcGym 等本表新增项目，并把“先看 BIM-Edit 能否复用”改为“先看 IfcGym 的四项划分”。

## 第一批反例和报告口径

1. 改宽指定楼层的一扇门。另一层有同名门，检查是否改错对象或误动其他属性。
2. 在留出水槽前方操作区的条件下放入洗碗机。恰好接边与侵入 1 mm 的结果必须不同，多种不侵入的布局均可。
3. 按楼层清点保留与新增的墙。总数正确、楼层分错也必须被发现。

**原型复跑。** 以[独立项目首版合并提交](https://github.com/ChanMeng666/plan-handoff-bench/tree/657d10d7b6d1aef6570374355b55898d29eae89d)为准，核对 [CI 记录](https://github.com/ChanMeng666/plan-handoff-bench/actions/runs/50936504611)后，在该版本根目录用 `python -B -m unittest`。协议 `phb-pilot-0.1` 下，`examples/valid.json` 与 `examples/alternative.json` 分别用毫米和米，三题均应通过。`examples/counterexamples.json` 三题均应失败，逐一指出错层、侵入和各层数量差异。三组都是手写控制样本，不计入产品成绩。下一步由另一环境独立复核。

前三题用新造数据验证判定逻辑。正式接入还需保存原始产物摘要与独立读回证据，量出中间转换的损失。将对象、约束、未改部分、可再编辑、交换保真、缺证处理、成功交付、人工返工、耗时、资源消耗分项记录。缺测留空，分母固定。人工、确定性程序、代理各自成组。时间、内存和成本只能来自同条件观测。未经校准不作总分和排名。

## 与既有工作分界

[RM9.218](../cards.md#rm9-218) 提供读回经验，[AF60](../cards.md#af60) 提供失败与返工口径。独立任务不用原案例、私有样本、原有模型运行记录、ResPlan 或既有评测语料。不改变 [Eval 与 dataset 规则](../../../agents/iron-laws.md)。本阶段不发网络评测请求、不用模型额度、不授权付费。代码与数据许可、评测结果发布和对外比较仍需分别核对。
