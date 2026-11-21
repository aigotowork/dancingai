/** @aiPurpose Implement explicit fixed submission without mutating current reviews or retaining a prepare/commit session. */
import type {FeedbackShareFailure, FixedFeedbackShare} from '../../model/model/sharing/index.js';
import {feedbackShareContentJson} from '../../model/model/sharing/index.js';
import type {CurrentFeedbackSharing, CurrentFeedbackSharingInput} from './contracts.js';
import {jsonCopy, observeFeedback, ObservationError, sharingLimits, versionOf} from './observe.js';

function failure(error: unknown): FeedbackShareFailure {return {code: error instanceof ObservationError ? error.code : 'io_error', message: error instanceof Error ? error.message : String(error)};}
/** @aiPurpose Bind borrowed current reads and a fixed-file store. @aiUsage Preview has no effects; submit observes once then invokes the selected store once, preserving its partial steps. Close borrowed owners only after calls settle. Browser runtimes require Web Crypto. */
export function createCurrentFeedbackSharing(input: CurrentFeedbackSharingInput): CurrentFeedbackSharing {
  const limits = sharingLimits(input.limits);
  return {
    get source() {return input.source.source;},
    reader: {read: (...args) => input.store.read(...args), readAsset: (...args) => input.store.readAsset(...args)},
    async preview(selection) {
      try {const value = await observeFeedback(input.source, selection, limits); return {ok: true, value: {version: await versionOf(feedbackShareContentJson(value.content)), content: value.content}};}
      catch (error) {return {ok: false, error: failure(error)};}
    },
    async submit(request) {
      let share: FixedFeedbackShare, assets: Awaited<ReturnType<typeof observeFeedback>>['assets'], destination: string;
      try {
        const command = jsonCopy(request);
        destination = command.destination;
        if (typeof command.destination !== 'string' || !command.destination.trim() || typeof command.title !== 'string' || !command.title.trim()
          || (command.author !== undefined && (typeof command.author !== 'string' || !command.author.trim()))
          || (command.expectedVersion !== undefined && !/^sha256:[a-f0-9]{64}$/.test(command.expectedVersion))) throw new ObservationError('invalid_input', 'Submission requires destination, title and valid optional author/version.');
        const observed = await observeFeedback(input.source, command.selection, limits), version = await versionOf(feedbackShareContentJson(observed.content));
        if (command.expectedVersion !== undefined && command.expectedVersion !== version) return {ok: false, effect: 'none', steps: [], error: {code: 'conflict', address: command.destination, message: 'Selected feedback differs from the preview; preview again before submitting.'}};
        share = {format: 'feedback-share/1', createdAt: new Date().toISOString(), title: command.title, source: input.source.source, version, content: observed.content,
          ...(command.author === undefined ? {} : {author: command.author})};
        assets = observed.assets;
      } catch (error) {return {ok: false, effect: 'none', steps: [], error: failure(error)};}
      try {return await input.store.create(destination, share, assets);}
      catch (error) {return {ok: false, effect: 'unknown', steps: [], error: {...failure(error), address: destination}};}
    },
  };
}
