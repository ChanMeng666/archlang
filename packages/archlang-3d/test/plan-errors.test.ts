/**
 * A plan with errors, refused by every command that reads one: which file, which line, in the core's own sentence,
 * and a command that exists (RM9.1068).
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeVirtualWorld } from "@chanmeng666/archlang";
import { expect, it, vi } from "vitest";
import { adaptPlan } from "../src/adapter/adapt.js";
import { refusalText } from "../src/cli/commands.js";
import { main } from "../src/cli/run.js";

const TMP = mkdtempSync(join(tmpdir(), "a3d-errors-"));
const PLAN = 'plan "B" {\n  room id=a at (0,0) size 4000x0 label "A"\n}\n';

async function cli(argv: string[]) {
  let out = "";
  let err = "";
  const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const e = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  try {
    return { code: await main(argv), out, err };
  } finally {
    o.mockRestore();
    e.mockRestore();
  }
}

it.each([
  ["build", ["-o", join(TMP, "o.glb")]],
  ["check", []],
  ["view", ["--replay", "-o", join(TMP, "o.html")]],
  ["elevation", ["--side", "north", "-o", join(TMP, "o.svg")]],
  ["section", ["-o", join(TMP, "o.svg")]],
  ["roof-plan", ["-o", join(TMP, "o.svg")]],
] as const)("%s names the file, the line and the mistake", async (command, flags) => {
  const input = join(TMP, "b.arch");
  writeFileSync(input, PLAN);
  const r = await cli([command, input, ...flags, "--json"]);
  expect(r.code).toBe(2);
  expect(r.err).toBe(
    `archlang3d: E3D_PLAN_ERRORS: The plan does not resolve. ${input}:2:3: Room "a" must have a positive size (E_ROOM_SIZE). For every error with its fix, run \`npx -y @chanmeng666/archlang validate ${input}\`.\n`,
  );
  const { refusal } = JSON.parse(r.out);
  expect(refusal.code).toBe("E3D_PLAN_ERRORS");
  expect(refusal.message).toContain('2:3: Room "a" must have a positive size');
  expect(refusal.diagnostics[0]).toMatchObject({ code: "E_ROOM_SIZE", span: { start: 13 }, line: 2, col: 3 });
});

it("counts a line in the module the mistake is in, and says how many more there are", () => {
  const lib =
    '# one\nplan "L" {\n  component c() {\n    room id=a at (0,0) size 4000x0\n    room id=b at (0,0) size 0x1\n  }\n}\n';
  const source = 'plan "B" {\n  import "lib.arch": c\n  c()\n}\n';
  const r = adaptPlan(source, { world: makeVirtualWorld({ "lib.arch": lib }) });
  if (r.ok) throw new Error("adapted");
  expect(r.refusal.message).toBe(
    'The plan does not resolve. lib.arch:4:5: Room "a" must have a positive size (E_ROOM_SIZE), and 1 more error.',
  );
});

it("gives a command that can be pasted, whatever the file is called", () => {
  const r = adaptPlan(PLAN);
  if (r.ok) throw new Error("adapted");
  const command = (input: string) => /run `(.*)`\.$/.exec(refusalText(r.refusal, input))![1];
  expect(command("b.arch")).toBe("npx -y @chanmeng666/archlang validate b.arch");
  expect(command("C:\\plans\\家.arch")).toBe("npx -y @chanmeng666/archlang validate C:\\plans\\家.arch");
  // A short Windows name, as a temporary folder there has.
  const short = "C:\\Users\\RUNNER~1\\b.arch";
  expect(command(short)).toBe(`npx -y @chanmeng666/archlang validate ${short}`);
  expect(command("my plan.arch")).toBe('npx -y @chanmeng666/archlang validate "my plan.arch"');
  expect(command("-")).toBe("npx -y @chanmeng666/archlang validate -");
  for (const odd of ["$(x).arch", "a`b.arch", 'a"b.arch', "-x.arch", "~x.arch", "a\nb.arch", "%PATH%.arch x"])
    expect(command(odd)).toBe("npx -y @chanmeng666/archlang validate <plan.arch>");
  expect(refusalText(r.refusal, "-")).toContain("resolve. 2:3: Room");
});
