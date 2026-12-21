/**
 * Appear / disappear for lazy 3D panels (Present, Inspect, Walk options / map).
 * Enter: opacity + translate at --dur-base on --ease-out. Exit: --dur-base-out on --ease-in,
 * then `hidden` (CSS `.is-closing`). Under reduced motion every duration is 0 and the panel
 * shuts at once. Loaded only with the 3D chunks — never on the startup / compiler path.
 */

const closing = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

/** Panel exit duration from `--dur-base-out`, in ms; 0 under reduced motion. */
export function panelCloseMs(): number {
  if (typeof getComputedStyle !== "function") return 0;
  const v = getComputedStyle(document.documentElement).getPropertyValue("--dur-base-out").trim();
  const n = Number.parseFloat(v);
  if (!(n > 0)) return 0;
  return v.endsWith("ms") ? n : n * 1000;
}

/** Tab / content cross-fade duration from `--dur-fast`, in ms; 0 under reduced motion. */
export function panelFastMs(): number {
  if (typeof getComputedStyle !== "function") return 0;
  const v = getComputedStyle(document.documentElement).getPropertyValue("--dur-fast").trim();
  const n = Number.parseFloat(v);
  if (!(n > 0)) return 0;
  return v.endsWith("ms") ? n : n * 1000;
}

/** Slow-out duration from `--dur-slow-out`, in ms; 0 under reduced motion. */
export function panelSlowOutMs(): number {
  if (typeof getComputedStyle !== "function") return 0;
  const v = getComputedStyle(document.documentElement).getPropertyValue("--dur-slow-out").trim();
  const n = Number.parseFloat(v);
  if (!(n > 0)) return 0;
  return v.endsWith("ms") ? n : n * 1000;
}

export const isPanelClosing = (el: HTMLElement): boolean => closing.has(el);

/** Show `el` (clear closing mid-exit so it reverses from where it is). */
export function openPanel(el: HTMLElement): void {
  const t = closing.get(el);
  if (t !== undefined) {
    clearTimeout(t);
    closing.delete(el);
    el.classList.remove("is-closing");
  }
  el.hidden = false;
}

/** Hide `el` after its exit transition; `then` runs once it is shut. */
export function closePanel(el: HTMLElement, then?: () => void): void {
  if (el.hidden || closing.has(el)) return;
  const ms = panelCloseMs();
  if (ms === 0) {
    el.hidden = true;
    el.classList.remove("is-closing");
    then?.();
    return;
  }
  el.classList.add("is-closing");
  closing.set(
    el,
    setTimeout(() => {
      closing.delete(el);
      el.classList.remove("is-closing");
      el.hidden = true;
      then?.();
    }, ms),
  );
}

/** Shut at once (mode change, bind), dropping any exit under way. */
export function shutPanel(el: HTMLElement): void {
  const t = closing.get(el);
  if (t !== undefined) {
    clearTimeout(t);
    closing.delete(el);
  }
  el.classList.remove("is-closing");
  el.hidden = true;
}

/**
 * Soft-swap panel body content: paint under opacity 0, then fade in at --dur-fast. Under reduced
 * motion the swap is immediate. `paint` runs synchronously so focus and readouts stay current.
 */
export function swapPanelBody(body: HTMLElement, paint: () => void): void {
  const ms = panelFastMs();
  if (ms === 0 || body.hidden) {
    body.classList.remove("is-switching");
    paint();
    return;
  }
  body.classList.add("is-switching");
  paint();
  // Two frames: one applies opacity 0 with the new tree, the next releases the fade-in.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => body.classList.remove("is-switching"));
  });
}
