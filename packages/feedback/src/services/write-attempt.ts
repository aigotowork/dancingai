/** @aiPurpose Preserve unknown effects when a borrowed mutation port throws instead of returning a write result. */
import type {CurrentWriteResult} from '../model/model/index.js';

/** @aiPurpose Observe exactly one mutation attempt without replay or compensation. @aiUsage Invoke immediately around a writer call; a thrown error cannot prove that the attempted address stayed unchanged. */
export async function writeAttempt<T>(address: string, action: () => Promise<CurrentWriteResult<T>>): Promise<CurrentWriteResult<T>> {
  try {return await action();}
  catch (error) {return {ok: false, effect: 'unknown', error: {code: 'io_error', address, message: error instanceof Error ? error.message : String(error)}};}
}
