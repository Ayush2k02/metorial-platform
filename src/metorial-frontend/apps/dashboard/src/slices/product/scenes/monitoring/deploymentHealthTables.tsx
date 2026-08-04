import {
  DashboardInstanceDeploymentHealthListChecksOutput,
  DashboardInstanceDeploymentHealthListChecksQuery,
  DashboardInstanceDeploymentHealthListStatusesOutput,
  DashboardInstanceDeploymentHealthListStatusesQuery
} from '@metorial/dashboard-sdk';
import { Paths } from '@metorial/frontend-config';
import {
  useCurrentInstance,
  useDeploymentHealthChecks,
  useDeploymentHealthStatuses
} from '@metorial/state';
import { RenderDate, Text } from '@metorial/ui';
import { ID } from '@metorial/ui-product';
import { Table as DashboardTable } from '../../../../components/table';
import { FilterPayload, TableFilter } from '../../../../components/table/filter';
import {
  TableStateProvider,
  TableStateProviderResult
} from '../../../../components/table/type';
import {
  getDateRangeFilterValue,
  getEnumListFilterValue,
  getStringFilterValue
} from '../../../../lib/dataTableUtils';
import { DeploymentHealthProbeStatusBadge, DeploymentHealthStateBadge } from './badges';

type HealthStatus = DashboardInstanceDeploymentHealthListStatusesOutput['items'][number];
type HealthCheck = DashboardInstanceDeploymentHealthListChecksOutput['items'][number];

let getStateFilterValue = (value: FilterPayload | undefined) =>
  getEnumListFilterValue(value, [
    'unknown',
    'operational',
    'degraded',
    'down',
    'auth_expiring'
  ]);

let stateFilter = {
  id: 'state',
  fields: ['state'],
  label: 'State',
  description: 'Filter by health state' as const,
  type: 'select' as const,
  options: [
    { id: 'operational', label: 'Operational' },
    { id: 'degraded', label: 'Degraded' },
    { id: 'down', label: 'Down' },
    { id: 'auth_expiring', label: 'Auth Expiring' },
    { id: 'unknown', label: 'Unknown' }
  ]
  // Regression guard (bug #1): `TableFilter.description` is the template-literal
  // type `Filter by ${string}`, so `description` must stay a literal (via the
  // `as const` above), not a widened `string`. This `satisfies` pins the type at
  // the definition site, failing `tsc -b` immediately if the `as const` is dropped.
} satisfies TableFilter<{ id: string }>;

type DeploymentHealthStatusesTableStateProps = {
  instance: ReturnType<typeof useCurrentInstance>;
};

let deploymentHealthStatusesTableState: TableStateProvider<
  DeploymentHealthStatusesTableStateProps,
  HealthStatus,
  TableStateProviderResult<HealthStatus>
> = (props, opts) => {
  let statuses = useDeploymentHealthStatuses(props.instance.data?.id, {
    order: 'desc',
    id: getStringFilterValue(opts.filter.id),
    state: getStateFilterValue(opts.filter.state),
    deploymentId: getStringFilterValue(opts.filter.deploymentId)
  } satisfies DashboardInstanceDeploymentHealthListStatusesQuery);

  return {
    isLoading: statuses.isLoading,
    error: statuses.error,
    hasMoreAfter: statuses.data?.pagination.hasMoreAfter ?? false,
    hasMoreBefore: statuses.data?.pagination.hasMoreBefore ?? false,
    items: statuses.data?.items ?? [],
    loadNext: statuses.next,
    loadPrevious: statuses.previous
  };
};

let deploymentHealthStatusesTable = new DashboardTable<
  DeploymentHealthStatusesTableStateProps,
  HealthStatus
>('deployment-health-statuses')
  .state(deploymentHealthStatusesTableState)
  .columns([
    {
      id: 'state',
      isDefault: true,
      header: 'State',
      render: status => <DeploymentHealthStateBadge state={status.state} />
    },
    {
      id: 'deployment',
      isDefault: true,
      header: 'Deployment',
      render: status => (
        <Text size="2">{status.deployment.name ?? status.deployment.providerName}</Text>
      )
    },
    {
      id: 'provider',
      isDefault: true,
      header: 'Provider',
      render: status => <Text size="2">{status.deployment.providerName}</Text>
    },
    {
      id: 'handshake',
      isDefault: true,
      header: 'Handshake',
      render: status =>
        status.lastCheck && (
          <DeploymentHealthProbeStatusBadge status={status.lastCheck.handshakeStatus} />
        )
    },
    {
      id: 'tools',
      isDefault: true,
      header: 'Tools',
      render: status =>
        status.lastCheck &&
        (status.lastCheck.toolCount !== null ? (
          <Text size="2">{status.lastCheck.toolCount}</Text>
        ) : (
          <DeploymentHealthProbeStatusBadge status={status.lastCheck.toolsStatus} />
        ))
    },
    {
      id: 'auth',
      isDefault: true,
      header: 'Auth',
      render: status =>
        status.lastCheck && (
          <DeploymentHealthProbeStatusBadge status={status.lastCheck.authStatus} />
        )
    },
    {
      id: 'authExpiresAt',
      isDefault: false,
      header: 'Auth Expires',
      render: status =>
        status.lastCheck?.authExpiresAt ? (
          <RenderDate date={status.lastCheck.authExpiresAt} />
        ) : (
          <Text size="2" color="gray600">
            Unknown
          </Text>
        )
    },
    {
      id: 'latency',
      isDefault: false,
      header: 'Latency',
      render: status =>
        status.lastCheck?.latencyMs !== null &&
        status.lastCheck?.latencyMs !== undefined && (
          <Text size="2">{status.lastCheck.latencyMs}ms</Text>
        )
    },
    {
      id: 'stateSince',
      isDefault: true,
      header: 'Since',
      render: status => <RenderDate date={status.stateSince} />
    },
    {
      id: 'lastCheckedAt',
      isDefault: true,
      header: 'Last Checked',
      render: status =>
        status.lastCheckedAt ? (
          <RenderDate date={status.lastCheckedAt} />
        ) : (
          <Text size="2" color="gray600">
            Never
          </Text>
        )
    },
    {
      id: 'error',
      isDefault: false,
      header: 'Error',
      render: status =>
        status.lastCheck?.errorMessage && (
          <Text size="2" color="gray600">
            {status.lastCheck.errorMessage}
          </Text>
        )
    },
    {
      id: 'deploymentId',
      isDefault: false,
      header: 'Deployment ID',
      render: status => <ID id={status.deployment.id} />
    },
    {
      id: 'id',
      isDefault: false,
      header: 'Status ID',
      render: status => <ID id={status.id} />
    }
  ])
  .filters([
    stateFilter,
    {
      id: 'deploymentId',
      fields: ['deploymentId'],
      label: 'Deployment ID',
      description: 'Filter by deployment ID',
      type: 'string'
    },
    {
      id: 'id',
      fields: ['id'],
      label: 'Status ID',
      description: 'Filter by health status ID',
      type: 'string'
    }
  ])
  .link((status, props) =>
    Paths.instance.providerDeployment(
      props.instance.data?.organization,
      props.instance.data?.project,
      props.instance.data,
      status.deployment.id
    )
  )
  .build();

export let DeploymentHealthStatusesTable = () => {
  let instance = useCurrentInstance();

  return deploymentHealthStatusesTable({
    instance,
    emptyState:
      'No deployment health data yet. Health monitors probe active deployments on a schedule.'
  });
};

type DeploymentHealthChecksTableStateProps = {
  instance: ReturnType<typeof useCurrentInstance>;
  deploymentId?: string;
};

let deploymentHealthChecksTableState: TableStateProvider<
  DeploymentHealthChecksTableStateProps,
  HealthCheck,
  TableStateProviderResult<HealthCheck>
> = (props, opts) => {
  let checks = useDeploymentHealthChecks(props.instance.data?.id, {
    order: 'desc',
    id: getStringFilterValue(opts.filter.id),
    state: getStateFilterValue(opts.filter.state),
    deploymentId: props.deploymentId ?? getStringFilterValue(opts.filter.deploymentId),
    createdAt: getDateRangeFilterValue(opts.filter.createdAt)
  } satisfies DashboardInstanceDeploymentHealthListChecksQuery);

  return {
    isLoading: checks.isLoading,
    error: checks.error,
    hasMoreAfter: checks.data?.pagination.hasMoreAfter ?? false,
    hasMoreBefore: checks.data?.pagination.hasMoreBefore ?? false,
    items: checks.data?.items ?? [],
    loadNext: checks.next,
    loadPrevious: checks.previous
  };
};

let deploymentHealthChecksTable = new DashboardTable<
  DeploymentHealthChecksTableStateProps,
  HealthCheck
>('deployment-health-checks')
  .state(deploymentHealthChecksTableState)
  .columns([
    {
      id: 'state',
      isDefault: true,
      header: 'State',
      render: check => <DeploymentHealthStateBadge state={check.state} />
    },
    {
      id: 'deployment',
      isDefault: true,
      header: 'Deployment',
      render: check => (
        <Text size="2">{check.deployment.name ?? check.deployment.providerName}</Text>
      )
    },
    {
      id: 'handshake',
      isDefault: true,
      header: 'Handshake',
      render: check => <DeploymentHealthProbeStatusBadge status={check.handshakeStatus} />
    },
    {
      id: 'tools',
      isDefault: true,
      header: 'Tools',
      render: check => <DeploymentHealthProbeStatusBadge status={check.toolsStatus} />
    },
    {
      id: 'auth',
      isDefault: true,
      header: 'Auth',
      render: check => <DeploymentHealthProbeStatusBadge status={check.authStatus} />
    },
    {
      id: 'toolCount',
      isDefault: false,
      header: 'Tool Count',
      render: check => check.toolCount !== null && <Text size="2">{check.toolCount}</Text>
    },
    {
      id: 'schemaChanged',
      isDefault: false,
      header: 'Schema Drift',
      render: check =>
        check.schemaChanged && (
          <Text size="2" color="gray600">
            Changed
          </Text>
        )
    },
    {
      id: 'latency',
      isDefault: true,
      header: 'Latency',
      render: check => check.latencyMs !== null && <Text size="2">{check.latencyMs}ms</Text>
    },
    {
      id: 'error',
      isDefault: false,
      header: 'Error',
      render: check =>
        check.errorMessage && (
          <Text size="2" color="gray600">
            {check.errorMessage}
          </Text>
        )
    },
    {
      id: 'sessionId',
      isDefault: false,
      header: 'Probe Session',
      render: check => check.sessionId && <ID id={check.sessionId} />
    },
    {
      id: 'createdAt',
      isDefault: true,
      header: 'Checked',
      render: check => <RenderDate date={check.createdAt} />
    },
    {
      id: 'id',
      isDefault: false,
      header: 'Check ID',
      render: check => <ID id={check.id} />
    }
  ])
  .filters([
    stateFilter,
    {
      id: 'deploymentId',
      fields: ['deploymentId'],
      label: 'Deployment ID',
      description: 'Filter by deployment ID',
      type: 'string'
    },
    {
      id: 'id',
      fields: ['id'],
      label: 'Check ID',
      description: 'Filter by health check ID',
      type: 'string'
    },
    {
      id: 'createdAt',
      fields: ['createdAt'],
      label: 'Checked',
      description: 'Filter by check date',
      type: 'date'
    }
  ])
  .link((check, props) =>
    check.sessionId
      ? Paths.instance.providerSession(
          props.instance.data?.organization,
          props.instance.data?.project,
          props.instance.data,
          check.sessionId
        )
      : Paths.instance.providerDeployment(
          props.instance.data?.organization,
          props.instance.data?.project,
          props.instance.data,
          check.deployment.id
        )
  )
  .build();

export let DeploymentHealthChecksTable = (props: { deploymentId?: string }) => {
  let instance = useCurrentInstance();

  return deploymentHealthChecksTable({
    instance,
    deploymentId: props.deploymentId,
    emptyState: 'No health checks recorded yet.'
  });
};
