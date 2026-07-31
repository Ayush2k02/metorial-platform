import { Paginator } from '@lowerdeck/pagination';
import { Service } from '@lowerdeck/service';
import {
  db,
  getId,
  withTransaction,
  type DeploymentHealthProbeStatus,
  type DeploymentHealthState,
  type Monitor,
  type Prisma,
  type ProviderDeployment,
  type TransactionDB
} from '@metorial-subspace/db';
import {
  normalizeDateFilter,
  resolveMonitorOids,
  resolveProviderDeploymentOids,
  type DateFilter,
  type Scope
} from './_shared';

export let deploymentHealthStatusInclude = {
  deployment: { include: { provider: true } },
  monitor: true,
  lastCheck: { include: { session: true } }
} as const;

export type DeploymentHealthStatusWithRelations = Prisma.DeploymentHealthStatusGetPayload<{
  include: typeof deploymentHealthStatusInclude;
}>;

export let deploymentHealthCheckInclude = {
  deployment: { include: { provider: true } },
  monitor: true,
  session: true
} as const;

export type DeploymentHealthCheckWithRelations = Prisma.DeploymentHealthCheckGetPayload<{
  include: typeof deploymentHealthCheckInclude;
}>;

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

let resolvePendingDeploymentHealthAlerts = async (d: {
  db: TransactionDB;
  monitorOids: bigint[];
  timestamp: Date;
}) => {
  if (!d.monitorOids.length) return;

  let pendingAlerts = await d.db.monitorAlert.findMany({
    where: {
      monitorOid: { in: d.monitorOids },
      status: 'pending',
      deploymentHealthCheckOid: { not: null }
    },
    select: { oid: true }
  });

  if (!pendingAlerts.length) return;

  await d.db.monitorAlert.updateMany({
    where: { oid: { in: pendingAlerts.map(alert => alert.oid) } },
    data: { status: 'resolved', resolvedAt: d.timestamp }
  });

  await d.db.monitorAlertEvent.createMany({
    data: pendingAlerts.map(alert => ({
      ...getId('monitorAlertEvent'),
      type: 'resolved' as const,
      monitorAlertOid: alert.oid,
      createdAt: d.timestamp
    }))
  });
};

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
        await resolvePendingDeploymentHealthAlerts({
          db: tx,
          monitorOids: [d.monitor.oid],
          timestamp
        });
      }

      return {
        check,
        previousState: previous.state,
        state: next.state,
        stateChanged
      };
    });
  }

  async deactivateDeploymentHealthMonitors(d: {
    where: Prisma.MonitorWhereInput;
    timestamp?: Date;
  }) {
    let timestamp = d.timestamp ?? new Date();

    return await withTransaction(async tx => {
      let monitors = await tx.monitor.findMany({
        where: { ...d.where, target: 'deployment_health', status: 'active' },
        select: { oid: true }
      });
      if (!monitors.length) return;

      let monitorOids = monitors.map(monitor => monitor.oid);

      await tx.monitor.updateMany({
        where: { oid: { in: monitorOids } },
        data: { status: 'inactive' }
      });

      await tx.deploymentHealthStatus.deleteMany({
        where: { monitorOid: { in: monitorOids } }
      });

      await resolvePendingDeploymentHealthAlerts({ db: tx, monitorOids, timestamp });
    });
  }

  async getHealthStatusForDeployment(d: { deployment: Pick<ProviderDeployment, 'oid'> }) {
    return await db.deploymentHealthStatus.findUnique({
      where: { deploymentOid: d.deployment.oid },
      include: { lastCheck: true }
    });
  }

  async listDeploymentHealthStatuses(
    d: Scope & {
      ids?: string[];
      deploymentIds?: string[];
      monitorIds?: string[];
      states?: DeploymentHealthState[];
    }
  ) {
    let [deploymentOids, monitorOids] = await Promise.all([
      resolveProviderDeploymentOids(d.deploymentIds, d),
      resolveMonitorOids(d.monitorIds, d)
    ]);

    return Paginator.create<DeploymentHealthStatusWithRelations>(({ prisma }) =>
      prisma(async opts => {
        return await db.deploymentHealthStatus.findMany({
          ...opts,
          where: {
            tenantOid: d.tenant.oid,
            environmentOid: d.environment.oid,
            solutionOid: d.solution.oid,
            // Non-active deployments are hidden from the Health page; their
            // statuses are pruned by the reconcile loop, this filter covers
            // the window until it runs.
            deployment: { status: 'active' },
            AND: [
              d.ids ? { id: { in: d.ids } } : undefined!,
              deploymentOids ? { deploymentOid: { in: deploymentOids } } : undefined!,
              monitorOids ? { monitorOid: { in: monitorOids } } : undefined!,
              d.states ? { state: { in: d.states } } : undefined!
            ].filter(Boolean)
          },
          include: deploymentHealthStatusInclude
        });
      })
    );
  }

  async listDeploymentHealthChecks(
    d: Scope & {
      ids?: string[];
      deploymentIds?: string[];
      monitorIds?: string[];
      states?: DeploymentHealthState[];
      createdAt?: DateFilter;
    }
  ) {
    let [deploymentOids, monitorOids] = await Promise.all([
      resolveProviderDeploymentOids(d.deploymentIds, d),
      resolveMonitorOids(d.monitorIds, d)
    ]);

    return Paginator.create<DeploymentHealthCheckWithRelations>(({ prisma }) =>
      prisma(async opts => {
        return await db.deploymentHealthCheck.findMany({
          ...opts,
          where: {
            tenantOid: d.tenant.oid,
            environmentOid: d.environment.oid,
            solutionOid: d.solution.oid,
            AND: [
              d.ids ? { id: { in: d.ids } } : undefined!,
              deploymentOids ? { deploymentOid: { in: deploymentOids } } : undefined!,
              monitorOids ? { monitorOid: { in: monitorOids } } : undefined!,
              d.states ? { state: { in: d.states } } : undefined!,
              d.createdAt ? { createdAt: normalizeDateFilter(d.createdAt) } : undefined!
            ].filter(Boolean)
          },
          include: deploymentHealthCheckInclude
        });
      })
    );
  }
}

export let deploymentHealthInternalService = Service.create(
  'deploymentHealthInternalService',
  () => new deploymentHealthInternalServiceImpl()
).build();
