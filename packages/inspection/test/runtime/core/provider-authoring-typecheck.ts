import type {
  ComponentOperationProviderRegistration,
  ComponentStateAdapterSlotRegistration,
  ComponentStateCollector,
} from "../../../src/runtime/core/index.js";

// These assertions fail compilation if provider author contracts widen back to unknown.
const invalidCollector: ComponentStateCollector =
  // @ts-expect-error A collector must return a Shared snapshot or a declared outcome.
  () => ({ wrong: true });
const invalidSlot: ComponentStateAdapterSlotRegistration = {
  id: "store",
  // @ts-expect-error Slots cannot publish an arbitrary object.
  collect: () => ({ wrong: true }),
};
const invalidDiscovery: ComponentOperationProviderRegistration = {
  id: "operations",
  // @ts-expect-error Discovery must return descriptors or an explicit failure.
  getOperations: () => ({ wrong: true }),
  invoke: () => ({ status: "succeeded", value: null }),
};
const invalidInvocation: ComponentOperationProviderRegistration = {
  id: "operations",
  getOperations: () => [],
  // @ts-expect-error Invocation success requires a serializable value.
  invoke: () => ({ status: "succeeded" }),
};
void [invalidCollector, invalidSlot, invalidDiscovery, invalidInvocation];
