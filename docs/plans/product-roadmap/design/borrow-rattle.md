# 向 Rattle 学什么：量代理闭环，说清一次通过说明了什么（AF115–AF127）

**状态**　只做了规划，代码零改动。读的是 `anthropics/rattle` 的提交 `3237c149`（2026-12-17，提交说明为 Initial release，Apache-2.0，自述为不维护的研究预览），对照 `main@1d68ddb79`。[卡片](../cards.md#af115) · [顺序](../v3.md#borrow-rattle)。

**一句话**　Rattle 的前提和本仓相同：代码由模型写，可信度来自检查器。它的类型论、证明和验证后端与平面图无关。值得借的是它围绕这个前提养成的三个习惯：用种下的错误去量诊断和守卫，把“通过”说明了什么、没说明什么逐条写成可执行的清单，把诊断当成数据而不是句子。本仓在诊断、预算和生成物上已经走得很远，下面只列读完后仍然成立的差距。

**只借思路，不搬代码。** 核心零运行时依赖（`AGENTS.md`）。任何一行都不复制。

## 1. Rattle 是什么

三个部分在同一个仓库里：

- `rattle/`　类 Rust 的语言。函数写 `requires` 与 `ensures`，编译器把它们变成证明义务，例行的自动证，其余留给作者。编译器自举，后端有保持语义的证明。
- `antt/`　写契约和证明用的证明助手，Rust 实现。它的工具文档直接写“AnTT 的使用者是代理”（`antt/tools/paste-back/README.md`）。
- `x86-model/`　处理器与 Linux 进程的形式模型，证明的终点。

`skills/` 下有两份代理技能，根 `AGENTS.md` 只有 652 字节，是一张“写什么先读哪份技能”的路由表。

## 2. 证据

只写读过的文件。路径相对 Rattle 仓库根。“本仓今天”一栏逐项在 `main` 上核对过，核对方式写在括号里。

<a id="instruments"></a>

### 2.1 用种下的错误去量，而不是等评审发现

| Rattle 的做法 | 出处 | 本仓今天 |
|---|---|---|
| 步数预算管不住没计步的工作，所以用一个测试让几份不同规模的文本并排跑，比较每步耗时，不设墙钟阈值。注释写明它抓到过五次没人计步的平方或立方级工作，“判定没变，所以别的测试都看不见” | `antt/crates/antt/tests/time_follows_steps.rs` | 不计步的工作一直是逐个撞见的：RM9.123 出自一次实测（200 道叠墙编译 150.9 s），RM9.181、RM9.183 出自评审，RM9.148、RM9.152、RM9.155 也是事后各补一张，RM9.184 仍开着（`cards.md`）。`test/work-counts.test.ts` 只比计数，`bench/` 只比同一 PR 的前后耗时，没有把两者相除的检查 |
| 往已通过的文本里种一处小错，量拒绝消息是否指出两边差在哪里；把每个子句轮流挖成洞，比较改动前后两个构建。后者的第一个发现是一处通过了作者全部测试的改动让四份正确草稿从不到一百万步变成撞上限 | `antt/tools/long-mismatches/README.md`、`antt/tools/sketch-sweep/README.md` | `scripts/mutants.mjs` 变异的是编译器，不是平面。`test/defect-corpus/` 是 8 个手写家族。没有工具回答“在合格的图里改错一处，诊断是否落在那一处” |
| 把工具打印的东西贴回它被打印的位置再检查，数被拒绝的次数。README 的理由是“使用者是代理，会把目标和拒绝里的文字贴回去”，并记着 13 个已知缺陷都属于“印出来的读不回去” | `antt/tools/paste-back/README.md`；`rattle/tests/prover/advice.sh`（“只建议适用的做法，照做要能成功”） | 固定语料上已有几份贴回测试：`test/suggest.test.ts`（每条建议的首个候选贴回全语料）、`test/lint-hint-paste.test.ts`（随机平面上的洁具提示）、`test/hint-paste-redraw.test.ts` 等三份与 `test/opening-repairs.test.ts`（各管几条规则）、`test/lint-fix-texts.test.ts`（逐条手写）、`test/error-catalog-examples.test.ts`（目录的成对例子）。没有一份清点覆盖全部打印文字，也没有在自动种错的平面上做过；“不该出现的建议”只有个别规则断言过 |
| 往检查器的副本里种错，按预期表记下每个错应由哪道守卫发现；守卫变瞎，夜间运行变红。威胁模型里直接报数：新内核的测试抓到种下的 7,081 个错里的 4,710 个，其余多数论证为无害 | `antt/tools/statement-faults/README.md`、`antt/tools/match-faults/README.md`、`rattle/docs/THREAT_MODEL_DETAILS.md` | 夜间变异只取 `src/num-format.ts` 与 `src/expr.ts`，每晚 40 处（`docs/testing.md`）。检查规则和分析模块不在样本里。脚本只记先红的那个测试，没有“种在这条规则里的错该由哪个测试发现”的预期表 |
| 静态检查栈有界：每个递归环登记上界和理由，环里多出一个函数，登记行就不再匹配 | `rattle/tools/stack-depth/README.md` | `compile()` 必须有界且不抛出（`AGENTS.md`）。求值器有栈计量，其余递归靠 `test/non-finite.test.ts` 与 `test/step-budget.test.ts` 的具体用例；后者的注释记着曾经从三个入口抛出 `Maximum call stack size exceeded`。没有清单 |

<a id="claims"></a>

### 2.2 把“通过”说明了什么写成可执行的清单

| Rattle 的做法 | 出处 | 本仓今天 |
|---|---|---|
| 一页威胁模型：一次已验证的构建保证什么、信任什么、已知的洞、怎么测过。细节页另有“部件 · 那里的缺陷会造成什么”表和带数字的测试记录，结尾是“每次搜索都找到了东西，所以预计还有” | `rattle/docs/THREAT_MODEL.md`、`rattle/docs/THREAT_MODEL_DETAILS.md` | `SECURITY.md` 只讲输出安全。README 有一行 Limits。`lint --json` 的 `coverage.families` 说本次跑了哪些家族，不说每个家族按设计不查什么。RM9.0 判为“声明不查”的 11 类写在 `design/rm9.0-coverage-classes.md`，带公开说法的草稿；把它们公开是 RM9.6 尚未交的一项 |
| 声明文件先给一句主张，再列“主要限制”（“测试过，没有证明”“单向”），假设逐条编号，编号之间有空缺 | `x86-model/x86/docs/CLAIM.md` | 没有对应的页，也没有稳定编号 |
| “不支持”清单是可执行的：README 每一行的第一句在测试目录里有一份以 `// Limit: ` 开头、重复这一句的用例，脚本双向核对，并写明“如果它现在能证了，就删掉用例和那条限制” | `rattle/compiler/proving/proof-terms/README.md`、同目录 `tests/unsupported/check.sh` 与 `compare.awk` | `test/spec-forms.test.ts` 保证规格书教的写法能编译、点名的非法写法被拒。按设计不查、不支持的事项没有这种双向核对 |
| 对手写明是证明的作者：“可能出错、偷懒，或在语言之内找捷径”。技能里有一条硬规则：不许靠削弱契约、加强前置条件或标记未证明来通过，除非用户这样要求；证不出来就说哪条目标开着、为什么 | `rattle/docs/THREAT_MODEL_DETAILS.md` “The adversary”、`skills/rattle/SKILL.md` | 改图一侧有锁、`keep`、`validate --intent` 和 AF36 的独立复查。技能里有零散的句子（改编辑而不是改锁，不悄悄改 brief 的数），没有覆盖删房间、加 `expect`、换 profile 这几条，也没有一张表说明每条捷径由哪道检查拦住 |
| 单列“被接受、但意思不同”的写法，以及“没有报错，错误的代码却得到了通过”这一行，给的对策是故意把实现改坏，看构建是否拒绝 | `skills/rattle/references/errors.md`、`skills/antt/SKILL.md` | `docs/common-mistakes.md` 有“编译过了就停手”一行，没有逐项清单。RM1.4 把一批静默接受改成了警告，是一次性的 |

<a id="data"></a>

### 2.3 诊断是数据，文档会被执行

| Rattle 的做法 | 出处 | 本仓今天 |
|---|---|---|
| 消息先是一个带类型字段的值，英文从它推导。承诺的是代码、字段名和字段类型；目录页由源码生成，门禁核对。文档自己写明转换还没做完，仍只有文字的拒绝没有代码 | `antt/docs/elaborator/messages-as-data.md` | 代码、`fix`、`fixes`、`related`、`cause`、`expected`、`rule` 都已是字段。量出的值不是：`W_ACCESSIBLE_WC_SIDE_WALL` 的 `rule.value` 是 500，实测的 1175 mm、差的 675 mm、洁具 `wc_1` 和墙 `shell` 只在 `message` 与 `hints` 的句子里（用 `lint --json` 在 `test/defect-corpus/clearances/` 上核对）。`diag()` 的签名是 `(code, message, span, extra)`，句子在调用处拼好 |
| 入门文档由测试守住：片段能通过检查，引用的输出是工具真实打印的，每个被提醒的错误确实得到文中说的那条消息，首屏与行长有上限 | `antt/crates/antt/tests/primer.rs` | 规格书、文档站的活代码块、`says-no.md` 都被测试执行。`docs/common-mistakes.md` 写着“每个代码都用 CLI 重现过”。`docs-site/page-pictures.mjs` 为配图重建了其中三行并核对代码，其余各行没有测试重现 |
| 技能主文件 16 KB，另有三页参考：按“看到什么”排的症状表（最常见的在前，用平白的词搜）、大任务的作业顺序、可复用引理表。主文件里有“照哪个例子起步”表和“会失败的 Rust 习惯”一节 | `skills/rattle/SKILL.md`、`skills/rattle/references/` | 主技能 37 KB，一个文件。按任务分层已是 AF34，受插件冻结 |
| 相关工作按源码目录列：取了哪部作品的哪个想法，读的是论文还是代码，哪些没读。README 末尾有一节“未解决的问题” | `rattle/RELATED_WORK.md`、`antt/docs/sources.md`、根 `README.md` | 各卡借了谁的想法记在 `docs/plans/ai-first-language/README.md` 的内部表里。公开文件只有 `THIRD-PARTY-NOTICES.md` 与 `CITATION.cff` |

## 3. 已经有的，不再开卡

读 Rattle 时逐项对过，本仓已有同等或更严的做法：

| Rattle 的做法 | 本仓的对应 |
|---|---|
| 错误名字只在唯一最近时才给建议，否则列出可选项 | `spelling()` 的 `unique` 决定修复能否标为可机器应用（`src/expr.ts`，AF2） |
| 负例与只差一处的正例成对 | 目录的 `example` 与 `fixed`（AF5）、`test/defect-corpus/` 的成对夹具 |
| 预算是计数不是时间，撞上限与“文本有错”分开 | ADR 0022、`E_STEP_LIMIT`、`coverage` 与 AF47 |
| 目录、关键字、语法文件从同一来源生成并核对漂移 | `gen:*` 与 `check:drift` |
| 快速检查在输出里说明自己没查什么 | `check:quick` 末尾列出没跑的读者 |
| 入口文件很短，只做路由；只增不减的体积上限 | `AGENTS.md` 的字节上限、`test/agent-entry-bytes.test.ts` |
| 用不依赖被测工具的读者复核产物 | `check:dxf` 的 ezdxf 回读、等变预言机 |
| 自举后两次构建逐字节相同 | `fmt` 是不动点（`test/fmt-lossless.test.ts`）、跨引擎摘要 |
| 生成名的命名规则与何时会改名 | `E_LOCK_UNNAMED` 与 AF14 的 `id_deltas` |

<a id="language"></a>

### 3.1 语言特性照搬不了，背后的想法逐条对过

Rattle 的 README 列的三个目标是正确、编译快、产物快。与模型有关的设计意图写在紧接着的一段：“Our design of Rattle is intended to scale to large codebases and with increasing model intelligence, where smarter models can assist with mechanizing the proofs for increasingly complex implementations. We believe formal verification of programs is a critical technology for enabling the correct and secure development of software when LLMs write most code”（`README.md`）。`antt/README.md` 说得更直接：AnTT “is designed for large-scale verification projects consisting primarily of agent-authored code”，所以 “we favor more predictable algorithms at the cost that the user must sometimes provide additional annotations”。

按本文的读法，它面向模型的地方不在某个语法，而在分工：模型帮着写程序和证明，对不对由机器判。契约、依赖类型、所有权和证明这些特性本身搬不过来：本语言的函数是纯的，求值有界，没有堆、指针和别名，也没有要证的定理。分工背后的想法与领域无关，逐条对过：

| 想法 | Rattle 的写法 | 本仓的对应 | 对应弱在哪里，由谁管 |
|---|---|---|---|
| 作者把要求写成机器能判的句子，对不对由工具判，不靠人看 | `requires`、`ensures` | 源内的 `keep`：`hard` 的被破坏时给 `W_KEEP_VIOLATED`，长度类带符号的毫米差值。`validate --intent` 按要求文件核对：会拦的断言（房间数量、存在、面积、窗、洁具数、房间尺寸等）不满足时退出码 2，能证明做不到的面积要求给 `E_INTENT_INFEASIBLE`。`score` 给满足的比例 | intent 里的邻接与可达只计分，永不拦，这是所有者定的（`docs/agents/iron-laws.md`），不改；要拦哪些房间相连，用 `validate --graph`。判了什么、没判什么，没有一页说清：AF120、AF121 |
| 没写完的文本也能查，工具逐条说出还差什么、能用什么、贴什么 | 洞 `?name`（`skills/antt/SKILL.md`）；输出 “names each open goal, the facts that it may use, and the text to paste”（`skills/rattle/SKILL.md`） | `validate --stage` 只查到当前写到的阶段；`next` 点名先修哪条；`fix`、`fixes`、`hints` 给能贴的文字；`E_PARSE` 带 `expected[]`。能引用的 id 要另用 `describe` 查，子句的写法用 `context --for` 查 | 实测值与对象只在英文句子里：AF124 量，AF125 先给净距与洞口两族补字段。贴回去是否成立没有清点：AF117。洞多出来的一步（尺寸待定，给出可行区间）有意不做，见 §4；AF37 做过有界候选比较的离线原型，AF54 续做离线部分 |
| 宁可让作者多写一句，也不替作者猜 | 隐式参数定不下来就拒绝：`ImplicitNotDetermined` 的改法是 “make the argument explicit”（`skills/antt/SKILL.md`） | 定不下来就说出来：`E_OPENING_HOST_AMBIGUOUS`、`E_ROOF_AMBIGUOUS` 是错误，`W_CONNECTOR_AMBIGUOUS` 是警告。`describe` 有几处写明取值来源（`clear_height_source` 是 `authored` 还是 `derived`，墙的 `source`），`--facts provenance` 说放置是字面量、算出、相对、派生还是未知 | 仍有会被接受而读法出人意料的写法。AF122 把它们列出并归类，不改语言 |
| 要求不能为了通过而改弱 | 技能里的规则：“Never get a pass by weakening a contract”（`skills/rattle/SKILL.md`） | intent 的要求文件与源文件分开。`keep` 写在作者自己改的源里；`expect` 本身就是一条变绿的路，`--strict` 与 `next` 跳过它匹配的警告 | 前四行里，本仓这一行对应得最弱。每条捷径由哪道检查拦住、哪条没人拦：AF123 |
| 表面语法沿用模型已经熟的语言 | 类 Rust 语法；技能里有一节 “Rust habits that fail” 列出照搬会错的地方 | 没有对应：语法是自己的 | 没有采纳，也没有证据说需要。AF21 在可读数据里（一个模型的 234 份回答）没找到指向借来语法的编译错误；能编译的外来写法和别的模型它看不到 |

这组卡里，AF120 到 AF123 把语言对作者的承诺与限制写下来并配上测试，AF124 量诊断，只有 AF125 改诊断的公开形状。没有另开语言特性的卡：前四行的差距，除 intent 的邻接与可达按所有者的决定不改外，都已有卡。洞的可行区间有意不做，理由在 §4；语法不沿用别的语言，理由在上表末行。

## 4. 不借

- **契约、证明义务和依赖类型。** 不借的是写法，想法本仓已有（[§3.1](#language)）：平面图的“要求”已由 `keep` 与 intent 表达，核心不做定理证明，也不做通用代数求解（`ai-native.md`）。
- **源码里的洞 `?`。** AnTT 允许未完成的声明带洞检查。查没写完的图已有 `validate --stage`。洞多出来的一步对应到平面图是“这个尺寸待定，请给出可行区间”，那是求解器。只按触发：两个独立宿主各自提出同一需求时再议。
- **“从别的语言带来的习惯”表。** AF21 的结论是可读数据里没有一条编译错误指向借来的语法：语法错误是本语言自己的词用在了语法不收的位置，最大的一类是家具没写 `size`。没有证据就不写这张表。
- **第二个内核复核。** 复核平面事实需要第二套几何实现，成本高。只按触发：同一类 `describe` 事实错误两次到达用户。
- **撞上限用单独的退出码。** 本仓的上限是常量，AF47 已让宿主分清画不出、未检查与无提示。
- **手写的变体脚本。** `says-no.md` 与缺陷夹具已覆盖手写部分，AF116 用自动种错补上其余。
- **巨型细节页。** Rattle 的威胁模型细节页 79 KB，靠前面的短页才读得动。本仓的页只写短的那一层。
- **Bazel、自举链、x86 模型。** 与本仓无关。

## 5. 原则

1. 每张卡先交量具和它的自测，再谈修。量出来的东西各自开卡，不在量具卡里顺手改产品代码。
2. 种错和清点都是离线、确定、可按种子重放的。不调用付费模型，不读 `eval/live-runs/t3/`，不产生任何模型收益的说法（`iron-laws.md` § Eval & dataset）。
3. 量具只报告，不挡合并。接进 `nightly.yml` 是高风险层的改动，另算，并等 TR25 的读数。
4. 公开页只写测试能复现的句子。用“测试过，没有证明”这类措辞，不写“首个”“唯一”。
5. 不抬任何预算。新增的计数先量再定，抬上限仍归所有者。
6. 不占 `spec.llm.md` 的字节。进技能的文字等插件冻结解除（RM-D322），随 AF34。根 `SECURITY.md` 会被复制进插件包，同样在冻结范围内（RM-D279）。
7. 已有归属的交付不另起一份。公开的“不检查清单”归 RM9.6，AF120 第三节是它的落点，句子用 RM9.0 §3.2 的草稿。

<a id="skill"></a>

## 6. 给 AF34 的对照

AF34 解冻后可参照 Rattle 技能的四处布局，不另开卡：

- **症状表按看到的现象排。** 一行是“看到什么 · 原因 · 写什么”，最常见的在前，开头一句告诉读者用平白的词搜索这一页。本仓的同类内容在 `docs/common-mistakes.md`，AF126 先让它可执行。Rattle 的“会失败的习惯”是一节条目，不是表。
- **照哪个例子起步。** 任务到示例文件的一张表，代替在正文里零散提到示例。
- **大图的作业顺序。** Rattle 的 `references/large.md` 开头写“设计变了之后重做证明，是最大的可避免成本”，随后是固定顺序：先定主张，先跑通再证明，先写朴素版，最后种错。对应到平面：先把 brief 里定死的数写成 `keep`，再外轮廓、房间、墙、开口，检查全过后再摆家具和图面，最后故意改坏一条 `keep` 看它报。
- **一份便签。** 已定的要求、还开着的诊断、已做的假设，各一行，交接时带走。

## 7. 卡与依赖

| 卡 | 做什么 | 依赖 |
|---|---|---|
| [AF115](../cards.md#af115) | 找出不计步的工作 | 无 |
| [AF116](../cards.md#af116) | 种一处小错，看诊断指不指得到 | 无 |
| [AF117](../cards.md#af117) | 把打印的可粘贴文字贴回去 | AF116 |
| [AF118](../cards.md#af118) | 变异样本可轮到检查规则，种下的错写明该由哪个测试发现 | 无 |
| [AF119](../cards.md#af119) | 递归清单 | 无 |
| [AF120](../cards.md#af120) | 一页说清通过说明了什么 | AF123 |
| [AF121](../cards.md#af121) | 不查与不支持的每一句配一份小例 | AF120 |
| [AF122](../cards.md#af122) | 通过了但意思不同的写法 | AF116、AF126 |
| [AF123](../cards.md#af123) | 变绿的捷径各由哪道检查拦住 | 无 |
| [AF124](../cards.md#af124) | 报告：只在句子里的数字和对象 | 无 |
| [AF125](../cards.md#af125) | 给量得出的警告补机器可读的值 | AF124 |
| [AF126](../cards.md#af126) | `common-mistakes` 逐行由测试重现 | 无 |
| [AF127](../cards.md#af127) | 公开写明借了谁的想法和未解决的问题 | 无 |

合计 18 个 AI 协作日，±50%，是估算不是测量。
