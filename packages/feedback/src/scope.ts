/** @aiPurpose Preserve original project and full Actor identity for historical values without application runtime dependencies. */
import type * as Core from "./model/index.js";

/** @aiPurpose Binds a facade to explicit project and caller facts. @aiUsage The host supplies its independently checked access decision; identity alone is not authorization. */
export type ProjectScope = { readonly projectId: Core.ProjectId; readonly actor: Core.ActorRef };

