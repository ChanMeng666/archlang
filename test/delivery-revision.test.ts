/** The revision sheet lists every change, what stayed, and which checks never ran on this very draft (AF131). */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe as group, expect, it } from "vitest";
import { connect } from "../packages/mcp/test/helpers.js";
import { impact } from "../src/index.js";
import { withTmpDir } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { revisions } from "../tools/editor-host/delivery/evidence.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { checkSheet, exampleInputs, main, revisionTable, toText } from "../tools/editor-host/delivery/revision.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { fakeClient, sourceHash, start } from "../tools/editor-host/receipts.mjs";

// The expected figures are worked out by hand in docs/plans/product-roadmap/design/four-sheets.md, "revisions".
type Any = any;
const { A, B, C } = revisions;
const LOCK = ["entry", "east"];
const nos = (rows: Any[]) => rows.map((r) => r.no);
const codes = (sheet: Any) => sheet.problems.map((p: Any) => p.code);
function row(rows: Any[], no: string): Any {
  const found = rows.filter((r) => r.no === no);
  expect(found, `${no} in ${nos(rows).join(" ")}`).toHaveLength(1);
  return found[0];
}
const status = (sheet: Any) =>
  Object.fromEntries(sheet.checks.filter((c: Any) => c.tool).map((c: Any) => [c.name, c.status]));
const all = (word: string) => ({ draft: word, locks: word, keeps: word, warnings: word, validate: word });

/** The example with another draft, parent, brief or record. The host's hash follows the draft unless it is given. */
function sheet(id: string, more: Any = {}) {
  const inputs = exampleInputs(id);
  if (more.source !== undefined) inputs.now.source = more.source;
  if (more.parent !== undefined) inputs.was.source = more.parent;
  const { value } = inputs.brief;
  value.selected = sourceHash(inputs.now.source);
  value.parent_hash = sourceHash(inputs.was.source);
  Object.assign(value, more.brief);
  if (more.record !== undefined) inputs.record = more.record;
  return revisionTable(inputs);
}
/** Two drafts of any plan, with nothing asked for unless `brief` says so. */
const pair = (before: string, after: string, brief: Any = {}) =>
  revisionTable({
    was: { file: "p.arch", source: before },
    now: { file: "p.arch", source: after },
    brief: { file: "brief.json", value: { revision: "2", parent: "1", reason: "A test", ...brief } },
  });

let server: (args: Any) => Promise<Any>;
beforeAll(async () => {
  const client = await connect();
  server = (args) => client.callTool(args);
});

group("the worked example", () => {
  it("lists the wider door alone from A to B, with the difference at the threshold", () => {
    const s = sheet("B");
    expect(s.problems).toEqual([]);
    expect(nos(s.changes)).toEqual(["change.1.door.inside.width"]);
    expect(s.changes[0]).toMatchObject({
      revision: "B",
      before: 900,
      after: 1049,
      change: 149,
      unit: "mm",
      cause: { how: "asked", cite: "brief-B.json changes[0]" },
      sheets: ["A101", "D201", "Q301"],
      sources: [
        { file: "two-doors.arch", version: "A", line: 8 },
        { file: "two-doors.arch", version: "B", line: 8 },
      ],
      scope: expect.any(String),
      next: "Issue A101, D201, Q301 again as B",
    });
    expect(row(s.quantities, "quantity.1.doorway.inside")).toMatchObject({
      change: 14_900,
      change_shown: "+0.0149 m²",
      cause: { because: ["change.1.door.inside.width"] },
    });
    // Two doors of 900 became one of each width, and both rows lead to the door that changed.
    for (const width of [900, 1049])
      expect(row(s.quantities, `quantity.1.doors.hinged.${width}`).cause.because).toEqual([
        "change.1.door.inside.width",
      ]);
    expect(nos(s.quantities).filter((no) => no.includes("net"))).toEqual([]);
    expect(s.keep.map((k: Any) => k.status)).toEqual(["same", "same", "same", "same"]);
  });

  it("lists the door, both rooms and the standing warning from B to C", () => {
    const s = sheet("C");
    expect(s.problems).toEqual([]);
    expect(row(s.changes, "change.let.split.value")).toMatchObject({
      before: "5000",
      after: "4500",
      cause: { how: "asked" },
    });
    expect(row(s.changes, "change.1.door.inside.position")).toMatchObject({
      before: { x: 5000, y: 4000 },
      after: { x: 4500, y: 4000 },
      change: { x: -500, y: 0 },
      change_shown: "500 mm left",
      cause: { how: "follows", text: "split as asked" },
      sheets: ["A101", "D201"],
    });
    expect(row(s.keep, "keep.1.inside.width")).toMatchObject({ status: "same", before: 1049, after: 1049 });
    for (const id of LOCK) expect(row(s.keep, `keep.1.${id}`).status).toBe("same");
    expect(nos(s.changes).filter((no) => /entry|east/.test(no))).toEqual([]);
    expect(row(s.quantities, "quantity.1.net.bedroom").change).toBe(-3_800_000);
    expect(row(s.quantities, "quantity.1.net.living").change).toBe(3_800_000);
    // The total did not move. It says which rooms did.
    expect(row(s.quantities, "quantity.1.net-total.floor")).toMatchObject({
      change: 0,
      cause: {
        made_of: [
          { row: "1.net.bedroom", change: -3_800_000 },
          { row: "1.net.living", change: 3_800_000 },
        ],
      },
    });
    expect(s.quantities_unchanged).toContain("1.doorway.inside");
    expect(row(s.warnings, "warning.W_BEDROOM_NO_WINDOW.bedroom")).toMatchObject({
      state: "stood before and still does",
      sources: [{ file: "two-doors.arch", version: "C", line: 5 }],
    });
    const text = toText(s);
    expect(text).toContain("made of 1.net.bedroom −3.8000 m², 1.net.living +3.8000 m²");
    expect(text).toContain("This sheet approves nothing.");
    expect(text).toContain("check.impact.locks  not run (cancelled)");
    expect(text).toContain("B b9650ceb3172, the host's own, not checked here");
  });

  it("holds the published briefs to the three drafts", () => {
    for (const [id, now, was] of [
      ["B", B, A],
      ["C", C, B],
    ] as const) {
      const { value } = exampleInputs(id).brief;
      expect([value.selected, value.parent_hash]).toEqual([sourceHash(now.source), sourceHash(was.source)]);
    }
  });
});

group("a sheet that comes back", () => {
  const check = (change: (sent: Any) => void, id = "C") => {
    const sent = structuredClone(revisionTable(exampleInputs(id)));
    change(sent);
    return checkSheet(sent, exampleInputs(id)).problems.map((p: Any) => [p.code, p.no]);
  };
  const drop =
    (list: string, ...gone: string[]) =>
    (sent: Any) => {
      sent[list] = sent[list].filter((r: Any) => !gone.includes(r.no));
    };
  it("is accepted as it was made", () => {
    expect(check(() => {})).toEqual([]);
    expect(check(() => {}, "B")).toEqual([]);
  });
  it("may not show the total in place of the rooms", () => {
    expect(check(drop("quantities", "quantity.1.net.bedroom", "quantity.1.net.living"))).toEqual([
      ["hidden-by-total", "quantity.1.net.bedroom"],
      ["hidden-by-total", "quantity.1.net.living"],
    ]);
  });
  it("may not leave out any one row", () => {
    const own = revisionTable(exampleInputs("C"));
    let tried = 0;
    for (const list of ["changes", "quantities", "keep", "warnings", "checks"])
      for (const { no } of own[list]) {
        tried++;
        const sent = { ...own, [list]: own[list].filter((r: Any) => r.no !== no) };
        const found = checkSheet(sent, exampleInputs("C")).problems.map((p: Any) => p.no);
        expect(found, no).toEqual([no]);
      }
    expect(tried).toBeGreaterThan(20);
  }, 30_000);
  it("may not write a stopped check as passed, turn a sign or repeat a row", () => {
    expect(check((s) => Object.assign(row(s.checks, "check.impact.locks"), { status: "passed" }))).toEqual([
      ["not-passed", "check.impact.locks"],
    ]);
    expect(check((s) => Object.assign(row(s.quantities, "quantity.1.net.bedroom"), { change: 3_800_000 }))).toEqual([
      ["wrong-value", "quantity.1.net.bedroom"],
    ]);
    expect(check((s) => s.keep.push(s.keep[0]))).toEqual([["row-twice", "keep.1.entry"]]);
    expect(check((s) => Object.assign(s.revision, { standing: "approved" }))).toEqual([["other-input", null]]);
    expect(() => checkSheet({}, exampleInputs("C"))).toThrow("no changes");
  });
});

group("what ran", () => {
  /** A record of calls about `source`, made through the real tools. */
  function calls(parent = B.source, lock = LOCK) {
    const host: Any = start({ parent, lock });
    const client = fakeClient(host.record, server);
    const ask = (source: string, tool: string, how?: Any): Promise<Any> => {
      expect(host.propose(source).ok).toBe(true);
      return client(host.request(tool), how);
    };
    return { host, ask };
  }

  it("is listed as passed only when this draft was answered", async () => {
    const { host, ask } = calls();
    for (const tool of ["impact", "validate"]) await ask(C.source, tool);
    const s = sheet("C", { record: host.save() });
    expect(status(s)).toEqual(all("passed"));
    expect(row(s.checks, "check.impact.locks").scope.locked).toEqual(LOCK);
    expect(s.last_checked).toMatchObject({ revision: "C", from: "checks", source: C.source });
    // "No new warnings" passed, and the old one still stands.
    expect(nos(s.warnings)).toEqual(["warning.W_BEDROOM_NO_WINDOW.bedroom"]);
    // Nobody here read the PDF or went to the site.
    expect(s.checks.filter((c: Any) => !c.tool).map((c: Any) => c.status)).toEqual(["not run", "not run"]);
  });

  it("is not run after a cancel, and unknown without a reply or without a record", async () => {
    for (const [how, word] of [
      [{ permission: "cancelled" }, "not run"],
      [{ permission: "refused" }, "not run"],
      [{ reply: "lost" }, "unknown"],
      [{ permission: "silent" }, "unknown"],
    ] as const) {
      const { host, ask } = calls();
      for (const tool of ["impact", "validate"]) await ask(C.source, tool, how);
      const s = sheet("C", { record: host.save() });
      expect(status(s), word).toEqual(all(word));
      expect(s.to_check.filter((c: Any) => c.no?.startsWith("check."))).toHaveLength(5);
      expect(s.last_checked).toMatchObject({ revision: "B", from: "host", source: B.source });
    }
    expect(status(sheet("C", { record: null }))).toEqual(all("unknown"));
  });

  it("does not take a late answer on another draft for this one", async () => {
    const other = C.source.replace("split = 4500", "split = 4600");
    const { host, ask } = calls();
    const { deliver } = await ask(other, "impact", { reply: "held" });
    await ask(C.source, "impact", { permission: "cancelled" });
    expect(deliver()).toMatchObject({ ok: true, late: true });
    const s = sheet("C", { record: host.save() });
    expect(status(s)).toEqual(all("not run"));
    expect(s.requests).toMatchObject([
      { id: "r1", revision: null, source_hash: sourceHash(other), outcome: "answered", late: true },
      { id: "r2", revision: "C", outcome: "not-sent", why: "cancelled" },
    ]);
  });

  it("reads the record for the selected draft, whichever one was asked about last", async () => {
    const { host, ask } = calls();
    for (const tool of ["impact", "validate"]) await ask(B.source, tool);
    expect(status(sheet("C", { record: host.save() }))).toEqual(all("not run"));
  });

  it("keeps a refused draft apart from one nobody checked", async () => {
    const { host, ask } = calls(B.source, ["inside"]);
    await ask(C.source, "impact");
    const s = sheet("C", { record: host.save() });
    expect(status(s)).toEqual({ ...all("passed"), locks: "failed", validate: "not run" });
    expect(s.problems).toMatchObject([{ code: "check-failed", no: "check.impact.locks" }]);
  });

  it("does not use an answer about another parent, or a record that was changed", async () => {
    const { host, ask } = calls(A.source);
    for (const tool of ["impact", "validate"]) await ask(C.source, tool);
    const s = sheet("C", { record: host.save() });
    expect(codes(s)).toEqual(["record-other-parent"]);
    expect(status(s)).toEqual({ ...all("unknown"), validate: "passed" });
    expect(s.last_checked.revision).toBe("B");
    const { text, digest } = host.save();
    const forged = sheet("C", {
      record: { text: text.replace('"permission":"allowed"', '"permission":"refused"'), digest },
    });
    expect(codes(forged)).toEqual(["record-changed-record"]);
    expect(status(forged)).toEqual(all("unknown"));
  });

  it("says which kept objects a passed lock check never named", async () => {
    const { host, ask } = calls(B.source, ["entry"]);
    for (const tool of ["impact", "validate"]) await ask(C.source, tool);
    const s = sheet("C", { record: host.save() });
    expect(status(s).locks).toBe("passed");
    expect(s.to_check).toEqual([{ no: "check.impact.locks", needs: "the lock check did not name east" }]);
    const none = calls(B.source, []);
    await none.ask(C.source, "impact");
    expect(row(sheet("C", { record: none.host.save() }).checks, "check.impact.locks")).toMatchObject({
      status: "not run",
      why: "no-locks-named",
    });
  });
});

group("what the host asked for", () => {
  it("catches the old width coming back with the wall, which both locks let through", () => {
    const source = C.source.replace("width 1049", "width 900");
    expect(impact(B.source, source, { lock: LOCK }).lock?.ok).toBe(true);
    const s = sheet("C", { source });
    expect(row(s.changes, "change.1.door.inside.width")).toMatchObject({ change: -149, cause: { how: "not asked" } });
    expect(row(s.changes, "change.1.door.inside.position").cause.how).toBe("follows");
    expect(row(s.keep, "keep.1.inside.width")).toMatchObject({ status: "changed", after: 900 });
    expect(codes(s)).toEqual(["change-not-asked", "keep-changed"]);
  });

  it("lists a move and a new width of one door as two changes", () => {
    const source = C.source.replace("width 1049", "width 1000").replace("swing into bedroom", "swing into living");
    const s = sheet("C", { source });
    const inside = nos(s.changes).filter((no) => no.includes("door.inside"));
    expect(inside.sort()).toEqual(["position", "swing", "width"].map((f) => `change.1.door.inside.${f}`));
  });

  it("says when what was asked for did not happen, or landed elsewhere", () => {
    const s = sheet("C", { source: B.source.replace("split = 5000", "split = 4510") });
    expect(codes(s)).toContain("asked-not-done");
    expect(row(s.changes, "change.let.split.value").cause.how).toBe("not asked");
    expect(codes(sheet("B", { source: A.source }))).toEqual(["asked-not-done"]);
  });

  it("does not make a candidate the selected draft", () => {
    // The same drawing with one more blank line is not the text the host selected.
    const blank = C.source.replace("  units mm", "\n  units mm");
    const s = sheet("C", { source: blank, brief: { selected: sourceHash(C.source) } });
    expect(codes(s)).toEqual(["not-the-selected-draft"]);
    expect(s.revision.standing).toBe("candidate");
    expect(toText(s)).toContain("C is a candidate, not the selected draft");
    const silent = sheet("C", { brief: { selected: undefined } });
    expect(silent.revision.standing).toBe("candidate");
    expect(silent.to_check[0].needs).toContain("has not said");
    expect(codes(sheet("C", { brief: { parent_hash: sourceHash(A.source) } }))).toEqual(["other-parent"]);
  });

  it("does not count a kept object it cannot find, or a field it does not have, as kept", () => {
    const keep = [{ object: "entrance" }, { object: "entry", level: 2 }, { object: "entry", field: "widht" }];
    const s = sheet("C", { brief: { keep } });
    expect(s.keep.map((k: Any) => k.status)).toEqual(Array(3).fill("not compared"));
    expect(codes(s)).toEqual(Array(3).fill("keep-not-compared"));
    // The agreed figure counts, also where both drafts have another one.
    const agreed = sheet("C", { brief: { keep: [{ object: "inside", field: "width", value: 900 }] } });
    expect(agreed.keep[0].status).toBe("changed");
  });

  it("refuses a brief with a key it does not read, or the same entry twice", () => {
    const brief = (more: Any) => () => sheet("C", { brief: more });
    expect(brief({ kep: [] })).toThrow('unknown key "kep"');
    expect(brief({ keep: [{ object: "entry" }, { object: "entry" }] })).toThrow("written twice");
    expect(brief({ changes: [{ parameter: "split", object: "inside", from: 1, to: 2 }] })).toThrow("not both");
    expect(brief({ changes: [{ object: "inside", field: "width", to: 2 }] })).toThrow("both from and to");
    expect(brief({ parent: "C" })).toThrow("one name");
    expect(brief({ selected: "abc" })).toThrow("SHA-256");
    expect(brief({ sheets: Array.from({ length: 33 }, (_, i) => ({ no: `S${i}`, shows: "plan" })) })).toThrow(
      "at most 32",
    );
  });
});

const plan = (body: string) => `plan "P" {\n  units mm\n  grid 1\n${body}\n}`;
const shell = `  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000
  room id=b at (4000,0) size 4000x4000`;

group("other plans", () => {
  it("never pairs objects the compiler numbered", () => {
    const doors = (...at: number[]) => plan(`${shell}\n${at.map((x) => `  door on w at ${x} width 900`).join("\n")}`);
    // The first door goes, and door_1 is now the other one. By number it would read as a door that moved.
    const s = pair(doors(1500, 6000), doors(6000));
    expect(nos(s.changes)).toEqual([]);
    expect(s.unpaired).toMatchObject([{ no: "unpaired.1.door", only_before: { count: 1 }, only_after: { count: 0 } }]);
    // Room a has lost its only door as well, and that is a warning of its own.
    expect(s.problems.map((p: Any) => p.no)).toEqual([
      "unpaired.1.door",
      expect.stringMatching(/^warning\.1?\.?W_ROOM_/),
    ]);
    expect(toText(s)).toContain("1 only in 1, 0 only in 2, without an id");
    // The same doors written in another order are the same doors.
    const turned = pair(doors(1500, 6000), doors(6000, 1500));
    expect([turned.unpaired, turned.changes, turned.problems]).toEqual([[], [], []]);
    expect(turned.text_only.order).toBe(true);
  });

  it("keeps one id on two storeys apart, and lists a storey that is new", () => {
    const storey = (n: number, width: number) =>
      `  level ${n} "L${n}" {\n${shell}\n  door id=d on p at center width ${width}\n  }`;
    const two = plan(`${storey(1, 900)}\n${storey(2, 900)}`);
    const upper = pair(two, plan(`${storey(1, 900)}\n${storey(2, 800)}`), {
      keep: [{ object: "d" }, { object: "d", level: 2 }],
    });
    expect(nos(upper.changes)).toEqual(["change.2.door.d.width"]);
    expect(upper.keep.map((k: Any) => k.status)).toEqual(["same", "changed"]);
    const more = pair(two, plan(`${storey(1, 900)}\n${storey(2, 900)}\n${storey(3, 900)}`));
    expect(row(more.changes, "change.3.door.d.exists")).toMatchObject({ before: false, after: true });
    expect(row(pair(two, plan(storey(1, 900))).changes, "change.2.door.d.exists").after).toBe(false);
  });

  it("names a wall that got thicker under rooms that read the same", () => {
    const s = pair(C.source, C.source.replace("partition 100", "partition 200"));
    expect(row(s.changes, "change.1.wall.bedroom|living.thickness")).toMatchObject({
      change: 100,
      cause: { how: "not asked" },
    });
    expect(codes(s)).toContain("change-not-asked");
    const grid = pair(C.source, C.source.replace("grid 1", "grid 10").replace("width 1049", "width 1050"));
    expect(nos(grid.changes)).toContain("change.1.plan.drawing.grid");
  });

  it("sees a leaf turn into the other room where the words of the plan stay", () => {
    const wall = (from: string, to: string) =>
      plan(
        `${shell.replace("(4000,0) (4000,4000)", `${from} ${to}`)}\n  door id=d at (4000,2000) width 900 wall p hinge left swing in`,
      );
    const s = pair(wall("(4000,0)", "(4000,4000)"), wall("(4000,4000)", "(4000,0)"));
    expect(row(s.changes, "change.1.door.d.swing")).toMatchObject({
      before_shown: expect.stringMatching(/opens (left|right)$/),
    });
    const { before_shown, after_shown } = row(s.changes, "change.1.door.d.swing");
    expect(before_shown).not.toBe(after_shown);
  });

  it("reports text that changes nothing drawn, and no change for it", () => {
    const s = pair(C.source, C.source.replace("  units mm", "  # wider door agreed on Monday\n  units mm"));
    expect([s.changes, s.unpaired]).toEqual([[], []]);
    // No record says what happens at the doorway, so those rows are unknown, not unchanged.
    expect(s.quantities.map((q: Any) => [q.row, q.change])).toEqual([
      ["1.doorway.inside", null],
      ["1.covered.floor", null],
      ["1.panes.east", null],
    ]);
    expect(s.text_only).toEqual({ before: [], after: [2], order: false });
    expect(s.to_check.map((c: Any) => c.no)).toContain("text");
    expect(row(s.warnings, "warning.W_BEDROOM_NO_WINDOW.bedroom").state).toContain("still does");
  });

  it("tells a new warning from one that went and one the plan expects", () => {
    const lit = C.source.replace(
      "  window id=east",
      "  window id=west on bedroom.left at center width 1200\n  window id=east",
    );
    expect(row(pair(lit, C.source).warnings, "warning.W_BEDROOM_NO_WINDOW.bedroom").state).toBe("new");
    expect(row(pair(C.source, lit).warnings, "warning.W_BEDROOM_NO_WINDOW.bedroom")).toMatchObject({
      state: "gone",
      next: null,
    });
    const expected = C.source.replace(
      "  room id=bedroom",
      '  expect W_BEDROOM_NO_WINDOW reason "later" room id=bedroom',
    );
    expect(row(pair(expected, expected).warnings, "warning.W_BEDROOM_NO_WINDOW.bedroom").expected).toBe(true);
  });

  it("gives two parameters of one name a row each", () => {
    const rooms = (x: number, y: number) =>
      plan(`  component c() {\n    let d = ${x}\n    furniture chair id=s at (0,0) size d x 500\n  }
  component e() {\n    let d = ${y}\n    furniture chair id=s at (0,0) size d x 500\n  }
  room id=a at (0,0) size 4000x4000\n  place c() as one at (1000,1000)\n  place e() as two at (2000,2000)`);
    const s = pair(rooms(500, 600), rooms(550, 650));
    expect(nos(s.changes).filter((no) => no.startsWith("change.let"))).toEqual([
      "change.let.d.value",
      "change.let.d.value.2",
    ]);
    expect(nos(s.changes)).toContain("change.1.furniture.one.s.size");
  });

  it("stays short when a loop or a component repeats a long label", () => {
    const loop = (label: string) =>
      plan(`  for i in 0..300 { furniture chair at (i * 600, 0) size 500x500 label "${label}" }
  component c() { furniture chair id=s at (0,0) size 500x500 label "${label}" }
${Array.from({ length: 100 }, (_, i) => `  place c() as i${i} at (${i * 600},2000)`).join("\n")}`);
    const long = "x".repeat(5000);
    const s = pair(loop(long), loop(`${long}y`));
    expect(s.changes).toHaveLength(100);
    expect(row(s.changes, "change.1.furniture.i7.s.label").after).toMatchObject({ characters: 5003 });
    expect(s.unpaired).toMatchObject([{ only_before: { count: 300 }, only_after: { count: 300 } }]);
    expect(s.unpaired[0].only_after.first).toHaveLength(8);
    // The two drafts hold 400 copies of the label each, 4 million characters.
    expect(JSON.stringify(s).length - s.last_checked.source.length).toBeLessThan(400_000);
    expect(toText(s).length).toBeLessThan(200_000);
  }, 30_000);

  it("refuses a draft with more objects than it lists", () => {
    const many = plan("  for i in 0..2001 { furniture chair at (i * 10, 0) size 5x5 }");
    expect(() => pair(many, many)).toThrow("over 2000 objects");
  });
});

group("a change nobody asked for", () => {
  const room = "  room id=a at (0,0) size 4000x4000\n  room id=b at (4000,0) size 4000x4000";
  const open = (s: Any) => s.problems.map((p: Any) => [p.code, p.no]);

  it("lists a zone's label and fill, and the zone each object is in", () => {
    const zones = (head: string, inner = "") =>
      plan(
        `  zone ${head} {\n    room id=a at (0,0) size 4000x4000\n${inner}  }\n  zone south { room id=c at (0,4000) size 4000x4000 }`,
      );
    const before = zones('north "Quiet" fill "#b9d9fa"');
    const s = pair(before, zones('north "Loud" fill "#ffd5a3"'));
    expect(open(s)).toEqual([
      ["change-not-asked", "change.1.zone.north.label"],
      ["change-not-asked", "change.1.zone.north.fill"],
    ]);
    expect(row(s.changes, "change.1.zone.north.fill")).toMatchObject({ before: "#b9d9fa", after: "#ffd5a3" });
    expect(s.changes[0].sources[0]).toMatchObject({ line: 4 });
    const fill = { object: "north", field: "fill", from: "#b9d9fa", to: "#ffd5a3" };
    const asked = pair(before, zones('north "Quiet" fill "#ffd5a3"'), { changes: [fill] });
    expect([asked.problems, asked.to_check.filter((c: Any) => c.no === "drawing")]).toEqual([[], []]);
    // The same room in another zone, and a zone inside a zone.
    const moved = pair(
      plan(
        "  zone n { room id=a at (0,0) size 4000x4000 }\n  zone s { zone t { room id=b at (4000,0) size 4000x4000 } }",
      ),
      plan(
        "  zone n { }\n  zone s { zone t { room id=b at (4000,0) size 4000x4000\n room id=a at (0,0) size 4000x4000 } }",
      ),
    );
    expect(row(moved.changes, "change.1.room.a.zone")).toMatchObject({
      before: "n",
      after: "s.t",
      cause: { how: "unexplained" },
    });
    expect(codes(moved)).toContain("change-not-asked");
  });

  it.each([
    [
      "a door that is now a comment",
      plan(`${shell}\n  door on w at 1500 width 900`),
      plan(`${shell}\n  # door on w at 1500 width 900`),
      "unpaired.1.door",
    ],
    [
      "an upper window whose words also stand below",
      plan(
        `  level 1 "G" {\n${shell}\n  window on w at 1500 width 900\n  }\n  level 2 "U" {\n${shell}\n  window on w at 1500 width 900\n  }`,
      ),
      plan(`  level 1 "G" {\n${shell}\n  window on w at 1500 width 900\n  }\n  level 2 "U" {\n${shell}\n  }`),
      "unpaired.2.window",
    ],
    [
      "a longer loop",
      plan("  for i in 0..3 { furniture chair at (i * 600, 0) size 500x500 }"),
      plan("  for i in 0..9 { furniture chair at (i * 600, 0) size 500x500 }"),
      "unpaired.1.furniture",
    ],
  ])("finds %s among objects without an id", (_, before, after, no) => {
    expect(open(pair(before, after))).toContainEqual(["change-not-asked", no]);
  });

  it("lets objects without an id follow from what was asked", () => {
    const row = (w: number, more = "") =>
      plan(`  let w = ${w}\n  for i in 0..3 { furniture chair at (i * 900, 0) size w x 500 }${more}`);
    const changes = [{ parameter: "w", from: 500, to: 600 }];
    const s = pair(row(500), row(600), { changes });
    expect([s.problems, s.unpaired.length]).toEqual([[], 1]);
    expect(codes(pair(row(500), row(600, "\n  furniture bed at (0,2000) size 900x2000"), { changes }))).toEqual([
      "change-not-asked",
    ]);
  });

  it("follows a parameter through the ones that read it", () => {
    const chain = (w: number, g: number) =>
      plan(
        `  let w = ${w}\n  let g = ${g}\n  let d = w * 2\n  let e = d + g\n  furniture chair id=s at (0,0) size e x 500`,
      );
    const changes = [{ parameter: "w", from: 500, to: 600 }];
    expect(pair(chain(500, 1), chain(600, 1), { changes }).problems).toEqual([]);
    const s = pair(chain(500, 1), chain(600, 2), { changes });
    expect(row(s.changes, "change.let.d.value").cause.how).toBe("follows");
    expect(nos(s.problems)).toEqual(["change.let.e.value", "change.let.g.value", "change.1.furniture.s.size"]);
  });

  it("takes a parameter as the plan's own, not one of that name in a component", () => {
    const two = (inner: number, outer: number) =>
      plan(`  component c() {\n    let w = ${inner}\n    furniture chair id=s at (0,0) size w x 500\n  }
  let w = ${outer}\n  furniture desk id=t at (3000,0) size w x 500\n  place c() as one at (1000,1000)`);
    const changes = [{ parameter: "w", from: 900, to: 1000 }];
    const wrong = pair(two(900, 900), two(1000, 900), { changes });
    expect(codes(wrong)).toContain("asked-not-done");
    expect(row(wrong.changes, "change.let.w.value").cause.how).toBe("not asked");
    expect(row(wrong.changes, "change.1.furniture.one.s.size").cause.how).not.toBe("follows");
    expect(pair(two(900, 900), two(900, 1000), { changes }).problems).toEqual([]);
    // Both changed alike, and only one of them was asked for.
    const both = pair(two(900, 900), two(1000, 1000), { changes });
    expect(nos(both.problems)).toContain("change.1.furniture.one.s.size");
    expect(nos(both.problems)).not.toContain("change.1.furniture.t.size");
  });

  it("leads a moved component back to the line that places it", () => {
    const at = (x: number, rotate = "") =>
      plan(
        `  component c() { furniture chair id=s at (0,0) size 500x500 }\n${room}\n  place c() as one at (${x},1000)${rotate}`,
      );
    const s = pair(at(1000), at(2000));
    expect(row(s.changes, "change.1.place.one.position")).toMatchObject({
      change: { x: 1000, y: 0 },
      cause: { how: "not asked" },
      sources: [{ line: 7 }, { line: 7 }],
    });
    expect(codes(s)).toContain("change-not-asked");
    const P = (x: number) => ({ x, y: 1000 });
    const changes = [{ object: "one", field: "position", from: P(1000), to: P(2000) }];
    const asked = pair(at(1000), at(2000), { changes });
    expect(asked.problems).toEqual([]);
    expect(row(asked.changes, "change.1.furniture.one.s.position").cause).toMatchObject({
      how: "follows",
      text: "one position as asked",
    });
  });

  it("does not let one asked field cover another field of the same object", () => {
    const door = (rest: string) => plan(`${shell}\n  door id=d on p at 2000 ${rest}`);
    const changes = [{ object: "d", field: "width", from: 900, to: 1000 }];
    expect(pair(door("width 900"), door("width 1000"), { changes }).problems).toEqual([]);
    const s = pair(door("width 900"), door("width 1000 hinge right"), { changes });
    expect(open(s)).toEqual([
      ["statement-has-more", "change.1.door.d.width"],
      ["change-not-asked", "change.1.door.d.swing"],
    ]);
  });

  const at = (x: number, y = 1000) => ({ x, y });

  it("lists what a placed component is given, and never lets its position cover that", () => {
    const placed = (args: string, x: number) =>
      plan(
        `  component c(w) { furniture chair id=s at (0,0) size w x 500 }\n${room}\n  place c(${args}) as one at (${x},1000)`,
      );
    const moved = { object: "one", field: "position", from: at(1000), to: at(2000) };
    const s = pair(placed("500", 1000), placed("900", 2000), { changes: [moved] });
    expect(row(s.changes, "change.1.place.one.arguments")).toMatchObject({
      before: "500",
      after: "900",
      cause: { how: "not asked" },
    });
    expect(row(s.changes, "change.1.furniture.one.s.size").cause.how).not.toBe("follows");
    expect(row(s.changes, "change.let.w.value").cause.how).not.toBe("follows");
    expect(row(s.changes, "change.1.furniture.one.s.position").cause.how).toBe("follows");
    expect(s.problems).toContainEqual({
      code: "statement-has-more",
      no: "change.1.place.one.position",
      detail: expect.stringContaining("500 → 900"),
    });
    const given = { object: "one", field: "arguments", from: "500", to: "900" };
    expect(pair(placed("500", 1000), placed("900", 2000), { changes: [moved, given] }).problems).toEqual([]);
  });

  it("lists what the compiler keeps aside, and compares every page", () => {
    const sofa = (rest: string) => `${room}\n  furniture sofa id=s at (500,500) ${rest}`;
    const size = { object: "s", field: "size", from: { w: 2000, h: 900 }, to: { w: 2100, h: 900 } };
    const s = pair(plan(sofa("size 2000x900")), plan(sofa("size 2100x900 mirror")), { changes: [size] });
    expect(open(s)).toEqual([
      ["statement-has-more", "change.1.furniture.s.size"],
      ["change-not-asked", "change.1.furniture.s.mirror"],
    ]);
    const mirror = { object: "s", field: "mirror", from: null, to: true };
    const both = pair(plan(sofa("size 2000x900")), plan(sofa("size 2100x900 mirror")), { changes: [size, mirror] });
    expect(both.problems).toEqual([]);
    const two = (rest: string) => plan(`  level 1 "G" {\n${room}\n  }\n  level 2 "U" {\n${sofa(rest)}\n  }`);
    expect(open(pair(two("size 2000x900"), two("size 2000x900 mirror")))).toEqual([
      ["change-not-asked", "change.2.furniture.s.mirror"],
    ]);
  });

  // The compiler's own list of these is `writtenAside` in src/id-deltas.ts. A kind it learns has to be added here.
  const aside: [string, string, string, string][] = [
    ["furniture island id=i at (500,500) size 2400x900", "", "mirror", "mirror"],
    ["furniture island id=i at (500,500) size 2400x900", "clear front 900", "clear front 800", "clear"],
    ["furniture island id=i at (500,500) size 2400x900", "clear front 900", "clear front 900 allow chair", "clear"],
    [
      "furniture island id=i at (500,500) size 2400x900",
      "seating bottom stools 3 overhang 300",
      "seating top stools 3 overhang 300",
      "seating",
    ],
    [
      "furniture shower id=i at (500,500) size 900x900",
      "drain channel top",
      "drain channel top offset 100",
      "drain",
    ],
    ["furniture worktop id=i back (500,500) (2900,500)", "depth 600", "depth 700", "back"],
    [
      "furniture bed at (3000,3000) size 900x900\n  furniture desk id=i at (500,500) size 1200x600 rotate 0",
      "",
      "",
      "",
    ],
    ["window id=i on w at 2000 width 900", "", "sill 900", "sillWritten"],
    ["window id=i on w at 2000 width 900 sill 900", "", "head 2100", "headWritten"],
    ["door id=i on w at 2000 width 900", "", "head 2100", "headWritten"],
    ["opening id=i on w at 2000 width 900", "", "head 2100", "headWritten"],
  ];
  it.each(aside.filter(([, , , field]) => field))("reads `%s` with `%s` and with `%s`", (line, from, to, field) => {
    const s = pair(plan(`${shell}\n  ${line} ${from}`), plan(`${shell}\n  ${line} ${to}`));
    expect(s.problems.map((p: Any) => p.no).join(" ")).toMatch(new RegExp(`change\\.1\\.\\w+\\.i\\.${field}( |$)`));
  });

  it("gives a door's own sizes in mm, as its width", () => {
    const door = (rest: string) => plan(`${shell}\n  door id=i on w at 2000 width 1000 ${rest}`);
    const s = pair(door("leaf 838 clear opening 800"), door("leaf 826"));
    expect(s.changes.map((c: Any) => [c.field, c.before_shown, c.after_shown, c.unit])).toEqual([
      ["leaf", "838 mm", "826 mm", "mm"],
      ["clearOpening", "800 mm", "none", "mm"],
    ]);
  });

  it("reads a back line written from its other end as the same piece", () => {
    const line = (rest: string) => plan(`${shell}\n  furniture worktop id=i back ${rest}`);
    const turned = pair(
      line("(500,2500) (500,500) (2900,500) depth 600"),
      line("(2900,500) (500,500) (500,2500) depth 600 side right"),
    );
    expect(turned.changes).toEqual([]);
    const moved = pair(
      line("(500,2500) (500,500) (2900,500) depth 600"),
      line("(3000,500) (500,500) (500,2500) depth 600 side right"),
    );
    expect(nos(moved.changes).join(" ")).toContain("furniture.i.back");
  });

  it("does not let an asked line vouch for what else is written in it", () => {
    const made = (thick: number, more = "") =>
      plan(`${room}\n  walls from rooms exterior 200 partition ${thick}${more}`);
    const changes = [{ object: "a|b", field: "thickness", from: 100, to: 200 }];
    expect(pair(made(100), made(200), { changes }).problems).toEqual([]);
    const s = pair(made(100), made(200, " { open between a and b width 900 }"), { changes });
    const no = nos(s.changes).find((n: string) => n.startsWith("change.1.opening."))!;
    expect(row(s.changes, no).cause.how).toBe("not asked");
    expect(codes(s)).toEqual(expect.arrayContaining(["statement-has-more", "change-not-asked"]));
  });

  it("names every word of an asked line that the brief does not give", () => {
    const line = (text: string) => plan(`${shell}\n  ${text}`);
    const width = { object: "d", field: "width", from: 900, to: 1000 };
    const words = (before: string, after: string, ...changes: Any[]) =>
      pair(line(before), line(after), { changes })
        .problems.filter((p: Any) => p.code === "statement-has-more")
        .map((p: Any) => p.detail);
    const door = "door id=d on p at 2000 width";
    // The same value in metres, other spacing and a comment are the same words.
    expect(words(`${door} 900`, `${door}  1m # wider`, width)).toEqual([]);
    expect(words(`${door} 900`, `${door} 1000 hinge right`, width)).toEqual([
      expect.stringContaining("+hinge, +right"),
    ]);
    // The same step once more, elsewhere in the line, is not the one that was asked for.
    expect(words("door id=d on p at 900 width 900", "door id=d on p at 1000 width 1000", width)).toHaveLength(1);
    expect(
      words("door id=d on p at 900 width 900", "door id=d on p at 1000 width 1000", width, {
        object: "d",
        field: "position",
        from: at(4000, 900),
        to: at(4000, 1000),
      }),
    ).toEqual([]);
    const label = (v: string) => `furniture desk id=d at (500,500) size 1200x600 label "${v}"`;
    const named = { object: "d", field: "label", from: "书桌", to: "办公 桌" };
    expect(words(label("书桌"), label("办公 桌"), named)).toEqual([]);
  });

  it("does not take a word of the brief for another field of the same line", () => {
    const door = (x: number, width: number) => plan(`${shell}\n  door id=d on p at ${x} width ${width}`);
    const changes = [{ object: "d", field: "width", from: 900, to: 1000 }];
    const s = pair(door(900, 900), door(1000, 1000), { changes });
    expect(row(s.changes, "change.1.door.d.position").cause.how).toBe("not asked");
  });

  it("says so where the drawing differs and no row can say where", () => {
    // The same two rooms the other way round: the schedule then lists them the other way round.
    const [top, left, a, b] = [...shell.split("\n")];
    const order = (...list: string[]) =>
      plan(["  schedule rooms", top, left, ...list, "  door on p at 2000 width 900"].join("\n"));
    const s = pair(order(a!, b!), order(b!, a!));
    expect([s.changes, s.unpaired]).toEqual([[], []]);
    expect(open(s)).toEqual([["drawing-differs", null]]);
    // The first page alone would not show it on another storey.
    const storey = (...list: string[]) => [top, left, ...list, "  door on p at 2000 width 900"].join("\n");
    const upper = (...list: string[]) =>
      plan(`  schedule rooms\n  level 1 "G" {\n${storey(a!, b!)}\n  }\n  level 2 "U" {\n${storey(...list)}\n  }`);
    expect(open(pair(upper(a!, b!), upper(b!, a!)))).toEqual([["drawing-differs", null]]);
  });

  it("does not pass a drawing it could not compare", () => {
    const changes = [{ object: "drawing", field: "name", from: "P", to: "Q" }];
    const s = pair(plan(shell), plan(shell).replace('"P"', '"Q"'), { changes });
    expect(codes(s)).toEqual(["drawing-not-compared"]);
  });

  it("still compares the drawing where the brief asks for a new object", () => {
    const sofa = (rest = "") => `${room}\n  furniture sofa id=s at (500,500) size 2000x900${rest}`;
    const bed = "\n  furniture bed id=n at (500,2000) size 900x1900";
    const changes = [{ object: "n", field: "exists", from: false, to: true }];
    const s = pair(plan(sofa()), plan(sofa() + bed), { changes });
    expect(s.problems).toEqual([]);
    expect(s.to_check).toContainEqual({ no: "change.1.furniture.n.exists", needs: expect.stringContaining("line 7") });
    expect(codes(pair(plan(sofa()), plan(sofa(" mirror") + bed), { changes }))).toEqual(["change-not-asked"]);
    expect(
      codes(pair(plan(sofa()), plan(`${sofa()}${bed}\n  furniture bed at (2000,2000) size 900x1900`), { changes })),
    ).toEqual(["change-not-asked"]);
  });

  it("raises a warning only the new draft has, and not one the plan expects", () => {
    const window = "  window id=west on bedroom.left at center width 1200\n  window id=east";
    const lit = C.source.replace("  window id=east", window);
    const changes = [{ object: "west", field: "exists", from: true, to: false }];
    const s = pair(lit, C.source, { changes });
    expect(open(s)).toEqual([["new-warning", "warning.W_BEDROOM_NO_WINDOW.bedroom"]]);
    const reason = C.source.replace("  room id=bedroom", '  expect W_BEDROOM_NO_WINDOW reason "later" room id=bedroom');
    expect(codes(pair(lit, reason, { changes }))).not.toContain("new-warning");
    expect(codes(pair(C.source, C.source))).toEqual([]);
  });

  it("says that no lock was looked at where the record named none", async () => {
    const host: Any = start({ parent: B.source, lock: [] });
    const client = fakeClient(host.record, server);
    host.propose(C.source);
    for (const tool of ["impact", "validate"]) await client(host.request(tool));
    const s = sheet("C", { record: host.save() });
    expect(s.last_checked).toMatchObject({ from: "checks", locked: [] });
    expect(toText(s)).toContain("every check in the record passed. No lock was checked, as the record names none");
  });

  it("does not end with 0 for a sheet that agrees and has something to settle", async () => {
    await withTmpDir((dir: string) => {
      const put = (name: string, text: string) => {
        writeFileSync(join(dir, name), text);
        return join(dir, name);
      };
      const { brief } = exampleInputs("C");
      const args = [
        put("new.arch", C.source.replace("width 1049", "width 900")),
        "--parent",
        put("old.arch", B.source),
        "--brief",
        put("brief.json", JSON.stringify(brief.value)),
      ];
      const made = main([...args, "--json"]);
      expect(made.code).toBe(1);
      const { code, output } = main([...args, "--check", put("sent.json", made.output)]);
      expect(code).toBe(1);
      expect(output).toContain("agrees with the drafts, the brief and the record. It is not settled:");
      expect(output).toContain("change-not-asked: change.1.door.inside.width");
    });
  });
});

it("reads the drafts, the brief and the record from files, and checks a sheet that comes back", async () => {
  await withTmpDir((dir: string) => {
    const put = (name: string, text: string) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const { brief, record, now } = exampleInputs("C");
    const own = [
      put("new.arch", `\ufeff${C.source}`),
      ...now.evidence.map((d: Any) => put(d.file, d.text)),
      "--parent",
      put("old.arch", B.source),
      "--brief",
      put("brief.json", JSON.stringify(brief.value, null, 2)),
    ];
    const calls = ["--record", put("calls.json", record.text), "--record-digest", record.digest];
    const text = main([...own, ...calls]);
    expect(text.code).toBe(0);
    expect(text.output).toContain("new.arch vC line 8");
    expect(text.output).toContain("check.impact.draft  not run (cancelled)");
    expect(main(own).output).toContain("check.impact.draft  unknown (no-record)");
    const sent = put("sent.json", main([...own, ...calls, "--json"]).output);
    expect(main([...own, ...calls, "--check", sent]).code).toBe(0);
    const bad = JSON.parse(readFileSync(sent, "utf8"));
    row(bad.checks, "check.impact.draft").status = "passed";
    const told = main([...own, ...calls, "--check", put("bad.json", JSON.stringify(bad))]);
    expect(told.code).toBe(1);
    expect(told.output).toContain("not-passed: check.impact.draft status, expected not run, found passed");
    expect(main([...own.slice(0, -1), put("other.json", JSON.stringify({ ...brief.value, changes: [] }))]).code).toBe(
      1,
    );
    const twice = put(
      "twice.json",
      '{"revision":"C","parent":"B",\n"reason":"x","keep":[{"object":"entry",\n"object":"east"}]}',
    );
    expect(() => main([...own.slice(0, -1), twice])).toThrow('writes the key "object" twice');
    for (const args of [
      [own[0]!],
      [...own, "--record", sent],
      [...own, "--check", sent, "--json"],
      ["A"],
      ["C", "--brief", sent],
    ])
      expect(() => main(args), args.join(" ")).toThrow("Usage");
  });
});
