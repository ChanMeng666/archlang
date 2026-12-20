# RM8.14 材质与明暗

主干 `71772438c` 与 [本轮代码](https://github.com/ChanMeng666/archlang/commit/e9facf3ab7550e90a63d5fb878e4e92892aafd88)。本分支只提供对照图和测量记录。实现分支不含这些文件。

## 同视角对照

左为主干，右为本轮。上排亮主题，下排暗主题。同一组实体三角形、相机、画幅，分别使用旧的逐面法线和新的逐角点法线。代码直接从 Mesh3D 和 T0 壳体进行 CPU 光栅化，采用各版本的颜色、半球光、主光、补光、Lambert 反射与 NeutralToneMapping。正交静帧用于看材质和转角。透明排序、接触阴影、描边和接缝处理与浏览器可能有差异。此处未复现时间轴，也未生成站点资产或关键帧。

### 沙发扶手与坐垫的过渡

![沙发扶手与坐垫的过渡](sofa.png)

### 椅座的布与椅框的木

![椅座的布与椅框的木](dining.png)

### 面盆口沿和龙头

![面盆口沿和龙头](basin.png)

### Two Storey 一层的墙、地板和厨房

![Two Storey 一层的墙、地板和厨房](two.png)

### Garden Cottage 的地面、围栏和树冠

![Garden Cottage 的地面、围栏和树冠](site.png)

### Laneway House 一层

![Laneway House 一层](lane.png)

### 衣柜的顶板倒角和门缝

![衣柜的顶板倒角和门缝](wardrobe.png)

### 扶手椅

![扶手椅](chair.png)

### 床头、枕头和床尾毯

![床头、枕头和床尾毯](bed.png)

### 水槽内壁和石材台面

![水槽内壁和石材台面](sink.png)

### 台面前沿的接缝

![台面前沿的接缝](counter.png)

### 座便器底座和按钮

![座便器底座和按钮](wc.png)

### 浴缸内壁与边缘

![浴缸内壁与边缘](tub.png)

### Row Houses 一层的重复家具与室外树冠

![Row Houses 一层的重复家具与室外树冠](street.png)

## 光照和对比

单位方向为向上、向西、向东。用 sRGB 解码后的线性漫反射色乘以辐照度并除以 π，按 Rec.709 计算 Y。每格左数是映射前的亮度比，右数是通过 Three.js 的 NeutralToneMapping 后、输出转 sRGB 前的比值。前三行取 16 种材质的最小值，材质行分别取三个朝向中较亮面与较暗面之比的最小值。两列的最小值独立计算。最后一行只作补充观察。

| 比较 | 亮 · 主干 | 亮 · 新 | 暗 · 主干 | 暗 · 新 |
|---|---|---|---|---|
| 向上 ÷ 主光侧 | 1.269 / 1.069 | 1.492 / 1.272 | 1.275 / 1.311 | 1.498 / 1.555 |
| 主光侧 ÷ 背光侧 | 1.594 / 1.418 | 1.517 / 1.567 | 1.585 / 1.636 | 1.510 / 1.528 |
| 向上 ÷ 背光侧 | 2.034 / 1.517 | 2.276 / 1.993 | 2.034 / 2.188 | 2.273 / 2.424 |
| slot.wood 与 slot.fabric | 1.486 / 1.540 | 2.217 / 2.487 | 1.192 / 1.227 | 1.690 / 1.872 |
| slot.wood 与 slot.cushion | 1.155 / 1.170 | 1.432 / 1.491 | 1.100 / 1.116 | 1.263 / 1.313 |
| slot.fabric 与 slot.wood_dark | 2.287 / 2.685 | 1.527 / 1.533 | 1.469 / 1.608 | 1.335 / 1.468 |
| slot.cushion 与 slot.wood_dark | 3.936 / 4.836 | 2.366 / 2.861 | 1.929 / 2.202 | 1.787 / 2.093 |
| slot.ceramic 与 slot.metal | 2.053 / 1.532 | 3.464 / 3.181 | 1.488 / 1.556 | 2.453 / 2.737 |
| kind.wall 与 floor.timber | 1.803 / 1.414 | 1.538 / 1.357 | 1.889 / 1.639 | 2.200 / 1.766 |
| kind.wall 与 floor.tile | 1.158 / 1.031 | 1.508 / 1.295 | 2.628 / 2.773 | 2.291 / 2.121 |
| kind.wall 与 floor.neutral | 1.140 / 1.055 | 1.438 / 1.231 | 2.639 / 2.789 | 2.336 / 2.039 |
| floor.timber 与 site.lawn | 1.154 / 1.141 | 1.380 / 1.380 | 1.092 / 1.060 | 1.229 / 1.074 |
| floor.timber 与 site.paving | 1.370 / 1.372 | 1.639 / 1.664 | 1.211 / 1.285 | 1.392 / 1.524 |
| floor.tile 与 site.paving | 2.135 / 1.882 | 1.669 / 1.744 | 1.684 / 1.924 | 1.448 / 1.646 |
| floor.neutral 与 site.lawn | 1.829 / 1.529 | 1.479 / 1.521 | 1.524 / 1.684 | 1.305 / 1.240 |
| floor.neutral 与 site.paving | 2.169 / 1.840 | 1.754 / 1.835 | 1.691 / 1.933 | 1.478 / 1.687 |
| site.lawn 与 fence.picket | 1.991 / 1.588 | 1.990 / 1.837 | 1.628 / 1.820 | 1.617 / 1.709 |
| site.lawn 与 fence.post | 3.433 / 4.183 | 3.433 / 4.338 | 2.191 / 3.435 | 2.174 / 3.352 |
| site.paving 与 fence.picket | 2.360 / 1.911 | 2.359 / 2.216 | 1.806 / 2.089 | 1.832 / 2.196 |
| site.paving 与 fence.post | 2.896 / 3.477 | 2.896 / 3.596 | 1.976 / 2.992 | 1.919 / 2.766 |
| site.driveway 与 fence.panel | 1.645 / 1.725 | 1.645 / 1.745 | 1.357 / 1.508 | 1.340 / 1.195 |
| site.lawn 与 fence.panel | 1.008 / 1.009 | 1.008 / 1.009 | 1.012 / 1.017 | 1.017 / 1.025 |

草坪与木板围栏同向时亮度接近。实景中地面朝上、围栏竖直，朝上的草坪对主光侧木板的亮暗主题比值分别为 1.509 / 1.579 和 1.527 / 1.894。朝上木地板对草坪为 1.381 / 1.380 和 1.229 / 1.313。

## 颜色

十六进制 sRGB，光照前。楼面按饰面着色。暗主题无单列颜色的 opening 用家具回退色。室外表包括各地面分色、场地色和围栏。阳台栏杆与 post 共用颜色。

| 输入 | 亮 · 主干 | 亮 · 新 | 暗 · 主干 | 暗 · 新 |
|---|---|---|---|---|
| viewer.edge | #8f877c | #817b73 | #cfe3f5 | #90b0c8 |
| viewer.cap | #8f877d | #777169 | #cfe3f5 | #b7d3e6 |
| viewer.background | #f7f5f0 | #f7f5f0 | #0f2235 | #0f2235 |
| viewer.ground | #e2ddd3 | #e2ddd3 | #16293d | #16293d |
| kind.slab | #bdb6ab | #bdb6ab | #20384f | #20384f |
| kind.column | #e6e1d8 | #e6e1d8 | #3b5b78 | #3b5b78 |
| kind.wall | #f2f0eb | #f5f2eb | #2e4d6a | #2e4d6a |
| kind.door | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 |
| kind.window:frame | #55534f | #55534f | #5d86a8 | #5d86a8 |
| kind.window:glass | #bcd6e0 | #bcd6e0 | #86c5ee | #86c5ee |
| kind.door:frame | #55534f | #55534f | #5d86a8 | #5d86a8 |
| kind.door:glass | #bcd6e0 | #bcd6e0 | #86c5ee | #86c5ee |
| kind.window:reveal | #55534f | #55534f | #5d86a8 | #5d86a8 |
| kind.window:sill | #d8d4cc | #d8d4cc | #7aa6c9 | #7aa6c9 |
| kind.window:board | #c6a785 | #c6a785 | #7aa6c9 | #7aa6c9 |
| kind.opening:lining | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 |
| kind.opening:casing | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 |
| kind.opening | #e6e1d8 | #e6e1d8 | #3f6a8f | #3f6a8f |
| kind.furniture | #d6cec1 | #d6cec1 | #3f6a8f | #3f6a8f |
| kind.roof | #9c958a | #9c958a | #14283c | #14283c |
| kind.wall:demolish | #c8553d | #c8553d | #e07a5f | #e07a5f |
| kind.stair | #c6a785 | #c6a785 | #5d86a8 | #5d86a8 |
| kind.stair:rail | #7b5b44 | #7b5b44 | #3b5b78 | #3b5b78 |
| slot.wood | #c6a785 | #c6a785 | #75828b | #908f89 |
| slot.wood_dark | #7b5b44 | #7b5b44 | #576471 | #636162 |
| slot.fabric | #968f85 | #617d7b | #62798b | #537583 |
| slot.cushion | #bfb7ab | #809794 | #72899a | #668592 |
| slot.linen | #f3efe7 | #faf4e7 | #879fb2 | #afbdc4 |
| slot.wool | #a7ac98 | #a7ac98 | #698493 | #7d9294 |
| slot.ceramic | #f6f4f0 | #f2f7f8 | #88a1b6 | #aabfce |
| slot.stone | #d8d4cc | #d8d4cc | #7c94a7 | #9baab4 |
| slot.metal | #aeb2b4 | #818f99 | #6b879e | #678095 |
| slot.glass | #c9dee6 | #c9dee6 | #7698b2 | #92b0c3 |
| slot.appliance | #dcdcd8 | #dcdcd8 | #7e98ac | #9daebb |
| slot.screen | #2e3033 | #2e3033 | #38536a | #354758 |
| slot.paint | #a9b1a2 | #a9b1a2 | #698697 | #7f959a |
| slot.rubber | #3b3b3b | #3b3b3b | #3d576d | #3d4e5d |
| slot.foliage | #8c9b78 | #8c9b78 | #5e7e86 | #6d8781 |
| slot.bark | #6f5b49 | #6f5b49 | #526473 | #5c6165 |
| slot.soil | #5f4b3b | #5f4b3b | #4c5e6d | #52575d |
| slot.water | #a3c6d0 | #a3c6d0 | #678fa9 | #7ba1b6 |
| floor.timber | #cdb596 | #dec4a4 | #626667 | #646e79 |
| floor.tile | #e3e1db | #bccdd1 | #6b7883 | #56728b |
| floor.neutral | #e8e2d7 | #d2cec4 | #6d7881 | #5f7286 |
| floor.carpeting | #a7ac98 | #a7ac98 | #536368 | #4e6574 |
| floor.stone | #d8d4cc | #d8d4cc | #67737d | #617589 |
| floor.deck | #c6a785 | #c6a785 | #5f6160 | #5a636c |
| floor.paving | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d |
| floor.concrete | #c9c5be | #c9c5be | #616d77 | #5b6f83 |
| site.lawn | #99b76f | #99b76f | #4d6758 | #486964 |
| site.planting | #8c9b78 | #8c9b78 | #485c5b | #435e67 |
| site.paving | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d |
| site.deck | #c6a785 | #c6a785 | #5f6160 | #5a636c |
| site.gravel | #cbc3b4 | #cbc3b4 | #616c73 | #5c6e7f |
| site.water | #699fc3 | #699fc3 | #3a5e79 | #355f85 |
| site.driveway | #8c8984 | #8c8984 | #485560 | #43576c |
| site.patio | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d |
| site.balcony | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d |
| site.sand | #dcc9a3 | #dcc9a3 | #686e6c | #637078 |
| site.soil | #5f4b3b | #5f4b3b | #363c43 | #313e4f |
| fence.picket | #eeebe4 | #eeebe4 | #6f7c86 | #6a7e92 |
| fence.panel | #c6a785 | #c6a785 | #5f6160 | #5a636c |
| fence.post | #7b5b44 | #7b5b44 | #414246 | #3c4452 |
| kind.floor 混色基色 | — | — | #1b3248 | #12355c |

## 18 件固定样本

| 家族 | 毫米 | 三角形数 | 上限 | 丢孔 |
|---|---|---:|---:|---:|
| sofa | 2000 × 900 | 484 | 1128 | 0 |
| armchair | 900 × 850 | 332 | 760 | 0 |
| chair | 450 × 500 | 732 | 1304 | 0 |
| table | 1600 × 900 | 452 | 824 | 0 |
| desk | 1400 × 700 | 392 | 704 | 0 |
| bench | 1200 × 400 | 152 | 224 | 0 |
| bed | 1500 × 2000 | 656 | 1280 | 0 |
| wardrobe | 1800 × 600 | 472 | 688 | 0 |
| loveseat | 1500 × 850 | 408 | 944 | 0 |
| sofa_l | 2600 × 1600 | 884 | 1640 | 0 |
| wc | 400 × 700 | 716 | 1176 | 0 |
| bathtub | 1700 × 700 | 504 | 1072 | 0 |
| dishwasher | 600 × 600 | 204 | 368 | 0 |
| basin | 600 × 450 | 360 | 784 | 0 |
| counter | 600 × 600 | 128 | 216 | 0 |
| kitchen_sink | 800 × 600 | 664 | 1288 | 0 |
| stove | 600 × 600 | 848 | 1656 | 0 |
| shower | 900 × 900 | 440 | 624 | 0 |

## 62 份示例

每行的主干与新 Scene3D、Mesh3D 都逐字节相同。V-SCH-01、V-GEO-02、V-GLTF-01、V-GLTF-02 通过。每份 GLB 均零错误、零警告。最后一列为导出后加回节点平移、与原始整数坐标逐角点比较得到的最大单轴误差。法线误差为长度与 1 之差的绝对值。

| 源文件 | 三角形 | 主干 GLB 字节 | 新 GLB 字节 | 法线最大误差 | 坐标误差 µm |
|---|---:|---:|---:|---:|---:|
| accessible.arch | 4044 | 76300 | 163804 | 5.5936e-07 | 0.20981 |
| aquarium.arch | 9496 | 180144 | 314932 | 6.6254e-07 | 1.90454 |
| attached.arch | 1968 | 48120 | 93904 | 5.4224e-07 | 0.20981 |
| bungalow.arch | 10612 | 220288 | 394040 | 6.3697e-07 | 0.46539 |
| classroom-block.arch | 26016 | 440848 | 285444 | 6.3697e-07 | 0.91553 |
| clinic.arch | 15776 | 354100 | 460932 | 6.3697e-07 | 0.91553 |
| corner-cafe.arch | 24768 | 412504 | 378188 | 6.9598e-07 | 0.46539 |
| courtyard-family.arch | 33220 | 604624 | 1138732 | 6.6073e-07 | 0.91553 |
| courtyard-house.arch | 17920 | 369248 | 579720 | 6.3697e-07 | 0.91553 |
| furnished-flat.arch | 24344 | 427364 | 856500 | 6.3697e-07 | 0.45776 |
| gallery-l.arch | 3176 | 62612 | 106416 | 6.2611e-07 | 0.47278 |
| garden-house.arch | 37496 | 643556 | 1155780 | 6.3716e-07 | 0.93677 |
| garden-loft.arch | 8396 | 159916 | 324328 | 6.3697e-07 | 0.22888 |
| hexagon-pavilion.arch | 7060 | 138120 | 218536 | 6.1895e-07 | 0.45776 |
| hillside-villa.arch | 36996 | 718028 | 1148964 | 6.3697e-07 | 0.46875 |
| imports.arch | 2672 | 55164 | 108764 | 6.0475e-07 | 0.11444 |
| knob-flat.arch | 5492 | 113596 | 224180 | 6.3697e-07 | 0.22888 |
| laneway-house.arch | 8700 | 167056 | 334440 | 6.3697e-07 | 0.22888 |
| library.arch | 35564 | 661668 | 690696 | 6.9878e-07 | 1.85400 |
| materials.arch | 7844 | 166120 | 317052 | 6.3697e-07 | 0.70190 |
| museum-wing.arch | 1400 | 45748 | 66408 | 6.0026e-07 | 0.76294 |
| museum-wings.arch | 3692 | 115704 | 164888 | 6.0026e-07 | 1.83105 |
| museum.arch | 18832 | 373376 | 426948 | 6.9878e-07 | 3.35693 |
| one-room.arch | 428 | 15412 | 27712 | 0 | 0.11444 |
| parametric.arch | 3232 | 72628 | 92380 | 5.4224e-07 | 0.45776 |
| practice-office.arch | 12232 | 262152 | 389604 | 6.3697e-07 | 0.91553 |
| relational.arch | 7196 | 143000 | 282740 | 6.3697e-07 | 0.38147 |
| remodel.arch | 10280 | 205384 | 402048 | 6.3697e-07 | 0.45776 |
| sheet-notes.arch | 1196 | 39660 | 69256 | 0 | 0.38147 |
| showcase/cafe-bakery.arch | 49376 | 809000 | 842040 | 6.3697e-07 | 0.45776 |
| showcase/city-apartment.arch | 33968 | 576768 | 1158016 | 7.0496e-07 | 0.47321 |
| showcase/courtyard-home.arch | 62612 | 1056116 | 1759240 | 7.0496e-07 | 0.94885 |
| showcase/drafting-sheets.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.blueprint.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.dark.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.materials.arch | 38184 | 668640 | 1144276 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.mono.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.presentation.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.rendered.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.theme-from.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/drafting-sheets.theme-override.arch | 38184 | 668780 | 1144476 | 6.442e-07 | 0.94604 |
| showcase/ferry-terminal.arch | 74508 | 1306104 | 1541876 | 7.6272e-07 | 1.86719 |
| showcase/first-room.arch | 3216 | 58364 | 109620 | 6.3797e-07 | 0.19073 |
| showcase/garden-cottage.arch | 49376 | 831504 | 1458380 | 6.8962e-07 | 0.93164 |
| showcase/garden-courtyard.arch | 28912 | 510600 | 989224 | 6.3797e-07 | 0.91553 |
| showcase/health-centre.arch | 71540 | 1219940 | 1137136 | 6.442e-07 | 1.52588 |
| showcase/kit-of-parts.arch | 29780 | 515712 | 898588 | 6.9598e-07 | 0.46088 |
| showcase/kit-of-parts.inline.arch | 29780 | 515712 | 898588 | 6.9598e-07 | 0.46088 |
| showcase/library-pavilion.arch | 90168 | 1503640 | 1427752 | 7.0496e-07 | 0.95361 |
| showcase/renovation.arch | 23788 | 426804 | 737720 | 6.3697e-07 | 0.47528 |
| showcase/riverside-house.arch | 51584 | 929916 | 1527580 | 6.442e-07 | 0.76294 |
| showcase/row-houses.arch | 94464 | 1716264 | 1573968 | 6.3697e-07 | 0.91553 |
| showcase/studio-office.arch | 36152 | 661828 | 983312 | 6.9598e-07 | 0.91553 |
| studio.arch | 6088 | 123624 | 247644 | 6.3697e-07 | 0.22888 |
| terrace-row.arch | 27980 | 575320 | 632984 | 6.3697e-07 | 0.91553 |
| themed.arch | 3392 | 67492 | 141228 | 6.2111e-07 | 0.14877 |
| tiny-house.arch | 6568 | 138204 | 277088 | 6.4734e-07 | 0.22888 |
| townhouse.arch | 17176 | 341732 | 589064 | 6.3697e-07 | 0.45776 |
| transit-hall.arch | 22392 | 471464 | 481180 | 6.3697e-07 | 3.35693 |
| turning-stair.arch | 1964 | 58360 | 108848 | 1.6174e-07 | 0.38147 |
| two-bed.arch | 9596 | 185260 | 360736 | 6.3697e-07 | 0.45776 |
| two-storey.arch | 8048 | 170060 | 336840 | 6.3697e-07 | 0.38147 |

## 站点内容哈希预检

只对内存中的 GLB 计算站点的固定生成器哈希。主干写出器和主干调色表套用现有网格时，24 条均与清单旧值一致。新值供本地重生成时核对。每行都新增法线、折痕顶点与共享缓冲，并使用新建筑色。家具出现时按节点平移。

| 方案 | 清单与主干写出器 | 新写出器 |
|---|---|---|
| studio | `4cdd4bc1dc38aab7bcb31c3da0ede25938cf3a9d6488d4d32f0ca06dc6a8be05` | `26d1c5b484084482a26f8e97e2cb12351d2a6a6c40164515ea0981234e03504e` |
| furnished-flat | `5d11e87f7b7db95d07212aa747afb8d5760c96df1c4912bedf79e59289513ec8` | `7dc637aa2dfbddc83ae8faec748e2ce971f38fb20d256be60b0aa10dc91dce44` |
| laneway-house | `474d945295d26e02f67395a4dd98295f5dc3883d3790e05d2053f5b920202f3d` | `f02f0ddb0e34c61ea1755cf0399bd8c104f063bee482f0811046e1905f60153b` |
| knob-flat | `f20405169daa66bbbf25dfcafd0ec0b6f6281798592f50adec9e59d0666589f6` | `d5a50cd4d001935dcddb2fc0f1a29eb838e1128e694cb02ec2e1034330aeebae` |
| two-storey | `dada0d1adde8525f958837d079ee32947b790c882551ac13f4165b3d69d8f86d` | `59c79a941599c42245cfe510a5237754c021b436e2fe7230d960f63ba3009e9b` |
| turning-stair | `297ee4a4789d0e38d572f953727ed228740ae0e9a9523007d783b5a95701c26c` | `b11ecb3e6fb7064b2d5f59a38d6186a3375e86428aa41b151dc255f39f689ec2` |
| bungalow | `ecd7b1abb560dc91fa1e8ef9997ddd5b19b5a5ac22e324bc2fbe49666536acc6` | `81f501e224fbc1388b6f947da01200696503125bd13fc74f792300c72350b54e` |
| courtyard-house | `7048b13e10d0c5f16ce8d8ab78b5de217122649978ba76cb7e36f4af87ca4bd3` | `2abc691270a5c5fcc47f2a0e65edbff8f6afc2805c835f338343934a3458d96e` |
| hillside-villa | `e16264118ae8b5101f2309ff14322f87eeb52220a8bcca5d79c32a6759f1320f` | `d7a0879dec766d5dbf4ba41914ae92755d83d1e99d210269df9e0be292052508` |
| corner-cafe | `b726ca6700c6455d1f4f189aa6504f8c1e44e9b1162c578b7a2a4d260304db8d` | `86b5188a87c9afbedd32b40eeed69caf9204202640bc4a6d6345425238718ac5` |
| library | `b79fd1b5ace39d7b83efb2eab33415403aaf0a06b23dd4f1350970f2a9a9a8cb` | `6b0ff0edb016c8c2bcb6f34ae48146b92ab8792262d49d152695371d6b1b5cfa` |
| riverside-house | `17ba7eddcb433fbf6dd1e8c9b3d884b2cbc278b33eb32c79b4ef182856af494c` | `0dc40435cb4e1c5a7a4beb7929d06a4a1fb635ab60fc11184d89f190037ceabf` |
| city-apartment | `49e4779e83136c1c9d887a002f6671f9602be8034b558baeb9b7df956a83eed0` | `033a6d7900883abef1d72157edd843f880c6e76caba1668f6556ee6dcaec82c9` |
| courtyard-home | `476bc52b01ce248747f66773cba88b9ee3603dd86b4a0b6189a22a60d342e7c1` | `a700fd03504a829b79b2ce5ad03d1ad42d630046de1db0ac98c4ee37739c2e90` |
| garden-cottage | `aa80560a94a323bb913be43ee615e99add5baec85815b29b5ea6d96719e28775` | `5cc168eba332a70aed7d1322e65a212d43b74505410764ca13ba09809db94c1e` |
| studio-office | `85998448833dd10163b9e6330ab149fc804e34c94557d81f66e9e933115e40c8` | `cb06d2074e3bb340a863d4bf48359318e9dc6fbdbb5edb63f795ece66c428ef3` |
| cafe-bakery | `6aeb9798fe296e093168c269b478ef261acbceead1b83542d9991e7d7dffb1ac` | `0ac1204a30b3a4e9e73984d61d237015564ea5abba322bd7864583a0403722de` |
| health-centre | `7f0ab3f1cf41e60f508b1d039ab17280dd915282614550297a9e5225bce06aca` | `8b461cb4bea7b1e57d74f1066e161c50439d93b68477ec265c267bd282c5758e` |
| row-houses | `447ac1dd3238a1f13828aa0614e9aa57e8cee1a300caa7fcbf239b699fc51177` | `6252843ccc7ab70224c12672f63f7ed56af7a6137425ec1f870923c6bf5ddb9d` |
| renovation | `47a6efe5f503d57ecae88064eab27d870521622a869f46cdcec95f394ce29365` | `c699570ca731cf1cbd9e0a315767b948a1c158f8fa35d699af1954454da29c32` |
| drafting-sheets | `ee898f58ed211237a25c83c724cdee01de9af905653b9cea3dc6c43d73777cfd` | `27aa61d21ccc6bd1fcd20cc33fcfd4ee58a07a13f6820002dcae61259f847173` |
| kit-of-parts | `eefc7af01d710655c33a0b4c214234bf5cf9b9d87cecab995a377c5152bf8452` | `05d32c15ec214530d8511a6c25448a0dc42203ba5e217b179f26ebedb28ed77e` |
| first-room | `3f880e831497bbf06b1f2304c2a0a269fa355e9ca58af17baaa760962232ff96` | `8cd4abc5a9e098f84b9867587681e390353f666dfcb74f265257216a9c0ec140` |
| library-pavilion | `66d2b6b45f0ca30244261b94dc850b891304c65076d50ca0c291f38d0542cc7d` | `ea0008539c1dd2783a5f602bd9bf621d15b81b98a3a6dd8267414c764ccdf615` |
