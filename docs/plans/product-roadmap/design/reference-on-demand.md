# 按需查阅语言参考（AF43）

AF43 的设计稿。它是 [AF18](../cards.md#af18) 的最小先行切片，不替代 AF18：AF18 仍要做生成的类型化签名，到时把本卡的主题内容换成更好的版本，入口不变。

## 1. 问题

- MCP 服务器的说明要求代理先读完整个 `archlang://spec`（`packages/mcp/src/tools.ts` 的 `INSTRUCTIONS` 第一句），技能第 1 步也一样（`skills/archlang/SKILL.md`）。规格书约 30 KB，在宿主里随每一轮工具往返重读。
- 现有的分层入口只有两个，而且都只给 CLI：
  - `archlang context --level starter`：一屏入门，约 3 KB；
  - `--section spec|workflow|cli|errors`：整段读取，最小的一段就是整份规格书。
- 没有入口能只给"门"或"家具"这一部分。规格书的 Elements 段（约 17.6 KB）只能整段读（`spec-context-audit.md` §1）。
- 诊断已经能引导下一步：有 `validate.next`、`hints`、`explain`。但它们不告诉代理"缺的是哪一块语法"，代理只好回头读全文。

## 2. 实测（不是评测）

数据来自一个公开的 Claude artifact：页面里打包已发布的 1.74.1 编译器，模型通过页面工具 `check_plan` 编译。所有者账号、`default` 档，每行只跑一次，brief 各不相同。

| 给模型的参考 | brief | 检查次数 | 结果 |
|---|---|---|---|
| 整份规格书（约 30 KB） | 一居室，约 50 m² | 4 | 干净 |
| 同上，改图 | 卧室加大、加书房 | 2 | 留 1 条 `W_ROOM_VIA_PRIVATE`（模型说明了保留理由） |
| 入门版（约 2.5 KB）+ `read_reference(topics)` + `explain_code(code)` | 两居室，约 75 m² | 6 | 干净（72 m²） |
| 同上 | 咖啡馆，约 120 m² | 7 | 留 2 条提示 |

这里只能得出一个结论：入门版加按需查阅可以走到干净图。样本只有 1，brief 也不同，不能用来比较检查次数、token 或成功率，也不构成任何模型收益的说法（铁律 § Eval；AF34 同样禁止）。

页面切参考的办法是：按规格书自己的 `##` 段切，Elements 代码块按每行开头的关键字切，共 32 个主题。主题列表见 §3。

## 3. 方案

1. **按主题取参考，入口用 AF18 已定的名字。**
   - CLI：`archlang context --for door,furniture`。
   - MCP：`reference` 工具，加上 `archlang://reference/{topic}` 资源。
   - 内容从生成规格书的同一份数据切出，由 `gen:spec` 同时产出主题表。不手写第三份描述（AF18 的禁令）。
   - 主题包括：`rules`、`structure`、`clauses`、`scripting`、`examples`，以及 Elements 的每个关键字（`room`、`door`、`window`、`furniture`、`stair`、`level`……）。
   - 遇到未知主题，返回主题清单和最近的拼写建议，不报错退出。
2. **MCP 说明改为入门版优先。** 先读 `archlang://context` 的 starter 级别，缺什么再按主题取；完整规格书仍然列出，作为回退。MCP 目录审核的限制不变：说明里不写 shell、CLI、npx。
3. **诊断指向主题。** 只对 `validate` 的 `next` 加 `see: ["door"]`。主题由错误目录里的元素映射生成，没有映射就不加这个字段。这一步改的是 CLI 和 MCP 的 JSON 输出，不动 `lint()`、`describe()`、`compile().diagnostics`。开工前先确认它是否落在任何字节恒等律的摘要里；如果落在里面，按 RM-D56 的方法逐行证明。
4. **技能第 1 步改为读入门版。** 只改这一句；按任务拆分技能仍归 AF34。

## 4. 证明

- 漂移测试：所有主题按顺序拼起来，等于规格书正文（不丢字、不重复）；主题清单与 Elements 的关键字一一对应。
- 未知主题、空主题、超过上限的主题数，都返回可恢复的提示。
- MCP 说明的字节测试照旧，并新增一条：说明里不出现"整份规格书"作为唯一入口。
- 成本对照按 [AF22](../cards.md#af22) 的离线口径（每张 brief 到 lint 全过所需的 token 数），只报数字，不写结论。付费运行归所有者。

## 5. 边界

- `spec.llm.md` 的字节与上限不动；不是新语法；不改 `compile()`。
- 完整入口保留：`archlang://spec`、`archlang spec`、`--section`。
- AF18 落地后，主题内容换成生成的类型化签名，入口和主题名不变。

## 6. 待所有者决定

- 本卡是否排在核心车道 AF18 之前（`v3.md` §3 的默认顺序是 AF35 → AF18）。
