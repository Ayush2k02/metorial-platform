import { Badge, BadgeSize } from '@metorial/ui';

export let MonitorAlertStatusBadge = ({ status }: { status: string }) => {
  let colors: Record<string, 'orange' | 'green' | 'gray'> = {
    pending: 'orange',
    resolved: 'green',
    ignored: 'gray'
  };

  let labels: Record<string, string> = {
    pending: 'Pending',
    resolved: 'Resolved',
    ignored: 'Ignored'
  };

  return <Badge color={colors[status] ?? 'gray'}>{labels[status] ?? status}</Badge>;
};

export let MonitorStatusBadge = ({ status }: { status: string }) => {
  return (
    <Badge color={status === 'active' ? 'green' : 'gray'}>
      {status === 'active' ? 'Active' : status === 'inactive' ? 'Inactive' : status}
    </Badge>
  );
};

export let MonitorTargetBadge = ({ target }: { target: string }) => {
  let colors: Record<string, 'purple' | 'blue' | 'green'> = {
    protoguard_filter: 'purple',
    schema_change: 'blue',
    deployment_health: 'green'
  };

  let labels: Record<string, string> = {
    protoguard_filter: 'Protoguard Filter',
    schema_change: 'Schema Change',
    deployment_health: 'Deployment Health'
  };

  return <Badge color={colors[target] ?? 'blue'}>{labels[target] ?? target}</Badge>;
};

export let DeploymentHealthStateBadge = ({
  state,
  detail,
  size
}: {
  state: string;
  // Optional trailing context (e.g. `2d 4h`, `tools/list failed`) rendered as
  // `Label · detail`. The card view passes it; the table leaves it off so its
  // state column stays a plain label.
  detail?: string;
  size?: BadgeSize;
}) => {
  let colors: Record<string, 'green' | 'orange' | 'red' | 'gray'> = {
    operational: 'green',
    degraded: 'orange',
    down: 'red',
    auth_expiring: 'orange',
    unknown: 'gray'
  };

  let labels: Record<string, string> = {
    operational: 'Operational',
    degraded: 'Degraded',
    down: 'Down',
    auth_expiring: 'Auth expiring',
    unknown: 'Unknown'
  };

  let label = labels[state] ?? state;

  return (
    <Badge color={colors[state] ?? 'gray'} size={size}>
      {detail ? `${label} · ${detail}` : label}
    </Badge>
  );
};

export let DeploymentHealthProbeStatusBadge = ({
  status,
  size
}: {
  status: string;
  size?: BadgeSize;
}) => {
  let colors: Record<string, 'green' | 'orange' | 'red' | 'gray'> = {
    ok: 'green',
    warning: 'orange',
    failed: 'red',
    skipped: 'gray'
  };

  let labels: Record<string, string> = {
    ok: 'OK',
    warning: 'Warning',
    failed: 'Failed',
    skipped: 'Skipped'
  };

  return (
    <Badge color={colors[status] ?? 'gray'} size={size}>
      {labels[status] ?? status}
    </Badge>
  );
};

export let MonitorOwnerBadge = ({ owner }: { owner: string }) => {
  return <Badge color={owner === 'system' ? 'gray' : 'blue'}>{owner}</Badge>;
};

export let ProtoGuardSeverityBadge = ({ severity }: { severity: string }) => {
  let colors: Record<string, 'gray' | 'blue' | 'orange' | 'red'> = {
    low: 'gray',
    medium: 'blue',
    high: 'orange',
    critical: 'red'
  };

  return <Badge color={colors[severity] ?? 'gray'}>{severity}</Badge>;
};
