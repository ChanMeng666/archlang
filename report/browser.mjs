import { chromium } from "playwright";

// Serve documents and any synthetic responses from memory. Block all other requests.
export async function offline(test) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    const open = async (options = {}) => {
      const context = await browser.newContext({
        viewport: { width: 320, height: 568 },
        colorScheme: "dark",
        serviceWorkers: "block",
        ...options,
      });
      await context.route("**/*", (r) => r.abort());
      return context.newPage();
    };
    console.log("Chromium", browser.version());
    await test(open);
  } finally {
    await browser.close();
  }
}

export async function documentAt(page, html) {
  const url = "http://127.0.0.1/";
  await page.route(url, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: "<!doctype html>" + html }));
  await page.goto(url);
}
