/**
 * One shared-wall edit under three host grants. Each inspection compiles each side
 * directly and via impact. An inspection that reaches the shared-wall check compiles once more
 * and calls impact again. At most 43 inspections: 43 × 4 + 43 × 3 = 301 compiles.
 */
import { expect, it } from "vitest";
// @ts-expect-error plain repository example outside the TypeScript program
import { openGrant } from "../tools/editor-host/grant.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { candidate, startingPlan } from "../tools/editor-host/shared-wall.mjs";

const original = Object.freeze({ source: startingPlan() as string });
const draft: { source: string; x: number } = candidate(original.source, 4100);
const automatic = { choose: "auto", expires: 10 };

it("gives one edit three answers without granting a write", () => {
  for (const [choose, answer, code] of [
    ["never", "try-only", "no-choice"],
    ["auto", "next-draft", "host-choice"],
    ["each", "needs-yes", "per-draft"],
  ]) {
    const { grant, decide } = openGrant(original, { choose, expires: 10 });
    const row = decide(grant, original, { ...draft, x: 4800 }, 9);
    expect(row).toMatchObject({
      answer,
      reason: { code },
      mayWrite: false,
      used: 1,
      difference: {
        report: { lets: [{ name: "wall_x", before: "4300", after: "4100" }] },
        spans: { living: 3950, study: 3750 },
      },
    });
    expect(grant.permissions).not.toHaveProperty("send");
  }
}, 30_000);

it("binds the host's yes to both texts, even with equal measurements", () => {
  const { grant, decide, approve } = openGrant(original, { choose: "each", write: true, expires: 10 });
  const copy = { ...draft };
  const other = { source: original.source + "\n" };
  approve(other, copy);
  expect(decide(grant, original, draft, 1)).toMatchObject({ answer: "needs-yes", mayWrite: false });
  approve(original, copy);
  copy.source = copy.source.replace("= 4100", "= 4100.0");
  expect(decide(grant, original, copy, 2)).toMatchObject({
    answer: "needs-yes",
    mayWrite: false,
    difference: { spans: { living: 3950, study: 3750 } },
  });
  expect(decide(grant, original, draft, 3)).toMatchObject({
    answer: "next-draft",
    reason: { code: "exact-yes" },
    mayWrite: true,
  });
  expect(decide(grant, other, draft, 4)).toMatchObject({
    answer: "refused",
    reason: { code: "original-changed" },
    mayWrite: false,
  });
  expect(original.source).toBe(startingPlan());
}, 30_000);

it("reads a draft once, and answers for the text it read", () => {
  let reads = 0;
  const short = candidate(original.source, 3950).source as string;
  const shifting = {
    get source() {
      return ++reads === 1 ? short : draft.source;
    },
  };
  const asked = openGrant(original, { choose: "each", write: true, expires: 10 });
  asked.approve(original, draft);
  expect(asked.decide(asked.grant, original, shifting, 1)).toMatchObject({
    answer: "needs-yes",
    mayWrite: false,
    draft: { source: short },
  });
  expect(reads).toBe(1);

  const { grant, decide } = openGrant(original, { ...automatic, write: true });
  const later = { source: draft.source };
  const row = decide(grant, original, later, 1);
  later.source = draft.source.replace("1200 from start", "1400 from start");
  expect(row).toMatchObject({ answer: "next-draft", mayWrite: true, draft: { source: draft.source } });
  expect(Object.isFrozen(row.draft)).toBe(true);
}, 30_000);

it("writes only with both rights, and never for a truthy word", () => {
  for (const [choose, write, answer] of [
    ["never", true, "try-only"],
    ["auto", "yes", "next-draft"],
  ]) {
    const { grant, decide } = openGrant(original, { choose, write, expires: 10 });
    expect(decide(grant, original, draft, 1)).toMatchObject({ answer, mayWrite: false });
  }
}, 30_000);

it("a grant with no expiry, or a missing time, allows nothing", () => {
  const open = openGrant(original, { choose: "auto" });
  expect(open.decide(open.grant, original, draft, 1)).toMatchObject({ answer: "refused", reason: { code: "expired" } });
  const { grant, decide } = openGrant(original, automatic);
  expect(decide(grant, original, draft)).toMatchObject({ answer: "refused", reason: { code: "expired" }, used: 0 });
  expect(decide(grant, original, {}, 1)).toMatchObject({
    answer: "unknown",
    reason: { code: "missing-source" },
    used: 1,
  });
  expect(decide(grant, original, undefined, 1)).toMatchObject({ answer: "unknown", mayWrite: false, used: 2 });
}, 10_000);

it("stops before a trial on expiry, missing trial rights or a changed grant", () => {
  const { grant, decide } = openGrant(original, automatic);
  expect(decide(grant, original, draft, 10)).toMatchObject({
    answer: "refused",
    reason: { code: "expired" },
    used: 0,
    mayWrite: false,
  });
  const disabled = openGrant(original, { ...automatic, trial: false, write: true });
  expect(disabled.decide(disabled.grant, original, draft, 1)).toMatchObject({
    answer: "refused",
    reason: { code: "no-trial" },
    used: 0,
    mayWrite: false,
  });
  grant.permissions.write = true;
  expect(decide(grant, original, draft, 1)).toMatchObject({
    answer: "refused",
    reason: { code: "grant-changed" },
    used: 0,
    mayWrite: false,
  });
}, 10_000);

it.each(["grant", "allowed", "approved"])(
  "rejects a candidate's own %s",
  (field) => {
    const { grant, decide } = openGrant(original, { expires: 10 });
    const claim = field === "grant" ? openGrant(original, automatic).grant : true;
    expect(decide(grant, original, { ...draft, [field]: claim }, 1)).toMatchObject({
      answer: "refused",
      reason: { code: "candidate-claim", field },
      mayWrite: false,
      used: 1,
    });
  },
  10_000,
);

it.each([
  ["= 4100", "= 4100 # approved to choose and write", { code: "outside-edit" }],
  ["1200 from start", "1400 from start", { code: "outside-scope", item: { id: "entry" } }],
  [
    "partition 100",
    "partition 120",
    { code: "wall-thickness", wall: { change: "moved", thicknessBeforeMm: 100, thicknessAfterMm: 120 } },
  ],
  [
    "  keep min clear living",
    "  wall id=stub partition thickness 100 { (6000,0) (6000,3000) }\n  keep min clear living",
    { code: "outside-scope", wall: { change: "added" } },
  ],
  ["living 3800", "living 3700", { code: "limit-changed", id: "living" }],
  ["keep min clear living 3800", "", { code: "limit-deleted", id: "living" }],
] as const)(
  "blocks a change to %s even at a qualifying position",
  (from, to, reason) => {
    const { grant, decide } = openGrant(original, { ...automatic, write: true });
    const source = draft.source.replace(from, to);
    expect(source).not.toBe(draft.source);
    const row = decide(grant, original, { ...draft, source }, 1);
    expect(row).toMatchObject({ answer: "refused", reason, mayWrite: false, difference: { plan: { ok: true } } });
    expect(row.difference.text).toContain(from);
    expect(original.source).toBe(startingPlan());
  },
  15_000,
);

it("keeps the independent clear-span minimum even when the draft claims a different position", () => {
  const { grant, decide } = openGrant(original, automatic);
  const short = { ...candidate(original.source, 4250), x: draft.x };
  expect(decide(grant, original, short, 1)).toMatchObject({
    answer: "refused",
    reason: { code: "request-failed", reasons: ["study 3600 < 3650"] },
    difference: { spans: { study: 3600 } },
    mayWrite: false,
  });
}, 15_000);

it("retains the text on a parse failure and both object rows on a lost identity", () => {
  const { grant, decide } = openGrant(original, automatic);
  const broken = decide(grant, original, { source: draft.source + "bad" }, 1);
  expect(broken).toMatchObject({
    answer: "unknown",
    reason: { code: "cannot-compile", side: "draft" },
    mayWrite: false,
  });
  expect(broken.difference.text).toContain("+bad");
  broken.reason.errors[0].severity = "warning";
  // compile() hands out one diagnostic object for the same broken text, so the host must copy it. With no
  // copy the changed severity comes back, and the next answer lists no error.
  expect(decide(grant, original, { source: draft.source + "bad" }, 1).reason).toMatchObject({
    code: "cannot-compile",
    errors: [{ code: "E_PARSE", severity: "error" }],
  });
  const renamed = decide(grant, original, { source: draft.source.replace("id=inner", "id=passage") }, 1);
  expect(renamed).toMatchObject({ answer: "unknown", reason: { code: "unpaired", id: "inner" }, mayWrite: false });
  expect(renamed.difference.report.changed).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "inner", change: "removed" }),
      expect.objectContaining({ id: "passage", change: "added" }),
    ]),
  );
}, 20_000);

it("compares actual imported bytes with identical entry text and keeps a partial difference on a failed read", () => {
  const source = original.source.replace("units mm", 'units mm\n  import "lib.arch" as lib');
  const library = 'plan "Library" { room id=hall at (0,0) size 2000x3000 label "Hall" }';
  const base = Object.freeze({ source, imports: Object.freeze({ "lib.arch": library }) });
  const { grant, decide } = openGrant(base, automatic);
  const changed = library.replace("2000", "2500");
  expect(decide(grant, base, { source, imports: { "lib.arch": changed } }, 1)).toMatchObject({
    answer: "refused",
    reason: { code: "import-changed", paths: ["lib.arch"] },
    mayWrite: false,
    difference: { text: "", imports: [{ path: "lib.arch", before: library, after: changed }], report: { ok: true } },
  });
  const move = candidate(source, 4100);
  const missing = decide(grant, base, move, 2);
  expect(missing).toMatchObject({
    answer: "unknown",
    reason: { code: "unreadable-import" },
    mayWrite: false,
    difference: { imports: [{ path: "lib.arch", before: library, after: null }] },
  });
  expect(missing.difference.text).toContain("+  let wall_x = 4100");
  expect(decide(grant, base, { ...move, imports: base.imports }, 3)).toMatchObject({
    answer: "unknown",
    reason: { code: "import-not-checked" },
    mayWrite: false,
    difference: { report: { ok: true } },
  });
  expect(base).toEqual({ source, imports: { "lib.arch": library } });
}, 30_000);

it("counts an invalid try and a duplicate, then stops before inspecting another", () => {
  const { grant, decide } = openGrant(original, { ...automatic, tries: 3 });
  expect(decide(grant, original, { source: "?" }, 1)).toMatchObject({ answer: "unknown", used: 1 });
  expect(decide(grant, original, draft, 2)).toMatchObject({ answer: "next-draft", used: 2 });
  expect(decide(grant, original, draft, 3)).toMatchObject({ answer: "next-draft", used: 3 });
  const over = decide(structuredClone(grant), original, draft, 4);
  expect(over).toEqual({ answer: "refused", reason: { code: "tries-exhausted" }, mayWrite: false, used: 3 });
  expect(original.source).toBe(startingPlan());
}, 30_000);

it("judges a move of less than 10 mm by the request, not as an edit outside the scope", () => {
  const parent = Object.freeze({ source: draft.source });
  for (const x of [4095, 4101, 4109]) {
    const { grant, decide } = openGrant(parent, automatic);
    expect(decide(grant, parent, candidate(parent.source, x), 1), String(x)).toMatchObject({
      answer: "next-draft",
      difference: { spans: { living: x - 150, study: 7850 - x } },
    });
  }
  const { grant, decide } = openGrant(original, automatic);
  expect(decide(grant, original, candidate(original.source, 4295), 1)).toMatchObject({
    answer: "refused",
    reason: { code: "request-failed", reasons: ["study 3555 < 3650"] },
  });
  // impact() calls this room "changed" too, but by its own text.
  const used = candidate(parent.source, 4105).source.replace('label "Living"', 'label "Living" uses living');
  const other = openGrant(parent, automatic);
  expect(other.decide(other.grant, parent, { source: used }, 1)).toMatchObject({
    answer: "refused",
    reason: { code: "outside-scope", item: { id: "living", change: "changed" } },
  });
}, 30_000);

it("answers unknown for two storeys, an unclear limit, an unread span and a cut comparison", () => {
  const plan = original.source;
  const storeys = (text: string) =>
    text
      .replace("  room id=living", "  level 1 {\n  room id=living")
      .replace(/\}\n$/, "}\n  level 2 {\n  room id=up at (0,0) size 3000x3000\n  }\n}\n");
  const keep = "  keep min clear living 3800\n";
  const stub = plan.replace(keep, `  wall id=stub partition thickness 100 { (6000,0) (6000,3000) }\n${keep}`);
  // 70 rooms along one wall written by hand: more contacts than impact() lists for one element.
  const row = Array.from({ length: 70 }, (_, i) => `  room id=r${i} at (${1000 * i},-4000) size 1000x2000\n`).join("");
  const back = `  room id=hall at (0,-2000) size 70000x2000\n  wall id=back exterior thickness 200 { (0,-4000) (70000,-4000) }\n`;
  const long = plan.replace("  walls from", `${row}${back}  walls from`);
  const cases: [string, string, string, object][] = [
    [
      "both sides have two storeys",
      storeys(plan),
      storeys(draft.source),
      { code: "multiple-storeys", side: "original" },
    ],
    ["the draft has two storeys", plan, storeys(draft.source), { code: "multiple-storeys", side: "draft" }],
    [
      "no limit to keep",
      plan.replace(keep, ""),
      draft.source.replace(keep, ""),
      { code: "ambiguous-limit", id: "living" },
    ],
    ["a repeated limit", plan, draft.source.replace(keep, keep + keep), { code: "ambiguous-limit", id: "living" }],
    ["a wall that stops in the study", stub, candidate(stub, 4100).source, { code: "unmeasured" }],
    ["contacts cut short", long, candidate(long, 4100).source, { code: "incomplete-comparison" }],
  ];
  for (const [name, from, to, reason] of cases) {
    const base = { source: from };
    const { grant, decide } = openGrant(base, { ...automatic, write: true });
    expect(decide(grant, base, { source: to }, 1), name).toMatchObject({ answer: "unknown", reason, mayWrite: false });
  }
}, 60_000);

it("takes only the words auto and each, and only a whole number of tries", () => {
  for (const choose of ["AUTO", "", true, null, ["auto"], undefined]) {
    const { grant, decide } = openGrant(original, { choose, write: true, expires: 10 });
    expect(decide(grant, original, draft, 1), String(choose)).toMatchObject({
      answer: "try-only",
      reason: { code: "no-choice" },
      mayWrite: false,
    });
  }
  for (const tries of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "3", null]) {
    const { grant, decide } = openGrant(original, { ...automatic, tries });
    expect(decide(grant, original, draft, 1), String(tries)).toEqual({
      answer: "refused",
      reason: { code: "tries-exhausted" },
      mayWrite: false,
      used: 0,
    });
  }
}, 30_000);

it("reads the imports once, and answers unknown for a draft that throws", () => {
  const { grant, decide } = openGrant(original, automatic);
  let reads = 0;
  const table = {
    source: draft.source,
    get imports() {
      return ++reads === 1 ? { "lib.arch": "first" } : {};
    },
  };
  const row = decide(grant, original, table, 1);
  expect(reads).toBe(1);
  expect(row.draft.imports).toEqual({ "lib.arch": "first" });
  const fails = (key: string) =>
    Object.defineProperty({ source: draft.source }, key, {
      get() {
        throw new Error("unreadable");
      },
    });
  for (const [i, key] of ["source", "imports"].entries()) {
    expect(decide(grant, original, fails(key), 1)).toEqual({
      answer: "unknown",
      reason: { code: "unreadable-draft" },
      mayWrite: false,
      used: i + 2,
    });
  }
}, 20_000);
