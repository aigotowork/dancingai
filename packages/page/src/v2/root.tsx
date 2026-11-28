import {identifyPageHost, PageIds, pageIds} from '../automation.js';
/** @aiPurpose Own scoped v2 rendering and subscriptions for the ordinary tool or explicit inspectable subject. */
import { createRoot } from "react-dom/client";
import { createRef } from 'react';
import { INSPECTION_LAYERS } from "@dancingai/inspection/overlay";
import { Surface } from "@dancingai/ui";
import { createPresentationRoot } from "../inspection-ui/presentation/foundation/dom-surface.js";
import { INSPECTION_EXPERIENCE_STYLES } from "../inspection-ui/presentation/experience/index.js";
import { createPageControlSnapshotAdapter } from "../inspection-ui/presentation/index.js";
import type { PageInspectionController, PageInspectionHostBridge, PageInspectionTransport } from "../inspection-ui/control/index.js";
import type { PageV2RootOptions } from "./contracts.js";
import { createPageSession } from "./session.js";
import { readDraft } from "./preferences.js";
import { InspectionPanel } from "../context-workspace/inspection-panel.js";
import { createPageHtmlScope } from "../context-workspace/html/scope.js";
import { Workspace, type WorkspacePresentation } from "./workspace.js";
import { createPageFileFeedbackController } from "../file-feedback/controller.js";
import { createPageFeedbackSession } from "../feedback-session/adapter.js";
import { twoPanelStyles } from "./layouts/two-panel-layout.js";
import { lightweightStyles } from "./lightweight/styles.js";
import { styles } from "./styles.js";
const liveStyles = new Map<HTMLStyleElement, {subject: boolean; css(text: string): string}>();
let currentStyles = styles;
const styleText = (subject: boolean) => `${INSPECTION_EXPERIENCE_STYLES}\n${currentStyles}\n${twoPanelStyles}\n${lightweightStyles}${subject ? subjectStyles : ''}`;
interface StyleHot { accept(path: string, callback: (module: { styles: string } | undefined) => void): void; }
const hot = (import.meta as ImportMeta & {readonly hot?: StyleHot}).hot;
if (hot)
  hot.accept('./styles.js', (next) => {
    if (!next) return;
    currentStyles = next.styles;
    for (const [element, surface] of liveStyles) element.textContent = surface.css(styleText(surface.subject));
  });
/** @aiPurpose Mount one scoped page experience. @aiUsage Borrow the original controller/transport; dispose releases only this root, adapters and style lease. */
export function createPageV2Root(host: HTMLElement, controller: PageInspectionController, bridge: PageInspectionHostBridge, transport: PageInspectionTransport, options: PageV2RootOptions) {
  const document = options.document, subject = options.role === "subject", saved = subject ? null : readDraft(document);
  if (saved) controller.restoreDraft(saved);
  const adapter = createPageControlSnapshotAdapter(controller), session = createPageSession(bridge, transport); const surface = createPresentationRoot(host, options.dom), style = document.createElement("style"), container = document.createElement("div");
  if (subject) { host.setAttribute("data-inspection-page-subject", ""); host.style.cssText = "display:block;position:relative;isolation:isolate;contain:layout paint;container-type:size;overflow:auto;max-width:100%;height:100%;min-height:480px"; } else {
    host.setAttribute("data-dancingai-page-tools", "v2");
    host.setAttribute("data-dai-react-page-control-host", "");
    host.style.cssText = `all:initial;position:fixed;inset:0;z-index:${INSPECTION_LAYERS.tools};pointer-events:none`;
  }
  identifyPageHost(host, subject ? "inspection-subject" : "page-tools");
  const ids = pageIds(host.getAttribute("data-dai-dom-surface") ?? undefined);
  container.setAttribute("data-dai-surface", "page-control");
  style.textContent = surface.css(styleText(subject));
  liveStyles.set(style, {subject, css: surface.css});
  surface.root.append(style, container);
  const feedbackSession = createPageFeedbackSession(document, subject);
  let disposed = false, openRequest = 0, revealRequest = 0;
  const presentation = createRef<WorkspacePresentation>(); const fileFeedback = options.fileFeedback ? createPageFileFeedbackController(options.fileFeedback, document, controller) : undefined; const root = createRoot(container);
  const htmlScope = createPageHtmlScope(document, provider => {if (!disposed) render(provider);}, subject ? host : undefined);
  const render = (htmlProvider = htmlScope.current()): void =>
    root.render(
      <PageIds.Provider value={ids}><Surface density="compact" variant="studio">
        <Workspace
          renderRuntimePanel={(props) => (
            <InspectionPanel
              ref={props.picker}
              controller={controller}
              adapter={adapter}
              scope={session.getSnapshot().scope}
              document={document}
              open={props.open}
              compact={props.compact}
              active={props.active}
              onBeforePick={props.onBeforePick}
              {...props.actions}
              onComponentStructure={props.onComponentStructure}
              {...(options.designContext ? { designContext: options.designContext } : {})}
            />
          )}
          presentation={presentation}
          feedbackSession={feedbackSession}
          host={host}
          hostHtmlProvider={htmlProvider}
          adapter={adapter}
          session={session}
          controller={controller}
          options={options}
          fileFeedback={fileFeedback}
          openRequest={openRequest}
          revealRequest={revealRequest}
          saved={saved}
        />
      </Surface></PageIds.Provider>,
    );
  const reveal = () => { if (!disposed) { revealRequest++; render(); } };
  host.addEventListener("dancingai:reveal", reveal);
  render();
  return {
    open() { if (!disposed) { openRequest++; render(); } },
    scope() {return session.getSnapshot().scope;},
    htmlTarget(element: Element) {if(disposed||!presentation.current)throw Error('原HTML工作区已结束。');return presentation.current.htmlTarget(element);},
    pick() { if (!disposed) presentation.current?.pick(); },
    suspend() { if (!disposed) presentation.current?.suspend(); },
    dispose() { if (disposed) return; disposed = true; host.removeEventListener("dancingai:reveal", reveal); feedbackSession.dispose(); fileFeedback?.dispose(); root.unmount(); htmlScope.dispose(); surface.release(); adapter.dispose(); session.dispose(); container.remove(); liveStyles.delete(style); style.remove(); options.restoreFocus?.focus({ preventScroll: true }); },
  };
}

// Shadow-scoped containment changes only the subject's placement, not its tasks.
const subjectStyles = `
.dv-shell{position:relative;margin:var(--hui-space-medium)}
.dv-shell.dv-expanded,.dv-shell.dv-collapsed{top:auto!important;bottom:auto!important;left:auto!important;right:auto!important;max-width:calc(100% - var(--hui-space-section))}
.dv-shell.dv-expanded{width:var(--dv-shell-width);height:calc(100cqh - var(--hui-space-section));max-height:none}
.dv-shell .dv-toolbar .dv-drag{display:none}
.dv-shell .dv-resize{display:none!important}
@container(max-width:400px){
  .dv-toolbar button>span:not(.dv-dot){display:none}
  .dv-toolbar .dv-brand strong{display:none}
  .dv-task-nav{padding:var(--hui-space-tight) var(--dv-task-nav-narrow-inset) 0}
  .dv-task-nav button{font-size:var(--hui-font-caption)}
  .dv-task-nav button svg{display:none}
  .dv-object-actions .hui-button:not(.dv-icon){flex-basis:calc(50% - var(--hui-space-tight))}
}
`;
