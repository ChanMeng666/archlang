import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile } from "../dist/index.js";
import { cli } from "./cli.mjs";

const temp = mkdtempSync(join(tmpdir(),"arch-rows-"));
const moduleFile = join(temp,"parts.arch");
const caller = join(temp,"main.arch");
const importer = 'plan "Q" { import "parts.arch": B place B() as u at (0,0) }';
async function readCaller() {
  const {status,json} = await cli(["describe",caller,"--import-root",temp,"--json"]);
  return {status,codes:json.diagnostics.map(d=>d.code)};
}
try {
  writeFileSync(caller,importer);
  for (const middle of ["component B() { column at (0,0) size 300x300 }","north up","grid 100",""]) {
    const input = ['plan "P" {',"  column at (0,0) size 200x200",middle,"  column at (500,0) size 200x200","  column at (1000,0) size 200x200","}"].join("\n");
    writeFileSync(moduleFile,input);
    const consumerBefore = middle.startsWith("component") && await readCaller();
    const argv = ["reroll",moduleFile,"--write","--json"];
    const {status,json:j} = await cli(argv);
    const after = readFileSync(moduleFile,"utf8");
    const consumerAfter = middle.startsWith("component") && await readCaller();
    console.log(JSON.stringify({input,status,ok:j.ok,wrote:j.wrote,applied:j.applied,after,
      localSvgEqual:compile(input).svg===compile(after).svg,consumerBefore,consumerAfter}));
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
