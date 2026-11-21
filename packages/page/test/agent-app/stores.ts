import {QueryClient} from '@tanstack/react-query';
import {createStore} from 'zustand/vanilla';
export const primaryStore = createStore(() => ({count: 2, label: '主面板'}));
export const secondaryStore = createStore(() => ({count: 11, label: '对照面板'}));

export const queryClient = new QueryClient();
queryClient.setQueryData(['inventory'], {available: 8, refreshed: false});
