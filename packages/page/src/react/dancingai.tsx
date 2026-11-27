"use client";
/** @aiPurpose Expose service-backed Runtime or browser-local feedback as one SSR-safe React component. */
import {useEffect, useRef, useState,type ReactNode} from 'react';
import {Notice} from '@dancingai/ui';
import {mount as mountBrowserPage, type BrowserDancingAIMount, type BrowserDancingAIOptions} from '../browser/index.js';

/** @aiPurpose Configure feedback without exposing host assembly. @aiUsage Prefer installed plugin Runtime, otherwise observe locally; an explicit endpoint enables local service feedback. onReady means workspace readiness, not a storage guarantee. */
export interface DancingAIProps {
  /** Keep inspection and ideas entirely local; no plugin or service is required. */
  service?: false;
  endpoint?: string;
  feedbackToken?: string;
  feedbackAccountSession?: BrowserDancingAIOptions['feedbackAccountSession'];
  sourceBuild?: BrowserDancingAIOptions['sourceBuild'];
  frames?: false | import('../frames/protocol.js').InspectionFrameOptions;
  /** Customize failure presentation, e.g. return null when onError reports through host toasts. */
  renderError?(message:string):ReactNode;
  onReady?(): void;
  onError?(error: unknown): void;
}

/** @aiPurpose Lease React/HTML inspection for the mounted Document, preserving tools across SPA navigation. @aiUsage Works without a plugin; dancingAI() adds source identities and full Runtime. */
export function DancingAI({endpoint, feedbackToken, feedbackAccountSession, service, frames, sourceBuild, onReady, onError, renderError}: DancingAIProps) {
  const callbacks = useRef({onReady, onError}); callbacks.current = {onReady, onError};
  const [error, setError] = useState('');
  const projectId = sourceBuild?.projectId, buildId = sourceBuild?.buildId;
  useEffect(() => {
    let active = true, mount: BrowserDancingAIMount | undefined;
    setError('');
    const failed = (cause: unknown) => {if (active) {mount?.dispose(); setError(cause instanceof Error ? cause.message : String(cause)); callbacks.current.onError?.(cause);}};
    // Let the previous local owner's final lease finish before replacing its resources.
    queueMicrotask(()=>{
      if(!active)return;
      try {
        if (service === false && endpoint) throw Error('纯浏览器模式不能同时配置 endpoint。');
        const instrumented=Reflect.get(window,Symbol.for('@dancingai/component-runtime/v1'));
        mount = mountBrowserPage({endpoint, ...(feedbackToken ? {feedbackToken} : {}), feedbackAccountSession, frames, ...(projectId !== undefined && buildId !== undefined ? {sourceBuild: {projectId, buildId}} : {}),
          ...((service === false || !endpoint && !instrumented) ? {service: false} : {})});
        void mount.ready.then(() => {if (active) callbacks.current.onReady?.();}, failed);
      } catch (cause) {failed(cause);}
    });
    return () => {active = false; mount?.dispose();};
  }, [endpoint, feedbackToken, feedbackAccountSession, service, frames, projectId, buildId]);
  return error ? renderError ? renderError(error) : <Notice role="alert" title="DancingAI 接入失败" tone="warning">{error}</Notice> : null;
}
// This component is a tool owner, not an application inspection target.
Object.defineProperty(DancingAI,Symbol.for('@dancingai/tool-component/v1'),{value:true});
