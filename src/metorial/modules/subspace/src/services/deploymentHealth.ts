import { createSubspaceService } from '../lib/subspaceService';
import { subspace } from '../subspace';

export let subspaceDeploymentHealthService = createSubspaceService(
  subspace.deploymentHealth,
  ['listStatuses', 'listChecks'],
  () => ({})
);

export type SubspaceDeploymentHealthStatus = Awaited<
  ReturnType<typeof subspace.deploymentHealth.listStatuses>
>['items'][number];

export type SubspaceDeploymentHealthCheck = Awaited<
  ReturnType<typeof subspace.deploymentHealth.listChecks>
>['items'][number];
