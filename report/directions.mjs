// The model works in (across the strip, along the partitions) coordinates.
// Reversing the written wall reverses an along-wall displacement in page space.
import assert from "node:assert/strict";
import { compare, plan, random, scratch } from "./common.mjs";
const rand = random(5);
const count = process.argv.includes("--mini") ? 2 : 48;
await scratch(async () => {
  for (let n = 0; n < count; n++) {
    const levels = 1 + (n % 3);
    const edited = rand(levels);
    const vertical = !!rand(2);
    const direction = rand(2) ? 1 : -1;
    const num = 2 + rand(4);
    const widths = Array.from({ length: num }, () => 2400 + rand(14) * 100);
    const depth = 5400 + rand(20) * 100;
    const start = 1800 + rand(10) * 100;
    const change = (rand(2) ? -1 : 1) * (100 + rand(7) * 100);
    const target = rand(num - 1);
    const kind = ["door", "opening"][rand(2)];
    const id = "d" + target;
    const origin = [rand(20) * 100 - 1000, rand(20) * 100 - 1000];
    const xy = (x, y) => (vertical ? [x, y] : [y, x]);
    const pt = (x, y) =>
      "(" +
      xy(x, y)
        .map((v, i) => v + origin[i])
        .join(",") +
      ")";
    const total = widths.reduce((a, b) => a + b, 0);
    const locks = ["shell"];
    const floors = [];
    for (let j = 0; j < levels; j++) {
      const lines = [
        `wall id=shell exterior thickness 180 { ${pt(0, 0)} ${pt(total, 0)} ${pt(total, depth)} ${pt(0, depth)} close }`,
      ];
      let x = 0;
      for (const [r, width] of widths.entries()) {
        lines.push(`room id=r${r} at ${pt(x, 0)} size ${xy(width, depth).join("x")}`);
        if (!j) locks.push("r" + r);
        if (rand(2)) lines.push(`furniture desk id=f${r} at ${pt(x + 300, depth - 1500)} size 900x600`);
        x += width;
        if (r === num - 1) break;
        const sign = r === target ? direction : rand(2) ? 1 : -1;
        const ends = [pt(x, 0), pt(x, depth)];
        if (sign < 0) ends.reverse();
        lines.push(`wall id=p${r} partition thickness 100 { ${ends.join(" ")} }`);
        const station = j === edited && r === target ? "STATION" : String(1300 + rand(23) * 100);
        lines.push(`${r === target ? kind : "door"} id=d${r} on p${r} at ${station} width 900`);
        if (!j) locks.push("p" + r, "d" + r);
      }
      floors.push("level " + (j + 1) + " {\n" + lines.join("\n") + "\n}");
    }
    const draft = plan(...floors);
    const a = draft.replace("STATION", String(start)),
      b = draft.replace("STATION", String(start + change));
    const lock = locks.join(",");
    const self = await compare(a, a, lock);
    assert.equal(self.i.other_storeys?.length ?? 0, 0);
    assert.equal(self.d.rooms.unchanged, num);
    assert.equal(self.d.walls.unchanged, num);
    for (const sign of [1, -1]) {
      const { d, i } = sign === 1 ? await compare(a, b, lock) : await compare(b, a, lock);
      const shift = sign * direction * change;
      const side = vertical ? (shift > 0 ? "down" : "up") : shift > 0 ? "right" : "left";
      const model = [kind, id, "moved", `moved ${Math.abs(shift)} mm ${side}`];
      const row = (c) => [c.kind, c.id, c.change, c.detail];
      const got = i.changed.concat(...(i.other_storeys ?? []).map((s) => s.changed));
      assert.deepEqual(got.map(row), [model]);
      assert.deepEqual(
        (i.other_storeys ?? []).map((s) => s.level),
        edited ? [edited + 1] : [],
      );
      assert.equal(i.changed.length, edited ? 0 : 1);
      const group = edited ? d.other_storeys.find((s) => s.level === edited + 1) : d;
      assert.deepEqual(group.openings.changed.map(row), [model]);
      assert.equal(group.openings.unchanged, num - 2);
      assert.equal(group.rooms.unchanged, num);
      assert.equal(group.walls.unchanged, num);
      assert.deepEqual(i.lock.violations.map(row), edited ? [] : [model]);
      assert.equal(i.status, edited ? 0 : 2);
      if (levels > 1) assert.deepEqual(i.lock.lowest_only, locks);
      console.log(n, edited + 1, JSON.stringify({ model, actual: got.map(row) }));
    }
  }
});
console.log({ plans: count, affected: 0 });
