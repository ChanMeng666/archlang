/**
 * One shared-wall edit under three host grants. Each inspection compiles each side
 * directly and via impact. Thirteen of the 26 inspections also reach the shared-wall
 * check (one compile and another impact). That makes at most 26 × 4 + 13 × 3 = 143 compiles.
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
  expect(decide(grant, original, { source: draft.source + "bad" }, 1).reason.code).toBe("cannot-compile");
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
