import { run, single, lines, ready } from "./lab.mjs";
import { inflateRawSync } from "node:zlib";
import assert from "node:assert/strict";
const file = `plan "P" {
room id=p at (0,0) size 4000x2000
}`;
const broken = `plan "R" {
  wall partition thickness 150 { (0,0) arc (3000,0) radius 500 }
}`;
await run(async (open) => {
  const p = await open(single);
  const l = (s) => p.locator(s);
  const press = (k) => p.keyboard.press(k);
  const content = () => lines(p).then((a) => a.join("\n"));
  const settle = async (src) => {
    await p.waitForFunction((t) => localStorage.getItem("archlang.pg.source") === t, src);
    await ready(p);
  };
  await l(".cm-content").focus();
  await press("Control+a");
  await press("Backspace");
  const data = await p.evaluateHandle(
    (s) => {
      const d = new DataTransfer();
      d.items.add(new File([s], "plan.arch", { type: "text/plain" }));
      return d;
    },
    file.replaceAll("\n", "\r\n"),
  );
  const box = await l(".cm-content").boundingBox();
  await l(".cm-content").dispatchEvent("drop", { dataTransfer: data, clientX: box.x + 3, clientY: box.y + 12 });
  await data.dispose();
  await settle(file);
  console.log("dropped CRLF, LF-normalized", (await content()) === file, await l("#facts").innerText());
  await p.click("#more > summary");
  await p.click("#formatSrc");
  await l("#statusText").filter({ hasText: "Formatted" }).waitFor({ state: "attached" });
  console.log("Format", await lines(p));
  await l(".cm-content").focus();
  await press("Control+z");
  await settle(file);
  assert.equal(await content(), file);
  await l("#planPicker").click();
  await l('.gal-card[data-label="Two-bed flat"]').click();
  await l("#statusAction").filter({ hasText: "Undo" }).waitFor();
  await ready(p);
  console.log("gallery", await l("#planName").textContent());
  await l("#statusAction").click();
  await ready(p);
  await settle(file);
  console.log("gallery undo", (await content()) === file);
  await l(".cm-content").focus();
  await press("Control+a");
  await p.keyboard.insertText(broken);
  await settle(broken);
  await l(".contrib-open").waitFor();
  const posts = [];
  await p.route("**/api/share", (r) => {
    const body = r.request().postDataJSON();
    posts.push([body.contribute, inflateRawSync(Buffer.from(body.z, "base64url")).toString() === broken]);
    return r.fulfill({ json: { id: "Local030" } });
  });
  await p.click(".contrib-open");
  await p.click(".contrib-cancel");
  console.log("cancel POSTs", posts.length);
  await p.click(".contrib-open");
  await p.click(".contrib-send");
  await l(".contrib-link").waitFor();
  console.log("local intercepted [contribute,source matches]", posts);
  await p.click(".contrib-cancel");
  await p.click(".diag-undo");
  await settle(file);
  console.log("diagnostic undo", (await content()) === file);
  await p.reload();
  await ready(p);
  await l(".cm-content").waitFor();
  console.log("reload", (await content()) === file);
});
