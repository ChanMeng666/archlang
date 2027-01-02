/**
 * The stdio server's cap on plan text (RM9.159, RM-D438): 4 MiB of UTF-8, checked before anything is
 * parsed. The core is mocked to count every entry that reads a plan's text, so "before" is a fact
 * about calls and not about time.
 */
import { PassThrough } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_CATALOG } from "@chanmeng666/archlang";
import { AST_RESPONSE_CAP_BYTES, sha256Hex, STDIO_SOURCE_CAP_BYTES } from "../src/tools.js";
import { createServer, STDIO_MESSAGE_CAP_BYTES, stdioTransport } from "../src/server.js";
import { call, connect, payload, TINY } from "./helpers.js";
import { replyText } from "../src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

const read = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = (await importOriginal()) as Record<string, unknown>;
  const spied = Object.fromEntries(
    Object.entries(core).map(([name, value]) => {
      // What the refusal itself is made of. Every other function of the core is counted.
      if (typeof value !== "function" || name === "inputTooLarge" || name === "diagnosticToJson") return [name, value];
      const fn = value as (...args: unknown[]) => unknown;
      return [
        name,
        (...args: unknown[]) => {
          read.calls.push(name);
          return fn(...args);
        },
      ];
    }),
  );
  return { ...core, ...spied };
});
beforeEach(() => {
  read.calls = [];
});

const CAP = 4 * 1024 * 1024;
/** `TINY` padded to exactly `bytes` with one trailing comment of `unit`, then ASCII. */
const padded = (bytes: number, unit = "x"): string => {
  const room = bytes - Buffer.byteLength(TINY) - 1;
  const n = Math.floor(room / Buffer.byteLength(unit));
  return `${TINY}#${unit.repeat(n)}${"x".repeat(room - n * Buffer.byteLength(unit))}`;
};
const refusal = (argument: string, size: string) => ({
  ok: false,
  error_kind: "arguments",
  argument,
  error: `${argument} is ${size} bytes; this host accepts at most ${CAP}`,
  diagnostics: [
    { code: "E_INPUT_TOO_LARGE", severity: "error", fix: inToolWords(ERROR_CATALOG.E_INPUT_TOO_LARGE!).fix },
  ],
});

describe("the stdio server's source cap", () => {
  it("is 4 MiB, the cap on an `ast` reply", () => {
    expect([STDIO_SOURCE_CAP_BYTES, AST_RESPONSE_CAP_BYTES]).toEqual([CAP, CAP]);
  });

  // `é` is 2 bytes, `房` 3, `𝄞` 4 (two UTF-16 code units): counting characters or code units passes them all.
  for (const unit of ["x", "é", "房", "𝄞"])
    it(`accepts exactly 4 MiB and refuses one byte more (${unit})`, async () => {
      const client = await connect();
      const at = padded(CAP, unit);
      expect(Buffer.byteLength(at)).toBe(CAP);
      expect((await call(client, "ast", { source: at })).ok).toBe(true);
      expect(read.calls).toContain("parse");
      read.calls = [];
      const over = padded(CAP + 1, unit);
      expect(Buffer.byteLength(over)).toBe(CAP + 1);
      const out = await call(client, "ast", { source: over });
      expect(out).toMatchObject(refusal("source", String(CAP + 1)));
      expect(out.source_hash).toBe(await sha256Hex(over));
      expect(read.calls).toEqual([]);
    }, 30000);

  it("refuses 11 MB of statements with no call into the core", async () => {
    const line = "let b = [1,2,3,4,5,6,7,8,9]\n";
    const source = line.repeat(Math.ceil(11_000_000 / line.length));
    const out = await call(await connect(), "ast", { source });
    expect(out).toMatchObject(refusal("source", String(source.length)));
    expect(read.calls).toEqual([]);
  }, 30000);

  // The SDK's transport closes the connection, unanswered, at 10 MiB a message unless told otherwise,
  // and the in-memory transport of the other tests has no such limit.
  it("answers over the stdio transport itself: 11 MB refused by name, two plans at the cap served, over 16 MiB closed", async () => {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    const server = createServer();
    await server.connect(stdioTransport(stdin, stdout));
    let replied: (line: string) => void = () => {};
    let text = "";
    stdout.on("data", (chunk: Buffer) => {
      text += chunk.toString("utf8");
      if (text.endsWith("\n")) replied(text);
    });
    const send = async (id: number, method: string, params: object) => {
      text = "";
      const line = new Promise<string>((done) => {
        replied = done;
      });
      stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      return JSON.parse(await line) as { result: unknown };
    };
    await send(1, "initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "t", version: "0" },
    });
    stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const source = padded(11_000_000);
    const refused = await send(2, "tools/call", { name: "ast", arguments: { source } });
    expect(payload(refused.result)).toMatchObject(refusal("source", "11000000"));
    // A line end is two bytes of JSON: 8 MiB for the first plan and 4 MiB for the second, each at the cap.
    const at = TINY + "\n".repeat(CAP - TINY.length);
    const served = await send(3, "tools/call", { name: "impact", arguments: { source: at, against: padded(CAP) } });
    expect(payload(served.result)).toMatchObject({ ok: true, changed: [] });
    // Past the transport's own limit the SDK closes the connection and answers nothing.
    expect(STDIO_MESSAGE_CAP_BYTES).toBe(16 * 1024 * 1024);
    text = "";
    const closed = new Promise<void>((done) => {
      server.server.onclose = done;
    });
    stdin.write("x".repeat(STDIO_MESSAGE_CAP_BYTES + 1));
    await closed;
    expect(text).toBe("");
  }, 60000);

  it("holds every tool that takes a `source`", async () => {
    const client = await connect();
    const source = padded(CAP + 1);
    const { tools } = await client.listTools();
    const takers = tools.filter((t) => t.inputSchema.properties?.source !== undefined).map((t) => t.name);
    expect(takers.length).toBeGreaterThan(10);
    const more: Record<string, Record<string, unknown>> = {
      score: { brief: {} },
      complete: { at: 0 },
      impact: { against: TINY },
      edit: { expected_hash: "", room: "a", set: "size.w=1", old: "1" },
    };
    for (const name of takers) {
      const out = await call(client, name, { source, ...more[name] });
      expect(out, name).toMatchObject(refusal("source", String(CAP + 1)));
      // `edit` gives a `reason` on every refusal.
      if (name === "edit") expect(out).toMatchObject({ written: false, reason: "source-too-large" });
    }
    expect(read.calls).toEqual([]);
  }, 60000);

  it("holds `impact`'s `against` and `compile`'s `plan_json`", async () => {
    const client = await connect();
    const against = await call(client, "impact", { source: TINY, against: padded(CAP + 1) });
    expect(against).toMatchObject(refusal("against", String(CAP + 1)));
    // Compact JSON of `{"title":"…"}` is 12 bytes around the text.
    const json = (bytes: number) => ({ title: "x".repeat(bytes - 12) });
    expect(Buffer.byteLength(JSON.stringify(json(CAP)))).toBe(CAP);
    const over = await call(client, "compile", { plan_json: json(CAP + 1) });
    expect(over).toMatchObject(refusal("plan_json", `more than ${CAP}`));
    expect(read.calls).toEqual([]);
    await call(client, "compile", { plan_json: json(CAP) });
    expect(read.calls).toContain("planFromJson");
  }, 30000);

  it("a `plan_json` nested 20,000 deep reaches the core's own checks, not `internal`", async () => {
    let deep: unknown = 1;
    for (let i = 0; i < 20_000; i++) deep = [deep];
    const out = await call(await connect(), "compile", { plan_json: { title: deep } });
    expect(out.ok).toBe(false);
    expect(out.error_kind).not.toBe("internal");
  }, 30000);
});
