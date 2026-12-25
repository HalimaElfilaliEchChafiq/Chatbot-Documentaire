import '../app/globals.css';

import type { Preview } from '@storybook/react-vite';

const preview: Preview = {
  parameters: { layout: 'padded', a11y: { test: 'error' } },
  decorators: [
    (Story) => (
      <main className="max-w-3xl">
        <Story />
      </main>
    ),
  ],
};

export default preview;
