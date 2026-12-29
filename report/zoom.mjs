import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { floors, inspect } from "./floors.mjs";
import { run, ready } from "./lab.mjs";
await run(async (_, origin) => {
  const profile = await mkdtemp(join(tmpdir(), "zoom30-"));
  await mkdir(join(profile, "Default"));
  const zoom = Math.log(2) / Math.log(1.2);
  await writeFile(
    join(profile, "Default", "Preferences"),
    JSON.stringify({
      partition: { default_zoom_level: { x: zoom }, per_host_zoom_levels: { x: { "127.0.0.1": zoom } } },
    }),
  );
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath:
      process.env.CHROMIUM || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : chromium.executablePath()),
    headless: true,
    channel: "chromium",
    args: ["--window-size=1280,900", "--enable-unsafe-swiftshader"],
    viewport: null,
    reducedMotion: "reduce",
  });
  try {
    const page = ctx.pages()[0];
    await page.route(/^https?:/, (route) =>
      route
        .request()
        .url()
        .startsWith(origin + "/")
        ? route.continue()
        : route.abort(),
    );
    await page.goto(origin + "/#src=" + Buffer.from(floors(15)).toString("base64url") + "&edit");
    await ready(page);
    const info = () =>
      page.evaluate(() => [innerWidth, innerHeight, outerWidth, outerHeight, devicePixelRatio, visualViewport.scale]);
    console.log(await info());
    if ((await info())[4] !== 2) throw new Error("Check Chromium zoom preferences");
    await inspect(page);
  } finally {
    await ctx.close();
    await rm(profile, { recursive: true, force: true });
  }
});
