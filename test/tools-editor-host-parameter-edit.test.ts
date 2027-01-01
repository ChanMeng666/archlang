/** A room width written as an expression changes only through the number the host granted (AF105). */
import { cpSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { describe as group, expect, it } from "vitest";
import { compile, describe, edit, impact, lint } from "../src/index.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";
import { mkTmp } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { plan, RELATIVE } from "../tools/editor-host/continuation.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { digest } from "../tools/editor-host/handoff.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import * as tool from "../tools/editor-host/parameter-edit.mjs";

const { candidate, deliver, direct, hostFor, LIMITS, main, propose, REQUEST } = tool;

type Any = any;
/** One swap that must happen, so a fixture never silently stays the plain plan. */
function put(source: string, old: string, now: string): string {
  expect(source.split(old)).toHaveLength(2);
  return source.replace(old, () => now);
}
const ABSOLUTE = "door id=entry at (9000,7900) width 900 wall exterior swing in";
const without = { separate: false };
const run = (host: Any, request: Any = REQUEST): Any => propose(() => host, request, without);

const start: string = put(plan({ split: 4500, grid: 1 }), "  let split", "  # keep this note\n  let split");
const wider = put(start, "split = 4500", "split = 5000");
const host = hostFor(start);
const ROOM = { room: "bedroom", old: "4400", set: "size.w=4900" };
const SPAN = { ...ROOM, via: "span" };

group("4500 to 5000", () => {
  const row = run(host);

  it("edit() itself refuses the expression, with or without the name", () => {
    for (const request of [ROOM, { ...ROOM, via: "split" }])
      expect(edit(start, start, request)).toMatchObject({ ok: false, reason: "expression" });
  });

  it("replaces one number, keeps the comment and the warning, and passes AF104", () => {
    expect(row).toMatchObject({
      answer: "next-draft",
      edit: "expression",
      route: "parameter",
      number: { parameter: "split", before: "4500", after: "5000" },
      widthMm: 4900,
      warnings: ["W_BEDROOM_NO_WINDOW"],
      checks: { insideMoveMm: 500, locks: { ok: true, locked: ["entry", "east"] } },
      fingerprint: { parent: digest(start), draft: digest(wider), terms: expect.any(String) },
      next: wider,
    });
    expect(lint(start).map((d) => d.code)).toEqual(row.warnings);
  });

  it("moves 3.80 m² of net floor from one room to the other, and lists all it reached", () => {
    // By hand: 500 mm of wall travel over a net depth of 7600 mm.
    expect(row.affected.map((a: Any) => [a.id, a.change, a.netAreaM2?.delta])).toEqual([
      ["bedroom", "resized", 3.8],
      ["inside", "moved", undefined],
      ["living", "resized", -3.8],
      ['the partition between "bedroom" and "living"', "moved", undefined],
    ]);
    expect(describe(row.next).rooms.map((r) => r.net_area_m2)).toEqual([36.1, 51.3]);
  });

  it("returns the 5000 text, byte for byte, after 9000 does not fit", () => {
    const next = run(hostFor(wider, { from: 5000, to: 9000 }), {
      ...REQUEST,
      old: "4900",
      set: "size.w=8900",
      to: "9000",
    });
    expect(next).toMatchObject({
      answer: "refused",
      reason: { code: "not-compiled", codes: ["E_OPENING_NIB"] },
      next: wider,
    });
    expect(next).not.toHaveProperty("draft");
  });
});

it("a directly bound width stays with edit(), and `to` is not silently ignored there", () => {
  const source = direct();
  const bound = hostFor(source, { parameter: "span" });
  const row = run(bound, SPAN);
  expect(row).toMatchObject({ answer: "next-draft", edit: "ok", route: "edit", next: direct(4900) });
  expect(row).not.toHaveProperty("checks");
  const own: Any = edit(source, source, { ...SPAN, lock: ["entry", "east"] });
  expect(own.source).toBe(row.next);
  expect(run(bound, { ...SPAN, to: "4900" })).toMatchObject({ reason: { field: "request.to" }, next: source });
  // Writable for edit() is not granted by the host.
  expect(run(hostFor(source), SPAN)).toMatchObject({
    edit: "ok",
    reason: { code: "parameter-not-granted" },
    next: source,
  });
});

it("only a grant for the literal itself lets a literal width change", () => {
  const source =
    'plan "P" {\n  room id=bedroom at (0,0) size 4400 x 3000\n  room id=living at (9000,0) size 4400 x 3000\n}\n';
  const grant = { ...host.grant, affects: { bedroom: "resized" }, keep: ["living"] };
  const no = candidate(source, grant, ROOM);
  expect(no).toMatchObject({ ok: false, edit: "ok", reason: { code: "parameter-not-granted", reads: [] } });
  expect(candidate(source, { ...grant, parameter: null }, ROOM)).toMatchObject({
    ok: true,
    edit: "ok",
    route: "edit",
    number: { parameter: null, before: "4400", after: "4900" },
    draft: source.replace("4400", "4900"),
  });
});

group("what stops it", () => {
  const kept = (source: string, request: Any, reason: Any, grant: Any = {}, extra: Any = {}) => {
    const base = hostFor(source);
    const row = run({ ...base, grant: { ...base.grant, ...grant } }, request);
    expect(row).toMatchObject({ answer: "refused", reason, next: source, ...extra });
    expect(row).not.toHaveProperty("draft");
    expect(typeof row.step).toBe("string");
    return row;
  };

  it("another derived binding keeps edit()'s own unreported-read", () => {
    const source = put(
      put(direct(), "= 4400", "= 4400\n  let split = span + 100"),
      "at (span + 100,100)",
      "at (split,100)",
    );
    const row = run(hostFor(source, { parameter: "span" }), { ...SPAN, to: "4900" });
    expect(row).toMatchObject({ edit: "unreported-read", reason: { code: "unreported-read", line: 5 }, next: source });
    expect(row).not.toHaveProperty("number");
  });

  it.each([
    ["another let", "  let half = split / 2\n"],
    ["a branch that did not run", "  if split > 6000 { column id=post at (3000,3000) size 200x200 }\n"],
    ["an element that does not move", "  column id=post at (min(split, 300),3000) size 200x200\n"],
  ])("a second read in %s, which impact() cannot answer for", (_, line) => {
    const source = put(start, "  room id=bedroom", `${line}  room id=bedroom`);
    expect(compile(source).errors).toEqual([]);
    kept(source, REQUEST, { code: "unreported-read", parameter: "split", line: 6 }, {}, { edit: "expression" });
  });

  it("an axis that reads it has a row of its own, which the grant does not name (RM9.917)", () => {
    const source = put(start, "  room id=bedroom", "  axes { x at 0, split }\n  room id=bedroom");
    expect(compile(source).errors).toEqual([]);
    const objects = [expect.objectContaining({ id: "2", change: "moved" })];
    kept(source, REQUEST, { code: "outside-grant", objects }, {}, { edit: "expression" });
  });

  it("an extra room that reads the number is shown, not changed", () => {
    const source = put(start, "  walls from", "  room id=store at (100,7900) size (split - 100) x 1500\n  walls from");
    const row = kept(source, REQUEST, {
      code: "outside-grant",
      objects: expect.arrayContaining([expect.objectContaining({ id: "store", change: "resized" })]),
    });
    expect(row.affected.map((a: Any) => a.id)).toContain("store");
    expect(row.step).toContain("Only the host");
    // The AF104 receiver is not what noticed: the grant did.
    expect(row).not.toHaveProperty("checks");
  });

  it("lists a bounded number of objects and counts the rest", () => {
    const posts = Array.from(
      { length: 30 },
      (_, i) => `  column id=p${i} at (split - 500,${300 + i * 250}) size 100x100\n`,
    );
    const { reason, affected, affectedOmitted } = candidate(
      put(start, "  walls from", `${posts.join("")}  walls from`),
      host.grant,
      REQUEST,
    );
    expect([reason.code, reason.objects.length, reason.omitted]).toEqual(["outside-grant", LIMITS.listed, 22]);
    // Thirty posts, two rooms, a door and the partition.
    expect([affected.length, affectedOmitted]).toEqual([LIMITS.granted, 2]);
  });

  it("a room or a number the host did not grant", () => {
    kept(
      start,
      { ...REQUEST, room: "living", old: "7400", set: "size.w=6900" },
      { code: "target-not-granted" },
      {},
      { edit: null },
    );
    kept(start, { ...REQUEST, via: "other" }, { code: "parameter-not-granted", reads: ["split"] });
    kept(start, ROOM, { code: "parameter-not-granted", reads: ["split"] });
    kept(start, REQUEST, { code: "parameter-not-granted", reads: ["split"] }, { parameter: null });
    kept(start, REQUEST, { code: "outside-grant" }, { affects: { ...host.grant.affects, inside: "resized" } });
  });

  it.each([
    [
      "a component parameter",
      "  component cell(split) { room id=r at (0,0) size split x 900 }\n",
      "ambiguous-parameter",
    ],
    ["a loop variable", "  for split in 1..2 { }\n", "ambiguous-parameter"],
    ["an inner let", "  if 1 > 2 { let split = 7 }\n", "ambiguous-parameter"],
    ["a top-level assignment", "  split = 4500\n", "not-a-parameter"],
  ])("the same name in %s", (_, line, code) => {
    const source = put(start, "  room id=bedroom", `${line}  room id=bedroom`);
    expect(compile(source).errors).toEqual([]);
    kept(source, REQUEST, { code });
  });

  it.each(["4000 + 500", "(4500)", "4.5m", "4500.0"])("a binding written %s", (text) => {
    const source = put(start, "split = 4500", `split = ${text}`);
    expect(describe(source).rooms[0]!.bbox.w).toBe(4400);
    kept(source, REQUEST, { code: "not-a-number", parameter: "split" });
  });

  it("a width bound to a formula, whichever of the two names is granted", () => {
    const source = put(
      put(start, "split = 4500", "split = 4500\n  let wide = split - 100"),
      "size (split - 100)",
      "size wide",
    );
    const row = kept(source, REQUEST, { code: "via-mismatch", parameter: "wide", reads: [] });
    expect(row.step).toBe("No grant could cover wide. Keep `next`.");
    kept(source, { ...REQUEST, via: "wide" }, { code: "not-a-number", parameter: "wide" }, { parameter: "wide" });
  });

  it("names no number to ask for when no grant could cover it", () => {
    for (const line of ["  let half = split / 2\n", "  for split in 1..2 { }\n"]) {
      const source = put(start, "  room id=bedroom", `${line}  room id=bedroom`);
      const row = kept(source, REQUEST, { code: "parameter-not-granted", reads: [] }, { parameter: null });
      expect(row.step).toContain("No number");
    }
  });

  it("a number that gives another width, a stale old width and the same number again", () => {
    kept(start, { ...REQUEST, to: "4900" }, { code: "width-not-reached", wantedMm: 4900, widthMm: 4800 });
    kept(start, { ...REQUEST, old: "4401" }, { code: "changed-number" });
    kept(start, { ...REQUEST, set: "size.w=4400", to: "4500" }, { code: "unchanged" });
  });

  it("text the parser dropped could have read the number", () => {
    kept(put(start, "  grid 1\n", "  grid 1\n  grid 1\n"), REQUEST, {
      code: "not-compared",
      codes: ["W_SETTING_REPEATED"],
    });
  });

  it("a new width edit() would not read either", () => {
    for (const width of ["4.9e3", "4900 # wide", "04900", "", "9".repeat(60_000) + "x"])
      kept(start, { ...REQUEST, set: `size.w=${width}` }, { code: "invalid-literal", field: "request.set" });
  });

  it("a new warning, a broken keep and a fixed opening that moves", () => {
    const atPoint = put(start, RELATIVE, ABSOLUTE);
    const far = { ...REQUEST, set: "size.w=8750", to: "8850" };
    const reached = candidate(atPoint, host.grant, far);
    expect(reached.reason.code).toBe("new-warnings");
    expect(reached.reason.codes).toContain("W_OPENING_AT_JUNCTION");
    const fixed = put(start, "  walls from", "  keep fixed bedroom.right at 4500\n  walls from");
    expect(compile(fixed).errors).toEqual([]);
    kept(fixed, REQUEST, { code: "keep-changed", objects: [expect.stringContaining("bedroom.right")] });
    // `entry` stands in the middle of the living room, so it follows the wall.
    const entry = put(start, "at 2900 from end", "at center");
    const allowed = { ...host.grant.affects, entry: "moved" };
    kept(entry, REQUEST, { code: "lock-changed", objects: ["entry"] }, { affects: allowed });
    kept(entry, REQUEST, { code: "outside-grant", objects: [{ id: "entry" }] });
  });

  it("a position the AF104 order does not name, though the grant would pass it", () => {
    const row = run(host, { ...REQUEST, set: "size.w=4901", to: "5001" });
    expect(row).toMatchObject({
      answer: "refused",
      reason: { code: "requirement", field: "after.partition" },
      next: start,
    });
    expect(candidate(start, host.grant, { ...REQUEST, set: "size.w=4901", to: "5001" }).ok).toBe(true);
  });

  it("a request or a grant it cannot read in full", () => {
    for (const [request, field] of [
      [{ ...REQUEST, approved: true }, "request.approved"],
      [{ ...REQUEST, to: 5000 }, "request.to"],
      [{ ...REQUEST, to: "5000 # wider" }, "request.to"],
      [{ ...REQUEST, room: undefined }, "request.room"],
      [null, "request.room"],
    ] as const)
      kept(start, request, { code: "missing-or-unsupported", field });
    for (const [grant, field] of [
      [{ parameter: undefined }, "grant.parameter"],
      [{ affects: null }, "grant.affects"],
      [{ keep: [] }, "grant.keep"],
      [{ write: true }, "grant.write"],
    ] as const)
      kept(start, REQUEST, { code: "missing-or-unsupported", field }, grant);
  });

  const WINDOW = "window id=p on bedroom.top at";
  it.each([
    ["only its sill", `${WINDOW} 2000 from start width 900 sill (split - 3600)`, "moved", "outside-grant"],
    [
      "its place and sill",
      `${WINDOW} (split - 2500) from start width 900 sill (split - 3600)`,
      "moved",
      "field-not-granted",
    ],
    [
      "its width and sill",
      `${WINDOW} 2000 from start width (split - 3600) sill (split - 3600)`,
      "resized",
      "field-not-granted",
    ],
    [
      "its place and label",
      'furniture bed id=p at (split - 3500,3000) size 1400x2000 label "{split}"',
      "moved",
      "field-not-granted",
    ],
  ])("an object granted one change that changes %s", (_, line, change, code) => {
    const source = put(start, "  walls from", `  ${line}\n  walls from`);
    const affects = { ...host.grant.affects, p: change };
    kept(source, REQUEST, { code, objects: [expect.objectContaining({ id: "p" })] }, { affects });
  });

  it("the same object that only does what it was granted", () => {
    const source = put(start, "  walls from", `  ${WINDOW} (split - 2500) from start width 900\n  walls from`);
    const affects = { ...host.grant.affects, p: "moved" };
    expect(candidate(source, { ...host.grant, affects }, REQUEST).ok).toBe(true);
  });

  it("a label on the room itself, and on the directly bound route", () => {
    kept(put(start, "uses bedroom", 'label "B {split}" uses bedroom'), REQUEST, {
      code: "field-not-granted",
      objects: [{ id: "bedroom", field: "label" }],
    });
    const source = put(direct(), "uses bedroom", 'label "B {span}" uses bedroom');
    expect(run(hostFor(source, { parameter: "span" }), SPAN)).toMatchObject({
      edit: "ok",
      reason: { code: "field-not-granted" },
      next: source,
    });
  });

  it("an edge that moves under 10 mm, until the host writes `changed`", () => {
    const near = { ...REQUEST, set: "size.w=4405", to: "4505" };
    const first = candidate(start, host.grant, near);
    expect(first.reason).toMatchObject({ code: "outside-grant", objects: [{ id: "bedroom" }, { id: "living" }] });
    const affects = { ...host.grant.affects, bedroom: "changed", living: "changed" };
    expect(candidate(start, { ...host.grant, affects }, near).ok).toBe(true);
  });

  it("an id that is also the name of an object method is not granted by accident", () => {
    const source = put(
      start,
      "  walls from",
      "  column id=constructor at (split - 500,3000) size 100x100\n  walls from",
    );
    kept(source, REQUEST, { code: "outside-grant", objects: [{ id: "constructor" }] });
  });
});

group("the host's text changes", () => {
  it("one extra newline is another draft, before the check and at adoption", { timeout: 60_000 }, () => {
    const source = `${start}\n`;
    expect(run({ ...host, source })).toMatchObject({
      reason: { code: "changed-draft" },
      next: source,
    });
    for (const [change, code] of [
      [{ source }, "changed-draft"],
      [{ now: host.order.expires }, "expired"],
      [{ grant: { ...host.grant, parameter: null } }, "changed-order"],
    ] as const) {
      const later = { ...host, ...change };
      // The last read: the host answers the earlier ones as it did when the check began.
      let reads = 0;
      const count = () => {
        reads++;
        return host;
      };
      propose(count, REQUEST, without);
      const last = reads;
      for (let at = 2; at <= last; at++) {
        let n = 0;
        const row = propose(() => (++n >= at ? later : host), REQUEST, without);
        expect(row).toMatchObject({ answer: "refused", reason: { code }, next: later.source });
      }
    }
  });
});

group("the block that is handed over", () => {
  const row = run(host);
  const give = (block: unknown, read = () => host, result = row, request: Any = REQUEST): Any =>
    deliver(read, result, request, block, without);

  it("keeps the fingerprint of the checked bytes, and gives other line endings one of their own", () => {
    expect(give(row.next)).toEqual({ answer: "deliver", text: wider, fingerprint: digest(wider), rechecked: false });
    for (const block of [wider.replaceAll("\n", "\r\n"), wider.trimEnd(), `${wider}\n`]) {
      expect(give(block)).toEqual({ answer: "deliver", text: block, fingerprint: digest(block), rechecked: true });
      expect(digest(block)).not.toBe(digest(wider));
    }
  });

  it("refuses any other text, keeps the checked one and says to hand that over", { timeout: 60_000 }, () => {
    for (const block of [
      put(wider, "  # keep this note\n", ""),
      put(wider, "width 1800", "width 1799"),
      put(wider, "  grid 1", "   grid 1"),
      start,
      "",
      undefined,
    ]) {
      const no = give(block);
      expect(no).toEqual({
        answer: "refused",
        reason: { code: "other-text" },
        step: "Hand over `text` as it is.",
        text: wider,
        fingerprint: digest(wider),
      });
      expect(give(no.text).answer).toBe("deliver");
    }
  });

  const gone = (no: Any, code: string, next: string) => {
    expect(no).toMatchObject({ answer: "refused", reason: { code }, next });
    expect(no.step).toEqual(expect.any(String));
    expect(no).not.toHaveProperty("text");
  };

  const grant = (change: Any) => ({ ...host, grant: { ...host.grant, ...change } });
  const order = (change: Any) => ({ ...host, order: { ...host.order, ...change } });
  const moved = { ...host.order.move, toMm: 5200 };
  it.each([
    ["the parameter withdrawn", grant({ parameter: null }), "changed-order"],
    ["an object taken off the list", grant({ affects: { bedroom: "resized" } }), "changed-order"],
    ["a grant made wider", grant({ affects: { ...host.grant.affects, east: "moved" } }), "changed-order"],
    ["no grant at all", { ...host, grant: undefined }, "changed-order"],
    ["another position ordered", order({ move: moved }), "changed-order"],
    ["another confirmed door width", order({ confirmed: { door: "inside", widthMm: 1049 } }), "changed-order"],
    ["the order expired", { ...host, now: host.order.expires }, "expired"],
    ["one more newline", { ...host, source: `${start}\n` }, "changed-draft"],
    ["another draft with an order of its own", hostFor(wider), "changed-draft"],
  ])("does not deliver after the check with %s, at any read", { timeout: 60_000 }, (_, later: Any, code) => {
    for (const block of [wider, `${wider}\n`]) {
      let reads = 0;
      const count = () => {
        reads++;
        return host;
      };
      expect(give(block, count).answer).toBe("deliver");
      for (let at = 1; at <= reads; at++) {
        let n = 0;
        gone(
          give(block, () => (++n >= at ? later : host)),
          code,
          later.source,
        );
      }
    }
  });

  it("does not trust a result that was put together by hand", () => {
    const other = candidate(start, host.grant, { ...REQUEST, set: "size.w=5100", to: "5200" }).draft;
    const made = (next: string, more = {}) => ({
      answer: "next-draft",
      next,
      fingerprint: { ...row.fingerprint, draft: digest(next), ...more },
    });
    for (const result of [
      made(start),
      made(other),
      made(wider, { draft: digest(start) }),
      made(wider, { extra: 1 }),
      run(hostFor(start, { parameter: null })),
      null,
      {},
    ] as Any[])
      gone(
        give(result?.next ?? wider, () => host, result),
        "nothing-checked",
        start,
      );
    gone(
      give(wider, () => host, { ...row, fingerprint: undefined }),
      "changed-draft",
      start,
    );
    gone(
      give(wider, () => host, made(wider, { terms: undefined })),
      "changed-order",
      start,
    );
    // The result is real, but this request never made it.
    gone(
      give(wider, () => host, row, { ...REQUEST, set: "size.w=4901" }),
      "width-not-reached",
      start,
    );
    gone(
      give(wider, () => host, row, null),
      "missing-or-unsupported",
      start,
    );
  });
});

// Each variant draws the same two rooms another way. `to` is worked out by hand.
const swap = (pairs: [string, string][]) => pairs.reduce((text, [a, b]) => put(text, a, b), start);
const SIZES = "size (split - 100) x 7800";
const VARIANTS: [string, string, Any, string, string[]][] = [
  ["as drawn", start, {}, "5000", []],
  [
    "mirrored",
    swap([
      ["split = 4500", "split = 7500"],
      ["at (100,100) size (split - 100)", "at (split,100) size (11900 - split)"],
      ["at (split,100) size (11900 - split) x 7800 uses living", "at (100,100) size (split - 100) x 7800 uses living"],
      ["2900 from end", "2900 from start"],
      ["living.right", "living.left"],
    ]),
    {},
    "7000",
    [],
  ],
  [
    "turned, one room above the other",
    swap([
      [SIZES, "size (split - 100) x 3800"],
      ["at (split,100) size (11900 - split) x 7800", "at (100,3900) size (split - 100) x 4000"],
      ["at 2900 from end", "at 1500 from start"],
    ]),
    {
      east: "moved",
      "the exterior wall derived from the rooms": "resized",
      'the partition between "bedroom" and "living"': "resized",
    },
    "5000",
    ["entry"],
  ],
  [
    "written backwards",
    (() => {
      const lines = swap([["(split - 100)", "(-100 + split)"]]).split("\n");
      const at = lines.findIndex((l) => l.includes("room id=bedroom"));
      return [...lines.slice(0, at), ...lines.slice(at, -2).reverse(), ...lines.slice(-2)].join("\n");
    })(),
    { 'the partition between "living" and "bedroom"': "moved" },
    "5000",
    [],
  ],
];

it.each(VARIANTS)(
  "each refusal's next step works when it is followed: %s",
  (_, source, affects, to, keep) => {
    expect(compile(source).errors).toEqual([]);
    const grant: Any = { ...host.grant, parameter: null, ...(keep.length ? { keep } : {}) };
    const first = candidate(source, grant, ROOM);
    expect(first).toMatchObject({ edit: "expression", reason: { code: "parameter-not-granted", reads: ["split"] } });
    grant.parameter = first.reason.reads[0];
    const named = { ...ROOM, via: grant.parameter };
    const second = candidate(source, grant, named);
    expect(second.reason).toEqual({ code: "number-missing", parameter: "split" });
    const wrong = candidate(source, grant, { ...named, to: String(Number(to) + 1) });
    if (Object.keys(affects).length) {
      // "Show the host `affected`": here the host agrees to what it is shown.
      expect(wrong.reason.code).toBe("outside-grant");
      const shown = Object.fromEntries(wrong.affected.map((o: Any) => [o.id, o.change]));
      expect(shown).toMatchObject(affects);
      grant.affects = shown;
      expect(candidate(source, grant, { ...named, to: String(Number(to) + 1) }).reason.code).toBe("width-not-reached");
    } else expect(wrong.reason).toMatchObject({ code: "width-not-reached", wantedMm: 4900 });
    const done = candidate(source, grant, { ...named, to });
    expect(done).toMatchObject({ ok: true, widthMm: 4900, number: { after: to } });
    expect(done.draft).toBe(source.replace(/split = \d+/, `split = ${to}`));
    expect(describe(done.draft).rooms.find((r) => r.id === "bedroom")!.bbox.w).toBe(4900);
  },
  15_000,
);

it("the step for a directly bound width works too, for two widths", () => {
  const source = direct();
  const { grant } = hostFor(source, { parameter: "span" });
  const first = candidate(source, grant, ROOM);
  expect(first.reason).toEqual({ code: "parameter", parameter: "span", reads: ["span"] });
  for (const mm of [4900, 4100])
    expect(candidate(source, grant, { ...ROOM, set: `size.w=${mm}`, via: first.reason.parameter })).toMatchObject({
      ok: true,
      draft: direct(mm),
    });
});

// The shards have no dist/. Stage the programs beside one package made from source, so that the
// command runs as written, with the AF104 receiver in a process of its own.
it("the command runs all five cases with the receiver in another process", async () => {
  await settleWorkerRpc();
  const dir = mkTmp("parameter-edit-");
  cpSync("tools/editor-host", join(dir, "host"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@chanmeng666/archlang", exports: "./core.mjs" }));
  await build({
    entryPoints: ["src/index.ts"],
    bundle: true,
    platform: "node",
    packages: "external",
    format: "esm",
    outfile: join(dir, "core.mjs"),
  });
  const staged = await import(/* @vite-ignore */ join(dir, "host", "parameter-edit.mjs"));
  let text = "";
  expect(
    staged.main(
      ["--json"],
      (t: string) => (text += t),
      () => {},
    ),
  ).toBe(0);
  const rows = JSON.parse(text);
  expect(Object.entries(rows).map(([name, r]: [string, Any]) => [name, r.edit, r.answer, r.reason?.code])).toEqual([
    ["notGranted", "expression", "refused", "parameter-not-granted"],
    ["widened", "expression", "next-draft", undefined],
    ["conflict", "expression", "refused", "not-compiled"],
    ["direct", "ok", "next-draft", undefined],
    ["derived", "unreported-read", "refused", "unreported-read"],
  ]);
  expect(rows.conflict.next).toBe(rows.widened.next);
}, 90_000);

it("prints the same runs as text and refuses an option it does not know", () => {
  let out = "";
  let err = "";
  const io = [(t: string) => (out += t), (t: string) => (err += t)] as const;
  expect(main(["--jsn"], ...io, without)).toBe(2);
  expect([out, err]).toEqual(["", "usage: node parameter-edit.mjs [--json]\n"]);
  expect(main([], ...io, without)).toBe(0);
  for (const words of ["split: 4500 -> 5000", "net 32.3 -> 36.1 m²", "not-compiled E_OPENING_NIB", "line=5"])
    expect(out).toContain(words);
});

/** Room `a` widens over a fixed room `b`. The wall between them covers more of the edge, so `b` gains floor. */
group("a room that only gains or loses net area", () => {
  const step = (s: number, edge = "below", at = "right"): string => `plan "Step" {
  let s = ${s}
  room id=a at (0,0) size (s - 100) x 3000
  room id=b ${edge} a size 5000x3000
  walls from rooms exterior 300 partition 100
  window id=light on b.${at} width 900
}`;
  const WIDEN = { room: "a", old: "3000", set: "size.w=5000", via: "s", to: "5100" };
  const ask = (before: string, affects: Any, request: Any = WIDEN): Any =>
    candidate(before, { room: "a", parameter: "s", affects, keep: ["light"] }, request);
  const listed = (row: Any) => row.affected.find((a: Any) => a.id === "b");
  /** The list a host would write from impact()'s `changed` rows alone. */
  const shown = (before: string, after: string) =>
    Object.fromEntries(impact(before, after).changed.map((c) => [c.id ?? c.name, c.change]));
  const list = shown(step(3100), step(5100));

  it("stops when the list does not name the room, and passes with `net-area`", () => {
    expect(list).not.toHaveProperty("b");
    const row = ask(step(3100), list);
    expect(row).toMatchObject({ ok: false, reason: { code: "outside-grant", objects: [{ id: "b" }] } });
    // By hand: 100 mm less wall on 2000 mm of the edge.
    expect(listed(row)).toMatchObject({
      kind: "room",
      change: "net-area",
      netAreaM2: { before: 12.96, after: 13.16, delta: 0.2 },
    });
    const allowed = ask(step(3100), { ...list, b: "net-area" });
    expect(allowed).toMatchObject({ ok: true });
    expect(listed(allowed)).toEqual(listed(row));
  });

  it.each(["changed", "resized", "moved", "net_areas"])("does not take `%s` for it", (word) => {
    expect(ask(step(3100), { ...list, b: word }).reason).toMatchObject({
      code: "outside-grant",
      objects: [{ id: "b" }],
    });
  });

  it("does not take `net-area` for a room that changes itself", () => {
    expect(ask(step(3100), { ...list, a: "net-area", b: "net-area" }).ok).toBe(false);
  });

  it("does not let such a room read the number itself", () => {
    const source = put(step(3100), "size 5000x3000", "size 5000 x (3000 + s - s)");
    expect(ask(source, { ...list, b: "net-area" }).reason).toMatchObject({ code: "field-not-granted" });
  });

  it("holds when the room narrows and when the plan is turned over", () => {
    const narrow = { ...WIDEN, old: "5000", set: "size.w=3000", to: "3100" };
    for (const edge of ["below", "above"]) {
      const back = shown(step(5100, edge), step(3100, edge));
      const row = ask(step(5100, edge), back, narrow);
      expect(row.reason).toMatchObject({ code: "outside-grant", objects: [{ id: "b" }] });
      expect(listed(row).netAreaM2.delta).toBe(-0.2);
      expect(ask(step(5100, edge), { ...back, b: "net-area" }, narrow).ok).toBe(true);
    }
  });

  it("refuses a plan with `level` blocks before it lists anything", () => {
    const two = `${put(step(3100), "  room id=a", "  level 1 {\n  room id=a").slice(0, -1)}  }
  level 2 {
  room id=c at (0,0) size (s - 100) x 3000
  room id=b below c size 5000x3000
  walls from rooms exterior 300 partition 100
  }
}`;
    expect(compile(two).errors).toEqual([]);
    const row = ask(two, { ...list, b: "net-area" });
    expect(row).toMatchObject({ ok: false, edit: "levels", reason: { code: "levels" } });
    expect(row).not.toHaveProperty("affected");
  });

  it("does not pass a room whose net area cannot be worked out, whatever the grant says", () => {
    // A wall of 2199 short runs is past the edge cap: describe() gives `b` no net area, impact() no row.
    const points = Array.from({ length: 2200 }, (_, i) => `(${200 + i * 2},${4500 + (i % 2) * 3})`).join(" ");
    const wall = `wall id=zigzag partition thickness 1 { ${points} }`;
    const source = put(step(3100), "  window id=light", `  ${wall}\n  window id=light`);
    expect(describe(source).rooms.find((r) => r.id === "b")).not.toHaveProperty("net_area_m2");
    expect(impact(source, put(source, "s = 3100", "s = 5100"))).not.toHaveProperty("net_areas");
    const row = ask(source, { ...list, b: "net-area" });
    expect(row).toMatchObject({ ok: false, reason: { code: "not-compared", objects: ["b"] } });
  }, 60_000);

  it("takes another granted word to cover the net area too, and shows it", () => {
    const source = put(
      step(3100),
      "  window id=light",
      "  room id=c below b size (s + 1900) x 3000\n  window id=light",
    );
    const grant = { ...shown(source, put(source, "s = 3100", "s = 5100")), b: "net-area" };
    const row = ask(source, grant);
    expect(row.ok).toBe(true);
    const c = row.affected.find((a: Any) => a.id === "c");
    expect(c.change).toBe("resized");
    expect(c.netAreaM2.delta).toBeGreaterThan(0);
  });

  it("lists another storey with its level, and no grant covers it", () => {
    const floors = (ground: number, upper: number) => {
      const storey = (n: number, w: number) => `level ${n} {
  room id=a at (0,0) size ${w}x3000
  room id=b below a size 5000x3000
  walls from rooms exterior 300 partition 100
}`;
      return `plan "Two" {\n${storey(1, ground)}\n${storey(2, upper)}\n}`;
    };
    const above = tool.affectedBy(impact(floors(3000, 3000), floors(3000, 5000)));
    expect(listed({ affected: above })).toMatchObject({ change: "net-area", level: 2, netAreaM2: { delta: 0.2 } });
    expect(above.every((a: Any) => a.level === 2)).toBe(true);
    expect(above.some((a: Any) => a.id === "a" && a.change === "resized")).toBe(true);
    const affects = { ...list, b: "net-area" };
    expect(tool.beyond({ affects }, above)).toEqual(above);
    const below = tool.affectedBy(impact(floors(3000, 3000), floors(5000, 3000)));
    expect(below.some((a: Any) => "level" in a)).toBe(false);
    expect(tool.beyond({ affects }, below)).toEqual([]);
  });
});
