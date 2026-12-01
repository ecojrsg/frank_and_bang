# Sesión de Trabajo: Despliegue en Docker para Producción

- **Proyecto:** Frank and Bang (*Proyecto final — FrankenTillería*)
- **Fecha de sesión:** 2026-11-30
- **Responsable:** Jonathan Serna
- **Objetivo:** Empaquetar la aplicación Next.js 15 en un contenedor Docker de producción que cargue automáticamente las variables desde `.env` al construirse, sin exponer llaves privadas del servidor de scripts (`SUPABASE_SERVICE_ROLE_KEY`).

---

## 1. Decisiones Técnicas y Seguridad

1. **Next.js `output: "standalone"` condicional (`next.config.ts`):**
   - Habilita `output: "standalone"` cuando `DOCKER_BUILD=1` (definido en la etapa `builder` del `Dockerfile`) para generar `.next/standalone/server.js` dentro de Linux Alpine, evitando fallos de symlinks `EPERM` al compilar en Windows sin Developer Mode (`pnpm run build`).
2. **Corrección `pnpm-workspace.yaml` (`ERR_PNPM_IGNORED_BUILDS`):**
   - La etapa `deps` del `Dockerfile` copia `package.json`, `pnpm-lock.yaml` y **`pnpm-workspace.yaml`** para habilitar `allowBuilds` (`@tailwindcss/oxide`, `esbuild`, `sharp`) al ejecutar `pnpm install --frozen-lockfile`.
3. **Sanitización de `.env` durante el build (`Dockerfile` + `.dockerignore`):**
   - `.dockerignore` excluye `node_modules`, `.next`, `.git`, `.worktrees`, `.env.local`, `docs`, `assets`, `supabase` y `tests`, pero permite que `.env` entre únicamente a la etapa `builder`.
   - En un único paso `RUN` dentro de `builder`, el `Dockerfile` extrae solo las líneas `^NEXT_PUBLIC_[A-Za-z0-9_]+=` (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) desde `.env` hacia `.env.production`, elimina `.env` de inmediato y aplica posibles `ARG` antes de `pnpm run build`.
4. **Soporte Plesk + Proxy Inverso Nginx (`docker-compose.yml`, `.env.example`, `src/middleware.ts`):**
   - `.env.example` incluye `HOST_BIND=127.0.0.1`, `PORT=3000`, `NEXT_PUBLIC_APP_URL=https://tu-dominio.com` y las credenciales de Supabase para levantar directamente con `docker compose up -d --build`.
   - `docker-compose.yml` publica `"${HOST_BIND:-127.0.0.1}:${PORT:-3000}:3000"` para que Nginx/Plesk haga `proxy_pass` seguro al puerto local sin exponer Node directo a Internet.
   - `src/middleware.ts` utiliza `buildRedirectUrl` para respetar `x-forwarded-host` / `x-forwarded-proto` y `NEXT_PUBLIC_APP_URL` en redirecciones `/login` y `/menu`.
5. **Usuario no-root y arranque Node 22 (`Dockerfile`):**
   - La etapa `runner` ejecuta bajo el usuario `nextjs:nodejs` (`uid/gid 1001`), incluye `HEALTHCHECK` contra `/login` e inicia con `node --env-file=.env.production server.js`.

---

## 2. Archivos Creados / Modificados

- `next.config.ts` (`output: "standalone"` condicional con `DOCKER_BUILD=1`)
- `.dockerignore`
- `Dockerfile` (multietapa `deps` con `pnpm-workspace.yaml` → `builder` → `runner`)
- `docker-compose.yml`
- `.env.example` (completo con `HOST_BIND`, `PORT`, `NEXT_PUBLIC_APP_URL` y Supabase)
- `src/middleware.ts` (redirecciones seguras detrás de proxy Nginx/Plesk)
- `README.md` (guía de despliegue Docker + Plesk Nginx)
- `docs/entregable final/sesiones/DOCKER.md`

---

## 3. Verificación

- `pnpm test` (`vitest run`): **35/35 pruebas en verde** (`unitary.test.ts`: 13, `domain.test.ts`: 22).
- `pnpm exec tsc --noEmit`: **0 errores de tipos**.
- `pnpm run lint` (`eslint .`): **0 errores**.
- `pnpm run build` (`next build`): **Compilación de producción exitosa (14/14 rutas)**.
- `docker compose config`: **Configuración Compose válida** (`frank-and-bang` en puerto `3000`). *(Nota: el daemon de Docker Desktop no estaba iniciado en esta máquina, por lo que no se ejecutó `docker build`/`docker run` en local).*
