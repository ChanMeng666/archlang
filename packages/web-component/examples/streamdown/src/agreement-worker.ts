/**
 * Makes a receipt away from the page. The checks need far more of the compiler than a drawing does,
 * so this worker has a bundle of its own: the first plan's download stays what `slim-core.ts` keeps
 * small, and this one is fetched only once an edit has come back.
 */
import * as core from "../node_modules/@chanmeng666/archlang/dist/index.js";
import own from "../package.json";
import { coreTools, type Explained, explain } from "./agreement";

const tools = coreTools(core, own.dependencies["@chanmeng666/archlang"]);

addEventListener("message", async ({ data }: MessageEvent<Omit<Explained, "tools">>) => {
  // A failure must reach the page, which otherwise waits for ever: null reads as "not checked" there.
  postMessage(await explain({ ...data, tools }).catch(() => null));
});
