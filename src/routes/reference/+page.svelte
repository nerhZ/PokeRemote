<script lang="ts">
  import { page } from "$app/state";
  import { pageUrlSync } from "#lib/url-state.js";
  import { tabListKeydown } from "#lib/utils.js";
  import MovesTab from "#lib/components/dex/MovesTab.svelte";
  import AbilitiesTab from "#lib/components/dex/AbilitiesTab.svelte";
  import ItemsTab from "#lib/components/dex/ItemsTab.svelte";
  import Icon, { type IconName } from "#lib/components/Icon.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { styles } from "./styles";

  type RefTab = "moves" | "abilities" | "items";

  const TABS: { id: RefTab; label: string; icon: IconName }[] = [
    { id: "moves", label: "Moves", icon: "move" },
    { id: "abilities", label: "Abilities", icon: "ability" },
    { id: "items", label: "Items", icon: "item" },
  ];

  const sync = pageUrlSync("/reference");

  let activeTab = $derived.by<RefTab>(() => {
    const raw = page.url.searchParams.get("tab");
    return raw === "abilities" || raw === "items" ? raw : "moves";
  });

  function selectTab(next: RefTab) {
    if (next === activeTab) return;
    const params = new URLSearchParams();
    params.set("tab", next);
    sync.pushMerged(params, ["q"]);
  }

  let tabTitle = $derived(
    TABS.find((t) => t.id === activeTab)?.label ?? "Moves",
  );
</script>

<svelte:head>
  <title>{tabTitle} - Moves, Abilities &amp; Items - PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle)}>
      Moves, Abilities &amp; Items
    </h1>
    <p {...stylex.attrs(shared.toolHeroText)}>
      Search and browse every move, ability, and item - filter the list, check
      battle stats, and inspect which Pokémon learn or use them.
    </p>
  </div>

  <div {...stylex.attrs(styles.tabBarWrap)}>
    <!-- svelte-ignore a11y_interactive_supports_focus -->
    <div
      role="tablist"
      aria-label="Reference database section"
      data-scroll-fade="x"
      onkeydown={(e) =>
        tabListKeydown(
          e,
          TABS.map((t) => t.id),
          activeTab,
          selectTab,
        )}
      {...stylex.attrs(shared.tabBar)}
    >
      {#each TABS as t}
        <button
          type="button"
          id={`ref-tab-${t.id}`}
          role="tab"
          aria-selected={activeTab === t.id}
          aria-controls={activeTab === t.id ? `ref-panel-${t.id}` : undefined}
          tabindex={activeTab === t.id ? 0 : -1}
          onclick={() => selectTab(t.id)}
          {...stylex.attrs(shared.tab, activeTab === t.id && shared.tabActive)}
        >
          <Icon name={t.icon} size="xs" />
          <span>{t.label}</span>
        </button>
      {/each}
    </div>
  </div>

  <div
    role="tabpanel"
    id={`ref-panel-${activeTab}`}
    aria-labelledby={`ref-tab-${activeTab}`}
  >
    {#if activeTab === "moves"}
      <MovesTab />
    {:else if activeTab === "abilities"}
      <AbilitiesTab />
    {:else}
      <ItemsTab />
    {/if}
  </div>
</div>
