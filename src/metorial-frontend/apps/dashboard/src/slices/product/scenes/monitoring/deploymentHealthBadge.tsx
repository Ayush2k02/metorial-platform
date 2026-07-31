import { Paths } from '@metorial/frontend-config';
import {
  useCurrentInstance,
  useCurrentOrganization,
  useCurrentProject,
  useDeploymentHealthStatusForDeployment
} from '@metorial/state';
import { Link } from 'react-router-dom';
import { DeploymentHealthStateBadge } from './badges';

export let DeploymentHealthBadge = ({
  deploymentId
}: {
  deploymentId: string | null | undefined;
}) => {
  let instance = useCurrentInstance();
  let project = useCurrentProject();
  let organization = useCurrentOrganization();

  let health = useDeploymentHealthStatusForDeployment(instance.data?.id, deploymentId);

  if (!health.data) return null;

  return (
    <Link
      to={Paths.instance.health(organization.data, project.data, instance.data)}
      style={{ display: 'inline-flex', textDecoration: 'none' }}
      title={
        health.data.lastCheckedAt
          ? `Last checked ${health.data.lastCheckedAt.toLocaleString()}`
          : undefined
      }
    >
      <DeploymentHealthStateBadge state={health.data.state} />
    </Link>
  );
};
