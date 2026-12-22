<script lang="ts">
  import {
    goto,
    afterNavigate,
    beforeNavigate,
    onNavigate,
  } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { page, navigating } from "$app/state";
  import { onMount } from "svelte";
  import { modKeyLabel } from "#lib/utils.js";
  import {
    clearPokemonTransition,
    isPokemonTransitionArmed,
    waitForPokemonTransitionReady,
  } from "#lib/view-transition.js";
  import {
    applyTheme,
    getRailCollapsed,
    getTheme,
    setRailCollapsed,
    subscribeThemeChanges,
    toggleThemePreference,
    type ThemeMode,
  } from "#lib/storage.js";
  import { isActive, gotoRandomPokemon } from "#lib/navigation.js";
  import { quickInspector } from "#lib/inspector.svelte.js";
  import { teamDock } from "#lib/team-dock.svelte.js";
  import { dismissAppLoader } from "#lib/loader.js";
  import LoadingBar from "#lib/components/LoadingBar.svelte";
  import Pokeball from "#lib/components/Pokeball.svelte";
  import SpriteToggle from "#lib/components/SpriteToggle.svelte";
  import Icon, { type IconName } from "#lib/components/Icon.svelte";
  import CommandPalette from "#lib/components/CommandPalette.svelte";
  import QuickInspector from "#lib/components/QuickInspector.svelte";
  import ShortcutsDialog from "#lib/components/ShortcutsDialog.svelte";
  import TeamDock from "#lib/components/TeamDock.svelte";
  import ToastHost from "#lib/components/ToastHost.svelte";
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
  let shortcutsOpen = $state(false);
  let railCollapsed = $state(false);
  let theme = $state<ThemeMode>("dark");
  let showTop = $state(false);
  let mobileMenu = $state<HTMLElement | null>(null);
  let headerEl = $state<HTMLElement | null>(null);
  let topSentinel = $state<HTMLElement | null>(null);
  let mainEl = $state<HTMLElement | null>(null);
  let topBtn = $state<HTMLButtonElement | null>(null);
  let modKey = $state("Ctrl");
  let headerSearch = $state("");
  let headerSearchEl = $state<HTMLInputElement | null>(null);
  let lastHeaderQ = "";
  let homeSearchTimer: ReturnType<typeof setTimeout> | null = null;

  const pathname = $derived(page.url.pathname);
  const isHome = $derived(pathname === resolve("/"));
  // The floating back-to-top button hides on phones while the expanded tray
  // occupies the bottom of the viewport (tray is hidden on Team Builder).
  const mobileTrayExpanded = $derived(
    pathname !== resolve("/team-builder") &&
      teamDock.members.length > 0 &&
      !teamDock.collapsed,
  );
  const themeActionLabel = $derived(
    theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
  );

  function clearHomeSearchTimer() {
    if (homeSearchTimer) {
      clearTimeout(homeSearchTimer);
      homeSearchTimer = null;
    }
  }

  $effect(() => {
    const q = page.url.searchParams.get("q") ?? "";
    if (q !== lastHeaderQ) {
      lastHeaderQ = q;
      headerSearch = q;
    }
  });

  // Cancel a pending search navigation only when the route path actually
  // changes - query-only updates on the Pokédex must not drop a pending search.
  $effect(() => {
    if (pathname) clearHomeSearchTimer();
  });

  function onHeaderSearchInput(value: string) {
    headerSearch = value;
    clearHomeSearchTimer();
    const trimmed = value.trim();
    // Filter the grid on the same frame as typing. Only the URL sync below is
    // debounced, so desktop search feels as immediate as the mobile input.
    if (window.location.pathname === resolve("/")) {
      window.dispatchEvent(
        new CustomEvent("pokeremote:global-search", { detail: trimmed }),
      );
    }
    homeSearchTimer = setTimeout(async () => {
      homeSearchTimer = null;
      if (window.location.pathname !== resolve("/")) return;
      // Merge onto an in-flight query navigation (e.g. a filter chip clicked
      // during the debounce) instead of the stale address bar - but only when
      // that pending navigation targets the Pokédex route, never a nav away.
      const pendingSearch =
        navigating?.to?.url.pathname === resolve("/")
          ? navigating.to.url.search
          : null;
      const params = new URLSearchParams(
        pendingSearch ?? window.location.search,
      );
      if (trimmed) params.set("q", trimmed);
      else params.delete("q");
      const qs = params.toString();
      lastHeaderQ = trimmed;
      if (!trimmed) {
        // Clearing the search must not let afterNavigate restore the previous
        // saved `?q=` page state.
        try {
          localStorage.removeItem(`pageState:${page.url.pathname}`);
        } catch {}
      }
      const restoreFocus = document.activeElement === headerSearchEl;
      // A regular replace navigation keeps page.url, previousUrl, and
      // pageState persistence in sync with the visible query.
      await goto(`${resolve("/")}${qs ? `?${qs}` : ""}`, {
        replace: true,
        reset: false,
      });
      if (restoreFocus) headerSearchEl?.focus({ preventScroll: true });
      window.dispatchEvent(
        new CustomEvent("pokeremote:global-search", { detail: trimmed }),
      );
    }, 180);
  }

  function focusGlobalSearch() {
    const inputs = [
      ...document.querySelectorAll<HTMLInputElement>("[data-global-search]"),
    ];
    const visible = inputs.find((el) => el.offsetParent !== null);
    if (visible) visible.focus();
    else paletteOpen = true;
  }

  type NavHref =
    "/" | "/quiz" | "/team-builder" | "/matchup" | "/reference" | "/type-chart";

  const navSections: readonly {
    label: string;
    items: readonly { href: NavHref; label: string; icon: IconName }[];
  }[] = [
    {
      label: "Browse",
      items: [
        { href: "/", label: "Pokédex", icon: "dex" },
        { href: "/quiz", label: "Quiz", icon: "quiz" },
      ],
    },
    {
      label: "Tools",
      items: [
        { href: "/matchup", label: "Compare & Calc", icon: "compare" },
        { href: "/team-builder", label: "Team Builder", icon: "team" },
        { href: "/type-chart", label: "Type Chart", icon: "grid" },
      ],
    },
    {
      label: "Reference",
      items: [
        { href: "/reference", label: "Moves, Abilities & Items", icon: "book" },
      ],
    },
  ];

  function toggleTheme() {
    theme = toggleThemePreference();
  }

  onMount(() => {
    setTimeout(dismissAppLoader, 300);

    modKey = modKeyLabel();
    railCollapsed = getRailCollapsed();
    theme = getTheme();
    applyTheme();
    const stopThemeSync = subscribeThemeChanges((t) => (theme = t));

    // Fallback for browsers without CSS scroll-state containers: hide the
    // header while scrolling down and show it again on scroll up.
    let lastScrollY = window.scrollY;
    function onScrollFallback() {
      if (CSS.supports("container-type", "scroll-state")) return;
      const y = Math.max(
        0,
        Math.min(
          window.scrollY,
          document.documentElement.scrollHeight - window.innerHeight,
        ),
      );
      if (y === lastScrollY) return;
      const hide = y > lastScrollY && y > 96;
      headerEl?.toggleAttribute("data-header-hidden", hide);
      // Mirrored on <html> so CSS can move sticky sub-bars with the header.
      document.documentElement.toggleAttribute("data-header-hidden", hide);
      lastScrollY = y;
    }
    if (!CSS.supports("container-type", "scroll-state")) {
      window.addEventListener("scroll", onScrollFallback, { passive: true });
    }

    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      // Modal dialogs and menus consume shortcuts; never navigate or stack
      // dialogs behind Quick Inspector, Shortcuts, mobile menu or a popover.
      const overlayOpen = !!document.querySelector(
        'dialog[data-modal][open], [popover]:popover-open:not([data-popover="tooltip"])',
      );
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        if (overlayOpen && !paletteOpen) return;
        e.preventDefault();
        paletteOpen = !paletteOpen;
        return;
      }

      if (paletteOpen || overlayOpen) return;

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
        focusGlobalSearch();
      }
      if (e.key === "r" || e.key === "R") {
        if (!e.metaKey && !e.ctrlKey && !e.altKey) {
          gotoRandomPokemon();
        }
      }
      if (e.key === "?") {
        e.preventDefault();
        shortcutsOpen = !shortcutsOpen;
      }
    }
    function onShiftInspect(e: MouseEvent) {
      if (!e.shiftKey || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey)
        return;
      const target = e.target as Element | null;
      const anchor = target?.closest<HTMLAnchorElement>("a[href]");
      if (!anchor || anchor.closest('[data-modal="drawer"]')) return;
      const url = new URL(anchor.href, window.location.origin);
      if (url.origin !== window.location.origin) return;
      const prefix = `${resolve("/")}pokemon/`;
      if (!url.pathname.startsWith(prefix)) return;
      const slug = decodeURIComponent(url.pathname.slice(prefix.length));
      if (!slug || slug.includes("/")) return;
      e.preventDefault();
      e.stopPropagation();
      quickInspector.open(slug);
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onShiftInspect, true);
    return () => {
      stopThemeSync();
      if (homeSearchTimer) clearTimeout(homeSearchTimer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onShiftInspect, true);
      window.removeEventListener("scroll", onScrollFallback);
      document.documentElement.removeAttribute("data-header-hidden");
    };
  });

  $effect(() => {
    const el = topSentinel;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      const nextShow = !entries[0].isIntersecting;
      if (!nextShow && topBtn && document.activeElement === topBtn) {
        mainEl?.focus({ preventScroll: true });
      }
      showTop = nextShow;
    });
    io.observe(el);
    return () => io.disconnect();
  });

  onNavigate((navigation) => {
    if (!document.startViewTransition) return;
    if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Only card -> detail navigations use a view transition. Ordinary route
    // changes navigate immediately with no root cross-fade.
    if (!isPokemonTransitionArmed()) return;
    return new Promise<void>((resolve) => {
      const transition = document.startViewTransition(async () => {
        resolve();
        await navigation.complete;
        // The detail page renders its artwork placeholder synchronously and
        // signals after a DOM tick. Never wait on its network requests here.
        await waitForPokemonTransitionReady();
      });
      const finishTransition = () => {
        clearPokemonTransition();
        window.dispatchEvent(new Event("pokeremote:vt-finished"));
      };
      // Aborted navigations reject `finished`; handle both outcomes without
      // leaking an unhandled rejection.
      transition.finished.then(finishTransition, finishTransition);
    });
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

  afterNavigate(({ to, shallow, type }) => {
    if (shallow) return;
    if (mobileMenu?.matches(":popover-open")) mobileMenu.hidePopover();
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

    if (
      !to.url.search &&
      type !== "popstate" &&
      pathname !== resolve("/team-builder")
    ) {
      const saved = localStorage.getItem(`pageState:${pathname}`);
      if (saved) {
        goto(`${pathname}${saved}`, { replace: true });
      }
    }
  });
</script>

<svelte:head>
  {#if import.meta.env.DEV}
    <link rel="stylesheet" href="/virtual:stylex.css" />
  {/if}
</svelte:head>

<div {...stylex.attrs(styles.shell)}>
  <a href="#main-content" data-skip-link>Skip to main content</a>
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
      type="button"
      onclick={toggleTheme}
      {...stylex.attrs(shared.navLink, styles.iconLink, styles.cursorPointer)}
      aria-label={themeActionLabel}
      title={showTitle ? themeActionLabel : undefined}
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
        onclick={() => {
          railCollapsed = !railCollapsed;
          setRailCollapsed(railCollapsed);
        }}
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
              aria-current={isActive(href) ? "page" : undefined}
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
    <div
      bind:this={topSentinel}
      aria-hidden="true"
      {...stylex.attrs(styles.scrollSentinel)}
    ></div>
    <header
      bind:this={headerEl}
      data-app-header
      {...stylex.attrs(styles.header)}
    >
      <div {...stylex.attrs(styles.topBar)}>
        <div {...stylex.attrs(styles.mobileBrand)}>
          <a href={resolve("/")} {...stylex.attrs(styles.brand)}>
            <Pokeball sx={styles.pokeball} />
            <span>PokéRemote</span>
          </a>
        </div>

        <div {...stylex.attrs(styles.desktopActions)}>
          {#if isHome}
            <div {...stylex.attrs(styles.globalSearchWrap)}>
              <span {...stylex.attrs(styles.globalSearchIcon)}>
                <Icon name="search" size="sm" />
              </span>
              <input
                bind:this={headerSearchEl}
                data-global-search
                type="search"
                value={headerSearch}
                oninput={(e) => onHeaderSearchInput(e.currentTarget.value)}
                placeholder="Search Pokémon by name, form, or #..."
                aria-label="Search Pokémon by name or number"
                {...stylex.attrs(styles.globalSearchInput)}
              />
              <kbd {...stylex.attrs(shared.kbd, styles.globalSearchKbd)}>/</kbd>
            </div>
          {:else}
            <button
              type="button"
              onclick={() => (paletteOpen = true)}
              {...stylex.attrs(styles.cmdBtn)}
              aria-label="Search Pokémon, moves, abilities, items and tools"
              title={`Search or jump to anything (${modKey}+K)`}
            >
              <Icon name="search" size="sm" />
              <span {...stylex.attrs(styles.cmdText)}
                >Search Pokémon, moves, items, or tools…</span
              >
              <kbd {...stylex.attrs(shared.kbd)}>{modKey} K</kbd>
            </button>
          {/if}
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
            type="button"
            popovertarget="mobile-nav-menu"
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

      <nav
        id="mobile-nav-menu"
        bind:this={mobileMenu}
        popover="auto"
        data-popover="mobile-menu"
        aria-label="Mobile navigation"
        ontoggle={(e) => (mobileOpen = e.newState === "open")}
        {...stylex.attrs(styles.mobileMenu)}
      >
        <div {...stylex.attrs(styles.mobileMenuInner)}>
          {#each navSections as section}
            <p {...stylex.attrs(styles.menuLabel)}>{section.label}</p>
            {#each section.items as item}
              {@const href = resolve(item.href)}
              <a
                {href}
                aria-current={isActive(href) ? "page" : undefined}
                onclick={() => mobileMenu?.hidePopover()}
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

          <SpriteToggle mobile onclick={() => mobileMenu?.hidePopover()} />

          <p {...stylex.attrs(styles.shortcuts)}>
            <kbd {...stylex.attrs(shared.kbd)}>/</kbd> search ·
            <kbd {...stylex.attrs(shared.kbd)}>{modKey} K</kbd> search &amp;
            jump ·
            <kbd {...stylex.attrs(shared.kbd)}>R</kbd> random ·
            <kbd {...stylex.attrs(shared.kbd)}>?</kbd> shortcuts
          </p>
        </div>
      </nav>
    </header>

    <main
      id="main-content"
      bind:this={mainEl}
      tabindex="-1"
      {...stylex.attrs(styles.main)}
    >
      <LoadingBar />
      {@render children()}
    </main>

    {#if showTop}
      <button
        bind:this={topBtn}
        type="button"
        onclick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        {...stylex.attrs(
          styles.toTop,
          mobileTrayExpanded && styles.toTopTrayOpen,
        )}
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
        Data from <a
          href="https://pokeapi.co/"
          target="_blank"
          rel="noopener noreferrer">PokeAPI</a
        >
        · Pokémon and Pokémon character names are trademarks of Nintendo ·
        <button
          type="button"
          onclick={() => (shortcutsOpen = true)}
          {...stylex.attrs(styles.footerAction)}
        >
          Shortcuts
        </button>
      </p>
    </footer>
  </div>

  <TeamDock {railCollapsed} />
  <ToastHost {railCollapsed} />
  <QuickInspector
    name={quickInspector.name}
    onClose={() => quickInspector.close()}
  />
  <ShortcutsDialog bind:open={shortcutsOpen} />
  <CommandPalette
    bind:open={paletteOpen}
    onToggleTheme={toggleTheme}
    onShowShortcuts={() => (shortcutsOpen = true)}
  />
</div>
