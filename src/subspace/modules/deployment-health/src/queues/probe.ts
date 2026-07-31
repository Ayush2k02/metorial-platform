import { createCron } from '@lowerdeck/cron';
import { combineQueueProcessors, createQueue } from '@lowerdeck/queue';
import { db } from '@metorial-subspace/db';
import { env } from '../env';
import { runDeploymentHealthProbe } from '../lib/probe';

// Deployments are probed at most once per interval; the scan cron runs more
// often so a due deployment is picked up promptly.
export let DEPLOYMENT_HEALTH_PROBE_INTERVAL_MINUTES = 60;

let deploymentHealthProbeScanCron = createCron(
  {
    name: 'sub/dhealth/probe/cron',
    cron: '*/15 * * * *',
    redisUrl: env.service.REDIS_URL
  },
  async () => {
    await deploymentHealthProbeScanQueue.add({});
  }
);

export let deploymentHealthProbeScanQueue = createQueue<{ cursor?: string }>({
  name: 'sub/dhealth/probe/scan',
  redisUrl: env.service.REDIS_URL
});

let deploymentHealthProbeScanQueueProcessor = deploymentHealthProbeScanQueue.process(
  async data => {
    let intervalMs = DEPLOYMENT_HEALTH_PROBE_INTERVAL_MINUTES * 60 * 1000;
    let cutoff = new Date(Date.now() - intervalMs);

    let monitors = await db.monitor.findMany({
      where: {
        target: 'deployment_health',
        status: 'active',
        deploymentOid: { not: null },
        id: data.cursor ? { gt: data.cursor } : undefined,
        OR: [
          { deploymentHealthStatuses: { none: {} } },
          { deploymentHealthStatuses: { some: { lastCheckedAt: { lt: cutoff } } } }
        ]
      },
      orderBy: { id: 'asc' },
      take: 100,
      select: { id: true }
    });
    if (monitors.length === 0) return;

    let probeWindow = Math.floor(Date.now() / intervalMs);
    await deploymentHealthProbeSingleQueue.addManyWithOps(
      monitors.map(monitor => ({
        data: { monitorId: monitor.id },
        opts: { id: `${monitor.id}.${probeWindow}` }
      }))
    );

    let lastMonitor = monitors[monitors.length - 1];
    if (!lastMonitor) return;

    await deploymentHealthProbeScanQueue.add({
      cursor: lastMonitor.id
    });
  }
);

export let deploymentHealthProbeSingleQueue = createQueue<{
  monitorId: string;
}>({
  name: 'sub/dhealth/probe/single',
  redisUrl: env.service.REDIS_URL,
  workerOpts: {
    // Probes fan out over every active deployment; keep a hard rate ceiling so
    // probe traffic cannot starve the shared discovery pipeline or backends.
    concurrency: 3,
    limiter: { max: 30, duration: 60_000 }
  }
});

let deploymentHealthProbeSingleQueueProcessor = deploymentHealthProbeSingleQueue.process(
  async data => {
    await runDeploymentHealthProbe({ monitorId: data.monitorId });
  }
);

export let deploymentHealthProbeProcessors = combineQueueProcessors([
  deploymentHealthProbeScanCron,
  deploymentHealthProbeScanQueueProcessor,
  deploymentHealthProbeSingleQueueProcessor
]);
