/** @aiPurpose Keep attachment attempts owned by their original view even when async replies arrive after navigation. */
import {useCurrentFilesRecovery} from '../presentation.js';
import {useEffect, useRef, useState} from 'react';
import {readAttachmentAttempts, retainAttachmentAttempt, type AttachmentAttempt} from './recovery.js';

/** @aiPurpose Mount one exact recovery journal, without replaying stored inputs. @aiUsage Key the component by root/message identity; reads are not effect receipts and unknown cannot be cleared. */
export function useAttachmentJournal(key: string) {
  const storage = useCurrentFilesRecovery();
  const [initial] = useState(() => {try {return {attempts: readAttachmentAttempts(key, storage), error: ''};} catch (cause) {return {attempts: [], error: String(cause instanceof Error ? cause.message : cause)};}});
  const [attempts, setAttempts] = useState<AttachmentAttempt[]>(initial.attempts), [error, setError] = useState(initial.error), [busy, setBusy] = useState(false);
  const alive = useRef(true), running = useRef(false);
  useEffect(() => {alive.current = true; return () => {alive.current = false;};}, []);
  function retain(attempt: AttachmentAttempt) {
    try {const next = retainAttachmentAttempt(key, attempt, storage); if (alive.current) setAttempts(next);}
    catch (cause) {if (alive.current) setError('无法保留附件操作结果，请先核对原文件；不会重试。'); throw cause;}
  }
  function begin() {
    if (!alive.current || running.current || error || attempts.length) return false;
    running.current = true; setBusy(true); return true;
  }
  function finish() {running.current = false; if (alive.current) setBusy(false);}
  function clear() {
    if (initial.error || running.current || attempts.some(value => value.state === 'unknown')) return;
    try {storage.removeItem(key); setAttempts([]); setError('');}
    catch {setError('无法清除原操作状态，请保留当前结果。');}
  }
  return {attempts, error, busy, alive, retain, begin, finish, clear, blocked: !!error || busy || attempts.length > 0};
}
