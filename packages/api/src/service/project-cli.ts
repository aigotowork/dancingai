export const PROJECT_CLI_FILENAME = 'dancingai-v5.mjs';
export const PROJECT_CLI_SUFFIX = 'tools/' + PROJECT_CLI_FILENAME;

export function allowsProjectCliDownload(origin: string, source: string | null | undefined, site: string | null | undefined) {
  return (source == null || source === origin) && (site == null || site === 'same-origin' || site === 'none');
}

export function projectCliHeaders(etag: string | null) {
  return {
    'content-type': 'application/javascript; charset=utf-8',
    'content-disposition': `attachment; filename="${PROJECT_CLI_FILENAME}"`,
    // v5 is a protocol version. Both the bytes and project availability can change.
    'cache-control': 'public, no-cache',
    'cross-origin-resource-policy': 'same-origin',
    vary: 'Origin, Sec-Fetch-Site',
    'x-content-type-options': 'nosniff',
    ...(etag ? {etag} : {}),
  };
}

export function projectCliNotModified(condition: string | null | undefined, etag: string | null) {
  return condition?.split(',').some(value => {
    const tag = value.trim();
    return tag === '*' || (etag !== null && tag.replace(/^W\//, '') === etag.replace(/^W\//, ''));
  }) ?? false;
}
