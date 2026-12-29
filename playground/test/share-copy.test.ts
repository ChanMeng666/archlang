import { JSDOM } from "jsdom";
import { expect, it, vi } from "vitest";
import { mountActions } from "../src/actions.js";
import { mountSheet } from "../src/make-own.js";
import type { FlashOpts } from "../src/notice-core.js";
import { LINK_INFLATE_CAP_BYTES, srcFromHash } from "../src/share.js";

it("copies through the UTF-8 limit, then offers the exact .arch file without copying or posting", async () => {
  const { window } = new JSDOM("<main></main>");
  // Use the native URL parser even on runtimes that fall back to a 1.4 MB raw #src= fragment.
  const location = new URL("https://p.example/");
  vi.spyOn(window.history, "replaceState").mockImplementation((_data, _title, hash) => {
    location.hash = String(hash);
  });
  const full = window.document.createElement("button");
  const short = window.document.createElement("button");
  const embed = window.document.createElement("button");
  const writeText = vi.fn(async (_text: string) => {});
  const post = vi.fn();
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", window.document);
  vi.stubGlobal("location", location);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("fetch", post);
  try {
    const prefix = 'plan "A" { room id=r at (0,0) size 3000x2000 }\n#é';
    const atCap = prefix + "x".repeat(LINK_INFLATE_CAP_BYTES - Buffer.byteLength(prefix));
    let source = atCap;
    let notify: (message: string, opts?: FlashOpts) => void;
    mountActions({
      getSource: () => source,
      isEditing: () => true,
      is3d: () => true,
      getLinkLevel: () => 2,
      getShortLinkLevel: () => "#level=2",
      working: () => {},
      flash: (message: string, opts?: FlashOpts) => notify(message, opts),
      els: {
        copyLinkBtn: full,
        copyShortLinkBtn: short,
        embedBtn: embed,
        savedBtn: window.document.createElement("button"),
        chatLinks: [],
        downloadBtns: [],
      },
    } as unknown as Parameters<typeof mountActions>[0]);
    const click = (button: HTMLButtonElement) =>
      new Promise<{ message: string; opts?: FlashOpts }>((resolve) => {
        notify = (message, opts) => resolve({ message, opts });
        button.click();
      });

    expect((await click(full)).message).toBe("Link copied");
    const href = writeText.mock.calls[0]![0];
    expect(href).toMatch(/&level=2&3d$/);
    expect(await srcFromHash(new URL(href).hash)).toBe(atCap);
    const before = location.href;
    source += "x"; // One byte over, but still only LINK_INFLATE_CAP_BYTES UTF-16 code units.
    const download = vi.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const blob = vi.spyOn(URL, "createObjectURL");
    for (const button of [full, short, embed]) {
      const { message, opts } = await click(button);
      expect(message).toMatch(/too large.*no link copied/i);
      expect(opts?.action?.label).toBe("Download .arch");
      expect(location.href).toBe(before);
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(post).not.toHaveBeenCalled();
      expect(download).not.toHaveBeenCalled();
      opts!.action!.run();
      expect((download.mock.contexts[0] as HTMLAnchorElement).download).toBe("floorplan.arch");
      expect(await (blob.mock.calls[0]![0] as Blob).text()).toBe(source);
      download.mockClear();
      blob.mockClear();
    }
    const body = window.document.querySelector("main")!;
    mountSheet(body, { getSource: () => source });
    const prompt = body.querySelector("#moPrompt")!.textContent;
    body.querySelector<HTMLButtonElement>("#moStartHere")!.click();
    expect(body.querySelector("#moStatus")!.textContent).toMatch(/too large/i);
    expect(body.querySelector("#moPrompt")!.textContent).toBe(prompt);
    const save = body.querySelector<HTMLButtonElement>("#moStatus button")!;
    expect(save.textContent).toBe("Download .arch");
    expect(download).not.toHaveBeenCalled();
    save.click();
    expect((download.mock.contexts[0] as HTMLAnchorElement).download).toBe("floorplan.arch");
    expect(await (blob.mock.calls[0]![0] as Blob).text()).toBe(source);
    expect(location.href).toBe(before);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.close();
  }
});
