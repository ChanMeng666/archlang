// Characterization checks. The plans are the exact code blocks in REPORT.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, describe, lint, resolvePlan } from "../dist/index.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const report = readFileSync(join(root, "REPORT.md"), "utf8");
const cases = new Map();
for (const section of report.split(/^### /m).slice(1)) {
  const id = section.split(".")[0];
  const blocks = [...section.matchAll(/^```arch\n([\s\S]*?)^```$/gm)].map((m) => m[1]);
  cases.set(id, blocks);
}
const choice = process.argv[2];
if (choice && !cases.has(choice)) throw Error("Use one of " + [...cases.keys()].join(", "));

function reproduce(id, [src, lib]) {
  const cwd = mkdtempSync(join(root, "report", ".case-"));
  try {
    const path = join(cwd, "p.arch");
    const save = (s) => writeFileSync(path, s);
    const disk = () => readFileSync(path, "utf8");
    if (lib) writeFileSync(join(cwd, "lib.arch"), lib);
    const world = { read: (p) => (p === "lib.arch" ? lib : null), now: () => new Date(0) };
    const codes = (s) => {
      const c = compile(s, { world, noCache: true });
      assert.deepEqual(c.errors, []);
      return [...c.diagnostics, ...lint(s, { world })].map((d) => d.code);
    };
    const run = (args, input = "", expected = 0) => {
      const r = spawnSync(process.execPath, [join(root, "dist", "cli.js"), ...args.split(" ")], {
        cwd,
        input,
        encoding: "utf8",
      });
      assert.equal(r.status, expected, args + "\n" + r.stderr + "\n" + r.stdout.slice(0, 200));
      return r;
    };
    const cli = (args, input = "", expected = 0) => {
      const j = JSON.parse(run(args + " --json", input, expected).stdout);
      if (j.wrote && j.target !== "-" && j.source) assert.equal(disk(), j.source);
      codes(disk());
      return j;
    };
    const data = (s) => resolvePlan(s, { world }).ir.elements;
    const keeps = (s) => describe(s, { world }).keeps.map((k) => k.holds);
    save(src);
    codes(src);
    switch (id) {
      case "F1": {
        const before = keeps(src),
          r = cli("fix p.arch"),
          after = keeps(disk());
        assert.deepEqual(
          [before, after],
          [
            [true, false],
            [false, true],
          ],
        );
        assert.equal(r.applied.length, 2);
        assert.ok(r.ok && r.wrote);
        assert.deepEqual(r.unresolved, []);
        const control = src.replace("  keep offset b from w 0\n", "");
        save(control);
        const rollback = cli("fix p.arch");
        assert.match(rollback.stopReason, /hard keep/);
        assert.equal(disk(), control);
        return { before, after, control: rollback.stopReason };
      }
      case "F2": {
        const before = keeps(src),
          r = cli("transform p.arch --scale 0.4"),
          after = keeps(disk());
        assert.deepEqual([before, after], [[true], [false]]);
        assert.ok(r.ok && r.wrote);
        assert.ok(codes(disk()).includes("W_KEEP_VIOLATED"));
        const { broke, added, removed } = r.impact.keeps;
        assert.deepEqual([broke.length, added.length, removed.length], [0, 1, 1]);
        assert.deepEqual(r.impact.diagnostics.broke, []);
        return { before, after, added: added[0].keep, residual: describe(disk()).keeps[0].residual_mm };
      }
      case "F3": {
        function gap(s) {
          const [a, b] = describe(s).rooms.map((r) => r.bbox);
          assert.equal(a.y, b.y);
          assert.equal(a.h, b.h);
          return Number((b.x - (a.x + a.w)).toFixed(3));
        }
        const before = gap(src),
          r = cli("transform p.arch --scale 0.5"),
          after = gap(disk());
        assert.ok(r.ok && r.wrote);
        assert.deepEqual([before, after], [0.1, -0.4]);
        save(src.replace("6000x6000", "6000x5000"));
        const control = cli("transform p.arch --scale 0.5", "", 2);
        assert.equal(control.reason, "new-overlap");
        return { before, after, control: control.reason };
      }
      case "F4": {
        function ends(s) {
          const d = data(s).find((e) => e.kind === "dim");
          return [d.from.x, d.to.x];
        }
        const cmd = "transform p.arch --scale 2 --dry-run";
        const r = cli(cmd),
          before = ends(src),
          after = ends(r.source);
        assert.deepEqual(
          [before, after],
          [
            [-100, 4100],
            [-100, 8100],
          ],
        );
        assert.equal(r.geometry.max_error_mm, 0);
        assert.match(run(cmd).stderr, /every coordinate within 0 mm/);
        const control = src.replace("dim faces", "dim # face note\n    faces");
        save(control);
        assert.deepEqual(ends(control), before);
        const other = cli(cmd, "", 2);
        assert.deepEqual([other.reason, other.off_mm], ["not-uniform", 100]);
        return { before, after, reported: r.geometry.max_error_mm, withComment: other.off_mm };
      }
      case "F5": {
        const r = cli("finish p.arch --only furnish");
        const note = r.unresolved.find((x) => x.room === "r");
        assert.equal(disk(), src);
        const { start, end } = note.span;
        assert.ok(end > src.length && !note.file);
        const target = lib.slice(start, end);
        assert.equal(target, "room id=r at (0,0) size 4000x4000");
        assert.equal(readFileSync(join(cwd, "lib.arch"), "utf8"), lib);
        return { entryLength: src.length, span: note.span, target };
      }
      case "F6": {
        const r = cli("finish p.arch --only sheet");
        const lines = r.source.split("\n").slice(1, 4);
        assert.deepEqual(lines, ["  # Keep this scale for printing", "  paper A4 landscape", "  scale 1:50"]);
        return { lines };
      }
      case "F7": {
        const r = cli("finish p.arch --only sheet");
        const title = r.changes.find((c) => c.statement === "title");
        const actual = src.indexOf("{") + 1;
        assert.equal(title.span.start, 13);
        assert.equal(actual, 10);
        assert.ok(disk().endsWith(title.text + "\n" + src.slice(actual)));
        assert.equal(disk().slice(0, actual), src.slice(0, actual));
        return { reported: title.span.start, actual };
      }
      case "F8": {
        const cmd = "transform p.arch --scale 2";
        const r = cli(cmd),
          before = describe(src).rooms[0].bbox.x,
          after = describe(disk()).rooms[0].bbox.x;
        assert.deepEqual([before, after, r.geometry.compared], [500, 1000, 1]);
        assert.deepEqual(
          r.unchecked.map((c) => c.from),
          ["500"],
        );
        save(src.replace("if true { cell(500) }", "cell(500)"));
        assert.deepEqual(cli(cmd).unchecked, []);
        assert.equal(describe(disk()).rooms[0].bbox.x, after);
        return { before, after, unchecked: r.unchecked };
      }
      case "F9": {
        const r = cli("repair p.arch");
        assert.deepEqual(
          r.changes.map((c) => [c.level, c.to.y]),
          [
            [1, 100],
            [2, 150],
          ],
        );
        const log = run("repair p.arch -o out.arch").stderr;
        assert.equal(readFileSync(join(cwd, "out.arch"), "utf8"), r.source);
        codes(r.source);
        const lines = log.split("\n").filter((x) => x.includes("moved f"));
        assert.equal(lines.length, 2);
        assert.doesNotMatch(lines.join("\n"), /level|storey/i);
        return { lines };
      }
      case "F10": {
        const r = cli("transform - --scale 2", src);
        assert.equal(disk(), src);
        assert.deepEqual([r.target, r.changed, r.wrote, r.written_hash], ["-", true, true, undefined]);
        assert.equal(run("transform - --scale 2", src).stdout, r.source);
        return { target: r.target, wrote: r.wrote, changed: r.changed };
      }

      case "Q1": {
        cli("finish p.arch");
        const initial = codes(disk());
        assert.ok(initial.includes("W_DIM_INSIDE") && !initial.includes("W_DRAWING_OVERFLOW"));
        cli("fix p.arch");
        const forward = codes(disk());
        assert.ok(forward.includes("W_DRAWING_OVERFLOW") && !forward.includes("W_DIM_INSIDE"));
        assert.equal(cli("finish p.arch").changed, false);
        save(src);
        cli("fix p.arch");
        cli("finish p.arch");
        const reverse = codes(disk());
        assert.match(disk(), /paper A4 portrait/);
        assert.ok(!reverse.includes("W_DRAWING_OVERFLOW") && !reverse.includes("W_DIM_INSIDE"));
        return { initial, forward, reverse };
      }
      case "Q2": {
        const issue = "W_FURNITURE_WALL_COLLISION";
        const y = () => data(disk()).find((e) => e.id === "f").at.y;
        const repair = () => run("repair p.arch -o p.arch");
        assert.ok(codes(src).includes(issue));
        repair();
        assert.ok(!codes(disk()).includes(issue));
        const repaired = y();
        const r = cli("transform p.arch --scale 0.5");
        const forward = y();
        assert.ok(codes(disk()).includes(issue) && r.impact.diagnostics.broke.some((d) => d.code === issue));
        save(src);
        cli("transform p.arch --scale 0.5");
        repair();
        const reverse = y();
        assert.ok(!codes(disk()).includes(issue));
        assert.deepEqual([repaired, forward, reverse], [100, 50, 100]);
        return { repaired, forward, reverse };
      }
      case "Q3": {
        const first = cli("fix p.arch");
        const next = cli("fix p.arch");
        const stable = cli("fix p.arch");
        assert.deepEqual([first.ok, first.wrote, next.wrote, stable.wrote], [true, true, true, false]);
        assert.deepEqual(first.unresolved, ["W_DIM_INSIDE"]);
        assert.deepEqual(
          next.applied.map((c) => c.code),
          first.unresolved,
        );
        return { first: first.unresolved, second: next.applied[0].title, thirdWrote: stable.wrote };
      }
      default:
        throw Error("Missing check for " + id);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

for (const [id, plans] of cases) {
  if (choice && choice !== id) continue;
  try {
    console.log(id, JSON.stringify(reproduce(id, plans)));
  } catch (error) {
    process.exitCode = 1;
    console.error(id, error);
  }
}
