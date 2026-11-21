/** @aiPurpose Expose the bundled listener-free composition from the hosted package. @aiUsage The host owns its HTTP listener and calls the binding with complete external URLs. */
export {createInspectionServiceBinding} from './service.mjs';
export {createServiceLocator, serviceMetadata} from '../../service/build-source.js';

export {createDancingAI} from './local-service.mjs';
