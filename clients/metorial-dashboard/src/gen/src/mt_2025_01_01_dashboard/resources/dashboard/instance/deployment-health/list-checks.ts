import { mtMap } from '@metorial/util-resource-mapper';

export type DashboardInstanceDeploymentHealthListChecksOutput = {
  items: {
    object: 'monitor.deployment_health_check';
    id: string;
    monitorId: string;
    deployment: {
      object: 'provider.deployment_preview';
      id: string;
      status: 'active' | 'archived' | 'deleted';
      name: string | null;
      providerId: string;
      providerName: string;
    };
    sessionId: string | null;
    state: 'unknown' | 'operational' | 'degraded' | 'down' | 'auth_expiring';
    handshakeStatus: 'ok' | 'warning' | 'failed' | 'skipped';
    toolsStatus: 'ok' | 'warning' | 'failed' | 'skipped';
    authStatus: 'ok' | 'warning' | 'failed' | 'skipped';
    toolCount: number | null;
    schemaFingerprint: string | null;
    schemaChanged: boolean;
    authExpiresAt: Date | null;
    latencyMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    createdAt: Date;
  }[];
  pagination: { hasMoreBefore: boolean; hasMoreAfter: boolean };
};

export let mapDashboardInstanceDeploymentHealthListChecksOutput =
  mtMap.object<DashboardInstanceDeploymentHealthListChecksOutput>({
    items: mtMap.objectField(
      'items',
      mtMap.array(
        mtMap.object({
          object: mtMap.objectField('object', mtMap.passthrough()),
          id: mtMap.objectField('id', mtMap.passthrough()),
          monitorId: mtMap.objectField('monitor_id', mtMap.passthrough()),
          deployment: mtMap.objectField(
            'deployment',
            mtMap.object({
              object: mtMap.objectField('object', mtMap.passthrough()),
              id: mtMap.objectField('id', mtMap.passthrough()),
              status: mtMap.objectField('status', mtMap.passthrough()),
              name: mtMap.objectField('name', mtMap.passthrough()),
              providerId: mtMap.objectField('provider_id', mtMap.passthrough()),
              providerName: mtMap.objectField(
                'provider_name',
                mtMap.passthrough()
              )
            })
          ),
          sessionId: mtMap.objectField('session_id', mtMap.passthrough()),
          state: mtMap.objectField('state', mtMap.passthrough()),
          handshakeStatus: mtMap.objectField(
            'handshake_status',
            mtMap.passthrough()
          ),
          toolsStatus: mtMap.objectField('tools_status', mtMap.passthrough()),
          authStatus: mtMap.objectField('auth_status', mtMap.passthrough()),
          toolCount: mtMap.objectField('tool_count', mtMap.passthrough()),
          schemaFingerprint: mtMap.objectField(
            'schema_fingerprint',
            mtMap.passthrough()
          ),
          schemaChanged: mtMap.objectField('schema_changed', mtMap.passthrough()),
          authExpiresAt: mtMap.objectField('auth_expires_at', mtMap.date()),
          latencyMs: mtMap.objectField('latency_ms', mtMap.passthrough()),
          errorCode: mtMap.objectField('error_code', mtMap.passthrough()),
          errorMessage: mtMap.objectField('error_message', mtMap.passthrough()),
          createdAt: mtMap.objectField('created_at', mtMap.date())
        })
      )
    ),
    pagination: mtMap.objectField(
      'pagination',
      mtMap.object({
        hasMoreBefore: mtMap.objectField('has_more_before', mtMap.passthrough()),
        hasMoreAfter: mtMap.objectField('has_more_after', mtMap.passthrough())
      })
    )
  });

export type DashboardInstanceDeploymentHealthListChecksQuery = {
  limit?: number | undefined;
  after?: string | undefined;
  before?: string | undefined;
  cursor?: string | undefined;
  order?: 'asc' | 'desc' | undefined;
} & {
  id?: string | string[] | undefined;
  deploymentId?: string | string[] | undefined;
  monitorId?: string | string[] | undefined;
  state?:
    | 'unknown'
    | 'operational'
    | 'degraded'
    | 'down'
    | 'auth_expiring'
    | ('unknown' | 'operational' | 'degraded' | 'down' | 'auth_expiring')[]
    | undefined;
  createdAt?: { gt?: Date | undefined; lt?: Date | undefined } | undefined;
};

export let mapDashboardInstanceDeploymentHealthListChecksQuery = mtMap.union([
  mtMap.unionOption(
    'object',
    mtMap.object({
      limit: mtMap.objectField('limit', mtMap.passthrough()),
      after: mtMap.objectField('after', mtMap.passthrough()),
      before: mtMap.objectField('before', mtMap.passthrough()),
      cursor: mtMap.objectField('cursor', mtMap.passthrough()),
      order: mtMap.objectField('order', mtMap.passthrough()),
      id: mtMap.objectField(
        'id',
        mtMap.union([
          mtMap.unionOption('string', mtMap.passthrough()),
          mtMap.unionOption(
            'array',
            mtMap.union([mtMap.unionOption('string', mtMap.passthrough())])
          )
        ])
      ),
      deploymentId: mtMap.objectField(
        'deployment_id',
        mtMap.union([
          mtMap.unionOption('string', mtMap.passthrough()),
          mtMap.unionOption(
            'array',
            mtMap.union([mtMap.unionOption('string', mtMap.passthrough())])
          )
        ])
      ),
      monitorId: mtMap.objectField(
        'monitor_id',
        mtMap.union([
          mtMap.unionOption('string', mtMap.passthrough()),
          mtMap.unionOption(
            'array',
            mtMap.union([mtMap.unionOption('string', mtMap.passthrough())])
          )
        ])
      ),
      state: mtMap.objectField(
        'state',
        mtMap.union([mtMap.unionOption('array', mtMap.union([]))])
      ),
      createdAt: mtMap.objectField(
        'created_at',
        mtMap.object({
          gt: mtMap.objectField('gt', mtMap.date()),
          lt: mtMap.objectField('lt', mtMap.date())
        })
      )
    })
  )
]);
