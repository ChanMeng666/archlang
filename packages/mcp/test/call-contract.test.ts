/** CLI and MCP calls with the arguments and replies their clients see. */
import { runArch } from "../../../test/helpers/cli.js";
import { expect, it } from "vitest";
import { sha256Hex } from "../src/tools.js";
import { call, connect } from "./helpers.js";

it("fails a requested connection back to the same room, even by another name", async () => {
  const client = await connect();
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=a at (0,0) size 3000x3000
    door on a.top at center width 900
  }`;
  for (const end of ["a", "Room"]) {
    const result = await call(client, "validate", { source, strict: true, graph: { a: [end] } });
    expect(result).toMatchObject({
      ok: false,
      graph: { ok: false, self_connections: ["a"] },
      next: { tier: "intent", message: 'graph: room "a" cannot connect to itself' },
    });
  }
  expect(await call(client, "validate", { source, strict: true, graph: { a: [] } })).toMatchObject({
    ok: true,
    next: null,
  });
});

const room = 'plan "P" { room id=a at (0,0) size 3000x3000 }';

it("counts fixture schedule rows omitted by room, including unassigned fixtures", async () => {
  const client = await connect();
  for (const placement of ["at (500,500)", "in b centered"]) {
    const source = `plan "P" {
      room id=a at (0,0) size 3000x3000
      room id=b at (3000,0) size 3000x3000
      furniture wc ${placement}
      schedule fixtures
    }`;
    const args = { source, select: "schedule_fixtures" };
    expect((await call(client, "describe", args)).schedule_fixtures).toHaveLength(1);
    expect(await call(client, "describe", { ...args, room: "a" })).toMatchObject({
      ok: true,
      schedule_fixtures: [],
      scope: { omitted: { schedule_fixtures: 1 }, not_narrowed: [] },
    });
  }
});

it("keeps comment and fixture completion context past the last UTF-16 offset", async () => {
  const client = await connect();
  for (const source of ["#x", room + " # 庭🌲", 'plan "P" { furniture b']) {
    const items = async (at: number) => (await call(client, "complete", { source, at })).items;
    const end = await items(source.length);
    if (source.includes("#")) expect(end).toEqual([]);
    else expect(end).toContainEqual(expect.objectContaining({ label: "wc" }));
    expect(await items(source.length + 1)).toEqual(end);
    expect(await items(60000)).toEqual(end);
  }
});

it("refuses accessibility metadata on text and PNG and accepts it on SVG", async () => {
  const client = await connect();
  const args = { source: room, accessible: true };
  for (const format of ["txt", "png"]) {
    expect(await call(client, "compile", { ...args, format })).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: expect.stringContaining("accessible"),
    });
    const cli = await runArch(["compile", "-", "-f", format, "--accessible", "--json"], { input: room });
    expect(cli.status).toBe(3);
    expect(cli.stderr).toContain("--accessible");
  }
  expect((await call(client, "compile", { ...args, format: "svg" })).output).toContain('role="img"');
});

it("advertises spelling hints only for close reference topics", async () => {
  const client = await connect();
  const tool = (await client.listTools()).tools.find((t) => t.name === "reference");
  expect(tool?.description).toContain("when close");
  for (const [topic, expected] of [
    ["zzzzz", { topic: "zzzzz" }],
    ["dooor", { topic: "dooor", did_you_mean: "door" }],
  ] as const) {
    expect((await call(client, "reference", { topics: [topic] })).unknown).toEqual([expected]);
  }
});

it("distinguishes formatter and link input limits from source failures", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  for (const [name, cap] of [
    ["fmt", 4],
    ["link", 1],
  ] as const) {
    const help = tools.find((t) => t.name === name)?.description;
    expect(help).toContain(`${cap} MiB`);
    expect(help).toContain("E_INPUT_TOO_LARGE");
    expect(help).toContain('"arguments"');
    const source = room + "#" + " ".repeat(cap * 1024 * 1024 - room.length);
    const out = await call(client, name, { source });
    expect(out).toMatchObject({
      ok: false,
      error_kind: "arguments",
      argument: "source",
      diagnostics: [{ code: "E_INPUT_TOO_LARGE" }],
    });
    for (const key of ["formatted", "parsed", "playground", "embed"]) expect(out).not.toHaveProperty(key);
  }
});

it("limits the promise of pages to SVG, text and Plan JSON", async () => {
  const client = await connect();
  const tool = (await client.listTools()).tools.find((t) => t.name === "compile");
  expect(tool?.description).toContain("SVG, TXT and JSON");
  expect(tool?.description).toContain("one image");
  expect(tool?.description).toContain("`levels`");
  expect(tool?.description).toContain("render warnings");
});

const hasRenderer = await import("@resvg/resvg-js").then(
  () => true,
  () => false,
);

it.runIf(hasRenderer)("tags PNG glyph warnings with the rendered storey", async () => {
  const client = await connect();
  const source = `plan "P" {
    level 0 { room id=a at (0,0) size 3000x3000 }
    level 1 { room id=b at (0,0) size 3000x3000 label "B🌲" }
  }`;
  const args = { source, format: "png", width: 512 };
  expect(await call(client, "compile", args)).toMatchObject({ levels: [0, 1], diagnostics: [] });
  const upper = await call(client, "compile", { ...args, level: 1 });
  expect(upper).toMatchObject({
    ok: true,
    diagnostics: [{ code: "W_GLYPH_UNSUPPORTED", level: 1, message: expect.stringMatching(/^Level 1: /) }],
  });
  const lower = source.replace("level 1", "level -1");
  expect(await call(client, "compile", { ...args, source: lower })).toMatchObject({
    levels: [-1, 0],
    diagnostics: [{ code: "W_GLYPH_UNSUPPORTED", level: -1 }],
  });
});

it("rejects empty room and field lists on the CLI after trimming and splitting", async () => {
  for (const [flag, value, valid] of [
    ["--room", ",", "a"],
    ["--select", " ", "rooms"],
  ] as const) {
    const describe = (names: string) => runArch(["describe", "-", flag, names, "--json"], { input: room });
    const empty = await describe(value);
    expect(empty.status).toBe(3);
    expect(empty.stderr).toContain(flag);
    const fixed = await describe(`, ${valid} ,`);
    expect(fixed.status).toBe(0);
    expect(JSON.parse(fixed.stdout).rooms).toMatchObject([{ id: "a" }]);
  }
});

it("refuses misspelled safeguards before editing or validating", async () => {
  const client = await connect();
  const args = { source: room, expected_hash: await sha256Hex(room), room: "a", old: "3000", set: "size.w=3200" };
  const typo = await call(client, "edit", { ...args, locks: ["a"] });
  expect(typo).toMatchObject({ ok: false, error_kind: "arguments", error: expect.stringContaining("`lock`") });
  expect(typo).not.toHaveProperty("source");
  expect(await call(client, "edit", { ...args, lock: ["a"] })).toMatchObject({ ok: false, reason: "lock-changed" });
  const source = 'plan "P" {}';
  expect(await call(client, "validate", { source, strcit: true })).toMatchObject({
    error_kind: "arguments",
    error: expect.stringContaining("`strict`"),
  });
  expect(await call(client, "validate", { source, strict: true })).toMatchObject({ ok: false, strict: true });
});

it("checks names on all listed tools, even in place of a required field", async () => {
  const client = await connect();
  const { tools } = await client.listTools();
  expect(tools).toHaveLength(18);
  for (const { name, inputSchema } of tools) {
    const field = name === "reference" ? "topics" : name === "explain" ? "code" : "source";
    expect(inputSchema.properties).toHaveProperty(field);
    const out = await call(client, name, { [field + "x"]: "unused" });
    expect(out, name).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: expect.stringContaining(`\`${field}\``),
    });
  }
});

it("bounds ignored names and still checks later keys without returning their values", async () => {
  const client = await connect();
  const extra = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`external_${i}`, "not for output"]));
  const args = { source: room, ["庭".repeat(60000)]: "not for output", ...extra };
  const out = await call(client, "validate", args);
  expect(out).toMatchObject({ ok: true, ignored_arguments_omitted: 2 });
  expect(out.ignored_arguments).toEqual(["庭".repeat(200) + "…", ...Object.keys(extra).slice(0, 19)]);
  expect(JSON.stringify(out)).not.toContain("not for output");
  expect(await call(client, "validate", { ...args, intents: { rooms: 99 } })).toMatchObject({
    ok: false,
    error_kind: "arguments",
    error: expect.stringContaining("`intent`"),
  });
});
