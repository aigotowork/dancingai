/** @aiPurpose Bind deterministic import identities to one storage instance without duplicating batch policy. */
import type {CurrentBytesStore, CurrentDocumentReader, CurrentDocumentWriter, JsonValue} from '../../model/model/index.js';

/** Pure placement over the selected instance. Keys are opaque SHA-256 stems supplied by the shared model. */
export interface ImportPlacement {
  /** Stable JSON configuration identity; a changed instance or policy invalidates prior previews. */
  readonly identity: JsonValue;
  place(input: {directory: string; recordKey: string; resourceKey: string}): {address: string; resource: string; bytes: string};
  reference(from: string, to: string): string;
  resourceLocation(resource: string, bytes: string): {file: string} | {blob: string};
}

/** Fresh admitted reads and exclusive creates; the owner serializes submission and retains lifetime. */
export type CurrentImportPorts = {placement: ImportPlacement; reader: CurrentDocumentReader;
  writer: Pick<CurrentDocumentWriter, 'create'>; bytes: CurrentBytesStore};
