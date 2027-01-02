/**
 * WS-F2/F3 — the BUILT extension bundle, exercised as a real process.
 *
 * `handlers.test.ts` proves the logic; this file proves the artifact. Everything
 * here runs against `dist/server.js` — the exact file the .vsix ships — so it
 * catches what a unit test structurally cannot: a bundle that does not start, a
 * transport that is not wired, a capability the server forgets to advertise, and
 * (F3) a bundle that inlined a STALE core.
 *
 * Transport: the extension itself launches the server over node-IPC, but
 * `createConnection()` picks its transport off `argv`, so the
 * same bundle answers `--stdio` with no source change. That is what makes it
 * drivable from a test — spawn it, and speak LSP over its stdin/stdout with
 * `vscode-languageserver-protocol`'s stream reader/writer.
 *
 * GATE: these need `npm run vscode:build:only` to have run. A missing bundle is a
 * VISIBLE skip locally and a HARD FAILURE once CI has built the repo, so the
 * suite can never go green having asserted nothing — the same rule
 * `test/visual.test.ts` applies to its optional raster dep. See BUNDLE_REQUIRED.
 *
 * For these to actually RUN in CI, the `builds` job (which is what builds the
 * extension) must invoke them — `npx vitest run editors/vscode` after its
 * "Build VS Code extension" step. The plain test matrix builds nothing and will
 * skip this file by design.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compile } from "@chanmeng666/archlang";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  CodeAction,
  CodeActionRequest,
  CodeActionTriggerKind,
  CompletionRequest,
  DidCloseTextDocumentNotification,
  DidChangeConfigurationNotification,
  DidChangeTextDocumentNotification,
  DidOpenTextDocumentNotification,
  ExitNotification,
  HoverRequest,
  InitializeRequest,
  InitializedNotification,
  PublishDiagnosticsNotification,
  ShutdownRequest,
  type PublishDiagnosticsParams,
} from "vscode-languageserver-protocol";
// `/node.js`, not `/node`: the package publishes no `exports` map, and ESM does
// no extension guessing for a bare subpath.
import {
  createProtocolConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-languageserver-protocol/node.js";

const EXT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = join(EXT_ROOT, "..", "..");
const SERVER_BUNDLE = join(EXT_ROOT, "dist", "server.js");
const HAS_BUNDLE = existsSync(SERVER_BUNDLE);

/**
 * When is a missing bundle a FAILURE rather than a skip?
 *
 * Not simply "in CI": the test matrix runs `npm test` on a fresh checkout with
 * nothing built at all, so there is legitimately no bundle to find there and
 * demanding one would fail every leg. The distinguishing fact is whether the repo
 * has been BUILT — the `builds` job builds the core first and then every
 * workspace, so a present core `dist/` with an absent extension `dist/` means the
 * extension build is broken, which must fail loudly instead of skipping.
 */
const BUNDLE_REQUIRED = !!process.env.CI && existsSync(join(REPO_ROOT, "dist", "index.js"));

/**
 * The version of `@chanmeng666/archlang` that npm resolved FOR THIS WORKSPACE —
 * the one esbuild inlines. Deliberately not the repo root's `package.json`: the
 * bundle contains whatever `node_modules` resolution found, and in a monorepo
 * those two only coincide because the workspace link points at the root. Resolved
 * by walking the `node_modules` chain, because the core's `exports` map publishes
 * neither `./package.json` nor a `require` condition.
 */
function resolvedCoreVersion(): string {
  let dir = EXT_ROOT;
  for (;;) {
    const candidate = join(dir, "node_modules", "@chanmeng666", "archlang", "package.json");
    if (existsSync(candidate)) return (JSON.parse(readFileSync(candidate, "utf8")) as { version: string }).version;
    const parent = dirname(dir);
    if (parent === dir) throw new Error("cannot resolve @chanmeng666/archlang — run `npm install` at the repo root");
    dir = parent;
  }
}

/**
 * Declare the missing-bundle outcome for one suite: a hard failure under CI, a
 * visible (named) skip locally. Returns true when the suite must not continue.
 */
function gated(): boolean {
  if (HAS_BUNDLE) return false;
  const gate = "editors/vscode/dist/server.js is built";
  if (BUNDLE_REQUIRED) {
    it(gate, () => {
      throw new Error(
        "dist/server.js missing although the core is built — `npm run vscode:build:only` did not " +
          "run, or failed. Nothing about the shipped bundle was verified.",
      );
    });
  } else {
    it.skip(`${gate} (absent locally — run \`npm run vscode:build:only\`)`, () => {});
  }
  return true;
}

const BROKEN = ['plan "E" {', "  units mm", "  room id=r at (0,0) size 0x1000", "}"].join("\n");
const DOC_URI = "file:///archlang-stdio-smoke.arch";

describe("LSP server bundle — stdio round trip", () => {
  if (gated()) return;

  it("initializes, publishes an E_ diagnostic for a broken plan, answers hover, and exits", async () => {
    const child = spawn(process.execPath, [SERVER_BUNDLE, "--stdio"], { stdio: ["pipe", "pipe", "pipe"] });
    const stderr: string[] = [];
    child.stderr.on("data", (b: Buffer) => stderr.push(b.toString()));
    const connection = createProtocolConnection(
      new StreamMessageReader(child.stdout),
      new StreamMessageWriter(child.stdin),
    );
    // A server crash must surface as this rejection, not as a silent test timeout.
    const died = new Promise<never>((_, reject) =>
      child.once("exit", (code) => reject(new Error(`server exited early (${code}): ${stderr.join("")}`))),
    );

    try {
      connection.listen();

      // 1. initialize — capabilities, plus the bundled-core stamp (F3, over the wire).
      const init = await Promise.race([
        connection.sendRequest(InitializeRequest.type, {
          processId: process.pid,
          rootUri: null,
          capabilities: {},
        }),
        died,
      ]);
      expect(init.capabilities.hoverProvider).toBe(true);
      expect(init.capabilities.codeActionProvider).toEqual({ codeActionKinds: ["quickfix", "refactor.rewrite"] });
      expect(init.serverInfo).toEqual({ name: "archlang-language-server", version: resolvedCoreVersion() });

      // 2. initialized + didOpen a broken plan → the server must push diagnostics.
      const published = new Promise<PublishDiagnosticsParams>((resolve) => {
        connection.onNotification(PublishDiagnosticsNotification.type, resolve);
      });
      connection.sendNotification(InitializedNotification.type, {});
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: DOC_URI, languageId: "arch", version: 1, text: BROKEN },
      });

      // 3. the diagnostic arrives, catalogued, on the offending line.
      const diags = await Promise.race([published, died]);
      expect(diags.uri).toBe(DOC_URI);
      expect(diags.version).toBe(1);
      const err = diags.diagnostics.find((d) => d.code === "E_ROOM_SIZE");
      expect(err, `no E_ROOM_SIZE in ${JSON.stringify(diags.diagnostics)}`).toBeDefined();
      expect(err!.severity).toBe(1); // DiagnosticSeverity.Error
      expect(err!.source).toBe("archlang");
      expect(err!.range.start.line).toBe(2);
      expect(err!.codeDescription).toBeUndefined();

      // 4. a request/response round trip on the same document.
      const hover = await Promise.race([
        connection.sendRequest(HoverRequest.type, {
          textDocument: { uri: DOC_URI },
          position: { line: 2, character: 3 }, // inside `room`
        }),
        died,
      ]);
      expect(hover).not.toBeNull();
      expect(JSON.stringify(hover)).toContain("room");

      // 4b. closing the document clears its problems (RM9.561).
      const cleared = new Promise<PublishDiagnosticsParams>((resolve) => {
        connection.onNotification(PublishDiagnosticsNotification.type, resolve);
      });
      connection.sendNotification(DidCloseTextDocumentNotification.type, { textDocument: { uri: DOC_URI } });
      expect(await Promise.race([cleared, died])).toEqual({ uri: DOC_URI, version: 1, diagnostics: [] });

      // 5. an orderly shutdown — the process must end on its own.
      await Promise.race([connection.sendRequest(ShutdownRequest.type, undefined), died]);
      connection.sendNotification(ExitNotification.type);
      const code = await new Promise<number | null>((resolve) => child.once("exit", resolve));
      expect(code).toBe(0);
    } finally {
      connection.dispose();
      if (child.exitCode === null) child.kill();
    }
  }, 30_000);
});

/**
 * RM9.53 step 2 over the wire: a plan with lint warnings publishes them as `W_*` diagnostics, the
 * `archlang.lint.enabled` setting (`initializationOptions.lint`, then `didChangeConfiguration`)
 * turns them off and on, an `E_UNKNOWN_REF` carries the did-you-mean, and completion after
 * `door between ` lists the file's room ids.
 */
/** Resolves, and lint warns: no door at all. */
const FIXED = [
  'plan "L" {',
  "  room id=living at (0,0) size 4000x3000",
  "  room id=hall at (4000,0) size 2000x3000",
  "  walls from rooms exterior 200 partition 100",
  "}",
].join("\n");
/** Does not resolve: a misspelt room, so lint is silent whatever the setting. */
const UNREACHED = `${FIXED.slice(0, -1)}  door between livng and hall at center width 800\n}`;

describe("LSP server bundle — lint, hints and reference completion (RM9.53)", () => {
  if (gated()) return;

  it("publishes lint warnings unless the setting is off, and completes room ids", async () => {
    const child = spawn(process.execPath, [SERVER_BUNDLE, "--stdio"], { stdio: ["pipe", "pipe", "pipe"] });
    const stderr: string[] = [];
    child.stderr.on("data", (b: Buffer) => stderr.push(b.toString()));
    const connection = createProtocolConnection(
      new StreamMessageReader(child.stdout),
      new StreamMessageWriter(child.stdin),
    );
    const died = new Promise<never>((_, reject) =>
      child.once("exit", (code) => reject(new Error(`server exited early (${code}): ${stderr.join("")}`))),
    );
    const queue: PublishDiagnosticsParams[] = [];
    const waiters: ((p: PublishDiagnosticsParams) => void)[] = [];
    const next = (): Promise<PublishDiagnosticsParams> =>
      Promise.race([
        new Promise<PublishDiagnosticsParams>((resolve) => {
          const p = queue.shift();
          if (p) resolve(p);
          else waiters.push(resolve);
        }),
        died,
      ]);
    const codes = (p: PublishDiagnosticsParams): string[] => p.diagnostics.map((d) => String(d.code));

    try {
      connection.onNotification(PublishDiagnosticsNotification.type, (p) => {
        const w = waiters.shift();
        if (w) w(p);
        else queue.push(p);
      });
      connection.listen();
      // The setting starts OFF: only the compile's diagnostics are published.
      const init = await Promise.race([
        connection.sendRequest(InitializeRequest.type, {
          processId: process.pid,
          rootUri: null,
          capabilities: {
            textDocument: {
              publishDiagnostics: { codeDescriptionSupport: true, dataSupport: true },
            },
          },
          initializationOptions: { lint: false },
        }),
        died,
      ]);
      connection.sendNotification(InitializedNotification.type, {});
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: DOC_URI, languageId: "arch", version: 1, text: UNREACHED },
      });
      const off = await next();
      expect(off.uri).toBe(DOC_URI);
      expect(codes(off)).toEqual(["E_UNKNOWN_REF"]);
      expect(off.diagnostics[0]!.message).toContain('\nhelp: did you mean "living"?');
      expect(off.diagnostics[0]!.codeDescription?.href).toBe("https://archlang.uk/errors#e-unknown-ref");
      expect(off.diagnostics[0]!.data).toBeUndefined();
      // A plan that resolves and would lint: with the setting off, nothing is published for it.
      const fixedUri = `${DOC_URI}.fixed.arch`;
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: fixedUri, languageId: "arch", version: 1, text: FIXED },
      });
      const quiet = await next();
      expect(quiet.uri).toBe(fixedUri);
      expect(quiet.diagnostics).toEqual([]);

      // A configuration change without the `archlang` section leaves the setting alone: a third
      // resolving document is still published with no warning.
      connection.sendNotification(DidChangeConfigurationNotification.type, { settings: {} });
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: `${DOC_URI}.third.arch`, languageId: "arch", version: 1, text: FIXED },
      });
      const third = await next();
      expect(third.uri).toBe(`${DOC_URI}.third.arch`);
      expect(third.diagnostics).toEqual([]);

      // One file has both a lint fix and an independent rewrite.
      const alias = TextDocument.create(
        `${DOC_URI}.alias.arch`,
        "arch",
        1,
        [
          'plan "P" {',
          'room at (0,5000) size 3000x3000 label "Powder"',
          "column at (0,0) size 200x200",
          "column at (1000,0) size 200x200",
          "column at (2000,0) size 200x200",
          "}",
        ].join("\n"),
      );
      const ask = (
        diagnostics: PublishDiagnosticsParams["diagnostics"],
        only?: string[],
        triggerKind: CodeActionTriggerKind = CodeActionTriggerKind.Invoked,
      ) =>
        Promise.race([
          connection.sendRequest(CodeActionRequest.type, {
            textDocument: { uri: alias.uri },
            range: { start: { line: 0, character: 0 }, end: { line: 5, character: 1 } },
            context: { diagnostics, only, triggerKind },
          }),
          died,
        ]);
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: alias.uri, version: 1, languageId: "arch", text: alias.getText() },
      });
      expect((await next()).diagnostics).toEqual([]);
      expect(await ask([], ["quickfix"])).toEqual([]);

      // Turned on: every open document is published again, lint's warnings after the compile's.
      connection.sendNotification(DidChangeConfigurationNotification.type, {
        settings: { archlang: { lint: { enabled: true } } },
      });
      const again = new Map<string, PublishDiagnosticsParams>();
      for (let k = 0; k < 4; k++) {
        const p = await next();
        again.set(p.uri, p);
      }
      // lint() is silent on a plan that does not resolve, as `validate` is.
      expect(codes(again.get(DOC_URI)!)).toEqual(["E_UNKNOWN_REF"]);
      const linted = again.get(fixedUri)!;
      expect(linted.diagnostics.length).toBeGreaterThan(0);
      expect(codes(linted).every((c) => c.startsWith("W_"))).toBe(true);
      expect(codes(linted)).toContain("W_NO_ENTRANCE");
      expect(linted.diagnostics.find((d) => d.code === "W_NO_ENTRANCE")?.codeDescription?.href).toBe(
        "https://archlang.uk/errors#w-no-entrance",
      );
      const warning = again.get(alias.uri)!.diagnostics.find((d) => d.code === "W_ALIAS_MATCH")!;
      expect(warning.data).toMatchObject({ fixes: [{ fixId: "alias-uses" }] });
      const automatic = await ask([], undefined, CodeActionTriggerKind.Automatic);
      expect(automatic).toMatchObject([{ kind: "quickfix", diagnostics: [{ code: "W_ALIAS_MATCH" }] }]);
      const offered = await ask([{ ...warning, data: { fixes: [] } }]);
      expect(offered).toMatchObject([
        { kind: "quickfix", isPreferred: true, diagnostics: [{ code: "W_ALIAS_MATCH" }] },
        { kind: "refactor.rewrite", isPreferred: false },
      ]);
      const results = offered!.map((action) => {
        if (!CodeAction.is(action)) throw new Error("Expected an edit, got a command");
        const result = TextDocument.applyEdits(alias, action.edit!.changes![alias.uri]!);
        expect(compile(result).diagnostics).toEqual([]);
        return { kind: action.kind, result };
      });
      expect(init.capabilities.codeActionProvider).toEqual({ codeActionKinds: results.map((r) => r.kind) });
      expect(results[1]!.result).toContain("for ");
      const accepted = results[0]!.result;
      expect(accepted).toBe(alias.getText().replace('"Powder"', '"Powder" uses wc'));
      connection.sendNotification(DidChangeTextDocumentNotification.type, {
        textDocument: { uri: alias.uri, version: 2 },
        contentChanges: [{ text: accepted }],
      });
      const after = await next();
      expect(after).toMatchObject({ uri: alias.uri, version: 2 });
      expect(codes(after)).not.toContain("W_ALIAS_MATCH");
      expect(await ask([warning], ["quickfix"])).toEqual([]);

      const fixed = FIXED;

      // Completion after `door between ` lists the rooms this file declares.
      const typed = `${fixed.slice(0, fixed.lastIndexOf("}"))}  door between `;
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { uri: `${DOC_URI}.typed.arch`, languageId: "arch", version: 1, text: typed },
      });
      await next();
      const lines = typed.split("\n");
      const items = await Promise.race([
        connection.sendRequest(CompletionRequest.type, {
          textDocument: { uri: `${DOC_URI}.typed.arch` },
          position: { line: lines.length - 1, character: lines[lines.length - 1]!.length },
        }),
        died,
      ]);
      const labels = (Array.isArray(items) ? items : (items?.items ?? [])).map((i) => i.label);
      expect(labels).toEqual(["living", "hall"]);

      // An echoed diagnostic is client input. The current source alone decides the edit.
      const door = { uri: `${DOC_URI}.door.arch` };
      const text =
        'plan "D" {\n  wall id=w1 exterior thickness 200 { (0,0) (5000,0) }\n  door id=d at (2500,9000) width 900 wall w1\n}';
      connection.sendNotification(DidOpenTextDocumentNotification.type, {
        textDocument: { ...door, languageId: "arch", version: 1, text },
      });
      const published = await next();
      expect(published.version).toBe(1);
      const marker = published.diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL")!;
      expect(marker.data).toMatchObject({ fixes: [{ fixId: "door-off-wall" }] });
      const actions = await Promise.race([
        connection.sendRequest(CodeActionRequest.type, {
          textDocument: door,
          range: marker.range,
          context: { diagnostics: [{ ...marker, data: { fixes: [] } }], only: ["quickfix"] },
        }),
        died,
      ]);
      expect(actions).toMatchObject([
        {
          kind: "quickfix",
          isPreferred: true,
          edit: { changes: { [door.uri]: [{ newText: expect.stringContaining("on w1 at") }] } },
        },
      ]);

      // After a change, both the version and the UTF-16 offsets must describe the edited source.
      const start = { line: 0, character: 0 };
      const prefix = "# 🏠\n";
      connection.sendNotification(DidChangeTextDocumentNotification.type, {
        textDocument: { ...door, version: 8 },
        contentChanges: [{ range: { start, end: start }, text: prefix }],
      });
      const changed = await next();
      expect(changed.version).toBe(8);
      expect(changed.diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL")?.data).toMatchObject({
        fixes: [{ edits: [{ span: { start: (prefix + text).indexOf("door id=d") } }] }],
      });

      await Promise.race([connection.sendRequest(ShutdownRequest.type, undefined), died]);
      connection.sendNotification(ExitNotification.type);
      await new Promise<number | null>((resolve) => child.once("exit", resolve));
    } finally {
      connection.dispose();
      if (child.exitCode === null) child.kill();
    }
  }, 30_000);
});

describe("LSP server bundle — a document closed (RM9.561)", () => {
  if (gated()) return;

  it("closing clears its problems, and reopening publishes them again", async () => {
    const child = spawn(process.execPath, [SERVER_BUNDLE, "--stdio"], { stdio: ["pipe", "pipe", "pipe"] });
    const connection = createProtocolConnection(
      new StreamMessageReader(child.stdout),
      new StreamMessageWriter(child.stdin),
    );
    const died = new Promise<never>((_, reject) =>
      child.once("exit", (code) => reject(new Error(`server exited early (${code})`))),
    );
    try {
      const got: [string, number][] = [];
      connection.onNotification(PublishDiagnosticsNotification.type, (p) => {
        got.push([p.uri, p.diagnostics.length]);
      });
      connection.listen();
      const params = { processId: process.pid, rootUri: null, capabilities: {} };
      await Promise.race([connection.sendRequest(InitializeRequest.type, params), died]);
      connection.sendNotification(InitializedNotification.type, {});
      const open = (text: string): void => {
        const textDocument = { uri: DOC_URI, languageId: "arch", version: 1, text };
        void connection.sendNotification(DidOpenTextDocumentNotification.type, { textDocument });
      };
      const close = (): void =>
        void connection.sendNotification(DidCloseTextDocumentNotification.type, { textDocument: { uri: DOC_URI } });
      /** Answered once every check asked for before it has ended. */
      const settled = async (): Promise<void> => {
        const other = { uri: `${DOC_URI}.other`, languageId: "arch", version: 1, text: BROKEN };
        await connection.sendNotification(DidOpenTextDocumentNotification.type, { textDocument: other });
        const position = { line: 2, character: 3 };
        await Promise.race([
          connection.sendRequest(HoverRequest.type, { textDocument: { uri: other.uri }, position }),
          died,
        ]);
      };
      const mine = (): number[] => got.filter(([uri]) => uri === DOC_URI).map(([, n]) => n);

      // The core is still loading when the document closes, so its check can only end after that.
      open(BROKEN);
      close();
      open(BROKEN);
      await settled();
      expect(mine()).toEqual([1, 0, 1]);
      close();
      await settled();
      expect(mine()).toEqual([1, 0, 1, 0]);

      await Promise.race([connection.sendRequest(ShutdownRequest.type, undefined), died]);
      connection.sendNotification(ExitNotification.type);
      await new Promise<number | null>((resolve) => child.once("exit", resolve));
    } finally {
      connection.dispose();
      if (child.exitCode === null) child.kill();
    }
  }, 30_000);
});

describe("LSP server bundle — freshness (F3)", () => {
  if (gated()) return;

  // NOT the same assertion as `lockstep.test.ts`'s dep-range pin, and neither is
  // redundant: this reads the version esbuild INLINED into the artifact ("did the
  // rebundle take?"), that one reads the version the manifest DECLARES ("does the
  // manifest still describe the core it bundles?"). esbuild resolves the workspace
  // symlink whatever the range says, which is exactly why this file stayed green
  // through two releases of a stale `^1.24.0`. See lockstep.test.ts's header.

  it("embeds the core version npm resolved for this workspace", () => {
    // The bundle inlines the core at BUILD time, so "which core does the .vsix
    // carry?" has to be read off the artifact — this replaces counting per-release
    // symbols in the bundle text and hoping the sample was representative.
    const bundle = readFileSync(SERVER_BUNDLE, "utf8");
    const stamped = /ARCHLANG_CORE_VERSION\s*=\s*"([^"]+)"/.exec(bundle);
    expect(
      stamped,
      "no __CORE_VERSION__ stamp in dist/server.js — is the esbuild `define` still there?",
    ).not.toBeNull();
    expect(stamped![1]).toBe(resolvedCoreVersion());
  });

  it("stamps a real semver, not a placeholder", () => {
    const stamped = /ARCHLANG_CORE_VERSION\s*=\s*"([^"]+)"/.exec(readFileSync(SERVER_BUNDLE, "utf8"));
    expect(stamped![1]).toMatch(/^\d+\.\d+\.\d+/);
    // The define must have been substituted — the identifier itself must be gone.
    expect(readFileSync(SERVER_BUNDLE, "utf8")).not.toContain("__CORE_VERSION__");
  });
});
