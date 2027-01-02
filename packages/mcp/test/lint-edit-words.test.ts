/**
 * `lint` says which checks did not run, and `edit` says why it refused and what to do next (RM9.1067).
 */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { runArch } from "../../../test/helpers/cli.js";
import { EDIT_REFUSALS, editRefusal } from "../src/edit-refusals.js";
import { call, connect } from "./helpers.js";

// No room has a `uses`, and their names say nothing, so the checks that read a use are left out.
const NAMELESS = `plan "A" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 4000x3000 label "Zone 1"
  room id=b at (4000,0) size 4000x3000 label "Zone 2"
  door between a and b at center width 900
}`;
const ALL_RUN = readFileSync(new URL("../../../examples/bungalow.arch", import.meta.url), "utf8");

it("lint lists the checks it left out with the reason, as `validate --strict` does, and its findings are as before", async () => {
  const client = await connect();
  for (const profile of [undefined, "uk-residential-advisory"]) {
    const out = await call(client, "lint", { source: NAMELESS, profile });
    const flags = ["--json", ...(profile ? ["--profile", profile] : [])];
    const lint = JSON.parse((await runArch(["lint", "-", ...flags], { input: NAMELESS })).stdout);
    const strict = JSON.parse((await runArch(["validate", "-", "--strict", ...flags], { input: NAMELESS })).stdout);
    expect(out.skipped_checks).toEqual(strict.skipped_checks);
    const skipped = out.skipped_checks as {
      family: string;
      status: string;
      skipped: { reason: string; why: string }[];
    }[];
    expect(skipped.length).toBeGreaterThan(0);
    for (const s of skipped) {
      expect(["partial", "skipped"]).toContain(s.status);
      for (const { reason, why } of s.skipped) expect(why, reason).toMatch(/\w+ \w+/);
    }
    expect((out.diagnostics as { code: string }[]).map((d) => d.code)).toEqual(
      lint.diagnostics.map((d: { code: string }) => d.code),
    );
  }
});

it("lint leaves the field out when every check ran, and when the plan does not resolve", async () => {
  const client = await connect();
  const clean = await call(client, "lint", { source: ALL_RUN });
  expect(clean.ok).toBe(true);
  expect(clean).not.toHaveProperty("skipped_checks");
  expect(await call(client, "lint", { source: 'plan "A" { rom }' })).not.toHaveProperty("skipped_checks");
});

it("every refusal of `edit` is whole sentences, the last one a next step, in this tool's words", () => {
  for (const reason of [...Object.keys(EDIT_REFUSALS), "a-reason-of-a-newer-core", undefined]) {
    for (const r of [{}, { parameter: "W", word: "W", wall: "w", side: "candidate" }]) {
      const said = editRefusal(reason, r);
      expect(said, reason).toMatch(/^[A-Z`].+\.$/);
      expect(said.length, reason).toBeLessThan(260);
      expect(said, reason).not.toMatch(/--|archlang |undefined/);
      expect(said.split(/(?<=\.) (?=[A-Z])/).length, reason).toBeGreaterThan(1);
    }
  }
});

it("edit passes on a newer core's own sentence for a reason this server does not know", () => {
  expect(editRefusal("a-reason-of-a-newer-core", { error: "The roof is in the way." })).toBe("The roof is in the way.");
});

it("edit answers a refusal with its reason and the sentence, and a change with neither", async () => {
  const client = await connect();
  const source = `plan "A" {
  let W = 3000
  room id=a at (0,0) size W x 3000
  room id=b at (0,5000) size 3000x3000
}`;
  const expected_hash = (await call(client, "describe", { source })).source_hash;
  const edit = (args: object) => call(client, "edit", { source, expected_hash, room: "b", old: "3000", ...args });
  const cases: [string, object, RegExp][] = [
    ["parameter", { room: "a", set: "size.w=3200" }, /reads the name `W`\. Pass it as `via`/],
    ["changed-draft", { set: "size.w=3200", expected_hash: "0".repeat(64) }, /Read the plan again/],
    ["changed-number", { set: "size.w=3200", old: "3100" }, /Read the plan again/],
    ["room-id", { set: "size.w=3200", room: "家" }, /Write a unique `id=`/],
    ["unchanged", { set: "size.w=3000" }, /Nothing needs changing/],
  ];
  for (const [reason, args, said] of cases) {
    const out = await edit(args);
    expect(out).toMatchObject({ ok: false, written: false, reason });
    expect(out.error, reason).toMatch(said);
  }
  // The next step of the first one works.
  const moved = await edit({ room: "a", set: "size.w=3200", via: "W" });
  expect(moved.ok).toBe(true);
  expect(moved).not.toHaveProperty("error");
});
