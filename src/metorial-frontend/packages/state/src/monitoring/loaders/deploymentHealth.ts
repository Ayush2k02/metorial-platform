import {
  DashboardInstanceDeploymentHealthListChecksOutput,
  DashboardInstanceDeploymentHealthListChecksQuery,
  DashboardInstanceDeploymentHealthListStatusesOutput,
  DashboardInstanceDeploymentHealthListStatusesQuery
} from '@metorial/dashboard-sdk';
import { createLoader } from '@metorial/data-hooks';
import { usePaginator } from '../../lib/usePaginator';
import { withAuth } from '../../user';

export let deploymentHealthStatusesLoader = createLoader({
  name: 'deploymentHealthStatuses',
  parents: [],
  fetch: (
    i: { instanceId: string } & DashboardInstanceDeploymentHealthListStatusesQuery
  ): Promise<DashboardInstanceDeploymentHealthListStatusesOutput> =>
    withAuth(sdk => (sdk as any).deploymentHealth.listStatuses(i.instanceId, i)),
  mutators: {}
});

export let useDeploymentHealthStatuses = (
  instanceId: string | null | undefined,
  query?: DashboardInstanceDeploymentHealthListStatusesQuery | null
) => {
  return usePaginator(
    pagination =>
      deploymentHealthStatusesLoader.use(
        instanceId && query !== null ? { instanceId, ...pagination, ...(query ?? {}) } : null
      ),
    JSON.stringify(query ?? {})
  );
};

export let useDeploymentHealthStatusForDeployment = (
  instanceId: string | null | undefined,
  deploymentId: string | null | undefined
) => {
  let statuses = deploymentHealthStatusesLoader.use(
    instanceId && deploymentId ? { instanceId, deploymentId, limit: 1 } : null
  );

  return {
    ...statuses,
    data: statuses.data?.items[0] ?? null
  };
};

export let deploymentHealthChecksLoader = createLoader({
  name: 'deploymentHealthChecks',
  parents: [],
  fetch: (
    i: { instanceId: string } & DashboardInstanceDeploymentHealthListChecksQuery
  ): Promise<DashboardInstanceDeploymentHealthListChecksOutput> =>
    withAuth(sdk => (sdk as any).deploymentHealth.listChecks(i.instanceId, i)),
  mutators: {}
});

export let useDeploymentHealthChecks = (
  instanceId: string | null | undefined,
  query?: DashboardInstanceDeploymentHealthListChecksQuery | null
) => {
  return usePaginator(
    pagination =>
      deploymentHealthChecksLoader.use(
        instanceId && query !== null ? { instanceId, ...pagination, ...(query ?? {}) } : null
      ),
    JSON.stringify(query ?? {})
  );
};

// Recent checks for a single deployment, newest first, fetched directly through
// the loader (no `usePaginator`) so it does not read or write the shared URL
// cursor. This mirrors `useDeploymentHealthStatusForDeployment` and lets a
// per-deployment card fetch its own uptime history without clashing with the
// page-level statuses pagination.
export let useDeploymentHealthChecksForDeployment = (
  instanceId: string | null | undefined,
  deploymentId: string | null | undefined,
  limit = 30
) => {
  return deploymentHealthChecksLoader.use(
    instanceId && deploymentId
      ? { instanceId, deploymentId, limit, order: 'desc' }
      : null
  );
};
