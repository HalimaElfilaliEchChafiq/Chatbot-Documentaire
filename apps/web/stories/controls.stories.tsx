import type { Meta, StoryObj } from '@storybook/react-vite';
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button, IconButton } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Field, Input, NativeSelect } from '~/components/ui/field';
import { Segmented } from '~/components/ui/segmented';

const meta: Meta = { title: 'Controls' };
export default meta;

export const Buttons: StoryObj = {
  render: () => (
    <div className="grid justify-items-start gap-4">
      {(['primary', 'secondary', 'quiet', 'danger'] as const).map((variant) => (
        <div key={variant} className="flex items-center gap-3">
          <Button variant={variant}>Save changes</Button>
          <Button variant={variant} size="sm">
            <Download />
            Export
          </Button>
          <Button variant={variant} disabled>
            Not available
          </Button>
        </div>
      ))}
      <IconButton label="Delete">
        <Trash2 />
      </IconButton>
    </div>
  ),
};

export const Fields: StoryObj = {
  render: () => (
    <div className="grid max-w-sm gap-4">
      <Field label="Full name" hint="As it should appear in the chart.">
        {(id) => <Input id={id} defaultValue="Ines Duarte" />}
      </Field>
      <Field label="Work email">{(id) => <Input id={id} placeholder="name@northwind.example" />}</Field>
      <Field label="Department">{(id) => <Input id={id} disabled defaultValue="Engineering" />}</Field>
      <Field label="Reports to">
        {(id) => (
          <NativeSelect id={id}>
            <option>Priya Nair, Motion Control Manager</option>
          </NativeSelect>
        )}
      </Field>
    </div>
  ),
};

function SegmentedExample() {
  const [value, setValue] = useState<'all' | 'team'>('all');
  return (
    <div className="flex">
      <Segmented
        label="Scope"
        value={value}
        onChange={setValue}
        options={[
          { value: 'all', label: 'All', count: 24 },
          { value: 'team', label: 'Team', count: 5 },
        ]}
      />
    </div>
  );
}
export const Choice: StoryObj = { render: () => <SegmentedExample /> };

export const Confirmation: StoryObj = {
  render: () => (
    <Dialog
      open
      onOpenChange={() => undefined}
      title="Delete this document?"
      description="It will be removed for everyone who can open it. This cannot be undone."
    >
      <div className="flex justify-end gap-2">
        <Button>Keep it</Button>
        <Button variant="danger">Delete document</Button>
      </div>
    </Dialog>
  ),
};
