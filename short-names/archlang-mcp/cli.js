#!/usr/bin/env node
// Runs @chanmeng666/archlang-mcp's own command. It starts only as the process's script, so name it as that.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

process.argv[1] = createRequire(import.meta.url).resolve("@chanmeng666/archlang-mcp/dist/server.js");
await import(pathToFileURL(process.argv[1]).href);
