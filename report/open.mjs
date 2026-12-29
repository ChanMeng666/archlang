// Observations only. There is no assertion of an undocumented language rule.
import { cliProject, project } from "./common.mjs";

const call = "place c() as u at (0,0)";
const select = 'import "a.arch": c';
const helper = (width) => "component h() { room id=r at (0,0) size " + width + "x3000 }";
const library = helper(2000) + "\ncomponent c() { h() }";
const assignment = "let W = 2000\ncomponent c() {\nW = W + 500\nroom id=r at (0,0) size W x 3000\n}";
const probes = {
  helper: [
    project(library + "\n" + call),
    project(select + "\n" + call, { "a.arch": library }),
    project(select + "\n" + helper(5000) + "\n" + call, { "a.arch": library }),
  ],
  assignment: [project(assignment + "\n" + call), project(select + "\n" + call, { "a.arch": assignment })],
  missing: [
    project('import "a.arch": *\nimport "b.arch": *', {
      "a.arch": 'import "missing.arch": *',
      "b.arch": 'import "./missing.arch": *',
    }),
    project('import "b.arch": *\nimport "a.arch": *', {
      "a.arch": 'import "missing.arch": *',
      "b.arch": 'import "./missing.arch": *',
    }),
  ],
};
for (const [name, variants] of Object.entries(probes)) {
  for (const files of variants)
    cliProject(files, (run) => {
      const { exit, out } = run("describe", "main.arch", "--json");
      console.log(
        name,
        exit,
        out.rooms[0]?.bbox.w,
        JSON.stringify(out.diagnostics.map((d) => [d.code, d.file, d.span])),
      );
    });
}
