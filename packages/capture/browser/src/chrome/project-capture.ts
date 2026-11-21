/** @aiPurpose Performs bounded permitted-document capture and explicit navigation without project authority. */
import { createBrowserSource } from '../index.js';
import type { CaptureFacts, CapturedAttachment, SourceResolution } from '../../../src/index.js';
import type { BrowserAssociation, BrowserNavigation } from '../resolve.js';
import { createBrowserNavigation } from '../resolve.js';
import type { Revision, Target } from '@dancingai/feedback/history-model';
import type { ScreenshotHost, ScreenshotSelection } from '../screenshots.js';

const acquiredByteLimit = 8 * 1024 * 1024;
const captureMetadataLimit = 1024 * 1024;

function validateProjectCaptureBudget(facts: CaptureFacts): void {
  const acquiredBytes = facts.attachments.reduce((total, attachment) => total + attachment.bytes.byteLength, 0);
  if (acquiredBytes > acquiredByteLimit) throw new Error('Acquired evidence exceeds the full 8 MiB boundary; bytes were not truncated.');
  const metadata = { ...facts, attachments: facts.attachments.map(({ evidenceKey, manifest }) => ({ evidenceKey, manifest })) };
  if (new TextEncoder().encode(JSON.stringify(metadata)).byteLength > captureMetadataLimit) throw new Error('Capture metadata exceeds the finite 1 MiB boundary.');
}

/** @aiPurpose Encodes only the known acquired attachment fields for Chrome's JSON messaging. @aiUsage Preserve each exact byte and manifest; never substitute object URLs or guess binary-shaped objects. */
export type BrowserAttachmentWire = Omit<CapturedAttachment, 'bytes'> & { readonly base64: string };

/** @aiPurpose Provides the finite JSON representation of one permitted capture. @aiUsage This remains untrusted source data until worker admission and trusted-origin approval. */
export type BrowserCaptureWire = Omit<CaptureFacts, 'attachments'> & { readonly attachments: ReadonlyArray<BrowserAttachmentWire> };

/** @aiPurpose Converts exact acquired bytes to explicit bounded JSON fields. @aiUsage The same attachment codec serves trusted historical display without truncation. */
export function browserAttachmentToWire(attachment: CapturedAttachment): BrowserAttachmentWire {
  if (attachment.bytes.byteLength > 8 * 1024 * 1024) throw new Error('Attachment exceeds the full 8 MiB boundary.');
  let text = '';
  for (let offset = 0; offset < attachment.bytes.length; offset += 16384) text += String.fromCharCode(...attachment.bytes.subarray(offset, offset + 16384));
  return { evidenceKey: attachment.evidenceKey, manifest: structuredClone(attachment.manifest), base64: btoa(text) };
}

/** @aiPurpose Restores only explicit attachment byte fields under the selected finite budget. @aiUsage Receipt and capture validators separately verify manifests and provenance. */
export function browserAttachmentFromWire(attachment: BrowserAttachmentWire): CapturedAttachment {
  if (typeof attachment.base64 !== 'string' || attachment.base64.length > 4 * Math.ceil(8 * 1024 * 1024 / 3)) throw new Error('Encoded attachment exceeds the finite boundary.');
  const decoded = atob(attachment.base64);
  if (decoded.length !== attachment.manifest.byteLength || decoded.length > 8 * 1024 * 1024) throw new Error('Encoded attachment length does not match its manifest.');
  return { evidenceKey: attachment.evidenceKey, manifest: structuredClone(attachment.manifest), bytes: Uint8Array.from(decoded, character => character.charCodeAt(0)) };
}

/** @aiPurpose Captures the explicitly granted top document with the existing Browser adapter. @aiUsage The worker validates actual document/tab/session before and after this call; no target, Client or write capability enters the page. */
export async function captureProjectDocument(input: { readonly artifactVersion: string; readonly selection: 'text' | ScreenshotSelection }): Promise<BrowserCaptureWire> {
  const runtime = (globalThis as unknown as { chrome: { runtime: { id: string; sendMessage(message: unknown): ReturnType<ScreenshotHost['capture']> } } }).chrome.runtime;
  const source = createBrowserSource({ document, artifact: { version: input.artifactVersion }, isPagePermitted: () => !!runtime.id && document.defaultView?.document === document,
    screenshotHost: { capture: () => runtime.sendMessage({ type: 'icomment:capture-visible' }) } });
  const temporary = document.getElementById('icomment-temporary-review');
  const visibility = temporary?.style.visibility;
  if (temporary && input.selection !== 'text') { temporary.style.visibility = 'hidden'; await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); }
  try {
    let facts: CaptureFacts;
    if (input.selection === 'text') {
      const selection = document.getSelection();
      if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) throw new Error('Select permitted page text, then invoke the native extension action.');
      const result = await source.capture({ selection: { kind: 'text', range: selection.getRangeAt(0) }, policy: { context: 'selection', maxInlineBytes: 16384, maxCaptureBytes: 65536 } });
      if (!result.ok) throw new Error(result.error.message);
      facts = result.value;
    } else {
      const result = await source.captureScreenshot({ selection: input.selection, policy: { context: 'selection', maxInlineBytes: 16384, maxCaptureBytes: acquiredByteLimit + captureMetadataLimit } });
      if (!result.ok) throw new Error(result.error.message);
      facts = result.value;
    }
    validateProjectCaptureBudget(facts);
    return { ...facts, attachments: facts.attachments.map(browserAttachmentToWire) };
  } finally { source.dispose(); if (temporary && visibility !== undefined) temporary.style.visibility = visibility; }
}

let navigation: { readonly adapter: BrowserNavigation; readonly target: Target; readonly revision: Revision; readonly observation: SourceResolution } | undefined;

/** @aiPurpose Explicitly finds current candidates for one user-selected historical target. @aiUsage This performs no Client or business write and releases the preceding page observation. */
export async function resolveProjectDocument(input: { readonly association: BrowserAssociation; readonly target: Target; readonly originalRevision: Revision }) {
  navigation?.adapter.dispose(); navigation = undefined;
  const adapter = createBrowserNavigation({ document, association: input.association, isPagePermitted: () => document.defaultView?.document === document });
  const result = await adapter.resolve({ target: input.target, originalRevision: input.originalRevision, representation: { kind: 'current', context: {} } });
  if (result.ok) navigation = { adapter, target: input.target, revision: input.originalRevision, observation: result.value };
  else adapter.dispose();
  return result;
}

/** @aiPurpose Opens a specifically selected retained observed candidate. @aiUsage Accepted navigation rechecks document lifetime and never edits saved Target/history/workflow. */
export async function openProjectDocument(input: { readonly observationId: string; readonly candidateKey: string }) {
  if (!navigation) throw new Error('Current observation was released; resolve explicitly again.');
  return navigation.adapter.open({ intent: 'observed-candidate', target: navigation.target, originalRevision: navigation.revision, observation: navigation.observation, selection: input });
}
