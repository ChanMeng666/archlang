// Read the final sheet. SVG coordinates use paper mm, with y pointing down.
export function sheet(svg) {
  const scale = Number(svg.match(/data-scale="1:(\d+)"/)[1]);
  const ground = Number(svg.match(/data-layer="ground"[^>]*>\s*<path d="M\S+ ([\d.]+)/)[1]);
  const paths = {};
  for (const [, name, d] of svg.matchAll(/<path class="([^"]+)" d="([^"]*)"/g)) {
    if (name === "poche") continue;
    paths[name] = d
      .split("M")
      .slice(1)
      .map((s) => {
        const [x, y, a, b] = s.split(/[ HVL]/).map(Number);
        if (s.includes("H")) return [x, y, a, y];
        if (s.includes("V")) return [x, y, x, a];
        if (s.includes("L")) return [x, y, a, b];
        throw Error(s);
      });
  }
  const marks = [...svg.matchAll(/<text [^>]+>([^<]*)<\/text>/g)].map((m) => m[1]);
  return { scale, ground, paths, marks };
}
