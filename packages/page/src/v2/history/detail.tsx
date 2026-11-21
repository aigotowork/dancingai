/** @aiPurpose Present immutable Issue evidence and explicit actions without substituting live observations. */
import { useState } from "react";
import type { IssueRecord } from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionNavigationIntent } from "../../inspection-ui/control/index.js";
import type { HistoryController } from "./controller.js";
import {
	categoryLabels,
	typeLabels,
	evidenceLabels,
	evidenceText,
	loadedHandoff,
	objectLabel,
	timestamp,
	type HistoryState,
} from "./model.js";

function RetainedImage({
	source,
	description,
}: {
	source: string;
	description: string;
}) {
	const [failed, setFailed] = useState(false);
	return failed ? (
		<p className="dv-warning" role="alert">
			原图片字节无法解码；没有替换为其他图片。
		</p>
	) : (
		<img
			src={source}
			alt={description}
			onError={() => setFailed(true)}
			style={{ maxWidth: "100%", height: "auto" }}
		/>
	);
}

interface DetailProps {
	formatIssueHandoff?: (issue: IssueRecord) => string;
	state: HistoryState;
	controller: HistoryController;
	onSelectComponent: (id: string) => Promise<void>;
	onNavigate?: ((intent: PageInspectionNavigationIntent) => void) | undefined;
}
/** @aiPurpose Display original evidence, provenance and confirmed current-page relocation. @aiUsage Keep mounted only for the current selected Issue; the controller owns all remote state. */
export function HistoryDetail({
	formatIssueHandoff,
	state,
	controller,
	onSelectComponent,
	onNavigate,
}: DetailProps) {
	const [note, setNote] = useState(""),
		[copyStatus, setCopyStatus] = useState("");
	const [handoff, setHandoff] = useState<string | null>(null);
	const issue = state.issue;
	if (!issue) return null;
	const context =
		state.context.status === "ready" && "context" in state.context.value
			? state.context.value.context
			: null;
	const trace =
		state.trace.status === "ready" && state.trace.value.status === "found"
			? state.trace.value.trace
			: null;
	const mutation = state.resolution;
	const conflictNeedsRead =
		mutation.result?.status === "conflict" &&
		mutation.attempt?.params.expectedRevision === issue.revision;
	const canResolve =
		controller.isCurrent() &&
		!!trace &&
		!mutation.pending &&
		mutation.status !== "unknown" &&
		!conflictNeedsRead;
	const canRead = controller.isCurrent() && !!trace;
	const screenshots =
		issue.evidence.screenshot.status === "captured"
			? issue.evidence.screenshot.references
			: [];
	async function copy(): Promise<void> {
		if (!controller.isCurrent()) return;
		try {
			const current = controller.getSnapshot();
			if (!current.issue) return;
			const text = formatIssueHandoff ? formatIssueHandoff(current.issue) : loadedHandoff(current);
			setHandoff(text);
			if (!globalThis.navigator?.clipboard) throw new Error("剪贴板不可用");
			await navigator.clipboard.writeText(text);
			if (controller.isCurrent())
				setCopyStatus(formatIssueHandoff ? "已复制读取方法，请粘贴到 Agent 窗口；尚未通知 Agent。" : "已复制已加载内容，缺失项已注明。");
		} catch {
			if (controller.isCurrent())
				setCopyStatus("无法访问剪贴板，请在下方选择并复制摘要。");
		}
	}
	return (
		<article className="dv-section" aria-label="反馈单详情">
			<div className="dv-row">
				<h3>{objectLabel(issue)}</h3>
				<span>
					{issue.resolution.status === "resolved" ? "已解决" : "未解决"}
				</span>
			</div>
			<p className="dv-muted">
				{issue.annotation
					? categoryLabels[issue.annotation.severity]
					: typeLabels[issue.type]}
			</p>
			<p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
				{issue.annotation?.content ?? "此反馈单没有人工原文。"}
			</p>
			<p className="dv-muted">
				{issue.annotation?.author ?? "未署名"} · 保存于{" "}
				<time dateTime={new Date(issue.createdAt).toISOString()}>
					{timestamp(issue.createdAt)}
				</time>
			</p>
			<details className="dv-card">
				<summary>原对象、源码与页面范围</summary>
				<p>以下为保存时的记录。</p>
				<dl>
					<dt>反馈单 / 版本</dt>
					<dd>
						{issue.id} / {issue.revision}
					</dd>
					<dt>对象</dt>
					<dd>
						{objectLabel(issue)}
						{issue.component ? ` · ${issue.component.id}` : ""}
					</dd>
					<dt>源码</dt>
					<dd>
						{issue.component?.source
							? `${issue.component.source.file}:${issue.component.source.line}${issue.component.source.column === undefined ? "" : `:${issue.component.source.column}`}`
							: "未保存源码线索"}
					</dd>
					<dt>页面地址</dt>
					<dd>
						{issue.scope.url ??
							(issue.target.type === "page"
								? issue.target.anchor
								: "未保存页面地址")}
					</dd>
					<dt>路由</dt>
					<dd>{issue.scope.route ?? "未保存路由"}</dd>
					<dt>项目 / 会话</dt>
					<dd>
						{issue.scope.projectId} / {issue.scope.sessionId}
					</dd>
				</dl>
				<pre className="dv-code">{JSON.stringify(issue.target, null, 2)}</pre>
			</details>
			<section className="dv-section" aria-label="历史证据">
				<h4>历史证据</h4>
				{state.trace.status === "loading" && (
					<p role="status">正在读取原始详情…</p>
				)}
				{state.trace.status === "error" && (
					<p className="dv-error" role="alert">
						详情读取失败：{state.trace.message}
					</p>
				)}
				{state.trace.status === "ready" &&
					state.trace.value.status !== "found" && (
						<p className="dv-warning">
							原始详情暂不可用：
							{state.trace.value.status === "not-found"
								? "未找到原记录"
								: "当前页面的反馈暂不可用"}
						</p>
					)}
				{Object.entries(evidenceLabels).map(([key, label]) => {
					const value = issue.evidence[key as keyof typeof evidenceLabels];
					return (
						<div className="dv-card" key={key}>
							<strong>{label}</strong>
							<p className="dv-muted">{evidenceText(value)}</p>
							{value.status === "captured" &&
								value.limitations.map((item, index) => (
									<p className="dv-warning" key={`${item.code}:${index}`}>
										{item.message}
									</p>
								))}
						</div>
					);
				})}
				{issue.evidence.limitations.map((item, index) => (
					<p className="dv-warning" key={`${item.code}:${index}`}>
						{item.message}
					</p>
				))}
				{screenshots.map((reference) => {
					const read = state.screenshots[reference.id],
						image =
							read?.status === "ready" && read.value.status === "found"
								? read.value
								: null;
					const sampling = reference.sampling;
					return (
						<figure
							className="dv-card"
							key={reference.id}
							style={{ margin: "10px 0" }}
						>
							<figcaption>
								实际截图 · {timestamp(reference.capturedAt)}
								<p className="dv-muted">
									{sampling
										? `采样范围：组件与当时视口的交集 ${sampling.rect.width}×${sampling.rect.height} CSS 像素；原组件 ${sampling.componentRect.width}×${sampling.componentRect.height}。`
										: "原记录未提供采样几何，无法确定完整覆盖范围。"}
								</p>
							</figcaption>
							{sampling?.basis && (
								<p className="dv-note">
									采样依据：{sampling.basis.rootCount}{" "}
									个已渲染后代区域的合并范围；画面不保证覆盖组件的全部内容。
								</p>
							)}
							{image ? (
								<RetainedImage
									source={`data:${image.mimeType};base64,${image.base64}`}
									description="反馈保存时的实际截图"
								/>
							) : (
								<button
									type="button"
									disabled={!canRead || read?.status === "loading"}
									onClick={() => void controller.screenshot(reference.id)}
								>
									{read?.status === "loading" ? "正在读取截图…" : "读取原截图"}
								</button>
							)}
							{read?.status === "error" && (
								<p className="dv-error" role="alert">
									{read.message}
								</p>
							)}
							{read?.status === "ready" && read.value.status !== "found" && (
								<p className="dv-warning">
									原截图不可用：
									{read.value.status === "not-found"
										? "未找到字节"
										: read.value.reason}
								</p>
							)}
						</figure>
					);
				})}
				<h4>用户提供的参考图</h4>
				<p className="dv-note">
					参考图由用户提供，不代表页面实际截图；原记录未声明图片拍摄时间。
				</p>
				{!issue.referenceImages?.length && (
					<p className="dv-muted">此反馈单没有参考图。</p>
				)}
				{issue.referenceImages?.map((reference) => {
					const read = state.references[reference.id],
						image =
							read?.status === "ready" && read.value.status === "found"
								? read.value.image
								: null;
					return (
						<figure
							className="dv-card"
							key={reference.id}
							style={{ margin: "10px 0" }}
						>
							<figcaption>
								参考图 · 用户提供 · {reference.name}
								<p className="dv-muted">
									{reference.width}×{reference.height} · {reference.byteLength}{" "}
									字节
								</p>
							</figcaption>
							{image ? (
								<RetainedImage
									source={`data:${image.mediaType};base64,${image.base64}`}
									description={`用户提供的参考图：${image.name}`}
								/>
							) : (
								<button
									type="button"
									disabled={!canRead || read?.status === "loading"}
									onClick={() => void controller.referenceImage(reference.id)}
								>
									{read?.status === "loading"
										? "正在读取参考图…"
										: "读取原参考图"}
								</button>
							)}
							{read?.status === "error" && (
								<p className="dv-error" role="alert">
									参考图读取不可用：{read.message}
								</p>
							)}
							{read?.status === "ready" && read.value.status !== "found" && (
								<p className="dv-warning">
									{read.value.status === "conflict"
										? "反馈单已更新，请重新读取详情。"
										: read.value.status === "not-found"
											? "未找到原参考图字节。"
											: `原参考图暂不可用：${read.value.reason}`}
								</p>
							)}
						</figure>
					);
				})}
				<h4>已保存上下文</h4>
				{state.context.status === "loading" && (
					<p role="status">正在读取上下文…</p>
				)}
				{state.context.status === "error" && (
					<p className="dv-error" role="alert">
						上下文读取失败：{state.context.message}
					</p>
				)}
				{state.context.status === "ready" && !context && (
					<p className="dv-warning">原上下文未找到或暂不可用。</p>
				)}
				{context && (
					<>
						<p className="dv-muted">
							摘要生成于 {timestamp(context.generatedAt)}
							；各证据保留原采集时间。
						</p>
						{context.truncated && <p className="dv-warning">上下文已截断。</p>}
						{context.limitations.map((item, index) => (
							<p className="dv-warning" key={index}>
								{item}
							</p>
						))}
						{context.sections.length === 0 && (
							<p className="dv-muted">原上下文没有内容区段。</p>
						)}
						{context.sections.map((section) => (
							<details className="dv-card" key={section.key}>
								<summary>
									{section.title}
									{section.truncated ? " · 已截断" : ""}
								</summary>
								<pre className="dv-code">{section.content}</pre>
							</details>
						))}
					</>
				)}
				{trace && (
					<details className="dv-card">
						<summary>
							原时间线 · 已加载 {trace.events.length} 条
							{trace.partial ? " · 部分" : ""}
							{trace.truncated ? " · 已截断" : ""}
						</summary>
						{trace.limitations.map((item, index) => (
							<p className="dv-warning" key={index}>
								{item.message}
							</p>
						))}
						<pre className="dv-code">
							{JSON.stringify(trace.events, null, 2)}
						</pre>
					</details>
				)}
			</section>
			<section className="dv-section" aria-label="处理反馈单">
				<h4>处理记录</h4>
				{issue.resolution.status === "resolved" ? (
					<p>
						解决于 {timestamp(issue.resolution.resolvedAt)} ·{" "}
						{issue.resolution.resolvedBy ?? "未署名"}
						{issue.resolution.note ? ` · ${issue.resolution.note}` : ""}
					</p>
				) : (
					<p>未解决</p>
				)}
				<label className="dv-field">
					可选处理备注
					<textarea
						value={note}
						maxLength={2048}
						disabled={mutation.pending || mutation.status === "unknown"}
						onChange={(event) => setNote(event.target.value)}
					/>
				</label>
				<button
					className="dv-primary"
					type="button"
					disabled={!canResolve}
					onClick={() =>
						void controller.resolve(
							issue.resolution.status !== "resolved",
							note,
						)
					}
				>
					{mutation.pending
						? "正在处理…"
						: issue.resolution.status === "resolved"
							? "重新打开"
							: "解决此反馈单"}
				</button>
				{mutation.status === "saved" && mutation.issueId === issue.id && (
					<p
						role="status"
						className={
							mutation.result?.status === "conflict" ? "dv-warning" : "dv-note"
						}
					>
						{mutation.result?.status === "conflict"
							? conflictNeedsRead
								? "已被他人更新。请重新读取最新记录后再次决定，不会自动重试。"
								: `已被他人更新。请核对最新修订 ${issue.revision} 后再次决定，不会自动重试。`
							: mutation.result?.status === "updated"
								? "处理记录已保存。"
								: mutation.result?.status === "unchanged"
									? "原记录已处于该状态。"
									: "未更新：记录不存在或当前写入不可用。"}
					</p>
				)}
				{mutation.status === "error" && (
					<p className="dv-error" role="alert">
						{mutation.failure?.message}
					</p>
				)}
			</section>
			<div className="dv-actions">
				<button
					type="button"
					disabled={!controller.isCurrent() || state.trace.status === "loading"}
					onClick={() => void controller.refreshDetail()}
				>
					重新读取原记录
				</button>
				<button
					type="button"
					disabled={!controller.isCurrent()}
					onClick={() => void copy()}
				>
					{formatIssueHandoff ? "复制给 Agent" : "复制交接摘要"}
				</button>
				{onNavigate && (
					<button
						type="button"
						disabled={!controller.isCurrent()}
						onClick={() => {
							if (controller.isCurrent())
								onNavigate({
									view: "issue",
									sessionId: issue.scope.sessionId,
									issueId: issue.id,
									componentId: issue.component?.id ?? null,
								});
						}}
					>
						在外部工具打开
					</button>
				)}
				{issue.component && (
					<button
						type="button"
						disabled={
							!controller.isCurrent() || state.relocation.status === "loading"
						}
						onClick={() => void controller.locate()}
					>
						在当前页面重新定位
					</button>
				)}
			</div>
			{state.relocation.status === "loading" && (
				<p role="status">正在核对当前组件实例…</p>
			)}
			{state.relocation.status === "error" && (
				<p role="alert" className="dv-warning">
					{state.relocation.message}
				</p>
			)}
			{state.relocation.status === "ready" && (
				<div className="dv-card">
					<p>
						找到当前组件：{state.relocation.value.displayName}
						。确认后将切换当前对象，原证据保留。
					</p>
					<details>
						<summary>查看当前组件线索</summary>
						<p>{state.relocation.value.id}</p>
						{state.relocation.value.source && (
							<p>
								{state.relocation.value.source.file}:
								{state.relocation.value.source.line}
							</p>
						)}
					</details>
					<button
						type="button"
						onClick={() => void controller.locate(onSelectComponent)}
					>
						确认选择此组件
					</button>
				</div>
			)}
			{copyStatus && <p role="status">{copyStatus}</p>}
			{handoff && (
				<details className="dv-card" open>
					<summary>{formatIssueHandoff ? "Agent 读取与处理说明" : "本次交接摘要（仅已加载内容）"}</summary>
					<textarea
						aria-label="交接摘要"
						readOnly
						value={handoff}
						rows={8}
						style={{ width: "100%" }}
					/>
				</details>
			)}
		</article>
	);
}
