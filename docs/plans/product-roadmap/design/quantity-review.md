# 收到新图后，哪些数量要再核一次

[卡片](../cards.md#af137) · [合并顺序](../v3.md#quantity-review) · [文件回读与改稿](interop.md#owners) · [四页交付](four-sheets.md#scope)

估算师已经核过初稿。下一批文件可能只换了一处详图，也可能把同一段墙重新编号。接收者需要从清单上一行回答三个问题：量的是哪一面，哪张图支持这个值，上一稿的判断还能用在哪里。先做一个可带走的离线例子。接入方继续拥有图纸解析、产品目录、构造规则和最终确认权。

<a id="evidence"></a>

## 哪些需求有独立依据

2026-12-31 核读。按 [v3](../v3.md) 的口径，三类独立来源支持的工作问题才标强。厂商的两例算一次，讨论区的单个请求不能推算发生率。以下是公开证据与产品假设，未在客户生产环境试用。

| 观察 | 依据与限制 | 对应取舍 |
|---|---|---|
| 算量需要指明口径，还要知道有没有漏、重或补记。强 | [RICS §4](https://www.rics.org/content/dam/ricsglobal/documents/standards/bim_for_cost_managers_1st_edition_rics.pdf#page=13) 区分直接读取、调整与手量。[澳新造价师指南](https://www.nziqs.co.nz/Common/Uploaded%20files/Membership%20Forms%20and%20Documents/ANZIQS_BIM_Best_Practice_Guidelines_Nov2018.pdf) 的 Object placeholders 举出建筑与机电、结构重复的例子。[干墙对账者](https://forums.autodesk.com/t5/revit-architecture-forum/wall-quantity-discrepancies-at-junctions-how-does-revit/m-p/14321499) 逐墙查发票才发现所需端点不同。[复合构件研究](https://www.sciencedirect.com/science/article/pii/S0926580518311944) 以四例检验建模遗漏与多算。指南只作流程参考 | AF138、AF140、AF141。保留明细、量法和覆盖范围 |
| 规格与图纸修订会让原数量失效。强 | [材料商自己的流程](https://millersbuildingsupply.com/blogs/news/what-is-a-material-takeoff-and-why-smart-contractors-dont-skip-it) 用修订调整选材与数量。[Bluebeam 用户](https://community.bluebeam.com/discussion/631/using-layers/p1) 叠图查改动，按工种整理。[Aximos 两个自报案例](https://www.aximos.ai/case-studies) 中边梁仍是 130 ft，复核后从 11 件改为 22 件，另有几何遗漏。后者比较的是初稿与复核稿，不能充当客户修订频率 | AF137、AF139、AF143。变化、原因和审核范围分开 |
| 跨版身份会漂移，重排分期也有成本。具体方案待证 | [IfcOpenShell #8412](https://github.com/IfcOpenShell/IfcOpenShell/issues/8412) 报告换号造成假增删。[机电估算者](https://forums.autodesk.com/t5/fabrication-cadmep-forum/estmep-dividing-material-takeoff-into-sections/td-p/7891850) 收到补遗才需要事后分期。[本库 #681](https://github.com/ChanMeng666/archlang/issues/681) 说明下游曾各自重建墙线，不能当成本批已有接入 | AF138 只建议候选。AF142 独立可停，AF144 让接收者能重放 |
| 训练和复核有成本，自动化的净值未知 | [美国木材零售行业文章](https://nrla.org/material-takeoffs-necessary-evil-or-powerful-sales-tool/) 列人员、培训及每单成本。[AGC 与 Sage 2026 调查第 14、16 页](https://www.agc.org/sites/default/files/users/user21902/2026%20Construction%20Hiring%20and%20Business%20Outlook%20Report_Final2.pdf#page=14) 有 951 名受访者，各题人数不同，报告列 23% 用 AI 做估算。调查不限住宅，未问是否愿为本工具付费 | AF145 比较同任务总成本。不得把行业使用率当作本功能需求比例 |

[Autodesk Takeoff](https://help.autodesk.com/cloudhelp/ENU/Takeoff-Files/files/work-with-sheets-models/Compare_Sheets.html) 已能对齐图纸并看数量差异。[Higharc](https://www.higharc.com/products/automated-takeoff-software-distributors-suppliers) 已描述可复用的三维模型与供应商规则。[Aximos](https://www.aximos.ai/takeoff-qa-qc) 已描述从清单追到描线与假设。这些是公开能力说明。只需叠图、按工种筛选或换价时，优先现有工具。值得做的实验是换一位接收者、换一批资料后仍能查清每行依据是否过期。没有证据要求统一采用三维模型、放弃原生数据或用一种计量规则跨市场报价。

### 从收件人反查还要交什么

- [日本国土交通省 §6.4](https://www.mlit.go.jp/common/001247622.pdf#page=13) 用墙柱交接解释重复与缺失。[本库 #2332](https://github.com/ChanMeng666/archlang/issues/2332) 也曾有人追问墙端比原始尺寸多出的半个墙厚。AF140 必须标明端点依据。旧问题是几何背景，不代表报告者要求估算产品。
- [深圳福田公开审计报告第 10 页](https://audit.sz.gov.cn/attachment/1/1549/1549795/12010659.pdf#page=10) 记录取消部分地块后仍保留对应费用，以及多计工程量等问题。AF142 和 AF143 加撤销范围反例。检查退掉的行能否追到旧稿，不据此计算某类错误的损失率。
- [香港建筑署 D2](https://www.archsd.gov.hk/media/reports/practices-and-guidelines/Innovative_and_Smart_Technologies/Guidebook_for_Innovative_and_Smart_Technologies_for_Design_Construction_Operation_and_Maintenance_of_Government_Buildings.pdf#page=49) 提到命名、属性一致性和表格复查。[德国 GAEB DA XML §7.3](https://www.gaeb.de/wp-content/uploads/2023/09/Fachdokumentation_GAEB-DA-XML_3.3_2023-01.pdf#page=67) 区分只收总量与能从明细重算的接收端。AF144 要让接收者区分两种证据强度。只给总数时能看总数，逐行核对仍待补。只验普通文件，不宣称兼容 GAEB。
- [RICS 全生命周期碳评估表 6](https://www.rics.org/content/dam/ricsglobal/documents/standards/Whole_life_carbon_assessment_PS_Sept23.pdf#page=53) 区分早期估计、设计施工期计量与竣工实量。AF141 试同一数值对应不同阶段的证据。数量来源可供另一类接收者复用，暂不立碳核算产品。

<a id="cases"></a>

## 一次只改一个输入

1. **定位依据。** 20 × 15 ft 单室，四条显式墙，西门、北窗、随外墙挑出的屋顶。北墙从西向东写。分别以 `on northwall at center` 和 `on northwall at 3048` 放置同一扇 1200 mm 宽窗。首稿同图。只向东加 5 ft，屋顶东缘应东移 1524 mm。窗心从 3048 到 3810 mm 或仍在 3048 mm。图上只有一个点时，两种解释都成立。禁止用几何重合充当约束证据。12 × 1in 为 300 mm，整段 1ft 为 305 mm（按字面量换算）。
2. **墙高和规格。** 只把北墙显式高度改到 3000 mm，读两稿墙高。另起一稿只改 `notes` 中的层数。当前 [impact 比较范围](../../../../src/impact-coverage.ts) 没读墙高，图注也不决定采购。空的 `changed` 不足以沿用审核。取宿主另给的同一批 11 个单件位置，层数 1 → 2 时件数 11 → 22，缺层数待核，不能用总长反推。此处仅是合成核算，未指定任何工程做法。
3. **跨表复用。** 同一洞口在两图各出现一次，须有明确对应才可合一。把同一引用给两扇窗，换详图就检查两处。只给其中一处例外时记录适用范围。另一层恰好同名的窗不可套用。只有部分图纸时，独立应查清单仍列未收到的项目。
4. **补量与分期。** 对另一段墙，前稿手量、后稿建模，两种记录共存，当前数量只有一份。不同部位恰巧等量不能合并。分期和工种是两种汇总视角，按原行分别回算。改分期不使原始测量失效。

<a id="face"></a>

### 一面直墙的独立手算

另用公制试件，端点按委托明确给出，墙高和洞高均已确认。单侧毛面 6000 × 2700 = 16,200,000 mm²。扣一个 1200 × 1500 的洞后是 14,400,000 mm²。高改到 3000 后为 16,200,000 mm²。另一个委托要求两端各延长 75 mm，原高时净面为 14,805,000 mm²。区别保留到展示前。不得把 [两侧与端帽的总面](../../../../src/analyze/quantities.ts) 除二代替指定单面，也不能拿屋顶投影当坡面。无端点依据时允许只交中心线和缺口。

## 先用已有接口

- 以 [原生对照](../../../../tools/solver-host/README.md)、[墙侧核对](../../../../tools/host-side/README.md)、[拆改对账](../../../../tools/remodel/README.md) 和 [依赖复核](../../../../tools/editor-host/README.md) 为起点。AF59、AF103、RM9.217、AF58 已有的判断不再实现。AF130 和 AF131 负责已选稿上的数量与修订表。本组检查新来的独立资料是否影响原行，不改四页的格式。
- 项目、修订、页与区域、楼层、实例、对象、侧别和计量约定由接收方独立核对。只读实际取得的字段，保留原值、单位、换算与来源。说明、默认值、人工确认与推断分开。旧结论只在输入与你要核的字段等价时供参考。存在矛盾保留两边，定位到具体对象。输出须能追到原行，且从变动来源反查所有引用。
- 每份输入在展开前限制字节数、行、引用和匹配候选数。遇环或超限停止并写明缺口，禁止全表两两穷举。同一事件再次到达保持结果，增量路径失败时落回全量核对，全量仍缺证则保留待核。无外部 I/O 进入编译器。
- 不读真实客户文件，不添加核心语法或依赖，不接价格、采购、结构设计与审批。保留 [RM-D389](../rulings.md#rm-d389) 各项触发。估价与包装另归 [AF77](../cards.md#af77)、[AF93](../cards.md#af93)。不把合成示例写成外部采用记录。

<a id="decision"></a>

## 何时值得继续

用同一输入、同一书面核量口径、独立手算和相同缺证条件，对照原生 JSON 加短脚本或表格、ArchLang 全量复核、同一模型按依赖复核。第一项目调试，第二项目在规则固定后重放。公开样例只作回归。另按项目隔离未来获准的真实样本，不能把同一项目两版分到两组。逐项记录：

- 以应查行作漏项分母，以沿用行作错误沿用分母，以应重核行作漏复核分母。误报回查也计工。漏掉的整层不能从分母消失。没有分母就写无样本。
- 同量纲同口径内累加每行绝对误差，按事件另报重画一次牵连多少行。不能混合米、平方米和件，不能用正负相抵后的净差证明正确。
- 分开一次接入、每次转换、人工复核、追问、误报、返工与维护。每个正确交付的平均成本包含失败尝试，缺用时或成本则不算节省。每月可回收工时取每单实测净省分钟乘适用单量除以 60，再扣维护工时。没有真实工时、适用单量和成本记录不报回报。
- 任一反例误沿用或与独立全查不一致，停止跳查。原生路径同样可靠且代价更低则保留原生。只有不同接收者复现同一公开事实缺口且现有组合解不了，才另提最小接口。后续商业验证看另一团队独立完成第二个项目、愿重复使用或付费，三项分别记录。
