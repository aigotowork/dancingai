/** @aiPurpose Read native editor preferences as explicit current-file host overrides. */
import type {FileWorkspaceInput} from '@dancingai/feedback/storage/files';
import type {ReviewApi} from '../experience/contracts.js';

/** @aiPurpose Reuse public storage configuration without a second project-file format. @aiUsage Omitted values retain .icomment.yaml rules and canonical defaults. */
export type ReviewPreferences = Pick<FileWorkspaceInput, 'placement' | 'scan'>;
/** @aiPurpose Read only explicitly configured values, preserving project defaults. @aiUsage Call per request with the selected scope URI; changing settings never moves existing records. */
export function reviewPreferences(api: ReviewApi, resource: string): ReviewPreferences {
  const config = api.workspace.getConfiguration('icomment.files', api.Uri.file(resource));
  const explicit = <T>(key: string): T | undefined => {
    const item = config.inspect<T>(key);
    return item?.workspaceFolderValue ?? item?.workspaceValue ?? item?.globalValue;
  };
  const layout = explicit<string>('saveLocation'), directory = explicit<string>('saveDirectory'), prefix = explicit<string>('filenamePrefix'), format = explicit<'auto' | 'markdown' | 'yaml'>('format');
  const placement: NonNullable<ReviewPreferences['placement']> = {
    ...(layout && layout !== 'project' ? {base: layout === 'central' ? 'scope-directory' : 'target-directory', directory: layout === 'hidden' ? '.' : '.icomments', filename_prefix: layout === 'hidden' ? '.icomment-' : ''} : {}),
    ...(directory ? {directory} : {}), ...(prefix ? {filename_prefix: prefix} : {}), ...(format ? {format} : {}), ...(explicit<number>('markdownThreshold') !== undefined ? {markdown_threshold: explicit<number>('markdownThreshold')} : {}),
  };
  const include = explicit<string[]>('scan.include'), exclude = explicit<string[]>('scan.exclude'), ignore = explicit<'standard' | 'none'>('scan.ignore');
  return {...(Object.keys(placement).length ? {placement} : {}), ...((include || exclude || ignore) ? {scan: {include: include ?? ['.'], exclude: exclude ?? [], ignore: ignore ?? 'standard'}} : {})};
}
