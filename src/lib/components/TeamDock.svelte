<script lang="ts">
  import { page } from "$app/state";
  import { resolve } from "$app/paths";
  import * as stylex from "@stylexjs/stylex";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { toast } from "#lib/toast.svelte.js";
  import { formatName, spriteUrl } from "#lib/pokemon-types.js";
  import PokemonImage from "./PokemonImage.svelte";
  import TypeBadge from "./TypeBadge.svelte";
  import Icon from "./Icon.svelte";
  import {
    decodeSets,
    encodeSets,
    initSet,
    setHasContent,
    type TeamSet,
  } from "#lib/team-sets.js";
  import { styles } from "./TeamDock.styles";

  let { railCollapsed = false }: { railCollapsed?: boolean } = $props();

  const onTeamBuilder = $derived(
    page.url.pathname === resolve("/team-builder"),
  );
  const visible = $derived(!onTeamBuilder && teamDock.members.length > 0);

  /**
   * Re-align the last saved Team Builder sets with the current tray roster so
   * clicking "Build Team" carries movesets, abilities, natures, EVs, and items.
   */
  function savedBuilderSets(
    names: string[],
    pathname: string,
  ): TeamSet[] | null {
    // The saved query only matters once we leave the builder; reading the
    // pathname keeps this derived in sync with afterNavigate's pageState write.
    if (pathname === resolve("/team-builder")) return null;
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(`pageState:${resolve("/team-builder")}`);
    } catch {
      return null;
    }
    if (!raw) return null;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(raw);
    } catch {
      return null;
    }
    const savedP = (params.get("p") ?? "").split(",").filter(Boolean);
    const rawSets = params.get("s");
    if (savedP.length === 0 || !rawSets) return null;
    let savedSets: TeamSet[];
    try {
      savedSets = decodeSets(rawSets);
    } catch {
      return null;
    }
    const aligned = names.map((name) => {
      const idx = savedP.indexOf(name);
      return idx >= 0 && savedSets[idx] ? savedSets[idx] : initSet();
    });
    return aligned.some(setHasContent) ? aligned : null;
  }

  const builderHref = $derived.by(() => {
    const base = resolve("/team-builder");
    const names = teamDock.members.map((m) => m.name);
    if (names.length === 0) return base;
    const params = new URLSearchParams({ p: names.join(",") });
    const sets = savedBuilderSets(names, page.url.pathname);
    if (sets) params.set("s", encodeSets(sets));
    return `${base}?${params.toString()}`;
  });

  const compareHref = $derived(
    teamDock.members.length >= 2
      ? `${resolve("/matchup")}?tab=compare&a=${teamDock.members[0].name}&b=${teamDock.members[1].name}`
      : "",
  );

  const calcHref = $derived(
    teamDock.members.length >= 2
      ? `${resolve("/matchup")}?tab=calc&a=${teamDock.members[0].name}&b=${teamDock.members[1].name}`
      : "",
  );

  const resistsHref = $derived(
    teamDock.sharedWeaknesses.length > 0
      ? `${resolve("/")}?resists=${teamDock.sharedWeaknesses.join(",")}&view=table&sort=bst-desc`
      : "",
  );

  function clearTray() {
    const previous = teamDock.members.map((m) => ({
      ...m,
      types: [...m.types],
    }));
    teamDock.clear();
    toast.show("Team tray cleared.", {
      actionLabel: "Undo",
      onAction: () => teamDock.replace(previous),
    });
  }
</script>

{#if visible}
  <div
    {...stylex.attrs(
      styles.wrapper,
      railCollapsed && styles.wrapperRailCollapsed,
    )}
  >
    {#if teamDock.collapsed}
      <button
        type="button"
        onclick={() => (teamDock.collapsed = false)}
        {...stylex.attrs(styles.pillBtn)}
      >
        <span {...stylex.attrs(styles.led)}></span>
        <span>TEAM TRAY ({teamDock.members.length}/6)</span>
      </button>
    {:else}
      <div
        role="region"
        aria-label="Active team tray"
        {...stylex.attrs(styles.dock)}
      >
        <div {...stylex.attrs(styles.labelCol)}>
          <span {...stylex.attrs(styles.led)}></span>
          <span>{teamDock.members.length}/6</span>
        </div>

        <div {...stylex.attrs(styles.slots)}>
          {#each Array(6) as _, i}
            {@const m = teamDock.members[i]}
            {#if m}
              <div {...stylex.attrs(styles.slotFilled)}>
                <a
                  href={resolve(`pokemon/${m.name}`)}
                  title={formatName(m.name)}
                >
                  <PokemonImage
                    src={spriteUrl(m.id)}
                    id={m.id}
                    alt={m.name}
                    sx={styles.slotSprite}
                  />
                </a>
                <button
                  type="button"
                  data-hit-expand
                  onclick={() => teamDock.remove(m.id)}
                  aria-label={`Remove ${formatName(m.name)} from team tray`}
                  data-compact
                  {...stylex.attrs(styles.slotRemove)}>×</button
                >
              </div>
            {:else}
              <div {...stylex.attrs(styles.slotEmpty)} aria-hidden="true"></div>
            {/if}
          {/each}
        </div>

        {#if teamDock.sharedWeaknesses.length > 0}
          <a
            href={resistsHref}
            title="Find Pokémon that resist these weaknesses"
            {...stylex.attrs(styles.weakRow)}
          >
            <span {...stylex.attrs(styles.weakLabel)}>Weak</span>
            {#each teamDock.sharedWeaknesses as t}
              <TypeBadge type={t} size="xs" link={false} tooltip={false} />
            {/each}
          </a>
        {/if}

        <div {...stylex.attrs(styles.actions)}>
          <a href={builderHref} {...stylex.attrs(styles.primaryBtn)}>
            <Icon name="team" size="xs" />
            <span>Build Team</span>
          </a>
          {#if compareHref}
            <a
              href={compareHref}
              title="Compare first 2 slots"
              aria-label="Compare first 2 slots"
              {...stylex.attrs(styles.ghostBtn)}
            >
              <Icon name="compare" size="xs" />
            </a>
          {/if}
          {#if calcHref}
            <a
              href={calcHref}
              title="Damage Calc first 2 slots"
              aria-label="Damage Calc first 2 slots"
              {...stylex.attrs(styles.ghostBtn)}
            >
              <Icon name="sword" size="xs" />
            </a>
          {/if}
          <button
            type="button"
            onclick={clearTray}
            title="Clear team tray"
            aria-label="Clear team tray"
            {...stylex.attrs(styles.ghostBtn)}
          >
            <Icon name="trash" size="xs" />
          </button>
          <button
            type="button"
            onclick={() => (teamDock.collapsed = true)}
            title="Minimize team tray"
            aria-label="Minimize team tray"
            {...stylex.attrs(styles.ghostBtn)}
          >
            <Icon name="close" size="xs" />
          </button>
        </div>
      </div>
    {/if}
  </div>
{/if}
