export type { PageDesignContextOptions } from "./design-context/contracts.js";
import type { PageDesignContextOptions } from "./design-context/contracts.js";
import type { PageServiceFeedbackOptions } from "./service-feedback/contracts.js";
import { exposePageFeedbackClient } from "./service-feedback/console-client.js";
export type { PageServiceFeedbackOptions } from "./service-feedback/contracts.js";
import type { ContextComposerOptions } from "./feedback-ui/context-composer/index.js";
import type { PageEditorPresentation } from "./feedback-session/presentation.js";
import type { PageComponentPresentationHost } from "./v2/contracts.js";
export type { PageComponentPresentation, PageComponentPresentationHost } from "./v2/contracts.js";
export type { PageEditorPresentation } from "./feedback-session/presentation.js";
/** @aiPurpose Compose the optional page application over host-owned Runtime and directory feedback admission. */
import type { PageFileFeedbackOptions } from "./file-feedback/contracts.js";
export type { PageFileFeedbackOptions, PagePreparedSubmission } from "./file-feedback/contracts.js";
import { createInspectionPaths, inspectionWebSocketBasePath } from "@dancingai/inspection-contracts/protocol";
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import {bindModalSurface} from '@dancingai/ui/dom';
import { createPageV2Root } from "./v2/root.js";
import {
  createBrowserDevtoolsTransport,
  type DevtoolsWebSocketFactory,
  type DevtoolsAuthenticationOptions,
} from "@dancingai/api/inspection/transport";
import {
  createPageInspectionController,
  type PageInspectionController,
  type PageInspectionHostBridge,
  type PageInspectionNavigationIntent,
} from "./inspection-ui/control/index.js";

import {mountFrameWorkspace} from './frames/workspace.js';
import {installFramePage} from './frames/install.js';
import { origins } from "./frames/protocol.js";
import type { InspectionFrameOptions } from "./frames/protocol.js";
export type { InspectionFrameOptions } from "./frames/protocol.js";

const DEFAULT_SERVER_URL = "ws://localhost:5177/runtime";

/** @aiPurpose Supply explicit Page resources. @aiUsage The host owns session lifetime and current Document admission. */
export interface MountInspectionPageOptions {
  /** A subject has its own controller and scratch, and stays visible to page inspection. */
  readonly role?: 'tool' | 'subject';
  readonly dom?: import('./inspection-ui/presentation/foundation/dom-surface.js').PresentationDOM;
  readonly initialTask?: 'feedback' | 'runtime' | 'html' | 'css';
  /** Borrow a local Page's original editor presentation; does not replace its persistence/session. */
  readonly editorPresentation?: PageEditorPresentation;
  /** Read authored design through the canonical native model; no new Runtime or loader. */
  readonly designContext?: PageDesignContextOptions;
  /** Same-origin direct frame cooperation defaults on; both sides must explicitly allow other origins. */
  readonly frames?: false | InspectionFrameOptions;
  /** File-native feedback replaces v2 user submission/history; no RuntimeIssue is created. */
  readonly fileFeedback?: PageFileFeedbackOptions;
  readonly feedbackService?: PageServiceFeedbackOptions;
  /** Explicit retained-context service admission; absent by default, including subjects. */
  readonly contextRetention?: ContextComposerOptions["retain"];
  readonly serverUrl?: string;
  /** Exact Client endpoint from trusted project admission. Never rewritten or inferred from serverUrl. */
  readonly inspectionClientUrl?: string;
  /** Independent Client grant; Runtime authentication never supplies this authority. */
  readonly authentication?: DevtoolsAuthenticationOptions;
  /** Explicit local development only; authenticated hosts retain their own recovery policy. */
  readonly reconnectOnDisconnect?: boolean;
  /** Pure host-provided Agent reading recipe for one saved original Issue; never sends or changes it. */
  readonly formatIssueHandoff?: (issue: IssueRecord) => string;
  readonly document?: Document;
  readonly parent?: HTMLElement;
  readonly webSocketFactory?: DevtoolsWebSocketFactory;
  readonly requestTimeoutMs?: number;
  readonly restoreFocus?: HTMLElement | null;
  readonly className?: string;
  /** Client owns page-host closure and releases interaction before mount disposal. */
  readonly closeHost: () => void;
  /** Optional user-close presentation policy. Preserve this live mount when hiding it;
   * pagehide, admission withdrawal and explicit disposal keep their original cleanup. */
  readonly onClose?: () => void;
  /** Destinations must validate identity hints. Omit to hide external navigation controls. */
  readonly onNavigate?: (intent: PageInspectionNavigationIntent) => void;
}

/** @aiPurpose Expose the owned Page presentation lifetime. @aiUsage Dispose releases Page resources only; the host retains injected session ownership. */
export interface InspectionPageMount {
  readonly element: HTMLElement;
  readonly controller: PageInspectionController;
  /** Controller scoped to this mounted Document. */
  readonly activeController: PageInspectionController;
  readonly ready: Promise<void>;
  /** Expand the original task, preserving drafts and submission recovery. */
  open(): void;
  pick(): void;
  /** Hide and cancel owned reads/picking without clearing drafts or original unknown effects. */
  suspend(): void;
  dispose(): void;
}

/** @aiPurpose Compose a local Page host over a Client-owned bridge. @aiUsage Supply admitted resources explicitly; this mount never installs or disposes business Runtime. */
export function mountInspectionPage(
  bridge: PageInspectionHostBridge & PageComponentPresentationHost,
  options: MountInspectionPageOptions,
): InspectionPageMount {
  if (
    options.editorPresentation &&
    (options.fileFeedback ||
      options.feedbackService ||
      options.contextRetention)
  )
    throw new TypeError(
      "Borrowed editor presentation keeps its original save/retention owner and requires v2",
    );
  if (
    options.fileFeedback &&
    ("context" in options.fileFeedback || "prepareContext" in options.fileFeedback)
  )
    throw new TypeError(
      "File feedback context/prepareContext were removed; supply prepareSubmission",
    );
  const document = resolveDocument(options.document, options.parent);
  if (options.frames !== false) {
    origins(document.location.origin, options.frames?.allowedParentOrigins);
    origins(document.location.origin, options.frames?.allowedChildOrigins);
  }
  if (
    options.fileFeedback &&
    (options.fileFeedback.client.binding.rootId !== options.fileFeedback.root.rootId ||
      options.fileFeedback.client.binding.document?.url !== document.location.href)
  ) {
    throw new TypeError("File feedback must bind the displayed root and original page Document");
  }
  const parent = options.parent ?? document.body;
  if (!parent) throw new Error("Inspection page requires a mount parent");
  if (options.authentication && !options.inspectionClientUrl)
    throw new TypeError("Authenticated page requires an explicit inspectionClientUrl");
  const createTransport = () =>
    createBrowserDevtoolsTransport({
      ...(options.authentication ? { authentication: options.authentication } : {}),
      url: options.inspectionClientUrl ?? createInspectionPageClientUrl(options.serverUrl),
      ...(options.webSocketFactory === undefined
        ? {}
        : { webSocketFactory: options.webSocketFactory }),
      ...(options.requestTimeoutMs === undefined
        ? {}
        : { requestTimeoutMs: options.requestTimeoutMs }),
    });
  const transport = createTransport();
  const host = document.createElement("div");
  const presentation = document.createElement("div");
  host.append(presentation);
  host.className = ["dai-review-control-host", options.className].filter(Boolean).join(" ");
  if (options.role !== "subject") host.setAttribute("data-dancingai-review-control-host", "");
  const restoreFocus =
    options.restoreFocus === undefined
      ? focusableElement(document.activeElement)
      : options.restoreFocus;
  let controller: PageInspectionController | undefined;
  let control: ReturnType<typeof createPageV2Root> | undefined;
  let workspaceFrames: ReturnType<typeof mountFrameWorkspace> | undefined;
  let releaseFramePick: (() => void) | undefined;
  let releaseConsoleFeedback: (() => void) | undefined;
  let releaseModalSurface: (() => void) | undefined;
  try {
    parent.append(host);
    if (options.role !== 'subject') releaseModalSurface = bindModalSurface(host);
    controller = createPageInspectionController(bridge, transport, {
      ...(options.reconnectOnDisconnect && !options.authentication ? {reconnectOnDisconnect: true} : {}),
      ...(options.onNavigate === undefined ? {} : { onNavigate: options.onNavigate }),
    });
    let disposed = false;
    const remove = () => {
      if (disposed) return;
      try {
        options.closeHost();
      } finally {
        mount.dispose();
      }
    };
    const closePresentation = () => {
      if (disposed) return;
      if (options.onClose) options.onClose();
      else remove();
    };
    control = createPageV2Root(presentation, controller, bridge, transport, {
      document,
      role: options.role,
      dom: options.dom,
      initialTask: options.initialTask,
      initiallyOpen: options.role === "subject",
      restoreFocus,
      onRemove: closePresentation,
      ...(options.editorPresentation
        ? { editorPresentation: options.editorPresentation }
        : {}),
      ...(options.onNavigate ? { onNavigate: options.onNavigate } : {}),
      ...(options.formatIssueHandoff
        ? { formatIssueHandoff: options.formatIssueHandoff }
        : {}),
      ...(options.fileFeedback ? { fileFeedback: options.fileFeedback } : {}),
      ...(options.feedbackService ? { feedbackService: options.feedbackService } : {}),
      ...(options.contextRetention ? { contextRetention: options.contextRetention } : {}),
      ...(options.designContext
        ? {
            designContext: {
              ...options.designContext,
              resourceBaseUrl: options.designContext.resourceBaseUrl ?? document.baseURI,
            },
          }
        : {}),
    });
    const ownedController = controller;
    const mount: InspectionPageMount = {
      element: host,
      controller,
      get activeController() {
        return ownedController;
      },
      ready: controller.ready,
      pick() {if (!disposed && control && "pick" in control) {host.hidden = false; host.style.removeProperty('display'); control.pick();}},
      open() {
        if (!disposed) {
          host.hidden = false; host.style.removeProperty('display');
          control?.open();
        }
      },
      suspend() {
        if (disposed) return;
        if (control && "suspend" in control) control.suspend();
        else {
          ownedController.cancelRead();
          ownedController.cancelReview();
        }
        host.hidden = true; host.style.setProperty('display', 'none', 'important');
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        releaseConsoleFeedback?.();
        document.defaultView?.removeEventListener("pagehide", remove);
        try {
          releaseFramePick?.();
          workspaceFrames?.dispose();
          ownedController.dispose();
        } finally {
          try {
            control?.dispose();
          } finally {
            transport.dispose();
            releaseModalSurface?.();
            host.remove();
          }
        }
      },
    };
    if (options.role !== 'subject') {
      const signalPick = () => document.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:pick-state', {detail: {active:ownedController.getSnapshot().task === 'inspect-selecting',kind:'component'}}));
      releaseFramePick = ownedController.subscribe(signalPick);
    }
    if (options.role !== "subject") workspaceFrames = mountFrameWorkspace(document, {...mount,reveal(){host.hidden=false;host.style.removeProperty('display');host.dispatchEvent(new document.defaultView!.CustomEvent('dancingai:reveal'));}, scope: () => control && 'scope' in control ? control.scope() : null, htmlTarget(element){if(!control||!('htmlTarget' in control))throw Error('原HTML工作区不可用。');return control.htmlTarget(element);}, runtime: {bridge,createTransport}}, options.frames, child => installFramePage(child, options.frames && options.frames.serviceEndpoint ? {endpoint: options.frames.serviceEndpoint} : false, options.frames));
    if (options.feedbackService && options.role !== "subject")
      releaseConsoleFeedback = exposePageFeedbackClient(document, options.feedbackService);
    document.defaultView?.addEventListener("pagehide", remove, { once: true });
    return mount;
  } catch (error) {
    try {
      releaseConsoleFeedback?.();
      releaseFramePick?.();
      workspaceFrames?.dispose();
      control?.dispose();
      controller?.dispose();
    } finally {
      transport.dispose();
      releaseModalSurface?.();
      host.remove();
    }
    throw error;
  }
}

/** @aiPurpose Select the local Client sibling endpoint. @aiUsage Registered hosts must supply their admitted inspectionClientUrl directly. */
export function createInspectionPageClientUrl(serverUrl = DEFAULT_SERVER_URL): string {
  const url = new URL(serverUrl);
  if ((url.protocol !== "ws:" && url.protocol !== "wss:") || !url.host) {
    throw new TypeError("Inspection page serverUrl must use ws: or wss:");
  }
  const basePath = inspectionWebSocketBasePath(serverUrl, "runtime");
  url.pathname = createInspectionPaths(basePath).client;
  url.search = "";
  url.hash = "";
  return url.href;
}

function resolveDocument(
  explicit: Document | undefined,
  parent: HTMLElement | undefined,
): Document {
  const document = explicit ?? parent?.ownerDocument ?? globalThis.document;
  if (!document) throw new Error("Inspection page requires a Document");
  if (parent && parent.ownerDocument !== document) {
    throw new TypeError("Inspection page parent must belong to the selected Document");
  }
  return document;
}

function focusableElement(value: Element | null): HTMLElement | null {
  return value !== null && "focus" in value && typeof value.focus === "function"
    ? (value as HTMLElement)
    : null;
}
