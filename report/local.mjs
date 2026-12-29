// Run from the repository root with node --import tsx after building both packages.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { runCli } from "../src/cli/run.ts";

export const hash = (text) => createHash("sha256").update(text).digest("hex");
export const room = 'plan "P" { room id=a at (0,0) size 3000x3000 }';
export const log = (...args) => console.log(...args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))));

export async function local(test) {
  const client = new Client({ name: "local-comparison", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["packages/mcp/dist/server.js"] });
  let dir;
  let calls = 0,
    runs = 0,
    paths = 0;
  try {
    await client.connect(transport);
    const file = (name, contents) => {
      dir ??= mkdtempSync("report/.inputs-");
      const path = join(dir, name);
      writeFileSync(path, contents);
      return path;
    };
    const checkPaths = (where, text) => {
      if (
        text.includes(process.cwd()) ||
        /(?:file:\/\/\/|\/(?:home|Users|workspace|tmp|root|opt|usr|private|var)\/|[A-Z]:\\\\)/u.test(text)
      ) {
        paths++;
        log("review path", where); // Never echo a machine's path.
      }
    };
    const raw = async (name, args) => {
      const response = await client.callTool({ name, arguments: args });
      calls++;
      checkPaths(name, JSON.stringify(response));
      return response;
    };
    const call = async (name, args) => {
      const r = await raw(name, args);
      assert(!r.isError, name + " unexpected SDK error");
      const data = JSON.parse(r.content[0].text);
      if (typeof args.source === "string") assert.equal(data.source_hash, hash(args.source), name);
      if (data.source !== undefined || data.formatted !== undefined)
        assert.equal(data.output_hash, hash(data.source ?? data.formatted), name);
      if (data.ok && data.format === "png") {
        const image = Buffer.from(r.content[1].data, "base64");
        assert.deepEqual(
          [data.width, data.height, data.bytes],
          [image.readUInt32BE(16), image.readUInt32BE(20), image.length],
        );
        data.imageDigest = hash(image);
      }
      return data;
    };
    const cli = async (argv, source = "", json = true) => {
      const out = [],
        err = [];
      const sink = (buf) => ({ write: (b) => buf.push(Buffer.from(b)) });
      const status = await runCli(json ? [...argv, "--json"] : argv, {
        readStdin: () => Buffer.from(source),
        env: process.env,
        cwd: () => process.cwd(),
        stdout: sink(out),
        stderr: sink(err),
      });
      runs++;
      const bytes = Buffer.concat(out),
        stderr = Buffer.concat(err).toString();
      return { status, stderr, bytes, data: json && bytes.length ? JSON.parse(bytes.toString()) : undefined };
    };
    const tools = (await client.listTools({})).tools;
    checkPaths("tools/list", JSON.stringify(tools));
    await test({ client, tools, cli, file, call, raw, checkPaths });
    log({ calls, cli: runs, paths });
  } finally {
    await client.close();
    if (dir) {
      for (const name of readdirSync(dir)) unlinkSync(join(dir, name));
      rmdirSync(dir);
    }
  }
}
