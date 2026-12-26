/**
 * The readers behind `hostile-inputs-1.test.ts` to `hostile-inputs-3.test.ts`: every MCP tool parameter over the hostile-input table (card RM9.580; the table and the laws are
 * the core's: `test/tables/hostile-inputs.ts`, `test/helpers/hostile-laws.ts`).
 *
 * Tools and parameters are read from the server (`listTools`), never listed: a tool that takes a
 * `source` is run, each of its other parameters becomes a reader, and a parameter that is a choice
 * becomes one reader per value. A new parameter with no value in {@link VALUES} fails the suite,
 * and so does a free-text one that copies itself onto every element.
 */
import { sha256 } from "../../../test/helpers/digest.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { type ImpactReport, resolvePlan } from "../../../src/index.js";
import type { Reader } from "../../../test/helpers/hostile-laws.js";
import { substantial } from "../../../test/helpers/hostile-laws.js";
import { BACKENDS, firstLet } from "../../../test/tables/hostile-subjects.js";
import { connect } from "./helpers.js";

const firstRoom = (source: string): string => {
  const r = resolvePlan(source);
  return (r.levels[0]?.ir ?? r.ir)?.elements.find((e) => e.kind === "room")?.id ?? "a";
};

const lastRoom = (source: string): string => {
  const r = resolvePlan(source);
  return (r.levels[0]?.ir ?? r.ir)?.elements.filter((e) => e.kind === "room").at(-1)?.id ?? "a";
};

/** The value for a parameter that is no choice, by `tool.param` or by `param`. `text` marks free text. */
const VALUES: Readonly<Record<string, { value: (source: string) => unknown; text?: true }>> = {
  level: { value: () => 1 },
  width: { value: () => 400 },
  at: { value: (s) => Math.floor(s.length / 2) },
  room: { value: firstRoom, text: true },
  select: { value: () => "rooms,doors,access", text: true },
  profile: { value: () => "accessibility-advisory", text: true },
  taste: { value: () => "generic", text: true },
  graph: { value: (s) => ({ [firstRoom(s)]: [] }) },
  intent: { value: () => ({ roomsInclude: [{ concept: "bedroom" }] }) },
  brief: { value: () => ({ roomsInclude: [{ concept: "bedroom" }] }) },
  against: { value: (s) => s },
  // The plan's own first `let`: an override of a name the plan does not write is refused.
  set: { value: (s) => `${firstLet(s)}=3100`, text: true },
  "edit.set": { value: () => "size.w=3100", text: true },
  // A room other than the one the edit changes: a lock on the edited room refuses every edit.
  lock: { value: (s) => [lastRoom(s)] },
  expected_hash: { value: sha256, text: true },
  old: { value: () => "3000", text: true },
  via: { value: () => "w", text: true },
  acc_id_prefix: { value: () => "p1-", text: true },
};

/** Parameters that are not run, with the reason. */
const NOT_RUN: Readonly<Record<string, string>> = {
  "compile.plan_json":
    "replaces the source: the input is then Plan JSON, not a plan (the core's `planFromJson` row reads the same plan through it)",
  ...(BACKENDS.png
    ? {}
    : { "compile.format=png": "the PNG backend's optional dependency (`@resvg/resvg-js`) is not installed here" }),
};

/** What a tool refuses to run without, beside the parameter under test. */
const NEEDS: Readonly<Record<string, (source: string) => Record<string, unknown>>> = {
  edit: (s) => ({ expected_hash: sha256(s), room: firstRoom(s), set: "size.w=3100", old: "3000" }),
  complete: (s) => ({ at: Math.floor(s.length / 2) }),
  score: () => ({ brief: { roomsInclude: [{ concept: "bedroom" }] } }),
  impact: (s) => ({ against: s }),
};
/** What a choice needs beside it. A PNG is drawn 400 pixels wide: the default size of a 70 m plan is a raster no machine holds (card RM9.590). */
const BESIDE: Readonly<Record<string, Record<string, unknown>>> = {
  "compile.format=png": { width: 400 },
  // Refused without it: the prefix is of the ids only an accessible drawing has.
  "compile.acc_id_prefix": { accessible: true },
  // `width` is the PNG's: it is refused beside any other format.
  ...(BACKENDS.png ? { "compile.width": { format: "png" } } : {}),
};
/** `impact` takes `set` or `against`, never both. */
const INSTEAD: Readonly<Record<string, readonly string[]>> = { "impact.set": ["against"] };

interface Schema {
  properties?: Record<string, { type?: string; enum?: string[]; items?: { enum?: string[] } }>;
}

const client: Client = await connect();
export const readers: Record<string, Reader> = {};
export const withText: Record<string, (source: string, text: string) => unknown> = {};
export const notRun: string[] = [];
export const noValue: string[] = [];
/** How many tools the server lists. */
export let tools = 0;

/**
 * A tool's reply as data: each text block parsed when it is JSON. A reply of `error_kind:
 * "internal"` is thrown: the server turns an exception inside a tool into that reply
 * (`guarded`, `src/tools.ts`), and read as data it would pass the "never throws" law as one more
 * refusal.
 */
export async function readTool(from: Client, name: string, args: Record<string, unknown>): Promise<unknown> {
  const r = (await from.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: { type: string; text?: string; data?: string }[];
  };
  const content = (r.content ?? []).map((c) => {
    // An image comes as base64: its bytes are what is compared (`plain` hashes all of them).
    if (c.type === "image" && c.data !== undefined)
      return { type: c.type, image: new Uint8Array(Buffer.from(c.data, "base64")) };
    if (c.type !== "text" || c.text === undefined) return { type: c.type };
    try {
      return JSON.parse(c.text) as unknown;
    } catch {
      return c.text;
    }
  });
  for (const c of content) {
    const reply = c as { error_kind?: unknown; error?: unknown } | null;
    if (reply && typeof reply === "object" && reply.error_kind === "internal")
      throw new Error(`the ${name} tool failed inside: ${String(reply.error)}`);
  }
  return { isError: r.isError === true, content };
}
const callTool = (name: string, args: Record<string, unknown>): Promise<unknown> => readTool(client, name, args);

/** A completed impact comparison answers the question even when its lock fails. */
export const mcpFruitful = (v: unknown): boolean => {
  const r = v as { isError?: boolean; content?: unknown[] };
  return (
    r.isError !== true &&
    (r.content ?? []).every((c) => {
      const reply = c as (Partial<ImpactReport> & { error_kind?: unknown }) | null;
      if (reply?.ok !== false) return true;
      return (
        reply.error_kind === undefined &&
        Array.isArray(reply.changed) &&
        reply.lock?.checked === true &&
        reply.lock.ok === false
      );
    }) &&
    substantial(r.content)
  );
};

/** Readers that answer no row of the table with a result (`SuiteOptions.barren`), each with the reason. */
export const BARREN: Readonly<Record<string, string>> = BACKENDS.png
  ? {}
  : { "mcp compile.width": "the width of a PNG, and the PNG backend's optional dependency is not installed here" };

// The readers have to exist when a suite is defined, so the server is asked at load.
for (const t of (await client.listTools()).tools) {
  tools++;
  const props = (t.inputSchema as Schema).properties ?? {};
  if (!("source" in props)) {
    notRun.push(`${t.name}: takes no source`);
    continue;
  }
  const base = (s: string, param: string): Record<string, unknown> => {
    const args: Record<string, unknown> = { source: s, ...(NEEDS[t.name]?.(s) ?? {}) };
    for (const drop of INSTEAD[`${t.name}.${param}`] ?? []) delete args[drop];
    return args;
  };
  readers[`mcp ${t.name}`] = (s) => callTool(t.name, base(s, "source"));
  for (const [param, schema] of Object.entries(props)) {
    if (param === "source") continue;
    const key = `${t.name}.${param}`;
    if (NOT_RUN[key]) {
      notRun.push(`${key}: ${NOT_RUN[key]}`);
      continue;
    }
    const choices = schema.enum ?? schema.items?.enum;
    if (choices) {
      for (const c of choices) {
        if (NOT_RUN[`${key}=${c}`]) notRun.push(`${key}=${c}: ${NOT_RUN[`${key}=${c}`]}`);
        else
          readers[`mcp ${key}=${c}`] = (s) =>
            callTool(t.name, { ...base(s, param), ...(BESIDE[`${key}=${c}`] ?? {}), [param]: schema.items ? [c] : c });
      }
    } else if (schema.type === "boolean")
      readers[`mcp ${key}`] = (s) => callTool(t.name, { ...base(s, param), [param]: true });
    else {
      const v = VALUES[key] ?? VALUES[param];
      if (!v) {
        noValue.push(key);
        continue;
      }
      readers[`mcp ${key}`] = (s) =>
        callTool(t.name, { ...base(s, param), ...(BESIDE[key] ?? {}), [param]: v.value(s) });
      if (v.text) withText[`mcp ${key}`] = (s, text) => callTool(t.name, { ...base(s, param), [param]: text });
    }
  }
}

/** Every `of`-th reader from `part`, with the long-argument calls that belong to them. */
export function part(index: number, of: number): { readers: Record<string, Reader>; withText: typeof withText } {
  const mine = Object.fromEntries(Object.entries(readers).filter((_, i) => i % of === index));
  return { readers: mine, withText: Object.fromEntries(Object.entries(withText).filter(([k]) => k in mine)) };
}
