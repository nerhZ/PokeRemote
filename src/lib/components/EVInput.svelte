<script lang="ts">
  import { EV_STATS, evTotal, zeroEvs, type EvSpread } from "#lib/storage.js";
  import { clamp } from "#lib/utils.js";
  import * as stylex from "@stylexjs/stylex";
  import { dynamic } from "../styles/dynamic.stylex";
  import { styles } from "./EVInput.styles";

  let {
    evs,
    oninput,
    onpreset,
    onIvInput,
    onIvChange = () => {},
    iv,
    stats = EV_STATS,
    label = "EVs",
    warning = "",
    cols = 6,
  }: {
    evs: EvSpread;
    oninput: (key: keyof EvSpread, value: number) => void;
    onpreset?: (evs: EvSpread) => void;
    onIvInput?: (value: number) => void;
    onIvChange?: () => void;
    iv?: number;
    stats?: { key: keyof EvSpread; label: string }[];
    label?: string;
    warning?: string;
    cols?: 1 | 2 | 3 | 4 | 5 | 6;
  } = $props();

  const EV_PRESETS: { label: string; title: string; evs: EvSpread }[] = [
    {
      label: "Phys",
      title: "4 HP / 252 Atk / 252 Spe",
      evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
    },
    {
      label: "Spec",
      title: "4 HP / 252 SpA / 252 Spe",
      evs: { hp: 4, atk: 0, def: 0, spa: 252, spd: 0, spe: 252 },
    },
    {
      label: "Tank Def",
      title: "252 HP / 252 Def / 4 SpD",
      evs: { hp: 252, atk: 0, def: 252, spa: 0, spd: 4, spe: 0 },
    },
    {
      label: "Tank SpD",
      title: "252 HP / 4 Def / 252 SpD",
      evs: { hp: 252, atk: 0, def: 4, spa: 0, spd: 252, spe: 0 },
    },
    {
      label: "Bulk Atk",
      title: "252 HP / 252 Atk / 4 Def",
      evs: { hp: 252, atk: 252, def: 4, spa: 0, spd: 0, spe: 0 },
    },
    {
      label: "Reset",
      title: "Clear all EVs",
      evs: zeroEvs(),
    },
  ];

  function clampIv(raw: string, fallback: number): number {
    const v = parseInt(raw, 10);
    return Number.isNaN(v) ? fallback : clamp(v, 0, 31);
  }
</script>

<div {...stylex.attrs(styles.root)}>
  <div {...stylex.attrs(styles.header)}>
    <span {...stylex.attrs(styles.label)}>{label} {evTotal(evs)}/510</span>
    {#if iv != null}
      <span {...stylex.attrs(styles.ivRow)}>
        IV
        <input
          type="number"
          min="0"
          max="31"
          value={iv}
          oninput={(e) =>
            onIvInput?.(clampIv((e.target as HTMLInputElement).value, iv))}
          onchange={onIvChange}
          aria-label={`${label} IV`}
          {...stylex.attrs(styles.ivInput)}
        />
      </span>
    {/if}
    {#if warning}
      <span {...stylex.attrs(styles.warning)}>{warning}</span>
    {/if}
  </div>
  {#if onpreset}
    <div
      {...stylex.attrs(styles.presetRow)}
      role="group"
      aria-label="EV spread presets"
    >
      {#each EV_PRESETS as p}
        <button
          type="button"
          title={p.title}
          onclick={() => onpreset({ ...p.evs })}
          {...stylex.attrs(styles.presetBtn)}
        >
          {p.label}
        </button>
      {/each}
    </div>
  {/if}
  <div
    {...stylex.attrs(
      styles.grid,
      dynamic.gridTemplateColumns(`repeat(${cols}, minmax(0, 1fr))`),
    )}
  >
    {#each stats as stat}
      <label {...stylex.attrs(styles.stat)}>
        <span {...stylex.attrs(styles.statLabel)}>{stat.label}</span>
        <input
          type="number"
          min="0"
          max="252"
          value={evs[stat.key] || 0}
          oninput={(e) =>
            oninput(
              stat.key,
              parseInt((e.target as HTMLInputElement).value) || 0,
            )}
          aria-label={`${label} ${stat.label} EVs`}
          {...stylex.attrs(styles.statInput)}
        />
      </label>
    {/each}
  </div>
</div>
