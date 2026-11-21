/** @aiPurpose Bind explicit component/page collection to shared retained lookup and original-source promotion. */
import {createBrowserId} from '@dancingai/ui/dom';
import {
	isRunComponentAuditResult,
	isRunPageAuditResult,
	type IssueRecord,
	type RunComponentAuditResult,
	type RunPageAuditResult,
} from "@dancingai/inspection-contracts/protocol";
import {
	createAuditWorkspace,
	type AuditPromotionSelection,
} from "../../inspection-ui/workspace/audits/index.js";
import type { PageV2TaskProps } from "../contracts.js";
import { borrowedRequests, dataOf, errorText } from "./shared.js";

type Execution =
	| { status: "idle" }
	| { status: "pending"; requestId: string }
	| { status: "unknown"; requestId: string; message: string }
	| { status: "ready"; result: RunComponentAuditResult | RunPageAuditResult };
export type PromotionReceipt =
	| { status: "pending" | "unknown" | "unavailable"; message?: string }
	| { status: "created"; issue: IssueRecord };
// Retain original effect uncertainty across task/component remounts in this exact shared connection.
const receipts = new WeakMap<object, Map<string, PromotionReceipt>>();
export function createChecksController(props: PageV2TaskProps) {
	const { scope, component } = props;
	let active = true;
	let generation = 0;
	let execution: Execution = { status: "idle" };
	let promotionPending = false;
	const listeners = new Set<() => void>();
	const retained =
		receipts.get(scope.transport) ?? new Map<string, PromotionReceipt>();
	receipts.set(scope.transport, retained);
	const receiptKey = (runId: string, findingId: string) =>
		JSON.stringify([scope.key, runId, findingId]);
	const current = () => active && scope.isCurrent();
	const publish = () => {
		for (const listener of listeners) listener();
	};
	const transport = borrowedRequests(
		scope,
		() => active,
		() => workspace.dispose(),
	);
	const workspace = createAuditWorkspace({
		session: scope.session,
		component,
		capabilities: scope.capabilities,
		transport,
		refreshReadiness: async () => (current() ? scope.capabilities : []),
		refreshIssues: async () => {},
		async selectIssue(id) {
			const result = dataOf(
				workspace.getState().reviewInsights.promotion.resource,
			);
			if (
				current() &&
				result &&
				(result.status === "created" || result.status === "existing") &&
				result.issue.id === id
			) {
				// Navigation may synchronously unmount this task. Preserve the known receipt first.
				retained.set(
					receiptKey(result.promotion.runId!, result.promotion.findingId),
					{ status: "created", issue: result.issue },
				);
				props.onOpenIssue(result.issue);
			}
		},
	});
	const unsubscribe = workspace.subscribe(publish);
	const load = async (runId: string) => {
		if (
			!current() ||
			promotionPending ||
			!scope.capabilities.includes("get_audit_run")
		)
			return;
		await workspace.commands.loadAuditRun(runId);
	};
	return {
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		getState: () => ({
			execution,
			promotionPending,
			insights: workspace.getState().reviewInsights,
		}),
		receipt: (runId: string, findingId: string) =>
			retained.get(receiptKey(runId, findingId)),
		async run(target: "page" | "component") {
			if (!current() || execution.status === "pending" || promotionPending)
				return;
			const method =
				target === "page" ? "run_page_audit" : "run_component_audit";
			if (
				!scope.capabilities.includes(method) ||
				(target === "component" && !component)
			)
				return;
			const token = ++generation;
			const params = {
				requestId: `page_check_${createBrowserId()}`,
				explicit: true as const,
				maxFindings: 50,
			};
			const evidenceScope = {
				projectId: scope.session.projectId,
				sessionId: scope.session.id,
			};
			execution = { status: "pending", requestId: params.requestId };
			publish();
			try {
				let result: RunComponentAuditResult | RunPageAuditResult;
				if (target === "component") {
					const componentParams = { ...params, componentId: component!.id };
					const raw = await transport.request({
						method: "run_component_audit",
						params: componentParams,
						sessionId: scope.session.id,
					});
					if (!isRunComponentAuditResult(raw, componentParams, evidenceScope))
						throw new Error("组件检查回执无法校验。");
					result = raw;
				} else {
					const raw = await transport.request({
						method: "run_page_audit",
						params,
						sessionId: scope.session.id,
					});
					if (!isRunPageAuditResult(raw, params, evidenceScope))
						throw new Error("页面检查回执无法校验。");
					result = raw;
				}
				if (!current() || token !== generation) return;
				execution = { status: "ready", result };
				publish();
				if (result.status === "completed" || result.status === "existing")
					await load(result.run.id);
			} catch (error) {
				if (!current() || token !== generation) return;
				execution = {
					status: "unknown",
					requestId: params.requestId,
					message: errorText(error),
				};
				publish();
			}
		},
		cancelWait() {
			if (execution.status !== "pending") return;
			generation++;
			execution = {
				status: "unknown",
				requestId: execution.requestId,
				message: "已取消等待；检查可能仍在运行，不会重放原请求。",
			};
			publish();
		},
		async load(runId: string) {
			if (execution.status === "pending") return;
			await load(runId.trim());
		},
		async promote(runId: string, selection: AuditPromotionSelection) {
			if (
				!current() ||
				promotionPending ||
				!scope.capabilities.includes("promote_issue")
			)
				return;
			const source = dataOf(workspace.getState().reviewInsights.audit.resource);
			if (
				!source ||
				!("findings" in source) ||
				source.run.id !== runId ||
				source.run.status !== "completed"
			)
				return;
			if (
				!source.findings.some(
					(finding) =>
						finding.id === selection.findingId &&
						(finding.status === "open" || finding.status === "unreviewed"),
				)
			)
				return;
			const key = receiptKey(runId, selection.findingId);
			if (retained.has(key)) return;
			retained.set(key, { status: "pending" });
			promotionPending = true;
			publish();
			try {
				await workspace.commands.promoteFinding(selection);
				if (retained.get(key)?.status === "created") return;
				const result = dataOf(
					workspace.getState().reviewInsights.promotion.resource,
				);
				if (
					current() &&
					result &&
					(result.status === "created" || result.status === "existing")
				)
					retained.set(key, { status: "created", issue: result.issue });
				else if (
					current() &&
					result &&
					(result.status === "not-found" || result.status === "unavailable")
				)
					retained.set(key, {
						status: "unavailable",
						message:
							result.status === "not-found"
								? "原检查已过期或发现不存在。"
								: `无法转为反馈单：${result.reason}`,
					});
				else
					retained.set(key, {
						status: "unknown",
						message:
							"未取得可信回执；可能已经创建反馈单。请到历史核实，不会重放本次转化。",
					});
			} catch (error) {
				retained.set(key, {
					status: "unknown",
					message: `结果未知：${errorText(error)}。请到历史核实，不会重放。`,
				});
			} finally {
				promotionPending = false;
				if (active) publish();
			}
		},
		dispose() {
			active = false;
			generation++;
			unsubscribe();
			workspace.dispose();
			listeners.clear();
		},
	};
}
