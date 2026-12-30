/** AF16: fix --refactor relative-room, its exact placement delta and refusal paths. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { relativeRoom, roomDiff, roomSummaryDifference } from "../src/cli/refactor-room.js";
import {
  buildManifest,
  compile,
  describe as summary,
  lint,
  parseRefactor,
  REFACTOR_FORMS,
  unifiedDiff,
} from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { sha256 } from "./helpers/digest.js";

const a = "  room id=a at (0,0) size 3000x3000";
const b = "  room id=b at (3000,0) size 2000x3000";
const pair = `${a}\n${b}`;
const shell = `  walls from rooms exterior 200 partition 100
  door on a.left at center width 900
  door between a and b at center width 900`;
const plan = (body: string) => `plan "房间 🏠" {\n${body}\n}\n`;
const good = plan(`${pair}\n${shell}`);
const pod = `  component pod() {\n${pair}\n  }\n`;
const fix = ["--refactor", "relative-room:b"];
const dir = mkdtempSync(join(tmpdir(), "archlang-relative-room-"));

/** Independent byte check: use the public APIs and JSON, including spans and field order. */
function check(before: string, after: string) {
  const original = compile(before);
  const twin = compile(after);
  expect(original.errors).toEqual([]);
  expect(twin.errors).toEqual([]);
  expect(twin.svg).toBe(original.svg);
  expect(JSON.stringify(twin.diagnostics)).toBe(JSON.stringify(original.diagnostics));
  expect(JSON.stringify(lint(after))).toBe(JSON.stringify(lint(before)));
  const expected = summary(before);
  expect(expected.freedom.rooms).toEqual({ total: 2, absolute: 2, relational: 0, strip: 0 });
  expect(expected.freedom.elements[1]).toEqual({ id: "b", kind: "room", placement: "absolute" });
  expected.freedom.rooms.absolute = 1;
  expected.freedom.rooms.relational = 1;
  expected.freedom.elements[1]!.placement = "relational";
  expect(JSON.stringify(summary(after))).toBe(JSON.stringify(expected));
  expect(summary(after, { facts: ["provenance"] }).provenance?.hints).toBeUndefined();
}

describe("fix --refactor relative-room", () => {
  it("previews and writes one clause, preserving BOM, CRLF, comments, blank lines and duplicate labels", async () => {
    const source =
      "\ufeff" + plan(`${a} label "厅"\n\n  # at (3000,0)\n${b} label "厅"  # 中文\n${shell}`).replaceAll("\n", "\r\n");
    const file = join(dir, "two.arch");
    writeFileSync(file, source);
    const preview = await runArch(["fix", file, ...fix, "--dry-run", "--json"]);
    expect(preview.status).toBe(0);
    const dry = JSON.parse(preview.stdout);
    expect(dry).toMatchObject({ ok: true, wrote: false, kind: "relative-room", name: "b", replaced: 1, pages: 1 });
    expect(dry.diff).toContain("@@ -2,7 +2,7 @@");
    expect(dry.diff).toContain('+  room id=b right-of a align top size 2000x3000 label "厅"  # 中文\r\n');
    expect(readFileSync(file, "utf8")).toBe(source);
    const write = await runArch(["fix", file, ...fix, "--expected-hash", dry.source_hash, "--backup", "--json"]);
    expect(write.status).toBe(0);
    expect(JSON.parse(write.stdout)).toMatchObject({ wrote: true, written_hash: dry.output_hash, diff: dry.diff });
    const after = readFileSync(file, "utf8");
    expect(after).toBe(source.replace("id=b at (3000,0)", "id=b right-of a align top"));
    expect(dry.diff).toBe(unifiedDiff(source, after, `a/${file}`, `b/${file}`));
    expect(readFileSync(`${file}.bak`, "utf8")).toBe(source);
    check(source, after);
    expect((await runArch(["fix", file, ...fix, "--expected-hash", dry.source_hash])).status).toBe(4);
    expect((await runArch(["fix", file, ...fix])).status).toBe(2);
    expect(readFileSync(file, "utf8")).toBe(after);
  });

  it.each([
    ["(3000,0)", "2000x3000", "right-of a align top"],
    ["(3000,500)", "2000x2000", "right-of a align middle"],
    ["(-2000,0)", "2000x3000", "left-of a align top"],
    ["(0,3000)", "3000x2000", "below a align left"],
    ["(0,-2000)", "3000x2000", "above a align left"],
  ])("uses the exact clause for %s and keeps an empty label", async (at, size, relation) => {
    const walls = relation.startsWith("left-of") ? shell.replace("a.left", "a.right") : shell;
    const source = plan(`${a}\n  room id=b at ${at} size ${size} label ""\n${walls}`);
    const r = await runArch(["fix", "-", ...fix], { input: source });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(source.replace(`at ${at}`, relation));
    expect(r.stderr).toContain("describe().freedom");
    check(source, r.stdout);
  });

  it.each([
    ["one mm gap", pair.replace("3000,0", "3001,0"), "b", "no-place"],
    ["one mm overlap", pair.replace("3000,0", "2999,0"), "b", "no-place"],
    ["two references", `${a}\n  room id=c at (3000,-2000) size 2000x2000\n${b}`, "b", "ambiguous-occurrences"],
    ["component", `${pod}  pod()`, "b", "not-top-level"],
    ["let", `  let x = 3000\n${pair.replace("3000,0", "x,0")}`, "b", "unsupported-shape"],
    ["expression", pair.replace("3000,0", "1500 + 1500,0"), "b", "unsupported-shape"],
    ["levels", `  level 0 {\n${pair}\n  }\n  level 1 {\n${pair}\n  }`, "b", "unsupported-shape"],
    ["rotated place", `${pod}  place pod() as wing at (0,0) rotate 90`, "wing.b", "not-top-level"],
    [
      "mirrored copy",
      `${pod}  place pod() as w at (0,0) mirror x\n  place pod() as e at (9000,0)`,
      "w.b",
      "not-top-level",
    ],
    ["loop", `${a}\n  for i in 0..1 {\n${b}\n  }`, "b", "not-top-level"],
    ["comment", pair.replace("3000,0", "3000, # keep me\n    0"), "b", "comment-inside"],
    ["polygon", `  room id=a polygon (0,0) (3000,0) (3000,1500) (3000,3000) (0,3000)\n${b}`, "b", "no-place"],
    ["forward reference", `${b}\n${a}`, "b", "no-place"],
    ["unknown id", pair, "missing", "unknown-name"],
  ])("refuses %s before the proof and writes nothing", async (_case, body, id, reason) => {
    const source = plan(body);
    expect(compile(source).errors).toEqual([]);
    const r = await runArch(["fix", "-", "--refactor", `relative-room:${id}`, "--json"], { input: source });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, wrote: false, reason, message: expect.any(String) });
  });

  it("refuses even when only a lint span moved and creates no backup or output", async () => {
    const file = join(dir, "span.arch");
    const source = plan(pair);
    writeFileSync(file, source);
    const after = source.replace("at (3000,0)", "right-of a align top");
    expect(compile(after).svg).toBe(compile(source).svg);
    expect(lint(after)).not.toEqual(lint(source));
    const r = await runArch(["fix", file, ...fix, "--backup", "--json"]);
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({
      wrote: false,
      reason: "output-differs",
      difference: { surface: "lint", path: expect.stringContaining(".span.") },
    });
    expect(readFileSync(file, "utf8")).toBe(source);
    expect(existsSync(`${file}.bak`)).toBe(false);
    const out = join(dir, "absent.arch");
    expect((await runArch(["fix", file, ...fix, "-o", out])).stderr).toContain("lint differs at");
    expect(existsSync(out)).toBe(false);
  });

  it("refuses a shifted describe diagnostic even when the three freedom changes are correct", async () => {
    const input = readFileSync("test/fixtures/zones-wings.arch", "utf8");
    const r = await runArch(["fix", "-", "--refactor", "relative-room:gal_a", "--json"], { input });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({
      reason: "output-differs",
      wrote: false,
      difference: { surface: "describe", path: expect.stringContaining(".diagnostics[0].span.") },
    });
  });

  it("accepts the same warning when neither span moves", () => {
    const source = plan(pair.replace("3000,0", "3000,         0"));
    expect(lint(source).length).toBeGreaterThan(0);
    const r = relativeRoom(source, "b");
    if (!r.ok) throw new Error(r.message);
    check(source, r.source);
  });

  it.each([
    ["strip member", "strip right at (3000,-2000) gap 0 height 2000 { room id=c size 2000 }"],
    ["polygon", "room id=c polygon (3000,-2000) (5000,-2000) (5000,0) (4100,0) (3000,0)"],
  ])("counts only provenance references even when a %s is also exact", (_kind, other) => {
    // Same-length replacement isolates the choice of reference from the lint span guard.
    const clause = "at (3000,         0)";
    const source = plan(`${a}\n  ${other}\n${b.replace("at (3000,0)", clause)}`);
    const alternative = compile(source.replace(clause, "below c align left"));
    expect(alternative.errors).toEqual([]);
    expect(alternative.svg).toBe(compile(source).svg);
    const r = relativeRoom(source, "b");
    if (!r.ok) throw new Error(r.message);
    expect(r.source).toBe(source.replace(clause, "right-of a align top"));
    expect(relativeRoom(source.replace(`${a}\n`, ""), "b")).toMatchObject({ ok: false, reason: "no-place" });
  });

  it("never treats an earlier room that depends on the target as a second reference", () => {
    const body = `${a}\n  room id=c right-of b size 2000x3000\n${b.replace("3000,0", "3000,         0")}`;
    const source = plan(body);
    const r = relativeRoom(source, "b");
    if (!r.ok) throw new Error(r.message);
    expect(r.source).toBe(source.replace("at (3000,         0)", "right-of a align top"));
    expect(summary(r.source).freedom.rooms).toEqual({ total: 3, absolute: 1, relational: 2, strip: 0 });
    expect(JSON.stringify(lint(r.source))).toBe(JSON.stringify(lint(source)));
  });

  it("reports invalid-text for a relative-room preview with undecodable bytes", async () => {
    const file = join(dir, "preview.arch");
    const bytes = Buffer.concat([Buffer.from(good), Buffer.from([35, 255])]);
    writeFileSync(file, bytes);
    const output = join(dir, "preview-output.arch");
    const write = await runArch(["fix", file, ...fix, "--json"]);
    expect(write.status).toBe(2);
    expect(readFileSync(file)).toEqual(bytes);
    for (const flags of [["--dry-run"], ["--dry-run", "-o", output]]) {
      const r = await runArch(["fix", file, ...fix, ...flags, "--json"]);
      expect(r.status).toBe(2);
      const preview = JSON.parse(r.stdout);
      expect(preview).toEqual(JSON.parse(write.stdout));
      expect(preview).toMatchObject({
        ok: false,
        wrote: false,
        reason: "invalid-text",
        error: expect.stringContaining("UTF-8"),
        refactor: "relative-room:b",
        lossless: false,
        error_kind: "source",
        message: expect.stringContaining("UTF-8"),
        source_hash: sha256(bytes),
      });
      expect(readFileSync(file)).toEqual(bytes);
      expect(existsSync(output)).toBe(false);
    }

    const stream = await runArch(["fix", file, ...fix, "-o", "-"]);
    expect(stream.status).toBe(2);
    expect(stream.stdout).toBe("");
    expect(stream.stderr).toContain("invalid-text");
    const conflict = await runArch(["fix", file, ...fix, "-o", "-", "--json"]);
    expect(conflict.status).toBe(3);
    expect(conflict.stderr).toContain("conflicts with --json");
    expect(readFileSync(file)).toEqual(bytes);
  });

  it("keeps the original bytes when the file is not valid UTF-8", async () => {
    const file = join(dir, "invalid.arch");
    const bytes = Buffer.concat([Buffer.from(good), Buffer.from([35, 255])]);
    writeFileSync(file, bytes);
    const r = await runArch(["fix", file, ...fix, "--json"]);
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ wrote: false, message: expect.stringContaining("UTF-8") });
    expect(readFileSync(file)).toEqual(bytes);
  });

  it("requires each transition and compares the entire remaining freedom report and summary", () => {
    const before = summary(good);
    const after = summary(good.replace("at (3000,0)", "right-of a align top"));
    expect(roomSummaryDifference(before, after, "b")).toBeUndefined();
    expect(roomSummaryDifference(before, after, "a")).toBeDefined();
    expect(roomSummaryDifference(after, before, "b")).toBeDefined();
    expect(roomSummaryDifference(before, before, "b")).toBeDefined();
    for (const field of ["absolute", "relational", "total", "strip"] as const) {
      const changed = structuredClone(after);
      changed.freedom.rooms[field]++;
      expect(roomSummaryDifference(before, changed, "b")?.path).toBe(`.freedom.rooms.${field}`);
    }
    const changed = structuredClone(after);
    changed.freedom.elements[1]!.placement = "absolute";
    expect(roomSummaryDifference(before, changed, "b")?.path).toBe(".freedom.elements[1].placement");
    changed.freedom.elements[1]!.placement = "relational";
    changed.freedom.openings.total++;
    expect(roomSummaryDifference(before, changed, "b")?.path).toBe(".freedom.openings.total");
    changed.freedom.openings.total--;
    changed.rooms[0]!.label = "changed";
    expect(roomSummaryDifference(before, changed, "b")?.path).toContain(".rooms[0]");
  });

  it("names the form in help, rejects malformed requests and refuses incompatible flags", async () => {
    const command = buildManifest("9.9.9").commands.find((c) => c.name === "fix")!;
    const help = command.flags.find((f) => f.flag === "--refactor")!.description;
    expect(help).toContain("relative-room:<id>");
    expect(help).toContain("instead of applying fixes");
    expect(help).toContain("keeps the plan the same");
    expect(help).toContain("Only `relative-room`");
    expect(help).toContain("eligible for a provenance hint");
    for (const spec of ["relative-room", "relative-room:", "relative-room:b@all", "relative-room:b:a"])
      expect((await runArch(["fix", "-", "--refactor", spec], { input: good })).status).toBe(3);
    for (const flag of ["--unsafe", "--force", "--backup", "extra.arch"])
      expect((await runArch(["fix", "-", ...fix, flag], { input: good })).status).toBe(3);
  });

  it("lists all CLI forms in usage errors without adding a library form", async () => {
    for (const spec of ["relative-rooms:b", "rename:a", "inline-let:", "extract-let:WALL"]) {
      const r = await runArch(["fix", "-", "--refactor", spec], { input: good });
      expect(r.status).toBe(3);
      for (const form of [...REFACTOR_FORMS, "relative-room:<id>"]) expect(r.stderr).toContain(form);
    }
    expect(parseRefactor("relative-room:b")).toHaveProperty("error");
    expect(parseRefactor("rename:a")).toEqual({ error: expect.not.stringContaining("relative-room") });
  });

  it("only reports a write when it emits the plan or writes a file", async () => {
    const data = await runArch(["fix", "-", ...fix, "--json"], { input: good });
    expect(data.status).toBe(0);
    expect(JSON.parse(data.stdout)).toMatchObject({ wrote: false, diff: expect.stringContaining("right-of a") });
    const file = join(dir, "copy.arch");
    const saved = await runArch(["fix", "-", ...fix, "--json", "-o", file], { input: good });
    expect(saved.status).toBe(0);
    expect(JSON.parse(saved.stdout)).toMatchObject({ wrote: true, target: file });
    expect(readFileSync(file, "utf8")).toBe(good.replace("at (3000,0)", "right-of a align top"));
  });

  it.each(["", "\n", "\n\n", "\n\n\n", "one\ntwo\nthree\nfour\n"])(
    "clips the three lines of patch context at either file boundary with prefix %j",
    (prefix) => {
      for (const suffix of ["", "end\n", "1\n2\n", "1\n2\n3\n4\n"]) {
        const input = prefix + "old\n" + suffix;
        const edit = { start: prefix.length, end: prefix.length + 3, text: "new" };
        expect(roomDiff(input, edit, "a/x", "b/x")).toBe(unifiedDiff(input, prefix + "new\n" + suffix, "a/x", "b/x"));
      }
    },
  );

  it("shows both sides of a CR-only room edit as a single unified diff line", async () => {
    const source = good.replaceAll("\n", "\r");
    const after = source.replace("id=b at (3000,0)", "id=b right-of a align top");
    const file = join(dir, "cr.arch");
    writeFileSync(file, source);
    const preview = await runArch(["fix", file, ...fix, "--dry-run", "--json"]);
    expect(preview.status).toBe(0);
    const { diff } = JSON.parse(preview.stdout);
    const marker = "\n\\ No newline at end of file\n";
    expect(diff).toContain("-" + source + marker + "+" + after + marker);
    expect(diff).toBe(unifiedDiff(source, after, "a/" + file, "b/" + file));
    expect(readFileSync(file, "utf8")).toBe(source);
  });

  it("marks an unterminated final line both as context and as the edit", () => {
    const edit = { start: 0, end: 3, text: "new" };
    const marker = "\\ No newline at end of file\n";
    expect(roomDiff("old\nend", edit, "a/x", "b/x")).toBe(
      `--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-old\n+new\n end\n${marker}`,
    );
    expect(roomDiff("old", edit, "a/x", "b/x")).toBe(
      `--- a/x\n+++ b/x\n@@ -1,1 +1,1 @@\n-old\n${marker}+new\n${marker}`,
    );
  });

  it("keeps a long unchanged prefix and suffix out of the diff", async () => {
    const input = "\n".repeat(10_000) + good.replace(shell, "\n".repeat(10_000) + shell);
    const r = await runArch(["fix", "-", ...fix, "--dry-run", "--json"], { input });
    expect(r.status).toBe(0);
    const { diff } = JSON.parse(r.stdout);
    expect(diff).toContain("@@ -10000,7 +10000,7 @@");
    expect(diff).toBe(
      `--- a/stdin\n+++ b/stdout\n@@ -10000,7 +10000,7 @@\n \n plan "房间 🏠" {\n ${a}\n-${b}\n+${b.replace("at (3000,0)", "right-of a align top")}\n \n \n \n`,
    );
    expect(diff.length).toBeLessThan(300);
  });

  describe("allows only the three required changes on shipped examples", () => {
    // Small single-storey plans with both successful edits and ambiguous references.
    const plans = ["accessible", "themed", "two-bed", "studio", "materials", "museum-wing", "sheet-notes"];
    let accepted = 0;
    let ambiguous = 0;
    it.each(plans)("checks every absolute room in %s", (example) => {
      const source = readFileSync(`examples/${example}.arch`, "utf8");
      const original = compile(source);
      expect(original.errors, example).toEqual([]);
      const before = summary(source);
      const warnings = JSON.stringify(lint(source));
      const targets = before.freedom.elements.filter((e) => e.kind === "room" && e.placement === "absolute");
      expect(targets.length, example).toBeGreaterThan(0);
      for (const { id } of targets) {
        const key = `${example}/${id}`;
        const r = relativeRoom(source, id);
        if (!r.ok) {
          expect(["no-place", "ambiguous-occurrences"], key).toContain(r.reason);
          if (r.reason === "ambiguous-occurrences") ambiguous++;
          continue;
        }
        expect(r.source, key).not.toBe(source);
        const twin = compile(r.source);
        expect(twin.errors, key).toEqual([]);
        expect(twin.svg, key).toBe(original.svg);
        expect(JSON.stringify(twin.diagnostics), key).toBe(JSON.stringify(original.diagnostics));
        expect(JSON.stringify(lint(r.source)), key).toBe(warnings);
        // Undo the exact three transitions on the result, then compare the complete default JSON.
        const after = structuredClone(summary(r.source));
        const target = after.freedom.elements.find((e) => e.kind === "room" && e.id === id)!;
        expect(target.placement, key).toBe("relational");
        target.placement = "absolute";
        after.freedom.rooms.absolute++;
        after.freedom.rooms.relational--;
        expect(JSON.stringify(after), key).toBe(JSON.stringify(before));
        accepted++;
      }
    });

    it("covers both accepted edits and ambiguous references across the examples", () => {
      expect(accepted).toBeGreaterThanOrEqual(10);
      expect(ambiguous).toBeGreaterThanOrEqual(4);
    });
  });
});
