# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

- Add durable project-specific notes here as they are discovered through real work.

## Self-hosting / local boot

- `self-hosting.md` is the authoritative boot guide; `self-hosting/docker-compose.yml` + `run.sh` are the stack. Only the API has a published image (`ghcr.io/metorial/metorial-api:dev`); every sibling service workflow in `.github/workflows/` has `push: false`, so subspace/shuttle/slates/relay/etc. must be built from source if needed.
- The api monolith validates ~30 env vars at import time (each module's `env.ts` via `@lowerdeck/env`); it only _contacts_ sibling services lazily per feature, so placeholder URLs are enough to boot to a logged-in dashboard.
- The dev-tools env matrix in `scripts/dev-tools/src/env/` (backend.ts, services.ts) is the source of truth for what every service expects.
- Auth is in-process for OSS: `/_/auth/signup|login` (email+password, cookie `metorial_oss_session_secret`); no Ares needed for dashboard login.

## Sharp edges

- The monorepo is a bun workspace: install at the root with `bun install`; `npm install` inside an app directory does not resolve workspace packages.
- Build only what you need: `bun turbo run build --filter=@metorial/app-dashboard...` (the full root build compiles every backend service).
- Frontend URL scheme is instance-slug based (`/i/<instanceSlug>/...`, see `Paths.instance` in `src/metorial-frontend/packages/config/src/paths.ts`); router routes must stay aligned with what `Paths` generates or the entity-not-found guard in `src/metorial-frontend/packages/state/src/organization/current.ts` causes redirect-to-`/` reload loops.
- Prisma 7 CLI commands need a `prisma.config.ts` with `datasource.url` (see `deployment/skeleton/prisma.config.ts`); the schema's `env()` reference is no longer used by the CLI.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
