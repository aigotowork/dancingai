import type {CanvasScene} from '@dancingai/inspection/browser';
import type {PageFeedbackSession} from '../feedback-session/adapter.js';
import {createBrowserId} from '@dancingai/ui/dom';
import {captureCanvasResource} from './capture.js';

/** One immutable original Notes resource carries object facts and optional scene pixels. */
export async function addCanvasFeedback(session: PageFeedbackSession, scene: CanvasScene, id: string) {
  const resource = await captureCanvasResource(scene, id);
  await session.callNotes('addResource', JSON.parse(JSON.stringify({requestId: createBrowserId(), resource})));
}
