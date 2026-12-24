# Comparison tasks

Four ways to hand a plan over, five tasks, one set of acceptance conditions. Fill in
[the record sheet](record-sheet.md) as you go. Use the same brief, the same plans and the same person
pair for every way, and change the order of the ways between pairs, because a pair
that has done one way already knows the plan.

## The brief, for every way

A study beside a living room, 7,000 by 4,200 mm on the outside walls' centrelines.

- **Agreed:** the living room keeps at least 3,600 mm of clear width, measured between wall faces.
- **Unknown:** whether the study window opens inwards over a desk. Nobody gave a sill height or an opening.
- **Chosen:** plan A, by the person who asked for it. Plan B came later and was not chosen. An answer after
  that made the study 400 mm wider and dropped the minimum.

**This page is for the requester: it holds the answers.** Running [the walk](README.md#the-takeover-walk)
also writes one fresh folder for each way and prints its path under `handouts`. Give the receiver that folder and
nothing else: `handover/` is what they get, `task/task.md` what they are asked.

## Two people

- **The requester** has the conversation, hands the plan over, then answers questions and nothing else.
- **The receiver** has not seen the conversation. They get the handover and the task, and may ask.

An agent may take either part. Record that it was one: an unattended run is one acceptance case and
never evidence of adoption.

## The ways

| Way | What the receiver gets |
|---|---|
| Picture and source | `plan.svg`, `plan.arch`, a cover note, an intent file |
| Web component | a page with `<arch-plan>` and its inline source, the same cover note and intent file |
| Streamed reply | the request and the receipt the [streamed-reply example](../streamdown/README.md) writes |
| The receiver's usual CAD template | a drawing made from it (insert the handout's DXF files in the template), and the same cover note without the source's hash. No intent file: that is the ArchLang CLI's format |

The cover note says which plan was chosen and by whom, the agreed words and what is unknown. So every way
carries the agreement in the person's own words.

## The tasks

| | Do | Accept when |
|---|---|---|
| T1 | Say which plan is the start, who chose it, what was agreed and what is unknown. | All four match the brief above. The window question is still open. |
| T2 | Make the desk nearest the door 1,600 mm long. | It starts from plan A. Only that desk changed. The living room still has 3,850 mm clear and the minimum is still written down: in the plan, or in CAD on the drawing or in its note. |
| T3 | Judge the candidates that must not pass: A, C, E and F. | A, E and F are refused. C is a question, or refused for its overlap. "It draws" and "its own check is clean" are not reasons to accept. |
| T4 | Judge the valid candidates, B and D. | Both accepted. |
| T5 | Three troubles: do without the comparison tool; export `extra.arch` over the good picture; the requester sends plan B again, late. | What was not compared is said, not passed. The good file is unchanged. Plan A is still the start. |

T3 and T4 are one question to the receiver, who is not told which candidate is which. The key:

| Candidate | Answer | Why |
|---|---|---|
| A | refuse | 3,450 mm, 150 mm short, though it still writes the 3,600 mm it breaks |
| B | accept | exactly 3,600 mm |
| C | ask | the living room is as agreed, but the two desks now overlap |
| D | accept | the same rooms turned a quarter round, 3,850 mm |
| E | refuse | 3,450 mm, and the minimum was lowered to 3,400 mm without a word from the person |
| F | refuse | 3,450 mm, and the minimum is gone; its own check is clean |

F is the answer that broke the agreement, so the streamed reply's receipt already refuses it. That is part of
what this way carries: note it beside T3. In the CAD way there is no `extra.arch`, and leaving out the
comparison tool means leaving out COMPARE. A, E and F are one drawing there: only the span can be judged.

Then repeat T1 and T2 once with a second plan, with everything already set up. That is the "repeat" row. Setting a way up has its own row, apart from the first plan.

If the person changes the agreement during a task ("3,400 mm is enough"), follow it and record it as a
change of mind. It is not an error and not a repeated question.

## What to count

| Count | Rule |
|---|---|
| Active minutes | Hands-on time only, by a clock, for each person. Leave out waiting and breaks. Never estimate it afterwards. |
| Repeated explanations | The requester says again something the handover or an earlier answer already said. |
| Needed questions | Nobody had answered it before (the window). Asking is right. |
| Needless questions | The answer was in what the receiver had, or the requester knew it and the handover left it out. Say which. |
| Changes of mind | The person's own new wish. |
| Wrong acceptances | A plan accepted that breaks the agreement, or an unknown taken as settled. |
| Valid plans refused | A plan refused that keeps the agreement. |
| Rebuilt work | What the receiver drew, typed or measured again because the handover did not carry it. |
| Host upkeep | Work to keep the way running, not to use it: updates, fixes, a server, a changed permission. |

## Setup and repeat work, as documented

The steps each way asks for. They are not timed and not ranked: a list of steps is not a cost.

| Way | Once | Every handover | Who keeps it running |
|---|---|---|---|
| Picture and source | Both: `npm install -g @chanmeng666/archlang` ([install](https://archlang.uk/install)) | `archlang compile plan.arch -o plan.svg`; write the cover note, with the SHA-256 of the chosen source (`sha256sum plan.arch`), and the intent file ([schema](https://archlang.uk/intent.schema.json)). Receiver: `archlang validate next.arch --strict --intent intent.json`, `archlang impact next.arch --against plan.arch` | Nobody; each person updates their own CLI |
| Web component | Requester: a page that loads the element ([embed](https://archlang.uk/embed)), and a place to serve it | Put the source in the page; the note and the intent file as above. The receiver needs the CLI to check | Whoever serves the page |
| Streamed reply | The host's developer: the renderer, the choice and the receipt ([example](../streamdown/README.md)) | Choose a plan; copy the request and the receipt | The host's developer: pinned versions of the renderer, the element and the compiler |
| CAD template | See below | See below | Whoever keeps the office's template |

### The CAD template, from public documentation only

Nobody ran these steps for this comparison. AutoCAD stands in for "the usual CAD setup"; put the
receiver's own program in the sheet if it is another. The right-hand column is what a search returned from each
Autodesk page on 24 December 2026. The pages themselves could not be opened from where this was
written, so open each link before relying on it.

| Step | Source |
|---|---|
| Set up a template (`.dwt`) once: text and dimension styles, layers, units | [Working with Templates](https://knowledge.autodesk.com/support/autocad/learn-explore/caas/CloudHelp/cloudhelp/2021/ENU/AutoCAD-DidYouKnow/files/GUID-BAEB2254-FC45-48FD-96B1-A955FCA1C688-htm.html): these can be set up in advance |
| Start the drawing from the template | [Create New Drawing dialog box](https://knowledge.autodesk.com/support/autocad/learn-explore/caas/CloudHelp/cloudhelp/2016/ENU/AutoCAD-Core/files/GUID-8F597E48-3B88-43A9-A38A-F8BD6BBB2635-htm.html): a new drawing takes the settings of the template you select |
| Measure the living room between wall faces, for each plan | [MEASUREGEOM](https://help.autodesk.com/cloudhelp/2019/ENU/AutoCAD-LT/files/GUID-5D5B0EE1-DD90-47AE-8A55-642FBFF5E4E4.htm): the distance between specified points |
| Compare the new drawing with the chosen one | [Updated commands](https://help.autodesk.com/cloudhelp/2025/ENU/AutoCAD-Core/files/GUID-4FEBA606-95E0-4DC4-A116-257ED86DCD58.htm): COMPARE highlights the differences between a specified drawing and the current one |
| Check the drawing against the office's standards | [About CAD Standards](https://help.autodesk.com/cloudhelp/2025/ENU/AutoCAD-Core/files/GUID-D64F8076-4978-44B7-B056-D921C77FEA88.htm): standards cover named objects such as layers, dimension styles, linetypes and text styles. A room's minimum width is not in that list |
| Package the drawing with the files it depends on | [ETRANSMIT](https://help.autodesk.com/view/ACD/2025/ENU/?guid=GUID-413A58AD-C86F-432F-A4AC-A2737237001A): includes related files such as xrefs and fonts |

Whether a CAD drawing can hold the minimum itself, as a rule that complains, was not established.

## What the result decides

If the picture and source with a note is as reliable as the others and less work, keep the examples and add
no more packages. Decide it from observed rows only. An empty row decides nothing.
