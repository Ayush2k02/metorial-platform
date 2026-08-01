import { db } from '@metorial/db';
import { createQueue } from '@metorial/queue';
import { User } from '../../db';

export let syncUserToDeploymentQueue = createQueue<{
  user: User;
}>({
  name: 'global/sync/to-deployment/user'
});

export let syncUserToDeploymentQueueProcessor = syncUserToDeploymentQueue.process(
  async data => {
    let currentUser = await db.user.findUnique({
      where: { id: data.user.id }
    });
    if (!currentUser) return;

    if (currentUser.updatedAt > data.user.updatedAt) return;

    let inner = {
      name: currentUser.name,
      firstName: currentUser.firstName ?? currentUser.name,
      lastName: currentUser.lastName ?? '',
      email: currentUser.email,
      image: currentUser.image
    };

    await db.user.updateMany({
      where: { id: data.user.id },
      data: inner
    });

    // `@metorial-enterprise/federation-data` is a private, enterprise-only
    // package with no source in this OSS repo (multi-region federation is
    // meaningless for a single-region self-hosted install). Deferred to a
    // dynamic import so self-hosted deployments - which never enqueue this
    // job, since there is no second region to federate with - don't fail
    // to even start the API over an unresolvable module at the top level.
    let { federationDB } = await import('@metorial-enterprise/federation-data');
    await federationDB.enterpriseUser.updateMany({
      where: { id: data.user.id },
      data: inner
    });
  }
);
