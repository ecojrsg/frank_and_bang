# Sesión de Trabajo: Despliegue en Docker para Producción

- **Proyecto:** Frank and Bang (*Proyecto final — FrankenTillería*)
- **Fecha de sesión:** 2026-11-30
- **Responsable:** Jonathan Serna
- **Objetivo:** Empaquetar la aplicación Next.js 15 en un contenedor Docker de producción que cargue automáticamente las variables desde `.env` al construirse, sin exponer llaves privadas del servidor de scripts (`SUPABASE_SERVICE_ROLE_KEY`).

---

## 1. Decisiones Técnicas y Seguridad

1. **Next.js `output: "standalone"` condicional (`next.config.ts`):**
   - Habilita `output: "standalone"` cuando `DOCKER_BUILD=1` (definido en la etapa `builder` del `Dockerfile`) para generar `.next/standalone/server.js` dentro de Linux Alpine, evitando fallos de symlinks `EPERM` al compilar en Windows sin Developer Mode (`pnpm run build`).
2. **Sanitización de `.env` durante el build (`Dockerfile` + `.dockerignore`):**
   - `.dockerignore` excluye `node_modules`, `.next`, `.git`, `.worktrees`, `.env.local`, `docs`, `assets`, `supabase` y `tests`, pero permite que `.env` entre únicamente a la etapa `builder`.
   - En un único paso `RUN` dentro de `builder`, el `Dockerfile` extrae solo las líneas `^NEXT_PUBLIC_[A-Za-z0-9_]+=` desde `.env` hacia `.env.production`, elimina `.env` de inmediato y aplica posibles `ARG` de `docker build` / `docker-compose.yml` antes de ejecutar `pnpm run build`.
   - De este modo, **las variables públicas `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` quedan cargadas tanto en el bundle cliente como en el servidor SSR/middleware**, mientras `SUPABASE_SERVICE_ROLE_KEY` jamás entra en la imagen `runner`.
3. **Usuario no-root y arranque Node 22 (`Dockerfile` + `docker-compose.yml`):**
   - La etapa `runner` ejecuta bajo el usuario `nextjs:nodejs` (`uid/gid 1001`), incluye `HEALTHCHECK` contra `/login` e inicia con `node --env-file=.env.production server.js`.
   - `docker-compose.yml` soporta despliegue directo con `docker compose up -d --build` leyendo `.env` automáticamente.

---

## 2. Archivos Creados / Modificados

- `next.config.ts` (`output: "standalone"`)
- `.dockerignore`
- `Dockerfile` (multietapa `deps` → `builder` → `runner`)
- `docker-compose.yml`
- `README.md` (guía de despliegue Docker en producción)
- `docs/entregable final/sesiones/DOCKER.md`

---

## 3. Verificación

- `pnpm test` (`vitest run`): **35/35 pruebas en verde** (`unitary.test.ts`: 13, `domain.test.ts`: 22).
- `pnpm exec tsc --noEmit`: **0 errores de tipos**.
- `pnpm run lint` (`eslint .`): **0 errores**.
- `pnpm run build` (`next build`): **Compilación de producción exitosa (14/14 rutas)**.
- `docker compose config`: **Configuración Compose válida** (`frank-and-bang` en puerto `3000`). *(Nota: el daemon de Docker Desktop no estaba iniciado en esta máquina, por lo que no se ejecutó `docker build`/`docker run` en local).*
