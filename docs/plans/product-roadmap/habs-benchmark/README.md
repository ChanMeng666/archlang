# HABS 覆盖率基准：20 份夹具与出处（RM9.28）

结果与读法在 `archlang-lab/plans/product-roadmap/evidence/2026-11-habs-benchmark.md`。本目录放 20 份 `.arch` 和每张图的逐元素记录（`hNN-<名>.md`，英文，按同一模板写成）。编号不连续：h14 与 h18 因许可剔除（见下），h20 在选图时就放弃了（海报式图纸，平面太小），替补是 h22 与 h23。

**这些文件是什么：** 照着美国历史建筑测绘（HABS）的公有领域测绘图写成的现状记录。不是设计，不是示例，不进任何评测分数、字节同一性定律或基线。照印刷尺寸写；只有编译错误（拒绝）才允许改几何，改了多少记在记录里；警告原样保留并逐条归类。写于 `main` `8794a555` 的构建（到 `0e64921c` 为止 `src/` 没有变化），只用公开的 spec 与 CLI。

**为什么放在这里：** 不放 `examples/`、`eval/`、`test/fixtures/`，因为那些目录是语料（`test/helpers/corpus.ts` 的 `CORPUS_DIRS`），放进去就会被字节同一性扫描、预算与各类 oracle 读到，平面一改就要重新钉住。`docs/plans/` 下的 `.arch` 没有任何测试或脚本遍历（新族前提扫描 `test/new-families-byte-identity.test.ts` 明确跳过 `docs/plans/`；几个 oracle 只读 `docs/**/*.md` 里的 `arch` 围栏，所以这里的 Markdown 不写 `arch` 围栏）。代价：没有测试编译它们，编译器变了它们可能失效；它们记录的是 `8794a555` 上的结果。

## 许可

**依据：** 20 张都经 Wikimedia Commons 取得，每张的 Commons 许可标注都是 "Public domain"，模板 `PD-USGov-NPS`。这个标注是本基准采用它们的依据。模板原文是：

> This image or media file contains material based on a work of a National Park Service employee, created as part of that person's official duties. As a work of the U.S. federal government, such work is in the public domain in the United States.

本基准不另外主张每张都由 NPS 雇员绘制：有几张的图框写着别的绘图人或赞助方，例如 h04 是大学的测绘项目，h12、h16、h21、h23 是 Peterson 奖参赛图，h11 是 Leicester B. Holland 奖参赛图。

20 张里有 13 张的 Commons 元数据转录了 LOC 的权利说明（h05、h06、h08–h13、h15、h17、h21–h23）："No known restrictions on images made by the U.S. Government; images copied from other sources may be restricted."。按后半句，翻拍的非 HABS 原图要单独看：

- **h13** 是 HABS 测绘图的照片。LOC 记录的相关人员里有 delineator（T. West），按 HABS 制作计。
- **剔除的两张：**
  - Kompagnigade 39（Christiansted，St. Croix，LOC `VI,1-CHRIS,29-1`）是 1961 年丹麦测绘图的照片，不是 HABS 绘制，换成 h22。
  - Riddell Fish House（Benicia，CA，HABS CA-2082）是 HABS 翻拍的约 1890 年手绘平面。它的公有领域依据只能从年代推出，按上面那半句不够明确，协调者在评审第 1 轮裁定替换，换成 h23。h23 同在加州，图框上有绘图人与 NPS 标识。
- 只用 Commons 与 LOC；没有用 Reddit 或任何许可不明的来源。

## 20 张图

"图上尺寸"指图纸给了什么：全套尺寸链 / 只有房间净尺寸 / 只有总尺寸 / 只有比例尺。"strict"是 `arch validate --strict --json` 的结果，本卡执行者在评审第 1 轮后复跑；"部分"表示记录里写明有未写的部分。调查号取 LOC 记录（经 Commons）里的写法，图框写法不同的在括号里注明。

| # | 建筑、地点 | HABS 调查号（图纸） | 层（本图） | 构造 | 图上尺寸 | strict | 出处 |
|---|---|---|---|---|---|---|---|
| h01 | Cunningham Cabin, Moose, WY | WY-25（第 2/5 张） | 1 | 原木 | 全套尺寸链 | ok | [Commons](https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Cunningham_Cabin,_Between_Snake_River_and_U.S._Route_89,_Moose,_Teton_County,_WY_HABS_WYO,20-MOOS.V,2-_(sheet_2_of_5).png) · [LOC](https://www.loc.gov/pictures/item/wy0038.sheet.00002a) |
| h02 | Stone Cabin, Moab, UT | UT-142（3/4） | 1 | 毛石 | 全套尺寸链 | ok | [Commons](https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Stone_Cabin,_Moab,_Grand_County,_UT_HABS_UT-142_(sheet_3_of_4).png) · [LOC](https://www.loc.gov/pictures/item/ut0714.sheet.00003a) |
| h03 | Manges (James H. Mangus) Cabin, Moose, WY | WY-22（2/6） | 2 | 原木 | 全套尺寸链 | ok | [Commons](https://commons.wikimedia.org/wiki/File:First_and_Second_Floor_Plan_-_James_H._Mangus_Cabin,_Moose,_Teton_County,_WY_HABS_WYO,20-MOOS.V,1-_(sheet_2_of_6).png) · [LOC](https://www.loc.gov/pictures/item/wy0136.sheet.00002a) |
| h04 | Sharrock-Niblo Log House, Dallas, TX | TX-3535-A（2/5） | 1 | 原木 + 石砌烟囱 | 外围尺寸链 | ok | [Commons](https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Sharrock-Niblo_Farm,_Log_House,_Grady_Niblo_Road,_Dallas,_Dallas_County,_TX_HABS_tx-3535-A_(sheet_2_of_5).png) · [LOC](https://www.loc.gov/pictures/item/tx1070.sheet.00002a) |
| h05 | Dudley Farm, Farmhouse, Newberry, FL | FL-565（2/22） | 1 | 木构架 | 只有比例尺 | 17 条 | [Commons](https://commons.wikimedia.org/wiki/File:Farmhouse_-_First_Floor_Plan_-_Dudley_Farm,_Farmhouse_and_Outbuildings,_18730_West_Newberry_Road,_Newberry,_Alachua_County,_FL_HABS_FL-565_(sheet_2_of_22).png) · [LOC](https://www.loc.gov/pictures/item/fl0707.sheet.00002a) |
| h06 | Kingsley Plantation House, Jacksonville, FL | FL-478-B（2/10） | 1（另有其他层） | 木构架，三处斜面凸窗 | 两条尺寸链 | 9 条 | [Commons](https://commons.wikimedia.org/wiki/File:First_floor_plan_-_Kingsley_Plantation,_House,_11676_Palmetto_Avenue,_Jacksonville,_Duval_County,_FL_HABS_FL-478-B_(sheet_2_of_10).tif) · [LOC](https://www.loc.gov/pictures/item/fl0602.sheet.00002a) |
| h07 | Charles Goodnight Ranch House, Goodnight, TX | TX-3529（2/9；图框印 TX-3527） | 1（另有楼上） | 木构架 | 外围尺寸链 + 房间净尺寸 | 7 条 | [Commons](https://commons.wikimedia.org/wiki/File:First_Floor_Plan_-_Charles_Goodnight_Ranch_House,_Goodnight,_Armstrong_County,_TX_HABS_TX-3529_(sheet_2_of_9).tif) · [LOC](https://www.loc.gov/pictures/item/tx1056.sheet.00002a) |
| h08 | Grant-Kohrs Ranch House, Deer Lodge, MT | MT-39-A（2/5） | 1（另有其他层） | 图上未注明（后翼按砌体画） | 只有房间净尺寸 | 6 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:First_Floor_Plan_-_Grant-Kohrs_Ranch,_Ranch_House,_Highway_10,_Deer_Lodge,_Powell_County,_MT_HABS_MONT,39-DELO,1-A-_(sheet_2_of_5).png) · [LOC](https://www.loc.gov/pictures/item/mt0047.sheet.00002a) |
| h09 | Barela-Reynolds House, Mesilla, NM | NM-205（4/8） | 1 | 土坯，墙厚 13–24 in，不成直角 | 只有比例尺 | 9 条，部分（北翼 5 间） | [Commons](https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Cornice_Details_-_Barela-Reynolds_House,_Calle_Principal,_Mesilla,_Dona_Ana_County,_NM_HABS_NM-205_(sheet_4_of_8).png) · [LOC](https://www.loc.gov/pictures/item/nm0269.sheet.00004a) |
| h10 | W. A. Glasner House, Glencoe, IL | IL-1098（2/4；图框印 ILL 1098） | 1（主层） | 木构架 + 石墙，两间八角房 | 只有比例尺 | 19 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:First_floor_plan_-_W._A._Glasner_House,_850_Sheridan_Road,_Glencoe,_Cook_County,_IL_HABS_ILL,16-GLENC,2-_(sheet_2_of_4).png) · [LOC](https://www.loc.gov/pictures/item/il0326.sheet.00002a) |
| h11 | Wolf House, Charlotte, NC | NC-412（1/1，多视图） | 1 | 木构架、胶合梁，独立储藏间 | 外围尺寸链 + 房间净尺寸 | 38 条 | [Commons](https://commons.wikimedia.org/wiki/File:Floor_plan,_elevation,_site_plan_and_site_plan_section_-_Wolf_House,_3821_Arbor_Way,_Charlotte,_Mecklenburg_County,_NC_HABS_NC-412_(sheet_1_of_1).png) · [LOC](https://www.loc.gov/pictures/item/nc0592.sheet.00001a) |
| h12 | Durst House, Fayetteville, AR | AR-55（3/13，主层） | 1（主层） | 木梁柱 + 玻璃墙 | 两条总尺寸链 + 房间净尺寸 | 28 条 | [Commons](https://commons.wikimedia.org/wiki/File:Main_Floor_Plan_-_Durst_House,_857_Fairview_Drive,_Fayetteville,_Washington_County,_AR_HABS_AR-55_(sheet_3_of_13).png) · [LOC](https://www.loc.gov/pictures/item/ar1151.sheet.00003a) |
| h13 | David Dexter House, Claremont, NH | NH-195（LOC `NH,10-CLAR,1-28`，图纸照片） | 1（另有楼上） | 木构架，两座烟囱 | 只有两条总尺寸 | 20 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:First_floor_plan_-_David_Dexter_House,_Claremont,_Sullivan_County,_NH_HABS_NH,10-CLAR,1-28.tif) · [LOC](https://www.loc.gov/pictures/item/nh0123.photos.104396p) |
| h15 | 215 West Gwinnett Street, Savannah, GA | GA-1169-A（2/2；图框印 GA 1169A） | 2 | 木构架，斜面凸窗 | 外围尺寸链 + 房间净尺寸 | 16 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Second_Floor_Plan_-_Savannah_Victorian_Historic_District,_215_West_Gwinnett_Street_(House),_Savannah,_Chatham_County,_GA_HABS_GA,26-SAV,53A-_(sheet_2_of_2).png) · [LOC](https://www.loc.gov/pictures/item/ga0086.sheet.00002a) |
| h16 | MacColl House, Bennettsville, SC | SC-876（2/13） | 2（一层 + 阁楼） | 木构架 | 只有房间净尺寸 | 2 条 | [Commons](https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Attic_Floor_Plan_-_MacColl_House,_1157_Highway_15-401_West,_Bennettsville,_Marlboro_County,_SC_HABS_SC-876_(sheet_2_of_13).png) · [LOC](https://www.loc.gov/pictures/item/sc1182.sheet.00002a) |
| h17 | Overhills, Harriman Cottage, Harnett County, NC | NC-407-AA（2/8） | 2（地下室 + 一层） | 木构架，砖砌地下室 | 尺寸链（到门窗中心） | 36 条 | [Commons](https://commons.wikimedia.org/wiki/File:Basement_and_First_Floor_Plan_-_Overhills,_Harriman_Cottage,_West_of_Thurman_Road_and_East_of_Overhills_Golf_Course,_Overhills,_Harnett_County,_NC_HABS_NC-407-AA_(sheet_2_of_8).png) · [LOC](https://www.loc.gov/pictures/item/nc0559.sheet.00002a) |
| h19 | G. H. Cunningham Farmstead, Waxahachie, TX | TX-3378（2/3） | 1（两栋） | 木构架 | 部分尺寸链 | 21 条 | [Commons](https://commons.wikimedia.org/wiki/File:Floor_Plan_of_Tenant_House_and_Floor_Plan_of_Main_House_-_G._H._Cunningham_Farmstead,_230_feet_southeast_of_intersection_of_Curry_and_Vincent_Roads,_Waxahachie,_Ellis_HABS_TX-3378_(sheet_2_of_3).png) · [LOC](https://www.loc.gov/pictures/item/tx0688.sheet.00002a) |
| h21 | W. Arms House, Youngstown, OH | OH-2479（4/13，二层） | 1（另有其他层） | 砌体，外墙 1'-6" | 全套尺寸链 | 4 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:Second_Floor_Plan_-_W._Arms_House,_648_Wick_Avenue,_Youngstown,_Mahoning_County,_OH_HABS_OH-2479_(sheet_4_of_13).tif) · [LOC](https://www.loc.gov/pictures/item/oh1934.sheet.00004a) |
| h22 | HAPCO Ltd. House, Lanai City, HI | HI-547（2/3） | 1（架空） | 单层木板墙（1"） | 外围尺寸链 | 7 条 | [Commons](https://commons.wikimedia.org/wiki/File:Floor_Plan_and_Sections_-_Hawaiian_Pineapple_Company_(HAPCO)_Ltd._House,_644_Lanai_Avenue,_Lanai_City,_Maui_County,_HI_HABS_HI-547_(sheet_2_of_3).png) · [LOC](https://www.loc.gov/pictures/item/hi0934.sheet.00002a) |
| h23 | Pearlman Cabin, Idyllwild, CA | CA-50（4/12） | 1 | 木构架，10" 弧墙，斜向卧室翼，锥形木柱 | 轴网 + 局部尺寸链 + 半径 | 16 条，部分 | [Commons](https://commons.wikimedia.org/wiki/File:DIMENSIONAL_PLAN_-_Pearlman_Cabin,_52820_Middleridge_Drive,_Idyllwild,_Riverside_County,_CA_HABS_CA-50_(sheet_4_of_12).png) · [LOC](https://www.loc.gov/pictures/item/ca3942.sheet.00004a) |

**分布：**
- **地区：** 15 个州（WY、UT、TX、FL、MT、NM、IL、NC、AR、NH、GA、SC、CA、OH、HI）。
- **构造：** 原木、毛石、土坯、砌体、木构架、木梁柱玻璃墙、单层木板墙、弧墙木构。
- **年代：** 多数图纸本身不印建造年份，下列只取 LOC 记录（经 Commons）里有的：约 1790–1800（h13）、1924（h22）、1952（h12）、1957（h23）、1958（h11）。h10 在本基准用到的来源里没有年份，记作不详。
- **层数：** 16 张写成单层（其中 h19 是同一张图上的两栋楼），4 张写成两个 `level`（h03、h15、h16、h17）。

**怎么复现：** `arch validate <文件> --strict --json`、`arch describe <文件> --json --select rooms`。每份记录的表头写了作者用时、编译与校验轮数。
