import { PaginationSearchParamsProvider } from '@metorial/data-hooks';
import { Paths } from '@metorial/frontend-config';
import { ContentLayout, PageHeader } from '@metorial/layout';
import {
  useCurrentInstance,
  useCurrentOrganization,
  useCurrentProject
} from '@metorial/state';
import { LinkTabs } from '@metorial/ui';
import { Outlet, useLocation } from 'react-router-dom';

export let HealthListLayout = () => {
  let instance = useCurrentInstance();
  let project = useCurrentProject();
  let organization = useCurrentOrganization();
  let pathname = useLocation().pathname;

  return (
    <ContentLayout>
      <PageHeader
        title="Deployment Health"
        description="Monitor the health of your provider deployments with scheduled connectivity, schema, and auth probes."
      />

      <LinkTabs
        current={pathname}
        links={[
          {
            label: 'Status',
            to: Paths.instance.health(organization.data, project.data, instance.data)
          },
          {
            label: 'History',
            to: Paths.instance.health(
              organization.data,
              project.data,
              instance.data,
              'history'
            )
          }
        ]}
      />

      <PaginationSearchParamsProvider enabled={true}>
        <Outlet />
      </PaginationSearchParamsProvider>
    </ContentLayout>
  );
};
