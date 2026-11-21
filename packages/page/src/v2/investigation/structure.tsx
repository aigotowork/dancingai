/** @aiPurpose Navigate real parent, child and same-name instances with bounded generation cursors. */
import { useEffect, useState } from "react";
import {
	isDiveIntoComponentResult,
	isGetComponentSummaryResult,
	isSearchComponentsResult,
	type ComponentSummary,
} from "@dancingai/inspection-contracts/protocol";
import type { PageV2TaskProps } from "../contracts.js";
import { ReadNotice, errorText, timeText, useRead } from "./shared.js";

type Page = {
	items: ComponentSummary[];
	cursor: string | null;
	truncated: boolean;
};
export function StructureDetails(props: PageV2TaskProps) {
	const { scope, component } = props;
	const parent = useRead<ComponentSummary>(scope);
	const [navigationError, setNavigationError] = useState("");
	if (!component) return null;
	const select = async (id: string) => {
		if (!scope.isCurrent()) return;
		try {
			await props.onSelectComponent(id);
		} catch (error) {
			if (scope.isCurrent()) setNavigationError(errorText(error));
		}
	};
	const readParent = () =>
		parent.read(async () => {
			const params = { componentId: component.parentId! };
			const result = await scope.transport.request({
				method: "get_component_summary",
				params,
				sessionId: scope.session.id,
			});
			if (!isGetComponentSummaryResult(result, params))
				throw new Error("父级组件响应无效。");
			return result.component;
		});
	return (
		<section className="dv-section" aria-label="组件结构">
			<h3>结构</h3>
			<p className="dv-muted">
				当前对象：{component.displayName} · {component.id} · 最近出现{" "}
				{timeText(component.lastSeenAt)}
			</p>
			{component.source ? (
				<p>
					源码：{component.source.file}:{component.source.line}
				</p>
			) : (
				<p className="dv-muted">源码位置未知。</p>
			)}
			{navigationError && (
				<p className="dv-error" role="alert">
					{navigationError}
				</p>
			)}
			<h4>父级</h4>
			{component.parentId ? (
				<>
					<button
						type="button"
						disabled={parent.state.status === "loading"}
						onClick={() => void readParent()}
					>
						读取父级
					</button>
					<ReadNotice state={parent.state} />
					{parent.state.status === "ready" && (
						<button
							type="button"
							onClick={() =>
								void select(
									parent.state.status === "ready" ? parent.state.data.id : "",
								)
							}
						>
							{parent.state.data.displayName} · {parent.state.data.id}
						</button>
					)}
				</>
			) : (
				<p className="dv-muted">此对象没有已登记的父级。</p>
			)}
			<ComponentPage {...props} kind="children" select={select} />
			<ComponentPage {...props} kind="instances" select={select} />
		</section>
	);
}
function ComponentPage({
	scope,
	component,
	kind,
	select,
}: PageV2TaskProps & {
	kind: "children" | "instances";
	select(id: string): Promise<void>;
}) {
	const { state, read } = useRead<Page>(scope);
	const [retained, setRetained] = useState<Page | null>(null);
	useEffect(() => {
		if (state.status === "ready") setRetained(state.data);
	}, [state]);
	if (!component) return null;
	const load = (append: boolean) =>
		read(async () => {
			const cursor = append ? (retained?.cursor ?? null) : null;
			let page: Page;
			if (kind === "children") {
				const params = { componentId: component.id, cursor, limit: 25 };
				const result = await scope.transport.request({
					method: "dive_into_component",
					params,
					sessionId: scope.session.id,
				});
				if (!isDiveIntoComponentResult(result, params))
					throw new Error("子级响应无效或分页已失效，请重新读取。");
				page = {
					items: result.children,
					cursor: result.nextCursor ?? null,
					truncated: result.truncated,
				};
			} else {
				const params = { text: component.displayName, cursor, limit: 25 };
				const result = await scope.transport.request({
					method: "search_components",
					params,
					sessionId: scope.session.id,
				});
				if (!isSearchComponentsResult(result, params))
					throw new Error("同名实例响应无效或分页已失效，请重新读取。");
				page = {
					items: result.components.filter(
						(item) =>
							item.displayName === component.displayName &&
							item.id !== component.id,
					),
					cursor: result.nextCursor ?? null,
					truncated: result.truncated,
				};
			}
			const previous = append ? (retained?.items ?? []) : [];
			return {
				...page,
				items: [
					...new Map(
						[...previous, ...page.items].map((item) => [item.id, item]),
					).values(),
				],
			};
		});
	const page = state.status === "ready" ? state.data : null;
	return (
		<section className="dv-section">
			<div className="dv-actions">
				<h4>{kind === "children" ? "子级" : "同名实例"}</h4>
				<button
					type="button"
					disabled={state.status === "loading"}
					onClick={() => void load(false)}
				>
					读取列表
				</button>
			</div>
			<ReadNotice state={state} />
			{page && (
				<>
					{!page.items.length && (
						<p className="dv-muted">
							当前已读页没有{kind === "children" ? "子级" : "其他同名实例"}。
						</p>
					)}
					<ul>
						{page.items.map((item) => (
							<li key={item.id}>
								<button type="button" onClick={() => void select(item.id)}>
									{item.displayName} · {item.id}
								</button>
							</li>
						))}
					</ul>
					{page.truncated && (
						<p className="dv-warning">
							列表已截断；
							{page.cursor ? "可继续读取下一页。" : "服务未提供后续游标。"}
						</p>
					)}
				</>
			)}
			{retained?.cursor && (
				<button
					type="button"
					disabled={state.status === "loading"}
					onClick={() => void load(true)}
				>
					加载下一页
				</button>
			)}
		</section>
	);
}
