/** @aiPurpose Join module-owned exact locators with browser history and local return context. */
import {createModuleRegistry, createNavigation, objectLocation} from '../application/index.ts';
import type {NavigationEntry, ObjectLocation, WorkScope} from '../application/index.ts';
import {feedbackModule} from '../features/feedback/index.ts';
import type {ConfiguredSource, HostConfiguration} from './configuration.ts';

export interface ViewContext {focus?: {id: string; tag: string; text: string; label: string | null}; scroll: readonly {id: string; top: number}[]}
export type HostEntry = NavigationEntry<ViewContext>;
export const emptyContext = (): ViewContext => ({scroll: []});

/** @aiPurpose Select independent module sources without initializing a central Project. @aiUsage Each configured directory provides an independent Feedback scope. */
export function sourceScope(source: ConfiguredSource): WorkScope {
  return {id: source.id, label: source.label, sources: [{module: 'feedback', source: source.id}]};
}

/** @aiPurpose Create the host's inert navigation coordinator. @aiUsage Admission must be replaced separately when scope or directory changes; browser pop restores stored context only. */
export function createHostNavigation(configuration: HostConfiguration) {
  const registry = createModuleRegistry(); registry.register(feedbackModule);
  const requestedHash = location.hash;
  const fallbackSource = configuration.sources[0]!;
  const fallback = objectLocation(feedbackModule, fallbackSource.id, {directory: '.', mode: 'direct'});
  const resolved = requestedHash ? registry.decode(requestedHash) : registry.resolve(fallback);
  const selected = resolved.kind === 'located' ? configuration.sources.find(s => s.id === resolved.location.source) ?? fallbackSource : fallbackSource;
  const target: HostEntry['target'] = resolved.kind === 'located' ? {kind: 'object', location: resolved.location} : {kind: 'unavailable', resolution: resolved};
  const navigation = createNavigation<ViewContext>({scope: sourceScope(selected), target, context: emptyContext()});
  const reader = crypto.randomUUID();
  const remembered = new Map<string, ObjectLocation>();
  const contexts = new Map<string, ViewContext>();
  const currentLocation = () => navigation.current().target.kind === 'object' ? (navigation.current().target as Extract<HostEntry['target'], {kind: 'object'}>).location : undefined;
  function remember() {
    const object = currentLocation(); if (object) remembered.set(`${object.source}:${object.module}`, object);
    const active = document.activeElement;
    const scroll = [...document.querySelectorAll<HTMLElement>('.gw-pane')].map(element => ({id: element.getAttribute('aria-label') ?? '', top: element.scrollTop}));
    const focus = active instanceof HTMLElement ? {id: active.id, tag: active.tagName, text: active.innerText?.trim() ?? '', label: active.getAttribute('aria-label')} : undefined;
    const context = {...navigation.current().context, focus, scroll};
    navigation.remember(context);
    if (object) contexts.set(registry.key(object), context);
  }
  function sync(replace = false, originalHash?: string) {
    const entry = navigation.current();
    const hash = originalHash ?? (entry.target.kind === 'object' ? registry.encode(entry.target.location) : location.hash);
    // Preserve the outer Product Router's entry identity and index on in-place legacy navigation.
    const state = {...history.state, governanceReader: reader, governanceEntry: entry.id};
    if (!replace) {
      if (typeof state.idx === 'number') state.idx++;
      state.key = crypto.randomUUID();
    }
    history[replace ? 'replaceState' : 'pushState'](state, '', hash || '#');
    return entry;
  }
  sync(true, requestedHash || undefined);
  return {registry, navigation, remembered, remember,
    open(object: ObjectLocation, context?: ViewContext) {
      remember(); const source = configuration.sources.find(s => s.id === object.source);
      const scope = source ? sourceScope(source) : navigation.current().scope;
      navigation.openResolution(scope, registry.resolve(object), context ?? contexts.get(registry.key(object)) ?? emptyContext()); return sync();
    },
    pop() {
      const wanted = history.state?.governanceReader === reader ? history.state.governanceEntry : undefined;
      const entries = navigation.entries(), found = entries.find(e => e.id === wanted);
      if (found) {
        while (navigation.current().id > found.id && navigation.canGoBack()) navigation.back();
        while (navigation.current().id < found.id && navigation.canGoForward()) navigation.forward();
        return navigation.current();
      }
      const value = registry.decode(location.hash);
      const source = value.kind === 'located' ? configuration.sources.find(s => s.id === value.location.source) : undefined;
      navigation.openResolution(source ? sourceScope(source) : navigation.current().scope, value, emptyContext()); return sync(true, location.hash);
    },
  };
}
