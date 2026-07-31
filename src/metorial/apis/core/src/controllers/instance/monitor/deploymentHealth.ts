import { Paginator } from '@lowerdeck/pagination';
import { v } from '@lowerdeck/validation';
import { subspaceDeploymentHealthService } from '@metorial/module-subspace';
import { Controller } from '@metorial/rest';
import { dateFilterValidator } from '../../../lib/dateFilter';
import { normalizeArrayParam } from '../../../lib/normalizeArrayParam';
import { checkAccess } from '../../../middleware/checkAccess';
import { instanceGroup, instancePath } from '../../../middleware/instanceGroup';
import {
  deploymentHealthCheckPresenter,
  deploymentHealthStatusPresenter
} from '../../../presenters';
import { deploymentHealthStateValidator, stringOrArray } from './_shared';

export let deploymentHealthController = Controller.create(
  {
    name: 'Deployment Health',
    description:
      'Deployment health tracks scheduled probe results for provider deployments in this instance.'
  },
  {
    listStatuses: instanceGroup
      .get(instancePath('deployment-health', 'deploymentHealth.listStatuses'), {
        name: 'List deployment health statuses',
        description:
          'Returns a paginated list of the current health status of each monitored deployment.'
      })
      .use(checkAccess({ possibleScopes: ['instance.monitor:read'] }))
      .outputList(deploymentHealthStatusPresenter)
      .query(
        'default',
        Paginator.validate(
          v.object({
            id: v.optional(stringOrArray(), {
              description: 'Filter by deployment health status ID(s)'
            }),
            deployment_id: v.optional(stringOrArray(), {
              description: 'Filter by provider deployment ID(s)'
            }),
            monitor_id: v.optional(stringOrArray(), {
              description: 'Filter by monitor ID(s)'
            }),
            state: v.optional(
              v.union([
                deploymentHealthStateValidator,
                v.array(deploymentHealthStateValidator)
              ])
            )
          })
        )
      )
      .do(async ctx => {
        let paginator = await subspaceDeploymentHealthService.listStatuses({
          instance: ctx.instance,
          ids: normalizeArrayParam(ctx.query.id),
          deploymentIds: normalizeArrayParam(ctx.query.deployment_id),
          monitorIds: normalizeArrayParam(ctx.query.monitor_id),
          states: normalizeArrayParam(ctx.query.state)
        });

        return Paginator.present(await paginator.run(ctx.query), status =>
          deploymentHealthStatusPresenter.present({ status })
        );
      }),

    listChecks: instanceGroup
      .get(instancePath('deployment-health/checks', 'deploymentHealth.listChecks'), {
        name: 'List deployment health checks',
        description:
          'Returns a paginated list of recorded deployment health probe results.'
      })
      .use(checkAccess({ possibleScopes: ['instance.monitor:read'] }))
      .outputList(deploymentHealthCheckPresenter)
      .query(
        'default',
        Paginator.validate(
          v.object({
            id: v.optional(stringOrArray(), {
              description: 'Filter by deployment health check ID(s)'
            }),
            deployment_id: v.optional(stringOrArray(), {
              description: 'Filter by provider deployment ID(s)'
            }),
            monitor_id: v.optional(stringOrArray(), {
              description: 'Filter by monitor ID(s)'
            }),
            state: v.optional(
              v.union([
                deploymentHealthStateValidator,
                v.array(deploymentHealthStateValidator)
              ])
            ),
            created_at: dateFilterValidator('health check time')
          })
        )
      )
      .do(async ctx => {
        let paginator = await subspaceDeploymentHealthService.listChecks({
          instance: ctx.instance,
          ids: normalizeArrayParam(ctx.query.id),
          deploymentIds: normalizeArrayParam(ctx.query.deployment_id),
          monitorIds: normalizeArrayParam(ctx.query.monitor_id),
          states: normalizeArrayParam(ctx.query.state),
          createdAt: ctx.query.created_at
        });

        return Paginator.present(await paginator.run(ctx.query), check =>
          deploymentHealthCheckPresenter.present({ check })
        );
      })
  }
);
