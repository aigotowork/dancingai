/** @aiPurpose Keep loaded historical facts, bounded reads and handoff omissions separate from live page state. */
import type {
	ComponentSummary,
	GetIssueReferenceImageResult,
	GetIssueScreenshotResult,
	GetIssueTraceResult,
	GetReviewContextResult,
	IssueRecord,
	IssueSummary,
} from "@dancingai/inspection-contracts/protocol";
import type { IssueResolutionState } from "../../inspection-ui/workspace/resolution/index.js";

export type Read<T> =
	| { status: "idle" | "loading" }
	| { status: "ready"; value: T }
	| { status: "error"; message: string };
export interface HistoryState {
	readonly items: readonly IssueSummary[];
	readonly list: Read<{ truncated: boolean; nextCursor: string | null }>;
	readonly pages: number;
	readonly issue: IssueRecord | null;
	readonly trace: Read<GetIssueTraceResult>;
	readonly context: Read<GetReviewContextResult>;
	readonly screenshots: Readonly<
		Record<string, Read<GetIssueScreenshotResult>>
	>;
	readonly references: Readonly<
		Record<string, Read<GetIssueReferenceImageResult>>
	>;
	readonly relocation: Read<ComponentSummary>;
	readonly resolution: IssueResolutionState;
}
export const categoryLabels = {
	bug: "问题",
	suggestion: "建议",
	question: "疑问",
} as const;
export const typeLabels = {
	runtime_error: "运行错误",
	network_error: "网络错误",
	manual_review: "人工反馈",
	state_anomaly: "状态异常",
	visual_anomaly: "视觉异常",
} as const;
export const evidenceLabels = {
	state: "状态",
	visual: "视觉",
	screenshot: "截图",
	operation: "操作",
	browser: "浏览器",
	anomaly: "视觉异常",
	diff: "对比",
	timeline: "时间线",
} as const;
export function timestamp(value: number): string {
	return new Date(value).toLocaleString("zh-CN", { hour12: false });
}
export function objectLabel(issue: IssueRecord | IssueSummary): string {
	return (
		issue.component?.metaName ??
		issue.component?.displayName ??
		(issue.target.type === "page"
			? "整页"
			: issue.target.type === "region"
				? "页面区域"
				: "组件（未保存名称）")
	);
}
export function evidenceText(
	value: IssueRecord["evidence"]["state"] | IssueRecord["evidence"]["timeline"],
): string {
	if (value.status === "captured")
		return `已采集 · ${timestamp(value.capturedAt)}${value.partial ? " · 部分" : ""}${value.truncated ? " · 已截断" : ""}`;
	if (value.status === "unavailable") return `不可用：${value.reason}`;
	if (value.status === "error") return `采集失败：${value.message}`;
	return "未请求采集";
}
/** @aiPurpose Compose a text handoff from already loaded original data without triggering reads or exporting image bytes. @aiUsage Pass the current history snapshot; omissions and original scope are included. */
export function loadedHandoff(state: HistoryState): string {
	const issue = state.issue;
	if (!issue) return "尚未加载反馈单。";
	const omissions = [
		"截图与用户参考图的原始字节不包含在文本摘要中",
		"未采集或未加载的证据未补取",
		"当前页面状态未包含",
	];
	const lines = [
		`反馈单 ${issue.id} · 修订 ${issue.revision}`,
		`类别：${issue.annotation ? categoryLabels[issue.annotation.severity] : typeLabels[issue.type]}`,
		`原文：${issue.annotation?.content ?? "无人工原文"}`,
		`署名：${issue.annotation?.author ?? "未署名"}`,
		`保存时间：${timestamp(issue.createdAt)}`,
		`原对象：${objectLabel(issue)}`,
		`原范围：${JSON.stringify(issue.scope)}`,
		`原目标：${JSON.stringify(issue.target)}`,
		`原源码：${issue.component?.source ? JSON.stringify(issue.component.source) : "未保存"}`,
		`处理记录：${JSON.stringify(issue.resolution)}`,
		`证据清单：${JSON.stringify(issue.evidence)}`,
	];
	if (state.context.status === "ready" && "context" in state.context.value) {
		const context = state.context.value.context;
		lines.push(
			`上下文投影生成时间：${timestamp(context.generatedAt)}`,
			...context.sections.map(
				(section) =>
					`${section.title}${section.truncated ? "（已截断）" : ""}\n${section.content}`,
			),
		);
		omissions.push(...context.limitations);
		if (context.truncated) omissions.push("上下文已截断");
	} else omissions.push("上下文未加载或不可用");
	if (state.trace.status === "ready" && state.trace.value.status === "found") {
		lines.push(
			`已加载时间线：${JSON.stringify(state.trace.value.trace.events)}`,
		);
		omissions.push(
			...state.trace.value.trace.limitations.map((item) => item.message),
		);
		if (state.trace.value.trace.partial) omissions.push("时间线仅包含部分记录");
		if (state.trace.value.trace.truncated) omissions.push("时间线已截断");
	} else omissions.push("时间线未加载或不可用");
	for (const reference of issue.referenceImages ?? []) {
		const loaded = state.references[reference.id];
		lines.push(
			`用户提供参考图：${reference.name} · ${reference.width}×${reference.height} · ${loaded?.status === "ready" && loaded.value.status === "found" ? "已加载" : "未加载"}`,
		);
	}
	lines.push(
		`未包含与限制：\n${omissions.map((item) => `- ${item}`).join("\n")}`,
	);
	return lines.join("\n\n");
}
