/** Restrict a number to the [min, max] range. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

let contrastColorSupported: boolean | null = null;

function supportsContrastColor(): boolean {
  if (contrastColorSupported === null) {
    contrastColorSupported =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("color", "contrast-color(red)");
  }
  return contrastColorSupported;
}

/** WCAG relative luminance for a 3/6-digit hex color (0 = black, 1 = white). */
function hexLuminance(color: string): number {
  const raw = color.trim().replace(/^#/, "");
  const hex =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  if (!/^[0-9a-f]{6}$/i.test(hex)) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Text color that flips between dark and light for legibility on `color`,
 * toned toward it so it reads softer than pure black/white. Falls back to
 * plain dark/white text where `contrast-color()` is unsupported.
 */
export function contrastText(color: string): string {
  if (!supportsContrastColor()) {
    // Pick whichever pure black/white has the higher contrast ratio. This
    // maximises legibility for all chip fills, including mid-luminance
    // indigo/violet generation colors.
    const bg = hexLuminance(color);
    const whiteContrast = 1.05 / (bg + 0.05);
    const blackContrast = (bg + 0.05) / 0.05;
    return blackContrast >= whiteContrast ? "#000000" : "#ffffff";
  }
  // Pure contrast-color() picks black or white at maximum contrast; toning it
  // toward the fill pushed small badge text under AA on mid-dark type colours.
  return `contrast-color(${color})`;
}

export type CopyStatus = "idle" | "copied" | "failed";

/** Write `text` to the clipboard; returns false when unavailable or denied. */
async function copyText(text: string): Promise<boolean> {
  if (!navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Copy `text` and flash `"copied"` or `"failed"` on `set` before resetting to `"idle"`. */
export async function flashCopy(
  text: string,
  set: (status: CopyStatus) => void,
  ms = 2000,
): Promise<void> {
  set((await copyText(text)) ? "copied" : "failed");
  setTimeout(() => set("idle"), ms);
}

/** True on Apple platforms where the command key is the conventional modifier. */
function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform = (
    navigator as Navigator & { userAgentData?: { platform?: string } }
  ).userAgentData?.platform;
  return /mac|iphone|ipad|ipod/i.test(
    `${platform ?? ""} ${navigator.platform}`,
  );
}

/** The visual label for the primary shortcut modifier, e.g. "⌘" or "Ctrl". */
export function modKeyLabel(): string {
  return isApplePlatform() ? "⌘" : "Ctrl";
}

/**
 * ArrowLeft / ArrowRight / Home / End keyboard navigation for a `role="tablist"`,
 * moving both selection and focus to the next `[role="tab"]`.
 */
export function tabListKeydown<T extends string>(
  e: KeyboardEvent,
  keys: readonly T[],
  current: T,
  onSelect: (next: T) => void,
): void {
  if (keys.length === 0) return;
  const idx = keys.indexOf(current);
  let nextIdx = -1;
  if (e.key === "ArrowRight") nextIdx = (idx + 1) % keys.length;
  else if (e.key === "ArrowLeft")
    nextIdx = (idx - 1 + keys.length) % keys.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = keys.length - 1;
  if (nextIdx < 0) return;
  e.preventDefault();
  // Window-level shortcuts (e.g. species arrows on the detail page) must not
  // also react to the same key press that moved focus between tabs.
  e.stopPropagation();
  onSelect(keys[nextIdx]);
  const list = e.currentTarget as HTMLElement | null;
  queueMicrotask(() => {
    list?.querySelectorAll<HTMLElement>('[role="tab"]')[nextIdx]?.focus();
  });
}
