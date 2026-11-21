/** Finite runtime build surface shared by local and deployed durable service composition. */
export {createAuthenticatedFeedbackBindings} from '../feedback-service/authenticated-bindings.js';
export {readWorkbenchAssets} from '../assets.js';
export {isServiceOrigin} from './origin.js';

export {createProjectContractBinding} from '../sdk/host.js';
export {createFeedbackServiceBinding} from '../feedback-service/binding.js';
export {createContextBinding} from '../context/node.js';
export * from './index.js';
export * from './project-configuration.js';
export {feedbackContextAccess, projectContextResources} from '../context/project-resources.js';
