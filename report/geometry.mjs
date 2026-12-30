// Independent checks derived only from the generated coordinates, one vote per row.
import { inputs } from "./inputs.mjs";
import { api } from "./pair.mjs";
const stats = {};
function check(name, id, expected, actual) {
  stats[name] ??= { tested: 0, oldMiss: 0, newMiss: 0, worse: [] };
  const counts = stats[name];
  counts.tested++;
  const miss = actual.map((x) => JSON.stringify(x) !== JSON.stringify(expected));
  counts.oldMiss += +miss[0];
  counts.newMiss += +miss[1];
  if (miss[1] && !miss[0]) counts.worse.push(id);
  if (miss[1] && counts.newMiss <= 3) console.log(name, id, expected, actual);
}
for (const { id, src, group } of inputs()) {
  if (["file", "doc", "wrapped", "plain", "fragment", "inline"].includes(group)) continue;
  const t = Number(src.match(/thickness (\d+)/)?.[1]);
  const each = (f) => api.map((b) => f(b));
  if (group === "column") {
    const [x, y] = src
      .match(/column at \((-?\d+),(\d+)\)/)
      .slice(1)
      .map(Number);
    const w = Number(src.match(/width (\d+)/)[1]);
    const reaches = x <= t / 2 + 1 && x + 200 >= -t / 2 - 1;
    const free = reaches ? Math.max(y - (2000 - w / 2), 2000 + w / 2 - y - 200) : w;
    const rows = each((b) => b.describe(src, { facts: ["clearances"] }));
    check(
      "clear width",
      id,
      Math.round(free),
      rows.map((s) => s.clearances.doorways[0].clear_width_mm),
    );
    check(
      "two rooms",
      id,
      ["a", "b"],
      rows.map((s) => [...s.openings[0].between].sort()),
    );
  } else if (group === "dims") {
    const [other, end] = src
      .match(/\nwall exterior thickness (\d+) \{ \(([1-9]\d*),0\) \(\d+,\d+\) \}/)
      .slice(1)
      .map(Number);
    const want = [t, end - t / 2 - other / 2, other];
    check(
      "top chain",
      id,
      want,
      each((b) =>
        b
          .compile(src)
          .scene.nodes.filter((n) => n.layer === "dims" && n.prim.t === "text" && n.prim.at.y < 0)
          .sort((a, b) => a.prim.at.x - b.prim.at.x)
          .map((n) => Number(n.prim.value)),
      ),
    );
  } else if (group === "outdoor") {
    const [w, h] = src
      .match(/size (\d+)x(\d+)/)
      .slice(1)
      .map(Number);
    const summaries = each((b) => b.describe(src));
    check(
      "outdoor total",
      id,
      Math.floor((w * h + 5000) / 10000) / 100,
      summaries.map((s) => s.schedule_outdoor_totals?.total_m2),
    );
    check(
      "polygon area",
      id,
      12.51,
      summaries.map((s) => s.rooms[0].area_m2),
    );
  } else if (group === "wet" || group === "face") {
    const summaries = each((b) => b.describe(src));
    check(
      group + " entrance",
      id,
      true,
      summaries.map((s) => s.access.hasEntrance),
    );
    if (group === "face")
      check(
        "window owner",
        id,
        "r",
        summaries.map((s) => s.windows[0].room),
      );
  } else if (group === "curve") {
    check(
      "outward swing",
      id,
      "out",
      each((b) => b.planToJson(src).json.openings[0].swing),
    );
  } else if (group === "pair") {
    check(
      "full span",
      id,
      true,
      each((b) => b.describe(src, { facts: ["walls"] }).walls.some((w) => w.open?.whole)),
    );
  }
}
console.log(JSON.stringify(stats, null, 2));
