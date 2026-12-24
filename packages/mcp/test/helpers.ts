/**
 * Shared test harness for the MCP shim's suites.
 *
 * The server is exercised the way a real host does — over the SDK's in-process
 * `InMemoryTransport` linked pair — never by calling the handler functions
 * directly. That is deliberate: the thing under test is the *wiring* (tool
 * registration, zod input schemas, the text-content projection), not the core
 * functions, which have their own suites at the repo root.
 */
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";

/** Link a fresh server to a client over the SDK's in-process transport. */
export async function connect(): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer().connect(serverTransport);
  const client = new Client({ name: "archlang-mcp-test", version: "0.0.0" });
  await client.connect(clientTransport);
  return client;
}

/** The first text-content block of a tool result, parsed as JSON. */
export function payload(result: unknown): Record<string, unknown> {
  const content = (result as { content?: Array<{ type?: string; text?: string }> }).content ?? [];
  const block = content.find((c) => c.type === "text");
  return JSON.parse(block?.text ?? "{}");
}

/** Call one tool on a connected client and parse its JSON payload. */
export async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return payload(await client.callTool({ name, arguments: args }));
}

/** The `code` of every diagnostic in a tool payload's `diagnostics` array. */
export function codes(out: Record<string, unknown>): string[] {
  return ((out.diagnostics as Array<{ code?: string }> | undefined) ?? []).map((d) => d.code ?? "");
}

/** The numbers in an `edit` or `impact` reply that measure something, by path: sizes, distances, storeys, residuals, counts. */
const MEASURES = [
  /\.(area_m2|net_area_m2|residual_mm)\.(before|after|delta)$/,
  /^impact\.keeps\.\w+\[\]\.occurrence$/,
  // How many steps a long `why` chain leaves out.
  /^impact\.changed\[\]\.omitted\.steps$/,
  // Where a held element stayed and where its room's edge went, in plan mm, and how far apart they are.
  /^impact\.held\[\]\.because\[\]\.contact\.(stayed_mm|moved_to_mm|gap_mm)$/,
  // A storey's number, wherever it stands.
  /(^|\.)level$/,
  /^impact\.coverage\.storeys\.(before|after)\[\]$/,
  /^impact\.coverage\.\w+\.(not_compared\.)?(before|after)\[\]$/,
  /^impact\.(diagnostics|keeps)\.unchanged_count$/,
];

/** Where a refused `edit` may give a position: each one is measured in the text the caller sent. */
const BEFORE_POSITIONS = [
  // The line survives the edit, which replaces digits by digits.
  /^line$/,
  /^reads\[\]\.(line|span\.(start|end))$/,
  /^impact\.lock\.(violations|refused)\[\]\.before\.span\[\]$/,
  /^impact\.keeps\.removed\[\]\.span\[\]$/,
];
/** The same for the errors of the caller's own text. With `side: "candidate"` they are the withheld text's. */
const PARENT_DIAGNOSTIC =
  /^diagnostics\[\]\.(expectedAt|((related\[\]|cause)\.)?(line|col|span\[\])|fixes\[\]\.edits\[\]\.span\[\])$/;

/**
 * The paths in a refused `edit` reply that may be positions in the edited text it withholds; `[]` when
 * there is none. It walks the whole reply and takes every number for a position unless the lists above
 * name its path, and every string that says "line n, column n". So a field added to the report later
 * fails here until it is listed as a measure, listed as a position in the caller's text, or left out
 * of the refusal (`withoutEditedSpans` in `src/tools.ts`).
 */
export function withheldPositions(out: Record<string, unknown>): string[] {
  const found = new Set<string>();
  const known = [...MEASURES, ...BEFORE_POSITIONS, ...(out.side === "candidate" ? [] : [PARENT_DIAGNOSTIC])];
  const walk = (value: unknown, path: string): void => {
    if (Array.isArray(value)) for (const v of value) walk(v, `${path}[]`);
    else if (value !== null && typeof value === "object")
      for (const [k, v] of Object.entries(value)) walk(v, path === "" ? k : `${path}.${k}`);
    else if (typeof value === "number" ? !known.some((re) => re.test(path)) : /\bline \d+, column \d+/.test(`${value}`))
      found.add(path);
  };
  walk(out, "");
  return [...found].sort();
}

// ---------------------------------------------------------------------------
// fixtures — real `.arch` sources, kept here so several suites share one plan
// ---------------------------------------------------------------------------

/** The smallest thing that compiles: one room, no shell. */
export const TINY = 'plan "Smoke" {\n  room at (0,0) size 4000x3000 label "Room"\n}\n';

/** A lint-CLEAN one-room dwelling: shell, entrance door, window. */
export const CLEAN = `plan "Clean" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r1 at (0,0) size 5000x4000 label "Living" uses living
  door id=d1 at (2000,4000) width 900 wall exterior hinge left swing in
  window at (0,2000) width 1200 wall exterior
}
`;

/** {@link CLEAN} with an 800 mm door — still clean by default, but under the
 *  `accessibility-advisory` profile the raised `minDoorWidthMm` flags it. */
export const NARROW_DOOR = CLEAN.replace("width 900", "width 800");

/** A sealed bedroom: no entrance, no interior door, no window — the shape
 *  `suggest` exists for. */
export const NO_DOORS = `plan "NoDoor" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r1 at (0,0) size 5000x4000 label "Bedroom" uses bedroom
}
`;

/** A sofa hanging through the exterior wall — the geometric fault `repair` corrects. */
export const FURNITURE_IN_WALL = `plan "Furn" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r1 at (0,0) size 5000x4000 label "Living" uses living
  door id=d1 at (2000,4000) width 900 wall exterior hinge left swing in
  furniture sofa at (-100,1000) size 1800x800
}
`;

/** Two rooms joined by one interior door, with an entrance — the `graph` fixture. */
export const TWO_ROOMS = `plan "Two" {
  wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Living" uses living
  room id=b at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
  door id=d0 at (1500,4000) width 900 wall exterior hinge left swing in
  door id=d1 at (3000,2000) width 900 wall partition hinge left swing in
  window at (0,2000) width 1200 wall exterior
  window at (6000,2000) width 1200 wall exterior
}
`;

/** A room whose right edge a hard `keep` holds: any new width breaks it, which is a warning, not an error. */
export const BROKEN_KEEP = `plan "Keep" {
  room id=a at (0,0) size 3000x3000
  keep fixed a.right at 3000
}
`;

/** Two storeys — the shape that used to come back as the ground floor alone. */
export const TWO_STOREY = `plan "Stack" {
  level 1 "Ground floor" {
    room at (0,0) size 4000x3000 label "Living"
  }
  level 2 "First floor" {
    room at (0,0) size 4000x3000 label "Bedroom"
  }
}
`;

/** The plan of the guide "Change one room without moving the others", read from the page that prints it. */
export function guidePlan(): string {
  const page = readFileSync(new URL("../../../docs/from-an-image.md", import.meta.url), "utf8").replaceAll(
    "\r\n",
    "\n",
  );
  const plan = page.split("```arch\n").find((part) => part.includes('plan "Sketch Studio" {'));
  if (!plan) throw new Error("docs/from-an-image.md no longer prints the Sketch Studio plan");
  return plan.split("```")[0]!;
}
