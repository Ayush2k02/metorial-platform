import { Paginator } from '@lowerdeck/pagination';
import { v } from '@lowerdeck/validation';
import { deploymentHealthInternalService } from '@metorial-subspace/module-monitor';
import {
  deploymentHealthCheckPresenter,
  deploymentHealthStatusPresenter
} from '@metorial-subspace/presenters';
import { app } from './_app';
import { createdAtValidator } from './_dateFilter';
import { tenantApp } from './tenant';

let deploymentHealthStateValidator = v.enumOf([
  'unknown',
  'operational',
  'degraded',
  'down',
  'auth_expiring'
]);

export let deploymentHealthController = app.controller({
  listStatuses: tenantApp
    .handler()
    .input(
      Paginator.validate(
        v.object({
          tenantId: v.string(),
          environmentId: v.string(),
          ids: v.optional(v.array(v.string())),
          deploymentIds: v.optional(v.array(v.string())),
          monitorIds: v.optional(v.array(v.string())),
          states: v.optional(v.array(deploymentHealthStateValidator))
        })
      )
    )
    .do(async ctx => {
      let paginator = await deploymentHealthInternalService.listDeploymentHealthStatuses({
        tenant: ctx.tenant,
        environment: ctx.environment,
        solution: ctx.solution,
        ids: ctx.input.ids,
        deploymentIds: ctx.input.deploymentIds,
        monitorIds: ctx.input.monitorIds,
        states: ctx.input.states
      });

      return Paginator.presentLight(
        await paginator.run(ctx.input),
        deploymentHealthStatusPresenter
      );
    }),

  listChecks: tenantApp
    .handler()
    .input(
      Paginator.validate(
        v.object({
          tenantId: v.string(),
          environmentId: v.string(),
          ids: v.optional(v.array(v.string())),
          deploymentIds: v.optional(v.array(v.string())),
          monitorIds: v.optional(v.array(v.string())),
          states: v.optional(v.array(deploymentHealthStateValidator)),
          createdAt: createdAtValidator
        })
      )
    )
    .do(async ctx => {
      let paginator = await deploymentHealthInternalService.listDeploymentHealthChecks({
        tenant: ctx.tenant,
        environment: ctx.environment,
        solution: ctx.solution,
        ids: ctx.input.ids,
        deploymentIds: ctx.input.deploymentIds,
        monitorIds: ctx.input.monitorIds,
        states: ctx.input.states,
        createdAt: ctx.input.createdAt
      });

      return Paginator.presentLight(
        await paginator.run(ctx.input),
        deploymentHealthCheckPresenter
      );
    })
});
