import { designResourceUrlSchema } from './schema.js';

/** Resolve inert resource references against an admitted publication location, never a current page guess.
 * URL loads supply final response.url; inline hosts supply an explicit base or their captured document base.
 * A file: base supports portable offline HTML; authors still cannot publish absolute file: resources.
 */
export function resolveDesignResourceUrl(resourceUrl: string, publicationBaseUrl: string): string {
  const resource = designResourceUrlSchema.parse(resourceUrl);
  let base: URL;
  try { base = new URL(publicationBaseUrl); }
  catch { throw new TypeError('publicationBaseUrl must be an absolute HTTP(S) or file URL'); }
  if (!['http:', 'https:', 'file:'].includes(base.protocol)) throw new TypeError('Unsupported publication base protocol');
  const resolved = new URL(resource, base);
  if (!['http:', 'https:', 'file:'].includes(resolved.protocol)) throw new TypeError('Unsupported resource protocol');
  return resolved.href;
}
