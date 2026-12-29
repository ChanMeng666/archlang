import { strict as assert } from "node:assert";
import { local, log, room, hash } from "./local.mjs";
import { variants as v } from "./plans.mjs";
await local(async ({ call, cli, raw }) => {
  for (const source of [v.shortComment, v.comment, v.partial]) {
    for (const at of [source.length, source.length + 1]) {
      const m = await call("complete", { source, at });
      const c = await cli(["complete", "-", "--at", String(at)], source);
      assert.deepEqual(m.items, c.data.items);
      log("complete", source, at, c.status, m.items.length, m.items[0]?.label);
    }
  }
  let outputs = 0,
    roundTrips = 0;
  for (const [key, source] of Object.entries(v)) {
    for (const format of ["txt", "json"]) {
      const m = await call("compile", { source, format });
      const c = await cli(["compile", "-", "-f", format], source);
      assert.equal(m.ok, c.data.ok, key);
      assert.deepEqual(m.diagnostics, c.data.diagnostics, key);
      assert.deepEqual(m.dropped, c.data.dropped, key);
      if (!m.ok) continue;
      const quiet = await call("compile", { source, format, diagnostics_only: true });
      assert.equal(quiet.ok, m.ok);
      assert.deepEqual(m.diagnostics, quiet.diagnostics);
      assert(!("output" in quiet) && !quiet.pages?.some((page) => "output" in page));
      for (const page of m.pages ?? [m]) {
        const flags = page.level !== undefined ? ["--level", String(page.level)] : [];
        const r = await cli(["compile", "-", "-o", "-", "-f", format, ...flags], source, false);
        assert.equal(r.status, 0);
        const text = r.bytes.toString();
        assert.deepEqual(format === "txt" ? text : JSON.parse(text), page.output, key);
        outputs++;
      }
      if (format === "json") {
        assert(m.schema);
        const original = await call("compile", { source });
        const back = await call("compile", { plan_json: m.output });
        assert(back.ok, key);
        const reverse = Object.fromEntries(Object.entries(m.output).reverse());
        const other = await call("compile", { plan_json: reverse });
        assert.equal(other.plan_json_hash, back.plan_json_hash, key);
        assert.equal(back.output, other.output, key);
        if (!m.dropped) {
          assert.equal(hash(back.output), hash(original.output), key);
          roundTrips++;
        } else if (original.output !== back.output)
          log(
            "loss reported",
            key,
            m.dropped.map((r) => r.clause),
          );
      }
    }
  }
  log({ outputs, roundTrips });
  for (const [source, width, level] of [
    [room, undefined],
    [room, 1],
    [room, 4097],
    [v.tall, undefined],
    [v.upper, 512],
    [v.upper, 512, 1],
  ]) {
    const m = await call("compile", { source, format: "png", width, level });
    assert(m.ok && Math.max(m.width, m.height) <= 4096);
    const l = level ?? m.levels?.[0];
    const flags = l === undefined ? [] : ["--level", String(l)];
    const c = await cli(
      ["compile", "-", "-f", "png", "--width", String(m.width), "--scale", "1", "-o", "-", ...flags],
      source,
      false,
    );
    log("PNG", {
      requested: width,
      level,
      levels: m.levels,
      width: m.width,
      height: m.height,
      pages: "pages" in m,
      output: "output" in m,
      status: c.status,
      equal: m.imageDigest === hash(c.bytes),
    });
    assert.equal(m.imageDigest, hash(c.bytes));
  }
  for (const n of [64, 65]) {
    const prefix = "p".repeat(n);
    const args = { source: room, accessible: true, annotate: true, acc_id_prefix: prefix };
    const c = await cli(
      ["compile", "-", "--accessible", "--annotate", "--acc-id-prefix", prefix, "-o", "-"],
      room,
      false,
    );
    if (n === 64) {
      const r = await call("compile", args);
      assert(
        r.output.includes(prefix + "-title") &&
          r.output.includes('role="button"') &&
          r.output.includes('data-arch-id="a"'),
      );
      assert.equal(hash(r.output), hash(c.bytes));
    } else assert((await raw("compile", args)).isError);
    log("prefix", n, c.status);
  }
  for (const level of [undefined, 1]) {
    const m = await call("compile", { source: v.upper, format: "png", width: 512, level });
    const c = await cli(
      ["compile", "-", "-f", "png", "--width", "512", ...(level !== undefined ? ["--level", String(level)] : [])],
      v.upper,
    );
    log(
      "storey",
      v.upper,
      { level, levels: m.levels, pages: m.pages, diagnostics: m.diagnostics },
      { cli: c.status, pages: c.data.pages, diagnostics: c.data.diagnostics },
    );
  }
  const strict = await call("compile", { source: v.tall, strict: true });
  const result = await cli(["compile", "-", "--strict"], v.tall);
  const pick = (x) => x.diagnostics.find((d) => d.code === "W_ANNOTATION_OVERLAP");
  const { overprint, ...rest } = pick(strict);
  assert.deepEqual(rest, pick(result.data));
  log("strict overlap", result.status, { overprint });
  const overlays = ["woflv", "circulation", "headroom", "woflv"];
  const m = await call("compile", { source: room, overlays });
  const c = await cli(["compile", "-", "--overlay", overlays.join(","), "-o", "-"], room, false);
  assert(m.ok && hash(m.output) === hash(c.bytes));
});
