/** @aiPurpose Keep platform location, navigation and borrowed lifetime independent of domain data and UI. */

/** @aiPurpose Name an original object without granting access. @aiUsage source is an exact host configuration identity; locator stays the module's original type. */
export interface ObjectLocation<L = unknown> { readonly module: string; readonly source: string; readonly locator: L }

/** @aiPurpose Report module-owned locator validation. @aiUsage Invalid versions or malformed values remain navigable failures, never guessed replacements. */
export type LocatorResult<L> = { readonly kind: 'valid'; readonly locator: L } | { readonly kind: 'invalid'; readonly message: string };

/** @aiPurpose Own locator identity and its inert JSON representation. @aiUsage decode validates untrusted JSON and native locator values; encode excludes credentials, grants and draft content; key preserves versions and occurrences. */
export interface LocatorCodec<L> {
  decode(value: unknown): LocatorResult<L>;
  encode(locator: L): unknown;
  key(locator: L): string;
}

/** @aiPurpose Contribute a discoverable location boundary without requiring actions or resources. @aiUsage Inject original typed readers and renderers at host composition; this definition contains no service locator or executor. */
export interface WorkbenchModule<L> { readonly id: string; readonly label: string; readonly codec: LocatorCodec<L> }

/** @aiPurpose Report route resolution independently of domain reads or current admission. @aiUsage A located object may still be missing or unreadable according to its original reader. */
export type LocationResolution = { readonly kind: 'located'; readonly location: ObjectLocation }
  | { readonly kind: 'module_unavailable'; readonly module: string }
  | { readonly kind: 'invalid'; readonly message: string };

/** @aiPurpose Select a host-resolvable source without transferring access. @aiUsage Persist only stable configuration identities; host owns actual paths, endpoints and credentials. */
export interface SourceSelection { readonly module: string; readonly source: string }

/** @aiPurpose Select independently configured sources for a working scope. @aiUsage Empty and Feedback-only scopes are valid; id and label never identify domain objects. */
export interface WorkScope { readonly id: string; readonly label: string; readonly sources: readonly SourceSelection[] }

/** @aiPurpose Present current source availability separately from saved selection. @aiUsage Host must replace the borrowed session when access changes, even if the source identity remains the same. */
export type SourceAvailability = { readonly kind: 'available' }
  | { readonly kind: 'unconfigured' | 'offline' | 'withdrawn'; readonly reason: string };

/** @aiPurpose Borrow one already admitted domain client without owning its underlying execution. @aiUsage release removes only this host's observation/subscription; never pass an original execution stop method here. */
export interface BorrowedSource<P> {
  readonly selection: SourceSelection;
  readonly ports: P;
  release(): void | Promise<void>;
}

/** @aiPurpose Fence a read result against selection and admission changes. @aiUsage Check immediately before synchronous publication; a stale write receipt must still be retained by its original domain owner. */
export interface ReadTicket { readonly signal: AbortSignal; isCurrent(): boolean }

/** @aiPurpose Preserve a return point with exact source, original selection and local presentation state. @aiUsage context is memory-only host/feature state, never serialized into a link; domain drafts remain with their feature owner. */
export interface NavigationEntry<C = undefined> {
  readonly id: number;
  readonly scope: WorkScope;
  readonly target: { readonly kind: 'home' } | { readonly kind: 'object'; readonly location: ObjectLocation }
    | { readonly kind: 'unavailable'; readonly resolution: Exclude<LocationResolution, { kind: 'located' }> };
  readonly context: C;
}
