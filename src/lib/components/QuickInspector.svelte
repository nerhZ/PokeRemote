<script lang="ts">
  import { resolve } from "$app/paths";
  import * as stylex from "@stylexjs/stylex";
  import { getPokemonDetail } from "#lib/api.js";
  import {
    formLabel,
    formatId,
    formatName,
    statTotal,
    typeColor,
    type EvolutionStage,
    typeTextForColor,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import { quickInspector } from "#lib/inspector.svelte.js";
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
  let loadError = $state(false);
  let retryToken = $state(0);
  let isShiny = $state(false);
  let dialogEl = $state<HTMLDialogElement | null>(null);
  let reqId = 0;
  let cryAudio: HTMLAudioElement | null = null;

  function stopCry() {
    if (!cryAudio) return;
    cryAudio.pause();
    cryAudio.onended = null;
    cryAudio.onerror = null;
    cryAudio = null;
  }

  $effect(() => {
    const target = name;
    // Reading the retry token lets the error Retry action re-run this load.
    void retryToken;
    // Switching target or closing the drawer must not leave the old cry
    // playing, and must not show stale detail while a new fetch is pending.
    stopCry();
    loadError = false;
    if (!target) {
      reqId++;
      detail = null;
      loading = false;
      return;
    }
    isShiny = false;
    loading = true;
    detail = null;
    const id = ++reqId;
    getPokemonDetail(target)
      .then((d) => {
        if (id === reqId) detail = d;
      })
      .catch(() => {
        if (id === reqId) {
          detail = null;
          loadError = true;
        }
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

  $effect(() => () => stopCry());

  function playCry() {
    if (!detail?.cries) return;
    stopCry();
    const a = new Audio(detail.cries);
    a.volume = 0.4;
    cryAudio = a;
    a.onended = () => {
      if (cryAudio === a) cryAudio = null;
    };
    a.play().catch(() => {
      if (cryAudio === a) cryAudio = null;
    });
  }

  function flattenEvo(root: EvolutionStage): EvolutionStage[] {
    const seen = new Set<string>();
    const out: EvolutionStage[] = [];
    function walk(node: EvolutionStage) {
      if (!seen.has(node.name)) {
        seen.add(node.name);
        out.push(node);
      }
      for (const child of node.children) walk(child);
    }
    walk(root);
    return out;
  }

  let primaryColor = $derived(detail ? typeColor(detail.types) : "#e63946");
  let evoStages = $derived(
    detail?.evolution && detail.evolution.children.length > 0
      ? flattenEvo(detail.evolution)
      : [],
  );
  let prevTarget = $derived(
    quickInspector.previous && detail && quickInspector.previous !== detail.name
      ? quickInspector.previous
      : null,
  );
  let heroArtwork = $derived(
    detail?.sprites.other["official-artwork"][
      isShiny ? "front_shiny" : "front_default"
    ] ??
      detail?.sprites.other["official-artwork"].front_default ??
      "",
  );
  let inDock = $derived(detail ? teamDock.has(detail.id) : false);
  let trayFull = $derived(!!detail && !inDock && teamDock.members.length >= 6);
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
            <span
              {...stylex.attrs(
                styles.idTag,
                dynamic.color(
                  primaryColor.startsWith("#")
                    ? typeTextForColor(primaryColor)
                    : primaryColor,
                ),
              )}>{formatId(detail.species_id)}</span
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
          <div
            role="status"
            aria-live="polite"
            {...stylex.attrs(styles.loadingWrap)}
          >
            <Pokeball spinning />
            <span>Loading {formatName(name)}...</span>
          </div>
        {:else if loadError}
          <div role="alert" {...stylex.attrs(styles.loadingWrap)}>
            <span>
              Couldn't load {formatName(name)}. Check your connection and try
              again.
            </span>
            <button
              type="button"
              onclick={() => (retryToken += 1)}
              {...stylex.attrs(styles.retryBtn)}
            >
              Try again
            </button>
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
                disabled={trayFull}
                title={trayFull ? "Team tray is full (6/6)" : undefined}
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
                  trayFull && styles.miniBtnDisabled,
                )}
              >
                <Icon name={inDock ? "check" : "plus"} size="xs" />
                <span
                  >{inDock
                    ? "In Team Tray"
                    : trayFull
                      ? "Tray full (6/6)"
                      : "Add to Team"}</span
                >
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

          {#if detail.forms && detail.forms.length > 1}
            <div {...stylex.attrs(styles.section)}>
              <div {...stylex.attrs(styles.sectionTitle)}>
                Forms ({detail.forms.length})
              </div>
              <div {...stylex.attrs(styles.stripList)}>
                {#each detail.forms as form}
                  <button
                    type="button"
                    onclick={() =>
                      quickInspector.open(form.name, { trackPrevious: false })}
                    aria-pressed={form.name === detail.name}
                    {...stylex.attrs(
                      styles.stripBtn,
                      form.name === detail.name && styles.stripBtnActive,
                    )}
                  >
                    <PokemonImage
                      src={form.image}
                      id={form.id}
                      alt={form.name}
                      lazy={false}
                      sx={styles.stripImg}
                    />
                    <span>{formLabel(form.name, detail.species_name)}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          {#if evoStages.length > 1}
            <div {...stylex.attrs(styles.section)}>
              <div {...stylex.attrs(styles.sectionTitle)}>Evolution Line</div>
              <div {...stylex.attrs(styles.stripList)}>
                {#each evoStages as st}
                  <button
                    type="button"
                    onclick={() =>
                      quickInspector.open(st.name, { trackPrevious: false })}
                    aria-pressed={st.name === detail.name}
                    {...stylex.attrs(
                      styles.stripBtn,
                      st.name === detail.name && [
                        styles.stripBtnActive,
                        dynamic.borderColor(primaryColor),
                      ],
                    )}
                  >
                    <PokemonImage
                      src={st.image}
                      id={st.id}
                      alt={st.name}
                      lazy={false}
                      sx={styles.stripImg}
                    />
                    <span>{formatName(st.name)}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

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
        <div {...stylex.attrs(styles.footerWrap)}>
          {#if prevTarget}
            <div {...stylex.attrs(styles.prevBar)}>
              <span {...stylex.attrs(styles.prevLabel)}>
                vs {formatName(prevTarget)}
              </span>
              <div {...stylex.attrs(styles.prevActions)}>
                <a
                  href={`${resolve("/matchup")}?tab=compare&a=${encodeURIComponent(prevTarget)}&b=${encodeURIComponent(detail.name)}`}
                  onclick={onClose}
                  {...stylex.attrs(styles.prevActionLink)}
                >
                  Compare
                </a>
                <a
                  href={`${resolve("/matchup")}?tab=calc&a=${encodeURIComponent(prevTarget)}&b=${encodeURIComponent(detail.name)}`}
                  onclick={onClose}
                  {...stylex.attrs(styles.prevActionLink)}
                >
                  Calc
                </a>
                <button
                  type="button"
                  onclick={() => quickInspector.clearPrevious()}
                  aria-label="Clear previous Pokémon"
                  {...stylex.attrs(styles.prevDismissBtn)}
                >
                  <Icon name="close" size="xs" />
                </button>
              </div>
            </div>
          {/if}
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
        </div>
      {/if}
    </div>
  {/if}
</dialog>
