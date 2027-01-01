/** The playground's one wait for the browser's idle time (ruling MP-D4): main.ts's idle import and the header
 * actions' warm-up (actions.ts) load through it. */

/** A browser with no `requestIdleCallback` (Safari) waits this long instead. */
const IDLE_FALLBACK_MS = 3000;

/**
 * Run `task` once the browser has time to spare. No deadline is passed, so the browser is never forced
 * into it. Chromium gives out idle time between frames: on a page with nothing left to
 * draw it can hold the callback until the next frame, however long that is, and the page then sits
 * there without its modules. So frames are asked for until the callback has run. One frame is not
 * enough: the time to spare is what is left before the next one. A hidden tab draws none
 * (`playground/test/when-idle.test.ts`).
 */
export function whenIdle(task: () => void): void {
  if (!("requestIdleCallback" in window)) {
    setTimeout(task, IDLE_FALLBACK_MS);
    return;
  }
  let frame = 0;
  const draw = () => {
    frame = requestAnimationFrame(draw);
  };
  requestIdleCallback(() => {
    cancelAnimationFrame(frame);
    task();
  });
  draw();
}
