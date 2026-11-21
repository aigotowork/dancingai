/** @aiPurpose Borrow only the canonical file operations used by Feedback features across HTTP and extension hosts. */
import type {LocalFeedbackClient} from '@dancingai/api/local-feedback';

/** @aiPurpose Keep transport and permission ownership with the host while exposing finite domain operations. @aiUsage Supply the real immutable binding; scope-fence every call in the host. Missing create/detach capabilities hide or disable those actions, never synthesize success. */
export type CurrentFilesClient = Pick<LocalFeedbackClient,
  'binding' | 'read' | 'responses' | 'materials' | 'resources' | 'readResource' | 'reply' | 'setStatus' | 'importResource' | 'attachResource'>
  & Partial<Pick<LocalFeedbackClient, 'createAnnotation' | 'detachResource'>>;
/** @aiPurpose Require actual creation support only where a new feedback composer is mounted. @aiUsage Existing-message reading and replying need no creation permission. */
export type CurrentFilesComposerClient = CurrentFilesClient & Required<Pick<CurrentFilesClient, 'createAnnotation'>>;
