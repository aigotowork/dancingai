import type {
  ComponentAdapterContext,
  ComponentAdapterMatchResult,
  ComponentPublicApi,
  ComponentPublicApiKind,
} from "../contracts.js";

interface ComponentPublicApiSelection {
  readonly acceptedKinds: readonly ComponentPublicApiKind[];
  readonly description: string;
  readonly isCompatible: (publicApi: ComponentPublicApi) => boolean;
}

/** Selects one runtime-owned handle by semantic exposure kind and documented surface. */
export function selectComponentPublicApi(
  context: ComponentAdapterContext,
  selection: ComponentPublicApiSelection,
): ComponentAdapterMatchResult {
  if (context.lifecycle.state === "unmounted") {
    return unsupported("COMPONENT_UNMOUNTED", "component is no longer mounted");
  }
  if (context.publicApis.length === 0) {
    return unsupported(
      "PUBLIC_API_UNAVAILABLE",
      `the component did not expose a ${selection.description} public API`,
    );
  }

  const compatible = context.publicApis.filter(
    (candidate) =>
      selection.acceptedKinds.includes(candidate.kind) && selection.isCompatible(candidate),
  );
  if (compatible.length === 0) {
    return unsupported(
      "PUBLIC_API_INCOMPATIBLE",
      `no exposed public handle has an accepted kind and ${selection.description} surface`,
    );
  }
  if (compatible.length > 1) {
    return unsupported(
      "PUBLIC_API_AMBIGUOUS",
      `multiple ${selection.description} public handles match this component`,
    );
  }
  return { status: "matched", publicApiId: compatible[0]?.id ?? "" };
}

function unsupported(
  code:
    | "COMPONENT_UNMOUNTED"
    | "PUBLIC_API_UNAVAILABLE"
    | "PUBLIC_API_INCOMPATIBLE"
    | "PUBLIC_API_AMBIGUOUS",
  message: string,
): ComponentAdapterMatchResult {
  return { status: "unsupported", diagnostic: { code, message } };
}
