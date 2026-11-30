# 2026-11 竞品试用第 3 轮：对 ArchLang 的发现、核对与开发方向

**来源：** 竞品试用第 3 轮（2026-11-30）。私有的竞品研究记录里有每款产品的试用步骤、截图与导出文件；这里只写与 ArchLang 有关的发现，竞品一律按类别描述，不点名，也不评价。所有试用都用同一份中性的 12 × 8 m 标准 brief（西侧卧室 4.5 × 8 m、东侧起居 7.5 × 8 m，隔墙在 x = 4.5 m，隔墙上一扇 0.9 m 门，东墙一扇窗），做同样的三个探针：P1 两个房间加起来超出外包（6 m + 7 m 放进 12 m），P2 不可能的门洞（20 m 宽的门开在 8 m 长的隔墙上），P3 把隔墙移到建筑外（x = −4 m）。

**边界（先读）：**

- **竞品的结果是别人的产品在一次会话里的表现**，不是基准，不可引用为对方的能力上限。
- **ArchLang 的每一条都对今天的代码核过：** npm `@chanmeng666/archlang` 1.69.0 与 `main@30c6019c`（版本号相同），复现命令与原样输出在第 2 节。没有复现的写"未复现"。
- **第 4 节是卡，不是裁定。** 新卡 RM9.41–RM9.49 写进 `cards.md` 第 11 轨末尾，状态都是 `todo`，没有排期；排期按 `handoff.md` §2 与 `v3.md` §3，所有者决定。卡里的"建议优先级"是协调者的建议。

## 1. 这一轮看到了什么（与 ArchLang 有关的部分）

| # | 观察（竞品按类别） | 对 ArchLang 的含义 |
| --- | --- | --- |
| 1 | 一款开源的施工量测（takeoff）工具，以 MCP 服务器给代理用。它读 PDF 文字层里印的比例。ArchLang 没写 `paper` 的 PDF 印着 "SCALE 1:50"，它照用，卧室量成约 11,200 m²（真实 36 m² 的约 311 倍）。同一平面写了 `paper A3` 后，第一次就量准（36.00 / 60.00 m²）。它的网页版也把图上印的比例作为一键确认的默认值；一款闭源托管编辑器的 AI 导入同样直接读了图上的 "1:100"，没有问 | **下游把图上印的比例当真。** 一张印着比例、却不是按这个比例画的图，会在别人的工具里静默出错（RM9.41） |
| 2 | 闭源托管编辑器：P3 先执行、后警告（隔墙落在建筑以西约 10 m，两个房间都变成整栋楼，门开向空处）；另一款开源 BIM 编辑器的托管版对同一个 P3 静默接受（复查了两次）；一款手动编辑器把 2000 cm 的门静默夹到 130 cm；只有"门比宿主墙还长"（P2）被那款闭源编辑器拒绝，并给了替代尺寸 | **整个品类都没有"改之前先查"。** ArchLang 的 CLI 已有 `impact --against` 与 `--lock`，编辑技能也用它们；缺的是：越出建筑的墙与超长门洞没有点名的诊断、MCP 没有 `impact`、`compile` 没有严格门（RM9.42、RM9.43） |
| 3 | 闭源编辑器对 P1 的提问是好的（"6 m + 7 m 放不进 12 m，改哪个？"），但用户点"全部跳过"后，它照样用了推荐项，把建筑加长到 13 m | **用户不回答，就什么都不改。** brief-to-plan 技能已有"两个要求不能同时满足时停下来"；编辑技能没有（RM9.44） |
| 4 | 同一份 12 × 8 m brief，五个"都对"的面积：轴线 36 / 60 m²；ArchLang `takeoff` 的净面积 33.93 / 57.33 m²；闭源编辑器的墙面之间净面积 34.0 / 57.5 m²；量测工具沿内墙面描出 32.0 / 54.4 m²；一款手动编辑器 36 / 60 m²（标为室内）。只有闭源编辑器的 AI 用文字说明了口径 | **面积不写口径，就会被读成彼此矛盾。** ArchLang 的图上默认印轴线面积、`takeoff` 只给净面积，两处都不写口径（RM9.45） |
| 5 | 开源量测工具把代理的成果先放成虚线"草稿"，人接受后才成"墨线"；每个形状记录比例、方法与作者（人或代理） | ArchLang `impact` 已经能说"36 m² → 48 m²"，但只在文字里，JSON 没有结构化的面积增减（RM9.46） |
| 6 | 开源量测工具导出的 DXF 每个房间一条闭合多段线（米制、按条件分层）；闭源编辑器的 DXF 把房间放在 ROOMS 层 | ArchLang 的 DXF 把房间边界拆成散的 `LINE`，没有闭合多段线，面积文字也不写口径（RM9.47） |
| 7 | 一款改造设计工具把每面墙、每个洞口标成"保留 / 拆除 / 新建"，工程量只算变化的部分 | ArchLang 已有 `wall … status existing\|demolish\|new`；但 `takeoff` 把拆除的墙整行丢掉，没有拆除清单（RM9.48） |
| 8 | 一款手动编辑器拖动时可以按 Tab 直接输入宽深，标准 brief 一次就准确；一款体量工具实时显示建筑面积，用户要求每次编辑后显示增减 | playground 的旋钮只有滑块（`input type="range"`），不能输入精确值，读数也不显示面积增减（RM9.49） |
| 9 | 一家竞品的博客在同一 brief 的技能对比中把 ArchLang 排第一，理由是验证器抓到的问题与成本，不是接入方式；多款产品都能接代理（MCP、自带密钥、买额度） | 拉开差距的是代理拿回什么（带原因与数字的拒绝、核过的数字），不是有没有代理接口。这条是定位证据，不开卡 |

## 2. 对今天代码的核对（1.69.0，`main@30c6019c`）

复现用的平面就是标准 brief：`units mm`、`scale 1:50`、`north up`，一圈 200 mm 外墙 12000 × 8000，`wall partition thickness 100 { (4500,0) (4500,8000) }`，两个房间、一扇门、一扇窗、三条尺寸。下面"P3 墙"是把隔墙与门改到 x = −4000，"P1"是把两个房间改成 6000 与 7000 宽，"P2"是把门宽改成 20000。

### 2.1 没有 `paper` 的 PDF 印着它没按的比例（已复现）

| 平面 | PDF 页面（pt） | 页面上的文字 | 真实比例 |
| --- | --- | --- | --- |
| 标准 brief，没有 `paper` | 16,348 × 12,348 | `SCALE` `1:50`，比例尺 `0` `2 m` | 1 pt 对 1 mm，即约 1:2.835 |
| 同一平面加 `paper A3 landscape` | 1,190.55 × 841.89（A3） | `SCALE` `1:50`，比例尺 `0` `1 m` | 1:50，正确 |
| 没有 `paper`，也没有 `scale` | 16,348 × 12,348 | 没有 SCALE 行 | 无声明，无矛盾 |

- `compile -f pdf --json` 的 `diagnostics` 为空，`validate`/`lint` 也没有任何关于比例的诊断；`summary.scale` 报 `"1:50"`，`describe().sheet` 是 `null`。
- 按印的 1:50 去量，长度错 50 ÷ 2.835 ≈ 17.6 倍，面积错约 311 倍，与第 1 节第 1 条的结果一致。
- SVG 也一样：没有 `paper` 时根元素没有 `width`/`height`，`viewBox` 以毫米为单位，同样印 `SCALE 1:50`。
- 比例尺本身按模型单位画，自洽：照比例尺校准的人量得准，照文字的不准。
- 机理：`src/chrome-layout.ts` 的 `titleRows()` 只要写了 `scale` 就推一行 SCALE，不看有没有 `paper`；`src/export/pdf.ts` 第 16–18 行的注释写明没有图幅时 1 mm 当 1 pt。spec 第 65 行写了"Without it `scale` is just a title-block row"，文档是诚实的，图纸不是。
- 波及面：`examples/` 的 26 个写了 `scale` 的文件里，9 个没有 `paper`（garden-loft、hexagon-pavilion、imports、parametric、relational、remodel、studio、themed、two-bed）。

### 2.2 越出建筑的墙、比宿主墙长的门洞（已复现：没有点名的诊断）

| 探针 | `validate --json` 的 `ok` | 诊断（去掉 `W_DIM_INSIDE`） | `compile` svg/dxf/pdf |
| --- | --- | --- | --- |
| P3 墙（隔墙与门移到 x = −4000） | `true` | `W_ROOM_DISCONNECTED` ×2、`W_BEDROOM_NO_WINDOW`、`W_NO_ENTRANCE`、`W_BOUNDARY_NO_WALL` | 退出 0，三种文件都写出 |
| P3 房间（卧室移到 x = −4000） | `true` | `W_ROOM_DISCONNECTED`、`W_BEDROOM_NO_WINDOW`、`W_NO_ENTRANCE`、`W_FLOOR_UNASSIGNED`（30.81 m² 没有房间） | 退出 0，都写出 |
| P1（6000 + 7000 放进 12000） | `true` | 另有 `W_ROOM_OUTSIDE_SHELL`："Living" 有 7.2 m² 在外墙以外，最多超出外墙外皮 900 mm | 退出 0，都写出 |
| P2（门宽 20000，隔墙长 8000） | `true` | `W_LEAF_TOO_WIDE`（超 18781 mm）、`W_OPENING_AT_JUNCTION`（门的跨度 y −6000–14000，两道外墙站在里面） | 退出 0，都写出 |

- 房间越出外墙有 `W_ROOM_OUTSIDE_SHELL`；**墙**越出建筑没有对应的诊断：P3 里隔墙离建筑 4 m，诊断只报它的后果（房间进不去、两个房间之间没有墙），没有一条说"这道墙在建筑外"，也没有一条说"这扇门开在建筑外的墙上"。
- P2 没有一条说"门洞比它的宿主墙长"：只有两条警告，平面 `ok: true`。
- 有 `E_*` 错误的平面不出文件（`E_PARSE` 的探针：`ok: false`，没有写出 DXF；`--error-svg` 是显式选项），这一半已经做到。**警告不挡导出：** `compile` 没有 `--strict`（`compile --strict` 退出 3，坏用法），`validate --strict` 与 MCP `validate` 的 `strict:true` 才有。

### 2.3 改之前先查：CLI 有，MCP 没有（已核对）

- `archlang impact new.arch --against plan.arch --json` 对 P3 墙报："door d1 re-hosted: joins r_bed and r_liv → nothing"、"wall partition_2 moved 8500 mm left"、Broke 3 条（`W_ROOM_DISCONNECTED` ×2、`W_BOUNDARY_NO_WALL`）。对 P1 报 "room r_bed resized (36 m² → 48 m²; right edge +1500 mm)"、"room r_liv resized (60 m² → 56 m² …)"。
- `skills/archlang-edit-plan/SKILL.md` 第 2 步已经要求在副本里改、用 `impact --against … --lock` 检查，第 8 步要求"没有因请求而新增的诊断"。
- 缺的三处：(1) MCP 的 12 个工具（compile、describe、lint、validate、score、repair、fix、finish、suggest、complete、explain、link）里没有 `impact`，只用托管服务器的代理没法在落盘前比较；这已是 AF25 的 `todo`。(2) `impact --json` 的 `changed[]` 只有 `detail` 文字，面积的前后值不是结构化字段。(3) 编辑技能没有说：当检查显示新增的有效性警告（房间进不去、越出建筑、门洞超长）时，不要落盘，报数字与最近的有效改法。

### 2.4 跳过矛盾（已核对技能文字）

- `skills/archlang-brief-to-plan/SKILL.md` 第 31 行："If two requirements cannot both hold, stop and tell the user which …"。
- `skills/archlang-edit-plan/SKILL.md` 没有对应的规则，也没有"用户不回答就不改"的规则。

### 2.5 面积口径（已复现）

| 出口 | 卧室 | 写了口径吗 |
| --- | --- | --- |
| 图上的房间标签（默认） | `36.0 m²`（轴线，即 `area_m2`） | 没有 |
| 图上的房间标签（写了 `schedule rooms net`） | `33.9 m² net` | 有 |
| 房间表（`schedule rooms`） | 表头 `AREA (CENTRELINE, m²)` 36.00、`NET AREA (m²)` 33.93 | 有 |
| `takeoff` 的 rooms 表 | 只有 `area_net_m2` 33.93，没有轴线面积列 | 列名里有，但与图上的 36.0 对不上 |
| DXF 的文字 | `36.0 m²` | 没有 |
| `compile --json` 的 `summary.caption` | "Bedroom (36 m²)" | 没有 |
| `describe --json` | `area_m2` 36、`net_area_m2` 33.93，技能与 spec 第 171 行说明了口径 | 有 |

同一张图，默认的标签印 36.0，`takeoff` 给 33.93，两处都不说为什么不同。

### 2.6 DXF 的房间（已复现，ezdxf 1.4.5）

标准 brief 的 DXF（`$INSUNITS` 4，毫米）：`A-WALL-EXTR` 14 条 `LINE` 与 1 个 `HATCH`，`A-WALL-INTR` 6 条 `LINE` 与 1 个 `HATCH`，**`A-FLOR` 8 条 `LINE`**（两个房间各 4 条），`A-DOOR`、`A-GLAZ` 各 1 个 `INSERT`，`A-ANNO-DIMS` 3 个 `DIMENSION`，`A-ANNO-TEXT` 4 个 `TEXT`（`Bedroom`、`36.0 m²`、`Living`、`60.0 m²`）。没有一条闭合多段线围出房间。

### 2.7 拆改阶段的工程量（已复现）

隔墙写 `status demolish`（并去掉开在它上面的门，否则是 `E_OPENING_ON_DEMOLISHED_WALL`，这条是对的）后，`takeoff` 的 walls 表只剩 `exterior` 一行，拆除的 8 m 隔墙不出现在任何一行。

### 2.8 playground 旋钮（已核对源码）

`playground/src/knobs-panel.ts` 第 131–152 行：每个旋钮是 `input type="range"` 加一个 `output` 读数（`knobReadout`），拖动中 `show()` 更新读数，停下后 `apply()`。没有可以直接输入数值的框，读数是旋钮的值，不是面积的变化。

## 3. 读法

1. **比例是 P1。** 这是这一轮唯一一条 ArchLang 自己造成下游静默出错的发现，数字大（约 311 倍），修法小（第 4 节 RM9.41）。
2. **"改之前先查"是 ArchLang 能做、品类都没做的事。** CLI 与技能已经做了大半（`impact`、`--lock`、`--expected-hash`）；剩下的是把它送到 MCP（AF25）、给越出建筑与超长门洞点名，以及让技能在检查不过时停下（RM9.42、RM9.43、RM9.44）。
3. **面积口径是低成本的信任问题。** 计算早就有两种口径；缺的只是在图、`takeoff` 与 DXF 上写出来（RM9.45）。
4. **不开卡的：** 公开基准与评分器（要付费的 live 运行，按铁律归所有者，见第 5 节）；"先读成数字、再做 3D"（技能已经这样走，RM9.24 已做）；导入的源图层不进导出（ArchLang 的 `import` 只读 OpenPlan3D 的 JSON，不留源图层；这条属于下游应用）；外部贡献者的认领流程（不是开发任务）。

## 4. 开发任务（卡在 `cards.md` 第 11 轨末尾，全文以卡为准）

| 卡 | 什么 | 建议优先级 | 复现 |
| --- | --- | --- | --- |
| RM9.41 | 没有 `paper` 时不印假比例："NOT TO SCALE" 与一条起草层警告 | P1 | 已复现（§2.1） |
| RM9.42 | 墙越出建筑、门洞比宿主墙长：点名的诊断，带数字与最近的有效值 | P1 | 已复现（§2.2） |
| RM9.43 | 改之前先查：编辑技能在检查不过时停下；`compile --strict`；与 AF25（MCP `impact`）衔接 | P1 | 已核对（§2.2、§2.3） |
| RM9.44 | 用户跳过矛盾时什么都不改：编辑技能与总技能的规则 | P2 | 已核对（§2.4） |
| RM9.45 | 面积口径写在标签、`takeoff`、DXF 与摘要上 | P2 | 已复现（§2.5） |
| RM9.46 | `impact` 的结构化面积增减（轴线与净面积），作为可审提案的数据 | P2 | 已复现（§2.3） |
| RM9.47 | DXF 每个房间一条闭合多段线 | P3 | 已复现（§2.6） |
| RM9.48 | `takeoff` 按拆改状态分行（拆除清单） | P3 | 已复现（§2.7） |
| RM9.49 | playground 旋钮可输入精确值，并显示面积增减 | P3 | 已核对（§2.8） |

## 5. 需要所有者决定的事

- **RM9.41 的默认行为：** 是印 "NOT TO SCALE"（9 个示例的 SVG 字节会变），还是在没有 `paper` 时按比例自动选最小能放下的图幅（页面与字节变得更多）。卡里建议前者。
- **RM9.42 的严重度：** 把"门洞比宿主墙长"或"墙在建筑外"定为 `E_*` 会让今天能编译的平面编译失败，属于 RM-D16 的 2.0 一桶（与"无宿主门洞升 E"同桶）；卡里先做 `W_*`。
- **`compile` 遇到警告是否默认失败：** 改默认是破坏性改动；卡里只加显式的 `--strict`。
- **公开基准：** 发布"裸模型 vs ArchLang"的对比要付费 live 运行，`eval:live` 归所有者，T3 已经用掉，且铁律不许声明 loop 增益；要不要另开一项、怎样措辞，由所有者定。
