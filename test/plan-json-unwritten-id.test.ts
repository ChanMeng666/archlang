/**
 * An id the plan did not write comes back unwritten (RM9.1024).
 *
 * Every row's `id` was written back as `id=…`, so a statement with no id came home with an authored
 * one, and each lint hint that names an element by its written id then read otherwise. A row now
 * names `id` in `defaults`, and the way back leaves it out where the plan gives the same id again.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, planFromJson, planToJson } from "../src/index.js";
import type { PlanJson } from "../src/plan-json.js";
import { corpusFiles } from "./helpers/corpus.js";

const plan = (body: string) => `plan "P" {\n  units mm\n${body}\n}`;
const SHELL = [
  '  room id=k at (0,0) size 4000x3000 label "Kitchen" uses kitchen',
  '  room at (4000,0) size 3000x3000 label ""',
  "  wall exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }",
  "  wall id=mid partition thickness 100 { (4000,0) (4000,3000) }",
  "  door on mid at 50% width 900",
  "  door id=front at (2000,3000) width 900 wall exterior",
  "  window at (5500,0) width 1200 wall exterior",
  "  furniture stove at (500,300) size 600x600",
  '  furniture id=tbl table at (2000,1500) size 1200x800 label "茶桌"',
].join("\n");
const read = (json: PlanJson) => {
  const { source, diagnostics } = planFromJson(JSON.parse(JSON.stringify(json)));
  return { source: source!, said: diagnostics.map((d) => `${d.code} ${d.message}`) };
};
const lintText = (s: string) =>
  JSON.stringify(
    lint(s).map(({ span: _s, fixes, ...d }) => [d, fixes?.map((f) => [f.title, f.edits.map((e) => e.newText)])]),
  );
const idsIn = (source: string) => [...source.matchAll(/\bid=(\S+)/g)].map((m) => m[1]);

suite("a statement that writes no id", () => {
  const src = plan(SHELL);
  const { json, dropped } = planToJson(src);

  it("is named in its row's `defaults`, and only it", () => {
    const named = (rows: ReadonlyArray<{ id?: string; defaults?: readonly string[] }>) =>
      rows.filter((r) => r.defaults?.includes("id")).map((r) => r.id);
    expect(named(json!.rooms)).toEqual(["room_2"]);
    expect(named(json!.walls)).toEqual(["exterior_1"]);
    expect(named(json!.openings)).toEqual(["door_1", "window_1"]);
    expect(named(json!.furniture)).toEqual(["stove_1"]);
    // The id itself is still the row's, for a reader of the document.
    expect(json!.furniture.map((f) => f.id)).toEqual(["stove_1", "tbl"]);
    expect((dropped ?? []).filter((d) => d.clause === "auto id")).toEqual([]);
  });

  it("comes back writing none, with the same ids, drawing, facts and lint", () => {
    const { source, said } = read(json!);
    expect(said).toEqual([]);
    // Walls are written first, then rooms.
    expect(idsIn(source)).toEqual(["mid", "k", "front", "tbl"]);
    expect(compile(source).errors).toEqual([]);
    expect(compile(source).svg).toBe(compile(src).svg);
    const facts = (s: string) => JSON.stringify({ ...describe(s), ok: 0, diagnostics: 0, freedom: 0 });
    expect(facts(source)).toBe(facts(src));
    expect(lintText(source)).toBe(lintText(src));
    expect(planToJson(source).json).toEqual(json);
  });

  it("an old document, with no `defaults`, is read as before: every id written", () => {
    const old: PlanJson = JSON.parse(JSON.stringify(json));
    for (const rows of [old.rooms, old.walls, old.openings, old.furniture])
      for (const r of rows) if (r.defaults) r.defaults = (r.defaults as string[]).filter((d) => d !== "id") as never;
    const { source, said } = read(old);
    expect(said).toEqual([]);
    expect(idsIn(source)).toEqual([
      "exterior_1",
      "mid",
      "k",
      "room_2",
      "door_1",
      "front",
      "window_1",
      "stove_1",
      "tbl",
    ]);
    expect(compile(source).svg).toBe(compile(src).svg);
  });

  it("a lint hint names the piece the way the plan's own does", () => {
    const hob = plan(
      [
        '  room id=k at (0,0) size 4000x3000 label "Kitchen" uses kitchen',
        "  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
        "  door id=d at (2000,3000) width 900 wall w",
        "  furniture stove at (1500,200) size 600x600",
      ].join("\n"),
    );
    const own = lint(hob).filter((d) => d.code === "W_HOB_NO_LANDING");
    expect(own).toHaveLength(1);
    const { source } = read(planToJson(hob).json!);
    const back = lint(source).filter((d) => d.code === "W_HOB_NO_LANDING");
    expect(back.map((d) => [d.message, d.hints])).toEqual(own.map((d) => [d.message, d.hints]));
    // Before, the hint read `"stove_1" lands …`: the id no one wrote.
    expect(JSON.stringify(back)).not.toContain('"stove_1\\" lands');
  });
});

suite("a document whose rows no longer give those ids", () => {
  const src = plan(SHELL);
  const edited = (change: (doc: PlanJson) => void) => {
    const doc: PlanJson = JSON.parse(JSON.stringify(planToJson(src).json));
    change(doc);
    return read(doc);
  };

  it("writes every id and says so, when a row before an unwritten one is removed", () => {
    // Without the first room the second would be `room_1`, and anything naming `room_2` another room.
    const { source, said } = edited((doc) => {
      doc.rooms.shift();
    });
    expect(said.filter((s) => s.includes("names `id`"))).toHaveLength(1);
    expect(said.join()).toContain("W_JSON_IGNORED_FIELD");
    expect(said.join()).toContain("remove `id` from each `defaults`");
    expect(source).toContain("room id=room_2 ");
    expect(source).toContain("furniture id=stove_1 stove");
    expect(compile(source).errors).toEqual([]);
  });

  it("following the warning ends it", () => {
    const { said } = edited((doc) => {
      doc.rooms.shift();
      for (const rows of [doc.rooms, doc.walls, doc.openings, doc.furniture]) for (const r of rows) delete r.defaults;
    });
    expect(said).toEqual([]);
  });

  it("a row added after the others leaves them unwritten", () => {
    const { source, said } = edited((doc) => {
      doc.furniture.push({ category: "chair", id: "extra", x: 3000, y: 2000, width: 450, height: 450 });
    });
    expect(said).toEqual([]);
    expect(idsIn(source)).toEqual(["mid", "k", "front", "tbl", "extra"]);
  });

  // Three ordinary edits that once raised the warning and wrote every id (review of RM9.1024).
  it("a row added with no `id` leaves the others unwritten", () => {
    const { source, said } = edited((doc) => {
      doc.furniture.push({ category: "chair", x: 3000, y: 2000, width: 450, height: 450 });
    });
    expect(said).toEqual([]);
    expect(idsIn(source)).toEqual(["mid", "k", "front", "tbl"]);
    expect(compile(source).errors).toEqual([]);
  });

  const PLACED = plan(
    [
      "  component pod() {",
      "    room at (0,0) size 3000x3000",
      "    furniture bed at (500,500) size 1400x2000",
      "  }",
      "  component shed() {",
      "    room at (0,0) size 2000x2000",
      "  }",
      "  room at (0,6000) size 4000x3000",
      "  place pod() as a at (0,0)",
      "  place shed() as s at (9000,0)",
    ].join("\n"),
  );
  const placed = (change: (doc: PlanJson) => void) => {
    const doc: PlanJson = JSON.parse(JSON.stringify(planToJson(PLACED).json));
    change(doc);
    return read(doc);
  };

  it("an instance added to `instances` leaves them unwritten", () => {
    expect(placed(() => {}).said).toEqual([]);
    const { source, said } = placed((doc) => {
      doc.instances!.push({ name: "b", component: "pod", at: { x: 5000, y: 0 } });
    });
    expect(said).toEqual([]);
    expect(idsIn(source)).toEqual([]);
    expect(source).toContain("place pod() as b at (5000,0)");
    expect(compile(source).errors).toEqual([]);
  });

  it("a component whose every instance was removed leaves them unwritten", () => {
    const { source, said } = placed((doc) => {
      doc.instances = doc.instances!.filter((i) => i.component !== "shed");
      for (const key of ["rooms", "walls", "openings", "furniture"] as const)
        doc[key] = doc[key].filter((r) => r.instance !== "s") as never;
    });
    expect(said).toEqual([]);
    expect(idsIn(source)).toEqual([]);
    expect(compile(source).errors).toEqual([]);
  });

  it("a source that does not compile is left to the compile to report", () => {
    const { source, said } = edited((doc) => {
      doc.openings.push({ kind: "door", id: "lost", on: { wall: "nowhere", at: "50%" }, width: 900 });
    });
    expect(said.filter((s) => s.includes("names `id`"))).toEqual([]);
    expect(compile(source).diagnostics.some((d) => d.severity === "error")).toBe(true);
  });

  it("refuses a `defaults` that names another field", () => {
    const doc: PlanJson = JSON.parse(JSON.stringify(planToJson(src).json));
    (doc.furniture[0] as { defaults?: string[] }).defaults = ["width"];
    const { source, diagnostics } = planFromJson(doc);
    expect(source).toBeUndefined();
    expect(diagnostics.map((d) => d.code)).toEqual(["E_JSON_SCHEMA"]);
    expect(diagnostics[0]!.message).toContain("/furniture/0/defaults/0");
  });
});

suite("wherever the statement stands", () => {
  it("in a loop, on two storeys, and beside a placed component", () => {
    const src = plan(
      [
        "  component pod() {",
        "    room at (0,0) size 3000x3000",
        "    furniture bed at (500,500) size 1400x2000",
        "  }",
        "  level 0 {",
        "    for i in 0..3 {",
        "      room at (i * 4000, 5000) size 4000x3000",
        "    }",
        "    place pod() as a at (0,0)",
        "    place pod() as b at (6000,0) rotate 90",
        "  }",
        "  level 1 {",
        "    room at (0,0) size 4000x3000",
        "    furniture desk at (500,500) size 1200x600",
        "  }",
      ].join("\n"),
    );
    expect(compile(src).errors).toEqual([]);
    const out = planToJson(src);
    for (const page of out.pages!) {
      const { source, said } = read(page.json);
      expect(said).toEqual([]);
      expect(compile(source).errors, source).toEqual([]);
      const again = planToJson(source).json!;
      expect(again.rooms.map((r) => r.id)).toEqual(page.json.rooms.map((r) => r.id));
      expect(again.furniture.map((f) => f.id)).toEqual(page.json.furniture.map((f) => f.id));
    }
  });

  // An export read back as it was written says nothing at all: not this warning, and no other.
  it("a door on the derived wall of a placed component reads back with no note", () => {
    const src = plan(
      [
        "  component u() {",
        "    room id=r at (0,0) size 8000x5000",
        "    walls from rooms exterior 200 partition 100",
        "  }",
        "  place u() as p at (0,0)",
        "  door on p.exterior at 6000 width 800",
      ].join("\n"),
    );
    expect(compile(src).diagnostics).toEqual([]);
    const { source, said } = read(planToJson(src).json!);
    expect(said).toEqual([]);
    expect(source).toContain("door on p.exterior at 6000 width 800");
    expect(compile(source).svg).toBe(compile(src).svg);
  });

  it("over the corpus, no export's own document raises a diagnostic on the way back", () => {
    let named = 0;
    for (const file of corpusFiles()) {
      const out = planToJson(readFileSync(file, "utf8"));
      for (const page of out.pages ?? (out.json ? [{ json: out.json }] : [])) {
        const text = JSON.stringify(page.json);
        if (text.includes('"id"]')) named++;
        const { diagnostics } = planFromJson(JSON.parse(text));
        const said = diagnostics.map((d) => `${d.code} ${d.message}`);
        // A document the way back refuses says why, and is a reported gap (`place`): nothing to read.
        if (diagnostics.some((d) => d.severity === "error")) {
          expect(
            (out.dropped ?? []).map((d) => d.clause),
            file,
          ).toContain("place");
          continue;
        }
        expect(said, file).toEqual([]);
      }
    }
    expect(named).toBeGreaterThan(50);
  }, 120_000);
});
