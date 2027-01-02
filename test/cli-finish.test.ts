/** arch finish — the write boundary; arch finish — exit codes; arch finish — a plan with `level` blocks. */

import { mkTmp } from "./helpers/tmp.js";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";

/**
 * `arch finish` at the process boundary. It follows `arch fix`'s write conventions
 * (`test/cli-fix-backup.test.ts`): in place by default, a unified diff on stderr,
 * `--dry-run` writes nothing, `--backup` keeps the original, `-o` redirects, exit 0 / 2 / 3.
 * What `finish()` decides is pinned in `test/finish.test.ts` and the other `test/finish-*.test.ts`
 * files; this file pins the plumbing.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}
function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

const BARE = `plan "Bare" {
  units mm
  north up
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Room" uses living
  door id=d on w at 60% width 900 swing in
  window id=win on w at 10% width 1500
}
`;

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkTmp("arch-finish-");
  file = join(dir, "bare.arch");
  writeFileSync(file, BARE, "utf8");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("arch finish — the write boundary", () => {
  it.each([
    ["empty", 'plan "P" {   }\n', "\n", true],
    ["one line", 'plan "P" { room at (0,0) size 4000x4000 }', "\n", true],
    ["inline", 'plan "P" {\n  room at (0,0) size 4000x4000   }\n', "\n", true],
    ["indented", 'plan "家" {\n  room at (0,0) size 4000x4000\n    }\n', "\n", false],
    ["CRLF", 'plan "P" {\r\n  room at (0,0) size 4000x4000\r\n\t}\r\n', "\r\n", false],
  ] as const)("replays sheet insertions byte for byte (%s)", async (_, source, eol, inline) => {
    writeFileSync(file, source);
    const result = await run(["finish", file, "--only", "sheet", "--json"]);
    expect(result.status).toBe(0);
    const { changes, source: output } = JSON.parse(result.stdout);
    expect(changes.at(-1)).toMatchObject({ statement: "title" });
    // The log gives statements without indentation or line breaks. These plans
    // use two spaces and the settings and title appear in source order.
    const inlineRoom = source.includes("{ room");
    let replay: string = source;
    let shift = 0;
    for (const [i, { statement, span, text }] of changes.entries()) {
      expect(span.end).toBe(span.start);
      const title = statement === "title";
      // The inline room keeps its original space. The last setting supplies the other one.
      const beforeRoom = inlineRoom && changes[i + 1]?.statement === "title" ? `${eol} ` : "";
      const bytes = `${title && !inline ? "" : eol}  ${text}${title ? eol : beforeRoom}`;
      const at = span.start + shift;
      replay = replay.slice(0, at) + bytes + replay.slice(at);
      shift += bytes.length;
    }
    expect(replay).toBe(output);
    expect(readFileSync(file)).toEqual(Buffer.from(replay));
  });

  it.each(["\n", "\r\n", "\r"])("keeps the adjacent comment block with scale on %j lines", async (eol) => {
    const header = ['plan "P" {', "  # General note", "  "].join(eol) + eol;
    const scale = ["  # Keep this scale", "\t# 打印", "\tscale 1:50"].join(eol);
    const source = header + scale + eol + "  room at (0,0) size 4000x4000" + eol + "}" + eol;
    writeFileSync(file, source);
    const result = await run(["finish", file, "--only", "sheet", "--json"]);
    expect(result.status).toBe(0);
    const { changes, source: output } = JSON.parse(result.stdout);
    expect(changes[0]).toMatchObject({
      statement: "paper",
      span: { start: header.length, end: header.length },
    });
    expect(output.startsWith(header + "\tpaper A4 landscape" + eol + scale + eol)).toBe(true);
    expect(readFileSync(file)).toEqual(Buffer.from(output));
  });

  it("rewrites the input in place, prints the diff and the change log on stderr, exits 0", async () => {
    const r = await run(["finish", file]);
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("");
    const out = readFileSync(file, "utf8");
    expect(out).toContain("  paper A4 landscape\n  scale 1:50\n  dims auto all\n  schedule rooms\n  legend\n");
    expect(out).toContain(`  title { project "Bare" }\n}\n`);
    expect(r.stderr).toContain("+  paper A4 landscape");
    expect(r.stderr).toContain("added scale 1:50");
    expect(existsSync(`${file}.bak`)).toBe(false);

    // …and a second run is a no-op that says so.
    const again = await run(["finish", file]);
    expect(again.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(out);
    expect(again.stderr).toContain("(no changes)");
  }, 60000);

  it("`--dry-run` writes nothing and still shows the diff", async () => {
    const r = await run(["finish", file, "--dry-run"]);
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(BARE);
    expect(r.stderr).toContain("+  legend");
    expect(r.stderr).toContain("(dry run — nothing written)");
  }, 30000);

  it("`--dry-run --json` is the same preview as data", async () => {
    const r = await run(["finish", file, "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j).toMatchObject({ ok: true, changed: true, wrote: false, target: file, unresolved: [] });
    const sheet = j.changes.filter((c: { stage: string }) => c.stage === "sheet");
    expect(j.changes.length).toBeGreaterThan(sheet.length);
    expect(sheet.map((c: { statement: string }) => c.statement)).toEqual([
      "paper",
      "scale",
      "dims",
      "schedule",
      "legend",
      "title",
    ]);
    expect(j.diff).toContain("+  schedule rooms");
    expect(j.source).toContain("paper A4 landscape");
    expect(readFileSync(file, "utf8")).toBe(BARE);
  }, 30000);

  it("`--backup` keeps the original bytes in <file>.bak", async () => {
    const r = await run(["finish", file, "--backup", "--json"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ wrote: true, backup: `${file}.bak` });
    expect(readFileSync(`${file}.bak`, "utf8")).toBe(BARE);
    expect(readFileSync(file, "utf8")).not.toBe(BARE);
  }, 30000);

  it("`-o` writes the finished source elsewhere and leaves the input untouched", async () => {
    const out = join(dir, "issued.arch");
    const r = await run(["finish", file, "-o", out]);
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(BARE);
    expect(readFileSync(out, "utf8")).toContain("schedule rooms");
  }, 30000);

  it("stdin streams the finished source to stdout", async () => {
    const r = await run(["finish", "-"], BARE);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`title { project "Bare" }`);
    expect(r.stdout.startsWith(`plan "Bare" {`)).toBe(true);
  }, 30000);

  it("`--reissue` replaces a paper the drawing does not fit", async () => {
    const tight = BARE.replace("  north up\n", "  paper A4\n  scale 1:10\n  north up\n");
    writeFileSync(file, tight, "utf8");
    const kept = JSON.parse((await run(["finish", file, "--only", "sheet", "--dry-run", "--json"])).stdout);
    expect(kept.changed).toBe(false);
    expect(kept.unresolved[0].reason).toContain("--reissue");
    const r = JSON.parse((await run(["finish", file, "--reissue", "--json"])).stdout);
    expect(
      r.changes.some((c: { kind: string; statement: string }) => c.kind === "replaced" && c.statement === "paper"),
    ).toBe(true);
    expect(readFileSync(file, "utf8")).toContain("scale 1:10");
  }, 60000);
});

describe("arch finish — exit codes", () => {
  it("a plan that does not compile is left untouched and exits 2", async () => {
    const broken = `plan "X" {\n  units mm\n  room at (0,0) size\n}\n`;
    writeFileSync(file, broken, "utf8");
    const r = await run(["finish", file, "--json"]);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j).toMatchObject({ ok: false, changed: false, wrote: false, changes: [] });
    expect(j.diagnostics.length).toBeGreaterThan(0);
    expect(readFileSync(file, "utf8")).toBe(broken);
  }, 30000);

  it("a room left empty for its use writes nothing, exits 0, and is named in the JSON and on stderr", async () => {
    const hall = BARE.replace('label "Room" uses living', 'label "Hall" uses hall');
    writeFileSync(file, hall, "utf8");
    const note =
      '"r" is outside the furnish table and was left empty — its use `hall` has no row there; add furniture yourself only if it should hold some';

    const dry = await run(["finish", file, "--only", "furnish", "--dry-run", "--json"]);
    expect(dry.status).toBe(0);
    const j = JSON.parse(dry.stdout);
    expect(j).toMatchObject({ ok: true, changed: false, changes: [], wrote: false, source: hall });
    expect(j.diff).toBeUndefined();
    expect(j.unresolved).toEqual([
      expect.objectContaining({ stage: "furnish", room: "r", scope: "outside-table", reason: note }),
    ]);

    const human = await run(["finish", file, "--only", "furnish"]);
    expect(human.status).toBe(0);
    expect(human.stderr).toContain(`⚠ ${note}`);
    expect(human.stderr).toContain("(no changes)");
    expect(readFileSync(file, "utf8")).toBe(hall);
  }, 30000);

  it("`--only furnish` runs the furnish stage and writes no sheet statement", async () => {
    const r = await run(["finish", file, "--only", "furnish", "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.changed).toBe(true);
    expect(j.changes.every((c: { stage: string; statement: string }) => c.stage === "furnish")).toBe(true);
    expect(j.diff).toContain("+  furniture sofa in r anchor");
    expect(j.source).not.toContain("paper");
    expect(readFileSync(file, "utf8")).toBe(BARE);
  }, 30000);

  it("an unknown stage is a usage error with a did-you-mean", async () => {
    const r = await run(["finish", file, "--only", "shet"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(`did you mean "sheet"?`);
  }, 30000);

  it("`--only sheet` runs the sheet stage", async () => {
    const r = await run(["finish", file, "--only", "sheet", "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).changed).toBe(true);
  }, 30000);

  it("a missing input and an undeclared flag are usage errors", async () => {
    expect((await run(["finish"])).status).toBe(3);
    const r = await run(["finish", file, "--unsafe"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(`unknown flag "--unsafe"`);
  }, 30000);

  it("an unreadable input is an IO error (exit 1)", async () => {
    expect((await run(["finish", join(dir, "nope.arch")])).status).toBe(1);
  }, 30000);
});

describe("arch finish — a plan with `level` blocks", () => {
  const LEVELS = `plan "Two storeys" {
  units mm
  level 0 "Ground" {
    room id=r at (0,0) size 5000x4000 label "Living" uses living
    walls from rooms exterior 300 partition 100
    door on r.bottom at 2500 from start width 1000 swing into r
    window on r.top width 2000
  }
  level 1 "Upper" {
    room id=r at (0,0) size 5000x4000 label "Bedroom" uses bedroom
    walls from rooms exterior 300 partition 100
    window on r.top width 1500
  }
}
`;
  beforeEach(() => writeFileSync(file, LEVELS, "utf8"));

  it("`--only furnish --dry-run --json`: the same keys, each change with its `level`, nothing written", async () => {
    const r = await run(["finish", file, "--only", "furnish", "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(LEVELS);
    const out = JSON.parse(r.stdout);
    // `source_hash` (the input as read) and `output_hash` (the returned `source`) are the declared
    // revision fields of `--expected-hash` (card CR5, src/cli/source-hash.ts); a dry run writes
    // nothing, so there is no `written_hash`.
    expect(Object.keys(out).sort()).toEqual(
      [
        "changed",
        "changes",
        "diff",
        "ok",
        "output_hash",
        "source",
        "source_hash",
        "target",
        "unresolved",
        "wrote",
      ].sort(),
    );
    expect(out.ok).toBe(true);
    expect(out.changed).toBe(true);
    expect(out.wrote).toBe(false);
    expect(out.changes.map((c: { room: string; level: number }) => [c.room, c.level])).toEqual([
      ["r", 0],
      ["r", 1],
      ["r", 1],
    ]);
    expect(Object.keys(out.changes[0]).sort()).toEqual(
      ["kind", "level", "reason", "room", "span", "stage", "statement", "text"].sort(),
    );
    expect(out.changes[0].reason).toBe(`"r" (living, level 0) held no furniture`);
    expect(out.unresolved).toEqual([]);
  }, 30000);

  it("rewrites the file with each storey's pieces in its own block, and a second run says no changes", async () => {
    const r = await run(["finish", file, "--only", "furnish"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("+    furniture sofa in r anchor");
    const out = readFileSync(file, "utf8");
    expect(out.indexOf("furniture sofa")).toBeLessThan(out.indexOf(`level 1 "Upper"`));
    expect(out.indexOf("furniture bed")).toBeGreaterThan(out.indexOf(`level 1 "Upper"`));
    const again = await run(["finish", file, "--only", "furnish"]);
    expect(again.status).toBe(0);
    expect(readFileSync(file, "utf8")).toBe(out);
    expect(again.stderr).toContain("(no changes)");
  }, 60000);

  it("a human run names the storey of a room it left alone", async () => {
    writeFileSync(file, LEVELS.replace(`label "Bedroom" uses bedroom`, `label "Store" uses storage`), "utf8");
    const r = await run(["finish", file, "--only", "furnish", "--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain(`"r" (level 1) is outside the furnish table`);
  }, 30000);
});

describe("finish: a note about a room of an imported file (RM9.964 F5)", () => {
  const unit = "component box() { room id=r at (0,0) size 4000x4000 }";

  it("gives no span, which would be read in the file being edited", async () => {
    const source = 'plan "P" { import "lib.arch": box box() }\n';
    writeFileSync(join(dir, "lib.arch"), `plan "L" { ${unit} }\n`, "utf8");
    writeFileSync(file, source, "utf8");
    const r = await run(["finish", file, "--only", "furnish", "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    const notes = JSON.parse(r.stdout).unresolved.filter((n: { room?: string }) => n.room === "r");
    expect(notes).toHaveLength(1);
    expect(notes[0]).not.toHaveProperty("span");
  });

  it("keeps the span of the same room written here", async () => {
    const source = `plan "P" { ${unit} box() }\n`;
    writeFileSync(file, source, "utf8");
    const r = await run(["finish", file, "--only", "furnish", "--dry-run", "--json"]);
    const [note] = JSON.parse(r.stdout).unresolved.filter((n: { room?: string }) => n.room === "r");
    expect(source.slice(note.span.start, note.span.end)).toBe("room id=r at (0,0) size 4000x4000");
  });
});
