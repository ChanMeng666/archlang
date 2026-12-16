# Packages built on ArchLang

The [JavaScript library](/javascript) lets your own program read a plan's facts and add element
types to a single compile, with no fork of ArchLang. Checked against `@chanmeng666/archlang`
1.74.1; import only from the package root, `@chanmeng666/archlang`.

## Without a fork

Two complete programs are in the repository's
[`tools/extend-without-fork`](https://github.com/ChanMeng666/archlang/tree/main/tools/extend-without-fork)
folder. Copy a file into your project and run `npm install @chanmeng666/archlang` beside it.

**Room statistics.** `describe()` returns each room's uses and area, so counting them is ordinary
JavaScript:

```js
import { describe } from "@chanmeng666/archlang";

const facts = describe(source);
if (!facts.ok) throw new Error(facts.diagnostics[0].message);
for (const room of facts.rooms) console.log(room.label, room.uses, room.area_m2);
```

**A drawing element.** An element is an `ElementDef`: it parses its statement, resolves it, gives
its bounds and draws primitives. Pass it to `compile(source, { plugins })`, and to `describe()` or
`lint()` the same way. `survey_marker.mjs` adds `marker (x, y) r <mm>` in about 60 lines:

```js
import { compile, registerElement } from "@chanmeng666/archlang";

const marker = registerElement({ kind: "survey-marker", keyword: "marker", parse, idPrefix, resolve, bounds, render });
const { svg, diagnostics } = compile(source, { plugins: [marker] });
```

A plan with a mistake, in ArchLang or in the plugin's own statement, comes back as diagnostics
with a code and a byte span; nothing is thrown. Declare `measures` and `drawCost` too: the
compiler holds every coordinate an element reports to its modelling range and charges what it
draws to the drawing budget. The full contract is the
[`ElementDef` reference](/reference#architecture-for-contributors).

What is not supported:

- The ArchLang CLI, MCP servers and playground do not load third-party code, so a plan that uses a
  plugin's word compiles only in your own program.
- A plugin lasts one call. `registerElement` checks a definition and returns it; it installs
  nothing, and the next `compile()` without `plugins` does not know the word.
- Paths inside the package (`@chanmeng666/archlang/dist/…`) are not public and can move in any
  release.
- A plugin's own diagnostic codes are not in ArchLang's [error catalogue](/errors).

## Contribute to ArchLang itself

A built-in element, a fixture symbol or a language change goes to the repository as a pull request:
see [CONTRIBUTING.md](https://github.com/ChanMeng666/archlang/blob/main/CONTRIBUTING.md). A package
of your own can be listed below once it meets the
[community listing criteria](/reference#community-packages).

## ArchLang packages

- [`@chanmeng666/archlang-3d`](/3d) makes a 3D preview from the same plan.
- [`@chanmeng666/archlang-mcp`](/mcp) lets an MCP client write, compile and check plans through a local server.
- [`@chanmeng666/arch-plan`](/embed) provides the `<arch-plan>` web component for drawing a plan in a web page.
- [`@chanmeng666/archlang-font-cjk`](https://www.npmjs.com/package/@chanmeng666/archlang-font-cjk) supplies the optional font for Chinese, Japanese and Korean labels in PDF and PNG exports.

## Community packages

[`archlang-mep`](https://www.npmjs.com/package/archlang-mep) by bytesCaleb produces preliminary
electrical and plumbing sheets for discussion with the trades. It includes `nz`, `au`, `us` and `cn`
rules. Setting-out schedules and a material take-off are available only with the `nz` rules.

The drawings below show the same furnished flat. ArchLang drew the floor plan.
The independent community package `archlang-mep` by bytesCaleb (MIT) drew the two service sheets.
ArchLang's maintainers have not reviewed the package.
Its sheets are not a compliance check. See the [community listing criteria](/reference#community-packages).

[![The furnished ArchLang flat beside preliminary electrical and plumbing sheets from archlang-mep, an independent community package by bytesCaleb (not reviewed by ArchLang's maintainers). The sheets are not a compliance check.](/community/furnished-flat-mep.svg)](/community/furnished-flat-mep.svg)

With Node.js 20 or later, run `npx archlang-mep plan.arch`. [Source and MIT licence](https://github.com/bytesCaleb/archlang-mep)
