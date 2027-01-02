/**
 * The hosted MCP Worker, driven the way the platform drives it: `fetch(Request, env, ctx)` on the
 * handler (`src/app.ts`), with the assets the build would inline read from the repo instead. The
 * built bundle and `wrangler dev` are exercised by `scripts/smoke.mjs --site mcp`; this suite pins
 * the contract without a build.
 */
import { createInterface } from "node:readline";
import { PassThrough } from "node:stream";
import { createServer, stdioTransport } from "../../mcp/src/server.js";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { encodePlanHash } from "../../../src/cli/share-codec.mjs";
import { compile, ERROR_CATALOG, toDxf } from "../../../src/index.js";
import { HOSTED_REFUSAL_FIXES } from "../src/hosted-fixes.js";
import { INSTRUCTIONS, LINK_DXF_SENTENCE, RESOURCE_DEFS, TOOL_ANNOTATIONS } from "../../mcp/src/tools.js";
import { runArch } from "../../../test/helpers/cli.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { DOCS_WORKER_CONFIG } from "../../../test/helpers/docs-worker.js";
import { BROKEN_KEEP, connect, guidePlan } from "../../mcp/test/helpers.js";
import { resourcePaths } from "../scripts/resource-paths.mjs";
import {
  DXF_CONTENT_TYPE,
  dxfFileName,
  FRESH,
  IMMUTABLE,
  KNOWN_TOOLS,
  MAX_ARGUMENT_DEPTH,
  makeWorker,
  MAX_RESULT_CODES,
  OPENAI_CHALLENGE_PATH,
  oversizeArgument,
  readResult,
  RESULT_TOOLS,
  resultCodes,
  tooDeep,
} from "../src/app.js";
import {
  BODY_CAP_BYTES,
  CHECK_PER_PERIOD,
  MAX_BATCH_MESSAGES,
  MCP_PER_PERIOD,
  MCP_PAYLOAD_CAP_CHARS,
  RATE_PERIOD_SECONDS,
  SOURCE_CAP_BYTES,
  SVG_PER_PERIOD,
  WHILE_PROOF_WORK,
} from "../src/limits.js";
import { PNG_HOSTED, VIEWER_URI } from "../src/server.js";
import { replyText } from "../../mcp/src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

// Every call `fix` makes to the core's `while` prover, with the budget it had before and after it.
const proofCalls = vi.hoisted(() => [] as { before?: number; after?: number; proven: number }[]);
vi.mock("../../../src/while-fix.js", async (original) => {
  const real = await original<typeof import("../../../src/while-fix.js")>();
  return {
    ...real,
    proveWhileFixes: (...args: Parameters<typeof real.proveWhileFixes>) => {
      const before = args[1]?.budget?.left;
      const out = real.proveWhileFixes(...args);
      proofCalls.push({ before, after: args[1]?.budget?.left, proven: out.length });
      return out;
    },
  };
});

// Node 18 (a CI leg) has no global `crypto`, which the SDK's Web-standard transport calls
// (`crypto.randomUUID()`) and the /svg/ ETag hashes with. workerd and Node 20+ have it; give Node
// 18 the same object rather than skip the suite there.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");

const paths = resourcePaths(read("packages/mcp/src/server.ts"));
const resources = Object.fromEntries(Object.entries(paths).map(([n, rel]) => [n, read(rel)])) as never;
const VIEWER = "<!doctype html><title>viewer stub</title>";
const RV = "0.0.0-test";
const assetsFor = (renderVersion: string) => ({ resources, viewerHtml: VIEWER, version: "0.0.0-test", renderVersion });
const worker = makeWorker(assetsFor(RV));

const points: Array<{ blobs?: string[]; indexes?: string[]; doubles?: number[] }> = [];
const env = { ANALYTICS: { writeDataPoint: (p: (typeof points)[number]) => points.push(p) } };
const ctx = { waitUntil: () => {} };
const ORIGIN = "https://mcp.test";

const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
let id = 0;
async function post(body: unknown, w = worker, e: Env = env): Promise<Response> {
  return w.fetch(
    new Request(`${ORIGIN}/mcp`, { method: "POST", headers: HEADERS, body: JSON.stringify(body) }),
    e,
    ctx,
  );
}
async function rpc(method: string, params: unknown = {}): Promise<Record<string, any>> {
  const res = await post({ jsonrpc: "2.0", id: ++id, method, params });
  expect(res.status).toBe(200);
  const msg = (await res.json()) as Record<string, any>;
  expect(msg.error).toBeUndefined();
  return msg.result;
}
const toolText = (result: Record<string, any>) => JSON.parse(result.content.find((c: any) => c.type === "text").text);

const STUDIO = read("examples/studio.arch");
const TINY = 'plan "Smoke" {\n  room at (0,0) size 4000x3000 label "Room"\n}\n';

/** A rate limiter that has already been exhausted. */
const exhausted: RateLimit = { limit: async () => ({ success: false }) };

const HAS_DEFLATE_RAW = (() => {
  try {
    new DecompressionStream("deflate-raw");
    return true;
  } catch {
    return false;
  }
})();

describe("hosted MCP over Streamable HTTP", () => {
  it("initialize carries the stdio server's instructions", async () => {
    const r = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "0" },
    });
    expect(r.serverInfo).toEqual({ name: "archlang", version: "0.0.0-test" });
    expect(r.instructions).toBe(INSTRUCTIONS);
  });

  it("lists the stdio tool set plus read_me — derived from the stdio server, not retyped", async () => {
    const stdio = (await (await connect()).listTools()).tools.map((t) => t.name);
    const hosted = (await rpc("tools/list")).tools.map((t: { name: string }) => t.name);
    expect(hosted).toEqual([...stdio, "read_me"]);
    // The telemetry allow-list is exactly the registered set.
    expect([...KNOWN_TOOLS].sort()).toEqual([...hosted].sort());
  });

  it("every hosted tool, read_me included, carries the stdio server's annotations plus title", async () => {
    const stdio = new Map((await (await connect()).listTools()).tools.map((t) => [t.name, t.annotations]));
    for (const t of (await rpc("tools/list")).tools as Array<{
      name: string;
      title?: string;
      annotations?: Record<string, unknown>;
    }>) {
      expect(t.annotations, t.name).toMatchObject(TOOL_ANNOTATIONS);
      expect(t.annotations?.title, t.name).toBe(t.title);
      if (t.name !== "read_me") expect(t.annotations, t.name).toEqual(stdio.get(t.name));
    }
  });

  it.each([
    ["parse", 'plan "P" {'],
    // Joining the keep targets would turn three room ids into a show route setting.
    [
      "readback",
      `plan "P" {
  room id=r at (0,0) size 5000x5000
  room id=b at (5000,0) size 5000x5000
  room id=show at (10000,0) size 5000x5000
  room id=route at (15000,0) size 5000x5000
  room id=ped at (20000,0) size 5000x5000
  keep equal width r b show
  route ped
}`,
    ],
  ] as const)("fmt forwards the CLI's %s refusal over both transports", async (refusal, source) => {
    const cli = await runArch(["fmt", "-", "--json"], { input: source });
    expect(cli.status).toBe(2);
    const report = JSON.parse(cli.stdout);
    expect(report).toMatchObject({ ok: false, parsed: false, changed: false, formatted: source, refusal });
    const params = { name: "fmt", arguments: { source } };
    const stdio = await connect();
    expect(toolText(await stdio.callTool(params))).toEqual(inToolWords(report));
    expect(toolText(await rpc("tools/call", params))).toEqual(inToolWords(report));
  });

  it("compile links the viewer: on its definition and on every result", async () => {
    const def = (await rpc("tools/list")).tools.find((t: { name: string }) => t.name === "compile");
    expect(def._meta.ui.resourceUri).toBe(VIEWER_URI);
    const res = await rpc("tools/call", { name: "compile", arguments: { source: STUDIO } });
    expect(res._meta.ui.resourceUri).toBe(VIEWER_URI);
    expect(res._meta["ui/resourceUri"]).toBe(VIEWER_URI);
    // The text fallback every host gets is the stdio result, unchanged.
    expect(toolText(res)).toMatchObject({ ok: true, format: "svg", output: compile(STUDIO, { noCache: true }).svg });
  });

  it("a duplicate id's first declaration reaches a hosted client as `related` (card AF1)", async () => {
    const dup =
      'plan "D" {\n  room id=a at (0,0) size 3000x3000 label "A"\n  room id=a at (3000,0) size 3000x3000 label "B"\n}\n';
    const out = toolText(await rpc("tools/call", { name: "validate", arguments: { source: dup } }));
    const d = (out.diagnostics as Array<Record<string, unknown>>).find((x) => x.code === "E_DUP_ID");
    expect(d?.related).toEqual([{ message: "first declared here", line: 2, col: 3, span: [13, 56] }]);
  });

  it("serves every archlang:// resource byte-equal to the repo, and the viewer as an MCP App", async () => {
    const listed = (await rpc("resources/list")).resources.map((r: { uri: string; mimeType: string }) => [
      r.uri,
      r.mimeType,
    ]);
    expect(listed).toContainEqual([VIEWER_URI, "text/html;profile=mcp-app"]);
    for (const [name, uri] of RESOURCE_DEFS) {
      const c = (await rpc("resources/read", { uri })).contents[0];
      expect(c.text, uri).toBe(read(paths[name]!));
    }
    // Exact, not a subset: dropping the MIME type or the `_meta` a host reads must fail here.
    const contents = (await rpc("resources/read", { uri: VIEWER_URI })).contents;
    expect(contents).toStrictEqual([
      {
        uri: VIEWER_URI,
        mimeType: "text/html;profile=mcp-app",
        text: VIEWER,
        _meta: { ui: { prefersBorder: true, permissions: { clipboardWrite: {} } } },
      },
    ]);
  });

  it("the build bundles exactly the stdio server's resource set", () => {
    expect(Object.keys(paths).sort()).toEqual(RESOURCE_DEFS.map(([n]) => n).sort());
  });

  it("serves the same authoring resources as stdio and lists suggest in capabilities", async () => {
    const stdio = await connect();
    const suggest = (await stdio.listTools()).tools.find((t) => t.name === "suggest")!;
    for (const uri of ["archlang://spec", "archlang://context", "archlang://capabilities"]) {
      const hosted = await rpc("resources/read", { uri });
      expect(hosted.contents).toEqual((await stdio.readResource({ uri })).contents);
      if (uri === "archlang://capabilities") {
        expect(hosted.contents[0].text.split(/\r?\n/)).toContain(`- \`suggest\`: ${suggest.title}`);
      }
    }
    await stdio.close();
  });

  it('compile offers no "png" and no `width` here, and names no png; the stdio schema keeps both', async () => {
    // MCP Directory review: a schema option the server always refuses is not offered at all.
    const def = (await rpc("tools/list")).tools.find((t: { name: string }) => t.name === "compile");
    const stdio = (await (await connect()).listTools()).tools.find((t) => t.name === "compile")!;
    const stdioProps = stdio.inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(stdioProps.format?.enum).toEqual(["svg", "txt", "json", "png"]);
    expect(Object.keys(stdioProps)).toContain("width");
    expect(def.inputSchema.properties.format.enum).toEqual(["svg", "txt", "json"]);
    // Every other argument is the stdio one, in the same order, with the same schema.
    expect(Object.keys(def.inputSchema.properties)).toEqual(Object.keys(stdioProps).filter((k) => k !== "width"));
    for (const k of Object.keys(def.inputSchema.properties))
      if (k !== "format") expect(def.inputSchema.properties[k], k).toEqual(stdioProps[k]);
    expect(def.description).not.toMatch(/png|image/i);
    expect(JSON.stringify(def.inputSchema)).not.toMatch(/png|width|image/i);
    expect(def.description).not.toContain(PNG_HOSTED);
    // A host that sends png anyway is refused by the schema as a tool error result, never a 5xx.
    for (const args of [
      { source: TINY, format: "png" },
      { source: read("examples/two-storey.arch"), format: "png", level: 1 },
    ]) {
      const res = await rpc("tools/call", { name: "compile", arguments: args });
      expect(res.isError).toBe(true);
      expect(res.content[0].text).toMatch(/expected one of "svg"\|"txt"\|"json"/);
    }
  });

  it("hosted compile reports an ignored width, where stdio refuses it", async () => {
    // The hosted schema has no `width`. Only stdio can use it, on PNG.
    const hosted = toolText(
      await rpc("tools/call", { name: "compile", arguments: { source: TINY, format: "txt", width: 800 } }),
    );
    const plain = toolText(await rpc("tools/call", { name: "compile", arguments: { source: TINY, format: "txt" } }));
    expect(hosted).toEqual({ ...plain, ignored_arguments: ["width"] });
    expect(hosted.ok).toBe(true);
    const stdio = await (await connect()).callTool({
      name: "compile",
      arguments: { source: TINY, format: "txt", width: 800 },
    });
    expect(JSON.parse((stdio.content as Array<{ text: string }>)[0]!.text)).toMatchObject({
      ok: false,
      error: 'width applies only to format "png"; drop it for format "txt"',
    });
  });

  it("an acc_id_prefix past 64 characters is refused before it can multiply the drawing", async () => {
    // Every knock-out mask writes the prefix twice, so 4,000 hatched rooms under a 65,000-character
    // prefix would be about half a gigabyte. The schema stops it; nothing is compiled.
    const source = 'plan "x" { units mm for i in 0..4000 { room at (i*1000,0) size 1000x1000 floor timber } }';
    const res = await post({
      jsonrpc: "2.0",
      id: ++id,
      method: "tools/call",
      params: { name: "compile", arguments: { source, accessible: true, acc_id_prefix: "a".repeat(65_000) } },
    });
    const body = await res.text();
    expect(body.length).toBeLessThan(8_000);
    expect(body).not.toContain("<svg");
    expect(body).toMatch(/isError|"error"/);
    // At the limit the same tool answers, and the prefix stands in the ids once each.
    const at = "a".repeat(64);
    const ok = toolText(
      await rpc("tools/call", { name: "compile", arguments: { source: TINY, accessible: true, acc_id_prefix: at } }),
    );
    expect(ok.ok).toBe(true);
    expect(ok.output).toContain(`aria-labelledby="${at}-title ${at}-desc"`);
    expect(ok.output.length).toBeLessThan(20_000);
  });

  it("uses the Playground library for link only and omits unusable DXF URLs", async () => {
    for (const name of ["bathrooms", "missing"]) {
      const source = `plan "p" { import "lib/${name}.arch": bathroom }`;
      const out = toolText(await rpc("tools/call", { name: "link", arguments: { source } }));
      expect(out.ok).toBe(name === "bathrooms");
      if (name === "bathrooms") {
        expect(out.warning).toMatch(/Playground library.*\/svg\/.*\/dxf\//);
        expect(out.playground).toContain(`#z=${encodePlanHash(source)}`);
      } else expect(out).not.toHaveProperty("warning");
      expect(out.embed).toContain(`#z=${encodePlanHash(source)}`);
      expect(out).not.toHaveProperty("dxf");
      const rendered = toolText(await rpc("tools/call", { name: "compile", arguments: { source } }));
      expect(rendered.diagnostics).toContainEqual(expect.objectContaining({ code: "E_IMPORT_NOT_FOUND" }));
      if (HAS_DEFLATE_RAW) {
        for (const format of ["svg", "dxf"]) {
          const file = await worker.fetch(new Request(`${ORIGIN}/${format}/${encodePlanHash(source)}`), env, ctx);
          expect(file.status).toBe(422);
          expect(await file.json()).toMatchObject({
            diagnostics: expect.arrayContaining([expect.objectContaining({ code: "E_IMPORT_NOT_FOUND" })]),
          });
        }
      }
    }
  });

  it("link mints the same URLs the CLI does (one encoder)", async () => {
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source: TINY } }));
    expect(out.embed).toBe(`https://playground.archlang.uk/embed.html#z=${encodePlanHash(TINY)}`);
  });

  it("link names the DXF download here, and only here: the stdio result and description have none", async () => {
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source: TINY } }));
    expect(out).not.toHaveProperty("warning");
    expect(out.dxf).toEqual({ url: `${ORIGIN}/dxf/${encodePlanHash(TINY)}`, storeys: 1 });
    // The playground URLs and the verdict are the stdio server's, untouched.
    const stdio = await connect();
    const plain = JSON.parse(
      ((await stdio.callTool({ name: "link", arguments: { source: TINY } })) as any).content[0].text,
    );
    expect(plain.dxf).toBeUndefined();
    const { dxf: _dxf, ...rest } = out;
    expect(rest).toEqual(plain);
    const hosted = (await rpc("tools/list")).tools.find((t: { name: string }) => t.name === "link");
    const local = (await stdio.listTools()).tools.find((t) => t.name === "link")!;
    expect(hosted.description).toContain(LINK_DXF_SENTENCE);
    expect(local.description).not.toMatch(/dxf/i);
    // The hosted description is the stdio one plus that sentence, nothing else moved.
    expect(hosted.description.replace(LINK_DXF_SENTENCE, "")).toBe(local.description);
    expect(hosted.inputSchema).toEqual(local.inputSchema);
  });

  it("lists only addressable DXF levels while counting every storey", async () => {
    const source = 'plan "p" { level -9007199254740992 {} level 0 {} level 9007199254740992 {} }';
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source } }));
    expect(out.ok).toBe(true);
    expect(out.dxf).toEqual({ url: `${ORIGIN}/dxf/${encodePlanHash(source)}`, storeys: 3, levels: [0] });
    const unsafe = 'plan "p" { level 9007199254740992 {} }';
    const single = toolText(await rpc("tools/call", { name: "link", arguments: { source: unsafe } }));
    expect(single.dxf).toMatchObject({ storeys: 1, levels: [] });
  });

  it("link says how many storeys a plan has and lists their levels; a plan with an error gets no dxf", async () => {
    const villa = read("examples/hillside-villa.arch");
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source: villa } }));
    expect(out.dxf).toEqual({ url: `${ORIGIN}/dxf/${encodePlanHash(villa)}`, storeys: 2, levels: [1, 2] });
    // One `level` block is still a plan written by levels: its one number is listed.
    const flat = read("examples/showcase/city-apartment.arch");
    expect(toolText(await rpc("tools/call", { name: "link", arguments: { source: flat } })).dxf).toMatchObject({
      storeys: 1,
      levels: [4],
    });
    const bad = toolText(
      await rpc("tools/call", { name: "link", arguments: { source: 'plan "Bad" { room at (0,0) size 0x0 }' } }),
    );
    expect(bad.ok).toBe(false);
    expect(bad.embed).toMatch(/#z=/);
    expect(bad.dxf).toBeUndefined();
  });

  it("explain returns the catalogue entry with its fixed example, as the stdio server does (card AF5)", async () => {
    const out = toolText(await rpc("tools/call", { name: "explain", arguments: { code: "w_door_clearance" } }));
    // A lint warning also carries its confidence category (card AF11), as `explain --json` does.
    expect(out).toEqual({
      ok: true,
      code: "W_DOOR_CLEARANCE",
      entry: ERROR_CATALOG.W_DOOR_CLEARANCE,
      category: "suspicious",
    });
    expect(typeof out.entry.fixed).toBe("string");
    expect(toolText(await rpc("tools/call", { name: "explain", arguments: { code: "W_NOPE" } }))).toEqual({
      ok: false,
      error_kind: "arguments",
      code: "W_NOPE",
    });
  });

  it("reference cuts the bundled spec as the stdio server cuts its own, and reads as a resource (card AF43)", async () => {
    const args = { topics: ["door", "rules"] };
    const hosted = toolText(await rpc("tools/call", { name: "reference", arguments: args }));
    const stdio = JSON.parse(
      (
        (await (await connect()).callTool({ name: "reference", arguments: args })) as {
          content: Array<{ text: string }>;
        }
      ).content[0]!.text,
    );
    expect(hosted).toEqual(stdio);
    expect(hosted.ok).toBe(true);
    expect(hosted.topics.map((t: { topic: string }) => t.topic)).toEqual(["door", "rules"]);
    const read = await rpc("resources/read", { uri: "archlang://reference/door" });
    expect(read.contents[0].text).toBe(hosted.topics[0].text);
    const wrong = toolText(await rpc("tools/call", { name: "reference", arguments: { topics: ["dorr"] } }));
    expect(wrong).toMatchObject({ ok: false, error_kind: "arguments", reason: "unknown" });
  });

  it("edit answers as the stdio server does, a widening and each refusal (card AF13)", async () => {
    const source = guidePlan();
    const base = {
      source,
      expected_hash: sha256(source),
      room: "r_hall",
      set: "size.w=3200",
      old: "3000",
      via: "split",
    };
    const stdio = await connect();
    const outs = [];
    for (const args of [
      { ...base, lock: ["r_main", "w_main"] },
      { ...base, lock: ["r_main", "d_front", "door_2"] }, // one of each: unchanged, changed, unchecked
      { ...base, lock: ["r_hall"] },
      { ...base, old: "2900" },
      { ...base, source: `# another draft\n${source}` },
      { ...base, lock: ["r_main", "w_main"] }, // the refusals spent nothing
    ]) {
      const hosted = await rpc("tools/call", { name: "edit", arguments: args });
      expect(hosted.content).toEqual((await stdio.callTool({ name: "edit", arguments: args })).content);
      outs.push(toolText(hosted));
    }
    expect(outs.map((o) => o.reason ?? o.source)).toEqual([
      source.replace("let split = 3000", "let split = 3200"),
      "lock-changed",
      "lock-changed",
      "changed-number",
      "changed-draft",
      outs[0].source,
    ]);
    expect(outs[0].locks).toMatchObject({ unchanged: ["r_main", "w_main"], changed: [], unchecked: [] });
    expect(outs[1].locks).toMatchObject({ unchanged: ["r_main"], changed: ["d_front"], unchecked: ["door_2"] });
  });

  it("edit returns a plan that breaks a hard keep, and lists it, as the stdio server does", async () => {
    const args = {
      source: BROKEN_KEEP,
      expected_hash: sha256(BROKEN_KEEP),
      room: "a",
      set: "size.w=3200",
      old: "3000",
    };
    const hosted = await rpc("tools/call", { name: "edit", arguments: args });
    expect(hosted.content).toEqual((await (await connect()).callTool({ name: "edit", arguments: args })).content);
    const out = toolText(hosted);
    expect(out).toMatchObject({ ok: true, impact: { keeps: { broke: [{ keep: "fixed a.right at 3000" }] } } });
    expect(out.source).toBe(BROKEN_KEEP.replace("3000x", "3200x"));
  });

  it("edit returns no plan over the source cap, which the next call here would refuse", async () => {
    const plan = 'plan "A" {\n  room id=a at (0,0) size 900x3000\n}\n#';
    const edited = async (bytes: number) => {
      const source = plan + "x".repeat(bytes - plan.length);
      const args = { source, expected_hash: sha256(source), room: "a", set: "size.w=1000", old: "900" };
      return toolText(await rpc("tools/call", { name: "edit", arguments: args }));
    };
    expect((await edited(SOURCE_CAP_BYTES - 1)).source.length).toBe(SOURCE_CAP_BYTES);
    const over = await edited(SOURCE_CAP_BYTES);
    expect(over).toMatchObject({ ok: false, error_kind: "arguments", written: false, reason: "source-too-large" });
    expect(over).not.toHaveProperty("source");
  });

  it("fix proves `while` rewrites on one budget for the whole request, and says what it did not try", async () => {
    // Nested pairs: a pass proves both loops of a pair and rewrites one, so the next pass proves again.
    const pairs = (n: number) =>
      `plan "P" {\n${Array.from(
        { length: n },
        (_, k) =>
          `let a${k} = 0\nwhile a${k} < 2 {\nlet b${k} = 0\nwhile b${k} < 2 {\ncolumn at (a${k} * 900 + b${k} * 400, ${k * 900}) size 200x200\nb${k} = b${k} + 1\n}\na${k} = a${k} + 1\n}\n`,
      ).join("")}}\n`;
    const fix = async (source: string) => {
      proofCalls.length = 0;
      const out = toolText(await rpc("tools/call", { name: "fix", arguments: { source } }));
      return { out, calls: [...proofCalls], proofs: proofCalls.reduce((n, c) => n + c.proven, 0) };
    };
    const NOT_TRIED = expect.stringContaining("not tried: proving that a `for` draws the same plan");

    const few = await fix(pairs(4));
    expect(few.out.applied).toHaveLength(8);
    expect(few.out.skipped.some((s: { reason: string }) => s.reason.includes("not tried"))).toBe(false);
    expect(few.calls.length).toBeGreaterThan(1);
    expect(few.calls[0]!.before).toBe(WHILE_PROOF_WORK);
    for (const [i, c] of few.calls.entries()) {
      expect(c.after!).toBeLessThan(c.before!);
      if (i > 0) expect(c.before).toBe(few.calls[i - 1]!.after);
    }

    // A batch is one request: its `fix` calls share the budget, and one that finds it spent says so.
    proofCalls.length = 0;
    const res = await post(
      Array.from({ length: MAX_BATCH_MESSAGES }, (_, i) => ({
        jsonrpc: "2.0",
        id: i,
        method: "tools/call",
        params: { name: "fix", arguments: { source: pairs(8) } },
      })),
    );
    const replies = ((await res.json()) as Array<{ result: Record<string, any> }>).map((m) => toolText(m.result));
    expect(replies).toHaveLength(MAX_BATCH_MESSAGES);
    expect(proofCalls.length).toBeGreaterThanOrEqual(MAX_BATCH_MESSAGES);
    expect(proofCalls[0]!.before).toBe(WHILE_PROOF_WORK);
    for (const [i, c] of proofCalls.entries()) if (i > 0) expect(c.before).toBe(proofCalls[i - 1]!.after);
    expect(proofCalls.at(-1)!.after).toBe(0);
    expect(replies[0].applied).toHaveLength(16);
    expect(replies.at(-1)).toMatchObject({ applied: [], skipped: [{ code: "W_WHILE_DEPRECATED", reason: NOT_TRIED }] });
    // The reason says the limit is the request's, and what to do about it (RM9.537).
    expect(replies.at(-1).skipped[0].reason).toContain(
      "which the `fix` calls of one request share: call `fix` again in a request of its own",
    );

    const many = await fix(pairs(100));
    expect(many.proofs).toBeLessThan(20);
    expect(many.calls.at(-1)!.after).toBe(0);
    expect(many.out.skipped).toContainEqual({ code: "W_WHILE_DEPRECATED", reason: NOT_TRIED });
    expect(many.out.skipped.length).toBeLessThan(20);

    // Not one proof fits: each warning says why, not that no edit exists.
    const large = `plan "P" {\nlet i = 0\nwhile i < 1500 {\ncolumn at (i * 400, 0) size 200x200\ni = i + 1\n}\n}\n`;
    const none = await fix(large);
    expect(none).toMatchObject({ proofs: 0, out: { ok: true, passes: 0, applied: [], source: large } });
    expect(none.out.unfixedWarnings).toContainEqual(
      expect.objectContaining({ code: "W_WHILE_DEPRECATED", reason: NOT_TRIED }),
    );
  }, 30000);

  it("read_me explains the server: its caps, its images, and what it keeps", async () => {
    const text = (await rpc("tools/call", { name: "read_me", arguments: {} })).content[0].text as string;
    expect(text).toContain(`${ORIGIN}/svg/`);
    expect(text).toContain("Playground library imports gets no `dxf`");
    expect(text).toContain("Neither /svg/ nor /dxf/ can read those modules");
    expect(text).toContain("Only safe integer levels");
    expect(text).toContain("/v/<render version>/svg/<payload>");
    expect(text).toContain(`${SOURCE_CAP_BYTES / 1024} KB`);
    expect(text).toContain("E_INPUT_TOO_LARGE");
    expect(text).toContain("E_RATE_LIMITED");
    expect(text).toContain("stores only the rendered SVG");
    expect(text).toContain(`${ORIGIN}/dxf/`);
    expect(text).toContain("the DXF file of each /dxf/ URL");
    expect(text).toContain(`${SVG_PER_PERIOD} new images and DXF files, counted together`);
    expect(text).not.toMatch(/stores nothing|never changes \(the URL is the plan/);
  });

  it("read_me tells the assistant to run no shell command, CLI or npx, and offers no png (MCP Directory review)", async () => {
    const text = (await rpc("tools/call", { name: "read_me", arguments: {} })).content[0].text as string;
    const runs = (t: string): string[] =>
      [/\bnpx\b/, /\bshell\b/i, /`(?:archlang|arch|node|npm)\s[^`]*`/, /format "png"/].flatMap((re) => {
        const m = re.exec(t);
        return m ? [m[0]] : [];
      });
    // The canaries: the lines this replaced.
    expect(runs("The same tools as the npm server (`npx -y @chanmeng666/archlang-mcp`)")).toHaveLength(1);
    expect(runs("It answers the JSON `archlang lint <file> --json` prints")).toHaveLength(1);
    expect(runs("runs against it: `node test/check-set/run.mjs --url x` in the repository")).toHaveLength(1);
    expect(runs('`compile` with format "png" is not available here')).toHaveLength(1);
    expect(runs(text)).toEqual([]);
    // The formats it names are the hosted compile's enum, every one and no other.
    const def = (await rpc("tools/list")).tools.find((t: { name: string }) => t.name === "compile");
    const formats: string[] = def.inputSchema.properties.format.enum;
    const line = text.split("\n").find((l) => l.startsWith("- `compile` draws format "));
    expect(line, "read_me has no line on compile's formats").toBeDefined();
    const named = [...line!.slice(0, line!.indexOf(" here")).matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
    expect(named).toEqual(formats);
  });

  it("is stateless: GET and DELETE are 405, and no session id is issued", async () => {
    for (const method of ["GET", "DELETE"]) {
      const res = await worker.fetch(new Request(`${ORIGIN}/mcp`, { method, headers: HEADERS }), env, ctx);
      expect(res.status, method).toBe(405);
    }
    const res = await post({ jsonrpc: "2.0", id: 99, method: "tools/list", params: {} });
    expect(res.headers.get("mcp-session-id")).toBeNull();
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("the root README is served as markdown and kept out of search results", async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/`), env, ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
  });
});

describe("the input cap: a Diagnostic envelope before any compile work, never a 5xx", () => {
  const over = "x".repeat(SOURCE_CAP_BYTES + 1);

  it("a source one byte over the cap gets E_INPUT_TOO_LARGE as a tool result", async () => {
    const res = await rpc("tools/call", { name: "compile", arguments: { source: over } });
    expect(res.isError).toBe(true);
    const out = toolText(res);
    expect(out.ok).toBe(false);
    expect(out.diagnostics).toEqual([
      {
        code: "E_INPUT_TOO_LARGE",
        severity: "error",
        message: `source is ${SOURCE_CAP_BYTES + 1} bytes; this host accepts at most ${SOURCE_CAP_BYTES}`,
        fix: HOSTED_REFUSAL_FIXES.E_INPUT_TOO_LARGE!.hosted,
      },
    ]);
  });

  it("a source AT the cap is compiled (no refusal)", async () => {
    const at = `${TINY}${"#".repeat(SOURCE_CAP_BYTES - TINY.length)}`;
    expect(at.length).toBe(SOURCE_CAP_BYTES);
    const out = toolText(await rpc("tools/call", { name: "lint", arguments: { source: at } }));
    expect(out.diagnostics.map((d: { code: string }) => d.code)).not.toContain("E_INPUT_TOO_LARGE");
  });

  it("every tool taking a source is capped, and plan_json too", async () => {
    for (const name of [
      "describe",
      "lint",
      "validate",
      "repair",
      "fix",
      "finish",
      "suggest",
      "link",
      "impact",
      "edit",
      "reroll",
      "fmt",
      "ast",
    ]) {
      const out = toolText(await rpc("tools/call", { name, arguments: { source: over } }));
      expect(out.diagnostics[0].code, name).toBe("E_INPUT_TOO_LARGE");
    }
    const big = { rooms: [{ name: "x".repeat(SOURCE_CAP_BYTES) }] };
    const out = toolText(await rpc("tools/call", { name: "compile", arguments: { plan_json: big } }));
    expect(out.diagnostics[0]).toMatchObject({ code: "E_INPUT_TOO_LARGE" });
    expect(out.diagnostics[0].message).toMatch(/^plan_json is /);
  });

  it("every other argument is capped by the same rule: intent, brief, graph, profile, code", async () => {
    const bigObject = { rooms: Array.from({ length: 3000 }, (_, i) => ({ name: `room-${i}`, min_m2: 12 })) };
    expect(JSON.stringify(bigObject).length).toBeGreaterThan(SOURCE_CAP_BYTES);
    const cases: Array<[string, Record<string, unknown>, string]> = [
      ["validate", { source: TINY, intent: bigObject }, "intent"],
      ["score", { source: TINY, brief: bigObject }, "brief"],
      ["validate", { source: TINY, graph: { a: Array.from({ length: 20000 }, (_, i) => `n${i}`) } }, "graph"],
      ["lint", { source: TINY, profile: over }, "profile"],
      ["explain", { code: over }, "code"],
    ];
    for (const [name, args, arg] of cases) {
      const out = toolText(await rpc("tools/call", { name, arguments: args }));
      expect(out.diagnostics[0].code, `${name}.${arg}`).toBe("E_INPUT_TOO_LARGE");
      expect(out.diagnostics[0].message, `${name}.${arg}`).toMatch(new RegExp(`^${arg} is `));
    }
  });

  it("a body over the body cap is a 413 carrying the same diagnostic", async () => {
    const res = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "compile", arguments: { source: "\u0001".repeat(BODY_CAP_BYTES / 5) } },
    });
    expect(res.status).toBe(413);
    const msg = (await res.json()) as Record<string, any>;
    expect(msg.error.data.diagnostics[0].code).toBe("E_INPUT_TOO_LARGE");
    expect(msg.error.data.diagnostics[0].message).toMatch(
      /^request body is (more than )?\d+ bytes; this host accepts at most 262144$/,
    );
  });

  it("an over-cap call sent as a notification (no id) is 202 with no body", async () => {
    const res = await post({
      jsonrpc: "2.0",
      method: "tools/call",
      params: { name: "lint", arguments: { source: over } },
    });
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("");
  });

  it(`the depth boundary: ${MAX_ARGUMENT_DEPTH} levels pass, ${MAX_ARGUMENT_DEPTH + 1} are refused`, () => {
    /** `d` nested arrays: `[[…]]` with `d` brackets, depth `d` (the outermost is level 1). */
    const nested = (d: number): unknown => JSON.parse(`${"[".repeat(d)}${"]".repeat(d)}`);
    expect(MAX_ARGUMENT_DEPTH).toBe(64);
    expect(tooDeep(nested(64), 64)).toBe(false);
    expect(tooDeep(nested(65), 64)).toBe(true);
    // Objects count the same as arrays, and a scalar is depth 0.
    expect(tooDeep({ a: { b: nested(62) } }, 64)).toBe(false);
    expect(tooDeep({ a: { b: nested(63) } }, 64)).toBe(true);
    expect(tooDeep("x", 64)).toBe(false);
    const call = (intent: unknown) => ({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "validate", arguments: { source: TINY, intent } },
    });
    expect(oversizeArgument(call(nested(64)))).toBeUndefined();
    expect(oversizeArgument(call(nested(65)))).toMatchObject({
      code: "E_INPUT_TOO_LARGE",
      message: "intent is nested more than 64 levels deep; this host accepts at most 64",
    });
  });

  it("a deeply nested argument is refused as too large, never a stack overflow (500)", async () => {
    const deep = `${"[".repeat(120000)}${"]".repeat(120000)}`;
    const body = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate","arguments":{"source":${JSON.stringify(TINY)},"intent":${deep}}}}`;
    expect(body.length).toBeLessThan(BODY_CAP_BYTES);
    const res = await worker.fetch(new Request(`${ORIGIN}/mcp`, { method: "POST", headers: HEADERS, body }), env, ctx);
    expect(res.status).toBe(200);
    const out = toolText(((await res.json()) as Record<string, any>).result);
    expect(out.diagnostics[0]).toMatchObject({ code: "E_INPUT_TOO_LARGE" });
    expect(out.diagnostics[0].message).toMatch(/^intent is nested more than 64 levels deep/);
    // A legitimate argument a few levels deep is untouched.
    const ok = toolText(
      await rpc("tools/call", { name: "validate", arguments: { source: TINY, graph: { a: ["b"], b: ["a"] } } }),
    );
    expect(ok.diagnostics.map((d: { code: string }) => d.code)).not.toContain("E_INPUT_TOO_LARGE");
  });

  it("malformed JSON is a JSON-RPC parse error, not a 5xx", async () => {
    const res = await worker.fetch(
      new Request(`${ORIGIN}/mcp`, { method: "POST", headers: HEADERS, body: "{" }),
      env,
      ctx,
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as Record<string, any>).error.code).toBe(-32700);
  });
});

describe("the rate limit: E_RATE_LIMITED as data, before any work", () => {
  it("an address over its /mcp rate gets 429 with the diagnostic and Retry-After", async () => {
    const res = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, worker, {
      RATE_MCP: exhausted,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(RATE_PERIOD_SECONDS));
    const msg = (await res.json()) as Record<string, any>;
    expect(msg.error.data.diagnostics).toEqual([
      {
        code: "E_RATE_LIMITED",
        severity: "error",
        message: `too many /mcp requests from this address: this host answers at most ${MCP_PER_PERIOD} every ${RATE_PERIOD_SECONDS} s`,
        fix: HOSTED_REFUSAL_FIXES.E_RATE_LIMITED!.hosted,
      },
    ]);
  });

  it("keys the limiter on CF-Connecting-IP, and a limiter fault lets the request through", async () => {
    const keys: string[] = [];
    const recording: RateLimit = {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: true };
      },
    };
    await worker.fetch(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { ...HEADERS, "cf-connecting-ip": "203.0.113.7" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: {} }),
      }),
      { RATE_MCP: recording },
      ctx,
    );
    expect(keys).toEqual(["203.0.113.7"]);
    const broken: RateLimit = {
      limit: async () => {
        throw new Error("binding down");
      },
    };
    const res = await post({ jsonrpc: "2.0", id: 2, method: "ping", params: {} }, worker, { RATE_MCP: broken });
    expect(res.status).toBe(200);
  });

  it("rejects an over-cap batch before per-message accounting, telemetry or dispatch", async () => {
    points.length = 0;
    let charges = 0;
    const recording: RateLimit = {
      limit: async () => {
        charges += 1;
        return { success: true };
      },
    };
    const batch = Array.from({ length: MAX_BATCH_MESSAGES + 1 }, (_, i) => i);
    const res = await post(batch, worker, { ...env, RATE_MCP: recording });
    expect(res.status).toBe(400);
    expect((await res.json()) as Record<string, unknown>).toMatchObject({
      error: {
        code: -32600,
        message: `Batch has ${MAX_BATCH_MESSAGES + 1} messages; this host accepts at most ${MAX_BATCH_MESSAGES} per request`,
      },
    });
    expect(charges).toBe(1);
    expect(points).toEqual([{ blobs: ["refused", "too-many messages"], indexes: ["refused"] }]);
  });

  it("accepts the batch boundary and charges every message to the same address", async () => {
    const keys: string[] = [];
    const recording: RateLimit = {
      limit: async ({ key }) => {
        keys.push(key);
        return { success: true };
      },
    };
    const batch = Array.from({ length: MAX_BATCH_MESSAGES }, (_, i) => ({
      jsonrpc: "2.0",
      id: i,
      method: "ping",
      params: {},
    }));
    const res = await post(batch, worker, { RATE_MCP: recording });
    expect(res.status).toBe(200);
    expect(((await res.json()) as Array<{ id: number }>).map((reply) => reply.id)).toEqual(
      Array.from({ length: MAX_BATCH_MESSAGES }, (_, i) => i),
    );
    expect(keys).toEqual(Array.from({ length: MAX_BATCH_MESSAGES }, () => "unknown"));
  });

  it("stops a batch at a failed message charge before telemetry or dispatch", async () => {
    points.length = 0;
    let charges = 0;
    const limited: RateLimit = {
      limit: async () => ({ success: ++charges < 3 }),
    };
    const res = await post(
      Array.from({ length: 3 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping", params: {} })),
      worker,
      { ...env, RATE_MCP: limited },
    );
    expect(res.status).toBe(429);
    expect(charges).toBe(3);
    expect(points).toEqual([{ blobs: ["refused", "rate-limited /mcp"], indexes: ["refused"] }]);
  });
});

describe("telemetry: one data point per MCP message, method and tool name from fixed lists", () => {
  it("records [method, tool] and nothing from the arguments", async () => {
    points.length = 0;
    await rpc("tools/call", { name: "explain", arguments: { code: "E_ROOM_SIZE" } });
    expect(points).toEqual([{ blobs: ["tools/call", "explain"], indexes: ["tools/call"] }]);
    // A diagnosing tool adds its `result` point after it (card FW1, below); the first stays as it was.
    points.length = 0;
    await rpc("tools/call", { name: "lint", arguments: { source: TINY } });
    expect(points[0]).toEqual({ blobs: ["tools/call", "lint"], indexes: ["tools/call"] });
    expect(points.slice(1).map((p) => p.blobs![0])).toEqual(["result"]);
  });

  it("a client-chosen name is bucketed unless it is a real tool or method, however name-shaped", async () => {
    points.length = 0;
    await post({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: 'plan "Secret" {', arguments: {} } });
    await post({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "bobs_floorplan", arguments: {} } });
    await post({ jsonrpc: "2.0", id: 7, method: "acmesecretproject", params: {} });
    expect(points).toEqual([
      { blobs: ["tools/call", "(other)"], indexes: ["tools/call"] },
      { blobs: ["tools/call", "(other)"], indexes: ["tools/call"] },
      { blobs: ["(other)", ""], indexes: ["(other)"] },
    ]);
  });

  it("a refusal writes one `refused` point with its reason, instead of the call's own", async () => {
    points.length = 0;
    await post({
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "lint", arguments: { source: "x".repeat(SOURCE_CAP_BYTES + 1) } },
    });
    await post({ jsonrpc: "2.0", id: 9, method: "ping", params: {} }, worker, { ...env, RATE_MCP: exhausted });
    expect(points).toEqual([
      { blobs: ["refused", "too-large argument"], indexes: ["refused"] },
      { blobs: ["refused", "rate-limited /mcp"], indexes: ["refused"] },
    ]);
  });

  it("each other refusal site writes its own reason: body, /svg/ rate, both /svg/ payload checks, and /dxf/'s", async () => {
    // The body cap (no deflate needed).
    points.length = 0;
    await post({
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "compile", arguments: { source: "\u0001".repeat(BODY_CAP_BYTES / 5) } },
    });
    expect(points).toEqual([{ blobs: ["refused", "too-large body"], indexes: ["refused"] }]);
    // The /svg/ payload LENGTH check runs before any decode, so it needs no deflate-raw either.
    points.length = 0;
    await worker.fetch(new Request(`${ORIGIN}/svg/${"A".repeat(MCP_PAYLOAD_CAP_CHARS + 1)}`), env, ctx);
    expect(points).toEqual([{ blobs: ["refused", "too-large payload"], indexes: ["refused"] }]);
    // The /dxf/ payload LENGTH check, the same; its rate and inflate checks are in the /dxf/ block.
    points.length = 0;
    await worker.fetch(new Request(`${ORIGIN}/dxf/${"A".repeat(MCP_PAYLOAD_CAP_CHARS + 1)}`), env, ctx);
    await worker.fetch(new Request(`${ORIGIN}/dxf/L2/${"A".repeat(MCP_PAYLOAD_CAP_CHARS + 1)}`), env, ctx);
    expect(points).toEqual([
      { blobs: ["refused", "too-large payload"], indexes: ["refused"] },
      { blobs: ["refused", "too-large payload"], indexes: ["refused"] },
    ]);
  });

  it("runs without the bindings (local dev)", async () => {
    const res = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, worker, {});
    expect(res.status).toBe(200);
  });
});

describe("telemetry: a diagnosing tool's outcome and catalogued codes (card FW1)", () => {
  const BROKEN = 'plan "Broken" {\n  room at (0,0) size 4000x3000 label "Room"\n';
  /** The codes the tool's own diagnostics name: catalogued, deduped, sorted, at most 20. */
  const expected = (codes: Array<string | undefined>) =>
    [...new Set(codes.filter((c): c is string => typeof c === "string" && Object.hasOwn(ERROR_CATALOG, c)))]
      .sort()
      .slice(0, MAX_RESULT_CODES)
      .join(";");
  const resultPoints = () => points.filter((p) => p.blobs?.[0] === "result");

  it("is outside the growth job's filters: blob1 is `result`, never `tools/call` or `refused`", async () => {
    points.length = 0;
    await rpc("tools/call", { name: "compile", arguments: { source: TINY } });
    const [p] = resultPoints();
    expect(p!.blobs![0]).toBe("result");
    expect(p!.indexes).toEqual(["result"]);
    expect(points.filter((q) => q.blobs?.[0] === "tools/call")).toHaveLength(1);
  });

  it("a compile with an error: outcome `error`, the compile's own codes", async () => {
    points.length = 0;
    const result = await rpc("tools/call", { name: "compile", arguments: { source: BROKEN } });
    const codes = (toolText(result).diagnostics as Array<{ code?: string }>).map((d) => d.code);
    expect(codes.length).toBeGreaterThan(0);
    expect(resultPoints()).toEqual([{ blobs: ["result", "compile", "error", expected(codes)], indexes: ["result"] }]);
    expect(expected(codes)).toBe(expected(compile(BROKEN).diagnostics.map((d) => d.code)));
  });

  it("each diagnosing tool writes one; every other tool writes none", async () => {
    for (const tool of ["compile", "describe", "lint", "validate"]) {
      points.length = 0;
      await rpc("tools/call", { name: tool, arguments: { source: STUDIO } });
      const [p, ...more] = resultPoints();
      expect(more, tool).toEqual([]);
      expect(p!.blobs!.slice(0, 2), tool).toEqual(["result", tool]);
      expect(["ok", "error"]).toContain(p!.blobs![2]);
    }
    for (const [tool, args] of [
      ["fix", { source: BROKEN }],
      ["finish", { source: STUDIO }],
      ["repair", { source: STUDIO }],
      ["suggest", { source: STUDIO }],
      ["explain", { code: "E_PARSE" }],
    ] as const) {
      points.length = 0;
      await rpc("tools/call", { name: tool, arguments: args });
      expect(resultPoints(), tool).toEqual([]);
    }
  });

  it("arguments the schema refuses: outcome `refused`", async () => {
    points.length = 0;
    const res = await post({ jsonrpc: "2.0", id: 31, method: "tools/call", params: { name: "lint", arguments: {} } });
    expect(res.status).toBe(200);
    expect(resultPoints()).toEqual([{ blobs: ["result", "lint", "refused", ""], indexes: ["result"] }]);
  });

  it("a batch: one point per diagnosing call, matched by id", async () => {
    points.length = 0;
    const res = await post([
      { jsonrpc: "2.0", id: "a", method: "tools/call", params: { name: "compile", arguments: { source: BROKEN } } },
      { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "explain", arguments: { code: "E_PARSE" } } },
      { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "lint", arguments: { source: TINY } } },
    ]);
    expect(res.status).toBe(200);
    // The replies' order is the transport's; each point is matched to its call by id.
    expect(
      resultPoints()
        .map((p) => p.blobs!.slice(0, 3).join(" "))
        .sort(),
    ).toEqual(["result compile error", "result lint ok"]);
  });

  it("keeps only catalogued codes, once each, sorted, at most 20", () => {
    expect(resultCodes(undefined)).toEqual([]);
    expect(resultCodes("E_PARSE")).toEqual([]);
    const real = Object.keys(ERROR_CATALOG).slice(0, 25);
    const diagnostics = [
      { code: "E_NOT_A_CATALOGUE_CODE" },
      { code: 'plan "Secret" {' },
      { code: "W_bobs_house" },
      { code: 42 },
      null,
      { message: "no code" },
      ...[...real].reverse().map((code) => ({ code })),
      { code: real[0] },
    ];
    const kept = resultCodes(diagnostics);
    expect(kept).toEqual([...real].sort().slice(0, MAX_RESULT_CODES));
    expect(kept).toHaveLength(MAX_RESULT_CODES);
    expect(kept).not.toContain("E_NOT_A_CATALOGUE_CODE");
  });

  it("reads a reply: protocol error and isError are `refused`, ok:false or an error diagnostic is `error`", () => {
    const text = (payload: unknown) => ({ result: { content: [{ type: "text", text: JSON.stringify(payload) }] } });
    expect(readResult({ error: { code: -32602 } })).toEqual({ outcome: "refused", codes: [] });
    expect(readResult({ result: { isError: true, content: [{ type: "text", text: "MCP error" }] } })).toEqual({
      outcome: "refused",
      codes: [],
    });
    expect(readResult(text({ ok: false, diagnostics: [{ code: "E_PARSE", severity: "error" }] }))).toEqual({
      outcome: "error",
      codes: ["E_PARSE"],
    });
    expect(readResult(text({ ok: true, diagnostics: [{ code: "E_PARSE", severity: "error" }] })).outcome).toBe("error");
    expect(readResult(text({ ok: true, diagnostics: [{ code: "W_DOOR_CLEARANCE", severity: "warning" }] }))).toEqual({
      outcome: "ok",
      codes: ["W_DOOR_CLEARANCE"],
    });
    expect(readResult({ result: { content: [{ type: "text", text: "not json" }] } })).toEqual({
      outcome: "ok",
      codes: [],
    });
  });

  it("never alters the reply, and a failing dataset fails nothing", async () => {
    const call = {
      jsonrpc: "2.0",
      id: 40,
      method: "tools/call",
      params: { name: "compile", arguments: { source: BROKEN } },
    };
    const bare = await post(call, worker, {});
    const counted = await post(call, worker, env);
    const throwing = await post(call, worker, {
      ANALYTICS: {
        writeDataPoint: () => {
          throw new Error("dataset down");
        },
      },
    });
    const body = await bare.text();
    expect(body.length).toBeGreaterThan(0);
    for (const res of [counted, throwing]) {
      expect(res.status).toBe(bare.status);
      expect(res.headers.get("content-type")).toBe(bare.headers.get("content-type"));
      expect(await res.text()).toBe(body);
    }
  });

  it("holds no plan text, label or id: every blob is a listed word or catalogued codes", async () => {
    points.length = 0;
    await rpc("tools/call", { name: "validate", arguments: { source: STUDIO } });
    for (const p of resultPoints()) {
      const [, tool, outcome, codes] = p.blobs!;
      expect(RESULT_TOOLS.has(tool!)).toBe(true);
      expect(["ok", "error", "refused"]).toContain(outcome);
      for (const c of codes === "" ? [] : codes!.split(";")) expect(Object.hasOwn(ERROR_CATALOG, c)).toBe(true);
    }
  });
});

/** A Cache API stand-in (`caches.default`) that records what it was given. */
function memoryCaches() {
  const store = new Map<string, Response>();
  const cache = {
    store,
    async match(req: Request) {
      return store.get(req.url)?.clone();
    },
    async put(req: Request, res: Response) {
      store.set(req.url, res);
    },
  };
  return { default: cache };
}

it.each([
  ["/mcp", 405],
  ["/check", 405],
  ["/missing", 404],
] as const)("HEAD %s keeps refusal headers and status without a body", async (path, status) => {
  const get = await worker.fetch(new Request(ORIGIN + path), env, ctx);
  const head = await worker.fetch(new Request(ORIGIN + path, { method: "HEAD" }), env, ctx);
  expect(get.status).toBe(status);
  expect(await get.text()).not.toBe("");
  expect(head.status).toBe(status);
  expect([...head.headers]).toEqual([...get.headers]);
  expect(head.body).toBeNull();
  expect((await head.arrayBuffer()).byteLength).toBe(0);
});

describe.skipIf(!HAS_DEFLATE_RAW)("conditional downloads and HEAD", () => {
  const get = (path: string, method: string, wildcard: boolean, e: Env) =>
    worker.fetch(new Request(ORIGIN + path, { method, headers: wildcard ? { "if-none-match": "*" } : {} }), e, ctx);

  it.each(["svg", "dxf"])("%s checks existence and strips every HEAD body, including refusals", async (format) => {
    const valid = `/${format}/${encodePlanHash(TINY)}`;
    const cases: [string, number, Env][] = [
      [valid, 200, {}],
      [`/${format}/a`, 400, {}],
      [`/v/%ZZ/${format}/a`, 404, {}],
      [`/${format}/${encodePlanHash(" ".repeat(SOURCE_CAP_BYTES + 1))}`, 413, {}],
      [`/${format}/${encodePlanHash("?")}`, 422, {}],
      [valid, 429, { RATE_SVG: exhausted }],
    ];
    if (format === "dxf") cases.push([`/dxf/L2/${encodePlanHash('plan "p" { level 1 {} }')}`, 404, {}]);
    for (const [path, status, bindings] of cases) {
      const plain = await get(path, "GET", false, bindings);
      expect(plain.status, path).toBe(status);
      const conditional = await get(path, "GET", true, bindings);
      expect(conditional.status, path).toBe(status === 200 ? 304 : status);
      for (const [response, wildcard] of [
        [plain, false],
        [conditional, true],
      ] as const) {
        const head = await get(path, "HEAD", wildcard, bindings);
        expect(head.status).toBe(response.status);
        expect([...head.headers]).toEqual([...response.headers]);
        expect(head.body).toBeNull();
        expect((await head.arrayBuffer()).byteLength).toBe(0);
      }
      if (status === 200) {
        expect(conditional.headers.get("etag")).toBe(plain.headers.get("etag"));
        expect(conditional.body).toBeNull();
      } else expect(await conditional.text()).toBe(await plain.text());
    }
  });

  it("answers a cached wildcard without spending the compilation allowance", async () => {
    const mem = memoryCaches();
    vi.stubGlobal("caches", mem);
    try {
      for (const format of ["svg", "dxf"]) {
        const path = `/${format}/${encodePlanHash(TINY)}`;
        mem.default.store.set(`${ORIGIN}/v/${RV}${path}`, new Response("cached"));
        const res = await get(path, "GET", true, { RATE_SVG: exhausted });
        expect(res.status).toBe(304);
        expect(res.body).toBeNull();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe.skipIf(!HAS_DEFLATE_RAW)("GET /svg/<payload> and the pinned /v/<render version>/svg/<payload>", () => {
  const get = (path: string, init: RequestInit = {}, w = worker, e: Env = env) =>
    w.fetch(new Request(`${ORIGIN}${path}`, init), e, ctx);
  const P = encodePlanHash(STUDIO);
  const SVG = compile(STUDIO, { noCache: true }).svg;

  it("/svg/ answers compile()'s SVG, fresh for five minutes, with an ETag and the pinned path", async () => {
    const res = await get(`/svg/${P}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe(FRESH);
    expect(res.headers.get("etag")).toMatch(/^"[0-9a-f]{32}"$/);
    expect(res.headers.get("content-location")).toBe(`/v/${RV}/svg/${P}`);
    expect(await res.text()).toBe(SVG);
    // A trailing `.svg` names the same image; HEAD has headers and no body.
    expect(await (await get(`/svg/${P}.svg`)).text()).toBe(SVG);
    const head = await get(`/svg/${P}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
  });

  it("the pinned path is the only immutable one, with the same bytes and the same ETag", async () => {
    const loose = await get(`/svg/${P}`);
    const pinned = await get(`/v/${RV}/svg/${P}`);
    expect(pinned.status).toBe(200);
    expect(pinned.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(pinned.headers.get("content-location")).toBeNull();
    expect(pinned.headers.get("etag")).toBe(loose.headers.get("etag"));
    expect(await pinned.text()).toBe(SVG);
  });

  it("the ETag names the compiler: another render version, another validator", async () => {
    const a = (await get(`/svg/${P}`)).headers.get("etag");
    const b = (await get(`/svg/${P}`, {}, makeWorker(assetsFor("9.9.9-ffffffff")))).headers.get("etag");
    expect(a).not.toBe(b);
  });

  it("If-None-Match with the current ETag is 304 with no body", async () => {
    const etag = (await get(`/svg/${P}`)).headers.get("etag")!;
    const res = await get(`/svg/${P}`, { headers: { "if-none-match": etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
  });

  it("a pin from another compiler redirects to the unpinned URL instead of serving new bytes under it", async () => {
    const res = await get(`/v/1.0.0-00000000/svg/${P}`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`/svg/${P}`);
    expect(res.headers.get("cache-control")).not.toMatch(/immutable/);
  });

  it("the edge cache is keyed by render version: a new compiler never reads the old one's drawing", async () => {
    const mem = memoryCaches();
    const g = globalThis as { caches?: unknown };
    const before = g.caches;
    g.caches = mem;
    const waits: Promise<unknown>[] = [];
    const waitCtx = { waitUntil: (p: Promise<unknown>) => waits.push(p) };
    try {
      const old = makeWorker(assetsFor("1.0.0-aaaaaaaa"));
      const now = makeWorker(assetsFor("1.0.1-bbbbbbbb"));
      await old.fetch(new Request(`${ORIGIN}/svg/${P}`), env, waitCtx);
      await Promise.all(waits);
      expect([...mem.default.store.keys()]).toEqual([`${ORIGIN}/v/1.0.0-aaaaaaaa/svg/${P}`]);
      // Pretend the old compiler drew something else: the old Worker serves its cached copy...
      mem.default.store.set(`${ORIGIN}/v/1.0.0-aaaaaaaa/svg/${P}`, new Response("OLD DRAWING"));
      expect(await (await old.fetch(new Request(`${ORIGIN}/svg/${P}`), env, waitCtx)).text()).toBe("OLD DRAWING");
      // ...and the new one, sharing the same cache, never sees it.
      expect(await (await now.fetch(new Request(`${ORIGIN}/svg/${P}`), env, waitCtx)).text()).toBe(SVG);
    } finally {
      g.caches = before;
    }
  });

  it("a cache miss over the address's /svg/ rate is 429 E_RATE_LIMITED", async () => {
    const res = await get(`/svg/${P}`, {}, worker, { RATE_SVG: exhausted });
    expect(res.status).toBe(429);
    const out = (await res.json()) as Record<string, any>;
    expect(out.diagnostics[0]).toMatchObject({
      code: "E_RATE_LIMITED",
      message: `too many /svg/ requests from this address: this host answers at most ${SVG_PER_PERIOD} every ${RATE_PERIOD_SECONDS} s`,
    });
  });

  it.each(["svg", "dxf"])("/%s/ counts a leading BOM in the diagnostic span", async (route) => {
    const source = '\ufeffplan "厨房" { room at (0,0) size missing x 3000 }';
    const res = await get(`/${route}/${encodePlanHash(source)}`);
    expect(res.status).toBe(422);
    const { diagnostics } = (await res.json()) as { diagnostics: { code: string; span: number[] }[] };
    const start = source.indexOf("missing");
    expect(diagnostics[0]).toMatchObject({ code: "E_UNKNOWN_REF", span: [start, start + "missing".length] });
  });

  it("a plan that does not compile is 422 with its diagnostics, not an image", async () => {
    const res = await get(`/svg/${encodePlanHash('plan "Bad" { room at (0,0) size 0x0 }')}`);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
  });

  it("a payload that inflates past the cap is 413 E_INPUT_TOO_LARGE, inflated no further", async () => {
    const res = await get(`/svg/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES * 20))}`);
    expect(res.status).toBe(413);
    expect(((await res.json()) as Record<string, any>).diagnostics[0]).toMatchObject({
      code: "E_INPUT_TOO_LARGE",
      message: `source is more than ${SOURCE_CAP_BYTES} bytes; this host accepts at most ${SOURCE_CAP_BYTES}`,
    });
  });

  it("a payload one byte over the cap is 413 with the E_INPUT_TOO_LARGE envelope; at the cap it opens", async () => {
    const over = await get(`/svg/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES + 1))}`);
    expect(over.status).toBe(413);
    const body = (await over.json()) as Record<string, any>;
    expect(body.ok).toBe(false);
    expect(body.diagnostics[0]).toMatchObject({
      code: "E_INPUT_TOO_LARGE",
      message: `source is more than ${SOURCE_CAP_BYTES} bytes; this host accepts at most ${SOURCE_CAP_BYTES}`,
    });
    // At the cap the payload is read (a run of `#` is not a plan, so it is a 422, never a 413).
    expect((await get(`/svg/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES))}`)).status).toBe(422);
  });

  it("If-None-Match uses the weak comparison: W/ tags, lists and * all give 304", async () => {
    const etag = (await get(`/svg/${P}`)).headers.get("etag")!;
    for (const inm of [`W/${etag}`, `"zzz", ${etag}`, `"zzz",W/${etag}`, "*"]) {
      const res = await get(`/svg/${P}`, { headers: { "if-none-match": inm } });
      expect(res.status, inm).toBe(304);
    }
    expect((await get(`/svg/${P}`, { headers: { "if-none-match": '"zzz"' } })).status).toBe(200);
  });

  it("a malformed pin is a 404 with a JSON reason, never a 500", async () => {
    const res = await get(`/v/%E0%A4%A/svg/${P}`);
    expect(res.status).toBe(404);
    expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
  });

  it("the /svg/ refusals that need a decode write their reasons too: rate, inflate cap", async () => {
    points.length = 0;
    await get(`/svg/${P}`, {}, worker, { ...env, RATE_SVG: exhausted });
    await get(`/svg/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES * 20))}`);
    expect(points).toEqual([
      { blobs: ["refused", "rate-limited /svg/"], indexes: ["refused"] },
      { blobs: ["refused", "too-large payload"], indexes: ["refused"] },
    ]);
  });

  it("garbage is 400", async () => {
    expect((await get("/svg/not!base64")).status).toBe(400);
    expect((await get("/svg/AAAA")).status).toBe(400);
  });
});

describe.skipIf(!HAS_DEFLATE_RAW)("GET /dxf/<payload>, its storeys and the pinned /v/<render version>/dxf/…", () => {
  const get = (path: string, init: RequestInit = {}, w = worker, e: Env = env) =>
    w.fetch(new Request(`${ORIGIN}${path}`, init), e, ctx);
  const P = encodePlanHash(STUDIO);
  const dxfOf = (source: string) => toDxf(compile(source, { noCache: true }).scene!, { roomAreas: true });
  const DXF = dxfOf(STUDIO);
  const VILLA = read("examples/hillside-villa.arch");
  const V = encodePlanHash(VILLA);

  it("/dxf/ answers `toDxf`'s bytes, fresh for five minutes, with an ETag and the pinned path", async () => {
    const res = await get(`/dxf/${P}`);
    expect(res.status).toBe(200);
    // A download: the type, and a name to save it under.
    expect(res.headers.get("content-type")).toBe(DXF_CONTENT_TYPE);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="floorplan.dxf"');
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
    expect(res.headers.get("cache-control")).toBe(FRESH);
    expect(res.headers.get("etag")).toMatch(/^"[0-9a-f]{32}"$/);
    expect(res.headers.get("content-location")).toBe(`/v/${RV}/dxf/${P}`);
    const body = await res.text();
    expect(body).toBe(DXF);
    // The CLI's file: room areas on `A-AREA`, each closed, with the room's id and label as XDATA.
    expect(body).toContain("A-AREA");
    expect(body).toContain("ARCHLANG");
    // A trailing `.dxf` names the same file; HEAD has headers and no body.
    expect(await (await get(`/dxf/${P}.dxf`)).text()).toBe(DXF);
    const head = await get(`/dxf/${P}`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-disposition")).toBe('attachment; filename="floorplan.dxf"');
    expect(await head.text()).toBe("");
    // Any other method is refused before the payload is read.
    const post = await get(`/dxf/${P}`, { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");
  });

  it("the pinned path is the only immutable one, with the same bytes and the same ETag", async () => {
    const loose = await get(`/dxf/${P}`);
    const pinned = await get(`/v/${RV}/dxf/${P}`);
    expect(pinned.status).toBe(200);
    expect(pinned.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(pinned.headers.get("content-location")).toBeNull();
    expect(pinned.headers.get("etag")).toBe(loose.headers.get("etag"));
    expect(pinned.headers.get("content-disposition")).toBe('attachment; filename="floorplan.dxf"');
    expect(await pinned.text()).toBe(DXF);
  });

  it("the ETag names the compiler: another render version, another validator", async () => {
    const a = (await get(`/dxf/${P}`)).headers.get("etag");
    const b = (await get(`/dxf/${P}`, {}, makeWorker(assetsFor("9.9.9-ffffffff")))).headers.get("etag");
    expect(a).not.toBe(b);
    // And the format: the same payload's image is another representation, so another validator.
    expect(a).not.toBe((await get(`/svg/${P}`)).headers.get("etag"));
  });

  it("If-None-Match with the current ETag is 304 with no body", async () => {
    const etag = (await get(`/dxf/${P}`)).headers.get("etag")!;
    const res = await get(`/dxf/${P}`, { headers: { "if-none-match": etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
    // The image's validator for the same plan does not validate the file.
    const svgTag = (await get(`/svg/${P}`)).headers.get("etag")!;
    expect((await get(`/dxf/${P}`, { headers: { "if-none-match": svgTag } })).status).toBe(200);
  });

  it("a pin from another compiler redirects to the unpinned URL instead of serving new bytes under it", async () => {
    const res = await get(`/v/1.0.0-00000000/dxf/${P}`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`/dxf/${P}`);
    expect(res.headers.get("cache-control")).not.toMatch(/immutable/);
    // A storey's old pin goes to that storey, not to the lowest one.
    const storey = await get(`/v/1.0.0-00000000/dxf/L2/${V}`, { redirect: "manual" });
    expect(storey.status).toBe(302);
    expect(storey.headers.get("location")).toBe(`/dxf/L2/${V}`);
  });

  it("the edge cache is keyed by render version: a new compiler never reads the old one's file", async () => {
    const mem = memoryCaches();
    const g = globalThis as { caches?: unknown };
    const before = g.caches;
    g.caches = mem;
    const waits: Promise<unknown>[] = [];
    const waitCtx = { waitUntil: (p: Promise<unknown>) => waits.push(p) };
    try {
      const old = makeWorker(assetsFor("1.0.0-aaaaaaaa"));
      const now = makeWorker(assetsFor("1.0.1-bbbbbbbb"));
      await old.fetch(new Request(`${ORIGIN}/dxf/${P}`), env, waitCtx);
      await Promise.all(waits);
      expect([...mem.default.store.keys()]).toEqual([`${ORIGIN}/v/1.0.0-aaaaaaaa/dxf/${P}`]);
      // Pretend the old compiler wrote something else: the old Worker serves its cached copy...
      mem.default.store.set(`${ORIGIN}/v/1.0.0-aaaaaaaa/dxf/${P}`, new Response("OLD FILE"));
      const cached = await old.fetch(new Request(`${ORIGIN}/dxf/${P}`), env, waitCtx);
      expect(await cached.text()).toBe("OLD FILE");
      // ...and a cached file is not metered: an address out of its rate still gets it.
      const spent = await old.fetch(new Request(`${ORIGIN}/dxf/${P}`), { ...env, RATE_SVG: exhausted }, waitCtx);
      expect(await spent.text()).toBe("OLD FILE");
      // ...as a download still: a hit carries this route's headers, not the stored ones.
      expect(cached.headers.get("content-disposition")).toBe('attachment; filename="floorplan.dxf"');
      // ...and the new one, sharing the same cache, never sees it.
      expect(await (await now.fetch(new Request(`${ORIGIN}/dxf/${P}`), env, waitCtx)).text()).toBe(DXF);
      // The key holds the format and the storey: the image and each storey's file are entries of their own.
      mem.default.store.clear();
      waits.length = 0;
      await now.fetch(new Request(`${ORIGIN}/svg/${V}`), env, waitCtx);
      await now.fetch(new Request(`${ORIGIN}/dxf/${V}`), env, waitCtx);
      await now.fetch(new Request(`${ORIGIN}/dxf/L1/${V}`), env, waitCtx);
      await now.fetch(new Request(`${ORIGIN}/v/1.0.1-bbbbbbbb/dxf/L2/${V}.dxf`), env, waitCtx);
      await Promise.all(waits);
      expect([...mem.default.store.keys()].sort()).toEqual(
        [`/dxf/${V}`, `/dxf/L1/${V}`, `/dxf/L2/${V}`, `/svg/${V}`].map((t) => `${ORIGIN}/v/1.0.1-bbbbbbbb${t}`).sort(),
      );
    } finally {
      g.caches = before;
    }
  });

  it("a cache miss over the address's /dxf/ rate is 429 E_RATE_LIMITED", async () => {
    // One bucket with /svg/: the binding is `RATE_SVG`, and the refusal names both paths.
    const res = await get(`/dxf/${P}`, {}, worker, { RATE_SVG: exhausted });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(RATE_PERIOD_SECONDS));
    const out = (await res.json()) as Record<string, any>;
    expect(out.diagnostics[0]).toMatchObject({
      code: "E_RATE_LIMITED",
      message: `too many /dxf/ and /svg/ requests from this address: this host answers at most ${SVG_PER_PERIOD} every ${RATE_PERIOD_SECONDS} s`,
    });
    // The other limiters do not meter a file: an address out of /mcp or /check still gets one.
    expect((await get(`/dxf/${P}`, {}, worker, { RATE_MCP: exhausted, RATE_CHECK: exhausted })).status).toBe(200);
    // A validator match answers before the limiter is asked: 304 costs no compile.
    const etag = (await get(`/dxf/${P}`)).headers.get("etag")!;
    expect(
      (await get(`/dxf/${P}`, { headers: { "if-none-match": etag } }, worker, { RATE_SVG: exhausted })).status,
    ).toBe(304);
  });

  it("a plan that does not compile is 422 with its diagnostics, not a file", async () => {
    const res = await get(`/dxf/${encodePlanHash('plan "Bad" { room at (0,0) size 0x0 }')}`);
    expect(res.status).toBe(422);
    expect(res.headers.get("content-disposition")).toBeNull();
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { ok: boolean; diagnostics: unknown[] };
    expect(body.ok).toBe(false);
    expect(body.diagnostics.length).toBeGreaterThan(0);
  });

  it("a payload that inflates past the cap is 413 E_INPUT_TOO_LARGE, inflated no further", async () => {
    const res = await get(`/dxf/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES * 20))}`);
    expect(res.status).toBe(413);
    expect(((await res.json()) as Record<string, any>).diagnostics[0]).toMatchObject({
      code: "E_INPUT_TOO_LARGE",
      message: `source is more than ${SOURCE_CAP_BYTES} bytes; this host accepts at most ${SOURCE_CAP_BYTES}`,
    });
  });

  it("a payload one byte over the cap is 413 with the E_INPUT_TOO_LARGE envelope; at the cap it opens", async () => {
    const over = await get(`/dxf/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES + 1))}`);
    expect(over.status).toBe(413);
    const body = (await over.json()) as Record<string, any>;
    expect(body.ok).toBe(false);
    expect(body.diagnostics[0]).toMatchObject({
      code: "E_INPUT_TOO_LARGE",
      message: `source is more than ${SOURCE_CAP_BYTES} bytes; this host accepts at most ${SOURCE_CAP_BYTES}`,
    });
    // At the cap the payload is read (a run of `#` is not a plan, so it is a 422, never a 413).
    expect((await get(`/dxf/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES))}`)).status).toBe(422);
    // The payload's own length: one character over is refused, a trailing `.dxf` is not counted.
    expect((await get(`/dxf/${"A".repeat(MCP_PAYLOAD_CAP_CHARS + 1)}.dxf`)).status).toBe(413);
    expect((await get(`/dxf/${"A".repeat(MCP_PAYLOAD_CAP_CHARS)}.dxf`)).status).not.toBe(413);
  });

  it("If-None-Match uses the weak comparison: W/ tags, lists and * all give 304", async () => {
    const etag = (await get(`/dxf/${P}`)).headers.get("etag")!;
    for (const inm of [`W/${etag}`, `"zzz", ${etag}`, `"zzz",W/${etag}`, "*"]) {
      const res = await get(`/dxf/${P}`, { headers: { "if-none-match": inm } });
      expect(res.status, inm).toBe(304);
    }
    expect((await get(`/dxf/${P}`, { headers: { "if-none-match": '"zzz"' } })).status).toBe(200);
  });

  it("a malformed pin is a 404 with a JSON reason, never a 500", async () => {
    for (const path of [`/v/%E0%A4%A/dxf/${P}`, `/v/%E0%A4%A/dxf/L2/${V}`]) {
      const res = await get(path);
      expect(res.status, path).toBe(404);
      expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    }
  });

  it("the /dxf/ refusals that need a decode write their reasons too: rate, inflate cap", async () => {
    points.length = 0;
    await get(`/dxf/${P}`, {}, worker, { ...env, RATE_SVG: exhausted });
    await get(`/dxf/${encodePlanHash("#".repeat(SOURCE_CAP_BYTES * 20))}`);
    expect(points).toEqual([
      { blobs: ["refused", "rate-limited /dxf/"], indexes: ["refused"] },
      { blobs: ["refused", "too-large payload"], indexes: ["refused"] },
    ]);
    // A served file writes nothing: no data point names a download.
    points.length = 0;
    await get(`/dxf/${P}`);
    expect(points).toEqual([]);
  });

  it("garbage is 400", async () => {
    expect((await get("/dxf/not!base64")).status).toBe(400);
    expect((await get("/dxf/AAAA")).status).toBe(400);
    expect((await get("/dxf/")).status).toBe(400);
    expect((await get("/dxf/L2/not!base64")).status).toBe(400);
  });

  it("each storey of a plan with several is its own file, named as the CLI names it", async () => {
    const pages = compile(VILLA, { noCache: true }).pages!;
    expect(pages.map((p) => p.level)).toEqual([1, 2]);
    const files = pages.map((p) => toDxf(p.scene, { roomAreas: true }));
    expect(files[0]).not.toBe(files[1]);
    const tags = new Set<string>();
    for (const [i, page] of pages.entries()) {
      const res = await get(`/dxf/L${page.level}/${V}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="floorplan.L${page.level}.dxf"`);
      expect(res.headers.get("content-location")).toBe(`/v/${RV}/dxf/L${page.level}/${V}`);
      expect(await res.text()).toBe(files[i]);
      const pinned = await get(`/v/${RV}/dxf/L${page.level}/${V}.dxf`);
      expect(pinned.headers.get("cache-control")).toBe(IMMUTABLE);
      expect(pinned.headers.get("etag")).toBe(res.headers.get("etag"));
      expect(await pinned.text()).toBe(files[i]);
      tags.add(res.headers.get("etag")!);
    }
    // No level: the lowest storey, as /svg/ draws, under the plain name and a validator of its own.
    const lowest = await get(`/dxf/${V}`);
    expect(lowest.headers.get("content-disposition")).toBe('attachment; filename="floorplan.dxf"');
    expect(await lowest.text()).toBe(files[0]);
    tags.add(lowest.headers.get("etag")!);
    expect(tags.size).toBe(3);
    // A storey's validator does not validate another storey.
    const l1 = (await get(`/dxf/L1/${V}`)).headers.get("etag")!;
    expect((await get(`/dxf/L2/${V}`, { headers: { "if-none-match": l1 } })).status).toBe(200);
  });

  it("a level the plan does not have is a 404 that names the levels it has; a level that is no number names no storey", async () => {
    const missing = await get(`/dxf/L3/${V}`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toEqual({ ok: false, error: "this plan has no level 3: its levels are 1, 2" });
    // A plan without `level` blocks has one storey and no level to ask for.
    expect(await (await get(`/dxf/L1/${P}`)).json()).toEqual({
      ok: false,
      error: "this plan has one storey and no level 1: GET /dxf/<payload>",
    });
    // One `level` block: that level is a file, and the same bytes as the plain path.
    const flat = read("examples/showcase/city-apartment.arch");
    const F = encodePlanHash(flat);
    expect(await (await get(`/dxf/L4/${F}`)).text()).toBe(await (await get(`/dxf/${F}`)).text());
    expect((await get(`/dxf/L1/${F}`)).status).toBe(404);
    // Only one spelling per level. A canonical number missing from this plan also returns 404.
    for (const level of ["02", "+2", "2.0", "-0", "1e1", "two", "", "1234567890123456", "%32"]) {
      const res = await get(`/dxf/L${level}/${V}`);
      expect(res.status, `L${level}`).toBe(level === "" ? 400 : 404);
      if (level === "1234567890123456") expect(await res.text()).toContain("this plan has no level 1234567890123456");
    }
    // Basements and a ground floor numbered 0 are levels.
    // A level past six digits is one too (the language caps none).
    const tower = 'plan "Tower" {\n  level 1000000 { room at (0,0) size 4000x3000 label "Sky" }\n}\n';
    const high = await get(`/dxf/L1000000/${encodePlanHash(tower)}`);
    expect(high.status).toBe(200);
    expect(high.headers.get("content-disposition")).toBe('attachment; filename="floorplan.L1000000.dxf"');
    const cellar =
      'plan "Cellar" {\n  level -1 { room at (0,0) size 4000x3000 label "Store" }\n  level 0 { room at (0,0) size 4000x3000 label "Hall" }\n}\n';
    const C = encodePlanHash(cellar);
    const cellarPages = compile(cellar, { noCache: true }).pages!;
    expect(cellarPages.map((p) => p.level)).toEqual([-1, 0]);
    for (const page of cellarPages) {
      const res = await get(`/dxf/L${page.level}/${C}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="${dxfFileName(page.level)}"`);
      expect(await res.text()).toBe(toDxf(page.scene, { roomAreas: true }));
    }
    // An error anywhere in the plan is a 422 on every storey's path, before any storey is looked up.
    const bad = encodePlanHash('plan "Bad" { room at (0,0) size 0x0 }');
    expect((await get(`/dxf/L9/${bad}`)).status).toBe(422);
  });

  it("serves canonical 16-digit safe levels and rejects unsafe or alternate spellings", async () => {
    const levels = [Number.MIN_SAFE_INTEGER, 0, 999999999999999, 1000000000000000, Number.MAX_SAFE_INTEGER];
    const source = `plan "p" { ${levels.map((n, i) => `level ${n} {room at (0,0) size 3000x400${i}}`).join(" ")} }`;
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source } }));
    expect(out.dxf.levels).toEqual(levels);
    const path = new URL(out.dxf.url).pathname;
    const payload = path.slice(path.lastIndexOf("/") + 1);
    const pages = compile(source, { noCache: true }).pages!;
    for (const [i, level] of levels.entries()) {
      const res = await get(`/dxf/L${level}/${payload}`);
      expect(res.status, String(level)).toBe(200);
      expect(await res.text()).toBe(toDxf(pages[i]!.scene, { roomAreas: true }));
    }
    for (const level of ["02", "9007199254740992", "-9007199254740992", "10000000000000000"]) {
      const invalid = await get(`/dxf/L${level}/${payload}`);
      expect(invalid.status).toBe(404);
      expect(await invalid.json()).toMatchObject({ error: expect.stringContaining("not a level number") });
    }
  });

  it("the URL `link` returns downloads the file, and each level it lists is reachable", async () => {
    const out = toolText(await rpc("tools/call", { name: "link", arguments: { source: VILLA } }));
    const url = new URL(out.dxf.url);
    expect(url.origin).toBe(ORIGIN);
    expect(await (await get(url.pathname)).text()).toBe(dxfOf(VILLA));
    expect(out.dxf.storeys).toBe(out.dxf.levels.length);
    // The rule the description gives: `L<level>/` before the last path segment.
    const at = url.pathname.lastIndexOf("/") + 1;
    for (const level of out.dxf.levels as number[]) {
      const res = await get(`${url.pathname.slice(0, at)}L${level}/${url.pathname.slice(at)}`);
      expect(res.status, `level ${level}`).toBe(200);
      expect(res.headers.get("content-disposition")).toBe(`attachment; filename="floorplan.L${level}.dxf"`);
    }
  });
});

describe("GET /.well-known/openai-apps-challenge (OpenAI domain verification)", () => {
  const TOKEN = "challenge-token-for-test";
  const get = (e: Env, method = "GET") =>
    worker.fetch(new Request(`${ORIGIN}${OPENAI_CHALLENGE_PATH}`, { method }), e, ctx);

  it("answers the configured token, exactly, as text/plain, and records nothing", async () => {
    expect(OPENAI_CHALLENGE_PATH).toBe("/.well-known/openai-apps-challenge");
    points.length = 0;
    const res = await get({ ...env, OPENAI_APPS_CHALLENGE: TOKEN });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe(TOKEN);
    const head = await get({ ...env, OPENAI_APPS_CHALLENGE: TOKEN }, "HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(points).toEqual([]);
  });

  it("is a 404 while the token is unset or empty, and for any other method", async () => {
    for (const e of [env, { ...env, OPENAI_APPS_CHALLENGE: "" }]) {
      const res = await get(e);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("not found\n");
    }
    expect((await get({ ...env, OPENAI_APPS_CHALLENGE: TOKEN }, "POST")).status).toBe(404);
  });
});

describe("configuration laws", () => {
  /** wrangler.jsonc as data: `//` line comments removed (none of these files puts `//` in a string). */
  const jsonc = (rel: string) => JSON.parse(read(rel).replace(/^\s*\/\/.*$/gm, ""));
  const w = jsonc("packages/mcp-worker/wrangler.jsonc");

  it("docs only has an asset fallback and only the playground has worker-first routes (ADRs 0019 and 0034)", () => {
    const docs = jsonc("docs-site/wrangler.jsonc");
    expect(docs).toEqual(DOCS_WORKER_CONFIG);
    expect(docs.assets.run_worker_first).toBeUndefined();
    expect(docs.compatibility_flags).toBeUndefined();
    expect(docs.cache).toBeUndefined();
    const playground = jsonc("playground/wrangler.jsonc");
    expect(playground.main).toBe("worker/index.ts");
    expect(playground.assets.run_worker_first).toEqual(["/s/*", "/api/*"]);
    expect(w.main).toBe("dist/worker.js");
  });

  it("carries no account id or route and disables the alternate workers.dev hostname", () => {
    expect(w.account_id).toBeUndefined();
    expect(w.routes).toBeUndefined();
    expect(w.route).toBeUndefined();
    expect(w.workers_dev).toBe(false);
    expect(w.observability).toEqual({ enabled: false });
  });

  it("declares one plain var, the OpenAI domain-verification token (a public string, never a secret)", () => {
    expect(Object.keys(w.vars)).toEqual(["OPENAI_APPS_CHALLENGE"]);
    expect(typeof w.vars.OPENAI_APPS_CHALLENGE).toBe("string");
  });

  it("bounds spend: a CPU limit per request, and the rate limiters at the numbers the code states", () => {
    expect(w.limits.cpu_ms).toBeGreaterThan(0);
    expect(w.limits.cpu_ms).toBeLessThanOrEqual(30000);
    const byName = Object.fromEntries(
      (w.ratelimits as Array<{ name: string; simple: { limit: number; period: number } }>).map((r) => [
        r.name,
        r.simple,
      ]),
    );
    expect(byName).toEqual({
      RATE_MCP: { limit: MCP_PER_PERIOD, period: RATE_PERIOD_SECONDS },
      RATE_SVG: { limit: SVG_PER_PERIOD, period: RATE_PERIOD_SECONDS },
      RATE_CHECK: { limit: CHECK_PER_PERIOD, period: RATE_PERIOD_SECONDS },
    });
  });
});

describe("the hosted wording of the shell fixes: no npx where there is no shell", () => {
  const NPX = /\bnpx\b/;
  const TOO_LARGE = HOSTED_REFUSAL_FIXES.E_INPUT_TOO_LARGE!.hosted;
  const RATE = HOSTED_REFUSAL_FIXES.E_RATE_LIMITED!.hosted;

  it("a refusal for size carries the hosted fix, in a tool result and in a 413", async () => {
    const res = await rpc("tools/call", { name: "compile", arguments: { source: "x".repeat(SOURCE_CAP_BYTES + 1) } });
    const fix = toolText(res).diagnostics[0].fix as string;
    expect(fix).toBe(TOO_LARGE);
    expect(fix).not.toMatch(NPX);
    const big = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "compile", arguments: { source: "\u0001".repeat(BODY_CAP_BYTES / 5) } },
    });
    expect(big.status).toBe(413);
    const msg = (await big.json()) as Record<string, any>;
    expect(msg.error.data.diagnostics[0].fix).toBe(TOO_LARGE);
  });

  it("a refusal for rate carries the hosted fix on /mcp and /svg/", async () => {
    const mcp = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, worker, {
      RATE_MCP: exhausted,
    });
    const msg = (await mcp.json()) as Record<string, any>;
    expect(msg.error.data.diagnostics[0].fix).toBe(RATE);
    const svg = await worker.fetch(
      new Request(`${ORIGIN}/svg/${encodePlanHash(TINY)}`),
      { RATE_SVG: exhausted } as never,
      ctx,
    );
    expect(svg.status).toBe(429);
    const out = (await svg.json()) as Record<string, any>;
    expect(out.diagnostics[0].fix).toBe(RATE);
    expect(JSON.stringify(msg) + JSON.stringify(out)).not.toMatch(NPX);
  });

  it("explain words all shell fixes for the hosted surface and returns every other entry as catalogued", async () => {
    for (const [code, row] of Object.entries(HOSTED_REFUSAL_FIXES)) {
      const out = toolText(await rpc("tools/call", { name: "explain", arguments: { code } }));
      expect(out.entry).toEqual(inToolWords({ ...ERROR_CATALOG[code], fix: row.hosted }));
      expect(out.entry.fix).not.toMatch(/`npm\b|--install|--import-root/);
      expect(JSON.stringify(out)).not.toMatch(NPX);
    }
    // Every catalogue code: no `npx` in what the hosted surface returns, and only the table's rows differ.
    for (const code of Object.keys(ERROR_CATALOG)) {
      if (Object.hasOwn(HOSTED_REFUSAL_FIXES, code)) continue;
      const out = toolText(await rpc("tools/call", { name: "explain", arguments: { code } }));
      expect(out.entry, code).toEqual(inToolWords(ERROR_CATALOG[code]));
      expect(JSON.stringify(out.entry), code).not.toMatch(NPX);
    }
  }, 60_000);
});

it("checks the advertised keys through stdio and the local Worker before a constraint can disappear", async () => {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const server = createServer();
  await server.connect(stdioTransport(stdin, stdout));
  const lines = createInterface({ input: stdout })[Symbol.asyncIterator]();
  const stdio = async (method: string, params: object) => {
    stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n");
    const reply = JSON.parse((await lines.next()).value);
    expect(reply.error).toBeUndefined();
    return reply.result;
  };
  const source = `plan "P" {
    units mm
    north up
    room id=b at (4000,0) size 4000x3000 label "Bedroom"
    room id=s at (0,0) size 4000x3000 label "Study"
    walls from rooms exterior 200 partition 100
    door between b and s at center width 900 swing into b
    door on s.bottom at center width 900 swing into s
    window on b.top at center width 1200
  }`;
  try {
    for (const send of [stdio, rpc]) {
      const { tools } = await send("tools/list", {});
      const keys = (name: string) =>
        Object.keys(tools.find((t: { name: string }) => t.name === name).inputSchema.properties);
      expect(keys("validate")).toContain("intent");
      expect(keys("validate")).not.toContain("intents");
      expect(keys("describe")).not.toContain("facts");
      const call = async (args: object, name = "validate", meta = {}) =>
        toolText(await send("tools/call", { name, arguments: { source, ...args }, ...meta }));
      const plain = await call({});
      expect(plain).toMatchObject({ ok: true });
      expect(plain).not.toHaveProperty("intent");
      expect(plain).not.toHaveProperty("ignored_arguments");
      expect(await call({}, "validate", { _meta: { progressToken: 3 } })).toEqual(plain);
      expect(await call({ intents: { rooms: 99 } })).toMatchObject({
        ok: false,
        error_kind: "arguments",
        error: expect.stringContaining("`intent`"),
      });
      for (const rooms of [99, 2]) {
        const ok = rooms === 2;
        expect(await call({ intent: { rooms } })).toMatchObject({ ok, intent: { total: 1, ok } });
      }
      expect(await call({ intent: { roomz: 2 } })).toMatchObject({
        error_kind: "arguments",
        intentErrors: [expect.stringContaining("roomz")],
      });
      const facts = await call({ facts: "walls" }, "describe");
      expect(facts).toMatchObject({ ok: true, ignored_arguments: ["facts"] });
      expect(facts).not.toHaveProperty("walls");
      expect(await call({ unexpected_key: "never echo this" })).toEqual({
        ...plain,
        ignored_arguments: ["unexpected_key"],
      });
    }
  } finally {
    await server.close();
    stdin.end();
    stdout.end();
  }
});
