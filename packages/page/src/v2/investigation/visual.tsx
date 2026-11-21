/** @aiPurpose Present bounded visual observations, attribution and canonical A/B comparisons. */
import { useState } from "react";
import { createVisualWorkspace } from "../../inspection-ui/workspace/visual/index.js";
import type { PageV2TaskProps } from "../contracts.js";
import {
	Json,
	Limitations,
	Resource,
	dataOf,
	errorText,
	timeText,
	useFeature,
} from "./shared.js";

export function VisualDetails({ scope, component }: PageV2TaskProps) {
	const workspace = useFeature(scope, (transport) =>
		createVisualWorkspace({
			session: scope.session,
			componentId: component?.id ?? null,
			capabilities: scope.capabilities,
			transport,
		}),
	);
	const [error, setError] = useState("");
	const run = async (action: () => Promise<void>) => {
		if (!scope.isCurrent()) return;
		try {
			setError("");
			await action();
		} catch (cause) {
			if (scope.isCurrent()) setError(errorText(cause));
		}
	};
	if (!workspace) return <p role="status">正在准备视觉视图…</p>;
	const {
		visual,
		anomalies,
		visualComparison: comparison,
	} = workspace.getView();
	const commands = workspace.commands;
	const context = dataOf(visual.context);
	const box = context?.componentBox ?? dataOf(visual.box)?.box;
	const styles =
		dataOf(visual.computedStyle)?.computedStyle ?? context?.computedStyle;
	const sources =
		dataOf(visual.styleSources)?.styleSources ?? context?.styleSources;
	const capturing = [
		visual.context,
		visual.box,
		visual.computedStyle,
		visual.styleSources,
	].some((resource) => resource.status === "loading");
	const comparing = [comparison.before, comparison.after, comparison.diff].some(
		(resource) => resource.status === "loading",
	);
	return (
		<section className="dv-section" aria-label="视觉证据">
			<h3>视觉观察</h3>
			{error && (
				<p className="dv-error" role="alert">
					{error}
				</p>
			)}
			{scope.capabilities.includes("visual-context") ? (
				<>
					<button
						type="button"
						disabled={capturing}
						onClick={() => void run(commands.refreshVisualEvidence)}
					>
						读取几何与样式
					</button>
					<Resource value={visual.context}>
						{(result) => (
							<p className="dv-muted">
								采集于 {timeText(result.capturedAt)} · 视口{" "}
								{result.viewport.width} × {result.viewport.height}
							</p>
						)}
					</Resource>
					{visual.context.status === "error" && (
						<p className="dv-warning">
							组合证据不可用；以下独立结果可能仅覆盖部分信息。
						</p>
					)}
					<h4>几何与可见性</h4>
					{box ? (
						<dl>
							<dt>位置</dt>
							<dd>
								x {box.x} · y {box.y}
							</dd>
							<dt>尺寸</dt>
							<dd>
								{box.width} × {box.height}
							</dd>
							<dt>可见性</dt>
							<dd>{box.visible ? "可见" : "不可见"}</dd>
						</dl>
					) : (
						<p className="dv-muted">尚无几何证据。</p>
					)}
					{visual.box.status === "error" && (
						<p className="dv-warning">
							几何读取失败：{visual.box.failure.message}
						</p>
					)}
					<h4>计算样式（有界）</h4>
					{styles && Object.keys(styles).length ? (
						<dl>
							{Object.entries(styles).map(([name, value]) => (
								<div className="dv-row" key={name}>
									<dt>{name}</dt>
									<dd>{value}</dd>
								</div>
							))}
						</dl>
					) : (
						<p className="dv-muted">未返回计算样式。</p>
					)}
					{visual.computedStyle.status === "error" && (
						<p className="dv-warning">
							样式读取失败：{visual.computedStyle.failure.message}
						</p>
					)}
					<h4>样式来源</h4>
					{!sources?.length && (
						<p className="dv-muted">来源未知 / 尚未解析。</p>
					)}
					{sources?.map((source, index) => (
						<article className="dv-card" key={index}>
							<strong>
								{source.type === "unknown"
									? "未知 / 未解析"
									: source.type === "inline"
										? "内联样式"
										: source.type === "class"
											? "class"
											: "样式表"}
							</strong>
							<Json value={source} />
						</article>
					))}
					{visual.styleSources.status === "error" && (
						<p className="dv-warning">
							来源读取失败：{visual.styleSources.failure.message}
						</p>
					)}
					<details>
						<summary>样式归属依据与限制</summary>
						<Resource value={visual.styleAttribution}>
							{(result) => <Json value={result} />}
						</Resource>
					</details>
				</>
			) : (
				<p className="dv-muted">当前运行时未提供视觉上下文。</p>
			)}
			<h3>视觉异常</h3>
			{scope.capabilities.includes("visual-anomalies") ? (
				<>
					<button
						type="button"
						disabled={anomalies.resource.status === "loading"}
						onClick={() => void run(commands.refreshAnomalies)}
					>
						检测视觉异常
					</button>
					<Resource value={anomalies.resource}>
						{(result) => (
							<>
								<p className="dv-muted">采集于 {timeText(result.capturedAt)}</p>
								{!result.anomalies.length && <p>本次没有测得视觉异常。</p>}
								{result.anomalies.map((anomaly) => (
									<article className="dv-card" key={anomaly.id}>
										<strong>
											{anomaly.type} · {anomaly.severity}
										</strong>
										<p>{anomaly.message}</p>
										<p>置信度：{anomaly.confidence}</p>
										<dl>
											{anomaly.measurements.map((item, index) => (
												<div key={index}>
													<dt>{item.name}</dt>
													<dd>
														{item.value} {item.unit}
													</dd>
												</div>
											))}
										</dl>
										<Limitations items={anomaly.limitations} />
									</article>
								))}
								{result.truncated && (
									<p className="dv-warning">异常结果已截断。</p>
								)}
								<Limitations items={result.limitations} />
							</>
						)}
					</Resource>
				</>
			) : (
				<p className="dv-muted">当前运行时未提供视觉异常检测。</p>
			)}
			<h3>前后对比</h3>
			<p className="dv-note">
				先记录 A，修改页面后记录 B，再比较同一对象、同一视口的有界证据。
			</p>
			{scope.capabilities.includes("visual-comparison") ? (
				<>
					<div className="dv-actions">
						<button
							type="button"
							disabled={comparing}
							onClick={() =>
								void run(() => commands.createVisualSnapshot("before", "A"))
							}
						>
							记录当前为 A
						</button>
						<button
							type="button"
							disabled={comparing || comparison.before.status !== "ready"}
							onClick={() =>
								void run(() => commands.createVisualSnapshot("after", "B"))
							}
						>
							记录为 B
						</button>
						<button
							type="button"
							disabled={
								comparing ||
								comparison.before.status !== "ready" ||
								comparison.after.status !== "ready"
							}
							onClick={() => void run(commands.compareVisualSnapshots)}
						>
							比较
						</button>
					</div>
					{(["before", "after"] as const).map((slot) => (
						<article className="dv-card" key={slot}>
							<h4>{slot === "before" ? "A" : "B"}</h4>
							<Resource value={comparison[slot]}>
								{(result) => (
									<>
										<p>
											{result.snapshot.id} ·{" "}
											{timeText(result.snapshot.capturedAt)} ·{" "}
											{result.snapshot.viewport.width} ×{" "}
											{result.snapshot.viewport.height}
										</p>
										<p className="dv-note">
											此快照保留测量证据；未取得位图时不能承诺像素差异。
										</p>
										<details>
											<summary>快照来源与限制</summary>
											<Json value={result.snapshot} />
										</details>
									</>
								)}
							</Resource>
						</article>
					))}
					<Resource value={comparison.diff}>
						{(result) =>
							result.status === "not-found" ? (
								<p className="dv-warning">
									原快照已过期或不存在：{result.missingSnapshotIds.join("、")}
									。请显式记录新的一对。
								</p>
							) : result.status === "incompatible" ? (
								<>
									<p className="dv-warning">
										快照不兼容：{result.reason}。不能据此判断修复完成。
									</p>
									<Limitations items={result.limitations} />
								</>
							) : (
								<>
									<p>
										{result.diff.changed
											? "检测到有界证据变化。"
											: "未检测到有界证据变化。"}
									</p>
									<Limitations items={result.diff.limitations} />
									<Json value={result.diff.metrics} />
									<details>
										<summary>变化明细（{result.diff.changes.length}）</summary>
										<Json value={result.diff.changes} />
									</details>
								</>
							)
						}
					</Resource>
				</>
			) : (
				<p className="dv-muted">当前运行时未提供快照比较。</p>
			)}
		</section>
	);
}
