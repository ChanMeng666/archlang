# 外部沟通台账

外部用户在 issue、PR 和 discussion 里说了什么、我们答了没有、还欠什么。每个外部线程只在这里记一行，做法与验收在卡上。下面各表只覆盖本仓库的 GitHub；社交平台、邮件和别的仓库见文末[社交平台与邮件](#社交平台与邮件)。

**水位线：`2026-12-29T09:14:01Z`**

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
| [#2613](https://github.com/ChanMeng666/archlang/issues/2613) 给一个点，由墙围出房间，cweiske | 12-29 08:46（开帖） | 12-29 | 已答会做、先定写法。欠：设计稿与实现 | [RM9.695](cards.md#rm9-695) | 设计稿合并时，请他看写法 |
| [#2608](https://github.com/ChanMeng666/archlang/issues/2608) 在代码里压下一条警告，cweiske | 12-29 08:34 | 12-29 | `expect` 已随 1.83.0 发布，他用上了，但编辑器里仍整条显示。欠：一个不列出预期警告的开关；厚墙误报没有入口；让人更容易找到 `expect` | [RM9.697](cards.md#rm9-697)、[RM9.691](cards.md#rm9-691)、[RM9.694](cards.md#rm9-694) | 随版本发布时 |
| [#2607](https://github.com/ChanMeng666/archlang/issues/2607) 演练场里标出墙，cweiske | 12-29 08:37 | 12-28 | 已答他图上少一段尺寸的原因和改法。欠：标出墙；尺寸线自己分对 | [RM9.692](cards.md#rm9-692)、[RM9.693](cards.md#rm9-693) | 上线时 |
| [#2545](https://github.com/ChanMeng666/archlang/issues/2545) 小房子的立面超限，SunboX | 12-28 13:05 | 12-28 | 超限已修；五张图丢坡屋顶的问题随 1.83.0（3D 0.20.1）修好并[告诉他](https://github.com/ChanMeng666/archlang/issues/2545#issuecomment-8157484543) | [RM9.668](cards.md#rm9-668)、[RM9.687](cards.md#rm9-687) | 他确认五张图都有屋顶后关闭 |
| [讨论 #1587](https://github.com/ChanMeng666/archlang/discussions/1587) 室外台阶，gerontec | 12-15（开帖） | 12-24 | 设计稿已合（#2094），问题已定（RM-D397）。三步都已合到 `main`（#2174、#2190、#2200），已随 1.76.0 发布：`steps` 子句、平面图、高差读数与 3D | [RM9.410](cards.md#rm9-410)、[RM9.432](cards.md#rm9-432) | 12-24 [已告诉对方](https://github.com/ChanMeng666/archlang/discussions/1587#discussioncomment-20687594)写法与读数，请他按测量核对。已随 1.76.0 发布并告知 |
| [#1146](https://github.com/ChanMeng666/archlang/pull/1146) 外部编辑器用的尺寸刻度（已合），LB-Mike | 12-04（PR） | 12-27 | Plan JSON 带上 `keep`，他的编辑器要用（`dims` 已有）；已随 1.80.0 发布并[告诉他](https://github.com/ChanMeng666/archlang/pull/1146#issuecomment-8110775556)，不欠 | [PS4.10](../plan-soundness/cards.md#fork-editor-evidence) | — |
| [讨论 #2060](https://github.com/ChanMeng666/archlang/discussions/2060) 按内净尺寸写房间，cweiske | 12-29 08:54 | 12-29 | `clear` 已随 1.79.0 发布。新问题：各墙厚薄不一时只能自己画墙，坐标在中线上，处处要手算。欠：按墙面写墙 | [RM9.696](cards.md#rm9-696) | 设计稿合并时，请他看写法 |
| [讨论 #1924](https://github.com/ChanMeng666/archlang/discussions/1924) 真实住宅展示，gerontec | 12-23 08:00 | 12-23 | 他已把两栋房子换到不含街名的网址：[archlang-houses](https://gerontec.github.io/archlang-houses/)。链接已合到 `main`（#2157） | [RM9.423](cards.md#rm9-423) | 12-23 已[告诉对方](https://github.com/ChanMeng666/archlang/discussions/1924#discussioncomment-20660335)两栋都已上线，并问 #1383 那张停车测试图里的街名要不要也换掉。对方答复前不改那两个文件 |

## 等对方

| 线程 | 对方最后留言（UTC） | 我们最后答复 | 等什么 | 卡 |
|---|---|---|---|---|
| [#2332](https://github.com/ChanMeng666/archlang/issues/2332) 墙的自由端止于端点，LB-Mike | 12-25 23:34（#2435） | 12-26 | 对方的 PR #2435 已合（2026-12-26）；已随 1.79.0 发布并[告诉对方](https://github.com/ChanMeng666/archlang/issues/2332#issuecomment-8093503488)，不欠 | [RM9.510](cards.md#rm9-510) |
| [讨论 #1575](https://github.com/ChanMeng666/archlang/discussions/1575) 真实住宅的缺口清单，gerontec | 12-14（开帖） | 12-22 | 剩下的几项里哪一项最痛；其中单层 3D 导出已合（#2086），已随 1.76.0 发布 | [RM9.411](cards.md#rm9-411)、[RM9.412](cards.md#rm9-412) |

## 已结

2026-12-08 以来外部用户开过或留过言、已读完、不欠东西的线程：#532、#1106、#1263、#1323、#1370（翼部与老虎窗的实测已进 [设计稿](design/rm9.78-combined-roofs.md)）、#1381、#1382、#1383、#1399、#1508、#1573、#1580、#1582、#1583、#1586、#1600、#1603、#1657、#1682、#1783、#1787、#1788、#1790、#1906、#1908、#2057、#2061、#2500、#2544、#2599，随 1.76.0 发布告知并关闭的 #1605、#1608、#1731、#1732、#1733、#1734、#1878、#1985、#2058、#2059、#2062、#2063、#2064、#2065、#2066、#2067、#2068、#2071、#2225、#2261、#2262、#2265、#2314，已合并并告知的 #2330，以及讨论 #1137、#1632。 #1909（逐层比较随 1.78.0 发布，推导状态的示范 #2455，[已告诉对方并关闭](https://github.com/ChanMeng666/archlang/issues/1909#issuecomment-8094091273)）、#2458 与他的 PR #2460（随 archlang-3d 0.18.0 发布，[已告诉对方](https://github.com/ChanMeng666/archlang/pull/2460#issuecomment-8110775134)）、#1980（工业提升门，随 1.80.0 发布，[已告诉对方并关闭](https://github.com/ChanMeng666/archlang/issues/1980#issuecomment-8110774695)）。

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
