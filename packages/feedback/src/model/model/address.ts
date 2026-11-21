/** @aiPurpose Identify records carried by a file or a keyed YAML field without filesystem dependencies. */
const key = '[A-Za-z0-9_-]+';
const fragment = new RegExp(`^(?:comments/${key}(?:/replies/${key})?|replies/${key})$`);

/** @aiPurpose Split a current record address into its physical carrier and optional keyed field. @aiUsage Validate the carrier separately; only the declared comments/replies paths are accepted. */
export function currentRecordLocation(address: string): {file: string; field: string[]} {
  const [file, part, extra] = address.split('#');
  if (extra !== undefined || part !== undefined && !fragment.test(part)) throw new Error('Invalid current record fragment.');
  return {file: file!, field: part === undefined ? [] : part.split('/')};
}

/** @aiPurpose Resolve implicit schemas for a nested comment or reply. @aiUsage Source metadata remains compact; readers and writers use the same logical representation. */
export function currentEmbeddedMetadata(file: string, field: string[], value: Record<string, unknown>): Record<string, unknown> {
  return field.at(-2) === 'replies'
    ? {...value, schema: 'feedback-response', thread: value.thread ?? (field.length === 2 ? file : `${file}#${field.slice(0, -2).join('/')}`), reply_to: value.reply_to ?? (field.length === 2 ? file : `${file}#${field.slice(0, -2).join('/')}`)}
    : {...value, schema: 'feedback-annotation'};
}
