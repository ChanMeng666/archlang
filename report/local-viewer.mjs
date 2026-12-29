import assert from "node:assert/strict";
import { compile } from "../dist/index.js";
import worker from "../packages/mcp-worker/dist/worker.js";
import { callTool, openHost } from "../packages/mcp-worker/e2e/host.ts";
import { encodePlanHash } from "../src/cli/share-codec.mjs";
import { documentAt, offline } from "./browser.mjs";
import { log } from "./cases.mjs";
import { samples } from "./corpus.mjs";

// Invoke the built Worker directly, like the local host helper. No HTTP listener or network fetch.
const request = (path, init) => worker.fetch(new Request("http://127.0.0.1" + path, init), {}, { waitUntil() {} });
const route = (key) => "/svg/" + encodePlanHash(samples[key]);
const counts = {};
for (const [key, source] of Object.entries(samples)) {
  if (Buffer.byteLength(source) > 65537) continue;
  const response = await request(route(key));
  const status = response.status;
  counts[status] = (counts[status] ?? 0) + 1;
  if (status === 200) {
    assert.equal(await response.text(), compile(source).svg, key);
  } else {
    const body = await response.json();
    const first = body.diagnostics?.[0];
    log("GET " + key, { status, code: first?.code, line: first?.line, col: first?.col, error: body.error });
  }
}
log("GET totals", counts);
const svg = await request(route("B"));
const pin = svg.headers.get("content-location");
const again = await request(pin);
assert.equal(await svg.text(), await again.text());
log("routes", {
  pin: again.status,
  headBytes: (await (await request(pin, { method: "HEAD" })).text()).length,
  conditional: (await request(pin, { headers: { "If-None-Match": again.headers.get("etag") } })).status,
  invalid: (await request("/svg/AAAA")).status,
  alphabet: (await request(route("A").replace("_", "/"))).status,
  missingLevel: (await request("/dxf/L9/" + encodePlanHash(samples.L))).status,
});
const response = await request("/mcp", {
  method: "POST",
  headers: { accept: "application/json, text/event-stream", "content-type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ui://archlang/viewer" } }),
});
const html = (await response.json()).result.contents[0].text;
await offline(async (open) => {
  const off = await open({ javaScriptEnabled: false });
  await documentAt(off, html);
  log("off", await off.locator("body").innerText());
  const page = await open();
  // The repository helper fulfills its synthetic host and viewer routes from memory.
  const host = await openHost(page, { width: 320 });
  const view = host.viewer;
  const metrics = () =>
    view.locator("body").evaluate((b) => {
      const d = b.ownerDocument;
      const control = d.querySelector("#copy");
      const frame = d.querySelector("#stage");
      const pre = d.querySelector("#fallback");
      return {
        viewport: d.documentElement.clientWidth,
        width: d.documentElement.scrollWidth,
        copyRight: Math.round(control.getBoundingClientRect().right),
        stage: frame.clientWidth,
        fallback: pre.clientWidth,
        status: d.querySelector("#status").textContent,
        bodyColor: getComputedStyle(d.documentElement).backgroundColor,
      };
    });
  log("ready", await metrics());
  for (const key of ["A", "B", "L", "P", "W", "M", "T65536"]) {
    const source = samples[key];
    const args = { source, ...(key === "B" ? { accessible: true } : {}), ...(key === "L" ? { level: 2 } : {}) };
    const result = await host.show(args);
    assert.equal(result.ok, true);
    await view.locator("#canvas svg").waitFor();
    await view.locator("#source-more summary").click();
    assert.equal(await view.locator("#source-text").textContent(), source);
    log("viewer " + key, await metrics());
    if (key === "B" || key === "A") log(key + " AX", await view.locator("#canvas").ariaSnapshot());
    if (key === "W") {
      const size = () =>
        view.locator("#stage").evaluate((stage) => ({
          stage: stage.clientWidth,
          svg: Math.round(stage.querySelector("svg").getBoundingClientRect().width),
          room: Math.round(stage.querySelector("#A-FLOR polygon").getBoundingClientRect().width),
          transform: stage.querySelector("#canvas").style.transform,
        }));
      await view.locator("#fit").click();
      log("W fit", await size());
      await view.locator("#zoom-out").click();
      log("W out", await size());
    }
    if (key === "M" || key === "T65536") {
      await view.locator("#save-arch").click();
      await view.locator("#manual-text").waitFor();
      log("manual " + key, await metrics());
      const reset = await view.locator("#manual-text").evaluate((pre) => {
        pre.style.overflowWrap = "anywhere";
        const width = pre.ownerDocument.documentElement.scrollWidth;
        pre.style.removeProperty("overflow-wrap");
        return width;
      });
      log("manual " + key + " afterBreaks", reset);
      await view.locator("#manual summary").click();
    }
    if (key === "L") assert.match(await view.locator("#canvas").textContent(), /High/);
  }
  const args = { source: samples.D };
  const result = await callTool("compile", args);
  await page.evaluate(
    ({ args, result }) => {
      window.notify("ui/notifications/tool-input", { arguments: args });
      window.notify("ui/notifications/tool-result", result);
    },
    { args, result },
  );
  await view.locator("#fallback").waitFor();
  log("viewer D", await metrics());
  log("D first", await view.locator("#findings-list li").first().textContent());
  log(
    "D widest",
    await view.locator("#fallback").evaluate((el) => {
      const widest = Math.max(...el.textContent.split(/\s+/).map((t) => t.length));
      el.style.overflowWrap = "anywhere";
      return { widest, afterBreaks: el.ownerDocument.documentElement.scrollWidth };
    }),
  );
});
