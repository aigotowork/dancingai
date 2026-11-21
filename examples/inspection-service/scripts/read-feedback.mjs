/** Read one saved record through the public HTTP SDK, never the store. */
import {discoverFeedbackService, openFeedbackClient} from '@dancingai/api/feedback';
const [endpoint, feedbackId] = process.argv.slice(2);
if (!endpoint || !feedbackId) throw new TypeError('Usage: npm run read -- ENDPOINT FEEDBACK_ID');
const discovery = await discoverFeedbackService({endpoint});
const client = await openFeedbackClient({endpoint, serverId: discovery.server.id, expectedActorId: discovery.actor.id});
console.log(JSON.stringify(await client.readFeedback({spaceId: 'review', feedbackId}), null, 2));
