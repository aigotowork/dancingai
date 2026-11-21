/** Shared target exclusion for local selection and the optional full HTML host. */
import {screenshotObserverRoots} from '../../screenshot/scene.js';

export const htmlTools = screenshotObserverRoots;
export const isHtmlTool = (element: Element) => !!element.closest(htmlTools);
