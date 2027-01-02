// Who wakes when on /examples, and on a page of fences such as /reference. Turning a plan's preview into a live editor compiles and describes
// it, up to a second on a slow phone, and the page takes no input meanwhile. So the plan the
// reader has reached wakes at once and the ones beside it wait here for idle time, one step at a
// time: input that comes between two steps is handled first. A touched editor holds the queue
// back until the reader pauses, though a plan that scrolls into the window still wakes. There is
// one queue for the page, shared by every widget on it.

/** A preview that can wake: all at once, or as steps that each leave the page free afterwards. */
export interface Sleeper {
  /** Length of its source, a stand-in for what waking it costs. */
  chars: number;
  wake(): void;
  steps(): (() => void)[];
}

/** A plan wakes when it comes this close to the window. */
const NEAR_PX = 600;
/** After a plan woke at once, how long the page is left to a reader who starts editing right away. */
const HEADSTART_MS = 300;
/** How long an editor must be left alone before the plans beside it go on waking. */
const QUIET_MS = 1000;
/** A page that is never idle (an animation, a slow phone) still wakes its plans. */
const IDLE_TIMEOUT_MS = 1000;
/** Without `requestIdleCallback` (Safari): a gap long enough for a waiting tap to land. */
const FALLBACK_GAP_MS = 32;

const sleepers = new Map<Element, Sleeper>();
const awake = new Set<Element>();
let waiting: { el: Element; steps: (() => void)[] }[] = [];
let ticket = 0; // only the newest plan() or pause may act
let paused = false; // an editor was touched less than QUIET_MS ago
let settling = false; // a plan was woken at once and may not be on screen yet
let headstart = false; // ... and its reader still has the page to themselves

function plan(): void {
  const mine = ++ticket;
  const go = () => {
    if (mine !== ticket) return;
    settling = false;
    if (headstart) setTimeout(() => mine === ticket && endHeadstart(), HEADSTART_MS);
    else next();
  };
  // The frame first: idle time can begin before the plan woken just now is on screen.
  requestAnimationFrame(() => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: IDLE_TIMEOUT_MS });
    else setTimeout(go, FALLBACK_GAP_MS);
  });
}

/** Also on a scroll: a reader who moves on is not about to edit. */
function endHeadstart(): void {
  removeEventListener("scroll", endHeadstart);
  headstart = false;
  if (!paused) plan();
}

function next(): void {
  const job = waiting[0];
  const step = job?.steps.shift();
  if (job && !job.steps.length) waiting.shift();
  if (waiting.length) plan();
  step?.();
}

function drop(el: Element): void {
  waiting = waiting.filter((job) => job.el !== el);
}

/**
 * Pixels of the plan inside the window; below zero, how far outside it is. A plan the reader has
 * passed, whose tail is all that still shows in the upper half, counts as last of those near: a
 * link to a plan leaves the one before it like that.
 */
function inWindow(el: Element): number {
  const { top, bottom } = el.getBoundingClientRect();
  const inside = Math.min(bottom, window.innerHeight) - Math.max(top, 0);
  return top < 0 && bottom < window.innerHeight / 2 ? Math.min(inside, -NEAR_PX) : inside;
}

function arrive(entries: IntersectionObserverEntry[], observer: IntersectionObserver): void {
  // A fast scroll can queue several crossings of one plan before delivery; the last one counts.
  const last = new Map(entries.map((e) => [e.target, e]));
  // Out of the window is still near; only a plan that is no longer near leaves the queue.
  if (observer === observers?.[0]) for (const e of last.values()) if (!e.isIntersecting) drop(e.target);
  const come = new Set(
    [...last.values()].filter((e) => e.isIntersecting && sleepers.has(e.target)).map((e) => e.target),
  );
  if (!come.size) return;
  // Measured now, and not only for this batch: it can hold a crossing from before a scroll beside
  // one from after it, and the other observer may be about to report a plan that matters more.
  const near = [...sleepers.keys()]
    .filter((el) => come.has(el) || !waiting.some((job) => job.el === el))
    .map((el) => ({ el, inside: inWindow(el) }))
    .filter(({ el, inside }) => come.has(el) || inside >= -NEAR_PX)
    .sort((a, b) => b.inside - a.inside);
  const front = near[0]!;
  // The plan that fills most of the window wakes at once. One that is only near does so while the
  // reader has no live plan in front of them, and otherwise waits like the rest.
  const idle = () => !waiting.length && !paused && ![...awake].some((el) => inWindow(el) > 0);
  const reached = !settling && (front.inside > 0 || idle());
  if (reached) {
    settling = headstart = true;
    addEventListener("scroll", endHeadstart, { passive: true });
  }
  for (const { el } of near) {
    if (!come.has(el) || (reached && el === front.el) || waiting.some((job) => job.el === el)) continue;
    waiting.push({ el, steps: sleepers.get(el)!.steps() });
  }
  if (!paused) plan();
  if (reached) sleepers.get(front.el)!.wake();
}

let observers: IntersectionObserver[] | undefined;

/** Wake this preview when the reader comes near. */
export function watchSleeper(el: Element, sleeper: Sleeper): void {
  // Two crossings matter: coming near, and coming into the window while still waiting.
  observers ??= [`${NEAR_PX}px`, "0px"].map((rootMargin) => new IntersectionObserver(arrive, { rootMargin }));
  sleepers.set(el, sleeper);
  for (const o of observers) o.observe(el);
}

/** The preview is an editor now. `after` readies it for an edit, in idle time, before others wake. */
export function wokeUp(el: Element, after: (() => void)[]): void {
  leaveQueue(el);
  awake.add(el);
  if (after.length) waiting.unshift({ el, steps: after });
  if (!paused) plan();
}

/** The widget is gone. */
export function leaveQueue(el: Element): void {
  for (const o of observers ?? []) o.unobserve(el);
  sleepers.delete(el);
  awake.delete(el);
  drop(el);
}

/** The reader is in an editor: the queue stands still until they pause. It holds back only plans
 * that wait; one that comes into the window meanwhile is what the reader went to, and wakes. */
export function editorTouched(event?: Event): void {
  if (event && event.type !== "focus") rehearsed = true; // the edit is here: no practice after it
  if (!waiting.length) return;
  const mine = ++ticket;
  paused = true;
  settling = headstart = false;
  setTimeout(() => {
    if (mine !== ticket) return;
    paused = false;
    plan();
  }, QUIET_MS);
}

// Waking a large plan beside the one in hand used to warm up the compiler for the first edit. Now
// that the large plan waits, an edit made at once would run cold code, about 20 ms slower on a slow
// phone. So a small plan is compiled and described a few more times as it wakes, if waking the plans
// that now wait would have cost more than that. Otherwise the reader would wait longer than before:
// a larger plan's rounds cost far more, and a plan with little beside it never had the warm-up.
const REHEARSAL_ROUNDS = 12;
/** Room for First Room (1,094 characters); most plans on the page are larger. */
const REHEARSAL_MAX_CHARS = 2000;
/** The least source, all told, that must wait beside it for the rehearsal to be the cheaper. */
const REHEARSAL_MIN_WAITING_CHARS = 10_000;
/** No round starts later than this after the first, however slow the machine. */
const REHEARSAL_MS = 500;
let rehearsed = false; // done, given up or not needed: one try per page load

/** Practise the first edit on a plan that just woke, until the reader does anything. */
export function rehearse(el: Element, chars: number, round: (n: number) => void): void {
  if (rehearsed) return;
  rehearsed = true;
  let beside = 0;
  for (const [other, sleeper] of sleepers) if (inWindow(other) >= -NEAR_PX) beside += sleeper.chars;
  if (chars > REHEARSAL_MAX_CHARS || beside < REHEARSAL_MIN_WAITING_CHARS) return;
  const until = performance.now() + REHEARSAL_MS;
  // Chromium says when input is waiting; elsewhere the time limit is all there is.
  const { scheduling } = navigator as Navigator & { scheduling?: { isInputPending?(): boolean } };
  for (let n = 1; n <= REHEARSAL_ROUNDS && performance.now() < until; n++) {
    // `awake` lets go of a plan when its page is left.
    if (!awake.has(el) || document.hidden || scheduling?.isInputPending?.()) return;
    round(n);
  }
}
