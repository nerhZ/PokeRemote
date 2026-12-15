/** Restrict a number to the [min, max] range. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Text color that flips between dark and light for legibility on `color`,
 * toned toward it so it reads softer than pure black/white.
 */
export function contrastText(color: string): string {
  return `color-mix(in srgb, contrast-color(${color}) 80%, ${color})`;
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
  onSelect(keys[nextIdx]);
  const list = e.currentTarget as HTMLElement | null;
  queueMicrotask(() => {
    list?.querySelectorAll<HTMLElement>('[role="tab"]')[nextIdx]?.focus();
  });
}
