/** compile --json=brief — the `--json` result without `summary`, whatever the plan; every other spelling is refused. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT } from "../src/cli/io.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const BROKEN = 'plan "B" { units mm room at (0,0) size 4000x3000 label "R" @ }';
/** Compiles, with a warning. */
const WARNS =
  'plan "W" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A"\n  room id=b at (2000,0) size 4000x3000\n}\n';

const both = async (args: string[], input?: string) => {
  const full = await runArch(["compile", ...args, "--json"], { input });
  const brief = await runArch(["compile", ...args, "--json=brief"], { input });
  expect(brief.status).toBe(full.status);
  return {
    status: full.status,
    stderr: [full.stderr, brief.stderr],
    full: JSON.parse(full.stdout),
    brief: brief.stdout,
  };
};
/** The whole law: `brief` is `full` with one key gone, in the same order, printed the same way. */
const without = (full: Record<string, unknown>): string => {
  const { summary: _, ...rest } = full;
  return `${JSON.stringify(rest, null, 2)}\n`;
};

describe("compile --json=brief", () => {
  it.each([
    ["a single-storey plan", ["examples/two-bed.arch"]],
    ["one file per storey", ["examples/two-storey.arch"]],
    ["one storey of several", ["examples/two-storey.arch", "--level", "2"]],
    ["an accessible drawing, whose caption the summary carries", ["examples/accessible.arch", "--accessible"]],
    ["Plan JSON, with what it dropped", ["examples/two-storey.arch", "-f", "json"]],
  ])("%s: only `summary` goes", async (_, args) => {
    const r = await both(args);
    expect(r.status).toBe(EXIT.OK);
    expect(r.full.summary).toBeDefined();
    expect(r.brief).toBe(without(r.full));
    expect(r.brief.length).toBeLessThan(JSON.stringify(r.full, null, 2).length / 3);
  });

  it("a plan with warnings keeps every one of them", async () => {
    const r = await both(["-"], WARNS);
    expect(r.full.diagnostics.length).toBeGreaterThan(0);
    expect(r.brief).toBe(without(r.full));
  });

  it("a failed compile answers as `--json` does", async () => {
    const broken = await both(["-"], BROKEN);
    expect(broken.status).toBe(EXIT.USER);
    expect(broken.brief).toBe(without(broken.full));
    const strict = await both(["-", "--strict"], WARNS);
    expect(strict.status).toBe(EXIT.USER);
    expect(strict.brief).toBe(without(strict.full));
  });

  it("writes the same file under -o, and still refuses `-o -`", async () => {
    await withTmpDir(async (dir) => {
      const [a, b] = [join(dir, "a.svg"), join(dir, "b.svg")];
      await runArch(["compile", "examples/studio.arch", "-o", a, "--json"]);
      const r = await runArch(["compile", "examples/studio.arch", "-o", b, "--json=brief"]);
      expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, output: b });
      expect(readFileSync(b, "utf8")).toBe(readFileSync(a, "utf8"));
    });
    expect((await runArch(["compile", "examples/studio.arch", "-o", "-", "--json=brief"])).status).toBe(EXIT.USAGE);
  });

  it("any other form, and `brief` on another command, is an unknown flag", async () => {
    const typo = await runArch(["compile", "examples/studio.arch", "--json=brif"]);
    expect(typo.status).toBe(EXIT.USAGE);
    expect(typo.stderr).toContain("did you mean `--json=brief`?");
    for (const args of [
      ["compile", "examples/studio.arch", "--json="],
      ["compile", "examples/studio.arch", "--json=true"],
      ["compile", "examples/studio.arch", "--quiet=brief"],
      ["describe", "examples/studio.arch", "--json=brief"],
      ["watch", "examples/studio.arch", "--json=brief"],
    ]) {
      const r = await runArch(args);
      expect(r.status, args.join(" ")).toBe(EXIT.USAGE);
      expect(r.stdout).toBe("");
    }
  });
});
