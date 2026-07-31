import { createCron } from '@lowerdeck/cron';
import { combineQueueProcessors, createQueue, QueueRetryError } from '@lowerdeck/queue';
import { db } from '@metorial-subspace/db';
import { monitorInternalService } from '@metorial-subspace/module-monitor';
import { env } from '../env';

export let reconcileDeploymentHealthMonitorsForTenant = async (tenantId: string) => {
  let tenant = await db.tenant.findUnique({
    where: { id: tenantId }
  });
  if (!tenant) return;

  let deployments = await db.providerDeployment.findMany({
    where: {
      tenantOid: tenant.oid,
      status: 'active',
      isEphemeral: false
    },
    include: {
      environment: true,
      solution: true,
      provider: true
    },
    orderBy: { id: 'asc' }
  });

  try {
    for (let deployment of deployments) {
      await monitorInternalService.upsertDeploymentHealthMonitor({
        tenant,
        environment: deployment.environment,
        solution: deployment.solution,
        deployment,
        provider: deployment.provider
      });
    }

    // Deployments that were archived, hard-deleted (SetNull leaves
    // deploymentOid null), or turned ephemeral are no longer monitored:
    // deactivate their monitors and prune their health statuses so they
    // disappear from the Health page.
    await db.monitor.updateMany({
      where: {
        tenantOid: tenant.oid,
        target: 'deployment_health',
        status: 'active',
        OR: [
          { deploymentOid: null },
          { deployment: { OR: [{ status: { not: 'active' } }, { isEphemeral: true }] } }
        ]
      },
      data: { status: 'inactive' }
    });

    await db.deploymentHealthStatus.deleteMany({
      where: {
        tenantOid: tenant.oid,
        deployment: { OR: [{ status: { not: 'active' } }, { isEphemeral: true }] }
      }
    });
  } catch {
    throw new QueueRetryError();
  }
};

let reconcileDeploymentHealthMonitorsCron = createCron(
  {
    name: 'sub/dhealth/rec/cron',
    cron: '30 * * * *',
    redisUrl: env.service.REDIS_URL
  },
  async () => {
    await reconcileDeploymentHealthMonitorsManyQueue.add({});
  }
);

export let reconcileDeploymentHealthMonitorsManyQueue = createQueue<{ cursor?: string }>({
  name: 'sub/dhealth/rec/many',
  redisUrl: env.service.REDIS_URL
});

let reconcileDeploymentHealthMonitorsManyQueueProcessor =
  reconcileDeploymentHealthMonitorsManyQueue.process(async data => {
    let tenants = await db.tenant.findMany({
      where: {
        id: data.cursor ? { gt: data.cursor } : undefined
      },
      orderBy: { id: 'asc' },
      take: 100,
      select: { id: true }
    });
    if (tenants.length === 0) return;

    await reconcileDeploymentHealthMonitorsSingleQueue.addMany(
      tenants.map(tenant => ({ tenantId: tenant.id }))
    );

    let lastTenant = tenants[tenants.length - 1];
    if (!lastTenant) return;

    await reconcileDeploymentHealthMonitorsManyQueue.add({
      cursor: lastTenant.id
    });
  });

export let reconcileDeploymentHealthMonitorsSingleQueue = createQueue<{
  tenantId: string;
}>({
  name: 'sub/dhealth/rec/single',
  redisUrl: env.service.REDIS_URL,
  workerOpts: { concurrency: 5 }
});

let reconcileDeploymentHealthMonitorsSingleQueueProcessor =
  reconcileDeploymentHealthMonitorsSingleQueue.process(async data => {
    await reconcileDeploymentHealthMonitorsForTenant(data.tenantId);
  });

export let reconcileDeploymentHealthMonitorProcessors = combineQueueProcessors([
  reconcileDeploymentHealthMonitorsCron,
  reconcileDeploymentHealthMonitorsManyQueueProcessor,
  reconcileDeploymentHealthMonitorsSingleQueueProcessor
]);
