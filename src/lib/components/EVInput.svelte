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

  function handleIvInput(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const raw = el.value;
    const next = clampIv(raw, iv ?? 0);
    onIvInput?.(next);
    // Rewrite clamped text immediately so the field cannot display 99 while
    // the state (and calculations) are clamped to 31.
    if (raw !== "" && raw !== String(next)) el.value = String(next);
  }

  function handleEvInput(e: Event, key: keyof EvSpread) {
    const el = e.currentTarget as HTMLInputElement;
    const raw = el.value;
    if (raw.trim() === "") {
      oninput(key, 0);
      return;
    }
    const parsed = parseInt(raw, 10);
    const requested = Number.isFinite(parsed) ? parsed : 0;
    const clamped = clamp(requested, 0, 252);
    const otherTotal = evTotal(evs) - (evs[key] || 0);
    const final = Math.max(0, Math.min(clamped, 510 - otherTotal));
    oninput(key, requested);
    if (raw !== String(final)) el.value = String(final);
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
          oninput={handleIvInput}
          onchange={onIvChange}
          onblur={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            el.value = String(iv ?? 0);
          }}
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
          oninput={(e) => handleEvInput(e, stat.key)}
          onblur={(e) => {
            const el = e.currentTarget as HTMLInputElement;
            el.value = String(evs[stat.key] || 0);
          }}
          aria-label={`${label} ${stat.label} EVs`}
          {...stylex.attrs(styles.statInput)}
        />
      </label>
    {/each}
  </div>
</div>
