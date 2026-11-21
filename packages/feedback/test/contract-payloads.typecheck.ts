/** Existing host presenters must consume derived payloads without casts or losing evidence. */
import type {FeedbackClient, FeedbackOutputs, FeedbackQueryObservation} from '@dancingai/feedback/contract';
import type {RouterClient, InferRouterInitialContext} from '@orpc/server';
import type {FeedbackRouter} from '@dancingai/feedback/provider';
import type {FeedbackProvider} from '@dancingai/feedback/node';
import type {CurrentDiscussion, CurrentQueryObservation, CurrentQueryResponse, CurrentRead, CurrentRecordSummary, AnnotationMatch, ReviewMember, ResponseMatch} from '@dancingai/feedback/service';
import type {CurrentDecisionResult} from '@dancingai/feedback/decisions';

type Assignable<T extends U, U> = T;
type NativeCapability = keyof CurrentQueryObservation['evidence']['capabilities'];
type WireCapability = keyof FeedbackQueryObservation['evidence']['capabilities'];
export type NativeObservationCapabilities = Assignable<NativeCapability, WireCapability>;
export type WireObservationCapabilities = Assignable<WireCapability, NativeCapability>;
export type ReadPayload = Assignable<FeedbackOutputs['records']['read'], CurrentQueryResponse<CurrentRead>>;
export type SummaryPayload = Assignable<FeedbackOutputs['records']['summaries'], CurrentQueryResponse<CurrentRecordSummary>>;
export type AnnotationPayload = Assignable<FeedbackOutputs['annotations']['forFile'], CurrentQueryResponse<AnnotationMatch>>;
export type ResponsePayload = Assignable<FeedbackOutputs['discussion']['responses'], CurrentQueryResponse<ResponseMatch>>;
export type DiscussionPayload = Assignable<FeedbackOutputs['discussion']['read'], CurrentDiscussion>;
export type ReviewPayload = Assignable<FeedbackOutputs['reviews']['members'], CurrentQueryResponse<ReviewMember>>;
export type DecisionPayload = Assignable<FeedbackOutputs['decisions']['report'], CurrentDecisionResult>;
export type RouterCaller = Assignable<RouterClient<FeedbackRouter>, FeedbackClient>;
export type ProviderCaller = Assignable<FeedbackProvider['client'], FeedbackClient>;
export type ProviderRouter = Assignable<FeedbackProvider['router'], FeedbackRouter>;
export type HostContext = Assignable<InferRouterInitialContext<FeedbackRouter<{token: string}>>, {token: string}>;
