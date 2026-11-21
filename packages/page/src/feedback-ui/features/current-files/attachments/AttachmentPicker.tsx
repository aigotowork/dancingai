/** @aiPurpose Present unsubmitted file/paste choices with explicit local-draft status. */
import {useId, useState} from 'react';
import {Button} from '../presentation.js';
import type {useAttachmentDrafts} from './drafts.js';

/** @aiPurpose Add files or pasted images without creating server effects. @aiUsage Compose beside an explicit submit action; lock during admission and clear through the owning draft lease. */
export function AttachmentPicker({selection, disabled = false, label = '选择附件'}: {selection: ReturnType<typeof useAttachmentDrafts>; disabled?: boolean; label?: string}) {
  const id = useId();
  return <fieldset className="attachment-picker" disabled={disabled}>
    <legend>{label}</legend>
    <label htmlFor={id}>图片或文件<input id={id} aria-label={label} type="file" multiple onChange={event => {if (event.currentTarget.files) selection.add(event.currentTarget.files); event.currentTarget.value = '';}}/></label>
    <div className="attachment-paste" tabIndex={disabled ? -1 : 0} role="group" aria-label="粘贴图片区域" onPaste={event => {if (!disabled) selection.paste(event);}}>选中此区域后粘贴图片；也可在正文中粘贴。</div>
    {selection.error && <p role="alert">{selection.error}</p>}
    {selection.drafts.length > 0 && <><p>尚未保存 · {selection.drafts.length} 份文件</p><ul>{selection.drafts.map(draft => <li key={draft.id}>
      {draft.preview && <DraftImage src={draft.preview} name={draft.file.name}/>}
      <strong>{draft.file.name}</strong><p>{draft.file.type || 'application/octet-stream'} · {draft.file.size} 字节</p>
      <Button type="button" variant="outline" disabled={disabled} onClick={() => selection.remove(draft.id)}>取消选择：{draft.file.name}</Button>
    </li>)}</ul><Button type="button" variant="outline" disabled={disabled} onClick={selection.clear}>清空所选附件</Button></>}
  </fieldset>;
}

function DraftImage({src, name}: {src: string; name: string}) {
  const [unavailable, setUnavailable] = useState(false);
  return unavailable ? <p>此文件无法在浏览器中预览，仍可作为附件保存。</p> : <img src={src} alt={`未保存预览：${name}`} onError={() => setUnavailable(true)}/>;
}
