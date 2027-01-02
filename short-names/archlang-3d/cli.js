#!/usr/bin/env node
// Runs @chanmeng666/archlang-3d's own command, which sits beside its main module.
await import(new URL("./cli.js", import.meta.resolve("@chanmeng666/archlang-3d")).href);
