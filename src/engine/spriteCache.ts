// @Author: Jonathan Serna
// @Date:   2026-11-30 20:58:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:54:00

/**
 * Browser-safe asynchronous cache for modular 2.5D SVG sprites hosted in
 * Supabase Storage (parts-assets). Falls back gracefully to null while loading
 * or during SSR so Canvas renderers can draw procedural fallbacks seamlessly.
 */

import type { CreatureAppearance } from "@/domain/types";

interface CachedSpriteEntry {
  status: "loading" | "ready" | "error";
  image: HTMLImageElement;
  listeners: Set<() => void>;
}

const spriteCache = new Map<string, CachedSpriteEntry>();

/**
 * Retrieve a loaded HTMLImageElement for a sprite URL, initiating background
 * loading on first access. Returns null until ready or when running on server.
 */
export function getCachedSprite(
  url: string | null | undefined,
  onReady?: () => void
): HTMLImageElement | null {
  if (!url || typeof window === "undefined" || typeof Image === "undefined") {
    return null;
  }

  const existing = spriteCache.get(url);
  if (existing) {
    if (
      existing.status === "ready" &&
      existing.image.complete &&
      existing.image.naturalWidth > 0
    ) {
      return existing.image;
    }
    if (existing.status === "loading" && onReady) {
      existing.listeners.add(onReady);
    }
    return null;
  }

  const image = new Image();
  image.crossOrigin = "anonymous";
  const listeners = new Set<() => void>();
  if (onReady) {
    listeners.add(onReady);
  }
  const entry: CachedSpriteEntry = { status: "loading", image, listeners };
  spriteCache.set(url, entry);

  image.onload = () => {
    entry.status = image.naturalWidth > 0 ? "ready" : "error";
    if (entry.status === "ready") {
      entry.listeners.forEach((cb) => cb());
    }
    entry.listeners.clear();
  };
  image.onerror = () => {
    entry.status = "error";
    entry.listeners.clear();
  };
  image.src = url;

  return null;
}

/**
 * Warm up cached Image objects for every sprite referenced by a CreatureAppearance.
 */
export function preloadAppearanceSprites(
  appearance: CreatureAppearance,
  onReady?: () => void
): void {
  getCachedSprite(appearance.legsSpriteUrl, onReady);
  getCachedSprite(appearance.torsoSpriteUrl, onReady);
  getCachedSprite(appearance.headSpriteUrl, onReady);
  getCachedSprite(appearance.armsSpriteUrl, onReady);
  getCachedSprite(appearance.projectileSpriteUrl, onReady);
}
