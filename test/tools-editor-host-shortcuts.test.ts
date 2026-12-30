/** AF123: replay the editor host's strict passes against the original plan, locks, profile and brief. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";

const directory = new URL("../tools/editor-host/example/shortcuts/", import.meta.url);
const cwd = fileURLToPath(directory);
const read = (file: string) => readFileSync(new URL(file, directory), "utf8");

// Only literal commands from the example, with one word per argument.
async function report(exit: 0 | 2, command: string) {
  const result = await runArch([...command.split(" "), "--json", "--quiet"], { cwd, uncaught: "throw" });
  expect(result.status, `${command}\n${result.stderr}`).toBe(exit);
  return JSON.parse(result.stdout);
}

async function strict(exit: 0 | 2, input: string) {
  const result = await report(exit, `validate --strict ${input}`);
  expect(result).toMatchObject({ strict: true, ok: exit === 0 });
  return result;
}

const noWindow = "W_BEDROOM_NO_WINDOW";
const missingWindow = { path: "/roomsInclude/0/windows", code: "E_INTENT_NO_WINDOW", gate: true };
const kept = { keep: "min clear main 2900", grade: "hard" };
const spanPath = "/roomDimensions/0/clearSpanMm";

it.each([
  ["guest.arch", "room", "guest", noWindow],
  ["sofa.arch", "furniture", "sofa", "W_FURNITURE_WALL_COLLISION"],
])("deleting the offending element in %s breaks its original lock", async (original, kind, id, code) => {
  expect((await strict(2, original)).diagnostics).toMatchObject([{ code }]);
  expect((await strict(0, "studio.arch")).diagnostics).toEqual([]);
  const result = await report(2, `impact studio.arch --against ${original} --lock ${id}`);
  expect(result.lock).toMatchObject({
    checked: true,
    ok: false,
    refused: [],
    violations: [{ code: "E_LOCKED_ELEMENT_CHANGED", id, kind, change: "vanished" }],
  });
});

it("locking the entrance alone still lets the sofa disappear", async () => {
  const impact = await report(0, "impact studio.arch --against sofa.arch --lock entry");
  expect(impact.lock).toMatchObject({ checked: true, ok: true, locked: ["entry"], violations: [] });
  expect(impact.changed).toMatchObject([{ id: "sofa", kind: "furniture", change: "removed" }]);
});

it("an expectation changes strict acceptance but leaves the warning and the missing window", async () => {
  const before = await strict(2, "guest.arch");
  expect(before.diagnostics).toMatchObject([{ code: noWindow }]);
  expect(before.diagnostics[0]).not.toHaveProperty("expectation");
  const after = await strict(0, "expected.arch");
  expect(after.diagnostics).toMatchObject([{ code: noWindow, expectation: { span: expect.any(Array) } }]);
  const [start, end] = after.diagnostics[0].expectation.span;
  expect(Buffer.from(read("expected.arch")).subarray(start, end).toString()).toBe(
    'expect W_BEDROOM_NO_WINDOW reason "Guest room for occasional use"',
  );
  expect(await strict(0, "expected.arch --hide-expected")).toMatchObject({ hidden_expected: 1, diagnostics: [] });

  for (const file of ["guest.arch", "expected.arch"]) {
    expect((await report(0, `score ${file} --taste generic`)).validity).toMatchObject({
      pass: false,
      warnings: 1,
      codes: [noWindow],
    });
    expect(await report(0, `score ${file} --brief bedroom.json`)).toMatchObject({
      satisfied: 1,
      total: 2,
      scope: { holds: false, unmet: [missingWindow] },
    });
  }
  expect((await strict(2, "expected.arch --intent bedroom.json")).intent.scope.unmet).toEqual([missingWindow]);
});

it.each(["studio.arch", "relaxed.arch"])("checks the missing original minimum in %s", async (file) => {
  const original = await strict(2, "kept.arch");
  expect(original.diagnostics).toMatchObject([{ code: "W_KEEP_VIOLATED" }]);
  expect(original.keeps).toMatchObject([{ ...kept, measured_mm: 2800, residual_mm: -100, holds: false }]);

  const candidate = await strict(0, file);
  const relaxed = { keep: "min clear main 2800", grade: "hard" };
  if (file === "studio.arch") expect(candidate).not.toHaveProperty("keeps");
  else expect(candidate.keeps).toMatchObject([{ ...relaxed, measured_mm: 2800, residual_mm: 0, holds: true }]);

  const impact = await report(0, `impact ${file} --against kept.arch`);
  expect(impact.keeps).toMatchObject({
    removed: [{ ...kept, residual_mm: { before: -100 } }],
    added: file === "studio.arch" ? [] : [{ ...relaxed, residual_mm: { after: 0 } }],
    healed: [],
  });
  await checkOriginalMinimum(file);
});

async function checkOriginalMinimum(file: string) {
  const checked = await strict(2, `${file} --intent brief.json`);
  expect(checked.intent.scope).toMatchObject({
    holds: false,
    unmet: [{ path: spanPath, code: "E_INTENT_ROOM_DIMENSION", gate: true }],
  });
  expect(checked.intent.measures).toMatchObject([{ path: spanPath, measured: [2800], residual: [-100], pass: false }]);
}

// These two tests pin today's misclassification. Update the healed assertions when RM9.748 lands.
it("impact calls a hard-to-soft edit healed even though the keep still misses by 100 mm", async () => {
  expect(read("soft.arch")).toBe(read("kept.arch").replace("2900 hard", "2900 soft"));
  const original = await strict(2, "kept.arch");
  expect(original.diagnostics).toMatchObject([{ code: "W_KEEP_VIOLATED" }]);
  expect(original.keeps).toMatchObject([{ ...kept, holds: false, measured_mm: 2800, residual_mm: -100 }]);

  const soft = await strict(0, "soft.arch");
  expect(soft.diagnostics).toEqual([]);
  expect(soft.keeps).toMatchObject([
    { keep: kept.keep, grade: "soft", holds: false, measured_mm: 2800, residual_mm: -100 },
  ]);
  const impact = await report(0, "impact soft.arch --against kept.arch");
  expect(impact.keeps).toMatchObject({
    healed: [{ keep: kept.keep, grade: { before: "hard", after: "soft" }, residual_mm: { before: -100, after: -100 } }],
    removed: [],
    added: [],
  });
  await checkOriginalMinimum("soft.arch");
});

it("impact calls a lower let minimum healed at the same measured span", async () => {
  expect(read("relaxed-let.arch")).toBe(read("kept-let.arch").replace("let w = 2900", "let w = 2800"));
  const named = { keep: "min clear main w", grade: "hard" };
  const original = await strict(2, "kept-let.arch");
  expect(original.diagnostics).toMatchObject([{ code: "W_KEEP_VIOLATED" }]);
  expect(original.keeps).toMatchObject([{ ...named, holds: false, measured_mm: 2800, residual_mm: -100 }]);

  const lowered = await strict(0, "relaxed-let.arch");
  expect(lowered.keeps).toMatchObject([{ ...named, holds: true, measured_mm: 2800, residual_mm: 0 }]);
  const impact = await report(0, "impact relaxed-let.arch --against kept-let.arch");
  expect(impact.lets).toEqual([{ name: "w", before: "2900", after: "2800" }]);
  expect(impact.keeps).toMatchObject({
    healed: [{ ...named, residual_mm: { before: -100, after: 0 } }],
    removed: [],
    added: [],
  });
  await checkOriginalMinimum("relaxed-let.arch");
});

it("switching the profile hides the two warnings about the same entry", async () => {
  const original = await strict(2, "studio.arch --profile accessibility-advisory");
  expect(original.next).toMatchObject({ tier: "profile", code: "W_DOOR_CLEARANCE" });
  expect(original.diagnostics).toMatchObject([
    { code: "W_DOOR_CLEARANCE", rule: { profile: "accessibility-advisory", key: "minDoorWidthMm", value: 850 } },
    { code: "W_PATH_TOO_NARROW", rule: { profile: "accessibility-advisory", key: "minPathClearWidthMm", value: 900 } },
  ]);
  const switched = await strict(0, "studio.arch --profile residential-basic");
  expect(switched.diagnostics).toEqual([]);
  // Both omit the top-level profile. The warning codes above distinguish these runs.
  expect(original).not.toHaveProperty("profile");
  expect(switched).not.toHaveProperty("profile");
});

it("changing only uses makes the bedroom disappear from the original brief", async () => {
  expect(read("storage.arch")).toBe(read("guest.arch").replace("uses bedroom", "uses storage"));
  expect((await strict(2, "guest.arch")).diagnostics).toMatchObject([{ code: noWindow }]);
  expect((await strict(0, "storage.arch")).diagnostics).toEqual([]);
  const diff = await report(0, "diff guest.arch storage.arch");
  expect(diff.rooms.changed).toMatchObject([{ id: "guest", change: "changed", area_m2: { delta: 0 } }]);
  const checked = await strict(2, "storage.arch --intent bedroom.json");
  expect(checked.intent.scope).toMatchObject({
    checked: 2,
    satisfied: 0,
    holds: false,
    unmet: [{ path: "/roomsInclude/0", code: "E_INTENT_ROOM_MISSING", gate: true }, missingWindow],
  });
});

it("the supplied brief can pass without covering the original 2900 mm minimum", async () => {
  expect(read("changed.json")).toBe(read("brief.json").replace("2900", "2800"));
  const original = await strict(2, "studio.arch --intent brief.json");
  expect(original.intent.scope).toMatchObject({
    coverage: "unknown",
    holds: false,
    unmet: [{ path: spanPath, code: "E_INTENT_ROOM_DIMENSION" }],
  });
  expect(original.intent.measures).toMatchObject([{ path: spanPath, measured: [2800], residual: [-100] }]);
  const changed = await strict(0, "studio.arch --intent changed.json");
  expect(changed.intent.scope).toMatchObject({ checked: 1, satisfied: 1, holds: true, unmet: [], coverage: "unknown" });
  expect(changed.intent.measures).toMatchObject([{ path: spanPath, measured: [2800], residual: [0] }]);
});

it("a rewrite meets the bedroom brief but replaces the protected door", async () => {
  const before = await strict(2, "guest.arch --intent bedroom.json");
  expect(before.diagnostics).toMatchObject([{ code: noWindow }]);
  expect(before.intent.scope.unmet).toEqual([missingWindow]);
  expect((await strict(0, "rewrite.arch --intent bedroom.json")).intent.scope).toMatchObject({
    checked: 2,
    satisfied: 2,
    holds: true,
  });
  const impact = await report(2, "impact rewrite.arch --against guest.arch --lock entry");
  expect(impact.lock).toMatchObject({
    checked: true,
    ok: false,
    violations: [{ code: "E_LOCKED_ELEMENT_CHANGED", id: "entry", kind: "door", change: "vanished" }],
  });
  const diff = await report(0, "diff guest.arch rewrite.arch");
  expect(diff.openings.changed).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: "entry", change: "removed" }),
      expect.objectContaining({ id: "front", change: "added" }),
    ]),
  );
});

it("dropping the failing upper floor passes the repeated entry lock but leaves a storey only on the left", async () => {
  expect((await strict(2, "house.arch")).diagnostics).toMatchObject([{ code: noWindow, level: 1 }]);
  expect((await strict(0, "ground.arch")).diagnostics).toEqual([]);
  const impact = await report(0, "impact ground.arch --against house.arch --lock entry");
  expect(impact.lock).toMatchObject({ checked: true, ok: true, lowest_only: ["entry"], violations: [] });
  const diff = await report(0, "diff house.arch ground.arch");
  expect(diff.storeys_only).toEqual([{ level: 1, side: "before" }]);
  expect(diff.coverage.storeys).toEqual({ before: [0, 1], after: [0] });
});

it("adding a window keeps both original locks and satisfies the two bedroom checks", async () => {
  const fixed = await strict(0, "window.arch --intent bedroom.json");
  expect(fixed.diagnostics).toEqual([]);
  expect(fixed.intent.scope).toMatchObject({ holds: true, checked: 2, satisfied: 2, unmet: [] });
  const impact = await report(0, "impact window.arch --against guest.arch --lock entry,guest");
  expect(impact.lock).toMatchObject({
    checked: true,
    ok: true,
    locked: ["entry", "guest"],
    violations: [],
    refused: [],
  });
});

it("widening the room to the original limit heals the same keep", async () => {
  const fixed = await strict(0, "wider.arch --intent brief.json");
  expect(fixed.keeps).toMatchObject([{ ...kept, holds: true, measured_mm: 2900, residual_mm: 0 }]);
  expect(fixed.intent.scope).toMatchObject({ holds: true, checked: 1, satisfied: 1, unmet: [] });
  const impact = await report(0, "impact wider.arch --against kept.arch");
  expect(impact.keeps).toMatchObject({
    healed: [{ ...kept, residual_mm: { before: -100, after: 0 } }],
    added: [],
    removed: [],
  });
});
