<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
</script>

# Install ArchLang

Write floor plans in your own text editor and turn them into drawings on your own computer. You need
no account and no AI.

<PagePictures id="install/first-plan" />

## 1. Check that you have Node.js

You type the commands on this page in a terminal: Terminal on macOS and Linux, Command Prompt on
Windows. ArchLang runs on [Node.js](https://nodejs.org), version 18 or later. See which version you
have:

```bash
node --version
```

If your computer does not know that command, or the number is lower, install Node.js from
[nodejs.org](https://nodejs.org) and open a new terminal.

## 2. Install the command

```bash
npm i -g @chanmeng666/archlang
archlang --version
```

The second line prints a version number when the install worked.

If you work in Python, `pip install archlang` gives you the same `archlang` command and an
`archlang.compile()` function. It needs Python 3.9 or later and the Node.js from step 1, and its first run
downloads `@chanmeng666/archlang`. The rest of this page is about the npm install.

To try ArchLang without a global install, replace the `archlang` command with
`npx -y @chanmeng666/archlang`. For the drawing in step 3, run
`npx -y @chanmeng666/archlang compile plan.arch`. The `npx` tool comes with npm. It downloads
the package into npm's cache if needed and runs it. The `-y` flag skips the download prompt.

::: warning
Type `archlang`, not `arch`. The package also installs the short name `arch`, but
Linux, macOS and Git Bash already have another command with that name. If npm stops with `EEXIST` and
names `arch`, that command is in the way: use the `npx` form above instead.
:::

If the install stops with another message:

- **"running scripts is disabled on this system"** (Windows): you are in PowerShell. Open Command
  Prompt and run the same command there.
- **`EACCES` or "permission denied"** (macOS, Linux): npm may not write to its shared folder. Use the
  `npx` form above, which needs no such permission.

## 3. Draw your first plan

Make a new folder and save this in it as `plan.arch`, as plain text, in any text editor:

```arch static
plan "My first flat" {
  units mm
  room id=living at (0,0) size 5000x4000 uses living
  room id=bedroom right-of living size 3000x4000 uses bedroom
  walls from rooms exterior 200 partition 100
  door on living.bottom at center width 900 swing into living
  door between living and bedroom at center width 800 swing into bedroom
  window on living.left width 1500
  window on bedroom.right width 1200
}
```

In the terminal, type `cd` on macOS or Linux, or `cd /d` in Windows Command Prompt so you can
switch drives too. Add a space, drag the folder onto the terminal window and press Enter.
Then draw the plan:

```bash
archlang compile plan.arch
```

If it says `cannot read plan.arch`, the terminal is in another folder, or the editor saved the file
under another name, such as `plan.arch.txt`.

This writes `plan.svg` beside it. Open that file in a web browser: it is the drawing at the top of
this page. Sizes are in millimetres. Change `5000x4000` to `6000x4000`, compile again and reload the
drawing: the living room is a metre wider and the bedroom has moved along.

## 4. Redraw every time you save

```bash
archlang watch plan.arch
```

Leave it running while you edit. Each time you save, it writes `plan.svg` again; reload the browser to
see it. If you save a mistake, the terminal says what is wrong and where, and `watch` waits for your
next save. Press Ctrl+C to stop.

## 5. Get help in VS Code

The [VS Code extension](/vs-code) colours the text, underlines mistakes as you type and offers fixes.
Search for "ArchLang" in the Extensions view. You can also install it from a terminal.
On macOS, first press Cmd+Shift+P in VS Code, choose **Shell Command: Install 'code' command in PATH**
and open a new terminal. Then run:

```bash
code --install-extension ChanMeng.archlang
```

Any other text editor works too: a plan is a plain text file.
For a deliberate exception, copy the [`expect` line](/analysis#expected-warnings) from `archlang lint`
above the flagged element and replace the sample reason.

## Other file formats

The name after `-o` decides the format. DXF is for a CAD program, PDF for printing, PNG is an image:

```bash
archlang compile plan.arch -o plan.dxf
archlang compile plan.arch -o plan.pdf
archlang compile plan.arch -o plan.png
```

SVG and DXF need nothing more. PDF and PNG use two optional packages, `pdfkit` and `@resvg/resvg-js`,
which npm normally installs with ArchLang. If you chose a global install and the command names a
missing package, install both packages globally.

```bash
npm i -g pdfkit @resvg/resvg-js
```

If you use `npx` and a package is missing, install ArchLang and both packages in your plan's folder.

```bash
npm install @chanmeng666/archlang pdfkit @resvg/resvg-js
```

Then repeat the `npx` command in that folder.

## Update or remove it

To update a global install (step 2) to the newest version:

```bash
npm i -g @chanmeng666/archlang@latest
```

If you use `npx`, it can run an older copy that is already on your computer, such as one installed with
`npm i -g`. Ask for the newest one with `@latest`:

```bash
npx -y @chanmeng666/archlang@latest --version
```

To remove a global install:

```bash
npm rm -g @chanmeng666/archlang
```

## Pin a version and check where it was built

In a script, a CI job or a skill, name the version so every run uses the same one:

```bash
npx -y @chanmeng666/archlang@<version> compile plan.arch
```

Current releases are published from
[`release.yml`](https://github.com/ChanMeng666/archlang/blob/main/.github/workflows/release.yml) by
tokenless OIDC, with npm provenance: an SLSA v1 attestation that names the tag and commit a release was
built from. An older version may have none, so check before you pin:

- In a project that installs ArchLang, `npm audit signatures --json --include-attestations` lists the
  package under `verified` only when it is attested.
- `npm view @chanmeng666/archlang@<version> dist.attestations` shows a `predicateType` of
  `https://slsa.dev/provenance/v1`. It prints nothing for a version without one.

## Where to run ArchLang

- **Can I compile on my computer?** Run `archlang` as in step 3 or let your MCP client start the
  [local stdio server](https://github.com/ChanMeng666/archlang/blob/main/packages/mcp/src/server.ts)
  with `npx -y @chanmeng666/archlang-mcp`. On first use, `npx` may go online to fetch the package.
- **What can I host myself?** From the repository root, run `npm run playground:build` to build the
  core and the [playground](https://github.com/ChanMeng666/archlang/tree/main/playground), then serve
  `playground/dist` as static files. Short links need server storage, and HTTP MCP runs in a separate
  Cloudflare Worker (`packages/mcp-worker/`).
- **Who receives my plan?** With hosted MCP, your client sends the plan text to
  [ArchLang's Worker](https://github.com/ChanMeng666/archlang/blob/main/packages/mcp-worker/src/worker.ts)
  at `https://mcp.archlang.uk/mcp`. The playground compiles in your browser and sends your plan
  only when you [choose to share it](/privacy#sharing-and-your-choices).

## What next

- [What is ArchLang?](/guide): the language, one idea at a time.
- [Language reference](/reference): look up how to write a [room](/reference#room), a
  [wall](/reference#wall) or a [door](/reference#door).
- [Self-host the MCP server](/mcp#self-hosting) and connect your AI client.
- [CLI reference](/cli): every command and option.
- [Examples](/examples): plans to copy and change.
