import type {ObjectInspectionProvider, ObjectRelation} from './contracts.js';
import {describeObject} from './describe.js';

/** A lightweight extension for nonvisual native roots; dynamic graphs implement the provider contract directly. */
export function createNativeObjectProvider(options: {
  id: string; label: string;
  objects: readonly {id: string; label: string; type: string; object: object; relations?: readonly ObjectRelation[]}[];
  isCurrent?(): boolean;
}): ObjectInspectionProvider {
  const entries = new Map(options.objects.map(entry => [entry.id, {...entry}]));
  if (entries.size !== options.objects.length) throw new TypeError('Native object IDs must be unique');
  return {
    id: options.id, label: options.label, isCurrent: () => options.isCurrent?.() ?? true,
    list(limit) {return {items: [...entries.values()].slice(0, limit).map(({id, label, type}) => ({id, label, type})), truncated: entries.size > limit};},
    getObject: id => entries.get(id)?.object,
    inspect(id) {
      const entry = entries.get(id); if (!entry) return;
      return {id: entry.id, label: entry.label, type: entry.type, data: {description: describeObject(entry.object).description ?? ''}, relations: entry.relations ?? [], gaps: []};
    },
  };
}
