# Sesión de Trabajo: Corrección de Carga de SVGs en Presentación

- **Proyecto:** Frank and Bang (*Proyecto final — FrankenTillería*)
- **Fecha de sesión:** 2026-11-30
- **Metodología:** Design-First + documentación académica en español

---

## 1. Requerimiento Inicial del Usuario

El usuario solicitó revisar la carpeta `presentacion/` porque el archivo `presentacion/index.html` intentaba cargar los assets SVG ya generados con la skill `anatomy`, pero las imágenes no cargaban debido a que las rutas relativas dejaban de resolverse fuera de la estructura del repositorio (por ejemplo, al servir únicamente la carpeta `presentacion/`, desplegarla o abrir el archivo de forma independiente).

---

## 2. Diagnóstico y Decisiones Técnicas

Al auditar `presentacion/index.html` se identificaron dos causas raíz:

1. **Dependencia de rutas relativas externas (`../assets/parts-assets/...`):** Había 25 referencias a los 13 SVGs (`12` piezas anatómicas + `cards/card_back.svg`) distribuidas en las diapositivas de *Skill Anatomy* (4 tarjetas estáticas), *Gacha TCG* (catálogo de 12 piezas + reverso de carta) y *RPG Build Showcase* (8 piezas). Cualquier servidor estático o despliegue cuya raíz sea `presentacion/` (o una copia aislada del HTML) produce `404 Not Found`.
2. **Dimensiones intrínsecas en SVGs con solo `viewBox`:** Los SVGs generados en `assets/parts-assets/` definen `viewBox` sin atributos `width`/`height`, mientras que `.specimen-art img`, `.tcg-front-art img` y `.tcg-card-back img` solo establecían `max-width`/`max-height`, pudiendo colapsar en contenedores `display: grid`.

| # | Decisión | Justificación |
|---|---|---|
| 1 | Usar el bucket público **`parts-assets` de Supabase Storage** como fuente primaria (`https://tgsoflrcoezgmoopnzdi.supabase.co/storage/v1/object/public/parts-assets/...`) | Mantiene alineación con la regla de fuente única de verdad en Supabase (`AGENTS.md`) y elimina la dependencia de `../assets/`. |
| 2 | Incluir un **respaldo automático embebido** (`data:image/svg+xml;charset=utf-8,...`) con el bloque `<style>` deduplicado una sola vez para los 13 SVGs | Garantiza que la presentación funcione también sin conexión a internet, con Wi-Fi inestable o si el proyecto de Supabase estuviera pausado, sin duplicar archivos `.svg` en la carpeta `presentacion/`. |
| 3 | Fijar dimensiones explícitas en CSS (`.specimen-art img`, `.tcg-front-art img`, `.tcg-card-back img`) y atributos `width`/`height` en el SVG reconstruido | Evita el colapso de renderizado (`0×0`) de SVGs que solo declaran `viewBox`. |

---

## 3. Archivos Creados / Modificados

- `presentacion/index.html`:
  - Actualización de CSS para `.specimen-art img`, `.tcg-front-art img` y `.tcg-card-back img`.
  - Agregado del bloque `SUPABASE_PARTS_BUCKET_URL`, `SHARED_ANATOMY_SVG_STYLE`, `EMBEDDED_PART_SVGS`, `getEmbeddedAssetDataUri`, `resolvePartAssetUrl`, `applyEmbeddedAssetFallback` y `attachPartAssetFallbacks`.
  - Sustitución de las 25 referencias `../assets/parts-assets/...` en Slide 9 (tarjetas estáticas), Slide 10 (Gacha TCG + `card_back.svg`) y Slide 11 (RPG Showcase).
- `docs/entregable final/sesiones/Correccion Carga SVG Presentacion.md`: esta bitácora de sesión.

---

## 4. Resultados de Verificación — 2026-11-30

- Validación de referencias relativas residuales (`../assets/`): **0 coincidencias**.
- Validación sintáctica de JavaScript incrustado (`node` + `vm.Script`): **PASS**.
- Validación de resolución en línea (URL pública de Supabase Storage) y fuera de línea (`data:image/svg+xml`) para los **13/13 SVGs** y los **5 enlaces estáticos `data-asset-key`**: **PASS**.
- Comprobaciones del workspace Next.js (`pnpm test`, `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run build`): **omitidas por entorno sin `node_modules` instalado** (pnpm intentó ejecutar `install` dentro del sandbox); no se modificaron archivos de `src/`, `tests/`, `supabase/` ni `package.json`.
