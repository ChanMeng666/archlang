import assert from "node:assert/strict";
import { resolve } from "node:path";
import { build } from "esbuild";
import { compile, diagnosticToJson } from "../dist/index.js";
import { decodePlanHash, encodePlanHash } from "../src/cli/share-codec.mjs";
import { documentAt, offline } from "./browser.mjs";
import { log, seed } from "./cases.mjs";
import { samples } from "./corpus.mjs";

// Import the real button, flag and codec paths. Leave unrelated export/editor features unmounted.
const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      'export { mountActions } from "./playground/src/actions.ts";',
      'export { readHash } from "./playground/src/share.ts";',
      'export { encodeSrc } from "./playground/src/share-write.ts";',
      'export { decodePayload } from "./playground/worker/share-core.ts";',
      'export { decodePlanHashWeb } from "archlang/share";',
    ].join("\n"),
  },
  alias: { "archlang/share": resolve("dist/share.js") },
  platform: "browser",
  bundle: true,
  write: false,
  format: "iife",
  globalName: "localProbe",
  plugins: [
    {
      name: "skip-unused-panels",
      setup(b) {
        b.onResolve({ filter: /.*/ }, (arg) => {
          if (!arg.importer.endsWith("/actions.ts")) return;
          if (
            /\/(lazy-once|menu-motion|share-write|levels|telemetry|snapshots|storage|notice-core|event-core)\.js$/.test(
              arg.path,
            )
          )
            return;
          return { path: arg.path, namespace: "unused" };
        });
        b.onLoad({ filter: /.*/, namespace: "unused" }, () => ({ contents: "module.exports = {};" }));
      },
    },
  ],
});
await offline(async (open) => {
  const page = await open();
  await documentAt(page, "<main></main>");
  await page.addScriptTag({ content: outputFiles[0].text });
  const valid = new Set();
  const mismatches = [];
  for (const [key, source] of Object.entries(samples)) {
    const size = Buffer.byteLength(source);
    const token = encodePlanHash(source);
    const legacy = Buffer.from(source).toString("base64url");
    const ok = !compile(source).diagnostics.some((d) => d.severity === "error");
    if (ok) valid.add(key);
    const got = await page.evaluate(
      async ({ source, token, legacy }) => {
        const { readHash, encodeSrc, decodePayload, decodePlanHashWeb } = window.localProbe;
        const hash = await encodeSrc(source);
        const inspect = (r) =>
          r?.src === source ? "same" : (r?.refused ?? (r?.src === source.slice(1) ? "lost first" : "other"));
        const web = await decodePlanHashWeb(token);
        const stored = await decodePayload(token);
        return {
          fromNode: inspect(await readHash("#z=" + token + "&level=2&3d&edit")),
          own: inspect(await readHash(hash)),
          legacy: inspect(await readHash("#src=" + legacy)),
          core: web.ok ? web.source === source : web.code,
          storageReader: stored === source ? "same" : stored === source.slice(1) ? "lost first" : stored,
          hash,
        };
      },
      { source, token, legacy },
    );
    const { hash, ...checks } = got;
    assert.ok(hash.startsWith("#z="));
    for (const encoded of [hash.slice(3), token]) {
      if (size > 1048576) assert.throws(() => decodePlanHash(encoded), RangeError);
      else assert.equal(decodePlanHash(encoded), source);
    }
    if (checks.fromNode !== "same" || checks.own !== "same" || checks.legacy !== "same") mismatches.push(key);
    if (key === "N" || key.startsWith("T")) log(key, checks);
    assert.equal(checks.core, size > 1048576 ? "source_too_large" : true);
    if (key !== "N") assert.equal(checks.storageReader, size > 65536 ? "source_too_large" : "same");
  }
  log("roundtrip", { seed, distinct: new Set(Object.values(samples)).size, valid: valid.size, mismatches });
  const position = (s) => {
    const d = compile(s).diagnostics.find((d) => d.severity === "error");
    return { span: d.span, col: diagnosticToJson(s, d).col };
  };
  log("N before and after", [position(samples.N), position(samples.D)]);
  const standard = encodePlanHash(samples.A).replaceAll("-", "+").replaceAll("_", "/");
  log(
    "A alphabet",
    await page.evaluate(async (s) => {
      const api = window.localProbe;
      return {
        standardChars: /[+/]/.test(s),
        core: (await api.decodePlanHashWeb(s)).ok,
        playground: !!(await api.readHash("#z=" + s))?.src,
        storageReader: await api.decodePayload(s),
        invalid: (await api.decodePlanHashWeb("!!!")).code,
      };
    }, standard),
  );
  for (const key of ["L", "T1048576", "T1048577"]) {
    const result = await page.evaluate(
      async ({ source, level }) => {
        const api = window.localProbe;
        let text;
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            async writeText(s) {
              text = s;
            },
          },
        });
        const copyLinkBtn = document.createElement("button");
        const feedback = new Promise((flash) => {
          api.mountActions({
            getSource: () => source,
            isEditing: () => true,
            is3d: () => true,
            getLinkLevel: () => level,
            flash,
            els: { copyLinkBtn, savedBtn: document.createElement("button"), chatLinks: [], downloadBtns: [] },
          });
        });
        copyLinkBtn.click();
        const message = await feedback;
        if (!text) return { message };
        const hash = new URL(text).hash;
        const r = await api.readHash(hash);
        return { message, flags: hash.split("&").slice(1), read: r?.src === source ? "same" : r };
      },
      { source: samples[key], level: key === "L" ? 2 : null },
    );
    log(key + " copy", result);
  }
});
