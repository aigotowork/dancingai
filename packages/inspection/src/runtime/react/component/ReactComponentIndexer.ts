import type { ComponentIndexRecord, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import {
  executeReactDriver,
  type ReactCapabilitySupport,
  type ReactInspectionResult,
  unsupportedReactCapability,
} from "../contracts.js";
import type { HookSourceMapLookup } from "../state/HookSourceMapResolver.js";
import type { ReactProviderPortLease } from "./ReactProviderPortLease.js";

const COMPONENT_INDEXING_CAPABILITY = "component-indexing" as const;

/** Opaque handle owned and interpreted by a version-specific React driver. */
export type ReactFiberHandle = object;

export interface RefreshIndexOptions {
  root?: ParentNode;
  reason?: "initial" | "render" | "commit" | "definitions" | "hmr" | "manual";
}

export interface ReactComponentIndexSnapshot {
  records: readonly ComponentIndexRecord[];
  capturedAt: number;
}

export interface ReactGenerationRefreshInput {
  generation: number;
  definitionGeneration: number;
  root?: ParentNode;
  reason?: "initial" | "commit" | "definitions" | "hmr" | "manual";
}

export interface React19ComponentIndexSnapshot extends ReactComponentIndexSnapshot {
  generation: number;
  definitionGeneration: number;
}

export interface ReactComponentIndexDriver {
  readonly capability: ReactCapabilitySupport;

  refreshIndex(options?: RefreshIndexOptions): ReactInspectionResult<ReactComponentIndexSnapshot>;

  resolveComponentFromDom(node: Element): ReactInspectionResult<ComponentIndexRecord>;

  resolveComponentFromFiber(fiber: ReactFiberHandle): ReactInspectionResult<ComponentIndexRecord>;

  getChildren(componentId: string): ReactInspectionResult<readonly ComponentIndexRecord[]>;

  getParent(componentId: string): ReactInspectionResult<ComponentIndexRecord | undefined>;
}

export interface ReactDefinitionSnapshot {
  readonly generation: number;
  readonly definitions: readonly DebugUseSiteDefinition[];
}

export interface React19ComponentIndexDriverOptions {
  readonly definitions: ReactDefinitionSnapshot;
  readonly scope: Document | ShadowRoot;
  readonly now?: () => number;
  readonly createInstanceId?: () => string;
  readonly hookSourceMapLookup?: HookSourceMapLookup;
}

export type ReactInvalidationReason = "commit" | "dom" | "definitions";

export interface ReactIdentityProducer {
  acquireProviderPorts(): ReactProviderPortLease;
  replaceDefinitions(input: ReactDefinitionSnapshot): void;
  refresh(input: ReactGenerationRefreshInput): ReactInspectionResult<React19ComponentIndexSnapshot>;
  subscribeInvalidation(listener: (reason: ReactInvalidationReason) => void): () => void;
  dispose(): void;
}

function capabilityFor(driver: ReactComponentIndexDriver | undefined): ReactCapabilitySupport {
  if (!driver) {
    return unsupportedReactCapability(COMPONENT_INDEXING_CAPABILITY, "driver-not-configured");
  }
  if (driver.capability.capability !== COMPONENT_INDEXING_CAPABILITY) {
    return unsupportedReactCapability(
      COMPONENT_INDEXING_CAPABILITY,
      "capability-disabled",
      "The component index driver declared a different capability.",
    );
  }
  return driver.capability;
}

/**
 * Public component-index boundary. The foundation delegates to an injected,
 * version-tested driver and otherwise reports unsupported capability explicitly.
 */
export class ReactComponentIndexer {
  readonly #driver: ReactComponentIndexDriver | undefined;

  constructor(driver?: ReactComponentIndexDriver) {
    this.#driver = driver;
  }

  get capability(): ReactCapabilitySupport {
    return capabilityFor(this.#driver);
  }

  refreshIndex(options?: RefreshIndexOptions): ReactInspectionResult<ReactComponentIndexSnapshot> {
    return this.#execute((driver) => driver.refreshIndex(options));
  }

  resolveComponentFromDom(node: Element): ReactInspectionResult<ComponentIndexRecord> {
    return this.#execute((driver) => driver.resolveComponentFromDom(node));
  }

  resolveComponentFromFiber(fiber: ReactFiberHandle): ReactInspectionResult<ComponentIndexRecord> {
    return this.#execute((driver) => driver.resolveComponentFromFiber(fiber));
  }

  getChildren(componentId: string): ReactInspectionResult<readonly ComponentIndexRecord[]> {
    return this.#execute((driver) => driver.getChildren(componentId));
  }

  getParent(componentId: string): ReactInspectionResult<ComponentIndexRecord | undefined> {
    return this.#execute((driver) => driver.getParent(componentId));
  }

  #execute<T>(
    operation: (driver: ReactComponentIndexDriver) => ReactInspectionResult<T>,
  ): ReactInspectionResult<T> {
    const capability = this.capability;
    const driver = this.#driver;
    return executeReactDriver(capability, () =>
      driver
        ? operation(driver)
        : unsupportedReactCapability(COMPONENT_INDEXING_CAPABILITY, "driver-not-configured"),
    );
  }
}
