/** Storey-aware editor actions and context-sensitive completion (RM9.778). */
import { describe, expect, it } from "vitest";
import { compile, completion, definition, describe as describePlan, hover, rename } from "../src/index.js";

describe("editor regressions (RM9.778)", () => {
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
