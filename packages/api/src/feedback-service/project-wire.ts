/** Project HTTP representation. The shared provider owns storage identities and mutation receipts. */
import {z} from 'zod';
import {oc} from '@orpc/contract';
import {feedbackSchemas, feedbackServiceContract, type FeedbackOperationMeta} from './schema.js';
import type {FeedbackServiceDiscovery} from './contract.js';

export class FeedbackProjectIdentityError extends TypeError {}

type RecordValue = Record<string, any>;
const object = (value: unknown): RecordValue => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Expected Feedback object');
  return value as RecordValue;
};
const projectIdentity = z.string().min(1).max(64);
const inspection = z.union([
  feedbackSchemas.inspection.options[0].extend({feedbackExport: feedbackSchemas.inspection.options[0].shape.feedbackExport.unwrap().omit({spaceId: true}).optional()}),
  feedbackSchemas.inspection.options[1].omit({spaceBindings: true}),
]);
export const projectDiscoverySchema = feedbackSchemas.discovery.omit({spaces: true, inspection: true}).extend({
  project: feedbackSchemas.discovery.shape.spaces.element.extend({capabilities: feedbackSchemas.capabilities.extend({read: z.boolean()})}),
  inspection: inspection.optional(),
});
export type ProjectDiscovery = z.infer<typeof projectDiscoverySchema>;

function links(value: RecordValue, projectId: string, toWire: boolean): RecordValue {
  const mapLinks = (input: RecordValue) => !Array.isArray(input.contextRefs) ? input : {...input, contextRefs: input.contextRefs.map((link: RecordValue) => {
    const {projectId: retained, ...reference} = object(link.reference);
    if (toWire ? retained !== undefined && retained !== projectId : retained !== projectId) throw new TypeError('Context belongs to a different project');
    return {...link, reference: toWire ? {...reference, projectId} : reference};
  })};
  return Array.isArray(value.conversations) ? {...value, conversations: value.conversations.map((item: RecordValue) =>
    !Array.isArray(item.comments) ? item : {...item, comments: item.comments.map(mapLinks)})} : mapLinks(value);
}

function checkBuild(input: RecordValue, projectId: string) {
  const check = (value: unknown) => {
    if (value !== undefined && object(value).projectId !== projectId) throw new TypeError('Source build belongs to a different project');
  };
  check(input.build); check(input.filter?.sourceBuild); check(input.sourceBuild);
  if (Array.isArray(input.conversations)) for (const conversation of input.conversations) if (Array.isArray(conversation.comments))
    for (const comment of conversation.comments) {
      check(comment.sourceBuild);
      if (Array.isArray(comment.sourceCapture?.positions)) for (const position of comment.sourceCapture.positions)
        check(position.evidence?.build);
    }
}

export function projectRequest(method: string, value: unknown, projectId: string, toWire: boolean): RecordValue {
  const {spaceId, ...original} = object(value);
  if (spaceId !== undefined && (!toWire || spaceId !== projectId)) throw new FeedbackProjectIdentityError('Request project differs from the selected project');
  const input = links(original, projectId, toWire);
  checkBuild(input, projectId);
  if (method === 'source-build-feedback-progress') {
    if (input.projectId !== undefined && (!toWire || input.projectId !== projectId)) throw new FeedbackProjectIdentityError('Invalid build project selector');
    if (toWire) delete input.projectId; else input.projectId = projectId;
  }
  return toWire || method === 'discovery' ? input : {...input, spaceId: projectId};
}

export function projectResult(value: unknown, projectId: string, serverId: string, toWire: boolean, method = ''): RecordValue {
  const input = object(value);
  const {spaceId, projectId: resultProject, serverId: resultServer, originalRequest, ...fields} = input;
  if (toWire ? spaceId !== undefined && spaceId !== projectId || resultProject !== undefined && resultProject !== projectId || resultServer !== undefined && resultServer !== serverId
    : resultProject !== projectId || resultServer !== serverId || spaceId !== undefined) throw new FeedbackProjectIdentityError('Response project changed');
  if (originalRequest !== undefined) fields.originalRequest = projectRequest(method, originalRequest, projectId, toWire);
  const mapStoredContexts = (record: unknown) => {
    if (!record || typeof record !== 'object') return record;
    const document = (record as RecordValue).record;
    const marker = document?.metadata?.feedbackService;
    if (!Array.isArray(marker?.contextRefs)) return record;
    const contextRefs = marker.contextRefs.map((link: RecordValue) => {
      const {projectId: retained, ...reference} = object(link.reference);
      if (!toWire && retained !== undefined && retained !== projectId) throw new TypeError('Stored Context belongs to a different project');
      return {...link, reference: toWire ? {...reference, projectId} : reference};
    });
    return {...record, record: {...document, metadata: {...document.metadata, feedbackService: {...marker, contextRefs}}}};
  };
  if (fields.record !== undefined) fields.record = mapStoredContexts(fields.record);
  if (fields.state === 'found' && method === 'request') fields.result = projectResult(fields.result, projectId, serverId, toWire, 'receipt');
  if (method === 'contexts' && Array.isArray(fields.items)) fields.items = fields.items.map((item: RecordValue) => {
    const {projectId: retained, ...rest} = item;
    if (!toWire && retained !== projectId) throw new TypeError('Context project changed');
    return toWire ? {...rest, projectId} : rest;
  });
  if (toWire) return {...fields, serverId, projectId};
  const scoped = ['feedback', 'feedback-subject', 'feedback-discussion', 'feedback-source-positions', 'source-builds', 'source-build-feedback-progress', 'attachments', 'page-feedback', 'material', 'observe-current', 'report-handling', 'decide-handling', 'submit', 'close-source-build-feedback'].includes(method)
    || ['create', 'reply', 'status'].includes(method) && fields.state === 'saved'
    || method === 'receipt' && ('requestId' in fields || fields.state === 'saved' || !!fields.originalRequest && (Array.isArray(fields.originalRequest.conversations) || !!fields.originalRequest.build || 'explanation' in fields.originalRequest || !('body' in fields.originalRequest || 'status' in fields.originalRequest)));
  if (['source-builds', 'source-build-feedback-progress'].includes(method) && (method !== 'source-builds' || fields.state === 'available')) fields.projectId = projectId;
  return scoped ? {...fields, serverId, spaceId: projectId} : fields;
}

export function discloseProject(discovery: FeedbackServiceDiscovery, projectId: string, read: boolean): ProjectDiscovery {
  const {spaces, inspection: current, ...fields} = discovery;
  const project = spaces.find(space => space.id === projectId);
  if (!project) throw new TypeError('Project is unavailable');
  let access;
  if (current?.mode === 'authenticated') {
    const {spaceBindings: _, ...native} = current; access = native;
  } else if (current?.mode === 'local') {
    const {feedbackExport, ...local} = current;
    if (feedbackExport) {const {spaceId: _, ...retained} = feedbackExport; access = {...local, feedbackExport: retained};}
    else access = local;
  }
  return projectDiscoverySchema.parse({...fields, project: {...project, capabilities: {...project.capabilities, read}}, ...(access ? {inspection: access} : {})});
}

/** Keep on-device controllers and the provider on their existing receipt and storage types. */
export function openProjectDiscovery(value: ProjectDiscovery): FeedbackServiceDiscovery & {project: ProjectDiscovery['project']} {
  const {project, inspection, ...fields} = value;
  const {read: _, ...capabilities} = project.capabilities;
  return {...fields, project, spaces: [{id: project.id, name: project.name, capabilities}], ...(inspection ? {inspection: inspection.mode === 'authenticated'
    ? {...inspection, spaceBindings: [{spaceId: project.id, projectId: project.id}]}
    : {...inspection, ...(inspection.feedbackExport ? {feedbackExport: {...inspection.feedbackExport, spaceId: project.id}} : {})} as FeedbackServiceDiscovery['inspection']} : {})};
}

/** Generate the HTTP contract from the same operation declarations that execute the provider. */
function projectInput(schema: z.ZodType, method: string): z.ZodType {
  if (!(schema instanceof z.ZodObject)) return schema;
  const {spaceId: _, ...shape} = schema.shape;
  if (method === 'source-build-feedback-progress') delete shape.projectId;
  const contextLink = feedbackSchemas.contextLink.extend({reference: feedbackSchemas.reference.extend({projectId: projectIdentity})});
  if (shape.contextRefs) {
    const contextLinks = z.array(contextLink).max(200);
    shape.contextRefs = shape.contextRefs instanceof z.ZodOptional ? contextLinks.optional() : contextLinks;
  }
  if (shape.conversations) {
    const conversation = feedbackSchemas.conversation;
    shape.conversations = z.array(conversation.extend({comments: z.array(feedbackSchemas.comment.safeExtend({contextRefs: z.array(contextLink).max(200)})).min(1).max(100)})).min(1).max(100);
  }
  return z.strictObject(shape);
}

function projectOutput(schema: z.ZodType, method: string, root = true): z.ZodType {
  if (method === 'discovery') return projectDiscoverySchema;
  if (schema instanceof z.ZodUnion) return z.union(schema.options.map(item => projectOutput(item as z.ZodType, method, root)));
  if (schema instanceof z.ZodIntersection) return z.intersection(projectOutput(schema.def.left as z.ZodType, method, root), projectOutput(schema.def.right as z.ZodType, method, false));
  if (!(schema instanceof z.ZodObject)) return schema;
  const {spaceId, ...shape} = schema.shape;
  if (root || spaceId) Object.assign(shape, {serverId: shape.serverId ?? z.string(), projectId: projectIdentity});
  if (shape.originalRequest) {
    const mapIntent = (input: z.ZodType): z.ZodType => {
      if (input instanceof z.ZodOptional) return mapIntent(input.unwrap() as z.ZodType).optional();
      return input instanceof z.ZodUnion ? z.union(input.options.map(item => mapIntent(item as z.ZodType))) : projectInput(input, method);
    };
    shape.originalRequest = mapIntent(shape.originalRequest as z.ZodType);
  }
  if (method === 'request' && shape.result) shape.result = projectOutput(shape.result as z.ZodType, 'receipt');
  if (method === 'contexts') shape.items = z.array(feedbackSchemas.reference.extend({projectId: projectIdentity}));
  return z.object(shape);
}

export const projectFeedbackContract = Object.fromEntries(Object.entries(feedbackServiceContract).map(([name, operation]) => {
  const {route, meta, inputSchema, outputSchema} = operation['~orpc'];
  const method = route.path!.split('/').at(-1)!;
  return [name, oc.$meta<FeedbackOperationMeta>({}).route(route).meta(meta).input(projectInput(inputSchema!, method)).output(projectOutput(outputSchema!, method))];
}));
