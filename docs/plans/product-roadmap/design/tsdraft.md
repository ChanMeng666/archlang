# tsdraft 的十二项借鉴与可复现实验

[RM-D378](../rulings.md#rm-d378) 将此次研究纳入规划。顺序只维护在 [v3 §3](../v3.md#drafting-delivery)，状态和硬前置只读[卡头](../cards.md)。下面的优先级表示这一组内出错的代价，P0 影响交出图纸后能否正确量取和修改，P1 影响核查效率，P2 需要宿主验证。覆盖范围限二维制图和交付。保留声明式原稿、确定性编译和零运行时依赖。

## 逐项对照

| 编号 | 能力 | 优先级 | 处理与责任卡 | 为什么 |
|---|---|---|---|---|
| 1 | 等价曲线标注去重 | P0 | 新增 [RM9.367](../cards.md#rm9-367) | 同一标注可在 CAD 选中两次。AL7 处理重复开关，未覆盖手写与自动两种来源。 |
| 2 | 改墙后复核尺寸端点 | P0 | 新增 [RM9.368](../cards.md#rm9-368) | 现有数值与投影检查缺少改前归属。仅用距离会同时误报、漏报。 |
| 3 | 独立读回与跨格式对账 | P0 | 补充 [RM9.349](../cards.md#rm9-349)、[RM9.351](../cards.md#rm9-351)、[RM9.218](../cards.md#rm9-218) | 真尺寸计数、改门、隔墙改稿已有卡。补同口径比较、精度和故障注入。 |
| 4 | 可编辑性与损失说明 | P0 | 新增 [RM9.369](../cards.md#rm9-369)、补充 [RM9.272](../cards.md#rm9-272) | 房间环已有余项。接收方还需要逐类核对尺寸、图块、图注和恢复办法。 |
| 5 | 原生半径和直径 | P1 | 新增 [RM9.370](../cards.md#rm9-370) | 实体数正确仍可能只是线性尺寸加覆写文字。先试原生类型。 |
| 6 | 按纸面距离复核文字 | P1 | 新增 [RM9.371](../cards.md#rm9-371) | AL2a、AL2c 的碰撞检查不能直接回答纸上还剩多大间隙。 |
| 7 | 有限次引线避让 | P1 | 补充 [RM9.201](../cards.md#rm9-201)、[RM9.85](../cards.md#rm9-85) | 净高线已缺标签。先试自动布局，自由引线语法独立。 |
| 8 | 从问题回到局部和源码 | P1 | 补充 [RM9.356](../cards.md#rm9-356)、[RM9.357](../cards.md#rm9-357) | 检查面板已有依赖和取景卡。补稿件身份、坐标变换与失效测试。 |
| 9 | 洞口跨视图一致 | P1 | 新增 [RM9.372](../cards.md#rm9-372) | DS13 有立面，RM9.219 验灯具绑定。缺同一扇窗在三种产物的量回。 |
| 10 | 目录与跨页落点 | P2 | 新增 [RM9.373](../cards.md#rm9-373) | DS19 的装订仍暂停。单独验证宿主链接能否命中对象。 |
| 11 | 事务所制图约定 | P2 | 新增 [RM9.374](../cards.md#rm9-374) | AF76、AF78 给出隔离边界。两套接收方约定能否复用仍需外部试验。 |
| 12 | 空白区放置建议 | P2 | 新增 [RM9.375](../cards.md#rm9-375) | 引线避让不解决整块图例。先验证空白候选能否经真实边界复核。 |

### 开工与交回

先在当前主线的隔离工作树复现。逐项保留源稿、依赖摘要、开关、层和实例、生成文件、独立预期与实际差异。接收端列明工具、版本、未修复原件、单位和不能核查的部分。每项至少有一个刻意破坏的反例与一个合法近似例。基线已修复时交回归证明。若必须扩语法、改导出默认值或抬预算，先交最小差异与原因，按原有门槛单独处理。不要把历史快照或竞品实现当作测试预期的唯一来源。

2026-12-21 取样用 ArchLang `c0fd7e12f` 和 [tsdraft 固定提交](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/README.md)。核对路线图时基线为 `f17c7f262`。对 38 份顶层示例默认视图独立检查，35 份含尺寸，共 928 个模型空间尺寸。另有 12 份合成输入和 3 组各 4 种开关。未遍历所有视图、字体和真实 CAD。内部证据归档在同级仓库 `archlang-lab/plans/product-roadmap/evidence/2026-12-21-tsdraft/`，竞品记录在 `archcanvas-growth/research/2026-12-21-tsdraft/`。以下复现不依赖这两个仓库。

<a id="curve-probe"></a>
## 1、5　同位置、不同句柄

```text
plan "Same circle" {
  units mm
  paper A3 landscape
  scale 1:50
  dims auto overall
  room id=r circle at (4000,4000) radius 3000 label "Pavilion"
  dim diameter r
}
```

用库和 CLI 分别导出。保留原稿、只去掉手写曲线标注、只去掉自动标注、两者都去掉。普通直线尺寸保持原样。SVG 逐一比较文字和位置，DXF 独立读取模型空间端点、角度、覆写、文字位置、句柄和匿名块。四种开关下每组目标数量均为 2、1、1、0。两种入口的 12 份 DXF 分别字节相同。

| 原稿 | 重叠目标及当次句柄 | 原稿与仅自动的全部尺寸数 |
|---|---|---|
| [图书馆](../../../../examples/library.arch) | R8000 6DB/80E，φ16000 6DC/80F | 70 → 68 |
| [展亭](../../../../examples/hexagon-pavilion.arch) | φ6000 148/1A8 | 7 → 6 |

句柄只在单文件内有效。另一问题是上述曲线标注的组码 70 为 160，低三位为 0，实际是旋转线性尺寸。用 [tsdraft 写出器](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/src/dxf-r2018.ts) 的合成圆作对照，ezdxf 1.4.5 读得半径类型 4、量值 8000 和直径类型 3、量值 16000。按 [DXF 组码定义](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-EDD54EAC-A339-4EBA-AEA6-EC8066505E2B.htm) 独立检查类型与覆盖文字。类型正确仍需另验编辑和重生成。

<a id="wall-probe"></a>
## 2、8　缩短墙后，尺寸还在量哪里

```text
plan "Witness" {
  units mm
  paper A3 landscape
  scale 1:50
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  dim (4100,-100)->(-100,-100) offset 500
}
```

只改墙的 4000 为 3400，再把尺寸的 4100 改为 3500。外角净变化为 600 mm，原尺寸仍按原坐标给出正确算术值 4200，现有墙外沿只有 3600。对照 [tsdraft 端点检查](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/src/inspect-dimensions.ts)。用墙的中心线作合法反例，再让无关线穿过旧外角作漏判反例。模型空间 DXF 点 (4100,100) 对应此稿 (4100,−100)。嵌套实例和视口须先逆变换。只有同稿、同层、同实例和同一依赖快照才能跳到源码和局部。切换视图或重新编译后重验。定位卡可用既有检查项独立完成。

<a id="area-probe"></a>
## 3、4　两个房间，四种传递

```text
plan "Partition" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto all
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  wall id=divider partition thickness 100 { (4500,0) (4500,8000) }
  room id=left at (0,0) size 4500x8000 label "Living" uses living
  room id=right at (4500,0) size 7500x8000 label "Study" uses office
  door id=entry at (2000,8000) width 900 wall shell
  door id=inner at (4500,4000) width 800 wall divider
  window at (2000,0) width 1500 wall shell
  window at (8000,0) width 1500 wall shell
}
```

T2 只把隔墙、两间房的公共边和内门从 4500 移到 5000，右房宽改为 7000。开 `roomAreas: true`。独立量闭环，按 mm² 除以 1,000,000。直边可用鞋带公式，弧边须另算，不能把弦当成弧。

| 同一房间比较的量 | T1 左、右（m²） | T2 左、右（m²） |
|---|---|---|
| `describe` 的 `area_m2`、Plan JSON 的 `rooms[].area` 与 DXF 的 `A-AREA` 轮廓 | 36、60 | 40、56 |
| `net_area_m2` | 33.93、57.33 | 37.83、53.43 |
| SVG 和 DXF 房间文字按当前显示精度 | 33.9、57.3 | 37.8、53.4 |

总面积不变，逐房才能发现旧数据。两种面积分别断言，图注说明其口径。核对回退时也要核来源。以同一 T1 场景交给 `toDxf`，按真尺寸数、房间环数、面积说明记录原件与副本。

| 传递 | 尺寸 | 环 | 说明 |
|---|---|---|---|
| 原始 Scene | 18 | 2 | 有 |
| 对象展开 | 0 | 0 | 有 |
| structuredClone | 0 | 0 | 无 |
| JSON 往返 | 0 | 0 | 无 |

以上为观察值。目标是让人知道还能编辑什么及怎样恢复。若副本仍有视觉线条，不能计入可编辑实体。tsdraft 能读该 AC1015 样本却拒绝空编辑写回，自生成的 AC1032 对照空编辑字节相同，旧摘要被拒。另测英文文字 DWG 自读通过，居中中文样本被字宽检查拒绝。由此在接收端分开记录可读、可编辑、保真、未测。未安排格式升级或 DWG 开发。

<a id="paper-probe"></a>
## 6、7、11、12　从模型换到纸面

以同一 35 mm 间隙除以出图比例分母。23 张有图幅的默认视图中，5 张产生 36 个文字压线候选，其中 `courtyard-house` 占 25 个。先用真实字形、遮罩、笔宽及允许穿越逐处归类。再用上面的 T1 给左房加一处复核标记，逐步缩小移动范围直到无解。参考[引线放置](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/src/place-callouts.ts)，先放候选少的对象，最后复核全部。纸上距离、事务所偏好和实际遮挡分别报告。用于筛空白的低分辨率网格可能漏掉细线，不能单凭格子为空决定落点。

## 9、10　跨视图配对先于跳转

[Copperleaf 样例](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/examples/copperleaf/README.md) 按锁文件隔离构建后，ezdxf 和 PyMuPDF 1.28.0 读到 29 个布局、66 个非主视口、29 页、29 个书签和 1,282 个有目标页的链接。[构建脚本](https://github.com/Surfside-Software/tsdraft/blob/3ee424c92feea4ae6f087b2ea9f2052ef6772069/examples/copperleaf/build.mjs) 针对四个方向和 21 个洞口核查。未验证每个链接的落点或重新计算工程输入。缩小到 T1 的两扇 1500 mm 窗，补显式且唯一的标识，只把一个改成 1600。对平面、可见立面和门窗表按稿件与对象独立量回，再测页序与目标框。若只有汇总行，先记录缺少单窗对应的事实。页码与纸面链接由宿主负责。
