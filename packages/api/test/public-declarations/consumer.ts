/** Compile only against emitted public exports in both optional-property modes. */
import {apiContract, type ApiClient} from '@dancingai/api/contract';
import {feedbackServiceContract} from '@dancingai/api/feedback';
import {localFeedbackContract, type LocalFeedbackOperations} from '@dancingai/api/local-feedback';
import {currentFeedbackContract, type CurrentFeedbackOperations} from '@dancingai/api/current-feedback/client';
import type {JsonObject} from '@dancingai/feedback/model';
import {locateInspectionService, readWorkbenchBootstrap, type ServiceRequestOptions} from '@dancingai/api/service';
import {createContextClient} from '@dancingai/api/context';

type ReadMetadata<T> = T extends {state: 'valid'; record: {metadata: infer M}} ? M : never;
type QueryMetadata<T> = T extends {items: readonly (infer Item)[]} ? ReadMetadata<Item> : never;
type LocalMetadata = QueryMetadata<Awaited<ReturnType<LocalFeedbackOperations['read']>>>;
type CurrentMetadata = QueryMetadata<Awaited<ReturnType<CurrentFeedbackOperations['read']>>>;
type NativeMetadata = QueryMetadata<Awaited<ReturnType<ApiClient['feedback']['records']['read']>>>;
type PortableMetadata = ReadMetadata<Awaited<ReturnType<ApiClient['portable']['feedback']['readFeedback']>>['record']>;
type Annotation = Extract<LocalMetadata, {schema: 'feedback-annotation'}>;

// Both omitted fields and authored JSON extensions remain valid.
const omitted: Annotation = {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}};
const extended: Annotation = {...omitted, title: 'Review', priority: 'high', tags: ['review'], original: {values: [1, null, true]}};
const current: CurrentMetadata = extended;
const native: NativeMetadata = extended;
const portable: PortableMetadata = extended;
const json: JsonObject[] = [extended, current, native, portable];

// JSON safety must hold even when exactOptionalPropertyTypes is false.
// @ts-expect-error present undefined is not a JSON metadata field
const invalidKnownField: Annotation = {...omitted, title: undefined};
// @ts-expect-error extensions must remain JSON values
const invalidExtension: Annotation = {...omitted, original: undefined};

// Exercise the real exported values as well as the schema-derived client types.
void apiContract.feedback.records.read;
void feedbackServiceContract.createFeedback;
void localFeedbackContract.read;
void currentFeedbackContract.read;
void json;
void invalidKnownField;
void invalidExtension;

// A real browser Document must continue to satisfy both finite document ports.
// Compile-only: no locator request or Context operation is performed here.
function consumeBrowserService(document: Document) {
  const transport: ServiceRequestOptions = {headers: new Headers({'x-fixture': 'browser'}), credentials: 'same-origin'};
  const bootstrap = readWorkbenchBootstrap(document);
  const location = locateInspectionService({...transport, document});
  const context = createContextClient({...transport, endpoint: 'https://service.example/team/inspection/'});
  void [bootstrap, location, context];
}
void consumeBrowserService;
