/** @aiPurpose Decode logical Feedback members once while retaining malformed member diagnostics. */
import type {CurrentDiagnostic, CurrentDocument, JsonObject} from '../../model/model/index.js';
import {parseCurrentFile} from './codec.js';
import {embeddedDocument} from './embedded.js';
import {FileFeedbackError} from './contracts.js';
import {readerFailure} from './reader-io.js';

const known = new Set(['feedback-annotation', 'feedback-response', 'feedback-resource', 'feedback-review']);
const mapping = (value: unknown): value is JsonObject => !!value && typeof value === 'object' && !Array.isArray(value);

/** @aiPurpose Expand only declared comments/replies slots in an already parsed carrier. @aiUsage reserve bounds logical records before allocation; malformed slots keep their original address as a diagnostic. No reference traversal occurs. */
export function readerRecords(parsed: ReturnType<typeof parseCurrentFile>, reserve: () => void): {records: CurrentDocument[]; diagnostics: CurrentDiagnostic[]} {
  const records: CurrentDocument[] = [], diagnostics: CurrentDiagnostic[] = [];
  const carrier = parsed.document.address, schema = parsed.document.metadata.schema;
  const diagnostic = (address: string, message: string) => diagnostics.push({code: 'invalid_document', message, address});
  const visit = (owner: CurrentDocument, field: string[], container: 'comments' | 'replies', next: (document: CurrentDocument, field: string[]) => void) => {
    const items = owner.metadata[container];
    if (items === undefined) return;
    if (!mapping(items)) {diagnostic(owner.address, `${container} must be a keyed mapping.`); return;}
    for (const key of Object.keys(items)) {
      reserve();
      const member = [...field, container, key], address = `${carrier}#${member.join('/')}`;
      if (!/^[A-Za-z0-9_-]+$/.test(key)) {diagnostic(address, 'Embedded record key must use letters, digits, underscore or hyphen.'); continue;}
      try {next(embeddedDocument(parsed, address), member);}
      catch (error) {
        if (error instanceof FileFeedbackError && error.code === 'record_budget_exceeded') throw error;
        diagnostics.push(...(readerFailure(error, address).diagnostics ?? []));
      }
    }
  };
  const replies = (owner: CurrentDocument, field: string[]) => visit(owner, field, 'replies', document => {records.push(document);});
  if (schema === 'feedback-collection') {
    if (parsed.document.metadata.comments === undefined) diagnostic(carrier, 'feedback-collection requires a comments mapping.');
    visit(parsed.document, [], 'comments', (document, field) => {records.push(document); replies(document, field);});
  } else if (typeof schema === 'string' && known.has(schema)) {
    reserve(); records.push(parsed.document);
    if (schema !== 'feedback-resource') replies(parsed.document, []);
  }
  return {records, diagnostics};
}
