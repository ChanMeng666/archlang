/**
 * RM9.668: small houses made from a seed, for asking whether two ways of working out a view agree. Every kind of solid
 * a view shows is in some of them: roofs that meet in valleys, turned a little or a lot, hipped, dormers, walls that
 * end at them, flights, fences at any angle, and walls and openings that begin or end where something else does.
 */

/** mulberry32: a fixed sequence for a fixed seed. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type At = (x: number, y: number) => string;

export function randomHouse(seed: number): string {
  const r = random(seed * 977 + 13);
  const int = (lo: number, hi: number): number => Math.floor(lo + r() * (hi - lo + 1));
  const pick = <T>(xs: readonly T[]): T => xs[int(0, xs.length - 1)] as T;
  const chance = (p: number): boolean => r() < p;
  // Straight, or turned by a little (faces nearly along the view) or by a lot. A turned house is of polygons alone.
  const turn = chance(0.35) ? (pick([0.05, 0.4, 2, 7, 25, 45, 63, 89.7]) * Math.PI) / 180 : 0;
  const p: At = (x, y) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return turn === 0 ? `(${x},${y})` : `(${Math.round(x * c - y * s)},${Math.round(x * s + y * c)})`;
  };
  const box = (x0: number, y0: number, x1: number, y1: number): string =>
    [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)].join(" ");
  const [W, H] = [int(50, 90) * 100, int(40, 70) * 100];
  const wing = chance(0.6);
  const [wx0, wx1, wy] = [int(5, 15) * 100, int(30, 45) * 100, H + int(15, 35) * 100];
  const storeys = int(1, 2);
  const thick = pick([200, 300, 365]);
  const flight = storeys === 2 && turn === 0 && chance(0.6);
  const [sx, sy] = [int(6, 20) * 100, 700];
  const out: string[] = ['plan "Random house" {', "  units mm"];
  for (let level = 0; level < storeys; level++) {
    const top = level === storeys - 1;
    out.push(`  level ${level} height ${pick([2500, 2600, 2750])} slab ${pick([180, 200, 250])} {`);
    out.push(`    wall id=w${level} exterior thickness ${thick} { ${box(0, 0, W, H)} close }`);
    if (wing) out.push(`    wall id=x${level} exterior thickness ${thick} { ${box(wx0, H, wx1, wy)} close }`);
    for (let i = int(0, 4); i > 0; i--) {
      const [x, y] = [int(5, W / 100 - 5) * 100, int(5, H / 100 - 5) * 100];
      const ends = pick([
        [x, 0, x, H],
        [0, y, W, y],
        [x, y, W, y],
        [x, 0, Math.min(W - 300, x + 700), H],
      ]) as [number, number, number, number];
      const high = chance(0.2) ? ` height ${int(8, 24) * 100}` : "";
      out.push(
        `    wall id=p${level}${i} partition thickness ${pick([80, 100, 150])}${high} { ${p(ends[0], ends[1])} ${p(ends[2], ends[3])} }`,
      );
    }
    if (turn === 0) out.push(`    room id=r${level} at (0,0) size ${W}x${H} label "R${level}"`);
    const around = [0.5, W + 0.5 * H, 1.5 * W + H, 2 * W + 1.5 * H];
    around.forEach((at, i) => {
      if (chance(0.45))
        out.push(
          `    window id=o${level}${i} on w${level} at ${Math.round((i === 0 ? W / 2 : at) + int(-8, 8) * 50)} width ${pick([600, 900, 1200])} sill ${int(0, 10) * 100} head ${int(15, 23) * 100}`,
        );
    });
    if (flight) {
      if (level > 0) out.push(`    void at (${sx},${sy}) size 900x3000`);
      out.push(`    stair id=st at (${sx},${sy}) size 900x3000 dir ${level === 0 ? "up" : "down"}`);
    }
    if (level === 0 && chance(0.7)) {
      const style = pick(["picket", "picket", "panel", "post"]);
      const [y0, y1, y2] = [wy + int(5, 30) * 100, wy + int(5, 30) * 100, int(-20, 20) * 100];
      out.push(`    fence id=f picket { (-1000,${y0}) (${int(20, 60) * 100},${y1}) }`.replace("picket", style));
      if (chance(0.5)) out.push(`    fence id=g ${style} { (${W + 800},${y2}) (${W + int(9, 20) * 100},${y1}) }`);
    }
    if (top || chance(0.3)) {
      const eaves = int(12, 24) * 100;
      const pitch = pick([3, 12, 25, 30, 38, 45, 52.5, 60]);
      const over = pick([200, 350, 500]);
      if (turn !== 0) {
        const ring = box(-over, -over, W + over, H + over);
        const shape = chance(0.4) ? "edges eave eave eave eave" : "edges eave verge eave verge";
        out.push(`    roof polygon ${ring} ${shape} pitch ${pitch} eaves ${eaves}`);
      } else {
        const dormer =
          chance(0.3) && eaves < 2000 && pitch > 25
            ? ` dormer up ${Math.round(W * 0.3)} ${Math.round(W * 0.6)} eaves 2300 pitch ${pick([10, 20])}`
            : "";
        const axis = wing || dormer !== "" ? "x" : pick(["x", "y"]);
        out.push(`    roof overhang ${over} wall w${level} ridge ${axis} pitch ${pitch} eaves ${eaves}${dormer}`);
        if (wing && chance(0.8))
          out.push(
            `    roof overhang ${pick([200, 300])} wall x${level} ridge y pitch ${pick([15, 30, 45])} eaves ${int(14, 24) * 100}`,
          );
      }
    }
    out.push("  }");
  }
  const [x, y] = [int(1, W - 1), int(1, H - 1)];
  out.push(`  section A (-2000,${y})->(${W + 2000},${y}) look ${pick(["north", "south"])}`);
  out.push(`  section B (${x},-2000)->(${x},${wy + 4000}) look ${pick(["west", "east"])}`);
  out.push("}");
  return out.join("\n");
}
