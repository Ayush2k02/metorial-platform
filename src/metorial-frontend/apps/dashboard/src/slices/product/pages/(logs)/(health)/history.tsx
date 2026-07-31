import { renderWithLoader } from '@metorial/data-hooks';
import { useCurrentInstance } from '@metorial/state';
import { DeploymentHealthChecksTable } from '../../../scenes/monitoring/deploymentHealthTables';

export let HealthHistoryPage = () => {
  let instance = useCurrentInstance();

  return renderWithLoader({ instance })(({}) => <DeploymentHealthChecksTable />);
};
