import type {
  OverlayAgent,
  OverlayComponentQueryPort,
  OverlayReviewTransition,
  OverlaySelection,
  OverlayVisualContextQueryPort,
} from "../contracts.js";
import { OverlayAgentController } from "../model/overlay-agent.js";
import {
  BrowserOverlayInteraction,
  type BrowserOverlayInteractionOptions,
} from "./browser-overlay-interaction.js";
import {
  BrowserOverlaySurface,
  type BrowserOverlaySurfaceOptions,
} from "./browser-overlay-surface.js";

/**
 * @aiPurpose Compose browser adapters with component queries and host-owned UI exclusions.
 * @aiUsage Supply isToolUiTarget only for current tool controls; business DOM remains subject to the selected mode.
 */
export interface BrowserOverlayAgentOptions {
  readonly query: OverlayComponentQueryPort;
  readonly hoverDelayMs?: number;
  readonly visualContextQuery?: OverlayVisualContextQueryPort;
  readonly document?: Document;
  readonly window?: Window;
  readonly mount?: HTMLElement;
  readonly zIndex?: number;
  readonly now?: () => number;
  readonly onHover?: (componentId: string | undefined) => void;
  readonly onSelection?: (selection: OverlaySelection) => void;
  readonly onReviewTransition?: (transition: OverlayReviewTransition) => void;
  readonly isToolUiTarget?: (target: EventTarget | null) => boolean;
}

/**
 * @aiPurpose Create the browser Overlay facade and own its interaction and rendering adapters.
 * @aiUsage Supply browser-only ownership predicates here; DOM targets never enter component fact ports.
 */
export function createBrowserOverlayAgent(options: BrowserOverlayAgentOptions): OverlayAgent {
  const interactionOptions: BrowserOverlayInteractionOptions = {
    query: options.query,
    ...(options.hoverDelayMs === undefined ? {} : { hoverDelayMs: options.hoverDelayMs }),
    ...(options.document === undefined ? {} : { document: options.document }),
    ...(options.window === undefined ? {} : { window: options.window }),
    ...(options.isToolUiTarget === undefined ? {} : { isToolUiTarget: options.isToolUiTarget }),
  };
  const surfaceOptions: BrowserOverlaySurfaceOptions = {
    ...(options.document === undefined ? {} : { document: options.document }),
    ...(options.window === undefined ? {} : { window: options.window }),
    ...(options.mount === undefined ? {} : { mount: options.mount }),
    ...(options.zIndex === undefined ? {} : { zIndex: options.zIndex }),
  };
  const interaction = new BrowserOverlayInteraction(interactionOptions);
  let surface: BrowserOverlaySurface | undefined;
  try {
    surface = new BrowserOverlaySurface(surfaceOptions);
    return new OverlayAgentController({
      query: options.query,
      ...(options.visualContextQuery === undefined
        ? {}
        : { visualContextQuery: options.visualContextQuery }),
      interaction,
      surface,
      ...(options.now === undefined ? {} : { now: options.now }),
      ...(options.onHover === undefined ? {} : { onHover: options.onHover }),
      ...(options.onSelection === undefined ? {} : { onSelection: options.onSelection }),
      ...(options.onReviewTransition === undefined
        ? {}
        : { onReviewTransition: options.onReviewTransition }),
    });
  } catch (error) {
    interaction.dispose();
    surface?.dispose();
    throw error;
  }
}
