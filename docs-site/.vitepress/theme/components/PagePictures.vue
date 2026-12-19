<script setup lang="ts">
// A figure from docs-site/page-pictures.mjs on a hand-written page: `<PagePictures id="<page>/<key>" />`.
// The markup is the one page-pictures.mjs writes into the canonical docs' site copies (`figureHtml`),
// so both kinds of page show a figure the same way; doc-pages.css styles it. sync-docs fails the
// build when a page names a figure it did not derive.
import { PAGE_PICTURES } from "../page-pictures-data.js";

const props = defineProps<{ id: string }>();
const markup = (PAGE_PICTURES as Record<string, string>)[props.id] ?? "";
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- built from the compiler's output and escaped text at build time -->
  <div class="page-pictures-host" v-html="markup" />
</template>
