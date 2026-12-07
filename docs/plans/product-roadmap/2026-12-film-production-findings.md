# 2026-12 教程影片制作中的实测：ArchLang 的问题、文档漂移与开发方向

**来源：** 2026-11-30 至 12-01 为 ArchLang 制作一部面向零技术背景观众的教程长片（17 章，17:14）、8 条场景短片和两条宣传片（私有仓库 `ChanMeng666/film-archlang-guide`）。片中每个界面都是代码仿真，但 ArchLang 产出的每样东西（图纸、诊断、`describe`、lint、导出、3D 预览）都是已发布包的真实输出。为了让解说词说真话，制作中真跑了一遍几乎所有入口：CLI 的完整命令链、托管 MCP 与 stdio MCP、Claude Code 的插件与技能、claude.ai 连接器、ChatGPT 应用、VS Code 插件的语言服务、playground、3D 包。这份文档只记与 ArchLang 产品有关的发现。ArchCanvas 的发现另记在 `archcanvas-lab/specs/2026-12-01-film-production-product-findings.md`（私有）。

**边界（先读）：**

- **版本：** 核心 `@chanmeng666/archlang` 1.69.0，MCP 服务器 0.2.54，`@chanmeng666/archlang-3d` 0.10.0，VS Code 插件 0.56.3；Claude Code 2.1.332，Codex CLI 0.166.0。实测在 2026-11-30。
- **核对状态：** 每条都标明状态。"今天已复现"指 2026-12-01 对 npm 1.69.0 或 `main@da38e6fe` 重跑或重读过。"11-30 实测"指制作时测过、今天没有重跑。"未核实"指只看过代码或文档，没有实测。
- **原始证据在私有影片仓库：** `docs/research/05-host-truth-runs.md`（宿主实测）、`docs/research/01-archlang-surface-inventory.md`（入口清单）、`data/captures/`（每条命令的原样输出）、`docs/production-log.md`。本文不复制其中任何真实用户文字；示例 brief 都是编的。
- **第 5 节是卡，不是裁定。** 新卡 RM9.50–RM9.62 写进 `cards.md` 第 11 轨末尾，状态都是 `todo`，没有排期。"建议优先级"是协调者的建议，排期由所有者定（`handoff.md` §2、`v3.md` §3）。

## 1. 产品缺陷（已观察到）

| # | 入口 | 现象 | 状态 |
| --- | --- | --- | --- |
| F1 | 托管 MCP 查看器（claude.ai 里的 "ArchLang · compile" 卡片，`packages/mcp-worker/src/viewer/viewer.html`） | 拖动平移时，图上的文字标注被一起选中，按 Fit 之后高亮还留着（没有禁用 `user-select`）。刷新对话后，卡片一直显示 "Connecting to ArchLang..."，滚到视野里才加载，加载后显示整张 A3 图幅、平面很小，没有按平面 Fit。滚轮缩放、拖动、Fit 本身都能用 | 11-30 实测（claude.ai，1280 px 视口） |
| F2 | `repair` | 在咖啡馆平面上，`repair` 不移动用 `against` 靠墙放的家具；它写出的平面再编译不过 | 11-30 实测，原样输出在影片仓库 `data/captures/cafe/` |
| F3 | `fix` | 咖啡馆第一稿 9 条警告，`fix` 一条也没自动修。门把手方向那条要按提示改成 `hinge right` 才消；"(this clears it)" 这半句出现在第 20 行的同一条警告里，第 8 行没有 | 11-30 实测。`fix` 只应用机器可应用的修复，这更像能力边界，不全是缺陷，但用户读不出差别 |
| F4 | `compile -f txt`、`-f json` | 不带 `-o` 时不输出到 stdout，而是在源文件旁边写一个同名文件（`studio.arch → studio.txt`） | 今天已复现（1.69.0） |
| F5 | `impact` | 删掉语句后，没有 id 的家具会重新编号。两居室变体上，`impact` 因此报了 41 处变化；给家具起 id 之后是 12 处 | 11-30 实测，`data/captures/ana-house-edit/` |
| F6 | 英尺英寸输入 | 用 `12ft6in` 这类写法输入的平面，图上尺寸按毫米标注，出现 1524.5 这样的半毫米数；`grid 50` 会把英制尺寸吸附掉 | 11-30 实测。与 RM9.8（英尺英寸）同源 |
| F7 | `archlang md` | 把 Markdown 里的 ```arch 块换成图片链接后，源代码块不再保留 | 11-30 实测；`archlang md --help` 今天读到的说明是 "rewrite to image links"，没有保留源码的选项 |
| F8 | `archlang3d` | 没有 `--version`：`archlang3d --version` 报 `unknown command "--version"` | 今天已复现（0.10.0） |
| F9 | `finish` | 平面已有 `paper` 与 `scale` 时，`finish` 补的是 `schedule rooms`，不是 `schedule rooms net`（房间表本身已有净面积列，所以只影响标签口径） | 11-30 实测。与 RM9.45（面积口径）有关 |
| F10 | 解析提示 | 代理三次把房间写错成 `room id living …`，依次得到 `Expected "at" or a relational direction … found "living"`、`Expected equals but found "living"`、`Expected lcurly but found "from"`，没有一条指出真正的错 | 11-30 实测（Claude Code + 托管 MCP） |
| F11 | 有意保留的警告 | 一份按 brief 故意让三间房朝北的方案，`validate --strict` 永远是红的（3 条 `W_ROOM_NOT_EQUATOR_FACING`），没有办法"接受"一条警告 | 11-30 实测，`data/captures/ana-house/final.lint.out.json`。先确认今天有没有现成的抑制写法，再定是不是缺口 |
| F12 | playground 的 Paths | 在 `cafe-before` 上什么也不画（没有一条路线能到达任何房间），也不说明原因；Laneway House 与两居室上正常。手机宽度下编辑器不换行，门那一行要横向滚动 | 11-30 实测 |

## 2. VS Code 插件：README 与实测不符

直接驱动已发布的 0.56.3 自带的语言服务（`server.js`，stdio；ipc 结果相同）测到的，对照 `editors/vscode/README.md` 第 30–37 行：

| README 的说法 | 实测 |
| --- | --- |
| "Live diagnostics: compiler errors and warnings appear as squiggles and in the Problems panel" | 编译器的诊断能出现（实测看到 `E_WALL_BETWEEN_NOT_ADJACENT`、`E_OPENING_NO_SHARED_WALL`、`E_UNKNOWN_REF`、`W_DOOR_OFF_WALL`），**lint 警告一条也不进 Problems** |
| "Hover: documentation for the element or keyword under the cursor" | 关键字有悬停；诊断的波浪线上没有插件提供的悬停，VS Code 对门的错误显示 "No quick fixes available" |
| "Completion: context-aware suggestions" | `door between ` 之后列出 47 个关键字，没有房间 id；其他位置列出 202 个家具名 |
| "Go to definition: jump to where an id, binding or component is defined" / "Rename: rename an id across the document" | 只对 `let` 名称有效，对房间 id 无效 |
| "Quick fixes: apply a diagnostic's suggested fix with one action" | 有一个："attach the door to wall "exterior_1" at 14.286%"。`compile()` 的诊断带的是 `hints`，不是 `fix`，所以大多数诊断没有快速修复 |
| （无） | 语言服务的 `E_UNKNOWN_REF` 消息没有 CLI 那句 "did you mean"；没有语义着色 |
| （常被误以为有） | 没有实时预览面板。唯一的"预览"是 Markdown 预览里把 ```arch 代码块渲染成平面图。`package.json` 的 `contributes` 只有 languages、markdown 与 grammars，没有命令、设置或代码片段 |

状态：11-30 实测；README 原文今天已重读。影片按实测演示，没有画并排预览窗。

## 3. 文档与事实不符（今天已重读）

| # | 文件 | 写的 | 实际 |
| --- | --- | --- | --- |
| D1 | `docs/overview.md:33`、`docs-site/agents.md:47` | 示例 brief "a one-bedroom flat of about 54 m²: a 32 m² living/kitchen, a 10 m² bedroom and a 10 m² bathroom" | 三个房间合计 52 m²，外轮廓约 54.9 m²；两次 Claude 实测都回答 "52 m², not 54"。改成 52，或把"约 54"写明是外轮廓 |
| D2 | `docs/seo.md:320`、`:323` | VS Code Marketplace 与 Open VSX 是 0.48.0 | 两处都是 0.56.3（11-30 读市场） |
| D3 | `docs-site/guide.md:69` | "the CLI has 20 commands" | `manifest` 列出 26 个。最好从清单生成，或去掉数字 |
| D4 | `site-shared/doors.json:17` | "In claude.ai, open Customize > Connectors." | 所有者账户（Pro）的侧边栏是 New、Search、Projects、Artifacts、Scheduled、**Plugins**（`/plugins`），没有 Customize；`+` 菜单里是 "Plugins ›"、"Tool access"、"Manage plugins"。添加连接器的对话框没能截到（Claude in Chrome 不让进 claude.ai 的设置页）。先对照 Anthropic 帮助中心的当前文字再改，可能是界面在灰度 |
| D5 | `playground/README.md:78` | "5 render themes" | 菜单是 Default 加 5 个命名主题，共 6 项 |
| D6 | `docs/whats-new.md:1` | "What's new in 1.44 to 1.59" | 1.60–1.69 没有覆盖 |
| D7 | `docs/integrations.md:184` | "Codex is untested (O.13)" | 仍然成立：`codex mcp add` 只能全局配置，`codex mcp list` 的 Auth 列显示 "Unsupported"；`codex exec` 因未登录 401，工具一次也没被调用过。另外 `chatgpt.com/codex` 现在写着 "Now available in the ChatGPT app"，仓库里没有任何 Codex 桌面（ChatGPT 桌面应用）的内容 |
| D8 | 仓库整体 | — | Windsurf 一处也没提到；Copilot 没有一行安装命令 |
| D9 | `docs/seo.md:316` | Claude 插件目录 "in review 2026-11-17" | 现状未知，没有重读 |
| D10 | `editors/vscode/README.md:5` | 帕拉第奥圆厅别墅 "25 rooms, 819.03 m²" | 没有重测；1.69.0 上它报 25 条 lint 警告，是另一个 "25"，读者可能混淆 |
| D11 | 调研卡片（影片仓库，不在本仓） | 两个不相邻房间之间放门报 `E_OPENING_NO_SHARED_WALL` | 实测是 `E_WALL_BETWEEN_NOT_ADJACENT`；前者只在两个房间有共用边、但那条边上没有墙时触发。本仓文档如有同样的说法也要改（今天没搜到） |
| D12 | `skills add` 的输出 | — | `npx -y skills add ChanMeng666/archlang --yes` 打印的第三方安全评分里，`archlang-export` 标为 Snyk "Critical Risk"，`archlang` 是 "Med Risk"。照文档安装的新用户都会看到。原因没查（未核实） |

## 4. 宿主侧的行为（不归我们修，但影响文档与引导）

- **claude.ai：** 第一次跑咖啡馆 brief，Claude 读了 `archlang://spec`、跑了三次严格 `validate`，没有调用 `compile`，从发送到结束 266–299 秒，其中约 95 秒在等权限卡（"Decline" / "Allow once"，没有 "Always allow"）。追问 "Compile it and show me the drawing." 后约 8 秒出现内嵌卡片，带琥珀色的 "Unverified" 标记（悬停显示 "Custom / Not verified by Anthropic / mcp.archlang.uk"），全程 86–88 秒。Claude 随后又开了一个侧面板放 `cafe_plan.svg`，并说明这是它"重新打出来"的，不是编译器的原始字节。360 px 宽时卡片 299 × 547，标题截成 "ArchL"。
- **ChatGPT（Free 套餐可用）：** 编译一次 4 分 21 秒，没有权限卡；界面不显示工具名，只有 "Opened Compile a floor plan to a drawing"。回答留下 4 条检查警告没修，还插了一张无关的第三方平面图当"视觉参考"。追问"卧室 2 真的够大吗"时 11 秒内直接回答，没有调用工具；明确要求用 ArchLang 核对后 40.8 秒回答，自称用 `describe` 核过，但界面没有工具行，它还承认源文件是"重建"的。
- **Claude Code：** 托管 MCP 一轮 63.0 秒和 73.4 秒（$0.97、$0.945）；技能路线 107.7 秒（$1.30），另加 28.4 秒安装；`claude plugin marketplace add` 25.2 秒；单个 MCP 工具调用 0.03–0.6 秒。`claude plugin details archlang` 报 "Always-on: ~560 tok"。权限清单漏了 `read_me` 时报 "Claude requested permissions to use mcp__archlang__read_me…"，代理随后凭猜写语法（这就是第 1 节 F10 的来源之一）。技能路线里五次 Bash 被拒（复合命令 `;`、`||`、`$(...)`、`${PIPESTATUS[0]}`、`sed -i`）；`npx` 之后 `archlang` 不在 PATH 上，裸写 `archlang spec` 失败。
- **原样可用的安装命令（11-30 实测）：** `claude mcp add --transport http archlang https://mcp.archlang.uk/mcp`；`claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp`；`claude plugin marketplace add ChanMeng666/archlang` 加 `claude plugin install archlang@archlang`；`npx -y skills add ChanMeng666/archlang --yes`；两条 `codex mcp add`（只验证到配置写入）。
- **读法：** 宿主可能不调用工具就回答尺寸问题，所以引导文字不应承诺"答案来自编译后的图"；能按构造成立的说法是"尺寸是图纸文本里的数字，图由这段文本画出"。

## 5. 新卡（写进 `cards.md` 第 11 轨末尾）

| 卡 | 内容 | 建议优先级 |
| --- | --- | --- |
| RM9.50 | 托管查看器：拖动不选中文字；首次连接与刷新后按平面 Fit（F1） | P1 |
| RM9.51 | 文档漂移一扫：D1–D7、D9、D10 | P1 |
| RM9.52 | `archlang-export` 技能的 Snyk "Critical Risk"：查明原因，改掉或写明（D12） | P1 |
| RM9.53 | VS Code 插件：README 与实测对齐，再补最值钱的两项（lint 警告进 Problems、`door between` 补全房间 id）（第 2 节） | P1 |
| RM9.54 | `repair` 的输出必须能编译；`against` 家具与 `fix` 无事可做时说明原因（F2、F3） | P1 |
| RM9.55 | `compile -f txt\|json` 不带 `-o`：写到 stdout，或至少在消息里说清写到了哪里（F4） | P2 |
| RM9.56 | 没有 id 的家具编号稳定，`impact` 不把重新编号算成变化（F5） | P2 |
| RM9.57 | 接受一条有意保留的警告（F11） | P2 |
| RM9.58 | Codex：一次真实的端到端会话，并补 ChatGPT 桌面应用里 Codex 的接入说明；Copilot 一行安装（D7、D8） | P2 |
| RM9.59 | `room id <name>` 这类常见笔误的解析提示（F10） | P3 |
| RM9.60 | `archlang md --keep-source`；`archlang3d --version`（F7、F8） | P3 |
| RM9.61 | 英制输入的图面标注不出半毫米（F6，归入 RM9.8 一起做） | P3 |
| RM9.62 | 小项：`finish` 补 `schedule rooms net` 的条件（F9）；playground Paths 无路线时说明；手机编辑器换行（F12） | P3 |

## 6. 要所有者先定的点

1. RM9.55 改不改 `compile` 不带 `-o` 时的行为（写 stdout 是破坏性变更，按 `compat-check` 与 RM-D16 的 2.0 桶处理），还是只改消息与文档。
2. RM9.53 是先把 README 改窄到实测范围（当天可做），还是等语言服务补齐再改。
3. RM9.57 接受警告的写法进不进语言（`[语法]` 卡，要 spec 余量）。
4. RM9.58 需要所有者登录 Codex（`codex login`）与 ChatGPT 桌面应用；代理不代登录。
