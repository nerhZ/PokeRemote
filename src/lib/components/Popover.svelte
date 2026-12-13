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
  let suppressTriggerClick = false;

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
    // Light-dismiss runs on pointerdown before click; remember that this click
    // closed the popover so the trigger's click handler doesn't reopen it.
    suppressTriggerClick = true;
    window.addEventListener(
      "pointerup",
      () => setTimeout(() => (suppressTriggerClick = false), 0),
      { once: true },
    );
  }

  function onHostClickCapture(e: MouseEvent) {
    if (!suppressTriggerClick) return;
    suppressTriggerClick = false;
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
