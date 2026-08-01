import {
  DashboardInstanceDeploymentHealthListChecksOutput,
  DashboardInstanceDeploymentHealthListStatusesOutput
} from '@metorial/dashboard-sdk';
import { renderWithPagination } from '@metorial/data-hooks';
import { Paths } from '@metorial/frontend-config';
import {
  useCurrentInstance,
  useDeploymentHealthChecksForDeployment,
  useDeploymentHealthStatuses,
  useProviderListings
} from '@metorial/state';
import { Avatar, Text, theme } from '@metorial/ui';
import { ItemGrid } from '@metorial/ui-product';
import { useMemo } from 'react';
import { shleemy } from 'shleemy';
import { styled } from 'styled-components';
import { DeploymentHealthProbeStatusBadge, DeploymentHealthStateBadge } from './badges';
import { computeP50LatencyMs, computeUptimePercent } from './deploymentHealthStats';

type HealthStatus = DashboardInstanceDeploymentHealthListStatusesOutput['items'][number];
type HealthCheck = DashboardInstanceDeploymentHealthListChecksOutput['items'][number];

// How many recent checks the uptime bar renders, one segment each.
let UPTIME_WINDOW = 30;

// Saturated state colors for the uptime bar segments. The pale badge palette
// (`DeploymentHealthStateBadge`) reads poorly at 4px wide, so the bar uses the
// strong facets from the same hue family instead.
let stateSegmentColor: Record<string, string> = {
  operational: theme.colors.green900,
  degraded: theme.colors.orange900,
  auth_expiring: theme.colors.yellow900,
  down: theme.colors.red900,
  unknown: theme.colors.gray400
};

let Bottom = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
`;

let UptimeBar = styled.div`
  display: flex;
  gap: 2px;
  width: 100%;
  height: 26px;
`;

let UptimeSegment = styled.div.withConfig({ shouldForwardProp: p => p !== '$color' })<{
  $color: string;
}>`
  flex: 1 1 0;
  min-width: 0;
  border-radius: 2px;
  background: ${p => p.$color};
`;

let UptimeEmpty = styled.div`
  width: 100%;
  height: 26px;
  border-radius: 4px;
  background: repeating-linear-gradient(
    -45deg,
    ${theme.colors.gray200},
    ${theme.colors.gray200} 6px,
    ${theme.colors.gray100} 6px,
    ${theme.colors.gray100} 12px
  );
`;

let Stats = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 14px 18px;
`;

let StatValue = styled.span`
  font-size: 16px;
  font-weight: 600;
  color: ${theme.colors.foreground};
  line-height: 1.1;
`;

let StatLabel = styled.span`
  font-size: 11px;
  font-weight: 500;
  color: ${theme.colors.gray600};
  text-transform: uppercase;
  letter-spacing: 0.02em;
`;

let ProbeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
`;

let Stat = (p: { value: React.ReactNode; label: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
    <StatValue>{p.value}</StatValue>
    <StatLabel>{p.label}</StatLabel>
  </div>
);

let DeploymentHealthUptimeBar = ({
  checks,
  isLoading
}: {
  checks: HealthCheck[];
  isLoading: boolean;
}) => {
  // Checks arrive newest-first; render them oldest-to-newest so the bar reads
  // left (older) to right (most recent), like the pitch mockup.
  let ordered = useMemo(() => [...checks].reverse(), [checks]);

  if (!isLoading && ordered.length === 0) return <UptimeEmpty title="No probes recorded yet" />;

  return (
    <UptimeBar aria-label="Recent probe outcomes">
      {ordered.map(check => (
        <UptimeSegment
          key={check.id}
          $color={stateSegmentColor[check.state] ?? theme.colors.gray400}
          title={`${check.state} · ${shleemy(new Date(check.createdAt)).forHumans}`}
        />
      ))}
    </UptimeBar>
  );
};

// Pure, hook-free presentation of a single deployment's health card. Split out
// from the data-fetching container below so it can be rendered from seeded data
// (visual harness / stories) without a live backend.
export let DeploymentHealthCardView = ({
  status,
  checks,
  checksLoading,
  providerLogoUrl,
  href
}: {
  status: HealthStatus;
  checks: HealthCheck[];
  checksLoading: boolean;
  providerLogoUrl?: string | null;
  href: string;
}) => {
  let uptime = computeUptimePercent(checks);
  let p50 = computeP50LatencyMs(checks);

  let lastCheck = status.lastCheck;
  let lastProbeAt = status.lastCheckedAt ?? lastCheck?.createdAt ?? null;
  let lastProbeLabel = lastProbeAt ? shleemy(new Date(lastProbeAt)).forHumans : 'Never';

  let toolCount = lastCheck?.toolCount ?? null;

  let providerName = status.deployment.providerName;
  let deploymentName = status.deployment.name ?? providerName;

  return (
    <ItemGrid.Item
      href={href}
      entity={{ id: status.deployment.id }}
      title={deploymentName}
      description={status.deployment.name ? providerName : undefined}
      icon={
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            width: '100%'
          }}
        >
          <Avatar
            entity={{ name: providerName, imageUrl: providerLogoUrl }}
            size={30}
            radius={8}
            withInitials
            noTooltip
            imageFit="contain"
          />
          <DeploymentHealthStateBadge state={status.state} />
        </div>
      }
      bottom={
        <Bottom>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <DeploymentHealthUptimeBar checks={checks} isLoading={checksLoading} />
            <Text size="1" color="gray600">
              {uptime === null
                ? 'No uptime data yet'
                : `${uptime}% uptime · last ${checks.length} probe${
                    checks.length === 1 ? '' : 's'
                  }`}
            </Text>
          </div>

          <Stats>
            <Stat value={p50 === null ? '—' : `${p50}ms`} label="p50 latency" />
            <Stat value={lastProbeLabel} label="Last probe" />
            <Stat value={toolCount === null ? '—' : toolCount} label="Tools" />
          </Stats>

          {lastCheck && (
            <ProbeRow>
              <Text size="1" color="gray600">
                Handshake
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.handshakeStatus} />
              <Text size="1" color="gray600">
                Tools
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.toolsStatus} />
              <Text size="1" color="gray600">
                Auth
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.authStatus} />
            </ProbeRow>
          )}
        </Bottom>
      }
    />
  );
};

// Data-fetching container: pulls this deployment's recent checks and hands the
// pure view everything it needs to render.
let DeploymentHealthCard = ({
  status,
  providerLogoUrl
}: {
  status: HealthStatus;
  providerLogoUrl?: string | null;
}) => {
  let instance = useCurrentInstance();

  let recent = useDeploymentHealthChecksForDeployment(
    instance.data?.id,
    status.deployment.id,
    UPTIME_WINDOW
  );

  let href = Paths.instance.providerDeployment(
    instance.data?.organization,
    instance.data?.project,
    instance.data,
    status.deployment.id
  );

  return (
    <DeploymentHealthCardView
      status={status}
      checks={recent.data?.items ?? []}
      checksLoading={recent.isLoading}
      providerLogoUrl={providerLogoUrl}
      href={href}
    />
  );
};

export let DeploymentHealthCardsView = () => {
  let instance = useCurrentInstance();
  let statuses = useDeploymentHealthStatuses(instance.data?.id, { order: 'desc' });

  // A single listing fetch resolves every visible deployment's provider logo
  // (the health payload only carries providerName/providerId), mirroring how
  // the deployments list renders provider identities.
  let providerIds = useMemo(
    () => [...new Set((statuses.data?.items ?? []).map(s => s.deployment.providerId))].sort(),
    [statuses.data?.items]
  );
  let providerListings = useProviderListings(
    instance.data?.id,
    providerIds.length > 0 ? { id: providerIds, limit: 100 } : null
  );

  return renderWithPagination(statuses, {
    emptyState:
      'No deployment health data yet. Health monitors probe active deployments on a schedule.'
  })(statuses => {
    let providerLogos = new Map<string, string | null | undefined>();
    for (let listing of providerListings.data?.items ?? []) {
      providerLogos.set(listing.provider.id, listing.imageUrl);
    }

    return (
      <ItemGrid.Root width="320px">
        {statuses.data.items.map(status => (
          <DeploymentHealthCard
            key={status.id}
            status={status}
            providerLogoUrl={providerLogos.get(status.deployment.providerId)}
          />
        ))}
      </ItemGrid.Root>
    );
  });
};
