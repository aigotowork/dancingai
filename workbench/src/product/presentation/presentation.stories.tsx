/** The same prototype-derived public presentation used by product assembly, reading the existing native Mock. */
import type {Meta,StoryObj} from '@storybook/react-vite';
import {PrototypePresentationShowcase} from './showcase';
const meta={id:'workbench-prototype-presentation',title:'Product/Prototype UI/Feedback and Context',component:PrototypePresentationShowcase} satisfies Meta<typeof PrototypePresentationShowcase>;
export default meta;
export const ReadAndReturn:StoryObj<typeof meta>={name:'原生供给 · 阅读与返回'};
