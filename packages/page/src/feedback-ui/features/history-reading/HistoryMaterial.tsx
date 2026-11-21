/** @aiPurpose Render exact historical byte results and review slots with usable downloads and visible gaps. */
import {useEffect, useState} from 'react';
import type {FeedbackHistoryReader, HistoryAddress, HistoryResult} from '@dancingai/feedback/history-reading';
import type {ByteManifest} from '@dancingai/feedback/history-model';
import type {HistoryEvidenceWire} from '@dancingai/api/feedback-history';
import {Notice} from '@dancingai/ui';
export type WireEvidence = HistoryEvidenceWire;
export type HistoryExtra = {kind: 'evidence'; result: HistoryResult<WireEvidence>} | {kind: 'review'; result: ReturnType<FeedbackHistoryReader['review']>};
/** @aiPurpose Preserve exact data and distinguish readable content from unavailable material. @aiUsage Bytes are decoded only after an explicit reader request; external URLs remain text and download URLs are released on replacement. */
export function HistoryMaterial({extra, href}: {extra: HistoryExtra; href(address: HistoryAddress): string}) {
  const result = extra.result;
  if (result.status !== 'available') return <Notice tone="warning" title="原材料不可读"><p>{result.description}</p></Notice>;
  if (extra.kind === 'review' && extra.result.status === 'available') return <section><h3>本轮固定成员</h3>{extra.result.value.slots.length ? <ol>{extra.result.value.slots.map((slot, index) => <li key={index}>{slot.result.status === 'available' ? <><a href={href({kind: 'annotation', id: slot.basis.annotationId, version: slot.basis.version})}>{slot.result.value.body.text}</a><p>原正文版本 {slot.basis.version} · 目标版本 {slot.basis.targetRevisionId}</p></> : <p>{slot.basis.annotationId} · {slot.result.description}</p>}</li>)}</ol> : <p>此原轮次尚无提交的固定成员；草稿成员标识保留在原记录中。</p>}</section>;
  if (extra.kind !== 'evidence' || extra.result.status !== 'available') return null;
  const {representation, evidence} = extra.result.value;
  if (representation.kind === 'bytes') return <ByteMaterial value={representation} mediaType={evidence.mediaType}/>;
  const content = representation.content;
  return <section><h3>原证据</h3>{content.kind === 'inline-text' ? <pre>{content.text}</pre> : content.kind === 'external' ? <p>原外部引用：{content.uri}（尚未读取外部内容）</p> : content.kind === 'structured' ? <pre>{JSON.stringify(content.value, null, 2)}</pre> : <p>原证据未提供可读内容。</p>}</section>;
}
function ByteMaterial({value, mediaType}: {value: {base64: string; manifest: ByteManifest}; mediaType: string}) {
  const [url, setUrl] = useState('');
  const bytes = Uint8Array.from(atob(value.base64), char => char.charCodeAt(0));
  useEffect(() => {const url = URL.createObjectURL(new Blob([bytes], {type: mediaType})); setUrl(url); return () => URL.revokeObjectURL(url);}, [value.base64, mediaType]);
  let text: string | undefined;
  const representation = value.manifest.representation;
  if (representation.kind !== 'binary') {try {text = new TextDecoder(representation.encoding, {fatal: true}).decode(bytes);} catch {text = undefined;}}
  return <section><h3>原附件字节</h3><p>{value.manifest.byteLength} 字节 · {value.manifest.digest}</p>{text !== undefined && <pre>{text}</pre>}{mediaType.startsWith('image/') && url && <img src={url} alt="原固定证据" style={{maxWidth: '100%'}}/>}{url && <a href={url} download="original-evidence">下载原字节</a>}</section>;
}
