/** A roof hint must name a circuit the author can actually paste (RM9.676). */
import { expect, it } from "vitest";
import { compile, ERROR_CATALOG } from "../src/index.js";

const plan = (body: string) => `plan "屋顶" { units mm\n${body}\n}`;
const north = "wall id=n exterior thickness 200 { (0,0) (6000,0) }";
const east = "wall id=e exterior thickness 300 { (6000,0) (6000,5000) }";
const south = "wall id=s exterior thickness 200 { (6000,5000) (0,5000) }";
const west = "wall id=w exterior thickness 200 { (0,5000) (0,0) }";
const walls = [north, east, south, west].join("\n");
const line = "roof overhang 400";
const over = (body: string) => plan(`${body}\n${line}`);
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");

function hint(src: string) {
  const ds = errors(src);
  expect(ds.map((d) => d.code)).toEqual(["E_ROOF_AMBIGUOUS"]);
  const message = ds[0]!.message;
  expect(message).toContain("List open exterior walls in order");
  const quote = message.split("`").find((s) => s.startsWith("roof overhang ") && s.includes(" wall ("));
  expect(quote).toBeDefined();
  return quote!;
}

function paste(src: string, ids: string, before = line, mm = "400") {
  const quote = hint(src);
  expect(quote).toBe(`roof overhang ${mm} wall (${ids})`);
  expect(errors(src.replace(before, quote))).toEqual([]);
}

it("pastes the catalogue example and keeps the actual projection and wall ids", () => {
  const entry = ERROR_CATALOG.E_ROOF_AMBIGUOUS!;
  paste(entry.example, "wn,we,ws,ww");
  expect(entry.fix).toContain("roof overhang 400 wall (wn,we,ws,ww)");
  expect(entry.fixed).toContain("roof overhang 400 wall (wn,we,ws,ww)");
  paste(over(walls), "n,e,s,w");
  paste(over(walls).replace(line, "roof overhang 400 ridge x pitch 37"), "n,e,s,w");
  paste(over(walls.replace("id=n ", "id=right-of ")), "right-of,e,s,w");
  paste(over(walls).replace(line, "roof overhang 725.25"), "n,e,s,w", "roof overhang 725.25", "725.25");
  paste(over(walls).replace(line, "roof overhang 2 * 250"), "n,e,s,w", "roof overhang 2 * 250", "500");
});

it("walks shuffled, reversed and split walls, including two whole paths", () => {
  const back = north.replace("(0,0) (6000,0)", "(6000,0) (0,0)");
  paste(over([back, south, east, west].join("\n")), "n,w,s,e");
  const split = walls.replace(
    north,
    `${north.replace("6000", "2500")}\nwall id=mid exterior thickness 200 { (6000,0) (2500,0) }`,
  );
  paste(over(split), "n,mid,e,s,w");
  paste(over(`${north}\nwall id=rest exterior thickness 200 { (6000,0) (6000,5000) (0,5000) (0,0) }`), "n,rest");
  paste(over(walls.replace("(6000,5000) (0,5000)", "(6000,5000) (3000,5000) (0,5000)")), "n,e,s,w");
  expect(hint(over(split.replace("mid exterior thickness 200", "mid exterior thickness 205")))).toContain("<id>");
});

it("uses only this storey's standing walls and names a placed instance in its own order", () => {
  const src = plan(
    `level 1 "Lower" height 3000 {\n${walls}\n}\nlevel 2 "Upper" {\n${walls.replace("id=n ", "id=upper ")}\n${line}\n}`,
  );
  paste(src, "upper,e,s,w");
  const extra = `${north.replace("id=n", "id=old").replace("200 {", "200 status demolish {")}\nwall id=p partition thickness 100 { (2000,0) (2000,5000) }`;
  paste(over(`${extra}\n${walls}`), "n,e,s,w");
  paste(over(`for i in 0..1 {\n${walls}\n}`), "n,e,s,w");
  const placed = `component part() {\n${walls}\n}\nplace part() as a at (0,0) rotate 90 mirror x`;
  paste(over(placed), "a.n,a.e,a.s,a.w");
  expect(hint(over(placed.replace("id=n ", "id=right-of ")))).toContain("<id>");
  expect(hint(over(`${placed}\nplace part() as b at (10000,0)`))).toContain("<id>");
});

it("takes endpoints after grid snapping and gives no invented or invalid list", () => {
  const gap = walls.replace("(0,5000) (0,0)", "(0,5000) (0,1)");
  paste(over(`grid 5\n${gap}`), "n,e,s,w");
  const closed = "wall id=box exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }";
  const notch = "wall id=dent exterior thickness 400 { (0,0) (1000,0) (1000,3000) (2000,3000) (2000,0) (6000,0) }";
  const bow =
    "wall id=a exterior thickness 200 { (0,0) (6000,5000) (6000,0) }\nwall id=b exterior thickness 200 { (6000,0) (0,5000) (0,0) }";
  for (const body of [
    `grid 1\n${gap}`,
    walls.replace("id=w ", ""),
    walls.replace("e exterior", "e partition"),
    walls.replace("(6000,0) }", "arc (6000,0) radius 5000 }"),
    walls.replace(north, notch),
    `${walls}\nwall id=branch exterior thickness 200 { (0,0) (2000,2000) }`,
    `${closed}\n${closed.replace("id=box", "id=other")}`,
    bow,
  ]) {
    expect(hint(over(body))).toBe("roof overhang 400 wall (<id>,<id>,…)");
  }
  expect(errors(plan(`${walls.replace(north, notch)}\n${line} wall (dent,e,s,w)`)).map((d) => d.code)).toEqual([
    "E_ROOF_SELF_INTERSECT",
  ]);
  expect(errors(over(closed))).toEqual([]);
  expect(hint(over(walls).replace("overhang 400", "overhang 33554432"))).toContain("<id>");
});

it("never prints a partial list or hides a duplicate id", () => {
  const named = (size: number) => over(walls.replace("id=n ", `id=${"n".repeat(size)} `));
  paste(named(250), `${"n".repeat(250)},e,s,w`);
  for (const size of [251, 60_000]) expect(hint(named(size))).toBe("roof overhang 400 wall (<id>,<id>,…)");
  const ds = errors(over(walls.replace("id=e ", "id=n ")));
  expect(ds.map((d) => d.code)).toEqual(["E_DUP_ID", "E_ROOF_AMBIGUOUS"]);
  expect(ds[1]!.message).toContain("wall (<id>,<id>,…)");
});

it("keeps the inferred outer wall of a courtyard from rooms", () => {
  const court = `room id=n at (0,0) size 9000x3000 label ""
room id=s at (0,6000) size 9000x3000 label "南"
room id=w at (0,3000) size 3000x3000
room id=e at (6000,3000) size 3000x3000
outdoor patio at (3000,3000) size 3000x3000
walls from rooms exterior 200 partition 100`;
  expect(errors(over(court))).toEqual([]);
  const derived = over(`component box() {
  room id=a at (0,0) size 6000x4000
  walls from rooms exterior 200 partition 100
}
place box() as one at (0,0)
place box() as two at (8000,0)`);
  expect(hint(derived)).toBe("roof overhang 400 wall (<id>,<id>,…)");
  expect(errors(derived)[0]!.message).not.toMatch(/one\.|two\.|exterior#/);
});

it("keeps the refusal when the plan runs out of advice or a single walk is too large", () => {
  const repeated = errors(plan(`${walls}\n${(line + "\n").repeat(40)}`));
  expect(repeated.map((d) => d.code)).toEqual(Array(40).fill("E_ROOF_AMBIGUOUS"));
  expect(repeated[0]!.message).toContain("wall (n,e,s,w)");
  expect(repeated[39]!.message).toContain("wall (<id>,<id>,…)");
  // Splitting a straight run costs pairs in the wall check, but only four corners
  // remain after offset. The 123-edge wall loop alone costs 7,503 pairs.
  const split = (length: number) => {
    const path = Array.from({ length }, (_, i) => `(${(i * 6000) / length},0)`).join(" ");
    return walls.replace("(0,0) (6000,0)", `${path} (6000,0)`);
  };
  paste(over(split(100)), "n,e,s,w");
  const long = split(120);
  expect(hint(over(long))).toContain("<id>");
  expect(errors(plan(`${long}\n${line} wall (n,e,s,w)`))).toEqual([]);
});

it("distinguishes an open single host from a repeat, gap and non-exterior list member", () => {
  const refusal = (selector: string, body = walls) => {
    const ds = errors(plan(`${body}\n${line} wall ${selector}`));
    expect(ds.map((d) => d.code)).toEqual(["E_ROOF_WALL"]);
    return ds[0]!.message;
  };
  expect(refusal("n")).toContain("wall (");
  expect(refusal("(n,e,s,n)")).toContain("repeats member 1");
  expect(refusal("(n,s,e,w)")).toContain("endpoints and order");
  expect(refusal("(n,e,s,w)", walls.replace("e exterior", "e partition"))).toContain("open exterior wall");
});
