import {mkdir, rename, rm, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import type { DesignIssue } from '../contracts.js';
import { validateDesignPublication } from '../validation.js';

export class DesignPublicationError extends Error {
  constructor(readonly issues: DesignIssue[]) {
    super('Invalid design publication: ' + issues.map(issue => `${issue.path}: ${issue.message}`).join('; '));
    this.name = 'DesignPublicationError';
  }
}
export interface WriteDesignPublicationInput { publication: unknown; outFile: string }
export interface WriteDesignPublicationResult { file: string; projectId: string; revision: string }
/** Validate first, then atomically replace one derived file. No network or authoring-source writes. */
export async function writeDesignPublication({publication, outFile}: WriteDesignPublicationInput): Promise<WriteDesignPublicationResult> {
  const result = validateDesignPublication(publication);
  if (result.status === 'invalid') throw new DesignPublicationError(result.issues);
  if (typeof outFile !== 'string' || !outFile.trim()) throw new TypeError('outFile must be a non-empty file path');
  const file = resolve(outFile);
  await mkdir(dirname(file), {recursive: true});
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(result.value, null, 2) + '\n', {encoding: 'utf8', flag: 'wx'});
    await rename(temporary, file);
  } finally { await rm(temporary, {force: true}); }
  return {file, projectId: result.value.manifest.projectId, revision: result.value.manifest.revision};
}
