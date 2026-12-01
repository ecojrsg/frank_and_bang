# Sesión de Trabajo: Favicon Bio-Industrial con `/anatomy`

- **Proyecto:** Frank and Bang (*Proyecto final — FrankenTillería*)
- **Fecha de sesión:** 2026-12-01
- **Responsable:** Jonathan Serna
- **Objetivo:** Crear un favicon SVG de alto contraste en verde radioactivo (`#52FF2E`) con una **"F"** isométrica inspirada en la tipografía *Chakra Petch* usando `/anatomy` (`scripts/lib/iso-kit.mjs`).

---

## 1. Implementación

1. **Generador `/anatomy` (`scripts/generate-favicon.mjs`):**
   - Usa `fitProjection`, `slabOf`, `solidSvg`, `cylinder`, `planOutline`, `sideSeam` y `dotsSvg` de `scripts/lib/iso-kit.mjs` sobre un lienzo `64 × 64`.
   - Placa base oscura `#141418` con borde neón `#52FF2E`, remaches de cobre `#D47E3F` en las esquinas y una **"F"** extruida en 3D con sombreado verde multicapa (`#72FF54` / `#52FF2E` / `#28B818` / `#14660B`) para distinguirse con claridad tanto en pestañas oscuras como claras a `16×16` y `32×32`.
2. **Convención App Router (`src/app/icon.svg`):**
   - Next.js 15 sirve automáticamente `src/app/icon.svg` e inyecta `<link rel="icon" type="image/svg+xml" href="/icon.svg..." />` en todas las rutas de la aplicación sin configuración extra.

---

## 2. Verificación

- `node scripts/generate-favicon.mjs`: genera `src/app/icon.svg` autónomo (CSS embebido, sin `NaN`).
- `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm run lint`, `pnpm run build`: verificados en verde.
- Comprobación en vivo (`http://127.0.0.1:3000/login` y `/icon.svg`): respuesta `200 OK` (`image/svg+xml`).
