/**
 * The Embed dialog (Share → Embed): a chunk of its own, loaded on the press (actions.ts `showEmbed`), so a
 * first use loads none of it.
 */
import { embedSnippets, exampleImageUrl } from "./embed-snippets.js";
import { escapeHtml } from "./escape.js";
import { COPY_FAILED } from "./notice-core.js";

interface EmbedDialog {
  /** The plan as the `#z=` share codec writes it. */
  hash: string;
  /** The plan is an unedited bundled example. */
  isExample: boolean;
  /** The example whose hosted drawing is the picture on screen, and the storey on screen. */
  drawn: { example: string; level: number | null } | undefined;
  /** What the focus goes back to. */
  returnTo: HTMLElement | null;
  flash: (msg: string) => void;
}

/** Present a copyable iframe snippet that embeds the current plan via the
 *  chrome-less embed page, and a Markdown snippet linking the playground share URL
 *  (`embed.html` is a page, not an image), using the shared `#z=` share codec.
 *  An unedited bundled example shows its docs-site drawing (the storey on screen). */
export function openEmbedDialog({ hash, isExample, drawn, returnTo, flash }: EmbedDialog): void {
  const base = location.origin + location.pathname.replace(/[^/]*$/, "");
  const imageUrl = drawn && exampleImageUrl(drawn.example, drawn.level);
  const { embedUrl, iframe, markdown: md } = embedSnippets(base, hash, imageUrl);
  // A native <dialog> opened with showModal(), as Contribute's and Make your own's are: Escape, the
  // backdrop and × close it, the page behind is inert, and the focus goes back to Share.
  const dialog = document.createElement("dialog");
  dialog.className = "embed-dialog";
  dialog.setAttribute("aria-labelledby", "embedTitle");
  dialog.innerHTML =
    `<div class="embed-box">` +
    `<div class="embed-head"><strong id="embedTitle">Embed this plan</strong><button class="embed-close" type="button" aria-label="Close">×</button></div>` +
    `<label for="embedCode">iframe (HTML)</label><textarea id="embedCode" class="embed-code" readonly rows="3">${escapeHtml(iframe)}</textarea>` +
    `<label for="embedMd">${
      imageUrl
        ? "Markdown (this example's drawing, linking to the plan)"
        : isExample
          ? "Markdown link (the hosted drawing is in the plan's own theme, not a theme override; download an SVG for this one)"
          : "Markdown link (an edited plan has no hosted image; download an SVG for one)"
    }</label>` +
    `<input id="embedMd" class="embed-link embed-md" readonly value="${escapeHtml(md)}" />` +
    `<label for="embedLink">Live editable link</label><input id="embedLink" class="embed-link embed-live" readonly value="${escapeHtml(embedUrl)}&editable=1" />` +
    `<div class="embed-actions">${copyLabel("iframe", "Copy iframe")}${copyLabel("md", "Copy Markdown")}` +
    `<a class="embed-open" href="${embedUrl}&editable=1" target="_blank" rel="noopener">Open embed ↗</a></div>` +
    `</div>`;
  // One at a time: a dialog still fading out from the last press goes now.
  for (const old of document.querySelectorAll("dialog.embed-dialog")) old.remove();
  document.body.appendChild(dialog);
  dialog.addEventListener("close", () => {
    returnTo?.focus();
    // Removed once its exit (panels.css, --dur-base-out) is over.
    setTimeout(() => dialog.remove(), 300);
  });
  dialog.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    if (target === dialog || target?.closest(".embed-close")) dialog.close();
  });
  for (const btn of dialog.querySelectorAll<HTMLButtonElement>(".embed-copy")) {
    let reset: ReturnType<typeof setTimeout> | undefined;
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.snippet === "md" ? md : iframe);
        // The dialog stays open, so the other snippet is one press away; the button says so.
        btn.classList.add("is-done");
        clearTimeout(reset);
        reset = setTimeout(() => btn.classList.remove("is-done"), 1500);
      } catch {
        flash(COPY_FAILED.snippet);
      }
    });
  }
  dialog.showModal();
}

/** A copy button whose two labels share one grid cell, so "Copied" never changes its width. */
function copyLabel(snippet: string, label: string): string {
  return (
    `<button class="embed-copy copy-swap" data-snippet="${snippet}" type="button">` +
    `<span class="copy-idle">${label}</span><span class="copy-done">Copied</span></button>`
  );
}
