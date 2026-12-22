# What should survive a change of plan?

An agent can initiate a revision from a task or an upstream change, test alternatives and select a reversible successor within the delegated scope. The host preserves the original requirements. ArchLang checks represented facts. A person can inspect, redirect or require approval. Follow the [delegation rules](ai-native.md) before treating missing information as a reason to interrupt.

This is a way to review proposals. [Roadmap §3](../v3.md) still sets the order. [Decisions](../rulings.md) still govern changes to the language and its limits.

## Protect the purpose of the edit

Suppose someone wants to draw beside their child. They suggest moving a partition by 400 mm. The living room must retain at least 3,600 mm of clear width. Treat the move as a suggestion unless the brief makes it mandatory.

In a rectangular study with a clear floor of 2,850 × 4,000 mm, two 1,500 × 700 mm desks can sit side by side along the longer wall. A test for equal vertical coordinates would reject them after a quarter turn. A lock on both desks would also reject moving the pair together. Check the relationship in the desks' own orientation. Check window operation separately if the new position puts them below a window. A plan without the sill and opening details cannot settle that question.

If the move itself is mandatory and violates the clear width, report the shortfall and check whether a permitted alternative resolves it. If a hard requirement must change, keep the selected plan intact and request only the missing decision.

## Read a proposed revision

- **Identify the baseline.** Alternatives share the same brief. A revision starts from the chosen option. Carry forward confirmed conditions, their measurement basis, preferences and the questions still open. A proposed layout is evidence of one way to meet the brief.
- **Check the measurement.** The [intent contract](https://archlang.uk/intent) measures rectangular room dimensions on wall centrelines. In this example the shorter clear span is the width, so `keep min clear lounge 3600` tests the intended limit. A different shape or a direction-specific brief needs its own check.
- **Check the agreement too.** Run strict validation on the candidate and [compare it to the selected source](https://archlang.uk/edit-one-room). Inspect removed, weakened and broken conditions, plus refused locks and new diagnostics. A candidate may pass after a requirement disappears. A lock protects a named element within the comparison's scope. It cannot infer why the person cares about it.
- **Hand over what the next editor needs.** Preserve editable source and the confirmed brief. [Plan JSON](https://archlang.uk/reference) reports omitted keeps on export. Do not infer the original requirements from a drawing or a successful reimport. Report what was checked and what the next person still needs to verify.

## Choosing a revision in a reply

Use the [conversation acceptance cases](chat-replies.md) when a person compares options,
takes away a file or asks for one more change. The visible plan, copied input, download
and next edit must refer to the same choice. Check that choice again after a delayed result.

## Evidence that would matter

For a homeowner, count repeated explanations and manual corrections. For an integrator, count special checks the host must maintain. For a designer, measure how much geometry or reasoning the next editor has to reconstruct. Compare the time each person spends reaching an accepted revision against their normal tools, including existing CAD templates. Record missed requirements and valid alternatives rejected as well as time saved.

These questions complement the [first-use baseline](../../public-surfaces/first-use.md), [clear dimensions](clear-dimensions.md) and [room checks](room-type-checks.md). They do not establish adoption, savings, professional acceptance or a guarantee across models and file formats.
