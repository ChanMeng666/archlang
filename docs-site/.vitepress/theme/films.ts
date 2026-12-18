// The how-to films, as the docs site reads them: every id, title, length, chapter and poster
// comes from `site-shared/films.json` (test/site-films.test.ts). Nothing in this theme retypes a
// video id; a component imports this module, never the JSON's raw text.
import { more, shorts, tutorial } from "../../../site-shared/films.json";
import type { DoorId } from "./doors";

/** One film: a public video, its length, and a frame of it this site serves as the poster. */
export interface Film {
  id: string;
  title: string;
  seconds: number;
  poster: string;
  /** The docs page about the same task, when there is one. */
  page?: string;
}

/** The beginner tutorial and where each of its chapters starts. */
export const TUTORIAL: Film & { chapters: readonly { at: number; title: string }[] } = tutorial;

/** The short film for each door on /start. */
export const SHORTS = shorts as Readonly<Record<DoorId, Film>>;

/** Short films about a task instead of a door. */
export const MORE_FILMS: readonly Film[] = more;

/** A length or a position as the player shows it: 68 → "1:08". */
export const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
