# 设计核对：下游 Blender 读取方要的导出事实（RM9.414）

**状态：** 核对稿，2026-12-25，基线 `main@3b0cf19a`（1.77.0）。卡是 [RM9.414](../cards.md#rm9-414)。只核对，不改源码、语法或 Plan JSON，也不承诺做什么或何时做。文中的“没有”都用 1.77.0 的命令行重跑过。卡里给出的两处来源（gist 与 X）在写稿的会话里打不开，五个接口按卡上的转述核对，原文没有读到。

**一句话：** 五个接口里，墙图、交接、洞口区间、楼板外形和坐标都能从今天的公开输出推出；真正缺的是多层构造、窗的扇数、框深与安装间隙、和外墙外缘不一致的楼板。**最小的一步是改文档：** 写一段给读取方的说明，并改正语言参考里一句指错地方的话（§4）。

## 1. 每个接口一行

| 接口 | 结论 |
|---|---|
| 1 墙图、交接、洞口区间 | **下游可推出**（直墙、直角房间）。明写的墙：Plan JSON `walls[]` 的 `points`、`thickness`、`closed`。推导的墙：由 `rooms[].floor_polygon` 与 `walls_from_rooms` 重推。洞口的宿主墙**已有**：`describe --facts depends` 的 `hostWallId`；区间由它和 `openings[]` 的 `x`、`y`、`width` 投影得出。交接类型没有字段，由中心线推出。推法与核对在 §2、§5 |
| 2 多层构造 | **缺失**：一面墙只有一个 `thickness` 和一个 `material`（默认材料不写），楼板只有总厚 `heights.slab`，声明了坡面的屋面也没有构造层。缺的事实是每层的材料、厚度与内外顺序。例：300 mm 外墙 = 15 抹灰 + 240 砌体 + 45 保温，今天只能写 `thickness 300` |
| 3 门窗规格 | 开启方向**已有**：`hinge`、`swing`、`slide`、`door_kind`、`window_kind`。门的扇数**下游可推出**（§3）。窗的扇数、框深、安装间隙**缺失**。例：1800 mm 宽的双扇平开窗，今天只能写 `window … width 1800 casement`，说不出是两扇 |
| 4 房间与楼板分开 | 房间**已有**：`floor_polygon`（到墙中心线）；净地面边界在 `describe --facts quantities` 的 `net_floor_rings`。楼板没有对象；写了 `slab` 的楼层，**下游可推出**一块（§3）。**缺失**的是边线和外墙外缘不同的楼板。例：板边从外墙外缘退进 100 mm，今天写不出 |
| 5 稳定 id、公制 Z 轴向上 | 作者写的 `id=` **已有**，原样保留；自动 id 会重排（§3）。坐标是毫米、`y` 向下，**下游可推出** Z 轴向上（§3），不改输出 |

同一讨论里的其他项，各一行：

- **柱、梁、板、材料明细表**：不在范围内，按 [RM-D245](../rulings.md#rm-d245) 与 [RM-D300](../rulings.md#rm-d300) 留在下游。平面上的 `column` 有位置和尺寸（Plan JSON `columns[]`），不是结构构件。
- **冷桥**：没有对应裁定。它要先有多层构造，所以今天的输出也算不出。

## 2. 接口 1 的证据

§5 的脚本只读 Plan JSON 与 `describe()` 两个文件。对 `examples/two-bed.arch`（`walls from rooms`，Plan JSON 的 `walls` 是空数组），它给出 8 面墙、4 个转角、8 个 T 形、9 个洞口，其中一扇门是：

```json
{"id":"door_2","wall":"r_bed1|r_hall","from":550,"to":1450,"leaves":[[{"x":4550,"y":3600},{"x":4550,"y":2700}]]}
```

墙从 (4000,3600) 起、厚 100，所以两条洞边应在 x = 4550 与 5450、y = 3550 与 3650。图上的 DXF 在 `A-WALL-INTR` 层正好有这四个点（DXF 的 `y` 向上，所以是负数）：

```text
4550,-3550 | 4550,-3650 | 5450,-3550 | 5450,-3650
```

外圈推出 10000 × 8000、厚 300，外缘是 10300 × 8300，与 `bbox_outer` 和图上的两道总尺寸相同。

**全部示例。** 同一脚本跑过 `examples/*.arch` 的每一层，共 44 层。拿来对照的是图本身和核心的解析结果，脚本自己不读它们。

| 对照 | 结果 |
|---|---|
| 直墙且能对照的 38 层：墙的 id、点序、厚度、闭合，对 `resolvePlan()` 的 `ir.walls` | 266 / 266；脚本另列 `remodel` 的 2 面 `status demolish` 墙，Plan JSON 照列，`ir.walls` 不含 |
| 同上：每个洞口的四个洞边点，对 DXF 墙层的顶点 | 463 / 466 |
| 同上：平开门与双扇门每扇的铰链点和开启端，对 `doorLeaves()` | 155 / 155 扇门 |
| 有弧墙的 4 层（`aquarium`、`hexagon-pavilion`、`library`、`hillside-villa` 的一层） | 脚本把弧当弦，弧上的洞口对不上。Plan JSON 的点带 `arc`，事实不缺，是脚本没写 |
| 用了 `import` 的 2 张（`imports`、`museum-wings`） | 没有对照墙：检查时没有给 `resolvePlan()` 读入模块的 `World` |

466 里差的 3 个都是整段敞开的 `open between`：洞边落在相邻墙的面上，图上没有单独的顶点。它们的位置与宽度和 `resolvePlan()` 的洞口一致。交接类型没有现成的数可对，只逐点核对了上面这张图和一张五种交接都有的小图（下面）。

```arch static
wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
wall id=mid partition thickness 100 { (4000,0) (4000,6000) }
wall id=cross_w partition thickness 100 { (0,3000) (4000,3000) }
wall id=cross_e partition thickness 100 { (4000,3000) (6000,3000) }
wall id=on partition thickness 200 { (6000,3000) (7000,3000) }
```

它给出四个转角斜接，(4000,0)、(4000,6000)、(0,3000) 三个 T 形，(4000,3000) 十字，(6000,3000) 对接，(7000,3000) 端头。

**交接怎样归类。** 归类只看有几个方向从一点出去：一个是端头，两个不共线是斜接，两个共线是对接，三个里有两个共线是 T 形，四个是十字。画法见[语言参考的 Wall 一节](../../../language-reference.md#wall)。自由端停在写下的点。两面直墙转角时外边接外边、里边接里边，同厚直角时各多出半个墙厚。共线对接时两端各多出自身厚度的一半。T 形处的归属见同一文件的“DXF units and layers”。所以下游不用等核心给交接字段，也不该要求核心为回答 `describe()` 去做墙体交接（铁律）。

**脚本没处理、但数据在公开输出里的：** 弧墙；压在推导线上的明写墙（被占的线段坐标在 `describe().derived_walls[].dropped`，推导墙断成 `a|b`、`a|b~2`）；`void` 填满的洞（`describe().voids`）。

**两处容易读错：**

- Plan JSON 的 `openings[].wall` 是墙的**类别**，不是 id。`door id=d_mid on w_mid` 导出的是 `"wall":"partition"`，图里有两面隔墙时分不出是哪面。推导墙上的洞口干脆没有 `wall`。要用 `hostWallId`。
- 推导墙上的门，`hinge`、`swing` 相对一面不在文档里的墙。它的方向有写明的规则（外圈从最小 `y`、再最小 `x` 的顶点起顺时针；隔墙从 `y`、再 `x` 较小的一端起），脚本照它推，155 扇门全对。

**另外两条现成的路。** 库函数 `resolvePlan()` 的 `ir.walls` 直接给推导墙的中心线（[ADR 0031](../../../adr/0031-core-exports-for-downstream-consumers.md) 的公开导出，要 Node）。`archlang3d build plan.arch -f scene3d` 给每面墙修好交接的轮廓、每个洞口的宿主和两个洞边点；GLB 则可以直接导入 Blender。

## 3. 其余接口的证据

**“没有”是怎样查的。**

| 查什么 | 1.77.0 的输出 |
|---|---|
| `schemas/plan.schema.json` 的全部 118 个键 | 没有 layer、frame、leaf、slab、junction、rough 一类的键（`joint` 是地板缝，`swing_building` 是开启方向） |
| `describe` 开全部 `--facts`，六张图合计 254 个键 | 只有 `slab`、`hostWallId`、`hostCategory`；`layers` 是对称分析的分组，不是构造层 |
| `describe a.arch --facts walls` | `unknown --facts name "walls"`，退出码 3：[RM7.2](../cards.md#rm7-2) 没有实现 |
| 试写 `wall … layers 15 90 15`、`window … double`、`window … casement leaves 2`、`window … frame 70`、`door … rough 940`、`slab id=s { … }` | 六句都是 `E_PARSE` |

**高度有闸门。** 图里没有写任何高度时，Plan JSON 的洞口没有 `sill`、`head`，`describe()` 也没有 `heights`。读取方不该替它补数再当成图上写的。

**门扇数。** `door_kind` 不写就是 `hinged`，一扇；`double` 两扇，各半宽；`barn`、`pocket` 一扇，写了 `slide both` 是两扇；`sliding` 两块交错的门板；`glazed_sliding` 一块固定、一块移动；`bifold` 两块折叠；`garage` 是一樘分节门，节数没有。`window_kind` 只说一扇窗怎样开，不说几扇。

**毛洞。** `width` 在每种门窗上都是**结构洞口**，即墙上切开的净距（语言参考“What `width` means”），所以毛洞已有。缺的是产品比洞口小多少。同一段写明核心不建模门窗框。3D 预览的 40 × 60 mm 窗框是它自己的默认值，在 `archlang3d build --json` 的 `assumptions` 里标着 `default`，不能当作图上的事实。

**楼板。** 两层的小图写 `level 1 "Upper" height 2800 slab 250 clear 2500`，首层 `height 2900`，房间 6000 × 4000，外墙 300，带一个 `void`：

```json
"heights":{"storey_height":2800,"elevation":2900,"slab":250,"clear_height":2500,"clear_height_source":"authored", …}
"voids":[{"id":"v1","at":{"x":300,"y":300},"size":{"w":1000,"h":3000},"room":"r_u"}]
```

推法：外圈向外偏移半个墙厚，减去 `voids`，竖向从 `elevation - slab` 到 `elevation`。脚本得到 z 2650 至 2900、四角 (-150,-150) 至 (6150,4150)、一个洞，与 Scene3D 同层的 `footprint`、`slab`、`voids` 相同。这是读取方的约定，不是作者写的板边。没写 `slab` 就没有厚度；3D 预览用的 200 mm 也是默认值。Plan JSON 每层一个文件，`level`（含 `slab`、`clear`）与 `void` 不带走，但命令行会在 `dropped` 里逐条报出。

**自动 id 会重排。** 在小图里给隔墙加一扇门，原来的外门由 `door_2` 变成 `door_3`，`door_2` 改指新门；写了 `id=d_mid` 的那扇不变。要跨编辑保留 Blender 对象，就给元素写 `id=`。推导墙的名字由房间 id 组成（`r_bed1|r_hall`），房间写了 id 才稳；`#2`、`~2` 这类后缀仍随图变。

**坐标。** 毫米，原点在左上，`x` 向右，`y` 向下。换到公制、Z 轴向上、从上看与图同向：

```text
X = x / 1000    Y = -y / 1000    Z = (elevation + 本层内的高度) / 1000
```

`y` 取负会翻转环的绕向，挤出前把点序倒过来。`hinge`、`swing` 是按图面定义的，先算出铰链点和开启端再换算。GLB 是 glTF 的 Y 轴向上、单位米，由导入器换轴；本稿没有在 Blender 里实际导入。

## 4. 交所有者定

最小的一步是第 1 项，只改文档。其余三项都不做也成立。

1. **写不写一段“给读取方”的说明？**
   建议：写。放在语言参考已有的“Plan JSON 是出口”一节：坐标换算、用 `hostWallId` 找宿主墙、方向规则、交接归类、不要保存自动 id。同一节现在写着推导墙“Read them from `describe --json`'s `derived_walls`”，而那里只有名字和房间，没有几何，应一并改正。
   理由：接口 1 与 5 的事实已经公开，缺的是读法。代价：约半日，只动文档。
2. **要不要把 3drwny 的桥接记为 [RM7.2](../cards.md#rm7-2)（`describe --facts walls`）的具名读者，并提前它？**
   建议：记名，暂不提前。
   理由：RM7.2 早已接受，[RM-D179](../rulings.md#rm-d179) 记它“仍没有具名读者”，现在有了；它能省掉脚本里最长的一段。但直角的图今天推得出，按 RM-D300 还不算“缺少可验证的事实”。若对方说明自己重推不可行，再提前。
   代价：与它的前置 CRF1 合计 6 日；默认 `describe()` 不变。它的[设计稿](walls-facts.md)本来就不含交接类型，不用改。
3. **多层构造进不进语言？**
   建议：不进，由下游按 `category`、`thickness`、`material` 查自己的构造表。闭合外圈推得出哪面朝外，内外顺序有依据。
   理由：平面图只画一条墙带；只有一处讨论在要；[RM9.412](../cards.md#rm9-412) 的 C10 也把楼面构造层次记为未做，本稿结论相同。没有裁定直接管这件事：铁律 D25 只管结构属性，所以要所有者定。
   代价：不做，则每个下游各有一张表，图不能证明构造。要做，是新语法，牵涉画法、图例、DXF 和 Plan JSON；`spec.llm.md` 有 29,627 个字符，上限 30,000。
4. **窗的扇数、框深与安装间隙、独立楼板要不要各开一张卡？**
   建议：都不开。扇数是三者里最像平面事实的，等有人拿出一张因此画错的图再议。框深与间隙属于产品，核心已写明不建模门窗框。楼板等有挑板或退进的实例。
   代价：下游要自己假设这些值，并标明是假设。

## 5. 脚本

只读两个文件，不装依赖，用 Node 22 跑过。直墙、直角房间；弧墙按弦处理。多层的图每层跑一次，第三个参数写层号。

```sh
archlang compile plan.arch -f json -o plan.json
archlang describe plan.arch --facts depends --json > facts.json
node read.mjs plan.json facts.json          # 多层：node read.mjs plan.L1.json facts.json 1
```

```js
// node read.mjs <plan.json> <describe.json> [level]: reads those two files and nothing else.
import { readFileSync } from "node:fs";
const [plan, all] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, "utf8")));
const facts = all.levels?.find((l) => l.level === Number(process.argv[4])) ?? all;
const um = (v) => Math.round(v * 1000) / 1000;
const key = (p) => `${um(p.x)},${um(p.y)}`;
const segs = (w) => w.points.slice(1).map((b, i) => [w.points[i], b]).concat(w.closed ? [[w.points.at(-1), w.points[0]]] : []);
const line = ([a, b]) => { const L = Math.hypot(b.x - a.x, b.y - a.y); return { a, L, ux: (b.x - a.x) / L, uy: (b.y - a.y) / L }; };
const along = (l, t, side = 0) => ({ x: um(l.a.x + l.ux * t - l.uy * side), y: um(l.a.y + l.uy * t + l.ux * side) }); // side > 0: right of travel on the page
const foot = (l, p) => ({ t: (p.x - l.a.x) * l.ux + (p.y - l.a.y) * l.uy, off: Math.abs((p.x - l.a.x) * l.uy - (p.y - l.a.y) * l.ux) });
const byStart = (m, n) => m.a.y - n.a.y || m.a.x - n.a.x;

// 1. The walls: as written, plus those `walls from rooms` derives. Straight walls, right-angled rooms.
const walls = [...plan.walls], rule = plan.walls_from_rooms;
const pairOf = (list, name) => (list ?? []).find((c) => c.between.every((r) => name.split("|").includes(r)));
if (rule) {
  const rooms = plan.rooms.filter((r) => !rule.except?.includes(r.id)), corners = rooms.flatMap((r) => r.floor_polygon);
  const bits = new Map(); // every room edge, cut at every corner on it, with the rooms that own the bit
  for (const r of rooms)
    for (const e of segs({ points: r.floor_polygon, closed: true })) {
      const l = line(e), on = corners.map((c) => ({ c, ...foot(l, c) })).filter((q) => q.off < 1e-6 && q.t >= 0 && q.t <= l.L);
      const cut = [...new Map(on.sort((m, n) => m.t - n.t).map((q) => [key(q.c), q.c])).values()];
      for (let i = 1; i < cut.length; i++) {
        const id = [key(cut[i - 1]), key(cut[i])].sort().join(" ");
        if (!bits.has(id)) bits.set(id, { a: cut[i - 1], b: cut[i], rooms: [] });
        bits.get(id).rooms.push(r.id);
      }
    }
  const groups = new Map([["exterior", []]]); // one owner: a ring, in its rooms' direction; two: a partition
  for (const b of bits.values()) {
    const name = b.rooms.length === 1 ? "exterior" : b.rooms.join("|");
    if (name !== "exterior" && byStart({ a: b.b }, b) < 0) [b.a, b.b] = [b.b, b.a];
    groups.set(name, [...(groups.get(name) ?? []), b]);
  }
  for (const [name, list] of groups) {
    const ring = name === "exterior";
    const next = (c) => (n) => key(n.a) === key(c.b) && (ring || foot(line([c.a, c.b]), n.b).off < 1e-6);
    for (let left = list, k = 1; left.length; k++) {
      let c = left.filter((b) => !left.some((o) => next(o)(b))).sort(byStart)[0] ?? [...left].sort(byStart)[0];
      const pts = [c.a];
      for (; c; c = left.find(next(c))) { pts.push(c.b); left = left.filter((o) => o !== c); }
      if (ring) pts.pop();
      const points = pts.filter((p, i) => (!ring && (i === 0 || i === pts.length - 1)) || foot(line([pts.at(i - 1), pts[(i + 1) % pts.length]]), p).off > 1e-6);
      walls.push({ id: k > 1 ? `${name}#${k}` : name, category: ring ? name : "partition", points, closed: ring,
        thickness: ring ? rule.exterior : (pairOf(rule.between, name)?.thickness ?? rule.partition) });
    }
  }
}
const runs = walls.filter((w) => w.status !== "demolish").flatMap((w) => segs(w).map((s) => ({ w, l: line(s) })));

// 2. The junctions: every wall point, moved onto the centreline of a wall whose body it lies in.
const nodes = new Map();
for (const { w, l } of runs)
  for (const p of [along(l, 0), along(l, l.L)]) {
    const into = runs.find((o) => { const q = foot(o.l, p); return o.w !== w && q.off <= o.w.thickness / 2 && q.t > 0 && q.t < o.l.L; });
    const at = into ? along(into.l, foot(into.l, p).t) : p;
    nodes.set(key(at), at);
  }
const junctions = [...nodes.values()].map((p) => {
  const here = runs.map((o) => ({ ...o, ...foot(o.l, p) })).filter((o) => o.off < 0.01);
  const slack = Math.max(...here.filter((o) => o.t >= 0 && o.t <= o.l.L).map((o) => o.w.thickness)) / 2; // an end inside that body reaches the node
  const arms = here.flatMap(({ w, l, t }) => [
    ...(t >= -slack - 0.01 && t < l.L - slack - 0.01 ? [{ id: w.id, x: l.ux, y: l.uy }] : []),
    ...(t <= l.L + slack + 0.01 && t > slack + 0.01 ? [{ id: w.id, x: -l.ux, y: -l.uy }] : [])]);
  const ways = [...new Map(arms.map((m) => [`${um(m.x) + 0},${um(m.y) + 0}`, m])).values()]; // two walls on one line are one way
  const through = ways.some((m) => ways.some((n) => m.x * n.x + m.y * n.y < -1 + 1e-9));
  const kind = [, "end", through ? "butt" : "mitre", through ? "tee" : "other", "cross"][ways.length] ?? "other";
  return { at: p, kind, walls: [...new Set(arms.map((m) => m.id))] };
});

// 3. The openings: [from, to] along the host from its first point, and each swinging leaf [hinge, open tip].
const host = new Map(facts.depends.elements.map((e) => [e.id, e.hostWallId]));
const openings = plan.openings.map((o) => {
  let run = 0, best = { off: Infinity };
  for (const { w, l } of runs.filter((r) => r.w.id === host.get(o.id))) {
    const { t, off } = foot(l, o);
    if (t >= 0 && t <= l.L && off < best.off) best = { off, w, l, t, run };
    run += l.L;
  }
  const { w, l, t } = best, half = o.width / 2;
  if (!w) return { id: o.id, wall: null };
  const side = o.swing === "out" ? -1 : 1, kind = o.door_kind ?? "hinged";
  const leaf = (at, size) => [along(l, at), along(l, at, side * size)];
  const leaves = o.kind !== "door" ? undefined : kind === "double" ? [leaf(t - half, half), leaf(t + half, half)]
    : kind === "hinged" ? [leaf(o.hinge === "right" ? t + half : t - half, o.width)] : undefined;
  return { id: o.id, wall: w.id, from: um(best.run + t - half), to: um(best.run + t + half), leaves };
});
for (const o of facts.openings.filter((o) => host.get(o.id) && !plan.openings.some((p) => p.id === o.id))) {
  const { w, l } = runs.find((r) => r.w.id === host.get(o.id)); // `open between`: the clear span, or `width` in its middle
  const inset = (p) => Math.max(0, ...runs.filter((r) => r.w !== w && foot(r.l, p).off < 0.01 && foot(r.l, p).t >= -0.01 && foot(r.l, p).t <= r.l.L + 0.01 && Math.abs(r.l.ux * l.ux + r.l.uy * l.uy) < 0.01).map((r) => r.w.thickness / 2));
  const mid = (inset(l.a) + l.L - inset(along(l, l.L))) / 2;
  openings.push({ id: o.id, wall: w.id, from: um(mid - o.width / 2), to: um(mid + o.width / 2) });
}

// 4. The slab under this storey: the shell's outer face, less the voids. Only where the plan writes `slab`.
const shell = walls.find((w) => w.category === "exterior" && w.closed), h = facts.heights;
const turn = shell && Math.sign(segs(shell).reduce((sum, [a, b]) => sum + a.x * b.y - b.x * a.y, 0)); // 1: clockwise on the page, so outside is the left of travel
const slab = h?.slab && shell && { z: [h.elevation - h.slab, h.elevation],
  holes: (facts.voids ?? []).map((v) => v.polygon ?? { ...v.at, ...v.size }),
  outline: segs(shell).map((s, i, e) => {
    const m = line(e.at(i - 1)), n = line(s), k = turn * (shell.thickness / 2) * Math.tan(Math.atan2(m.ux * n.uy - m.uy * n.ux, m.ux * n.ux + m.uy * n.uy) / 2);
    return along(n, -k, -turn * shell.thickness / 2); }) };
console.log(JSON.stringify({ walls, junctions, openings, slab }));
```
