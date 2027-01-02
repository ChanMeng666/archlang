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
    expect(codes(s)).toEqual(["change-not-asked"]);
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
