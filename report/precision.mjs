import { count } from "./count.mjs";
import { compile, describe } from "../dist/index.js";
import { cli } from "./cli.mjs";

const cases = {
  repair:
    'plan "P" { wall w thickness 200 { (0,0) (3000,0) } furniture bed at (500,0) if 0.0004 > 0 { room at (4000,0) size 3000x3000 } }',
  fix: 'plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door at (1500,500) width 1/0.00125 }',
};
function facts(s) {
  const c = compile(s);
  if (c.errors.length) throw new Error(JSON.stringify(c.errors));
  const summary = describe(s);
  return { rooms: summary.rooms.length, widths: summary.doors.map((d) => d.width) };
}
for (const [command, input] of Object.entries(cases)) {
  const argv = [command, "-", "-o", "-"];
  const { status, stdout, stderr } = await cli(argv, input);
  if (status !== 0 || !stdout) throw new Error(stderr);
  count(input, JSON.stringify(facts(input)) !== JSON.stringify(facts(stdout)));
  console.log(JSON.stringify({ argv, input, status, stdout, stderr, before: facts(input), after: facts(stdout) }));
  const preview = (await cli([command, "-", "--json", ...(command === "fix" ? ["--dry-run"] : [])], input)).json;
  console.log(JSON.stringify({ ok: preview.ok, changes: preview.changes, unresolved: preview.unresolved }));
}
