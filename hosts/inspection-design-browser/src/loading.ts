import { resolveDesignResourceUrl } from '@dancingai/inspection-contracts/design-context';

/** Host transport choices. Contents remain unknown until the canonical validator admits them. */
export type DesignPublicationSource =
  | { kind: 'inline'; publication: unknown; resourceBaseUrl?: string }
  | { kind: 'url'; url: string }
  | { kind: 'script'; id: string; resourceBaseUrl?: string };

interface LoadedPublication { publication: unknown; resourceBaseUrl: string }

export class DesignLoadError extends Error {
  constructor(readonly code: 'missing-source' | 'invalid-json' | 'load-failed', message: string) {
    super(message);
    this.name = 'DesignLoadError';
  }
}

export async function loadPublicationSource(
  document: Document,
  source: DesignPublicationSource | undefined,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<LoadedPublication> {
  if (!source) throw new DesignLoadError('missing-source', 'Provide a manifest URL, inline value or JSON script ID.');
  // Capture before the first await; later navigation or <base> edits cannot relocate this load.
  const documentBaseUrl = document.baseURI;
  let resourceBaseUrl = source.kind === 'url'
    ? new URL(source.url, documentBaseUrl).href
    : new URL(source.resourceBaseUrl ?? documentBaseUrl, documentBaseUrl).href;
  const loaded = (publication: unknown): LoadedPublication => {
    resolveDesignResourceUrl('.', resourceBaseUrl);
    return { publication, resourceBaseUrl };
  };
  if (source.kind === 'inline') return loaded(source.publication);
  let contents: string;
  if (source.kind === 'script') {
    const element = document.getElementById(source.id);
    if (!element || element.localName !== 'script' || element.getAttribute('type') !== 'application/json') {
      throw new DesignLoadError('missing-source', `JSON manifest script "${source.id}" is unavailable.`);
    }
    contents = element.textContent ?? '';
  } else {
    const response = await fetcher(resourceBaseUrl, { signal, credentials: 'same-origin' });
    if (!response.ok) throw new DesignLoadError('load-failed', `Manifest request failed (${response.status}).`);
    resourceBaseUrl = response.url || resourceBaseUrl;
    contents = await response.text();
  }
  let publication: unknown;
  try { publication = JSON.parse(contents) as unknown; } catch {
    throw new DesignLoadError('invalid-json', 'The design manifest is not valid JSON.');
  }
  return loaded(publication);
}
