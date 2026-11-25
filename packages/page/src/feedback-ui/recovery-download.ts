/** @aiPurpose Download exact retained browser data without using a service connection. */

/** @aiPurpose Carry one local recovery copy. @aiUsage Only supply bytes from the selected draft or attempt, never connection settings. */
export type RecoveryFile = {name: string; label: string; raw: string};

/** @aiPurpose Report a storage failure with the retained copies that can still be read. @aiUsage Pass through to a user action without rewriting the store. */
export class DraftRecoveryError extends Error {
  constructor(message: string, readonly files: readonly RecoveryFile[], readonly conflict = false) {super(message);}
}

/** @aiPurpose Download one original on explicit user action. @aiUsage Use the owning Document; preserve lone UTF-16 code units when a browser string cannot round-trip through UTF-8. */
export function downloadRecoveryFile(document: Document, file: RecoveryFile): void {
  const window = document.defaultView!;
  let bytes: BlobPart = file.raw, name = file.name;
  if (/[\uD800-\uDFFF]/u.test(file.raw)) {
    const original = new DataView(new ArrayBuffer(file.raw.length * 2));
    for (let i = 0; i < file.raw.length; i++) original.setUint16(i * 2, file.raw.charCodeAt(i), true);
    bytes = original.buffer; name += '.utf16le';
  }
  const href = window.URL.createObjectURL(new window.Blob([bytes], {type: 'application/octet-stream'}));
  const link = document.createElement('a'); link.href = href; link.download = name;
  document.documentElement.append(link);
  try {link.click();} finally {link.remove(); window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);}
}
