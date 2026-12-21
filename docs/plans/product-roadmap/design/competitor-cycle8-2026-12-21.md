# 竞品调研第 8 轮吸收记录（2026-12-21）

来源证据：竞品调研第 8 轮记录（私有 growth 仓库，2026-12-21 的调研包及其量测、发现与候选队列文件）；原始评测为 PlanDL 2026-12-18《PlanDL or ArchLang》、2026-12-20《PlanDL 1.0 is JSON》，以及 `jainsanil18/floorplan-cad` v0.3.6 实测。

本文只记录核实后的源码对账、值得借鉴与应当放弃的做法，以及对应任务卡片映射；不改动 `v3.md` §3 排期。

**记录状态（2026-12-21 落地核对）。** 所有者于 2026-12-21 裁定采纳以下 6 张卡片与编号调整，以及对既有卡片 `RM3.1 后半`、`AF13` 的对标补充；未改动 `v3.md` §3 排期。

- **编号冲突与更正（已核实）：** 起草时本地 `main` 停在 `8c3fb8d95`，暂用 `RM9.338`–`RM9.343`。`origin/main` 已在 `baad873e8` 合入另一组 `RM9.338`–`RM9.343`，且开放 PR `#2018`（`docs/records-1222`）已占用 `RM9.344`–`RM9.345`。因此第 8 轮六张卡片最终定号为 **`RM9.346`–`RM9.351`**（对照：`RM9.338→RM9.346`、`RM9.339→RM9.347`、`RM9.340→RM9.348`、`RM9.341→RM9.349`、`RM9.342→RM9.350`、`RM9.343→RM9.351`）。
- **源码对账复核（已核实）：** 4 项源码结论（`src/export/dxf.ts` 已有真 `DIMENSION` / `$INSUNITS` / `A-AREA` / `AREA_BASIS_NOTE` 而 `e2e/dxf_readback.py` 尚无显式断言；`src/` 与 `packages/` 无 IFC 导出；`src/cli/commands-render.ts` 无 opt-in 多楼层合并预览开关；`src/error-catalog/furniture-checks.ts` `W_FURNITURE_OVER_WINDOW` 不报普通窗台床头靠窗）已在 `origin/main` `62f4eb5f1` 上重新核实，全部成立。

## 1.《PlanDL or ArchLang》逐项源码对账

原文用 Claude Opus 5.5 跑同一套 10×10 m 两层住宅 brief：ArchLang 耗时 234 s、花费 $1.13、输出 21,500 tokens（PlanDL 325 s、$1.46、35,500 tokens），但 ArchLang 用了 25 轮（9 次检查）对比 PlanDL 11 轮（4 次检查）。

| 原文观察 / 批评 | ArchLang 主线核查 | 归属处理 |
|---|---|---|
| 单层一图 SVG，代理被迫自装库拼图 | 确认缺口：`src/cli/commands-render.ts` 对多楼层固定逐层输出 `<stem>.L<level>.<ext>`，无 opt-in 合并预览图开关 | 新增卡片 [RM9.346](../cards.md#rm9-346) |
| 未检查床头靠窗（PlanDL 事后新增 `BED_HEAD_AT_WINDOW`） | 确认缺口：`W_FURNITURE_OVER_WINDOW` 仅查 `tall` 家具（衣柜/冰箱等）或 `sill 0` 落地窗，不查普通窗台（900 mm）前的床头 | 新增卡片 [RM9.347](../cards.md#rm9-347) |
| `score --taste` 是独立命令，代理未运行，导致未叠放卫浴（0/1）与单面采光未暴露 | 规则已有（`src/taste/criteria.ts` 含 R20 `A_WET_UNSTACKED`、R7 采光比），`PS7.5`（D20）有意将其移出写作主循环；缺的是终稿收尾阶段的按需触发引导与角房双面采光顾问评估 | 新增卡片 [RM9.348](../cards.md#rm9-348) |
| 轮数偏多（25 vs 11）与反复检查 | 按需 `context` 省下了时间和成本；但编辑-检查轮数可通过 `AF13` 内联诊断摘要进一步压缩 | 补记到既有卡片 [AF13](../cards.md#af13) |
| 表格称“door checks skipped upstairs” | 核查为覆盖率表述偏宽：`src/lint/rules/doors.ts` 仅对外门/入口门规则在无入口门的二层记 `no-entrance` skip，所有室内门规则（净宽、开启碰撞、门前净空等）均正常执行 | 无需新建功能卡 |
| 家具间隙检查（冰箱挡窗、餐椅挤门、衣柜开门） | 主线均已有（`W_FURNITURE_OVER_WINDOW`、`W_FURN_CLEAR_FRONT`、`W_FURN_CLEAR_SIDES`、`W_DOORWAY_BLOCKED`、`W_SWING_OBSTRUCTED`） | 无需新建卡 |

## 2. `floorplan-cad` CAD / IFC4 交付实测 vs ArchLang 源码对账

`floorplan-cad` v0.3.6（45+ MCP 工具）实测输出 AC1032 DXF（12 个真 `DIMENSION`、16 个 AIA 图层、5 个 `HATCH`、`$INSUNITS=4`、净面积图签）与 `IFC4 DesignTransferView`（`IfcOpenShell` 生成）。

- **ArchLang DXF 现状（源码已领先多数网页竞品）**：`src/export/dxf.ts` 已输出真 `DIMENSION` 实体（`AcDbDimension`/`AcDbAlignedDimension` + 匿名块 + `DIMSTYLE`）、`$INSUNITS=4`、`$MEASUREMENT=1`、带定义线的 `HATCH`、`A-AREA` 闭合房间 `LWPOLYLINE`（`RM9.47`）与 `AREA_BASIS_NOTE`，且 `scripts/check-dxf.ts` 已接入 `ezdxf` 回读（`e2e/dxf_check.py`、`e2e/dxf_readback.py`），版本为 `AC1015`（AutoCAD 2000）。
- **真实差距 1（DXF 显式回读断言）**：在既有 `check:dxf` 中补齐对真 `DIMENSION` 实体数量、`$INSUNITS` 与中性面积口径图签一致性的显式断言，并评估 `AC1015` 与 `AC1027+` 兼容性取舍 → 新增卡片 [RM9.349](../cards.md#rm9-349)。
- **真实差距 2（IFC4 导出空白）**：核心与 `packages/archlang-3d` 目前均无 IFC 导出，`cards.md` 仅在“等待触发（不排期）”表挂有 `IFC 下游包（archlang-3d M5）` → 新增 `parked` 卡片 [RM9.350](../cards.md#rm9-350) 明确最小 Spike 范围与停止条件。

## 3. 值得借鉴与应当放弃的做法

### 值得借鉴

1. **结构化补丁与变更工具内联诊断摘要**（来源：PlanDL 1.0 JSON Merge Patch / JSON Pointer、`floorplan-cad` 变更回包内联错误摘要）
   - 对应既有卡片：[RM3.1 后半](../cards.md#rm3-1-后半)、[AF13](../cards.md#af13)（依赖已合并 `AF14` #1995）。
   - 反例边界：绝不弃用 `.arch` 主文本语法改纯 JSON（会破坏人类可读性与 Git diff 并引入约 1.83× 格式化 token 膨胀）；也不把编辑或全量冗长诊断塞进 `compile()`。
2. **真 CAD `DIMENSION` 显式回读与中性面积口径图签**（来源：`floorplan-cad` v0.3.6）
   - 对应卡片：[RM9.349](../cards.md#rm9-349)（与既有 `RM9.47`、`RM9.272` 互补）。
   - 反例边界：绝不在图签里硬编码特定国家/地区的 FSI 或覆盖率法规公式，只写中性几何事实（单位、中线/净面积口径、比例尺）。
3. **多楼层合并预览图可选参数与按需质量复核**（来源：PlanDL《PlanDL or ArchLang》评测）
   - 对应卡片：[RM9.346](../cards.md#rm9-346)、[RM9.347](../cards.md#rm9-347)、[RM9.348](../cards.md#rm9-348)。
   - 反例边界：不把多楼层强行并入默认单层施工图；不把 `score --taste` 塞回 `compile()`/`lint()` 主循环（遵循 `PS7.5` / D20），且不突破 `spec.llm.md` 字节上限。
4. **下游 IFC4 最小交付预研（按触发条件推进）**（来源：`floorplan-cad` v0.3.6 实测）
   - 对应卡片：[RM9.350](../cards.md#rm9-350)（`parked`，仍受“等待触发”表约束）。
   - 反例边界：IFC 绝不进入零依赖纯核心 `@chanmeng666/archlang`，只放下游包（`packages/archlang-3d` 或独立导出包）。

### 应当放弃

- **非法几何静默夹值或静默放行**（反面案例：PlanDL 1.0 JSON 静默接受负坐标 P3、DrawFloor 将超限洞口/坐标静默夹值到 3.0 m / 0.4 m、OpenPlan3D 静默接受 20 m 超大门）→ 底层编译器必须继续硬报错，由 [RM9.351](../cards.md#rm9-351) 补齐跨格式回归探针。
- **改图后导出 JSON 残留缓存旧值**（反面案例：OpenPlan3D 5.0 m 改图后 DXF 更新为 40/56 m² 但 JSON 仍残留 36/60 m²）→ 由 [RM9.351](../cards.md#rm9-351) 钉死单墙改图后 `describe()` / Plan JSON / DXF / SVG 面积 100% 一致。
- **名不副实的“DWG”/带水印导出与纯栅格冒充矢量 PDF**（反面案例：FloorGen 标称 DWG 实为带 `FLOORGEN-MARK` 水印的 R12 DXF；Plan Your Layout 导出纯栅格 PDF 与 R12 UTF-8 乱码）→ 坚持真实格式命名与无水印纯净导出。

## 4. 第 8 轮候选任务映射

| 第 8 轮候选编号 | 主题 | ArchLang 落地归属 | 说明 |
|---|---|---|---|
| 第 8 轮候选 01（`CAND-2026-12-21-01`） | DXF 真标注与口径校验 / IFC4 差距 | [RM9.349](../cards.md#rm9-349)（`todo`）+ [RM9.350](../cards.md#rm9-350)（`parked`） | 经源码核实，ArchLang DXF 已有真 `DIMENSION` 与 `ezdxf` 回读；拆分为 DXF 显式断言补齐与 IFC4 下游预研两卡 |
| 第 8 轮候选 02（`CAND-2026-12-21-02`） | 多楼层合并预览开关 | [RM9.346](../cards.md#rm9-346)（`todo`） | 另从《PlanDL or ArchLang》补充 [RM9.347](../cards.md#rm9-347)（床头靠窗）与 [RM9.348](../cards.md#rm9-348)（`score --taste` 收尾引导与双面采光） |
| 第 8 轮候选 03（`CAND-2026-12-21-03`） | 负坐标、超大洞口与改图一致性回归探针 | [RM9.351](../cards.md#rm9-351)（`todo`） | 针对 PlanDL / OpenPlan3D / DrawFloor 实测缺陷建立跨格式一致性回归测试 |
| 第 8 轮候选 04（`CAND-2026-12-21-04`） | 无损 Plan JSON 与补丁诊断对标 | 既有 [RM3.1 后半](../cards.md#rm3-1-后半)、[AF13](../cards.md#af13) | 不建重复卡；在既有卡片中补充第 8 轮对标参考与反例边界 |
