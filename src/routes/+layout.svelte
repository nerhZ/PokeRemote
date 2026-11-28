<script lang="ts">
  import { goto, afterNavigate, beforeNavigate } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { onMount } from "svelte";
  import {
    applyTheme,
    getTheme,
    setTheme,
    type ThemeMode,
  } from "#lib/storage.js";
  import { isActive, gotoRandomPokemon } from "#lib/navigation.js";
  import { dismissAppLoader } from "#lib/loader.js";
  import { onDismiss } from "#lib/popup.js";
  import LoadingBar from "#lib/components/LoadingBar.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import SpriteToggle from "#lib/components/SpriteToggle.svelte";
  import Icon, { type IconName } from "#lib/components/Icon.svelte";
  import CommandPalette from "#lib/components/CommandPalette.svelte";
  import TeamDock from "#lib/components/TeamDock.svelte";
  import * as stylex from "@stylexjs/stylex";
  import { shared } from "#lib/styles/shared.stylex.js";
  import { styles } from "./layout.styles";
  import "../styles.css";

  if (import.meta.env.DEV) {
    $effect(() => {
      void import("virtual:stylex:runtime");
    });
  }

  let { children } = $props();
  let mobileOpen = $state(false);
  let paletteOpen = $state(false);
  let railCollapsed = $state(false);
  let theme = $state<ThemeMode>("dark");
  let showTop = $state(false);
  let mobileMenu = $state<HTMLElement | null>(null);
  let menuButton = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    if (!mobileOpen || !mobileMenu) return;

    return onDismiss(mobileMenu, () => (mobileOpen = false), {
      except: (target) =>
        menuButton != null &&
        target instanceof Node &&
        menuButton.contains(target),
    });
  });

  type NavHref =
    | "/"
    | "/quiz"
    | "/compare"
    | "/team-builder"
    | "/damage-calc"
    | "/rankings"
    | "/moves"
    | "/abilities"
    | "/items"
    | "/type-chart";

  const navSections: readonly {
    label: string;
    items: readonly { href: NavHref; label: string; icon: IconName }[];
  }[] = [
    {
      label: "Explore",
      items: [
        { href: "/", label: "Pokédex", icon: "dex" },
        { href: "/quiz", label: "Quiz", icon: "quiz" },
      ],
    },
    {
      label: "Workbench",
      items: [
        { href: "/team-builder", label: "Team Builder", icon: "team" },
        { href: "/damage-calc", label: "Damage Calc", icon: "sword" },
        { href: "/compare", label: "Compare", icon: "compare" },
        { href: "/rankings", label: "Stat Rankings", icon: "star" },
      ],
    },
    {
      label: "Database",
      items: [
        { href: "/moves", label: "Move Dex", icon: "move" },
        { href: "/abilities", label: "Ability Dex", icon: "ability" },
        { href: "/items", label: "Item Dex", icon: "item" },
        { href: "/type-chart", label: "Type Chart", icon: "grid" },
      ],
    },
  ];

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    theme = next;
    setTheme(next);
  }

  onMount(() => {
    setTimeout(dismissAppLoader, 300);

    theme = getTheme();
    applyTheme();

    function onScroll() {
      showTop = window.scrollY > 400;
    }
    window.addEventListener("scroll", onScroll, { passive: true });

    function onKey(e: KeyboardEvent) {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        paletteOpen = !paletteOpen;
        return;
      }

      if (paletteOpen) return;

      const tag = (e.target as HTMLElement)?.tagName;

      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement)?.isContentEditable
      )
        return;

      if (e.key === "/") {
        e.preventDefault();
        const homeSearch = document.querySelector<HTMLInputElement>(
          "main [data-global-search]",
        );
        if (homeSearch) homeSearch.focus();
        else paletteOpen = true;
      }
      if (e.key === "r" || e.key === "R") {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          gotoRandomPokemon();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  });

  beforeNavigate(({ from, to, shallow }) => {
    if (shallow) return;

    if (
      from?.route?.id &&
      !from.route.id.startsWith("/pokemon") &&
      to?.route?.id?.startsWith("/pokemon")
    ) {
      localStorage.setItem(
        "previousUrl",
        from.route.id + (from.url?.search ?? ""),
      );
    }
  });

  afterNavigate(({ to, shallow }) => {
    if (shallow) return;
    if (!to?.url) return;
    const pathname = to.url.pathname;
    if (to.url.search) {
      localStorage.setItem(`pageState:${pathname}`, to.url.search);
    }

    const stateKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("pageState:")) stateKeys.push(key);
    }
    if (stateKeys.length > 12) {
      let removed = 0;
      for (const key of stateKeys) {
        if (key === `pageState:${pathname}`) continue;
        localStorage.removeItem(key);
        if (++removed >= stateKeys.length - 12) break;
      }
    }

    if (!to.url.search) {
      const saved = localStorage.getItem(`pageState:${pathname}`);
      if (saved) {
        goto(`${pathname}${saved}`, { replace: true });
      }
    }
  });
</script>

<svelte:head>
  <title>PokéRemote — Modern Pokédex</title>
  {#if import.meta.env.DEV}
    <link rel="stylesheet" href="/virtual:stylex.css" />
  {/if}
</svelte:head>

<div {...stylex.attrs(styles.shell)}>
  {#snippet githubLink(showTitle: boolean)}
    <a
      href="https://github.com/nerhZ/PokeRemote"
      target="_blank"
      rel="noopener noreferrer"
      {...stylex.attrs(shared.navLink, styles.iconLink)}
      aria-label="GitHub"
      title={showTitle ? "GitHub" : undefined}
    >
      <svg viewBox="0 0 24 24" {...stylex.attrs(styles.icon)}>
        <path
          d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z"
        ></path>
      </svg>
    </a>
  {/snippet}

  {#snippet themeToggle(showTitle: boolean)}
    <button
      onclick={toggleTheme}
      {...stylex.attrs(shared.navLink, styles.iconLink, styles.cursorPointer)}
      aria-label="Toggle theme"
      title={showTitle ? "Toggle theme" : undefined}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} size="sm" />
    </button>
  {/snippet}

  <!-- Desktop Left Rail -->
  <aside
    aria-label="Primary navigation"
    {...stylex.attrs(styles.rail, railCollapsed && styles.railCollapsed)}
  >
    <div
      {...stylex.attrs(
        styles.railBrandRow,
        railCollapsed && styles.railBrandCollapsed,
      )}
    >
      {#if !railCollapsed}
        <a href={resolve("/")} {...stylex.attrs(styles.brand)}>
          <Pokeball sx={styles.pokeball} />
          <span {...stylex.attrs(styles.brandText)}>PokéRemote</span>
        </a>
      {/if}
      <button
        type="button"
        onclick={() => (railCollapsed = !railCollapsed)}
        aria-label={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={railCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        {...stylex.attrs(styles.collapseBtn)}
      >
        <Icon name="sidebar" size="sm" />
      </button>
    </div>

    <div {...stylex.attrs(styles.railBody)}>
      {#each navSections as section}
        <div {...stylex.attrs(styles.railSection)}>
          {#if !railCollapsed}
            <div {...stylex.attrs(styles.railSectionLabel)}>
              {section.label}
            </div>
          {/if}
          {#each section.items as item}
            {@const href = resolve(item.href)}
            <a
              {href}
              title={railCollapsed ? item.label : undefined}
              {...stylex.attrs(
                shared.navLink,
                styles.railLink,
                railCollapsed && styles.railLinkCentered,
                isActive(href) && shared.navLinkActive,
              )}
            >
              <Icon name={item.icon} size="sm" />
              {#if !railCollapsed}
                <span>{item.label}</span>
              {/if}
            </a>
          {/each}
        </div>
      {/each}
    </div>

    <div {...stylex.attrs(styles.railFooter)}>
      {#if !railCollapsed}
        <SpriteToggle />
      {/if}
      <div
        {...stylex.attrs(
          styles.railToolsRow,
          railCollapsed && styles.railToolsCollapsed,
        )}
      >
        {@render themeToggle(true)}
        {@render githubLink(true)}
        <button
          type="button"
          onclick={gotoRandomPokemon}
          title="Random Pokémon (R)"
          aria-label="Random Pokémon"
          {...stylex.attrs(
            shared.navLink,
            styles.iconLink,
            styles.cursorPointer,
          )}
        >
          <Icon name="shuffle" size="sm" />
        </button>
      </div>
    </div>
  </aside>

  <!-- Main Workspace Column -->
  <div {...stylex.attrs(styles.contentCol)}>
    <header {...stylex.attrs(styles.header)}>
      <div {...stylex.attrs(styles.topBar)}>
        <div {...stylex.attrs(styles.mobileBrand)}>
          <a href={resolve("/")} {...stylex.attrs(styles.brand)}>
            <Pokeball sx={styles.pokeball} />
            <span>PokéRemote</span>
          </a>
        </div>

        <div {...stylex.attrs(styles.desktopActions)}>
          <button
            type="button"
            onclick={() => (paletteOpen = true)}
            {...stylex.attrs(styles.cmdBtn)}
            aria-label="Open quick jump palette"
            title="Search Pokémon, moves, abilities, items & tools (Ctrl+K)"
          >
            <Icon name="search" size="xs" />
            <span {...stylex.attrs(styles.cmdText)}
              >Quick Jump — Pokémon, moves, abilities, items...</span
            >
            <kbd {...stylex.attrs(shared.kbd)}>⌘K</kbd>
          </button>
        </div>

        <div {...stylex.attrs(styles.mobileIcons)}>
          <button
            type="button"
            onclick={() => (paletteOpen = true)}
            {...stylex.attrs(
              shared.navLink,
              styles.iconLink,
              styles.cursorPointer,
            )}
            aria-label="Open quick jump palette"
          >
            <Icon name="search" size="sm" />
          </button>
          {@render themeToggle(false)}
          {@render githubLink(false)}
          <button
            bind:this={menuButton}
            onclick={() => (mobileOpen = !mobileOpen)}
            {...stylex.attrs(
              shared.navLink,
              styles.iconLink,
              styles.cursorPointer,
            )}
            aria-label="Menu"
            aria-expanded={mobileOpen}
          >
            <Icon name={mobileOpen ? "close" : "menu"} size="sm" />
          </button>
        </div>
      </div>

      {#if mobileOpen}
        <div bind:this={mobileMenu} {...stylex.attrs(styles.mobileMenu)}>
          {#each navSections as section}
            <p {...stylex.attrs(styles.menuLabel)}>{section.label}</p>
            {#each section.items as item}
              {@const href = resolve(item.href)}
              <a
                {href}
                onclick={() => (mobileOpen = false)}
                {...stylex.attrs(
                  shared.navLink,
                  isActive(href) && shared.navLinkActive,
                  styles.menuLinkBlock,
                  styles.menuLinkIndent,
                )}
              >
                <Icon name={item.icon} size="xs" />
                <span>{item.label}</span>
              </a>
            {/each}
          {/each}

          <SpriteToggle mobile onclick={() => (mobileOpen = false)} />

          <p {...stylex.attrs(styles.shortcuts)}>
            <kbd {...stylex.attrs(shared.kbd)}>/</kbd> search ·
            <kbd {...stylex.attrs(shared.kbd)}>⌘K</kbd> quick jump ·
            <kbd {...stylex.attrs(shared.kbd)}>R</kbd> random
          </p>
        </div>
      {/if}
    </header>

    <main {...stylex.attrs(styles.main)}>
      <LoadingBar />
      {@render children()}
    </main>

    {#if showTop}
      <button
        onclick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        {...stylex.attrs(styles.toTop)}
        aria-label="Back to top"
        title="Back to top"
      >
        <svg
          viewBox="0 0 24 24"
          {...stylex.attrs(styles.icon)}
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 19V5"></path>
          <path d="m5 12 7-7 7 7"></path>
        </svg>
      </button>
    {/if}

    <footer {...stylex.attrs(styles.footer)}>
      <p>
        Credit to PokeAPI · Pokémon and Pokémon character names are trademarks
        of Nintendo · <kbd {...stylex.attrs(shared.kbd)}>/</kbd> search ·
        <kbd {...stylex.attrs(shared.kbd)}>⌘K</kbd> quick jump ·
        <kbd {...stylex.attrs(shared.kbd)}>R</kbd> random ·
        <button
          type="button"
          onclick={() => (paletteOpen = true)}
          {...stylex.attrs(styles.footerAction)}
        >
          <Icon name="database" size="xs" />
          Backup / Restore
        </button>
      </p>
    </footer>
  </div>

  <TeamDock {railCollapsed} />
  <CommandPalette bind:open={paletteOpen} onToggleTheme={toggleTheme} />
</div>
