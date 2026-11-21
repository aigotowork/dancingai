/** @aiPurpose Discover finite current Feedback states through the same controlled public-feature harness. */
import type {Meta, StoryObj} from '@storybook/react-vite';
import {CurrentFeedbackPreview} from './CurrentFeedbackPreview';
const meta = {title: 'Current Feedback/Collection', component: CurrentFeedbackPreview} satisfies Meta<typeof CurrentFeedbackPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Loaded: Story = {args: {initialCase: 'loaded'}};
export const Empty: Story = {args: {initialCase: 'empty'}};
export const Loading: Story = {args: {initialCase: 'loading'}};
export const Error: Story = {args: {initialCase: 'error'}};
export const Partial: Story = {args: {initialCase: 'partial'}};
