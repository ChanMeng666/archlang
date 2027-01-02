#!/usr/bin/env node
// Runs @chanmeng666/archlang's own command, which sits beside its main module.
await import(new URL("./cli.js", import.meta.resolve("@chanmeng666/archlang")).href);
