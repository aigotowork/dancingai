import type { StateAdapter } from "../contracts.js";
import {
  capturedAt,
  findPublicApi,
  publicApisFromOptions,
  serializeSnapshot,
} from "./ecosystem-utils.js";

export interface ReactQueryPublicApi {
  readonly getQueryCache: () => {
    readonly getAll: () => readonly ReactQueryRecord[];
  };
}

interface ReactQueryRecord {
  readonly queryKey: unknown;
  readonly state?: {
    readonly status?: unknown;
    readonly fetchStatus?: unknown;
    readonly data?: unknown;
    readonly error?: unknown;
  };
}

export const REACT_QUERY_PUBLIC_API_KIND = "react-query-client";
export const reactQueryAdapter: StateAdapter = {
  id: "ecosystem.react-query",
  name: "TanStack Query client",
  kind: "state",
  description: "Reads query summaries through QueryClient.getQueryCache().getAll().",
  compatibility: [
    {
      packageName: "@tanstack/react-query",
      versionRange: ">=4 <6",
      notes: "Only documented QueryClient and QueryCache members are used.",
      required: true,
    },
  ],
  limitations: [
    "Returns bounded query metadata and serialized data previews only.",
    "Does not invoke fetchers, mutate caches, or inspect private query fields.",
  ],
  requiredContext: [
    {
      kind: REACT_QUERY_PUBLIC_API_KIND,
      description: "A public QueryClient handle with getQueryCache().",
      required: true,
    },
  ],
  detect(context) {
    const api = findPublicApi(context.publicApis, [REACT_QUERY_PUBLIC_API_KIND]);
    const handle = api?.handle as Partial<ReactQueryPublicApi> | undefined;
    return Boolean(api && typeof handle?.getQueryCache === "function");
  },
  getGlobalState(options) {
    const api = findPublicApi(publicApisFromOptions(options), [REACT_QUERY_PUBLIC_API_KIND]);
    const handle = api?.handle as Partial<ReactQueryPublicApi> | undefined;
    if (!handle || typeof handle.getQueryCache !== "function") {
      throw new Error("React Query public QueryClient handle is unavailable");
    }
    const records = handle.getQueryCache().getAll();
    const maxEntries = Math.max(1, Math.min(options?.maxEntries ?? 32, 64));
    const queries = records.slice(0, maxEntries).map((query) => ({
      key: serializeSnapshot(query.queryKey),
      status: serializeSnapshot(query.state?.status ?? "unknown"),
      fetchStatus: serializeSnapshot(query.state?.fetchStatus ?? "unknown"),
      data: serializeSnapshot(query.state?.data ?? null),
      error: serializeSnapshot(query.state?.error ?? null),
    }));
    return {
      adapter: "ecosystem.react-query",
      value: { queries, total: records.length },
      capturedAt: capturedAt(),
    };
  },
};

export function reactQueryAdapterRegistration() {
  return { manifest: reactQueryAdapter, load: () => reactQueryAdapter } as const;
}
