import { chromium, firefox, webkit } from "playwright";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { once } from "node:events";

const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".html": "text/html",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".json": "application/json",
};
const dist = resolve("playground/dist");
export const seed = 30;
export const engine = process.env.BROWSER || "chromium";
export const single = `plan "A" {
  room id=a at (0,0) size 3000x2000
}`;
export async function run(check) {
  if (!existsSync(dist + "/index.html")) throw new Error("Run npm run playground:build:only first");
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      const file = resolve(dist, "." + pathname + (pathname.endsWith("/") ? "index.html" : ""));
      if (!file.startsWith(dist + "/") || req.method !== "GET") throw new Error();
      const content = await readFile(file);
      res.setHeader("content-type", types[extname(file)] || "application/octet-stream");
      res.end(content);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await { chromium, firefox, webkit }[engine].launch(
      engine === "chromium"
        ? {
            executablePath: process.env.CHROMIUM || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
            args: ["--enable-unsafe-swiftshader"],
          }
        : {},
    );
    console.log(engine, browser.version(), "seed", seed);
    async function open(src, opts = {}, flags = "&edit") {
      const page = await browser.newPage({
        viewport: { width: 1360, height: 860 },
        reducedMotion: "reduce",
        locale: "en-US",
        ...opts,
      });
      page.setDefaultTimeout(12000);
      await page.route(/^https?:/, (route) =>
        route
          .request()
          .url()
          .startsWith(origin + "/")
          ? route.continue()
          : route.abort(),
      );
      page.on("pageerror", (e) => console.error("page error", e.message));
      await page.goto(origin + "/#src=" + Buffer.from(src).toString("base64url") + flags);
      await ready(page);
      if (flags.includes("edit")) await page.waitForSelector(".cm-content", { state: "attached" });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      return page;
    }
    await check(open, origin);
  } finally {
    await browser?.close();
    server.close();
  }
}
export async function ready(page) {
  await page.waitForSelector('html:not([data-booting]):not([data-rendering]):not([data-facts="pending"])');
}
export async function caret(page, row, column) {
  await page.locator(".cm-content").focus();
  const press = (k) => page.keyboard.press(k);
  await press("Control+Home");
  for (let i = 1; i < row; i++) await press("ArrowDown");
  await press("Home");
  if (column === "end") return press("End");
  await press("Home");
  for (let i = 0; i < column; i++) await press("ArrowRight");
}
export const lines = (page) => page.locator(".cm-content .cm-line").allTextContents();
export async function shot(page, name, selector) {
  if (process.env.SHOTS !== "1" || engine !== "chromium") return;
  const target = selector ? page.locator(selector) : page;
  await target.screenshot({ path: "report/" + name + ".png", animations: "disabled" });
}
