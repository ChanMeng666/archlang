/**
 * Widening one placed bedroom set, or the component behind it, under three host grants (card AF35). What an
 * edit reached is read from the resolved plans on every storey. Each proposal resolves each side once more
 * than `impact()` does.
 */
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { edit, impact, makeVirtualWorld } from "../src/index.js";
import {
  bare,
  folderStore,
  localEdit,
  localScope,
  namedKit,
  openGrant,
  present,
  secondBedroom,
  sharedEdit,
  sharedScope,
  shippedKit,
  // @ts-expect-error plain repository example outside the TypeScript program
} from "../tools/editor-host/shared-set.mjs";

type Kit = { entry: string; files: Record<string, string> };
type Row = { level: number | null; id: string; change: string };
type Reason = { code: string; ids?: string[]; rows?: Row[]; paths?: string[] };

const ENTRY = "kit-of-parts.arch";
const SETS = "lib/furniture-sets.arch";
const kit: Kit = namedKit();
const local = { scope: localScope, edits: localEdit };
const codes = (r: { reasons: Reason[] }) => r.reasons.map((x) => x.code);
const ids = (rows: Row[]) => rows.map((x) => `${x.level} ${x.id}`).sort();
const reason = (r: { reasons: Reason[] }, code: string) => r.reasons.find((x) => x.code === code);
const withText = (base: Kit, file: string, change: (text: string) => string): Kit => {
  const text = change(base.files[file]!);
  expect(text).not.toBe(base.files[file]);
  return { ...base, files: { ...base.files, [file]: text } };
};

suite("one request under three grants", () => {
  it("changes two pieces of one set when one set is granted", () => {
    const result = openGrant(kit, { scope: localScope, protect: secondBedroom, choose: true }).propose(localEdit);
    expect(result).toMatchObject({ answer: "next-draft", reasons: [], imports: [] });
    expect(result.writes).toEqual([{ file: ENTRY, line: 71, old: "bedroom_set(1600)", new: "bedroom_set(1800)" }]);
    expect(result.changed).toEqual([
      { level: 3, id: "main_set.bed", change: "changed" },
      { level: 3, id: "main_set.far", change: "changed" },
    ]);
    expect(result.lock).toMatchObject({ ok: true, checked: true, violations: [], refused: [] });
    expect(result.users.filter((u: { component: string }) => u.component === "bedroom_set")).toEqual([
      { level: 3, instance: "bed2_set", component: "bedroom_set" },
      { level: 3, instance: "main_set", component: "bedroom_set" },
    ]);
  }, 30_000);

  it("fails the lock when the shared component is changed, and keeps the local way open", () => {
    const grant = openGrant(kit, { scope: sharedScope, protect: secondBedroom, choose: true, write: true });
    const result = grant.propose(sharedEdit, local);
    expect(result.answer).toBe("refused");
    // The entry file is the same text. The import is what changed, and four pieces with it.
    expect(result.candidate.files[ENTRY]).toBe(kit.files[ENTRY]);
    expect(result.imports).toEqual([SETS]);
    expect(ids(result.changed)).toEqual(["3 bed2_set.bed", "3 bed2_set.far", "3 main_set.bed", "3 main_set.far"]);
    expect(result.reasons).toEqual([{ code: "lock-changed", ids: ["bed2_set.bed", "bed2_set.far"] }]);
    // `impact.ok` says the comparison ran. Only the lock says that it failed.
    expect(result.impact.ok).toBe(true);
    expect(result.lock.ok).toBe(false);
    expect(result.alternative).toMatchObject({ answer: "in-scope", needs: localScope, reasons: [] });
    expect(ids(result.alternative.changed)).toEqual(["3 main_set.bed", "3 main_set.far"]);
    // Offered, never chosen.
    const files = new Map(Object.entries(kit.files));
    const store = { read: (p: string) => files.get(p), write: (p: string, t: string) => files.set(p, t) };
    for (const r of [result, result.alternative])
      expect(grant.commit(store, r)).toEqual({ written: false, code: "not-chosen" });
    expect(Object.fromEntries(files)).toEqual(kit.files);
  }, 30_000);

  it("offers no alternative that fails too", () => {
    const grant = openGrant(kit, { scope: sharedScope, protect: [...secondBedroom, "main_set.bed"] });
    expect(grant.propose(sharedEdit, local).alternative).toBeNull();
  }, 30_000);

  it("lets a trial neither choose nor write, whatever its caller changes", () => {
    const grant = openGrant(kit, { scope: localScope, protect: secondBedroom, write: true });
    const result = grant.propose(localEdit);
    expect(result).toMatchObject({ answer: "try-only", reasons: [] });
    result.answer = "next-draft";
    const store = {
      read: (p: string) => kit.files[p],
      write: () => {
        throw new Error("written");
      },
    };
    expect(grant.commit(store, result)).toEqual({ written: false, code: "not-chosen" });
    // Choosing is not writing.
    const chooser = openGrant(kit, { scope: localScope, protect: secondBedroom, choose: true });
    expect(chooser.commit(store, chooser.propose(localEdit))).toEqual({ written: false, code: "no-write" });
    // Another grant's draft is not this one's.
    const writer = openGrant(kit, { scope: localScope, choose: true, write: true });
    expect(writer.commit(store, chooser.propose(localEdit))).toEqual({ written: false, code: "not-chosen" });
  }, 30_000);
});

suite("what a lock protects", () => {
  it("a lock on the room does not hold what stands in it", () => {
    const result = openGrant(kit, { scope: sharedScope, protect: ["r_bed2"], choose: true }).propose(sharedEdit);
    expect(result.lock).toMatchObject({ ok: true, checked: true });
    expect(ids(result.changed)).toContain("3 bed2_set.bed");
    expect(result.answer).toBe("next-draft");
  }, 30_000);

  it("the plan as shipped has no ids to lock, and its pieces are not paired by order", () => {
    const shipped: Kit = shippedKit();
    const grant = openGrant(shipped, { scope: localScope, protect: ["bed2_set.double_bed_2"], choose: true });
    const result = grant.propose(localEdit);
    expect(result.answer).toBe("unknown");
    expect(result.lock.refused).toMatchObject([{ code: "E_LOCK_UNNAMED", id: "bed2_set.double_bed_2" }]);
    expect(codes(result)).toEqual(["lock-refused", "unattributed"]);
    expect(ids(reason(result, "unattributed")!.rows!)).toEqual(["3 main_set.double_bed_2", "3 main_set.nightstand_3"]);
    // Without the lock it is still unknown which piece is which.
    expect(codes(openGrant(shipped, { scope: localScope }).propose(localEdit))).toEqual(["unattributed"]);
  }, 30_000);

  it("a locked piece is held to every field, also where the compiler's lock passes", () => {
    const grant = openGrant(kit, { scope: sharedScope, protect: ["bed2_set.bed"], choose: true });
    const bed = "size 2000 x bw rotate 270";
    const label = grant.propose([{ file: SETS, old: bed, new: `${bed} label "King"` }]);
    expect(label.lock.ok).toBe(true);
    expect(label).toMatchObject({ answer: "refused", reasons: [{ code: "lock-changed", ids: ["bed2_set.bed"] }] });
    const roomy = withText(kit, SETS, (t) => t.replace(bed, `${bed} clear front 600`));
    const clear = openGrant(roomy, { scope: sharedScope, protect: ["bed2_set.bed"], choose: true }).propose([
      { file: SETS, old: " clear front 600", new: "" },
    ]);
    expect(clear.lock.ok).toBe(false);
    expect(clear).toMatchObject({ answer: "refused", reasons: [{ code: "lock-changed", ids: ["bed2_set.bed"] }] });
  }, 30_000);

  it("a comparison that did not finish is no pass", () => {
    const partial = (change: (report: ReturnType<typeof impact>) => object) =>
      openGrant(kit, {
        scope: localScope,
        protect: secondBedroom,
        choose: true,
        compare: (...args: Parameters<typeof impact>) => change(impact(...args)),
      }).propose(localEdit);
    expect(partial((report) => report).answer).toBe("next-draft");
    expect(partial((report) => ({ ...report, lock: { ...report.lock, ok: false, checked: false } }))).toMatchObject({
      answer: "unknown",
      reasons: [{ code: "lock-unchecked" }],
    });
    expect(partial((report) => ({ ...report, id_deltas: { status: "undecided", reason: "budget" } }))).toMatchObject({
      answer: "unknown",
      reasons: [{ code: "ids-not-compared" }],
    });
  }, 30_000);

  it("the ids are all that the named plan adds", () => {
    const strip = (t: string) => t.replaceAll(" id=near", "").replaceAll(" id=bed ", " ").replaceAll(" id=far", "");
    const shipped: Kit = shippedKit();
    expect({ ...kit.files, [SETS]: strip(kit.files[SETS]!) }).toEqual(shipped.files);
  });

  it("`edit()` is no way to do this: it refuses a plan with an import", () => {
    expect(
      edit(kit.files[ENTRY]!, kit.files[ENTRY]!, { room: "r_main", set: "size.w=3700", old: "3600" }),
    ).toMatchObject({
      ok: false,
      reason: "imports",
    });
  });
});

suite("a scope is read from the resolved plan", () => {
  const upstairs = withText(kit, ENTRY, (t) =>
    t.replace(
      "\n  title {",
      `
  level 4 "Fourth floor" height 2900 {
    room id=r_up at (0,Y2) size X1 x (D - Y2) label "Upper bedroom" uses bedroom
    walls from rooms exterior E partition P
    door id=d_up on r_up.right at 900 from start width 900
    window on r_up.bottom width 1600
    place bedroom_set(1600) as main_set at (e, 5150)
  }

  title {`,
    ),
  );

  it("a storey that was not granted stops a shared change", () => {
    const result = openGrant(upstairs, { scope: sharedScope, choose: true }).propose(sharedEdit);
    expect(result.answer).toBe("refused");
    expect(codes(result)).toEqual(["outside-scope"]);
    expect(ids(reason(result, "outside-scope")!.rows!)).toEqual(["4 main_set.bed", "4 main_set.far"]);
    // Granted by name and storey, the same edit passes.
    const instances = [...sharedScope.instances, { level: 4, instance: "main_set" }];
    const wider = openGrant(upstairs, { scope: { ...sharedScope, instances }, choose: true });
    expect(wider.propose(sharedEdit).answer).toBe("next-draft");
  }, 30_000);

  it("the same name on two storeys is two sets", () => {
    // The old text stands twice now, so the edit has to say which one it means.
    const plain = openGrant(upstairs, { scope: localScope, choose: true });
    expect(plain.propose(localEdit)).toMatchObject({ answer: "refused", reasons: [{ code: "old-text-not-unique" }] });
    const up = {
      file: ENTRY,
      old: "(1600) as main_set at (e, 5150)\n  }",
      new: "(1800) as main_set at (e, 5150)\n  }",
    };
    const wrong = plain.propose([up]);
    expect(codes(wrong)).toEqual(["outside-statement", "outside-scope"]);
    const down = {
      file: ENTRY,
      old: "(1600) as main_set at (e, 5150)\n    place single",
      new: "(1800) as main_set at (e, 5150)\n    place single",
    };
    expect(plain.propose([down])).toMatchObject({ answer: "next-draft" });
    // The compiler's lock reads the lowest storey. The one upstairs is held all the same.
    const both = { ...sharedScope, instances: [...sharedScope.instances, { level: 4, instance: "main_set" }] };
    const shared = openGrant(upstairs, { scope: both, protect: ["main_set.near"], choose: true });
    const moveNear = { file: SETS, old: "id=near at (0, 0)", new: "id=near at (0, 50)" };
    expect(reason(shared.propose([moveNear]), "lock-changed")).toEqual({
      code: "lock-changed",
      ids: ["main_set.near"],
    });
  }, 30_000);

  it("a lock on a storey above holds where only that storey changed", () => {
    const grant = openGrant(upstairs, {
      scope: { kind: "instance", level: 4, instance: "main_set" },
      protect: ["main_set.bed"],
      choose: true,
    });
    const up = {
      file: ENTRY,
      old: "(1600) as main_set at (e, 5150)\n  }",
      new: "(1800) as main_set at (e, 5150)\n  }",
    };
    const result = grant.propose([up]);
    expect(result.lock).toMatchObject({ ok: true, lowest_only: ["main_set.bed"] });
    expect(result).toMatchObject({ answer: "refused", reasons: [{ code: "lock-changed", ids: ["main_set.bed"] }] });
  }, 30_000);

  it("one changed line can reach more than it says, and a harmless one is still not granted", () => {
    const grant = openGrant(kit, { scope: localScope, choose: true });
    // One line, and every room moves.
    const line = grant.propose([{ file: ENTRY, old: "let Y2 = 4500", new: "let Y2 = 4600" }]);
    expect(codes(line)).toContain("outside-scope");
    expect(ids(reason(line, "outside-scope")!.rows!)).toContain("3 r_main");
    // An instance grant does not reach the library, even where nothing drawn changes.
    const quiet = grant.propose([{ file: SETS, old: "# Child's bedroom", new: "# A child's bedroom" }]);
    expect(codes(quiet)).toEqual(["outside-statement", "import-changed"]);
    expect(quiet.changed).toEqual([]);
    const title = grant.propose([{ file: ENTRY, old: 'revision "A"', new: 'revision "B"' }]);
    expect(ids(reason(title, "outside-scope")!.rows!)).toEqual(["3 storey settings"]);
  }, 30_000);

  it("an edit cannot carry a second statement along", () => {
    const [{ file, old }] = localEdit;
    const more = "bedroom_set(1800) as main_set at (e, 5150)\n    place bedroom_set(1600)";
    const extra = openGrant(kit, { scope: localScope, choose: true }).propose([
      { file, old: `${old} as main_set`, new: `${more} as spare` },
    ]);
    expect(codes(extra)).toEqual(expect.arrayContaining(["outside-statement", "outside-scope"]));
    const lib = openGrant(kit, { scope: sharedScope, choose: true }).propose([
      { file: SETS, old: "let NIGHT = 450", new: "let NIGHT = 500" },
    ]);
    expect(codes(lib)).toEqual(expect.arrayContaining(["outside-statement", "outside-scope"]));
  }, 30_000);

  it("a definition may grow lines without moving what follows it", () => {
    const grant = openGrant(kit, { scope: sharedScope, choose: true });
    const [first, last] = sharedEdit;
    const result = grant.propose([{ ...first, new: `size 2000 x\n      (bw + 200)` }, last]);
    expect(result.answer).toBe("next-draft");
    expect(ids(result.changed)).toEqual(["3 bed2_set.bed", "3 bed2_set.far", "3 main_set.bed", "3 main_set.far"]);
  }, 30_000);

  // Turned, mirrored and without storeys; a Chinese comment ahead of both calls; the component in the same file.
  for (const turn of ["", " rotate 90", " rotate 180", " mirror x", " mirror y"])
    it(`one of two sets${turn}, in a plan with no storeys`, () => {
      const source = `plan "Two" {
  units mm
  # 卧室 pair(1600)?
  component pair(bw) {
    furniture double_bed id=bed at (0, 0) size 2000 x bw
    furniture nightstand id=far at (0, bw) size 400 x 450
  }
  room id=a at (0,0) size 14000x14000 label "A"
  place pair(1600) as one at (3000, 3000)${turn}
  place pair(1600) as two at (9000, 9000)${turn}
}
`;
      const plan: Kit = { entry: "two.arch", files: { "two.arch": source } };
      const edits = [{ file: "two.arch", old: "pair(1600) as one", new: "pair(1800) as one" }];
      const scope = { kind: "instance", level: null, instance: "one" };
      const result = openGrant(plan, { scope, protect: ["two.bed", "two.far", "a"], choose: true }).propose(edits);
      expect(result.reasons).toEqual([]);
      expect(ids(result.changed)).toEqual(["null one.bed", "null one.far"]);
      const definition = { kind: "definition", file: "two.arch", component: "pair" };
      const both = [
        { level: null, instance: "one" },
        { level: null, instance: "two" },
      ];
      const whole = [
        { file: "two.arch", old: "2000 x bw", new: "2000 x (bw + 200)" },
        { file: "two.arch", old: "at (0, bw)", new: "at (0, bw + 200)" },
      ];
      const one = openGrant(plan, { scope: { ...definition, instances: both.slice(0, 1) } }).propose(whole);
      expect(ids(reason(one, "outside-scope")!.rows!)).toEqual(["null two.bed", "null two.far"]);
      const all = openGrant(plan, { scope: { ...definition, instances: both }, protect: ["two.bed"] }).propose(whole);
      expect(all.reasons).toEqual([{ code: "lock-changed", ids: ["two.bed"] }]);
    }, 30_000);

  const small = (body: string): Kit => ({
    entry: "a.arch",
    files: { "a.arch": `plan "Small" {\n  units mm\n${body}\n}\n` },
  });
  const one = { kind: "instance", level: null, instance: "s" };
  const table = "  component c(w) { furniture table id=t at (0,0) size w x 900 }";
  const hall = `  room id=a at (0,0) size 14000x14000 label "A"`;
  for (const [name, body, rows] of [
    [
      "a wall of the set",
      `  component c(w) { wall partition id=w thickness 100 { (0,0) (w,0) } }\n${hall}\n  place c(2000) as s at (3000,3000)`,
      ["null s.w", "null wall s.w"],
    ],
    [
      "the walls drawn from the set's rooms",
      `  component c(w) {\n    room id=r at (0,0) size w x 3000 label "R"\n    room id=q at (w,0) size 3000x3000 label "Q"\n    walls from rooms exterior 200 partition 100\n  }\n  place c(2000) as s at (0,0)\n  room id=v at (9000,0) size 3000x3000 label "V"`,
      ["null s.q", "null s.r", "null s.walls_1", "null wall s.exterior", "null wall s.r|q"],
    ],
    [
      "a set inside the set",
      `${table.replace(" c(", " d(")}\n  component c(w) { place d(w) as n at (w,0) }\n${hall}\n  place c(2000) as s at (3000,3000)`,
      ["null instance s.n", "null s.n.t"],
    ],
    [
      "a storey with a wall to demolish",
      `${table}\n${hall}\n  place c(2000) as s at (3000,3000)\n  wall partition id=old thickness 100 status demolish { (9000,9000) (12000,9000) }`,
      ["null s.t"],
    ],
    ["a set in a zone", `${table}\n${hall}\n  zone z {\n    place c(2000) as s at (3000,3000)\n  }`, ["null s.t"]],
  ] as const)
    it(`a grant for one set covers ${name}`, () => {
      const result = openGrant(small(body), { scope: one, choose: true }).propose([
        { file: "a.arch", old: "c(2000)", new: "c(2500)" },
      ]);
      expect(result).toMatchObject({ answer: "next-draft", reasons: [] });
      expect(ids(result.changed)).toEqual(rows);
    }, 30_000);

  it("a demolished wall outside the grant is compared too", () => {
    const old = small(
      `${table}\n${hall}\n  place c(2000) as s at (3000,3000)\n  wall partition id=old thickness 100 status demolish { (9000,9000) (12000,9000) }`,
    );
    const moved = openGrant(old, { scope: one, choose: true }).propose([
      { file: "a.arch", old: "(12000,9000)", new: "(12500,9000)" },
    ]);
    expect(ids(reason(moved, "outside-scope")!.rows!)).toEqual(["null old", "null wall old"]);
  }, 30_000);

  it("a keep that breaks stops the draft, though no diagnostic says so", () => {
    const plan = small(`  component c(w) { room id=r at (0,0) size w x 3000 label "R" }
  place c(3000) as s at (0,0)
  place c(3000) as u at (9000,0)
  keep equal width s.r u.r`);
    const result = openGrant(plan, { scope: one, choose: true }).propose([
      { file: "a.arch", old: "c(3000) as s", new: "c(2500) as s" },
    ]);
    expect(result.impact.diagnostics.broke).toEqual([]);
    expect(result).toMatchObject({
      answer: "refused",
      reasons: [{ code: "new-findings", broke: ["equal width s.r u.r"] }],
    });
  }, 30_000);

  it("leaves out where a value stands in the text, never a line that is drawn", () => {
    const span = { start: 1, end: 2 };
    const drawn = { datum: { line: [{ x: 0, y: 0 }] }, clearSpan: 400, arc: { start: 0, end: 90 } };
    expect(bare({ line: 7, span, _rotateSpan: span, spans: [span], ...drawn })).toEqual(drawn);
  });

  it("a draft that does not resolve, or that brings a new finding, is not the next one", () => {
    const grant = openGrant(kit, { scope: localScope, protect: secondBedroom, choose: true });
    const to = (next: string) => grant.propose([{ ...localEdit[0], new: next }]);
    expect(to("bedroom_set(nothing)")).toMatchObject({
      answer: "unknown",
      reasons: [{ code: "cannot-resolve", side: "candidate" }],
    });
    // Too wide for the room: the far nightstand runs into the wall.
    expect(codes(to("bedroom_set(2600)"))).toEqual(["new-findings"]);
  }, 30_000);
});

suite("old text and files", () => {
  it("refuses an old value that is gone, or stands twice, or is no edit", () => {
    const grant = openGrant(kit, { scope: localScope, choose: true });
    const propose = (e: object) => codes(grant.propose([{ ...localEdit[0], ...e }]));
    expect(propose({ old: "bedroom_set(1500)" })).toEqual(["old-text-gone"]);
    expect(propose({ old: "place bedroom_set(" })).toEqual(["old-text-not-unique"]);
    expect(propose({ new: "bedroom_set(1600)" })).toEqual(["bad-edit"]);
    expect(propose({ file: "lib/other.arch" })).toEqual(["bad-edit"]);
    expect(propose({ file: "toString" })).toEqual(["bad-edit"]);
    expect(codes(grant.propose([]))).toEqual(["no-edit"]);
    expect(codes(grant.propose([localEdit[0], { file: ENTRY, old: "set(1600) as", new: "set(1700) as" }]))).toEqual([
      "edits-overlap",
    ]);
  }, 30_000);

  const FOLDER = fileURLToPath(new URL("../examples/showcase/", import.meta.url));
  const names = Object.keys(kit.files);
  const bytes = (dir: string) => Object.fromEntries(names.map((n) => [n, readFileSync(join(dir, n)).toString("hex")]));

  it("writes one file, and puts every byte back", () => {
    const shipped = bytes(FOLDER);
    const dir = mkdtempSync(join(tmpdir(), "shared-set-"));
    try {
      cpSync(join(FOLDER, "lib"), join(dir, "lib"), { recursive: true });
      for (const [name, text] of Object.entries(kit.files)) writeFileSync(join(dir, name), text);
      const before = bytes(dir);
      const store = folderStore(dir);
      const open = () => openGrant(kit, { scope: localScope, protect: secondBedroom, choose: true, write: true });
      const grant = open();
      expect(grant.revert(store)).toEqual({ written: false, code: "nothing-to-revert" });
      const draft = grant.propose(localEdit);
      expect(bytes(dir)).toEqual(before);

      // Any file the plan reads: the entry, the edited library, or one that has nothing to do with it.
      for (const name of [ENTRY, SETS, "lib/kitchens.arch"]) {
        writeFileSync(join(dir, name), `${kit.files[name]}\n`);
        const now = bytes(dir);
        expect(grant.commit(store, draft)).toEqual({ written: false, code: "stale", paths: [name] });
        expect(bytes(dir)).toEqual(now);
        writeFileSync(join(dir, name), kit.files[name]!);
      }
      rmSync(join(dir, "lib/bathrooms.arch"));
      expect(grant.commit(store, draft)).toMatchObject({ code: "stale", paths: ["lib/bathrooms.arch"] });
      writeFileSync(join(dir, "lib/bathrooms.arch"), Buffer.from([0xff, 0xfe]));
      expect(grant.commit(store, draft)).toMatchObject({ code: "stale", paths: ["lib/bathrooms.arch"] });
      writeFileSync(join(dir, "lib/bathrooms.arch"), kit.files["lib/bathrooms.arch"]!);

      // What the caller does to the draft does not reach the file.
      draft.candidate.files[ENTRY] = "gone";
      expect(grant.commit(store, draft)).toEqual({ written: true, file: ENTRY });
      const after = bytes(dir);
      expect(readdirSync(dir).sort()).toEqual([ENTRY, "lib"]);
      expect(names.filter((n) => after[n] !== before[n])).toEqual([ENTRY]);
      expect(readFileSync(join(dir, ENTRY), "utf8")).toBe(
        kit.files[ENTRY]!.replace("bedroom_set(1600)", "bedroom_set(1800)"),
      );
      expect(grant.commit(store, draft)).toMatchObject({ written: false, code: "already-written" });
      // The plan is another one now, so an older grant writes nothing over it.
      const old = open();
      expect(old.commit(store, old.propose(localEdit))).toMatchObject({ code: "stale", paths: [ENTRY] });

      writeFileSync(join(dir, SETS), `${kit.files[SETS]}\n`);
      expect(grant.revert(store)).toEqual({ written: false, code: "stale", paths: [SETS] });
      writeFileSync(join(dir, SETS), kit.files[SETS]!);
      expect(grant.revert(store)).toEqual({ written: true, file: ENTRY });
      expect(bytes(dir)).toEqual(before);
      expect(bytes(FOLDER)).toEqual(shipped);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("a write that fails leaves the folder as it was", () => {
    const dir = mkdtempSync(join(tmpdir(), "shared-set-"));
    try {
      // A folder where the plan should be: the temporary file is written, and the rename onto it fails.
      mkdirSync(join(dir, "plan.arch", "kept"), { recursive: true });
      expect(() => folderStore(dir).write("plan.arch", "text")).toThrow();
      expect(readdirSync(dir)).toEqual(["plan.arch"]);
      expect(readdirSync(join(dir, "plan.arch"))).toEqual(["kept"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // A store that throws has written nothing, so there is nothing to take back and the draft can go in later.
    const grant = openGrant(kit, { scope: localScope, choose: true, write: true });
    const draft = grant.propose(localEdit);
    const read = (path: string) => kit.files[path];
    const broken = {
      read,
      write: () => {
        throw new Error("disk full");
      },
    };
    expect(() => grant.commit(broken, draft)).toThrow("disk full");
    expect(grant.revert(broken)).toEqual({ written: false, code: "nothing-to-revert" });
    expect(grant.commit({ read, write: () => {} }, draft)).toEqual({ written: true, file: ENTRY });
  }, 30_000);

  it("keeps CRLF, a byte order mark and what stands beside the number", () => {
    const crlf: Kit = {
      entry: ENTRY,
      files: Object.fromEntries(Object.entries(kit.files).map(([n, t]) => [n, `\uFEFF${t.replaceAll("\n", "\r\n")}`])),
    };
    const result = openGrant(crlf, { scope: localScope, protect: secondBedroom, choose: true }).propose(localEdit);
    expect(result.reasons).toEqual([]);
    expect(result.candidate.files[ENTRY]).toBe(crlf.files[ENTRY]!.replace("bedroom_set(1600)", "bedroom_set(1800)"));
  }, 30_000);
});

it("`impact` on the two folders gives the same rows as the host", () => {
  const grant = openGrant(kit, { scope: sharedScope, protect: secondBedroom });
  const { candidate, changed } = grant.propose(sharedEdit);
  const report = impact(kit.files[ENTRY]!, candidate.files[ENTRY], {
    beforeWorld: makeVirtualWorld(kit.files),
    world: makeVirtualWorld(candidate.files),
    lock: secondBedroom,
  });
  expect(report.changed.map((c) => c.id).sort()).toEqual(changed.map((c: Row) => c.id).sort());
  expect(report.lock?.violations.map((v) => v.id)).toEqual(["bed2_set.bed", "bed2_set.far"]);
}, 30_000);

it("says what it wrote, reached and refused", () => {
  const grant = openGrant(kit, { scope: sharedScope, protect: secondBedroom, choose: true });
  const text: string = present("Shared", grant.propose(sharedEdit, local));
  expect(text.split("\n").slice(0, 5)).toEqual([
    "Shared: refused",
    "  writes    lib/furniture-sets.arch:17  size 2000 x bw → size 2000 x (bw + 200)",
    "  writes    lib/furniture-sets.arch:18  at (0, NIGHT + bw) → at (0, NIGHT + bw + 200)",
    "  changes   bed2_set.bed (storey 3), bed2_set.far (storey 3), main_set.bed (storey 3), main_set.far (storey 3)",
    "  because   lock-changed: bed2_set.bed, bed2_set.far",
  ]);
  expect(text).toContain("with a grant for one set: in-scope");
}, 30_000);

suite("a wall in the granted set that takes floor from a room outside it", () => {
  const library = (fixed: number) => `plan "Parts" {
  component screen(t) {
    wall id=w partition thickness t { (0,0) (0,2000) }
  }
  component fixed() {
    wall id=w partition thickness ${fixed} { (0,0) (0,2000) }
  }
}
`;
  const plan = `plan "Hall" {
  import "parts.arch": screen, fixed
  room id=hall at (0,0) size 6000x4000
  place screen(100) as one at (2000,1000)
  place fixed() as two at (4000,1000)
}
`;
  const screen = [{ file: "hall.arch", old: "screen(100)", new: "screen(200)" }];
  const scope = (level: number | null) => ({ kind: "instance", level, instance: "one" });
  const ask = (text: string, level: number | null) =>
    openGrant(
      { entry: "hall.arch", files: { "hall.arch": text, "parts.arch": library(100) } },
      { scope: scope(level), choose: true },
    ).propose(screen);

  it("names the room, by storey, and the grant still covers the wall", () => {
    const net = { before: 23.6, after: 23.4, delta: -0.2 };
    const row = ask(plan, null);
    expect(row).toMatchObject({ answer: "next-draft", reasons: [] });
    expect(row.netAreas).toEqual([{ level: null, id: "hall", name: "hall", net_area_m2: net }]);
    expect(present("screen", row)).toContain("net area  hall (23.6 → 23.4 m²)");
    const body = plan.slice(plan.indexOf("  room"), plan.lastIndexOf("}"));
    const head = plan.slice(0, plan.indexOf("  room"));
    const plain = body.replace("screen(100)", "screen(150)");
    const two = ask(`${head}level 1 {\n${plain}}\nlevel 2 {\n${body}}\n}\n`, 2);
    expect(two.netAreas).toEqual([{ level: 2, id: "hall", name: "hall", net_area_m2: net }]);
    expect(present("screen", two)).toContain("net area  hall on storey 2 (23.6 → 23.4 m²)");
  });
});
