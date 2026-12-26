/**
 * The statement-order law (RM1.5a): a plan's rooms written in another order are the same plan.
 *
 * `test/helpers/order-shuffle.ts` permutes the `room` statements in the source and compares
 * everything the plan says with the order of LISTING removed: `describe()`, `lint()` messages and
 * hints, `compile()` diagnostics, and every drawn primitive with the room labels where the label
 * pass left them. Three things are measured:
 *
 *  - the shipped single-storey examples, rooms reversed and twice shuffled: zero differences;
 *  - seeded random strips of rooms with a `polygon` void laid across a party line, where the void's
 *    owner is a vote between the rooms (CRF2): the vote and its tie read no order;
 *  - a stair whose ends stand on the line two rooms share: its room and the way out read no order;
 *  - the first-contact clinic whose labels once moved with its rooms reversed (preview-and-remodel
 *    J16): `relocateLabels` visits labels in plot order, so the labels stand where they stood.
 *
 * What still follows the source is named, not hidden: a listing (the caption, a schedule row's
 * number) and the `<a>|<b>` name of a derived wall, both removed by the helper; and, outside this
 * law, which of two rooms a door or a window standing exactly on their party line is given to, the
 * door `circulation` starts from when a plan has several entrances, and the wall `dims auto all`
 * samples for a thickness, and the order a message names two rooms in ("A and B"). Those read the
 * order of walls, doors and rooms and are not closed here.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describe as describePlan, type World } from "../src/index.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { ELIGIBLE_EXAMPLES, EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";
import { movable, orderFreeFacts, parse, reorder, rng, shuffled } from "./helpers/order-shuffle.js";

const ROOMS: ReadonlySet<string> = new Set(["room"]);

/** The orders tried for `n` movable statements: reversed, then `extra` seeded shuffles. */
function ordersFor(n: number, rand: () => number, extra: number): number[][] {
  const reversed = Array.from({ length: n }, (_, i) => n - 1 - i);
  return [reversed, ...Array.from({ length: extra }, () => shuffled(n, rand))];
}

/**
 * Assert every order of the rooms of `src` says what `src` says; returns how many orders were
 * compared. `only`, when given, keeps the lint findings of those codes alone.
 */
function expectOrderFree(
  where: string,
  src: string,
  rand: () => number,
  extra: number,
  world: World | undefined = EXAMPLES_WORLD,
  only?: ReadonlySet<string>,
): number {
  const plan = parse(src).plan;
  if (!plan) throw new Error(`${where}: does not parse`);
  const slots = movable(plan, src, ROOMS);
  if (slots.length < 2) return 0;
  const facts = (text: string) => {
    const f = orderFreeFacts(text, world);
    return only ? { ...f, lint: f.lint.filter((line) => only.has(line.slice(0, line.indexOf(" | ")))) } : f;
  };
  const base = facts(src);
  let compared = 0;
  for (const order of ordersFor(slots.length, rand, extra)) {
    if (order.every((v, i) => v === i)) continue;
    const moved = reorder(src, slots, order);
    expect(moved, `${where}: the permutation changed nothing`).not.toBe(src);
    expect(facts(moved), `${where}, rooms in order ${order.join(",")}`).toEqual(base);
    compared++;
  }
  return compared;
}

/** The strips below draw no walls, so `W_BOUNDARY_NO_WALL` names each pair of rooms, first written
 *  first: prose that follows the source. The void's own finding is what they are about. */
const ON_VOID: ReadonlySet<string> = new Set(["W_FURNITURE_ON_VOID"]);

describe("the helper", () => {
  it("moves only statements that write their own id, each into a slot one of them held", () => {
    const src = [
      `plan "t" {`,
      `  units mm`,
      `  room id=a at (0,0) size 3000x3000 label "A"`,
      `  door at (1500,0) width 900`,
      `  room id=b at (3000,0) size 3000x3000 label "B"`,
      `  room at (6000,0) size 3000x3000 label "C"`,
      `}`,
      ``,
    ].join("\n");
    const plan = parse(src).plan!;
    const slots = movable(plan, src, ROOMS);
    expect(slots.map((s) => (s as { id: string }).id)).toEqual(["a", "b"]);
    expect(reorder(src, slots, [1, 0])).toBe(
      src
        .replace(`room id=a at (0,0) size 3000x3000 label "A"`, "@")
        .replace(`room id=b at (3000,0) size 3000x3000 label "B"`, `room id=a at (0,0) size 3000x3000 label "A"`)
        .replace("@", `room id=b at (3000,0) size 3000x3000 label "B"`),
    );
    expect(reorder(src, slots, [0, 1])).toBe(src);
  });

  it("sees a difference when there is one: a room moved is not the same plan", () => {
    const at = (x: number): string =>
      `plan "t" {\n  units mm\n  room id=a at (0,0) size 3000x3000 label "A"\n  room id=b at (${x},0) size 3000x3000 label "B"\n}\n`;
    expect(orderFreeFacts(at(3000))).not.toEqual(orderFreeFacts(at(3100)));
    expect(orderFreeFacts(at(3000))).toEqual(orderFreeFacts(at(3000)));
  });
});

describe("rooms written in another order", () => {
  it("every shipped single-storey example says the same, reversed and shuffled", async () => {
    const rand = rng(0x5a17);
    let compared = 0;
    for (const rel of ELIGIBLE_EXAMPLES) {
      await yieldToEventLoop();
      compared += expectOrderFree(rel, EXAMPLE_FILES[rel]!, rand, 1);
    }
    // The law has a corpus: most examples write two rooms or more by id.
    expect(compared).toBeGreaterThan(30);
  }, 120_000);

  it("the clinic whose labels moved with its rooms reversed (J16) keeps every label", () => {
    const rel = "test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-walls-first/6-clinic.arch";
    const src = readFileSync(rel, "utf8");
    expect(expectOrderFree(rel, src, rng(16), 4, undefined)).toBeGreaterThan(3);
  }, 120_000);
});

/**
 * A strip of rooms with a `polygon` void across a party line. `tie` lays the void symmetrically, so
 * the two rooms hold equal shares of it and only the tie rule can choose.
 */
function strip(rand: () => number, tie: boolean): { src: string; rooms: string[] } {
  const n = 2 + Math.floor(rand() * 3);
  const names = ["north", "east", "atrium", "hall", "court"].sort(() => rand() - 0.5).slice(0, n);
  const widths = names.map(() => 3000 + 500 * Math.floor(rand() * 5));
  const lines: string[] = [`plan "strip" {`, `  units mm`, `  grid 50`];
  let x = 0;
  const lefts: number[] = [];
  names.forEach((id, i) => {
    lefts.push(x);
    lines.push(`  room id=${id} at (${x},0) size ${widths[i]}x5000 label "${id}"`);
    x += widths[i]!;
  });
  const k = 1 + Math.floor(rand() * (n - 1)); // the party line the void crosses
  const line = lefts[k]!;
  const half = 600 + 100 * Math.floor(rand() * 6);
  const skew = tie ? 0 : 100 * (1 + Math.floor(rand() * 4)) * (rand() < 0.5 ? -1 : 1);
  const [l, r] = [line - half + skew, line + half + skew];
  // A T: a bar across the line and a stem centred on it, so the ring is cut into several pieces.
  lines.push(
    `  void id=well polygon (${l},1000) (${r},1000) (${r},2000) (${line + 200 + skew},2000) (${line + 200 + skew},3000) (${line - 200 + skew},3000) (${line - 200 + skew},2000) (${l},2000)`,
  );
  lines.push(`  furniture id=rug rug at (${line - 300},1200) size 600x600`);
  lines.push(`}`, ``);
  return { src: lines.join("\n"), rooms: [names[k - 1]!, names[k]!] };
}

describe("a void's room is a vote that reads no order (CRF2)", () => {
  it("a tied vote goes to the same room however the rooms are written", () => {
    const rand = rng(0xc2f2);
    let ties = 0;
    for (let i = 0; i < 24; i++) {
      const { src, rooms } = strip(rand, true);
      const owner = describePlan(src).voids?.[0]?.room;
      expect(rooms, src).toContain(owner);
      // Equal shares: the room whose id sorts first, wherever it is written.
      expect(owner, src).toBe([...rooms].sort()[0]);
      ties += expectOrderFree(`tie ${i}`, src, rand, 3, undefined, ON_VOID);
    }
    expect(ties).toBeGreaterThan(24);
  }, 120_000);

  it("an uneven vote goes to the room holding more of the void, in every order", () => {
    const rand = rng(0xc2f3);
    for (let i = 0; i < 16; i++) {
      const { src, rooms } = strip(rand, false);
      expect(rooms, src).toContain(describePlan(src).voids?.[0]?.room);
      expectOrderFree(`uneven ${i}`, src, rand, 3, undefined, ON_VOID);
    }
  }, 120_000);

  it("the tie is real: with the tied rooms renamed, the other one wins", () => {
    const src = (a: string, b: string): string =>
      `plan "t" {\n  units mm\n  grid 50\n  room id=${a} at (0,0) size 4000x5000 label "L"\n  room id=${b} at (4000,0) size 4000x5000 label "R"\n  void id=well polygon (3000,1000) (5000,1000) (5000,2000) (4200,2000) (4200,3000) (3800,3000) (3800,2000) (3000,2000)\n}\n`;
    expect(describePlan(src("a", "b")).voids?.[0]?.room).toBe("a");
    expect(describePlan(src("b", "a")).voids?.[0]?.room).toBe("a");
  });
});

describe("a stair stepped onto or off on the line two rooms share", () => {
  // The line runs up the middle of the flight, so both ends of it are on both rooms' floors.
  const src = (a: string, b: string): string =>
    `plan "t" {\n  units mm\n  level 1 {\n    room id=${a} at (0,0) size 4000x9000 label "L"\n    room id=${b} at (4000,0) size 4000x9000 label "R"\n    stair id=st at (3500,2000) size 1000x4000 dir up\n  }\n  level 2 {\n    room id=${a} at (0,0) size 4000x9000 label "L"\n    room id=${b} at (4000,0) size 4000x9000 label "R"\n    stair id=st at (3500,2000) size 1000x4000 dir down\n  }\n}\n`;
  const swapped = (text: string): string => text.replace(/^( *room id=\w+ at \(0.*)\n( *room .*)$/gm, "$2\n$1");
  const answers = (text: string) => {
    const d = describePlan(text, { facts: ["egress"] });
    const { rooms, ...egress } = d.egress!;
    // A listing follows the source; what is said of each room does not.
    const key = (r: { level?: number; id: string }): string => `${r.level} ${r.id}`;
    return {
      stops: d.levels?.map((l) => l.verticals?.map((v) => [v.id, v.room])),
      vertical: d.vertical,
      egress,
      rooms: [...rooms].sort((x, y) => (key(x) < key(y) ? -1 : 1)),
    };
  };

  it("gives it to the room whose id sorts first, in either order, with the same way out", () => {
    for (const [a, b] of [
      ["a", "b"],
      ["b", "a"],
    ] as const) {
      const plan = src(a, b);
      expect(swapped(plan)).not.toBe(plan);
      expect(answers(swapped(plan))).toEqual(answers(plan));
      expect(JSON.stringify(answers(plan).stops)).toContain('"a"');
      expect(JSON.stringify(answers(plan).stops)).not.toContain('"b"');
    }
  });
});
