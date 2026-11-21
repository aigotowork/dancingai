/** @aiPurpose Apply the same canonical light theme in Storybook and the product. */
import type { Preview } from '@storybook/react-vite';
import '@dancingai/ui/styles.css';

const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    options: { storySort: { order: ['Current Feedback', 'Shared UI'] } },
  },
};

/** @aiPurpose Supply shared presentation defaults. @aiUsage Stories import actual components, with explicit fixture harnesses. */
export default preview;
