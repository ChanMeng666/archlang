# 设计稿：地形与挡土墙（BW15，#1106）

**状态：** 草案，2026-12-12 写成，基线 `main@879997dc9`。对应卡 BW15（[`../../borrow-archify-section/README.md`](../../borrow-archify-section/README.md) 波次 D）。所有者 2026-12-12 裁定现在开稿（RM-D204，[`../rulings.md`](../rulings.md) §6.86）；本稿只写设计，不改代码；所有者的四问已答（RM-D205…RM-D208），实现卡按 RM-D209 进阶段 4 的空档。`file:line` 在基线上读过，动手前重新确认。

**一句话：** `site` 块加两个字段：`datum <mm> "<高程系>"` 写出 ±0 的绝对高程，`terrain { tri (x,y,z) (x,y,z) (x,y,z) … }` 收作者（或 BW16 导入器）给出的三角网，坐标是整数毫米，z 相对 ±0；`wall … retaining left|right` 是作者写的标记（侧向必填，RM-D205），在写出的那一侧画土壤填充。地形一笔不画；`describe().heights.walls[]` 多出每个墙顶点处的地面高、沿墙的最高地面与埋深。挖填方不报。点高程加精确 Delaunay 这一形式设计在本稿里，但停放，等有人要。

## 1. 今天的事实

- **BW11 已落地（#1158）。** `datum level <n>` 定哪一层的完成面是 ±0（不写时为最低层）；`site { … ground <mm> }` 是一个常数室外地坪，相对 ±0，向上为正，`|ground| ≤ MAX_HEIGHT`（100 000 mm，`src/datum.ts:90`，超出报 `E_GROUND_RANGE`）。两者只进 `describe().heights`：每层报 `storey_height`、`elevation`（从 datum 层量起）、写了才有的 `ground`，以及 `walls: [{ id, height }]`（`src/describe.ts:975-982`；类型 `HeightFacts`，`src/describe/types.ts:253-287`）。用 CLI 核过：一个单层车库写 `site { ground -130 }`，`describe --json` 的 `heights` 是 `storey_height 3000`、`elevation 0`、`ground -130`、`walls [{ id: "exterior_1", height: 3000 }]`。
- **`heights` 块的闸门。** 块只在源码写了竖向子句时出现；`slab`、`clear`、`datum level`、`ground` 打开这个块，但不碰 `_heightsAuthored`，所以门窗的 `head`/`sill`、lint、Plan JSON 不变（BW11 设计稿第 6 条）。本稿的新字段沿用同一做法。
- **预算。** 步数表 `MAX_EVAL_STEPS = 5_000_000`（`src/expr.ts:796`），语料里最大的可编译平面花 5 294 步（同文件注释）；环操作按 `RING_READS_PER_STEP = 14` 次读计一步（`src/geometry/polygon.ts:464`），多边形两两重叠每对计一步。画图预算 `MAX_DRAW_UNITS = 300_000`（`src/draw-budget.ts:89`）。建模范围 `MODEL_RANGE_MM = 33_554_432`，即 2²⁵ mm；在这个范围内，整数坐标的普通双精度 `orient2d` 是精确的（`src/num-format.ts:23-30`，ADR 0020）。`compile()` 不设字节上限（`src/input-limit.ts` 头注释），托管 MCP 与分享链接的源码上限是 64 KiB（`SOURCE_CAP_BYTES`，`src/share.ts:45`）。
- **左右的先例。** 门的 `swing in` 是"墙的画向的右侧"，`out` 是左侧，并且 spec 专门举例说明了容易弄反的情形（`spec.llm.md` 第 79 行）。弧墙默认"向画向左侧鼓"（第 77 行）。页面坐标 y 向下，所以向 +x 画时左侧是页面上方。
- **土壤填充已有。** `soil` 是已登记的填充图案（`src/hatches.ts:72`），`outdoor soil` 在用（`src/elements/outdoor.ts:174`）；`soil` 是不保留的关键字（`src/grammar/tokens.ts:648`）。
- **铁律。** 高度只能画 RM-D188 的显式选用净高线与表格单元，其余高度只是数据（`docs/agents/iron-laws.md` § Language & geometry）；墙上不加结构属性、不做承重检查，唯一例外是所有者亲口批准的纯标注 `load_bearing`（D25，RM-D163）。

### 1.1 #1106 的样例（gist 里的匿名测量图）

作者已同意把它用作测试夹具（#1106，2026-12-02）。来源：[gist `slope_example.dxf`](https://gist.github.com/gerontec/359748ea92f3a937f543f911e453e4d8)，R2010，单位米，局部坐标（轴向为东、北），z 相对车库完成地面。下表是本稿用一段只读脚本逐实体数出来的（脚本不入库）：

| 图层 | 实体 | 读出的事实 |
|---|---|---|
| `TERRAIN_TIN` | 271 个 `3DFACE` | 全部是三角形（第 4 点 = 第 3 点）；158 个不同顶点，x 4.628–42.016 m，y 3.369–20.416 m，z −0.435–+7.760 m；所有坐标都落在整毫米上 |
| `SPOT_HEIGHT` | 116 个 `POINT` | 84 个与三角网顶点同平面位置，其中 76 个 z 与网的顶点差 −4…+5 mm；29 个在网外，z 最高 8.96 m（落在既有建筑上，不是地面） |
| `TERRAIN_CONTOUR` | 90 条 3D `POLYLINE` | 30 412 个顶点，0.1 m / 1 m 等高线 |
| `EXISTING_BUILDING` | 2 条闭合 `LWPOLYLINE` | 既有建筑与车库轮廓，被裁到视窗边 |
| `RETAINING_WALL` | 4 条开口 `LWPOLYLINE` | 既有挡土墙两侧的面线，x ≈ 30.3–31.7 m |
| `NOTE` | 1 个 `TEXT` | "Units m. z = height above the garage finished floor (+-0.00). Terrain = surveyed TIN." |

**三角网本身的检查（精确整数运算）：** 没有退化三角形，没有两三角形内部重叠，没有 T 形接点，同一平面位置没有两个 z；它是一个单连通的片（欧拉数 1，一条 43 边的外边界，凹进去的部分绕开了建筑）。**它不是 Delaunay 三角网**：271 个三角形里有 22 个的外接圆严格包含网的别的顶点（共 246 对）。对同样 158 个顶点重做 Delaunay 得到 306 个三角形，与原网共有 249 个；在网内每 0.25 m 一格的 5 920 个点上，两者地面高相差最多 206.5 mm（在 x 29.25 m、y 19.05 m）。测量员的网里有地形线和人工连边，重算会把它们抹掉。

## 2. 调研：别家怎样表示点高程、三角网与精确 Delaunay

| 来源（读过的版本） | 读到的 | 取 | 不取 |
|---|---|---|---|
| Shewchuk 的鲁棒谓词，经 [`robust-predicates` v3.0.2](https://github.com/mourner/robust-predicates/blob/v3.0.2/README.md) 读 | `orient2d`、`incircle`、`orient3d` 用自适应浮点展开给出精确符号；该移植的约定是 y 轴向下 | 三个谓词及其符号约定（`incircle` 要求前三点逆时针） | 自适应浮点展开本身：本稿的输入是 2²⁵ 以内的整数毫米，`orient2d` 用普通双精度已经精确（ADR 0020），更高次的谓词与插值用 BigInt（`src/analyze/symmetry.ts` 已有先例），不必移植展开算术 |
| [delaunator v5.0.1](https://github.com/mapbox/delaunator/blob/v5.0.1/index.js) | 凸包用鲁棒的 `orient2d`，但 `inCircle`（第 381 行）是普通浮点；相距 2⁻⁵² 以内的点直接跳过；扫描顺序由离种子点的距离决定 | 不取实现 | 共圆点时结果取决于处理顺序，`inCircle` 也不精确；对 ArchLang 来说，"交换两行源码地面高就变"不可接受 |
| [CGAL 6.0.1 `Triangulation_2.h`](https://github.com/CGAL/cgal/blob/v6.0.1/Triangulation_2/include/CGAL/Triangulation_2.h) 第 3574-3612 行；[Triangulation_2 手册](https://doc.cgal.org/latest/Triangulation_2/index.html) | 手册："For a point set with no subset of four co-circular points the Delaunay triangulation is unique"。`side_of_oriented_circle(…, perturb=true)` 在 `incircle` 为零时做符号扰动：四点按字典序排序，依次用 `orientation` 判定；插入时的冲突检测都传 `perturb=true` | 停放的点高程形式（§3.1 末）照此做：精确谓词，加字典序符号扰动，使三角网只由点集决定，与源码顺序无关 | 约束 Delaunay（`Constrained_Delaunay_triangulation_2`）：要地形线就直接收作者的三角网，不在核心里加约束边 |
| [CityJSON 2.0.1](https://www.cityjson.org/specs/2.0.1/) §2.11、§4、§5.5 | `TINRelief` 只能是 `CompositeSurface`，"every surface is a triangle"；顶点存为整数，再乘 `transform` 的 `scale` 加 `translate`；CRS "should be a three-dimensional one" | 整数顶点（本稿是整数毫米）；三角网就是一组显式三角形，不由程序推出 | 顶点表加下标的写法（§3.1 比较了字节数）与全局 `transform`：ArchLang 全语言只用毫米 |
| IFC 4.3（buildingSMART 的 `IFC4.3.x-development` 文档：`IfcSite`、`IfcMapConversion`、`IfcCoordinateReferenceSystem`、`IfcProjectedCRS`） | `IfcSite.RefElevation`："Datum elevation relative to sea level"；各楼层标高相对建筑的参考高度；`IfcMapConversion` 是 `Eastings`/`Northings`/`OrthogonalHeight` 加 `XAxisAbscissa`/`XAxisOrdinate` 给出的旋转和一个 `Scale`；`VerticalDatum` 的例子是 `EPSG:5555`（ETRS89 / UTM 32N + DHHN92） | 一个绝对高程加一个高程系名，楼层仍是相对的（§3.2）；平面的地理参照（东、北、旋转）留给 BW16 | `RefLatitude`/`RefLongitude`（WGS84 经纬度）：文档自己说只是近似，精确的要用 CRS 与 map conversion |

## 3. 决定

### 3.1 输入形式：先收作者的三角网；点高程加 Delaunay 设计好、停放

**决定：** 实现的是 `terrain { tri (x,y,z) (x,y,z) (x,y,z) … }`。点高程 `spot (x,y,z) …` 加精确 Delaunay 是一张停放的卡（BW15.6），设计在本节末尾写定。

```arch static
site {
  datum 680960 "DHHN2016"
  terrain {
    tri (38517,12640,5659) (39245,14637,6154) (41735,11915,7605)
    # … 270 more, one triangle per line
  }
}
```

理由，都来自 §1.1 的样例：

1. **测量员的三角网就是事实。** 它不是 Delaunay；对同样的点重做 Delaunay，会在网内把地面改动多达 206.5 mm，地形线也没了。核心若只收点再自己三角化，就是悄悄换掉测量员的地形。
2. **样例的点高程图层不是地面。** 116 个点里 29 个在网外，有的是建筑上的点（z 到 8.96 m）；与网顶点重合的 84 个里 76 个差几毫米。拿它们三角化会把屋檐高度当成地面。
3. **手写的情形也用三角形最清楚。** 一块矩形宗地四角的四个点恰好共圆，Delaunay 在这里不唯一，两条对角线给出两个不同的地面。作者写两行 `tri`，对角线就是自己选的，没有歧义。
4. **一个三角形一行，自成一体。** 不用下标，交换行、交换一行里三个点的顺序都不改变地面（§5 的置换律）；导入器（BW16）逐个 `3DFACE` 写出一行。代价是重复坐标：样例写成 `tri` 行是 16 111 字节，只写 158 个顶点是 2 823 字节，加下标的三角形表约 6 KB。16 KB 在 64 KiB 的分享与托管上限之内（按样例的密度约可放 1 100 个三角形）；CLI 没有上限。

**点与范围。** `x`、`y`、`z` 都是整数毫米的字面数（与 `ground` 一样不收表达式；测量交付本来就到毫米，样例每个坐标都落在整毫米上）。`|x|, |y| ≤ MODEL_RANGE_MM`，`|z| ≤ MAX_HEIGHT`（100 m，与 `ground` 同一界），z 相对 ±0。于是：`orient2d` 的每一项在 2⁵² 以内，用双精度就精确；插值的分子是 Σ sᵢ·zᵢ，sᵢ < 2⁵³、zᵢ < 2¹⁷，在 BigInt 里算；三角形内的插值值是顶点 z 的凸组合，自动在 ±100 m 以内，不需要新的范围检查。

**校验（一次，在解析阶段，全部精确）：** 退化三角形（三点共线）；同一 `(x,y)` 写了两个 z；两个三角形内部重叠；一个顶点落在另一三角形某条边的内部（T 形接点：那条边两侧的地面高会不连续）。样例四项全过。

**步数（先计费，后分配）：** 每个三角形 1 步；按 x 排序扫描找包围盒相交的候选对，排序计 T·⌈log₂T⌉ 步，每个候选对 1 步（同 `polygonsOverlap` 的"每对一步"）；每次查询（定位一个点、沿一条墙边找穿过的网边）按 14 次读一步计。样例：271 + 271×9 + 1 739 个候选对 ≈ 4 449 步；§6 的车库查询 4 个顶点 × ⌈271/14⌉ + 3 条边 × ⌈428/14⌉ = 80 + 93 步。合计约 4 600 步，不到预算的 0.1%，与语料里最大平面的 5 294 步同一量级。最坏情形（三角形两两重叠）约 3 160 个三角形就会触发 `E_STEP_LIMIT`：输入有界，用不着另设三角形个数上限。实现卡在 `test/step-budget.test.ts` 里实测，替换这些估算。

**画图预算：** 地形画 0 笔，`drawCost` 不变。

**停放的点高程形式（BW15.6）。** `terrain { spot (x,y,z) (x,y,z) … }`：同样的整数毫米点，核心做 Delaunay。谓词精确（`incircle`、`orient3d` 用 BigInt），共圆时按 CGAL 的做法用字典序做符号扰动，三角网只由点集决定。当扰动在两个不共面的选择之间做了决定时（四点共圆而 `orient3d ≠ 0`，选哪条对角线会改变地面），报 `W_TERRAIN_COCIRCULAR`，指出四个点，提示改写成两行 `tri`。同一个 `terrain` 里不混用 `tri` 和 `spot`（`E_TERRAIN_MIXED`）。代价：朴素的 Bowyer–Watson 是 O(n²) 次 `incircle`，样例的 158 个点约 5 万次。**触发条件：** 有用户要手写点高程，而两行 `tri` 的写法满足不了。

### 3.2 绝对高程：`site { datum <mm> "<高程系>" }`

**决定：** ±0 仍是 datum 层的完成面（BW11）。`site` 块加一个字段 `datum <mm> "<名称>"`：±0 的绝对高程，单位毫米，后跟高程系的名称（自由文本，原样报告，例如 `"DHHN2016"` 或一个 EPSG 代码）。名称必须写：没有高程系的绝对高程是测量上的典型错误（同一点在 DHHN92 与 DHHN2016 里相差几厘米）。

- **其他高度都还是相对的。** `ground`、地形的 z、各层 `elevation` 都相对 ±0。`site datum` 只是一个标签：核心不拿它与任何数相加。原因：(1) 全语言的高度只有一个参照系，`MAX_HEIGHT` 的界照旧有意义；(2) 样例自己就是这样交付的（z 相对车库地面，见 `NOTE`）；(3) 不做浮点加法，就不会冒出 680 960.000 + 1 036.398 这类末位问题。
- **报告。** 每层的 `heights` 块在写了时多两个键 `datum_absolute`（mm）与 `datum_system`（字符串），紧跟 `elevation`，与 BW11 的 `ground` 同样处理。某一层完成面的绝对高程是 `datum_absolute + elevation`，由消费者去加（BW11 第 4 条的先例）。
- **范围。** `|datum| ≤ 10 000 000 mm`（10 km，地表高程都在其内，也在 `MODEL_RANGE_MM` 之内）；字面数，最多三位小数（毫米以下），名称 1–64 个字符。超出或缺名称报 `E_SITE_DATUM`。
- **为什么写在 `site` 而不是 `datum level` 上。** 单层平面没有 `level` 块，`datum level` 在那里报错（BW11 第 7 条），而单层车库同样需要绝对高程。IFC 也把它放在场地上（`IfcSite.RefElevation`）。
- **否决的做法：** 地形 z 写绝对高程。好处是设计改动完成面时只改一个数；代价是引入第二个参照系、`MAX_HEIGHT` 失去意义，而导入器重跑一次（BW16，确定性）就能得到新的相对 z。

### 3.3 `describe()` 报什么

写了 `terrain` 时，`heights` 块出现（不碰 `_heightsAuthored`），每层 `walls[]` 的每一行多出下列键；没写 `terrain` 的平面一个字节都不变。

| 键 | 何时出现 | 值 |
|---|---|---|
| `ground_at` | 墙的整条走线都在地形内 | 每个墙顶点一个数（按顶点顺序；闭合墙不重复第一个点），mm，相对 ±0 |
| `ground_max` | 同上，且墙没有弧边 | 沿整条走线的最高地面：候选点是墙的顶点与墙边穿过网边的交点（有理数），精确比较 |
| `embedment` | 与 `ground_max` 同时 | `max(0, ground_max − elevation)`：沿墙高出本层完成面的最大土深 |
| `ground_omitted` | 给不出时 | 原因词：`outside-terrain`（走线有一部分在网外，包括压在建筑凹口里的墙）；`arc`（有弧边：`ground_at` 照报，`ground_max` 与 `embedment` 不报）；`interior`（RM9.125，所有者 2026-12-14 批准：墙在建筑里面，两个墙面外都是房间，不报其他地面键；写了 `retaining` 的墙照报。判定：每条墙边的每个墙面，离中心线一个墙厚的那条探测线，沿整条边都落在房间地面上，或落在本层另一面墙（不是 `status demolish`、且与这条边不平行，即与它相交或相接的墙）的墙体里，才算 `interior`；平行的墙体不算（内衬后面的外墙、拆除墙线上的新墙、沿外轮廓画的墙照报）；弧边没有单一方向，弧形墙体与任何边都不算平行；靠形状判定，不看外包框。网外的内墙也报 `interior`） |

**`retaining` 不在 `walls[]` 行里（BW15.4 实现，#1479）：** 它是每层一个独立的键 `retaining: [{ id, side }]`，与 `wall_status` 同类，只在该层有墙写了标记时出现，`side` 为 `"left"` 或 `"right"`（与地形无关，见 §3.4）。理由：`heights` 块只由竖向子句打开；标记若放进 `walls[]` 行又不打开块，没有竖向子句的平面就回报不出侧向，若打开块，`describe()` 就多出整个 `heights` 块而不只是 `retaining` 键（违反 §5 第 3 条）。BW15.3 不要把它加进墙行。

- **在哪里取样。** 墙的中心线，也就是作者写下的点（或推导墙的段）。土一侧的墙面离中心线半个墙厚，在横向坡度上会差 坡度 × t/2；那一步由消费者按自己的需要算。核心不为了这个问题去建墙体连接（铁律"Never build the wall joinery to answer a `describe()` question"）。
- **舍入。** 地面高先作为有理数精确算出，再在 0.001 mm 上四舍六入五成双（在 BigInt 里做），然后才变成双精度，由 `fmt3` 打印。`embedment` 由精确的 `ground_max` 减去 `elevation` 的精确二进制值后只舍入一次。各平台逐字节相同。
- **只报每顶点的地面高，不报每顶点的埋深。** 每顶点埋深只是 `ground_at[i] − elevation` 再截到 0，属于消费者自己做的减法（BW11 第 4 条的先例）。`ground_max` 不同：沿墙的最大值要用网才算得出（坡上的墙可以两端都在地面、中间被埋），所以由核心报。
- **在哪里算。** 在解析阶段算，计入步数表，存在解析后的楼层上；`describe()` 只读，不在步数表关掉之后再做几何。
- **多层。** 地形是整个场地的；每层的墙都按自己那层的 `elevation` 报埋深，上层的墙通常为 0。
- **挖填方不报。** 体积要有实体模型：基础、垫层、工作面、放坡，核心一样都没有。拿三角网对一个平面算出的体积会被当作土方量来读，而它不是（卡的原文"要体积就要实体模型"）。
- **哪些墙挡土，只看作者的标记。** 核心不从地形推出"这面墙在挡土"，lint 也不推（§3.4）。

### 3.4 `wall … retaining left|right`

**决定：** `retaining` 是墙头部的一个可选子句（与 `status` 同列）：`wall exterior thickness 300 retaining right { … }`。

- **侧向按画向。** `left`/`right` 是沿墙的画向（从第一个点走向下一个点）看的左右，与门的 `swing in` = 右侧同一规则；页面 y 向下，所以向 +x 画时 `right` 是页面下方。土在写出的那一侧。
- **侧向必填（RM-D205）。** 只写 `retaining` 不收，报 `E_RETAINING_SIDE`：所有者批准的是带侧向的标记，不是一个不画东西的挡土属性。
- **画什么。** 只在写出的那一侧，沿该侧墙面画一条宽一个墙厚的带，用已有的 `soil` 填充图案；每条墙边（直边或弧边）至多一个带（两个节点：轮廓加填充），两个都计入墙的 `drawCost`；拆除状态的墙不画带（RM-D210），`describe()` 照报侧向，`bounds()` 包到中心线外 1.5 倍墙厚。SVG、DXF、PDF 画同样的线段。**图上的东西没有一样从地形推出**：带的位置与宽度只来自墙本身和作者写的侧向。
- **`between`/`around` 墙。** 它们的点由房间推出，画向是规则定的（`around` 从左上顶点起顺时针一圈），作者看不见。这类墙上写 `retaining` 报 `E_RETAINING_SIDE`，提示改用点写墙。
- **镜像。** 组件被 `place … mirror` 时，带随几何一起镜像（土仍在同一面墙的同一侧），`describe` 报镜像后的侧向。带不是图块，不受"图块不得获得手性"的限制，但实现卡在 `test/glyph-chirality.test.ts` 旁边加一条镜像的例子。
- **不加 lint（RM-D205）。** 所有者只批了标注本身。原稿设想的 `W_RETAINING_SIDE_FLOOR`（写出的土一侧有房间地面，侧向多半写反）从标记推出结论，不做；要做须所有者另行批准。
- **与 D25 的关系，要所有者确认（§10 第 1 问，已答 RM-D205）。** 本稿把 `retaining` 当作纯标注：它说的是"土在这一侧"这个场地事实，与 `outdoor soil` 同类，不声称任何承载能力；编译器不从它推出任何东西，文档与输出写明它是标注，不是结构验算。D25 规定墙上的结构属性只能由所有者亲口开例外（`load_bearing` 就是这样批的）；所有者已于 RM-D205 亲口批准，这是 D25 的第二个只作标注的例外，BW15.4、BW15.5 解除阻塞。

### 3.5 地形在图上：不画

地形、等高线、点高程都不画；平面图上标点高程（高程标注）属于"画出高度"，超出 RM-D188 的范围，要另一条裁定（§10 第 3 问，已答 RM-D207：不印）。本稿唯一画出的东西是 §3.4 中作者写了侧向的土壤带，它不是高度。

## 4. 诊断

都在解析阶段返回 `Diagnostic`（带字节 `span`），不抛出；新码进 `src/error-catalog/site.ts`（地形与绝对高程）和 `walls.ts`（`retaining`），按 `.claude/commands/` 的配方生成文档。

| 码 | 何时 | span |
|---|---|---|
| `E_TERRAIN_POINT` | 坐标不是整数毫米的字面数，或 `\|x\|,\|y\| > MODEL_RANGE_MM`，或 `\|z\| > MAX_HEIGHT` | 那个点 |
| `E_TERRAIN_DEGENERATE` | 一个三角形的三点共线或重合 | 那一行 `tri` |
| `E_TERRAIN_VERTEX_CONFLICT` | 同一 `(x,y)` 写了两个不同的 z | 后写的点；消息给出先写的那个点所在 `tri` 的行与列（RM9.125：一行可写两个 `tri`） |
| `E_TERRAIN_OVERLAP` | 两个三角形的内部重叠，或一个顶点落在另一三角形一条边的内部（T 形接点） | 后写的 `tri`；消息给出另一行 |
| `W_TERRAIN_MISSES_PLAN` | 写了地形，但没有任何一层的任何墙顶点落在它里面 | `terrain` 块。最常见的原因是单位还是米，或 y 没有翻转，提示里写这两条 |
| `W_DATUM_LOWEST_STOREY` | 写了 `terrain` 或 `site datum <mm>`，有一层的层号小于 0、又有一层不小于 0，且没写 `datum level`（全部楼层都在 0 以下时不报：没有首层可指）：±0 是最低层（地下室）的完成面，从首层量的高度会差一层（RM9.125，#1106 的反馈） | `terrain` 关键字，没有时 `datum` 关键字；提示写 `datum level 0` |
| `E_SITE_DATUM` | `site datum` 超出 ±10 km、不是字面数、缺高程系名称或名称超过 64 个字符 | `datum` 子句 |
| `E_RETAINING_SIDE` | `retaining` 缺侧向，或写在 `between`/`around` 墙上 | `retaining` 子句 |
| `W_TERRAIN_COCIRCULAR`、`E_TERRAIN_MIXED` | 只属于停放的 BW15.6 | — |

一个 `site` 里第二个 `terrain` 块或第二个 `datum`：报 `W_SETTING_REPEATED`，后写的生效（RM-D145 对 `site` 字段的规则）。`terrain`、`tri`、`retaining` 都是上下文词，进 `UNRESERVED_KEYWORDS`，所以 `room id=terrain`、`let tri = 1` 照旧解析（实现卡加测试）。

## 5. 字节恒等律（给实现卡）

证明照铁律：SHA-256 扫描，内容是 SVG + `describe()` + `lint()` + `compile().diagnostics`，基线用测试自己的摘要函数取。

1. **不用就不变。** 没写 `terrain`、`site datum`、`retaining` 的平面，四者逐字节不变（语料全扫）。
2. **地形不画。** 写了 `terrain`/`site datum` 的夹具，SVG 与 `lint()` 等于删掉这两处之后的同一源码；`describe()` 只在 `heights` 上不同（块出现，加 §3.2、§3.3 的键）；`diagnostics` 只多出 §4 的地形码。
3. **`retaining` 只多出它自己。** SVG 只多出土壤带那一组（不加图例行：铁律列出的效果里没有图例）；`describe()` 只多 `retaining` 键；`lint()` 不变，绘图层规则与图纸适配判定除外（ADR 0032、SR-D10：带让 `bounds()` 变宽，可能移动它们）。
4. **置换律。** 打乱 `tri` 行的顺序、轮换每行三个点的顺序，`describe()` 逐字节不变（精确算术的直接推论，钉成测试）。

## 6. 验收样例（#1106）

**坐标换算。** 页面坐标取 `X = 1000·x`、`Y = 21000 − 1000·y`（米换毫米，y 翻成向下），z 换成毫米。样例的第一个面 `(38.517, 8.360, 5.659) (39.245, 6.363, 6.154) (41.735, 9.085, 7.605)` 就是 §3.1 里的第一行 `tri`。

**车库。** 车库地面就是样例的 z = 0，所以它是 datum 层，单层，`elevation 0`。车库切进坡里，开间 x 32–38 m、进深 y 13–19 m，西面开门。三面墙画成一条折线，向右是土（南墙向东画，右侧是页面下方，即南；东墙向北画，右侧是东；北墙向西画，右侧是北）：

```arch static
plan "Garage in the slope" {
  site {
    datum 680960 "DHHN2016"   # the figure the issue quotes for a finished floor; the anonymised DXF has none
    terrain {
      tri (38517,12640,5659) (39245,14637,6154) (41735,11915,7605)
      # … the other 270 faces of TERRAIN_TIN, converted the same way
    }
  }
  room id=garage at (32150,2150) size 5700x5700 uses garage
  wall exterior thickness 300 retaining right { (32000,8000) (38000,8000) (38000,2000) (32000,2000) }
}
```

**期望的 `heights.walls[0]`：** `ground_at [1036.398, 5455.323, 5361.187, 786.353]`，`ground_max 5455.323`（在东南角，即第二个顶点；三条边分别穿过 3、2、4 条网边，交点处都更低），`embedment 5455.323`，`retaining "right"`。`heights` 另报 `datum_absolute 680960`、`datum_system "DHHN2016"`。整条走线都在网内。

**手算核对。** 点 p 在三角形 a b c 内的地面高 `z = (s_a·z_a + s_b·z_b + s_c·z_c) / (s_a + s_b + s_c)`，其中 `s_a = (c.x − b.x)(p.y − b.y) − (c.y − b.y)(p.x − b.x)`（`s_b`、`s_c` 依次轮换），即对边子三角形面积的两倍：

| 顶点 p | 三角形 (x, y, z)，页面坐标 | s_a, s_b, s_c | z |
|---|---|---|---|
| (32000, 8000) | (31264, 8390, 592) (33805, 6899, 2123) (33576, 10269, 2058) | 5 830 721, 2 284 624, 106 386（和 8 221 731） | 8 520 985 972 / 8 221 731 = 1036.398 |
| (38000, 8000) | (37530, 4395, 5002) (40243, 6664, 7076) (37904, 8776, 5407) | 1 612 312, 710 800, 8 713 935（和 11 037 047） | 60 210 651 969 / 11 037 047 = 5455.323 |

例如第一行的 `s_a = (33576 − 33805)(8000 − 6899) − (10269 − 6899)(32000 − 33805) = −252 129 + 6 082 850 = 5 830 721`。**独立核对：** 这两点就是作者在 #1106 发表的 y = 13 m 剖面上的 x = 32 与 x = 38，他给的是 +1.04 与 +5.46 m；同一剖面的其余七个点（x = 8、16、28、30、34、36、40）用同一网算出 −0.351、−0.227、−0.105、−0.129、+2.314、+3.885、+6.832 m，按厘米舍入后与他的表逐个相同。

**另外三例。**

- **网外的墙。** 一面墙的一端在 (22000, 11000)（既有建筑的凹口，网在那里没有三角形）：`ground_omitted "outside-terrain"`，不报其余地面键，也不报诊断。
- **中间被埋的墙（合成，手算即得）。** 网 `tri (0,0,1000) (4000,0,1000) (2000,2000,0)` 与 `tri (0,0,1000) (4000,0,1000) (2000,-2000,0)` 是一道沿 x 轴的土脊；墙 `(2000,-1000) → (2000,1000)`：两端都是 1/4·1000 + 1/4·1000 + 1/2·0 = 500，`ground_at [500, 500]`，`ground_max 1000`（在土脊 (2000, 0) 上），`embedment 1000`。只看两端会漏掉这一点。
- **忘了换单位。** 测量写成整数米，例如 `tri (30,0,0) (42,0,8) (30,20,1)` 与 `tri (42,0,8) (42,20,9) (30,20,1)`：坐标都是整数，BW15.2 的检查收下它，可整张网只有 12×20 mm 大，车库的墙（仍是毫米，x 32000–38000）一个顶点也落不进去：`W_TERRAIN_MISSES_PLAN`，span 在 `terrain` 块上。同一张网不乘 1000 的原样（38.517 这样的小数坐标）走不到这条警告：BW15.2 先以 `E_TERRAIN_POINT` 拒收（RM9.112 用 CLI 核对过这两种结果）。

**重做 Delaunay 会怎样（说明 §3.1 的理由）。** 车库西北角 (32000, 2000) 在原网上是 786.353，对同样的点重做 Delaunay 是 787.798；整张网上差别最大的一点在 x 29.25 m、y 19.05 m（测量坐标），差 206.5 mm（§1.1）。

## 7. spec 的代价（实测）

基线上 `renderLlmSpec()` 的输出（与 `spec.llm.md` 相同，LF，不含 CR）是 29 764 个 UTF-16 单位。严格上限是小于 30 000，余 235；RM9.68 另占 150 的保留（`test/llm-spec-drift.test.ts`），所以本卡能用的是 **85**。

本稿的写法加到 `site` 与 `wall` 两行上，按下面的草稿逐字数过：

| 加在哪里 | 草稿 | 单位 |
|---|---|---|
| `site` 语法 | `[datum <mm> "<vertical datum>"] [terrain { tri (x,y,z) (x,y,z) (x,y,z) … }]` | 76 |
| `site` 说明 | `` `datum`: ±0 above sea level; `terrain`: integer-mm triangles, z vs ±0, draw nothing (`heights.walls[].ground`) `` | 112 |
| `wall` 语法 | `[retaining left\|right]` | 23 |
| `wall` 说明 | `` `retaining`: a mark (no structural check); its side holds soil, by drawn direction (right = `swing in`), hatched `` | 114 |
| **合计** | | **约 325**，差约 240（删去 `wall` 语法里可选侧向的方括号后） |

按铁律，先删掉能证明重复的文字再谈抬上限；删不够，差额是所有者的事（§10 第 2 问，已答 RM-D206：现在不抬上限，先做第二轮删减 RM9.106，BW15 的 spec 行写紧凑，BW15.2 实测仍有缺口再带数字问所有者）。其他排队的 `[语法]` 卡也要用这块余量，实现卡在自己的基线上重新量。生成的关键字表若因新词变长，一并计入。

## 8. BW16 的 DXF 导入怎样落到这些形式上

| DXF（样例的图层名，做参数） | 写成 | 样例的数 |
|---|---|---|
| `3DFACE`（`TERRAIN_TIN`） | 每个面一行 `tri`；米 × 1000 取整到毫米，y 翻转、平移到导入器记下的原点；z 减去 ±0 的高程 | 271 → 271；取整的最大位移报在导入报告里（样例为 0，坐标本来就在整毫米上） |
| 四边形 `3DFACE`（第 4 点 ≠ 第 3 点） | 不拆分，报 `W_IMPORT_DROPPED`：不共面的四边形该取哪条对角线，只有测量员知道 | 0 |
| `POINT`（`SPOT_HEIGHT`） | 丢弃，报 `W_IMPORT_DROPPED`；BW15.6 开工后，也只在显式选项下写成 `spot` | 116 |
| `POLYLINE` 等高线 | 丢弃：它们由网推出，画出来就是画高度 | 90（含 30 412 个 `VERTEX`、90 个 `SEQEND`） |
| 闭合宗地线、建筑轮廓 | `site boundary`、`wall … status existing`（BW16 卡原文） | 2 条建筑轮廓 |
| `RETAINING_WALL` | 墙（面线配对出中心线与厚度，BW16 定）；不写 `retaining`（RM-D205：侧向只由作者写，导入器不写它） | 4 条面线 |
| 高程系与原点高程 | `site datum <mm> "<名称>"`，由导入选项给出，不从文件猜 | 样例已匿名，无 |
| `TEXT` | 丢弃；导入报告原样列出文字，供人确认单位与基准 | 1 |

裁剪：导入器按窗口取三角形时，只整块保留或整块丢弃，不切三角形（切出来的顶点不是整数毫米）。

## 9. 实现卡（所有者已答 §10 的四问，见各卡的依赖）

规模是 AI 协作日，±50%。每张卡的门禁：本地 `check:quick`（改 docs 加 `docs:build`），其余交 CI。

**BW15.1 · `site { datum <mm> "<名称>" }`** — 0.5–1 日 · 中档 · `[语法]` · `done`（2026-12-12, #1476）
内容：§3.2 的字段、`heights.datum_absolute`/`datum_system`、`E_SITE_DATUM`、`fmt` 往返、Plan JSON 的 `dropped` 新增 `site datum`。证明：§5 第 1、2 条；`fmt` 两次不变；`|datum|` 恰在界上与越界各一例。不许：把绝对高程加到任何别的数上；接受没有高程系名称的值。

**BW15.2 · `terrain { tri … }` 的解析与校验** — 3–4 日 · 高档 · `[语法]` · 依赖 spec 余量（§7；RM-D206：先做 RM9.106 的删减，实测仍缺则带数字问所有者） · `done`（2026-12-12, #1482, train #1484）
内容：§3.1 的形式与四项校验、§4 的地形码、上下文词、步数计费、`fmt`、Plan JSON `dropped`（`site terrain`）、样例夹具（署名，按作者许可）。证明：样例零诊断；每个码一例并钉住 span；先计费后分配的测试；§5 第 4 条置换律；用 CLI 读 `describe --json`，不看图。不许：重新三角化；把点吸附或取整；收小数坐标或表达式；为装下样例放宽 `MAX_HEIGHT`。

**BW15.3 · 墙的地面事实** — 2–3 日 · 高档 · 依赖 BW15.2 · `done`（2026-12-12, #1488, train #1489）
内容：§3.3 的四个键与原因词、`W_TERRAIN_MISSES_PLAN`，在解析阶段计费计算。证明：§6 的车库四个数、土脊例 500/500/1000、网外例、忘换单位例；§5 第 2 条；多层平面上的楼层埋深。不许：画任何东西；从地形推出 lint 或"挡土"；网外的部分猜一个值；在 `describe()` 里做未计费的几何。

**BW15.4 · `retaining left|right` 标记** — 1.5–2 日 · 中档 · `[语法]` · RM-D205 已批准，不再等所有者 · `done`（2026-12-12, #1479, train #1480）
内容：§3.4 的子句、`describe` 的 `retaining`、`E_RETAINING_SIDE`（不加 lint，RM-D205）。证明：§5 第 1、3 条；画向与侧向的表格测试（四个方向、闭合墙、镜像组件）；消息里没有 id（`test/lint-messages-id-free.test.ts`）。不许：从地形推出这个标记；在文字或输出里写任何结构上的说法。

**BW15.5 · 土壤带** — 2–3 日 · 高档 · 依赖 BW15.4（RM-D205 已批准） · `done`（2026-12-13, #1490）
内容：§3.4 的带、`drawCost`、`bounds()`、DXF 图层与 PDF。证明：§5 第 3 条；从导出的 SVG、DXF、PDF 读回带的线段与填充；镜像例；绘图类 lint 有变化的语料逐个列出（ADR 0032）。不许：在作者写出的那一侧以外画；给土壤带加图例行（要加须所有者另行批准）；让带的任何尺寸取自地形；动别的图元。

**BW15.6 · 点高程与精确 Delaunay（停放）** — 3–4 日 · 高档 · `[语法]` · 触发见 §3.1 末 · 继续停放（RM-D208）
内容：`spot`、BigInt 谓词、字典序符号扰动、`W_TERRAIN_COCIRCULAR`、`E_TERRAIN_MIXED`。证明：矩形四角的共圆例报警告；任意点序给出同一三角网（置换律）；样例的 158 个顶点重做后，与另一个独立实现（如 CGAL）对同一点集的结果逐个三角形相同。不许：用浮点 `incircle`；让结果依赖源码顺序。

合计（不含停放的 BW15.6）约 9–13 日。

## 10. 问所有者（简短）

1. **（已答 RM-D205：批准）D25：** `retaining [left|right]` 按纯标注收（与 `load_bearing` 同样：不做结构验算，编译器不从它推出任何东西），写了侧向就画那一侧的土壤带，可以吗？不行的话，BW15.4/BW15.5 撤掉，其余照做。
2. **（已答 RM-D206：现在不抬上限）spec 余量：** 约差 242 个单位（§7）。先删能证明的重复；删不够时，抬上限还是砍掉 `retaining` 的说明？
3. **（已答 RM-D207：不印）高程标注：** 平面图上要不要另开卡画点高程（如 +1.04）？那是画出的高度，需要 RM-D188 之外的新裁定。本稿默认不画。
4. **（已答 RM-D208：继续停放）点高程形式停放**到有用户要再做（BW15.6），同意吗？
