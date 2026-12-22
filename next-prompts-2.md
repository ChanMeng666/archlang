# 下一阶段提示词（2026-12-23 第二版）

第一批 5 段（RM9.381、RM9.376、RM9.419、RM9.417、RM0.7c）和「R · 审查并合并」仍用 next-prompts.md 里的。那份文件的「第二批」作废，由下面 10 段取代。

## A · 安装页、社区链接、Markdown 插件（#2057、#2061、#1985、讨论 #1924）

贴到：**本机 Claude Code，在 D:\github_repository\archlang 打开的新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【本机规则】我已在 2026-12-23 决定：这几张卡由本机 Claude Code 实施，这是对「本机不再开发」的例外，不用再问我。仓库在 D:\github_repository\，chanmeng-ops 也在那里。不在主检出里改文件：先 fetch，再从 origin/main 建自己的 git worktree，放在 D:\.claude-scratch\<日期>\<短名>\ 下，在里面跑 npm ci 和 npm run build。这台电脑只有约 15 GB 内存，重命令一次只跑一个，空闲内存低于 4 GB 时先等。做完列出你建的临时文件，问我删不删。
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
1. RM9.422（#2057、#2061）：给文档站加一页安装说明，/reference 右侧目录显示到第三级标题。读者想用自己的编辑器写图、不用 AI。先读 .claude/rules/sites.md。在 1440 和 375 两种宽度截图看过。不改 skills/，不手改 docs/cli-reference.md。
2. RM9.416 第一个 PR：去掉 packages/markdown 的 private，改掉「Not published yet」，用 npm pack 的成品在仓库外两个空目录各实装一次。
3. RM9.423 和 RM9.413 合成一个 PR（同改 site-shared/community.json）：链接 gerontec 的房子，补 hausverwaltung 的配图。先打开原页和原图，确认没有住址等个人信息。
4. RM9.416 首版发布：第一个 PR 合并后，从合并后的 main 备好成品，停下来，一步一步教我用 2FA 发布。登录、验证码和发布命令由我自己操作，你不代登录，不建令牌。
5. RM9.416 第二个 PR：确认 npm 上能装到首版后才开。release.yml 加独立作业，embed.md 和根 README 加安装写法。PR #2069 也在改 release.yml，先看它合了没有，以它合并后的版本为准。可信发布者现在不登记，等核心下次发布前再登记。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## B · 演练场（#1788、X 上用户反馈的短链）

贴到：**本机 Claude Code，在 D:\github_repository\archlang 打开的另一个新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【本机规则】我已在 2026-12-23 决定：这几张卡由本机 Claude Code 实施，这是对「本机不再开发」的例外，不用再问我。仓库在 D:\github_repository\，chanmeng-ops 也在那里。不在主检出里改文件：先 fetch，再从 origin/main 建自己的 git worktree，放在 D:\.claude-scratch\<日期>\<短名>\ 下，在里面跑 npm ci 和 npm run build。这台电脑只有约 15 GB 内存，重命令一次只跑一个，空闲内存低于 4 GB 时先等。做完列出你建的临时文件，问我删不删。
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
1. RM9.285（#1788）：把 describe() 移出嵌入页的首载路径。报告人已说由我们做。前后都跑 npm run size:embed，给出三条路径的实测。不上调任何体积上限，下调留给协调者。
2. RM9.352（X 上的用户反馈）：刷新和短链都保留所选楼层。已发出的链接打开结果不变，短链 id 不变。
3. RM9.356：Checks 面板和主图读同一套组件库。复现：打开 examples/showcase/kit-of-parts.arch，三个导入都报 E_IMPORT_NOT_FOUND。
4. RM9.357：选中 Checks 条目后看得见图上的部位。先证实缺口，都已通过就只补回归测试。
每张都在真实浏览器里走一遍，桌面和 390 宽各一次。
另外，RM9.419（#2064）的 PR 出现后，用这台电脑的显卡验证一次：打开 Riverside House 的 3D，拉近栈桥，看它还会不会被河面盖住。软件渲染看不出这个问题。结果和截图告诉我，不改那个 PR。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## C · 3D 的墙、楼梯、屋面窗（#2063、#2068、#1608）

贴到：**Claude 云端，环境 ArchLang，新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
先读 .claude/rules/archlang-3d.md。RM9.417（#2062）由 Codex 在做，改同一个 mesh/build.ts。它合并了就从 main 开始；只有 PR 就叠在它上面；连 PR 都没有就停下告诉我。
1. RM9.418（#2063）：上层只盖住一部分时，其余的墙接到屋面。用 issue 里的 loft.arch 当夹具：阁楼以外的山墙到 5071 mm，阁楼下的墙不变。
2. RM9.425（#2068）：靠墙的楼梯不因墙上有窗而多出栏杆。用 issue 里的 stair-window.arch 当夹具：有窗、无窗时左侧都读作 wall，换成门仍为 open。
3. RM9.282（#1608）：屋面窗在 3D 里开洞、装框和玻璃。先看 #1608 有没有人说要自己提 PR，有就跳过。
不更新关键帧基线，不改核心，不做 RM9.314、RM9.420、RM9.421。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## D · 主屋与翼部的谷线、阁楼楼板穿出屋面（#1731，也关系到 #1734）

贴到：**Claude 云端，环境 ArchLang，新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
1. RM9.314：两片坡面求交出谷线。拆成两个 PR。第一个只改核心：求交、净高、增量导出 valleys。第二个让 3D 和屋顶平面图读同一个结果；动手前先看 RM9.418、RM9.425、RM9.282、RM9.378 的 PR，它们改同一批 3D 文件，要等它们合并或叠在上面。按卡片，带翼部的现有方案数值会变，逐条写旧值和原因；不带翼部的逐字节不变。
2. RM9.380：阁楼楼板和饰层不再穿出坡屋面，接在第二个 PR 之后。先核对形状和接口，确缺核心字段就停下写提案。
用 SunboX 在 #1731 给的数核对：翼脊延到约 y 7039，谷脚约在 y 5404。做完告诉我：带翼部的屋顶平面图能不能对外展示。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## E · 比较两份图时看得见屋面（#1909）

贴到：**Claude 云端，环境 ArchLang，新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
RM9.381（#1909）由另一个会话在做，改同一个 src/impact.ts。它合并了就从 main 开始；只有 PR 就叠在它上面；都没有就先做 src/diff.ts，最后再接 impact。
1. RM9.308：diffPlans 和 impact 比较屋面与屋面窗。先写明配对规则再写代码。用报告人那样的多层方案先核对「只比最低一层」会不会让屋面根本比不到；会的话停下告诉我。
2. RM9.309：由现状图推导 status 的设计稿。只写稿，不写代码，写明「不做推导」的选项。
不改已有字段，不加语法，不做 PS4.6。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## F · 阁楼楼梯提示、外环检查的说法（#1878、#1733）

贴到：**Claude 云端，环境 ArchLang，新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
1. RM9.355（#1878 的余项）：四处提示照卡片逐项做。开工前读 RM9.329，避免文字打架。
2. RM9.382（#1733 的余项）：说明外环检查没报警不等于房子封闭，并用测试钉住四格对照。不为了让示例报警而删掉合法豁免。
3. 还有余力再做屋面检查的评审余项 RM9.281、RM9.324、RM9.328、RM9.329，合成一个 PR，先做会误报或漏报的条目。
不碰 src/lint/rules/furniture.ts（RM9.376）。检查结果在现有示例上有变化时，逐条解释；要改金标就停下问我。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## G · 五份设计稿，都来自用户反馈（#1732、#1980、#2065、#2066、讨论 #1587）

贴到：**Claude 云端，环境 ArchLang，新会话**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
五张卡都只写设计稿，不写实现代码。每张一个分支、一个 PR，稿子放 docs/plans/product-roadmap/design/，做完一张直接做下一张。顺序：
1. RM9.207（#1732）：双坡屋面两侧不同的值，和单独的山墙挑出 verge。语法已由 RM-D292、RM-D295 定，稿里只补落地步骤、反例和 spec 字节的来处。
2. RM9.420（#2065）：3D 里带坡度的 roof polygon 也作用于上一层。只在 3D 内。
3. RM9.340（#1980）：工业提升门的开启位置。
4. RM9.421（#2066）：楼梯不画栏杆或只画一侧。两种做法都比较，说明会不会改变已写的方案。
5. RM9.410（讨论 #1587）：室外入口台阶。
每份稿都写：现状的实测、推荐做法、被放弃的做法、spec.llm.md 增减多少字节、不写新形式时逐字节不变的证明办法、拆成几个 PR。不抬 spec 上限。最后给我一张表：每份稿需要我定的事、你的建议、理由，我逐条回复。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## H · 屋顶平面图、单层导出（#1734、讨论 #1575）

贴到：**Codex 云端，环境 ArchLang，新任务（RM9.419 或 RM9.417 交了 PR 后发）**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
先读 .claude/rules/archlang-3d.md。
1. RM9.378（#1734）：地下室的矮墙不再让屋顶平面图被拒。先计费再筛选，不抬 2,000,000 的上限。20 道墙的例子要在原上限内出图，与没有矮墙时逐项对照。
2. RM9.379（#1734）：说明并测试 datum level 怎样把屋顶图的零点换到首层。不加语法。
3. RM9.411（讨论 #1575）：archlang3d build 加 --storey，与 view 同名同义。按房间导出写不清边界就不做。
不改 mesh/build.ts，不做谷线 RM9.314。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.367、RM9.175（标注与居住面积表）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## I · 半径重复标注、居住面积表悄悄丢失

贴到：**Codex 云端，环境 ArchLang，新任务（第一批两个 Codex 任务都交了 PR 后发）**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
按下面的顺序连续做，每张卡一个分支、一个 PR，做完一张直接做下一张，不用等我。前一张还没合并、又改同一批文件时，从前一张的分支接着建，PR 仍指向 main，正文第一行写「叠在 #号 之上，先合它」。某一张卡住就写明原因，跳过它和依赖它的，继续做其余的。
1. RM9.367：同一条半径标注，手写的和自动的只画一次。复现：examples/library.arch 里 R8000 画了两次。我已同意更新受影响的金标（RM-D390），只限重复标注消失带来的变化，在 PR 里逐个列出文件和原因，有别的变化就停下问我。不按显示文字或圆心半径全局去重，不改示例来绕过。
2. RM9.175：居住面积表的坐标超出范围时，按 E_OUT_OF_RANGE 的规矩报告，不再悄悄丢掉。先构造出会丢表的输入，复现不了就停下说明。
其他会话同时在做，不要碰它们的文件（自动生成的文件和 CHANGELOG 除外）：RM9.417、RM9.418、RM9.425、RM9.282（packages/archlang-3d/src/mesh/）；RM9.314、RM9.380（核心的屋面求交与净高）；RM9.381、RM9.308（src/impact.ts、src/diff.ts）；RM9.355、RM9.382（楼梯与外环的检查）；RM9.378、RM9.379、RM9.411（packages/archlang-3d/src/roofplan/ 和 src/cli/）；RM9.285、RM9.352、RM9.356、RM9.357（playground/）；RM9.422、RM9.423、RM9.413、RM9.416（docs-site/、site-shared/、packages/markdown/）；RM9.419（3D 的 replay/mount.ts）；RM9.376（src/lint/rules/furniture.ts）。不在 issue 或讨论里回复，写好英文草稿放进汇报。
```

## J · 连续改图交接的最小实验

贴到：**Claude 云端，环境 ArchLang，新会话（A 到 I 都发完、额度还有余时发）**

```text
【身份】你负责实现一张 ArchLang 卡，从读卡做到 PR 的 CI 全绿。
【先读】按顺序，只读和任务有关的部分：
1. chanmeng-ops/AGENTS.md（共享规则）
2. archlang/AGENTS.md 和 archlang/docs/agents/cloud.md（门禁、合并、哪些事只有我能做；和别处冲突时以仓库为准）
3. 需要跨仓库资料时，在 ChanMeng666 目录运行 node scripts/build-archlang-context.mjs --find <主题>
4. archlang/docs/agents/orchestration.md 的 Executor contract 一节
【任务】
1. 选卡：最后一行写了卡号就做那张；没写就运行 npm run -s lookup -- next，取第一张依赖已满足、没有 open PR 的卡。用 npm run -s lookup -- <卡号> 读原文。
2. 认领：从最新的 origin/main 建分支，尽早开 PR，标题带卡号。用 draft；Claude 云端没法把 draft 转为 ready，所以直接开普通 PR，正文写明「进行中」。
3. 实现：只做这张卡的范围，配上能证明它的测试。前提和代码对不上、或要改别人正在改的文件时，停下说明。
4. 验证：在会话里只跑 npm run check:quick（改了文档或网站再加 npm run docs:build），并用 npm run cli -- compile|describe|lint --json 证明行为。其余测试交给 CI。
5. push 后看 CI，红了就修，直到全绿。最后把 draft 转为 ready；开的是普通 PR 就把正文的「进行中」改成「可审查」。
【授权】可以 commit、push 你自己的分支、开 PR，不用再问我。分支前缀按你所在的平台：Claude 用 claude/，Codex 用 codex/。不碰别人的分支，不 force-push。
【边界】不合并，不发版，不打标签。不改 cards.md，不手改生成文件，不为了变绿去更新金样或削弱断言。卡外的问题写进 PR 正文的「卡外发现」，不顺手改。
【PR 正文】改了什么和为什么、对照完成标准逐条的证据、风险分级（node scripts/risk-tier.mjs origin/main）、希望审查者重点看的地方。
【汇报】用中文，先说结论：做完了什么（附链接）、没做完什么、需要我决定什么。没跑过的检查照实说没跑。
【本次指定】（可留空，留空就按上面的默认做）：
RM9.415。这张卡不改产品代码：用 npm 上最新发布的版本做，自造一份住宅小图。impact 不比较上层的问题在已发布版本里还在，按卡片记为已知漏报。失败和放弃的记录一条不删。代理的角色用你自己的子代理扮演，不用 Fable，不调用付费评测或外部模型 API。结果和夹具写进私有的 archlang-lab，用它自己的分支和 PR；公开仓库里不写结论，也不开 PR。没有附上 archlang-lab 就先停下告诉我。结束时告诉我两组各错几次、返工几次，以及要不要重看 AF54 到 AF57。
```
