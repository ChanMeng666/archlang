# Codex offline use and context cost

**Status.** Pathway record, 11 December 2026, source baseline `0b9737b6b`. A preinstalled CLI completed both turns with the default workspace-write network policy. There was no npm fetch in either Codex run. A first install on a machine without the CLI remains untested. Evidence is kept in the private lab.

## Shared brief and method

**Turn 1**

> Draw a one-bedroom flat as an ArchLang floor plan: about 9 m by 6 m outside. A living room with an open kitchen along
> one wall, one double bedroom, one bathroom with a shower, WC and basin, and a small entry hall. One front door from the
> hall, a window in every habitable room, paper A3, scale 1:50. Check it compiles cleanly and show me the drawing.

**Turn 2**

> Make the bedroom 600 mm wider. The bathroom is protected: its position, size and fixtures must not change. Check the
> plan again, and tell me what moved.

`docs/integrations.md` describes two Codex entry points. The Plugins tab installs a ZIP with five skills and the hosted MCP connection. Manual installation copies selected skill folders to `.agents/skills/`. Each CLI run started in its own empty directory with the workflow and edit skills copied there. The ZIP builder pins npm install instructions to a release. The two source skills used here already call a global CLI. They direct the agent to MCP if the CLI is missing. Neither requires `npx`.

Each CLI turn used a fresh `codex exec` with the same model, low effort and the shared text above. The harness named the local path and output files and pointed turn 2 to the saved turn-one source. “Offline” refers to the shell sandbox. The Codex client still contacted its model service. Network-on made network access available to shell commands. Neither trace contains a registry request, a network-denial message or a hosted fallback. On a cold machine, the skill's global install would need the package from a registry or local cache, and the hosted fallback would need network access. The runs supply no observed npm error or recovery hint for that case.

For each completed path, we saved both drawings and compared the full bathroom room object and all three bathroom furniture rows from `describe`, in returned order, serialized to compact UTF-8 JSON. The SHA-256 prefixes below identify the matching bytes. Furniture rows identify the pieces and their room. A separate comparison of the three full Plan JSON furniture objects verified their resolved locations, dimensions and rotations.

## Local CLI with workspace-write

**Host and version.** Windows, Codex CLI 0.175.0, `gpt-6.2-sol`, global npm ArchLang 1.72.1. The agent found the Windows command shim on PATH.

**Drawing and diagnostics.** Both SVGs fit A3 landscape at 1:50. The original was 18,357 bytes and the edit 18,109 bytes. Final strict validation returned no diagnostics on either turn.

**Protected edit.** Bedroom centreline width went from 4,600 to 5,200 mm. Its east wall and bed moved 600 mm, and the overall dimension changed. Outside width grew from 9,000 to 9,600 mm. The bathroom stayed at (6200, 3200), centreline size 2600 × 2600 mm. Its 525-byte comparison matched (`4b5a015d81ec`).

**Failures, retries and time.** Turn 1 took 54.95 s. Strict validation reported `W_FURNITURE_WALL_COLLISION` (“50 mm into its 200 mm thickness”) and two `W_DIM_INSIDE` warnings. The hints identified the wall face and the reversed dimension endpoints. The agent placed the sofa against the wall, reversed both dimensions and reran the checks. Turn 2 took 81.13 s. A text search returned no matches. Piping the candidate to the CLI produced `E_PARSE` twice at the first character: `Unexpected character "\uFEFF"` (U+FEFF). The diagnostic located the character but gave generic grammar advice. Changing PowerShell's output encoding did not fix the pipe. After reading the shim, the agent passed the source directly from Node to the installed CLI and completed the impact check and compile.

## Local CLI with network access

**Host and version.** Same Windows client, model and global npm ArchLang 1.72.1, with `danger-full-access`. No version was resolved by `npx`.

**Drawing and diagnostics.** Original SVG 16,563 bytes, edited SVG 16,659 bytes. Both final strict validations returned no diagnostics. Both sheets fit A3 landscape at 1:50.

**Protected edit.** Bedroom centreline width went from 3,600 to 4,200 mm. Its right wall and window moved 600 mm and the label moved 300 mm. Its bed and door stayed put. Outside width grew from 9,000 to 9,600 mm. The bathroom stayed at (6550, 3450), centreline size 2250 × 2350 mm. Its 526-byte comparison matched (`665e2c6a7e8b`).

**Failures, retries and time.** Turn 1 took 75.04 s. The first strict check reported `W_LEAF_ACROSS_DOORWAY` (“675 mm of its 800 mm doorway clear (700 mm needed)”). Moving the bath door and changing its hinge led to two `W_SWING_OBSTRUCTED` results, “7 mm short” and “280 mm short”. Moving the WC gave `W_WC_SIDE_CLEARANCE` (“50 mm short”). The measurements guided the final WC offset of 850 mm. Turn 2 took 59.01 s. An unquoted comma list through the PowerShell shim gave `error: unknown --select key "rooms furniture"`. It listed valid keys without explaining PowerShell quoting. The agent quoted the list and used the command shim successfully. Incidental searches returned no matches at startup on both turns.

## Hosted MCP over Streamable HTTP

**Host and version.** Direct JSON-RPC client `archlang-path-record/1`. At `https://mcp.archlang.uk/mcp`, `initialize` negotiated protocol `2025-06-18` and returned server `archlang 0.1.0`. That version identifies the worker. The handshake provides no core package version. The served spec matched the worktree spec byte-for-byte. The worker builds a stateless server per request (`packages/mcp-worker/src/server.ts`).

**Drawing and diagnostics.** After `initialize`, `tools/list` and `resources/read archlang://spec`, the agent authored the flat from the shared brief. Each turn ran strict `validate`, SVG `compile`, `describe` and `finish`. Both final validations and compiles had empty diagnostics. Both SVGs were 13,222 bytes, A3 landscape at 1:50. Both finish previews proposed dimensions, schedule, legend and title. They left the partly furnished living room without a sofa and the entry outside the furnishing table. The drawings use the authored sources. One additional JSON compile per turn supplied the fixture geometry.

**Protected edit.** Moving the partition from x = 5600 to 5000 widened the bedroom from 3,200 to 3,800 mm between centrelines. Living room and hall widths decreased. The outside remained 9000 × 6000 mm. The bathroom stayed at (0, 3600), centreline size 2400 × 2200 mm. Its 511-byte comparison matched (`63243f7ccb53`).

**Failures, retries and time.** The first validation returned `W_HOB_NO_LANDING`: “The stove in Living and kitchen has 0 mm of worktop on one side and 0 mm on the other”. The hint identified each short side and gave counter placements. Extending one counter and adding the other cleared the warning on one retry. Turn 2 passed on the first call. Elapsed wall time from initialize through the first finish was about 89 s, including authoring and correction. From edited validation request through the second finish it was about 1 s. The later geometry checks are excluded.

## Standalone chat on claude.ai

**Host and version.** claude.ai in Chrome, with the ArchLang custom connector to the hosted server above. The model picker showed the account's default small model; it was not chosen for this record. The chat UI shows no server or core version. The operator's first message carried a stray skill prefix left in the composer. Claude said it was skipping that skill, so it did not change the run.

**Drawing and diagnostics.** Turn 1 read the spec resource and compiled a first draft with no diagnostics. Strict validation then reported the bed in the bedroom doorway, the shower in the bathroom doorway, the fridge against the kitchen window, and a kitchen without a sink or stove. A second strict round asked for two fixtures to be rotated 180° and flagged the front door's leaf blocking the bathroom door. Claude made the bathroom door sliding. The third strict validation was clean. The final compile rendered in the inline viewer card, A3 landscape at 1:50, about 9.2 × 6.2 m outside. Claude modelled the kitchen as a separate 12.0 m² room, not along one wall of the living room as the brief asked.

**Protected edit.** The bedroom went from 4,000 to 4,600 mm (14.4 → 16.56 m²). Its window and bed moved, and the outside grew to about 9.8 × 6.2 m. Claude said this exceeds the brief and offered to narrow the living room instead. It said the bathroom's position, size, door and fixtures were unchanged, and that the bathroom's right wall is now exterior because the bedroom no longer runs past it. That claim was read from the source. No `describe` comparison or impact check was made, so on this path preservation was asserted, not measured.

**Failures, retries and time.** No tool errors. Two strict-validation rounds failed on turn 1 and each was followed by edits. Turn 1 took about 9 minutes; turn 2 about 2 minutes with one strict validation. Screenshots of the viewer and the turn-2 summary are kept in the private lab.

## Offline delivery options

On the built worktree (package manifest 1.73.0), `npm pack --dry-run --json` reported **5,023,915 bytes packed** and 18,368,569 unpacked. The published-file selection under `dist/` totaled 14,243,312 bytes, including source maps and declarations. The 146,978-byte CLI entry and its recursively referenced relative JavaScript modules together occupied 3,414,851 bytes across 13 files. This static count excludes data files and optional backends.

For the CLI used in the runs, `npm pack --dry-run --json` over the installed 1.72.1 package reported 5,001,404 bytes packed and 18,283,410 unpacked. Its packed file list included 14,172,370 bytes under `dist/`, of which 146,978 bytes were the `dist/cli.js` entry point. The entry imports shared chunks. A bundle also needs the package metadata and the texts read by commands such as `spec`. These figures exclude Node and any separately installed optional rendering backends. The core compiler has zero required runtime dependencies.

| Offline option | Bytes and behavior | Update and provenance |
|---|---|---|
| Bundle a pinned CLI with the plugin | Budget roughly one packed core package per plugin download. With a compatible Node already present, a plugin-relative executable could compile, validate, describe and export SVG on first use. | Vendor the exact released npm artifact. Verify its registry integrity and OIDC provenance against the release, record the version and digest in the plugin build, and check the extracted files. A plugin ZIP adds a distribution step. Each CLI upgrade needs a rebuilt and redistributed plugin. |
| Document a global install | Zero CLI bytes added to the plugin. Provision the npm package once before disconnecting. For the measured release, `npm i -g @chanmeng666/archlang@1.72.1` followed by `archlang --version` selects the tested CLI. The on-disk install can grow with optional dependencies. | The operator chooses when to update the pin and checks the published npm provenance and integrity directly. Record the resolved executable and version per run. The CLI and the skills can age independently. |
| Carry a read-only spec | 30,009 uncompressed bytes at this baseline, plus a short instruction. An agent can draft or edit source offline. Compilation, the drawing, diagnostics and measured protection remain pending until a compiler is available. | Copy the generated spec from the pinned release. Check it byte-for-byte against the source artifact and update it with the plugin. A detached copy needs its own version and digest to trace the language forms it describes. |

## Context cost

UTF-8 file bytes at the source baseline, with LF line endings. The estimate is bytes divided by four, rounded up per row. It prices one full read. The model tokenizer, host instructions, tool schemas, caching and retention can change the actual count.

| Text | Bytes | Estimated tokens |
|---|---:|---:|
| `spec.llm.md` | 30,009 | 7,503 |
| `archlang` workflow | 36,387 | 9,097 |
| `archlang-brief-to-plan` | 8,193 | 2,049 |
| `archlang-edit-plan` | 8,130 | 2,033 |
| `archlang-export` | 5,457 | 1,365 |
| `archlang-review-plan` | 4,400 | 1,100 |

Skill discovery exposes names and descriptions. The five source skill bodies total 62,567 bytes (about 15,642 tokens). The traces show explicit full-file reads of the workflow on turn 1 and both the workflow and edit skill on turn 2. Both turns also requested the global 1.72.1 spec, which still contained 30,301 bytes. At file sizes these reads amount to 66,688 bytes (about 16,672 tokens) and 74,818 bytes (about 18,705 tokens) respectively, before tool-result truncation. Installing five skills does not imply reading five full bodies on every turn.

| Codex usage event | Input | Cached input (included in input) | Output | Reasoning output |
|---|---:|---:|---:|---:|
| Workspace-write, turn 1 | 227,058 | 192,256 | 1,216 | 38 |
| Workspace-write, turn 2 | 347,870 | 316,544 | 1,592 | 63 |
| Network-on, turn 1 | 401,732 | 367,616 | 1,513 | 74 |
| Network-on, turn 2 | 280,820 | 245,376 | 1,109 | 31 |

Each event reported zero cache-write input tokens. These are per-turn observations across multiple model calls. Repeated spec and workflow reads contribute input, as do shell output, host context and repair turns. The shared files had the same lengths on both network settings. Neither these estimates nor these usage events isolate a cause for the earlier reported billing difference.

**Alignment with the [spec context audit](./spec-context-audit.md).** Keep the preamble, seven rules, rooms-first lead fence, plan skeleton and height semantics, element signatures and constraints, scripting and keyword fallback. Keep the diagnostic loop and topology repair sequence. The audit treats L-shaped room detail, accessibility settings, furniture enumerations, the full command table and worked examples as candidates for on-demand reading once their replacement paths cover the same facts offline. The first cut removed the duplicate `suggest` summary and furniture mistake section and restored the short anchor instruction. Its net saving was 292 bytes, from 30,301 to 30,009. Counting the gross deletions again would overstate the remaining opportunity.

## Options and recommendation for the owner

For users who can provision a machine before going offline, prefer documenting a pinned global install and a version check first. It already completes both turns and retains the published package's provenance. Give a missing-CLI message a concrete offline next step and identify which checks require a compiler. If a first-use requirement includes a disconnected machine with only the plugin installed, consider shipping the verified npm payload with the plugin. Keep a spec-only draft available for hosts that cannot execute Node. Any change to packaging, skill loading or spec sections is an owner decision.
