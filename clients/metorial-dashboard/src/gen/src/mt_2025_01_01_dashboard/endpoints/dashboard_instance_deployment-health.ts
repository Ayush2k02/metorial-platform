import {
  BaseMetorialEndpoint,
  MetorialEndpointManager
} from '@metorial/util-endpoint';

import {
  mapDashboardInstanceDeploymentHealthListChecksOutput,
  mapDashboardInstanceDeploymentHealthListChecksQuery,
  mapDashboardInstanceDeploymentHealthListStatusesOutput,
  mapDashboardInstanceDeploymentHealthListStatusesQuery,
  type DashboardInstanceDeploymentHealthListChecksOutput,
  type DashboardInstanceDeploymentHealthListChecksQuery,
  type DashboardInstanceDeploymentHealthListStatusesOutput,
  type DashboardInstanceDeploymentHealthListStatusesQuery
} from '../resources';

/**
 * @name Deployment Health controller
 * @description Deployment health tracks scheduled probe results for provider deployments in this instance.
 *
 * @see https://metorial.com/api
 * @see https://metorial.com/docs
 */
export class MetorialDashboardInstanceDeploymentHealthEndpoint {
  constructor(private readonly _manager: MetorialEndpointManager<any>) {}

  // thin proxies so method bodies stay unchanged
  private _get(request: any) {
    return this._manager._get(request);
  }
  private _post(request: any) {
    return this._manager._post(request);
  }
  private _put(request: any) {
    return this._manager._put(request);
  }
  private _patch(request: any) {
    return this._manager._patch(request);
  }
  private _delete(request: any) {
    return this._manager._delete(request);
  }

  /**
   * @name List deployment health statuses
   * @description Returns a paginated list of the current health status of each monitored deployment.
   *
   * @param `instanceId` - string
   * @param `query` - DashboardInstanceDeploymentHealthListStatusesQuery
   * @param `opts` - { headers?: Record<string, string> }
   * @returns DashboardInstanceDeploymentHealthListStatusesOutput
   * @see https://metorial.com/api
   * @see https://metorial.com/docs
   */
  listStatuses(
    instanceId: string,
    query?: DashboardInstanceDeploymentHealthListStatusesQuery,
    opts?: { headers?: Record<string, string> }
  ): Promise<DashboardInstanceDeploymentHealthListStatusesOutput> {
    let path = `dashboard/instances/${instanceId}/deployment-health`;

    let request = {
      path,

      query: query
        ? mapDashboardInstanceDeploymentHealthListStatusesQuery.transformTo(query)
        : undefined,
      ...(opts?.headers ? { headers: opts.headers } : {})
    } as any;

    return this._get(request).transform(
      mapDashboardInstanceDeploymentHealthListStatusesOutput
    );
  }

  /**
   * @name List deployment health checks
   * @description Returns a paginated list of recorded deployment health probe results.
   *
   * @param `instanceId` - string
   * @param `query` - DashboardInstanceDeploymentHealthListChecksQuery
   * @param `opts` - { headers?: Record<string, string> }
   * @returns DashboardInstanceDeploymentHealthListChecksOutput
   * @see https://metorial.com/api
   * @see https://metorial.com/docs
   */
  listChecks(
    instanceId: string,
    query?: DashboardInstanceDeploymentHealthListChecksQuery,
    opts?: { headers?: Record<string, string> }
  ): Promise<DashboardInstanceDeploymentHealthListChecksOutput> {
    let path = `dashboard/instances/${instanceId}/deployment-health/checks`;

    let request = {
      path,

      query: query
        ? mapDashboardInstanceDeploymentHealthListChecksQuery.transformTo(query)
        : undefined,
      ...(opts?.headers ? { headers: opts.headers } : {})
    } as any;

    return this._get(request).transform(
      mapDashboardInstanceDeploymentHealthListChecksOutput
    );
  }
}
