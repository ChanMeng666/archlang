/**
 * The readers behind `hostile-inputs-1.test.ts` and `hostile-inputs-2.test.ts`: every MCP tool parameter over the hostile-input table (card RM9.580; the table and the laws are
 * the core's: `test/tables/hostile-inputs.ts`, `test/helpers/hostile-laws.ts`).
 *
 * Tools and parameters are read from the server (`listTools`), never listed: a tool that takes a
 * `source` is run, each of its other parameters becomes a reader, and a parameter that is a choice
 * becomes one reader per value. A new parameter with no value in {@link VALUES} fails the suite,
 * and so does a free-text one that copies itself onto every element.
 */
import { createHash } from "node:crypto";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { resolvePlan } from "../../../src/index.js";
import type { Reader } from "../../../test/helpers/hostile-laws.js";
import { connect } from "./helpers.js";

const sha256 = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");
const firstRoom = (source: string): string => {
  const r = resolvePlan(source);
  return (r.levels[0]?.ir ?? r.ir)?.elements.find((e) => e.kind === "room")?.id ?? "a";
};

/** The value for a parameter that is no choice, by `tool.param` or by `param`. `text` marks free text. */
const VALUES: Readonly<Record<string, { value: (source: string) => unknown; text?: true }>> = {
  level: { value: () => 1 },
  width: { value: () => 800 },
  at: { value: (s) => Math.floor(s.length / 2) },
  room: { value: firstRoom, text: true },
  select: { value: () => "rooms,doors,access", text: true },
  profile: { value: () => "accessibility-advisory", text: true },
  taste: { value: () => "generic", text: true },
  graph: { value: (s) => ({ [firstRoom(s)]: [] }) },
  intent: { value: () => ({ roomsInclude: [{ concept: "bedroom" }] }) },
  brief: { value: () => ({ roomsInclude: [{ concept: "bedroom" }] }) },
  against: { value: (s) => s },
  set: { value: () => "w=3100", text: true },
  "edit.set": { value: () => "size.w=3100", text: true },
  lock: { value: (s) => [firstRoom(s)] },
  expected_hash: { value: sha256, text: true },
  old: { value: () => "3000", text: true },
  via: { value: () => "w", text: true },
};

/** Parameters that are not run, with the reason. */
const NOT_RUN: Readonly<Record<string, string>> = {
  "compile.plan_json":
    "replaces the source: the input is then Plan JSON, not a plan (the core's `planFromJson` row reads the same plan through it)",
  "compile.format=png": "the PNG backend is an optional dependency",
};

/** What a tool refuses to run without, beside the parameter under test. */
const NEEDS: Readonly<Record<string, (source: string) => Record<string, unknown>>> = {
  edit: (s) => ({ expected_hash: sha256(s), room: firstRoom(s), set: "size.w=3100", old: "3000" }),
  complete: (s) => ({ at: Math.floor(s.length / 2) }),
  score: () => ({ brief: { roomsInclude: [{ concept: "bedroom" }] } }),
  impact: (s) => ({ against: s }),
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

/** A tool's reply as data: each text block parsed when it is JSON. */
async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: { type: string; text?: string }[];
  };
  return {
    isError: r.isError === true,
    content: (r.content ?? []).map((c) => {
      if (c.type !== "text" || c.text === undefined) return { type: c.type };
      try {
        return JSON.parse(c.text) as unknown;
      } catch {
        return c.text;
      }
    }),
  };
}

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
          readers[`mcp ${key}=${c}`] = (s) => callTool(t.name, { ...base(s, param), [param]: schema.items ? [c] : c });
      }
    } else if (schema.type === "boolean")
      readers[`mcp ${key}`] = (s) => callTool(t.name, { ...base(s, param), [param]: true });
    else {
      const v = VALUES[key] ?? VALUES[param];
      if (!v) {
        noValue.push(key);
        continue;
      }
      readers[`mcp ${key}`] = (s) => callTool(t.name, { ...base(s, param), [param]: v.value(s) });
      if (v.text) withText[`mcp ${key}`] = (s, text) => callTool(t.name, { ...base(s, param), [param]: text });
    }
  }
}

/** Every `of`-th reader from `part`, with the long-argument calls that belong to them. */
export function part(index: number, of: number): { readers: Record<string, Reader>; withText: typeof withText } {
  const mine = Object.fromEntries(Object.entries(readers).filter((_, i) => i % of === index));
  return { readers: mine, withText: Object.fromEntries(Object.entries(withText).filter(([k]) => k in mine)) };
}
