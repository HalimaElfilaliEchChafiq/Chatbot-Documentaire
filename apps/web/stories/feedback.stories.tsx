import type { Meta, StoryObj } from '@storybook/react-vite';
import { FileText } from 'lucide-react';

import { Status } from '~/components/library/status';
import { Button } from '~/components/ui/button';
import { ScopeBadge } from '~/components/ui/scope';
import { EmptyState, ErrorState, SkeletonRows } from '~/components/ui/states';

const meta: Meta = { title: 'Feedback' };
export default meta;

export const Scopes: StoryObj = {
  render: () => (
    <div className="flex gap-3">
      <ScopeBadge scope="personal" />
      <ScopeBadge scope="team" />
      <ScopeBadge scope="corporate" />
    </div>
  ),
};

export const Processing: StoryObj = {
  render: () => (
    <div className="grid w-40 gap-4">
      <Status document={{ title: 'Ready file', status: 'ready', stage: 'Ready', progress: 100 }} />
      <Status document={{ title: 'Queued file', status: 'queued', stage: 'Waiting', progress: 0 }} />
      <Status
        document={{ title: 'Recording', status: 'processing', stage: 'Transcribing speech', progress: 46 }}
      />
      <Status document={{ title: 'Broken file', status: 'failed', stage: 'Failed', progress: 0 }} />
    </div>
  ),
};

export const Loading: StoryObj = { render: () => <SkeletonRows count={4} /> };
export const Empty: StoryObj = {
  render: () => (
    <EmptyState icon={FileText} title="No documents yet" action={<Button size="sm">Upload</Button>}>
      Upload a file and choose who may read it.
    </EmptyState>
  ),
};
export const Failure: StoryObj = {
  render: () => (
    <ErrorState error={new Error('The service is not reachable right now.')} onRetry={() => undefined} />
  ),
};
