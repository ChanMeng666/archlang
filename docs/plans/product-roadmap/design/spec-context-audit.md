# 设计稿：`spec.llm.md` 作为代理上下文（RM9.17）

**Status (2026-12-10).** RM9.17 audited the spec at `9dcaed5b5`. Line numbers and cost estimates below use that baseline. RM9.69 merged in #1369 via train #1371. Section 3 records the final size and the space reserved for RM9.68. Recheck the size after other spec changes. [Roadmap cards](../cards.md)

## 1. 谁读这份文本

| 入口 | 今天读到什么 | 约束 |
|---|---|---|
| CLI | `archlang spec` 读 npm 包里的 `spec.llm.md`，`--json` 将同一文本放在 `spec` 字段。`archlang context --section spec` 从 `llms-full.txt` 读语言节。`context --level starter` 还从 spec 取第一个 `arch` 围栏。见 `src/cli/commands-meta.ts`、`test/cli-context.test.ts`、`test/context-starter.test.ts`。 | 保住 `Room graph` 的首个围栏。已经可离线按需读 `workflow`、`cli`、`errors`。这些是整包的节。 |
| MCP | npm 的 stdio 服务器与托管 HTTP 端用同一个资源表。`archlang://spec` 送语言 Markdown，`archlang://context` 送整包，`archlang://capabilities` 从工具注册表、CLI manifest 等生成，列工具、限制、格式及 CLI 补充项。见 `packages/mcp/src/server.ts`、`packages/mcp/src/tools.ts`、`packages/mcp-worker/src/server.ts`、`packages/mcp/scripts/gen-capabilities.ts`。 | 能力表能承载工具契约。语言写法仍需语法或工作流正文。托管服务器的说明描述 MCP 资源与工具，用 `explain` 查诊断和预算。 |
| MCP `validate` | `next` 是当前计划优先处理的一项，或 `null`。诊断目录的因由、改法和示例可用 `explain` 查。当前 MCP 的排序还未计入破坏的 `soft` keep，CLI 会计入。 | 可以按实际失败取提示。第一次写图仍需要语法和写作规则。首批删减只动说明，避免改 `next` 的输出并牵动 K1 摘要。见 `packages/mcp/src/tools.ts`、`docs/agents/gotchas.md`。 |
| 网页、`llms*.txt` 和技能 | `llms.txt` 是索引，指向整份 spec、`/spec.md`、参考页和 CLI 路径。`llms-full.txt` 拼接 spec、`skills/archlang/SKILL.md` 的工作流、manifest 派生的 CLI 参考、诊断目录。站点从根 spec 同步 `/spec.md`。工作流已教家具靠墙和拓扑修复，单项技能可以走 CLI 或 MCP。 | CLI 用 `context --section workflow` 或 `--section cli`。MCP 客户端可读 `archlang://context` 的同名节，并用能力表发现 `suggest`。网页索引是同一内容的公开入口。见 `scripts/gen-llms-full.ts`、`docs-site/sync-docs.mjs`、`skills/archlang/SKILL.md`。 |
| 下游提示词和评测 | ArchCanvas 是 AI architectural designer，逐字注入 spec。评测 L0 用 brief 和 `eval/run.ts` 拼出的系统提示词，语言正文来自 spec，另有回复格式行。`eval/README.md` 记录提示词哈希及漂移口径。 | 先逐项计价。简化正文会改变提示词哈希，字符节省不能推出计划质量的变化。升级下游核心及是否付费评测，由所有者按次决定。评测语料是公开夹具。沿用 `docs/agents/iron-laws.md` 的 Eval 规定，保留语料、裁判夹具、基线、金样和 canary。 |

**AF18 现状。** `cards.md` 记为 `todo`，RM-D65 解除了原阻塞，依赖 AF5 和 AF21。AF5 已完成，AF21 仍为 `todo`。基线上的 `archlang context --for door,furniture` 返回 `unknown flag "--for"`。AF18 拟从注册表、词表和目录生成签名、诊断码及一对错例和正例。等接口和覆盖测试落地后再移动复杂语言细节，首批删减不依赖它。

**一个参照。** PlanDL 默认 `spec` 打印约 2,000 词的核心与节索引。`spec clearances` 可按名字取一节，`spec --all` 取语言和指南全文。它的测试逐个检查索引、API 与 CLI 可达性，并验证分节保留了全文的各块。ArchLang 可借用这两条验证办法。现有 CLI 和 MCP 入口继续按各自契约交付文本。 [PlanDL 说明](https://github.com/plandl/plandl#quick-start)、[分节测试](https://github.com/plandl/plandl/blob/d127c84dc0e622b08e1b15d022ff84e439a9e4ed/modules/core/test/spec.test.mjs)

## 2. 逐节判定

每行从标题算到下一个同级标题前，含空行。`Worked examples` 包含其三级标题。文件以 LF 计，前列为 UTF-16 码元，后列为 UTF-8 字节。`test/llm-spec-drift.test.ts` 要求生成文本严格小于 30,000 码元。基线经内存生成与正文比对为 29,995 码元、30,301 字节。离门槛 5 码元，实际可再写 4 码元。

| 节与基线行 | 码元 / 字节 | 判定与理由 | 释放量（码元 / 字节） |
|---|---:|---|---|
| 前言，1–9 | 381 / 385 | 常驻。标题、生成来源和文件用途帮助单独收到文件的人识别它。 | 0 / 0 |
| The 7 rules that matter，10–20 | 1,023 / 1,031 | 常驻。单位、轴向、尺寸写法、洞口宿主、插值、id 和展开时求值贯穿首稿。 | 0 / 0 |
| Start here: rooms first，21–45 | 1,403 / 1,405 | 常驻 `Room graph` 和混用显式、派生墙的提示。L 形房间长段可按需。`docs/language-reference.md` 已写直角多边形的相邻边、墙和洞口。迁移时还要逐条核对外沿的 datum、锚点与拒绝情形，给 AF18 的 `room`、`furniture`、`door` 签名补到正文的入口。 | 首批 0。第 44–45 行原占 537 / 537，扣新入口后才是净值。 |
| Structure，46–71 | 1,953 / 1,984 | 常驻 plan 骨架、图纸适配和高度语义。`accTitle`、`accDescr` 两行面向无障碍出图，可按需读语言参考和 `compile --accessible` 帮助。迁移先证明两个设置、放置范围、诊断和 SVG 行为仍可找到。 | 首批 0。第 56–57 行原占 195 / 205。 |
| Elements，72–105 | 17,575 / 17,774 | 常驻各元素的签名、子句顺序规则与会改变平面含义或拒绝输入的约束。可按需取家具两组目录枚举。等 AF18 能按 `furniture` 提供从目录派生的完整分组和别名入口，再考虑移出。`validate.next` 可在出现具体错误后提示改法。 | 首批 0。第 82 行 `wc/basin/…/bamboo` 的两组清单及中间分组说明占 727 / 727。换成指向目录的说明后重算净值。 |
| Scripting，106–118 | 1,112 / 1,137 | 常驻。脚本、复用与样式写法在本节汇合。保留弃用写法的替代方案。具名 theme、可用的样式种类及内建函数已有生成守卫，后续若移详细说明，仍须覆盖这些事实。 | 0 / 0 |
| Keyword reference，119–122 | 68 / 68 | 常驻生成的兜底。今天列 `true`，生成器会补正文代码片段漏掉的值或控制词。 | 0 / 0 |
| CLI loop，123–181 | 4,181 / 4,207 | 常驻纠错顺序、文本与 JSON 契约、关键 flags 与拓扑改法。完整命令表可按需读 `context --section cli`，MCP 用 `archlang://capabilities` 发现工具及 CLI 补充项。`suggest` 摘要是已证明的重复，先删这一行。 | 首批 84 / 84。第 129–157 行余下的表和围栏原占 1,988 / 1,992，另案扣替代入口。 |
| Common mistakes，182–187 | 263 / 265 | 可删。仅有的家具行重述 `furniture` 签名与 `Room graph` 的 `flush` 用法。工作流还解释墙中心线、内墙面及不用手算墙厚的原因。 | 首批 263 / 265。 |
| Worked examples，188–241 | 2,036 / 2,045 | 可按需。`parametric.arch` 展示循环、函数、数组、作用域默认值与插值。npm 包已带同一文件。后续可从工作流提供离线入口，供 CLI 与 `archlang://context` 取同一个生成围栏，逐字比对示例并保住 lead fence。 | 首批 0。整节原占 2,036 / 2,045，扣索引后才是净值。 |
| 合计 | 29,995 / 30,301 | 首批只合计下节的两处重复。后续候选彼此独立，也可能因索引或关键词兜底增量而变价。 | 首批 347 / 349。 |

在仓库根用下列命令读出各节和候选的原始长度。它只读文件。数字出自 LF 文本，实际改动以生成器内存输出为准。

```powershell
@'
const { readFileSync } = require('node:fs');
const spec = readFileSync('spec.llm.md', 'utf8').replace(/\r\n/g, '\n');
const starts = [0, ...Array.from(spec.matchAll(/^## /gm), hit => hit.index), spec.length];
const print = (label, value) => console.log(label, value.length, Buffer.byteLength(value));
for (let i = 0; i < starts.length - 1; i++) {
  const part = spec.slice(starts[i], starts[i + 1]);
  print(i === 0 ? 'Preamble' : part.slice(3, part.indexOf('\n')), part);
}
const lines = spec.split('\n');
const rows = (from, to) => lines.slice(from - 1, to).join('\n') + '\n';
const suggest = rows(149, 149);
const mistakes = rows(182, 187);
print('L-shaped rooms', rows(44, 45));
print('Accessibility settings', rows(56, 57));
print('Furniture lists', lines[81].match(/wc\/basin\/.*?\/bamboo/)[0]);
print('Rest of verb table', rows(129, 157).replace(suggest, ''));
print('Suggest duplicate', suggest);
print('Common mistakes duplicate', mistakes);
print('Boards syntax example', '|boards <w>x<l> [joint <mm>] [along x|y|<deg>] [origin (x,y)]');
print('Before', spec);
print('After the proposed cut', spec.replace(suggest, '').replace(mistakes, ''));
'@ | node
```

## 3. 首批删减（RM9.69，0.5 日）

1. **删第 182–187 行整节，省 263 码元 / 265 字节。** `Elements` 第 82 行保留九点 anchor、`against wall`、`inset` 与 `flush` 的中心线和内墙面区别。第 38 行保留实写的床。原建议在 `skills/archlang/SKILL.md` 的 “Place furniture by anchor” 和 “Add `flush` and never compute half a wall thickness” 两段均可读，从 `archlang context --section workflow` 或 `archlang://context` 的工作流节取得。语言参考的家具小节也保留示例。
2. **只删第 149 行 `suggest` 的命令表摘要，省 84 码元 / 84 字节。** 第 173–180 行保留 `archlang suggest --json` 的触发码、用法与候选如何插入的说明。原摘要由 `buildManifest()` 继续生成到 `archlang context --section cli`、`llms-full.txt` 的 CLI 参考和网站 CLI 参考。`llms.txt` 仍列可运行的命令。MCP 的 `archlang://capabilities` 有 `suggest` 条目，工具描述保留可粘贴建议和适用情形。

**评审修正。** 评审发现，只读取 spec 的下游应用、L0 评测和 `archlang://spec` 客户端少了优先使用房间锚点的建议。协调者在 `Elements` 的家具行补回短句，提醒读者不要猜 `at` 坐标或按墙厚算 `inset`。短句连前导空格增加 57 码元 / 57 字节，漂移测试核对它仍在该行。

**价格。** 29,995 → **29,705 码元**，30,301 → **30,009 字节**。严格上限内可再写 **294 码元**。测试守住 RM9.68 的 **150 码元**预留，其余可用 **144 码元**。仅把 RM-D180 的 `boards` 形式加为现有 `floor` 列表的一个选项，示意增量为 61 码元。合并时逐项实测最终语法与说明，按 RM-D124 先删可证明的重复。若仍放不下，带每项成本请所有者裁定上限。

**证明。** 修改生成器并重生成 spec 及其派生物。保留 `test/llm-spec-drift.test.ts` 的同字、语法覆盖和严格上限断言。加一条针对这两处的回归证明。从生成文本的 `Elements` 和首个围栏核对家具签名、九个锚点、墙面口径和实写例。用 `test/cli-context.test.ts` 现有的分节路径核对工作流的两条家具建议、CLI 节的 manifest `suggest` 摘要，及 spec 中保留的四个拓扑触发码和示例命令。延用 `packages/mcp/test/resources.test.ts` 的 stdio 字节比对，给 `packages/mcp-worker/test/worker.test.ts` 加 HTTP 对应断言，核对 spec、context 和 capabilities 的正文与 `suggest` 条目。让每条断言在移除它保护的剩余内容时变红。合并并行改动后重新查保留文本与实际余量。验证使用公开示例和生成文本，评测夹具及付费跑分按 §1 的规定处理。
