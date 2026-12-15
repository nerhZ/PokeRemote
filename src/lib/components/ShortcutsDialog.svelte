<script lang="ts">
  import * as stylex from "@stylexjs/stylex";
  import { polyfillDialogLightDismiss } from "#lib/popup.js";
  import { modKeyLabel } from "#lib/utils.js";
  import { shared } from "#lib/styles/shared.stylex.js";
  import Icon from "./Icon.svelte";
  import { styles } from "./ShortcutsDialog.styles";

  let { open = $bindable(false) }: { open: boolean } = $props();

  let dialogEl = $state<HTMLDialogElement | null>(null);

  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  });

  $effect(() => {
    if (!dialogEl) return;
    return polyfillDialogLightDismiss(dialogEl);
  });

  const modKey = $derived(modKeyLabel());

  const shortcuts: { desc: string; keys: string[] }[] = [
    { desc: "Open Command Palette", keys: ["Ctrl / ⌘", "K"] },
    { desc: "Focus Search or Palette", keys: ["/"] },
    { desc: "Random Pokémon", keys: ["R"] },
    { desc: "Quick Inspect any Pokémon", keys: ["⇧", "Click"] },
    { desc: "Quick Inspect Pokémon in Palette", keys: ["⇧", "↵"] },
    { desc: "Previous / next species on a detail page", keys: ["←", "→"] },
    { desc: "Switch Tabs inside Tablists", keys: ["←", "→"] },
    { desc: "Next Round in Quiz", keys: ["↵"] },
    { desc: "Show Keyboard Shortcuts", keys: ["?"] },
    { desc: "Close Dialogs & Popovers", keys: ["Esc"] },
  ];
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  aria-labelledby="shortcuts-dialog-title"
  data-modal="palette"
  onclose={() => {
    if (open) open = false;
  }}
  {...stylex.attrs(styles.dialog)}
>
  {#if open}
    <div {...stylex.attrs(styles.header)}>
      <h2 id="shortcuts-dialog-title" {...stylex.attrs(styles.title)}>
        Keyboard Shortcuts
      </h2>
      <!-- svelte-ignore a11y_autofocus -->
      <button
        type="button"
        autofocus
        onclick={() => (open = false)}
        aria-label="Close shortcuts"
        {...stylex.attrs(styles.closeBtn)}
      >
        <Icon name="close" size="sm" />
      </button>
    </div>
    <div {...stylex.attrs(styles.body)}>
      {#each shortcuts as sc, i}
        <div
          {...stylex.attrs(
            styles.row,
            i === shortcuts.length - 1 && styles.rowLast,
          )}
        >
          <span {...stylex.attrs(styles.desc)}>{sc.desc}</span>
          <span {...stylex.attrs(styles.keys)}>
            {#each sc.keys as k, ki}
              {#if ki > 0}+{/if}
              <kbd {...stylex.attrs(shared.kbd)}
                >{sc.desc === "Open Command Palette" && k === "Ctrl / ⌘"
                  ? modKey
                  : k}</kbd
              >
            {/each}
          </span>
        </div>
      {/each}
    </div>
  {/if}
</dialog>
