/**
 * Counted landings (`GET /api/r/<ref>`): a placement's link, counted once, then sent on to the
 * page its allowlist row names. Pure: no binding, no clock, no request, so the Worker
 * (`worker/app.ts`) and `playground/test/landing-worker.test.ts` hold the same rules.
 *
 * The allowlist is `landing-refs.ts`, rows `{ ref, to }`, one value added per PR. The target is
 * the row's `to` and nothing else: the request names only the ref, never a destination, so the
 * route cannot redirect anywhere the repository did not list. A ref not listed is not counted and
 * goes to the docs home.
 *
 * A point holds the ref, `human` or `bot`, and the UTC day. Nothing else: no address, no cookie,
 * no user agent, no referrer, no id of any kind.
 */
import { LANDING_ROWS } from "./landing-refs.js";

/** The route's prefix (`run_worker_first`'s `/api/*` already covers it). */
export const LANDING_PREFIX = "/api/r/";

/** Where an unknown ref, or a malformed row, goes: the docs home, never counted. */
export const LANDING_FALLBACK = "https://archlang.uk/";

/** The only origins a row's `to` may name: the docs site and the playground. */
export const LANDING_ORIGINS = ["https://archlang.uk", "https://playground.archlang.uk"] as const;

/**
 * The playground's only landing page, its front page. Its script answers `/s/*` and `/api/*`, so
 * any other target there could name a short link or this very route (a redirect loop).
 */
const PLAYGROUND_ORIGIN = "https://playground.archlang.uk";

/** A ref's shape: lower-case letters, digits and hyphens, starting with a letter or digit. */
export const REF_SHAPE = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Counted landings per address per period (the `RATE_LANDING` binding in wrangler.jsonc). */
export const LANDING_PER_PERIOD = 10;

/** One allowlist row. */
export interface LandingRef {
  ref: string;
  to: string;
}

/**
 * Is `to` a target a row may name: an absolute `https` URL on one of {@link LANDING_ORIGINS},
 * already in its normal form, with no credentials, query or fragment; on the playground, only its
 * front page `/`?
 */
export function isLandingTarget(to: unknown): to is string {
  if (typeof to !== "string") return false;
  let u: URL;
  try {
    u = new URL(to);
  } catch {
    return false;
  }
  return (
    (LANDING_ORIGINS as readonly string[]).includes(u.origin) &&
    u.href === to &&
    u.username === "" &&
    u.password === "" &&
    u.search === "" &&
    u.hash === "" &&
    u.pathname.startsWith("/") &&
    !u.pathname.startsWith("//") &&
    (u.origin !== PLAYGROUND_ORIGIN || u.pathname === "/")
  );
}

/** Is `row` exactly `{ ref, to }` with a ref of {@link REF_SHAPE} and a {@link isLandingTarget}? */
export function isLandingRow(row: unknown): row is LandingRef {
  if (row === null || typeof row !== "object" || Array.isArray(row)) return false;
  const r = row as Record<string, unknown>;
  const keys = Object.keys(r).sort();
  return (
    keys.length === 2 &&
    keys[0] === "ref" &&
    keys[1] === "to" &&
    typeof r.ref === "string" &&
    REF_SHAPE.test(r.ref) &&
    isLandingTarget(r.to)
  );
}

/** The allowlist as a lookup: well-formed rows only, the first row for a repeated ref. */
export function landingTable(list: unknown): ReadonlyMap<string, string> {
  const table = new Map<string, string>();
  if (!Array.isArray(list)) return table;
  for (const row of list) if (isLandingRow(row) && !table.has(row.ref)) table.set(row.ref, row.to);
  return table;
}

/** The repository's allowlist (`landing-refs.ts`). */
export const LANDING_REFS: ReadonlyMap<string, string> = landingTable(LANDING_ROWS);

/** A listed ref's target, or null for anything not listed (which is then neither counted nor followed). */
export function landingTarget(ref: string, table: ReadonlyMap<string, string> = LANDING_REFS): string | null {
  return table.get(ref) ?? null;
}

/**
 * User-agent words that mark a client as a program, not a person: crawlers, link unfurlers
 * (X, LinkedIn, Slack, Discord, WhatsApp, Telegram, Facebook), HTTP libraries and headless
 * browsers. Matched case-insensitively as substrings.
 */
export const BOT_TOKENS = [
  "bot",
  "crawl",
  "spider",
  "slurp",
  "preview",
  "facebookexternalhit",
  "embedly",
  "whatsapp",
  "telegram",
  "discord",
  "slack",
  "skype",
  "curl",
  "wget",
  "python",
  "httpx",
  "go-http-client",
  "node-fetch",
  "undici",
  "axios",
  "java/",
  "okhttp",
  "libwww",
  "scrapy",
  "headless",
  "lighthouse",
  "phantom",
] as const;

export type LandingClass = "human" | "bot";

/**
 * A best-effort guess from request headers alone (the zone has no Bot Management): `bot` when
 * the platform marks a verified bot (absent on this plan, read only if present), when there is no
 * user agent, when it holds a {@link BOT_TOKENS} word, or when it claims to be a browser
 * (`Mozilla/`) but sends no `Sec-Fetch-Mode` (every current Chromium, Firefox and Safari 16.4 or
 * later sends one on a navigation). Otherwise `human`.
 */
export function landingClass(ua: string | null, secFetchMode: string | null, verifiedBot = false): LandingClass {
  if (verifiedBot) return "bot";
  const agent = (ua ?? "").trim().toLowerCase();
  if (agent === "") return "bot";
  if (BOT_TOKENS.some((t) => agent.includes(t))) return "bot";
  if (agent.startsWith("mozilla/") && (secFetchMode ?? "").trim() === "") return "bot";
  return "human";
}

/** The Analytics Engine point for one counted landing: the ref, the class and the UTC day; index the ref. */
export function landingPoint(ref: string, cls: LandingClass, day: string): { blobs: string[]; indexes: string[] } {
  return { blobs: [ref, cls, day], indexes: [ref] };
}
