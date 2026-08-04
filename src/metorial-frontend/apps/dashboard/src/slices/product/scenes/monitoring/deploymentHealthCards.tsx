import {
  DashboardInstanceDeploymentHealthListChecksOutput,
  DashboardInstanceDeploymentHealthListStatusesOutput
} from '@metorial/dashboard-sdk';
import { renderWithPagination } from '@metorial/data-hooks';
import { Paths } from '@metorial/frontend-config';
import {
  useAllProviderListings,
  useCurrentInstance,
  useDeploymentHealthChecksForDeployment,
  useDeploymentHealthStatuses
} from '@metorial/state';
import { Avatar, getLink, Spacer, Text, theme } from '@metorial/ui';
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
// (`DeploymentHealthStateBadge`) reads poorly at ~4px wide, so the bar uses the
// strong facets from the same hue family instead.
let stateSegmentColor: Record<string, string> = {
  operational: theme.colors.green900,
  degraded: theme.colors.orange900,
  auth_expiring: theme.colors.yellow900,
  down: theme.colors.red900,
  unknown: theme.colors.gray400
};

// Compact time-remaining label (`2d 4h`, `6h 12m`, `18m`) for the auth-expiry
// countdown shown on the state badge. Uses live wall-clock; the surrounding view
// is a render-time snapshot like every other relative time on the page.
let formatDurationUntil = (target: Date) => {
  let ms = target.getTime() - Date.now();
  if (ms <= 0) return 'expired';

  let totalMinutes = Math.floor(ms / 60000);
  let days = Math.floor(totalMinutes / 1440);
  let hours = Math.floor((totalMinutes % 1440) / 60);
  let minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

let formatClock = (date: Date) =>
  date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

let CardLinkStyle: React.CSSProperties = {
  color: 'inherit',
  display: 'flex',
  minWidth: 0,
  textDecoration: 'none'
};

let Header = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-width: 0;
`;

let Name = styled.div`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

let BadgeSlot = styled.div`
  flex-shrink: 0;
`;

let Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
`;

let UptimeBar = styled.div`
  display: flex;
  gap: 2px;
  width: 100%;
  height: 24px;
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
  height: 24px;
  border-radius: 4px;
  background: repeating-linear-gradient(
    -45deg,
    ${theme.colors.gray200},
    ${theme.colors.gray200} 6px,
    ${theme.colors.gray100} 6px,
    ${theme.colors.gray100} 12px
  );
`;

let StatsLine = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 5px 16px;
`;

let StatStrong = styled.b`
  color: ${theme.colors.foreground};
  font-weight: 600;
`;

let ProbeRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
`;

let InlineStat = (p: { label: string; value: React.ReactNode }) => (
  <Text as="span" size="1" color="gray600" style={{ whiteSpace: 'nowrap' }}>
    {p.label} <StatStrong>{p.value}</StatStrong>
  </Text>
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

  if (!isLoading && ordered.length === 0)
    return <UptimeEmpty title="No probes recorded yet" />;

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
  let newestCheck = checks[0] ?? null;

  let lastProbeAt = status.lastCheckedAt ?? lastCheck?.createdAt ?? null;
  let lastProbeLabel = lastProbeAt ? shleemy(new Date(lastProbeAt)).forHumans : 'Never';

  let toolCount = lastCheck?.toolCount ?? null;

  let providerName = status.deployment.providerName;
  let deploymentName = status.deployment.name ?? null;

  // Trailing context on the state badge, drawn only from fields the probe
  // already records: the auth-expiry countdown and the failing tools/list error.
  let stateDetail: string | undefined;
  if (status.state === 'auth_expiring' && lastCheck?.authExpiresAt) {
    stateDetail = formatDurationUntil(new Date(lastCheck.authExpiresAt));
  } else if (status.state === 'down') {
    let reason = lastCheck?.errorMessage ?? lastCheck?.errorCode ?? undefined;
    if (reason) stateDetail = reason.length > 40 ? `${reason.slice(0, 39)}…` : reason;
  }

  let stats: { label: string; value: React.ReactNode }[] = [
    { label: 'uptime', value: uptime === null ? '—' : `${uptime}%` },
    { label: 'p50 probe', value: p50 === null ? '—' : `${p50} ms` },
    { label: 'last probe', value: lastProbeLabel },
    { label: 'tools', value: toolCount === null ? '—' : toolCount }
  ];

  if ((status.state === 'operational' || status.state === 'degraded') && newestCheck) {
    stats.push({ label: 'schema', value: newestCheck.schemaChanged ? 'changed' : 'stable' });
  }
  if (status.state === 'down') {
    stats.push({ label: 'failing since', value: formatClock(new Date(status.stateSince)) });
  }

  let Link = getLink();

  return (
    <Link to={href} style={CardLinkStyle}>
      <ItemGrid.RawItem as="span" $mode="default" $disabled={false} data-button="true">
        <Header>
          <Avatar
            entity={{ name: providerName, imageUrl: providerLogoUrl }}
            size={28}
            radius={8}
            withInitials
            noTooltip
            imageFit="contain"
          />

          <Name>
            <Text as="span" size="2" weight="strong" wrap="nowrap">
              {providerName}
            </Text>
            {deploymentName && (
              <Text
                as="span"
                size="2"
                color="gray600"
                wrap="nowrap"
                style={{ fontWeight: 400 }}
              >
                {' '}
                — {deploymentName}
              </Text>
            )}
          </Name>

          <BadgeSlot>
            <DeploymentHealthStateBadge state={status.state} detail={stateDetail} size="1" />
          </BadgeSlot>
        </Header>

        <Spacer size={16} />

        <Body>
          <DeploymentHealthUptimeBar checks={checks} isLoading={checksLoading} />

          <StatsLine>
            {stats.map(stat => (
              <InlineStat key={stat.label} label={stat.label} value={stat.value} />
            ))}
          </StatsLine>

          {lastCheck && (
            <ProbeRow>
              <Text size="1" color="gray600">
                handshake
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.handshakeStatus} size="1" />
              <Text size="1" color="gray600">
                tools
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.toolsStatus} size="1" />
              <Text size="1" color="gray600">
                auth
              </Text>
              <DeploymentHealthProbeStatusBadge status={lastCheck.authStatus} size="1" />
            </ProbeRow>
          )}
        </Body>
      </ItemGrid.RawItem>
    </Link>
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
  let providerListings = useAllProviderListings(
    instance.data?.id,
    providerIds.length > 0 ? providerIds : null
  );

  return renderWithPagination(statuses, {
    emptyState:
      'No deployment health data yet. Health monitors probe active deployments on a schedule.'
  })(statuses => {
    let providerLogos = new Map<string, string | null | undefined>();
    for (let listing of providerListings.data ?? []) {
      providerLogos.set(listing.provider.id, listing.imageUrl);
    }

    return (
      <ItemGrid.Root width="340px">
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
