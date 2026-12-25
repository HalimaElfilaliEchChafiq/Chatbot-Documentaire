import type { StorybookConfig } from '@storybook/react-vite';
import tailwind from '@tailwindcss/postcss';
import { mergeConfig } from 'vite';

const config: StorybookConfig = {
  stories: ['../stories/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  framework: '@storybook/react-vite',
  core: { disableTelemetry: true },
  viteFinal: (base) =>
    mergeConfig(base, {
      resolve: { alias: { '~': `${import.meta.dirname}/..` } },
      css: { postcss: { plugins: [tailwind()] } },
    }),
};

export default config;
