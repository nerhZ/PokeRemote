<script module lang="ts">
  // A single tooltip may be visible at a time across the whole app: opening
  // one (hover, focus, or pin) releases whichever tooltip held the claim
  // before it. Holds the owning tooltip's release callback.
  let activeRelease: (() => void) | null = null;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HostSx, PopupSx } from "#lib/styles/stylex-types.js";
  import * as stylex from "@stylexjs/stylex";
  import { onDismiss, popupPosition } from "#lib/popup.js";
  import { dynamic } from "../styles/dynamic.stylex";
  import { styles } from "./Tooltip.styles";

  let {
    popup,
    trigger,
    popupSx,
    nowrap = false,
    position = "top",
    hostSx,
    focusable = true,
  }: {
    popup: Snippet;
    trigger: Snippet;
    popupSx?: PopupSx;
    nowrap?: boolean;
    position?: "top" | "bottom";
    hostSx?: HostSx;
    /** Set false for dense controls where focus should not open the tooltip. */
    focusable?: boolean;
  } = $props();

  let host: HTMLElement | undefined = $state();
  let popupEl: HTMLElement | undefined = $state();
  let tooltipWidth = $state(0);
  let popupHeight = $state(0);
  let hovered = $state(false);
  let focused = $state(false);
  let pinned = $state(false);
  let popupPos = $state({ left: 0, top: 0 });
  let popupTranslate = $state("0");
  let popupSide = $state<"top" | "bottom">("top");
  let leaveTimer: ReturnType<typeof setTimeout> | undefined;
  const uid = $props.id();
  const tipId = `tt-${uid}`;

  /** Hover, keyboard focus, or an explicit pin all keep the popup open. */
  let visible = $derived(hovered || focused || pinned);

  /**
   * Anchor the popup to the host's current viewport rect, clamped to the
   * viewport. Called on interaction and while visible (scroll/resize/size
   * changes). The popup lives in `position: fixed` space, so it must track
   * the host manually.
   */
  function place() {
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const pos = popupPosition(
      rect.left,
      rect.right,
      tooltipWidth || popupEl?.clientWidth || 0,
    );
    const minTop = 8;
    // A "top" popup renders above its anchor (translate -100%); when the host
    // sits too close to the viewport top for that, flip it below instead if
    // there is room (before the height is known, keep the requested side).
    let side = position;
    if (
      side === "top" &&
      popupHeight > 0 &&
      rect.top - 10 - popupHeight < minTop &&
      rect.bottom + 10 + popupHeight <= window.innerHeight - minTop
    ) {
      side = "bottom";
    }
    const top = side === "bottom" ? rect.bottom + 10 : rect.top - 10;
    let clampedTop: number;
    if (side === "top") {
      // The translateY(-100%) places the popup's bottom edge at `top`, so
      // keep the whole popup inside the viewport; if neither side has room,
      // it overlaps the trigger rather than clipping above the screen.
      const minBottom = minTop + popupHeight;
      const maxBottom = window.innerHeight - minTop;
      clampedTop = Math.min(Math.max(top, minBottom), maxBottom);
    } else {
      const maxTop = window.innerHeight - minTop - popupHeight;
      clampedTop = Math.max(minTop, Math.min(top, maxTop));
    }
    popupPos = {
      left: pos.left,
      top: clampedTop,
    };
    popupTranslate = pos.translateX;
    popupSide = side;
  }

  /** Close this tooltip fully and give up the global visibility claim. */
  function release() {
    hovered = false;
    focused = false;
    pinned = false;
    if (activeRelease === release) activeRelease = null;
  }

  /** Opening this tooltip closes whichever other tooltip is visible. */
  function claimVisible() {
    if (activeRelease === release) return;
    activeRelease?.();
    activeRelease = release;
  }

  /** Give up the claim when this tooltip is no longer visible. */
  function dropClaimIfHidden() {
    if (!visible && activeRelease === release) activeRelease = null;
  }

  function cancelLeave() {
    if (leaveTimer !== undefined) {
      clearTimeout(leaveTimer);
      leaveTimer = undefined;
    }
  }

  function scheduleLeave() {
    cancelLeave();
    leaveTimer = setTimeout(() => {
      leaveTimer = undefined;
      hovered = false;
      dropClaimIfHidden();
    }, 120);
  }

  // All triggers funnel through the host (events bubble up from the trigger
  // element), so the trigger snippet needs no handlers of its own.
  $effect(() => {
    const el = host;
    if (!el) return;
    function onPointerEnter() {
      cancelLeave();
      hovered = true;
      claimVisible();
      place();
    }
    function onPointerLeave() {
      scheduleLeave();
    }
    function onFocusIn() {
      if (!focusable) return;
      focused = true;
      claimVisible();
      place();
    }
    function onFocusOut() {
      focused = false;
      dropClaimIfHidden();
    }
    function onClick(e: MouseEvent) {
      // Clicks inside the popup (badges/links/text selection) must not toggle
      // the trigger's pin state or bubble to an enclosing anchor.
      if (popupEl?.contains(e.target as Node)) return;
      if (pinned) {
        // Toggle off, but stay open under the cursor via hover/focus.
        pinned = false;
      } else {
        pinned = true;
        claimVisible();
        place();
      }
    }
    el.addEventListener("pointerenter", onPointerEnter);
    el.addEventListener("pointerleave", onPointerLeave);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    el.addEventListener("click", onClick);
    return () => {
      cancelLeave();
      el.removeEventListener("pointerenter", onPointerEnter);
      el.removeEventListener("pointerleave", onPointerLeave);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
      el.removeEventListener("click", onClick);
      // Unmounting must not leave a stale claim behind.
      if (activeRelease === release) activeRelease = null;
    };
  });

  // Promote the tooltip popup to the browser's top layer via popover="manual"
  // so no ancestor stacking context or overflow clip can trap it, and link the
  // focusable trigger to the tooltip via aria-describedby while visible.
  $effect(() => {
    const el = popupEl;
    if (!el) return;
    if (!el.matches(":popover-open")) el.showPopover();
    const triggerEl = host?.querySelector<HTMLElement>("a, button, [tabindex]");
    const hadDescribedBy = triggerEl?.hasAttribute("aria-describedby") ?? false;
    if (triggerEl && !hadDescribedBy) {
      triggerEl.setAttribute("aria-describedby", tipId);
    }
    return () => {
      if (
        triggerEl &&
        !hadDescribedBy &&
        triggerEl.getAttribute("aria-describedby") === tipId
      ) {
        triggerEl.removeAttribute("aria-describedby");
      }
      if (el.matches(":popover-open")) el.hidePopover();
    };
  });

  // Re-anchor while visible: the popup is fixed-positioned, so it must track
  // the host's rect on scroll/resize and when its own size settles after
  // mount. Listeners exist only while visible, so the dense grids never pay
  // for them until a tooltip actually opens.
  $effect(() => {
    if (!host || !visible) return;
    void tooltipWidth;
    void popupHeight;
    place();
    // Capture-phase scroll catches inner scroll containers (Type Chart etc.)
    // as well as the window; scroll events do not bubble.
    document.addEventListener("scroll", place, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", place, { passive: true });
    return () => {
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  });

  // Close on outside click or Escape while visible (not just when pinned).
  $effect(() => {
    if (!host || !visible) return;
    return onDismiss(host, release);
  });

  function onPopupClick(e: MouseEvent) {
    const target = e.target as Element | null;
    if (
      target?.closest(
        "a, button, input, select, textarea, summary, [role='button']",
      )
    ) {
      // Interactive controls inside the popup keep their normal click
      // handling (including SvelteKit link interception); the host click
      // handler ignores popup targets so pin state is unaffected.
      return;
    }
    e.stopPropagation();
    e.preventDefault();
  }
</script>

<div bind:this={host} {...stylex.attrs(styles.host, hostSx)}>
  {#if visible}
    <div
      bind:this={popupEl}
      id={tipId}
      popover="manual"
      data-popover="tooltip"
      bind:clientWidth={tooltipWidth}
      bind:clientHeight={popupHeight}
      onpointerenter={cancelLeave}
      onpointerleave={scheduleLeave}
      onclick={onPopupClick}
      role="tooltip"
      {...stylex.attrs(
        styles.popup,
        popupSx,
        nowrap ? styles.nowrap : styles.normal,
        dynamic.left(`${popupPos.left}px`),
        dynamic.top(`${popupPos.top}px`),
        dynamic.transform(
          `translate(${popupTranslate}, ${popupSide === "top" ? "-100%" : "0"})`,
        ),
      )}
    >
      {@render popup()}
    </div>
  {/if}
  {@render trigger()}
</div>
