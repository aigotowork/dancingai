import type {
  BoundComponentAdapterContext,
  ComponentAdapter,
  ComponentAdapterContext,
  ComponentAdapterInvocationResult,
  ComponentAdapterMatchResult,
  ComponentOperationInvocation,
  ComponentPublicApi,
  ComponentPublicApiKind,
} from "../contracts.js";
import { selectComponentPublicApi } from "./component-public-api.js";

/**
 * The narrow public surface documented by the Web `HTMLMediaElement` API. The
 * adapter never reads React props, event handlers, Fiber fields, or private
 * implementation state.
 */
export interface MediaElementPublicApi {
  readonly paused: boolean;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
}

const OPERATION_PREFIX = "adapter:web-html-media-element";
const MEDIA_ELEMENT_PUBLIC_API_KINDS: readonly ComponentPublicApiKind[] = ["ref", "official-api"];

function isMediaElementApi(value: object): value is MediaElementPublicApi {
  const api = value as Partial<MediaElementPublicApi>;
  return (
    typeof api.play === "function" &&
    typeof api.pause === "function" &&
    typeof api.paused === "boolean" &&
    typeof api.currentTime === "number"
  );
}

function isMediaElementPublicApi(
  publicApi: ComponentPublicApi,
): publicApi is ComponentPublicApi & { readonly handle: MediaElementPublicApi } {
  return (
    MEDIA_ELEMENT_PUBLIC_API_KINDS.includes(publicApi.kind) && isMediaElementApi(publicApi.handle)
  );
}

function operation(
  componentId: string,
  name: string,
  safety: "read" | "local-state" | "network-read",
  description: string,
  parameters?: { name: string; type: "number"; required?: boolean }[],
) {
  return {
    id: `${componentId}:${OPERATION_PREFIX}:${name}`,
    componentId,
    name,
    source: "adapter" as const,
    safety,
    description,
    ...(parameters === undefined ? {} : { parameters }),
  };
}

function asFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export const mediaElementAdapter: ComponentAdapter = {
  id: "reference.web-html-media-element",
  name: "Web HTMLMediaElement",
  kind: "component",
  compatibility: [
    {
      packageName: "Web Platform HTMLMediaElement",
      versionRange: "living-standard",
      notes: "Uses the documented play, pause, paused, and currentTime members.",
    },
  ],
  requiredContext: [
    {
      kind: "ref",
      description: "A runtime-owned ref with the documented HTMLMediaElement surface.",
    },
    {
      kind: "official-api",
      description: "An application-owned official API with the HTMLMediaElement surface.",
    },
  ],

  match(context: ComponentAdapterContext): ComponentAdapterMatchResult {
    return selectComponentPublicApi(context, {
      acceptedKinds: MEDIA_ELEMENT_PUBLIC_API_KINDS,
      description: "HTMLMediaElement",
      isCompatible: isMediaElementPublicApi,
    });
  },

  getOperations(context: BoundComponentAdapterContext) {
    if (!isMediaElementPublicApi(context.publicApi)) return [];
    return [
      operation(
        context.component.id,
        "play",
        "network-read",
        "Start media playback through HTMLMediaElement.play().",
      ),
      operation(
        context.component.id,
        "pause",
        "local-state",
        "Pause media playback through HTMLMediaElement.pause().",
      ),
      operation(
        context.component.id,
        "seek",
        "local-state",
        "Set currentTime through the documented media API.",
        [{ name: "position", type: "number", required: true }],
      ),
      operation(
        context.component.id,
        "getCurrentTime",
        "read",
        "Read the documented currentTime property.",
      ),
    ];
  },

  async invokeOperation(
    invocation: ComponentOperationInvocation,
    context: BoundComponentAdapterContext,
  ): Promise<ComponentAdapterInvocationResult> {
    if (!isMediaElementPublicApi(context.publicApi)) {
      return {
        status: "unsupported",
        diagnostic: {
          code: "PUBLIC_API_INCOMPATIBLE",
          message: "the HTMLMediaElement public API is no longer available",
        },
      };
    }
    const media = context.publicApi.handle;

    const operationName = invocation.operation.name;
    switch (operationName) {
      case "play":
        await media.play();
        return { status: "succeeded", value: null };
      case "pause":
        media.pause();
        return { status: "succeeded", value: null };
      case "seek": {
        const [position] = invocation.args ?? [];
        if (!asFiniteNumber(position)) {
          return {
            status: "unsupported",
            diagnostic: {
              code: "OPERATION_UNAVAILABLE",
              message: "seek requires one finite non-negative number of seconds",
            },
          };
        }
        media.currentTime = position;
        return { status: "succeeded", value: media.currentTime };
      }
      case "getCurrentTime":
        return { status: "succeeded", value: media.currentTime };
      default:
        return {
          status: "unsupported",
          diagnostic: {
            code: "OPERATION_UNAVAILABLE",
            message: "operation is not exposed by the HTMLMediaElement public API",
          },
        };
    }
  },
};

export function mediaElementAdapterRegistration() {
  return { manifest: mediaElementAdapter, load: () => mediaElementAdapter } as const;
}
