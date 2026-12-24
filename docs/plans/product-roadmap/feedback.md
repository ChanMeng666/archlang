# 外部沟通台账

外部用户在 issue、PR 和 discussion 里说了什么、我们答了没有、还欠什么。每个外部线程只在这里记一行，做法与验收在卡上。下面各表只覆盖本仓库的 GitHub；社交平台、邮件和别的仓库见文末[社交平台与邮件](#社交平台与邮件)。

**水位线：`2026-12-24T15:47:57Z`**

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
| [#1731](https://github.com/ChanMeng666/archlang/issues/1731) 跨层屋面，SunboX | 12-23 20:24 | 12-23 | 都已合到 `main`，未发布：烟囱（RM9.312）、谷线（#2079、3D #2115）、阁楼楼板与饰层（#2123）。**对方复测：两点都好了** | [RM9.314](cards.md#rm9-314)、[RM9.380](cards.md#rm9-380) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [#1732](https://github.com/ChanMeng666/archlang/issues/1732) 不对称双坡，SunboX | 12-24 08:26 | 12-24 | 都已合到 `main`，未发布：每侧的值（#2108）与 `verge`（随 #2112）、两坡逐一比较（#2121）、余下几处（#2136）；他那行写法能照原样编译。**对方复测：净高、`verge` 都对**；整层平顶的写法被拒（RM9.464）。余下的已合到 `main`（整层平顶的写法，#2247），未发布 | [RM9.207](cards.md#rm9-207)（RM-D292、RM-D295）、[RM9.464](cards.md#rm9-464) | 对方：“From my side, this issue is done”。发布后关（RM-D419） |
| [#2225](https://github.com/ChanMeng666/archlang/issues/2225) 墙线画在墙面以内（已关），LB-Mike | 12-23 19:06 | 12-24 | 对方摆了两边的理由。不改：薄墙会糊成一片，且全部图都会变 | 无卡 | 12-24 01:00Z 已回并关闭（所有者批准原文）。有真误导的图时重开 |
| [#1734](https://github.com/ChanMeng666/archlang/issues/1734) 屋顶平面图（已关），SunboX | 12-23 21:16（在 #2240） | 12-23 | 两项都已合到 `main`，未发布：地下室矮墙不再使图被拒（#2072），零点说明（#2080）。**对方复测：矮墙的例子好了，自家房子仍被拒**，另有独立棚屋不画；附补丁。对方 12-23 21:16Z 在 #2240 上跑了自家房子，屋顶平面图能画了。余下的已合到 `main`（RM9.462，#2240），未发布 | [RM9.378](cards.md#rm9-378)、[RM9.379](cards.md#rm9-379)、[RM9.462](cards.md#rm9-462) | #2240 合并并发布后告诉对方 |
| [#1878](https://github.com/ChanMeng666/archlang/issues/1878) 阁楼楼梯（已关），SunboX | 12-24 08:27 | 12-24 | 四处提示已合（#2074），未发布 | [RM9.355](cards.md#rm9-355) | 四处对方都复测过，都对。已结，随下次发布 |
| [#1733](https://github.com/ChanMeng666/archlang/issues/1733) 阁楼边线（已关），SunboX | 12-19 18:27 | 12-24 | 文档说法已改（#2083），随网站上线 | [RM9.382](cards.md#rm9-382) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/issues/1733#issuecomment-8026271691)。不欠东西 |
| [#1909](https://github.com/ChanMeng666/archlang/issues/1909) 与现状图比较，gerontec | 12-20 12:42 | 12-24 | 已合，未发布：屋面与屋面窗的比较（#2093）、改名后墙的配对（#2114）、写明比了哪些楼层（#2121）；推导状态的设计稿（#2100）。欠推导状态的实施 | [RM9.381](cards.md#rm9-381)、[RM9.308](cards.md#rm9-308)、[RM9.309](cards.md#rm9-309) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/issues/1909#issuecomment-8026272342)并贴设计稿。欠各楼层的比较（RM2.3）；落地才关 |
| [#1980](https://github.com/ChanMeng666/archlang/issues/1980) 工业提升门，gerontec | 12-20（开帖） | 12-24 | 设计稿已合（#2089），问题已定（RM-D397）。先等他的 PR，2026-12-30 起由我们做 | [RM9.340](cards.md#rm9-340)（RM-D367） | 12-24 [已贴设计稿](https://github.com/ChanMeng666/archlang/issues/1980#issuecomment-8026272967)，请他按真门核对，并说明等他的 PR 到 12-30 |
| [#2261](https://github.com/ChanMeng666/archlang/issues/2261) 门开在楼梯平台上，gerontec | 12-24 11:07 | 12-24 | 第一部分是他的 #2264，已合，未发布：`describe` 说出每个平台在第几级之后、标高多少。第二部分的设计稿已合（#2268），他已答复：下段其实长 1300，4.6 mm 的差可以，门画在下层可以，门高 2100。写法、读数、检查与进出已合（#2279、#2294、#2295），未发布。欠 3D 开洞、剖面与立面 | [RM9.473](cards.md#rm9-473)、[RM9.474](cards.md#rm9-474)、[RM9.478](cards.md#rm9-478) 至 [RM9.482](cards.md#rm9-482) | 12-24 [已回](https://github.com/ChanMeng666/archlang/issues/2261#issuecomment-8030827314)：门的写法照做，`risers` 等有人要，上层的虚线是可选项。12-25 [已告诉他](https://github.com/ChanMeng666/archlang/issues/2261#issuecomment-8038858326)能在 `main` 上用、还缺什么。发布时再说一次 |
| [#2262](https://github.com/ChanMeng666/archlang/issues/2262) 旋转踏步挡住门，SunboX | 12-24 09:05（开帖） | 12-25 | 3D 里的踏步已改成板（#2272），走看能穿过平台下方（#2298），都已合，未发布 | [RM9.476](cards.md#rm9-476)、[RM9.484](cards.md#rm9-484) | 合并后已告诉他。发布后由我们关（RM-D419） |
| [#2314](https://github.com/ChanMeng666/archlang/issues/2314) 门后的家具被说成挡门，LB-Mike | 12-24 16:08（开帖） | 12-25 | 报警留着，提示的文字要改，未开工 | [RM9.496](cards.md#rm9-496) | 12-25 [已回](https://github.com/ChanMeng666/archlang/issues/2314#issuecomment-8038967851)：说明了 60 mm 与 150 mm 的由来。合到 `main` 后告诉他，发布后关（RM-D419） |
| [#2265](https://github.com/ChanMeng666/archlang/pull/2265)、[#2266](https://github.com/ChanMeng666/archlang/pull/2266) 弧墙与急弯的墙面（已合），LB-Mike | 12-24（PR） | 12-24 | 都已合，未发布。两处少见的余项记在卡上 | [RM9.486](cards.md#rm9-486) | 已致谢并说明随下次发布。不欠答复 |
| [#1605](https://github.com/ChanMeng666/archlang/issues/1605) 推拉门在 3D 里停开，gerontec | 12-15（开帖） | 12-23 | 3D 停开已合（#2096），未发布 | [RM9.145](cards.md#rm9-145) | 发布后由我们关（RM-D419） |
| [#1608](https://github.com/ChanMeng666/archlang/issues/1608) 屋面窗与屋架，gerontec | 12-20 07:30 | 12-19 | 屋面窗（RM9.146）与 3D 里的洞、框和玻璃（#2111）已合，未发布；屋架留社区包 | [RM9.282](cards.md#rm9-282)（RM-D244、RM-D245） | 发布后由我们关（RM-D419）。他最后一条是确认，无须再答 |
| [#1985](https://github.com/ChanMeng666/archlang/issues/1985) 收录 hausverwaltung（已关），gerontec | 12-20 21:33 | 12-24 | 配图已上线（#2077） | [RM9.413](cards.md#rm9-413) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/issues/1985#issuecomment-8026274111)。不欠东西 |
| [讨论 #1587](https://github.com/ChanMeng666/archlang/discussions/1587) 室外台阶，gerontec | 12-15（开帖） | 12-24 | 设计稿已合（#2094），问题已定（RM-D397）。三步都已合到 `main`（#2174、#2190、#2200），未发布：`steps` 子句、平面图、高差读数与 3D | [RM9.410](cards.md#rm9-410)、[RM9.432](cards.md#rm9-432) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/discussions/1587#discussioncomment-20687594)写法与读数，请他按测量核对。随下次发布 |
| [#1146](https://github.com/ChanMeng666/archlang/pull/1146) 外部编辑器用的尺寸刻度（已合），LB-Mike | 12-04（PR） | 12-04 | Plan JSON 带上 `keep`，他的编辑器要用（`dims` 已有，他在 PR 正文里确认） | [PS4.10](../plan-soundness/cards.md#fork-editor-evidence) | 落地时 |
| [#2062](https://github.com/ChanMeng666/archlang/issues/2062) 平屋面浮在最高的墙上，SunboX | 12-23 20:25 | 12-24 | 已合到 `main`（#2106），未发布。**对方复测：好了**；另提到女儿墙后的平屋面写不了别的高度。余下的已合到 `main`（设计稿与整层平顶，#2247），未发布 | [RM9.417](cards.md#rm9-417)、[RM9.464](cards.md#rm9-464) | 12-24 [已回](https://github.com/ChanMeng666/archlang/issues/2062#issuecomment-8025982264)：平屋面高度已决定做（RM-D416）；写法已合（#2301），未发布。发布后关 |
| [#2063](https://github.com/ChanMeng666/archlang/issues/2063) 上层只盖一部分时墙不接屋面，SunboX | 12-23 20:25 | 12-23 | 已合到 `main`（#2107），未发布。**对方复测：好了** | [RM9.418](cards.md#rm9-418) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [#2064](https://github.com/ChanMeng666/archlang/issues/2064) 重叠室外面的条纹，SunboX | 12-23 20:25 | 12-23 | 已合到 `main`（#2120），未发布。很大的场地与楼上走看可能仍有条纹（未在显卡上看过）。**对方复测：条纹没了**，约 74 × 63 m 的自家地块也没有 | [RM9.419](cards.md#rm9-419)、[RM9.437](cards.md#rm9-437) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [#2065](https://github.com/ChanMeng666/archlang/issues/2065) 多边形坡屋面作用于上一层，SunboX | 12-23 20:25 | 12-24 | 设计稿已合（#2085）。3D 实施已合到 `main`（#2170），未发布。**对方复测：能用**；希望几片合起来盖住一个房间也算 | [RM9.420](cards.md#rm9-420)、[RM9.465](cards.md#rm9-465) | 12-24 01:00Z 已回：已列为 RM9.465；已合（#2283），12-24 已告诉他。发布后关 |
| [#2066](https://github.com/ChanMeng666/archlang/issues/2066) 楼梯不画栏杆，SunboX | 12-23 20:25 | 12-23 | 已合到 `main`，未发布：`stair … rail`（#2112）与 3D（#2134）。**对方复测：好了** | [RM9.421](cards.md#rm9-421) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [#2071](https://github.com/ChanMeng666/archlang/issues/2071) 3D 画出坡地，SunboX | 12-23 20:25 | 12-23 | 第一步已合到 `main`（#2116），未发布：写了 `ground` 时，室外面、围栏与家具落到该标高。第二步 `terrain` 也已合到 `main`（#2163），未发布。对方说不急，屋面更要紧，愿意用自家房子试分支。**对方复测：很好，这条在对方看来已完成**；裸地颜色一条小意见 | [RM9.427](cards.md#rm9-427)、[RM9.428](cards.md#rm9-428)、[RM9.466](cards.md#rm9-466) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [#2067](https://github.com/ChanMeng666/archlang/issues/2067) 墙身老虎窗，SunboX | 12-24 08:29 | 12-24 | 都已合到 `main`，未发布。**对方复测：两种情况都对。** 阁楼的净高也读翼部屋面了（#2270，余项 #2299），未发布 | [RM9.429](cards.md#rm9-429)、[RM9.430](cards.md#rm9-430)、[RM9.461](cards.md#rm9-461)、[RM9.463](cards.md#rm9-463)；[RM9.475](cards.md#rm9-475) | 12-24 [已回](https://github.com/ChanMeng666/archlang/issues/2067#issuecomment-8027668549)：老虎窗已做完；阁楼另列一卡，不算在这个 issue 里，12-24 已告诉他做完。发布后关 |
| [#2068](https://github.com/ChanMeng666/archlang/issues/2068) 墙上有窗时楼梯多出栏杆，SunboX | 12-23 20:25 | 12-23 | 已合到 `main`（#2109），未发布。**对方复测：好了** | [RM9.425](cards.md#rm9-425) | 12-23 21:39Z 所有者同意后关闭，随下次发布 |
| [讨论 #2060](https://github.com/ChanMeng666/archlang/discussions/2060) 按内净尺寸写房间，cweiske | 12-23 05:36 | 12-23 | 已给可用的写法，也答了他的长例子。欠净尺寸的语法 | [RM9.87](cards.md#rm9-87) | 落地时 |
| [讨论 #1924](https://github.com/ChanMeng666/archlang/discussions/1924) 真实住宅展示，gerontec | 12-23 08:00 | 12-23 | 他已把两栋房子换到不含街名的网址：[archlang-houses](https://gerontec.github.io/archlang-houses/)。链接已合到 `main`（#2157） | [RM9.423](cards.md#rm9-423) | 12-23 已[告诉对方](https://github.com/ChanMeng666/archlang/discussions/1924#discussioncomment-20660335)两栋都已上线，并问 #1383 那张停车测试图里的街名要不要也换掉。对方答复前不改那两个文件 |

## 等对方

| 线程 | 对方最后留言（UTC） | 我们最后答复 | 等什么 | 卡 |
|---|---|---|---|---|
| [#2058](https://github.com/ChanMeng666/archlang/issues/2058) 两道墙的 L 形转角，LB-Mike | 12-23 19:00（在 #2103） | 12-23 | 12-23 21:39Z 已在 #2103 答复，用我们这份。已合到 `main`（#2103），未发布。发布后由我们关（RM-D419） | [RM9.424](cards.md#rm9-424) |
| [#2059](https://github.com/ChanMeng666/archlang/issues/2059) 斜墙的 `keep align`、`keep offset`，LB-Mike | 12-23（推新版） | 12-23 | 对方的 #2207 已合到 `main`，未发布。对方另一份 #2253（墙几乎重合时轮廓没闭合）也已合。12-23 已致谢；对方 12-24 问做法有什么可改进，[已答](https://github.com/ChanMeng666/archlang/pull/2253#issuecomment-8025982916) | [RM9.426](cards.md#rm9-426) |
| [讨论 #1575](https://github.com/ChanMeng666/archlang/discussions/1575) 真实住宅的缺口清单，gerontec | 12-14（开帖） | 12-22 | 剩下的几项里哪一项最痛；其中单层 3D 导出已合（#2086），未发布 | [RM9.411](cards.md#rm9-411)、[RM9.412](cards.md#rm9-412) |

## 已结

2026-12-08 以来外部用户开过或留过言、已读完、不欠东西的线程：#532、#1106、#1263、#1323、#1370（翼部与老虎窗的实测已进 [设计稿](design/rm9.78-combined-roofs.md)）、#1381、#1382、#1383、#1399、#1508、#1573、#1580、#1582、#1583、#1586、#1600、#1603、#1657、#1682、#1783、#1787、#1788、#1790、#1906、#1908、#2057、#2061，以及讨论 #1137、#1632。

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

### 怎样找新的社交平台反馈

1. 在私有台账里列出话题为 archlang 的线程中的公开入站消息（`ledger/messages-private/` 以外）。编号不在 `feedback-social.json` 的 `items[].id` 里的，就是还没处理的。
2. 按编号比，不按日期比：有的日期没有时间或只是近似，后补记的消息可能排在边界之前。各平台的边界只是摘要。台账的同步游标可能落后于已记录的消息，不要用它判断。
3. 台账里关于 ArchLang 的反馈记录，编号不在 `feedback_records` 或 `excluded_feedback_records` 里的，也要处理；引用私信或邮件的记录按第 4 步。已处理的消息如果在 `ledger.commit` 之后改过原文，重新读一遍。
4. 私信和邮件：在台账仓库里，从上次核对的提交（JSON 里的 `ledger.commit`）起，用 `git diff` 看 `ledger/messages-private/`、`ledger/threads.jsonl` 和 `ledger/feedback.jsonl`。没处理的有三种：话题为 archlang 的线程里新增或改动的入站消息；后来才标上 archlang 话题的私信线程里的全部入站消息；新增或改动的、引用私信或邮件的 ArchLang 反馈记录。这里只更新条数；公开消息也核对到同一提交之后，才更新提交号。
5. 每条给出结论：新卡（用 `cards.md` 里下一个空着的 RM9 编号）、已有的卡，或不做并写明理由。在同一个改动里追加到 JSON 并更新边界。
6. JSON 里只写公开消息的编号、结论、卡号和简短的英文理由码，不写消息原文。本仓库公开，私信和邮件的编号、日期、姓名都不写进来，卡、PR 和提交说明里也不写。

台账看不到的：从未记入台账的互动；部分 Reddit、LinkedIn 正文没有逐字保存，只能按台账备注判断。
