/** @aiPurpose Compose the real Page as an ordinary development subject beside its own inspection tools. */
import {mountDancingAI} from '../react/dancingai-mount.js';

/** @aiPurpose Develop Page UI using one injected Runtime and the original feedback service. @aiUsage Mount into a sized ordinary page container; dispose on replacement or HMR. The subject owns isolated scratch; the observer keeps normal feedback persistence. */
export function mountDancingAIDevelopment(parent: HTMLElement, options: {initialTask?: 'feedback' | 'runtime' | 'html' | 'css'} = {}) {
  return mountDancingAI({document: parent.ownerDocument, development: {parent, initialTask: options.initialTask}});
}
