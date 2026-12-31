<script setup>
// Wraps the VitePress default Layout to inject the brand-family pieces through
// official slots: the "Compile Boundary" hero above the homepage body
// (home-hero-before) and the title-block footer site-wide (layout-bottom).
import { nextTick, onMounted, onUnmounted } from "vue";
import DefaultTheme from "vitepress/theme-without-fonts";
import CompileSeam from "./CompileSeam.vue";
import TitleBlockFooter from "./TitleBlockFooter.vue";

const { Layout } = DefaultTheme;

// VitePress returns focus on Escape. Do the same for backdrop dismissal.
// At desktop width the menu button is hidden and the sidebar stays visible.
const menu = ".VPLocalNav .menu";
const find = (selector) => document.querySelector(selector);
const focus = (selector) => find(selector)?.focus();

function onLayoutClick({ target }) {
  if (target.matches(".VPBackdrop")) focus(menu);
  // The default theme focuses the aside, which is only focusable when scrollable.
  // Wait until Vue has opened the drawer and recorded where Escape should return.
  else if (target.closest(menu)) nextTick(() => focus("#VPSidebarNav"));
}

let desktop;
onMounted(() => {
  desktop = matchMedia("(min-width: 960px)");
  desktop.onchange = () => {
    // Use the drawer's own close action to release its scroll lock on widening.
    if (desktop.matches) find(".Layout > .VPBackdrop")?.click();
    else if (find(".VPSidebar:focus-within")) focus(menu);
  };
});
onUnmounted(() => {
  desktop.onchange = null;
});

// The `layout: home` page renders no <main> landmark (VitePress uses a bare
// #VPContent > .VPHome). Mark .VPHome as the main landmark so the page has
// exactly one — but only if the page doesn't already expose a main (inner
// doc pages do), so we never create a duplicate. Client-only; harmless on
// hydrate since it mutates an existing element's attribute after mount.
onMounted(() => {
  if (find('main, [role="main"]')) return;
  find(".VPHome")?.setAttribute("role", "main");
});
</script>

<template>
  <Layout @click="onLayoutClick">
    <template #home-hero-before>
      <CompileSeam />
    </template>
    <template #layout-bottom>
      <TitleBlockFooter />
    </template>
  </Layout>
</template>
