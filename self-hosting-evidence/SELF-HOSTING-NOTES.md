# Self-hosting boot: evidence log

Proof that the `self-hosting/` stack on this branch boots a fresh clone to a
logged-in dashboard. Executed 2026-07-31 on macOS (Docker 28.3.3, Bun 1.3,
Node 22) against the published `ghcr.io/metorial/metorial-api:dev` image
(built 2026-03-24 from revision `2ce18070`).

## Boot procedure used

```bash
git checkout fm/fix-metorial-selfhosting
cd self-hosting
FILES_PORT=14318 docker compose up -d       # 14318 because an OTLP collector held 4318
bash run.sh --host localhost --skip-backend # builds + serves the dashboard on :3300
```

Observed:

- postgres 17, redis, mongo, object-storage all healthy
- API migrations completed ("The database is already in sync"), server
  listening on 4310 (api), 4318 (files), 4315 (portals)
- object-storage bucket `metorial-files` auto-created by the API
- Signup via `http://localhost:3300/auth/signup` created a real user
  (`admin@selfhost.local`), workspace, project, and instance
- Logout + fresh login through the UI login form landed on
  `/i/development-42501` (instance dashboard) with working sidebar navigation
- Screenshot: `dashboard-logged-in.png` (this directory)

Expected background noise: the api container logs periodic
`Unable to reach server http://relay:52110 / http://subspace:52070` retries -
these sibling services are not part of the compose stack.

## Fixes on this branch (one commit each)

1. `self-hosting: pin postgres to 17` - postgres:18 crash-loops on the volume
   layout.
2. `deployment: ship prisma.config.ts for Prisma 7 migrations` - the image's
   migrate step fails without it; also bind-mounted into the published image.
3. `self-hosting: make the compose stack boot the published API image` - full
   env matrix with localhost defaults, real object-storage backend, dead
   services removed, healthchecks, `.env.example`, `.env` gitignored.
4. `self-hosting: fix run.sh for fresh clones` - bun workspace install, scoped
   dashboard build, optional MCP inspector (vendor/mcp-inspector is not a
   registered submodule), accurate completion banner.
5. `dashboard: align router with instance-slug paths` - the OSS dashboard was
   unusable after login (infinite `/` redirect loop): `Paths.instance()`
   generates `/i/<instanceSlug>` URLs but the router declared
   `i/:organizationId/:projectId/:instanceId`, so every product URL hit the
   index-slice org-redirect and tripped the entity-not-found reload.

## BYO OAuth (Slack/GitHub) verdict

Bring-your-own OAuth apps are a first-class, self-host-compatible feature -
see "Provider OAuth (bring your own app)" in `self-hosting.md` for the
code-cited flow and operator checklist.

A live connect proof on this machine is blocked by two things:

1. Provider deployment/auth flows run through the subspace + provider-backend
   services (slates-hub for catalog providers, shuttle for remote MCP
   servers). None of these have published container images (every service CI
   workflow in `.github/workflows/` has `push: false`), so they must be built
   from source - substantially more than config plumbing.
2. A real Slack/GitHub OAuth app (operator credentials) is needed once the
   flow is reachable. Slack additionally requires an HTTPS redirect URL, so a
   local proof needs a TLS proxy or tunnel in front of the subspace public
   endpoint; GitHub accepts `http://localhost`.

## Update 2026-07-31/08-01: fleet build attempt, live-proof ceiling

Follow-up work on `fm/metorial-github-live-proof` built the fleet from
source and pushed the live-proof attempt as far as it currently goes. Full
details of the build and every dead end below; screenshots in
`/Users/ayushamawate/Desktop/yc-startups/Agent Setup/firstmate/data/metorial-github-live-proof/`.

### Fleet build: succeeded

Built from source and running (`self-hosting/docker-compose.fleet.yml`,
`fm-liveproof-*` container names): `subspace-controller`, `subspace-worker`,
`subspace-public`, `shuttle`, `voyager`. All boot to `(healthy)` alongside
the base `self-hosting/docker-compose.yml` stack (postgres/redis/mongo/
object-storage/api), joined over a shared `metorial-fleet` Docker network
created by the base compose file.

`self-hosting/docker-compose.yml` and `self-hosting/run.sh` gained env-var
port overrides (`API_PORT`, `MCP_PORT`, `OAUTH_PORT`, `PRIVATE_API_PORT`,
`PORTALS_PORT`, `INTEGRATIONS_PORT`, `POSTGRES_PORT`, `REDIS_PORT`,
`MONGO_PORT`, `OBJECT_STORAGE_PORT`, `DASHBOARD_PORT`) with unchanged
defaults, so a second isolated instance can run alongside another on the
same host without editing tracked files - needed here because another
in-progress self-hosting instance already held the default ports.

**Voyager is a hard, non-optional dependency for subspace to ever start
serving traffic**, unlike forge/function-bay/signal/origin/slates-hub, which
are genuinely lazy. Root cause, confirmed by reading the source:
`src/subspace/modules/search/src/index.ts` has a top-level `await` chain
(`voyagerIndex`) that awaits a Voyager `source.upsert()` promise that only
resolves once Voyager actually answers; `subspace-controller`/`worker`/
`public` never bind their HTTP listeners without it. By contrast,
`functionBay.ts`, `origin.ts`, and provider-slates's `client.ts` retry in a
fire-and-forget `(async () => { while (true) {...} })()` IIFE that does not
block startup - confirmed both by reading the source and by the empirical
container logs (`Unable to reach server http://function-bay:...` etc. as
non-fatal background noise, exactly like the documented `relay`/`nebula`
noise for the main API). Voyager itself was straightforward to build (no
prepare-script, no cross-service deps) - only its own Dockerfile's built-in
`HEALTHCHECK` needed dropping the `:12121` probe, since nothing in the image
actually listens there (likely a copy-paste artifact from the sibling
services' Dockerfiles).

Transient `bun install`/`docker build` tarball-extraction failures
(`Fail extracting tarball for <pkg>`, a different package each time -
`@electric-sql/pglite`, `typescript`, `date-fns`, `@turbo/linux-arm64`) hit
essentially every build at least once; all succeeded on a lone retry
(never while another heavy build ran concurrently - this host was shared
with other worker lanes and repeatedly OOM-killed concurrent builds/tsc
processes, confirmed via `vm_stat`/`memory_pressure` showing near-zero free
RAM). Build one image at a time.

`slates-hub` also built successfully from source (not required for the path
below, but on hand if the catalog path is pursued later).

### Holopod (container-execution engine): confirmed absent from this repo

`HOLOPOD_HTTP_ENDPOINT` (consumed by `src/shuttle/service/src/mcp/holopod/`)
has no corresponding source, `Dockerfile`, or CI workflow anywhere in this
repository. `src/subspace/docker-compose.dev.yml` hardcodes shuttle's own
`HOLOPOD_HTTP_ENDPOINT` to `http://100.70.207.65:3000` - a Tailscale CGNAT
address, i.e. Metorial's own private network, not a public or self-hostable
service. This is the ceiling for **container-type** MCP servers (the
npx/Docker-packaged kind): shuttle's `ConnectionBackend` (`src/subspace/
provider-backends/provider-shuttle` via `src/shuttle/service/src/mcp/
backend/index.ts`) only reaches Holopod for `serverVersion.server.type ==
'container'`; `'remote'` (SSE/streamable-HTTP) and `'function'` types use
different backends that never touch it.

### The remote-server path exists but is feature-flag-gated with no OSS override

The one connect path that is architecturally independent of slates-hub and
Holopod - "Link Remote MCP Server" (`src/metorial-frontend/apps/dashboard/
src/slices/product/scenes/customProvider/createRemoteForm.tsx`, backed by
`POST /dashboard/instances/:id/custom-providers` in `src/metorial/apis/core`)
- returned `403 {"code":"forbidden","message":"You are not entitled to
access this endpoint"}` when tried live (GitHub's real remote MCP endpoint,
`https://api.githubcopilot.com/mcp/`, streamable-HTTP).

Root cause: that route is gated by `hasFlags(['custom-providers-enabled',
'paid-custom-providers'])` (`src/metorial/apis/core/src/middleware/
hasFlags.ts`). `src/metorial/modules/flags/src/definitions.ts` defines
`defaultFlags` with `'custom-providers-enabled': false` and exports
`setFlagProvider` as the only way to override it - **but nothing in this
repository ever calls `setFlagProvider`**, so every organization is stuck on
the hardcoded default. There is no Dockerfile or CI workflow for `src/
metorial` (the core API) anywhere in this repo either, confirming it's a
partial mirror of a fuller private codebase; the published
`ghcr.io/metorial/metorial-api:dev` image is not buildable from what's here,
so this can't be patched and retested locally.

This was cross-checked empirically, not just by reading source: querying
the live self-hosted API's own `GET /dashboard/organizations/:id/flags`
returned exactly the OSS `defaultFlags` object verbatim (same values, same
subset of keys matching an older revision) - i.e. the shipped image runs the
identical unmodified stub, not a self-hosting-aware override.

Net effect: a fresh self-hosted install has **zero Provider records** (the
dashboard's own "Create Auth Credentials" picker shows "No providers
found") and no in-product way to create one, since the catalog path needs
slates-hub+slates-registry+a live sync from Metorial's external registry
(not attempted - separate, larger build), and the DIY path is blocked by
the flag above. The GitHub OAuth app credentials staged for this task could
not yet be entered anywhere in the dashboard as a result.

### Also found: two dashboard SPA-routing bugs in the OSS build, worked around manually

- `/welcome` (`src/metorial-frontend/apps/dashboard/src/slices/welcome/
  index.tsx`) always renders the create-organization form regardless of
  whether an organization already exists for the account - there's no
  guard to skip ahead. Workaround: after creating an org, manually navigate
  to `/welcome/project?organization_id=<id>` instead of relying on the
  in-app redirect.
- `useCurrentOrganization` (`src/metorial-frontend/packages/state/src/
  organization/current.ts`) does a hard `window.location.replace('/')` when
  an org isn't found in the cached `boot.data` - which races the very
  moment after creating that org (client-side navigation reuses the stale
  pre-creation `boot` cache instead of waiting for a fresh fetch). Workaround:
  land on URLs that need a fresh org lookup via a full page load
  (`chrome-devtools-axi open <url>`) rather than client-side navigation, so
  `boot.data` is refetched from scratch on mount.

Neither blocks a human using the UI normally with patience/retries; they're
noted here since they cost real debugging time under automation.
