import { db, type ProviderAuthConfig } from '@metorial-subspace/db';
import {
  deploymentHealthInternalService,
  type DeploymentHealthProbeResult
} from '@metorial-subspace/module-monitor';
import {
  providerDeploymentConfigPairInternalService,
  providerDeploymentInternalService
} from '@metorial-subspace/module-provider-internal';
import { providerDeploymentConfigPairSyncSpecificationQueue } from '@metorial-subspace/module-provider-internal/src/queues/deploymentConfigPair/syncSpec';
import { sessionService } from '@metorial-subspace/module-session';
import {
  AUTH_ERROR_LOOKBACK_HOURS,
  classifyAuthState,
  classifyDiscoveryOutcome,
  computeSchemaFingerprint
} from './classify';

let probeAuthConfig = async (d: {
  authConfig: Pick<ProviderAuthConfig, 'oid' | 'status'> | null;
  now: Date;
}): Promise<DeploymentHealthProbeResult['auth']> => {
  if (!d.authConfig) {
    return classifyAuthState({
      authConfigStatus: null,
      credentialsExpireAt: null,
      recentErrorCode: null,
      recentErrorMessage: null,
      now: d.now
    });
  }

  let errorCutoff = new Date(d.now.getTime() - AUTH_ERROR_LOOKBACK_HOURS * 60 * 60 * 1000);

  // Read-only inspection: we look at recorded credential expiry and recent auth
  // errors instead of exercising token refresh flows, which could consume
  // single-use refresh tokens.
  let [latestImport, recentError] = await Promise.all([
    db.providerAuthImport.findFirst({
      where: { authConfigOid: d.authConfig.oid, expiresAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { expiresAt: true }
    }),
    db.providerAuthConfigError.findFirst({
      where: { authConfigOid: d.authConfig.oid, createdAt: { gt: errorCutoff } },
      orderBy: { createdAt: 'desc' },
      select: { code: true, message: true }
    })
  ]);

  return classifyAuthState({
    authConfigStatus: d.authConfig.status,
    credentialsExpireAt: latestImport?.expiresAt ?? null,
    recentErrorCode: recentError?.code ?? null,
    recentErrorMessage: recentError?.message ?? null,
    now: d.now
  });
};

export let runDeploymentHealthProbe = async (d: { monitorId: string }) => {
  let monitor = await db.monitor.findUnique({
    where: { id: d.monitorId },
    include: {
      tenant: true,
      environment: true,
      solution: true,
      deployment: {
        include: {
          provider: { include: { defaultVariant: { include: { currentVersion: true } } } },
          currentVersion: true,
          defaultConfig: { include: { currentVersion: true } },
          defaultAuthConfig: { include: { currentVersion: true } }
        }
      }
    }
  });
  if (!monitor || monitor.target !== 'deployment_health' || monitor.status !== 'active') {
    return;
  }

  let deployment = monitor.deployment;

  // A deployment that is archived, hard-deleted (SetNull leaves deploymentOid
  // null), or ephemeral is no longer monitored: deactivate the monitor and
  // prune its health status so it disappears from the Health page.
  if (!deployment || deployment.status !== 'active' || deployment.isEphemeral) {
    await db.monitor.updateMany({
      where: { oid: monitor.oid },
      data: { status: 'inactive' }
    });
    await db.deploymentHealthStatus.deleteMany({
      where: { monitorOid: monitor.oid }
    });
    return;
  }

  let now = new Date();

  let handshake: DeploymentHealthProbeResult['handshake'];
  let tools: DeploymentHealthProbeResult['tools'];
  let latencyMs: number | undefined;

  if (!deployment.defaultConfig?.currentVersion) {
    handshake = { status: 'skipped' };
    tools = { status: 'skipped' };
  } else {
    let startedAt = Date.now();

    let version = await providerDeploymentInternalService.getCurrentVersionOptional({
      environment: monitor.environment,
      deployment,
      provider: deployment.provider
    });

    let pair =
      version?.specificationOid &&
      deployment.currentVersion &&
      (!deployment.defaultAuthConfig || deployment.defaultAuthConfig.currentVersion)
        ? await providerDeploymentConfigPairInternalService.useDeploymentConfigPair({
            deployment,
            config: deployment.defaultConfig,
            authConfig: deployment.defaultAuthConfig,
            version
          })
        : null;

    latencyMs = Date.now() - startedAt;

    let outcome = classifyDiscoveryOutcome({
      hasUsableVersion: !!version?.specificationOid,
      pairVersion: pair?.version ?? null
    });
    handshake = outcome.handshake;

    let specificationOid = pair?.version?.specificationOid ?? null;
    if (outcome.toolsStatus === 'ok' && specificationOid) {
      let providerTools = await db.providerTool.findMany({
        where: { specificationOid },
        select: { key: true, hash: true }
      });

      tools = {
        status: providerTools.length === 0 ? 'warning' : 'ok',
        toolCount: providerTools.length,
        schemaFingerprint: await computeSchemaFingerprint(providerTools)
      };
    } else {
      tools = { status: outcome.toolsStatus };
    }

    // Trigger a fresh discovery through the regular pipeline so the next probe
    // cycle classifies a recent handshake instead of a stale one. Discovery is
    // the platform's own MCP handshake + tools/list and has no side effects on
    // the provider beyond that.
    if (pair && version) {
      await providerDeploymentConfigPairSyncSpecificationQueue.add(
        {
          providerDeploymentConfigPairId: pair.pair.id,
          versionId: version.id
        },
        { deduplication: { id: `dhealth.${pair.pair.id}.${version.id}` } }
      );
    }
  }

  let auth = await probeAuthConfig({
    authConfig: deployment.defaultAuthConfig,
    now
  });

  // The probe is recorded as an ordinary session so it can be inspected with
  // the existing session detail UI, just like any agent traffic.
  let session = null;
  try {
    session = await sessionService.createSession({
      tenant: monitor.tenant,
      solution: monitor.solution,
      environment: monitor.environment,
      input: {
        name: `Health probe: ${deployment.name ?? deployment.provider.name}`,
        metadata: { deploymentHealthProbe: true },
        privateMetadata: { deploymentHealthMonitorId: monitor.id },
        providers: [{ deploymentId: deployment.id }]
      }
    });
  } catch {
    // A deployment that cannot even be bound into a session still gets its
    // check recorded; the discovery outcome will surface what is wrong.
  }

  return await deploymentHealthInternalService.recordProbeResult({
    monitor,
    deployment,
    probe: { handshake, tools, auth, latencyMs },
    sessionOid: session?.oid ?? null,
    timestamp: now
  });
};
