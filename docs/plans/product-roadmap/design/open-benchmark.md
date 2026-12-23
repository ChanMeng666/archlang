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

以上是公开说明的对照。尚需核实复用权和可复现性。若能在既有开放项目中稳定复核交接结果，先评估贡献与互通，不重复建设。

**两条候选读写路径。** 先核 [IfcOpenShell 的项目单位](https://docs.ifcopenshell.org/autoapi/ifcopenshell/util/unit/index.html)和 [ezdxf 的块与模型单位](https://ezdxf.readthedocs.io/en/stable/concepts/units.html)。后者不隐式换算块单位。[DXF 块引用](https://ezdxf.readthedocs.io/en/stable/blocks/insert.html)可以带属性，但不能假设每份文件都包含楼层、阶段与对象标识。先冻结映射与比例，再读回。缺少信息记为缺证，禁止从预期答案补齐。这里核的是读写约定，尚未用真实工具跑题。

## 覆盖核对（RM9.401）

进行中，核对结果写入本节。

## 第一批反例和报告口径

1. 改宽指定楼层的一扇门。另一层有同名门，检查是否改错对象或误动其他属性。
2. 在留出水槽前方操作区的条件下放入洗碗机。恰好接边与侵入 1 mm 的结果必须不同，多种不侵入的布局均可。
3. 按楼层清点保留与新增的墙。总数正确、楼层分错也必须被发现。

**原型复跑。** 以[独立项目首版合并提交](https://github.com/ChanMeng666/plan-handoff-bench/tree/657d10d7b6d1aef6570374355b55898d29eae89d)为准，核对 [CI 记录](https://github.com/ChanMeng666/plan-handoff-bench/actions/runs/50936504611)后，在该版本根目录用 `python -B -m unittest`。协议 `phb-pilot-0.1` 下，`examples/valid.json` 与 `examples/alternative.json` 分别用毫米和米，三题均应通过。`examples/counterexamples.json` 三题均应失败，逐一指出错层、侵入和各层数量差异。三组都是手写控制样本，不计入产品成绩。下一步由另一环境独立复核。

前三题用新造数据验证判定逻辑。正式接入还需保存原始产物摘要与独立读回证据，量出中间转换的损失。将对象、约束、未改部分、可再编辑、交换保真、缺证处理、成功交付、人工返工、耗时、资源消耗分项记录。缺测留空，分母固定。人工、确定性程序、代理各自成组。时间、内存和成本只能来自同条件观测。未经校准不作总分和排名。

## 与既有工作分界

[RM9.218](../cards.md#rm9-218) 提供读回经验，[AF60](../cards.md#af60) 提供失败与返工口径。独立任务不用原案例、私有样本、原有模型运行记录、ResPlan 或既有评测语料。不改变 [Eval 与 dataset 规则](../../../agents/iron-laws.md)。本阶段不发网络评测请求、不用模型额度、不授权付费。代码与数据许可、评测结果发布和对外比较仍需分别核对。
