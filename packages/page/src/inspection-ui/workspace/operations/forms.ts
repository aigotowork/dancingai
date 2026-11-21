import type { ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsOperationFormState, DevtoolsOperationParameterDraft } from "./model.js";

export function createOperationForm(operation: ComponentOperation): DevtoolsOperationFormState {
  const fields = Object.freeze(
    (operation.parameters ?? []).map((parameter) =>
      Object.freeze({
        name: parameter.name,
        type: parameter.type,
        required: parameter.required === true,
        text: "",
        validation: "untouched" as const,
      }),
    ),
  );
  return Object.freeze({ operationId: operation.id, fields, valid: fields.length === 0 });
}

export function updateOperationForm(
  form: DevtoolsOperationFormState,
  name: string,
  text: string,
): DevtoolsOperationFormState {
  const fields = form.fields.map((field) =>
    field.name === name ? parseOperationDraft(field, text) : field,
  );
  let lastValueIndex = -1;
  for (let index = fields.length - 1; index >= 0; index -= 1) {
    if (fields[index]?.validation === "valid") {
      lastValueIndex = index;
      break;
    }
  }
  const valid = fields.every((field, index) => {
    if (field.validation === "invalid") return false;
    if (field.required) return field.validation === "valid";
    if (index < lastValueIndex) return field.validation === "valid";
    return (
      field.validation === "valid" ||
      field.validation === "empty" ||
      field.validation === "untouched"
    );
  });
  return Object.freeze({ operationId: form.operationId, fields: Object.freeze(fields), valid });
}

function parseOperationDraft(
  field: DevtoolsOperationParameterDraft,
  text: string,
): DevtoolsOperationParameterDraft {
  const base = { name: field.name, type: field.type, required: field.required, text } as const;
  if (text.length === 0) {
    return Object.freeze({
      ...base,
      validation: field.required ? "invalid" : "empty",
      ...(field.required ? { errorMessage: "Required value" } : {}),
    });
  }
  if (text.length > 2_000) {
    return Object.freeze({ ...base, validation: "invalid", errorMessage: "Value is too long" });
  }
  try {
    let value: unknown;
    switch (field.type) {
      case "string":
        value = text;
        break;
      case "number":
        value = Number(text);
        if (!Number.isFinite(value)) throw new TypeError("Enter a finite number");
        break;
      case "boolean":
        if (text !== "true" && text !== "false") throw new TypeError("Enter true or false");
        value = text === "true";
        break;
      case "object":
        value = JSON.parse(text);
        if (value === null || Array.isArray(value) || typeof value !== "object") {
          throw new TypeError("Enter a JSON object");
        }
        break;
      case "array":
        value = JSON.parse(text);
        if (!Array.isArray(value)) throw new TypeError("Enter a JSON array");
        break;
      case "unknown":
        value = JSON.parse(text);
        break;
    }
    if (!isSerializedValue(value)) throw new TypeError("Enter a bounded JSON value");
    return Object.freeze({ ...base, validation: "valid", parsedValue: value });
  } catch (error) {
    return Object.freeze({
      ...base,
      validation: "invalid",
      errorMessage: error instanceof Error ? error.message : "Invalid value",
    });
  }
}

function isSerializedValue(value: unknown): value is SerializedValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isSerializedValue);
  return (
    typeof value === "object" && value !== null && Object.values(value).every(isSerializedValue)
  );
}
