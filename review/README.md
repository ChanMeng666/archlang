# RM8.14 材质与明暗 · 第 1 轮修订

[本轮代码](https://github.com/ChanMeng666/archlang/commit/df76a2485f252938ab98a661f4276b33d6bcf26f)。两组图都以同一组 Mesh3D 三角形和相同相机做 CPU 投影。左右是改动前后，上下是亮暗主题。材质颜色、三盏灯和逐角点法线直接取自对应版本，主干使用逐面法线。使用 Lambert 和 NeutralToneMapping。透明排序、接触阴影、描边和接缝处理可能与浏览器不同。这里只对照静态画面，站点和浏览器产物留给本地窗口。

## 评审初稿 e9facf3ab 与本轮

冰箱两个门面的 12 个角点与床头板的 6 个角点均取自实际绘制缓冲。轻微残差保留圆角的连续明暗。

| 面板 | 最大偏角旧 → 新 | 亮主题线性最大 ÷ 最小 | 暗主题线性最大 ÷ 最小 |
|---|---:|---:|---:|
| 冰箱 600 × 600 | 5.626352° → 0.060051° | 1.157743 → 1.001563 | 1.157440 → 1.001560 |
| 床 1500 × 2000 | 5.625525° → 0.144800° | 1.317281 → 1.007080 | 1.317566 → 1.007086 |

### 冰箱两扇门

![冰箱两扇门](r1-fridge.png)

### 床头板单件

![床头板单件](r1-panel.png)

### 整床

![整床](r1-bed.png)

### Two Storey 一层

![Two Storey 一层](r1-two.png)

### Laneway House 一层

![Laneway House 一层](r1-lane.png)

### Garden Cottage 一层

![Garden Cottage 一层](r1-site.png)

### 沙发圆角

![沙发圆角](r1-sofa.png)

## 主干 71772438c 与本轮

### 冰箱两扇门

![冰箱两扇门](fridge.png)

### 床头板单件

![床头板单件](panel.png)

### 床头、枕头和床尾毯

![床头、枕头和床尾毯](bed.png)

### Two Storey 一层的墙、地板和厨房

![Two Storey 一层的墙、地板和厨房](two.png)

### Laneway House 一层

![Laneway House 一层](lane.png)

### Garden Cottage 的地面、围栏和树冠

![Garden Cottage 的地面、围栏和树冠](site.png)

### 沙发扶手与坐垫的过渡

![沙发扶手与坐垫的过渡](sofa.png)

### 椅座的布与椅框的木

![椅座的布与椅框的木](dining.png)

### 面盆口沿和龙头

![面盆口沿和龙头](basin.png)

### 衣柜的顶板倒角和门缝

![衣柜的顶板倒角和门缝](wardrobe.png)

### 扶手椅

![扶手椅](chair.png)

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

## 亮度比

每格为映射前 / NeutralToneMapping 后的比值（在线性空间计算 Rec.709 Y）。前五行在 16 种材质中取最小值。材质行对向上、西、东、南的同朝向比较，各取较亮 ÷ 较暗的最小值。映射前后分别求最小值。最后四行是额外比较，其中最后两行是 outdoor.test.ts 锁定的例外。

| 比较 | 亮 · 主干 | 亮 · 初稿 | 亮 · 本轮 | 暗 · 主干 | 暗 · 初稿 | 暗 · 本轮 |
|---|---|---|---|---|---|---|
| 向上 ÷ 西 | 1.269 / 1.069 | 1.492 / 1.272 | 1.492 / 1.192 | 1.275 / 1.311 | 1.498 / 1.555 | 1.498 / 1.555 |
| 西 ÷ 东 | 1.594 / 1.418 | 1.517 / 1.567 | 1.517 / 1.561 | 1.585 / 1.636 | 1.510 / 1.528 | 1.510 / 1.528 |
| 西 ÷ 南 | 1.462 / 1.293 | 1.610 / 1.669 | 1.610 / 1.661 | 1.459 / 1.510 | 1.607 / 1.652 | 1.607 / 1.652 |
| 向上 ÷ 东 | 2.034 / 1.517 | 2.276 / 1.993 | 2.276 / 1.861 | 2.034 / 2.188 | 2.273 / 2.424 | 2.273 / 2.424 |
| 向上 ÷ 南 | 1.859 / 1.383 | 2.408 / 2.123 | 2.408 / 1.981 | 1.865 / 2.019 | 2.413 / 2.620 | 2.413 / 2.620 |
| slot.wood 与 slot.fabric | 1.486 / 1.540 | 2.217 / 2.487 | 2.217 / 2.487 | 1.192 / 1.227 | 1.690 / 1.872 | 1.690 / 1.872 |
| slot.wood 与 slot.cushion | 1.155 / 1.170 | 1.432 / 1.491 | 1.432 / 1.491 | 1.100 / 1.116 | 1.263 / 1.313 | 1.263 / 1.313 |
| slot.fabric 与 slot.wood_dark | 2.287 / 2.685 | 1.527 / 1.467 | 1.527 / 1.467 | 1.469 / 1.608 | 1.335 / 1.468 | 1.335 / 1.468 |
| slot.cushion 与 slot.wood_dark | 3.936 / 4.836 | 2.366 / 2.760 | 2.366 / 2.760 | 1.929 / 2.202 | 1.787 / 2.093 | 1.787 / 2.093 |
| slot.ceramic 与 slot.metal | 2.053 / 1.532 | 3.464 / 3.181 | 3.464 / 3.181 | 1.488 / 1.556 | 2.453 / 2.737 | 2.453 / 2.737 |
| kind.wall 与 floor.timber | 1.803 / 1.414 | 1.538 / 1.357 | 1.909 / 1.546 | 1.889 / 1.639 | 2.200 / 1.718 | 2.211 / 1.705 |
| kind.wall 与 floor.tile | 1.158 / 1.031 | 1.508 / 1.295 | 1.465 / 1.163 | 2.628 / 2.773 | 2.291 / 2.100 | 3.168 / 3.193 |
| kind.wall 与 floor.neutral | 1.140 / 1.055 | 1.438 / 1.231 | 1.589 / 1.267 | 2.639 / 2.789 | 2.336 / 2.003 | 2.611 / 2.346 |
| floor.timber 与 site.lawn | 1.154 / 1.141 | 1.380 / 1.380 | 1.228 / 1.246 | 1.092 / 1.060 | 1.229 / 1.049 | 1.235 / 1.041 |
| floor.timber 与 site.paving | 1.370 / 1.372 | 1.639 / 1.664 | 1.458 / 1.503 | 1.211 / 1.285 | 1.392 / 1.514 | 1.399 / 1.503 |
| floor.tile 与 site.paving | 2.135 / 1.882 | 1.669 / 1.744 | 1.902 / 1.999 | 1.684 / 1.924 | 1.448 / 1.646 | 2.005 / 2.447 |
| floor.neutral 与 site.lawn | 1.829 / 1.529 | 1.479 / 1.521 | 1.479 / 1.521 | 1.524 / 1.684 | 1.305 / 1.223 | 1.459 / 1.432 |
| floor.neutral 与 site.paving | 2.169 / 1.840 | 1.754 / 1.835 | 1.754 / 1.835 | 1.691 / 1.933 | 1.478 / 1.687 | 1.652 / 1.938 |
| site.lawn 与 fence.picket | 1.991 / 1.588 | 1.990 / 1.837 | 1.990 / 1.837 | 1.628 / 1.820 | 1.617 / 1.687 | 1.617 / 1.687 |
| site.lawn 与 fence.post | 3.433 / 4.183 | 3.433 / 4.338 | 3.433 / 4.338 | 2.191 / 3.435 | 2.174 / 3.352 | 2.174 / 3.352 |
| site.paving 与 fence.picket | 2.360 / 1.911 | 2.359 / 2.216 | 2.359 / 2.216 | 1.806 / 2.089 | 1.832 / 2.196 | 1.832 / 2.196 |
| site.paving 与 fence.post | 2.896 / 3.477 | 2.896 / 3.596 | 2.896 / 3.596 | 1.976 / 2.992 | 1.919 / 2.766 | 1.919 / 2.766 |
| site.driveway 与 fence.panel | 1.645 / 1.725 | 1.645 / 1.745 | 1.645 / 1.745 | 1.357 / 1.508 | 1.340 / 1.174 | 1.340 / 1.174 |
| floor.timber 与 floor.tile | 1.557 / 1.372 | 1.018 / 1.020 | 1.303 / 1.330 | 1.389 / 1.497 | 1.039 / 1.052 | 1.433 / 1.554 |
| floor.timber 与 floor.neutral | 1.582 / 1.341 | 1.069 / 1.076 | 1.202 / 1.221 | 1.395 / 1.504 | 1.061 / 1.079 | 1.179 / 1.231 |
| floor.tile 与 floor.neutral | 1.015 / 1.009 | 1.049 / 1.052 | 1.084 / 1.089 | 1.004 / 1.005 | 1.020 / 1.025 | 1.213 / 1.263 |
| floor.tile 与 site.water | 2.374 / 2.110 | 1.857 / 1.961 | 2.114 / 2.248 | 1.770 / 1.833 | 1.493 / 1.242 | 2.064 / 1.889 |
| site.lawn 与 fence.panel | 1.008 / 1.009 | 1.008 / 1.009 | 1.008 / 1.009 | 1.012 / 1.017 | 1.017 / 1.025 | 1.017 / 1.025 |
| site.paving 与 fence.panel | 1.174 / 1.189 | 1.174 / 1.193 | 1.174 / 1.193 | 1.095 / 1.129 | 1.112 / 1.038 | 1.112 / 1.038 |

## 完整颜色表

十六进制 sRGB。楼面按饰面着色。暗主题无单独颜色的 opening 回退到家具色。阳台栏杆共用 post 色。室外基础表没有改动。

| 输入 | 亮 · 主干 | 亮 · 初稿 | 亮 · 本轮 | 暗 · 主干 | 暗 · 初稿 | 暗 · 本轮 |
|---|---|---|---|---|---|---|
| viewer.edge | #8f877c | #817b73 | #817b73 | #cfe3f5 | #90b0c8 | #90b0c8 |
| viewer.cap | #8f877d | #777169 | #777169 | #cfe3f5 | #b7d3e6 | #b7d3e6 |
| viewer.background | #f7f5f0 | #f7f5f0 | #f7f5f0 | #0f2235 | #0f2235 | #0f2235 |
| viewer.ground | #e2ddd3 | #e2ddd3 | #e2ddd3 | #16293d | #16293d | #16293d |
| kind.slab | #bdb6ab | #bdb6ab | #bdb6ab | #20384f | #20384f | #20384f |
| kind.column | #e6e1d8 | #e6e1d8 | #e6e1d8 | #3b5b78 | #3b5b78 | #3b5b78 |
| kind.wall | #f2f0eb | #f5f2eb | #fffdf8 | #2e4d6a | #2e4d6a | #2e4d6a |
| kind.door | #c2a27e | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 | #7aa6c9 |
| kind.window:frame | #55534f | #55534f | #55534f | #5d86a8 | #5d86a8 | #5d86a8 |
| kind.window:glass | #bcd6e0 | #bcd6e0 | #bcd6e0 | #86c5ee | #86c5ee | #86c5ee |
| kind.door:frame | #55534f | #55534f | #55534f | #5d86a8 | #5d86a8 | #5d86a8 |
| kind.door:glass | #bcd6e0 | #bcd6e0 | #bcd6e0 | #86c5ee | #86c5ee | #86c5ee |
| kind.window:reveal | #55534f | #55534f | #55534f | #5d86a8 | #5d86a8 | #5d86a8 |
| kind.window:sill | #d8d4cc | #d8d4cc | #d8d4cc | #7aa6c9 | #7aa6c9 | #7aa6c9 |
| kind.window:board | #c6a785 | #c6a785 | #c6a785 | #7aa6c9 | #7aa6c9 | #7aa6c9 |
| kind.opening:lining | #c2a27e | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 | #7aa6c9 |
| kind.opening:casing | #c2a27e | #c2a27e | #c2a27e | #7aa6c9 | #7aa6c9 | #7aa6c9 |
| kind.opening | #e6e1d8 | #e6e1d8 | #e6e1d8 | #3f6a8f | #3f6a8f | #3f6a8f |
| kind.furniture | #d6cec1 | #d6cec1 | #d6cec1 | #3f6a8f | #3f6a8f | #3f6a8f |
| kind.roof | #9c958a | #9c958a | #9c958a | #14283c | #14283c | #14283c |
| kind.wall:demolish | #c8553d | #c8553d | #c8553d | #e07a5f | #e07a5f | #e07a5f |
| kind.stair | #c6a785 | #c6a785 | #c6a785 | #5d86a8 | #5d86a8 | #5d86a8 |
| kind.stair:rail | #7b5b44 | #7b5b44 | #7b5b44 | #3b5b78 | #3b5b78 | #3b5b78 |
| slot.wood | #c6a785 | #c6a785 | #c6a785 | #75828b | #908f89 | #908f89 |
| slot.wood_dark | #7b5b44 | #7b5b44 | #7b5b44 | #576471 | #636162 | #636162 |
| slot.fabric | #968f85 | #617d7b | #617d7b | #62798b | #537583 | #537583 |
| slot.cushion | #bfb7ab | #809794 | #809794 | #72899a | #668592 | #668592 |
| slot.linen | #f3efe7 | #faf4e7 | #faf4e7 | #879fb2 | #afbdc4 | #afbdc4 |
| slot.wool | #a7ac98 | #a7ac98 | #a7ac98 | #698493 | #7d9294 | #7d9294 |
| slot.ceramic | #f6f4f0 | #f2f7f8 | #f2f7f8 | #88a1b6 | #aabfce | #aabfce |
| slot.stone | #d8d4cc | #d8d4cc | #d8d4cc | #7c94a7 | #9baab4 | #9baab4 |
| slot.metal | #aeb2b4 | #818f99 | #818f99 | #6b879e | #678095 | #678095 |
| slot.glass | #c9dee6 | #c9dee6 | #c9dee6 | #7698b2 | #92b0c3 | #92b0c3 |
| slot.appliance | #dcdcd8 | #dcdcd8 | #dcdcd8 | #7e98ac | #9daebb | #9daebb |
| slot.screen | #2e3033 | #2e3033 | #2e3033 | #38536a | #354758 | #354758 |
| slot.paint | #a9b1a2 | #a9b1a2 | #a9b1a2 | #698697 | #7f959a | #7f959a |
| slot.rubber | #3b3b3b | #3b3b3b | #3b3b3b | #3d576d | #3d4e5d | #3d4e5d |
| slot.foliage | #8c9b78 | #8c9b78 | #8c9b78 | #5e7e86 | #6d8781 | #6d8781 |
| slot.bark | #6f5b49 | #6f5b49 | #6f5b49 | #526473 | #5c6165 | #5c6165 |
| slot.soil | #5f4b3b | #5f4b3b | #5f4b3b | #4c5e6d | #52575d | #52575d |
| slot.water | #a3c6d0 | #a3c6d0 | #a3c6d0 | #678fa9 | #7ba1b6 | #7ba1b6 |
| floor.timber | #cdb596 | #dec4a4 | #d7b995 | #626667 | #646e79 | #676e75 |
| floor.tile | #e3e1db | #bccdd1 | #d5d6d6 | #6b7883 | #56728b | #818181 |
| floor.neutral | #e8e2d7 | #d2cec4 | #d2cec4 | #6d7881 | #5f7286 | #66788a |
| floor.carpeting | #a7ac98 | #a7ac98 | #a7ac98 | #536368 | #4e6574 | #4e6574 |
| floor.stone | #d8d4cc | #d8d4cc | #d8d4cc | #67737d | #617589 | #617589 |
| floor.deck | #c6a785 | #c6a785 | #c6a785 | #5f6160 | #5a636c | #5a636c |
| floor.paving | #ab9f87 | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d | #4f5f6d |
| floor.concrete | #c9c5be | #c9c5be | #c9c5be | #616d77 | #5b6f83 | #5b6f83 |
| site.lawn | #99b76f | #99b76f | #99b76f | #4d6758 | #486964 | #486964 |
| site.planting | #8c9b78 | #8c9b78 | #8c9b78 | #485c5b | #435e67 | #435e67 |
| site.paving | #ab9f87 | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d | #4f5f6d |
| site.deck | #c6a785 | #c6a785 | #c6a785 | #5f6160 | #5a636c | #5a636c |
| site.gravel | #cbc3b4 | #cbc3b4 | #cbc3b4 | #616c73 | #5c6e7f | #5c6e7f |
| site.water | #699fc3 | #699fc3 | #699fc3 | #3a5e79 | #355f85 | #355f85 |
| site.driveway | #8c8984 | #8c8984 | #8c8984 | #485560 | #43576c | #43576c |
| site.patio | #ab9f87 | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d | #4f5f6d |
| site.balcony | #ab9f87 | #ab9f87 | #ab9f87 | #555e61 | #4f5f6d | #4f5f6d |
| site.sand | #dcc9a3 | #dcc9a3 | #dcc9a3 | #686e6c | #637078 | #637078 |
| site.soil | #5f4b3b | #5f4b3b | #5f4b3b | #363c43 | #313e4f | #313e4f |
| fence.picket | #eeebe4 | #eeebe4 | #eeebe4 | #6f7c86 | #6a7e92 | #6a7e92 |
| fence.panel | #c6a785 | #c6a785 | #c6a785 | #5f6160 | #5a636c | #5a636c |
| fence.post | #7b5b44 | #7b5b44 | #7b5b44 | #414246 | #3c4452 | #3c4452 |
| kind.floor | – | – | – | #1b3248 | #12355c | #12355c |

## 重用缓冲的必要性

在相同写出器和网格上分别关闭两种压缩手段，单位为字节。世界坐标等于 POSITION 加上节点平移。最后一列逐字节复现代码分支的输出。

| 方案 | 都不用 | 仅共享 accessor | 仅平移 | 两者并用 |
|---|---:|---:|---:|---:|
| showcase_row-houses | 4020068 | 2364832 | 4022892 | 1573964 |
| showcase_courtyard-home | 2515800 | 1974888 | 2516400 | 1759236 |
| laneway-house | 382916 | 335768 | 383068 | 334436 |
| two-storey | 397968 | 338280 | 398012 | 336836 |

## 固定样本

| 家族 | 毫米 | 三角形 | 上限 | 丢孔 |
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
| accessible.arch | 4044 | 76300 | 163800 | 6.0361e-07 | 0.20981 |
| aquarium.arch | 9496 | 180144 | 314928 | 6.4761e-07 | 1.90454 |
| attached.arch | 1968 | 48120 | 93900 | 5.4383e-07 | 0.20981 |
| bungalow.arch | 10612 | 220288 | 394036 | 5.9153e-07 | 0.46539 |
| classroom-block.arch | 26016 | 440848 | 285440 | 5.9153e-07 | 0.91553 |
| clinic.arch | 15776 | 354100 | 460928 | 5.9153e-07 | 0.91553 |
| corner-cafe.arch | 24768 | 412504 | 378184 | 6.4359e-07 | 0.46539 |
| courtyard-family.arch | 33220 | 604624 | 1138728 | 6.1781e-07 | 0.91553 |
| courtyard-house.arch | 17920 | 369248 | 579716 | 6.6262e-07 | 0.91553 |
| furnished-flat.arch | 24344 | 427364 | 856496 | 6.2149e-07 | 0.45776 |
| gallery-l.arch | 3176 | 62612 | 106408 | 6.3594e-07 | 0.47278 |
| garden-house.arch | 37496 | 643556 | 1155776 | 6.4662e-07 | 0.93677 |
| garden-loft.arch | 8396 | 159916 | 324324 | 5.9153e-07 | 0.22888 |
| hexagon-pavilion.arch | 7060 | 138120 | 218532 | 6.24e-07 | 0.45776 |
| hillside-villa.arch | 36996 | 718028 | 1148960 | 6.5616e-07 | 0.46875 |
| imports.arch | 2672 | 55164 | 108760 | 5.4383e-07 | 0.11444 |
| knob-flat.arch | 5492 | 113596 | 224176 | 5.9153e-07 | 0.22888 |
| laneway-house.arch | 8700 | 167056 | 334436 | 5.9153e-07 | 0.22888 |
| library.arch | 35564 | 661668 | 690692 | 6.3594e-07 | 1.85400 |
| materials.arch | 7844 | 166120 | 317048 | 5.9153e-07 | 0.70190 |
| museum-wing.arch | 1400 | 45748 | 66404 | 5.528e-07 | 0.76294 |
| museum-wings.arch | 3692 | 115704 | 164884 | 5.528e-07 | 1.83105 |
| museum.arch | 18832 | 373376 | 426944 | 6.3594e-07 | 3.35693 |
| one-room.arch | 428 | 15412 | 27708 | 0 | 0.11444 |
| parametric.arch | 3232 | 72628 | 92376 | 5.4383e-07 | 0.45776 |
| practice-office.arch | 12232 | 262152 | 389600 | 5.9153e-07 | 0.91553 |
| relational.arch | 7196 | 143000 | 282736 | 6.2074e-07 | 0.38147 |
| remodel.arch | 10280 | 205384 | 402044 | 6.9567e-07 | 0.45776 |
| sheet-notes.arch | 1196 | 39660 | 69252 | 0 | 0.38147 |
| showcase/cafe-bakery.arch | 49376 | 809000 | 842036 | 6.3808e-07 | 0.45776 |
| showcase/city-apartment.arch | 33968 | 576768 | 1158012 | 6.6091e-07 | 0.47321 |
| showcase/courtyard-home.arch | 62612 | 1056116 | 1759236 | 6.6091e-07 | 0.94885 |
| showcase/drafting-sheets.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.blueprint.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.dark.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.materials.arch | 38184 | 668640 | 1144272 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.mono.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.presentation.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.rendered.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.theme-from.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/drafting-sheets.theme-override.arch | 38184 | 668780 | 1144472 | 6.0653e-07 | 0.94604 |
| showcase/ferry-terminal.arch | 74508 | 1306104 | 1541872 | 5.9564e-07 | 1.86719 |
| showcase/first-room.arch | 3216 | 58364 | 109616 | 6.0653e-07 | 0.19073 |
| showcase/garden-cottage.arch | 49376 | 831504 | 1458376 | 6.2298e-07 | 0.93164 |
| showcase/garden-courtyard.arch | 28912 | 510600 | 989220 | 6.0653e-07 | 0.91553 |
| showcase/health-centre.arch | 71540 | 1219940 | 1137132 | 6.263e-07 | 1.52588 |
| showcase/kit-of-parts.arch | 29780 | 515712 | 898584 | 6.4359e-07 | 0.46088 |
| showcase/kit-of-parts.inline.arch | 29780 | 515712 | 898584 | 6.4359e-07 | 0.46088 |
| showcase/library-pavilion.arch | 90168 | 1503640 | 1427748 | 6.6091e-07 | 0.95361 |
| showcase/renovation.arch | 23788 | 426804 | 737716 | 5.9153e-07 | 0.47528 |
| showcase/riverside-house.arch | 51584 | 929916 | 1527576 | 6.2298e-07 | 0.76294 |
| showcase/row-houses.arch | 94464 | 1716264 | 1573964 | 6.4662e-07 | 0.91553 |
| showcase/studio-office.arch | 36152 | 661828 | 983308 | 6.4359e-07 | 0.91553 |
| studio.arch | 6088 | 123624 | 247640 | 5.9153e-07 | 0.22888 |
| terrace-row.arch | 27980 | 575320 | 632980 | 5.9153e-07 | 0.91553 |
| themed.arch | 3392 | 67492 | 141220 | 6.1317e-07 | 0.14877 |
| tiny-house.arch | 6568 | 138204 | 277084 | 5.9153e-07 | 0.22888 |
| townhouse.arch | 17176 | 341732 | 589060 | 5.9839e-07 | 0.45776 |
| transit-hall.arch | 22392 | 471464 | 481176 | 5.9153e-07 | 3.35693 |
| turning-stair.arch | 1964 | 58360 | 108844 | 1.6174e-07 | 0.38147 |
| two-bed.arch | 9596 | 185260 | 360732 | 5.9808e-07 | 0.45776 |
| two-storey.arch | 8048 | 170060 | 336836 | 5.9153e-07 | 0.38147 |

## 站点内容哈希预检

只对内存中的 GLB 计算站点的固定生成器哈希。主干写出器和主干调色表套用现有网格时，24 条均与清单旧值一致。新值供本地重生成时核对。每行都新增法线、折痕顶点与共享缓冲，并使用新建筑色。家具出现时按节点平移。

| 方案 | 清单与主干写出器 | 新写出器 |
|---|---|---|
| studio | `4cdd4bc1dc38aab7bcb31c3da0ede25938cf3a9d6488d4d32f0ca06dc6a8be05` | `5fadea7c2ba3fece021797541278c7960ce11df1d690507e43819cbcbdfb8f75` |
| furnished-flat | `5d11e87f7b7db95d07212aa747afb8d5760c96df1c4912bedf79e59289513ec8` | `1b8aaf4c95f35dbbd81f0620c260ccaaa31b7401d4755b7775e2450420c60140` |
| laneway-house | `474d945295d26e02f67395a4dd98295f5dc3883d3790e05d2053f5b920202f3d` | `74d42b6fc337bb054c24e1c2058c1b7ebdfbe71dd8751bb19abe3ca6e77b55ac` |
| knob-flat | `f20405169daa66bbbf25dfcafd0ec0b6f6281798592f50adec9e59d0666589f6` | `c56e077ea0221aecd62529a22540b12b6eee7858b57e6f02e9be3e2ebfe05e0a` |
| two-storey | `dada0d1adde8525f958837d079ee32947b790c882551ac13f4165b3d69d8f86d` | `6a32f51cac9940d3d8ee7bac8fb986b79528037cdc624060a272ea85fa8faea0` |
| turning-stair | `297ee4a4789d0e38d572f953727ed228740ae0e9a9523007d783b5a95701c26c` | `f54ec4ff1e506966398092b1008d140c25480fc7a0188408c2ac93b837b23d09` |
| bungalow | `ecd7b1abb560dc91fa1e8ef9997ddd5b19b5a5ac22e324bc2fbe49666536acc6` | `05519a6825190fa212682c56cc6fb99452715128a3d3f1a712c88814049a0922` |
| courtyard-house | `7048b13e10d0c5f16ce8d8ab78b5de217122649978ba76cb7e36f4af87ca4bd3` | `b0046e16f58cbeaf7cebdfe83b468bad6822fbfea67ec4ea50585167542c41d8` |
| hillside-villa | `e16264118ae8b5101f2309ff14322f87eeb52220a8bcca5d79c32a6759f1320f` | `d520d57575d9177c1d87baa56fd887dc1cb46acbbf4077222b1e3daf5525d8da` |
| corner-cafe | `b726ca6700c6455d1f4f189aa6504f8c1e44e9b1162c578b7a2a4d260304db8d` | `10e083f3e4075105ad546ce34dd071290aeb62f65f7aefe5d68562a08fe9b96c` |
| library | `b79fd1b5ace39d7b83efb2eab33415403aaf0a06b23dd4f1350970f2a9a9a8cb` | `6049ae169c909fd7699bc2264ab4b98689f1d02e58878b8bfe07d62b59afcdc2` |
| riverside-house | `17ba7eddcb433fbf6dd1e8c9b3d884b2cbc278b33eb32c79b4ef182856af494c` | `ec38ccce4c8ff39f7c3d3caf361fac72dc655d233984b2916e58db3394a90ffb` |
| city-apartment | `49e4779e83136c1c9d887a002f6671f9602be8034b558baeb9b7df956a83eed0` | `3c07baabf4242fa7edc35066f0d2e6fab721a4b69da90c599e52c72b45810700` |
| courtyard-home | `476bc52b01ce248747f66773cba88b9ee3603dd86b4a0b6189a22a60d342e7c1` | `75fe2d66f846547e8fe018d0401e3825faa19fca4024d299c4aab990f3d2db60` |
| garden-cottage | `aa80560a94a323bb913be43ee615e99add5baec85815b29b5ea6d96719e28775` | `793caa18ae69da6c8f3489f19bdd48c04ebea5c1a8a89b2440a1e4a35c04b638` |
| studio-office | `85998448833dd10163b9e6330ab149fc804e34c94557d81f66e9e933115e40c8` | `38306bef7896893931b72bced26a485519429910843e5710e9ebaed84df87f0c` |
| cafe-bakery | `6aeb9798fe296e093168c269b478ef261acbceead1b83542d9991e7d7dffb1ac` | `34108ebfeff0e0053c32bad4a5f96ab05f6a91a794d320853b5a4215cf63d351` |
| health-centre | `7f0ab3f1cf41e60f508b1d039ab17280dd915282614550297a9e5225bce06aca` | `8aa7ab59364d9ebd62e1a34de7074b140e3aef562f8866e1425d76092d418971` |
| row-houses | `447ac1dd3238a1f13828aa0614e9aa57e8cee1a300caa7fcbf239b699fc51177` | `3cc0d414282805b3549cdc1ff904a1f12df7e92c85ccb94ac3a91e2c16e33849` |
| renovation | `47a6efe5f503d57ecae88064eab27d870521622a869f46cdcec95f394ce29365` | `a84ff7fd9987ec9fef8c3be3bbb5ecfba717b6403dfb09b842d86f86487c8885` |
| drafting-sheets | `ee898f58ed211237a25c83c724cdee01de9af905653b9cea3dc6c43d73777cfd` | `0bfacf6ace48f33582885f5f86deff8f04df3d25042f90359c0e9ea4faddd50c` |
| kit-of-parts | `eefc7af01d710655c33a0b4c214234bf5cf9b9d87cecab995a377c5152bf8452` | `f383460d720b0499ec03c150b9df1cf5fc60964710076d75775c14b4d7f54a31` |
| first-room | `3f880e831497bbf06b1f2304c2a0a269fa355e9ca58af17baaa760962232ff96` | `7ecf35fe65f03b0f9145997cd18280bcad2a6b4adeebffbf03fb5ad9f5b3f1e9` |
| library-pavilion | `66d2b6b45f0ca30244261b94dc850b891304c65076d50ca0c291f38d0542cc7d` | `2e250c17560ceb3358b24658b9b653f80dd87314cf36e6f3b185a5b53051c0c7` |
