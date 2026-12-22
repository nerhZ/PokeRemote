<script lang="ts">
  import { onMount } from "svelte";
  import {
    getSpeciesIds,
    getPokemonDetail,
    getAutocompleteList,
  } from "#lib/api.js";
  import {
    ALL_TYPES,
    GEN_RANGES,
    TYPE_CHART,
    artworkUrl,
    formatName,
    generationShortLabel,
    multiplierLabel,
    statTotal,
    type PokemonDetail,
  } from "#lib/pokemon-types.js";
  import {
    getQuizStats,
    saveQuizStats,
    getDailyQuizState,
    saveDailyQuizState,
    type DailyQuizState,
  } from "#lib/storage.js";
  import { flashCopy, tabListKeydown, type CopyStatus } from "#lib/utils.js";
  import PokemonSearch from "#lib/components/PokemonSearch.svelte";
  import PokemonImage from "#lib/components/PokemonImage.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import EmptyState from "#lib/components/EmptyState.svelte";
  import TypeBadge from "#lib/components/TypeBadge.svelte";
  import Icon from "#lib/components/Icon.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { dynamic } from "../../lib/styles/dynamic.stylex";
  import { styles } from "./styles";

  type Difficulty = "easy" | "normal" | "hard";
  type QuizMode =
    "silhouette" | "cry" | "dex" | "higher-lower" | "matchup" | "daily";

  type RoundAnswer = {
    key: string;
    pokemon: { name: string; id: number } | null;
    label: string;
    correct: boolean;
  };

  const ROUND_LENGTH = 10;

  const MODES: { id: QuizMode; label: string }[] = [
    { id: "silhouette", label: "Silhouette" },
    { id: "cry", label: "Cry Audio" },
    { id: "dex", label: "Dex Entry" },
    { id: "higher-lower", label: "Higher / Lower" },
    { id: "matchup", label: "Type Matchup" },
    { id: "daily", label: "Daily 5" },
  ];

  const MATCHUP_CHOICES = [
    { value: 0, label: "0×", key: "1" },
    { value: 0.25, label: "¼×", key: "2" },
    { value: 0.5, label: "½×", key: "3" },
    { value: 1, label: "1×", key: "4" },
    { value: 2, label: "2×", key: "5" },
    { value: 4, label: "4×", key: "6" },
  ] as const;

  const HL_STATS: {
    key: "total" | "attack" | "speed" | "hp";
    label: string;
  }[] = [
    { key: "total", label: "Base Stat Total" },
    { key: "attack", label: "Base Attack" },
    { key: "speed", label: "Base Speed" },
    { key: "hp", label: "Base HP" },
  ];

  let mode = $state<QuizMode>("silhouette");
  let genFilter = $state("");
  let catalog = $state<{ name: string; id: number }[]>([]);
  let speciesIds = $state<number[]>([]);
  let target = $state<{ name: string; id: number } | null>(null);
  let guess = $state("");
  let revealed = $state(false);
  let streak = $state(0);
  let hint = $state("");
  let loading = $state(true);
  let roundLoading = $state(false);
  let error = $state(false);
  let roundError = $state("");
  let difficulty = $state<Difficulty>("normal");
  let stats = $state(getQuizStats());
  let letterHint = $state(false);
  let typeHint = $state(false);
  let targetDetail = $state<PokemonDetail | null>(null);
  let challengerDetail = $state<PokemonDetail | null>(null);
  let hlStat = $state(HL_STATS[0]);
  let hlOutcome = $state<"correct" | "wrong" | null>(null);
  let matchupAtk = $state("fire");
  let matchupDef = $state<string[]>(["grass"]);
  let matchupGuess = $state<number | null>(null);
  let matchupOutcome = $state<"correct" | "wrong" | null>(null);
  let hintLoading = $state(false);
  let hintGen = 0;
  let roundGen = 0;
  let hintTimer: ReturnType<typeof setTimeout> | null = null;
  let panelRef: HTMLElement | undefined = $state();
  let modeTabsRef: HTMLDivElement | undefined = $state();
  let roundRecords = $state<RoundAnswer[]>([]);
  let recapRequested = $state(false);

  let matchupExpected = $derived(
    matchupDef.reduce((acc, d) => acc * (TYPE_CHART[matchupAtk]?.[d] ?? 1), 1),
  );

  // Daily 5 state
  const todayStr = new Date().toISOString().slice(0, 10);
  let dailyState = $state<DailyQuizState>(getDailyQuizState(todayStr));
  let dailyTargets = $state<{ name: string; id: number }[]>([]);
  let dailyCopyStatus = $state<CopyStatus>("idle");

  let roundDone = $derived(
    mode === "daily"
      ? dailyState.completed
      : roundRecords.length >= ROUND_LENGTH,
  );
  // The final answer's reveal stays on screen until the player asks for the
  // recap (or the completed Daily is opened again).
  let showRecap = $derived(recapRequested && roundDone);

  let dailyRecap = $derived<RoundAnswer[]>(
    dailyState.results.map((res, i) => {
      const t = dailyTargets[i];
      return {
        key: `daily-${i}-${t?.id ?? "unknown"}`,
        pokemon: t ?? null,
        label: t ? formatName(t.name) : `Pokémon #${i + 1}`,
        correct: res === "correct",
      };
    }),
  );

  let recapAnswers = $derived(mode === "daily" ? dailyRecap : roundRecords);
  let recapCorrect = $derived(recapAnswers.filter((a) => a.correct).length);
  let recapTotal = $derived(
    mode === "daily" ? 5 : Math.max(roundRecords.length, ROUND_LENGTH),
  );
  let recapMissed = $derived(recapAnswers.filter((a) => !a.correct));

  // Keep the selected mode tab visible in the horizontally scrollable tab row.
  $effect(() => {
    const container = modeTabsRef;
    if (!container) return;
    const active = container.querySelector<HTMLElement>(
      `[data-mode="${mode}"]`,
    );
    if (!active || container.scrollWidth <= container.clientWidth + 1) return;
    const reduce = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // Scroll only the tab row (never the page) to center the active tab.
    const activeRect = active.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const left =
      container.scrollLeft +
      (activeRect.left - containerRect.left) -
      (containerRect.width - activeRect.width) / 2;
    container.scrollTo({
      left: Math.max(0, left),
      behavior: reduce ? "auto" : "smooth",
    });
  });

  /** Deterministic PRNG seeded by YYYY-MM-DD so everyone gets the same Daily 5. */
  function dailyIds(ids: number[], dateStr: string): number[] {
    let seed = 0;
    for (let i = 0; i < dateStr.length; i++) {
      seed = (seed * 31 + dateStr.charCodeAt(i)) >>> 0;
    }
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const picked: number[] = [];
    const used = new Set<number>();
    while (picked.length < 5 && used.size < ids.length) {
      const id = ids[Math.floor(nextRand() * ids.length)];
      if (!used.has(id)) {
        used.add(id);
        picked.push(id);
      }
    }
    return picked;
  }

  function filteredPool(): number[] {
    let pool = speciesIds;
    if (genFilter) {
      const range = GEN_RANGES.find((g) => g.label === genFilter);
      if (range) pool = pool.filter((id) => id >= range.min && id <= range.max);
    } else if (difficulty === "easy") {
      pool = pool.filter((id) => id <= 386);
    }
    return pool.length > 0 ? pool : speciesIds;
  }

  function pickRandomEntry(excludeId?: number) {
    const pool = filteredPool();
    let id = pool[Math.floor(Math.random() * pool.length)];
    if (excludeId != null && pool.length > 1) {
      for (let i = 0; i < 6 && id === excludeId; i++) {
        id = pool[Math.floor(Math.random() * pool.length)];
      }
    }
    return catalog.find((c) => c.id === id) ?? null;
  }

  function focusGuessInput() {
    queueMicrotask(() => {
      const input = panelRef?.querySelector<HTMLInputElement>(
        "input[type='search']",
      );
      input?.focus();
    });
  }

  function hlStatValue(
    p: PokemonDetail,
    key: (typeof HL_STATS)[number]["key"],
  ) {
    if (key === "total") return statTotal(p.stats);
    return p.stats.find((s) => s.name === key)?.base_stat ?? 0;
  }

  function redactedFlavor(p: PokemonDetail | null): string {
    if (!p?.flavor_text) return "No Pokédex entry available.";
    const names = [p.species_name, p.name, formatName(p.species_name)];
    let text = p.flavor_text;
    for (const n of names) {
      if (!n) continue;
      const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      text = text.replace(new RegExp(escaped, "gi"), "████");
    }
    return text;
  }

  function playTargetCry() {
    const url = targetDetail?.cries;
    if (!url) return;
    const a = new Audio(url);
    a.volume = 0.45;
    a.play().catch(() => {});
  }

  async function newRound(autoFocus = false) {
    recapRequested = false;
    roundLoading = false;
    roundError = "";
    revealed = false;
    clearHint();
    guess = "";
    letterHint = false;
    typeHint = false;
    targetDetail = null;
    challengerDetail = null;
    hlOutcome = null;
    matchupGuess = null;
    matchupOutcome = null;
    hintLoading = false;
    hintGen++;
    const gen = ++roundGen;

    try {
      if (mode === "matchup") {
        const atk = ALL_TYPES[Math.floor(Math.random() * ALL_TYPES.length)];
        const isDual =
          difficulty === "hard"
            ? true
            : difficulty === "easy"
              ? false
              : Math.random() < 0.65;
        const d1 = ALL_TYPES[Math.floor(Math.random() * ALL_TYPES.length)];
        if (isDual) {
          let d2 = ALL_TYPES[Math.floor(Math.random() * ALL_TYPES.length)];
          while (d2 === d1) {
            d2 = ALL_TYPES[Math.floor(Math.random() * ALL_TYPES.length)];
          }
          matchupDef = [d1, d2];
        } else {
          matchupDef = [d1];
        }
        matchupAtk = atk;
        return;
      }

      if (mode === "daily") {
        if (dailyTargets.length === 0) {
          const ids = dailyIds(speciesIds, todayStr);
          dailyTargets = ids
            .map((id) => catalog.find((c) => c.id === id))
            .filter((x): x is { name: string; id: number } => !!x);
        }
        if (dailyState.completed) {
          target = dailyTargets[dailyTargets.length - 1] ?? null;
          revealed = true;
          return;
        }
        target = dailyTargets[dailyState.index] ?? dailyTargets[0] ?? null;
        if (autoFocus) focusGuessInput();
        return;
      }

      const entry = pickRandomEntry();
      if (!entry) throw new Error("no catalog entry");
      target = entry;

      if (mode === "cry" || mode === "dex") {
        roundLoading = true;
        const d = await getPokemonDetail(entry.name);
        if (gen !== roundGen) return;
        targetDetail = d;
        roundLoading = false;
        if (mode === "cry" && d.cries) playTargetCry();
        if (autoFocus) focusGuessInput();
        return;
      }

      if (mode === "higher-lower") {
        roundLoading = true;
        hlStat = HL_STATS[Math.floor(Math.random() * HL_STATS.length)];
        const second = pickRandomEntry(entry.id);
        if (!second) throw new Error("no second entry");
        const [d1, d2] = await Promise.all([
          getPokemonDetail(entry.name),
          getPokemonDetail(second.name),
        ]);
        if (gen !== roundGen) return;
        targetDetail = d1;
        challengerDetail = d2;
        roundLoading = false;
        return;
      }

      if (autoFocus) focusGuessInput();
    } catch {
      if (gen === roundGen) {
        roundLoading = false;
        roundError =
          "Couldn't load this round. Check your connection and try again.";
      }
    }
  }

  function clearHint() {
    if (hintTimer !== null) {
      clearTimeout(hintTimer);
      hintTimer = null;
    }
    hint = "";
  }

  function showTransientHint(message: string) {
    if (hintTimer !== null) clearTimeout(hintTimer);
    hint = message;
    hintTimer = setTimeout(() => {
      hint = "";
      hintTimer = null;
    }, 2500);
  }

  onMount(() => {
    (async () => {
      try {
        const [ac, ids] = await Promise.all([
          getAutocompleteList(),
          getSpeciesIds(),
        ]);
        catalog = ac.results;
        speciesIds = ids;
        loading = false;
        if (catalog.length === 0) error = true;
        else await newRound();
      } catch {
        loading = false;
        error = true;
      }
    })();

    function onKey(e: KeyboardEvent) {
      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (
        mode === "matchup" &&
        !revealed &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        tag !== "INPUT" &&
        tag !== "TEXTAREA" &&
        tag !== "SELECT" &&
        !targetEl?.isContentEditable &&
        e.key >= "1" &&
        e.key <= "6"
      ) {
        e.preventDefault();
        guessMatchup(MATCHUP_CHOICES[Number(e.key) - 1].value);
        return;
      }
      if (e.key === "Enter" && revealed && !showRecap) {
        if (e.isComposing || e.keyCode === 229) return;
        if (tag === "BUTTON") return;
        e.preventDefault();
        if (roundDone) finishRound();
        else newRound(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (hintTimer !== null) {
        clearTimeout(hintTimer);
        hintTimer = null;
      }
    };
  });

  function switchMode(next: QuizMode) {
    if (mode === next) return;
    mode = next;
    streak = 0;
    roundRecords = [];
    newRound();
    // A completed Daily opens straight to its saved recap.
    recapRequested = next === "daily" && dailyState.completed;
  }

  function changeDifficulty(d: string) {
    difficulty = d as Difficulty;
    roundRecords = [];
    newRound();
  }

  function changeGeneration() {
    roundRecords = [];
    newRound();
  }

  function finishRound() {
    if (roundDone) recapRequested = true;
  }

  function playAgain() {
    roundRecords = [];
    streak = 0;
    newRound(true);
  }

  async function revealType() {
    if (!target || typeHint || hintLoading) return;
    hintLoading = true;
    const gen = ++hintGen;
    try {
      const detail = targetDetail ?? (await getPokemonDetail(target.name));
      if (gen === hintGen) {
        targetDetail = detail;
        typeHint = true;
        clearHint();
      }
    } catch {
      if (gen === hintGen) {
        clearHint();
        hint = "Couldn't load type info. Try again.";
      }
    } finally {
      if (gen === hintGen) hintLoading = false;
    }
  }

  function buildAnswerRecord(correct: boolean): RoundAnswer | null {
    const idx = roundRecords.length;
    if (mode === "matchup") {
      return {
        key: `matchup-${idx}-${matchupAtk}-${matchupDef.join("-")}`,
        pokemon: null,
        label: `${formatName(matchupAtk)} → ${matchupDef.map(formatName).join(" / ")}`,
        correct,
      };
    }
    const entry =
      mode === "higher-lower" && challengerDetail
        ? { name: challengerDetail.name, id: challengerDetail.id }
        : target
          ? { name: target.name, id: target.id }
          : null;
    if (!entry) return null;
    return {
      key: `pokemon-${idx}-${entry.id}`,
      pokemon: entry,
      label: formatName(entry.name),
      correct,
    };
  }

  function recordResult(correct: boolean) {
    const record = buildAnswerRecord(correct);
    if (record) roundRecords = [...roundRecords, record];
    if (mode === "daily") {
      const nextResults: ("correct" | "wrong")[] = [
        ...dailyState.results,
        correct ? "correct" : "wrong",
      ];
      const nextIdx = dailyState.index + 1;
      dailyState = {
        date: todayStr,
        results: nextResults,
        index: nextIdx,
        completed: nextIdx >= 5,
      };
      saveDailyQuizState(dailyState);
    }
    if (correct) {
      streak += 1;
      stats = {
        ...stats,
        correct: stats.correct + 1,
        best: Math.max(stats.best, streak),
        rounds: stats.rounds + 1,
      };
    } else {
      streak = 0;
      stats = { ...stats, rounds: stats.rounds + 1 };
    }
    saveQuizStats(stats);
  }

  function onGuess(name: string) {
    if (!target || revealed) return;
    if (name.toLowerCase() === target.name.toLowerCase()) {
      clearHint();
      revealed = true;
      recordResult(true);
    } else if (mode === "daily") {
      clearHint();
      revealed = true;
      hint = `You guessed ${formatName(name)}.`;
      recordResult(false);
    } else {
      showTransientHint(`Not ${formatName(name)}. Try again!`);
    }
  }

  function guessHigherLower(pick: "higher" | "lower") {
    if (!targetDetail || !challengerDetail || revealed) return;
    const baseVal = hlStatValue(targetDetail, hlStat.key);
    const chalVal = hlStatValue(challengerDetail, hlStat.key);
    const correct = pick === "higher" ? chalVal >= baseVal : chalVal <= baseVal;
    clearHint();
    revealed = true;
    hlOutcome = correct ? "correct" : "wrong";
    recordResult(correct);
  }

  function guessMatchup(mult: number) {
    if (revealed || mode !== "matchup") return;
    matchupGuess = mult;
    const correct = mult === matchupExpected;
    clearHint();
    revealed = true;
    matchupOutcome = correct ? "correct" : "wrong";
    recordResult(correct);
  }

  function skip() {
    if (!target) return;
    clearHint();
    revealed = true;
    recordResult(false);
  }

  async function shareDaily() {
    const score = dailyState.results.filter((r) => r === "correct").length;
    const grid = dailyState.results
      .map((r) => (r === "correct" ? "🟩" : "🟥"))
      .join("");
    const text = `PokéRemote Daily ${todayStr} · ${score}/5\n${grid}`;
    await flashCopy(text, (s) => (dailyCopyStatus = s));
  }
</script>

<svelte:head>
  <title>Pokémon Quiz — PokéRemote</title>
</svelte:head>

<div {...stylex.attrs(shared.toolShell, styles.shell)}>
  <div {...stylex.attrs(shared.toolHero)}>
    <h1 {...stylex.attrs(shared.toolHeroTitle)}>Pokémon Quiz</h1>
    <p {...stylex.attrs(shared.toolHeroText)}>
      Test your Pokédex knowledge across silhouettes, cries, Pokédex entries,
      Higher/Lower stats, type matchups, and the Daily 5 challenge.
    </p>
  </div>

  {#if loading}
    <div {...stylex.attrs(styles.loadingWrap)}>
      <Pokeball spinning />
    </div>
  {:else if error}
    <EmptyState
      title="Couldn't load Pokémon"
      subtitle="Check your connection and try again."
      actionLabel="Try again"
      onaction={() => window.location.reload()}
    />
  {:else}
    <div bind:this={panelRef} {...stylex.attrs(shared.panel, styles.panel)}>
      <div>
        <!-- svelte-ignore a11y_interactive_supports_focus -->
        <div
          role="tablist"
          aria-label="Quiz mode"
          bind:this={modeTabsRef}
          data-scroll-fade="x"
          onkeydown={(e) =>
            tabListKeydown(
              e,
              MODES.map((m) => m.id),
              mode,
              switchMode,
            )}
          {...stylex.attrs(styles.modeTabs)}
        >
          {#each MODES as m}
            <button
              type="button"
              role="tab"
              data-mode={m.id}
              aria-selected={mode === m.id}
              tabindex={mode === m.id ? 0 : -1}
              onclick={() => switchMode(m.id)}
              {...stylex.attrs(
                styles.modeTab,
                mode === m.id && styles.modeTabActive,
              )}>{m.label}</button
            >
          {/each}
        </div>

        <div {...stylex.attrs(styles.controls)}>
          {#if mode !== "daily"}
            <div {...stylex.attrs(styles.roundSetup)}>
              <span {...stylex.attrs(styles.roundSetupTitle)}>Round setup</span>
              {#if mode !== "higher-lower"}
                <label {...stylex.attrs(styles.field)}>
                  <span {...stylex.attrs(styles.fieldLabel)}>Difficulty</span>
                  <select
                    data-branded
                    value={difficulty}
                    onchange={(e) => changeDifficulty(e.currentTarget.value)}
                    aria-label="Quiz difficulty"
                    {...stylex.attrs(
                      shared.nativeSelect,
                      styles.difficultySelect,
                    )}
                  >
                    {#if mode === "matchup"}
                      <option value="easy">Easy — Single types</option>
                      <option value="normal"
                        >Normal — Single & dual types</option
                      >
                      <option value="hard">Hard — Dual types only</option>
                    {:else}
                      <option value="easy">Easy — Gen I–III + hints</option>
                      <option value="normal"
                        >Normal — All species + hints</option
                      >
                      <option value="hard">Hard — All species, no hints</option>
                    {/if}
                  </select>
                </label>
              {/if}
              {#if mode !== "matchup"}
                <label {...stylex.attrs(styles.field)}>
                  <span {...stylex.attrs(styles.fieldLabel)}>Generation</span>
                  <select
                    data-branded
                    bind:value={genFilter}
                    onchange={changeGeneration}
                    aria-label="Filter quiz generation"
                    {...stylex.attrs(styles.genSelect)}
                  >
                    <option value="">All generations</option>
                    {#each GEN_RANGES as g}
                      <option value={g.label}
                        >Gen {generationShortLabel(g.label)}</option
                      >
                    {/each}
                  </select>
                </label>
              {/if}
            </div>
          {/if}
          <div {...stylex.attrs(styles.hud)}>
            <span {...stylex.attrs(styles.streak)}
              >Streak:
              <b {...stylex.attrs(styles.streakValue)}>{streak}</b></span
            >
            <span {...stylex.attrs(styles.best)}>Best: {stats.best}</span>
            {#if mode !== "daily"}
              <span {...stylex.attrs(styles.roundProgress)}>
                Question {Math.min(roundRecords.length + 1, ROUND_LENGTH)} of
                {ROUND_LENGTH}
              </span>
            {/if}
          </div>
        </div>

        {#if mode === "daily"}
          <div {...stylex.attrs(styles.dailyPips)}>
            {#each Array(5) as _, i}
              {@const res = dailyState.results[i]}
              <span
                {...stylex.attrs(
                  styles.dailyPip,
                  res === "correct"
                    ? styles.dailyPipCorrect
                    : res === "wrong"
                      ? styles.dailyPipWrong
                      : i === dailyState.index && !dailyState.completed
                        ? styles.dailyPipCurrent
                        : null,
                )}
              ></span>
            {/each}
          </div>
        {/if}
      </div>

      {#if roundLoading}
        <div {...stylex.attrs(styles.loadingWrap)}>
          <Pokeball spinning />
        </div>
      {:else if roundError}
        <div {...stylex.attrs(styles.roundError)} role="alert">
          <p {...stylex.attrs(styles.roundErrorText)}>{roundError}</p>
          <button
            type="button"
            onclick={() => newRound(true)}
            {...stylex.attrs(styles.nextButton)}>Try again</button
          >
        </div>
      {:else if showRecap}
        <div {...stylex.attrs(styles.recap)}>
          <h2 {...stylex.attrs(styles.recapTitle)}>
            {mode === "daily" ? "Daily 5 complete" : "Round complete"}
          </h2>
          <p {...stylex.attrs(styles.recapScore)}>
            Score:
            <strong {...stylex.attrs(styles.recapScoreValue)}
              >{recapCorrect} / {recapTotal}</strong
            >
          </p>
          {#if recapMissed.length === 0}
            <p {...stylex.attrs(styles.recapPerfect)}>
              {mode === "daily"
                ? "Perfect Daily 5 — every one correct!"
                : "Perfect round — no Pokémon missed!"}
            </p>
          {:else}
            <div {...stylex.attrs(styles.recapMissed)}>
              <h3 {...stylex.attrs(styles.recapSubtitle)}>
                Missed ({recapMissed.length})
              </h3>
              <ul {...stylex.attrs(styles.recapList)}>
                {#each recapMissed as item (item.key)}
                  <li {...stylex.attrs(styles.recapItem)}>
                    {#if item.pokemon}
                      <PokemonImage
                        src={artworkUrl(item.pokemon.id)}
                        id={item.pokemon.id}
                        alt={item.label}
                        sx={styles.recapSprite}
                      />
                      <span>{item.label}</span>
                    {:else}
                      <span {...stylex.attrs(styles.recapMatchupLabel)}
                        >{item.label}</span
                      >
                    {/if}
                  </li>
                {/each}
              </ul>
            </div>
          {/if}
          <div {...stylex.attrs(styles.recapActions)}>
            {#if mode === "daily"}
              <button
                type="button"
                onclick={shareDaily}
                {...stylex.attrs(styles.shareScoreBtn)}
              >
                <Icon
                  name={dailyCopyStatus === "copied" ? "check" : "link"}
                  size="xs"
                />
                <span
                  >{dailyCopyStatus === "copied"
                    ? "Copied score!"
                    : dailyCopyStatus === "failed"
                      ? "Copy failed"
                      : "Share score"}</span
                >
              </button>
            {/if}
            {#if mode !== "daily"}
              <button
                type="button"
                onclick={playAgain}
                {...stylex.attrs(styles.nextButton)}>Play again</button
              >
            {/if}
          </div>
          {#if mode === "daily"}
            <p {...stylex.attrs(styles.recapNote)}>
              Come back tomorrow for a new set of 5 Pokémon!
            </p>
            <span role="status" aria-live="polite" data-sr-only>
              {dailyCopyStatus === "copied"
                ? "Daily score copied to clipboard"
                : dailyCopyStatus === "failed"
                  ? "Could not copy daily score"
                  : ""}
            </span>
          {/if}
        </div>
      {:else if mode === "higher-lower" && targetDetail && challengerDetail}
        <p {...stylex.attrs(styles.prompt)}>
          Does <b>{formatName(challengerDetail.name)}</b> have a higher or lower
          <b>{hlStat.label}</b>?
        </p>
        <div {...stylex.attrs(styles.hlGrid)}>
          <div {...stylex.attrs(styles.hlCard)}>
            <img
              src={artworkUrl(targetDetail.id)}
              alt={formatName(targetDetail.name)}
              {...stylex.attrs(styles.hlImg)}
            />
            <div {...stylex.attrs(styles.hlName)}>
              {formatName(targetDetail.name)}
            </div>
            <div {...stylex.attrs(styles.hlStatVal)}>
              {hlStatValue(targetDetail, hlStat.key)}
            </div>
          </div>
          <div {...stylex.attrs(styles.hlCard)}>
            <img
              src={artworkUrl(challengerDetail.id)}
              alt={formatName(challengerDetail.name)}
              {...stylex.attrs(styles.hlImg)}
            />
            <div {...stylex.attrs(styles.hlName)}>
              {formatName(challengerDetail.name)}
            </div>
            <div {...stylex.attrs(styles.hlStatVal)}>
              {revealed ? hlStatValue(challengerDetail, hlStat.key) : "???"}
            </div>
          </div>
        </div>
        <div>
          {#if revealed}
            <p
              role="status"
              aria-live="polite"
              {...stylex.attrs(styles.prompt)}
            >
              {hlOutcome === "correct" ? "Correct!" : "Not quite!"}
            </p>
            <div {...stylex.attrs(styles.nextWrap)}>
              <button
                onclick={() => (roundDone ? finishRound() : newRound())}
                {...stylex.attrs(styles.nextButton)}
                >{roundDone ? "See recap (↵)" : "Next Round (↵)"}</button
              >
            </div>
          {:else}
            <div {...stylex.attrs(styles.hlButtons)}>
              <button
                type="button"
                onclick={() => guessHigherLower("higher")}
                {...stylex.attrs(styles.hlHigher)}>Higher ↑</button
              >
              <button
                type="button"
                onclick={() => guessHigherLower("lower")}
                {...stylex.attrs(styles.hlLower)}>Lower ↓</button
              >
            </div>
          {/if}
        </div>
      {:else if mode === "matchup"}
        <p {...stylex.attrs(styles.prompt)}>What is the type effectiveness?</p>
        <div {...stylex.attrs(styles.matchupStage)}>
          <div {...stylex.attrs(styles.matchupSide)}>
            <span {...stylex.attrs(styles.matchupSideLabel)}>Attacking</span>
            <TypeBadge
              type={matchupAtk}
              size="md"
              link={false}
              tooltip={false}
            />
          </div>
          <span {...stylex.attrs(styles.matchupArrow)} aria-hidden="true"
            >→</span
          >
          <div {...stylex.attrs(styles.matchupSide)}>
            <span {...stylex.attrs(styles.matchupSideLabel)}>Defending</span>
            <div {...stylex.attrs(styles.matchupDefRow)}>
              {#each matchupDef as d}
                <TypeBadge type={d} size="md" link={false} tooltip={false} />
              {/each}
            </div>
          </div>
        </div>

        <div {...stylex.attrs(styles.matchupChoices)}>
          {#each MATCHUP_CHOICES as c}
            {@const isExpected = revealed && c.value === matchupExpected}
            {@const isWrongPick =
              revealed &&
              c.value === matchupGuess &&
              c.value !== matchupExpected}
            <button
              type="button"
              disabled={revealed}
              onclick={() => guessMatchup(c.value)}
              {...stylex.attrs(
                styles.matchupBtn,
                isExpected && styles.matchupBtnCorrect,
                isWrongPick && styles.matchupBtnWrong,
              )}
            >
              <span>{c.label}</span>
              <kbd {...stylex.attrs(styles.matchupKey)}>{c.key}</kbd>
            </button>
          {/each}
        </div>

        {#if revealed}
          <p role="status" aria-live="polite" {...stylex.attrs(styles.prompt)}>
            {matchupOutcome === "correct"
              ? `Correct! ${multiplierLabel(matchupExpected)}`
              : `Not quite — it's ${multiplierLabel(matchupExpected)}`}
          </p>
          {#if matchupDef.length === 2}
            {@const m1 = TYPE_CHART[matchupAtk]?.[matchupDef[0]] ?? 1}
            {@const m2 = TYPE_CHART[matchupAtk]?.[matchupDef[1]] ?? 1}
            <p {...stylex.attrs(styles.matchupBreakdown)}>
              {formatName(matchupAtk)} vs {formatName(matchupDef[0])} ({multiplierLabel(
                m1,
              )}) × {formatName(matchupDef[1])} ({multiplierLabel(m2)}) = {multiplierLabel(
                matchupExpected,
              )}
            </p>
          {/if}
          <div {...stylex.attrs(styles.nextWrap)}>
            <button
              onclick={() => (roundDone ? finishRound() : newRound())}
              {...stylex.attrs(styles.nextButton)}
              >{roundDone ? "See recap (↵)" : "Next Round (↵)"}</button
            >
          </div>
        {/if}
      {:else if target}
        {#if mode === "cry" && !revealed}
          <div {...stylex.attrs(styles.cryStage)}>
            <button
              type="button"
              onclick={playTargetCry}
              {...stylex.attrs(styles.cryBtn)}
            >
              <Icon name="volume" size="md" />
              <span>Play Pokémon Cry</span>
            </button>
          </div>
        {:else if mode === "dex" && !revealed}
          <div {...stylex.attrs(styles.cryStage)}>
            <blockquote {...stylex.attrs(styles.dexQuoteBox)}>
              "{redactedFlavor(targetDetail)}"
            </blockquote>
          </div>
        {:else}
          <div {...stylex.attrs(styles.silhouetteWrap)}>
            <div {...stylex.attrs(styles.silhouetteBox)}>
              <img
                src={artworkUrl(target.id)}
                alt={revealed ? formatName(target.name) : "Silhouette"}
                {...stylex.attrs(
                  styles.silhouette,
                  revealed
                    ? null
                    : dynamic.filter("brightness(0) contrast(1.05)"),
                )}
              />
            </div>
          </div>
        {/if}

        <div>
          {#if revealed}
            <h2
              role="status"
              aria-live="polite"
              {...stylex.attrs(styles.answer)}
            >
              {formatName(target.name)}
            </h2>
            {#if hint}<p
                role="status"
                aria-live="polite"
                {...stylex.attrs(styles.hint)}
              >
                {hint}
              </p>{/if}
            <div {...stylex.attrs(styles.nextWrap)}>
              <button
                onclick={() => (roundDone ? finishRound() : newRound(true))}
                {...stylex.attrs(styles.nextButton)}
              >
                {roundDone
                  ? "See recap (↵)"
                  : mode === "daily"
                    ? "Next Daily Pokémon (↵)"
                    : "Next Pokémon (↵)"}
              </button>
            </div>
          {:else}
            <p {...stylex.attrs(styles.prompt)}>
              {mode === "cry"
                ? "Which Pokémon makes this cry?"
                : mode === "dex"
                  ? "Which Pokémon does this Pokédex entry describe?"
                  : mode === "daily"
                    ? `Daily Challenge · Round ${dailyState.index + 1} of 5`
                    : "Who's that Pokémon?"}
            </p>
            <div {...stylex.attrs(styles.searchWrap)}>
              <PokemonSearch
                bind:value={guess}
                options={catalog}
                onselect={onGuess}
                placeholder="Type your guess..."
              />
            </div>
            {#if hint}<p
                role="status"
                aria-live="polite"
                {...stylex.attrs(styles.hint)}
              >
                {hint}
              </p>{/if}
            {#if difficulty !== "hard" && mode !== "daily"}
              <div {...stylex.attrs(styles.hintRow)}>
                <button
                  onclick={() => (letterHint = true)}
                  disabled={letterHint}
                  {...stylex.attrs(styles.hintButton)}
                  >{letterHint
                    ? "Letter: " + formatName(target.name)[0]
                    : "Reveal letter"}</button
                >
                <button
                  onclick={revealType}
                  disabled={typeHint || hintLoading}
                  {...stylex.attrs(styles.hintButton)}
                >
                  {hintLoading
                    ? "…"
                    : typeHint
                      ? "Type revealed"
                      : "Reveal type"}
                </button>
              </div>
              {#if typeHint && targetDetail}
                <div {...stylex.attrs(styles.typeHintRow)}>
                  <span>Type:</span>
                  {#each targetDetail.types as t}
                    <TypeBadge type={t} size="xs" />
                  {/each}
                </div>
              {/if}
            {/if}
            <button onclick={skip} {...stylex.attrs(styles.skipButton)}
              >Skip</button
            >
          {/if}
        </div>
      {/if}

      <details {...stylex.attrs(styles.statsDetails)}>
        <summary {...stylex.attrs(styles.statsSummary)}>Stats</summary>
        <p {...stylex.attrs(styles.lifetime)}>
          Lifetime: {stats.correct} correct across {stats.rounds} rounds
        </p>
      </details>
    </div>
  {/if}
</div>
