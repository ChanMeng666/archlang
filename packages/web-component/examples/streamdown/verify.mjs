// Drives the built example in Chromium and checks the behaviour the README promises. Run after
// `npm run build`: `npm run verify`. Needs Playwright's Chromium once
// (`npx playwright install chromium`); PLAYWRIGHT_MODULE may point at another installed Playwright.
// Writes verify-output/report.json and screenshots; exits 1 on the first failed check.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const OUT = "verify-output";
const PORT = 4173;
const BASE = `http://localhost:${PORT}/`;
mkdirSync(OUT, { recursive: true });

const report = { checks: [], requests: {} };
function check(name, ok, detail = "") {
  report.checks.push({ name, ok, detail });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) {
    writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
    server.kill();
    throw new Error(`check failed: ${name}`);
  }
}

/** gzip size of each built asset, by file name: the compressed weight a request costs. */
const gz = Object.fromEntries(
  readdirSync("dist/assets").map((f) => [f, gzipSync(readFileSync(join("dist/assets", f)), { level: 9 }).length]),
);
const raw = Object.fromEntries(readdirSync("dist/assets").map((f) => [f, readFileSync(join("dist/assets", f)).length]));

/** The built files of the element and the compiler (and what they import), from Vite's manifest. */
const manifest = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8"));
const ARCH = new Set();
const addChunk = (key) => {
  const c = manifest[key];
  if (!c || ARCH.has(c.file.slice(7))) return;
  ARCH.add(c.file.slice(7));
  for (const k of [...(c.imports ?? []), ...(c.dynamicImports ?? [])]) if (k !== "index.html") addChunk(k);
};
for (const key of Object.keys(manifest)) {
  if (key.includes("@chanmeng666/arch-plan") || key.includes("slim-core")) addChunk(key);
}
if (ARCH.size < 2) throw new Error(`manifest: expected the element and compiler chunks, found ${[...ARCH]}`);
const archRequested = (assets) => assets.filter((f) => ARCH.has(f));

function serve(mode, port) {
  const child = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", mode, "--port", String(port), "--strictPort"],
    {
      stdio: "pipe",
    },
  );
  const up = new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes(String(port)) && resolve());
    child.on("exit", (c) => reject(new Error(`vite ${mode} exited ${c}`)));
  });
  return { child, up };
}
const { child: server, up } = serve("preview", PORT);
await up;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const { REPLY, REPLY_WITHOUT_PLAN, STUDIO, CABIN } = await import("./src/reply-data.mjs");
  const elementDefined = (page) => page.evaluate(() => customElements.get("arch-plan") !== undefined);

  /** Counts `render` events (they do not bubble; the capture phase still sees them), in every frame. */
  const countRenders = () =>
    document.addEventListener("render", () => (window.__archRenders = (window.__archRenders ?? 0) + 1), true);
  async function newContext(contextOptions = {}) {
    const context = await browser.newContext(contextOptions);
    await context.addInitScript(countRenders);
    return context;
  }

  /** A fresh page; `assets` collects every /assets/ script requested. */
  async function open(contextOptions = {}, init) {
    const context = await newContext(contextOptions);
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    const assets = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith("/assets/") && u.pathname.endsWith(".js")) assets.push(u.pathname.slice(8));
    });
    await page.goto(BASE);
    await page.waitForFunction(() => window.__demo !== undefined);
    return { context, page, assets };
  }
  const set = (page, next) => page.evaluate((n) => window.__demo.set(n), next);
  const renders = (page) => page.evaluate(() => window.__archRenders ?? 0);
  const tally = (assets) => ({
    files: [...assets],
    raw_bytes: assets.reduce((n, f) => n + (raw[f] ?? 0), 0),
    gzip_bytes: assets.reduce((n, f) => n + (gz[f] ?? 0), 0),
  });

  // 1. A reply with no plan pulls neither the element nor the compiler.
  {
    const { context, page, assets } = await open();
    await set(page, { text: REPLY_WITHOUT_PLAN, streaming: false });
    await page.waitForTimeout(800);
    report.requests.no_plan = tally(assets);
    check(
      "plain reply: no ArchLang module requested, element undefined",
      archRequested(assets).length === 0 && !(await elementDefined(page)),
      assets.join(", "),
    );
    check("plain reply: nothing compiled", (await renders(page)) === 0);
    await context.close();
  }

  // 2. Streaming: half a block compiles nothing, the closed block compiles once, more text adds none.
  {
    const { context, page, assets } = await open();
    const firstOpen = REPLY.indexOf("```arch\n");
    const firstClose = REPLY.indexOf("```", firstOpen + 8) + 3;
    await set(page, { text: REPLY.slice(0, firstOpen + 8 + Math.floor(STUDIO.length / 2)), streaming: true });
    await page.waitForTimeout(800);
    check(
      "half block: source shown as text",
      await page.locator(".arch-source", { hasText: "drawing when the block is complete" }).isVisible(),
    );
    check(
      "half block: no compile, no ArchLang module, element undefined",
      (await renders(page)) === 0 && archRequested(assets).length === 0 && !(await elementDefined(page)),
      assets.join(", "),
    );
    const before = assets.length;
    await set(page, { text: `${REPLY.slice(0, firstClose)}\n`, streaming: true });
    await page.waitForFunction(() => (window.__archRenders ?? 0) >= 1);
    await page.waitForTimeout(500);
    check("closed block: compiled once", (await renders(page)) === 1, String(await renders(page)));
    report.requests.first_plan = tally(assets.slice(before));
    check(
      "closed block: the element and the compiler arrive",
      new Set(archRequested(assets)).size === ARCH.size,
      archRequested(assets).join(", "),
    );
    const cabinOpen = REPLY.indexOf("```arch\n", firstClose);
    for (let i = firstClose + 1; i < cabinOpen; i += 7) await set(page, { text: REPLY.slice(0, i), streaming: true });
    await page.waitForTimeout(500);
    check("prose after the block: no recompile", (await renders(page)) === 1, String(await renders(page)));
    await set(page, { text: REPLY, streaming: false });
    await page.waitForFunction(() => (window.__archRenders ?? 0) >= 2);
    await page.waitForTimeout(500);
    check("whole reply: two plans, two compiles", (await renders(page)) === 2, String(await renders(page)));
    const staticBlock = page.locator(".arch-source", { hasText: "door at (2500,3600)" });
    check(
      "arch static stays a readable code block, not a third plan",
      (await staticBlock.isVisible()) &&
        (await staticBlock.locator("figcaption").innerText()) === "arch" &&
        (await page.locator("arch-plan").count()) === 2,
    );

    // Two plans: their own drawings, colours and ids.
    const walls = await page.locator("arch-plan").evaluateAll((els) =>
      els.map((el) => {
        const svg = el.shadowRoot?.querySelector("svg");
        return {
          has: !!svg,
          red: (svg?.outerHTML ?? "").toLowerCase().includes("#7a1414"),
          title: svg?.querySelector("title")?.textContent ?? "",
        };
      }),
    );
    check("two drawings", walls.length === 2 && walls.every((w) => w.has));
    check("each drawing carries only its own wall colour", !walls[0].red && walls[1].red, JSON.stringify(walls));
    const leaked = await page.evaluate(() => ({
      ids: ["poche", "A-WALL", "arch-title"].filter((id) => document.getElementById(id) !== null),
      patterns: document.querySelectorAll("pattern").length,
    }));
    check(
      "isolation: no plan id or pattern in the page's own DOM",
      leaked.ids.length === 0 && leaked.patterns === 0,
      JSON.stringify(leaked),
    );
    const pocheFills = await page
      .locator("arch-plan")
      .evaluateAll((els) =>
        els.map((el) => el.shadowRoot.querySelector("#poche")?.outerHTML.toLowerCase().includes("#7a1414") ?? null),
      );
    check(
      "isolation: each plan keeps its own hatch",
      pocheFills[0] === false && pocheFills[1] === true,
      JSON.stringify(pocheFills),
    );

    // Each block's actions act on its own plan.
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const blocks = page.locator(".arch-block");
    await blocks.nth(1).getByRole("button", { name: "Copy source" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("copy: the second block copies its own source, unchanged", clip === CABIN);
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      blocks.nth(0).getByRole("button", { name: "Download SVG" }).click(),
    ]);
    const file = readFileSync(await dl.path(), "utf8");
    const shown = await page
      .locator("arch-plan")
      .first()
      .evaluate((el) => new XMLSerializer().serializeToString(el.shadowRoot.querySelector("svg")));
    check(
      "download: the first block saves its own drawing",
      dl.suggestedFilename() === "Garden-studio.svg" && file === shown,
      dl.suggestedFilename(),
    );
    await blocks.nth(0).getByRole("button", { name: "Full screen" }).click();
    await page.waitForTimeout(300);
    const fs = await page.evaluate(() => document.fullscreenElement?.className ?? "");
    check("full screen: the first block's frame", fs.includes("arch-frame"), fs || "(none)");
    await page.evaluate(() => document.exitFullscreen?.());

    // Widths.
    for (const width of [320, 390, 740]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      const buttons = await page
        .locator(".arch-actions button")
        .evaluateAll((bs) => bs.every((b) => b.getBoundingClientRect().right <= innerWidth));
      await page.screenshot({ path: join(OUT, `reply-${width}.png`), fullPage: true });
      check(
        `${width} px: no sideways scroll, every action on screen`,
        overflow <= 0 && buttons,
        `overflow ${overflow}`,
      );
    }
    await context.close();
  }

  // 3. Not registered: the source stays readable.
  {
    const { context, page } = await open();
    await set(page, { text: REPLY, streaming: false, registered: false });
    await page.waitForTimeout(800);
    const text = await page.locator(".reply").innerText();
    check(
      "renderer not registered: plans readable as source",
      (await page.locator("arch-plan").count()) === 0 && text.includes('plan "Cabin"'),
    );
    await context.close();
  }

  // 4. A parse failure clears the old drawing and shows diagnostics with the source.
  {
    const { context, page } = await open();
    const good = "```arch\n" + STUDIO + "```\n";
    await set(page, { text: good, streaming: false });
    await page.waitForFunction(() => (window.__archRenders ?? 0) >= 1);
    const broken = "```arch\n" + STUDIO.replace("size 5000x3600", "size") + "```\n";
    await set(page, { text: broken, streaming: false });
    await page.waitForFunction(() => document.querySelector(".arch-block")?.getAttribute("data-status") === "error");
    const shadow = await page
      .locator("arch-plan")
      .first()
      .evaluate((el) => ({
        svg: !!el.shadowRoot.querySelector("svg"),
        pre: el.shadowRoot.querySelector("pre")?.textContent ?? "",
      }));
    check(
      "parse failure: old drawing gone, diagnostics shown",
      !shadow.svg && /E_PARSE \d+:\d+/.test(shadow.pre),
      shadow.pre.split("\n")[0],
    );
    check("parse failure: source shown", await page.locator(".arch-source", { hasText: "Garden studio" }).isVisible());
    await context.close();
  }

  // 5. A restricted host: the app in a sandboxed iframe without allow-downloads, clipboard-write or
  // fullscreen, as an embedding chat client would run it. Each action falls back in place.
  {
    const context = await newContext();
    const page = await context.newPage();
    const downloads = [];
    page.on("download", (d) => downloads.push(d));
    await page.setContent(
      `<iframe sandbox="allow-scripts allow-same-origin" src="${BASE}" style="width:740px;height:1400px;border:0"></iframe>`,
    );
    const frame = await (await page.waitForSelector("iframe")).contentFrame();
    await frame.waitForFunction(() => window.__demo !== undefined);
    await frame.evaluate((t) => window.__demo.set({ text: t, streaming: false }), REPLY);
    await frame.waitForFunction(() => (window.__archRenders ?? 0) >= 2);
    const block = frame.locator(".arch-block").nth(0);
    await block.getByRole("button", { name: "Copy source" }).click();
    await page.waitForTimeout(300);
    check(
      "sandboxed copy: says so and shows the source to select",
      (await block.locator(".arch-notice").innerText()).includes("blocked") &&
        (await block.locator(".arch-source").isVisible()),
    );
    await block.getByRole("button", { name: "Download SVG" }).click();
    await page.waitForTimeout(1500);
    const said = await block.locator(".arch-notice").innerText();
    check(
      "sandboxed download: no file, and the block does not claim one",
      downloads.length === 0 &&
        said === "Download requested. No file? This page may not allow downloads: use Copy SVG" &&
        !/saved|downloaded|started/i.test(said),
      said,
    );
    await block.getByRole("button", { name: "Copy SVG" }).click();
    await page.waitForTimeout(300);
    const svgBox = block.locator("textarea.arch-svg-text");
    const drawn = await block
      .locator("arch-plan")
      .evaluate((el) => new XMLSerializer().serializeToString(el.shadowRoot.querySelector("svg")));
    check(
      "sandboxed Copy SVG: says it is blocked and shows the SVG to select",
      (await block.locator(".arch-notice").innerText()).includes("blocked") &&
        (await svgBox.isVisible()) &&
        (await svgBox.inputValue()) === drawn,
    );
    await block.getByRole("button", { name: "Full screen" }).click();
    await page.waitForTimeout(300);
    check(
      "sandboxed full screen: an in-page dialog instead",
      (await frame.locator(".arch-block--overlay[role=dialog][aria-modal=true]").count()) === 1,
    );
    const inside = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(i < 8 ? "Tab" : "Shift+Tab");
      inside.push(await frame.evaluate(() => !!document.activeElement?.closest(".arch-block--overlay")));
    }
    check("sandboxed full screen: Tab and Shift+Tab stay in the dialog", inside.every(Boolean), JSON.stringify(inside));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const focused = await frame.evaluate(() => document.activeElement?.textContent ?? "");
    check(
      "sandboxed full screen: Escape closes it and returns focus",
      (await frame.locator(".arch-block--overlay").count()) === 0 && focused === "Full screen",
      focused,
    );
    await context.close();
  }

  // 6. "Use this version" (#continue): look at B, choose A, a late reply arrives, edit.
  {
    const { INSTRUCTION_WIDER, PLAN_A } = await import("./src/two-desks.mjs");
    const context = await newContext();
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    await page.setViewportSize({ width: 740, height: 900 });
    const allDrawn = (n) =>
      page.waitForFunction((k) => document.querySelectorAll('.arch-block[data-status="ok"]').length === k, n);
    await page.goto(`${BASE}#continue`);
    await allDrawn(2);
    const a = page.locator('[data-message="reply-1"]');
    const b = page.locator('[data-message="reply-2"]');
    const from = page.locator(".next-edit-from");
    const says = page.locator(".next-edit-says");
    const sent = () => page.evaluate(() => window.__chat.sent);
    const pressed = () => page.locator('.arch-use[aria-pressed="true"]').count();
    check(
      "continue: nothing is chosen at the start",
      (await pressed()) === 0 && (await from.innerText()).startsWith("No version"),
    );
    await page.getByRole("button", { name: "Send this edit" }).click();
    await page.waitForFunction(() => document.querySelector(".next-edit-says").textContent !== "");
    check(
      "continue: an edit with nothing chosen asks which version, and sends nothing",
      (await says.innerText()).startsWith("Which version") && (await sent()).length === 0,
    );
    await b.getByRole("button", { name: "Full screen" }).click();
    await page.waitForFunction(() => document.fullscreenElement !== null);
    await page.evaluate(() => document.exitFullscreen());
    await page.waitForFunction(() => document.fullscreenElement === null);
    check("continue: looking at B full screen chooses nothing", (await pressed()) === 0);
    await a.getByRole("button", { name: "Use this version" }).click();
    await page.getByRole("button", { name: "A late reply arrives" }).click();
    await allDrawn(3);
    check(
      "continue: a late reply leaves A chosen",
      (await pressed()) === 1 && (await a.locator('.arch-use[aria-pressed="true"]').count()) === 1,
    );
    // The reply carries no library. Wait for the actual import diagnostic and for the choice
    // button's async reference, so a pending render or a missing button cannot pass this check.
    await page.evaluate((reply) => window.__chat.deliver(reply), {
      id: "needs-library",
      revision: 1,
      text: '```arch\nplan "Bedroom" {\n  import "lib/furniture.arch": bed\n  bed(300, 300)\n}\n```\n',
    });
    const imported = page.locator('[data-message="needs-library"]');
    await imported.locator('.arch-block[data-status="error"] arch-plan pre').waitFor();
    const use = imported.getByRole("button", { name: "Use this version" });
    await use.waitFor();
    check(
      "continue: a plan missing its imported file cannot be chosen and leaves A selected",
      (await imported.locator("arch-plan pre").innerText()).includes("E_IMPORT_NOT_FOUND") &&
        (await use.isDisabled()) &&
        (await pressed()) === 1 &&
        (await a.locator('.arch-use[aria-pressed="true"]').count()) === 1 &&
        (await sent()).length === 0,
    );
    await page.reload();
    await allDrawn(2);
    await a.locator('.arch-use[aria-pressed="true"]').waitFor();
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
    check(
      "continue: a reload keeps A chosen, and nothing of the plan or the brief is stored",
      (await pressed()) === 1 && stored.includes("reply-1") && !/wall|desk_|3,600|room id/.test(stored),
    );
    await a.getByRole("button", { name: "Copy source" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      a.getByRole("button", { name: "Download SVG" }).click(),
    ]);
    const file = readFileSync(await dl.path(), "utf8");
    const shown = await a
      .locator("arch-plan")
      .evaluate((el) => new XMLSerializer().serializeToString(el.shadowRoot.querySelector("svg")));
    await page.screenshot({ path: join(OUT, "continue-740.png"), fullPage: true });
    await page.getByRole("button", { name: "Send this edit" }).dblclick();
    await allDrawn(3);
    const requests = await sent();
    check(
      "continue: the plan on show, the copy, the file and the next edit's parent are all A; two clicks send one edit",
      requests.length === 1 && requests[0].source === PLAN_A && clip === PLAN_A && file === shown,
      `${requests.length} sent`,
    );
    check(
      "continue: the answer is not taken as the next parent",
      (await pressed()) === 0 && (await from.innerText()).startsWith("No version"),
    );

    const receipt = page.locator(".receipt[data-next]");
    await receipt.first().waitFor();
    const kept = await receipt.first().innerText();
    check(
      "continue: the answer's receipt says the agreed minimum still holds, with its figure",
      (await receipt.first().getAttribute("data-next")) === "continue" && kept.includes("250 mm spare"),
      kept.split("\n")[0],
    );
    // The other scripted edit drops the minimum: it draws, and its own check is clean.
    await a.getByRole("button", { name: "Use this version" }).click();
    await page.getByLabel("What should change?").fill(INSTRUCTION_WIDER);
    await page.getByRole("button", { name: "Send this edit" }).click();
    await allDrawn(4);
    await receipt.nth(1).waitFor();
    const dropped = await receipt.nth(1).innerText();
    await page.screenshot({ path: join(OUT, "continue-receipt-740.png"), fullPage: true });
    check(
      "continue: an answer that dropped the minimum draws, and its receipt stops it on the first screen",
      (await receipt.nth(1).getAttribute("data-next")) === "reject" &&
        dropped.includes("no longer states") &&
        dropped.includes("room study resized") &&
        dropped.includes("Whether the study window opens inwards"),
      dropped.split("\n")[0],
    );
    await page.evaluate(() => {
      for (const d of document.querySelectorAll(".receipt details")) d.open = true;
    });

    // A host that takes no context: the request and the original, to copy.
    await b.getByRole("button", { name: "Use this version" }).click();
    await page.getByLabel("the host takes context").uncheck();
    await page.getByRole("button", { name: "Prepare this edit" }).click();
    await page.getByRole("button", { name: "Copy request" }).click();
    await page.waitForFunction(() => document.querySelector(".next-edit-says").textContent === "Request copied.");
    const request = await page.evaluate(() => navigator.clipboard.readText());
    const { PLAN_B } = await import("./src/two-desks.mjs");
    check(
      "continue: without host context the copied request carries B and the brief, and nothing is sent",
      request.includes(PLAN_B) && request.includes("3,600 mm") && (await sent()).length === 2,
    );
    for (const width of [320, 390, 740]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      await page.screenshot({ path: join(OUT, `continue-copy-${width}.png`), fullPage: true });
      check(`continue: ${width} px, no sideways scroll`, overflow <= 0, `overflow ${overflow}`);
    }
    await page.getByRole("button", { name: "Cancel the choice" }).click();
    check("continue: cancelling leaves nothing chosen", (await pressed()) === 0);
    await context.close();

    // The panel's own file does not load: its place says so, and the conversation stays.
    const offline = await newContext();
    const cut = await offline.newPage();
    let refused = 0;
    await cut.route(/receipt-ui/, (route) => {
      refused++;
      return route.abort();
    });
    await cut.goto(`${BASE}#continue`);
    await cut.locator('[data-message="reply-1"]').getByRole("button", { name: "Use this version" }).click();
    await cut.getByRole("button", { name: "Send this edit" }).click();
    await cut.locator(".receipt", { hasText: "is not checked" }).waitFor();
    check(
      "continue: a receipt panel that does not load says it is not checked, and the page stays",
      refused > 0 && (await cut.locator(".reply").count()) === 3,
    );
    await offline.close();
  }

  // 7. The dev server draws too (the core's optional clipper2-wasm import is aliased away).
  {
    const dev = serve("dev", PORT + 1);
    try {
      await dev.up;
      const context = await newContext();
      const page = await context.newPage();
      await page.goto(`http://localhost:${PORT + 1}/`);
      await page.waitForFunction(() => window.__demo !== undefined);
      await page.evaluate((t) => window.__demo.set({ text: t, streaming: false }), REPLY);
      await page.waitForFunction(() => document.querySelectorAll('.arch-block[data-status="ok"]').length === 2, null, {
        timeout: 60_000,
      });
      check("npm run dev: both plans draw", true);
      await context.close();
    } finally {
      dev.child.kill();
    }
  }
} finally {
  await browser.close();
  server.kill();
}

writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log("\nrequests:", JSON.stringify(report.requests, null, 2));
process.exit(0);
