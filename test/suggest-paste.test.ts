/** Paste each suggestion separately, as a reader following the advice would. */
import { expect, it } from "vitest";
import { compile, describe, lint, makeVirtualWorld, suggestTopology, type World } from "../src/index.js";
import type { Suggestion } from "../src/suggest.js";
import { rng } from "./helpers/order-shuffle.js";

function paste(source: string, hint: Suggestion, text: string, world?: World) {
  const at = hint.insertAt ?? source.lastIndexOf("}");
  const edited = source.slice(0, at) + "\n" + text + "\n" + source.slice(at);
  expect(compile(edited, { world }).errors, edited).toEqual([]);
  expect(
    lint(edited, { world }).filter((d) => d.level === hint.level && d.code === hint.code),
    edited,
  ).toEqual([]);
  const summary = describe(edited, { world });
  expect(summary.ok, edited).toBe(true);
  return hint.level === undefined ? summary : summary.levels!.find((l) => l.level === hint.level)!;
}

const front = (height: number) => `plan "P" {
  wall id=w exterior thickness 200 height ${height} { (0,0) (4000,0) }
  room id=a at (0,0) size 4000x3000 uses bedroom
}`;

it.each([900, 900.0001, 1900, 2099.9999, 2100, 2200])(
  "fits the head to a %s mm host and leaves room above a window sill",
  (height) => {
    const source = front(height);
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(
      height > 900 ? ["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"] : ["W_NO_ENTRANCE"],
    );
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      expect(text.endsWith(` head ${height}`)).toBe(height < 2100);
      if (hint.code === "W_NO_ENTRANCE") expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(result.windows[0]!.room).toBe("a");
    }
  },
);

it("uses a unique category or coordinates when a wall id also names another wall's class", () => {
  for (const extra of ["", "wall exterior thickness 200 { (5000,0) (6000,0) }"]) {
    const source = `plan "P" {
      wall id=partition exterior thickness 200 { (0,0) (4000,0) }
      wall partition thickness 100 { (0,3000) (4000,3000) }
      ${extra}
      room id=a at (0,0) size 4000x3000 uses bedroom
    }`;
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"]);
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      expect(text).toContain(extra ? "at (2000, 0)" : "on exterior at 50%");
      if (hint.code === "W_NO_ENTRANCE") expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(result.windows[0]!.room).toBe("a");
    }
  }
});

const directions = Array.from({ length: 8 }, (_, i) => i);

// Map the two axes independently, including reversal of the wall's traversal.
function approach(i: number) {
  const point = (x: number, y: number) => {
    const u = i & 1 ? 3000 - x : x;
    const v = i & 2 ? 3000 - y : y;
    return i & 4 ? `(${v},${u})` : `(${u},${v})`;
  };
  const strip = (start: number, end: number) =>
    `polygon ${point(start, -1000)} ${point(end, -1000)} ${point(end, 0)} ${point(start, 0)}`;
  const plan = (body: string) => `plan "P" {
    room id=a at (0,0) size 3000x3000
    wall id=w exterior thickness 200 { ${point(0, 0)} ${point(3000, 0)} }
    ${body}
  }`;
  return { strip, plan };
}

it.each(directions)("avoids water and tries another stretch of the same wall, direction %i", (i) => {
  const { plan, strip } = approach(i);
  const water = `outdoor water ${strip(0, 3000)}`;
  const wet = plan(water);
  expect(compile(wet).errors).toEqual([]);
  expect(lint(wet).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  expect(suggestTopology(wet)).toEqual([]);
  for (const body of [`outdoor water ${strip(1200, 3000)}`, `${water}\n outdoor paving ${strip(0, 1200)}`]) {
    const source = plan(body);
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE"]);
    const h = hints[0]!;
    const added = paste(source, h, h.candidates[0]!.insertText);
    expect(added.doors[0]!.between).toEqual(["exterior", "a"]);
  }
});

it("withholds an attachment that also reads as the edge of a room", () => {
  const source = `plan "P" {
    component front() { wall id=top exterior thickness 200 { (0,0) (3000,0) } }
    place front() as p at (0,0)
    room id=p at (0,0) size 3000x3000
  }`;
  expect(compile(source).errors).toEqual([]);
  expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
  expect(suggestTopology(source)).toEqual([]);
  const control = source.replace("room id=p", "room id=a");
  const hint = suggestTopology(control)[0]!;
  expect(paste(control, hint, hint.candidates[0]!.insertText).doors[0]!.between).toEqual(["exterior", "a"]);
});

it.each(Array.from({ length: 16 }, (_, i) => i))("checks every paste on a shared bathroom wall, sample %i", (i) => {
  const random = rng(0x41a7d35b + i);
  const hall = 901 + Math.floor(2800 * random());
  const span = hall + 3000 + Math.floor(3000 * random());
  const source = `plan "P" {
    room id=a at (0,0) size ${hall}x3000 label "走廊"
    room id=b at (${hall},0) size ${span - hall}x3000 uses bedroom
    room id=c at (0,3000) size ${span}x3000 uses bath
    wall id=e exterior thickness 200 { (0,0) (${span},0) }
    wall id=v partition thickness 100 { (${hall},0) (${hall},3000) }
    wall id=h partition thickness 100 { (0,3000) (${span},3000) }
    door on e at 450 width 800
    door on v at 1500 width 800
    door on h at ${span - 800} width 800
  }`;
  const before = lint(source).map((d) => d.code);
  const hints = suggestTopology(source);
  expect(hints.map((h) => h.code)).toEqual(["W_BEDROOM_NO_WINDOW", "W_BATH_VIA_BEDROOM"]);
  for (const hint of hints) {
    expect(before).toContain(hint.code);
    expect(hint.candidates.length).toBeGreaterThan(0);
    for (const candidate of hint.candidates) {
      const page = paste(source, hint, candidate.insertText);
      if (hint.code === "W_BEDROOM_NO_WINDOW") expect(page.windows.at(-1)!.room).toBe("b");
      else {
        expect(candidate.rationale).toContain('to "a"');
        expect(page.doors.at(-1)!.between).toEqual(["a", "c"]);
        expect(page.doors.at(-1)!.straddles).toBeUndefined();
      }
    }
  }
});

it.each(directions)("names the new entrance only when automatic numbering collides, direction %i", (i) => {
  const { plan } = approach(i);
  for (const id of ["door_1", "other"]) {
    const source = plan(`window id=${id} on w at 25% width 1000`);
    expect(compile(source).errors).toEqual([]);
    expect(lint(source).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    const h = suggestTopology(source).find((s) => s.code === "W_NO_ENTRANCE")!;
    const text = h.candidates[0]!.insertText;
    const added = paste(source, h, text);
    if (id === "door_1") expect(text).toMatch(/^door id=\w+ on w at 72\.5% width 900$/);
    else expect(text).toBe("door on w at 72.5% width 900");
    expect(added.doors[0]!.between).toEqual(["exterior", "a"]);
    expect(added.windows[0]!.id).toBe(id);
  }
});
it("checks expanded imports and reserves the replacement across storeys", () => {
  const world = makeVirtualWorld({
    "lib.arch": 'plan "Glass" { component glass() { window id=door_1 on w at 25% width 1000 } }',
  });
  const source = `plan "P" {
    import "lib.arch": glass
    level 0 {
      room id=a at (0,0) size 3000x3000
      wall id=w exterior thickness 200 { (0,0) (3000,0) }
      glass()
    }
    level 1 { room id=door_suggest_1 at (0,0) size 3000x3000 }
  }`;
  const h = suggestTopology(source, { world }).find((s) => s.code === "W_NO_ENTRANCE")!;
  expect(h.level).toBe(0);
  const text = h.candidates[0]!.insertText;
  expect(text).toBe("door id=door_suggest_2 on w at 72.5% width 900");
  const page = paste(source, h, text, world);
  expect(page.doors[0]!.between).toEqual(["exterior", "a"]);
  expect(page.windows[0]!.id).toBe("door_1");
});

it("also protects window ids and preserves a safe implicit door id", () => {
  const source = front(1900)
    .replace("id=w ", "id=door_1 ")
    .replace("uses bedroom", "uses bedroom\n column id=window_1 at (0,0) size 200x200");
  const [door, window] = suggestTopology(source);
  const entry = door!.candidates[0]!.insertText;
  expect(entry).toBe("door on door_1 at 50% width 900 head 1900");
  expect(paste(source, door!, entry).doors[0]!.id).toBe("door_1_");
  const light = window!.candidates[0]!.insertText;
  expect(light).toBe("window id=window_suggest_1 on door_1 at 50% width 1200 head 1900");
  expect(paste(source, window!, light).windows[0]!.room).toBe("a");
});
