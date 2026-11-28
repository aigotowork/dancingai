/** The finite project-scoped download catalog shared by Node and Workers. */
export const PROJECT_CLI_FILENAME = 'dancingai-v5.mjs';
export const PROJECT_CLI_SUFFIX = 'tools/' + PROJECT_CLI_FILENAME;

export const PROJECT_CLI_INSTALLER_SUFFIX = 'tools/install-dancingai.sh';
export const PROJECT_SDK_PREVIEW_SUFFIX = 'tools/dancingai-sdk-preview.tgz';

export const REACT_VITE_FILENAME = 'dancingai-react-vite.zip';
export const REACT_VITE_SUFFIX = 'tools/' + REACT_VITE_FILENAME;
export function projectTool(suffix: string | undefined) {
  switch (suffix) {
    case PROJECT_CLI_SUFFIX: return {suffix, filename: PROJECT_CLI_FILENAME, asset: 'project-cli/' + PROJECT_CLI_FILENAME, type: 'application/javascript; charset=utf-8'};
    case PROJECT_CLI_INSTALLER_SUFFIX: return {suffix, filename: 'install-dancingai.sh', asset: 'project-cli/install-dancingai.sh', type: 'text/plain; charset=utf-8'};
    case PROJECT_SDK_PREVIEW_SUFFIX: return {suffix, filename: 'dancingai-sdk-preview.tgz', asset: 'project-cli/dancingai-sdk-preview.tgz', type: 'application/gzip'};
    case REACT_VITE_SUFFIX: return {suffix, filename: REACT_VITE_FILENAME, asset: 'react-vite/' + REACT_VITE_FILENAME, type: 'application/zip'};
  }
}

export function allowsProjectToolDownload(origin: string, source: string | null | undefined, site: string | null | undefined) {
  return (source == null || source === origin) && (site == null || site === 'same-origin' || site === 'none');
}

export function projectToolHeaders(tool: NonNullable<ReturnType<typeof projectTool>>, etag: string | null) {
  return {
    'content-type': tool.type,
    'content-disposition': `attachment; filename="${tool.filename}"`,
    // Both the release bytes and project availability can change.
    'cache-control': 'public, no-cache',
    'cross-origin-resource-policy': 'same-origin',
    vary: 'Origin, Sec-Fetch-Site',
    'x-content-type-options': 'nosniff',
    ...(etag ? {etag} : {}),
  };
}

export function projectToolNotModified(condition: string | null | undefined, etag: string | null) {
  return condition?.split(',').some(value => {
    const tag = value.trim();
    return tag === '*' || (etag !== null && tag.replace(/^W\//, '') === etag.replace(/^W\//, ''));
  }) ?? false;
}

// Keep the existing service/fetch helpers available to callers that only serve the CLI.
export const allowsProjectCliDownload = allowsProjectToolDownload;
export const projectCliNotModified = projectToolNotModified;
export const projectCliHeaders = (etag: string | null) => projectToolHeaders(projectTool(PROJECT_CLI_SUFFIX)!, etag);
