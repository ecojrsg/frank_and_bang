// @Author: Jonathan Serna
// @Date:   2026-11-23 20:57:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:51:00

/**
 * Pure combat damage and victory resolution rules for Frank and Bang.
 */

import { getTraitBonus } from "./statsCalculator";
import type { DamageEvent, FighterState, SpecialTrait, TeamId } from "./types";

export const BASE_GRENADE_BLAST_RADIUS = 56;
const DIRECT_HIT_THRESHOLD_RATIO = 0.4;
const MIN_DAMAGE = 1;
const FIGHTER_TORSO_CENTER_Y = 24;

/**
 * Calculate effective damage after defense mitigation, splash falloff,
 * and optional projectile damage scaling.
 *
 * Example: 20 ATK vs 5 DEF on a direct hit (ratio 1.0) deals exactly 15 damage.
 */
export function calculateDamage(
  attackerAtk: number,
  defenderDef: number,
  splashRatio: number = 1,
  splashResistPct: number = 0,
  damageMultiplier: number = 1
): number {
  const clampedSplash = Math.max(0, Math.min(1, splashRatio));
  if (clampedSplash === 0) {
    return 0;
  }

  const baseHit = Math.max(MIN_DAMAGE, attackerAtk - defenderDef);
  const isSplash = clampedSplash < 1;
  const resistMultiplier = isSplash
    ? Math.max(0.25, 1 - splashResistPct / 100)
    : 1;
  const scaledDamage =
    baseHit * clampedSplash * resistMultiplier * Math.max(0.1, damageMultiplier);

  return Math.max(MIN_DAMAGE, Math.round(scaledDamage));
}

/**
 * Compute effective projectile blast radius from a base radius and unique traits.
 */
export function computeBlastRadius(
  traits: SpecialTrait[],
  baseBlastRadius: number = BASE_GRENADE_BLAST_RADIUS
): number {
  const bonusPct = getTraitBonus(traits, "blast_radius_pct");
  return Math.round(baseBlastRadius * (1 + bonusPct / 100));
}

/**
 * Apply explosion damage to all fighters within the blast radius and return
 * both updated fighter snapshots and individual damage events.
 */
export function applyExplosionDamage(
  fighters: FighterState[],
  impactX: number,
  impactY: number,
  blastRadius: number,
  attackerAtk: number,
  damageMultiplier: number = 1
): { updatedFighters: FighterState[]; damages: DamageEvent[] } {
  const damages: DamageEvent[] = [];
  const updatedFighters = fighters.map((fighter) => {
    const distance = Math.hypot(
      fighter.x - impactX,
      fighter.y - FIGHTER_TORSO_CENTER_Y - impactY
    );
    if (distance > blastRadius || fighter.hp <= 0) {
      return fighter;
    }

    const directHit = distance <= blastRadius * DIRECT_HIT_THRESHOLD_RATIO;
    const splashRatio = directHit
      ? 1
      : Math.max(0.45, 1 - (distance / blastRadius) * 0.55);
    const splashResistPct = getTraitBonus(fighter.activeTraits, "splash_resist_pct");
    const damage = calculateDamage(
      attackerAtk,
      fighter.defense,
      splashRatio,
      splashResistPct,
      damageMultiplier
    );
    const remainingHp = Math.max(0, fighter.hp - damage);

    damages.push({
      targetPlayerId: fighter.playerId,
      damage,
      remainingHp,
      directHit,
    });

    return { ...fighter, hp: remainingHp };
  });

  return { updatedFighters, damages };
}

/**
 * Determine the winner player ID when at most one fighter remains standing.
 */
export function determineWinner(fighters: FighterState[]): string | null {
  const alive = fighters.filter((fighter) => fighter.hp > 0);
  if (alive.length === 1) {
    return alive[0].playerId;
  }
  if (alive.length === 0 && fighters.length > 0) {
    return fighters[0].playerId;
  }
  return null;
}

/**
 * Determine the winning team when all members of the opposing team reach 0 HP.
 */
export function determineWinningTeam(fighters: FighterState[]): TeamId | null {
  const aliveTeam1 = fighters.some(
    (fighter) => fighter.teamId === "team1" && fighter.hp > 0
  );
  const aliveTeam2 = fighters.some(
    (fighter) => fighter.teamId === "team2" && fighter.hp > 0
  );

  if (aliveTeam1 && !aliveTeam2) {
    return "team1";
  }
  if (aliveTeam2 && !aliveTeam1) {
    return "team2";
  }
  if (!aliveTeam1 && !aliveTeam2 && fighters.length > 0) {
    return fighters[0].teamId;
  }
  return null;
}
