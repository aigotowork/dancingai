/** @aiPurpose Keep historical navigation identity with the host while sharing original data presentation. */
import type {ReactNode} from 'react';
import type {FeedbackHistoryClient} from '@dancingai/api/feedback-history';
import type {HistoryKind,HistoryAddress} from '@dancingai/feedback/history-reading';
/** @aiPurpose Carry the complete original locator without selecting a source implicitly. @aiUsage A legacy project/object link may omit source and version until the user selects them; never replace missing values with newest records. */
export type FeedbackHistoryLocator = {sourceId?: string; snapshotId?: string; projectId?: string; kind?: HistoryKind; id?: string; version?: number; itemId?: string; reviewId?: string; targetRevisionId?: string; resourceId?: string; annotationId?: string; workflow?: string};
/** Pure presentation slots. The reader retains source selection, exact reads, versions and lifetime. */
export type FeedbackHistoryRegions = {title:string;description:string;navigation:ReactNode;provenance?:ReactNode;collection:ReactNode;detail:ReactNode;selected:boolean};
export type FeedbackHistoryRow = {title:string;description?:string;href:string;selected?:boolean};
export type FeedbackHistoryRecordRegions={label:string;address:HistoryAddress;body:ReactNode;actions:ReactNode;identity:ReactNode;backHref:string};
export type FeedbackHistoryMaterialRegions={kind:'evidence'|'review';content:ReactNode};
/** @aiPurpose Borrow one host connection and serialize navigation through the host's canonical routes. @aiUsage Host remounts after authority/connection replacement. Only explicit source selection updates sourceId/snapshotId. */
export type FeedbackHistoryWorkspaceProps = {client: FeedbackHistoryClient; locator: FeedbackHistoryLocator; href(locator: FeedbackHistoryLocator): string;renderLayout?(regions:FeedbackHistoryRegions):ReactNode;renderRow?(row:FeedbackHistoryRow):ReactNode;renderRecord?(regions:FeedbackHistoryRecordRegions):ReactNode;renderMaterial?(regions:FeedbackHistoryMaterialRegions):ReactNode};
