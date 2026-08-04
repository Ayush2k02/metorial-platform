import { Hash } from '@lowerdeck/hash';
import type {
  ProviderAuthConfigStatus,
  ProviderDeploymentConfigPairDiscovery,
  ProviderDeploymentConfigPairSpecificationDiscoveryStatus
} from '@metorial-subspace/db';

export interface ProbeStepOutcome {
  status: 'ok' | 'warning' | 'failed' | 'skipped';
  errorCode?: string;
  errorMessage?: string;
}

// Credentials that expire within this window flip the auth probe to a warning
// so customers get an early "auth expiring" signal before agent calls fail.
export let AUTH_EXPIRY_WARNING_HOURS = 72;

// Auth config errors older than this window are considered historical and no
// longer count against the deployment's current health.
export let AUTH_ERROR_LOOKBACK_HOURS = 24;

export let classifyDiscoveryOutcome = (d: {
  hasUsableVersion: boolean;
  pairVersion: {
    specificationDiscoveryStatus: ProviderDeploymentConfigPairSpecificationDiscoveryStatus;
    specificationOid: bigint | null;
    latestDiscoveryRecord: Pick<
      ProviderDeploymentConfigPairDiscovery,
      'status' | 'error' | 'warnings'
    > | null;
  } | null;
}): { handshake: ProbeStepOutcome; toolsStatus: 'ok' | 'failed' } => {
  if (!d.hasUsableVersion) {
    return {
      handshake: {
        status: 'failed',
        errorCode: 'no_usable_version',
        errorMessage: 'Provider has no usable version'
      },
      toolsStatus: 'failed'
    };
  }

  if (!d.pairVersion) {
    return {
      handshake: {
        status: 'failed',
        errorCode: 'pair_resolution_failed',
        errorMessage: 'Unable to resolve the deployment config pair'
      },
      toolsStatus: 'failed'
    };
  }

  let record = d.pairVersion.latestDiscoveryRecord;

  if (d.pairVersion.specificationDiscoveryStatus === 'failed') {
    let error = record?.error;
    let handshake: ProbeStepOutcome =
      error && error.type === 'timeout_error'
        ? {
            status: 'failed',
            errorCode: 'discovery_timeout',
            errorMessage: error.message ?? 'Provider specification discovery timed out'
          }
        : error && error.type === 'mcp_error'
          ? {
              status: 'failed',
              errorCode: String(error.error.code),
              errorMessage:
                error.error.message ??
                `Unable to discover provider capabilities: ${error.error.code}`
            }
          : {
              status: 'failed',
              errorCode: 'discovery_failed',
              errorMessage: 'Failed to discover provider specification'
            };

    if (d.pairVersion.specificationOid) {
      // Discovery failed but an earlier specification is still being served;
      // sessions keep working off the stale spec, so this is degraded, not down.
      return {
        handshake: {
          status: 'warning',
          errorCode: handshake.errorCode,
          errorMessage: handshake.errorMessage
        },
        toolsStatus: 'ok'
      };
    }

    return { handshake, toolsStatus: 'failed' };
  }

  if (d.pairVersion.specificationDiscoveryStatus === 'discovering') {
    return {
      handshake: {
        status: 'warning',
        errorCode: 'discovery_pending',
        errorMessage: 'Provider specification discovery has not completed yet'
      },
      toolsStatus: d.pairVersion.specificationOid ? 'ok' : 'failed'
    };
  }

  if (record?.status === 'succeeded_with_warnings') {
    let warning = record.warnings[0];

    return {
      handshake: {
        status: 'warning',
        errorCode: warning?.code,
        errorMessage: warning?.message
      },
      toolsStatus: d.pairVersion.specificationOid ? 'ok' : 'failed'
    };
  }

  return {
    handshake: { status: 'ok' },
    toolsStatus: d.pairVersion.specificationOid ? 'ok' : 'failed'
  };
};

export let classifyAuthState = (d: {
  authConfigStatus: ProviderAuthConfigStatus | null;
  credentialsExpireAt: Date | null;
  recentErrorCode: string | null;
  recentErrorMessage: string | null;
  now: Date;
}): ProbeStepOutcome & { expiresAt?: Date } => {
  if (d.authConfigStatus === null) return { status: 'skipped' };

  if (d.authConfigStatus !== 'active') {
    return {
      status: 'failed',
      errorCode: `auth_config_${d.authConfigStatus}`,
      errorMessage: `The deployment's auth config is ${d.authConfigStatus}`
    };
  }

  if (d.recentErrorCode !== null) {
    return {
      status: 'failed',
      errorCode: d.recentErrorCode,
      errorMessage: d.recentErrorMessage ?? 'The deployment recently reported auth errors'
    };
  }

  if (d.credentialsExpireAt) {
    if (d.credentialsExpireAt <= d.now) {
      return {
        status: 'failed',
        errorCode: 'auth_credentials_expired',
        errorMessage: 'The deployment credentials have expired',
        expiresAt: d.credentialsExpireAt
      };
    }

    let warningWindowMs = AUTH_EXPIRY_WARNING_HOURS * 60 * 60 * 1000;
    if (d.credentialsExpireAt.getTime() - d.now.getTime() <= warningWindowMs) {
      return {
        status: 'warning',
        errorCode: 'auth_credentials_expiring',
        errorMessage: 'The deployment credentials are about to expire',
        expiresAt: d.credentialsExpireAt
      };
    }

    return { status: 'ok', expiresAt: d.credentialsExpireAt };
  }

  return { status: 'ok' };
};

export let computeSchemaFingerprint = async (
  tools: { key: string; hash: string }[]
): Promise<string> =>
  await Hash.sha256(
    tools
      .map(tool => `${tool.key}:${tool.hash}`)
      .sort()
      .join('\n')
  );
