/** @aiPurpose Discover canonical workbench stories using the product Vite configuration. */
import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../../src/current-preview/current-feedback.stories.tsx', '../../src/current-preview/foundation.stories.tsx'],
  framework: { name: '@storybook/react-vite', options: { builder: { viteConfigPath: 'vite.config.ts' } } },
  addons: [],
  core: { disableTelemetry: true },
};

/** @aiPurpose Expose the shared Storybook setup. @aiUsage Use the owning package storybook scripts. */
export default config;
