import { antdFormAdapterRegistration } from "./component/component-antd-form-adapter.js";
import { reactQueryAdapterRegistration } from "./state/state-react-query-adapter.js";
import { zustandAdapterRegistration } from "./state/state-zustand-adapter.js";
import { cssModulesAdapterRegistration } from "./style/style-css-modules-adapter.js";
import { tailwindAdapterRegistration } from "./style/style-tailwind-adapter.js";

/**
 * @aiPurpose Provide the existing lazy registrations for representative ecosystem adapters.
 * @aiUsage Register these entries on an installation-owned AdapterRegistry; adapter loading stays lazy.
 */
export const representativeAdapterRegistrations = [
  zustandAdapterRegistration(),
  reactQueryAdapterRegistration(),
  antdFormAdapterRegistration(),
  tailwindAdapterRegistration(),
  cssModulesAdapterRegistration(),
] as const;
