/** @aiPurpose Publish a new local output while preserving the distinction between refusal and incomplete write knowledge. */
import {open} from 'node:fs/promises';
/** @aiPurpose Create an explicit output exactly once and report the original path on failure. @aiUsage Caller validates data and cancellation first; a write/close failure leaves the original file and returns unknown without retry or cleanup deletion. */
export async function publishLocalOutput(path: string, bytes: string | Uint8Array, value: unknown, code: number) {
  let file;
  try {file = await open(path, 'wx');}
  catch (error) {return {result: {ok: false, effect: 'none', output: path, error: {message: String(error)}, value}, code: 1};}
  try {
    await file.writeFile(bytes); await file.close();
    return {result: {ok: true, output: path, value}, code};
  } catch (error) {
    await file.close().catch(() => {});
    return {result: {ok: false, effect: 'unknown', output: path, error: {message: String(error)}, value}, code: 3};
  }
}
