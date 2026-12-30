import assert from "node:assert/strict";
import { browserRun, cli } from "./common.mjs";
import { compile, describe } from "../dist/index.js";

const room = "room at (0,0) size 3000x2000";
const A = 'plan "A" { level 1 { ' + room + " } }";
const B = 'plan "B" { ' + room + ' label "Hall" }';
const C = 'plan "C" { accTitle "Map" accDescr "One hall." ' + room + ' label "Hall" }';
const D = 'plan "D" { ' + room + ' label "1" room at (3000,0) size 2000x2000 }';
const E = 'plan "E" { ' + room + ' label "" room at (3000,0) size 2000x2000 }';
const svg = (src, ...args) => cli(src, "compile", "--accessible", ...args, "-o", "-");
const combined = svg(A, "--combine-levels", "--acc-id-prefix", "a");
const single = svg(B, "--acc-id-prefix", "L1-a");
await browserRun(async (browser) => {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  async function inspect(label, ...docs) {
    await page.setContent(docs.join("\n"));
    const targets = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll("[id]"), (el) => el.id);
      return {
        duplicate: [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))],
        svg: [...document.querySelectorAll("svg")].map((e) => ({
          role: e.getAttribute("role"),
          title: e.querySelector("title")?.textContent,
          desc: e.querySelector("desc")?.textContent,
          refs: e
            .getAttribute("aria-labelledby")
            .split(" ")
            .map((id) => document.getElementById(id)?.textContent),
        })),
      };
    });
    const ax = (await cdp.send("Accessibility.getFullAXTree")).nodes
      .filter((x) => !x.ignored && ["group", "image", "button"].includes(x.role.value))
      .map((x) => [x.role.value, x.name?.value, x.description?.value]);
    console.log(label, JSON.stringify({ targets, ax }));
    return { targets, ax };
  }
  await inspect("isolated", single);
  const ab = await inspect("A1", combined, single);
  assert.equal(ab.targets.svg.at(-1).refs[0], "A");
  assert.deepEqual(ab.targets.duplicate, ["L1-a-title", "L1-a-desc"]);
  assert.equal(ab.ax.filter(([role, name]) => role === "image" && name.startsWith("A ")).length, 2);
  const rev = await inspect("reverse", single, combined);
  assert.equal(rev.targets.svg.at(-1).refs[0], "B");
  await inspect("distinct", combined, svg(B, "--acc-id-prefix", "b"));
  await inspect("default", svg(A, "--level", "1"), svg(B));
  await inspect("author", svg(C));
  await inspect("iso", svg(C, "--view", "iso"));
  for (const source of [D, E]) {
    const out = svg(source, "--annotate");
    console.log(source, describe(source, { captionAreaBasis: true }).caption, out.match(/aria-label="[^"]+"/g));
    await inspect("interactive", out.replace('role="img"', 'role="group"'));
  }
  {
    const source = 'plan "Order" { level 2 { ' + room + ' label "Top" } level 1 { ' + room + ' label "Base" } }';
    console.log(source);
    const out = compile(source, { accessible: true, annotate: true });
    const summary = describe(source, { captionAreaBasis: true });
    assert.deepEqual(
      out.pages.map((p) => p.level),
      [1, 2],
    );
    for (const [i, p] of out.pages.entries()) {
      const result = await inspect("storey " + p.level, p.svg);
      assert.equal(result.targets.svg[0].desc, summary.levels[i].caption);
      assert.deepEqual(result.targets.duplicate, []);
    }
  }
});
