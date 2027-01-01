/** tsx hunt53/fuzz.ts <per kind> <shard> <of> [kinds] : one JSON line per storey. */
import { kinds, plan } from "./gen.js";
import { roundTrip } from "./rt.js";
import { repair } from "./repair.js";
const [n, sh, of] = process.argv.slice(2, 5).map(Number) as [number, number, number];
for (const k of process.argv[5]?.split(",") ?? kinds) for (let i = 0; i < n; i++) if (i % of === sh) {
  let r: any; try { r = await roundTrip(`${k}:${i}`, repair(plan(k, i)).src); } catch (e: any) { r = [{ id: `${k}:${i}`, state: "THROW", dropped: [], parts: [], note: String(e.stack).slice(0, 300) }]; }
  for (const x of r) console.log(JSON.stringify(x));
}
