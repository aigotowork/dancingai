/** @aiPurpose Retain an unresolved original invocation when the task or selected object unmounts. */
import { createOperationWorkspace } from "../../inspection-ui/workspace/operations/index.js";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { PageV2Scope } from "../contracts.js";

type UncertainOperation = {
	attemptId: string;
	operationId: string;
	message: string;
};
const uncertainOperations = new WeakMap<
	object,
	Map<string, UncertainOperation>
>();
export function createPageOperations(
	scope: PageV2Scope,
	componentId: string | null,
	transport: Pick<DevtoolsTransport, "request">,
) {
	const retained =
		uncertainOperations.get(scope.transport) ??
		new Map<string, UncertainOperation>();
	uncertainOperations.set(scope.transport, retained);
	const key = JSON.stringify([scope.key, componentId]);
	const workspace = createOperationWorkspace({
		session: scope.session,
		componentId,
		capabilities: scope.capabilities,
		transport,
	});
	const unsubscribe = workspace.subscribe(() => {
		const execution = workspace.getState().operations.execution;
		if (execution.status === "pending" || execution.status === "unknown") {
			retained.set(key, {
				attemptId: execution.attemptId,
				operationId: execution.operationId,
				message:
					execution.status === "pending"
						? "原操作尚未取得回执，可能已产生效果。"
						: execution.failure.message,
			});
		} else if (
			"attemptId" in execution &&
			execution.status !== "confirming" &&
			retained.get(key)?.attemptId === execution.attemptId
		)
			retained.delete(key);
	});
	return {
		...workspace,
		getUncertain: () => retained.get(key),
		dispose() {
			unsubscribe();
			workspace.dispose();
		},
	};
}
