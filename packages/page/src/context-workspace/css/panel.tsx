import {identify, selectorKey, usePageIds} from '../../automation.js';
import {useToolPanelSubject} from '../../v2/layouts/studio-layout.js';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';
import {cssObservationResource} from './resource.js';
import {cssPromptText} from '../../feedback-ui/context-composer/inspection-summary.js';
import {isFrameHtml} from '../../frames/html-provider.js';
import {frameCssPreview,readFramePageCss} from '../../frames/css.js';
import type {CssWorkspacePreview,CssWorkspaceThemePreview} from '@dancingai/inspection/overlay';
/** @aiPurpose Bind one Page CSS surface to original Document and selected-object lifetimes. */
import {useEffect,useRef,useState} from 'react';
import {Layers} from 'lucide-react';
import type {ContextCapture,ContextVisualRole} from '@dancingai/inspection-contracts/context';
import {StudioImageDialog} from '../studio-image-dialog.js';
import {createBrowserCssWorkspace, type BrowserCssWorkspace, type CssWorkspaceTarget} from '@dancingai/inspection/overlay';
import {createCssOverrideLease, createCssThemeLease, readPageCssTokens} from '@icomment/sources/browser';
import type {HtmlInspectionProvider} from '@icomment/sources/browser/context';
import {isHtmlTool} from '../html/provider.js';
import {readPageCss} from './observations.js';

/** @aiPurpose Reuse the shared supplied-data CSS workspace. @aiUsage Closing unmounts preview; target replacement restores the previous owned changes. */
export interface CssPanelProps {
  document: Document;
  provider: HtmlInspectionProvider;
  open: boolean;
  compact?: boolean;
  target: CssWorkspaceTarget | undefined;
  activation?: number;
  captureImage?(role:ContextVisualRole,signal:AbortSignal):Promise<ContextCapture>;
  pickHtml?(): void;
  pickRuntime?(): void;
  /** Original feedback material chain; true means accepted into the local draft. */
  onAddResource?(resource: PromptResourceInput): Promise<boolean>;
}
export function CssPanel({document, provider, open, compact = false, target, activation = 0, pickHtml, pickRuntime, onAddResource,captureImage}: CssPanelProps) {
  const reportSubject=useToolPanelSubject();useEffect(()=>{if(open)reportSubject?.(target?.label??document.title);},[open,target?.label,document,reportSubject]);
  const ids = usePageIds();
  const container = useRef<HTMLDivElement>(null), workspace = useRef<BrowserCssWorkspace | undefined>(undefined);
  const pickers = useRef({pickHtml, pickRuntime}); pickers.current = {pickHtml, pickRuntime};
  const addResource = useRef(onAddResource); addResource.current = onAddResource;
  const activated = useRef(activation),capture = useRef(captureImage);capture.current=captureImage;
  const [imageOpen,setImageOpen]=useState(false);
  useEffect(()=>setImageOpen(false),[target?.key,open]);
  useEffect(() => {
    if (!open || !container.current) return;
    const options = {document, isPagePermitted: provider.isCurrent, isToolUiTarget: isHtmlTool};
    const block = createBrowserCssWorkspace({identify: (element, name, ...keys) => identify(element, ids(keys.length ? `css-${name}-${selectorKey(JSON.stringify(keys))}` : `css-${name}`)),container: container.current, isCurrent: provider.isCurrent,
      ...(pickHtml ? {pickHtml: () => pickers.current.pickHtml?.()} : {}),
      ...(pickRuntime ? {pickRuntime: () => pickers.current.pickRuntime?.()} : {}),
      ...(onAddResource ? {addContext: async (observation: import('@dancingai/inspection/overlay').CssWorkspaceObservation) => {if (!provider.isCurrent()) return false; return addResource.current?.(cssObservationResource(document, observation)) ?? false;}} : {}),
      ...(captureImage&&onAddResource?{screenshot:()=>setImageOpen(true)}:{}),
      readPage: () => isFrameHtml(provider)?readFramePageCss(provider.frameTarget):readPageCss(options), createPagePreview: () => isFrameHtml(provider)?frameCssPreview(provider.frameTarget,'preview') as CssWorkspacePreview:createCssOverrideLease(document.documentElement, options),
      createPageThemePreview: () => isFrameHtml(provider)?frameCssPreview(provider.frameTarget,'theme') as CssWorkspaceThemePreview:createCssThemeLease(readPageCssTokens(options).themes, options),
      copyText: text => {if (!provider.isCurrent()) return Promise.reject(new Error('原页面已结束。')); return document.defaultView!.navigator.clipboard.writeText(cssPromptText(text));}});
    workspace.current = block;
    const hide = () => block.dispose(); document.defaultView!.addEventListener('pagehide', hide, {once: true});
    return () => {document.defaultView!.removeEventListener('pagehide', hide); block.dispose(); if (workspace.current === block) workspace.current = undefined;};
  }, [document, provider, open, ids, !!onAddResource,!!captureImage]);
  useEffect(() => {workspace.current?.setPickers({...(pickHtml ? {pickHtml} : {}), ...(pickRuntime ? {pickRuntime} : {})});}, [open, pickHtml, pickRuntime]);
  useEffect(() => {
    workspace.current?.setTarget(target, {activate: activation !== activated.current});
    activated.current = activation;
  }, [target, open, activation, !!onAddResource]);
  useEffect(() => {workspace.current?.setCompact(compact);}, [compact, open, !!onAddResource]);
  return <><div {...ids('css-subject')} className="dv-studio-subject subject-heading" data-ui-block="selected-subject"><Layers/><strong title={target?.label??document.title}>{target?.label??document.title}</strong></div><div {...ids('css-content')} ref={container} className="dv-css-workspace"/>{captureImage&&onAddResource&&<StudioImageDialog document={document} open={imageOpen} onOpenChange={setImageOpen} subjectKey={target?.key??provider.scopeId} capture={(role,signal)=>capture.current!(role,signal)} add={onAddResource}/>}</>;
}
