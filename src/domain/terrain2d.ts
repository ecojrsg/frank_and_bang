// @Author: Jonathan Serna
// @Date:   2026-11-30 21:19:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:19:00

/**
 * Pure 2D destructible Worms-style terrain bitmask engine supporting
 * floating islands, double-deck industrial bridges, cavern overhangs,
 * incremental crater carving, 2D step/fall resolution, and safe spawns.
 */

import {
  ARENA_HEIGHT,
  createSeededRng,
  MIN_SPAWN_DISTANCE_2P,
  MIN_SPAWN_DISTANCE_4P,
} from "./terrainEngine";
import type {
  MapArchetype,
  MapArchetypeSelection,
  MapTheme,
  MatchSnapshot,
  TerrainCrater,
} from "./types";

export const TERRAIN_CELL_SIZE = 4;
export const ACID_HEIGHT_PX = 44;
export const FIGHTER_HEADROOM_PX = 56;

const EDGE_SPAWN_MARGIN_PX = 180;
const MAX_CACHE_ENTRIES = 6;

export interface Terrain2DGrid {
  width: number;
  height: number;
  cellSize: number;
  cols: number;
  rows: number;
  cells: Uint8Array;
  archetype: MapArchetype;
  theme: MapTheme;
  seed: number;
}

interface CachedGridEntry {
  grid: Terrain2DGrid;
  appliedCraters: TerrainCrater[];
}

const snapshotGridCache = new Map<string, CachedGridEntry>();

const ARCHETYPES: MapArchetype[] = [
  "floating_islands",
  "double_deck",
  "cavern_canyon",
];

const THEMES: MapTheme[] = [
  "copper_foundry",
  "voltaic_storm",
  "radioactive_silo",
];

/**
 * Resolve a concrete Worms map archetype from user selection and seed.
 */
export function resolveMapArchetype(
  selection: MapArchetypeSelection,
  seed: number
): MapArchetype {
  if (selection !== "random") {
    return selection;
  }
  const rng = createSeededRng((seed ^ 0x4f1bbcdc) >>> 0);
  return ARCHETYPES[Math.floor(rng() * ARCHETYPES.length)];
}

/**
 * Resolve a concrete Bio-Industrial background theme from archetype and seed.
 */
export function resolveMapTheme(
  archetype: MapArchetype,
  seed: number
): MapTheme {
  const rng = createSeededRng((seed ^ 0x85ebca6b) >>> 0);
  const offset = archetype === "floating_islands" ? 0 : archetype === "double_deck" ? 1 : 2;
  const idx = (Math.floor(rng() * THEMES.length) + offset) % THEMES.length;
  return THEMES[idx];
}

function fillWorldRect(
  grid: Terrain2DGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  solid: 0 | 1 = 1
): void {
  const c0 = Math.max(0, Math.floor(x0 / grid.cellSize));
  const c1 = Math.min(grid.cols - 1, Math.ceil(x1 / grid.cellSize));
  const r0 = Math.max(0, Math.floor(y0 / grid.cellSize));
  const r1 = Math.min(grid.rows - 1, Math.ceil(y1 / grid.cellSize));

  for (let r = r0; r <= r1; r++) {
    const rowOffset = r * grid.cols;
    for (let c = c0; c <= c1; c++) {
      grid.cells[rowOffset + c] = solid;
    }
  }
}

/**
 * Paint a sculpted Worms island with walkable wavy crust and rocky underside.
 */
function paintIsland(
  grid: Terrain2DGrid,
  centerX: number,
  topY: number,
  halfWidth: number,
  thickness: number,
  phase: number
): void {
  const minCol = Math.max(0, Math.floor((centerX - halfWidth) / grid.cellSize));
  const maxCol = Math.min(grid.cols - 1, Math.ceil((centerX + halfWidth) / grid.cellSize));
  const maxSolidY = grid.height - ACID_HEIGHT_PX - 12;

  for (let col = minCol; col <= maxCol; col++) {
    const wx = (col + 0.5) * grid.cellSize;
    const norm = (wx - centerX) / Math.max(1, halfWidth);
    if (Math.abs(norm) > 1) {
      continue;
    }

    const edgeFade = Math.sqrt(Math.max(0, 1 - norm * norm));
    const surfaceWave =
      Math.sin(wx * 0.025 + phase) * 8 +
      Math.cos(wx * 0.065 + phase * 1.4) * 4;
    const underWave =
      Math.sin(wx * 0.032 + phase * 2.1) * 14 +
      Math.cos(wx * 0.085 + phase) * 8;

    const yTop = topY + surfaceWave + (1 - edgeFade) * 20;
    const yBottom = Math.min(
      maxSolidY,
      yTop + Math.max(18, thickness * (0.28 + 0.72 * edgeFade) + underWave)
    );

    const rStart = Math.max(4, Math.floor(yTop / grid.cellSize));
    const rEnd = Math.min(grid.rows - 1, Math.ceil(yBottom / grid.cellSize));
    for (let r = rStart; r <= rEnd; r++) {
      grid.cells[r * grid.cols + col] = 1;
    }
  }
}

/**
 * Paint a thin destructible industrial bridge or ramp connecting two world points.
 */
function paintSlopedBridge(
  grid: Terrain2DGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thicknessPx: number
): void {
  const steps = Math.max(8, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / grid.cellSize));
  const halfT = thicknessPx / 2;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    fillWorldRect(grid, px - 6, py - halfT, px + 6, py + halfT, 1);
  }
}

/**
 * Carve a circular blast crater out of the 2D solid bitmask.
 */
export function carveCrater2D(
  grid: Terrain2DGrid,
  centerX: number,
  centerY: number,
  radius: number
): void {
  const c0 = Math.max(0, Math.floor((centerX - radius) / grid.cellSize));
  const c1 = Math.min(grid.cols - 1, Math.ceil((centerX + radius) / grid.cellSize));
  const r0 = Math.max(0, Math.floor((centerY - radius) / grid.cellSize));
  const r1 = Math.min(grid.rows - 1, Math.ceil((centerY + radius) / grid.cellSize));
  const rSq = radius * radius;

  for (let r = r0; r <= r1; r++) {
    const wy = (r + 0.5) * grid.cellSize;
    const dy = wy - centerY;
    const dySq = dy * dy;
    const rowOffset = r * grid.cols;

    for (let c = c0; c <= c1; c++) {
      const wx = (c + 0.5) * grid.cellSize;
      const dx = wx - centerX;
      if (dx * dx + dySq <= rSq) {
        grid.cells[rowOffset + c] = 0;
      }
    }
  }
}

function buildFloatingIslands(grid: Terrain2DGrid, rng: () => number): void {
  const islandCount = grid.width >= 3400 ? 10 : 6;
  const span = grid.width - 360;
  const stepX = span / islandCount;
  const anchors: Array<{ x: number; y: number; hw: number }> = [];

  for (let i = 0; i < islandCount; i++) {
    const cx = 180 + stepX * (i + 0.5) + (rng() - 0.5) * stepX * 0.22;
    const tier = i % 3;
    const baseTopY = tier === 0 ? 460 : tier === 1 ? 610 : 370;
    const topY = baseTopY + (rng() - 0.5) * 65;
    const hw = 155 + rng() * 65;
    const thickness = 95 + rng() * 55;
    paintIsland(grid, cx, topY, hw, thickness, rng() * Math.PI * 2);
    anchors.push({ x: cx, y: topY, hw });
  }

  // Add destructible industrial catwalk bridges between select neighboring islands.
  for (let i = 0; i < anchors.length - 1; i++) {
    if (i % 2 === 0 || rng() > 0.45) {
      const left = anchors[i];
      const right = anchors[i + 1];
      paintSlopedBridge(
        grid,
        left.x + left.hw * 0.65,
        left.y + 8,
        right.x - right.hw * 0.65,
        right.y + 8,
        24
      );
    }
  }
}

function buildDoubleDeck(grid: Terrain2DGrid, rng: () => number): void {
  const sectionCount = grid.width >= 3400 ? 5 : 3;
  const lowerSpanW = (grid.width - 260) / sectionCount;

  // Lower deck platforms separated by lethal acid chasms.
  for (let i = 0; i < sectionCount; i++) {
    const cx = 130 + lowerSpanW * (i + 0.5);
    const hw = lowerSpanW * 0.41;
    const topY = 740 + (rng() - 0.5) * 38;
    paintIsland(grid, cx, topY, hw, 155, rng() * Math.PI * 2);
  }

  // Upper elevated deck slabs leaving >= 180px vertical clearance underneath.
  const upperCount = grid.width >= 3400 ? 4 : 2;
  const upperSpanW = (grid.width - 560) / upperCount;
  for (let i = 0; i < upperCount; i++) {
    const cx = 280 + upperSpanW * (i + 0.5) + (rng() - 0.5) * 70;
    const hw = 220 + rng() * 90;
    const topY = 445 + (rng() - 0.5) * 45;
    paintIsland(grid, cx, topY, hw, 62, rng() * Math.PI * 2);

    // Thin destructible structural pillar + ramp connecting down toward lower deck.
    if (i % 2 === 0) {
      fillWorldRect(grid, cx - 18, topY + 52, cx + 18, 760, 1);
    }
    const rampDir = i % 2 === 0 ? 1 : -1;
    paintSlopedBridge(
      grid,
      cx + rampDir * (hw * 0.72),
      topY + 14,
      cx + rampDir * (hw + 110),
      745,
      22
    );
  }
}

function buildCavernCanyon(grid: Terrain2DGrid, rng: () => number): void {
  const w = grid.width;
  const midX = w * 0.5;

  // Left and right terraced cliff masses flanking a central acid canyon.
  paintIsland(grid, w * 0.19, 640 + (rng() - 0.5) * 40, w * 0.18, 250, rng() * 6);
  paintIsland(grid, w * 0.81, 640 + (rng() - 0.5) * 40, w * 0.18, 250, rng() * 6);

  // Elevated side balconies / overhangs above the lower terraces.
  paintIsland(grid, w * 0.14, 410 + (rng() - 0.5) * 35, 195, 76, rng() * 6);
  paintIsland(grid, w * 0.86, 410 + (rng() - 0.5) * 35, 195, 76, rng() * 6);

  // Central sky-bridge island suspended over the central gorge.
  paintIsland(grid, midX, 555 + (rng() - 0.5) * 40, 210, 82, rng() * 6);

  // Extra intermediate step islands on wide 4P maps.
  if (w >= 3400) {
    paintIsland(grid, w * 0.36, 515 + (rng() - 0.5) * 35, 170, 74, rng() * 6);
    paintIsland(grid, w * 0.64, 515 + (rng() - 0.5) * 35, 170, 74, rng() * 6);
  }

  // Partial cavern ceiling overhang arches with wide open skylight gaps for parabolic shots.
  paintIsland(grid, w * 0.24, 175 + (rng() - 0.5) * 20, 215, 72, rng() * 6);
  paintIsland(grid, w * 0.76, 175 + (rng() - 0.5) * 20, 215, 72, rng() * 6);
}

/**
 * Construct a deterministic 2D terrain grid and apply all recorded craters.
 */
export function buildTerrain2D(
  width: number,
  height: number,
  seed: number,
  archetype: MapArchetype,
  craters: TerrainCrater[] = [],
  theme?: MapTheme
): Terrain2DGrid {
  const cols = Math.ceil(width / TERRAIN_CELL_SIZE);
  const rows = Math.ceil(height / TERRAIN_CELL_SIZE);
  const resolvedTheme = theme ?? resolveMapTheme(archetype, seed);

  const grid: Terrain2DGrid = {
    width,
    height,
    cellSize: TERRAIN_CELL_SIZE,
    cols,
    rows,
    cells: new Uint8Array(cols * rows),
    archetype,
    theme: resolvedTheme,
    seed,
  };

  const rng = createSeededRng(seed);
  if (archetype === "floating_islands") {
    buildFloatingIslands(grid, rng);
  } else if (archetype === "double_deck") {
    buildDoubleDeck(grid, rng);
  } else {
    buildCavernCanyon(grid, rng);
  }

  // Guarantee acid zone at the bottom is always open air.
  const acidStartRow = Math.floor((height - ACID_HEIGHT_PX) / TERRAIN_CELL_SIZE);
  for (let r = acidStartRow; r < rows; r++) {
    const rowOffset = r * cols;
    for (let c = 0; c < cols; c++) {
      grid.cells[rowOffset + c] = 0;
    }
  }

  for (const crater of craters) {
    carveCrater2D(grid, crater.x, crater.y, crater.radius);
  }

  return grid;
}

/**
 * Retrieve or incrementally update the memoized 2D terrain grid for a MatchSnapshot.
 */
export function getTerrain2DForSnapshot(snapshot: MatchSnapshot): Terrain2DGrid {
  const key = `${snapshot.terrainSeed}:${snapshot.mapArchetype}:${snapshot.mapTheme}:${snapshot.terrainWidth}:${snapshot.terrainHeight}`;
  const cached = snapshotGridCache.get(key);

  if (cached && cached.appliedCraters.length <= snapshot.craters.length) {
    const prefixMatches = cached.appliedCraters.every(
      (c, idx) =>
        snapshot.craters[idx]?.x === c.x &&
        snapshot.craters[idx]?.y === c.y &&
        snapshot.craters[idx]?.radius === c.radius
    );

    if (prefixMatches) {
      for (let i = cached.appliedCraters.length; i < snapshot.craters.length; i++) {
        const next = snapshot.craters[i];
        carveCrater2D(cached.grid, next.x, next.y, next.radius);
        cached.appliedCraters.push({ ...next });
      }
      return cached.grid;
    }
  }

  const rebuilt = buildTerrain2D(
    snapshot.terrainWidth,
    snapshot.terrainHeight,
    snapshot.terrainSeed,
    snapshot.mapArchetype,
    snapshot.craters,
    snapshot.mapTheme
  );

  if (snapshotGridCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = snapshotGridCache.keys().next().value;
    if (firstKey !== undefined) {
      snapshotGridCache.delete(firstKey);
    }
  }
  snapshotGridCache.set(key, {
    grid: rebuilt,
    appliedCraters: snapshot.craters.map((c) => ({ ...c })),
  });
  return rebuilt;
}

/**
 * Return true when world coordinate (worldX, worldY) lies inside solid terrain.
 */
export function isSolidAt(
  grid: Terrain2DGrid,
  worldX: number,
  worldY: number
): boolean {
  if (
    worldX < 0 ||
    worldX >= grid.width ||
    worldY < 0 ||
    worldY >= grid.height - ACID_HEIGHT_PX
  ) {
    return false;
  }

  const col = Math.floor(worldX / grid.cellSize);
  const row = Math.floor(worldY / grid.cellSize);
  if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) {
    return false;
  }
  return grid.cells[row * grid.cols + col] === 1;
}

/**
 * Return true when a fighter standing at (x, footY) has solid support under their boots.
 */
export function hasSolidSupport(
  grid: Terrain2DGrid,
  x: number,
  footY: number
): boolean {
  for (const dx of [-6, 0, 6]) {
    for (const dy of [0, 3]) {
      if (isSolidAt(grid, x + dx, footY + dy)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Scan downward from startY for the top surface Y of a solid floor with air above it.
 */
export function findSurfaceBelow(
  grid: Terrain2DGrid,
  x: number,
  startY: number
): number | null {
  const col = Math.max(0, Math.min(grid.cols - 1, Math.floor(x / grid.cellSize)));
  const startRow = Math.max(1, Math.floor(startY / grid.cellSize));
  const maxRow = Math.floor((grid.height - ACID_HEIGHT_PX - 2) / grid.cellSize);

  for (let row = startRow; row <= maxRow; row++) {
    const currentSolid = grid.cells[row * grid.cols + col] === 1;
    const aboveAir = grid.cells[(row - 1) * grid.cols + col] === 0;
    if (currentSolid && aboveAir) {
      return row * grid.cellSize;
    }
  }
  return null;
}

/**
 * Collect all walkable surface Y candidates along a single vertical column x
 * that have at least FIGHTER_HEADROOM_PX of clear air above them.
 */
export function findWalkableSurfacesAtX(
  grid: Terrain2DGrid,
  x: number,
  headroomPx: number = FIGHTER_HEADROOM_PX
): number[] {
  const col = Math.max(0, Math.min(grid.cols - 1, Math.floor(x / grid.cellSize)));
  const maxRow = Math.floor((grid.height - ACID_HEIGHT_PX - 8) / grid.cellSize);
  const neededAirRows = Math.ceil(headroomPx / grid.cellSize);
  const surfaces: number[] = [];

  for (let row = neededAirRows; row <= maxRow; row++) {
    if (grid.cells[row * grid.cols + col] !== 1) {
      continue;
    }
    let hasHeadroom = true;
    for (let offset = 1; offset <= neededAirRows; offset++) {
      if (grid.cells[(row - offset) * grid.cols + col] === 1) {
        hasHeadroom = false;
        break;
      }
    }
    if (hasHeadroom) {
      surfaces.push(row * grid.cellSize);
    }
  }
  return surfaces;
}

/**
 * Resolve one horizontal ground walk step against 2D terrain geometry,
 * climbing gentle slopes, blocking sheer walls/ceilings, and walking off ledges.
 */
export function resolveStepMove2D(
  grid: Terrain2DGrid,
  x: number,
  y: number,
  targetX: number,
  maxClimbPx: number
): { x: number; y: number; grounded: boolean; moved: boolean } {
  const maxDropSnapPx = 12;
  const topSearchY = Math.max(0, y - maxClimbPx);
  const bottomSearchY = Math.min(grid.height - ACID_HEIGHT_PX, y + maxDropSnapPx);

  let landedY: number | null = null;
  const col = Math.max(0, Math.min(grid.cols - 1, Math.floor(targetX / grid.cellSize)));
  const rMin = Math.max(1, Math.floor(topSearchY / grid.cellSize));
  const rMax = Math.min(grid.rows - 1, Math.ceil(bottomSearchY / grid.cellSize));

  for (let row = rMin; row <= rMax; row++) {
    if (
      grid.cells[row * grid.cols + col] === 1 &&
      grid.cells[(row - 1) * grid.cols + col] === 0
    ) {
      landedY = row * grid.cellSize;
      break;
    }
  }

  if (landedY !== null) {
    const headroomClear =
      !isSolidAt(grid, targetX, landedY - 12) &&
      !isSolidAt(grid, targetX, landedY - 26) &&
      !isSolidAt(grid, targetX, landedY - 40);

    if (!headroomClear) {
      return { x, y, grounded: true, moved: false };
    }
    return { x: targetX, y: landedY, grounded: true, moved: targetX !== x };
  }

  // No floor within climb/drop snap window: check if walking horizontally into a sheer wall.
  if (
    isSolidAt(grid, targetX, y - 8) ||
    isSolidAt(grid, targetX, y - 22) ||
    isSolidAt(grid, targetX, y - 36)
  ) {
    return { x, y, grounded: true, moved: false };
  }

  // Stepped off an island or bridge edge into open air.
  return { x: targetX, y, grounded: false, moved: targetX !== x };
}

function hasWalkableShoulder(grid: Terrain2DGrid, x: number, y: number): boolean {
  for (const dx of [-24, -14, 14, 24]) {
    const checkX = x + dx;
    const landed = findSurfaceBelow(grid, checkX, y - 16);
    if (landed === null || Math.abs(landed - y) > 18) {
      return false;
    }
    if (
      isSolidAt(grid, checkX, landed - 12) ||
      isSolidAt(grid, checkX, landed - 32)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Select deterministic, well-separated 2D spawn coordinates on solid walkable
 * terrain with headroom and local walking room.
 */
export function generateSpawnPoints2D(
  grid: Terrain2DGrid,
  playerCount: number,
  seed: number,
  minDistance?: number
): Array<{ x: number; y: number }> {
  if (playerCount <= 0) {
    return [];
  }

  const rng = createSeededRng((seed ^ 0x9e3779b9) >>> 0);
  const requiredDistance =
    minDistance ??
    (playerCount >= 4 ? MIN_SPAWN_DISTANCE_4P : MIN_SPAWN_DISTANCE_2P);
  const minX = EDGE_SPAWN_MARGIN_PX;
  const maxX = Math.max(minX + 100, grid.width - EDGE_SPAWN_MARGIN_PX);

  const candidates: Array<{ x: number; y: number }> = [];
  for (let x = minX; x <= maxX; x += 16) {
    const surfaces = findWalkableSurfacesAtX(grid, x, FIGHTER_HEADROOM_PX);
    for (const sy of surfaces) {
      if (hasWalkableShoulder(grid, x, sy)) {
        candidates.push({ x, y: sy });
      }
    }
  }

  if (candidates.length >= playerCount) {
    for (let attempt = 0; attempt < 500; attempt++) {
      const picked: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < playerCount; i++) {
        const chosen = candidates[Math.floor(rng() * candidates.length)];
        if (picked.every((p) => Math.abs(p.x - chosen.x) >= requiredDistance)) {
          picked.push(chosen);
        }
      }
      if (picked.length === playerCount) {
        return picked;
      }
    }
  }

  // Deterministic fallback: relax spacing step-by-step across valid candidates.
  const fallbackPool =
    candidates.length > 0
      ? candidates
      : [{ x: Math.round(grid.width * 0.5), y: Math.round(ARENA_HEIGHT * 0.5) }];

  for (const ratio of [0.8, 0.55, 0.3, 0]) {
    const minDist = requiredDistance * ratio;
    const picked: Array<{ x: number; y: number }> = [];
    for (const candidate of fallbackPool) {
      if (picked.every((p) => Math.abs(p.x - candidate.x) >= minDist)) {
        picked.push(candidate);
        if (picked.length === playerCount) {
          return picked;
        }
      }
    }
  }

  // Final guarantee: pad from evenly spaced fallback positions with solid floor beneath.
  const out: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < playerCount; i++) {
    out.push(fallbackPool[i % fallbackPool.length]);
  }
  return out;
}
