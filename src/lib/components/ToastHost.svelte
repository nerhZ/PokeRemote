<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import { toast } from "#lib/toast.svelte.js";
  import Icon from "./Icon.svelte";
  import { styles } from "./ToastHost.styles";

  let { railCollapsed = false }: { railCollapsed?: boolean } = $props();
</script>

<div
  {...stylex.attrs(styles.host, railCollapsed && styles.hostRailCollapsed)}
  aria-live="polite"
  aria-atomic="true"
>
  {#if toast.current}
    {@const t = toast.current}
    <div {...stylex.attrs(styles.toast)} role="status">
      <span {...stylex.attrs(styles.message)}>{t.message}</span>
      {#if t.actionLabel}
        <button
          type="button"
          onclick={() => toast.action()}
          {...stylex.attrs(styles.action)}
        >
          {t.actionLabel}
        </button>
      {/if}
      <button
        type="button"
        onclick={() => toast.dismiss()}
        aria-label="Dismiss notification"
        {...stylex.attrs(styles.close)}
      >
        <Icon name="close" size="xs" />
      </button>
    </div>
  {/if}
</div>
