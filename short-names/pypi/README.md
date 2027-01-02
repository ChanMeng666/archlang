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

The command runs `npx --yes @chanmeng666/archlang@^1.90.0`. It does not use an `archlang` command you installed
another way. `archlang --version` prints the version of the compiler, not of this package.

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

MIT licence. Source and issues: [ChanMeng666/archlang](https://github.com/ChanMeng666/archlang).
