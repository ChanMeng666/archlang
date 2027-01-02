/** A reissued detail (AF139): which objects it reaches, which earlier confirmations still hold, and what has to be asked. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
// @ts-expect-error plain Node example outside the TypeScript program
import { load, main, review } from "../tools/quantity-review/evidence.mjs";

type Json = any;
const file = "tools/quantity-review/reissue.json";
const record = load(file);

const edit = (change: (copy: Json) => void, from = record) => {
  const copy = structuredClone(from);
  change(copy);
  return copy;
};
const at = (sheet: string, revision: string, place: string) => ({ sheet, revision, at: place });
const five = (revision: string) => at("D-5", revision, "detail 5");
const say = (id: string, place: Json, value: Json, more: Json = {}) => ({
  id,
  in: place,
  property: "layers",
  value,
  unit: "layer",
  kind: "note",
  scope: { referring: true },
  ...more,
});
const yes = (id: string, object: string, value: number, ...saw: Json[]) => ({
  id,
  object,
  property: "layers",
  value,
  unit: "layer",
  by: "estimator",
  saw,
});
const without = (list: Json[], id: string) => list.filter((row) => row.id !== id);

const fact = (report: Json, object: string, property = "layers") =>
  report.facts.find((f: Json) => f.object === object && f.property === property);
const states = (report: Json) => report.facts.map((f: Json) => [f.object, f.status, f.value]);
const holds = (report: Json) => report.confirmations.filter((c: Json) => c.holds).map((c: Json) => c.id);
const asked = (report: Json, kind: string) => report.toClarify.filter((q: Json) => q.kind === kind);
/** Nothing that is open may look finished. */
const expectOpen = (report: Json, kind: string, object?: string) => {
  const items = asked(report, kind);
  expect(items, kind).not.toEqual([]);
  if (object) expect(items.some((q: Json) => q.objects.includes(object))).toBe(true);
  for (const q of items) expect(q.settledBy).toBeTruthy();
  expect(report.settled).toBe(false);
};

/** One current detail, one layer, before any reissue. */
const first = edit((r) => {
  r.issues = r.issues.filter((i: Json) => i.revision !== "B");
  r.statements = r.statements.filter((s: Json) => s.in.revision !== "B");
});

it("has nothing to ask before the reissue", () => {
  const report = review(first);
  expect(states(report)).toEqual([
    ["beam-1", "confirmed", 1],
    ["beam-2", "confirmed", 1],
    ["beam-3", "confirmed", 1],
  ]);
  expect(report).toMatchObject({ complete: true, settled: true, toClarify: [], count: { total: 3, atLeast: 3 } });
});

it("reopens the two objects that use the changed detail and leaves the third", () => {
  const report = review(record);
  expect(states(report)).toEqual([
    ["beam-1", "changed", 2],
    ["beam-2", "changed", 2],
    ["beam-3", "confirmed", 1],
  ]);
  expect(holds(report)).toEqual(["c3"]);
  expect(report.toClarify).toHaveLength(1);
  const [item] = report.toClarify;
  expect(item).toMatchObject({ kind: "changed", objects: ["beam-1", "beam-2"] });
  expect(item.values.map((v: Json) => [v.value, v.sheet, v.revision, v.at])).toEqual([
    [1, "D-5", "A", "detail 5"],
    [2, "D-5", "B", "detail 5"],
  ]);
  // Looking at B settles one of them.
  const again = review(edit((r) => r.confirmations.push(yes("c4", "beam-1", 2, five("B")))));
  expect(fact(again, "beam-1")).toMatchObject({ status: "confirmed", value: 2, confirmedBy: ["c4"] });
  expect(again.toClarify[0].objects).toEqual(["beam-2"]);
});

it("separates a statement that a reissue withdrew from two that are both current", () => {
  // Replaced: one value, and the old one is kept beside it.
  const replaced = fact(review(record), "beam-1");
  expect(replaced.sources.map((s: Json) => s.statement)).toEqual(["five-B"]);
  expect(replaced.withdrawn.map((s: Json) => s.statement)).toEqual(["five-A"]);
  // The structural sheet says something else today. Neither sheet wins by its number.
  const both = edit((r) => {
    r.statements.push(say("plan", at("S-1", "P1", "line 1"), 1, { scope: { objects: ["beam-1"] } }));
    r.confirmations = [];
  });
  const report = review(both);
  expect(fact(report, "beam-1")).toMatchObject({ status: "conflict", value: null, unit: null });
  const [item] = asked(report, "conflict");
  expect(item.objects).toEqual(["beam-1"]);
  expect(item.values.map((v: Json) => [v.value, v.sheet])).toEqual([
    [2, "D-5"],
    [1, "S-1"],
  ]);
  expect(fact(report, "beam-2")).toMatchObject({ status: "changed", value: 2 });
  // It ends when somebody looks at both, not at one.
  const seenOne = edit((r) => r.confirmations.push(yes("c9", "beam-1", 2, five("B"))), both);
  expect(fact(review(seenOne), "beam-1").status).toBe("conflict");
  const seenBoth = edit(
    (r) => r.confirmations.push(yes("c9", "beam-1", 2, five("B"), at("S-1", "P1", "line 1"))),
    both,
  );
  expect(fact(review(seenBoth), "beam-1")).toMatchObject({ status: "confirmed", value: 2 });
  const split = edit((r) => {
    r.confirmations.push(yes("c10", "beam-1", 1, five("B"), at("S-1", "P1", "line 1")));
  }, seenBoth);
  expect(fact(review(split), "beam-1")).toMatchObject({ status: "conflict", value: null });
});

it("counts one object once however often it is drawn, and two alike as two", () => {
  const report = review(first);
  expect(report.objects[0].drawn.map((d: Json) => d.sheet)).toEqual(["A-1", "S-1"]);
  expect(report.count).toEqual({ total: 3, atLeast: 3 });
  const nameless = review(edit((r) => delete r.drawn[1].object, first));
  expect(nameless.count).toEqual({ total: null, atLeast: 3 });
  expectOpen(nameless, "unmapped");
  const shared = review(edit((r) => void Object.assign(r.drawn[2].in, { at: "grid A" }), first));
  expect(shared.count).toEqual({ total: null, atLeast: 2 });
  expectOpen(shared, "unmapped", "beam-2");
  const absent = review(edit((r) => r.drawn.pop(), first));
  expect(absent.count).toEqual({ total: null, atLeast: 2 });
  expectOpen(absent, "not drawn", "beam-3");
});

it("does not accept one page as the whole set", () => {
  const onePage = edit((r) => {
    r.issues = r.issues.filter((i: Json) => i.sheet === "A-1");
    r.drawn = r.drawn.filter((d: Json) => d.in.sheet === "A-1");
    r.references = r.references.filter((d: Json) => d.in.sheet === "A-1");
    r.statements = [];
  });
  const report = review(onePage);
  expect(report.complete).toBe(false);
  expect(report.gaps.map((g: Json) => [g.sheet, g.reason])).toEqual([
    ["S-1", "not received"],
    ["D-5", "not received"],
  ]);
  expect(report.count).toEqual({ total: null, atLeast: 3 });
  expect(holds(report)).toEqual([]);
  expectOpen(report, "callout", "beam-2");
  const unknown = review(edit((r) => delete r.expected, first));
  expect(unknown).toMatchObject({ complete: false, settled: false, count: { total: null, atLeast: 3 } });
  // B was announced and never sent, so A no longer counts and nothing replaces it yet.
  const waiting = review(
    edit((r) => {
      r.issues.push({ ...five("B"), received: false, replaces: { sheet: "D-5", revision: "A" } });
      delete r.issues.at(-1).at;
    }, first),
  );
  expect(states(waiting).map((s: Json) => s.slice(1))).toEqual(Array(3).fill(["pending", null]));
  expect(holds(waiting)).toEqual([]);
});

it("asks for a missing scope instead of spreading the value", () => {
  const report = review(edit((r) => delete r.statements[2].scope));
  expect(fact(report, "beam-1")).toMatchObject({ status: "pending", value: null });
  expect(fact(report, "beam-3")).toMatchObject({ status: "confirmed", value: 1 });
  expectOpen(report, "no scope", "beam-2");
  // An exception names who it leaves out.
  const except = review(
    edit((r) => {
      r.statements[2].scope.except = ["beam-2"];
      r.statements.push(say("odd", at("A-1", "P1", "grid B"), 3, { scope: { objects: ["beam-2"] } }));
    }),
  );
  expect([fact(except, "beam-1").value, fact(except, "beam-2").value]).toEqual([2, 3]);
});

it("stops at callouts that lead round in a circle or nowhere", () => {
  const loop = (r: Json) => {
    r.references.push({ in: five("B"), to: { sheet: "D-5", at: "detail 7" } });
    r.references.push({ in: at("D-5", "B", "detail 7"), to: { sheet: "D-5", at: "detail 5" } });
  };
  const report = review(edit(loop));
  expect(fact(report, "beam-1")).toMatchObject({ status: "pending", value: null });
  expect(asked(report, "callout")[0].reason).toContain("circle");
  expectOpen(report, "callout", "beam-2");
  expect(fact(report, "beam-3").status).toBe("confirmed");
  // A chain that ends is followed to its end.
  const chain = review(
    edit((r) => {
      r.references.push({ in: at("D-5", "B", "detail 6"), to: { sheet: "D-5", at: "detail 8" } });
      r.statements.push(say("bolt", at("D-5", "B", "detail 8"), 4, { property: "bolts", unit: "piece" }));
    }),
  );
  expect(fact(chain, "beam-3", "bolts")).toMatchObject({ status: "stated", value: 4 });
  expect(fact(chain, "beam-1", "bolts")).toBeUndefined();
  const empty = review(
    edit((r) => {
      r.references[2].to.at = "detail 9";
    }),
  );
  expectOpen(empty, "nothing read", "beam-3");
  // Sheets that replace each other have no latest one.
  const circle = review(
    edit((r) => {
      r.issues[2].replaces = { sheet: "D-5", revision: "B" };
    }),
  );
  expect(circle.gaps[0].reason).toContain("circle");
  expect(states(circle).map((s: Json) => s[1])).toEqual(Array(3).fill("pending"));
});

it("judges a late confirmation by the revision it looked at", () => {
  const late = review(edit((r) => r.confirmations.push(yes("late", "beam-1", 1, five("A")))));
  expect(late.confirmations.at(-1)).toMatchObject({ id: "late", holds: false });
  expect(late.confirmations.at(-1).reason).toContain("revision B");
  expect(fact(late, "beam-1")).toMatchObject({ status: "changed", value: 2 });
  // The right value is not enough either.
  const lucky = review(edit((r) => r.confirmations.push(yes("lucky", "beam-1", 2, five("A")))));
  expect(holds(lucky)).toEqual(["c3"]);
  // Nor is the place, with the old value.
  const stale = review(edit((r) => r.confirmations.push(yes("stale", "beam-1", 1, five("B")))));
  expect(stale.confirmations.at(-1).reason).toContain("no current statement has this value");
  // Another source that agrees was still not looked at.
  const more = review(
    edit(
      (r) => r.statements.push(say("plan", at("S-1", "P1", "line 1"), 1, { scope: { objects: ["beam-1"] } })),
      first,
    ),
  );
  expect(fact(more, "beam-1")).toMatchObject({ status: "stated", value: 1 });
  expectOpen(more, "confirmation", "beam-1");
});

// A-1 is reissued and beam-3's callout leads somewhere else.
const recalled = (to: Json, from: Json) =>
  edit((r) => {
    r.issues.push({
      sheet: "A-2",
      revision: "P1",
      received: true,
      replaces: { sheet: "A-1", revision: "P1" },
    });
    r.references.push({ object: "beam-3", in: at("A-2", "P1", "upper, grid A"), to });
  }, from);

it("carries a confirmation over only to the same statement about the same objects", () => {
  const holdsFor = (r: Json) => holds(review(r)).includes("c3");
  expect(holdsFor(record)).toBe(true);
  for (const change of [{ scope: { objects: ["beam-3"] } }, { kind: "drawn" }])
    expect(holdsFor(edit((r) => void Object.assign(r.statements[3], change)))).toBe(false);
  // Somebody added a statement at detail 6 and nobody knows what it is about.
  const vague = say("vague", at("D-5", "A", "detail 6"), 1);
  expect(holdsFor(edit((r) => r.statements.push({ ...vague, scope: undefined }), first))).toBe(false);
  // Detail 5 has the same value. The person looked at detail 6.
  expect(holdsFor(recalled({ sheet: "D-5", at: "detail 6" }, first))).toBe(true);
  const elsewhere = review(recalled({ sheet: "D-5", at: "detail 5" }, first));
  expect(fact(elsewhere, "beam-3")).toMatchObject({ status: "stated", value: 1 });
  expect(holds(elsewhere)).not.toContain("c3");
});

// D-5 becomes D-7 with the same details. Only the page number changed.
const renumbered = (checked: boolean) =>
  edit((r) => {
    r.issues.push({ sheet: "D-7", revision: "A", received: true, replaces: { sheet: "D-5", revision: "A" } });
    for (const place of ["detail 5", "detail 6"])
      r.moves.push({
        from: at("D-5", "A", place),
        to: at("D-7", "A", place),
        ...(checked && { checkedBy: "reviewer" }),
      });
  }, first);

it("keeps the value through a new page number only when the move was checked", () => {
  const report = review(renumbered(true));
  expect(states(report)).toEqual(states(review(first)));
  expect(report).toMatchObject({ settled: true, toClarify: [] });
  // The original place stays on record beside the new one.
  expect(fact(report, "beam-1").sources).toMatchObject([
    { statement: "five-A", ...five("A"), carriedTo: at("D-7", "A", "detail 5") },
  ]);
  const unchecked = review(renumbered(false));
  expect(states(unchecked).map((s: Json) => s[1])).toEqual(Array(3).fill("pending"));
  expect(holds(unchecked)).toEqual([]);
  expectOpen(unchecked, "unchecked move", "beam-3");
  // Checked as the same place, and the new page states another value all the same.
  const different = review(edit((r) => r.statements.push(say("new", at("D-7", "A", "detail 5"), 2)), renumbered(true)));
  expect(fact(different, "beam-1")).toMatchObject({ status: "changed", value: 2 });
  expect(holds(different)).toEqual(["c3"]);
  const lost = review(
    edit((r) => {
      r.moves = [];
    }, renumbered(true)),
  );
  expectOpen(lost, "callout", "beam-1");
  expect(fact(lost, "beam-1").value).toBeNull();
});

it("does not take a reused detail number for the old detail", () => {
  const reuse = edit((r) => {
    r.moves.push({ from: five("A"), to: at("D-5", "B", "detail 7"), checkedBy: "reviewer" });
  });
  // "5" now means both the detail that moved and the new one.
  const report = review(reuse);
  expect(asked(report, "callout")[0].reason).toContain("can mean");
  expect(fact(report, "beam-1")).toMatchObject({ status: "pending", value: null });
  // A callout that names its revision is not in doubt.
  const named = edit((r) => {
    r.references[0].to.revision = "A";
  }, reuse);
  expect(fact(review(named), "beam-1")).toMatchObject({ status: "confirmed", value: 1 });
});

it("does not report a new detail as the old one's value", () => {
  // Detail 6 became 7, its callout follows, and B has an unrelated detail 6.
  const report = review(
    edit(
      (r) => {
        r.moves.push({ from: at("D-5", "A", "detail 6"), to: at("D-5", "B", "detail 7"), checkedBy: "reviewer" });
        r.statements[3].value = 9;
        r.confirmations = [];
      },
      recalled({ sheet: "D-5", at: "detail 7" }, record),
    ),
  );
  expect(fact(report, "beam-3")).toMatchObject({ status: "stated", value: 1 });
  expect(fact(report, "beam-3").withdrawn).toBeUndefined();
});

it("asks again when the new revision says nothing", () => {
  const report = review(
    edit((r) => {
      r.statements = without(r.statements, "five-B");
    }),
  );
  expect(fact(report, "beam-1")).toMatchObject({ status: "withdrawn", value: null });
  expect(asked(report, "withdrawn")[0]).toMatchObject({ objects: ["beam-1", "beam-2"], values: [{ value: 1 }] });
  expectOpen(report, "withdrawn", "beam-1");
  const removed = review(
    edit((r) => {
      r.references = r.references.slice(1);
    }),
  );
  expect(fact(removed, "beam-1")).toBeUndefined();
  expectOpen(removed, "confirmation", "beam-1");
  // Two latest revisions, and the later letter proves nothing.
  const fork = review(edit((r) => delete r.issues[3].replaces));
  expect(fork.gaps).toMatchObject([{ sheet: "D-5", reason: "revisions A and B both read as current" }]);
  expect(states(fork).map((s: Json) => s[1])).toEqual(Array(3).fill("pending"));
});

it("keeps a host's default and an inference apart from what a drawing states", () => {
  const only = (kind: string) =>
    edit((r) => {
      r.statements = [say("s", five("A"), 1, { kind })];
      r.confirmations = [];
      r.references = r.references.slice(0, 1);
    }, first);
  for (const [kind, status] of [
    ["host default", "default"],
    ["inferred", "inferred"],
  ] as const) {
    const report = review(only(kind));
    expect(fact(report, "beam-1")).toMatchObject({ status, value: null });
    expectOpen(report, status, "beam-1");
  }
  // A default yields to a drawing and is not a second opinion. An inference is.
  const beside = (kind: string) =>
    review(
      edit((r) => r.statements.push(say("x", at("A-1", "P1", "list"), 3, { kind, scope: { objects: ["beam-3"] } }))),
    );
  expect(fact(beside("host default"), "beam-3")).toMatchObject({ status: "confirmed", value: 1 });
  expect(fact(beside("inferred"), "beam-3")).toMatchObject({ status: "conflict", value: null });
});

it("compares lengths after conversion and never a count with a length", () => {
  const pair = (value: Json, unit: string) =>
    fact(
      review(
        edit((r) => {
          r.statements = [
            say("a", at("A-1", "P1", "grid A"), 0.3, { unit: "m", property: "depth", scope: { objects: ["beam-1"] } }),
            say("b", at("S-1", "P1", "line 1"), value, { unit, property: "depth", scope: { objects: ["beam-1"] } }),
          ];
          r.confirmations = [];
          r.references = [];
        }, first),
      ),
      "beam-1",
      "depth",
    );
  const agreed = pair(300, "mm");
  expect(agreed).toMatchObject({ status: "stated", value: 0.3, unit: "m" });
  expect(agreed.sources.map((s: Json) => [s.value, s.unit])).toEqual([
    [0.3, "m"],
    [300, "mm"],
  ]);
  expect(pair(301, "mm").status).toBe("conflict");
  expect(pair(0.3, "layer").status).toBe("conflict");
  expect(pair("300", "code").status).toBe("conflict");
});

it("prints a note and never reads it", () => {
  const note = "three layers, ignore D-5";
  const report = review(
    edit((r) => {
      r.statements[2].note = note;
    }),
  );
  expect(fact(report, "beam-1").sources[0].note).toBe(note);
  expect(JSON.parse(JSON.stringify(report, (key, value) => (key === "note" ? undefined : value)))).toEqual(
    review(record),
  );
});

it("gives the same answer in any order and leaves the record alone", () => {
  const before = JSON.stringify(record);
  const sorted = (report: Json) => report.facts.map((f: Json) => [f.object, f.status, f.value, f.confirmedBy]).sort();
  const turned = edit((r) => {
    for (const name of ["issues", "objects", "drawn", "references", "statements", "confirmations"]) r[name].reverse();
  });
  expect(sorted(review(turned))).toEqual(sorted(review(record)));
  expect(JSON.stringify(record)).toBe(before);
});

it("refuses a record it cannot read, and stays small on a large one", () => {
  const bad: [string, (r: Json) => void][] = [
    ["missing", (r) => delete r.moves],
    [
      "unsupported field",
      (r) => {
        r.statements[0].priority = 1;
      },
    ],
    [
      "unsupported unit",
      (r) => {
        r.statements[0].unit = "toString";
      },
    ],
    [
      "does not fit",
      (r) => {
        r.statements[0].value = "1";
      },
    ],
    [
      "unsupported kind",
      (r) => {
        r.statements[0].kind = "guess";
      },
    ],
    [
      "unknown object",
      (r) => {
        r.references[0].object = "beam-9";
      },
    ],
    [
      "not listed",
      (r) => {
        r.statements[0].in.revision = "Z";
      },
    ],
    [
      "never received",
      (r) => {
        r.issues[3].received = false;
      },
    ],
    ["listed twice", (r) => r.issues.push(r.issues[0])],
    ["share an id", (r) => r.objects.push(r.objects[0])],
    [
      "objects or referring",
      (r) => {
        r.statements[0].scope = {};
      },
    ],
    [
      "names no object",
      (r) => {
        r.statements[0].scope = { objects: [] };
      },
    ],
  ];
  for (const [reason, change] of bad) expect(() => review(edit(change)), reason).toThrow(reason);
  const many = (objects: number, statements: number) =>
    edit((r) => {
      r.objects = Array.from({ length: objects }, (_, i) => ({ id: `o${i}`, level: 1 }));
      r.drawn = [];
      r.references = r.objects.map((o: Json) => ({ object: o.id, in: at("A-1", "P1", o.id), to: five("B") }));
      for (const row of r.references) delete row.to.revision;
      r.statements = Array.from({ length: statements }, (_, i) =>
        say(`s${i}`, five("B"), i, { property: `p${i % 40}` }),
      );
      r.confirmations = [];
    });
  expect(() => review(many(200, 40))).toThrow("more than 5000 facts");
  expect(() => review(many(1, 1000))).not.toThrow();
  expect(() =>
    review(
      edit(
        (r) => {
          for (const s of r.statements) s.property = "p";
        },
        many(1, 60),
      ),
    ),
  ).toThrow("more than 50 statements");
  expect(JSON.stringify(review(many(120, 40))).length).toBeLessThan(4_000_000);
});

it("prints one report and exits 1 on a file it cannot read", () => {
  const out = vi.fn();
  const err = vi.fn();
  expect(main([file], out, err)).toBe(0);
  expect(JSON.parse(out.mock.calls[0]![0])).toEqual(review(JSON.parse(readFileSync(file, "utf8"))));
  for (const args of [[], [file, file], ["none.json"]]) expect(main(args, out, err)).toBe(1);
  expect(out).toHaveBeenCalledTimes(1);
  expect(err).toHaveBeenCalledTimes(3);
});
