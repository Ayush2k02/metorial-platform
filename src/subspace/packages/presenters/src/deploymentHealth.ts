import type {
  DeploymentHealthCheck,
  DeploymentHealthProbeStatus,
  DeploymentHealthState,
  DeploymentHealthStatus,
  Monitor,
  Provider,
  ProviderDeployment,
  Session
} from '@metorial-subspace/db';

let deploymentPreview = (deployment: ProviderDeployment & { provider: Provider }) => ({
  object: 'provider.deployment_preview' as const,
  id: deployment.id,
  status: deployment.status,
  name: deployment.name,
  providerId: deployment.provider.id,
  providerName: deployment.provider.name
});

export type DeploymentHealthCheckPresenterProps = DeploymentHealthCheck & {
  deployment: ProviderDeployment & { provider: Provider };
  monitor: Monitor;
  session: Session | null;
};

export let deploymentHealthCheckPresenter = (
  check: DeploymentHealthCheckPresenterProps
) => ({
  object: 'monitor.deployment_health_check',
  id: check.id,
  monitorId: check.monitor.id,
  deployment: deploymentPreview(check.deployment),
  sessionId: check.session?.id ?? null,
  state: check.state as DeploymentHealthState,
  handshakeStatus: check.handshakeStatus as DeploymentHealthProbeStatus,
  toolsStatus: check.toolsStatus as DeploymentHealthProbeStatus,
  authStatus: check.authStatus as DeploymentHealthProbeStatus,
  toolCount: check.toolCount,
  schemaFingerprint: check.schemaFingerprint,
  schemaChanged: check.schemaChanged,
  authExpiresAt: check.authExpiresAt,
  latencyMs: check.latencyMs,
  errorCode: check.errorCode,
  errorMessage: check.errorMessage,
  createdAt: check.createdAt
});

export type DeploymentHealthStatusPresenterProps = DeploymentHealthStatus & {
  deployment: ProviderDeployment & { provider: Provider };
  monitor: Monitor;
  lastCheck: (DeploymentHealthCheck & { session: Session | null }) | null;
};

export let deploymentHealthStatusPresenter = (
  status: DeploymentHealthStatusPresenterProps
) => ({
  object: 'monitor.deployment_health_status',
  id: status.id,
  monitorId: status.monitor.id,
  deployment: deploymentPreview(status.deployment),
  state: status.state as DeploymentHealthState,
  stateSince: status.stateSince,
  consecutiveFailures: status.consecutiveFailures,
  lastCheck: status.lastCheck
    ? {
        object: 'monitor.deployment_health_check_preview' as const,
        id: status.lastCheck.id,
        state: status.lastCheck.state as DeploymentHealthState,
        handshakeStatus: status.lastCheck.handshakeStatus as DeploymentHealthProbeStatus,
        toolsStatus: status.lastCheck.toolsStatus as DeploymentHealthProbeStatus,
        authStatus: status.lastCheck.authStatus as DeploymentHealthProbeStatus,
        toolCount: status.lastCheck.toolCount,
        authExpiresAt: status.lastCheck.authExpiresAt,
        latencyMs: status.lastCheck.latencyMs,
        errorCode: status.lastCheck.errorCode,
        errorMessage: status.lastCheck.errorMessage,
        sessionId: status.lastCheck.session?.id ?? null,
        createdAt: status.lastCheck.createdAt
      }
    : null,
  lastCheckedAt: status.lastCheckedAt,
  createdAt: status.createdAt,
  updatedAt: status.updatedAt
});
