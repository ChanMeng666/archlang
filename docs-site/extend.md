# Packages built on ArchLang

The [JavaScript library](/javascript) lets an application add element types to a single
compile. To build a package, implement the [`ElementDef` contract](/reference#architecture-for-contributors)
and pass your elements to `compile(source, { plugins })` in your own application or CLI.
The ArchLang CLI, MCP servers and playground do not load third-party code.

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
