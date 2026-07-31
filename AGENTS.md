# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

- Add durable project-specific notes here as they are discovered through real work.

## Build / test

- Bun workspaces (`bun install` at root). Per-package tests: `bun run test` inside the package (vitest, DB fully mocked via `vi.mock('@metorial-subspace/db')` — see `src/subspace/modules/monitor/src/services/*.test.ts` for the convention).
- Prisma is schema-first with `db push`; there are NO migration files. Schema lives in `src/subspace/db/prisma/schema/**`; run `bun run prisma:generate` (root) after schema edits. New models need an id prefix entry in `src/subspace/db/src/id.ts` (`getId(model)` supplies `{oid, id}`).
- Repo-wide `tsc` is NOT clean: packages referencing `@metorial-platform-systems/*` enterprise clients have pre-existing errors in the OSS clone. Typecheck per package and filter to your files. `src/metorial/apis/core` typechecks clean after prisma:generate.
- Dashboard prod bundle: build workspace dists first (`bunx turbo run build --filter="./src/metorial-frontend/**"`, plus `src/synthesis/clients/synthesis` for `@metorial-platform-systems/synthesis-client`), then `bunx vite build` in `src/metorial-frontend/apps/dashboard`. Turbo may report a package "cached" without restoring its `dist/` — use `--force` if entry resolution fails.

## Architecture sharp edges

- Generated SDKs (`clients/metorial-dashboard` etc.) are produced by `scripts/generators` against a RUNNING API at :4310, which cannot boot in the OSS clone (large undocumented env matrix). To extend the SDK, hand-write additions matching the generated style; they are reproduced by the next real generation run.
- API surface layering for a new resource: subspace module service → `src/subspace/apps/controller/src/controllers/*` (RPC, register in `controllers/index.ts`) → `src/subspace/packages/presenters` → `src/metorial/modules/subspace/src/services/*` (`createSubspaceService`) → `src/metorial/apis/core/src/controllers/**` + `presenters/**` (v1 presenter + `declarePresenter` + docs-category/router registration in `controllers/index.ts`) → SDK → `src/metorial-frontend/packages/state` loader → dashboard scene/page.
- Subspace module dependency direction: `session → deployment → monitor` and `connection → monitor`. A module needing session + monitor services must sit above module-session (e.g. `module-deployment-health`); monitor cannot import session without a cycle.
- Platform TS never speaks raw MCP: live handshakes happen in backend discovery (`src/subspace/modules/provider-internal/src/queues/deploymentConfigPair/syncSpec.ts` → `backend.capabilities.getSpecificationForProviderPair`); session-time `tools/list` reads `db.providerTool` by `specificationOid`.
- Queue/cron pattern: `createQueue`/`createCron` from `@lowerdeck/queue|cron`, cron → many (cursor fan-out, take 100) → single (workerOpts concurrency/limiter); combine with `combineQueueProcessors` and register in `src/subspace/apps/worker/src/worker.ts`.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
