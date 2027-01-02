# archlang

This is the Python entry point to ArchLang by Chan Meng. The compiler itself is
[`@chanmeng666/archlang`](https://www.npmjs.com/package/@chanmeng666/archlang) on npm; the first run
downloads it, so it needs a network connection.

[ArchLang](https://archlang.uk) turns a short text file into a floor plan with exact sizes, and points out
problems such as a room with no way in. Change one number and it redraws.

## Install

```sh
pip install archlang
```

It needs Python 3.9 or later and [Node.js](https://nodejs.org) 18 or later, with npm. It does not install
Node.js for you: without it, the command says so and ends with exit code 1.

## On the command line

```sh
archlang new -o studio.arch
archlang compile studio.arch -o studio.svg
archlang lint studio.arch
```

`python -m archlang` does the same. Every argument, standard input and the exit code pass through unchanged,
so the [CLI reference](https://archlang.uk/cli-reference) describes this command too.

The command asks `npx` for `@chanmeng666/archlang@^1.90.0` and runs the copy npx keeps in its own cache. It
passes over an `archlang` command or package you installed another way, in the project or globally, and does not
read the project's `.npmrc`. `archlang --version` prints the version of the compiler, not of this package.

If npx comes back to this Python command instead of the compiler, the command says so and ends with exit code 1.
Run `npx --yes @chanmeng666/archlang` yourself, from another folder.

The npm that came with the first Node.js 18 releases (8.6) expands a `$` inside an argument. A current one
does not.

### New versions, and working offline

npx asks the npm registry about versions on every run.

- **Updates.** npm 8 and npm 11 then move to the newest 1.x version by themselves. npm 9 and 10 keep the one
  they downloaded first. To get a newer one there, delete the `_npx` folder inside the folder that
  `npm config get cache` prints.
- **Offline.** Once the compiler is downloaded it runs without a network, but npm first tries to connect
  for about a minute. Set the environment variable `npm_config_prefer_offline=true` to skip that, and the
  question on every run. Do not leave it set: with it, no npm version moves to a newer compiler, and a first
  run can fail with `No matching version found`.

## From Python

```python
import archlang

svg = archlang.compile("""
plan "Studio" {
  units mm
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=studio at (0,0) size 5000x4000 label "Studio"
  door id=front at (1000,4000) width 900 wall exterior
}
""")
```

`compile` returns the SVG as text. If the plan has an error, or ArchLang cannot run, it raises
`archlang.ArchLangError`: its text is the diagnostics, and its `returncode` is the exit code. Each call starts
Node.js, which takes about a second. Warnings about a plan that compiles are not returned; `archlang lint`
prints them.

- `compile(source, level=2)` draws one storey. A plan with `level` blocks needs it, because one SVG holds one
  storey.
- `compile(source, timeout=60)` raises `ArchLangError` after that many seconds, and ends what it started. The
  first call downloads the compiler, so give it longer.

MIT licence. Source and issues: [ChanMeng666/archlang](https://github.com/ChanMeng666/archlang).
