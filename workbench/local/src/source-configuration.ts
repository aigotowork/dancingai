/** Canonicalize explicit source identities once, before any provider or listener is acquired. */
import {realpath, stat} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import type {LocalFeedbackRootOptions} from '@dancingai/api/local-feedback/node';
export type WorkbenchSource = {id: string; label: string; directory: string; writable: boolean};
export async function configuredSources(roots: readonly LocalFeedbackRootOptions[], sources?: readonly WorkbenchSource[]): Promise<WorkbenchSource[]> {
  const seen = new Set<string>();
  return Promise.all((sources ?? roots.map(root => ({id: '', label: root.label ?? '', directory: root.directory, writable: root.writable !== false}))).map(async item => {
    if (typeof item.directory !== 'string' || !isAbsolute(item.directory)) throw new TypeError('Select explicit absolute source directories.');
    const directory = await realpath(item.directory);
    if (!(await stat(directory)).isDirectory()) throw new TypeError('Source must be an existing directory.');
    const id = sources ? item.id : 'root-' + createHash('sha256').update(directory).digest('hex').slice(0, 16);
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id) || seen.has(id)) throw new TypeError('Each source needs a distinct bounded identity.');
    seen.add(id);
    if (sources && (typeof item.label !== 'string' || !item.label.trim())) throw new TypeError('Each source needs a label.');
    return {id, label: item.label || directory, directory, writable: item.writable === true};
  }));
}
