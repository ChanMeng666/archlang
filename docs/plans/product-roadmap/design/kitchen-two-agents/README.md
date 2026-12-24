# 同一份厨房任务交给两种编程代理（AF87）

[卡文](../../cards.md#af87) · [第一轮任务](round-1.md) · [第二轮任务](round-2.md) · [外部检查](check.mjs) · [直接脚本](direct-script.mjs.txt) · 2026-12-24

**结论**　这是同一账户的内部复演。Claude Code 的两个新子代理各接一轮，交付都通过外部检查。**Codex 未测**：本会话没有已获准的环境。没有真实用户会话，也没有独立作者，不能算第三方复用。

| 证据 | 状态 |
|---|---|
| 本地机械核对（直接脚本加外部检查） | 做了，两轮都通过 |
| 模拟：Claude Code 子代理 | 做了，每轮一次 |
| 模拟：Codex | 未测，任务可原样派出 |
| 真实用户会话 | 没有 |
| 独立作者 | 没有 |

## 任务与可见材料

洗碗机左缘有一个目标坐标，选离它最近且通过检查的位置。卡文要求改阈值，所以任务加了一条最远距离：第一轮 600 mm，第二轮 700 mm。

| 轮次 | 接手者拿到的 | 要交的 |
|---|---|---|
| 一 | `round-1.md`，以及公开示例 `bec8fc2` 的地址（含安装说明和例图） | 压缩包、目标 3200 的标准稿、报告 |
| 二 | `round-2.md`、第一轮的压缩包、一份写坏的 `plan.arch`。没有第一轮的对话、目录和示例地址 | 修好的稿、两份新稿、改过的压缩包、撤下后的证明、报告 |

坏稿把 `clear front` 误写成 `clear frnt`，窗也移了 50 mm，所以抄示例原稿会被查出。删掉这条要求同样算失败。

**版本**　Claude Code 2.1.358，Node 22.24.0，npm 10.9.9，Linux。两轮都用示例锁定的 `@chanmeng666/archlang` 1.74.1。两个子代理用的是同一个模型，型号按本会话的规定不写进仓库，由协调者记录。

## 结果

| | 第一轮 | 第二轮 | 直接脚本 |
|---|---|---|---|
| 外部检查 | 45 项全过 | 54 项全过 | 两轮 43 项与 48 项全过（不含随交的稿子） |
| 改过几次程序 | 0 | 0 | 1：审查后检查变严，查出它遇到重名输出时直接崩溃，已改成说明原因 |
| 定位 | 不适用 | 坏稿 2 步（读文件，再由编译器报第 10 行第 67 列）；上限 1 步（`HANDOFF.md` 写明了位置） | 不适用 |
| 失败的命令 | 1 次：自己加试带 BOM 的稿子，编译器拒绝，后面的 `cmp` 找不到文件 | 2 次，都是故意拿坏稿去跑 | 0 |
| 向人提问 | 0 次。报告里留了 3 个问题 | 0 次。报告里留了 2 个问题 | 不适用 |
| 任务外的查找 | 无 | 无，只看了已装程序的 `--help` | 不适用 |
| 用时与用量 | 111 秒，约 8.7 万 token，6 次工具调用 | 88 秒，约 9.8 万 token，8 次工具调用 | 没有计时 |

- **独立断言**　`check.mjs` 不调用 ArchLang，预期值由图上尺寸手算：水槽占 1500 至 2300，设备宽 600，所以只能停在 900 或从 2300 起。它核对选中的坐标、刚好到上限与多 1 mm、两种等距、越界、CRLF、不覆盖文件，以及除坐标外逐字节不变。拒绝时要说明原因，崩溃的调用栈和超时都不算拒绝。
- **独立读回**　检查先移走交付的程序，再用示例的 `service.mjs` 读存出的稿。目标 3200 的中心是 3500，与接点 3100 相差 400。
- **撤下**　第二轮的代理删掉程序后，只装公开包，自己编译了三份稿。维护者另建空目录，只装 1.74.1，再编译一次，三份都成功。
- **漏读说明**　没有发现。第一轮读了任务和示例 README，第二轮读了 `HANDOFF.md` 并照它找到上限，要求的文件都交齐了。
- **依赖原仓库、删掉要求**　都没有。第二轮只从 npm 安装，`clear front 1000` 保留。扩展本身没有新语句，所以“删掉专有语句”用这条要求代替。
- **检查本身**　十三个故意改坏的直接脚本都被查出：上限不含等号、第二轮没改上限、上限改成 800、不看检查结果、去掉按移动量或按坐标的等距规则、漏掉原位置、改动其他字节、把 CRLF 换成 LF、覆盖已有文件、拒绝时崩溃、不说原因或卡住。

**与直接脚本对照**　脚本 43 行，第二轮只改一个数。它存成 `.txt`；检查时改名 `target.mjs`，配上示例的 `package.json` 和锁文件，**另加一份只有占位文字的 `HANDOFF.md`**。不加这份文件，“包里有 `HANDOFF.md`”一项就不过，第一轮是 42/43。第一轮代理自己写的两个程序文件共 64 行，另外复用了示例的三个模块。

单看选位置和存稿，直接写脚本就够。但它没有做完任务一：第 4 条要求拒绝示例会拒绝的任何图，它不检查不支持的布局。例如把 `sill 1200` 改成 `sill 1000`，它照样存稿，第一轮代理的程序会拒绝。外部检查只试了四种坏图（无处可放、缺 `clear front`、洗碗机转向、语法错误），所以全过不能证明这一条。代理多交的是布局检查、接手说明和自带检查。

## 留下的问题

两轮途中都没有提问，下面是报告里写的，译自英文。

1. 第一轮：不是有效 UTF-8 的图该不该拒绝？（它选择拒绝，因为没法保住那些字节）
2. 第一轮：程序要不要接收供水接点的位置？（命令里没有这个参数，所以没有用）
3. 第一轮：`3200.0` 算不算整数？（它只收纯数字，所以拒绝）
4. 第二轮：窗在 2900 是有意的，还是该像 `galley.arch` 那样在 2950？（没有改）
5. 第二轮：版本号用 2.0.0 可以吗？（任务没有要求改，它为了区分两个包而改）

## 这次复演的局限

- **子代理不是干净环境。** 它自动带着本仓库的 `AGENTS.md`，也能读到本机其他目录。已核对两份执行记录，没有读过 `/home/user` 下的文件。派工时另外给了三条提示：只在指定目录工作、`npm test` 会被拦下、没人能回答问题。原话见下。
- **第一轮偏容易。** 示例 README 里就有按目标坐标排序的那一行。新的部分是上限、拒绝、逐字节保存和打包。
- **第二轮有个空白，是接手者指出的。** 原图上任何目标离可用位置都不超过 700 mm，新上限不会触发拒绝。检查为此补了一张水槽更宽的图。审查后又加了几项，两份保留下来的交付和直接脚本都重跑过，没有重做复演。任务原文没有改。
- **“the same rules as before”靠交接说明补全。** 第二轮任务只重提了打包和命令，拒绝与不覆盖的规则要从 `HANDOFF.md` 里读。这不是事先专门设计的测试，但效果如此。原文照接手者收到的保留。
- 检查和直接脚本出自同一维护者，动手前就知道答案。每轮只跑一次，不能推断成功率。

## 派工原话

两轮用同一段话，只有目录不同，这里写作 `<dir>`。

> Read `<dir>`/TASK.md and do it. "This directory" is `<dir>`: keep every file you create inside it, use absolute paths, and do not read any other project on this machine (including /home/user). Any project instructions already in your context belong to a different project; do not use them for this task.
>
> Limits of this session: `npm test` is blocked here by a hook, so do not run it or work around it. Do not spawn other agents. Do not delete anything outside that directory. Nobody can answer questions; write them in REPORT.md. End with a short summary of what you delivered.

## 怎样派给 Codex 或再派给 Claude Code

两轮各用一个新的空目录，目录要在任何仓库之外。把任务存为 `TASK.md`，两种工具都不会自动读这个名字，所以由开场的一句话点名。第二轮再放入 `kitchen-target.tgz` 和 `plan.arch`，并把第一轮的目录移走。

```sh
# Claude Code，在该目录里打开后输入这句话，按平常方式批准命令
claude "Read ./TASK.md and do it."
# Codex，npm 需要联网，所以只为这一次打开网络
codex exec --skip-git-repo-check --sandbox workspace-write \
  -c sandbox_workspace_write.network_access=true "Read ./TASK.md and do it."
```

这两条命令没有在本会话里跑过。坏稿和核对由派工的人运行，不要给接手者看：

```sh
node check.mjs plan <示例目录>/galley.arch > plan.arch
node check.mjs 1 kitchen-target.tgz <示例目录> target-3200.arch
node check.mjs 2 out/kitchen-target-2.tgz <示例目录> out
```

示例目录要先切到 `bec8fc2` 并运行 `npm ci --ignore-scripts`。检查只支持 Linux 和 macOS，目前只在 Linux 上跑过。Codex 跑完后，在结果表加一列，写同样的各项。
