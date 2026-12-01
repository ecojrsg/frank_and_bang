// @Author: Jonathan Serna
// @Date:   2026-11-30 20:58:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:06:30

/**
 * Pure skeletal anchors, sprite placement boxes, and kinematic pose solver for
 * assembled 2.5D Bio-Industrial creatures. Framework-free so Vitest can verify
 * joint alignment and motion bounds directly.
 */

export interface RigPoint {
  x: number;
  y: number;
}

export interface SpriteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const CREATURE_RIG = {
  hip: { x: 0, y: -18 } satisfies RigPoint,
  torso: { x: 0, y: -28 } satisfies RigPoint,
  neck: { x: 1, y: -39.5 } satisfies RigPoint,
  shoulderFront: { x: 2, y: -33 } satisfies RigPoint,
  shoulderRear: { x: -9, y: -32 } satisfies RigPoint,
  muzzleOffset: { x: 23, y: 0 } satisfies RigPoint,
  spriteBoxes: {
    legs: { x: -18, y: -23.5, w: 36, h: 27.5 } satisfies SpriteBox,
    torso: { x: -19, y: -47, w: 38, h: 35 } satisfies SpriteBox,
    head: { x: -13, y: -61, w: 28, h: 25.5 } satisfies SpriteBox,
    arms: { x: -6.5, y: -9, w: 36, h: 18 } satisfies SpriteBox,
  },
} as const;

export interface PoseInput {
  timeSec: number;
  aimAngleDeg: number;
  vx?: number;
  vy?: number;
  grounded?: boolean;
  recoilRatio?: number;
}

export interface CreaturePose {
  breatheY: number;
  walkCycle: number;
  jumpSquashY: number;
  headTiltRad: number;
  armAimRad: number;
  armRecoilPx: number;
  muzzleLocal: RigPoint;
}

/**
 * Compute deterministic skeletal animation offsets and muzzle position for a frame.
 */
export function computeCreaturePose({
  timeSec,
  aimAngleDeg,
  vx = 0,
  vy = 0,
  grounded = true,
  recoilRatio = 0,
}: PoseInput): CreaturePose {
  const breatheY = Math.sin(timeSec * 3.1) * 0.9;
  const isMoving = grounded && Math.abs(vx) > 2;
  const walkCycle = isMoving ? Math.sin(timeSec * 15) : 0;
  const jumpSquashY = grounded
    ? 0
    : Math.max(-2.5, Math.min(2.5, vy * 0.006));

  const clampedTiltDeg = Math.max(-18, Math.min(22, (aimAngleDeg - 35) * 0.32));
  const headTiltRad = (-clampedTiltDeg * Math.PI) / 180;
  const armAimRad = (-aimAngleDeg * Math.PI) / 180;

  const clampedRecoil = Math.max(0, Math.min(1, recoilRatio));
  const armRecoilPx = clampedRecoil * 5.5;
  const reach = CREATURE_RIG.muzzleOffset.x - armRecoilPx;

  const muzzleLocal: RigPoint = {
    x: CREATURE_RIG.shoulderFront.x + Math.cos(armAimRad) * reach,
    y:
      CREATURE_RIG.shoulderFront.y +
      breatheY +
      jumpSquashY +
      Math.sin(armAimRad) * reach,
  };

  return {
    breatheY,
    walkCycle,
    jumpSquashY,
    headTiltRad,
    armAimRad,
    armRecoilPx,
    muzzleLocal,
  };
}
