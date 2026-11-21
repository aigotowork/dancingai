/** @aiPurpose Compose page-local saved feedback browsing over the host's existing exact session. */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { GetIssuesParams, IssueRecord } from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionNavigationIntent } from "../../inspection-ui/control/index.js";
import type { PageV2TaskProps } from "../contracts.js";
import {
	createHistoryController,
	HISTORY_PAGE_LIMIT,
	type HistoryController,
} from "./controller.js";
import { HistoryDetail } from "./detail.js";
import { categoryLabels, typeLabels, objectLabel, timestamp } from "./model.js";

type Props = PageV2TaskProps & {
	formatIssueHandoff?: (issue: IssueRecord) => string;
	initialIssue?: IssueRecord | null;
	onNavigate?: (intent: PageInspectionNavigationIntent) => void;
};
/** @aiPurpose Browse original Issues, retrieve retained images and make explicit revision-bound decisions. @aiUsage Supply one validated PageV2Scope; this feature borrows its transport and disposes only its own subscriptions. */
export function FeedbackHistory(props: Props) {
	const [owned, setOwned] = useState<{
		scope: Props["scope"];
		controller: HistoryController;
	} | null>(null);
	useEffect(() => {
		const controller = createHistoryController(props.scope);
		setOwned({ scope: props.scope, controller });
		return () => controller.dispose();
	}, [props.scope]);
	return owned?.scope === props.scope ? (
		<HistoryTask
			key={props.scope.key}
			{...props}
			controller={owned.controller}
		/>
	) : (
		<p role="status">正在准备历史读取…</p>
	);
}
function HistoryTask(props: Props & { controller: HistoryController }) {
	const {
		scope,
		component,
		initialIssue,
		onNavigate,
		onSelectComponent,
		onOpenIssue,
	} = props;
	const { controller } = props;
	const state = useSyncExternalStore(
		controller.subscribe,
		controller.getSnapshot,
		controller.getSnapshot,
	);
	const [status, setStatus] = useState<"all" | "open" | "resolved">("all");
	const [category, setCategory] = useState<
		"all" | "bug" | "suggestion" | "question"
	>("all");
	const [objectOnly, setObjectOnly] = useState(false);
	const componentId = objectOnly ? component?.id : undefined;
	useEffect(() => {
		const query: GetIssuesParams = {
			...(status === "all" ? {} : { status }),
			...(category === "all" ? {} : { severity: category }),
			...(componentId ? { componentId } : {}),
		};
		void controller.setQuery(query);
	}, [controller, status, category, componentId]);
	useEffect(() => {
		if (initialIssue) void controller.open(initialIssue);
	}, [controller, initialIssue?.id, initialIssue?.revision]);
	async function open(id: string): Promise<void> {
		await controller.openId(id);
		const selected = controller.getSnapshot().issue;
		if (controller.isCurrent() && selected?.id === id) onOpenIssue(selected);
	}
	const more = state.list.status === "ready" && !!state.list.value.nextCursor;
	return (
		<section className="dv-section" aria-label="已保存反馈">
			<div className="dv-row">
				<h2>回看反馈</h2>
				<button
					type="button"
					disabled={!controller.isCurrent() || state.list.status === "loading"}
					onClick={() => void controller.refresh()}
				>
					刷新列表
				</button>
			</div>
			<p className="dv-muted">
				已加载 {state.items.length} 条 · 按保存时间倒序
			</p>
			<div className="dv-row">
				<label className="dv-field">
					状态
					<select
						value={status}
						onChange={(event) => setStatus(event.target.value as typeof status)}
					>
						<option value="all">全部状态</option>
						<option value="open">未解决</option>
						<option value="resolved">已解决</option>
					</select>
				</label>
				<label className="dv-field">
					类别
					<select
						value={category}
						onChange={(event) =>
							setCategory(event.target.value as typeof category)
						}
					>
						<option value="all">全部类别</option>
						<option value="bug">问题</option>
						<option value="suggestion">建议</option>
						<option value="question">疑问</option>
					</select>
				</label>
			</div>
			<label className="dv-row">
				<input
					type="checkbox"
					checked={objectOnly && !!component}
					disabled={!component}
					onChange={(event) => setObjectOnly(event.target.checked)}
				/>
				仅当前对象
				{component
					? `：${component.meta?.name ?? component.displayName}`
					: "（请先选择组件）"}
			</label>
			{state.list.status === "loading" && <p role="status">正在读取反馈单…</p>}
			{state.list.status === "error" && (
				<p className="dv-error" role="alert">
					{state.list.message}
				</p>
			)}
			{state.list.status === "ready" && state.items.length === 0 && (
				<p className="dv-note">
					{status === "all" && category === "all" && !componentId
						? "当前页面还没有反馈单。"
						: "没有符合当前筛选的反馈单。"}
				</p>
			)}
			<ul
				aria-label="反馈单列表"
				style={{ listStyle: "none", margin: 0, padding: 0 }}
			>
				{state.items.map((issue) => (
					<li key={issue.id} className="dv-card">
						<button
							type="button"
							className={state.issue?.id === issue.id ? "dv-selected" : ""}
							style={{
								width: "100%",
								flexDirection: "column",
								alignItems: "flex-start",
								textAlign: "left",
							}}
							aria-pressed={state.issue?.id === issue.id}
							disabled={!controller.isCurrent()}
							onClick={() => void open(issue.id)}
						>
							<span>
								{issue.annotation
									? categoryLabels[issue.annotation.severity]
									: typeLabels[issue.type]}{" "}
								· {issue.annotation?.content ?? objectLabel(issue)}
							</span>
							<span className="dv-muted" style={{ display: "block" }}>
								{objectLabel(issue)} · {timestamp(issue.createdAt)} ·{" "}
								{issue.status === "resolved" ? "已解决" : "未解决"}
							</span>
							<span
								className={
									issue.evidenceStatus === "complete" ? "dv-note" : "dv-warning"
								}
							>
								{issue.evidenceStatus === "complete"
									? "证据完整"
									: issue.evidenceStatus === "partial"
										? "证据部分缺失"
										: "证据不可用"}
							</span>
						</button>
					</li>
				))}
			</ul>
			{more && (
				<p className="dv-warning">
					列表已截断，还有更多记录。
					{state.pages >= HISTORY_PAGE_LIMIT
						? "已达到本次读取上限，请缩小筛选范围。"
						: ""}
				</p>
			)}
			{more && state.pages < HISTORY_PAGE_LIMIT && (
				<button type="button" onClick={() => void controller.loadMore()}>
					加载更多反馈单
				</button>
			)}
			{state.resolution.status === "unknown" && (
				<div className="dv-warning" role="alert">
					<strong>处理结果未知，未自动重试。</strong>
					<p>
						刚才的
						{state.resolution.attempt?.params.action === "resolve"
							? "解决"
							: "重新打开"}
						请求可能已生效。请只重新读取并核对；当前任务暂停再次写入。
					</p>
					{state.resolution.attempt?.params.note && (
						<p>原备注：{state.resolution.attempt.params.note}</p>
					)}
					<details>
						<summary>查看原处理请求</summary>
						<p>反馈单：{state.resolution.issueId}</p>
						<p>原版本：{state.resolution.attempt?.params.expectedRevision}</p>
					</details>
				</div>
			)}
			{!state.issue && state.trace.status === "loading" && (
				<p role="status">正在打开反馈单…</p>
			)}
			{!state.issue && state.trace.status === "error" && (
				<p className="dv-error" role="alert">
					{state.trace.message}
				</p>
			)}
			{!state.issue &&
				state.trace.status === "ready" &&
				state.trace.value.status !== "found" && (
					<p className="dv-warning">原反馈单不存在或暂不可用，请刷新列表。</p>
				)}
			{state.issue && (
				<HistoryDetail
					key={`${scope.key}:${state.issue.id}`}
					state={state}
					controller={controller}
					{...(props.formatIssueHandoff ? { formatIssueHandoff: props.formatIssueHandoff } : {})}
					onSelectComponent={onSelectComponent}
					onNavigate={onNavigate}
				/>
			)}
		</section>
	);
}
