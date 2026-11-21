/** @aiPurpose Read current instance identity and bounded tree neighbors without restoring historical target authority. */
import { useEffect, useRef, useState } from "react";
import {
	isGetComponentSummaryResult,
	isSearchComponentsResult,
	isDiveIntoComponentResult,
	isGetComponentBoxResult,
	type VisualBox,
	type ComponentSummary,
} from "@dancingai/inspection-contracts/protocol";
import type { PageV2Scope } from "./contracts.js";
export function useObjectContext(
	scope: PageV2Scope | null,
	component: ComponentSummary | null,
	document: Document,
) {
	const [state, setState] = useState<{
		id: string;
		status: "ready" | "checking" | "unavailable";
		instances: ComponentSummary[];
		child?: ComponentSummary | undefined;
		truncated: boolean;
		box?: VisualBox | undefined;
		message?: string;
	}>({ id: "", status: "checking", instances: [], truncated: false });
	const sequence = useRef(0);
	useEffect(() => {
		if (!scope || !component) return;
		let active = true;
		const refresh = async () => {
			const ticket = ++sequence.current;
			const current = () =>
				active && ticket === sequence.current && scope.isCurrent();
			setState({
				id: component.id,
				status: "checking",
				instances: [],
				truncated: false,
			});
			try {
				const params = { componentId: component.id };
				const result = await scope.transport.request({
					method: "get_component_summary",
					sessionId: scope.session.id,
					params,
				});
				if (!current()) return;
				if (!isGetComponentSummaryResult(result, params))
					throw new Error("当前对象已变化或不可读取，请重新选择。");
				setState({
					id: component.id,
					status: "ready",
					instances: [],
					truncated: false,
				});
				const siblings = {
					text: result.component.displayName,
					limit: 200,
					cursor: null,
				};
				const children = { componentId: component.id, limit: 1, cursor: null };
				const [group, child, box] = await Promise.allSettled([
					scope.transport.request({
						method: "search_components",
						sessionId: scope.session.id,
						params: siblings,
					}),
					scope.transport.request({
						method: "dive_into_component",
						sessionId: scope.session.id,
						params: children,
					}),
					scope.capabilities.includes("visual-context")
						? scope.transport.request({
								method: "get_component_box",
								sessionId: scope.session.id,
								params,
							})
						: Promise.resolve(null),
				]);
				if (!current()) return;
				const validGroup =
					group.status === "fulfilled" &&
					isSearchComponentsResult(group.value, siblings)
						? group.value
						: null;
				const validChild =
					child.status === "fulfilled" &&
					isDiveIntoComponentResult(child.value, children)
						? child.value
						: null;
				const validBox =
					box.status === "fulfilled" &&
					isGetComponentBoxResult(box.value, params)
						? box.value.box
						: undefined;
				setState({
					id: component.id,
					status: "ready",
					box: validBox,
					instances:
						validGroup?.components.filter(
							(item) => item.displayName === result.component.displayName,
						) ?? [],
					child: validChild?.children[0],
					truncated: validGroup?.truncated ?? false,
				});
			} catch {
				if (current())
					setState({
						id: component.id,
						status: "unavailable",
						instances: [],
						truncated: false,
						message: "对象已变化或暂时不可读，请重新选择或转为整页。",
					});
			}
		};
		void refresh();
		document.defaultView?.addEventListener("focus", refresh);
		return () => {
			active = false;
			sequence.current++;
			document.defaultView?.removeEventListener("focus", refresh);
		};
	}, [scope, component?.id, document]);
	const current = component && state.id === component.id ? state : null;
	return {
		state: current,
		async confirm() {
			if (!scope?.isCurrent() || !component) return false;
			const id = component.id,
				ticket = sequence.current;
			try {
				const params = { componentId: id },
					value = await scope.transport.request({
						method: "get_component_summary",
						sessionId: scope.session.id,
						params,
					});
				if (!scope.isCurrent() || ticket !== sequence.current) return false;
				if (!isGetComponentSummaryResult(value, params))
					throw new Error("Target changed");
				return true;
			} catch {
				if (scope.isCurrent() && ticket === sequence.current)
					setState({
						id,
						status: "unavailable",
						instances: [],
						truncated: false,
						message: "对象已卸载或不可确认；正文保留，请重新选择。",
					});
				return false;
			}
		},
	};
}
