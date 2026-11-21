/** @aiPurpose Exposes the Browser no-SDK text/element adapter and its explicitly owned document session. */
import type { SourceAdapter, SourceCaptureRequest, SourceDescriptor, SourceResult } from '../../src/index.js';
import { createBrowserSession, type BrowserSelection as DomSelection, type BrowserSession, type BrowserSessionOptions } from './session.js';
import { captureBrowserSample } from './capture.js';
import { captureBrowserScreenshot, type ScreenshotFacts, type ScreenshotHost, type ScreenshotSelection } from './screenshots.js';
import { createBrowserNavigation, type BrowserNavigation, type BrowserNavigationOptions } from './resolve.js';
import { BROWSER_IDENTITY_POLICY, readBrowserWebIdentity, enhanceBrowserCapture } from './web-identity.js';

/** @aiPurpose Accepts explicit DOM or viewport selections. @aiUsage Screenshot selections require a permitted ScreenshotHost supplied by the actual extension. */
export type BrowserSelection = DomSelection | ScreenshotSelection;

/** @aiPurpose Supplies actual adapter artifact metadata and explicit page permission. @aiUsage Pass the extension manifest version or the published adapter artifact's version, never the SDK/profile version. */
export type BrowserSourceOptions = BrowserSessionOptions & BrowserNavigationOptions & { readonly artifact: { readonly version: string }; readonly screenshotHost?: ScreenshotHost };

/** @aiPurpose Combines capture with explicitly associated current navigation and frozen history. @aiUsage Dispose when closing review; page descriptors provide optional hints and never project authority. */
export type BrowserSource = SourceAdapter<BrowserSelection> & {
  readonly session: BrowserSession;
  readonly navigation: BrowserNavigation;
  readonly captureScreenshot: (request: SourceCaptureRequest<ScreenshotSelection>) => Promise<SourceResult<ScreenshotFacts>>;
  readonly dispose: () => void;
};

/** @aiPurpose Describes the actual Browser adapter without creating a DOM session. @aiUsage Workers use this same descriptor as capture; supply the real artifact version and whether a screenshot host is installed. */
export function describeBrowserSource(artifact: { readonly version: string }, screenshots = false, referenceImages = false): SourceDescriptor {
  if (!artifact.version.trim()) throw new TypeError('Actual adapter artifact version is required.');
  return {
    profile: {
      sourceType: 'browser', version: '1', targetKinds: screenshots ? ['text', 'element', 'region'] : ['text', 'element'],
      selectorTypes: ['dom', 'text-quote', 'rect', 'custom'], evidenceKinds: referenceImages ? ['inline-text', 'blob', 'structured'] : screenshots ? ['inline-text', 'blob'] : ['inline-text'], canResolve: true, canCaptureFullRevision: false,
    },
    sourceVersion: artifact.version, sdkContractVersion: '1.1',
    operations: {
      capture: { status: 'conditional', description: 'Explicit permitted top-document HTTP(S) DOM capture; viewport/region PNG requires a screenshot host. Bounded, temporary evidence only.' },
      resolve: { status: 'conditional', description: 'Complete bounded current DOM candidates require an explicit source/resource/session association; no persisted acquisition.' },
      open: { status: 'conditional', description: 'Explicit retained observed/canonical candidates recheck actual host lifetime; historical content must already be supplied.' },
    },
  };
}

/** @aiPurpose Creates a project-free browser capture adapter for one permitted document. @aiUsage Explicitly select top-document text or an element; returned facts are frozen and never saved implicitly. */
export function createBrowserSource(options: BrowserSourceOptions): BrowserSource {
  if (!options.artifact.version.trim()) throw new TypeError('Actual adapter artifact version is required.');
  const domSession = createBrowserSession(options);
  const navigation = createBrowserNavigation(options);
  let visualController: AbortController | undefined, disposed = false;
  const cancel = () => { visualController?.abort(); domSession.cancel(); navigation.cancel(); };
  const dispose = () => { disposed = true; cancel(); domSession.dispose(); navigation.dispose(); };
  const session: BrowserSession = { ...domSession, cancel, dispose, begin: (...args) => { visualController?.abort(); return domSession.begin(...args); } };
  const descriptor = describeBrowserSource(options.artifact, !!options.screenshotHost);
  async function captureScreenshot(request: SourceCaptureRequest<ScreenshotSelection>): Promise<SourceResult<ScreenshotFacts>> {
    cancel(); visualController = new AbortController();
    const controller = visualController;
    const abort = () => controller.abort();
    request.signal?.addEventListener('abort', abort, { once: true });
    if (request.signal?.aborted || disposed) controller.abort();
    try { return await captureBrowserScreenshot(options, descriptor, options.screenshotHost, request.selection, request.policy, controller.signal); }
    finally { request.signal?.removeEventListener('abort', abort); }
  }
  return {
    session, navigation, captureScreenshot, dispose: session.dispose,
    profile: async () => structuredClone(descriptor),
    async capture(request) {
      if (request.selection.kind === 'viewport' || request.selection.kind === 'region') {
        return captureScreenshot({ ...request, selection: request.selection });
      }
      visualController?.abort();
      let ticket: ReturnType<BrowserSession['begin']> | undefined;
      try {
        const policy = { ...request.policy };
        ticket = session.begin(request.selection, policy.maxCaptureBytes, request.signal);
        if (!ticket.ok) return ticket;
        const node = request.selection.kind === 'element' ? request.selection.element : request.selection.range.commonAncestorContainer;
        const element = node.nodeType === 1 ? node as Element : node.parentElement!;
        const identity = readBrowserWebIdentity(options.document, { policy: options.identityPolicy ?? BROWSER_IDENTITY_POLICY, isCurrent: () => !disposed && options.isPagePermitted() }, [element]);
        // Yield once after synchronous freezing so cancellation/context changes cannot publish stale facts.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const stale = ticket.value.validate();
        if (stale) return { ok: false, error: stale };
        const captured = captureBrowserSample(ticket.value.sample, descriptor, policy);
        return captured.ok ? enhanceBrowserCapture(captured.value, identity, element, policy.maxCaptureBytes) : captured;
      } catch {
        return { ok: false, error: { code: 'invalid-input', message: 'The selection or capture policy could not be sampled safely.' } };
      } finally {
        if (ticket?.ok) ticket.value.validate();
      }
    },
    resolve: navigation.resolve,
    open: navigation.open,
  };
}

/** @aiPurpose Exposes local host input and session lifecycle contracts. @aiUsage DOM handles stay within the Browser host and are not serializable capture facts. */
export type { BrowserSession, BrowserSessionOptions } from './session.js';

/** @aiPurpose Exposes local screenshot input and measured geometry. @aiUsage Consume through the Browser public subpath, without shared SDK mutation. */
export type { ScreenshotSelection, ScreenshotHost, ScreenshotFacts } from './screenshots.js';
export { screenshotTransform, imageOverlay } from './coordinates.js';
export type { ViewportRect, ScreenshotGeometry, ScreenshotTransform } from './coordinates.js';

/** @aiPurpose Exposes bounded navigation and frozen presentation through the Browser public package. @aiUsage Supply explicit associations and authorized history; release local resources when closing the review. */
export { createBrowserNavigation } from './resolve.js';
export type { BrowserNavigation, BrowserNavigationOptions, BrowserAssociation } from './resolve.js';
export { createBrowserHistory } from './history.js';
export type { BrowserHistory, BrowserHistoryInput, BrowserHistoryView } from './history.js';
export { readBrowserWebIdentity, BROWSER_IDENTITY_POLICY } from './web-identity.js';
export type { BrowserIdentityRead, BrowserIdentityOptions } from './web-identity.js';
/** @aiPurpose Exposes the required trusted project composition seam. @aiUsage Product supplies these ports structurally; Sources never imports Product. */
export type { BrowserProjectTarget, BrowserProjectProfile, BrowserProjectActionOperation, BrowserSourceRegistrationInput, BrowserProjectActionInput, BrowserProjectActionIntent, BrowserProjectActionOutcome, BrowserProjectAction, BrowserProjectActions, BrowserProjectSession, BrowserProjectHostPort } from './project-contract.js';

/** @aiPurpose Exposes exact persisted Browser history through the accepted injected session. @aiUsage Read a complete FrozenAnnotation basis; current-page navigation remains an independent explicit action. */
export { createBrowserProjectHistory } from './project-history.js';
export type { BrowserProjectHistory, BrowserProjectHistoryOptions, BrowserProjectHistorySnapshot, BrowserProjectHistorySlot } from './project-history.js';

export { selectViewportRegion } from './regions.js';
export { combineBrowserCaptureScreenshot } from './capture-screenshot.js';
/** Page CSS observations and explicit temporary previews, shared by HTML and supplied Runtime Elements. */
export {CSS_LIMITS, CSS_PROPERTY_GROUPS, readPageCssTokens, readElementCss, formatCssObservation, formatCssPropertyDetails, createCssOverrideLease, compactCssProperties, createCssThemeLease} from './styles/index.js';
export type {BrowserCssOptions, CssLimits, CssGap, CssDeclaration, CssPageToken, CssPageTokens, CssStyleGroup, CssPropertyValue, CssElementStyles, CssOverride, CssOverrideResult, CssOverrideLease, CssThemeSetting, CssThemeLease} from './styles/index.js';
