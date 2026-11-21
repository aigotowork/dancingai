/** @aiPurpose Render or download already acquired bytes while owning temporary browser URLs. */
import {useEffect, useState} from 'react';
import {canPreviewImage} from './drafts.js';

/** @aiPurpose Turn verified resource bytes into a bounded preview and literal download. @aiUsage The caller has already checked the message/Resource relation; each identity change drops the old URL before rendering. */
export function ResourcePreview({name, mediaType, base64}: {name: string; mediaType: string; base64: string}) {
  const [url, setUrl] = useState<{base64: string; mediaType: string; value: string}>(), [error, setError] = useState(''), [imageError, setImageError] = useState(false);
  useEffect(() => {
    setUrl(undefined); setError(''); setImageError(false);
    let owned: string | undefined;
    try {
      const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
      owned = URL.createObjectURL(new Blob([bytes], {type: canPreviewImage(mediaType) ? mediaType : 'application/octet-stream'}));
      setUrl({base64, mediaType, value: owned});
    } catch {setError('无法解码资源字节，未创建下载。');}
    return () => {if (owned) URL.revokeObjectURL(owned);};
  }, [base64, mediaType]);
  const current = url?.base64 === base64 && url.mediaType === mediaType ? url.value : undefined;
  return <div className="resource-byte-preview">
    {error && <p role="alert">{error}</p>}
    {current && <>{canPreviewImage(mediaType) && !imageError ? <img src={current} alt={`附件预览：${name}`} onError={() => setImageError(true)}/> : <p>{imageError ? '图片不能在浏览器中预览，可下载原文件。' : '此文件不作页面预览，可下载原文件。'}</p>}<a href={current} download={name}>下载附件：{name}</a></>}
  </div>;
}
