import type { Meta, StoryObj } from '@storybook/react-vite';

import { OrgChart } from '~/components/access/org-chart';
import { DocumentTable } from '~/components/library/document-table';
import type { AccessEntry } from '~/lib/api/client';
import { relationsTo } from '~/lib/org-tree';
import { libraryDocument, person } from '~/tests/helpers';

const people = [
  person('head', null, { full_name: 'Evelyn Marsh', title: 'Chief Executive Officer' }),
  person('lead', 'head', { full_name: 'Tomas Reyes', title: 'Director of Engineering' }),
  person('ops', 'head', { full_name: 'Grace Holloway', title: 'Director of Operations' }),
  person('ada', 'lead', { full_name: 'Priya Nair', title: 'Motion Control Manager' }),
  person('bob', 'lead', { full_name: 'Jonas Weber', title: 'Perception Manager' }),
];

const granted = (title: string): AccessEntry => ({
  document_id: title,
  title,
  scope: 'corporate',
  granted_by: 'head',
  granted_by_name: 'Evelyn Marsh',
  rule: 'shared_from_above',
  media_type: 'application/pdf',
});

const meta: Meta = { title: 'Organisation' };
export default meta;

export const Chart: StoryObj = {
  render: () => (
    <OrgChart
      people={people}
      selectedId="lead"
      relations={relationsTo('lead', people)}
      granted={
        new Map([
          [
            'head',
            ['Code of Conduct', 'Leave Policy 2027', 'Remote Work Policy', 'Travel Policy'].map(granted),
          ],
          ['ada', [granted('Servo Tuning Runbook')]],
        ])
      }
      onSelect={() => undefined}
    />
  ),
};

export const Documents: StoryObj = {
  render: () => (
    <DocumentTable
      selectedId="b"
      onSelect={() => undefined}
      documents={[
        libraryDocument('a', { title: 'Servo Tuning Runbook', scope: 'corporate' }),
        libraryDocument('b', { title: 'Joint 4 overheating report', scope: 'team' }),
        libraryDocument('c', {
          title: 'Notes for my review',
          scope: 'personal',
          status: 'processing',
          progress: 40,
          stage: 'Reading layout and text',
        }),
        libraryDocument('d', {
          title:
            'A very long title that has to be cut because no column could ever be wide enough to show all of it at once',
          status: 'failed',
        }),
      ]}
    />
  ),
};
