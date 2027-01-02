/** A reissued detail (AF139): which objects it reaches, which earlier confirmations still hold, and what has to be asked. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
// @ts-expect-error plain Node example outside the TypeScript program
import { load, main, review } from "../tools/quantity-review/evidence.mjs";
import { byHand, smallRecord } from "./helpers/evidence-by-hand";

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

// ---- Records that once read as settled with something still open ----

const unconfirmed = (r: Json) => {
  r.confirmations = [];
};

it("does not match a place by its number once its content moved away", () => {
  const moved = edit((r) => {
    r.moves.push({ from: five("A"), to: at("D-5", "B", "detail 7"), checkedBy: "reviewer" });
    for (const i of [0, 1]) r.references[i].to.revision = "B";
    r.statements[2].value = 1;
  });
  const report = review(moved);
  expect(holds(report)).toEqual(["c3"]);
  expectOpen(report, "confirmation", "beam-1");
  // Nor when another detail moved in under the old number.
  const movedIn = edit((r) => {
    r.issues.push({ sheet: "D-4", revision: "A", received: true });
    r.expected.push("D-4");
    r.statements.push(say("other", at("D-4", "A", "detail 1"), 1));
    r.issues.push({ sheet: "D-4", revision: "B", received: true, replaces: { sheet: "D-4", revision: "A" } });
    r.statements.push(say("rest", at("D-4", "B", "detail 2"), 1));
    r.moves.push({ from: at("D-4", "A", "detail 1"), to: five("B"), checkedBy: "reviewer" });
    r.statements[2].value = 1;
  });
  expect(holds(review(movedIn))).toEqual(["c3"]);
});

it("finds a circle that comes back through the callout of an object", () => {
  const back = edit((r) => {
    unconfirmed(r);
    r.references.push({ in: five("A"), to: { sheet: "S-1", at: "line 1" } });
    r.statements.push(say("plan", at("S-1", "P1", "line 1"), 1, { scope: { objects: ["beam-1"] } }));
  }, first);
  const report = review(back);
  expectOpen(report, "callout", "beam-1");
  expect(asked(report, "callout")[0].reason).toContain("circle");
  expect(fact(report, "beam-1")).toMatchObject({ status: "pending", value: null });
  expect(fact(report, "beam-3")).toMatchObject({ status: "stated", value: 1 });
  // A callout to its own place.
  const self = edit((r) => r.references.push({ in: five("A"), to: { sheet: "D-5", at: "detail 5" } }), first);
  expectOpen(review(self), "callout", "beam-2");
  // Two ways to one detail are not a circle.
  const twice = edit((r) => {
    r.references.push({ object: "beam-3", in: at("S-1", "P1", "line 3"), to: { sheet: "D-5", at: "detail 6" } });
    r.references.push({ in: at("D-5", "A", "detail 6"), to: { sheet: "D-5", at: "detail 5" } });
  }, first);
  expect(asked(review(twice), "callout")).toEqual([]);
});

it("asks about an object that nothing speaks for", () => {
  const nothing = review(
    edit((r) => {
      r.references = r.references.filter((c: Json) => c.object !== "beam-2");
      r.confirmations = without(r.confirmations, "c2");
    }, first),
  );
  expectOpen(nothing, "no basis", "beam-2");
  expect(asked(nothing, "no basis")[0].objects).toEqual(["beam-2"]);
  const excepted = (more: (r: Json) => void = () => {}) =>
    review(
      edit((r) => {
        r.statements[0].scope.except = ["beam-2"];
        r.confirmations = without(r.confirmations, "c2");
        more(r);
      }, first),
    );
  expectOpen(excepted(), "nothing applies", "beam-2");
  expect(asked(excepted(), "nothing applies")[0].values[0]).toMatchObject({ sheet: "D-5", at: "detail 5" });
  // Another source elsewhere does not explain what the detail means for it.
  const other = excepted((r) =>
    r.statements.push(say("plan", at("A-1", "P1", "grid B"), 1, { scope: { objects: ["beam-2"] } })),
  );
  expect(fact(other, "beam-2")).toMatchObject({ status: "stated", value: 1 });
  expectOpen(other, "nothing applies", "beam-2");
  // The detail said something on A and is empty on B, while the plan still gives a value.
  const silent = review(
    edit((r) => {
      unconfirmed(r);
      r.statements = without(r.statements, "six-B");
      r.statements.push(say("plan", at("A-1", "P1", "upper, grid A"), 1, { scope: { objects: ["beam-3"] } }));
    }),
  );
  expect(fact(silent, "beam-3")).toMatchObject({ status: "stated", value: 1 });
  expectOpen(silent, "nothing read", "beam-3");
  expect(() =>
    review(
      edit((r) => {
        r.statements[0].scope = { objects: ["beam-1"], except: ["beam-1"] };
      }),
    ),
  ).toThrow("beam-1 is both named and left out");
});

it("sets two confirmations of the current revision against each other", () => {
  const two = review(
    edit((r) => r.confirmations.push(yes("yes", "beam-1", 2, five("B")), yes("no", "beam-1", 1, five("B")))),
  );
  expect(fact(two, "beam-1")).toMatchObject({ status: "conflict", value: null, confirmedBy: [] });
  expect(holds(two)).toEqual(["c3"]);
  expectOpen(two, "conflict", "beam-1");
  const values = asked(two, "conflict")[0].values;
  expect(values.filter((v: Json) => v.confirmation).map((v: Json) => [v.confirmation, v.value, v.by])).toEqual([
    ["yes", 2, "estimator"],
    ["no", 1, "estimator"],
  ]);
  // One looked at every source. The other looked only at the detail, and denies what it states.
  const partly = (value: number) =>
    review(
      edit((r) => {
        r.statements.push(say("plan", at("A-1", "P1", "grid B"), 2, { scope: { objects: ["beam-1"] } }));
        r.confirmations.push(yes("all", "beam-1", 2, five("B"), at("A-1", "P1", "grid B")));
        r.confirmations.push(yes("part", "beam-1", value, five("B")));
      }),
    );
  expect(fact(partly(1), "beam-1")).toMatchObject({ status: "conflict", value: null });
  expect(fact(partly(2), "beam-1")).toMatchObject({ status: "confirmed", value: 2, confirmedBy: ["all"] });
  // One that only looked at A has no say about B.
  const old = review(edit((r) => r.confirmations.push(yes("yes", "beam-1", 2, five("B")))));
  expect(fact(old, "beam-1")).toMatchObject({ status: "confirmed", value: 2 });
});

// D-5 becomes D-7 and then D-9. Nobody repeats the statements on D-9.
const twiceMoved = (middle?: number) =>
  edit((r) => {
    r.issues.push({ sheet: "D-9", revision: "A", received: true, replaces: { sheet: "D-7", revision: "A" } });
    for (const place of ["detail 5", "detail 6"])
      r.moves.push({ from: at("D-7", "A", place), to: at("D-9", "A", place), checkedBy: "reviewer" });
    if (middle !== undefined) r.statements.push(say("middle", at("D-7", "A", "detail 5"), middle));
  }, renumbered(true));

it("counts a rewrite on the way through two moves", () => {
  const plain = review(twiceMoved());
  expect(plain).toMatchObject({ settled: true, toClarify: [] });
  expect(fact(plain, "beam-1").sources[0].carriedTo).toEqual(at("D-9", "A", "detail 5"));
  const report = review(twiceMoved(2));
  expect(fact(report, "beam-1")).toMatchObject({ status: "changed", value: 2 });
  expect(fact(report, "beam-1").sources.map((v: Json) => v.statement)).toEqual(["middle"]);
  expect(holds(report)).toEqual(["c3"]);
  expectOpen(report, "changed", "beam-1");
  expect(holds(review(twiceMoved(1)))).toEqual(["c1", "c2", "c3"]);
  // The callout and the drawing of an object can be rewritten on the way too.
  const plan = (r: Json) => {
    r.issues.push(
      { sheet: "A-2", revision: "P1", received: true, replaces: { sheet: "A-1", revision: "P1" } },
      { sheet: "A-3", revision: "P1", received: true, replaces: { sheet: "A-2", revision: "P1" } },
    );
    for (const place of ["grid A", "grid B", "upper, grid A"])
      r.moves.push(
        { from: at("A-1", "P1", place), to: at("A-2", "P1", place), checkedBy: "reviewer" },
        { from: at("A-2", "P1", place), to: at("A-3", "P1", place), checkedBy: "reviewer" },
      );
  };
  expect(review(edit(plan, first))).toMatchObject({ settled: true, count: { total: 3 } });
  const turned = review(
    edit((r) => {
      plan(r);
      r.statements[1].value = 4;
      r.references.push({ object: "beam-2", in: at("A-2", "P1", "grid B"), to: { sheet: "D-5", at: "detail 6" } });
      r.drawn.push({ object: "beam-2", in: at("A-2", "P1", "grid B") });
    }, first),
  );
  expect(fact(turned, "beam-2")).toMatchObject({ status: "changed", value: 4 });
});

it("asks when content is said to have left a sheet that is still current", () => {
  const report = review(
    edit((r) => {
      r.issues.push({ sheet: "D-7", revision: "A", received: true });
      r.expected.push("D-7");
      r.moves.push({ from: five("A"), to: at("D-7", "A", "detail 5"), checkedBy: "reviewer" });
    }, first),
  );
  expect(asked(report, "move")[0].values).toEqual([five("A"), at("D-7", "A", "detail 5")]);
  expect(report.settled).toBe(false);
});

/** Revision B of D-5 gives its details other numbers, and every move was checked. */
const renumberedOnB = (pairs: [string, string][], change: (r: Json) => void = () => {}) =>
  edit((r) => {
    r.issues.push({ sheet: "D-5", revision: "B", received: true, replaces: { sheet: "D-5", revision: "A" } });
    for (const [old, now] of pairs)
      r.moves.push({ from: at("D-5", "A", old), to: at("D-5", "B", now), checkedBy: "reviewer" });
    change(r);
  }, first);
const shift: [string, string][] = [
  ["detail 5", "detail 6"],
  ["detail 6", "detail 7"],
];
const swapped: [string, string][] = [
  ["detail 5", "detail 6"],
  ["detail 6", "detail 5"],
];
const sixIs = (value: number) => (r: Json) => {
  r.statements[1].value = value;
};

it("asks which detail a number means after the numbers moved along or changed places", () => {
  const along = (revision?: string) =>
    renumberedOnB(shift, (r) => {
      sixIs(3)(r);
      unconfirmed(r);
      for (const row of r.references) row.to = { sheet: "D-5", at: "detail 6", ...(revision && { revision }) };
    });
  const report = review(along());
  expect(states(report).map((v: Json) => v.slice(1))).toEqual(Array(3).fill(["pending", null]));
  expectOpen(report, "callout", "beam-1");
  expect(asked(report, "callout")[0].reason).toContain("can mean");
  // A callout that names its revision has one meaning.
  expect(review(along("B"))).toMatchObject({ settled: true, facts: Array(3).fill({ status: "stated", value: 1 }) });
  expect(review(along("A"))).toMatchObject({ settled: true, facts: Array(3).fill({ status: "stated", value: 3 }) });
  const places = review(
    renumberedOnB(swapped, (r) => {
      sixIs(2)(r);
      r.confirmations[2].value = 2;
    }),
  );
  expect(holds(places)).toEqual([]);
  for (const beam of ["beam-1", "beam-2", "beam-3"]) expectOpen(places, "callout", beam);
  // Only a confirmation still tells that there was another detail 6.
  const looked = renumberedOnB([["detail 5", "detail 6"]], (r) => {
    r.statements = without(r.statements, "six-A");
    r.references = [{ ...r.references[0], to: { sheet: "D-5", at: "detail 6" } }];
  });
  expectOpen(review(looked), "callout", "beam-1");
  // Two sheets that take each other's number.
  const sheets = (moved: boolean) =>
    review(
      edit((r) => {
        unconfirmed(r);
        r.issues.push(
          { sheet: "D-4", revision: "A", received: true },
          { sheet: "D-4", revision: "B", received: true, replaces: { sheet: "D-5", revision: "A" } },
          { sheet: "D-5", revision: "B", received: true, replaces: { sheet: "D-4", revision: "A" } },
        );
        r.expected.push("D-4");
        r.references = r.references.slice(0, 2);
        r.statements = [say("old-5", five("A"), 1), say("old-4", at("D-4", "A", "detail 5"), 2)];
        if (moved)
          r.moves.push(
            { from: five("A"), to: at("D-4", "B", "detail 5"), checkedBy: "reviewer" },
            { from: at("D-4", "A", "detail 5"), to: five("B"), checkedBy: "reviewer" },
          );
        else r.statements.push(say("new-5", five("B"), 2), say("new-4", at("D-4", "B", "detail 5"), 1));
      }, first),
    );
  for (const moved of [true, false]) {
    expectOpen(sheets(moved), "callout", "beam-1");
    expect(fact(sheets(moved), "beam-1")).toMatchObject({ status: "pending", value: null });
  }
});

it("lets a new page say whom a statement is for, as a new revision does", () => {
  const moved = review(
    edit((r) => {
      unconfirmed(r);
      r.statements.push(
        say("seven", at("D-7", "A", "detail 5"), 1, { scope: { referring: true, except: ["beam-2"] } }),
      );
    }, renumbered(true)),
  );
  expect(fact(moved, "beam-1")).toMatchObject({ status: "stated", value: 1 });
  expect(fact(moved, "beam-2")).toMatchObject({ status: "withdrawn", value: null });
  expectOpen(moved, "withdrawn", "beam-2");
  const named = review(
    edit((r) => {
      r.statements.push(say("middle", at("D-7", "A", "detail 5"), 2, { scope: { objects: ["beam-1", "beam-2"] } }));
    }, twiceMoved()),
  );
  expect(states(named)).toEqual([
    ["beam-1", "changed", 2],
    ["beam-2", "changed", 2],
    ["beam-3", "confirmed", 1],
  ]);
  // Somebody looked before the page took this beam out and a later one put it back.
  const back = review(
    edit((r) => {
      const scope = { referring: true, except: ["beam-2"] };
      r.statements.push(say("seven", at("D-7", "A", "detail 5"), 1, { scope }));
      r.statements.push(say("nine", at("D-9", "A", "detail 5"), 1));
    }, twiceMoved()),
  );
  expect(holds(back)).not.toContain("c2");
  expectOpen(back, "confirmation", "beam-2");
});

it("follows numbers revision by revision", () => {
  const report = review(
    renumberedOnB(shift, (r) => {
      sixIs(3)(r);
      unconfirmed(r);
    }),
  );
  expect(fact(report, "beam-1")).toMatchObject({ status: "stated", value: 1 });
  expect(fact(report, "beam-1").withdrawn).toBeUndefined();
  expect(asked(report, "changed")).toEqual([]);
  // The old plan called the last one 6, and the new plan calls it 7.
  const plan = review(
    renumberedOnB(shift, (r) => {
      sixIs(3)(r);
      unconfirmed(r);
      r.statements.push(say("seven-B", at("D-5", "B", "detail 7"), 4));
      for (const row of r.references) row.to.revision = "B";
      r.references[0].to.at = r.references[1].to.at = "detail 6";
      r.references[2].to.at = "detail 7";
    }),
  );
  expect(fact(plan, "beam-1")).toMatchObject({ status: "stated", value: 1 });
  expect(fact(plan, "beam-3")).toMatchObject({ status: "changed", value: 4 });
  expect(fact(plan, "beam-3").withdrawn.map((v: Json) => v.statement)).toEqual(["six-A"]);
});

it("names who relies on a page that may hold moved content", () => {
  const report = review(
    edit((r) => {
      for (const row of r.references) row.to.sheet = "D-7";
      r.statements.push(say("seven", at("D-7", "A", "detail 5"), 2), say("eight", at("D-7", "A", "detail 6"), 1));
    }, renumbered(false)),
  );
  const objects = Object.fromEntries(
    asked(report, "unchecked move").map((q: Json) => [q.values[0].statement, q.objects]),
  );
  expect(objects).toEqual({ "five-A": ["beam-1", "beam-2"], "six-A": ["beam-3"] });
});

it("agrees with a slow reading by hand on small random records", { timeout: 60_000 }, () => {
  let settled = 0;
  for (let seed = 1; seed <= 1500; seed++) {
    const small = smallRecord(seed);
    const report = review(small);
    const hand = Object.fromEntries(small.objects.map((o: Json) => [o.id, byHand(small, o.id)]));
    const open = Object.values(hand).flatMap((h: Json) => h.open);
    const where = `seed ${seed}: ${open.join(", ")}`;
    expect(report.settled, where).toBe(report.complete && !open.length);
    const holding = Object.values(hand).flatMap((h: Json) => h.holds);
    expect(holds(report).sort(), where).toEqual(holding.sort());
    if (!report.settled) continue;
    settled++;
    for (const f of report.facts) expect(f.value, where).toBe(hand[f.object].value);
  }
  // Too few settled records would prove little.
  expect(settled).toBeGreaterThan(100);
});

it("accepts a look at a moved page that the next revision repeats", () => {
  const repeated = (value: number) =>
    review(
      edit((r) => {
        r.issues.push({ sheet: "D-7", revision: "B", received: true, replaces: { sheet: "D-7", revision: "A" } });
        r.statements.push(
          say("five-7", at("D-7", "B", "detail 5"), value),
          say("six-7", at("D-7", "B", "detail 6"), 1),
        );
        for (const row of r.confirmations) for (const place of row.saw) place.sheet = "D-7";
      }, renumbered(true)),
    );
  expect(repeated(1)).toMatchObject({ settled: true, toClarify: [] });
  expect(states(repeated(2))[0]).toEqual(["beam-1", "changed", 2]);
  expect(holds(repeated(2))).toEqual(["c3"]);
});

it("does not join the callouts of two objects into a circle", () => {
  const two = edit((r) => {
    unconfirmed(r);
    r.references = [
      { object: "beam-1", in: at("S-1", "P1", "line 1"), to: { sheet: "S-1", at: "line 2" } },
      { object: "beam-2", in: at("S-1", "P1", "line 2"), to: { sheet: "S-1", at: "line 1" } },
      r.references[2],
    ];
    r.statements.push(say("one", at("S-1", "P1", "line 1"), 1), say("two", at("S-1", "P1", "line 2"), 1));
  }, first);
  expect(review(two)).toMatchObject({ settled: true, toClarify: [] });
  const same = edit((r) => {
    r.references[1].object = "beam-1";
  }, two);
  expectOpen(review(same), "callout", "beam-1");
});

it("needs a list of sheets that says something, and compares it both ways", () => {
  const empty = review(
    edit((r) => {
      r.expected = [];
    }, first),
  );
  expect(empty).toMatchObject({ complete: false, settled: false, count: { total: null, atLeast: 3 } });
  expect(empty.gaps[0].reason).toContain("no list");
  const extra = review(
    edit((r) => {
      r.expected = ["A-1", "D-5"];
    }, first),
  );
  expect(extra.gaps).toMatchObject([{ sheet: "S-1", reason: "received, but not on the list of expected sheets" }]);
  // D-7 is expected as the sheet that replaced D-5.
  expect(review(renumbered(true)).gaps).toEqual([]);
  const unread = review(
    edit((r) => {
      r.expected.push("E-1");
      r.issues.push({ sheet: "E-1", revision: "P1", received: true });
    }, first),
  );
  expect(unread.gaps).toMatchObject([{ sheet: "E-1", reason: "received, and nothing was recorded from it" }]);
  expect(unread).toMatchObject({ complete: false, settled: false });
});

const issueC = (value?: number) => (r: Json) => {
  r.issues.push({ sheet: "D-5", revision: "C", received: true, replaces: { sheet: "D-5", revision: "B" } });
  if (value !== undefined) r.statements.push(say("five-C", five("C"), value));
  r.statements.push(say("six-C", at("D-5", "C", "detail 6"), 1));
};

it("does not revive a confirmation when a value changes and changes back", () => {
  const back = review(edit(issueC(1)));
  expect(fact(back, "beam-1")).toMatchObject({ status: "changed", value: 1 });
  expect(holds(back)).toEqual(["c3"]);
  expectOpen(back, "changed", "beam-1");
  const again = edit((r) => {
    issueC(1)(r);
    r.confirmations.push(yes("c4", "beam-1", 1, five("C")));
  });
  expect(fact(review(again), "beam-1")).toMatchObject({ status: "confirmed", value: 1, confirmedBy: ["c4"] });
  // B said nothing at all, or said it only for this one object.
  const gap = edit((r) => {
    issueC(1)(r);
    r.statements = without(r.statements, "five-B");
  });
  expect(holds(review(gap))).toEqual(["c3"]);
  const aside = edit((r) => {
    issueC(1)(r);
    r.statements[2].value = 1;
    r.statements.push(say("odd", five("B"), 2, { scope: { objects: ["beam-1"] } }));
  });
  expect(holds(review(aside))).toEqual(["c2", "c3"]);
  // The value moved to a new page, changed there, and came back on the next revision.
  const away = edit((r) => {
    for (const row of r.references) row.to.sheet = "D-7";
    r.issues.push({ sheet: "D-7", revision: "B", received: true, replaces: { sheet: "D-7", revision: "A" } });
    r.statements.push(say("seven", at("D-7", "A", "detail 5"), 2));
    r.statements.push(say("seven-B", at("D-7", "B", "detail 5"), 1));
    r.statements.push(say("six-7", at("D-7", "A", "detail 6"), 1), say("six-7B", at("D-7", "B", "detail 6"), 1));
  }, renumbered(true));
  expect(holds(review(away))).toEqual(["c3"]);
  expect(
    holds(
      review(
        edit(
          (r) =>
            Object.assign(
              r.statements.find((v: Json) => v.id === "seven"),
              { value: 1 },
            ),
          away,
        ),
      ),
    ),
  ).toEqual(["c1", "c2", "c3"]);
});

it("does not revive a confirmation when a callout leaves and comes back", () => {
  const plan = (middle: string) =>
    edit((r) => {
      for (const [revision, old] of [
        ["P2", "P1"],
        ["P3", "P2"],
      ]) {
        r.issues.push({ sheet: "A-1", revision, received: true, replaces: { sheet: "A-1", revision: old } });
        r.drawn.push(
          ...["grid A", "grid B", "upper, grid A"].map((place, i) => ({
            object: `beam-${i + 1}`,
            in: at("A-1", revision!, place),
          })),
        );
        r.references.push(
          { object: "beam-2", in: at("A-1", revision!, "grid B"), to: { sheet: "D-5", at: "detail 5" } },
          {
            object: "beam-3",
            in: at("A-1", revision!, "upper, grid A"),
            to: { sheet: "D-5", at: revision === "P2" ? middle : "detail 6" },
          },
        );
      }
    }, first);
  expect(review(plan("detail 6"))).toMatchObject({ settled: true, toClarify: [] });
  const report = review(plan("detail 5"));
  expect(holds(report)).toEqual(["c1", "c2"]);
  expectOpen(report, "confirmation", "beam-3");
  // The middle revision does not show the callout at all.
  const missing = edit((r) => {
    r.references = r.references.filter((c: Json) => c.object !== "beam-3" || c.in.revision !== "P2");
  }, plan("detail 6"));
  expect(holds(review(missing))).toEqual(["c1", "c2"]);
  const looked = edit((r) => {
    r.confirmations[2].saw.push(at("A-1", "P3", "upper, grid A"));
  }, plan("detail 5"));
  expect(review(looked)).toMatchObject({ settled: true, toClarify: [] });
});

it("reads a moved page by the callouts that are on it, whichever object they name", () => {
  const moved = (back: boolean, other = "detail 6") =>
    edit((r) => {
      for (const [old, now] of back
        ? [
            ["A-1", "A-2"],
            ["A-2", "A-3"],
          ]
        : [["A-1", "A-2"]]) {
        r.issues.push({ sheet: now, revision: "P1", received: true, replaces: { sheet: old, revision: "P1" } });
        for (const place of ["grid A", "grid B", "upper, grid A"])
          r.moves.push({ from: at(old!, "P1", place), to: at(now!, "P1", place), checkedBy: "reviewer" });
      }
      r.references.push({ object: "beam-3", in: at("A-2", "P1", "grid B"), to: { sheet: "D-5", at: other } });
      if (back)
        r.references.push({ object: "beam-2", in: at("A-3", "P1", "grid B"), to: { sheet: "D-5", at: "detail 5" } });
    }, first);
  expect(fact(review(moved(false)), "beam-2").status).toBe("withdrawn");
  const report = review(moved(true));
  expect(holds(report)).not.toContain("c2");
  expectOpen(report, "confirmation", "beam-2");
  // A callout of beam-3 to the same detail is not one of beam-2.
  expect(holds(review(moved(true, "detail 5")))).not.toContain("c2");
  // Somebody looked at the callout once it was back.
  const looked = edit((r) => {
    r.confirmations[1].saw.push(at("A-3", "P1", "grid B"));
  }, moved(true));
  expect(holds(review(looked))).toContain("c2");
});

it("sees that a callout came back to a detail whose number changed", () => {
  const plan = (middle: string) =>
    renumberedOnB(
      [
        ["detail 6", "detail 7"],
        ["detail 5", "detail 5"],
      ],
      (r) => {
        for (const [old, now, place] of [
          ["P1", "P2", middle],
          ["P2", "P3", "detail 7"],
        ]) {
          r.issues.push({ sheet: "A-1", revision: now, received: true, replaces: { sheet: "A-1", revision: old } });
          for (const [i, spot] of ["grid A", "grid B", "upper, grid A"].entries())
            r.drawn.push({ object: `beam-${i + 1}`, in: at("A-1", now!, spot) });
          r.references.push(
            { object: "beam-2", in: at("A-1", now!, "grid B"), to: { sheet: "D-5", at: "detail 5" } },
            { object: "beam-3", in: at("A-1", now!, "upper, grid A"), to: { sheet: "D-5", at: place } },
          );
        }
      },
    );
  expect(holds(review(plan("detail 5")))).toEqual(["c1", "c2"]);
  expectOpen(review(plan("detail 5")), "confirmation", "beam-3");
  // Another number for the same detail is not another detail.
  for (const same of ["detail 6", "detail 7"])
    expect(review(plan(same))).toMatchObject({ settled: true, toClarify: [] });
});

it("keeps what relies on an unsettled sheet pending, also after a move", () => {
  // D-7 took over from D-5 and has two latest revisions.
  const fork = review(edit((r) => r.issues.push({ sheet: "D-7", revision: "B", received: true }), renumbered(true)));
  expect(fork.gaps[0]).toMatchObject({ sheet: "D-7", reason: "revisions A and B both read as current" });
  expect(states(fork).map((v: Json) => v[1])).toEqual(Array(3).fill("pending"));
  // No callout is involved here. The statement names its object.
  const named = (sheet: string) =>
    review(
      edit(
        (r) => {
          r.references = [];
          r.confirmations = [];
          r.statements = [say("a", five("A"), 1, { scope: { objects: ["beam-1"] } })];
          r.issues.push({ sheet, revision: "B", received: true });
        },
        sheet === "D-7" ? renumbered(true) : first,
      ),
    );
  for (const sheet of ["D-5", "D-7"]) {
    expect(fact(named(sheet), "beam-1")).toMatchObject({ status: "pending", value: null });
    expectOpen(named(sheet), "pending", "beam-1");
    expect(asked(named(sheet), "pending")[0].reason).toContain(sheet);
  }
});

it("names the objects a statement without a scope may be about", () => {
  const vague = (place: Json) =>
    review(
      edit((r) => {
        r.statements.push({ ...say("vague", place, 5, { property: "bolts", unit: "piece" }), scope: undefined });
        delete r.statements.at(-1).scope;
      }, first),
    );
  const objects = (place: Json) => asked(vague(place), "no scope")[0].objects;
  expect(objects(five("A"))).toEqual(["beam-1", "beam-2"]);
  // Drawn there, or with a callout there.
  expect(objects(at("S-1", "P1", "line 1"))).toEqual(["beam-1"]);
  expect(fact(vague(at("S-1", "P1", "line 1")), "beam-1", "bolts").status).toBe("pending");
  // Nothing links the place to anything, so it may be about all of them.
  expect(objects(at("S-1", "P1", "title"))).toEqual(["beam-1", "beam-2", "beam-3"]);
});

it("says how many rows it left out, and reads 50 places in one confirmation", () => {
  const many = edit((r) => {
    unconfirmed(r);
    r.issues.push({ sheet: "D-5", revision: "B", received: true, replaces: { sheet: "D-5", revision: "A" } });
    r.references = [];
    r.statements = [];
    for (let i = 0; i < 25; i++) {
      const scope = { objects: ["beam-1", "beam-2", "beam-3"] };
      r.statements.push(
        say(`a${i}`, at("D-5", "A", `n${i}`), 1, { scope }),
        say(`b${i}`, at("D-5", "B", `n${i}`), 2, { scope }),
      );
      r.drawn.push({ object: "beam-1", in: at("S-1", "P1", `line ${i + 10}`) });
    }
    r.confirmations = [yes("all", "beam-1", 2, ...Array.from({ length: 25 }, (_, i) => at("D-5", "B", `n${i}`)))];
  }, first);
  const report = review(many);
  const row = fact(report, "beam-1");
  expect(row).toMatchObject({ status: "confirmed", value: 2, sourcesLeftOut: 5, withdrawnLeftOut: 5 });
  expect([row.sources.length, row.withdrawn.length]).toEqual([20, 20]);
  expect(report.objects[0]).toMatchObject({ drawnLeftOut: 7 });
  expect(report.objects[0].drawn).toHaveLength(20);
  expect(asked(report, "changed")[0]).toMatchObject({ objects: ["beam-2", "beam-3"], valuesLeftOut: 30 });
  const places = (n: number) =>
    edit((r) => {
      r.confirmations[0].saw = Array.from({ length: n }, (_, i) => at("D-5", "A", `n${i}`));
    });
  expect(() => review(places(50))).not.toThrow();
  expect(() => review(places(51))).toThrow("expected 1 to 50 places");
});

it("treats awkward names as names", () => {
  const odd = ["__proto__", "constructor", "梁 1"];
  const text = JSON.stringify(first);
  const renamed = JSON.parse(
    odd.reduce((s, name, i) => s.replaceAll(`"beam-${i + 1}"`, `"${name}"`), text).replaceAll('"layers"', '"toString"'),
  );
  const report = review(renamed);
  expect(report).toMatchObject({ settled: true, count: { total: 3 } });
  expect(report.facts.map((f: Json) => [f.object, f.property, f.value])).toEqual(odd.map((o) => [o, "toString", 1]));
  expect(() => review(JSON.parse(text.replace('"project"', '"__proto__":{"a":1},"project"')))).toThrow(
    "unsupported field",
  );
  expect(() =>
    review(
      edit((r) => {
        r.statements[0].unit = "__proto__";
      }),
    ),
  ).toThrow("unsupported unit");
  // Properties are compared letter by letter. "Layers" is another property.
  const capital = review(
    edit((r) => {
      r.statements[3].property = "Layers";
    }),
  );
  expect(fact(capital, "beam-3", "Layers")).toMatchObject({ status: "stated" });
  expect(fact(capital, "beam-3")).toMatchObject({ status: "withdrawn", value: null });
});

it("holds every limit at its own number", () => {
  const limits: [string, number][] = [
    ["issues", 200],
    ["objects", 500],
    ["drawn", 1000],
    ["references", 1000],
    ["moves", 200],
    ["statements", 1000],
    ["confirmations", 500],
  ];
  // One past the limit is refused by count, before any row is read.
  for (const [name, limit] of limits) {
    const filled = (n: number) =>
      edit((r) => {
        r[name] = Array(n).fill(0);
      });
    expect(() => review(filled(limit + 1)), name).toThrow(`${name}: expected up to ${limit}`);
    expect(() => review(filled(limit)), name).toThrow("expected an object");
  }
  expect(() =>
    review(
      edit((r) => {
        r.project = "x".repeat(262_145);
      }),
    ),
  ).toThrow("record too large");
  const twice = { from: five("A"), to: five("B"), checkedBy: "reviewer" };
  expect(() => review(edit((r) => r.moves.push(twice, { ...twice, to: at("D-5", "B", "detail 6") })))).toThrow(
    "one place moves twice",
  );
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
