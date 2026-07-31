import { renderWithLoader } from '@metorial/data-hooks';
import { useCurrentInstance } from '@metorial/state';
import { DeploymentHealthStatusesTable } from '../../../scenes/monitoring/deploymentHealthTables';

export let HealthPage = () => {
  let instance = useCurrentInstance();

  return renderWithLoader({ instance })(({}) => <DeploymentHealthStatusesTable />);
};
