import { describe, expect, it } from 'vitest';
import {
  computeP50LatencyMs,
  computeUptimePercent,
  type HealthCheckSample
} from './deploymentHealthStats';

let sample = (overrides: Partial<HealthCheckSample> = {}): HealthCheckSample => ({
  state: 'operational',
  latencyMs: 100,
  ...overrides
});

describe('computeUptimePercent', () => {
  it('returns null when there are no checks', () => {
    expect(computeUptimePercent([])).toBe(null);
  });

  it('reports 100 when every check is operational', () => {
    expect(computeUptimePercent([sample(), sample(), sample()])).toBe(100);
  });

  it('reports 0 when no check is operational', () => {
    expect(
      computeUptimePercent([sample({ state: 'down' }), sample({ state: 'degraded' })])
    ).toBe(0);
  });

  it('counts only the operational state, not other healthy-ish states', () => {
    // 2 of 4 operational -> 50%. auth_expiring/degraded do not count as up.
    expect(
      computeUptimePercent([
        sample({ state: 'operational' }),
        sample({ state: 'operational' }),
        sample({ state: 'auth_expiring' }),
        sample({ state: 'degraded' })
      ])
    ).toBe(50);
  });

  it('rounds to the nearest integer', () => {
    // 2 of 3 operational -> 66.66% -> 67
    expect(
      computeUptimePercent([
        sample({ state: 'operational' }),
        sample({ state: 'operational' }),
        sample({ state: 'down' })
      ])
    ).toBe(67);
  });
});

describe('computeP50LatencyMs', () => {
  it('returns null when there are no checks', () => {
    expect(computeP50LatencyMs([])).toBe(null);
  });

  it('returns null when no check recorded a latency', () => {
    expect(
      computeP50LatencyMs([sample({ latencyMs: null }), sample({ latencyMs: null })])
    ).toBe(null);
  });

  it('returns the middle value for an odd count', () => {
    expect(
      computeP50LatencyMs([
        sample({ latencyMs: 30 }),
        sample({ latencyMs: 10 }),
        sample({ latencyMs: 20 })
      ])
    ).toBe(20);
  });

  it('averages the two middle values for an even count', () => {
    expect(
      computeP50LatencyMs([
        sample({ latencyMs: 10 }),
        sample({ latencyMs: 20 }),
        sample({ latencyMs: 30 }),
        sample({ latencyMs: 50 })
      ])
    ).toBe(25);
  });

  it('ignores null latencies when computing the median', () => {
    // Non-null samples are [10, 30] -> median 20.
    expect(
      computeP50LatencyMs([
        sample({ latencyMs: 10 }),
        sample({ latencyMs: null }),
        sample({ latencyMs: 30 })
      ])
    ).toBe(20);
  });
});
