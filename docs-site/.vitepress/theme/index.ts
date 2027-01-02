// Custom VitePress theme: the default theme + ArchLang/ArchCanvas brand layer.
// Self-hosted fonts (no CDN — keeps builds deterministic, matching ArchLang's
// zero-dependency ethos), brand-token overrides, and a slot-wrapped Layout that
// adds the compile-seam hero and the brand-family footer.
// Without VitePress's own Inter: this site sets its own faces (below), and with the full entry every
// page preloads Inter, 68 kB nothing draws, ahead of its style sheet.
import DefaultTheme from "vitepress/theme-without-fonts";
import type { Theme } from "vitepress";

import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/public-sans/wght.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource/ibm-plex-mono/400-italic.css";

import "./style.css";
import "./home.css";
import "./doc-pages.css";
import Layout from "./Layout.vue";
import { defineAsyncComponent, hydrateOnVisible } from "vue";
import ArchLiveWidget from "./components/ArchLive.vue";
import SheetGrid from "./SheetGrid.vue";
import WhyCards from "./WhyCards.vue";
import HowSteps from "./HowSteps.vue";
import IsIsntTable from "./IsIsntTable.vue";
import TopicsRow from "./TopicsRow.vue";

// A live example hydrates (and so compiles in the reader's browser) only once it is within 600 px
// of the viewport (U11). The server's drawing and a fence's highlighted source stay on screen
// until then. On in-site navigation every widget mounts at once, and a fence's own preview waits for the
// reader instead (RM9.1048). /examples registers the widget locally so its own previews also cover SPA navigation.
const ArchLive = defineAsyncComponent({
  loader: () => Promise.resolve(ArchLiveWidget),
  hydrate: hydrateOnVisible({ rootMargin: "600px" }),
});

export default {
  extends: DefaultTheme,
  Layout,
  // The gallery and 3D components import whole collections. Their pages register them
  // locally so unrelated routes never preload that data through the shared theme.
  enhanceApp({ app }) {
    app.component("ArchLive", ArchLive);
    app.component("SheetGrid", SheetGrid);
    app.component("WhyCards", WhyCards);
    app.component("HowSteps", HowSteps);
    app.component("IsIsntTable", IsIsntTable);
    app.component("TopicsRow", TopicsRow);
  },
} satisfies Theme;
