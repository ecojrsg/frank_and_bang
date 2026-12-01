// @Author: Jonathan Serna
// @Date:   2026-11-23 22:00:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:54:00

/**
 * Shared modular 2.5D Canvas creature renderer used in Victor's Laboratory,
 * the Main Menu, Match Lobbies, and the 2D Battlefield Arena.
 * Renders /anatomy 2.5D sprites hosted in Supabase Storage over an articulated
 * rig with automatic Bio-Industrial procedural fallbacks for future parts.
 */

import type { CreatureAppearance, Loadout, PartRarity } from "@/domain/types";

import { computeCreaturePose, CREATURE_RIG } from "./creatureRig";
import { getCachedSprite, preloadAppearanceSprites } from "./spriteCache";

export interface DrawCreatureOptions {
  x: number;
  y: number;
  facing: 1 | -1;
  aimAngleDeg: number;
  appearance: CreatureAppearance;
  teamColor: string;
  scale?: number;
  timeSec?: number;
  vx?: number;
  vy?: number;
  grounded?: boolean;
  recoilRatio?: number;
  isAlive?: boolean;
  isActiveTurn?: boolean;
  displayName?: string;
  hp?: number;
  maxHp?: number;
}

const RARITY_ACCENT: Record<PartRarity, string> = {
  normal: "#B0AEA6",
  rare: "#EB9C5C",
  unique: "#52FF2E",
};

/**
 * Build a compact serializable CreatureAppearance from a 4- or 5-part Loadout,
 * preserving optional Supabase Storage sprite URLs & projectile configuration.
 */
export function buildAppearanceFromLoadout(loadout: Loadout): CreatureAppearance {
  return {
    headId: loadout.head.id,
    torsoId: loadout.torso.id,
    armsId: loadout.arms.id,
    legsId: loadout.legs.id,
    headRarity: loadout.head.rarity,
    torsoRarity: loadout.torso.rarity,
    armsRarity: loadout.arms.rarity,
    legsRarity: loadout.legs.rarity,
    headSpriteUrl: loadout.head.spriteUrl ?? null,
    torsoSpriteUrl: loadout.torso.spriteUrl ?? null,
    armsSpriteUrl: loadout.arms.spriteUrl ?? null,
    legsSpriteUrl: loadout.legs.spriteUrl ?? null,
    projectileId: loadout.projectile?.id ?? "proj_frank_bomb",
    projectileName: loadout.projectile?.name ?? "Bomba Frankenstein",
    projectileRarity: loadout.projectile?.rarity ?? "normal",
    projectileSpriteUrl: loadout.projectile?.spriteUrl ?? null,
    projectileConfig: loadout.projectile?.projectileConfig ?? null,
  };
}

/**
 * Draw the rear stabilizing mechanical arm behind the torso.
 */
function drawRearStabilizerArm(
  ctx: CanvasRenderingContext2D,
  walkCycle: number
) {
  const { x: sx, y: sy } = CREATURE_RIG.shoulderRear;
  const swing = walkCycle * 2.5;

  ctx.save();
  ctx.strokeStyle = "#4A4D5C";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - 7 - swing * 0.4, sy + 8);
  ctx.stroke();

  ctx.fillStyle = "#D47E3F";
  ctx.beginPath();
  ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Procedural Bio-Industrial fallback for legs when a sprite is loading or NULL.
 */
function drawProceduralLegsFallback(
  ctx: CanvasRenderingContext2D,
  legsId: string,
  rarity: PartRarity,
  timeSec: number,
  walkCycle: number
) {
  const accent = RARITY_ACCENT[rarity];
  const stride = walkCycle * 2.2;
  ctx.lineCap = "round";

  if (legsId === "legs_coil_springs") {
    for (const [idx, side] of [-7, 7].entries()) {
      const footShift = idx === 0 ? -stride : stride;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(side, -18);
      ctx.lineTo(side - 3, -13.5);
      ctx.lineTo(side + 3, -9);
      ctx.lineTo(side - 3, -4.5);
      ctx.lineTo(side + footShift, -1);
      ctx.stroke();

      ctx.fillStyle = "#1B1C22";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.fillRect(side - 5 + footShift, -3.5, 10, 3.5);
      ctx.strokeRect(side - 5 + footShift, -3.5, 10, 3.5);
    }
    return;
  }

  if (legsId === "legs_hydraulic_walkers") {
    const pistonPulse = Math.sin(timeSec * 3.5) * 0.6;
    for (const [idx, side] of [-8, 8].entries()) {
      const footShift = idx === 0 ? -stride : stride;
      ctx.fillStyle = "#1E2028";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.fillRect(side - 4, -18, 8, 14);
      ctx.strokeRect(side - 4, -18, 8, 14);
      ctx.fillStyle = accent;
      ctx.fillRect(side - 6 + footShift, -4 + pistonPulse * 0.3, 12, 4);
    }
    return;
  }

  // Default / legs_peg_struts fallback.
  ctx.strokeStyle = "#8E8D86";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-4, -18);
  ctx.lineTo(-7 - stride, -2);
  ctx.moveTo(4, -18);
  ctx.lineTo(7 + stride, -2);
  ctx.stroke();

  ctx.fillStyle = "#22242C";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.fillRect(-10 - stride, -4, 7.5, 4);
  ctx.strokeRect(-10 - stride, -4, 7.5, 4);
  ctx.fillRect(2.5 + stride, -4, 7.5, 4);
  ctx.strokeRect(2.5 + stride, -4, 7.5, 4);
}

/**
 * Draw the legs module using the cached /anatomy sprite or procedural fallback.
 */
function drawLegsModule(
  ctx: CanvasRenderingContext2D,
  appearance: CreatureAppearance,
  timeSec: number,
  walkCycle: number,
  jumpSquashY: number
) {
  const sprite = getCachedSprite(appearance.legsSpriteUrl);
  if (sprite) {
    const box = CREATURE_RIG.spriteBoxes.legs;
    const bounceY = Math.abs(walkCycle) * -1.4 + jumpSquashY * 0.4;
    ctx.drawImage(sprite, box.x, box.y + bounceY, box.w, box.h);
    return;
  }

  drawProceduralLegsFallback(
    ctx,
    appearance.legsId,
    appearance.legsRarity,
    timeSec,
    walkCycle
  );
}

/**
 * Procedural Bio-Industrial fallback for torso when sprite is loading or NULL.
 */
function drawProceduralTorsoFallback(
  ctx: CanvasRenderingContext2D,
  torsoId: string,
  rarity: PartRarity,
  teamColor: string,
  timeSec: number
) {
  const accent = RARITY_ACCENT[rarity];

  if (torsoId === "torso_boiler_plate") {
    ctx.fillStyle = "#22242C";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-12, -38, 24, 21, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#4A4D5C";
    ctx.fillRect(-10, -43, 4, 6);
    ctx.beginPath();
    ctx.arc(2, -27, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#D47E3F";
    ctx.fill();
    ctx.strokeStyle = "#EB9C5C";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    return;
  }

  if (torsoId === "torso_reactor_core") {
    const glow = 0.65 + Math.sin(timeSec * 5) * 0.25;
    ctx.fillStyle = "#1B1C22";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-13, -38);
    ctx.lineTo(13, -38);
    ctx.lineTo(10, -17);
    ctx.lineTo(-10, -17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(2, -27, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(82, 255, 46, ${glow.toFixed(2)})`;
    ctx.fill();
    ctx.strokeStyle = "#ECEAE4";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    return;
  }

  // Default / torso_canvas_ribcage fallback.
  ctx.fillStyle = "#1E2028";
  ctx.strokeStyle = rarity === "normal" ? teamColor : accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-10, -38, 20, 21, 4);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#B0AEA6";
  ctx.lineWidth = 1.4;
  for (const ry of [-33, -28, -23]) {
    ctx.beginPath();
    ctx.moveTo(-6, ry);
    ctx.lineTo(6, ry);
    ctx.stroke();
  }
}

/**
 * Draw the torso module using the cached /anatomy sprite or procedural fallback,
 * accented with a subtle team-color chassis beacon for instant team readability.
 */
function drawTorsoModule(
  ctx: CanvasRenderingContext2D,
  appearance: CreatureAppearance,
  teamColor: string,
  timeSec: number
) {
  const sprite = getCachedSprite(appearance.torsoSpriteUrl);
  if (sprite) {
    const box = CREATURE_RIG.spriteBoxes.torso;
    ctx.drawImage(sprite, box.x, box.y, box.w, box.h);
  } else {
    drawProceduralTorsoFallback(
      ctx,
      appearance.torsoId,
      appearance.torsoRarity,
      teamColor,
      timeSec
    );
  }

  // Team identification chassis beacon on the lower chest plate.
  ctx.save();
  ctx.fillStyle = teamColor;
  ctx.strokeStyle = "#141418";
  ctx.lineWidth = 1;
  ctx.fillRect(-3, -25, 7, 3.5);
  ctx.strokeRect(-3, -25, 7, 3.5);
  ctx.restore();
}

/**
 * Draw a machined graphite & copper neck piston/collar joining torso to head.
 */
function drawNeckCollar(ctx: CanvasRenderingContext2D) {
  const { x: neckX } = CREATURE_RIG.neck;
  ctx.save();
  ctx.fillStyle = "#22242C";
  ctx.strokeStyle = "#4A4D5C";
  ctx.lineWidth = 1.2;
  ctx.fillRect(neckX - 3.5, -42, 7, 6);
  ctx.strokeRect(neckX - 3.5, -42, 7, 6);

  ctx.fillStyle = "#D47E3F";
  ctx.fillRect(neckX - 4.5, -39.5, 9, 2);
  ctx.restore();
}

/**
 * Procedural Bio-Industrial fallback for head when sprite is loading or NULL.
 */
function drawProceduralHeadFallback(
  ctx: CanvasRenderingContext2D,
  headId: string,
  rarity: PartRarity,
  timeSec: number
) {
  const accent = RARITY_ACCENT[rarity];

  if (headId === "head_brass_visor") {
    ctx.fillStyle = "#1E2028";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-9, -15, 19, 15, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#58C4FF";
    ctx.fillRect(0, -11, 11, 5);
    ctx.strokeStyle = "#BAE6FD";
    ctx.lineWidth = 1.1;
    ctx.strokeRect(0, -11, 11, 5);
    return;
  }

  if (headId === "head_voltaic_crown") {
    ctx.fillStyle = "#16171D";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-9, -14, 18, 14, 4);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#B0AEA6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, -14);
    ctx.lineTo(-6, -22);
    ctx.moveTo(5, -14);
    ctx.lineTo(6, -22);
    ctx.stroke();

    const pulse = 0.65 + Math.sin(timeSec * 8) * 0.35;
    ctx.fillStyle = `rgba(82, 255, 46, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-6, -23, 2.4, 0, Math.PI * 2);
    ctx.arc(6, -23, 2.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#52FF2E";
    ctx.fillRect(1, -9, 5, 3);
    return;
  }

  // Default / head_stitch_skull fallback.
  ctx.fillStyle = "#16171D";
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-8.5, -14, 17, 14, 4);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#B0AEA6";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-11.5, -6);
  ctx.lineTo(-8.5, -6);
  ctx.moveTo(8.5, -6);
  ctx.lineTo(11.5, -6);
  ctx.stroke();

  ctx.fillStyle = "#52FF2E";
  ctx.fillRect(1.5, -9, 3.2, 3.2);
}

/**
 * Draw the head module pivoted at the neck anchor with subtle aim tilt.
 */
function drawHeadModule(
  ctx: CanvasRenderingContext2D,
  appearance: CreatureAppearance,
  headTiltRad: number,
  timeSec: number
) {
  const { x: neckX, y: neckY } = CREATURE_RIG.neck;
  const sprite = getCachedSprite(appearance.headSpriteUrl);

  ctx.save();
  ctx.translate(neckX, neckY);
  ctx.rotate(headTiltRad);

  if (sprite) {
    const box = CREATURE_RIG.spriteBoxes.head;
    ctx.drawImage(
      sprite,
      box.x - neckX,
      box.y - neckY,
      box.w,
      box.h
    );
  } else {
    drawProceduralHeadFallback(
      ctx,
      appearance.headId,
      appearance.headRarity,
      timeSec
    );
  }

  ctx.restore();
}

/**
 * Procedural Bio-Industrial fallback for the aiming arm module.
 */
function drawProceduralArmFallback(
  ctx: CanvasRenderingContext2D,
  armsId: string,
  rarity: PartRarity,
  timeSec: number
) {
  const accent = RARITY_ACCENT[rarity];

  if (armsId === "arms_pneumatic_piston") {
    ctx.fillStyle = "#22242C";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.fillRect(0, -3.5, 14, 7);
    ctx.strokeRect(0, -3.5, 14, 7);
    ctx.fillStyle = "#58C4FF";
    ctx.fillRect(14, -2, 7, 4);
    return;
  }

  if (armsId === "arms_tesla_catapult") {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(20, -3.5);
    ctx.moveTo(0, 3.5);
    ctx.lineTo(20, 3.5);
    ctx.stroke();

    const spark = 0.6 + Math.sin(timeSec * 9) * 0.35;
    ctx.strokeStyle = `rgba(82, 255, 46, ${spark.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(21, 0, 5.5, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  // Default / arms_copper_hook fallback.
  ctx.strokeStyle = "#D47E3F";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(16, 0);
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(20, 0, 4, -Math.PI * 0.6, Math.PI * 0.6);
  ctx.stroke();
}

/**
 * Draw the front aiming arm rotated around shoulderFront with firing recoil.
 */
function drawFrontAimingArm(
  ctx: CanvasRenderingContext2D,
  appearance: CreatureAppearance,
  armAimRad: number,
  armRecoilPx: number,
  timeSec: number
) {
  const { x: shoulderX, y: shoulderY } = CREATURE_RIG.shoulderFront;
  const sprite = getCachedSprite(appearance.armsSpriteUrl);

  ctx.save();
  ctx.translate(shoulderX, shoulderY);
  ctx.rotate(armAimRad);
  ctx.translate(-armRecoilPx, 0);

  if (sprite) {
    const box = CREATURE_RIG.spriteBoxes.arms;
    ctx.drawImage(sprite, box.x, box.y, box.w, box.h);
  } else {
    drawProceduralArmFallback(
      ctx,
      appearance.armsId,
      appearance.armsRarity,
      timeSec
    );
  }

  // Held projectile sprite or procedural muzzle warhead aligned with CREATURE_RIG.muzzleOffset.
  const muzzleX = CREATURE_RIG.muzzleOffset.x;
  const projSprite = getCachedSprite(appearance.projectileSpriteUrl);
  const archetype = appearance.projectileConfig?.archetype ?? "bomb";

  if (projSprite) {
    ctx.drawImage(projSprite, muzzleX - 9, -6, 18, 12);
  } else if (archetype === "missile") {
    ctx.fillStyle = "#D47E3F";
    ctx.strokeStyle = "#ECEAE4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(muzzleX - 6, -3);
    ctx.lineTo(muzzleX + 4, -3);
    ctx.lineTo(muzzleX + 8, 0);
    ctx.lineTo(muzzleX + 4, 3);
    ctx.lineTo(muzzleX - 6, 3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (archetype === "cluster") {
    const pulse = 0.78 + Math.sin(timeSec * 8) * 0.22;
    ctx.fillStyle = `rgba(82, 255, 46, ${pulse.toFixed(2)})`;
    ctx.strokeStyle = "#ECEAE4";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(muzzleX, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(muzzleX, 0, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = "#EB9C5C";
    ctx.fill();
    ctx.strokeStyle = "#141418";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Render an assembled 4-part Bio-Industrial creature at world/canvas
 * coordinates (x, y) where y is ground contact at the feet.
 */
export function drawAssembledCreature(
  ctx: CanvasRenderingContext2D,
  options: DrawCreatureOptions
) {
  const {
    x,
    y,
    facing,
    aimAngleDeg,
    appearance,
    teamColor,
    scale = 1,
    timeSec = 0,
    vx = 0,
    vy = 0,
    grounded = true,
    recoilRatio = 0,
    isAlive = true,
    isActiveTurn = false,
    displayName,
    hp,
    maxHp,
  } = options;

  preloadAppearanceSprites(appearance);

  if (!isAlive) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#1B1C22";
    ctx.strokeStyle = "#D47E3F";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-13, -24, 26, 24, [6, 6, 1, 1]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ECEAE4";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "center";
    ctx.fillText("KO", 0, -8);
    ctx.restore();
    return;
  }

  const pose = computeCreaturePose({
    timeSec,
    aimAngleDeg,
    vx,
    vy,
    grounded,
    recoilRatio,
  });

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // Ground contact shadow + subtle team color ring.
  ctx.fillStyle = "rgba(10, 11, 15, 0.55)";
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 16, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = isActiveTurn ? 0.85 : 0.4;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 17, 4.6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Active turn indicator arrow above head.
  if (isActiveTurn) {
    const bob = Math.sin(timeSec * 5) * 3;
    ctx.fillStyle = "#52FF2E";
    ctx.strokeStyle = "#141418";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -66 + bob);
    ctx.lineTo(-6, -75 + bob);
    ctx.lineTo(6, -75 + bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Flip horizontally to match facing (+1 right, -1 left).
  ctx.save();
  ctx.scale(facing, 1);

  drawLegsModule(
    ctx,
    appearance,
    timeSec,
    pose.walkCycle,
    pose.jumpSquashY
  );

  ctx.save();
  ctx.translate(0, pose.breatheY + pose.jumpSquashY);
  drawRearStabilizerArm(ctx, pose.walkCycle);
  drawTorsoModule(ctx, appearance, teamColor, timeSec);
  drawNeckCollar(ctx);
  drawHeadModule(ctx, appearance, pose.headTiltRad, timeSec);
  drawFrontAimingArm(
    ctx,
    appearance,
    pose.armAimRad,
    pose.armRecoilPx,
    timeSec
  );
  ctx.restore();

  ctx.restore();

  // Floating HUD bar & player name when HP is supplied.
  if (displayName !== undefined && hp !== undefined && maxHp !== undefined) {
    const barWidth = 56;
    const hpRatio = Math.max(0, Math.min(1, hp / maxHp));
    ctx.fillStyle = "rgba(20, 20, 24, 0.9)";
    ctx.fillRect(-barWidth / 2 - 1, -65, barWidth + 2, 7);
    ctx.strokeStyle = "rgba(212, 126, 63, 0.55)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-barWidth / 2 - 1, -65, barWidth + 2, 7);

    ctx.fillStyle = hpRatio > 0.35 ? teamColor : "#E84A5F";
    ctx.fillRect(-barWidth / 2, -64, barWidth * hpRatio, 5);

    ctx.fillStyle = "#ECEAE4";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${displayName} (${hp})`, 0, -69);
  }

  ctx.restore();
}
