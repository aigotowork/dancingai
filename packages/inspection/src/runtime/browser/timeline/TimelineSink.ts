import type { TimelineRecord } from "@dancingai/inspection-contracts/values";
import type { CollectorSink } from "../contracts.js";

/**
 * Injected append boundary. Timeline buffering, filtering, and persistence belong to
 * the consumer (Phase 7 runtime-core/server), not runtime-browser.
 */
export type TimelineSink = CollectorSink<Readonly<TimelineRecord>>;
