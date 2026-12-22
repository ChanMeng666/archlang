<script setup>
import PagePictures from "./.vitepress/theme/components/PagePictures.vue";
</script>

# Install ArchLang

Write floor plans in your own text editor and turn them into drawings on your own computer. You need
no account and no AI.

<PagePictures id="install/first-plan" />

## 1. Check that you have Node.js

ArchLang runs on [Node.js](https://nodejs.org), version 18 or later. See which version you have:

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

To try ArchLang without installing it, write `npx -y @chanmeng666/archlang` wherever this page writes
`archlang`.

::: warning Type `archlang`, not `arch`
The package also installs the short name `arch`. Linux, macOS and Git Bash already have another
command with that name, so this site never uses it. If npm stops with `EEXIST` and names `arch`, that
command is in the way: use the `npx` form above instead.
:::

## 3. Draw your first plan

Save this as `plan.arch`, in any text editor:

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

Then, in the same folder:

```bash
archlang compile plan.arch
```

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
Search for "ArchLang" in the Extensions view, or run:

```bash
code --install-extension ChanMeng.archlang
```

Any other text editor works too: a plan is a plain text file.

## Other file formats

```bash
archlang compile plan.arch -o plan.dxf    # for a CAD program
archlang compile plan.arch -o plan.pdf    # for printing
archlang compile plan.arch -o plan.png    # an image
```

SVG and DXF need nothing more. PDF and PNG use two optional packages, `pdfkit` and `@resvg/resvg-js`,
which npm normally installs with ArchLang. If one is missing, the command stops and names it; install
that package the same way you installed ArchLang.

## Update or remove it

```bash
npm i -g @chanmeng666/archlang@latest     # update
npm rm -g @chanmeng666/archlang           # remove
```

## What next

- [What is ArchLang?](/guide): the language, one idea at a time.
- [Language reference](/reference): look up how to write a [room](/reference#room), a
  [wall](/reference#wall) or a [door](/reference#door).
- [CLI reference](/cli): every command and option.
- [Examples](/examples): plans to copy and change.
