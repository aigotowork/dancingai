"use client";
/** Standalone entry for apps that do not install the full Page workspace distribution. */
import type {ComponentType, ReactNode} from 'react';
import {DancingAI as Page} from './dancingai.js';

/** The portable mount exposes project connection and local inspection, with no host credential plumbing. */
export interface DancingAIProps {
  endpoint?: string;
  service?: false;
  frames?: false;
  /** Build identity used by private Source Map lookup for captured generated positions. */
  sourceBuild?: {projectId: string; buildId: string};
  onReady?(): void;
  onError?(error: unknown): void;
  renderError?(message: string): ReactNode;
}
export const DancingAI: ComponentType<DancingAIProps> = Page;
