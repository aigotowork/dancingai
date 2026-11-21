/** @aiPurpose Own temporary browser files and image URLs until explicit resource submission. */
import {createCompactId} from '@dancingai/ui/dom';
import {useEffect, useRef, useState} from 'react';
import type {ClipboardEvent} from 'react';
import {prepareLocalFeedbackResource} from '@dancingai/api/local-feedback';
import type {LocalFeedbackImportInput} from '@dancingai/api/local-feedback';

/** @aiPurpose Hold selected bytes separately from persisted Resource identity. @aiUsage Never serialize File/object URLs as saved resources; clearing or unmounting releases every URL. */
export type AttachmentDraft = {id: string; file: File; preview?: string};

/** @aiPurpose Restrict inline previews to inert raster image formats while allowing arbitrary file storage. @aiUsage Unsupported types remain downloadable after saving; they are never evaluated or embedded as HTML. */
export function canPreviewImage(mediaType: string): boolean {return ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'].includes(mediaType);}

/** @aiPurpose Convert one chosen file to transport data without executing its contents. @aiUsage The caller fences the asynchronous completion before admitting a write. */
export async function readDraftBytes(file: File): Promise<LocalFeedbackImportInput> {
  return prepareLocalFeedbackResource({name: file.name, mediaType: file.type || 'application/octet-stream', bytes: new Uint8Array(await file.arrayBuffer())});
}

/** @aiPurpose Lease draft previews to the mounted composer. @aiUsage Navigation cancels local selection; no upload is caused by selecting or pasting files. */
export function useAttachmentDrafts({maxBytes, maxCount = 12}: {maxBytes: number; maxCount?: number}) {
  const [drafts, setDrafts] = useState<AttachmentDraft[]>([]), [error, setError] = useState('');
  const owned = useRef(new Map<string, AttachmentDraft>());
  useEffect(() => () => {for (const draft of owned.current.values()) if (draft.preview) URL.revokeObjectURL(draft.preview); owned.current.clear();}, []);
  function add(files: Iterable<File>) {
    const issues: string[] = [];
    for (const file of files) {
      if (owned.current.size >= maxCount) {issues.push(`一次最多选择 ${maxCount} 份文件。`); break;}
      if (file.size > maxBytes) {issues.push(`${file.name} 超过单份 ${maxBytes} 字节限制。`); continue;}
      const id = createCompactId(), preview = canPreviewImage(file.type) ? URL.createObjectURL(file) : undefined;
      owned.current.set(id, {id, file, ...(preview ? {preview} : {})});
    }
    setDrafts([...owned.current.values()]); setError(issues.join(' '));
  }
  function remove(id: string) {
    const draft = owned.current.get(id); if (draft?.preview) URL.revokeObjectURL(draft.preview);
    owned.current.delete(id); setDrafts([...owned.current.values()]);
  }
  function clear() {for (const id of [...owned.current.keys()]) remove(id); setError('');}
  function paste(event: ClipboardEvent) {
    const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault(); add(files);
  }
  return {drafts, error, add, remove, clear, paste};
}
