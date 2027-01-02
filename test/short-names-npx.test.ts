/** The Python package `archlang` under this machine's real npx and a registry on 127.0.0.1: npx must not look around it. */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../short-names/pypi/src", import.meta.url));
const NAME = "@chanmeng666/archlang";
const windows = process.platform === "win32";
const probe = spawnSync(
  windows ? "python" : "python3",
  ["-c", "import sys; print(sys.executable); sys.exit(sys.version_info < (3, 9))"],
  { encoding: "utf8", timeout: 10_000 },
);
const available = probe.status === 0;
if (!available) console.warn("short-names/pypi: Python 3.9 or later unavailable, skipping");

/** A gzipped tar of `files` under `package/`, as npm packs one. */
function tarball(files: Record<string, string>): Buffer {
  const out = Object.entries(files).flatMap(([name, text]) => {
    const body = Buffer.from(text);
    const head = Buffer.alloc(512);
    const octal = (n: number, width: number) => `${n.toString(8).padStart(width, "0")}\0`;
    head.write(`package/${name}`, 0);
    head.write(octal(0o755, 7), 100);
    head.write(octal(0, 7), 108);
    head.write(octal(0, 7), 116);
    head.write(octal(body.length, 11), 124);
    head.write(octal(0, 11), 136);
    head.write(" ".repeat(8), 148);
    head.write("0", 156);
    head.write("ustar\u000000", 257);
    head.write(
      `${octal(
        head.reduce((a, b) => a + b, 0),
        6,
      )} `,
      148,
    );
    return [head, body, Buffer.alloc((512 - (body.length % 512)) % 512)];
  });
  return gzipSync(Buffer.concat([...out, Buffer.alloc(1024)]));
}

describe.skipIf(!available && !process.env.CI)("the Python entry point under the real npx", { timeout: 90_000 }, () => {
  let dir: string;
  let server: Server;
  const manifest = { name: NAME, version: "1.999.0", bin: { archlang: "cli.js", arch: "cli.js" } };
  const tgz = tarball({
    "package.json": JSON.stringify(manifest),
    "cli.js":
      "#!/usr/bin/env node\nconsole.log(JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));\nprocess.exitCode = 7;\n",
  });

  beforeAll(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "short-names-npx-")));
    server = createServer((req, res) => {
      if (req.url?.endsWith(".tgz")) return void res.end(tgz);
      if (!decodeURIComponent(req.url ?? "").endsWith(NAME)) return void res.writeHead(404).end("{}");
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/a.tgz`;
      const dist = { tarball: url, integrity: `sha512-${createHash("sha512").update(tgz).digest("base64")}` };
      const { version } = manifest;
      const versions = { [version]: { ...manifest, dist } };
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ name: NAME, "dist-tags": { latest: version }, versions }));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  });
  afterAll(() => {
    server?.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  it("runs the npm package where the project, its node_modules, the global folder and the PATH all offer another", async () => {
    // This repository before `npm ci`: the right name, a version in the range, and no command built.
    const unbuilt = JSON.stringify({ name: NAME, version: "1.998.0", bin: { archlang: "missing.js" } });
    const project = join(dir, "项目 a");
    const global = join(dir, "global");
    for (const at of [
      project,
      join(project, "node_modules", NAME),
      join(global, windows ? "" : "lib", "node_modules", NAME),
    ]) {
      mkdirSync(at, { recursive: true });
      writeFileSync(join(at, "package.json"), unbuilt);
    }
    // The Python command itself, on the PATH and, as in a Scripts folder on Windows, in the current folder.
    for (const at of [join(dir, "bin"), project]) {
      mkdirSync(at, { recursive: true });
      for (const name of ["archlang", "arch"]) {
        writeFileSync(join(at, name), "#!/bin/sh\necho found another\nexit 98\n");
        chmodSync(join(at, name), 0o755);
        writeFileSync(join(at, `${name}.cmd`), "@echo found another\r\n@exit /b 98\r\n");
      }
    }
    const outer = Object.entries(process.env).filter(([k]) => !/^(?:path|npm_.*|.*_proxy)$/i.test(k));
    const child = spawn(probe.stdout.trim(), ["-m", "archlang", "lint", "平 面.arch", "", "a&b^c"], {
      cwd: project,
      env: {
        ...Object.fromEntries(outer),
        PATH: [join(dir, "bin"), dirname(process.execPath), process.env.PATH].join(delimiter),
        PYTHONPATH: SRC,
        PYTHONDONTWRITEBYTECODE: "1",
        npm_config_registry: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        npm_config_cache: join(dir, "cache"),
        npm_config_userconfig: join(dir, "npmrc"),
        npm_config_prefix: global,
      },
    });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (t) => {
      out += t;
    });
    child.stderr.setEncoding("utf8").on("data", (t) => {
      err += t;
    });
    child.stdin.end();
    const code = await new Promise((done) => child.on("close", done));
    expect(out, err).toContain("{");
    const { cwd, args } = JSON.parse(out) as { cwd: string; args: string[] };
    expect(realpathSync.native(cwd)).toBe(realpathSync.native(project));
    expect(args).toEqual(["lint", "平 面.arch", "", "a&b^c"]);
    expect(code).toBe(7);
  });
});
