<script lang="ts">
  import { resolve } from "$app/paths";
  import * as stylex from "@stylexjs/stylex";
  import { getPokemonDetail } from "#lib/api.js";
  import {
    formatId,
    formatName,
    statTotal,
    typeColor,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { polyfillDialogLightDismiss } from "#lib/popup.js";
  import { dynamic } from "../styles/dynamic.stylex";
  import PokemonImage from "./PokemonImage.svelte";
  import TypeBadge from "./TypeBadge.svelte";
  import StatBars from "./StatBars.svelte";
  import TypeMatchup from "./TypeMatchup.svelte";
  import Pokeball from "./Pokeball.svelte";
  import Icon from "./Icon.svelte";
  import { styles } from "./QuickInspector.styles";

  let {
    name,
    onClose,
  }: {
    name: string | null;
    onClose: () => void;
  } = $props();

  let detail = $state<PokemonDetail | null>(null);
  let loading = $state(false);
  let isShiny = $state(false);
  let dialogEl = $state<HTMLDialogElement | null>(null);
  let reqId = 0;

  $effect(() => {
    const target = name;
    if (!target) {
      detail = null;
      return;
    }
    isShiny = false;
    loading = true;
    const id = ++reqId;
    getPokemonDetail(target)
      .then((d) => {
        if (id === reqId) detail = d;
      })
      .catch(() => {
        if (id === reqId) detail = null;
      })
      .finally(() => {
        if (id === reqId) loading = false;
      });
  });

  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (name) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  });

  $effect(() => {
    if (!dialogEl) return;
    return polyfillDialogLightDismiss(dialogEl);
  });

  function playCry() {
    if (!detail?.cries) return;
    const a = new Audio(detail.cries);
    a.volume = 0.4;
    a.play().catch(() => {});
  }

  let primaryColor = $derived(detail ? typeColor(detail.types) : "#e63946");
  let heroArtwork = $derived(
    detail?.sprites.other["official-artwork"][
      isShiny ? "front_shiny" : "front_default"
    ] ??
      detail?.sprites.other["official-artwork"].front_default ??
      "",
  );
  let inDock = $derived(detail ? teamDock.has(detail.id) : false);
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  aria-labelledby="quick-inspector-title"
  data-modal="drawer"
  onclose={() => {
    if (name) onClose();
  }}
  {...stylex.attrs(styles.drawer)}
>
  {#if name}
    <div {...stylex.attrs(styles.drawerInner)}>
      <div {...stylex.attrs(styles.header)}>
        <div {...stylex.attrs(styles.headerLeft)}>
          {#if detail}
            <span {...stylex.attrs(styles.idTag, dynamic.color(primaryColor))}
              >{formatId(detail.species_id)}</span
            >
          {/if}
          <h1 id="quick-inspector-title" {...stylex.attrs(styles.title)}>
            {detail ? formatName(detail.name) : formatName(name)}
          </h1>
        </div>
        <!-- svelte-ignore a11y_autofocus -->
        <button
          type="button"
          autofocus
          onclick={onClose}
          aria-label="Close inspector"
          {...stylex.attrs(styles.closeBtn)}
        >
          <Icon name="close" size="sm" />
        </button>
      </div>

      <div {...stylex.attrs(styles.body)}>
        {#if loading && !detail}
          <div {...stylex.attrs(styles.loadingWrap)}>
            <Pokeball spinning />
          </div>
        {:else if detail}
          <div
            {...stylex.attrs(
              styles.stage,
              dynamic.background(
                `linear-gradient(150deg, ${primaryColor}1f 0%, transparent 65%)`,
              ),
            )}
          >
            <span {...stylex.attrs(styles.watermark)}>
              {formatId(detail.species_id)}
            </span>
            <PokemonImage
              src={heroArtwork}
              id={isShiny ? undefined : detail.id}
              alt={detail.name}
              lazy={false}
              sx={styles.art}
            />
            <div {...stylex.attrs(styles.stageControls)}>
              {#if detail.sprites.other["official-artwork"].front_shiny}
                <button
                  type="button"
                  onclick={() => (isShiny = !isShiny)}
                  {...stylex.attrs(
                    styles.miniBtn,
                    isShiny && styles.miniBtnActive,
                  )}
                >
                  <Icon name="sparkles" size="xs" />
                  <span>Shiny</span>
                </button>
              {/if}
              {#if detail.cries}
                <button
                  type="button"
                  onclick={playCry}
                  {...stylex.attrs(styles.miniBtn)}
                >
                  <Icon name="volume" size="xs" />
                  <span>Cry</span>
                </button>
              {/if}
              <button
                type="button"
                onclick={() =>
                  detail &&
                  teamDock.toggle({
                    id: detail.id,
                    name: detail.name,
                    types: detail.types,
                  })}
                {...stylex.attrs(
                  styles.miniBtn,
                  inDock && styles.miniBtnActive,
                )}
              >
                <Icon name={inDock ? "check" : "plus"} size="xs" />
                <span>{inDock ? "In Dock" : "Team Dock"}</span>
              </button>
            </div>
          </div>

          <div {...stylex.attrs(styles.typeRow)}>
            {#each detail.types as t}
              <TypeBadge type={t} size="sm" />
            {/each}
            {#if detail.genus}
              <span {...stylex.attrs(styles.genus)}>{detail.genus}</span>
            {/if}
          </div>

          <div {...stylex.attrs(styles.telemetryGrid)}>
            <div {...stylex.attrs(styles.telemetryCell)}>
              <div {...stylex.attrs(styles.telemetryVal)}>
                {statTotal(detail.stats)}
              </div>
              <div {...stylex.attrs(styles.telemetryLabel)}>BST</div>
            </div>
            <div {...stylex.attrs(styles.telemetryCell)}>
              <div {...stylex.attrs(styles.telemetryVal)}>
                {detail.height / 10}m
              </div>
              <div {...stylex.attrs(styles.telemetryLabel)}>Height</div>
            </div>
            <div {...stylex.attrs(styles.telemetryCell)}>
              <div {...stylex.attrs(styles.telemetryVal)}>
                {detail.weight / 10}kg
              </div>
              <div {...stylex.attrs(styles.telemetryLabel)}>Weight</div>
            </div>
          </div>

          <div {...stylex.attrs(styles.section)}>
            <div {...stylex.attrs(styles.sectionTitle)}>Base Stats</div>
            <StatBars pokemon={detail} color={primaryColor} />
          </div>

          <div {...stylex.attrs(styles.section)}>
            <div {...stylex.attrs(styles.sectionTitle)}>Defensive Matchups</div>
            <TypeMatchup effectiveness={detail.type_effectiveness} />
          </div>

          <div {...stylex.attrs(styles.section)}>
            <div {...stylex.attrs(styles.sectionTitle)}>Abilities</div>
            <div {...stylex.attrs(styles.abilityList)}>
              {#each detail.abilities as ab}
                <div>
                  <span {...stylex.attrs(styles.abilityName)}
                    >{formatName(ab.name)}</span
                  >
                  {#if ab.is_hidden}
                    <span {...stylex.attrs(styles.abilityHidden)}>Hidden</span>
                  {/if}
                  {#if ab.description}
                    <p {...stylex.attrs(styles.abilityDesc)}>
                      {ab.description}
                    </p>
                  {/if}
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>

      {#if detail}
        <div {...stylex.attrs(styles.footer)}>
          <a
            href={`${resolve("/matchup")}?tab=compare&a=${detail.name}`}
            onclick={onClose}
            {...stylex.attrs(styles.footerBtn)}
          >
            <Icon name="compare" size="xs" />
            <span>Compare</span>
          </a>
          <a
            href={`${resolve("/matchup")}?tab=calc&a=${detail.name}`}
            onclick={onClose}
            {...stylex.attrs(styles.footerBtn)}
          >
            <Icon name="sword" size="xs" />
            <span>Calc</span>
          </a>
          <a
            href={resolve(`pokemon/${detail.name}`)}
            onclick={onClose}
            {...stylex.attrs(styles.footerPrimary)}
          >
            <span>Open Full Entry</span>
            <Icon name="external" size="xs" />
          </a>
        </div>
      {/if}
    </div>
  {/if}
</dialog>
