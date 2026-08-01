import { renderWithLoader } from '@metorial/data-hooks';
import { useCurrentInstance } from '@metorial/state';
import { Flex, OptionToggle } from '@metorial/ui';
import { useState } from 'react';
import { DeploymentHealthCardsView } from '../../../scenes/monitoring/deploymentHealthCards';
import { DeploymentHealthStatusesTable } from '../../../scenes/monitoring/deploymentHealthTables';

type HealthView = 'cards' | 'table';

export let HealthPage = () => {
  let instance = useCurrentInstance();
  let [view, setView] = useState<HealthView>('cards');

  return renderWithLoader({ instance })(({}) => (
    <Flex direction="column" gap={16} style={{ width: '100%' }}>
      <Flex justify="end" style={{ width: '100%' }}>
        <OptionToggle
          ariaLabel="Health view"
          size="1"
          value={view}
          onChange={value => {
            if (value === 'cards' || value === 'table') setView(value);
          }}
          items={[
            { id: 'cards', label: 'Cards' },
            { id: 'table', label: 'Table' }
          ]}
        />
      </Flex>

      {view === 'cards' ? <DeploymentHealthCardsView /> : <DeploymentHealthStatusesTable />}
    </Flex>
  ));
};
