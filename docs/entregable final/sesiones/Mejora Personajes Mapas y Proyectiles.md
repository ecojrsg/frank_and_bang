# Sesión de Trabajo: Mejora de Personajes (`/anatomy`), Mapas Dinámicos Worms y Proyectiles

- **Proyecto:** Frank and Bang (*Proyecto final — FrankenTillería*)
- **Fecha de sesión:** 2026-11-30
- **Responsable de código en esta sesión:** Jonathan Serna
- **Metodología:** Design-First + `/grill-me` + Plan Maestro en 3 Git Worktrees Secuenciales

---

## 1. Requerimientos del Usuario y Acuerdos (`/grill-me`)

El usuario solicitó tres evoluciones mayores sobre el MVP de **Frank and Bang**, trabajadas por separado en **git worktrees aislados** para probar y aprobar cada entrega antes de integrarla a `main`:

| # | Worktree / Rama | Alcance Acordado en `/grill-me` |
|---|---|---|
| 1 | `feat/anatomy-characters` | **Sistema modular escalable de personajes 2.5D con `/anatomy`:** sprites SVG laterales 2.5D (`azimuth: 72°`, `elevation: 14°`) generados con `scripts/lib/iso-kit.mjs` en el bucket `parts-assets/sprites/<slot>/<id>.svg`, referenciados desde `public.parts_catalog.sprite_asset_path`, ensamblados sobre un esqueleto articulado con anclajes (`creatureRig.ts`), caché asíncrona (`spriteCache.ts`), animaciones de respiración/caminata/salto/retroceso y fallback procedural automático. |
| 2 | `feat/worms-dynamic-maps` | **Mapas 2D destructibles estilo Worms, caída mortal y ambientación:** máscara 2D sólida con 3 arquetipos elegibles en el lobby (`floating_islands`, `double_deck`, `cavern_canyon`), sincronización ligera por `seed + craters[]`, muerte instantánea en ácido radioactivo inferior o límites laterales, texturas multicapa cacheadas y 3 atmósferas Bio-Industriales en paralaje. |
| 3 | `feat/projectile-parts` | **5.º slot `projectile` del robot:** nueva ranura equipable en Supabase (`parts_catalog`, `user_loadouts`, `user_inventory`), Gacha TCG, Laboratorio y Arena con 3 proyectiles iniciales: `proj_frank_bomb` (Normal starter), `proj_copper_missile` (Raro, vuelo tenso y mayor cráter con menor daño) y `proj_voltaic_cluster` (Único, división en 3 micro-cargas voltaicas). |

---

## 2. Worktree 1 — `feat/anatomy-characters` (Implementación Realizada)

### Preparación de Git Worktrees
- Se agregó `.worktrees/` a `.gitignore` en `main` (commit `9370657`) sin alterar archivos pendientes de la presentación.
- Se creó el worktree `.worktrees/feat-anatomy-characters` en la rama `feat/anatomy-characters`.

### Cambios Design-First, Supabase y Código
- **Arquitectura:** Actualizado `docs/entregable final/02_arquitectura_y_diagramas.md` con `sprite_asset_path`, `spriteUrl`, `creatureRig.ts`, `spriteCache.ts`, orden de pintado (*painter's order*) y guía de extensibilidad en `parts-assets`.
- **Migración SQL:** `supabase/migrations/20261130000001_character_sprites.sql` agrega `sprite_asset_path text` a `public.parts_catalog` y actualiza las 12 piezas activas (`sprites/<slot>/<id>.svg`) conservando intactas `asset_path` y `card_asset_path` para las tarjetas Gacha.
- **Generador `/anatomy` 2.5D:** `scripts/generate-character-sprites.mjs` genera 12 sprites laterales 2.5D Bio-Industriales (`assets/parts-assets/sprites/{head,torso,arms,legs}/*.svg`) con `width`/`height`/`viewBox` explícitos para renderizado nítido en Canvas 2D.
- **Dominio e Infraestructura:**
  - `src/domain/types.ts`: campos opcionales `spriteAssetPath`/`spriteUrl` en `Part` y `headSpriteUrl`/`torsoSpriteUrl`/`armsSpriteUrl`/`legsSpriteUrl` en `CreatureAppearance`.
  - `src/domain/partMapper.ts`: validación Zod y resolución de `spriteUrl` desde Supabase Storage.
  - `src/infrastructure/supabase/partsRepository.ts`: consulta `sprite_asset_path` en `fetchActiveParts`.
- **Motor Visual:**
  - `src/engine/spriteCache.ts`: descarga y caché en memoria con callbacks de recarga para vistas estáticas como el lobby.
  - `src/engine/creatureRig.ts`: constantes de anclaje (`hip`, `torso`, `neck`, `shoulderFront`, `shoulderRear`, `muzzleOffset`) y `computeCreaturePose` (respiración, marcha, salto, inclinación de cabeza y retroceso al disparar).
  - `src/engine/creatureRenderer.ts`: renderizado ensamblado en orden de pintado con distintivo de equipo, barra de vida Bio-Industrial y fallback procedural grafito/cobre.
  - `src/engine/ArenaCanvas.tsx`, `src/components/lab/CreaturePreviewPanel.tsx`, `src/app/menu/page.tsx`, `src/app/arena/[code]/page.tsx`: integración de cinemática (`vx`, `vy`, `grounded`, temporizador de retroceso) y pre-carga de sprites.
- **Pruebas:** `tests/domain/domain.test.ts` ampliado con pruebas de resolución de `sprite_asset_path`, propagación en `buildAppearanceFromLoadout` y límites cinemáticos de `computeCreaturePose`.

---

## 3. Resultados de Verificación — Worktree 1 (2026-11-30)

- `node scripts/generate-character-sprites.mjs`: **12/12 SVGs generados** en `assets/parts-assets/sprites/` (0 `NaN`/`undefined`).
- `supabase link --project-ref tgsoflrcoezgmoopnzdi --yes` + `supabase db push --yes`: **OK** (`20261130000001_character_sprites.sql` aplicada en remoto).
- `node --env-file=.env.local scripts/upload-part-assets.mjs`: **OK** (**25/25 assets** subidos al bucket `parts-assets`: 13 existentes + 12 nuevos sprites).
- `pnpm test` (`vitest run`): **30/30 pruebas unitarias en verde** (`unitary.test.ts`: 13, `domain.test.ts`: 17).
- `pnpm exec tsc --noEmit`: **0 errores de tipos**.
- `pnpm run lint` (`eslint .`): **0 errores, 0 advertencias**.
- `pnpm run build` (`next build`): **Compilación de producción exitosa (14/14 rutas)**.

### Calibración de Anclajes y Uniones (`creatureRig.ts` + `creatureRenderer.ts`)
- Tras revisión visual en vivo (`http://localhost:3001`), se midieron las cajas reales de los 12 sprites SVG (`legs` fondo en `72.5/84`, `torso` entre `25.2/104` y `90.3/104`, `head` cuello en `71/84`) y se recalibró `CREATURE_RIG` (`hip: -18`, `torso: -28`, `neck: -39.5`, `shoulderFront: (2, -33)`, `muzzleOffset: (23, 0)`) para eliminar la flotación sobre el suelo y sentar la cabeza directamente sobre los hombros.
- Se añadió `drawNeckCollar` (pistón/collarín mecánico grafito-cobre entre torso y cuello) para garantizar continuidad física en inclinación de cabeza y respiración.
- Re-verificado tras el ajuste: `pnpm test` (**30/30**), `pnpm exec tsc --noEmit` (**0 errores**), `pnpm run lint` (**0 errores**) y `pnpm run build` (**14/14 rutas**).
- **Integración local a `main`:** aprobada por el usuario e integrada mediante `git merge --no-ff feat/anatomy-characters` (commit `71d7769`, sin `git push`).

---

## 4. Worktree 2 — `feat/worms-dynamic-maps` (Implementación Realizada)

### Cambios Design-First y Dominio 2D Worms
- **Arquitectura:** Actualizado `docs/entregable final/02_arquitectura_y_diagramas.md` con la Sección **H** (terreno 2D bitmask, sincronización por `seed + craters[]`, 3 arquetipos Worms, caída mortal al ácido y texturas multicapa en paralaje).
- **Tipos (`src/domain/types.ts`):** `MapArchetype`, `MapArchetypeSelection`, `MapTheme`, `TerrainCrater`, `HazardDeathEvent` y extensión de `MatchSnapshot` (`terrainSeed`, `mapArchetype`, `mapTheme`, `craters`, `lastHazardDeath`).
- **Motor 2D destructible (`src/domain/terrain2d.ts`):**
  - Grilla `Uint8Array` (`TERRAIN_CELL_SIZE = 4px`) con 3 arquetipos: `floating_islands`, `double_deck` y `cavern_canyon`.
  - Caché incremental `getTerrain2DForSnapshot` por `(seed, mapArchetype, mapTheme, width, height)` que aplica cráteres nuevos en O(1) sin transmitir mapas pesados por Realtime.
  - Navegación 2D `resolveStepMove2D`, soporte `hasSolidSupport` y spawns seguros `generateSpawnPoints2D` con altura libre (`>= 56px`) y separación mínima garantizada.
- **Física, Caída Mortal y Lobby (`physicsEngine.ts`, `gameRoomHost.ts`, `teamLobby.ts`, `realtimeProtocol.ts`, `arena/[code]/page.tsx`):**
  - `stepFightersPhysics` verifica soporte sólido en cada tick para todas las criaturas vivas: al volar una isla o puente bajo sus pies, caen de inmediato por gravedad.
  - Muerte instantánea (`hp = 0`, `HazardDeathEvent`) al tocar el ácido radioactivo inferior (`y >= terrainHeight - 44`) o salir por los bordes horizontales, cerrando turno o declarando victoria automáticamente.
  - Selector de arquitectura Worms (`Aleatorio`, `Islas Flotantes`, `Doble Altura`, `Caverna y Voladizos`) integrado en el lobby y sincronizado por Realtime.

### Motor Visual, Texturas, Paralaje, VFX y Audio
- **Texturas multicapa y atmósferas (`src/engine/terrainTextures.ts`):**
  - `TerrainCanvasRenderer` offscreen cacheado con estratos de hormigón, tuberías de cobre enterradas, corteza superior `#52FF2E` y bordes chamuscados alrededor de cada cráter excavado.
  - 3 atmósferas Bio-Industriales en paralaje (`copper_foundry` con engranajes giratorios, `voltaic_storm` con torres Tesla y relámpagos, `radioactive_silo` con cúpulas y esporas), más océano de ácido animado con burbujas ascendentes (`drawAcidOcean`).
- **VFX, Audio y Arena (`vfxEngine.ts`, `soundEngine.ts`, `ArenaCanvas.tsx`):**
  - `spawnAcidSplashVfx` + `soundEngine.playAcidSplash()` al detectar `lastHazardDeath`.
  - Previsualización de disparo alineada al `muzzleLocal` del rig 2.5D y minimapa 2D real mostrando islas, plataformas, cráteres y ácido.
- **Pruebas (`tests/domain/domain.test.ts`):** validación determinista de los 3 arquetipos (voladizos y ácido abierto), excavación 2D de islas, spawns seguros, muerte instantánea por caída en ácido y selector de mapa en `teamLobby`.

### Resultados de Verificación — Worktree 2 (2026-11-30)
- `pnpm test` (`vitest run`): **32/32 pruebas unitarias en verde** (`unitary.test.ts`: 13, `domain.test.ts`: 19).
- `pnpm exec tsc --noEmit`: **0 errores de tipos**.
- `pnpm run lint` (`eslint .`): **0 errores, 0 advertencias**.
- `pnpm run build` (`next build`): **Compilación de producción exitosa (14/14 rutas)**.
- **Integración local a `main`:** aprobada por el usuario e integrada mediante `git merge --no-ff feat/worms-dynamic-maps` (commit `8b2227a`, sin `git push`).

---

## 5. Worktree 3 — `feat/projectile-parts` (Implementación Realizada)

### Cambios Design-First, Supabase y Assets `/anatomy`
- **Arquitectura:** Actualizado `docs/entregable final/02_arquitectura_y_diagramas.md` (`PartSlot.PROJECTILE`, `Part.projectileConfig`, `Loadout.projectile`, `USER_LOADOUTS.projectile_part_id` FK e índice explícito, y Sección **I**).
- **Migración SQL (`supabase/migrations/20261130000002_projectile_slot.sql`):**
  - Amplía `parts_catalog_slot_check` a `('head', 'torso', 'arms', 'legs', 'projectile')` y añade `projectile_config jsonb`.
  - Inserta 3 proyectiles balanceados:
    1. `proj_frank_bomb` (**Bomba Frankenstein**, `normal`, `is_starter = true`, `blastRadius: 64`, `damageMultiplier: 1.0`).
    2. `proj_copper_missile` (**Misil Demoledor de Cobre**, `rare`, `gravityScale: 0.58`, `speedScale: 1.22`, `blastRadius: 94`, `damageMultiplier: 0.80`, `+1 ATK / -1 MOV`).
    3. `proj_voltaic_cluster` (**Racimo Voltaico**, `unique`, `blastRadius: 48`, `damageMultiplier: 0.55`, `trait.effectType: "cluster_split_count"`, `clusterCount: 3`, `subBlastRadius: 38`, `subDamageMultiplier: 0.48`, `+1 ATK`).
  - Añade `projectile_part_id NOT NULL FK` + índice `idx_user_loadouts_projectile` en `public.user_loadouts` con `backfill` automático en `user_inventory` y `user_loadouts` hacia `'proj_frank_bomb'`.
- **Assets `/anatomy` (6 nuevos SVGs):**
  - 3 tarjetas isométricas en `assets/parts-assets/parts/projectile/*.svg` (`scripts/generate-part-svgs.mjs`).
  - 3 sprites de vuelo orientados hacia `+X` en `assets/parts-assets/sprites/projectile/*.svg` (`scripts/generate-character-sprites.mjs`).
  - Subidos a Supabase Storage (`31/31` archivos totales en `parts-assets`) y desbloqueadas las `15/15` piezas activas para el usuario de prueba `eco`.

### Dominio, Física Multi-Proyectil, UI, VFX y Audio
- **Dominio e Infraestructura (`types.ts`, `partMapper.ts`, `statsCalculator.ts`, `combatEngine.ts`, `physicsEngine.ts`, `gameRoomHost.ts`, `cameraEngine.ts`, `partsRepository.ts`, `api/loadout/route.ts`):**
  - Compatibilidad retroactiva 100% conservada para loadouts de 4 piezas (`unitary.test.ts`).
  - Simulación multi-proyectil `MatchSnapshot.projectiles[]` con cascada de 3 sub-municiones para `cluster`, gravedad/velocidad escaladas por arquetipo, multiplicador de daño y seguimiento de cámara durante rebotes voltaicos.
- **UI, Renderizador, VFX y Audio (`PartArtwork.tsx`, `TcgPartCard.tsx`, `lab/page.tsx`, `CreaturePreviewPanel.tsx`, `menu/page.tsx`, `creatureRenderer.ts`, `spriteCache.ts`, `vfxEngine.ts`, `soundEngine.ts`, `ArenaCanvas.tsx`, `arena/[code]/page.tsx`):**
  - 5.ª pestaña **Proyectil** en Victor's Lab, vista de munición sostenida en la garra/muzzle del robot, predicción de arco de puntería según `speedScale`/`gravityScale`, estelas y explosiones diferenciadas por arquetipo y audio Web Audio específico.

### Resultados de Verificación — Worktree 3 (2026-11-30)
- `supabase link --project-ref tgsoflrcoezgmoopnzdi --yes` + `supabase db push --yes`: **OK**.
- `node --env-file=.env.local scripts/upload-part-assets.mjs`: **31/31 assets subidos** a `parts-assets`.
- `pnpm test` (`vitest run`): **35/35 pruebas unitarias en verde** (`unitary.test.ts`: 13, `domain.test.ts`: 22).
- `pnpm exec tsc --noEmit`: **0 errores de tipos**.
- `pnpm run lint` (`eslint .`): **0 errores**.
- `pnpm run build` (`next build`): **Compilación de producción exitosa (14/14 rutas)**.
- **Integración local a `main`:** aprobada por el usuario e integrada mediante `git merge --no-ff feat/projectile-parts` (commit `b7dd308`, sin `git push`).

---

## 6. Cierre de la Hoja de Ruta en 3 Worktrees

- **Worktree 1 (`feat/anatomy-characters`)** → integrado en `main` (`71d7769`).
- **Worktree 2 (`feat/worms-dynamic-maps`)** → integrado en `main` (`8b2227a`).
- **Worktree 3 (`feat/projectile-parts`)** → integrado en `main` (`b7dd308`).
- **Estado en Supabase remoto (`tgsoflrcoezgmoopnzdi`):** todas las migraciones (`20261130000001_character_sprites.sql` y `20261130000002_projectile_slot.sql`) aplicadas, `31/31` assets publicados en `parts-assets` y `15/15` piezas activas desbloqueadas para el usuario `eco`.
- **Pendientes opcionales fuera de este alcance:** revisar/commitear los cambios locales previos de `presentacion/index.html`, hacer `git push` cuando el equipo decida publicar al remoto y (opcional) ejecutar `design-balance-auditor`.
