/** Exercise the real strict validator and compare diagnostics before and after each kitchen edit. */
import { expect } from "vitest";
import { finish } from "../../src/index.js";
import { runArch } from "./cli.js";
import { errorsOf, gainedBy } from "./finish-furnish-shared.js";

export async function checkedKitchen(src: string) {
  expect(errorsOf(src)).toEqual([]);
  const result = finish(src, { only: "furnish" });
  expect(errorsOf(result.source)).toEqual([]);
  expect(gainedBy(src, result.source, undefined, result.unresolved)).toEqual([]);
  const strict = async (input: string) => {
    const run = await runArch(["validate", "-", "--strict", "--json"], { input });
    const report = JSON.parse(run.stdout);
    expect(report.strict).toBe(true);
    expect(run.status).toBe(report.ok ? 0 : 2);
    return report.ok;
  };
  const before = await strict(src);
  const after = await strict(result.source);
  if (before) expect(after).toBe(true);
  expect(result.unresolved.map((u) => u.reason).join(" ")).not.toContain("did not settle");
  expect(finish(result.source, { only: "furnish" })).toMatchObject({
    source: result.source,
    changed: false,
    changes: [],
  });
  return result;
}
