/** Canonical queue and subject geometry; selection remains with the caller. */
import type {ReactNode} from 'react';
import {WorkspaceLayout, Empty} from '@dancingai/ui';
export function ResourceLayout({collection,detail,collectionTitle='反馈队列',toolbar}:{toolbar?:ReactNode;collection:ReactNode;detail?:ReactNode;selectionKey?:string;collectionTitle?:string}) {
  return <WorkspaceLayout data-ui-layout="feedback-workspace" toolbar={toolbar} queue={collection} queueLabel={collectionTitle} detailLabel="资源详情" className="product-resource"><>{detail || <Empty title="从队列选择一项">搜索和筛选作用于本次载入摘要。</Empty>}</></WorkspaceLayout>;
}
