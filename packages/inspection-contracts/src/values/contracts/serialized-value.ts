export type SerializedValue =
  | null
  | boolean
  | number
  | string
  | SerializedValue[]
  | SerializedRecord
  | SerializedMarker;

interface SerializedRecordData {
  readonly [key: string]: SerializedValue;
}

export type SerializedRecord = SerializedRecordData & {
  readonly $type?: never;
};

type SerializedMarkerShape =
  | { readonly $type: "undefined" | "dom-node" | "unsupported" | "max-depth" }
  | { readonly $type: "circular" | "unreadable" | "max-total" | "redacted" }
  | { readonly $type: "bigint" | "symbol" | "function"; readonly value?: string }
  | {
      readonly $type: "number" | "date" | "regexp" | "truncated";
      readonly value: string;
    }
  | {
      readonly $type: "error";
      readonly message: SerializedValue;
      readonly name: SerializedValue;
    }
  | {
      readonly $type: "record";
      readonly entries: {
        readonly key: string;
        readonly value: SerializedValue;
      }[];
      readonly truncated?: string | { readonly $type: "max-total" };
    };

export type SerializedMarker = SerializedMarkerShape & {
  readonly [key: string]: SerializedValue;
};
