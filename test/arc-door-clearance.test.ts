/** Curved walls at a doorway, its written head and the fixtures beside it (RM9.789). */
import { expect, it } from "vitest";
import { compile, lintWithCoverage } from "../src/index.js";

const bow = "(1800,-2400) arc (-1800,-2400) radius 3000 cw major";
const reverse = "(-1800,-2400) arc (1800,-2400) radius 3000 ccw major";

function read(body: string) {
  const source = `plan "Arc" { units mm
    grid 1
    ${body}
  }`;
  expect(
    compile(source).diagnostics.filter((d) => d.severity === "error"),
    source,
  ).toEqual([]);
  return lintWithCoverage(source);
}

it("assigns the curved head skip to the room off the door's face", () => {
  // C=(0,0), R=3000. At (±3000,0) the 1.5t probes are at x=±2700 and ±3300.
  // The wall's horizontal chord would send both probes to x=±3000 instead.
  for (const [path, x] of [
    [bow, 3000],
    [reverse, 3000],
    [bow, -3000],
  ] as const) {
    const result = read(`wall exterior thickness 200 { (-6000,-4000) (6000,-4000) (6000,4000) (-6000,4000) close }
      wall id=w partition thickness 200 { ${path} }
      room at (${x > 0 ? 3100 : -5100},-500) size 2000x1000 label "书房"
      door at (${x},0) width 1200 head 2200
      roof overhang 500 ridge y pitch 45 eaves 1200 ceiling 1000`);
    const skips = result.coverage!.families.find((f) => f.family === "openings")!.skipped;
    expect(skips?.find((s) => s.reason === "curved-opening-host")?.rooms).toEqual(["书房"]);
    expect(result.diagnostics.filter((d) => d.code?.startsWith("W_OPENING_ABOVE_"))).toEqual([]);
  }
});
