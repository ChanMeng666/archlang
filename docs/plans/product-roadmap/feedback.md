# 外部沟通台账

外部用户在 issue、PR 和 discussion 里说了什么、我们答了没有、还欠什么。每个外部线程只在这里记一行，做法与验收在卡上。下面各表只覆盖本仓库的 GitHub；社交平台、邮件和别的仓库见文末[社交平台与邮件](#社交平台与邮件)。

**水位线：`2027-01-02T19:07:21Z`**

水位线以前的外部留言都已读过，并在下面有去处。首次全量核对从 2026-12-08 起；更早的见 `archlang-lab` 的 2026-12-10 反馈分诊。

## 怎样核对

1. 把 `W` 设成上面的水位线运行。第一行打印的时间就是新水位线，**取开始时间，不取结束时间**，这样核对期间的新留言下次还会出现。

   ```bash
   W=2026-12-24T11:31:52Z; R=repos/ChanMeng666/archlang
   F='select(.user.login!="ChanMeng666" and .user.type!="Bot")'
   date -u +%FT%TZ
   gh api --paginate "$R/issues/comments?since=$W&per_page=100" --jq ".[]|$F|\"comment \(.updated_at) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/pulls/comments?since=$W&per_page=100" --jq ".[]|$F|\"line \(.updated_at) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/issues?state=all&since=$W&per_page=100" --jq ".[]|$F|\"thread \(.updated_at) \(.state) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/issues?state=all&since=$W&per_page=100" --jq '.[]|select(.pull_request)|.number' | tr -d '\r' |
     xargs -P 6 -I{} gh api --paginate "$R/pulls/{}/reviews?per_page=100" --jq ".[]|$F|select(.submitted_at>=\"$W\")|\"review \(.submitted_at) \(.state) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/discussions?per_page=100" --jq ".[]|$F|select(.updated_at>=\"$W\")|\"discussion \(.updated_at) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/discussions?per_page=100" --jq '.[].number' | tr -d '\r' |
     xargs -P 6 -I{} gh api --paginate "$R/discussions/{}/comments?per_page=100" --jq ".[]|$F|select(.updated_at>=\"$W\")|\"reply \(.updated_at) \(.user.login) \(.html_url)\""
   gh api --paginate "$R/comments?per_page=100" --jq ".[]|$F|select(.updated_at>=\"$W\")|\"commit \(.updated_at) \(.user.login) \(.html_url)\""
   ```

   全部是 REST，云端会话也能用。输出的种类：`comment` 正文留言，`line` 代码行评论，`thread` 外部用户开的 issue 或 PR 有变动，`review` 任一 PR 上的评审，`discussion` 外部用户开的讨论有变动，`reply` 讨论里的留言与嵌套回复，`commit` 提交上的评论。改过的旧留言也会列出。讨论逐个全读，不靠讨论自己的更新时间。**出现 `gh:` 或 `HTTP` 错误就是没查全，不抬水位线，重跑。** `hint:` 开头的行是 `gh` 的提示，不管它。看不到的：表情回应、已删除的留言、别的仓库里对我们的引用。
2. 每条都读全文，不只看开头。一条留言常有几个问题，逐个找去处：已有的卡、新卡、直接回答，或写明不做的理由。
3. 在下表更新或新增那一行。**每条都有了去处才能抬水位线**，两件事放在同一个 PR。来不及处理的先记进“待回复”，再抬。
4. 回复前看 `docs/agents/orchestration.md` § Starting and closing a task，再查相关裁定。

状态只用四种：**待回复**（对方说了话，我们没答）、**欠交付**（已答复，答应的事没做完）、**等对方**（问了对方，或请对方提 PR）、**已结**。

## 待回复

无。

## 欠交付

“对方最后留言”用来判断有没有新话：比它晚的就是没处理过的。

| 线程 | 对方最后留言（UTC） | 我们最后答复 | 欠什么 | 卡 | 何时再去回复 |
|---|---|---|---|---|---|
| [#2693](https://github.com/ChanMeng666/archlang/issues/2693) 同一层里各房间地面高低不同，luhtfiimanal | 12-30（#2733） | 01-02 11:44 | 他的[设计稿](design/room-floor-offset.md)已定稿，分支已评审。第一步已在 `main`（#2852），还没发布；[已告诉他](https://github.com/ChanMeng666/archlang/issues/2693#issuecomment-8306061119)，第二、三步请他来做 | [RM9.796](cards.md#rm9-796)、[RM9.975](cards.md#rm9-975) | 1.93.0 发布时 |
| [#2780](https://github.com/ChanMeng666/archlang/issues/2780)、[#2782](https://github.com/ChanMeng666/archlang/issues/2782) 厨房的岛台座位与电器高柜，bemky | 01-01 22:32 | 01-02 06:35 | 两份设计稿对方都同意了。岛台第一步随 1.91.0 发布，[已告诉对方](https://github.com/ChanMeng666/archlang/issues/2780#issuecomment-8300930593)；第二步是几条坐人的边，还没做。高柜的 `sections` 已在 `main`（#2861），[上次说的](https://github.com/ChanMeng666/archlang/issues/2782#issuecomment-8293568253)是排在岛台之后 | [RM9.957](cards.md#rm9-957)、[RM9.958](cards.md#rm9-958)、[RM9.890](cards.md#rm9-890) | 高柜发布时写在 #2782；岛台第二步发布时 |
| [#2836](https://github.com/ChanMeng666/archlang/issues/2836) 家具画成普通方框；台面按背线来画，LB-Mike | 01-02 15:05 | 01-02 15:06 | 他的[草图](https://github.com/ChanMeng666/archlang/issues/2836#issuecomment-8302978589)写成了[设计稿](design/worktop-back-line.md)，[他同意](https://github.com/ChanMeng666/archlang/issues/2836#issuecomment-8309736045)：接着做 `upper_cabinet`、`bookshelf`，任意角度以后再说（[RM-D511](rulings.md#rm-d511)）。[已答](https://github.com/ChanMeng666/archlang/issues/2836#issuecomment-8309759769)由我们做，第一部分发布时告诉他；它已在 `main`（#2863）。他的 #2849（`plainFurniture`）已随 #2861 合 | [RM9.1064](cards.md#rm9-1064)、[RM9.1115](cards.md#rm9-1115) 至 [RM9.1118](cards.md#rm9-1118) | 第一部分发布时 |
| [#2842](https://github.com/ChanMeng666/archlang/issues/2842) 玻璃推拉门 `slide both`，beijbom | 01-02 05:11（开帖） | 01-02 08:48（#2848） | 他的 #2848 已随 #2861 合，[收尾时说过](https://github.com/ChanMeng666/archlang/pull/2848#issuecomment-8303062701)。3D 里门扇还不会打开 | [RM9.1020](cards.md#rm9-1020)、[RM9.1108](cards.md#rm9-1108) | 发布时，在 #2842 写明版本 |
| [#2822](https://github.com/ChanMeng666/archlang/issues/2822) 三道以上厚薄不同的墙交于一点，LB-Mike | 01-02 07:33（#2837） | 01-02（#2837） | 他的 [#2837](https://github.com/ChanMeng666/archlang/pull/2837) 已随 #2861 合；[他最后一次修改](https://github.com/ChanMeng666/archlang/pull/2837#issuecomment-8301851310)之后还没有回他。issue 随合并自动关闭，改动还没发布 | [RM9.994](cards.md#rm9-994)、[RM9.1018](cards.md#rm9-1018)、[RM9.1088](cards.md#rm9-1088) 至 [RM9.1090](cards.md#rm9-1090) | 现在可以说已合入、随哪一版发布；再问他做不做 [RM9.1088](cards.md#rm9-1088) 至 [RM9.1090](cards.md#rm9-1090) |
| [#2839](https://github.com/ChanMeng666/archlang/issues/2839) 门的洞口、门扇和净宽，LB-Mike | 01-02 13:23（[#2857](https://github.com/ChanMeng666/archlang/pull/2857)） | 01-02 19:13 | 分四次做（[RM-D491](rulings.md#rm-d491)）。第一次是 `leaf` 和 `clear opening`：[请他改三处](https://github.com/ChanMeng666/archlang/pull/2857#issuecomment-8307915192)，改好后[已答](https://github.com/ChanMeng666/archlang/pull/2857#issuecomment-8311711080)都可以，我们补了两处小的。已随 #2863 合，[已告诉他](https://github.com/ChanMeng666/archlang/pull/2857#issuecomment-8314596390)，还没发布。其余三次由他提 | [RM9.1131](cards.md#rm9-1131) | 发布时 |
| [#2853](https://github.com/ChanMeng666/archlang/pull/2853) 本机运行的演练场从外面的页面取图，cweiske | 01-02 11:32（开帖） | 01-02 13:49 | [请他改四处](https://github.com/ChanMeng666/archlang/pull/2853#issuecomment-8307022768)，[已接受](https://github.com/ChanMeng666/archlang/pull/2853#issuecomment-8308307925)，随 #2861 合 | — | 发布时 |
| [#2855](https://github.com/ChanMeng666/archlang/pull/2855) 淋浴排水沟的设计稿，gerontec | 01-02 15:12 | 01-02 15:13 | 他[补了两边的坡度](https://github.com/ChanMeng666/archlang/pull/2855#issuecomment-8309876814)，[已接受](https://github.com/ChanMeng666/archlang/pull/2855#issuecomment-8309889285)，随 #2861 合。写法放进核心（[RM-D506](rulings.md#rm-d506)） | [RM9.1085](cards.md#rm9-1085) | 写法做完时 |
| [#2858](https://github.com/ChanMeng666/archlang/issues/2858) 按墙面写的衬墙伸进柱子里，cweiske | 01-02 14:14（开帖） | 01-02 14:17 | 端头多画了半个墙厚，[已答](https://github.com/ChanMeng666/archlang/issues/2858#issuecomment-8308838276)，答应发布时告诉他。已在 `main`（#2862） | [RM9.1106](cards.md#rm9-1106) | 发布时 |
| [#2859](https://github.com/ChanMeng666/archlang/issues/2859) 门窗站在墙厚里的哪个位置，cweiske | 01-02 14:40 | 01-02 14:50 | [他量到窗框](https://github.com/ChanMeng666/archlang/issues/2859#issuecomment-8309276921)；[已把写法告诉他](https://github.com/ChanMeng666/archlang/issues/2859#issuecomment-8309459525)（[RM-D510](rulings.md#rm-d510)），答应窗发布时告诉他。窗已在 `main`（#2862） | [RM9.1112](cards.md#rm9-1112)、[RM9.1113](cards.md#rm9-1113)、[RM9.1114](cards.md#rm9-1114) | 窗发布时；门和 3D 发布时 |
| [#2823](https://github.com/ChanMeng666/archlang/issues/2823) 只画一户时的共墙，LB-Mike | 01-01 18:40 | 01-01 | 答应并入 PS2.14：作者能写明哪道墙是共墙，它不算采光、窗要警告、门不算入口。[已答](https://github.com/ChanMeng666/archlang/issues/2823#issuecomment-8293568273)，没有日期，issue 开着 | [PS2.14](../plan-soundness/cards.md) | 有设计稿时 |
| [#2771](https://github.com/ChanMeng666/archlang/issues/2771) 库调用方跳过用不到的检查，LB-Mike | 12-31（#2775） | 01-01 | 已合，随 1.87.0 发布。[已告诉他](https://github.com/ChanMeng666/archlang/issues/2771#issuecomment-8268802854) | [RM9.882](cards.md#rm9-882) | 他再来时 |
| [#2731](https://github.com/ChanMeng666/archlang/issues/2731) 床边净空只管一侧、允许床头柜，LB-Mike | 12-31（#2753） | 12-31 | 他写的设计稿（#2736）和 `allow`（#2739）都已合，[已告诉他](https://github.com/ChanMeng666/archlang/pull/2739#issuecomment-8228991512)小处由我们收尾，已随 #2747 合入，随 1.85.0 发布并[告诉他](https://github.com/ChanMeng666/archlang/issues/2731#issuecomment-8237108375)。`clear left` 与 `clear right` 他写完了（#2753），随 1.86.0 发布，[已告诉他并关闭](https://github.com/ChanMeng666/archlang/issues/2731#issuecomment-8240872831)；此前[已答应并列出要点](https://github.com/ChanMeng666/archlang/issues/2731#issuecomment-8237783340) | [RM9.868](cards.md#rm9-868)（方角） | — |
| [#2613](https://github.com/ChanMeng666/archlang/issues/2613) 给一个点，由墙围出房间，cweiske | 01-02 13:59 | 01-02 14:02 | 他答了三个问题：厨房应到墙面；隔墙写短 70 mm 是有意的，靠端帽碰到外墙；门窗想从墙量到洞口近边。[已答](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8187604392)，近边的写法先出稿，不承诺；他又举了门窗从中线量的麻烦，[已答](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8189061086)。近边的[设计稿](design/opening-by-near-edge.md)已写好，[已请他看](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8197121983)。近边的写法已定要做，[已告诉他](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8206890572)。`face left` 已随 1.84.0 发布并[告诉他](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8220141596)。他又举了 `face left` 在一条直线上两面厚薄不同的墙相接处的麻烦，[已答](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8226794073)，他认可。从墙量到洞口近边、从墙围出房间已随 1.85.0 发布，[已告诉他并关闭](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8237107338)。01-02 他说 `from walls at` 另起一行就报错（[原话](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8308509939)），[已答并重新打开](https://github.com/ChanMeng666/archlang/issues/2613#issuecomment-8308570128)，答应发布时告诉他；已在 `main`（#2862）。还欠：厚薄不同的墙在一条直线上相接（RM9.852），做完再去那里说 | [RM9.1104](cards.md#rm9-1104)、[RM9.702](cards.md#rm9-702)、[RM9.852](cards.md#rm9-852)、[RM9.797](cards.md#rm9-797) 至 [RM9.800](cards.md#rm9-800) | 发布时；RM9.852 做完时 |
| [讨论 #1587](https://github.com/ChanMeng666/archlang/discussions/1587) 室外台阶，gerontec | 12-15（开帖） | 12-24 | 设计稿已合（#2094），问题已定（RM-D397）。三步都已合到 `main`（#2174、#2190、#2200），已随 1.76.0 发布：`steps` 子句、平面图、高差读数与 3D | [RM9.410](cards.md#rm9-410)、[RM9.432](cards.md#rm9-432) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/discussions/1587#discussioncomment-20687594)写法与读数，请他按测量核对。已随 1.76.0 发布并告知 |
| [#1146](https://github.com/ChanMeng666/archlang/pull/1146) 外部编辑器用的尺寸刻度（已合），LB-Mike | 12-04（PR） | 12-27 | Plan JSON 带上 `keep`，他的编辑器要用（`dims` 已有）；已随 1.80.0 发布并[告诉他](https://github.com/ChanMeng666/archlang/pull/1146#issuecomment-8110775556)，不欠 | [PS4.10](../plan-soundness/cards.md#fork-editor-evidence) | — |
| [讨论 #1924](https://github.com/ChanMeng666/archlang/discussions/1924) 真实住宅展示，gerontec | 12-23 08:00 | 12-23 | 他已把两栋房子换到不含街名的网址：[archlang-houses](https://gerontec.github.io/archlang-houses/)。链接已合到 `main`（#2157） | [RM9.423](cards.md#rm9-423) | 12-23 已[告诉对方](https://github.com/ChanMeng666/archlang/discussions/1924#discussioncomment-20660335)两栋都已上线，并问 #1383 那张停车测试图里的街名要不要也换掉。对方答复前不改那两个文件 |

## 等对方

| 线程 | 对方最后留言（UTC） | 我们最后答复 | 等什么 | 卡 |
|---|---|---|---|---|
| [讨论 #1575](https://github.com/ChanMeng666/archlang/discussions/1575) 真实住宅的缺口清单；IFC4 导出，gerontec | 01-02 12:25 | 01-02 19:05 | 他用自己的下游包 `archlang-ifc` 导出了 IFC4（一张图、一个校验器），[问了三件事](https://github.com/ChanMeng666/archlang/discussions/1575#discussioncomment-21016286)。[已答](https://github.com/ChanMeng666/archlang/discussions/1575#discussioncomment-21028585)：社区包是可以接受的答案，RM9.350 仍停放；导出方可以依靠的是 ADR 0031、`describe()`、Plan JSON 和 3D 场景的 schema；IFC4 对照表写成设计稿欢迎，不要求。收录要等他两样：README 里一句话（维护者没有审查过）和一张图。都有了，我们就收录，并在文档说“没有 IFC”的地方加链接 | [RM9.350](cards.md#rm9-350)、[RM9.411](cards.md#rm9-411)、[RM9.412](cards.md#rm9-412) |
| [讨论 #2860](https://github.com/ChanMeng666/archlang/discussions/2860) 一个数是工具算的还是 LLM 写的，gerontec | 01-02 17:16 | 01-02 17:18 | 三次都已答（[15:41](https://github.com/ChanMeng666/archlang/discussions/2860#discussioncomment-21022047)、[17:02](https://github.com/ChanMeng666/archlang/discussions/2860#discussioncomment-21024595)、[17:18](https://github.com/ChanMeng666/archlang/discussions/2860#discussioncomment-21025085)）：留在下游，用一份同样形状的清单，放在 `assumptions[]` 旁边，不加语法；没有工具读过的也列出来；每个工具的标记连着图的哈希；成套图纸由另外的工具做。他的清单查出一个散热器，材料表写 600、图里是 500。等他：缺尺寸链时另开 issue | — |
| [#2332](https://github.com/ChanMeng666/archlang/issues/2332) 墙的自由端止于端点，LB-Mike | 12-25 23:34（#2435） | 12-26 | 对方的 PR #2435 已合（2026-12-26）；已随 1.79.0 发布并[告诉对方](https://github.com/ChanMeng666/archlang/issues/2332#issuecomment-8093503488)，不欠 | [RM9.510](cards.md#rm9-510) |

## 已结

2026-12-08 以来外部用户开过或留过言、已读完、不欠东西的线程：#2834 与 #2841（查看器已收录；屋顶修复随 archlang-3d 0.24.1 发布，[已告诉他](https://github.com/ChanMeng666/archlang/pull/2841#issuecomment-8304914445)。#2834 开着，等他下一个请求，[RM9.1019](cards.md#rm9-1019)）、#2608（最多四条 `expect`，[对方确认好用](https://github.com/ChanMeng666/archlang/issues/2608#issuecomment-8305746456)，[RM9.885](cards.md#rm9-885)）、#2642（[对方确认好用](https://github.com/ChanMeng666/archlang/issues/2642#issuecomment-8305760305)）、讨论 #2060（按墙面写墙，[对方确认好用](https://github.com/ChanMeng666/archlang/discussions/2060#discussioncomment-21015204)，[RM9.700](cards.md#rm9-700)）、#2779（四个角的岛台够用，[对方确认后关闭](https://github.com/ChanMeng666/archlang/issues/2779#issuecomment-8293568224)）、#2773、#2812、#2784、#2778、#2783（随 1.90.0 发布并[告知](https://github.com/ChanMeng666/archlang/issues/2773#issuecomment-8282493192)）、#2545（对方确认后关闭）、#532、#1106、#1263、#1323、#1370（翼部与老虎窗的实测已进 [设计稿](design/rm9.78-combined-roofs.md)）、#1381、#1382、#1383、#1399、#1508、#1573、#1580、#1582、#1583、#1586、#1600、#1603、#1657、#1682、#1783、#1787、#1788、#1790、#1906、#1908、#2057、#2061、#2607、#2728、#2730、#2665、#2500、#2544、#2599，随 1.76.0 发布告知并关闭的 #1605、#1608、#1731、#1732、#1733、#1734、#1878、#1985、#2058、#2059、#2062、#2063、#2064、#2065、#2066、#2067、#2068、#2071、#2225、#2261、#2262、#2265、#2314，已合并并告知的 #2330，以及讨论 #1137、#1632。 #1909（逐层比较随 1.78.0 发布，推导状态的示范 #2455，[已告诉对方并关闭](https://github.com/ChanMeng666/archlang/issues/1909#issuecomment-8094091273)）、#2458 与他的 PR #2460（随 archlang-3d 0.18.0 发布，[已告诉对方](https://github.com/ChanMeng666/archlang/pull/2460#issuecomment-8110775134)）、#1980（工业提升门，随 1.80.0 发布，[已告诉对方并关闭](https://github.com/ChanMeng666/archlang/issues/1980#issuecomment-8110774695)）。

补列本次核到的已合并 PR：#2103（L 形墙角）、#2207（斜墙对齐与偏移）、#2240（屋顶平面）、#2253（近乎平行的墙交接处轮廓）、#2264（楼梯平台的级数与标高）、#2266（小半径弧墙内侧）。讨论 #2284 是节日致谢，无新增请求。

按社交台账的编号补列早期已结线程，具体分诊见页首所引的历史记录：#104、#105、#106、#109、#262、#265、#362、#363、#364、#365、#366、#367、#368、#369、#370、#533、#765、#767、#915（原 PR 关闭，替代修复 #919 已合并）、#1172、#1198、#1262。

已结的线程有新留言会在核对时重新出现，那时移回上面的表。

## 社交平台与邮件

GitHub 以外的网友反馈和互动（X、Reddit、Hacker News、LinkedIn、论坛、邮件、私信，以及别的 GitHub 仓库里的线程）按台账 `ChanMeng666/chanmeng-social-ledger`（私有）核对。逐条结论在机器可读的 [feedback-social.json](feedback-social.json)：每条公开的入站消息和反馈记录的台账编号、结论、对应的卡或理由。这里不抄原文。私信和邮件只写条数：编号里常有对方的姓名，编号、日期和人都只留在台账里。

**首次全量核对：2026-12-22，台账提交 `5631dac`。** 范围是话题为 archlang 的线程里的全部入站消息，共 668 条：公开的 617 条逐条列在 JSON 里，私信和邮件 51 条只记条数，都不需要开卡。本仓库 GitHub 上的 99 条按上面的 GitHub 水位线处理，在 JSON 里记为 `github_ledger`。

| 结论 | 条数 | 去处 |
|---|---|---|
| `new_card` | 4 | [RM9.414](cards.md#rm9-414)：下游 Blender 读取方（3drwny、zeffii）要的五个导出事实，只出核对稿 |
| `existing_card` | 29 | Show HN 的请求已在 `docs/backlog.md` 的 UF 条目和相应卡上；演练场楼层记在链接里是 [RM9.352](cards.md#rm9-352)；IFC 是 [RM9.350](cards.md#rm9-350)；导入是 [RM3.3](cards.md#rm3-3) |
| `github_ledger` | 99 | 本文件上面各表 |
| `not_actionable` | 536（含私信和邮件 51） | 只有称赞、转发或第三方提及，已公开答复的问题，对方自己工具里的讨论，推销与收录邀请，或只有一次且不满足既有触发条件的请求 |

同一天发出的 7 条回复也看过，只作背景，记在 `outbound_reviewed`。

<a id="social-review-1229"></a>

### 2026-12-29 复核与当前去处

按[公开编号与分类](feedback-social.json)核到台账提交 `6aff41fa998feefae565a6374d71a958eda987f2`，对照已发布的 v1.83.0 及当前主线。上表保留首次核对时的判断。下表中的 PR 说明已合入的工作，只有另标版本时才据此说明发布情况。新开的文档卡记录待办或取证条件。

- **入站共 857 条。** 公开 617 条加上按编号去重的 138 条，共 755 条。其中 `github_ledger` 191 条沿用页首独立水位，`existing_card` 35 条，`new_card` 10 条，`not_actionable` 519 条。新增 138 条中本仓库 GitHub 占 92 条，3 条指向新卡，其余 43 条无具体开发项。
- **私密 102 条。** `linkedin-dm` 77、`email` 17、`x-dm` 7、`reddit` 1，只记数量。改过的私信已复查，无明确额外开发项。公开消息的正文变动也已复查，未改变结论。本次对旧项的调整来自重新区分子问题和核对已有实现。
- **反馈记录另计。** 公开记录仍为 80 条，排除 1 条，私密记录仍为 3 条，均无新增。记录可拆分一条消息，也可合并几条消息，不加进入站总数。公开回复仅作背景。未留正文的来源只能据摘要分诊，不能当作原图或原始复现步骤。

10 条 `new_card` 入站消息对应累计 6 张卡。首次的 4 条同指 RM9.414。本次 3 条新增消息和 3 条旧消息形成 5 张卡，按[外联反馈顺序](v3.md#social)接续，斜列停车位不排期。

| 主题 | 进展与证据 | 仍需验证的边界或反例 |
|---|---|---|
| 客厅推拉门与无窗提示 | [RM9.528](cards.md#rm9-528)、[RM9.569](cards.md#rm9-569) 的采光修正已随 [#2428](https://github.com/ChanMeng666/archlang/pull/2428) 进入 v1.79.0。[RM9.718](cards.md#rm9-718) 补提示、解释与坡屋顶窗对照 | 无原图，门型未知。实心推拉门或玻璃门通内厅、冬园仍应报警。厚墙另见 [RM9.691](cards.md#rm9-691) |
| 自托管与 MCP 源码 | Product Hunt 的第二项和 Awesome-MCP 的源码问题合在 [RM9.719](cards.md#rm9-719)。从安装页区分本机、自己运行和官方托管 | 首项的免费、MIT、演练场免账号已见 `CompileSeam.vue`。短链会联网，后续目录换链只属收录，不承诺完全离线 |
| 纯 PNG 下载 | [RM9.720](cards.md#rm9-720) 查首次使用。PG-D5 保留一个 Share 菜单。[EMB.4](cards.md#emb-4) 的分享图片（#1613）可选署名 | 后来找到、成功复制或生成短链都不能证明纯 PNG 容易找。浏览器测试也不能代表真人首次使用 |
| 同一消息的内墙与开口 | [PS2.4 与 PS2.6](../plan-soundness/cards.md) 分别已有 `W_BOUNDARY_NO_WALL`（#204）和 `W_WET_ROOM_DOOR`（#199、#203） | 分别核对房间边界和湿区门。合法开放空间不能一概补墙，缺少原稿无法确认那张图已修 |
| 地方说法与简报 | [RM9.721](cards.md#rm9-721) 只核对代理如何理解露台楼层和外廊覆盖。澄清后改善的第二条为同例佐证 | 已指定楼层和覆盖就不追问。歧义影响画法时才说明假设或问一个问题，不向编译器加入地方别名 |
| 斜列车位和通道 | [RM9.722](cards.md#rm9-722) 仅一例，等第二个独立需求和可复核样图。#1383 有[室外面积表](cards.md#rm9-80)（#1464）和[分区着色](cards.md#rm9-80b) | [5.6 家具旋转](../../backlog.md) 或同面积不同朝向的停车图不能证明能数车位、核车道。Jev 集成仅为询问 |
| 改尺寸后自动重排 | [AF13](cards.md#af13) 按元素核旧值再编辑（#2004、#2007、#2202、#2267、#2350），[RM9.212](cards.md#rm9-212) 从编辑错误恢复（#2370） | 改宽一间房不保证相邻房间自行让位。自动布局见 [UF.6](../../backlog.md)，仍等触发 |
| 被放弃方案的理由 | [AF36](cards.md#af36) 核原约定与选稿（#2424），[AF37](cards.md#af37) 离线比较有限候选并保留拒因（#2541） | 只覆盖局部示例，换掉一个同样达标的选稿也要能识别。尚无完整的持久方案日志产品 |
| 阁楼、平台与连续楼梯 | [ST.4](cards.md#st-4) 转角踏步（#2204）、[RM9.355](cards.md#rm9-355) 阁楼净空提示（#2074 随 #2083 合）、[RM9.226](cards.md#rm9-226) 上下直跑衔接（#1999） | 能画转角不保证楼梯接上或头顶净空足够。未核实旧图，不宣称原场景已修 |
| Blender 读取方 | [RM9.414](cards.md#rm9-414) 的[五项设计核对](design/blender-reader-facts.md)已完成。[RM9.540](cards.md#rm9-540) 的读取说明随 #2415 合入，说明如何找墙、宿主与坐标 | 自动编号会重排。说明没有增加导出字段，多层构造、扇数、框深、独立楼板等仍等能指出具体错误的图 |

### 怎样找新的社交平台反馈

1. 取话题含 archlang 的线程中的入站消息，先分公开与私密。**`kind=dm` 一律排除在公开集合外**，即使存放位置或 `visibility` 看起来公开也一样。邮件、私密渠道、私密线程或私密存放的消息也排除。反馈记录只要引用一条私密消息，就整条按私密处理。
2. 全量比对公开编号与 `items[].id`，包括补录和后来加上话题的线程。复查 `ledger.commit` 以来改过的正文、摘要、公开性及移除项。日期可能不精确，各平台边界只作摘要，同步游标不能代替编号比对。
3. 公开反馈记录与 `feedback_records`、`excluded_feedback_records` 两组编号对照，复查新增和改动。逐个子项找去处。同一条入站消息只计一次，补充说明与回复不算独立需求。本仓库 GitHub 仍按页首流程核对。
4. 私密部分从同一提交起，在台账仓库里用 `git diff` 看 `ledger/messages-private/`、`ledger/threads.jsonl` 和 `ledger/feedback.jsonl`：复查新增、改动和移除，话题与公开性变化，以及引用私密消息的记录。新纳入话题的线程查全部入站。逐渠道重计，对照 `private_channels.reviewed_messages` 和 `reviewed_feedback_records`，净数不变也要查改动。这里只写数量，不记私密编号、日期、人员、路径或正文；**卡、PR 和提交说明里也不写**。
5. 对照发布版本、main 和活跃 PR，按未用编号开卡、关联已有卡或写明不做的理由。公开项只记编号、日期、平台、结论、卡号和简短理由码，不抄原文。公开与私密都核到同一提交后，再一起更新分类计数、各平台最新时间与同刻全部编号、提交号和复核日期。未入账的互动不在覆盖范围内。
