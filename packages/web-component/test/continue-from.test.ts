import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe as group, expect, it } from "vitest";
import { compile, describe as facts, lint } from "@chanmeng666/archlang";
import { renderPlan } from "../src/arch-plan.js";
import {
  type EditRequest,
  Handoff,
  type HandoffOptions,
  type Policy,
  type Recall,
  type Reply,
  type Saved,
  type VersionRef,
  archBlocks,
  requestText,
} from "../examples/streamdown/src/continue-from";
import {
  BRIEF,
  INSTRUCTION,
  PLAN_A,
  PLAN_A_TURNED,
  PLAN_B,
  REPLY_A,
  REPLY_B,
  REPLY_TURNED,
  scriptedAnswer,
} from "../examples/streamdown/src/two-desks.mjs";

// Node 18 has no global `crypto`, which every browser has; give it Node's.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

// "Use this version" in the streamed-reply example (card EMB.10).

const chat = (replies: Reply[], more: Partial<HandoffOptions> = {}) => {
  const h = new Handoff({ conversation: "c1", compiler: "1.74.1", brief: BRIEF, ...more });
  for (const r of replies) h.receive(r);
  return h;
};
const ref = async (h: Handoff, r: Reply): Promise<VersionRef> => {
  const got = await h.refOf(r.id, archBlocks(r.text)[0] ?? "");
  if (!got) throw new Error(`no plan in ${r.id}`);
  return got;
};
const pick = async (h: Handoff, r: Reply) => h.choose(await ref(h, r));
const chosen = (h: Handoff) => h.saved.choice?.ref.message ?? null;
const request = async (h: Handoff, words = INSTRUCTION): Promise<EditRequest> => {
  const got = await h.prepare(words);
  if (!got.ok) throw new Error(got.ask);
  return got.request;
};
/** What a page load does: the saved record goes through JSON, the replies come from the host again. */
const reload = (h: Handoff, replies: Reply[], more: Partial<HandoffOptions> = {}) =>
  chat(replies, { saved: JSON.parse(JSON.stringify(h.saved)), ...more });
const asReply = (id: string, source: string, revision = 1): Reply => ({
  id,
  revision,
  text: `Words.\n\n\`\`\`arch\n${source}\`\`\`\n`,
});

group("choosing the plan the next edit starts from", () => {
  it("select: B is looked at, A is chosen, and the edit starts from A's exact source and brief", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await ref(h, REPLY_B); // showing B asks for its reference
    expect(chosen(h)).toBeNull();
    expect(await h.prepare(INSTRUCTION)).toEqual({ ok: false, ask: "nothing-chosen" });
    await pick(h, REPLY_A);
    const r = await request(h);
    expect(r.source).toBe(PLAN_A);
    expect(r.parent.message).toBe("reply-1");
    expect(r.by).toEqual({ kind: "person" });
    expect(r.brief).toEqual(BRIEF);
  });

  it("a reply that now needs imported files cannot stand in for the chosen plan", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    expect((await renderPlan(PLAN_A)).ok).toBe(true);
    // A reply carries only its own source. Even a valid plan loses its libraries here.
    const source = readFileSync(new URL("../../../examples/imports.arch", import.meta.url), "utf8");
    const changed = asReply(REPLY_A.id, source, REPLY_A.revision);
    const [block] = archBlocks(changed.text);
    expect(block).toBe(source);
    expect(await renderPlan(block!)).toMatchObject({
      ok: false,
      problems: expect.arrayContaining([expect.stringMatching(/^E_IMPORT_NOT_FOUND /)]),
    });
    const reopened = reload(h, [changed, REPLY_B]);
    expect(await reopened.recallChosen()).toEqual({ ask: "source-changed" });
    expect(await reopened.prepare(INSTRUCTION)).toEqual({ ok: false, ask: "source-changed" });
  });

  it("cancel: nothing is chosen afterwards, and no other version takes the place", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    h.handOver(await request(h));
    h.cancel();
    expect(h.saved).toMatchObject({ choice: null, pending: null, round: 1 });
    expect(await h.prepare(INSTRUCTION)).toEqual({ ok: false, ask: "nothing-chosen" });
    expect(chosen(reload(h, [REPLY_A, REPLY_B]))).toBeNull();
  });

  it("confirm twice: one request, and its answer moves on by one round however often it arrives", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const first = await request(h);
    expect(h.handOver(first)).toBe("first");
    await pick(h, REPLY_A);
    const second = await request(h);
    expect(second).toEqual(first);
    expect(h.handOver(second)).toBe("again");
    const answer = scriptedAnswer(first);
    h.receive(answer);
    h.receive(answer);
    h.receive({ ...answer, id: "a-retry" });
    expect(h.saved).toMatchObject({ round: 2, choice: null, pending: null });
    // A request of the last round cannot be handed over in this one.
    expect(h.handOver(first)).toBe("moved-on");
  });

  it("reload: the same version, source and request; the saved record holds no plan and no brief", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const before = await request(h);
    h.handOver(before);
    const kept = JSON.stringify(h.saved);
    for (const line of [...PLAN_A.split("\n"), ...BRIEF.confirmed, ...BRIEF.open, INSTRUCTION])
      if (line.trim().length > 3) expect(kept).not.toContain(line.trim());
    const again = reload(h, [REPLY_A, REPLY_B]);
    expect(await request(again)).toEqual(before);
    expect(again.handOver(before)).toBe("again");
    again.receive(scriptedAnswer(before));
    expect(again.saved.round).toBe(2);
  });

  it("late B: a reply that arrives after the choice changes nothing, also while the edit is in flight", async () => {
    const h = chat([REPLY_A]);
    await pick(h, REPLY_A);
    const r = await request(h);
    h.receive(REPLY_B);
    expect(await request(h)).toEqual(r);
    h.handOver(r);
    h.receive({ ...REPLY_TURNED, answers: "some-other-request" });
    expect(h.saved).toMatchObject({ round: 1, pending: r.id });
    expect(chosen(h)).toBe("reply-1");
  });

  it("an answer to an edit the person moved away from does not undo the newer choice", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const old = await request(h);
    h.handOver(old);
    await pick(h, REPLY_B);
    h.receive(scriptedAnswer(old));
    expect(h.saved.round).toBe(1);
    expect((await request(h)).source).toBe(PLAN_B);
  });

  it("reconnect: the replies come again, in another order, and the choice stays", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const before = JSON.stringify(h.saved);
    for (const r of [REPLY_B, REPLY_A, REPLY_TURNED, REPLY_B]) h.receive(r);
    expect(JSON.stringify(h.saved)).toBe(before);
    expect((await request(h)).source).toBe(PLAN_A);
  });

  it("source gone: the host's store is asked first, and without it the answer is a question", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const ask = async (recall?: Recall) => {
      const got = await reload(h, [REPLY_B], { recall }).prepare(INSTRUCTION);
      return got.ok ? got.request.source : got.ask;
    };
    expect(await ask(async () => REPLY_A)).toBe(PLAN_A);
    expect(await ask()).toBe("source-missing");
    expect(await ask(async () => "missing")).toBe("source-missing");
    expect(await ask(async () => "denied")).toBe("source-denied");
    expect(await ask(() => Promise.reject(new Error("offline")))).toBe("source-missing");
    // The store answers with something else: refused, never used.
    expect(await ask(async () => REPLY_B)).toBe("source-missing");
    expect(await ask(async () => asReply("reply-1", PLAN_A_TURNED))).toBe("source-changed");
  });

  it("a regenerated reply is another version: the chosen revision is still the one that is edited", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const newer = asReply("reply-1", PLAN_A_TURNED, 2);
    h.receive(newer);
    expect((await request(h)).source).toBe(PLAN_A);
    // After a reload the host holds only the new revision, and that is not what was chosen.
    expect(await reload(h, [newer]).prepare(INSTRUCTION)).toEqual({ ok: false, ask: "source-missing" });
  });

  it("another conversation's record, or a damaged one, chooses nothing", async () => {
    const h = chat([REPLY_A]);
    await pick(h, REPLY_A);
    expect(chosen(reload(h, [REPLY_A], { conversation: "c2" }))).toBeNull();
    const ok = JSON.parse(JSON.stringify(h.saved)) as Saved;
    // Without a choice in it too: that conversation's round and cancellation are not this one's.
    h.cancel();
    expect(reload(h, [REPLY_A], { conversation: "c2" }).saved).toMatchObject({ conversation: "c2", settled: false });
    const damaged: unknown[] = [null, 7, "x", {}, { ...ok, v: 2 }, { ...ok, round: "1" }, { ...ok, choice: {} }];
    damaged.push({ ...ok, choice: { ref: { ...ok.choice?.ref, conversation: "c2" }, by: { kind: "person" } } });
    for (const saved of damaged) expect(chosen(chat([REPLY_A], { saved }))).toBeNull();
    expect(chosen(chat([REPLY_A], { saved: ok }))).toBe("reply-1");
  });

  it("a choice made while the source was being read stops the older request", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await pick(h, REPLY_A);
    const b = await ref(h, REPLY_B);
    const slow = h.prepare(INSTRUCTION);
    h.choose(b);
    expect(await slow).toEqual({ ok: false, ask: "moved-on" });
  });

  it("a request the host refused can be sent again, from the same version", async () => {
    const h = chat([REPLY_A]);
    await pick(h, REPLY_A);
    const r = await request(h);
    h.handOver(r);
    h.notTaken(r);
    expect(chosen(h)).toBe("reply-1");
    expect(h.handOver(r)).toBe("first");
  });
});

group("a policy that may choose", () => {
  const policy = (more: Partial<Policy["scope"]> = {}, accepts = (s: string) => s === PLAN_B): Policy => ({
    id: "widest-study",
    grantedBy: "the person, in this conversation",
    rule: "take the plan with the wider study",
    scope: { conversation: "c1", round: 1, messages: ["reply-1", "reply-2"], ...more },
    accepts,
  });

  it("a saved policy choice that lost its id, grantor, rule or scope chooses nothing", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    await h.applyPolicy(policy());
    const { choice } = h.saved;
    const reopened = (by: unknown) => chat([REPLY_A, REPLY_B], { saved: { ...h.saved, choice: { ...choice, by } } });
    expect(chosen(reopened(choice?.by))).toBe("reply-2");
    for (const lost of ["id", "grantedBy", "rule", "scope"])
      for (const value of [undefined, 7, ""]) {
        const again = reopened({ ...choice?.by, [lost]: value });
        expect(chosen(again), `${lost} ${value}`).toBeNull();
        expect(await again.prepare(INSTRUCTION)).toEqual({ ok: false, ask: "nothing-chosen" });
      }
    for (const scope of [{}, { ...policy().scope, round: "1" }, { ...policy().scope, messages: [7] }])
      expect(chosen(reopened({ ...choice?.by, scope }))).toBeNull();
  });

  it("chooses inside its scope and records who allowed it, the rule and the scope, across a reload", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    expect((await h.applyPolicy(policy())).ok).toBe(true);
    const r = await request(reload(h, [REPLY_A, REPLY_B]));
    expect(r.source).toBe(PLAN_B);
    const { id, grantedBy, rule, scope } = policy();
    expect(r.by).toEqual({ kind: "policy", id, grantedBy, rule, scope });
    expect(requestText(r)).toContain("chosen by policy widest-study (take the plan with the wider study;");
  });

  it("chooses nothing outside its conversation, round or replies, and nothing when two or none fit", async () => {
    const h = chat([REPLY_A, REPLY_B, REPLY_TURNED]);
    const why = async (p: Policy) => {
      const got = await h.applyPolicy(p);
      return got.ok ? "chose" : got.why;
    };
    expect(await why(policy({ conversation: "c2" }))).toBe("out-of-scope");
    expect(await why(policy({ round: 2 }))).toBe("out-of-scope");
    expect(await why(policy({ messages: [] }))).toBe("out-of-scope");
    expect(await why(policy({ messages: ["reply-1", "never-arrived"] }))).toBe("out-of-scope");
    // The accepted plan exists, but in a reply the scope does not name.
    expect(await why(policy({}, (s) => s === PLAN_A_TURNED))).toBe("no-single-match");
    expect(await why(policy({}, () => true))).toBe("no-single-match");
    expect(h.saved.choice).toBeNull();
  });

  it("never replaces a person's choice or cancellation, also one made while it was deciding", async () => {
    const h = chat([REPLY_A, REPLY_B]);
    const a = await ref(h, REPLY_A);
    const deciding = h.applyPolicy(policy());
    h.choose(a);
    expect(await deciding).toEqual({ ok: false, why: "settled" });
    expect(chosen(h)).toBe("reply-1");
    h.cancel();
    expect(await reload(h, [REPLY_A, REPLY_B]).applyPolicy(policy())).toEqual({ ok: false, why: "settled" });
  });
});

group("the plans themselves", () => {
  const read = (source: string) => {
    const f = facts(source);
    return {
      codes: [...f.diagnostics, ...lint(source)].map((d) => d.code),
      study: f.rooms.find((r) => r.id === "study")?.bbox?.w,
      furniture: f.furniture,
    };
  };

  it("the edit changes the desk by the door and nothing else, from A as from B", async () => {
    for (const [reply, plan] of [
      [REPLY_A, PLAN_A],
      [REPLY_B, PLAN_B],
    ] as const) {
      const h = chat([REPLY_A, REPLY_B, REPLY_TURNED]);
      await pick(h, reply);
      const child = archBlocks(scriptedAnswer(await request(h)).text)[0] ?? "";
      expect(child.split("\n").filter((l, i) => l !== plan.split("\n")[i])).toEqual([
        expect.stringMatching(/id=desk_near_door .*1600/),
      ]);
      expect(read(child).codes).toEqual([]);
      expect(read(child).study).toBe(read(plan).study);
      expect(compile(child).diagnostics).toEqual([]);
    }
  });

  it("two plans that both meet the brief: the chosen armchair direction survives, whatever the order", async () => {
    expect(read(PLAN_A).codes).toEqual([]);
    expect(read(PLAN_A_TURNED).codes).toEqual([]);
    expect(read(PLAN_A_TURNED).furniture).not.toEqual(read(PLAN_A).furniture);
    for (const order of [
      [REPLY_A, REPLY_TURNED],
      [REPLY_TURNED, REPLY_A],
    ])
      for (const want of order) {
        let h = chat(order);
        await pick(h, want);
        h.cancel();
        await pick(h, want);
        await pick(h, want);
        h = reload(h, [...order].reverse());
        const r = await request(h);
        expect(archBlocks(want.text)).toEqual([r.source]);
        h.handOver(r);
        const answer = scriptedAnswer(r);
        h.receive(answer);
        h.receive(answer);
        expect(h.saved.round).toBe(2);
        const turned = (s: string) => /armchair .* rotate 180/.test(s);
        expect(turned(archBlocks(answer.text)[0] ?? "")).toBe(want === REPLY_TURNED);
      }
  });

  it("4,300 to 3,950 to 4,100 mm: each round compares with its own parent, not with the first plan", async () => {
    const at = (x: number) => PLAN_A.replace("let wall_x = 3000", `let wall_x = ${x}`).replace(/\n {2}keep min.*/, "");
    const h = chat([asReply("m0", at(4300))]);
    const moves: number[] = [];
    let latest = asReply("m0", at(4300));
    for (const x of [3950, 4100]) {
      await pick(h, latest);
      const r = await request(h, `Put the partition's centreline at ${x} mm.`);
      h.handOver(r);
      latest = { ...asReply(`m${x}`, at(x)), answers: r.id };
      h.receive(latest);
      moves.push((read(at(x)).study ?? Number.NaN) - (read(r.source).study ?? Number.NaN));
    }
    expect(moves).toEqual([-350, 150]);
    expect(h.saved.round).toBe(3);
  });
});

group("the request to copy, and the blocks of a reply", () => {
  it("carries the change, the brief, what is unknown, the version and the source as it was", async () => {
    const h = chat([{ ...REPLY_A, options: { level: 0, theme: "blueprint" } }]);
    await pick(h, REPLY_A);
    const r = await request(h);
    const text = requestText(r);
    for (const part of [
      INSTRUCTION,
      ...BRIEF.confirmed,
      ...BRIEF.open,
      r.parent.sourceHash,
      "level 0, theme blueprint",
    ])
      expect(text).toContain(part);
    expect(archBlocks(text)).toEqual([PLAN_A]);
  });

  it("a source with backticks in a comment still comes back whole", async () => {
    const source = PLAN_A.replace("# The", "# ``` The");
    const reply = { ...REPLY_A, text: `\`\`\`\`arch\n${source}\`\`\`\`\n` };
    const h = chat([reply]);
    await pick(h, reply);
    expect(archBlocks(requestText(await request(h)))).toEqual([source]);
  });

  it("only complete, drawn arch blocks count; CRLF is matched and its bytes kept", async () => {
    expect(archBlocks("```arch\nplan")).toEqual([]);
    expect(archBlocks("```arch static\nx\n```\n```ts\ny\n```\n```arch\nz\n```")).toEqual(["z\n"]);
    const crlf = asReply("reply-1", PLAN_A.replaceAll("\n", "\r\n"));
    const h = chat([{ ...crlf, text: crlf.text.replace("```arch\n", "```arch\r\n") }]);
    const got = await h.refOf("reply-1", PLAN_A);
    if (!got) throw new Error("not matched");
    h.choose(got);
    expect((await request(h)).source).toBe(PLAN_A.replaceAll("\n", "\r\n"));
    expect(await h.refOf("reply-1", PLAN_B)).toBeUndefined();
  });
});
