/** @aiPurpose Present public operation policy, confirmation and independent post-effect evidence. */
import { useState } from "react";
import {Button, Input, Select} from "@dancingai/ui";
import {NativeValue, ObservationStamp, RawValue, RuntimeDisclosure} from "./presentation/values.js";
import type { PageV2TaskProps } from "../contracts.js";
import { Json, Resource, errorText, useFeature } from "./shared.js";
import { createPageOperations } from "./operation-lifetime.js";

const safetyLabels = {
	read: "○ 只读",
	"local-state": "△ 本地状态：会改变页面状态",
	"network-read": "⚠ 网络读取：需确认",
	mutation: "⚠ 修改：需确认",
	dangerous: "⛔ 危险：禁止执行",
};
export function OperationDetails({ scope, component }: PageV2TaskProps) {
	const workspace = useFeature(scope, (transport) =>
		createPageOperations(scope, component?.id ?? null, transport),
	);
	const [error, setError] = useState("");
	const run = async (action: () => void | Promise<void>) => {
		if (!scope.isCurrent()) return;
		try {
			setError("");
			await action();
		} catch (cause) {
			if (scope.isCurrent()) setError(errorText(cause));
		}
	};
	if (!scope.capabilities.includes("component-operations"))
		return <p className="dv-muted">当前运行时未提供组件操作。</p>;
	if (!workspace) return <p role="status">正在准备操作视图…</p>;
	const view = workspace.getView().operations;
	const execution = view.execution;
	const busy =
		execution.status === "pending" || execution.status === "confirming";
	const unknown = execution.status === "unknown" || !!workspace.getUncertain();
	const commands = workspace.commands;
	return (
		<section className="dv-section dv-runtime-operations" aria-label="公开操作">
			<div className="dv-runtime-section-heading">
				<h3>公开操作</h3>
				<Button
					type="button"
					disabled={busy || unknown || view.discovery.status === "loading"}
					onClick={() => void run(commands.refreshOperations)}
				>
					发现操作
				</Button>
			</div>
			{error && (
				<p className="dv-error" role="alert">
					{error}
				</p>
			)}
			{execution.status === "idle" && workspace.getUncertain() && (
				<p className="dv-warning">
					{workspace.getUncertain()?.message} 原操作{" "}
					{workspace.getUncertain()?.operationId}{" "}
					的结果仍未知；请核实页面与操作记录，不会重放。
				</p>
			)}
			<Resource value={view.discovery}>
				{(result) => (
					<>
						{'cacheStatus' in result && <p className="dv-muted">{result.cacheStatus === 'hit' ? '缓存目录' : '本次发现'} · <code>{result.revision}</code></p>}
						{'providerErrors' in result && result.providerErrors.map((failure, index) => <p className="dv-warning" key={index}>{failure.providerId}：{failure.message}</p>)}
						<RawValue label="原始操作目录" value={result}/>
						{result.status === "empty" && (
							<p className="dv-muted">此对象没有公开操作。</p>
						)}
						{result.status === "truncated" && (
							<p className="dv-warning">操作目录已截断。</p>
						)}
						{result.status !== "found" &&
							result.status !== "empty" &&
							result.status !== "truncated" && (
								<p className="dv-warning">操作目录不可用：{result.status}</p>
							)}
					</>
				)}
			</Resource>
			{view.items.map((item) => (
				<article className="dv-runtime-operation" key={item.id}>
					<Button
						type="button"
						className={item.selected ? "dv-selected" : ""}
						disabled={busy || unknown}
						aria-pressed={item.selected}
						onClick={() => void run(() => commands.selectOperation(item.id))}
					>
						{item.operation.name}
					</Button>
					<span className="dv-runtime-operation-kind" data-safety={item.operation.safety}>{({read:'只读','local-state':'页面状态','network-read':'网络读取',mutation:'修改',dangerous:'禁止'})[item.operation.safety]??'未分类'}</span>
                    {item.selected && <p>{item.operation.description??item.operation.name}</p>}
					{item.selected && <p
						className={
							item.risk.decision === "allow" ? "dv-note" : "dv-warning"
						}
					>
						{safetyLabels[item.operation.safety] ?? "⛔ 未分类：禁止执行"}
					</p>}
					{item.selected && (
						<>
							{item.form?.fields.map((field) => (
								<label className="dv-field" key={field.name}>
									{field.name}（{field.type}
									{field.required ? "，必填" : "，可选"}）
									<small>
										{item.operation.parameters?.find(
											(parameter) => parameter.name === field.name,
										)?.description ??
											"未提供参数说明；对象、数组或未知类型请输入 JSON。"}
									</small>
									{field.type === "boolean" ? (
										<Select
											disabled={busy || unknown}
											value={field.text}
											onChange={(event) =>
												void run(() =>
													commands.updateOperationParameter(
														item.id,
														field.name,
														event.target.value,
													),
												)
											}
										>
											<option value="">未填写</option>
											<option value="true">true</option>
											<option value="false">false</option>
										</Select>
									) : (
										<Input
											disabled={busy || unknown}
											value={field.text}
											aria-invalid={field.validation === "invalid"}
											onChange={(event) =>
												void run(() =>
													commands.updateOperationParameter(
														item.id,
														field.name,
														event.target.value,
													),
												)
											}
										/>
									)}
									{field.errorMessage && (
										<small className="dv-error">{field.errorMessage}</small>
									)}
								</label>
							))}
							<Button
								type="button"
								variant="primary"
								disabled={
									busy ||
									unknown ||
									item.risk.decision === "deny" ||
									!item.form?.valid
								}
								onClick={() =>
									void run(() => commands.requestOperation(item.id))
								}
							>
								{item.risk.decision === "deny"
									? "禁止执行"
									: item.risk.decision === "confirm"
										? "确认影响…"
										: "执行操作"}
							</Button>
						</>
					)}
				</article>
			))}
			{execution.status === "confirming" && (
				<section
					className="dv-warning"
					role="alertdialog"
					aria-label="确认操作影响"
				>
					<h4>
						确认执行{" "}
						{
							view.items.find((item) => item.id === execution.operationId)
								?.operation.name
						}
					</h4>
					<p>
						{safetyLabels[execution.risk.safety]}
						。此确认仅授权本次调用；执行可能影响实际页面或网络数据。
					</p>
					<Json
						value={view.selected?.form?.fields.map((field) => ({
							name: field.name,
							value: field.parsedValue,
						}))}
					/>
					<div className="dv-actions">
						<Button
							type="button"
							onClick={() => void run(commands.confirmOperation)}
						>
							确认执行一次
						</Button>
						<Button
							type="button"
							onClick={() => void run(commands.cancelOperation)}
						>
							取消
						</Button>
					</div>
				</section>
			)}
			{execution.status === "pending" && (
				<div role="status">
					正在执行…{" "}
					<Button
						type="button"
						onClick={() => void run(commands.cancelOperation)}
					>
						取消等待
					</Button>
					<p className="dv-note">取消等待不会撤销操作。</p>
				</div>
			)}
			{execution.status !== "idle" &&
				execution.status !== "pending" &&
				execution.status !== "confirming" && (
					<section aria-live="polite">
						<h4>
							操作结果：
							{
								{
									succeeded: "成功",
									rejected: "拒绝",
									"runtime-error": "运行出错",
									error: "未发送 / 校验失败",
									unknown: "未知",
								}[execution.status]
							}
						</h4>
						{"failure" in execution && (
							<p className="dv-warning">{execution.failure.message}</p>
						)}
						{unknown && (
							<p className="dv-warning">
								可能已产生效果。不会重试此调用；请查看页面和操作记录核实。
							</p>
						)}
						{"result" in execution && (
							<>
                                <OperationResult result={execution.result}/>
                                <RawValue label="原始操作回执" value={execution.result}/>
								{execution.result.status === "rejected" && (
									<p className="dv-note">
										若目录版本已更新，请重新发现后再选择操作；拒绝不等于执行成功。
									</p>
								)}
							</>
						)}
					</section>
				)}
			<RuntimeDisclosure label="操作记录">
			<Button
				type="button"
				disabled={view.traces.status === "loading"}
				onClick={() => void run(() => commands.refreshOperationTraces(20))}
			>
				读取操作记录
			</Button>
			<Resource value={view.traces}>
                {result => <>
                  <p className="dv-muted">{result.traces.length} 条记录{result.truncated ? ' · 已截断' : ''}</p>
                  {result.traces.map(trace => <article className="dv-runtime-trace" key={trace.traceId}>
                    <div className="dv-runtime-section-heading"><strong>{trace.operationName ?? trace.operationId ?? trace.traceId}</strong><ObservationStamp at={trace.completedAt}/></div>
                    <p><span>{trace.terminal.status}</span> · {trace.durationMs} ms</p>
                    {'value' in trace.terminal ? <NativeValue value={trace.terminal.value}/> : <p className="dv-warning">{trace.terminal.message}</p>}
                    <RawValue label="原始操作记录" value={trace}/>
                  </article>)}
                  <RawValue label="原始记录结果" value={result}/>
                </>}
			</Resource>
			<p className="dv-note">
				记录读取失败不会改变已收到的操作结果；读取记录不会重放操作。
			</p>
            </RuntimeDisclosure>
		</section>
	);
}

function OperationResult({result}: {result: import('@dancingai/inspection-contracts/protocol').InvokeComponentOperationResult}) {
  return result.status === 'succeeded' ? <NativeValue value={result.value}/> : <p className="dv-warning">{result.status === 'rejected' ? result.rejection.message : result.error.message}</p>;
}
