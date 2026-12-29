import { runCli } from "../src/cli/run.ts";

export async function cli(argv, source = "") {
  const out = [],
    err = [];
  const sink = (chunks) => ({
    write(data) {
      chunks.push(Buffer.from(data));
    },
  });
  const status = await runCli(argv, {
    stdout: sink(out),
    stderr: sink(err),
    readStdin: () => Buffer.from(source),
    cwd: () => process.cwd(),
    env: {},
  });
  const stdout = Buffer.concat(out).toString();
  const stderr = Buffer.concat(err).toString();
  return { status, stdout, stderr, json: argv.includes("--json") && stdout ? JSON.parse(stdout) : undefined };
}
