/**
 * Build the notice element: a `role="status"` strip with the sentence and a dismiss
 * button that removes it. No persistence or focus change. A status
 * region is announced without moving the caret out of the editor.
 *
 * Dismissed, it fades out (`.shared-notice-gone`, panels.css) and is then removed; `onLeave` is
 * handed that removal, so the page can glide the drawing into the room the strip leaves.
 */
export function createSharedNotice(
  sentence: string,
  doc: Document = document,
  onLeave: (remove: () => void) => void = (remove) => remove(),
): HTMLElement {
  const el = doc.createElement("div");
  el.className = "shared-notice";
  el.setAttribute("role", "status");

  const text = doc.createElement("p");
  text.className = "shared-notice-text";
  text.textContent = sentence;

  const dismiss = doc.createElement("button");
  dismiss.type = "button";
  dismiss.className = "shared-notice-dismiss";
  dismiss.textContent = "Dismiss";
  dismiss.setAttribute("aria-label", "Dismiss the shared-plan notice");
  dismiss.addEventListener("click", () => {
    el.classList.add("shared-notice-gone");
    // Removed once faded (--dur-press); a browser that runs no transition gets the timer.
    let done = false;
    const remove = () => {
      if (done) return;
      done = true;
      onLeave(() => el.remove());
    };
    el.addEventListener("transitionend", remove, { once: true });
    setTimeout(remove, 120);
  });

  el.append(text, dismiss);
  return el;
}
