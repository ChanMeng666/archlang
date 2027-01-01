/** node --import tsx report/offgrid.ts : two empty rooms on a 10 mm step, turned 180 degrees; how many grid cells a walk moves. */
import { describe } from "../src/index.js"; import { rng } from "./model.js";
const r = rng(52); const R = (a: number, b: number, s: number) => a + s * Math.floor(r() * ((b - a) / s + 1));
let worst: any[] = [], n = 0, moved = 0;
for (let i = 0; i < 1500; i++) {
  const W = R(5000, 9000, 10), H = R(3000, 6000, 10), m = R(2000, W - 2000, 10), a = R(700, H - 700, 10), b = R(700, H - 700, 10);
  const src = (s: number) => { const p = (x: number, y: number) => s < 0 ? `(${W - x},${H - y})` : `(${x},${y})`; const q = (x: number, y: number, w: number, h: number) => s < 0 ? `at (${W - x - w},${H - y - h}) size ${w}x${h}` : `at (${x},${y}) size ${w}x${h}`;
    return `plan "P" {\n  wall id=s exterior thickness 200 { ${p(0, 0)} ${p(W, 0)} ${p(W, H)} ${p(0, H)} close }\n  wall id=m partition thickness 100 { ${p(m, 0)} ${p(m, H)} }\n  room id=a ${q(0, 0, m, H)} uses living\n  room id=b ${q(m, 0, W - m, H)} uses bedroom\n  door id=d at ${p(0, a)} width 900 wall s\n  door id=e at ${p(m, b)} width 900 wall m\n}\n`; };
  const c: any = (describe(src(1)) as any).circulation, d: any = (describe(src(-1)) as any).circulation; if (!c || !d) continue; n++;
  for (const x of c.rooms) { const y = d.rooms.find((z: any) => z.roomId === x.roomId); if (!y) { worst.push([99, src(1)]); continue; } const k = Math.abs(x.walkDistanceMm - y.walkDistanceMm) / c.cellSizeMm; if (k > 0) moved++; if (k > 1.01) worst.push([k, x.roomId, x.walkDistanceMm, y.walkDistanceMm, src(1), src(-1)]); }
}
worst.sort((x, y) => y[0] - x[0]); console.log(n, moved, worst.length, worst[0]?.slice(0, 4)); if (worst[0]) { console.log(worst[0][4]); console.log(worst[0][5]); }
