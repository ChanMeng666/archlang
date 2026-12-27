# ArchLang CLI audit

Tested `c46b0d14a83b48662c330ecaf4a7b727dd92441f` on Linux with Node 24.22.3 and npm 11.19.1. The product and its documentation are unchanged.

**25 reproduced discrepancies.** Start with H01–H05. An incomplete command can overwrite a plan or skip a check, a backup can lose original bytes, a broken batch can pass CI, and two invalid watch requests stay alive. I found no uncaught exception or runaway memory use in these runs. I did not profile peak memory.

## Reproduce from the repository root

```sh
npm ci --no-audit --no-fund
npm run build
node report/generated.mjs
node report/matrix.mjs
node report/repro.mjs
```

- [generated.mjs](report/generated.mjs) passed 2,048 distinct seeded source inputs, 256 per row below. Each job spawns the public CLI, supplies stdin and checks status and output. Four workers, a 10 s timeout per run and a 4 MiB capture limit bound the run. Seed 7012026. To replay an index, run e.g. `node report/generated.mjs 17`.
- [matrix.mjs](report/matrix.mjs) checks the reference tables against the manifest and help, then exercises the options on real inputs. It covers 30 commands, three aliases and all 216 documented command/flag rows, counting short forms with their long forms. The matrix passed 289 synchronous calls and a separate live edit watch. The count of 216 measures which flags were supplied. Some assertions cover several options together. It does not measure the concurrency ceiling of `--jobs` or exhaust all combinations.
- [repro.mjs](report/repro.mjs) checks the desired behavior and prints actual evidence for every discrepancy. **25 of 25 probes printed FAIL, exit 1** on this revision. Run `node report/repro.mjs H01` or supply multiple IDs. The script's status is separate from the child statuses below.
- [cli.mjs](report/cli.mjs) creates disposable files under `report/`. The update check and failed install use a local stand-in for npm. No package manager or live service is needed for the probes after setup. H08 needs Linux stream paths and Bash.
- I searched `docs/backlog.md` and the tracked `cards.md` files with `git grep` and checked related IDs with `npm run -s lookup`. Already recorded and excluded from the count — **PS1.5**.

| Generated group | Independent check |
| --- | --- |
| `describe` | Reflect the four corners locally on x, y or neither, apply 0–3 quarter turns and translate. Compare the extrema to `b.r`. Check both instances in the total even when only one is displayed. |
| `takeoff` | Count two placements of one component on level −1 and one room on level 2. Use width × height, twice the sum of sides and 0, 25, 50 or 100 percent waste. |
| `compile` | Expect two ordered pages, no files, and the sum of three room areas in full mode. Exercise SVG, Plan JSON, TXT and DXF with full and brief envelopes. |
| `transform` | Build the expected source independently from scaled literals at 0.01, 0.5, 2 and 100. Hash both texts with Node crypto. |
| Coordinate limits | Try both signs at 33,554,432 mm and one mm either side. Only the outer value should fail with `E_OUT_OF_RANGE`. |
| `impact` | Adding 1 m of width adds the height in metres to the area in m². With the room locked, expect a violation and exit 2. |
| `validate` and `lint` | Insert an unknown statement. Hiding its error with warning filters must leave exit 2 and an empty displayed list. |
| Usage | Twelve invalid combinations, unknown options and bad values. Require exit 3, stderr and empty stdout. |

The sources include Chinese plan and storey names, Chinese room labels and `label ""`. The matrix also checks short flags, `--flag=value`, unknown flags on every verb, stale hashes (exit 4), 24/25 combined storeys, a 1 MiB import and one extra byte, all eleven opt-in facts, PNG header dimensions, PDF signatures, DXF layers, real backups and edits, and independent DEFLATE decoding. A live watch exported a width of 3000 mm, then 4500 mm after a file edit. I used standalone scripts only.

## Reading the cases

**R** means [docs/cli-reference.md](docs/cli-reference.md). **ADR** means [docs/adr/0015-cli-as-agent-interface.md](docs/adr/0015-cli-as-agent-interface.md). Line numbers refer to the tested revision. Bare implementation filenames below are under `src/cli/`. R lines 53–64 define the exits, including 2 for source errors and 3 for bad usage. A usage error may have only stderr. JSON examples show relevant fields, with incidental paths and long payloads omitted.

For the manual commands, run this Bash setup once from the root. It keeps all writes in a fresh directory. H13 and H14 use the automated fixture from the root instead.

```bash
cli="$PWD/dist/cli.js"
work=$(mktemp -d "$PWD/report/manual.XXXXXXXX")
cd "$work"
printf '%s' 'plan "P" { room id=r at (0,0) size 3000x4000 }' > p.arch
printf '%s' 'plan "P" { let W = 3000
 room id=r at (0,0) size W x 4000 }' > v.arch
printf '%s' '?' > b.arch
printf '%s\n' '```arch' "$(cat p.arch)" '```' > d.md
```

## File safety and exit status

### H01 · Wrong result · Missing flag values allow in-place writes and skipped checks

```bash
cp p.arch rename.arch
node "$cli" transform rename.arch --scale 2 --json -o
node "$cli" validate p.arch --json --graph
node "$cli" impact v.arch --set W=4000 --json --lock
node "$cli" context --json --section
```

**Actual.** All four exited 0. The first returned `{"wrote":true,"target":"rename.arch"}` and replaced its input with `plan "P" { room id=r at (0,0) size 6000x8000 }`. Validation returned `ok:true` without `graph`. Impact returned `ok:true` without `lock` even though `r` grew. Context returned 228,573 characters.

**Expected.** Exit 3 naming the missing value, with the input intact. R lines 746, 354, 773 and 896 require `-o <file|->`, `--graph <graph.json>`, `--lock <id[,id…]>` and `--section <spec|workflow|cli|errors>`. The in-place default applies when the user omits the option.

**Cause and fix.** `io.ts:384,390–404` stores `undefined` for these missing values. The fallback in `commands-transform.ts:133–146` then selects the input. See also `commands-analyze.ts:894,1370` and `commands-meta.ts:278–282`. Reject an exhausted argument list centrally for value-taking options. Test trailing long and short forms, compare input bytes and assert no output files.

### H02 · Wrong result · A following flag becomes a filename

```bash
node "$cli" compile p.arch --json=brief -o --jsn
node "$cli" compile p.arch --json=brief -o --help
```

**Actual.** Both exited 0 with empty stderr. They created files literally named `--jsn` and `--help`. No help appeared.

**Expected.** The typo should give exit 3 and a suggestion. Help should print usage and exit 0. Neither should create a file. ADR lines 75–79 require “never a silently-swallowed filename”. `run.ts:96–107` gives command help precedence.

**Cause and fix.** `io.ts:362–365,384` advances past the next token before it can be classified. Preserve help and option tokens during value parsing. Keep `-`, negative numbers and explicit `--out=--name` usable. Test both calls and those three controls.

### H03 · Wrong result · A backup loses an undecodable byte

```bash
cp p.arch backup.arch
printf ' #\377' >> backup.arch
node "$cli" finish backup.arch --backup --json
od -An -tx1 backup.arch.bak
```

**Actual.** Exit 0, `{"ok":true,"wrote":true,"backup":"backup.arch.bak"}`. The original ended in hex `23 ff`. The backup ended in `23 ef bf bd`. The byte in the trailing comment cannot be recovered from the backup.

**Expected.** R lines 667, 622 and 748 promise to “save the original bytes”. Keep the byte `ff` or refuse before touching the original.

**Cause and fix.** `io.ts:1049–1055` reads the old target as UTF-8, replacing the byte with U+FFFD. Pass the raw buffer from `readFileSync(path)` to the existing output writer. Test buffer equality on this comment and on a pre-existing output with non-text bytes.

### H04 · Wrong result · A batch of one broken plan passes with an error card

```bash
node "$cli" batch b.arch --error-svg --json
```

**Actual.** Exit 0, `ok:true` and `results[0].ok:true`. The row has an error-severity `E_PARSE` diagnostic and reports 5,604 bytes. The file `b.svg` contains the error card. Both `error_kind` fields are absent.

**Expected.** Keep the card, exit 2 and set `ok:false` and `error_kind:"source"` on the row and aggregate. R line 181 says “exit code stays 2”. R lines 59–62 require the failure kind on each failed file.

**Cause and fix.** `serialize.ts:660–684` returns `ok:true` for any successful write. Use `!hasErrors(r.diagnostics)` as `md` does in `commands-render.ts:1012–1017`. Test the single file and a mixed good/bad batch, checking both card bytes and the aggregate verdict.

### H05 · Hang · Invalid watch arguments start a resident watcher

```bash
timeout 2.5s node "$cli" watch p.arch --json -o -
timeout 2.5s node "$cli" watch p.arch -f xyz
```

**Actual.** Neither CLI process exited before the harness killed it at 2.5 seconds. The first printed the following stderr.

```text
error: `-o -` (stream to stdout) conflicts with --json (the JSON envelope owns stdout) — drop --json or give `-o <file>`
usage: archlang compile <file.arch|-> [flags]   (try `archlang compile --help`)
watching p.arch … (Ctrl+C to stop)
```

The second printed `error: unknown format "xyz" (use svg, dxf, txt, json, pdf, or png)` followed by the same watching banner. A save cannot correct either argument.

**Expected.** Exit 3 before watching, with usage for `watch`. R lines 319–320 specify the output and format choices. `src/cli.ts:10–12` explicitly calls the stdout conflict “a usage error (exit 3)”.

**Cause and fix.** `commands-render.ts:492–501,518–526` skips preflight for an unknown format and discards the initial compile status. Check both static errors before arming the watcher. Test for prompt exits, no banner and a valid watcher that still recovers after a source edit.

## Output channels and deliverables

### H06 · Wrong result · Markdown piped to stdout includes a status line

```bash
node "$cli" md d.md -o -
```

**Actual.** Exit 0, empty stderr. The second line below is part of stdout.

```text
![Floor plan 1](out-1.svg)
✓ d.md → - (1 block, 1 rendered)
```

**Expected.** Only the first line and its newline belong in the document. R lines 202–208 specify “rewritten Markdown file, or '-' for stdout”. The second line becomes an extra paragraph if the pipe is saved.

**Cause and fix.** `commands-render.ts:1028–1031,1051–1055` writes both strings to stdout. Send the summary to stderr for a streamed target. Test exact stdout with and without `-q` and the existence of `out-1.svg`.

### H07 · Wrong result · A space in the Markdown output name breaks the image

```bash
node "$cli" md d.md -o 'A B.md' --json
cat 'A B.md'
```

**Actual.** Exit 0 and `ok:true`. The image `A B-1.svg` exists. The document contains `![Floor plan 1](A B-1.svg)`. An independent CommonMark parse with `markdown-it` renders `<p>![Floor plan 1](A B-1.svg)</p>`. There is no image element.

**Expected.** R lines 202–204 and 229–230 promise “rewrite them to image links”. `![Floor plan 1](A%20B-1.svg)` resolves to the actual file. See the CommonMark destination rule in `src/markdown.ts:227–235`.

**Cause and fix.** `commands-render.ts:981,1024` interpolates the filesystem name unescaped. Reuse `inPlaceImageTarget` as at line 1131 while retaining the raw filename on disk. Test spaces, parentheses and `#` with an independent Markdown parser and assert each image URL resolves to its file.

### H08 · Wrong result · A named stdout path mixes SVG and JSON

```bash
set -o pipefail
node "$cli" compile p.arch --json=brief -o /dev/stdout | cat
node "$cli" compile p.arch --json=brief -o /dev/fd/1 | cat
```

**Actual.** Both exited 0 with empty stderr. Stdout started with `<svg ` and ended with the following bytes for the first path. The second substituted `/dev/fd/1`.

```text
</svg>{
  "ok": true,
  "format": "svg",
  "output": "/dev/stdout",
  "bytes": 1213,
  "diagnostics": []
}
```

**Expected.** Exit 3 before emitting any bytes. R lines 8–10 and 83 require a structured result on stdout. `src/cli.ts:10–12` reserves stdout for the envelope. `.claude/rules/cli.md:30–35` explicitly recognizes these stream names.

**Cause and fix.** `commands-render.ts:192,349,364` guards only `-` before writing the named artifact and JSON. `artifact.ts:23–28` recognizes named streams. Extend the conflict check to the two explicit stdout aliases on the stream-aware paths. Test with actual Linux pipes and retain `/dev/stderr` and ordinary file outputs as controls.

### H09 · Wrong result · Explicit `-o -` with `--json` sometimes reports a successful write

```bash
node "$cli" transform p.arch --scale 2 --json -o -
node "$cli" finish p.arch --json -o -
node "$cli" fix v.arch --refactor inline-let:W --json -o -
node "$cli" repair p.arch --json -o -
node "$cli" new --json -o -
node "$cli" preview p.arch --ascii --json -o -
```

**Actual.** All six exited 0 with a single JSON object and `ok:true`. The first three returned `"wrote":true,"target":"-"`. No separate source stream was written. In particular, the refactor returned a diff and hashes without the requested source artifact.

**Expected.** `src/cli.ts:10–12` says “that combination is a usage error (exit 3)”. `io.ts:962–974` defines the conflict response. The normal PNG preview rejects it.

**Cause and fix.** The JSON branches bypass raw output in `commands-transform.ts:133–178`, `commands-author.ts:181–193,495–533,595–631` and `commands-meta.ts:109–126`. `commands-render.ts:666–669` dispatches ASCII before checking the conflict. Check explicit `args.o === "-"` with JSON before dispatch. Test all six, plus stdin with JSON and no explicit target.

### H10 · Wrong result · A named repair output silently disappears in JSON mode

```bash
node "$cli" repair p.arch -o corrected.arch --json
node "$cli" repair p.arch -o human.arch
```

**Actual.** First call exited 0 with `{"ok":true,"changed":false}` and the source in JSON, empty stderr and no `corrected.arch`. The second exited 0 and wrote `human.arch` byte-for-byte equal to `p.arch`.

**Expected.** R lines 591 and 595 describe `-o` as the “output file for the corrected source”. A successful explicit file request should produce the file. If JSON must remain report-only, reject the combination with exit 3 and document the restriction.

**Cause and fix.** `commands-author.ts:181–197` returns from JSON mode before even checking the target. Its comment confirms report-only intent. The smallest change preserving that intent is an early usage error. Test named output with and without JSON, including an unchanged plan and an existing destination.

### H11 · Wrong result · A successful link cannot be opened one byte past the decoder limit

```bash
node -e 'process.stdout.write("plan \"P\" {}".padEnd(1048577," "))' | node "$cli" link - --json
```

**Actual.** The CLI returned exit 0, `ok:true`, `bytes:1047` and both URLs. Feeding the playground `#z=` payload to the public `decodePlanHashWeb` in `dist/share.js` gave `{"ok":false,"code":"source_too_large"}`. At exactly 1,048,576 input bytes, the same compressed length opened to the full original text. H11 runs both paths locally.

**Expected.** R lines 292–305 promise “a playground URL that opens the plan”. `playground/src/share.ts:22–28,41–45` applies the inflated UTF-8 limit in `share-codec.web.mjs:46,127–129`. A link that cannot open even to show diagnostics should be refused with the size and limit. I recommend exit 2 and `ok:false` for this case.

**Cause and fix.** `commands-share.ts:25–45,63–65` and `link.ts:41–43,98–104` derive success from compilation and count only compressed bytes. Compare the UTF-8 byte length with the shared cap before minting links. Test equality and one byte over for ASCII and multibyte input, retaining the documented link for a small unparseable plan.

## Recovery advice and rendering errors

### H12 · Wording · Following the suggested flags loops between two errors

```bash
node "$cli" describe p.arch --json --select quantities,walls
node "$cli" describe p.arch --json --select quantities,walls --facts quantities
node "$cli" describe p.arch --json --select quantities,walls --facts quantities --facts walls
node "$cli" describe p.arch --json --select quantities,walls --facts quantities --facts walls --facts quantities
node "$cli" describe p.arch --json --select quantities,walls --facts quantities,walls
```

**Actual.** The first four calls exited 3. Appending each literal suggestion alternated between these lines twice.

```text
error: --select quantities needs the fact computed: add --facts quantities
error: --select walls needs the fact computed: add --facts walls
```

The final call exited 0 with both keys and `quantities.floor_area_net_m2:12`.

**Expected.** R lines 398 and 400 allow comma lists. ADR line 79 requires “one obvious retry”. The first hint should give `--facts quantities,walls`, telling the caller to replace any existing list with the union.

**Cause and fix.** `commands-analyze.ts:190,199–205` stops at the first missing key. `io.ts:284,394–404` keeps only the last facts string. Build one complete hint or merge repeated values. Test by applying the printed instruction once, with and without a pre-existing fact.

### H13 · Wording · The PDF error recommends installing the PNG library

Run the following from the repository root.

```bash
node report/repro.mjs H13
```

The local fixture copies the built JS, font and package metadata, puts `{"exports":"./missing.js"}` in its own `node_modules/pdfkit/package.json` and executes `node dist/cli.js compile p.arch --json -f pdf`. PNG works inside that fixture. PDF works in the unmodified installation.

**Actual.** Exit 1 with `error_kind:"environment"`. The error and the suggested fix name different packages.

```json
{
  "error": "PDF export needs the optional dependency 'pdfkit'. Install it: npm install pdfkit",
  "code": "E_PNG_DEPENDENCY",
  "fix": "Install the optional dependency (`npm install @resvg/resvg-js`), or re-run with `--install` to fetch it automatically, or render to SVG/DXF (zero-dependency)."
}
```

**Expected.** Keep exit 1. The machine-readable fix should say `npm install pdfkit`. R lines 76–77 assign `pdfkit` to PDF and `@resvg/resvg-js` to PNG. The recommended PNG dependency was already available.

**Cause and fix.** `serialize.ts:614–625,724–728` maps either backend to the same code and reads its PNG advice from `src/error-catalog/drafting.ts:19–22`. Choose a format-specific fix, including in nested diagnostics. Test each backend missing independently with the other present.

### H14 · Wrong result · Installer output makes the JSON response unparsable

Run the following from the repository root.

```bash
node report/repro.mjs H14
```

The H13 fixture executes `node dist/cli.js compile p.arch --json -f pdf --install` with only the local stub on `PATH`. Its install branch prints `installer-output` to stdout and exits 1. No real install is attempted.

**Actual.** Exit 1. Stderr contained `installing pdfkit via npm … (use SVG/DXF to avoid this)`. Stdout began as follows, so `JSON.parse` failed at the first character.

```text
installer-output
{
  "ok": false,
  "format": "pdf",
  "error": "auto-install of pdfkit failed (run manually: npm install pdfkit)",
```

**Expected.** One parseable `ok:false`, `error_kind:"environment"` object and exit 1. R lines 8–10 and 83 specify “structured result on stdout, messages on stderr”.

**Cause and fix.** `serialize.ts:76–85` uses `stdio: "inherit"` for a non-quiet installer. Route child stdout to fd 2, preserving quiet mode. Test successful and failed stubs that write to both streams, and parse the entire stdout buffer.

### H15 · Wrong result · Plan JSON schema failure omits the requested error card

```bash
printf '%s' '{"rooms":1}' | node "$cli" compile - --from-json --json --error-svg -o schema.svg
```

**Actual.** Exit 2 with `ok:false` and `E_JSON_SCHEMA`, “plan JSON /rooms: expected an array”. No `schema.svg` exists.

**Expected.** Keep exit 2 and the diagnostic. Write a card containing `E_JSON_SCHEMA`. R lines 105 and 109 cover “on a broken plan, still emit a self-describing error-card image” and Plan JSON input. `docs/analysis.md:3431–3436` describes the card and unchanged status. `commands-render.ts:205–207` explicitly lists `--error-svg` as composing with `--from-json`.

**Cause and fix.** `commands-render.ts:209–221` returns on conversion failure before the card path. Feed the conversion diagnostics through the existing error renderer and normal output routing. Test the named SVG and JSON without `-o`, which should remain file-free.

## Argument validation and help

### H16 · Wrong result · Invalid numbers produce malformed drawings or silent defaults

```bash
node "$cli" compile - --width 1e309 -o - < p.arch
node "$cli" compile - -w -1 -o - < p.arch
node "$cli" preview - --ascii --cols bad --json < p.arch
node "$cli" preview p.arch -o odd.png --scale bad -w 120 --json
node "$cli" batch p.arch --jobs bad -o incorrect --json
node "$cli" batch p.arch --jobs=0.5 -o fractional --json
```

**Actual.** All exited 0. The SVG root attributes were `width="Infinity" height="Infinity"` and `width="-1" height="-1.23"`. The text preview returned `{"ok":true,"format":"txt","ascii":"\n","diagnostics":[]}`. The PNG preview wrote `odd.png` with `scale:1`. Both batch calls created `p.svg` in their respective directories.

**Expected.** Exit 3 naming the invalid argument and no drawing. R lines 99 and 257 require a “page width hint in pixels” and a “grid width in characters”. Negative and infinite SVG dimensions are invalid. R lines 174 and 251 specify “max concurrent renders” and a numeric “raster scale”. A count must be an integer and `bad` gives no numeric value.

**Cause and fix.** `io.ts:384–399` converts with `Number(raw)` after checking for blank text. `serialize.ts:134,490–491` forwards the values. `commands-render.ts:680–681,910` silently substitutes defaults and `serialize.ts:761–762` clamps a fractional worker count. Require finite positive widths and raster scales, and positive integer column and job counts. Test these six calls, zero and normal values.

### H17 · Wrong result · A misspelled character set silently selects Unicode

```bash
printf '%s' 'plan "P" {wall exterior thickness 100 {(0,0)(3000,0)(3000,2000)(0,2000) close}}' |
  node "$cli" preview - --ascii --cols 20 --charset ascci --json
```

**Actual.** Exit 0, `ok:true`. First row of `ascii` was `┼──────────────────┼`.

**Expected.** R line 258 declares `--charset <unicode|ascii>`. Reject the unknown value with exit 3 and list both choices. The default applies when the flag is absent.

**Cause and fix.** `io.ts:940–941` maps everything except `ascii` to `unicode`. Check the two allowed strings once before dispatch. Test an omitted flag, both spellings and `ascci` on preview and TXT compile.

### H18 · Wrong result · Completion truncates a fractional offset

```bash
printf '%s' 'plan "P" {}' | node "$cli" complete - --at 0.5 --json
printf '%s' 'plan "P" {}' | node "$cli" complete - --at -1
```

**Actual.** The fraction returned exit 0 with `ok:true` and 51 items. The negative control gave exit 3 and `error: complete needs --at <offset> (a non-negative integer, in UTF-16 units)`.

**Expected.** Apply the same integer requirement to `0.5`. R line 550 specifies UTF-16 units. The command's own diagnostic at `commands-author.ts:91` states the integer rule explicitly.

**Cause and fix.** `commands-author.ts:87–94` checks sign and finiteness, then calls `Math.trunc`. Require a non-negative safe integer and use it directly. Test 0, 0.5, −1 and an offset after a supplementary character.

### H19 · Wrong result · Stdin silently disables `--write` and changes the refusal shape

```bash
node "$cli" reroll - --write --json < b.arch
node "$cli" fmt - --write --json < p.arch
```

**Actual.** Reroll exited 2 with keys `ok, complete, diagnostics, source_hash, suggestions, error_kind` and `suggestions:[]`. No write fields appeared. Fmt exited 0 with keys `ok, parsed, changed, formatted, source_hash, output_hash`. Both took their non-writing paths.

**Expected.** R line 693 promises “with --write, `wrote: false, target, applied: 0, skipped: 0` in place of `suggestions`”. R lines 568 and 572 say “format the file in place”. Stdin has no file to replace. I recommend refusing this combination with exit 3 before reading. If stdin stays supported with `--write`, define its target and honor the documented refusal fields.

**Cause and fix.** `commands-author.ts:136,701–714` branches on `args.write && input !== "-"`. Add an explicit usage guard for both verbs and test valid and malformed stdin alongside file-based writes.

### H20 · Wording · Quiet watch prints the startup banner

```bash
timeout 2.5s node "$cli" watch p.arch --quiet --json
```

**Actual.** The initial JSON reported `ok:true`. Stderr contained `watching p.arch … (Ctrl+C to stop)`. This valid watcher was stopped by the harness.

**Expected.** Remain active, keep the JSON and leave stderr empty. R line 336 says “suppress human messages on stderr”.

**Cause and fix.** `commands-render.ts:525` prints unconditionally. Guard the banner with `!args.quiet`. Test both quiet spellings, verifying readiness via the artifact or JSON, and preserve the ordinary banner.

### H21 · Wording · The format overview advertises a flag preview rejects

```bash
node "$cli" preview - -f png --json < p.arch
node "$cli" preview --help
```

**Actual.** The first call exited 3 with the following stderr. Help has no format option.

```text
error: unknown flag "-f" for `archlang preview` — did you mean `-o`?
usage: archlang preview <file.arch|-> [flags]   (try `archlang preview --help`)
```

**Expected.** R line 68 currently says “`-f <format>` on `compile`, `batch`, `md` and `preview`.” The overview should match help. R lines 250–254 describe PNG and `--ascii` for preview. R line 320 declares `-f` for watch.

**Cause and fix.** `scripts/gen-cli-reference.ts:179` hardcodes the list. `src/manifest.ts:647–661` and `run.ts:103–107` account for the rejection. Derive the list from commands with a format flag and regenerate the reference. Test that the overview agrees with per-command help, including `watch`.

### H22 · Wording · Batch help promises format inference from a directory name

```bash
node "$cli" batch p.arch -o a.txt --json
node "$cli" batch --help
```

**Actual.** Exit 0 with `results[0].format:"svg"`. The output was `a.txt/p.svg` and began `<svg `. Help says “default: the -o extension, else svg”.

**Expected.** R lines 172–173 describe a directory and then promise extension inference. That wording predicts `a.txt/p.txt`. The consistent behavior to document for a directory is default SVG, with `-f txt` for text.

**Cause and fix.** `commands-render.ts:871,887–889` uses `parseFormat(args)` and appends the format to each filename. `src/manifest.ts:187,560` reuses compile's description. Give batch a directory-specific description and regenerate. Test dotted directory names with and without explicit `-f` against help and artifact type.

### H23 · False positive · Reading stdin twice produces a spurious plan error

```bash
node "$cli" impact - --against - --json < p.arch
```

**Actual.** Exit 2 with `error_kind:"source"` and `Expected "plan" but found end of input`. The supplied source contains a complete plan.

**Expected.** Exit 3 explaining that only one side can use stdin. R lines 767 and 772 allow stdin for the new input and specify `--against <old.arch>` for the older file. The equivalent two-stdin guard for `diff` is at `commands-analyze.ts:1451`.

**Cause and fix.** `commands-analyze.ts:1377,1395,1404–1409` reads the second side after consuming stdin through `io.ts:435`. It parses the exhausted stream. Reject two stdin operands before the first read. The stdin interface in `io.ts:77,93` explicitly says “read it once”. Test the two stdin operands, stdin with a real old file and two files.

### H24 · Wording · An unknown verb lacks the promised usage line

```bash
node "$cli" comple
```

**Actual.** Exit 3 with one line on stderr.

```text
error: unknown command "comple" — did you mean `archlang compile`? (try `archlang help`)
```

**Expected.** Keep the suggestion and exit 3, and add a top-level `usage:` line. ADR lines 75–77 require a “did-you-mean and a `usage:` echo” for an unrecognized flag or verb, specifically citing `comple`.

**Cause and fix.** `run.ts:85–89` calls `usageError` in `io.ts:943–946`, which writes only the message. Append the top-level invocation pattern. Test a close typo and an unrelated verb for exit 3, empty stdout and a usage line on stderr.

### H25 · Wrong result · Extra file operands silently skip a broken plan

```bash
node "$cli" validate b.arch --json
node "$cli" validate p.arch b.arch --json
node "$cli" compile p.arch b.arch --json=brief
node "$cli" describe p.arch b.arch --json
cp p.arch first.arch
node "$cli" fmt first.arch b.arch --write --json
```

**Actual.** The single-file control failed with `E_PARSE` and exit 2. All four two-file requests returned `ok:true` and exit 0. Validation reported only `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE`. Compile reported 1,213 bytes and no diagnostics. Describe also reported no diagnostics. Fmt left `b.arch` as `?` and changed `first.arch` to the following text.

```arch
plan "P" {
  units mm

  room id=r at (0, 0) size 3000x4000
}
```

**Expected.** Exit 3 for a second file operand, before any write. R lines 92, 349, 392 and 568 each declare one `<file.arch|->` input. R line 168 explicitly allows a list for batch. ADR lines 75–79 require obvious misuse to be surfaced. `commands-transform.ts:40` already rejects an extra filename.

**Cause and fix.** `commands-render.ts:178–179`, `io.ts:1082–1084` (via `commands-analyze.ts:214,859`) and `source-hash.ts:191–194` (via `commands-author.ts:123`) take only `args._[0]`. Validate operand counts for single-input commands before reading or writing. Test both file orders, verify both inputs stay byte-identical and keep valid `diff` and `batch` calls as controls.
