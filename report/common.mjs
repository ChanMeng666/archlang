import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

export const seed = 48;
export function cli(input, ...args) {
  const command = [args.shift(), "-", ...args];
  console.log("node dist/cli.js", ...command, "\nstdin", input);
  return execFileSync(process.execPath, ["dist/cli.js", ...command], { input, encoding: "utf8" });
}
export async function browserRun(run) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    console.log({ seed, chromium: browser.version() });
    await run(browser);
  } finally {
    await browser.close();
  }
}
