# 恢复点：公开示例与 3D 预览重做

新会话从这里开始读：先读本文，再读 [`README.md`](README.md)（§1 裁定 SR-D1…SR-D10、§4a 全部问题卡、§4b 排期）。动手前用 `gh pr list`、`git log origin/main`、`gh pr list -R ChanMeng666/archlang-showcase` 核对状态，本文写完后状态可能已经变了。全部开发排期的总恢复点是 [`../product-roadmap/handoff.md`](../product-roadmap/handoff.md)，那里有一行指向本文。

## 1. 现在在哪

| 部分 | 状态 |
|---|---|
| 去掉 3D 的接触阴影（所有者的第一个要求） | 已做（SR0，#1118），随 1.70.0 发布 |
| 展示集 `examples/showcase/` 的 13 个方案 | 已进仓库、/examples、playground，有覆盖测试；都有 3D 资源（SR2、SR2b、SR8.1、SR8.2） |
| B 波（SR7.2、SR7.34、SR7.4）与展示集改回正常写法 | 全部已做（#1141、#1145、#1149、#1152） |
| SR4 公开页面换成展示集 | 全部已做：SR4a（#1155）、SR4c（#1159、#1171）、SR4b（#1175） |
| 发版 1.71.0 | 已做（#1177，tag `v1.71.0`）：core 1.71.0、archlang-3d 0.11.1、archlang-mcp 0.2.56、arch-plan 0.1.3、VS Code 0.57.0（Marketplace 与 Open VSX）、ClawHub 技能 1.71.0、MCP 注册表 0.2.56、OpenAI 插件目录 1.71.0（所有者手动发布）、Docker MCP Catalog 的 PR docker/mcp-registry#6704 的 `source.commit` 已改到 `9dbde69d` |
| SR5 展示仓库 `ChanMeng666/archlang-showcase` | SR5a 已做（archlang-showcase#7，合并 `8dbe0e8e`：依赖升到 `^1.71.0`、退役 8 个影视与游戏复刻、重画 villa-rotonda、railroad-apartment、tweet-house 并补 3D；overlay 的裁切不再切开图纸的页面组；social 认得关键词组里的展开）；SR5b 已做（archlang-showcase#8，合并 `d2996b9e`：罗马万神殿 drawn after Middleton 1892 Fig. 67，蒙蒂塞洛主层 drawn after HABS VA-241 第 3 张，坦比哀多 drawn after 帕拉第奥 1570 第四书 p. 65，牧神之家 drawn after Mau 1902 修订版 Fig. 137；都有 3D 预览）；SR5c 已做（archlang-showcase#9，合并 `cfc1c56`：mountain-hut、fire-station、tea-pavilion 三个原创方案，都有 3D 预览）；SR5d 已做（#1183：`npm run sync:showcase` 同步 /showcase，退役方案撤下）。SR5 完成 |
| SR6 两个站逐页检查 | 全部已做：SR6.1（#1186）、SR6.2（#1187）、SR6.3（#1188）、文案包 SR6.7/6.10/6.11/6.13/6.16（#1190）、计划外的 SR6.17（#1191）、CSS 包 SR6.5/6.6/6.14/6.15（#1192）、SR6.4（#1194）；SR6.8、SR6.9、SR6.12 与余项 SR6.1a–SR6.23、SR6.4a、SR6.4b 见 README §4a |
| SR2c 展示集补齐 | 已做（#1195）：新方案 `ferry-terminal`，展示集 15 个，`KNOWN_GAPS` 已空 |
| D 波已做 | SR4b.1（#1196）、SR4b.2（#1197）、SR6.1a–SR6.1e（#1202）、SR7.76（#1203）、SR6.2a–SR6.2d（#1205）、SR7.71（#1206）、SR7.74 与 SR7.71b（#1209）、SR6.2f–SR6.2h（#1210）、SR7.71a（#1212）、SR7.74a（#1213）、SR6.1f–SR6.1h 与 SR6.2i（#1219）、SR4b.4–SR4b.6 与 SR7.76b（#1221）、SR7.1d（#1225）；展示集改回 `dims auto` 的试改草稿 #1220 搁置，先修编译器（SR7.1b 并 SR7.1e 的 #1224；所有者定了 SR-D11，上限拆成单独的重取 PR 先合并）；SR4c.6 已做（#1230）；SR7.1b 与 SR7.1e 已做（#1224，上限重取 #1232）；SR7.74b 已做（#1235，上限重取 #1234，裁定 SR-D12）；SR7.1h（#1239）、SR7.1c（#1240）已做；SR7.1a 已做（#1242） |
| 发版 1.71.1 | 已做（所有者 2026-12-06 同意，只管这一次）：1.71.1（#1201，tag `v1.71.1`）：core 1.71.1、archlang-mcp 0.2.57、VS Code 0.57.1（Marketplace 与 Open VSX）、ClawHub 技能 1.71.1（审核 CLEAN）、MCP 注册表 0.2.57、Docker MCP Catalog 的 PR docker/mcp-registry#6704 的 `source.commit` 改到 `96883ee0`；archlang-3d 0.11.1、arch-plan 0.1.3 没变不发。OpenAI 插件目录：草稿 1.71.1 已上传、五个技能扫描通过、元数据无问题，提交时的六项声明被权限分类器拦下，所有者 2026-12-06 手动提交并发布了 1.71.1。再下一次发版仍要所有者点头 |
| 发版 1.72.0 | 已做（所有者 2026-12-07 同意，只管这一次，已用完）：#1254（合并 `d228def1`，tag `v1.72.0`）：core 1.72.0、archlang-mcp 0.2.58、VS Code 0.58.0（Marketplace 与 Open VSX）、MCP 注册表 0.2.58、ClawHub 技能 1.72.0（等扫描）；archlang-3d、arch-plan、font-cjk 没变不发。OpenAI 插件目录 1.72.0：协调者上传草稿，所有者提交声明并发布（已发布）。Docker MCP Catalog：所有者同意后，`source.commit` 从 1.71.1 的 `96883ee0` 改到 `d228def1`（fork 的 `add-archlang` 提交 `169a77ce`，docker/mcp-registry#6704 仍开着等 Docker 审）。再下一次发版仍要所有者点头 |
| 发版 1.72.1 | 已做（所有者 2026-12-08 说"请你现在自动实施发版"，只管这一次，已用完）：#1280（合并 `d083d4b5`，tag `v1.72.1`）：core 1.72.1、font-cjk 1.0.1、archlang-mcp 0.2.59、VS Code 0.58.1（Marketplace 与 Open VSX）、MCP 注册表 0.2.59、ClawHub 1.72.1（等扫描）、Docker 的 `source.commit` 改到 `d083d4b5`；OpenAI 插件目录 1.72.1 由协调者上传草稿、所有者 2026-12-08 手动发布。字体包的 npm 可信发布者曾过期，详见 `docs/plans/product-roadmap/handoff.md` 的发版表 |
| ArchCanvas 升到 1.71.0 | **所有者 2026-12-05 决定暂缓**，ArchCanvas 仍是 `archlang ^1.69.0`、`archlang-3d ^0.10.0`。它的规则要求编译器升级跑一次付费评测、所有者先看费用；所有者再提出前不要开始 |

公开面：首页、/3d、/examples 的展示部分、playground（默认 riverside-house）、/gallery、README 与 npm、VS Code 的 README、主站 /showcase（从展示仓库同步）都已是新方案。**还在用旧图的：** /examples 与 /3d 里展示集之后的旧方案、README 的 5 张展示图仍是整张 A3 图纸（SR4c.6）。

## 2. 已合并的 PR（本计划）

| PR | 卡 | 内容 |
|---|---|---|
| #1117、#1119、#1122、#1132、#1139 | 规划 | 计划、裁定、问题卡与排期、恢复点 |
| #1118、#1120 | SR0、SR0b | 删掉接触阴影；`glazed_sliding` 在 3D 里是玻璃 |
| #1121 | SR-D5 | 发版 1.70.0 |
| #1123、#1125、#1128 | SR2、SR2b | 展示集进仓库；`compile(…, { drawingOnly: true })`；12 个方案的 3D 资源 |
| #1130、#1131 | SR8.1、SR8.2 | 圆形房间与弧边房间在 3D 里共用折点；playground 打开带 `import` 的方案 |
| #1134、#1135、#1136、#1138 | SR7.35、SR7.8、SR7.37、SR7.32、SR7.1、SR7.38 | 岛台与自带座位的 lint；地面图案在文字下留白；`status new` 画成实心；`dims auto` 贴着建筑 |
| #1141 | SR7.2 | 场地红线只画在画地面的楼层（有 `fence` 或除 `balcony` 外的 `outdoor`），没有就画在最低层 |
| #1145 | SR7.34、SR-D10 | 普通 `legend` 不列家具，`legend all` 保留全部；铁律加图纸适配例外 |
| #1149 | SR7.4 | 目录标记 `low`：挂墙 `tv` 在矮件上方不报重叠；`tv` 在 `tv_unit` 上方仍报；`repair` 的挪动与 lint 同一判断 |
| #1152 | §3.2、SR7.73 | riverside-house 用 `island`；17 张躺椅 `rotate 90`；两处注释改正 |
| #1155 | SR4a | 首页、/3d 次序、/examples 样式卡、README 与两个包的 README 换成展示集 |
| #1159 | SR4c 第 1 部分 | playground 默认 riverside-house、"从这里开始" first-room；带 `paper` 的方案首屏框住 `drawingOnly` 的范围；图面上限 8,192 px（WebKit 在 CI 上内存耗尽） |
| #1170 | 修 `main` | `playground/test/source-digest.test.ts` 在 Node 18 上没有 Web Crypto（#1159 带进来，只有 `main` 的推送运行跑 Node 18） |
| #1171 | SR4c 第 2 部分 | 首页卡片只画图本身；首屏方案数 49 与 playground 同源；三条守卫；嵌入示例改用 first-room |
| #1175 | SR4b | /gallery 的 11 个方案由一个 Claude Opus 5.5 会话只凭需求重写；页面只写能核实的来源，并由测试钉住 |
| #1177 | 发版 | 1.71.0 版本号 PR |
| #1166 | 做法 | `redteam` 子代理改用 Opus（所有者：Fable 太贵） |
| #1183 | SR5d | `npm run sync:showcase` 从展示仓库同步 /showcase；退役方案撤下 |
| #1186 | SR6.1 | /errors 等页约 300 个同页死链：链接改写先查 GitHub 锚点再换成 VitePress id；11 处手写链接 |
| #1187 | SR6.2 | 缩进代码块转成围栏（ADR 页手机上不再侧滑）；全站侧滑巡检 `no-sideways.spec.ts` |
| #1188 | SR6.3 | /3d 与 playground 缩略图、/examples/ 索引只画图本身（`drawingOnly`）；缩略图上限 16,384 B 未动 |
| #1190 | SR6.7、6.10、6.11、6.13、6.16 | 文案包：hillside A1；表头片段 `arch static`；错误目录换掉影视地址；ArchCanvas 叫 "the AI architectural designer"；"3D preview" |
| #1191 | SR6.17 | playground 舞台 8,192 px 图上的模糊阴影让 WebKit 每次重绘 2–6 s，e2e 反复超时；去掉阴影，加守卫 |
| #1192 | SR6.5、6.6、6.14、6.15 | CSS 包：样张三列、文件名只在点后断；"Plan and source" 不被挤；代码语言标签不压首行；/arch-plan-demo 有站点样式 |
| #1193 | 规划与做法 | SR6 进度与余项卡；执行者可在内存安全范围内并行，重任务锁改成原子的目录锁 |
| #1194 | SR6.4 | 公开 ADR 去掉私有路径、PR 号、卡号与聊天原话；守卫 `test/adr-public-copy.test.ts` |
| #1195 | SR2c | 新展示方案 ferry-terminal（自动扶梯、`paving`/`deck`、`none` 墙材料） |
| #1196 | SR4b.1 | `finish` 给相对定位的房间摆家具 |
| #1197 | SR4b.2 | `finish` 写的标题按行宽缩短 |
| #1201 | 发版 | 1.71.1 版本号 PR |
| #1202 | SR6.1a–SR6.1e | 链接改写：GitHub 锚点优先；同页死链让构建失败；守卫扫 `.vue`/`.html` 与 `PRIVACY_URL` |
| #1203 | SR7.76 | 岛台的灶板离端头留 305 mm 落锅位（`HOB_LANDING_MM`） |
| #1205 | SR6.2a–SR6.2d | 侧滑巡检：页面要答 200 且不是 404 页；隐藏小部件不等；settle 有上限；ADR 路由从源头派生 |
| #1206 | SR7.71 | `W_ANNOTATION_OVERLAP` 也报 `dims auto` 数字压在剖切符号与室外标签上 |
| #1209 | SR7.74、SR7.71b | `W_ANNOTATION_OVERLAP` 也报 `dims auto` 链的尺寸线穿过物件、剖切符号与室外标签 |
| #1210 | SR6.2f–SR6.2h | 侧滑巡检记耗时；轮询越过抛错；四个测试从 `adrFiles` 取 ADR 列表 |
| #1212 | SR7.71a | `W_ANNOTATION_OVERLAP` 的 Fix 文字补上剖切符号、室外标签与尺寸线 |
| #1213 | SR7.74a | 三个方案的花园物件挪离总尺寸链；示例页说法改回 |
| #1219 | SR6.1f–SR6.1h、SR6.2i | GitHub 锚点的强调规则；同页报错说"没有对应的 ATX 标题"；常量里的链接也扫；侧滑巡检分开计时，越过的抛错让 settle 失败 |
| #1221 | SR4b.4–SR4b.6、SR7.76b | `finish` 只在厨房连排件上怪墙没名字；ADR 0025 改成"编译错误"；`fixture-paste.ts` 注释；灶板严格 `>` 钉住 |
| #1225 | SR7.1d | README 的 playground 链接由 `gen:doors` 重新生成 |
| #1230 | SR4c.6 | README 的 5 张展示图改成只画图本身的 `<plan>.drawing.svg`；`llms.txt` 的 `<arch-plan>` 示例改用 first-room（所有者开的特殊会话） |
| #1232 | SR-D11 | 按裁定 SR-D11 重取嵌入路径（324,000 B）与首次使用路径（446,000 B）的上限，单独成 PR、一轮评审 |
| #1247 | SR7.76a | 岛台灶板进 lint（共用灶板矩形）；语料只多 3 行 `hobs[]`；两轮评审 |
| #1242 | SR7.1a | 13 个展示方案改回 `dims auto`；所有者看过前后图（SR-D13）；两轮评审 |
| #1239 | SR7.1h | 两条超页警告与它们的目录条目改短改真；两轮评审 |
| #1240 | SR7.1c | 打通的墙不再有 walls 链端头与墙厚数字；`walls` 下链已读出的厚度不再另标；两轮评审 |
| #1234 | SR-D12 | 按裁定 SR-D12 重取编译器路径上限（339,000 B），单独成 PR、一轮评审 |
| #1254 | 发版 | 1.72.0 的版本号 PR；一轮评审（改了 CHANGELOG 里 Studio Office 的矛盾说法、VS Code 说明、MCP 一条）；发版前验证在合并前做完 |
| #1256 | SR4b.7–SR4b.10 | 标题按字素切、整词剩太少在词中切；测试经 `lint()` 找上限；`walls from rooms` 下厨房说明给作者写得出的墙；语料只动 3 个文件的 5 条厨房说明；两轮评审，最后一轮由协调者用评审探针核对 |
| #1259 | SR7.71c、SR7.74e–g | 室外标签名字与面积数字分开给补救；链线贴边精确判定；链线配对单独计数；语料 0 变动；两轮评审 |
| #1257 | SR7.78、SR6.1i、SR7.1g、SR4c.12 | 本地闸门钩子看穿 `cmd /c`、`pwsh -Command`、`iex`、here-string 等包装里的重任务；文档站同页链接的注释块按字符串判；`gen:doors` 余项注释；示例 SVG 守卫的引用读法收紧；两轮评审，第 2 轮由协调者用探针核对 |
| #1265 | SR7.1k、SR7.1l、SR7.1o、SR7.1p、SR7.1q | 没有建筑的方案的超页消息；语言参考里 `W_SCALE_OVERFLOW` 的说法；E.18 两个测试重新抓得住回退；墙厚标注只落在横平竖直的墙段的说明；cafe-bakery 注释方位；两轮评审（第 1 轮抓到 cafe 语法树哈希未重取、缺测试） |
| #1266 | SR4c.10 | README 展示图每张独占一行（方案图整宽、3D 预览半宽）；所有者用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 开的会话写成，协调者核对后合并 |
| #1267 | SR4c.11、SR7.1j | 撤掉 5 张整张图纸 SVG，守卫按文件比；自动适配只量建筑的注释与文档改正；两轮评审 |
| #1271 | SR7.74i–SR7.74k（SR7.1m 延后为 SR7.1v） | 地面标签在有不更挤的空位时避开自己的边线；链线读取先计数再读并用网格索引；只动两张测试图；合并 `78a17c61` |
| #1275 | SR7.74c、SR7.74d、SR7.74h、SR7.1n | R/φ 标注线进 `W_ANNOTATION_OVERLAP`；标题栏放不下就换行；两处露台重排；弧墙在立面之后时 walls 链与开间链不再放弃；24 张图动，aquarium 不动；合并 `04846c82` |
| #1276 | SR7.1i | 画在建筑外的轴线让页面长出时报 `W_DRAWING_OVERFLOW`，有错误时不量；自动比例不变；合并 `4364e7ac` |
| #1235 | SR7.74b | 标签放置把 `dims auto` 链的线与端头短斜线当障碍，找不到格点时也试链间空隙；一轮评审 |
| #1224 | SR7.1b、SR7.1e | 图纸适配按边只扣画出范围没盖住的尺寸带；手写 `dim` 的线与数字、轴线编号圈计入画出范围；多层按超得最多的那层报；两轮评审 |
| #1204、#1207、#1211 | 规划 | 2026-12-06 的状态同步 |
| #1144、#1147、#1151、#1153、#1157、#1169、#1174、#1176、#1178 | 规划 | 每张卡之后的状态同步 |

## 3. 剩下的任务（按这个顺序）

### 3.1 已做完的阶段（SR5、SR6、SR2c）

- **SR5**（展示仓库 `ChanMeng666/archlang-showcase`，本地克隆 `D:\github_repository\archlang-showcase`，没有 CI，合并前协调者看图并派评审）：SR5a–SR5d 全部合并。展示仓库以后改了方案，要在主仓库重跑 `npm run sync:showcase` 再开 PR；该仓库的做法：自己的工作树、真装 `npm install`，`render`、`overlay`、`social`、`preview3d`、`gallery`、`links`、`doors` 全部重跑，`links:check`、`doors:check`、`preview3d:check` 要过；`preview3d.mjs` 用主检出构建好的生成器（`ARCHLANG_DIR`）。
- **SR6**（两个站逐页检查）：全部合并（§2）。巡检清单与证据在 `D:\.claude-scratch\2026-12-06\sr6\findings.md`（临时文件，结论已进 README §4a）。
- **SR2c**：已做（#1195）。

### 3.4 要特殊会话才能做的：SR4c.6

README 的 5 张展示图换成只画图本身的版本，`llms.txt` 第 45 行的 `<arch-plan src=".../studio.arch">` 换成 `first-room.arch`。两处都是生成文件钩子守着的文件（`.claude/hooks/generated-artifacts.json`），**只能在用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动的 Claude Code 会话里改**（运行中的会话设不了这个变量；不要用脚本绕开钩子）。做法：`gen:example-svgs` 另写 `examples/showcase/<plan>.drawing.svg`（`<plan>.svg` 必须仍等于 `arch compile` 的输出），README 的格子指向它，`test/readme-permalink.test.ts` 的格子守卫跟着认新文件名。详见 §4a 的 SR4c.6。

### 3.5 D 波：P2、P3 卡

清单与证据在 `README.md` §4a，次序在 §4b。P2 一张卡一个 PR；P3 小卡可以几张拼一个 PR。动 MCP 的卡（SR7.58）要锁步升 MCP 的版本，等下次发版。SR4b.1、SR4b.2、SR6.1a–SR6.1e、SR7.76、SR6.2a–SR6.2d、SR7.71、SR7.74（并进 SR7.71b）、SR6.2f–SR6.2h、SR7.71a、SR7.74a 已做（#1196、#1197、#1202、#1203、#1205、#1206、#1209、#1210、#1212、#1213）。

接下来（动绘图或语料 lint 的卡彼此串行）：

**2026-12-07 深夜的状态（先读这段，比下面几段都新）：** P3 的串行卡已全部合并：#1271、#1275、#1276（见 §2 与 README §5）。这一阶段的协调工作已收尾，临时目录已删。之后所有者 2026-12-08 让协调者发了 1.72.1（含 font-cjk 1.0.1，见 §1）；再下一次发版仍要所有者的话。之后可做的 P3 余项：SR7.1v、SR7.1w、SR7.74l、SR7.1s、SR7.1t、SR7.1u、SR4c.13、SR7.6 等（README §4a）。ArchCanvas 升级仍暂缓。

**2026-12-07 夜的状态（较早）：** P3 卡包已合并：#1259、#1256、#1257（工具包）、#1265（文字包）、#1266（SR4c.10，所有者开的特殊会话）、#1267（SR4c.11 与 SR7.1j，裁定 SR-D14、SR-D15，见 README §1）。标签放置包 #1271（SR7.74i–SR7.74k；SR7.1m 执行者认为前提不成立而放下）已开，在第 1 轮 Opus 评审；它动绘图（两张测试图），属高风险档，评审过、CI 全绿再合并，最多两轮，第二轮后由协调者用评审探针核对。之后串行：SR7.74c、SR7.74d、SR7.74h 与 SR7.1n 一个包，再 SR7.1i。新余项 SR7.1s、SR7.1t、SR7.1u、SR4c.13（README §4a）。所有者的事都已了结：OpenAI 1.72.0 已由所有者发布；Docker 目录已改；SR4c.10 由所有者开的会话做完。所有者说本阶段的临时文件由协调者自行处理：已合并工作的临时文件已删，只留 `D:\.claude-scratch\2026-12-07\p3\` 下的 `coord-state.md`、`limits-common.md`、`brief-p3-place.md` 与 `p3-place\`，放置包与串行卡合并后一并删。仍要所有者点头的：再下一次发版、任何上限调高；ArchCanvas 升级继续暂缓（不开始、不计划、不提议）。

**2026-12-07 晚的状态（较早）：** 发版 1.72.0 已做（§3.7，同意已用完）。P3 卡包：#1259（SR7.71c、SR7.74e–SR7.74g）已合并；#1256（SR4b.7–SR4b.10）两轮评审后协调者核对通过，已合并（`1c418bb7`）；#1257（SR7.78、SR6.1i、SR7.1g、SR4c.12）在第 2 轮修正，修完由协调者用评审者的探针核对后合并（钩子属高风险档，要协调者判断）；文字包（SR7.1k、SR7.1l、SR7.1o、SR7.1p、SR7.1q）已派。下一张串行卡是标签放置包（SR7.74i–SR7.74k、SR7.1m），之后 SR7.74c、SR7.74d、SR7.74h、SR7.1n，再 SR7.1i。新余项 SR4b.11、SR4b.12、SR7.78a。要所有者：SR4c.10、SR4c.11、SR7.1j、Docker MCP Catalog 跟进、OpenAI 1.72.0 的提交与发布。协调者的会话状态在 `D:\.claude-scratch\2026-12-07\p3\coord-state.md`，任务简报在同一文件夹（`brief-p3-*.md`、`limits-common.md`）。

**2026-12-07 的状态（先读这段）：** 展示集改回 `dims auto` 拆成 SR7.1a–SR7.1g（README §4a）。试改草稿 #1220 只改成 3 个方案，搁置作参照；所有者看过前后图，选"先修编译器，再一次改回全部"。已合并：上限重取 #1232（裁定 SR-D11：嵌入路径 324,000 B、首次使用路径 446,000 B）、SR7.1b 并 SR7.1e #1224（`9cd8ca0d`，两轮评审；余项 SR7.1h–SR7.1j）。SR7.74b 已做（#1235；编译器路径上限按裁定 SR-D12 重取到 339,000 B，#1234；余项 SR7.74i–SR7.74k）。SR7.1h 已做（#1239，超页警告文字）；SR7.1c 已做（#1240：房间里的零散数字是墙厚标注，打通的墙不再标、`walls` 下链已读出的厚度不再另标；`walls` 不带总尺寸是规定行为，总尺寸由 SR7.1a 用 `dims auto all` 或手写总尺寸给）。SR7.1a 已做（#1242）：13 个展示方案全部改回 `dims auto`；所有者看过前后图，定了 SR-D13（studio-office 用 A2；library-pavilion 每桌 3 把椅子）；草稿 #1220 已关闭。SR7.76a 已做（#1247）。所有者同意下一次发版（§3.7）。次序：发版 → P3 卡。README 链接由 `npm run gen:doors` 生成（SR7.1d），改展示方案不再要特殊会话。SR4c.6 已做（#1230）：所有者开的特殊会话写成，修正轮由普通执行者做；余项 SR4c.10（README 图仍小）、SR4c.11、SR4c.12。

1. ~~展示集改回 `dims auto`~~ 已做（SR7.1a，#1242）。原记录：（§4b 的 B 行）`examples/showcase/*.arch` 现在都手写尺寸，前置的 SR7.71、SR7.74、SR7.71a、SR7.74a 都已合并。改回后每个方案仍要 `arch validate --strict --json` 无诊断（§4 第 1 条）。SR7.71 执行者量过：`dims auto all` 下 riverside-house 报 3 处剖切符号压数字（把 B 剖切加长到 (-2500,2400)->(16500,2400) 就不报），library-pavilion 报 2 处；带阳台的方案可能报 SR7.74b 那种标签压链线。这是绘图改动：全语料对比、换回、逐行写理由重取钉子、协调者看前后图；`docs/overview.md` 等处的 playground `#z=` 链接要用 `node scripts/gen-permalink.mjs <file>` 重新生成（`check:quick` 不跑 `test/readme-permalink.test.ts`，SR7.74a 第一轮因此 CI 红）。
2. ~~SR7.74b~~ 已做（#1235），赶上了下次发版。
3. ~~SR7.76a~~ 已做（#1247）。

同时可以并行做不碰同一批文件的 P3 小卡包，例如 SR7.71c（室外面积数字的补救文字，要重取 K1、K3，等串行的 lint 卡空档）、SR7.74c–SR7.74h、SR6.1i、SR4b.7–SR4b.10、SR7.1g、SR7.78（本地闸门钩子看不见包在脚本里的 vitest）、SR6.18–SR6.21（"3D view" 与 ArchCanvas 文案及守卫；README 是生成文件，要特殊会话；SR6.19 动 archlang-3d，等下次发版）。§4a 的卡号有空缺（没有 SR7.13、SR7.26、SR7.31、SR7.50–SR7.52），不是漏卡。

### 3.6 计划外的一项：nightly 的密钥扫描

`nightly.yml` 的 "Secret scan (gitleaks)" 从 2026-11-30 起每晚红：`generic-api-key` 规则把测试文件里的摘要钉子（十六进制哈希，如 `test/import-module-lets.test.ts`、`test/byte-identity-baseline.ts`）当成 API 密钥。是误报，没有泄露；release-check 不把这个任务算作发版门槛。记在 `docs/backlog.md` 3.1；修法是按 `.gitleaksignore` 的规矩逐条核实后按指纹放行，或给 gitleaks 加只针对摘要钉子格式的 allowlist 规则（不要整体关掉这条规则）。

### 3.7 发版

**1.72.0 已发（2026-12-07），所有者 2026-12-07 的同意已用完。** 下一次发版要所有者重新同意。发版中验证过的：版本号按 `compat-check` 与导出类型的变化定（导出联合类型多了成员 → minor）；CHANGELOG 的条目若写于后来合并的改动之前，要逐条对照发版时的代码（本次 Studio Office 两条互相矛盾）；别的会话的 DXF 列车在发版中合并，发版分支同步后它的条目自动落进 `[1.72.0]`；OpenAI 门户在"Create draft from ZIP"用 `file_upload` 上传顺利，提交声明归所有者。

**2026-12-07：所有者同意 1.71.1 之后的下一次发版（只管这一次），原话"如果你认为有必要发版，那么我同意发版，留到新窗口claude code当中进行"。协调者判断有必要：1.71.1 之后 main 上有用户可见的改动——SR7.74b（计划要求赶下次发版）、超出图幅提示文字（SR7.1h）、`dims auto` 尺寸带与图幅判定（SR7.1b、SR7.1e、SR7.1c）、岛台灶板进厨房 lint（SR7.76a）、13 个展示方案改回 `dims auto`（SR7.1a）。在新会话里按 `.claude/commands/release-check.md` 发；版本号按 CHANGELOG 的改动性质定。ArchCanvas 升级继续暂缓：不要开始、不要计划、不要提议。发完后这次同意即用完。**

1.71.1 已发（见 §1）。 以下是 1.71.1 发版前的记录。所有者 2026-12-06 同意发下一个版本（只管这一次）。 1.71.0 之后已合并的用户可见改动：SR6.3 的缩略图、SR6.10 的 `spec.llm.md`/`llms-full.txt`、SR6.11 的错误目录文字（`arch explain` 输出）、SR4b.1 与 SR4b.2 的 `finish` 行为、新展示方案 ferry-terminal、ADR 文字。1.71.0 之后合并的改动要等所有者对下一次发版的决定（`docs/agents/iron-laws.md` § Owner policies）。按 `.claude/commands/release-check.md` 全程走；第 6 项的构建必须在主检出里跑。OpenAI 插件目录的页面在 1.71.0 时三次把浏览器标签卡死，草稿上传后若再卡，交给所有者手动提交与发布。

## 4. 做法（这个计划里验证过的）

- **一张卡一个执行者、一个 PR。** 执行者（`executor-senior` 子代理，模型 Opus）在独立工作树里做；协调者不写代码，只看图、派评审、合并。执行者可以并行，前提是内存安全：派新执行者前空闲内存至少 4 GB，低于 2.5 GB 不再派；改同一批文件或要重钉同一批 golden 的卡（绘图改动）仍然串行；重任务（`check:quick`、`docs:build`、构建、渲染）跨执行者一次一个，走重任务锁（`docs/agents/orchestration.md` § Heavy lock）。（所有者 2026-12-06 撤下了"一次只开一个执行者"。）每个通知一到就推进下一步，不空等。协调者自己只改规划文档和第二轮评审之后的一两行文字修正。
- **评审用 Opus，不用 Fable**（所有者 2026-12-05：Fable 太贵；`.claude/agents/redteam.md` 已改成 `model: opus`，派的时候仍可显式传 `model: "opus"`）。每个代码 PR 一次全新上下文的红队评审，最多两轮；第二轮之后的修改由协调者用评审者的探针亲自核对，余项开卡。
- **绘图改动的证据：** 全语料对比（先植入一个已知改动证明对比会失败）、换回证明（swap-back）、每一行重新取的钉子都在旁边写理由；不为变绿去认可 golden。图纸适配的结论（`sheet.fits`、自动比例、`W_SCALE_OVERFLOW`、`W_DRAWING_OVERFLOW`）可以随绘图改动而动，PR 逐条列出（SR-D10）。
- **本地只跑 `npm run check:quick`（加文档时 `npm run docs:build`）。** 钩子挡住 vitest；逐字节律的钉子用 `npm run digest:preview` 看。工作树里 `test/npm-tarball.test.ts` 会因链接式 `node_modules` 报 `edgesOut`，CI 里是绿的。
- **PR 的 CI 只跑 Node 22。** Node 18、Node 20、Windows 只在 `main` 的推送运行里跑：合并后看一眼 `main` 的推送运行（#1159 就是这样漏掉了 Node 18 的 Web Crypto）。
- **合并：** `gh pr merge N --merge --match-head-commit <完整 SHA>`。别的会话常在合并 `main`，PR 落后时 `npm run sync:main -- --push`（只 merge，不 rebase），然后用一个后台命令"等 CI 全绿就立刻带完整 SHA 合并"，免得又落后。合并后删工作树前先拆掉 `node_modules` 的链接（`[System.IO.Directory]::Delete`），Bash 的工作目录在工作树里时要先 `cd` 出来才删得掉。
- **重跑只用于机器问题。** 先读日志：运行机被关停（"runner has received a shutdown signal"）、软件显卡慢是机器问题；同一条测试首跑和重试都失败就是真问题，修代码，不靠重跑刷绿。连续几次运行机在同一处被关停，可能是被测页面撑爆内存（#1159 的 WebKit）。
- **子代理会无声地停下：** 用量上限、切换账号、网络错误、后台监视进程死掉都会让执行者停在"等待"。没动静时用 `ListAgents` 看它还在不在、读它的 `state.md`、用 `gh pr view` 看 PR 的真实状态；停了就用 SendMessage 唤回，唤不回就接手它的分支。
- **公开页面上"代理怎么写成"的说法只写能核实的。** 写画廊这类方案的执行者，动笔前不要复制或渲染旧方案（要做前后对比就在另一个会话里做）；页面上的来源说法要有测试钉住（#1175 两轮评审都抓到写过头的句子）。
- **别的会话也在合并 `main`。** 2026-12-06 这一场里，#1208（PDF）和一个外部贡献者的 DXF PR 在我们的 PR 等 CI 时合进了 `main`，两次让"等绿就合并"失败（CHANGELOG 冲突、BEHIND）。合并失败时先 `git log` 看 `main` 多了什么，再 `sync:main -- --push` 重来；`sync:main` 列出的"exports whose body main changed"要核对本 PR 是否调用。
- **执行者"没动静"多半是在等长任务：** `digest:preview` 一次约 11 分钟（648 s），`check:quick` 约 5 分钟。先看它的 `state-*.md`、重任务锁的 `owner.txt` 和最新的输出文件时间，再决定要不要唤回。
- **内存：** 另一个会话的 node 进程常把空闲内存压到 2–3 GB。不够 4 GB 时用一个后台循环等到够了再派（`Get-CimInstance Win32_OperatingSystem` 的 `FreePhysicalMemory`）；只读的评审子代理不构建，2.5 GB 以上就可以派。
- **生成文件钩子：** README、`llms.txt` 等是生成文件，Edit 被挡；正当的放行是用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动会话，不要用脚本绕开。
- **`gen:3d-assets` 要用工作树自己的编译器**（临时把 `@chanmeng666/archlang` 指向工作树，用完删掉）；海报读图纸 SVG 的 viewBox，图纸一动海报就动，不是"机器差异"。
- **发版的打包构建必须在主检出里跑**（`.claude/commands/release-check.md` 第 6 项）。主检出与别的会话共用：先 `ListAgents`，没有别的会话在用才挪；用 `git checkout --detach <release head>` 跑完，再切回 `main`。
- **预算只能由所有者调高**（SR-D6…SR-D9）。`BUDGET.planPng` 1,300,000 B，GLB 2,000,000 B，缩略图 16,384 B。playground 的图面上限 8,192 px 是工程取舍，不是预算。
- **临时文件**放 `D:\.claude-scratch\<当天日期>\<任务>\`，日期用 `date` 取，不要凭记忆。
- **重任务锁**是目录 `D:\.claude-scratch\heavy.lock`（`New-Item -ItemType Directory` 是原子的；里面 `owner.txt` 写卡号与时间；用完删掉；超过 40 分钟且没有重任务在跑算过期）。每份简报都写进去。
- **CHANGELOG 与 PR 正文里的说法要核实。** 这一轮评审抓到的多是文字：说没测的浏览器"没有慢帧"、说没做的功能"后来做了"、把所有者的请求写成"裁定"、"no fill"其实是实心填充。评审简报要求逐句对照代码与测量。
- **去卡号、去 PR 号时别改了意思：** "Card PS2.40 makes…"改成"A later change makes…"就把没做的工作说成做了；指代被删的句子（"this card"、"neither PR"）要跟着改。
- **展示方案按建筑师的标准审：** 公共楼层要两条独立疏散路线（mountain-hut、ferry-terminal 都被第一轮评审打回）；无障碍厕所门外开；用途（`uses`）要与房间真实用途一致。
- **Bash 的工作目录会跟着 `cd` 进工作树**，之后删工作树会报"被占用"：命令里用绝对路径，或删前先 `cd` 回主检出。
- **新工作树先 `npm run build`：** tsc 要 `dist/`，否则 `check:quick` 的类型检查失败。
- **钩子挡下的命令不许绕：** 2026-12-06 两个执行者用包装脚本（`cmd /c`、`Invoke-Expression`）跑了 vitest，本地闸门钩子看不见（SR7.78）。共用的简报限制已写明：钩子挡下就是定论，不用包装脚本、别的 shell、环境变量或 `#allow-local-heavy`；生成文件钩子同理。评审简报要读执行者的包装脚本与日志。
- **重任务锁的 `owner.txt` 写拿到锁之后的时间：** 写成开始等的时间，活着的锁会看着像超过 40 分钟的过期锁。
- **改绘图前先看编译路径的余量：** 嵌入包离上限只剩几十字节时，一个正当的修补就会撞上限（SR7.1b：+436 B）；简报要求执行者在动手前量 `size:embed`，撞上限就停下报告，调高只由所有者决定。
- **调高上限的做法：** 所有者同意后，嵌入路径的调高仍要单独成一个重取 PR（`docs/agents/iron-laws.md` 的嵌入上限条），全新上下文评审后先合并，再合用到这些字节的 PR；编译器路径与首次使用路径的调高每次都要所有者点头（SR-D11 只管 #1224 那一次）。两张都动编译器块的卡（#1224、SR7.74b）会争同一点余量，派卡前先算总账。
- **特殊会话的做法（SR4c.6 验证过）：** 协调者写好简报，所有者另开 PowerShell 窗口 `cd` 到仓库、`$env:ARCHLANG_ALLOW_GENERATED_EDIT = "1"`、`claude`，贴一句"读简报并严格照做，开 PR 后停下"；PR 开好后关窗口。评审要的修正若不再碰生成文件的手写部分，就交普通执行者做。
- **"现在对的链接"不能被生成器改指：** 生成器只重铸已经失效的 hash；仍能解码成另一个现有方案的 hash 必须报错（#1225 第 1 轮评审）。

## 5. 裁定

SR-D1…SR-D10 在 `README.md` §1。SR-D4（展示仓库换成原创与公有领域题材）、SR-D5（发 1.70.0）是所有者那一次交给协调者决定的；SR-D6…SR-D9 是所有者自己的选择，只管那一次。SR-D10 是所有者改的铁律，长期有效，文字在 `docs/agents/iron-laws.md`。1.71.0 的发版、Docker MCP Catalog 的跟进都是所有者那一次的同意；ArchCanvas 升级暂缓。SR6.4 的做法（ADR 只改出处不改决策、保留日期、计划里的 D/Q 号与 backlog 号保留）是所有者 2026-12-06 让协调者"做出最佳决策"后定的，只管那一张卡。同日所有者撤下"一次只开一个执行者"：内存安全范围内可以并行（§4）。
