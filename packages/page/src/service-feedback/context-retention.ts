/** Convert saved visual uploads into the only accepted HTTP Context capture form. */
import type {ContextCapture} from '@dancingai/inspection-contracts/context';
import type {createContextClient} from '@dancingai/api/context';
import type {createMaterialUploader} from './materials.js';

type ContextClient = ReturnType<typeof createContextClient>;
export function createContextRetention(upload: ReturnType<typeof createMaterialUploader>) {
  const dispatched = new Map<string, Promise<Awaited<ReturnType<ContextClient['importCapture']>>>>();
  return async (capture: ContextCapture, input: {client: ContextClient; binding: string; current: () => boolean; signal: AbortSignal}) => {
    const {visual, ...original} = structuredClone(capture);
    const images = [];
    for (const [index, image] of (visual ?? []).entries()) {
      const {base64, ...metadata} = image;
      const extension = metadata.mediaType === 'image/jpeg' ? 'jpg' : metadata.mediaType.slice('image/'.length);
      const receipt = await upload({name: `context-${index + 1}.${extension}`, mediaType: metadata.mediaType, bytesBase64: base64}, 'context-image', input.current, input.signal);
      images.push({...metadata, resourceId: receipt.resourceId});
    }
    if (!input.current() || input.signal.aborted) throw Error('原反馈连接已变化；未发送位置保存。');
    const request = {capture: {...original, ...(visual ? {visual: images} : {})}};
    const key = JSON.stringify([input.binding, request]);
    let receipt = dispatched.get(key);
    if (!receipt) {
      receipt = input.client.importCapture(request).then(reply => {
        // A definite refusal permits the user's next explicit save. A lost
        // context response is not permission to dispatch the manifest again.
        if (reply.result.state === 'failed' && reply.result.effect === 'none') dispatched.delete(key);
        return reply;
      });
      dispatched.set(key, receipt);
    }
    return receipt;
  };
}
