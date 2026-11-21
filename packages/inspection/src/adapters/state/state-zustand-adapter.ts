import type { StateAdapter } from "../contracts.js";
import {
  capturedAt,
  findPublicApi,
  publicApisFromOptions,
  serializeSnapshot,
} from "./ecosystem-utils.js";

export interface ZustandStorePublicApi {
  readonly getState: () => unknown;
}

export const ZUSTAND_PUBLIC_API_KIND = "zustand-store";
export const zustandAdapter: StateAdapter = {
  id: "ecosystem.zustand",
  name: "Zustand store",
  kind: "state",
  description: "Reads a Zustand store through its documented getState() API.",
  compatibility: [
    {
      packageName: "zustand",
      versionRange: ">=3 <6",
      notes: "The injected handle must expose the public store.getState function.",
      required: true,
    },
  ],
  limitations: [
    "Does not enumerate private store internals or invoke actions.",
    "Requires an owning runtime to inject a public store handle.",
  ],
  requiredContext: [
    {
      kind: ZUSTAND_PUBLIC_API_KIND,
      description: "A public Zustand store handle with getState().",
      required: true,
    },
  ],
  detect(context) {
    const api = findPublicApi(context.publicApis, [ZUSTAND_PUBLIC_API_KIND]);
    return Boolean(
      api && typeof (api.handle as Partial<ZustandStorePublicApi>).getState === "function",
    );
  },
  getGlobalState(options) {
    const api = findPublicApi(publicApisFromOptions(options), [ZUSTAND_PUBLIC_API_KIND]);
    if (!api || typeof (api.handle as Partial<ZustandStorePublicApi>).getState !== "function") {
      throw new Error("Zustand public store handle is unavailable");
    }
    const value = (api.handle as ZustandStorePublicApi).getState();
    return {
      adapter: "ecosystem.zustand",
      value: serializeSnapshot(value),
      capturedAt: capturedAt(),
    };
  },
};

export function zustandAdapterRegistration() {
  return { manifest: zustandAdapter, load: () => zustandAdapter } as const;
}
