/**
 * The two example gates on a report that did not read everything (card RM9.506): `impact()` leaves out
 * the lists of the rows past its step budget and says so in `unknown` and `contacts_omitted`. An element
 * the edit leaves behind is then in neither `changed` nor `held`, so neither gate may pass the edit.
 */
import { afterEach, expect, it, vi } from "vitest";
import type { ImpactReport } from "../src/index.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { previewEdit } from "../tools/editor-host/edit.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { openGrant } from "../tools/editor-host/grant.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { candidate, startingPlan } from "../tools/editor-host/shared-wall.mjs";
import { readFileSync } from "node:fs";

// The real comparison; a test may add what a report says it left out.
const added = vi.hoisted(() => ({ fields: {} as object }));
vi.mock("@chanmeng666/archlang", async (original) => {
  const real = await original<typeof import("../src/index.js")>();
  return { ...real, impact: (...a: Parameters<typeof real.impact>) => ({ ...real.impact(...a), ...added.fields }) };
});
afterEach(() => {
  added.fields = {};
});

const doors = readFileSync(new URL("../tools/editor-host/example/doors/independent.arch", import.meta.url), "utf8");
const ASK = { name: "front_w", value: "1000", target: "d_front", protect: ["d_inner"] };
const left: Record<string, Partial<ImpactReport>> = {
  unknown: { unknown: [{ id: "w1", kind: "window", reason: "budget", side: "after" }] },
  contacts_omitted: { contacts_omitted: "budget" },
};

it("the door edit and the shared-wall draft pass when nothing was left out", () => {
  expect(previewEdit(doors, ASK)).toMatchObject({ blocked: [], confirmable: true });
  const original = { source: startingPlan() as string };
  const { grant, decide } = openGrant(original, { choose: "auto", expires: 10 });
  expect(decide(grant, original, candidate(original.source, 4100), 1).answer).toBe("next-draft");
}, 60_000);

for (const [name, fields] of Object.entries(left)) {
  it(`\`${name}\`: the door edit cannot be confirmed`, () => {
    added.fields = fields;
    expect(previewEdit(doors, ASK)).toMatchObject({
      blocked: [{ reason: "scope-unproven", ids: (fields.unknown ?? []).map((u) => u.id) }],
      confirmable: false,
    });
  }, 60_000);

  it(`\`${name}\`: the grant's answer is unknown`, () => {
    added.fields = fields;
    const original = { source: startingPlan() as string };
    const { grant, decide } = openGrant(original, { choose: "auto", write: true, expires: 10 });
    expect(decide(grant, original, candidate(original.source, 4100), 1)).toMatchObject({
      answer: "unknown",
      reason: { code: "incomplete-comparison" },
      mayWrite: false,
    });
  }, 60_000);
}

it("a real plan past the budget: a window that reads the width and stays is named, not passed", () => {
  // Fifty-one columns that each read 100 names of 1,000 characters spend the budget; the window's own
  // list no longer fits.
  const names = Array.from({ length: 100 }, (_, i) => `n${i}_${"x".repeat(1000)}`);
  const lines = [
    ...names.map((n) => `  let ${n} = 0`),
    `  for i in 0..60 { column at (max(${names.join(", ")}) - 5000 - i * 1000, -5000) size 300x300 }`,
    `  window id=w1 on main.top at center width max(front_w, 1200, ${names.join(", ")})`,
  ];
  const preview = previewEdit(doors.replace(/\n\}\n$/, `\n${lines.join("\n")}\n}\n`), ASK);
  expect(preview.impact.held).toEqual([]);
  const scope = preview.blocked.filter((b: { reason: string }) => b.reason === "scope-unproven");
  expect(scope).toHaveLength(1);
  expect(scope[0].ids).toContain("w1");
  expect(preview.confirmable).toBe(false);
}, 60_000);
