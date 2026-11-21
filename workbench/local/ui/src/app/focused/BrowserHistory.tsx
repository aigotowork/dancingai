/** @aiPurpose Expose bounded original same-origin drafts and command pointers as local retained text without execution or rewriting. */
import {useEffect, useState} from 'react';
import {Button, Notice} from '@dancingai/ui';
type Entry = {storage: 'localStorage' | 'sessionStorage'; key: string; raw: string};
const originalKey = (key: string) => key.startsWith('icomment:review-command:') || key.startsWith('icomment:review-draft:') || key.startsWith('["icomment.discussion.v1",');
/** @aiPurpose Let the user inspect/export original browser input without granting server authority. @aiUsage Only this origin/profile/tab is readable; values stay raw, unknown outcomes stay unknown. */
export function BrowserHistory() {
  const [entries, setEntries] = useState<Entry[]>(), [error, setError] = useState(''), [download, setDownload] = useState<string>();
  useEffect(() => {if (!entries) return; const url = URL.createObjectURL(new Blob([JSON.stringify({origin: window.location.origin, entries}, null, 2)], {type: 'application/json'})); setDownload(url); return () => URL.revokeObjectURL(url);}, [entries]);
  function inspect() {
    const found: Entry[] = []; let bytes = 0;
    try {
      for (const storage of ['localStorage', 'sessionStorage'] as const) {
        const store = window[storage]; if (store.length > 10000) throw new Error('此浏览器资料条目超过读取预算；原内容未改变。');
        for (let i = 0; i < store.length; i++) {const key = store.key(i); if (!key || !originalKey(key)) continue; const raw = store.getItem(key); if (raw === null) continue; bytes += new TextEncoder().encode(key + raw).length; if (found.length >= 256 || bytes > 2097152) throw new Error('原草稿超过256条或2 MiB的本地读取预算；原内容未改变。'); found.push({storage, key, raw});}
      }
      setEntries(found); setError('');
    } catch (error) {setEntries(undefined); setError(String(error));}
  }
  return <section><h3>本浏览器留下的输入</h3><p>在原来的浏览器、来源地址和标签页读取原草稿与操作引用。它们是本地保留内容，不代表服务端已保存；不会提交到新反馈。</p><Button onClick={inspect}>读取本浏览器原输入</Button>
    {error && <Notice title="原浏览器输入不可读" tone="warning">{error}</Notice>}
    {entries && <><p>找到 {entries.length} 条原输入。{download && <a href={download} download="original-feedback-browser-input.json">导出原输入副本</a>}</p>{entries.map(entry => <details key={entry.storage + entry.key}><summary>{entry.storage} · {entry.key}</summary><pre>{entry.raw}</pre></details>)}</>}
  </section>;
}
