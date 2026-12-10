# 恢复点：公开示例与 3D 预览重做

新会话从这里开始读：先读本文，再读 [`README.md`](README.md)（§1 裁定 SR-D1…SR-D10、§4a 全部问题卡、§4b 排期）。动手前用 `gh pr list`、`git log origin/main`、`gh pr list -R ChanMeng666/archlang-showcase` 核对状态，本文写完后状态可能已经变了。全部开发排期的总恢复点是 [`../product-roadmap/handoff.md`](../product-roadmap/handoff.md)，那里有一行指向本文。

## 1. 现在在哪

| 部分 | 状态 |
|---|---|
| 已做的部分（展示集、B 波、SR4、SR5、SR6、SR2c、D 波已做的卡、1.70.0 至 1.72.1 的发版读数） | 原样在 `archlang-lab/plans/showcase-redesign/handoff-history.md`（§1 表行） |
| ArchCanvas 升到 1.71.0 | **所有者 2026-12-05 决定暂缓**，ArchCanvas 仍是 `archlang ^1.69.0`、`archlang-3d ^0.10.0`。它的规则要求编译器升级跑一次付费评测、所有者先看费用；所有者再提出前不要开始 |

公开面：首页、/3d、/examples 的展示部分、playground（默认 riverside-house）、/gallery、README 与 npm、VS Code 的 README、主站 /showcase（从展示仓库同步）都已是新方案。**还在用旧图的：** /examples 与 /3d 里展示集之后的旧方案、README 的 5 张展示图仍是整张 A3 图纸（SR4c.6）。

## 2. 已合并的 PR（本计划）

已移到 `archlang-lab/plans/showcase-redesign/handoff-history.md`，原样。以 `gh pr list --state merged` 与 `git log origin/main` 为准。

## 3. 剩下的任务（按这个顺序）

### 3.1 已做完的阶段（SR5、SR6、SR2c）

已移到 `archlang-lab/plans/showcase-redesign/handoff-history.md`。

### 3.4 要特殊会话才能做的：SR4c.6

README 的 5 张展示图换成只画图本身的版本，`llms.txt` 第 45 行的 `<arch-plan src=".../studio.arch">` 换成 `first-room.arch`。两处都是生成文件钩子守着的文件（`.claude/hooks/generated-artifacts.json`），**只能在用 `ARCHLANG_ALLOW_GENERATED_EDIT=1` 启动的 Claude Code 会话里改**（运行中的会话设不了这个变量；不要用脚本绕开钩子）。做法：`gen:example-svgs` 另写 `examples/showcase/<plan>.drawing.svg`（`<plan>.svg` 必须仍等于 `arch compile` 的输出），README 的格子指向它，`test/readme-permalink.test.ts` 的格子守卫跟着认新文件名。详见 §4a 的 SR4c.6。

### 3.5 D 波：P2、P3 卡

清单与证据在 `README.md` §4a，次序在 §4b。P2 一张卡一个 PR；P3 小卡可以几张拼一个 PR。动 MCP 的卡（SR7.58）要锁步升 MCP 的版本，等下次发版。SR4b.1、SR4b.2、SR6.1a–SR6.1e、SR7.76、SR6.2a–SR6.2d、SR7.71、SR7.74（并进 SR7.71b）、SR6.2f–SR6.2h、SR7.71a、SR7.74a 已做（#1196、#1197、#1202、#1203、#1205、#1206、#1209、#1210、#1212、#1213）。

接下来（动绘图或语料 lint 的卡彼此串行）：

**2026-12-07 深夜的状态（先读这段，比下面几段都新）：** P3 的串行卡已全部合并：#1271、#1275、#1276（见 §2 与 README §5）。这一阶段的协调工作已收尾，临时目录已删。之后所有者 2026-12-08 让协调者发了 1.72.1（含 font-cjk 1.0.1，见 §1）；再下一次发版仍要所有者的话。之后可做的 P3 余项：SR7.1v、SR7.1w、SR7.74l、SR7.1s、SR7.1t、SR7.1u、SR4c.13、SR7.6 等（README §4a）。ArchCanvas 升级仍暂缓。

较早的日期状态段（2026-12-07 夜、晚、白天）与已划掉的三项待办已移到 `archlang-lab/plans/showcase-redesign/handoff-history.md`。

同时可以并行做不碰同一批文件的 P3 小卡包，例如 SR7.71c（室外面积数字的补救文字，要重取 K1、K3，等串行的 lint 卡空档）、SR7.74c–SR7.74h、SR6.1i、SR4b.7–SR4b.10、SR7.1g、SR7.78（本地闸门钩子看不见包在脚本里的 vitest）、SR6.18–SR6.21（"3D view" 与 ArchCanvas 文案及守卫；README 是生成文件，要特殊会话；SR6.19 动 archlang-3d，等下次发版）。§4a 的卡号有空缺（没有 SR7.13、SR7.26、SR7.31、SR7.50–SR7.52），不是漏卡。

### 3.6 计划外的一项：nightly 的密钥扫描

`nightly.yml` 的 "Secret scan (gitleaks)" 从 2026-11-30 起每晚红：`generic-api-key` 规则把测试文件里的摘要钉子（十六进制哈希，如 `test/import-module-lets.test.ts`、`test/byte-identity-baseline.ts`）当成 API 密钥。是误报，没有泄露；release-check 不把这个任务算作发版门槛。记在 `docs/backlog.md` 3.1；修法是按 `.gitleaksignore` 的规矩逐条核实后按指纹放行，或给 gitleaks 加只针对摘要钉子格式的 allowlist 规则（不要整体关掉这条规则）。

### 3.7 发版

历次发版的记录（1.71.0 至 1.72.1，含各渠道）已移到 `archlang-lab/plans/showcase-redesign/handoff-history.md`；下一次发版要所有者重新同意（每次发版的同意只管那一次）。

## 4. 做法（这个计划里验证过的）

- **一张卡一个执行者、一个 PR。** 执行者（`executor-senior` 子代理，模型 Opus）在独立工作树里做；协调者不写代码，只看图、派评审、合并。执行者可以并行，前提是内存安全：派新执行者前空闲内存至少 4 GB，低于 2.5 GB 不再派；改同一批文件或要重钉同一批 golden 的卡（绘图改动）仍然串行；重任务（`check:quick`、`docs:build`、构建、渲染）跨执行者一次一个，走重任务锁（`docs/agents/orchestration.md` § Heavy lock）。（所有者 2026-12-06 撤下了"一次只开一个执行者"。）每个通知一到就推进下一步，不空等。协调者自己只改规划文档和第二轮评审之后的一两行文字修正。
- **评审不用 Fable（模型按 RM-D171）**（所有者 2026-12-05：Fable 太贵；`.claude/agents/redteam.md` 已改成 `model: opus`，派的时候仍可显式传 `model: "opus"`）。每个代码 PR 一次全新上下文的红队评审，最多两轮；第二轮之后的修改由协调者用评审者的探针亲自核对，余项开卡。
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
