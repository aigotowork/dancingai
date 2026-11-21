import type { DesignMarkerSelection, DesignTarget } from './contracts.js';
import { designTargetSchema } from './schema.js';

export const DESIGN_MARKERS = Object.freeze({
  project: 'data-design-project', revision: 'data-design-revision', document: 'data-design-document',
  subjects: 'data-design-id', bindings: 'data-design-binding',
  page: 'data-design-page', region: 'data-design-region', definition: 'data-design-definition',
  'use-site': 'data-design-use-site', instance: 'data-design-instance',
});
const kinds = ['page', 'region', 'definition', 'use-site', 'instance'] as const;
const tokens = (text: string | null | undefined): string[] => [...new Set(text?.trim().split(/\s+/).filter(Boolean) ?? [])];
/** Only this element's markers, never an ancestor or inferred component name. */
export function readDesignMarkers(element: {getAttribute(name: string): string | null}): DesignMarkerSelection {
  return {
    subjectIds: tokens(element.getAttribute(DESIGN_MARKERS.subjects)),
    bindingIds: tokens(element.getAttribute(DESIGN_MARKERS.bindings)),
    targets: kinds.flatMap(kind => tokens(element.getAttribute(DESIGN_MARKERS[kind])).map(id => ({kind, id}))),
  };
}
/** Values are unescaped attribute values, suitable for JSX or an HTML serializer. */
export function designAttributes(selection: Partial<DesignMarkerSelection>): Record<string, string> {
  const result: Record<string, string> = {};
  const validTokens = (values: string[]) => values.map(value => {
    if (typeof value !== 'string' || !/^\S{1,512}$/.test(value)) throw new TypeError('Design IDs must be non-empty tokens without whitespace');
    return value;
  });
  if (selection.subjectIds?.length) result[DESIGN_MARKERS.subjects] = [...new Set(validTokens(selection.subjectIds))].join(' ');
  if (selection.bindingIds?.length) result[DESIGN_MARKERS.bindings] = [...new Set(validTokens(selection.bindingIds))].join(' ');
  const targets = (selection.targets ?? []).map(target => designTargetSchema.parse(target));
  for (const kind of kinds) {
    const values = targets.filter((target: DesignTarget) => target.kind === kind).map(target => target.id);
    if (values.length) result[DESIGN_MARKERS[kind]] = [...new Set(values)].join(' ');
  }
  return result;
}
