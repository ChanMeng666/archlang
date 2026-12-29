<script setup>
import SimDemo from "./.vitepress/theme/components/SimDemo.vue";
</script>

# Write a plan in VS Code

The ArchLang extension for VS Code underlines a mistake in a plan's text as you type, says what is
wrong, and for many mistakes offers a fix you apply in one click.

<SimDemo which="editor" />

The editor does not draw .arch files. The drawing in the demo above, outside the editor, is what ArchLang
draws from the fixed text: to see one yourself, run `archlang compile` on the file, or put the plan in an `arch`
fence in a Markdown file and open that file's preview.

## Get the extension

The links are on [Get a floor plan from your AI](/start), under "Write it in VS Code".
Search for "ArchLang" in the editor's Extensions view to find the same one.

## What it does

- Colours the words of a `.arch` file.
- Underlines each mistake as you type and lists it in the Problems panel, with any help that
  comes with it. Errors and warnings found while reading the plan show at once; the warnings from
  ArchLang's checks of the whole plan (`archlang lint`) show once the plan has no errors.
- For a deliberate exception, put [`expect W_ROOM_TOO_SMALL reason "Meter cupboard"`](/analysis#expected-warnings)
  before the small room. A match becomes an **Expected** hint with no quick fix.
  The Problems panel omits hints, so hover over the dots in the editor to read the reason.
- Applies a mistake's suggested fix as a quick fix.
- Explains the word under the cursor, and suggests words as you type.
- Formats the file the way `archlang fmt` does.
- Draws a plan written in a Markdown file (in an `arch` fence) in that file's preview.

Every feature, setting and limit is in
[the extension's own guide](https://github.com/ChanMeng666/archlang/blob/main/editors/vscode/README.md).
