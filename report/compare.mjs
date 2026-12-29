import assert from "node:assert/strict";
import { describe, lint } from "../dist/index.js";
import { compare, plan, random, scratch, put, run, valid, get, equalBytes } from "./common.mjs";

const rand = random();
const rounds = process.argv.includes("--mini") ? 1 : 13;
const totals = { plans: 0, affected: 0, room: 0, host: 0 };
await scratch(async () => {
  for (let n = 0; n < rounds; n++) {
    const w = n ? 3200 + rand(20) * 100 : 3000;
    const h = n ? 2000 + rand(12) * 100 : 3000;
    const x = n ? w + 500 + rand(10) * 100 : 4000;
    const a = `room at (0,0) size ${w}x${h} label "A"`;
    const b = `room at (${x},0) size 2000x${h} label "B"`;
    const old = plan(a),
      next = plan(b, a);
    const self = await compare(old, old);
    assert.equal(self.d.rooms.unchanged, 1);
    const f = await compare(old, next),
      r = await compare(next, old);
    const rows = (result) => result.i.changed.map((c) => [c.id, c.change, c.area_m2?.delta]);
    const delta = (2000 * h) / 1e6;
    const model = { forward: [["room_1", "added", delta]], reverse: [["room_1", "removed", -delta]], unchanged: 1 };
    const actual = { forward: rows(f), reverse: rows(r), unchanged: f.d.rooms.unchanged };
    const mismatch = JSON.stringify(model) !== JSON.stringify(actual);
    totals.plans++;
    if (mismatch) {
      totals.affected++;
      totals.room++;
    }
    console.log("room", n, JSON.stringify({ model, actual, ids: f.i.id_deltas, totals: f.i.totals }));

    // The top side of a is y=0. Only the first, short leg of the wall coincides with it.
    const width = n ? 6200 + rand(12) * 200 : 6000;
    const leg = n ? 1100 + rand(4) * 100 : 1000;
    const gap = n ? 800 + rand(5) * 100 : 1000;
    const src = plan(
      `room id=a at (0,0) size ${width}x${h}`,
      `room id=b at (${leg},-${gap + 2000}) size ${width - leg}x2000`,
      `wall id=w exterior thickness 200 { (0,0) (${leg},0) (${leg},-${gap}) (${width},-${gap}) }`,
    );
    await compare(src, src, "a,b,w");
    put(src);
    const res = await run("suggest", "a.arch");
    equalBytes(get(), src);
    const hint = res.suggestions.find((s) => s.code === "W_NO_ENTRANCE");
    assert.equal(hint.roomId, "a");
    const { insertText, rationale } = hint.candidates[0];
    const patched = src.slice(0, -2) + insertText + "\n}\n";
    valid(patched);
    const pct = Number(/at ([\d.]+)%/.exec(insertText)[1]);
    const along = (pct / 100) * (width + gap);
    const centre = along <= leg ? [along, 0] : along <= leg + gap ? [leg, leg - along] : [along - gap, -gap];
    const rooms = describe(patched).doors[0].between;
    const bad = centre[1] !== 0 || !rooms.includes("a");
    if (bad) {
      totals.affected++;
      totals.host++;
    }
    totals.plans++;
    const check = await compare(src, patched, "a,b,w");
    assert.deepEqual(
      check.i.changed.map((c) => [c.kind, c.change]),
      [["door", "added"]],
    );
    assert.equal(check.i.lock.ok, true);
    console.log(
      "host",
      n,
      JSON.stringify({
        insertText,
        rationale,
        expected: "a at y=0",
        centre,
        rooms,
        lint: lint(patched).map((d) => d.code),
      }),
    );
  }
});
console.log(totals);
