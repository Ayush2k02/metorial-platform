import { renderWithLoader } from '@metorial/data-hooks';
import { useCurrentInstance, useDeploymentHealthStatuses } from '@metorial/state';
import { Badge, Flex, OptionToggle, Text } from '@metorial/ui';
import { useState } from 'react';
import { DeploymentHealthCardsView } from '../../../scenes/monitoring/deploymentHealthCards';
import { DeploymentHealthStatusesTable } from '../../../scenes/monitoring/deploymentHealthTables';

type HealthView = 'cards' | 'table';

export let HealthPage = () => {
  let instance = useCurrentInstance();
  let [view, setView] = useState<HealthView>('cards');

  // Shares the exact query key the cards view uses, so this reads the same
  // cached statuses rather than issuing a second request; the count backs the
  // subline copy.
  let statuses = useDeploymentHealthStatuses(instance.data?.id, { order: 'desc' });
  let deploymentCount = statuses.data?.items.length ?? 0;

  return renderWithLoader({ instance })(({}) => (
    <Flex direction="column" gap={16} style={{ width: '100%' }}>
      <Flex justify="space-between" align="start" gap={16} style={{ width: '100%' }}>
        <Flex direction="column" gap={6} style={{ minWidth: 0 }}>
          <Flex align="center" gap={8}>
            <Text size="2" weight="strong">
              Synthetic health probes
            </Text>
            <Badge color="blue" size="1">
              probed hourly
            </Badge>
          </Flex>
          <Text size="1" color="gray600">
            {deploymentCount > 0
              ? `Connectivity, schema, and auth checks across ${deploymentCount} provider deployment${
                  deploymentCount === 1 ? '' : 's'
                }.`
              : 'Connectivity, schema, and auth checks across your provider deployments.'}
          </Text>
        </Flex>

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
