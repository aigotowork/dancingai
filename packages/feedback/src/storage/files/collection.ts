/** @aiPurpose Retain collection-local allocation state inside the original YAML carrier. */
import type {JsonObject} from '../../model/model/index.js';
import {FileFeedbackError} from './contracts.js';

/** @aiPurpose Derive a safe high watermark from persisted state and currently authored keys. @aiUsage Internal editors persist this before deleting or adding members; manual removal of the carrier/counter is not recoverable history. */
export function nextComment(metadata: JsonObject, address: string): number {
  const invalid = (message: string): never => {throw new FileFeedbackError('invalid_document', message, address);};
  if (metadata.schema !== 'feedback-collection' || !metadata.comments || typeof metadata.comments !== 'object' || Array.isArray(metadata.comments)) return invalid('Expected a feedback-collection with a comments mapping.');
  const stored = Object.hasOwn(metadata, 'next_comment') ? metadata.next_comment : 100;
  if (typeof stored !== 'number' || !Number.isSafeInteger(stored) || stored < 100) return invalid('next_comment must be a safe integer at least 100.');
  let next = stored;
  for (const key of Object.keys(metadata.comments)) {
    if (!/^[A-Za-z0-9_-]+$/.test(key)) return invalid('Collection keys use letters, digits, underscore or hyphen.');
    if (!/^c[0-9]+$/.test(key)) continue;
    const value = Number(key.slice(1));
    if (!Number.isSafeInteger(value) || value >= Number.MAX_SAFE_INTEGER) return invalid('Collection numeric key exceeds the allocatable range.');
    next = Math.max(next, value + 1);
  }
  return next;
}
