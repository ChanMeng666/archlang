import { count } from "./count.mjs";
import { compile, describe, format, lint, planJsonToArch, planToJson } from "../dist/index.js";
import { cli } from "./cli.mjs";

const codes = (s) => describe(s).diagnostics.map((d) => d.code);
for (const setting of ["north up north down", 'theme { foo: "x" }', 'style wall { strok: "x" }']) {
  const src = 'plan "P" { ' + setting + " }";
  const out = (await cli(["fmt", "-", "--json"], src)).json.formatted;
  count(src, JSON.stringify(codes(src)) !== JSON.stringify(codes(out)));
  console.log(
    JSON.stringify({
      src,
      out,
      before: codes(src),
      after: codes(out),
      svgEqual: compile(src).svg === compile(out).svg,
    }),
  );
}

const pos = 'plan "P" { room id=a at (0,0) size 3x3 }';
count(pos, false, JSON.stringify(lint(pos)) !== JSON.stringify(lint(format(pos))));
for (const src of [pos, format(pos)]) {
  const first = (ds) => ds.map(({ code, span }) => ({ code, span }))[0];
  console.log(JSON.stringify({ src, describe: first(describe(src).diagnostics), lint: first(lint(src)) }));
}

const north = 'plan "P" { north up column id=c at (0,0) size 300x300 }';
const j = planToJson(north);
const back = planJsonToArch(JSON.parse(JSON.stringify(j.json))).source;
count(north, !j.dropped && !back.includes("north up"));
console.log({ north, back, dropped: j.dropped, svgEqual: compile(north).svg === compile(back).svg });
for (const src of [north, back]) {
  const { at_stage, next } = (await cli(["validate", "-", "--stage", "drafting", "--json"], src)).json;
  console.log(JSON.stringify({ at_stage, next }));
}
