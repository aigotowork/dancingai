/** @aiPurpose Fence bounded saved-Issue reads and explicit resolution within one borrowed page admission. */
import {createBrowserId} from '@dancingai/ui/dom';
import {
	isGetIssuesResult,
	isGetIssueTraceResult,
	isGetReviewContextResult,
	isGetIssueScreenshotResult,
	isGetIssueReferenceImageResult,
	isGetComponentSummaryResult,
	isIssueRecord,
	RPC_METHODS,
	type CapturedEvidenceReference,
	type GetIssuesParams,
	type IssueRecord,
} from "@dancingai/inspection-contracts/protocol";
import {
	createInitialIssueResolution,
	createIssueResolutionAction,
	type IssueResolutionState,
} from "../../inspection-ui/workspace/resolution/index.js";
import type { PageV2Scope } from "../contracts.js";
import type { HistoryState } from "./model.js";

export const HISTORY_PAGE_SIZE = 25;
export const HISTORY_PAGE_LIMIT = 5;
// A task tab may unmount while a dispatched effect remains uncertain. Preserve its original slot.
const resolutionSlots = new WeakMap<
	PageV2Scope,
	{
		value: IssueResolutionState;
		listeners: Set<(value: IssueResolutionState) => void>;
	}
>();
const message = (error: unknown) =>
	error instanceof Error ? error.message : "读取失败，请重新读取。";
const emptyReads = () =>
	({
		issue: null,
		trace: { status: "idle" },
		context: { status: "idle" },
		screenshots: {},
		references: {},
		relocation: { status: "idle" },
	}) as const;
function sameSampling(
	left: CapturedEvidenceReference["sampling"],
	right: CapturedEvidenceReference["sampling"],
): boolean {
	if (!left || !right) return left === right;
	return (
		left.kind === right.kind &&
		left.basis?.kind === right.basis?.kind &&
		left.basis?.rootCount === right.basis?.rootCount &&
		(["x", "y", "width", "height"] as const).every(
			(key) =>
				left.rect[key] === right.rect[key] &&
				left.componentRect[key] === right.componentRect[key],
		) &&
		(["width", "height", "deviceScaleFactor"] as const).every(
			(key) => left.viewport[key] === right.viewport[key],
		)
	);
}

/** @aiPurpose Own read generations and the original resolution slot without owning connection lifetime. @aiUsage Dispose on scope replacement; all effects require current scope and canonical selected Issue. */
export function createHistoryController(scope: PageV2Scope) {
	let disposed = false,
		withdrawn = false,
		queryEpoch = 0,
		selectionEpoch = 0;
	let query: GetIssuesParams = {};
	let authority = {};
	const listeners = new Set<() => void>(),
		admissionListeners = new Set<() => void>();
	const slot = resolutionSlots.get(scope) ?? {
		value: createInitialIssueResolution(),
		listeners: new Set<(value: IssueResolutionState) => void>(),
	};
	resolutionSlots.set(scope, slot);
	let state: HistoryState = {
		items: [],
		list: { status: "idle" },
		pages: 0,
		...emptyReads(),
		resolution: slot.value,
	};
	const current = () =>
		!disposed &&
		!withdrawn &&
		scope.isCurrent() &&
		scope.transport.getConnectionSnapshot().status === "connected";
	const readable = () =>
		current() && scope.capabilities.includes("review-issues");
	const matches = (value: { projectId: string; sessionId: string }) =>
		value.projectId === scope.session.projectId &&
		value.sessionId === scope.session.id;
	const update = (patch: Partial<HistoryState>) => {
		state = { ...state, ...patch };
		if (!disposed) listeners.forEach((listener) => listener());
	};
	const resolutionChanged = (resolution: IssueResolutionState) =>
		update({ resolution });
	slot.listeners.add(resolutionChanged);
	const notifyAdmission = () =>
		admissionListeners.forEach((listener) => listener());
	const selected = (epoch: number, issueId: string) =>
		readable() && selectionEpoch === epoch && state.issue?.id === issueId;
	const canonical = () =>
		state.trace.status === "ready" && state.trace.value.status === "found"
			? state.issue
			: null;
	const action = createIssueResolutionAction({
		transport: scope.transport,
		getAdmission: () =>
			readable() && canonical() ? { authority, issue: canonical()! } : null,
		subscribeHost(listener) {
			admissionListeners.add(listener);
			return () => admissionListeners.delete(listener);
		},
		state: {
			get: () => slot.value,
			set(value) {
				slot.value = value;
				slot.listeners.forEach((listener) => listener(value));
			},
		},
		nextMutationId: () => `page-resolution-${createBrowserId()}`,
		refreshCurrent: async (isCurrent) => {
			if (isCurrent() && current()) await refreshDetail();
			if (isCurrent() && current()) await loadList();
		},
		publishIssue: (issue) => {
			if (current()) update({ issue: issue as IssueRecord });
		},
	});
	const unsubscribe = scope.transport.subscribeConnection((connection) => {
		if (connection.status === "connected" && scope.isCurrent()) return;
		withdrawn = true;
		queryEpoch++;
		selectionEpoch++;
		authority = {};
		update({
			...emptyReads(),
			items: [],
			list: { status: "error", message: "页面连接已失效，请重新打开工具。" },
		});
		notifyAdmission();
	});

	async function loadList(append = false): Promise<void> {
		if (!readable()) {
			if (current())
				update({
					list: { status: "error", message: "当前页面未提供反馈单读取能力。" },
				});
			return;
		}
		const cursor =
			state.list.status === "ready" ? state.list.value.nextCursor : null;
		if (append && (!cursor || state.pages >= HISTORY_PAGE_LIMIT)) return;
		const epoch = ++queryEpoch,
			params = {
				...query,
				limit: HISTORY_PAGE_SIZE,
				...(append && cursor ? { cursor } : {}),
			};
		const priorItems = append ? state.items : [],
			priorPages = append ? state.pages : 0;
		update({
			list: { status: "loading" },
			...(append ? {} : { items: [], pages: 0 }),
		});
		const active = () => readable() && queryEpoch === epoch;
		try {
			if (!active()) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getIssues,
				params,
				sessionId: scope.session.id,
			});
			if (!active()) return;
			if (
				!isGetIssuesResult(value, params, scope.session.id) ||
				!matches(value)
			)
				throw new Error("反馈列表的范围或筛选条件不匹配。");
			if (value.status === "unavailable")
				throw new Error("当前页面的反馈单暂不可用。");
			if (cursor && value.nextCursor === cursor)
				throw new Error("分页游标未前进，请刷新列表。");
			const unique = new Map(priorItems.map((item) => [item.id, item]));
			value.issues.forEach((item) => unique.set(item.id, item));
			update({
				items: [...unique.values()].sort((a, b) => b.createdAt - a.createdAt),
				pages: priorPages + 1,
				list: {
					status: "ready",
					value: {
						truncated: value.truncated,
						nextCursor: value.nextCursor ?? null,
					},
				},
			});
		} catch (error) {
			if (active())
				update({ list: { status: "error", message: message(error) } });
		}
	}
	async function refreshDetail(): Promise<void> {
		const issue = state.issue;
		if (!issue || !readable()) return;
		const epoch = ++selectionEpoch;
		update({
			trace: { status: "loading" },
			context: { status: "loading" },
			screenshots: {},
			references: {},
			relocation: { status: "idle" },
		});
		// One selection reads independent retained projections. Neither call captures new evidence.
		await Promise.all([readTrace(issue, epoch), readContext(issue, epoch)]);
	}
	async function readTrace(issue: IssueRecord, epoch: number): Promise<void> {
		const params = { issueId: issue.id, limit: 100 };
		try {
			if (!selected(epoch, issue.id)) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getIssueTrace,
				params,
				sessionId: issue.scope.sessionId,
			});
			if (!selected(epoch, issue.id)) return;
			if (
				!isGetIssueTraceResult(value, params, issue.scope.sessionId) ||
				!matches(value.status === "found" ? value.trace.issue.scope : value)
			)
				throw new Error("反馈详情不属于当前请求。");
			update({
				trace: { status: "ready", value },
				...(value.status === "found" ? { issue: value.trace.issue } : {}),
			});
		} catch (error) {
			if (selected(epoch, issue.id))
				update({ trace: { status: "error", message: message(error) } });
		}
	}
	async function readContext(issue: IssueRecord, epoch: number): Promise<void> {
		const params = { issueId: issue.id };
		// Review admission deliberately excludes the optional historical URL/route on Issue scope.
		const contextScope = {
			projectId: issue.scope.projectId,
			sessionId: issue.scope.sessionId,
		};
		try {
			if (!selected(epoch, issue.id)) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getReviewContext,
				params,
				sessionId: issue.scope.sessionId,
			});
			if (!selected(epoch, issue.id)) return;
			if (!isGetReviewContextResult(value, params, contextScope))
				throw new Error("上下文不属于当前反馈单。");
			update({ context: { status: "ready", value } });
		} catch (error) {
			if (selected(epoch, issue.id))
				update({ context: { status: "error", message: message(error) } });
		}
	}
	function clearSelection(): void {
		selectionEpoch++;
		authority = {};
		update(emptyReads());
		notifyAdmission();
	}
	async function open(issue: IssueRecord): Promise<void> {
		if (!readable() || !isIssueRecord(issue) || !matches(issue.scope)) return;
		selectionEpoch++;
		authority = {};
		update({ ...emptyReads(), issue });
		notifyAdmission();
		await refreshDetail();
	}
	async function openId(issueId: string): Promise<void> {
		if (!readable()) return;
		clearSelection();
		const epoch = selectionEpoch,
			params = { issueId, limit: 100 };
		update({ trace: { status: "loading" } });
		const active = () => readable() && epoch === selectionEpoch;
		try {
			if (!active()) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getIssueTrace,
				params,
				sessionId: scope.session.id,
			});
			if (!active()) return;
			if (
				!isGetIssueTraceResult(value, params, scope.session.id) ||
				!matches(value.status === "found" ? value.trace.issue.scope : value)
			)
				throw new Error("反馈详情范围不匹配。");
			update({ trace: { status: "ready", value } });
			if (value.status === "found") {
				update({ issue: value.trace.issue, context: { status: "loading" } });
				await readContext(value.trace.issue, epoch);
			}
		} catch (error) {
			if (active())
				update({ trace: { status: "error", message: message(error) } });
		}
	}
	async function screenshot(referenceId: string): Promise<void> {
		const issue = canonical(),
			epoch = selectionEpoch;
		if (
			!issue ||
			!readable() ||
			issue.evidence.screenshot.status !== "captured"
		)
			return;
		const reference = issue.evidence.screenshot.references.find(
			(item) => item.id === referenceId,
		);
		if (!reference || state.screenshots[referenceId]?.status === "loading")
			return;
		const params = { issueId: issue.id, referenceId };
		update({
			screenshots: {
				...state.screenshots,
				[referenceId]: { status: "loading" },
			},
		});
		try {
			if (!selected(epoch, issue.id)) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getIssueScreenshot,
				params,
				sessionId: issue.scope.sessionId,
			});
			if (!selected(epoch, issue.id)) return;
			if (
				!isGetIssueScreenshotResult(value, params, issue.scope.sessionId) ||
				!matches(value) ||
				(value.status === "found" &&
					(value.capturedAt !== reference.capturedAt ||
						!sameSampling(value.sampling, reference.sampling)))
			)
				throw new Error("截图与原始采样记录不匹配。");
			update({
				screenshots: {
					...state.screenshots,
					[referenceId]: { status: "ready", value },
				},
			});
		} catch (error) {
			if (selected(epoch, issue.id))
				update({
					screenshots: {
						...state.screenshots,
						[referenceId]: { status: "error", message: message(error) },
					},
				});
		}
	}
	async function referenceImage(referenceId: string): Promise<void> {
		const issue = canonical(),
			epoch = selectionEpoch;
		const reference = issue?.referenceImages?.find(
			(item) => item.id === referenceId,
		);
		if (
			!issue ||
			!reference ||
			!readable() ||
			state.references[referenceId]?.status === "loading"
		)
			return;
		const params = {
			issueId: issue.id,
			referenceId,
			expectedRevision: issue.revision,
		};
		update({
			references: { ...state.references, [referenceId]: { status: "loading" } },
		});
		try {
			if (!selected(epoch, issue.id)) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getIssueReferenceImage,
				params,
				sessionId: issue.scope.sessionId,
			});
			if (!selected(epoch, issue.id)) return;
			if (
				!isGetIssueReferenceImageResult(value, params, issue.scope.sessionId) ||
				!matches(value)
			)
				throw new Error("参考图不属于原反馈单。");
			if (
				value.status === "found" &&
				(Object.keys(reference) as Array<keyof typeof reference>).some(
					(key) => reference[key] !== value.image[key],
				)
			)
				throw new Error("参考图与原始元数据不匹配。");
			update({
				references: {
					...state.references,
					[referenceId]: { status: "ready", value },
				},
			});
		} catch (error) {
			if (selected(epoch, issue.id))
				update({
					references: {
						...state.references,
						[referenceId]: { status: "error", message: message(error) },
					},
				});
		}
	}
	async function locate(
		confirm?: (id: string) => Promise<void>,
	): Promise<void> {
		const issue = state.issue,
			epoch = selectionEpoch;
		if (!issue?.component || !readable()) return;
		const previouslyShown =
			state.relocation.status === "ready" ? state.relocation.value : null;
		if (confirm && !previouslyShown) return;
		update({ relocation: { status: "loading" } });
		try {
			const params = { componentId: issue.component.id };
			if (!selected(epoch, issue.id)) return;
			const value = await scope.transport.request({
				method: RPC_METHODS.getComponentSummary,
				params,
				sessionId: scope.session.id,
			});
			if (!selected(epoch, issue.id)) return;
			if (
				!isGetComponentSummaryResult(value, params) ||
				(issue.component.useSiteId &&
					value.component.useSiteId !== issue.component.useSiteId) ||
				(issue.component.locator &&
					JSON.stringify(value.component.locator) !==
						JSON.stringify(issue.component.locator))
			)
				throw new Error(
					"该组件当前不存在，或实例已更换。请重新选择对象；历史证据保持不变。",
				);
			if (confirm && previouslyShown?.id !== value.component.id)
				throw new Error("当前对象已变化，请重新定位并确认。");
			if (confirm && selected(epoch, issue.id))
				await confirm(value.component.id);
			if (selected(epoch, issue.id))
				update({ relocation: { status: "ready", value: value.component } });
		} catch (error) {
			if (selected(epoch, issue.id))
				update({
					relocation: {
						status: "error",
						message: `无法重新定位；该组件可能已卸载。${message(error)}`,
					},
				});
		}
	}
	return {
		getSnapshot: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		isCurrent: readable,
		async setQuery(value: GetIssuesParams) {
			query = { ...value };
			clearSelection();
			await loadList();
		},
		refresh: () => loadList(),
		loadMore: () => loadList(true),
		open,
		openId,
		refreshDetail,
		screenshot,
		referenceImage,
		locate,
		async resolve(resolved: boolean, note: string) {
			const issue = canonical();
			if (
				!readable() ||
				!issue ||
				slot.value.pending ||
				slot.value.status === "unknown"
			)
				return;
			if (
				slot.value.result?.status === "conflict" &&
				slot.value.attempt?.params.expectedRevision === issue.revision
			)
				return;
			try {
				await action.resolveIssue(issue.id, resolved, note);
			} catch (error) {
				if (current())
					update({
						resolution: {
							...slot.value,
							status: "error",
							failure: {
								code: "INVALID_NOTE",
								message: message(error),
								source: "validation",
							},
						},
					});
			}
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			queryEpoch++;
			selectionEpoch++;
			authority = {};
			action.dispose();
			unsubscribe();
			slot.listeners.delete(resolutionChanged);
			listeners.clear();
			admissionListeners.clear();
		},
	};
}
export type HistoryController = ReturnType<typeof createHistoryController>;
