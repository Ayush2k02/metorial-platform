import { beforeEach, describe, expect, it, vi } from 'vitest';

let statusFindUnique = vi.fn();
let statusUpsert = vi.fn();
let checkCreate = vi.fn();
let alertCreate = vi.fn();
let alertFindMany = vi.fn();
let alertUpdateMany = vi.fn();
let alertEventCreate = vi.fn();
let alertEventCreateMany = vi.fn();
let monitorFindMany = vi.fn();
let monitorUpdateMany = vi.fn();
let statusDeleteMany = vi.fn();

let txDb = {
  deploymentHealthStatus: {
    findUnique: statusFindUnique,
    upsert: statusUpsert,
    deleteMany: statusDeleteMany
  },
  deploymentHealthCheck: {
    create: checkCreate
  },
  monitorAlert: {
    create: alertCreate,
    findMany: alertFindMany,
    updateMany: alertUpdateMany
  },
  monitorAlertEvent: {
    create: alertEventCreate,
    createMany: alertEventCreateMany
  },
  monitor: {
    findMany: monitorFindMany,
    updateMany: monitorUpdateMany
  }
};

vi.mock('@metorial-subspace/db', () => ({
  db: {},
  getId: (model: string) => ({ oid: BigInt(100), id: `${model}_id` }),
  withTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(txDb)
}));

vi.mock('@lowerdeck/service', () => ({
  Service: {
    create: (_name: string, factory: () => unknown) => ({
      build: factory
    })
  }
}));

let monitor = {
  oid: BigInt(1),
  tenantOid: BigInt(2),
  environmentOid: BigInt(3),
  solutionOid: 4
} as any;

let deployment = { oid: BigInt(5) } as any;

let okProbe = {
  handshake: { status: 'ok' as const },
  tools: { status: 'ok' as const, toolCount: 3, schemaFingerprint: 'fp-1' },
  auth: { status: 'ok' as const }
};

let failedProbe = {
  handshake: {
    status: 'failed' as const,
    errorCode: 'discovery_timeout',
    errorMessage: 'timeout'
  },
  tools: { status: 'failed' as const },
  auth: { status: 'ok' as const }
};

describe('classifyCheckState', () => {
  it('classifies probes into health states', async () => {
    let { classifyCheckState } = await import('./deploymentHealth');

    expect(classifyCheckState(okProbe)).toBe('operational');
    expect(classifyCheckState(failedProbe)).toBe('down');

    expect(
      classifyCheckState({
        handshake: { status: 'ok' },
        tools: { status: 'ok' },
        auth: { status: 'failed', errorCode: 'auth_credentials_expired' }
      })
    ).toBe('down');

    expect(
      classifyCheckState({
        handshake: { status: 'warning' },
        tools: { status: 'ok' },
        auth: { status: 'ok' }
      })
    ).toBe('degraded');

    expect(
      classifyCheckState({
        handshake: { status: 'ok' },
        tools: { status: 'warning', toolCount: 0 },
        auth: { status: 'ok' }
      })
    ).toBe('degraded');

    expect(
      classifyCheckState({
        handshake: { status: 'ok' },
        tools: { status: 'ok' },
        auth: { status: 'warning', errorCode: 'auth_credentials_expiring' }
      })
    ).toBe('auth_expiring');

    expect(
      classifyCheckState({
        handshake: { status: 'skipped' },
        tools: { status: 'skipped' },
        auth: { status: 'skipped' }
      })
    ).toBe('unknown');
  });

  it('prefers down over degraded and auth states', async () => {
    let { classifyCheckState } = await import('./deploymentHealth');

    expect(
      classifyCheckState({
        handshake: { status: 'failed' },
        tools: { status: 'warning' },
        auth: { status: 'warning' }
      })
    ).toBe('down');
  });
});

describe('rollupHealthState', () => {
  it('requires consecutive failures before flipping to down', async () => {
    let { rollupHealthState } = await import('./deploymentHealth');

    let first = rollupHealthState({
      previous: { state: 'operational', consecutiveFailures: 0 },
      checkState: 'down'
    });
    expect(first).toEqual({ state: 'degraded', consecutiveFailures: 1 });

    let second = rollupHealthState({
      previous: { state: first.state, consecutiveFailures: first.consecutiveFailures },
      checkState: 'down'
    });
    expect(second).toEqual({ state: 'down', consecutiveFailures: 2 });
  });

  it('stays down on continued failures once down', async () => {
    let { rollupHealthState } = await import('./deploymentHealth');

    expect(
      rollupHealthState({
        previous: { state: 'down', consecutiveFailures: 5 },
        checkState: 'down'
      })
    ).toEqual({ state: 'down', consecutiveFailures: 6 });
  });

  it('recovers immediately on a successful probe', async () => {
    let { rollupHealthState } = await import('./deploymentHealth');

    expect(
      rollupHealthState({
        previous: { state: 'down', consecutiveFailures: 4 },
        checkState: 'operational'
      })
    ).toEqual({ state: 'operational', consecutiveFailures: 0 });
  });

  it('keeps the previous state for skipped probes', async () => {
    let { rollupHealthState } = await import('./deploymentHealth');

    expect(
      rollupHealthState({
        previous: { state: 'degraded', consecutiveFailures: 1 },
        checkState: 'unknown'
      })
    ).toEqual({ state: 'degraded', consecutiveFailures: 1 });
  });
});

describe('alert transitions', () => {
  it('raises on worsening transitions and resolves on recovery', async () => {
    let { shouldRaiseAlert, shouldResolveAlerts } = await import('./deploymentHealth');

    expect(shouldRaiseAlert({ previousState: 'operational', nextState: 'degraded' })).toBe(
      true
    );
    expect(shouldRaiseAlert({ previousState: 'degraded', nextState: 'down' })).toBe(true);
    expect(shouldRaiseAlert({ previousState: 'unknown', nextState: 'auth_expiring' })).toBe(
      true
    );
    expect(shouldRaiseAlert({ previousState: 'down', nextState: 'down' })).toBe(false);
    expect(shouldRaiseAlert({ previousState: 'down', nextState: 'degraded' })).toBe(false);
    expect(shouldRaiseAlert({ previousState: 'operational', nextState: 'operational' })).toBe(
      false
    );

    expect(shouldResolveAlerts({ previousState: 'down', nextState: 'operational' })).toBe(
      true
    );
    expect(
      shouldResolveAlerts({ previousState: 'operational', nextState: 'operational' })
    ).toBe(false);
    expect(shouldResolveAlerts({ previousState: 'degraded', nextState: 'down' })).toBe(false);
  });
});

describe('deploymentHealthInternalService.recordProbeResult', () => {
  beforeEach(() => {
    vi.resetModules();
    for (let mock of [
      statusFindUnique,
      statusUpsert,
      checkCreate,
      alertCreate,
      alertFindMany,
      alertUpdateMany,
      alertEventCreate,
      alertEventCreateMany,
      monitorUpdateMany
    ]) {
      mock.mockReset();
    }

    statusFindUnique.mockResolvedValue(null);
    statusUpsert.mockResolvedValue({});
    checkCreate.mockImplementation(async ({ data }: any) => data);
    alertCreate.mockResolvedValue({});
    alertFindMany.mockResolvedValue([]);
    alertUpdateMany.mockResolvedValue({ count: 0 });
    alertEventCreate.mockResolvedValue({});
    alertEventCreateMany.mockResolvedValue({ count: 0 });
    monitorUpdateMany.mockResolvedValue({ count: 1 });
  });

  it('records an operational check without raising alerts', async () => {
    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    let result = await deploymentHealthInternalService.recordProbeResult({
      monitor,
      deployment,
      probe: okProbe
    });

    expect(result.state).toBe('operational');
    expect(result.previousState).toBe('unknown');
    expect(checkCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          state: 'operational',
          handshakeStatus: 'ok',
          schemaChanged: false
        })
      })
    );
    expect(statusUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { deploymentOid: deployment.oid },
        create: expect.objectContaining({
          state: 'operational',
          consecutiveFailures: 0
        })
      })
    );
    expect(alertCreate).not.toHaveBeenCalled();
    expect(alertUpdateMany).not.toHaveBeenCalled();
  });

  it('raises an alert when a deployment degrades', async () => {
    statusFindUnique.mockResolvedValue({
      state: 'operational',
      consecutiveFailures: 0,
      lastSchemaFingerprint: null
    });

    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    let result = await deploymentHealthInternalService.recordProbeResult({
      monitor,
      deployment,
      probe: failedProbe
    });

    expect(result.state).toBe('degraded');
    expect(alertCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'pending',
          monitorOid: monitor.oid
        })
      })
    );
    expect(alertEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: 'created' })
      })
    );
    expect(monitorUpdateMany).toHaveBeenCalled();
  });

  it('escalates to down after repeated failures and raises again', async () => {
    statusFindUnique.mockResolvedValue({
      state: 'degraded',
      consecutiveFailures: 1,
      lastSchemaFingerprint: null
    });

    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    let result = await deploymentHealthInternalService.recordProbeResult({
      monitor,
      deployment,
      probe: failedProbe
    });

    expect(result.state).toBe('down');
    expect(alertCreate).toHaveBeenCalled();
    expect(statusUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          state: 'down',
          consecutiveFailures: 2
        })
      })
    );
  });

  it('resolves pending alerts when the deployment recovers', async () => {
    statusFindUnique.mockResolvedValue({
      state: 'down',
      consecutiveFailures: 3,
      lastSchemaFingerprint: 'fp-1'
    });
    alertFindMany.mockResolvedValue([{ oid: BigInt(11) }, { oid: BigInt(12) }]);

    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    let result = await deploymentHealthInternalService.recordProbeResult({
      monitor,
      deployment,
      probe: okProbe
    });

    expect(result.state).toBe('operational');
    expect(alertCreate).not.toHaveBeenCalled();
    expect(alertUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { oid: { in: [BigInt(11), BigInt(12)] } },
        data: expect.objectContaining({ status: 'resolved' })
      })
    );
    expect(alertEventCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([expect.objectContaining({ type: 'resolved' })])
      })
    );
  });

  it('marks schema drift when the fingerprint changes', async () => {
    statusFindUnique.mockResolvedValue({
      state: 'operational',
      consecutiveFailures: 0,
      lastSchemaFingerprint: 'fp-0'
    });

    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    await deploymentHealthInternalService.recordProbeResult({
      monitor,
      deployment,
      probe: okProbe
    });

    expect(checkCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ schemaChanged: true })
      })
    );
  });
});

describe('deploymentHealthInternalService.deactivateDeploymentHealthMonitors', () => {
  beforeEach(() => {
    vi.resetModules();
    for (let mock of [
      monitorFindMany,
      monitorUpdateMany,
      statusDeleteMany,
      alertFindMany,
      alertUpdateMany,
      alertEventCreateMany
    ]) {
      mock.mockReset();
    }

    monitorFindMany.mockResolvedValue([]);
    monitorUpdateMany.mockResolvedValue({ count: 0 });
    statusDeleteMany.mockResolvedValue({ count: 0 });
    alertFindMany.mockResolvedValue([]);
    alertUpdateMany.mockResolvedValue({ count: 0 });
    alertEventCreateMany.mockResolvedValue({ count: 0 });
  });

  it('does nothing when no active monitors match', async () => {
    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    await deploymentHealthInternalService.deactivateDeploymentHealthMonitors({
      where: { oid: BigInt(1) }
    });

    expect(monitorUpdateMany).not.toHaveBeenCalled();
    expect(statusDeleteMany).not.toHaveBeenCalled();
    expect(alertUpdateMany).not.toHaveBeenCalled();
  });

  it('deactivates monitors, prunes statuses, and resolves pending alerts', async () => {
    monitorFindMany.mockResolvedValue([{ oid: BigInt(1) }, { oid: BigInt(2) }]);
    alertFindMany.mockResolvedValue([{ oid: BigInt(11) }, { oid: BigInt(12) }]);

    let { deploymentHealthInternalService } = await import('./deploymentHealth');

    await deploymentHealthInternalService.deactivateDeploymentHealthMonitors({
      where: { tenantOid: BigInt(5) }
    });

    expect(monitorUpdateMany).toHaveBeenCalledWith({
      where: { oid: { in: [BigInt(1), BigInt(2)] } },
      data: { status: 'inactive' }
    });
    expect(statusDeleteMany).toHaveBeenCalledWith({
      where: { monitorOid: { in: [BigInt(1), BigInt(2)] } }
    });
    expect(alertUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { oid: { in: [BigInt(11), BigInt(12)] } },
        data: expect.objectContaining({ status: 'resolved' })
      })
    );
    expect(alertEventCreateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([expect.objectContaining({ type: 'resolved' })])
      })
    );
  });
});
