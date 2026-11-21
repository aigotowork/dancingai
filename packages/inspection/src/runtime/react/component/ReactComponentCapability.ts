import type { ReactCommitBridge } from "../compatibility/react-19-1-1/bridge.js";
import { type ReactCapabilitySupport, unsupportedReactCapability } from "../contracts.js";

const COMPONENT_INDEXING_CAPABILITY = "component-indexing" as const;

export interface ReactComponentCapabilityInput {
  readonly bridge: Pick<
    ReactCommitBridge,
    "hasSupportedRenderer" | "hasVersionEvidence" | "supportedReactVersions"
  >;
  readonly disposed: boolean;
}

export function componentIndexCapability(
  input: ReactComponentCapabilityInput,
): ReactCapabilitySupport {
  if (input.disposed) {
    return unsupportedReactCapability(
      COMPONENT_INDEXING_CAPABILITY,
      "capability-disabled",
      "disposed",
    );
  }
  if (!input.bridge.hasSupportedRenderer) {
    return unsupportedReactCapability(
      COMPONENT_INDEXING_CAPABILITY,
      "unsupported-react-version",
      input.bridge.hasVersionEvidence
        ? "renderer-version-mismatch"
        : "renderer-version-unverifiable",
    );
  }
  return {
    capability: COMPONENT_INDEXING_CAPABILITY,
    status: "supported",
    implementation: "react-dom-fiber-driver",
    ...(input.bridge.supportedReactVersions === undefined
      ? {}
      : { reactVersions: input.bridge.supportedReactVersions }),
  };
}
