/** @aiPurpose Present author scratch, planned evidence and confirmed/unknown submission results separately. */
import { useEffect, useRef, useState } from "react";
import { Button, Textarea } from "@dancingai/ui";
import type { IssueRecord, IssueEvidenceLane } from "@dancingai/inspection-contracts/protocol";
import type {
	PageInspectionController,
	PageInspectionSnapshot,
} from "../inspection-ui/control/index.js";
import {
	mountReferenceImageEditor,
	type ReferenceImageEditor,
} from "../inspection-ui/presentation/foundation/index.js";
import { evidenceReason } from "./evidence-labels.js";
import { Icon } from "./icons.js";

const lanes: Record<IssueEvidenceLane, string> = {
	state: "状态",
	visual: "视觉",
	screenshot: "截图",
	operation: "操作",
	browser: "浏览器",
	anomaly: "异常",
	diff: "对比",
	timeline: "时间线",
};
const severity = [
	{ key: "bug", label: "问题", icon: "bug" },
	{ key: "suggestion", label: "建议", icon: "spark" },
	{ key: "question", label: "疑问", icon: "question" },
] as const;
/** @aiPurpose Compose shared controls over the original page draft. @aiUsage The controller retains content and material ownership; hiding the editor does not clear its draft. */
export function FeedbackEditor({
	controller,
	snapshot,
	detailed,
	onImageBusy,
	readOnly = false,
	fileMode = false,
}: {
	controller: PageInspectionController;
	snapshot: PageInspectionSnapshot;
	detailed: boolean;
	onImageBusy: (busy: boolean) => void;
	readOnly?: boolean;
	fileMode?: boolean;
}) {
	const textarea = useRef<HTMLTextAreaElement>(null),
		images = useRef<HTMLDivElement>(null),
		editor = useRef<ReferenceImageEditor | null>(null);
	const editable =
		!readOnly &&
		![
			"submitting",
			"submitted",
			"submitted-read-error",
			"outcome-unknown",
			"unbound-unknown",
		].includes(snapshot.task);
	const updateScratch = (
		patch: Partial<
			Pick<
				PageInspectionSnapshot,
				"annotation" | "severity" | "includeScreenshot"
			>
		>,
	) =>
		controller.restoreDraft({
			annotation: snapshot.annotation,
			severity: snapshot.severity,
			includeScreenshot: snapshot.includeScreenshot === true,
			...patch,
		});
	useEffect(() => {
		if (!textarea.current || !images.current) return;
		editor.current = mountReferenceImageEditor(
			textarea.current,
			images.current,
			{
				images: controller.getReferenceImageDrafts(),
				onChange: (value) => controller.setReferenceImages(value),
				onBusy: onImageBusy,
			},
		);
		return () => {
			editor.current?.dispose();
			editor.current = null;
		};
	}, [controller, onImageBusy]);
	useEffect(() => {
		editor.current?.setDisabled(readOnly || snapshot.task !== "review-draft");
	}, [snapshot.task, readOnly]);
	return (
		<section className="dv-section" aria-label="撰写反馈">
			<div
				className="dv-segments dv-category"
				role="group"
				aria-label="反馈类别"
			>
				{severity.map((item) => (
					<Button
						key={item.key}
						aria-pressed={snapshot.severity === item.key}
						className={snapshot.severity === item.key ? "dv-selected" : ""}
						disabled={!editable}
						onClick={() =>
							snapshot.task === "review-draft"
								? controller.setSeverity(item.key)
								: updateScratch({ severity: item.key })
						}
					>
						<Icon name={item.icon} />
						{item.label}
					</Button>
				))}
			</div>
			<label className="dv-field dv-annotation">
				<span className="dv-sr">反馈正文</span>
				<Textarea
					ref={textarea}
					aria-label="反馈正文"
					maxLength={4096}
					rows={5}
					disabled={!editable}
					value={snapshot.annotation}
					placeholder="反馈意见"
					onChange={(event) =>
						snapshot.task === "review-draft"
							? controller.updateAnnotation(event.target.value)
							: updateScratch({ annotation: event.target.value })
					}
				/>
			</label>
			<div className="dv-row dv-muted">
				<small
					className={snapshot.annotation.length > 3800 ? "dv-warning-text" : ""}
				>
					{snapshot.annotation.length} / 4096
				</small>
			</div>
			<div ref={images} className="dv-reference-editor" />
			<EvidencePlan
				snapshot={snapshot}
				controller={controller}
				detailed={detailed}
				fileMode={fileMode}
			/>
		</section>
	);
}
function EvidencePlan({
	fileMode,
	snapshot,
	controller,
	detailed,
}: {
	snapshot: PageInspectionSnapshot;
	controller: PageInspectionController;
	detailed: boolean;
	fileMode: boolean;
}) {
	const plan =
		snapshot.capturePlan?.status === "available"
			? snapshot.capturePlan.plan
			: null;
	const requested = plan
		? Object.entries(plan.lanes)
				.filter(
					([, value]) =>
						value.intent === "requested" && value.readiness === "ready",
				)
				.map(([name]) => lanes[name as IssueEvidenceLane])
		: [];
	return (
		<div className="dv-evidence">
			<label className="dv-row dv-screenshot">
				<span>
					<Icon name="camera" />
					附带当前画面
				</span>
				<input
					type="checkbox"
					checked={snapshot.includeScreenshot === true}
					disabled={snapshot.task !== "review-draft"}
					onChange={(event) =>
						controller.setIncludeScreenshot(event.target.checked)
					}
				/>
			</label>
			{!fileMode && <details open={detailed || undefined}>
				<summary>
					<Icon name="activity" />
					<span>
						{snapshot.capturePlanLoading
							? "正在确认将附带的事实…"
							: plan
								? `将附带：${requested.join("、") || "尚无就绪证据"}`
								: "查看将附带的事实"}
					</span>
				</summary>
				{plan && (
					<>
						<small className="dv-muted">
							确认于 {new Date(plan.evaluatedAt).toLocaleTimeString()}
						</small>
						<dl className="dv-lanes">
							{Object.entries(plan.lanes).map(([key, value]) => (
								<div key={key}>
									<dt>{lanes[key as IssueEvidenceLane]}</dt>
									<dd>
										{value.intent === "requested" ? "已请求" : "未请求"} ·{" "}
										{value.readiness === "ready"
											? "就绪"
											: value.readiness === "unknown"
												? "未知"
												: "不可用"}
										{value.reason && (
											<small title={value.reason}>
												{evidenceReason(value.reason)}
											</small>
										)}
									</dd>
								</div>
							))}
						</dl>
					</>
				)}
				{!plan && (
					<p className="dv-muted">
						{snapshot.capturePlanError ||
							"采集计划暂不可用"}
					</p>
				)}
				<Button
					disabled={!snapshot.selection || snapshot.capturePlanLoading}
					onClick={() => void controller.refreshCapturePlan()}
				>
					<Icon name="refresh" />
					重新确认计划
				</Button>
			</details>}
		</div>
	);
}
export function SubmissionResult({
	formatIssueHandoff,
	snapshot,
	controller,
	onHistory,
	onNew,
	onNavigate,
}: {
	formatIssueHandoff?: (issue: IssueRecord) => string;
	snapshot: PageInspectionSnapshot;
	controller: PageInspectionController;
	onHistory: (issue?: IssueRecord) => void;
	onNew: () => void;
	onNavigate?: () => void;
}) {
	const [copied, setCopied] = useState("");
	const [handoff, setHandoff] = useState("");
	const issue = snapshot.receipt;
	const unknown =
		snapshot.task === "outcome-unknown" || snapshot.task === "unbound-unknown";
	if (!issue && !unknown && snapshot.task !== "submitting") return null;
	if (snapshot.task === "submitting")
		return (
			<section className="dv-section dv-result" aria-live="polite">
				<span className="dv-result-symbol">
					<Icon name="send" size={28} />
				</span>
				<h2>正在保存这条反馈</h2>
				<p className="dv-muted">请稍候，正在采集请求的事实并等待保存回执。</p>
				<Button onClick={() => controller.cancelSubmissionWait()}>
					取消等待
				</Button>
				<small>只停止等待，不撤销已发出的请求。</small>
			</section>
		);
	if (unknown)
		return (
			<section className="dv-section dv-result" aria-live="polite">
				<span className="dv-result-symbol dv-amber">
					<Icon name="question" size={28} />
				</span>
				<h2>这条反馈可能已经保存</h2>
				<p>尚未取得可靠回执。原正文和对象已保留，请先到反馈列表核对。</p>
				<div className="dv-actions">
					<Button className="dv-primary" onClick={() => onHistory()}>
						到反馈列表核对
					</Button>
					<Button
						disabled={!snapshot.canRead}
						onClick={() => void controller.checkSubmission()}
					>
						检查现有记录
					</Button>
				</div>
				{snapshot.readState?.status === "checked" && (
					<p className="dv-note">
						已读取 {snapshot.readState.count} 条记录
						{snapshot.readState.truncated ? "（结果已截断）" : ""}
						，这不能确认原提交是否保存。
					</p>
				)}
				<details>
					<summary>原提交内容</summary>
					<p className="dv-pre">{snapshot.frozenInput?.annotation}</p>
					<p>{snapshot.frozenInput?.targetLabel}</p>
				</details>
				<p className="dv-note">
					没有精确回执前不会重发。核对后，如需另一条反馈，可明确开始新草稿。
				</p>
				<Button onClick={onNew}>已核对，开始新草稿</Button>
			</section>
		);
	if (!issue) return null;
	const missing = Object.keys(lanes).filter((key) => {
		const value = issue.evidence[key as IssueEvidenceLane];
		return value.status !== "captured" || value.partial;
	});
	async function copy() {
		try {
			const text = formatIssueHandoff ? formatIssueHandoff(issue!) : `反馈单 ${issue!.id} · 修订 ${issue!.revision}\n原范围：${JSON.stringify(issue!.scope)}\n${issue!.annotation?.content ?? ""}\n对象：${issue!.component?.displayName ?? (issue!.target.type === "page" ? "整个页面" : "区域")}\n保存于：${new Date(issue!.createdAt).toISOString()}\n证据：${JSON.stringify(issue!.evidence)}\n此摘要只包含已加载回执，不含图片或尚未读取的详情。`;
			setHandoff(text);
			await navigator.clipboard.writeText(text);
			setCopied(formatIssueHandoff ? "已复制读取方法，请粘贴到 Agent 窗口；尚未通知 Agent。" : "已复制已加载的回执");
		} catch (error) {
			setCopied(`复制未成功：${error instanceof Error ? error.message : String(error)}。可从下方交接内容手动复制。`);
		}
	}
	return (
		<section className="dv-section dv-result" aria-live="polite">
			<span className="dv-result-symbol">
				<Icon name="check" size={28} />
			</span>
			<h2>
				{snapshot.issueOutcome === "existing"
					? "这条反馈已经保存过"
					: "反馈已保存"}
			</h2>
			<p className="dv-muted">
				{new Date(issue.createdAt).toLocaleString()} ·{" "}
				{snapshot.frozenInput?.targetLabel ?? snapshot.targetLabel}
			</p>
			<code>{issue.id}</code>
			{missing.length > 0 && (
				<p className="dv-warning">反馈已保存；部分证据未取得或不完整。</p>
			)}
			<dl className="dv-lanes">
				{Object.entries(lanes).map(([key, title]) => {
					const value = issue.evidence[key as IssueEvidenceLane];
					return (
						<div key={key}>
							<dt>{title}</dt>
							<dd>
								{value.status === "captured"
									? value.partial
										? "部分采集"
										: "已采集"
									: value.status === "not-requested"
										? "未请求"
										: "缺失"}
								{"reason" in value && (
									<small title={String(value.reason)}>
										{evidenceReason(String(value.reason))}
									</small>
								)}
							</dd>
						</div>
					);
				})}
			</dl>
			<div className="dv-actions">
				<Button className="dv-primary" onClick={() => onHistory(issue)}>
					查看这条反馈
				</Button>
				<Button onClick={onNew}>再提一条</Button>
				<Button onClick={() => void copy()}>
					<Icon name="copy" />
					{formatIssueHandoff ? "复制给 Agent" : "复制交接摘要"}
				</Button>
				{onNavigate && <Button onClick={onNavigate}>在外部工具打开</Button>}
			</div>
			{copied && <p role="status">{copied}</p>}
			{handoff && <details><summary>交接内容</summary><Textarea aria-label="Agent 交接内容" readOnly rows={8} value={handoff} /></details>}
		</section>
	);
}
