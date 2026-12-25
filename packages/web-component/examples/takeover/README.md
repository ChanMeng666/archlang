# What it costs to take over a plan

Somebody chose a plan and agreed something about it. Now somebody else goes on with it and has not seen the
conversation. This folder compares four ways to hand it over: a picture with its source, the
`<arch-plan>` web component, the [streamed-reply example](../streamdown/README.md), and the receiver's
usual CAD template.

- [`tasks.md`](tasks.md): the tasks, the same acceptance conditions for every way, and what to count.
- [`record-sheet.md`](record-sheet.md): the blank sheet. **Nobody has filled one in.** No person has done
  these tasks, so nothing here says that any way saves time.
- [`walk.ts`](walk.ts) and [`receive.mjs`](receive.mjs): the takeover walk below.

It is an example, not a package: nothing here is published.

## The takeover walk

From the repository's root:

```sh
npm ci
npm run build
npx tsx packages/web-component/examples/takeover/walk.ts "$(command -v node)" "$PWD/dist/cli.js"
```

What follows `walk.ts` is the command that runs the CLI. Give absolute paths: the receiver runs in its own
folder and has no `PATH`.

For each handover the walk writes a folder and starts a separate Node process with that folder's path, none
of our environment variables and the ArchLang CLI. The process gets no conversation and is not told which trial it is
in. It reports what it found, what it has to ask, its verdict on six plans, and the next edit.

**It is a mechanical replay.** The receiver is a script. It knows the file formats, and the edit is
spelled out for it. No person or model took part, and nothing was uploaded or timed. So it shows whether a
fact is in the files in a form that needs no judgement, and what the CLI answers. It does not show that
a person, or an agent, would find or understand it. The process is given only the folder, but it is not
sandboxed. The CAD template was not walked.

It also writes a fresh folder for each way under `handouts`, for people to use with [the tasks](tasks.md).

**One rule decides the first rows below: the receiver does not take a plan's own `keep` for the agreement.**
Every handover holds a plan that writes `keep min clear lounge 3600`, so the figure is there to read. But one plan of the
same conversation has lost that line, a plan can lower it, and nothing in it says who agreed. So a receiver that
keeps this rule has to ask. A person might read the line and be right.

What it found, with this repository's compiler:

| Handover | Finds the chosen plan | Finds the agreement | Has to ask again | Wrong verdicts |
|---|---|---|---|---|
| Picture and source, nothing added | no: three plans, nothing says which | no; two of the plans write a `keep` | which plan, who chose it, what was agreed, what is open | none given |
| Picture and source, a note and an intent file | yes | yes | nothing | 0 of 6 |
| Web component page, a note and an intent file | yes | yes | nothing | 0 of 6 |
| Streamed reply, its request and receipt | yes | yes | nothing | 0 of 6 |
| Streamed reply, the copied request alone | yes | the words; the measure only as the plan's `keep` | how it is measured | none given |
| Streamed reply, after the person lowered the minimum to 3,400 mm | yes | yes, with the person's new words | nothing | 0 of 6 |
| Streamed reply, a receiver without a comparison tool | yes | yes | nothing | 0 of 6; the two valid plans are left undecided |

- **Three kinds of question are kept apart.** The person's change of mind is followed. The window question
  is open because nobody ever answered it, and it is still open afterwards. "Has to ask again" is what the sender knew
  and the files left out.
- **The six plans**: 3,600 mm exactly and a quarter turn are valid. 3,450 mm is broken, whether the plan still writes
  3,600, lowers it to 3,400 or drops it. One keeps the agreement but its desks overlap, which is a question. Once the
  person has said 3,400 mm, the lowered one is valid and the one that still writes 3,600 is a question.
- **What it cannot measure, it says.** The receiver holds a plan only against a minimum clear span. Any other
  thing the files say was agreed (another band of an intent file, a receipt's condition with no figure, a
  request's words that nothing measures) is listed under `unmeasured`, asked about, and makes a question of
  every plan that would be accepted. So does any `keep` a plan breaks, also one the chosen plan broke already.
- **No file outranks another.** Every intent file and receipt is read. Where two give a room different minimums, or
  one asks for what another says was withdrawn, the receiver asks. A plan is refused only when it is short of
  what every one that names the room asks for. Two receipts in one note are two, and an intent file, which names
  no storey, speaks for the room on whatever storey it is.
- **The next edit** starts from the chosen plan each time the agreement is found. The later plan does not
  replace it.
- **A failed export** (`archlang compile` on a broken plan, onto the good picture) exits with 2 and leaves
  the good file as it was.

On this replay a picture and its source carry as much as the streamed reply, once somebody writes a note
with the source's hash and an intent file. The streamed reply writes both itself. Whether that is worth a host's upkeep is what the sheet is
for. Until rows are observed there is no reason here to add another package.

[`takeover.test.ts`](../../test/takeover.test.ts) runs the walk and checks these results.
