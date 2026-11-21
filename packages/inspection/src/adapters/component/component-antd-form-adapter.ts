import { safeSerialize } from "@dancingai/inspection-contracts/values";
import type {
  AdapterLibraryVersions,
  BoundComponentAdapterContext,
  ComponentAdapter,
  ComponentAdapterContext,
  ComponentAdapterInvocationResult,
  ComponentAdapterMatchResult,
  ComponentOperationInvocation,
  ComponentPublicApi,
  ComponentPublicApiKind,
} from "../contracts.js";
import { satisfiesAdapterVersion } from "../registry/adapter-compatibility.js";
import { selectComponentPublicApi } from "./component-public-api.js";

export interface AntdFormPublicApi {
  readonly getFieldsValue?: (nameList?: unknown) => unknown;
  readonly getFieldValue?: (name: unknown) => unknown;
  readonly validateFields?: (nameList?: unknown) => Promise<unknown> | unknown;
  readonly resetFields?: (fields?: unknown) => void;
  readonly setFieldsValue?: (values: unknown) => void;
  readonly submit?: () => void;
}

const OPERATION_PREFIX = "adapter:antd-form";
const ANTD_FORM_PUBLIC_API_KINDS: readonly ComponentPublicApiKind[] = ["ref", "official-api"];

function isFormApi(value: object): value is AntdFormPublicApi {
  const form = value as AntdFormPublicApi;
  const methods = [
    form.getFieldsValue,
    form.getFieldValue,
    form.validateFields,
    form.resetFields,
    form.setFieldsValue,
    form.submit,
  ];
  return (
    methods.some((method) => typeof method === "function") &&
    methods.every((method) => method === undefined || typeof method === "function")
  );
}

function hasSupportedAntdVersion(version: string | undefined): boolean {
  return version !== undefined && satisfiesAdapterVersion(version, ">=4 <6") === true;
}

function isAntdFormPublicApi(
  publicApi: ComponentPublicApi,
  libraryVersions: AdapterLibraryVersions | undefined,
): boolean {
  return (
    ANTD_FORM_PUBLIC_API_KINDS.includes(publicApi.kind) &&
    hasSupportedAntdVersion(libraryVersions?.antd ?? publicApi.version) &&
    isFormApi(publicApi.handle)
  );
}

function operation(
  componentId: string,
  name: string,
  safety: "read" | "local-state" | "mutation",
  description: string,
  parameters?: { name: string; type: "object" | "array" | "unknown"; required?: boolean }[],
) {
  return {
    id: `${componentId}:${OPERATION_PREFIX}:${name}`,
    componentId,
    name,
    source: "adapter" as const,
    safety,
    description,
    ...(parameters ? { parameters } : {}),
  };
}

function serialize(value: unknown) {
  return safeSerialize(value, {
    maxDepth: 5,
    maxArrayLength: 64,
    maxObjectKeys: 64,
    maxStringLength: 500,
  });
}

export const antdFormAdapter: ComponentAdapter = {
  id: "ecosystem.antd-form",
  name: "Ant Design Form",
  kind: "component",
  compatibility: [
    {
      packageName: "antd",
      versionRange: ">=4 <6",
      notes:
        "Requires documented FormInstance methods and copied installation or handle version evidence.",
      required: true,
    },
  ],
  limitations: [
    "Only the injected FormInstance public methods are exposed; field internals and handlers remain private.",
  ],
  requiredContext: [
    {
      kind: "ref",
      description: "A runtime-owned FormInstance ref plus supported AntD version evidence.",
    },
    {
      kind: "official-api",
      description: "An application-owned FormInstance plus supported AntD version evidence.",
    },
  ],
  match(context: ComponentAdapterContext): ComponentAdapterMatchResult {
    return selectComponentPublicApi(context, {
      acceptedKinds: ANTD_FORM_PUBLIC_API_KINDS,
      description: "supported-version AntD FormInstance",
      isCompatible: (publicApi) => isAntdFormPublicApi(publicApi, context.libraryVersions),
    });
  },
  getOperations(context: BoundComponentAdapterContext) {
    if (!isAntdFormPublicApi(context.publicApi, context.libraryVersions)) return [];
    const form = context.publicApi.handle as AntdFormPublicApi;
    const operations = [];
    if (form.getFieldsValue)
      operations.push(
        operation(
          context.component.id,
          "getFieldsValue",
          "read",
          "Read current form values through FormInstance.getFieldsValue().",
        ),
      );
    if (form.getFieldValue)
      operations.push(
        operation(
          context.component.id,
          "getFieldValue",
          "read",
          "Read one form field through FormInstance.getFieldValue().",
          [{ name: "name", type: "unknown", required: true }],
        ),
      );
    if (form.validateFields)
      operations.push(
        operation(
          context.component.id,
          "validateFields",
          "local-state",
          "Validate fields through FormInstance.validateFields().",
          [{ name: "nameList", type: "array" }],
        ),
      );
    if (form.resetFields)
      operations.push(
        operation(
          context.component.id,
          "resetFields",
          "mutation",
          "Reset fields through FormInstance.resetFields().",
          [{ name: "fields", type: "array" }],
        ),
      );
    if (form.setFieldsValue)
      operations.push(
        operation(
          context.component.id,
          "setFieldsValue",
          "mutation",
          "Set values through FormInstance.setFieldsValue().",
          [{ name: "values", type: "object", required: true }],
        ),
      );
    if (form.submit)
      operations.push(
        operation(
          context.component.id,
          "submit",
          "mutation",
          "Submit through FormInstance.submit().",
        ),
      );
    return operations;
  },
  async invokeOperation(
    invocation: ComponentOperationInvocation,
    context: BoundComponentAdapterContext,
  ): Promise<ComponentAdapterInvocationResult> {
    if (!isAntdFormPublicApi(context.publicApi, context.libraryVersions)) {
      return {
        status: "unsupported",
        diagnostic: {
          code: "PUBLIC_API_INCOMPATIBLE",
          message: "the supported-version AntD FormInstance public API is no longer available",
        },
      };
    }
    const form = context.publicApi.handle as AntdFormPublicApi;
    const name = invocation.operation.name;
    const args = invocation.args ?? [];
    switch (name) {
      case "getFieldsValue":
        if (!form.getFieldsValue) break;
        return { status: "succeeded", value: serialize(form.getFieldsValue(args[0])) };
      case "getFieldValue":
        if (!form.getFieldValue) break;
        return { status: "succeeded", value: serialize(form.getFieldValue(args[0])) };
      case "validateFields":
        if (!form.validateFields) break;
        return { status: "succeeded", value: serialize(await form.validateFields(args[0])) };
      case "resetFields":
        if (!form.resetFields) break;
        form.resetFields(args[0]);
        return { status: "succeeded", value: null };
      case "setFieldsValue":
        if (!form.setFieldsValue) break;
        form.setFieldsValue(args[0]);
        return { status: "succeeded", value: null };
      case "submit":
        if (!form.submit) break;
        form.submit();
        return { status: "succeeded", value: null };
    }
    return {
      status: "unsupported",
      diagnostic: {
        code: "OPERATION_UNAVAILABLE",
        message: "operation is no longer available on the FormInstance",
      },
    };
  },
};

export function antdFormAdapterRegistration() {
  return { manifest: antdFormAdapter, load: () => antdFormAdapter } as const;
}
