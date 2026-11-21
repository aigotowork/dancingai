import type { SerializedMarker, SerializedRecord, SerializedValue } from "../../dist/values/index.js";

const record: SerializedRecord = { visible: true };
const value: SerializedValue = record.visible;
const marker: SerializedMarker = { $type: "unsupported" };
const preview: SerializedValue = marker;

// @ts-expect-error Serializer marker keys are not ordinary record data.
const collision: SerializedRecord = { $type: "unsupported" };

void value;
void marker;
void preview;
void collision;
