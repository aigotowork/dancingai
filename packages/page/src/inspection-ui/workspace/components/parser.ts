/** @aiPurpose Freeze canonical component summaries and source locations for shared readers. */
import type { ComponentSourceLocation, ComponentSummary } from "@dancingai/inspection-contracts/protocol";
import { isRuntimeInfo, PROTOCOL_VERSION } from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError } from "../failure.js";
import type { ComponentRuntimeInfo } from "./contracts.js";
import type { DevtoolsComponentSource, DevtoolsComponentSummary } from "./model.js";

/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Call only after canonical component-result validation. */
export function freezeComponents(
  components: readonly ComponentSummary[],
): readonly DevtoolsComponentSummary[] {
  return Object.freeze(components.map(freezeComponent));
}

/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Call only after canonical source-result validation. */
export function freezeSource(source: ComponentSourceLocation): DevtoolsComponentSource {
  return Object.freeze({ ...source });
}

function freezeComponent(component: ComponentSummary): DevtoolsComponentSummary {
  return Object.freeze({
    ...component,
    flags: Object.freeze({ ...component.flags }),
    ...(component.meta === undefined
      ? {}
      : {
          meta: Object.freeze({
            ...component.meta,
            ...(component.meta.tags === undefined
              ? {}
              : { tags: Object.freeze([...component.meta.tags]) }),
          }),
        }),
    ...(component.source === undefined ? {} : { source: freezeSource(component.source) }),
  });
}

/** @aiPurpose Preserve the canonical component reading model.
 * @aiUsage Validate untrusted RuntimeInfo against the current Protocol before admitting reads. */
export function parseRuntimeInfo(value: unknown): ComponentRuntimeInfo {
  if (!isRuntimeInfo(value)) {
    throw applicationValidationError(`Invalid runtime info response for ${PROTOCOL_VERSION}`);
  }
  return Object.freeze({
    protocolVersion: PROTOCOL_VERSION,
    appName: value.appName,
    componentCount: value.componentCount,
    capabilities: Object.freeze([...value.capabilities]),
    ...(value.route === undefined ? {} : { route: value.route }),
    ...(value.url === undefined ? {} : { url: value.url }),
  });
}
