import { v } from '@lowerdeck/validation';
import { Presenter } from '@metorial/presenter';
import { deploymentHealthCheckType, deploymentHealthStatusType } from '../../types';

let deploymentHealthStateSchema = v.enumOf([
  'unknown',
  'operational',
  'degraded',
  'down',
  'auth_expiring'
] as const);

let deploymentHealthProbeStatusSchema = v.enumOf([
  'ok',
  'warning',
  'failed',
  'skipped'
] as const);

let deploymentPreviewSchema = v.object({
  object: v.literal('provider.deployment_preview'),
  id: v.string(),
  status: v.enumOf(['active', 'archived', 'deleted'] as const),
  name: v.nullable(v.string()),
  provider_id: v.string(),
  provider_name: v.string()
});

let presentDeploymentPreview = (deployment: {
  id: string;
  status: 'active' | 'archived' | 'deleted';
  name: string | null;
  providerId: string;
  providerName: string;
}) => ({
  object: 'provider.deployment_preview' as const,
  id: deployment.id,
  status: deployment.status,
  name: deployment.name,
  provider_id: deployment.providerId,
  provider_name: deployment.providerName
});

export let v1DeploymentHealthCheckPresenter = Presenter.create(deploymentHealthCheckType)
  .presenter(async ({ check }) => ({
    object: 'monitor.deployment_health_check' as const,
    id: check.id,
    monitor_id: check.monitorId,
    deployment: presentDeploymentPreview(check.deployment),
    session_id: check.sessionId,
    state: check.state,
    handshake_status: check.handshakeStatus,
    tools_status: check.toolsStatus,
    auth_status: check.authStatus,
    tool_count: check.toolCount,
    schema_fingerprint: check.schemaFingerprint,
    schema_changed: check.schemaChanged,
    auth_expires_at: check.authExpiresAt,
    latency_ms: check.latencyMs,
    error_code: check.errorCode,
    error_message: check.errorMessage,
    created_at: check.createdAt
  }))
  .schema(
    v.object({
      object: v.literal('monitor.deployment_health_check'),
      id: v.string(),
      monitor_id: v.string(),
      deployment: deploymentPreviewSchema,
      session_id: v.nullable(v.string()),
      state: deploymentHealthStateSchema,
      handshake_status: deploymentHealthProbeStatusSchema,
      tools_status: deploymentHealthProbeStatusSchema,
      auth_status: deploymentHealthProbeStatusSchema,
      tool_count: v.nullable(v.number()),
      schema_fingerprint: v.nullable(v.string()),
      schema_changed: v.boolean(),
      auth_expires_at: v.nullable(v.date()),
      latency_ms: v.nullable(v.number()),
      error_code: v.nullable(v.string()),
      error_message: v.nullable(v.string()),
      created_at: v.date()
    })
  )
  .build();

let deploymentHealthCheckPreviewSchema = v.object({
  object: v.literal('monitor.deployment_health_check_preview'),
  id: v.string(),
  state: deploymentHealthStateSchema,
  handshake_status: deploymentHealthProbeStatusSchema,
  tools_status: deploymentHealthProbeStatusSchema,
  auth_status: deploymentHealthProbeStatusSchema,
  tool_count: v.nullable(v.number()),
  auth_expires_at: v.nullable(v.date()),
  latency_ms: v.nullable(v.number()),
  error_code: v.nullable(v.string()),
  error_message: v.nullable(v.string()),
  session_id: v.nullable(v.string()),
  created_at: v.date()
});

export let v1DeploymentHealthStatusPresenter = Presenter.create(deploymentHealthStatusType)
  .presenter(async ({ status }) => ({
    object: 'monitor.deployment_health_status' as const,
    id: status.id,
    monitor_id: status.monitorId,
    deployment: presentDeploymentPreview(status.deployment),
    state: status.state,
    state_since: status.stateSince,
    consecutive_failures: status.consecutiveFailures,
    last_check: status.lastCheck
      ? {
          object: 'monitor.deployment_health_check_preview' as const,
          id: status.lastCheck.id,
          state: status.lastCheck.state,
          handshake_status: status.lastCheck.handshakeStatus,
          tools_status: status.lastCheck.toolsStatus,
          auth_status: status.lastCheck.authStatus,
          tool_count: status.lastCheck.toolCount,
          auth_expires_at: status.lastCheck.authExpiresAt,
          latency_ms: status.lastCheck.latencyMs,
          error_code: status.lastCheck.errorCode,
          error_message: status.lastCheck.errorMessage,
          session_id: status.lastCheck.sessionId,
          created_at: status.lastCheck.createdAt
        }
      : null,
    last_checked_at: status.lastCheckedAt,
    created_at: status.createdAt,
    updated_at: status.updatedAt
  }))
  .schema(
    v.object({
      object: v.literal('monitor.deployment_health_status'),
      id: v.string(),
      monitor_id: v.string(),
      deployment: deploymentPreviewSchema,
      state: deploymentHealthStateSchema,
      state_since: v.date(),
      consecutive_failures: v.number(),
      last_check: v.nullable(deploymentHealthCheckPreviewSchema),
      last_checked_at: v.nullable(v.date()),
      created_at: v.date(),
      updated_at: v.date()
    })
  )
  .build();
