/** @aiPurpose Capture source evidence at the inspected element and preserve it in a feedback draft. */
import {sourceEvidenceSchema, sourceBuildSchema, originalSourceLocationSchema, type SourceBuild, type SourceEvidence} from '@dancingai/api/feedback';
import {readElementContext, readElementFeedbackAnchor} from '@icomment/sources/browser/context';
import type {ContextCapture, ContextSnapshot} from '@dancingai/inspection-contracts/context';

const buildKey = Symbol.for('@dancingai/feedback-source-build/v1');
const positionKey = Symbol.for('@dancingai/feedback-element-position/v1');
const destinationKey = Symbol.for('@dancingai/feedback-source-destination/v1');
const componentLocation = originalSourceLocationSchema.strip();

/** @aiPurpose Associate the Page mount with its real deployed build. @aiUsage Own the returned cleanup for the lifetime of the mount. */
export function bindFeedbackSourceBuild(document: Document, build: SourceBuild | undefined, endpoint?: string) {
  const value = build && sourceBuildSchema.parse(build);
  if (value) {
    Reflect.set(document, buildKey, value);
    Reflect.set(document, destinationKey, endpoint);
  }
  return () => {
    if (value && Reflect.get(document, buildKey) === value) {
      Reflect.deleteProperty(document, buildKey);
      Reflect.deleteProperty(document, destinationKey);
    }
  };
}

/** @aiPurpose Read the deployed build declared by the owning Page mount. @aiUsage Capture it when sealing a new submission; recovery uses the original request. */
export function readFeedbackSourceBuild(document: Document): SourceBuild | undefined {
  return Reflect.get(document, buildKey) as SourceBuild | undefined;
}

export function readFeedbackSourceDestination(document: Document): string | undefined {
  return Reflect.get(document, destinationKey) as string | undefined;
}

/** @aiPurpose Mark a real application's DOM owner with optional precise source evidence. @aiUsage Pass new Error() at the business call site, or provide an original position; no browser-side map is needed. */
export function markFeedbackSource(element: Element, source: Pick<Error, 'stack'> | SourceEvidence): void {
  const build = readFeedbackSourceBuild(element.ownerDocument);
  const position = sourceEvidenceSchema.safeParse('kind' in source ? source : generatedPosition(source.stack, build));
  if (position.success) Reflect.set(element, positionKey, position.data);
  else Reflect.deleteProperty(element, positionKey);
}

function generatedPosition(stack: string | undefined, build: SourceBuild | undefined) {
  for (const frame of stack?.split('\n').slice(0, 12) ?? []) {
    const match = frame.match(/(https?:\/\/[^\s()]+):(\d+):(\d+)\)?\s*$/);
    if (!match) continue;
    try {
      const script = new URL(match[1]!);
      script.hash = '';
      return {kind: 'generated', script: script.href, line: Number(match[2]), column: Number(match[3]) - 1, ...(build ? {build} : {})};
    } catch {return;}
  }
}

/** @aiPurpose Preserve normal component SourceLocation evidence without consulting the source file provider. @aiUsage Use on a captured snapshot. */
export function componentSourceEvidence(snapshot: ContextSnapshot): SourceEvidence | undefined {
  if (snapshot.kind === 'component') return originalComponentEvidence(snapshot.component.source);
}

/** @aiPurpose Retain a known component position without a filesystem or map read. @aiUsage Use with a captured component's supplied source. */
export function originalComponentEvidence(value: unknown): SourceEvidence | undefined {
  const source = componentLocation.safeParse(value);
  return source.success ? {kind: 'original', basis: 'component', location: source.data} : undefined;
}

/** Capture the selected element's build-time JSX coordinate before leaving the live DOM. */
export function readFeedbackElementContext(...args: Parameters<typeof readElementContext>) {
  const snapshot = readElementContext(...args);
  const [element] = args;
  const marked = markedSourceEvidence(element);
  if (marked) return {...snapshot, feedbackSource: marked};
  const attribute = element.closest('[data-dancingai-source]')?.getAttribute('data-dancingai-source');
  if (!attribute) return snapshot;
  try {
    const position = originalSourceLocationSchema.safeParse(JSON.parse(attribute));
    if (position.success) return {...snapshot, feedbackSource: {kind: 'original', basis: 'application', location: position.data} as const};
  } catch {/* An authored attribute may be malformed. */}
  return snapshot;
}

/** @aiPurpose Look up a marked DOM owner at capture time. @aiUsage Use only on a verified anchor in the current document, before retaining the evidence. */
export function anchoredSourceEvidence(document: Document, anchor: ContextSnapshot['feedbackAnchor']): SourceEvidence | undefined {
  if (!anchor || anchor.pageUrl !== document.URL) return Reflect.has(document, buildKey) ? {kind: 'unavailable'} : undefined;
  const element = document.getElementById(anchor.domId);
  if (!element || !readElementFeedbackAnchor(element, document)) return;
  return markedSourceEvidence(element) ?? (readFeedbackSourceBuild(document) ? {kind: 'unavailable'} : undefined);
}

function markedSourceEvidence(element: Element): SourceEvidence | undefined {
  const position = sourceEvidenceSchema.safeParse(Reflect.get(element, positionKey));
  if (!position.success) return;
  const build = readFeedbackSourceBuild(element.ownerDocument);
  return position.data.kind === 'generated' && !position.data.build && build ? {...position.data, build} : position.data;
}

/** @aiPurpose Freeze the page's source evidence with a selected HTML capture. @aiUsage Call when adding to the draft, before any transmission or editor recovery. */
export function withFeedbackSource(document: Document, capture: ContextCapture): ContextCapture {
  if (capture.snapshot.kind !== 'element' || capture.snapshot.feedbackSource) return capture;
  const feedbackSource = anchoredSourceEvidence(document, capture.snapshot.feedbackAnchor);
  return feedbackSource ? {...capture, snapshot: {...capture.snapshot, feedbackSource}} : capture;
}

/** @aiPurpose Read only previously retained source evidence from a draft. @aiUsage Does not consult the current DOM, which may have been rebuilt. */
export function snapshotSourceEvidence(snapshot: ContextSnapshot): SourceEvidence | undefined {
  const retained = sourceEvidenceSchema.safeParse(snapshot.feedbackSource);
  return componentSourceEvidence(snapshot) ?? (retained.success ? retained.data
    : snapshot.kind === 'element' || snapshot.kind === 'component' ? {kind: 'unavailable'} : undefined);
}
