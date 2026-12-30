/** Storey-aware editor actions and context-sensitive completion (RM9.778). */
import { describe, expect, it } from "vitest";
import {
  compile,
  completion,
  definition,
  describe as describePlan,
  hover,
  rename,
  renameOutcome,
} from "../src/index.js";

describe("editor regressions (RM9.778)", () => {
  it.each(["c(", "place c(", "c", "if true { c( }", "via()"])(
    "refuses both halves of a shared rename when the second caller contains %s",
    (call) => {
      const via = call === "via()" ? "component via() { c( }" : "";
      const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  ${via}
  level 1 { let n = 4000 c() }
  level 2 { let n = 5000 ${call} }
}`;
      for (const pos of [src.indexOf("n ="), src.lastIndexOf("n ="), src.indexOf("n x")]) {
        expect(renameOutcome(src, pos, "v")).toEqual({
          refused: 'an incomplete component call may also read "n"',
        });
      }
    },
  );

  it.each(["c(", "# c()\n"])("keeps a built-in from silently replacing a storey function after %j", (call) => {
    const src = `plan "P" {
  component c() { room at (0,0) size max(1, 3000) x 3000 }
  level 1 { let max(a, b) = 4000 ${call} }
}`;
    const complete = src.replace(`4000 ${call}`, "4000 c()");
    expect(compile(complete).errors).toEqual([]);
    expect(describePlan(complete).rooms[0]?.area_m2).toBe(12);
    expect(renameOutcome(src, src.indexOf("max(a"), "v")).toEqual({
      refused: expect.stringContaining('"max"'),
    });
  });

  it("uses the confirmed caller for definition even if an earlier storey may also call the component", () => {
    const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  level 1 { let n=4000 c( }
  level 2 { let n=5000 c() }
}`;
    expect(definition(src, src.indexOf("n x"))?.start).toBe(src.indexOf("n=5000"));
    expect(renameOutcome(src, src.indexOf("n=5000"), "v")).toHaveProperty("refused");
  });

  it("does not rewrite a possible storey read as a forward reference to a later local", () => {
    const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 let n=3000 }
  level 1 { let n=4000 c( }
}`;
    const local = src.indexOf("n=3000");
    const full = src.replace("4000 c(", "4000 c()");
    expect(compile(full).errors).toEqual([]);
    expect(describePlan(full).rooms[0]?.area_m2).toBe(12);
    expect(rename(full, local, "v")?.map((e) => e.span.start)).toEqual([local]);
    expect(renameOutcome(src, local, "v")).toEqual({
      refused: 'an incomplete component call may also read "n"',
    });
  });

  it("keeps unrelated parameters, loop variables and block locals renameable", () => {
    for (const [body, declaration, use] of [
      ["component c(n) { let sizeValue=n }", "n)", "n }"],
      ["component c() { let n=2000 let sizeValue=n }", "n=2000", "n }"],
      ["if true { let n=2000 let sizeValue=n }", "n=2000", "n }"],
      ["for n in [2000] { let sizeValue=n }", "n in", "n }"],
      ["let f(n)=n+1", "n)", "n+"],
    ] as const) {
      const src = `plan "P" { ${body} component d() { room at (0,0) size n x 3000 } }`;
      const at = src.indexOf(declaration);
      const other = src.indexOf(use);
      for (const pos of [at, other]) {
        expect(
          rename(src, pos, "widthValue")
            ?.map((e) => e.span.start)
            .sort((a, b) => a - b),
        ).toEqual([at, other]);
      }
    }
  });

  it("reports an unbound component read instead of silently skipping it", () => {
    const src = 'plan "P" { component d() { room at (0,0) size n x 3000 } level 1 { let n=4000 } }';
    expect(renameOutcome(src, src.indexOf("n=4000"), "v")).toEqual({
      refused: 'a component reads "n" without a known binding',
    });
  });

  it("seed 9778: repairing a call before or after rename gives the same source and drawing, or a reason", () => {
    let state = 9778;
    const random = (limit: number) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state >>> 8) % limit;
    };
    const apply = (src: string, edits: NonNullable<ReturnType<typeof rename>>) =>
      [...edits]
        .sort((a, b) => b.span.start - a.span.start)
        .reduce((s, e) => s.slice(0, e.span.start) + e.newText + s.slice(e.span.end), src);
    let accepted = 0;
    let refused = 0;
    for (let trial = 0; trial < 12; trial++) {
      const levels = 3 + random(3);
      const broken = random(levels);
      const separate = (broken + 1 + random(levels - 1)) % levels;
      const caller = (broken + 1) % levels === separate ? (broken + 2) % levels : (broken + 1) % levels;
      const unrelated = trial % 4 === 3;
      const target = [broken, caller, separate, caller][trial % 4]!;
      const nested = random(2) === 1;
      const widths = Array.from({ length: levels }, (_, i) => 3000 + i * 500 + random(499));
      const remaining = widths.map(() => (random(2) ? "leaf()" : "wing()"));
      const partial = unrelated ? "wing() empty(# finish" : "wing(# finish";
      const repair = (s: string) => s.replace("# finish", ")");
      // Derive the expected names from the generated callers, independently of the scope walk.
      const plan = (renamed: boolean) => {
        const name = (shared: boolean) => (renamed && shared === (target !== separate) ? "span" : "n");
        const rows = widths.map((width, i) => {
          const local = name(i !== separate);
          const call = i === separate ? `own(${local})` : i === broken ? (nested ? "via()" : partial) : remaining[i];
          return `level ${i} { let ${local}=${width} ${call}\n}`;
        });
        return `plan "P" {
  component leaf() { room at (0,0) size ${name(true)} x 3000 }
  component wing() { leaf() }
  component own(k) { room at (0,0) size k x 3000 }
  component empty() {}
  ${nested ? `component via() { ${partial}\n}` : ""}
  ${rows.join("\n")}
}`;
      };
      const src = plan(false);
      const full = repair(src);
      const where = (s: string) => s.indexOf(`n=${widths[target]}`);
      expect(compile(src).errors.length).toBeGreaterThan(0);
      const before = compile(full);
      expect(before.errors).toEqual([]);
      expect(before.pages).toHaveLength(levels);
      const edits = rename(full, where(full), "span");
      expect(edits).not.toBeNull();
      const first = apply(full, edits!);
      expect(first).toBe(repair(plan(true)));
      const expected = compile(first);
      expect(expected.errors).toEqual([]);
      expect(expected.pages?.map((p) => p.svg)).toEqual(before.pages!.map((p) => p.svg));
      const outcome = renameOutcome(src, where(src), "span");
      if (!outcome) throw new Error(`Trial ${trial} returned neither edits nor a reason`);
      if ("refused" in outcome) {
        expect(outcome.refused).toContain('"n"');
        expect(target).not.toBe(separate);
        expect(unrelated).toBe(false);
        refused++;
      } else {
        const last = repair(apply(src, outcome.edits));
        expect(last).toBe(first);
        const result = compile(last);
        expect(result.errors).toEqual([]);
        expect(result.pages?.map((p) => p.svg)).toEqual(expected.pages!.map((p) => p.svg));
        expect(result.svg).toBe(expected.svg);
        accepted++;
      }
    }
    expect(accepted).toBeGreaterThanOrEqual(6);
    expect(accepted + refused).toBe(12);
  });

  it.each([
    'expect W_BED_UNDERSIZED reason "guest" furniture ',
    "level one {\n    furniture ",
    "level one {\n    furniture id=guest ",
  ])("recovers a fixture category inside %j", (prefix) => {
    const head = `plan "P" {\n  ${prefix}`;
    const src = head + (prefix.startsWith("level") ? "\n  }\n}" : "\n}");
    const labels = completion(src, head.length).map((item) => item.label);
    expect(labels).toEqual(expect.arrayContaining(["bed", "wc"]));
    expect(labels).not.toContain("room");
  });

  it("distinguishes furniture in value positions inside a broken header", () => {
    for (const value of [
      "let n=",
      "let n=height + ",
      "height ",
      "room id=",
      "room at (0,0) size ",
      "door on a.top offset ",
      "set ",
    ]) {
      const start = `plan "P" {\n  level one {\n    ${value}furniture `;
      const labels = completion(start + "\n  }\n}", start.length).map((item) => item.label);
      expect(labels).not.toContain("wc");
    }
  });

  it.each(["c(", "# c()\n"])("refuses a partial rename with an unresolved component call %j", (call) => {
    const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  level 1 { let n = 4000 ${call} }
}`;
    expect(rename(src, src.indexOf("n ="), "v")).toBeNull();
    const complete = src.replace(`4000 ${call}`, "4000 c()");
    expect(compile(complete).errors).toEqual([]);
    expect(rename(complete, complete.indexOf("n ="), "v")).toHaveLength(2);
  });

  it("recovers forward reads in the component block where they were written", () => {
    const src = 'plan "P" { component c() { room at (0,0) size w x 3000 let w = 3000 } }';
    const use = src.indexOf("w x");
    const decl = src.indexOf("w =");
    expect(definition(src, use)).toEqual({ start: decl, end: decl + 1 });
    for (const at of [use, decl]) {
      expect(
        rename(src, at, "v")
          ?.map((edit) => edit.span.start)
          .sort(),
      ).toEqual([use, decl]);
    }
    const nested = src.replace("room", "if true { room").replace("3000 } }", "3000 } } }");
    expect(definition(nested, nested.indexOf("w x"))?.start).toBe(nested.indexOf("w ="));
  });

  it("refuses to leave an unbound read behind even when a different component has a caller", () => {
    const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  component d() { room at (0,0) size n x 4000 }
  level 1 { let n = 4000 c() }
}`;
    expect(rename(src, src.indexOf("n ="), "v")).toBeNull();
    const other = src.replace("n x 4000", "m x 4000");
    expect(rename(other, other.indexOf("n ="), "v")).toHaveLength(2);
  });

  it("directs an interpolation suffix rename to the id, which can be renamed", () => {
    const src = 'plan "P" { room id=a at (0,0) size 3000x3000 furniture bed at (0,0) label "{a.right}" }';
    expect(renameOutcome(src, src.indexOf("right"), "bay")).toEqual({
      refused: 'place the cursor on the id "a" in this expression to rename it',
    });
    expect(rename(src, src.indexOf("a.right"), "bay")).toHaveLength(2);
  });

  it.each(["level 0", "while false", "for i in [1]"])("ends %s locals at the closing brace", (head) => {
    const src = `plan "P" { ${head} { let n = 2000 }level 1 { `;
    const end = src.indexOf("}");
    const hasLocal = (at: number) => completion(src, at).some((item) => item.label === "n");
    expect(hasLocal(end)).toBe(true);
    expect(hasLocal(end + 1)).toBe(false);
    expect(hasLocal(src.length)).toBe(false);
  });

  it("distinguishes a setting expression named furniture from a category slot", () => {
    const src = 'plan "P" {\nlet furniture=2700\nheight furniture\nroom at (0,0) size 3000x3000\n}';
    expect(compile(src).errors).toEqual([]);
    const items = completion(src, src.indexOf("room")).map((item) => item.label);
    expect(items).toContain("room");
    expect(items).not.toContain("wc");
  });

  it.each([
    ["furniture bed in a centered", "a centered"],
    ["room id=b right-of a size 3000x3000", "a size"],
    ["door on a.top at center width 800", "a.top"],
  ])("recognizes the statement after a furniture read in %s", (line, ref) => {
    const src = `plan "P" {
  room id=a at (0,0) size 3000x3000
  walls from rooms exterior 200 partition 100
  let furniture=2700
  let n=furniture
  ${line}
}`;
    expect(compile(src).errors).toEqual([]);
    expect(completion(src, src.indexOf(ref)).map((item) => item.label)).toEqual(["a"]);
  });

  it("keeps a false arm's own rooms under the caret but hides sibling arms", () => {
    const src = `plan "P" {
  room id=a at (0,0) size 3000x3000
  if false {
    room id=b at (3000,0) size 3000x3000
    if false { room id=c at (6000,0) size 3000x3000 }
    furniture bed in b centered
  }
  if false { room id=d at (9000,0) size 3000x3000 }
}`;
    expect(compile(src).errors).toEqual([]);
    const at = src.indexOf("b centered");
    for (const input of [src, src.slice(0, at)]) {
      expect(completion(input, at).map((item) => item.label)).toEqual(["a", "b"]);
    }
  });

  it("hides ids, categories, derived walls and landings from an inactive arm", () => {
    const prefix = `plan "P" {
  wall id=w1 exterior thickness 200 { (0,0) (3000,0) }
  if false {
    wall id=w2 interior thickness 100 { (0,3000) (3000,3000) }
    walls from rooms exterior 200 partition 100
    stair id=s { landing at (0,0) size 1000x1000 }
  }
`;
    const labels = (tail: string) => completion(prefix + tail, prefix.length + tail.length).map((i) => i.label);
    expect(labels("door on ")).toEqual(["w1"]);
    expect(labels("door at (100,0) width 900 wall ")).toEqual(["w1", "exterior"]);
    expect(labels("door on w1 at center width 900 on ")).toEqual([]);
  });

  it("offers only the other room across a line break in a between pair", () => {
    const prefix = `plan "P" {
  room id=a at (0,0) size 3000x3000
  room id=b right-of a size 3000x3000
  walls from rooms exterior 200 partition 100
  door between a and
  `;
    const src = prefix + "b at center width 900 }";
    expect(compile(src).errors).toEqual([]);
    expect(completion(src, prefix.length).map((item) => item.label)).toEqual(["b"]);
    expect(completion(prefix, prefix.length).map((item) => item.label)).toContain("room");
  });

  it("F01 follows a component to its calling storey and edits only its free variable", () => {
    const src = `plan "P" {
  component c() { room at (0,0) size n x 3000 }
  level 0 { let n = 2000 room at (0,0) size n x 3000 }
  level 1 { let n = 4000 c() }
}`;
    expect(compile(src).errors).toEqual([]);
    const use = { start: 48, end: 49 };
    const local = { start: 130, end: 131 };
    expect(definition(src, use.start)).toEqual(local);
    for (const at of [use.start, local.start]) {
      const edits = rename(src, at, "widthValue")!;
      expect(edits.map((e) => e.span).sort((a, b) => a.start - b.start)).toEqual([use, local]);
      const edited = [...edits]
        .sort((a, b) => b.span.start - a.span.start)
        .reduce((text, e) => text.slice(0, e.span.start) + e.newText + text.slice(e.span.end), src);
      expect(edited).toBe(src.replace("size n", "size widthValue").replace("n = 4000", "widthValue = 4000"));
      expect(compile(edited).errors).toEqual([]);
      expect(describePlan(edited)).toEqual(describePlan(src));
    }
    expect(rename(src, 75, "downstairs")?.map((e) => e.span.start)).toEqual([75, 103]);
  });

  it("F01 follows nested calls and repeated placements, even with a cycle elsewhere", () => {
    const src = `plan "P" {
  component leaf() { room at (0,0) size w x 3000 }
  component wing() { leaf() }
  component unused() { unused() leaf() }
  level 0 { let w=2000 room at (0,0) size w x 3000 }
  level 1 { let w=4000 place wing() as a at (0,0) place wing() as b at (6000,0) rotate 90 }
}`;
    expect(compile(src).errors).toEqual([]);
    const at = src.indexOf("w x");
    expect(definition(src, at)?.start).toBe(src.indexOf("w=4000"));
    expect(
      rename(src, at, "span")
        ?.map((e) => e.span.start)
        .sort(),
    ).toEqual([at, src.indexOf("w=4000")].sort());
  });

  it("F07 follows resolved room datums from inside a label in either direction", () => {
    const src = 'plan "P" { room id=a at (0,0) size 3000x3000 furniture bed at (0,0) label "a {a.right}" }';
    const decl = src.indexOf("a at");
    const use = src.indexOf("a.right");
    expect(definition(src, use)).toEqual({ start: decl, end: decl + 1 });
    for (const at of [decl, use, use + 1]) {
      const edits = rename(src, at, "bay")!;
      expect(edits.map((e) => e.span.start).sort()).toEqual([decl, use]);
      const edited = [...edits]
        .sort((a, b) => b.span.start - a.span.start)
        .reduce((text, e) => text.slice(0, e.span.start) + e.newText + text.slice(e.span.end), src);
      expect(edited).toBe(src.replace("id=a", "id=bay").replace("{a.", "{bay."));
      expect(compile(edited).errors).toEqual([]);
      expect(describePlan(edited).furniture[0]?.label).toBe("a 3000");
    }
    expect(definition(src, src.indexOf("a {"))).toBeNull();
    expect(rename(src, src.indexOf("a {"), "bay")).toBeNull();
  });

  it("F08 recovers an unfinished read in evaluation order", () => {
    const src = 'plan "P" {\n  let n=3000\n  if true {\n    room at (0,0) size n x\n    let n(v)=4000\n  }\n}';
    for (const input of [src, src.replace("n x", "n x 2000")]) {
      const at = input.indexOf("n x");
      expect(definition(input, at)?.start).toBe(input.indexOf("n=3000"));
      expect(hover(input, at)?.contents).toContain("let n =");
      expect(completion(input, at).find((i) => i.label === "n")?.detail).toContain("let n =");
    }
    const unbound = src.replace("let n=3000", "");
    expect(definition(unbound, unbound.indexOf("n x"))).toBeNull();
  });

  it("F10 ends parameter scope at a real closing brace, retaining an unfinished body", () => {
    const start = 'plan "P" { component c(n) { room at (0,0) size n x 3000 ';
    const hasParam = (src: string, at: number) => completion(src, at).some((i) => i.detail === "parameter n of c");
    expect(hasParam(start + "}c(3000) }", start.length + 1)).toBe(false);
    expect(hasParam(start + "} c(3000) }", start.length + 2)).toBe(false);
    expect(hasParam(start + "}c(3000) }", start.length)).toBe(true);
    expect(hasParam(start, start.length)).toBe(true);
  });

  it("F02 keeps a wrapped room edge in the reference slot but leaves a blank line alone", () => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      const start = 'plan "P" { room id=a at (0,0) size 3000x3000 furniture bed against' + eol + "  ";
      const src = start + "a.top }";
      expect(compile(src).errors).toEqual([]);
      for (let i = 0; i <= 5; i++) {
        const items = completion(src, start.length + i);
        expect(items.map((item) => item.label)).toEqual(["a"]);
        expect(items[0]?.detail).toBe("room · line 1");
      }
      expect(completion(start, start.length).some((i) => i.label === "a")).toBe(false);
    }
  });

  it("F03 excludes rooms in a literal false arm, including nested rooms, without guessing dynamic conditions", () => {
    const src = `plan "P" {
  let live = true
  room id=a at (0,0) size 3000x3000
  if false { room id=b at (0,0) size 3000x3000 if true { room id=c at (0,0) size 3000x3000 } }
  else { room id=d at (3000,0) size 3000x3000 }
  if live { room id=e at (6000,0) size 3000x3000 }
  furniture bed in a centered
}`;
    expect(compile(src).errors).toEqual([]);
    expect(completion(src, src.indexOf("a centered")).map((i) => i.label)).toEqual(["a", "d", "e"]);
    const partial = src.slice(0, src.indexOf("a centered"));
    expect(completion(partial, partial.length).map((i) => i.label)).toEqual(["a", "d", "e"]);
  });

  it("F09 distinguishes a read named furniture from a fixture statement", () => {
    const src = 'plan "P" {\n  let furniture=3000\n  let n=furniture\n  room at (0,0) size n x 3000\n}';
    const rotated = src.replace("let n=furniture", "let n=3000\n  furniture bed at (0,0) rotate furniture");
    for (const plan of [src, rotated.replace("furniture=3000", "furniture=90")]) {
      expect(compile(plan).errors).toEqual([]);
      const labels = completion(plan, plan.indexOf("room")).map((i) => i.label);
      expect(labels).toContain("room");
      expect(labels).not.toContain("wc");
    }
    const fixture = src.replace("room at", "furniture bed at");
    expect(completion(fixture, fixture.indexOf("bed")).map((i) => i.label)).toContain("wc");
  });

  it("F06 suppresses a template comment only until its own closing brace", () => {
    const src = 'plan "P" { let n=3000 room at (0,0) size 3000x3000 label "{n #x} {n}" }';
    expect(compile(src).errors).toEqual([]);
    expect(completion(src, src.indexOf("#x") + 2)).toEqual([]);
    expect(completion(src, src.lastIndexOf("{n") + 1).map((i) => i.label)).toContain("n");
    expect(completion(src, src.indexOf("#x")).map((i) => i.label)).toContain("n");
  });

  it("F12 documents strip and zone at statement heads and keeps strip at plan level", () => {
    for (const statement of [
      "strip right at (0,0) gap 0 height 3000 { room size 3000 }",
      "zone z { room at (0,0) size 3000x3000 }",
    ]) {
      const word = statement.split(" ")[0]!;
      const src = `plan "P" { ${statement} }`;
      expect(compile(src).errors).toEqual([]);
      const item = completion(src, 11).find((i) => i.label === word);
      expect(item?.kind).toBe("keyword");
      const help = word === "strip" ? "row of rooms" : "Group statements";
      expect(item?.doc).toContain(help);
      expect(hover(src, 11)?.contents).toContain(help);
    }
    const nested = 'plan "P" { level 1 { ';
    const labels = completion(nested, nested.length).map((i) => i.label);
    expect(labels).toContain("zone");
    expect(labels).not.toContain("strip");
  });

  it("F04 counts CR, LF and CRLF as the client does in a mixed document", () => {
    const src = 'plan "中😀" {\r\n\t\rroom id=a at (0,0) size 3000x3000\n\tfurniture bed in a centered\n}';
    const at = src.indexOf("a centered");
    expect(definition(src, at)).toEqual({ start: 24, end: 25 });
    expect(completion(src, at).find((i) => i.label === "a")?.detail).toBe("room · line 3");
  });

  it("F05 never describes a room id as a built-in, but still documents the call", () => {
    const src = 'plan "P" { room id=abs at (0,0) size abs(-3000) x 3000 furniture bed in abs centered }';
    expect(compile(src).errors).toEqual([]);
    for (const at of [src.indexOf("abs"), src.lastIndexOf("abs")]) {
      expect(definition(src, at)?.start).toBe(src.indexOf("abs"));
      expect(hover(src, at)?.contents ?? "").not.toContain("Built-in");
    }
    expect(hover(src, src.indexOf("abs("))?.contents).toContain("Built-in");
  });
});
