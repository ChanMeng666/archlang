import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
export const rc = resolve(process.env.RC);
export const old = resolve(process.env.OLD);
export const read = (file) => readFileSync(file, "utf8");
if (
  JSON.parse(read(old + "/package.json")).version !== "1.83.0" ||
  execFileSync("git", ["rev-parse", "HEAD"], { cwd: rc, encoding: "utf8" }).trim() !==
    "9d9c5642b8dc467e2e31c322af8a0631005b638a"
)
  throw Error("Wrong baseline");
export const roots = [old, rc];
export const api = await Promise.all(roots.map((root) => import(root + "/dist/index.js")));
// Capture the shipped dispatcher at its CliIo seam. No change to files or command bodies.
const urls = roots.map((root) => pathToFileURL(root + "/dist/cli.js").href);
const hook = registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (!urls.includes(url)) return result;
    const source = result.source.toString();
    if (!source.includes("\nvoid main();")) throw Error("Check CLI entry point");
    return { ...result, source: source.replace("\nvoid main();", "\nexport {runCli};") };
  },
});
const drivers = await Promise.all(urls.map((url) => import(url)));
hook.deregister();
export async function cli(i, src, args) {
  let out = "",
    err = "";
  const code = await drivers[i].runCli(args, {
    cwd: process.cwd,
    env: {},
    readStdin: () => Buffer.from(src),
    stdout: {
      write(s) {
        out += s;
      },
    },
    stderr: {
      write(s) {
        err += s;
      },
    },
  });
  let json;
  try {
    json = JSON.parse(out);
  } catch {}
  return { code, out, err, json };
}
