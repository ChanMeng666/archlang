<!--
  ArchLang override of VitePress 1.6.4's VPSidebarItem.vue (aliased in config.ts, the
  "Overriding Internal Components" route VitePress documents). Upstream gives every sidebar group
  heading role="button" and tabindex="0" whether or not the group can collapse, and answers Enter
  only. When this site's groups could not collapse, each heading was a Tab stop that did nothing: a
  role with no behaviour (axe/a11y-loop role-button-keyboard-activation, WCAG SC 2.1.1 and 4.1.2).
  Since card RM9.231 every top-level group is folded (`collapsed: true` in config.ts) and opens on a
  click, Enter or Space; the one holding the current page opens by itself. Here:

  - a group heading is a button only when the group is collapsible, and then it answers Enter and
    Space and reports aria-expanded;
  - the caret (a collapsible linked group) answers Space as well as Enter and reports aria-expanded;
  - the caret of a group whose heading is the button is hidden from assistive technology, so the
    heading is the one control (upstream nests a second role="button" inside the first);
  - the group holding the current page is open in the server render too, not only after hydration;
  - a folded group that held the current page folds again when a client-side move leaves it.

  The aliases use VitePress's exported link and sidebar control. Transitions use theme
  motion tokens. The original selectors are nested under .VPSidebar instead of using
  Vue's scoped attribute on every item. This keeps the extra class specificity and
  avoids sending hundreds of repeated attributes in the initial page.

  Reapply these overrides when updating the upstream component.
-->
<script setup lang="ts">
import { VPLink, type DefaultTheme } from 'vitepress/theme-without-fonts'
import { computed, watch } from 'vue'
import { useSidebarControl } from 'vitepress/dist/client/theme-default/composables/sidebar.js'

const props = defineProps<{
  item: DefaultTheme.SidebarItem
  depth: number
}>()

const {
  collapsed,
  collapsible,
  isLink,
  isActiveLink,
  hasActiveLink,
  hasChildren,
  toggle
} = useSidebarControl(computed(() => props.item))

// Upstream opens the group holding the current page in a post-flush effect, which never runs in the
// server render: the static HTML had every group folded and the page's own group sprang open on
// hydration. Opening it here, during setup, renders it open on the server and on the client alike.
if (isActiveLink.value || hasActiveLink.value) collapsed.value = false

// Upstream never folds a group again, so after a client-side move to another group's page the old
// group stayed open beside the new one. A group configured folded folds again when the current page
// leaves it; a group the reader opened by hand and never held the page stays as they left it.
watch(
  () => isActiveLink.value || hasActiveLink.value,
  (holds, held) => {
    if (held && !holds && props.item.collapsed) collapsed.value = true
  }
)

const sectionTag = computed(() => (hasChildren.value ? 'section' : `div`))

const linkTag = computed(() => (isLink.value ? 'a' : 'div'))

const textTag = computed(() => {
  return !hasChildren.value
    ? 'p'
    : props.depth + 2 === 7
      ? 'p'
      : `h${props.depth + 2}`
})

// A heading that toggles is a button; one that cannot toggle is a plain heading.
const isToggle = computed(
  () => !isLink.value && collapsible.value && !!props.item.items?.length
)
const itemRole = computed(() => (isToggle.value ? 'button' : undefined))

const classes = computed(() => [
  [`level-${props.depth}`],
  { collapsible: collapsible.value },
  { collapsed: collapsed.value },
  { 'is-link': isLink.value },
  { 'is-active': isActiveLink.value },
  { 'has-active': hasActiveLink.value }
])

function isActivationKey(e: Event): boolean {
  return 'key' in e && ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ')
}

function onItemInteraction(e: MouseEvent | Event) {
  if ('key' in e) {
    if (!isActivationKey(e)) return
    e.preventDefault() // Space would otherwise scroll the sidebar
  }
  !props.item.link && toggle()
}

function onCaretKeydown(e: KeyboardEvent) {
  if (!isActivationKey(e)) return
  e.preventDefault()
  onCaretClick()
}

function onCaretClick() {
  props.item.link && toggle()
}
</script>

<template>
  <component :is="sectionTag" class="VPSidebarItem" :class="classes">
    <div
      v-if="item.text"
      class="item"
      :role="itemRole"
      :aria-expanded="isToggle ? !collapsed : undefined"
      v-on="
        isToggle
          ? { click: onItemInteraction, keydown: onItemInteraction }
          : {}
      "
      :tabindex="isToggle ? 0 : undefined"
    >
      <div class="indicator" />

      <VPLink
        v-if="item.link"
        :tag="linkTag"
        class="link"
        :href="item.link"
        :rel="item.rel"
        :target="item.target"
      >
        <component :is="textTag" class="text" v-html="item.text" />
      </VPLink>
      <component v-else :is="textTag" class="text" v-html="item.text" />

      <!-- A heading that is itself the toggle keeps its caret as a picture only: a second button
           nested in the first would be one Tab stop too many (axe nested-interactive). -->
      <div
        v-if="item.collapsed != null && item.items && item.items.length && isToggle"
        class="caret"
        aria-hidden="true"
      >
        <span class="vpi-chevron-right caret-icon" />
      </div>
      <div
        v-else-if="item.collapsed != null && item.items && item.items.length"
        class="caret"
        role="button"
        aria-label="toggle section"
        :aria-expanded="!collapsed"
        @click="onCaretClick"
        @keydown="onCaretKeydown"
        tabindex="0"
      >
        <span class="vpi-chevron-right caret-icon" />
      </div>
    </div>

    <div v-if="item.items && item.items.length" class="items">
      <template v-if="depth < 5">
        <VPSidebarItem
          v-for="i in item.items"
          :key="i.text"
          :item="i"
          :depth="depth + 1"
        />
      </template>
    </div>
  </component>
</template>

<style>
.VPSidebar {
.VPSidebarItem.level-0 {
  padding-bottom: 24px;
}

.VPSidebarItem.collapsed.level-0 {
  padding-bottom: 10px;
}

.item {
  position: relative;
  display: flex;
  width: 100%;
}

.VPSidebarItem.collapsible > .item {
  cursor: pointer;
}

.indicator {
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: -17px;
  width: 2px;
  border-radius: 2px;
  transition: background-color var(--dur-press) var(--ease-out);
}

.VPSidebarItem.level-2.is-active > .item > .indicator,
.VPSidebarItem.level-3.is-active > .item > .indicator,
.VPSidebarItem.level-4.is-active > .item > .indicator,
.VPSidebarItem.level-5.is-active > .item > .indicator {
  background-color: var(--vp-c-brand-1);
}

.link {
  display: flex;
  align-items: center;
  flex-grow: 1;
}

.text {
  flex-grow: 1;
  padding: 4px 0;
  line-height: 24px;
  font-size: 14px;
  transition: color var(--dur-press) var(--ease-out);
}

.VPSidebarItem.level-0 .text {
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.VPSidebarItem.level-1 .text,
.VPSidebarItem.level-2 .text,
.VPSidebarItem.level-3 .text,
.VPSidebarItem.level-4 .text,
.VPSidebarItem.level-5 .text {
  font-weight: 500;
  color: var(--vp-c-text-2);
}

.VPSidebarItem.level-0.is-link > .item > .link:hover .text,
.VPSidebarItem.level-1.is-link > .item > .link:hover .text,
.VPSidebarItem.level-2.is-link > .item > .link:hover .text,
.VPSidebarItem.level-3.is-link > .item > .link:hover .text,
.VPSidebarItem.level-4.is-link > .item > .link:hover .text,
.VPSidebarItem.level-5.is-link > .item > .link:hover .text {
  color: var(--vp-c-brand-1);
}

.VPSidebarItem.level-0.has-active > .item > .text,
.VPSidebarItem.level-1.has-active > .item > .text,
.VPSidebarItem.level-2.has-active > .item > .text,
.VPSidebarItem.level-3.has-active > .item > .text,
.VPSidebarItem.level-4.has-active > .item > .text,
.VPSidebarItem.level-5.has-active > .item > .text,
.VPSidebarItem.level-0.has-active > .item > .link > .text,
.VPSidebarItem.level-1.has-active > .item > .link > .text,
.VPSidebarItem.level-2.has-active > .item > .link > .text,
.VPSidebarItem.level-3.has-active > .item > .link > .text,
.VPSidebarItem.level-4.has-active > .item > .link > .text,
.VPSidebarItem.level-5.has-active > .item > .link > .text {
  color: var(--vp-c-text-1);
}

.VPSidebarItem.level-0.is-active > .item .link > .text,
.VPSidebarItem.level-1.is-active > .item .link > .text,
.VPSidebarItem.level-2.is-active > .item .link > .text,
.VPSidebarItem.level-3.is-active > .item .link > .text,
.VPSidebarItem.level-4.is-active > .item .link > .text,
.VPSidebarItem.level-5.is-active > .item .link > .text {
  color: var(--vp-c-brand-1);
}

.caret {
  display: flex;
  justify-content: center;
  align-items: center;
  margin-right: -7px;
  width: 32px;
  height: 32px;
  color: var(--vp-c-text-3);
  cursor: pointer;
  transition: color var(--dur-press) var(--ease-out);
  flex-shrink: 0;
}

.item:hover .caret {
  color: var(--vp-c-text-2);
}

.item:hover .caret:hover {
  color: var(--vp-c-text-1);
}

.caret-icon {
  font-size: 18px;
  /*rtl:ignore*/
  transform: rotate(90deg);
  transition: transform var(--dur-fast) var(--ease-out);
}

.VPSidebarItem.collapsed .caret-icon {
  transform: rotate(0)/*rtl:rotate(180deg)*/;
}

.VPSidebarItem.level-1 .items,
.VPSidebarItem.level-2 .items,
.VPSidebarItem.level-3 .items,
.VPSidebarItem.level-4 .items,
.VPSidebarItem.level-5 .items {
  border-left: 1px solid var(--vp-c-divider);
  padding-left: 16px;
}

.VPSidebarItem.collapsed .items {
  display: none;
}
}
</style>
