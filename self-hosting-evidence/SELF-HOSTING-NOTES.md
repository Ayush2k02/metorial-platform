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
