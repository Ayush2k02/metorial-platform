import { Service } from '@lowerdeck/service';
import {
  db,
  getId,
  withTransaction,
  type DeploymentHealthProbeStatus,
  type DeploymentHealthState,
  type Monitor,
  type ProviderDeployment,
  type TransactionDB
} from '@metorial-subspace/db';

// A single failed probe only degrades a deployment; it takes this many
// consecutive failures before we declare it down, so one transient backend
// hiccup does not page anyone.
export let DEPLOYMENT_HEALTH_DOWN_AFTER_CONSECUTIVE_FAILURES = 2;

export interface DeploymentHealthProbeResult {
  handshake: {
    status: DeploymentHealthProbeStatus;
    errorCode?: string;
    errorMessage?: string;
  };
  tools: {
    status: DeploymentHealthProbeStatus;
    toolCount?: number;
    schemaFingerprint?: string;
  };
  auth: {
    status: DeploymentHealthProbeStatus;
    expiresAt?: Date;
    errorCode?: string;
    errorMessage?: string;
  };
  latencyMs?: number;
}

let stateRank: Record<DeploymentHealthState, number> = {
  unknown: 0,
  operational: 0,
  auth_expiring: 1,
  degraded: 2,
  down: 3
};

export let classifyCheckState = (
  probe: DeploymentHealthProbeResult
): DeploymentHealthState => {
  if (
    probe.handshake.status === 'failed' ||
    probe.tools.status === 'failed' ||
    probe.auth.status === 'failed'
  ) {
    return 'down';
  }

  if (probe.handshake.status === 'warning' || probe.tools.status === 'warning') {
    return 'degraded';
  }

  if (probe.auth.status === 'warning') return 'auth_expiring';

  if (probe.handshake.status === 'skipped') return 'unknown';

  return 'operational';
};

export let rollupHealthState = (d: {
  previous: { state: DeploymentHealthState; consecutiveFailures: number };
  checkState: DeploymentHealthState;
}): { state: DeploymentHealthState; consecutiveFailures: number } => {
  if (d.checkState === 'unknown') {
    return {
      state: d.previous.state,
      consecutiveFailures: d.previous.consecutiveFailures
    };
  }

  if (d.checkState === 'down') {
    let consecutiveFailures = d.previous.consecutiveFailures + 1;

    return {
      state:
        consecutiveFailures >= DEPLOYMENT_HEALTH_DOWN_AFTER_CONSECUTIVE_FAILURES ||
        d.previous.state === 'down'
          ? 'down'
          : 'degraded',
      consecutiveFailures
    };
  }

  return { state: d.checkState, consecutiveFailures: 0 };
};

export let shouldRaiseAlert = (d: {
  previousState: DeploymentHealthState;
  nextState: DeploymentHealthState;
}) => stateRank[d.nextState] > 0 && stateRank[d.nextState] > stateRank[d.previousState];

export let shouldResolveAlerts = (d: {
  previousState: DeploymentHealthState;
  nextState: DeploymentHealthState;
}) => d.nextState === 'operational' && stateRank[d.previousState] > 0;

let updateMonitorAlertWindow = async (d: {
  db: TransactionDB;
  monitorOid: bigint;
  timestamp: Date;
}) => {
  await d.db.monitor.updateMany({
    where: {
      oid: d.monitorOid,
      OR: [{ firstAlertAt: null }, { firstAlertAt: { gt: d.timestamp } }]
    },
    data: { firstAlertAt: d.timestamp }
  });

  await d.db.monitor.updateMany({
    where: {
      oid: d.monitorOid,
      OR: [{ lastAlertAt: null }, { lastAlertAt: { lt: d.timestamp } }]
    },
    data: { lastAlertAt: d.timestamp }
  });
};

class deploymentHealthInternalServiceImpl {
  async recordProbeResult(d: {
    monitor: Monitor;
    deployment: ProviderDeployment;
    probe: DeploymentHealthProbeResult;
    sessionOid?: bigint | null;
    timestamp?: Date;
  }) {
    let timestamp = d.timestamp ?? new Date();
    let checkState = classifyCheckState(d.probe);

    return await withTransaction(async tx => {
      let previousStatus = await tx.deploymentHealthStatus.findUnique({
        where: { deploymentOid: d.deployment.oid }
      });

      let previous = {
        state: previousStatus?.state ?? ('unknown' as DeploymentHealthState),
        consecutiveFailures: previousStatus?.consecutiveFailures ?? 0
      };
      let next = rollupHealthState({ previous, checkState });

      let schemaChanged = !!(
        d.probe.tools.schemaFingerprint &&
        previousStatus?.lastSchemaFingerprint &&
        previousStatus.lastSchemaFingerprint !== d.probe.tools.schemaFingerprint
      );

      let check = await tx.deploymentHealthCheck.create({
        data: {
          ...getId('deploymentHealthCheck'),
          monitorOid: d.monitor.oid,
          deploymentOid: d.deployment.oid,
          sessionOid: d.sessionOid ?? undefined,
          state: next.state,
          handshakeStatus: d.probe.handshake.status,
          toolsStatus: d.probe.tools.status,
          authStatus: d.probe.auth.status,
          toolCount: d.probe.tools.toolCount,
          schemaFingerprint: d.probe.tools.schemaFingerprint,
          schemaChanged,
          authExpiresAt: d.probe.auth.expiresAt,
          latencyMs: d.probe.latencyMs,
          errorCode: d.probe.handshake.errorCode ?? d.probe.auth.errorCode,
          errorMessage: d.probe.handshake.errorMessage ?? d.probe.auth.errorMessage,
          tenantOid: d.monitor.tenantOid,
          environmentOid: d.monitor.environmentOid,
          solutionOid: d.monitor.solutionOid,
          createdAt: timestamp
        }
      });

      let stateChanged = next.state !== previous.state;

      await tx.deploymentHealthStatus.upsert({
        where: { deploymentOid: d.deployment.oid },
        update: {
          monitorOid: d.monitor.oid,
          state: next.state,
          stateSince: stateChanged ? timestamp : undefined,
          consecutiveFailures: next.consecutiveFailures,
          lastCheckOid: check.oid,
          lastCheckedAt: timestamp,
          lastSchemaFingerprint: d.probe.tools.schemaFingerprint ?? undefined
        },
        create: {
          ...getId('deploymentHealthStatus'),
          deploymentOid: d.deployment.oid,
          monitorOid: d.monitor.oid,
          state: next.state,
          stateSince: timestamp,
          consecutiveFailures: next.consecutiveFailures,
          lastCheckOid: check.oid,
          lastCheckedAt: timestamp,
          lastSchemaFingerprint: d.probe.tools.schemaFingerprint,
          tenantOid: d.monitor.tenantOid,
          environmentOid: d.monitor.environmentOid,
          solutionOid: d.monitor.solutionOid
        }
      });

      if (shouldRaiseAlert({ previousState: previous.state, nextState: next.state })) {
        let alertId = getId('monitorAlert');

        await tx.monitorAlert.create({
          data: {
            ...alertId,
            status: 'pending',
            monitorOid: d.monitor.oid,
            deploymentHealthCheckOid: check.oid,
            tenantOid: d.monitor.tenantOid,
            environmentOid: d.monitor.environmentOid,
            solutionOid: d.monitor.solutionOid,
            createdAt: timestamp
          }
        });

        await tx.monitorAlertEvent.create({
          data: {
            ...getId('monitorAlertEvent'),
            type: 'created',
            monitorAlertOid: alertId.oid,
            createdAt: timestamp
          }
        });

        await updateMonitorAlertWindow({
          db: tx,
          monitorOid: d.monitor.oid,
          timestamp
        });
      }

      if (shouldResolveAlerts({ previousState: previous.state, nextState: next.state })) {
        let pendingAlerts = await tx.monitorAlert.findMany({
          where: {
            monitorOid: d.monitor.oid,
            status: 'pending',
            deploymentHealthCheckOid: { not: null }
          },
          select: { oid: true }
        });

        if (pendingAlerts.length) {
          await tx.monitorAlert.updateMany({
            where: { oid: { in: pendingAlerts.map(alert => alert.oid) } },
            data: { status: 'resolved', resolvedAt: timestamp }
          });

          await tx.monitorAlertEvent.createMany({
            data: pendingAlerts.map(alert => ({
              ...getId('monitorAlertEvent'),
              type: 'resolved' as const,
              monitorAlertOid: alert.oid,
              createdAt: timestamp
            }))
          });
        }
      }

      return {
        check,
        previousState: previous.state,
        state: next.state,
        stateChanged
      };
    });
  }

  async getHealthStatusForDeployment(d: { deployment: Pick<ProviderDeployment, 'oid'> }) {
    return await db.deploymentHealthStatus.findUnique({
      where: { deploymentOid: d.deployment.oid },
      include: { lastCheck: true }
    });
  }
}

export let deploymentHealthInternalService = Service.create(
  'deploymentHealthInternalService',
  () => new deploymentHealthInternalServiceImpl()
).build();
