/** Existing intents keep their full result, scope and feedback bytes from main 40981afb. */
import { expect, it } from "vitest";
import { expectByteRows } from "./helpers/byte-rows.js";
import { readFileSync } from "node:fs";
import { feedbackForResult, type Intent, intentScope, validateIntent } from "../src/index.js";
import { sha256 } from "./helpers/digest.js";
import { SHARED_PARTITION } from "./tables/clear-span-plans.js";

const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const cases = JSON.parse(read("eval/corpus.json")) as {
  id: string;
  golden: string;
  source?: string;
  expect: Intent;
}[];
// The public corpus predates room dimensions. Pin a mixed pass/miss and a refusal too.
cases.push({
  id: "shared-partition",
  golden: "",
  source: SHARED_PARTITION,
  expect: {
    roomDimensions: [
      {
        room: "lounge",
        widthMm: { min: 3600, source: "3.6 m wide" },
        depthMm: { min: 4300, source: "4.3 m deep" },
        sizeMm: { w: 4200, h: 3600, source: "4.2 × 3.6 m" },
      },
      { room: "absent", widthMm: { min: 900, source: "900 mm wide" } },
    ],
  },
});

function digest(source: string, brief: Intent): string {
  const result = validateIntent(source, brief);
  return sha256(JSON.stringify([result, intentScope(source, brief, result), feedbackForResult(result)]));
}
const expected = new Map<string, string>([
  ["studio-1br", "b864881f32798549edac58d3bca1b8ee48931ddd9055cc573ee9d03f38e884e9"],
  ["two-bed-hall", "9cd2b908548c07749b8d522c79a078555074b2440b7f01c860f0819cbde74265"],
  ["relational-studio", "412c411cac93b4dc93dbe522b3d835fd8e1fa63376ff42374e4c41c322dff58f"],
  ["dims-auto-cottage", "3b0788bc1597368a1cba915dc1dd9b1224e306e9798281340fc21f56b6239a27"],
  ["against-wall-bath", "2b8d9d1c7bf06a534768071ab47c7eb530fbd212cfae88ae741247cc92eab190"],
  ["small-office", "7d322ba7f035bde7e6c6ca5ffd4395b390209d1a95076b60ac3d4feff1e72ec7"],
  ["core-and-shell", "804607d604db1fc67286f8049378356e34987585be872b02bf3233d36396d121"],
  ["two-bath-flat", "8b8c58f32d9d7e802ddb2de51d46201cfd0c072b678ac97cd7321e87321c813f"],
  ["open-plan-loft", "805085f549a6efb409f094c2085d5677212edbd65d48d07844c989d6f6db81b4"],
  ["scripting-units", "e0282b5267de7aa5cb096eedc514069f25d7b34b80f8baf76edf83468b8981c8"],
  ["three-bed-2bath", "036896fef9138c2d3ec1f3d89b5a239437d777643d212b4dabe0754aaac98756"],
  ["galley-kitchen", "89a381d8941edc4e44ebe23312ea1fb14cb01940af6724d29250711f1e625606"],
  ["l-shaped-flat", "26d5c97ffc0476d9130470b31e66d41f1e68cbab3183a8f04cebb2aa07ad266f"],
  ["accessible-flat", "bea7de372bd0431492c3b9119ff15a26ece5175850f54833a0a61d5fda9785b5"],
  ["accessible-bath", "8734365d525ff1ad79a3068246f9d1e2e071899f98eef8220de627410cc58163"],
  ["compact-studio", "0c2cf120d76eb086ff220bb5388739593a7cd4f911ca817473361ad5c08d616f"],
  // RM1.4c: W_GRID_SNAPPED marks the window coordinates alone (was 4a4b493e).
  ["bungalow", "a3ed735121f4aecdc6a2fd22a32d9e283de374256e97adca0f38767fcfc45039"],
  ["reception-suite", "87852022c4cac4abdc5b7f34840b53871b564fb2591dc08b670b0c2c787a6df6"],
  ["strip-corridor", "61dce0877b25be7561f3fa0ecd2e78997d7954b780144b8d4da7ae243ded7b0d"],
  ["attach-openings", "4b679e6c4f234b8d1dd5fef2d3c79c4a00fda9942ce80283f4c6afc12bd24a88"],
  ["anchor-furniture", "2b8d9d1c7bf06a534768071ab47c7eb530fbd212cfae88ae741247cc92eab190"],
  ["strip-attach-clean", "b1ac21a222410a6d6426f7df52e69daa0c0f88dc1c93e0ab6b8b6e0f22eeda91"],
  ["sized-kitchen-flat", "da7ecd9ab6b09cb2f0993fb80e8606e3f4cdd32450d89c8752c15e8e1b9161a1"],
  ["sized-bedrooms", "1bbefbfa038e6efa63620a9298cef80f72376bdc791b03875c16717e12f14722"],
  ["sized-wet-room", "c530f3029e2afee7c4ca457ae83408a0a683ce93949e7e344a20b6f450048d82"],
  ["sized-office-mix", "cf22e56bbc347b775ad7f508dba1c41aa5ab81ad05a8fea45157488eab861986"],
  ["shared-partition", "1b634dd8afd2d5922f82e484f9bcef61c10416463136aec0a3f1a890f195038f"],
]);
it("preserves the intent contract over the public corpus and centreline dimensions", () => {
  expect([...expected.keys()]).toEqual(cases.map((entry) => entry.id));
  expectByteRows(
    cases.map((entry) => [entry.id, expected.get(entry.id), digest(entry.source ?? read(entry.golden), entry.expect)]),
  );
}, 60000);
