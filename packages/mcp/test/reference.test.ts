/**
 * The `reference` tool and the `archlang://reference/{topic}` resource (card AF43): the language spec
 * by topic, cut from the same text the `archlang://spec` resource serves.
 *
 * - A topic comes back exactly as the core's `lookupReference` cuts `spec.llm.md` (an Elements line
 *   inside the page's fence), each once, in the order named.
 * - No topic, an unknown one or too many is `ok:false` with `error_kind` "arguments", every topic and
 *   the nearest spelling: data, never a thrown error. The resource reads the refusal's sentence.
 * - `validate`'s `next` carries `see`, the topics that teach its code, last; none when the code has none.
 * - The instructions start a model on topics, not on the whole spec, which stays named as the fallback.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lookupReference, MAX_REFERENCE_TOPICS, REFERENCE_TOPICS } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { INSTRUCTIONS, REFERENCE_TEMPLATE } from "../src/tools.js";
import { call, CLEAN, connect } from "./helpers.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SPEC = readFileSync(resolve(REPO, "spec.llm.md"), "utf8");

/** A door 100 mm from a meeting wall: `E_OPENING_NIB`, an opening code. */
const NIB = `plan "Nib" {
  units mm
  room id=hall at (0,0) size 1500x4000 uses hall
  room id=bath right-of hall size 2000x2500 uses bath
  walls from rooms exterior 200 partition 100
  door between hall and bath at 100 from start width 800
}
`;

describe("reference tool", () => {
  it("returns the named topics as the core cuts the spec, each once, in the order named", async () => {
    const out = await call(await connect(), "reference", { topics: ["furniture", "door", "Door ", "rules"] });
    const expected = lookupReference(SPEC, ["furniture", "door", "rules"], "x");
    expect(expected.ok).toBe(true);
    expect(out).toEqual({ ok: true, topics: expected.ok ? expected.topics : [] });
    const door = (out.topics as Array<{ topic: string; text: string }>)[1]!;
    const line = SPEC.replace(/\r\n/g, "\n")
      .split("\n")
      .find((l) => l.startsWith("door "));
    expect(door.text).toBe(`\`\`\`text\n${line}\n\`\`\`\n`);
  });

  it.each([
    ["no topic", {}, "empty"],
    ["an empty list", { topics: [] }, "empty"],
    ["only blanks", { topics: [" ", ""] }, "empty"],
    ["a misspelt topic", { topics: ["dorr", "door"] }, "unknown"],
    ["too many topics", { topics: REFERENCE_TOPICS.slice(0, MAX_REFERENCE_TOPICS + 1) }, "too_many"],
  ])("%s is ok:false with every topic and a hint, never a thrown error", async (_, args, reason) => {
    const out = await call(await connect(), "reference", args);
    expect(out).toMatchObject({ ok: false, error_kind: "arguments", reason, topics_available: [...REFERENCE_TOPICS] });
    expect(typeof out.hint).toBe("string");
    if (reason === "unknown") expect(out.unknown).toEqual([{ topic: "dorr", did_you_mean: "door" }]);
  });

  it("bounds what a refusal echoes", async () => {
    const long = "x".repeat(10_000);
    const out = await call(await connect(), "reference", { topics: [long] });
    expect((out.unknown as Array<{ topic: string }>)[0]!.topic.length).toBeLessThanOrEqual(65);
    expect(JSON.stringify(out).length).toBeLessThan(2_000);
    // Many names, none a topic: refused on the count before any is spelled or echoed back.
    const many = Array.from({ length: 10_000 }, (_, i) => `nope${i}`);
    const refused = await call(await connect(), "reference", { topics: many });
    expect(refused.reason).toBe("too_many");
    expect(refused.unknown).toBeUndefined();
    expect(JSON.stringify(refused).length).toBeLessThan(2_000);
  });

  it("lists every topic in its argument's description", async () => {
    const tool = (await (await connect()).listTools()).tools.find((t) => t.name === "reference")!;
    const described = (tool.inputSchema.properties as Record<string, { description?: string }>).topics!.description!;
    for (const t of REFERENCE_TOPICS) expect(described).toContain(t);
  });
});

describe("archlang://reference/{topic}", () => {
  it("is a resource template whose topic reads as the tool returns it", async () => {
    const client = await connect();
    const templates = (await client.listResourceTemplates()).resourceTemplates.map((t) => t.uriTemplate);
    expect(templates).toEqual([REFERENCE_TEMPLATE]);
    const tool = await call(client, "reference", { topics: ["stair"] });
    const read = await client.readResource({ uri: "archlang://reference/stair" });
    expect((read.contents[0] as { text?: string }).text).toBe((tool.topics as Array<{ text: string }>)[0]!.text);
  });

  it("an unknown topic reads as the topic list and the nearest spelling", async () => {
    const read = await (await connect()).readResource({ uri: "archlang://reference/furnture" });
    const text = String((read.contents[0] as { text?: string }).text);
    expect(text).toContain('did you mean "furniture"');
    for (const t of REFERENCE_TOPICS) expect(text).toContain(t);
  });

  it("decodes a topic's escapes once: %6F reads as o, %256F stays %6F", async () => {
    const client = await connect();
    const text = async (uri: string) =>
      String(((await client.readResource({ uri })).contents[0] as { text?: string }).text);
    expect(await text("archlang://reference/d%6For")).toBe(await text("archlang://reference/door"));
    expect(await text("archlang://reference/d%256For")).toContain('not a topic: "d%6for"');
  });
});

describe("validate · next.see", () => {
  it("names the topics that teach next's code, as the last key of next", async () => {
    const out = await call(await connect(), "validate", { source: NIB });
    const next = out.next as Record<string, unknown>;
    expect(next.code).toBe("E_OPENING_NIB");
    expect(next.see).toEqual(["door", "window", "opening"]);
    expect(Object.keys(next).at(-1)).toBe("see");
  });

  it("is absent when nothing is next", async () => {
    expect((await call(await connect(), "validate", { source: CLEAN })).next).toBeNull();
  });
});

describe("instructions · starter first", () => {
  it("start a model on the reference topics, with the whole spec only as the fallback", () => {
    const reference = INSTRUCTIONS.indexOf("reference tool");
    const spec = INSTRUCTIONS.indexOf("archlang://spec");
    expect(reference, "the instructions name the reference tool").toBeGreaterThan(-1);
    expect(spec, "the whole spec stays named").toBeGreaterThan(reference);
    expect(INSTRUCTIONS).toMatch(/topics \["rules", "start"\]/);
    expect(INSTRUCTIONS).toMatch(/fallback: the `archlang:\/\/spec` resource/);
    // The old single entry, which sent every model to the whole page first.
    expect(INSTRUCTIONS).not.toMatch(/read the `archlang:\/\/spec` resource: the whole language/);
    for (const t of ["rules", "start"]) expect(REFERENCE_TOPICS).toContain(t);
  });
});
