<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
import AgentPlan from "./.vitepress/theme/components/AgentPlan.vue";
</script>

# Floor plans written by an AI agent

Eleven floor plans, each written by one AI agent from the one-paragraph brief shown above it,
then completed with `archlang finish`, which furnished the rooms the agent left empty and added
the sheet (paper, scale, dimensions, title block, room schedule, legend).

<PagePictures id="gallery/three" />

Read this before you judge the drawings:

- **These are examples, not a benchmark.** All eleven plans were written by one model,
  Claude Opus 5.5, one plan per brief. Each is the one plan the agent wrote for its brief, not
  the best of several tries, and the page compares nothing.
- **How each plan was made.** The agent was asked to design each plan from its brief alone,
  without opening the earlier plans for these briefs or copying from the repository's
  `examples/` folder. Before it started, the same session copied the earlier plans and rendered
  them for a before-and-after comparison (and rendered the two-storey plan's upper floor
  mid-session); the instruction was not to open them while writing, and
  the line check below is what can be verified. One agent session wrote all eleven, one after
  another. It was told to
  follow the repository's authoring guide (`skills/archlang/SKILL.md` and `spec.llm.md`), to
  repeat compile, `archlang describe`, `archlang validate --strict` and `archlang lint` until the
  plan was clean, and then to run `archlang finish` once. No room, door, window, opening or furniture
  line of these plans appears in the plans this page showed before for the same briefs. Two such
  lines happen to match a line in `examples/` (`window on living.top width 1800` and
  `furniture basin against bath.top offset 2600`); no other one appears in an example.
- **The flat with a change request.** For that brief the agent first wrote the two-bedroom flat
  and checked it clean (the first plan is not published). It then applied the change request to
  its own file, editing in place, and checked the edit with `archlang impact` against the first
  plan, locking every room, door, window and fixture the request does not name: none of them
  moved. As the brief asks, only the revised plan is shown.
- **What happened after that.** Each delivered file was run once through
  [`archlang finish`](/cli), which furnishes rooms the author left empty and adds the sheet
  statements a plan lacks (paper size, scale, dimensions, title block, room schedule, legend).
  So some of the furniture and most of the sheet statements you see come from `finish`, not
  from the agent. `finish` deletes nothing and fills only rooms that hold no furniture, so every
  piece an author placed is where the author put it. One plan (the family of four) was changed
  once more after the repository's own tests turned down a fixture name: the agent replaced a
  `pantry` with a `counter` and ran `finish` again.
- **Nothing was edited by hand.** No room, wall, door, window or piece of furniture was moved,
  added or removed by a person. The source under each drawing is the file that produced it.
- **The briefs are older than these plans.** They were written for an earlier run of this page,
  and they are byte for byte the same. They are not an evaluation set. One brief from that run is
  not shown: it asks for more floor area than its own limit allows.
- **A drawing here is not a checked design.** On the day it was written, every plan on this page
  compiled without errors and passed `archlang validate --strict` with no warnings. That says the
  source is valid ArchLang and that the compiler's own checks found nothing. The checks have
  grown since: `archlang lint` now finds a WC with no usable space in front of it in the
  three-bedroom bungalow and in the flat with a change request. It does not prove
  the plan meets every line of its brief, and it says nothing about building regulations.
  Compare each brief with its drawing and judge for yourself.

To try this with your own agent, see [Use ArchLang from an AI agent](/agents).

## Studio flat

<AgentPlan id="studio" />

## One-bedroom flat

<AgentPlan id="one-bed" />

## Two-bedroom flat

<AgentPlan id="two-bed" />

## Three-bedroom bungalow

<AgentPlan id="bungalow" />

## L-shaped house

<AgentPlan id="l-shape" />

## House on a narrow plot

<AgentPlan id="narrow-plot" />

## Two-storey house

<AgentPlan id="two-storey" />

## Four-bedroom family house

<AgentPlan id="family-house" />

## A home for a family of four

<AgentPlan id="family-of-four" />

## U-shaped courtyard house

<AgentPlan id="courtyard" />

## A flat, then a change request

<AgentPlan id="revision" />
