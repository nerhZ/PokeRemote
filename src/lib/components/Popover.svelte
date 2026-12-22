<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import type { PanelSx } from "#lib/styles/stylex-types.js";
  import type { Snippet } from "svelte";
  import { styles } from "./Popover.styles";

  let {
    open,
    onClose,
    align = "start",
    defer,
    panelSx,
    trigger,
    panel,
  }: {
    /** Controlled visibility; the parent owns the state. */
    open: boolean;
    /** Called when native popover light-dismiss or Escape closes the panel. */
    onClose: () => void;
    /** Horizontal anchor alignment when CSS Anchor Positioning is supported. */
    align?: "start" | "end";
    /** Optional content-visibility deferral hint for long grids. */
    defer?: "card" | "compact";
    /** Sizing and shape for the floating panel: width, max-height, radius,
        and padding. */
    panelSx?: PanelSx;
    trigger: Snippet;
    panel: Snippet;
  } = $props();

  let host = $state<HTMLElement | undefined>();
  let panelEl = $state<HTMLElement | undefined>();
  let suppressTarget: Element | null | undefined = null;

  $effect(() => {
    const el = panelEl;
    if (!el) return;
    if (open) {
      if (!el.matches(":popover-open")) {
        try {
          (
            el as unknown as {
              showPopover(opts?: { source?: Element }): void;
            }
          ).showPopover({ source: host });
        } catch {
          el.showPopover();
        }
      }
    } else if (el.matches(":popover-open")) {
      el.hidePopover();
    }
  });

  function onHostPointerDownCapture(e: PointerEvent) {
    if (!open) return;
    if (panelEl?.contains(e.target as Node)) return;
    // Light-dismiss runs on pointerdown before click. Only the element that
    // toggles this popover needs its click suppressed so it does not reopen;
    // sibling controls in the host (card actions, links) must still activate.
    const trigger = (e.target as Element | null)?.closest(
      "[data-popover-trigger]",
    );
    suppressTarget = trigger;
    if (!trigger) return;
    window.addEventListener(
      "pointerup",
      () => setTimeout(() => (suppressTarget = null), 0),
      { once: true },
    );
  }

  function onHostClickCapture(e: MouseEvent) {
    if (!suppressTarget) return;
    const target = e.target as Node | null;
    const onTrigger =
      !!target &&
      (target === suppressTarget || suppressTarget.contains(target));
    suppressTarget = null;
    if (!onTrigger) return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<div
  bind:this={host}
  data-defer={defer}
  onpointerdowncapture={onHostPointerDownCapture}
  onclickcapture={onHostClickCapture}
  {...stylex.attrs(styles.host)}
>
  {@render trigger()}
  <div
    bind:this={panelEl}
    popover="auto"
    data-popover={align === "end" ? "anchored-end" : "anchored"}
    ontoggle={(e) => {
      if (e.newState === "closed" && open) onClose();
    }}
    {...stylex.attrs(styles.panel, panelSx)}
  >
    {#if open}
      {@render panel()}
    {/if}
  </div>
</div>
