// Pure aggregation helpers for the deployment-health card view. Kept free of
// React and theme imports so they can be unit-tested in isolation (see
// deploymentHealthStats.test.ts). All inputs are the raw
// `DeploymentHealthCheck` rows already collected by the probe pipeline; nothing
// here fabricates data the backend does not record.

export type HealthCheckSample = {
  state: string;
  latencyMs: number | null;
};

// Fraction of recent checks in the `operational` state, as a 0-100 percentage
// rounded to the nearest integer. Returns null when there are no checks so
// callers can render a "no data" affordance instead of a misleading 0%.
export let computeUptimePercent = (checks: { state: string }[]): number | null => {
  if (checks.length === 0) return null;

  let operational = checks.filter(check => check.state === 'operational').length;
  return Math.round((operational / checks.length) * 100);
};

// Median (p50) of the recorded probe latencies, ignoring checks that never
// recorded one (skipped probes store `null`). Returns null when no check has a
// latency sample. Rounded to the nearest millisecond for even-count medians.
export let computeP50LatencyMs = (
  checks: { latencyMs: number | null }[]
): number | null => {
  let latencies = checks
    .map(check => check.latencyMs)
    .filter((latency): latency is number => latency !== null && !Number.isNaN(latency))
    .sort((a, b) => a - b);

  if (latencies.length === 0) return null;

  let mid = Math.floor(latencies.length / 2);
  return latencies.length % 2 === 0
    ? Math.round((latencies[mid - 1] + latencies[mid]) / 2)
    : latencies[mid];
};
