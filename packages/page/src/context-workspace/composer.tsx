/** Keep the shared composer alive across explorer, selection and legacy task changes. */
import {useEffect, useRef, useState, type MutableRefObject, type Ref} from 'react';
import {type ContextComposer, type ContextComposerOptions, type ContextComposerPersistence} from '../feedback-ui/context-composer/index.js';
import {mountIdeasWorkspace, type IdeaPersistence} from '../feedback-ui/ideas/index.js';
import {createContextPersistence, createPageIdeaPersistence} from './persistence.js';
import {useToolPanelHeading} from '../v2/layouts/two-panel-layout.js';

/** An existing owner supplies data and its editor, never another panel composition. */
export interface FeedbackEditorBinding {
  readonly element: HTMLElement;
  composer(): ContextComposer | undefined;
  bindHeading(listener: (heading: HTMLElement | null) => void): () => void;
}

/** Geometry shared by owning and borrowed editor slots; no persistence or lifecycle effects. */
export const contextComposerLayoutStyles = `
.dv-feedback-composer,.dv-feedback-composer-mount,.dv-feedback-composer-mount>*,.dv-feedback-service-editor{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0}
.dv-feedback-composer,.dv-feedback-composer-mount,.dv-feedback-service-editor{overflow:hidden}
.dv-feedback-composer-mount>*{height:100%;min-height:0}
.dv-feedback-service-editor>[aria-label="反馈提交状态"]{flex:none;max-height:30%;overflow:auto}
`;

/** One visual surface for owner-held and borrowed editors. */
export function ContextComposerSurface({container}: {container: Ref<HTMLDivElement>}) {
  return <section className="dv-feedback-composer" aria-label="反馈草稿"><style>{contextComposerLayoutStyles}</style><div className="dv-feedback-composer-mount" ref={container}/></section>;
}

export function ContextComposerPanel({document, subject, presentation = "standard", active, composer, existing, retain, publishMaterials, submission, quickActions, localReferences, footer, persistenceKey, persistence: suppliedPersistence, ideas: suppliedIdeas, canSwitch, onMounted, onBrowse, onClose}: {
  presentation?: "standard" | "inline";
  document: Document; subject: boolean; active: boolean; composer: MutableRefObject<ContextComposer | null>;
  existing?: FeedbackEditorBinding;
  retain?: ContextComposerOptions["retain"];
  publishMaterials?: ContextComposerOptions["publishMaterials"];
  submission?: ContextComposerOptions["submission"];
  quickActions?: ContextComposerOptions['quickActions'];
  localReferences?: ContextComposerOptions['localReferences'];
  footer?: HTMLElement;
  persistenceKey?: string;
  persistence?: ContextComposerPersistence;
  ideas?: IdeaPersistence;
  canSwitch?: () => boolean;
  onMounted?(composer: ContextComposer | null): void;
  onBrowse(): void; onClose(): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const onHeading = useToolPanelHeading();
  const callbacks = useRef({onBrowse, onClose, submission, canSwitch, presentation, localReferences});
  callbacks.current = {onBrowse, onClose, submission, canSwitch, presentation, localReferences};
  const [persistence] = useState(() => suppliedPersistence ?? createContextPersistence(document, !subject, persistenceKey));
  const [ideas] = useState(() => suppliedIdeas ?? createPageIdeaPersistence(document, !subject, persistenceKey, !suppliedPersistence));
  useEffect(() => {
    if (existing) {
      const mounted = existing.composer();
      if (!mounted) throw Error('原反馈编辑器尚未就绪。');
      container.current!.append(existing.element);
      const releaseHeading = onHeading ? existing.bindHeading(onHeading) : undefined;
      composer.current = mounted; onMounted?.(mounted);
      return () => {releaseHeading?.(); existing.element.remove(); onMounted?.(null); if (composer.current === mounted) composer.current = null;};
    }
    const mounted = mountIdeasWorkspace({document, presentation: callbacks.current.presentation, container: container.current!, persistence, ideas, ...(onHeading ? {onHeading} : {}), canSwitch: () => callbacks.current.canSwitch?.() !== false, ...(footer ? {footer} : {}), ...(retain ? {retain} : {}),...(publishMaterials?{publishMaterials}:{}),
      ...(submission ? {submission: {...submission, label: submission.label ?? "提交反馈", submit: content => callbacks.current.submission!.submit(content), ...(submission.submitMany ? {submitMany: contents => callbacks.current.submission!.submitMany!(contents)} : {}), recover: content => callbacks.current.submission!.recover?.(content) ?? Promise.resolve({state: "unknown", message: "原请求恢复不可用。"})}} : {}),
      ...(quickActions ? {quickActions} : {}),
      ...(callbacks.current.localReferences ? {localReferences: () => callbacks.current.localReferences?.()} : {}),
      onBrowse: () => callbacks.current.onBrowse(),
      onClose: () => callbacks.current.onClose()});
    composer.current = mounted; onMounted?.(mounted);
    return () => {onMounted?.(null); mounted.dispose(); if (composer.current === mounted) composer.current = null;};
  }, [document, persistence, composer, existing, retain, publishMaterials, footer, onHeading]);
  useEffect(() => {composer.current?.setPresentation?.(presentation);}, [composer, presentation]);
  useEffect(() => {composer.current?.setQuickActions(quickActions);}, [composer, quickActions]);
  useEffect(() => {if (active) composer.current?.show();}, [active, composer]);
  return <ContextComposerSurface container={container}/>;
}
