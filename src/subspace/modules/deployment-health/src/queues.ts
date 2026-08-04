import { combineQueueProcessors } from '@lowerdeck/queue';
import { deploymentHealthProbeProcessors } from './queues/probe';
import { reconcileDeploymentHealthMonitorProcessors } from './queues/reconcile';

export let deploymentHealthQueueProcessor = combineQueueProcessors([
  reconcileDeploymentHealthMonitorProcessors,
  deploymentHealthProbeProcessors
]);
