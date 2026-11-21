/** @aiPurpose Define pure Context presentation inputs and the existing native read port; no service authority is created here. */
import type {ReactNode, RefObject} from 'react';
import type {FeedbackClient, FeedbackContextList, FeedbackContextRead} from '@dancingai/api/feedback';

/** @aiPurpose Borrow the two native Context reads. @aiUsage Pass the admitted FeedbackClient or the isolated Context Mock client without wrapping its operations. */
export type ContextClientPort = Pick<FeedbackClient, 'listContexts' | 'readContext'>;
/** @aiPurpose Fence Context observations by their source lifetime. @aiUsage A real ServiceAdmission is structurally compatible; Mock reset increments generation and the page must observe that generation. */
export type ContextSource = {readonly generation: number; readonly client: ContextClientPort; readonly namespace?: string};
export type ContextCatalogue = FeedbackContextList;
export type ContextReference = ContextCatalogue['items'][number];
export type ContextLane = FeedbackContextRead['lane'];
export type ContextReadResult = FeedbackContextRead;

/** @aiPurpose Carry optional initial UI disclosure without adding domain state. @aiUsage Preview query adapters may supply this once; production defaults are unchanged and subsequent search/pane/lane remain UI-owned. */
export type ContextBrowserInitialView = {lane?: ContextLane; search?: string; pane?: 'list' | 'detail'; imageOpen?: boolean};

/** @aiPurpose Carry only the catalogue's visible facts, selection and navigation intents. @aiUsage Undefined catalogue means not yet observed; empty items means an observed empty result; complete/unavailable stay attached to that result. */
export type ContextDirectoryProps = {
  catalogue?: ContextCatalogue;
  error?: string;
  refresh(): void;
  search: string;
  onSearch(value: string): void;
  resource?: string;
  rows: RefObject<HTMLDivElement | null>;
  hrefForResource(resourceAddress: string): string;
  onChoose(resourceAddress: string): void;
};

/** @aiPurpose Present one independently read native lane and its read state. @aiUsage Missing value means pending; error is a failed observation; unavailable/not-found remain native results. Refresh does not change saved material or grant Runtime access. */
export type ContextReadingViewProps = {
  lane: ContextLane;
  onLaneChange(lane: ContextLane): void;
  value?: ContextReadResult;
  error?: string;
  refresh(): void;
  presentation?: 'workspace' | 'rail';
  imageOpen?: boolean;
};

/** @aiPurpose Keep reader identity, explicit return and reading content separate from data acquisition. @aiUsage Return href exists only for an explicit feedback relation; a matching title is insufficient. */
export type ContextReaderViewProps = {
  resource?: string;
  selected?: ContextReference;
  catalogueReady: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  onDirectory(): void;
  returnFeedbackHref?: string;
  reading: ReactNode;
};

/** @aiPurpose Preserve persistent directory and reader slots across narrow-screen return. @aiUsage Pane is UI state; changing it does not clear selection, search or lane. */
export type ContextCatalogueLayoutProps = {pane: 'list' | 'detail'; directory: ReactNode; reader: ReactNode};
