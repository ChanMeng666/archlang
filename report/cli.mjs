import { runCli } from "../src/cli/run.ts";
export async function cli(args, source = "") {
  let out = "",
    err = "";
  const status = await runCli(args, {
    stdout: {
      write: (x) => {
        out += x;
      },
    },
    stderr: {
      write: (x) => {
        err += x;
      },
    },
    readStdin: () => Buffer.from(source),
    cwd: () => process.cwd(),
    env: {},
  });
  return { status, out, err };
}
