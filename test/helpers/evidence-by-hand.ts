/**
 * A slow and literal second reading of a `tools/quantity-review/evidence.mjs` record. It imports nothing
 * from there. It reads one property, statements with a scope and sheets with one current revision.
 */
type Json = any;
const id = (p: Json) => `${p.sheet}|${p.revision}|${p.at}`;

/** What is still open about one object, its value if nothing is, and the confirmations that hold. */
export function byHand(r: Json, object: string): { open: string[]; value?: number; holds: string[] } {
  const open: string[] = [];
  const replaced = (sheet: string, revision: string) =>
    r.issues.filter((i: Json) => i.replaces?.sheet === sheet && i.replaces.revision === revision);
  const current = (p: Json) => replaced(p.sheet, p.revision).length === 0;

  const moveOf = (p: Json) => r.moves.find((m: Json) => id(m.from) === id(p));
  /** The page after this one, by a checked move alone. */
  const carriedOn = (p: Json) => (!current(p) && moveOf(p)?.checkedBy ? moveOf(p).to : undefined);
  /** The page after this one, by a checked move or under the same number on the next revision. */
  const becomes = (p: Json) => {
    if (moveOf(p)) return moveOf(p).checkedBy ? moveOf(p).to : undefined;
    const next = replaced(p.sheet, p.revision).find((i: Json) => i.sheet === p.sheet);
    const page = next && { ...p, revision: next.revision };
    return page && !r.moves.some((m: Json) => id(m.to) === id(page)) ? page : undefined;
  };
  const trail = (p: Json, next: (p: Json) => Json): Json[] => (next(p) ? [p, ...trail(next(p), next)] : [p]);
  const onTrail = (p: Json, later: Json) => trail(p, becomes).some((q) => id(q) === id(later));

  const pages: Json[] = [
    ...[...r.drawn, ...r.references, ...r.statements].map((row: Json) => row.in),
    ...r.references.filter((c: Json) => c.to.revision).map((c: Json) => c.to),
    ...r.moves.flatMap((m: Json) => [m.from, m.to]),
    ...r.confirmations.flatMap((c: Json) => c.saw),
  ];
  const called = (to: Json) => pages.filter((p) => p.sheet === to.sheet && p.at === to.at);

  // Where a callout leads today. Every page it can mean has to end at the same one.
  const leadsTo = (to: Json): Json => {
    if (to.revision) {
      const end = trail(to, carriedOn).at(-1);
      return current(end) ? end : undefined;
    }
    const last = called(to).map((p) => trail(p, becomes).at(-1));
    const one = last.every((p) => id(p) === id(last[0]));
    if (last.length) return one && current(last[0]) ? last[0] : undefined;
    const now = r.issues.find((i: Json) => i.sheet === to.sheet && current({ ...i, at: to.at }));
    return now && { sheet: to.sheet, revision: now.revision, at: to.at };
  };
  // A row on an old page counts until a later page on its way has a row of that sort.
  const today = (rows: Json[]) =>
    rows.flatMap((row) => {
      const way = trail(row.in, carriedOn);
      const again = way.slice(1).some((p) => rows.some((other) => id(other.in) === id(p)));
      return current(way.at(-1)) && !again ? [{ row, page: way.at(-1), way }] : [];
    });
  const callouts = today(r.references);
  const mine = (c: Json) => c.object === undefined || c.object === object;

  const reached: Json[] = [];
  const used: Json[] = [];
  const visit = (page: Json, above: string[]) => {
    for (const { row, page: on } of callouts) {
      if (!mine(row) || id(on) !== id(page)) continue;
      used.push({ row, page: on });
      const end = leadsTo(row.to);
      if (!end) open.push(`callout to ${row.to.at}`);
      else if ([...above, id(page)].includes(id(end))) open.push("circle");
      else {
        reached.push(end);
        visit(end, [...above, id(page)]);
      }
    }
  };
  for (const { row, page } of callouts) if (row.object === object) visit(page, []);

  const standing = today(r.statements);
  const isReached = (page: Json) => reached.some((p) => id(p) === id(page));
  const isFor = (s: Json) =>
    !s.scope.except?.includes(object) && (!s.scope.objects || s.scope.objects.includes(object));
  const sources = standing.filter(({ row, page }) => isFor(row) && (row.scope.objects || isReached(page)));
  if (!sources.length) open.push("no source");
  for (const page of reached) {
    const here = standing.filter((s) => id(s.page) === id(page));
    const onward = callouts.some(({ row, page: on }) => !row.object && id(on) === id(page));
    if (here.length ? !here.some(({ row }) => isFor(row)) : !onward) open.push(`nothing for it at ${id(page)}`);
  }

  // Every page an old or current callout of this object ever meant, and the plain callouts on those.
  const past = new Set<string>();
  const remember = (c: Json) => {
    const now = callouts.some(({ row }) => row === c) && leadsTo(c.to);
    const meant = c.to.revision ? [c.to] : called(c.to);
    for (const p of now ? [now] : meant) {
      // A number that other content took over is not what an old callout meant.
      if (!now && !c.to.revision && current(p) && !meant.every((q) => onTrail(q, p))) continue;
      const own = [...trail(p, becomes), ...pages.filter((q) => onTrail(q, p)).flatMap((q) => trail(q, becomes))];
      for (const q of own) {
        if (past.has(id(q))) continue;
        past.add(id(q));
        for (const more of r.references) if (!more.object && id(more.in) === id(q)) remember(more);
      }
    }
  };
  for (const c of r.references) if (c.object === object) remember(c);
  const spoke = r.statements.filter((s: Json) => isFor(s) && (s.scope.objects || past.has(id(s.in))));
  // Nobody checked where this went. That is asked whoever relies on it.
  for (const s of r.statements) {
    const stop = trail(s.in, carriedOn).at(-1);
    if (!current(stop) && moveOf(stop) && !moveOf(stop).checkedBy) open.push("unchecked move");
  }

  // What a page said, which a checked move brings along when the new page is silent.
  const said = (page: Json): Json[] => {
    const own = r.statements.filter((s: Json) => id(s.in) === id(page));
    if (own.length) return own;
    return r.moves.filter((m: Json) => m.checkedBy && id(m.to) === id(page)).flatMap((m: Json) => said(m.from));
  };
  const scope = (s: Json) =>
    JSON.stringify([s.scope.objects ?? "referring", s.scope.except ?? []].map((v) => [...v].sort()));
  const covers = (c: Json, { row, way }: Json) =>
    c.saw.some((p: Json) => {
      if (way.some((q: Json) => id(q) === id(p))) return true;
      if (!onTrail(p, row.in)) return false;
      const until = trail(p, becomes);
      return until.slice(0, until.findIndex((q) => id(q) === id(row.in)) + 1).every((q) => {
        const told = said(q).filter(isFor);
        return told.every((s) => s.value === row.value) && told.some((s) => scope(s) === scope(row));
      });
    });
  // Walk from each earlier page to today's. Once the callout was there, a page on which it leads elsewhere,
  // or is not drawn, sends the reader back to it. Which callouts are on a page is read page by page.
  const drawnOn = (page: Json): Json[] => {
    const own = r.references.filter((c: Json) => id(c.in) === id(page));
    if (own.length) return own;
    return r.moves.filter((m: Json) => m.checkedBy && id(m.to) === id(page)).flatMap((m: Json) => drawnOn(m.from));
  };
  const nowAt = (to: Json) => {
    const named = to.revision ? [to] : called(to);
    const meant = named.length ? named : [leadsTo(to)].filter(Boolean);
    return [...new Set(meant.map((p: Json) => id(trail(p, becomes).at(-1))))];
  };
  const sawReturn = (c: Json) =>
    used.every(({ row, page }) => {
      const end = leadsTo(row.to);
      if (!end) return true;
      const goal = id(end);
      const starts = r.references.filter((o: Json) => o.object === row.object && onTrail(o.in, page));
      return starts.every((start: Json) => {
        if (!nowAt(start.to).includes(goal)) return true;
        let needed: string[] | undefined;
        for (const p of trail(start.in, becomes).slice(1)) {
          const there = drawnOn(p).filter((o) => o.object === row.object);
          if (!there.some((o) => nowAt(o.to).join() === goal)) needed = [];
          else needed?.push(id(p));
          if (id(p) === id(page)) break;
        }
        return !needed || c.saw.some((p: Json) => needed.includes(id(p)));
      });
    });

  const lost = open.includes("circle") || open.some((why) => why.startsWith("callout"));
  const answers = r.confirmations.filter((c: Json) => c.object === object);
  const weighed = answers.filter(sawReturn).map((c: Json) => {
    const seen = sources.filter((s) => covers(c, s));
    const agrees = seen.some(({ row }) => row.value === c.value);
    const all = sources.length > 0 && seen.length === sources.length;
    return { id: c.id, value: c.value, holds: !lost && all && agrees, counts: all || (seen.length > 0 && !agrees) };
  });
  const voices = new Set(weighed.filter((c: Json) => c.counts).map((c: Json) => c.value));
  const good = weighed.filter((c: Json) => c.holds);
  if (voices.size > 1) open.push("two answers");
  if (answers.length && !good.length) open.push("no answer that holds");
  const values = new Set(sources.map(({ row }) => row.value));
  if (!good.length && values.size > 1) open.push("sources disagree");
  if (!good.length && spoke.some((s: Json) => !values.has(s.value))) open.push("changed");
  const holds = voices.size > 1 ? [] : good.map((c: Json) => c.id);
  return { open, holds, value: good.length ? good[0].value : [...values][0] };
}

/** A small record of reissues, moves, callouts and answers. The same seed gives the same record. */
export function smallRecord(seed: number): Json {
  let state = seed * 2654435761 + 1;
  const upTo = (n: number) => {
    state = (Math.imul(state ^ (state >>> 15), 1597334677) + 12345) >>> 0;
    return (state >>> 9) % n;
  };
  const pick = <T>(list: T[]): T => list[upTo(list.length)]!;
  const at = (issue: Json, place: string) => ({ sheet: issue.sheet, revision: issue.revision, at: place });
  const chain = (names: string[]) =>
    names.map((name, i) => {
      const [sheet, revision] = name.split(" ");
      const [old, from] = (names[i - 1] ?? "").split(" ");
      return { sheet, revision, received: true, ...(i && { replaces: { sheet: old, revision: from } }) };
    });
  // A reissue, a new sheet number, a new number and then a reissue, or two sheets that swap numbers.
  const sets = [
    [["D-5 A"]],
    [["D-5 A", "D-5 B"]],
    [["D-5 A", "D-5 B", "D-5 C"]],
    [["D-5 A", "D-7 A"]],
    [["D-5 A", "D-7 A", "D-7 B"]],
    [["D-5 A", "D-7 A", "D-9 A"]],
    [
      ["D-5 A", "D-7 B"],
      ["D-7 A", "D-5 B"],
    ],
  ];
  const details = pick(sets).map(chain);
  // The plan is reissued under its own number or under a new one.
  const plans = chain(
    (upTo(2) ? ["S-1 A", "S-1 B", "S-1 C"] : ["S-1 A", "S-2 A", "S-3 A"]).slice(0, pick([1, 1, 2, 3, 3])),
  );
  const r: Json = {
    project: "p",
    issues: [{ sheet: "A-1", revision: "A", received: true }, ...plans, ...details.flat()],
    objects: ["b1", "b2"].map((name) => ({ id: name, level: 1 })),
    drawn: ["b1", "b2"].map((object) => ({ object, in: { sheet: "A-1", revision: "A", at: object } })),
    references: [],
    moves: [],
    statements: [],
    confirmations: [],
  };
  r.expected = [...new Set(r.issues.map((i: Json) => i.sheet))];
  const issues = details.flat();
  const spots = ["5", "6", "7"];
  const usual = { b1: pick(["5", "5", "6"]), b2: pick(["5", "6", "6"]) };
  const end = pick(details).at(-1)!;
  for (const plan of plans)
    for (const object of ["b1", "b2"] as const) {
      if (!upTo(14)) continue;
      // A moved page can stay silent, and then it keeps its callouts.
      if (plan.sheet !== "S-1" && !upTo(3)) continue;
      const to = at(upTo(8) ? end : pick(issues), upTo(6) ? usual[object] : pick(spots));
      const { revision, ...name } = to;
      const spot = upTo(9) ? object : pick(["b1", "b2"]);
      r.references.push({ object, in: at(plan, spot), to: upTo(3) ? name : { ...name, revision } });
      if (!upTo(10)) {
        const more = { sheet: end.sheet, at: pick(spots) };
        r.references.push({ ...(upTo(3) && { object: pick(["b1", "b2"]) }), in: at(plan, spot), to: more });
      }
    }
  if (!upTo(5)) {
    const { revision, ...name } = upTo(4) ? at(end, pick(spots)) : at(plans.at(-1)!, pick(["b1", "b2"]));
    r.references.push({ ...(!upTo(4) && { object: "b1" }), in: at(pick(issues), pick(spots)), to: name });
  }
  const busy = pick([2, 2, 3]);
  const usually = pick([1, 1, 2]);
  const scopes = [{ referring: true, except: ["b2"] }, { objects: ["b1"] }, { objects: ["b1", "b2"] }];
  for (const [i, issue] of issues.entries())
    for (const place of spots.slice(0, busy)) {
      if (!upTo(4)) continue;
      const scope = upTo(8) ? { referring: true } : pick(scopes);
      const value = upTo(7) ? usually : 3 - usually;
      r.statements.push({
        id: `s${i}${place}`,
        in: at(issue, place),
        property: "p",
        value,
        unit: "layer",
        kind: "note",
        scope,
      });
    }
  if (!upTo(6))
    r.statements.push({
      id: "plan",
      in: at(plans.at(-1)!, "b1"),
      property: "p",
      value: 1,
      unit: "layer",
      kind: "note",
      scope: { objects: ["b1"] },
    });
  // Straight across, along by one, two that change places, or one that goes anywhere.
  const shapes = [
    [
      ["5", "5"],
      ["6", "6"],
    ],
    [
      ["5", "6"],
      ["6", "7"],
    ],
    [
      ["5", "6"],
      ["6", "5"],
    ],
    [[pick(spots), pick(spots)]],
    [],
  ];
  for (const list of details)
    for (const [i, next] of list.slice(1).entries()) {
      const renamed = next.sheet !== list[i]!.sheet;
      for (const [from, to] of renamed && upTo(6) ? shapes[0]! : pick(shapes))
        r.moves.push({ from: at(list[i], from!), to: at(next, to!), ...(upTo(12) && { checkedBy: "q" }) });
    }
  for (const [i, next] of plans.slice(1).entries())
    if (next.sheet !== plans[i]!.sheet)
      for (const [from, to] of upTo(8)
        ? [
            ["b1", "b1"],
            ["b2", "b2"],
          ]
        : [
            ["b1", "b2"],
            ["b2", "b1"],
          ])
        r.moves.push({ from: at(plans[i], from!), to: at(next, to!), ...(upTo(15) && { checkedBy: "q" }) });
  const seen = [
    ...issues.flatMap((i) => spots.slice(0, busy).map((p) => at(i, p))),
    ...plans.flatMap((p) => [at(p, "b1"), at(p, "b2")]),
  ];
  for (let i = upTo(4); i > 0; i--) {
    const object = pick(["b1", "b2"]);
    const saw = Array.from({ length: 1 + upTo(3) }, () => pick(seen));
    r.confirmations.push({
      id: `c${i}`,
      object,
      property: "p",
      value: upTo(5) ? usually : 3 - usually,
      unit: "layer",
      by: "e",
      saw,
    });
  }
  return r;
}
