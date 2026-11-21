/** @aiPurpose Discover shared controls with finite local input and accessible modal interaction. */
import type {Meta, StoryObj} from '@storybook/react-vite';
import {FoundationPreview} from './FoundationPreview';
const meta = {title: 'Shared UI/Controls', component: FoundationPreview} satisfies Meta<typeof FoundationPreview>;
export default meta;
export const Interactive: StoryObj<typeof meta> = {};
