import { aperture, walls } from "./geometry.mjs";

export const SEED = 0x19c0ffee;
export function* groups() {
  let state = SEED;
  const int = (n) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 8) % n;
  };
  const pick = (...a) => a[int(a.length)];
  for (let i = 0; i < 180; i++) {
    const kind = ["row", "column", "gapX", "gapY", "grid", "cross"][i % 6];
    const col = kind === "column" || kind === "gapY";
    const grid = kind === "grid" || kind === "cross";
    const bridge = kind.startsWith("gap");
    const a = pick("a", "a", "a", "a", "exterior", "center", "end");
    const x = 100 * (int(55) - 25),
      y = 100 * (int(65) - 40);
    const A = 4000 + 100 * int(15),
      B = 2800 + 100 * int(10),
      C = 2700 + 100 * int(12);
    const H = 3000 + 100 * int(11),
      K = 2800 + 100 * int(12);
    const ext = pick(200, 240, 300),
      part = pick(100, 120, 140);
    const thick = pick(160, 180, 200),
      delta = pick(300, 400, 500);
    const align = pick("left", "center", "right");
    const off = pick(800, 900, 1000),
      width = pick(800, 900, 1000);
    const full = int(3) === 0,
      named = int(2) === 1;
    const reverse = int(2) === 1,
      atEnd = int(2) === 1;
    const labels = int(2) === 1;
    const opening = grid ? pick("bd", "cd") : "bc";
    // cross has two open boundaries, grid one. Keep a-b for the hosted cut.
    const opens = kind === "cross" ? ["bd", "cd"] : [opening];
    const explicit = kind === "grid" && int(2);
    const useClear = !grid || kind === "cross";
    function version(w, name) {
      const id = (key) => (key === "a" ? name : key);
      const box = (l, t, u, v) => [l, t, l + u, t + v];
      const rooms = { a: box(x, y, w, H) };
      const rel = { a: "at (" + x + "," + y + ")" };
      if (col) {
        const left = x + { left: 0, center: (w - B) / 2, right: w - B }[align];
        rooms.b = box(left, y + H, B, K);
        rooms.c = box(left, y + H + K, B, C);
        rel.b = "below " + name + " align " + align;
        rel.c = bridge ? "below " + name + " align " + align + " gap " + K : "below b gap 0";
      } else {
        rooms.b = box(x + w, y, B, H);
        rel.b = "right-of " + name + " gap 0";
        if (grid) {
          rooms.c = box(x, y + H, A, K);
          rooms.d = box(x + A, y + H, B, K);
          rel.c = "below " + name;
          rel.d = "right-of c";
        } else {
          rooms.c = box(x + w + B, y, C, H);
          rel.c = bridge ? "right-of " + name + " gap " + B : "right-of b";
        }
      }
      const overrides = { ab: thick };
      if (explicit) overrides.ac = thick;
      const edges = walls(rooms, ext, part, overrides);
      const lines = ['plan "Group ' + i + '" {', "  dims auto rooms clear"];
      for (const [key, [l, t, r, b]] of Object.entries(rooms)) {
        let size = "size " + (r - l) + "x" + (b - t);
        if (useClear && !grid && key === "b") {
          const trim = (part + thick) / 2;
          size = "clear " + (r - l - (col ? ext : trim)) + "x" + (b - t - (col ? trim : ext));
          if (bridge) size += " faces " + (col ? "bottom" : "right") + " partition";
        }
        if (useClear && !grid && key === "c") {
          const trim = (ext + part) / 2;
          size = "clear " + (r - l - (col ? ext : trim)) + "x" + (b - t - (col ? trim : ext));
        }
        if (grid && useClear && key === "c") {
          size = "clear " + (A - (ext + part) / 2) + "x" + (K - (ext + part) / 2) + " faces right partition";
        }
        lines.push(
          "  room id=" + id(key) + " " + rel[key] + " " + size + (labels ? ' label "' + key.toUpperCase() + '"' : ""),
        );
      }
      const pair = (key) => (reverse ? [...key].reverse() : [...key]).map(id);
      const joined = (key) => pair(key).join(" and ");
      lines.push("  walls from rooms exterior " + ext + " partition " + part + " {");
      const between = [],
        open = [],
        holes = [];
      for (const [k, t] of Object.entries(overrides)) {
        lines.push("    between " + joined(k) + " thickness " + t);
        between.push({ between: pair(k), thickness: t });
      }
      for (const key of opens) {
        const oid = "o" + key;
        lines.push(
          "    open " + (named ? "id=" + oid + " " : "") + "between " + joined(key) + (full ? "" : " width " + width),
        );
        open.push({ between: pair(key), ...(named ? { id: oid } : {}), ...(full ? {} : { width }) });
        holes.push({
          kind: "opening",
          id: named ? oid : [...key].join("|") + ":open",
          key,
          derived: true,
          ...aperture(
            edges,
            edges.find((e) => e.key === key),
            "open",
            full ? undefined : width,
          ),
        });
      }
      const place = atEnd ? off + " from end" : "center";
      lines.push(
        "  }",
        "  opening id=p between " + joined("ab") + " at " + place + " width " + width,
        "  door id=q on " + name + ".top at center width 800",
        "  window id=u on b." + (col ? "right" : "top") + " at " + off + " from end width 800",
        "  furniture id=f desk in " + name + " centered size 800x600",
        "}",
      );
      holes.push(
        {
          kind: "opening",
          id: "p",
          key: "ab",
          relation: { between: pair("ab"), at: place },
          ...aperture(
            edges,
            edges.find((e) => e.key === "ab"),
            atEnd ? off : "center",
            width,
          ),
        },
        {
          kind: "door",
          id: "q",
          relation: { edge: name + ".top", at: "center" },
          ...aperture(edges, { v: 0, line: y, lo: x, hi: x + w, t: ext }, "center", 800),
        },
        {
          kind: "window",
          id: "u",
          relation: { edge: col ? "b.right" : "b.top", at: off + " from end" },
          ...aperture(
            edges,
            col
              ? { v: 1, line: rooms.b[2], lo: y + H, hi: y + H + K, t: ext }
              : { v: 0, line: y, lo: x + w, hi: x + w + B, t: ext },
            off,
            800,
          ),
        },
      );
      const stmt = { exterior: ext, partition: part, open, between };
      return {
        i,
        kind,
        name,
        id,
        w,
        rooms,
        edges,
        stmt,
        holes,
        labels,
        full,
        grid,
        col,
        bridge,
        delta,
        desk: [x + w / 2 - 400, y + H / 2 - 300, 800, 600],
        source: lines.join("\n") + "\n",
      };
    }
    yield [version(A, a), version(A + delta, a), version(A, "z")];
  }
}
