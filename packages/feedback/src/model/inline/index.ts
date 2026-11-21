/** @aiPurpose Define compact in-document discussion values without file-address or historical-record coercion. */
/** @aiPurpose Identify a captured target. @aiUsage Edges identify current boundaries and never prove retained middle text. */
export type InlineSelector = {kind: 'file'} | {kind: 'exact'; exact: string; prefix?: string; suffix?: string} | {kind: 'edges'; head: string; tail: string; prefix?: string; suffix?: string};
/** @aiPurpose Locate source text using UTF-16 offsets. @aiUsage Offsets belong only to their original snapshot. */
export type InlineRange = {start: number; end: number};
/** @aiPurpose Carry one compact comment and its original source token ranges. @aiUsage Unknown attributes survive targeted editing; placeholder replies are not posted responses. */
export type InlineRecord = InlineRange & {
  id: string; attributes: Record<string, string>; fields: Record<string, InlineRange>;
  headerEnd: number; bodyRange: InlineRange; body: string; reply?: string; author?: string;
  status: string; selector: InlineSelector; placeholder: boolean;
};
/** @aiPurpose Explain malformed or unsupported material. @aiUsage Never interpret incomplete reading as an empty file. */
export type InlineDiagnostic = InlineRange & {message: string};
/** @aiPurpose Retain a bounded parse of an exact original text. @aiUsage Consumers must recheck text/version before applying edits. */
export type InlineDocument = {
  text: string; records: InlineRecord[]; diagnostics: InlineDiagnostic[]; excluded: InlineRange[];
  blocks: (InlineRange & {safeAfter: boolean})[]; complete: boolean; newline: '\n' | '\r\n';
};
/** @aiPurpose Return a truthful target reading. @aiUsage A located edges result is a fragment association, not exact historical evidence. */
export type InlineLocation = {kind: 'located'; start: number; end: number; fragment: boolean} | {kind: 'file' | 'missing' | 'ambiguous' | 'limited'};
/** @aiPurpose Describe a bounded text replacement. @aiUsage Host applies all edits in one version-checked editor transaction. */
export type InlineEdit = InlineRange & {text: string};
/** @aiPurpose Preserve original input for one explicit modification. @aiUsage Applied or unknown plans must not be retried as a new create. */
export type InlinePlan = {original: string; edits: InlineEdit[]; id: string; root: string};
/** @aiPurpose Report an actionable pre-edit refusal. @aiUsage Throwing during planning has no document effect. */
export class InlineError extends Error {
  constructor(message: string) { super(message); this.name = 'InlineError'; }
}

/** @aiPurpose Resolve every message to one in-document discussion root. @aiUsage Missing parents, cycles and replies to placeholders fail; physical document order remains the timeline order. */
export function inlineRoots(records: readonly InlineRecord[]): Map<string, string> {
  const byId = new Map(records.map(record => [record.id, record])), roots = new Map<string, string>();
  for (const record of records) {
    const seen = new Set<string>(); let current = record;
    while (current.reply && !roots.has(current.id)) {
      if (seen.has(current.id)) throw new InlineError(`回复关系形成循环：${current.id}`);
      seen.add(current.id);
      const parent = byId.get(current.reply);
      if (!parent || parent.placeholder) throw new InlineError(`回复 ${current.id} 的父消息 ${current.reply} 不存在或仍为空模板。`);
      current = parent;
    }
    const root = roots.get(current.id) ?? current.id;
    roots.set(current.id, root); roots.set(record.id, root);
    for (const id of seen) roots.set(id, root);
  }
  return roots;
}
