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
