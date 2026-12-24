/**
 * A host that can only call tools (card AF32): it sees `tools/list` and `tools/call`, never a resource.
 *
 * Its client here refuses every other method, so what passes was done with tools alone: a plan created
 * from the starter, a trial edit taken back, the preview before a change, a brief checked, and the
 * version reported as the server knows it. `read_me` is the entry, so each claim it makes about a
 * missing tool or a missing figure is run rather than read.
 */
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resourcePaths } from "../scripts/resource-paths.mjs";
import { makeWorker } from "../src/app.js";
import { readMe } from "../src/server.js";
import { KEEP_SHORT, KEEP_SHORT_SOFT } from "./keep-short.js";

// As in worker.test.ts: Node 18 has no global `crypto`, which the SDK's transport calls.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");
const resources = Object.fromEntries(
  Object.entries(resourcePaths(read("packages/mcp/src/server.ts"))).map(([n, rel]) => [n, read(rel)]),
) as never;

const VERSION = "9.8.7-server";
const BUILD = "6.5.4-0badcafe";
const worker = makeWorker({ resources, viewerHtml: "", version: VERSION, renderVersion: BUILD });
const ORIGIN = "https://mcp.test";
const ctx = { waitUntil: () => {} };

let id = 0;
/** The tool-only client: any method but the two a tool-only host has is a failure of the test. */
async function rpc(method: "tools/list" | "tools/call", params: unknown = {}): Promise<Record<string, any>> {
  const res = await worker.fetch(
    new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    }),
    {},
    ctx,
  );
  const msg = (await res.json()) as Record<string, any>;
  expect(msg.error).toBeUndefined();
  return msg.result;
}
const text = async (name: string, args: unknown = {}): Promise<string> =>
  (await rpc("tools/call", { name, arguments: args })).content[0].text;
const call = async (name: string, args: unknown): Promise<Record<string, any>> => JSON.parse(await text(name, args));

/** The section of `read_me` for these hosts. */
const section = (page: string): string => {
  const from = page.indexOf("## With tools alone");
  expect(from).toBeGreaterThan(-1);
  return page.slice(from, page.indexOf("\n## ", from + 1));
};
/** The plan the `start` topic teaches, taken from the reply as a model would. */
const starter = async (): Promise<string> => {
  const { topics } = await call("reference", { topics: ["rules", "start"] });
  return /```arch\n([\s\S]*?)```/.exec(topics[1].text)![1]!;
};
const spans = (t: string): string[] => [...t.matchAll(/`([a-z_]+)`/g)].map((m) => m[1]!);

describe("a host that only calls tools", () => {
  it("is told to start at read_me, whose section names only tools and arguments that exist", async () => {
    const { tools } = await rpc("tools/list");
    const readme = tools.find((t: { name: string }) => t.name === "read_me");
    expect(readme.description).toMatch(/with tools alone/);
    expect(readme.description).toMatch(/Call it first/);
    const known = new Set<string>(tools.map((t: { name: string }) => t.name));
    for (const t of tools) for (const arg of Object.keys(t.inputSchema.properties ?? {})) known.add(arg);
    // Reply fields and statements of the language it also names.
    for (const field of ["source_hash", "keeps", "holds", "notes", "scope", "diagnostics"]) known.add(field);
    const named = spans(section(await text("read_me")));
    expect(named).toEqual(expect.arrayContaining(["reference", "validate", "impact", "edit", "describe"]));
    expect(named.filter((n) => !known.has(n))).toEqual([]);
  });

  it("creates a plan from the starter that passes the strict gate", async () => {
    const source = await starter();
    expect(await call("compile", { source })).toMatchObject({ ok: true });
    expect(await call("validate", { source, strict: true })).toMatchObject({ ok: true, next: null });
  });

  it("makes one width change, previews it, and takes it back", async () => {
    const source = await starter();
    const { source_hash } = await call("describe", { source });
    const ask = { source, expected_hash: source_hash, room: "living", set: "size.w=4300", old: "4000" };
    const edited = await call("edit", ask);
    expect(edited).toMatchObject({ ok: true, written: false, before_mm: 4000, after_mm: 4300 });

    // The preview of the same change, by `against`, on this plan with no `let`: same rows as edit's.
    const preview = await call("impact", { source: edited.source, against: source });
    expect(preview.changed).toEqual(edited.impact.changed);
    expect(await call("validate", { source: edited.source, strict: true })).toMatchObject({ ok: true });

    // A lock on a room that must follow is refused, with no new text.
    const locked = await call("edit", { ...ask, lock: ["bedroom"] });
    expect(locked).toMatchObject({ ok: false, reason: "lock-changed" });
    expect(locked).not.toHaveProperty("source");

    // Taking it back is using the old text: its hash is still the one the server gives it.
    expect((await call("validate", { source, strict: true })).source_hash).toBe(source_hash);
    // The old hash no longer names the edited text, so a stale request is refused.
    expect(await call("edit", { ...ask, source: edited.source })).toMatchObject({ ok: false, reason: "changed-draft" });
  });

  it("the intent read_me shows is one validate takes and measures", async () => {
    const shown = /as `intent`, for example `([^`]+)`/.exec(section(await text("read_me")))![1]!;
    const checked = await call("validate", { source: await starter(), intent: JSON.parse(shown) });
    expect(checked).not.toHaveProperty("intentErrors");
    expect(checked.intent.total).toBeGreaterThan(1);
    expect(checked.intent).toHaveProperty("scope.unmeasured");
    // `validate`'s own description shows one too: the npm server has no read_me.
    const { tools } = await rpc("tools/list");
    const { description } = tools.find((t: { name: string }) => t.name === "validate");
    const brief = /a brief, such as (\{.*?\}\] \})/.exec(description)![1]!;
    const short = await call("validate", { source: await starter(), intent: JSON.parse(brief) });
    expect(short).not.toHaveProperty("intentErrors");
    expect(short.intent.total).toBeGreaterThan(1);
    const unknown = await call("validate", { source: await starter(), intent: { nope: 1 } });
    expect(unknown.intentErrors.join()).toContain("nope");
  });

  it("reads one room as read_me says, and gets the rest from the call it names (AF33)", async () => {
    const page = section(await text("read_me"));
    expect(page).toMatch(/`describe` with its id as `room`/);
    const source = await starter();
    const whole = await call("describe", { source });
    const one = await call("describe", { source, room: "bedroom" });
    expect(one.rooms).toEqual(whole.rooms.filter((r: { id: string }) => r.id === "bedroom"));
    expect(one.scope.omitted.rooms).toBe(whole.rooms.length - 1);
    expect(one.scope.more).toContain("without `room`");
    const field = await call("describe", { source, select: "totals" });
    expect(field.totals).toEqual(whole.totals);
    expect(field).not.toHaveProperty("rooms");
    // "a wrong name is answered with the list"
    const wrong = await call("describe", { source, select: "nope" });
    expect(wrong).toMatchObject({ ok: false, error_kind: "arguments" });
    expect(wrong.error).toContain("circulation");
  });

  it("the plan itself answers which measure was agreed, before anyone is asked", async () => {
    const { keeps } = await call("describe", { source: KEEP_SHORT });
    expect(JSON.stringify(keeps)).toContain("clear");
    expect(section(await text("read_me"))).toMatch(/before you ask, and do not ask again/);
  });

  it("lint alone proves neither a keep nor a brief, as read_me says for a list without the other tools", async () => {
    for (const source of [KEEP_SHORT, KEEP_SHORT_SOFT]) {
      expect(await call("lint", { source })).toMatchObject({ ok: true, diagnostics: [] });
      const { keeps } = await call("describe", { source });
      expect(keeps.map((k: { holds: boolean }) => k.holds)).toEqual([false]);
    }
    expect(section(await text("read_me"))).toMatch(/With `lint` alone, do not say that the plan compiles, holds/);
  });

  it("reports the versions the build gave this server, on the tool and the root page, and unknown without them", async () => {
    const versionLine = (t: string) => t.split("\n").find((l) => l.startsWith("- Version:"));
    const line = versionLine(await text("read_me"));
    expect(line).toContain(`server ${VERSION}, compiler build ${BUILD} `);
    const root = await (await worker.fetch(new Request(`${ORIGIN}/`), {}, ctx)).text();
    expect(versionLine(root)).toBe(line);
    // Not the working tree's or npm's number, which this server does not know.
    expect(line).not.toContain(JSON.parse(read("package.json")).version);
    for (const none of [undefined, {}, { version: "", renderVersion: "" }])
      expect(versionLine(readMe(ORIGIN, none))).toContain("server unknown, compiler build unknown ");
  });
});
