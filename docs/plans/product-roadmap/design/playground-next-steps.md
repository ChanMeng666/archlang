# After a plan draws in the Playground

[EMB.14](../cards.md#emb-14) · Design only. **Leave the Playground unchanged.**
All four routes below are unverified with receivers. [RM-D304](../rulings.md#rm-d304)
requires a separate decision before implementation.

## Where the receiver got stuck

[EMB.12](../cards.md#emb-12) starts **after** the handover. In the
[scripted walk](../../../../packages/web-component/examples/takeover/README.md#the-takeover-walk),
three drawings with their sources left the receiver asking which plan to use, who chose
it, what was agreed and what remained open. Adding a note identifying the chosen source
by hash and a separate intent file let it start from plan A and judge all six candidates
without a wrong verdict. With only the copied request from a streamed reply, it could
identify the plan but still had to ask how to measure the requirement.

The [observation sheet](../../../../packages/web-component/examples/takeover/record-sheet.md)
is blank. The script never had to find a guide. We have evidence about lost context,
but none about whether receivers need help finding a route. If they already find the
right guide and lose the agreement later, stop here. More links cannot recover it.

## Proposed menu

When the **current source** compiles and draws, group these four guides under
**Next steps** at the top of [More → Links](../../../../playground/index.html)
on desktop and phone. Reuse the existing Agents link for the third row. While a
compile is pending or has failed, show the ordinary links without this group, even
if the last good drawing is still visible. Leave warnings visible. Recompiling
must never open the menu or move focus.

> These guides open in a new tab. To use your own plan, open **Source** and copy the
> version you chose. The guides receive no plan.

| Link and destination | Who opens it | What they leave with | Receiver evidence |
| --- | --- | --- | --- |
| [Draw a plan in Markdown](https://archlang.uk/embed#in-a-markdown-site) · [EMB.2](../cards.md#emb-2) | A site author who controls the Markdown build | The plugin setup and an editable `arch` fence that builds to inline SVG. The [Two floors example](../../../../packages/markdown/README.md#a-plan-with-several-storeys) shows how to choose a storey. | Unverified |
| [Update a GitHub README automatically](https://archlang.uk/embed#in-a-github-readme) · [EMB.1](../cards.md#emb-1) | A maintainer who keeps plans in Git | A [workflow to pin to a release](../../../../actions/compile/README.md#usage) and a relative image reference for [Studio](../../../../examples/studio.arch). The default upload only creates an artifact. To keep the SVG in Git automatically, enable `commit: "true"` with write access. | Unverified |
| [Prepare an edit for a coding agent](https://archlang.uk/agents#the-loop) | Someone handing work to an agent with a shell and no chat history | A local CLI workflow to check the edit against the original brief. As in the [takeover example](../../../../packages/web-component/examples/takeover/README.md#the-takeover-walk), supply the chosen `.arch`, who chose it, the requested change, agreed measures and open questions. | Unverified |
| [Keep editing in VS Code](https://archlang.uk/vs-code) | Someone who wants to edit the source locally | The extension setup and a quick fix to try on [Little House](../../../lessons/words/house.arch). Save the copied text as `.arch` to edit locally. Use `archlang compile` to draw it. The extension previews drawings in Markdown fences only. | Unverified |

Use direct links with no referrer, tracking parameters or plan data. Opening a guide
does not copy, upload, store or forward the drawing or source. Keep the existing
[example and first successful edit counts](../cards.md#rm9-117) and
[allowlisted referral counts](../cards.md#rm9-118) unchanged. Add no events or
redirects. Those totals cannot tell us which route a receiver completed.

## Examples run locally

1. **Markdown.** Rendered the Two floors fence with `md.use(archMarkdownIt, { compile })`.
   Level 2 produced one SVG labelled Bedroom. Changing only the level to 1 produced
   one labelled Living.
2. **README.** Copied Studio to `plans/studio.arch` and ran the
   [Action compiler](../../../../actions/compile/run.mjs) locally.
   Its SVG matched the CLI output byte for byte. Use `![Studio](plans/studio.svg)`
   in the root README. The job summary also offers an edit link containing the
   entire source at that revision. Add a file link separately. No workflow ran.
3. **Agent.** Ran the [walk](../../../../packages/web-component/examples/takeover/walk.ts)
   and used `archlang validate` with the picture handout's `intent.json` as
   `--intent` for both plans. Plan A passed at 3,850 mm between wall faces against
   a 3,600 mm minimum. Candidate F dropped the minimum and still drew, but failed
   at 3,450 mm with `E_INTENT_ROOM_DIMENSION` (exit 2). No model took part.
4. **Editor.** Replayed the [editor demo](../../../../docs-site/demos.mjs) on
   Little House through the compiler and code actions. Typing `windw` gave
   `E_PARSE`. The suggested `window` fix restored the file exactly and cleared
   compile and lint diagnostics at both 1,400 and 1,500 mm window widths. This
   exercised the fix outside VS Code.
