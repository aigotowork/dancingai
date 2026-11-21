/** @aiPurpose Read saved page observation facts independently of canonical message attachments. */
import type {CurrentFilesClient} from './client-contract.js';
import {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import type {LocalFeedbackSavedPage} from '@dancingai/api/local-feedback';

/** @aiPurpose Preserve original page provenance and acquisition gaps without a second attachment list. @aiUsage MessageResources owns canonical resources and bytes; this reads no live page or material payload. */
export function SavedMaterials({client, address, refresh, renderObservation}: {client: CurrentFilesClient; address: string; refresh: number; renderObservation?(saved: LocalFeedbackSavedPage): ReactNode}) {
  const [saved, setSaved] = useState<LocalFeedbackSavedPage | null>(), [error, setError] = useState('');
  useEffect(() => {
    let active = true; setSaved(undefined); setError('');
    void client.materials({address}).then(value => {if (active) setSaved(value);}).catch(cause => {if (active) setError(String(cause.message ?? cause));});
    return () => {active = false;};
  }, [client, address, refresh]);
  if (saved === null) return null;
  if (saved && renderObservation) return <>{renderObservation(saved)}</>;
  return <section aria-label="保存的页面现场"><h3>保存的页面现场</h3>{error ? <p role="alert">现场描述读取失败：{error}</p> : !saved ? <p role="status">正在读取保存的现场描述…</p> : <>
    <p>保存时页面：{saved.document.url}</p><p>观察时间：{saved.observation.capturedAt}</p>
    {saved.gaps.map((gap, index) => <p key={index} role="alert">保存缺口：{gap}</p>)}
    <details><summary>保存时的选择与现场描述</summary><pre>{JSON.stringify(saved.observation, null, 2)}</pre></details>
  </>}</section>;
}
