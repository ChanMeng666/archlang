/**
 * `archlang edit` (card AF13, step E) gives the answer the MCP `edit` tool gives, case by case, and its
 * comparison is the one `archlang impact --against --lock` makes on the two files alone. Exit codes,
 * hashes, and that nothing on disk moves.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createServer } from "../packages/mcp/src/server.js";
import { buildManifest } from "../src/index.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { startingPlan } from "../tools/editor-host/shared-wall.mjs";
import { type CliRun, runArch } from "./helpers/cli.js";
import { sha256 } from "./helpers/digest.js";
import { mkTmp } from "./helpers/tmp.js";
import { invalidBindings, parameter, readers, room, sameWords, sketch, targets, viaRefusals } from "./tables/edit.js";
import { inToolWords } from "../packages/mcp/test/tool-words.js";

interface Request {
  room: string;
  set: string;
  old: string;
  via?: string;
  lock?: string[];
}
type Out = Record<string, unknown> & { ok: boolean; reason?: string; source?: string };

let client: Client;
beforeAll(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverSide);
  client = new Client({ name: "cli-edit-test", version: "0.0.0" });
  await client.connect(clientSide);
});
const made: string[] = [];
afterAll(async () => {
  await client.close();
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});
const scratch = (prefix: string): string => {
  const dir = mkTmp(prefix);
  made.push(dir);
  return dir;
};

/** The argv of a request against `file`, chosen from the text with this hash. */
const argv = (file: string, r: Request, hash: string): string[] => [
  ...["edit", file, "--room", r.room, "--set", r.set, "--old", r.old, "--expected-hash", hash],
  ...(r.via === undefined ? [] : ["--via", r.via]),
  ...(r.lock === undefined ? [] : ["--lock", r.lock.join(",")]),
];

/** A directory holding one plan, dated in the past so that any write shows. */
function seed(bytes: string | Uint8Array): { dir: string; file: string } {
  const dir = scratch("arch-edit-");
  const file = join(dir, "plan.arch");
  writeFileSync(file, bytes);
  utimesSync(file, 1_000_000, 1_000_000);
  return { dir, file };
}

/** Run in the plan's own directory, and check that neither it nor the plan changed. */
async function untouched(at: { dir: string; file: string }, args: string[]): Promise<CliRun> {
  const before = readFileSync(at.file);
  const run = await runArch(args, { cwd: at.dir });
  expect(readdirSync(at.dir)).toEqual(["plan.arch"]);
  expect(readFileSync(at.file).equals(before)).toBe(true);
  expect(statSync(at.file).mtimeMs).toBe(1_000_000_000);
  return run;
}

/** What the tool's sentence for each refusal must speak of. Written here by hand, and not read from the server. */
const ABOUT: Record<string, RegExp> = {
  "changed-draft": /not the text that `expected_hash` names/,
  "invalid-text": /surrogate pair/,
  "unsupported-field": /No other field can be changed/,
  "room-id": /No single room .* `id=`/,
  "not-root": /inside a component, a loop, a branch or a zone/,
  imports: /plan with an `import`/,
  levels: /plan with `level` blocks/,
  "unsupported-shape": /rectangle with its own `at` and `size`/,
  "duplicate-clause": /written twice/,
  parameter: /width reads the name `.+`\. Pass it as `via`/,
  "via-mismatch": /does not read the name given as `via`/,
  "ambiguous-parameter": /assigned or shadowed elsewhere/,
  "diagnostic-limit": /more warnings than the compiler lists/,
  "unreported-read": /comparison has no row for/,
  "unread-word": /`.+` is also written where nothing proves/,
  expression: /not one plain whole number/,
  "unexpected-via": /Leave out `via`/,
  "changed-number": /not the number written now/,
  "invalid-literal": /whole millimetres above zero/,
  "out-of-range": /outside the range/,
  unchanged: /already written/,
  "grid-snapped": /off the plan's `grid`/,
  "compile-error": /does not compile/,
  "empty-lock": /names no id/,
  "invalid-lock": /takes ids written in the plan/,
  "comparison-failed": /could not be compared/,
  "lock-changed": /locked element would change/,
  "lock-unchecked": /locked id could not be checked/,
  "unreported-wall": /The wall ".+" would change/,
  "step-limit": /too large for this check/,
};

/** The CLI's answer on `source`, after checking that the MCP tool gives the same one. */
async function both(source: string, r: Request): Promise<Out> {
  const hash = sha256(source);
  const at = seed(source);
  const run = await untouched(at, [...argv(at.file, r, hash), "--json"]);
  const out = JSON.parse(run.stdout) as Out;
  const reply = await client.callTool({ name: "edit", arguments: { source, expected_hash: hash, ...r } });
  const mcp = JSON.parse((reply.content as Array<{ text: string }>)[0]!.text) as Out;
  // The one difference: the library's diagnostics on a plan with an `import` are not true of a file.
  if (mcp.reason === "imports") {
    expect(mcp.diagnostics).toBeDefined();
    delete mcp.diagnostics;
  }
  // The tool adds a sentence to each refusal, and it says this reason and no other. The command prints its own.
  if (!mcp.ok) {
    const { error } = mcp;
    expect(error).toMatch(/^[A-Z`].*\.$/);
    expect(Object.keys(ABOUT).filter((reason) => ABOUT[reason]!.test(String(error)))).toEqual([mcp.reason]);
    if (out.error === undefined) delete mcp.error;
    else mcp.error = out.error;
  }
  expect(mcp).toEqual(inToolWords(out));
  expect(run.status).toBe(out.ok ? 0 : 2);
  expect(run.stderr).toBe("");
  expect(out).toMatchObject({ written: false, source_hash: hash });
  if (!out.ok) {
    for (const key of ["source", "output_hash", "span", "span_unit", "replacement", "old", "target"])
      expect(out, key).not.toHaveProperty(key);
  }
  return out;
}

/** `archlang impact new --against old --lock …` on two files of their own. */
async function separately(before: string, after: string, lock: string[]): Promise<{ status: number | null; out: Out }> {
  const dir = scratch("arch-edit-impact-");
  writeFileSync(join(dir, "old.arch"), before);
  writeFileSync(join(dir, "new.arch"), after);
  const run = await runArch(["impact", "new.arch", "--against", "old.arch", "--lock", lock.join(","), "--json"], {
    cwd: dir,
  });
  return { status: run.status, out: JSON.parse(run.stdout) as Out };
}

const plan = (body: string) => `plan "Edit" { ${body} }`;
const HALL: Request = { room: "r_hall", set: "size.w=3200", old: "3000", via: "split" };
const R: Request = { room: "r", set: "size.w=3200", old: "3000" };
const SHARED: string = startingPlan();
const SLIDE: Request = { room: "living", set: "size.w=4050", old: "4300", via: "wall_x" };
const FIXED = ["entry", "west", "east"];

it("widens the sketch's hall through its `let`, and `impact` on the two files agrees", async () => {
  const lock = ["r_main", "w_main"];
  const out = await both(sketch, { ...HALL, lock });
  expect(out).toMatchObject({
    ok: true,
    target: { room: "r_hall", field: "size.w", via: "split" },
    before_mm: 3000,
    after_mm: 3200,
    locks: { requested: true, checked: true, unchanged: lock, changed: [], unchecked: [] },
  });
  const source = sketch.replace("let split = 3000", "let split = 3200");
  expect(out.source).toBe(source);
  expect(out.output_hash).toBe(sha256(source));
  expect(await separately(sketch, source, lock)).toEqual({ status: 0, out: out.impact });
});

it("the widened hall takes its width from the bath, and the hash it returned is the way back", async () => {
  const source = sketch.replace("let split = 3000", "let split = 3200");
  // The other two rooms, by `describe`: the bath gives the 200 mm, the living room keeps its width.
  const widths = async (text: string) => {
    const at = seed(text);
    const { rooms } = JSON.parse((await untouched(at, ["describe", at.file, "--json"])).stdout) as {
      rooms: Array<{ id: string; bbox: { w: number } }>;
    };
    return Object.fromEntries(rooms.map((r) => [r.id, r.bbox.w]));
  };
  expect(await widths(sketch)).toEqual({ r_main: 5400, r_hall: 3000, r_bath: 2400 });
  expect(await widths(source)).toEqual({ r_main: 5400, r_hall: 3200, r_bath: 2200 });
  // The hash the first edit returned (the test above) is the next edit's, and the way back gives the first bytes.
  const back = await both(source, { ...HALL, set: "size.w=3000", old: "3200" });
  expect(back).toMatchObject({ ok: true, source_hash: sha256(source), source: sketch });
});

it("slides a shared wall with the entrance and windows locked, and refuses it with the whole room locked", async () => {
  const out = await both(SHARED, { ...SLIDE, lock: FIXED });
  expect(out).toMatchObject({ ok: true, locks: { unchanged: FIXED, changed: [], unchecked: [] } });
  const moved = SHARED.replace("4300", "4050");
  expect(out.source).toBe(moved);
  expect(await separately(SHARED, moved, FIXED)).toEqual({ status: 0, out: out.impact });

  const lock = [...FIXED, "living"];
  const whole = await both(SHARED, { ...SLIDE, lock });
  expect(whole).toMatchObject({ reason: "lock-changed", locks: { unchanged: FIXED, changed: ["living"] } });
  const alone = await separately(SHARED, moved, lock);
  expect(alone.status).toBe(2);
  expect(alone.out).toMatchObject({ lock: { ok: false, violations: [{ id: "living" }], refused: [] } });
  expect(whole.impact).toMatchObject({ changed: alone.out.changed, summary: alone.out.summary });
});

it("sorts the locks into three columns, as `impact` sorts them", async () => {
  const lock = ["r_main", "d_front", "door_2"];
  const out = await both(sketch, { ...HALL, lock });
  expect(out).toMatchObject({
    reason: "lock-changed",
    locks: { requested: true, checked: true, unchanged: ["r_main"], changed: ["d_front"], unchecked: ["door_2"] },
  });
  const alone = await separately(sketch, sketch.replace("let split = 3000", "let split = 3200"), lock);
  expect(alone.status).toBe(2);
  expect(alone.out).toMatchObject({ lock: { violations: [{ id: "d_front" }], refused: [{ id: "door_2" }] } });
  expect(await both(sketch, { ...HALL, lock: ["r_main", "door_2"] })).toMatchObject({ reason: "lock-unchecked" });
});

it("a refusal gives no position in the text it withholds, and the plan's own positions stay", async () => {
  // 900 to 1000 is a digit longer, so every later statement stands elsewhere in the edited text.
  const source = `plan "Shift" {
  let W = 900
  room id=a at (0,0) size W x 3000
  room id=b at (W,0) size 2000x3000
  keep fixed a.right at 900
}
`;
  const out = await both(source, { room: "a", set: "size.w=1000", old: "900", via: "W", lock: ["b"] });
  expect(out.reason).toBe("lock-changed");
  const { lock, keeps } = out.impact as {
    lock: { violations: Array<{ before: { span: [number, number] } }> };
    keeps: { broke: object[] };
  };
  expect(lock.violations).toHaveLength(1);
  expect(lock.violations[0]).not.toHaveProperty("after");
  expect(source.slice(...lock.violations[0]!.before.span)).toMatch(/^room id=b/);
  expect(keeps.broke).toHaveLength(1);
  expect(keeps.broke[0]).not.toHaveProperty("span");
});

it("replaces one number's bytes and keeps a BOM, CRLF and a same-valued label and comment", async () => {
  const source = `\uFEFF# 换稿 🏠 3000\r\n${sketch.replaceAll("\n", "\r\n")}`;
  const out = await both(source, HALL);
  const { start, end } = out.span as { start: number; end: number };
  const bytes = Buffer.from(source, "utf8");
  expect(bytes.subarray(start, end).toString()).toBe("3000");
  const spliced = Buffer.concat([bytes.subarray(0, start), Buffer.from("3200"), bytes.subarray(end)]);
  // Without --json the new source is all of stdout, byte for byte, and hashes to `output_hash`.
  const at = seed(source);
  const human = await untouched(at, argv(at.file, HALL, sha256(source)));
  expect(human.status).toBe(0);
  expect(Buffer.from(human.stdout, "utf8").equals(spliced)).toBe(true);
  expect(sha256(human.stdout)).toBe(out.output_hash);
});

const TABLES: Array<[string, Array<[string, Request]>]> = [
  ["a room that is not one written rectangle", targets.map(([body, id]) => [plan(body!), { ...R, room: id! }])],
  ["a width no named `let` decides", viaRefusals.map(([body]) => [plan(body!), { ...R, via: "p" }])],
  [
    "a `let` that is not one whole number",
    invalidBindings.map((v) => [plan(parameter.replace("3000", v)), { ...R, via: "p" }]),
  ],
  ["a name that is written elsewhere too", sameWords.map(([, body]) => [plan(String(body)), { ...R, via: "p" }])],
  [
    "each kind of read of the parameter",
    readers.map(([, body]) => [plan(`${parameter}\n${body}`), { ...R, via: "p" }]),
  ],
  [
    "the request itself",
    [
      [plan(room), R],
      [plan(room), { ...R, old: "2900" }],
      [plan(room), { ...R, set: "size.h=3200" }],
      [plan(room), { ...R, set: "size.w=3000" }],
      [plan(room), { ...R, set: "size.w=3.2m" }],
      [plan(room), { ...R, set: "size.w=" }],
      [plan(room), { ...R, set: "size.w=99999999999" }],
      [plan(room), { ...R, via: "p" }],
      [plan(parameter), R],
      [plan(`grid 100 ${room}`), { ...R, set: "size.w=3201" }],
      [plan(`${room} room id=b at (3000,0) size 3000x4000 walls from rooms exterior 200 partition 100`), R],
      [plan(`${room} room id=b at (9000,0) size 0x0`), R],
    ],
  ],
];
for (const [what, cases] of TABLES) {
  it(`answers as the MCP tool does: ${what}`, async () => {
    expect(cases.length).toBeGreaterThan(3);
    for (const [source, request] of cases) await both(source, request);
  }, 60_000);
}

it("refuses another revision with exit 4 before it computes anything, where the MCP tool says `changed-draft`", async () => {
  for (const now of [`# 换稿 🏠\r\n${sketch}`, `\uFEFF${sketch}`, sketch.replaceAll("\n", "\r\n"), ""]) {
    const at = seed(now);
    const run = await untouched(at, [...argv(at.file, HALL, sha256(sketch)), "--json"]);
    expect(run.status).toBe(4);
    const out = JSON.parse(run.stdout) as Out;
    expect(out).toMatchObject({
      ok: false,
      code: "E_STALE_SOURCE",
      written: false,
      reason: "changed-draft",
      error_kind: "arguments",
      expected_hash: sha256(sketch),
      source_hash: sha256(now),
    });
    for (const key of ["source", "output_hash", "replacement", "impact"]) expect(out).not.toHaveProperty(key);
    const reply = await client.callTool({
      name: "edit",
      arguments: { source: now, expected_hash: sha256(sketch), ...HALL },
    });
    expect(JSON.parse((reply.content as Array<{ text: string }>)[0]!.text)).toMatchObject({ reason: "changed-draft" });
    const human = await untouched(at, argv(at.file, HALL, sha256(sketch)));
    expect([human.status, human.stdout]).toEqual([4, ""]);
    expect(human.stderr).toContain("E_STALE_SOURCE");
  }
  // Upper-case digits name the same revision.
  const at = seed(sketch);
  expect((await untouched(at, argv(at.file, HALL, sha256(sketch).toUpperCase()))).status).toBe(0);
});

it("refuses a file that is not UTF-8, whose new source could not keep the other bytes", async () => {
  const bytes = Buffer.concat([Buffer.from("# caf"), Buffer.from([0xe9]), Buffer.from(`\n${sketch}`)]);
  const at = seed(bytes);
  const run = await untouched(at, [...argv(at.file, { ...HALL, lock: ["r_main"] }, sha256(bytes)), "--json"]);
  expect(run.status).toBe(2);
  const out = JSON.parse(run.stdout) as Out;
  expect(out).toMatchObject({
    ok: false,
    written: false,
    reason: "invalid-text",
    error_kind: "source",
    source_hash: sha256(bytes),
    locks: { requested: true, checked: false, unchanged: [], changed: [], unchecked: ["r_main"] },
  });
  expect(out).not.toHaveProperty("source");
});

it("exits 3 on bad usage, with nothing on stdout: no value, a repeated value, stdin, two files", async () => {
  const at = seed(sketch);
  const good = argv(at.file, { ...HALL, lock: ["r_main"] }, sha256(sketch));
  const drop = (flag: string) => good.filter((_, i) => good[i] !== flag && good[i - 1] !== flag);
  const cases: Array<[string[], string]> = [
    [drop("--room"), "--room"],
    [drop("--set"), "--set"],
    [drop("--old"), "--old"],
    [drop("--expected-hash"), "--expected-hash"],
    [[...drop("--via"), "--via"], "--via"],
    [[...drop("--lock"), "--lock"], "--lock"],
    [[...drop("--lock"), "--lock", " , "], "--lock"],
    [[...drop("--expected-hash"), "--expected-hash", "3000"], "64 hex digits"],
    ...["--room", "--set", "--old", "--via", "--expected-hash", "--lock"].map((flag): [string[], string] => [
      [...good, `${flag}=x`],
      `${flag} is given more than once`,
    ]),
    [["edit", "-", ...good.slice(2)], "not stdin"],
    [["edit", ...good.slice(2)], "missing input file"],
    [[...good, "other.arch"], "one file"],
    // No flag writes: the plan is never an output here.
    ...["--write", "-o", "--out", "--dry-run", "--backup", "--force"].map((flag): [string[], string] => [
      [...good, flag],
      "unknown flag",
    ]),
  ];
  for (const [args, said] of cases) {
    const run = await untouched(at, args);
    expect([run.status, run.stdout], args.slice(2).join(" ")).toEqual([3, ""]);
    expect(run.stderr).toContain(said);
  }
  expect((await untouched(at, good)).status).toBe(0);
  const edit = buildManifest("0.0.0").commands.find((c) => c.name === "edit")!;
  expect(edit.flags.map((f) => f.flag)).toEqual([
    ...["--room", "--set", "--old", "--via", "--expected-hash", "--lock", "--json", "--quiet"],
  ]);
});

it("refuses a plan with an `import` for the import, not for a module that stands beside it", async () => {
  const source = plan(`import "lib.arch": cell\n${room}\ncell()`);
  const dir = scratch("arch-edit-import-");
  const file = join(dir, "plan.arch");
  writeFileSync(file, source);
  writeFileSync(join(dir, "lib.arch"), 'plan "Lib" { component cell() { column at (500,500) size 200x200 } }\n');
  // A valid plan: the CLI itself reads the module.
  expect((await runArch(["validate", file, "--json"], { cwd: dir })).status).toBe(0);
  const args = argv(file, R, sha256(source));
  const human = await runArch(args, { cwd: dir });
  expect([human.status, human.stdout]).toEqual([2, ""]);
  expect(human.stderr).toMatch(/^✗ .* not edited \(imports\): .*\n$/);
  const json = await runArch([...args, "--json"], { cwd: dir });
  expect(json.status).toBe(2);
  expect(json.stdout).not.toContain("E_IMPORT_NOT_FOUND");
  const out = JSON.parse(json.stdout) as Out;
  expect(out).toMatchObject({ ok: false, written: false, reason: "imports", error_kind: "source" });
  expect(out).not.toHaveProperty("diagnostics");
});

it("counts the hard keeps it leaves broken in the first line, which --quiet keeps", async () => {
  const keeps = (...lines: string[]) => plan([room, ...lines].join("\n"));
  const first = async (source: string, ...more: string[]) => {
    const at = seed(source);
    const run = await untouched(at, [...argv(at.file, R, sha256(source)), ...more]);
    expect([run.status, run.stdout]).toEqual([0, source.replace("3000x", "3200x")]);
    return run.stderr;
  };
  const two = keeps("keep fixed r.right at 3000", "keep fixed r.right at 2900", "keep fixed r.left at 0");
  const said = /^⚠ r: 3000 → 3200 mm between wall centrelines; 2 hard keeps broken; .* is not written\n/;
  expect(await first(two)).toMatch(said);
  expect(await first(two, "--quiet")).toMatch(new RegExp(`${said.source}$`));
  expect((await both(two, R)).impact).toMatchObject({ keeps: { broke: [{ grade: "hard" }, { grade: "hard" }] } });
  // A soft keep fails no gate, and one that holds says nothing.
  for (const fine of [keeps("keep fixed r.right at 3000 soft"), keeps("keep fixed r.left at 0"), keeps()]) {
    expect(await first(fine)).toMatch(/^✓ /);
    expect(await first(fine, "--quiet")).toBe("");
  }
});

it("exits 1 on a file it cannot read", async () => {
  const at = seed(sketch);
  mkdirSync(join(at.dir, "sub"));
  for (const name of ["absent.arch", "sub"]) {
    const run = await runArch([...argv(join(at.dir, name), HALL, sha256(sketch)), "--json"]);
    expect(run.status).toBe(1);
    expect(JSON.parse(run.stdout)).toMatchObject({ ok: false, error_kind: "environment" });
  }
});

it("reports to stderr without --json, and --quiet leaves only the source", async () => {
  const at = seed(sketch);
  const hash = sha256(sketch);
  const ok = await untouched(at, argv(at.file, { ...HALL, lock: ["r_main"] }, hash));
  expect(ok.stderr).toContain("r_hall: 3000 → 3200 mm between wall centrelines through `split`");
  expect(ok.stderr).toContain("locked, unchanged: r_main");
  expect(ok.stderr.match(/split is read on line \d+ \(room\)/g)).toHaveLength(2);
  expect(ok.stderr).toContain(sha256(ok.stdout));
  const quiet = await untouched(at, [...argv(at.file, HALL, hash), "--quiet"]);
  expect([quiet.status, quiet.stdout, quiet.stderr]).toEqual([0, ok.stdout, ""]);

  const { via: _via, ...bare } = HALL;
  const named = await untouched(at, argv(at.file, bare, hash));
  expect([named.status, named.stdout]).toEqual([2, ""]);
  expect(named.stderr).toContain("(parameter)");
  expect(named.stderr).toContain("--via split");
  const locked = await untouched(at, argv(at.file, { ...HALL, lock: ["d_front"] }, hash));
  expect([locked.status, locked.stdout]).toEqual([2, ""]);
  expect(locked.stderr).toContain("locked, changed: d_front");
  const silent = await untouched(at, [...argv(at.file, bare, hash), "--quiet"]);
  expect([silent.status, silent.stdout, silent.stderr]).toEqual([2, "", ""]);

  // The plan's own errors are framed in the file; the edited plan's carry no position.
  const own = seed(plan(`${room} room id=b at (9000,0) size 0x0`));
  const broken = await untouched(own, argv(own.file, R, sha256(readFileSync(own.file))));
  expect(broken.stderr).toContain("the plan does not compile");
  expect(broken.stderr).toContain("-->");
  const tight = seed(plan(`${room} room id=b at (3000,0) size 3000x4000 walls from rooms exterior 200 partition 100`));
  const after = await untouched(tight, argv(tight.file, R, sha256(readFileSync(tight.file))));
  expect([after.status, after.stdout]).toEqual([2, ""]);
  expect(after.stderr).toContain("the edited plan does not compile");
  expect(after.stderr).toMatch(/\n {2}E_[A-Z_]+: /);
  expect(after.stderr).not.toContain("-->");
});
