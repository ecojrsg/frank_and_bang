"use client";

// @Author: Jonathan Serna
// @Date:   2026-11-23 21:06:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:55:00

/**
 * Full-viewport HTML5 Canvas 2D engine for 2D destructible Worms battlefields
 * featuring responsive 2K/ultrawide zoom, mouse-wheel zoom out/in,
 * dynamic Camera2D tracking, 3 Bio-Industrial parallax themes, animated
 * radioactive acid hazard pool, assembled 2.5D creatures, VFX, and 2D minimap.
 */

import { useEffect, useRef, useState } from "react";

import {
  applyCameraZoomDelta,
  createInitialCamera,
  focusCameraOnPoint,
  getEffectiveViewport,
  panCameraManual,
  recenterCamera,
  stepCamera,
  type CameraState,
} from "@/domain/cameraEngine";
import {
  DEFAULT_PROJECTILE_CONFIG,
  GRAVITY_PX_PER_SEC2,
  MAX_LAUNCH_SPEED,
  MIN_LAUNCH_SPEED,
} from "@/domain/physicsEngine";
import { getTraitBonus } from "@/domain/statsCalculator";
import {
  ACID_HEIGHT_PX,
  getTerrain2DForSnapshot,
  type Terrain2DGrid,
} from "@/domain/terrain2d";
import type {
  FighterState,
  GrenadeProjectile,
  MatchSnapshot,
} from "@/domain/types";

import { drawAssembledCreature } from "./creatureRenderer";
import { computeCreaturePose } from "./creatureRig";
import { soundEngine } from "./soundEngine";
import { getCachedSprite } from "./spriteCache";
import {
  drawAcidOcean,
  drawParallaxThemeBackdrop,
  TerrainCanvasRenderer,
} from "./terrainTextures";
import {
  createVfxState,
  drawVfx,
  spawnAcidSplashVfx,
  spawnExplosionVfx,
  spawnProjectileTrail,
  stepVfx,
} from "./vfxEngine";

interface ArenaCanvasProps {
  snapshot: MatchSnapshot;
  localPlayerId: string;
  chargePower: number;
  recenterNonce: number;
  resetViewNonce: number;
}

const MINIMAP_WIDTH = 220;
const MINIMAP_HEIGHT = 90;

/**
 * Draw dotted parabolic trajectory preview from the active aiming muzzle.
 */
function drawAimPreview(
  ctx: CanvasRenderingContext2D,
  fighter: FighterState,
  chargePower: number
) {
  const projConfig = fighter.appearance.projectileConfig ?? DEFAULT_PROJECTILE_CONFIG;
  const effectivePower = Math.max(0.2, chargePower || 0.52);
  const speedBonusPct = getTraitBonus(fighter.activeTraits, "launch_speed_pct");
  const speed =
    (MIN_LAUNCH_SPEED + (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED) * effectivePower) *
    (1 + speedBonusPct / 100) *
    projConfig.speedScale;
  const effectiveGravity = GRAVITY_PX_PER_SEC2 * projConfig.gravityScale;
  const radians = (fighter.aimAngleDeg * Math.PI) / 180;
  const vx = Math.cos(radians) * speed * fighter.facing;
  const vy = -Math.sin(radians) * speed;
  const pose = computeCreaturePose({
    timeSec: 0,
    aimAngleDeg: fighter.aimAngleDeg,
  });
  const startX = fighter.x + fighter.facing * pose.muzzleLocal.x;
  const startY = fighter.y + pose.muzzleLocal.y;

  ctx.fillStyle =
    chargePower > 0
      ? projConfig.archetype === "cluster"
        ? "#52FF2E"
        : "#EB9C5C"
      : "rgba(236, 234, 228, 0.72)";
  for (let step = 1; step <= 10; step++) {
    const t = step * 0.065;
    const px = startX + vx * t;
    const py = startY + vy * t + 0.5 * effectiveGravity * t * t;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.8, 3.6 - step * 0.18), 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Resolve all active airborne projectiles from snapshot (supporting cluster cascade).
 */
function getActiveProjectiles(snap: MatchSnapshot): GrenadeProjectile[] {
  if (snap.projectiles && snap.projectiles.length > 0) {
    return snap.projectiles;
  }
  return snap.projectile ? [snap.projectile] : [];
}

/**
 * Draw one airborne projectile using its cached SVG flight sprite or procedural fallback.
 */
function drawActiveProjectile(
  ctx: CanvasRenderingContext2D,
  proj: GrenadeProjectile
) {
  const angle = Math.atan2(proj.vy, proj.vx);
  const archetype = proj.archetype ?? "bomb";
  const sprite =
    archetype !== "cluster_sub" ? getCachedSprite(proj.spriteUrl) : null;

  ctx.save();
  ctx.translate(proj.x, proj.y);
  ctx.rotate(angle);

  if (sprite) {
    const w = archetype === "missile" ? 30 : 24;
    const h = archetype === "missile" ? 20 : 16;
    ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
    ctx.restore();
    return;
  }

  if (archetype === "missile") {
    ctx.fillStyle = "#D47E3F";
    ctx.strokeStyle = "#ECEAE4";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-11, -4.5);
    ctx.lineTo(6, -4.5);
    ctx.lineTo(13, 0);
    ctx.lineTo(6, 4.5);
    ctx.lineTo(-11, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (archetype === "cluster" || archetype === "cluster_sub") {
    const r = archetype === "cluster_sub" ? 5 : 7.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = "#52FF2E";
    ctx.fill();
    ctx.strokeStyle = "#ECEAE4";
    ctx.lineWidth = 1.8;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#f97316";
    ctx.fill();
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draw the tactical minimap corner overlay showing 2D terrain islands,
 * fighters, acid pool, and camera viewport.
 */
function drawMinimap(
  ctx: CanvasRenderingContext2D,
  snapshot: MatchSnapshot,
  grid: Terrain2DGrid,
  camera: CameraState,
  viewW: number,
  viewH: number
) {
  const scaleX = MINIMAP_WIDTH / snapshot.terrainWidth;
  const scaleY = MINIMAP_HEIGHT / snapshot.terrainHeight;

  ctx.clearRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);
  ctx.fillStyle = "rgba(19, 20, 24, 0.92)";
  ctx.fillRect(0, 0, MINIMAP_WIDTH, MINIMAP_HEIGHT);

  // Sample 2D grid cells onto minimap.
  ctx.fillStyle = "#343746";
  const colStep = Math.max(1, Math.floor(grid.cols / 110));
  const rowStep = Math.max(1, Math.floor(grid.rows / 45));
  const cellW = Math.max(1.8, colStep * grid.cellSize * scaleX + 0.4);
  const cellH = Math.max(1.8, rowStep * grid.cellSize * scaleY + 0.4);

  for (let r = 0; r < grid.rows; r += rowStep) {
    const rowOffset = r * grid.cols;
    for (let c = 0; c < grid.cols; c += colStep) {
      if (grid.cells[rowOffset + c] === 1) {
        ctx.fillRect(
          c * grid.cellSize * scaleX,
          r * grid.cellSize * scaleY,
          cellW,
          cellH
        );
      }
    }
  }

  // Acid pool bar at bottom of minimap.
  const acidH = Math.max(3, ACID_HEIGHT_PX * scaleY);
  ctx.fillStyle = "rgba(82, 255, 46, 0.55)";
  ctx.fillRect(0, MINIMAP_HEIGHT - acidH, MINIMAP_WIDTH, acidH);

  for (const fighter of snapshot.fighters) {
    if (fighter.hp <= 0) {
      continue;
    }
    ctx.fillStyle = fighter.teamColor;
    ctx.beginPath();
    ctx.arc(fighter.x * scaleX, (fighter.y - 14) * scaleY, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const proj of getActiveProjectiles(snapshot)) {
    ctx.fillStyle =
      proj.archetype === "cluster" || proj.archetype === "cluster_sub"
        ? "#52FF2E"
        : "#D47E3F";
    ctx.beginPath();
    ctx.arc(proj.x * scaleX, proj.y * scaleY, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = "#D47E3F";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    camera.x * scaleX,
    camera.y * scaleY,
    Math.min(MINIMAP_WIDTH, viewW * scaleX),
    Math.min(MINIMAP_HEIGHT, viewH * scaleY)
  );
}

/**
 * Render the fullscreen 2D Worms battlefield with dynamic Camera2D & minimap.
 */
export function ArenaCanvas({
  snapshot,
  localPlayerId,
  chargePower,
  recenterNonce,
  resetViewNonce,
}: ArenaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const snapshotRef = useRef(snapshot);
  const localIdRef = useRef(localPlayerId);
  const chargeRef = useRef(chargePower);
  const viewportRef = useRef({ width: 1280, height: 720 });
  const cameraRef = useRef<CameraState | null>(null);
  const vfxRef = useRef(createVfxState());
  const terrainRendererRef = useRef<TerrainCanvasRenderer | null>(null);
  const recoilMapRef = useRef<Map<string, number>>(new Map());
  const lastShotKeyRef = useRef<string | null>(null);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const [isScouting, setIsScouting] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);

  useEffect(() => {
    snapshotRef.current = snapshot;
    localIdRef.current = localPlayerId;
    chargeRef.current = chargePower;

    // Exit manual scouting automatically when firing.
    if (snapshot.phase === "projectile" && cameraRef.current?.mode === "manual_scout") {
      cameraRef.current = recenterCamera(cameraRef.current, false);
      setIsScouting(false);
    }
  }, [snapshot, localPlayerId, chargePower]);

  useEffect(() => {
    if (recenterNonce > 0 && cameraRef.current) {
      cameraRef.current = recenterCamera(cameraRef.current, false);
      setIsScouting(false);
    }
  }, [recenterNonce]);

  useEffect(() => {
    if (resetViewNonce > 0 && cameraRef.current) {
      cameraRef.current = recenterCamera(cameraRef.current, true);
      setIsScouting(false);
      setZoomPercent(100);
    }
  }, [resetViewNonce]);

  // Attach non-passive wheel listener so scrolling zooms out/in cleanly.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!cameraRef.current) {
        return;
      }

      const snap = snapshotRef.current;
      const { width: screenW, height: screenH } = viewportRef.current;
      const nextCam = applyCameraZoomDelta(
        cameraRef.current,
        event.deltaY,
        screenW,
        screenH,
        snap.terrainWidth,
        snap.terrainHeight
      );
      cameraRef.current = nextCam;
      setZoomPercent(Math.round(nextCam.targetZoomFactor * 100));
    };

    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  // Keep canvas sized precisely to the fullscreen container via ResizeObserver.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width));
      const height = Math.max(320, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      viewportRef.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Main 60fps animation loop: camera smoothing, VFX envelopes, and rendering.
  useEffect(() => {
    let frameId = 0;
    let lastTimeMs = performance.now();
    let trailTimer = 0;

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      const snap = snapshotRef.current;
      const { width: screenW, height: screenH } = viewportRef.current;

      if (!cameraRef.current) {
        const initialVp = getEffectiveViewport(
          screenW,
          screenH,
          1,
          snap.terrainWidth,
          snap.terrainHeight
        );
        const focusFighter =
          snap.fighters.find((f) => f.playerId === snap.activePlayerId) ??
          snap.fighters[0];
        cameraRef.current = createInitialCamera(
          focusFighter?.x ?? snap.terrainWidth / 2,
          focusFighter?.y ?? snap.terrainHeight / 2,
          initialVp.viewW,
          initialVp.viewH,
          snap.terrainWidth,
          snap.terrainHeight,
          snap.turnNumber
        );
      }

      // Detect newly resolved explosion or acid death once to trigger VFX & audio.
      const explosion = snap.lastExplosion;
      if (explosion && explosion.explosionId > vfxRef.current.lastExplosionId) {
        spawnExplosionVfx(vfxRef.current, explosion);
        const directHit = explosion.damages.some((d) => d.directHit);
        soundEngine.playExplosion(directHit, explosion.archetype);
      }

      const hazardDeath = snap.lastHazardDeath;
      if (hazardDeath && hazardDeath.eventId > vfxRef.current.lastHazardDeathId) {
        spawnAcidSplashVfx(vfxRef.current, hazardDeath);
        soundEngine.playAcidSplash();
      }

      const activeProjectiles = getActiveProjectiles(snap);
      if (snap.phase === "projectile" && activeProjectiles.length > 0) {
        const leadProj = activeProjectiles[0];
        const shotKey = `${snap.turnNumber}:${leadProj.ownerPlayerId}`;
        if (lastShotKeyRef.current !== shotKey) {
          lastShotKeyRef.current = shotKey;
          recoilMapRef.current.set(leadProj.ownerPlayerId, nowMs + 260);
        }
        trailTimer += dt;
        if (trailTimer >= 0.03) {
          trailTimer = 0;
          for (const proj of activeProjectiles) {
            spawnProjectileTrail(vfxRef.current, proj.x, proj.y, proj.archetype);
          }
        }
      }

      cameraRef.current = stepCamera(
        cameraRef.current,
        snap,
        dt,
        screenW,
        screenH
      );
      const { zoom, viewW: effW, viewH: effH } = getEffectiveViewport(
        screenW,
        screenH,
        cameraRef.current.zoomFactor,
        snap.terrainWidth,
        snap.terrainHeight
      );
      stepVfx(vfxRef.current, dt);

      const terrainGrid = getTerrain2DForSnapshot(snap);
      if (!terrainRendererRef.current) {
        terrainRendererRef.current = new TerrainCanvasRenderer();
      }
      terrainRendererRef.current.sync(terrainGrid, snap.craters);

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const timeSec = nowMs / 1000;
        const dpr = canvas.width / screenW;
        const cam = cameraRef.current;
        const shakeX =
          cam.shakeIntensity > 0.2
            ? (Math.random() - 0.5) * cam.shakeIntensity * 2
            : 0;
        const shakeY =
          cam.shakeIntensity > 0.2
            ? (Math.random() - 0.5) * cam.shakeIntensity * 2
            : 0;

        ctx.save();
        ctx.scale(dpr, dpr);

        drawParallaxThemeBackdrop(
          ctx,
          snap.mapTheme,
          screenW,
          screenH,
          cam.x,
          cam.y,
          timeSec
        );

        // Enter zoomed world-space camera transform for ultrawide/2K support.
        ctx.save();
        ctx.scale(zoom, zoom);
        ctx.translate(-cam.x + shakeX, -cam.y + shakeY);

        terrainRendererRef.current.draw(
          ctx,
          snap.terrainWidth,
          snap.terrainHeight
        );
        drawAcidOcean(
          ctx,
          snap.terrainWidth,
          snap.terrainHeight,
          cam.x,
          effW,
          timeSec
        );

        for (const fighter of snap.fighters) {
          const isTurn =
            snap.phase === "aiming" && snap.activePlayerId === fighter.playerId;
          const recoilUntil = recoilMapRef.current.get(fighter.playerId) ?? 0;
          const recoilRatio =
            recoilUntil > nowMs ? Math.min(1, (recoilUntil - nowMs) / 260) : 0;

          drawAssembledCreature(ctx, {
            x: fighter.x,
            y: fighter.y,
            facing: fighter.facing,
            aimAngleDeg: fighter.aimAngleDeg,
            appearance: fighter.appearance,
            teamColor: fighter.teamColor,
            scale: 1,
            timeSec,
            vx: fighter.vx,
            vy: fighter.vy,
            grounded: fighter.grounded,
            recoilRatio,
            isAlive: fighter.hp > 0,
            isActiveTurn: isTurn,
            displayName: fighter.displayName,
            hp: fighter.hp,
            maxHp: fighter.maxHp,
          });

          if (isTurn && fighter.playerId === localIdRef.current) {
            drawAimPreview(ctx, fighter, chargeRef.current);
          }
        }

        for (const proj of activeProjectiles) {
          drawActiveProjectile(ctx, proj);
        }

        drawVfx(ctx, vfxRef.current);
        ctx.restore();
        ctx.restore();

        const miniCtx = minimapRef.current?.getContext("2d");
        if (miniCtx) {
          drawMinimap(miniCtx, snap, terrainGrid, cam, effW, effH);
        }
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    dragRef.current = {
      active: true,
      lastX: event.clientX,
      lastY: event.clientY,
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragRef.current.active || !cameraRef.current) {
      return;
    }
    const dx = dragRef.current.lastX - event.clientX;
    const dy = dragRef.current.lastY - event.clientY;
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;

    if (Math.abs(dx) + Math.abs(dy) < 1) {
      return;
    }

    const snap = snapshotRef.current;
    const { width: screenW, height: screenH } = viewportRef.current;
    const { zoom, viewW: effW, viewH: effH } = getEffectiveViewport(
      screenW,
      screenH,
      cameraRef.current.zoomFactor,
      snap.terrainWidth,
      snap.terrainHeight
    );
    cameraRef.current = panCameraManual(
      cameraRef.current,
      dx / zoom,
      dy / zoom,
      effW,
      effH,
      snap.terrainWidth,
      snap.terrainHeight
    );
    setIsScouting(true);
  }

  function handlePointerUp() {
    dragRef.current.active = false;
  }

  function handleMinimapClick(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!cameraRef.current || !minimapRef.current) {
      return;
    }
    const rect = minimapRef.current.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / rect.width;
    const relY = (event.clientY - rect.top) / rect.height;
    const snap = snapshotRef.current;
    const { width: screenW, height: screenH } = viewportRef.current;
    const { viewW: effW, viewH: effH } = getEffectiveViewport(
      screenW,
      screenH,
      cameraRef.current.zoomFactor,
      snap.terrainWidth,
      snap.terrainHeight
    );

    cameraRef.current = focusCameraOnPoint(
      cameraRef.current,
      relX * snap.terrainWidth,
      relY * snap.terrainHeight,
      effW,
      effH,
      snap.terrainWidth,
      snap.terrainHeight
    );
    setIsScouting(true);
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Tactical Minimap, Wheel Zoom indicator & Scouting hint */}
      <div className="pointer-events-auto absolute right-4 bottom-24 z-20 flex flex-col items-end gap-1.5 sm:bottom-28">
        <div className="flex flex-wrap justify-end gap-1.5">
          {zoomPercent !== 100 && (
            <button
              type="button"
              onClick={() => {
                if (cameraRef.current) {
                  cameraRef.current = recenterCamera(cameraRef.current, true);
                  setZoomPercent(100);
                }
              }}
              className="border border-[#52FF2E]/60 bg-[#15151A]/90 px-3 py-1 font-mono text-[11px] font-bold text-[#52FF2E] shadow-lg hover:bg-[#52FF2E]/15"
            >
              Zoom {zoomPercent}% · Restablecer
            </button>
          )}
          {isScouting && (
            <button
              type="button"
              onClick={() => {
                if (cameraRef.current) {
                  cameraRef.current = recenterCamera(cameraRef.current, false);
                  setIsScouting(false);
                }
              }}
              className="border border-[#D47E3F]/60 bg-[#15151A]/90 px-3 py-1 font-mono text-[11px] font-bold text-[#EB9C5C] shadow-lg hover:bg-[#D47E3F]/15"
            >
              Camara libre · Volver al atacante
            </button>
          )}
        </div>
        <div className="overflow-hidden border border-[#D47E3F]/40 bg-[#15151A]/90 p-1 shadow-2xl backdrop-blur">
          <canvas
            ref={minimapRef}
            width={MINIMAP_WIDTH}
            height={MINIMAP_HEIGHT}
            onClick={handleMinimapClick}
            title="Haz clic en el minimapa o usa la rueda del raton para hacer zoom"
            className="h-[74px] w-[180px] cursor-pointer sm:h-[90px] sm:w-[220px]"
          />
          <div className="mt-0.5 text-center font-mono text-[9px] font-semibold tracking-wider text-[#8E8D86]">
            MINIMAPA · RUEDA: ZOOM · ARRASTRA PARA EXPLORAR
          </div>
        </div>
      </div>
    </div>
  );
}
