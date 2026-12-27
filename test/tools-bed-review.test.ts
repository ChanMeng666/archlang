/** The bed review separates identity, permitted operations and measured dimensions (AF98). */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { compile, describe, impact, resolvePlan } from "../src/index.js";
// @ts-expect-error Repository example written in JavaScript.
import { main, openGrant } from "../tools/bed-review/review.mjs";

const parent = readFileSync("tools/bed-review/parent.arch", "utf8");
const original = { source: parent, revision: 1 };
const draft = (source: string, revision = 2) => ({ source, revision });
const renamed = parent.replace("id=guest", "id=spare");
const twin = parent.replaceAll("suite", "twin");
const resize = (source: string, size: string) => source.replace("1500x2000", size);
const chosen = { choose: true, expires: 10 };

type Row = { clause: string; status: string; measured: unknown; reason?: string; next?: string };
type Check = { rows: Row[]; retained: boolean | null; qualified: boolean };
function row(check: Check, clause: string) {
  const found = check.rows.find((r) => r.clause === clause);
  if (!found) throw new Error(`Missing ${clause}`);
  return found;
}
function inspect(source: string, agreement: string, pass: boolean) {
  const drawing = compile(source);
  expect(drawing.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(drawing.svg).toBeTruthy();
  const review = openGrant(draft(source), { ...chosen, agreement });
  const { report, draft: next } = review(original, draft(source), 9);
  expect(report.checked.qualified).toBe(pass);
  expect(report.ready).toBe(pass);
  expect(report.adopt).toBe(pass && source !== parent);
  expect(next).toEqual(pass && source !== parent ? draft(source) : original);
  expect(row(report.checked, "version").status).toBe("satisfied");
  return report.checked as Check;
}

it("keeps the original under its explicit lock and reports each original dimension", () => {
  const checked = inspect(parent, "keep", true);
  expect(checked.retained).toBe(true);
  expect(checked.rows.some((r) => r.clause === "label")).toBe(false);
  expect(row(checked, "identity")).toMatchObject({
    level: 1,
    measured: { id: "west.guest", instance: "west", component: "suite", category: "bed", file: "entry" },
  });
  expect(row(checked, "lock")).toMatchObject({ status: "satisfied", measured: { ok: true } });
  expect(row(checked, "width")).toMatchObject({ measured: 1500, expected: 1500, unit: "mm" });
  expect(row(checked, "depth")).toMatchObject({ measured: 2000, expected: 2000, unit: "mm" });
  expect(row(checked, "operation")).toMatchObject({ measured: "keep", status: "satisfied" });
});

it.each([
  ["1000x2000", 1000, false],
  ["139.99cm x 2m", 1399.9, false],
  ["1.4m x 200cm", 1400, true],
  ["1500x2000", 1500, true],
])("checks a same-category replacement at %s against the host's inclusive minimum", (size, mm, pass) => {
  const checked = inspect(resize(renamed, size), "replace", pass);
  expect(checked.retained).toBe(false);
  expect(row(checked, "count")).toMatchObject({ status: "satisfied", measured: 1 });
  expect(row(checked, "operation")).toMatchObject({ status: "satisfied", measured: "replace" });
  expect(row(checked, "width")).toMatchObject({
    status: pass ? "satisfied" : "violated",
    measured: mm,
    minimum: 1400,
    unit: "mm",
    ...(!pass && { reason: "below minimum" }),
  });
  expect(checked.rows.filter((r) => r.status !== "satisfied").map((r) => r.clause)).toEqual(pass ? [] : ["width"]);
});

it("cannot infer retention from a new id, the same label or even a passing lock", () => {
  const delta = impact(parent, twin, { lock: ["west.guest"] });
  expect(delta.changed).toEqual([]);
  expect(delta.lock?.ok).toBe(true);
  for (const source of [renamed, twin, parent.replace("as west", "as east")]) {
    const check = inspect(source, "keep", false);
    expect(check.retained).toBe(false);
    expect(row(check, "identity")).toMatchObject({ status: "violated", reason: "replacement" });
    expect(row(check, "operation")).toMatchObject({ measured: "replace", status: "violated", reason: "not granted" });
    expect(row(check, "width").status).toBe("satisfied");
  }
  expect(inspect(twin, "replace", true).retained).toBe(false);
  expect(inspect(renamed, "width", false).retained).toBe(false);
});

it("authorizes only the named property of the original, independently of replacement", () => {
  const smaller = resize(parent, "1m x 2m");
  for (const agreement of ["keep", "replace", "width"]) {
    const check = inspect(smaller, agreement, agreement === "width");
    expect(check.retained).toBe(true);
    expect(row(check, "operation")).toMatchObject({
      measured: "resize-width",
      status: agreement === "width" ? "satisfied" : "violated",
    });
    expect(row(check, "identity").status).toBe("satisfied");
    expect(row(check, "width").measured).toBe(1000);
    if (agreement === "keep") {
      expect(row(check, "width")).toMatchObject({ status: "violated", reason: "width changed", expected: 1500 });
    }
  }
  expect(row(inspect(resize(parent, "1800x1999"), "width", false), "depth")).toMatchObject({
    status: "violated",
    measured: 1999,
  });
  expect(row(inspect(resize(parent, "1.5m x 200cm"), "keep", true), "operation").measured).toBe("keep");
});

it("does not treat a catalogue size as evidence of either dimension", () => {
  for (const [source, agreement] of [
    [parent, "keep"],
    [renamed, "replace"],
    [parent, "width"],
  ] as const) {
    const implicit = source.replace(" size 1500x2000", "");
    expect(describe(implicit).furniture).toHaveLength(1);
    const check = inspect(implicit, agreement, false);
    for (const clause of ["width", "depth"]) {
      expect(row(check, clause)).toMatchObject({
        status: "unverified",
        measured: null,
        reason: "size not written",
        next: expect.stringContaining("size"),
      });
    }
  }
});

it("requires one identifiable bed even when both placements have the same label and size", () => {
  const two = parent.replace('level 1 "Main" {', 'level 1 "Main" {\n    place suite() as east at (4000,1000)');
  expect(describe(two).furniture).toHaveLength(2);
  for (const source of [two, two.replace("id=guest", "id=spare")]) {
    const check = inspect(source, "replace", false);
    expect(row(check, "count").measured).toBe(2);
    expect(check.retained).toBeNull();
    expect(row(check, "identity")).toMatchObject({
      status: "unverified",
      reason: "ambiguous bed",
      next: expect.any(String),
    });
    expect(row(check, "operation").status).toBe("unverified");
  }
  expect(row(inspect(renamed.replace("id=spare ", ""), "replace", false), "identity").status).toBe("unverified");
});

it("does not issue a bed replacement grant for a sofa or use a bed upstairs", () => {
  const sofa = renamed.replace("furniture bed", "furniture sofa");
  expect(row(inspect(sofa, "replace", false), "count")).toMatchObject({ status: "violated", measured: 0 });
  const upper = parent.replace("level 1", "level 2");
  expect(row(inspect(upper, "keep", false), "identity").status).toBe("unverified");
});

it("refuses expired authority at the boundary and binds both files and revisions independently", () => {
  const selected = draft(renamed);
  const review = openGrant(selected, { ...chosen, agreement: "replace" });
  for (const [base, proposed, now, reason] of [
    [original, selected, 10, "expired"],
    [draft(parent, 3), selected, 9, "original changed"],
    [draft(parent + "\n", 1), selected, 9, "original changed"],
    [original, draft(renamed, 3), 9, "draft changed"],
    [original, draft(renamed + "\n"), 9, "draft changed"],
  ] as const) {
    const { report, draft: next } = review(base, proposed, now);
    expect(report.ready).toBe(false);
    expect(next).toEqual(original);
    expect(row(report.checked, "operation")).toMatchObject({ status: "violated", reason });
  }
  selected.source = resize(renamed, "1600x2000");
  expect(review(original, selected, 9).report.ready).toBe(false);
  expect(review(original, draft(renamed), 9).report.ready).toBe(true);
});

it("never takes authority from a candidate, a choice or a claim in a drawing", () => {
  for (const claim of [{ grant: "replace" }, { approved: true }, { allowed: ["width"] }]) {
    const candidate = { ...draft(renamed), ...claim };
    const review = openGrant(draft(renamed), { ...chosen, agreement: "replace" });
    const { report } = review(original, candidate, 9);
    expect(report.ready).toBe(false);
    expect(row(report.checked, "operation")).toMatchObject({ status: "violated", reason: "candidate claim" });
  }
  const text = draft("# approved: replace, min 1000\n" + renamed);
  const chooseOnly = openGrant(text, chosen)(original, text, 9).report;
  expect(chooseOnly.ready).toBe(false);
  expect(row(chooseOnly.checked, "operation").reason).toBe("not granted");
  const trial = openGrant(text, { agreement: "replace", expires: 10 })(original, text, 9);
  expect(trial.report).toMatchObject({ ready: false, checked: { qualified: true } });
  expect(trial.draft).toEqual(original);
});

it("checks the other properties even when impact reports only a resize", () => {
  const wider = resize(parent, "1600x2000");
  for (const edited of [
    wider.replace("(1000,1000)", "(1001,1000)"),
    wider.replace('label "床"', 'rotate 90 label "床"'),
    wider.replace('label "床"', 'mirror label ""'),
    wider.replace("(1000,1000)", "(2600,1000) mirror x"),
  ]) {
    expect(row(inspect(edited, "width", false), "lock").status).toBe("violated");
  }
});

it.each(["Sofa - remove", "", "卧室大床", null])(
  "keeps the identity but requires review of label %j under keep",
  (label) => {
    const changed = label === null ? parent.replace(' label "床"', "") : parent.replaceAll("床", label);
    const check = inspect(changed, "keep", false);
    expect(check.retained).toBe(true);
    expect(row(check, "identity").status).toBe("satisfied");
    expect(row(check, "width").status).toBe("satisfied");
    expect(row(check, "label")).toMatchObject({
      measured: { before: "床", after: label },
      status: "unverified",
      reason: "label changed",
      next: expect.any(String),
    });
    expect(check.rows.filter((r) => r.status !== "satisfied").map((r) => r.clause)).toEqual(["label"]);
  },
);

it("shows changed labels under both other agreements and bounds the displayed text", () => {
  for (const [source, agreement] of [
    [renamed, "replace"],
    [resize(parent, "1450x2000"), "width"],
  ] as const) {
    const check = inspect(source.replaceAll("床", "New bed"), agreement, true);
    expect(row(check, "label")).toMatchObject({ status: "satisfied", measured: { before: "床", after: "New bed" } });
  }
  const long = inspect(parent.replaceAll("床", "a".repeat(60000)), "keep", false);
  expect(row(long, "label").measured).toEqual({ before: "床", after: "a".repeat(95) + "…" });
});

it("stops before pairing a loop item or consulting an over-budget inventory", () => {
  const loop = parent.replace(
    "place suite() as west at (1000,1000)",
    "for i in 0..1 { place suite() as west at (1000,1000) }",
  );
  const repeated = parent
    .replace("furniture bed", "for i in 0..1 { furniture bed")
    .replace('label "床"', 'label "床" }');
  for (const source of [loop, repeated]) {
    expect(row(inspect(source, "replace", false), "identity").status).toBe("unverified");
  }
  const inventory = (n: number) =>
    parent.replace("  }\n}", `    for i in 0..${n} { furniture crate at (i * 200,5000) size 100x100 }\n  }\n}`);
  expect(inspect(inventory(63), "keep", true).retained).toBe(true);
  const file = draft(inventory(63));
  const { unchecked } = openGrant(file, chosen)(original, file, 9).report;
  expect(unchecked.otherElements.count).toBe(63);
  expect(unchecked.otherElements.examples).toHaveLength(4);
  expect(row(inspect(inventory(64), "keep", false), "identity")).toMatchObject({
    status: "unverified",
    reason: "inventory budget",
  });
});

it("reports a failed read and a missing revision without certifying the draft", () => {
  const review = openGrant(draft(renamed), { ...chosen, agreement: "replace" });
  for (const candidate of [
    { source: renamed },
    {
      get source() {
        throw new Error("read failed");
      },
    },
  ]) {
    const result = review(original, candidate, 9);
    expect(result.draft).toEqual(original);
    expect(row(result.report.checked, "operation").status).toBe("unverified");
  }
  let reads = 0;
  const shifting = {
    revision: 2,
    get source() {
      return ++reads === 1 ? renamed : parent;
    },
  };
  expect(review(original, shifting, 9).draft).toEqual(draft(renamed));
  expect(reads).toBe(1);
});

it("does not let the supplied choice carry a permission or reuse the original revision", () => {
  const candidate = draft(renamed);
  const options = { ...chosen, agreement: "keep" };
  const review = openGrant(candidate, options);
  options.agreement = "replace";
  expect(row(review(original, candidate, 9).report.checked, "operation").reason).toBe("not granted");
  for (const [selection, reason] of [
    [{ ...candidate, agreement: "replace" }, "candidate claim"],
    [draft(renamed, 1), "stale revision"],
  ] as const) {
    const grant = openGrant(selection, { ...chosen, agreement: "replace" });
    expect(row(grant(original, selection, 9).report.checked, "operation").reason).toBe(reason);
  }
  expect(() => openGrant(candidate, { agreement: ["replace"] })).toThrow();
  expect(() => openGrant(candidate, { minimum: 1000 })).toThrow();
  const noClock = openGrant(candidate, { ...chosen, agreement: "replace" })(original, candidate);
  expect(row(noClock.report.checked, "operation").status).toBe("unverified");
});

it("declines to pair a duplicated id, truncated source or two storeys with the same id", () => {
  const second = "place suite() as west at (4000,1000)";
  const duplicate = parent.replace("  }\n}", `    ${second}\n  }\n}`);
  const upstairs = parent.replace("  }\n}", `  }\n  level 2 "Upper" {\n    ${second}\n  }\n}`);
  expect(describe(upstairs).levels?.map((s) => s.furniture[0]?.id)).toEqual(["west.guest", "west.guest"]);
  expect(compile(duplicate).diagnostics.some((d) => d.severity === "error")).toBe(true);
  for (const source of [duplicate, upstairs, "#".repeat(65537) + "\n" + parent]) {
    const file = draft(source);
    const result = openGrant(file, chosen)(original, file, 9);
    expect(result.draft).toEqual(original);
    expect(row(result.report.checked, "identity").status).toBe("unverified");
  }
});

it("clips long names only in the report and compares the entire selected file", () => {
  const name = "b".repeat(60000);
  const source = renamed.replace("id=spare", `id=${name}`);
  const check = inspect(source, "keep", false);
  expect(check.retained).toBe(false);
  expect(row(check, "identity").measured).toMatchObject({ id: `west.${"b".repeat(90)}…` });
  expect(JSON.stringify(check).length).toBeLessThan(4096);
  const grant = openGrant(draft(source), { ...chosen, agreement: "replace" });
  const other = draft(source.replace(name, name + "a"));
  expect(row(grant(original, other, 9).report.checked, "operation").reason).toBe("draft changed");
});

it("runs the three documented agreements and the narrow counterexample and refuses flags", () => {
  const lines: string[] = [];
  const write = (s: string) => lines.push(s);
  expect(main([], write, write)).toBe(1);
  expect(lines).toHaveLength(1);
  expect(JSON.parse(lines[0]!)).toMatchObject({
    original: { agreement: "keep", ready: true, adopt: false, checked: { retained: true } },
    narrow: { agreement: "replace", ready: false, adopt: false, checked: { retained: false } },
    replacement: { agreement: "replace", ready: true, adopt: true, checked: { retained: false } },
    resized: { agreement: "width", ready: true, adopt: true, checked: { retained: true } },
  });
  expect(main(["--choose"], write, write)).toBe(2);
  expect(lines[1]).toContain("Usage");
  expect(main(["original", "narrow"], write, write)).toBe(2);
  expect(main(["constructor"], write, write)).toBe(2);
});

it("uses the explicit lock when another piece takes the original id during replacement", () => {
  const occupant = "    furniture sofa id=guest at (3000,0) size 1500x2000";
  const source = renamed.replace("  }\n  level", `${occupant}\n  }\n  level`);
  const check = inspect(source, "replace", false);
  expect(row(check, "count")).toMatchObject({ status: "satisfied", measured: 1 });
  expect(row(check, "lock")).toMatchObject({ status: "violated", reason: "other change" });
  expect(row(check, "operation").status).toBe("violated");
});

it("cannot turn permission for a substitute above the minimum into permission to resize the original", () => {
  const source = resize(parent, "1450x2000");
  expect(row(inspect(source, "replace", false), "operation").reason).toBe("not granted");
  expect(inspect(source, "width", true).retained).toBe(true);
  const fixed = resize(renamed, "(1300 + 100) x 2m");
  expect(row(inspect(fixed, "replace", true), "width").measured).toBe(1400);
});

it("rejects a non-enumerable approval on a draft without reading the approval", () => {
  const file = draft(renamed);
  const review = openGrant(file, { ...chosen, agreement: "replace" });
  Object.defineProperty(file, "approved", {
    get() {
      throw new Error("do not read");
    },
  });
  const { report, draft: next } = review(original, file, 9);
  expect(next).toEqual(original);
  expect(row(report.checked, "operation").reason).toBe("candidate claim");
});

it("requires an expiry even when the clock, choice and replacement grant are present", () => {
  const file = draft(renamed);
  const result = openGrant(file, { choose: true, agreement: "replace" })(original, file, 9);
  expect(result).toMatchObject({ draft: original, report: { ready: false, adopt: false } });
  expect(row(result.report.checked, "operation")).toMatchObject({
    status: "unverified",
    reason: "missing time",
    next: expect.stringContaining("expiry"),
  });
});

const besideBed = (other: string) => renamed.replace("    furniture bed", `    ${other}\n    furniture bed`);
it.each([
  [
    "room",
    besideBed('room id=bay at (-500,-500) size 4000x5000 label "Room"').replace('label "床"', 'label "床" in bay'),
  ],
  [
    "facing",
    besideBed("furniture desk id=target at (0,3500) size 1500x500").replace('label "床"', 'label "床" facing target'),
  ],
  ["clear", renamed.replace('label "床"', 'label "床" clear front 600')],
  [
    "absolute",
    besideBed("wall id=back partition thickness 200 { (0,-100) (4000,-100) }").replace(
      "at (0,0)",
      "against wall back offset 750 side left",
    ),
  ],
])("protects %s on an otherwise permitted replacement in exactly the same position", (_, source) => {
  const piece = resolvePlan(source).ir?.elements.find((e) => e.id === "west.spare");
  if (piece?.kind !== "furniture") throw new Error("Missing replacement");
  expect(piece.at).toEqual({ x: 1000, y: 1000 });
  expect(piece.rotate ?? 0).toBe(0);
  const check = inspect(source, "replace", false);
  expect(row(check, "identity").status).toBe("satisfied");
  expect(row(check, "lock")).toMatchObject({
    status: "violated",
    reason: "other change",
    measured: { changes: ["vanished", "appeared"] },
  });
  expect(row(check, "operation")).toMatchObject({ status: "violated", measured: "other" });
  expect(check.rows.filter((r) => r.status !== "satisfied").map((r) => r.clause)).toEqual(["lock", "operation"]);
});

it("leaves a nested placement unverified even with a single bed and a replacement grant", () => {
  const nested = parent
    .replace("  level 1", "  component group() {\n    place suite() as inside at (0,0)\n  }\n  level 1")
    .replace("place suite() as west", "place group() as west");
  expect(describe(nested).furniture.map((f) => f.id)).toEqual(["west.inside.guest"]);
  const check = inspect(nested, "replace", false);
  expect(check.retained).toBeNull();
  expect(row(check, "identity")).toMatchObject({ status: "unverified", reason: "uncertain origin" });
});

it("reports the unchecked wall and sofa even on a passing bed check", () => {
  const file = draft(
    parent.replace(
      "    place suite()",
      "    furniture sofa id=couch at (1000,1000) size 1500x1200\n    wall id=divider partition thickness 100 { (0,2000) (4000,2000) }\n    place suite()",
    ),
  );
  const { report } = openGrant(file, chosen)(original, file, 9);
  expect(report.ready).toBe(true);
  expect(report.unchecked).toMatchObject({
    topics: expect.arrayContaining([expect.stringContaining("overlap"), expect.stringContaining("access")]),
    otherElements: {
      count: 2,
      examples: [
        { kind: "furniture", id: "couch", category: "sofa" },
        { kind: "wall", id: "divider" },
      ],
    },
  });
});

it.each([
  ["original", 0, true],
  ["replacement", 0, true],
  ["resized", 0, true],
  ["narrow", 1, false],
  ["relabeled", 3, false],
])("gives the %s trial its own decision exit status", (trial, code, ready) => {
  const lines: string[] = [];
  const write = (s: string) => lines.push(s);
  expect(main([trial], write, write)).toBe(code);
  expect(lines).toHaveLength(1);
  const report = JSON.parse(lines[0]!);
  expect(report.ready).toBe(ready);
  if (trial === "relabeled") expect(row(report.checked, "label").status).toBe("unverified");
  if (trial === "narrow") expect(row(report.checked, "width").status).toBe("violated");
});
