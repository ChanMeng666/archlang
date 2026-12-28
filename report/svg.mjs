export const level = (z) => (z < 0 ? "-" : z > 0 ? "+" : "±") + (Math.round(Math.abs(z)) / 1000).toFixed(3);
// Only the black-box response is read. Reconstruct individual SVG strokes in model mm.
// Keep paper x until a known symmetry axis or an authored end anchors it.
export function read(r, roof) {
  const { svg } = r;
  const scale = Number(svg.match(/data-scale="1:(\d+)"/)[1]);
  const ground = roof ? 0 : Number(svg.match(/data-layer="ground"[^>]*>\s*<path d="M[-.\d]+ ([-.\d]+)/)[1]);
  const groups = {};
  for (const [, cls, path] of svg.matchAll(/<path class="([^"]+)" d="([^"]+)"/g)) {
    if (cls === "poche" || cls === "north") continue;
    groups[cls] ??= [];
    const lines = groups[cls];
    for (const part of path.slice(1).split("M")) {
      const [x, y, a, b] = part.split(/[ HVL]/).map(Number);
      const u = part.includes("V") ? x : a,
        v = part.includes("H") ? y : (b ?? a);
      const z = (q) => scale * (roof ? q : ground - q);
      lines.push([scale * x, z(y), scale * u, z(v)]);
    }
  }
  const ls = (key) => groups[key] ?? [];
  const texts = Array.from(svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g), (m) => m[1]);
  const rules = (key) => r.assumptions.filter((a) => a.rule === key);
  const note = (re) => r.notes.some((n) => re.test(n.en));
  return {
    ls,
    texts,
    rules,
    note,
    edge: ls("edge"),
    outline: ls("outline"),
    cut: ls("cut"),
    top: (z) => texts.includes(level(z) + " 顶 Top"),
  };
}
