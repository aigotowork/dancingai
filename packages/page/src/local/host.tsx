/** SDK capability adapter; all UI and interaction come from the original Runtime Workspace. */
import { createRef, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import {Surface} from "@dancingai/ui";
import { installStyles } from "@dancingai/ui/styles";
import { INSPECTION_EXPERIENCE_STYLES } from "../inspection-ui/presentation/experience/index.js";
import type { ContextComposer } from "../feedback-ui/context-composer/index.js";
import type { PageFeedbackSession } from "../feedback-session/adapter.js";
import { Workspace, type WorkspacePresentation } from "../v2/workspace.js";
import { twoPanelStyles } from "../v2/layouts/two-panel-layout.js";
import { lightweightStyles } from "../v2/lightweight/styles.js";
import { styles } from "../v2/styles.js";
import { localPageStyles } from "./styles.js";
import type { createPageHtmlScope } from "../context-workspace/html/scope.js";
import {LocalReactPanel} from './react-panel.js';
import {readInspectionPage} from '@icomment/sources/browser/context';
import {readFrameContext} from '../frames/context.js';
import type {BrowserReactDetail} from '@dancingai/inspection/react';
import type {FeedbackEditorBinding} from '../context-workspace/composer.js';
import type {FeedbackConnectionControls, FeedbackConnectionSnapshot} from '../service-feedback/connection.js';
import {addImageResource} from '../context-workspace/image-resource.js';
import {originalComponentEvidence} from '../service-feedback/source-positions.js';

interface LocalResources extends FeedbackConnectionControls {
  readonly editorBinding: FeedbackEditorBinding;
  feedback(): import('@dancingai/api/feedback').FeedbackClient | undefined;
  react: boolean;
  session: PageFeedbackSession;
  getComposer(): ContextComposer | undefined;
  ensureEditor(): ContextComposer;
  closeEditor(): boolean;
  provider: ReturnType<typeof createPageHtmlScope>["current"];
  getSnapshot(): FeedbackConnectionSnapshot & {managementUrl?: string | undefined; borrowed: boolean};
}
export function mountWorkspaceHost(document: Document, shadow: ShadowRoot, resources: LocalResources) {
  const container = document.createElement("div"), style = document.createElement("style");
  style.textContent = `${INSPECTION_EXPERIENCE_STYLES}\n${styles}\n${twoPanelStyles}\n${lightweightStyles}\n${localPageStyles}`;
  shadow.append(style, container);
  const lease = installStyles(shadow), presentation = createRef<WorkspacePresentation>();
  let resolve!: () => void, reject!: (reason: unknown) => void;
  const ready = new Promise<void>((done, failed) => { resolve = done; reject = failed; });
  function Page() {
    const state = useSyncExternalStore(resources.subscribe, resources.getSnapshot); const [provider, setProvider] = useState(resources.provider);
    refresh = () => setProvider(resources.provider());
    useLayoutEffect(resolve, []);
    return (
      <Surface density="compact" variant="studio">
        <div hidden={state.borrowed}>
          <Workspace
            feedbackSession={resources.session}
            options={{ document, restoreFocus: null, onRemove: () => presentation.current?.hide() }}
            fileFeedback={undefined}
            openRequest={0}
            saved={null}
            localReact={resources.react ? {render: options => <LocalReactPanel document={document} {...options} addImage={image => addImageResource(resources.session, image)} add={async (detail: BrowserReactDetail) => {
              const editor=resources.ensureEditor();await editor.ready;
              const value=JSON.stringify({page:{...readInspectionPage(document),frame:readFrameContext(document)},capturedAt:new Date().toISOString(),...detail},null,2);
              const bytes=new TextEncoder().encode(value);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
              const sourceEvidence = originalComponentEvidence(detail.component.source);
              if (!editor.addResource({...(detail.feedbackAnchor?{feedbackAnchor:detail.feedbackAnchor}:{}),...(sourceEvidence?{sourceEvidence}:{}),source:'file',name:`react-${detail.component.displayName}.json`,mediaType:'application/json',base64:btoa(binary),page:{...readInspectionPage(document),frame:readFrameContext(document)},capturedAt:new Date().toISOString(),gaps:detail.gaps})) throw Error('当前草稿无法添加材料。');
              await resources.session.show();
            }} />} : undefined}
            presentation={presentation}
            local={{ feedback: resources.feedback, feedbackSpace: state.connection.spaceId, ...(state.managementUrl ? { managementUrl: state.managementUrl } : {}), get editor() { return resources.getComposer(); }, ensureEditor: resources.ensureEditor, closeEditor: resources.closeEditor, provider, editorBinding: resources.editorBinding, connection: resources }}
          />
        </div>
      </Surface>
    );
  }
  let refresh = () => {};
  const root = createRoot(container, { onUncaughtError: reject });
  const reveal = () => { void ready.then(() => presentation.current?.reveal()); };
  shadow.host.addEventListener("dancingai:reveal", reveal);
  root.render(<Page />);
  return {
    ready,
    async open(library = false) { if (!presentation.current) await ready; await presentation.current?.open(library); },
    pick() {
      if (presentation.current) presentation.current.pick(); else void ready.then(() => presentation.current?.pick());
    },
    closeFeedback() { presentation.current?.closeFeedback(); },
    suspend() { presentation.current?.suspend(); },
    refreshProvider() { refresh(); },
    dispose() { shadow.host.removeEventListener("dancingai:reveal", reveal); resolve(); root.unmount(); lease.release(); style.remove(); container.remove(); },
  };
}
