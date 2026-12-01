// @Author: Jonathan Serna
// @Date:   2026-11-30 21:25:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:25:00

/**
 * Offscreen cached multi-layer Bio-Industrial terrain texture renderer,
 * animated radioactive acid ocean, and 3-layer parallax atmospheric backdrops
 * (Copper Foundry, Voltaic Storm, Radioactive Silo).
 */

import {
  ACID_HEIGHT_PX,
  type Terrain2DGrid,
} from "@/domain/terrain2d";
import { createSeededRng } from "@/domain/terrainEngine";
import type { MapTheme, TerrainCrater } from "@/domain/types";

const RENDER_SCALE = 2;

const THEME_CRUST_COLORS: Record<
  MapTheme,
  { crust: string; subCrust: string; strataTop: string; strataMid: string; strataBot: string }
> = {
  copper_foundry: {
    crust: "#52FF2E",
    subCrust: "#D47E3F",
    strataTop: "#33343E",
    strataMid: "#232229",
    strataBot: "#16151A",
  },
  voltaic_storm: {
    crust: "#52FF2E",
    subCrust: "#58C4FF",
    strataTop: "#2E3342",
    strataMid: "#1E222E",
    strataBot: "#12141B",
  },
  radioactive_silo: {
    crust: "#52FF2E",
    subCrust: "#32C81E",
    strataTop: "#2B3430",
    strataMid: "#1B2120",
    strataBot: "#111514",
  },
};

/**
 * Stateful offscreen canvas cache that paints the 2D Worms solid mask once
 * and carves blast craters incrementally for constant 60 FPS rendering.
 */
export class TerrainCanvasRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private cacheKey: string = "";
  private appliedCount: number = 0;

  /**
   * Ensure the cached terrain texture reflects the current grid and crater list.
   */
  public sync(grid: Terrain2DGrid, craters: TerrainCrater[]): void {
    if (typeof document === "undefined") {
      return;
    }

    const nextKey = `${grid.seed}:${grid.archetype}:${grid.theme}:${grid.width}:${grid.height}`;
    const needsFullRebuild =
      !this.canvas ||
      this.cacheKey !== nextKey ||
      craters.length < this.appliedCount;

    if (needsFullRebuild) {
      this.rebuildFull(grid);
      this.cacheKey = nextKey;
      this.appliedCount = craters.length;
      return;
    }

    if (craters.length > this.appliedCount) {
      for (let i = this.appliedCount; i < craters.length; i++) {
        this.applyCraterToCache(grid, craters[i]);
      }
      this.appliedCount = craters.length;
    }
  }

  /**
   * Blit the cached terrain canvas into world space in a single drawImage call.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    worldWidth: number,
    worldHeight: number
  ): void {
    if (!this.canvas) {
      return;
    }
    ctx.drawImage(this.canvas, 0, 0, worldWidth, worldHeight);
  }

  private rebuildFull(grid: Terrain2DGrid): void {
    const canvas = this.canvas ?? document.createElement("canvas");
    canvas.width = grid.cols * RENDER_SCALE;
    canvas.height = grid.rows * RENDER_SCALE;
    this.canvas = canvas;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Paint solid terrain mask from 2D grid.
    ctx.fillStyle = "#262832";
    for (let r = 0; r < grid.rows; r++) {
      const rowOffset = r * grid.cols;
      let runStart = -1;
      for (let c = 0; c <= grid.cols; c++) {
        const solid = c < grid.cols && grid.cells[rowOffset + c] === 1;
        if (solid && runStart === -1) {
          runStart = c;
        } else if (!solid && runStart !== -1) {
          ctx.fillRect(
            runStart * RENDER_SCALE,
            r * RENDER_SCALE,
            (c - runStart) * RENDER_SCALE,
            RENDER_SCALE
          );
          runStart = -1;
        }
      }
    }

    const palette = THEME_CRUST_COLORS[grid.theme];
    const rng = createSeededRng((grid.seed ^ 0x517cc1b7) >>> 0);

    // 2. Apply layered rock/industrial strata & buried copper pipes strictly inside solid cells.
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, palette.strataTop);
    grad.addColorStop(0.55, palette.strataMid);
    grad.addColorStop(1, palette.strataBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Horizontal geological strata & subtle diagonal industrial ribs.
    ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
    for (let y = 24; y < canvas.height; y += 26) {
      ctx.fillRect(0, y, canvas.width, 5);
    }

    // Buried copper conduits & riveted steel plates inside terrain mass.
    ctx.strokeStyle = "rgba(212, 126, 63, 0.22)";
    ctx.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const py = 70 + rng() * (canvas.height - 130);
      const px = rng() * canvas.width;
      const len = 60 + rng() * 140;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + len, py);
      ctx.stroke();

      ctx.fillStyle = "rgba(235, 156, 92, 0.28)";
      ctx.fillRect(px + 6, py - 2, 3, 4);
      ctx.fillRect(px + len - 9, py - 2, 3, 4);
    }

    // Speckled rock aggregate & rivets.
    for (let i = 0; i < 420; i++) {
      const sx = rng() * canvas.width;
      const sy = rng() * canvas.height;
      ctx.fillStyle =
        i % 3 === 0 ? "rgba(236, 234, 228, 0.08)" : "rgba(12, 13, 18, 0.35)";
      ctx.fillRect(sx, sy, 3, 2);
    }

    // 3. Paint dark structural underside edges and bright radioactive top crust.
    for (let r = 0; r < grid.rows; r++) {
      const rowOffset = r * grid.cols;
      for (let c = 0; c < grid.cols; c++) {
        if (grid.cells[rowOffset + c] !== 1) {
          continue;
        }
        const aboveAir = r === 0 || grid.cells[(r - 1) * grid.cols + c] === 0;
        const belowAir =
          r === grid.rows - 1 || grid.cells[(r + 1) * grid.cols + c] === 0;

        if (aboveAir) {
          ctx.fillStyle = palette.crust;
          ctx.fillRect(
            c * RENDER_SCALE,
            r * RENDER_SCALE,
            RENDER_SCALE,
            RENDER_SCALE * 1.4
          );
          ctx.fillStyle = palette.subCrust;
          ctx.globalAlpha = 0.38;
          ctx.fillRect(
            c * RENDER_SCALE,
            r * RENDER_SCALE + RENDER_SCALE * 1.4,
            RENDER_SCALE,
            RENDER_SCALE * 1.1
          );
          ctx.globalAlpha = 1;
        } else if (belowAir) {
          ctx.fillStyle = "#0E0F14";
          ctx.fillRect(
            c * RENDER_SCALE,
            r * RENDER_SCALE - 1,
            RENDER_SCALE,
            RENDER_SCALE + 1
          );
        }
      }
    }

    ctx.restore();
  }

  private applyCraterToCache(grid: Terrain2DGrid, crater: TerrainCrater): void {
    if (!this.canvas) {
      return;
    }
    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      return;
    }

    const scale = RENDER_SCALE / grid.cellSize;
    const cx = crater.x * scale;
    const cy = crater.y * scale;
    const radius = crater.radius * scale;

    // 1. Carve hole out of cached terrain.
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Paint scorched copper/charcoal blast ring around remaining solid edge.
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.strokeStyle = "rgba(212, 126, 63, 0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(12, 12, 16, 0.72)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw the animated radioactive acid hazard pool across the bottom of the arena.
 */
export function drawAcidOcean(
  ctx: CanvasRenderingContext2D,
  worldWidth: number,
  worldHeight: number,
  camX: number,
  viewW: number,
  timeSec: number
): void {
  const surfaceY = worldHeight - ACID_HEIGHT_PX;
  const startX = Math.max(0, Math.floor(camX) - 20);
  const endX = Math.min(worldWidth, Math.ceil(camX + viewW) + 20);

  // Subtle upward radioactive glow above the acid pool.
  const glow = ctx.createLinearGradient(0, surfaceY - 38, 0, surfaceY + 6);
  glow.addColorStop(0, "rgba(82, 255, 46, 0)");
  glow.addColorStop(1, "rgba(82, 255, 46, 0.16)");
  ctx.fillStyle = glow;
  ctx.fillRect(startX, surfaceY - 38, endX - startX, 44);

  // Animated dual-wave acid body.
  ctx.beginPath();
  ctx.moveTo(startX, worldHeight + 40);
  for (let x = startX; x <= endX; x += 14) {
    const wave =
      Math.sin(x * 0.025 + timeSec * 2.6) * 3.5 +
      Math.cos(x * 0.06 - timeSec * 1.9) * 2;
    ctx.lineTo(x, surfaceY + wave);
  }
  ctx.lineTo(endX, worldHeight + 40);
  ctx.closePath();

  const poolGrad = ctx.createLinearGradient(0, surfaceY, 0, worldHeight);
  poolGrad.addColorStop(0, "rgba(82, 255, 46, 0.85)");
  poolGrad.addColorStop(0.28, "rgba(40, 175, 28, 0.92)");
  poolGrad.addColorStop(1, "#0B2910");
  ctx.fillStyle = poolGrad;
  ctx.fill();

  // Bright surface meniscus line.
  ctx.beginPath();
  for (let x = startX; x <= endX; x += 14) {
    const wave =
      Math.sin(x * 0.025 + timeSec * 2.6) * 3.5 +
      Math.cos(x * 0.06 - timeSec * 1.9) * 2;
    if (x === startX) {
      ctx.moveTo(x, surfaceY + wave);
    } else {
      ctx.lineTo(x, surfaceY + wave);
    }
  }
  ctx.strokeStyle = "#C4FFB0";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Rising radioactive bubbles inside the visible horizontal slice.
  ctx.fillStyle = "rgba(210, 255, 190, 0.65)";
  const firstBubbleIdx = Math.floor(startX / 85);
  const lastBubbleIdx = Math.ceil(endX / 85);
  for (let idx = firstBubbleIdx; idx <= lastBubbleIdx; idx++) {
    const bx = idx * 85 + ((idx * 37) % 50);
    const phase = (timeSec * 0.55 + idx * 0.31) % 1;
    const by = worldHeight - 6 - phase * (ACID_HEIGHT_PX - 10);
    const br = 2 + (idx % 3) * 1.1;
    ctx.beginPath();
    ctx.arc(bx, by, br * (1 - phase * 0.35), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draw 3-layer Bio-Industrial parallax backdrops adapted to the map's MapTheme.
 */
export function drawParallaxThemeBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: MapTheme,
  viewW: number,
  viewH: number,
  camX: number,
  camY: number,
  timeSec: number
): void {
  // Layer 1: Atmospheric sky gradient.
  const sky = ctx.createLinearGradient(0, 0, 0, viewH);
  if (theme === "copper_foundry") {
    sky.addColorStop(0, "#121015");
    sky.addColorStop(0.55, "#1E191B");
    sky.addColorStop(1, "#2B1E17");
  } else if (theme === "voltaic_storm") {
    sky.addColorStop(0, "#0C0E16");
    sky.addColorStop(0.55, "#141826");
    sky.addColorStop(1, "#1D202B");
  } else {
    sky.addColorStop(0, "#0D1210");
    sky.addColorStop(0.58, "#141C18");
    sky.addColorStop(1, "#18241B");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, viewW, viewH);

  // Subtle voltaic storm lightning pulse in sky.
  if (theme === "voltaic_storm") {
    const flashGate = Math.sin(timeSec * 1.3) * Math.sin(timeSec * 4.7);
    if (flashGate > 0.86) {
      ctx.fillStyle = `rgba(88, 196, 255, ${((flashGate - 0.86) * 1.2).toFixed(2)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  // Celestial moon / furnace glow.
  const moonX = viewW * 0.78 - camX * 0.05;
  const moonY = Math.max(66, viewH * 0.18 - camY * 0.03);
  ctx.fillStyle =
    theme === "copper_foundry"
      ? "rgba(212, 126, 63, 0.14)"
      : theme === "voltaic_storm"
        ? "rgba(88, 196, 255, 0.12)"
        : "rgba(82, 255, 46, 0.13)";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle =
    theme === "copper_foundry"
      ? "rgba(235, 156, 92, 0.65)"
      : "rgba(236, 234, 228, 0.72)";
  ctx.beginPath();
  ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
  ctx.fill();

  // Drifting smog / spore particles.
  ctx.fillStyle =
    theme === "copper_foundry"
      ? "rgba(235, 156, 92, 0.34)"
      : theme === "voltaic_storm"
        ? "rgba(88, 196, 255, 0.34)"
        : "rgba(82, 255, 46, 0.34)";
  for (let i = 0; i < 48; i++) {
    const drift = timeSec * (8 + (i % 4) * 4);
    const sx = ((i * 173 + drift) % (viewW + 240)) - 120 - (camX * 0.08) % 240;
    const sy = ((i * 97 + 31) % Math.max(200, viewH * 0.85)) - camY * 0.05;
    if (sx >= -10 && sx <= viewW + 10 && sy >= 0 && sy <= viewH) {
      ctx.fillRect(sx, sy, i % 4 === 0 ? 2.4 : 1.5, i % 4 === 0 ? 2.4 : 1.5);
    }
  }

  // Layer 2: Far industrial skyline silhouettes (0.16x parallax).
  ctx.fillStyle = "rgba(18, 19, 24, 0.85)";
  ctx.strokeStyle =
    theme === "copper_foundry"
      ? "rgba(212, 126, 63, 0.25)"
      : theme === "voltaic_storm"
        ? "rgba(88, 196, 255, 0.22)"
        : "rgba(82, 255, 46, 0.2)";
  ctx.lineWidth = 1;

  const spanCount = Math.ceil(viewW / 280) + 2;
  for (let idx = -1; idx < spanCount; idx++) {
    const bx = idx * 280 - ((camX * 0.16) % 280);
    const bh = 135 + ((Math.abs(idx) * 53) % 95);
    ctx.fillRect(bx, viewH - bh, 96, bh);
    ctx.strokeRect(bx, viewH - bh, 96, bh);

    if (theme === "copper_foundry") {
      // Rotating gear wheel on foundry tower.
      const gx = bx + 48;
      const gy = viewH - bh + 34;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(timeSec * (idx % 2 === 0 ? 0.45 : -0.45));
      ctx.strokeStyle = "rgba(212, 126, 63, 0.28)";
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      for (let t = 0; t < 6; t++) {
        const a = (t / 6) * Math.PI * 2;
        ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
        ctx.lineTo(Math.cos(a) * 23, Math.sin(a) * 23);
      }
      ctx.stroke();
      ctx.restore();
    } else if (theme === "voltaic_storm") {
      // Tesla spire mast above tower.
      ctx.beginPath();
      ctx.moveTo(bx + 48, viewH - bh);
      ctx.lineTo(bx + 48, viewH - bh - 46);
      ctx.stroke();
      ctx.fillStyle = "rgba(88, 196, 255, 0.55)";
      ctx.beginPath();
      ctx.arc(bx + 48, viewH - bh - 48, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(18, 19, 24, 0.85)";
    } else {
      // Silo dome cap.
      ctx.beginPath();
      ctx.arc(bx + 48, viewH - bh, 48, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Layer 3: Midground industrial truss beam & drifting haze (0.3x parallax).
  ctx.fillStyle = "rgba(16, 18, 22, 0.55)";
  const trussSpan = 360;
  const trussCount = Math.ceil(viewW / trussSpan) + 2;
  for (let idx = -1; idx < trussCount; idx++) {
    const tx = idx * trussSpan - ((camX * 0.3) % trussSpan);
    ctx.fillRect(tx, viewH - 58, 18, 58);
    ctx.fillRect(tx + 180, viewH - 72, 14, 72);
  }
}
