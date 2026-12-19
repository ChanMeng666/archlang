<script setup>
import SimDemo from "./.vitepress/theme/components/SimDemo.vue";
</script>

# Write a plan in VS Code

The ArchLang extension for VS Code underlines a mistake in a plan's text as you type, says what is
wrong, and for many mistakes offers a fix you apply in one click.

<SimDemo which="editor" />

## Get the extension

The links are on [Get a floor plan from your AI](/start#door-vscode), under "Write it in VS Code".
Search for "ArchLang" in the editor's Extensions view to find the same one.

## What it does

- Colours the words of a `.arch` file.
- Underlines each mistake as you type and lists it in the Problems panel, with any help that
  comes with it. Once the text has no errors, the warnings from ArchLang's checks are listed too.
- Applies a mistake's suggested fix as a quick fix.
- Explains the word under the cursor, and suggests words as you type.
- Formats the file the way `archlang fmt` does.
- Draws a plan written in a Markdown file (in an `arch` fence) in that file's preview.

The editor does not draw a `.arch` file by itself. The drawing beside the text above is ArchLang's
drawing of it; to see one yourself, run `archlang compile` on the file or put the plan in a Markdown
preview. Every feature, setting and limit is in
[the extension's own guide](https://github.com/ChanMeng666/archlang/blob/main/editors/vscode/README.md).
