import type { BrowserCollectorOptions, ReversibleCollector } from "./contracts.js";
import { BrowserErrorCollector } from "./error/ErrorCollector.js";
import {
  BrowserInteractionRecorder,
  type InteractionRecorderOptions,
} from "./interaction/InteractionRecorder.js";
import {
  BrowserNavigationCollector,
  type NavigationCollectorOptions,
} from "./navigation/NavigationCollector.js";
import { BrowserNetworkRecorder } from "./network/NetworkRecorder.js";

export interface BrowserCollectorsOptions
  extends BrowserCollectorOptions,
    Pick<InteractionRecorderOptions, "resolveComponent" | "componentResolver" | "eventTypes">,
    Pick<NavigationCollectorOptions, "navigationSink"> {}

/** One ownership boundary for all browser hooks used by a client composition root. */
export class BrowserCollectors implements ReversibleCollector {
  readonly #collectors: readonly ReversibleCollector[];
  #disposed = false;

  constructor(options: BrowserCollectorsOptions = {}) {
    this.#collectors = [
      new BrowserErrorCollector(options),
      new BrowserNetworkRecorder(options),
      new BrowserInteractionRecorder(options),
      new BrowserNavigationCollector(options),
    ];
  }

  get installed(): boolean {
    return !this.#disposed && this.#collectors.every((collector) => collector.installed);
  }

  install(): void {
    if (this.#disposed || this.installed) return;
    const installed: ReversibleCollector[] = [];
    try {
      for (const collector of this.#collectors) {
        collector.install();
        installed.push(collector);
      }
    } catch (error) {
      for (const collector of installed.reverse()) collector.dispose();
      this.#disposed = true;
      throw error;
    }
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    for (const collector of [...this.#collectors].reverse()) collector.dispose();
  }
}

export function createBrowserCollectors(options: BrowserCollectorsOptions = {}): BrowserCollectors {
  return new BrowserCollectors(options);
}

export const createBrowserEvidenceCollectors = createBrowserCollectors;
