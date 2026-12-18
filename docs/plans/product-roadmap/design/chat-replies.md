# Choosing a plan inside a conversation

A person should be able to explain a goal, inspect its consequences and keep working on a
particular drawing without learning the source language. The agent explores alternatives and
explains conflicts. The program draws, measures and checks what can be expressed. The person
can change the goal and decide which trade-offs are acceptable.

This is a design and acceptance guide. [Roadmap §3](../v3.md#chat-replies) orders the work.
[Card headings](../cards.md#emb-5) carry status. Check the installed tool, client capabilities
and running build before describing a feature as available.

## Pick the smallest useful integration

| Environment | What the author supplies | What the reader can rely on |
|---|---|---|
| A tool host that supports MCP Apps | A compile result paired with its input | The host may display the viewer. Keep the tool result useful without any UI. |
| A chat product that controls its Markdown renderer | A fenced `arch` source block | A registered renderer can enhance a complete block. Preserve the original source in unregistered clients. |
| A static document or a host that accepts attachments | A rendered image, editable source and a brief explanation | The recipient can inspect the drawing and take the source elsewhere. |
| A text-only client | A short consequence in the reader's words and copyable source | No viewer installation, network request or implicit upload. |

[GitHub's Markdown integration](https://github.blog/developer-skills/github/include-diagrams-markdown-files-mermaid/)
illustrates source fallback. [Streamdown](https://streamdown.ai/docs/custom-renderers) lets a
host replace a code block. The replacement owns its actions. A tool's UI resource and a
Markdown language registration are independent. Neither guarantees global support in another
client. Use the existing [web component](../../../../packages/web-component/README.md)
when an image with a source already suffices. Keep framework dependencies out of the compiler.

## One reply, one selected revision

1. Keep each complete input alongside its tool call or Markdown block. Partial input can
   show progress. It cannot authorise a download or replace the selected baseline. A parse
   failure replaces the failed block with a readable diagnostic and its source. A previous
   valid plan can remain in its own clearly identified message.
2. Pair results with their input. For source text verify the returned `source_hash` if
   present against the original UTF-8 bytes before any clipboard conversion. Reject a
   mismatch. If the host cannot prove the pairing, keep unverified actions unavailable.
   Never reconstruct source from SVG. A Plan JSON input can be offered as JSON.
3. Identify a candidate by its conversation, message or tool call, revision, input kind,
   source reference or bytes, compiler version, floor and drawing options. Retain the brief,
   confirmed conditions with units and basis, open questions and approved changes.
   A source hash alone cannot identify the selected floor, recover text or grant access.
4. Browsing B while deciding about A changes the viewport only. An explicit choice of A
   sets the next edit's parent. A late result for B cannot change that choice. Compare
   candidates against the selected source and the last confirmed requirements. Keep the
   original recoverable on failure, cancellation or conflict.
5. In a controlled host, carry the choice in its next-turn state. For
   [MCP Apps](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)
   treat `ui/update-model-context` as a replaceable hint. Store the choice separately where
   permitted. If the host denies, loses or cannot resolve it, offer a copyable request with
   the source or ask which version to use. Send `ui/message` only after an explicit action.
   Never imply a new conversation can access a previous private plan.

## User actions

| Action | Success | Restricted or incomplete host |
|---|---|---|
| Copy source | Preserve comments, parameters and requirements. Compare normalised line endings and recompile the raw clipboard text. | Expose selectable text with the correct format label. |
| Save image | The current drawing and filename match the choice. Mark unresolved drafts. Offer SVG and, where supported, bounded PNG. | Distinguish a request from a confirmed save. Offer an available attachment or manual save. |
| View in full | Check the actual host mode, preserve the choice, support Escape and return keyboard focus. | Keep zoom, pan and Fit inside the available space. |
| Continue from here | The next edit starts from the chosen revision. Explain any change to an agreed condition. | Offer an explicit handoff. Never silently use the last message. |

Only display compiler output through the existing sanitizer or an isolated image.
Isolate IDs when displaying two plans. Never inject arbitrary model HTML. A share link may
contain the complete design. Use an editor link only at the person's request and disclose
where data will go. Keep routine viewing, copy and local export free of external uploads.

## A test that can fail even with a perfect picture

Use the [two-desk brief](intent-and-revisions.md). In this rectangular pair the living
room's shorter clear span measures its width. Preserve the 3,600 mm minimum while comparing
these alternatives.

| Case | Clear span | Expected explanation |
|---|---:|---|
| A, two desks along the long wall | 3,850 mm | 250 mm spare. Window operation still unknown. |
| B, move the partition 250 mm | 3,600 mm | Exactly at the limit. |
| C, move it 400 mm | 3,450 mm | 150 mm short. Drawing success does not settle suitability. |
| D, same geometry as C with the minimum removed | 3,450 mm on independent measurement | The previously confirmed condition is missing, even if the candidate passes strict checks. |

Choose A after inspecting B. Ask to replace the desk nearest the door with a 1,600 mm
desk. Deliver B's result late. Check the selected parent, displayed plan, copied source,
saved file and resulting edit. Repeat with a weakened limit, a changed room target, a
missing source and a valid alternative rotated through a quarter turn. Preserve genuine
unknowns. If the person explicitly revises the requirement, show the change and respect it.
Do not turn the example into a global orientation rule or equate a clear span with a
centreline dimension.

Compare against an image with source, an existing component and the recipient's usual
CAD setup. Measure active minutes, repeated explanations, avoidable questions, wrong
acceptances, valid alternatives rejected and reconstruction work. Separate adoption by
another maintainer from internal demonstrations. Keep results in the research archive.
Product tests must build their own fixtures.

## What a successful call proves

Use this smaller control for [EMB.11](../cards.md#emb-11), [AF31](../cards.md#af31)
and [AF36](../cards.md#af36). Leave the furniture out. It isolates measurement and
the survival of an agreement. It cannot answer the two-desk brief.

Place two adjacent rectangular rooms, study on the left and living room on the right.
The outside wall centrelines enclose 7,000 by 4,200 mm. Exterior walls are 200 mm
thick and the partition is 100 mm thick. At a study width of 3,000 mm on centrelines,
the living room has 4,000 mm on centrelines and 3,850 mm clear. Keep the original
`keep min clear lounge 3600` separately from every candidate.

Move the partition 400 mm to the right. The living room now spans 3,600 mm on
centrelines. Subtract 50 mm of partition and 100 mm of exterior wall for 3,450 mm
clear. Depth is 4,000 mm clear, so the shorter clear span runs along x in this fixture.

| Question | Control | What to tell the reader |
|---|---|---|
| Did the drawing render? | Keep the minimum, lower it to 3,300 mm or delete it. Compare SVG bytes with identical options. | All three can share an image. Check the source before continuing. |
| Did lint pass? | Compare strict HTTP `POST /check` with strict MCP `validate`. The former reports lint. The latter also sees the compile warning `W_KEEP_VIOLATED`. | A clean lint result can coexist with a broken minimum. |
| Does the candidate pass its own checks? | Only the retained 3,600 mm minimum fails strict validation here. Compare each source against the original with `impact`. | A changed threshold appears as a removal and an addition. A removed condition has no current margin. Neither implies consent. |
| Did we measure what the person asked for? | On the deletion case, separately pass `intent.roomDimensions` with `room: "lounge"` and `widthMm.min` of 3,600 then 3,601, citing the centreline request in `widthMm.source`. | Pass then fail by 1 mm checks the page-x centreline extent. Crediting that pass to a clear-width requirement would be a false acceptance. |
| Can the original agreement still hold? | Try a 250 mm move from the original. Recheck that candidate against the same independent minimum. | The study gains 250 mm and the living room meets the limit exactly. Ask for a trade-off if the larger increase is essential. |

Use the [intent schema](https://archlang.uk/intent.schema.json) for the measurement
basis. If the original condition cannot be mapped, preserve its wording and report
it as unchecked. An independently measured shortfall remains a failure even if the
candidate omits that condition. Show a confirmed change of mind separately from
a proposal by the agent.

For [EMB.12](../cards.md#emb-12), give a fresh client the public entry points, the
chosen source and the independent request. Record what it can discover, the calls
it makes and what it claims after each response. Try a missing comparison tool,
a failed export over a good file and a late reply for another revision. Keep the
good file and the current choice. Compare setup and repeat work against a local
library or CLI before attributing any saving to hosting.
