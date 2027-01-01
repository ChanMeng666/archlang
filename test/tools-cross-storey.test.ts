/** The cross-storey example keeps a chosen draft, its check and the file read back independent. */
import { spawnSync } from "node:child_process";
import { readFileSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { describe, impact, lintReport } from "../src/index.js";
import { coverageOf } from "../src/impact-coverage.js";
import { judge } from "./check-set/run.mjs";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error A repository example written in plain JavaScript.
import { choose, parent as original } from "../tools/cross-storey/review.mjs";

const parent: string = original;
const moved = parent.replace("4500", "5000");
const draft = (source: string, revision = 2, imports = {}) => ({ source, revision, imports });
const originalFile = () => draft(readFileSync("tools/cross-storey/parent.arch", "utf8"), 1);
const review = async (source: string, options = {}) => {
  const inspect = await choose(draft(source), "test");
  return inspect({ canSave: true, read: () => draft(source), ...options });
};
type Row = { clause: string; status: string; reason?: string; next?: string };
type Result = { rows: Row[]; parsed: boolean; diagnostics: { state: string } };
const row = (result: Result, clause: string) => {
  const found = result.rows.find((item) => item.clause === clause);
  if (!found) throw new Error(`No result for ${clause}`);
  return found;
};
function only(result: Result, clauses: string[]) {
  expect(result.parsed).toBe(true);
  expect(result.diagnostics.state).toBe("clean");
  expect(result.rows.filter((r) => r.status !== "satisfied").map((r) => r.clause)).toEqual(clauses);
}

// Exercise the documented command itself. For the failure cases give the same command
// a different store in the child without touching parent.arch on disk.
const demo = "tools/cross-storey/review.mjs";
const loader = new URL("./helpers/editor-host-source.mjs", import.meta.url).href;
async function runCommand(entry = demo, input?: string) {
  await yieldToEventLoop();
  const run = spawnSync(process.execPath, ["--import", "tsx", "--import", loader, entry], {
    input,
    encoding: "utf8",
    timeout: 50_000,
  });
  expect(run.error, run.stderr).toBeUndefined();
  return { code: run.status, report: JSON.parse(run.stdout) };
}

it("runs the documented no-change command and exits successfully without adopting", async () => {
  const { code, report } = await runCommand();
  expect(code).toBe(0);
  expect(report).toMatchObject({
    ready: true,
    adopt: false,
    read: true,
    checked: { original: "intact", qualified: true },
    readback: { original: "intact", qualified: true, preview: { ground: 0, upper: 0, newFindings: 0 } },
  });
}, 120_000);

it("prints the review when started through a directory symlink or Windows junction", async () => {
  await withTmpDir(async (dir) => {
    const link = join(dir, "linked example");
    symlinkSync(resolve("tools/cross-storey"), link, "junction");
    const { code, report } = await runCommand(join(link, "review.mjs"));
    expect(code).toBe(0);
    expect(report).toMatchObject({ ready: true, adopt: false, read: true, readback: { qualified: true } });
  });
}, 120_000);

it.each([
  { state: "changed", read: 'return parent.replace("4500", "5000")', readback: { selection: { differs: ["source"] } } },
  { state: "unreadable", read: 'throw new Error("missing file")', readback: { reason: "delivery not read" } },
])(
  "the command prints a report and exits 1 for a $state delivery",
  async ({ read, readback }) => {
    const { code, report } = await runCommand(
      "--input-type=module",
      `
    import { runDemo, parent } from "./${demo}";
    await runDemo({ read() { ${read} } });
  `,
    );
    expect(code).toBe(1);
    expect(report).toMatchObject({ ready: false, adopt: false, checked: { qualified: true }, readback });
  },
  120_000,
);

it("accepts the unchanged original as a no-op, including its explicit lock and both placements", async () => {
  const inspect = await choose(draft(parent, 1), "test");
  const { report, draft: kept } = await inspect({ canSave: true, read: originalFile });
  expect(report).toMatchObject({ ready: true, adopt: false, read: true, readback: { qualified: true } });
  expect(kept).toEqual({ source: parent, revision: 1 });
  only(report.checked, []);
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: 0, newFindings: 0 });
  expect(row(report.checked, "west-clear")).toMatchObject({ measured: 4320, basis: "shorter-clear-span" });
  expect(row(report.checked, "shell-lock")).toMatchObject({ status: "satisfied", level: 1, measured: "poche" });
  for (const instance of ["first", "second"]) {
    expect(row(report.checked, `${instance}.desk`)).toMatchObject({
      status: "satisfied",
      level: 2,
      instance,
      measured: { component: "station", category: "desk", file: "entry" },
      notComparedWithParent: ["component definition", "source file"],
    });
  }
});

it("checks the lock even if the ordinary preview has no change to report", async () => {
  const { report, draft: kept } = await review(parent.replace("240 {", "240 material brick {"));
  only(report.checked, ["shell-lock"]);
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: 0 });
  expect(row(report.checked, "shell-lock")).toMatchObject({
    status: "violated",
    measured: "brick",
    reason: "E_LOCKED_ELEMENT_CHANGED",
  });
  expect(report.ready).toBe(false);
  expect(kept.source).toBe(parent);
});

it("spots a replacement with the same label, id, instance, category and geometry", async () => {
  const block = parent.slice(parent.indexOf("  component"), parent.indexOf("  level"));
  const other = parent
    .replace(block, block + block.replace("station", "spare"))
    .replace("place station() as second", "place spare() as second");
  expect(describe(other).levels?.[1]?.furniture).toMatchObject([
    { id: "first.desk", label: "书桌" },
    { id: "second.desk", label: "书桌" },
  ]);
  const { report } = await review(other);
  only(report.checked, ["second.desk"]);
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: 0 });
  expect(row(report.checked, "second.desk")).toMatchObject({
    level: 2,
    status: "violated",
    reason: "replacement",
    measured: { component: "spare" },
  });
  expect(report.adopt).toBe(false);
});

const lost = parent.replace("    place station() as second at (6000,1000)\n", "");
const ground = (source: string) => `${source.slice(0, source.indexOf("  level 2"))}}\n`;
const firstOnly: typeof impact = (a, b, opts) => impact(ground(a), ground(b), opts);
it("does not certify a missing upstairs desk from two identical ground floors", async () => {
  expect(ground(lost)).toBe(ground(parent));
  const { report, draft: kept } = await review(lost, { compare: firstOnly });
  only(report.checked, ["first.desk", "second.desk"]);
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: null, newFindings: null });
  for (const r of [report.checked, report.readback]) {
    expect(row(r, "second.desk")).toMatchObject({
      level: 2,
      status: "unverified",
      reason: "upper furniture not read",
      next: expect.stringContaining("both storeys"),
    });
    expect(r.qualified).toBe(false);
  }
  expect(kept.source).toBe(parent);
  const full = (await review(lost)).report;
  only(full.checked, ["second.desk"]);
  expect(full.checked.preview).toMatchObject({ ground: 0, upper: 1 });
  expect(row(full.checked, "second.desk")).toMatchObject({ reason: "missing original", status: "violated" });
  expect(full.adopt).toBe(false);
});

function exhausted(part: "elements" | "others" | "keeps"): typeof impact {
  const side = { storeys: [1, 2], lowest: 1 };
  return (a, b, opts) => ({
    ...impact(a, b, opts),
    ...(part === "elements" ? { changed: [] } : {}),
    coverage: coverageOf(side, side, { roofs: false, ids: false, [part]: true }),
  });
}

it("leaves the ground count unknown when elements ran out of budget, even with a complete upper count", async () => {
  const { report } = await review(lost, { compare: exhausted("elements") });
  for (const r of [report.checked, report.readback]) {
    only(r, ["shell-lock", "door-opening", "second.desk"]);
    expect(r.preview).toMatchObject({ ground: null, upper: 1, newFindings: 0 });
    expect(row(r, "shell-lock")).toMatchObject({ status: "unverified", reason: "budget" });
    expect(row(r, "door-opening")).toMatchObject({ status: "unverified", reason: "budget" });
    expect(row(r, "second.desk")).toMatchObject({ status: "violated", reason: "missing original" });
  }
  expect(report.ready).toBe(false);
});

it("requires level 1 on both sides even if the two lowest levels were compared", async () => {
  const { report } = await review(parent.replace("level 1", "level 0"));
  expect(report.checked.preview).toMatchObject({ ground: null, upper: 0, newFindings: null });
  expect(row(report.checked, "shell-lock")).toMatchObject({
    status: "unverified",
    reason: "ground floor not compared",
  });
  expect(report.ready).toBe(false);
});

it("cannot count new findings without comparing keeps", async () => {
  const { report } = await review(parent, { compare: exhausted("keeps") });
  only(report.checked, ["written-minimum"]);
  expect(row(report.checked, "written-minimum")).toMatchObject({ status: "unverified", reason: "budget" });
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: 0, newFindings: null });
  expect(report.ready).toBe(false);
});

it("requires diagnostic coverage upstairs even when every brief item passes", async () => {
  const compare: typeof impact = (a, b, opts) => {
    const change = impact(a, b, opts);
    change.coverage.diagnostics = { status: "compared", before: [1], after: [1] };
    return change;
  };
  const { report } = await review(parent, { compare });
  only(report.checked, []);
  expect(report.checked.preview).toMatchObject({ ground: 0, upper: 0, newFindings: null });
  expect(report.ready).toBe(false);
});

it("reads the comparison's budget refusal even when all the objects are still there", async () => {
  const { report } = await review(moved, { compare: exhausted("others") });
  expect(report.checked.preview).toMatchObject({ ground: 4, upper: null, newFindings: 0 });
  only(report.checked, ["first.desk", "second.desk"]);
  expect(row(report.checked, "second.desk")).toMatchObject({ status: "unverified", reason: "budget" });
  expect(report.ready).toBe(false);
});

it("one millimetre short violates the measurement while the written minimum still stands", async () => {
  const { report } = await review(parent.replace("4500", "4499"));
  expect(report.checked.preview.newFindings).toBe(1);
  expect(row(report.checked, "west-clear")).toMatchObject({ status: "violated", measured: 4319 });
  expect(row(report.checked, "written-minimum")).toMatchObject({ status: "satisfied", measured: "held" });
  expect(report.checked.diagnostics.findings).toContainEqual({
    code: "W_KEEP_VIOLATED",
    stage: "compile",
    severity: "warning",
    level: 1,
  });
  expect(report.ready).toBe(false);
});

it("refuses the weaker written condition even though the real clear span still meets the original", async () => {
  const { report } = await review(parent.replace("4320", "4000"));
  only(report.checked, ["written-minimum"]);
  expect(row(report.checked, "west-clear")).toMatchObject({ minimumMm: 4320, measured: 4320 });
  expect(row(report.checked, "written-minimum")).toMatchObject({ status: "violated", reason: "weaker" });
  expect(report.ready).toBe(false);
});

it.each([59, 60])("reserves the whole upstairs inventory before looking up the two desks plus %i pieces", async (n) => {
  const extras = `    for i in 0..${n} { furniture crate at ((i % 10) * 1000 + 500, 2000 + floor(i / 10) * 750) size 300x300 }`;
  const source = parent.replace("as second at (6000,1000)", `as second at (6000,1000)\n${extras}`);
  expect(describe(source).levels?.[1]?.furniture).toHaveLength(n + 2);
  const { report } = await review(source);
  only(report.checked, n === 59 ? [] : ["first.desk", "second.desk"]);
  if (n === 60)
    expect(row(report.checked, "second.desk")).toMatchObject({
      status: "unverified",
      reason: "inventory budget",
      next: expect.stringContaining("complete inventory"),
    });
  expect(report.adopt).toBe(n === 59);
});

it("pins a choice before the caller edits its copy and measures the opening at the moved partition", async () => {
  const selected = draft(moved);
  const inspect = await choose(selected, "test");
  selected.source = lost;
  const { report, draft: kept, receipt } = await inspect({ canSave: true, read: () => draft(moved) });
  expect(kept.source).toBe(moved);
  expect(report.adopt).toBe(true);
  expect(row(report.checked, "west-clear")).toMatchObject({ measured: 5000 - 120 - 60 });
  expect(row(report.readback, "door-opening")).toMatchObject({
    measured: { x: 5000, y: 4000, width: 900, jambs: [3550, 4450], host: "mid" },
  });
  const verified = await inspect({ canSave: true, read: () => draft(moved), receipt });
  expect(verified.report).toMatchObject({ previous: "confirmed", ready: true });
});

it.each([undefined, null, {}])(
  "refuses an explicitly unavailable original (%j) even with a valid receipt",
  async (original) => {
    const inspect = await choose(draft(moved), "test");
    const options = { canSave: true, read: () => draft(moved) };
    const prior = await inspect(options);
    expect(prior.report).toMatchObject({ checked: { original: "intact" }, ready: true, adopt: true });
    const { report, receipt, draft: kept } = await inspect({ ...options, original, receipt: prior.receipt });
    for (const r of [report.checked, report.readback]) {
      expect(r).toMatchObject({
        original: "missing",
        version: { status: "unverified", reason: "original not read", next: expect.stringContaining("Reopen") },
        agreement: "stop",
        qualified: false,
        preview: { ground: null, upper: null, newFindings: null },
      });
      expect(row(r, "west-clear")).toMatchObject({ status: "unverified", measured: null });
    }
    expect(report).toMatchObject({ previous: { stale: ["not compared"] }, read: true, ready: false, adopt: false });
    expect(receipt).toBeUndefined();
    expect(kept).toEqual({ source: parent, revision: 1 });
  },
);

it.each([
  { original: { source: moved }, field: "parent" },
  { original: { source: parent, imports: { "extra.arch": parent } }, field: "parent import extra.arch" },
])("rejects a rewritten $field even with the correct choice and delivery", async ({ original, field }) => {
  const inspect = await choose(draft(moved), "test");
  const options = { canSave: true, read: () => draft(moved) };
  const { report, receipt, draft: kept } = await inspect({ ...options, original });
  for (const r of [report.checked, report.readback]) {
    expect(r).toMatchObject({
      original: { rewritten: [field] },
      selection: "matches",
      agreement: "stop",
      qualified: false,
      preview: { ground: null, upper: null, newFindings: null },
    });
    expect(row(r, "west-clear")).toMatchObject({ status: "unverified", measured: null });
  }
  expect(report).toMatchObject({ ready: false, adopt: false });
  expect(receipt).toBeUndefined();
  expect(kept).toEqual({ source: parent, revision: 1 });
  const restored = await inspect({ ...options, original: originalFile() });
  expect(restored.report).toMatchObject({ checked: { original: "intact" }, ready: true, adopt: true });
});

it("rejects an old green panel with the new file and a current check with the old file independently", async () => {
  const old = await review(parent);
  const current = await review(moved, { receipt: old.receipt });
  expect(old.report.ready).toBe(true);
  expect(current.report.previous.stale).toContain("candidate");
  expect(current.report).toMatchObject({ checked: { qualified: true }, readback: { qualified: true }, ready: false });
  expect(current.draft.source).toBe(parent);
  const wrong = await review(moved, { receipt: current.receipt, read: originalFile });
  expect(wrong.report).toMatchObject({
    previous: "confirmed",
    checked: { qualified: true },
    readback: { selection: { differs: ["source"] } },
    ready: false,
  });
  expect(row(wrong.report.readback, "west-clear")).toMatchObject({ measured: 4320 });
  expect(wrong.draft.source).toBe(parent);
});

it("tells revisions of identical text apart and names the rules and compiler pins", async () => {
  const sameText = await review(moved, { read: () => draft(moved, 3) });
  expect(sameText.report.readback.version).toMatchObject({ status: "violated", reason: "revision" });
  expect(sameText.report.ready).toBe(false);
  const stale = await review(moved, { receipt: sameText.receipt, installed: "other", rules: "older" });
  expect(stale.report.checked.pins).toEqual(["tool", "rules"]);
  expect(stale.report.previous.stale).toEqual(expect.arrayContaining(["tool", "rules"]));
  expect(stale.report.ready).toBe(false);
});

it("shows the limit of a desk identity check when its definition changes under the same name", async () => {
  const { report } = await review(parent.replace("1200x600", "1201x600"));
  expect(report.checked.preview.upper).toBe(2);
  expect(report.ready).toBe(true);
  expect(row(report.checked, "first.desk")).toMatchObject({
    status: "satisfied",
    measured: { component: "station", file: "entry" },
    notComparedWithParent: ["component definition", "source file"],
  });
});

it("checks the dependency actually delivered even when the entry file still matches", async () => {
  const block = parent.slice(parent.indexOf("  component"), parent.indexOf("  level"));
  const entry = parent.replace(block, '  import "stations.arch": station\n');
  const kit = `plan "Kit" {\n  units mm\n${block}}\n`;
  const chosen = draft(entry, 2, { "stations.arch": kit });
  const inspect = await choose(chosen, "test");
  const good = await inspect({ canSave: true, read: () => chosen });
  expect(good.report.adopt).toBe(true);
  expect(row(good.report.readback, "second.desk")).toMatchObject({
    status: "satisfied",
    measured: { file: "stations.arch" },
    notComparedWithParent: ["component definition", "source file"],
  });
  const { report } = await inspect({
    canSave: true,
    receipt: good.receipt,
    read: () => draft(entry, 2, { "stations.arch": kit.replace("1200x600", "1201x600") }),
  });
  expect(report.previous.stale).toContain("imports");
  expect(report.readback.selection).toEqual({ differs: ["import stations.arch"] });
  expect(report.readback.qualified).toBe(false);
  expect(report.ready).toBe(false);
});

it("keeps parse, drawing, checks, save capability and readback separate", async () => {
  const unchecked = await review(moved, { check: false, read: () => ({ source: moved }) });
  expect(unchecked.report.readback.version).toMatchObject({ status: "unverified", reason: "no delivery revision" });
  expect(unchecked.report).toMatchObject({
    checked: {
      parsed: true,
      diagnostics: { state: "unchecked", complete: false },
      agreement: "ask",
      preview: { ground: null, upper: null, newFindings: null },
    },
    canSave: true,
    read: true,
    ready: false,
  });
  const unread = await review(moved, {
    read: () => {
      throw new Error("file missing");
    },
  });
  expect(unread.report).toMatchObject({
    checked: { qualified: true },
    canSave: true,
    read: false,
    readback: { status: "unverified", reason: "delivery not read", next: expect.stringContaining("Reopen") },
    ready: false,
  });
  const readonly = await review(moved, { canSave: false });
  expect(readonly.report).toMatchObject({ checked: { qualified: true }, readback: { qualified: true }, ready: false });
});

it.each([
  ["4000 width 20000", "W_OPENING_LONGER_THAN_WALL", [-6000, 14000]],
  ["7900 width 900", "W_OPENING_AT_JUNCTION", [7450, 8350]],
] as const)("a drawable opening at %s retains %s at its default severity", async (edit, code, jambs) => {
  const source = moved.replace("4000 width 900", edit);
  expect(judge({ expect: code, profile: null, rule: null }, lintReport(source), lintReport(moved))).toEqual([]);
  const { report } = await review(source);
  for (const item of [report.checked, report.readback]) {
    expect(item.diagnostics).toMatchObject({ complete: true, state: "needs-attention" });
    expect(item.diagnostics.findings).toContainEqual({ stage: "lint", code, severity: "warning", level: 1 });
    expect(row(item, "door-opening")).toMatchObject({ status: "violated", measured: { jambs } });
  }
  expect(report).toMatchObject({ canSave: true, read: true, ready: false });
});

it("negative width parses but fails to draw for the specific door error", async () => {
  const { report } = await review(moved.replace("4000 width 900", "4000 width -900"));
  expect(report.checked).toMatchObject({
    parsed: true,
    preview: { ground: null, upper: null, newFindings: null },
    diagnostics: {
      state: "cannot-draw",
      findings: [{ stage: "compile", code: "E_DOOR_WIDTH", severity: "error", level: 1 }],
    },
    agreement: "stop",
  });
  expect(report).toMatchObject({ canSave: true, read: true, ready: false });
});

it.each(["rotate 90", "mirror x"])(
  "the placement still identifies the desk after %s and an empty label",
  async (frame) => {
    const source = moved
      .replace("as second at (6000,1000)", `as second at (6000,1000) ${frame}`)
      .replace('label "书桌"', 'label ""');
    const { report } = await review(source);
    only(report.checked, []);
    expect(report.adopt).toBe(true);
  },
);

it("counts a room that only loses net area, on either storey", async () => {
  const wall = "wall id=shell exterior thickness 240";
  const at = { ground: parent.indexOf(wall), upper: parent.lastIndexOf(wall) };
  for (const storey of ["ground", "upper"] as const) {
    const thick = `${parent.slice(0, at[storey])}${wall.replace("240", "300")}${parent.slice(at[storey] + wall.length)}`;
    const change = impact(parent, thick);
    const part = storey === "ground" ? change : change.other_storeys!.find((s) => s.level === 2)!;
    const rooms = storey === "ground" ? ["east", "west"] : ["office"];
    expect(part.net_areas!.map((r) => r.id)).toEqual(rooms);
    const { report } = await review(thick);
    expect(report.checked.preview).toMatchObject({
      ground: 0,
      upper: 0,
      [storey]: part.changed.length + rooms.length,
    });
  }
});
