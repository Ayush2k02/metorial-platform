import { beforeEach, describe, expect, it, vi } from 'vitest';

let getTenantForSubspace = vi.fn();
let getActorForSubspace = vi.fn();
let ensureSubspaceConsumerActor = vi.fn();

vi.mock('@lowerdeck/service', () => ({
  Service: {
    create: (_name: string, factory: () => unknown) => ({ build: factory })
  }
}));

vi.mock('../subspace', () => ({
  getTenantForSubspace: (...args: any[]) => getTenantForSubspace(...args),
  getActorForSubspace: (...args: any[]) => getActorForSubspace(...args)
}));

vi.mock('@metorial/internal-clients', () => ({
  ensureSubspaceConsumerActor: (...args: any[]) => ensureSubspaceConsumerActor(...args)
}));

let instance = { id: 'instance_1' } as any;

// Shape a subspace controller returns over RPC: `Paginator.presentLight` output,
// with snake_case pagination flags.
let rawList = {
  object: 'list' as const,
  items: [{ id: 'item_1' }, { id: 'item_2' }],
  pagination: { has_more_after: true, has_more_before: false }
};

describe('createSubspaceService method wrapping', () => {
  beforeEach(() => {
    vi.resetModules();
    getTenantForSubspace.mockReset();
    getActorForSubspace.mockReset();
    ensureSubspaceConsumerActor.mockReset();

    getTenantForSubspace.mockResolvedValue({
      tenant: { id: 'tenant_1', identifier: 'tenant-ident' },
      solution: {},
      environmentId: 'environment_1',
      environmentIdentifier: 'env-ident'
    });
  });

  // Regression for bug #2: only the literal method name `list` gets wrapped in
  // the `{ run, map }` paginator shape. Custom-named list methods
  // (`listStatuses` / `listChecks`) fall into the `else` branch and return the
  // raw `{ items, pagination }` object directly — so callers must NOT call
  // `paginator.run(...)` on them (that threw `paginator.run is not a function`
  // and 500'd the Health page's REST API).
  it('returns the raw { items, pagination } for non-"list" methods (no paginator.run)', async () => {
    let { createSubspaceService } = await import('./subspaceService');

    let controller = {
      list: vi.fn(async () => rawList),
      listStatuses: vi.fn(async () => rawList)
    };

    let service = createSubspaceService(
      controller as any,
      ['list', 'listStatuses'],
      () => ({})
    ) as any;

    let result = await service.listStatuses({ instance, deploymentIds: ['dep_1'] });

    expect(typeof result.run).toBe('undefined');
    expect(result).toEqual(rawList);
  });

  // Regression for bug #2's fix: because non-"list" methods are not wrapped, the
  // pagination fields must be passed straight into the single call so the
  // underlying subspace RPC still paginates.
  it('forwards pagination fields straight through for non-"list" methods', async () => {
    let { createSubspaceService } = await import('./subspaceService');

    let controller = {
      list: vi.fn(async () => rawList),
      listChecks: vi.fn(async () => rawList)
    };

    let service = createSubspaceService(
      controller as any,
      ['list', 'listChecks'],
      () => ({})
    ) as any;

    await service.listChecks({
      instance,
      deploymentIds: ['dep_1'],
      limit: 25,
      after: 'cursor_after',
      order: 'desc'
    });

    expect(controller.listChecks).toHaveBeenCalledWith(
      expect.objectContaining({
        deploymentIds: ['dep_1'],
        limit: 25,
        after: 'cursor_after',
        order: 'desc',
        tenantId: 'tenant_1',
        environmentId: 'environment_1'
      })
    );

    // instance / organizationActor / consumer are stripped before the RPC call.
    let callArg = controller.listChecks.mock.calls[0][0];
    expect(callArg.instance).toBeUndefined();
  });

  // The working reference: the literal `list` method IS wrapped, and its `run`
  // normalises snake_case pagination to the camelCase shape `Paginator.present`
  // expects. The bug-#2 fix reproduces this same response shape by hand.
  it('wraps the literal "list" method in the { run, map } paginator shape', async () => {
    let { createSubspaceService } = await import('./subspaceService');

    let controller = {
      list: vi.fn(async () => rawList)
    };

    let service = createSubspaceService(controller as any, ['list'], () => ({})) as any;

    let paginator = await service.list({ instance });
    expect(typeof paginator.run).toBe('function');

    let presented = await paginator.run({ limit: 10 });
    expect(presented.pagination).toEqual({ hasNextPage: true, hasPreviousPage: false });
    expect(presented.items).toEqual(rawList.items);
  });
});
