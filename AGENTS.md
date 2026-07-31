# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

- Add durable project-specific notes here as they are discovered through real work.

## Self-hosting / local boot

- `self-hosting.md` is the authoritative boot guide; `self-hosting/docker-compose.yml` + `run.sh` are the stack. Only the API has a published image (`ghcr.io/metorial/metorial-api:dev`); every sibling service workflow in `.github/workflows/` has `push: false`, so subspace/shuttle/slates/relay/etc. must be built from source if needed. `self-hosting/docker-compose.fleet.yml` builds and wires subspace (controller/worker/public) + shuttle + voyager from source on top of the base stack; see its header comment and `self-hosting-evidence/SELF-HOSTING-NOTES.md` for the full build/ceiling writeup.
- The api monolith validates ~30 env vars at import time (each module's `env.ts` via `@lowerdeck/env`); it only _contacts_ most sibling services lazily per feature, so placeholder URLs are enough to boot to a logged-in dashboard. **Exception:** subspace's search module (`src/subspace/modules/search/src/index.ts`) does a blocking top-level `await` on Voyager and will never bind its HTTP listener without a live Voyager - this one is a hard dependency, not lazy.
- Container-type MCP servers execute via "Holopod", a sandboxed runtime with **no source, Dockerfile, or CI workflow anywhere in this repository** (`src/shuttle/service/src/mcp/holopod/` is just an HTTP/WS client to it; `src/subspace/docker-compose.dev.yml` points it at a Tailscale-only IP). Not buildable from this checkout - full stop.
- The "Link Remote MCP Server" custom-provider flow (`POST .../custom-providers`) is the one connect path independent of slates-hub/Holopod, but is gated by `hasFlags(['custom-providers-enabled', ...])`; `custom-providers-enabled` defaults `false` in `src/metorial/modules/flags/src/definitions.ts` and `setFlagProvider` (the only override) is never called anywhere in this repo - confirmed the shipped `metorial-api:dev` image returns the identical unmodified default via its live `/flags` endpoint. Net: a fresh self-hosted install has zero `Provider` records and no in-product way to create one without also standing up slates-hub + slates-registry + a live catalog sync.
- The dev-tools env matrix in `scripts/dev-tools/src/env/` (backend.ts, services.ts) is the source of truth for what every service expects.
- Auth is in-process for OSS: `/_/auth/signup|login` (email+password, cookie `metorial_oss_session_secret`); no Ares needed for dashboard login.

## Sharp edges

- The monorepo is a bun workspace: install at the root with `bun install`; `npm install` inside an app directory does not resolve workspace packages.
- Build only what you need: `bun turbo run build --filter=@metorial/app-dashboard...` (the full root build compiles every backend service).
- Frontend URL scheme is instance-slug based (`/i/<instanceSlug>/...`, see `Paths.instance` in `src/metorial-frontend/packages/config/src/paths.ts`); router routes must stay aligned with what `Paths` generates or the entity-not-found guard in `src/metorial-frontend/packages/state/src/organization/current.ts` causes redirect-to-`/` reload loops.
- That same entity-not-found guard also fires as a false positive right after creating a new organization: client-side navigation to a URL needing the new org (e.g. `/welcome/project?organization_id=...`) can read the pre-creation cached `boot.data` and hard-redirect to `/` before the fresh fetch resolves. `/welcome` itself has no guard to skip the create-org form when an org already exists, so the redirect loop lands back at square one. Workaround: do a full page load (not client-side nav) of the URL that needs the fresh org.
- Prisma 7 CLI commands need a `prisma.config.ts` with `datasource.url` (see `deployment/skeleton/prisma.config.ts`); the schema's `env()` reference is no longer used by the CLI.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
