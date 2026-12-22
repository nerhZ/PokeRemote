<script lang="ts">
  import { resolve } from "$app/paths";
  import {
    TYPE_COLORS,
    TYPE_CHART,
    STAT_LABELS,
    formatName,
    formatId,
    multiplierLabel,
    typeColor,
    typeTextForColor,
    statTotal,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import PokemonSearch from "#lib/components/PokemonSearch.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import TypeMatchup from "#lib/components/TypeMatchup.svelte";
  import RadarChart from "#lib/components/RadarChart.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import StatBar from "#lib/components/StatBar.svelte";
  import { getRecent } from "#lib/storage.js";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../styles/dynamic.stylex";
  import { styles } from "./ComparePanel.styles";

  let {
    allNames,
    searchA = $bindable(""),
    searchB = $bindable(""),
    pokemonA,
    pokemonB,
    loadingA,
    loadingB,
    slotError,
    onSelectA,
    onSelectB,
  }: {
    allNames: { name: string; id: number }[];
    searchA: string;
    searchB: string;
    pokemonA: PokemonDetail | null;
    pokemonB: PokemonDetail | null;
    loadingA: boolean;
    loadingB: boolean;
    slotError: string;
    onSelectA: (name: string) => void;
    onSelectB: (name: string) => void;
  } = $props();

  const EXAMPLE_PAIRS = [
    ["pikachu", "charizard"],
    ["garchomp", "dragapult"],
    ["mewtwo", "lucario"],
  ] as const;

  let recentPair = getRecent()
    .slice(0, 2)
    .map((p) => p.name);

  function surprisePair() {
    if (allNames.length < 2) return;
    const first = allNames[Math.floor(Math.random() * allNames.length)].name;
    let second = first;
    while (second === first)
      second = allNames[Math.floor(Math.random() * allNames.length)].name;
    onSelectA(first);
    onSelectB(second);
  }

  /** STAB type effectiveness of attacker's types against defender's types. */
  function stabEffectiveness(att: PokemonDetail, def: PokemonDetail) {
    return att.types.map((atkType) => {
      let mult = 1;
      for (const dt of def.types) {
        const m = TYPE_CHART[atkType]?.[dt];
        if (m !== undefined) mult *= m;
      }
      return { type: atkType, mult };
    });
  }
</script>

<div {...stylex.attrs(styles.pickGrid)}>
  <div {...stylex.attrs(shared.panel, styles.panelP4)}>
    <div {...stylex.attrs(styles.slotLabel)}>Pokémon A</div>
    <PokemonSearch
      bind:value={searchA}
      options={allNames}
      onselect={onSelectA}
    />
    {#if loadingA}<div {...stylex.attrs(styles.loadingRow)}>
        <Pokeball spinning sx={styles.pokeball} />
      </div>{/if}
  </div>
  <div {...stylex.attrs(shared.panel, styles.panelP4)}>
    <div {...stylex.attrs(styles.slotLabel)}>Pokémon B</div>
    <PokemonSearch
      bind:value={searchB}
      options={allNames}
      onselect={onSelectB}
    />
    {#if loadingB}<div {...stylex.attrs(styles.loadingRow)}>
        <Pokeball spinning sx={styles.pokeball} />
      </div>{/if}
  </div>
</div>

{#if slotError}
  <div {...stylex.attrs(styles.errorBox)} role="alert">
    {slotError}
  </div>
{/if}

{#if !pokemonA && !pokemonB && (loadingA || loadingB)}
  <div {...stylex.attrs(shared.panel, styles.loadingPanel)}>
    <Pokeball spinning sx={styles.pokeballLg} />
  </div>
{:else if !pokemonA && !pokemonB}
  <div {...stylex.attrs(shared.panel, styles.emptyPrompt)}>
    <div {...stylex.attrs(styles.emptyArt)} aria-hidden="true">
      <Pokeball sx={styles.emptyPokeball} />
    </div>
    <h2 {...stylex.attrs(styles.emptyTitle)}>Pick two Pokémon</h2>
    <p {...stylex.attrs(styles.emptyText)}>
      Search above, or start with a ready-made pair. You can switch to Damage
      Calc at any time without re-picking them.
    </p>
    <div {...stylex.attrs(styles.pairList)} aria-label="Suggested matchups">
      {#if recentPair.length === 2}
        <a
          href={`${resolve("/matchup")}?a=${recentPair[0]}&b=${recentPair[1]}`}
          {...stylex.attrs(styles.pairChip, styles.pairChipRecent)}
        >
          Recent: {formatName(recentPair[0])} vs {formatName(recentPair[1])}
        </a>
      {/if}
      {#each EXAMPLE_PAIRS.filter(([a, b]) => !(recentPair.length === 2 && ((recentPair[0] === a && recentPair[1] === b) || (recentPair[0] === b && recentPair[1] === a)))) as [a, b]}
        <a
          href={`${resolve("/matchup")}?a=${a}&b=${b}`}
          {...stylex.attrs(styles.pairChip)}
        >
          {formatName(a)} vs {formatName(b)}
        </a>
      {/each}
      <button
        type="button"
        onclick={surprisePair}
        disabled={allNames.length < 2}
        {...stylex.attrs(styles.pairChip, styles.pairChipAction)}
      >
        Surprise me
      </button>
    </div>
  </div>
{:else}
  <div {...stylex.attrs(styles.vsGrid)}>
    <div {...stylex.attrs(styles.vsBadge)}>VS</div>
    {#each [pokemonA, pokemonB] as p, idx}
      {#if p}
        {@const color = typeColor(p.types)}
        <div
          {...stylex.attrs(
            shared.panel,
            dynamic.boxShadow(`inset 0 0 0 1px ${color}33`),
          )}
        >
          <a
            href={resolve(`pokemon/${p.name}`)}
            {...stylex.attrs(styles.cardLink)}
          >
            <PokemonImage
              src={p.sprites.other["official-artwork"].front_default}
              id={p.id}
              alt={p.name}
              sx={styles.artwork}
            />
            <div>
              <div {...stylex.attrs(styles.name)}>
                {formatName(p.name)}
              </div>
              <div {...stylex.attrs(styles.idText)}>
                {formatId(p.id)}
              </div>
              <div {...stylex.attrs(styles.typeRow)}>
                {#each p.types as t}<TypeBadge
                    type={t}
                    size="xs"
                    link={false}
                  />{/each}
              </div>
            </div>
          </a>
          <div {...stylex.attrs(styles.stats)}>
            {#each p.stats as stat}
              <StatBar
                label={STAT_LABELS[stat.name]}
                value={stat.base_stat}
                {color}
                size="sm"
              />
            {/each}
            <div {...stylex.attrs(styles.total)}>
              Total {statTotal(p.stats)}
            </div>
          </div>
        </div>
      {:else}
        <div {...stylex.attrs(shared.panel, styles.emptySlot)}>
          {#if (idx === 0 && loadingA) || (idx === 1 && loadingB)}
            <Pokeball spinning sx={styles.pokeball} />
          {:else}
            Select Pokémon {idx === 0 ? "A" : "B"}
          {/if}
        </div>
      {/if}
    {/each}
  </div>

  {#if pokemonA && pokemonB}
    {@const colorA = typeColor(pokemonA.types, "#3e7bff")}
    {@const colorB = (() => {
      const a = pokemonA.types[0];
      const alt = pokemonB.types.find((t) => t !== a);
      return alt ? TYPE_COLORS[alt] : "#ff3e3e";
    })()}
    <div {...stylex.attrs(shared.panel, styles.panelMb6)}>
      <h2 {...stylex.attrs(styles.sectionTitle)}>Shared Radar</h2>
      <div {...stylex.attrs(styles.radarWrap)}>
        <RadarChart
          pokemon={pokemonA}
          color={colorA}
          overlay={pokemonB}
          overlayColor={colorB}
        />
      </div>
    </div>

    <div {...stylex.attrs(shared.panel)}>
      <h2 {...stylex.attrs(styles.sectionTitle)}>Stat Difference</h2>
      <div {...stylex.attrs(styles.diffs)}>
        {#each pokemonA.stats as statA, i}
          {@const statB = pokemonB.stats[i]}
          {@const diff = statA.base_stat - statB.base_stat}
          {@const maxBoth = Math.max(statA.base_stat, statB.base_stat) || 1}
          {@const leftW = (statA.base_stat / maxBoth) * 100}
          {@const rightW = (statB.base_stat / maxBoth) * 100}
          {@const totalW = leftW + rightW}
          {@const leftWS = (leftW / totalW) * 100}
          {@const rightWS = (rightW / totalW) * 100}
          <div {...stylex.attrs(styles.diffRow)}>
            <span {...stylex.attrs(styles.diffLabel)}
              >{STAT_LABELS[statA.name]}</span
            >
            <span
              {...stylex.attrs(
                styles.diffValueLeft,
                dynamic.color(typeTextForColor(colorA)),
              )}>{statA.base_stat}</span
            >
            <div {...stylex.attrs(styles.diffTrack)}>
              <div
                {...stylex.attrs(
                  styles.diffFill,
                  dynamic.width(`${leftWS}%`),
                  dynamic.background(colorA),
                )}
              ></div>
              <div
                {...stylex.attrs(
                  styles.diffFill,
                  dynamic.width(`${rightWS}%`),
                  dynamic.background(colorB),
                )}
              ></div>
            </div>
            <span
              {...stylex.attrs(
                styles.diffValueRight,
                dynamic.color(typeTextForColor(colorB)),
              )}>{statB.base_stat}</span
            >
            <span
              {...stylex.attrs(
                styles.diffDelta,
                diff > 0
                  ? styles.diffPos
                  : diff < 0
                    ? styles.diffNeg
                    : styles.diffMuted,
              )}>{diff > 0 ? `+${diff}` : diff || ""}</span
            >
          </div>
        {/each}
      </div>
    </div>

    {@const aVsB = stabEffectiveness(pokemonA, pokemonB)}
    {@const bVsA = stabEffectiveness(pokemonB, pokemonA)}
    <div {...stylex.attrs(shared.panel, styles.panelMt6, styles.panelMb6)}>
      <h2 {...stylex.attrs(styles.sectionTitle)}>Head-to-Head STAB Matchup</h2>
      <div {...stylex.attrs(styles.h2hGrid)}>
        <div {...stylex.attrs(styles.h2hBox)}>
          <div {...stylex.attrs(styles.h2hTitle)}>
            {formatName(pokemonA.name)} attacking {formatName(pokemonB.name)}
          </div>
          <div {...stylex.attrs(styles.h2hRow)}>
            {#each aVsB as item}
              <TypeBadge type={item.type} size="xs" link={false} />
              <span
                {...stylex.attrs(
                  styles.h2hMult,
                  item.mult >= 2
                    ? styles.h2hSuper
                    : item.mult < 1
                      ? styles.h2hResist
                      : styles.h2hNeutral,
                )}>{multiplierLabel(item.mult)}</span
              >
            {/each}
          </div>
        </div>
        <div {...stylex.attrs(styles.h2hBox)}>
          <div {...stylex.attrs(styles.h2hTitle)}>
            {formatName(pokemonB.name)} attacking {formatName(pokemonA.name)}
          </div>
          <div {...stylex.attrs(styles.h2hRow)}>
            {#each bVsA as item}
              <TypeBadge type={item.type} size="xs" link={false} />
              <span
                {...stylex.attrs(
                  styles.h2hMult,
                  item.mult >= 2
                    ? styles.h2hSuper
                    : item.mult < 1
                      ? styles.h2hResist
                      : styles.h2hNeutral,
                )}>{multiplierLabel(item.mult)}</span
              >
            {/each}
          </div>
        </div>
      </div>
    </div>

    <div {...stylex.attrs(styles.sideBySide)}>
      {#each [pokemonA, pokemonB] as p}
        <div {...stylex.attrs(shared.panel)}>
          <h2 {...stylex.attrs(styles.subTitle)}>
            {formatName(p.name)} — Abilities & Matchups
          </h2>
          <div {...stylex.attrs(styles.abilityList)}>
            {#each p.abilities as ab}
              <div {...stylex.attrs(styles.abilityItem)}>
                <a
                  href={`${resolve("/reference")}?tab=abilities&q=${encodeURIComponent(ab.name)}`}
                  {...stylex.attrs(styles.abilityLink)}>{formatName(ab.name)}</a
                >
                {#if ab.is_hidden}
                  <span {...stylex.attrs(styles.hiddenTag)}>Hidden</span>
                {/if}
                {#if ab.description}
                  <p {...stylex.attrs(styles.abilityDesc)}>
                    {ab.description}
                  </p>
                {/if}
              </div>
            {/each}
          </div>
          <TypeMatchup effectiveness={p.type_effectiveness} />
        </div>
      {/each}
    </div>
  {/if}
{/if}
