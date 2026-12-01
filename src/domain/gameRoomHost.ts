// @Author: Jonathan Serna
// @Date:   2026-11-23 20:57:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 21:52:00

/**
 * Pure Host-Authoritative match state machine for Frank and Bang.
 * Supports 1v1 and 2v2 (up to 4 players), 2D destructible Worms maps,
 * multi-projectile ballistics (bomb, demolition missile, voltaic cluster),
 * continuous gravity with instant acid/out-of-bounds death, and turn orchestration.
 */

import { applyExplosionDamage, determineWinningTeam } from "./combatEngine";
import {
  checkGrenadeImpact,
  createClusterSubProjectiles,
  createGrenadeProjectile,
  GRAVITY_PX_PER_SEC2,
  stepGrenadeProjectile,
} from "./physicsEngine";
import { getTraitBonus } from "./statsCalculator";
import {
  ACID_HEIGHT_PX,
  buildTerrain2D,
  generateSpawnPoints2D,
  getTerrain2DForSnapshot,
  hasSolidSupport,
  isSolidAt,
  resolveMapArchetype,
  resolveMapTheme,
  resolveStepMove2D,
  type Terrain2DGrid,
} from "./terrain2d";
import { getArenaDimensions } from "./terrainEngine";
import type {
  CreatureAppearance,
  CreatureStats,
  ExplosionEvent,
  FighterState,
  GrenadeProjectile,
  HazardDeathEvent,
  MapArchetypeSelection,
  MatchSnapshot,
  PartRarity,
  PlayerCommand,
  TeamConfig,
  TeamId,
} from "./types";

export const BASE_TURN_SECONDS = 20;
const MOVE_STEP_PX = 14;
const MOVE_ENERGY_COST = 5;
const AIR_MOVE_VX_DELTA = 45;
const JUMP_VY = -340;
const JUMP_FORWARD_VX = 135;
const JUMP_ENERGY_COST = 12;
const MAX_CLIMB_HEIGHT_PX = 26;
const ARENA_PADDING_PX = 16;

export interface MatchParticipantInput {
  playerId: string;
  displayName: string;
  role: "host" | "guest";
  teamId: TeamId;
  stats: CreatureStats;
  rarityAccent: PartRarity;
  appearance: CreatureAppearance;
}

/**
 * Compute turn duration in seconds including any unique turn-time trait.
 */
export function getTurnDurationSeconds(fighter: FighterState): number {
  return BASE_TURN_SECONDS + getTraitBonus(fighter.activeTraits, "turn_time_bonus");
}

function buildInterleavedParticipants(
  participants: MatchParticipantInput[]
): MatchParticipantInput[] {
  const team1 = participants.filter((p) => p.teamId === "team1");
  const team2 = participants.filter((p) => p.teamId === "team2");
  const ordered: MatchParticipantInput[] = [];
  const maxLen = Math.max(team1.length, team2.length);

  for (let i = 0; i < maxLen; i++) {
    if (team1[i]) {
      ordered.push(team1[i]);
    }
    if (team2[i]) {
      ordered.push(team2[i]);
    }
  }

  return ordered;
}

/**
 * Build the initial authoritative match snapshot for 2 (1v1) or 4 (2v2) players
 * on a deterministic 2D Worms terrain archetype and Bio-Industrial theme.
 */
export function createInitialMatchState(
  roomCode: string,
  terrainSeed: number,
  participants: MatchParticipantInput[],
  teams: Record<TeamId, TeamConfig>,
  mapArchetypeSelection: MapArchetypeSelection = "random"
): MatchSnapshot {
  const { width: arenaWidth, height: arenaHeight } = getArenaDimensions(
    participants.length
  );
  const mapArchetype = resolveMapArchetype(mapArchetypeSelection, terrainSeed);
  const mapTheme = resolveMapTheme(mapArchetype, terrainSeed);
  const grid = buildTerrain2D(
    arenaWidth,
    arenaHeight,
    terrainSeed,
    mapArchetype,
    [],
    mapTheme
  );
  const ordered = buildInterleavedParticipants(participants);
  const spawns = generateSpawnPoints2D(grid, ordered.length, terrainSeed);

  const fighters: FighterState[] = ordered.map((participant, index) => {
    const spawn = spawns[index] ?? {
      x: Math.round(arenaWidth * 0.5),
      y: Math.round(arenaHeight * 0.5),
    };
    const teamConfig = teams[participant.teamId];

    return {
      playerId: participant.playerId,
      displayName: participant.displayName,
      role: participant.role,
      teamId: participant.teamId,
      teamColor: teamConfig.hex,
      teamName: teamConfig.name,
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      grounded: true,
      facing: 1,
      aimAngleDeg: 45,
      hp: participant.stats.maxHp,
      maxHp: participant.stats.maxHp,
      attack: participant.stats.attack,
      defense: participant.stats.defense,
      mobility: participant.stats.mobility,
      moveEnergyLeft: participant.stats.mobility,
      activeTraits: participant.stats.activeTraits,
      rarityAccent: participant.rarityAccent,
      appearance: participant.appearance,
    };
  });

  // Orient each fighter toward their nearest opponent at match start.
  for (const fighter of fighters) {
    const enemies = fighters.filter((other) => other.teamId !== fighter.teamId);
    let nearestX = arenaWidth / 2;
    let bestDistance = Infinity;
    for (const enemy of enemies) {
      const dist = Math.abs(enemy.x - fighter.x);
      if (dist < bestDistance) {
        bestDistance = dist;
        nearestX = enemy.x;
      }
    }
    fighter.facing = nearestX >= fighter.x ? 1 : -1;
  }

  const firstFighter = fighters[0];
  return {
    roomCode,
    phase: "aiming",
    turnNumber: 1,
    activePlayerId: firstFighter.playerId,
    turnSecondsLeft: getTurnDurationSeconds(firstFighter),
    terrainSeed,
    mapArchetype,
    mapTheme,
    terrainWidth: arenaWidth,
    terrainHeight: arenaHeight,
    craters: [],
    heightMap: [],
    teams,
    fighters,
    projectile: null,
    projectiles: [],
    lastExplosion: null,
    lastHazardDeath: null,
    winnerPlayerId: null,
    winnerTeamId: null,
  };
}

/**
 * Switch to the next alive fighter in interleaved team order and refresh energy.
 */
export function advanceHostTurn(snapshot: MatchSnapshot): MatchSnapshot {
  if (snapshot.phase === "finished" || snapshot.fighters.length === 0) {
    return snapshot;
  }

  const currentIndex = snapshot.fighters.findIndex(
    (f) => f.playerId === snapshot.activePlayerId
  );
  let nextFighter = snapshot.fighters[0];

  for (let offset = 1; offset <= snapshot.fighters.length; offset++) {
    const candidate =
      snapshot.fighters[(Math.max(0, currentIndex) + offset) % snapshot.fighters.length];
    if (candidate.hp > 0) {
      nextFighter = candidate;
      break;
    }
  }

  const refreshedFighters = snapshot.fighters.map((fighter) =>
    fighter.playerId === nextFighter.playerId
      ? { ...fighter, moveEnergyLeft: fighter.mobility }
      : fighter
  );

  return {
    ...snapshot,
    phase: "aiming",
    turnNumber: snapshot.turnNumber + 1,
    activePlayerId: nextFighter.playerId,
    turnSecondsLeft: getTurnDurationSeconds(nextFighter),
    fighters: refreshedFighters,
    projectile: null,
    projectiles: [],
  };
}

/**
 * Apply one player command (move, jump, aim, or fire) during their active turn.
 */
export function applyPlayerCommand(
  snapshot: MatchSnapshot,
  playerId: string,
  command: PlayerCommand
): MatchSnapshot {
  if (snapshot.phase !== "aiming" || snapshot.activePlayerId !== playerId) {
    return snapshot;
  }

  const activeFighter = snapshot.fighters.find((f) => f.playerId === playerId);
  if (!activeFighter || activeFighter.hp <= 0) {
    return snapshot;
  }

  if (command.type === "aim") {
    const clampedAngle = Math.max(10, Math.min(85, Math.round(command.angleDeg)));
    return {
      ...snapshot,
      fighters: snapshot.fighters.map((f) =>
        f.playerId === playerId ? { ...f, aimAngleDeg: clampedAngle } : f
      ),
    };
  }

  const grid = getTerrain2DForSnapshot(snapshot);

  if (command.type === "jump") {
    if (
      !activeFighter.grounded ||
      activeFighter.moveEnergyLeft < JUMP_ENERGY_COST ||
      isSolidAt(grid, activeFighter.x, activeFighter.y - 46)
    ) {
      return snapshot;
    }

    return {
      ...snapshot,
      fighters: snapshot.fighters.map((f) =>
        f.playerId === playerId
          ? {
              ...f,
              y: f.y - 2,
              vx: f.facing * JUMP_FORWARD_VX,
              vy: JUMP_VY,
              grounded: false,
              moveEnergyLeft: f.moveEnergyLeft - JUMP_ENERGY_COST,
            }
          : f
      ),
    };
  }

  if (command.type === "move") {
    if (activeFighter.moveEnergyLeft < MOVE_ENERGY_COST) {
      return snapshot;
    }

    // Allow gentle mid-air horizontal steering while jumping or falling.
    if (!activeFighter.grounded) {
      return {
        ...snapshot,
        fighters: snapshot.fighters.map((f) =>
          f.playerId === playerId
            ? {
                ...f,
                facing: command.direction,
                vx: Math.max(
                  -180,
                  Math.min(180, f.vx + command.direction * AIR_MOVE_VX_DELTA)
                ),
                moveEnergyLeft: f.moveEnergyLeft - MOVE_ENERGY_COST,
              }
            : f
        ),
      };
    }

    const candidateX = Math.max(
      ARENA_PADDING_PX,
      Math.min(
        snapshot.terrainWidth - ARENA_PADDING_PX,
        activeFighter.x + command.direction * MOVE_STEP_PX
      )
    );

    const stepResult = resolveStepMove2D(
      grid,
      activeFighter.x,
      activeFighter.y,
      candidateX,
      MAX_CLIMB_HEIGHT_PX
    );

    return {
      ...snapshot,
      fighters: snapshot.fighters.map((f) =>
        f.playerId === playerId
          ? {
              ...f,
              x: stepResult.x,
              y: stepResult.y,
              grounded: stepResult.grounded,
              facing: command.direction,
              moveEnergyLeft: stepResult.moved
                ? f.moveEnergyLeft - MOVE_ENERGY_COST
                : f.moveEnergyLeft,
            }
          : f
      ),
    };
  }

  // Launch projectile and lock further actions during flight.
  const projectile = createGrenadeProjectile(activeFighter, command.powerRatio);
  return {
    ...snapshot,
    phase: "projectile",
    projectile,
    projectiles: [projectile],
  };
}

interface RawHazardDeath {
  playerId: string;
  displayName: string;
  x: number;
  y: number;
  cause: "acid" | "out_of_bounds";
}

/**
 * Step 2D gravity, support checks, wall/ceiling collisions, and instant acid
 * or boundary deaths for all alive fighters.
 */
function stepFightersPhysics(
  fighters: FighterState[],
  grid: Terrain2DGrid,
  dtSeconds: number
): { fighters: FighterState[]; hazardDeaths: RawHazardDeath[] } {
  const hazardDeaths: RawHazardDeath[] = [];
  const acidY = grid.height - ACID_HEIGHT_PX;
  const subSteps = 3;
  const subDt = dtSeconds / subSteps;

  const stepped = fighters.map((fighter) => {
    if (fighter.hp <= 0) {
      return fighter;
    }

    if (fighter.grounded) {
      if (hasSolidSupport(grid, fighter.x, fighter.y)) {
        return fighter;
      }
      // Lost floor beneath boots (e.g. blasted island/bridge): begin falling.
      return { ...fighter, grounded: false };
    }

    let curX = fighter.x;
    let curY = fighter.y;
    let curVx = fighter.vx;
    let curVy = fighter.vy;
    let landed = false;

    for (let step = 0; step < subSteps; step++) {
      curVy += GRAVITY_PX_PER_SEC2 * subDt;

      const candX = curX + curVx * subDt;
      if (candX <= 8 || candX >= grid.width - 8) {
        hazardDeaths.push({
          playerId: fighter.playerId,
          displayName: fighter.displayName,
          x: Math.max(8, Math.min(grid.width - 8, Math.round(candX))),
          y: Math.round(curY),
          cause: "out_of_bounds",
        });
        return {
          ...fighter,
          x: Math.max(8, Math.min(grid.width - 8, candX)),
          y: curY,
          vx: 0,
          vy: 0,
          hp: 0,
          grounded: true,
        };
      }

      if (
        !isSolidAt(grid, candX, curY - 14) &&
        !isSolidAt(grid, candX, curY - 28)
      ) {
        curX = candX;
      } else {
        curVx = 0;
      }

      const candY = curY + curVy * subDt;
      if (candY >= acidY) {
        hazardDeaths.push({
          playerId: fighter.playerId,
          displayName: fighter.displayName,
          x: Math.round(curX),
          y: acidY,
          cause: "acid",
        });
        return {
          ...fighter,
          x: curX,
          y: acidY,
          vx: 0,
          vy: 0,
          hp: 0,
          grounded: true,
        };
      }

      if (curVy < 0 && isSolidAt(grid, curX, candY - 40)) {
        curVy = 0;
      } else if (curVy >= 0 && isSolidAt(grid, curX, candY)) {
        curY = Math.floor(candY / grid.cellSize) * grid.cellSize;
        curVx = 0;
        curVy = 0;
        landed = true;
        break;
      } else {
        curY = candY;
      }
    }

    return {
      ...fighter,
      x: landed ? Math.round(curX) : curX,
      y: curY,
      vx: curVx,
      vy: curVy,
      grounded: landed,
    };
  });

  return { fighters: stepped, hazardDeaths };
}

/**
 * Resolve team victory metadata from current fighter health states.
 */
function buildVictoryResolution(fighters: FighterState[]): {
  winnerTeamId: TeamId | null;
  winnerPlayerId: string | null;
} {
  const winnerTeamId = determineWinningTeam(fighters);
  const winnerPlayerId = winnerTeamId
    ? fighters.find((f) => f.teamId === winnerTeamId && f.hp > 0)?.playerId ??
      fighters.find((f) => f.teamId === winnerTeamId)?.playerId ??
      null
    : null;
  return { winnerTeamId, winnerPlayerId };
}

/**
 * Advance the authoritative simulation by dtSeconds (2D fighter falls/jumps,
 * acid hazard KO, turn timer, and projectile flight).
 */
export function stepHostSimulation(
  snapshot: MatchSnapshot,
  dtSeconds: number
): MatchSnapshot {
  if (snapshot.phase === "finished" || snapshot.phase === "waiting") {
    return snapshot;
  }

  const grid = getTerrain2DForSnapshot(snapshot);
  const { fighters: steppedFighters, hazardDeaths } = stepFightersPhysics(
    snapshot.fighters,
    grid,
    dtSeconds
  );

  let nextHazardDeath: HazardDeathEvent | null = snapshot.lastHazardDeath;
  if (hazardDeaths.length > 0) {
    const latest = hazardDeaths[hazardDeaths.length - 1];
    nextHazardDeath = {
      eventId: (snapshot.lastHazardDeath?.eventId ?? 0) + 1,
      playerId: latest.playerId,
      displayName: latest.displayName,
      x: latest.x,
      y: latest.y,
      cause: latest.cause,
    };

    const victory = buildVictoryResolution(steppedFighters);
    if (victory.winnerTeamId) {
      return {
        ...snapshot,
        fighters: steppedFighters,
        projectile: null,
        projectiles: [],
        lastHazardDeath: nextHazardDeath,
        winnerTeamId: victory.winnerTeamId,
        winnerPlayerId: victory.winnerPlayerId,
        phase: "finished",
      };
    }
  }

  if (snapshot.phase === "aiming") {
    const activeAlive = steppedFighters.some(
      (f) => f.playerId === snapshot.activePlayerId && f.hp > 0
    );
    const nextSeconds = Math.max(0, snapshot.turnSecondsLeft - dtSeconds);
    const updatedSnapshot: MatchSnapshot = {
      ...snapshot,
      fighters: steppedFighters,
      lastHazardDeath: nextHazardDeath,
      turnSecondsLeft: nextSeconds,
    };
    return !activeAlive || nextSeconds === 0
      ? advanceHostTurn(updatedSnapshot)
      : updatedSnapshot;
  }

  const activeList: GrenadeProjectile[] =
    snapshot.projectiles && snapshot.projectiles.length > 0
      ? snapshot.projectiles
      : snapshot.projectile
        ? [snapshot.projectile]
        : [];

  if (activeList.length === 0) {
    return advanceHostTurn({
      ...snapshot,
      fighters: steppedFighters,
      lastHazardDeath: nextHazardDeath,
      projectile: null,
      projectiles: [],
    });
  }

  let currentCraters = snapshot.craters;
  let currentGrid = grid;
  let currentFighters = steppedFighters;
  let latestExplosion: ExplosionEvent | null = snapshot.lastExplosion;
  let nextExplosionId = snapshot.lastExplosion?.explosionId ?? 0;
  const remainingProjectiles: GrenadeProjectile[] = [];

  for (const activeProj of activeList) {
    const movedProjectile = stepGrenadeProjectile(activeProj, dtSeconds);
    const collision = checkGrenadeImpact(
      movedProjectile,
      snapshot.terrainWidth,
      snapshot.terrainHeight,
      currentGrid,
      currentFighters
    );

    if (collision === "none") {
      remainingProjectiles.push(movedProjectile);
      continue;
    }

    if (collision === "out_of_bounds") {
      continue;
    }

    currentCraters = [
      ...currentCraters,
      {
        x: Math.round(movedProjectile.x),
        y: Math.round(movedProjectile.y),
        radius: movedProjectile.blastRadius,
      },
    ];
    currentGrid = getTerrain2DForSnapshot({
      ...snapshot,
      craters: currentCraters,
    });

    const { updatedFighters, damages } = applyExplosionDamage(
      currentFighters,
      movedProjectile.x,
      movedProjectile.y,
      movedProjectile.blastRadius,
      movedProjectile.attackerAtk,
      movedProjectile.damageMultiplier ?? 1
    );

    currentFighters = updatedFighters.map((fighter) => {
      if (fighter.hp <= 0) {
        return fighter;
      }
      return hasSolidSupport(currentGrid, fighter.x, fighter.y)
        ? fighter
        : { ...fighter, grounded: false };
    });

    nextExplosionId += 1;
    latestExplosion = {
      explosionId: nextExplosionId,
      x: Math.round(movedProjectile.x),
      y: Math.round(movedProjectile.y),
      radius: movedProjectile.blastRadius,
      archetype: movedProjectile.archetype,
      damages,
    };

    if (
      movedProjectile.archetype === "cluster" &&
      (movedProjectile.clusterCount ?? 0) > 0
    ) {
      remainingProjectiles.push(
        ...createClusterSubProjectiles(
          movedProjectile,
          movedProjectile.x,
          movedProjectile.y
        )
      );
    }
  }

  const victory = buildVictoryResolution(currentFighters);
  if (victory.winnerTeamId) {
    return {
      ...snapshot,
      craters: currentCraters,
      fighters: currentFighters,
      projectile: null,
      projectiles: [],
      lastExplosion: latestExplosion,
      lastHazardDeath: nextHazardDeath,
      winnerPlayerId: victory.winnerPlayerId,
      winnerTeamId: victory.winnerTeamId,
      phase: "finished",
    };
  }

  if (remainingProjectiles.length > 0) {
    return {
      ...snapshot,
      phase: "projectile",
      craters: currentCraters,
      fighters: currentFighters,
      projectile: remainingProjectiles[0],
      projectiles: remainingProjectiles,
      lastExplosion: latestExplosion,
      lastHazardDeath: nextHazardDeath,
    };
  }

  return advanceHostTurn({
    ...snapshot,
    craters: currentCraters,
    fighters: currentFighters,
    projectile: null,
    projectiles: [],
    lastExplosion: latestExplosion,
    lastHazardDeath: nextHazardDeath,
  });
}
