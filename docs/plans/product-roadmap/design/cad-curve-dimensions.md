# CAD 半径和直径的类型与编辑

[RM9.370](../cards.md#rm9-370) 接着 [tsdraft 的曲线实验](tsdraft.md#curve-probe) 核对[图书馆](../../../../examples/library.arch)。**原件的半径和直径都能量回，两个对象都是旋转线性尺寸。** 在隔离副本里改成原生半径和直径后，ezdxf 能分别认出并修改它们。但把量值各加 1 mm 再重生成，图块仍写着 `R8000`、`φ16000`。只有把文字覆写改成 `<>`，这个读取器才画出新读数。

## 重放

在仓库根目录用现有开发环境和 [CAD 回读环境](../../../../e2e/requirements.txt)。实测为 ArchLang `63aee0b12`，Linux，Node 24.22.3，Python 3.12.14，ezdxf 1.4.5。下例用 POSIX shell，`python3` 指向装有该读取器的解释器。每次选一个尚不存在的目录。

```sh
out=../curve-samples
node --import tsx scripts/cad-curve-dimensions/samples.mjs "$out"
python3 -I scripts/cad-curve-dimensions/readback.py "$out"
npm run cli -- compile examples/library.arch -f dxf -o "$out/cli.dxf" --json
cmp "$out/cli.dxf" "$out/library-original.dxf"
```

- [制样与组码检查](../../../../scripts/cad-curve-dimensions/samples.mjs) 只编译下列六稿，均为隐式单层、无导入，默认平面。保留每份 `.arch` 和四份 AC1015，源稿和文件的 SHA-256、目标点、句柄、类型位、子类与覆写见 `records.json`。原件按 CLI 的 `toDxf(scene, { roomAreas: true })` 导出，另核默认 `toDxf(scene)` 的所有模型空间尺寸记录完全相同。图书馆和转角稿的 CLI 原件各自与脚本逐字节相同。
- [编辑与重开](../../../../scripts/cad-curve-dimensions/readback.py) 先验文件摘要，再用 `readfile` 直接读。六对原件与原生副本的独立 `audit` 均为 0 错误、0 修复，另读的 `recover` 为 0 错误。编辑只从直接读到的对象出发。原件保留，三次另存与逐实体读数见 `edits/` 和 `edits/readback.json`。脚本只用于本组小样，每份输入 DXF 小于 1 MB。
- 图书馆的源稿、原件、原生副本摘要前 12 位依次为 `eadc8bfe259d`、`8076e02b02e5`、`d4846d2d9243`。本次独立核对不依赖 [RM9.349](../cards.md#rm9-349) 尚待补充的共用断言，未运行整套 CAD 检查。

## 从曲线找到对象

图书馆同时开 `dims auto all` 和两条手写曲线尺寸。模型空间有 68 个 `DIMENSION`，两个目标各匹配一次。以下取 DXF 坐标，向右、向上为正，单位 mm（`$INSUNITS=4`）。先按源稿算出有序端点，允许写出误差小于 0.0002 mm，再在同一份文件内按句柄追踪。两条都在 `A-ANNO-DIMS`。

| 源稿 | 量取的两点 | 句柄与组码 2 | 组码 1 与块内 TEXT |
|---|---|---|---|
| `dim radius w_drum segment 0` | (25000, −16000) → (32155.4175, −12422.2912) | `6CD`、`*D1` | `R8000` |
| `dim diameter r_reading` | (17000, −16000) → (33000, −16000) | `6CE`、`*D2` | `\U+03C616000`，解码为 φ16000 |

第一段弧的两根半径方向为 (1, 0)、(3/5, 4/5)。取角平分线方向 (2, 1)/√5，从圆心走 8000 mm 到弧中点。直径取圆房间水平两端，跨过同一圆心。每个匿名块有三条 LINE 和一条 TEXT。

| 对象 | 组码 70 | 低三位 | AcDbDimension 后的子类 | ezdxf 量回 mm |
|---|---:|---:|---|---:|
| 原件半径 | 160 | 0 | AcDbAlignedDimension、AcDbRotatedDimension | 7999.999991 |
| 原件直径 | 160 | 0 | AcDbAlignedDimension、AcDbRotatedDimension | 16000 |
| 原生副本半径 | 164 | 4 | AcDbRadialDimension | 7999.999991 |
| 原生副本直径 | 163 | 3 | AcDbDiametricDimension | 16000 |

[写出器](../../../../src/export/dxf.ts) 把两条都写成线性尺寸。原件按组码 13、14 和方向 50 量取。副本把起终点改放在 10、15，组码 40 为 0，按[组码定义](https://help.autodesk.com/cloudhelp/2024/ENU/AutoCAD-DXF/files/GUID-EDD54EAC-A339-4EBA-AEA6-EC8066505E2B.htm)换子类和类型位。保留 32（专用块）、128（指定文字位置）、文字及整段 BLOCKS。这样两份输入画着同一组线和字，可以单独检查对象类型。

每稿另从原生副本做两份故障样本。`revert4` 只将半径的 164 改回 160，`revert3` 只将直径的 163 改回 160。各自只差一行，原生子类仍在。组码检查和 ezdxf 读数比对都只报被改的那一条，共 12 次。这里拒绝的是类型冲突，ezdxf 本身能打开这些文件。反例不送去重生成。

## 改完后还显示什么

下表依次记录 ezdxf 对图书馆的三次编辑。第一次只沿量取方向把第二个定义点外移 1 mm，第二次只改覆写，第三次把覆写设为 `<>` 使用量值。每次都调用 `Dimension.render()`，跟随组码 2 找到新块的 MTEXT，另存、关闭文件并按句柄重读，再做下一次编辑。每行两数按半径、直径排列。量值列按 0.01 mm 显示。

| 步骤 | 量值 mm | 原件路径的块文字 | 原生路径的块文字 | 当前块 |
|---|---|---|---|---|
| 移动定义点 | 8001、16001 | R8000、φ16000 | R8000、φ16000 | `*D69`、`*D70` |
| 输入新文字 | 8001、16001 | Rev 6CD、Rev 6CE | Rev 6CD、Rev 6CE | `*D71`、`*D72` |
| 使用量值 | 8001、16001 | 8001、16001 | R8001、`%%c16001` | `*D73`、`*D74` |

重开后各步的类型、量值、覆写、当前块和块内文字均与保存前相同。`%%c` 是读到的 CAD 控制码，未核屏幕字形。这里只移动尺寸自己的定义点，没有移动墙或圆，也没有验证自动关联。

### 隔离稿

五份合成稿均在实例 `a` 中手写开口半圆墙 `w` 的半径和圆房间 `c` 的直径，不开自动尺寸。实例外另画两条直线，量值 8000、16000，覆写与图书馆相同。两条直线在原件及原生副本都保持类型 0。转角稿还让两条曲线文字完全不带 R 和 φ。

| 稿 | 原始半径、直径 mm | 加 1 mm 并重生成后保留的覆写 | 原生副本改用量值后的块文字 |
|---|---|---|---|
| `plain` | 8000、16000 | R8000、φ16000 | R8001、`%%c16001` |
| `mirror`，`mirror x`，直径从右往左 | 8000、16000 | R8000、φ16000 | R8001、`%%c16001` |
| `turn`，顺时针 90°，直径竖直 | 8000、16000 | Arc A、Span B | R8001、`%%c16001` |
| `fraction` | 8000.25、16000.5 | R8000.25、φ16000.5 | R8001、`%%c16002` |
| `feet`，半径写 `10ft6in` | 3200、6400 | R3200、φ6400 | R3201、`%%c6401` |

非整值一行实际量回 8001.25、16001.5 mm，当前样式显示整毫米，恰为半毫米的直径向上取整。英制字面量按[语言规则](../../../language-reference.md)由 3200.4 舍入到 3200 mm，六稿的文件单位都是 mm。

另用 ezdxf 构造独立的 `edits/inches.dxf`，保持 AC1015，设 `$INSUNITS=1`。原生尺寸量回 12.5、25 in，即 317.5、635 mm。各加 **1 in** 重开后量回 13.5、26 in，仍显示 R12.5、D25。改用量值后该样式写 R14、`%%c26`。这一份只检验读取器的英寸处理，ArchLang 没有输出这份文件。

## 读取器记录

按[现有 CAD 流程](../../../testing.md)分开记录识别、编辑、重生成与重开。未测表示这次没有对应实测。

| 读取器及实测版本 | 识别 | 编辑 | 重生成 | 保存重开 |
|---|---|---|---|---|
| 仓库[组码读取器](../../../../test/helpers/dxf.ts)，Node 24.22.3 | 六对均分出 0、4、3，识别两类回退 | 未测 | 未测 | 未测 |
| ezdxf 1.4.5 | 六对与组码相符，另读英寸样本 | 定义点、覆写均可改 | 见上表 | 三步均保留 |
| GDAL/OGR 3.10.3，DXF 默认读取 | 图书馆四份每个目标都展开为三条线和一个文字点，未取得尺寸类型 | 未测 | 未测 | 未测 |
| FreeCAD 1.0.0，`freecadcmd` | 图书馆、plain 各两份导入均报错，无法判定类型 | 未测 | 未测 | 未测 |
| LibreCAD | 未测 | 未测 | 未测 | 未测 |
| ODA File Converter | 未测 | 未测 | 未测 | 未测 |
| AutoCAD Core Console | 未测 | 未测 | 未测 | 未测 |
| DWG TrueView | 未测 | 未测 | 未测 | 未测 |
| AutoCAD | 未测 | 未测 | 未测 | 未测 |
| Autodesk Viewer | 未测 | 未测 | 未测 | 未测 |

可选复核只用已安装的工具。GDAL 用下行，对 `native`、`revert4`、`revert3` 换文件名再读。句柄仅适用于上表这次输出。

```sh
ogrinfo -ro -q "$out/library-original.dxf" entities -where "EntityHandle IN ('6CD','6CE')"
```

FreeCAD 逐份在新文档上运行 `Import.readDXF`。四份都出现文字编码提示及 `RuntimeError`（`_import … returned a result with an exception set`）。同一进程读独立英寸样本没有抛错。未定位原因，无法据此判断原生子类的兼容性。可把以下片段存为临时脚本，在同一终端运行 `SAMPLES="$out" freecadcmd probe.py`。

```python
from collections import Counter
import os
from pathlib import Path
import FreeCAD as App
import Import

base = Path(os.environ["SAMPLES"]).resolve()
print("FreeCAD", App.Version()[:3])
for filename in ("library-original", "library-native", "plain-original", "plain-native", "edits/inches"):
    doc = App.newDocument("Probe")
    try:
        Import.readDXF(str(base / (filename + ".dxf")))
        doc.recompute()
        print(filename, Counter(o.TypeId for o in doc.Objects))
    except Exception as exc:
        print(filename, type(exc).__name__, str(exc))
    App.closeDocument(doc.Name)
```

## 是否另开写出变更

**建议暂不开。** 没有找到具名接收方需要在指定 CAD 中继续编辑这两类尺寸的记录。[#343](https://github.com/ChanMeng666/archlang/issues/343) 提到 DXF 导出，未给出这样的编辑任务。当前证据还显示，单换类型会留下过期数字，直接清掉覆写又会丢失定制文字或显示精度。等有接收方给出软件版本、需要改的对象和应保留的文字，再用同一对文件在该软件内验证编辑、重生成和重开，兼容性通过后再评估写出变更。
