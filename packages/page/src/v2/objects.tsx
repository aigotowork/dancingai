/** @aiPurpose Read bounded live component choices for the persistent object context. */
import { useEffect, useRef, useState } from "react";
import {
	isSearchComponentsResult,
	type ComponentSummary,
	type SearchComponentsParams,
} from "@dancingai/inspection-contracts/protocol";
import type { PageV2Scope } from "./contracts.js";
import { Icon } from "./icons.js";

export function ComponentPicker({
	scope,
	onSelect,
	onClose,
}: {
	scope: PageV2Scope;
	onSelect: (id: string) => Promise<void>;
	onClose: () => void;
}) {
	const [text, setText] = useState(""),
		[filter, setFilter] = useState("all");
	const [items, setItems] = useState<ComponentSummary[]>([]),
		[cursor, setCursor] = useState<string | null>(null);
	const [busy, setBusy] = useState(false),
		[error, setError] = useState(""),
		[truncated, setTruncated] = useState(false);
	const generation = useRef(0);
	async function read(append = false) {
		if (!scope.isCurrent()) return;
		const ticket = ++generation.current;
		setBusy(true);
		setError("");
		const params: SearchComponentsParams = {
			text: text.trim(),
			limit: 30,
			cursor: append ? cursor : null,
			...(filter === "state"
				? { hasState: true }
				: filter === "operations"
					? { hasOperations: true }
					: filter === "warnings"
						? { hasVisualWarning: true }
						: {}),
		};
		try {
			const value = await scope.transport.request({
				method: "search_components",
				sessionId: scope.session.id,
				params,
			});
			if (!scope.isCurrent() || ticket !== generation.current) return;
			if (!isSearchComponentsResult(value, params))
				throw new Error("组件结果无法确认，请重新搜索");
			setItems((previous) =>
				append ? [...previous, ...value.components] : value.components,
			);
			setCursor(value.nextCursor ?? null);
			setTruncated(value.truncated);
		} catch (cause) {
			if (scope.isCurrent() && ticket === generation.current)
				setError(cause instanceof Error ? cause.message : "组件暂时不可读");
		} finally {
			if (ticket === generation.current) setBusy(false);
		}
	}
	useEffect(() => {
		setItems([]);
		setCursor(null);
		const timer = setTimeout(() => {
			void read();
		}, 180);
		return () => {
			clearTimeout(timer);
			generation.current++;
		};
	}, [scope.key, text, filter]);
	return (
		<section className="dv-picker dv-section" aria-label="搜索组件">
			<div className="dv-row">
				<strong>找到页面中的对象</strong>
				<button className="dv-icon" aria-label="关闭组件搜索" onClick={onClose}>
					<Icon name="close" />
				</button>
			</div>
			<label className="dv-search">
				<Icon name="search" />
				<input
					autoFocus
					value={text}
					maxLength={256}
					onChange={(event) => setText(event.target.value)}
					placeholder="搜索组件名称"
					aria-label="组件名称"
				/>
			</label>
			<label className="dv-row">
				筛选
				<select
					value={filter}
					onChange={(event) => setFilter(event.target.value)}
				>
					<option value="all">所有组件</option>
					<option value="state">有状态</option>
					<option value="operations">有操作</option>
					<option value="warnings">有视觉警告</option>
				</select>
			</label>
			{error && (
				<p className="dv-error" role="alert">
					{error}
					<button onClick={() => void read()}>重新读取</button>
				</p>
			)}
			{!busy && !error && !items.length && (
				<p className="dv-muted">
					没有匹配的组件，试试更换关键词，或选择整个页面。
				</p>
			)}
			<div className="dv-object-list">
				{items.map((item) => (
					<button
						key={item.id}
						disabled={busy}
						onClick={() => {
							setBusy(true);
							void onSelect(item.id)
								.then(onClose)
								.catch((cause) => setError(String(cause)))
								.finally(() => setBusy(false));
						}}
					>
						<Icon name="box" />
						<span>
							<strong>{item.meta?.name ?? item.displayName}</strong>
							<small>
								{item.source
									? `${item.source.file.split("/").pop()}:${item.source.line}`
									: "源码位置未知"}{" "}
								· {item.childCount} 个子级
							</small>
						</span>
					</button>
				))}
			</div>
			{busy && (
				<p className="dv-muted" role="status">
					正在读取组件…
				</p>
			)}
			{cursor && (
				<button disabled={busy} onClick={() => void read(true)}>
					加载更多
				</button>
			)}
			{truncated && !cursor && (
				<p className="dv-note">当前结果已截断，请缩小搜索范围。</p>
			)}
		</section>
	);
}
