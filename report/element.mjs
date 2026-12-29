import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { compile } from "../dist/index.js";
import { archMarkdownIt, remarkArch, renderArchFence } from "../packages/markdown/dist/index.js";
import { documentAt, offline } from "./browser.mjs";
import { cases, fence, log } from "./cases.mjs";

const { A, B, H, D, L, P } = cases;
const css = readFileSync("docs-site/embed.md", "utf8").split("```css\n")[1].split("```")[0];
const inline = (s, attrs = "") => "<arch-plan " + attrs + '><script type="text/plain">' + s + "</script></arch-plan>";
const html = (source, options) => renderArchFence({ source, flags: [] }, { compile, ...options });
const style = "<style>body{margin:0;color:white;background:#121212;color-scheme:dark}</style>";
const wrap = (source) => html(source, { output: "element" });

await offline(async (open) => {
  const off = await open({ javaScriptEnabled: false });
  await documentAt(
    off,
    style + "<style>" + css + "</style>" + inline(A) + "<arch-plan>" + A + "</arch-plan>" + wrap(A),
  );
  await off.locator("arch-plan").first().waitFor({ state: "attached" });
  // The documented CSS animation has a 3 second delay and zero duration.
  await off.waitForTimeout(3250);
  log(
    "A scripting off",
    await off.locator("arch-plan").evaluateAll((nodes) =>
      nodes.map((e) => ({
        visibility: getComputedStyle(e).visibility,
        width: e.getBoundingClientRect().width,
        height: e.getBoundingClientRect().height,
        text: e.innerText.trim(),
      })),
    ),
  );
  for (const [key, fragment] of [
    ["A static", html(A)],
    ["D error", html(D)],
    ["B pre", wrap(B)],
    ["P static", html(P)],
    ["L missing", renderArchFence({ source: L, flags: ["level=9"] }, { compile })],
  ]) {
    await documentAt(off, style + fragment);
    log(
      key,
      await off.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        svg: document.querySelector("svg")?.clientWidth,
        text: document.querySelector("pre")?.innerText.trim(),
      })),
    );
    if (key === "A static") log("A static AX", await off.locator("body").ariaSnapshot());
  }
  // A single page may consist of one Markdown document or separately compiled sections.
  const options = { compile: (source) => compile(source, { accessible: true }) };
  const md = new MarkdownIt().use(archMarkdownIt, options);
  const env = {};
  function remark(...sources) {
    const tree = { type: "root", children: sources.map((value) => ({ type: "code", lang: "arch", value })) };
    remarkArch(options)(tree);
    return tree.children.map((c) => c.value).join("");
  }
  for (const [key, fragment] of [
    ["md one", md.render(fence(H) + fence(B))],
    ["md split", md.render(fence(H)) + md.render(fence(B))],
    ["md shared env", md.render(fence(H), env) + md.render(fence(B), env)],
    ["remark one", remark(H, B)],
    ["remark split", remark(H) + remark(B)],
  ]) {
    await documentAt(off, style + fragment);
    const second = off.locator("svg").nth(1);
    const result = await second.evaluate((svg) => {
      const id = svg.getAttribute("aria-labelledby").split(" ")[0];
      return {
        id,
        own: svg.querySelector("title").textContent,
        resolves: document.getElementById(id)?.textContent,
        count: document.querySelectorAll("#" + id).length,
      };
    });
    log(key, { ...result, ax: (await second.ariaSnapshot()).slice(0, 55) });
  }
  const page = await open();
  await page.route("http://127.0.0.1/absent.arch", (r) => r.fulfill({ status: 404, body: "" }));
  const pair = inline(H, "credit") + inline(H, 'theme="blueprint"');
  await documentAt(
    page,
    style +
      pair +
      wrap(B) +
      inline(D) +
      inline(P) +
      inline(L, 'level="9"') +
      '<arch-plan src="/absent.arch"></arch-plan>',
  );
  await page.addScriptTag({ type: "module", path: "packages/web-component/dist/arch-plan.standalone.js" });
  const items = page.locator("arch-plan");
  const results = await items.evaluateAll(async (els) => {
    await customElements.whenDefined("arch-plan");
    await Promise.all(els.map((e) => e.updateComplete));
    return els.map((el) => {
      const root = el.shadowRoot;
      const svg = root.querySelector("svg");
      const error = root.querySelector("pre");
      const target = root.querySelector("a");
      const pattern = root.querySelector("pattern");
      const names = svg?.getAttribute("aria-labelledby").split(" ");
      return {
        width: el.scrollWidth,
        title: root.querySelector("title")?.textContent,
        refs: names?.every((id) => svg.contains(root.getElementById(id))),
        hatch: pattern?.id,
        hatchInRoot: pattern ? root.getElementById(pattern.id) === pattern : undefined,
        label: Array.from(root.querySelectorAll("text"), (n) => n.textContent).find((x) => x.includes("ABC")),
        color: target && getComputedStyle(target).color,
        size: target && getComputedStyle(target).fontSize,
        error: error?.textContent,
        role: error?.getAttribute("role"),
      };
    });
  });
  log("elements", results);
  assert.equal(results[2].title, "B & <أ> שלום");
  log("B AX", await items.nth(2).ariaSnapshot());
  const grey = (rgb) => {
    const channels = rgb.match(/\d+/g).map(Number);
    assert.equal(new Set(channels).size, 1);
    const linear = channels[0] / 255;
    return linear <= 0.04045 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
  };
  const bg = await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
  log("H contrast on #121212", ((grey(results[0].color) + 0.05) / (grey(bg) + 0.05)).toFixed(3));
  log(
    "A to D",
    await items.first().evaluate(
      async (el, [initial, next]) => {
        const event = () =>
          new Promise((resolve) => el.addEventListener("render", (e) => resolve(e.detail), { once: true }));
        const first = event();
        el.textContent = initial;
        await first;
        const finished = event();
        el.textContent = next;
        await el.updateComplete;
        const title = el.shadowRoot.querySelector("title")?.textContent;
        const detail = await finished;
        return { afterAwait: title, detail };
      },
      [A, D],
    ),
  );
});
