<script lang="ts">
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import * as stylex from "@stylexjs/stylex";
  import {
    getAutocompleteList,
    getAllMoveNames,
    getAllAbilityNames,
    getAllItemNames,
  } from "#lib/api.js";
  import { gotoRandomPokemon } from "#lib/navigation.js";
  import { quickInspector } from "#lib/inspector.svelte.js";
  import { ALL_TYPES, formatName, spriteUrl } from "#lib/pokemon-types.js";
  import { polyfillDialogLightDismiss } from "#lib/popup.js";
  import { spriteMode } from "#lib/sprite-mode.svelte.js";
  import { exportUserData, importUserData } from "#lib/storage.js";
  import { shared } from "#lib/styles/shared.stylex.js";
  import Icon, { type IconName } from "./Icon.svelte";
  import PokemonImage from "./PokemonImage.svelte";
  import { styles } from "./CommandPalette.styles";

  let {
    open = $bindable(false),
    onToggleTheme,
    onShowShortcuts,
  }: {
    open: boolean;
    onToggleTheme: () => void;
    onShowShortcuts?: () => void;
  } = $props();

  let query = $state("");
  let activeIndex = $state(0);
  let dialogEl = $state<HTMLDialogElement | null>(null);
  let inputEl = $state<HTMLInputElement | null>(null);
  let listEl = $state<HTMLElement | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let statusMsg = $state("");
  let statusErr = $state(false);

  let pokemonList = $state<{ name: string; id: number }[]>([]);
  let moveList = $state<{ name: string; id: number }[]>([]);
  let abilityList = $state<{ name: string; id: number }[]>([]);
  let itemList = $state<{ name: string; id: number }[]>([]);
  let listsLoaded = false;

  type PaletteEntry = {
    id: string;
    group: string;
    label: string;
    meta?: string;
    icon?: IconName;
    pokemonId?: number;
    run: () => void;
    inspect?: () => void;
  };

  type PageRoute =
    "/" | "/matchup" | "/team-builder" | "/reference" | "/type-chart" | "/quiz";

  const PAGES: {
    path: PageRoute;
    query?: string;
    label: string;
    meta: string;
    icon: IconName;
  }[] = [
    { path: "/", label: "Pokédex", meta: "Browse all species", icon: "dex" },
    {
      path: "/",
      query: "?view=table&sort=bst-desc",
      label: "Stat Rankings & Table",
      meta: "Pokédex table view",
      icon: "table",
    },
    {
      path: "/matchup",
      query: "?tab=compare",
      label: "Compare Pokémon",
      meta: "Compare & Calc",
      icon: "compare",
    },
    {
      path: "/matchup",
      query: "?tab=calc",
      label: "Damage Calculator",
      meta: "Compare & Calc",
      icon: "sword",
    },
    {
      path: "/team-builder",
      label: "Team Builder",
      meta: "Tool",
      icon: "team",
    },
    {
      path: "/reference",
      query: "?tab=moves",
      label: "Moves",
      meta: "Moves, Abilities & Items",
      icon: "move",
    },
    {
      path: "/reference",
      query: "?tab=abilities",
      label: "Abilities",
      meta: "Moves, Abilities & Items",
      icon: "ability",
    },
    {
      path: "/reference",
      query: "?tab=items",
      label: "Items",
      meta: "Moves, Abilities & Items",
      icon: "item",
    },
    { path: "/type-chart", label: "Type Chart", meta: "Dex", icon: "grid" },
    { path: "/quiz", label: "Who's That Pokémon?", meta: "Quiz", icon: "quiz" },
  ];

  function findPokemonMatch(token: string) {
    const slug = token.trim().toLowerCase().replace(/\s+/g, "-");
    if (!slug) return undefined;
    return (
      pokemonList.find((p) => p.name === slug) ??
      pokemonList.find((p) => p.name.startsWith(slug)) ??
      pokemonList.find((p) => p.name.includes(slug))
    );
  }

  $effect(() => {
    const el = dialogEl;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
      queueMicrotask(() => inputEl?.focus());
    } else if (el.open) {
      el.close();
    }
  });

  $effect(() => {
    if (!dialogEl) return;
    return polyfillDialogLightDismiss(dialogEl);
  });

  $effect(() => {
    if (!open) return;
    query = "";
    activeIndex = 0;
    statusMsg = "";
    statusErr = false;
    if (!listsLoaded) {
      listsLoaded = true;
      getAutocompleteList()
        .then((r) => (pokemonList = r.results))
        .catch(() => {});
      getAllMoveNames()
        .then((r) => (moveList = r))
        .catch(() => {});
      getAllAbilityNames()
        .then((r) => (abilityList = r))
        .catch(() => {});
      getAllItemNames()
        .then((r) => (itemList = r))
        .catch(() => {});
    }
  });

  function close() {
    open = false;
  }

  function downloadBackup() {
    const json = exportUserData();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pokeremote-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    statusErr = false;
    statusMsg = "Backup downloaded as JSON.";
  }

  async function handleImportFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const res = importUserData(text);
      statusErr = !res.ok;
      statusMsg = res.ok
        ? `${res.summary} Reloading…`
        : (res.error ?? "Import failed.");
      if (res.ok) setTimeout(() => window.location.reload(), 900);
    } catch {
      statusErr = true;
      statusMsg = "Could not read backup file.";
    }
  }

  let results = $derived.by<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: PaletteEntry[] = [];

    const actions: PaletteEntry[] = [
      {
        id: "act:random",
        group: "Actions",
        label: "Random Pokémon",
        meta: "Shortcut R",
        icon: "shuffle",
        run: () => {
          close();
          gotoRandomPokemon();
        },
      },
      {
        id: "act:theme",
        group: "Actions",
        label: "Toggle Dark / Light Theme",
        meta: "Appearance",
        icon: "sun",
        run: () => {
          onToggleTheme();
          close();
        },
      },
      {
        id: "act:sprites",
        group: "Actions",
        label: spriteMode.active
          ? "Switch to Official Artwork"
          : "Switch to Pixel Sprites",
        meta: "Display",
        icon: "sparkles",
        run: () => {
          spriteMode.toggle();
          close();
        },
      },
      {
        id: "act:shortcuts",
        group: "Actions",
        label: "Keyboard Shortcuts",
        meta: "Shortcut ?",
        icon: "tools",
        run: () => {
          close();
          onShowShortcuts?.();
        },
      },
      {
        id: "act:export",
        group: "Data",
        label: "Export Backup (JSON)",
        meta: "Favorites, teams, quiz",
        icon: "download",
        run: downloadBackup,
      },
      {
        id: "act:import",
        group: "Data",
        label: "Import Backup (JSON)",
        meta: "Restore saved data",
        icon: "upload",
        run: () => fileInput?.click(),
      },
    ];

    if (!q) {
      for (const p of PAGES) {
        out.push({
          id: `page:${p.label}`,
          group: "Pages & Tools",
          label: p.label,
          meta: p.meta,
          icon: p.icon,
          run: () => {
            close();
            goto(resolve(p.path) + (p.query ?? ""));
          },
        });
      }
      out.push(...actions);
      return out;
    }

    const qSlug = q.replace(/\s+/g, "-");

    // 0a. Smart two-Pokémon "vs" / "compare a b" / "calc a b" queries
    const vsMatch =
      q.match(/^(.+?)\s+vs\.?\s+(.+)$/i) ??
      q.match(/^(?:compare|calc)\s+(\S+)\s+(\S+)$/i);
    if (vsMatch) {
      const pa = findPokemonMatch(vsMatch[1]);
      const pb = findPokemonMatch(vsMatch[2]);
      if (pa && pb) {
        out.push(
          {
            id: `vs:compare:${pa.name}:${pb.name}`,
            group: "Compare & Calc",
            label: `Compare ${formatName(pa.name)} vs ${formatName(pb.name)}`,
            meta: "Side-by-side stats",
            icon: "compare",
            run: () => {
              close();
              goto(
                `${resolve("/matchup")}?tab=compare&a=${pa.name}&b=${pb.name}`,
              );
            },
          },
          {
            id: `vs:calc:${pa.name}:${pb.name}`,
            group: "Compare & Calc",
            label: `Damage Calc: ${formatName(pa.name)} → ${formatName(pb.name)}`,
            meta: "1v1 calculator",
            icon: "sword",
            run: () => {
              close();
              goto(`${resolve("/matchup")}?tab=calc&a=${pa.name}&b=${pb.name}`);
            },
          },
        );
      }
    }

    // 0b. Smart 1- or 2-type filter queries (e.g. "fire flying", "dragon")
    const typeTokens = [...new Set(q.split(/[\s/,]+/).filter(Boolean))];
    if (
      typeTokens.length >= 1 &&
      typeTokens.length <= 2 &&
      typeTokens.every((t) => ALL_TYPES.includes(t))
    ) {
      const typeLabel = typeTokens.map(formatName).join(" / ");
      out.push(
        {
          id: `type:dex:${typeTokens.join(",")}`,
          group: "Type Filter",
          label: `Filter Pokédex: ${typeLabel}`,
          meta: "Pokédex grid",
          icon: "dex",
          run: () => {
            close();
            goto(`${resolve("/")}?type=${typeTokens.join(",")}`);
          },
        },
        {
          id: `type:chart:${typeTokens.join(",")}`,
          group: "Type Filter",
          label: `Type Chart: ${typeLabel}`,
          meta: "Dual-type matchups",
          icon: "grid",
          run: () => {
            close();
            const qStr = typeTokens[1]
              ? `?t1=${typeTokens[0]}&t2=${typeTokens[1]}`
              : `?t1=${typeTokens[0]}`;
            goto(`${resolve("/type-chart")}${qStr}`);
          },
        },
      );
    }

    // 1. Matching pages & actions
    for (const p of PAGES) {
      if (
        p.label.toLowerCase().includes(q) ||
        p.meta.toLowerCase().includes(q)
      ) {
        out.push({
          id: `page:${p.label}`,
          group: "Pages & Tools",
          label: p.label,
          meta: p.meta,
          icon: p.icon,
          run: () => {
            close();
            goto(resolve(p.path) + (p.query ?? ""));
          },
        });
      }
    }
    for (const a of actions) {
      if (
        a.label.toLowerCase().includes(q) ||
        (a.meta?.toLowerCase().includes(q) ?? false)
      ) {
        out.push(a);
      }
    }

    // 2. Pokémon (exact/prefix first, up to 6)
    const pokeMatches = pokemonList
      .filter(
        (p) =>
          p.name.includes(qSlug) ||
          p.name.replace(/-/g, " ").includes(q) ||
          String(p.id) === q,
      )
      .sort((a, b) => {
        const ae = a.name === qSlug ? 0 : a.name.startsWith(qSlug) ? 1 : 2;
        const be = b.name === qSlug ? 0 : b.name.startsWith(qSlug) ? 1 : 2;
        return ae - be || a.id - b.id;
      })
      .slice(0, 6);
    for (const p of pokeMatches) {
      out.push({
        id: `poke:${p.name}`,
        group: "Pokémon",
        label: formatName(p.name),
        meta: `#${p.id} · ⇧↵ inspect`,
        pokemonId: p.id,
        run: () => {
          close();
          goto(resolve(`pokemon/${p.name}`));
        },
        inspect: () => {
          close();
          quickInspector.open(p.name);
        },
      });
    }

    // 3. Moves (up to 4)
    const moveMatches = moveList
      .filter(
        (m) => m.name.includes(qSlug) || m.name.replace(/-/g, " ").includes(q),
      )
      .slice(0, 4);
    for (const m of moveMatches) {
      out.push({
        id: `move:${m.name}`,
        group: "Moves",
        label: formatName(m.name),
        meta: "Moves, Abilities & Items",
        icon: "move",
        run: () => {
          close();
          goto(
            `${resolve("/reference")}?tab=moves&q=${encodeURIComponent(m.name)}`,
          );
        },
      });
    }

    // 4. Abilities (up to 4)
    const abMatches = abilityList
      .filter(
        (a) => a.name.includes(qSlug) || a.name.replace(/-/g, " ").includes(q),
      )
      .slice(0, 4);
    for (const a of abMatches) {
      out.push({
        id: `ab:${a.name}`,
        group: "Abilities",
        label: formatName(a.name),
        meta: "Moves, Abilities & Items",
        icon: "ability",
        run: () => {
          close();
          goto(
            `${resolve("/reference")}?tab=abilities&q=${encodeURIComponent(a.name)}`,
          );
        },
      });
    }

    // 5. Items (up to 4)
    const itemMatches = itemList
      .filter(
        (it) =>
          it.name.includes(qSlug) || it.name.replace(/-/g, " ").includes(q),
      )
      .slice(0, 4);
    for (const it of itemMatches) {
      out.push({
        id: `item:${it.name}`,
        group: "Items",
        label: formatName(it.name),
        meta: "Moves, Abilities & Items",
        icon: "item",
        run: () => {
          close();
          goto(
            `${resolve("/reference")}?tab=items&q=${encodeURIComponent(it.name)}`,
          );
        },
      });
    }

    return out;
  });

  $effect(() => {
    if (activeIndex >= results.length) activeIndex = 0;
  });

  $effect(() => {
    if (!open || results.length === 0) return;
    listEl
      ?.querySelector<HTMLElement>(`[data-palette-idx="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  });

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (results.length > 0) activeIndex = (activeIndex + 1) % results.length;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0)
        activeIndex = (activeIndex - 1 + results.length) % results.length;
    } else if (e.key === "Enter") {
      if (e.isComposing || e.keyCode === 229) return;
      const entry = results[activeIndex];
      if (entry) {
        e.preventDefault();
        if (e.shiftKey && entry.inspect) entry.inspect();
        else entry.run();
      }
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  aria-label="Quick command palette"
  data-modal="palette"
  onclose={() => {
    if (open) open = false;
  }}
  {...stylex.attrs(styles.dialog)}
>
  {#if open}
    <div {...stylex.attrs(styles.shell)}>
      <div {...stylex.attrs(styles.inputRow)}>
        <span {...stylex.attrs(styles.searchIcon)}>
          <Icon name="search" size="sm" />
        </span>
        <!-- svelte-ignore a11y_autofocus -->
        <input
          bind:this={inputEl}
          bind:value={query}
          onkeydown={onKeydown}
          type="search"
          autofocus
          placeholder="Search Pokémon, moves, abilities, items, tools, or actions..."
          aria-label="Search commands and dexes"
          {...stylex.attrs(styles.input)}
        />
        <button
          type="button"
          onclick={close}
          aria-label="Close palette"
          {...stylex.attrs(styles.closeBtn)}
        >
          <Icon name="close" size="sm" />
        </button>
      </div>

      <div bind:this={listEl} {...stylex.attrs(styles.list)} role="listbox">
        {#if results.length === 0}
          <div {...stylex.attrs(styles.empty)}>No matches for "{query}".</div>
        {:else}
          {#each results as entry, i (entry.id)}
            {#if i === 0 || results[i - 1].group !== entry.group}
              <div {...stylex.attrs(styles.groupLabel)}>{entry.group}</div>
            {/if}
            <button
              type="button"
              role="option"
              data-palette-idx={i}
              aria-selected={i === activeIndex}
              onmouseenter={() => (activeIndex = i)}
              onclick={(e) => {
                if (e.shiftKey && entry.inspect) entry.inspect();
                else entry.run();
              }}
              {...stylex.attrs(
                styles.item,
                i === activeIndex && styles.itemActive,
              )}
            >
              {#if entry.pokemonId}
                <PokemonImage
                  src={spriteUrl(entry.pokemonId)}
                  id={entry.pokemonId}
                  alt=""
                  fetchpriority="low"
                  sx={styles.itemSprite}
                />
              {:else if entry.icon}
                <span {...stylex.attrs(styles.itemIconBox)}>
                  <Icon name={entry.icon} size="xs" />
                </span>
              {/if}
              <span {...stylex.attrs(styles.itemTitle)}>{entry.label}</span>
              {#if entry.meta}
                <span {...stylex.attrs(styles.itemMeta)}>{entry.meta}</span>
              {/if}
            </button>
          {/each}
        {/if}
      </div>

      {#if statusMsg}
        <div
          role="status"
          aria-live="polite"
          {...stylex.attrs(
            styles.statusBanner,
            statusErr && styles.statusError,
          )}
        >
          {statusMsg}
        </div>
      {/if}

      <div {...stylex.attrs(styles.footer)}>
        <span>
          <kbd {...stylex.attrs(shared.kbd)}>↑↓</kbd> navigate ·
          <kbd {...stylex.attrs(shared.kbd)}>↵</kbd> open ·
          <kbd {...stylex.attrs(shared.kbd)}>⇧↵</kbd> inspect ·
          <kbd {...stylex.attrs(shared.kbd)}>Esc</kbd> close
        </span>
        <span>Try "a vs b" · types · moves · backup</span>
      </div>

      <input
        bind:this={fileInput}
        type="file"
        accept="application/json,.json"
        onchange={handleImportFile}
        {...stylex.attrs(styles.hiddenFile)}
      />
    </div>
  {/if}
</dialog>
