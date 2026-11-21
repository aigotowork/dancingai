import type {ClientAdapterContext} from '@dancingai/inspection/client';
import {primaryStore, secondaryStore, queryClient} from './stores';
export default function adapterContext(): ClientAdapterContext {
  return {publicApis: [{id: 'primary-counter', kind: 'zustand-store', label: '主面板状态', handle: primaryStore}, {id: 'secondary-counter', kind: 'zustand-store', label: '对照面板状态', handle: secondaryStore}, {id: 'inventory-cache', kind: 'react-query-client', label: '库存查询缓存', handle: queryClient}], libraryVersions: {zustand: '5.0.8', '@tanstack/react-query': '5.90.5'}};
}
