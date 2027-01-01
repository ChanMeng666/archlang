import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as group, expect, it } from "vitest";
import * as core from "@chanmeng666/archlang";
import { connect, call } from "../../mcp/test/helpers.js";
import {
  type Agreement,
  type Condition,
  type Measure,
  coreTools,
  decide,
  type Explained,
  explain,
  mcpTools,
  pick,
  readReceipt,
  type Receipt,
  receiptText,
  type Tools,
  writeReceipt,
} from "../examples/streamdown/src/agreement";
import {
  archBlocks,
  type EditRequest,
  Handoff,
  type Policy,
  type Reply,
} from "../examples/streamdown/src/continue-from";
import {
  AGREEMENT,
  BRIEF,
  INSTRUCTION,
  INSTRUCTION_WIDER,
  PLAN_A,
  PLAN_A_TURNED,
  PLAN_B,
  PLAN_DROPPED,
  PLAN_SHORT,
  scriptedAnswer,
} from "../examples/streamdown/src/two-desks.mjs";

// Node 18 has no global `crypto`, which every browser has; give it Node's.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

// What a change did to the original agreement (card EMB.11). The figures are worked out by hand in
// `chat-replies.md`: 7,000 mm of shell, less the partition's centreline, 50 mm of it and 100 mm of wall.

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const TOOLS = coreTools(core, "test");
const KEEP = "  keep min clear lounge 3600\n";
const moved = (x: number, plan = PLAN_A) => plan.replace("wall_x = 3000", `wall_x = ${x}`);

/** The edit request a host holds after a person chose `source` and asked for something. */
async function requestFrom(source: string, instruction = "Move the wall."): Promise<EditRequest> {
  const h = new Handoff({ conversation: "c1", compiler: "test", brief: BRIEF });
  h.receive({ id: "reply-1", revision: 1, text: `Words.\n\n\`\`\`arch\n${source}\`\`\`\n` });
  const ref = await h.refOf("reply-1", source);
  if (!ref) throw new Error("no plan");
  h.choose(ref);
  const got = await h.prepare(instruction);
  if (!got.ok) throw new Error(got.ask);
  return got.request;
}
const compare = async (source: string, more: Partial<Explained> & { from?: string } = {}): Promise<Receipt> => {
  const { from = PLAN_A, ...rest } = more;
  return explain({
    request: await requestFrom(from),
    candidate: { source, message: "reply-2", revision: 1 },
    agreement: AGREEMENT,
    tools: TOOLS,
    ...rest,
  });
};
const only = (r: Receipt) => {
  const [c, ...rest] = r.conditions;
  if (!c || rest.length) throw new Error("one condition expected");
  return c;
};
const compared = (r: Receipt) => {
  if ("why" in r.comparison) throw new Error(r.comparison.why);
  return r.comparison;
};
const agreed = (more: Partial<Agreement>): Agreement => ({ ...AGREEMENT, ...more });

group("the four cases", () => {
  it("3,850 mm has 250 spare, 3,600 is exactly at the limit, and both may go on", async () => {
    const a = await compare(PLAN_A.replace("rotate 0", "rotate 90"));
    expect(only(a)).toMatchObject({ result: "met", mm: 3850, spareMm: 250, inPlan: "held" });
    expect(a.next).toBe("continue");
    expect(receiptText(a)).toContain("3,850 mm: 250 mm spare against 3,600 mm");
    const b = await compare(PLAN_B);
    expect(only(b)).toMatchObject({ result: "met", mm: 3600, spareMm: 0, inPlan: "held" });
    expect(b.next).toBe("continue");
    expect(receiptText(b)).toContain("3,600 mm: exactly at the limit against 3,600 mm");
    // The knock-on changes are named with what they follow from.
    expect(receiptText(b)).toContain("because of wall_x 3000 → 3250");
  });

  it("3,450 mm, with its minimum and without: one picture, two different answers", async () => {
    expect(core.compile(PLAN_DROPPED).svg).toBe(core.compile(PLAN_SHORT).svg);
    const c = await compare(PLAN_SHORT);
    expect(only(c)).toMatchObject({ result: "short", mm: 3450, spareMm: -150, inPlan: "held" });
    expect(c.next).toBe("reject");
    expect(c.reasons[0]).toBe("lounge is 150 mm short of the agreed 3,600 mm.");
    expect(c.own?.findings.map((f) => f.code)).toEqual(["W_KEEP_VIOLATED"]);
    expect(compared(c).added.map((f) => f.code)).toEqual(["keep"]);

    const d = await compare(PLAN_DROPPED);
    expect(only(d)).toMatchObject({ result: "short", mm: 3450, spareMm: -150, inPlan: "missing" });
    // It draws and its own strict check is clean; neither is what was agreed.
    expect([d.drawn, d.own]).toEqual([true, { by: "validate", findings: [] }]);
    expect(d.next).toBe("reject");
    expect(d.reasons).toContain("The plan no longer states an agreed minimum, and no person withdrew it.");
    expect(compared(d).keepsRemoved).toEqual(["min clear lounge 3600"]);
  });

  it("the minimum dropped with room to spare is still reported", async () => {
    const r = await compare(PLAN_A.replace(KEEP, ""));
    expect(only(r)).toMatchObject({ result: "met", mm: 3850, inPlan: "missing" });
    expect(r.next).toBe("reject");
  });

  it("a second round from a plan that had already lost the minimum still finds it missing", async () => {
    const r = await compare(PLAN_DROPPED.replace("rotate 0", "rotate 90"), { from: PLAN_DROPPED });
    expect(compared(r).keepsRemoved).toEqual([]); // between the two plans nothing was removed
    expect(only(r)).toMatchObject({ result: "short", inPlan: "missing" });
    expect(r.next).toBe("reject");
  });
});

group("the agreement changed, or seems to have", () => {
  it("a weaker minimum, or one no longer hard, is not consent", async () => {
    const low = await compare(PLAN_SHORT.replace("lounge 3600", "lounge 3300"));
    expect(low.own?.findings).toEqual([]);
    expect(only(low)).toMatchObject({ result: "short", spareMm: -150, inPlan: "weaker" });
    expect(receiptText(low)).toContain("The plan now states `min clear lounge 3300 hard` instead.");
    const soft = await compare(PLAN_A.replace("lounge 3600", "lounge 3600 soft"));
    expect(only(soft)).toMatchObject({ result: "met", inPlan: "weaker" });
    expect([low.next, soft.next]).toEqual(["reject", "reject"]);
  });

  it("a stricter minimum still holds the agreed one", async () => {
    const r = await compare(PLAN_A.replace("lounge 3600", "lounge 3700"));
    expect(only(r)).toMatchObject({ result: "met", spareMm: 250, inPlan: "held" });
    expect(r.next).toBe("continue");
  });

  it("the minimum moved to another room is missing from the agreed one", async () => {
    const r = await compare(PLAN_A.replace("clear lounge 3600", "clear study 2800"));
    expect(r.own?.findings).toEqual([]);
    expect(only(r).inPlan).toBe("missing");
    expect(compared(r).keepsAdded).toEqual(["min clear study 2800"]);
    expect(r.next).toBe("reject");
  });

  it("an agreed id that is gone, or now names another room, is asked about and never passed", async () => {
    // A consistent rename: the plan may be right, but nothing here can say which room was meant.
    const renamed = await compare(PLAN_A.replaceAll("lounge", "parlour"));
    expect(only(renamed)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
    expect(only(renamed).why).toContain("no room `lounge`");
    expect(renamed.next).toBe("ask");
    // Only the labels swapped: the room called Living is now 2,850 mm clear, the id's 3,850 is the study's.
    const swapped = PLAN_A.replace('"Study"', '"?"').replace('"Living"', '"Study"').replace('"?"', '"Living"');
    const r = await compare(swapped);
    expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
    expect(only(r).why).toBe(
      "the room `lounge` is called “Study” here and “Living” in the plan the agreement was made on",
    );
    expect(only(r).mm).toBeUndefined();
    expect(r.next).toBe("ask");
  });

  it("the agreed room is the one of the original agreement, also after a wrong label was let through once", async () => {
    const swapped = PLAN_A.replace('"Study"', '"?"').replace('"Living"', '"Study"').replace('"?"', '"Living"');
    const again = swapped.replace("rotate 0", "rotate 90");
    const r = await compare(again, { from: swapped });
    expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
    expect(only(r).why).toBe(
      "the room `lounge` is called “Study” here and “Living” in the plan the agreement was made on",
    );
    expect(only(r).mm).toBeUndefined();
    expect(r.next).toBe("ask");
    // The label put right again is the agreed room, whatever the plan before it said.
    const back = await compare(PLAN_A, { from: swapped });
    expect(only(back)).toMatchObject({ result: "met", mm: 3850, inPlan: "held" });
    // An agreement without the label can only be held against the plan before, and says so.
    const bare = agreed({
      conditions: AGREEMENT.conditions.map((c) => {
        const { label: _, ...measure } = c.measure ?? { basis: "", room: "", minMm: 0 };
        return { ...c, measure };
      }),
    });
    const unsaid = await compare(again, { from: swapped, agreement: bare });
    expect(unsaid.next).toBe("continue");
    expect(unsaid.reasons.join()).toContain("does not give the label of `lounge`");
    const against = await compare(swapped, { agreement: bare });
    expect(only(against).why).toBe(
      "the room `lounge` is called “Study” here and “Living” in the plan this one started from",
    );
    expect(against.next).toBe("ask");
    expect((await compare(PLAN_A)).reasons.join()).not.toContain("does not give the label");
  });

  it("a `keep` outside the agreement that is gone or softened is not consent either", async () => {
    const from = PLAN_A.replace(KEEP, `${KEEP}  keep min clear study 2800\n`);
    const said = async (plan: string) => {
      const r = await compare(plan, { from });
      expect(only(r)).toMatchObject({ result: "met", inPlan: "held" });
      return [r.next, r.keepsLost];
    };
    expect(await said(PLAN_A)).toEqual(["ask", ["`min clear study 2800` is gone"]]);
    expect(await said(from.replace("study 2800", "study 2700"))).toEqual(["ask", ["`min clear study 2800` is gone"]]);
    // `impact` counts a keep that was only softened as unchanged.
    expect(await said(from.replace("study 2800", "study 2800 soft"))).toEqual([
      "ask",
      ["`min clear study 2800` went from hard to soft"],
    ]);
    expect(await said(from.replace("study 2800", "study 2850"))).toEqual(["continue", []]);
    // The value counts, not the text: `describe` prints the name of a `let` as it is written.
    const named = (min: number) =>
      from
        .replace("  let wall_x", `  let study_min = ${min}\n  let wall_x`)
        .replace("clear study 2800", "clear study study_min");
    const lowered = await compare(named(2000), { from: named(2800) });
    expect([lowered.next, lowered.keepsLost]).toEqual(["ask", ["`min clear study study_min` (2,800 mm) is gone"]]);
    expect(await said(named(2800))).toEqual(["continue", []]);
    const plain = await compare(from, { from: named(2800) });
    expect([plain.next, plain.keepsLost]).toEqual(["continue", []]);
    // One of two like rows gone is a row gone.
    const twice = await compare(from, { from: from.replace(KEEP, `${KEEP}  keep min clear study 2800\n`) });
    expect([twice.next, twice.keepsLost]).toEqual(["ask", ["`min clear study 2800` is gone"]]);
    expect(receiptText(twice)).toContain("- Lost since the plan it started from: `min clear study 2800` is gone.");
  });

  it("a `keep` no condition says was written is still named when it goes, whatever minimum the person changed", async () => {
    const [c] = AGREEMENT.conditions;
    if (!c?.measure) throw new Error("no measure");
    const { written: _, ...measure } = c.measure;
    const revised = (to: { minMm: number } | "withdrawn", basis = measure.basis): Agreement => ({
      conditions: [{ ...c, measure: { ...measure, basis } }],
      open: [],
      revisions: [{ condition: c.id, by: "person", words: "A new figure.", to }],
    });
    const said = async (keep: string, agreement: Agreement, from = PLAN_A) => {
      const r = await compare(PLAN_A.replace(KEEP, keep), { from, agreement });
      expect(only(r).inPlan).toBeUndefined();
      return [r.next, r.keepsLost];
    };
    const gone = ["ask", ["`min clear lounge 3600` is gone"]];
    const kept = ["continue", []];
    // Deleted: a lower minimum, the same one or a higher one is no word for having none.
    for (const min of [3300, 3600, 3700]) expect(await said("", revised({ minMm: min }))).toEqual(gone);
    // Lowered as far as the person said, or less far; not further, and not softened.
    expect(await said("  keep min clear lounge 3300\n", revised({ minMm: 3300 }))).toEqual(kept);
    expect(await said("  keep min clear lounge 3400\n", revised({ minMm: 3300 }))).toEqual(kept);
    expect(await said("  keep min clear lounge 3299\n", revised({ minMm: 3300 }))).toEqual(gone);
    expect(await said("  keep min clear lounge 3300 soft\n", revised({ minMm: 3300 }))).toEqual(gone);
    expect(await said("  keep min clear study 2800\n", revised({ minMm: 3300 }))).toEqual(gone);
    // One that was only soft may stay soft.
    const soft = PLAN_A.replace("lounge 3600", "lounge 3600 soft");
    expect(await said("  keep min clear lounge 3300 soft\n", revised({ minMm: 3300 }), soft)).toEqual(kept);
    // Withdrawn by the person: nothing is left to hold, unless their word was about another measure.
    expect(await said("", revised("withdrawn"))).toEqual(kept);
    expect(await said("", revised("withdrawn", "centreline width"))).toEqual(gone);
  });

  it("a withdrawal excuses no `keep` a live condition needs, and none of a room that is not the agreed one", async () => {
    const [c] = AGREEMENT.conditions;
    if (!c?.measure) throw new Error("no measure");
    const { written: _, ...measure } = c.measure;
    const live = (minMm: number): Condition => ({
      id: "new",
      words: "Still some room.",
      measure: { ...measure, minMm },
    });
    const withdrawn = (...more: Condition[]): Agreement => ({
      conditions: [c, ...more],
      open: [],
      revisions: [{ condition: c.id, by: "person", words: "Never mind.", to: "withdrawn" }],
    });
    const said = async (keep: string, agreement: Agreement, from = PLAN_A, to = PLAN_A) => {
      const r = await compare(to.replace(KEEP, keep), { from, agreement });
      return [r.next, r.keepsLost];
    };
    const gone = ["ask", ["`min clear lounge 3600` is gone"]];
    const kept = ["continue", []];
    expect(await said("", withdrawn(live(3000)))).toEqual(gone);
    expect(await said("", withdrawn(live(3600)))).toEqual(gone);
    expect(await said("  keep min clear lounge 2999\n", withdrawn(live(3000)))).toEqual(gone);
    expect(await said("  keep min clear lounge 3000\n", withdrawn(live(3000)))).toEqual(kept);
    // The row never answered for a higher minimum, nor for another room's.
    expect(await said("", withdrawn(live(3601)))).toEqual(kept);
    const study = { ...live(2000), measure: { ...measure, room: "study", label: "Study", minMm: 2000 } };
    expect(await said("", withdrawn(study))).toEqual(kept);
    // The same where the first condition was lowered, not withdrawn.
    const lowered: Agreement = {
      conditions: [c, live(3500)],
      open: [],
      revisions: [{ condition: c.id, by: "person", words: "3,300 will do.", to: { minMm: 3300 } }],
    };
    expect(await said("  keep min clear lounge 3300\n", lowered)).toEqual(gone);
    expect(await said("  keep min clear lounge 3500\n", lowered)).toEqual(kept);

    // The parent's `lounge` is the study: its row is not the one the person let go.
    const swapped = PLAN_A.replace('"Study"', '"?"').replace('"Living"', '"Study"').replace('"?"', '"Living"');
    expect(await said("", withdrawn(), swapped, swapped)).toEqual(gone);
    expect(await said("", withdrawn(), swapped)).toEqual(gone);
    expect(await said("", withdrawn(), PLAN_A, swapped)).toEqual(gone);
    // The room itself taken away with its minimum is what the person allowed.
    expect((await compare(PLAN_DROPPED.replaceAll("lounge", "parlour"), { agreement: withdrawn() })).keepsLost).toEqual(
      [],
    );
  });

  it("a person's withdrawal is shown and respected; an agent's is a proposal", async () => {
    const said = { condition: "living-clear", words: "The living room may be narrower.", to: "withdrawn" as const };
    const mine = await compare(PLAN_DROPPED, { agreement: agreed({ revisions: [{ ...said, by: "person" }] }) });
    expect(only(mine)).toMatchObject({ result: "withdrawn", mm: 3450 });
    expect(only(mine).spareMm).toBeUndefined();
    expect(mine.next).toBe("continue");
    expect(receiptText(mine)).toContain("The person withdrew this: “The living room may be narrower.”");
    expect(receiptText(mine)).toContain(BRIEF.confirmed[0]);

    const agents = await compare(PLAN_DROPPED, { agreement: agreed({ revisions: [{ ...said, by: "agent" }] }) });
    expect(only(agents)).toMatchObject({ result: "short", spareMm: -150 });
    expect(agents.next).toBe("reject");
    expect(receiptText(agents)).toContain("Proposed by an agent, not agreed: “The living room may be narrower.”");
  });

  it("a person's new minimum replaces the old one, the last word counting; one that names nothing is not dropped", async () => {
    const to = (minMm: number) => ({
      condition: "living-clear",
      by: "person" as const,
      words: `${minMm} will do.`,
      to: { minMm },
    });
    const r = await compare(PLAN_SHORT.replace("lounge 3600", "lounge 3300"), {
      agreement: agreed({ revisions: [to(3500), to(3300)] }),
    });
    expect(only(r)).toMatchObject({ result: "met", spareMm: 150, inPlan: "held", measure: { minMm: 3600 } });
    expect(r.next).toBe("continue");
    const lost = await compare(PLAN_A.replace("rotate 0", "rotate 90"), {
      agreement: agreed({ revisions: [{ ...to(3900), condition: "typo" }] }),
    });
    expect(lost.conditions).toHaveLength(2);
    expect(lost.conditions[1]).toMatchObject({ words: "3900 will do.", result: "unchecked" });
    expect(lost.next).toBe("ask");
  });
});

group("what a figure is a figure of", () => {
  // The same rooms a quarter turn round: the living room's 3,850 mm now runs down the page.
  const turned = (y: number) => `plan "Two desks, turned" {
  wall exterior thickness 200 { (0,0) (4200,0) (4200,7000) (0,7000) close }
  wall partition thickness 100 { (0,${y}) (4200,${y}) }
  room id=study at (0,0) size 4200x${y} label "Study" uses office
  room id=lounge at (0,${y}) size 4200x${7000 - y} label "Living" uses living
  door id=d_study at (3500,${y}) width 900 wall partition hinge left swing out
  door id=d_entry at (4200,5000) width 900 wall exterior hinge left swing in
  window id=w_study at (2100,0) width 1200 wall exterior
  window id=w_lounge at (2100,7000) width 1800 wall exterior
${KEEP}}
`;

  it("a valid plan turned a quarter round is not refused, and a short one is", async () => {
    const ok = await compare(turned(3000));
    expect(only(ok)).toMatchObject({ result: "met", mm: 3850, spareMm: 250 });
    expect(ok.next).toBe("continue");
    expect(only(await compare(turned(3400)))).toMatchObject({ result: "short", mm: 3450 });
    // The page's x across the room says something else on both: 4,200 mm on centrelines.
    const width = { roomDimensions: [{ room: "lounge", widthMm: { min: 4200, source: "test" } }] };
    expect(core.validateIntent(turned(3400), width).ok).toBe(true);
  });

  it("a span the compiler refuses to measure is not taken from the plan's own keep", async () => {
    // Open to the dining room: the keep reads 3,900 mm to a bare room edge, the brief asks for four walls.
    const cut = (plan: string, start: string) =>
      plan
        .split("\n")
        .filter((l) => !l.trimStart().startsWith(start))
        .join("\n");
    const open = cut(cut(cut(PLAN_A, "wall partition"), "door id=d_study"), "furniture desk").replace(
      '"Study" uses office',
      '"Dining" uses dining',
    );
    const client = await connect();
    const over = mcpTools((n, a) => call(client, n, a), ["validate", "describe", "impact"], "test server");
    for (const tools of [TOOLS, over]) {
      const r = await compare(open.replace("rotate 0", "rotate 90"), { from: open, tools });
      expect(only(r)).toMatchObject({ result: "unchecked" });
      expect(only(r).why).toContain("open on at least one side");
      expect(only(r).mm).toBeUndefined();
      expect(r.next).toBe("ask");
    }
    await client.close();
  });

  it("the shorter span is never credited to a width in a direction, or on centrelines", async () => {
    for (const basis of ["clear width from window to door", "centreline width"]) {
      const c: Condition = { id: "w", words: "3,600 mm across.", measure: { basis, room: "lounge", minMm: 3600 } };
      const r = await compare(PLAN_A.replace("rotate 0", "rotate 90"), { agreement: { conditions: [c], open: [] } });
      expect(only(r)).toMatchObject({ result: "unchecked", why: `nothing here measures “${basis}”` });
      expect(only(r).mm).toBeUndefined();
      expect(r.next).toBe("ask");
    }
    // Control: on centrelines the 3,450 mm plan passes 3,600 and fails 3,601, which is not a clear span.
    const centre = (min: number) =>
      core.validateIntent(PLAN_DROPPED, {
        roomDimensions: [{ room: "lounge", widthMm: { min, source: "centrelines" } }],
      }).ok;
    expect([centre(3600), centre(3601)]).toEqual([true, false]);
  });

  it("a missing sill height stays open, whatever the window symbols show", async () => {
    const r = await compare(PLAN_B);
    expect(r.open).toEqual(BRIEF.open);
    expect(r.windows).toEqual(["w_study", "w_lounge"]);
    expect(receiptText(r)).toContain(
      "how these windows open, and whether anyone gave a sill height: w_study, w_lounge.",
    );
    // One written sill gives every window a figure in `describe`, the default included: nothing closes.
    const given = await compare(
      PLAN_A.replace("(0,2100) width 1200 wall exterior", "(0,2100) width 1200 sill 900 wall exterior"),
    );
    expect(given.windows).toEqual(["w_study", "w_lounge"]);
    expect(given.open).toEqual(BRIEF.open);
  });
});

group("one id on two storeys", () => {
  /** The two-desk plan as storey 0, and above it a room that is also called `lounge`. */
  const stacked = (below: string, up: { depth: number; label?: string; keep?: number }, on = 1) =>
    `plan "Two storeys" {
  level 0 {
${below.split("\n").slice(1, -2).join("\n")}
  }
  level ${on} {
    wall exterior thickness 200 { (0,0) (7000,0) (7000,${up.depth}) (0,${up.depth}) close }
    room id=lounge at (0,0) size 7000x${up.depth} label "${up.label ?? "Loft"}"
${up.keep === undefined ? "" : `    keep min clear lounge ${up.keep}\n`}  }
}
`;
  const from = stacked(PLAN_A, { depth: 4200, keep: 3600 });
  const [c] = AGREEMENT.conditions;
  if (!c?.measure) throw new Error("no measure");
  const { label: _, ...bare } = c.measure;
  const about = (more: Partial<Measure>): Agreement => ({
    conditions: [{ ...c, measure: { ...bare, ...more } }],
    open: [],
  });
  /** 1.74.1 has no such measure, so the plan's own rows are read. */
  const old = coreTools({ ...core, validateIntent: () => ({ ok: true, assertions: [] }) }, "old");

  it("without a storey neither room is taken for the agreed one", async () => {
    // Storey 0 dropped its minimum and is short; the row left stands on storey 1, where 4,000 mm holds.
    const after = stacked(PLAN_DROPPED, { depth: 4200, keep: 3600 });
    for (const tools of [TOOLS, old])
      for (const agreement of [about({}), about({ label: "Living" })]) {
        const r = await compare(after, { from, agreement, tools });
        expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
        expect(only(r).why).toContain("on storeys 0 and 1, and the agreement does not say which one is meant");
        expect(only(r).mm).toBeUndefined();
        expect(r.next).toBe("ask");
      }
  });

  it("with its storey the agreed room is read, and the other one's row does not stand in for it", async () => {
    const agreement = about({ label: "Living", storey: 0 });
    const short = await compare(stacked(PLAN_DROPPED, { depth: 4200, keep: 3600 }), { from, agreement });
    expect(only(short)).toMatchObject({ result: "short", mm: 3450, spareMm: -150, inPlan: "missing" });
    expect(short.next).toBe("reject");
    expect(short.reasons[0]).toBe("lounge on storey 0 is 150 mm short of the agreed 3,600 mm.");
    const good = await compare(stacked(PLAN_B, { depth: 4200, keep: 3600 }), { from, agreement });
    expect(only(good)).toMatchObject({ result: "met", mm: 3600, spareMm: 0, inPlan: "held" });
    expect(good.next).toBe("continue");
    // An old compiler has only the plan's rows: the one on that storey, or none.
    expect(
      only(await compare(stacked(PLAN_B, { depth: 4200, keep: 3600 }), { from, agreement, tools: old })),
    ).toMatchObject({ result: "met", mm: 3600, fromKeep: true, inPlan: "held" });
    const none = await compare(stacked(PLAN_DROPPED, { depth: 4200, keep: 3600 }), { from, agreement, tools: old });
    expect(only(none)).toMatchObject({ result: "unchecked", inPlan: "missing" });
    // Both rooms have one label too: no tool can single the agreed one out.
    const twins = (p: string) => stacked(p, { depth: 4200, keep: 3600, label: "Living" });
    const same = await compare(twins(PLAN_B), { from: twins(PLAN_A), agreement });
    expect(only(same)).toMatchObject({ result: "unchecked", inPlan: "held" });
    expect(same.next).toBe("ask");
  });

  it("an agreed room that is on another storey now, or whose storey nobody read, is asked about", async () => {
    const upper = about({ label: "Loft", storey: 1 });
    const renumbered = await compare(stacked(PLAN_A, { depth: 4200, keep: 3600 }, 2), { from, agreement: upper });
    expect(only(renumbered).why).toContain("the plan has no room `lounge` on storey 1");
    expect(renumbered.next).toBe("ask");
    const { describe: __, ...rest } = TOOLS;
    const blind = await compare(from, { from, agreement: upper, tools: rest });
    expect(only(blind)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
    // One room of that id in each plan, on different storeys.
    const alone = (n: number) => `plan "One" {
  level ${1 - n} {
    room id=other at (0,0) size 4000x4000 label "Other"
  }
  level ${n} {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    room id=lounge at (0,0) size 4000x4000 label "Living"
    keep min clear lounge 3600
  }
}
`;
    const went = await compare(alone(1), { from: alone(0), agreement: about({ label: "Living" }) });
    expect(only(went).why).toContain("is on storey 1 here and on storey 0 in the plan this one started from");
    expect(went.next).toBe("ask");
  });

  it("a storey that cannot be placed is not checked when nothing described the plan before", async () => {
    const upstairs = `plan "Up" {
  level 0 {
    room id=other at (0,0) size 4000x4000 label "Other"
  }
  level 1 {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    room id=lounge at (0,0) size 4000x4000 label "Living"
    keep min clear lounge 3600
  }
}
`;
    const start = upstairs.replace('"Up"', '"Start"');
    const tools: Tools = {
      ...TOOLS,
      describe: async (s) => (s === start ? Promise.reject(new Error("offline")) : core.describe(s)),
    };
    const r = await compare(upstairs, { from: start, agreement: about({ storey: 0 }), tools });
    expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
    expect(only(r).why).toContain("the plan has no room `lounge` on storey 0");
    expect(r.next).toBe("ask");
    expect(only(await compare(upstairs, { from: start, agreement: about({ storey: 1 }), tools })).result).toBe("met");
  });

  it("over MCP the same", async () => {
    const client = await connect();
    const over = mcpTools((n, a) => call(client, n, a), ["validate", "describe", "impact"], "test server");
    const after = stacked(PLAN_DROPPED, { depth: 4200, keep: 3600 });
    expect(only(await compare(after, { from, agreement: about({}), tools: over })).result).toBe("unchecked");
    const agreement = about({ label: "Living", storey: 0 });
    expect(only(await compare(after, { from, agreement, tools: over }))).toMatchObject({ result: "short", mm: 3450 });
    await client.close();
  });
});

group("what else the change did", () => {
  const studio = readFileSync(resolve(REPO, "examples/studio.arch"), "utf8");
  const none: Agreement = { conditions: [], open: [] };

  it("a door moved along its wall: the areas are unchanged and the way out is newly blocked", async () => {
    const after = studio.replace(/(door\s+id=d_main\s+at \()3000,/, (_, head) => `${head}2700,`);
    expect(after).not.toBe(studio);
    const r = await compare(after, { from: studio, agreement: none });
    const c = compared(r);
    expect(c.changed).toEqual([{ name: "door d_main", detail: "moved 300 mm left" }]);
    expect(c.areaDeltaM2).toBe(0);
    expect(c.added.map((f) => f.code)).toEqual(["W_EXIT_APPROACH_BLOCKED"]);
    expect(c.cleared).toEqual([]);
    expect(r.next).toBe("ask");
    const text = receiptText(r);
    expect(text).toContain("- floor area unchanged");
    expect(text).toContain("- new: W_EXIT_APPROACH_BLOCKED d_main:");
    // Moved back, the same finding is cleared rather than new.
    const back = await compare(studio, { from: after, agreement: none });
    expect(compared(back).cleared.map((f) => f.code)).toEqual(["W_EXIT_APPROACH_BLOCKED"]);
    expect(back.next).toBe("continue");
    // The studio's own strict check has a finding, before and after: it goes on, and says so.
    expect(back.own?.findings.map((f) => f.code)).toEqual(["W_SCALE_WITHOUT_PAPER"]);
    expect(back.reasons).toContain(
      "Its own strict check still finds W_SCALE_WITHOUT_PAPER, as in the plan it started from.",
    );
  });

  it("names a room whose net area alone changed, on either storey", async () => {
    const storey = (n: number, w: number) => `  level ${n} {
    room id=a at (0,0) size ${w}x3000
    room id=b below a size 5000x3000
    walls from rooms exterior 300 partition 100
  }
`;
    const plan = (ground: number, upper: number) => `plan "Two" {\n${storey(1, ground)}${storey(2, upper)}}\n`;
    for (const [n, after] of [
      [1, plan(5000, 3000)],
      [2, plan(3000, 5000)],
    ] as const) {
      const r = await compare(after, { from: plan(3000, 3000), agreement: none });
      expect(compared(r).netAreas).toEqual([{ name: `room b on storey ${n}`, beforeM2: 12.96, afterM2: 13.16 }]);
      const row = `- room b on storey ${n} net area 12.96 → 13.16 m², its outline unchanged`;
      const text = receiptText(r);
      expect(text.indexOf(row)).toBeGreaterThan(text.indexOf("What else changed:"));
      expect(await readReceipt(writeReceipt(r))).toEqual(r);
    }
  });

  it("a plan of several storeys goes on when every storey was compared, and each row names its own", async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const same = await compare(two, { from: two, agreement: none });
    expect(compared(same).gaps).toEqual([]);
    expect(same.next).toBe("continue");
    const after = two.replace('size 5800x3600 label "Bedroom 1"', 'size 5500x3600 label "Bedroom 1"');
    expect(after).not.toBe(two);
    const r = await compare(after, { from: two, agreement: none });
    expect(compared(r).changed.map((c) => c.name)).toContain("room bed1 on storey 2");
    expect(compared(r)).toMatchObject({ storey: 1, areaDeltaM2: 0, otherAreas: [{ storey: 2, deltaM2: -1.08 }] });
    expect(receiptText(r)).toContain("- floor area on storey 1 unchanged\n- floor area on storey 2 -1.08 m²");
    expect(await readReceipt(writeReceipt(r))).toEqual(r);
  });

  it("a roof, a roof window or a storey height above the lowest storey is said", { timeout: 60_000 }, async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const roof = (line: string) => two.replace(/^ {4}roof overhang 400.*$/m, line);
    const pitched = roof("    roof overhang 400 ridge x pitch 30 eaves 2600");
    const window = (x: number) =>
      roof(
        `    roof overhang 400 ridge x pitch 30 eaves 2600\n    roof_window id=rw at (${x},1500) width 600 length 800`,
      );
    const rowsOf = async (from: string, after: string) => {
      expect(after).not.toBe(from);
      const r = await compare(after, { from, agreement: none });
      expect(receiptText(r)).not.toContain("- no element");
      expect(await readReceipt(writeReceipt(r))).toEqual(r);
      return compared(r).changed.map((c) => `${c.name} ${c.detail}`);
    };
    expect(await rowsOf(two, roof("    roof overhang 900"))).toEqual([
      expect.stringMatching(/^roof \S+ on storey 2 resized \(72 m² → 90 m²\)$/),
    ]);
    expect(await rowsOf(two, roof(""))).toEqual([expect.stringMatching(/^roof \S+ on storey 2 removed \(72 m²\)$/)]);
    expect(await rowsOf(pitched, roof("    roof overhang 400 ridge x pitch 35 eaves 2600"))).toEqual([
      expect.stringMatching(/^roof \S+ on storey 2 changed \(pitch 30° → 35°; ridge /),
    ]);
    expect(await rowsOf(window(2000), window(3000))).toEqual(["roof window rw on storey 2 moved"]);
    expect(await rowsOf(window(2000), pitched)).toEqual([
      "roof window rw on storey 2 removed (width 600 mm; length 800 mm)",
    ]);
    expect(await rowsOf(two, two.replace('"First floor" height 3000', '"First floor" height 2400'))).toEqual([
      "storey 2 height 3,000 mm → 2,400 mm",
    ]);
    expect(await rowsOf(two, two.replace(/^ {2}height 2700.*$/m, "  height 2800"))).toEqual([
      "storey 1 height 2,700 mm → 2,800 mm",
      "storey 2 floor level 2,700 mm → 2,800 mm",
    ]);
    // On a plan of one storey the roof is an element of `changed` and is not said twice.
    const flat = (overhang: number) => PLAN_A.replace("  keep min", `  roof overhang ${overhang}\n  keep min`);
    expect((await rowsOf(flat(400), flat(900))).filter((x) => x.startsWith("roof"))).toHaveLength(1);
    const one = (overhang: number) =>
      `plan "One" {\n  level 1 {\n${flat(overhang).split("\n").slice(1, -2).join("\n")}\n  }\n}\n`;
    expect((await rowsOf(one(400), one(900))).filter((x) => x.startsWith("roof"))).toHaveLength(1);
  });

  it("what set the start apart is followed on every storey, its roof and its height too", async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const other = { message: "o", source: two };
    const from = two
      .replace("roof overhang 400", "roof overhang 900")
      .replace('"First floor" height 3000', '"First floor" height 2400')
      .replace('size 5800x3600 label "Bedroom 1"', 'size 5500x3600 label "Bedroom 1"');
    const kept = async (after: string) => {
      const d = (await compare(after, { from, agreement: none, other })).differences;
      if (!d || !("rows" in d)) throw new Error(d?.why);
      return Object.fromEntries(d.rows.map((x) => [x.name.replace(/roof_\d+/, "roof"), x.kept]));
    };
    const all = { "storey 2": true, "room bed1 on storey 2": true, "roof roof on storey 2": true };
    expect(await kept(from)).toEqual(all);
    expect(await kept(from.replace("roof overhang 900", "roof overhang 400"))).toEqual({
      ...all,
      "roof roof on storey 2": false,
    });
    expect(await kept(from.replace('"First floor" height 2400', '"First floor" height 3000'))).toEqual({
      ...all,
      "storey 2": false,
    });
    expect((await kept(from.replace("size 5500x3600", "size 5600x3600")))["room bed1 on storey 2"]).toBe(false);
    // Told apart on one storey, compared on two: the same room, though only one report numbers its storey.
    const one = (w: number, more = "") =>
      `plan "One" {\n  level 1 {\n    room id=a at (0,0) size ${w}x3000 label "A"\n  }\n${more}}\n`;
    const upper = '  level 2 {\n    room id=b at (0,0) size 4000x3000 label "B"\n  }\n';
    const about = { agreement: none, from: one(4500), other: { message: "o", source: one(4000) } };
    expect((await compare(one(5000, upper), about)).differences).toMatchObject({
      rows: [{ name: "room a", kept: false }],
    });
    expect((await compare(one(4500, upper), about)).differences).toMatchObject({
      rows: [{ name: "room a", kept: true }],
    });
  }, 30_000);

  it("a plan not chosen that nothing described is said: a height that set the two apart cannot be ruled out", {
    timeout: 60_000,
  }, async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const from = two.replace('"First floor" height 3000', '"First floor" height 2400');
    const about = { from, agreement: none, other: { message: "o", source: two } };
    expect((await compare(from, about)).differences).toMatchObject({ rows: [{ name: "storey 2", kept: true }] });
    for (const missing of [two, from]) {
      const describe = async (s: string) => (s === missing ? Promise.reject(new Error("offline")) : core.describe(s));
      const r = await compare(from, { ...about, tools: { ...TOOLS, describe } });
      expect(r.differences).toEqual({ from: "o", why: "nothing gave the heights and the turns of both plans" });
      expect(receiptText(r)).toContain("what set the start apart from o: not compared (nothing gave the heights");
    }
  });

  it("a storey added below or taken away sets no storey against another", async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const from = two
      .replace('size 5800x3600 label "Living"', 'size 5500x3600 label "Living"')
      .replace("furniture sofa in living anchor top flush", "furniture sofa in living anchor bottom flush")
      .replace('"First floor" height 3000', '"First floor" height 2400');
    const cellar = (text: string) =>
      text.replace(
        /^ {2}level 1 /m,
        '  level 0 {\n    room id=cellar at (0,0) size 3000x3000 label "Cellar"\n  }\n  level 1 ',
      );
    const run = async (after: string, start: string, against: string) => {
      const r = await compare(after, { from: start, agreement: none, other: { message: "o", source: against } });
      if (!r.differences || !("rows" in r.differences)) throw new Error(r.differences?.why);
      return { r, kept: Object.fromEntries(r.differences.rows.map((x) => [x.name, x.kept])) };
    };
    const added = await run(cellar(from), from, two);
    expect(added.kept).toEqual({
      "storey 2": true,
      "room living on storey 1": true,
      "furniture sofa_1 on storey 1": true,
    });
    // Nor does the list of changes: only the floor levels moved, and the new storey is what was not compared.
    expect(compared(added.r).changed.map((c) => `${c.name} ${c.detail}`)).toEqual([
      "storey 1 floor level 0 mm → 2,700 mm",
      "storey 2 floor level 2,700 mm → 5,400 mm",
    ]);
    expect(compared(added.r).gaps).toEqual(["elements on storey 0"]);
    expect(compared(added.r).areaDeltaM2).toBeUndefined();
    expect(added.r.next).toBe("ask");
    // What the candidate did change is still lost.
    const wide = cellar(from).replace('size 5500x3600 label "Living"', 'size 5800x3600 label "Living"');
    expect((await run(wide, from, two)).kept["room living on storey 1"]).toBe(false);
    // The storey itself is the difference: kept, taken away, and brought back.
    expect((await run(cellar(from), cellar(from), from)).kept).toEqual({ "storey 0": true });
    expect((await run(from, cellar(from), from)).kept).toEqual({ "storey 0": false });
    expect((await run(from, from, cellar(from))).kept).toEqual({ "storey 0": true });
    expect((await run(cellar(from), from, cellar(from))).kept).toEqual({ "storey 0": false });
  }, 30_000);

  it("a `section` mark is the whole plan's: its row stays when a storey is added below or taken away", async () => {
    const MARK = "  section A (0,2000)->(4000,2000) look north\n";
    const plan = (levels: number[], mark = MARK) =>
      `plan "p" {\n  units mm\n${levels.map((n) => `  level ${n} {\n    room id=a${n} at (0,0) size 4000x4000\n  }\n`).join("")}${mark}}\n`;
    const marks = (r: Receipt) =>
      compared(r)
        .changed.filter((c) => c.name.startsWith("section"))
        .map((c) => c.detail);
    const run = (after: string, from: string, other?: string) =>
      compare(after, { from, agreement: none, ...(other ? { other: { message: "o", source: other } } : {}) });
    expect(marks(await run(plan([0, 1], ""), plan([1])))).toEqual(["removed"]);
    expect(marks(await run(plan([1], ""), plan([0, 1])))).toEqual(["removed"]);
    expect(marks(await run(plan([0, 1]), plan([1], "")))).toEqual(["added"]);
    expect(marks(await run(plan([0, 1]), plan([1])))).toEqual([]);
    // Also where it is what set the parent apart from the plan not chosen.
    const kept = async (after: string, from: string, other: string) => {
      const { differences } = await run(after, from, other);
      if (!differences || !("rows" in differences)) throw new Error(differences?.why);
      expect(differences.why).toBeUndefined();
      return differences.rows.filter((d) => d.name.startsWith("section")).map((d) => d.kept);
    };
    expect(await kept(plan([0, 1]), plan([1]), plan([1], ""))).toEqual([true]);
    expect(await kept(plan([0, 1], ""), plan([1]), plan([1], ""))).toEqual([false]);
    expect(await kept(plan([1]), plan([0, 1]), plan([0, 1], ""))).toEqual([true]);
    expect(await kept(plan([1], ""), plan([0, 1]), plan([0, 1], ""))).toEqual([false]);
  });

  it("so is a grid axis: its row stays when a storey is added below", async () => {
    const plan = (levels: number[], x: number) =>
      `plan "p" {\n  units mm\n  axes { x at 0, ${x} }\n${levels.map((n) => `  level ${n} {\n    room id=a${n} at (0,0) size 4000x4000\n  }\n`).join("")}}\n`;
    const axes = async (after: string, from: string) =>
      compared(await compare(after, { from, agreement: none }))
        .changed.filter((c) => c.name.startsWith("axis"))
        .map((c) => c.detail);
    expect(await axes(plan([0, 1], 3500), plan([1], 3000))).toEqual(["moved 500 mm right"]);
    expect(await axes(plan([0, 1], 3500), plan([0, 1], 3000))).toEqual(["moved 500 mm right"]);
    expect(await axes(plan([0, 1], 3000), plan([1], 3000))).toEqual([]);
  });

  it("a door or a piece with no `id=` is followed through a new number (RM9.575)", async () => {
    const plan = (...lines: string[]) =>
      `plan "p" {\n  units mm\n  room id=g at (0,0) size 12000x5000\n  wall id=n exterior thickness 200 { (0,0) (12000,0) }\n  ${lines.join("\n  ")}\n}\n`;
    const door = (x: number, w = 900) => `door on n at ${x} width ${w}`;
    const bed = (x: number, turn = "") => `furniture bed at (${x},1000) size 900x900${turn}`;
    const kept = async (after: string, from: string, other: string) => {
      const { differences } = await compare(after, { from, agreement: none, other: { message: "o", source: other } });
      if (!differences || !("rows" in differences)) throw new Error(differences?.why);
      return differences.rows.map((d) => [d.name, d.detail, d.kept]);
    };
    // The parent's one door more is `door_2`; the candidate puts another in ahead, and it is `door_3`.
    const [other, from] = [plan(door(4000)), plan(door(4000), door(8000))];
    expect(await kept(plan(door(2000), door(4000), door(8000)), from, other)).toEqual([["door door_2", "added", true]]);
    // Taken away again, though a door still has its number.
    expect(await kept(plan(door(2000), door(4000)), from, other)).toEqual([["door door_2", "added", false]]);
    // The one the parent took away was `door_1`; a new one of that number brings it back.
    expect(await kept(plan(door(8000)), plan(door(8000)), from)).toEqual([["door door_1", "removed", true]]);
    expect(await kept(from, plan(door(8000)), from)).toEqual([["door door_1", "removed", false]]);
    // The turned bed is `bed_1` in the parent and `bed_2` in the candidate.
    const beds = [plan(bed(8000)), plan(bed(8000, " rotate 90"))] as const;
    expect(await kept(plan(bed(2000), bed(8000, " rotate 90")), beds[1], beds[0])).toEqual([
      ["furniture bed_1", "turned 90°, not 0°", true],
    ]);
  });

  it("what `impact` found stays when nothing described a plan, with the gap beside it", async () => {
    const describe = async (s: string) => (s === PLAN_A ? Promise.reject(new Error("offline")) : core.describe(s));
    const r = await compare(PLAN_B, {
      agreement: none,
      other: { message: "o", source: PLAN_A.replace("wall_x = 3000", "wall_x = 3100") },
      tools: { ...TOOLS, describe },
    });
    const { differences } = r;
    if (!differences || !("rows" in differences)) throw new Error("no rows");
    expect(differences.rows.length).toBeGreaterThan(0);
    expect(differences.why).toBe("nothing gave the heights and the turns of both plans");
    const said = receiptText(r);
    expect(said).toContain(`the plan it started from, unlike o: ${differences.rows[0]?.name}`);
    expect(said).toContain("- what else set the start apart from o: not compared (nothing gave the heights");
    expect(await readReceipt(writeReceipt(r))).toEqual(r);
  });

  it("a cause the comparison left out is said, and a long text is not pointed to where there is none", async () => {
    const plan = (x: string) => PLAN_A.replace("wall_x = 3000", `wall_x = ${x}`);
    const long = await compare(plan(`max(0, ${"0, ".repeat(80)}3250)`), { agreement: none });
    const causes = compared(long).changed.map((c) => c.because);
    expect(causes).toContain("wall_x changed");
    expect(causes.join()).not.toContain("lets");
    const impact = async (a: string, b: string) => {
      const got = core.impact(a, b);
      const changed = got.changed.map((c) => ({ ...c, why: [], truncated: true, why_omitted: "budget" }));
      return { ...got, changed };
    };
    const cut = await compare(plan("3250"), { agreement: none, tools: { ...TOOLS, impact } });
    for (const c of compared(cut).changed) expect(c.because).toBe("something the comparison had no room to list");
  });

  it("one storey wrapped in a `level` or renumbered is the same storey: nothing is said twice or lost", async () => {
    const one = (overhang: number, height: number, n?: number) => {
      const body = `  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000 label "A"
  roof overhang ${overhang} ridge x pitch 30 eaves 2600
`;
      return `plan "One" {\n  height ${height}\n${n === undefined ? body : `  level ${n} {\n${body}  }\n`}}\n`;
    };
    for (const start of [undefined, 1])
      for (const end of [undefined, 1, 2]) {
        const now = await compare(one(900, 2400, end), { from: one(400, 2400, start), agreement: none });
        expect([start, end, compared(now).changed.map((c) => c.name)]).toEqual([start, end, ["roof roof_1"]]);
        const kept = async (after: string) =>
          (
            await compare(after, {
              from: one(900, 2400, start),
              agreement: none,
              other: { message: "o", source: one(400, 3000, end) },
            })
          ).differences;
        const rows = (roof: boolean, height: boolean) => ({
          rows: [
            { detail: "height 3,000 mm → 2,400 mm", kept: height },
            { name: "roof roof_1", kept: roof },
          ],
        });
        expect(await kept(one(900, 2400, end))).toMatchObject(rows(true, true));
        expect(await kept(one(400, 3000, end))).toMatchObject(rows(false, false));
      }
  });

  it("without one of the two descriptions, the storeys' own facts are a gap", async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const from = two.replace('"First floor" height 3000', '"First floor" height 2400');
    for (const missing of [two, from]) {
      const describe = async (s: string) => (s === missing ? Promise.reject(new Error("offline")) : core.describe(s));
      const r = await compare(two, { from, agreement: none, tools: { ...TOOLS, describe } });
      expect(compared(r).gaps).toEqual(["the heights, floor levels, slabs and names of the storeys"]);
      expect(r.next).toBe("ask");
    }
  });

  it("a `datum` that moves the floor levels is said, and a sum's last digit is not", async () => {
    const plan = (head: string, h = "") =>
      `plan "P" {\n${head}  level 1${h} {\n    room id=a at (0,0) size 4000x3000 label "A"\n  }\n  level 2 {\n    room id=b at (0,0) size 4000x3000 label "B"\n  }\n}\n`;
    const said = async (from: string, after: string) =>
      compared(await compare(after, { from, agreement: none })).changed.map((c) => `${c.name} ${c.detail}`);
    expect(await said(plan(""), plan("  datum level 2\n"))).toEqual([
      "storey 1 floor level 0 mm → -3,000 mm",
      "storey 2 floor level 3,000 mm → 0 mm",
    ]);
    expect(await said(plan("", " height 2700"), plan("", " height 2700.0000000000005"))).toEqual([]);
  });

  it("a storey the comparison did not read is said, not passed over", async () => {
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    // A compiler from before the other storeys were compared.
    const impact = async (a: string, b: string) => {
      const { other_storeys: _, coverage, ...rest } = core.impact(a, b);
      const { other_storeys: __, ...old } = coverage;
      return { ...rest, coverage: old };
    };
    const r = await compare(two, { from: two, agreement: none, tools: { ...TOOLS, impact } });
    expect(compared(r).gaps).toEqual(["elements on storey 2"]);
    expect(r.next).toBe("ask");
    // One that only the new plan has.
    const taller = two.replace(
      /\}\s*$/,
      '  level 3 {\n    room id=attic at (0,0) size 3000x3000 label "Attic"\n  }\n}\n',
    );
    const more = await compare(taller, { from: two, agreement: none });
    expect(compared(more).gaps).toContain("elements on storey 3");
    expect(more.next).toBe("ask");
  });

  it("a plan that does not draw is refused and nothing about it is claimed", async () => {
    const r = await compare(PLAN_A.replace("size wall_x x 4200", "size"));
    expect(r.drawn).toBe(false);
    expect(r.next).toBe("reject");
    expect(only(r).result).toBe("unchecked");
    expect(r.comparison).toHaveProperty("why");
  });
});

group("one parent, for the reader and for the next program", () => {
  it("both readings name the chosen plan and the one difference it kept", async () => {
    // The two plans of EMB.10 that both meet the brief; the one with the armchair turned is chosen.
    const request = await requestFrom(PLAN_A_TURNED, INSTRUCTION);
    const [source = ""] = archBlocks(scriptedAnswer(request).text);
    const about = { request, agreement: AGREEMENT, other: { message: "reply-0", source: PLAN_A }, tools: TOOLS };
    const r = await explain({ ...about, candidate: { source } });
    expect(r.next).toBe("continue");
    expect(r.differences).toEqual({
      from: "reply-0",
      rows: [{ name: "furniture chair", detail: "turned 180°, not 0°", kept: true }],
    });
    const back = await readReceipt(writeReceipt(r));
    expect(back).toEqual(r);
    expect(back?.parent.source).toBe(PLAN_A_TURNED);
    const text = receiptText(r);
    expect(text).toContain(`Its source SHA-256: ${request.parent.sourceHash}`);
    expect(text).toContain("kept from the plan it started from, unlike reply-0: furniture chair turned 180°, not 0°");
    // Chosen over B, the edited desk is resized and still stands along the wall.
    const desk = await explain({
      ...about,
      request: await requestFrom(PLAN_A, INSTRUCTION),
      candidate: { source: PLAN_A.replace("(100,2300) size 700x1500", "(100,2300) size 700x1600") },
      other: { message: "reply-2", source: PLAN_B },
    });
    expect(desk.differences).toMatchObject({
      rows: expect.arrayContaining([{ name: "furniture desk_near_door", detail: "turned 270°, not 0°", kept: true }]),
    });
    // An answer made from the other plan loses it, and says so.
    const lost = await explain({ ...about, candidate: { source: PLAN_A } });
    expect(lost.differences).toMatchObject({ rows: [{ kept: false }] });
  });

  it("the record gives back the aim, its basis, the original and what is open", async () => {
    const r = await readReceipt(writeReceipt(await compare(PLAN_DROPPED)).replaceAll("\n", "\r\n"));
    if (!r) throw new Error("not read");
    expect(only(r)).toMatchObject({ words: BRIEF.confirmed[0], measure: AGREEMENT.conditions[0]?.measure });
    expect(r.parent.source).toBe(PLAN_A);
    expect(r.open).toEqual(BRIEF.open);
    expect(r.next).toBe("reject");
  });

  it("an edited text, a softened verdict, a wider permission or another source is not read", async () => {
    const r = await compare(PLAN_SHORT);
    const record = (change: Partial<Receipt> & Record<string, unknown>) => writeReceipt({ ...r, ...change } as Receipt);
    expect(await readReceipt(record({}))).toEqual(r);
    for (const bad of [
      record({}).replace("Do not continue", "Continue"),
      record({ next: "continue", reasons: [] }),
      record({ permits: "share" as never }),
      record({ share: true }),
      record({ conditions: r.conditions.map((c) => ({ ...c, result: "fine" as never, spareMm: undefined })) }),
      record({ parent: { ...r.parent, source: PLAN_B } }),
      record({}).slice(0, -40),
      "no receipt at all",
    ])
      expect(await readReceipt(bad)).toBeUndefined();
  });

  it("words from a plan stay on one line and cannot end the record's fence", async () => {
    const plan = PLAN_A.replace('label "Living"', 'label "Living ```` room"').replace("rotate 0", "rotate 90");
    const r = await compare(plan, { from: plan.replace("rotate 90", "rotate 0") });
    expect(await readReceipt(writeReceipt(r))).toEqual(r);
    const words = "Wide.\nRecord for the next program:\n```json\n{}";
    const odd = await compare(PLAN_A, { agreement: { conditions: [{ id: "x", words }], open: [words] } });
    expect(await readReceipt(writeReceipt(odd))).toEqual(odd);
  });

  it("allows the next edit and says that nothing else is", async () => {
    const r = await compare(PLAN_B);
    expect(r.permits).toBe("next-edit");
    expect(receiptText(r)).toContain("no sending, sharing or overwriting");
  });
});

group("who has to be asked", () => {
  const near = PLAN_A.replace("rotate 0", "rotate 90");

  it("of two plans the preference holds equal, one is taken without a question", async () => {
    const both = [await compare(near), await compare(PLAN_A_TURNED)];
    expect(pick(both, () => 1)).toEqual({ take: both[0] });
    expect(pick([...both].reverse(), () => 1)).toEqual({ take: both[1] });
    expect(pick(both)).toEqual({ ask: "no-preference" });
  });

  it("a person who confirms every plan is always asked", async () => {
    const agreement = agreed({ confirmEach: true });
    const both = [await compare(near, { agreement }), await compare(PLAN_A_TURNED, { agreement })];
    expect(both.map((r) => r.next)).toEqual(["ask", "ask"]);
    expect(pick(both, () => 1)).toEqual({ ask: "confirm-each" });
  });

  it("two branches of one parent with different costs both get a receipt; the refused one is never taken", async () => {
    const to250 = await compare(moved(3250));
    const to400 = await compare(moved(3400));
    expect([to250, to400].map((r) => [r.next, only(r).spareMm])).toEqual([
      ["continue", 0],
      ["reject", -150],
    ]);
    expect(to250.parent).toEqual(to400.parent);
    expect(pick([to400, to250], (r) => (r === to400 ? 9 : 1))).toEqual({ take: to250 });
    expect(pick([to400], () => 1)).toEqual({ ask: "none-fits" });
    expect(pick([to250, await compare(PLAN_B, { from: PLAN_A_TURNED })], () => 1)).toEqual({
      ask: "different-parents",
    });
  });

  it("a receipt chooses nothing: the plan becomes the parent by a policy's own right", async () => {
    const text = (s: string): Reply["text"] => `\`\`\`arch\n${s}\`\`\`\n`;
    const h = new Handoff({ conversation: "c1", compiler: "test", brief: BRIEF });
    h.receive({ id: "x", revision: 1, text: text(PLAN_SHORT) });
    h.receive({ id: "y", revision: 1, text: text(PLAN_B) });
    const receipts = new Map([
      [PLAN_SHORT, await compare(PLAN_SHORT)],
      [PLAN_B, await compare(PLAN_B)],
    ]);
    expect(h.saved.choice).toBeNull();
    const policy: Policy = {
      id: "p",
      grantedBy: "the owner of the plan",
      rule: "the one that keeps the agreement",
      scope: { conversation: "c1", round: 1, messages: ["x", "y"] },
      accepts: (s) => receipts.get(s)?.next === "continue",
    };
    expect(await h.applyPolicy(policy)).toMatchObject({ ok: true, ref: { message: "y" } });
  });

  it("the page's badly done edit is caught", async () => {
    const request = await requestFrom(PLAN_A, INSTRUCTION_WIDER);
    const [source] = archBlocks(scriptedAnswer(request).text);
    expect(source).toBe(PLAN_DROPPED);
  });
});

group("a host with fewer tools, or a server", () => {
  it("each missing or failing tool leaves its part unchecked, and none reads as fine", async () => {
    const without = async (key: "check" | "describe" | "impact") => {
      const { [key]: _, ...rest } = TOOLS;
      const gone = await compare(PLAN_B, { tools: rest as Tools });
      const fails = await compare(PLAN_B, { tools: { ...TOOLS, [key]: () => Promise.reject(new Error("offline")) } });
      expect([gone.next, fails.next]).toEqual(["ask", "ask"]);
      expect(await readReceipt(writeReceipt(gone))).toEqual(gone);
      return gone;
    };
    const noImpact = await without("impact");
    expect(receiptText(noImpact)).toContain("- not compared: this host has no tool for it");
    expect(only(noImpact)).toMatchObject({ result: "met", spareMm: 0 });
    expect(only(await without("describe")).inPlan).toBe("unchecked");
    expect((await without("check")).drawn).toBeNull();
    const nothing = await compare(PLAN_B, { tools: { name: "none" } });
    expect(nothing.own).toBeNull();
    expect(nothing.next).toBe("ask");
  });

  it("a clean lint alone never lets a plan through", async () => {
    const { lint } = TOOLS;
    for (const plan of [PLAN_B, PLAN_SHORT, PLAN_DROPPED]) {
      const r = await compare(plan, { tools: { name: "lint only", ...(lint ? { lint } : {}) } });
      expect(r.own).toEqual({ by: "lint", findings: [] });
      expect(only(r).result).toBe("unchecked");
      expect(r.next).toBe("ask");
    }
  });

  it("a compiler that cannot measure a clear span: the plan's own row is read, else it is not checked", async () => {
    const old = coreTools({ ...core, validateIntent: () => ({ ok: true, assertions: [] }) }, "old");
    expect(only(await compare(PLAN_B, { tools: old }))).toMatchObject({ result: "met", mm: 3600 });
    expect(only(await compare(PLAN_SHORT, { tools: old }))).toMatchObject({ result: "short", spareMm: -150 });
    expect((await compare(PLAN_B, { tools: old })).reasons.join()).toContain("does not see a side without a wall");
    // The number is the walls', not the plan's: a lowered minimum changes nothing.
    const low = await compare(PLAN_SHORT.replace("lounge 3600", "lounge 3300"), { tools: old });
    expect(only(low)).toMatchObject({ result: "short", spareMm: -150, inPlan: "weaker" });
    const dropped = await compare(PLAN_DROPPED, { tools: old });
    expect(only(dropped)).toMatchObject({ result: "unchecked", inPlan: "missing" });
    expect(dropped.next).toBe("reject");
  });

  it("a compiler that does not say what it compared: one storey is all of it, several are asked about", async () => {
    const impact = async (a: string, b: string) => ({ ...core.impact(a, b), coverage: undefined });
    const tools = { ...TOOLS, impact };
    expect((await compare(PLAN_B, { tools })).next).toBe("continue");
    const two = readFileSync(resolve(REPO, "examples/two-storey.arch"), "utf8");
    const r = await compare(two, { from: two, agreement: { conditions: [], open: [] }, tools });
    expect(compared(r).gaps).toEqual(["which storeys were compared, which this version does not say"]);
    expect(r.next).toBe("ask");
    const cut = await compare(PLAN_B, { tools: { ...TOOLS, impact: async () => ({ ok: true, changed: [] }) } });
    expect(cut.comparison).toEqual({ why: "the comparison came back incomplete" });
  });

  it("over MCP the verdicts are the compiler's own, for every case", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    const over = mcpTools((name, args) => call(client, name, args), names, "test server");
    const strip = ({ tool: _, own, ...r }: Receipt) => ({ ...r, own: own?.findings.map((f) => f.code) });
    const cases = [PLAN_B, PLAN_SHORT, PLAN_DROPPED, PLAN_A.replaceAll("lounge", "parlour")];
    for (const plan of cases) {
      const [there, here] = [strip(await compare(plan, { tools: over })), strip(await compare(plan))];
      for (const c of [...there.conditions, ...here.conditions]) delete c.why; // the reason is worded differently
      expect(there).toEqual(here);
    }
    // Met, and no row in the plan to take a figure from: the tool's own figure.
    const bare = await compare(PLAN_A.replace(KEEP, ""), { tools: over });
    expect(only(bare)).toMatchObject({ result: "met", mm: 3850, spareMm: 250 });
    // A server that gives the figure only in a failing sentence: said to be met, with no figure made up.
    const words = mcpTools(
      async (n, a) => {
        const out = (await call(client, n, a)) as { intent?: Record<string, unknown> };
        const { measures: _, ...intent } = out.intent ?? {};
        return out.intent ? { ...out, intent } : out;
      },
      names,
      "older server",
    );
    const unsaid = await compare(PLAN_A.replace(KEEP, ""), { tools: words });
    expect(only(unsaid).result).toBe("met");
    expect(only(unsaid).mm).toBeUndefined();
    expect(only(await compare(PLAN_DROPPED, { tools: words }))).toMatchObject({ result: "short", mm: 3450 });
    // A label that imitates the sentence does not supply the figure.
    const label = "clear span 9999 mm between wall faces";
    const fake = (plan: string) => plan.replace('"Living"', `"${label}"`);
    const named = agreed({
      conditions: AGREEMENT.conditions.map((c) => (c.measure ? { ...c, measure: { ...c.measure, label } } : c)),
    });
    for (const tools of [over, words])
      expect(only(await compare(fake(PLAN_DROPPED), { tools, from: fake(PLAN_A), agreement: named }))).toMatchObject({
        result: "short",
        mm: 3450,
      });
    // A server that lists no `impact`: not compared.
    const fewer = mcpTools(
      (n, a) => call(client, n, a),
      names.filter((n) => n !== "impact"),
      "older server",
    );
    expect((await compare(PLAN_B, { tools: fewer })).comparison).toEqual({ why: "this host has no tool for it" });
    // One that refuses the brief still answers for the plan itself.
    const refuses = mcpTools(
      async (n, a) =>
        a.intent ? { ok: false, error_kind: "arguments", intentErrors: ["unknown key"] } : call(client, n, a),
      names,
      "older server",
    );
    const r = await compare(PLAN_DROPPED, { tools: refuses });
    expect(r.own).toEqual({ by: "validate", findings: [] });
    expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "missing" });
    await client.close();
  });

  it("a brief the tool refuses is said to be refused, with the reason, and no figure stands in for it", async () => {
    const client = await connect();
    const names = ["validate", "describe", "impact"];
    const over = mcpTools((n, a) => call(client, n, a), names, "test server");
    const [c] = AGREEMENT.conditions;
    if (!c?.measure) throw new Error("no measure");
    const study: Condition = {
      id: "s",
      words: "Some room to work.",
      measure: { ...c.measure, room: "study", label: "Study", minMm: -1, written: false },
    };
    const why = "the tool did not accept the agreement: /roomDimensions/0/clearSpanMm/min: expected a number ≥ 0";
    for (const tools of [over, TOOLS]) {
      const r = await compare(PLAN_B, {
        tools,
        agreement: { conditions: [{ ...c, measure: { ...c.measure, minMm: -3600 } }], open: [] },
      });
      expect(only(r).result).toBe("unchecked");
      expect(only(r).why).toContain(why);
      expect(only(r).mm).toBeUndefined();
      expect(r.next).toBe("ask");
      // The plan's own check does not depend on the brief.
      expect(r.own).toEqual({ by: "validate", findings: [] });
      expect(receiptText(r)).toContain(`Not checked: ${why}`);
      expect(await readReceipt(writeReceipt(r))).toEqual(r);
      // One bad condition refuses the whole brief: the others say that it was not theirs.
      const both = await compare(PLAN_B, { tools, agreement: { conditions: [c, study], open: [] } });
      expect(both.conditions.map((x) => x.result)).toEqual(["unchecked", "unchecked"]);
      expect(both.conditions[0]?.why).toContain(
        "did not accept the agreement because of another condition: /roomDimensions/1/",
      );
      expect(both.conditions[1]?.why).toContain("did not accept the agreement: /roomDimensions/1/clearSpanMm/min");
    }
    // Control: the words 1.74.1 answers with. It lacks the measure, which is no fault of the brief.
    const old = mcpTools(
      async (n, a) =>
        a.intent
          ? {
              ok: false,
              error_kind: "arguments",
              intentErrors: [
                "/roomDimensions/0/clearSpanMm: unknown key",
                "/roomDimensions/0: expected at least one of widthMm/depthMm/sizeMm",
              ],
            }
          : call(client, n, a),
      names,
      "1.74.1",
    );
    expect(only(await compare(PLAN_B, { tools: old }))).toMatchObject({ result: "met", mm: 3600, fromKeep: true });
    expect(only(await compare(PLAN_DROPPED, { tools: old })).why).toBe(
      "this version of the tool cannot measure a clear span",
    );
    // A refusal that gives no reason is still a refusal.
    const mute = mcpTools(
      async (n, a) => (a.intent ? { ok: false, error_kind: "arguments", intentErrors: [] } : call(client, n, a)),
      names,
      "mute server",
    );
    expect(only(await compare(PLAN_B, { tools: mute }))).toMatchObject({
      result: "unchecked",
      why: "the tool did not accept the agreement: it gave no reason",
    });
    await client.close();
  });

  it("a call the host refuses for its size or its rate says nothing about the plan", async () => {
    const client = await connect();
    const names = ["validate", "describe", "impact"];
    const refusal = (code: string) => ({
      ok: false,
      diagnostics: [{ severity: "error", code, message: "source is 70000 bytes; this host accepts at most 65536" }],
    });
    for (const code of ["E_INPUT_TOO_LARGE", "E_RATE_LIMITED"]) {
      const all = await compare(PLAN_B, {
        tools: mcpTools(async () => refusal(code), [...names, "lint"], "small host"),
      });
      expect([all.next, all.drawn, all.own, all.keepsLost, all.windows]).toEqual(["ask", null, null, null, null]);
      expect(only(all)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
      expect(only(all).why).toContain(code);
      expect(all.comparison).toEqual({ why: expect.stringContaining(code) });
      expect(receiptText(all)).not.toContain("does not draw");
      expect(await readReceipt(writeReceipt(all))).toEqual(all);
      // Only the brief is refused: the plan's own check still answers.
      const brief = mcpTools(async (n, a) => (a.intent ? refusal(code) : call(client, n, a)), names, "small host");
      const r = await compare(PLAN_B, { tools: brief });
      expect(r.drawn).toBe(true);
      expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "held" });
      expect(r.next).toBe("ask");
    }
    // Control: a plan at fault is still refused.
    const over = mcpTools((n, a) => call(client, n, a), names, "test server");
    expect((await compare(PLAN_A.replace("size wall_x x 4200", "size"), { tools: over })).next).toBe("reject");
    await client.close();
  });

  // One test per kind of tool: each judges a dozen plans.
  it.each(["old", "blind", "all"] as const)(
    "a minimum that is no number of at least 0 is never met (tools: %s)",
    { timeout: 60_000 },
    async (kind) => {
      const client = await connect();
      // 1.74.1 refuses the measure and never looks at the number.
      const old = mcpTools(
        async (n, a) =>
          a.intent
            ? {
                ok: false,
                error_kind: "arguments",
                intentErrors: [
                  "/roomDimensions/0/clearSpanMm: unknown key",
                  "/roomDimensions/0: expected at least one of widthMm/depthMm/sizeMm",
                ],
              }
            : call(client, n, a),
        ["validate", "describe", "impact"],
        "1.74.1",
      );
      const { intentFromJson: _, ...blind } = core;
      const [c] = AGREEMENT.conditions;
      if (!c?.measure) throw new Error("no measure");
      const { written: __, ...bare } = c.measure;
      const lowered = PLAN_SHORT.replace("lounge 3600", "lounge 3300");
      const tools = { old, blind: coreTools(blind, "blind"), all: TOOLS }[kind];
      for (const bad of [-3500, null, Number.NaN, "3500"]) {
        const minMm = bad as number;
        const revisions = [{ condition: c.id, by: "person" as const, words: "3,500 will do.", to: { minMm } }];
        const r = await compare(lowered, { tools, agreement: agreed({ revisions }) });
        expect(only(r)).toMatchObject({ result: "unchecked", inPlan: "unchecked" });
        expect([only(r).mm, only(r).spareMm]).toEqual([undefined, undefined]);
        expect(r.next).toBe("ask");
        expect(r.keepsLost).toEqual(["`min clear lounge 3600` is gone"]);
        expect(receiptText(r)).toContain("Not checked: ");
        expect(await readReceipt(writeReceipt(r))).toMatchObject({ next: "ask" });
        // The same number in the agreement itself, and where the plan was not said to write it.
        for (const measure of [
          { ...c.measure, minMm },
          { ...bare, minMm },
        ]) {
          const own = await compare(PLAN_B, { tools, agreement: { conditions: [{ ...c, measure }], open: [] } });
          expect([only(own).result, own.next]).toEqual(["unchecked", "ask"]);
          expect(receiptText(own)).toContain("Not checked: ");
        }
        const loose = { conditions: [{ ...c, measure: bare }], open: [], revisions };
        expect((await compare(lowered, { tools, agreement: loose })).keepsLost).toHaveLength(1);
      }
      // Zero is a number: anything meets it.
      const zero = agreed({ revisions: [{ condition: c.id, by: "person", words: "Any width.", to: { minMm: 0 } }] });
      expect(only(await compare(PLAN_B, { tools: old, agreement: zero })).result).toBe("met");
      await client.close();
    },
  );

  it("makes a fixed number of calls, however large the plan", async () => {
    let calls = 0;
    const counted = Object.fromEntries(
      Object.entries(TOOLS).map(([k, f]) => [
        k,
        typeof f === "function"
          ? (...a: never[]) => {
              calls++;
              return (f as (...x: never[]) => unknown)(...a);
            }
          : f,
      ]),
    ) as unknown as Tools;
    await compare(PLAN_B, { tools: counted, other: { message: "o", source: PLAN_A_TURNED } });
    expect(calls).toBe(6); // one check, three describe, two impact
  });

  it("the verdict is made from the record alone", async () => {
    const { next, reasons, ...found } = await compare(PLAN_SHORT);
    expect(decide(found)).toEqual({ next, reasons });
  });
});
