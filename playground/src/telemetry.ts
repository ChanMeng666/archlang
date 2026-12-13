/**
 * The page's events (ruling RM-D86, card FW4): what the playground counts, sent to its own Worker
 * (`POST /api/event`, worker/event-core.ts) with `navigator.sendBeacon`, and nothing else. An event
 * is a name, one listed word and the catalogued codes it concerns: never the plan, a label, an id,
 * a cookie or an account. A contributed plan (ruling RM-D87) is no event of this page's: the
 * Worker marks it itself (contribute.ts).
 *
 * Nothing is sent when the browser asks not to be tracked (`navigator.globalPrivacyControl`, or
 * `doNotTrack === "1"`), by an automated browser (`navigator.webdriver`: the e2e suites and the
 * nightly run on the live site, which are no one's use), or where `sendBeacon` is missing (there is
 * no fallback). A send that throws is dropped: an event never fails or delays what the page does.
 *
 * The editor compiles on every edit, so compiles are debounced: one is sent only after
 * {@link COMPILE_IDLE_MS} with no newer compile (none during a burst of typing), and then only if
 * the same outcome and codes were not sent within {@link COMPILE_REPEAT_MS}.
 *
 * Two events count first edits (card RM9.117), each at most once a page load and with no id, so
 * no two loads can be joined: `example_open` when the editor first holds a bundled plan or the
 * plan this visit's link opened (its name, or `share`), and `edit_ok` for the first compile
 * without errors of the text the editor holds after a user's edit (where that edit started:
 * `example`, `share` or `blank`). A document set from outside after the edit (a plan picked, a
 * knob let go, Finish, or Undo/Redo across one of those) takes that edit back, unless its good
 * compile had landed already: the next user edit counts from the new text. The
 * first-edit rate per page load is `edit_ok` with `from` `example` or `share` over `example_open`;
 * a `blank` one (a saved draft, a plan already changed) has no `example_open` to match.
 *
 * Loaded only with the header actions, edit mode or a first use (main.ts imports it lazily), never
 * on the view path and never by `embed.html`, which runs on other people's pages
 * (`playground/test/telemetry.test.ts` walks both import graphs).
 */
import { type CompileOutcome, type EditOrigin, EVENT_PATH, eventCodes, type PageEvent } from "../worker/event-core.js";

export { eventCodes } from "../worker/event-core.js";

/** How long the editor must be still before its last compile is counted. */
export const COMPILE_IDLE_MS = 2000;
/** The shortest gap between two counts of the same outcome and codes. */
export const COMPILE_REPEAT_MS = 10_000;

/** The `navigator` fields read here. */
export interface EventNavigator {
  sendBeacon?: (url: string, data?: string) => boolean;
  globalPrivacyControl?: boolean;
  doNotTrack?: string | null;
  webdriver?: boolean;
}

/** Whether this browser may be sent from at all. */
export function mayCount(nav: EventNavigator | undefined): boolean {
  if (!nav || typeof nav.sendBeacon !== "function") return false;
  if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return false;
  return nav.webdriver !== true;
}

/** What a sender runs on: the browser's, or a test's fakes. */
export interface EventDeps {
  nav: EventNavigator | undefined;
  now: () => number;
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
}

export interface PageEvents {
  /** Send one event now (if this browser may be sent from). */
  count(ev: PageEvent): void;
  /** A render landed: counted after the editor is still, once per outcome and codes per window. */
  compiled(outcome: CompileOutcome, codes: Iterable<string | undefined>): void;
  /** The editor holds a bundled plan (its name) or this visit's linked plan (`share`): sent once a load. */
  opened(from: string): void;
  /**
   * Whether a user's edit now would arm `edit_ok` (this browser may be sent from, `edit_ok` has not
   * gone and no edit is armed): edit mode copies the text before an edit only then, never on every
   * keystroke (card RM9.120).
   */
  wouldArm(): boolean;
  /**
   * A user's edit of the source, and the text before it. The first one (or the first after a
   * document set from outside, `replaced`) arms `edit_ok` and returns its number, for `editFrom`;
   * any other returns undefined and changes nothing.
   */
  edited(before: string): number | undefined;
  /** Where armed edit `n` started, once known (edit mode works it out after the edit). */
  editFrom(n: number, from: EditOrigin): void;
  /**
   * The document was set from outside (not a user's edit): an armed edit is taken back, unless a
   * good compile of it has landed already and only where it started is still to come (card
   * RM9.120): that edit worked, so its `editFrom` still sends.
   */
  replaced(): void;
  /**
   * A compile landed in the editor, of `source`, while it holds `current`. The first one without
   * errors of the text it holds, after an armed edit and not of the text before it, sends
   * `edit_ok` once a load (when where the edit started is known).
   */
  checked(ok: boolean, source: string, current: string): void;
}

export function createPageEvents(deps: EventDeps): PageEvents {
  const { nav, now, setTimer, clearTimer } = deps;
  /** When each `outcome|codes` was last sent; entries older than the window are pruned. */
  const sent = new Map<string, number>();
  let timer: unknown;

  function count(ev: PageEvent): void {
    if (!mayCount(nav)) return;
    try {
      nav!.sendBeacon!.call(nav, EVENT_PATH, JSON.stringify(ev));
    } catch {
      /* an event never fails what the page does */
    }
  }

  function compiled(outcome: CompileOutcome, raw: Iterable<string | undefined>): void {
    if (!mayCount(nav)) return;
    const codes = eventCodes(raw);
    if (timer !== undefined) clearTimer(timer);
    timer = setTimer(() => {
      timer = undefined;
      const t = now();
      for (const [k, at] of sent) if (t - at >= COMPILE_REPEAT_MS) sent.delete(k);
      const key = `${outcome}|${codes.join(";")}`;
      if (sent.has(key)) return;
      sent.set(key, t);
      count({ e: "compile", outcome, codes });
    }, COMPILE_IDLE_MS);
  }

  let opened = false;
  /**
   * The armed edit: its number, the text before it (never sent; undefined when none is armed),
   * where it started, and whether a good compile of it has landed. `edit_ok` is sent once.
   */
  let armed = 0;
  let before: string | undefined;
  let from: EditOrigin | undefined;
  let compiledOk = false;
  let editOk = false;
  /** A taken-back edit whose good compile had landed, waiting only for where it started. */
  let landed: number | undefined;
  function editDone(): void {
    if (editOk || !compiledOk || from === undefined) return;
    editOk = true;
    count({ e: "edit_ok", from });
  }

  return {
    count,
    compiled,
    opened(name) {
      if (opened) return;
      opened = true;
      count({ e: "example_open", from: name });
    },
    wouldArm: () => mayCount(nav) && !editOk && before === undefined,
    edited(text) {
      if (editOk || before !== undefined) return undefined;
      before = text;
      from = undefined;
      compiledOk = false;
      return ++armed;
    },
    editFrom(n, origin) {
      if (n === landed) {
        landed = undefined;
        if (!editOk) {
          editOk = true;
          count({ e: "edit_ok", from: origin });
        }
        return;
      }
      if (n !== armed || before === undefined) return;
      from ??= origin;
      editDone();
    },
    replaced() {
      if (before !== undefined && compiledOk && from === undefined) landed = armed;
      before = undefined;
      from = undefined;
      compiledOk = false;
    },
    checked(ok, source, current) {
      if (before === undefined || !ok || source !== current || source === before) return;
      compiledOk = true;
      editDone();
    },
  };
}

let shared: PageEvents | undefined;
/** The page's one sender, made on first use. */
export function pageEvents(): PageEvents {
  shared ??= createPageEvents({
    nav: typeof navigator === "undefined" ? undefined : (navigator as unknown as EventNavigator),
    now: () => Date.now(),
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  });
  return shared;
}

/** Send one event from this page. */
export const countEvent = (ev: PageEvent): void => pageEvents().count(ev);
