import { beforeEach, describe, expect, it, vi } from 'vitest';

let monitorFindUnique = vi.fn();
let monitorUpdateMany = vi.fn();
let providerToolFindMany = vi.fn();
let authImportFindFirst = vi.fn();
let authErrorFindFirst = vi.fn();

let statusDeleteMany = vi.fn();

vi.mock('@metorial-subspace/db', () => ({
  db: {
    monitor: { findUnique: monitorFindUnique, updateMany: monitorUpdateMany },
    deploymentHealthStatus: { deleteMany: statusDeleteMany },
    providerTool: { findMany: providerToolFindMany },
    providerAuthImport: { findFirst: authImportFindFirst },
    providerAuthConfigError: { findFirst: authErrorFindFirst }
  }
}));

let recordProbeResult = vi.fn();

vi.mock('@metorial-subspace/module-monitor', () => ({
  deploymentHealthInternalService: { recordProbeResult }
}));

let getCurrentVersionOptional = vi.fn();
let useDeploymentConfigPair = vi.fn();

vi.mock('@metorial-subspace/module-provider-internal', () => ({
  providerDeploymentInternalService: { getCurrentVersionOptional },
  providerDeploymentConfigPairInternalService: { useDeploymentConfigPair }
}));

let syncSpecAdd = vi.fn();

vi.mock(
  '@metorial-subspace/module-provider-internal/src/queues/deploymentConfigPair/syncSpec',
  () => ({
    providerDeploymentConfigPairSyncSpecificationQueue: { add: syncSpecAdd }
  })
);

let createSession = vi.fn();

vi.mock('@metorial-subspace/module-session', () => ({
  sessionService: { createSession }
}));

let makeMonitor = (deploymentOverrides: Record<string, unknown> = {}) =>
  ({
    id: 'mon_1',
    oid: BigInt(1),
    target: 'deployment_health',
    status: 'active',
    tenant: { oid: BigInt(2) },
    environment: { oid: BigInt(3) },
    solution: { oid: BigInt(4) },
    deployment: {
      id: 'dep_1',
      oid: BigInt(5),
      status: 'active',
      isEphemeral: false,
      name: 'My Deployment',
      provider: { name: 'Provider', defaultVariant: { currentVersion: null } },
      currentVersion: { oid: BigInt(6) },
      defaultConfig: { oid: BigInt(7), currentVersion: { oid: BigInt(8) } },
      defaultAuthConfig: null,
      ...deploymentOverrides
    }
  }) as any;

let usableVersion = { id: 'ver_1', oid: BigInt(20), specificationOid: BigInt(30) };

let healthyPair = {
  pair: { id: 'pair_1', oid: BigInt(40) },
  version: {
    specificationDiscoveryStatus: 'discovered',
    specificationOid: BigInt(30),
    latestDiscoveryRecord: { status: 'succeeded', error: null, warnings: [] }
  }
};

describe('runDeploymentHealthProbe', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    authImportFindFirst.mockResolvedValue(null);
    authErrorFindFirst.mockResolvedValue(null);
    providerToolFindMany.mockResolvedValue([{ key: 'tool-a', hash: 'h1' }]);
    createSession.mockResolvedValue({ oid: BigInt(99) });
    recordProbeResult.mockResolvedValue({});
  });

  it('records a healthy probe with the recorded session attached', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    monitorFindUnique.mockResolvedValue(makeMonitor());
    getCurrentVersionOptional.mockResolvedValue(usableVersion);
    useDeploymentConfigPair.mockResolvedValue(healthyPair);

    await runDeploymentHealthProbe({ monitorId: 'mon_1' });

    expect(recordProbeResult).toHaveBeenCalledTimes(1);
    let recorded = recordProbeResult.mock.calls[0]![0];
    expect(recorded.sessionOid).toBe(BigInt(99));
    expect(recorded.probe.handshake).toEqual({ status: 'ok' });
    expect(recorded.probe.tools.status).toBe('ok');
    expect(recorded.probe.tools.toolCount).toBe(1);

    expect(syncSpecAdd).toHaveBeenCalledWith(
      { providerDeploymentConfigPairId: 'pair_1', versionId: 'ver_1' },
      { deduplication: { id: 'dhealth.pair_1.ver_1' } }
    );

    expect(createSession.mock.invocationCallOrder[0]!).toBeGreaterThan(
      useDeploymentConfigPair.mock.invocationCallOrder[0]!
    );
  });

  it('classifies an auth config without a current version as a pair resolution failure', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    monitorFindUnique.mockResolvedValue(
      makeMonitor({
        defaultAuthConfig: { oid: BigInt(50), status: 'active', currentVersion: null }
      })
    );
    getCurrentVersionOptional.mockResolvedValue(usableVersion);

    await runDeploymentHealthProbe({ monitorId: 'mon_1' });

    expect(useDeploymentConfigPair).not.toHaveBeenCalled();
    expect(syncSpecAdd).not.toHaveBeenCalled();

    expect(recordProbeResult).toHaveBeenCalledTimes(1);
    let recorded = recordProbeResult.mock.calls[0]![0];
    expect(recorded.probe.handshake.status).toBe('failed');
    expect(recorded.probe.handshake.errorCode).toBe('pair_resolution_failed');
  });

  it('does not create a session when pair resolution throws', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    monitorFindUnique.mockResolvedValue(makeMonitor());
    getCurrentVersionOptional.mockResolvedValue(usableVersion);
    useDeploymentConfigPair.mockRejectedValue(new Error('transient'));

    await expect(runDeploymentHealthProbe({ monitorId: 'mon_1' })).rejects.toThrow(
      'transient'
    );

    expect(createSession).not.toHaveBeenCalled();
    expect(recordProbeResult).not.toHaveBeenCalled();
  });

  it('deactivates the monitor and prunes the status for an archived deployment', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    monitorFindUnique.mockResolvedValue(makeMonitor({ status: 'archived' }));

    await runDeploymentHealthProbe({ monitorId: 'mon_1' });

    expect(monitorUpdateMany).toHaveBeenCalledWith({
      where: { oid: BigInt(1) },
      data: { status: 'inactive' }
    });
    expect(statusDeleteMany).toHaveBeenCalledWith({
      where: { monitorOid: BigInt(1) }
    });
    expect(createSession).not.toHaveBeenCalled();
    expect(recordProbeResult).not.toHaveBeenCalled();
  });

  it('deactivates the monitor when its deployment was hard-deleted', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    let monitor = makeMonitor();
    monitor.deployment = null;
    monitorFindUnique.mockResolvedValue(monitor);

    await runDeploymentHealthProbe({ monitorId: 'mon_1' });

    expect(monitorUpdateMany).toHaveBeenCalledWith({
      where: { oid: BigInt(1) },
      data: { status: 'inactive' }
    });
    expect(statusDeleteMany).toHaveBeenCalledWith({
      where: { monitorOid: BigInt(1) }
    });
    expect(recordProbeResult).not.toHaveBeenCalled();
  });

  it('still records the check when session creation fails', async () => {
    let { runDeploymentHealthProbe } = await import('./probe');

    monitorFindUnique.mockResolvedValue(makeMonitor());
    getCurrentVersionOptional.mockResolvedValue(usableVersion);
    useDeploymentConfigPair.mockResolvedValue(healthyPair);
    createSession.mockRejectedValue(new Error('session failed'));

    await runDeploymentHealthProbe({ monitorId: 'mon_1' });

    expect(recordProbeResult).toHaveBeenCalledTimes(1);
    expect(recordProbeResult.mock.calls[0]![0].sessionOid).toBe(null);
  });
});
