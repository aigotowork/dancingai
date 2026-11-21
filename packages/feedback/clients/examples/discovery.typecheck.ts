/** @aiPurpose Checks canonical discovery result inference and Packet metadata/item separation. */
import type { ProjectClient, QueryResult, PacketPage } from "../../src/clients/index.js";
import type { ReviewQueryPage, PacketQueryPage } from "../../src/model/index.js";
declare const client: ProjectClient;
const reviews: Promise<QueryResult<ReviewQueryPage>> = client.listReviews({ pageSize: 20 });
const packets: Promise<QueryResult<PacketQueryPage>> = client.listPackets({ pageSize: 20, page: { snapshotId: "original", cursor: "next" } });
// @ts-expect-error Discovery metadata is distinct from a Packet item page.
const items: Promise<QueryResult<PacketPage>> = client.listPackets({ pageSize: 20 });
// @ts-expect-error Review discovery accepts no annotation workflow filter.
client.listReviews({ pageSize: 20, filter: { workflow: "draft" } });
void [reviews, packets, items];
