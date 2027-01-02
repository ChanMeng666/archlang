/**
 * `furniture shower … drain channel <edge> [offset <mm>] [length <mm>]` (RM9.1085, #2855): where the channel lies, what is
 * refused, and what reads and writes it. The eight cases are those of `docs/plans/product-roadmap/design/shower-channel.md`.
 */
import { describe as group, expect, it } from "vitest";
import { scaleSource } from "../src/cli/transform.js";
import { compile, describe, format, impact, lint, planFromJson, planToJson, repair } from "../src/index.js";
import { completion } from "../src/lsp.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n  ${body}\n}\n`;
const shower = (drain: string, place = "at (100,100) size 1000x1400"): string => `furniture shower ${place} ${drain}`;
const room = "room id=r at (0,0) size 3000x3000 uses bath\n  walls from rooms exterior 200 partition 100\n  ";
const channels = (source: string) => {
  expect(compile(source).errors.map((e) => e.message)).toEqual([]);
  return (describe(source).furniture ?? []).flatMap((f) => (f.drain ? [f.drain] : []));
};
/** The one channel of a plan, as its x and y ranges and its centre. */
const lies = (source: string): string => {
  const [d, ...more] = channels(source);
  expect(more).toEqual([]);
  const { at, along, length, width } = d!;
  const [w, h] = along === "x" ? [length, width] : [width, length];
  return `x ${at.x - w / 2} to ${at.x + w / 2}, y ${at.y - h / 2} to ${at.y + h / 2}, centre (${at.x}, ${at.y})`;
};
const refusals = (source: string): string[] =>
  compile(source).diagnostics.flatMap((d) =>
    d.severity === "error" ? [[d.code, d.message, ...(d.hints ?? [])].join(" | ")] : [],
  );
const drawing = (source: string): string => compile(source).svg;

group("the eight cases of the design note", () => {
  it.each([
    ["1. this bathroom", shower("drain channel top offset 100"), "x 200 to 1000, y 200 to 270, centre (600, 235)"],
    ["2. against the wall", shower("drain channel top"), "x 200 to 1000, y 100 to 170, centre (600, 135)"],
    [
      "3. along the long side",
      shower("drain channel left offset 50"),
      "x 150 to 220, y 200 to 1400, centre (185, 800)",
    ],
    [
      "4. case 1 turned by 180",
      shower("rotate 180 drain channel top offset 100"),
      "x 200 to 1000, y 1330 to 1400, centre (600, 1365)",
    ],
    [
      "6. a quarter turn",
      shower("rotate 90 drain channel top offset 100"),
      "x 930 to 1000, y 200 to 1400, centre (965, 800)",
    ],
    [
      "7. mirrored",
      `component c() { ${shower("drain channel left offset 50")} }\n  place c() as p at (2600,0) mirror x`,
      "x 2380 to 2450, y 200 to 1400, centre (2415, 800)",
    ],
    [
      "8. a small edge with its length written",
      shower("drain channel top length 150", "at (100,100) size 200x900"),
      "x 125 to 275, y 100 to 170, centre (200, 135)",
    ],
  ])("%s", (_, body, where) => expect(lies(plan(body))).toBe(where));

  it("5. too long", () => {
    expect(refusals(plan(shower("drain channel top length 1100")))).toEqual([
      "E_FURN_DRAIN | A channel with `length 1100` does not fit this edge, which is 1000 mm long | Delete `length` for a channel of 800 mm, or write 1000 or less.",
    ]);
  });

  it("8. a small edge with no length", () => {
    const [said] = refusals(plan(shower("drain channel top", "at (100,100) size 200x900")));
    expect(said).toMatch(/^E_FURN_DRAIN \| This edge is 200 mm long\..* `length 150`\.$/);
    expect(channels(plan(shower("drain channel top", "at (100,100) size 201x900")))[0]!.length).toBe(1);
  });
});

group("the edge is the shower's own", () => {
  it("follows every turn, and `mirror` swaps left and right", () => {
    const centre = (rest: string) => {
      const { at } = channels(plan(shower(rest, "at (0,0) size 1000x1400")))[0]!;
      return `${at.x},${at.y}`;
    };
    const edges = ["top", "right", "bottom", "left"];
    const page = ["500,35", "965,700", "500,1365", "35,700"];
    for (const [q, turn] of [0, 90, 180, 270].entries())
      for (const [i, edge] of edges.entries()) {
        expect(centre(`rotate ${turn} drain channel ${edge}`), `${edge} ${turn}`).toBe(page[(i + q) % 4]);
        const swapped = edge === "left" ? 1 : edge === "right" ? 3 : i;
        expect(centre(`rotate ${turn} mirror drain channel ${edge}`), `${edge} ${turn} mirror`).toBe(
          page[(swapped + q) % 4],
        );
      }
  });

  it("has a back: an anchor turns it to the wall as it does a wc, and `facing` is accepted", () => {
    for (const [edge, where] of [
      ["top", "1500,135"],
      ["right", "2865,1500"],
      ["bottom", "1500,2865"],
      ["left", "135,1500"],
    ]) {
      const { at } = channels(
        plan(`${room}${shower("drain channel top", `in r anchor ${edge} flush size 900x900`)}`),
      )[0]!;
      expect(`${at.x},${at.y}`, edge).toBe(where);
    }
    const against = plan(
      `${room}furniture shower against r.right offset 1000 size 1400x900 drain channel top offset 100`,
    );
    expect(channels(against)[0]).toMatchObject({ at: { x: 2765, y: 1000 }, along: "y" });
    const faced = (drain: string) =>
      plan(`${shower(`facing t ${drain}`)}\n  furniture table id=t at (3000,500) size 800x800`);
    expect(channels(faced("drain channel top"))[0]).toMatchObject({ at: { x: 135, y: 800 }, along: "y" });
    expect(refusals(faced(""))[0]).toContain("E_FACING_SYMMETRIC");
  });

  it("keeps its side where a component is placed twice, in a loop, and on an upper storey", () => {
    const body = `component c() { ${shower("drain channel left offset 50")} }\n  place c() as p at (0,0) rotate 90\n  place c() as q at (3000,0) rotate 90\n  for i in 0..2 { c() }`;
    const all = channels(plan(body));
    expect(all.map((d) => `${d.along} ${d.length}`)).toEqual(["x 1200", "x 1200", "y 1200", "y 1200"]);
    const up = describe(
      plan(
        `level 0 { room id=a at (0,0) size 3000x3000 }\n  level 1 { room id=b at (0,0) size 3000x3000\n ${shower("drain channel top")} }`,
      ),
    );
    expect(up.levels!.map((l) => l.furniture?.[0]?.drain?.at)).toEqual([undefined, { x: 600, y: 135 }]);
  });

  it("reads inches and feet, names and sums", () => {
    expect(
      channels(plan("furniture shower at (4in,4in) size 40in x 55in drain channel top offset 4in length 2ft"))[0],
    ).toEqual({ kind: "channel", at: { x: 610, y: 239 }, along: "x", length: 610, width: 70 });
    expect(
      lies(
        plan(`let offset = 50 let length = 400\n  ${shower("drain channel top length length * 2 offset offset + 50")}`),
      ),
    ).toBe("x 200 to 1000, y 200 to 270, centre (600, 235)");
  });
});

group("refused", () => {
  it.each([
    [
      "another kind",
      "furniture wc at (100,100) size 400x700 drain channel top",
      "Only a `shower` takes `drain channel`",
    ],
    ["an outline", "furniture shower polygon (0,0) (900,0) (900,900) drain channel top", "needs a rectangle"],
    ["a negative offset", shower("drain channel top offset 0 - 1"), "cannot be negative"],
    ["a length of 0", shower("drain channel top length 0"), "more than 0 mm"],
    ["past the far side", shower("drain channel top offset 1331"), "does not fit"],
    ["a shower less deep than the grate", shower("drain channel top", "at (0,0) size 900x60"), "at least 70 mm deep"],
  ])("%s, and the rest of the plan is read", (_, body, words) => {
    const found = compile(plan(body)).diagnostics.filter((d) => d.severity === "error");
    expect(found.map((d) => d.code)).toEqual(["E_FURN_DRAIN"]);
    expect(found[0]!.message + found[0]!.hints?.join(" ")).toContain(words);
    const source = plan(body);
    const { start, end } = found[0]!.span!;
    expect(source.slice(start, end)).toMatch(/^drain channel top/);
    expect(refusals(source.slice(0, start) + source.slice(end))).toEqual([]);
  });

  it("names a value that works", () => {
    const fixed = (drain: string, place: string | undefined, hint: RegExp, as: (n: string) => string): void => {
      const [said] = refusals(plan(shower(drain, place)));
      const n = hint.exec(said!)![1]!;
      expect(refusals(plan(shower(as(n), place))), said).toEqual([]);
    };
    for (const h of [900, 1400.5, 71])
      fixed(
        "drain channel top offset 5000",
        `at (0,0) size 900x${h}`,
        /offset` of ([\d.]+) or less/,
        (n) => `drain channel top offset ${n}`,
      );
    for (const w of [30, 130, 200])
      fixed("drain channel top", `at (0,0) size ${w}x900`, /`length ([\d.]+)`/, (n) => `drain channel top length ${n}`);
    fixed(
      "drain channel left length 9999",
      undefined,
      /write ([\d.]+) or less/,
      (n) => `drain channel left length ${n}`,
    );
    // Right at the far side still fits.
    expect(refusals(plan(shower("drain channel top offset 1330")))).toEqual([]);
  });

  it("is written once, on the shower's own line", () => {
    expect(refusals(plan(shower("drain channel top drain channel left")))[0]).toContain("E_DUP_CLAUSE");
    expect(refusals(plan(shower("drain channel top offset 1 offset 2")))[0]).toContain("`offset` is written twice");
    for (const wrapped of ["\n  drain channel top", "drain channel top\n  offset 100"])
      expect(refusals(plan(shower(wrapped)))[0], wrapped).toContain("E_PARSE");
  });

  it("leaves its words free as names, on the line after too", () => {
    const source = plan(
      `let drain = 1 let channel = 2\n  ${shower("drain channel top")}\n  drain = 300\n  channel = drain\n  furniture wc at (2000,channel)`,
    );
    expect(channels(source)).toHaveLength(1);
    expect(drawing(source)).toBe(drawing(plan(`${shower("drain channel top")}\n  furniture wc at (2000,300)`)));
  });
});

group("the plan", () => {
  const lines = (s: string): number => (drawing(plan(s)).match(/<line /g) ?? []).length;
  it("draws the channel and two falls in place of the tray, and two more behind a channel off the edge", () => {
    const [near, off] = [lines(shower("drain channel top")), lines(shower("drain channel top offset 100"))];
    expect(off - near).toBe(2);
    const tray = drawing(plan(shower("")));
    expect(tray).toContain("<circle");
    expect(drawing(plan(shower("drain channel top")))).not.toContain("<circle");
  });

  it("has a legend row for each of the two showers", () => {
    const rows = (body: string): number => (drawing(plan(`${body}\n  legend all`)).match(/>shower</gi) ?? []).length;
    const [tray, channel] = [shower(""), shower("drain channel top", "at (3000,100) size 1000x1400")];
    expect([rows(tray), rows(channel), rows(`${tray}\n  ${channel}`)]).toEqual([1, 1, 2]);
  });

  it("is a shower to every check: the same findings with and without the clause", () => {
    const codes = (drain: string) =>
      lint(
        plan(
          `${room}furniture shower at (50,100) size 900x900 ${drain}\n  furniture wc at (700,100) size 400x700 in r`,
        ),
      ).map((d) => [d.code, d.message]);
    expect(codes("").length).toBeGreaterThan(1);
    expect(codes("drain channel top")).toEqual(codes(""));
  });
});

group("read and written back", () => {
  const full = "drain channel left offset 50 length 600";
  it("formats to itself", () => {
    const printed = format(plan(shower("rotate 90   drain  channel left length 600 offset 50")));
    expect(printed).toContain("rotate 90 drain channel left offset 50 length 600");
    expect(format(printed)).toBe(printed);
  });

  it.each(["drain channel top", full, "rotate 270 mirror drain channel right offset 20"])(
    "goes to Plan JSON and back: %s",
    (drain) => {
      const source = plan(shower(drain));
      const { json } = planToJson(source) as unknown as { json: unknown };
      const back = planFromJson(json as never) as unknown as { source: string };
      expect(drawing(back.source)).toBe(drawing(source));
      expect(describe(back.source).furniture).toEqual(describe(source).furniture);
    },
  );

  it("checks a Plan JSON row before it prints one", () => {
    const said = (drain: unknown, more: object = { x: 0, y: 0, width: 900, height: 900 }) =>
      planFromJson({
        version: 1,
        plan: "J",
        rooms: [],
        walls: [],
        openings: [],
        furniture: [{ category: "shower", ...more, drain }],
      } as never).diagnostics.map((d) => `${d.code} ${/\/furniture\/0(\S*?):? /.exec(d.message)?.[1]}`);
    expect(said({ kind: "channel", edge: "top" })).toEqual([]);
    const ring = [0, 900].flatMap((y) => [
      { x: y, y },
      { x: 900 - y, y },
    ]);
    for (const [drain, path, more] of [
      ["channel top", "/drain"],
      [{ edge: "top" }, "/drain/kind"],
      [{ kind: "point", edge: "top" }, "/drain/kind"],
      [{ kind: "channel" }, "/drain/edge"],
      [{ kind: "channel", edge: "top offset 9 }" }, "/drain/edge"],
      [{ kind: "channel", edge: "top", offset: "1 }" }, "/drain/offset"],
      [{ kind: "channel", edge: "top", length: 0 }, "/drain/length"],
      [{ kind: "channel", edge: "top" }, "/drain", { polygon: ring }],
    ] as const) {
      const got = said(drain, more);
      expect(got.join(), JSON.stringify(drain)).toMatch(new RegExp(`^E_JSON_\\w+ ${path}`));
    }
    expect(said({ kind: "channel", edge: "top", wide: 70 }).join()).toContain("/drain");
  });

  it("keeps its sizes when the plan is scaled, as the shower keeps its own", () => {
    const source = plan(
      `${shower("drain channel top offset 100 length 800", "at (1000,2000) size 1000x1400")}\n  wall id=w partition thickness 100 { (0,0) (4000,0) }\n  furniture shower against wall w offset 2000 size 900x900 drain channel top offset 40`,
    );
    const scaled = scaleSource(source, "0.5") as unknown as { source: string };
    expect(scaled).toMatchObject({ ok: true });
    expect(scaled.source).toMatch(/at \(500, ?1000\) size 1000x1400 drain channel top offset 100 length 800/);
    expect(scaled.source).toMatch(/offset 1000 size 900x900 drain channel top offset 40/);
  });

  it("is moved by repair with its channel on the same side", () => {
    const before = plan(`${room}furniture shower id=s in r anchor bottom size 900x1200 drain channel top offset 50`);
    const after = repair(before).source;
    expect(after).not.toBe(before);
    // 900 wide and 1200 deep: the channel's middle is 85 mm in from the edge at the lower wall.
    const near = (s: string) => channels(s)[0]!.at.y;
    expect([near(before), near(after)]).toEqual([2915, 2815]);
    expect(after).toContain("drain channel top offset 50");
  });

  it("is named by `impact`, and an edge written the other way round the piece is no change", () => {
    const said = (a: string, b: string) =>
      impact(...([a, b].map((d) => plan(shower(d, "id=s at (0,0) size 1000x1400"))) as [string, string])).changed.map(
        (c) => c.detail,
      );
    expect(said("drain channel top", "drain channel top offset 100").join()).toContain("drain ");
    expect(said("", "drain channel top").join()).toContain("drain none");
    expect(said("drain channel left", "mirror drain channel right").join()).not.toContain("drain");
  });

  it("is in what the editor shows for `furniture`", () => {
    const item = completion('plan "P" {\n  ', 13).find((i) => i.label === "furniture");
    expect(item!.detail).toContain("[drain <channel top|right|bottom|left>");
  });
});
