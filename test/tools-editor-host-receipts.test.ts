/** A stopped tool call leaves a record of which checks never ran, which are unknown and which answered (AF110). */
import { execFile } from "node:child_process";
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve as path } from "node:path";
import { promisify } from "node:util";
import { build } from "esbuild";
import { beforeAll, describe as group, expect, it, vi } from "vitest";
import { connect } from "../packages/mcp/test/helpers.js";
import * as pieces from "../src/analyze/unassigned-pieces.js";
import { applyLetOverride, ERROR_CATALOG, resolvePlan } from "../src/index.js";
import { mkTmp } from "./helpers/tmp.js";
// @ts-expect-error plain repository example outside the TypeScript program
import { plan } from "../tools/editor-host/continuation.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import { digest } from "../tools/editor-host/handoff.mjs";
// @ts-expect-error plain repository example outside the TypeScript program
import * as tool from "../tools/editor-host/receipts.mjs";

const { example, fakeClient, GEOMETRY_CODES, LIMITS, main, resume, sourceHash, start, TOOLS } = tool;

type Any = any;
const LOCK = ["entry", "east"];
const ALL = ["draft", "locks", "keeps", "warnings", "validate"];
const parent: string = plan();
const at = (x: number, source = parent): string => {
  const set = applyLetOverride(source, "split", String(x));
  if (!set.ok) throw new Error("the plan has no `split`");
  return set.source;
};

// The real tools behind the real protocol. `calls` counts what reached the server, which the record never sees.
let server: (args: Any) => Promise<Any>;
let calls: string[] = [];
beforeAll(async () => {
  const client = await connect();
  server = (args) => {
    calls.push(args.name);
    return client.callTool(args);
  };
});

function open(source = at(8400), from: Any = start({ parent, lock: LOCK })) {
  calls = [];
  const client = fakeClient(from.record, (args: Any) => server(args));
  if (source) expect(from.propose(source).ok).toBe(true);
  const call = (name: string, how?: Any): Promise<Any> => client(from.request(name), how);
  const both = async (how?: Any) => [await call("impact", how), await call("validate", how)];
  return { host: from, call, both, report: (): Any => from.report() };
}
const statuses = (report: Any) => Object.fromEntries(Object.entries(report.checks).map(([k, c]: Any) => [k, c.status]));
const every = (status: string, names = ALL) => Object.fromEntries(names.map((n) => [n, status]));
const text = (value: unknown) => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
});

group("what became of a call", () => {
  it("cancelled before sending: the server got nothing, and every check is listed as not run", async () => {
    const { both, report } = open();
    await both({ permission: "cancelled" });
    expect(calls).toEqual([]);
    const r = report();
    expect(statuses(r)).toEqual(every("not run"));
    expect(r.notRun).toEqual(ALL);
    expect(r.unknown).toEqual([]);
    expect(r.requests.map((q: Any) => [q.outcome, q.why, q.delivered])).toEqual([
      ["not-sent", "cancelled", false],
      ["not-sent", "cancelled", false],
    ]);
    expect(r.verified).toEqual({ source: parent, sourceHash: sourceHash(parent), from: "host" });
    expect(r.pending.source).toBe(at(8400));
    expect(r.next).toMatchObject({ do: "needs-permission", checks: ALL, tools: ["impact", "validate"] });
  });

  it("refused by the person is not sent either, and is told apart from a cancel", async () => {
    const { call, report } = open();
    await call("impact", { permission: "refused" });
    expect(calls).toEqual([]);
    expect(report().requests[0]).toMatchObject({ outcome: "not-sent", why: "refused", permission: "refused" });
    expect(report().checks.validate).toEqual({ status: "not run", why: "not-asked" });
  });

  it("sent with no reply: unknown, never failed, and nothing is sent again", async () => {
    const { call, report } = open();
    await call("impact", { reply: "lost" });
    expect(calls).toEqual(["impact"]);
    const r = report();
    report();
    expect(calls).toEqual(["impact"]);
    expect(r.requests).toHaveLength(1);
    expect(r.requests[0]).toMatchObject({ outcome: "unknown", why: "no-reply", delivered: true });
    expect(r.unknown).toEqual(TOOLS.impact);
    expect(r.notRun).toEqual(["validate"]);
    expect(r.next.do).toBe("host-decides-whether-to-ask-again");
  });

  it("no client event: unknown, with no guess about permission", async () => {
    const { call, report } = open();
    await call("impact", { permission: "silent" });
    expect(report().requests[0]).toMatchObject({
      outcome: "unknown",
      why: "no-client-event",
      permission: "not reported",
      delivered: "not reported",
    });
    expect(report().next.do).toBe("host-decides-whether-to-ask-again");
  });

  it("a cancel that does not say whether the call left is unknown, and one after sending takes nothing back", async () => {
    const { host, report } = open();
    const a = host.request("impact");
    expect(host.record({ id: a.id, event: "cancelled" })).toEqual({ ok: true });
    expect(report().requests[0]).toMatchObject({ outcome: "unknown", why: "cancelled-delivery-not-reported" });
    const b = host.request("validate");
    host.record({ id: b.id, event: "sent" });
    expect(host.record({ id: b.id, event: "cancelled", sent: false }).ok).toBe(false);
    expect(host.record({ id: b.id, event: "cancelled" })).toEqual({ ok: true });
    expect(report().requests[1]).toMatchObject({ outcome: "unknown", why: "no-reply", cancelled: true });
    const result = await server({ name: b.tool, arguments: b.arguments });
    expect(host.record({ id: b.id, event: "reply", result })).toMatchObject({ ok: true });
    expect(report().checks.validate.status).toBe("passed");
  });

  it("a pass needs both tools' replies for the draft in hand", async () => {
    const { call, report } = open();
    await call("impact");
    expect(statuses(report())).toEqual({ ...every("passed"), validate: "not run" });
    expect(report().verified.from).toBe("host");
    expect(report().next).toEqual({ do: "ask-for-the-check", checks: ["validate"], tools: ["validate"] });
    await call("validate");
    const r = report();
    expect(r.verified).toEqual({ source: at(8400), sourceHash: sourceHash(at(8400)), from: "checks" });
    expect(r.pending).toBeNull();
    expect(r.next.do).toBe("nothing-pending");
    expect(r.requests[0].scope).toMatchObject({ locked: LOCK, storeys: [null], cut: false });
    expect(r.requests[0].scope.notRead).toContain("wall.category");
  });
});

// The same building inside a component that is turned or mirrored, and written the other way round.
const placed = (how: string) =>
  parent
    .replace("  room id=bedroom", "  component unit() {\n  room id=bedroom")
    .replace(/\n}\n$/, `\n  }\n  place unit() as u at (0,0) ${how}\n}\n`);
const backwards = `plan "Backwards" {
  units mm
  grid 10
  let split = 5000
  window id=east on living.left at center width 1800
  door id=entry on living.bottom at 2900 from start width 900 swing into living
  door id=inside between living and bedroom at center width 900 swing into bedroom
  room id=living at (100,100) size (11900 - split) x 7800 uses living
  room id=bedroom at (12000 - split,100) size (split - 100) x 7800 uses bedroom
  walls from rooms exterior 200 partition 100
}
`;
const variants: Array<[string, string]> = [
  ["as written", parent],
  ["turned 90 degrees", placed("rotate 90")],
  ["turned 180 degrees", placed("rotate 180")],
  ["mirrored in x", placed("mirror x")],
  ["mirrored in y", placed("mirror y")],
  ["turned and mirrored", placed("rotate 90 mirror x")],
  ["written backwards", backwards],
];

group("only the server's own refusal is a geometry refusal", () => {
  it.each(variants)("%s", async (_name, source) => {
    const ids = resolvePlan(source)
      .ir!.elements.filter((e) => /entry$|east$/.test(e.id))
      .map((e) => e.id);
    expect(ids).toHaveLength(2);
    const fresh = () => start({ parent: source, lock: ids });
    const good = open(at(8400, source), fresh());
    await good.both();
    expect(statuses(good.report())).toEqual(every("passed"));

    const bad = open(at(9000, source), fresh());
    await bad.call("impact", { reply: "lost" });
    expect(bad.report().requests[0].outcome).toBe("unknown");
    await bad.call("impact", { permission: "cancelled" });
    expect(bad.report().requests[1].outcome).toBe("not-sent");
    const reply = await bad.host.request("impact");
    const result = await server({ name: "impact", arguments: reply.arguments });
    bad.host.record({ id: reply.id, event: "reply", result });
    const r = bad.report();
    expect(r.requests[2].outcome).toBe("geometry-refused");
    expect(r.checks.draft).toMatchObject({ status: "failed", details: [{ code: "E_OPENING_NIB" }] });
    expect([r.checks.locks, r.checks.keeps, r.checks.warnings]).toEqual(
      Array(3).fill({ status: "not run", why: "draft-refused" }),
    );
    expect(r.next.do).toBe("change-the-draft");
    expect(r.verified.source).toBe(source);

    // The server's own fix, pasted in, draws. It moves a locked door, so the draft is still not verified.
    const [refusal] = JSON.parse(result.content[0].text).unresolved;
    const [fix] = refusal.diagnostics[0].fixes;
    let fixed = at(9000, source);
    for (const e of [...fix.edits].reverse()) fixed = fixed.slice(0, e.span[0]) + e.newText + fixed.slice(e.span[1]);
    const next = open(fixed, bad.host);
    await next.both();
    expect(next.report().checks.draft.status).toBe("passed");
    expect(next.report().checks.locks).toMatchObject({ status: "failed", why: "lock-changed" });
    expect(next.report().verified.source).toBe(source);
  });

  it("a parse error, an unknown name and a broken parent are not geometry", async () => {
    const say = async (source: string, from?: Any) => {
      const s = open(source, from);
      await s.both();
      return s.report();
    };
    const broken = await say(parent.replace("grid 10", "grid"));
    expect(broken.requests.map((q: Any) => q.outcome)).toEqual(["draft-refused", "draft-refused"]);
    expect(broken.checks.locks.status).toBe("not run");
    const unknown = await say(parent.replace("living.bottom", "lounge.bottom"));
    expect(unknown.requests[0].outcome).toBe("draft-refused");
    for (const bad of [at(9000), "plan {"]) {
      const r = await say(parent, start({ parent: bad, lock: LOCK }));
      expect(r.requests[0]).toMatchObject({ outcome: "call-failed", why: "parent-refused" });
      expect(r.checks.draft.status).toBe("not run");
      expect(r.next).toMatchObject({ do: "check-the-parent", tools: ["impact"] });
    }
  });

  it("every code it calls geometry is in the catalogue", () => {
    for (const code of GEOMETRY_CODES) expect(ERROR_CATALOG[code as keyof typeof ERROR_CATALOG], code).toBeDefined();
  });
});

group("a draft that draws can still fail", () => {
  it("8405: both locks moved with the grid", async () => {
    const { both, report } = open(at(8405));
    await both();
    expect(report().checks.locks.details.map((d: Any) => d.code)).toEqual(Array(2).fill("E_LOCKED_ELEMENT_CHANGED"));
    expect(report().checks.warnings).toMatchObject({ status: "failed", why: "new-warnings" });
    expect(report().next).toMatchObject({ do: "change-the-draft", checks: ["locks", "warnings"] });
  });

  it("a keep that was broken, removed or loosened", async () => {
    const keep = (mm: number) => parent.replace(/}\s*$/, `  keep min clear living ${mm}\n}\n`);
    const run = async (from: string, to: string) => {
      const s = open(to, start({ parent: from, lock: LOCK }));
      await s.both();
      return s.report().checks.keeps;
    };
    expect(await run(keep(3000), at(8400, keep(3000)))).toEqual({
      status: "passed",
      why: "no-new-break",
      unchanged: 0,
    });
    expect(await run(keep(6000), at(8400, keep(6000)))).toMatchObject({
      status: "failed",
      details: [{ status: "broke" }],
    });
    expect(await run(keep(3000), at(8400))).toMatchObject({ status: "failed", details: [{ status: "removed" }] });
    // `impact` lists a rewritten limit as one keep gone and another added.
    expect(await run(keep(3000), at(8400, keep(2000)))).toMatchObject({
      status: "failed",
      details: [{ status: "removed", keep: "min clear living 3000" }],
    });
    const soft = keep(3000).replace("living 3000", "living 3000 soft");
    expect(await run(keep(3000), at(8400, soft))).toMatchObject({ status: "failed", details: [{ status: "changed" }] });
    expect(await run(parent, at(8400, keep(9000)))).toMatchObject({ status: "failed", details: [{ status: "added" }] });
  });

  it("a keep that was broken in the parent already is not a pass once `validate` has named it", async () => {
    const broken = parent.replace(/}\s*$/, "  keep min clear living 9000\n}\n");
    const s = open(
      broken.replace("living at center width 900", "living at center width 800"),
      start({ parent: broken, lock: LOCK }),
    );
    await s.call("impact");
    // `impact` alone only counts it, so the pass claims no more than that nothing new broke.
    expect(s.report().checks.keeps).toEqual({ status: "passed", why: "no-new-break", unchanged: 1 });
    expect(s.report().verified.from).toBe("host");
    await s.call("validate");
    const r = s.report();
    for (const name of ["keeps", "validate"])
      expect(r.checks[name], name).toMatchObject({
        status: "failed",
        why: "keep-violated",
        details: [{ code: "W_KEEP_VIOLATED" }],
      });
    expect(r.verified).toMatchObject({ source: broken, from: "host" });
    expect(r.next).toMatchObject({ do: "change-the-draft", checks: ["keeps", "validate"] });
  });

  it("warning codes the comparison could not read are not run, and named", async () => {
    const floor = (split: boolean) => `plan "P" {
  units mm
  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
  room id=a at (0,200) size ${split ? 1000 : 5900}x5800
  ${split ? "wall partition thickness 100 { (5900,0) (5900,6000) }\n  room id=b at (5900,0) size 6100x6000" : ""}
}
`;
    const s = open(floor(false), start({ parent: floor(true) }));
    // The search for the empty floor gives up, as in `test/scope-trace.test.ts`. The report is `impact`'s own.
    const search = vi.spyOn(pieces, "unassignedPieces").mockReturnValueOnce("unread");
    try {
      await s.call("impact");
    } finally {
      search.mockRestore();
    }
    const r = s.report();
    expect(r.checks.draft.status).toBe("passed");
    expect(r.checks.warnings).toEqual({ status: "not run", why: "codes-not-read", details: ["W_FLOOR_UNASSIGNED"] });
    expect(r.notRun).toContain("warnings");
  });

  it("a locked id the tool cannot find, or finds on two storeys, is not run", async () => {
    const lost = open(at(8400), start({ parent, lock: ["entry", "nobody"] }));
    await lost.both();
    expect(lost.report().checks.locks).toMatchObject({ status: "not run", details: ["nobody"] });
    expect(lost.report().verified.from).toBe("host");
    const body = parent.split("\n").slice(4, -2).join("\n");
    const tall = `plan "Two" {\n  units mm\n  let split = 5000\n  level 0 {\n${body}\n  }\n  level 1 {\n${body}\n  }\n}\n`;
    const two = open(at(8400, tall), start({ parent: tall, lock: LOCK }));
    await two.both();
    expect(two.report().checks.draft.status).toBe("passed");
    expect(two.report().checks.locks).toMatchObject({ status: "not run", details: LOCK });
    expect(two.report().next.do).toBe("check-another-way");
  });

  it("with no ids to lock there is no lock check to miss", async () => {
    const { both, report } = open(at(8405), start({ parent }));
    await both();
    expect(Object.keys(report().checks)).toEqual(["draft", "keeps", "warnings", "validate"]);
  });
});

group("replies that come twice, late or wrong", () => {
  it("the same reply twice counts once. A different one makes the checks unknown again", async () => {
    const { host, call, report } = open();
    await call("validate");
    const q = host.request("impact");
    const result = await server({ name: q.tool, arguments: q.arguments });
    const reply = (r: Any) => host.record({ id: q.id, event: "reply", result: r });
    expect(reply(result)).toEqual({ ok: true, repeated: false, late: false });
    const before = report();
    expect(reply(result)).toEqual({ ok: true, repeated: true, late: false });
    const after = report();
    expect(after.requests[1].repeats).toBe(1);
    expect(after.attempts).toEqual(before.attempts);
    expect(after.verified).toEqual(before.verified);
    expect(after.verified.from).toBe("checks");
    const other = JSON.parse(result.content[0].text);
    expect(reply(text({ ...other, summary: [] }))).toMatchObject({ ok: false, reason: { code: "replies-differ" } });
    expect(report().checks.draft).toEqual({ status: "unknown", why: "replies-differ" });
    expect(report().verified.from).toBe("host");
    expect(report().next.do).toBe("find-out-why-replies-differ");
  });

  it("an old draft's late reply is filed with that draft and never covers the new one", async () => {
    const { host, call, report } = open(at(8300));
    const [one, two] = [await call("impact", { reply: "held" }), await call("validate", { reply: "held" })];
    host.propose(at(8400));
    await call("validate", { permission: "cancelled" });
    const before = report();
    expect(one.deliver()).toEqual({ ok: true, repeated: false, late: true });
    expect(two.deliver()).toEqual({ ok: true, repeated: false, late: true });
    const after = report();
    for (const key of ["verified", "pending", "checks", "next"]) expect(after[key], key).toEqual(before[key]);
    expect(after.requests[0]).toMatchObject({ outcome: "answered", late: true, current: false });
    expect(after.pending.source).toBe(at(8400));
    // Going back to that exact text makes its replies current input again.
    host.propose(at(8300));
    expect(report().verified).toMatchObject({ source: at(8300), from: "checks" });
  });

  it("a late reply does not replace a newer verified draft", async () => {
    const { host, call, both, report } = open(at(8300));
    const held = [await call("impact", { reply: "held" }), await call("validate", { reply: "held" })];
    host.propose(at(8400));
    await both();
    for (const h of held) h.deliver();
    expect(report().verified.source).toBe(at(8400));
  });

  it("a report on another text settles nothing, and the right one still counts", async () => {
    const { host, report } = open();
    const q = host.request("validate");
    const other = await server({ name: "validate", arguments: { source: at(8300) } });
    expect(host.record({ id: q.id, event: "reply", result: other })).toMatchObject({ reason: { code: "other-input" } });
    expect(report().requests[0]).toMatchObject({ outcome: "unknown", why: "other-input" });
    const right = await server({ name: "validate", arguments: q.arguments });
    expect(host.record({ id: q.id, event: "reply", result: right }).ok).toBe(true);
    expect(report().checks.validate.status).toBe("passed");
  });

  it("another tool's report on the same text is not the one asked for", async () => {
    const source = at(8400);
    for (const asked of ["validate", "impact"]) {
      const { host, report } = open();
      const q = host.request(asked);
      for (const [name, args] of [
        ["lint", { source }],
        ["lint", { source, strict: true }],
        ["compile", { source, diagnostics_only: true }],
        ["describe", { source }],
        ["ast", { source }],
        ["repair", { source }],
        asked === "validate" ? ["impact", { source, against: parent }] : ["validate", { source }],
        // Read as an answer to `impact`, this compares the draft with a third text.
        ["impact", { source, set: "split=8300" }],
      ] as const) {
        const result = await server({ name, arguments: args });
        expect(host.record({ id: q.id, event: "reply", result }).ok, `${asked} got ${name}`).toBe(false);
      }
      expect(Object.values(report().checks).map((c: Any) => c.status)).not.toContain("passed");
      expect(report().requests[0]).toMatchObject({ outcome: "unknown", why: "not-this-tools-report" });
    }
    // A refusal from `lint` is not `impact` saying that the parent is broken.
    const bad = open(at(9000));
    const q = bad.host.request("impact");
    const result = await server({ name: "lint", arguments: { source: at(9000) } });
    expect(bad.host.record({ id: q.id, event: "reply", result }).ok).toBe(false);
  });

  it("a report with other locks says nothing about these", async () => {
    const { host, report } = open();
    const q = host.request("impact");
    const result = await server({ name: "impact", arguments: { ...q.arguments, lock: ["east"] } });
    host.record({ id: q.id, event: "reply", result });
    expect(report().checks.locks).toEqual({ status: "unknown", why: "other-locks" });
  });

  it("a drawing alone settles nothing, as a reply or as a draft", async () => {
    const { host, report } = open();
    const compiled = await server({ name: "compile", arguments: { source: at(8400) } });
    const svg: string = JSON.parse(compiled.content[0].text).output;
    expect(svg).toMatch(/^<svg/);
    const image = { content: [{ type: "image", data: "AA==", mimeType: "image/png" }] };
    for (const result of [compiled, text(svg), text(`<?xml version="1.0"?>\n${svg}`), image]) {
      const q = host.request("impact");
      expect(host.record({ id: q.id, event: "reply", result })).toMatchObject({ reason: { code: "picture-only" } });
    }
    expect(report().checks.draft).toEqual({ status: "unknown", why: "picture-only" });
    expect(report().verified.from).toBe("host");
    expect(host.propose(svg)).toEqual({ ok: false, reason: { code: "picture-only" } });
    expect(start({ parent: svg })).toEqual({ ok: false, reason: { code: "picture-only" } });
  });

  it("words are never evidence", () => {
    const { host, report } = open();
    const { id } = host.request("impact");
    for (const result of [text("All checks passed."), text({ ok: true }), text([]), text("null"), {}, null])
      expect(host.record({ id, event: "reply", result }).ok).toBe(false);
    for (const event of [
      { id, event: "said", text: "I ran impact" },
      { id, event: "sent", text: "I ran impact" },
      { id: "r9", event: "sent" },
      "sent",
    ])
      expect(host.record(event).ok).toBe(false);
    expect(report().requests[0].outcome).toBe("unknown");
    expect(report().checks.draft.status).toBe("unknown");
  });

  it("a reply to a call reported as never sent is a contradiction, not a pass", async () => {
    const { host, call, report } = open();
    await call("validate", { permission: "cancelled" });
    const result = await server({ name: "validate", arguments: { source: at(8400) } });
    expect(host.record({ id: "r1", event: "reply", result }).ok).toBe(false);
    expect(report().checks.validate).toEqual({ status: "unknown", why: "reply-to-a-call-never-sent" });
  });

  it("a call the tool could not run checked nothing", async () => {
    const { host, report } = open();
    const q = host.request("impact");
    const result = await server({ name: "impact", arguments: { ...q.arguments, against: 5 } });
    expect(result.isError).toBe(true);
    host.record({ id: q.id, event: "reply", result });
    expect(report().requests[0]).toMatchObject({ outcome: "call-failed", why: "call-refused" });
    const v = host.request("validate");
    const own = { ok: false, error_kind: "internal", error: "x", source_hash: sourceHash(at(8400)) };
    host.record({ id: v.id, event: "reply", result: { ...text(own), isError: true } });
    expect(report().requests[1]).toMatchObject({ outcome: "call-failed", why: "tool-internal" });
    expect(statuses(report())).toEqual(every("not run"));
  });

  it("a validate that stopped early is not a pass", async () => {
    const { host, report } = open();
    const q = host.request("validate");
    const full = JSON.parse((await server({ name: "validate", arguments: q.arguments })).content[0].text);
    host.record({ id: q.id, event: "reply", result: text({ ...full, coverage: { families: [] } }) });
    expect(report().checks.validate).toEqual({ status: "not run", why: "check-cut-short" });
  });
});

group("a later session", () => {
  it("retries once allowed, and counts the first stop apart from the retry", async () => {
    const first = open();
    await first.both({ permission: "cancelled" });
    const { text: saved, digest: sent } = first.host.save();
    const later = open("", resume(saved, sent));
    expect(calls).toEqual([]);
    expect(later.report()).toEqual(first.report());
    await later.both();
    expect(calls).toEqual(["impact", "validate"]);
    const r = later.report();
    expect(r.verified).toMatchObject({ source: at(8400), from: "checks" });
    expect(r.attempts).toEqual({
      first: { blocked: 2, unanswered: 0, answered: 0 },
      retries: { blocked: 0, unanswered: 0, answered: 2 },
    });
    expect(r.requests.map((q: Any) => [q.id, q.session, q.attempt, q.permission])).toEqual([
      ["r1", 1, 1, "not reported"],
      ["r2", 1, 1, "not reported"],
      ["r3", 2, 2, "allowed"],
      ["r4", 2, 2, "allowed"],
    ]);
  });

  it("carries no permission: a retry with no event is unknown again", async () => {
    const first = open();
    await first.call("impact");
    const { text: saved, digest: sent } = first.host.save();
    const later = open("", resume(saved, sent));
    later.host.request("validate");
    expect(later.report().requests[1]).toMatchObject({ permission: "not reported", why: "no-client-event" });
  });

  it("refuses a record that was changed on the way, or another format", () => {
    const { text: saved, digest: sent } = open().host.save();
    expect(resume(saved.replace("8400", "8300"), sent)).toEqual({ ok: false, reason: { code: "changed-record" } });
    const other = saved.replace("receipts/1", "receipts/2");
    expect(resume(other, digest(other))).toEqual({ ok: false, reason: { code: "wrong-format" } });
    expect(resume(null, sent).ok).toBe(false);
  });
});

it("stops at its counts and keeps what it has", () => {
  const { host } = open();
  for (let i = 0; i < LIMITS.requests; i++) expect(host.request("impact").ok).toBe(true);
  expect(host.request("impact")).toEqual({ ok: false, reason: { code: "too-many", limit: "requests" } });
  for (let i = 1; i < LIMITS.drafts; i++) expect(host.propose(at(i * 10)).ok).toBe(true);
  expect(host.propose(at(8390))).toEqual({ ok: false, reason: { code: "too-many", limit: "drafts" } });
  expect(host.propose("x".repeat(LIMITS.source + 1)).ok).toBe(false);
  expect(host.request("compile")).toEqual({ ok: false, reason: { code: "unknown-tool" } });
  expect(start({ parent, lock: [" entry"] }).ok).toBe(false);
});

it("the command prints the five cases with the server's own count beside each", async () => {
  const rows = await example((args: Any) => server(args));
  expect(rows.map((r: Any) => [r.name, r.calls, r.report.next.do])).toEqual([
    ["cancelled before sending", 0, "needs-permission"],
    ["sent, no reply", 1, "host-decides-whether-to-ask-again"],
    ["refused by the server", 1, "change-the-draft"],
    ["the client says nothing", 0, "host-decides-whether-to-ask-again"],
    ["allowed in a new session", 2, "nothing-pending"],
  ]);
  let out = "";
  const put = (t: string) => {
    out += t;
  };
  expect(await main([], put, put, (args: Any) => server(args))).toBe(0);
  expect(out).toContain("cancelled before sending; calls the server got: 0");
  expect(out).toContain("draft     failed (geometry-refused, E_OPENING_NIB)");
  expect(await main(["--all"], put, put, server)).toBe(2);
});

it("the real command starts the real server over its pipe", { timeout: 30_000 }, async () => {
  // The shards have no dist/. Put the program unchanged beside packages made from source.
  const dir = mkTmp("receipts-");
  const modules = join(dir, "node_modules");
  const core = join(modules, "@chanmeng666", "archlang");
  const shim = join(modules, "@chanmeng666", "archlang-mcp");
  cpSync("tools/editor-host", join(dir, "host"), { recursive: true });
  mkdirSync(core, { recursive: true });
  writeFileSync(
    join(core, "package.json"),
    JSON.stringify({ name: "@chanmeng666/archlang", type: "module", exports: "./core.js" }),
  );
  mkdirSync(shim, { recursive: true });
  cpSync("packages/mcp/package.json", join(shim, "package.json"));
  for (const name of ["@modelcontextprotocol/sdk", "zod"]) {
    mkdirSync(dirname(join(modules, name)), { recursive: true });
    symlinkSync(path("node_modules", name), join(modules, name), "junction");
  }
  const bundle = { bundle: true, platform: "node", packages: "external", format: "esm" } as const;
  await Promise.all([
    build({ ...bundle, entryPoints: ["src/index.ts"], outfile: join(core, "core.js") }),
    build({ ...bundle, entryPoints: ["packages/mcp/src/server.ts"], outfile: join(shim, "dist", "server.js") }),
  ]);
  const { stdout } = await promisify(execFile)(process.execPath, [join(dir, "host", "receipts.mjs"), "--json"], {
    timeout: 25_000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const rows = JSON.parse(stdout);
  expect(rows.map((r: Any) => [r.calls, r.report.next.do])).toEqual([
    [0, "needs-permission"],
    [1, "host-decides-whether-to-ask-again"],
    [1, "change-the-draft"],
    [0, "host-decides-whether-to-ask-again"],
    [2, "nothing-pending"],
  ]);
  expect(rows[2].report.requests[0].outcome).toBe("geometry-refused");
  expect(rows[4].report.verified.from).toBe("checks");
});
