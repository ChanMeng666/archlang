// Independent oracles. No ArchLang imports. Geometry comes from the generator.
export const outside = "*";

// Each link is [a, b, id, clear]. A flight is one link, as is either kind of doorway.
// Remove one link or place at a time to find compulsory visits. Traverse from outside.
function search(edges, skip, width = 0) {
  const routes = new Map([[outside, []]]);
  for (const [p, path] of routes) {
    for (const [a, b, id, w] of edges) {
      if (id === skip || w < width || (a !== p && b !== p)) continue;
      const q = p === a ? b : a;
      if (q === skip || routes.has(q)) continue;
      routes.set(q, [id, p, ...path]);
    }
  }
  return routes;
}

export function graph(edges, ids) {
  const paths = search(edges);
  const result = new Map();
  // The optimum width is one of the edge weights. Lower the cut-off until connected.
  const widths = [...new Set(edges.map((e) => e[3]))].sort((a, b) => b - a);
  const cuts = widths.map((w) => [w, search(edges, undefined, w)]);
  const deleted = new Map();
  for (const id of ids) {
    const path = paths.get(id);
    const must = (path?.slice(0, -1) ?? []).filter((x) => {
      if (!deleted.has(x)) deleted.set(x, search(edges, x));
      return !deleted.get(x).has(id);
    });
    const best = cuts.find(([, s]) => s.has(id));
    const width = best?.[0] ?? null;
    result.set(id, {
      hops: path ? path.length / 2 : null,
      must,
      width,
      second: !!path && !edges.some((e) => must.includes(e[2])),
      pinch: best?.[1].get(id).filter((x) => edges.some((e) => e[2] === x && e[3] === width)) ?? [],
    });
  }
  return result;
}

// Verify the returned witnesses against the independently authored multigraph.
// Equal-length choices may differ. All ids (including stair ids) are unique per test building.
export function checkExit(e, edges, ids, check) {
  const expected = graph(edges, ids);
  check("exit rooms", e.rooms.length, ids.length);
  check(
    "exit doors",
    e.exits.map((x) => x.door).sort(),
    edges
      .filter((e) => e[0] === outside || e[1] === outside)
      .map((e) => e[2])
      .sort(),
  );
  for (const id of ids) {
    const row = e.rooms.find((x) => x.id === id);
    const { hops, must, second } = expected.get(id);
    const chain = [];
    for (let n = row.next_must_pass; n !== null; n = e.nodes[n].next_must_pass) {
      if (chain.length > e.nodes.length) throw Error("cycle");
      chain.push(e.nodes[n].id);
    }
    check("exit " + id, [row.hops, row.second_route, chain], [hops, second, must]);
    function read(index) {
      const via = [];
      let place = id;
      for (let k = index; k !== null; k = e.steps[k].next) {
        if (via.length > e.steps.length) throw Error("cycle");
        const step = e.steps[k];
        const next = step.to === null ? outside : e.nodes[step.to].id;
        const link = e.nodes[step.via].id;
        check(
          "link " + link,
          edges.some(([a, b, d]) => d === link && ((a === place && b === next) || (b === place && a === next))),
          true,
        );
        via.push(link);
        place = next;
      }
      if (index !== null) check("destination " + id, place, outside);
      return via;
    }
    check("shortest " + id, read(row.shortest_route).length, hops ?? 0);
    check("routes " + id, row.routes.length, hops === null ? 0 : second ? 2 : 1);
    const pair = row.routes.map(read);
    if (pair.length === 2)
      check(
        "disjoint " + id,
        pair[0].some((x) => pair[1].includes(x)),
        false,
      );
  }
}

// A rectangular grid with 4-neighbour motion. Coordinates and rectangles are in mm.
// Rasterize wall bands, then stamp passages, never overwrite solid obstacles with a seed.
export function raster(w, h, cell = 100) {
  const nx = w / cell,
    ny = h / cell,
    n = nx * ny;
  if (!Number.isInteger(nx) || !Number.isInteger(ny)) throw Error("unaligned grid");
  const capacity = new Float64Array(n).fill(Infinity);
  const idx = (x, y) => Math.floor(y / cell) * nx + Math.floor(x / cell);
  function rect(x, y, b, d, v) {
    for (let j = Math.max(0, Math.ceil(y / cell - 0.5)); j < Math.min(ny, (y + d) / cell - 0.5); j++)
      for (let i = Math.max(0, Math.ceil(x / cell - 0.5)); i < Math.min(nx, (x + b) / cell - 0.5); i++)
        capacity[j * nx + i] = v;
  }
  function solid(x, y, b, d) {
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const dx = Math.max(0, Math.abs((i + 0.5) * cell - x - b / 2) - b / 2);
        const dy = Math.max(0, Math.abs((j + 0.5) * cell - y - d / 2) - d / 2);
        const k = j * nx + i;
        capacity[k] = Math.min(capacity[k], 2 * Math.hypot(dx, dy));
      }
  }
  // BFS for a specified diameter. A point inside a solid always fails.
  function flood(starts, diameter = 0) {
    const seen = new Uint8Array(n);
    const q = [];
    function add(k) {
      if (!seen[k] && capacity[k] > 0 && capacity[k] >= diameter) {
        q.push(k);
        seen[k] = 1;
      }
    }
    for (const [x, y, c = Infinity] of starts) if (c >= diameter) add(idx(x, y));
    for (let p = 0; p < q.length; p++) {
      const k = q[p];
      if (k % nx > 0) add(k - 1);
      if (k % nx < nx - 1) add(k + 1);
      if (k >= nx) add(k - nx);
      if (k < n - nx) add(k + nx);
    }
    return (x, y) => !!seen[idx(x, y)];
  }
  // Record every width at which a previously unreachable target first becomes reachable.
  function widest(starts, widths, targets) {
    const result = new Map();
    for (const width of [...new Set(widths)].sort((a, b) => b - a)) {
      const reached = flood(starts, width);
      for (const [id, x, y] of targets) if (!result.has(id) && reached(x, y)) result.set(id, width);
    }
    return result;
  }
  return { rect, solid, flood, widest };
}
