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
