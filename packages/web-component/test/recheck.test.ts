import { webcrypto } from "node:crypto";
import { describe as group, expect, it } from "vitest";
import * as core from "@chanmeng666/archlang";
// @ts-expect-error plain repository example outside the TypeScript program
import { byHand } from "../../../tools/editor-host/by-hand.mjs";
import {
  localEdit,
  localScope,
  namedKit,
  openGrant,
  secondBedroom,
  sharedEdit,
  sharedScope,
  // @ts-expect-error plain repository example outside the TypeScript program
} from "../../../tools/editor-host/shared-set.mjs";
import {
  candidate as wallAt,
  check as wallCheck,
  dimensions,
  request as wallRequest,
  startingPlan,
  // @ts-expect-error plain repository example outside the TypeScript program
} from "../../../tools/editor-host/shared-wall.mjs";
import { type Checked, coreTools, explain, type Tools, writeReceipt } from "../examples/streamdown/src/agreement";
import { type EditRequest, Handoff, sha256Hex } from "../examples/streamdown/src/continue-from";
import {
  type Asked,
  type Commission,
  compareRows,
  type Entry,
  type PlanFiles,
  type Rechecked,
  recheck,
  recheckText,
  seal,
  select,
} from "../examples/streamdown/src/recheck";
import { AGREEMENT, BRIEF, PLAN_A, PLAN_SHORT } from "../examples/streamdown/src/two-desks.mjs";

// Node 18 has no global `crypto`, which every browser has; give it Node's.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

// A second reader for a chosen plan (card AF36). Each case is one `explain` of EMB.11, which makes a fixed
// number of tool calls. The two-desk plans are EMB.10's, the kit AF35's, the shared wall AF52's.

const TOOLS = coreTools(core, "test");
const KEEP = "  keep min clear lounge 3600\n";
const swap = (text: string, old: string, next: string) => {
  expect(text.split(old)).toHaveLength(2);
  return text.replace(old, next);
};

/** The request a host holds after a person chose `source` and asked for something. */
async function requestFrom(source: string, instruction = "Make the desk nearest the door 1,600 mm long.") {
  const h = new Handoff({ conversation: "c1", compiler: "test", brief: BRIEF });
  h.receive({ id: "reply-1", revision: 1, text: `Words.\n\n\`\`\`arch\n${source}\`\`\`\n` });
  const ref = await h.refOf("reply-1", source);
  if (!ref) throw new Error("no plan");
  h.choose(ref);
  const got = await h.prepare(instruction);
  if (!got.ok) throw new Error(got.ask);
  return got.request;
}

const ENTRY: Entry = {
  id: "living-clear",
  name: "Living room clear width",
  words: BRIEF.confirmed[0]!,
  source: "the client, message m-1",
  reason: "the dining table and the way round it",
  measure: AGREEMENT.conditions[0]!.measure,
};
const COMMISSION: Commission = {
  entries: [ENTRY],
  tradeoffs: [],
  open: BRIEF.open,
  parent: { source: PLAN_A },
  rules: "default",
  tool: TOOLS.name,
};
/** The answer to the request: the desk by the door 100 mm longer. The plan that is chosen. */
const LONG = swap(PLAN_A, "desk_near_door at (100,2300) size 700x1500", "desk_near_door at (100,2300) size 700x1600");
/** As good by the list: the same plan with the armchair turned round. It was left. */
const TURNED = swap(LONG, "size 800x800 rotate 0", "size 800x800 rotate 180");
const LEFT = { plan: { source: TURNED }, why: "the armchair would face away from the window" };

interface Case extends Partial<Omit<Asked, "selection">> {
  presented: Asked["presented"];
  /** The plan the host recorded as chosen; `null` for no record at all. */
  chosen?: PlanFiles | null;
}
/** One recheck with the right list, seal, request and choice, except what the case changes. */
async function reread({ chosen = { source: LONG }, ...more }: Case): Promise<Rechecked> {
  const commission = more.commission ?? COMMISSION;
  const request = more.request ?? (await requestFrom(commission.parent.source));
  return recheck({
    commission,
    seal: await seal(COMMISSION),
    request,
    ...(chosen === null ? {} : { selection: await select(request, chosen, [LEFT]) }),
    tools: TOOLS,
    rules: "default",
    ...more,
  });
}
/** The receipt a first reader made for the chosen plan. */
async function firstReceipt(request?: EditRequest, source = LONG): Promise<string> {
  return writeReceipt(
    await explain({
      request: request ?? (await requestFrom(PLAN_A)),
      candidate: { source },
      agreement: {
        conditions: [{ id: ENTRY.id, words: ENTRY.words, measure: ENTRY.measure! }],
        open: BRIEF.open,
        revisions: [],
      },
      tools: TOOLS,
    }),
  );
}
const statuses = (r: Rechecked) => (r.goal ?? []).map((g) => [g.id, g.status]);

group("the chosen plan, read again", () => {
  it("confirms the first receipt for the chosen plan and no other", async () => {
    const r = await reread({ presented: { source: LONG }, receipt: await firstReceipt() });
    expect(r).toMatchObject({
      original: "intact",
      selection: "matches",
      goalMet: true,
      receipt: "confirmed",
      pins: [],
    });
    expect(r.goal).toMatchObject([
      {
        id: "living-clear",
        status: "met",
        basis: "shorter-clear-span",
        mm: 3850,
        spareMm: 250,
        againstOriginalMm: 250,
      },
    ]);
    expect([r.next, r.reasons]).toEqual(["continue", []]);
    // The plan that was left stays on record with its reason.
    expect(r.abandoned).toEqual([{ sourceHash: await sha256Hex(TURNED), why: LEFT.why }]);
    expect(recheckText(r)).toContain("Left: ");
    expect(recheckText(r)).toContain("because the armchair would face away from the window");
  });

  it("tells a plan that meets the list from the plan that was chosen", async () => {
    // The other plan is as good by the list. It is still not the one a person chose.
    const r = await reread({ presented: { source: TURNED }, receipt: await firstReceipt() });
    expect(r).toMatchObject({ goalMet: true, selection: { differs: ["source"] }, receipt: { stale: ["candidate"] } });
    expect(statuses(r)).toEqual([["living-clear", "met"]]);
    expect(r.next).toBe("stop");
    expect(r.reasons[0]).toBe("this is not the plan that was chosen: source");
    const text = recheckText(r);
    expect(text).toContain("The list against this plan: met");
    expect(text).toContain("The chosen plan: not this one (source)");
    expect(text.split("\n")[0]).toBe("Do not continue from this plan.");
  });

  it("asks when nobody recorded a choice, and takes no plan for the chosen one", async () => {
    for (const source of [LONG, TURNED]) {
      const r = await reread({ chosen: null, presented: { source } });
      expect(r).toMatchObject({ selection: "missing", goalMet: true, next: "ask" });
      expect(r.reasons).toEqual(["nobody recorded which plan was chosen, and the last one is not taken for it"]);
    }
  });

  it("asks when a plan was left and no reason was kept", async () => {
    const request = await requestFrom(PLAN_A);
    const selection = await select(request, { source: LONG }, [{ plan: { source: TURNED }, why: " " }]);
    const r = await recheck({
      commission: COMMISSION,
      seal: await seal(COMMISSION),
      request,
      selection,
      presented: { source: LONG },
      tools: TOOLS,
      rules: "default",
    });
    expect(r.next).toBe("ask");
    expect(r.reasons).toEqual([`no reason was kept for leaving ${await sha256Hex(TURNED)}`]);
  });
});

group("what an old receipt cannot pass", () => {
  it("the same drawing without its minimum", async () => {
    const dropped = swap(LONG, KEEP, "");
    expect(core.compile(dropped).svg).toBe(core.compile(LONG).svg);
    const r = await reread({ presented: { source: dropped }, receipt: await firstReceipt() });
    expect(r.receipt).toEqual({ stale: ["candidate", "agreement"] });
    expect(r.selection).toEqual({ differs: ["source"] });
    expect(r.next).toBe("stop");
    expect(r.reasons).toContain("The plan no longer states an agreed minimum, and no person withdrew it.");
    // Chosen by mistake, it is still stopped: the reader's own receipt rejects it.
    const chosen = await reread({
      chosen: { source: dropped },
      presented: { source: dropped },
      receipt: await firstReceipt(),
    });
    expect(chosen).toMatchObject({
      selection: "matches",
      receipt: { stale: ["candidate", "agreement"] },
      next: "stop",
    });
  });

  it("a lower threshold in the list", async () => {
    // 3,450 mm clear passes a list that asks for 3,400. The sealed list asks for 3,600.
    const lowered = { ...COMMISSION, entries: [{ ...ENTRY, measure: { ...ENTRY.measure!, minMm: 3400 } }] };
    const request = await requestFrom(PLAN_A);
    const receipt = writeReceipt(
      await explain({
        request,
        candidate: { source: PLAN_SHORT },
        agreement: {
          ...AGREEMENT,
          conditions: [{ ...AGREEMENT.conditions[0]!, measure: lowered.entries[0]!.measure }],
        },
        tools: TOOLS,
      }),
    );
    const r = await reread({
      commission: lowered,
      chosen: { source: PLAN_SHORT },
      presented: { source: PLAN_SHORT },
      receipt,
    });
    expect(r).toMatchObject({
      original: { rewritten: ["entry living-clear"] },
      goal: null,
      goalMet: null,
      next: "stop",
    });
    expect(r.receipt).toEqual({ stale: ["not compared"] });
    // Against the sealed list the same receipt is stale, and the plan 150 mm short.
    const held = await reread({ chosen: { source: PLAN_SHORT }, presented: { source: PLAN_SHORT }, receipt });
    expect(held.receipt).toEqual({ stale: ["agreement"] });
    expect(held.goal).toMatchObject([{ status: "unmet", mm: 3450, spareMm: -150 }]);
    expect(held.next).toBe("stop");
  });

  it("the receipt of the other branch", async () => {
    const r = await reread({ presented: { source: LONG }, receipt: await firstReceipt(undefined, TURNED) });
    expect(r).toMatchObject({ selection: "matches", goalMet: true, receipt: { stale: ["candidate"] } });
    expect(r.reasons).toEqual(["the receipt handed in does not hold for this plan: candidate"]);
    // The plan is the chosen one and the reader's own receipt lets it go on; the old one is not what passes.
    expect(r.next).toBe("continue");
    expect(r.fresh?.candidate.sourceHash).toBe(await sha256Hex(LONG));
  });

  it("an answer to an earlier request that comes in late", async () => {
    const earlier = await requestFrom(PLAN_A, "Turn the armchair round.");
    const now = await requestFrom(PLAN_A);
    expect(earlier.id).not.toBe(now.id);
    const r = await reread({ request: now, presented: { source: LONG }, receipt: await firstReceipt(earlier) });
    expect(r.receipt).toEqual({ stale: ["request"] });
    // A choice recorded for the earlier request is not a choice for this one either.
    const selection = await select(earlier, { source: LONG });
    const other = await recheck({
      commission: COMMISSION,
      seal: await seal(COMMISSION),
      request: now,
      selection,
      presented: { source: LONG },
      tools: TOOLS,
      rules: "default",
    });
    expect(other).toMatchObject({ selection: { differs: ["request"] }, next: "stop" });
  });

  it("another tool version, or other rules", async () => {
    const receipt = await firstReceipt();
    const tool = await reread({
      tools: { ...TOOLS, name: "@chanmeng666/archlang next" },
      presented: { source: LONG },
      receipt,
    });
    expect(tool).toMatchObject({ receipt: { stale: ["tool"] }, pins: ["tool"] });
    const rules = await reread({ rules: "uk-2024", presented: { source: LONG }, receipt });
    expect(rules).toMatchObject({ receipt: { stale: ["rules"] }, pins: ["rules"] });
    expect(rules.reasons).toContain("checked again with what the choice was not checked with: rules");
    const edited = await reread({
      presented: { source: LONG },
      receipt: receipt.replace("250 mm spare", "950 mm spare"),
    });
    expect(edited.receipt).toEqual({ stale: ["unreadable"] });
  });
});

group("imports: the kit of AF35", () => {
  const kit: { entry: string; files: Record<string, string> } = namedKit();
  const SETS = "lib/furniture-sets.arch";
  const plan = (k: typeof kit): PlanFiles => {
    const { [k.entry]: source, ...imports } = k.files;
    return { source: source!, imports };
  };
  /** The compiler over each plan's own files, by the plan's text. */
  const worldTools = (plans: PlanFiles[]): Tools => {
    const worlds = new Map(
      plans.map((p) => [p.source, core.makeVirtualWorld({ [kit.entry]: p.source, ...p.imports })]),
    );
    const world = (source: string) => ({ world: worlds.get(source)! });
    return {
      name: TOOLS.name,
      describe: async (s) => core.describe(s, world(s)),
      impact: async (b, a) => core.impact(b, a, { beforeWorld: worlds.get(b)!, world: worlds.get(a)! }),
      check: async (s, ask): Promise<Checked> => {
        const { diagnostics } = core.compile(s, world(s));
        return {
          drawn: !diagnostics.some((d) => d.severity === "error"),
          findings: [...diagnostics, ...core.lint(s, world(s))].map((d) => ({
            code: d.code ?? "",
            message: d.message,
          })),
          readings: ask.map(() => ({ why: "not measured" })),
        };
      },
    };
  };
  const BED: Entry = {
    id: "main-bed",
    name: "Main bed",
    words: "The main bedroom gets a 1,800 mm bed.",
    source: "the client, message m-4",
    reason: "the mattress is bought already",
  };
  const local = openGrant(kit, { scope: localScope, protect: secondBedroom, choose: true }).propose(localEdit);
  const shared = openGrant(kit, { scope: sharedScope, protect: [], choose: true }).propose(sharedEdit);
  const commission: Commission = {
    entries: [BED],
    tradeoffs: [],
    open: [],
    parent: plan(kit),
    rules: "default",
    tool: TOOLS.name,
  };
  const asked = async (presented: PlanFiles, more: Partial<Asked> = {}): Promise<Asked> => {
    const request = await requestFrom(kit.files[kit.entry]!, "Give the main bedroom an 1,800 mm bed.");
    return {
      commission,
      seal: await seal(commission),
      request,
      selection: await select(request, plan(local.candidate)),
      presented,
      tools: worldTools([plan(kit), presented]),
      rules: "default",
      ...more,
    };
  };

  it("sees a changed shared definition under a plan file whose bytes are the chosen one's", async () => {
    expect([local.answer, shared.answer]).toEqual(["next-draft", "next-draft"]);
    const chosen = plan(local.candidate);
    const right = await asked(chosen);
    const receipt = writeReceipt(
      await explain({
        request: right.request,
        candidate: { source: chosen.source },
        agreement: { conditions: [{ id: BED.id, words: BED.words }], open: [], revisions: [] },
        tools: right.tools,
      }),
    );
    expect(await recheck({ ...right, receipt })).toMatchObject({ selection: "matches", receipt: "confirmed" });
    // The chosen plan file, word for word, over the library of the other edit.
    const mixed: PlanFiles = { source: chosen.source, imports: plan(shared.candidate).imports! };
    const r = await recheck({ ...(await asked(mixed)), receipt });
    expect(r.presented.sourceHash).toBe(right.selection!.sourceHash);
    expect(r.selection).toEqual({ differs: [`import ${SETS}`] });
    expect(r.receipt).not.toBe("confirmed");
    expect(r.next).toBe("stop");
    // AF35's own comparison names the same file, and the second bedroom's pieces behind it.
    expect(shared.imports).toEqual([SETS]);
    expect(shared.changed.map((row: { id: string }) => row.id)).toEqual(
      expect.arrayContaining(["bed2_set.bed", "bed2_set.far"]),
    );
  }, 30_000);

  it("stops at the shared edit itself, whose plan file is the parent's", async () => {
    const r = await recheck(await asked(plan(shared.candidate)));
    expect(r.selection).toEqual({ differs: ["source", `import ${SETS}`] });
    // Its tools take a plan by its text, so nothing is called measured here.
    expect(r.goal).toMatchObject([{ id: "main-bed", status: "not-run" }]);
    expect(r).toMatchObject({ goalMet: false, next: "stop" });
    expect(r.fresh).toBeUndefined();
  }, 30_000);

  it("refuses a list whose parent reads another library than the sealed one", async () => {
    const moved = { ...commission, parent: plan(shared.candidate) };
    const r = await recheck({ ...(await asked(plan(local.candidate))), commission: moved });
    expect(r).toMatchObject({ original: { rewritten: [`parent import ${SETS}`] }, goal: null, next: "stop" });
  }, 30_000);
});

group("the list is the reader's, not the plan's", () => {
  const TWICE: Commission = {
    ...COMMISSION,
    entries: [
      ENTRY,
      {
        ...ENTRY,
        id: "living-clear-chair",
        source: "the occupational therapist, report p. 2",
        reason: "a wheelchair turns in the room",
      },
    ],
  };
  const withList = async (commission: Commission, sealed: Commission, more: Partial<Asked> = {}) => {
    const request = await requestFrom(PLAN_A);
    return recheck({
      commission,
      seal: await seal(sealed),
      request,
      selection: await select(request, { source: LONG }),
      presented: { source: LONG },
      tools: TOOLS,
      rules: "default",
      ...more,
    });
  };

  it("keeps two entries of one name apart, and shows when one is taken out", async () => {
    const both = await withList(TWICE, TWICE);
    expect(statuses(both)).toEqual([
      ["living-clear", "met"],
      ["living-clear-chair", "met"],
    ]);
    expect(both.goal?.map((g) => [g.name, g.reason])).toEqual([
      ["Living room clear width", "the dining table and the way round it"],
      ["Living room clear width", "a wheelchair turns in the room"],
    ]);
    expect(both.next).toBe("continue");
    // One of the two removed: the verdict on the plan would be the same, so only the seal shows it.
    for (const kept of TWICE.entries) {
      const gone = TWICE.entries.find((e) => e !== kept)!;
      const r = await withList({ ...TWICE, entries: [kept] }, TWICE);
      expect(r).toMatchObject({ original: { rewritten: [`entry ${gone.id}`] }, goal: null, next: "stop" });
    }
    // The second written over the first under one id.
    const doubled = await withList({ ...TWICE, entries: [ENTRY, { ...TWICE.entries[1]!, id: ENTRY.id }] }, TWICE);
    expect(doubled.original).toEqual({
      rewritten: ["entry living-clear", "entry living-clear-chair", "an entry id stands twice"],
    });
  });

  it("shows every other change to the list: a word, a source, a reason, a basis, a trade-off, a question, the parent", async () => {
    const changes: [string, Commission][] = [
      ["entry living-clear", { ...COMMISSION, entries: [{ ...ENTRY, words: `${ENTRY.words} ` }] }],
      ["entry living-clear", { ...COMMISSION, entries: [{ ...ENTRY, source: "the agent" }] }],
      ["entry living-clear", { ...COMMISSION, entries: [{ ...ENTRY, reason: "" }] }],
      [
        "entry living-clear",
        { ...COMMISSION, entries: [{ ...ENTRY, measure: { ...ENTRY.measure!, basis: "centreline-width" } }] },
      ],
      [
        "trade-offs",
        {
          ...COMMISSION,
          tradeoffs: [
            { entry: ENTRY.id, by: "person", words: "3,400 will do.", to: { minMm: 3400 }, confirmedIn: "message m-9" },
          ],
        },
      ],
      ["open questions", { ...COMMISSION, open: [] }],
      ["parent", { ...COMMISSION, parent: { source: TURNED } }],
      ["rules", { ...COMMISSION, rules: "relaxed" }],
      ["tool", { ...COMMISSION, tool: "another" }],
    ];
    for (const [part, changed] of changes) {
      const r = await withList(changed, COMMISSION);
      expect(r.original).toEqual({ rewritten: [part] });
      expect([r.goal, r.next]).toEqual([null, "stop"]);
    }
    // The list given in is not written to: frozen all the way down, it reads the same after.
    const frozen = structuredClone(COMMISSION);
    const freeze = (x: unknown): void => {
      if (x && typeof x === "object") {
        Object.freeze(x);
        Object.values(x).forEach(freeze);
      }
    };
    freeze(frozen);
    expect((await withList(frozen, COMMISSION)).next).toBe("continue");
    expect(frozen).toEqual(COMMISSION);
  });

  it("keeps the figure before an accepted trade-off, and who confirmed it where", async () => {
    const short = swap(PLAN_SHORT, "keep min clear lounge 3600", "keep min clear lounge 3450");
    const traded: Commission = {
      ...COMMISSION,
      tradeoffs: [
        {
          entry: ENTRY.id,
          by: "person",
          words: "3,450 is fine if the study gets the bookcase wall.",
          to: { minMm: 3450 },
          confirmedIn: "message m-7",
        },
        { entry: ENTRY.id, by: "agent", words: "3,300 would also work.", to: { minMm: 3300 } },
      ],
    };
    const r = await withList(traded, traded, { presented: { source: short }, selection: undefined });
    expect(r.goal).toMatchObject([
      {
        status: "met",
        // The entry still says what was first said.
        words: ENTRY.words,
        mm: 3450,
        spareMm: 0,
        againstOriginalMm: -150,
        accepted: { wasMm: 3600, to: { minMm: 3450 }, confirmedIn: "message m-7" },
        notAccepted: [{ by: "agent", words: "3,300 would also work.", why: "an agent proposed it" }],
      },
    ]);
    expect(recheckText(r)).toContain(
      "0 mm against the minimum now; -150 mm against the minimum first given; was 3,600 mm, now 3,450 mm by a person in message m-7",
    );
    // The same words with no record of where they were confirmed change nothing.
    const loose = { ...traded, tradeoffs: [{ ...traded.tradeoffs[0]!, confirmedIn: undefined }] };
    const no = await withList(loose, loose, { presented: { source: short }, selection: undefined });
    expect(no.goal).toMatchObject([
      {
        status: "unmet",
        spareMm: -150,
        notAccepted: [{ by: "person", why: "nothing says where the person confirmed it" }],
      },
    ]);
    expect(no.goal?.[0]?.accepted).toBeUndefined();
    expect(no.next).toBe("stop");
  });

  it("says what was measured on which basis, what was missing, and what was not run", async () => {
    const list: Commission = {
      ...COMMISSION,
      entries: [
        ENTRY,
        {
          ...ENTRY,
          id: "study-clear",
          name: "Study clear width",
          measure: { basis: "shorter-clear-span", room: "study", label: "Study", minMm: 3000 },
        },
        {
          ...ENTRY,
          id: "study-area",
          name: "Study floor area",
          measure: { basis: "net-floor-area", room: "study", minMm: 12 },
        },
        {
          ...ENTRY,
          id: "hall-clear",
          name: "Hall clear width",
          measure: { basis: "shorter-clear-span", room: "hall", minMm: 1200 },
        },
        {
          id: "quiet",
          name: "A quiet study",
          words: "The study is quiet.",
          source: "the client, message m-2",
          reason: "calls",
        },
      ],
    };
    const r = await withList(list, list);
    expect(r.goal?.map((g) => [g.id, g.status, g.basis])).toEqual([
      ["living-clear", "met", "shorter-clear-span"],
      ["study-clear", "unmet", "shorter-clear-span"],
      ["study-area", "not-run", "net-floor-area"],
      ["hall-clear", "missing", "shorter-clear-span"],
      ["quiet", "missing", undefined],
    ]);
    expect(r).toMatchObject({ goalMet: false, next: "stop" });
    // A tool that cannot measure a clear span leaves the plan's own `keep`, which is not this reader's figure.
    const cannot: Tools = {
      ...TOOLS,
      check: async (source, ask) => ({
        ...(await TOOLS.check!(source, [])),
        readings: ask.map(() => ({ why: "no such measure", cannot: true as const })),
      }),
    };
    const kept = await withList(COMMISSION, COMMISSION, { tools: cannot });
    expect(kept.fresh?.conditions).toMatchObject([{ result: "met", mm: 3850, fromKeep: true }]);
    expect(kept.goal).toMatchObject([{ status: "not-run", why: "only the plan's own `keep` gave a figure" }]);
    expect(kept.goal?.[0]?.mm).toBeUndefined();
    // No tool to check with, or one that fails: not run, whatever the plan says of itself.
    const { check: _check, ...lacking } = TOOLS;
    const none = await withList(COMMISSION, COMMISSION, { tools: lacking });
    expect(none.goal).toMatchObject([{ status: "not-run", why: "this host has no tool for it" }]);
    const down = await withList(COMMISSION, COMMISSION, {
      tools: { ...TOOLS, check: async () => Promise.reject(new Error("down")) },
    });
    expect(down.goal).toMatchObject([{ status: "not-run" }]);
    expect([kept.next, none.next, down.next]).toEqual(["ask", "ask", "ask"]);
  });
});

group("side changes in one comparison", () => {
  it("a thicker wall under the same room name, another basis, and a door that narrows the way to another room", async () => {
    const list: Commission = {
      ...COMMISSION,
      entries: [
        ENTRY,
        {
          ...ENTRY,
          id: "study-area",
          name: "Study floor area",
          reason: "two desks and a bookcase",
          measure: { basis: "net-floor-area", room: "study", minMm: 12 },
        },
      ],
    };
    const thick = swap(LONG, "wall partition thickness 100", "wall partition thickness 300");
    const door = swap(LONG, "door id=d_entry at (5000,4200) width 900", "door id=d_entry at (5000,4200) width 700");
    const request = await requestFrom(PLAN_A);
    const base = {
      seal: await seal(list),
      request,
      selection: await select(request, { source: LONG }),
      tools: TOOLS,
      rules: "default",
    };
    const swapped = {
      ...list,
      entries: [ENTRY, { ...list.entries[1]!, measure: { ...list.entries[1]!.measure!, basis: "gross-floor-area" } }],
    };
    const all = [
      { name: "chosen", result: await recheck({ ...base, commission: list, presented: { source: LONG } }) },
      { name: "thicker partition", result: await recheck({ ...base, commission: list, presented: { source: thick } }) },
      {
        name: "area on another basis",
        result: await recheck({ ...base, commission: swapped, presented: { source: LONG } }),
      },
      { name: "narrower entrance", result: await recheck({ ...base, commission: list, presented: { source: door } }) },
    ];
    expect(compareRows(all)).toEqual([
      "chosen | living-clear met 250, study-area not-run | new: none | chosen: matches | ask",
      "thicker partition | living-clear met 150, study-area not-run | new: none | chosen: no | stop",
      "area on another basis | not measured | new: none | chosen: matches | stop",
      "narrower entrance | living-clear met 250, study-area not-run | new: W_PATH_TOO_NARROW | chosen: no | stop",
    ]);
    // The room is still called Living; 200 mm more wall took 100 mm of it.
    expect(core.describe(thick).rooms?.map((room) => room.label)).toEqual(
      core.describe(LONG).rooms?.map((room) => room.label),
    );
    expect(all[1]!.result.goal?.[0]).toMatchObject({ mm: 3750, spareMm: 150 });
    expect(all[2]!.result.original).toEqual({ rewritten: ["entry study-area"] });
    // The door is the living room's; the new warning is the study's.
    const added = all[3]!.result.fresh?.comparison;
    expect(added && !("why" in added) && added.added.map((f) => f.message.split(":")[0])).toEqual(["study"]);
  });
});

group("the shared wall of AF52, measured three ways", () => {
  it("agrees with the wall's own check and with the sum done by hand, at every position", async () => {
    const original: string = startingPlan();
    const entries: Entry[] = (["living", "study"] as const).map((room) => ({
      id: `${room}-clear`,
      name: `${room} clear span`,
      words: `The ${room} keeps at least ${wallRequest[room].minMm} mm between wall faces.`,
      source: "the request of shared-wall.mjs",
      reason: "the furniture it has to take",
      measure: {
        basis: "shorter-clear-span",
        room,
        label: room === "living" ? "Living" : "Study",
        minMm: wallRequest[room].minMm,
      },
    }));
    const commission: Commission = {
      entries,
      tradeoffs: [],
      open: [],
      parent: { source: original },
      rules: "default",
      tool: TOOLS.name,
    };
    const request = await requestFrom(original, "Move the wall.");
    const sealed = await seal(commission);
    let onCentrelinesOnly = 0;
    for (let x = 3900; x <= 4400; x += 50) {
      const draft: { source: string } = wallAt(original, x);
      const r = await recheck({
        commission,
        seal: sealed,
        request,
        selection: await select(request, draft),
        presented: draft,
        tools: TOOLS,
        rules: "default",
      });
      const hand = byHand(x, dimensions.width, dimensions.exterior, dimensions.partition, 3800, 3650);
      const row = wallCheck(original, { x, source: draft.source });
      expect(r.goal?.map((g) => g.mm)).toEqual([hand.living, hand.study]);
      expect(row.spans).toEqual({ living: hand.living, study: hand.study });
      expect(r.goalMet).toBe(hand.living >= 3800 && hand.study >= 3650);
      expect(r.goalMet).toBe(row.qualifies);
      // The same minimums read on centrelines pass where the faces do not: never credited here.
      if (hand.nominal && !r.goalMet) onCentrelinesOnly++;
    }
    expect(onCentrelinesOnly).toBeGreaterThan(0);
  }, 60_000);
});
