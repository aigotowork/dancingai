import type { InteractionTargetSummary, InteractionType } from "@dancingai/inspection-contracts/values";
import type { BrowserCollectorOptions, ReversibleCollector } from "../contracts.js";
import {
  bounded,
  cloneAndFreeze,
  DiagnosticReporter,
  defaultIdFactory,
  emitSafely,
  emitTimeline,
  normalizeLimits,
  safeComponentId,
  toSerialized,
} from "../internal.js";
import { CollectorLifecycle } from "../lifecycle.js";
import {
  type BrowserRealm,
  type ComponentAttribution,
  type ComponentAttributionResolver,
  getDefaultBrowserRealm,
} from "../realm.js";

/** Injected current association seam; Runtime Browser never reads Fiber. */
export interface ComponentInteractionResolver {
  resolveComponentFromElement(element: Element): ComponentAttribution;
}

/** Producer-only capture contract; raw Events never cross this boundary. */
export interface InteractionRecorder extends ReversibleCollector {}

export interface InteractionRecorderOptions extends BrowserCollectorOptions {
  readonly resolveComponent?: ComponentAttributionResolver;
  readonly componentResolver?: ComponentInteractionResolver;
  readonly eventTypes?: readonly InteractionType[];
}

const EVENT_NAMES: Readonly<Record<InteractionType, string>> = {
  click: "click",
  "double-click": "dblclick",
  input: "input",
  change: "change",
  submit: "submit",
  "key-down": "keydown",
  "pointer-down": "pointerdown",
};

const DEFAULT_EVENT_TYPES = Object.keys(EVENT_NAMES) as InteractionType[];

/** Bounded interaction producer. Raw events and nodes remain synchronous locals. */
export class BrowserInteractionRecorder implements InteractionRecorder {
  readonly #realm: BrowserRealm | undefined;
  readonly #sink: InteractionRecorderOptions["interactionSink"];
  readonly #timelineSink: InteractionRecorderOptions["timelineSink"];
  readonly #resolver: ComponentAttributionResolver | undefined;
  readonly #now: () => number;
  readonly #idFactory: (kind: string) => string;
  readonly #limits: ReturnType<typeof normalizeLimits>;
  readonly #eventTypes: readonly InteractionType[];
  readonly #diagnostics: DiagnosticReporter;
  readonly #lifecycle: CollectorLifecycle;

  constructor(options: InteractionRecorderOptions = {}) {
    this.#realm = options.realm ?? getDefaultBrowserRealm();
    this.#sink = options.interactionSink;
    this.#timelineSink = options.timelineSink;
    this.#resolver =
      options.resolveComponent ??
      (options.componentResolver === undefined
        ? undefined
        : (element) =>
            options.componentResolver?.resolveComponentFromElement(element) ?? {
              status: "unavailable",
            });
    this.#now = options.now ?? Date.now;
    this.#idFactory = options.idFactory ?? defaultIdFactory;
    this.#limits = normalizeLimits(options.limits);
    this.#eventTypes = normalizeEventTypes(options.eventTypes);
    this.#diagnostics = new DiagnosticReporter(options.diagnostics);
    this.#lifecycle = new CollectorLifecycle(this.#diagnostics);
  }

  get installed(): boolean {
    return this.#lifecycle.installed;
  }

  install(): void {
    if (this.#lifecycle.installed || this.#lifecycle.disposed) return;
    const realm = this.#realm;
    if (realm === undefined)
      throw new Error("A browser realm is required to install interaction collection");
    this.#lifecycle.install((register) => {
      for (const type of this.#eventTypes) {
        const eventName = EVENT_NAMES[type];
        const listener = (event: Event): void => {
          try {
            this.#capture(type, event);
          } catch (error) {
            this.#diagnostics.report(error, `interaction.${type}`);
          }
        };
        realm.global.addEventListener(eventName, listener, { capture: true, passive: true });
        register(() => realm.global.removeEventListener(eventName, listener, { capture: true }));
      }
    });
  }

  dispose(): void {
    this.#lifecycle.dispose();
  }

  #capture(type: InteractionType, event: Event): void {
    if (this.#lifecycle.disposed) return;
    const element = asElement(event.target);
    const target = element === undefined ? undefined : summarizeTarget(element, this.#limits);
    const componentId = element === undefined ? undefined : this.#resolveComponentId(element);
    const key =
      type === "key-down" ? safeKey((event as KeyboardEvent).key, this.#limits.key) : undefined;
    const pointerButton =
      type === "pointer-down" || type === "click" || type === "double-click"
        ? safePointerButton((event as MouseEvent).button)
        : undefined;
    const record = cloneAndFreeze({
      id: this.#idFactory("interaction"),
      type,
      timestamp: this.#now(),
      ...(componentId === undefined ? {} : { componentId }),
      ...(target === undefined ? {} : { target }),
      ...(key === undefined ? {} : { key }),
      ...(pointerButton === undefined ? {} : { pointerButton }),
    });
    emitSafely(this.#sink, record, this.#diagnostics);
    emitTimeline(
      this.#timelineSink,
      {
        id: record.id,
        type: "interaction",
        ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
        timestamp: record.timestamp,
      },
      toSerialized(record, this.#limits),
      this.#diagnostics,
    );
  }

  #resolveComponentId(element: Element): string | undefined {
    const resolver = this.#resolver;
    if (resolver === undefined) return undefined;
    let result: ComponentAttribution;
    try {
      result = resolver(element);
    } catch (error) {
      this.#diagnostics.report(error, "component attribution");
      return undefined;
    }
    if (result.status !== "ok" || result.component === undefined) return undefined;
    return safeComponentId(result.component.id);
  }
}

export type InteractionRecorderPort = InteractionRecorder;

export function createInteractionRecorder(
  options: InteractionRecorderOptions = {},
): BrowserInteractionRecorder {
  return new BrowserInteractionRecorder(options);
}

function normalizeEventTypes(
  eventTypes: readonly InteractionType[] | undefined,
): readonly InteractionType[] {
  const input = eventTypes ?? DEFAULT_EVENT_TYPES;
  const unique = new Set<InteractionType>();
  for (const type of input) {
    if (type in EVENT_NAMES) unique.add(type);
  }
  return [...unique];
}

function asElement(target: EventTarget | null): Element | undefined {
  if (target === null || typeof target !== "object") return undefined;
  const candidate = target as { nodeType?: unknown; tagName?: unknown };
  return candidate.nodeType === 1 && typeof candidate.tagName === "string"
    ? (target as Element)
    : undefined;
}

function summarizeTarget(
  element: Element,
  limits: ReturnType<typeof normalizeLimits>,
): Readonly<InteractionTargetSummary> {
  const role = safeAttribute(element, "role", limits.text);
  const inputType = safeAttribute(element, "type", limits.text);
  const elementId = safeAttribute(element, "id", limits.targetId);
  return cloneAndFreeze({
    tagName: bounded(element.tagName.toLowerCase(), limits.text),
    ...(role === undefined ? {} : { role }),
    ...(inputType === undefined ? {} : { inputType }),
    ...(elementId === undefined ? {} : { elementId }),
  });
}

function safeAttribute(element: Element, name: string, max: number): string | undefined {
  try {
    const value = element.getAttribute(name);
    return value === null || value.length === 0 ? undefined : bounded(value, max);
  } catch {
    return undefined;
  }
}

function safeKey(value: unknown, max: number): string | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;
  return value.length === 1 ? "[printable]" : bounded(value, max);
}

function safePointerButton(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 5
    ? value
    : undefined;
}
