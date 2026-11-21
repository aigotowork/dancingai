import type {
  ComponentIndexRecord,
  ComponentInstanceId,
  ComponentOperation,
} from "@dancingai/inspection-contracts/values";
import {
  type FiberLike,
  isFiberLike,
  isObjectLike,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import type { ReactOperationDiscoveryDiagnostic } from "./ReactOperationDiscovery.js";

const DEFAULT_MAX_NODES = 512;

interface FormEvidence {
  readonly id: FormIdRead;
  readonly targets: Partial<Record<"reset" | "submit", FiberLike>>;
  reset: boolean;
  submit: boolean;
}

type FormIdRead =
  | { readonly status: "known"; readonly value: string | undefined }
  | { readonly status: "unsupported" };

interface FormControlEvidence {
  readonly fiber: FiberLike;
  readonly kind: "reset" | "submit";
  readonly ancestorForm: FormEvidence | undefined;
  readonly explicitFormId: string | undefined;
}

interface DisabledFieldsetEvidence {
  firstLegendSeen: boolean;
}

export interface PublicUiOperationAnalyzerOptions {
  readonly maxNodes?: number;
}

export interface PublicUiOperationAnalysis {
  readonly operations: readonly ComponentOperation[];
  readonly diagnostics: readonly ReactOperationDiscoveryDiagnostic[];
}

/** Package-internal execution evidence. It is deliberately not exported from the package root. */
export interface PublicUiOperationEvidence extends PublicUiOperationAnalysis {
  readonly targets: Readonly<Partial<Record<"reset" | "submit", ReactFiberHandle>>>;
}

export type ReactComponentIdForFiber = (fiber: ReactFiberHandle) => ComponentInstanceId | undefined;

/** Infers only explicit, bounded native UI semantics owned by one component boundary. */
export class PublicUiOperationAnalyzer {
  readonly #maxNodes: number;

  constructor(options: PublicUiOperationAnalyzerOptions = {}) {
    this.#maxNodes = normalizeLimit(options.maxNodes, DEFAULT_MAX_NODES);
  }

  analyze(
    component: ComponentIndexRecord,
    fiber: ReactFiberHandle,
    componentIdForFiber?: ReactComponentIdForFiber,
  ): PublicUiOperationAnalysis {
    const evidence = analyzePublicUiOperationEvidence(
      component,
      fiber,
      componentIdForFiber,
      this.#maxNodes,
    );
    return { operations: evidence.operations, diagnostics: evidence.diagnostics };
  }
}

export function analyzePublicUiOperationEvidence(
  component: ComponentIndexRecord,
  fiber: ReactFiberHandle,
  componentIdForFiber: ReactComponentIdForFiber | undefined,
  maxNodes = DEFAULT_MAX_NODES,
): PublicUiOperationEvidence {
  try {
    if (!isFiberLike(fiber)) return unsupported("ui-fiber-layout-unsupported");
    const rootChild = readOptionalFiberLink(fiber, "child");
    if (!rootChild.ok) return unsupported("ui-fiber-layout-unsupported");
    const forms: FormEvidence[] = [];
    const controls: FormControlEvidence[] = [];
    const stack: Array<{
      fiber: FiberLike;
      form: FormEvidence | undefined;
      parentDisabledFieldset: DisabledFieldsetEvidence | undefined;
      disabledFieldsets: readonly DisabledFieldsetEvidence[];
      parent: FiberLike;
    }> = [];
    if (isFiberLike(rootChild.value)) {
      stack.push({
        fiber: rootChild.value,
        form: undefined,
        parentDisabledFieldset: undefined,
        disabledFieldsets: [],
        parent: fiber,
      });
    }
    const visited = new Set<object>();
    let count = 0;

    while (stack.length > 0) {
      const entry = stack.pop();
      if (entry === undefined) continue;
      if (visited.has(entry.fiber)) return unsupported("ui-fiber-layout-unsupported");
      visited.add(entry.fiber);
      count += 1;
      if (count > maxNodes) return unsupported("ui-traversal-limit-exceeded");

      const child = readOptionalFiberLink(entry.fiber, "child");
      const sibling = readOptionalFiberLink(entry.fiber, "sibling");
      const parent = readOptionalFiberLink(entry.fiber, "return");
      if (!child.ok || !sibling.ok || !parent.ok || parent.value !== entry.parent) {
        return unsupported("ui-fiber-layout-unsupported");
      }
      if (isFiberLike(sibling.value)) {
        stack.push({
          fiber: sibling.value,
          form: entry.form,
          parentDisabledFieldset: entry.parentDisabledFieldset,
          disabledFieldsets: entry.disabledFieldsets,
          parent: entry.parent,
        });
      }

      const owner = componentIdForFiber?.(entry.fiber);
      if (owner !== undefined && owner !== component.id) {
        if (entry.parentDisabledFieldset !== undefined) {
          entry.parentDisabledFieldset.firstLegendSeen = true;
        }
        continue;
      }

      const host = readHostElement(entry.fiber);
      if (host.status === "unsupported") return unsupported("ui-fiber-layout-unsupported");
      let childForm = entry.form;
      let childParentDisabledFieldset = entry.parentDisabledFieldset;
      let childDisabledFieldsets = entry.disabledFieldsets;
      if (host.status === "host") {
        if (host.name === "legend") {
          const fieldset = entry.parentDisabledFieldset;
          if (fieldset !== undefined && !fieldset.firstLegendSeen) {
            fieldset.firstLegendSeen = true;
            childDisabledFieldsets = entry.disabledFieldsets.filter(
              (candidate) => candidate !== fieldset,
            );
          }
        }

        let disabledFieldset: DisabledFieldsetEvidence | undefined;
        if (host.name === "fieldset") {
          const disabled = readDisabled(host.props);
          if (disabled === "unsupported") {
            return unsupported("ui-fiber-layout-unsupported");
          }
          if (disabled) {
            disabledFieldset = { firstLegendSeen: false };
            childDisabledFieldsets = [...childDisabledFieldsets, disabledFieldset];
          }
        }

        if (host.name === "form") {
          childForm = { id: readFormId(host.props), targets: {}, submit: false, reset: false };
          forms.push(childForm);
        } else {
          const control = readFormControl(
            host.name,
            host.props,
            entry.disabledFieldsets.length > 0,
          );
          if (control.status === "unsupported") {
            return unsupported("ui-fiber-layout-unsupported");
          }
          if (control.status === "control") {
            controls.push({
              fiber: entry.fiber,
              kind: control.kind,
              ancestorForm: childForm,
              explicitFormId: control.explicitFormId,
            });
          }
        }
        childParentDisabledFieldset = host.name === "fieldset" ? disabledFieldset : undefined;
      }
      if (isFiberLike(child.value)) {
        stack.push({
          fiber: child.value,
          form: childForm,
          parentDisabledFieldset: childParentDisabledFieldset,
          disabledFieldsets: childDisabledFieldsets,
          parent: entry.fiber,
        });
      }
    }

    const ownerResolution = applyFormControls(forms, controls);
    if (ownerResolution !== undefined) return unsupported(ownerResolution);
    const actionable = forms.filter((form) => form.submit || form.reset);
    if (actionable.length > 1) return unsupported("ui-target-ambiguous");
    const form = actionable[0];
    if (form === undefined) return { operations: [], diagnostics: [], targets: {} };
    const operations: ComponentOperation[] = [];
    if (form.submit) operations.push(uiOperation(component.id, "submit", "mutation"));
    if (form.reset) operations.push(uiOperation(component.id, "reset", "local-state"));
    return { operations, diagnostics: [], targets: form.targets };
  } catch {
    return unsupported("ui-fiber-layout-unsupported");
  }
}

type HostRead =
  | { readonly status: "not-host" }
  | { readonly status: "unsupported" }
  | { readonly status: "host"; readonly name: string; readonly props: object };

function readHostElement(fiber: FiberLike): HostRead {
  const tag = readDataProperty(fiber, "tag");
  if (tag.kind === "unsafe") return { status: "unsupported" };
  if (tag.kind !== "value" || tag.value !== 5) return { status: "not-host" };
  const type = readDataProperty(fiber, "type");
  const props = readDataProperty(fiber, "memoizedProps");
  if (
    type.kind !== "value" ||
    typeof type.value !== "string" ||
    props.kind !== "value" ||
    !isObjectLike(props.value)
  ) {
    return { status: "unsupported" };
  }
  return { status: "host", name: type.value.toLowerCase(), props: props.value };
}

type FormControlRead =
  | { readonly status: "none" }
  | { readonly status: "unsupported" }
  | {
      readonly status: "control";
      readonly kind: "reset" | "submit";
      readonly explicitFormId: string | undefined;
    };

function readFormControl(
  tagName: string,
  props: object,
  disabledByFieldset: boolean,
): FormControlRead {
  if (tagName !== "button" && tagName !== "input") return { status: "none" };
  if (disabledByFieldset) return { status: "none" };
  const disabled = readDisabled(props);
  if (disabled === "unsupported") return { status: "unsupported" };
  if (disabled) return { status: "none" };
  const type = readDataProperty(props, "type");
  if (type.kind === "unsafe") return { status: "unsupported" };
  const normalized =
    type.kind === "missing"
      ? tagName === "button"
        ? "submit"
        : "text"
      : typeof type.value === "string"
        ? type.value.toLowerCase()
        : "";
  const kind =
    normalized === "submit" || (tagName === "input" && normalized === "image")
      ? "submit"
      : normalized === "reset"
        ? "reset"
        : undefined;
  if (kind === undefined) return { status: "none" };
  const form = readDataProperty(props, "form");
  if (form.kind === "unsafe") return { status: "unsupported" };
  if (form.kind === "missing" || form.value === null || form.value === undefined) {
    return { status: "control", kind, explicitFormId: undefined };
  }
  return typeof form.value === "string"
    ? { status: "control", kind, explicitFormId: form.value }
    : { status: "unsupported" };
}

function readDisabled(props: object): boolean | "unsupported" {
  const disabled = readDataProperty(props, "disabled");
  if (disabled.kind === "unsafe") return "unsupported";
  if (disabled.kind === "missing") return false;
  if (disabled.value === true) return true;
  if (disabled.value === false || disabled.value === null || disabled.value === undefined) {
    return false;
  }
  return "unsupported";
}

function readFormId(props: object): FormIdRead {
  const id = readDataProperty(props, "id");
  if (id.kind === "unsafe") return { status: "unsupported" };
  if (id.kind === "missing" || id.value === null || id.value === undefined) {
    return { status: "known", value: undefined };
  }
  return typeof id.value === "string"
    ? { status: "known", value: id.value }
    : { status: "unsupported" };
}

function applyFormControls(
  forms: readonly FormEvidence[],
  controls: readonly FormControlEvidence[],
): "ui-fiber-layout-unsupported" | "ui-target-ambiguous" | undefined {
  const explicitIds = new Set(
    controls
      .map((control) => control.explicitFormId)
      .filter((id): id is string => id !== undefined && id.length > 0),
  );
  const formsById = new Map<string, FormEvidence[]>();
  if (explicitIds.size > 0) {
    for (const form of forms) {
      if (form.id.status === "unsupported") return "ui-fiber-layout-unsupported";
      const id = form.id.value;
      if (id === undefined || !explicitIds.has(id)) continue;
      const matches = formsById.get(id) ?? [];
      matches.push(form);
      formsById.set(id, matches);
    }
  }

  for (const control of controls) {
    let owner = control.ancestorForm;
    if (control.explicitFormId !== undefined) {
      if (control.explicitFormId.length === 0) continue;
      const matches = formsById.get(control.explicitFormId);
      if (matches === undefined) continue;
      if (matches.length !== 1) return "ui-target-ambiguous";
      owner = matches[0];
    }
    if (owner !== undefined) {
      owner[control.kind] = true;
      owner.targets[control.kind] ??= control.fiber;
    }
  }
  return undefined;
}

function uiOperation(
  componentId: ComponentInstanceId,
  name: "submit" | "reset",
  safety: "local-state" | "mutation",
): ComponentOperation {
  return {
    id: `${componentId}:ui:${name}`,
    componentId,
    name,
    source: "ui",
    safety,
    description:
      name === "submit"
        ? "Submit the component through its explicit form UI."
        : "Reset the component through its explicit form UI.",
  };
}

function unsupported(code: ReactOperationDiscoveryDiagnostic["code"]): PublicUiOperationEvidence {
  return { operations: [], diagnostics: [{ code, source: "ui" }], targets: {} };
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function readOptionalFiberLink(
  fiber: FiberLike,
  key: "child" | "return" | "sibling",
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  const field = readDataProperty(fiber, key);
  if (field.kind === "unsafe") return { ok: false };
  if (field.kind === "missing") return { ok: true, value: undefined };
  return field.value === null || field.value === undefined || isFiberLike(field.value)
    ? { ok: true, value: field.value }
    : { ok: false };
}

type DataPropertyRead =
  | { readonly kind: "value"; readonly value: unknown }
  | { readonly kind: "missing" }
  | { readonly kind: "unsafe" };

function readDataProperty(value: object, key: PropertyKey): DataPropertyRead {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined) return { kind: "missing" };
    return "value" in descriptor ? { kind: "value", value: descriptor.value } : { kind: "unsafe" };
  } catch {
    return { kind: "unsafe" };
  }
}
