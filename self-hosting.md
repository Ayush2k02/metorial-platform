# Self-Hosting Metorial

This guide walks you through self-hosting Metorial's core platform using Docker
Compose. It reflects what the `self-hosting/` stack actually ships today.

## Prerequisites

- Docker and Docker Compose
- Node.js 18+ and [Bun](https://bun.sh) (for building the dashboard)
- Roughly 4GB of RAM for the containers

## What the stack includes

The compose file at `self-hosting/docker-compose.yml` starts:

| Service          | Image                                    | Purpose                              |
| ---------------- | ---------------------------------------- | ------------------------------------ |
| `api`            | `ghcr.io/metorial/metorial-api:dev`      | Core API, MCP API, portals, file API |
| `postgres-db`    | `postgres:17`                            | Primary database                     |
| `redis-db`       | `redis:latest`                           | Queues, caching, rate limiting       |
| `mongodb`        | `mongo:latest`                           | Usage data                           |
| `object-storage` | `ghcr.io/metorial/object-storage:latest` | File/object storage                  |

The dashboard frontend is built from this repository and served locally by
`self-hosting/run.sh`.

### What the stack does not include (yet)

The API delegates provider/session features to sibling services (subspace,
shuttle, slates-hub, relay, nebula, and others) that are part of this
repository but do not have published container images. The compose file sets
their URLs to documented placeholders: the API validates that they are set at
startup but only contacts them when the corresponding feature is used.

With only the bundled services you get: account signup/login, organizations,
projects, instances, API keys, and the full dashboard UI. Deploying providers
and running MCP sessions requires the sibling services; see
"Provider OAuth (bring your own app)" below for how auth is wired when they
are present.

## Quick start

```bash
git clone https://github.com/metorial/metorial-platform.git
cd metorial-platform

./self-hosting/run.sh --host localhost --secret $(openssl rand -hex 32)
```

The script builds the dashboard (first run takes a few minutes), starts the
backend containers, and serves the frontend. When it finishes:

1. Open `http://localhost:3300/auth/signup`
2. Create an account (email + password; no email verification is required)
3. Create a workspace and a project
4. You land in the dashboard at `/i/<instance-slug>`

To start only the backend containers without the frontend build:

```bash
cd self-hosting
docker compose up -d
```

Every variable has a working localhost default; see `self-hosting/.env.example`
for the ones you can override (`HOST`, `PROTOCOL`, `SECRET`, `FILES_PORT`,
SMTP settings). Every published port also has an env var override
(`API_PORT`, `MCP_PORT`, `OAUTH_PORT`, `PRIVATE_API_PORT`, `PORTALS_PORT`,
`INTEGRATIONS_PORT`, `POSTGRES_PORT`, `REDIS_PORT`, `MONGO_PORT`,
`OBJECT_STORAGE_PORT`, `DASHBOARD_PORT`), defaulting to the values in the
table below - useful for running a second isolated instance on one host.

### Ports

| Port                          | Service                                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| 3300                          | Dashboard frontend                                                      |
| 4310                          | Core API                                                                |
| 4311                          | MCP API                                                                 |
| 4313                          | OAuth                                                                   |
| 4314                          | Private API                                                             |
| 4315                          | Portals API                                                             |
| 4316                          | Integrations API                                                        |
| 4318                          | File contents (override with `FILES_PORT` if an OTLP collector uses it) |
| 35432 / 36379 / 32707 / 38080 | postgres / redis / mongo / object storage                               |

### Management

```bash
./self-hosting/run.sh --status   # show container + web server status
./self-hosting/run.sh --logs     # tail backend logs
./self-hosting/run.sh --stop     # stop everything
```

Postgres, redis, mongo, and object storage persist in named Docker volumes;
`docker compose down -v` in `self-hosting/` resets all data.

## Provider OAuth (bring your own app)

Metorial supports operator-supplied OAuth applications ("bring your own
credentials") as a first-class feature; nothing in the flow depends on
Metorial's hosted infrastructure:

- In the dashboard, **Connect → Auth Credentials → create** takes a Client ID
  and Client Secret for a provider and shows you the exact redirect URI to
  register with the provider
  (`src/metorial-frontend/apps/dashboard/src/slices/product/scenes/providerAuthCredentials/modal.tsx`).
- Credentials are stored per-tenant with origin `tenant_created`
  (`src/subspace/modules/auth/src/services/providerAuthCredentials.ts`); the
  alternative `managed_backing` origin backs Metorial's hosted credential
  pool and is not required for self-hosting.
- The redirect URI is served by the subspace public app and has the shape
  `<SUBSPACE PUBLIC_SERVICE_URL>/oauth-callback/<tenant>-<provider>-<type>`
  (`src/subspace/db/src/utils/getOAuthCallbackUrl.ts`). It dispatches to the
  provider backend's callback: `/slates-hub/callback` for catalog providers
  (`src/subspace/provider-backends/provider-slates/src/queues/sync/syncSlateVersion.ts`)
  or `/shuttle-oauth/callback` for remote MCP servers
  (`src/subspace/provider-backends/provider-shuttle/src/lib/upsertShuttleVersion.ts`).

Operator checklist for, e.g., GitHub or Slack:

1. Create an OAuth app in the provider's developer console
   (GitHub: _Settings → Developer settings → OAuth Apps_;
   Slack: _api.slack.com/apps → Create New App → OAuth & Permissions_).
2. In the Metorial dashboard, open the provider's Auth Credentials dialog and
   copy the displayed redirect URI into the OAuth app's redirect/callback URL
   settings.
3. Paste the app's Client ID and Client Secret into the dialog and save.
4. Select these credentials in your provider deployment's auth configuration.

Provider notes:

- **GitHub** accepts plain `http://localhost` callback URLs, so a fully local
  setup works.
- **Slack requires HTTPS redirect URLs.** For a local instance you must put
  the subspace public endpoint behind TLS (a reverse proxy with a
  certificate, or a tunnel such as `cloudflared`/`ngrok`) and set the
  subspace `PUBLIC_SERVICE_URL` to that HTTPS origin so the generated
  redirect URI matches.

### Running subspace + shuttle from source (optional)

The redirect URI above only appears once a `Provider` record exists, which
requires the subspace + shuttle sibling services actually running (they
have no published images and must be built from source; see
`self-hosting/docker-compose.fleet.yml` for the build commands and topology,
and its header comment for exactly what is and isn't covered).

Bring up the base stack first (it creates the `metorial-fleet` network the
fleet file attaches to), then the fleet file:

```bash
cd self-hosting
docker compose up -d
docker compose -f docker-compose.fleet.yml up -d
```

Out of the box, a fresh install has no `Provider` records and no in-product
way to create one - the catalog path needs slates-hub + slates-registry
synced from Metorial's external registry (not wired up here), and the one
DIY path that doesn't need them ("Link Remote MCP Server") is gated by a
`custom-providers-enabled` feature flag
(`src/metorial/modules/flags/src/definitions.ts`). This repo's default now
enables it (there is no override for self-hosting anywhere, so the default
is what ships), but the published `ghcr.io/metorial/metorial-api:dev` image
used by the default compose stack predates that fix and still runs with it
disabled - only an api built from source picks up the enabled default.

**Current ceiling**, after building the api from source
(`deployment/dockerfiles/api.Dockerfile` - see
`self-hosting-evidence/SELF-HOSTING-NOTES.md` for the two Dockerfile fixes
needed and a build-memory workaround): a DIY remote MCP server can be
created and deployed against a real external endpoint (verified live
against GitHub's own production remote MCP server), and its `initialize`
handshake succeeds - but the first actual tool call fails, because nothing
in the current UI or API surfaces a way to complete OAuth for a
manually-added remote provider, so calls needing real auth are rejected by
the upstream server itself. Container-type MCP servers remain categorically
blocked regardless (the Holopod execution engine has no source in this
repository).

## Troubleshooting

- **API container restarts with `ENV VALIDATION: <var>`** - the container is
  missing an environment variable; check `self-hosting/.env` against
  `.env.example`.
- **Migrations fail mentioning `prisma.config.ts`** - make sure the compose
  bind-mounts `deployment/skeleton/prisma.config.ts` (present in the shipped
  compose file); Prisma 7 requires it to resolve the datasource URL.
- **Port 4318 already allocated** - another process (often an OpenTelemetry
  collector) owns 4318; set `FILES_PORT` to a free port.
- **`Unable to reach server http://relay:52110` (and similar) in api logs** -
  expected background retries for unbundled sibling services; they do not
  affect login or the dashboard.
