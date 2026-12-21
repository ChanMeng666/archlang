# README media

## `tutorial.webp`

One-off cover for the beginner tutorial row in the root `README.md` (card RM9.230 / RM9.236 (6)).

- **Source frame:** the docs-site tutorial poster that `FilmFacade` / `site-shared/films.json`
  uses for the beginner film (`29oJ8GRLVBQ`), with a play mark composited on top.
- **How it was made:** export the tutorial poster, overlay a centred play glyph, export WebP.
- **Not generated in CI:** there is no `gen:` script for this file; replace it by hand when the
  tutorial cover changes. The README image is decorative (empty `alt`); the text link under it is
  the accessible name of the destination.
